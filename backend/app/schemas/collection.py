"""Schemas of the collection and decks.

The vocabulary of the contract follows that of the model: a *copy* (`CardCopy`) is
all the copies of a card in one language, for one printing (set), which is what the
`/stock` resource of §7 handles. A deck line (`DeckCard`) is an *allocation* taken
from these copies.

Lot 4: the set (`card_set_id`) completes the key everywhere the language appears, on
read and on write, and it is **mandatory** (decisions D1 and D4 of
`docs/lots/04-inventaire/plan.md`). The (card, set) pair must be a printing of the
catalogue (`CardRead.card_set_ids`); otherwise 404.

Lot 14: an entry belongs to a storage (`inventory_id`, read in `CardCopyRead`). On
write, the storage is **optional** everywhere (`InventoryRef`, query parameter
`inventory_id`): omitted, it is "Non rangé", where the whole collection was before
the lot. A deck exposes the storage it draws from (`DeckRead.inventory_id`) without
receiving it on write yet: choosing it comes in Lot 15.
"""

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated

from pydantic import Field, model_validator

from app.models.enums import DeckArchetype, DeckStatus
from app.schemas.base import (
    MAX_DB_INT,
    UNSET,
    ReadModel,
    RequiredText,
    WriteModel,
)
from app.schemas.catalog import CardSummary
from app.schemas.errors import ErrorCause
from app.schemas.refs import InventoryRef
from app.schemas.vdb import VDB_DECK_ID_DESCRIPTION, VdbDeckId

CardSetId = Annotated[
    int,
    Field(
        ge=1,
        le=MAX_DB_INT,
        description=(
            "Set of the printing (`GET /extensions`). The card × set "
            "pair must be a printing of the catalogue "
            "(`CardRead.card_set_ids`), otherwise 404."
        ),
    ),
]
"""Set of a collection entry or a deck line, on write."""


class DeckListState(StrEnum):
    """Which decks a list returns.

    Purely contractual (no matching column): archiving is a date, not a status.
    Deleted decks are in none of these three cases.
    """

    ACTIVE = "active"
    ARCHIVED = "archived"
    ALL = "all"


INVENTORY_REF_DESCRIPTION = (
    "Targeted storage (Lot 14), by identifier, or by client reference through "
    "`/sync` only (422 online). Omitted: \"Non rangé\"."
)


class CardCopyRead(ReadModel):
    """Owned copies of a card, in one language, for one printing, in one storage."""

    inventory_id: int = Field(
        description=(
            "Storage of the entry (Lot 14, `GET /inventaires`). The same card "
            "× language × set has one entry per storage that holds some."
        )
    )
    card_id: int
    language_code: str
    card_set_id: int = Field(
        description="Set of the owned printing (`GET /extensions`)."
    )
    quantity_owned: int = Field(
        description=(
            "Number of copies really owned. An entry at 0 stays "
            "valid, keeping track of a card sold or lost, but "
            "playing a card as proxy creates none: a deck line that "
            "consumes no real copy does not go through the collection."
        )
    )
    notes: str | None = None
    card: CardSummary | None = None


class CardCopyCreate(WriteModel):
    """Declaration of a collection entry."""

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    # Trimmed then non-empty (see `RequiredText`): a copy always has a printed language.
    # Without trimming, "  " passed validation then came out as a 404 "unknown
    # language", where the input is simply empty, hence 422. Normalisation to upper case
    # stays in the service.
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    quantity_owned: int = Field(default=0, ge=0, le=MAX_DB_INT)
    notes: str | None = None
    inventory: InventoryRef | None = Field(
        default=None, description=INVENTORY_REF_DESCRIPTION
    )


class CardCopyUpdate(WriteModel):
    """Change of a collection entry.

    Storage, card, language and set form the key: they are not modified, another
    entry is created (or copies are transferred from one storage to another, `POST
    /stock/transferts`). `quantity_owned` is optional but not nullable (NOT NULL
    column); `notes`, however, accepts `null` to clear the note. The proxy permission
    is no longer here: it belongs to the deck.
    """

    quantity_owned: int = Field(default=UNSET, ge=0, le=MAX_DB_INT)
    notes: str | None = None


