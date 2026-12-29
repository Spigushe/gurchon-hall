"""Changer l'impression d'une ligne de deck

Vingt et unième révision, seule du Lot 18 (v2.4,
`docs/lots/18-impression-proxy/plan.md`, A1). Elle n'ajoute ni table ni
colonne : le CHECK `ck_sync_operation_sync_operation_type` du journal gagne le
type `deck_card.reprint`, qui change d'un bloc l'impression (langue ×
extension) d'une part d'une ligne de deck. Aucun genre nouveau : l'opération
touche une ligne de deck (`deck_card`), et le journal garde la ligne de la
nouvelle impression dans ses colonnes existantes.

Le modèle reste à 33 tables ; il passe à vingt et une révisions.

**Recréation à la main, pas de mode batch**, comme R7 à R20 : un CHECK ne se
change pas par `ALTER TABLE` sous SQLite, et le mode batch recopie les
contraintes dans un ordre qui varie d'un processus à l'autre (mesuré à
`f3a91c47b2de`), si bien que l'aller-retour comparé au texte près ne serait vert
qu'une fois sur deux. Supprimer les deux index nommés, renommer la table
(`sync_operation_avant_c18e5a7d3f20`), créer la nouvelle avec le DDL fixe de R20
(seule la liste des types change), recopier les lignes (`INSERT … SELECT`, toutes
les colonnes, identifiants compris), supprimer l'ancienne. Aucune table ne vise
`sync_operation` (le journal n'a aucune clé étrangère, dans un sens comme dans
l'autre) : le renommage ne réécrit rien ailleurs, `legacy_alter_table` n'est pas
nécessaire.

**Hors ligne.** La montée n'a pas de garde et ne lit rien : elle se rend hors
ligne (`upgrade af86e280b054:c18e5a7d3f20 --sql`).

**Descente** : refusée (`RuntimeError`, avant toute modification, nombre à
l'appui) dès qu'une opération `deck_card.reprint` figure au journal. Le CHECK de
R20 ne la sait pas représenter, et la supprimer du journal ferait d'un rejeu une
seconde application (un changement d'impression est un delta). Sinon, le journal
est recréé sous sa forme de R20, au caractère près, lignes recopiées à
l'identique. Elle ne se rend pas hors ligne : sa garde lit les données.

Revision ID: c18e5a7d3f20
Revises: af86e280b054
Create Date: 2026-12-12 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Identifiants de révision utilisés par Alembic.
revision: str = 'c18e5a7d3f20'
down_revision: str | Sequence[str] | None = 'af86e280b054'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_c18e5a7d3f20'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

# Valeurs d'énumération, dans l'ordre de `SyncOperationType`
# (`app.models.enums`), que reproduit le texte du CHECK.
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
    """Le journal sous sa forme de R20, à la liste des types près."""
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
    """Recrée le journal, lignes recopiées à l'identique dans les deux sens."""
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
    "changement(s) d'impression au journal": (
        f'SELECT COUNT(*) FROM sync_operation WHERE operation_type IN ({_IN_LOT18_TYPES})'
    ),
}


def _require_no_reprint() -> None:
    """Refuse la descente dès qu'un changement d'impression est journalisé.

    Le CHECK de R20 ne connaît pas `deck_card.reprint`, et retirer ces lignes du
    journal ferait rejouer comme neuve une opération déjà appliquée (un delta,
    appliqué deux fois). La garde précède toute modification.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration c18e5a7d3f20 (downgrade) : ce sens ne se rend pas hors '
            "ligne (`--sql`). Il doit d'abord vérifier qu'aucun changement "
            "d'impression n'est journalisé. Redescendez sur une connexion réelle. "
            'La montée, elle, se rend hors ligne.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT18_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label} : {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration c18e5a7d3f20 (downgrade) interrompue avant toute '
        f'modification : le journal de /sync contient des opérations du Lot 18 '
        f"({detail}). Le schéma d'avant ne sait pas les représenter, et les "
        'retirer du journal ferait réappliquer leur rejeu.'
    )


def upgrade() -> None:
    _rebuild_sync_operation(to_lot18=True)


def downgrade() -> None:
    _require_no_reprint()
    _rebuild_sync_operation(to_lot18=False)
