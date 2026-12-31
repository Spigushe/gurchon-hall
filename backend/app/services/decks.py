"""Decks and decklists.

A card only goes into a deck on condition that it is **in the collection in this
language for the real copy it consumes there** (`docs/lots/04-inventaire/decisions.md`,
decision 2, revised by Lot 4b track A1,
`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). A line that
consumes at least one real copy (`quantity > proxy_quantity`) still requires the
matching collection entry; a line **entirely in proxy** (`quantity == proxy_quantity`)
requires, creates and reserves none: the FK from `deck_card` to `card_copy` gave way to
an FK to `card_printing` and `language` separately, to allow it. Relaxation of Lot 4b
(`docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`): a line write that consumes
real copies can **bring the card into** the collection (`acquired_quantity`), to
assemble a deck already built by hand or replace a proxy with a copy obtained since. The
collection entry is then created or incremented in the same transaction as the line.

Additions also respect the stock accounting (`app.services.stock`): a deck only consumes
available copies, and only plays proxies if `deck.proxy_allowed` permits it (Lot 4:
property of the deck, not of the collection entry).

Legality (see `app.services.vtes_rules`): computed on demand, never blocking during
construction, since a draft is incomplete by nature.

Status (Lot 17, P11): computed on every read, never entered or stored. A deck is
`active` (“Complete”) if it is legal on the current UTC day and plays no proxy, `draft`
(“In preparation”) otherwise (`vtes_rules.deck_status`). The `status` field of writes is
accepted and ignored; the `deck.status` column is no longer read or written (ORM
attribute `legacy_status`). The computed status is set on the `Deck` object under the
transient name `status` (`attach_status`), which the response schemas and the account
export read.

Proxy permission (Lot 17, P12): a line write that moves a deck allowing proxies from “In
preparation” to “Complete” removes `proxy_allowed` in the same transaction
(`_drop_proxy_on_completion` for a card route; for `/sync`, one decision per deck at the
end of the batch, `settle_proxy_watch`). A deck already complete, or illegal, keeps its
permission.

Identity: two decks can bear the same name, a four-digit **discriminator** drawn by the
server tells them apart (“Malkavien 2022#8561”). It is kept on rename, unless the new
pair (name, discriminator) is already taken. The draw avoids the taken values and
**retries** if the database refuses anyway (race between two requests);
`pick_discriminator` is injectable to test these two paths without depending on chance.

Life cycle: a deck is archived (`PATCH archived: true`: it leaves the default lists, can
no longer be modified except to be unarchived, keeps its copies), then deleted *from the
archive*. Deletion is logical: the row stays, the decklist moves from `deck_card` to
`deleted_deck_card` (frozen, reserving nothing in the stock any more) and `deleted_at`
is set. A deleted deck stays readable by its identifier, never in a list, and accepts no
write any more.

**Scope by account (Lot 6).** Every function of this module takes `user_id` as a
mandatory parameter, without a default value. A deck of another account, live or
deleted, does not exist for this module: it returns 404 with the same message as an
unknown identifier (`_get_deck`), never 403. The discriminator is unique per (account,
name) (D2 of `docs/lots/06-comptes/plan.md`): the draw and the exhaustion 409 only look
at the decks of the current account.
"""

import random
from collections.abc import Callable, Collection
from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import (
    Card,
    CardCategory,
    CardCopy,
    Deck,
    DeckCard,
    DeckStatus,
    DeckVersion,
    DeckVersionCard,
    DeletedDeckCard,
)
from app.models.base import utcnow
from app.schemas.base import MAX_DB_INT
from app.schemas.catalog import CardSummary
from app.schemas.collection import (
    DeckCardCreate,
    DeckCardRead,
    DeckCardReprint,
    DeckCardUpdate,
    DeckCreate,
    DeckDetailRead,
    DeckLegality,
    DeckListState,
    DeckRead,
    DeckUpdate,
    DeckVersionLegality,
    DeckVersionRead,
)
from app.services import (
    catalog,
    deck_versions,
    inventories,
    loans,
    shares,
    stock,
    vtes_rules,
)
from app.services.errors import ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import commit_or_conflict
from app.services.text_search import contains_folded, folded_order

# Discriminator space: “0001” to “9999” (“0000” is excluded by the database).
DISCRIMINATOR_COUNT = 9999
# Attempts before giving up, when the database refuses a draw the service believed free.
# In single-user use, one attempt is enough; twenty is a ceiling.
DISCRIMINATOR_ATTEMPTS = 20
_ALL_DISCRIMINATORS = tuple(f"{number:04d}" for number in range(1, 10_000))

type Picker = Callable[[Collection[str]], str]


def pick_discriminator(taken: Collection[str]) -> str:
    """A random discriminator among those `taken` does not contain."""
    taken = set(taken)
    return random.choice([d for d in _ALL_DISCRIMINATORS if d not in taken])


def _taken_discriminators(
    db: Session, user_id: int, name: str, *, excluding_id: int | None = None
) -> set[str]:
    """Discriminators already borne by this name, for this account, deleted decks
    included.

    The uniqueness (account, name, discriminator) holds over all the decks of the
    account (Lot 6, D2): a deleted deck keeps its display identity, nothing reassigns
    it; the decks of other accounts never enter this computation.
    """
    stmt = select(Deck.discriminator).where(Deck.user_id == user_id, Deck.name == name)
    if excluding_id is not None:
        stmt = stmt.where(Deck.id != excluding_id)
    return set(db.scalars(stmt))


