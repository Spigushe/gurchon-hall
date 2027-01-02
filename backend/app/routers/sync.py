"""Offline synchronisation queue: `POST /sync`.

The router validates the batch (Pydantic: a malformed batch is a 422 before any write)
and delegates to `app.services.sync`, which logs each operation and returns a verdict
per operation. The semantics are described in `app.schemas.sync` and
`docs/reference/sync.md`.

Apart from 200 and the validation 422, two codes come out of here, and they tell the
offline client the same thing: **nothing was applied**, the same batch is sent again
unchanged. 503 when the write lock was not obtained (`WRITE_LOCK_BUSY`); 401 when the
session is missing or has expired (Lot 6), checked once, before taking the lock, and
never during a batch. The client then sends the batch again after signing back in. The
403 for a foreign `Origin`, common to all writes, applied nothing either.
"""

from fastapi import APIRouter

from app.db.locking import WriteLockTimeout
from app.routers.common import (
    FORBIDDEN_ORIGIN,
    RETRY_AFTER_SECONDS,
    UNAUTHENTICATED,
    WRITE_LOCK_BUSY,
    CurrentUser,
    DbSession,
)
from app.schemas.sync import SyncRequest, SyncResult
from app.services import scans, sync
from app.services.errors import UnavailableError

router = APIRouter(tags=["sync"])

_MAY_CLOSE_SCANS = ("scan.", "loan_draft.delete", "loan.delete", "deck.delete")
"""Deleting a deck or a loan deletes its waiting scans (D25 of Lot 23)."""


@router.post(
    "/sync",
    response_model=SyncResult,
    responses={**UNAUTHENTICATED, **FORBIDDEN_ORIGIN, **WRITE_LOCK_BUSY},
    operation_id="syncOperations",
    summary="Replay a batch of writes made offline",
    description=(
        "Replays the client's queue: an ordered batch of operations, each carrying "
        "its idempotency key (`operation_id`). The batch never fails as a whole: each "
        "operation gets its verdict (`applied`, `replayed`, `rejected`) in the order "
        "of the request, and a refusal does not interrupt the following ones. "
        "Replaying a key already settled returns the remembered verdict without "
        "applying anything again; this is what makes a product deposit "
        "(`bundle.deposit`) safe to replay, where `POST /bundles/{bundle_id}/stock` "
        "adds up on each call. A deck, player, venue, tournament, game or storage "
        "created offline is designated by the client reference of its creation, the "
        "server alone assigning the identifier (and the discriminator for a deck). "
        "Idempotency keys and client references belong to the account of the session: "
        "those of another account do not exist. Neither 404 nor 409 comes out of this "
        "route: a refusal is a verdict in the body of the 200 response. A 401 "
        "(session missing or expired, checked before the batch) and a transient 503 "
        "(a concurrent write holds the database) say the same thing: nothing was "
        "applied, and the batch is sent again identically, after signing back in for "
        "the first."
    ),
)
def sync_operations(
    payload: SyncRequest, db: DbSession, user: CurrentUser
) -> SyncResult:
    # The injected session only serves to find the engine: the batch's exclusive
    # transaction is opened by the service on its own connection. The account is
    # resolved (and the session checked) before the write lock is taken, never during
    # the batch (Lot 6, `docs/lots/06-comptes/decisions.md`).
    try:
        result = sync.apply_batch(db.get_bind(), payload, user.id)
    except WriteLockTimeout as error:
        # A concurrent write that lasts too long is not a verdict on the batch: nothing
        # was applied, the client sends the same batch again, keys included.
        raise UnavailableError(
            "Another write is in progress: send the batch again unchanged.",
            code="write_in_progress",
            headers={"Retry-After": str(RETRY_AFTER_SECONDS)},
        ) from error
    types = (operation.type for operation in payload.operations)
    if any(type_.startswith(_MAY_CLOSE_SCANS) for type_ in types):
        # After the batch is committed: a photo is only deleted once its scan is closed.
        scans.sweep(db, user.id)
    return result
