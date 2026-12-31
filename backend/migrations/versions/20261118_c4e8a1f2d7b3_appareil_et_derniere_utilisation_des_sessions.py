"""Device and last use of sessions

Fifteenth revision, only one of Lot 12 (`docs/lot12-plan-consolidation.md`, P1, P10,
A2, step A1). It adds two nullable columns to `auth_session`:

* `user_agent` (`VARCHAR(256)`), the `User-Agent` header of the sign-in or sign-up
  that opened the session, so that the Account screen says where each session comes
  from ("Chrome on Android");
* `last_used_at` (naive UTC date-time, like all those of the model), the last use
  recorded, which session renewal (A10) writes at most once a day.

**`ADD COLUMN`, without recreating the table**, on the pattern of R12 and R14: SQLite
adds a nullable column without a default in place, without copying rows. No data is
converted: a session opened before the lot keeps `user_agent` NULL ("unknown
device"), and `last_used_at` NULL reads as `created_at`. The CHECK
`expires_after_creation` is not touched; an expiry pushed back by renewal stays after
creation. No index: the server never looks a session up by these fields.

**Upgrade and downgrade render offline** (`upgrade 5f2b8e9d0c41:c4e8a1f2d7b3 --sql`,
and the reverse). The downgrade removes the two columns **without guard**: the device
and last use are not user entries, one is lost without harm and the other rebuilds
with use. The sessions themselves stay valid, until their current expiry.

This is the first revision applied to the production database (v1.0.0 online since
2026-11-17): the playbook backs up the database before migrating, and a trial on a
copy of the served database precedes going to production (step F).

Revision ID: c4e8a1f2d7b3
Revises: 5f2b8e9d0c41
Create Date: 2026-11-18 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = 'c4e8a1f2d7b3'
down_revision: str | Sequence[str] | None = '5f2b8e9d0c41'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Adds `auth_session.user_agent` then `last_used_at`, nullable, empty."""
    op.add_column(
        'auth_session',
        sa.Column('user_agent', sa.String(length=256), nullable=True),
    )
    op.add_column(
        'auth_session',
        sa.Column('last_used_at', sa.DateTime(), nullable=True),
    )


def downgrade() -> None:
    """Removes the two columns, without guard: nothing there is a user entry."""
    op.drop_column('auth_session', 'last_used_at')
    op.drop_column('auth_session', 'user_agent')
