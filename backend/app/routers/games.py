"""Games: `/parties` and `/parties/{id}/participations` (Lot 7, B2).

With a session and scoped to the account: the game, tournament, venue, player or deck of
another account returns 404, with the message of an unknown identifier. A write
designates by identifier (a `client_ref` returns 422: only `/sync` knows the references
of an object created offline), and `{"me": true}` designates “Moi”.
"""

from datetime import datetime

from fastapi import APIRouter, Query, Response

from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    NOT_FOUND,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    PathId,
    QueryId,
    no_content,
)
from app.schemas.play import (
    GameCreate,
    GameDetailRead,
    GameRead,
    GameTableReplace,
    GameUpdate,
)
from app.services import games

router = APIRouter(prefix="/parties", tags=["parties"], responses=UNAUTHENTICATED)

_WRITE_RULES = (
    "422: round or final inconsistent with the tournament, table that does not hold "
    "together (exactly my line, distinct players and seats), VP off the table or by "
    "quarters, Game Win contradicted by my VP, VP or GW on an opponent's line. "
    "409: round or final already recorded, deleted deck, or write that contradicts "
    "the tournament (single-deck, final deck, ranking), or that would play in a "
    "national championship, a Grand Prix or a continental championship a deck of my "
    "line of which a card is lent during the tournament (D12) or that plays a proxy "
    "(D20, VEKN 4.5; checked when the game enters the tournament or the deck of my "
    "line changes, and not for a tournament already over, whose last day is before "
    "the server's UTC day: D22). "
    "404: a designated resource is unknown or belongs to another account."
)


@router.get(
    "",
    response_model=list[GameRead],
    operation_id="listGames",
    summary="List the games",
    description=(
        "Most recent first. `casual` true: casual games; false: tournament games. "
        "`deck_id` only looks at my deck, not a lent deck. `from` and `to` are "
        "instants with a time zone, bounds included. Each game carries my line in "
        "summary and the name of its tournament."
    ),
)
def list_games(
    db: DbSession,
    user: CurrentUser,
    tournament_id: QueryId = None,
    casual: bool | None = None,
    deck_id: QueryId = None,
    venue_id: QueryId = None,
    played_from: datetime | None = Query(default=None, alias="from"),
    played_to: datetime | None = Query(default=None, alias="to"),
):
    return games.list_games(
        db,
        user.id,
        tournament_id=tournament_id,
        casual=casual,
        deck_id=deck_id,
        venue_id=venue_id,
        played_from=played_from,
        played_to=played_to,
    )


@router.post(
    "",
    response_model=GameDetailRead,
    status_code=201,
    operation_id="createGame",
    summary="Create a game, table included",
    description=(
        "A game is entered in one go: its whole table included, with exactly my "
        "line. Left empty, my Game Win is set by the server when it is certain. "
        + _WRITE_RULES
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_game(payload: GameCreate, db: DbSession, user: CurrentUser):
    return games.create_game(db, user.id, payload)


@router.get(
    "/{game_id}",
    response_model=GameDetailRead,
    operation_id="getGame",
    summary="Read a game and its table",
    description="The table is sorted by seat, lines without a seat last.",
    responses={**NOT_FOUND},
)
def get_game(game_id: PathId, db: DbSession, user: CurrentUser):
    return games.get_game(db, user.id, game_id)


@router.patch(
    "/{game_id}",
    response_model=GameDetailRead,
    operation_id="updateGame",
    summary="Change a game, table excluded",
    description=(
        "Partial update; `venue`, `tournament`, `round_number` and `notes` sent as "
        "`null` are reset. The rules are checked on the merged state: changing "
        "`player_count` rechecks the existing table. The table is corrected with "
        "`PUT /parties/{id}/participations`. " + _WRITE_RULES
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_game(game_id: PathId, payload: GameUpdate, db: DbSession, user: CurrentUser):
    return games.update_game(db, user.id, game_id, payload)


@router.put(
    "/{game_id}/participations",
    response_model=GameDetailRead,
    operation_id="replaceGameParticipations",
    summary="Replace the table of a game",
    description=(
        "The table is replaced in one block, never line by line: exactly my line, "
        "opponents optional. " + _WRITE_RULES
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def replace_game_participations(
    game_id: PathId, payload: GameTableReplace, db: DbSession, user: CurrentUser
):
    return games.replace_table(db, user.id, game_id, payload.participations)


@router.delete(
    "/{game_id}",
    status_code=204,
    operation_id="deleteGame",
    summary="Delete a game",
    description=(
        "Physical deletion, table included. 409 if removing a preliminary makes the "
        "deck of the final illegal."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_game(game_id: PathId, db: DbSession, user: CurrentUser, response: Response):
    games.delete_game(db, user.id, game_id)
    return no_content(response)
