import base64
import hashlib
import io
import json
import logging
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit

import pytest
from pydantic import SecretStr
from sqlalchemy.orm import Session

from app.models.reward import Wallet
from app.models.user import User
from app.services import google_oauth_service as oauth
from app.services.auth_service import AuthService
from tests.conftest import migrate


@pytest.fixture
def google(monkeypatch):
    settings = SimpleNamespace(
        google_client_id="test-client",
        google_client_secret=SecretStr("test-secret"),
        google_redirect_uri="https://example.test/api/auth/google/callback",
    )
    monkeypatch.setattr(oauth, "get_settings", lambda: settings)
    monkeypatch.setattr(oauth, "_sessions", {})
    return settings


def test_google_flow(client, db_engine, google, monkeypatch):
    identity = {
        "sub": "google-user-1",
        "email": "google@example.test",
        "email_verified": True,
        "name": "Google User",
    }

    def exchange(request, timeout):
        if request.full_url == "https://oauth2.googleapis.com/token":
            body = parse_qs(request.data.decode())
            assert body["client_id"] == [google.google_client_id]
            assert body["redirect_uri"] == [google.google_redirect_uri]
            challenge = (
                base64.urlsafe_b64encode(hashlib.sha256(body["code_verifier"][0].encode()).digest())
                .rstrip(b"=")
                .decode()
            )
            assert challenge == query["code_challenge"][0]
            return io.BytesIO(json.dumps({"access_token": "mock-google-token"}).encode())
        assert request.full_url == "https://openidconnect.googleapis.com/v1/userinfo"
        assert request.get_header("Authorization") == "Bearer mock-google-token"
        return io.BytesIO(json.dumps(identity).encode())

    monkeypatch.setattr(oauth, "urlopen", exchange)
    for attempt in range(2):
        start = client.post("/api/auth/google/start")
        assert start.status_code == 200
        data = start.json()
        query = parse_qs(urlsplit(data["authorization_url"]).query)
        assert query["state"] == [data["state"]]
        assert query["code_challenge_method"] == ["S256"]
        assert data["poll_token"] not in data["authorization_url"]
        payload = {key: data[key] for key in ("state", "poll_token")}
        assert client.post("/api/auth/google/poll", json=payload).json() is None
        assert (
            client.post(
                "/api/auth/google/poll", json={**payload, "poll_token": "x" * 43}
            ).status_code
            == 401
        )
        callback = client.get(
            "/api/auth/google/callback", params={"state": data["state"], "code": "mock-code"}
        )
        assert callback.status_code == 200
        assert callback.headers["cache-control"] == "no-store"
        assert (
            client.get(
                "/api/auth/google/callback", params={"state": data["state"], "code": "mock-code"}
            ).status_code
            == 400
        )
        result = client.post("/api/auth/google/poll", json=payload)
        assert result.status_code == 200
        result = result.json()
        assert result["user"]["email"] == identity["email"]
        if attempt == 0:
            uid = result["user"]["uid"]
        assert result["user"]["uid"] == uid
        assert (
            client.get(
                "/api/auth/me", headers={"Authorization": f"Bearer {result['access_token']}"}
            ).status_code
            == 200
        )
        assert client.post("/api/auth/google/poll", json=payload).status_code == 401

    with Session(db_engine) as session:
        assert session.get(User, uid).password_hash is None
        assert session.query(Wallet).filter_by(user_uid=uid).count() == 1


def test_google_rejects_missing_config_cancel_and_expired(client, google):
    google.google_client_id = ""
    assert client.post("/api/auth/google/start").status_code == 503
    google.google_client_id = "test-client"
    data = client.post("/api/auth/google/start").json()
    payload = {key: data[key] for key in ("state", "poll_token")}
    assert (
        client.get(
            "/api/auth/google/callback", params={"state": data["state"], "error": "access_denied"}
        ).status_code
        == 400
    )
    assert client.post("/api/auth/google/poll", json=payload).status_code == 401
    data = client.post("/api/auth/google/start").json()
    payload = {key: data[key] for key in ("state", "poll_token")}
    oauth._sessions[data["state"]].expires_at = 0
    assert (
        client.get(
            "/api/auth/google/callback", params={"state": data["state"], "code": "mock-code"}
        ).status_code
        == 400
    )
    assert client.post("/api/auth/google/poll", json=payload).status_code == 401


