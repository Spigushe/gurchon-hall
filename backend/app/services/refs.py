"""Resolution of the designations of a resource (Lot 7, B2).

A write designates the venue, the tournament, each player and each deck by a reference
(`app.schemas.refs`): a server identifier, or the `client_ref` of an object created
offline. This module is common to the online routes and to `/sync` (B3), so that a
refusal has the same cause and the same message on both sides.

* **Each designated resource is loaded limited to the account**: that of another account
  returns 404, with the message of an unknown identifier. Without this loading, it is
  the composite foreign key that would refuse, with a misleading 409 that would reveal
  the existence of the resource.
* **An online `client_ref` is refused (422)**: the client only writes through the queue,
  and only `/sync` knows the references it created. `/sync` passes
  `allow_client_ref=True`.
* **A reference is resolved in the journal, by kind**: a deck reference passed where a
  tournament is expected designates nothing (A10). Only **applied** creations count: a
  refused creation leaves its trace without reserving the reference.
* **Everything is resolved before the first write**: a refused designation therefore
  leaves nothing behind it.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Deck, Player, SyncOperation, Tournament, Venue
from app.models.enums import SyncOperationStatus, SyncResourceKind
from app.schemas.refs import (
    DeckRef,
    GameRef,
    InventoryRef,
    LoanRef,
    ParticipantRef,
    PlayerRef,
    TournamentRef,
    VenueRef,
)
from app.services import players
from app.services.errors import (
    ConflictError,
    DomainError,
    InvalidRequestError,
    NotFoundError,
)

_JOURNAL_COLUMN = {
    SyncResourceKind.DECK: SyncOperation.deck_id,
    SyncResourceKind.PLAYER: SyncOperation.player_id,
    SyncResourceKind.VENUE: SyncOperation.venue_id,
    SyncResourceKind.TOURNAMENT: SyncOperation.tournament_id,
    SyncResourceKind.GAME: SyncOperation.game_id,
    SyncResourceKind.INVENTORY: SyncOperation.inventory_id,
    SyncResourceKind.LOAN: SyncOperation.loan_id,
}

_NOUN = {
    SyncResourceKind.DECK: "deck",
    SyncResourceKind.PLAYER: "player",
    SyncResourceKind.VENUE: "venue",
    SyncResourceKind.TOURNAMENT: "tournament",
    SyncResourceKind.GAME: "game",
    SyncResourceKind.INVENTORY: "storage",
    SyncResourceKind.LOAN: "loan",
}


class UnresolvedClientRef(DomainError):
    """The resource designated by a client reference was never created (or its creation
    was refused). Verdict `unresolved_client_ref` of `/sync`.
    """

    status_code = 404


def applied_creation(
    db: Session, user_id: int, client_ref: str, kind: SyncResourceKind | None = None
) -> SyncOperation | None:
    """The **applied** creation that gave its identity to this reference, for this
    account and, if `kind` is given, for this kind of resource.

    A `client_ref` of another account does not count: it behaves like an unknown
    reference (Lot 6, `docs/lots/06-comptes/decisions.md`). Without `kind`, this is the
    search for a reference already taken, whatever its kind: the partial unique index of
    the journal holds for all kinds at once.
    """
    stmt = select(SyncOperation).where(
        SyncOperation.user_id == user_id,
        SyncOperation.client_ref == client_ref,
        SyncOperation.status == SyncOperationStatus.APPLIED,
    )
    if kind is not None:
        stmt = stmt.where(SyncOperation.resource_kind == kind)
    return db.scalars(stmt).one_or_none()


def designated(entry: SyncOperation) -> tuple[SyncResourceKind | None, int | None]:
    """The resource this creation designated: kind and identifier, null for a kind
    without a column in the journal.
    """
    kind = entry.resource_kind
    if kind not in _JOURNAL_COLUMN:
        return None, None
    return kind, getattr(entry, _JOURNAL_COLUMN[kind].key)


def ref_taken(entry: SyncOperation, client_ref: str) -> ConflictError:
    """The refusal of a `client_ref` already given to the creation `entry`."""
    kind, ident = designated(entry)
    what = "a resource" if kind is None else f"{_NOUN[kind]} {ident}"
    return ConflictError(
        f"Client reference {client_ref!r} already designates {what}: a reference "
        "is never reused, draw a new one.",
        code="client_ref_taken",
        client_ref=client_ref,
        kind=None if kind is None else kind.value,
        resource_id=ident,
    )


def resolve_client_ref(
    db: Session, user_id: int, client_ref: str, kind: SyncResourceKind
) -> int:
    """Server identifier of the resource of this kind created under this reference, or
    `UnresolvedClientRef`.
    """
    creation = applied_creation(db, user_id, client_ref, kind)
    column = _JOURNAL_COLUMN[kind].key
    resolved = None if creation is None else getattr(creation, column)
    if resolved is None:
        raise UnresolvedClientRef(
            f"No {_NOUN[kind]} was created under client reference {client_ref!r} "
            "(creation missing from the journal, or refused).",
            code="client_ref_unresolved",
            kind=kind.value,
            client_ref=client_ref,
        )
    return resolved


def _id_of(
    db: Session,
    user_id: int,
    kind: SyncResourceKind,
    identifier: int | None,
    client_ref: str | None,
    allow_client_ref: bool,
    loc: tuple[str, ...],
) -> int:
    if client_ref is None:
        assert identifier is not None  # “exactly one designation”, schema
        return identifier
    if not allow_client_ref:
        raise InvalidRequestError(
            "A client reference is only used by sync: designate the "
            f"{_NOUN[kind]} by its identifier.",
            code="client_ref_online_not_allowed",
            loc=(*loc, "client_ref"),
            kind=kind.value,
        )
    return resolve_client_ref(db, user_id, client_ref, kind)


def _loader(db: Session, user_id: int, model, ident: int, missing):
    """The account's resource `ident`, or the error that `missing(ident)` returns."""
    row = db.scalar(select(model).where(model.id == ident, model.user_id == user_id))
    if row is None:
        raise missing(ident)
    return row


