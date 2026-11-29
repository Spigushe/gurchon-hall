"""Inventaires

Vingtième révision, seule du Lot 14 (`docs/lots/14-inventaires/plan.md`, A1,
A2, A3, A7 et A8). Elle range la collection : chaque entrée de stock appartient
désormais à un rangement du compte, et chaque deck non supprimé puise dans un
rangement. C'est la première révision qui convertit les données réelles d'un
compte en production.

* `inventory` (nouvelle) — les rangements d'un compte : `name` unique par
  compte (`uq_inventory_user_id_name`), `kind` (`unsorted`, `binder`, `box`,
  `drawer`, `other`), `icon` (trente-deux pictogrammes) et `color` (dix
  teintes), nuls pour « Non rangé » et pour lui seul (deux CHECK), `notes`,
  horodatages ; `uq_inventory_id_user_id`, cible des clés composites ; un seul
  « Non rangé » par compte (`ux_inventory_unsorted`, index unique partiel) ;
  identifiant jamais réattribué (`AUTOINCREMENT`, comme R11) ;
* `card_copy` — `inventory_id` entre dans la clé primaire, en deuxième
  position (`user_id`, `inventory_id`, `card_id`, `language_code`,
  `card_set_id`), avec la clé composite (`inventory_id`, `user_id`) vers
  `inventory` ;
* `deck` — `inventory_id`, clé composite vers `inventory`, nul si et seulement
  si le deck est supprimé (`ck_deck_inventory_iff_not_deleted`), indexé avec le
  compte (`ix_deck_user_id_inventory_id`) ;
* `sync_operation` — `inventory_id`, nullable et sans clé étrangère, comme
  `deck_id` ; les CHECK de `sync_operation_type` et `sync_resource_kind`
  gagnent `inventory.create`, `inventory.update`, `inventory.delete`,
  `stock.transfer` et le genre `inventory`. Le Lot 15 n'y ajoute rien :
  changer le rangement d'un deck passera par `deck.update`.

Le modèle passe à 33 tables et vingt révisions.

**Conversion.** Un « Non rangé » est inséré pour chaque compte de
`user_account`, compte historique compris ; chaque entrée de `card_copy` lui est
rattachée ; chaque deck non supprimé (archivé compris) y puise, chaque deck
supprimé reste sans rangement. Aucune heuristique : toute la collection d'avant
le lot est « non rangée », et tous les decks puisent là où sont toutes les
cartes, si bien que la disponibilité de chaque entrée est la même avant et après
(A4). Le journal est recopié ligne à ligne, `inventory_id` à NULL : une
opération déjà tranchée qui attend encore dans une file reste un rejeu.

**Recréation à la main, pas de mode batch**, comme R9 à R13 : supprimer les
index nommés, renommer la table (`<table>_avant_af86e280b054`), créer la
nouvelle avec un DDL fixe, recopier les lignes (`INSERT … SELECT`), supprimer
l'ancienne. Une clé étrangère composite, une clé primaire ou un CHECK ne se
changent pas par `ALTER TABLE` sous SQLite. `PRAGMA legacy_alter_table = ON` le
temps de la révision : renommer `deck`, que visent `deck_card`,
`deleted_deck_card`, `participation`, `deck_version`,
`tournament_deck_version` et `deck_share`, ne doit pas réécrire leurs clés
étrangères vers la table renommée (cf. R9). Les clés étrangères sont coupées
par `migrations/env.py`, qui passe un `foreign_key_check` final.
`deck_card` et `deleted_deck_card` ne dépendent pas de `card_copy` depuis
`f3a91c47b2de` (vérifié à A1) : la recréer ne touche aucune autre table.

**Hors ligne.** La montée n'a pas de garde et ne lit rien : elle se rend hors
ligne (`upgrade f7a3c9e1b5d2:af86e280b054 --sql`).

**Descente** : refusée (`RuntimeError`, avant toute modification, chiffres à
l'appui) dès qu'un compte a un autre rangement que « Non rangé », qu'une entrée
ou un deck vise un autre rangement, qu'une opération de rangement
(`inventory.*`, `stock.transfer`, genre `inventory`, ou un `inventory_id` qui ne
désigne pas un « Non rangé ») figure au journal, ou qu'un « Non rangé » porte
une note, saisie que rien ne reconstruirait (précédent de R19). Sinon, elle
retire les colonnes et la table sans perte : toutes les entrées sont dans
« Non rangé », donc la clé d'avant reste unique. `deck` est recréée sous sa forme
de R13 puis reçoit `vdb_deck_id` par `ADD COLUMN`, comme à R14, pour que son DDL
ressorte au caractère près. Elle ne se rend pas hors ligne : sa garde lit les
données.

Revision ID: af86e280b054
Revises: f7a3c9e1b5d2
Create Date: 2026-11-29 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Identifiants de révision utilisés par Alembic.
revision: str = 'af86e280b054'
down_revision: str | Sequence[str] | None = 'f7a3c9e1b5d2'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_af86e280b054'
UNSORTED_NAME = 'Non rangé'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")
UNSORTED = sa.text("kind = 'unsorted'")

# Valeurs d'énumération, dans l'ordre des `StrEnum` de `app.models.enums`, que
# reproduit le texte des CHECK.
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
    """Un « Non rangé » par compte, dans l'ordre des comptes."""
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
    """`card_copy` à R20 (rangement dans la clé) ou à R19 (forme de R9)."""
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
    """Recrée `card_copy` ; à la montée, chaque entrée va au « Non rangé » de
    son compte, à la descente le rangement est abandonné (garde : il n'y a
    que « Non rangé »)."""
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

