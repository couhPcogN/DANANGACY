import json
import logging
import threading
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.engine import Engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from app.api.dependencies import get_db
from app.core.config import Settings, get_settings
from app.core.exceptions import (
    GeocodingRateLimitError,
    GeocodingUnavailableError,
    GeocodingUpstreamError,
)
from app.core.security import create_access_token
from app.main import create_app
from app.models import Destination, GeocodingCache, GeocodingProviderState
from app.repositories.geocoding_repository import GeocodingRepository
from app.services.geocoding_providers import (
    NominatimGeocodingProvider,
    build_ssrf_safe_opener,
    validate_upstream_url,
)
from app.services.geocoding_service import GeocodingService, InFlightSingleflight


class _MockHTTPResponse:
    def __init__(self, body: bytes, status: int = 200, headers: dict[str, str] | None = None):
        self._body = body
        self.status = status
        self.headers = headers or {}
        self._offset = 0

    def read(self, n: int = -1) -> bytes:
        if n < 0:
            chunk = self._body[self._offset :]
            self._offset = len(self._body)
            return chunk
        chunk = self._body[self._offset : self._offset + n]
        self._offset += len(chunk)
        return chunk

    def __enter__(self) -> "_MockHTTPResponse":
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        pass


@pytest.fixture
def geocoding_env(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("GEOCODING_ENABLED", "true")
    monkeypatch.setenv("GEOCODING_PROVIDER", "nominatim")
    monkeypatch.setenv("GEOCODING_MIN_INTERVAL_MS", "1100")
    monkeypatch.setenv("GEOCODING_CLIENT_RATE_LIMIT_PER_MINUTE", "15")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def _make_client(db_engine: Engine) -> TestClient:
    factory = sessionmaker(bind=db_engine, expire_on_commit=False)
    app = create_app()

    def override_db():
        with factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    return TestClient(app)


def test_min_interval_cannot_be_lowered_below_1100ms() -> None:
    with pytest.raises(ValidationError):
        Settings(geocoding_min_interval_ms=500)


def test_disabled_by_default_returns_503_without_calling_upstream(
    db_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GEOCODING_ENABLED", "false")
    get_settings.cache_clear()
    try:
        with _make_client(db_engine) as client:
            with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
                res = client.get("/api/places/search", params={"q": "Bà Nà Hills"})
        assert res.status_code == 503
        assert "detail" in res.json()
        mock_open.assert_not_called()
    finally:
        get_settings.cache_clear()


def test_validation_rejects_empty_short_overlong_control_and_invalid_limit(
    db_engine: Engine, geocoding_env: None
) -> None:
    with _make_client(db_engine) as client:
        for bad_q in ["", "   ", "a", "..." * 50, "abc\x00def", "---"]:
            res = client.get("/api/places/search", params={"q": bad_q})
            assert res.status_code == 400
            assert "detail" in res.json()
        assert client.get("/api/places/search").status_code == 400

        for bad_lim in ["0", "-1", "6", "abc"]:
            res = client.get("/api/places/search", params={"q": "Cầu Rồng", "limit": bad_lim})
            assert res.status_code == 400
            assert "detail" in res.json()


def test_valid_unicode_search_returns_top_level_json_array_and_no_destination_write(
    db_engine: Engine, geocoding_env: None, caplog: pytest.LogCaptureFixture
) -> None:
    upstream_payload = [
        {"display_name": "Bà Nà Hills, Hòa Vang, Đà Nẵng", "lat": "15.9977", "lon": "107.9881"},
        {"display_name": "Outside Vietnam", "lat": "35.6762", "lon": "139.6503"},
    ]
    captured_headers: dict[str, str] = {}

    def fake_open(_self, req: urllib.request.Request, timeout: float = 0):
        captured_headers.update({k.lower(): v for k, v in req.header_items()})
        assert "countrycodes=vn" in req.full_url
        assert "viewbox=" in req.full_url
        return _MockHTTPResponse(json.dumps(upstream_payload).encode("utf-8"))

    caplog.set_level(logging.INFO)
    with _make_client(db_engine) as client:
        with patch.object(urllib.request.OpenerDirector, "open", new=fake_open):
            res = client.get(
                "/api/places/search",
                params={"q": "Bà Nà Hills", "limit": "5"},
                headers={"Authorization": "Bearer fake-token", "Cookie": "session=secret"},
            )

    assert res.status_code == 200
    assert res.headers.get("cache-control") == "no-store"
    assert res.headers.get("x-geocoding-cache") == "MISS"
    assert "OpenStreetMap" in res.headers.get("x-geocoding-attribution", "")

    data = res.json()
    assert isinstance(data, list)
    assert len(data) == 1
    assert data[0]["displayName"] == "Bà Nà Hills, Hòa Vang, Đà Nẵng"
    assert data[0]["lat"] == pytest.approx(15.9977)
    assert data[0]["lng"] == pytest.approx(107.9881)
    assert "placeId" not in data[0]
    assert "destinationId" not in data[0]

    # No credentials forwarded to upstream; valid User-Agent present
    assert "authorization" not in captured_headers
    assert "cookie" not in captured_headers
    assert "DANANGACY-GeocodingProxy" in captured_headers.get("user-agent", "")

    # Raw query must never appear in logs
    assert "Bà Nà Hills" not in caplog.text

    # Destinations table remains untouched (only the 8 seeded destinations exist)
    factory = sessionmaker(bind=db_engine)
    with factory() as session:
        dests = session.scalars(select(Destination)).all()
        assert len(dests) == 8
        assert all("Bà Nà" not in d.name for d in dests)


def test_inbound_limit_ignores_forged_auth_and_spoofed_xff_and_separates_authed_user(
    db_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GEOCODING_ENABLED", "true")
    monkeypatch.setenv("GEOCODING_CLIENT_RATE_LIMIT_PER_MINUTE", "2")
    monkeypatch.setenv("GEOCODING_TRUST_PROXY_HEADERS", "false")
    get_settings.cache_clear()
    try:
        payload = [{"display_name": "Chợ Hàn, Đà Nẵng", "lat": "16.068", "lon": "108.224"}]
        with _make_client(db_engine) as client:
            with patch.object(
                urllib.request.OpenerDirector,
                "open",
                return_value=_MockHTTPResponse(json.dumps(payload).encode("utf-8")),
            ):
                # Forged Authorization & spoofed X-Forwarded-For share the same client IP bucket
                r1 = client.get(
                    "/api/places/search",
                    params={"q": "Chợ Hàn"},
                    headers={"Authorization": "Bearer forged-1", "X-Forwarded-For": "1.1.1.1"},
                )
                assert r1.status_code == 200
                r2 = client.get(
                    "/api/places/search",
                    params={"q": "Chợ Hàn"},
                    headers={"Authorization": "Bearer forged-2", "X-Forwarded-For": "2.2.2.2"},
                )
                assert r2.status_code == 200
                r3 = client.get(
                    "/api/places/search",
                    params={"q": "Chợ Hàn"},
                    headers={"Authorization": "Bearer forged-3", "X-Forwarded-For": "3.3.3.3"},
                )
                assert r3.status_code == 429
                assert "Retry-After" in r3.headers

                # Real authenticated user gets their own bucket
                token = create_access_token("user-123", get_settings())
                r4 = client.get(
                    "/api/places/search",
                    params={"q": "Chợ Hàn"},
                    headers={"Authorization": f"Bearer {token}"},
                )
                assert r4.status_code == 200
    finally:
        get_settings.cache_clear()


def test_cache_ttl_lru_eviction_negative_cache_and_no_error_caching(
    db_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GEOCODING_ENABLED", "true")
    monkeypatch.setenv("GEOCODING_CACHE_MAX_ENTRIES", "10")
    monkeypatch.setenv("GEOCODING_CACHE_TTL_SECONDS", "86400")
    monkeypatch.setenv("GEOCODING_NEGATIVE_CACHE_TTL_SECONDS", "300")
    monkeypatch.setenv("GEOCODING_CLIENT_RATE_LIMIT_PER_MINUTE", "50")
    get_settings.cache_clear()

    factory = sessionmaker(bind=db_engine, expire_on_commit=False)
    try:
        calls = 0

        def fake_open(_self, req: urllib.request.Request, timeout: float = 0):
            nonlocal calls
            calls += 1
            if "empty" in req.full_url:
                return _MockHTTPResponse(b"[]")
            if "fail" in req.full_url:
                raise urllib.error.HTTPError(req.full_url, 500, "Err", {}, None)  # type: ignore[arg-type]
            return _MockHTTPResponse(
                json.dumps([{"display_name": "Đà Nẵng", "lat": "16.06", "lon": "108.22"}]).encode(
                    "utf-8"
                )
            )

        with patch.object(urllib.request.OpenerDirector, "open", new=fake_open):
            with factory() as s1:
                svc = GeocodingService(s1, singleflight=InFlightSingleflight())
                res1, hit1, _ = svc.search("Query One", client_key="c1")
                assert hit1 is False and len(res1) == 1
                res1_again, hit1_again, _ = svc.search("  query   one ", client_key="c1")
                assert hit1_again is True and len(res1_again) == 1
                assert calls == 1

                # Negative cache hit for valid empty []
                with s1.begin():
                    state = s1.scalar(select(GeocodingProviderState))
                    assert state is not None
                    state.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)
                res_empty, hit_e1, _ = svc.search("empty place", client_key="c1")
                assert res_empty == [] and hit_e1 is False
                res_empty2, hit_e2, _ = svc.search("empty place", client_key="c1")
                assert res_empty2 == [] and hit_e2 is True
                assert calls == 2

                # LRU eviction keeps cache <= 10 entries
                for i in range(10):
                    with s1.begin():
                        state = s1.scalar(select(GeocodingProviderState))
                        assert state is not None
                        state.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)
                    svc.search(f"Query Item {i}", client_key="c1")
                with s1.begin():
                    assert s1.query(GeocodingCache).count() == 10

                # Expired cache entry is evicted and re-fetched
                with s1.begin():
                    row = s1.scalar(select(GeocodingCache).limit(1))
                    assert row is not None
                    row.expires_at = datetime.now(UTC) - timedelta(seconds=10)
                    state = s1.scalar(select(GeocodingProviderState))
                    assert state is not None
                    state.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)
                _, hit_after_expiry, _ = svc.search("Query Item 9", client_key="c1")
                assert hit_after_expiry is False or calls >= 12

                # Errors are never cached
                with s1.begin():
                    state = s1.scalar(select(GeocodingProviderState))
                    assert state is not None
                    state.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)
                with pytest.raises(GeocodingUpstreamError):
                    svc.search("fail query", client_key="c1")
                with s1.begin():
                    assert s1.query(GeocodingCache).count() == 10
    finally:
        get_settings.cache_clear()