def _no_venue(ident: int) -> NotFoundError:
    return NotFoundError(
        f"Venue {ident} not found.", code="venue_not_found", venue_id=ident
    )


def _no_tournament(ident: int) -> NotFoundError:
    return NotFoundError(
        f"Tournament {ident} not found.",
        code="tournament_not_found",
        tournament_id=ident,
    )


def _no_deck(ident: int) -> NotFoundError:
    return NotFoundError(
        f"Deck {ident} not found.", code="deck_not_found", deck_id=ident
    )


def _no_player(ident: int) -> NotFoundError:
    return NotFoundError(
        f"Player {ident} not found.", code="player_not_found", player_id=ident
    )


def resolve_venue(
    db: Session,
    user_id: int,
    ref: VenueRef | None,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "venue"),
) -> Venue | None:
    """The designated venue of the account, `None` if `ref` is `None`."""
    if ref is None:
        return None
    ident = _id_of(
        db,
        user_id,
        SyncResourceKind.VENUE,
        ref.venue_id,
        ref.client_ref,
        allow_client_ref,
        loc,
    )
    return _loader(db, user_id, Venue, ident, _no_venue)


def resolve_tournament(
    db: Session,
    user_id: int,
    ref: TournamentRef | None,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "tournament"),
) -> Tournament | None:
    """The designated tournament of the account, `None` if `ref` is `None`."""
    if ref is None:
        return None
    ident = _id_of(
        db,
        user_id,
        SyncResourceKind.TOURNAMENT,
        ref.tournament_id,
        ref.client_ref,
        allow_client_ref,
        loc,
    )
    return _loader(db, user_id, Tournament, ident, _no_tournament)


def resolve_deck(
    db: Session,
    user_id: int,
    ref: DeckRef,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "deck"),
) -> Deck:
    """The designated deck of the account, deleted or not (the refusal of a deleted deck
    depends on the line, A8: that is the caller's business).
    """
    ident = _id_of(
        db,
        user_id,
        SyncResourceKind.DECK,
        ref.deck_id,
        ref.client_ref,
        allow_client_ref,
        loc,
    )
    return _loader(db, user_id, Deck, ident, _no_deck)


def resolve_game_id(
    db: Session,
    user_id: int,
    ref: GameRef,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "game"),
) -> int:
    """Identifier of the designated game (existence checked by the game service, which
    loads it for the account).
    """
    return _id_of(
        db,
        user_id,
        SyncResourceKind.GAME,
        ref.game_id,
        ref.client_ref,
        allow_client_ref,
        loc,
    )


def resolve_player(
    db: Session,
    user_id: int,
    ref: ParticipantRef | PlayerRef,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "player"),
) -> Player:
    """The designated player: `{"me": true}` gives the account's “Moi” (created if
    needed, without committing: the caller keeps the transaction).
    """
    if isinstance(ref, ParticipantRef) and ref.me:
        return players.get_or_create_me(db, user_id)
    ident = _id_of(
        db,
        user_id,
        SyncResourceKind.PLAYER,
        ref.player_id,
        ref.client_ref,
        allow_client_ref,
        loc,
    )
    return _loader(db, user_id, Player, ident, _no_player)


def inventory_id_of(
    db: Session,
    user_id: int,
    ref: InventoryRef,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "inventory"),
) -> int:
    """The identifier a storage location reference designates (Lot 14, A1).

    An online `client_ref` is refused (422), as for the other kinds; through `/sync`, it
    is resolved in the journal. Membership of the account is not checked here:
    `app.services.inventories.load` checks it (404 for the storage location of another
    account), and `resolve_ref` chains both.
    """
    return _id_of(
        db,
        user_id,
        SyncResourceKind.INVENTORY,
        ref.inventory_id,
        ref.client_ref,
        allow_client_ref,
        loc,
    )


def resolve_loan_id(
    db: Session,
    user_id: int,
    ref: LoanRef,
    *,
    allow_client_ref: bool = False,
    loc: tuple[str, ...] = ("body", "loan"),
) -> int:
    """Identifier of the designated loan (Lot 14b, A1), on the pattern of
    `resolve_game_id`: existence and membership of the account are checked by the
    loan service, which loads it for the account (404 otherwise).
    """
    return _id_of(
        db,
        user_id,
        SyncResourceKind.LOAN,
        ref.loan_id,
        ref.client_ref,
        allow_client_ref,
        loc,
    )
