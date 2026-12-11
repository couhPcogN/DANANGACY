"""Persist Google account links while preserving existing user identifiers.

Revision ID: 0006
Revises: 0005
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("google_subject_hash", sa.String(64), nullable=True))
    users = sa.table("users", sa.column("uid"), sa.column("google_subject_hash"))
    connection = op.get_bind()
    # Legacy Google accounts already use the SHA-256 subject as their UID suffix.
    for uid in (
        connection.execute(
            sa.select(users.c.uid).where(users.c.uid.like("google\\_%", escape="\\"))
        )
        .scalars()
        .all()
    ):
        suffix = uid.removeprefix("google_")
        if len(suffix) == 64 and all(char in "0123456789abcdef" for char in suffix):
            connection.execute(
                users.update().where(users.c.uid == uid).values(google_subject_hash=suffix)
            )
    op.create_index("ix_users_google_subject_hash", "users", ["google_subject_hash"], unique=True)


def downgrade() -> None:
    users = sa.table("users", sa.column("uid"), sa.column("google_subject_hash"))
    links = op.get_bind().execute(
        sa.select(users.c.uid, users.c.google_subject_hash).where(
            users.c.google_subject_hash.is_not(None)
        )
    )
    if any(uid != f"google_{subject_hash}" for uid, subject_hash in links):
        raise RuntimeError("Downgrade would remove Google links from existing accounts.")
    op.drop_index("ix_users_google_subject_hash", table_name="users")
    op.drop_column("users", "google_subject_hash")
