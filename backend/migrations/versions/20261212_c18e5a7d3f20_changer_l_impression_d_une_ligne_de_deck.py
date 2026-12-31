"""Changing the printing of a deck line

Twenty-first revision, only one of Lot 18 (v2.4,
`docs/lots/18-impression-proxy/plan.md`, A1). It adds neither table nor column: the
CHECK `ck_sync_operation_sync_operation_type` of the journal gains the type
`deck_card.reprint`, which changes in one block the printing (language × set) of a
share of a deck line. No new kind: the operation touches a deck line (`deck_card`),
and the journal keeps the line of the new printing in its existing columns.

The model stays at 33 tables; it goes to twenty-one revisions.

**Recreation by hand, no batch mode**, like R7 to R20: a CHECK cannot be changed by
`ALTER TABLE` under SQLite, and batch mode copies constraints back in an order that
varies from one process to another (measured at `f3a91c47b2de`), so that the round
trip compared to the character would only be green one time in two. Drop the two
named indexes, rename the table (`sync_operation_avant_c18e5a7d3f20`), create the new
one with the fixed DDL of R20 (only the list of types changes), copy the rows
(`INSERT … SELECT`, all columns, identifiers included), drop the old one. No table
targets `sync_operation` (the journal has no foreign key, in either direction): the
rename rewrites nothing elsewhere, `legacy_alter_table` is not necessary.

**Offline.** The upgrade has no guard and reads nothing: it renders offline (`upgrade
af86e280b054:c18e5a7d3f20 --sql`).

**Downgrade**: refused (`RuntimeError`, before any change, number quoted) as soon as
a `deck_card.reprint` operation appears in the journal. The CHECK of R20 cannot
represent it, and removing it from the journal would turn a replay into a second
application (a printing change is a delta). Otherwise, the journal is recreated in
its R20 shape, to the character, rows copied identically. It does not render offline:
its guard reads the data.

Revision ID: c18e5a7d3f20
Revises: af86e280b054
Create Date: 2026-12-12 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'c18e5a7d3f20'
down_revision: str | Sequence[str] | None = 'af86e280b054'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_c18e5a7d3f20'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

# Enumeration values, in the order of `SyncOperationType` (`app.models.enums`), which
# the text of the CHECK reproduces.
SYNC_OPERATION_TYPES_R20 = (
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
)
SYNC_OPERATION_TYPES_LOT18 = ('deck_card.reprint',)
SYNC_RESOURCE_KINDS_R20 = (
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


def _create_sync_operation(*, lot18: bool) -> None:
    """The journal in its R20 shape, apart from the list of types."""
    operation_types = SYNC_OPERATION_TYPES_R20 + (
        SYNC_OPERATION_TYPES_LOT18 if lot18 else ()
    )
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
            _enum('sync_resource_kind', SYNC_RESOURCE_KINDS_R20),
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


def _rebuild_sync_operation(*, to_lot18: bool) -> None:
    """Recreates the journal, rows copied identically in both directions."""
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    old = f'sync_operation{OLD_SUFFIX}'
    op.rename_table('sync_operation', old)
    _create_sync_operation(lot18=to_lot18)
    columns = ', '.join(SYNC_OPERATION_COLUMNS)
    op.execute(f'INSERT INTO sync_operation ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


_IN_LOT18_TYPES = ', '.join(f"'{value}'" for value in SYNC_OPERATION_TYPES_LOT18)
LOT18_DATA = {
    "printing change(s) in the journal": (
        f'SELECT COUNT(*) FROM sync_operation WHERE operation_type IN ({_IN_LOT18_TYPES})'
    ),
}


def _require_no_reprint() -> None:
    """Refuses the downgrade as soon as a printing change is journalled.

    The CHECK of R20 does not know `deck_card.reprint`, and removing these rows from
    the journal would make an already applied operation (a delta, applied twice)
    replay as new. The guard precedes any change.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration c18e5a7d3f20 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no printing "
            "change is journalled. Downgrade on a real connection. "
            'The upgrade does render offline.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT18_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label}: {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration c18e5a7d3f20 (downgrade) aborted before any '
        f'change: the /sync journal holds Lot 18 operations '
        f"({detail}). The previous schema cannot represent them, and "
        'removing them from the journal would make their replay apply again.'
    )


def upgrade() -> None:
    _rebuild_sync_operation(to_lot18=True)


def downgrade() -> None:
    _require_no_reprint()
    _rebuild_sync_operation(to_lot18=False)
