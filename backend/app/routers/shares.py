"""Public links to a decklist (Lot 13, `docs/lots/13-partage/plan.md`, A1).

Five operations:

* `GET /decks/{id}/partages`, `POST /decks/{id}/partages`: the links of a deck, with a
  session; 404 for the deck of another account, like every deck route;
* `GET /moi/partages`, `DELETE /moi/partages`: all the links of the account, and the
  three revocations, the only way to revoke (P5). Under `/moi` and not under the deck: a
  deleted deck refuses every write, and its frozen links must remain revocable;
* `GET /listes/{token}`: **public**, without session or cookie: the only route of the
  contract that reads private data without a session, behind an eight-character token
  (P3, A4).

**Steps B1 and B2**: the service is `app.services.shares`. The four routes with a
session go through `CurrentUser` (401 before anything, 404 for the deck or link of
another account). The public route has no session dependency: order of checks 422 (shape
of the token), 429 (limit by IP), 404.
"""

from typing import Annotated

from fastapi import APIRouter, Path, Query, Request, Response
from pydantic import Field

from app.models.share import SHARE_TOKEN_LENGTH
from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    NOT_FOUND,
    TOO_MANY_REQUESTS,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    PathId,
)
from app.schemas.base import MAX_DB_INT
from app.schemas.share import (
    PURGE_MAX_SHARES,
    SHARE_TOKEN_DESCRIPTION,
    SHARE_TOKEN_PATTERN,
    DeckShareCreate,
    DeckShareRead,
    SharedDecklistRead,
    SharePurgeResult,
    SharePurgeScope,
)
from app.services import shares
from app.services.errors import InvalidRequestError
from app.services.rate_limit import limiter, shared_list_rate_limit

router = APIRouter(tags=["partages"])

ShareTokenPath = Annotated[
    str,
    Path(
        pattern=SHARE_TOKEN_PATTERN,
        min_length=SHARE_TOKEN_LENGTH,
        max_length=SHARE_TOKEN_LENGTH,
        description=SHARE_TOKEN_DESCRIPTION,
    ),
]

ShareIds = Annotated[
    list[Annotated[int, Field(ge=1, le=MAX_DB_INT)]] | None,
    Query(
        min_length=1,
        max_length=PURGE_MAX_SHARES,
        description=(
            "Links to revoke, repeated (`share_id=3&share_id=7`), from 1 to 200, with "
            "`scope=selected` only: 422 if it is missing, or if it comes with another "
            "scope."
        ),
    ),
]

_PUBLIC_LIST_HEADERS = {
    "Cache-Control": {
        "description": (
            "`public, max-age=60`: a revocation takes effect within a minute at most "
            "(A4). Never `private`: the response depends on no session."
        ),
        "schema": {"type": "string"},
    },
    "X-Robots-Tag": {
        "description": "`noindex`: a shared list is not indexed.",
        "schema": {"type": "string"},
    },
}


def check_purge_selection(
    scope: SharePurgeScope, share_ids: list[int] | None
) -> list[int]:
    """Cross-check of `scope` and `share_id` (A1), as a 422 in FastAPI's format: a
    selection requires its links, the two other scopes refuse them. Returns the
    selection without duplicates, in the order received.
    """
    if scope is SharePurgeScope.SELECTED:
        if not share_ids:
            raise InvalidRequestError(
                "share_id is required with scope=selected (1 to 200 links).",
                code="share_ids_required",
                loc=("query", "share_id"),
            )
        return list(dict.fromkeys(share_ids))
    if share_ids:
        raise InvalidRequestError(
            f"share_id only goes with scope=selected, not with scope={scope.value}.",
            code="share_ids_not_allowed",
            loc=("query", "share_id"),
            scope=scope.value,
        )
    return []


@router.get(
    "/decks/{deck_id}/partages",
    response_model=list[DeckShareRead],
    operation_id="listDeckShares",
    summary="Public links of a deck",
    description=(
        "The links of the deck, most recent first, each with its token. Readable for "
        "a deleted deck, which only keeps its frozen links (live ones are revoked "
        "with it, P5). Online only, outside the mirror."
    ),
    responses={**UNAUTHENTICATED, **NOT_FOUND},
)
def list_deck_shares(deck_id: PathId, db: DbSession, user: CurrentUser):
    return shares.list_deck_shares(db, user.id, deck_id)


