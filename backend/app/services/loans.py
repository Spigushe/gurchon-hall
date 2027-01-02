"""Card loans: `/prets` and `loan.*` of `/sync` (Lot 14b, v2.5).

**Step B1: service.** The routes (`app.routers.loans`) and `/sync` (`app.services.sync`)
call these functions. The design is in `docs/lots/14b-prets/plan.md` (“Design
decisions (A1)”, “Case table”), the tests of the case table in
`tests/test_lot14b_loans.py`; the docstrings below fix the order of the checks.

What this module writes, besides the six functions:

* `lent_from_inventory(db, user_id, inventory_id, card_id, language_code, card_set_id,
  *, excluding_loan_id=None) -> int`: the unreturned copies of the lines lent **from
  this storage location** (`loan_line.inventory_id`), which `stock.allocated_real` adds
  to what decks take (C5). Lines lent from a deck are not included: their copies are
  already counted in the deck (D12);
* `lent_from_deck(db, user_id, deck_id, card_id, language_code, card_set_id, *,
  excluding_loan_id=None) -> int`: the unreturned copies lent from the line of this
  deck, which the invariant of C6 bounds by its real copies;
* `release_beyond_deck_line(db, user_id, deck, card_id, language_code, card_set_id) ->
  None`: called by every write that lowers the real copies of a deck line
  (`decks.update_card`, `remove_card`, `reprint_card`, `delete_deck` for all its lines);
  if the line no longer has enough for its lent copies, the surplus moves to a line of
  the same loan taken from the storage location the deck draws from, created or
  increased, the most recent lines first (D14, C7);
* `lent_deck_problems(db, user_id, deck_ids, tournament) -> list[str]`: D12 for games
  and tournaments, through `vtes_rules.lent_deck_issues` (C9); `games` calls it when a
  tournament game is created or modified, `tournaments` when the tier or the dates
  change, and this module on every write that lengthens a loan from a deck (C10).

**Step B2 (D19, D20, D21, D22; C19 to C27 of the plan).** A borrowing line can serve a
deck (`loan_line.deck_id` on an `in` line), in place of proxies of the same printing:

* `borrowed_in_deck(db, user_id, deck_id, card_id, language_code, card_set_id, *,
  excluding_loan_id=None) -> int`: the unreturned copies of the borrowing lines that
  serve this deck line;
* `borrowed_in_inventory_decks(db, user_id, inventory_id, card_id, language_code,
  card_set_id, *, excluding_deck_id=None) -> int`: the same sum over the live decks that
  draw from this storage location, which `stock.allocated_real` removes from what decks
  take (C20);
* `proxy_deck_problems(db, user_id, deck_ids, tournament) -> list[str]`: D20 for games
  and tournaments, through `vtes_rules.proxy_deck_issues` (C25, C26), except for a
  tournament already over (D22).

A borrowing entering a deck lowers `proxy_quantity` of the deck line (`create_loan`,
`update_loan`), its leaving raises it back (`return_loan`, `update_loan`, `delete_loan`,
never refused) and gives `proxy_allowed` back automatically (D21);
`release_beyond_deck_line` first takes out of the deck the borrowed copies the line no
longer holds (C23). The borrowed card counts as **real** for the removal of the Lot 17
permission (D21, which replaces C22): the entry goes through the same decision as every
line write (`decks._status_before_write`, `_drop_proxy_on_completion`, hence the `/sync`
watch).

Elsewhere: `stock.allocated_real` (C5), `players.delete_player` (409 as long as a loan
designates the player, `loan_count` of `PlayerRead`), `inventories.delete_inventory`
(the lines lent from the storage location move to “Non rangé”, like its entries, P6 of
Lot 14), `account_export` (form 5, `loans`, D10).

Scope by account: everything takes `user_id`, without a default value. The loan of
another account returns 404 with the message of an unknown identifier.

Dependencies: `app.services.stock` and `app.services.decks` import this module (C5);
this module only imports `stock` and `decks` inside the functions that need them, so as
not to close the cycle at import time. It does not import `play_checks`, which imports
it.
"""

from collections import Counter
from dataclasses import dataclass
from datetime import UTC, date, datetime

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, selectinload

from app.models import (
    Card,
    CardCopy,
    CardSet,
    Deck,
    DeckCard,
    DeletedDeckCard,
    Game,
    Inventory,
    Loan,
    LoanLine,
    LoanReturn,
    Participation,
    Player,
    Tournament,
)
from app.models.base import utcnow
from app.models.enums import InventoryKind, LoanDirection
from app.schemas.catalog import CardSummary
from app.schemas.loan import (
    LoanCreate,
    LoanLineRead,
    LoanLineWrite,
    LoanRead,
    LoanReturnCreate,
    LoanReturnLine,
    LoanReturnRead,
    LoanUpdate,
)
from app.schemas.refs import PlayerRef
from app.services import catalog, inventories, refs, vtes_rules
from app.services.errors import Cause, ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import commit_or_conflict

# --------------------------------------------------------------------------
# Sums: what loans take
# --------------------------------------------------------------------------


def _returned_quantity():
    """Correlated subquery: copies of a line already returned."""
    return (
        select(func.coalesce(func.sum(LoanReturn.quantity), 0))
        .where(LoanReturn.loan_line_id == LoanLine.id)
        .correlate(LoanLine)
        .scalar_subquery()
    )


def _outstanding_sum(
    db: Session,
    user_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    source,
    excluding_loan_id: int | None,
) -> int:
    """Unreturned copies of the account's lines for this printing and this source
    (condition on `LoanLine`).
    """
    stmt = select(
        func.coalesce(func.sum(LoanLine.quantity - _returned_quantity()), 0)
    ).where(
        LoanLine.user_id == user_id,
        LoanLine.card_id == card_id,
        LoanLine.language_code == language_code,
        LoanLine.card_set_id == card_set_id,
        source,
    )
    if excluding_loan_id is not None:
        stmt = stmt.where(LoanLine.loan_id != excluding_loan_id)
    return int(db.scalar(stmt))


def lent_from_inventory(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_loan_id: int | None = None,
) -> int:
    """Unreturned copies of the lines lent from this storage location (C5)."""
    return _outstanding_sum(
        db,
        user_id,
        card_id,
        language_code,
        card_set_id,
        LoanLine.inventory_id == inventory_id,
        excluding_loan_id,
    )


def lent_from_deck(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_loan_id: int | None = None,
) -> int:
    """Unreturned copies lent from the line of this deck (C6)."""
    return _outstanding_sum(
        db,
        user_id,
        card_id,
        language_code,
        card_set_id,
        and_(LoanLine.deck_id == deck_id, LoanLine.direction == LoanDirection.OUT),
        excluding_loan_id,
    )


# --------------------------------------------------------------------------
# D14: a deck line that drops below its lent copies
# --------------------------------------------------------------------------


def _key_conditions(
    user_id: int, card_id: int, language_code: str, card_set_id: int
) -> tuple:
    return (
        LoanLine.user_id == user_id,
        LoanLine.card_id == card_id,
        LoanLine.language_code == language_code,
        LoanLine.card_set_id == card_set_id,
    )


