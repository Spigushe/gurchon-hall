"""Tutorial progress

Twenty-third revision, only one of Lot 19 (`docs/lots/19-aide-utilisateur/`, D4 and
A1 to A8 of `decisions.md`). Two changes:

* the table `tutorial_progress`, one row per account and per tutorial whose outcome
  is known: primary key (`user_id`, `tutorial_key`), foreign key
  `fk_tutorial_progress_user_id_user_account` without `ON DELETE` (like all private
  data), `tutorial_key` of at most 64 characters under the CHECK
  `ck_tutorial_progress_tutorial_key_format` (lowercase, digits and hyphens),
  `status` (`dismissed`, `completed`, CHECK `ck_tutorial_progress_tutorial_status`),
  `created_at` and `updated_at`. It is born empty;
* the `sync_operation` journal, recreated so that its CHECKs accept the type
  `tutorial.record` and the kind `tutorial`. No new column: the tutorial is
  designated by the key the client sent.

It follows R22 (`d4b7e2a9c615`, card loans): the journal is taken up in its R22
shape, `loan_id`, loan types and kind included. Written first as R22 under the
identifier `d4b7e2a91c6f`, next to the loans, it was renumbered at the merge of Lot
14b, before any release to production.

The model goes to 37 tables and twenty-three revisions.

**Recreation of the journal by hand, no batch mode**, like R7 to R22 (see
`c18e5a7d3f20`): drop the two named indexes, rename the table
(`sync_operation_avant_d4b7e2a91c6f`), create the new one with the fixed DDL of R22
(only the lists of types and kinds change), copy the rows (`INSERT … SELECT`, all
columns, identifiers included), drop the old one. No table targets the journal.

**Offline.** The upgrade has no guard and reads nothing: it renders offline (`upgrade
d4b7e2a9c615:e5c9a1f37b24 --sql`).

**Downgrade**: refused (`RuntimeError`, before any change, numbers quoted) as soon as
a progress row exists or a `tutorial.record` operation appears in the journal. The
first is a user entry, that nothing would rebuild (pattern of R16 and R17); the
second, the CHECK of R22 cannot represent it (pattern of R21). Otherwise, the table
is dropped and the journal recreated in its R22 shape, to the character, rows copied
identically. It does not render offline: its guard reads the data.

Revision ID: e5c9a1f37b24
Revises: d4b7e2a9c615
Create Date: 2026-12-28 17:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'e5c9a1f37b24'
down_revision: str | Sequence[str] | None = 'd4b7e2a9c615'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_e5c9a1f37b24'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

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
SYNC_OPERATION_TYPES_R22 = SYNC_OPERATION_TYPES_R21 + (
    'loan.create',
    'loan.update',
    'loan.return',
    'loan.delete',
)
SYNC_OPERATION_TYPES_LOT19 = ('tutorial.record',)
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
SYNC_RESOURCE_KINDS_R22 = SYNC_RESOURCE_KINDS_R21 + ('loan',)
SYNC_RESOURCE_KINDS_LOT19 = ('tutorial',)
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
    'loan_id',
    'recorded_at',
    'processed_at',
)

TUTORIAL_STATUSES = ('dismissed', 'completed')
TUTORIAL_KEY_FORMAT = (
    "length(tutorial_key) BETWEEN 1 AND 64 "
    "AND tutorial_key NOT GLOB '*[^a-z0-9-]*'"
)


def _enum(name: str, values: Sequence[str]) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True)


# --------------------------------------------------------------------------
# tutorial_progress
# --------------------------------------------------------------------------


def _create_tutorial_progress() -> None:
    op.create_table(
        'tutorial_progress',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('tutorial_key', sa.String(length=64), nullable=False),
        sa.Column(
            'status', _enum('tutorial_status', TUTORIAL_STATUSES), nullable=False
        ),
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
        sa.CheckConstraint(
            TUTORIAL_KEY_FORMAT,
            name=op.f('ck_tutorial_progress_tutorial_key_format'),
        ),
        sa.ForeignKeyConstraint(
            ['user_id'],
            ['user_account.id'],
            name=op.f('fk_tutorial_progress_user_id_user_account'),
        ),
        sa.PrimaryKeyConstraint(
            'user_id', 'tutorial_key', name=op.f('pk_tutorial_progress')
        ),
    )


# --------------------------------------------------------------------------
# Journal
# --------------------------------------------------------------------------


def _create_sync_operation(*, lot19: bool) -> None:
    """The journal in its R22 shape, apart from the lists of types and kinds."""
    operation_types = SYNC_OPERATION_TYPES_R22 + (
        SYNC_OPERATION_TYPES_LOT19 if lot19 else ()
    )
    resource_kinds = SYNC_RESOURCE_KINDS_R22 + (
        SYNC_RESOURCE_KINDS_LOT19 if lot19 else ()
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


def _rebuild_sync_operation(*, to_lot19: bool) -> None:
    """Recreates the journal, rows copied identically in both directions."""
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    old = f'sync_operation{OLD_SUFFIX}'
    op.rename_table('sync_operation', old)
    _create_sync_operation(lot19=to_lot19)
    columns = ', '.join(SYNC_OPERATION_COLUMNS)
    op.execute(f'INSERT INTO sync_operation ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# Downgrade guard
# --------------------------------------------------------------------------

_IN_LOT19_TYPES = ', '.join(f"'{value}'" for value in SYNC_OPERATION_TYPES_LOT19)
LOT19_DATA = {
    'tutorial progress row(s)': 'SELECT COUNT(*) FROM tutorial_progress',
    'tutorial operation(s) in the journal': (
        f'SELECT COUNT(*) FROM sync_operation WHERE operation_type IN ({_IN_LOT19_TYPES})'
    ),
}


def _require_no_tutorial_data() -> None:
    """Refuses the downgrade as soon as a progress row or an operation of the lot
    exists.

    A progress row is a user entry; a `tutorial.record` operation, the CHECK of R22
    cannot represent it. The guard precedes any change.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration e5c9a1f37b24 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no tutorial "
            "progress exists or is journalled. Downgrade on a "
            'real connection. The upgrade does render offline.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT19_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label}: {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration e5c9a1f37b24 (downgrade) aborted before any '
        f'change: the database holds Lot 19 data ({detail}). '
        "The previous schema cannot represent it, and deleting it "
        "would lose user entries."
    )


def upgrade() -> None:
    _create_tutorial_progress()
    _rebuild_sync_operation(to_lot19=True)


def downgrade() -> None:
    _require_no_tutorial_data()
    _rebuild_sync_operation(to_lot19=False)
    op.drop_table('tutorial_progress')
