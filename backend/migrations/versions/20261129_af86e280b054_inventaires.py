"""Storages

Twentieth revision, only one of Lot 14 (`docs/lots/14-inventaires/plan.md`, A1, A2,
A3, A7 and A8). It files the collection: each stock entry now belongs to a storage of
the account, and each non-deleted deck draws from a storage. It is the first revision
that converts the real data of an account in production.

* `inventory` (new): the storages of an account: `name` unique per account
  (`uq_inventory_user_id_name`), `kind` (`unsorted`, `binder`, `box`, `drawer`,
  `other`), `icon` (thirty-two icons) and `color` (ten hues), null for "Non rangé"
  and for it alone (two CHECKs), `notes`, timestamps; `uq_inventory_id_user_id`,
  target of the composite keys; a single "Non rangé" per account
  (`ux_inventory_unsorted`, partial unique index); identifier never reassigned
  (`AUTOINCREMENT`, like R11);
* `card_copy`: `inventory_id` enters the primary key, in second position (`user_id`,
  `inventory_id`, `card_id`, `language_code`, `card_set_id`), with the composite key
  (`inventory_id`, `user_id`) to `inventory`;
* `deck`: `inventory_id`, composite key to `inventory`, null if and only if the deck
  is deleted (`ck_deck_inventory_iff_not_deleted`), indexed with the account
  (`ix_deck_user_id_inventory_id`);
* `sync_operation`: `inventory_id`, nullable and without foreign key, like `deck_id`;
  the CHECKs of `sync_operation_type` and `sync_resource_kind` gain
  `inventory.create`, `inventory.update`, `inventory.delete`, `stock.transfer` and
  the kind `inventory`. Lot 15 adds nothing to it: changing the storage of a deck
  will go through `deck.update`.

The model goes to 33 tables and twenty revisions.

**Conversion.** A "Non rangé" is inserted for each account of `user_account`, legacy
account included; each `card_copy` entry is attached to it; each non-deleted deck
(archived included) draws from it, each deleted deck stays without storage. No
heuristic: the whole collection from before the lot is "not stored", and all decks
draw where all the cards are, so that the availability of each entry is the same
before and after (A4). The journal is copied row by row, `inventory_id` NULL: an
operation already decided that still waits in a queue remains a replay.

**Recreation by hand, no batch mode**, like R9 to R13: drop the named indexes, rename
the table (`<table>_avant_af86e280b054`), create the new one with a fixed DDL, copy
the rows (`INSERT … SELECT`), drop the old one. A composite foreign key, a primary
key or a CHECK cannot be changed by `ALTER TABLE` under SQLite. `PRAGMA
legacy_alter_table = ON` for the duration of the revision: renaming `deck`, which
`deck_card`, `deleted_deck_card`, `participation`, `deck_version`,
`tournament_deck_version` and `deck_share` target, must not rewrite their foreign
keys to the renamed table (see R9). The foreign keys are cut by `migrations/env.py`,
which runs a final `foreign_key_check`. `deck_card` and `deleted_deck_card` no longer
depend on `card_copy` since `f3a91c47b2de` (checked at A1): recreating it touches no
other table.

**Offline.** The upgrade has no guard and reads nothing: it renders offline (`upgrade
f7a3c9e1b5d2:af86e280b054 --sql`).

**Downgrade**: refused (`RuntimeError`, before any change, with figures) as soon as
an account has a storage other than "Non rangé", an entry or a deck targets another
storage, a storage operation (`inventory.*`, `stock.transfer`, kind `inventory`, or
an `inventory_id` that does not designate a "Non rangé") appears in the journal, or a
"Non rangé" carries a note, an entry that nothing would rebuild (precedent of R19).
Otherwise, it removes the columns and the table without loss: all entries are in "Non
rangé", so the previous key stays unique. `deck` is recreated in its R13 shape then
receives `vdb_deck_id` by `ADD COLUMN`, as at R14, so that its DDL comes out to the
character. It does not render offline: its guard reads the data.

Revision ID: af86e280b054
Revises: f7a3c9e1b5d2
Create Date: 2026-11-29 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'af86e280b054'
down_revision: str | Sequence[str] | None = 'f7a3c9e1b5d2'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_af86e280b054'
UNSORTED_NAME = 'Non rangé'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")
UNSORTED = sa.text("kind = 'unsorted'")

# Enumeration values, in the order of the `StrEnum`s of `app.models.enums`, which the
# text of the CHECKs reproduces.
INVENTORY_KINDS = ('unsorted', 'binder', 'box', 'drawer', 'other')
INVENTORY_ICONS = (
    'notebook',
    'books',
    'book_open',
    'folder',
    'archive',
    'package',
    'cube',
    'tray',
    'dresser',
    'lockers',
    'toolbox',
    'treasure_chest',
    'vault',
    'briefcase',
    'suitcase',
    'backpack',
    'house',
    'desk',
    'storefront',
    'handshake',
    'tag',
    'gift',
    'star',
    'heart',
    'crown',
    'trophy',
    'sword',
    'shield',
    'skull',
    'drop',
    'moon',
    'flame',
)
INVENTORY_COLORS = (
    'neutral',
    'violet',
    'blue',
    'cyan',
    'green',
    'yellow',
    'orange',
    'red',
    'pink',
    'brown',
)
ARCHETYPES = ('bleed', 'vote', 'wall', 'toolbox', 'rush', 'combo')
SYNC_OPERATION_TYPES_R19 = (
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
)
SYNC_OPERATION_TYPES_LOT14 = (
    'inventory.create',
    'inventory.update',
    'inventory.delete',
    'stock.transfer',
)
SYNC_RESOURCE_KINDS_R19 = (
    'card_copy',
    'deck',
    'deck_card',
    'bundle',
    'player',
    'venue',
    'tournament',
    'game',
)
SYNC_RESOURCE_KINDS_LOT14 = ('inventory',)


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


def _owner_fk(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ['user_id'],
        ['user_account.id'],
        name=op.f(f'fk_{table}_user_id_user_account'),
    )


def _inventory_fk(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ['inventory_id', 'user_id'],
        ['inventory.id', 'inventory.user_id'],
        name=op.f(f'fk_{table}_inventory_id_user_id_inventory'),
    )


def _rename_away(table: str) -> str:
    old = f'{table}{OLD_SUFFIX}'
    op.rename_table(table, old)
    return old


# --------------------------------------------------------------------------
# inventory
# --------------------------------------------------------------------------


def _create_inventory() -> None:
    op.create_table(
        'inventory',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=80), nullable=False),
        sa.Column('kind', _enum('inventory_kind', INVENTORY_KINDS), nullable=False),
        sa.Column('icon', _enum('inventory_icon', INVENTORY_ICONS), nullable=True),
        sa.Column(
            'color', _enum('inventory_color', INVENTORY_COLORS), nullable=True
        ),
        sa.Column('notes', sa.Text(), nullable=True),
        *_timestamps(),
        sa.CheckConstraint(
            "(kind = 'unsorted') = (icon IS NULL)",
            name=op.f('ck_inventory_icon_iff_not_unsorted'),
        ),
        sa.CheckConstraint(
            "(kind = 'unsorted') = (color IS NULL)",
            name=op.f('ck_inventory_color_iff_not_unsorted'),
        ),
        _owner_fk('inventory'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_inventory')),
        sa.UniqueConstraint('user_id', 'name', name=op.f('uq_inventory_user_id_name')),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_inventory_id_user_id')),
        sqlite_autoincrement=True,
    )
    op.create_index(
        'ux_inventory_unsorted',
        'inventory',
        ['user_id'],
        unique=True,
        sqlite_where=UNSORTED,
        postgresql_where=UNSORTED,
    )


def _insert_the_unsorted_inventories() -> None:
    """One "Non rangé" per account, in account order."""
    op.execute(
        'INSERT INTO inventory (user_id, name, kind)'
        f" SELECT id, '{UNSORTED_NAME}', 'unsorted' FROM user_account ORDER BY id"
    )


# --------------------------------------------------------------------------
# card_copy
# --------------------------------------------------------------------------

CARD_COPY_COLUMNS = (
    'user_id',
    'card_id',
    'language_code',
    'card_set_id',
    'quantity_owned',
    'notes',
)


def _card_copy_constraints() -> list[sa.Constraint]:
    return [
        sa.CheckConstraint(
            'quantity_owned >= 0', name=op.f('ck_card_copy_quantity_owned_positive')
        ),
        sa.ForeignKeyConstraint(
            ['card_id'], ['card.id'], name=op.f('fk_card_copy_card_id_card')
        ),
        sa.ForeignKeyConstraint(
            ['card_id', 'card_set_id'],
            ['card_printing.card_id', 'card_printing.card_set_id'],
            name=op.f('fk_card_copy_card_id_card_set_id_card_printing'),
        ),
        sa.ForeignKeyConstraint(
            ['language_code'],
            ['language.code'],
            name=op.f('fk_card_copy_language_code_language'),
        ),
    ]


def _create_card_copy(*, lot14: bool) -> None:
    """`card_copy` at R20 (storage in the key) or at R19 (R9 shape)."""
    inventory = (
        [sa.Column('inventory_id', sa.Integer(), nullable=False)] if lot14 else []
    )
    inventory_fk = [_inventory_fk('card_copy')] if lot14 else []
    key = (
        ('user_id', 'inventory_id', 'card_id', 'language_code', 'card_set_id')
        if lot14
        else ('user_id', 'card_id', 'language_code', 'card_set_id')
    )
    op.create_table(
        'card_copy',
        sa.Column('user_id', sa.Integer(), nullable=False),
        *inventory,
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=False),
        sa.Column('quantity_owned', sa.Integer(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        *_card_copy_constraints(),
        *inventory_fk,
        _owner_fk('card_copy'),
        sa.PrimaryKeyConstraint(*key, name=op.f('pk_card_copy')),
    )


def _rebuild_card_copy(*, to_lot14: bool) -> None:
    """Recreates `card_copy`; on upgrade, each entry goes to the "Non rangé" of its
    account; on downgrade the storage is abandoned (guard: there is only "Non
    rangé").
    """
    old = _rename_away('card_copy')
    _create_card_copy(lot14=to_lot14)
    columns = ', '.join(CARD_COPY_COLUMNS)
    if to_lot14:
        selected = ', '.join(f'c.{name}' for name in CARD_COPY_COLUMNS)
        op.execute(
            f'INSERT INTO card_copy (inventory_id, {columns})'
            f' SELECT i.id, {selected} FROM {old} c'
            " JOIN inventory i ON i.user_id = c.user_id AND i.kind = 'unsorted'"
        )
    else:
        op.execute(f'INSERT INTO card_copy ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# deck
# --------------------------------------------------------------------------

# Columns of `deck` at R19, `vdb_deck_id` (R14) included.
DECK_COLUMNS = (
    'id',
    'user_id',
    'name',
    'discriminator',
    'created_on',
    'status',
    'archetype',
    'notes',
    'proxy_allowed',
    'archived_at',
    'deleted_at',
    'created_at',
    'updated_at',
    'vdb_deck_id',
)

# The "Non rangé" of the deck's account, for a non-deleted deck.
UNSORTED_OF_THE_DECK = (
    'CASE WHEN d.deleted_at IS NULL THEN ('
    "SELECT i.id FROM inventory i WHERE i.user_id = d.user_id AND i.kind = 'unsorted'"
    ') END'
)


def _create_deck(*, lot14: bool) -> None:
    """`deck` at R20, or in its R13 shape (without `vdb_deck_id`, which the downgrade
    then adds by `ADD COLUMN`, like R14).
    """
    lot14_columns = (
        [
            sa.Column('vdb_deck_id', sa.String(length=64), nullable=True),
            sa.Column('inventory_id', sa.Integer(), nullable=True),
        ]
        if lot14
        else []
    )
    lot14_constraints = (
        [
            sa.CheckConstraint(
                '(inventory_id IS NULL) = (deleted_at IS NOT NULL)',
                name=op.f('ck_deck_inventory_iff_not_deleted'),
            ),
            _inventory_fk('deck'),
        ]
        if lot14
        else []
    )
    op.create_table(
        'deck',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('discriminator', sa.String(length=4), nullable=False),
        sa.Column('created_on', sa.Date(), nullable=True),
        sa.Column(
            'status', _enum('deck_status', ('draft', 'active')), nullable=False
        ),
        sa.Column('archetype', _enum('deck_archetype', ARCHETYPES), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column(
            'proxy_allowed',
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column('archived_at', sa.DateTime(), nullable=True),
        sa.Column('deleted_at', sa.DateTime(), nullable=True),
        *_timestamps(),
        *lot14_columns,
        sa.CheckConstraint(
            "discriminator GLOB '[0-9][0-9][0-9][0-9]' AND discriminator <> '0000'",
            name=op.f('ck_deck_discriminator_format'),
        ),
        *lot14_constraints,
        _owner_fk('deck'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_deck')),
        sa.UniqueConstraint(
            'user_id',
            'name',
            'discriminator',
            name=op.f('uq_deck_user_id_name_discriminator'),
        ),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_deck_id_user_id')),
    )
    if lot14:
        op.create_index(
            op.f('ix_deck_user_id_inventory_id'),
            'deck',
            ['user_id', 'inventory_id'],
            unique=False,
        )
    else:
        op.add_column(
            'deck', sa.Column('vdb_deck_id', sa.String(length=64), nullable=True)
        )


def _rebuild_deck(*, to_lot14: bool) -> None:
    """Recreates `deck`; on upgrade, a non-deleted deck draws from the "Non rangé" of
    its account, a deleted deck from none.
    """
    if not to_lot14:
        op.drop_index(op.f('ix_deck_user_id_inventory_id'), table_name='deck')
    old = _rename_away('deck')
    _create_deck(lot14=to_lot14)
    columns = ', '.join(DECK_COLUMNS)
    if to_lot14:
        selected = ', '.join(f'd.{name}' for name in DECK_COLUMNS)
        op.execute(
            f'INSERT INTO deck ({columns}, inventory_id)'
            f' SELECT {selected}, {UNSORTED_OF_THE_DECK} FROM {old} d'
        )
    else:
        op.execute(f'INSERT INTO deck ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# sync_operation
# --------------------------------------------------------------------------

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
    'recorded_at',
    'processed_at',
)


def _create_sync_operation(*, lot14: bool) -> None:
    operation_types = SYNC_OPERATION_TYPES_R19 + (
        SYNC_OPERATION_TYPES_LOT14 if lot14 else ()
    )
    resource_kinds = SYNC_RESOURCE_KINDS_R19 + (
        SYNC_RESOURCE_KINDS_LOT14 if lot14 else ()
    )
    inventory = (
        [sa.Column('inventory_id', sa.Integer(), nullable=True)] if lot14 else []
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
            _enum(
                'sync_error_code',
                (
                    'not_found',
                    'conflict',
                    'invalid',
                    'unresolved_client_ref',
                    'mismatched_replay',
                ),
            ),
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
        *inventory,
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


def _rebuild_sync_operation(*, to_lot14: bool) -> None:
    """Recreates the journal, rows copied identically (`inventory_id` NULL on upgrade,
    abandoned on downgrade).
    """
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    old = _rename_away('sync_operation')
    _create_sync_operation(lot14=to_lot14)
    columns = ', '.join(SYNC_OPERATION_COLUMNS)
    op.execute(f'INSERT INTO sync_operation ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# Downgrade guard
# --------------------------------------------------------------------------

_IN_LOT14_TYPES = ', '.join(f"'{value}'" for value in SYNC_OPERATION_TYPES_LOT14)
_IN_LOT14_KINDS = ', '.join(f"'{value}'" for value in SYNC_RESOURCE_KINDS_LOT14)
_UNSORTED_IDS = "SELECT id FROM inventory WHERE kind = 'unsorted'"

# What the previous schema cannot represent, or would lose.
LOT14_DATA = {
    "storage(s) other than \"Non rangé\"": (
        "SELECT COUNT(*) FROM inventory WHERE kind <> 'unsorted'"
    ),
    "collection entry(ies) outside \"Non rangé\"": (
        f'SELECT COUNT(*) FROM card_copy WHERE inventory_id NOT IN ({_UNSORTED_IDS})'
    ),
    "deck(s) drawing from elsewhere than \"Non rangé\"": (
        'SELECT COUNT(*) FROM deck'
        f' WHERE inventory_id IS NOT NULL AND inventory_id NOT IN ({_UNSORTED_IDS})'
    ),
    'storage operation(s) in the journal': (
        'SELECT COUNT(*) FROM sync_operation'
        f' WHERE operation_type IN ({_IN_LOT14_TYPES})'
        f' OR resource_kind IN ({_IN_LOT14_KINDS})'
        f' OR (inventory_id IS NOT NULL AND inventory_id NOT IN ({_UNSORTED_IDS}))'
    ),
    "annotated \"Non rangé\"": (
        "SELECT COUNT(*) FROM inventory WHERE kind = 'unsorted' AND notes IS NOT NULL"
    ),
}


def _require_nothing_but_unsorted() -> None:
    """Refuses the downgrade as soon as storages have been used.

    The previous schema only knows one stock per account: a second storage, an entry
    or a deck stored elsewhere, a storage operation in the journal or a note on "Non
    rangé" would be lost there. Rather than sorting out what would be lost, one does
    not go back below Lot 14 once storages have been used; the backup from before
    going live is then the only way back. The guard precedes any change.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration af86e280b054 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that only the \"Non rangé\" "
            'exist. Downgrade on a real connection. The upgrade does '
            'render offline.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT14_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label}: {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration af86e280b054 (downgrade) aborted before any '
        f'change: the database uses storages ({detail}). The schema '
        "from before Lot 14 only knows one stock per account; one does not go "
        'back below Lot 14 once storages have been used.'
    )


def upgrade() -> None:
    _create_inventory()
    _insert_the_unsorted_inventories()

    op.execute('PRAGMA legacy_alter_table = ON')
    _rebuild_card_copy(to_lot14=True)
    _rebuild_deck(to_lot14=True)
    _rebuild_sync_operation(to_lot14=True)
    op.execute('PRAGMA legacy_alter_table = OFF')


def downgrade() -> None:
    _require_nothing_but_unsorted()

    op.execute('PRAGMA legacy_alter_table = ON')
    _rebuild_sync_operation(to_lot14=False)
    _rebuild_deck(to_lot14=False)
    _rebuild_card_copy(to_lot14=False)
    op.execute('PRAGMA legacy_alter_table = OFF')
    op.drop_index('ux_inventory_unsorted', table_name='inventory')
    op.drop_table('inventory')
