"""Schémas des rangements : `/inventaires` (Lot 14, A1 et A6).

À l'écran on parle de **rangements** (classeur, boîte, tiroir) ; dans le
contrat, la ressource s'appelle `inventory`, comme dans le code et la base.
« Non rangé » est le rangement réservé de chaque compte (`kind = "unsorted"`) :
il existe toujours, ne se crée pas par l'API, ne se renomme pas, ne change ni de
genre ni de symbole et ne se supprime pas ; seules ses notes se modifient. Ces
règles d'état sont celles du service (409, `app.services.inventories`) ; le
schéma refuse seulement de *choisir* le genre réservé (422).

Le pictogramme et la couleur sont pris dans deux listes fermées
(`InventoryIcon`, `InventoryColor`, arrêtées à A1) : le client en fait la
correspondance avec ses icônes et ses tokens de couleur.
"""

from datetime import datetime
from typing import Self

from pydantic import Field, model_validator

from app.models.enums import InventoryColor, InventoryIcon, InventoryKind
from app.models.inventory import INVENTORY_NAME_MAX_LENGTH, UNSORTED_INVENTORY_NAME
from app.schemas.base import UNSET, ReadModel, RequiredText, WriteModel

KIND_DESCRIPTION = (
    "Genre du rangement : `binder` (classeur), `box` (boîte), `drawer` (tiroir) "
    f"ou `other`. `unsorted` est réservé à « {UNSORTED_INVENTORY_NAME} », le "
    "rangement de toute carte sans rangement, et ne se choisit pas (422). Le "
    "genre propose le pictogramme par défaut et l'ordre d'affichage."
)
ICON_DESCRIPTION = (
    "Pictogramme, parmi les trente-deux de la bibliothèque d'icônes de "
    "l'application (nom Phosphor en `snake_case`)."
)
COLOR_DESCRIPTION = (
    "Couleur du pictogramme, parmi dix teintes ; la valeur affichée vit côté "
    "client."
)


def _refuse_the_reserved_kind(kind: InventoryKind | None) -> None:
    if kind is InventoryKind.UNSORTED:
        raise ValueError(
            f"le genre `unsorted` est réservé à « {UNSORTED_INVENTORY_NAME} », "
            "qui existe déjà : choisir `binder`, `box`, `drawer` ou `other`."
        )


class InventoryCreate(WriteModel):
    """Création d'un rangement.

    Le nom est rogné ; il doit être libre dans le compte, casse et accents
    ignorés (409 sinon), « Non rangé » compris. Un pictogramme ou une couleur
    omis reçoivent ceux du genre (`notebook`, `package`, `dresser`, `cube`) et
    `violet`.
    """

    name: RequiredText = Field(max_length=INVENTORY_NAME_MAX_LENGTH)
    kind: InventoryKind = Field(description=KIND_DESCRIPTION)
    icon: InventoryIcon | None = Field(
        default=None,
        description=ICON_DESCRIPTION + " Omis ou nul : celui du genre.",
    )
    color: InventoryColor | None = Field(
        default=None,
        description=COLOR_DESCRIPTION + " Omise ou nulle : `violet`.",
    )
    notes: str | None = None

    @model_validator(mode="after")
    def _kind_is_not_reserved(self) -> Self:
        _refuse_the_reserved_kind(self.kind)
        return self


class InventoryUpdate(WriteModel):
    """Modification partielle d'un rangement.

    `name`, `kind`, `icon` et `color` sont facultatifs mais non nullables ;
    `notes` accepte `null` pour effacer. Sur « Non rangé », seules les notes se
    modifient : tout autre champ fourni est refusé (409, service).
    """

    name: RequiredText = Field(default=UNSET, max_length=INVENTORY_NAME_MAX_LENGTH)
    kind: InventoryKind = Field(default=UNSET, description=KIND_DESCRIPTION)
    icon: InventoryIcon = Field(default=UNSET, description=ICON_DESCRIPTION)
    color: InventoryColor = Field(default=UNSET, description=COLOR_DESCRIPTION)
    notes: str | None = None

    @model_validator(mode="after")
    def _kind_is_not_reserved(self) -> Self:
        _refuse_the_reserved_kind(self.kind)
        return self


class InventoryRead(ReadModel):
    """Un rangement, avec ses compteurs calculés par le serveur."""

    id: int
    name: str
    kind: InventoryKind
    icon: InventoryIcon | None = Field(
        default=None, description="Nul pour « Non rangé », seul à n'en pas avoir."
    )
    color: InventoryColor | None = Field(
        default=None, description="Nulle pour « Non rangé »."
    )
    notes: str | None = None
    entry_count: int = Field(
        description="Entrées de collection (carte × langue × extension) rangées ici."
    )
    copy_count: int = Field(
        description="Exemplaires possédés rangés ici (somme de `quantity_owned`)."
    )
    deck_count: int = Field(
        description=(
            "Decks non supprimés, archivés compris, qui puisent dans ce rangement."
        )
    )
    created_at: datetime
    updated_at: datetime


class InventoryDeleteResult(ReadModel):
    """Ce que la suppression d'un rangement a versé dans « Non rangé » (P6).

    Chaque entrée du rangement supprimé est versée dans « Non rangé » : ajoutée
    à l'entrée de même clé si elle existe (quantités additionnées, notes
    rapprochées), créée sinon. Les deux nombres disent ce qui est parti, pour
    que le client le confirme sans relire toute la collection.
    """

    unsorted_inventory_id: int = Field(
        description="Le « Non rangé » du compte, qui a reçu le contenu."
    )
    moved_entries: int = Field(description="Entrées versées dans « Non rangé ».")
    moved_copies: int = Field(description="Exemplaires versés dans « Non rangé ».")
