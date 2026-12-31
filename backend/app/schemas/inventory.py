"""Schemas of storages: `/inventaires` (Lot 14, A1 and A6).

On screen one speaks of **storages** (binder, box, drawer); in the contract, the
resource is called `inventory`, as in the code and the database. "Non rangé" is the
reserved storage of each account (`kind = "unsorted"`): it always exists, is not
created through the API, is not renamed, changes neither kind nor symbol and is not
deleted; only its notes can be modified. These state rules are those of the service
(409, `app.services.inventories`); the schema only refuses *choosing* the reserved
kind (422).

The icon and the colour are taken from two closed lists (`InventoryIcon`,
`InventoryColor`, settled at A1): the client maps them to its icons and colour
tokens.
"""

from datetime import datetime
from typing import Self

from pydantic import Field, model_validator

from app.models.enums import InventoryColor, InventoryIcon, InventoryKind
from app.models.inventory import INVENTORY_NAME_MAX_LENGTH, UNSORTED_INVENTORY_NAME
from app.schemas.base import UNSET, ReadModel, RequiredText, WriteModel

KIND_DESCRIPTION = (
    "Kind of storage: `binder`, `box`, `drawer` "
    f"or `other`. `unsorted` is reserved for \"{UNSORTED_INVENTORY_NAME}\", the "
    "storage of every card without a storage, and is not chosen (422). The "
    "kind suggests the default icon and the display order."
)
ICON_DESCRIPTION = (
    "Icon, among the thirty-two of the application's icon "
    "library (Phosphor name in `snake_case`)."
)
COLOR_DESCRIPTION = (
    "Colour of the icon, among ten hues; the displayed value lives on the client "
    "side."
)


def _refuse_the_reserved_kind(kind: InventoryKind | None) -> None:
    if kind is InventoryKind.UNSORTED:
        raise ValueError(
            f"the kind `unsorted` is reserved for \"{UNSORTED_INVENTORY_NAME}\", "
            "which already exists: choose `binder`, `box`, `drawer` or `other`."
        )


class InventoryCreate(WriteModel):
    """Creation of a storage.

    The name is trimmed; it must be free in the account, ignoring case and accents
    (409 otherwise), "Non rangé" included. An omitted icon or colour receives those
    of the kind (`notebook`, `package`, `dresser`, `cube`) and `violet`.
    """

    name: RequiredText = Field(max_length=INVENTORY_NAME_MAX_LENGTH)
    kind: InventoryKind = Field(description=KIND_DESCRIPTION)
    icon: InventoryIcon | None = Field(
        default=None,
        description=ICON_DESCRIPTION + " Omitted or null: that of the kind.",
    )
    color: InventoryColor | None = Field(
        default=None,
        description=COLOR_DESCRIPTION + " Omitted or null: `violet`.",
    )
    notes: str | None = None

    @model_validator(mode="after")
    def _kind_is_not_reserved(self) -> Self:
        _refuse_the_reserved_kind(self.kind)
        return self


class InventoryUpdate(WriteModel):
    """Partial change of a storage.

    `name`, `kind`, `icon` and `color` are optional but not nullable; `notes` accepts
    `null` to clear. On "Non rangé", only the notes can be modified: any other field
    provided is refused (409, service).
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
    """A storage, with its counters computed by the server."""

    id: int
    name: str
    kind: InventoryKind
    icon: InventoryIcon | None = Field(
        default=None, description="Null for \"Non rangé\", the only one without any."
    )
    color: InventoryColor | None = Field(
        default=None, description="Null for \"Non rangé\"."
    )
    notes: str | None = None
    entry_count: int = Field(
        description="Collection entries (card × language × set) stored here."
    )
    copy_count: int = Field(
        description="Owned copies stored here (sum of `quantity_owned`)."
    )
    deck_count: int = Field(
        description=(
            "Non-deleted decks, archived included, that draw from this storage."
        )
    )
    created_at: datetime
    updated_at: datetime


class InventoryDeleteResult(ReadModel):
    """What deleting a storage poured into "Non rangé" (P6).

    Each entry of the deleted storage is poured into "Non rangé": added to the entry
    with the same key if it exists (quantities summed, notes brought together),
    created otherwise. The two numbers say what moved, so that the client confirms it
    without rereading the whole collection.
    """

    unsorted_inventory_id: int = Field(
        description="The account's \"Non rangé\", which received the content."
    )
    moved_entries: int = Field(description="Entries poured into \"Non rangé\".")
    moved_copies: int = Field(description="Copies poured into \"Non rangé\".")
