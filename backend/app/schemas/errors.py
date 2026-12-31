"""Schemas of domain errors (every status but 422).

422 errors keep the standard FastAPI format (`HTTPValidationError`): services
produce the same shape for their own refusals, with `code`, `params` and
`causes` in `ctx`, cf. `app.services.errors`.
"""

from pydantic import BaseModel, Field

ErrorParams = dict[str, str | int | float | bool | None]


class ErrorCause(BaseModel):
    """One reason of a refusal that has several."""

    code: str | None = Field(
        default=None,
        description="Code of this reason; null if it has none yet.",
    )
    params: ErrorParams | None = Field(
        default=None, description="Values of its sentence; null without a code."
    )
    message: str = Field(description="The reason, as an English sentence.")


CODE_DESCRIPTION = (
    "Stable identifier of the refusal, in snake_case, to look up a translated "
    "sentence. Listed with its params in `contracts/error-codes.json`. "
    "`several_reasons` when `causes` is filled."
)
PARAMS_DESCRIPTION = (
    "Values of the sentence, flat: strings, numbers, booleans or null. An "
    "enumerated value is its API value, a date is an ISO string."
)
CAUSES_DESCRIPTION = (
    "The reasons of a refusal that has several, in order; missing or null when "
    "there is only one."
)


class ErrorResponse(BaseModel):
    """Body of an error response.

    `code`, `params` and `causes` are missing from an error that has no code: the
    client then displays `detail`.
    """

    detail: str = Field(
        description=(
            "Readable explanation, in English. A refusal with several reasons "
            "(checks of a game or a tournament) separates them with a line feed "
            "(`\\n`), one reason per line; a reason can be several sentences "
            "(v2.5.1, D25)."
        )
    )
    code: str | None = Field(default=None, description=CODE_DESCRIPTION)
    params: ErrorParams | None = Field(default=None, description=PARAMS_DESCRIPTION)
    causes: list[ErrorCause] | None = Field(
        default=None, description=CAUSES_DESCRIPTION
    )
