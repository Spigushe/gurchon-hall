"""Schemas of card loans: `/prets` (Lot 14b, v2.5, A1).

A loan has a direction (`out`: I lend; `in`: someone lends to me), a person of the
address book (`player`, created on the fly by `player.create` in the same queue, D3),
a date, an optional expected return date (D9), notes and lines. A line is a printing
(card × language × set) and its quantity; for an outgoing loan, it carries its source
(D4): a storage (`inventory`) or a deck (`deck`), "Non rangé" if both are omitted, as
everywhere a storage is optional. A borrowing never has a storage: its cards do not
enter the collection (D5). Since step A2 (D19), a borrowing line may designate a deck
(`deck`): the borrowed card takes the place of a proxy of the same printing in it
until its return, which puts the proxy back. Without a deck, it serves none (D13).

Returns (D6) are filed under their line: a date and a quantity per return, one return
per line and per day. They are entered in two ways:

* `POST /prets/{id}/retours` (`loan.return`) adds a return, a **delta**: what is
  returned today, or on the chosen date;
* `PATCH /prets/{id}` (`loan.update`) with `lines` replaces all lines, returns
  included: this is how the date or quantity of an already entered return is
  corrected. Since v2.5.1 (D37), `base_lines` says the state from which `lines` was
  computed: the service only rewrites the lines the client changed, and refuses (409)
  if one of them changed elsewhere since.

**The schema checks the shape, the service the rules** (decision of 2026-10-29,
`app.schemas.play`): through `/sync`, a schema refusal fails the whole batch with
422, whereas a service refusal is the verdict of a single operation. The schema
therefore only refuses what a correct client never sends: two sources on a line, a
storage on a borrowing, two lines with the same printing and source, two returns on
the same day on a line, more returns than the line has copies (like `proxy_quantity`
beyond `quantity` on a deck line). The entered dates (a return or an expected date
before the loan) are service rules, verdict `invalid` (422 online), like the dates of
a tournament; the rest too (`app.services.loans`): free copies, deck line, proxies of
the deck served by a borrowing, "Moi", accounts, D12.

Since Lot 23, a loan can be **prepared** (`LoanDraftWrite`, `/prets/preparations`):
who, which way and when, while its cards are scanned. It has no line, so it is not a
loan yet; the first scan confirmed in it creates the loan (`app.schemas.scan`).
"""

import json
from collections.abc import Iterable
from datetime import date, datetime
from typing import Self

from pydantic import Field, model_validator

from app.models.enums import LoanDirection
from app.schemas.base import MAX_DB_INT, UNSET, ReadModel, RequiredText, WriteModel
from app.schemas.catalog import CardSummary
from app.schemas.collection import CardSetId
from app.schemas.refs import DeckRef, InventoryRef, PlayerRef

DIRECTION_DESCRIPTION = (
    "Direction of the loan: `out`, I lend cards of my collection; `in`, cards "
    "are lent to me. Set at creation, it cannot be modified."
)
SOURCE_INVENTORY_DESCRIPTION = (
    "Outgoing loan only: the storage the cards leave from, by "
    "identifier, or by client reference through `/sync` only (422 online). "
    "Its lent copies are no longer free there until their return. Omitted along with "
    "`deck`: \"Non rangé\". Forbidden on a borrowing (422)."
)
SOURCE_DECK_DESCRIPTION = (
    "Outgoing loan: the deck the cards leave from. They stay counted "
    "in the deck, as owned, for the whole loan (D12), and the deck line "
    "must have enough real owned copies not on loan (409 otherwise). "
    "Exclusive with `inventory`. Borrowing (D19): the deck the cards serve, "
    "optional; they replace as many proxies of the same printing in it "
    "(`proxy_quantity` of the deck line drops by what is not returned), and "
    "the line must have enough of them (409 otherwise), in a deck neither archived nor "
    "deleted (409). Their return puts proxies back."
)


def _ref_key(ref: InventoryRef | DeckRef | None) -> str | None:
    """Comparable key of a designation (Pydantic models cannot be hashed)."""
    return None if ref is None else json.dumps(ref.model_dump(exclude_none=True))


