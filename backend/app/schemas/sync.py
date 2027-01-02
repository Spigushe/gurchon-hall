"""Contract of the offline synchronisation queue: `POST /sync` (Lot 3).

The principle, set in §3 of CLAUDE.md: an entry made without network goes into a
queue on the browser side (IndexedDB), then is replayed to the API when the
connection returns. `/sync` is the only entry point of this replay.

## What a request carries

An **ordered batch** of operations, each being a write the client would have made
online on an existing route. Two fields are common to all:

* `operation_id`: the **idempotency key**, a UUID drawn by the client at entry time,
  never reused. It, and it alone, distinguishes "the user added the same product
  twice" from "the network dropped and the client replayed the same deposit". A key
  that comes back with a different body is not a replay but a collision, and is
  refused (`mismatched_replay`): an operation already queued is not modified without
  changing key.
* `recorded_at`: the instant of the entry on the client's clock, time zone required.
  It documents the journal; no business rule rests on it (a phone's clock is not an
  authority).

The rest is the payload of the matching route, **reused as is**: `data:
CardCopyCreate`, `data: DeckCreate`, `data: DeckUpdate`, `data: DeckCardCreate`,
`data: BundleDeposit` (and since, those of the later lots, `data: DeckCardReprint` in
Lot 18, `data: LoanCreate`, `LoanUpdate` and `LoanReturnCreate` in Lot 14b). This is
not an implementation detail: the client builds the same payload it would have sent
online, and therefore has only one shape to write, store and test.

## What a response returns

One result **per operation, in the same order** (`SyncResult.results`). Three
outcomes are possible (`SyncOutcome`): applied, replayed (the verdict came from the
journal, nothing was redone), or rejected with a readable reason. A refusal never
fails the batch: the following operations are processed.

"Conflict" is not a fourth outcome but a **reason** for refusal (`outcome =
"rejected"`, `error.code = "conflict"`). Two axes are better than one: the outcome
says whether the write took place, the code says why it did not, and the client sorts
its queue on the second without rewriting its logic at each added reason.

## Conflict policy: the queue prevails, the invariants rule

Decided in Lot 3, and deliberately simple: the data of an account only moves under
the action of that account (the application was single-user in Lot 3; since Lot 6,
each account has its own, which nobody else touches):

1. **No arbitration on the clock.** No comparison between `recorded_at` and the last
   modification date on the server side: a phone's clock drifts, resets in one go and
   travels with its owner. The order that counts is that of the queue.
2. **The last write of the queue wins.** The operations of a batch are applied in the
   order received, and upsert payloads carry the complete desired state: a replayed
   queue therefore overwrites the server state, without asking what it contained.
   This is the expected behaviour of an entry made "for real" at the club, which the
   network only delayed.
3. **An invariant refuses, and only it.** An operation is only rejected if the server
   would have refused it online: resource not found (`not_found`), business rule
   contradicted (`conflict`: not enough copies, proxy not allowed by the deck, deck
   archived or deleted), or invalid payload after merge (`invalid`). The rules remain
   those of the services: `/sync` neither relaxes nor hardens them.
4. **A refusal stops nothing.** The batch continues, and the client keeps control: a
   refusal comes back with its message, for it to correct the entry. Only chain
   consequence: a refused creation makes the operations that designated it
   unresolvable, refused in turn (`unresolved_client_ref`).

What is **not** done, and remains open: no optimistic guard ("only apply if the
resource is still in state X"). The day two devices wrote the same base, a condition
per operation would have to be added; the contract would take it without a break,
since it would be one more optional field.

## Designating a deck that does not yet exist

This is the structuring point of the lot. A deck created offline has no server `id`,
and cannot have one: its **discriminator is drawn by the server**
(`docs/lots/00-02-socle/decisions.md`), so its identity is only known afterwards. The
client therefore gives it a reference of its own, a `client_ref` (a UUID, like
`operation_id`, never reused), which `DeckCreateOperation` carries and the following
operations reuse through `DeckRef`.

The mapping `client_ref` → `deck_id` is **memorised in the journal**
(`app.models.sync.SyncOperation`), not only for the duration of a request: a later
batch can still designate the deck by its client reference, even if the client lost
the answer that gave it the `id`. Adding cards to the deck just created therefore
works as well in the same batch as a month later.

## What `/sync` is not

A read channel. Nothing comes back down here but verdicts: after a synchronisation,
the client refreshes what interests it through the existing `GET`s (it is online, by
construction). A downward delta ("what has changed since?") makes no sense as long as
the data of an account only moves under the action of that account.
"""

