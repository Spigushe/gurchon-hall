"""FastAPI application of the VtES tracker.

Lot 0: skeleton + `/health`. Lot 2: catalogue (`/cartes`, `/bundles`, `/langues`),
collection (`/stock`) and decks (`/decks`). Lot 3: `/sync`, the offline
synchronisation queue (see `app.routers.sync` and `app.services.sync`). Games and
tournaments (CLAUDE.md §7) come in Lot 4.
"""

import asyncio
import contextlib
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app import __version__
from app.db import session as db_session
from app.db.schema_check import enforce_schema_revision
from app.observability import RequestLogMiddleware, configure_logging
from app.routers.auth import router as auth_router
from app.routers.catalog import router as catalog_router
from app.routers.decks import router as decks_router
from app.routers.games import router as games_router
from app.routers.health import router as health_router
from app.routers.inventories import router as inventories_router
from app.routers.loans import router as loans_router
from app.routers.players import router as players_router
from app.routers.reports import router as reports_router
from app.routers.scans import router as scans_router
from app.routers.scans import study_router
from app.routers.shares import router as shares_router
from app.routers.stock import router as stock_router
from app.routers.sync import router as sync_router
from app.routers.tournaments import router as tournaments_router
from app.routers.tutorials import router as tutorials_router
from app.routers.vdb import router as vdb_router
from app.routers.venues import router as venues_router
from app.services import scans
from app.services.auth import check_session_settings
from app.services.errors import DomainError, ForbiddenError, TooManyRequestsError
from app.services.rate_limit import limiter

# Origins allowed by default: the Vite dev server (React front end) on localhost and
# 127.0.0.1, port 5173 (`npm run dev`) or 4173 (`npm run preview`, needed to test PWA
# installability: the service worker does not precache in dev mode). Configurable
# through the environment variable BACKEND_CORS_ORIGINS (comma-separated list), to be
# set explicitly in production with the real origin of the front end. Never use "*": a
# closed list of origins is wanted, not a permissive CORS.
_DEFAULT_DEV_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def _allowed_origins() -> list[str]:
    raw = os.getenv("BACKEND_CORS_ORIGINS")
    if raw is None:
        return _DEFAULT_DEV_ORIGINS
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


# Write methods (Lot 6): checked against the `Origin` header, on top of CORS.
# `SameSite=Lax` (session cookie, `app.routers.common`) does not protect against a
# neighbouring subdomain, which is same-site; CORS, for its part, only applies to
# *cross-origin* requests and never sees a same-site request. This check covers the case
# that escapes both.
_WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

# Compression threshold and level (Chercher lot, B1). Level 6 is zlib's default.
# Measured on a full read of the catalogue (22 pages of 200), level 9, Starlette's
# default, gains 1% in size (496 KB against 501) for 50% more compression time
# (docs/lots/07b-chercher/plan.md, B1 delivery).
GZIP_MINIMUM_SIZE = 1000
GZIP_LEVEL = 6

# Logs (Lot 12, A5): set when the module loads, hence after uvicorn's logging
# configuration, which does not touch the `app` logger. An unreadable value of
# `LOG_LEVEL` or `LOG_FORMAT` makes the import fail, hence the start-up, like a database
# that is behind.
configure_logging()


SCAN_HOUSEKEEPING_SECONDS = 3600


def _clean_scans() -> None:
    with db_session.SessionLocal() as db:
        scans.housekeeping(db)


async def _clean_scans_every_hour() -> None:
    """Expired scans and orphan photos (Lot 22). A failure is logged and the next round
    tries again: it never stops the API."""
    while True:
        try:
            await asyncio.to_thread(_clean_scans)
        except Exception:
            logging.getLogger("app.scans").exception("scan.housekeeping_failed")
        await asyncio.sleep(SCAN_HOUSEKEEPING_SECONDS)


