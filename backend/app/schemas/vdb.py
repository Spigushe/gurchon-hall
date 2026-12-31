"""Schemas of Lot 9: a deck read from VDB, and the identifier that designates it.

VDB (`vdb.im`, `github.com/smeea/vdb`) is the deckbuilder where the user builds their
decks. Lot 9 imports one in two ways (`docs/lots/09-import-vdb/plan.md`, P1): a list
(text, file, URL that carries the list) is read and matched in the browser, offline,
without asking the server anything; the **address of a deck** (`vdb.im/decks/<id>`)
is read by the server, online, at `GET /vdb/decks/{vdb_deck_id}` (P3, A7). The server
relays the list as the VDB API returns it, by VEKN identifier: it creates no deck and
matches no name. The deck is then written through the `/sync` queue, like any entry,
and keeps the identifier (`DeckCreate.vdb_deck_id`) to update itself from VDB.
"""

from datetime import datetime
from typing import Annotated

from pydantic import Field, StringConstraints

from app.schemas.base import MAX_DB_INT, ReadModel

VDB_DECK_ID_PATTERN = r"^[A-Za-z0-9:_-]{1,64}$"
"""Closed pattern of a VDB deck identifier (A7, confirmed at A1).

Noted on the three kinds of deck that VDB served on 2026-11-13: nine hexadecimal
characters for a user's deck (`4fc0ee5e9`), a number for a TWDA deck (`12761`),
`set:precon` for a precon (`SV5:PCaine`). The hyphen and underscore cover promo
precons.

The pattern closes the door on anything that would take the route out of the address
fixed by the code (`https://vdb.im/api/deck/<id>`): neither `/`, `.`, `?`, `#` nor
`%`. The same pattern validates the route path and the `vdb_deck_id` field of
`DeckCreate`, and the client reuses it to recognise an address (`parseVdbUrl`) before
sending anything.
"""

VDB_DECK_ID_MAX_LENGTH = 64

VDB_DECK_ID_DESCRIPTION = (
    "Identifier of a VDB deck, that of its address `https://vdb.im/decks/<id>` "
    "(nine characters for a user's deck, a number for a TWDA "
    "deck, `set:precon` for a precon). Letters, digits, `:`, `-` and "
    "`_`, at most 64 characters."
)

VdbDeckId = Annotated[
    str,
    StringConstraints(
        pattern=VDB_DECK_ID_PATTERN, max_length=VDB_DECK_ID_MAX_LENGTH
    ),
    Field(description=VDB_DECK_ID_DESCRIPTION),
]
"""VDB deck identifier on write. Never trimmed: the client sends the identifier it read
in the address or that the route returned, and a space has no place there.
"""


class VdbDeckCardRead(ReadModel):
    """A card of a VDB deck: VEKN identifier and number of copies.

    Crypt and library mixed, as VDB returns them. An identifier unknown to the
    catalogue is relayed as is: it is the browser that reports it at matching (rule 1
    of P4).
    """

    vekn_id: int = Field(
        ge=1, le=MAX_DB_INT, description="VEKN identifier (`CardRead.vekn_id`)."
    )
    quantity: int = Field(
        ge=1, le=MAX_DB_INT, description="Number of copies in the deck."
    )


class VdbDeckRead(ReadModel):
    """A deck as the VDB API returns it, reduced to the fields common to the three kinds
    of deck (user's, TWDA, precon).

    VDB's tags are not taken: the archetype is chosen at import (P7). Nothing is
    stored: the route relays a read.
    """

    vdb_deck_id: str = Field(
        description=(
            "Identifier of the deck as VDB returns it (`deckid`), to keep in "
            "`DeckCreate.vdb_deck_id`. " + VDB_DECK_ID_DESCRIPTION
        )
    )
    name: str = Field(description="Name of the deck at VDB.")
    author: str | None = Field(
        default=None, description="Author declared at VDB, null if empty."
    )
    description: str | None = Field(
        default=None,
        description=(
            "Description of the deck, as is (several lines, Markdown "
            "possible), null if empty. For a TWDA deck, VDB composes there "
            "the date, number of players, event and venue."
        ),
    )
    cards: list[VdbDeckCardRead] = Field(
        default=[],
        description="The cards of the deck, by increasing VEKN identifier.",
    )
    snapshot: bool = Field(
        default=False,
        description=(
            "Frozen copy of a deck (VDB's \"Snapshot URL\"): it will follow no "
            "change, so the import keeps no link. Always "
            "false for a TWDA deck or a precon (Lot 20)."
        ),
    )
    fetched_at: datetime = Field(
        description="Instant (UTC) at which the server read the deck from VDB."
    )
