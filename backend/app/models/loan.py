"""Card loans (Lot 14b, v2.5, `docs/lots/14b-prets/plan.md`, A1).

Four tables, all private:

1. `Loan`: a loan: its direction (`out`, I lend; `in`, someone lends to me), the
   person in the address book (`player`, D3), the loan date, the expected return date
   (optional, D9) and notes.
2. `LoanLine`: a lent printing (card × language × set) and its quantity. For an
   outgoing loan, its **source** (D4): a storage (`inventory_id`) or a deck
   (`deck_id`), exactly one of the two. For a borrowing, never a storage (D5), and at
   most one deck, the one the borrowed card serves in place of a proxy (D19, step
   A2).
3. `LoanReturn`: a return of a line: a date and a quantity (D6). A line has as many
   as there are days on which it was partly returned, so that what remained on loan
   is known at any past date (C4 of the plan, for D12).
4. `LoanDraft`: a loan being prepared (Lot 23, D15), before its first card is
   confirmed: a loan always has at least one line, so it cannot wait in `loan`. The
   client draws its identifier, which the loan keeps in `draft_id`: the draft is
   deleted when it becomes a loan, and what still designates it leads to the loan.

**What the database guarantees.** A line belongs to the account of its loan and
copies its direction, through a composite foreign key (`loan_id`, `user_id`,
`direction`) to `loan` (`uq_loan_id_user_id_direction`); the direction of a line then
decides its source (`ck_loan_line_source_by_direction`, `ck_loan_line_one_source`):
an outgoing line has exactly one, a borrowing line never has a storage and at most
one deck. The person, the storage and the deck are of the same account (composite
keys to `player`, `inventory` and `deck`). Quantities are positive, the expected
return date does not precede the loan. Deleting a loan (D11) deletes its lines, and a
line its returns (`ON DELETE CASCADE`).

**What remains the service's job** (`app.services.loans`, step B1), because the rule
spans several rows or tables:

* a line lent from a storage draws its unreturned copies from it, like a deck
  (`app.services.stock.allocated_real`): the sum does not exceed the entry's
  `quantity_owned`;
* a line lent from a deck draws nothing more: its copies stay counted in the deck
  (D12). For each deck and each printing, the unreturned copies lent from the deck do
  not exceed the real copies of its line (`quantity - proxy_quantity`). When the line
  drops below that, the surplus moves to a line taken from the storage the deck draws
  from (D14);
* a borrowing line assigned to a deck (D19) takes the place of proxies of the same
  printing in it: on entry, `proxy_quantity` of the deck line drops by its unreturned
  copies, and goes back up by what leaves it (return, deletion, change). Per deck and
  per printing, the unreturned borrowed copies do not exceed the real copies of the
  line (`quantity - proxy_quantity`), and the copies lent from the deck do not exceed
  what remains, the owned real ones; borrowed ones draw nothing from the collection
  (C19 to C23 of the plan, step A2);
* the sum of a line's returns does not exceed its quantity; a return does not precede
  the loan;
* a printing and a source appear only once per loan;
* the person is not the account's "Moi".

The identifier of a loan is never reassigned (`AUTOINCREMENT`, like the Lot 7
tables): a loan deleted on one device may still be designated by an operation queued
on another, which must return `not_found`. Lines and returns are never designated by
their identifier: a line is designated by its printing and source within its loan.
"""

from datetime import date

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import NEVER_REUSE_IDS, Base, TimestampMixin
from app.models.catalog import Card
from app.models.enums import LoanDirection, enum_column


