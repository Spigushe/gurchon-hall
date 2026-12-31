"""Storages of the collection: `/inventaires` (Lot 14, A6).

With a session and scoped to the account, on the pattern of `/lieux`: the storage of
another account returns 404, with the message of an unknown identifier. “Non rangé”, the
reserved storage, appears in the list and is read like the others; it is not created
through the API, is not renamed and is not deleted (409).

**Steps B1 and B2**: the five routes are served by `app.services.inventories`. `POST
/stock/transferts` and the optional storage of the collection routes
(`app.routers.stock`, `app.routers.catalog`) are served by `app.services.stock`. `/sync`
(`app.routers.sync`) replays the same services for the four types of Lot 14.
"""

from fastapi import APIRouter

from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    NOT_FOUND,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    PathId,
)
from app.schemas.inventory import (
    InventoryCreate,
    InventoryDeleteResult,
    InventoryRead,
    InventoryUpdate,
)
from app.services import inventories

router = APIRouter(
    prefix="/inventaires", tags=["inventaires"], responses=UNAUTHENTICATED
)


@router.get(
    "",
    response_model=list[InventoryRead],
    operation_id="listInventories",
    summary="List the storages",
    description=(
        "All the storages of the account, “Non rangé” first, then by kind (binder, "
        "box, drawer, other) and by name, ignoring case and accents. `entry_count`, "
        "`copy_count` and `deck_count` are computed by the server."
    ),
)
def list_inventories(db: DbSession, user: CurrentUser):
    return inventories.list_inventories(db, user.id)


@router.post(
    "",
    response_model=InventoryRead,
    status_code=201,
    operation_id="createInventory",
    summary="Create a storage",
    description=(
        "Icon and colour omitted: those of the kind, and `violet`. 409 if a storage "
        "of the account already has this name, ignoring case and accents, “Non rangé” "
        "included. 422 for the reserved kind `unsorted`."
    ),
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_inventory(payload: InventoryCreate, db: DbSession, user: CurrentUser):
    return inventories.create_inventory(db, user.id, payload)


@router.get(
    "/{inventory_id}",
    response_model=InventoryRead,
    operation_id="getInventory",
    summary="Read a storage",
    responses={**NOT_FOUND},
)
def get_inventory(inventory_id: PathId, db: DbSession, user: CurrentUser):
    return inventories.get_inventory(db, user.id, inventory_id)


@router.patch(
    "/{inventory_id}",
    response_model=InventoryRead,
    operation_id="updateInventory",
    summary="Change a storage",
    description=(
        "Partial update; `notes` accepts `null` to clear. 409 if the new name is that "
        "of another storage, ignoring case and accents, and for “Non rangé” as soon "
        "as a field other than `notes` is given."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_inventory(
    inventory_id: PathId, payload: InventoryUpdate, db: DbSession, user: CurrentUser
):
    return inventories.update_inventory(db, user.id, inventory_id, payload)


@router.delete(
    "/{inventory_id}",
    response_model=InventoryDeleteResult,
    operation_id="deleteInventory",
    summary="Delete a storage and pour its contents into “Non rangé”",
    description=(
        "Each entry of the storage joins “Non rangé”, quantities added up under the "
        "same key and notes brought together, then the storage is deleted, in one "
        "transaction. The decks that drew from it move to “Non rangé” (Lot 15; at Lot "
        "14, all already draw from it). Returns what was poured. 409 for “Non rangé”."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_inventory(inventory_id: PathId, db: DbSession, user: CurrentUser):
    return inventories.delete_inventory(db, user.id, inventory_id)
