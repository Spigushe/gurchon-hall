"""Owned collection: `/stock`, one entry per storage, card, language and set.

Since Lot 6, all the routes require a session and only see the account's collection: a
same key (card, language, set) exists independently in each account, and the account
comes from the session, never from the path.

Since Lot 14 (A6), an entry also belongs to a storage. The paths do not change: the
storage is an **optional** query parameter (`inventory_id`), “Non rangé” if omitted, so
that a call from before the lot still targets the place where the whole collection was.
`GET /stock` returns all the storages, each line carrying its own, and is filtered by
`inventory_id`.
"""

from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.models import CardCategory
from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    MAX_DB_INT,
    NOT_FOUND,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    PathId,
    QueryId,
    no_content,
)
from app.schemas.collection import (
    CardCopyCreate,
    CardCopyRead,
    CardCopyUpdate,
    StockTransfer,
    StockTransferResult,
)
from app.services import inventories, refs, stock

router = APIRouter(
    prefix="/stock",
    tags=["stock"],
    responses=UNAUTHENTICATED,
)

EntryInventory = Annotated[
    int | None,
    Query(
        ge=1,
        le=MAX_DB_INT,
        description=(
            "Storage of the entry (Lot 14, `GET /inventaires`). Omitted: “Non rangé”, "
            "where the whole collection was before the lot. 404 for an unknown or "
            "another account's storage."
        ),
    ),
]


@router.get(
    "",
    response_model=list[CardCopyRead],
    operation_id="listStock",
    summary="List the collection",
    description=(
        "The entries of all the storages, each with its `inventory_id` (a same card × "
        "language × set has one entry per storage that holds it); `inventory_id` "
        "restricts to one storage. `q` searches the English name of the card "
        "(substring, ignoring case and accents)."
    ),
)
def list_stock(
    db: DbSession,
    user: CurrentUser,
    language_code: str | None = None,
    card_set_id: QueryId = None,
    category: CardCategory | None = None,
    q: str | None = Query(default=None, min_length=1, max_length=80),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0, le=MAX_DB_INT),
    inventory_id: Annotated[
        int | None,
        Query(
            ge=1,
            le=MAX_DB_INT,
            description=(
                "Restricts the list to one storage (Lot 14); omitted, all storages. "
                "404 for an unknown or another account's storage."
            ),
        ),
    ] = None,
):
    return stock.list_stock(
        db,
        user.id,
        inventory_id=inventory_id,
        language_code=language_code,
        card_set_id=card_set_id,
        category=category,
        q=q,
        limit=limit,
        offset=offset,
    )


@router.post(
    "",
    response_model=CardCopyRead,
    status_code=201,
    operation_id="createStockEntry",
    summary="Declare a card in a language, a set and a storage",
    description=(
        "Storage omitted: “Non rangé”. 404 if the card, the language, the set or the "
        "storage is unknown, or if the card was not printed in that set. 409 if the "
        "entry already exists in this storage. 422 for a storage client reference "
        "(`/sync` only)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_stock_entry(payload: CardCopyCreate, db: DbSession, user: CurrentUser):
    inventory_id = inventories.resolve_ref(db, user.id, payload.inventory)
    return stock.create_copy(db, user.id, inventory_id, payload)


@router.post(
    "/transferts",
    response_model=StockTransferResult,
    operation_id="transferStock",
    summary="Transfer copies from one storage to another",
    description=(
        "A delta (A5): `quantity` copies leave the source and arrive in the "
        "destination, the entry being created if needed; an emptied source is "
        "deleted, its note brought over to the destination. 404 for an unknown "
        "storage or source entry, 409 if the quantity exceeds what is available at "
        "the source (copies played in a deck are not transferred), 422 if source and "
        "destination are the same storage or for a client reference (`/sync` only, "
        "`stock.transfer`)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def transfer_stock(payload: StockTransfer, db: DbSession, user: CurrentUser):
    # Both designations first (422 for a client reference); the service then checks that
    # the storages belong to the account (404).
    source_id = refs.inventory_id_of(
        db, user.id, payload.source, loc=("body", "source")
    )
    destination_id = refs.inventory_id_of(
        db, user.id, payload.destination, loc=("body", "destination")
    )
    source, destination = stock.transfer(
        db,
        user.id,
        source_id,
        destination_id,
        payload.card_id,
        payload.language_code,
        payload.card_set_id,
        payload.quantity,
    )
    return StockTransferResult(source=source, destination=destination)


@router.get(
    "/{card_id}/{language_code}/{card_set_id}",
    response_model=CardCopyRead,
    operation_id="getStockEntry",
    summary="Read a collection entry",
    responses={**NOT_FOUND},
)
def get_stock_entry(
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    db: DbSession,
    user: CurrentUser,
    inventory_id: EntryInventory = None,
):
    inventory_id = inventories.resolve_read_id(db, user.id, inventory_id)
    return stock.get_copy(
        db, user.id, inventory_id, card_id, language_code, card_set_id
    )


@router.patch(
    "/{card_id}/{language_code}/{card_set_id}",
    response_model=CardCopyRead,
    operation_id="updateStockEntry",
    summary="Change a collection entry",
    description=(
        "409 if `quantity_owned` goes below what the decks drawing from this storage "
        "play of it."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_stock_entry(
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    payload: CardCopyUpdate,
    db: DbSession,
    user: CurrentUser,
    inventory_id: EntryInventory = None,
):
    inventory_id = inventories.resolve_read_id(db, user.id, inventory_id)
    return stock.update_copy(
        db, user.id, inventory_id, card_id, language_code, card_set_id, payload
    )


@router.delete(
    "/{card_id}/{language_code}/{card_set_id}",
    status_code=204,
    operation_id="deleteStockEntry",
    summary="Remove a collection entry",
    description=(
        "Refused (409) as long as a live deck drawing from this storage consumes real "
        "copies of the entry. A deck line played entirely as proxies consumes none: "
        "it does not hold the entry back."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_stock_entry(
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    db: DbSession,
    user: CurrentUser,
    response: Response,
    inventory_id: EntryInventory = None,
):
    inventory_id = inventories.resolve_read_id(db, user.id, inventory_id)
    stock.delete_copy(db, user.id, inventory_id, card_id, language_code, card_set_id)
    return no_content(response)
