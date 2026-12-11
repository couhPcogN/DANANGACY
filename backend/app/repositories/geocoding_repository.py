import math
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import GeocodingRateLimitError, GeocodingUnavailableError
from app.models.geocoding import GeocodingCache, GeocodingClientLimit, GeocodingProviderState

HARD_MIN_NOMINATIM_INTERVAL_MS = 1100
INBOUND_WINDOW_SECONDS = 60


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class GeocodingRepository:
    """PostgreSQL-coordinated persistence for outbound single-owner pacing, cache, and limits."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def _is_postgresql(self) -> bool:
        bind = self.session.get_bind()
        return bind is not None and bind.dialect.name == "postgresql"

    def _db_now(self) -> datetime:
        if self._is_postgresql():
            raw = self.session.scalar(select(func.clock_timestamp()))
            if isinstance(raw, datetime):
                return _ensure_utc(raw)
        return datetime.now(UTC)

    def _lock_provider_row(self, provider_name: str, db_now: datetime) -> GeocodingProviderState:
        stmt = select(GeocodingProviderState).where(
            GeocodingProviderState.provider_name == provider_name
        )
        if self._is_postgresql():
            stmt = stmt.with_for_update()
        row = self.session.scalar(stmt)
        if row is not None:
            return row

        try:
            with self.session.begin_nested():
                self.session.add(
                    GeocodingProviderState(
                        provider_name=provider_name,
                        runtime_enabled=True,
                        active_owner_id=None,
                        owner_acquired_at=None,
                        next_allowed_at=db_now,
                        cooldown_until=None,
                    )
                )
        except IntegrityError:
            pass

        row = self.session.scalar(stmt)
        if row is None:
            raise GeocodingUnavailableError("Không thể khởi tạo trạng thái điều phối geocoding.")
        return row

    def check_and_increment_client_limit(
        self,
        client_key: str,
        *,
        limit_per_minute: int,
        max_entries: int,
    ) -> None:
        """Atomically enforce per-client fixed-window inbound rate limit."""
        with self.session.begin():
            db_now = self._db_now()
            expired_cutoff = db_now - timedelta(seconds=INBOUND_WINDOW_SECONDS)
            self.session.execute(
                delete(GeocodingClientLimit).where(
                    GeocodingClientLimit.window_start <= expired_cutoff
                )
            )

            stmt = select(GeocodingClientLimit).where(GeocodingClientLimit.client_key == client_key)
            if self._is_postgresql():
                stmt = stmt.with_for_update()
            row = self.session.scalar(stmt)

            if row is None:
                total = self.session.scalar(select(func.count()).select_from(GeocodingClientLimit))
                if total is not None and total >= max_entries:
                    # Fail-closed rather than evicting active windows (prevents table-fill bypass).
                    raise GeocodingRateLimitError(
                        "Hệ thống đang quá tải truy vấn. Vui lòng thử lại sau ít giây.",
                        retry_after=5,
                    )
                try:
                    with self.session.begin_nested():
                        self.session.add(
                            GeocodingClientLimit(
                                client_key=client_key,
                                window_start=db_now,
                                request_count=1,
                            )
                        )
                    return
                except IntegrityError:
                    row = self.session.scalar(stmt)
                    if row is None:
                        raise GeocodingRateLimitError(
                            "Giới hạn truy vấn tạm thời bận. Vui lòng thử lại sau.",
                            retry_after=1,
                        )

            window_start = _ensure_utc(row.window_start)
            elapsed = (db_now - window_start).total_seconds()
            if elapsed >= INBOUND_WINDOW_SECONDS:
                row.window_start = db_now
                row.request_count = 1
                return

            if row.request_count >= limit_per_minute:
                retry_after = max(1, math.ceil(INBOUND_WINDOW_SECONDS - elapsed))
                raise GeocodingRateLimitError(
                    "Bạn đang tìm kiếm quá nhanh. Vui lòng thử lại sau ít giây.",
                    retry_after=retry_after,
                )

            row.request_count += 1

    def acquire_outbound_slot(
        self,
        provider_name: str,
        owner_id: str,
        *,
        min_interval_ms: int,
    ) -> None:
        """Conservatively acquire the single app-wide outbound owner in PostgreSQL."""
        effective_interval_ms = max(HARD_MIN_NOMINATIM_INTERVAL_MS, min_interval_ms)
        with self.session.begin():
            db_now = self._db_now()
            state = self._lock_provider_row(provider_name, db_now)

            if not state.runtime_enabled:
                raise GeocodingUnavailableError("Dịch vụ tìm kiếm địa điểm bên ngoài đang tạm tắt.")

            if state.cooldown_until is not None:
                cooldown_until = _ensure_utc(state.cooldown_until)
                if cooldown_until > db_now:
                    retry_after = max(1, math.ceil((cooldown_until - db_now).total_seconds()))
                    raise GeocodingRateLimitError(
                        "Nhà cung cấp bản đồ đang yêu cầu tạm giãn cách. Vui lòng thử lại sau.",
                        retry_after=retry_after,
                    )

            if state.active_owner_id is not None:
                raise GeocodingRateLimitError(
                    "Hệ thống tìm kiếm đang xử lý yêu cầu khác. Vui lòng thử lại sau giây lát.",
                    retry_after=max(1, math.ceil(effective_interval_ms / 1000)),
                )

            next_allowed = _ensure_utc(state.next_allowed_at)
            if next_allowed > db_now:
                retry_after = max(1, math.ceil((next_allowed - db_now).total_seconds()))
                raise GeocodingRateLimitError(
                    "Hệ thống tìm kiếm đang trong khoảng giãn cách an toàn. Vui lòng thử lại sau.",
                    retry_after=retry_after,
                )

            # Atomic conditional update also guards non-locking dialects like SQLite.
            updated = self.session.execute(
                update(GeocodingProviderState)
                .where(
                    GeocodingProviderState.id == state.id,
                    GeocodingProviderState.active_owner_id.is_(None),
                )
                .values(active_owner_id=owner_id, owner_acquired_at=db_now)
            )
            if updated.rowcount != 1:
                raise GeocodingRateLimitError(
                    "Hệ thống tìm kiếm đang xử lý yêu cầu khác. Vui lòng thử lại sau giây lát.",
                    retry_after=max(1, math.ceil(effective_interval_ms / 1000)),
                )

    def release_outbound_slot(
        self,
        provider_name: str,
        owner_id: str,
        *,
        min_interval_ms: int,
        advance_pacing: bool = True,
        cooldown_seconds: int | None = None,
        disable_provider: bool = False,
    ) -> None:
        """Release the single outbound owner and record post-request pacing/cooldown/disable."""
        effective_interval_ms = max(HARD_MIN_NOMINATIM_INTERVAL_MS, min_interval_ms)
        with self.session.begin():
            db_now = self._db_now()
            stmt = select(GeocodingProviderState).where(
                GeocodingProviderState.provider_name == provider_name
            )
            if self._is_postgresql():
                stmt = stmt.with_for_update()
            state = self.session.scalar(stmt)
            if state is None or state.active_owner_id != owner_id:
                return

            state.active_owner_id = None
            state.owner_acquired_at = None

            if advance_pacing:
                candidate_next = db_now + timedelta(milliseconds=effective_interval_ms)
                current_next = _ensure_utc(state.next_allowed_at)
                if candidate_next > current_next:
                    state.next_allowed_at = candidate_next

            if disable_provider:
                state.runtime_enabled = False
                return

            if cooldown_seconds is not None and cooldown_seconds > 0:
                try:
                    candidate_cooldown = db_now + timedelta(seconds=cooldown_seconds)
                except OverflowError:
                    state.runtime_enabled = False
                    return
                if state.cooldown_until is None:
                    state.cooldown_until = candidate_cooldown
                else:
                    existing_cooldown = _ensure_utc(state.cooldown_until)
                    if candidate_cooldown > existing_cooldown:
                        state.cooldown_until = candidate_cooldown

    def recover_stale_owner(
        self,
        provider_name: str,
        *,
        expected_owner_id: str | None = None,
        min_interval_ms: int = HARD_MIN_NOMINATIM_INTERVAL_MS,
        recovery_cooldown_seconds: int = 5,
    ) -> bool:
        """Explicit operator/recovery procedure with mandatory safety cooldown."""
        effective_interval_ms = max(HARD_MIN_NOMINATIM_INTERVAL_MS, min_interval_ms)
        with self.session.begin():
            db_now = self._db_now()
            stmt = select(GeocodingProviderState).where(
                GeocodingProviderState.provider_name == provider_name
            )
            if self._is_postgresql():
                stmt = stmt.with_for_update()
            state = self.session.scalar(stmt)
            if state is None or state.active_owner_id is None:
                return False
            if expected_owner_id is not None and state.active_owner_id != expected_owner_id:
                return False

            state.active_owner_id = None
            state.owner_acquired_at = None
            candidate_next = db_now + timedelta(milliseconds=effective_interval_ms)
            if candidate_next > _ensure_utc(state.next_allowed_at):
                state.next_allowed_at = candidate_next
            candidate_cd = db_now + timedelta(seconds=max(1, recovery_cooldown_seconds))
            if state.cooldown_until is None or candidate_cd > _ensure_utc(state.cooldown_until):
                state.cooldown_until = candidate_cd
            return True

    def set_runtime_enabled(self, provider_name: str, enabled: bool) -> None:
        """Update shared DB runtime kill-switch state (internal/admin use only)."""
        with self.session.begin():
            db_now = self._db_now()
            state = self._lock_provider_row(provider_name, db_now)
            state.runtime_enabled = enabled

    def is_runtime_enabled(self, provider_name: str) -> bool:
        """Check shared DB runtime kill-switch state."""
        with self.session.begin():
            enabled = self.session.scalar(
                select(GeocodingProviderState.runtime_enabled).where(
                    GeocodingProviderState.provider_name == provider_name
                )
            )
            return True if enabled is None else bool(enabled)

    def get_cached_results(self, cache_key: str) -> list[dict[str, Any]] | None:
        """Return valid cached results and update LRU access timestamp."""
        with self.session.begin():
            db_now = self._db_now()
            row = self.session.scalar(
                select(GeocodingCache).where(GeocodingCache.cache_key == cache_key)
            )
            if row is None:
                return None
            if _ensure_utc(row.expires_at) <= db_now:
                self.session.execute(delete(GeocodingCache).where(GeocodingCache.id == row.id))
                return None
            row.last_accessed_at = db_now
            return list(row.results_json)

    def upsert_cache_results(
        self,
        cache_key: str,
        *,
        provider_name: str,
        results: list[dict[str, Any]],
        ttl_seconds: int,
        max_entries: int,
    ) -> None:
        """Atomically upsert cached results and enforce bounded LRU eviction."""
        with self.session.begin():
            db_now = self._db_now()
            expires_at = db_now + timedelta(seconds=ttl_seconds)

            self.session.execute(delete(GeocodingCache).where(GeocodingCache.expires_at <= db_now))

            existing = self.session.scalar(
                select(GeocodingCache).where(GeocodingCache.cache_key == cache_key)
            )
            if existing is not None:
                existing.provider_name = provider_name
                existing.results_json = results
                existing.expires_at = expires_at
                existing.last_accessed_at = db_now
                return

            total = self.session.scalar(select(func.count()).select_from(GeocodingCache))
            if total is not None and total >= max_entries:
                evict_count = total - max_entries + 1
                oldest_ids = list(
                    self.session.scalars(
                        select(GeocodingCache.id)
                        .order_by(GeocodingCache.last_accessed_at.asc(), GeocodingCache.id.asc())
                        .limit(evict_count)
                    )
                )
                if oldest_ids:
                    self.session.execute(
                        delete(GeocodingCache).where(GeocodingCache.id.in_(oldest_ids))
                    )

            try:
                with self.session.begin_nested():
                    self.session.add(
                        GeocodingCache(
                            cache_key=cache_key,
                            provider_name=provider_name,
                            results_json=results,
                            expires_at=expires_at,
                            last_accessed_at=db_now,
                        )
                    )
            except IntegrityError:
                self.session.execute(
                    update(GeocodingCache)
                    .where(GeocodingCache.cache_key == cache_key)
                    .values(
                        provider_name=provider_name,
                        results_json=results,
                        expires_at=expires_at,
                        last_accessed_at=db_now,
                    )
                )
