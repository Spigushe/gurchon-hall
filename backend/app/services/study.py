"""Study set of the card scan (Lot 22).

Two ways in: the photo taken by a tester (`add_photo`), and a user's scan that
`app.services.scans` gives (`give`), filed without a link to the account unless the
person agreed for that photo. A tester only sees their photos; an administrator sees
them all. Somebody else's answers like a missing photo (404).

Nothing here touches the collection of an account.
"""

import hashlib
from collections.abc import Sequence
from uuid import uuid4

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Card,
    CardPrinting,
    Scan,
    ScanOutcome,
    StudyPhoto,
    StudyPhotoSource,
    UserAccount,
)
from app.models.base import utcnow
from app.models.enums import UserRole
from app.schemas.scan import (
    ScanValidation,
    StudyBenchLabelRead,
    StudyBenchRead,
    StudyBenchReading,
    StudyPersonRead,
    StudyPhotoCreate,
    StudyPhotoPage,
    StudyPhotoRead,
    StudyPhotoUpdate,
    StudyReadingRead,
)
from app.services import catalog, scan_storage
from app.services.errors import (
    ConflictError,
    InvalidRequestError,
    NotFoundError,
    StorageFullError,
)
from app.services.jpeg import InvalidJpegError, strip_jpeg_metadata
from app.services.persistence import commit_or_conflict
from app.services.study_benches import BENCHES, TARGET, BenchPhoto

OTHER_LANGUAGE = "XX"
SHOT_FIELDS = ("read_ms", "capture", "zoom", "straightened", "device", "browser")


# --------------------------------------------------------------------------
# Ways in
# --------------------------------------------------------------------------


def clean_photo(photo: bytes) -> tuple[bytes, str]:
    """The image without its metadata, and its fingerprint."""
    try:
        image = strip_jpeg_metadata(photo)
    except InvalidJpegError as error:
        raise InvalidRequestError(
            f"The photo is not a readable JPEG: {error}",
            code="photo_invalid",
            loc=("body", "photo"),
        ) from error
    return image, hashlib.sha256(image).hexdigest()


def check_room(db: Session, size: int) -> None:
    """507 if the photo does not fit in the room shared by scans and study set."""
    used = sum(
        db.scalar(select(func.coalesce(func.sum(model.bytes), 0)))
        for model in (Scan, StudyPhoto)
    )
    if used + size > scan_storage.max_total_bytes():
        raise StorageFullError(
            "No room left for photos.", code="photo_storage_full"
        )


def give(
    db: Session, scan: Scan, answer: ScanValidation, outcome: ScanOutcome
) -> None:
    """Copies a scan into the study set, **without committing**. A scan whose file is
    missing gives nothing.

    New identifier, date brought back to the day, no account unless the person agreed
    to be contacted: nothing else links the photo to the scan. If the transaction fails
    afterwards, the file is an orphan that `scans.sweep` deletes.
    """
    image = scan_storage.read(scan_storage.pending_path(scan.user_id, scan.id))
    if image is None:
        return
    today = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    contact = answer.contact and outcome is ScanOutcome.CORRECTED
    photo = StudyPhoto(
        id=str(uuid4()),
        source=StudyPhotoSource.USER_SUBMITTED,
        beta=True,
        user_id=scan.user_id if contact else None,
        card_id=answer.card_id,
        card_set_id=answer.card_set_id,
        language_code=answer.language_code,
        outcome=outcome,
        read_card_id=scan.card_ids[0] if scan.card_ids else None,
        read_card_set_id=scan.card_set_id,
        read_language_code=scan.language_code,
        sha256=scan.sha256,
        bytes=scan.bytes,
        created_at=today,
        updated_at=today,
        **{name: getattr(scan, name) for name in SHOT_FIELDS},
    )
    scan_storage.write(scan_storage.study_path(photo.id), image, today)
    db.add(photo)


