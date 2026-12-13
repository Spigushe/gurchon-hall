"""Decks et composition : `/decks`, `/decks/{id}/cartes`, légalité.

Depuis le Lot 6, toutes les routes exigent une session et ne voient que les
decks du compte. Un deck d'un autre compte, vivant ou supprimé, rend 404 sur
toutes les routes, `/legalite` comprise, avec le message d'un deck inexistant.
"""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.models import DeckStatus
from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    NOT_FOUND,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    PathId,
    no_content,
)
from app.schemas.collection import (
    DeckCardCreate,
    DeckCardRead,
    DeckCardReprint,
    DeckCardReprintResult,
    DeckCardUpdate,
    DeckCreate,
    DeckDetailRead,
    DeckLegality,
    DeckListState,
    DeckRead,
    DeckUpdate,
    DeckVersionLegality,
    DeckVersionRead,
)
from app.services import decks

router = APIRouter(
    prefix="/decks",
    tags=["decks"],
    responses=UNAUTHENTICATED,
)


@router.get(
    "",
    response_model=list[DeckRead],
    operation_id="listDecks",
    summary="Liste les decks",
    description=(
        "`state` choisit les decks listés : `active` (défaut, les non archivés), "
        "`archived` ou `all` (archivés compris). Les decks supprimés n'apparaissent "
        "jamais, quel que soit `state` ; `status` (draft, active, sur le statut "
        "calculé à la lecture, Lot 17) et `q` (sous-chaîne du nom, sans tenir "
        "compte de la casse ni des accents) filtrent en plus. Tri par nom puis "
        "discriminant."
    ),
)
def list_decks(
    db: DbSession,
    user: CurrentUser,
    status: DeckStatus | None = None,
    q: str | None = None,
    state: DeckListState = DeckListState.ACTIVE,
):
    return decks.list_decks(db, user.id, status=status, q=q, state=state)


