"""VDB link on the deck

Fourteenth revision, only one of Lot 9 (`docs/lot9-plan-import-vdb.md`, A6, step A1).
It adds `deck.vdb_deck_id`, nullable text of at most 64 characters: the identifier of
the VDB deck a deck was imported from by its address (`vdb.im/decks/<id>`). The deck
keeps this link to **update itself from VDB** (P7, P8); the address is rebuilt from
it.

**Neither index, uniqueness nor CHECK.** The server never looks a deck up by this
field (the client finds it in its mirror), and two decks linked to the same VDB deck
remain possible, entered on two offline devices. The pattern of the identifier
(letters, digits, `:`, `-`, `_`) is checked by the write schema, the only way in,
like the text bounds of the rest of the contract; a CHECK would force recreating
`deck`, targeted by four foreign keys.

**`ADD COLUMN`, without recreating the table**, on the pattern of R12: SQLite adds a
nullable column without a default in place, without copying rows. No data is
converted, the column is born empty. The upgrade has no guard and **renders offline**
(`upgrade ac6cda5ad252:5f2b8e9d0c41 --sql`).

**Downgrade**: `ALTER TABLE deck DROP COLUMN` (SQLite 3.35 or later), refused
(`RuntimeError`, before any change, decks quoted) as soon as a deck carries a link.
Unlike the requirement of R12, which a replay of the import restored, the link is
user data: nothing would rebuild it. It therefore does not render offline, like those
of R10 and R13: its guard reads the database.

Revision ID: 5f2b8e9d0c41
Revises: ac6cda5ad252
Create Date: 2026-11-13 15:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = '5f2b8e9d0c41'
down_revision: str | Sequence[str] | None = 'ac6cda5ad252'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# At most this many decks quoted in the refusal message: the total number is always
# given.
LISTED_DECKS = 10


def _require_no_linked_deck() -> None:
    """Refuses the downgrade as soon as a deck is linked to VDB. Precedes any change;
    does not render offline, since it reads the database.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration 5f2b8e9d0c41 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no deck is linked "
            'to VDB. Downgrade on a real connection. The upgrade does '
            'render offline.'
        )
    bind = op.get_bind()
    linked = bind.execute(
        sa.text(
            'SELECT id, name, discriminator, vdb_deck_id FROM deck'
            ' WHERE vdb_deck_id IS NOT NULL ORDER BY id'
        )
    ).all()
    if not linked:
        return
    listed = ', '.join(
        f'{name}#{discriminator} (deck {deck_id}, VDB {vdb_deck_id})'
        for deck_id, name, discriminator, vdb_deck_id in linked[:LISTED_DECKS]
    )
    more = len(linked) - LISTED_DECKS
    if more > 0:
        listed += f', and {more} more'
    raise RuntimeError(
        'Migration 5f2b8e9d0c41 (downgrade) aborted before any '
        f'change: {len(linked)} deck(s) linked to VDB: {listed}. The '
        "link is user data, which nothing would rebuild "
        'after a new upgrade; one does not go back below Lot 9 once '
        'a deck has been imported by its VDB address.'
    )


def upgrade() -> None:
    """Adds `deck.vdb_deck_id`, nullable, empty."""
    op.add_column(
        'deck', sa.Column('vdb_deck_id', sa.String(length=64), nullable=True)
    )


def downgrade() -> None:
    """Removes the column, refused if a deck is linked to VDB."""
    _require_no_linked_deck()
    op.drop_column('deck', 'vdb_deck_id')
