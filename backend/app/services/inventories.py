"""Storage locations of the collection (Lot 14, `docs/lots/14-inventaires/plan.md`).

Private to each account, on the pattern of venues (`app.services.venues`): the storage
location of another account returns 404, with the message of an unknown identifier; the
name is unique per account, compared without case or accents (`fold_text`).

**“Non rangé” always exists.** R20 creates it for every existing account and
`app.services.auth.create_account` with every following account, in the same
transaction. `get_or_create_unsorted` nevertheless recreates it if it is missing, on the
pattern of `players.get_or_create_me`: a collection or deck write must not fail because
an account was created outside these two paths (manual insertion, test factory). Reads,
for their part, create nothing. It is not created through the API, is not renamed,
changes neither kind nor symbol and is not deleted (409); only its notes can be
modified.

**Deleting a storage location pours it into “Non rangé”** (P6): `delete_inventory` does
everything in one transaction (quantities added under the same key, notes reconciled as
on a transfer, P5), and it is the function `/sync` will call for `inventory.delete` (B2,
delivered). The reconciliation of notes (`merge_notes`) is shared with the transfer
(`app.services.stock.transfer`).
"""

from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session

from app.db.folding import fold_text
from app.models import CardCopy, Deck, Inventory, LoanLine, LoanReturn
from app.models.enums import InventoryKind
from app.models.inventory import (
    DEFAULT_ICON_BY_KIND,
    DEFAULT_INVENTORY_COLOR,
    UNSORTED_INVENTORY_NAME,
)
from app.schemas.base import MAX_DB_INT
from app.schemas.inventory import (
    InventoryCreate,
    InventoryDeleteResult,
    InventoryRead,
    InventoryUpdate,
)
from app.schemas.refs import InventoryRef
from app.services import refs
from app.services.errors import ConflictError, NotFoundError
from app.services.persistence import commit_or_conflict, integrity_as_conflict
from app.services.text_search import equals_folded, folded_order

_KIND_ORDER = {
    InventoryKind.UNSORTED: 0,
    InventoryKind.BINDER: 1,
    InventoryKind.BOX: 2,
    InventoryKind.DRAWER: 3,
    InventoryKind.OTHER: 4,
}


# --------------------------------------------------------------------------
# “Non rangé” and loading by account
# --------------------------------------------------------------------------


def get_unsorted(db: Session, user_id: int) -> Inventory | None:
    """The account's “Non rangé”, or `None` if it is missing (nothing is created)."""
    return db.scalar(
        select(Inventory).where(
            Inventory.user_id == user_id,
            Inventory.kind == InventoryKind.UNSORTED,
        )
    )


def get_or_create_unsorted(db: Session, user_id: int) -> Inventory:
    """The account's “Non rangé”, created if missing. Does not commit: `flush` only, the
    caller's transaction decides.
    """
    unsorted = get_unsorted(db, user_id)
    if unsorted is not None:
        return unsorted
    unsorted = Inventory(
        user_id=user_id,
        name=UNSORTED_INVENTORY_NAME,
        kind=InventoryKind.UNSORTED,
    )
    db.add(unsorted)
    db.flush()
    return unsorted


def unsorted_id(db: Session, user_id: int) -> int:
    """Identifier of the account's “Non rangé”, created if missing."""
    return get_or_create_unsorted(db, user_id).id


def _not_found(inventory_id: int) -> NotFoundError:
    return NotFoundError(
        f"Storage {inventory_id} not found.",
        code="inventory_not_found",
        inventory_id=inventory_id,
    )


def load(db: Session, user_id: int, inventory_id: int) -> Inventory:
    """The account's storage location, or 404: a storage location of another account
    returns the same message as an unknown identifier.
    """
    inventory = db.scalar(
        select(Inventory).where(
            Inventory.id == inventory_id, Inventory.user_id == user_id
        )
    )
    if inventory is None:
        raise _not_found(inventory_id)
    return inventory


