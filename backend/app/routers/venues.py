"""Play venues: `/lieux` (Lot 7, B1).

With a session and scoped to the account: the venue of another account returns 404, with
the message of an unknown identifier.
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
from app.schemas.reference import VenueCreate, VenueRead, VenueUpdate
from app.services import venues

router = APIRouter(prefix="/lieux", tags=["lieux"], responses=UNAUTHENTICATED)


@router.get(
    "",
    response_model=list[VenueRead],
    operation_id="listVenues",
    summary="List the venues",
    description=(
        "By name, ignoring case and accents; `q` searches for a substring of the name "
        "the same way. `game_count` and `tournament_count` are computed by the server."
    ),
)
def list_venues(
    db: DbSession,
    user: CurrentUser,
    q: str | None = Query(default=None, min_length=1, max_length=120),
):
    return venues.list_venues(db, user.id, q=q)


@router.post(
    "",
    response_model=VenueRead,
    status_code=201,
    operation_id="createVenue",
    summary="Create a venue",
    description=(
        "409 if a venue of the account already has this name, ignoring case and "
        "accents."
    ),
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_venue(payload: VenueCreate, db: DbSession, user: CurrentUser):
    return venues.create_venue(db, user.id, payload)


@router.get(
    "/{venue_id}",
    response_model=VenueRead,
    operation_id="getVenue",
    summary="Read a venue",
    responses={**NOT_FOUND},
)
def get_venue(venue_id: PathId, db: DbSession, user: CurrentUser):
    return venues.get_venue(db, user.id, venue_id)


@router.patch(
    "/{venue_id}",
    response_model=VenueRead,
    operation_id="updateVenue",
    summary="Change a venue",
    description=(
        "Partial update; `city` and `notes` accept `null` to clear. 409 if the new "
        "name, ignoring case and accents, is that of another venue."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_venue(
    venue_id: PathId, payload: VenueUpdate, db: DbSession, user: CurrentUser
):
    return venues.update_venue(db, user.id, venue_id, payload)


@router.delete(
    "/{venue_id}",
    status_code=204,
    operation_id="deleteVenue",
    summary="Delete a venue",
    description="409 as long as a game or a tournament takes place in this venue.",
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_venue(
    venue_id: PathId,
    db: DbSession,
    user: CurrentUser,
    response: Response,
):
    venues.delete_venue(db, user.id, venue_id)
    return no_content(response)
