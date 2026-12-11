import json
import os
import threading
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime, timedelta
from email.utils import format_datetime
from unittest.mock import patch

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.engine import Engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from app.api.dependencies import get_db
from app.core.config import get_settings
from app.core.exceptions import (
    GeocodingRateLimitError,
    GeocodingUnavailableError,
)
from app.db.base import Base
from app.main import create_app
from app.models import GeocodingCache, GeocodingClientLimit, GeocodingProviderState
from app.repositories.geocoding_repository import GeocodingRepository
from app.services.geocoding_providers import parse_retry_after_header
from app.services.geocoding_service import GeocodingService, InFlightSingleflight
from tests.conftest import migrate

pytestmark = pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="TEST_DATABASE_URL is not configured for PostgreSQL integration tests.",
)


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
def pg_geocoding_env(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("GEOCODING_ENABLED", "true")
    monkeypatch.setenv("GEOCODING_PROVIDER", "nominatim")
    monkeypatch.setenv("GEOCODING_MIN_INTERVAL_MS", "1100")
    monkeypatch.setenv("GEOCODING_CLIENT_RATE_LIMIT_PER_MINUTE", "20")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_pg01_migration_0005_round_trip_and_metadata_alignment(db_engine: Engine) -> None:
    assert db_engine.dialect.name == "postgresql"
    with db_engine.connect() as conn:
        ctx = MigrationContext.configure(
            conn,
            opts={
                "compare_type": True,
                "include_object": lambda obj, name, type_, reflected, compare_to: (
                    not (type_ == "table" and name == "_uuid_integer_map")
                ),
            },
        )
        assert compare_metadata(ctx, Base.metadata) == []

    migrate(db_engine, "0004", downgrade=True)
    tables_after_down = set(inspect(db_engine).get_table_names())
    assert "geocoding_provider_state" not in tables_after_down
    assert "geocoding_cache" not in tables_after_down
    assert "geocoding_client_limits" not in tables_after_down

    migrate(db_engine, "head")
    tables_after_up = set(inspect(db_engine).get_table_names())
    assert {
        "geocoding_provider_state",
        "geocoding_cache",
        "geocoding_client_limits",
    } <= tables_after_up


def test_pg02_two_independent_instances_share_postgres_cache_and_state(
    db_engine: Engine, pg_geocoding_env: None
) -> None:
    factory = sessionmaker(bind=db_engine, expire_on_commit=False)
    calls = 0

    def fake_open(_self, _req: urllib.request.Request, timeout: float = 0):
        nonlocal calls
        calls += 1
        return _MockHTTPResponse(
            json.dumps(
                [{"display_name": "Cầu Rồng, Đà Nẵng", "lat": "16.061", "lon": "108.227"}]
            ).encode("utf-8")
        )

    with patch.object(urllib.request.OpenerDirector, "open", new=fake_open):
        with factory() as s1, factory() as s2:
            svc1 = GeocodingService(s1, singleflight=InFlightSingleflight())
            svc2 = GeocodingService(s2, singleflight=InFlightSingleflight())

            r1, hit1, _ = svc1.search("Cầu Rồng", client_key="inst1")
            r2, hit2, _ = svc2.search("Cầu Rồng", client_key="inst2")
            assert len(r1) == 1 and hit1 is False
            assert len(r2) == 1 and hit2 is True
            assert calls == 1


def test_pg03_concurrent_first_use_initialization(
    db_engine: Engine, pg_geocoding_env: None
) -> None:
    factory = sessionmaker(bind=db_engine, expire_on_commit=False)
    barrier = threading.Barrier(3)
    acquired: list[str] = []
    rejected: list[str] = []
    lock = threading.Lock()

    def worker(idx: int) -> None:
        barrier.wait()
        with factory() as session:
            repo = GeocodingRepository(session)
            try:
                repo.acquire_outbound_slot("nominatim", f"owner-{idx}", min_interval_ms=1100)
                with lock:
                    acquired.append(f"owner-{idx}")
            except GeocodingRateLimitError:
                with lock:
                    rejected.append(f"owner-{idx}")

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(3)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert len(acquired) == 1
    assert len(rejected) == 2
    with factory() as s:
        with s.begin():
            rows = s.scalars(select(GeocodingProviderState)).all()
            assert len(rows) == 1


def test_pg04_pg05_pg06_pg07_concurrent_delayed_and_actual_outbound_spacing(
    db_engine: Engine, pg_geocoding_env: None
) -> None:
    factory = sessionmaker(bind=db_engine, expire_on_commit=False)
    start_times: list[float] = []
    lock = threading.Lock()
    entered_upstream = threading.Event()

    def delayed_open(_self, req: urllib.request.Request, timeout: float = 0):
        with lock:
            start_times.append(time.monotonic())
        entered_upstream.set()
        time.sleep(0.2)
        return _MockHTTPResponse(
            json.dumps([{"display_name": "Bà Nà Hills", "lat": "15.997", "lon": "107.988"}]).encode(
                "utf-8"
            )
        )

    with patch.object(urllib.request.OpenerDirector, "open", new=delayed_open):
        # PG-04 + PG-06: Delayed worker holds owner; peer instance fails fast (429),
        # then hits cache after worker completes.
        peer_errors: list[int] = []

        def leader() -> None:
            with factory() as s1:
                svc1 = GeocodingService(s1, singleflight=InFlightSingleflight())
                svc1.search("Bà Nà Hills", client_key="a")

        def peer() -> None:
            entered_upstream.wait(timeout=3)
            with factory() as s2:
                svc2 = GeocodingService(s2, singleflight=InFlightSingleflight())
                try:
                    svc2.search("Bà Nà Hills", client_key="b")
                except GeocodingRateLimitError as exc:
                    peer_errors.append(exc.retry_after)

        t1 = threading.Thread(target=leader)
        t2 = threading.Thread(target=peer)
        t1.start()
        t2.start()
        t1.join()
        t2.join()
        assert len(peer_errors) == 1

        with factory() as s2:
            svc2 = GeocodingService(s2, singleflight=InFlightSingleflight())
            items, hit, _ = svc2.search("Bà Nà Hills", client_key="b2")
            assert len(items) == 1 and hit is True
        assert len(start_times) == 1

        # PG-05 + PG-07: Distinct query blocked during 1100ms, then start times >= 1100ms apart
        with factory() as s3:
            svc3 = GeocodingService(s3, singleflight=InFlightSingleflight())
            with pytest.raises(GeocodingRateLimitError):
                svc3.search("Chợ Hàn", client_key="c1")
            time.sleep(1.15)
            items2, hit2, _ = svc3.search("Chợ Hàn", client_key="c2")
            assert len(items2) == 1 and hit2 is False

        assert len(start_times) == 2
        assert (start_times[1] - start_times[0]) >= 1.10


def test_pg08_pg09_pg10_pg11_crash_db_failures_and_safe_recovery(
    db_engine: Engine, pg_geocoding_env: None
) -> None:
    factory = sessionmaker(bind=db_engine, expire_on_commit=False)

    # PG-08: Worker crash leaves active_owner_id -> next worker blocked
    with factory() as s:
        repo = GeocodingRepository(s)
        repo.acquire_outbound_slot("nominatim", "crashed-1", min_interval_ms=1100)
        svc = GeocodingService(s, singleflight=InFlightSingleflight())
        with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
            with pytest.raises(GeocodingRateLimitError):
                svc.search("Sơn Trà", client_key="u1")
            mock_open.assert_not_called()

        # PG-11: Stale owner recovery enforces mandatory safety cooldown
        assert repo.recover_stale_owner(
            "nominatim", expected_owner_id="crashed-1", recovery_cooldown_seconds=2
        )
        with pytest.raises(GeocodingRateLimitError):
            svc.search("Sơn Trà", client_key="u1")

    # PG-09: DB failure before acquire -> 503, 0 upstream calls
    app = create_app()

    class BrokenSession:
        def get_bind(self):
            return None

        def begin(self):
            raise OperationalError("down", {}, RuntimeError("secret"))

    def broken_db():
        yield BrokenSession()

    app.dependency_overrides[get_db] = broken_db
    with TestClient(app) as client:
        with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
            res = client.get("/api/places/search", params={"q": "Sơn Trà"})
        assert res.status_code == 503
        assert res.headers.get("cache-control") == "no-store"
        mock_open.assert_not_called()

    # PG-10: DB failure during release -> active_owner_id remains set (fail-closed)
    with factory() as s:
        with s.begin():
            st = s.scalar(select(GeocodingProviderState))
            assert st is not None
            st.cooldown_until = None
            st.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)

    with factory() as s:
        svc = GeocodingService(s, singleflight=InFlightSingleflight())
        with patch.object(
            urllib.request.OpenerDirector,
            "open",
            return_value=_MockHTTPResponse(
                json.dumps([{"display_name": "Sơn Trà", "lat": "16.09", "lon": "108.27"}]).encode(
                    "utf-8"
                )
            ),
        ):
            with patch.object(
                GeocodingRepository,
                "release_outbound_slot",
                side_effect=OperationalError("lost conn", {}, RuntimeError("db")),
            ):
                svc.search("Sơn Trà", client_key="u2")

    with factory() as s2:
        with s2.begin():
            st2 = s2.scalar(select(GeocodingProviderState))
            assert st2 is not None and st2.active_owner_id is not None
        svc2 = GeocodingService(s2, singleflight=InFlightSingleflight())
        with pytest.raises(GeocodingRateLimitError):
            svc2.search("Ngũ Hành Sơn", client_key="u3")