def _write_with_discriminator[T](
    db: Session,
    user_id: int,
    name: str,
    write: Callable[[str], T],
    *,
    excluding_id: int | None = None,
    preferred: str | None = None,
    pick: Picker | None = None,
) -> T:
    """Calls `write(discriminator)` until the database accepts the pair.

    `preferred` is tried first if it is free (rename: the identity is kept); otherwise,
    and after any refusal from the database, another one is drawn. `write` must end with
    a `flush` so that the refusal happens here: the session is then rolled back
    (`rollback`) and `write` replayed in full, so it must be able to repeat itself on a
    reloaded state.

    409 if the name has exhausted its 9999 discriminators **for this account**, or after
    `DISCRIMINATOR_ATTEMPTS` refusals from the database.
    """
    draw = pick or pick_discriminator
    candidate = preferred
    for _ in range(DISCRIMINATOR_ATTEMPTS):
        taken = _taken_discriminators(db, user_id, name, excluding_id=excluding_id)
        if len(taken) >= DISCRIMINATOR_COUNT:
            raise ConflictError(
                f"All {DISCRIMINATOR_COUNT} discriminators of the name {name!r} are "
                "taken: choose another name.",
                code="deck_discriminators_exhausted",
                name=name,
                discriminators_count=DISCRIMINATOR_COUNT,
            )
        if candidate is None or candidate in taken:
            candidate = draw(taken)
        try:
            return write(candidate)
        except IntegrityError:
            db.rollback()  # race: another deck took the pair in the meantime
            candidate = None
    raise ConflictError(
        f"No free discriminator could be given to the name {name!r} after "
        f"{DISCRIMINATOR_ATTEMPTS} attempts: try again.",
        code="deck_discriminator_unavailable",
        name=name,
        attempts_count=DISCRIMINATOR_ATTEMPTS,
    )


def _get_deck(db: Session, user_id: int, deck_id: int) -> Deck:
    """A readable deck of the account: live, archived or deleted (read only).

    A deck of another account does not exist for this service: same 404, same message as
    an unknown identifier (`docs/lots/06-comptes/decisions.md`), never 403.
    """
    deck = db.get(Deck, deck_id)
    if deck is None or deck.user_id != user_id:
        raise NotFoundError(
            f"Deck {deck_id} not found.", code="deck_not_found", deck_id=deck_id
        )
    return deck


def _get_live_deck(db: Session, user_id: int, deck_id: int) -> Deck:
    """A deck not deleted (archived or not): the basis of every write."""
    deck = _get_deck(db, user_id, deck_id)
    if deck.deleted_at is not None:
        raise ConflictError(
            f"Deck {deck_id} is deleted: it can only be read now.",
            code="deck_deleted_read_only",
            deck_id=deck_id,
        )
    return deck


def _get_editable_deck(db: Session, user_id: int, deck_id: int) -> Deck:
    """A live, not archived deck: the one whose composition can be changed."""
    deck = _get_live_deck(db, user_id, deck_id)
    if deck.archived_at is not None:
        raise ConflictError(
            f"Deck {deck_id} is archived: unarchive it (`archived: false`) "
            "before changing it.",
            code="deck_archived",
            deck_id=deck_id,
        )
    return deck


def _today() -> date:
    return datetime.now(UTC).date()


def _legality_fields(entries: Collection[tuple[Card, int]], on: date) -> dict:
    """Verdict of the five rules of §5 on (card, quantity) pairs, on the date `on`.

    Common to the live composition and to a frozen version (Lot 8, P11): a card can
    appear on several pairs (two languages of a live line), it is then counted only once
    for groups and dates.
    """
    crypt = sum(n for card, n in entries if card.category is CardCategory.CRYPT)
    library = sum(n for card, n in entries if card.category is CardCategory.LIBRARY)
    cards = {card.id: card for card, _ in entries}.values()
    numbers = sorted({
        number
        for card in cards
        if card.category is CardCategory.CRYPT
        and (number := vtes_rules.crypt_group(card.group_code)) is not None
    })

    def label(card: Card) -> str:
        return vtes_rules.card_label(card.name, card.group_code, card.advanced)

    # The date rules are evaluated **per card**: they are passed the identifier (as
    # text) in place of the label, which does not identify a card (two cards with the
    # same name have the same one). The labels only serve the `issues`.
    banned_ids = set(
        vtes_rules.banned_cards(((str(c.id), c.banned_on) for c in cards), on)
    )
    early_ids = set(
        vtes_rules.not_yet_legal_cards(((str(c.id), c.legal_from) for c in cards), on)
    )

    def faulty(ids: set[str]) -> list[Card]:
        return sorted(
            (c for c in cards if str(c.id) in ids),
            key=lambda c: (c.name, c.group_code or "", c.advanced, c.id),
        )

    banned = faulty(banned_ids)
    early = faulty(early_ids)

    issues = vtes_rules.deck_issues(
        crypt,
        library,
        crypt_groups=numbers,
        banned={label(c) for c in banned},
        not_yet_legal={label(c) for c in early},
    )
    return {
        "evaluated_on": on,
        "crypt_count": crypt,
        "library_count": library,
        "crypt_minimum": vtes_rules.CRYPT_MINIMUM,
        "library_minimum": vtes_rules.LIBRARY_MINIMUM,
        "library_maximum": vtes_rules.LIBRARY_MAXIMUM,
        "crypt_groups": [f"G{number}" for number in numbers],
        "banned_cards": [CardSummary.model_validate(c) for c in banned],
        "not_yet_legal_cards": [CardSummary.model_validate(c) for c in early],
        "is_legal": not issues,
        "issues": issues,
        "issue_details": [
            {"code": issue.code, "params": issue.params, "message": str(issue)}
            for issue in issues
        ],
    }