def resolve_id(db: Session, user_id: int, inventory_id: int | None) -> int:
    """The storage location of a query parameter `inventory_id`, checked per account
    (404); omitted, that of “Non rangé”, created if needed.
    """
    if inventory_id is None:
        return unsorted_id(db, user_id)
    return load(db, user_id, inventory_id).id


def resolve_read_id(db: Session, user_id: int, inventory_id: int | None) -> int:
    """Like `resolve_id`, for a read: omitted, “Non rangé” without creating it (an
    account without one has no entry: 404).
    """
    if inventory_id is not None:
        return load(db, user_id, inventory_id).id
    unsorted = get_unsorted(db, user_id)
    if unsorted is None:
        raise NotFoundError(
            "The “Unsorted” storage was not found.",
            code="inventory_unsorted_not_found",
        )
    return unsorted.id


def resolve_ref(
    db: Session,
    user_id: int,
    ref: InventoryRef | None,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "inventory"),
) -> int:
    """The storage location an `InventoryRef` designates, checked per account (404);
    omitted, “Non rangé”. An online `client_ref` returns 422 (`/sync` passes
    `allow_client_ref=True`).
    """
    if ref is None:
        return unsorted_id(db, user_id)
    ident = refs.inventory_id_of(
        db, user_id, ref, allow_client_ref=allow_client_ref, loc=loc
    )
    return load(db, user_id, ident).id


# --------------------------------------------------------------------------
# Lecture
# --------------------------------------------------------------------------


def _entries():
    return (
        select(func.count())
        .select_from(CardCopy)
        .where(
            CardCopy.inventory_id == Inventory.id, CardCopy.user_id == Inventory.user_id
        )
        .correlate(Inventory)
        .scalar_subquery()
    )


def _copies():
    return (
        select(func.coalesce(func.sum(CardCopy.quantity_owned), 0))
        .where(
            CardCopy.inventory_id == Inventory.id, CardCopy.user_id == Inventory.user_id
        )
        .correlate(Inventory)
        .scalar_subquery()
    )


def _decks():
    return (
        select(func.count())
        .select_from(Deck)
        .where(Deck.inventory_id == Inventory.id, Deck.user_id == Inventory.user_id)
        .correlate(Inventory)
        .scalar_subquery()
    )


def _read(
    inventory: Inventory, entries: int, copies: int, decks: int
) -> InventoryRead:
    return InventoryRead(
        id=inventory.id,
        name=inventory.name,
        kind=inventory.kind,
        icon=inventory.icon,
        color=inventory.color,
        notes=inventory.notes,
        entry_count=entries,
        copy_count=copies,
        deck_count=decks,
        created_at=inventory.created_at,
        updated_at=inventory.updated_at,
    )


def _read_one(db: Session, inventory: Inventory) -> InventoryRead:
    row = db.execute(
        select(_entries(), _copies(), _decks()).where(Inventory.id == inventory.id)
    ).one()
    return _read(inventory, *row)


def list_inventories(db: Session, user_id: int) -> list[InventoryRead]:
    """All the storage locations of the account, “Non rangé” first, then by kind and by
    folded name.
    """
    kind_rank = case(
        {kind: rank for kind, rank in _KIND_ORDER.items()}, value=Inventory.kind
    )
    stmt = (
        select(Inventory, _entries(), _copies(), _decks())
        .where(Inventory.user_id == user_id)
        .order_by(kind_rank, *folded_order(Inventory.name), Inventory.id)
    )
    return [_read(inv, *counts) for inv, *counts in db.execute(stmt).all()]


def get_inventory(db: Session, user_id: int, inventory_id: int) -> InventoryRead:
    return _read_one(db, load(db, user_id, inventory_id))


# --------------------------------------------------------------------------
# Writing
# --------------------------------------------------------------------------


def reserved_name_error() -> ConflictError:
    """The refusal of the name of “Non rangé”, common to the route and to `/sync`."""
    return ConflictError(
        "“Unsorted” is the reserved storage: choose another name.",
        code="inventory_name_reserved",
    )


