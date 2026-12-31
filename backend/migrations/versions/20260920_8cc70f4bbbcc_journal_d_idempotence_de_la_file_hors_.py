"""Idempotency journal of the offline queue

Opens Lot 3 on the database side: a single table, `sync_operation`, where `POST
/sync` records the verdict given on each operation replayed from the client's queue
(see `app.models.sync`).

Three particularities, all deliberate:

* **no foreign key.** A journal describes what happened, not what exists. `deck_id`,
  `card_id`, `language_code` and `bundle_id` are inert identifiers: they hold nothing
  and survive the disappearance of what they designate;
* **a partial unique index** on `client_ref`, restricted to `applied` rows: a
  reference drawn by the client designates only one created object, but a refused
  creation must not condemn the reference, as the client corrects and replays with
  another idempotency key;
* **two `CHECK`s** that freeze the shape of a verdict: a refusal always carries its
  reason, a success never; and an applied operation necessarily touched a resource.

The revision touches no existing table: no batch mode, hence no copy, and nothing to
fear for the composition of decks. It can also be run offline (`upgrade 8cc70f4bbbcc
--sql` from the previous revision), unlike the two revisions of Lot 2.

Revision ID: 8cc70f4bbbcc
Revises: 5dc50e3c1701
Create Date: 2026-09-20 16:10:50.114490
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = '8cc70f4bbbcc'
down_revision: str | Sequence[str] | None = '5dc50e3c1701'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Condition of the partial unique index: only **applied** creations reserve a client
# reference.
APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")


def upgrade() -> None:
    op.create_table(
        'sync_operation',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('operation_id', sa.String(length=36), nullable=False),
        sa.Column('batch_id', sa.String(length=36), nullable=False),
        sa.Column(
            'operation_type',
            sa.Enum(
                'stock.upsert',
                'stock.delete',
                'deck.create',
                'deck.update',
                'deck.delete',
                'deck_card.upsert',
                'deck_card.delete',
                'bundle.deposit',
                name='sync_operation_type',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column('request_hash', sa.String(length=64), nullable=False),
        sa.Column(
            'status',
            sa.Enum(
                'applied',
                'rejected',
                name='sync_operation_status',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column(
            'error_code',
            sa.Enum(
                'not_found',
                'conflict',
                'invalid',
                'unresolved_client_ref',
                'mismatched_replay',
                name='sync_error_code',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=True,
        ),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('client_ref', sa.String(length=64), nullable=True),
        sa.Column(
            'resource_kind',
            sa.Enum(
                'card_copy',
                'deck',
                'deck_card',
                'bundle',
                name='sync_resource_kind',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=True,
        ),
        sa.Column('deck_id', sa.Integer(), nullable=True),
        sa.Column('card_id', sa.Integer(), nullable=True),
        sa.Column('language_code', sa.String(length=8), nullable=True),
        sa.Column('bundle_id', sa.Integer(), nullable=True),
        # `UtcDateTime` is only a `DateTime` with a conversion on the Python side: the
        # DDL is the same, and a migration does not have to import the application's
        # models (see the initial revision).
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
            'operation_id', name=op.f('uq_sync_operation_operation_id')
        ),
    )
    # "What did this synchronisation do?": the only read of the journal that does not
    # start from an idempotency key.
    op.create_index(
        'ix_sync_operation_batch_id', 'sync_operation', ['batch_id'], unique=False
    )
    op.create_index(
        'ux_sync_operation_client_ref',
        'sync_operation',
        ['client_ref'],
        unique=True,
        sqlite_where=APPLIED_CLIENT_REF,
        postgresql_where=APPLIED_CLIENT_REF,
    )


def downgrade() -> None:
    # Accepted loss, with no equivalent in previous revisions: the journal disappears
    # with the table. A queue already synchronised and replayed after a rollback would
    # therefore be applied again, product deposits included. Empty the queue on the
    # client side before any downgrade.
    op.drop_index(
        'ux_sync_operation_client_ref',
        table_name='sync_operation',
        sqlite_where=APPLIED_CLIENT_REF,
        postgresql_where=APPLIED_CLIENT_REF,
    )
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')
    op.drop_table('sync_operation')
