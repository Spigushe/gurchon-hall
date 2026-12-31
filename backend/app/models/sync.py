"""Idempotency journal of the offline queue (`POST /sync`, Lot 3).

One row per operation **received and decided**, applied or refused. The journal
serves three things, and nothing else:

1. **Idempotency.** The key is `operation_id`, drawn by the client. An operation
   already journalled is not replayed: the server returns the memorised verdict. This
   is what makes `POST /bundles/{id}/stock`, which adds on each call, replayable
   without double counting once it goes through `/sync` (known limit no. 2 of
   `docs/lots/00-02-socle/decisions.md`).
2. **Resolution of identifiers created offline.** A deck created without network has
   no server `id` yet; the client designates it by a `client_ref` it drew itself. The
   applied row that created it keeps this `client_ref` *and* the `id` obtained: the
   mapping therefore outlives the batch, and an operation of a later batch can still
   designate the deck by its client reference, even if the client lost the answer.
3. **Detection of an inconsistent replay.** `request_hash` is the hash of the
   received body (see `app.schemas.sync.fingerprint`). The same `operation_id` with a
   different body is not a replay but a client-side bug: the server refuses rather
   than silently returning the result of another request.

The columns are enough to rebuild the original answer
(`app.schemas.sync.SyncOperationResult`) without recomputing anything: that is the
very definition of an idempotency journal, returning what was returned.

**Owner (Lot 6).** Each row carries the `user_id` of the account whose session sent
the batch. Idempotency and client references are **per account**: the key is
(`user_id`, `operation_id`), and a `client_ref` is only reserved within an account.
An `operation_id` already used by another account is therefore new for this one:
neither `replayed` (which would return someone else's verdict), nor
`mismatched_replay` (which would reveal that the key exists elsewhere).

**No foreign key**, deliberately, although the other tables are woven with them. A
journal is append-only: it describes what happened, not what exists. Linking it to
the resources it mentions would make it depend on their life cycle (one day, a purge
of decks), and would couple it to the business schema while the whole machinery must
be portable as is to barrins-project (CLAUDE.md §1). The columns `user_id`,
`deck_id`, `card_id`, `language_code`, `card_set_id`, `bundle_id` and, since Lot 7,
`player_id`, `venue_id`, `tournament_id`, `game_id`, since Lot 14 `inventory_id` and,
since Lot 14b, `loan_id` are therefore identifiers, not relationships, `user_id`
included, by the same principle.
"""

from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, utcnow
from app.models.enums import (
    SyncErrorCode,
    SyncOperationStatus,
    SyncOperationType,
    SyncResourceKind,
    enum_column,
)
from app.models.types import UtcDateTime

# A UUID in canonical representation ("8-4-4-4-12").
UUID_LENGTH = 36
# sha256 in hexadecimal.
HASH_LENGTH = 64
# Free reference drawn by the client; a UUID is expected, without obligation.
CLIENT_REF_LENGTH = 64
# Stable code of a refusal (`app.services.error_codes.CODE_MAX_LENGTH`).
ERROR_REASON_LENGTH = 64

# A client reference designates only one object of an account, but only among
# **applied** operations: a refused creation leaves its trace in the journal without
# blocking the reuse of the same reference by a second, corrected attempt (which carries
# another `operation_id`). It is also the condition that the `client_ref` → `deck_id`
# resolution must filter on.
_APPLIED_CLIENT_REF = text("client_ref IS NOT NULL AND status = 'applied'")


