"""Rangements de la collection (Lot 14, `docs/lots/14-inventaires/plan.md`).

Privés à chaque compte, sur le patron des lieux (`app.services.venues`) : le
rangement d'un autre compte rend 404, avec le message d'un identifiant inconnu ;
le nom est unique par compte, comparé sans casse ni accents (`fold_text`).

**« Non rangé » existe toujours.** R20 le crée pour chaque compte existant et
`app.services.auth.create_account` avec chaque compte suivant, dans la même
transaction. `get_or_create_unsorted` le recrée pourtant s'il manque, sur le
patron de `players.get_or_create_me` : une écriture de collection ou de deck
ne doit pas échouer parce qu'un compte aurait été créé hors de ces deux
chemins (insertion à la main, fabrique de test). Les lectures, elles, ne
créent rien. Il ne se crée pas par l'API, ne se renomme pas, ne change ni de
genre ni de symbole et ne se supprime pas (409) ; seules ses notes se
modifient.

**Supprimer un rangement le verse dans « Non rangé »** (P6) : `delete_inventory`
fait tout en une transaction (quantités additionnées sous la même clé, notes
rapprochées comme au transfert, P5), et c'est la fonction que `/sync` appellera
pour `inventory.delete` (B2, livré). Le rapprochement des notes (`merge_notes`) est
partagé avec le transfert (`app.services.stock.transfer`).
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
# « Non rangé » et chargement par compte
# --------------------------------------------------------------------------


def get_unsorted(db: Session, user_id: int) -> Inventory | None:
    """Le « Non rangé » du compte, ou `None` s'il manque (rien n'est créé)."""
    return db.scalar(
        select(Inventory).where(
            Inventory.user_id == user_id,
            Inventory.kind == InventoryKind.UNSORTED,
        )
    )


def get_or_create_unsorted(db: Session, user_id: int) -> Inventory:
    """Le « Non rangé » du compte, créé s'il manque. Ne valide pas : `flush`
    seulement, la transaction de l'appelant décide."""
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
    """Identifiant du « Non rangé » du compte, créé s'il manque."""
    return get_or_create_unsorted(db, user_id).id


def _not_found(inventory_id: int) -> NotFoundError:
    return NotFoundError(f"Rangement {inventory_id} introuvable.")


def load(db: Session, user_id: int, inventory_id: int) -> Inventory:
    """Le rangement du compte, ou 404 : un rangement d'un autre compte rend le
    même message qu'un identifiant inconnu."""
    inventory = db.scalar(
        select(Inventory).where(
            Inventory.id == inventory_id, Inventory.user_id == user_id
        )
    )
    if inventory is None:
        raise _not_found(inventory_id)
    return inventory


def resolve_id(db: Session, user_id: int, inventory_id: int | None) -> int:
    """Le rangement d'un paramètre de requête `inventory_id`, vérifié par
    compte (404) ; omis, celui de « Non rangé », créé au besoin."""
    if inventory_id is None:
        return unsorted_id(db, user_id)
    return load(db, user_id, inventory_id).id


def resolve_read_id(db: Session, user_id: int, inventory_id: int | None) -> int:
    """Comme `resolve_id`, pour une lecture : omis, « Non rangé » sans le
    créer (un compte qui n'en a pas n'a aucune entrée : 404)."""
    if inventory_id is not None:
        return load(db, user_id, inventory_id).id
    unsorted = get_unsorted(db, user_id)
    if unsorted is None:
        raise NotFoundError(f"Rangement « {UNSORTED_INVENTORY_NAME} » introuvable.")
    return unsorted.id


def resolve_ref(
    db: Session,
    user_id: int,
    ref: InventoryRef | None,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "inventory"),
) -> int:
    """Le rangement qu'une `InventoryRef` désigne, vérifié par compte (404) ;
    omise, « Non rangé ». Une `client_ref` en ligne rend 422 (`/sync` passe
    `allow_client_ref=True`)."""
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
    """Tous les rangements du compte, « Non rangé » en tête, puis par genre et
    par nom replié."""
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
# Écriture
# --------------------------------------------------------------------------