import json
from datetime import datetime
from enum import StrEnum
from hashlib import sha256
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import (
    SyncErrorCode,
    SyncOperationType,
    SyncResourceKind,
)
from app.schemas.account import CardLanguageWrite, LocaleWrite, ScanSharingWrite
from app.schemas.base import (
    MAX_DB_INT,
    AwareDateTime,
    ReadModel,
    RequiredText,
    WriteModel,
)
from app.schemas.collection import (
    INVENTORY_REF_DESCRIPTION,
    BundleDeposit,
    CardCopyCreate,
    CardSetId,
    DeckCardCreate,
    DeckCardReprint,
    DeckCreate,
    DeckUpdate,
    StockTransfer,
)
from app.schemas.errors import (
    CAUSES_DESCRIPTION,
    CODE_DESCRIPTION,
    PARAMS_DESCRIPTION,
    ErrorCause,
    ErrorParams,
)
from app.schemas.inventory import InventoryCreate, InventoryUpdate
from app.schemas.loan import (
    LoanCreate,
    LoanDraftWrite,
    LoanReturnCreate,
    LoanUpdate,
)
from app.schemas.play import (
    GameCreate,
    GameTableReplace,
    GameUpdate,
    PlayerCreate,
    PlayerUpdate,
    TournamentCreate,
    TournamentUpdate,
)
from app.schemas.reference import VenueCreate, VenueUpdate

# `ClientRef` and `DeckRef` were born here in Lot 3; they live in `app.schemas.refs`
# since Lot 7 and are still imported from here.
from app.schemas.refs import (
    ClientRef,
    DeckRef,
    GameRef,
    InventoryRef,
    LoanRef,
    PlayerRef,
    TournamentRef,
    VenueRef,
)
from app.schemas.scan import (
    ScanDeckValidation,
    ScanLoanValidation,
    ScanReturnValidation,
    ScanValidation,
)
from app.schemas.tutorial import TutorialKey, TutorialProgressWrite

MAX_SYNC_OPERATIONS = 200
"""Operations accepted in a batch.

A bound rather than a stream: a batch is processed in one pass, under a write lock
(see `app.routers.sync`), and an unlimited batch would hold that lock as long as the
client wanted. A longer queue is split on the client side, which is harmless since
each operation carries its own idempotency key and client references survive from one
batch to the next.
"""


class SyncOutcome(StrEnum):
    """Outcome of an operation, from the client's point of view.

    `REPLAYED` is not a stored state (the journal only knows "applied" and
    "rejected"): it is the way the server answered: it found the idempotency key
    again and returned the verdict of the time without redoing anything. That verdict
    may well have been a refusal: `error` says so.
    """

    APPLIED = "applied"
    REPLAYED = "replayed"
    REJECTED = "rejected"


class SyncOperationBase(WriteModel):
    """What every operation carries, whatever its intention."""

    operation_id: UUID = Field(
        description=(
            "Idempotency key drawn by the client (UUID), set at entry and "
            "never reused. Replaying the same identifier returns the original "
            "verdict without applying anything again."
        )
    )
    recorded_at: AwareDateTime = Field(
        description=(
            "Instant of the entry on the client's clock, time zone required, "
            "normalised to UTC. Journalled; no effect on business rules."
        )
    )


class StockUpsertOperation(SyncOperationBase):
    """Creates or replaces a collection entry (card × language × set).

    `data` carries the **complete desired state** of the entry: omitted fields take
    their default value (0 copies, no note), they do not keep what the server had.
    This is what makes the operation indifferent to replay order.

    The stock rules remain the server's: lowering `quantity_owned` below what the
    decks have already allocated is refused (`conflict`), and a set where the card
    was not printed is refused (`not_found`), like an unknown card or language.
    Permission for proxies is no longer a property of the collection entry (Lot 4):
    it travels with the deck (`deck.create`, `deck.update`).
    """

    type: Literal["stock.upsert"]
    data: CardCopyCreate


class StockDeleteOperation(SyncOperationBase):
    """Removes a collection entry.

    Refused (`conflict`) as long as a live deck uses it, like `DELETE
    /stock/{card_id}/{language_code}/{card_set_id}`. Since Lot 14, the entry is that
    of the `inventory` storage, "Non rangé" if omitted: an operation entered before
    the lot replays where it would have applied.
    """

    type: Literal["stock.delete"]
    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    inventory: InventoryRef | None = Field(
        default=None, description=INVENTORY_REF_DESCRIPTION
    )


class DeckCreateOperation(SyncOperationBase):
    """Creates a deck entered offline.

    `client_ref` is **mandatory**: without it, none of the following operations of
    the queue could designate the deck, since its identifier does not yet exist. The
    discriminator stays drawn by the server (`docs/lots/04-inventaire/decisions.md`):
    a client never provides it, offline no more than online. `data.proxy_allowed`
    sets the deck's proxy permission (forbidden if omitted).
    """

    type: Literal["deck.create"]
    client_ref: ClientRef = Field(
        description=(
            "Client-side reference of the deck, unique and never reused (UUID "
            "expected). The following operations use it to designate this "
            "deck, in this batch as in later ones."
        )
    )
    data: DeckCreate


