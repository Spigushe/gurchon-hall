"""Replay of the offline queue: `POST /sync` (Lot 3).

The semantics are those of `app.schemas.sync` and `docs/reference/sync.md`; this module
only applies them. It writes **no business rule**: each operation goes through the
service that carries the rule online (`stock`, `decks`), which refuses it for the same
reasons and with the same message.

Course of a batch, in `apply_batch`:

1. the exclusive write transaction is taken (`app.db.locking`), **before** any read:
   this is what makes “check then write” safe and settles known limit no. 1 of
   `docs/lots/00-02-socle/decisions.md` for batches;
2. the idempotency keys of the batch are looked up in the journal, under this lock (a
   concurrent batch carrying the same keys has therefore already been committed, or is
   waiting);
3. each operation is processed in the order received, under its own savepoint:
   * known key and same fingerprint: the verdict of that time is returned (`replayed`);
   * known key, other fingerprint: `mismatched_replay`, nothing is journalled (the key
     already belongs to the other request);
   * new key: the service is called. A business error (404 / 409 / 422 of the online
     service) cancels what it had written and is journalled as a refusal;
4. once per deck touched by a line, the removal of `proxy_allowed` is decided on the
   result of the batch (Lot 17, P12, `decks.settle_proxy_watch`);
5. everything, effects and journal, is committed by a single `COMMIT` at the end. A
   refusal therefore never fails the batch, and an operation is never applied without
   being journalled (otherwise its replay, a product deposit for example, would apply it
   again).

An **unexpected** error (bug, database unavailable) is not a verdict: it is not
journalled as a refusal, goes up as a 500 and cancels the whole batch. The client then
replays the same batch, which is harmless.

Unknown language: no fallback is made here. The contract entrusts the fallback to `XX`
to the queue on the client side (`POST /langues` having no offline equivalent); a
language absent from the server is therefore refused `not_found`, as `POST /stock` would
refuse it online.
"""

import logging
from collections import Counter
from dataclasses import dataclass
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.db.locking import serialized_writes
from app.models import CardCopy, DeckCard, UserAccount
from app.models.base import utcnow
from app.models.enums import (
    InventoryKind,
    SyncErrorCode,
    SyncOperationStatus,
    SyncOperationType,
    SyncResourceKind,
)
from app.models.sync import SyncOperation
from app.observability import SYNC_LOGGER
from app.schemas.collection import CardCopyCreate, CardCopyUpdate, DeckCardUpdate
from app.schemas.refs import InventoryRef
from app.schemas.sync import (
    AccountSetCardLanguageOperation,
    AccountSetLocaleOperation,
    AccountSetScanSharingOperation,
    AnySyncOperation,
    BundleDepositOperation,
    DeckCardDeleteOperation,
    DeckCardReprintOperation,
    DeckCardUpsertOperation,
    DeckCreateOperation,
    DeckDeleteOperation,
    DeckRef,
    DeckUpdateOperation,
    GameCreateOperation,
    GameDeleteOperation,
    GameUpdateOperation,
    InventoryCreateOperation,
    InventoryDeleteOperation,
    InventoryUpdateOperation,
    LoanCreateOperation,
    LoanDeleteOperation,
    LoanDraftDeleteOperation,
    LoanDraftSaveOperation,
    LoanReturnOperation,
    LoanUpdateOperation,
    PlayerCreateOperation,
    PlayerDeleteOperation,
    PlayerUpdateOperation,
    ScanConfirmDeckOperation,
    ScanConfirmLoanOperation,
    ScanConfirmOperation,
    ScanConfirmReturnOperation,
    ScanDeleteOperation,
    StockDeleteOperation,
    StockTransferOperation,
    StockUpsertOperation,
    SyncOperationError,
    SyncOperationResult,
    SyncOutcome,
    SyncRequest,
    SyncResourceRef,
    SyncResult,
    TournamentCreateOperation,
    TournamentDeleteOperation,
    TournamentUpdateOperation,
    TutorialRecordOperation,
    VenueCreateOperation,
    VenueDeleteOperation,
    VenueUpdateOperation,
    fingerprint,
)
from app.services import (
    auth,
    catalog,
    decks,
    games,
    inventories,
    loan_drafts,
    loans,
    players,
    refs,
    scans,
    stock,
    tournaments,
    tutorials,
    venues,
)
from app.services.errors import (
    Cause,
    DomainError,
    InvalidRequestError,
    NotFoundError,
)
from app.services.refs import UnresolvedClientRef