def get_legality(
    db: Session, user_id: int, deck_id: int, on: date | None = None
) -> DeckLegality:
    """Legality verdict on the date `on` (today UTC by default).

    Computed on the **live** composition: a deleted deck is refused (409).
    """
    _get_live_deck(db, user_id, deck_id)
    lines = db.scalars(
        select(DeckCard)
        .where(DeckCard.deck_id == deck_id)
        .options(joinedload(DeckCard.card).joinedload(Card.clan))
    ).all()
    entries = [(line.card, line.quantity) for line in lines]
    return DeckLegality(deck_id=deck_id, **_legality_fields(entries, on or _today()))


def get_version_legality(
    db: Session, user_id: int, deck_id: int, number: int, on: date | None = None
) -> DeckVersionLegality:
    """Legality verdict of a played version on the date `on` (Lot 8, P11).

    The frozen list never changes: the question is “was it legal that day?”, hence a
    date passed by the caller (that of the tournament), the UTC day by default. Readable
    for a deleted deck, like its versions; 404 for a number the deck does not have.
    """
    _get_deck(db, user_id, deck_id)
    version = db.scalars(
        select(DeckVersion)
        .where(DeckVersion.deck_id == deck_id, DeckVersion.number == number)
        .options(
            selectinload(DeckVersion.cards)
            .joinedload(DeckVersionCard.card)
            .joinedload(Card.clan)
        )
    ).first()
    if version is None:
        raise NotFoundError(
            f"Version {number} of deck {deck_id} not found.",
            code="deck_version_not_found",
            deck_id=deck_id,
            version_number=number,
        )
    entries = [(line.card, line.quantity) for line in version.cards]
    return DeckVersionLegality(
        deck_id=deck_id,
        deck_version_id=version.id,
        number=version.number,
        **_legality_fields(entries, on or _today()),
    )


def _compute_status(lines: Collection[DeckCard | DeletedDeckCard], on: date):
    """Status of a deck from its lines (live or frozen), on the day `on`."""
    entries = [(line.card, line.quantity) for line in lines]
    proxies = sum(line.proxy_quantity for line in lines)
    return vtes_rules.deck_status(
        is_legal=_legality_fields(entries, on)["is_legal"], proxy_count=proxies
    )


def _proxy_total(db: Session, deck_id: int) -> int:
    """Sum of the proxies of the deck's live lines: one query, without cards."""
    return db.scalar(
        select(func.coalesce(func.sum(DeckCard.proxy_quantity), 0)).where(
            DeckCard.deck_id == deck_id
        )
    )


def _current_status(db: Session, deck_id: int) -> DeckStatus:
    """Computed status of the deck on its live lines, on the current UTC day."""
    lines = db.scalars(
        select(DeckCard)
        .where(DeckCard.deck_id == deck_id)
        .options(joinedload(DeckCard.card).joinedload(Card.clan))
    ).all()
    return _compute_status(lines, _today())


_PROXY_WATCH = "proxy_watch"


def begin_proxy_watch(db: Session) -> None:
    """Puts the session in “end of batch” mode (`/sync`, Lot 17, P12).

    While the watch is open, line writes no longer decide the removal of the proxy
    permission: they only note the status of each deck they touch, at the first write of
    the batch. `settle_proxy_watch` then decides, once per deck, on the result of the
    whole batch.
    """
    db.info[_PROXY_WATCH] = {}


def settle_proxy_watch(db: Session) -> None:
    """Closes the watch and removes the permission of the decks that became complete.

    A deck is stripped of it if it was “In preparation” at its first write of the batch,
    if it is “Complete” now and if it still allows proxies. An intermediate operation
    that made it complete for an instant (removal of a proxy before another arrives)
    changes nothing: only the result counts.
    """
    watch: dict[int, DeckStatus] = db.info.pop(_PROXY_WATCH, {})
    for deck_id, before in watch.items():
        deck = db.get(Deck, deck_id)
        if deck is not None and deck.deleted_at is None and deck.proxy_allowed:
            _drop_if_completed(db, deck, before)
    db.commit()


def _status_before_write(db: Session, deck: Deck) -> DeckStatus | None:
    """Status of the deck before a card write, if the removal can happen.

    Lot 17, P12, online card route: `None` when the deck does not allow proxies (nothing
    to remove, no computation). A deck that plays at least one proxy is “In preparation”
    without further computation; only an authorised deck without proxies requires
    legality. In a `/sync` batch (watch open), the status is noted once per deck,
    whatever the permission at that moment (a `deck.update` of the batch can set it),
    and nothing is returned: the decision is that of `settle_proxy_watch`.
    """
    watch = db.info.get(_PROXY_WATCH)
    if watch is not None:
        if deck.id not in watch:
            watch[deck.id] = (
                DeckStatus.DRAFT
                if _proxy_total(db, deck.id)
                else _current_status(db, deck.id)
            )
        return None
    if not deck.proxy_allowed:
        return None
    if _proxy_total(db, deck.id):
        return DeckStatus.DRAFT
    return _current_status(db, deck.id)