class DeckUpdateOperation(SyncOperationBase):
    """Modifies a deck, including to archive or unarchive it.

    `data` follows the semantics of `PATCH /decks/{id}`: only the fields provided are
    applied, and `archived` puts into or takes out of the archive. Setting
    `proxy_allowed` to `false` is refused (`conflict`) as long as a line of the deck
    plays a proxy. `status` has been accepted and without effect since v2.3 (Lot 17,
    P11): the status is computed on read, and an operation that carries only that is
    applied without writing anything, even on an archived deck.
    """

    type: Literal["deck.update"]
    deck: DeckRef
    data: DeckUpdate


class DeckDeleteOperation(SyncOperationBase):
    """Soft-deletes an archived deck (see `DELETE /decks/{id}`)."""

    type: Literal["deck.delete"]
    deck: DeckRef


class DeckCardUpsertOperation(SyncOperationBase):
    """Places a card in a deck, or replaces its line.

    `data` carries the complete desired state of the line (`quantity`,
    `proxy_quantity`). The real copies the line consumes (`quantity -
    proxy_quantity`) must be available in the collection in that language and set,
    and a non-zero `proxy_quantity` requires a deck that allows proxies: otherwise
    `conflict`, as online. A line entirely played as proxy consumes nothing and
    requires no collection entry. A set where the card was not printed is refused
    (`not_found`).

    Lot 4b: `data.acquired_quantity` brings physical copies into the collection with
    the line (entry created or incremented, under the same savepoint as the line).
    This is not a state but a delta: on an existing line, it is bounded by what the
    replacement adds in real copies (`invalid` beyond), and it is the idempotency key
    that prevents counting it twice on replay, as for `bundle.deposit`.
    """

    type: Literal["deck_card.upsert"]
    deck: DeckRef
    data: DeckCardCreate


class DeckCardDeleteOperation(SyncOperationBase):
    """Removes a card from a deck."""

    type: Literal["deck_card.delete"]
    deck: DeckRef
    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId


class BundleDepositOperation(SyncOperationBase):
    """Adds the content of a product to the collection.

    The operation that alone justifies the journal: outside `/sync`, `POST
    /bundles/{id}/stock` adds the product on each call, so a replay doubles the
    stock. Through here, it is decided once and for all: a second sending of the same
    idempotency key is "replayed", without effect.
    """

    type: Literal["bundle.deposit"]
    bundle_id: int = Field(ge=1, le=MAX_DB_INT)
    data: BundleDeposit


# --------------------------------------------------------------------------
# Lot 7: players, venues, tournaments, games
# --------------------------------------------------------------------------
#
# Twelve types, named after the previous eight. Each creation carries a mandatory
# `client_ref`, and the following operations designate the resource by a reference of
# its kind (`PlayerRef`, `VenueRef`, `TournamentRef`, `GameRef`); the payloads in turn
# designate venue, tournament, players and decks by reference (`app.schemas.play`). The
# targeted scenario: a tournament, its venue, two opponents and three rounds entered at
# the club in one batch, with the deck created offline the day before.
#
# Written at step A2 of Lot 7, they are joined to `AnySyncOperation` at step B3, at the
# same time as their execution by `app.services.sync`: `/sync` must not accept a type it
# cannot apply.

_CREATION_REF = Field(
    description=(
        "Client-side reference of the resource, unique and never reused (UUID "
        "expected). The following operations use it to designate it, in this "
        "batch as in later ones."
    )
)


class PlayerCreateOperation(SyncOperationBase):
    """Creates an opponent entered offline.

    Upsert by name (P5): if the account already has an opponent with this name
    (compared by `fold_text`, like search), the operation is applied without writing
    anything and the client reference is linked to the existing opponent. Two entries
    of "Marc" on two devices do not leave stranded the games that designate the
    second. "Moi" is excluded from the upsert: a name that is its own is refused
    (`conflict`, name already taken by your "Moi" player), otherwise the reference of
    an opponent would designate "Moi".
    """

    type: Literal["player.create"]
    client_ref: ClientRef = _CREATION_REF
    data: PlayerCreate


class PlayerUpdateOperation(SyncOperationBase):
    """Renames a player, "Moi" included (see `PATCH /joueurs/{id}`)."""

    type: Literal["player.update"]
    player: PlayerRef
    data: PlayerUpdate


class PlayerDeleteOperation(SyncOperationBase):
    """Deletes an opponent; refused (`conflict`) for "Moi" or for a player present at a
    table.
    """

    type: Literal["player.delete"]
    player: PlayerRef


class VenueCreateOperation(SyncOperationBase):
    """Creates a venue entered offline; upsert by name, like `player.create`."""

    type: Literal["venue.create"]
    client_ref: ClientRef = _CREATION_REF
    data: VenueCreate


class VenueUpdateOperation(SyncOperationBase):
    """Modifies a venue (see `PATCH /lieux/{id}`)."""

    type: Literal["venue.update"]
    venue: VenueRef
    data: VenueUpdate