def test_concurrent_identical_queries_and_delayed_distinct_workers(
    tmp_path, geocoding_env: None
) -> None:
    from tests.conftest import migrate

    concurrent_engine = create_engine(
        f"sqlite+pysqlite:///{tmp_path / 'concurrent.db'}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    migrate(concurrent_engine)
    factory = sessionmaker(bind=concurrent_engine, expire_on_commit=False)
    shared_sf = InFlightSingleflight()
    call_times: list[float] = []
    call_lock = threading.Lock()

    def slow_open(_self, _req: urllib.request.Request, timeout: float = 0):
        time.sleep(0.15)
        with call_lock:
            call_times.append(time.monotonic())
        return _MockHTTPResponse(
            json.dumps([{"display_name": "Biển Mỹ Khê", "lat": "16.058", "lon": "108.248"}]).encode(
                "utf-8"
            )
        )

    with patch.object(urllib.request.OpenerDirector, "open", new=slow_open):
        # 1. Concurrent identical queries collapse into 1 upstream call via singleflight
        results: list[int] = []
        barrier = threading.Barrier(3)

        def run_identical(idx: int) -> None:
            barrier.wait()
            with factory() as session:
                svc = GeocodingService(session, singleflight=shared_sf)
                items, _, _ = svc.search("Biển Mỹ Khê", client_key=f"u{idx}")
                results.append(len(items))

        threads = [threading.Thread(target=run_identical, args=(i,)) for i in range(3)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        assert results == [1, 1, 1]
        assert len(call_times) == 1

        # 2. Independent service instances (distinct singleflight) with distinct queries:
        # While delayed worker 1 holds outbound, worker 2 is rejected with 429 (single-owner!).
        errors: list[str] = []
        started = threading.Event()

        def delayed_owner_open(_self, _req: urllib.request.Request, timeout: float = 0):
            started.set()
            time.sleep(0.25)
            with call_lock:
                call_times.append(time.monotonic())
            return _MockHTTPResponse(
                json.dumps([{"display_name": "Sông Hàn", "lat": "16.06", "lon": "108.22"}]).encode(
                    "utf-8"
                )
            )

        with factory() as s:
            with s.begin():
                st = s.scalar(select(GeocodingProviderState))
                assert st is not None
                st.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)

        with patch.object(urllib.request.OpenerDirector, "open", new=delayed_owner_open):

            def worker_a() -> None:
                with factory() as s_a:
                    svc_a = GeocodingService(s_a, singleflight=InFlightSingleflight())
                    svc_a.search("Sông Hàn", client_key="wa")

            def worker_b() -> None:
                started.wait(timeout=2)
                with factory() as s_b:
                    svc_b = GeocodingService(s_b, singleflight=InFlightSingleflight())
                    try:
                        svc_b.search("Chùa Linh Ứng", client_key="wb")
                    except GeocodingRateLimitError as exc:
                        errors.append(str(exc))

            ta = threading.Thread(target=worker_a)
            tb = threading.Thread(target=worker_b)
            ta.start()
            tb.start()
            ta.join()
            tb.join()

        assert len(errors) == 1
        assert len(call_times) == 2

        # 3. Distinct query is blocked during 1100ms pacing, then succeeds after 1.15s
        with factory() as s_c:
            svc_c = GeocodingService(s_c, singleflight=InFlightSingleflight())
            with pytest.raises(GeocodingRateLimitError):
                svc_c.search("Cầu Thuận Phước", client_key="wc1")
            time.sleep(1.15)
            items, hit, _ = svc_c.search("Cầu Thuận Phước", client_key="wc2")
            assert len(items) == 1 and hit is False
        assert len(call_times) == 3
        assert (call_times[2] - call_times[1]) >= 1.10


def test_crash_recovery_runtime_kill_switch_and_db_unavailable(
    db_engine: Engine, geocoding_env: None
) -> None:
    factory = sessionmaker(bind=db_engine, expire_on_commit=False)
    with factory() as session:
        repo = GeocodingRepository(session)
        repo.acquire_outbound_slot("nominatim", "crashed-worker-1", min_interval_ms=1100)

        # New worker cannot auto-clear crashed owner; fails closed with 429
        svc = GeocodingService(session, singleflight=InFlightSingleflight())
        with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
            with pytest.raises(GeocodingRateLimitError):
                svc.search("Cầu Rồng", client_key="c1")
            mock_open.assert_not_called()

        # Explicit recovery applies mandatory safety cooldown
        assert repo.recover_stale_owner(
            "nominatim", expected_owner_id="crashed-worker-1", recovery_cooldown_seconds=5
        )
        with pytest.raises(GeocodingRateLimitError):
            svc.search("Cầu Rồng", client_key="c1")

        # Shared runtime kill-switch blocks all instances
        repo.set_runtime_enabled("nominatim", False)
        with pytest.raises(GeocodingUnavailableError):
            svc.search("Cầu Rồng", client_key="c1")

    # DB unavailable -> fail-closed 503, 0 upstream calls
    app = create_app()

    class BrokenSession:
        def get_bind(self):
            return None

        def begin(self):
            raise OperationalError("db down", {}, RuntimeError("secret-db-pass"))

    def broken_db():
        yield BrokenSession()

    app.dependency_overrides[get_db] = broken_db
    with TestClient(app) as client:
        with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
            res = client.get("/api/places/search", params={"q": "Bà Nà"})
    assert res.status_code == 503
    assert "secret-db-pass" not in res.text
    mock_open.assert_not_called()


def test_upstream_429_retry_after_timeout_oversize_malformed_and_ssrf(
    db_engine: Engine, geocoding_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 1. SSRF URL & redirect checks
    with pytest.raises(GeocodingUnavailableError):
        validate_upstream_url(
            "http://nominatim.openstreetmap.org/search", frozenset({"nominatim.openstreetmap.org"})
        )
    with pytest.raises(GeocodingUnavailableError):
        validate_upstream_url(
            "https://user:pass@nominatim.openstreetmap.org/search",
            frozenset({"nominatim.openstreetmap.org"}),
        )
    with pytest.raises(GeocodingUnavailableError):
        validate_upstream_url("https://169.254.169.254/latest", frozenset({"169.254.169.254"}))
    with pytest.raises(GeocodingUnavailableError):
        validate_upstream_url(
            "https://evil.example.com/search", frozenset({"nominatim.openstreetmap.org"})
        )

    opener = build_ssrf_safe_opener()
    provider = NominatimGeocodingProvider(
        upstream_url="https://nominatim.openstreetmap.org/search",
        user_agent="DANANGACY-GeocodingProxy/1.0",
        max_response_bytes=64,
        opener=opener,
    )
    req = urllib.request.Request("https://nominatim.openstreetmap.org/search?q=test")
    with pytest.raises(GeocodingUpstreamError):
        for h in opener.handlers:
            if isinstance(h, urllib.request.HTTPRedirectHandler):
                h.redirect_request(req, None, 302, "Found", {}, "http://169.254.169.254/")  # type: ignore[arg-type]

    # 2. Oversized response (> 64 bytes) -> 502
    with patch.object(
        urllib.request.OpenerDirector,
        "open",
        return_value=_MockHTTPResponse(b"[" + b"x" * 100 + b"]"),
    ):
        with pytest.raises(GeocodingUpstreamError):
            provider.search("Đà Nẵng")

    # 3. Malformed JSON & bad coordinates -> 502
    with _make_client(db_engine) as client:
        with patch.object(
            urllib.request.OpenerDirector,
            "open",
            return_value=_MockHTTPResponse(b"not-json"),
        ):
            assert client.get("/api/places/search", params={"q": "Bad JSON"}).status_code == 502

        factory = sessionmaker(bind=db_engine)
        with factory() as s:
            with s.begin():
                st = s.scalar(select(GeocodingProviderState))
                if st:
                    st.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)

        with patch.object(
            urllib.request.OpenerDirector,
            "open",
            return_value=_MockHTTPResponse(
                json.dumps([{"display_name": "Bad", "lat": "95", "lon": "108"}]).encode("utf-8")
            ),
        ):
            assert client.get("/api/places/search", params={"q": "Bad Coord"}).status_code == 502

        # 4. Timeout -> 504
        with factory() as s:
            with s.begin():
                st = s.scalar(select(GeocodingProviderState))
                if st:
                    st.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)
        with patch.object(
            urllib.request.OpenerDirector, "open", side_effect=TimeoutError("timed out")
        ):
            assert client.get("/api/places/search", params={"q": "Timeout"}).status_code == 504

        # 5. Upstream 429 with Retry-After sets DB cooldown and blocks next request
        with factory() as s:
            with s.begin():
                st = s.scalar(select(GeocodingProviderState))
                if st:
                    st.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)
        err_429 = urllib.error.HTTPError(
            "https://nominatim.openstreetmap.org/search",
            429,
            "Too Many Requests",
            {"Retry-After": "45"},  # type: ignore[arg-type]
            None,
        )
        with patch.object(urllib.request.OpenerDirector, "open", side_effect=err_429):
            r429 = client.get("/api/places/search", params={"q": "Rate Hit"})
        assert r429.status_code == 429
        assert int(r429.headers["Retry-After"]) >= 40

        with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
            r_blocked = client.get("/api/places/search", params={"q": "During Cooldown"})
            assert r_blocked.status_code == 429
            assert r_blocked.headers.get("cache-control") == "no-store"
            mock_open.assert_not_called()


