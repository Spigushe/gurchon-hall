"""Public links to a decklist (Lot 13, `docs/lots/13-partage/plan.md`, A3).

A link designates a deck by an eight-character token (P3), live (the page shows the deck
at the time of reading) or frozen (the page shows the list copied at creation, in
`deck_share_card`, with the name, the archetype and, if the link shows them, the notes
of that moment, P1 and P2). A played version of Lot 8 is shared frozen: its list is
copied, the version itself never moves.

**Scope by account.** Every owner function takes `user_id` as a mandatory parameter,
without a default value. A deck or a link of another account does not exist for this
module: same 404, same message as an unknown identifier. The only function without
`user_id` is the public read (`read_shared_decklist`), which knows no account and only
returns the username of the owner (P2).

**Life cycle (P5).** A link is purged, which is the only way to revoke it
(`purge_shares`). Deleting a deck removes its live links in the deletion's transaction
(`revoke_live_shares`) and keeps its frozen ones. This module does not import
`app.services.decks`, which imports it in turn for this revocation.
"""

import secrets
from collections.abc import Callable, Iterable

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.db.folding import fold_text
from app.models import (
    Card,
    Deck,
    DeckCard,
    DeckShare,
    DeckShareCard,
    DeckShareKind,
    DeckVersion,
    DeckVersionCard,
    UserAccount,
)
from app.models.enums import CardCategory
from app.models.share import SHARE_TOKEN_ALPHABET, SHARE_TOKEN_LENGTH
from app.schemas.share import (
    DeckShareCreate,
    DeckShareRead,
    SharedDeckCardRead,
    SharedDecklistRead,
    SharedDeckState,
    SharePurgeScope,
)
from app.services import catalog
from app.services.errors import ConflictError, NotFoundError
from app.services.persistence import commit_or_conflict

SHARE_TOKEN_ATTEMPTS = 20
"""Attempts before giving up, when the database refuses a token already taken (P3). With
63⁸ tokens, one is enough in practice; twenty is a ceiling, as for the discriminator
of a deck.
"""

SHARED_LIST_NOT_FOUND = "List not found."
"""Single message of the public read: unknown token, purged, or live link of a deleted
deck are not told apart.
"""

type TokenPicker = Callable[[], str]


def pick_token() -> str:
    """A random token: `SHARE_TOKEN_LENGTH` draws of `secrets.choice` over the 63
    characters of the alphabet (P3).
    """
    return "".join(
        secrets.choice(SHARE_TOKEN_ALPHABET) for _ in range(SHARE_TOKEN_LENGTH)
    )


# --------------------------------------------------------------------------
# Owner reads
# --------------------------------------------------------------------------


def _get_deck(db: Session, user_id: int, deck_id: int) -> Deck:
    """A deck of the account, deleted included; 404 otherwise, same message as
    `decks._get_deck` (`docs/lots/06-comptes/decisions.md`).
    """
    deck = db.get(Deck, deck_id)
    if deck is None or deck.user_id != user_id:
        raise NotFoundError(
            f"Deck {deck_id} not found.", code="deck_not_found", deck_id=deck_id
        )
    return deck


def _share_read(share: DeckShare) -> DeckShareRead:
    deck = share.deck
    return DeckShareRead(
        id=share.id,
        token=share.token,
        kind=share.kind,
        show_notes=share.show_notes,
        created_at=share.created_at,
        frozen_name=share.frozen_name,
        deck_version_number=(
            share.deck_version.number if share.deck_version is not None else None
        ),
        deck=SharedDeckState(
            id=deck.id,
            name=deck.name,
            discriminator=deck.discriminator,
            archived_at=deck.archived_at,
            deleted_at=deck.deleted_at,
        ),
    )


def _owned_shares(user_id: int, *conditions):
    """Links of the account, from the most recent to the oldest, deck and version
    preloaded.
    """
    return (
        select(DeckShare)
        .where(DeckShare.user_id == user_id, *conditions)
        .options(joinedload(DeckShare.deck), joinedload(DeckShare.deck_version))
        .order_by(DeckShare.created_at.desc(), DeckShare.id.desc())
    )


def list_deck_shares(db: Session, user_id: int, deck_id: int) -> list[DeckShareRead]:
    """The links of a deck, readable even when deleted (it then only keeps its frozen
    ones).
    """
    _get_deck(db, user_id, deck_id)
    shares = db.scalars(_owned_shares(user_id, DeckShare.deck_id == deck_id))
    return [_share_read(share) for share in shares]


def list_my_shares(db: Session, user_id: int) -> list[DeckShareRead]:
    """All the links of the account, deleted decks included (Account screen)."""
    return [_share_read(share) for share in db.scalars(_owned_shares(user_id))]


# --------------------------------------------------------------------------
# Creation
# --------------------------------------------------------------------------


def _current_list(db: Session, deck: Deck) -> dict[int, int]:
    """`card_id -> total quantity` of the current list, languages and sets combined,
    like `freeze_decklist` of Lot 8. A deleted deck has no live line any more (and is
    not shared: the caller has already refused it).
    """
    rows = db.execute(
        select(DeckCard.card_id, func.sum(DeckCard.quantity))
        .where(DeckCard.deck_id == deck.id)
        .group_by(DeckCard.card_id)
    )
    return {card_id: int(total) for card_id, total in rows}


