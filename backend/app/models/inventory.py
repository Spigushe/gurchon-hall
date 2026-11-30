"""Rangements de la collection (Lot 14, `docs/lots/14-inventaires/plan.md`, A1).

Un rangement (`inventory` dans le code, le contrat et la base) est un ensemble
physique de cartes, à un seul niveau : un classeur, une boîte, un tiroir. Chaque
exemplaire possédé est dans exactement un rangement : la clé de `card_copy`
commence par (`user_id`, `inventory_id`) depuis R20 (A2), et le stock d'un
compte est la somme de ses rangements. Les decks ne sont pas des rangements :
ils puisent dans l'un d'eux (`deck.inventory_id`, A3), et la Collection les
affiche comme des zones calculées, sans rien déplacer en base (P4).

**« Non rangé »** est le rangement réservé de chaque compte, de genre
`unsorted` : créé par R20 pour les comptes existants et avec chaque compte
ensuite (`app.services.auth.create_account`), il reçoit toute carte sans
rangement, et tous les decks y puisent au Lot 14. Il ne se renomme pas, ne
change ni de genre ni de symbole et ne se supprime pas ; seules ses notes se
modifient (règles du service, `app.services.inventories`). Un index unique
partiel garantit qu'il n'y en a qu'un par compte, sur le patron du « Moi »
(`ux_player_is_me`).

Ce que la base garantit :

* `name` unique par compte (`uq_inventory_user_id_name`), sur le texte rogné
  par le schéma d'entrée ; le service compare en plus casse et accents ignorés
  (`fold_text`), comme pour les lieux et les adversaires, la base restant le
  filet d'une course ;
* un pictogramme et une couleur pour tout rangement sauf « Non rangé », qui
  n'en a pas (deux CHECK) : le serveur pose ceux du genre quand la création
  les omet ;
* `uq_inventory_id_user_id`, cible des clés étrangères composites de
  `card_copy` et de `deck` : une entrée ou un deck ne peut viser le rangement
  d'un autre compte.

L'identifiant n'est jamais réattribué (`AUTOINCREMENT`, comme les tables du
Lot 7) : un rangement supprimé physiquement peut encore être désigné par une
opération en file sur un autre appareil, qui doit alors rendre `not_found`
plutôt que viser en silence un rangement créé depuis (A7).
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
"""Plafond du nom d'un rangement, une fois rogné (celui d'un adversaire)."""

UNSORTED_INVENTORY_NAME = "Non rangé"
"""Nom du rangement réservé. Stocké comme un autre nom : un rangement créé par
l'utilisateur ne peut donc pas le porter (unicité par compte)."""

DEFAULT_ICON_BY_KIND: dict[InventoryKind, InventoryIcon] = {
    InventoryKind.BINDER: InventoryIcon.NOTEBOOK,
    InventoryKind.BOX: InventoryIcon.PACKAGE,
    InventoryKind.DRAWER: InventoryIcon.DRESSER,
    InventoryKind.OTHER: InventoryIcon.CUBE,
}
"""Pictogramme posé par le serveur quand une création n'en donne pas (P2)."""

DEFAULT_INVENTORY_COLOR = InventoryColor.VIOLET
"""Couleur posée par le serveur quand une création n'en donne pas : celle de
l'accent, pour qu'un rangement neuf ressemble à l'application."""

_UNSORTED = text("kind = 'unsorted'")


class Inventory(Base, TimestampMixin):
    """Un rangement de la collection d'un compte."""

    __tablename__ = "inventory"
    __table_args__ = (
        # Nom unique par compte ; le service compare aussi sans casse ni accents.
        UniqueConstraint("user_id", "name"),
        # Cible des clés composites de `card_copy` et `deck` (patron de
        # `uq_deck_id_user_id`).
        UniqueConstraint("id", "user_id"),
        # Un seul « Non rangé » par compte (patron de `ux_player_is_me`).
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
