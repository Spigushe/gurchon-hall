"""Application FastAPI du suivi VtES.

Lot 0 : squelette + `/health`. Lot 2 : catalogue (`/cartes`, `/bundles`,
`/langues`), collection (`/stock`) et decks (`/decks`). Lot 3 : `/sync`, la
file de synchronisation hors ligne (cf. `app.routers.sync` et
`app.services.sync`). Les parties et les tournois (CLAUDE.md §7) arrivent au
Lot 4.
"""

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
from app.routers.shares import router as shares_router
from app.routers.stock import router as stock_router
from app.routers.sync import router as sync_router
from app.routers.tournaments import router as tournaments_router
from app.routers.tutorials import router as tutorials_router
from app.routers.vdb import router as vdb_router
from app.routers.venues import router as venues_router
from app.services.auth import check_session_settings
from app.services.errors import DomainError, ForbiddenError, TooManyRequestsError
from app.services.rate_limit import limiter

# Origines autorisées par défaut : le serveur de dev Vite (front React) sur
# localhost et 127.0.0.1, port 5173 (`npm run dev`) ou 4173 (`npm run preview`,
# nécessaire pour tester l'installabilité PWA : le service worker ne précache
# pas en mode dev). Configurable via la variable d'environnement
# BACKEND_CORS_ORIGINS (liste séparée par des virgules) — à positionner
# explicitement en production avec l'origine réelle du front. Ne jamais
# utiliser "*" : on veut une liste d'origines fermée, pas un CORS permissif.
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


# Méthodes d'écriture (Lot 6) : vérifiées contre l'en-tête `Origin`, en plus du
# CORS. `SameSite=Lax` (cookie de session, `app.routers.common`) ne protège pas
# d'un sous-domaine voisin, qui est du même site ; le CORS, lui, ne s'applique
# qu'aux requêtes *cross-origin* et ne voit jamais une requête same-site. Ce
# contrôle couvre le cas qui échappe aux deux.
_WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

# Seuil et niveau de compression (lot Chercher, B1). Le niveau 6 est le
# défaut de zlib. Mesuré sur la lecture complète du catalogue (22 pages de
# 200), le niveau 9, défaut de Starlette, gagne 1 % en taille (496 Ko contre
# 501) pour 50 % de temps de compression en plus (docs/lots/07b-chercher/plan.md,
# livraison de B1).
GZIP_MINIMUM_SIZE = 1000
GZIP_LEVEL = 6

# Journaux (Lot 12, A5) : posés au chargement du module, donc après la
# configuration des journaux d'uvicorn, qui ne touche pas au journal `app`.
# Une valeur illisible de `LOG_LEVEL` ou `LOG_FORMAT` fait échouer l'import,
# donc le démarrage, comme une base en retard.
configure_logging()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Refuse de démarrer si la base n'est pas à la révision Alembic du code
    (`app.db.schema_check`) : mieux vaut un arrêt net qu'un 500 par route.
    Refuse aussi des durées de session incohérentes (Lot 12, A10 :
    `SESSION_IDLE_DAYS` au-delà de `SESSION_MAX_DAYS`, ou illisibles)."""
    check_session_settings()
    enforce_schema_revision(db_session.engine)
    yield


app = FastAPI(
    lifespan=lifespan,
    title="Suivi VtES API",
    description=(
        "API du suivi de pratique VtES (collection EN/FR, decks, parties, "
        "tournois). Pilote d'une PWA offline-first destinée à être portée sur "
        "barrins-project."
    ),
    version=__version__,
)

# Compression (lot Chercher, A2) : la lecture complète du catalogue passe de
# 4,3 Mo de JSON à 0,5 Mo transmis. Ajoutée en premier, elle est la
# couche la plus proche des routes : les couches extérieures écrites en
# `BaseHTTPMiddleware` (slowapi, contrôle d'origine) relaient le corps en
# flux, et une compression posée au-dessus d'elles verrait toute réponse comme
# un flux, la compresserait sous le seuil et sans `Content-Length`. Ici, elle
# reçoit la réponse de la route d'un seul bloc. Elle ne retire aucun en-tête :
# `Cache-Control` vient de la route, CORS et `Retry-After` des couches
# extérieures. Sous le seuil, une réponse reste en clair. Aucun corps ne porte
# de secret (§7, le jeton de session ne voyage que dans le cookie), d'où
# l'absence de risque de type BREACH.
app.add_middleware(
    GZipMiddleware, minimum_size=GZIP_MINIMUM_SIZE, compresslevel=GZIP_LEVEL
)

# Limitation de débit (slowapi, Lot 6, P1) : `app.state.limiter` est ce que
# lisent le décorateur `@limiter.limit(...)` (routes de connexion et
# d'inscription, `app.routers.auth`) et le middleware ci-dessous, qui applique
# effectivement la limite avant d'atteindre la route.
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
    """429, dans le format `ErrorResponse` du contrat plutôt que celui, propre à
    slowapi, de `_rate_limit_exceeded_handler`. `_inject_headers` pose
    `Retry-After` (et les en-têtes `X-RateLimit-*`) à partir de l'état déjà
    calculé par le middleware pour cette requête.

    `_inject_headers` est une API privée de slowapi (préfixée `_`), fragile à
    une montée de version : vérifié sur `slowapi` 0.1.10 (`backend/uv.lock`),
    il n'existe aucune API publique équivalente sur `Limiter` (seules
    `_inject_headers` et `_inject_asgi_headers` posent ces en-têtes). Le propre
    gestionnaire par défaut de slowapi,
    `slowapi.extension._rate_limit_exceeded_handler`, fait exactement le même
    appel pour la même raison — ce n'est donc pas un détour, mais le seul
    chemin que la bibliothèque elle-même emprunte. À revérifier si `slowapi`
    est mis à jour au-delà de la plage fixée par `pyproject.toml`."""
    response = _error_response(
        TooManyRequestsError("Too many attempts; try again later.", code="rate_limited")
    )
    limiter_state = request.state.view_rate_limit
    return request.app.state.limiter._inject_headers(response, limiter_state)


@app.middleware("http")
async def enforce_allowed_origin_on_writes(request: Request, call_next):
    """403 si l'en-tête `Origin` d'une écriture ne fait partie d'aucune
    origine autorisée (Lot 6). Absent, l'en-tête n'est pas contrôlé : un
    client non navigateur (script, CLI, `/sync` rejoué par un service) n'en
    envoie pas, et rien ici ne peut le distinguer d'une requête légitime."""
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
    # Retry-After accompagne les 503 de POST /sync (cf. docs/reference/sync.md)
    # et les 429 ci-dessus : sans expose_headers, un navigateur cross-origin ne
    # peut pas le lire. Content-Disposition porte le nom du fichier de
    # `GET /moi/export` (Lot 12), que le client reprend pour le téléchargement.
    expose_headers=["Retry-After", "Content-Disposition"],
)

# Journal des requêtes (Lot 12, A5), ajouté en dernier : c'est la couche la plus
# extérieure (sous la gestion des erreurs de Starlette), qui mesure tout ce que
# les autres répondent, 403, 429 et CORS compris (`app.observability`).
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


@app.exception_handler(DomainError)
async def handle_domain_error(request: Request, error: DomainError) -> JSONResponse:
    """Turns a domain error into a response, in the declared format."""
    return _error_response(error)