def _name_taken(name: str | None) -> ConflictError:
    return ConflictError(
        f"A storage named {name!r} already exists.",
        code="inventory_name_taken",
        name=name,
    )


def find_by_name(
    db: Session, user_id: int, name: str, *, exclude_id: int | None = None
) -> Inventory | None:
    """Storage location of the account whose folded name equals `name` folded (“Non
    rangé” included, if it bears that name).
    """
    stmt = select(Inventory).where(
        Inventory.user_id == user_id, equals_folded(Inventory.name, name)
    )
    if exclude_id is not None:
        stmt = stmt.where(Inventory.id != exclude_id)
    return db.scalars(stmt.order_by(Inventory.id)).first()


def _check_name_free(
    db: Session, user_id: int, name: str, *, exclude_id: int | None = None
) -> None:
    """409 if the name (folded) is that of another storage location of the account, or
    that of “Non rangé” even when the latter is missing.
    """
    if fold_text(name) == fold_text(UNSORTED_INVENTORY_NAME):
        raise reserved_name_error()
    existing = find_by_name(db, user_id, name, exclude_id=exclude_id)
    if existing is not None:
        raise _name_taken(existing.name)


def create_inventory(
    db: Session, user_id: int, payload: InventoryCreate
) -> InventoryRead:
    _check_name_free(db, user_id, payload.name)
    inventory = Inventory(
        user_id=user_id,
        name=payload.name,
        kind=payload.kind,
        icon=payload.icon or DEFAULT_ICON_BY_KIND[payload.kind],
        color=payload.color or DEFAULT_INVENTORY_COLOR,
        notes=payload.notes,
    )
    db.add(inventory)
    commit_or_conflict(db, _name_taken(payload.name))
    db.refresh(inventory)
    return _read(inventory, 0, 0, 0)


def update_inventory(
    db: Session, user_id: int, inventory_id: int, payload: InventoryUpdate
) -> InventoryRead:
    inventory = load(db, user_id, inventory_id)
    changes = payload.model_dump(exclude_unset=True)
    if inventory.kind is InventoryKind.UNSORTED:
        forbidden = sorted(set(changes) - {"notes"})
        if forbidden:
            raise ConflictError(
                "“Unsorted” is the reserved storage: only its notes can be "
                f"changed (received: {', '.join(forbidden)}).",
                code="inventory_unsorted_read_only",
                fields=", ".join(forbidden),
            )
    name = changes.get("name")
    if name is not None and name != inventory.name:
        _check_name_free(db, user_id, name, exclude_id=inventory.id)
    for field, value in changes.items():
        setattr(inventory, field, value)
    if changes:
        commit_or_conflict(db, _name_taken(name))
    return _read_one(db, inventory)


def merge_notes(destination: str | None, source: str | None) -> str | None:
    """Reconciles the note of an entry that disappears with that of the one receiving it
    (P5).

    Without a note at the destination, it takes that of the source; otherwise the
    source's note is appended on a new line, unless it is already there (a round trip
    does not duplicate the note). Nothing to reconcile without a source note.
    """
    if not source or not source.strip():
        return destination
    if not destination or not destination.strip():
        return source
    if source.strip() == destination.strip():
        return destination
    return f"{destination}\n{source}"


def _overflow(card_id: int, language_code: str, total: int) -> ConflictError:
    return ConflictError(
        f"Pouring would bring card {card_id} to {total} copy(ies) in "
        f"{language_code}, beyond the limit of {MAX_DB_INT}.",
        code="inventory_pour_overflow",
        card_id=card_id,
        language_code=language_code,
        total=total,
        maximum=MAX_DB_INT,
    )