def _drop_if_completed(db: Session, deck: Deck, before: DeckStatus | None) -> None:
    """Removes `proxy_allowed` if the deck was in preparation and is complete."""
    if before is not DeckStatus.DRAFT:
        return
    db.flush()
    if _proxy_total(db, deck.id):
        return
    if _current_status(db, deck.id) is DeckStatus.ACTIVE:
        deck.proxy_allowed = False


def _drop_proxy_on_completion(
    db: Session, deck: Deck, before: DeckStatus | None
) -> None:
    """Removes `proxy_allowed` if the write makes an “In preparation” deck “Complete”.

    Lot 17, P12, called by every online line write, before its commit, in the same
    transaction. Cheap check first (no proxy after), legality next, on the same UTC day
    as the read (`deck_status`). A deck already complete before the write, or illegal
    after it, keeps its permission. In a `/sync` batch, `before` is always `None`: the
    decision belongs to the end of the batch.
    """
    _drop_if_completed(db, deck, before)

_STATUS_CHUNK = 500  # decks per query: below SQLite's variable limit


def attach_status(db: Session, decks: Collection[Deck], on: date | None = None) -> None:
    """Sets on each deck its computed status, transient attribute `status`.

    One query for lines (with card and clan) per group of decks, live ones on one side
    (`deck_card`), deleted ones on the other (`deleted_deck_card`): no N+1.
    """
    day = on or _today()
    by_deck: dict[int, list[DeckCard | DeletedDeckCard]] = {d.id: [] for d in decks}
    for line_type, deleted in ((DeckCard, False), (DeletedDeckCard, True)):
        ids = [d.id for d in decks if (d.deleted_at is not None) is deleted]
        for start in range(0, len(ids), _STATUS_CHUNK):
            chunk = ids[start : start + _STATUS_CHUNK]
            rows = db.scalars(
                select(line_type)
                .where(line_type.deck_id.in_(chunk))
                .options(joinedload(line_type.card).joinedload(Card.clan))
            )
            for line in rows:
                by_deck[line.deck_id].append(line)
    for deck in decks:
        deck.status = _compute_status(by_deck[deck.id], day)


def list_decks(
    db: Session,
    user_id: int,
    *,
    status: DeckStatus | None = None,
    q: str | None = None,
    state: DeckListState = DeckListState.ACTIVE,
) -> list[Deck]:
    """Non-deleted decks of the account, according to `state`: not archived, archived or
    all.

    The status is computed (Lot 17, P11): `status` filters after the computation.
    """
    stmt = select(Deck).where(Deck.user_id == user_id, Deck.deleted_at.is_(None))
    if state is DeckListState.ACTIVE:
        stmt = stmt.where(Deck.archived_at.is_(None))
    elif state is DeckListState.ARCHIVED:
        stmt = stmt.where(Deck.archived_at.is_not(None))
    if q:
        stmt = stmt.where(contains_folded(Deck.name, q))
    stmt = stmt.order_by(*folded_order(Deck.name), Deck.discriminator, Deck.id)
    found = list(db.scalars(stmt))
    attach_status(db, found)
    if status is not None:
        found = [deck for deck in found if deck.status is status]
    return found


def list_deck_versions(
    db: Session, user_id: int, deck_id: int
) -> list[DeckVersionRead]:
    """The played versions of a deck (Lot 8, A4); also readable for a deleted deck,
    empty for a deck never played.
    """
    _get_deck(db, user_id, deck_id)
    return deck_versions.read_versions(db, deck_id)


def get_deck_detail(db: Session, user_id: int, deck_id: int) -> DeckDetailRead:
    """A deck and its composition; a deleted deck is read from its frozen decklist."""
    deck = _get_deck(db, user_id, deck_id)
    line_type = DeletedDeckCard if deck.deleted_at is not None else DeckCard
    lines = db.scalars(
        select(line_type)
        .where(line_type.deck_id == deck_id)
        .options(joinedload(line_type.card).joinedload(Card.clan))
    ).all()
    deck.status = _compute_status(lines, _today())
    cards = [DeckCardRead.model_validate(line) for line in lines]
    cards.sort(
        key=lambda line: (
            line.card.category is not CardCategory.CRYPT,
            line.card.name,
            line.language_code,
        )
    )
    return DeckDetailRead(**DeckRead.model_validate(deck).model_dump(), cards=cards)


def create_deck(
    db: Session, user_id: int, payload: DeckCreate, *, pick: Picker | None = None
) -> Deck:
    data = payload.model_dump(exclude={"status"})  # the status is computed (P11)

    def write(discriminator: str) -> Deck:
        # Lot 14 (A3): every deck draws from “Non rangé”; resolved here, after a
        # possible `rollback` of the previous attempt.
        deck = Deck(
            user_id=user_id,
            **data,
            discriminator=discriminator,
            inventory_id=inventories.unsorted_id(db, user_id),
        )
        db.add(deck)
        db.flush()  # the INSERT goes out here: the database decides uniqueness
        return deck

    deck = _write_with_discriminator(db, user_id, payload.name, write, pick=pick)
    commit_or_conflict(db, _write_conflict())
    attach_status(db, [deck])
    return deck