@router.post(
    "/decks/{deck_id}/partages",
    response_model=DeckShareRead,
    status_code=201,
    operation_id="createDeckShare",
    summary="Create a public link to the list of a deck",
    description=(
        "Draws an eight-character token and creates a `live` link (follows the deck) "
        "or a `frozen` one (copies the current list, or the played version "
        "`deck_version_number`, with the name, the archetype and, if `show_notes`, "
        "the notes of the moment). An archived deck can be shared; a deleted deck "
        "cannot (409). 404 for an unknown or another account's deck, and for a "
        "version number the deck does not have; 422 for `deck_version_number` on a "
        "live link. Online only, outside `/sync`: the server freezes the list it "
        "knows (P4)."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **NOT_FOUND, **CONFLICT},
)
def create_deck_share(
    deck_id: PathId, payload: DeckShareCreate, db: DbSession, user: CurrentUser
):
    return shares.create_deck_share(db, user.id, deck_id, payload)


@router.get(
    "/moi/partages",
    response_model=list[DeckShareRead],
    operation_id="listMyShares",
    summary="All the public links of the account",
    description=(
        "All the links of the account, deleted decks included, most recent first, "
        "each with the state of its deck (`deck.archived_at`, `deck.deleted_at`): the "
        "Account screen groups them by deck and sets apart those of deleted decks "
        "(P5)."
    ),
    responses={**UNAUTHENTICATED},
)
def list_my_shares(db: DbSession, user: CurrentUser):
    return shares.list_my_shares(db, user.id)


@router.delete(
    "/moi/partages",
    response_model=SharePurgeResult,
    operation_id="purgeShares",
    summary="Revoke public links",
    description=(
        "The only way to revoke a link (P5); a revoked link returns 404 on public "
        "reading, within a minute (cache). `scope=selected`: the `share_id` links, "
        "deleted decks included, all refused if one is unknown or belongs to another "
        "account (404 “Link N not found.”), nothing then being revoked. "
        "`scope=deleted_decks`: the frozen links of deleted decks. `scope=all`: all "
        "the links of the account. These last two are idempotent (`revoked` at 0 on "
        "the second call). Returns the number of links revoked."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **NOT_FOUND, **CONFLICT},
)
def purge_shares(
    db: DbSession,
    user: CurrentUser,
    scope: Annotated[
        SharePurgeScope,
        Query(
            description=(
                "`selected` (the `share_id` links), `deleted_decks` (the links of "
                "deleted decks) or `all` (all of them)."
            )
        ),
    ],
    share_id: ShareIds = None,
):
    selection = check_purge_selection(scope, share_id)
    return SharePurgeResult(revoked=shares.purge_shares(db, user.id, scope, selection))


@router.get(
    "/listes/{token}",
    response_model=SharedDecklistRead,
    operation_id="readSharedDecklist",
    summary="Read a shared list (public)",
    description=(
        "**Public**: no session and no cookie, and a cookie sent changes nothing. "
        "Name of the deck without discriminator, archetype, username of the owner, "
        "notes if the link shows them, and whole cards with their quantities; never "
        "language, set, proxy or anything from the collection. 422 for a token that "
        "does not match the pattern, before any reading; 429 beyond the rate limit by "
        "IP address; 404 “List not found.”, the same for an unknown or revoked token "
        "or one whose deck was deleted (live link)."
    ),
    responses={
        200: {"description": "The shared list.", "headers": _PUBLIC_LIST_HEADERS},
        **NOT_FOUND,
        **TOO_MANY_REQUESTS,
    },
)
@limiter.limit(shared_list_rate_limit)
def read_shared_decklist(
    request: Request, token: ShareTokenPath, db: DbSession, response: Response
):
    decklist = shares.read_shared_decklist(db, token)
    # No session is read: never `private, no-store` (A4).
    response.headers["Cache-Control"] = "public, max-age=60"
    response.headers["X-Robots-Tag"] = "noindex"
    return decklist