@dataclass(frozen=True, slots=True)
class Touched:
    """Resource an applied operation touched, as the journal keeps it."""

    kind: SyncResourceKind
    deck_id: int | None = None
    card_id: int | None = None
    language_code: str | None = None
    card_set_id: int | None = None
    bundle_id: int | None = None
    player_id: int | None = None
    venue_id: int | None = None
    tournament_id: int | None = None
    game_id: int | None = None
    inventory_id: int | None = None
    loan_id: int | None = None


# --------------------------------------------------------------------------
# Designation of decks
# --------------------------------------------------------------------------


def _resolve_deck(db: Session, user_id: int, ref: DeckRef) -> int:
    """Server identifier of the designated deck, by `deck_id` or by client reference.

    The reference is resolved in the journal **of the account** (`app.services.refs`),
    filtering on `status = 'applied'` and on the kind “deck”: a refused creation leaves
    its trace without reserving the reference. The journal being read within the batch's
    transaction, a creation made earlier in the same batch is already visible. A
    `deck_id` supplied directly is not checked here: the services called by `_execute`
    return 404 for a deck of another account, with the same message as an unknown
    identifier.
    """
    if ref.deck_id is not None:
        return ref.deck_id
    return refs.resolve_client_ref(db, user_id, ref.client_ref, SyncResourceKind.DECK)


# --------------------------------------------------------------------------
# One operation = one existing service
# --------------------------------------------------------------------------


