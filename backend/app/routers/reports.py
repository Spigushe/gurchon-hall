"""Tournament reports (Report lot, A1 of `docs/lots/13b-compte-rendu/plan.md`).

Eight operations. Cutting a version and deleting the report go through `PATCH
/tournois/{id}` and `tournament.update` (field `report`), not through this module: these
are offline entries, stored in the queue.

With a session, online only (P7):

* `GET /tournois/{id}/compte-rendu`: settings, link, versions;
* `GET /tournois/{id}/compte-rendu/versions/{number}`: a version and its snapshot;
* `PATCH /tournois/{id}/compte-rendu`: earlier versions visible or not through the link
  (P9);
* `POST` and `DELETE /tournois/{id}/compte-rendu/lien`: create the link, revoke it (P8);
* `GET /moi/comptes-rendus`: the reports of the account (Account screen).

Public, without session or cookie, order 422, 429, 404 like `GET /listes/{token}`:

* `GET /comptes-rendus/{token}`: the latest version;
* `GET /comptes-rendus/{token}/versions/{number}`: an earlier version, if the owner
  allows it. Never a query parameter: no address carries `?v=<n>` (P9).
"""

from typing import Annotated

from fastapi import APIRouter, Path, Request, Response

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
from app.schemas.report import (
    MyTournamentReportRead,
    PublicTournamentReportRead,
    TournamentReportRead,
    TournamentReportSettings,
    TournamentReportVersionRead,
)
from app.schemas.share import SHARE_TOKEN_PATTERN
from app.services import tournament_reports
from app.services.rate_limit import limiter, report_rate_limit

router = APIRouter(tags=["comptes-rendus"])

ReportTokenPath = Annotated[
    str,
    Path(
        pattern=SHARE_TOKEN_PATTERN,
        min_length=SHARE_TOKEN_LENGTH,
        max_length=SHARE_TOKEN_LENGTH,
        description=(
            "Link token, eight characters among letters of both cases, digits and "
            "`_`. Case matters. Public address of the report "
            "(`#/compte-rendu/<token>` on the client side)."
        ),
    ),
]

_PUBLIC_HEADERS = {
    "Cache-Control": {
        "description": (
            "`public, max-age=60`: a revocation takes effect within a minute at most."
        ),
        "schema": {"type": "string"},
    },
    "X-Robots-Tag": {
        "description": "`noindex`: a report is not indexed.",
        "schema": {"type": "string"},
    },
}


@router.get(
    "/tournois/{tournament_id}/compte-rendu",
    response_model=TournamentReportRead,
    operation_id="readTournamentReport",
    summary="Report of a tournament",
    description=(
        "Settings, link and versions (without their snapshots). 404 for an unknown or "
        "another account's tournament, and for a tournament without a report."
    ),
    responses={**UNAUTHENTICATED, **NOT_FOUND},
)
def read_tournament_report(tournament_id: PathId, db: DbSession, user: CurrentUser):
    return tournament_reports.get_report(db, user.id, tournament_id)


@router.get(
    "/tournois/{tournament_id}/compte-rendu/versions/{number}",
    response_model=TournamentReportVersionRead,
    operation_id="readTournamentReportVersion",
    summary="One version of a report",
    description=(
        "Version `number` and its snapshot, frozen by the server. A version never "
        "changes. 404 for a number the report does not have."
    ),
    responses={**UNAUTHENTICATED, **NOT_FOUND},
)
def read_tournament_report_version(
    tournament_id: PathId, number: PathId, db: DbSession, user: CurrentUser
):
    return tournament_reports.get_version(db, user.id, tournament_id, number)


@router.patch(
    "/tournois/{tournament_id}/compte-rendu",
    response_model=TournamentReportRead,
    operation_id="updateTournamentReportSettings",
    summary="Online settings of a report",
    description=(
        "Says whether earlier versions can be read through the public link (P9). "
        "Online only. The inclusion of notes about opponents travels with the update "
        "request (`PATCH /tournois/{id}`, field `report`)."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **NOT_FOUND, **CONFLICT},
)
def update_tournament_report_settings(
    tournament_id: PathId,
    payload: TournamentReportSettings,
    db: DbSession,
    user: CurrentUser,
):
    return tournament_reports.update_settings(db, user.id, tournament_id, payload)


