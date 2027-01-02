"""Card scan (Lot 22): scans waiting for validation (`/scans`) and study set (`/etude`).

A photo travels in the JSON body, in base64: one format for the whole contract,
validated by Pydantic and typed on the client side.
"""

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Self

from pydantic import Base64Bytes, Field, StringConstraints, model_validator

from app.models.enums import (
    CaptureMode,
    ScanOutcome,
    ScanTargetKind,
    StudyPhotoSource,
)
from app.models.scan import DEVICE_MAX_LENGTH, STUDY_NOTE_MAX_LENGTH
from app.schemas.base import (
    MAX_DB_INT,
    UNSET,
    AwareDateTime,
    ReadModel,
    RequiredText,
    WriteModel,
)
from app.schemas.refs import DeckRef, InventoryRef, LoanRef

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


class ScanScope(StrEnum):
    """Which waiting scans `GET /scans` returns."""

    COLLECTION = "collection"
    ALL = "all"


class ScanTarget(WriteModel):
    """The deck or the loan whose cards are scanned (Lot 23, D1).

    A client reference is accepted here, unlike on the other online routes: the photo
    travels outside the queue, for a deck or a loan the device may have just created.
    """

    kind: ScanTargetKind = Field(
        description=(
            "`deck`: cards to put in a deck. `checklist`: cards checked against a "
            "deck, most of them already in it. `loan`: cards lent or borrowed, for a "
            "loan that runs or is being prepared. `return`: cards that come back."
        )
    )
    deck: DeckRef | None = None
    loan: LoanRef | None = Field(
        default=None,
        description=(
            "The loan; a loan being prepared is designated by its identifier, as "
            "`client_ref`."
        ),
    )

    @model_validator(mode="after")
    def _the_one_its_kind_calls_for(self) -> Self:
        for_deck = self.kind in (ScanTargetKind.DECK, ScanTargetKind.CHECKLIST)
        if (self.deck is not None) != for_deck or (self.loan is not None) == for_deck:
            raise ValueError(
                "a `deck` or `checklist` target takes `deck`, the others take `loan`."
            )
        return self


class ScanTargetRead(ReadModel):
    """Exactly one identifier: the prepared loan turns into the loan it became."""

    kind: ScanTargetKind
    deck_id: int | None = None
    loan_id: int | None = None
    loan_draft_id: str | None = None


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
    sure: bool = Field(
        default=False,
        description=(
            "True if the name, the set and the language are all sure (Lot 23, D27): "
            "the scans of a deck or a loan that may be answered together."
        ),
    )
    target: ScanTarget | None = Field(
        default=None, description="Null: the Collection, as before Lot 23."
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
    sure: bool = False
    target: ScanTargetRead | None = Field(
        default=None, description="Null: the Collection."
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


class _CardInHand(WriteModel):
    """The printing the person has in hand, one copy."""

    card_id: DbId
    card_set_id: DbId
    language_code: LanguageCode


_CONTACT = Field(default=False, description="As in `ScanValidation`.")


class ReplacedPrinting(WriteModel):
    """A printing of the same card, in the deck."""

    card_set_id: DbId
    language_code: LanguageCode


class ScanDeckValidation(_CardInHand):
    """One card of a scan for a deck (Lot 23, D8 to D11). A delta.

    The card replaces a proxy of the same card, even of another printing, or is added
    if none is left. Its copy comes from the collection: the storage given, or the one
    the rule finds. Without a free copy, or with `new_copy`, one copy joins the
    collection. `in_place_of` is for a card checked against the deck (D29).
    """

    deck: DeckRef
    new_copy: bool = Field(
        default=False,
        description='True for "new cards": the copy joins the collection in any case.',
    )
    inventory: InventoryRef | None = Field(
        default=None,
        description=(
            'Storage that gives the copy. Null: "Non rangé" if it has one, otherwise '
            "the only storage that has one (409 if there are several). Never with "
            "`new_copy` (422)."
        ),
    )
    in_place_of: ReplacedPrinting | None = Field(
        default=None,
        description=(
            "Real copy of the deck that the card takes the place of, instead of a "
            'proxy: the replaced copy goes back to "Non rangé". With the printing of '
            "the card itself, the card is the copy already in the deck: the scan is "
            "closed, the deck and the collection do not change, and `new_copy` and "
            "`inventory` are ignored. 404 if the deck has no such line, 409 if the "
            "line only has proxies."
        ),
    )
    contact: bool = _CONTACT

    @model_validator(mode="after")
    def _a_new_copy_has_no_source(self) -> Self:
        if self.new_copy and self.inventory is not None:
            raise ValueError("`new_copy` and `inventory` exclude each other.")
        return self


class ScanLoanValidation(_CardInHand):
    """One card of a scan for a loan, running or being prepared (Lot 23, D15 to D18).

    A delta: one copy more on the line of the same printing and source, created if
    missing. The first card of a prepared loan creates the loan.
    """

    loan: LoanRef
    inventory: InventoryRef | None = Field(
        default=None,
        description=(
            "Lent card: the storage it leaves from. Null along with `deck`: the only "
            "source that has a free copy (409 if there are several); without any, one "
            'copy joins "Non rangé" and is lent from there. Forbidden on a borrowing.'
        ),
    )
    deck: DeckRef | None = Field(
        default=None,
        description=(
            "Lent card: the deck it leaves from. Borrowed card: the deck it serves, in "
            "place of a proxy of the same card."
        ),
    )
    contact: bool = _CONTACT

    @model_validator(mode="after")
    def _one_source(self) -> Self:
        if self.inventory is not None and self.deck is not None:
            raise ValueError("`inventory` and `deck` exclude each other.")
        return self


class ScanReturnValidation(WriteModel):
    """One card of a scan that comes back: the line of the loan it settles (D19, D20).

    Printing and source are those **of the line**. When they differ from what was read
    on the card, the answer is a correction, as in `ScanValidation`.
    """

    loan: LoanRef
    card_id: DbId
    card_set_id: DbId
    language_code: LanguageCode
    inventory: InventoryRef | None = Field(
        default=None, description="Source of the line, as in `LoanReturnLine`."
    )
    deck: DeckRef | None = Field(
        default=None, description="Source or served deck, as in `LoanReturnLine`."
    )
    returned_on: date = Field(description="Day of the return.")
    contact: bool = _CONTACT

    @model_validator(mode="after")
    def _one_source(self) -> Self:
        if self.inventory is not None and self.deck is not None:
            raise ValueError("`inventory` and `deck` exclude each other.")
        return self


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
