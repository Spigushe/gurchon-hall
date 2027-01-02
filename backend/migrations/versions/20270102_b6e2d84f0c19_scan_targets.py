"""Targets of the card scan

Twenty-seventh revision (Lot 23, `docs/reference/modele-donnees.md`), which brings the
model to 41 tables:

* `loan_draft`: a loan being prepared, whose cards are being scanned. `loan` takes the
  identifier of the draft it comes from (`draft_id`), and a unique index on
  (`id`, `user_id`), the target of the key of `scan`;
* `scan` takes its target (Collection, deck, checklist, loan or return) and `sure`. The table is
  rebuilt: SQLite does not add a composite foreign key nor a CHECK over several columns
  to an existing table. The waiting scans keep their row and stay those of the
  Collection;
* the journal accepts five operation types (`scan.confirm_deck`, `scan.confirm_loan`,
  `scan.confirm_return`, `loan_draft.save`, `loan_draft.delete`) and the kind
  `loan_draft`. It is rebuilt too, like in R25.

No data is converted. `card_copy`, `deck` and the lines of the loans are not touched.

**Downgrade**: refused before any change as soon as a prepared loan, a loan that comes
from one, a scan with a target or an operation of this lot in the journal exists. `sure`
is dropped without a check: it only says which scans may be answered together. The
upgrade renders offline (`--sql`), the downgrade does not.

Revision ID: b6e2d84f0c19
Revises: f1d6a93b7c28
Create Date: 2027-01-02 15:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'b6e2d84f0c19'
down_revision: str | Sequence[str] | None = 'f1d6a93b7c28'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SCAN_TABLE = 'scan_before_b6e2d84f0c19'
OLD_JOURNAL_TABLE = 'sync_operation_before_b6e2d84f0c19'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

SCAN_COLUMNS = (
    'user_id, id, taken_at, closed_at, draw, card_ids, card_set_id, set_sure, '
    'language_code, read_ms, capture, zoom, straightened, device, browser, sha256, '
    'bytes, created_at, updated_at'
)

# Enum values, in the order of `app.models.enums`, which the CHECKs reproduce.
SYNC_OPERATION_TYPES_R26 = (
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
    'loan.create',
    'loan.update',
    'loan.return',
    'loan.delete',
    'tutorial.record',
    'account.set_locale',
    'account.set_card_language',
    'scan.confirm',
    'scan.delete',
    'account.set_scan_sharing',
)
SYNC_OPERATION_TYPES_R27 = (
    'scan.confirm_deck',
    'scan.confirm_loan',
    'scan.confirm_return',
    'loan_draft.save',
    'loan_draft.delete',
)
SYNC_RESOURCE_KINDS_R26 = (
    'card_copy',
    'deck',
    'deck_card',
    'bundle',
    'player',
    'venue',
    'tournament',
    'game',
    'inventory',
    'loan',
    'tutorial',
    'account',
    'scan',
)
SYNC_RESOURCE_KINDS_R27 = ('loan_draft',)
SYNC_ERROR_CODES = (
    'not_found',
    'conflict',
    'invalid',
    'unresolved_client_ref',
    'mismatched_replay',
)
SYNC_OPERATION_COLUMNS = (
    'id',
    'user_id',
    'operation_id',
    'batch_id',
    'operation_type',
    'request_hash',
    'status',
    'error_code',
    'error_message',
    'error_reason',
    'error_params',
    'error_causes',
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
    'loan_id',
    'recorded_at',
    'processed_at',
)


def _enum(name: str, values: Sequence[str]) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True)


def _timestamp(name: str) -> sa.Column:
    return sa.Column(
        name,
        sa.DateTime(),
        server_default=sa.text('(CURRENT_TIMESTAMP)'),
        nullable=False,
    )


def _foreign_keys(table: str, *pairs: tuple[str, str]) -> list[sa.ForeignKeyConstraint]:
    return [
        sa.ForeignKeyConstraint(
            [column],
            [target],
            name=op.f(f'fk_{table}_{column}_{target.split(".")[0]}'),
        )
        for column, target in pairs
    ]


# --------------------------------------------------------------------------
# Loans being prepared
# --------------------------------------------------------------------------


def _create_loan_draft() -> None:
    op.create_table(
        'loan_draft',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('direction', _enum('loan_direction', ('out', 'in')), nullable=False),
        sa.Column('player_id', sa.Integer(), nullable=False),
        sa.Column('lent_on', sa.Date(), nullable=False),
        sa.Column('due_on', sa.Date(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        _timestamp('created_at'),
        _timestamp('updated_at'),
        sa.CheckConstraint(
            'due_on IS NULL OR due_on >= lent_on',
            name=op.f('ck_loan_draft_due_on_not_before_lent_on'),
        ),
        *_foreign_keys('loan_draft', ('user_id', 'user_account.id')),
        sa.ForeignKeyConstraint(
            ['player_id', 'user_id'],
            ['player.id', 'player.user_id'],
            name=op.f('fk_loan_draft_player_id_user_id_player'),
        ),
        sa.PrimaryKeyConstraint('user_id', 'id', name=op.f('pk_loan_draft')),
    )


def _extend_loan() -> None:
    op.add_column('loan', sa.Column('draft_id', sa.String(length=36), nullable=True))
    op.create_index('ux_loan_id_user_id', 'loan', ['id', 'user_id'], unique=True)
    op.create_index(
        'ux_loan_user_id_draft_id', 'loan', ['user_id', 'draft_id'], unique=True
    )


# --------------------------------------------------------------------------
# Scans
# --------------------------------------------------------------------------


def _shot_columns() -> list[sa.Column]:
    """The conditions in which a photo was taken, as R25 wrote them."""
    return [
        sa.Column(
            'capture',
            _enum('capture_mode', ('auto', 'shutter', 'camera', 'gallery')),
            nullable=True,
        ),
        sa.Column('zoom', sa.Float(), nullable=True),
        sa.Column('straightened', sa.Float(), nullable=True),
        sa.Column('device', sa.String(length=80), nullable=True),
        sa.Column('browser', sa.String(length=80), nullable=True),
    ]


def _target_columns() -> list[sa.Column]:
    return [
        sa.Column(
            'target',
            _enum('scan_target', ('deck', 'checklist', 'loan', 'return')),
            nullable=True,
        ),
        sa.Column('deck_id', sa.Integer(), nullable=True),
        sa.Column('loan_id', sa.Integer(), nullable=True),
        sa.Column('loan_draft_id', sa.String(length=36), nullable=True),
    ]


def _target_constraints() -> list[sa.Constraint]:
    return [
        sa.CheckConstraint(
            'closed_at IS NULL OR target IS NULL',
            name=op.f('ck_scan_target_only_when_open'),
        ),
        sa.CheckConstraint(
            "(target IS NOT NULL AND target IN ('deck', 'checklist'))"
            ' = (deck_id IS NOT NULL)',
            name=op.f('ck_scan_deck_iff_deck_target'),
        ),
        sa.CheckConstraint(
            "(target IS NOT NULL AND target NOT IN ('deck', 'checklist'))"
            ' = (loan_id IS NOT NULL OR loan_draft_id IS NOT NULL)',
            name=op.f('ck_scan_loan_iff_loan_target'),
        ),
        sa.CheckConstraint(
            "loan_draft_id IS NULL OR (loan_id IS NULL AND target = 'loan')",
            name=op.f('ck_scan_draft_only_for_a_loan'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_id', 'user_id'],
            ['deck.id', 'deck.user_id'],
            name=op.f('fk_scan_deck_id_user_id_deck'),
        ),
        sa.ForeignKeyConstraint(
            ['loan_id', 'user_id'],
            ['loan.id', 'loan.user_id'],
            name=op.f('fk_scan_loan_id_user_id_loan'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['user_id', 'loan_draft_id'],
            ['loan_draft.user_id', 'loan_draft.id'],
            name=op.f('fk_scan_user_id_loan_draft_id_loan_draft'),
            ondelete='CASCADE',
        ),
    ]


def _create_scan(*, r27: bool) -> None:
    sure = [sa.Column('sure', sa.Boolean(), nullable=False)] if r27 else []
    op.create_table(
        'scan',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('taken_at', sa.DateTime(), nullable=False),
        sa.Column('closed_at', sa.DateTime(), nullable=True),
        sa.Column('draw', sa.Float(), nullable=False),
        sa.Column('card_ids', sa.JSON(), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=True),
        sa.Column('set_sure', sa.Boolean(), nullable=False),
        *sure,
        sa.Column('language_code', sa.String(length=8), nullable=True),
        sa.Column('read_ms', sa.Integer(), nullable=True),
        *(_target_columns() if r27 else []),
        *_shot_columns(),
        sa.Column('sha256', sa.String(length=64), nullable=True),
        sa.Column('bytes', sa.Integer(), nullable=False),
        _timestamp('created_at'),
        _timestamp('updated_at'),
        sa.CheckConstraint(
            '(closed_at IS NULL) = (bytes > 0)', name=op.f('ck_scan_bytes_iff_open')
        ),
        sa.CheckConstraint('draw >= 0 AND draw < 1', name=op.f('ck_scan_draw_range')),
        *_foreign_keys(
            'scan',
            ('user_id', 'user_account.id'),
            ('card_set_id', 'card_set.id'),
            ('language_code', 'language.code'),
        ),
        *(_target_constraints() if r27 else []),
        sa.PrimaryKeyConstraint('user_id', 'id', name=op.f('pk_scan')),
    )
    op.create_index('ix_scan_taken_at', 'scan', ['taken_at'])
    if r27:
        op.create_index('ix_scan_deck_id', 'scan', ['deck_id'])
        op.create_index('ix_scan_loan_id', 'scan', ['loan_id'])
        op.create_index(
            'ix_scan_user_id_loan_draft_id', 'scan', ['user_id', 'loan_draft_id']
        )


def _rebuild_scan(*, r27: bool) -> None:
    """Rebuilds `scan`, which no table points at; every row is kept."""
    op.drop_index('ix_scan_taken_at', table_name='scan')
    if not r27:
        for name in ('deck_id', 'loan_id', 'user_id_loan_draft_id'):
            op.drop_index(f'ix_scan_{name}', table_name='scan')
    op.rename_table('scan', OLD_SCAN_TABLE)
    _create_scan(r27=r27)
    added, values = (', sure', ', 0') if r27 else ('', '')
    op.execute(
        f'INSERT INTO scan ({SCAN_COLUMNS}{added}) '
        f'SELECT {SCAN_COLUMNS}{values} FROM {OLD_SCAN_TABLE}'
    )
    op.drop_table(OLD_SCAN_TABLE)


# --------------------------------------------------------------------------
# Journal
# --------------------------------------------------------------------------


def _create_sync_operation(*, r27: bool) -> None:
    operation_types = SYNC_OPERATION_TYPES_R26 + (
        SYNC_OPERATION_TYPES_R27 if r27 else ()
    )
    resource_kinds = SYNC_RESOURCE_KINDS_R26 + (SYNC_RESOURCE_KINDS_R27 if r27 else ())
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
        sa.Column('error_reason', sa.String(length=64), nullable=True),
        sa.Column('error_params', sa.JSON(), nullable=True),
        sa.Column('error_causes', sa.JSON(), nullable=True),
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
        sa.Column('loan_id', sa.Integer(), nullable=True),
        sa.Column('recorded_at', sa.DateTime(), nullable=False),
        sa.Column('processed_at', sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            "error_reason IS NULL OR status = 'rejected'",
            name=op.f('ck_sync_operation_error_reason_only_when_rejected'),
        ),
        sa.CheckConstraint(
            '(error_params IS NULL AND error_causes IS NULL)'
            ' OR error_reason IS NOT NULL',
            name=op.f('ck_sync_operation_error_details_need_reason'),
        ),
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


def _rebuild_sync_operation(*, r27: bool) -> None:
    """Rebuilds the journal; rows are copied as they are in both directions."""
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    op.rename_table('sync_operation', OLD_JOURNAL_TABLE)
    _create_sync_operation(r27=r27)
    columns = ', '.join(SYNC_OPERATION_COLUMNS)
    op.execute(
        f'INSERT INTO sync_operation ({columns}) '
        f'SELECT {columns} FROM {OLD_JOURNAL_TABLE}'
    )
    op.drop_table(OLD_JOURNAL_TABLE)


# --------------------------------------------------------------------------
# Downgrade guard
# --------------------------------------------------------------------------

R27_DATA = {
    'prepared loan(s)': 'SELECT COUNT(*) FROM loan_draft',
    'loan(s) that come from a prepared one': (
        'SELECT COUNT(*) FROM loan WHERE draft_id IS NOT NULL'
    ),
    'scan(s) for a deck or a loan': (
        'SELECT COUNT(*) FROM scan WHERE target IS NOT NULL'
    ),
    'operation(s) of Lot 23 in the journal': (
        'SELECT COUNT(*) FROM sync_operation WHERE operation_type IN '
        f'({", ".join(repr(name) for name in SYNC_OPERATION_TYPES_R27)}) '
        "OR resource_kind = 'loan_draft'"
    ),
}


def _require_no_r27_data() -> None:
    """Refuses the downgrade as soon as it would lose something. Runs before any
    change."""
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration b6e2d84f0c19 (downgrade): this direction does not render '
            'offline (`--sql`). It must first check that no prepared loan and no scan '
            'for a deck or a loan exists. Downgrade over a real connection. The '
            'upgrade does render offline.'
        )
    bind = op.get_bind()
    found = []
    for label, sql in R27_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found.append(f'{label}: {count}')
    if found:
        raise RuntimeError(
            'Migration b6e2d84f0c19 (downgrade) stopped before any change: the '
            f'database holds data of this revision ({", ".join(found)}). The '
            'previous schema cannot represent it.'
        )


def upgrade() -> None:
    _create_loan_draft()
    _extend_loan()
    _rebuild_scan(r27=True)
    _rebuild_sync_operation(r27=True)


def downgrade() -> None:
    _require_no_r27_data()
    _rebuild_sync_operation(r27=False)
    _rebuild_scan(r27=False)
    op.drop_index('ux_loan_user_id_draft_id', table_name='loan')
    op.drop_index('ux_loan_id_user_id', table_name='loan')
    op.drop_column('loan', 'draft_id')
    op.drop_table('loan_draft')
