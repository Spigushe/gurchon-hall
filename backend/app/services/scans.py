"""Scans waiting for validation (Lot 22): `/scans` and the `scan.*` operations.

A device reads the card, then sends the photo with its reading; the scan waits on the
server, visible from every device of the account, until a person validates, corrects or
discards it, and for `PENDING_DAYS` at most. Validating adds one copy to the collection.

**Once only.** `_close` turns an open scan into an emptied row with a conditional
`UPDATE`, before anything else is written: of two devices that answer, one adds the card
and the other gets `scan_already_handled`. A scan the server does not know (never sent,
or expired) is closed too, and its card is added all the same: the person holds the
card, the photo no longer matters.

**Targets (Lot 23, step A1).** A scan may wait for a deck or a loan. What writes them is
still a stub (`PENDING_B1`): receiving a target, and the three answers
`confirm_for_deck`, `confirm_for_loan` and `confirm_return`.

**Study set.** The draw is made here, on reception: one correction in two and one
validation in three join it, if the account shares its scans when it answers.

**Files.** The row is committed before the file is written, and the file is deleted
after the row is closed and committed: `sweep` removes any file without an open scan, so
a stop in between leaves nothing behind for more than an hour (`housekeeping`).
"""

import logging
import random
import time
from datetime import datetime, timedelta

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.models import (
    Card,
    CardCopy,
    CardSet,
    Language,
    Scan,
    ScanOutcome,
    StudyPhoto,
    UserAccount,
)
from app.models.base import utcnow
from app.schemas.collection import DeckCardRead
from app.schemas.loan import LoanRead
from app.schemas.scan import (
    ScanDeckValidation,
    ScanLoanValidation,
    ScanRead,
    ScanReturnValidation,
    ScanScope,
    ScanTargetRead,
    ScanValidation,
    ScanWrite,
)
from app.services import scan_storage, stock, study
from app.services.errors import ConflictError, NotFoundError, StorageFullError
from app.services.loan_drafts import PENDING_B1
from app.services.persistence import commit_or_conflict, integrity_as_conflict

logger = logging.getLogger("app.scans")

PENDING_DAYS = 7
MAX_PENDING_SCANS = 200
KEPT_CORRECTIONS = 1 / 2
KEPT_VALIDATIONS = 1 / 3
DEFAULT_LANGUAGE = "EN"

ORPHAN_GRACE_SECONDS = 3600
"""Age from which a study file without a row is an orphan: it is written just before its
row is committed."""


def _oldest_kept() -> datetime:
    return utcnow() - timedelta(days=PENDING_DAYS)


def _already_handled() -> ConflictError:
    return ConflictError(
        "This scan was already validated or discarded.", code="scan_already_handled"
    )


def _id_taken() -> ConflictError:
    return ConflictError(
        "This identifier already designates another scan.", code="scan_id_taken"
    )


def _not_found(scan_id: str) -> NotFoundError:
    return NotFoundError(
        f"Scan {scan_id} not found.", code="scan_not_found", scan_id=scan_id
    )


def _open_scans(user_id: int):
    return select(Scan).where(
        Scan.user_id == user_id,
        Scan.closed_at.is_(None),
        Scan.taken_at > _oldest_kept(),
    )


def _read_target(scan: Scan) -> ScanTargetRead | None:
    if scan.target is None:
        return None
    return ScanTargetRead(
        kind=scan.target,
        deck_id=scan.deck_id,
        loan_id=scan.loan_id,
        loan_draft_id=scan.loan_draft_id,
    )


def _read(scan: Scan, user: UserAccount) -> ScanRead:
    # Read back from the database, `taken_at` is naive: `ScanRead` makes it UTC.
    return ScanRead(
        id=scan.id,
        taken_at=scan.taken_at,
        expires_at=scan.taken_at + timedelta(days=PENDING_DAYS),
        card_ids=scan.card_ids,
        card_set_id=scan.card_set_id,
        set_sure=scan.set_sure,
        language_code=scan.language_code,
        kept_if_corrected=bool(user.scan_sharing) and scan.draw < KEPT_CORRECTIONS,
        sure=scan.sure,
        target=_read_target(scan),
    )


