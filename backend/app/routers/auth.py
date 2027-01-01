"""Accounts: sign-up, sign-in, sign-out, current account (Lot 6).

**Step A2** (`docs/lots/06-comptes/plan.md`): the four routes declared at step A1 are
really implemented here.

What the implementation holds to:

* `POST /inscription` creates an active account at once, with the `user` role set by the
  server, and opens the session in the same response (201 + `Set-Cookie`);
* `POST /connexion` returns the same 401 for an unknown address and a wrong password, at
  the same cost (`dummy_verify`, P1);
* `POST /deconnexion` returns 204 even without a valid session: signing out is
  idempotent, and therefore does **not** require a session
  (`dependencies=REQUIRE_SESSION` is missing there on purpose, see the body of the
  route);
* `GET /moi` returns the account of the session, 401 otherwise.

Addresses are compared in their normalised form (`app.schemas.account.normalize_email`),
already applied by the schemas.

`POST /inscription` and `POST /connexion` are rate limited by IP address
(`app.services.rate_limit`, P1): past the threshold, slowapi raises before the body of
the route runs (429 + `Retry-After`, handled by the handler registered in `app.main`).

**Lot 12** (`docs/lots/12-consolidation/plan.md`, A1): five routes under `/moi`, all
with a session and online only: change one's password, list and close one's sessions
(step B1), export one's account (step B2, `app.services.account_export`). Since B1,
sign-in and sign-up record the device (`User-Agent`, A2) on the session they open, and
changing the password is rate limited like them.

**v1.2.2** (`docs/lots/13c-retours-usage/plan.md`, A10): `PATCH /moi` sets the name to
display in reports (`display_name`), with a session, online only.
"""

from fastapi import APIRouter, Request, Response

from app.routers.common import (
    CLEAR_SESSION_COOKIE,
    CONFLICT,
    FORBIDDEN_ORIGIN,
    NOT_FOUND,
    SET_SESSION_COOKIE,
    TOO_MANY_REQUESTS,
    UNAUTHENTICATED,
    CurrentSession,
    CurrentUser,
    DbSession,
    PathId,
    SessionToken,
    clear_session_cookie,
    no_content,
    set_session_cookie,
)
from app.schemas.account import (
    CardLanguageWrite,
    LocaleWrite,
    PasswordChange,
    ScanSharingWrite,
    SessionRead,
    UserLogIn,
    UserRead,
    UserSignUp,
    UserUpdate,
)
from app.schemas.account_export import AccountExport
from app.schemas.errors import ErrorResponse
from app.services import account_export as export_service
from app.services import auth as auth_service
from app.services.errors import UnauthenticatedError
from app.services.rate_limit import (
    limiter,
    login_rate_limit,
    password_change_rate_limit,
    signup_rate_limit,
)

router = APIRouter(tags=["comptes"])

_INVALID_CREDENTIALS = "Invalid credentials."


@router.post(
    "/inscription",
    response_model=UserRead,
    status_code=201,
    operation_id="signUp",
    summary="Create an account",
    description=(
        "Open sign-up, without address verification: the account is active at once, "
        "with the `user` role (no `role` field is accepted, any unknown field returns "
        "422), and the session is opened in the same response. The address is "
        "lowercased. 409 if the address or the username is already taken. Rate "
        "limited by IP address (429)."
    ),
    responses={
        201: {
            "description": "Account created, session opened.",
            "headers": SET_SESSION_COOKIE,
        },
        **CONFLICT,
        **FORBIDDEN_ORIGIN,
        **TOO_MANY_REQUESTS,
    },
)
@limiter.limit(signup_rate_limit)
def sign_up(
    request: Request, response: Response, payload: UserSignUp, db: DbSession
) -> UserRead:
    account = auth_service.create_account(
        db,
        email=payload.email,
        username=payload.username,
        password=payload.password,
        locale=payload.locale,
    )
    session, token = auth_service.create_session(
        db, account, user_agent=request.headers.get("user-agent")
    )
    set_session_cookie(response, token, session.expires_at)
    return account


@router.post(
    "/connexion",
    response_model=UserRead,
    operation_id="logIn",
    summary="Open a session",
    description=(
        "Checks the identifier (email address or username, in `identifier`; `email` "
        "is still accepted) and the password, then sets the session cookie (14 days "
        "without use, 90 days at most) and records the device (`User-Agent`). An "
        "unknown identifier and a wrong password return the same 401, at the same "
        "cost. Rate limited by IP address (429)."
    ),
    responses={
        200: {
            "description": "Session ouverte.",
            "headers": SET_SESSION_COOKIE,
        },
        401: {
            "model": ErrorResponse,
            "description": "Invalid credentials (without saying which).",
        },
        **FORBIDDEN_ORIGIN,
        **TOO_MANY_REQUESTS,
    },
)
@limiter.limit(login_rate_limit)
def log_in(
    request: Request, response: Response, payload: UserLogIn, db: DbSession
) -> UserRead:
    account = auth_service.authenticate(
        db, login=payload.login, password=payload.password
    )
    if account is None:
        raise UnauthenticatedError(_INVALID_CREDENTIALS, code="credentials_invalid")
    session, token = auth_service.create_session(
        db, account, user_agent=request.headers.get("user-agent")
    )
    set_session_cookie(response, token, session.expires_at)
    return account


