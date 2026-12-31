"""Home-grown column types.

`UtcDateTime` exists for a precise reason: SQLite has no date-time type, and the
SQLAlchemy dialect serialises a `datetime` as text **without its time zone**. An
instant sent as `14:00+02:00` was therefore stored "14:00" and read back as 14:00
UTC: the instant moved by two hours, silently.

Convention adopted in Lot 1: **all date-time columns hold UTC, as a naive value**.
The type below makes it inviolable on the write side, whatever layer inserts (ORM,
import script, migration). Reading returns a naive `datetime`, to be interpreted as
UTC: no *aware* object is returned, so that values read back stay comparable with one
another and with `datetime.utcnow()`-like values, without depending on the caller
knowing the time zone.

The API contract is stricter on both sides: `GameCreate.played_at` requires an
*aware* datetime and normalises it to UTC (see `app.schemas.play`), and every
**outgoing** date-time is made *aware* by `ReadModel` before being serialised, hence
suffixed with "Z" (see `app.schemas.base`). The naivety of the value read back thus
stops at the schema boundary: it does not leak into the JSON, where two spellings of
the same instant would be unmanageable for an offline client. An offline entry
replayed later from another time zone therefore always designates the same instant,
which the Lot 3 sync needs.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime
from sqlalchemy.types import TypeDecorator


class UtcDateTime(TypeDecorator):
    """`DateTime` that converts any *aware* instant to naive UTC on write."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            # Naive value: already UTC by convention; no local time zone is invented,
            # which would make the result depend on the machine.
            return value
        return value.astimezone(UTC).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect) -> datetime | None:
        return value
