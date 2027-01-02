"""Card scan (Lot 22): scans waiting for validation (`/scans`), study set (`/etude`).

Every route requires a session: there is no scan without an account. `/scans` belongs to
the account of the session; `/etude` requires the `tester` role, and the labels of a
bench the `admin` role.
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query, Response

from app.models.enums import StudyPhotoSource, UserRole
from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    FORBIDDEN_ROLE_OR_ORIGIN,
    INSUFFICIENT_STORAGE,
    NOT_FOUND,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    no_content,
    require_role,
)
from app.schemas.collection import CardCopyRead, DeckCardRead
from app.schemas.loan import LoanRead
from app.schemas.scan import (
    ScanDeckValidation,
    ScanLoanValidation,
    ScanRead,
    ScanReturnValidation,
    ScanScope,
    ScanValidation,
    ScanWrite,
    StudyBenchLabelRead,
    StudyBenchRead,
    StudyPhotoCreate,
    StudyPhotoPage,
    StudyPhotoRead,
    StudyPhotoUpdate,
)
from app.services import inventories, scans, study

router = APIRouter(prefix="/scans", tags=["scans"], responses=UNAUTHENTICATED)
study_router = APIRouter(
    prefix="/etude",
    tags=["étude"],
    responses={**UNAUTHENTICATED, **FORBIDDEN_ROLE_OR_ORIGIN},
    dependencies=[Depends(require_role(UserRole.TESTER))],
)

ScanId = Annotated[UUID, Path(description="Identifier chosen by the client (UUID).")]
PhotoId = ScanId
JPEG = {200: {"content": {"image/jpeg": {}}, "description": "JPEG image."}}


def _jpeg(image: bytes) -> Response:
    return Response(
        image,
        media_type="image/jpeg",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


# --------------------------------------------------------------------------
# Scans waiting for validation
# --------------------------------------------------------------------------


@router.get(
    "",
    response_model=list[ScanRead],
    operation_id="listScans",
    summary="Scans waiting for validation",
    description=(
        "The scans of the account that nobody has validated or discarded, whatever "
        "the device that sent them, the oldest first. A scan is deleted 7 days after "
        "the photo was taken. Without `scope=all`, only the scans of the Collection "
        "come back: a device that does not know the targets would add the cards of a "
        "deck or a loan to the Collection."
    ),
)
def list_scans(
    db: DbSession, user: CurrentUser, scope: ScanScope = ScanScope.COLLECTION
):
    return scans.list_scans(db, user, scope)


@router.put(
    "/{scan_id}",
    response_model=ScanRead,
    operation_id="sendScan",
    summary="Send a scan",
    description=(
        "Files a photo and what the device read on it. Sending the same scan again "
        "changes nothing. 409 if the scan was already handled, if it is more than 7 "
        "days old or if the identifier designates another photo: sending it again is "
        "pointless. 507 if 200 scans are waiting or if the server has no room left: "
        "the device keeps the photo and sends it later. `target` names the deck or "
        "the loan the card is for, also by client reference; 404 or 409 if it does "
        "not exist or was deleted, its scans being deleted with it. An archived deck "
        "or a returned loan still receives the scans taken before."
    ),
    responses={
        **NOT_FOUND,
        **CONFLICT,
        **FORBIDDEN_ORIGIN,
        **INSUFFICIENT_STORAGE,
    },
)
def send_scan(scan_id: ScanId, payload: ScanWrite, db: DbSession, user: CurrentUser):
    return scans.receive(db, user, str(scan_id), payload)


@router.get(
    "/{scan_id}/image",
    response_class=Response,
    operation_id="readScanImage",
    summary="The photo of a scan, as JPEG",
    responses={**JPEG, **NOT_FOUND},
)
def read_scan_image(scan_id: ScanId, db: DbSession, user: CurrentUser):
    return _jpeg(scans.scan_image(db, user.id, str(scan_id)))


@router.post(
    "/{scan_id}/validation",
    response_model=CardCopyRead,
    operation_id="confirmScan",
    summary="Validate or correct a scan",
    description=(
        "Adds one copy of the card to the collection, closes the scan and deletes its "
        "photo; returns the collection entry. The server compares the answer with the "
        "reading and, if the account shares its scans and the draw says so, gives the "
        "photo to the study set, without a link to the account unless `contact`. A "
        "scan that expired or was never sent still adds its card. 409 if it was "
        "already handled, from another device for example: nothing is added twice. "
        "Offline equivalent: `scan.confirm`."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def confirm_scan(
    scan_id: ScanId, payload: ScanValidation, db: DbSession, user: CurrentUser
):
    inventory_id = inventories.resolve_ref(db, user.id, payload.inventory)
    copy = scans.confirm(db, user.id, str(scan_id), inventory_id, payload)
    scans.sweep(db, user.id)
    return copy


@router.post(
    "/{scan_id}/validation/deck",
    response_model=DeckCardRead,
    operation_id="confirmScanForDeck",
    summary="Put the card of a scan in a deck",
    description=(
        "Replaces a proxy of the same card, even of another printing, or adds the "
        "card if none is left; returns the line of the scanned printing. With "
        "`in_place_of`, replaces a real copy, or closes the scan without any change "
        "if the card is the copy already in the deck. The copy "
        "comes from the collection, or joins it if none is free. 409 if the deck is "
        "archived or deleted, or if several storages have a free copy and none is "
        "given. One copy per scan, a delta: 409 if the scan was already handled. A "
        "refusal leaves it waiting. Offline equivalent: `scan.confirm_deck`."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def confirm_scan_for_deck(
    scan_id: ScanId, payload: ScanDeckValidation, db: DbSession, user: CurrentUser
):
    line = scans.confirm_for_deck(db, user.id, str(scan_id), payload)
    scans.sweep(db, user.id)
    return line


@router.post(
    "/{scan_id}/validation/pret",
    response_model=LoanRead,
    operation_id="confirmScanForLoan",
    summary="Lend or borrow the card of a scan",
    description=(
        "Adds the card to a running loan, or creates the loan being prepared with its "
        "first card. 409 if all the cards of the loan are back, if several sources "
        "have a free copy and none is given, or for a refusal of `updateLoan` "
        "(championship, deck served). One copy per scan, a delta: 409 if the scan was "
        "already handled. A refusal leaves it waiting. Offline equivalent: "
        "`scan.confirm_loan`."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def confirm_scan_for_loan(
    scan_id: ScanId, payload: ScanLoanValidation, db: DbSession, user: CurrentUser
):
    loan = scans.confirm_for_loan(db, user.id, str(scan_id), payload)
    scans.sweep(db, user.id)
    return loan


@router.post(
    "/{scan_id}/validation/retour",
    response_model=LoanRead,
    operation_id="confirmScanReturn",
    summary="Record the return of the card of a scan",
    description=(
        "Returns one copy of a line of the loan, designated as in `returnLoan`, with "
        "the same refusals. One copy per scan, a delta: 409 if the scan was already "
        "handled. A refusal leaves it waiting. Offline equivalent: "
        "`scan.confirm_return`."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def confirm_scan_return(
    scan_id: ScanId, payload: ScanReturnValidation, db: DbSession, user: CurrentUser
):
    loan = scans.confirm_return(db, user.id, str(scan_id), payload)
    scans.sweep(db, user.id)
    return loan


@router.delete(
    "/{scan_id}",
    status_code=204,
    response_class=Response,
    operation_id="deleteScan",
    summary="Discard a scan",
    description=(
        "Closes the scan and deletes its photo, which never joins the study set. "
        "Idempotent. Offline equivalent: `scan.delete`."
    ),
    responses=FORBIDDEN_ORIGIN,
)
def delete_scan(
    scan_id: ScanId, response: Response, db: DbSession, user: CurrentUser
):
    scans.discard(db, user.id, str(scan_id))
    scans.sweep(db, user.id)
    return no_content(response)


# --------------------------------------------------------------------------
# Study set
# --------------------------------------------------------------------------


@study_router.get(
    "/photos",
    response_model=StudyPhotoPage,
    operation_id="listStudyPhotos",
    summary="Photos of the study set",
    description=(
        "The tester's own photos, or all of them for an administrator, the most "
        "recent first."
    ),
)
def list_study_photos(
    db: DbSession,
    user: CurrentUser,
    source: StudyPhotoSource | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
):
    return study.list_photos(db, user, source=source, limit=limit, offset=offset)


@study_router.put(
    "/photos/{photo_id}",
    response_model=StudyPhotoRead,
    operation_id="addStudyPhoto",
    summary="Add a photo to the study set",
    description=(
        "Never touches the collection. Sending the same photo again returns the one "
        "already filed."
    ),
    responses={**NOT_FOUND, **CONFLICT, **INSUFFICIENT_STORAGE},
)
def add_study_photo(
    photo_id: PhotoId, payload: StudyPhotoCreate, db: DbSession, user: CurrentUser
):
    return study.add_photo(db, str(photo_id), user, payload)


@study_router.patch(
    "/photos/{photo_id}",
    response_model=StudyPhotoRead,
    operation_id="updateStudyPhoto",
    summary="Correct the label of a photo",
    responses=NOT_FOUND,
)
def update_study_photo(
    photo_id: PhotoId, payload: StudyPhotoUpdate, db: DbSession, user: CurrentUser
):
    return study.relabel(db, str(photo_id), user, payload)


@study_router.delete(
    "/photos/{photo_id}",
    status_code=204,
    response_class=Response,
    operation_id="deleteStudyPhoto",
    summary="Delete a photo and its label",
    responses=NOT_FOUND,
)
def delete_study_photo(
    photo_id: PhotoId, response: Response, db: DbSession, user: CurrentUser
):
    study.delete_photo(db, str(photo_id), user)
    return no_content(response)


@study_router.get(
    "/photos/{photo_id}/image",
    response_class=Response,
    operation_id="readStudyPhotoImage",
    summary="The image of a photo, as JPEG",
    responses={**JPEG, **NOT_FOUND},
)
def read_study_photo_image(photo_id: PhotoId, db: DbSession, user: CurrentUser):
    return _jpeg(study.photo_image(db, str(photo_id), user))


@study_router.get(
    "/bancs",
    response_model=list[StudyBenchRead],
    operation_id="listStudyBenches",
    summary="Measurement benches and their progress",
)
def list_study_benches(db: DbSession):
    return study.list_benches(db)


@study_router.get(
    "/bancs/{name}/etiquettes",
    response_model=list[StudyBenchLabelRead],
    operation_id="listStudyBenchLabels",
    summary="Labels of a bench",
    description="Read by `npm run corpus:pull` of `card-scan/`. Administrators only.",
    responses=NOT_FOUND,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
def list_study_bench_labels(
    name: Annotated[str, Path(max_length=32, pattern=r"^[a-z0-9-]+$")], db: DbSession
):
    return study.bench_labels(db, name)
