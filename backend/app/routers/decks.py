"""Decks and composition: `/decks`, `/decks/{id}/cartes`, legality.

Since Lot 6, all the routes require a session and only see the account's decks. A deck
of another account, live or deleted, returns 404 on all routes, `/legalite` included,
with the message of a deck that does not exist.
"""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.models import DeckStatus
from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    NOT_FOUND,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    PathId,
    no_content,
)
from app.schemas.collection import (
    DeckCardCreate,
    DeckCardRead,
    DeckCardReprint,
    DeckCardReprintResult,
    DeckCardUpdate,
    DeckCreate,
    DeckDetailRead,
    DeckLegality,
    DeckListState,
    DeckRead,
    DeckUpdate,
    DeckVersionLegality,
    DeckVersionRead,
)
from app.services import decks

router = APIRouter(
    prefix="/decks",
    tags=["decks"],
    responses=UNAUTHENTICATED,
)


@router.get(
    "",
    response_model=list[DeckRead],
    operation_id="listDecks",
    summary="List the decks",
    description=(
        "`state` chooses the decks listed: `active` (default, the non-archived ones), "
        "`archived` or `all` (archived included). Deleted decks never appear, "
        "whatever `state` is; `status` (draft, active, on the status computed at read "
        "time, Lot 17) and `q` (substring of the name, ignoring case and accents) "
        "filter in addition. Sorted by name then discriminator."
    ),
)
def list_decks(
    db: DbSession,
    user: CurrentUser,
    status: DeckStatus | None = None,
    q: str | None = None,
    state: DeckListState = DeckListState.ACTIVE,
):
    return decks.list_decks(db, user.id, status=status, q=q, state=state)


