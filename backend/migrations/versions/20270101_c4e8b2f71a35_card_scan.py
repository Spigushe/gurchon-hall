"""Card scan: scans waiting for validation, study set, sharing choice

Twenty-fifth revision, the only one of Lot 22 (`docs/reference/modele-donnees.md`).
Four changes:

* the `scan` table: the scans of each account, until they are validated;
* the `study_photo` table: the labelled photos of the study set;
* `user_account`, rebuilt so that its CHECK `ck_user_account_user_role` accepts the
  `tester` role, with a nullable `scan_sharing` column. Every existing account gets
  NULL, "has not answered yet", which shares nothing;
* the `sync_operation` journal, rebuilt so that its CHECKs accept `scan.confirm`,
  `scan.delete` and `account.set_scan_sharing`, and the `scan` kind.

The model goes to 39 tables and twenty-five revisions. Both new tables are born empty.

**`user_account` rebuilt by hand**: create the new table under a temporary name, copy
the rows, drop the old one, rename. In that order, the foreign keys of the other tables
keep pointing at `user_account` (renaming the old one first would rewrite them).
`migrations/env.py` has cut the foreign keys and checks the database afterwards. The
journal is rebuilt like in R7 to R24.

**Offline.** The upgrade reads nothing: it renders offline (`--sql`).

**Downgrade**: refused (`RuntimeError`, before any change) as soon as a scan, a study
photo, a `tester` account, an answer about sharing or a journalled scan operation
exists. It does not render offline: its guard reads the data.

Revision ID: c4e8b2f71a35
Revises: a7d3c1e94b60
Create Date: 2027-01-01 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'c4e8b2f71a35'
down_revision: str | Sequence[str] | None = 'a7d3c1e94b60'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW_ACCOUNT_TABLE = 'user_account_c4e8b2f71a35'
OLD_JOURNAL_TABLE = 'sync_operation_before_c4e8b2f71a35'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")

ACCOUNT_COLUMNS = (
    'id, email, username, password_hash, role, created_at, updated_at, '
    'display_name, locale, card_language'
)

# Enum values, in the order of `app.models.enums`, which the CHECKs reproduce.
SYNC_OPERATION_TYPES_R24 = (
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
)
SYNC_OPERATION_TYPES_R25 = ('scan.confirm', 'scan.delete', 'account.set_scan_sharing')
SYNC_RESOURCE_KINDS_R24 = (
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
)
SYNC_RESOURCE_KINDS_R25 = ('scan',)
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
# Account
# --------------------------------------------------------------------------


# Columns written as R19 and R24 added them, constraints on the column itself: the
# downgrade of R24 drops `card_language`, which SQLite refuses under a foreign key
# declared at the level of the table.
ADDED_ACCOUNT_COLUMNS = (
    'display_name VARCHAR(64)',
    'locale VARCHAR(5) CONSTRAINT ck_user_account_locale '
    "CHECK (locale IN ('en', 'fr', 'es', 'de', 'pt-BR'))",
    'card_language VARCHAR(8) CONSTRAINT fk_user_account_card_language_language '
    'REFERENCES language (code)',
)


def _rebuild_user_account(*, r25: bool) -> None:
    roles = ('user', 'tester', 'admin') if r25 else ('user', 'admin')
    sharing = ('scan_sharing BOOLEAN',) if r25 else ()
    op.create_table(
        NEW_ACCOUNT_TABLE,
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('email', sa.String(length=320), nullable=False),
        sa.Column('username', sa.String(length=32), nullable=False),
        sa.Column('password_hash', sa.String(length=255), nullable=False),
        sa.Column(
            'role',
            sa.String(length=max(len(role) for role in roles)),
            server_default='user',
            nullable=False,
        ),
        _timestamp('created_at'),
        _timestamp('updated_at'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_user_account')),
        sa.UniqueConstraint('email', name=op.f('uq_user_account_email')),
        sa.UniqueConstraint('username', name=op.f('uq_user_account_username')),
        sa.CheckConstraint(
            f'role IN ({", ".join(repr(role) for role in roles)})',
            name=op.f('ck_user_account_user_role'),
        ),
    )
    for column in (*ADDED_ACCOUNT_COLUMNS, *sharing):
        op.execute(f'ALTER TABLE {NEW_ACCOUNT_TABLE} ADD COLUMN {column}')
    op.execute(
        f'INSERT INTO {NEW_ACCOUNT_TABLE} ({ACCOUNT_COLUMNS}) '
        f'SELECT {ACCOUNT_COLUMNS} FROM user_account'
    )
    op.drop_table('user_account')
    op.rename_table(NEW_ACCOUNT_TABLE, 'user_account')


# --------------------------------------------------------------------------
# Scans and study set
# --------------------------------------------------------------------------


def _shot_columns() -> list[sa.Column]:
    """The conditions in which a photo was taken, the same in both tables."""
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


def _create_scan() -> None:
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
        sa.Column('language_code', sa.String(length=8), nullable=True),
        sa.Column('read_ms', sa.Integer(), nullable=True),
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
        sa.PrimaryKeyConstraint('user_id', 'id', name=op.f('pk_scan')),
    )
    op.create_index('ix_scan_taken_at', 'scan', ['taken_at'])


def _create_study_photo() -> None:
    op.create_table(
        'study_photo',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column(
            'source',
            _enum('study_photo_source', ('study', 'user-submitted')),
            nullable=False,
        ),
        sa.Column('beta', sa.Boolean(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=True),
        sa.Column('language_code', sa.String(length=8), nullable=True),
        sa.Column('conditions', sa.JSON(), nullable=False),
        sa.Column('note', sa.String(length=200), nullable=False),
        sa.Column(
            'outcome',
            _enum('scan_outcome', ('validated', 'corrected')),
            nullable=True,
        ),
        sa.Column('read_card_id', sa.Integer(), nullable=True),
        sa.Column('read_card_set_id', sa.Integer(), nullable=True),
        sa.Column('read_language_code', sa.String(length=8), nullable=True),
        sa.Column('read_ms', sa.Integer(), nullable=True),
        *_shot_columns(),
        sa.Column('sha256', sa.String(length=64), nullable=False),
        sa.Column('bytes', sa.Integer(), nullable=False),
        _timestamp('created_at'),
        _timestamp('updated_at'),
        sa.CheckConstraint('bytes > 0', name=op.f('ck_study_photo_bytes_positive')),
        sa.CheckConstraint(
            "(source = 'user-submitted') = (outcome IS NOT NULL)",
            name=op.f('ck_study_photo_outcome_iff_user_submitted'),
        ),
        *_foreign_keys(
            'study_photo',
            ('user_id', 'user_account.id'),
            ('card_id', 'card.id'),
            ('card_set_id', 'card_set.id'),
            ('language_code', 'language.code'),
            ('read_card_id', 'card.id'),
            ('read_card_set_id', 'card_set.id'),
            ('read_language_code', 'language.code'),
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_study_photo')),
    )
    op.create_index('ix_study_photo_user_id', 'study_photo', ['user_id'])
    op.create_index('ix_study_photo_created_at', 'study_photo', ['created_at'])


# --------------------------------------------------------------------------
# Journal
# --------------------------------------------------------------------------


def _create_sync_operation(*, r25: bool) -> None:
    operation_types = SYNC_OPERATION_TYPES_R24 + (
        SYNC_OPERATION_TYPES_R25 if r25 else ()
    )
    resource_kinds = SYNC_RESOURCE_KINDS_R24 + (SYNC_RESOURCE_KINDS_R25 if r25 else ())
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

def _rebuild_sync_operation(*, r25: bool) -> None:
    """Rebuilds the journal; rows are copied as they are in both directions."""
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    op.rename_table('sync_operation', OLD_JOURNAL_TABLE)
    _create_sync_operation(r25=r25)
    columns = ', '.join(SYNC_OPERATION_COLUMNS)
    op.execute(
        f'INSERT INTO sync_operation ({columns}) '
        f'SELECT {columns} FROM {OLD_JOURNAL_TABLE}'
    )
    op.drop_table(OLD_JOURNAL_TABLE)


# --------------------------------------------------------------------------
# Downgrade guard
# --------------------------------------------------------------------------

R25_DATA = {
    'scan(s)': 'SELECT COUNT(*) FROM scan',
    'study photo(s)': 'SELECT COUNT(*) FROM study_photo',
    'tester account(s)': "SELECT COUNT(*) FROM user_account WHERE role = 'tester'",
    'answer(s) about sharing': (
        'SELECT COUNT(*) FROM user_account WHERE scan_sharing IS NOT NULL'
    ),
    'scan operation(s) in the journal': (
        'SELECT COUNT(*) FROM sync_operation WHERE operation_type IN '
        "('scan.confirm', 'scan.delete', 'account.set_scan_sharing') "
        "OR resource_kind = 'scan'"
    ),
}


def _require_no_r25_data() -> None:
    """Refuses the downgrade as soon as it would lose something. Runs before any
    change."""
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration c4e8b2f71a35 (downgrade): this direction does not render '
            'offline (`--sql`). It must first check that no scan, study photo or '
            'tester account exists. Downgrade over a real connection. The upgrade '
            'does render offline.'
        )
    bind = op.get_bind()
    found = []
    for label, sql in R25_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found.append(f'{label}: {count}')
    if found:
        raise RuntimeError(
            'Migration c4e8b2f71a35 (downgrade) stopped before any change: the '
            f'database holds data of this revision ({", ".join(found)}). The '
            'previous schema cannot represent it.'
        )


def upgrade() -> None:
    _rebuild_user_account(r25=True)
    _create_scan()
    _create_study_photo()
    _rebuild_sync_operation(r25=True)


def downgrade() -> None:
    _require_no_r25_data()
    _rebuild_sync_operation(r25=False)
    op.drop_index('ix_study_photo_created_at', table_name='study_photo')
    op.drop_index('ix_study_photo_user_id', table_name='study_photo')
    op.drop_table('study_photo')
    op.drop_index('ix_scan_taken_at', table_name='scan')
    op.drop_table('scan')
    _rebuild_user_account(r25=False)