@router.post(
    "/tournois/{tournament_id}/compte-rendu/lien",
    response_model=TournamentReportRead,
    operation_id="shareTournamentReport",
    summary="Create the public link of a report",
    description=(
        "Draws an eight-character token and returns the report with its `token`; "
        "returns the existing link if there is one already. The link always shows the "
        "latest version. 409 as long as no version is cut."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **NOT_FOUND, **CONFLICT},
)
def share_tournament_report(tournament_id: PathId, db: DbSession, user: CurrentUser):
    return tournament_reports.create_link(db, user.id, tournament_id)


@router.delete(
    "/tournois/{tournament_id}/compte-rendu/lien",
    response_model=TournamentReportRead,
    operation_id="revokeTournamentReportLink",
    summary="Revoke the public link of a report",
    description=(
        "The only way to revoke the link (P8): its public reading returns 404, within "
        "a minute (cache). Idempotent. A new share draws a new token."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **NOT_FOUND, **CONFLICT},
)
def revoke_tournament_report_link(
    tournament_id: PathId, db: DbSession, user: CurrentUser
):
    return tournament_reports.revoke_link(db, user.id, tournament_id)


@router.get(
    "/moi/comptes-rendus",
    response_model=list[MyTournamentReportRead],
    operation_id="listMyTournamentReports",
    summary="Reports of the account",
    description=(
        "The reports of the account, from the most recent tournament to the oldest, "
        "with their link and latest version (Account screen, “Shares”)."
    ),
    responses={**UNAUTHENTICATED},
)
def list_my_tournament_reports(db: DbSession, user: CurrentUser):
    return tournament_reports.list_my_reports(db, user.id)


def _public(response: Response, read):
    report = read()
    response.headers["Cache-Control"] = "public, max-age=60"
    response.headers["X-Robots-Tag"] = "noindex"
    return report


_PUBLIC_DESCRIPTION = (
    "**Public**: no session and no cookie. Username of the author, snapshot of the "
    "version (names of opponents and played decks included, notes on opponents only "
    "if the author includes them) and facts of the cards of the played lists. 422 for "
    "a token outside the pattern; 429 beyond the rate limit per IP address; 404 "
    "“Report not found.”, the same for an unknown or purged token{extra}."
)


@router.get(
    "/comptes-rendus/{token}",
    response_model=PublicTournamentReportRead,
    operation_id="readPublicTournamentReport",
    summary="Read a shared report (public)",
    description=_PUBLIC_DESCRIPTION.format(extra=""),
    responses={
        200: {"description": "The latest version.", "headers": _PUBLIC_HEADERS},
        **NOT_FOUND,
        **TOO_MANY_REQUESTS,
    },
)
@limiter.limit(report_rate_limit)
def read_public_tournament_report(
    request: Request, token: ReportTokenPath, db: DbSession, response: Response
):
    return _public(response, lambda: tournament_reports.read_public(db, token))


@router.get(
    "/comptes-rendus/{token}/versions/{number}",
    response_model=PublicTournamentReportRead,
    operation_id="readPublicTournamentReportVersion",
    summary="Read a version of a shared report (public)",
    description=_PUBLIC_DESCRIPTION.format(
        extra=", and for an earlier version when the author does not show them (P9)"
    ),
    responses={
        200: {"description": "The requested version.", "headers": _PUBLIC_HEADERS},
        **NOT_FOUND,
        **TOO_MANY_REQUESTS,
    },
)
@limiter.limit(report_rate_limit)
def read_public_tournament_report_version(
    request: Request,
    token: ReportTokenPath,
    number: PathId,
    db: DbSession,
    response: Response,
):
    return _public(
        response, lambda: tournament_reports.read_public(db, token, number)
    )
