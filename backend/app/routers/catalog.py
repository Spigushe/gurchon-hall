"""Catalogue en lecture seule, produits et langues.

Chemins en français, comme au §7 du CLAUDE.md ; noms de schémas et d'opérations
en anglais technique.

Les lectures sont publiques (Lot 6, P5) : le catalogue est partagé, en lecture
seule, et le miroir local doit pouvoir le charger avant la première connexion.
Deux écritures exigent une session : le versement d'un produit, qui va dans la
collection du compte, et l'ajout d'une langue, réservé au rôle `admin` parce
que la table est commune à tous les comptes (P4).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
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
from app.routers.inventories import refuse_inventory_until_b1
from app.schemas.catalog import BundleContentRead, CardRead, CardSearchItem
from app.schemas.collection import BundleDeposit, CardCopyRead
from app.schemas.reference import (
    BundleRead,
    CardSetRead,
    LanguageCreate,
    LanguageRead,
)
from app.services import catalog, stock

router = APIRouter(tags=["catalogue"])

CARD_IDS_MAX = 200
"""Plafond du filtre `ids` (Lot 13, A1), celui de `limit`."""

CardIds = Annotated[
    list[Annotated[int, Field(ge=1, le=MAX_DB_INT)]] | None,
    Query(
        min_length=1,
        max_length=CARD_IDS_MAX,
        description=(
            "Identifiants de cartes (`id`, pas `vekn_id`), répété "
            "(`ids=12&ids=40`), de 1 à 200 (Lot 13) : ne rend que ces cartes, "
            "un identifiant inconnu étant simplement absent. Se combine aux "
            "autres filtres ; `limit` et `offset` s'appliquent encore, à porter "
            "au nombre d'identifiants."
        ),
    ),
]


@router.get(
    "/cartes",
    response_model=list[CardSearchItem],
    operation_id="listCards",
    summary="Recherche dans le catalogue",
    description=(
        "Cartes du catalogue VEKN, triées par nom. `q` cherche dans le nom "
        "anglais seulement (sous-chaîne, sans tenir compte de la casse ni des "
        "accents) : ni les noms traduits ni le texte, que la recherche locale "
        "du client compare, elle. Chaque carte porte ses extensions "
        "d'impression et celle de sa dernière version (`latest_card_set_id`), "
        "et tout ce que les filtres de l'écran Chercher lisent : secte, titre, "
        "coût, prérequis, disciplines, types, texte anglais, dates de légalité, "
        "exigence envers le vampire et noms traduits. Les autres filtres sont "
        "ceux du client, sur son miroir local, pas des paramètres de cette "
        "route. `ids` lit des cartes connues par leur identifiant (Lot 13 : "
        "cartes ajoutées par la révision d'une liste partagée)."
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


@router.get(
    "/cartes/{card_id}",
    response_model=CardRead,
    operation_id="getCard",
    summary="Fiche complète d'une carte",
    responses={**NOT_FOUND},
)
def get_card(card_id: PathId, db: DbSession):
    return catalog.get_card(db, card_id)


@router.get(
    "/extensions",
    response_model=list[CardSetRead],
    operation_id="listCardSets",
    summary="Extensions du catalogue",
    description=(
        "Toutes les extensions, des plus anciennes aux plus récentes, les "
        "extensions sans date en dernier. `is_placeholder` signale l'extension "
        "tampon de l'import (cartes publiées sans impression)."
    ),
)
def list_card_sets(db: DbSession):
    return catalog.list_card_sets(db)


@router.get(
    "/bundles",
    response_model=list[BundleRead],
    operation_id="listBundles",
    summary="Produits (précons, boîtes)",
    description=(
        "`q` cherche dans le nom du produit (sous-chaîne, sans tenir compte de "
        "la casse ni des accents)."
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
    summary="Contenu d'un produit",
    responses={**NOT_FOUND},
)
def get_bundle(bundle_id: PathId, db: DbSession):
    return catalog.get_bundle_content(db, bundle_id)


@router.post(
    "/bundles/{bundle_id}/stock",
    response_model=list[CardCopyRead],
    operation_id="depositBundle",
    summary="Verser un produit dans la collection",
    description=(
        "Ajoute le contenu du produit à la collection du compte, dans la "
        "langue indiquée, sous l'extension du produit et dans le rangement "
        "`inventory` (« Non rangé » s'il est omis, Lot 14). Le produit est "
        "partagé, le versement est privé. Les quantités s'additionnent à "
        "l'existant. Non idempotent : deux appels versent deux produits. 404 "
        "pour un rangement inconnu ou d'un autre compte, 422 pour une "
        "référence client de rangement (`/sync` seulement). 409 "
        "si le produit est sans contenu connu, ou si le total d'une entrée "
        "dépasserait le plafond (2147483647) : aucune entrée n'est alors "
        "modifiée."
    ),
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **NOT_FOUND, **CONFLICT},
)
def deposit_bundle(
    bundle_id: PathId, payload: BundleDeposit, db: DbSession, user: CurrentUser
):
    refuse_inventory_until_b1(db, user.id, payload.inventory)
    return stock.deposit_bundle(db, user.id, bundle_id, payload)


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
    summary="Ajouter une langue",
    description=(
        "Réservé au rôle `admin` : la liste des langues est commune à tous les "
        "comptes, une langue ajoutée apparaît chez chacun. 401 sans session, "
        "403 pour un compte `user`."
    ),
    dependencies=[Depends(require_role(UserRole.ADMIN))],
    responses={**UNAUTHENTICATED, **FORBIDDEN_ROLE_OR_ORIGIN, **CONFLICT},
)
def create_language(payload: LanguageCreate, db: DbSession):
    return catalog.create_language(db, payload)
