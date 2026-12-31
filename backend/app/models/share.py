"""Public links to a decklist (Lot 13, `docs/lots/13-partage/plan.md`).

A link is read without a session, through an opaque eight-character token (`GET
/listes/{token}`), never through the deck identifier, which is sequential. Two kinds
(P1):

* **live** (`live`): follows the deck: the page shows its composition at the time of
  reading, quantities summed per card, languages and sets merged;
* **frozen** (`frozen`): shows the list copied at creation, in `deck_share_card`
  (card × quantity, on the pattern of `deck_version_card`), with the name, archetype
  and notes of that moment (`frozen_*`). A played version of Lot 8 is shared as
  frozen; `deck_version_id` keeps its origin.

**Owner.** `deck_share` carries `user_id`, and its composite foreign key (`deck_id`,
`user_id`) to `deck` forbids a link of one account from designating another's deck.
The row of a deck survives its soft deletion: the frozen link of a deleted deck keeps
its key (P5). The origin of a frozen link goes through a composite key
(`deck_version_id`, `deck_id`, `user_id`) to `deck_version`, like `participation`: a
version **of this deck**, and of this account; null for a live link or for a frozen
one taken from the current list (`MATCH SIMPLE`).

**Token in clear** (P3): a decklist is not a secret, and the owner must be able to
copy their link again later. Eight characters of `[A-Za-z0-9_]`, case included; the
shape is held by a CHECK, uniqueness by the database, the draw by the service
(`secrets.choice`, retry on collision).

What the schema does not say, and remains the service's job: purging is the only way
to revoke; deleting a deck removes its live links and keeps its frozen ones (P5); a
live link carries neither copy nor origin, which the CHECK `frozen_fields_match_kind`
also enforces in the database.
"""

from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import NEVER_REUSE_IDS, Base, utcnow
from app.models.catalog import Card
from app.models.collection import Deck, DeckVersion
from app.models.enums import DeckArchetype, DeckShareKind, enum_column
from app.models.types import UtcDateTime

SHARE_TOKEN_LENGTH = 8
"""Length of a link token (P3): 63⁸ possible tokens."""

SHARE_TOKEN_ALPHABET = (
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_"
)
"""The 63 characters of the token: letters of both cases, digits and `_` (P3). `_`
rather than `-`, which a messaging app may take for a breaking point.
"""

# Eight characters, none outside the alphabet. `GLOB` is case-sensitive and specific to
# SQLite, like the CHECK of the `deck` discriminator (Postgres equivalent: `token ~
# '^[A-Za-z0-9_]{8}$'`).
_TOKEN_FORMAT = (
    f"length(token) = {SHARE_TOKEN_LENGTH} "
    "AND token NOT GLOB '*[^A-Za-z0-9_]*'"
)

# A live link carries neither copy nor origin; a frozen one always has its copied name.
_FROZEN_FIELDS_MATCH_KIND = (
    "(kind = 'live' AND frozen_name IS NULL AND frozen_archetype IS NULL "
    "AND frozen_notes IS NULL AND deck_version_id IS NULL) "
    "OR (kind = 'frozen' AND frozen_name IS NOT NULL)"
)


class DeckShare(Base):
    """A public link to the list of a deck, live or frozen (Lot 13).

    Identifier never reassigned (`AUTOINCREMENT`, see R11): a link is purged
    physically, and purging a selection designates it by its identifier. No
    `updated_at`: a link is not modified, it is created then purged.

    `show_notes` says whether the public page shows the notes (P2, false by default):
    those of the deck for a live link, `frozen_notes` for a frozen one. The username
    is always shown, read at view time.
    """

    __tablename__ = "deck_share"
    __table_args__ = (
        ForeignKeyConstraint(["deck_id", "user_id"], ["deck.id", "deck.user_id"]),
        ForeignKeyConstraint(
            ["deck_version_id", "deck_id", "user_id"],
            ["deck_version.id", "deck_version.deck_id", "deck_version.user_id"],
        ),
        CheckConstraint(_TOKEN_FORMAT, name="token_format"),
        CheckConstraint(_FROZEN_FIELDS_MATCH_KIND, name="frozen_fields_match_kind"),
        # The links of an account (Account screen), and those of a deck (share sheet),
        # which always filter on the account too.
        Index("ix_deck_share_user_id_deck_id", "user_id", "deck_id"),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # No simple foreign key to `user_account`: the composite one to `deck` implies it,
    # as for `deck_version`.
    user_id: Mapped[int] = mapped_column()
    deck_id: Mapped[int] = mapped_column()
    token: Mapped[str] = mapped_column(String(SHARE_TOKEN_LENGTH), unique=True)
    kind: Mapped[DeckShareKind] = mapped_column(
        enum_column(DeckShareKind, "deck_share_kind")
    )
    show_notes: Mapped[bool] = mapped_column(default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(
        UtcDateTime(),
        default=utcnow,
        server_default=func.now(),
    )
    # Copied when a frozen link is created (P2): renaming the deck does not change the
    # page. Null for a live link, which reads the deck.
    frozen_name: Mapped[str | None] = mapped_column(String(120))
    frozen_archetype: Mapped[DeckArchetype | None] = mapped_column(
        enum_column(DeckArchetype, "deck_archetype")
    )
    frozen_notes: Mapped[str | None] = mapped_column(Text())
    # Played version a frozen link comes from (P1), null otherwise.
    deck_version_id: Mapped[int | None] = mapped_column()

    deck: Mapped[Deck] = relationship(
        primaryjoin=(
            "and_(DeckShare.deck_id == Deck.id, DeckShare.user_id == Deck.user_id)"
        ),
        foreign_keys="DeckShare.deck_id",
    )
    deck_version: Mapped[DeckVersion | None] = relationship(
        primaryjoin="DeckShare.deck_version_id == DeckVersion.id",
        foreign_keys="DeckShare.deck_version_id",
        viewonly=True,
    )
    cards: Mapped[list[DeckShareCard]] = relationship(
        back_populates="share",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="DeckShareCard.card_id",
    )


class DeckShareCard(Base):
    """A card of the copied list of a frozen link, with its total quantity.

    Foreign key to `card` only, like `deck_version_card`: a frozen list reserves
    nothing. Deleted with its link (`ON DELETE CASCADE`).
    """

    __tablename__ = "deck_share_card"
    __table_args__ = (CheckConstraint("quantity >= 1", name="quantity_positive"),)

    deck_share_id: Mapped[int] = mapped_column(
        ForeignKey("deck_share.id", ondelete="CASCADE"),
        primary_key=True,
    )
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"), primary_key=True)
    quantity: Mapped[int] = mapped_column()

    share: Mapped[DeckShare] = relationship(back_populates="cards")
    card: Mapped[Card] = relationship()