class BundleDeposit(WriteModel):
    """Adding the content of a product to the collection.

    The product sets the cards and their copies; only the language of what was bought
    is missing, and the number of identical products. The set does not appear (Lot
    4): each card is filed under the product's set (`BundleRead.card_set_id`), of
    which it is always a printing.
    """

    language_code: RequiredText = Field(max_length=8)
    count: int = Field(
        default=1,
        ge=1,
        le=MAX_DB_INT,
        description="Number of identical products added at once.",
    )
    inventory: InventoryRef | None = Field(
        default=None, description=INVENTORY_REF_DESCRIPTION
    )


class StockTransfer(WriteModel):
    """Transfer of copies from one storage to another (Lot 14, A5).

    A **delta**, like adding a product, and not a state: `quantity` copies of the
    card × language × set leave `source` and arrive in `destination`. The destination
    entry is created as needed; that of the source, if emptied, is deleted and its
    note brought over to the destination (P5). 409 if `quantity` exceeds what is
    available at the source (a card played in a deck is not transferred); 422 if
    source and destination designate the same storage.
    """

    source: InventoryRef = Field(description="Storage the copies leave from.")
    destination: InventoryRef = Field(
        description="Storage they arrive in, entry created as needed."
    )
    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    quantity: int = Field(ge=1, le=MAX_DB_INT, description="Copies transferred.")

    @model_validator(mode="after")
    def _two_distinct_inventories(self) -> StockTransfer:
        if self.source == self.destination:
            raise ValueError(
                "source and destination designate the same storage: nothing to "
                "transfer."
            )
        return self


class StockTransferResult(ReadModel):
    """The two entries after a transfer."""

    source: CardCopyRead | None = Field(
        description="The original entry, null if the transfer emptied it (deleted)."
    )
    destination: CardCopyRead


class DeckCardRead(ReadModel):
    """One decklist line."""

    card_id: int
    language_code: str
    card_set_id: int = Field(
        description=(
            "Set of the printing played, that of the allocated collection "
            "entry when the line consumes real copies."
        )
    )
    quantity: int
    proxy_quantity: int = Field(
        description="Share of the copies above played as proxy."
    )
    card: CardSummary | None = None


ACQUIRED_QUANTITY_DESCRIPTION = (
    "Physical copies that this write **adds to the collection** "
    "(entry card × language × set, created if missing), and that the line "
    "consumes at once. Serves to enter a deck already built by hand, or to "
    "declare that a proxy is replaced by a real card (lower "
    "`proxy_quantity` accordingly). At most the number of real copies that "
    "the write adds to the line (`quantity - proxy_quantity`, minus what the "
    "line already consumed), otherwise 422. 0 by default: the write then takes "
    "from the collection the real copies it consumes, which must be "
    "there (otherwise 409). A line entirely played as proxy "
    "(`quantity == proxy_quantity`) consumes none: it needs neither "
    "acquisition nor collection entry, only `proxy_allowed` on "
    "the deck."
)


class DeckCardWrite(WriteModel):
    """Common base of decklist line writes."""

    quantity: int = Field(ge=1, le=MAX_DB_INT)
    proxy_quantity: int = Field(default=0, ge=0, le=MAX_DB_INT)
    acquired_quantity: int = Field(
        default=0, ge=0, le=MAX_DB_INT, description=ACQUIRED_QUANTITY_DESCRIPTION
    )

    @model_validator(mode="after")
    def _proxy_within_quantity(self) -> DeckCardWrite:
        if self.proxy_quantity > self.quantity:
            raise ValueError(
                "proxy_quantity cannot exceed quantity: one does not play "
                "more proxies than copies in the deck."
            )
        # Bound of a new line (it consumed nothing); on an existing line
        # (`deck_card.upsert` that replaces), the service tightens the bound to what the
        # write really adds.
        if self.acquired_quantity > self.quantity - self.proxy_quantity:
            raise ValueError(
                "acquired_quantity cannot exceed quantity - proxy_quantity: "
                "a copy acquired from a deck is consumed by its line."
            )
        return self