def test_pg12_retry_after_formats_and_no_shortening_over_3600(
    db_engine: Engine, pg_geocoding_env: None
) -> None:
    future_http_date = format_datetime(datetime.now(UTC) + timedelta(seconds=120), usegmt=True)
    past_http_date = format_datetime(datetime.now(UTC) - timedelta(seconds=60), usegmt=True)
    assert parse_retry_after_header("0").seconds == 0
    assert parse_retry_after_header("45").seconds == 45
    assert 115 <= (parse_retry_after_header(future_http_date).seconds or 0) <= 125
    assert parse_retry_after_header(past_http_date).seconds == 0
    assert parse_retry_after_header(None).seconds == 60
    assert parse_retry_after_header("invalid-value").seconds == 60
    assert parse_retry_after_header("7200").seconds == 7200
    assert parse_retry_after_header("315360000000").overflow_disable is True
    assert parse_retry_after_header("999999999999999").overflow_disable is True
    assert parse_retry_after_header("9" * 80).overflow_disable is True

    factory = sessionmaker(bind=db_engine, expire_on_commit=False)
    err_429 = urllib.error.HTTPError(
        "https://nominatim.openstreetmap.org/search",
        429,
        "Too Many Requests",
        {"Retry-After": "7200"},  # type: ignore[arg-type]
        None,
    )
    with factory() as s:
        svc = GeocodingService(s, singleflight=InFlightSingleflight())
        with patch.object(urllib.request.OpenerDirector, "open", side_effect=err_429):
            with pytest.raises(GeocodingRateLimitError) as exc_info:
                svc.search("Hội An", client_key="r1")
            assert exc_info.value.retry_after == 7200

    # Overflow Retry-After releases active_owner_id and durables runtime_enabled=False
    with factory() as s2:
        with s2.begin():
            st = s2.scalar(select(GeocodingProviderState))
            assert st is not None
            st.cooldown_until = None
            st.next_allowed_at = datetime.now(UTC) - timedelta(seconds=5)

    err_overflow = urllib.error.HTTPError(
        "https://nominatim.openstreetmap.org/search",
        429,
        "Too Many Requests",
        {"Retry-After": "999999999999999"},  # type: ignore[arg-type]
        None,
    )
    with factory() as s3:
        svc3 = GeocodingService(s3, singleflight=InFlightSingleflight())
        with patch.object(urllib.request.OpenerDirector, "open", side_effect=err_overflow):
            with pytest.raises(GeocodingUnavailableError):
                svc3.search("Mỹ Sơn", client_key="r2")

    with factory() as s4:
        with s4.begin():
            st4 = s4.scalar(select(GeocodingProviderState))
            assert st4 is not None
            assert st4.active_owner_id is None
            assert st4.runtime_enabled is False
        svc4 = GeocodingService(s4, singleflight=InFlightSingleflight())
        with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
            with pytest.raises(GeocodingUnavailableError):
                svc4.search("Cù Lao Chàm", client_key="r3")
            mock_open.assert_not_called()