def list_scans(
    db: Session, user: UserAccount, scope: ScanScope = ScanScope.COLLECTION
) -> list[ScanRead]:
    """The scans waiting for validation, the oldest first."""
    waiting = _open_scans(user.id).order_by(Scan.taken_at, Scan.id)
    if scope is ScanScope.COLLECTION:
        waiting = waiting.where(Scan.target.is_(None))
    rows = db.scalars(waiting)
    return [_read(row, user) for row in rows]


def scan_image(db: Session, user_id: int, scan_id: str) -> bytes:
    row = db.scalar(_open_scans(user_id).where(Scan.id == scan_id))
    path = scan_storage.pending_path(user_id, scan_id)
    image = None if row is None else scan_storage.read(path)
    if image is None:
        raise _not_found(scan_id)
    return image


# --------------------------------------------------------------------------
# Reception
# --------------------------------------------------------------------------


def receive(
    db: Session, user: UserAccount, scan_id: str, payload: ScanWrite
) -> ScanRead:
    """Files a scan; sending it again changes nothing, but restores a missing file."""
    if payload.target is not None:
        raise NotImplementedError(PENDING_B1)
    image, sha256 = study.clean_photo(payload.photo)
    scan = db.get(Scan, (user.id, scan_id))
    if scan is None:
        scan = _create(db, user.id, scan_id, payload, sha256, len(image))
    elif scan.closed_at is not None:
        raise _already_handled()
    elif scan.sha256 != sha256:
        raise _id_taken()
    path = scan_storage.pending_path(user.id, scan_id)
    if not path.exists():
        scan_storage.write(path, image, utcnow())
    return _read(scan, user)


def _create(
    db: Session,
    user_id: int,
    scan_id: str,
    payload: ScanWrite,
    sha256: str,
    size: int,
) -> Scan:
    taken_at = min(payload.taken_at, utcnow())
    if taken_at <= _oldest_kept():
        raise ConflictError(
            f"This scan is more than {PENDING_DAYS} days old.",
            code="scan_expired",
            days_count=PENDING_DAYS,
        )
    waiting = select(func.count()).select_from(_open_scans(user_id).subquery())
    if db.scalar(waiting) >= MAX_PENDING_SCANS:
        raise StorageFullError(
            f"{MAX_PENDING_SCANS} scans are already waiting for validation.",
            code="scan_limit_reached",
            maximum=MAX_PENDING_SCANS,
        )
    study.check_room(db, size)
    # A reference the catalogue ignores must not hold the photo on the phone.
    known = set(db.scalars(select(Card.id).where(Card.id.in_(payload.card_ids))))
    scan = Scan(
        user_id=user_id,
        id=scan_id,
        taken_at=taken_at,
        draw=random.random(),
        card_ids=[card_id for card_id in payload.card_ids if card_id in known],
        card_set_id=_known(db, CardSet, payload.card_set_id),
        set_sure=payload.set_sure,
        sure=payload.sure,
        language_code=_known(db, Language, payload.language_code),
        sha256=sha256,
        bytes=size,
        **{name: getattr(payload, name) for name in study.SHOT_FIELDS},
    )
    db.add(scan)
    commit_or_conflict(db, _id_taken())
    return scan


def _known(db: Session, model: type, key: int | str | None) -> int | str | None:
    return key if key is not None and db.get(model, key) is not None else None


# --------------------------------------------------------------------------
# Answer
# --------------------------------------------------------------------------


