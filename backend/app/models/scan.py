"""Scans waiting for validation, and the study set of the card scan (Lot 22).

The images are files (`app.services.scan_storage`), outside the database, so that the
daily backups do not copy them.

`scan`: a card read by a device, until its owner validates, corrects or discards it, and
for 7 days at most.

* **Key (`user_id`, `id`)**, the identifier being drawn by the client (UUID): a repeated
  upload makes no duplicate, and an identifier of another account reveals nothing.
* **A handled scan keeps its row**, emptied, with `closed_at`: the same scan validated
  on a second device must not add the card twice. An expired scan leaves nothing.
* **`target`** (Lot 23): the deck or the loan whose list the scan waits in, null for
  the Collection. Like the rest of the reading, it is emptied once the scan is handled.
  Deleting a loan, prepared or not, deletes its waiting scans; a deck is only deleted
  logically, its service does it (D25).
* **`draw`** is the random draw, made on reception, that says whether the photo may
  join the study set. Never returned as is.

`study_photo`: a labelled photo of the study set.

* **`user_id`** depends on `source`. On a `study` photo, the person who took it (NULL
  if they have no account here). On a `user-submitted` photo, NULL unless the person
  agreed, for that photo, to be contacted.
* **`read_*`**: what the device had proposed, next to the answer kept (`card_id`,
  `card_set_id`, `language_code`).
* **`created_at`** is brought back to the day for a `user-submitted` photo: to the
  second, the time would point to the account through the journal.
"""

from datetime import datetime

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.account import UserAccount
from app.models.base import Base, TimestampMixin
from app.models.catalog import Card
from app.models.enums import (
    CaptureMode,
    ScanOutcome,
    ScanTargetKind,
    StudyPhotoSource,
    enum_column,
)
from app.models.reference import CardSet
from app.models.types import UtcDateTime

STUDY_NOTE_MAX_LENGTH = 200
DEVICE_MAX_LENGTH = 80