def _refuse_two_sources(inventory: object, deck: object) -> None:
    if inventory is not None and deck is not None:
        raise ValueError(
            "a lent line comes from a storage or from a deck, not both: "
            "give `inventory` or `deck`, or neither for \"Non rangé\"."
        )


def _refuse_duplicate_lines(lines: Iterable[LoanLineWrite | LoanReturnLine]) -> None:
    """A printing and a source appear only once.

    The language is compared in upper case, as the service normalises it; two
    designations of one source (identifier and client reference) are only seen once
    resolved, by the service.
    """
    seen = set()
    for index, line in enumerate(lines):
        key = (
            line.card_id,
            line.language_code.upper(),
            line.card_set_id,
            _ref_key(line.inventory),
            _ref_key(line.deck),
        )
        if key in seen:
            raise ValueError(
                f"line {index}: same card, language, set and source as a "
                "previous line; add the quantities on a single line."
            )
        seen.add(key)


# --------------------------------------------------------------------------
# Writing
# --------------------------------------------------------------------------


class LoanReturnWrite(WriteModel):
    """A return of a line: how many copies, on which day."""

    returned_on: date = Field(
        description=(
            "Day of the return. The interface suggests the current day; it can be "
            "changed when "
            "entering as when editing (D6). Not before the loan (422, "
            "service)."
        )
    )
    quantity: int = Field(ge=1, le=MAX_DB_INT, description="Copies returned.")


class LoanLineWrite(WriteModel):
    """A line of a loan: a printing, its quantity, its source and its returns."""

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    quantity: int = Field(
        ge=1, le=MAX_DB_INT, description="Copies lent on this line."
    )
    inventory: InventoryRef | None = Field(
        default=None, description=SOURCE_INVENTORY_DESCRIPTION
    )
    deck: DeckRef | None = Field(default=None, description=SOURCE_DECK_DESCRIPTION)
    returns: list[LoanReturnWrite] = Field(
        default_factory=list,
        description=(
            "Returns already made, one per day at most; their sum does not exceed "
            "`quantity`. Empty for a line still entirely running."
        ),
    )

    @model_validator(mode="after")
    def _coherent_line(self) -> Self:
        _refuse_two_sources(self.inventory, self.deck)
        days = [returned.returned_on for returned in self.returns]
        if len(days) != len(set(days)):
            raise ValueError(
                "two returns on the same day on a line: add them up."
            )
        returned = sum(returned.quantity for returned in self.returns)
        if returned > self.quantity:
            raise ValueError(
                f"{returned} copy/copies returned on a line of "
                f"{self.quantity}: one cannot return more than was lent."
            )
        return self


class LoanCreate(WriteModel):
    """Creation of a loan, lines included (and returns already made, for a loan entered
    after the fact).

    The server checks, before any write: the person (404; 422 for "Moi"), the dates
    (422 for an expected date or a return before the loan), each printing and its
    language (404), each source (404; 409 for a deleted deck), the free copies of the
    source storage and the real copies not on loan of the source deck line (409), and
    that no already recorded game plays a source deck in a national championship, a
    Grand Prix or a continental championship during the loan (409, D12). For a
    borrowing that serves a deck (D19): deck of the account (404), neither archived
    nor deleted (409), and deck line of the same printing with enough proxies (409).
    No D20 check: it is made when a game is entered.
    """

    direction: LoanDirection = Field(description=DIRECTION_DESCRIPTION)
    player: PlayerRef = Field(
        description=(
            "The person of the address book (D3): by identifier, or by client "
            "reference of a `player.create` of the same queue. Not \"Moi\" (422)."
        )
    )
    lent_on: date = Field(description="Day of the loan.")
    due_on: date | None = Field(
        default=None,
        description=(
            "Expected return day, optional; not before the loan (422, service). "
            "Once passed without everything returned, the loan is overdue (D9)."
        ),
    )
    notes: str | None = None
    lines: list[LoanLineWrite] = Field(
        min_length=1,
        description="The cards of the loan, one line per printing and source.",
    )

    @model_validator(mode="after")
    def _coherent_loan(self) -> Self:
        if self.direction is LoanDirection.IN and any(
            line.inventory is not None for line in self.lines
        ):
            raise ValueError(
                "a borrowing has no storage: its cards do not enter "
                "the collection (only `deck` may designate the deck they "
                "serve)."
            )
        _refuse_duplicate_lines(self.lines)
        return self


