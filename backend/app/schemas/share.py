"""Schemas of Lot 13: public links to a decklist (`docs/lots/13-partage/plan.md`).

Five operations (A1): list and create the links of a deck (`/decks/{id}/partages`),
list and purge all the links of the account (`/moi/partages`), and read a shared list
without a session (`GET /listes/{token}`). No `user_id` in any body: the owner comes
from the session, and the public page only says of the account its username (P2).

What these schemas hold (the shape only, the rules are in the service):

* a token of eight characters of `[A-Za-z0-9_]`, case included (P3);
* `deck_version_number` reserved for a frozen link (P1), refused with 422 on a live
  one;
* `share_id` reserved for the `selected` purge, from 1 to 200 (P5), checked by the
  route.
"""

from datetime import datetime
from enum import StrEnum

from pydantic import Field, model_validator

from app.models.enums import DeckArchetype, DeckShareKind
from app.models.share import SHARE_TOKEN_LENGTH
from app.schemas.base import MAX_DB_INT, ReadModel, WriteModel
from app.schemas.catalog import CardSearchItem
from app.schemas.collection import ARCHETYPE_DESCRIPTION

SHARE_TOKEN_PATTERN = rf"^[A-Za-z0-9_]{{{SHARE_TOKEN_LENGTH}}}$"
"""Pattern of a link token (P3): eight characters among 63, without case folding. A
token outside the pattern returns 422 before any read.
"""

SHARE_TOKEN_DESCRIPTION = (
    "Token of the link, eight characters among letters of both cases, "
    "digits and `_` (`aB3x_9pQ`). Case matters. It is the public address "
    "of the list (`#/liste/<token>` on the client side): whoever knows it reads it."
)

PURGE_MAX_SHARES = 200
"""Cap of a `selected` purge (A1), like a page of `GET /cartes`."""

KIND_DESCRIPTION = (
    "`live`: the link follows the deck, the page shows its composition at the time of "
    "reading. `frozen`: the page shows the list copied when the link was "
    "created, with the name, archetype and notes of that moment."
)


class SharePurgeScope(StrEnum):
    """Scope of a purge of links (P5), the only way to revoke a link.

    `SELECTED`: the links designated by `share_id`, deleted decks included.
    `DELETED_DECKS`: the surviving frozen links of deleted decks (their live ones
    fell with the deck). `ALL`: all the links of the account.
    """

    SELECTED = "selected"
    DELETED_DECKS = "deleted_decks"
    ALL = "all"


class DeckShareCreate(WriteModel):
    """Body of `POST /decks/{id}/partages`: a new link (P1, P2).

    The deck name, its archetype and the username are shown on every link, without
    option; only the notes are chosen. To freeze a played version (Lot 8) rather than
    the current list, `deck_version_number` designates it.
    """

    kind: DeckShareKind = Field(description=KIND_DESCRIPTION)
    show_notes: bool = Field(
        default=False,
        description=(
            "Shows the notes on the public page: those of the deck, read at "
            "each view for a live link, copied at creation for a "
            "frozen one. False by default, as the notes may carry private "
            "remarks."
        ),
    )
    deck_version_number: int | None = Field(
        default=None,
        ge=1,
        le=MAX_DB_INT,
        description=(
            "Number of the played version to freeze (\"v3\"), for a `frozen` link "
            "only; omitted or null, the frozen link copies the current list of the "
            "deck. "
            "422 on a `live` link, 404 for a number the deck does not have."
        ),
    )

    @model_validator(mode="after")
    def _version_only_when_frozen(self) -> DeckShareCreate:
        if self.kind is DeckShareKind.LIVE and self.deck_version_number is not None:
            raise ValueError(
                "deck_version_number is only valid for a frozen link (`frozen`): "
                "a live link follows the current list of the deck."
            )
        return self