def _version_list(db: Session, deck: Deck, number: int) -> tuple[DeckVersion, dict]:
    version = db.scalars(
        select(DeckVersion).where(
            DeckVersion.deck_id == deck.id, DeckVersion.number == number
        )
    ).first()
    if version is None:
        raise NotFoundError(
            f"Version {number} of deck {deck.id} not found.",
            code="deck_version_not_found",
            deck_id=deck.id,
            version_number=number,
        )
    lines = db.execute(
        select(DeckVersionCard.card_id, DeckVersionCard.quantity).where(
            DeckVersionCard.deck_version_id == version.id
        )
    )
    return version, {card_id: quantity for card_id, quantity in lines}


def _new_share(
    user_id: int,
    deck: Deck,
    payload: DeckShareCreate,
    token: str,
    cards: dict[int, int],
    version: DeckVersion | None,
) -> DeckShare:
    share = DeckShare(
        user_id=user_id,
        deck_id=deck.id,
        token=token,
        kind=payload.kind,
        show_notes=payload.show_notes,
    )
    if payload.kind is DeckShareKind.FROZEN:
        share.frozen_name = deck.name
        share.frozen_archetype = deck.archetype
        # Notes the page will never show are not copied: the frozen link keeps nothing
        # private that it does not have to publish.
        share.frozen_notes = deck.notes if payload.show_notes else None
        share.deck_version_id = version.id if version is not None else None
        share.cards = [
            DeckShareCard(card_id=card_id, quantity=quantity)
            for card_id, quantity in sorted(cards.items())
        ]
    return share


def create_deck_share(
    db: Session,
    user_id: int,
    deck_id: int,
    payload: DeckShareCreate,
    *,
    pick: TokenPicker | None = None,
) -> DeckShareRead:
    """Creates a link. Live, it copies nothing; frozen, it copies the current list of
    the deck or the played version `deck_version_number`, with the name, the
    archetype and (if `show_notes`) the notes of the moment.

    An archived deck can be shared; a deleted deck cannot (409). The token is drawn at
    random and redrawn if the database refuses it (race or duplicate); 409 after
    `SHARE_TOKEN_ATTEMPTS` refusals. `pick` is injectable to test this path without
    depending on chance.
    """
    deck = _get_deck(db, user_id, deck_id)
    if deck.deleted_at is not None:
        raise ConflictError(
            f"Deck {deck_id} is deleted: it can no longer be shared.",
            code="deck_deleted_not_shareable",
            deck_id=deck_id,
        )
    version: DeckVersion | None = None
    cards: dict[int, int] = {}
    if payload.kind is DeckShareKind.FROZEN:
        if payload.deck_version_number is not None:
            version, cards = _version_list(db, deck, payload.deck_version_number)
        else:
            cards = _current_list(db, deck)
    draw = pick or pick_token
    for _ in range(SHARE_TOKEN_ATTEMPTS):
        share = _new_share(user_id, deck, payload, draw(), cards, version)
        db.add(share)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()  # token already taken: another draw
            deck = _get_deck(db, user_id, deck_id)
            if version is not None:
                version = db.get(DeckVersion, version.id)
            continue
        refusal = ConflictError(
            "The link could not be saved (concurrent write).",
            code="share_write_conflict",
        )
        commit_or_conflict(db, refusal)
        return _share_read(
            db.scalars(_owned_shares(user_id, DeckShare.id == share.id)).one()
        )
    raise ConflictError(
        f"No free token could be drawn after {SHARE_TOKEN_ATTEMPTS} attempts: "
        "try again.",
        code="share_token_unavailable",
        attempts_count=SHARE_TOKEN_ATTEMPTS,
    )


# --------------------------------------------------------------------------
# Purge and revocation
# --------------------------------------------------------------------------


def revoke_live_shares(db: Session, deck_id: int) -> int:
    """Deletes the **live** links of a deck, without commit: the logical deletion of the
    deck removes them in its own transaction (P5). The frozen ones stay. Returns the
    number of links removed.
    """
    result = db.execute(
        delete(DeckShare).where(
            DeckShare.deck_id == deck_id, DeckShare.kind == DeckShareKind.LIVE
        )
    )
    return result.rowcount


def _purge_selection(db: Session, user_id: int, share_ids: Iterable[int]) -> int:
    """A selection, checked **in full** before any deletion: 404 for an unknown link or
    one of another account (same message). The links of deleted decks are selected
    like the others (P5 amended at F).
    """
    ids = list(dict.fromkeys(share_ids))
    owned = set(
        db.scalars(
            select(DeckShare.id).where(
                DeckShare.user_id == user_id, DeckShare.id.in_(ids)
            )
        )
    )
    for share_id in ids:
        if share_id not in owned:
            raise NotFoundError(
                f"Link {share_id} not found.",
                code="share_not_found",
                share_id=share_id,
            )
    return _delete_shares(db, DeckShare.user_id == user_id, DeckShare.id.in_(ids))


