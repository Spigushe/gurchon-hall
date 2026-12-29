"""Progression des tutoriels

Vingt-troisième révision, seule du Lot 19 (`docs/lots/19-aide-utilisateur/`,
D4 et A1 à A8 de `decisions.md`). Deux changements :

* la table `tutorial_progress`, une ligne par compte et par tutoriel dont
  l'issue est connue : clé primaire (`user_id`, `tutorial_key`), clé étrangère
  `fk_tutorial_progress_user_id_user_account` sans `ON DELETE` (comme toute
  donnée privée), `tutorial_key` de 64 caractères au plus sous le CHECK
  `ck_tutorial_progress_tutorial_key_format` (minuscules, chiffres et tirets),
  `status` (`dismissed`, `completed`, CHECK `ck_tutorial_progress_tutorial_status`),
  `created_at` et `updated_at`. Elle naît vide ;
* le journal `sync_operation`, recréé pour que ses CHECK acceptent le type
  `tutorial.record` et le genre `tutorial`. Aucune colonne nouvelle : le
  tutoriel se désigne par la clé que le client a envoyée.

Elle suit R22 (`d4b7e2a9c615`, prêts de cartes) : le journal est repris sous sa
forme de R22, `loan_id`, types et genre des prêts compris. Écrite d'abord en R22
sous l'identifiant `d4b7e2a91c6f`, à côté des prêts, elle a été renumérotée à la
fusion du Lot 14b, avant toute mise en production.

Le modèle passe à 37 tables et vingt-trois révisions.

**Recréation du journal à la main, pas de mode batch**, comme R7 à R22 (cf.
`c18e5a7d3f20`) : supprimer les deux index nommés, renommer la table
(`sync_operation_avant_d4b7e2a91c6f`), créer la nouvelle avec le DDL fixe de
R22 (seules les listes des types et des genres changent), recopier les lignes
(`INSERT … SELECT`, toutes les colonnes, identifiants compris), supprimer
l'ancienne. Aucune table ne vise le journal.

**Hors ligne.** La montée n'a pas de garde et ne lit rien : elle se rend hors
ligne (`upgrade d4b7e2a9c615:e5c9a1f37b24 --sql`).

**Descente** : refusée (`RuntimeError`, avant toute modification, nombres à
l'appui) dès qu'une progression existe ou qu'une opération `tutorial.record`
figure au journal. La première est une saisie de l'utilisateur, que rien ne
reconstruirait (patron de R16 et R17) ; la seconde, le CHECK de R22 ne sait pas
la représenter (patron de R21). Sinon, la table est supprimée et le journal
recréé sous sa forme de R22, au caractère près, lignes recopiées à l'identique.
Elle ne se rend pas hors ligne : sa garde lit les données.

Revision ID: e5c9a1f37b24
Revises: d4b7e2a9c615
Create Date: 2026-12-28 17:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Identifiants de révision utilisés par Alembic.
revision: str = 'e5c9a1f37b24'
down_revision: str | Sequence[str] | None = 'd4b7e2a9c615'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_e5c9a1f37b24'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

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
    """Le journal sous sa forme de R22, aux listes des types et des genres près."""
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
    """Recrée le journal, lignes recopiées à l'identique dans les deux sens."""
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    old = f'sync_operation{OLD_SUFFIX}'
    op.rename_table('sync_operation', old)
    _create_sync_operation(lot19=to_lot19)
    columns = ', '.join(SYNC_OPERATION_COLUMNS)
    op.execute(f'INSERT INTO sync_operation ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# Garde de la descente
# --------------------------------------------------------------------------

_IN_LOT19_TYPES = ', '.join(f"'{value}'" for value in SYNC_OPERATION_TYPES_LOT19)
LOT19_DATA = {
    'progression(s) de tutoriel': 'SELECT COUNT(*) FROM tutorial_progress',
    'opération(s) de tutoriel au journal': (
        f'SELECT COUNT(*) FROM sync_operation WHERE operation_type IN ({_IN_LOT19_TYPES})'
    ),
}


def _require_no_tutorial_data() -> None:
    """Refuse la descente dès qu'une progression ou une opération du lot existe.

    Une progression est une saisie de l'utilisateur ; une opération
    `tutorial.record`, le CHECK de R22 ne la sait pas représenter. La garde
    précède toute modification.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration e5c9a1f37b24 (downgrade) : ce sens ne se rend pas hors '
            "ligne (`--sql`). Il doit d'abord vérifier qu'aucune progression de "
            "tutoriel n'existe ni n'est journalisée. Redescendez sur une "
            'connexion réelle. La montée, elle, se rend hors ligne.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT19_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label} : {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration e5c9a1f37b24 (downgrade) interrompue avant toute '
        f'modification : la base contient des données du Lot 19 ({detail}). '
        "Le schéma d'avant ne sait pas les représenter, et les supprimer "
        "perdrait des saisies de l'utilisateur."
    )


def upgrade() -> None:
    _create_tutorial_progress()
    _rebuild_sync_operation(to_lot19=True)


def downgrade() -> None:
    _require_no_tutorial_data()
    _rebuild_sync_operation(to_lot19=False)
    op.drop_table('tutorial_progress')