class VenueDeleteOperation(SyncOperationBase):
    """Deletes a venue; refused (`conflict`) if it is referenced."""

    type: Literal["venue.delete"]
    venue: VenueRef


class TournamentCreateOperation(SyncOperationBase):
    """Creates a tournament entered offline; its venue is designated by reference."""

    type: Literal["tournament.create"]
    client_ref: ClientRef = _CREATION_REF
    data: TournamentCreate


class TournamentUpdateOperation(SyncOperationBase):
    """Modifies a tournament (see `PATCH /tournois/{id}`).

    The checks bear on the merged state and on the games already recorded: switching
    to single-deck a tournament played with two decks, or changing the final rule
    after the final, is refused (`conflict`), as are a level or championship dates
    that make my line play a deck with a lent card (D12) and a change to a
    championship level of a tournament where my line played a deck that carries a
    proxy (D20).
    """

    type: Literal["tournament.update"]
    tournament: TournamentRef
    data: TournamentUpdate


class TournamentDeleteOperation(SyncOperationBase):
    """Deletes a tournament; refused (`conflict`) if it contains games."""

    type: Literal["tournament.delete"]
    tournament: TournamentRef


class GameCreateOperation(SyncOperationBase):
    """Creates a game entered offline, table included."""

    type: Literal["game.create"]
    client_ref: ClientRef = _CREATION_REF
    data: GameCreate


class GameUpdateOperation(SyncOperationBase):
    """Modifies a game, and if needed replaces its table.

    `data` follows `PATCH /parties/{id}` (omitted, nothing changes outside the
    table); `table`, if provided, is the body of `PUT /parties/{id}/participations`
    taken as is: the complete desired table (A3). Both apply together, under the same
    savepoint and after a single check of the final state: correcting my VPs and my
    GW is done in one operation.
    """

    type: Literal["game.update"]
    game: GameRef
    data: GameUpdate = Field(default_factory=GameUpdate)
    table: GameTableReplace | None = Field(
        default=None,
        description="Complete desired table; omitted, the table does not change.",
    )


class GameDeleteOperation(SyncOperationBase):
    """Deletes a game and its table (physical deletion, A9)."""

    type: Literal["game.delete"]
    game: GameRef


# --------------------------------------------------------------------------
# Lot 14: storages and transfer
# --------------------------------------------------------------------------
#
# Four types (A7). The collection operations from before the lot keep their shape, the
# storage being optional in them ("Non rangé" by default): a queue waiting on a phone at
# the time of going live replays as is, and its fingerprint does not change
# (`fingerprint` only reads the provided fields).
#
# Written and joined to `AnySyncOperation` at step A1, applied by `app.services.sync`
# since step B2.


class InventoryCreateOperation(SyncOperationBase):
    """Creates a storage entered offline.

    Upsert by name, like `player.create` and `venue.create` (P5 of Lot 7): if the
    account already has a storage with this name (case and accents ignored), the
    operation is applied without writing anything and the client reference is linked
    to the existing storage. A name that is that of "Non rangé" is refused
    (`conflict`) rather than linked: the reference of a binder must not designate the
    reserved storage.
    """

    type: Literal["inventory.create"]
    client_ref: ClientRef = _CREATION_REF
    data: InventoryCreate


class InventoryUpdateOperation(SyncOperationBase):
    """Modifies a storage (see `PATCH /inventaires/{id}`); on "Non rangé", only the
    notes.
    """

    type: Literal["inventory.update"]
    inventory: InventoryRef
    data: InventoryUpdate


class InventoryDeleteOperation(SyncOperationBase):
    """Deletes a storage and pours its content into "Non rangé" (P6), in a single
    operation, like `DELETE /inventaires/{id}`. Refused (`conflict`) for "Non rangé".
    """

    type: Literal["inventory.delete"]
    inventory: InventoryRef


class StockTransferOperation(SyncOperationBase):
    """Transfers copies from one storage to another (A5).

    A delta, like `bundle.deposit`: the idempotency key prevents counting it twice on
    replay. Refused (`conflict`) if the quantity exceeds what is available at the
    source, (`not_found`) if a storage has been deleted meanwhile by another device.
    """

    type: Literal["stock.transfer"]
    data: StockTransfer


# --------------------------------------------------------------------------
# Lot 18: changing the printing of a deck line
# --------------------------------------------------------------------------
#
# One type (A1, D4 of the lot): the change of printing applied as a block, for proxies
# as for real copies. Joined to `AnySyncOperation` from step A1, so that the contract
# and the typed client expose it; applied by `app.services.sync` since step B1
# (`decks.reprint_card`).