def reserved_name_error() -> ConflictError:
    """Le refus du nom de « Non rangé », commun à la route et à `/sync`."""
    return ConflictError(
        f"« {UNSORTED_INVENTORY_NAME} » est le rangement réservé : choisir un "
        "autre nom."
    )


def find_by_name(
    db: Session, user_id: int, name: str, *, exclude_id: int | None = None
) -> Inventory | None:
    """Rangement du compte dont le nom replié égale `name` replié (« Non rangé »
    compris, s'il porte ce nom)."""
    stmt = select(Inventory).where(
        Inventory.user_id == user_id, equals_folded(Inventory.name, name)
    )
    if exclude_id is not None:
        stmt = stmt.where(Inventory.id != exclude_id)
    return db.scalars(stmt.order_by(Inventory.id)).first()


def _check_name_free(
    db: Session, user_id: int, name: str, *, exclude_id: int | None = None
) -> None:
    """409 si le nom (replié) est celui d'un autre rangement du compte, ou celui
    de « Non rangé » même quand celui-ci manque."""
    if fold_text(name) == fold_text(UNSORTED_INVENTORY_NAME):
        raise reserved_name_error()
    existing = find_by_name(db, user_id, name, exclude_id=exclude_id)
    if existing is not None:
        raise ConflictError(f"Un rangement nommé {existing.name!r} existe déjà.")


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
    commit_or_conflict(db, f"Un rangement nommé {payload.name!r} existe déjà.")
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
                f"« {UNSORTED_INVENTORY_NAME} » est le rangement réservé : seules "
                f"ses notes se modifient (reçu : {', '.join(forbidden)})."
            )
    name = changes.get("name")
    if name is not None and name != inventory.name:
        _check_name_free(db, user_id, name, exclude_id=inventory.id)
    for field, value in changes.items():
        setattr(inventory, field, value)
    if changes:
        commit_or_conflict(db, f"Un rangement nommé {name!r} existe déjà.")
    return _read_one(db, inventory)


def merge_notes(destination: str | None, source: str | None) -> str | None:
    """Rapproche la note d'une entrée qui disparaît de celle qui la reçoit (P5).

    Sans note à la destination, elle reprend celle de la source ; sinon la
    note de la source s'ajoute à la ligne, sauf si elle y est déjà (un aller
    et retour ne duplique pas la note). Rien à rapprocher sans note source.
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
        f"Le versement porterait la carte {card_id} à {total} exemplaire(s) en "
        f"{language_code}, au-delà du plafond de {MAX_DB_INT}."
    )


def _move_loan_lines(db: Session, user_id: int, source_id: int, target_id: int) -> None:
    """Les lignes de prêt tirées du rangement passent sur « Non rangé » (Lot
    14b) : deux lignes d'un même prêt pour la même impression se fondent en
    une, la quantité s'additionnant et les retours aussi, jour par jour."""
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
    """Verse toutes les entrées du rangement `source_id` dans « Non rangé » et
    rend (entrées, exemplaires) versés. Ne valide pas.

    Une entrée sans homologue change simplement de rangement ; sinon sa
    quantité s'ajoute à celle de « Non rangé » sous la même clé et sa note est
    rapprochée, puis elle disparaît. Les decks qui puisaient dans ce rangement
    passent à « Non rangé » (Lot 15 ; aucun au Lot 14).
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
    # Plafond vérifié avant toute écriture : un refus ne laisse rien derrière lui.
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
    """Supprime un rangement après avoir versé son contenu dans « Non rangé »,
    en une transaction. 409 pour « Non rangé » lui-même."""
    inventory = load(db, user_id, inventory_id)
    if inventory.kind is InventoryKind.UNSORTED:
        raise ConflictError(
            f"« {UNSORTED_INVENTORY_NAME} » est le rangement réservé : il ne se "
            "supprime pas."
        )
    target_id = unsorted_id(db, user_id)
    entries, copies = pour_into_unsorted(db, user_id, inventory.id)
    db.delete(inventory)
    with integrity_as_conflict(db, "Ce rangement est encore utilisé."):
        db.commit()
    return InventoryDeleteResult(
        unsorted_inventory_id=target_id, moved_entries=entries, moved_copies=copies
    )
