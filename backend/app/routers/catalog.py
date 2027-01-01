"""Read-only catalogue, products and languages.

Paths in French, as in §7 of CLAUDE.md; schema and operation names in technical English.

Reads are public (Lot 6, P5): the catalogue is shared, read-only, and the local mirror
must be able to load it before the first sign-in. Two writes require a session:
depositing a product, which goes into the account's collection, and adding a language,
reserved to the `admin` role because the table is common to all accounts (P4).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from fastapi.responses import FileResponse
from pydantic import Field

from app.models import CardCategory, UserRole
from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    FORBIDDEN_ROLE_OR_ORIGIN,
    MAX_DB_INT,
    NOT_FOUND,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    PathId,
    QueryId,
    require_role,
)
from app.schemas.catalog import (
    BundleContentRead,
    CardRead,
    CardSearchItem,
    CatalogVersionRead,
)
from app.schemas.collection import BundleDeposit, CardCopyRead
from app.schemas.reference import (
    BundleRead,
    CardSetRead,
    LanguageCreate,
    LanguageRead,
)
from app.services import catalog, inventories, promo_images, stock
from app.services.errors import NotFoundError

router = APIRouter(tags=["catalogue"])

CARD_IDS_MAX = 200
"""Limit of the `ids` filter (Lot 13, A1), that of `limit`."""

CardIds = Annotated[
    list[Annotated[int, Field(ge=1, le=MAX_DB_INT)]] | None,
    Query(
        min_length=1,
        max_length=CARD_IDS_MAX,
        description=(
            "Card identifiers (`id`, not `vekn_id`), repeated (`ids=12&ids=40`), from "
            "1 to 200 (Lot 13): returns only those cards, an unknown identifier being "
            "simply absent. Combines with the other filters; `limit` and `offset` "
            "still apply, raise them to the number of identifiers."
        ),
    ),
]


@router.get(
    "/cartes",
    response_model=list[CardSearchItem],
    operation_id="listCards",
    summary="Search the catalogue",
    description=(
        "Cards of the VEKN catalogue, sorted by name. `q` searches the English name "
        "only (substring, ignoring case and accents): neither the translated names "
        "nor the text, which the client's local search compares. Each card carries "
        "its printing sets and that of its latest version (`latest_card_set_id`), and "
        "everything the filters of the Search screen read: sect, title, cost, "
        "requirements, disciplines, types, English text, legality dates, requirement "
        "on the vampire and translated names. The other filters are the client's, on "
        "its local mirror, not parameters of this route. `ids` reads known cards by "
        "their identifier (Lot 13: cards added by the revision of a shared list)."
    ),
)
def list_cards(
    db: DbSession,
    q: str | None = Query(default=None, min_length=1, max_length=80),
    category: CardCategory | None = None,
    clan_id: QueryId = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0, le=MAX_DB_INT),
    ids: CardIds = None,
):
    return catalog.list_cards(
        db,
        q=q,
        category=category,
        clan_id=clan_id,
        ids=ids,
        limit=limit,
        offset=offset,
    )


# Before `/cartes/{card_id}`, which would take “version” for an identifier.
@router.get(
    "/cartes/version",
    response_model=CatalogVersionRead,
    operation_id="getCatalogVersion",
    summary="Version of the catalogue",
    description=(
        "Fingerprint of everything `GET /cartes` returns, written by the catalogue "
        "import. It changes if, and only if, a card, a printing or a field of the list "
        "changes: a device whose copy carries another version downloads the catalogue "
        "again. Null as long as no import has written it (Lot 22)."
    ),
)
def get_catalog_version(db: DbSession):
    return CatalogVersionRead(version=catalog.read_version(db))


@router.get(
    "/cartes/{card_id}",
    response_model=CardRead,
    operation_id="getCard",
    summary="Full sheet of a card",
    responses={**NOT_FOUND},
)
def get_card(card_id: PathId, db: DbSession):
    return catalog.get_card(db, card_id)


@router.get(
    "/cartes/promos/{file_name}",
    response_class=FileResponse,
    operation_id="getPromoImage",
    summary="Image of a promo that krcg does not illustrate",
    description=(
        "JPEG of the card alone. The path comes from the `image_url` of a printing; a "
        "file never changes under the same name."
    ),
    responses={
        200: {"content": {"image/jpeg": {}}, "description": "JPEG image."},
        **NOT_FOUND,
    },
)
def get_promo_image(
    file_name: Annotated[str, Path(pattern=promo_images.FILE_NAME_PATTERN)],
):
    path = promo_images.promo_image_dir() / file_name
    if not path.is_file():
        raise NotFoundError("Image not found.")
    return FileResponse(
        path,
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.get(
    "/extensions",
    response_model=list[CardSetRead],
    operation_id="listCardSets",
    summary="Sets of the catalogue",
    description=(
        "All the sets, oldest first, sets without a date last. `is_placeholder` marks "
        "the import's placeholder set (cards published without a printing)."
    ),
)
def list_card_sets(db: DbSession):
    return catalog.list_card_sets(db)


@router.get(
    "/bundles",
    response_model=list[BundleRead],
    operation_id="listBundles",
    summary="Products (precons, boxes)",
    description=(
        "`q` searches the name of the product (substring, ignoring case and accents)."
    ),
)
def list_bundles(
    db: DbSession,
    card_set_id: QueryId = None,
    q: str | None = Query(default=None, min_length=1, max_length=60),
):
    return catalog.list_bundles(db, card_set_id=card_set_id, q=q)


@router.get(
    "/bundles/{bundle_id}",
    response_model=BundleContentRead,
    operation_id="getBundle",
    summary="Contents of a product",
    responses={**NOT_FOUND},
)
def get_bundle(bundle_id: PathId, db: DbSession):
    return catalog.get_bundle_content(db, bundle_id)


@router.post(
    "/bundles/{bundle_id}/stock",
    response_model=list[CardCopyRead],
    operation_id="depositBundle",
    summary="Deposit a product into the collection",
    description=(
        "Adds the contents of the product to the account's collection, in the given "
        "language, under the product's set and in the `inventory` storage (“Non "
        "rangé” if omitted, Lot 14). The product is shared, the deposit is private. "
        "Quantities add up to what is there. Not idempotent: two calls deposit two "
        "products. 404 for an unknown or another account's storage, 422 for a storage "
        "client reference (`/sync` only). 409 if the product has no known content, or "
        "if the total of an entry would exceed the limit (2147483647): no entry is "
        "then changed."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **NOT_FOUND, **CONFLICT},
)
def deposit_bundle(
    bundle_id: PathId, payload: BundleDeposit, db: DbSession, user: CurrentUser
):
    inventory_id = inventories.resolve_ref(db, user.id, payload.inventory)
    return stock.deposit_bundle(db, user.id, inventory_id, bundle_id, payload)


@router.get(
    "/langues",
    response_model=list[LanguageRead],
    operation_id="listLanguages",
    summary="Langues d'exemplaires",
)
def list_languages(db: DbSession):
    return catalog.list_languages(db)


@router.post(
    "/langues",
    response_model=LanguageRead,
    status_code=201,
    operation_id="createLanguage",
    summary="Add a language",
    description=(
        "Reserved to the `admin` role: the list of languages is common to all "
        "accounts, an added language appears for everyone. 401 without a session, 403 "
        "for a `user` account."
    ),
    dependencies=[Depends(require_role(UserRole.ADMIN))],
    responses={**UNAUTHENTICATED, **FORBIDDEN_ROLE_OR_ORIGIN, **CONFLICT},
)
def create_language(payload: LanguageCreate, db: DbSession):
    return catalog.create_language(db, payload)