@router.post(
    "/deconnexion",
    status_code=204,
    response_class=Response,
    operation_id="logOut",
    summary="Close the session",
    description=(
        "Deletes the session of the cookie on the server and clears the cookie. "
        "Returns 204 in every case, even without a cookie or with a session already "
        "expired or revoked: signing out is idempotent."
    ),
    responses={
        204: {
            "description": "Session closed (or already gone).",
            "headers": CLEAR_SESSION_COOKIE,
        },
        **FORBIDDEN_ORIGIN,
    },
    # `SessionToken` uses `Security(session_cookie)`, which declares the route as
    # protected (`security: [{"sessionCookie": []}]`) by default, although it is public
    # and idempotent (204 even without a valid session, `auto_error=False`). FastAPI
    # merges the `openapi_extra` lists by concatenation (`deep_dict_update`, not a
    # replacement): adding only `{}` (no requirement) to the list already generated is
    # enough to make the requirement optional, without duplicating the `sessionCookie`
    # entry.
    openapi_extra={"security": [{}]},
)
def log_out(token: SessionToken, response: Response, db: DbSession) -> Response:
    # No `dependencies=REQUIRE_SESSION` here, on purpose: this route does not require a
    # session (it has no 401 in the contract) since it must return 204 even for a
    # missing, unknown or expired token. `SessionToken` reads the raw cookie, without
    # going through `current_session` which would raise 401.
    if token is not None:
        auth_service.delete_session(db, token)
    clear_session_cookie(response)
    response.status_code = 204
    return response


@router.get(
    "/moi",
    response_model=UserRead,
    operation_id="readCurrentUser",
    summary="Account of the session",
    responses={**UNAUTHENTICATED},
)
def read_current_user(current_user: CurrentUser) -> UserRead:
    return current_user


@router.patch(
    "/moi",
    response_model=UserRead,
    operation_id="updateCurrentUser",
    summary="Change one's account",
    description=(
        "Partial update of the account of the session (v1.2.2): today only the name "
        "to display in reports (`display_name`), trimmed, 64 characters at most, on a "
        "single line (a control character returns 422); `null`, an empty or blank "
        "string clears it, an omitted field does not change. Any other field returns "
        "422: neither the address, nor the username, nor the role can be changed "
        "here. The name goes into the next version cut of a report, never into a "
        "version already frozen. Online only, outside `/sync`."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN},
)
def update_current_user(
    payload: UserUpdate, current_user: CurrentUser, db: DbSession
) -> UserRead:
    return auth_service.update_account(db, current_user, payload)


@router.put(
    "/moi/langue",
    response_model=UserRead,
    operation_id="setAccountLocale",
    summary="Set the interface language",
    description=(
        "Stores the interface language of the session's account (`en`, `fr`, "
        "`es`, `de` or `pt-BR`; anything else is a 422) and returns the account. "
        "The last write wins; sending the current value changes nothing. Offline "
        "equivalent: `account.set_locale`."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN},
)
def set_account_locale(
    payload: LocaleWrite, current_user: CurrentUser, db: DbSession
) -> UserRead:
    return auth_service.set_locale(db, current_user, payload.locale)


@router.put(
    "/moi/langue-cartes",
    response_model=UserRead,
    operation_id="setAccountCardLanguage",
    summary="Set the default card language",
    description=(
        "Stores the card language that the session's account wants proposed first "
        "when entering a card, and returns the account. An unknown code is a 404. "
        "The last write wins; sending the current value changes nothing. Offline "
        "equivalent: `account.set_card_language`."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **NOT_FOUND},
)
def set_account_card_language(
    payload: CardLanguageWrite, current_user: CurrentUser, db: DbSession
) -> UserRead:
    return auth_service.set_card_language(db, current_user, payload.language_code)


@router.put(
    "/moi/partage-scans",
    response_model=UserRead,
    operation_id="setAccountScanSharing",
    summary="Share, or not, the photos of one's scans",
    description=(
        "Stores whether the photos of the scans of the session's account may join the "
        "study set of the card scan, and returns the account. Nothing is shared until "
        "a first answer. Applies to the scans validated from then on. Offline "
        "equivalent: `account.set_scan_sharing`."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN},
)
def set_account_scan_sharing(
    payload: ScanSharingWrite, current_user: CurrentUser, db: DbSession
) -> UserRead:
    return auth_service.set_scan_sharing(db, current_user, payload.enabled)