class DeckCardReprintOperation(SyncOperationBase):
    """Changes the printing (language × set) of part of a deck line.

    The original line is designated flat, as for `deck_card.delete` and as in the
    path of the online route (`reprintDeckCard`, `POST
    /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}/impression`); `data`
    carries the new printing and the shares that move to it (`DeckCardReprint`, the
    body of the route).

    All or nothing, under the operation's savepoint: the original line loses its
    shares, disappears if it drops to zero, and the line of the new printing receives
    them (created, or merged keeping owned and proxies apart). Refused without
    writing anything if the original line no longer exists (`not_found`) or no longer
    holds these shares (`conflict`), if the new printing does not exist (`not_found`)
    or does not have enough free copies for the real share (`conflict`), if it is the
    original printing (`invalid`), or if the deck is archived or deleted
    (`conflict`). A delta: the idempotency key prevents applying it twice.
    """

    type: Literal["deck_card.reprint"]
    deck: DeckRef
    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(
        max_length=8, description="Language of the original line."
    )
    card_set_id: CardSetId
    data: DeckCardReprint


# --------------------------------------------------------------------------
# Lot 14b: card loans
# --------------------------------------------------------------------------
#
# Four types (D7, A1 of the lot): a loan is entered, modified, returned and deleted
# offline. Joined to `AnySyncOperation` from step A1, so that the contract and the typed
# client expose them; applied by `app.services.sync` since step B1
# (`app.services.loans`).


class LoanCreateOperation(SyncOperationBase):
    """Creates a loan entered offline, lines included.

    The person is designated by identifier or by the client reference of a
    `player.create` placed earlier in the queue (D3). No upsert: two identical loans
    are two loans. Refused without writing anything if the person, a printing, a
    language or a source does not exist (`not_found`), if a source deck is deleted,
    if the free copies of the source storage or the real copies not on loan of the
    source deck line do not suffice, or if an already recorded game plays a source
    deck in a national championship, a Grand Prix or a continental championship
    during the loan (`conflict`, D12), and for "Moi" or a date before the loan
    (`invalid`). A borrowing that serves a deck (D19) is refused (`conflict`) if this
    deck is archived or deleted, or if its line of the same printing does not have
    enough proxies.
    """

    type: Literal["loan.create"]
    client_ref: ClientRef = _CREATION_REF
    data: LoanCreate


class LoanUpdateOperation(SyncOperationBase):
    """Modifies a loan (see `PATCH /prets/{id}`).

    `data` follows the semantics of the route: only the fields provided change, and
    `lines`, if provided, is the complete desired state of the lines, returns
    included, checked as at creation without counting what the loan drew before. A
    state and not a delta: without `base_lines`, the last write of the queue wins.
    Since v2.5.1 (D37), `base_lines` gives the state from which `lines` was computed:
    only the lines the client changed are rewritten, and the operation is `conflict`,
    without writing anything, if one of them has changed elsewhere since (a return
    entered on another device, for example). This is also how an already entered
    borrowing moves into a deck (D19), or leaves it without being returned; a storage
    on a borrowing line is `invalid`.
    """

    type: Literal["loan.update"]
    loan: LoanRef
    data: LoanUpdate


class LoanReturnOperation(SyncOperationBase):
    """Returns all or part of a loan (D6, see `POST /prets/{id}/retours`).

    A delta, like `stock.transfer`: the idempotency key prevents counting the same
    return twice. Refused if a designated line does not exist (`not_found`), if it no
    longer has that much running (`conflict`) or if the return precedes the loan
    (`invalid`). A borrowing line that serves a deck is designated by that deck: this
    is the "Return" of the deck line, which puts as many proxies back (D19).
    """

    type: Literal["loan.return"]
    loan: LoanRef
    data: LoanReturnCreate


class LoanDeleteOperation(SyncOperationBase):
    """Deletes a loan, ongoing or returned, its lines and its returns (D11).

    The copies of an outgoing loan that were still running become free again where
    they left from; those of a borrowing leave "My loans", and become proxies again
    in the deck they served (D19). Never refused for a rule: only `not_found` for a
    loan that no longer exists.
    """

    type: Literal["loan.delete"]
    loan: LoanRef


LOT14B_SYNC_OPERATIONS = (
    LoanCreateOperation,
    LoanUpdateOperation,
    LoanReturnOperation,
    LoanDeleteOperation,
)
"""The four types of Lot 14b, joined to `AnySyncOperation` from step A1."""


# --------------------------------------------------------------------------
# # Lot 19: tutorial progress
# --------------------------------------------------------------------------
#
# One type (D4, A3 of `docs/lots/19-aide-utilisateur/decisions.md`), joined to
# `AnySyncOperation` and applied by `app.services.sync` in the same step.


class TutorialRecordOperation(SyncOperationBase):
    """Records the outcome of a tutorial for the account of the session.

    Equivalent of `PUT /moi/tutoriels/{tutorial_key}` (`recordTutorialProgress`),
    body taken as is in `data`. A state, not a delta, and monotonic: the server keeps
    the most advanced outcome (`completed` prevails over `dismissed`), so the
    operation has no effect when it brings nothing, and two devices that synchronise
    in any order end up in the same state. Only refusal: `conflict` when the key is
    new and the account has reached its cap of tutorials.
    """

    type: Literal["tutorial.record"]
    tutorial_key: TutorialKey
    data: TutorialProgressWrite