def _move_to_inventory(
    db: Session, line: LoanLine, quantity: int, inventory_id: int
) -> None:
    """Moves `quantity` unreturned copies of `line` to the line of the same loan taken
    from this storage location, created or increased; `line` decreases by as much and
    disappears if it keeps nothing (its returns stay on it).
    """
    target = db.scalar(
        select(LoanLine).where(
            LoanLine.loan_id == line.loan_id,
            LoanLine.user_id == line.user_id,
            LoanLine.card_id == line.card_id,
            LoanLine.language_code == line.language_code,
            LoanLine.card_set_id == line.card_set_id,
            LoanLine.inventory_id == inventory_id,
        )
    )
    if target is None:
        db.add(
            LoanLine(
                loan_id=line.loan_id,
                user_id=line.user_id,
                direction=line.direction,
                card_id=line.card_id,
                language_code=line.language_code,
                card_set_id=line.card_set_id,
                quantity=quantity,
                inventory_id=inventory_id,
            )
        )
    else:
        target.quantity += quantity
    line.quantity -= quantity
    if line.quantity == 0:
        db.delete(line)
    db.flush()


def _move_off_deck(db: Session, line: LoanLine, quantity: int) -> None:
    """Moves `quantity` unreturned copies of a borrowing line that serves a deck to the
    line of the same borrowing without a deck, created or increased; `line` decreases
    by as much and disappears if it keeps nothing (its returns stay on it, C23).
    """
    target = db.scalar(
        select(LoanLine).where(
            LoanLine.loan_id == line.loan_id,
            LoanLine.user_id == line.user_id,
            LoanLine.card_id == line.card_id,
            LoanLine.language_code == line.language_code,
            LoanLine.card_set_id == line.card_set_id,
            LoanLine.inventory_id.is_(None),
            LoanLine.deck_id.is_(None),
        )
    )
    if target is None:
        db.add(
            LoanLine(
                loan_id=line.loan_id,
                user_id=line.user_id,
                direction=line.direction,
                card_id=line.card_id,
                language_code=line.language_code,
                card_set_id=line.card_set_id,
                quantity=quantity,
            )
        )
    else:
        target.quantity += quantity
    line.quantity -= quantity
    if line.quantity == 0:
        db.delete(line)
    db.flush()


def _recent_first(
    db: Session,
    user_id: int,
    deck: Deck,
    key: tuple[int, str, int],
    direction: LoanDirection,
) -> list[LoanLine]:
    """The loan lines of this direction that touch this deck for this printing, the most
    recent first (loan date descending, then identifier).
    """
    return list(
        db.scalars(
            select(LoanLine)
            .join(
                Loan,
                and_(Loan.id == LoanLine.loan_id, Loan.user_id == LoanLine.user_id),
            )
            .where(
                *_key_conditions(user_id, *key),
                LoanLine.deck_id == deck.id,
                LoanLine.direction == direction,
            )
            .options(selectinload(LoanLine.returns))
            .order_by(Loan.lent_on.desc(), Loan.id.desc(), LoanLine.id.desc())
        ).all()
    )


def _release_surplus(
    db: Session,
    user_id: int,
    deck: Deck,
    key: tuple[int, str, int],
    direction: LoanDirection,
    surplus: int,
) -> None:
    """Takes `surplus` unreturned copies out of the lines of this direction, the most
    recent first: to the deck's storage location for an outgoing loan (D14), out of
    the deck for a borrowing (C23).
    """
    for candidate in _recent_first(db, user_id, deck, key, direction):
        if surplus == 0:
            break
        moved = min(_outstanding(candidate), surplus)
        if moved == 0:
            continue
        loan_id = candidate.loan_id
        if direction is LoanDirection.OUT:
            _move_to_inventory(db, candidate, moved, deck.inventory_id)
        else:
            _move_off_deck(db, candidate, moved)
        db.get(Loan, loan_id).updated_at = utcnow()
        surplus -= moved