class LoanUpdate(WriteModel):
    """Partial change of a loan.

    `player`, `lent_on` and `lines` are optional but not nullable; `due_on` and
    `notes` accept `null` to clear. The direction cannot be modified (unknown field,
    422). `lines`, if provided, is the **complete** wanted list, returns included: it
    replaces the loan's, and is checked as at creation, on the final state and
    without counting what the loan drew before (409 if the free copies no longer
    suffice, D12 included). On a borrowing, a storage is a 422 from the service (the
    direction is not in the body); what it stops holding in a deck becomes proxy
    there again, never refused, and what it adds there must find proxies (409), as at
    creation (D19).

    **D37 (v2.5.1).** `base_lines`, optional and only with `lines`, is the state of
    the lines from which `lines` was computed. The service then merges line by line,
    a line being designated by its printing and source: a line the client did not
    change (same value in `base_lines` and in `lines`) keeps the server's version,
    returns included; a line changed, added or removed by the client takes the value
    of `lines`, provided the server still has that of `base_lines` (or already that
    of `lines`); a line only the server has is kept. Otherwise everything is refused
    (409, `conflict` through `/sync`), and the message names the lines that changed.
    The checks apply to the merged state. Without `base_lines`, `lines` is the
    complete state, last write wins, as in v2.5.0. The other fields of the loan are
    not guarded this way.
    """

    player: PlayerRef = Field(default=UNSET, description=(
        "The person of the address "
        "book."
    ))
    lent_on: date = Field(default=UNSET, description="Day of the loan.")
    due_on: date | None = Field(
        default=None, description="Expected return day; `null` clears it."
    )
    notes: str | None = None
    lines: list[LoanLineWrite] = Field(
        default=UNSET,
        min_length=1,
        description=(
            "All the wanted lines, returns included; omitted, unchanged. With "
            "`base_lines`, merged line by line with the server's state (D37)."
        ),
    )
    base_lines: list[LoanLineWrite] = Field(
        default=UNSET,
        description=(
            "Optional, with `lines` only (422 otherwise): the loan lines "
            "and their returns as the client saw them when it computed "
            "`lines`, in the same shape (D37, v2.5.1). A line is designated by "
            "its printing (normalised language) and its resolved source (client "
            "references accepted through `/sync`, omitted storage meaning \"Non "
            "rangé\" on "
            "an outgoing loan); the order of lines and returns does not matter. "
            "The server merges line by line with the state of the loan at the time of "
            "applying it: a line with the same value in `base_lines` and in "
            "`lines` keeps the server's version; a line changed, added or "
            "removed takes that of `lines`, if the server still has that of "
            "`base_lines` or already that of `lines`; a line only the server has "
            "is kept. Otherwise, nothing is written: 409, or `conflict` through "
            "`/sync`, with the lines that changed. A designation of "
            "`base_lines` that leads to nothing counts as a change. Omitted, "
            "`lines` replaces all lines without this check, as in v2.5.0."
        ),
    )

    @model_validator(mode="after")
    def _distinct_lines(self) -> Self:
        fields = self.model_fields_set
        if "base_lines" in fields and "lines" not in fields:
            raise ValueError(
                "`base_lines` describes the state `lines` was computed from: it is "
                "only given with `lines`."
            )
        if "lines" in fields:
            _refuse_duplicate_lines(self.lines)
        if "base_lines" in fields:
            _refuse_duplicate_lines(self.base_lines)
        return self


class LoanReturnLine(WriteModel):
    """A line of the loan to return, designated by its printing and source, and what is
    returned of it.
    """

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    inventory: InventoryRef | None = Field(
        default=None,
        description=(
            "Source of the line of an outgoing loan, as when it was entered; omitted "
            "along with "
            "`deck`, \"Non rangé\". Omitted for a borrowing, which never has a "
            "storage."
        ),
    )
    deck: DeckRef | None = Field(
        default=None,
        description=(
            "Source deck of the line of an outgoing loan, or deck served by the line "
            "of a borrowing (D19): this is how a card is returned from its deck "
            "line. Returning a borrowed card puts as many proxies back."
        ),
    )
    quantity: int = Field(
        ge=1,
        le=MAX_DB_INT,
        description="Copies returned; at most what is still running (409 otherwise).",
    )

    @model_validator(mode="after")
    def _one_source(self) -> Self:
        _refuse_two_sources(self.inventory, self.deck)
        return self


