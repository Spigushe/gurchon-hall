"""Elements shared by the routers: session, documented error responses."""

import os
from collections.abc import Callable
from datetime import datetime
from typing import Annotated

from fastapi import Depends, Path, Query, Request, Response, Security
from fastapi.security import APIKeyCookie
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.models.account import AuthSession, UserAccount
from app.models.enums import UserRole
from app.schemas.errors import ErrorResponse
from app.services import auth as auth_service
from app.services.errors import ForbiddenError, UnauthenticatedError

DbSession = Annotated[Session, Depends(get_session)]

# Largest integer SQLite stores without overflow on the driver side (2**31 - 1): beyond
# it, the identifier cannot designate any row, and letting it through would raise an
# OverflowError (500) instead of a readable 422 refusal.
MAX_DB_INT = 2**31 - 1

# Resource identifier in the path, and identifier filter in the query.
PathId = Annotated[int, Path(ge=1, le=MAX_DB_INT)]
QueryId = Annotated[int | None, Query(ge=1, le=MAX_DB_INT)]

# Declared in the contract so that the TS client types the business errors. 422 is not
# listed: FastAPI already documents it (HTTPValidationError), and the service's 422
# refusals have the same shape.
NOT_FOUND = {404: {"model": ErrorResponse, "description": "Resource not found."}}
CONFLICT = {
    409: {
        "model": ErrorResponse,
        "description": "Conflict with the state of the data (duplicate, stock, rule).",
    }
}

# --------------------------------------------------------------------------
# Session (Lot 6, `docs/lots/06-comptes/plan.md`)
# --------------------------------------------------------------------------

SESSION_COOKIE_NAME = "__Host-gurchon_session"
"""Name of the session cookie, the one the contract declares.

The `__Host-` prefix makes the browser require `Secure`, `Path=/` and the absence of
`Domain`: the cookie can neither be set nor read by a neighbouring subdomain. It is only
accepted on a `Secure` cookie; when `SESSION_COOKIE_SECURE` is false (development
fallback on a browser that would refuse a `Secure` cookie on `http://localhost`), the
server must therefore use `INSECURE_SESSION_COOKIE_NAME` instead: a configuration
difference, not a contract one.
"""

INSECURE_SESSION_COOKIE_NAME = "gurchon_session"


def _session_cookie_secure() -> bool:
    """Reads `SESSION_COOKIE_SECURE` (true by default), once when the module loads: the
    cookie name that `APIKeyCookie` declares and the one that `set_session_cookie` /
    `clear_session_cookie` set must agree for the whole process, not change from
    request to request.
    """
    raw = os.getenv("SESSION_COOKIE_SECURE")
    if raw is None:
        return True
    return raw.strip().lower() not in {"0", "false", "no", "off", ""}


SESSION_COOKIE_SECURE = _session_cookie_secure()
ACTIVE_SESSION_COOKIE_NAME = (
    SESSION_COOKIE_NAME if SESSION_COOKIE_SECURE else INSECURE_SESSION_COOKIE_NAME
)

session_cookie = APIKeyCookie(
    name=ACTIVE_SESSION_COOKIE_NAME,
    scheme_name="sessionCookie",
    description=(
        "Session opened by `POST /connexion` or `POST /inscription`: an opaque token "
        "in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie, set by the server. The "
        "browser sends it on its own (`credentials: \"include\"`); JavaScript has no "
        "access to it. Expires after 14 days without use and at the latest 90 days "
        "after signing in; use extends it, at most once a day, and the cookie is then "
        "set again."
    ),
    # The refusal is returned by the project's dependency (401 `ErrorResponse`), never
    # by `APIKeyCookie`, whose code has varied across versions.
    auto_error=False,
)

SessionToken = Annotated[str | None, Security(session_cookie)]
"""Raw token read from the cookie, without resolution: useful to `POST /deconnexion`
(idempotent, 204 even without a valid session) and to `current_session` below. Every
other protected route must go through `current_user` / `current_session`, never
through this type directly.
"""


