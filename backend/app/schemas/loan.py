"""Schémas des prêts de cartes : `/prets` (Lot 14b, v2.5, A1).

Un prêt a un sens (`out` : je prête ; `in` : on me prête), une personne du
carnet (`player`, créée à la volée par `player.create` dans la même file, D3),
une date, une date de retour prévue facultative (D9), des notes et des lignes.
Une ligne est une impression (carte × langue × extension) et sa quantité ;
pour un prêt sortant, elle porte sa source (D4) : un rangement (`inventory`)
ou un deck (`deck`), « Non rangé » si les deux sont omis, comme partout où un
rangement est facultatif. Un emprunt n'a jamais de rangement : ses cartes
n'entrent pas dans la collection (D5). Depuis l'étape A2 (D19), une ligne
d'emprunt peut désigner un deck (`deck`) : la carte empruntée y tient la place
d'un proxy de la même impression jusqu'à son retour, qui y remet le proxy. Sans
deck, elle n'en sert aucun (D13).

Les retours (D6) sont rangés sous leur ligne : une date et une quantité par
retour, un retour par ligne et par jour. On les saisit de deux façons :

* `POST /prets/{id}/retours` (`loan.return`) ajoute un retour, un **delta** :
  ce qu'on rend aujourd'hui, ou à la date choisie ;
* `PATCH /prets/{id}` (`loan.update`) avec `lines` remplace toutes les lignes,
  retours compris : c'est ainsi qu'on corrige la date ou la quantité d'un
  retour déjà saisi. Depuis la v2.5.1 (D37), `base_lines` dit l'état d'où
  `lines` a été calculé : le service ne réécrit que les lignes que le client
  a changées, et refuse (409) si l'une d'elles a changé ailleurs depuis.

**Le schéma vérifie la forme, le service les règles** (décision du 2026-10-29,
`app.schemas.play`) : par `/sync`, un refus du schéma fait échouer le lot
entier en 422, alors qu'un refus du service est le verdict d'une seule
opération. Le schéma ne refuse donc que ce qu'un client correct n'envoie
jamais : deux sources sur une ligne, un rangement sur un emprunt, deux lignes de
même impression et de même source, deux retours le même jour sur une ligne,
plus de retours que la ligne n'a d'exemplaires (comme `proxy_quantity` au-delà
de `quantity` sur une ligne de deck). Les dates saisies (un retour ou une date
prévue avant le prêt) sont des règles du service, verdict `invalid` (422 en
ligne), comme les dates d'un tournoi ; le reste aussi (`app.services.loans`) :
exemplaires libres, ligne du deck, proxies du deck servi par un emprunt,
« Moi », comptes, D12.
"""

import json
from collections.abc import Iterable
from datetime import date, datetime
from typing import Self

from pydantic import Field, model_validator

from app.models.enums import LoanDirection
from app.schemas.base import MAX_DB_INT, UNSET, ReadModel, RequiredText, WriteModel
from app.schemas.catalog import CardSummary
from app.schemas.collection import CardSetId
from app.schemas.refs import DeckRef, InventoryRef, PlayerRef

DIRECTION_DESCRIPTION = (
    "Sens du prêt : `out`, je prête des cartes de ma collection ; `in`, on me "
    "prête des cartes. Fixé à la création, il ne se modifie pas."
)
SOURCE_INVENTORY_DESCRIPTION = (
    "Prêt sortant seulement : le rangement d'où partent les cartes, par "
    "identifiant, ou par référence client par `/sync` seulement (422 en ligne). "
    "Ses exemplaires prêtés n'y sont plus libres jusqu'à leur retour. Omis avec "
    "`deck` : « Non rangé ». Interdit sur un emprunt (422)."
)
SOURCE_DECK_DESCRIPTION = (
    "Prêt sortant : le deck d'où partent les cartes. Elles restent comptées "
    "dans le deck, comme possédées, pendant tout le prêt (D12), et la ligne du "
    "deck doit avoir assez d'exemplaires réels possédés non prêtés (409 sinon). "
    "Exclusif de `inventory`. Emprunt (D19) : le deck que les cartes servent, "
    "facultatif ; elles y remplacent autant de proxies de la même impression "
    "(`proxy_quantity` de la ligne du deck baisse de ce qui n'est pas rendu), et "
    "la ligne doit en avoir assez (409 sinon), dans un deck ni archivé ni "
    "supprimé (409). Leur retour y remet des proxies."
)