class AccountSetLocaleOperation(SyncOperationBase):
    """Stores the interface language of the session's account.

    Offline equivalent of `PUT /moi/langue` (`setAccountLocale`), same body in
    `data`. A state, not a delta: the last operation received wins, and no clock
    is compared. Never rejected: an unknown language fails the whole batch (422).
    """

    type: Literal["account.set_locale"]
    data: LocaleWrite


class AccountSetCardLanguageOperation(SyncOperationBase):
    """Stores the default card language of the session's account.

    Offline equivalent of `PUT /moi/langue-cartes` (`setAccountCardLanguage`), same
    body in `data`. A state, not a delta, like `account.set_locale`. A code absent
    from `GET /langues` is rejected with `not_found`.
    """

    type: Literal["account.set_card_language"]
    data: CardLanguageWrite


# --------------------------------------------------------------------------
# Lot 22: card scan
# --------------------------------------------------------------------------


class ScanConfirmOperation(SyncOperationBase):
    """Validates or corrects a scan: one more copy in the collection.

    Equivalent of `POST /scans/{scan_id}/validation` (`confirmScan`), body taken as is
    in `data`; the storage may be designated by client reference. A delta, unlike
    `stock.upsert`: what makes it safe is that a scan is only handled once. `conflict`
    with the reason `scan_already_handled` if another device did it: nothing is added,
    and the device forgets the scan. A scan that expired or was never sent still adds
    its card. The journal keeps the kind `scan` only, never the card.
    """

    type: Literal["scan.confirm"]
    scan_id: UUID
    data: ScanValidation


class ScanDeleteOperation(SyncOperationBase):
    """Discards a scan. Equivalent of `DELETE /scans/{scan_id}` (`deleteScan`); never
    rejected."""

    type: Literal["scan.delete"]
    scan_id: UUID


class AccountSetScanSharingOperation(SyncOperationBase):
    """Stores whether the scanned photos of the account may join the study set.

    Offline equivalent of `PUT /moi/partage-scans` (`setAccountScanSharing`), same body
    in `data`. A state, not a delta. Applies to the `scan.confirm` that follow it in the
    queue. Never rejected.
    """

    type: Literal["account.set_scan_sharing"]
    data: ScanSharingWrite


# --------------------------------------------------------------------------
# Lot 23: card scan for decks and loans
# --------------------------------------------------------------------------
#
# Three answers next to `scan.confirm`, which keeps its shape: the queues of v2.9.0
# replay unchanged. Each one closes its scan and writes in one savepoint; a refusal
# leaves the scan waiting.


class ScanConfirmDeckOperation(SyncOperationBase):
    """Puts the card of a scan in a deck.

    Equivalent of `POST /scans/{scan_id}/validation/deck` (`confirmScanForDeck`). A
    delta where `deck_card.upsert` is a state: two devices that answer the scans of one
    deck do not overwrite each other, and a scan is only handled once (`conflict`,
    `scan_already_handled`). The journal keeps the kind `scan` only, neither the deck
    nor the card.
    """

    type: Literal["scan.confirm_deck"]
    scan_id: UUID
    data: ScanDeckValidation


class ScanConfirmLoanOperation(SyncOperationBase):
    """Lends or borrows the card of a scan.

    Equivalent of `POST /scans/{scan_id}/validation/pret` (`confirmScanForLoan`). The
    first one of a prepared loan creates the loan, whatever the device; the following
    ones join it. Later operations designate that loan by `client_ref`, the identifier
    of the prepared loan. Same journal as `scan.confirm_deck`.
    """

    type: Literal["scan.confirm_loan"]
    scan_id: UUID
    data: ScanLoanValidation


class ScanConfirmReturnOperation(SyncOperationBase):
    """Records the return of the card of a scan, one copy.

    Equivalent of `POST /scans/{scan_id}/validation/retour` (`confirmScanReturn`). Same
    journal as `scan.confirm_deck`.
    """

    type: Literal["scan.confirm_return"]
    scan_id: UUID
    data: ScanReturnValidation


class LoanDraftSaveOperation(SyncOperationBase):
    """Creates or rewrites a loan being prepared.

    Equivalent of `PUT /prets/preparations/{draft_id}` (`saveLoanDraft`). A state: the
    last one received wins. `conflict` if the loan already exists: it is then changed by
    `loan.update`.
    """

    type: Literal["loan_draft.save"]
    draft_id: UUID
    data: LoanDraftWrite


class LoanDraftDeleteOperation(SyncOperationBase):
    """Gives up a loan being prepared, with its waiting scans and their photos (D25).

    Equivalent of `DELETE /prets/preparations/{draft_id}` (`deleteLoanDraft`). Never
    rejected; without effect on the loan it became.
    """

    type: Literal["loan_draft.delete"]
    draft_id: UUID