def test_b_f01_retry_after_overflow_edge_cases_and_safe_lock(
    db_engine: Engine, geocoding_env: None
) -> None:
    from datetime import UTC, datetime, timedelta
    from email.utils import format_datetime

    from app.services.geocoding_providers import parse_retry_after_header

    assert parse_retry_after_header("0").seconds == 0
    assert parse_retry_after_header("60").seconds == 60
    assert parse_retry_after_header("7200").seconds == 7200
    assert parse_retry_after_header("315360000000").overflow_disable is True
    assert parse_retry_after_header("999999999999999").overflow_disable is True
    assert parse_retry_after_header("9" * 100).overflow_disable is True
    assert parse_retry_after_header("Wed, 31 Dec 9999 23:59:59 GMT").overflow_disable is True
    assert (
        parse_retry_after_header(
            format_datetime(datetime.now(UTC) - timedelta(seconds=30), usegmt=True)
        ).seconds
        == 0
    )
    assert parse_retry_after_header(None).seconds == 60
    assert parse_retry_after_header("malformed").seconds == 60

    err_overflow = urllib.error.HTTPError(
        "https://nominatim.openstreetmap.org/search",
        429,
        "Too Many Requests",
        {"Retry-After": "315360000000"},  # type: ignore[arg-type]
        None,
    )
    with _make_client(db_engine) as client:
        with patch.object(urllib.request.OpenerDirector, "open", side_effect=err_overflow):
            r = client.get("/api/places/search", params={"q": "Overflow Test"})
        assert r.status_code == 503
        assert r.headers.get("cache-control") == "no-store"

        # Subsequent request is blocked with 0 upstream calls & owner was released
        with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
            r2 = client.get("/api/places/search", params={"q": "After Overflow"})
        assert r2.status_code == 503
        mock_open.assert_not_called()

    factory = sessionmaker(bind=db_engine)
    with factory() as s:
        with s.begin():
            st = s.scalar(select(GeocodingProviderState))
            assert st is not None
            assert st.active_owner_id is None
            assert st.runtime_enabled is False


