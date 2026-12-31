"""Display name of the account

Nineteenth revision, second of v1.2.2 (`docs/lots/13c-retours-usage/plan.md`, A9). It
adds `user_account.display_name` (`VARCHAR(64)`, nullable): the name the user
chooses, from the Account screen, to sign their line in a tournament report (P4). It
is not the address book's "Moi", which remains a renamable player of Lot 7, nor the
username, public sign-in handle. The input schema trims the input and turns it into
NULL if empty, so that a value in the database is never blank.

**`ADD COLUMN`, without recreating the table**, on the pattern of R12, R14 and R15:
SQLite adds a nullable column without a default in place, without copying rows.
`user_account` is targeted by the foreign keys of all private data: recreating it
would have forced copying them all. No data is converted: every existing account
stays without a name, and its reports keep `@username` (A12). No index: the server
never looks an account up by this field, and it is not unique. The upgrade has no
guard and **renders offline** (`upgrade e6d2a4b8c1f5:f7a3c9e1b5d2 --sql`).

**Downgrade**: `ALTER TABLE user_account DROP COLUMN` (SQLite 3.35 or later), refused
(`RuntimeError`, before any change, number quoted) as soon as an account has a
display name: it is a user entry, which no new upgrade would restore, like the VDB
link of R14. It therefore does not render offline, like those of R14 and R18: its
guard reads the database. A name already frozen in a report version
(`my_display_name` of the snapshot) does not depend on the column and survives the
downgrade.

Revision ID: f7a3c9e1b5d2
Revises: e6d2a4b8c1f5
Create Date: 2026-11-27 14:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'f7a3c9e1b5d2'
down_revision: str | Sequence[str] | None = 'e6d2a4b8c1f5'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _require_no_display_name() -> None:
    """Refuses the downgrade as soon as an account has a display name. Precedes any
    change; does not render offline, since it reads the database.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration f7a3c9e1b5d2 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no account has a "
            'display name. Downgrade on a real connection. The upgrade '
            'does render offline.'
        )
    bind = op.get_bind()
    named = bind.execute(
        sa.text('SELECT COUNT(*) FROM user_account WHERE display_name IS NOT NULL')
    ).scalar_one()
    if not named:
        return
    raise RuntimeError(
        'Migration f7a3c9e1b5d2 (downgrade) aborted before any '
        f'change: {named} account(s) have a display name. This name is '
        "a user entry, that nothing would restore after a "
        'new upgrade; clear it from the Account screen or give up '
        'going back below v1.2.2.'
    )


def upgrade() -> None:
    """Adds `user_account.display_name`, nullable, empty everywhere."""
    op.add_column(
        'user_account',
        sa.Column('display_name', sa.String(length=64), nullable=True),
    )


def downgrade() -> None:
    """Removes the column, refused if an account has a display name."""
    _require_no_display_name()
    op.drop_column('user_account', 'display_name')