def _close(db: Session, user_id: int, scan_id: str) -> bool:
    """Marks the scan handled, without committing; false if it already was.

    The `UPDATE` decides, not a read before it: it takes the write lock, and only one
    request finds the scan open.
    """
    closed = db.execute(
        update(Scan)
        .where(Scan.user_id == user_id, Scan.id == scan_id, Scan.closed_at.is_(None))
        .values(
            closed_at=utcnow(),
            draw=0,
            card_ids=[],
            card_set_id=None,
            set_sure=False,
            sure=False,
            language_code=None,
            target=None,
            deck_id=None,
            loan_id=None,
            loan_draft_id=None,
            sha256=None,
            bytes=0,
            **dict.fromkeys(study.SHOT_FIELDS),
        )
        .execution_options(synchronize_session=False)
    )
    if closed.rowcount:
        return True
    if db.scalar(select(Scan.id).where(Scan.user_id == user_id, Scan.id == scan_id)):
        return False
    now = utcnow()
    with integrity_as_conflict(db, _already_handled()):
        db.add(
            Scan(user_id=user_id, id=scan_id, taken_at=now, closed_at=now, draw=0)
        )
        db.flush()
    return True


def _outcome(scan: Scan, answer: ScanValidation) -> ScanOutcome:
    """Validated if the answer is what the screen proposed: an unread language is
    proposed as English."""
    proposed = (
        scan.card_ids[0] if scan.card_ids else None,
        scan.card_set_id,
        scan.language_code or DEFAULT_LANGUAGE,
    )
    given = (answer.card_id, answer.card_set_id, answer.language_code)
    return ScanOutcome.VALIDATED if proposed == given else ScanOutcome.CORRECTED


def _share(db: Session, scan: Scan, answer: ScanValidation) -> None:
    """Gives the photo to the study set if the draw and the account allow it."""
    outcome = _outcome(scan, answer)
    corrected = outcome is ScanOutcome.CORRECTED
    if scan.draw >= (KEPT_CORRECTIONS if corrected else KEPT_VALIDATIONS):
        return
    if db.get_one(UserAccount, scan.user_id).scan_sharing:
        study.give(db, scan, answer, outcome)


def confirm(
    db: Session, user_id: int, scan_id: str, inventory_id: int, answer: ScanValidation
) -> CardCopy:
    """Adds the card of a scan to the collection and closes the scan, in one
    transaction."""
    scan = db.scalar(
        _open_scans(user_id)
        .where(Scan.id == scan_id)
        .execution_options(populate_existing=True)
    )
    if scan is not None:
        db.expunge(scan)  # keeps what the device read, which `_close` erases
    if not _close(db, user_id, scan_id):
        db.rollback()
        raise _already_handled()
    copy = stock.add_copies(
        db,
        user_id,
        inventory_id,
        answer.card_id,
        answer.language_code,
        answer.card_set_id,
        quantity=1,
    )
    if scan is not None:
        _share(db, scan, answer)
    db.commit()
    return stock.get_copy(
        db,
        user_id,
        inventory_id,
        copy.card_id,
        copy.language_code,
        copy.card_set_id,
    )


def confirm_for_deck(
    db: Session, user_id: int, scan_id: str, answer: ScanDeckValidation
) -> DeckCardRead:
    """Puts the card of a scan in a deck (D8 to D11), in one transaction. In order:

    1. closes the scan (`_close`): 409, `scan_already_handled`;
    2. the deck of the account, neither archived nor deleted (D28): 404, 409;
    3. the printing and its language: 404;
    4. the line that gives up a copy: the real copy of `in_place_of` (404, or 409
       `deck_line_real_copies_insufficient`), the owned ones first, which goes back to
       "Non rangé"; otherwise a proxy (`scan_rules.replaced_proxy`), or the addition.
       With `in_place_of` the printing of the card itself, go to 7: the card is the
       copy already in the deck (D29);
    5. the copy: `new_copy` or no free copy adds one to the storage the deck draws from;
       otherwise it leaves the storage given, or the one of `scan_rules.deck_source`
       (409, `scan_source_ambiguous`), for the storage the deck draws from;
    6. the line of the scanned printing, one real copy more, then the rules of every
       deck write (`deck.updated_at`, proxies withdrawn from a completed deck);
    7. the study set, as `confirm` does.
    """
    raise NotImplementedError(PENDING_B1)


