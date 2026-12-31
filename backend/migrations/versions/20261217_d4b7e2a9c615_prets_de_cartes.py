"""Card loans

Twenty-second revision, only one of Lot 14b (v2.5, `docs/lots/14b-prets/plan.md`,
A1). It creates three tables and widens the `/sync` journal, without converting any
data:

* `loan` (new): a loan of an account: `direction` (`out`, I lend; `in`, I am lent to,
  CHECK `ck_loan_loan_direction`), the person (`player_id`, composite key
  (`player_id`, `user_id`) to `player`), `lent_on`, `due_on` (optional, not before
  `lent_on`: `ck_loan_due_on_not_before_lent_on`), `notes`, timestamps; uniqueness
  (`id`, `user_id`, `direction`), target of `loan_line`; index on the account;
  identifier never reassigned (`AUTOINCREMENT`, like R11);
* `loan_line` (new): a lent printing and its quantity (≥ 1), with `user_id` and
  `direction` copied from the loan by the composite key (`loan_id`, `user_id`,
  `direction`) to `loan` (`ON DELETE CASCADE`); the source of an outgoing line,
  `inventory_id` (composite key to `inventory`) or `deck_id` (composite key to
  `deck`), exactly one of the two for an outgoing loan; for a borrowing, never a
  storage and at most the deck the borrowed card serves (D19, CHECK revised at step
  A2 of the lot, on 2026-12-21, on this same revision, which was not in production)
  (`ck_loan_line_one_source`, `ck_loan_line_source_by_direction`); printing and
  language by foreign keys, like `deck_card`; three indexes (the loan, the source
  deck, and the account with the printing for the sums of takes);
* `loan_return` (new): a return of a line: key (`loan_line_id`, `returned_on`),
  quantity ≥ 1, deleted with its line (`ON DELETE CASCADE`);
* `sync_operation`: column `loan_id` (identifier, without foreign key, like
  `inventory_id` at R20); the type and kind CHECKs gain `loan.create`, `loan.update`,
  `loan.return`, `loan.delete` and the kind `loan`.

The model goes to 36 tables and twenty-two revisions.

**Recreation of the journal by hand, no batch mode**, like R7 to R21: drop the two
named indexes, rename the table (`sync_operation_avant_d4b7e2a9c615`), create the new
one with the fixed DDL of R21 extended with `loan_id` and the new values, copy the
rows (`INSERT … SELECT` of the R21 columns, `loan_id` NULL), drop the old one. No
table targets `sync_operation`: the rename rewrites nothing elsewhere. The three new
tables only target tables that are not recreated here.

**Offline.** The upgrade has no guard and reads nothing: it renders offline (`upgrade
c18e5a7d3f20:d4b7e2a9c615 --sql`).

**Downgrade**: refused (`RuntimeError`, before any change, with figures) as soon as a
loan exists or a loan operation appears in the journal (type `loan.*`, kind `loan` or
`loan_id` filled in): the R21 schema cannot represent them, and removing an operation
from the journal would turn a replay into a second application (a return is a delta).
Otherwise, the journal is recreated in its R21 shape, to the character, and the three
tables dropped. It does not render offline: its guard reads the data.

Revision ID: d4b7e2a9c615
Revises: c18e5a7d3f20
Create Date: 2026-12-17 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'd4b7e2a9c615'
down_revision: str | Sequence[str] | None = 'c18e5a7d3f20'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_d4b7e2a9c615'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

LOAN_DIRECTIONS = ('out', 'in')

# Enumeration values, in the order of `SyncOperationType` and `SyncResourceKind`
# (`app.models.enums`), which the text of the CHECKs reproduces.
SYNC_OPERATION_TYPES_R21 = (
    'stock.upsert',
    'stock.delete',
    'deck.create',
    'deck.update',
    'deck.delete',
    'deck_card.upsert',
    'deck_card.delete',
    'bundle.deposit',
    'player.create',
    'player.update',
    'player.delete',
    'venue.create',
    'venue.update',
    'venue.delete',
    'tournament.create',
    'tournament.update',
    'tournament.delete',
    'game.create',
    'game.update',
    'game.delete',
    'inventory.create',
    'inventory.update',
    'inventory.delete',
    'stock.transfer',
    'deck_card.reprint',
)
SYNC_OPERATION_TYPES_LOT14B = (
    'loan.create',
    'loan.update',
    'loan.return',
    'loan.delete',
)
SYNC_RESOURCE_KINDS_R21 = (
    'card_copy',
    'deck',
    'deck_card',
    'bundle',
    'player',
    'venue',
    'tournament',
    'game',
    'inventory',
)
SYNC_RESOURCE_KINDS_LOT14B = ('loan',)
SYNC_ERROR_CODES = (
    'not_found',
    'conflict',
    'invalid',
    'unresolved_client_ref',
    'mismatched_replay',
)

# Columns of the journal at R21: copied as is in both directions.
SYNC_OPERATION_COLUMNS_R21 = (
    'id',
    'user_id',
    'operation_id',
    'batch_id',
    'operation_type',
    'request_hash',
    'status',
    'error_code',
    'error_message',
    'client_ref',
    'resource_kind',
    'deck_id',
    'card_id',
    'language_code',
    'card_set_id',
    'bundle_id',
    'player_id',
    'venue_id',
    'tournament_id',
    'game_id',
    'inventory_id',
    'recorded_at',
    'processed_at',
)


def _enum(name: str, values: Sequence[str]) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True)


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            'created_at',
            sa.DateTime(),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False,
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False,
        ),
    ]


# --------------------------------------------------------------------------
# The three loan tables
# --------------------------------------------------------------------------


def _create_loan() -> None:
    op.create_table(
        'loan',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column(
            'direction', _enum('loan_direction', LOAN_DIRECTIONS), nullable=False
        ),
        sa.Column('player_id', sa.Integer(), nullable=False),
        sa.Column('lent_on', sa.Date(), nullable=False),
        sa.Column('due_on', sa.Date(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        *_timestamps(),
        sa.CheckConstraint(
            'due_on IS NULL OR due_on >= lent_on',
            name=op.f('ck_loan_due_on_not_before_lent_on'),
        ),
        sa.ForeignKeyConstraint(
            ['player_id', 'user_id'],
            ['player.id', 'player.user_id'],
            name=op.f('fk_loan_player_id_user_id_player'),
        ),
        sa.ForeignKeyConstraint(
            ['user_id'],
            ['user_account.id'],
            name=op.f('fk_loan_user_id_user_account'),
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_loan')),
        sa.UniqueConstraint(
            'id', 'user_id', 'direction', name=op.f('uq_loan_id_user_id_direction')
        ),
        sqlite_autoincrement=True,
    )
    op.create_index(op.f('ix_loan_user_id'), 'loan', ['user_id'], unique=False)


def _create_loan_line() -> None:
    op.create_table(
        'loan_line',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('loan_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column(
            'direction', _enum('loan_direction', LOAN_DIRECTIONS), nullable=False
        ),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('inventory_id', sa.Integer(), nullable=True),
        sa.Column('deck_id', sa.Integer(), nullable=True),
        sa.CheckConstraint(
            "(direction = 'out' AND (inventory_id IS NOT NULL OR deck_id IS NOT "
            "NULL)) OR (direction = 'in' AND inventory_id IS NULL)",
            name=op.f('ck_loan_line_source_by_direction'),
        ),
        sa.CheckConstraint(
            'inventory_id IS NULL OR deck_id IS NULL',
            name=op.f('ck_loan_line_one_source'),
        ),
        sa.CheckConstraint(
            'quantity >= 1', name=op.f('ck_loan_line_quantity_positive')
        ),
        sa.ForeignKeyConstraint(
            ['card_id', 'card_set_id'],
            ['card_printing.card_id', 'card_printing.card_set_id'],
            name=op.f('fk_loan_line_card_id_card_set_id_card_printing'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_id', 'user_id'],
            ['deck.id', 'deck.user_id'],
            name=op.f('fk_loan_line_deck_id_user_id_deck'),
        ),
        sa.ForeignKeyConstraint(
            ['inventory_id', 'user_id'],
            ['inventory.id', 'inventory.user_id'],
            name=op.f('fk_loan_line_inventory_id_user_id_inventory'),
        ),
        sa.ForeignKeyConstraint(
            ['language_code'],
            ['language.code'],
            name=op.f('fk_loan_line_language_code_language'),
        ),
        sa.ForeignKeyConstraint(
            ['loan_id', 'user_id', 'direction'],
            ['loan.id', 'loan.user_id', 'loan.direction'],
            name=op.f('fk_loan_line_loan_id_user_id_direction_loan'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_loan_line')),
    )
    op.create_index(
        op.f('ix_loan_line_deck_id'), 'loan_line', ['deck_id'], unique=False
    )
    op.create_index(
        op.f('ix_loan_line_loan_id'), 'loan_line', ['loan_id'], unique=False
    )
    op.create_index(
        'ix_loan_line_user_id_card_id_language_code_card_set_id',
        'loan_line',
        ['user_id', 'card_id', 'language_code', 'card_set_id'],
        unique=False,
    )


def _create_loan_return() -> None:
    op.create_table(
        'loan_return',
        sa.Column('loan_line_id', sa.Integer(), nullable=False),
        sa.Column('returned_on', sa.Date(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.CheckConstraint(
            'quantity >= 1', name=op.f('ck_loan_return_quantity_positive')
        ),
        sa.ForeignKeyConstraint(
            ['loan_line_id'],
            ['loan_line.id'],
            name=op.f('fk_loan_return_loan_line_id_loan_line'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint(
            'loan_line_id', 'returned_on', name=op.f('pk_loan_return')
        ),
    )


def _drop_the_loan_tables() -> None:
    op.drop_table('loan_return')
    op.drop_index(
        'ix_loan_line_user_id_card_id_language_code_card_set_id',
        table_name='loan_line',
    )
    op.drop_index(op.f('ix_loan_line_loan_id'), table_name='loan_line')
    op.drop_index(op.f('ix_loan_line_deck_id'), table_name='loan_line')
    op.drop_table('loan_line')
    op.drop_index(op.f('ix_loan_user_id'), table_name='loan')
    op.drop_table('loan')


# --------------------------------------------------------------------------
# sync_operation
# --------------------------------------------------------------------------


def _create_sync_operation(*, lot14b: bool) -> None:
    """The journal in its R21 shape, extended at Lot 14b with `loan_id`, the four loan
    types and the kind `loan`.
    """
    operation_types = SYNC_OPERATION_TYPES_R21 + (
        SYNC_OPERATION_TYPES_LOT14B if lot14b else ()
    )
    resource_kinds = SYNC_RESOURCE_KINDS_R21 + (
        SYNC_RESOURCE_KINDS_LOT14B if lot14b else ()
    )
    loan = [sa.Column('loan_id', sa.Integer(), nullable=True)] if lot14b else []
    op.create_table(
        'sync_operation',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('operation_id', sa.String(length=36), nullable=False),
        sa.Column('batch_id', sa.String(length=36), nullable=False),
        sa.Column(
            'operation_type',
            _enum('sync_operation_type', operation_types),
            nullable=False,
        ),
        sa.Column('request_hash', sa.String(length=64), nullable=False),
        sa.Column(
            'status',
            _enum('sync_operation_status', ('applied', 'rejected')),
            nullable=False,
        ),
        sa.Column(
            'error_code',
            _enum('sync_error_code', SYNC_ERROR_CODES),
            nullable=True,
        ),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('client_ref', sa.String(length=64), nullable=True),
        sa.Column(
            'resource_kind',
            _enum('sync_resource_kind', resource_kinds),
            nullable=True,
        ),
        sa.Column('deck_id', sa.Integer(), nullable=True),
        sa.Column('card_id', sa.Integer(), nullable=True),
        sa.Column('language_code', sa.String(length=8), nullable=True),
        sa.Column('card_set_id', sa.Integer(), nullable=True),
        sa.Column('bundle_id', sa.Integer(), nullable=True),
        sa.Column('player_id', sa.Integer(), nullable=True),
        sa.Column('venue_id', sa.Integer(), nullable=True),
        sa.Column('tournament_id', sa.Integer(), nullable=True),
        sa.Column('game_id', sa.Integer(), nullable=True),
        sa.Column('inventory_id', sa.Integer(), nullable=True),
        *loan,
        sa.Column('recorded_at', sa.DateTime(), nullable=False),
        sa.Column('processed_at', sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            "(status = 'rejected') = (error_code IS NOT NULL)",
            name=op.f('ck_sync_operation_error_code_iff_rejected'),
        ),
        sa.CheckConstraint(
            "status <> 'applied' OR resource_kind IS NOT NULL",
            name=op.f('ck_sync_operation_resource_kind_when_applied'),
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_sync_operation')),
        sa.UniqueConstraint(
            'user_id',
            'operation_id',
            name=op.f('uq_sync_operation_user_id_operation_id'),
        ),
    )
    op.create_index(
        'ix_sync_operation_batch_id', 'sync_operation', ['batch_id'], unique=False
    )
    op.create_index(
        'ux_sync_operation_client_ref',
        'sync_operation',
        ['user_id', 'client_ref'],
        unique=True,
        sqlite_where=APPLIED_CLIENT_REF,
        postgresql_where=APPLIED_CLIENT_REF,
    )


def _rebuild_sync_operation(*, to_lot14b: bool) -> None:
    """Recreates the journal, rows copied identically (`loan_id` NULL on upgrade,
    abandoned on downgrade, where the guard found it null everywhere).
    """
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    old = f'sync_operation{OLD_SUFFIX}'
    op.rename_table('sync_operation', old)
    _create_sync_operation(lot14b=to_lot14b)
    columns = ', '.join(SYNC_OPERATION_COLUMNS_R21)
    op.execute(f'INSERT INTO sync_operation ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# Downgrade guard
# --------------------------------------------------------------------------

_IN_LOT14B_TYPES = ', '.join(f"'{value}'" for value in SYNC_OPERATION_TYPES_LOT14B)
_IN_LOT14B_KINDS = ', '.join(f"'{value}'" for value in SYNC_RESOURCE_KINDS_LOT14B)

# What the R21 schema cannot represent.
LOT14B_DATA = {
    'loan(s)': 'SELECT COUNT(*) FROM loan',
    'loan operation(s) in the journal': (
        'SELECT COUNT(*) FROM sync_operation'
        f' WHERE operation_type IN ({_IN_LOT14B_TYPES})'
        f' OR resource_kind IN ({_IN_LOT14B_KINDS})'
        ' OR loan_id IS NOT NULL'
    ),
}


def _require_no_loan() -> None:
    """Refuses the downgrade as soon as loans have been used.

    A loan, its lines and its returns have no place under R21; a loan operation
    removed from the journal would be applied again at its replay (a return is a
    delta). One therefore does not go back below Lot 14b once loans have been used;
    the backup from before going live is then the only way back. The guard precedes
    any change.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration d4b7e2a9c615 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no loan exists or "
            "is journalled. Downgrade on a real connection. The upgrade "
            'does render offline.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT14B_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label}: {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration d4b7e2a9c615 (downgrade) aborted before any '
        f'change: the database uses loans ({detail}). The schema '
        "from before Lot 14b cannot represent them, and removing an "
        'operation from the journal would make its replay apply again.'
    )


def upgrade() -> None:
    _create_loan()
    _create_loan_line()
    _create_loan_return()
    _rebuild_sync_operation(to_lot14b=True)


def downgrade() -> None:
    _require_no_loan()
    _rebuild_sync_operation(to_lot14b=False)
    _drop_the_loan_tables()