def update_deck(
    db: Session,
    user_id: int,
    deck_id: int,
    payload: DeckUpdate,
    *,
    pick: Picker | None = None,
) -> Deck:
    """Modifies a deck, and archives or unarchives it (`archived`).

    An archived deck only accepts an unarchiving (`archived: false`, alone or along with
    other fields, applied afterwards). Without it, any field other than `archived` is
    refused (409); `archived: true` alone on an already archived deck remains a 200 with
    no effect, the original date being kept.
    """
    deck = _get_live_deck(db, user_id, deck_id)
    # `status` is accepted and ignored (P11): removed before any check.
    changes = payload.model_dump(exclude_unset=True, exclude={"status"})
    archived: bool | None = changes.pop("archived", None)

    if deck.archived_at is not None and archived is not False and changes:
        _get_editable_deck(db, user_id, deck_id)  # raises the 409 “archived”

    if changes.get("proxy_allowed") is False and deck.proxy_allowed:
        proxies = db.scalar(
            select(func.count())
            .select_from(DeckCard)
            .where(DeckCard.deck_id == deck_id, DeckCard.proxy_quantity > 0)
        )
        if proxies:
            raise ConflictError(
                f"{proxies} line(s) of deck {deck_id} play a proxy: remove them "
                "before forbidding proxies.",
                code="deck_proxies_still_played",
                deck_id=deck_id,
                lines_count=proxies,
            )

    def apply() -> None:
        for field, value in changes.items():
            setattr(deck, field, value)
        if archived is True and deck.archived_at is None:
            deck.archived_at = utcnow()
        elif archived is False:
            deck.archived_at = None

    renaming = "name" in changes and changes["name"] != deck.name
    if renaming:

        def write(discriminator: str) -> None:
            apply()
            deck.discriminator = discriminator
            db.flush()

        _write_with_discriminator(
            db,
            user_id,
            changes["name"],
            write,
            excluding_id=deck_id,
            preferred=deck.discriminator,
            pick=pick,
        )
    else:
        apply()
    commit_or_conflict(db, _write_conflict())
    # Reread from the database, as a GET will: without that `updated_at` (set on the
    # Python side, with a time zone) and `archived_at` would come out differently from
    # how they are read.
    db.refresh(deck)
    attach_status(db, [deck])
    return deck


def delete_deck(db: Session, user_id: int, deck_id: int) -> None:
    """**Logical** deletion, only possible from the archive.

    In one transaction: the decklist is copied into `deleted_deck_card`, the live lines
    are deleted (the stock is released, proxies included) and `deleted_at` is set. The
    deck and its participations stay in the database: a played deck keeps its history.
    Its live public links are removed in the same transaction, its frozen links stay
    (Lot 13, P5).
    """
    deck = _get_live_deck(db, user_id, deck_id)
    if deck.archived_at is None:
        raise ConflictError(
            f"Deck {deck_id} is not archived: archive it before deleting it.",
            code="deck_not_archived",
            deck_id=deck_id,
        )
    lines = db.scalars(select(DeckCard).where(DeckCard.deck_id == deck_id)).all()
    for line in lines:
        db.add(
            DeletedDeckCard(
                deck_id=deck_id,
                card_id=line.card_id,
                language_code=line.language_code,
                card_set_id=line.card_set_id,
                quantity=line.quantity,
                proxy_quantity=line.proxy_quantity,
            )
        )
        db.delete(line)
        # D14: the copies lent from this deck move to its storage location.
        loans.release_beyond_deck_line(
            db, user_id, deck, line.card_id, line.language_code, line.card_set_id
        )
    deck.deleted_at = utcnow()
    # A deleted deck no longer draws from any storage location (Lot 14, A3).
    deck.inventory_id = None
    # Lot 13, P5: the live links fall with the deck, its frozen ones stay.
    shares.revoke_live_shares(db, deck_id)
    db.commit()