def add_photo(
    db: Session, photo_id: str, user: UserAccount, payload: StudyPhotoCreate
) -> StudyPhotoRead:
    """Files a photo taken for the study, in the name of the person who sends it."""
    _check_label(db, payload.card_id, payload.card_set_id, payload.language_code)
    now = utcnow()
    row = StudyPhoto(
        id=photo_id,
        source=StudyPhotoSource.STUDY,
        beta=False,
        user_id=user.id,
        created_at=now,
        updated_at=now,
        **payload.model_dump(exclude={"photo"}),
    )
    return _read(store(db, row, payload.photo))


def store(db: Session, row: StudyPhoto, photo: bytes) -> StudyPhoto:
    """Writes the image then its row; returns the row already there if the same upload
    comes back."""
    image, row.sha256 = clean_photo(photo)
    row.bytes = len(image)
    taken = ConflictError(
        "This identifier already designates another photo.",
        code="study_photo_id_taken",
    )
    existing = db.get(StudyPhoto, row.id)
    if existing is not None:
        same = (existing.sha256, existing.user_id) == (row.sha256, row.user_id)
        if same and existing.source is row.source:
            return existing
        raise taken
    check_room(db, row.bytes)
    scan_storage.write(scan_storage.study_path(row.id), image, row.created_at)
    db.add(row)
    commit_or_conflict(db, taken)
    return row


def _check_label(
    db: Session, card_id: int, card_set_id: int | None, language_code: str | None
) -> None:
    """The label designates a card of the catalogue, printed in the set (404)."""
    if db.get(Card, card_id) is None:
        raise NotFoundError(
            f"Card {card_id} not found.", code="card_not_found", card_id=card_id
        )
    if card_set_id is not None:
        catalog.get_printing(db, card_id, card_set_id)
    if language_code is not None:
        catalog.get_language(db, language_code)


# --------------------------------------------------------------------------
# Reading and correcting
# --------------------------------------------------------------------------


def _visible(query: Select, user: UserAccount) -> Select:
    if user.role.level >= UserRole.ADMIN.level:
        return query
    return query.where(StudyPhoto.user_id == user.id)


def _not_found(photo_id: str) -> NotFoundError:
    return NotFoundError(
        f"Study photo {photo_id} not found.",
        code="study_photo_not_found",
        photo_id=photo_id,
    )


def _load(db: Session, photo_id: str, user: UserAccount) -> StudyPhoto:
    query = select(StudyPhoto).where(StudyPhoto.id == photo_id)
    row = db.scalar(_visible(query, user))
    if row is None:
        raise _not_found(photo_id)
    return row


def list_photos(
    db: Session,
    user: UserAccount,
    *,
    source: StudyPhotoSource | None,
    limit: int,
    offset: int,
) -> StudyPhotoPage:
    """The visible photos, the most recent first."""
    query = _visible(select(StudyPhoto), user)
    if source is not None:
        query = query.where(StudyPhoto.source == source)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(
        query.options(
            joinedload(StudyPhoto.card),
            joinedload(StudyPhoto.read_card),
            joinedload(StudyPhoto.user),
        )
        .order_by(StudyPhoto.created_at.desc(), StudyPhoto.id)
        .limit(limit)
        .offset(offset)
    )
    return StudyPhotoPage(items=[_read(row) for row in rows], total=total)


def relabel(
    db: Session, photo_id: str, user: UserAccount, payload: StudyPhotoUpdate
) -> StudyPhotoRead:
    row = _load(db, photo_id, user)
    changes = payload.model_dump(exclude_unset=True)
    label = ("card_id", "card_set_id", "language_code")
    _check_label(db, *(changes.get(name, getattr(row, name)) for name in label))
    for name, value in changes.items():
        setattr(row, name, value)
    db.commit()
    db.refresh(row)
    return _read(row)


def delete_photo(db: Session, photo_id: str, user: UserAccount) -> None:
    """The row first: a stop in between leaves a file nothing cites any more, never a
    label without an image."""
    db.delete(_load(db, photo_id, user))
    db.commit()
    scan_storage.study_path(photo_id).unlink(missing_ok=True)


def photo_image(db: Session, photo_id: str, user: UserAccount) -> bytes:
    _load(db, photo_id, user)
    image = scan_storage.read(scan_storage.study_path(photo_id))
    if image is None:
        raise _not_found(photo_id)
    return image