class DeckCardCreate(DeckCardWrite):
    """Adding a card to a deck.

    The real copies the line consumes (`quantity - proxy_quantity`) must be in the
    collection for the requested language and set, **or enter it through this
    write**: `acquired_quantity` creates or increments the collection entry in the
    same transaction as the line (Lot 4b,
    `docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`). A line entirely played
    as proxy consumes nothing and therefore needs no entry at all; the deck must
    however allow proxies. Checking availability is the service's job.
    """

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId


class DeckCardUpdate(WriteModel):
    """Change of a decklist line.

    The check `proxy_quantity <= quantity` is only complete if both values are
    provided. Otherwise the comparison would bear on a value only the database knows:
    **the Lot 2 service must redo the check** after merging with the existing line
    (the `CHECK` constraint of `deck_card` remains the last net, but it would produce
    a 500 rather than a 422).

    `acquired_quantity` is not a state of the line but a side effect on the
    collection, bounded by what the change adds in real copies to the line: it is up
    to the service to check, as it alone knows the previous line. Turning a proxy
    into a real card is therefore written `{"proxy_quantity": p - n,
    "acquired_quantity": n}`.
    """

    quantity: int = Field(default=UNSET, ge=1, le=MAX_DB_INT)
    proxy_quantity: int = Field(default=UNSET, ge=0, le=MAX_DB_INT)
    acquired_quantity: int = Field(
        default=0, ge=0, le=MAX_DB_INT, description=ACQUIRED_QUANTITY_DESCRIPTION
    )

    @model_validator(mode="after")
    def _proxy_within_quantity(self) -> DeckCardUpdate:
        provided = self.model_fields_set
        if {"quantity", "proxy_quantity"} <= provided and (
            self.proxy_quantity > self.quantity
        ):
            raise ValueError(
                "proxy_quantity cannot exceed quantity: one does not play "
                "more proxies than copies in the deck."
            )
        return self


class DeckCardReprint(WriteModel):
    """Change of printing of part of a deck line (Lot 18, v2.4).

    The original line is designated separately (route path, flat fields of
    `deck_card.reprint`); this body carries the **new printing** (language × set) and
    what moves to it: `proxy_quantity` proxies and `real_quantity` real copies, taken
    from the matching share of the original line.

    A **delta**, like `StockTransfer`, and not the state of both lines: the server
    checks that the original line still holds these shares, otherwise it refuses
    everything (409) and touches nothing. The idempotency key of `/sync` prevents
    counting the same change twice.

    Effect, applied as a block: the original line loses `proxy_quantity +
    real_quantity` copies, of which `proxy_quantity` proxies, and disappears if it
    drops to zero; the line of the new printing is created or receives these copies,
    owned and proxies kept apart (merge). The real copies are taken from the storage
    the deck draws from, like any line; those the original line releases become free
    there again.
    """

    language_code: RequiredText = Field(
        max_length=8, description="Language of the new printing."
    )
    card_set_id: CardSetId
    proxy_quantity: int = Field(
        default=0,
        ge=0,
        le=MAX_DB_INT,
        description=(
            "Proxies of the original line that move under the new "
            "printing. They ask nothing of the collection."
        ),
    )
    real_quantity: int = Field(
        default=0,
        ge=0,
        le=MAX_DB_INT,
        description=(
            "Real copies of the original line that move under the new "
            "printing. Those of the new printing must be free in "
            "the storage the deck draws from (409 otherwise); those of the old one "
            "become free there again."
        ),
    )

    @model_validator(mode="after")
    def _moves_something(self) -> DeckCardReprint:
        if self.proxy_quantity + self.real_quantity < 1:
            raise ValueError(
                "proxy_quantity and real_quantity are 0: nothing changes "
                "printing."
            )
        return self


class DeckCardReprintResult(ReadModel):
    """The two lines after a change of printing."""

    source: DeckCardRead | None = Field(
        description="The original line, null if the change emptied it (removed)."
    )
    target: DeckCardRead = Field(
        description="The line of the new printing, created or merged."
    )


ARCHETYPE_DESCRIPTION = (
    "One of the six archetypes (Lot 8): `bleed`, `vote`, `wall`, `toolbox`, `rush`, "
    "`combo`, or nothing. The displayed labels (Bleed, Vote…) live on the client side."
)


