"""Deck line without a collection entry

Seventh revision. A deck line no longer points to the collection entry it consumes:
it points to the catalogue printing and the language.

Why: as long as `deck_card` carried a composite foreign key to `card_copy`, a line
entirely played as proxy was **impossible to write**. It consumes no real copy, so no
value of the `acquired_quantity` field got it through: 0 stumbled on "the card is not
in the collection", and any higher value exceeded the bound of real copies added. The
full diagnosis and the design adopted (track A1) are in
`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`.

What the revision changes, on `deck_card` and nothing else:

* the foreign key `(card_id, language_code, card_set_id)` to `card_copy` disappears;
* `(card_id, card_set_id)` points to `card_printing`, the same constraint `card_copy`
  already carries, backed by the uniqueness `uq_card_printing_card_id_card_set_id`: a
  deck line stays filed under a real printing of the catalogue (decision D2 of Lot
  4);
* `language_code` points to `language.code`.

Without `ondelete`, as for `card_copy`: a printing or a language played in a deck is
not deleted. The primary key, the two `CHECK`s and the index
`ix_deck_card_card_id_language_code_card_set_id` do not move: the index remains the
path by which the service finds the lines backed by a collection entry, now that the
database no longer links them.

**No data conversion, and no emptiness guard**: unlike the two revisions of Lot 4,
this one runs on a populated database. Every `deck_card` row in place today
references a `card_copy`, which itself references a `card_printing` and a `language`:
the new constraints are therefore satisfied from the start, without rewriting
anything. The table is copied, not emptied, and both directions check it.

The `downgrade`, however, brings back a stricter constraint that the data may no
longer satisfy: an all-proxy line born after this revision has no collection entry
facing it. It then **refuses** to run, with the coordinates of the offending lines,
rather than letting the `PRAGMA foreign_key_check` of `migrations/env.py` abort the
migration with a message that does not say what to fix. Same choice as the Lot 4
guards: a `RuntimeError` raised before any change, the transaction rolled back, the
database left at its starting revision.

**Explicit recreation rather than batch mode.** SQLite cannot modify a foreign key in
place: the table must be recreated, in one direction as in the other. Alembic's batch
mode would do it, but it copies the constraints in the order it takes them out of a
Python set, which changes from one process to another: three successive `upgrade
head`s on a new database do give the same schema, but two different DDL texts
(measured, and already noted by revision `6c9a178b7a1d`, which had worked around it
with `recreate='never'`). A round trip compared to the letter would therefore be
green only one time in two. Hence the hand-written sequence below: the old table is
renamed, the new one created with a fixed DDL, the rows copied, the old one dropped.
It is what batch mode does, except for the order of constraints.

Side effect of this hand writing: the **upgrade renders offline** (`upgrade
b7e41d0c9a52:f3a91c47b2de --sql`), where the revisions of Lot 2 and Lot 4 cannot. It
reflects nothing and reads no data: the `INSERT ... SELECT` copies the rows without
looking at them. The **downgrade**, however, does not render offline, and this is
structural: its guard must read the table to know whether the restored constraint
passes. It says so rather than failing on an internal error. `upgrade head --sql`
remains out of reach because of earlier revisions, not this one.

Revision ID: f3a91c47b2de
Revises: b7e41d0c9a52
Create Date: 2026-09-29 17:30:00.000000
"""

from collections.abc import Callable, Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'f3a91c47b2de'
down_revision: str | Sequence[str] | None = 'b7e41d0c9a52'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COPY_FK = 'fk_deck_card_card_id_language_code_card_set_id_card_copy'
PRINTING_FK = 'fk_deck_card_card_id_card_set_id_card_printing'
LANGUAGE_FK = 'fk_deck_card_language_code_language'
DECK_FK = 'fk_deck_card_deck_id_deck'
DECK_CARD_INDEX = 'ix_deck_card_card_id_language_code_card_set_id'
OLD_TABLE = 'deck_card_avant_f3a91c47b2de'
COLUMNS = (
    'deck_id',
    'card_id',
    'language_code',
    'card_set_id',
    'quantity',
    'proxy_quantity',
)

ORPHAN_LINES = sa.text(
    'SELECT dc.deck_id, dc.card_id, dc.language_code, dc.card_set_id'
    ' FROM deck_card AS dc'
    ' LEFT JOIN card_copy AS cc'
    ' ON cc.card_id = dc.card_id'
    ' AND cc.language_code = dc.language_code'
    ' AND cc.card_set_id = dc.card_set_id'
    ' WHERE cc.card_id IS NULL'
)


