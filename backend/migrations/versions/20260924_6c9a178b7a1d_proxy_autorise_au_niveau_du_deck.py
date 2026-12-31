"""Proxy allowed at deck level

Opens Lot 4 (pass A): permission to play proxies leaves the collection entry for the
deck. It depends on the tournament the deck is meant for, not on the card or the
owned copy (CLAUDE.md §5, `docs/lots/04-inventaire/decisions.md`).

* `deck.proxy_allowed`: NOT NULL boolean, `false` by default, on the ORM side as on
  the database side (`server_default`);
* `card_copy.proxy_allowed`: removed.

**No data conversion** (decision D3 of Lot 4, `docs/lot4-plan-inventaire.md`). Apart
from the catalogue, the database of the only user is empty at the time of the lot:
rather than carrying catch-up code never executed (which deck would inherit which
proxy right?), the revision checks that `card_copy`, `deck_card` and
`deleted_deck_card` are empty and stops with an explicit message otherwise. The
`downgrade` follows the same rule. A pilot's choice: on barrins-project, there will
be data to carry over.

No table recreation on upgrade: two simple `ALTER TABLE`s, in batch mode
`recreate='never'` (see `upgrade`). The downgrade recreates `card_copy` identically
to the initial revision, which its emptiness allows. The revision cannot be run
offline (`--sql`): the emptiness check reads the database.

Revision ID: 6c9a178b7a1d
Revises: 8cc70f4bbbcc
Create Date: 2026-09-24 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = '6c9a178b7a1d'
down_revision: str | Sequence[str] | None = '8cc70f4bbbcc'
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
            f"Migration 6c9a178b7a1d ({direction}) aborted: it converts "
            f"no data and requires card_copy, deck_card and deleted_deck_card "
            f"to be empty (decision D3 of Lot 4, docs/lot4-plan-inventaire.md). "
            f"Non-empty tables: {detail}. Empty them (or start from a new "
            f"database) before running again."
        )


def upgrade() -> None:
    _require_empty_collection('upgrade')

    # `recreate='never'` on both tables: a simple `ALTER TABLE` is enough (`ADD COLUMN`
    # with a default, `DROP COLUMN` of a column without constraint or index, SQLite ≥
    # 3.35), and it is deterministic. Batch mode recreation, by contrast, copies
    # constraints in an order that varies from one process to another (iteration over a
    # set): the resulting DDL changed from one run to the next.
    with op.batch_alter_table('deck', schema=None, recreate='never') as batch_op:
        batch_op.add_column(
            sa.Column(
                'proxy_allowed',
                sa.Boolean(),
                server_default=sa.false(),
                nullable=False,
            )
        )

    with op.batch_alter_table('card_copy', schema=None, recreate='never') as batch_op:
        batch_op.drop_column('proxy_allowed')


def downgrade() -> None:
    _require_empty_collection('downgrade')

    # An `ALTER TABLE ADD COLUMN` can neither place the column after `quantity_owned`
    # nor add it NOT NULL without a default. The table being empty (checked above), it
    # is recreated as the initial revision defines it, identically: same DDL, same
    # constraint names, same order. The foreign keys of `deck_card` to it are cut for
    # the duration of the migration (`migrations/env.py`) and checked afterwards.
    op.drop_table('card_copy')
    op.create_table(
        'card_copy',
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('quantity_owned', sa.Integer(), nullable=False),
        sa.Column('proxy_allowed', sa.Boolean(), nullable=False),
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

    with op.batch_alter_table('deck', schema=None, recreate='never') as batch_op:
        batch_op.drop_column('proxy_allowed')
