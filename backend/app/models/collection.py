"""Collection and decks: the "copy" level, which carries the language.

Three ideas, in the order they stack up:

1. `CardCopy`: the copies of a **given card, in a given language, from a given set**
   that I own. It is the `Stock` of §6 (composite PK card + language + set since Lot
   4, decision D1): `quantity_owned` counts what I really own. An entry at 0 copies
   stays valid (I sold or lost what I had, the note and the history remain), but it
   is no longer created for the needs of a proxy: a card one does not own does not
   enter the collection. The (card, set) pair must be a real printing of the
   catalogue: a composite foreign key to `card_printing` enforces it (decision D2).
2. `Deck`: a deck I play. It carries `proxy_allowed` (Lot 4): permission to play
   proxies depends on the targeted tournament, not on the card nor on the collection
   entry.
3. `DeckCard`: the **allocation** of copies to a deck. Its foreign keys target the
   catalogue printing (`card_printing`, by card + set) and the language, never
   `card_copy`: a line entirely played as proxy consumes no real copy and therefore
   has no collection entry facing it. It is the service that requires an entry as
   soon as a real copy is consumed. Language and set are part of the key, so one deck
   may contain the same card in several languages
   (`docs/lots/00-02-socle/decisions.md` (decision 4)) and in several printings (Lot
   4).
4. `DeletedDeckCard`: the **frozen** decklist of a deleted deck. Same columns as
   `DeckCard`, and a similar integrity, one notch apart: it points to `card_set`
   where a live line points to `card_printing`, because a frozen decklist must not
   even hold on to the placeholder printing of the import (decision D2c).
5. `DeckVersion` and `DeckVersionCard` (Lot 8): the list of a deck **as it was
   played**, cut by the server when a game designates the deck, as card × total
   quantity. A participation points to its version, so a deck touched up after a
   tournament no longer rewrites the history of that tournament.

**Owner (Lot 6).** `card_copy`, `deck` and `deck_card` carry a `user_id`: a
collection and decks belong to an account. The key of `card_copy` starts with it, so
two accounts each own their entry for the same card, language and set. `deck_card`
keeps a copy of it, constrained by its composite foreign key to `deck (id, user_id)`:
the line cannot belong to another account than its deck, and the match deck line ↔
collection entry becomes again an equality of four columns (`user_id`, card,
language, set) on both sides. `deleted_deck_card` does not need it: it reserves
nothing and is only read through its deck.

**Storage (Lot 14, R20).** A `card_copy` entry is stored in a storage of the account
(`app.models.inventory`), which is part of its key; a non-deleted deck draws from one
storage (`deck.inventory_id`). The match deck line ↔ entry becomes an equality of
five columns, the storage coming from the deck: (`user_id`, `deck.inventory_id`,
card, language, set).

What the schema does **not** say, and remains the job of the validation services
(`regles-vtes` skill): for each account, each storage and each entry of this storage,
the sum of the real copies allocated by the live decks **of this account** that draw
from this storage does not exceed `quantity_owned` (A4 of Lot 14); a deck must
satisfy the five legality rules of §5.
"""

from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.account import UserAccount
from app.models.base import NEVER_REUSE_IDS, Base, TimestampMixin, utcnow
from app.models.catalog import Card, CardPrinting
from app.models.enums import DeckArchetype, DeckStatus, enum_column
from app.models.reference import CardSet, Language
from app.models.types import UtcDateTime