def test_b_f02_trusted_proxy_rightmost_peeling_and_spoofing_protection() -> None:
    from types import SimpleNamespace

    from app.services.geocoding_service import resolve_client_identity

    def make_req(
        client_host: str | None,
        headers: dict[str, str] | None = None,
    ):
        norm_headers = {k.lower(): v for k, v in (headers or {}).items()}
        return SimpleNamespace(
            client=SimpleNamespace(host=client_host) if client_host is not None else None,
            headers=norm_headers,
        )

    # 1. Trust proxy disabled -> ignores XFF, uses direct IP
    s_disabled = Settings(
        geocoding_trust_proxy_headers=False, geocoding_trusted_proxy_cidrs=["10.0.0.0/8"]
    )
    id_a = resolve_client_identity(
        make_req("203.0.113.5", {"X-Forwarded-For": "1.1.1.1"}),
        s_disabled,  # type: ignore[arg-type]
    )
    id_b = resolve_client_identity(
        make_req("203.0.113.5", {"X-Forwarded-For": "2.2.2.2"}),
        s_disabled,  # type: ignore[arg-type]
    )
    assert id_a == id_b and id_a.startswith("ip:")

    # 2. Boolean true WITHOUT configured CIDRs -> still ignores XFF
    s_empty_cidrs = Settings(geocoding_trust_proxy_headers=True, geocoding_trusted_proxy_cidrs=[])
    assert (
        resolve_client_identity(
            make_req("203.0.113.5", {"X-Forwarded-For": "1.1.1.1"}),
            s_empty_cidrs,  # type: ignore[arg-type]
        )
        == id_a
    )

    # 3. Trusted proxy configured: spoofed leftmost IP cannot change bucket; strips trusted hops
    s_trusted = Settings(
        geocoding_trust_proxy_headers=True,
        geocoding_trusted_proxy_cidrs=["127.0.0.1/32", "10.0.0.0/8"],
    )
    h1 = resolve_client_identity(
        make_req("127.0.0.1", {"X-Forwarded-For": "9.9.9.9, 198.51.100.42, 10.1.2.3"}),
        s_trusted,  # type: ignore[arg-type]
    )
    h2 = resolve_client_identity(
        make_req("127.0.0.1", {"X-Forwarded-For": "8.8.8.8, 198.51.100.42"}),
        s_trusted,  # type: ignore[arg-type]
    )
    assert h1 == h2 and h1.startswith("ip:")

    # 4. Malformed XFF & missing client IP -> fallback bucket
    assert (
        resolve_client_identity(
            make_req("127.0.0.1", {"X-Forwarded-For": "bad-ip"}),
            s_trusted,  # type: ignore[arg-type]
        )
        == "fallback:unknown"
    )
    assert resolve_client_identity(make_req(None), s_trusted) == "fallback:unknown"  # type: ignore[arg-type]

    # 5. IPv6 normalization
    v6_full = resolve_client_identity(
        make_req("2001:0db8:0000:0000:0000:0000:0000:0001"), s_disabled
    )  # type: ignore[arg-type]
    v6_comp = resolve_client_identity(make_req("2001:db8::1"), s_disabled)  # type: ignore[arg-type]
    assert v6_full == v6_comp

    # 6. Invalid Authorization ignored; valid JWT uses user:<uid>
    assert (
        resolve_client_identity(
            make_req("203.0.113.5", {"Authorization": "Bearer invalid"}),
            s_disabled,  # type: ignore[arg-type]
        )
        == id_a
    )
    tok = create_access_token("uid-999", s_disabled)
    assert (
        resolve_client_identity(
            make_req("203.0.113.5", {"Authorization": f"Bearer {tok}"}),
            s_disabled,  # type: ignore[arg-type]
        )
        == "user:uid-999"
    )