@router.post(
    "",
    response_model=DeckRead,
    status_code=201,
    operation_id="createDeck",
    summary="Crée un deck",
    description=(
        "Le serveur tire un discriminant de quatre chiffres (« Malkavien "
        "2022#8561 ») : deux decks peuvent porter le même nom, il n'y a jamais de "
        "409 pour un nom déjà pris. Le statut ne se choisit pas : il se calcule "
        "à la lecture (Lot 17), et `status`, déprécié, est sans effet ; un deck "
        "neuf, vide, est donc `draft`. 409 si aucun discriminant libre ne peut "
        "être attribué au nom (espace saturé, ou écritures concurrentes "
        "répétées)."
    ),
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_deck(payload: DeckCreate, db: DbSession, user: CurrentUser):
    return decks.create_deck(db, user.id, payload)


@router.get(
    "/{deck_id}",
    response_model=DeckDetailRead,
    operation_id="getDeck",
    summary="Un deck et sa composition",
    description=(
        "Renvoie aussi les decks supprimés, en lecture seule : `deleted_at` est "
        "alors renseigné et `cards` vient de la decklist figée à la suppression "
        "(même forme et même tri qu'un deck vivant : crypt d'abord, puis nom, "
        "puis langue). Un identifiant inconnu est un 404."
    ),
    responses={**NOT_FOUND},
)
def get_deck(deck_id: PathId, db: DbSession, user: CurrentUser):
    return decks.get_deck_detail(db, user.id, deck_id)


@router.patch(
    "/{deck_id}",
    response_model=DeckRead,
    operation_id="updateDeck",
    summary="Modifie un deck",
    description=(
        "`archived: true` archive le deck (`archived_at` posé s'il ne l'est pas : "
        "rejouer la requête garde la date d'origine) ; `archived: false` le sort "
        "de l'archive. Un deck archivé n'est modifiable que pour être désarchivé : "
        "tout autre champ est refusé (409) sauf si la requête contient "
        "`archived: false` (le désarchivage précède alors les autres "
        "modifications) ; `{\"archived\": true}` seul reste un 200 sans effet. "
        "`status`, déprécié, est accepté et sans effet : le statut se calcule à "
        "la lecture (Lot 17). Renommer conserve le discriminant, "
        "sauf si le couple (nom, discriminant) est déjà pris : un autre est alors "
        "tiré. Un deck supprimé n'est plus modifiable (409)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_deck(
    deck_id: PathId, payload: DeckUpdate, db: DbSession, user: CurrentUser
):
    return decks.update_deck(db, user.id, deck_id, payload)


@router.delete(
    "/{deck_id}",
    status_code=204,
    operation_id="deleteDeck",
    summary="Supprime un deck archivé (suppression logique)",
    description=(
        "Réservé aux decks archivés (409 sinon, et 409 si le deck est déjà "
        "supprimé). Suppression logique : la decklist est figée (recopiée dans "
        "la decklist du deck supprimé) et les lignes vivantes disparaissent, ce "
        "qui rend les exemplaires et les proxies au stock ; le deck et ses "
        "participations restent en base. Le deck n'apparaît plus dans aucune "
        "liste mais reste lisible par `GET /decks/{id}`."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def delete_deck(deck_id: PathId, db: DbSession, user: CurrentUser, response: Response):
    decks.delete_deck(db, user.id, deck_id)
    return no_content(response)


@router.get(
    "/{deck_id}/legalite",
    response_model=DeckLegality,
    operation_id="getDeckLegality",
    summary="Légalité du deck",
    description=(
        "Calculée à la demande, à la date du jour (UTC, rappelée dans "
        "`evaluated_on`) : tailles de crypt et de library, groupes adjacents, "
        "cartes bannies, cartes pas encore légales. Les seuils voyagent dans la "
        "réponse. Portée par la composition vivante : 409 pour un deck supprimé."
    ),
    responses={**NOT_FOUND, **CONFLICT},
)
def get_deck_legality(deck_id: PathId, db: DbSession, user: CurrentUser):
    return decks.get_legality(db, user.id, deck_id)


@router.get(
    "/{deck_id}/versions",
    response_model=list[DeckVersionRead],
    operation_id="listDeckVersions",
    summary="Versions jouées d'un deck",
    description=(
        "Les listes que le deck a eues quand une partie l'a joué (Lot 8), par "
        "numéro croissant, chacune avec ses cartes (carte × quantité totale, par "
        "identifiant de carte croissant) et ses comptes crypte et bibliothèque. "
        "Vide pour un deck jamais joué. Lisible aussi pour un deck supprimé."
    ),
    responses={**NOT_FOUND},
)
def list_deck_versions(deck_id: PathId, db: DbSession, user: CurrentUser):
    return decks.list_deck_versions(db, user.id, deck_id)


@router.get(
    "/{deck_id}/versions/{number}/legalite",
    response_model=DeckVersionLegality,
    operation_id="getDeckVersionLegality",
    summary="Légalité d'une version jouée à une date",
    description=(
        "Les cinq règles de la légalité d'un deck, évaluées sur la liste figée de "
        "la version `number` (Lot 8, P11), à la date `on` (celle du tournoi, en "
        "général ; le jour UTC si elle manque). Lisible pour un deck supprimé, "
        "comme ses versions ; 404 pour un numéro que le deck n'a pas."
    ),
    responses={**NOT_FOUND},
)
def get_deck_version_legality(
    deck_id: PathId,
    number: PathId,
    db: DbSession,
    user: CurrentUser,
    on: Annotated[
        date | None,
        Query(description="Date d'évaluation, `AAAA-MM-JJ` ; le jour UTC par défaut."),
    ] = None,
):
    return decks.get_version_legality(db, user.id, deck_id, number, on)


@router.post(
    "/{deck_id}/cartes",
    response_model=DeckCardRead,
    status_code=201,
    operation_id="addDeckCard",
    summary="Ajoute une carte au deck",
    description=(
        "Les exemplaires réels que la ligne consomme "
        "(`quantity - proxy_quantity`) doivent être disponibles en collection "
        "dans la langue et l'extension demandées ; sinon 409. Une ligne "
        "entièrement jouée en proxy n'en consomme aucun et n'exige donc aucune "
        "entrée de collection — seulement un deck qui autorise les proxies. "
        "`acquired_quantity` fait entrer des exemplaires physiques en "
        "collection avec la ligne, dans la même transaction : l'entrée est "
        "créée à ce nombre si elle manque, incrémentée sinon (409 au-delà de "
        "2³¹ − 1 exemplaires, 404 pour une langue inconnue, 422 s'il dépasse "
        "`quantity - proxy_quantity`). Aussi 409 si le deck est archivé ou "
        "supprimé. 404 si la carte n'a pas été imprimée dans cette extension."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def add_deck_card(
    deck_id: PathId, payload: DeckCardCreate, db: DbSession, user: CurrentUser
):
    return decks.add_card(db, user.id, deck_id, payload)


@router.patch(
    "/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}",
    response_model=DeckCardRead,
    operation_id="updateDeckCard",
    summary="Modifie une ligne du deck",
    description=(
        "Refusé (409) si le deck est archivé ou supprimé, si le proxy n'est pas "
        "autorisé ou si les exemplaires disponibles ne suffisent pas. "
        "`acquired_quantity` ajoute des exemplaires physiques à l'entrée de "
        "collection de la ligne, dans la même transaction ; il ne peut dépasser "
        "les exemplaires réels que la modification ajoute à la ligne (422). "
        "Remplacer `n` proxies par de vraies cartes : "
        "`{\"proxy_quantity\": p - n, \"acquired_quantity\": n}`. Rejouer ce "
        "`PATCH` à l'identique rend un 422, jamais un double comptage."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_deck_card(
    deck_id: PathId,
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    payload: DeckCardUpdate,
    db: DbSession,
    user: CurrentUser,
):
    return decks.update_card(
        db, user.id, deck_id, card_id, language_code, card_set_id, payload
    )


@router.delete(
    "/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}",
    status_code=204,
    operation_id="removeDeckCard",
    summary="Retire une carte du deck",
    description="Un deck archivé ou supprimé n'est pas modifiable (409).",
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def remove_deck_card(
    deck_id: PathId,
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    db: DbSession,
    user: CurrentUser,
    response: Response,
):
    decks.remove_card(db, user.id, deck_id, card_id, language_code, card_set_id)
    return no_content(response)


@router.post(
    "/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression",
    response_model=DeckCardReprintResult,
    operation_id="reprintDeckCard",
    summary="Change l'impression d'une part de la ligne",
    description=(
        "Lot 18. Fait passer `proxy_quantity` proxies et `real_quantity` "
        "exemplaires réels de la ligne désignée par le chemin sous la nouvelle "
        "impression du corps (langue × extension), d'un bloc : la ligne "
        "d'origine baisse d'autant et disparaît si elle tombe à zéro (`source` "
        "nul), la ligne de la nouvelle impression est créée ou fusionnée, "
        "possédés et proxies gardés séparés. Les exemplaires réels de la "
        "nouvelle impression doivent être libres dans le rangement d'où le deck "
        "puise ; ceux de l'ancienne y redeviennent libres. 404 si la ligne "
        "d'origine, la nouvelle impression ou sa langue n'existe pas ; 409 si la "
        "ligne d'origine ne tient plus ces parts, si les exemplaires libres ne "
        "suffisent pas, si le deck n'autorise pas les proxies ou s'il est archivé "
        "ou supprimé ; 422 si la nouvelle impression est celle d'origine ou si "
        "rien ne change. Rien n'est écrit en cas de refus. Équivalent hors ligne : "
        "`deck_card.reprint` (`POST /sync`)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def reprint_deck_card(
    deck_id: PathId,
    card_id: PathId,
    language_code: str,
    card_set_id: PathId,
    payload: DeckCardReprint,
    db: DbSession,
    user: CurrentUser,
):
    source, target = decks.reprint_card(
        db, user.id, deck_id, card_id, language_code, card_set_id, payload
    )
    return DeckCardReprintResult(source=source, target=target)
