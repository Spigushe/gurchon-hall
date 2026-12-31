"""Reading a VDB deck by its identifier: `GET /vdb/decks/{vdb_deck_id}`.

Lot 9 (`docs/lots/09-import-vdb/plan.md`, P3, A7). The route relays the VDB API
(`https://vdb.im/api/deck/<id>`, undocumented) and returns the list of the deck by VEKN
identifier: it stores nothing, creates no deck and matches no name. The browser matches,
then writes the deck through the `/sync` queue.

With a session like every business route (401 first). Host and path are fixed in the
code and the identifier follows a closed pattern (`VDB_DECK_ID_PATTERN`): the route
cannot reach any other address. An identifier outside the pattern returns 422 without
any call being made.

The reading itself (timeout, bounded size, checked shape, no redirection followed) is in
`app.services.vdb_client`; the route translates its two errors, 404 for a deck VDB does
not know, 502 for everything else. It is rate limited by IP address (`VDB_RATE_LIMIT`,
20 per minute by default): the slowapi check comes after the session and the pattern, so
that a call refused with 401 or 422 does not count. The network reading is a dependency
(`get_vdb_fetcher`) that the tests replace. `request` and `response` only serve slowapi,
which reads one and sets its `X-RateLimit-*` headers on the other.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request, Response

from app.routers.common import (
    BAD_GATEWAY,
    NOT_FOUND,
    TOO_MANY_REQUESTS,
    UNAUTHENTICATED,
    CurrentUser,
)
from app.schemas.vdb import (
    VDB_DECK_ID_DESCRIPTION,
    VDB_DECK_ID_MAX_LENGTH,
    VDB_DECK_ID_PATTERN,
    VdbDeckRead,
)
from app.services.errors import NotFoundError
from app.services.rate_limit import limiter, vdb_rate_limit
from app.services.vdb_client import (
    VdbDeckNotFoundError,
    VdbFetcher,
    default_fetcher,
    read_vdb_deck,
)

router = APIRouter(prefix="/vdb", tags=["vdb"], responses=UNAUTHENTICATED)

VdbDeckIdPath = Annotated[
    str,
    Path(
        pattern=VDB_DECK_ID_PATTERN,
        max_length=VDB_DECK_ID_MAX_LENGTH,
        description=VDB_DECK_ID_DESCRIPTION,
    ),
]

VDB_DECK_NOT_FOUND = "VDB deck not found."


def get_vdb_fetcher() -> VdbFetcher:
    """Network reading of the route: real, or simulated under `VDB_STUB_DIR`. The tests
    replace it through `app.dependency_overrides`.
    """
    return default_fetcher()


VdbFetch = Annotated[VdbFetcher, Depends(get_vdb_fetcher)]


@router.get(
    "/decks/{vdb_deck_id}",
    response_model=VdbDeckRead,
    operation_id="readVdbDeck",
    summary="Read a VDB deck by its identifier",
    description=(
        "Fetches deck `vdb_deck_id` from VDB (`https://vdb.im/api/deck/<id>`, address "
        "fixed by the server) and returns its name, author, description and cards by "
        "VEKN identifier, without saving or matching anything. Online only: offline, "
        "a list exported from VDB is imported in the browser. 404 when VDB does not "
        "know the deck; 502 when VDB is unreachable, times out or returns an "
        "unexpected response; 429 beyond the rate limit; 422 for an identifier "
        "outside the pattern, without any outgoing call."
    ),
    responses={**NOT_FOUND, **TOO_MANY_REQUESTS, **BAD_GATEWAY},
)
@limiter.limit(vdb_rate_limit)
def read_vdb_deck_route(
    request: Request,
    response: Response,
    vdb_deck_id: VdbDeckIdPath,
    user: CurrentUser,
    fetch: VdbFetch,
) -> VdbDeckRead:
    try:
        return read_vdb_deck(vdb_deck_id, fetch=fetch)
    except VdbDeckNotFoundError as error:
        raise NotFoundError(
            VDB_DECK_NOT_FOUND, code="vdb_deck_not_found", vdb_deck_id=vdb_deck_id
        ) from error
