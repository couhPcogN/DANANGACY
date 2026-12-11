"""Persist Google OAuth sessions in PostgreSQL to support multi-worker deployments.

Revision ID: 0007
Revises: 0006
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "google_oauth_sessions",
        sa.Column("state", sa.String(length=64), nullable=False),
        sa.Column("poll_token", sa.String(length=64), nullable=False),
        sa.Column("verifier", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.Float(), nullable=False),
        sa.Column("callback_received", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("identity_json", sa.Text(), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("processing", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("link_required", sa.Boolean(), server_default="false", nullable=False),
        sa.PrimaryKeyConstraint("state", name=op.f("pk_google_oauth_sessions")),
    )
    op.create_index(
        "ix_google_oauth_sessions_expires_at",
        "google_oauth_sessions",
        ["expires_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_google_oauth_sessions_expires_at", table_name="google_oauth_sessions")
    op.drop_table("google_oauth_sessions")
