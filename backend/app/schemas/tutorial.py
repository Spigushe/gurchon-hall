"""Tutorial progress, per account (Lot 19, D4).

Three shapes:

* `TutorialKey`: the key of a tutorial, chosen by the client that carries its content
  (D1): lower-case letters, digits and single hyphens, at most 64 characters
  (`decouvrir-l-application`, `ajouter-une-carte`). The server keeps no list of them:
  a well-formed key it does not know is accepted;
* `TutorialProgressWrite`: the body of `PUT /moi/tutoriels/{tutorial_key}`, taken as
  is by the `/sync` operation `tutorial.record`;
* `TutorialProgressRead`: a row of `GET /moi/tutoriels`, and the response of the
  `PUT`, which returns the state **after merge** (A4): a `dismissed` sent on a
  tutorial already finished returns `completed`.
"""

from datetime import datetime
from typing import Annotated

from pydantic import Field, StringConstraints

from app.models.enums import TutorialStatus
from app.models.tutorial import TUTORIAL_KEY_MAX_LENGTH, TUTORIAL_KEY_PATTERN
from app.schemas.base import ReadModel, WriteModel

TutorialKey = Annotated[
    str,
    StringConstraints(
        min_length=1,
        max_length=TUTORIAL_KEY_MAX_LENGTH,
        pattern=TUTORIAL_KEY_PATTERN,
    ),
    Field(
        description=(
            "Stable key of the tutorial, held by the client: lower-case letters, "
            "digits "
            "and single hyphens, at most 64 characters."
        ),
        examples=["decouvrir-l-application"],
    ),
]


class TutorialProgressWrite(WriteModel):
    """Outcome of a tutorial to record for the account of the session."""

    status: TutorialStatus = Field(
        description=(
            "`completed` (finished) or `dismissed` (left, or offer "
            "declined). The server keeps the further of the two: a "
            "`dismissed` never undoes a `completed`."
        )
    )


class TutorialProgressRead(ReadModel):
    """Recorded outcome of a tutorial for the account of the session."""

    tutorial_key: str
    status: TutorialStatus
    created_at: datetime = Field(description="First outcome recorded (UTC).")
    updated_at: datetime = Field(
        description="Last change of status (UTC), on the server's clock."
    )