# ---------------------------------------------------------------------------
# Lot 12 : mot de passe, sessions, export (`docs/lots/12-consolidation/plan.md`)
# ---------------------------------------------------------------------------


_CONTENT_DISPOSITION = {
    "Content-Disposition": {
        "description": (
            "`attachment; filename=\"gurchon-hall-<username>-<YYYY-MM-DD>.json\"`: "
            "the browser saves the file instead of displaying it."
        ),
        "schema": {"type": "string"},
    }
}


@router.post(
    "/moi/mot-de-passe",
    status_code=204,
    response_class=Response,
    operation_id="changePassword",
    summary="Change one's password",
    description=(
        "Checks the current password, sets the new one (same rules as at sign-up) and "
        "closes all the **other** sessions of the account, in one transaction; the "
        "session of the request stays open (P2). A wrong current password returns "
        "**422** “The current password is wrong.”, never 401: the session itself is "
        "valid. Rate limited by IP address (429). Online only, outside `/sync`."
    ),
    responses={
        204: {"description": "Password changed, other sessions closed."},
        **UNAUTHENTICATED,
        **FORBIDDEN_ORIGIN,
        **TOO_MANY_REQUESTS,
    },
)
@limiter.limit(password_change_rate_limit)
def change_password(
    request: Request,
    response: Response,
    payload: PasswordChange,
    session: CurrentSession,
    db: DbSession,
) -> Response:
    auth_service.change_password(
        db,
        session.user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        keep_session_id=session.id,
    )
    return no_content(response)


@router.get(
    "/moi/sessions",
    response_model=list[SessionRead],
    operation_id="listSessions",
    summary="Open sessions of the account",
    description=(
        "Unexpired sessions of the account, the session of the request first "
        "(`current`), then by last use, most recent first. No token and no hash: the "
        "device is recognised by `user_agent`, recorded at sign-in (P1)."
    ),
    responses={**UNAUTHENTICATED},
)
def list_sessions(session: CurrentSession, db: DbSession) -> list[SessionRead]:
    return auth_service.list_sessions(db, session)


@router.delete(
    "/moi/sessions",
    status_code=204,
    response_class=Response,
    operation_id="revokeOtherSessions",
    summary="Close all the other sessions",
    description=(
        "Closes all the sessions of the account except the one of the request. "
        "Idempotent: 204 even if there was no other."
    ),
    responses={
        204: {"description": "Other sessions closed."},
        **UNAUTHENTICATED,
        **FORBIDDEN_ORIGIN,
    },
)
def revoke_other_sessions(
    session: CurrentSession, db: DbSession, response: Response
) -> Response:
    auth_service.revoke_other_sessions(db, session)
    return no_content(response)


@router.delete(
    "/moi/sessions/{session_id}",
    status_code=204,
    response_class=Response,
    operation_id="revokeSession",
    summary="Close a session",
    description=(
        "Closes another session of the account: the device that held it gets 401 on "
        "its next request. 404 for an unknown, expired or another account's session, "
        "with the same message. **409 for the session of the request**: it is closed "
        "by `POST /deconnexion`, the only path that purges the local database of the "
        "account."
    ),
    responses={
        204: {"description": "Session closed."},
        **UNAUTHENTICATED,
        **FORBIDDEN_ORIGIN,
        **NOT_FOUND,
        **CONFLICT,
    },
)
def revoke_session(
    session_id: PathId, session: CurrentSession, db: DbSession, response: Response
) -> Response:
    auth_service.revoke_session(db, session, session_id)
    return no_content(response)


@router.get(
    "/moi/export",
    response_model=AccountExport,
    operation_id="exportAccount",
    summary="Export all one's data",
    description=(
        "All the data of the account in one JSON file readable without the database "
        "(P3): account, collection, archived and deleted decks with their lines and "
        "played versions, players, venues, tournaments and games with their tables. "
        "No hash, no session, no sync journal. Built from the database, online only: "
        "an entry still in the queue is not in it. Served as an attachment."
    ),
    responses={
        200: {
            "description": "Export of the account, as an attachment.",
            "headers": _CONTENT_DISPOSITION,
        },
        **UNAUTHENTICATED,
    },
)
def export_account(
    user: CurrentUser, db: DbSession, response: Response
) -> AccountExport:
    export = export_service.export_account(db, user)
    filename = export_service.export_filename(user.username, export.exported_at)
    # Set on the injected `Response`, which FastAPI merges with the response it builds,
    # like the `Cache-Control` and the renewed cookie of the session dependency.
    response.headers["Content-Disposition"] = f'attachment; filename="{filename}"'
    return export
