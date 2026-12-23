"""Prêts de cartes

Vingt-deuxième révision, seule du Lot 14b (v2.5,
`docs/lots/14b-prets/plan.md`, A1). Elle crée trois tables et élargit le
journal de `/sync`, sans convertir aucune donnée :

* `loan` (nouvelle) — un prêt d'un compte : `direction` (`out`, je prête ;
  `in`, on me prête, CHECK `ck_loan_loan_direction`), la personne
  (`player_id`, clé composite (`player_id`, `user_id`) vers `player`),
  `lent_on`, `due_on` (facultative, pas avant `lent_on` :
  `ck_loan_due_on_not_before_lent_on`), `notes`, horodatages ; unicité
  (`id`, `user_id`, `direction`), cible de `loan_line` ; index sur le compte ;
  identifiant jamais réattribué (`AUTOINCREMENT`, comme R11) ;
* `loan_line` (nouvelle) — une impression prêtée et sa quantité (≥ 1), avec
  `user_id` et `direction` recopiés du prêt par la clé composite (`loan_id`,
  `user_id`, `direction`) vers `loan` (`ON DELETE CASCADE`) ; la source d'une
  ligne sortante, `inventory_id` (clé composite vers `inventory`) ou
  `deck_id` (clé composite vers `deck`), exactement l'une des deux pour un
  prêt sortant ; pour un emprunt, jamais de rangement et au plus le deck que
  la carte empruntée sert (D19, CHECK revu à l'étape A2 du lot, le
  2026-12-21, sur cette même révision, qui n'était pas en production)
  (`ck_loan_line_one_source`, `ck_loan_line_source_by_direction`) ;
  impression et langue par clés étrangères,
  comme `deck_card` ; trois index (le prêt, le deck source, et le compte avec
  l'impression pour les sommes de prélèvement) ;
* `loan_return` (nouvelle) — un retour d'une ligne : clé (`loan_line_id`,
  `returned_on`), quantité ≥ 1, supprimé avec sa ligne (`ON DELETE CASCADE`) ;
* `sync_operation` — colonne `loan_id` (identifiant, sans clé étrangère, comme
  `inventory_id` à R20) ; les CHECK de type et de genre gagnent `loan.create`,
  `loan.update`, `loan.return`, `loan.delete` et le genre `loan`.

Le modèle passe à 36 tables et vingt-deux révisions.

**Recréation du journal à la main, pas de mode batch**, comme R7 à R21 :
supprimer les deux index nommés, renommer la table
(`sync_operation_avant_d4b7e2a9c615`), créer la nouvelle avec le DDL fixe de
R21 augmenté de `loan_id` et des nouvelles valeurs, recopier les lignes
(`INSERT … SELECT` des colonnes de R21, `loan_id` à NULL), supprimer
l'ancienne. Aucune table ne vise `sync_operation` : le renommage ne réécrit
rien ailleurs. Les trois tables nouvelles ne visent que des tables qui ne sont
pas recréées ici.

**Hors ligne.** La montée n'a pas de garde et ne lit rien : elle se rend hors
ligne (`upgrade c18e5a7d3f20:d4b7e2a9c615 --sql`).

**Descente** : refusée (`RuntimeError`, avant toute modification, chiffres à
l'appui) dès qu'un prêt existe ou qu'une opération de prêt figure au journal
(type `loan.*`, genre `loan` ou `loan_id` renseigné) : le schéma de R21 ne sait
pas les représenter, et retirer une opération du journal ferait d'un rejeu une
seconde application (un retour est un delta). Sinon, le journal est recréé sous
sa forme de R21, au caractère près, et les trois tables supprimées. Elle ne se
rend pas hors ligne : sa garde lit les données.

Revision ID: d4b7e2a9c615
Revises: c18e5a7d3f20
Create Date: 2026-12-17 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Identifiants de révision utilisés par Alembic.
revision: str = 'd4b7e2a9c615'
down_revision: str | Sequence[str] | None = 'c18e5a7d3f20'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_d4b7e2a9c615'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

LOAN_DIRECTIONS = ('out', 'in')

# Valeurs d'énumération, dans l'ordre de `SyncOperationType` et de
# `SyncResourceKind` (`app.models.enums`), que reproduit le texte des CHECK.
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

# Colonnes du journal à R21 : recopiées telles quelles dans les deux sens.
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
# Les trois tables des prêts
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
    """Le journal sous sa forme de R21, augmentée au Lot 14b de `loan_id`, des
    quatre types de prêt et du genre `loan`."""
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
    """Recrée le journal, lignes recopiées à l'identique (`loan_id` à NULL à la
    montée, abandonné à la descente, où la garde l'a vu nul partout)."""
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    old = f'sync_operation{OLD_SUFFIX}'
    op.rename_table('sync_operation', old)
    _create_sync_operation(lot14b=to_lot14b)
    columns = ', '.join(SYNC_OPERATION_COLUMNS_R21)
    op.execute(f'INSERT INTO sync_operation ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# Garde de descente
# --------------------------------------------------------------------------

_IN_LOT14B_TYPES = ', '.join(f"'{value}'" for value in SYNC_OPERATION_TYPES_LOT14B)
_IN_LOT14B_KINDS = ', '.join(f"'{value}'" for value in SYNC_RESOURCE_KINDS_LOT14B)

# Ce que le schéma de R21 ne sait pas représenter.
LOT14B_DATA = {
    'prêt(s)': 'SELECT COUNT(*) FROM loan',
    'opération(s) de prêt au journal': (
        'SELECT COUNT(*) FROM sync_operation'
        f' WHERE operation_type IN ({_IN_LOT14B_TYPES})'
        f' OR resource_kind IN ({_IN_LOT14B_KINDS})'
        ' OR loan_id IS NOT NULL'
    ),
}


def _require_no_loan() -> None:
    """Refuse la descente dès que les prêts ont servi.

    Un prêt, ses lignes et ses retours n'ont pas de place sous R21 ; une
    opération de prêt retirée du journal serait réappliquée à son rejeu (un
    retour est un delta). On ne redescend donc pas sous le Lot 14b une fois les
    prêts utilisés ; la sauvegarde d'avant la mise en service est alors le seul
    chemin arrière. La garde précède toute modification.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration d4b7e2a9c615 (downgrade) : ce sens ne se rend pas hors '
            "ligne (`--sql`). Il doit d'abord vérifier qu'aucun prêt n'existe ni "
            "n'est journalisé. Redescendez sur une connexion réelle. La montée, "
            'elle, se rend hors ligne.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT14B_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label} : {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration d4b7e2a9c615 (downgrade) interrompue avant toute '
        f'modification : la base utilise les prêts ({detail}). Le schéma '
        "d'avant le Lot 14b ne sait pas les représenter, et retirer une "
        'opération du journal ferait réappliquer son rejeu.'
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