@router.post(
    "",
    response_model=DeckRead,
    status_code=201,
    operation_id="createDeck",
    summary="Create a deck",
    description=(
        "The server draws a four-digit discriminator (“Malkavien 2022#8561”): two "
        "decks can have the same name, there is never a 409 for a name already taken. "
        "The status is not chosen: it is computed at read time (Lot 17), and "
        "`status`, deprecated, has no effect; a new, empty deck is therefore `draft`. "
        "409 if no free discriminator can be given to the name (space full, or "
        "repeated concurrent writes)."
    ),
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_deck(payload: DeckCreate, db: DbSession, user: CurrentUser):
    return decks.create_deck(db, user.id, payload)


@router.get(
    "/{deck_id}",
    response_model=DeckDetailRead,
    operation_id="getDeck",
    summary="A deck and its composition",
    description=(
        "Also returns deleted decks, read-only: `deleted_at` is then set and `cards` "
        "comes from the decklist frozen at deletion (same shape and same sort as a "
        "live deck: crypt first, then name, then language). An unknown identifier is "
        "a 404."
    ),
    responses={**NOT_FOUND},
)
def get_deck(deck_id: PathId, db: DbSession, user: CurrentUser):
    return decks.get_deck_detail(db, user.id, deck_id)


@router.patch(
    "/{deck_id}",
    response_model=DeckRead,
    operation_id="updateDeck",
    summary="Change a deck",
    description=(
        "`archived: true` archives the deck (`archived_at` set if it is not: "
        "replaying the request keeps the original date); `archived: false` takes it "
        "out of the archive. An archived deck can only be changed to be unarchived: "
        "any other field is refused (409) unless the request contains `archived: "
        "false` (unarchiving then comes before the other changes); `{\"archived\": "
        "true}` alone stays a 200 without effect. `status`, deprecated, is accepted "
        "and has no effect: the status is computed at read time (Lot 17). Renaming "
        "keeps the discriminator, unless the pair (name, discriminator) is already "
        "taken: another one is then drawn. A deleted deck can no longer be changed "
        "(409)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_deck(
    deck_id: PathId, payload: DeckUpdate, db: DbSession, user: CurrentUser
):
    return decks.update_deck(db, user.id, deck_id, payload)


@router.delete(
    "/{deck_id}",
    status_code=204,
    operation_id="deleteDeck",
    summary="Delete an archived deck (soft deletion)",
    description=(
        "Reserved to archived decks (409 otherwise, and 409 if the deck is already "
        "deleted). Soft deletion: the decklist is frozen (copied into the decklist of "
        "the deleted deck) and the live lines disappear, which gives the copies and "
        "proxies back to the stock; the deck and its participations stay in the "
        "database. The deck no longer appears in any list but remains readable "
        "through `GET /decks/{id}`."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_deck(deck_id: PathId, db: DbSession, user: CurrentUser, response: Response):
    decks.delete_deck(db, user.id, deck_id)
    return no_content(response)


@router.get(
    "/{deck_id}/legalite",
    response_model=DeckLegality,
    operation_id="getDeckLegality",
    summary="Legality of the deck",
    description=(
        "Computed on demand, at today's date (UTC, recalled in `evaluated_on`): crypt "
        "and library sizes, adjacent groups, banned cards, cards not yet legal. The "
        "thresholds travel in the response. About the live composition: 409 for a "
        "deleted deck."
    ),
    responses={**NOT_FOUND, **CONFLICT},
)
def get_deck_legality(deck_id: PathId, db: DbSession, user: CurrentUser):
    return decks.get_legality(db, user.id, deck_id)


@router.get(
    "/{deck_id}/versions",
    response_model=list[DeckVersionRead],
    operation_id="listDeckVersions",
    summary="Played versions of a deck",
    description=(
        "The lists the deck had when a game played it (Lot 8), by increasing number, "
        "each with its cards (card × total quantity, by increasing card identifier) "
        "and its crypt and library counts. Empty for a deck never played. Also "
        "readable for a deleted deck."
    ),
    responses={**NOT_FOUND},
)
def list_deck_versions(deck_id: PathId, db: DbSession, user: CurrentUser):
    return decks.list_deck_versions(db, user.id, deck_id)


@router.get(
    "/{deck_id}/versions/{number}/legalite",
    response_model=DeckVersionLegality,
    operation_id="getDeckVersionLegality",
    summary="Legality of a played version at a date",
    description=(
        "The five rules of deck legality, evaluated on the frozen list of version "
        "`number` (Lot 8, P11), at date `on` (usually that of the tournament; the UTC "
        "day if missing). Readable for a deleted deck, like its versions; 404 for a "
        "number the deck does not have."
    ),
    responses={**NOT_FOUND},
)
def get_deck_version_legality(
    deck_id: PathId,
    number: PathId,
    db: DbSession,
    user: CurrentUser,
    on: Annotated[
        date | None,
        Query(description="Evaluation date, `YYYY-MM-DD`; the UTC day by default."),
    ] = None,
):
    return decks.get_version_legality(db, user.id, deck_id, number, on)


@router.post(
    "/{deck_id}/cartes",
    response_model=DeckCardRead,
    status_code=201,
    operation_id="addDeckCard",
    summary="Add a card to the deck",
    description=(
        "The real copies the line consumes (`quantity - proxy_quantity`) must be "
        "available in the collection in the requested language and set; otherwise "
        "409. A line played entirely as proxies consumes none and therefore requires "
        "no collection entry, only a deck that allows proxies. `acquired_quantity` "
        "brings physical copies into the collection with the line, in the same "
        "transaction: the entry is created with that number if it is missing, "
        "incremented otherwise (409 beyond 2³¹ − 1 copies, 404 for an unknown "
        "language, 422 if it exceeds `quantity - proxy_quantity`). Also 409 if the "
        "deck is archived or deleted. 404 if the card was not printed in that set."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def add_deck_card(
    deck_id: PathId, payload: DeckCardCreate, db: DbSession, user: CurrentUser
):
    return decks.add_card(db, user.id, deck_id, payload)


@router.patch(
    "/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}",
    response_model=DeckCardRead,
    operation_id="updateDeckCard",
    summary="Change a line of the deck",
    description=(
        "Refused (409) if the deck is archived or deleted, if the proxy is not "
        "allowed or if the available copies are not enough. `acquired_quantity` adds "
        "physical copies to the collection entry of the line, in the same "
        "transaction; it cannot exceed the real copies the change adds to the line "
        "(422). Replacing `n` proxies with real cards: `{\"proxy_quantity\": p - n, "
        "\"acquired_quantity\": n}`. Replaying this `PATCH` identically returns a "
        "422, never a double count."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_deck_card(
    deck_id: PathId,
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    payload: DeckCardUpdate,
    db: DbSession,
    user: CurrentUser,
):
    return decks.update_card(
        db, user.id, deck_id, card_id, language_code, card_set_id, payload
    )


@router.delete(
    "/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}",
    status_code=204,
    operation_id="removeDeckCard",
    summary="Remove a card from the deck",
    description="An archived or deleted deck cannot be changed (409).",
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def remove_deck_card(
    deck_id: PathId,
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    db: DbSession,
    user: CurrentUser,
    response: Response,
):
    decks.remove_card(db, user.id, deck_id, card_id, language_code, card_set_id)
    return no_content(response)


@router.post(
    "/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression",
    response_model=DeckCardReprintResult,
    operation_id="reprintDeckCard",
    summary="Change the printing of part of a line",
    description=(
        "Lot 18. Moves `proxy_quantity` proxies and `real_quantity` real copies of "
        "the line designated by the path under the new printing of the body (language "
        "× set), in one block: the original line goes down by as much and disappears "
        "if it falls to zero (`source` null), the line of the new printing is created "
        "or merged, owned copies and proxies kept separate. The real copies of the "
        "new printing must be available in the storage the deck draws from; those of "
        "the old one become available there again. 404 if the original line, the new "
        "printing or its language does not exist; 409 if the original line no longer "
        "holds these parts, if the available copies are not enough, if the deck does "
        "not allow proxies or if it is archived or deleted; 422 if the new printing "
        "is the original one or if nothing changes. Nothing is written in case of "
        "refusal. Offline equivalent: `deck_card.reprint` (`POST /sync`)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def reprint_deck_card(
    deck_id: PathId,
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    payload: DeckCardReprint,
    db: DbSession,
    user: CurrentUser,
):
    source, target = decks.reprint_card(
        db, user.id, deck_id, card_id, language_code, card_set_id, payload
    )
    return DeckCardReprintResult(source=source, target=target)