class CardCopy(Base):
    """Owned copies of a card, in one language, for one printing, stored in one storage.

    Key: (account, storage, card, language, set): decision D1 of Lot 4, widened by
    the owner in Lot 6 then by the storage in Lot 14 (A2, R20). No technical key: the
    offline client designates an entry by values it already knows, and the paths stay
    readable (`/stock/{card_id}/{language_code}/{card_set_id}`, the storage as a
    query parameter); the account comes from the session, never from the URL.
    `user_id` is at the **head** of the key, `inventory_id` right after: every read
    of the collection filters first on the account, then on the storage, and the
    primary key then serves as an index. The composite foreign key (`inventory_id`,
    `user_id`) to `inventory` forbids storing an entry in another account's storage;
    no `ondelete`: deleting a storage first pours its entries into "Non rangé" (P6,
    `app.services.inventories.delete_inventory`).

    The composite foreign key to `card_printing` (`card_id`, `card_set_id`), backed
    by the uniqueness `uq_card_printing_card_id_card_set_id`, makes the database
    refuse a copy filed under a set where the card was not printed (decision D2). It
    is a last net: the service checks the printing before writing and returns a
    readable 404. No `ondelete`: a printing used by the stock is not deleted (the
    import deletes nothing, except the unused placeholder printing, decision D2c).
    """

    __tablename__ = "card_copy"
    __table_args__ = (
        ForeignKeyConstraint(
            ["card_id", "card_set_id"],
            ["card_printing.card_id", "card_printing.card_set_id"],
        ),
        ForeignKeyConstraint(
            ["inventory_id", "user_id"],
            ["inventory.id", "inventory.user_id"],
        ),
        CheckConstraint("quantity_owned >= 0", name="quantity_owned_positive"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("user_account.id"),
        primary_key=True,
    )
    # Lot 14 (A2): the storage of the entry, second column of the key.
    inventory_id: Mapped[int] = mapped_column(primary_key=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"), primary_key=True)
    language_code: Mapped[str] = mapped_column(
        ForeignKey("language.code"),
        primary_key=True,
    )
    card_set_id: Mapped[int] = mapped_column(primary_key=True)
    quantity_owned: Mapped[int] = mapped_column(default=0)
    notes: Mapped[str | None] = mapped_column(Text())

    card: Mapped[Card] = relationship()
    language: Mapped[Language] = relationship()
    # Read shortcuts: the printing and its set. `viewonly`, because `card_id` is already
    # written by the `card` relationship; the services set `card_set_id` directly.
    printing: Mapped[CardPrinting] = relationship(
        primaryjoin=(
            "and_(CardCopy.card_id == CardPrinting.card_id, "
            "CardCopy.card_set_id == CardPrinting.card_set_id)"
        ),
        foreign_keys="[CardCopy.card_id, CardCopy.card_set_id]",
        viewonly=True,
    )
    card_set: Mapped[CardSet] = relationship(
        primaryjoin="CardCopy.card_set_id == CardSet.id",
        foreign_keys="CardCopy.card_set_id",
        viewonly=True,
    )
    # Lot 14: the `deck_allocations` relationship (deck lines backed by this entry) is
    # removed. Since R20, a deck line matches the entry (`user_id`, `deck.inventory_id`,
    # card, language, set): the join goes through the deck, which a `viewonly`
    # relationship on columns can no longer express, and no service read it. The
    # allocation sums live in `app.services.stock`.
    user: Mapped[UserAccount] = relationship(viewonly=True)


class Deck(Base, TimestampMixin):
    """A deck built by the player.

    Two-stage life cycle (Lot 2, pass 2), independent of `status`:

    * `archived_at`: the deck is put away: it leaves the default lists and can no
      longer be modified, but keeps its composition and its allocated copies;
    * `deleted_at`: **soft** deletion, only possible from the archive: the row stays
      in the database (the game history keeps its deck) and the allocated copies
      return to stock; the composition migrates from `deck_card` to
      `deleted_deck_card`, which freezes it without reserving anything. The deck
      leaves every list of the API but stays readable by its identifier, read-only,
      with `deleted_at` to show for it.

    **Name and discriminator.** Two decks may bear the same name: nothing forces a
    player to invent a new name at each iteration of the same archetype. What
    distinguishes them is a four-digit discriminator, drawn by the server at creation
    ("Malkavien 2022#8561", like a Discord handle). The (name, discriminator) pair is
    unique among **all decks of one account**, deleted ones included (Lot 6, D2): a
    deleted deck keeps its display identity, and nothing reassigns it in that
    account. Two accounts may each have their "Banu Princes#1234": the display
    identity of a deck is no longer global.

    `uq_deck_id_user_id` is logically redundant with the primary key, but SQLite
    requires a declared unique key for a composite foreign key to target it: it is
    the target of `deck_card` and `participation`, which guarantees that a deck line
    or a participation belongs to the account of the deck.
    """

    __tablename__ = "deck"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "name",
            "discriminator",
            name="uq_deck_user_id_name_discriminator",
        ),
        UniqueConstraint("id", "user_id", name="uq_deck_id_user_id"),
        # Four digits, leading zeros included, "0000" excluded. `GLOB` is specific to
        # SQLite (Postgres equivalent: `discriminator ~ '^[0-9]{4}$'`); the constraint
        # would have to be retranslated in a possible port.
        CheckConstraint(
            "discriminator GLOB '[0-9][0-9][0-9][0-9]' "
            "AND discriminator <> '0000'",
            name="discriminator_format",
        ),
        # Lot 14 (A3): the storage the deck draws from, in the deck's account.
        ForeignKeyConstraint(
            ["inventory_id", "user_id"],
            ["inventory.id", "inventory.user_id"],
        ),
        # A non-deleted deck (archived included) draws from a storage; a deleted deck
        # reserves nothing and has none (Lot 2).
        CheckConstraint(
            "(inventory_id IS NULL) = (deleted_at IS NOT NULL)",
            name="inventory_iff_not_deleted",
        ),
        # "Which decks draw from this storage?": counters of `GET /inventaires` and sum
        # of allocations per storage (A4).
        Index("ix_deck_user_id_inventory_id", "user_id", "inventory_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"))
    name: Mapped[str] = mapped_column(String(120))
    # Drawn by the service, never supplied by the client, and stable on rename.
    discriminator: Mapped[str] = mapped_column(String(4))
    created_on: Mapped[date | None] = mapped_column()
    # Inherited column: since Lot 17 (P11) the status is computed on read
    # (`app.services.decks.attach_status`); this value is neither read nor written by
    # the service. Column and CHECK unchanged, no Alembic revision.
    legacy_status: Mapped[DeckStatus] = mapped_column(
        "status",
        enum_column(DeckStatus, "deck_status"),
        default=DeckStatus.DRAFT,
    )
    # One of the six closed archetypes (Lot 8, P5), or nothing. Free text until R13,
    # which converted the values equal to a code once folded.
    archetype: Mapped[DeckArchetype | None] = mapped_column(
        enum_column(DeckArchetype, "deck_archetype")
    )
    notes: Mapped[str | None] = mapped_column(Text())
    # Permission to play proxies in this deck, chosen according to the targeted
    # tournament (some refuse them, others accept them). The number of proxies stays
    # carried by each line (`DeckCard.proxy_quantity`). `server_default` on top of the
    # Python default: a row inserted outside the ORM (migration, hand-written SQL) gets
    # the same cautious value.
    proxy_allowed: Mapped[bool] = mapped_column(
        default=False,
        server_default=false(),
    )
    archived_at: Mapped[datetime | None] = mapped_column(UtcDateTime())
    deleted_at: Mapped[datetime | None] = mapped_column(UtcDateTime())
    # Identifier of the VDB deck this deck was imported from (Lot 9, P7, A6), or
    # nothing. Set at creation only, never modified: it serves to update the deck from
    # VDB, the address being rebuilt from it. Neither index nor uniqueness: the server
    # never looks a deck up by this field, and two decks linked to the same VDB deck
    # remain possible (two offline devices). The pattern of the identifier is checked by
    # the schema (`app.schemas.vdb.VDB_DECK_ID_PATTERN`), not by a CHECK: R14 adds the
    # column in place, without recreating `deck`.
    vdb_deck_id: Mapped[str | None] = mapped_column(String(64))
    # Storage the deck draws its real copies from (Lot 14, A3, R20), null for a deleted
    # deck. Always "Non rangé" in Lot 14: the service sets it at creation and clears it
    # on deletion; choosing or changing it comes in Lot 15. The lines (`deck_card`)
    # carry no copy of it: the sum of a storage's allocations joins `deck`.
    inventory_id: Mapped[int | None] = mapped_column()

    cards: Mapped[list[DeckCard]] = relationship(
        back_populates="deck",
        cascade="all, delete-orphan",
    )
    frozen_cards: Mapped[list[DeletedDeckCard]] = relationship(
        back_populates="deck",
        cascade="all, delete-orphan",
    )
    # No cascade: a version is designated by the participations that played it, and a
    # deck is only deleted softly. Join on the account, which is not "foreign" here
    # (same pattern as `play.py`): the service sets `user_id` on the version.
    versions: Mapped[list[DeckVersion]] = relationship(
        back_populates="deck",
        order_by="DeckVersion.number",
        primaryjoin=(
            "and_(Deck.id == DeckVersion.deck_id, Deck.user_id == DeckVersion.user_id)"
        ),
        foreign_keys="DeckVersion.deck_id",
        passive_deletes="all",
    )