def test_pg13_shared_kill_switch_blocks_mid_acquire_before_upstream(
    db_engine: Engine, pg_geocoding_env: None
) -> None:
    factory = sessionmaker(bind=db_engine, expire_on_commit=False)
    with factory() as s1, factory() as s2:
        svc1 = GeocodingService(s1, singleflight=InFlightSingleflight())
        repo2 = GeocodingRepository(s2)

        orig_get_cached = svc1.repository.get_cached_results
        call_count = 0

        def flip_kill_switch_on_recheck(cache_key: str):
            nonlocal call_count
            call_count += 1
            res = orig_get_cached(cache_key)
            if call_count == 2:
                # Simulate another instance disabling runtime_enabled after acquire
                repo2.set_runtime_enabled("nominatim", False)
            return res

        with patch.object(
            svc1.repository, "get_cached_results", side_effect=flip_kill_switch_on_recheck
        ):
            with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
                with pytest.raises(GeocodingUnavailableError):
                    svc1.search("Mỹ Khê", client_key="k1")
                mock_open.assert_not_called()


def test_pg14_pg15_pg16_concurrent_cache_and_inbound_limits_bounded(
    db_engine: Engine, pg_geocoding_env: None
) -> None:
    factory = sessionmaker(bind=db_engine, expire_on_commit=False)

    # PG-14: Concurrent cache upsert + bounded LRU eviction
    barrier = threading.Barrier(4)

    def upsert_worker(idx: int) -> None:
        barrier.wait()
        with factory() as s:
            repo = GeocodingRepository(s)
            repo.upsert_cache_results(
                f"key-{idx % 2}",
                provider_name="nominatim",
                results=[
                    {"displayName": "Đà Nẵng", "lat": 16.06, "lng": 108.22, "attribution": "OSM"}
                ],
                ttl_seconds=3600,
                max_entries=10,
            )

    threads = [threading.Thread(target=upsert_worker, args=(i,)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    with factory() as s:
        with s.begin():
            assert s.query(GeocodingCache).count() == 2

    # PG-15: Concurrent inbound rate-limit updates
    b_in = threading.Barrier(5)
    ok_count = 0
    rl_count = 0
    lock = threading.Lock()

    def inbound_worker() -> None:
        nonlocal ok_count, rl_count
        b_in.wait()
        with factory() as s:
            repo = GeocodingRepository(s)
            try:
                repo.check_and_increment_client_limit(
                    "same-client", limit_per_minute=3, max_entries=10
                )
                with lock:
                    ok_count += 1
            except GeocodingRateLimitError:
                with lock:
                    rl_count += 1

    t_in = [threading.Thread(target=inbound_worker) for _ in range(5)]
    for t in t_in:
        t.start()
    for t in t_in:
        t.join()
    assert ok_count == 3
    assert rl_count == 2

    # PG-16: Filling active table fails closed (429) without evicting active windows
    with factory() as s:
        repo = GeocodingRepository(s)
        for i in range(9):
            repo.check_and_increment_client_limit(f"filler-{i}", limit_per_minute=5, max_entries=10)
        with pytest.raises(GeocodingRateLimitError):
            repo.check_and_increment_client_limit(
                "attacker-new", limit_per_minute=5, max_entries=10
            )
        # Original active client is still tracked (not evicted!)
        with s.begin():
            row = s.scalar(
                select(GeocodingClientLimit).where(GeocodingClientLimit.client_key == "same-client")
            )
            assert row is not None and row.request_count == 3


def test_pg17_pg18_no_db_transaction_during_http_and_multi_engine_revisions(
    db_engine: Engine, pg_geocoding_env: None
) -> None:
    test_url = os.environ["TEST_DATABASE_URL"]
    schema = None
    with db_engine.connect() as conn:
        schema = conn.exec_driver_sql("SELECT current_schema()").scalar_one()

    # PG-18: Simulate 2 independent revisions/workers with separate SQLAlchemy Engines
    engine_rev1 = create_engine(test_url, connect_args={"options": f"-csearch_path={schema}"})
    engine_rev2 = create_engine(test_url, connect_args={"options": f"-csearch_path={schema}"})
    try:
        f1 = sessionmaker(bind=engine_rev1, expire_on_commit=False)
        f2 = sessionmaker(bind=engine_rev2, expire_on_commit=False)

        with f1() as s1, f2() as s2:
            svc1 = GeocodingService(s1, singleflight=InFlightSingleflight())
            svc2 = GeocodingService(s2, singleflight=InFlightSingleflight())

            def check_no_tx_open(_self, _req: urllib.request.Request, timeout: float = 0):
                # PG-17: No active DB transaction while waiting for upstream HTTP
                assert not s1.in_transaction()
                return _MockHTTPResponse(
                    json.dumps(
                        [{"display_name": "Bảo tàng Chăm", "lat": "16.059", "lon": "108.222"}]
                    ).encode("utf-8")
                )

            with patch.object(urllib.request.OpenerDirector, "open", new=check_no_tx_open):
                res1, hit1, _ = svc1.search("Bảo tàng Chăm", client_key="rev1")
                assert len(res1) == 1 and hit1 is False

            # Revision 2 hits shared PostgreSQL cache immediately
            with patch.object(urllib.request.OpenerDirector, "open") as mock_open:
                res2, hit2, _ = svc2.search("Bảo tàng Chăm", client_key="rev2")
                assert len(res2) == 1 and hit2 is True
                mock_open.assert_not_called()
    finally:
        engine_rev1.dispose()
        engine_rev2.dispose()