class Loan(Base, TimestampMixin):
    """A card loan, in one direction, with a person of the address book."""

    __tablename__ = "loan"
    __table_args__ = (
        # The person is of the loan's account (pattern of `participation`).
        ForeignKeyConstraint(["player_id", "user_id"], ["player.id", "player.user_id"]),
        # Target of the composite key of `loan_line`, which copies its direction.
        UniqueConstraint("id", "user_id", "direction"),
        # Target of the composite key of `scan` (Lot 23).
        Index("ux_loan_id_user_id", "id", "user_id", unique=True),
        # A prepared loan becomes one loan, whichever device confirms first.
        Index("ux_loan_user_id_draft_id", "user_id", "draft_id", unique=True),
        CheckConstraint(
            "due_on IS NULL OR due_on >= lent_on",
            name="due_on_not_before_lent_on",
        ),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"), index=True)
    # Set at creation, never changed: copied onto each line.
    direction: Mapped[LoanDirection] = mapped_column(
        enum_column(LoanDirection, "loan_direction")
    )
    player_id: Mapped[int] = mapped_column()
    # Calendar dates, without time or time zone, like those of a tournament: the day the
    # cards left, and the day they are due back.
    lent_on: Mapped[date] = mapped_column()
    due_on: Mapped[date | None] = mapped_column()
    notes: Mapped[str | None] = mapped_column(Text())
    # The prepared loan it comes from (Lot 23); null for a loan entered by hand.
    draft_id: Mapped[str | None] = mapped_column(String(36))

    lines: Mapped[list[LoanLine]] = relationship(
        back_populates="loan",
        cascade="all, delete-orphan",
        passive_deletes=True,
        primaryjoin=(
            "and_(Loan.id == LoanLine.loan_id, Loan.user_id == LoanLine.user_id)"
        ),
        foreign_keys="LoanLine.loan_id",
        order_by="LoanLine.id",
    )


class LoanLine(Base):
    """One printing of a loan, its quantity and, for an outgoing loan, its source.

    `user_id` and `direction` are copies of the loan's, guaranteed by the composite
    foreign key: `user_id` serves the drawing sums per account
    (`ix_loan_line_user_id_card_id_language_code_card_set_id`, on the pattern of
    `deck_card`), `direction` the CHECKs of the source. The service sets them on
    every line.

    The foreign keys target the catalogue printing (`card_printing`) and the
    language, like `deck_card`, never `card_copy`: a borrowed card has no collection
    entry, and a line lent from a deck draws from the deck, not directly from an
    entry.
    """

    __tablename__ = "loan_line"
    __table_args__ = (
        ForeignKeyConstraint(
            ["loan_id", "user_id", "direction"],
            ["loan.id", "loan.user_id", "loan.direction"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["card_id", "card_set_id"],
            ["card_printing.card_id", "card_printing.card_set_id"],
        ),
        ForeignKeyConstraint(
            ["inventory_id", "user_id"], ["inventory.id", "inventory.user_id"]
        ),
        ForeignKeyConstraint(["deck_id", "user_id"], ["deck.id", "deck.user_id"]),
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint(
            "inventory_id IS NULL OR deck_id IS NULL",
            name="one_source",
        ),
        # Outgoing: exactly one source (with `one_source`). Borrowing: never a storage,
        # at most the deck it serves (D19, A2).
        CheckConstraint(
            "(direction = 'out' AND (inventory_id IS NOT NULL OR deck_id IS NOT "
            "NULL)) OR (direction = 'in' AND inventory_id IS NULL)",
            name="source_by_direction",
        ),
        # "How much do the loans draw from this printing?": the sum of
        # `stock.allocated_real`, in the order of the `card_copy` key.
        Index(
            "ix_loan_line_user_id_card_id_language_code_card_set_id",
            "user_id",
            "card_id",
            "language_code",
            "card_set_id",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    loan_id: Mapped[int] = mapped_column(index=True)
    # No simple foreign key to `user_account`: the composite one to `loan` implies it,
    # as for `deck_card`.
    user_id: Mapped[int] = mapped_column()
    direction: Mapped[LoanDirection] = mapped_column(
        enum_column(LoanDirection, "loan_direction")
    )
    card_id: Mapped[int] = mapped_column()
    language_code: Mapped[str] = mapped_column(String(8), ForeignKey("language.code"))
    card_set_id: Mapped[int] = mapped_column()
    quantity: Mapped[int] = mapped_column()
    # Source of an outgoing loan (D4): the storage the cards leave from, or the deck
    # that keeps them counted (D12). For a borrowing, never a storage, and the deck the
    # card serves, if any (D19).
    inventory_id: Mapped[int | None] = mapped_column()
    # Indexed: "does this deck have a lent, or borrowed, card?" (D12, D14, D19).
    deck_id: Mapped[int | None] = mapped_column(index=True)

    loan: Mapped[Loan] = relationship(
        back_populates="lines",
        primaryjoin=(
            "and_(LoanLine.loan_id == Loan.id, LoanLine.user_id == Loan.user_id)"
        ),
        foreign_keys="LoanLine.loan_id",
    )
    returns: Mapped[list[LoanReturn]] = relationship(
        back_populates="line",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="LoanReturn.returned_on",
    )
    # Read shortcut to the catalogue, like `DeckCard.card`.
    card: Mapped[Card] = relationship(
        primaryjoin="LoanLine.card_id == Card.id",
        foreign_keys="LoanLine.card_id",
        viewonly=True,
    )


class LoanReturn(Base):
    """A return of a loan line: how many copies, on which day.

    Key (`loan_line_id`, `returned_on`): one return per line and per day, the service
    adding up two returns of the same day. No `user_id`: a return is read through its
    line and enters no per-account sum without it, like `deleted_deck_card`.
    """

    __tablename__ = "loan_return"
    __table_args__ = (CheckConstraint("quantity >= 1", name="quantity_positive"),)

    loan_line_id: Mapped[int] = mapped_column(
        ForeignKey("loan_line.id", ondelete="CASCADE"),
        primary_key=True,
    )
    returned_on: Mapped[date] = mapped_column(primary_key=True)
    quantity: Mapped[int] = mapped_column()

    line: Mapped[LoanLine] = relationship(back_populates="returns")


class LoanDraft(Base, TimestampMixin):
    """A loan being prepared: who, which way and when, while its cards are scanned.

    Key (`user_id`, `id`), as for `scan`: the identifier is a UUID of the client, and
    that of another account reveals nothing. Deleted once it has become a loan, or
    after 7 days without a waiting scan (D26); its waiting scans go with it (D25).
    """

    __tablename__ = "loan_draft"
    __table_args__ = (
        ForeignKeyConstraint(["player_id", "user_id"], ["player.id", "player.user_id"]),
        CheckConstraint(
            "due_on IS NULL OR due_on >= lent_on",
            name="due_on_not_before_lent_on",
        ),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("user_account.id"), primary_key=True
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    direction: Mapped[LoanDirection] = mapped_column(
        enum_column(LoanDirection, "loan_direction")
    )
    player_id: Mapped[int] = mapped_column()
    lent_on: Mapped[date] = mapped_column()
    due_on: Mapped[date | None] = mapped_column()
    notes: Mapped[str | None] = mapped_column(Text())
