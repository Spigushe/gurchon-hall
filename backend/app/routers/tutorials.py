"""Tutorial progress: `/moi/tutoriels` (Lot 19, D4).

With a session, under the `/moi` prefix (already in `API_ROUTE_PREFIXES`): progress is
account data, without a server identifier. The tutorial is designated by its key, which
the client holds (D1); no key designates another account's row, so there is no 404 to
return.

`PUT` is the online equivalent of the `/sync` operation `tutorial.record`, which takes
its body as is (`app.schemas.sync.TutorialRecordOperation`). The client writes through
the queue, offline as online; the route serves the contract, the tests and a client that
would write without a queue.
"""

from typing import Annotated

from fastapi import APIRouter, Path

from app.models.tutorial import TUTORIAL_KEY_MAX_LENGTH, TUTORIAL_KEY_PATTERN
from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
)
from app.schemas.tutorial import TutorialProgressRead, TutorialProgressWrite
from app.services import tutorials

router = APIRouter(prefix="/moi/tutoriels", tags=["comptes"], responses=UNAUTHENTICATED)

TutorialKeyPath = Annotated[
    str,
    Path(
        min_length=1,
        max_length=TUTORIAL_KEY_MAX_LENGTH,
        pattern=TUTORIAL_KEY_PATTERN,
        description=(
            "Stable key of the tutorial: lowercase letters, digits and single "
            "hyphens, 64 characters at most."
        ),
        examples=["decouvrir-l-application"],
    ),
]


@router.get(
    "",
    response_model=list[TutorialProgressRead],
    operation_id="listTutorialProgress",
    summary="Tutorial progress of the account",
    description=(
        "One row per tutorial whose outcome is known (`completed` or `dismissed`), by "
        "increasing key. A tutorial that is absent was never finished nor left: this "
        "is what gets it offered at the first launch of the guided home."
    ),
)
def list_tutorial_progress(db: DbSession, user: CurrentUser):
    return tutorials.list_progress(db, user.id)


@router.put(
    "/{tutorial_key}",
    response_model=TutorialProgressRead,
    operation_id="recordTutorialProgress",
    summary="Record the outcome of a tutorial",
    description=(
        "Records `completed` or `dismissed` for the tutorial of the path, keeping the "
        "most advanced: a `dismissed` never undoes a `completed`, and sending the "
        "same status again changes nothing. Returns the state after merging. "
        "Idempotent and independent of order, hence the `PUT`. 409 if the account "
        "already has its limit of tutorials and the key is new. Offline equivalent: "
        "`tutorial.record`."
    ),
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def record_tutorial_progress(
    tutorial_key: TutorialKeyPath,
    payload: TutorialProgressWrite,
    db: DbSession,
    user: CurrentUser,
):
    return tutorials.record_progress(db, user.id, tutorial_key, payload)