def release_beyond_deck_line(
    db: Session,
    user_id: int,
    deck: Deck,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> None:
    """Takes out of the deck line the borrowed then lent copies it no longer covers
    (C23, D14, C7).

    To call after the line is modified (or deleted) and before the commit. Two passes,
    in this order, on the line after the write (`real = quantity - proxy_quantity`, 0 if
    it disappeared):

    1. the borrowed ones keep their place first: if the unreturned copies of the
       borrowing lines that serve this line (`borrowed_in_deck`) exceed `real`, the
       surplus leaves the deck, onto a line of the same borrowing without a deck,
       created or increased, the most recent borrowings first; its returns stay on the
       original line. No proxy is put back: it is the deck line itself that dropped;
    2. then D14, against the **owned** real copies (`real - remaining borrowed`): the
       lines lent from the deck give up the surplus to a line of the same loan taken
       from the deck's storage location, the most recent first.

    Only the unreturned copies move. Does not commit.
    """
    key = (card_id, language_code, card_set_id)
    borrowed = borrowed_in_deck(db, user_id, deck.id, *key)
    lent = lent_from_deck(db, user_id, deck.id, *key)
    if borrowed == 0 and lent == 0:
        return
    db.flush()
    line = db.scalar(
        select(DeckCard).where(
            DeckCard.deck_id == deck.id,
            DeckCard.user_id == user_id,
            DeckCard.card_id == card_id,
            DeckCard.language_code == language_code,
            DeckCard.card_set_id == card_set_id,
        )
    )
    real = 0 if line is None else line.quantity - line.proxy_quantity
    if borrowed > real:
        _release_surplus(db, user_id, deck, key, LoanDirection.IN, borrowed - real)
        borrowed = real
    surplus = lent - (real - borrowed)
    if surplus > 0:
        _release_surplus(db, user_id, deck, key, LoanDirection.OUT, surplus)


# --------------------------------------------------------------------------
# D12: a deck with a lent card, in a championship
# --------------------------------------------------------------------------


def _outstanding(line: LoanLine) -> int:
    return line.quantity - sum(returned.quantity for returned in line.returns)


def _lent_copies_by_deck(
    db: Session, user_id: int, deck_ids: set[int]
) -> dict[int, list[vtes_rules.LentCopies]]:
    """The loan lines taken from these decks, returned or not, with their returns
    (borrowings that serve a deck are not among them: D19).
    """
    rows = db.execute(
        select(LoanLine, Loan.lent_on)
        .join(
            Loan, and_(Loan.id == LoanLine.loan_id, Loan.user_id == LoanLine.user_id)
        )
        .where(
            LoanLine.user_id == user_id,
            LoanLine.deck_id.in_(deck_ids),
            LoanLine.direction == LoanDirection.OUT,
        )
        .options(selectinload(LoanLine.returns))
    )
    lent: dict[int, list[vtes_rules.LentCopies]] = {ident: [] for ident in deck_ids}
    for line, lent_on in rows:
        lent[line.deck_id].append(
            vtes_rules.LentCopies(
                lent_on,
                line.quantity,
                tuple((r.returned_on, r.quantity) for r in line.returns),
            )
        )
    return lent


def _deck_labels(db: Session, user_id: int, deck_ids: set[int]) -> dict[int, str]:
    decks = db.scalars(
        select(Deck).where(Deck.user_id == user_id, Deck.id.in_(deck_ids))
    )
    return {deck.id: f"{deck.name}#{deck.discriminator}" for deck in decks}


def borrowed_in_deck(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_loan_id: int | None = None,
) -> int:
    """Unreturned copies of the borrowing lines that serve the line of this deck for
    this printing (D19, C20); `excluding_loan_id` sets aside a borrowing about to be
    rewritten.

    The deck line counts them among its real ones (`quantity - proxy_quantity`) without
    taking them from the collection: its owned real copies, what it takes from the
    deck's storage location and what it can lend (C6), are `quantity - proxy_quantity -
    borrowed_in_deck`.
    """
    return _outstanding_sum(
        db,
        user_id,
        card_id,
        language_code,
        card_set_id,
        and_(LoanLine.deck_id == deck_id, LoanLine.direction == LoanDirection.IN),
        excluding_loan_id,
    )


def borrowed_in_inventory_decks(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_deck_id: int | None = None,
) -> int:
    """Unreturned copies of the borrowing lines that serve the live decks of the account
    drawing from this storage location, for this printing (D19, C20).

    `stock.allocated_real` removes them from the sum of the real copies of the decks: a
    borrowed card takes nothing from the collection. `excluding_deck_id` follows that of
    `allocated_real`.
    """
    stmt = (
        select(func.coalesce(func.sum(LoanLine.quantity - _returned_quantity()), 0))
        .select_from(LoanLine)
        .join(
            Deck,
            and_(Deck.id == LoanLine.deck_id, Deck.user_id == LoanLine.user_id),
        )
        .where(
            *_key_conditions(user_id, card_id, language_code, card_set_id),
            LoanLine.direction == LoanDirection.IN,
            Deck.inventory_id == inventory_id,
        )
    )
    if excluding_deck_id is not None:
        stmt = stmt.where(Deck.id != excluding_deck_id)
    return int(db.scalar(stmt))


def _today() -> date:
    """The server's UTC day (D22); the only function to replace in a test."""
    return datetime.now(UTC).date()


def _proxy_lines(
    db: Session, user_id: int, deck: Deck
) -> list[vtes_rules.DeckProxyLine]:
    """The lines of a deck for D20, in their current state: live, or frozen for a
    deleted deck, each with the borrowing lines, returned or not, that serve or
    served it (C25).
    """
    line_type = DeletedDeckCard if deck.deleted_at is not None else DeckCard
    rows = db.execute(
        select(LoanLine, Loan.lent_on)
        .join(
            Loan, and_(Loan.id == LoanLine.loan_id, Loan.user_id == LoanLine.user_id)
        )
        .where(
            LoanLine.user_id == user_id,
            LoanLine.deck_id == deck.id,
            LoanLine.direction == LoanDirection.IN,
        )
        .options(selectinload(LoanLine.returns))
    )
    borrowed: dict[tuple, list[vtes_rules.BorrowedCopies]] = {}
    for line, lent_on in rows:
        copies = vtes_rules.BorrowedCopies(
            lent_on,
            line.quantity,
            tuple((r.returned_on, r.quantity) for r in line.returns),
        )
        key = (line.card_id, line.language_code, line.card_set_id)
        borrowed.setdefault(key, []).append(copies)
    return [
        vtes_rules.DeckProxyLine(
            row.proxy_quantity,
            tuple(borrowed.get((row.card_id, row.language_code, row.card_set_id), ())),
        )
        for row in db.scalars(select(line_type).where(line_type.deck_id == deck.id))
    ]


def tournament_is_over(tournament) -> bool:
    """A tournament is over when its last day (`end_date`, failing that `start_date`) is
    strictly before the server's UTC day (D22).
    """
    last = tournament.end_date or tournament.start_date
    return last < _today()


def proxy_deck_problems(
    db: Session, user_id: int, deck_ids, tournament
) -> list[str]:
    """D20 for these decks and this tournament (C25, C26): one message per deck that
    plays a proxy during the tournament, `[]` outside the three championship tiers
    (`vtes_rules.PROXY_FORBIDDEN_TIERS`) and for a tournament already over (D22: no
    retroactive check, the current state of the deck says nothing about what it was
    then).

    `tournament` carries `event_tier`, `start_date` and `end_date`, as for
    `lent_deck_problems`. Each deck is read in its **current state**: its live lines
    (frozen in `deleted_deck_card` for a deleted deck), each as a
    `vtes_rules.DeckProxyLine` with its borrowing lines, returned or not, of the same
    deck and same printing (`BorrowedCopies`: `lent_on` of the loan, quantity, returns).
    The borrowing lines a deleted deck left on its original deck (their returns) count
    like the others. `play_checks.proxy_problems` calls it.
    """
    ids = {ident for ident in deck_ids if ident is not None}
    if not ids or tournament.event_tier not in vtes_rules.PROXY_FORBIDDEN_TIERS:
        return []
    if tournament_is_over(tournament):
        return []
    decks = db.scalars(select(Deck).where(Deck.user_id == user_id, Deck.id.in_(ids)))
    problems: list[Cause] = []
    for deck in sorted(decks, key=lambda found: found.id):
        problems += vtes_rules.proxy_deck_issues(
            tournament.event_tier,
            tournament.start_date,
            tournament.end_date,
            _proxy_lines(db, user_id, deck),
            f"{deck.name}#{deck.discriminator}",
        )
    return problems


def lent_deck_problems(
    db: Session, user_id: int, deck_ids, tournament
) -> list[str]:
    """D12 for these decks and this tournament: one message per deck of which a lent
    line runs during the tournament, `[]` outside the three championship tiers.

    `tournament` carries `event_tier`, `start_date` and `end_date`: a `Tournament` or
    the merged state of a write (`TournamentState`).
    """
    ids = {ident for ident in deck_ids if ident is not None}
    if not ids or tournament.event_tier not in vtes_rules.LENT_DECK_FORBIDDEN_TIERS:
        return []
    lent = _lent_copies_by_deck(db, user_id, ids)
    labels = _deck_labels(db, user_id, ids)
    problems = []
    for deck_id in sorted(ids):
        problems += vtes_rules.lent_deck_issues(
            tournament.event_tier,
            tournament.start_date,
            tournament.end_date,
            lent[deck_id],
            labels.get(deck_id),
        )
    return problems


def _championships_played(
    db: Session, user_id: int, deck_id: int
) -> list[Tournament]:
    """The tournaments of a forbidden tier where **my** line plays this deck."""
    return list(
        db.scalars(
            select(Tournament)
            .join(Game, Game.tournament_id == Tournament.id)
            .join(
                Participation,
                and_(
                    Participation.game_id == Game.id,
                    Participation.user_id == Game.user_id,
                ),
            )
            .join(
                Player,
                and_(
                    Player.id == Participation.player_id,
                    Player.user_id == Participation.user_id,
                ),
            )
            .where(
                Game.user_id == user_id,
                Participation.deck_id == deck_id,
                Player.is_me.is_(True),
                Tournament.event_tier.in_(vtes_rules.LENT_DECK_FORBIDDEN_TIERS),
            )
            .distinct()
            .order_by(Tournament.start_date, Tournament.id)
        )
    )


def _check_recorded_games(
    db: Session,
    user_id: int,
    direction: LoanDirection,
    lent_on: date,
    lines: list[_Line],
) -> None:
    """D12 backwards (C10): no game already recorded plays a source deck in a
    championship while its line runs. 409 otherwise, one reason per deck and per
    tournament, which counts only the lines of the loan being written (C52). A
    borrowing has no source deck: it checks nothing (C26, no backwards D20 check).
    """
    if direction is LoanDirection.IN:
        return
    by_deck: dict[int, list[vtes_rules.LentCopies]] = {}
    for line in lines:
        if line.deck_id is not None:
            by_deck.setdefault(line.deck_id, []).append(
                vtes_rules.LentCopies(lent_on, line.quantity, line.returns)
            )
    if not by_deck:
        return
    labels = _deck_labels(db, user_id, set(by_deck))
    problems = []
    for deck_id, copies in by_deck.items():
        for tournament in _championships_played(db, user_id, deck_id):
            problems += [
                _in_tournament(tournament.name, issue)
                for issue in vtes_rules.lent_deck_issues(
                    tournament.event_tier,
                    tournament.start_date,
                    tournament.end_date,
                    copies,
                    labels.get(deck_id),
                )
            ]
    if problems:
        raise ConflictError.from_causes(problems)


def _in_tournament(tournament_name: str, issue: Cause) -> Cause:
    """The reason of D12, said about a tournament already played."""
    return Cause(
        f"Tournament “{tournament_name}”: {issue}",
        code="tournament_deck_has_lent_cards",
        tournament_name=tournament_name,
        name=issue.params["name"],
        cards_count=issue.params["cards_count"],
    )


# --------------------------------------------------------------------------
# Resolved lines
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class _Line:
    """A loan line whose designations are all resolved."""

    card_id: int
    language_code: str
    card_set_id: int
    quantity: int
    inventory_id: int | None
    deck_id: int | None
    returns: tuple[tuple[date, int], ...]
    lost: bool = False
    """Line of `base_lines` whose designation leads nowhere (D37)."""

    @property
    def returned(self) -> int:
        return sum(count for _, count in self.returns)

    @property
    def outstanding(self) -> int:
        return self.quantity - self.returned

    @property
    def identity(self) -> tuple:
        return (
            self.card_id,
            self.language_code,
            self.card_set_id,
            self.inventory_id,
            self.deck_id,
            self.lost,
        )


def _line_of_row(row: LoanLine) -> _Line:
    return _Line(
        row.card_id,
        row.language_code,
        row.card_set_id,
        row.quantity,
        row.inventory_id,
        row.deck_id,
        tuple((r.returned_on, r.quantity) for r in row.returns),
    )


def _resolve_source(
    db: Session,
    user_id: int,
    line: LoanLineWrite,
    index: int,
    allow_client_ref: bool,
) -> tuple[int | None, Deck | None]:
    """The source of an outgoing loan line: (storage location, deck), one of the two.
    “Non rangé” if nothing is designated; 409 for a deleted deck on a line that still
    has copies out. A fully returned line keeps its deleted deck, on creation as on
    modification.
    """
    where = ("body", "lines", index)
    if line.deck is not None:
        deck = refs.resolve_deck(
            db,
            user_id,
            line.deck,
            allow_client_ref=allow_client_ref,
            loc=(*where, "deck"),
        )
        outstanding = line.quantity - sum(r.quantity for r in line.returns)
        if deck.deleted_at is not None and outstanding > 0:
            raise ConflictError(
                f"Deck {deck.name}#{deck.discriminator} is deleted: it can no "
                "longer lend cards.",
                code="loan_deck_deleted",
                name=f"{deck.name}#{deck.discriminator}",
            )
        return None, deck
    inventory_id = inventories.resolve_ref(
        db,
        user_id,
        line.inventory,
        allow_client_ref=allow_client_ref,
        loc=(*where, "inventory"),
    )
    return inventory_id, None


def _resolve_served_deck(
    db: Session,
    user_id: int,
    line: LoanLineWrite,
    index: int,
    allow_client_ref: bool,
) -> Deck | None:
    """The deck a borrowing line serves (D19), resolved per account (404), or `None`. A
    storage location on a borrowing: 422 (the schema does not see it on modification,
    the direction not being in the body). Whether the deck is deleted or archived is
    only judged when copies enter (C21).
    """
    where = ("body", "lines", index)
    if line.inventory is not None:
        raise InvalidRequestError(
            f"line {index}: a borrowed card does not go into any storage; it can "
            "only serve a deck.",
            code="borrowed_line_with_inventory",
            loc=(*where, "inventory"),
            line_index=index,
        )
    if line.deck is None:
        return None
    return refs.resolve_deck(
        db,
        user_id,
        line.deck,
        allow_client_ref=allow_client_ref,
        loc=(*where, "deck"),
    )


def _resolve_lines(
    db: Session,
    user_id: int,
    direction: LoanDirection,
    lines: list[LoanLineWrite],
    allow_client_ref: bool,
) -> list[_Line]:
    """Language, printing and source of each line; two lines identical once resolved:
    422.
    """
    resolved: list[_Line] = []
    seen: set[tuple] = set()
    for index, line in enumerate(lines):
        code = catalog.normalize_language_code(line.language_code)
        catalog.get_language(db, code)
        catalog.get_printing(db, line.card_id, line.card_set_id)
        if direction is LoanDirection.OUT:
            inventory_id, deck = _resolve_source(
                db, user_id, line, index, allow_client_ref
            )
        else:
            inventory_id, deck = None, _resolve_served_deck(
                db, user_id, line, index, allow_client_ref
            )
        item = _Line(
            line.card_id,
            code,
            line.card_set_id,
            line.quantity,
            inventory_id,
            None if deck is None else deck.id,
            tuple((r.returned_on, r.quantity) for r in line.returns),
        )
        if item.identity in seen:
            raise InvalidRequestError(
                f"line {index}: same card, language, set and source as an earlier "
                "line (once the designations are resolved); add the quantities up "
                "on a single line.",
                code="loan_line_duplicated",
                loc=("body", "lines", index),
                line_index=index,
            )
        seen.add(item.identity)
        resolved.append(item)
    return resolved


def _resolve_player(
    db: Session, user_id: int, ref: PlayerRef, allow_client_ref: bool
) -> Player:
    """The person from the address book; “Moi” does not lend to “Moi” (422)."""
    player = refs.resolve_player(db, user_id, ref, allow_client_ref=allow_client_ref)
    if player.is_me:
        raise InvalidRequestError(
            "You cannot lend to “Me”: choose another person from the address book.",
            code="loan_to_me",
            loc=("body", "player"),
        )
    return player


def _check_dates(lent_on: date, due_on: date | None, lines: list[_Line]) -> None:
    """422: due date or return before the day of the loan (rule of the service, not of
    the schema: a schema refusal would fail the whole `/sync` batch).
    """
    if due_on is not None and due_on < lent_on:
        raise InvalidRequestError(
            "The expected return date is before the day of the loan.",
            code="loan_due_before_lent",
            loc=("body", "due_on"),
        )
    for index, line in enumerate(lines):
        if any(returned_on < lent_on for returned_on, _ in line.returns):
            raise InvalidRequestError(
                "A return is before the day of the loan.",
                code="loan_return_before_lent",
                loc=("body", "lines", index, "returns"),
            )


def _check_draw(
    db: Session,
    user_id: int,
    direction: LoanDirection,
    lines: list[_Line],
    loan_id: int | None,
) -> None:
    """The draw on the final state (409), leaving out what this loan took before: source
    storage location free enough, deck line with enough owned real copies not lent
    (C20: a borrowed card is not lent). A borrowing takes nothing from the
    collection; what it takes from the proxies of a deck is checked separately
    (`_check_borrowing`).
    """
    from app.services import stock  # cycle: stock imports this module (C5)

    if direction is LoanDirection.IN:
        return
    for line in lines:
        wanted = line.outstanding
        if wanted == 0:
            continue
        key = (line.card_id, line.language_code, line.card_set_id)
        if line.inventory_id is not None:
            copy = db.get(CardCopy, (user_id, line.inventory_id, *key))
            owned = 0 if copy is None else copy.quantity_owned
            taken = stock.allocated_real(
                db, user_id, line.inventory_id, *key, excluding_loan_id=loan_id
            )
            if wanted > owned - taken:
                raise ConflictError(
                    f"Not enough available copies: {wanted} to lend, "
                    f"{max(owned - taken, 0)} available in this storage out of "
                    f"{owned} owned (the rest is played in decks or already lent).",
                    code="loan_inventory_copies_insufficient",
                    requested_count=wanted,
                    available_count=max(owned - taken, 0),
                    owned_count=owned,
                )
        elif line.deck_id is not None:
            deck_line = db.get(DeckCard, (line.deck_id, *key))
            possessed = 0
            if deck_line is not None:
                possessed = (
                    deck_line.quantity
                    - deck_line.proxy_quantity
                    - borrowed_in_deck(db, user_id, line.deck_id, *key)
                )
            already = lent_from_deck(
                db, user_id, line.deck_id, *key, excluding_loan_id=loan_id
            )
            if wanted + already > possessed:
                raise ConflictError(
                    f"The deck only has {max(possessed - already, 0)} real owned "
                    "copy(ies) of this card that are not lent (a borrowed card "
                    f"cannot be lent): {wanted} requested.",
                    code="loan_deck_copies_insufficient",
                    available_count=max(possessed - already, 0),
                    requested_count=wanted,
                )


# --------------------------------------------------------------------------
# D37: a `loan.update` with a base only rewrites what the gesture changed
# --------------------------------------------------------------------------

_LineKey = tuple  # `_Line.identity` : (carte, langue, extension, source, perdue)


def _value(line: _Line | None) -> tuple | None:
    """The value of a line: quantity and returns, unordered; `None` for “no line”."""
    return None if line is None else (line.quantity, tuple(sorted(line.returns)))


def merge_loan_lines(
    base: list[_Line], target: list[_Line], current: list[_Line]
) -> tuple[list[_Line], list[_LineKey]]:
    """Line-by-line merge of D37, on resolved lines: (merge, conflicts).

    `base` is the state the client started from, `target` what it wants, `current` the
    server state. A line with the same value in `base` and `target` keeps the server's
    version; a line changed, added or removed takes that of `target` if the server still
    has that of `base`, or already that of `target`. A line only the server has is kept.
    A key repeated in `base`, or a lost base line, is in conflict.

    The merge follows the order of `target` then that of `current`; the conflicts, the
    order of first appearance in `base` then in `target`. The merge only makes sense
    without conflicts. Twin: `mergeLoanLines` (`loanDeck.ts`), on
    `tests/fixtures/loan_merge_cases.json`.
    """
    before = {line.identity: line for line in base}
    wanted = {line.identity: line for line in target}
    server = {line.identity: line for line in current}
    seen = Counter(line.identity for line in base)
    kept: dict[_LineKey, _Line | None] = {}
    conflicts: list[_LineKey] = []
    for key in dict.fromkeys([*before, *wanted]):
        old, new, now = before.get(key), wanted.get(key), server.get(key)
        broken = seen[key] > 1 or (old is not None and old.lost)
        if not broken and _value(old) == _value(new):
            kept[key] = now
        elif not broken and _value(now) in (_value(old), _value(new)):
            kept[key] = new
        else:
            conflicts.append(key)
    merged = [line for key in wanted if (line := kept.get(key)) is not None]
    merged += [line for key, line in server.items() if key not in {*before, *wanted}]
    return merged, conflicts


def _base_line(
    db: Session,
    user_id: int,
    direction: LoanDirection,
    line: LoanLineWrite,
    index: int,
    allow_client_ref: bool,
) -> _Line:
    """A line of `base_lines` resolved. It describes a state and requests nothing: no
    catalogue check, nor refusal of a deleted deck. A designation that leads nowhere
    (or a storage location on a borrowing) makes it `lost`, instead of a 404.
    """
    where = ("body", "base_lines", index)
    inventory_id = deck_id = None
    lost = direction is LoanDirection.IN and line.inventory is not None
    try:
        if lost:
            pass
        elif line.deck is not None:
            deck_id = refs.resolve_deck(
                db,
                user_id,
                line.deck,
                allow_client_ref=allow_client_ref,
                loc=(*where, "deck"),
            ).id
        elif direction is LoanDirection.OUT:
            inventory_id = inventories.resolve_ref(
                db,
                user_id,
                line.inventory,
                allow_client_ref=allow_client_ref,
                loc=(*where, "inventory"),
            )
    except (NotFoundError, refs.UnresolvedClientRef):
        lost = True
    return _Line(
        line.card_id,
        catalog.normalize_language_code(line.language_code),
        line.card_set_id,
        line.quantity,
        inventory_id,
        deck_id,
        tuple((r.returned_on, r.quantity) for r in line.returns),
        lost,
    )


def _changed_line(db: Session, user_id: int, key: _LineKey) -> Cause:
    """“{card} ({language} · {set}), {source}”; the base not being checked against the
    catalogue, an unknown card or set is named by its identifier.
    """
    card_id, code, card_set_id = key[:3]
    inventory_id, deck_id, lost = key[3:]
    card = db.get(Card, card_id)
    card_set = db.get(CardSet, card_set_id)
    card_name = None if card is None else card.name
    abbrev = None if card_set is None else card_set.abbrev
    head = (
        f"Changed line: {card_name or f'card {card_id}'} "
        f"({code} · {abbrev or f'set {card_set_id}'})"
    )
    if lost:
        return Cause(
            f"{head}, source not found.",
            code="loan_line_changed_source_lost",
            card_name=card_name,
            card_id=card_id,
            language_code=code,
            card_set_abbrev=abbrev,
            card_set_id=card_set_id,
        )
    if deck_id is not None:
        deck_name = _deck_labels(db, user_id, {deck_id})[deck_id]
        return Cause(
            f"{head}, deck {deck_name}.",
            code="loan_line_changed_deck",
            card_name=card_name,
            card_id=card_id,
            language_code=code,
            card_set_abbrev=abbrev,
            card_set_id=card_set_id,
            deck_name=deck_name,
        )
    if inventory_id is None:
        return Cause(
            f"{head}, no deck.",
            code="loan_line_changed_no_deck",
            card_name=card_name,
            card_id=card_id,
            language_code=code,
            card_set_abbrev=abbrev,
            card_set_id=card_set_id,
        )
    inventory = db.get(Inventory, inventory_id)
    if inventory.kind is InventoryKind.UNSORTED:
        return Cause(
            f"{head}, Unsorted.",
            code="loan_line_changed_unsorted",
            card_name=card_name,
            card_id=card_id,
            language_code=code,
            card_set_abbrev=abbrev,
            card_set_id=card_set_id,
        )
    return Cause(
        f"{head}, storage {inventory.name}.",
        code="loan_line_changed_inventory",
        card_name=card_name,
        card_id=card_id,
        language_code=code,
        card_set_abbrev=abbrev,
        card_set_id=card_set_id,
        inventory_name=inventory.name,
    )


def _loan_changed(db: Session, user_id: int, keys: list[_LineKey]) -> ConflictError:
    """The refusal of D37, without line breaks (C49): the sentence of the refusal, then
    one reason per line that changed.
    """
    head = Cause(
        "This loan has changed since this edit was prepared, for example through "
        "a return entered on another device. Nothing is written: reread the loan "
        "in “My loans” and make the edit again.",
        code="loan_changed",
    )
    lines = [_changed_line(db, user_id, key) for key in keys]
    return ConflictError.from_causes(lines, sep=" ", context=head)


def _lines_after_update(
    db: Session,
    user_id: int,
    loan: Loan,
    payload: LoanUpdate,
    allow_client_ref: bool,
) -> list[_Line]:
    """The lines of the loan after the modification: unchanged without `lines`, `lines`
    without `base_lines`, their merge with those of the server otherwise (409 on a
    conflict, or if the merge would leave no line).
    """
    current = [_line_of_row(row) for row in loan.lines]
    if "lines" not in payload.model_fields_set:
        return current
    target = _resolve_lines(
        db, user_id, loan.direction, payload.lines, allow_client_ref
    )
    if "base_lines" not in payload.model_fields_set:
        return target
    base = [
        _base_line(db, user_id, loan.direction, line, index, allow_client_ref)
        for index, line in enumerate(payload.base_lines)
    ]
    merged, conflicts = merge_loan_lines(base, target, current)
    if not merged:
        # A loan without a line does not exist: lines gone elsewhere refuse.
        server = {line.identity for line in current}
        conflicts = conflicts or [
            line.identity for line in base if line.identity not in server
        ]
    if conflicts:
        raise _loan_changed(db, user_id, conflicts)
    return merged


# --------------------------------------------------------------------------
# D19, D21: a borrowed card takes the place of a proxy in a deck
# --------------------------------------------------------------------------

_DeckKey = tuple[int, int, str, int]  # (deck, carte, langue, extension)


def _borrowing_changes(
    direction: LoanDirection, old: list[_Line], new: list[_Line]
) -> dict[_DeckKey, int]:
    """Per deck line, what the write changes to the unreturned copies served: positive
    on entry (proxies go down), negative on exit (they go back up). Empty for an
    outgoing loan.
    """
    if direction is LoanDirection.OUT:
        return {}
    delta: Counter = Counter()
    for sign, lines in ((1, new), (-1, old)):
        for line in lines:
            if line.deck_id is not None:
                key = (line.deck_id, line.card_id, line.language_code, line.card_set_id)
                delta[key] += sign * line.outstanding
    return {key: change for key, change in delta.items() if change}


def _check_borrowing(db: Session, user_id: int, changes: dict[_DeckKey, int]) -> None:
    """409 if an entry has nowhere to go (C19): deleted or archived deck, printing
    absent from the deck, or fewer proxies than copies. An exit is never refused
    (C21).
    """
    for (deck_id, *key), change in changes.items():
        if change <= 0:
            continue
        deck = db.get(Deck, deck_id)
        name = f"{deck.name}#{deck.discriminator}"
        if deck.deleted_at is not None:
            raise ConflictError(
                f"Deck {name} is deleted: it is no longer in use.",
                code="borrowing_deck_deleted",
                name=name,
            )
        if deck.archived_at is not None:
            raise ConflictError(
                f"Deck {name} is archived: unarchive it before putting a borrowed "
                "card in it.",
                code="borrowing_deck_archived",
                name=name,
            )
        deck_line = db.get(DeckCard, (deck_id, *key))
        proxies = 0 if deck_line is None else deck_line.proxy_quantity
        if change > proxies:
            raise ConflictError(
                f"Deck {name} only has {proxies} proxy(ies) of this printing to "
                f"replace: {change} borrowed card(s) requested.",
                code="borrowing_proxies_insufficient",
                name=name,
                proxies_count=proxies,
                requested_count=change,
            )


def _apply_borrowing(
    db: Session, user_id: int, changes: dict[_DeckKey, int]
) -> None:
    """Lowers or raises `proxy_quantity` of the deck lines touched, one decision per
    deck (C20, C21, D21).

    A borrowing entering goes through the Lot 17 decision like every line write: the
    borrowed card counts as real, a deck made “Complete” loses `proxy_allowed` (under
    `/sync`, it is `settle_proxy_watch` that decides, on the result of the batch). An
    exit, which puts a proxy back, gives `proxy_allowed` back automatically, without
    refusal. No commit.
    """
    from app.services import decks  # cycle: decks imports this module

    by_deck: dict[int, list[tuple[tuple, int]]] = {}
    for (deck_id, *key), change in changes.items():
        by_deck.setdefault(deck_id, []).append((tuple(key), change))
    for deck_id, items in by_deck.items():
        deck = db.get(Deck, deck_id)
        before = decks._status_before_write(db, deck)
        for key, change in items:
            deck_line = db.get(DeckCard, (deck_id, *key))
            if deck_line is None:
                continue
            deck_line.proxy_quantity -= change
            if change < 0:
                deck.proxy_allowed = True
        deck.updated_at = utcnow()
        decks._drop_proxy_on_completion(db, deck, before)


# --------------------------------------------------------------------------
# Lecture
# --------------------------------------------------------------------------

_LOAD = (
    selectinload(Loan.lines).options(
        selectinload(LoanLine.returns),
        selectinload(LoanLine.card).joinedload(Card.clan),
    ),
)


def _not_found(loan_id: int) -> NotFoundError:
    return NotFoundError(
        f"Loan {loan_id} not found.", code="loan_not_found", loan_id=loan_id
    )


def _load(db: Session, user_id: int, loan_id: int) -> Loan:
    """The account's loan with its lines, their returns and their cards, reread from the
    database; 404 otherwise, with the message of an unknown identifier.
    """
    loan = db.scalar(
        select(Loan)
        .where(Loan.id == loan_id, Loan.user_id == user_id)
        .options(*_LOAD)
        .execution_options(populate_existing=True)
    )
    if loan is None:
        raise _not_found(loan_id)
    return loan


def _read_line(line: LoanLine) -> LoanLineRead:
    return LoanLineRead(
        card_id=line.card_id,
        language_code=line.language_code,
        card_set_id=line.card_set_id,
        quantity=line.quantity,
        inventory_id=line.inventory_id,
        deck_id=line.deck_id,
        returned_quantity=sum(r.quantity for r in line.returns),
        returns=[
            LoanReturnRead(returned_on=r.returned_on, quantity=r.quantity)
            for r in line.returns
        ],
        card=None if line.card is None else CardSummary.model_validate(line.card),
    )


def _read(loan: Loan) -> LoanRead:
    return LoanRead(
        id=loan.id,
        direction=loan.direction,
        player_id=loan.player_id,
        lent_on=loan.lent_on,
        due_on=loan.due_on,
        notes=loan.notes,
        lines=[_read_line(line) for line in loan.lines],
        draft_id=loan.draft_id,
        created_at=loan.created_at,
        updated_at=loan.updated_at,
    )


def _list_key(loan: Loan) -> tuple:
    running = any(_outstanding(line) > 0 for line in loan.lines)
    return (
        loan.direction is LoanDirection.IN,
        not running,
        -loan.lent_on.toordinal(),
        -loan.id,
    )


def list_loans(db: Session, user_id: int) -> list[LoanRead]:
    """All the loans of the account, lines and returns included: outgoing loans then
    borrowings, and in each direction those running before those returned, by loan
    date descending then identifier descending (C12).
    """
    found = db.scalars(
        select(Loan)
        .where(Loan.user_id == user_id)
        .options(*_LOAD)
        .execution_options(populate_existing=True)
    ).all()
    return [_read(loan) for loan in sorted(found, key=_list_key)]


def get_loan(db: Session, user_id: int, loan_id: int) -> LoanRead:
    """A loan of the account; 404 otherwise."""
    return _read(_load(db, user_id, loan_id))


# --------------------------------------------------------------------------
# Writing
# --------------------------------------------------------------------------

def _write_conflict() -> ConflictError:
    return ConflictError(
        "The loan contradicts existing data.", code="loan_write_conflict"
    )


def _add_lines(
    db: Session, loan: Loan, lines: list[_Line], *, direction: LoanDirection
) -> None:
    for line in lines:
        db.add(
            LoanLine(
                loan_id=loan.id,
                user_id=loan.user_id,
                direction=direction,
                card_id=line.card_id,
                language_code=line.language_code,
                card_set_id=line.card_set_id,
                quantity=line.quantity,
                inventory_id=line.inventory_id,
                deck_id=line.deck_id,
                returns=[
                    LoanReturn(returned_on=returned_on, quantity=count)
                    for returned_on, count in line.returns
                ],
            )
        )


def create_loan(
    db: Session,
    user_id: int,
    payload: LoanCreate,
    *,
    allow_client_ref: bool = False,
) -> LoanRead:
    """Creates a loan, in one block. Checks, all before the first write:

    1. the person (`refs.resolve_player`): 404, `unresolved_client_ref`, 422 for an
       online `client_ref`; “Moi”: 422 (`InvalidRequestError`);
    2. the dates: `due_on` before `lent_on`, or a return before `lent_on`: 422;
    3. each line: normalised language (`catalog.normalize_language_code`), language then
       printing (404); source: storage location resolved per account
       (`inventories.resolve_ref`, “Non rangé” if omitted for an outgoing loan), deck
       resolved per account (`refs.resolve_deck`, 404) then not deleted if the line
       still has copies out (409); two lines of the same printing and same source once
       resolved: 422;
    4. the draw, on the final state: for a line taken from a storage location, its
       unreturned copies plus what decks and other loans already take do not exceed the
       entry (409); for a line taken from a deck, its unreturned copies plus those
       already lent from the same line do not exceed its real copies (409); a borrowing
       takes nothing;
    5. D12 backwards: no recorded game plays a source deck in a tournament of a
       forbidden tier while the line runs (409).

    Then writes the loan, its lines (`user_id` and `direction` copied) and their
    returns, commits (`commit_or_conflict`) and returns the reread loan.

    **Step B2 (D19, C19, C20).** A borrowing line can designate a deck (`deck`): at
    point 3, deck resolved per account (404), then neither deleted nor archived (409);
    at point 4, the deck line of the same printing exists and its `proxy_quantity`
    covers the unreturned copies of the borrowing line, all lines of the loan combined
    for this deck and this printing (409 otherwise). On writing, `proxy_quantity` of the
    deck line goes down by as much and `deck.updated_at` changes; the borrowed card
    counts as real, so the deck the entry makes “Complete” loses `proxy_allowed` like
    any completed deck (D21, which replaces C22; in a `/sync` batch,
    `settle_proxy_watch` decides at the end of the batch). No D20 check (C26).
    """
    player = _resolve_player(db, user_id, payload.player, allow_client_ref)
    lines = _resolve_lines(
        db, user_id, payload.direction, payload.lines, allow_client_ref
    )
    _check_dates(payload.lent_on, payload.due_on, lines)
    _check_draw(db, user_id, payload.direction, lines, None)
    changes = _borrowing_changes(payload.direction, [], lines)
    _check_borrowing(db, user_id, changes)
    _check_recorded_games(db, user_id, payload.direction, payload.lent_on, lines)

    loan = Loan(
        user_id=user_id,
        direction=payload.direction,
        player_id=player.id,
        lent_on=payload.lent_on,
        due_on=payload.due_on,
        notes=payload.notes,
    )
    db.add(loan)
    db.flush()
    _add_lines(db, loan, lines, direction=payload.direction)
    _apply_borrowing(db, user_id, changes)
    commit_or_conflict(db, _write_conflict())
    return get_loan(db, user_id, loan.id)


def update_loan(
    db: Session,
    user_id: int,
    loan_id: int,
    payload: LoanUpdate,
    *,
    allow_client_ref: bool = False,
) -> LoanRead:
    """Partial modification. The loan (404), then the checks of `create_loan` on the
    merged state: person if supplied, merged dates (including existing returns if
    only `lent_on` changes), and if `lines` is supplied, each line and the draw
    **leaving out what this loan took before** (`excluding_loan_id`), D12 included.
    `lines` replaces all the lines and their returns; without `lines`, only the
    fields of the loan change, but a backdated `lent_on` replays D12.

    **Step B2 (D19, C19, C21).** On a borrowing, a storage location on a line: 422
    (`InvalidRequestError`, the direction not being in the body). Per deck and per
    printing, the difference between the unreturned copies the new lines put there and
    those the old ones held there: an increase is checked as on creation (live and not
    archived deck, enough proxies, 409) and lowers `proxy_quantity`; a decrease raises
    it back, never refused, even on an archived deck, and gives `proxy_allowed` back
    automatically (D21).

    **D37 (v2.5.1).** With `base_lines`, the state checked and written is not `lines`
    but its line-by-line merge with the server's lines (`merge_loan_lines`), made after
    `lines` is resolved and before the checks above; a conflict (409) writes nothing of
    the patch.
    """
    loan = _load(db, user_id, loan_id)
    fields = payload.model_fields_set
    player_id = loan.player_id
    if "player" in fields:
        player_id = _resolve_player(db, user_id, payload.player, allow_client_ref).id
    lent_on = payload.lent_on if "lent_on" in fields else loan.lent_on
    due_on = payload.due_on if "due_on" in fields else loan.due_on
    replaced = "lines" in fields
    lines = _lines_after_update(db, user_id, loan, payload, allow_client_ref)
    _check_dates(lent_on, due_on, lines)
    changes: dict[_DeckKey, int] = {}
    if replaced:
        _check_draw(db, user_id, loan.direction, lines, loan.id)
        changes = _borrowing_changes(
            loan.direction, [_line_of_row(row) for row in loan.lines], lines
        )
        _check_borrowing(db, user_id, changes)
    if replaced or "lent_on" in fields:
        _check_recorded_games(db, user_id, loan.direction, lent_on, lines)

    loan.player_id = player_id
    loan.lent_on = lent_on
    loan.due_on = due_on
    if "notes" in fields:
        loan.notes = payload.notes
    if replaced:
        for old in list(loan.lines):
            db.delete(old)
        db.flush()
        _add_lines(db, loan, lines, direction=loan.direction)
        _apply_borrowing(db, user_id, changes)
    loan.updated_at = utcnow()
    commit_or_conflict(db, _write_conflict())
    return get_loan(db, user_id, loan_id)


def _find_line(
    db: Session,
    user_id: int,
    loan: Loan,
    row: LoanReturnLine,
    index: int,
    allow_client_ref: bool,
) -> LoanLine:
    """The line of the loan a return line designates (printing and source, “Non rangé”
    if omitted on an outgoing loan); 404 otherwise.
    """
    code = catalog.normalize_language_code(row.language_code)
    inventory_id = deck_id = None
    where = ("body", "lines", index)
    if row.deck is not None:
        deck_id = refs.resolve_deck(
            db,
            user_id,
            row.deck,
            allow_client_ref=allow_client_ref,
            loc=(*where, "deck"),
        ).id
    elif loan.direction is LoanDirection.OUT:
        inventory_id = inventories.resolve_ref(
            db,
            user_id,
            row.inventory,
            allow_client_ref=allow_client_ref,
            loc=(*where, "inventory"),
        )
    for line in loan.lines:
        if (
            line.card_id,
            line.language_code,
            line.card_set_id,
            line.inventory_id,
            line.deck_id,
        ) == (row.card_id, code, row.card_set_id, inventory_id, deck_id):
            return line
    raise NotFoundError(
        f"Loan {loan.id} has no line for card {row.card_id} in {code} (set "
        f"{row.card_set_id}) with this source.",
        code="loan_line_not_found",
        loan_id=loan.id,
        card_id=row.card_id,
        language_code=code,
        card_set_id=row.card_set_id,
    )


def return_loan(
    db: Session,
    user_id: int,
    loan_id: int,
    payload: LoanReturnCreate,
    *,
    allow_client_ref: bool = False,
) -> LoanRead:
    """Adds a return to each designated line, in one block.

    The loan (404); `returned_on` before `lent_on`: 422; each line, designated by its
    printing (normalised language) and its resolved source (“Non rangé” if omitted on an
    outgoing loan): 404 if the loan does not have that line, 409 if the quantity exceeds
    what is still running. A return of the same day on the same line is increased,
    otherwise created. No D12 check: a return only shortens the loan.

    **Step B2 (D19, C21, C24).** A borrowing line that serves a deck is designated by
    that deck (`deck`), like a line lent from a deck: it is the “Return” of the deck
    line. The returned copies become proxies again there (`proxy_quantity` goes back up
    by as much, `deck.updated_at` changes), on an archived deck as on any other, and
    `proxy_allowed` is given back automatically (D21). Never any other refusal, neither
    D12 nor D20.
    """
    loan = _load(db, user_id, loan_id)
    if payload.returned_on < loan.lent_on:
        raise InvalidRequestError(
            "A return is before the day of the loan.",
            code="loan_return_before_lent",
            loc=("body", "returned_on"),
        )
    planned: dict[int, int] = {}
    targets: list[tuple[LoanLine, int]] = []
    for index, row in enumerate(payload.lines):
        line = _find_line(db, user_id, loan, row, index, allow_client_ref)
        planned[line.id] = planned.get(line.id, 0) + row.quantity
        if planned[line.id] > _outstanding(line):
            raise ConflictError(
                f"Loan {loan_id} only has {_outstanding(line)} copy(ies) left to "
                f"return on this line: {planned[line.id]} requested.",
                code="loan_return_exceeds_outstanding",
                loan_id=loan_id,
                outstanding_count=_outstanding(line),
                requested_count=planned[line.id],
            )
        targets.append((line, row.quantity))
    back: Counter = Counter()
    for line, count in targets:
        _add_return(line, payload.returned_on, count)
        if line.deck_id is not None and line.direction is LoanDirection.IN:
            slot = (line.deck_id, line.card_id, line.language_code, line.card_set_id)
            back[slot] -= count
    _apply_borrowing(db, user_id, dict(back))
    loan.updated_at = utcnow()
    commit_or_conflict(db, _write_conflict())
    return get_loan(db, user_id, loan_id)


def _add_return(line: LoanLine, returned_on: date, quantity: int) -> None:
    """Adds a return to the line, added to that of the same day if it exists."""
    same_day = next((r for r in line.returns if r.returned_on == returned_on), None)
    if same_day is not None:
        same_day.quantity += quantity
    else:
        line.returns.append(LoanReturn(returned_on=returned_on, quantity=quantity))


def delete_loan(db: Session, user_id: int, loan_id: int) -> None:
    """Deletes the loan, its lines and its returns (D11); 404 otherwise. Never refused
    for a rule: what it took becomes free again.

    **Step B2 (D19, C21).** The unreturned copies of a borrowing line that serves a deck
    become proxies again there, as on a return, and `proxy_allowed` is given back
    automatically (D21).
    """
    loan = _load(db, user_id, loan_id)
    _apply_borrowing(
        db,
        user_id,
        _borrowing_changes(
            loan.direction, [_line_of_row(row) for row in loan.lines], []
        ),
    )
    db.delete(loan)
    commit_or_conflict(db, _write_conflict())