LOT23_SYNC_OPERATIONS = (
    ScanConfirmDeckOperation,
    ScanConfirmLoanOperation,
    ScanConfirmReturnOperation,
    LoanDraftSaveOperation,
    LoanDraftDeleteOperation,
)
"""The five types of Lot 23, joined to `AnySyncOperation` from step A1."""


LOT14_SYNC_OPERATIONS = (
    InventoryCreateOperation,
    InventoryUpdateOperation,
    InventoryDeleteOperation,
    StockTransferOperation,
)
"""The four types of Lot 14, joined to `AnySyncOperation` from step A1."""


LOT7_SYNC_OPERATIONS = (
    PlayerCreateOperation,
    PlayerUpdateOperation,
    PlayerDeleteOperation,
    VenueCreateOperation,
    VenueUpdateOperation,
    VenueDeleteOperation,
    TournamentCreateOperation,
    TournamentUpdateOperation,
    TournamentDeleteOperation,
    GameCreateOperation,
    GameUpdateOperation,
    GameDeleteOperation,
)
"""The twelve types of Lot 7, joined to `AnySyncOperation` (step B3)."""


AnySyncOperation = Annotated[
    StockUpsertOperation
    | StockDeleteOperation
    | DeckCreateOperation
    | DeckUpdateOperation
    | DeckDeleteOperation
    | DeckCardUpsertOperation
    | DeckCardDeleteOperation
    | BundleDepositOperation
    | PlayerCreateOperation
    | PlayerUpdateOperation
    | PlayerDeleteOperation
    | VenueCreateOperation
    | VenueUpdateOperation
    | VenueDeleteOperation
    | TournamentCreateOperation
    | TournamentUpdateOperation
    | TournamentDeleteOperation
    | GameCreateOperation
    | GameUpdateOperation
    | GameDeleteOperation
    | InventoryCreateOperation
    | InventoryUpdateOperation
    | InventoryDeleteOperation
    | StockTransferOperation
    | DeckCardReprintOperation
    | LoanCreateOperation
    | LoanUpdateOperation
    | LoanReturnOperation
    | LoanDeleteOperation
    | TutorialRecordOperation
    | AccountSetLocaleOperation
    | AccountSetCardLanguageOperation
    | ScanConfirmOperation
    | ScanDeleteOperation
    | AccountSetScanSharingOperation
    | ScanConfirmDeckOperation
    | ScanConfirmLoanOperation
    | ScanConfirmReturnOperation
    | LoanDraftSaveOperation
    | LoanDraftDeleteOperation,
    Field(discriminator="type"),
]
"""Union discriminated by `type`.

The discriminator produces a `oneOf` with a mapping table in OpenAPI, hence a
discriminated union usable as is in TypeScript: testing `op.type === "deck.create"`
is enough to get `client_ref` and `data` correctly typed, without guard or cast.
"""


class SyncRequest(WriteModel):
    """A batch of operations to replay, in the order they were entered."""

    operations: list[AnySyncOperation] = Field(
        min_length=1,
        max_length=MAX_SYNC_OPERATIONS,
        description=(
            "Operations to apply in the given order. Order matters: a "
            "card is only added to a deck already created."
        ),
    )

    @model_validator(mode="after")
    def _keys_are_unique(self) -> SyncRequest:
        """Two operations of one batch share neither key nor reference.

        This is not a business rule but a consistency check: a batch that repeats an
        idempotency key or a client reference is malformed (the client has duplicated
        an entry of its queue), and processing it would amount to guessing which of
        the two it meant. Hence 422, before any write.
        """
        seen_ops: set[UUID] = set()
        seen_refs: set[str] = set()
        for index, operation in enumerate(self.operations):
            if operation.operation_id in seen_ops:
                raise ValueError(
                    f"operation {index}: idempotency key "
                    f"{operation.operation_id} appears twice in the batch."
                )
            seen_ops.add(operation.operation_id)
            client_ref = getattr(operation, "client_ref", None)
            if client_ref is not None:
                if client_ref in seen_refs:
                    raise ValueError(
                        f"operation {index}: client reference {client_ref!r} "
                        "is used by two creations of the same batch."
                    )
                seen_refs.add(client_ref)
        return self


class SyncOperationError(ReadModel):
    """Reason an operation was rejected.

    `code` is meant for the client's code (routing the operation to a "to fix" queue,
    for example), `message` for the user: it is the text of the service that refused,
    the very one the online route would have put in its 404 or 409.

    `reason`, `params` and `causes` (R24) are the `code`, `params` and `causes` of
    the online route's `ErrorResponse`: `code` was already taken here. All three are
    null for a refusal recorded before R24.
    """

    # Optional in the schema: a client may hold verdicts stored without them.
    model_config = ConfigDict(json_schema_serialization_defaults_required=False)

    code: SyncErrorCode
    message: str = Field(
        description=(
            "Text of the refusal, the same as the `detail` of the online route: "
            "several reasons are separated by a line break (`\\n`), one reason "
            "per line (v2.5.1, D25)."
        )
    )
    reason: str | None = Field(default=None, description=CODE_DESCRIPTION)
    params: ErrorParams | None = Field(default=None, description=PARAMS_DESCRIPTION)
    causes: list[ErrorCause] | None = Field(
        default=None, description=CAUSES_DESCRIPTION
    )


