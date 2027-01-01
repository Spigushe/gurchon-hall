"""Card scan (Lot 22): scans waiting for validation (`/scans`) and study set (`/etude`).

A photo travels in the JSON body, in base64: one format for the whole contract,
validated by Pydantic and typed on the client side.
"""

from datetime import datetime
from enum import StrEnum
from typing import Annotated

from pydantic import Base64Bytes, Field, StringConstraints

from app.models.enums import CaptureMode, ScanOutcome, StudyPhotoSource
from app.models.scan import DEVICE_MAX_LENGTH, STUDY_NOTE_MAX_LENGTH
from app.schemas.base import (
    MAX_DB_INT,
    UNSET,
    AwareDateTime,
    ReadModel,
    RequiredText,
    WriteModel,
)
from app.schemas.refs import InventoryRef

MAX_PHOTO_BASE64 = 8 * 1024 * 1024
"""Encoded photo: 8 MiB, that is 6 MiB of image. nginx refuses a body above 10 MB; the
application reduces its photos."""

MAX_PROPOSED_CARDS = 3

DbId = Annotated[int, Field(ge=1, le=MAX_DB_INT)]
LanguageCode = Annotated[RequiredText, StringConstraints(max_length=8, to_upper=True)]
DeviceText = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=DEVICE_MAX_LENGTH)
]
Note = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=STUDY_NOTE_MAX_LENGTH)
]


class Shot(WriteModel):
    """The image and the conditions in which it was taken."""

    photo: Annotated[Base64Bytes, Field(max_length=MAX_PHOTO_BASE64)] = Field(
        description=(
            "JPEG photo in base64. The server removes all its metadata, GPS position "
            "included, before saving it."
        )
    )
    capture: CaptureMode | None = None
    zoom: Annotated[float, Field(gt=0, le=20)] | None = None
    straightened: Annotated[float, Field(ge=-180, le=180)] | None = Field(
        default=None, description="Angle by which the photo was turned, in degrees."
    )
    device: DeviceText | None = Field(
        default=None, description="Model of the phone, if known."
    )
    browser: DeviceText | None = None


# --------------------------------------------------------------------------
# Scans waiting for validation
# --------------------------------------------------------------------------


class ScanWrite(Shot):
    """A scan and what the device read on it."""

    taken_at: AwareDateTime = Field(
        description="When the photo was taken; a future instant counts as now."
    )
    card_ids: list[DbId] = Field(
        default=[],
        max_length=MAX_PROPOSED_CARDS,
        description=(
            "Cards proposed, the most likely first; empty if nothing was recognised. "
            "As for the set and the language, a reference the catalogue does not know "
            "is dropped, not refused."
        ),
    )
    card_set_id: DbId | None = None
    set_sure: bool = Field(
        default=False, description="False if the set is only the most likely one."
    )
    language_code: LanguageCode | None = Field(
        default=None, description="Null if it was not recognised; shown as English."
    )
    read_ms: Annotated[int, Field(ge=0, le=MAX_DB_INT)] | None = Field(
        default=None, description="Duration of the reading on the device, in ms."
    )


class ScanRead(ReadModel):
    """A scan waiting for validation."""

    id: str
    taken_at: datetime
    expires_at: datetime = Field(
        description="When the scan is deleted if nobody handled it."
    )
    card_ids: list[int]
    card_set_id: int | None
    set_sure: bool
    language_code: str | None
    kept_if_corrected: bool = Field(
        description=(
            "True if the photo joins the study set in case of a correction: the only "
            "case where asking for `contact` makes sense."
        )
    )


class ScanValidation(WriteModel):
    """The card the person recognises on a scan: one copy joins their collection."""

    card_id: DbId
    card_set_id: DbId
    language_code: LanguageCode
    inventory: InventoryRef | None = Field(
        default=None, description='Storage that receives the copy; null: "Non rangé".'
    )
    contact: bool = Field(
        default=False,
        description=(
            "True if the person agrees to be contacted about this photo. Their "
            "account is linked to it only in that case, and only if the answer "
            "corrects the reading and the photo joins the study set."
        ),
    )


# --------------------------------------------------------------------------
# Study set
# --------------------------------------------------------------------------


class StudyCondition(StrEnum):
    """What makes a photo difficult (same codes as `card-scan`)."""

    ANGLE = "angle"
    GLARE = "glare"
    SLEEVE = "sleeve"
    LOW_LIGHT = "low-light"
    BLUR = "blur"
    SET_NOT_LISTED = "set-not-listed"


class StudyPhotoCreate(Shot):
    """A photo taken for the study, with its label."""

    card_id: DbId
    card_set_id: DbId | None = None
    language_code: LanguageCode | None = None
    conditions: list[StudyCondition] = Field(default=[], max_length=6)
    note: Note = ""


class StudyPhotoUpdate(WriteModel):
    """Correction of a label; the conditions of the shot do not change."""

    card_id: DbId = UNSET
    card_set_id: DbId | None = None
    language_code: LanguageCode | None = None
    conditions: list[StudyCondition] = Field(default=UNSET, max_length=6)
    note: Note = UNSET


class StudyReadingRead(ReadModel):
    """What the device had proposed."""

    card_id: int | None
    card_name: str | None
    card_set_id: int | None
    language_code: str | None


class StudyPersonRead(ReadModel):
    """Who took the photo, or agrees to be contacted."""

    username: str
    email: str


class StudyShotRead(ReadModel):
    read_ms: int | None
    capture: CaptureMode | None
    zoom: float | None
    straightened: float | None
    device: str | None
    browser: str | None


class StudyPhotoRead(StudyShotRead):
    id: str
    source: StudyPhotoSource
    beta: bool
    created_at: datetime = Field(
        description="Reception, in UTC; brought back to the day for a user's photo."
    )
    person: StudyPersonRead | None = Field(
        description=(
            "Author of a study photo, or person to contact for a user's photo; null "
            "otherwise."
        )
    )
    card_id: int
    card_name: str
    card_set_id: int | None
    language_code: str | None
    conditions: list[StudyCondition]
    note: str
    outcome: ScanOutcome | None
    reading: StudyReadingRead | None


class StudyPhotoPage(ReadModel):
    items: list[StudyPhotoRead]
    total: int


class StudyBenchRead(ReadModel):
    """A bench and its progress: numbers, never a photo."""

    name: str
    target: int
    count: int
    user_submitted: int = Field(description="Users' photos among them.")


class StudyBenchReading(ReadModel):
    vekn_id: int | None
    set_code: str | None
    language: str | None


class StudyBenchLabelRead(StudyShotRead):
    """A photo of a bench, described by codes that are stable outside the database."""

    photo_id: str
    vekn_id: int
    set_code: str | None
    language: str | None = Field(
        description='Lower-case code; null for an unknown or "other" language.'
    )
    note: str
    source: StudyPhotoSource
    beta: bool
    outcome: ScanOutcome | None
    reading: StudyBenchReading | None
