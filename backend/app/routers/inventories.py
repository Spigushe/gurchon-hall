"""Rangements de la collection : `/inventaires` (Lot 14, A6).

Sous session et scopé au compte, sur le patron de `/lieux` : le rangement d'un
autre compte rend 404, avec le message d'un identifiant inconnu. « Non rangé »,
le rangement réservé, figure dans la liste et se lit comme les autres ; il ne
se crée pas par l'API, ne se renomme pas et ne se supprime pas (409).

**Étape B1** : les cinq routes sont servies par `app.services.inventories`.
`POST /stock/transferts` et le rangement facultatif des routes de collection
(`app.routers.stock`, `app.routers.catalog`) le sont par `app.services.stock`.
Seul `/sync` (`app.routers.sync`) rend encore 501 pour tout ce qui touche aux
rangements, jusqu'à l'étape B2.
"""

from fastapi import APIRouter, HTTPException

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


def not_yet_delivered(step: str) -> HTTPException:
    """Garde provisoire du Lot 14 : `/sync` ne sait pas encore les rangements,
    son traitement vient à l'étape `step` (B2). À retirer avec elle."""
    return HTTPException(
        status_code=501,
        detail=f"Rangements pas encore livrés (Lot 14, étape {step}).",
    )


@router.get(
    "",
    response_model=list[InventoryRead],
    operation_id="listInventories",
    summary="Liste les rangements",
    description=(
        "Tous les rangements du compte, « Non rangé » en tête, puis par genre "
        "(classeur, boîte, tiroir, autre) et par nom, casse et accents ignorés. "
        "`entry_count`, `copy_count` et `deck_count` sont calculés par le "
        "serveur."
    ),
)
def list_inventories(db: DbSession, user: CurrentUser):
    return inventories.list_inventories(db, user.id)


@router.post(
    "",
    response_model=InventoryRead,
    status_code=201,
    operation_id="createInventory",
    summary="Crée un rangement",
    description=(
        "Pictogramme et couleur omis : ceux du genre, et `violet`. 409 si un "
        "rangement du compte porte déjà ce nom, casse et accents ignorés, "
        "« Non rangé » compris. 422 pour le genre réservé `unsorted`."
    ),
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_inventory(payload: InventoryCreate, db: DbSession, user: CurrentUser):
    return inventories.create_inventory(db, user.id, payload)


@router.get(
    "/{inventory_id}",
    response_model=InventoryRead,
    operation_id="getInventory",
    summary="Lit un rangement",
    responses={**NOT_FOUND},
)
def get_inventory(inventory_id: PathId, db: DbSession, user: CurrentUser):
    return inventories.get_inventory(db, user.id, inventory_id)


@router.patch(
    "/{inventory_id}",
    response_model=InventoryRead,
    operation_id="updateInventory",
    summary="Modifie un rangement",
    description=(
        "Modification partielle ; `notes` accepte `null` pour effacer. 409 si le "
        "nouveau nom est celui d'un autre rangement, casse et accents ignorés, "
        "et pour « Non rangé » dès qu'un autre champ que `notes` est fourni."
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
    summary="Supprime un rangement et verse son contenu dans « Non rangé »",
    description=(
        "Chaque entrée du rangement rejoint « Non rangé », quantités additionnées "
        "sous la même clé et notes rapprochées, puis le rangement est supprimé, "
        "en une transaction. Les decks qui y puisaient passent à « Non rangé » "
        "(Lot 15 ; au Lot 14, tous y puisent déjà). Rend ce qui a été versé. "
        "409 pour « Non rangé »."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_inventory(inventory_id: PathId, db: DbSession, user: CurrentUser):
    return inventories.delete_inventory(db, user.id, inventory_id)
