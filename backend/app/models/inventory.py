"""Collection storages (Lot 14, `docs/lots/14-inventaires/plan.md`, A1).

A storage (`inventory` in the code, the contract and the database) is a physical set
of cards, on a single level: a binder, a box, a drawer. Each owned copy is in exactly
one storage: the key of `card_copy` starts with (`user_id`, `inventory_id`) since R20
(A2), and the stock of an account is the sum of its storages. Decks are not storages:
they draw from one of them (`deck.inventory_id`, A3), and the Collection shows them
as computed zones, without moving anything in the database (P4).

**"Non rangé"** is the reserved storage of each account, of kind `unsorted`: created
by R20 for existing accounts and with each account afterwards
(`app.services.auth.create_account`), it receives every card without a storage, and
all decks draw from it in Lot 14. It is not renamed, changes neither kind nor symbol
and is not deleted; only its notes can be modified (rules of the service,
`app.services.inventories`). A partial unique index guarantees there is only one per
account, on the pattern of "Moi" (`ux_player_is_me`).

What the database guarantees:

* `name` unique per account (`uq_inventory_user_id_name`), on the text trimmed by the
  input schema; the service also compares ignoring case and accents (`fold_text`), as
  for venues and opponents, the database remaining the net of a race;
* an icon and a colour for every storage except "Non rangé", which has none (two
  CHECKs): the server sets those of the kind when creation omits them;
* `uq_inventory_id_user_id`, target of the composite foreign keys of `card_copy` and
  `deck`: neither an entry nor a deck can target another account's storage.

The identifier is never reassigned (`AUTOINCREMENT`, like the Lot 7 tables): a
physically deleted storage may still be designated by an operation queued on another
device, which must then return `not_found` rather than silently target a storage
created since (A7).
"""

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import NEVER_REUSE_IDS, Base, TimestampMixin
from app.models.enums import InventoryColor, InventoryIcon, InventoryKind, enum_column

INVENTORY_NAME_MAX_LENGTH = 80
"""Cap of a storage name, once trimmed (that of an opponent)."""

UNSORTED_INVENTORY_NAME = "Non rangé"
"""Name of the reserved storage. Stored like any other name: a storage created by the
user therefore cannot bear it (uniqueness per account).
"""

DEFAULT_ICON_BY_KIND: dict[InventoryKind, InventoryIcon] = {
    InventoryKind.BINDER: InventoryIcon.NOTEBOOK,
    InventoryKind.BOX: InventoryIcon.PACKAGE,
    InventoryKind.DRAWER: InventoryIcon.DRESSER,
    InventoryKind.OTHER: InventoryIcon.CUBE,
}
"""Icon set by the server when a creation gives none (P2)."""

DEFAULT_INVENTORY_COLOR = InventoryColor.VIOLET
"""Colour set by the server when a creation gives none: that of the accent, so that a
new storage looks like the application.
"""

_UNSORTED = text("kind = 'unsorted'")


class Inventory(Base, TimestampMixin):
    """A storage of an account's collection."""

    __tablename__ = "inventory"
    __table_args__ = (
        # Name unique per account; the service also compares ignoring case and accents.
        UniqueConstraint("user_id", "name"),
        # Target of the composite keys of `card_copy` and `deck` (pattern of
        # `uq_deck_id_user_id`).
        UniqueConstraint("id", "user_id"),
        # A single "Non rangé" per account (pattern of `ux_player_is_me`).
        Index(
            "ux_inventory_unsorted",
            "user_id",
            unique=True,
            sqlite_where=_UNSORTED,
            postgresql_where=_UNSORTED,
        ),
        CheckConstraint(
            "(kind = 'unsorted') = (icon IS NULL)",
            name="icon_iff_not_unsorted",
        ),
        CheckConstraint(
            "(kind = 'unsorted') = (color IS NULL)",
            name="color_iff_not_unsorted",
        ),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"))
    name: Mapped[str] = mapped_column(String(INVENTORY_NAME_MAX_LENGTH))
    kind: Mapped[InventoryKind] = mapped_column(
        enum_column(InventoryKind, "inventory_kind")
    )
    icon: Mapped[InventoryIcon | None] = mapped_column(
        enum_column(InventoryIcon, "inventory_icon")
    )
    color: Mapped[InventoryColor | None] = mapped_column(
        enum_column(InventoryColor, "inventory_color")
    )
    notes: Mapped[str | None] = mapped_column(Text())