class SyncOperation(Base):
    """Verdict given on an operation of the offline queue."""

    __tablename__ = "sync_operation"
    __table_args__ = (
        # Idempotency key, per account (Lot 6).
        UniqueConstraint("user_id", "operation_id"),
        Index(
            "ux_sync_operation_client_ref",
            "user_id",
            "client_ref",
            unique=True,
            sqlite_where=_APPLIED_CLIENT_REF,
            postgresql_where=_APPLIED_CLIENT_REF,
        ),
        Index("ix_sync_operation_batch_id", "batch_id"),
        # A refusal always carries its reason, a success never does.
        CheckConstraint(
            "(status = 'rejected') = (error_code IS NOT NULL)",
            name="error_code_iff_rejected",
        ),
        # An applied operation necessarily touched something; a refusal may have touched
        # nothing (resource not found).
        CheckConstraint(
            "status <> 'applied' OR resource_kind IS NOT NULL",
            name="resource_kind_when_applied",
        ),
        # R24: the details of a refusal need a refusal, and a code to go with.
        CheckConstraint(
            "error_reason IS NULL OR status = 'rejected'",
            name="error_reason_only_when_rejected",
        ),
        CheckConstraint(
            "(error_params IS NULL AND error_causes IS NULL)"
            " OR error_reason IS NOT NULL",
            name="error_details_need_reason",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    # --- Identity of the operation -----------------------------------------
    user_id: Mapped[int] = mapped_column()
    """Account of the session that sent the batch. An identifier, not a relationship:
    the journal has no foreign key (see the module docstring).
    """
    operation_id: Mapped[str] = mapped_column(String(UUID_LENGTH))
    """Idempotency key, drawn by the client (UUID) and never reused. Unique **per
    account**, with `user_id` (Lot 6).
    """
    batch_id: Mapped[str] = mapped_column(String(UUID_LENGTH))
    """`/sync` request that decided the operation, set by the server.

    No business value: serves to reread as a block what a synchronisation did, when a
    replayed queue starts producing unexpected refusals.
    """
    operation_type: Mapped[SyncOperationType] = mapped_column(
        enum_column(SyncOperationType, "sync_operation_type")
    )
    request_hash: Mapped[str] = mapped_column(String(HASH_LENGTH))
    """Hash of the received body (see `app.schemas.sync.fingerprint`)."""

    # --- Verdict ------------------------------------------------------------
    status: Mapped[SyncOperationStatus] = mapped_column(
        enum_column(SyncOperationStatus, "sync_operation_status")
    )
    error_code: Mapped[SyncErrorCode | None] = mapped_column(
        enum_column(SyncErrorCode, "sync_error_code")
    )
    error_message: Mapped[str | None] = mapped_column(Text())
    """The message of the service, as the user must read it."""
    # R24: what a client translates (`app.services.errors`), stored so that a
    # replay returns it. NULL for a refusal recorded before R24, or without code.
    error_reason: Mapped[str | None] = mapped_column(String(ERROR_REASON_LENGTH))
    """Stable code of the refusal (`venue_name_taken`), finer than `error_code`."""
    error_params: Mapped[dict[str, Any] | None] = mapped_column(
        JSON(none_as_null=True)
    )
    """Values of its sentence, a flat object."""
    error_causes: Mapped[list[dict[str, Any]] | None] = mapped_column(
        JSON(none_as_null=True)
    )
    """The reasons of a refusal that has several: `code`, `params`, `message`."""

    # --- Resource touched --------------------------------------------------
    client_ref: Mapped[str | None] = mapped_column(String(CLIENT_REF_LENGTH))
    """Reference that **this** operation assigned to the object it created.

    Filled only by creation operations (`deck.create`, and in Lot 7 `player.create`,
    `venue.create`, `tournament.create`, `game.create`), never by those that merely
    *designate* an object by its reference (`DeckRef.client_ref`): otherwise the
    partial unique index above would refuse the second operation on the same deck.
    What is unique here is "the creation that gave its identity to this reference",
    not "the operations that mention it".
    """
    resource_kind: Mapped[SyncResourceKind | None] = mapped_column(
        enum_column(SyncResourceKind, "sync_resource_kind")
    )
    deck_id: Mapped[int | None] = mapped_column()
    card_id: Mapped[int | None] = mapped_column()
    language_code: Mapped[str | None] = mapped_column(String(8))
    card_set_id: Mapped[int | None] = mapped_column()
    """Set of the touched entry (Lot 4): a collection entry or a deck line is designated
    by card × language × set. Null for operations journalled before Lot 4 and for
    those that do not target a specific entry.
    """
    bundle_id: Mapped[int | None] = mapped_column()
    # Lot 7 (A10): one column per kind of resource that play creates, on the pattern of
    # `deck_id`, rather than a generic `resource_id`. Resolving a `client_ref` reads the
    # column of the expected kind: a deck reference never resolves to a tournament.
    player_id: Mapped[int | None] = mapped_column()
    venue_id: Mapped[int | None] = mapped_column()
    tournament_id: Mapped[int | None] = mapped_column()
    game_id: Mapped[int | None] = mapped_column()
    # Lot 14 (A7, R20): the storage touched, on the same pattern. Set by `inventory.*`
    # (the storage itself) and by the collection operations (`stock.*`,
    # `bundle.deposit`); for `stock.transfer`, it is the destination. Null for every
    # operation journalled before R20.
    inventory_id: Mapped[int | None] = mapped_column()
    # Lot 14b (A1, R22): the loan touched by `loan.*`, on the same pattern. It is the
    # column read by the resolution of a loan `client_ref`. Null for every other
    # operation and for every operation journalled before R22.
    loan_id: Mapped[int | None] = mapped_column()

    # --- Timestamps (UTC) --------------------------------------------------
    recorded_at: Mapped[datetime] = mapped_column(UtcDateTime())
    """Instant of the entry, on the client's clock.

    Kept as is: it is the only trace of *when* the user acted (at the club, without
    network), as opposed to `processed_at`, which says when the server learnt of it.
    A phone's clock is not an authority; nothing business-related must depend on it,
    the order of application coming from the queue and not from timestamps (see
    `app.schemas.sync`, "conflict policy").
    """
    processed_at: Mapped[datetime] = mapped_column(UtcDateTime(), default=utcnow)
    """Instant of the verdict, on the server's clock."""