def _load_line(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> DeckCard:
    line = db.scalars(
        select(DeckCard)
        .where(
            DeckCard.deck_id == deck_id,
            DeckCard.user_id == user_id,
            DeckCard.card_id == card_id,
            DeckCard.language_code == language_code,
            DeckCard.card_set_id == card_set_id,
        )
        .options(joinedload(DeckCard.card).joinedload(Card.clan))
    ).one_or_none()
    if line is None:
        raise NotFoundError(
            f"Card {card_id} in {language_code} (set {card_set_id}) is not in "
            f"deck {deck_id}.",
            code="deck_card_not_found",
            deck_id=deck_id,
            card_id=card_id,
            language_code=language_code,
            card_set_id=card_set_id,
        )
    return line


def _check_acquisition(acquired: int, real_before: int, real_after: int) -> None:
    """A copy acquired from a deck must be consumed by its line.

    `acquired_quantity` cannot exceed the real copies the write adds to the line
    (`real_after - real_before`, a new line starting from 0). Beyond that, it would be a
    stock write in disguise, which belongs to `/stock`. Intended corollary: replaying
    identically a `PATCH` that acquires returns a 422 instead of counting the same cards
    twice.
    """
    added = max(real_after - real_before, 0)
    if acquired > added:
        raise InvalidRequestError(
            f"acquired_quantity ({acquired}) exceeds the real copies the write "
            f"adds to the line ({added}): a copy acquired from a deck is used by "
            "its line; to add to the collection only, go through the stock.",
            code="acquired_quantity_exceeds_added",
            loc=("body", "acquired_quantity"),
            acquired_quantity=acquired,
            added_quantity=added,
        )


def _check_allocation(
    db: Session,
    user_id: int,
    deck_id: int,
    deck: Deck,
    copy: CardCopy | None,
    card_id: int,
    language_code: str,
    card_set_id: int,
    quantity: int,
    proxy_quantity: int,
    acquired: int = 0,
) -> None:
    """Does the requested line fit in the stock, and does the deck play proxies?

    `copy` is null when the collection entry does not exist yet: either the write
    creates it (`acquired > 0`), or the line is entirely in proxy and needs none (Lot
    4b, track A1). The acquired copies count in what is owned before the availability
    check, and the total must not exceed `MAX_DB_INT` (409, like a product deposit).

    `allocated_real` is computed **unconditionally**, on the key (card, language, set)
    rather than on `copy`: since A1, a line can exist without a collection entry, and
    skipping this computation when `copy` is null would silently over-allocate (latent
    bug that A1 makes active, see the incident report). `allocated_real` treats a key
    without any line as an empty sum (`coalesce(..., 0)`), so the call stays safe even
    before any write.
    """
    if proxy_quantity and not deck.proxy_allowed:
        raise ConflictError(
            f"Deck {deck_id} does not allow proxies: allow them "
            "(`proxy_allowed`) before playing any.",
            code="deck_proxy_not_allowed",
            deck_id=deck_id,
        )
    owned = (copy.quantity_owned if copy is not None else 0) + acquired
    if owned > MAX_DB_INT:
        raise ConflictError(
            f"The acquisition would bring the collection entry to {owned} "
            f"copy(ies), beyond the limit of {MAX_DB_INT}.",
            code="card_copy_acquisition_overflow",
            total=owned,
            maximum=MAX_DB_INT,
        )
    # D19, C20: a borrowed card serving the line counts among its real ones without
    # taking them from the collection; only the owned real ones are checked.
    real = max(
        quantity
        - proxy_quantity
        - loans.borrowed_in_deck(
            db, user_id, deck_id, card_id, language_code, card_set_id
        ),
        0,
    )
    allocated = stock.allocated_real(
        db,
        user_id,
        deck.inventory_id,
        card_id,
        language_code,
        card_set_id,
        excluding_deck_id=deck_id,
    )
    available = owned - allocated
    if real > available:
        raise ConflictError(
            f"Not enough copies: {real} real requested, {max(available, 0)} "
            f"available out of {owned} owned (the rest is allocated to other "
            "decks).",
            code="deck_copies_insufficient",
            requested_count=real,
            available_count=max(available, 0),
            owned_count=owned,
        )


def _acquire(
    db: Session,
    user_id: int,
    inventory_id: int,
    copy: CardCopy | None,
    card_id: int,
    language_code: str,
    card_set_id: int,
    acquired: int,
) -> None:
    """Adds `acquired` copies to the account's collection, creating the entry if needed.

    Called after all the checks, in the line's transaction: the line's commit validates
    both, a refusal from the database cancels both. An entry that gets created is
    created in the deck's storage location (Lot 14, A4).
    """
    if not acquired:
        return
    if copy is None:
        db.add(
            CardCopy(
                user_id=user_id,
                inventory_id=inventory_id,
                card_id=card_id,
                language_code=language_code,
                card_set_id=card_set_id,
                quantity_owned=acquired,
                notes=None,
            )
        )
    else:
        copy.quantity_owned += acquired


def _deck_copy(
    db: Session, deck: Deck, card_id: int, language_code: str, card_set_id: int
) -> CardCopy | None:
    """The collection entry the line consumes: that of the storage location the deck
    draws from (Lot 14, A2 and A3), or `None`.
    """
    return db.get(
        CardCopy,
        (deck.user_id, deck.inventory_id, card_id, language_code, card_set_id),
    )


def _write_conflict() -> ConflictError:
    return ConflictError(
        "The deck could not be saved (concurrent write).", code="deck_write_conflict"
    )


def _commit(db: Session) -> None:
    """Commit whose integrity refusal becomes a 409.

    Safety net: the database refuses what the service would have let through (race).
    """
    commit_or_conflict(
        db,
        ConflictError(
            "The composition of the deck contradicts the collection.",
            code="deck_composition_conflict",
        ),
    )


def add_card(
    db: Session, user_id: int, deck_id: int, payload: DeckCardCreate
) -> DeckCard:
    """Adds a line to the deck, and if needed the acquired copies to the stock.

    A line that consumes at least one real copy (`quantity > proxy_quantity`) requires
    the matching collection entry: without `acquired_quantity`, it must already exist
    (409 otherwise); with it, it is created with that number of copies if missing,
    incremented otherwise (the language must then exist, 404). A line **entirely in
    proxy** (`quantity == proxy_quantity`) consumes no real copy: it is accepted even
    without a collection entry, and creates none (Lot 4b, track A1,
    `docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`).
    `docs/lots/00-02-socle/decisions.md` (decision 2) now reads “a card must be in the
    collection for a deck to consume a real copy of it”.
    """
    deck = _get_editable_deck(db, user_id, deck_id)
    code = catalog.normalize_language_code(payload.language_code)
    acquired = payload.acquired_quantity
    if db.get(Card, payload.card_id) is None:
        raise NotFoundError(
            f"Card {payload.card_id} not found.",
            code="card_not_found",
            card_id=payload.card_id,
        )
    catalog.get_printing(db, payload.card_id, payload.card_set_id)
    copy = _deck_copy(db, deck, payload.card_id, code, payload.card_set_id)
    if db.get(DeckCard, (deck_id, payload.card_id, code, payload.card_set_id)):
        raise ConflictError(
            f"Card {payload.card_id} in {code} is already in the deck: change its "
            "line.",
            code="deck_card_exists",
            card_id=payload.card_id,
            language_code=code,
        )
    if copy is None:
        if payload.quantity > payload.proxy_quantity and not acquired:
            raise ConflictError(
                f"Card {payload.card_id} is not in the collection in {code}: add "
                "it to the stock before using it in a deck, or declare the "
                "acquired copies with the line (`acquired_quantity`).",
                code="card_not_in_collection",
                card_id=payload.card_id,
                language_code=code,
            )
        # The language must exist even for an all-proxy line without an entry:
        # `language_code` remains a key of the line (simple FK to `language` since Lot
        # 4b, track A1), given otherwise as a readable 404 rather than a generic
        # constraint 409.
        catalog.get_language(db, code)
    _check_acquisition(acquired, 0, payload.quantity - payload.proxy_quantity)
    _check_allocation(
        db,
        user_id,
        deck_id,
        deck,
        copy,
        payload.card_id,
        code,
        payload.card_set_id,
        payload.quantity,
        payload.proxy_quantity,
        acquired,
    )

    before = _status_before_write(db, deck)
    _acquire(
        db,
        user_id,
        deck.inventory_id,
        copy,
        payload.card_id,
        code,
        payload.card_set_id,
        acquired,
    )
    db.add(
        DeckCard(
            deck_id=deck_id,
            user_id=user_id,
            card_id=payload.card_id,
            language_code=code,
            card_set_id=payload.card_set_id,
            quantity=payload.quantity,
            proxy_quantity=payload.proxy_quantity,
        )
    )
    deck.updated_at = utcnow()
    _drop_proxy_on_completion(db, deck, before)
    _commit(db)
    return _load_line(db, user_id, deck_id, payload.card_id, code, payload.card_set_id)


def update_card(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    payload: DeckCardUpdate,
) -> DeckCard:
    """Modifies a line; `acquired_quantity` adds copies to the stock.

    Converting `n` proxies into real cards: `proxy_quantity` goes down by `n` and
    `acquired_quantity` is `n`. Before Lot 4b, the collection entry necessarily existed
    since the line referenced it by a composite foreign key; since track A1, a line
    entirely in proxy can exist without an entry
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). It is
    incremented if it exists, created if needed otherwise: `_acquire` and
    `_check_allocation` already handle this case without any condition on `copy`.
    """
    deck = _get_editable_deck(db, user_id, deck_id)
    code = catalog.normalize_language_code(language_code)
    line = _load_line(db, user_id, deck_id, card_id, code, card_set_id)
    # `status` is accepted and ignored (P11): removed before any check.
    changes = payload.model_dump(exclude_unset=True, exclude={"status"})
    acquired = changes.pop("acquired_quantity", 0)
    quantity = changes.get("quantity", line.quantity)
    proxy_quantity = changes.get("proxy_quantity", line.proxy_quantity)

    # The schema only compares two values received together (see DeckCardUpdate); here
    # we have the value merged with the existing line.
    if proxy_quantity > quantity:
        raise InvalidRequestError(
            "proxy_quantity cannot exceed quantity: a deck does not play more "
            "proxies than it has copies.",
            code="proxy_quantity_above_quantity",
            loc=("body", "proxy_quantity"),
        )
    borrowed = loans.borrowed_in_deck(db, user_id, deck_id, card_id, code, card_set_id)
    _check_acquisition(
        acquired,
        max(line.quantity - line.proxy_quantity - borrowed, 0),
        max(quantity - proxy_quantity - borrowed, 0),
    )
    copy = _deck_copy(db, deck, card_id, code, card_set_id)
    _check_allocation(
        db,
        user_id,
        deck_id,
        deck,
        copy,
        card_id,
        code,
        card_set_id,
        quantity,
        proxy_quantity,
        acquired,
    )

    before = _status_before_write(db, deck)
    _acquire(db, user_id, deck.inventory_id, copy, card_id, code, card_set_id, acquired)
    line.quantity = quantity
    line.proxy_quantity = proxy_quantity
    loans.release_beyond_deck_line(db, user_id, deck, card_id, code, card_set_id)
    deck.updated_at = utcnow()
    _drop_proxy_on_completion(db, deck, before)
    _commit(db)
    return line


def remove_card(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> None:
    deck = _get_editable_deck(db, user_id, deck_id)
    line = _load_line(
        db,
        user_id,
        deck_id,
        card_id,
        catalog.normalize_language_code(language_code),
        card_set_id,
    )
    before = _status_before_write(db, deck)
    db.delete(line)
    loans.release_beyond_deck_line(
        db, user_id, deck, line.card_id, line.language_code, line.card_set_id
    )
    deck.updated_at = utcnow()
    _drop_proxy_on_completion(db, deck, before)
    db.commit()


def reprint_card(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    payload: DeckCardReprint,
) -> tuple[DeckCard | None, DeckCard]:
    """Changes the printing of a part of a line, in one block (Lot 18, v2.4).

    Signature fixed at step A1; the implementation is that of step B1 (backend-fastapi),
    on the case table of `docs/lots/18-impression-proxy/plan.md` and the tests of
    `tests/test_lot18_reprint.py`.

    Returns (original line after the change, null if it was removed; line of the new
    printing). Checks, in this order, before any write:

    1. editable deck of the account (`_get_editable_deck`: 404 other account or unknown,
       409 archived or deleted);
    2. normalised languages; new printing identical to the original: 422
       (`InvalidRequestError`, `invalid` through `/sync`);
    3. original line (`_load_line`, 404);
    4. new printing (`catalog.get_printing`, 404) and its language
       (`catalog.get_language`, 404);
    5. parts of the original line: `proxy_quantity <= line.proxy_quantity` and
       `real_quantity <= line.quantity - line.proxy_quantity`, otherwise 409;
    6. merged target line: quantity at most `MAX_DB_INT` (422), then `_check_allocation`
       on its final state (proxy allowed, real copies free in `deck.inventory_id`), 409
       otherwise.

    Then, under the same transaction: `_status_before_write`, lowering or removal of the
    original line, creation or merge of the target line, `deck.updated_at`,
    `_drop_proxy_on_completion`, `_commit`.
    """
    deck = _get_editable_deck(db, user_id, deck_id)
    code = catalog.normalize_language_code(language_code)
    target_code = catalog.normalize_language_code(payload.language_code)
    target_set = payload.card_set_id
    if (target_code, target_set) == (code, card_set_id):
        raise InvalidRequestError(
            "The new printing is the one the line already has: nothing to change.",
            code="deck_reprint_same_printing",
            loc=("body", "card_set_id"),
        )
    line = _load_line(db, user_id, deck_id, card_id, code, card_set_id)
    catalog.get_printing(db, card_id, target_set)
    catalog.get_language(db, target_code)
    _check_reprint_parts(line, payload)

    existing = db.get(DeckCard, (deck_id, card_id, target_code, target_set))
    quantity = (existing.quantity if existing else 0) + (
        payload.proxy_quantity + payload.real_quantity
    )
    proxy_quantity = (existing.proxy_quantity if existing else 0) + (
        payload.proxy_quantity
    )
    if quantity > MAX_DB_INT:
        raise InvalidRequestError(
            f"The line of the new printing would count {quantity} copy(ies), "
            f"beyond the limit of {MAX_DB_INT}.",
            code="deck_reprint_overflow",
            loc=("body", "proxy_quantity"),
            total=quantity,
            maximum=MAX_DB_INT,
        )
    _check_allocation(
        db,
        user_id,
        deck_id,
        deck,
        _deck_copy(db, deck, card_id, target_code, target_set),
        card_id,
        target_code,
        target_set,
        quantity,
        proxy_quantity,
    )

    before = _status_before_write(db, deck)
    _write_reprint(db, user_id, deck_id, line, existing, target_code, payload)
    loans.release_beyond_deck_line(db, user_id, deck, card_id, code, card_set_id)
    deck.updated_at = utcnow()
    _drop_proxy_on_completion(db, deck, before)
    _commit(db)
    source = (
        _load_line(db, user_id, deck_id, card_id, code, card_set_id)
        if db.get(DeckCard, (deck_id, card_id, code, card_set_id))
        else None
    )
    return source, _load_line(db, user_id, deck_id, card_id, target_code, target_set)


def _check_reprint_parts(line: DeckCard, payload: DeckCardReprint) -> None:
    """Does the original line hold the requested parts? Otherwise 409 (C6)."""
    if payload.proxy_quantity > line.proxy_quantity:
        raise ConflictError(
            f"The line counts {line.proxy_quantity} proxy(ies): "
            f"{payload.proxy_quantity} requested.",
            code="deck_line_proxies_insufficient",
            held_count=line.proxy_quantity,
            requested_count=payload.proxy_quantity,
        )
    real = line.quantity - line.proxy_quantity
    if payload.real_quantity > real:
        raise ConflictError(
            f"The line counts {real} real copy(ies): "
            f"{payload.real_quantity} requested.",
            code="deck_line_real_copies_insufficient",
            held_count=real,
            requested_count=payload.real_quantity,
        )


def _write_reprint(
    db: Session,
    user_id: int,
    deck_id: int,
    line: DeckCard,
    existing: DeckCard | None,
    target_code: str,
    payload: DeckCardReprint,
) -> None:
    """Lowers or removes the original line, creates or merges the target."""
    moved = payload.proxy_quantity + payload.real_quantity
    if line.quantity - moved == 0:
        db.delete(line)
        db.flush()
    else:
        line.quantity -= moved
        line.proxy_quantity -= payload.proxy_quantity
    if existing is None:
        db.add(
            DeckCard(
                deck_id=deck_id,
                user_id=user_id,
                card_id=line.card_id,
                language_code=target_code,
                card_set_id=payload.card_set_id,
                quantity=moved,
                proxy_quantity=payload.proxy_quantity,
            )
        )
    else:
        existing.quantity += moved
        existing.proxy_quantity += payload.proxy_quantity