class SharedDeckState(ReadModel):
    """The deck of a link, as its owner sees it (Account screen, P5).

    `deleted_at` tells the client to file apart the links of a deleted deck, which
    are also purged one by one (P5 amended at F).
    """

    id: int
    name: str = Field(description="Current name of the deck.")
    discriminator: str = Field(
        description=(
            "Discriminator of the deck, to be appended to the name (\"Banu "
            "Princes#1234\")."
        )
    )
    archived_at: datetime | None = Field(
        default=None, description="Instant of archiving (UTC), null otherwise."
    )
    deleted_at: datetime | None = Field(
        default=None,
        description=(
            "Instant of soft deletion (UTC), null otherwise. A deleted deck "
            "keeps only its frozen links."
        ),
    )


class DeckShareRead(ReadModel):
    """A link of the account, with its token, for its owner only.

    Returned by `POST /decks/{id}/partages`, `GET /decks/{id}/partages` and `GET
    /moi/partages`. The token is in clear (P3): the owner can copy their link again
    at any time.
    """

    id: int
    token: str = Field(description=SHARE_TOKEN_DESCRIPTION)
    kind: DeckShareKind = Field(description=KIND_DESCRIPTION)
    show_notes: bool = Field(description="True if the public page shows the notes.")
    created_at: datetime = Field(
        description=(
            "Creation of the link (UTC); for a frozen one, date of the copied "
            "list."
        )
    )
    frozen_name: str | None = Field(
        default=None,
        description=(
            "Name of the deck copied when a frozen link was created, the one the "
            "public "
            "page shows; null for a live one, which shows the current deck name."
        ),
    )
    deck_version_number: int | None = Field(
        default=None,
        description=(
            "Number of the played version a frozen link copied (\"v3\"); null for "
            "a live one and for a frozen one of the current list."
        ),
    )
    deck: SharedDeckState


class SharePurgeResult(ReadModel):
    """Response of `DELETE /moi/partages`: the number of links purged."""

    revoked: int = Field(
        ge=0,
        description=(
            "Links deleted by the purge. 0 on the second call of a "
            "`deleted_decks` or `all` purge, which are idempotent."
        ),
    )


class SharedDeckCardRead(ReadModel):
    """A card of a shared list, with its total quantity.

    The whole card (`CardSearchItem`, the shape of `GET /cartes`): the public page
    has no catalogue mirror, and draws its tables and exports from it alone.
    """

    card: CardSearchItem
    quantity: int = Field(
        ge=1, description="Copies, all printings combined."
    )


class SharedDecklistRead(ReadModel):
    """A shared list, read without a session through `GET /listes/{token}` (P2).

    Never: language, set, proxies, availability, versions, games, or anything from
    the collection. For a live link, name, archetype, notes and cards are those of
    the deck at the time of reading; for a frozen one, those copied when the link was
    created.
    """

    name: str = Field(description="Name of the deck, without its discriminator.")
    archetype: DeckArchetype | None = Field(
        default=None, description=ARCHETYPE_DESCRIPTION
    )
    kind: DeckShareKind = Field(description=KIND_DESCRIPTION)
    frozen_at: datetime | None = Field(
        default=None,
        description=(
            "Date of the copied list (UTC) for a frozen link; null for a live "
            "one."
        ),
    )
    author: str = Field(
        description=(
            "Username of the owner (their public handle), always "
            "shown and read at view time."
        )
    )
    notes: str | None = Field(
        default=None,
        description=(
            "Notes of the deck (copied for a frozen link), if the link shows them; "
            "null "
            "otherwise."
        ),
    )
    cards: list[SharedDeckCardRead] = Field(
        default=[],
        description=(
            "Card × total quantity, languages and sets combined, by "
            "increasing card identifier. Empty for a deck without cards."
        ),
    )
    reprinted_card_ids: list[int] = Field(
        default=[],
        description=(
            "Identifiers (`card.id`) of the non-*advanced* crypt cards of the "
            "list whose name is carried by another non-"
            "*advanced* crypt card of the catalogue, with a smaller VEKN identifier: "
            "the "
            "recent version of a reprinted vampire, which the export marks with its "
            "group (\"(G6)\"), like VDB. Sorted by increasing identifier."
        ),
    )
