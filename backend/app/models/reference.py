"""Reference tables (closed or semi-closed lists), CLAUDE.md §6.

`Language` deserves a note: the enumeration of languages is **not** frozen
(`docs/lots/00-02-socle/decisions.md` (decision 2): "FR, ES, EN, or other, exact
enumeration to be confirmed"). It is therefore carried by a reference table fed with
starting data by the initial migration, and not by a Python `Enum` or a `CHECK`
constraint: adding a language stays a simple row insert.

Import finding (krcg JSON, see `docs/lots/00-02-socle/decisions.md` (decision 1)):
the catalogue is published in English, with partial translations (fr and es, 428
cards out of 4149). Language is therefore not a property of the catalogue but of the
owned copy (`CardCopy`) and, for localised labels, of `CardTranslation`.
"""

from datetime import date

from sqlalchemy import (
    CheckConstraint,
    Date,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import NEVER_REUSE_IDS, Base


class Language(Base):
    """Language of a card copy (EN, FR, ES, … "other").

    Open list: the initial migration inserts EN/FR/ES plus a catch-all entry `XX`,
    and nothing prevents adding others.
    """

    __tablename__ = "language"

    code: Mapped[str] = mapped_column(String(8), primary_key=True)
    label: Mapped[str] = mapped_column(String(50))
    sort_order: Mapped[int] = mapped_column(default=0)


class Clan(Base):
    """VtES clan (value taken as is from the VEKN catalogue)."""

    __tablename__ = "clan"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(60), unique=True)
    abbrev: Mapped[str | None] = mapped_column(String(10))


class Discipline(Base):
    """VtES discipline.

    `abbrev` is krcg's three-letter code ("ani", "dom"…), whose case encodes the
    level: lower-case = inferior, upper-case = superior. The level is stored on the
    card↔discipline link, not here.
    """

    __tablename__ = "discipline"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(60), unique=True)
    abbrev: Mapped[str | None] = mapped_column(String(10))


class Sect(Base):
    """Sect (Camarilla, Sabbat, Laibon, Independent, Anarch, Imbued).

    Neither the VEKN CSVs nor the krcg JSON expose the sect: for crypt cards, it only
    appears in the card text ("Sabbat.", "Advanced, Independent:"…). Since the
    Chercher lot (P13), the import derives it from this text as VDB does
    (`vtes_rules.crypt_sect`) and fills this table as needed. `Card.sect_id` stays
    nullable: a library card has no sect, and a vampire whose text does not start
    with a known sect is reported by the import rather than guessed.
    """

    __tablename__ = "sect"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40), unique=True)


class CardType(Base):
    """Type of a library (Master, Action, Combat…) or crypt card.

    A library card may carry several types ("Action Modifier / Combat"): the link is
    therefore a many-to-many (`card_type_link`).
    """

    __tablename__ = "card_type"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40), unique=True)


class CardSet(Base):
    """Set / product in which a card was printed.

    Fed by krcg's `expansions.json` (51 entries, which group promos under "Promo" and
    "POD"). The krcg identifier is **not** unique there ("Promo" and "POD" both carry
    `id = 0`), hence the local key `id` and uniqueness on `abbrev`, which is the code
    actually referenced by the printings.
    """

    __tablename__ = "card_set"

    id: Mapped[int] = mapped_column(primary_key=True)
    abbrev: Mapped[str] = mapped_column(String(30), unique=True)
    full_name: Mapped[str | None] = mapped_column(String(120))
    release_date: Mapped[date | None] = mapped_column(Date())
    company: Mapped[str | None] = mapped_column(String(60))
    # Placeholder set (Lot 4, decision D2b): created by the import, a single one for the
    # whole catalogue, to attach a card that krcg would publish without any printing, so
    # that the card can still be entered in the collection. Nothing of the sort exists
    # in the source today. `server_default`: existing rows (and any insert outside the
    # ORM) are `false`.
    is_placeholder: Mapped[bool] = mapped_column(
        default=False,
        server_default=false(),
    )

    bundles: Mapped[list[Bundle]] = relationship(
        back_populates="card_set",
        cascade="all, delete-orphan",
    )


class Bundle(Base):
    """Product sold within a set: preconstructed deck, box…

    It is the unit of purchase. Two uses justify it: knowing which product to buy to
    complete a deck, and adding the content of a product to the collection in one go.
    This content is read from the occurrences of type "precon"
    (`CardPrintingOccurrence`), which give the card and the number of copies.

    Natural key: (set, code). The code is **not unique** across sets ("PV" designates
    Ventrue in three different sets) and it is **empty** for the 14 sets whose single
    precon has no code of its own. Empty rather than null: the uniqueness constraint
    then stays really applied by SQLite.
    """

    __tablename__ = "bundle"
    __table_args__ = (
        UniqueConstraint("card_set_id", "code"),
        CheckConstraint("size >= 1", name="size_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    card_set_id: Mapped[int] = mapped_column(ForeignKey("card_set.id"))
    code: Mapped[str] = mapped_column(String(10), default="")
    name: Mapped[str | None] = mapped_column(String(60))
    # Number of cards announced by the product. Declarative value: for 13 of the 113
    # products, it does not exactly match the sum of the listed copies. Do not use it as
    # a computed total.
    size: Mapped[int | None] = mapped_column()
    release_date: Mapped[date | None] = mapped_column(Date())

    card_set: Mapped[CardSet] = relationship(back_populates="bundles")
    # The content of the product: one row per card, with its number of copies (see
    # `CardPrintingOccurrence`). Class name as a string, resolved by the SQLAlchemy
    # registry: the class lives in `catalog`, which imports this module, and annotating
    # it without quotes would create a cycle.
    card_occurrences: Mapped[list["CardPrintingOccurrence"]] = relationship(  # noqa: F821, UP037
        back_populates="bundle",
        passive_deletes="all",
    )


class Venue(Base):
    """Play venue (club, shop, convention…), the `Lieu` of §6.

    **Private to an account** (Lot 6, P5), although it lives among the reference
    tables: "my club" is something the user enters, not public data. Shared, it would
    make name uniqueness an oracle and let one account rename the venue of others.
    Two accounts may therefore each have their "Le Bar à Dés", with no consequence:
    nothing compares the games of two accounts.
    """

    __tablename__ = "venue"
    __table_args__ = (
        UniqueConstraint("user_id", "name"),
        # Target of the composite keys of `tournament` and `game`.
        UniqueConstraint("id", "user_id"),
        # Identifier never reassigned after a deletion (Lot 7, R11).
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"))
    name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str | None] = mapped_column(String(80))
    notes: Mapped[str | None] = mapped_column(Text())
