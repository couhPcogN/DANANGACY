"""Add geocoding proxy state, cache, and client rate limit tables.

Revision ID: 0005
Revises: 0004
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "geocoding_provider_state",
        sa.Column("provider_name", sa.String(length=50), nullable=False),
        sa.Column("runtime_enabled", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("active_owner_id", sa.String(length=64), nullable=True),
        sa.Column("owner_acquired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_allowed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cooldown_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_geocoding_provider_state")),
        sa.UniqueConstraint(
            "provider_name", name=op.f("uq_geocoding_provider_state_provider_name")
        ),
    )
    op.create_table(
        "geocoding_cache",
        sa.Column("cache_key", sa.String(length=64), nullable=False),
        sa.Column("provider_name", sa.String(length=50), nullable=False),
        sa.Column(
            "results_json",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_accessed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_geocoding_cache")),
        sa.UniqueConstraint("cache_key", name=op.f("uq_geocoding_cache_cache_key")),
    )
    op.create_index(
        "ix_geocoding_cache_expires_at", "geocoding_cache", ["expires_at"], unique=False
    )
    op.create_index(
        "ix_geocoding_cache_last_accessed_at",
        "geocoding_cache",
        ["last_accessed_at"],
        unique=False,
    )
    op.create_table(
        "geocoding_client_limits",
        sa.Column("client_key", sa.String(length=80), nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("request_count", sa.Integer(), server_default="1", nullable=False),
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_geocoding_client_limits")),
        sa.UniqueConstraint("client_key", name=op.f("uq_geocoding_client_limits_client_key")),
    )
    op.create_index(
        "ix_geocoding_client_limits_window_start",
        "geocoding_client_limits",
        ["window_start"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_geocoding_client_limits_window_start", table_name="geocoding_client_limits")
    op.drop_table("geocoding_client_limits")
    op.drop_index("ix_geocoding_cache_last_accessed_at", table_name="geocoding_cache")
    op.drop_index("ix_geocoding_cache_expires_at", table_name="geocoding_cache")
    op.drop_table("geocoding_cache")
    op.drop_table("geocoding_provider_state")