STATUS_READ_DESCRIPTION = (
    "Computed by the server on each read (Lot 17, P11): `active` (complete) "
    "if the deck is legal on the UTC day (see `/decks/{id}/legalite`) and no "
    "line carries a proxy, `draft` (in preparation) otherwise. An archived or "
    "deleted deck follows the same rule, on its live or frozen list."
)

STATUS_WRITE_DESCRIPTION = (
    "Deprecated since v2.3 (Lot 17, P11): accepted and without effect, the status "
    "being computed by the server. Kept so that operations written before "
    "v2.3 and still queued replay without refusal or change of fingerprint. "
    "Do not send it any more."
)


class DeckRead(ReadModel):
    """A deck, without its composition."""

    id: int
    name: str
    discriminator: str = Field(
        description=(
            "Four digits drawn by the server, which distinguish two decks "
            "with the same name. To be displayed next to the name: \"Malkavien "
            "2022#8561\"."
        )
    )
    created_on: date | None = None
    status: DeckStatus = Field(description=STATUS_READ_DESCRIPTION)
    archetype: DeckArchetype | None = Field(
        default=None, description=ARCHETYPE_DESCRIPTION
    )
    notes: str | None = None
    proxy_allowed: bool = Field(
        description=(
            "Allows playing proxies in this deck, according to the targeted tournament "
            "(some refuse them, others accept them). The number of "
            "proxies is carried by each line (`proxy_quantity`)."
        )
    )
    archived_at: datetime | None = Field(
        default=None,
        description=(
            "Instant of archiving (UTC), null if the deck is not archived. An "
            "archived deck leaves the default lists and can no longer be modified."
        ),
    )
    deleted_at: datetime | None = Field(
        default=None,
        description=(
            "Instant of soft deletion (UTC), null if the deck is not "
            "deleted. A deleted deck appears in no list, stays "
            "readable by identifier and can no longer be modified."
        ),
    )
    vdb_deck_id: str | None = Field(
        default=None,
        description=(
            "VDB deck this deck was imported from by its address (Lot 9), null "
            "otherwise. Set at creation, never modified: it allows updating the "
            "deck from VDB. " + VDB_DECK_ID_DESCRIPTION
        ),
    )
    inventory_id: int | None = Field(
        default=None,
        description=(
            "Storage the deck draws its real copies from (Lot 14), null "
            "for a deleted deck. Always \"Non rangé\" in Lot 14; it is "
            "chosen in Lot 15 and is not written yet."
        ),
    )
    created_at: datetime
    updated_at: datetime


class DeckDetailRead(DeckRead):
    """A deck with its composition."""

    cards: list[DeckCardRead] = []


class DeckCreate(WriteModel):
    """Creation of a deck.

    No discriminator: it is drawn by the server, which guarantees its uniqueness
    within the name. A client imposing it would enter a race with another, for no
    gain.
    """

    name: RequiredText = Field(max_length=120)
    created_on: date | None = None
    status: DeckStatus = Field(
        default=DeckStatus.DRAFT,
        deprecated=True,
        description=STATUS_WRITE_DESCRIPTION,
    )
    archetype: DeckArchetype | None = Field(
        default=None, description=ARCHETYPE_DESCRIPTION
    )
    notes: str | None = None
    proxy_allowed: bool = Field(
        default=False,
        description=(
            "Allows playing proxies in this deck, according to the targeted tournament "
            "(some refuse them, others accept them). The number of "
            "proxies is carried by each line (`proxy_quantity`)."
            " Forbidden by default."
        ),
    )
    vdb_deck_id: VdbDeckId | None = Field(
        default=None,
        description=(
            "VDB deck this deck is imported from by its address (Lot 9, P7), to "
            "be taken from `VdbDeckRead.vdb_deck_id`; omitted or null for a deck "
            "created otherwise, or imported from a list. Not modified afterwards "
            "(absent from `DeckUpdate`). " + VDB_DECK_ID_DESCRIPTION
        ),
    )