def test_google_links_existing_email_after_password_confirmation(
    client, db_engine, google, monkeypatch
):
    email = "existing@example.test"
    registered = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "test-password",
            "display_name": "Existing",
            "phone": "0123456789",
        },
    )
    assert registered.status_code == 201
    uid = registered.json()["user"]["uid"]
    with Session(db_engine) as session, session.begin():
        original_hash = session.get(User, uid).password_hash
        session.query(Wallet).filter_by(user_uid=uid).one().balance_points = 123

    identity = oauth.GoogleIdentity(sub="google-existing-user", email=email, email_verified=True)
    monkeypatch.setattr(
        oauth,
        "_exchange_code",
        lambda *_: identity,
    )

    def start():
        data = client.post("/api/auth/google/start").json()
        payload = {key: data[key] for key in ("state", "poll_token")}
        assert (
            client.get(
                "/api/auth/google/callback", params={"state": data["state"], "code": "mock-code"}
            ).status_code
            == 200
        )
        return payload

    def poll(payload, **extra):
        return client.post("/api/auth/google/poll", json={**payload, **extra})

    payload = start()
    assert poll(payload, link_password="test-password").status_code == 401
    challenge = poll(payload)
    assert challenge.status_code == 200
    assert challenge.json() == {"link_required": True, "email": email}
    assert challenge.headers["cache-control"] == "no-store"
    assert poll(payload, link_password="wrong-password").status_code == 401
    assert poll(payload, link_password="test-password").status_code == 401
    with Session(db_engine) as session:
        assert session.get(User, uid).google_subject_hash is None

    payload = start()
    assert poll(payload).json()["link_required"] is True
    assert (
        poll({**payload, "poll_token": "x" * 43}, link_password="test-password").status_code == 401
    )
    linked = poll(payload, link_password="test-password")
    assert linked.status_code == 200
    assert linked.json()["user"]["uid"] == uid
    assert linked.json()["user"]["display_name"] == "Existing"
    assert linked.json()["user"]["phone"] == "0123456789"
    assert poll(payload).status_code == 401
    me = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {linked.json()['access_token']}"}
    )
    assert me.json()["uid"] == uid
    assert poll(start()).json()["user"]["uid"] == uid

    # The Google subject remains authoritative even if the email changes.
    identity = identity.model_copy(update={"email": "changed@example.test"})
    assert poll(start()).json()["user"]["uid"] == uid
    identity = identity.model_copy(update={"sub": "different-google-user", "email": email})
    assert poll(start()).status_code == 401
    login = client.post("/api/auth/login", json={"email": email, "password": "test-password"})
    assert login.status_code == 200
    assert login.json()["user"]["uid"] == uid

    with Session(db_engine) as session:
        user = session.get(User, uid)
        assert user.password_hash == original_hash
        assert user.google_subject_hash == hashlib.sha256(b"google-existing-user").hexdigest()
        assert session.query(User).filter_by(email=email).count() == 1
        assert session.query(Wallet).filter_by(user_uid=uid).one().balance_points == 123

    with pytest.raises(RuntimeError, match="Downgrade would remove Google links"):
        migrate(db_engine, "0005", downgrade=True)


def test_google_legacy_account_survives_migration(db_engine):
    identity = oauth.GoogleIdentity(
        sub="legacy-google-user", email="legacy@example.test", email_verified=True
    )
    subject_hash = hashlib.sha256(identity.sub.encode()).hexdigest()
    with Session(db_engine) as session:
        original = AuthService(session).login_google(identity)
        assert original.user.uid == f"google_{subject_hash}"
    migrate(db_engine, "0005", downgrade=True)
    migrate(db_engine)
    with Session(db_engine) as session:
        assert session.get(User, original.user.uid).google_subject_hash == subject_hash
        assert session.query(Wallet).filter_by(user_uid=original.user.uid).count() == 1
    with Session(db_engine) as session:
        result = AuthService(session).login_google(
            identity.model_copy(update={"email": "new@example.test"})
        )
        assert result.user.uid == original.user.uid
        assert result.user.email == identity.email


def test_google_rejects_disabled_and_unverified_accounts(db_engine):
    from app.core.exceptions import AuthenticationError

    identity = oauth.GoogleIdentity(
        sub="disabled-google-user", email="disabled@example.test", email_verified=True
    )
    with Session(db_engine) as session:
        result = AuthService(session).login_google(identity)
    with Session(db_engine) as session, session.begin():
        session.get(User, result.user.uid).status = "DISABLED"
    with Session(db_engine) as session:
        with pytest.raises(AuthenticationError):
            AuthService(session).login_google(identity)
        with pytest.raises(AuthenticationError):
            AuthService(session).login_google(identity.model_copy(update={"email_verified": False}))


def test_google_callback_log_redacts_query():
    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        "",
        0,
        '%s - "%s %s HTTP/%s" %d',
        ("local", "GET", "/api/auth/google/callback?code=mock-code&state=mock-state", "1.1", 200),
        None,
    )
    assert oauth.redact_google_callback(record)
    assert "mock-code" not in record.getMessage()
    assert "/api/auth/google/callback" in record.getMessage()