class LoanReturnCreate(WriteModel):
    """A return, partial or complete, of a loan (D6): a delta.

    Each designated line receives a return on `returned_on`, added to the return of
    the same day if there is one. A line that does not exist returns 404, a quantity
    beyond what is still running 409, a return before the loan 422 (service). No
    other refusal ever: a borrowed card returned from a deck becomes a proxy there
    again (D19), whether the deck is archived or not. The idempotency key of `/sync`
    prevents counting it twice.
    """

    returned_on: date = Field(
        description="Day of the return; the current day by default in the interface."
    )
    lines: list[LoanReturnLine] = Field(min_length=1)

    @model_validator(mode="after")
    def _distinct_lines(self) -> Self:
        _refuse_duplicate_lines(self.lines)
        return self


# --------------------------------------------------------------------------
# Lecture
# --------------------------------------------------------------------------


class LoanReturnRead(ReadModel):
    """A return of a line."""

    returned_on: date
    quantity: int


class LoanLineRead(ReadModel):
    """A line of a loan, with its returns."""

    card_id: int
    language_code: str
    card_set_id: int
    quantity: int = Field(description="Copies lent on this line.")
    inventory_id: int | None = Field(
        default=None,
        description=(
            "Source storage of a line lent from a storage; null for "
            "a line lent from a deck and for a borrowing."
        ),
    )
    deck_id: int | None = Field(
        default=None,
        description=(
            "Source deck of a line lent from a deck (D12). A line whose "
            "deck dropped below its lent copies moves partly to the "
            "storage the deck draws from (D14). On a borrowing, the deck that the "
            "card serves in place of a proxy (D19); what the deck line can "
            "no longer hold moves to a line of the same borrowing without a deck."
        ),
    )
    returned_quantity: int = Field(
        description=(
            "Copies already returned (sum of `returns`); the line runs as long as "
            "some remain."
        )
    )
    returns: list[LoanReturnRead] = Field(
        default=[], description="Returns, by increasing date."
    )
    card: CardSummary | None = None


class LoanRead(ReadModel):
    """A loan, its lines and their returns."""

    id: int
    direction: LoanDirection = Field(description=DIRECTION_DESCRIPTION)
    player_id: int = Field(description=(
        "The person of the address book (`GET "
        "/joueurs`)."
    ))
    lent_on: date
    due_on: date | None = None
    notes: str | None = None
    lines: list[LoanLineRead] = []
    draft_id: str | None = Field(
        default=None,
        description=(
            "The prepared loan it comes from (Lot 23), by which an operation still in "
            "the queue of a device may designate it; null for a loan entered by hand."
        ),
    )
    created_at: datetime
    updated_at: datetime


# --------------------------------------------------------------------------
# Loans being prepared (Lot 23)
# --------------------------------------------------------------------------


class LoanDraftWrite(WriteModel):
    """Who, which way and when, before the first card (D15 of Lot 23).

    The complete state, sent again as a whole when it changes. The dates are checked by
    the service, like those of a loan.
    """

    direction: LoanDirection = Field(
        description=(
            "`out`, I lend; `in`, cards are lent to me. Can still change while the "
            "loan is being prepared."
        )
    )
    player: PlayerRef = Field(
        description=(
            "The person of the address book: by identifier, or by client reference "
            "through `/sync` only (422 online)."
        )
    )
    lent_on: date = Field(description="Day of the loan.")
    due_on: date | None = Field(default=None, description="Expected return day.")
    notes: str | None = None


class LoanDraftRead(ReadModel):
    """A loan being prepared. Its cards are the scans whose target it is."""

    id: str
    direction: LoanDirection
    player_id: int
    lent_on: date
    due_on: date | None = None
    notes: str | None = None
    expires_at: datetime = Field(
        description=(
            "When it is deleted if no card was confirmed: 7 days after its creation, "
            "or when its last waiting scan expires if that is later."
        )
    )
    created_at: datetime
    updated_at: datetime
