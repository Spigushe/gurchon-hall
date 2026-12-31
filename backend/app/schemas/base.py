"""Common bases of the Pydantic v2 schemas.

Naming convention, which becomes as is the name of the schemas in OpenAPI then in the
generated TypeScript client:

* `<Entity>Read`: what the API returns (mapped from the ORM);
* `<Entity>Create`: creation payload;
* `<Entity>Update`: partial change: all fields optional, and an explicit `None` means
  "clear the value", hence `exclude_unset` when applying on the service side.

Corollary of "`None` clears": a field backed by a NOT NULL column must **not** accept
`null`, otherwise the service would write NULL and the database would answer with an
integrity error (500) where the client deserved a 422. Those fields are written
`field: str = UNSET`: optional, but not nullable. See `UNSET` below.

None of these schemas is wired to a route in Lot 1: they describe the contract that
Lot 2 will implement, without exposing it yet.
"""

from datetime import UTC, datetime
from typing import Annotated, Any

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    StringConstraints,
    field_validator,
)

UNSET: Any = None
""""Field not provided" sentinel for optional non-nullable fields.

Pydantic does not validate default values: `field: str = UNSET` is therefore absent
by default (`model_fields_set` does not contain it, `exclude_unset` omits it) while
refusing `{"field": null}` on input, since `null` is not a `str`. The `Any` typing is
there so that the annotation stays honest (`str`, and not `str | None`) all the way
into OpenAPI and the TypeScript client.
"""

RequiredText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
"""Required text input: trimmed of surrounding spaces, then non-empty.

`min_length=1` alone let `"   "` through: a deck named with three spaces, impossible
to find by search and invisible in a list. Order matters: trimming comes before both
length checks, so `" Grinder "` becomes `"Grinder"` and `"  " + "x" * 120` is refused
as too long, not accepted because its edges do not count.

The cap stays carried by the field (`Field(max_length=…)`), which varies from one
column to another; it adds to these constraints instead of replacing them. Reserved
for **required and non-nullable** fields: an optional clearable field (`notes`,
`archetype`, `city`) must be able to be `null`, and an empty string remains a
legitimate way of saying "nothing" there.

Also applies to codes, not only displayed labels: a blank language code (`"  "`) is
not a language (a card always has a printed language) and until now passed validation
to come out as a 404 "unknown language", far from the faulty input.
"""

MAX_DB_INT = 2**31 - 1
"""Largest integer an `INTEGER` column accepts everywhere (SQLite, Postgres).

Cap of incoming integers: an identifier or a quantity beyond it has no chance of
existing in the database, and without a bound it goes all the way to the driver,
which refuses it with a runtime error (500). Bounded here, the client gets a 422.
"""


def _to_utc(value: datetime) -> datetime:
    """Refuses an instant without a time zone, and normalises the rest to UTC."""
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(
            "a time zone is required (e.g. 2026-02-01T20:00:00+01:00 or "
            "2026-02-01T19:00:00Z): without it, the instant is ambiguous."
        )
    try:
        return value.astimezone(UTC)
    except OverflowError as error:  # 0001-01-01T00:00:00+14:00, for example
        raise ValueError("instant outside the representable bounds.") from error


AwareDateTime = Annotated[datetime, AfterValidator(_to_utc)]
"""Input date-time: time zone required, normalised to UTC.

Set here, and not in a single schema module, because two families of payloads depend
on it: the instant of a game (`app.schemas.play`) and that of a replayed offline
entry (`app.schemas.sync`). These are precisely the two cases where the value crosses
a time zone: entered at the club in the evening, synchronised elsewhere the next day.
"""


class ReadModel(BaseModel):
    """Read schema, fed from a SQLAlchemy object.

    `json_schema_serialization_defaults_required` fixes a quirk of the contract: a
    field with a default value (`cards: list[...] = []`, `archived_at: ... = None`)
    is *optional* at validation, but the response **always** contains it:
    serialisation starts from a complete model. Without the option, OpenAPI declares
    them not required and the TypeScript client makes them optional: the front end
    then writes `?.` and guards for fields that are never missing.

    The option only acts on the *serialization* schema, the one FastAPI uses for
    responses; input schemas (`WriteModel`) keep their optional fields. Checked on
    Pydantic 2.13 / FastAPI 0.141.
    """

    model_config = ConfigDict(
        from_attributes=True,
        json_schema_serialization_defaults_required=True,
    )

    @field_validator("*", mode="after")
    @classmethod
    def _datetimes_are_explicit_utc(cls, value: Any) -> Any:
        """Every outgoing date-time is a UTC instant, suffixed "Z".

        The fix is set here, and not in `UtcDateTime`, because the defect is a
        *contract* defect: the same column came out sometimes as "…T17:47:27Z" (value
        set in Python by `utcnow()`, hence *aware*), sometimes as "…T17:47:27" (the
        same value read back from SQLite, hence naive). Pydantic only writes the "Z"
        on an *aware* instant. Normalising on entry into the read schema makes both
        paths identical without touching the storage convention (naive UTC, see
        `app.models.types`), the comparisons on the service side, or the produced
        JSON Schema (`format: date-time` in both cases).

        A naive value is UTC by convention: the time zone is attached to it. An
        already *aware* value is brought back to UTC, so that no response comes out
        in "+02:00".
        """
        if isinstance(value, datetime):
            if value.tzinfo is None:
                return value.replace(tzinfo=UTC)
            return value.astimezone(UTC)
        return value


class WriteModel(BaseModel):
    """Write schema.

    `extra="forbid"` makes a payload containing an unknown field fail, instead of
    silently ignoring it: valuable against an offline client that replays a queue
    built by an earlier version of the front end.
    """

    model_config = ConfigDict(extra="forbid")
