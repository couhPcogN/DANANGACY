from sqlalchemy import Boolean, Float, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class GoogleOAuthSessionRow(Base):
    __tablename__ = "google_oauth_sessions"

    state: Mapped[str] = mapped_column(String(64), primary_key=True)
    poll_token: Mapped[str] = mapped_column(String(64), nullable=False)
    verifier: Mapped[str] = mapped_column(String(64), nullable=False)
    # Unix timestamp (time.time()); indexed for efficient cleanup of expired rows.
    expires_at: Mapped[float] = mapped_column(Float, nullable=False, index=True)
    callback_received: Mapped[bool] = mapped_column(Boolean, server_default="false")
    identity_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    processing: Mapped[bool] = mapped_column(Boolean, server_default="false")
    link_required: Mapped[bool] = mapped_column(Boolean, server_default="false")
