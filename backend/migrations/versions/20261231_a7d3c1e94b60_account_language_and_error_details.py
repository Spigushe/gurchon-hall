"""Account language and error details

Twenty-fourth revision (interface languages, `feat/i18n`). Three changes:

* `user_account.locale` (`VARCHAR(5)`, nullable): the interface language chosen
  by the account, under the named CHECK `ck_user_account_locale` (`en`, `fr`,
  `es`, `de`, `pt-BR`). Every existing account gets NULL, "never chosen";
* `user_account.card_language` (`VARCHAR(8)`, nullable, foreign key to
  `language.code`): the card language proposed first when a card is entered. NULL
  is "never chosen", which the clients read as English;
* the `sync_operation` journal, rebuilt so that its CHECKs accept the
  `account.set_locale` and `account.set_card_language` types and the `account`
  kind, with three nullable columns
  that let the client translate a refusal: `error_reason` (stable code,
  `app.services.error_codes`), `error_params` and `error_causes` (JSON). Two
  CHECKs go with them: a reason only on a refusal
  (`ck_sync_operation_error_reason_only_when_rejected`), details only with a
  reason (`ck_sync_operation_error_details_need_reason`). Rows already recorded
  keep NULL in all three, and their French message.

The model stays at 37 tables, and reaches twenty-four revisions.

**`ADD COLUMN` for the account**, like R19: the foreign keys of all private data
point at `user_account`, so it is better not rebuilt. The
statement is written out because Alembic does not carry a named CHECK through
`add_column` on SQLite. The column brings its own CHECK, which `DROP COLUMN`
takes away with it. The foreign key of `card_language` is written the same way.

**Journal rebuilt by hand, no batch mode**, like R7 to R23: batch mode writes the
constraints back in an order that varies between processes (measured at
`f3a91c47b2de`), so a round trip could not be compared to the character. Drop the
two named indexes, rename the table (`sync_operation_before_a7d3c1e94b60`), create
the new one from fixed DDL, copy the rows (`INSERT ... SELECT`, every column,
identifiers included), drop the old one. No table points at the journal.

**Offline.** The upgrade has no guard and reads nothing: it renders offline
(`upgrade e5c9a1f37b24:a7d3c1e94b60 --sql`).

**Downgrade**: refused (`RuntimeError`, before any change, with counts) as soon as
an account has chosen a language (interface or cards), an `account.*` operation is
in the journal, or a refusal carries a reason. The first is the user's input, the second
cannot be represented by R23's CHECK, and the third would come back without its
details on a replay. Otherwise the column goes and the journal returns to its R23
form, to the character, rows copied as they are. It does not render offline: its
guard reads the data.

Revision ID: a7d3c1e94b60
Revises: e5c9a1f37b24
Create Date: 2026-12-31 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'a7d3c1e94b60'
down_revision: str | Sequence[str] | None = 'e5c9a1f37b24'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_TABLE = 'sync_operation_before_a7d3c1e94b60'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

ADD_LOCALE = (
    'ALTER TABLE user_account ADD COLUMN locale VARCHAR(5) '
    'CONSTRAINT ck_user_account_locale '
    "CHECK (locale IN ('en', 'fr', 'es', 'de', 'pt-BR'))"
)
ADD_CARD_LANGUAGE = (
    'ALTER TABLE user_account ADD COLUMN card_language VARCHAR(8) '
    'CONSTRAINT fk_user_account_card_language_language '
    'REFERENCES language (code)'
)

# Enum values, in the order of `SyncOperationType` and `SyncResourceKind`
# (`app.models.enums`), which the text of the CHECKs reproduces.
SYNC_OPERATION_TYPES_R23 = (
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
)
SYNC_OPERATION_TYPES_R24 = ('account.set_locale', 'account.set_card_language')
SYNC_RESOURCE_KINDS_R23 = (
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
)
SYNC_RESOURCE_KINDS_R24 = ('account',)
SYNC_ERROR_CODES = (
    'not_found',
    'conflict',
    'invalid',
    'unresolved_client_ref',
    'mismatched_replay',
)

SYNC_OPERATION_COLUMNS_R23 = (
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


def _enum(name: str, values: Sequence[str]) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True)


# --------------------------------------------------------------------------
# Journal
# --------------------------------------------------------------------------


def _error_detail_columns() -> list[sa.Column]:
    return [
        sa.Column('error_reason', sa.String(length=64), nullable=True),
        sa.Column('error_params', sa.JSON(), nullable=True),
        sa.Column('error_causes', sa.JSON(), nullable=True),
    ]


def _error_detail_checks() -> list[sa.CheckConstraint]:
    return [
        sa.CheckConstraint(
            "error_reason IS NULL OR status = 'rejected'",
            name=op.f('ck_sync_operation_error_reason_only_when_rejected'),
        ),
        sa.CheckConstraint(
            '(error_params IS NULL AND error_causes IS NULL)'
            ' OR error_reason IS NOT NULL',
            name=op.f('ck_sync_operation_error_details_need_reason'),
        ),
    ]


def _create_sync_operation(*, r24: bool) -> None:
    """The journal in its R23 form, or with what this revision adds."""
    operation_types = SYNC_OPERATION_TYPES_R23 + (
        SYNC_OPERATION_TYPES_R24 if r24 else ()
    )
    resource_kinds = SYNC_RESOURCE_KINDS_R23 + (
        SYNC_RESOURCE_KINDS_R24 if r24 else ()
    )
    detail_columns = _error_detail_columns() if r24 else []
    detail_checks = _error_detail_checks() if r24 else []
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
        *detail_columns,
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
        *detail_checks,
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


def _rebuild_sync_operation(*, to_r24: bool) -> None:
    """Rebuilds the journal; rows are copied as they are in both directions."""
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    op.rename_table('sync_operation', OLD_TABLE)
    _create_sync_operation(r24=to_r24)
    columns = ', '.join(SYNC_OPERATION_COLUMNS_R23)
    op.execute(
        f'INSERT INTO sync_operation ({columns}) SELECT {columns} FROM {OLD_TABLE}'
    )
    op.drop_table(OLD_TABLE)


# --------------------------------------------------------------------------
# Downgrade guard
# --------------------------------------------------------------------------

R24_DATA = {
    'account(s) with a chosen language': (
        'SELECT COUNT(*) FROM user_account '
        'WHERE locale IS NOT NULL OR card_language IS NOT NULL'
    ),
    'language operation(s) in the journal': (
        'SELECT COUNT(*) FROM sync_operation '
        "WHERE operation_type IN ('account.set_locale', 'account.set_card_language') "
        "OR resource_kind = 'account'"
    ),
    'refusal(s) with a reason in the journal': (
        'SELECT COUNT(*) FROM sync_operation WHERE error_reason IS NOT NULL'
    ),
}


def _require_no_r24_data() -> None:
    """Refuses the downgrade as soon as it would lose something. Runs before any
    change."""
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration a7d3c1e94b60 (downgrade): this direction does not render '
            'offline (`--sql`). It must first check that no account has chosen a '
            'language and that no refusal carries a reason. Downgrade over a real '
            'connection. The upgrade does render offline.'
        )
    bind = op.get_bind()
    found = []
    for label, sql in R24_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found.append(f'{label}: {count}')
    if found:
        raise RuntimeError(
            'Migration a7d3c1e94b60 (downgrade) stopped before any change: the '
            f'database holds data of this revision ({", ".join(found)}). The '
            'previous schema cannot represent it.'
        )


def upgrade() -> None:
    op.execute(ADD_LOCALE)
    op.execute(ADD_CARD_LANGUAGE)
    _rebuild_sync_operation(to_r24=True)


def downgrade() -> None:
    _require_no_r24_data()
    _rebuild_sync_operation(to_r24=False)
    op.drop_column('user_account', 'card_language')
    op.drop_column('user_account', 'locale')
