"""Card catalogue: identity, independent of language.

Level 1 of the model (see the Lot 1 report):

* `Card` is **one logical card** as published by the VEKN: a name, a type, a clan, a
  rules text. Imported from the krcg JSON (`static.krcg.org/data/v5/vtes.json`, MIT
  licence), never typed by hand. It carries no language: it is the
  "language-independent card identity" of §6.
* `CardTranslation` carries the localised labels (the `nom_fr` of §6), fed by krcg's
  `i18n` field: today **fr and es on 428 cards** only, those of the sets printed in
  these languages. No row means "no known translation" and the display falls back to
  the English name.
* Ownership is one notch lower, in `app.models.collection` (`CardCopy`), which
  carries the language of the copies (`docs/lots/00-02-socle/decisions.md` (decision
  4)).

Natural key: `vekn_id` (krcg's `id` field, identical to the VEKN identifier). The
name is not enough: several cards share it (vampires of different groups, *advanced*
versions, crypt/library namesakes).
"""

from datetime import date

from sqlalchemy import (
    CheckConstraint,
    Date,
    Float,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base
from app.models.enums import (
    CardCategory,
    CostType,
    DisciplineRequirement,
    PrintOccurrence,
    enum_column,
)
from app.models.reference import (
    Bundle,
    CardSet,
    CardType,
    Clan,
    Discipline,
    Language,
    Sect,
)


class Card(Base):
    """A card of the VEKN catalogue, outside the language dimension."""

    __tablename__ = "card"
    __table_args__ = (
        Index("ix_card_name", "name"),
        # A vampire is not designated by its name alone: "Theo Bell" exists in G2, in G2
        # *advanced* and in G6. The triple is unique over the 1785 crypt cards of the
        # krcg catalogue, but the index stays **non-unique**: a duplicate appearing at
        # krcg must make a shaky import, not a failed one.
        Index("ix_card_name_group_code_advanced", "name", "group_code", "advanced"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    vekn_id: Mapped[int] = mapped_column(unique=True)
    name: Mapped[str] = mapped_column(String(80))
    category: Mapped[CardCategory] = mapped_column(
        enum_column(CardCategory, "card_category")
    )

    clan_id: Mapped[int | None] = mapped_column(ForeignKey("clan.id"))
    sect_id: Mapped[int | None] = mapped_column(ForeignKey("sect.id"))

    # Crypt.
    capacity: Mapped[int | None] = mapped_column()
    group_code: Mapped[str | None] = mapped_column(String(8))
    advanced: Mapped[bool] = mapped_column(default=False)
    title: Mapped[str | None] = mapped_column(String(30))

    # Library. A card has only one cost, of one type. The value stays textual: 25 cards
    # cost "X", which an integer column would lose.
    cost_type: Mapped[CostType | None] = mapped_column(
        enum_column(CostType, "cost_type")
    )
    cost_value: Mapped[str | None] = mapped_column(String(4))
    burn_option: Mapped[bool] = mapped_column(default=False)
    trifle: Mapped[bool] = mapped_column(default=False)
    # Clan and path requirements, as text: krcg gives them as lists of names (at most
    # two clans, one path). Normalising them would cost a link table that nothing in
    # play tracking needs today.
    clan_requirement: Mapped[str | None] = mapped_column(String(120))
    path_requirement: Mapped[str | None] = mapped_column(String(60))
    # How to combine the disciplines listed in `discipline_links` (mono / choice / all).
    # Null for a crypt card or a card with no discipline requirement.
    discipline_requirement: Mapped[DisciplineRequirement | None] = mapped_column(
        enum_column(DisciplineRequirement, "discipline_requirement")
    )
    # Requirement towards the vampire who plays the card (sect, title, capacity…), raw
    # copy of the `Requirement` column of `vteslibmeta.csv` (vtescsv, second source of
    # the import since the Chercher lot): "prince,justicar". Null when the file has no
    # row for the card. Splitting it into required sects and titles is a reading
    # (`vtes_rules.library_requirement`), not a column: the rule "a title implies its
    # sect" is written only once. Twelfth revision.
    library_requirement: Mapped[str | None] = mapped_column(Text())

    # Commun.
    path: Mapped[str | None] = mapped_column(String(60))
    card_text: Mapped[str | None] = mapped_column(Text())
    flavor_text: Mapped[str | None] = mapped_column(Text())
    artist: Mapped[str | None] = mapped_column(String(120))
    banned_on: Mapped[date | None] = mapped_column(Date())
    # Date the card became legal (krcg's `legal` field): before it, the card is printed
    # but not yet playable in a tournament. Null = no information, hence legal. As the
    # krcg list appears after the commercial release, a brand new card may stay null for
    # a while.
    legal_from: Mapped[date | None] = mapped_column(Date())
    # Scan of the card at krcg: the only artwork available for the collection and deck
    # views, and nothing else allows rebuilding it.
    image_url: Mapped[str | None] = mapped_column(String(200))

    clan: Mapped[Clan | None] = relationship()
    sect: Mapped[Sect | None] = relationship()
    type_links: Mapped[list[CardTypeLink]] = relationship(
        back_populates="card",
        cascade="all, delete-orphan",
    )
    discipline_links: Mapped[list[CardDisciplineLink]] = relationship(
        back_populates="card",
        cascade="all, delete-orphan",
    )
    printings: Mapped[list[CardPrinting]] = relationship(
        back_populates="card",
        cascade="all, delete-orphan",
    )
    translations: Mapped[list[CardTranslation]] = relationship(
        back_populates="card",
        cascade="all, delete-orphan",
    )
    types: Mapped[list[CardType]] = relationship(
        secondary="card_type_link",
        viewonly=True,
    )
    disciplines: Mapped[list[Discipline]] = relationship(
        secondary="card_discipline_link",
        viewonly=True,
    )


class CardTypeLink(Base):
    """Card ↔ type link. Many-to-many: a library card may combine several types ("Action
    Modifier / Combat").
    """

    __tablename__ = "card_type_link"

    card_id: Mapped[int] = mapped_column(
        ForeignKey("card.id", ondelete="CASCADE"),
        primary_key=True,
    )
    card_type_id: Mapped[int] = mapped_column(
        ForeignKey("card_type.id"),
        primary_key=True,
    )

    card: Mapped[Card] = relationship(back_populates="type_links")
    card_type: Mapped[CardType] = relationship()


class CardDisciplineLink(Base):
    """Card ↔ discipline link, with the required level.

    `superior` translates the case of krcg codes: "DOM" (superior) versus "dom"
    (inferior). The distinction only exists on crypt cards; library requirements are
    always lower-case, so `superior` is false there, and it is
    `Card.discipline_requirement` that says how to combine them.
    """

    __tablename__ = "card_discipline_link"

    card_id: Mapped[int] = mapped_column(
        ForeignKey("card.id", ondelete="CASCADE"),
        primary_key=True,
    )
    discipline_id: Mapped[int] = mapped_column(
        ForeignKey("discipline.id"),
        primary_key=True,
    )
    superior: Mapped[bool] = mapped_column(default=False)

    card: Mapped[Card] = relationship(back_populates="discipline_links")
    discipline: Mapped[Discipline] = relationship()


class CardPrinting(Base):
    """Presence of a card in a set.

    One row per card × set pair: the krcg catalogue never contains two for the same
    pair, hence a uniqueness that lets no duplicate through (the old key included
    rarity, nullable, which SQLite always considers distinct from itself).

    The *how* of this presence lives in `occurrences`: a card may be both "rare in
    boosters" and "two copies in such a precon" of the same set. The collection does
    not go down to this level: copies are counted by language, not by edition.
    """

    __tablename__ = "card_printing"
    __table_args__ = (UniqueConstraint("card_id", "card_set_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id", ondelete="CASCADE"))
    card_set_id: Mapped[int] = mapped_column(ForeignKey("card_set.id"))
    # Scan of the card as printed in this set: artwork and layout change from one
    # edition to the next.
    image_url: Mapped[str | None] = mapped_column(String(200))

    card: Mapped[Card] = relationship(back_populates="printings")
    card_set: Mapped[CardSet] = relationship()
    occurrences: Mapped[list[CardPrintingOccurrence]] = relationship(
        back_populates="printing",
        cascade="all, delete-orphan",
    )


class CardPrintingOccurrence(Base):
    """How a card appears in a set: booster, precon, promo.

    The columns are mutually exclusive according to `occurrence_type`, as in the
    source:

    * `rarity`: `frequency` (C, U, R, V…) and `multiplier` (average number of copies
      per booster, sometimes 0.5);
    * `precon`: `bundle` and `copies`, that is **the content of a product**: the list
      of rows of a bundle gives card × copies, ready to feed the collection;
    * `single`: `released_on`, for promos and print on demand.

    No uniqueness constraint: the natural key (printing, type, product, frequency,
    date) includes nullable columns, which SQLite holds as always distinct, so the
    constraint would be decorative. The catalogue has no duplicate anyway, and the
    import rewrites the occurrences of a printing as a block.
    """

    __tablename__ = "card_printing_occurrence"
    __table_args__ = (
        CheckConstraint("copies >= 1", name="copies_positive"),
        CheckConstraint("multiplier > 0", name="multiplier_positive"),
        Index("ix_card_printing_occurrence_bundle_id", "bundle_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    card_printing_id: Mapped[int] = mapped_column(
        ForeignKey("card_printing.id", ondelete="CASCADE"),
        index=True,
    )
    occurrence_type: Mapped[PrintOccurrence] = mapped_column(
        enum_column(PrintOccurrence, "print_occurrence")
    )
    # Booster: rarity code as published. Text and not an enumeration, the convention
    # having changed over thirty years of products.
    frequency: Mapped[str | None] = mapped_column(String(4))
    multiplier: Mapped[float | None] = mapped_column(Float())
    bundle_id: Mapped[int | None] = mapped_column(ForeignKey("bundle.id"))
    copies: Mapped[int | None] = mapped_column()
    released_on: Mapped[date | None] = mapped_column(Date())

    printing: Mapped[CardPrinting] = relationship(back_populates="occurrences")
    bundle: Mapped[Bundle | None] = relationship(back_populates="card_occurrences")


class CardTranslation(Base):
    """Localised labels of a card (the `nom_fr` of §6, normalised).

    Fed by krcg's `i18n` field, which covers **fr and es on 428 cards**, those of the
    sets printed in these languages. Coverage will grow with reprints: the Lot 2
    import does *upserts*, and no row means "no known translation", in which case the
    English name of `Card` prevails.
    """

    __tablename__ = "card_translation"

    card_id: Mapped[int] = mapped_column(
        ForeignKey("card.id", ondelete="CASCADE"),
        primary_key=True,
    )
    language_code: Mapped[str] = mapped_column(
        ForeignKey("language.code"),
        primary_key=True,
    )
    name: Mapped[str] = mapped_column(String(120))
    card_text: Mapped[str | None] = mapped_column(Text())
    flavor_text: Mapped[str | None] = mapped_column(Text())
    # Scan of the localised version, when it exists (two thirds of krcg's translations):
    # a French card is not recognised on the English image.
    image_url: Mapped[str | None] = mapped_column(String(200))

    card: Mapped[Card] = relationship(back_populates="translations")
    language: Mapped[Language] = relationship()


class CatalogVersion(Base):
    """Fingerprint of the catalogue as devices download it (Lot 22, R26).

    A single row, written by the import: a device whose copy carries another value
    downloads the catalogue again. No row: nothing was imported since R26.
    """

    __tablename__ = "catalog_version"
    __table_args__ = (CheckConstraint("id = 1", name="single_row"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    version: Mapped[str] = mapped_column(String(64))