def _fields(row: StudyPhoto, names: Sequence[str]) -> dict:
    return {name: getattr(row, name) for name in names}


def _read(row: StudyPhoto) -> StudyPhotoRead:
    reading = None
    if row.source is StudyPhotoSource.USER_SUBMITTED:
        reading = StudyReadingRead(
            card_id=row.read_card_id,
            card_name=row.read_card.name if row.read_card else None,
            card_set_id=row.read_card_set_id,
            language_code=row.read_language_code,
        )
    same = (
        "id source beta created_at card_id card_set_id language_code conditions note "
        "outcome"
    ).split()
    return StudyPhotoRead(
        person=StudyPersonRead.model_validate(row.user) if row.user else None,
        card_name=row.card.name,
        reading=reading,
        **_fields(row, [*same, *SHOT_FIELDS]),
    )


# --------------------------------------------------------------------------
# Benches
# --------------------------------------------------------------------------


def _bench_rows(db: Session) -> dict[str, StudyPhoto]:
    """All the photos in order of reception, with what the benches read of them."""
    rows = db.scalars(
        select(StudyPhoto)
        .options(
            joinedload(StudyPhoto.card),
            joinedload(StudyPhoto.card_set),
            joinedload(StudyPhoto.read_card),
            joinedload(StudyPhoto.read_card_set),
        )
        .order_by(StudyPhoto.created_at, StudyPhoto.id)
    )
    return {row.id: row for row in rows}


def _bench_photos(db: Session, rows: Sequence[StudyPhoto]) -> list[BenchPhoto]:
    printings = dict(
        db.execute(
            select(CardPrinting.card_id, func.count())
            .where(CardPrinting.card_id.in_(select(StudyPhoto.card_id)))
            .group_by(CardPrinting.card_id)
        ).all()
    )
    return [
        BenchPhoto(
            id=row.id,
            source=row.source,
            language_code=row.language_code,
            card_set_id=row.card_set_id,
            company=row.card_set.company if row.card_set else None,
            printing_count=printings.get(row.card_id, 0),
            has_conditions=bool(row.conditions),
        )
        for row in rows
    ]


def list_benches(db: Session) -> list[StudyBenchRead]:
    photos = _bench_photos(db, list(_bench_rows(db).values()))
    benches = []
    for name, choose in BENCHES.items():
        chosen = choose(photos)
        users = [p for p in chosen if p.source is StudyPhotoSource.USER_SUBMITTED]
        benches.append(
            StudyBenchRead(
                name=name, target=TARGET, count=len(chosen), user_submitted=len(users)
            )
        )
    return benches


def bench_labels(db: Session, name: str) -> list[StudyBenchLabelRead]:
    choose = BENCHES.get(name)
    if choose is None:
        raise NotFoundError(
            f"Bench {name!r} not found.", code="study_bench_not_found", name=name
        )
    rows = _bench_rows(db)
    chosen = choose(_bench_photos(db, list(rows.values())))
    return [_bench_label(rows[photo.id]) for photo in chosen]


def _bench_language(code: str | None) -> str | None:
    """ "Other" is not a language the bench could guess."""
    return None if code in (None, OTHER_LANGUAGE) else code.lower()


def _bench_label(row: StudyPhoto) -> StudyBenchLabelRead:
    reading = None
    if row.source is StudyPhotoSource.USER_SUBMITTED:
        reading = StudyBenchReading(
            vekn_id=row.read_card.vekn_id if row.read_card else None,
            set_code=row.read_card_set.abbrev if row.read_card_set else None,
            language=_bench_language(row.read_language_code),
        )
    conditions = f"[{', '.join(row.conditions)}]" if row.conditions else ""
    return StudyBenchLabelRead(
        photo_id=row.id,
        vekn_id=row.card.vekn_id,
        set_code=row.card_set.abbrev if row.card_set else None,
        language=_bench_language(row.language_code),
        note=f"{conditions} {row.note}".strip(),
        reading=reading,
        **_fields(row, ["source", "beta", "outcome", *SHOT_FIELDS]),
    )