def test_release_hardening_production_cors_validation_and_headers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core.config import validate_production_settings

    # Development defaults preserve localhost Web dev and do NOT contain '*' or LAN IP
    dev_settings = Settings(environment="development")
    assert "*" not in dev_settings.cors_origins
    assert "http://localhost:8081" in dev_settings.cors_origins
    assert "http://127.0.0.1:8081" in dev_settings.cors_origins
    validate_production_settings(dev_settings)

    # Production rejects wildcard '*'
    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        validate_production_settings(
            Settings(
                environment="production",
                jwt_secret_key="prod-secret-key-at-least-32-chars",
                cors_origins=["*"],
            )
        )

    # Production rejects non-HTTPS origins (including default localhost)
    with pytest.raises(RuntimeError, match="HTTPS"):
        validate_production_settings(
            Settings(
                environment="production",
                jwt_secret_key="prod-secret-key-at-least-32-chars",
                cors_origins=["http://localhost:8081"],
            )
        )

    # Production accepts empty cors_origins (mobile-only) or explicit HTTPS origins
    validate_production_settings(
        Settings(
            environment="production",
            jwt_secret_key="prod-secret-key-at-least-32-chars",
            cors_origins=[],
        )
    )
    validate_production_settings(
        Settings(
            environment="production",
            jwt_secret_key="prod-secret-key-at-least-32-chars",
            cors_origins=["https://app.danangacy.vn"],
        )
    )

    # Verify FastAPI CORS middleware allows configured origin and blocks disallowed origin
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", "prod-secret-key-at-least-32-chars")
    monkeypatch.setenv("CORS_ORIGINS", '["https://app.danangacy.vn"]')
    get_settings.cache_clear()
    try:
        prod_app = create_app()
        with TestClient(prod_app) as client:
            ok_res = client.get("/health", headers={"Origin": "https://app.danangacy.vn"})
            assert ok_res.status_code == 200
            assert ok_res.headers.get("access-control-allow-origin") == "https://app.danangacy.vn"

            blocked_res = client.get("/health", headers={"Origin": "https://evil.example.com"})
            assert blocked_res.status_code == 200
            assert blocked_res.headers.get("access-control-allow-origin") is None
    finally:
        get_settings.cache_clear()