class DeckCard(Base):
    """Allocation of copies of the collection to a deck.

    `quantity` counts the total number of copies of this card, in this language and
    this printing, present in the deck; `proxy_quantity` says how many of them are
    proxies (hence not backed by a really owned copy).

    **The line does not point to `card_copy`.** A line entirely played as proxy
    (`quantity == proxy_quantity`) consumes no real copy: requiring a collection
    entry to write it made a card one does not own appear in the collection, and made
    this line simply impossible to record
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). The
    foreign keys therefore target what exists independently of the collection: the
    catalogue printing (`card_printing`, on card + set, the same constraint
    `card_copy` carries, decision D2 of Lot 4) and the language. What remains the job
    of the service: a line that consumes a real copy requires a sufficient collection
    entry **of the same account**, and the sum of consumptions does not exceed what
    is owned (`services/stock.py`).

    **`user_id` is a copy of the deck's** (Lot 6). As long as the line pointed to
    `card_copy`, the database linked by itself the deck and the consumed copy; since
    `f3a91c47b2de`, only the equality of keys links them. With the account on the
    line, this equality spans four columns served by an index, without a join to
    `deck` at each sum, and the composite foreign key to `deck (id, user_id)` forbids
    the copy from diverging from the deck. Added through the `Deck.cards`
    relationship, a line receives both columns from its deck.
    """

    __tablename__ = "deck_card"
    __table_args__ = (
        ForeignKeyConstraint(
            ["deck_id", "user_id"],
            ["deck.id", "deck.user_id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["card_id", "card_set_id"],
            ["card_printing.card_id", "card_printing.card_set_id"],
        ),
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint(
            "proxy_quantity >= 0 AND proxy_quantity <= quantity",
            name="proxy_quantity_within_quantity",
        ),
        # "Which decks consume this copy?" is the central query of the stock ↔ decks
        # reconciliation: the PK starts with `deck_id` and does not serve it. The index
        # covers the whole key of `card_copy`, in the order of its primary key: set
        # included since Lot 4, account first since Lot 6. It is through it that the
        # service finds the deck lines backed by a collection entry.
        Index(
            "ix_deck_card_user_id_card_id_language_code_card_set_id",
            "user_id",
            "card_id",
            "language_code",
            "card_set_id",
        ),
    )

    deck_id: Mapped[int] = mapped_column(primary_key=True)
    card_id: Mapped[int] = mapped_column(primary_key=True)
    language_code: Mapped[str] = mapped_column(
        String(8),
        ForeignKey("language.code"),
        primary_key=True,
    )
    card_set_id: Mapped[int] = mapped_column(primary_key=True)
    # Outside the primary key: `deck_id` already designates a single account. No simple
    # foreign key to `user_account`: the composite one to `deck` implies it, since
    # `deck.user_id` carries one.
    user_id: Mapped[int] = mapped_column()
    quantity: Mapped[int] = mapped_column(default=1)
    proxy_quantity: Mapped[int] = mapped_column(default=0)

    deck: Mapped[Deck] = relationship(back_populates="cards")
    # Lot 14: the `card_copy` shortcut is removed, for the reason given on `CardCopy`:
    # the entry of a line is found in the storage of its deck. Read shortcut to the
    # catalogue. No direct foreign key to `card`: integrity already goes through
    # `card_printing`, which references the card.
    card: Mapped[Card] = relationship(
        primaryjoin="DeckCard.card_id == Card.id",
        foreign_keys="DeckCard.card_id",
        viewonly=True,
    )


class DeletedDeckCard(Base):
    """Frozen decklist of a deleted deck.

    On soft deletion, the service copies the `deck_card` lines here then removes the
    live ones. Two intended consequences:

    * the deleted deck keeps track of what it contained, useful for a deck that
      served in a tournament;
    * it consumes nothing any more, so no collection entry stays held by a deck that
      the API no longer shows: the stock service only counts live lines. The foreign
      keys go to `card`, `language` and `card_set`, which are not deleted.

    The set (Lot 4) is copied from the live line and is part of the key, as in
    `deck_card`: a frozen decklist still distinguishes two printings of the same card
    in the same language. It points to `card_set` and not `card_printing`: a frozen
    decklist reserves nothing, and the only printing deletion the import allows
    itself (the placeholder printing, D2c) must not stumble on a deleted deck.

    The columns and `CHECK`s are those of `deck_card`: a frozen decklist stays a
    readable decklist, not a graveyard of dubious values.
    """

    __tablename__ = "deleted_deck_card"
    __table_args__ = (
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint(
            "proxy_quantity >= 0 AND proxy_quantity <= quantity",
            name="proxy_quantity_within_quantity",
        ),
    )

    deck_id: Mapped[int] = mapped_column(
        ForeignKey("deck.id", ondelete="CASCADE"),
        primary_key=True,
    )
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"), primary_key=True)
    language_code: Mapped[str] = mapped_column(
        ForeignKey("language.code"),
        primary_key=True,
    )
    card_set_id: Mapped[int] = mapped_column(
        ForeignKey("card_set.id"),
        primary_key=True,
    )
    quantity: Mapped[int] = mapped_column(default=1)
    proxy_quantity: Mapped[int] = mapped_column(default=0)

    deck: Mapped[Deck] = relationship(back_populates="frozen_cards")
    card: Mapped[Card] = relationship()
    language: Mapped[Language] = relationship()


class DeckVersion(Base):
    """A frozen list of a deck, cut when it is played (Lot 8, P1).

    When a game designates a deck, the server compares the current list to the last
    version of the deck: identical, it reuses it; different, it creates the next one
    (`number` 1, 2, 3…). The participation points to the version. A deck never played
    has no version, and a change that does not go through a game creates none.

    A game may also bring the list played (Lot 20). The list of a version never
    changes; its number may move up by one, when that played list must precede it.

    Two versions are distinguished by the list **card × total quantity**, without
    language, set or proxy (P2): converting a proxy or changing printing does not
    change the deck played. Hence `deck_version_card`, which only keeps these two
    columns.

    Composite key (`deck_id`, `user_id`) to `deck`: the version belongs to the
    account of its deck. The uniqueness (`id`, `deck_id`, `user_id`) serves as the
    target of the composite keys of `participation` and `tournament_deck_version`,
    which thus guarantee that a line only points to the version **of its deck**.
    Identifier never reassigned (`AUTOINCREMENT`), like the Lot 7 tables since R11: a
    client keeps it in its mirror.
    """

    __tablename__ = "deck_version"
    __table_args__ = (
        ForeignKeyConstraint(["deck_id", "user_id"], ["deck.id", "deck.user_id"]),
        UniqueConstraint("deck_id", "number"),
        UniqueConstraint("id", "deck_id", "user_id"),
        CheckConstraint("number >= 1", name="number_positive"),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # No simple foreign key to `user_account`: the composite one to `deck` implies it,
    # as for `deck_card`.
    user_id: Mapped[int] = mapped_column()
    deck_id: Mapped[int] = mapped_column()
    number: Mapped[int] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(
        UtcDateTime(),
        default=utcnow,
        server_default=func.now(),
    )

    deck: Mapped[Deck] = relationship(
        back_populates="versions",
        primaryjoin=(
            "and_(DeckVersion.deck_id == Deck.id, DeckVersion.user_id == Deck.user_id)"
        ),
        foreign_keys="DeckVersion.deck_id",
    )
    cards: Mapped[list[DeckVersionCard]] = relationship(
        back_populates="version",
        cascade="all, delete-orphan",
        order_by="DeckVersionCard.card_id",
    )


class DeckVersionCard(Base):
    """A card of a frozen version, with its total quantity (Lot 8, P2).

    Foreign key to `card` only, like `deleted_deck_card` to `card_set`: a frozen list
    reserves nothing, neither copy nor printing.
    """

    __tablename__ = "deck_version_card"
    __table_args__ = (CheckConstraint("quantity >= 1", name="quantity_positive"),)

    deck_version_id: Mapped[int] = mapped_column(
        ForeignKey("deck_version.id", ondelete="CASCADE"),
        primary_key=True,
    )
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"), primary_key=True)
    quantity: Mapped[int] = mapped_column()

    version: Mapped[DeckVersion] = relationship(back_populates="cards")
    card: Mapped[Card] = relationship()