def _move_loan_lines(db: Session, user_id: int, source_id: int, target_id: int) -> None:
    """The loan lines drawn from the storage location move to “Non rangé” (Lot 14b): two
    lines of the same loan for the same printing merge into one, the quantity adding
    up and the returns too, day by day.
    """
    lines = db.scalars(
        select(LoanLine).where(
            LoanLine.user_id == user_id, LoanLine.inventory_id == source_id
        )
    ).all()
    for line in lines:
        twin = db.scalar(
            select(LoanLine).where(
                LoanLine.loan_id == line.loan_id,
                LoanLine.user_id == user_id,
                LoanLine.card_id == line.card_id,
                LoanLine.language_code == line.language_code,
                LoanLine.card_set_id == line.card_set_id,
                LoanLine.inventory_id == target_id,
            )
        )
        if twin is None:
            line.inventory_id = target_id
            continue
        twin.quantity += line.quantity
        for returned in line.returns:
            same_day = next(
                (r for r in twin.returns if r.returned_on == returned.returned_on),
                None,
            )
            if same_day is None:
                twin.returns.append(
                    LoanReturn(
                        returned_on=returned.returned_on, quantity=returned.quantity
                    )
                )
            else:
                same_day.quantity += returned.quantity
        db.delete(line)


def pour_into_unsorted(db: Session, user_id: int, source_id: int) -> tuple[int, int]:
    """Pours all the entries of the storage location `source_id` into “Non rangé” and
    returns (entries, copies) poured. Does not commit.

    An entry without a counterpart simply changes storage location; otherwise its
    quantity is added to that of “Non rangé” under the same key and its note is
    reconciled, then it disappears. The decks that drew from this storage location move
    to “Non rangé” (Lot 15; none in Lot 14).
    """
    target_id = unsorted_id(db, user_id)
    sources = list(
        db.scalars(
            select(CardCopy).where(
                CardCopy.user_id == user_id, CardCopy.inventory_id == source_id
            )
        )
    )
    homologues = {
        (c.card_id, c.language_code, c.card_set_id): c
        for c in db.scalars(
            select(CardCopy).where(
                CardCopy.user_id == user_id, CardCopy.inventory_id == target_id
            )
        )
    }
    moved_copies = sum(c.quantity_owned for c in sources)
    # Ceiling checked before any write: a refusal leaves nothing behind.
    for copy in sources:
        key = (copy.card_id, copy.language_code, copy.card_set_id)
        twin = homologues.get(key)
        if twin is not None and twin.quantity_owned + copy.quantity_owned > MAX_DB_INT:
            total = twin.quantity_owned + copy.quantity_owned
            raise _overflow(copy.card_id, copy.language_code, total)
    for copy in sources:
        twin = homologues.get((copy.card_id, copy.language_code, copy.card_set_id))
        if twin is None:
            copy.inventory_id = target_id
        else:
            twin.quantity_owned += copy.quantity_owned
            twin.notes = merge_notes(twin.notes, copy.notes)
            db.delete(copy)
    db.execute(
        update(Deck)
        .where(Deck.user_id == user_id, Deck.inventory_id == source_id)
        .values(inventory_id=target_id)
    )
    _move_loan_lines(db, user_id, source_id, target_id)
    db.flush()
    return len(sources), moved_copies


def delete_inventory(
    db: Session, user_id: int, inventory_id: int
) -> InventoryDeleteResult:
    """Deletes a storage location after pouring its contents into “Non rangé”, in one
    transaction. 409 for “Non rangé” itself.
    """
    inventory = load(db, user_id, inventory_id)
    if inventory.kind is InventoryKind.UNSORTED:
        raise ConflictError(
            "“Unsorted” is the reserved storage: it cannot be deleted.",
            code="inventory_unsorted_not_deletable",
        )
    target_id = unsorted_id(db, user_id)
    entries, copies = pour_into_unsorted(db, user_id, inventory.id)
    db.delete(inventory)
    refusal = ConflictError(
        "This storage is still in use.", code="inventory_still_referenced"
    )
    with integrity_as_conflict(db, refusal):
        db.commit()
    return InventoryDeleteResult(
        unsorted_inventory_id=target_id, moved_entries=entries, moved_copies=copies
    )
