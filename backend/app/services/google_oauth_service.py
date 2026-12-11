"""Server-side Google authorization code flow — PostgreSQL-backed session store.

Sessions are persisted in the ``google_oauth_sessions`` table so the flow works
correctly across multiple workers and Cloud Run instances.
"""

import base64
import hashlib
import json
import logging
import secrets
import time
from collections.abc import Callable
from urllib.parse import urlencode, urlsplit
from urllib.request import Request as UrlRequest
from urllib.request import urlopen

from fastapi import HTTPException
from sqlalchemy import delete, func, select

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models.google_oauth import GoogleOAuthSessionRow
from app.schemas.auth import (
    GoogleIdentity,
    GoogleLinkRequired,
    GoogleOAuthPollRequest,
    GoogleOAuthStartResponse,
    TokenResponse,
)

SESSION_TTL = 300
MAX_SESSIONS = 256

logger = logging.getLogger(__name__)


def redact_google_callback(record: logging.LogRecord) -> bool:
    # Uvicorn access logs normally include the authorization code in the query string.
    if isinstance(record.args, tuple) and len(record.args) == 5:
        address, method, path, version, status = record.args
        if isinstance(path, str) and path.split("?", 1)[0] == "/api/auth/google/callback":
            record.args = (address, method, path.split("?", 1)[0], version, status)
    return True


def start_google() -> GoogleOAuthStartResponse:
    settings = get_settings()
    redirect = urlsplit(settings.google_redirect_uri)
    if (
        not settings.google_client_id
        or not settings.google_client_secret.get_secret_value()
        or not redirect.hostname
        or redirect.username is not None
        or redirect.password is not None
        or redirect.query
        or redirect.fragment
        or redirect.path != "/api/auth/google/callback"
        or not (
            redirect.scheme == "https"
            or (redirect.scheme == "http" and redirect.hostname in {"localhost", "127.0.0.1"})
        )
    ):
        raise HTTPException(503, "Google OAuth chưa được cấu hình hợp lệ.")

    state = secrets.token_urlsafe(32)
    poll_token = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
    now = time.time()

    with SessionLocal() as db:
        with db.begin():
            db.execute(
                delete(GoogleOAuthSessionRow).where(GoogleOAuthSessionRow.expires_at <= now)
            )
            count = db.scalar(select(func.count()).select_from(GoogleOAuthSessionRow))
            if count is not None and count >= MAX_SESSIONS:
                raise HTTPException(503, "Quá nhiều phiên Google đang chờ. Vui lòng thử lại sau.")
            db.add(
                GoogleOAuthSessionRow(
                    state=state,
                    poll_token=poll_token,
                    verifier=verifier,
                    expires_at=now + SESSION_TTL,
                )
            )

    params = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "code_challenge": challenge.rstrip(b"=").decode("ascii"),
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
    )
    return GoogleOAuthStartResponse(
        authorization_url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}",
        state=state,
        poll_token=poll_token,
        expires_in=SESSION_TTL,
    )


def _exchange_code(code: str, verifier: str) -> GoogleIdentity:
    settings = get_settings()
    request = UrlRequest(
        "https://oauth2.googleapis.com/token",
        data=urlencode(
            {
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret.get_secret_value(),
                "redirect_uri": settings.google_redirect_uri,
                "code_verifier": verifier,
                "grant_type": "authorization_code",
            }
        ).encode("ascii"),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urlopen(request, timeout=10) as response:
        token = json.load(response)["access_token"]
    request = UrlRequest(
        "https://openidconnect.googleapis.com/v1/userinfo",
        headers={"Authorization": f"Bearer {token}"},
    )
    with urlopen(request, timeout=10) as response:
        identity = GoogleIdentity.model_validate(json.load(response))
    if not identity.email_verified:
        raise ValueError("Google email is not verified")
    return identity


def complete_google(state: str, code: str | None, error: str | None) -> bool:
    # Phase 1: atomically mark callback_received and retrieve the verifier.
    verifier: str | None = None
    with SessionLocal() as db:
        with db.begin():
            row = db.execute(
                select(GoogleOAuthSessionRow)
                .where(GoogleOAuthSessionRow.state == state)
                .with_for_update()
            ).scalar_one_or_none()
            if row is None or row.expires_at <= time.time() or row.callback_received:
                return False
            row.callback_received = True
            verifier = row.verifier

    # Phase 2: exchange the authorization code (network call, no lock held).
    identity: GoogleIdentity | None = None
    failure: str | None = None
    if error or not code:
        failure = "Đăng nhập Google đã bị hủy hoặc từ chối."
    else:
        try:
            identity = _exchange_code(code, verifier)  # type: ignore[arg-type]
        except (OSError, ValueError, KeyError, TypeError):
            failure = "Không thể xác thực với Google. Vui lòng thử lại."

    # Phase 3: persist the identity or error so poll can read it.
    with SessionLocal() as db:
        with db.begin():
            row = db.execute(
                select(GoogleOAuthSessionRow)
                .where(GoogleOAuthSessionRow.state == state)
                .with_for_update()
            ).scalar_one_or_none()
            if row is None or row.expires_at <= time.time():
                return False
            row.identity_json = json.dumps(identity.model_dump()) if identity else None
            row.error = failure

    return identity is not None


def poll_google(
    payload: GoogleOAuthPollRequest,
    authenticate: Callable[[GoogleIdentity, str | None], TokenResponse | GoogleLinkRequired],
) -> TokenResponse | GoogleLinkRequired | None:
    # Phase 1: validate, optionally mark processing=True, copy identity data.
    _action: str | None = None
    _identity_data: str | None = None
    _error_msg: str | None = None

    with SessionLocal() as db:
        with db.begin():
            row = db.execute(
                select(GoogleOAuthSessionRow)
                .where(GoogleOAuthSessionRow.state == payload.state)
                .with_for_update()
            ).scalar_one_or_none()

            if (
                row is None
                or row.expires_at <= time.time()
                or not secrets.compare_digest(row.poll_token, payload.poll_token)
            ):
                raise HTTPException(401, "Phiên Google không hợp lệ hoặc đã hết hạn.")

            if row.error:
                _action = "error"
                _error_msg = row.error
                db.delete(row)
            elif row.processing:
                _action = "wait"
            elif payload.link_password is not None and not row.link_required:
                raise HTTPException(401, "Phiên liên kết Google không hợp lệ.")
            elif row.identity_json is None:
                _action = "wait"
            else:
                _action = "process"
                _identity_data = row.identity_json
                row.processing = True
        # transaction commits here (deletes error row OR sets processing=True)

    if _action == "wait":
        return None
    if _action == "error":
        raise HTTPException(401, _error_msg)

    # Phase 2: authenticate (uses service's own DB session, no OAuth lock held).
    identity = GoogleIdentity.model_validate(json.loads(_identity_data))  # type: ignore[arg-type]
    result: TokenResponse | GoogleLinkRequired | None = None
    try:
        password = (
            payload.link_password.get_secret_value() if payload.link_password is not None else None
        )
        result = authenticate(identity, password)
        return result
    finally:
        # Phase 3: clean up or reset the session row.
        with SessionLocal() as db:
            with db.begin():
                row = db.execute(
                    select(GoogleOAuthSessionRow)
                    .where(GoogleOAuthSessionRow.state == payload.state)
                    .with_for_update()
                ).scalar_one_or_none()
                if row is not None:
                    if isinstance(result, GoogleLinkRequired):
                        row.link_required = True
                        row.processing = False
                    else:
                        db.delete(row)