def _ref_key(ref: InventoryRef | DeckRef | None) -> str | None:
    """Clé comparable d'une désignation (les modèles Pydantic ne se hachent pas)."""
    return None if ref is None else json.dumps(ref.model_dump(exclude_none=True))


def _refuse_two_sources(inventory: object, deck: object) -> None:
    if inventory is not None and deck is not None:
        raise ValueError(
            "une ligne prêtée vient d'un rangement ou d'un deck, pas des deux : "
            "donner `inventory` ou `deck`, ou aucun pour « Non rangé »."
        )


def _refuse_duplicate_lines(lines: Iterable[LoanLineWrite | LoanReturnLine]) -> None:
    """Une impression et une source n'apparaissent qu'une fois.

    La langue est comparée en majuscules, comme le service la normalise ; deux
    désignations d'une même source (identifiant et référence client) ne se
    voient qu'une fois résolues, par le service.
    """
    seen = set()
    for index, line in enumerate(lines):
        key = (
            line.card_id,
            line.language_code.upper(),
            line.card_set_id,
            _ref_key(line.inventory),
            _ref_key(line.deck),
        )
        if key in seen:
            raise ValueError(
                f"ligne {index} : même carte, langue, extension et source qu'une "
                "ligne précédente ; additionner les quantités sur une seule ligne."
            )
        seen.add(key)


# --------------------------------------------------------------------------
# Écriture
# --------------------------------------------------------------------------


class LoanReturnWrite(WriteModel):
    """Un retour d'une ligne : combien d'exemplaires, quel jour."""

    returned_on: date = Field(
        description=(
            "Jour du retour. L'interface propose le jour même ; il se change à la "
            "saisie comme à la modification (D6). Pas avant le prêt (422, "
            "service)."
        )
    )
    quantity: int = Field(ge=1, le=MAX_DB_INT, description="Exemplaires rendus.")


class LoanLineWrite(WriteModel):
    """Une ligne d'un prêt : une impression, sa quantité, sa source et ses
    retours."""

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    quantity: int = Field(
        ge=1, le=MAX_DB_INT, description="Exemplaires prêtés sur cette ligne."
    )
    inventory: InventoryRef | None = Field(
        default=None, description=SOURCE_INVENTORY_DESCRIPTION
    )
    deck: DeckRef | None = Field(default=None, description=SOURCE_DECK_DESCRIPTION)
    returns: list[LoanReturnWrite] = Field(
        default_factory=list,
        description=(
            "Retours déjà faits, un par jour au plus ; leur somme ne dépasse pas "
            "`quantity`. Vide pour une ligne qui court encore entièrement."
        ),
    )

    @model_validator(mode="after")
    def _coherent_line(self) -> Self:
        _refuse_two_sources(self.inventory, self.deck)
        days = [returned.returned_on for returned in self.returns]
        if len(days) != len(set(days)):
            raise ValueError(
                "deux retours le même jour sur une ligne : les additionner."
            )
        returned = sum(returned.quantity for returned in self.returns)
        if returned > self.quantity:
            raise ValueError(
                f"{returned} exemplaire(s) rendu(s) sur une ligne de "
                f"{self.quantity} : on ne rend pas plus qu'on n'a prêté."
            )
        return self


class LoanCreate(WriteModel):
    """Création d'un prêt, lignes comprises (et retours déjà faits, pour un prêt
    saisi après coup).

    Le serveur vérifie, avant toute écriture : la personne (404 ; 422 pour
    « Moi »), les dates (422 pour une date prévue ou un retour avant le prêt),
    chaque impression et sa langue (404), chaque source (404 ; 409 pour un deck
    supprimé), les exemplaires libres du rangement source et les exemplaires
    réels non prêtés de la ligne du deck source (409), et qu'aucune partie déjà
    enregistrée ne joue un deck source en championnat national, en Grand Prix ou
    en championnat continental pendant le prêt (409, D12). Pour un emprunt qui
    sert un deck (D19) : deck du compte (404), ni archivé ni supprimé (409), et
    ligne du deck de la même impression avec assez de proxies (409). Aucun
    contrôle de D20 : il se fait à la saisie d'une partie.
    """

    direction: LoanDirection = Field(description=DIRECTION_DESCRIPTION)
    player: PlayerRef = Field(
        description=(
            "La personne du carnet (D3) : par identifiant, ou par référence "
            "client d'un `player.create` de la même file. Pas « Moi » (422)."
        )
    )
    lent_on: date = Field(description="Jour du prêt.")
    due_on: date | None = Field(
        default=None,
        description=(
            "Jour de retour prévu, facultatif ; pas avant le prêt (422, service). "
            "Passé sans que tout soit rendu, le prêt est en retard (D9)."
        ),
    )
    notes: str | None = None
    lines: list[LoanLineWrite] = Field(
        min_length=1,
        description="Les cartes du prêt, une ligne par impression et source.",
    )

    @model_validator(mode="after")
    def _coherent_loan(self) -> Self:
        if self.direction is LoanDirection.IN and any(
            line.inventory is not None for line in self.lines
        ):
            raise ValueError(
                "un emprunt n'a pas de rangement : ses cartes n'entrent pas dans "
                "la collection (`deck` seul peut désigner le deck qu'elles "
                "servent)."
            )
        _refuse_duplicate_lines(self.lines)
        return self