def _require_every_line_backed_by_a_collection_entry() -> None:
    """Refuses the downgrade if a deck line has no entry facing it.

    This is exactly what the restored foreign key would require. Checking it here
    allows naming the lines to fix; left to the `foreign_key_check` of
    `migrations/env.py`, the error would come after the fact and without these
    coordinates. The `RuntimeError` precedes any change: the transaction is rolled
    back and the database stays at its starting revision.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration f3a91c47b2de (downgrade): this direction does not render '
            "offline (`--sql`). It cannot be written without reading the data, "
            'since the foreign key it restores forbids lines that the upgrade '
            'revision allows. Downgrade on a real connection, the check will '
            'tell you what to fix. The upgrade does render offline.'
        )
    bind = op.get_bind()
    orphans = bind.execute(ORPHAN_LINES).fetchall()
    if not orphans:
        return
    sample = ', '.join(
        f'deck {deck_id} / card {card_id} ({language_code}, set {card_set_id})'
        for deck_id, card_id, language_code, card_set_id in orphans[:5]
    )
    raise RuntimeError(
        'Migration f3a91c47b2de (downgrade) aborted: it restores the foreign '
        'key from deck_card to card_copy, but '
        f'{len(orphans)} deck line(s) match no collection '
        'entry: lines entirely played as proxy, which the upgrade revision '
        'precisely makes possible '
        '(docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md). '
        f'For example: {sample}. Delete these lines (or declare the copies '
        'in the collection) before downgrading.'
    )


def _recreate_deck_card(
    collection_keys: Callable[[], list[sa.ForeignKeyConstraint]],
) -> None:
    """Recreates `deck_card` with the given foreign keys, rows included.

    The rest of the table is identical in both directions: same columns, same primary
    key, same `CHECK`s, same index, same constraint names as at revision
    `b7e41d0c9a52`. Only the way a line is backed by the collection or the catalogue
    changes, hence the parameter.

    It is passed as a function, not as already built constraints, for a precise
    reason: SQLAlchemy writes the constraints of a table in their order of
    **creation**, not in the order of the arguments. Constraints built at the call
    would therefore come before the `CHECK`s created here, and the downgrade would
    render an equivalent DDL but written differently from that of `b7e41d0c9a52`.
    Created in the right place, they reproduce the text of the previous revision to
    the byte.

    The old table is renamed before the new one takes its name: nothing references
    `deck_card`, so the renaming rewrites no foreign key elsewhere. The index has the
    same name on both sides, so it is dropped first.
    """
    op.drop_index(DECK_CARD_INDEX, table_name='deck_card')
    op.rename_table('deck_card', OLD_TABLE)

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
        *collection_keys(),
        sa.ForeignKeyConstraint(
            ['deck_id'],
            ['deck.id'],
            name=op.f(DECK_FK),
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
        DECK_CARD_INDEX,
        'deck_card',
        ['card_id', 'language_code', 'card_set_id'],
        unique=False,
    )

    columns = ', '.join(COLUMNS)
    op.execute(f'INSERT INTO deck_card ({columns}) SELECT {columns} FROM {OLD_TABLE}')
    op.drop_table(OLD_TABLE)


def _catalogue_keys() -> list[sa.ForeignKeyConstraint]:
    """The printing and the language: what a deck line references from now on."""
    return [
        sa.ForeignKeyConstraint(
            ['card_id', 'card_set_id'],
            ['card_printing.card_id', 'card_printing.card_set_id'],
            name=op.f(PRINTING_FK),
        ),
        sa.ForeignKeyConstraint(
            ['language_code'],
            ['language.code'],
            name=op.f(LANGUAGE_FK),
        ),
    ]


def _collection_key() -> list[sa.ForeignKeyConstraint]:
    """The collection entry: what a deck line referenced before."""
    return [
        sa.ForeignKeyConstraint(
            ['card_id', 'language_code', 'card_set_id'],
            ['card_copy.card_id', 'card_copy.language_code', 'card_copy.card_set_id'],
            name=op.f(COPY_FK),
        ),
    ]


def upgrade() -> None:
    _recreate_deck_card(_catalogue_keys)


def downgrade() -> None:
    _require_every_line_backed_by_a_collection_entry()

    _recreate_deck_card(_collection_key)