class DeckUpdate(WriteModel):
    """Partial change of a deck.

    `name`, `proxy_allowed` and `archived` are optional but not nullable;
    `created_on`, `archetype` and `notes` accept `null` to clear the value. `status`
    has been deprecated since v2.3: accepted, without effect, the status being
    computed by the server (Lot 17, P11). The discriminator is not modified: renaming
    a deck does not change its identity (the server only draws another if the new
    pair is already taken).
    """

    name: RequiredText = Field(default=UNSET, max_length=120)
    created_on: date | None = None
    status: DeckStatus = Field(
        default=UNSET, deprecated=True, description=STATUS_WRITE_DESCRIPTION
    )
    archetype: DeckArchetype | None = Field(
        default=None, description=ARCHETYPE_DESCRIPTION
    )
    notes: str | None = None
    proxy_allowed: bool = Field(
        default=UNSET,
        description=(
            "Allows (`true`) or forbids (`false`) proxies in this deck. "
            "Forbidding is refused while a line of the deck plays one."
        ),
    )
    archived: bool = Field(
        default=UNSET,
        description=(
            "Puts the deck away (`true`) or takes it out of the archive (`false`). "
            "Sets or "
            "clears `archived_at`; an archived deck can no longer be modified."
        ),
    )


class DeckLegality(ReadModel):
    """Legality verdict of a deck (CLAUDE.md §5).

    Rules checked: crypt ≥ 12; crypt on at most two adjacent groups ("Any" neutral);
    library between 60 and 90; no banned card; no card not yet legal. The thresholds
    travel in the response so that the front end can show "58 / 60" without
    redefining them on its side; `issues` says, in plain words, each rule broken.

    The verdict is dated (`evaluated_on`): bans and legality dates depend on the day
    one looks.
    """

    deck_id: int
    evaluated_on: date = Field(
        description="Date on which the verdict was given (bans, legality)."
    )
    crypt_count: int
    library_count: int
    crypt_minimum: int
    library_minimum: int
    library_maximum: int
    crypt_groups: list[str] = Field(
        default=[],
        description=(
            "Groups present in the crypt, in the format of the cards (\"G2\"), "
            "without duplicates, sorted by number, \"Any\" excluded."
        ),
    )
    banned_cards: list[CardSummary] = Field(
        default=[],
        description=(
            "Cards of the deck banned on the evaluation date. Whole cards "
            "and not names: \"Theo Bell\" designates nothing without its group."
        ),
    )
    not_yet_legal_cards: list[CardSummary] = Field(
        default=[],
        description=(
            "Cards whose legality date is after the evaluation date: "
            "printed, but not yet playable."
        ),
    )
    is_legal: bool
    issues: list[str] = []
    issue_details: list[ErrorCause] = Field(
        default=[],
        description=(
            "The same reasons as `issues`, in the same order, each with its "
            "`code` and `params` (`contracts/error-codes.json`) and its English "
            "sentence."
        ),
    )


class DeckVersionLegality(DeckLegality):
    """Legality verdict of a played version, on a chosen date (Lot 8, P11).

    Same rules and same fields as `DeckLegality`, evaluated on the frozen list and
    not on the live composition: "was the list played legal on the day of the
    tournament?". A version keeps neither language nor proxy, proxies counting in the
    numbers anyway.
    """

    deck_version_id: int
    number: int = Field(description="Number of the evaluated version (\"v3\").")


class DeckVersionCardRead(ReadModel):
    """A card of a frozen version, with its total quantity (Lot 8, P2).

    Neither language, set nor proxy: two versions are only distinguished by card ×
    quantity, and that is all a tournament list asks. The client reads the rest of
    the card in its catalogue mirror.
    """

    card_id: int
    quantity: int


class DeckVersionRead(ReadModel):
    """A list of a deck as it was played (Lot 8, P1).

    Cut by the server when a game designates the deck and its list differs from the
    last version, or when the game brings a new played list (Lot 20). Its list never
    changes; its number may move up by one, so only `id` designates it durably. A
    deck never played has no version.
    """

    id: int
    deck_id: int
    number: int = Field(
        description="Number of the version within its deck, from 1 (\"v3\")."
    )
    created_at: datetime = Field(
        description="Instant the version was frozen (UTC)."
    )
    crypt_count: int = Field(description="Crypt cards, quantities included.")
    library_count: int = Field(
        description="Library cards, quantities included."
    )
    cards: list[DeckVersionCardRead] = Field(
        default=[],
        description=(
            "The cards of the version, by increasing card identifier; "
            "empty for a deck played without any line."
        ),
    )