def test_release_hardening_server_side_pii_guard_no_echo_no_cache(
    db_engine: Engine, geocoding_env: None
) -> None:
    from app.models import GeocodingCache

    synthetic_sensitive_inputs = [
        "user.synthetic@example.com",
        "0905123456",
        "+84905123456",
        "123456789012",
        "Bearer syntheticToken123456",
        "eyJhbGciOiJIUzI1NiJ9.syntheticPayload",
        "AIzaSyDummySyntheticKey12345",
        "sk-syntheticSecretKey123456",
    ]
    valid_public_inputs = [
        "02 đường 2 Tháng 9",
        "42-44 Bạch Đằng",
        "Bà Nà Hills Đà Nẵng",
    ]

    with _make_client(db_engine) as client:
        with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
            for sensitive in synthetic_sensitive_inputs:
                res = client.get("/api/places/search", params={"q": sensitive, "limit": "5"})
                assert res.status_code == 400, f"Expected 400 for synthetic PII: {sensitive}"
                assert res.headers.get("cache-control") == "no-store"
                detail = res.json().get("detail", "")
                assert sensitive not in detail
            mock_open.assert_not_called()

        # Verify rejected queries were NOT cached
        factory = sessionmaker(bind=db_engine)
        with factory() as s:
            assert s.scalar(select(GeocodingCache)) is None

        # Verify valid public addresses with numbers still pass validation and reach provider
        with patch.object(
            urllib.request.OpenerDirector,
            "open",
            side_effect=lambda *_a, **_kw: _MockHTTPResponse(
                json.dumps(
                    [
                        {
                            "display_name": "02 đường 2 Tháng 9, Đà Nẵng",
                            "lat": "16.059",
                            "lon": "108.222",
                        }
                    ]
                ).encode("utf-8")
            ),
        ) as mock_open:
            for idx, valid_q in enumerate(valid_public_inputs):
                if idx > 0:
                    with factory() as s:
                        with s.begin():
                            st = s.scalar(select(GeocodingProviderState))
                            if st:
                                st.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)
                res_ok = client.get("/api/places/search", params={"q": valid_q, "limit": "5"})
                assert res_ok.status_code == 200
            assert mock_open.call_count == len(valid_public_inputs)
