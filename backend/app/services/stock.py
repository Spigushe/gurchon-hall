"""Owned collection (`/stock`): one entry per storage location, card, language and set.

Lot 4: the key (card, language, set) is propagated to searches and writes. `create_copy`
checks that the printing (card × set) exists in the catalogue before writing
(`catalog.get_printing`, readable 404); the composite foreign key to `card_printing`
remains the last safety net (409 through `commit_or_conflict`) for a race between two
requests.

Proxy semantics, settled at Lot 2 then moved at Lot 4: the permission to play a card as
a proxy is no longer carried by the collection entry, but by the deck
(`Deck.proxy_allowed`, see `app.services.decks`), chosen according to the targeted
tournament. The *number* of proxies remains carried by the deck line
(`DeckCard.proxy_quantity`): a proxy is not an owned copy.

Hence the accounting of real copies: in a deck, a line consumes `quantity -
proxy_quantity` copies of the stock; the sum over the decks that draw from a storage
location must never exceed `quantity_owned` of the entry of that storage location
(`allocated_real`).

Logically deleted decks no longer count, with no filter to write: their decklist moved
to `deleted_deck_card`, which does not reference the collection, their live lines no
longer exist and their `inventory_id` is null. A collection entry is only held by live
decks (archived included): deleting it is never blocked by a deleted deck.

**Scope by account (Lot 6).** Every function of this module takes `user_id` as a
mandatory parameter, **without a default value**: an omission must fail type checking,
not count globally (`docs/lots/06-comptes/decisions.md`, `docs/lots/06-comptes/plan.md`,
risks). Stock accounting is restated per account: the sum of real copies allocated by
the live decks **of this account** does not exceed `quantity_owned` of this account. The
decks of another account are never in the sum, and the message of a 409 never reveals
what another account owns or plays (`DeckCard.user_id`, a copy of that of the deck, see
`app.models.collection`).

**Known limit (deferred to Lot 3, `/sync`)**: stock accounting is a non-atomic “check
then write”. Two concurrent requests can each observe enough available copies and,
together, over-allocate an entry (`allocated_real` > `quantity_owned`); likewise for the
lowering of `quantity_owned` against an addition to a deck. No database constraint
forbids it (the sum spans several rows). No risk in sequential single-user use, to be
handled with the synchronisation queue, which will serialise writes. Duplicate keys, for
their part, are caught by the database and returned as 409 (`app.services.persistence`).

**Storage locations (Lot 14, A4).** The storage location is in the key of `card_copy`
since R20. Every function of this module takes it as a **mandatory parameter, without a
default value**, after `user_id`: an omission fails type checking, like the account in
Lot 6. The service checks that it does belong to the account (404 otherwise, with the
message of an unknown identifier); defaulting to "Non rangé" is the business of the
routes (`app.services.inventories.resolve_id`), never of this module. `allocated_real`
and `proxies_allocated` only sum the decks that draw from this storage location
(`deck.inventory_id`). A card played in a deck is not transferred: `transfer` is bounded
by what is available at the source, and `/sync` (`stock.transfer`, B2) will call it as
is.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import Card, CardCategory, CardCopy, Deck, DeckCard
from app.schemas.base import MAX_DB_INT
from app.schemas.collection import (
    BundleDeposit,
    CardCopyCreate,
    CardCopyUpdate,
)
from app.services import catalog, inventories, loans
from app.services.errors import ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import commit_or_conflict
from app.services.text_search import contains_folded, folded_order


def _deck_card_sum_stmt(
    column,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    excluding_deck_id: int | None = None,
):
    """Query: sum of a `deck_card` column over the account's decks that draw from this
    storage location, for this key.
    """
    stmt = (
        select(func.coalesce(func.sum(column), 0))
        .select_from(DeckCard)
        .join(Deck, Deck.id == DeckCard.deck_id)
        .where(
            DeckCard.user_id == user_id,
            Deck.inventory_id == inventory_id,
            DeckCard.card_id == card_id,
            DeckCard.language_code == language_code,
            DeckCard.card_set_id == card_set_id,
        )
    )
    if excluding_deck_id is not None:
        stmt = stmt.where(DeckCard.deck_id != excluding_deck_id)
    return stmt


def allocated_real(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_deck_id: int | None = None,
    excluding_loan_id: int | None = None,
) -> int:
    """Copies of this storage location that are no longer free: those taken by the live
    decks of the account that draw from it (owned real ones, excluding proxies and
    borrowed cards), plus the unreturned copies of the lines lent from this storage
    location (Lot 14b, C5).

    A line lent from a deck adds nothing: its copies are already counted in the deck
    (D12). A borrowed card that takes the place of a proxy in a deck counts among the
    real ones of its line but takes nothing from the collection:
    `loans.borrowed_in_inventory_decks` removes it (C20). `excluding_loan_id` sets aside
    a loan about to be rewritten.
    """
    stmt = _deck_card_sum_stmt(
        DeckCard.quantity - DeckCard.proxy_quantity,
        user_id,
        inventory_id,
        card_id,
        language_code,
        card_set_id,
        excluding_deck_id,
    )
    borrowed = loans.borrowed_in_inventory_decks(
        db,
        user_id,
        inventory_id,
        card_id,
        language_code,
        card_set_id,
        excluding_deck_id=excluding_deck_id,
    )
    return (
        int(db.scalar(stmt))
        - borrowed
        + loans.lent_from_inventory(
            db,
            user_id,
            inventory_id,
            card_id,
            language_code,
            card_set_id,
            excluding_loan_id=excluding_loan_id,
        )
    )


def proxies_allocated(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> int:
    """Proxies present in the account's live decks that draw from this storage location,
    for this entry.
    """
    stmt = _deck_card_sum_stmt(
        DeckCard.proxy_quantity,
        user_id,
        inventory_id,
        card_id,
        language_code,
        card_set_id,
    )
    return int(db.scalar(stmt))


def list_stock(
    db: Session,
    user_id: int,
    *,
    inventory_id: int | None,
    language_code: str | None = None,
    card_set_id: int | None = None,
    category: CardCategory | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[CardCopy]:
    """The account's entries. `inventory_id` is mandatory but nullable: `None` returns
    all storage locations, an identifier restricts to that one (404 if it does not
    belong to the account).
    """
    stmt = (
        select(CardCopy)
        .join(Card, Card.id == CardCopy.card_id)
        .where(CardCopy.user_id == user_id)
        .options(joinedload(CardCopy.card).joinedload(Card.clan))
    )
    if inventory_id is not None:
        inventories.load(db, user_id, inventory_id)
        stmt = stmt.where(CardCopy.inventory_id == inventory_id)
    if language_code:
        code = catalog.normalize_language_code(language_code)
        stmt = stmt.where(CardCopy.language_code == code)
    if card_set_id is not None:
        stmt = stmt.where(CardCopy.card_set_id == card_set_id)
    if category is not None:
        stmt = stmt.where(Card.category == category)
    if q:
        stmt = stmt.where(contains_folded(Card.name, q))
    stmt = (
        stmt.order_by(
            *folded_order(Card.name),
            Card.group_code,
            Card.id,
            CardCopy.language_code,
            CardCopy.card_set_id,
            CardCopy.inventory_id,
        )
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(stmt))


def get_copy(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> CardCopy:
    """The entry of this storage location for this key (404 if the storage location does
    not belong to the account, with the message of an unknown identifier).
    """
    inventories.load(db, user_id, inventory_id)
    code = catalog.normalize_language_code(language_code)
    copy = db.scalars(
        select(CardCopy)
        .where(
            CardCopy.user_id == user_id,
            CardCopy.inventory_id == inventory_id,
            CardCopy.card_id == card_id,
            CardCopy.language_code == code,
            CardCopy.card_set_id == card_set_id,
        )
        .options(joinedload(CardCopy.card).joinedload(Card.clan))
    ).one_or_none()
    if copy is None:
        raise NotFoundError(
            f"No collection entry for card {card_id} in {code} from set "
            f"{card_set_id} in this storage.",
            code="card_copy_not_found",
            card_id=card_id,
            language_code=code,
            card_set_id=card_set_id,
        )
    return copy


def _copy_exists(card_id: int, language_code: str) -> ConflictError:
    return ConflictError(
        f"Card {card_id} is already in the collection in {language_code} in this "
        "storage: change the existing entry.",
        code="card_copy_exists",
        card_id=card_id,
        language_code=language_code,
    )


def _concurrent_copy() -> ConflictError:
    return ConflictError(
        "A collection entry was created at the same time.",
        code="card_copy_concurrent_creation",
    )


def create_copy(
    db: Session, user_id: int, inventory_id: int, payload: CardCopyCreate
) -> CardCopy:
    """Creates the entry in this storage location. `payload.inventory` is not reread
    here: the caller resolved it (`inventories.resolve_ref`).
    """
    inventories.load(db, user_id, inventory_id)
    code = catalog.normalize_language_code(payload.language_code)
    if db.get(Card, payload.card_id) is None:
        raise NotFoundError(
            f"Card {payload.card_id} not found.",
            code="card_not_found",
            card_id=payload.card_id,
        )
    catalog.get_language(db, code)
    catalog.get_printing(db, payload.card_id, payload.card_set_id)
    copy_key = (user_id, inventory_id, payload.card_id, code, payload.card_set_id)
    if db.get(CardCopy, copy_key) is not None:
        raise _copy_exists(payload.card_id, code)
    copy = CardCopy(
        user_id=user_id,
        inventory_id=inventory_id,
        card_id=payload.card_id,
        language_code=code,
        card_set_id=payload.card_set_id,
        quantity_owned=payload.quantity_owned,
        notes=payload.notes,
    )
    db.add(copy)
    commit_or_conflict(db, _copy_exists(payload.card_id, code))
    return get_copy(db, user_id, inventory_id, copy.card_id, code, copy.card_set_id)


def update_copy(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    payload: CardCopyUpdate,
) -> CardCopy:
    copy = get_copy(db, user_id, inventory_id, card_id, language_code, card_set_id)
    changes = payload.model_dump(exclude_unset=True)

    if "quantity_owned" in changes:
        used = allocated_real(
            db, user_id, inventory_id, card_id, copy.language_code, card_set_id
        )
        if changes["quantity_owned"] < used:
            raise ConflictError(
                f"{used} copy(ies) are allocated to decks or lent: cannot go down "
                f"to {changes['quantity_owned']} owned.",
                code="card_copy_below_allocated",
                allocated_count=used,
                requested_count=changes["quantity_owned"],
            )
    for field, value in changes.items():
        setattr(copy, field, value)
    db.commit()
    return copy


def delete_copy(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> None:
    """Deletes an entry, unless a live deck of the account that draws from this storage
    location consumes a real copy of it.

    Since Lot 4b (track A1,
    `docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`), a deck line
    can exist without a collection entry (all-proxy line): the mere presence of a line
    referencing this key is no longer enough to refuse the deletion, only its real
    consumption (`quantity - proxy_quantity`) counts. Without that, a line born without
    an entry would still prevent the disappearance of an entry it does not reserve.
    """
    copy = get_copy(db, user_id, inventory_id, card_id, language_code, card_set_id)
    allocated = allocated_real(
        db, user_id, inventory_id, card_id, copy.language_code, card_set_id
    )
    if allocated:
        raise ConflictError(
            f"{allocated} real copy(ies) are allocated by deck line(s) (archived "
            "decks included): remove them from the decks first, or set its "
            "quantity to 0.",
            code="card_copy_allocated",
            allocated_count=allocated,
        )
    db.delete(copy)
    # Possible race with an addition to a deck: the database refuses the deletion.
    refusal = ConflictError(
        "This entry is used by a deck.", code="card_copy_used_by_deck"
    )
    commit_or_conflict(db, refusal)


def deposit_bundle(
    db: Session,
    user_id: int,
    inventory_id: int,
    bundle_id: int,
    payload: BundleDeposit,
) -> list[CardCopy]:
    """Pours the contents of a product into this storage location of the account, in the
    given language.

    Adds to the existing stock of this storage location (creating the missing entries),
    in a single transaction. **Not idempotent**: replaying the call adds the product a
    second time. Idempotency of replayed writes is the business of `/sync` (Lot 3).

    409 if the result would exceed `MAX_DB_INT` for any entry of the product (the
    ceiling the schemas impose on `quantity_owned`): nothing is then written.
    """
    inventories.load(db, user_id, inventory_id)
    code = catalog.normalize_language_code(payload.language_code)
    catalog.get_language(db, code)
    bundle = catalog.get_bundle(db, bundle_id)
    # Each card is filed under the set of the product (Lot 4): every `precon` occurrence
    # of a product designates a printing of that set (checked on the catalogue, see
    # docs/lots/04-inventaire/plan.md).
    card_set_id = bundle.card_set_id
    contents = catalog.bundle_contents(db, bundle_id)
    if not contents:
        raise ConflictError(
            f"Product {bundle_id} has no known content: nothing to add.",
            code="bundle_empty",
            bundle_id=bundle_id,
        )

    # A single query for the entries already in the collection (no N+1).
    existing = {
        copy.card_id: copy
        for copy in db.scalars(
            select(CardCopy)
            .where(
                CardCopy.user_id == user_id,
                CardCopy.inventory_id == inventory_id,
                CardCopy.card_id.in_([card.id for card, _ in contents]),
                CardCopy.language_code == code,
                CardCopy.card_set_id == card_set_id,
            )
            .options(joinedload(CardCopy.card).joinedload(Card.clan))
        )
    }
    # Ceiling check before any write: no entry is created or modified if a single one of
    # the totals would exceed what the schemas accept.
    for card, per_bundle in contents:
        current = existing[card.id].quantity_owned if card.id in existing else 0
        total = current + per_bundle * payload.count
        if total > MAX_DB_INT:
            raise ConflictError(
                f"The deposit would bring card {card.id} to {total} copy(ies) in "
                f"{code}, beyond the limit of {MAX_DB_INT}: lower the number of "
                "products.",
                code="bundle_deposit_overflow",
                card_id=card.id,
                language_code=code,
                total=total,
                maximum=MAX_DB_INT,
            )

    copies = []
    for card, per_bundle in contents:
        copy = existing.get(card.id)
        if copy is None:
            # `card` (clan preloaded by `bundle_contents`) serves the response.
            copy = CardCopy(
                user_id=user_id,
                inventory_id=inventory_id,
                card_id=card.id,
                card=card,
                language_code=code,
                card_set_id=card_set_id,
                quantity_owned=0,
                notes=None,
            )
            db.add(copy)
        copy.quantity_owned += per_bundle * payload.count
        copies.append(copy)
    commit_or_conflict(db, _concurrent_copy())
    return copies


def add_copies(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    quantity: int,
) -> CardCopy:
    """Adds copies to an entry of this storage location, created if needed, **without
    committing**: the caller does it with the rest of its work (`scans.confirm`).

    A delta, not a state: two devices that each add a copy give two.
    """
    inventories.load(db, user_id, inventory_id)
    code = catalog.get_language(db, language_code).code
    catalog.get_printing(db, card_id, card_set_id)
    key = (user_id, inventory_id, card_id, code, card_set_id)
    copy = db.get(CardCopy, key, populate_existing=True)
    if copy is None:
        copy = CardCopy(
            user_id=user_id,
            inventory_id=inventory_id,
            card_id=card_id,
            language_code=code,
            card_set_id=card_set_id,
            quantity_owned=0,
            notes=None,
        )
        db.add(copy)
    total = copy.quantity_owned + quantity
    if total > MAX_DB_INT:
        raise ConflictError(
            f"This would bring the entry to {total} copies, beyond the limit of "
            f"{MAX_DB_INT}.",
            code="card_copy_overflow",
            total=total,
            maximum=MAX_DB_INT,
        )
    copy.quantity_owned = total
    return copy


def _transfer_destination(
    db: Session, source: CardCopy, destination_id: int, quantity: int
) -> CardCopy:
    """The entry that receives `quantity` copies, created if needed; 409 if it would
    exceed the ceiling.
    """
    key = (
        source.user_id,
        destination_id,
        source.card_id,
        source.language_code,
        source.card_set_id,
    )
    target = db.get(CardCopy, key)
    if target is None:
        target = CardCopy(
            user_id=source.user_id,
            inventory_id=destination_id,
            card_id=source.card_id,
            language_code=source.language_code,
            card_set_id=source.card_set_id,
            quantity_owned=0,
            notes=None,
        )
    total = target.quantity_owned + quantity
    if total > MAX_DB_INT:
        raise ConflictError(
            f"The transfer would bring card {source.card_id} to {total} "
            f"copy(ies) in {source.language_code} in the destination, beyond the "
            f"limit of {MAX_DB_INT}.",
            code="transfer_overflow",
            card_id=source.card_id,
            language_code=source.language_code,
            total=total,
            maximum=MAX_DB_INT,
        )
    return target


def transfer(
    db: Session,
    user_id: int,
    source_id: int,
    destination_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    quantity: int,
) -> tuple[CardCopy | None, CardCopy]:
    """Transfers `quantity` copies from one storage location to another (A5), in one
    transaction; returns (source, destination), the source being `None` if the
    transfer emptied it (entry deleted, note reconciled with the destination, P5).

    404 for a storage location outside the account or a missing source entry, 409 if
    `quantity` exceeds what is available at the source (owned minus what the decks that
    draw from it play) or the ceiling of the destination, 422 if source and destination
    are the same storage location: the schema only compares the two designations
    received, an identifier and a reference can point to the same storage location. This
    is the function `/sync` will call (`stock.transfer`).
    """
    if source_id == destination_id:
        raise InvalidRequestError(
            "source and destination designate the same storage: nothing to "
            "transfer.",
            code="transfer_same_inventory",
            loc=("body", "destination"),
        )
    inventories.load(db, user_id, destination_id)
    source = get_copy(db, user_id, source_id, card_id, language_code, card_set_id)
    allocated = allocated_real(
        db, user_id, source_id, card_id, source.language_code, card_set_id
    )
    available = source.quantity_owned - allocated
    if quantity > available:
        raise ConflictError(
            f"Not enough copies: {quantity} to transfer, {max(available, 0)} "
            f"available in this storage out of {source.quantity_owned} owned (the "
            "rest is played in decks or lent).",
            code="transfer_copies_insufficient",
            requested_count=quantity,
            available_count=max(available, 0),
            owned_count=source.quantity_owned,
        )
    target = _transfer_destination(db, source, destination_id, quantity)
    target.quantity_owned += quantity
    db.add(target)
    source.quantity_owned -= quantity
    emptied = source.quantity_owned == 0
    if emptied:
        target.notes = inventories.merge_notes(target.notes, source.notes)
        db.delete(source)
    commit_or_conflict(db, _concurrent_copy())
    destination = get_copy(
        db, user_id, destination_id, card_id, target.language_code, card_set_id
    )
    return (None if emptied else source), destination