def _housekeeping_enabled() -> bool:
    """`SCAN_HOUSEKEEPING=false` is reserved for the tests, like
    `SCHEMA_REVISION_CHECK`."""
    return os.getenv("SCAN_HOUSEKEEPING", "true").strip().lower() != "false"


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Refuses to start if the database is not at the Alembic revision of the code
    (`app.db.schema_check`): a clean stop is better than a 500 per route. Also
    refuses inconsistent session durations (Lot 12, A10: `SESSION_IDLE_DAYS` beyond
    `SESSION_MAX_DAYS`, or unreadable). While the API runs, cleans the scans every hour.
    """
    check_session_settings()
    enforce_schema_revision(db_session.engine)
    if not _housekeeping_enabled():
        yield
        return
    cleaning = asyncio.create_task(_clean_scans_every_hour())
    yield
    cleaning.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await cleaning


app = FastAPI(
    lifespan=lifespan,
    title="VtES Tracker API",
    description=(
        "VtES play tracking API (EN/FR collection, decks, games, "
        "tournaments). Pilot of an offline-first PWA meant to be carried over to "
        "barrins-project."
    ),
    version=__version__,
)

# Compression (Chercher lot, A2): the full read of the catalogue goes from 4.3 MB of
# JSON to 0.5 MB transmitted. Added first, it is the layer closest to the routes: the
# outer layers written as `BaseHTTPMiddleware` (slowapi, origin check) relay the body as
# a stream, and a compression placed above them would see every response as a stream,
# would compress it below the threshold and without `Content-Length`. Here it receives
# the route's response in one block. It removes no header: `Cache-Control` comes from
# the route, CORS and `Retry-After` from the outer layers. Below the threshold, a
# response stays uncompressed. No body carries a secret (§7, the session token only
# travels in the cookie), hence no BREACH-type risk.
app.add_middleware(
    GZipMiddleware, minimum_size=GZIP_MINIMUM_SIZE, compresslevel=GZIP_LEVEL
)

# Rate limiting (slowapi, Lot 6, P1): `app.state.limiter` is what the decorator
# `@limiter.limit(...)` (sign-in and sign-up routes, `app.routers.auth`) and the
# middleware below read, the latter actually applying the limit before reaching the
# route.
app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)


def _error_response(error: DomainError) -> JSONResponse:
    """The response of a domain error, in the format of the contract
    (`app.services.errors`, "Response bodies")."""
    return JSONResponse(
        status_code=error.status_code, content=error.body(), headers=error.headers
    )


@app.exception_handler(RateLimitExceeded)
async def handle_rate_limit_exceeded(
    request: Request, error: RateLimitExceeded
) -> JSONResponse:
    """429, in the `ErrorResponse` format of the contract rather than that, specific to
    slowapi, of `_rate_limit_exceeded_handler`. `_inject_headers` sets `Retry-After`
    (and the `X-RateLimit-*` headers) from the state already computed by the
    middleware for this request.

    `_inject_headers` is a private slowapi API (prefixed `_`), fragile across a
    version upgrade: checked on `slowapi` 0.1.10 (`backend/uv.lock`), there is no
    equivalent public API on `Limiter` (only `_inject_headers` and
    `_inject_asgi_headers` set these headers). slowapi's own default handler,
    `slowapi.extension._rate_limit_exceeded_handler`, makes exactly the same call for
    the same reason, so it is not a workaround but the only path the library itself
    takes. To be rechecked if `slowapi` is upgraded beyond the range set by
    `pyproject.toml`.
    """
    response = _error_response(
        TooManyRequestsError("Too many attempts; try again later.", code="rate_limited")
    )
    limiter_state = request.state.view_rate_limit
    return request.app.state.limiter._inject_headers(response, limiter_state)


@app.middleware("http")
async def enforce_allowed_origin_on_writes(request: Request, call_next):
    """403 if the `Origin` header of a write is not one of the allowed origins (Lot 6).
    When absent, the header is not checked: a non-browser client (script, CLI,
    `/sync` replayed by a service) does not send it, and nothing here can tell it
    apart from a legitimate request.
    """
    if request.method in _WRITE_METHODS:
        origin = request.headers.get("origin")
        if origin is not None and origin not in _allowed_origins():
            return _error_response(
                ForbiddenError(
                    "This origin is not allowed to write.", code="origin_not_allowed"
                )
            )
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Retry-After comes with the 503s of POST /sync (see docs/reference/sync.md) and the
    # 429s above: without expose_headers, a cross-origin browser cannot read it.
    # Content-Disposition carries the file name of `GET /moi/export` (Lot 12), which the
    # client reuses for the download.
    expose_headers=["Retry-After", "Content-Disposition"],
)

# Request log (Lot 12, A5), added last: it is the outermost layer (below Starlette's
# error handling), which measures everything the others answer, 403, 429 and CORS
# included (`app.observability`).
app.add_middleware(RequestLogMiddleware)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(catalog_router)
app.include_router(stock_router)
app.include_router(inventories_router)
app.include_router(loans_router)
app.include_router(decks_router)
app.include_router(players_router)
app.include_router(venues_router)
app.include_router(tournaments_router)
app.include_router(games_router)
app.include_router(sync_router)
app.include_router(vdb_router)
app.include_router(shares_router)
app.include_router(reports_router)
app.include_router(tutorials_router)
app.include_router(scans_router)
app.include_router(study_router)


@app.exception_handler(DomainError)
async def handle_domain_error(request: Request, error: DomainError) -> JSONResponse:
    """Turns a domain error into a response, in the declared format."""
    return _error_response(error)
