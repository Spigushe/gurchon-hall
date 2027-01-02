"""Designations of a resource: server identifier, or client reference.

An offline entry creates objects that do not yet have a server `id`: a deck the day
before, then at the club a venue, a tournament, an opponent and the game that brings
them together. The client gives them a reference of its own, a `client_ref`, which
the creation carries and the following writes reuse. The mapping `client_ref` →
identifier is memorised in the sync journal (`app.models.sync.SyncOperation`) and
resolves per account and per kind of resource: a deck reference passed where a
tournament is expected designates nothing (Lot 7, A10).

`DeckRef` was born in Lot 3 in `app.schemas.sync`; it lives here since Lot 7, because
the play schemas (`app.schemas.play`) need it and `app.schemas.sync` imports them in
turn. `app.schemas.sync` re-exports it, and its name in the contract does not change.

A `client_ref` only resolves through `/sync`: an online write that carries one is
refused (422, decision of 2026-10-29), the online client knowing the identifiers and
writing only through the queue when it does not.
"""

from typing import Annotated, Literal, Self

from pydantic import Field, StringConstraints, model_validator

from app.schemas.base import MAX_DB_INT, WriteModel

ClientRef = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)
]
"""Reference a client gives to an object it has just created offline.

A UUID is expected, but the contract does not impose it: what matters is that it be
**unique and never reused**, including between two installations of the application.
A reference already used by an applied creation is refused.
"""

_CLIENT_REF_DESCRIPTION = (
    "Reference given by the client to the resource when creating it "
    "offline. Resolved by the server, in this batch or an earlier one."
)


def _exactly_one(ref: WriteModel, noun: str, *fields: str) -> None:
    given = [name for name in fields if getattr(ref, name) is not None]
    if len(given) != 1:
        choices = " or ".join(f"`{name}`" for name in fields)
        raise ValueError(
            f"designate {noun} by {choices}, exactly one of them "
            f"(received: {', '.join(given) or 'none'})."
        )


class DeckRef(WriteModel):
    """Designation of a deck: its server identifier, or its client reference.

    Exactly one of the two. `deck_id` for a deck the client has already seen come
    back from the server; `client_ref` for a deck created offline, whose identifier
    does not yet exist when the queue is built.
    """

    deck_id: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    client_ref: ClientRef | None = Field(
        default=None,
        description=(
            "Reference given by the client to the deck when creating it "
            "offline (`deck.create`). Resolved by the server, in this batch or "
            "an earlier one."
        ),
    )

    @model_validator(mode="after")
    def _exactly_one_designation(self) -> Self:
        if (self.deck_id is None) == (self.client_ref is None):
            raise ValueError(
                "designate the deck by `deck_id` (server identifier) or by "
                "`client_ref` (offline creation reference), but not "
                "both nor neither."
            )
        return self


class PlayerRef(WriteModel):
    """Designation of a player: server identifier or client reference."""

    player_id: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    client_ref: ClientRef | None = Field(
        default=None, description=_CLIENT_REF_DESCRIPTION
    )

    @model_validator(mode="after")
    def _exactly_one_designation(self) -> Self:
        _exactly_one(self, "the player", "player_id", "client_ref")
        return self


class ParticipantRef(WriteModel):
    """The player of a table line: me, or a designated player.

    `{"me": true}` designates the account's "Moi", which the server resolves: the
    client does not need its identifier to enter its first game, offline included. An
    opponent is designated by `player_id`, or by `client_ref` if created offline
    (`player.create`). Exactly one of the three.
    """

    me: Literal[True] | None = Field(
        default=None,
        description="True to designate the account's \"Moi\"; omit otherwise.",
    )
    player_id: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    client_ref: ClientRef | None = Field(
        default=None, description=_CLIENT_REF_DESCRIPTION
    )

    @model_validator(mode="after")
    def _exactly_one_designation(self) -> Self:
        _exactly_one(self, "the player", "me", "player_id", "client_ref")
        return self


class VenueRef(WriteModel):
    """Designation of a venue: server identifier or client reference."""

    venue_id: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    client_ref: ClientRef | None = Field(
        default=None, description=_CLIENT_REF_DESCRIPTION
    )

    @model_validator(mode="after")
    def _exactly_one_designation(self) -> Self:
        _exactly_one(self, "the venue", "venue_id", "client_ref")
        return self


class TournamentRef(WriteModel):
    """Designation of a tournament: server identifier or client reference."""

    tournament_id: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    client_ref: ClientRef | None = Field(
        default=None, description=_CLIENT_REF_DESCRIPTION
    )

    @model_validator(mode="after")
    def _exactly_one_designation(self) -> Self:
        _exactly_one(self, "the tournament", "tournament_id", "client_ref")
        return self


class GameRef(WriteModel):
    """Designation of a game: server identifier or client reference."""

    game_id: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    client_ref: ClientRef | None = Field(
        default=None, description=_CLIENT_REF_DESCRIPTION
    )

    @model_validator(mode="after")
    def _exactly_one_designation(self) -> Self:
        _exactly_one(self, "the game", "game_id", "client_ref")
        return self


class InventoryRef(WriteModel):
    """Designation of a storage: server identifier or client reference (Lot 14, A6 and
    A7).

    Optional wherever it appears (`CardCopyCreate.inventory`,
    `BundleDeposit.inventory`, `StockDeleteOperation.inventory`): omitted, it means
    "Non rangé", the reserved storage of the account, where the whole collection was
    before Lot 14. This is what keeps an operation entered before the lot replayable
    as is. The client reference designates a storage created offline
    (`inventory.create`); an online route refuses it (422), like the other
    references.
    """

    inventory_id: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    client_ref: ClientRef | None = Field(
        default=None, description=_CLIENT_REF_DESCRIPTION
    )

    @model_validator(mode="after")
    def _exactly_one_designation(self) -> Self:
        _exactly_one(self, "the storage", "inventory_id", "client_ref")
        return self


class LoanRef(WriteModel):
    """Designation of a loan: server identifier or client reference (Lot 14b, A1).

    The client reference designates a loan entered offline (`loan.create`), which the
    following operations of the queue change, return or delete even before the server
    has seen it (D7). An online route refuses it (422), like the other references.
    """

    loan_id: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    client_ref: ClientRef | None = Field(
        default=None,
        description=(
            _CLIENT_REF_DESCRIPTION + " For a loan prepared by scanning (Lot 23), the "
            "identifier of the prepared loan: it still designates the loan it became."
        ),
    )

    @model_validator(mode="after")
    def _exactly_one_designation(self) -> Self:
        _exactly_one(self, "the loan", "loan_id", "client_ref")
        return self