# Colonnes de `deck` à R19, `vdb_deck_id` (R14) comprise.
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

# Le « Non rangé » du compte du deck, pour un deck non supprimé.
UNSORTED_OF_THE_DECK = (
    'CASE WHEN d.deleted_at IS NULL THEN ('
    "SELECT i.id FROM inventory i WHERE i.user_id = d.user_id AND i.kind = 'unsorted'"
    ') END'
)


def _create_deck(*, lot14: bool) -> None:
    """`deck` à R20, ou sous sa forme de R13 (sans `vdb_deck_id`, que la
    descente ajoute ensuite par `ADD COLUMN`, comme R14)."""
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
    """Recrée `deck` ; à la montée, un deck non supprimé puise dans le « Non
    rangé » de son compte, un deck supprimé dans aucun."""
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
    """Recrée le journal, lignes recopiées à l'identique (`inventory_id` à NULL
    à la montée, abandonné à la descente)."""
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    old = _rename_away('sync_operation')
    _create_sync_operation(lot14=to_lot14)
    columns = ', '.join(SYNC_OPERATION_COLUMNS)
    op.execute(f'INSERT INTO sync_operation ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# Garde de descente
# --------------------------------------------------------------------------

_IN_LOT14_TYPES = ', '.join(f"'{value}'" for value in SYNC_OPERATION_TYPES_LOT14)
_IN_LOT14_KINDS = ', '.join(f"'{value}'" for value in SYNC_RESOURCE_KINDS_LOT14)
_UNSORTED_IDS = "SELECT id FROM inventory WHERE kind = 'unsorted'"

# Ce que le schéma d'avant ne sait pas représenter, ou qu'il perdrait.
LOT14_DATA = {
    "rangement(s) autre(s) que « Non rangé »": (
        "SELECT COUNT(*) FROM inventory WHERE kind <> 'unsorted'"
    ),
    "entrée(s) de collection hors de « Non rangé »": (
        f'SELECT COUNT(*) FROM card_copy WHERE inventory_id NOT IN ({_UNSORTED_IDS})'
    ),
    "deck(s) qui puisent ailleurs que dans « Non rangé »": (
        'SELECT COUNT(*) FROM deck'
        f' WHERE inventory_id IS NOT NULL AND inventory_id NOT IN ({_UNSORTED_IDS})'
    ),
    'opération(s) de rangement au journal': (
        'SELECT COUNT(*) FROM sync_operation'
        f' WHERE operation_type IN ({_IN_LOT14_TYPES})'
        f' OR resource_kind IN ({_IN_LOT14_KINDS})'
        f' OR (inventory_id IS NOT NULL AND inventory_id NOT IN ({_UNSORTED_IDS}))'
    ),
    "« Non rangé » annoté(s)": (
        "SELECT COUNT(*) FROM inventory WHERE kind = 'unsorted' AND notes IS NOT NULL"
    ),
}


def _require_nothing_but_unsorted() -> None:
    """Refuse la descente dès que les rangements ont servi.

    Le schéma d'avant ne connaît qu'un stock par compte : un second rangement,
    une entrée ou un deck rangés ailleurs, une opération de rangement au journal
    ou une note sur « Non rangé » s'y perdraient. Plutôt que de trier ce qui se
    perdrait, on ne redescend pas sous le Lot 14 une fois les rangements
    utilisés ; la sauvegarde d'avant la mise en service est alors le seul
    chemin arrière. La garde précède toute modification.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration af86e280b054 (downgrade) : ce sens ne se rend pas hors '
            "ligne (`--sql`). Il doit d'abord vérifier que seuls les « Non rangé » "
            'existent. Redescendez sur une connexion réelle. La montée, elle, se '
            'rend hors ligne.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT14_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label} : {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration af86e280b054 (downgrade) interrompue avant toute '
        f'modification : la base utilise les rangements ({detail}). Le schéma '
        "d'avant le Lot 14 ne connaît qu'un stock par compte ; on ne redescend "
        'pas sous le Lot 14 une fois les rangements utilisés.'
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
