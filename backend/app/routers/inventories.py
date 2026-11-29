"""Rangements de la collection : `/inventaires` (Lot 14, A6).

Sous session et scopé au compte, sur le patron de `/lieux` : le rangement d'un
autre compte rend 404, avec le message d'un identifiant inconnu. « Non rangé »,
le rangement réservé, figure dans la liste et se lit comme les autres ; il ne
se crée pas par l'API, ne se renomme pas et ne se supprime pas (409).

**Étape A1** : les cinq routes sont au contrat, avec leurs schémas et leurs
réponses, ainsi que `POST /stock/transferts` et le rangement facultatif des
routes de collection (`app.routers.stock`, `app.routers.catalog`). Leur corps
rend **501** tant que l'étape B1 (service des rangements, suppression par
versement, stock par rangement, transfert) n'est pas livrée, après le contrôle
de session, la validation du chemin, de la requête et du corps, et le refus en
422 d'une référence client en ligne. Ces gardes sont à retirer avec leurs tests
(`test_lot14_contract.py`) ; celle de `/sync` (`app.routers.sync`) à l'étape B2.
"""

from fastapi import APIRouter, HTTPException
from sqlalchemy.orm import Session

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
from app.schemas.refs import InventoryRef
from app.services import refs

router = APIRouter(
    prefix="/inventaires", tags=["inventaires"], responses=UNAUTHENTICATED
)


def not_yet_delivered(step: str) -> HTTPException:
    """Garde provisoire de l'étape A1 du Lot 14 : la route ou le paramètre est
    au contrat, son traitement vient à l'étape `step`. À retirer à B1 et B2."""
    return HTTPException(
        status_code=501,
        detail=f"Rangements pas encore livrés (Lot 14, étape {step}).",
    )


def refuse_inventory_until_b1(
    db: Session,
    user_id: int,
    ref: InventoryRef | None,
    loc: tuple[str, ...] = ("body", "inventory"),
) -> None:
    """Un rangement désigné dans une écriture en ligne : 422 pour une référence
    client (elle ne s'emploie que par `/sync`), 501 sinon jusqu'à B1. Rien
    quand il est omis : l'écriture vise « Non rangé », comme avant le lot."""
    if ref is None:
        return
    refs.inventory_id_of(db, user_id, ref, loc=loc)
    raise not_yet_delivered("B1")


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
    raise not_yet_delivered("B1")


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
    raise not_yet_delivered("B1")


@router.get(
    "/{inventory_id}",
    response_model=InventoryRead,
    operation_id="getInventory",
    summary="Lit un rangement",
    responses={**NOT_FOUND},
)
def get_inventory(inventory_id: PathId, db: DbSession, user: CurrentUser):
    raise not_yet_delivered("B1")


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
    raise not_yet_delivered("B1")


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
    raise not_yet_delivered("B1")
