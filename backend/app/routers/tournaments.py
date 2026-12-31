"""Tournaments: `/tournois` (Lot 7, B2).

With a session and scoped to the account: the tournament or venue of another account
returns 404, with the message of an unknown identifier. A write designates the venue by
its identifier (a `client_ref` returns 422: only `/sync` knows the references of an
object created offline).
"""

from datetime import date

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
from app.schemas.play import (
    TournamentCreate,
    TournamentDetailRead,
    TournamentRead,
    TournamentUpdate,
)
from app.services import tournaments

router = APIRouter(prefix="/tournois", tags=["tournois"], responses=UNAUTHENTICATED)


@router.get(
    "",
    response_model=list[TournamentRead],
    operation_id="listTournaments",
    summary="List the tournaments",
    description=(
        "From the most recent to the oldest (start date), each with my record. `q` "
        "searches for a substring of the name, ignoring case and accents; `from` and "
        "`to` bound the start date, included."
    ),
)
def list_tournaments(
    db: DbSession,
    user: CurrentUser,
    q: str | None = Query(default=None, min_length=1, max_length=120),
    start_from: date | None = Query(default=None, alias="from"),
    start_to: date | None = Query(default=None, alias="to"),
):
    return tournaments.list_tournaments(
        db, user.id, q=q, start_from=start_from, start_to=start_to
    )


@router.post(
    "",
    response_model=TournamentRead,
    status_code=201,
    operation_id="createTournament",
    summary="Create a tournament",
    description=(
        "422 if multi-deck is requested at a level that forbids it (national "
        "championship, Grand Prix, continental championship), if a final deck rule "
        "comes with a single-deck tournament, if the end date precedes the start "
        "date, or if the ranking exceeds the number of players. 404 if the venue is "
        "unknown or belongs to another account."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_tournament(payload: TournamentCreate, db: DbSession, user: CurrentUser):
    return tournaments.create_tournament(db, user.id, payload)


@router.get(
    "/{tournament_id}",
    response_model=TournamentDetailRead,
    operation_id="getTournament",
    summary="Read a tournament",
    description=(
        "The tournament, my record and my games in round order, final last. "
        "`admissible_final_decks` lists the decks my final may play in multi-deck, "
        "according to the announced rule; null when nothing can be checked."
    ),
    responses={**NOT_FOUND},
)
def get_tournament(tournament_id: PathId, db: DbSession, user: CurrentUser):
    return tournaments.get_tournament(db, user.id, tournament_id)


@router.patch(
    "/{tournament_id}",
    response_model=TournamentRead,
    operation_id="updateTournament",
    summary="Change a tournament",
    description=(
        "Partial update; nullable fields sent as `null` are reset. 422 on the merged "
        "state (level against deck policy, final rule, dates, ranking against the "
        "number of players and my final). 409 if switching to single-deck, changing "
        "the final rule or lowering the number of rounds contradicts the games "
        "already recorded, and if the level or dates of a national championship, a "
        "Grand Prix or a continental championship make my line play a deck with a "
        "card lent during the tournament (D12), or if the level moves there while one "
        "of my played decks carries a proxy (D20, VEKN 4.5; not for a tournament "
        "already over, D22)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_tournament(
    tournament_id: PathId, payload: TournamentUpdate, db: DbSession, user: CurrentUser
):
    return tournaments.update_tournament(db, user.id, tournament_id, payload)


@router.delete(
    "/{tournament_id}",
    status_code=204,
    operation_id="deleteTournament",
    summary="Delete a tournament",
    description=(
        "409 as long as the tournament contains games: delete or detach them first."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_tournament(
    tournament_id: PathId,
    db: DbSession,
    user: CurrentUser,
    response: Response,
):
    tournaments.delete_tournament(db, user.id, tournament_id)
    return no_content(response)
