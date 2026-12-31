"""Set in the identity of stock

Lot 4, pass B: the identity of a collection entry becomes card × language × set
(decisions D1 and D2 of `docs/lot4-plan-inventaire.md`).

* `card_copy`: `card_set_id` enters the primary key (`card_id`, `language_code`,
  `card_set_id`); composite foreign key (`card_id`, `card_set_id`) to
  `card_printing`, backed by the uniqueness `uq_card_printing_card_id_card_set_id`
  which has existed since the initial revision: the database refuses a copy filed
  under a set where the card was not printed. The foreign keys to `card` and
  `language` remain.
* `deck_card`: `card_set_id` enters the primary key, the foreign key to `card_copy`
  goes to three columns, and the index `ix_deck_card_card_id_language_code` becomes
  `ix_deck_card_card_id_language_code_card_set_id`.
* `deleted_deck_card`: `card_set_id` enters the primary key, with a foreign key to
  `card_set` (not to `card_copy`: a frozen decklist reserves nothing).
* `card_set.is_placeholder`: marker of the placeholder set of the import (D2b), NOT
  NULL boolean, `false` by default; existing sets are `false`.
* `sync_operation.card_set_id`: nullable integer: the `/sync` journal keeps the set
  of the touched entry, to return identically the verdict of a replay
  (`SyncResourceRef.card_set_id`). Earlier rows stay NULL; this is not a conversion.

**No data conversion** (decision D3): the revision checks that `card_copy`,
`deck_card` and `deleted_deck_card` are empty and stops with an explicit message
otherwise, on upgrade as on downgrade. A pilot's choice: on barrins-project, there
will be data to carry over.

The three tables being empty, they are dropped then recreated rather than modified in
batch mode: the resulting DDL is deterministic (batch mode recreation copies
constraints in an order that varies from one process to another), and no primary key
has to be "modified". Order imposed by the references: `deck_card` (which points to
`card_copy`) disappears before and is reborn after `card_copy`. Foreign keys are cut
anyway during the migration then checked (`migrations/env.py`, `foreign_key_check`).

The two column additions go through a simple `ALTER TABLE` (`recreate='never'`). The
revision cannot be run offline (`--sql`): the D3 guard reads the database.

Revision ID: b7e41d0c9a52
Revises: 6c9a178b7a1d
Create Date: 2026-09-24 14:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = 'b7e41d0c9a52'
down_revision: str | Sequence[str] | None = '6c9a178b7a1d'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

GUARDED_TABLES = ('card_copy', 'deck_card', 'deleted_deck_card')


def _require_empty_collection(direction: str) -> None:
    """Refuses to migrate if the collection or a decklist contains rows.

    Raises a `RuntimeError` before any change: the migration's transaction is rolled
    back and the database stays at its starting revision.
    """
    bind = op.get_bind()
    counts = {
        table: bind.execute(sa.text(f'SELECT COUNT(*) FROM {table}')).scalar_one()
        for table in GUARDED_TABLES
    }
    filled = {table: count for table, count in counts.items() if count}
    if filled:
        detail = ', '.join(f'{table} ({count} rows)' for table, count in filled.items())
        raise RuntimeError(
            f"Migration b7e41d0c9a52 ({direction}) aborted: it converts "
            f"no data and requires card_copy, deck_card and deleted_deck_card "
            f"to be empty (decision D3 of Lot 4, docs/lot4-plan-inventaire.md). "
            f"Non-empty tables: {detail}. Empty them (or start from a new "
            f"database) before running again."
        )


def _drop_collection_tables() -> None:
    """Drops the three tables, `deck_card` before the `card_copy` it points to."""
    op.drop_table('deck_card')  # takes its index with it
    op.drop_table('deleted_deck_card')
    op.drop_table('card_copy')


def upgrade() -> None:
    _require_empty_collection('upgrade')

    with op.batch_alter_table('card_set', schema=None, recreate='never') as batch_op:
        batch_op.add_column(
            sa.Column(
                'is_placeholder',
                sa.Boolean(),
                server_default=sa.false(),
                nullable=False,
            )
        )

    with op.batch_alter_table(
        'sync_operation', schema=None, recreate='never'
    ) as batch_op:
        batch_op.add_column(sa.Column('card_set_id', sa.Integer(), nullable=True))

    _drop_collection_tables()

    op.create_table(
        'card_copy',
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=False),
        sa.Column('quantity_owned', sa.Integer(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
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
        sa.PrimaryKeyConstraint(
            'card_id', 'language_code', 'card_set_id', name=op.f('pk_card_copy')
        ),
    )

    op.create_table(
        'deck_card',
        sa.Column('deck_id', sa.Integer(), nullable=False),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('proxy_quantity', sa.Integer(), nullable=False),
        sa.CheckConstraint(
            'proxy_quantity >= 0 AND proxy_quantity <= quantity',
            name=op.f('ck_deck_card_proxy_quantity_within_quantity'),
        ),
        sa.CheckConstraint('quantity >= 1', name=op.f('ck_deck_card_quantity_positive')),
        sa.ForeignKeyConstraint(
            ['card_id', 'language_code', 'card_set_id'],
            ['card_copy.card_id', 'card_copy.language_code', 'card_copy.card_set_id'],
            name=op.f('fk_deck_card_card_id_language_code_card_set_id_card_copy'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_id'],
            ['deck.id'],
            name=op.f('fk_deck_card_deck_id_deck'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint(
            'deck_id',
            'card_id',
            'language_code',
            'card_set_id',
            name=op.f('pk_deck_card'),
        ),
    )
    op.create_index(
        'ix_deck_card_card_id_language_code_card_set_id',
        'deck_card',
        ['card_id', 'language_code', 'card_set_id'],
        unique=False,
    )

    op.create_table(
        'deleted_deck_card',
        sa.Column('deck_id', sa.Integer(), nullable=False),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('proxy_quantity', sa.Integer(), nullable=False),
        sa.CheckConstraint(
            'quantity >= 1', name=op.f('ck_deleted_deck_card_quantity_positive')
        ),
        sa.CheckConstraint(
            'proxy_quantity >= 0 AND proxy_quantity <= quantity',
            name=op.f('ck_deleted_deck_card_proxy_quantity_within_quantity'),
        ),
        sa.ForeignKeyConstraint(
            ['card_id'],
            ['card.id'],
            name=op.f('fk_deleted_deck_card_card_id_card'),
        ),
        sa.ForeignKeyConstraint(
            ['card_set_id'],
            ['card_set.id'],
            name=op.f('fk_deleted_deck_card_card_set_id_card_set'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_id'],
            ['deck.id'],
            name=op.f('fk_deleted_deck_card_deck_id_deck'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['language_code'],
            ['language.code'],
            name=op.f('fk_deleted_deck_card_language_code_language'),
        ),
        sa.PrimaryKeyConstraint(
            'deck_id',
            'card_id',
            'language_code',
            'card_set_id',
            name=op.f('pk_deleted_deck_card'),
        ),
    )


def downgrade() -> None:
    _require_empty_collection('downgrade')

    _drop_collection_tables()

    # The three tables as revision 6c9a178b7a1d leaves them: same DDL, same constraint
    # names, same column order. `card_copy` without `proxy_allowed` (removed by
    # 6c9a178b7a1d); `deck_card` like the initial revision; `deleted_deck_card` like
    # 5dc50e3c1701.
    op.create_table(
        'card_copy',
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('quantity_owned', sa.Integer(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.CheckConstraint(
            'quantity_owned >= 0', name=op.f('ck_card_copy_quantity_owned_positive')
        ),
        sa.ForeignKeyConstraint(
            ['card_id'], ['card.id'], name=op.f('fk_card_copy_card_id_card')
        ),
        sa.ForeignKeyConstraint(
            ['language_code'],
            ['language.code'],
            name=op.f('fk_card_copy_language_code_language'),
        ),
        sa.PrimaryKeyConstraint(
            'card_id', 'language_code', name=op.f('pk_card_copy')
        ),
    )

    op.create_table(
        'deck_card',
        sa.Column('deck_id', sa.Integer(), nullable=False),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('proxy_quantity', sa.Integer(), nullable=False),
        sa.CheckConstraint(
            'proxy_quantity >= 0 AND proxy_quantity <= quantity',
            name=op.f('ck_deck_card_proxy_quantity_within_quantity'),
        ),
        sa.CheckConstraint('quantity >= 1', name=op.f('ck_deck_card_quantity_positive')),
        sa.ForeignKeyConstraint(
            ['card_id', 'language_code'],
            ['card_copy.card_id', 'card_copy.language_code'],
            name=op.f('fk_deck_card_card_id_language_code_card_copy'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_id'],
            ['deck.id'],
            name=op.f('fk_deck_card_deck_id_deck'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint(
            'deck_id', 'card_id', 'language_code', name=op.f('pk_deck_card')
        ),
    )
    op.create_index(
        'ix_deck_card_card_id_language_code',
        'deck_card',
        ['card_id', 'language_code'],
        unique=False,
    )

    op.create_table(
        'deleted_deck_card',
        sa.Column('deck_id', sa.Integer(), nullable=False),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('proxy_quantity', sa.Integer(), nullable=False),
        sa.CheckConstraint(
            'quantity >= 1', name=op.f('ck_deleted_deck_card_quantity_positive')
        ),
        sa.CheckConstraint(
            'proxy_quantity >= 0 AND proxy_quantity <= quantity',
            name=op.f('ck_deleted_deck_card_proxy_quantity_within_quantity'),
        ),
        sa.ForeignKeyConstraint(
            ['card_id'],
            ['card.id'],
            name=op.f('fk_deleted_deck_card_card_id_card'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_id'],
            ['deck.id'],
            name=op.f('fk_deleted_deck_card_deck_id_deck'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['language_code'],
            ['language.code'],
            name=op.f('fk_deleted_deck_card_language_code_language'),
        ),
        sa.PrimaryKeyConstraint(
            'deck_id', 'card_id', 'language_code', name=op.f('pk_deleted_deck_card')
        ),
    )

    with op.batch_alter_table(
        'sync_operation', schema=None, recreate='never'
    ) as batch_op:
        batch_op.drop_column('card_set_id')

    with op.batch_alter_table('card_set', schema=None, recreate='never') as batch_op:
        batch_op.drop_column('is_placeholder')
