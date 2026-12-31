"""Accounts and sessions

Eighth revision, first of Lot 6 (`docs/lot6-plan-comptes.md`, "R8"). It creates the
two authentication tables and the legacy account, without touching any existing
table: attaching the data to this account is the job of the next revision
(`89695b77ef45`, "R9").

* `user_account`: an account: email address (sign-in identifier, unique), username
  (public handle, unique), password hash (Argon2id PHC string), role (`user` or
  `admin`, closed enum carried by a named CHECK, `user` by default down to the
  database), timestamps.
* `auth_session`: a session: account (cascading foreign key, indexed), SHA-256 hash
  of the token (unique, it is the lookup key), creation instant and fixed expiry.

**The legacy account (D6).** The revision inserts the account with identifier `1`,
name `compte-historique`, address `compte-historique@gurchon-hall.invalid` (domain
reserved by RFC 2606, which cannot belong to anyone), role `admin` (P4), password
`!`: it is not an Argon2 hash, so verification always fails and nobody can sign in to
it until `scripts/manage_accounts.py claim-legacy` has set the real address, the real
name and a real secret. The timestamps come from the database defaults
(`CURRENT_TIMESTAMP`), that is from the instant of the migration.

Literal values, no read of the database, no environment variable: the **upgrade
renders offline** (`upgrade f3a91c47b2de:32d62f354d89 --sql`) and replays identically
everywhere.

**Downgrade**: refused (`RuntimeError`, before any change) if there is an account
other than the legacy account. Dropping `user_account` would lose accounts that
people created, with their identifiers; an explicit stop that names them is better.
With the legacy account only, the downgrade drops both tables, sessions included. In
practice, the next revision must be downgraded first, and it has its own guard. The
downgrade does not render offline: its guard must read the table.

Revision ID: 32d62f354d89
Revises: f3a91c47b2de
Create Date: 2026-10-01 19:10:43.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = '32d62f354d89'
down_revision: str | Sequence[str] | None = 'f3a91c47b2de'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Values frozen here rather than imported from `app.models.account`: a revision
# describes the state at a given date and must not follow the application code.
LEGACY_ACCOUNT_ID = 1
LEGACY_USERNAME = 'compte-historique'
LEGACY_EMAIL = 'compte-historique@gurchon-hall.invalid'
LEGACY_ROLE = 'admin'
UNUSABLE_PASSWORD_HASH = '!'


def _require_only_the_legacy_account() -> None:
    """Refuses the downgrade if there is an account other than the legacy account."""
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration 32d62f354d89 (downgrade): this direction does not render '
            "offline (`--sql`). It drops the accounts, and must first check "
            "that no account other than the legacy account exists. "
            'Downgrade on a real connection. The upgrade does render '
            'offline.'
        )
    others = (
        op.get_bind()
        .execute(
            sa.text(
                'SELECT id, username FROM user_account WHERE id <> :legacy ORDER BY id'
            ),
            {'legacy': LEGACY_ACCOUNT_ID},
        )
        .fetchall()
    )
    if not others:
        return
    sample = ', '.join(f'{username} (id {user_id})' for user_id, username in others[:5])
    raise RuntimeError(
        'Migration 32d62f354d89 (downgrade) aborted: it drops the accounts '
        f'table, but {len(others)} account(s) other than the legacy '
        f'account exist(s): {sample}. Going back below Lot 6 would make them '
        'disappear along with their identifiers. One does not go back below Lot 6 '
        "as long as there is an account other than the legacy one."
    )


def upgrade() -> None:
    op.create_table(
        'user_account',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('email', sa.String(length=320), nullable=False),
        sa.Column('username', sa.String(length=32), nullable=False),
        sa.Column('password_hash', sa.String(length=255), nullable=False),
        sa.Column(
            'role',
            sa.Enum(
                'user',
                'admin',
                name='user_role',
                native_enum=False,
                create_constraint=True,
            ),
            server_default='user',
            nullable=False,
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
        sa.PrimaryKeyConstraint('id', name=op.f('pk_user_account')),
        sa.UniqueConstraint('email', name=op.f('uq_user_account_email')),
        sa.UniqueConstraint('username', name=op.f('uq_user_account_username')),
    )
    op.create_table(
        'auth_session',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            'expires_at > created_at',
            name=op.f('ck_auth_session_expires_after_creation'),
        ),
        sa.ForeignKeyConstraint(
            ['user_id'],
            ['user_account.id'],
            name=op.f('fk_auth_session_user_id_user_account'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_auth_session')),
        sa.UniqueConstraint('token_hash', name=op.f('uq_auth_session_token_hash')),
    )
    op.create_index(
        op.f('ix_auth_session_user_id'),
        'auth_session',
        ['user_id'],
        unique=False,
    )

    # The legacy account: literal values, default timestamps of the database. Rendered
    # as is by `--sql`.
    op.execute(
        'INSERT INTO user_account (id, email, username, password_hash, role)'
        f" VALUES ({LEGACY_ACCOUNT_ID}, '{LEGACY_EMAIL}', '{LEGACY_USERNAME}',"
        f" '{UNUSABLE_PASSWORD_HASH}', '{LEGACY_ROLE}')"
    )


def downgrade() -> None:
    _require_only_the_legacy_account()

    op.drop_index(op.f('ix_auth_session_user_id'), table_name='auth_session')
    op.drop_table('auth_session')
    op.drop_table('user_account')