def _unauthenticated() -> UnauthenticatedError:
    return UnauthenticatedError("Authentication required.", code="session_required")


def current_session(
    token: SessionToken, db: DbSession, request: Request, response: Response
) -> AuthSession:
    """Resolves the session cookie to an `auth_session` row, or raises 401.

    Checked before everything else (`docs/lots/06-comptes/decisions.md`): FastAPI
    resolves dependencies before the body of the route, so a request without a valid
    session never learns whether the targeted resource exists. `auto_error=False` on
    `APIKeyCookie` means that it is here, and nowhere else, that the 401 code is chosen.

    Also sets `Cache-Control: private, no-store` on the response (§ 7): every
    authenticated response carries this header, so that data of one account never stays
    in the browser's HTTP cache for the benefit of another account signed in later on
    the same machine. `response` is the same object as the route's: a dependency can add
    headers to it even before the body of the route runs.

    Finally renews the session at most once a day (Lot 12, A10) and, if it did, sets the
    cookie again with the new remaining duration. This renewal is committed here, before
    the body of the route: it never goes into the exclusive transaction of a `/sync`
    batch, and never makes the request fail (`auth_service.renew_session`). A route that
    returns a 204 must do it through `no_content(response)`, without which FastAPI would
    ignore the headers set here.
    """
    if token is None:
        raise _unauthenticated()
    session = auth_service.resolve_session(db, token)
    if session is None:
        raise _unauthenticated()
    response.headers["Cache-Control"] = "private, no-store"
    # Read by the request log (Lot 12, A5, `app.observability`): the identifier only,
    # never the address nor the name.
    request.state.user_id = session.user_id
    if auth_service.renew_session(db, session):
        set_session_cookie(response, token, session.expires_at)
    return session


def current_user(
    session: Annotated[AuthSession, Depends(current_session)],
) -> UserAccount:
    """Account of the current session.

    FastAPI caches the resolution of a dependency per request: even when called from
    several dependencies (`current_user` here, `require_role` below), `current_session`
    only runs once.
    """
    return session.user


CurrentUser = Annotated[UserAccount, Depends(current_user)]
CurrentSession = Annotated[AuthSession, Depends(current_session)]

REQUIRE_SESSION = [Depends(current_user)]
"""To pass as `dependencies=` of a protected route that only needs the access check
(401), without using the current account. A route that needs the account itself
(scoping, Lot 6 step A3) injects `CurrentUser` directly rather than duplicating the
check.
"""


def require_role(min_role: UserRole) -> Callable[[CurrentUser], UserAccount]:
    """Builds a dependency that requires a role of at least `min_role`.

    Pattern of barrins-project (`apps/barrins_identity/app/dependencies/auth.py`,
    `apps/barrins_api/app/core/roles.py`): compares **levels** (`role.level`), never
    names, so that an intermediate role can be inserted later without touching this
    function. 403 (“Insufficient rights.”) if the role is too low: this refusal is about
    the **route**, never about a resource of another account, which stays a 404
    (`docs/lots/06-comptes/decisions.md`).
    """

    def _check(user: CurrentUser) -> UserAccount:
        if user.role.level < min_role.level:
            raise ForbiddenError("Insufficient rights.", code="role_insufficient")
        return user

    return _check


UNAUTHENTICATED = {
    401: {
        "model": ErrorResponse,
        "description": (
            "Authentication required: no session, or an unknown, expired or revoked "
            "session. Checked before everything else: without a session, nothing is "
            "learnt about whether a resource exists."
        ),
    }
}

FORBIDDEN_ORIGIN = {
    403: {
        "model": ErrorResponse,
        "description": (
            "Write refused: the `Origin` header is not one of the allowed origins. "
            "Concerns no resource; data of another account always returns 404."
        ),
    }
}

FORBIDDEN_ROLE_OR_ORIGIN = {
    403: {
        "model": ErrorResponse,
        "description": (
            "Insufficient rights (the role the route requires), or an `Origin` header "
            "foreign to the allowed origins. Concerns the route, never a resource."
        ),
    }
}

