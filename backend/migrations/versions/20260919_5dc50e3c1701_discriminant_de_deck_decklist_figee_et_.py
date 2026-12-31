"""Deck discriminator, frozen decklist and legality

Four changes, all from the review of Lot 2:

1. **`deck.discriminator`**: four digits drawn by the server, which distinguish two
   decks with the same name ("Malkavien 2022#8561"). Uniqueness moves from the name
   alone to the (name, discriminator) pair, on *all* decks, deleted ones included:
   the partial index `uq_deck_name_not_deleted` disappears. Decks already in the
   database are numbered by name, in id order.
2. **`deck.status` loses `retired`**: "put away" is a date (`archived_at`), not a
   status. `retired` decks become `active` and take their `updated_at` as archiving
   date.
3. **`deleted_deck_card`**: the frozen decklist of a deleted deck. Without a foreign
   key to `card_copy`: a deleted deck no longer holds any collection entry.
4. **`card.legal_from`** and the index (name, group, advanced): the legality date
   published by krcg, and the means to find a crypt card by its identifying triple.

Two points of method:

* the catch-up of discriminators and the renaming of the `downgrade` are written in
  Python rather than SQL: they depend on a count by name, which no portable
  expression renders readably. Accepted corollary: this revision cannot be run
  offline (`--sql`), which batch mode already forbade;
* SQLite's `ALTER TABLE`s go through batch mode, which recreates the table. It is
  `migrations/env.py` that makes the operation safe, by cutting foreign keys for the
  duration of the migration then checking the database.

Revision ID: 5dc50e3c1701
Revises: de3b00e38c8d
Create Date: 2026-09-19 20:29:21.454405
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = '5dc50e3c1701'
down_revision: str | Sequence[str] | None = 'de3b00e38c8d'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME_MAX_LENGTH = 120
DISCRIMINATOR_FORMAT = (
    "discriminator GLOB '[0-9][0-9][0-9][0-9]' AND discriminator <> '0000'"
)
PARTIAL_INDEX_WHERE = sa.text("deleted_at IS NULL")


def _fill_discriminators() -> None:
    """Numbers the existing decks: 0001, 0002… by name, in id order.

    Two decks with the same name were so far only distinguished by their id; the
    oldest therefore takes "0001". Beyond 9999 namesakes, the format constraint would
    refuse the value, a case with no reality for a personal collection.
    """
    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id, name FROM deck ORDER BY name, id"))
    seen: dict[str, int] = {}
    for deck_id, name in rows.fetchall():
        seen[name] = seen.get(name, 0) + 1
        bind.execute(
            sa.text("UPDATE deck SET discriminator = :value WHERE id = :id"),
            {"value": f"{seen[name]:04d}", "id": deck_id},
        )


def _merge_names_into_discriminated_names() -> None:
    """Makes names unique before restoring the uniqueness of the name alone.

    Decks that share a name take the name displayed by the application,
    "name#discriminator", truncated to the column length. The discriminator is kept
    whole: it is what distinguishes.
    """
    bind = op.get_bind()
    rows = bind.execute(
        sa.text(
            "SELECT id, name, discriminator FROM deck WHERE name IN"
            " (SELECT name FROM deck GROUP BY name HAVING COUNT(*) > 1)"
        )
    )
    for deck_id, name, discriminator in rows.fetchall():
        suffix = f"#{discriminator}"
        merged = name[: NAME_MAX_LENGTH - len(suffix)] + suffix
        bind.execute(
            sa.text("UPDATE deck SET name = :value WHERE id = :id"),
            {"value": merged, "id": deck_id},
        )


def upgrade() -> None:
    # --- Catalogue: legality date and identification index -----------------
    # `ADD COLUMN` and `CREATE INDEX` are the only two forms of `ALTER TABLE` that
    # SQLite accepts: no batch mode here, hence no copy of the 4149 cards and their
    # linked tables.
    op.add_column('card', sa.Column('legal_from', sa.Date(), nullable=True))
    op.create_index(
        'ix_card_name_group_code_advanced',
        'card',
        ['name', 'group_code', 'advanced'],
        unique=False,
    )

    # --- Decks: discriminator, uniqueness, statuses ------------------------
    # The column is born nullable, while the existing rows are numbered; it becomes NOT
    # NULL in the batch that follows, once all rows are served.
    op.add_column('deck', sa.Column('discriminator', sa.String(length=4), nullable=True))
    _fill_discriminators()

    # "Retired" becomes "put away": the status disappears, the date replaces it. Order
    # matters: set `archived_at` first, while the value `retired` still exists.
    op.execute(
        "UPDATE deck SET archived_at = updated_at"
        " WHERE status = 'retired' AND archived_at IS NULL"
    )
    op.execute("UPDATE deck SET status = 'active' WHERE status = 'retired'")

    with op.batch_alter_table('deck', schema=None) as batch_op:
        batch_op.alter_column(
            'discriminator', existing_type=sa.String(length=4), nullable=False
        )
        batch_op.drop_index(
            'uq_deck_name_not_deleted',
            sqlite_where=PARTIAL_INDEX_WHERE,
            postgresql_where=PARTIAL_INDEX_WHERE,
        )
        batch_op.create_unique_constraint(
            batch_op.f('uq_deck_name_discriminator'), ['name', 'discriminator']
        )
        batch_op.create_check_constraint(
            batch_op.f('ck_deck_discriminator_format'), DISCRIMINATOR_FORMAT
        )
        # The enumeration is a VARCHAR with a CHECK: losing "retired" means shortening
        # the column by one character *and* rewriting the CHECK.
        batch_op.alter_column(
            'status',
            existing_type=sa.String(length=7),
            type_=sa.String(length=6),
            existing_nullable=False,
        )
        batch_op.drop_constraint(batch_op.f('ck_deck_deck_status'), type_='check')
        batch_op.create_check_constraint(
            batch_op.f('ck_deck_deck_status'), "status IN ('draft', 'active')"
        )

    # --- Frozen decklist of a deleted deck ---------------------------------
    # The foreign keys go to `card` and `language`, never to `card_copy`: that is the
    # whole point of the table.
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


def downgrade() -> None:
    # Accepted loss: the frozen decklists disappear. Soft-deleted decks stay in the
    # database and become again, for the previous schema, ordinary decks, without
    # composition, since their live lines had been moved here at deletion.
    op.drop_table('deleted_deck_card')

    # The name becomes the only discriminator again: namesakes take the displayed name
    # ("name#0002") before the constraint comes back.
    _merge_names_into_discriminated_names()

    with op.batch_alter_table('deck', schema=None) as batch_op:
        batch_op.drop_constraint(
            batch_op.f('ck_deck_discriminator_format'), type_='check'
        )
        batch_op.drop_constraint(
            batch_op.f('uq_deck_name_discriminator'), type_='unique'
        )
        batch_op.alter_column(
            'status',
            existing_type=sa.String(length=6),
            type_=sa.String(length=7),
            existing_nullable=False,
        )
        batch_op.drop_constraint(batch_op.f('ck_deck_deck_status'), type_='check')
        batch_op.create_check_constraint(
            batch_op.f('ck_deck_deck_status'),
            "status IN ('draft', 'active', 'retired')",
        )
        batch_op.create_index(
            'uq_deck_name_not_deleted',
            ['name'],
            unique=True,
            sqlite_where=PARTIAL_INDEX_WHERE,
            postgresql_where=PARTIAL_INDEX_WHERE,
        )
        batch_op.drop_column('discriminator')

    op.drop_index('ix_card_name_group_code_advanced', table_name='card')
    op.drop_column('card', 'legal_from')