class SyncResourceRef(ReadModel):
    """Identity of the resource touched by an operation.

    Deliberately reduced to identifiers: the response does not return the objects.
    Adding a product touches hundreds of collection entries, and the client is online
    when it synchronises: it refreshes through the existing `GET`s. What it really
    needs here is the identifier assigned to what it created offline: a deck, and
    since Lot 7 a player, a venue, a tournament or a game, each in the column of its
    kind (A10).
    """

    kind: SyncResourceKind
    deck_id: int | None = None
    card_id: int | None = None
    language_code: str | None = None
    card_set_id: int | None = Field(
        default=None,
        description=(
            "Set of the touched entry (`stock.*`, `deck_card.*`). Null "
            "for a deck, a product deposit, or an operation "
            "journalled before Lot 4."
        ),
    )
    bundle_id: int | None = None
    player_id: int | None = Field(default=None, description="`player.*` (Lot 7).")
    venue_id: int | None = Field(default=None, description="`venue.*` (Lot 7).")
    tournament_id: int | None = Field(
        default=None, description="`tournament.*` (Lot 7)."
    )
    game_id: int | None = Field(default=None, description="`game.*` (Lot 7).")
    inventory_id: int | None = Field(
        default=None,
        description=(
            "Storage touched (Lot 14): the storage itself for "
            "`inventory.*`, that of the entry for `stock.*` and `bundle.deposit`, "
            "the destination for `stock.transfer`. Null for an operation "
            "journalled before Lot 14."
        ),
    )
    loan_id: int | None = Field(
        default=None,
        description=(
            "Loan touched by `loan.*` (Lot 14b), the one designated by the client "
            "reference of a `loan.create`. Null for every other operation."
        ),
    )


class SyncOperationResult(ReadModel):
    """Verdict given on an operation of the batch."""

    operation_id: UUID
    type: SyncOperationType
    outcome: SyncOutcome
    client_ref: str | None = Field(
        default=None,
        description=(
            "Client reference of the operation, returned as is. With "
            "the identifier of the kind of resource created (`resource.deck_id`, "
            "`player_id`, `venue_id`, `tournament_id`, `game_id`, "
            "`inventory_id` or `loan_id`), this is the "
            "mapping the client must record for its next "
            "requests."
        ),
    )
    resource: SyncResourceRef | None = Field(
        default=None,
        description="Resource touched; null if the operation was rejected.",
    )
    error: SyncOperationError | None = Field(
        default=None,
        description=(
            "Reason for the refusal; null if the operation succeeded. A "
            "`replayed` operation may carry one: it is then the memorised refusal."
        ),
    )
    processed_at: datetime = Field(
        description=(
            "Instant of the verdict (UTC). For a replayed operation, it is that "
            "of the original verdict, not of this replay."
        )
    )


class SyncResult(ReadModel):
    """Response of `POST /sync`: one verdict per operation, in the same order."""

    batch_id: UUID = Field(
        description=(
            "Identifier of this processing, drawn by the server. No business "
            "value: it serves to link a client trace to what was "
            "journalled on the server side."
        )
    )
    synced_at: datetime = Field(description="Instant the batch was processed (UTC).")
    applied: int = Field(description="Operations applied now.")
    replayed: int = Field(description="Operations already known, not applied again.")
    rejected: int = Field(description="Operations rejected, with the reason.")
    results: list[SyncOperationResult] = Field(
        default=[],
        description="One result per operation received, in the order of the request.",
    )


def fingerprint(operation: BaseModel) -> str:
    """Fingerprint of an operation body, as the journal memorises it.

    Serves a single check: an `operation_id` already seen must come back with the
    **same body**. Otherwise it is not a replay but a key collision, and returning
    the verdict of another request would be worse than refusing.

    The recipe is frozen here because it must stay stable over time: a fingerprint
    computed differently would make old operations look inconsistent:

    1. `model_dump(mode="json", exclude_unset=True)`: the JSON representation of the
       **provided** fields only. `exclude_unset` is essential: without it, "clear the
       notes" (explicit `notes: null`) and "do not touch the notes" would give the
       same fingerprint although they are two different requests;
    2. `json.dumps` with sorted keys, without spaces, without non-ASCII escaping;
    3. sha256 of the resulting UTF-8, in hexadecimal (64 characters).
    """
    payload = operation.model_dump(mode="json", exclude_unset=True)
    canonical = json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    return sha256(canonical.encode("utf-8")).hexdigest()