def confirm_for_loan(
    db: Session, user_id: int, scan_id: str, answer: ScanLoanValidation
) -> LoanRead:
    """Lends or borrows the card of a scan (D15 to D18), in one transaction. In order:

    1. closes the scan;
    2. the loan: `loan_id`, or a client reference, looked up in the journal, then in
       `loan.draft_id`, then among the prepared loans; 404 otherwise. A loan whose
       cards are all back is locked (D28): 409, `loan_returned_locked`;
    3. the printing and its language: 404;
    4. a lent card: the source given, or the one of `scan_rules.loan_source` (409,
       `scan_source_ambiguous`); without a free copy, one joins "Non rangé" first (D17);
    5. a borrowed card that serves a deck takes the place of a proxy of the same card,
       whose line takes the scanned printing, or is added if the deck allows proxies;
    6. the checks of `loans.update_loan` on the final state, then one copy more on the
       line of this printing and source. The first card of a prepared loan creates the
       loan, moves the other waiting scans to it and deletes the draft;
    7. the study set, as `confirm` does.
    """
    raise NotImplementedError(PENDING_B1)


def confirm_return(
    db: Session, user_id: int, scan_id: str, answer: ScanReturnValidation
) -> LoanRead:
    """Records the return of one copy (D19, D20): closes the scan, then
    `loans.return_loan` with its refusals, then the study set, as `confirm` does, in one
    transaction."""
    raise NotImplementedError(PENDING_B1)


def discard(db: Session, user_id: int, scan_id: str) -> None:
    """Closes a scan without adding anything; it never joins the study set. Discarding
    a scan already handled changes nothing."""
    _close(db, user_id, scan_id)
    db.commit()


# --------------------------------------------------------------------------
# Cleaning
# --------------------------------------------------------------------------


def sweep(db: Session, user_id: int | None = None) -> int:
    """Deletes the files of scans that are no longer open; returns their number. To
    call once the transaction is committed.

    The files are listed **before** the rows are read: a file is written after its row
    is committed, so an open scan is never taken for an orphan.
    """
    files = list(scan_storage.pending_files(user_id))
    if not files:
        return 0
    rows = select(Scan.user_id, Scan.id).where(Scan.closed_at.is_(None))
    if user_id is not None:
        rows = rows.where(Scan.user_id == user_id)
    waiting = {tuple(row) for row in db.execute(rows)}
    orphans = [path for owner, name, path in files if (owner, name) not in waiting]
    return _unlink(orphans)


def _sweep_study(db: Session) -> int:
    limit = time.time() - ORPHAN_GRACE_SECONDS
    # Time of the last change of the file entry, not the date the file carries.
    files = [
        (name, path)
        for name, path in scan_storage.study_files()
        if path.stat().st_ctime < limit
    ]
    known = set(db.scalars(select(StudyPhoto.id))) if files else set()
    return _unlink([path for name, path in files if name not in known])


def _unlink(paths: list) -> int:
    """A file that resists is logged, never an error for the person: the next round
    tries again."""
    deleted = 0
    for path in paths:
        try:
            path.unlink(missing_ok=True)
            deleted += 1
        except OSError:
            logger.warning("scan.file_not_deleted", exc_info=True)
    return deleted


def housekeeping(db: Session) -> None:
    """Deletes the expired scans, then the files nothing cites any more. Every hour
    (`app.main`)."""
    expired = db.execute(
        delete(Scan).where(Scan.closed_at.is_(None), Scan.taken_at <= _oldest_kept())
    )
    db.commit()
    files = sweep(db) + _sweep_study(db)
    if expired.rowcount or files:
        fields = {"expired": expired.rowcount, "files": files}
        logger.info("scan.housekeeping", extra={"fields": fields})