class LoanUpdate(WriteModel):
    """Modification partielle d'un prêt.

    `player`, `lent_on` et `lines` sont facultatifs mais non nullables ;
    `due_on` et `notes` acceptent `null` pour effacer. Le sens ne se modifie pas
    (champ inconnu, 422). `lines`, s'il est fourni, est la liste **complète**
    voulue, retours compris : elle remplace celle du prêt, et se contrôle comme
    à la création, sur l'état final et sans compter ce que le prêt prélevait
    avant (409 si les libres ne suffisent plus, D12 compris). Sur un emprunt,
    un rangement est un 422 du service (le sens n'est pas dans le corps) ; ce
    qu'il cesse de tenir dans un deck y redevient proxy, jamais refusé, et ce
    qu'il y ajoute doit y trouver des proxies (409), comme à la création (D19).

    **D37 (v2.5.1).** `base_lines`, facultatif et seulement avec `lines`, est
    l'état des lignes d'où `lines` a été calculé. Le service fusionne alors
    ligne à ligne, une ligne étant désignée par son impression et sa source :
    une ligne que le client n'a pas changée (même valeur dans `base_lines` et
    dans `lines`) garde la version du serveur, retours compris ; une ligne
    changée, ajoutée ou retirée par le client prend la valeur de `lines`, à
    condition que le serveur ait encore celle de `base_lines` (ou déjà celle de
    `lines`) ; une ligne que le serveur a seul est gardée. Sinon tout est
    refusé (409, `conflict` par `/sync`), et le message nomme les lignes qui
    ont changé. Les contrôles portent sur l'état fusionné. Sans `base_lines`,
    `lines` est l'état complet, dernière écriture gagnante, comme en v2.5.0.
    Les autres champs du prêt ne sont pas gardés ainsi.
    """

    player: PlayerRef = Field(default=UNSET, description="La personne du carnet.")
    lent_on: date = Field(default=UNSET, description="Jour du prêt.")
    due_on: date | None = Field(
        default=None, description="Jour de retour prévu ; `null` l'efface."
    )
    notes: str | None = None
    lines: list[LoanLineWrite] = Field(
        default=UNSET,
        min_length=1,
        description=(
            "Toutes les lignes voulues, retours compris ; omis, inchangées. Avec "
            "`base_lines`, fusionnées ligne à ligne avec l'état du serveur (D37)."
        ),
    )
    base_lines: list[LoanLineWrite] = Field(
        default=UNSET,
        description=(
            "Facultatif, avec `lines` seulement (422 sinon) : les lignes du prêt "
            "et leurs retours tels que le client les voyait quand il a calculé "
            "`lines`, dans la même forme (D37, v2.5.1). Une ligne se désigne par "
            "son impression (langue normalisée) et sa source résolue (références "
            "client admises par `/sync`, rangement omis valant « Non rangé » sur "
            "un prêt sortant) ; l'ordre des lignes et des retours ne compte pas. "
            "Le serveur fusionne ligne à ligne avec l'état du prêt au moment de "
            "l'appliquer : une ligne de même valeur dans `base_lines` et dans "
            "`lines` garde la version du serveur ; une ligne changée, ajoutée ou "
            "retirée prend celle de `lines`, si le serveur a encore celle de "
            "`base_lines` ou déjà celle de `lines` ; une ligne que le serveur a "
            "seul est gardée. Sinon, rien n'est écrit : 409, ou `conflict` par "
            "`/sync`, avec les lignes qui ont changé. Une désignation de "
            "`base_lines` qui ne mène à rien compte comme un changement. Omis, "
            "`lines` remplace toutes les lignes sans ce contrôle, comme en v2.5.0."
        ),
    )

    @model_validator(mode="after")
    def _distinct_lines(self) -> Self:
        fields = self.model_fields_set
        if "base_lines" in fields and "lines" not in fields:
            raise ValueError(
                "`base_lines` décrit l'état d'où `lines` a été calculé : il ne se "
                "donne qu'avec `lines`."
            )
        if "lines" in fields:
            _refuse_duplicate_lines(self.lines)
        if "base_lines" in fields:
            _refuse_duplicate_lines(self.base_lines)
        return self


