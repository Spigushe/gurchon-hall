"""My table notes in the report

Eighteenth revision, only one of v1.2.2 (`docs/lots/13c-retours-usage/plan.md`, A8).
It adds `tournament_report.include_my_notes`, not null boolean, true by default: the
box "Include my table notes" of the report options. Ticked, the snapshot carries the
note of my line (`participation.notes` of "Moi"), as it did unconditionally since the
tournament report lot; unticked, it omits it. The setting lives on the server, which
builds the snapshot, like `include_opponent_notes`.

**`ADD COLUMN`, without recreating the table**, on the pattern of R12, R14 and R15:
SQLite adds a `NOT NULL` column in place as soon as it has a default, without copying
rows. No data is converted: an existing report takes the default value, true, so its
next version is identical to what it would have been before the revision (v1.2.2
causes no version to be cut by itself). No index: the server never looks a report up
by this field. The upgrade has no guard and **renders offline** (`upgrade
b3f1c7a9e2d4:e6d2a4b8c1f5 --sql`).

**Downgrade**: `ALTER TABLE tournament_report DROP COLUMN` (SQLite 3.35 or later),
refused (`RuntimeError`, before any change, number quoted) as soon as a report has
the box unticked: it is the only value it would lose, a user choice that no new
upgrade would restore. It therefore does not render offline, like that of R14: its
guard reads the database.

Revision ID: e6d2a4b8c1f5
Revises: b3f1c7a9e2d4
Create Date: 2026-11-27 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'e6d2a4b8c1f5'
down_revision: str | Sequence[str] | None = 'b3f1c7a9e2d4'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _require_my_notes_everywhere() -> None:
    """Refuses the downgrade as soon as a report excludes my table notes. Precedes any
    change; does not render offline, since it reads the database.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration e6d2a4b8c1f5 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no report "
            "excludes the table notes of its author. Downgrade on a "
            'real connection. The upgrade does render offline.'
        )
    bind = op.get_bind()
    excluded = bind.execute(
        sa.text(
            'SELECT COUNT(*) FROM tournament_report WHERE include_my_notes = 0'
        )
    ).scalar_one()
    if not excluded:
        return
    raise RuntimeError(
        'Migration e6d2a4b8c1f5 (downgrade) aborted before any '
        f'change: {excluded} report(s) exclude the table notes '
        "of their author. This setting is a user choice, that "
        'nothing would restore after a new upgrade (the box would come back '
        'ticked); tick it again or give up going back below v1.2.2.'
    )


def upgrade() -> None:
    """Adds `tournament_report.include_my_notes`, not null, true by default."""
    op.add_column(
        'tournament_report',
        sa.Column(
            'include_my_notes',
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
    )


def downgrade() -> None:
    """Removes the column, refused if a report has the box unticked."""
    _require_my_notes_everywhere()
    op.drop_column('tournament_report', 'include_my_notes')
