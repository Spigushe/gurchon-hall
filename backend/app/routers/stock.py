"""Collection possédée : `/stock`, une entrée par rangement, carte, langue et
extension.

Depuis le Lot 6, toutes les routes exigent une session et ne voient que la
collection du compte : une même clé (carte, langue, extension) existe
indépendamment dans chaque compte, et le compte vient de la session, jamais du
chemin.

Depuis le Lot 14 (A6), une entrée appartient aussi à un rangement. Les chemins
ne changent pas : le rangement est un paramètre de requête **facultatif**
(`inventory_id`), « Non rangé » s'il est omis, si bien qu'un appel d'avant le
lot vise toujours l'endroit où toute la collection se trouvait. `GET /stock`
rend tous les rangements, chaque ligne portant le sien, et se filtre par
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
            "Rangement de l'entrée (Lot 14, `GET /inventaires`). Omis : « Non "
            "rangé », où se trouvait toute la collection avant le lot. 404 pour "
            "un rangement inconnu ou d'un autre compte."
        ),
    ),
]


@router.get(
    "",
    response_model=list[CardCopyRead],
    operation_id="listStock",
    summary="Liste la collection",
    description=(
        "Les entrées de tous les rangements, chacune avec son `inventory_id` "
        "(une même carte × langue × extension a une entrée par rangement qui en "
        "contient) ; `inventory_id` restreint à un rangement. `q` cherche dans "
        "le nom anglais de la carte (sous-chaîne, sans tenir compte de la casse "
        "ni des accents)."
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
                "Restreint la liste à un rangement (Lot 14) ; omis, tous les "
                "rangements. 404 pour un rangement inconnu ou d'un autre compte."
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
    summary="Déclare une carte dans une langue, une extension et un rangement",
    description=(
        "Rangement omis : « Non rangé ». 404 si la carte, la langue, "
        "l'extension ou le rangement est inconnu, ou si la carte n'a pas été "
        "imprimée dans cette extension. 409 si l'entrée existe déjà dans ce "
        "rangement. 422 pour une référence client de rangement (`/sync` "
        "seulement)."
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
    summary="Transfère des exemplaires d'un rangement à un autre",
    description=(
        "Un delta (A5) : `quantity` exemplaires quittent la source et arrivent "
        "dans la destination, entrée créée au besoin ; la source vidée est "
        "supprimée, sa note rapprochée de la destination. 404 pour un rangement "
        "ou une entrée source inconnus, 409 si la quantité dépasse ce qui est "
        "disponible à la source (les exemplaires joués dans un deck ne se "
        "transfèrent pas), 422 si source et destination sont le même rangement "
        "ou pour une référence client (`/sync` seulement, `stock.transfer`)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def transfer_stock(payload: StockTransfer, db: DbSession, user: CurrentUser):
    # Les deux désignations d'abord (422 pour une référence client) ; le service
    # vérifie ensuite que les rangements sont au compte (404).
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
    summary="Lit une entrée de collection",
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
    summary="Modifie une entrée de collection",
    description=(
        "409 si `quantity_owned` descend sous ce que les decks qui puisent dans "
        "ce rangement en jouent."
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
    summary="Retire une entrée de collection",
    description=(
        "Refusé (409) tant qu'un deck vivant qui puise dans ce rangement "
        "consomme des exemplaires réels de l'entrée. Une ligne de deck "
        "entièrement jouée en proxy n'en consomme aucun : elle ne retient pas "
        "l'entrée."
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