class LoanReturnLine(WriteModel):
    """Une ligne du prêt à rendre, désignée par son impression et sa source,
    et ce qu'on en rend."""

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    inventory: InventoryRef | None = Field(
        default=None,
        description=(
            "Source de la ligne d'un prêt sortant, comme à sa saisie ; omise avec "
            "`deck`, « Non rangé ». Omise pour un emprunt, qui n'a jamais de "
            "rangement."
        ),
    )
    deck: DeckRef | None = Field(
        default=None,
        description=(
            "Deck source de la ligne d'un prêt sortant, ou deck que sert la ligne "
            "d'un emprunt (D19) : c'est ainsi qu'on rend une carte depuis sa ligne "
            "de deck. Le retour d'une carte empruntée y remet autant de proxies."
        ),
    )
    quantity: int = Field(
        ge=1,
        le=MAX_DB_INT,
        description="Exemplaires rendus ; au plus ce qui court encore (409 sinon).",
    )

    @model_validator(mode="after")
    def _one_source(self) -> Self:
        _refuse_two_sources(self.inventory, self.deck)
        return self


class LoanReturnCreate(WriteModel):
    """Un retour, partiel ou complet, d'un prêt (D6) : un delta.

    Chaque ligne désignée reçoit un retour à `returned_on`, ajouté au retour du
    même jour s'il en existe un. Une ligne qui n'existe pas rend 404, une
    quantité au-delà de ce qui court encore 409, un retour avant le prêt 422
    (service). Jamais d'autre refus : une carte empruntée rendue depuis un deck
    y redevient un proxy (D19), que le deck soit archivé ou non.
    La clé d'idempotence de `/sync` empêche de le compter deux fois.
    """

    returned_on: date = Field(
        description="Jour du retour ; le jour même par défaut dans l'interface."
    )
    lines: list[LoanReturnLine] = Field(min_length=1)

    @model_validator(mode="after")
    def _distinct_lines(self) -> Self:
        _refuse_duplicate_lines(self.lines)
        return self


# --------------------------------------------------------------------------
# Lecture
# --------------------------------------------------------------------------


class LoanReturnRead(ReadModel):
    """Un retour d'une ligne."""

    returned_on: date
    quantity: int


class LoanLineRead(ReadModel):
    """Une ligne d'un prêt, avec ses retours."""

    card_id: int
    language_code: str
    card_set_id: int
    quantity: int = Field(description="Exemplaires prêtés sur cette ligne.")
    inventory_id: int | None = Field(
        default=None,
        description=(
            "Rangement source d'une ligne prêtée depuis un rangement ; nul pour "
            "une ligne prêtée depuis un deck et pour un emprunt."
        ),
    )
    deck_id: int | None = Field(
        default=None,
        description=(
            "Deck source d'une ligne prêtée depuis un deck (D12). Une ligne dont "
            "le deck a baissé sous ses exemplaires prêtés passe en partie sur le "
            "rangement d'où le deck puise (D14). Sur un emprunt, le deck que la "
            "carte sert à la place d'un proxy (D19) ; ce que la ligne du deck ne "
            "peut plus tenir passe sur une ligne du même emprunt sans deck."
        ),
    )
    returned_quantity: int = Field(
        description=(
            "Exemplaires déjà rendus (somme de `returns`) ; la ligne court tant "
            "qu'il en reste."
        )
    )
    returns: list[LoanReturnRead] = Field(
        default=[], description="Retours, par date croissante."
    )
    card: CardSummary | None = None


class LoanRead(ReadModel):
    """Un prêt, ses lignes et leurs retours."""

    id: int
    direction: LoanDirection = Field(description=DIRECTION_DESCRIPTION)
    player_id: int = Field(description="La personne du carnet (`GET /joueurs`).")
    lent_on: date
    due_on: date | None = None
    notes: str | None = None
    lines: list[LoanLineRead] = []
    created_at: datetime
    updated_at: datetime