TOO_MANY_REQUESTS = {
    429: {
        "model": ErrorResponse,
        "description": (
            "Too many attempts from this IP address: try again after the delay of the "
            "`Retry-After` header."
        ),
        "headers": {
            "Retry-After": {
                "description": "Delay before a new attempt, in seconds.",
                "required": True,
                "schema": {"type": "integer", "minimum": 0},
            }
        },
    }
}

INSUFFICIENT_STORAGE = {
    507: {
        "model": ErrorResponse,
        "description": (
            "No room left for a photo, for this account or for the whole server. "
            "Nothing was saved; the request can be sent again later."
        ),
    }
}

BAD_GATEWAY = {
    502: {
        "model": ErrorResponse,
        "description": (
            "The third-party service the route relays (VDB, Lot 9) is unreachable, "
            "timed out, or returned an unexpected response. Nothing was saved; the "
            "request can be sent again later."
        ),
    }
}

SET_SESSION_COOKIE = {
    "Set-Cookie": {
        "description": (
            "Session cookie (`__Host-gurchon_session`), `HttpOnly`, `Secure`, "
            "`SameSite=Lax`, `Path=/`, `Max-Age` equal to the remaining duration of "
            "the session. The token only travels there, never in a body."
        ),
        "schema": {"type": "string"},
    }
}

CLEAR_SESSION_COOKIE = {
    "Set-Cookie": {
        "description": "Clears the session cookie (`Max-Age=0`).",
        "schema": {"type": "string"},
    }
}


def set_session_cookie(response: Response, token: str, expires_at: datetime) -> None:
    """Sets the session cookie on `response` (`POST /inscription`, `POST /connexion`,
    and the renewal of `current_session`). `Max-Age` is the duration **remaining**
    until `expires_at`, never a fixed duration: setting the cookie of a renewed
    session again gives it exactly its deadline in the database. The clock is that of
    the sessions (`auth_service.naive_utcnow`).
    """
    max_age = max(
        0, int((expires_at - auth_service.naive_utcnow()).total_seconds())
    )
    response.set_cookie(
        key=ACTIVE_SESSION_COOKIE_NAME,
        value=token,
        max_age=max_age,
        path="/",
        secure=SESSION_COOKIE_SECURE,
        httponly=True,
        samesite="lax",
    )


def no_content(response: Response) -> Response:
    """Returns a route's 204 on the injected `Response`, not on a new one: FastAPI only
    copies the headers set by the dependencies (`Cache-Control`, renewed session
    cookie) onto the response it builds itself, never onto a `Response` returned by
    the route.
    """
    response.status_code = 204
    return response


def clear_session_cookie(response: Response) -> None:
    """Clears the session cookie (`POST /deconnexion`), with the same attributes as
    those set by `set_session_cookie`: a cookie is cleared with the same `Path` /
    `Secure` / `SameSite` as those it was created with.
    """
    response.delete_cookie(
        key=ACTIVE_SESSION_COOKIE_NAME,
        path="/",
        secure=SESSION_COOKIE_SECURE,
        httponly=True,
        samesite="lax",
    )


RETRY_AFTER_SECONDS = 1
"""Delay advised to the client before sending again a request refused because of the
write lock. One second: the lock covers the time of a batch, no more.
"""

# Only `POST /sync` takes the write lock (`app.db.locking`), but the response lives here
# with the others. It is not a business verdict: it is a passing unavailability, nothing
# was applied, and the client replays identically, which its idempotency keys make safe.
WRITE_LOCK_BUSY = {
    503: {
        "model": ErrorResponse,
        "description": (
            "Another write holds the database: nothing was applied. A transient "
            "error, never a refusal: the request is sent again unchanged, after the "
            "delay of the `Retry-After` header."
        ),
        "headers": {
            "Retry-After": {
                "description": (
                    "Delay advised before sending the request again, in seconds."
                ),
                "required": True,
                "schema": {"type": "integer", "minimum": 0},
            }
        },
    }
}