class Scan(Base, TimestampMixin):
    """A scan of an account, waiting for validation or already handled."""

    __tablename__ = "scan"
    __table_args__ = (
        CheckConstraint("(closed_at IS NULL) = (bytes > 0)", name="bytes_iff_open"),
        CheckConstraint("draw >= 0 AND draw < 1", name="draw_range"),
        CheckConstraint(
            "closed_at IS NULL OR target IS NULL", name="target_only_when_open"
        ),
        CheckConstraint(
            "(target IS NOT NULL AND target IN ('deck', 'checklist'))"
            " = (deck_id IS NOT NULL)",
            name="deck_iff_deck_target",
        ),
        CheckConstraint(
            "(target IS NOT NULL AND target NOT IN ('deck', 'checklist'))"
            " = (loan_id IS NOT NULL OR loan_draft_id IS NOT NULL)",
            name="loan_iff_loan_target",
        ),
        CheckConstraint(
            "loan_draft_id IS NULL OR (loan_id IS NULL AND target = 'loan')",
            name="draft_only_for_a_loan",
        ),
        ForeignKeyConstraint(["deck_id", "user_id"], ["deck.id", "deck.user_id"]),
        ForeignKeyConstraint(
            ["loan_id", "user_id"],
            ["loan.id", "loan.user_id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["user_id", "loan_draft_id"],
            ["loan_draft.user_id", "loan_draft.id"],
            ondelete="CASCADE",
        ),
        Index("ix_scan_deck_id", "deck_id"),
        Index("ix_scan_loan_id", "loan_id"),
        Index("ix_scan_user_id_loan_draft_id", "user_id", "loan_draft_id"),
        Index("ix_scan_taken_at", "taken_at"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("user_account.id"), primary_key=True
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    taken_at: Mapped[datetime] = mapped_column(UtcDateTime())
    closed_at: Mapped[datetime | None] = mapped_column(UtcDateTime())
    draw: Mapped[float] = mapped_column(Float())

    card_ids: Mapped[list[int]] = mapped_column(JSON, default=list)
    """Cards proposed, the most likely first; empty when nothing was recognised. Not
    foreign keys: a proposal that leaves the catalogue is simply not shown."""
    card_set_id: Mapped[int | None] = mapped_column(ForeignKey("card_set.id"))
    set_sure: Mapped[bool] = mapped_column(default=False)
    sure: Mapped[bool] = mapped_column(default=False)
    """Name, set and language all sure (Lot 23, D27), as the device judged them."""
    language_code: Mapped[str | None] = mapped_column(ForeignKey("language.code"))
    read_ms: Mapped[int | None] = mapped_column()

    target: Mapped[ScanTargetKind | None] = mapped_column(
        enum_column(ScanTargetKind, "scan_target")
    )
    deck_id: Mapped[int | None] = mapped_column()
    loan_id: Mapped[int | None] = mapped_column()
    loan_draft_id: Mapped[str | None] = mapped_column(String(36))

    capture: Mapped[CaptureMode | None] = mapped_column(
        enum_column(CaptureMode, "capture_mode")
    )
    zoom: Mapped[float | None] = mapped_column(Float())
    straightened: Mapped[float | None] = mapped_column(Float())
    device: Mapped[str | None] = mapped_column(String(DEVICE_MAX_LENGTH))
    browser: Mapped[str | None] = mapped_column(String(DEVICE_MAX_LENGTH))

    sha256: Mapped[str | None] = mapped_column(String(64))
    bytes: Mapped[int] = mapped_column(default=0)


class StudyPhoto(Base, TimestampMixin):
    """A photo of the study set and its label."""

    __tablename__ = "study_photo"
    __table_args__ = (
        CheckConstraint("bytes > 0", name="bytes_positive"),
        CheckConstraint(
            "(source = 'user-submitted') = (outcome IS NOT NULL)",
            name="outcome_iff_user_submitted",
        ),
        Index("ix_study_photo_user_id", "user_id"),
        Index("ix_study_photo_created_at", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    source: Mapped[StudyPhotoSource] = mapped_column(
        enum_column(StudyPhotoSource, "study_photo_source")
    )
    beta: Mapped[bool] = mapped_column()
    """The photo dates from the beta of the scan."""
    user_id: Mapped[int | None] = mapped_column(ForeignKey("user_account.id"))

    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"))
    card_set_id: Mapped[int | None] = mapped_column(ForeignKey("card_set.id"))
    language_code: Mapped[str | None] = mapped_column(ForeignKey("language.code"))
    conditions: Mapped[list[str]] = mapped_column(JSON, default=list)
    note: Mapped[str] = mapped_column(String(STUDY_NOTE_MAX_LENGTH), default="")

    outcome: Mapped[ScanOutcome | None] = mapped_column(
        enum_column(ScanOutcome, "scan_outcome")
    )
    read_card_id: Mapped[int | None] = mapped_column(ForeignKey("card.id"))
    read_card_set_id: Mapped[int | None] = mapped_column(ForeignKey("card_set.id"))
    read_language_code: Mapped[str | None] = mapped_column(ForeignKey("language.code"))
    read_ms: Mapped[int | None] = mapped_column()

    capture: Mapped[CaptureMode | None] = mapped_column(
        enum_column(CaptureMode, "capture_mode")
    )
    zoom: Mapped[float | None] = mapped_column(Float())
    straightened: Mapped[float | None] = mapped_column(Float())
    device: Mapped[str | None] = mapped_column(String(DEVICE_MAX_LENGTH))
    browser: Mapped[str | None] = mapped_column(String(DEVICE_MAX_LENGTH))

    sha256: Mapped[str] = mapped_column(String(64))
    bytes: Mapped[int] = mapped_column()

    user: Mapped[UserAccount | None] = relationship()
    card: Mapped[Card] = relationship(foreign_keys=[card_id])
    card_set: Mapped[CardSet | None] = relationship(foreign_keys=[card_set_id])
    read_card: Mapped[Card | None] = relationship(foreign_keys=[read_card_id])
    read_card_set: Mapped[CardSet | None] = relationship(
        foreign_keys=[read_card_set_id]
    )
