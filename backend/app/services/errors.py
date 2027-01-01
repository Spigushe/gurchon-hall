"""Domain errors, independent of the HTTP transport.

Services raise these exceptions; `app.main` turns them into responses, and
`app.services.sync` into verdicts. An error says the same thing twice:

* `message`, an English sentence, readable as is by a client that knows nothing
  else (a script, the logs, a client older than the code);
* `code` and `params`, what the client translates: a stable identifier and the
  values its sentence needs.

## Raising an error

    raise NotFoundError(
        f"Venue {venue_id} not found.", code="venue_not_found", venue_id=venue_id
    )

    raise InvalidRequestError(
        "The current password is wrong.",
        code="current_password_wrong",
        loc=("body", "current_password"),
    )

Every keyword argument that is not reserved (`code`, `causes`, `headers`,
`loc`) is a param. The code and its param names are declared once in
`app.services.error_codes`; `tests/test_error_codes.py` reads the source and
fails on a code that is not declared, declared twice, never used, computed
instead of written as a literal, or raised with other params than the declared
ones. After adding a code, run `python scripts/export_error_codes.py`: the
frontend checks its catalogues against `contracts/error-codes.json`.

A refusal by the database takes the error to raise instead of a sentence:

    commit_or_conflict(db, _name_taken(payload.name))

## Several reasons in one refusal

Rules that report every problem they find return a list of `Cause`: a `str`
that also carries a code and its params, so it still joins, prints and compares
like the sentence it is.

    issues.append(Cause("A table seats 3 to 6 players.", code="table_size"))
    ...
    raise ConflictError.from_causes(issues)
    raise InvalidRequestError.from_causes(issues, sep=" ", loc=("body", "table"))

One cause gives the error its own code and params. Several give the code
`several_reasons` and the list in `causes`, in order: a client that does not
read `causes` falls back on `message`, which has them all.

## Naming codes

* snake_case, 64 characters at most, `<subject>_<problem>`: `venue_not_found`,
  `venue_name_taken`, `venue_in_use`. The subject is the word used in the API
  schemas (`inventory`, not "storage").
* A code names the cause, never the HTTP status or the route, which can change.
* One code per sentence: if two refusals need different words, they need two
  codes; if only values differ, one code and a param.
* A released code is frozen, params included: the sync journal and the queues of
  offline devices keep it. Changing its meaning takes a new code.

## Naming params

* Flat: strings, numbers, booleans or null. A declared param is always given,
  null when it does not apply.
* `<entity>_id` for an identifier; `name` for the name of the subject,
  `<entity>_name` for any other one; `<things>_count` for a number of things
  (the client picks the plural); `<event>_on` for a date, as an ISO string.
* An enumerated value travels as its API value (`grand_prix`), never as a word
  to display: the client translates it. No sentence fragment in a param.
* No secret: params are returned to the client and stored in the sync journal.

## Response bodies

* 422: the standard FastAPI format (`detail` = list of `loc`/`msg`/`type`), the
  same as Pydantic validation errors; `code`, `params` and `causes` are in `ctx`.
* any other status: `ErrorResponse`, `{"detail": "<message>"}` plus `code`,
  `params` and `causes`.

An error raised without a code keeps the former body: none of the three keys.
"""

from collections.abc import Iterable, Mapping
from typing import Any, Self

ParamValue = str | int | float | bool | None


class Cause(str):
    """One reason of a refusal: its sentence, with its code and params."""

    code: str | None
    params: dict[str, ParamValue]

    def __new__(
        cls, message: str, /, *, code: str | None = None, **params: ParamValue
    ) -> Self:
        cause = super().__new__(cls, message)
        cause.code = code
        cause.params = params
        return cause


class DomainError(Exception):
    """Base of domain errors; `status_code` is the one of the HTTP response."""

    status_code: int = 400

    def __init__(
        self,
        message: str,
        /,
        *,
        code: str | None = None,
        causes: Iterable[Cause] = (),
        headers: Mapping[str, str] | None = None,
        **params: ParamValue,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.params = params
        self.causes = tuple(causes)
        self.headers = headers

    @classmethod
    def from_causes(
        cls,
        causes: Iterable[str],
        *,
        sep: str = "\n",
        context: str | None = None,
        **options: Any,
    ) -> Self:
        """The error for one or more reasons.

        `context` is a sentence that introduces them ("Removing this game:"),
        written before the first one and kept as the first cause. `options` are
        those of the constructor (`loc`, `headers`). Plain strings are accepted
        among the causes; when none has a code, neither does the error.
        """
        reasons = [c if isinstance(c, Cause) else Cause(c) for c in causes]
        message = sep.join(reasons)
        if context is not None:
            message = f"{context} {message}"
            reasons.insert(0, context if isinstance(context, Cause) else Cause(context))
        if all(reason.code is None for reason in reasons):
            return cls(message, **options)
        if len(reasons) == 1:
            [only] = reasons
            return cls(message, code=only.code, **options, **only.params)
        return cls(
            message,
            code="several_reasons",
            causes=reasons,
            count=len(reasons),
            **options,
        )

    def causes_payload(self) -> list[dict[str, Any]] | None:
        """`causes` as sent to the client and stored in the sync journal; `None`
        for an error that has a single reason."""
        if not self.causes:
            return None
        return [
            {
                "code": cause.code,
                "params": None if cause.code is None else cause.params,
                "message": str(cause),
            }
            for cause in self.causes
        ]

    def details(self) -> dict[str, Any]:
        """The machine-readable part of the body; empty without a code."""
        if self.code is None:
            return {}
        details: dict[str, Any] = {"code": self.code, "params": self.params}
        causes = self.causes_payload()
        if causes is not None:
            details["causes"] = causes
        return details

    def body(self) -> dict[str, Any]:
        """The response body, as declared in the contract (`ErrorResponse`)."""
        return {"detail": self.message, **self.details()}


class UnauthenticatedError(DomainError):
    """No valid session, or wrong credentials (401)."""

    status_code = 401


class ForbiddenError(DomainError):
    """The account or the origin may not use this route (403). Never about a
    resource of another account, which is a `NotFoundError`."""

    status_code = 403


class NotFoundError(DomainError):
    """Resource not found (404)."""

    status_code = 404


class ConflictError(DomainError):
    """The operation makes sense on its own but contradicts the data (409).

    Duplicate, not enough copies, entry still allocated to a deck...
    """

    status_code = 409


class InvalidRequestError(DomainError):
    """Payload invalid in a way only the service can see (422).

    Typically a rule on the value *merged* with the existing row, where the
    Pydantic schema only sees the received fields.
    """

    status_code = 422

    def __init__(
        self, message: str, /, *, loc: tuple[str, ...] = ("body",), **options: Any
    ) -> None:
        super().__init__(message, **options)
        self.loc = loc

    def body(self) -> dict[str, Any]:
        """The same shape as FastAPI's own 422, details in `ctx`."""
        item: dict[str, Any] = {
            "type": "value_error",
            "loc": list(self.loc),
            "msg": self.message,
        }
        details = self.details()
        if details:
            item["ctx"] = details
        return {"detail": [item]}


class TooManyRequestsError(DomainError):
    """Rate limit reached (429)."""

    status_code = 429


class StorageFullError(DomainError):
    """No room left for a photo (507). The client keeps it and sends it later."""

    status_code = 507


class BadGatewayError(DomainError):
    """A third-party service failed to answer (502)."""

    status_code = 502


class UnavailableError(DomainError):
    """Temporary: nothing was applied, send the same request again (503)."""

    status_code = 503