def _delete_shares(db: Session, *conditions) -> int:
    # `ON DELETE CASCADE` carries away `deck_share_card`; SQLite applies it because
    # `PRAGMA foreign_keys` is active on every connection.
    return db.execute(delete(DeckShare).where(*conditions)).rowcount


def purge_shares(
    db: Session,
    user_id: int,
    scope: SharePurgeScope,
    share_ids: Iterable[int] = (),
) -> int:
    """Purge of the account's links, one transaction, and returns their number.

    `selected`: the links `share_ids`, deleted decks included, refused in full if one is
    unknown; `deleted_decks`: the frozen ones of deleted decks; `all`: all of them. The
    last two are idempotent.
    """
    if scope is SharePurgeScope.SELECTED:
        revoked = _purge_selection(db, user_id, share_ids)
    elif scope is SharePurgeScope.DELETED_DECKS:
        deleted_decks = select(Deck.id).where(
            Deck.user_id == user_id, Deck.deleted_at.is_not(None)
        )
        revoked = _delete_shares(
            db, DeckShare.user_id == user_id, DeckShare.deck_id.in_(deleted_decks)
        )
    else:
        revoked = _delete_shares(db, DeckShare.user_id == user_id)
    commit_or_conflict(
        db,
        ConflictError(
            "The purge could not be saved (concurrent write).",
            code="share_purge_write_conflict",
        ),
    )
    return revoked


# --------------------------------------------------------------------------
# Lecture publique
# --------------------------------------------------------------------------


def _shared_list(db: Session, share: DeckShare) -> dict[int, int]:
    """`card_id -> quantity` of the page: the deck at the time of reading for a live
    one, the copy of the link for a frozen one.
    """
    if share.kind is DeckShareKind.FROZEN:
        return {line.card_id: line.quantity for line in share.cards}
    return _current_list(db, share.deck)


def _reprinted_card_ids(db: Session, cards: Iterable[Card]) -> list[int]:
    """Non *advanced* crypt cards of the list whose folded name is borne by another non
    *advanced* crypt card with a smaller VEKN identifier (the recent version of a
    reprinted vampire), by ascending identifier: exactly `reprintedCardIds` of the
    client.
    """
    crypt = [
        c for c in cards if c.category is CardCategory.CRYPT and not c.advanced
    ]
    if not crypt:
        return []
    folded = {card.id: fold_text(card.name) for card in crypt}
    oldest: dict[str, int] = {}
    rows = db.execute(
        select(Card.name, Card.vekn_id).where(
            Card.category == CardCategory.CRYPT,
            Card.advanced.is_(False),
            func.fold_text(Card.name).in_(set(folded.values())),
        )
    )
    for name, vekn_id in rows:
        key = fold_text(name)
        if key not in oldest or vekn_id < oldest[key]:
            oldest[key] = vekn_id
    return sorted(
        card.id
        for card in crypt
        if oldest.get(folded[card.id], card.vekn_id) < card.vekn_id
    )


def _public_cards(db: Session, quantities: dict[int, int]):
    """The cards of the list in the shape of `GET /cartes`, by ascending identifier,
    with their quantity.
    """
    if not quantities:
        return []
    items = catalog.list_cards(db, ids=sorted(quantities), limit=len(quantities))
    return [
        SharedDeckCardRead(card=item, quantity=quantities[item.id])
        for item in sorted(items, key=lambda item: item.id)
    ]


def read_shared_decklist(db: Session, token: str) -> SharedDecklistRead:
    """The list of a token, without session or account (P2, A3). Unknown or purged
    token: the same 404. A live link whose deck is deleted no longer exists (the
    deletion removed it; the guard only serves to show nothing of a deleted deck if a
    direct write had left it).
    """
    share = db.scalars(
        select(DeckShare)
        .where(DeckShare.token == token)
        .options(joinedload(DeckShare.deck))
    ).first()
    if share is None:
        raise NotFoundError(SHARED_LIST_NOT_FOUND, code="shared_list_not_found")
    frozen = share.kind is DeckShareKind.FROZEN
    if not frozen and share.deck.deleted_at is not None:
        raise NotFoundError(SHARED_LIST_NOT_FOUND, code="shared_list_not_found")
    author = db.scalar(
        select(UserAccount.username).where(UserAccount.id == share.user_id)
    )
    cards = _public_cards(db, _shared_list(db, share))
    reprinted = _reprinted_card_ids(
        db, db.scalars(select(Card).where(Card.id.in_([c.card.id for c in cards])))
    )
    notes = share.frozen_notes if frozen else share.deck.notes
    return SharedDecklistRead(
        name=share.frozen_name if frozen else share.deck.name,
        archetype=share.frozen_archetype if frozen else share.deck.archetype,
        kind=share.kind,
        frozen_at=share.created_at if frozen else None,
        author=author,
        notes=notes if share.show_notes else None,
        cards=cards,
        reprinted_card_ids=reprinted,
    )
