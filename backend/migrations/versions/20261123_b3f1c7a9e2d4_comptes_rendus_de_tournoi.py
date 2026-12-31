"""Tournament reports

Seventeenth revision, only one of the tournament report lot
(`docs/lot-compte-rendu-plan.md`, A2). It creates two tables, without touching the
existing ones:

* `tournament_report`: the report of a tournament, at most one per tournament
  (uniqueness of `tournament_id`). `id` with `AUTOINCREMENT` (a report is physically
  deleted, see R11); `user_id` and `tournament_id`, under the composite key
  (`tournament_id`, `user_id`) to `tournament`; `token`, null or eight characters of
  `[A-Za-z0-9_]` (Lot 13 format), unique, under the CHECK
  `ck_tournament_report_token_format`; `include_opponent_notes` and
  `show_previous_versions`, false by default; `created_at`. Index on `user_id` for
  the reports of an account;
* `tournament_report_version`: a frozen version: `report_id` (deleted with its
  report, `ON DELETE CASCADE`), `number` (≥ 1, unique per report), `created_at` and
  `snapshot`, the snapshot in canonical JSON. `id` with `AUTOINCREMENT`.

The model goes to 32 tables and seventeen revisions.

**No conversion**: two new tables, born empty. No new `/sync` operation type, so
`sync_operation` and its CHECKs do not move: the report goes through
`tournament.update` (field `report`). The upgrade has no guard and **renders
offline** (`upgrade dda2c510a2f2:b3f1c7a9e2d4 --sql`).

**Downgrade**: refused (`RuntimeError`, before any change, number quoted) as soon as
a report exists: its versions freeze notes and tables that nothing would rebuild
(pattern of R16). It therefore does not render offline.

Revision ID: b3f1c7a9e2d4
Revises: dda2c510a2f2
Create Date: 2026-11-23 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'b3f1c7a9e2d4'
down_revision: str | Sequence[str] | None = 'dda2c510a2f2'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REPORT_INDEX = 'ix_tournament_report_user_id'


def _create_tournament_report() -> None:
    op.create_table(
        'tournament_report',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('tournament_id', sa.Integer(), nullable=False),
        sa.Column('token', sa.String(length=8), nullable=True),
        sa.Column(
            'include_opponent_notes',
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column(
            'show_previous_versions',
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column(
            'created_at',
            sa.DateTime(),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False,
        ),
        sa.CheckConstraint(
            "token IS NULL OR (length(token) = 8 "
            "AND token NOT GLOB '*[^A-Za-z0-9_]*')",
            name=op.f('ck_tournament_report_token_format'),
        ),
        sa.ForeignKeyConstraint(
            ['tournament_id', 'user_id'],
            ['tournament.id', 'tournament.user_id'],
            name=op.f('fk_tournament_report_tournament_id_user_id_tournament'),
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_tournament_report')),
        sa.UniqueConstraint(
            'tournament_id', name=op.f('uq_tournament_report_tournament_id')
        ),
        sa.UniqueConstraint('token', name=op.f('uq_tournament_report_token')),
        sqlite_autoincrement=True,
    )
    op.create_index(
        op.f(REPORT_INDEX), 'tournament_report', ['user_id'], unique=False
    )


def _create_tournament_report_version() -> None:
    op.create_table(
        'tournament_report_version',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('report_id', sa.Integer(), nullable=False),
        sa.Column('number', sa.Integer(), nullable=False),
        sa.Column(
            'created_at',
            sa.DateTime(),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False,
        ),
        sa.Column('snapshot', sa.Text(), nullable=False),
        sa.CheckConstraint(
            'number >= 1', name=op.f('ck_tournament_report_version_number_positive')
        ),
        sa.ForeignKeyConstraint(
            ['report_id'],
            ['tournament_report.id'],
            name=op.f('fk_tournament_report_version_report_id_tournament_report'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_tournament_report_version')),
        sa.UniqueConstraint(
            'report_id',
            'number',
            name=op.f('uq_tournament_report_version_report_id_number'),
        ),
        sqlite_autoincrement=True,
    )


def _require_no_report() -> None:
    """Refuses the downgrade as soon as a report exists. Precedes any change; does not
    render offline, since it reads the database.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration b3f1c7a9e2d4 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no report "
            "exists. Downgrade on a real connection. The upgrade does "
            'render offline.'
        )
    bind = op.get_bind()
    count = bind.execute(
        sa.text('SELECT COUNT(*) FROM tournament_report')
    ).scalar_one()
    if not count:
        return
    raise RuntimeError(
        'Migration b3f1c7a9e2d4 (downgrade) aborted before any '
        f'change: {count} tournament report(s). Their versions '
        'freeze notes and tables that nothing would rebuild after a '
        'new upgrade; delete the reports before going back '
        'below the tournament report lot.'
    )


def upgrade() -> None:
    """Creates `tournament_report` then `tournament_report_version`, empty."""
    _create_tournament_report()
    _create_tournament_report_version()


def downgrade() -> None:
    """Drops the two tables, refused if a report exists."""
    _require_no_report()
    op.drop_table('tournament_report_version')
    op.drop_index(op.f(REPORT_INDEX), table_name='tournament_report')
    op.drop_table('tournament_report')
