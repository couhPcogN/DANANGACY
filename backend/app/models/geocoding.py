from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import JSON_DOCUMENT, IntegerPrimaryKey, Timestamps


class GeocodingProviderState(IntegerPrimaryKey, Timestamps, Base):
    """Single-owner coordination, pacing, cooldown, and runtime kill-switch state."""

    __tablename__ = "geocoding_provider_state"

    provider_name: Mapped[str] = mapped_column(String(50), unique=True)
    runtime_enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    active_owner_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    owner_acquired_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    next_allowed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    cooldown_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class GeocodingCache(IntegerPrimaryKey, Timestamps, Base):
    """Server-side bounded TTL+LRU cache keyed by hashed normalized query."""

    __tablename__ = "geocoding_cache"

    cache_key: Mapped[str] = mapped_column(String(64), unique=True)
    provider_name: Mapped[str] = mapped_column(String(50))
    results_json: Mapped[list] = mapped_column(JSON_DOCUMENT)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    last_accessed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class GeocodingClientLimit(IntegerPrimaryKey, Timestamps, Base):
    """Per-client fixed-window inbound rate limit state."""

    __tablename__ = "geocoding_client_limits"

    client_key: Mapped[str] = mapped_column(String(80), unique=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    request_count: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
