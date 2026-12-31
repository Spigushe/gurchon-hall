"""Registry of error codes: every `code` a service can raise, with its params.

The naming rules are in `app.services.errors`. One entry per code, grouped by
service, sorted within the group:

    _entry("venue_in_use", "name", "game_count", "tournament_count"),

`scripts/export_error_codes.py` writes the registry to
`contracts/error-codes.json`, against which the frontend checks that its
catalogues have a sentence for each code. `tests/test_error_codes.py` compares
the registry with what the source raises.
"""

from collections.abc import Iterable
from typing import NamedTuple

CODE_MAX_LENGTH = 64
"""Length of `sync_operation.error_reason`."""


class ErrorCode(NamedTuple):
    code: str
    params: tuple[str, ...]


def _entry(code: str, *params: str) -> ErrorCode:
    return ErrorCode(code, params)


def index(entries: Iterable[ErrorCode]) -> dict[str, tuple[str, ...]]:
    """Params by code; `ValueError` for a code registered twice."""
    codes: dict[str, tuple[str, ...]] = {}
    for code, params in entries:
        if code in codes:
            raise ValueError(f"Error code registered twice: {code}")
        codes[code] = params
    return codes


REGISTRY: tuple[ErrorCode, ...] = (
    # Any service (`DomainError.from_causes`): the reasons are in `causes`.
    _entry("several_reasons", "count"),
    # app.main
    _entry("origin_not_allowed"),
    _entry("rate_limited"),
    # app.services.venues
    _entry("venue_in_use", "name", "game_count", "tournament_count"),
    _entry("venue_name_taken", "name"),
    _entry("venue_not_found", "venue_id"),
    _entry("venue_still_referenced", "name"),
)

ERROR_CODES: dict[str, tuple[str, ...]] = index(REGISTRY)