def _execute(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """Calls the service of the equivalent online route, for this account."""
    match operation:
        case StockUpsertOperation(data=data):
            return _stock_upsert(db, user_id, data)

        case StockDeleteOperation(
            card_id=card_id,
            language_code=language_code,
            card_set_id=card_set_id,
            inventory=inventory,
        ):
            code = catalog.normalize_language_code(language_code)
            inventory_id = _inventory_of(db, user_id, inventory)
            stock.delete_copy(db, user_id, inventory_id, card_id, code, card_set_id)
            return Touched(
                SyncResourceKind.CARD_COPY,
                card_id=card_id,
                language_code=code,
                card_set_id=card_set_id,
                inventory_id=inventory_id,
            )

        case DeckCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            deck = decks.create_deck(db, user_id, data)
            return Touched(SyncResourceKind.DECK, deck_id=deck.id)

        case DeckUpdateOperation(deck=ref, data=data):
            deck_id = _resolve_deck(db, user_id, ref)
            decks.update_deck(db, user_id, deck_id, data)
            return Touched(SyncResourceKind.DECK, deck_id=deck_id)

        case DeckDeleteOperation(deck=ref):
            deck_id = _resolve_deck(db, user_id, ref)
            decks.delete_deck(db, user_id, deck_id)
            return Touched(SyncResourceKind.DECK, deck_id=deck_id)

        case DeckCardUpsertOperation(deck=ref, data=data):
            deck_id = _resolve_deck(db, user_id, ref)
            code = catalog.normalize_language_code(data.language_code)
            key = (deck_id, data.card_id, code, data.card_set_id)
            if db.get(DeckCard, key) is None:
                decks.add_card(db, user_id, deck_id, data)
            else:
                decks.update_card(
                    db,
                    user_id,
                    deck_id,
                    data.card_id,
                    code,
                    data.card_set_id,
                    # `acquired_quantity` is a side effect, not a state: on an existing
                    # line, it is bounded by the real copies the replacement adds (Lot
                    # 4b).
                    DeckCardUpdate(
                        quantity=data.quantity,
                        proxy_quantity=data.proxy_quantity,
                        acquired_quantity=data.acquired_quantity,
                    ),
                )
            return Touched(
                SyncResourceKind.DECK_CARD,
                deck_id=deck_id,
                card_id=data.card_id,
                language_code=code,
                card_set_id=data.card_set_id,
            )

        case DeckCardDeleteOperation(
            deck=ref,
            card_id=card_id,
            language_code=language_code,
            card_set_id=card_set_id,
        ):
            deck_id = _resolve_deck(db, user_id, ref)
            code = catalog.normalize_language_code(language_code)
            decks.remove_card(db, user_id, deck_id, card_id, code, card_set_id)
            return Touched(
                SyncResourceKind.DECK_CARD,
                deck_id=deck_id,
                card_id=card_id,
                language_code=code,
                card_set_id=card_set_id,
            )

        case DeckCardReprintOperation(
            deck=ref,
            card_id=card_id,
            language_code=language_code,
            card_set_id=card_set_id,
            data=data,
        ):
            # Lot 18: all or nothing, under the operation's savepoint. The resource
            # returned is the line of the new printing, the one that exists after the
            # change (the original may have been removed).
            deck_id = _resolve_deck(db, user_id, ref)
            _, target = decks.reprint_card(
                db,
                user_id,
                deck_id,
                card_id,
                catalog.normalize_language_code(language_code),
                card_set_id,
                data,
            )
            return Touched(
                SyncResourceKind.DECK_CARD,
                deck_id=deck_id,
                card_id=card_id,
                language_code=target.language_code,
                card_set_id=target.card_set_id,
            )

        case BundleDepositOperation(bundle_id=bundle_id, data=data):
            inventory_id = _inventory_of(db, user_id, data.inventory)
            stock.deposit_bundle(db, user_id, inventory_id, bundle_id, data)
            return Touched(
                SyncResourceKind.BUNDLE,
                bundle_id=bundle_id,
                language_code=catalog.normalize_language_code(data.language_code),
                inventory_id=inventory_id,
            )

    return _execute_inventory(db, user_id, operation)


def _inventory_of(db: Session, user_id: int, ref: InventoryRef | None) -> int:
    """Storage location designated by the operation, checked per account. A missing
    reference targets "Non rangé": this is what replays unchanged an operation
    entered before Lot 14 (A7).
    """
    return inventories.resolve_ref(db, user_id, ref, allow_client_ref=True)


def _stock_upsert(db: Session, user_id: int, data: CardCopyCreate) -> Touched:
    code = catalog.normalize_language_code(data.language_code)
    inventory_id = _inventory_of(db, user_id, data.inventory)
    if db.get(CardCopy, (user_id, inventory_id, data.card_id, code, data.card_set_id)):
        # The complete intended state: omitted fields take their default, they do not
        # keep what the server had.
        stock.update_copy(
            db,
            user_id,
            inventory_id,
            data.card_id,
            code,
            data.card_set_id,
            CardCopyUpdate(quantity_owned=data.quantity_owned, notes=data.notes),
        )
    else:
        stock.create_copy(db, user_id, inventory_id, data)
    return Touched(
        SyncResourceKind.CARD_COPY,
        card_id=data.card_id,
        language_code=code,
        card_set_id=data.card_set_id,
        inventory_id=inventory_id,
    )


def _execute_inventory(
    db: Session, user_id: int, operation: AnySyncOperation
) -> Touched:
    """The four types of Lot 14: storage locations and transfer (A5, A7).

    The services of the online route are called as is. Every designated storage location
    is resolved (and checked per account) before the first write: a storage location
    deleted in the meantime returns `not_found`, leaving nothing.
    """
    match operation:
        case InventoryCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            # Upsert by name, like `venue.create`: the storage location of the same
            # folded name is reused, nothing is written. "Non rangé" does not take part
            # in it.
            existing = inventories.find_by_name(db, user_id, data.name)
            if existing is None:
                inventory_id = inventories.create_inventory(db, user_id, data).id
            elif existing.kind is InventoryKind.UNSORTED:
                raise inventories.reserved_name_error()
            else:
                inventory_id = existing.id
            return Touched(SyncResourceKind.INVENTORY, inventory_id=inventory_id)

        case InventoryUpdateOperation(inventory=ref, data=data):
            inventory_id = _inventory_of(db, user_id, ref)
            inventories.update_inventory(db, user_id, inventory_id, data)
            return Touched(SyncResourceKind.INVENTORY, inventory_id=inventory_id)

        case InventoryDeleteOperation(inventory=ref):
            inventory_id = _inventory_of(db, user_id, ref)
            inventories.delete_inventory(db, user_id, inventory_id)
            return Touched(SyncResourceKind.INVENTORY, inventory_id=inventory_id)

        case StockTransferOperation(data=data):
            source_id = inventories.resolve_ref(
                db, user_id, data.source, allow_client_ref=True, loc=("body", "source")
            )
            destination_id = inventories.resolve_ref(
                db,
                user_id,
                data.destination,
                allow_client_ref=True,
                loc=("body", "destination"),
            )
            code = catalog.normalize_language_code(data.language_code)
            stock.transfer(
                db,
                user_id,
                source_id,
                destination_id,
                data.card_id,
                code,
                data.card_set_id,
                data.quantity,
            )
            return Touched(
                SyncResourceKind.CARD_COPY,
                card_id=data.card_id,
                language_code=code,
                card_set_id=data.card_set_id,
                inventory_id=destination_id,
            )

    return _execute_play(db, user_id, operation)


def _check_ref_free(db: Session, user_id: int, client_ref: str) -> None:
    """Refuses a `client_ref` already given to an applied creation of the account.

    Checked before the write: the database would refuse the duplicate (partial unique
    index, all kinds combined) but only at the insertion of the journal, when the
    resource would already be created.
    """
    existing = refs.applied_creation(db, user_id, client_ref)
    if existing is not None:
        raise refs.ref_taken(existing, client_ref)


def _execute_play(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """The twelve operations of Lot 7: players, venues, tournaments, games.

    The services of the online route are called as is, with `allow_client_ref=True` so
    that designations by client reference are resolved in the journal. Each service
    validates with a single `commit`, which releases the operation's savepoint.
    """
    match operation:
        case PlayerCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            # Upsert by name (P5): an opponent of the same folded name is reused,
            # nothing is written. “Moi” does not take part in the upsert.
            existing = players.find_by_name(db, user_id, data.name)
            if existing is None:
                player_id = players.create_player(db, user_id, data).id
            elif existing.is_me:
                raise players.name_taken_by_me()
            else:
                player_id = existing.id
            return Touched(SyncResourceKind.PLAYER, player_id=player_id)

        case PlayerUpdateOperation(player=ref, data=data):
            player = refs.resolve_player(db, user_id, ref, allow_client_ref=True)
            player_id = player.id
            players.update_player(db, user_id, player_id, data)
            return Touched(SyncResourceKind.PLAYER, player_id=player_id)

        case PlayerDeleteOperation(player=ref):
            player = refs.resolve_player(db, user_id, ref, allow_client_ref=True)
            player_id = player.id
            players.delete_player(db, user_id, player_id)
            return Touched(SyncResourceKind.PLAYER, player_id=player_id)

        case VenueCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            existing = venues.find_by_name(db, user_id, data.name)
            if existing is None:
                venue_id = venues.create_venue(db, user_id, data).id
            else:
                venue_id = existing.id
            return Touched(SyncResourceKind.VENUE, venue_id=venue_id)

        case VenueUpdateOperation(venue=ref, data=data):
            venue = refs.resolve_venue(db, user_id, ref, allow_client_ref=True)
            venue_id = venue.id
            venues.update_venue(db, user_id, venue_id, data)
            return Touched(SyncResourceKind.VENUE, venue_id=venue_id)

        case VenueDeleteOperation(venue=ref):
            venue = refs.resolve_venue(db, user_id, ref, allow_client_ref=True)
            venue_id = venue.id
            venues.delete_venue(db, user_id, venue_id)
            return Touched(SyncResourceKind.VENUE, venue_id=venue_id)

        case TournamentCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            tournament = tournaments.create_tournament(
                db, user_id, data, allow_client_ref=True
            )
            return Touched(SyncResourceKind.TOURNAMENT, tournament_id=tournament.id)

        case TournamentUpdateOperation(tournament=ref, data=data):
            found = refs.resolve_tournament(db, user_id, ref, allow_client_ref=True)
            tournament_id = found.id
            tournaments.update_tournament(
                db, user_id, tournament_id, data, allow_client_ref=True
            )
            return Touched(SyncResourceKind.TOURNAMENT, tournament_id=tournament_id)

        case TournamentDeleteOperation(tournament=ref):
            found = refs.resolve_tournament(db, user_id, ref, allow_client_ref=True)
            tournament_id = found.id
            tournaments.delete_tournament(db, user_id, tournament_id)
            return Touched(SyncResourceKind.TOURNAMENT, tournament_id=tournament_id)

        case GameCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            game = games.create_game(db, user_id, data, allow_client_ref=True)
            return Touched(SyncResourceKind.GAME, game_id=game.id)

        case GameUpdateOperation(game=ref, data=data, table=table):
            game_id = refs.resolve_game_id(db, user_id, ref, allow_client_ref=True)
            games.update_game(
                db,
                user_id,
                game_id,
                data,
                None if table is None else table.participations,
                allow_client_ref=True,
            )
            return Touched(SyncResourceKind.GAME, game_id=game_id)

        case GameDeleteOperation(game=ref):
            game_id = refs.resolve_game_id(db, user_id, ref, allow_client_ref=True)
            games.delete_game(db, user_id, game_id)
            return Touched(SyncResourceKind.GAME, game_id=game_id)

    return _execute_loan(db, user_id, operation)


def _execute_loan(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """The four types of Lot 14b: card loans (D7).

    The services of the online route are called as is, with `allow_client_ref=True`: the
    person, the storage locations and the decks of a loan may have been created earlier
    in the queue. The verdict keeps the loan touched (`loan_id`), which the client
    reference of a `loan.create` then designates.
    """
    match operation:
        case LoanCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            loan = loans.create_loan(db, user_id, data, allow_client_ref=True)
            return Touched(SyncResourceKind.LOAN, loan_id=loan.id)

        case LoanUpdateOperation(loan=ref, data=data):
            loan_id = refs.resolve_loan_id(db, user_id, ref, allow_client_ref=True)
            loans.update_loan(db, user_id, loan_id, data, allow_client_ref=True)
            return Touched(SyncResourceKind.LOAN, loan_id=loan_id)

        case LoanReturnOperation(loan=ref, data=data):
            loan_id = refs.resolve_loan_id(db, user_id, ref, allow_client_ref=True)
            loans.return_loan(db, user_id, loan_id, data, allow_client_ref=True)
            return Touched(SyncResourceKind.LOAN, loan_id=loan_id)

        case LoanDeleteOperation(loan=ref):
            loan_id = refs.resolve_loan_id(db, user_id, ref, allow_client_ref=True)
            loans.delete_loan(db, user_id, loan_id)
            return Touched(SyncResourceKind.LOAN, loan_id=loan_id)

    return _execute_account(db, user_id, operation)


def _execute_account(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """The account data outside collection and play: since Lot 19, the progress of the
    tutorials (`tutorial.record`, D4).

    The most advanced outcome wins; nothing is written when the operation brings
    nothing. No identifier column in the journal: the tutorial is designated by the key
    the client sent, and the verdict only carries the kind.
    """
    match operation:
        case TutorialRecordOperation(tutorial_key=tutorial_key, data=data):
            tutorials.record_progress(db, user_id, tutorial_key, data)
            return Touched(SyncResourceKind.TUTORIAL)

        case AccountSetLocaleOperation(data=data):
            auth.set_locale(db, db.get_one(UserAccount, user_id), data.locale)
            return Touched(SyncResourceKind.ACCOUNT)

        case AccountSetCardLanguageOperation(data=data):
            account = db.get_one(UserAccount, user_id)
            auth.set_card_language(db, account, data.language_code)
            return Touched(SyncResourceKind.ACCOUNT)

        case AccountSetScanSharingOperation(data=data):
            account = db.get_one(UserAccount, user_id)
            auth.set_scan_sharing(db, account, data.enabled)
            return Touched(SyncResourceKind.ACCOUNT)

    return _execute_scan(db, user_id, operation)


def _execute_scan(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """The scan operations (Lots 22 and 23). The verdict names neither the scan, nor
    the card, nor the deck or the loan it went to: kept next to a date, they would link
    the photos of the study set to the account. The router deletes the photos once the
    batch is committed.
    """
    match operation:
        case ScanConfirmOperation(scan_id=scan_id, data=data):
            inventory_id = _inventory_of(db, user_id, data.inventory)
            scans.confirm(db, user_id, str(scan_id), inventory_id, data)
            return Touched(SyncResourceKind.SCAN)

        case ScanDeleteOperation(scan_id=scan_id):
            scans.discard(db, user_id, str(scan_id))
            return Touched(SyncResourceKind.SCAN)

        case ScanConfirmDeckOperation(scan_id=scan_id, data=data):
            scans.confirm_for_deck(db, user_id, str(scan_id), data)
            return Touched(SyncResourceKind.SCAN)

        case ScanConfirmLoanOperation(scan_id=scan_id, data=data):
            scans.confirm_for_loan(db, user_id, str(scan_id), data)
            return Touched(SyncResourceKind.SCAN)

        case ScanConfirmReturnOperation(scan_id=scan_id, data=data):
            scans.confirm_return(db, user_id, str(scan_id), data)
            return Touched(SyncResourceKind.SCAN)

        case LoanDraftSaveOperation(draft_id=draft_id, data=data):
            loan_drafts.save_draft(
                db, user_id, str(draft_id), data, allow_client_ref=True
            )
            return Touched(SyncResourceKind.LOAN_DRAFT)

        case LoanDraftDeleteOperation(draft_id=draft_id):
            loan_drafts.delete_draft(db, user_id, str(draft_id))
            return Touched(SyncResourceKind.LOAN_DRAFT)

    raise AssertionError(f"Unhandled operation type: {operation.type!r}")


def _error_code(error: Exception) -> SyncErrorCode:
    """The refusal reason that matches the error of a service."""
    if isinstance(error, UnresolvedClientRef):
        return SyncErrorCode.UNRESOLVED_CLIENT_REF
    if isinstance(error, NotFoundError):
        return SyncErrorCode.NOT_FOUND
    if isinstance(error, InvalidRequestError):
        return SyncErrorCode.INVALID
    return SyncErrorCode.CONFLICT


# --------------------------------------------------------------------------
# Journal and verdicts
# --------------------------------------------------------------------------


def _result(entry: SyncOperation, outcome: SyncOutcome) -> SyncOperationResult:
    """The verdict as the journal remembers it: nothing is recomputed."""
    resource = None
    if entry.resource_kind is not None:
        resource = SyncResourceRef(
            kind=entry.resource_kind,
            deck_id=entry.deck_id,
            card_id=entry.card_id,
            language_code=entry.language_code,
            card_set_id=entry.card_set_id,
            bundle_id=entry.bundle_id,
            player_id=entry.player_id,
            venue_id=entry.venue_id,
            tournament_id=entry.tournament_id,
            game_id=entry.game_id,
            inventory_id=entry.inventory_id,
            loan_id=entry.loan_id,
        )
    error = None
    if entry.error_code is not None:
        error = SyncOperationError(
            code=entry.error_code,
            message=entry.error_message,
            reason=entry.error_reason,
            params=entry.error_params,
            causes=entry.error_causes,
        )
    return SyncOperationResult(
        operation_id=UUID(entry.operation_id),
        type=entry.operation_type,
        outcome=outcome,
        client_ref=entry.client_ref,
        resource=resource,
        error=error,
        processed_at=entry.processed_at,
    )


def _mismatch(operation: AnySyncOperation) -> SyncOperationResult:
    """Key already decided that comes back with another body: refused, not journalled.
    """
    reason = Cause(
        f"Idempotency key {operation.operation_id} was already used by another "
        "operation: a queued operation cannot be changed without changing its key.",
        code="operation_id_reused",
        operation_id=str(operation.operation_id),
    )
    return SyncOperationResult(
        operation_id=operation.operation_id,
        type=SyncOperationType(operation.type),
        outcome=SyncOutcome.REJECTED,
        error=SyncOperationError(
            code=SyncErrorCode.MISMATCHED_REPLAY,
            message=str(reason),
            reason=reason.code,
            params=reason.params,
        ),
        processed_at=utcnow(),
    )


def _process(
    db: Session,
    user_id: int,
    operation: AnySyncOperation,
    known: SyncOperation | None,
    body_hash: str,
    batch_id: str,
) -> SyncOperationResult:
    if known is not None:
        if known.request_hash != body_hash:
            return _mismatch(operation)
        return _result(known, SyncOutcome.REPLAYED)

    entry = SyncOperation(
        user_id=user_id,
        operation_id=str(operation.operation_id),
        batch_id=batch_id,
        operation_type=SyncOperationType(operation.type),
        request_hash=body_hash,
        recorded_at=operation.recorded_at,
        processed_at=utcnow(),
        # Filled in by creations only, applied or refused: it is “the creation that gave
        # its identity to this reference”.
        client_ref=getattr(operation, "client_ref", None),
    )
    try:
        touched = _execute(db, user_id, operation)
    except DomainError as error:
        # The service may have written before refusing: we go back to the savepoint of
        # this operation, nothing partial remains.
        db.rollback()
        entry.status = SyncOperationStatus.REJECTED
        entry.error_code = _error_code(error)
        entry.error_message = error.message
        if error.code is not None:
            entry.error_reason = error.code
            entry.error_params = error.params
            entry.error_causes = error.causes_payload()
        outcome = SyncOutcome.REJECTED
    else:
        entry.status = SyncOperationStatus.APPLIED
        entry.resource_kind = touched.kind
        entry.deck_id = touched.deck_id
        entry.card_id = touched.card_id
        entry.language_code = touched.language_code
        entry.card_set_id = touched.card_set_id
        entry.bundle_id = touched.bundle_id
        entry.player_id = touched.player_id
        entry.venue_id = touched.venue_id
        entry.tournament_id = touched.tournament_id
        entry.game_id = touched.game_id
        entry.inventory_id = touched.inventory_id
        entry.loan_id = touched.loan_id
        outcome = SyncOutcome.APPLIED

    result = _result(entry, outcome)  # before the commit, which expires the object
    db.add(entry)
    db.commit()  # releases the savepoint; the real COMMIT is that of the batch
    return result


def apply_batch(engine: Engine, request: SyncRequest, user_id: int) -> SyncResult:
    """Applies a batch of operations under a write lock, in the order received.

    Takes the engine and not a session: the transaction is opened here, by hand (see
    `app.db.locking`), and an ordinary session cannot share it.

    `user_id` is the account of the session that sent the batch (resolved and checked by
    the router, once, before the call): idempotency and client references are filtered
    by this account (Lot 6, `docs/lots/06-comptes/decisions.md`). A key or a reference
    taken by another account is treated as new, never as a replay nor as a conflict that
    would reveal it.

    `WriteLockTimeout` (`app.db.locking`) if another write holds the database beyond the
    driver's waiting time: nothing was done, the batch can be sent again as is.
    """
    batch_id = str(uuid4())
    hashes = [fingerprint(operation) for operation in request.operations]
    keys = [str(operation.operation_id) for operation in request.operations]

    with serialized_writes(engine) as db:
        # P12: the removal of `proxy_allowed` is decided once per deck, on the result of
        # the batch (a queue replaces one proxy with another in two operations: the deck
        # is only complete between the two).
        decks.begin_proxy_watch(db)
        journal = {
            entry.operation_id: entry
            for entry in db.scalars(
                select(SyncOperation).where(
                    SyncOperation.user_id == user_id,
                    SyncOperation.operation_id.in_(keys),
                )
            )
        }
        results = [
            _process(db, user_id, operation, journal.get(key), body_hash, batch_id)
            for operation, key, body_hash in zip(
                request.operations, keys, hashes, strict=True
            )
        ]
        decks.settle_proxy_watch(db)

    def count(outcome: SyncOutcome) -> int:
        return sum(1 for result in results if result.outcome is outcome)

    result = SyncResult(
        batch_id=UUID(batch_id),
        synced_at=utcnow(),
        applied=count(SyncOutcome.APPLIED),
        replayed=count(SyncOutcome.REPLAYED),
        rejected=count(SyncOutcome.REJECTED),
        results=results,
    )
    # After the `COMMIT` (exit from `serialized_writes`): the line only describes what
    # is actually journalled in the database.
    log_batch_summary(result, user_id)
    return result


_sync_logger = logging.getLogger(SYNC_LOGGER)


def batch_summary_fields(result: SyncResult, user_id: int) -> dict:
    """Fields of the `sync.batch` log line (Lot 12, A5).

    The refusals are those of the batch (`rejected`), not the remembered refusals a
    replay returns (`replayed` with a reason): those were counted in the batch that
    decided them. No refusal message, no client reference: the message repeats the text
    of a service, which can quote a deck name.
    """
    rejected = [r for r in result.results if r.outcome is SyncOutcome.REJECTED]
    by_code = Counter(r.error.code.value for r in rejected if r.error is not None)
    by_type = Counter(r.type.value for r in rejected)
    return {
        "user_id": user_id,
        "batch_id": str(result.batch_id),
        "size": len(result.results),
        "applied": result.applied,
        "replayed": result.replayed,
        "rejected": result.rejected,
        "rejected_by_code": dict(sorted(by_code.items())),
        "rejected_by_type": dict(sorted(by_type.items())),
    }


def log_batch_summary(result: SyncResult, user_id: int) -> None:
    level = logging.WARNING if result.rejected else logging.INFO
    _sync_logger.log(
        level, "sync.batch", extra={"fields": batch_summary_fields(result, user_id)}
    )
