"""Players: `/joueurs` (Lot 7, B1).

With a session and scoped to the account: the player of another account returns 404,
with the message of an unknown identifier. “Moi” is created by the server (A1): no route
creates or deletes it, `is_me` is never accepted.
"""

from fastapi import APIRouter, Query, Response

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
from app.schemas.play import PlayerCreate, PlayerRead, PlayerUpdate
from app.services import players

router = APIRouter(prefix="/joueurs", tags=["joueurs"], responses=UNAUTHENTICATED)


@router.get(
    "",
    response_model=list[PlayerRead],
    operation_id="listPlayers",
    summary="List the players",
    description=(
        "“Moi” first, then the opponents by name (ignoring case and accents). `q` "
        "searches for a substring of the name, the same way. `game_count` counts the "
        "tables where the player appears."
    ),
)
def list_players(
    db: DbSession,
    user: CurrentUser,
    q: str | None = Query(default=None, min_length=1, max_length=80),
):
    return players.list_players(db, user.id, q=q)


@router.post(
    "",
    response_model=PlayerRead,
    status_code=201,
    operation_id="createPlayer",
    summary="Create an opponent",
    description=(
        "409 if a player of the account already has this name, ignoring case and "
        "accents (“Marc” and “marc” are the same player), or if it is that of “Moi”. "
        "“Moi” cannot be created: it already exists."
    ),
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_player(payload: PlayerCreate, db: DbSession, user: CurrentUser):
    return players.create_player(db, user.id, payload)


@router.get(
    "/{player_id}",
    response_model=PlayerRead,
    operation_id="getPlayer",
    summary="Read a player",
    responses={**NOT_FOUND},
)
def get_player(player_id: PathId, db: DbSession, user: CurrentUser):
    return players.get_player(db, user.id, player_id)


@router.patch(
    "/{player_id}",
    response_model=PlayerRead,
    operation_id="updatePlayer",
    summary="Rename a player",
    description=(
        "“Moi” can be renamed too. 409 if the new name, ignoring case and accents, is "
        "that of another player of the account."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_player(
    player_id: PathId, payload: PlayerUpdate, db: DbSession, user: CurrentUser
):
    return players.update_player(db, user.id, player_id, payload)


@router.delete(
    "/{player_id}",
    status_code=204,
    operation_id="deletePlayer",
    summary="Delete an opponent",
    description=(
        "409 for “Moi” (never deleted), for a player who still appears at a table "
        "(remove them from those games first) and, since Lot 14b, for a player who "
        "has a loan (`loan_count`)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_player(
    player_id: PathId,
    db: DbSession,
    user: CurrentUser,
    response: Response,
):
    players.delete_player(db, user.id, player_id)
    return no_content(response)
