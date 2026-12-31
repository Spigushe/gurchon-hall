"""Reading a deck from VDB, by its identifier (Lot 9, P3, A7).

VDB (`vdb.im`, `github.com/smeea/vdb`) serves a deck at `https://vdb.im/api/deck/<id>`,
without login. This API **is not documented**: everything the project assumes about it
lives in this module, the only place to revisit if it changes. The route `GET
/vdb/decks/{vdb_deck_id}` (`app.routers.vdb`) only turns its two errors into 404 and
502.

This is the first outgoing call during a request. Safeguards:

- **fixed address**: host and path are written here, the identifier follows the closed
  pattern `VDB_DECK_ID_PATTERN` (checked again here, not only by the route) and no
  redirect is followed, so that no call can reach another address;
- **timeout** of 10 s, **size** of the response bounded before the JSON is read;
- **shape checked**: a response that does not have the shape observed on 2026-11-13
  (fixtures `frontend/tests/fixtures/vdb/*-api.json`) is an unexpected response
  (`VdbUnavailableError`, 502), never relayed halfway.

The network read is an injectable function (`VdbFetcher`): the tests replace it and **no
test reaches vdb.im**. For the e2e against the real back end, `VDB_STUB_DIR` replaces
the call with the reading of a file `<VDB_STUB_DIR>/<id>.json` (`:` written `_` in the
file name); a missing file counts as an unknown deck. Test setting, never set in
production.

`urllib` rather than `httpx`, like the catalogue import (`services/catalog_import.py`):
`httpx2` is only a development dependency.
"""

import http.client
import json
import os
import re
import urllib.error
import urllib.request
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.schemas.base import MAX_DB_INT
from app.schemas.vdb import VDB_DECK_ID_PATTERN, VdbDeckCardRead, VdbDeckRead
from app.services.errors import BadGatewayError

VDB_API_DECK_URL = "https://vdb.im/api/deck/"
"""Fixed prefix of the address read; the identifier is appended as is."""

VDB_TIMEOUT_SECONDS = 10.0

VDB_MAX_RESPONSE_BYTES = 256 * 1024
"""Size beyond which the response is refused without being analysed. A deck of 90 cards
weighs 1 to 2 KB (measured on the fixtures): the bound leaves a margin of a hundred
times, and cuts short an oversized response.
"""

VDB_NOT_FOUND_STATUSES = frozenset({400, 404})
"""VDB answers 400 for an identifier it does not know (checked live on 2026-11-13); 404
is taken to mean the same, in case it starts doing so.
"""

_DECK_ID_RE = re.compile(VDB_DECK_ID_PATTERN)
_USER_DECK_ID_RE = re.compile(r"^[0-9a-f]{9}$")
_VEKN_ID_RE = re.compile(r"^[1-9][0-9]{0,9}$")


class VdbDeckNotFoundError(Exception):
    """VDB does not know this deck (404 of the route)."""


class VdbUnavailableError(BadGatewayError):
    """VDB is unreachable, exceeded the timeout or returned an unexpected response (502
    of the route). The code and the message say which; it never quotes the body
    received.
    """


@dataclass(frozen=True)
class VdbResponse:
    """What the network read returns: the HTTP status and the raw body."""

    status: int
    body: bytes


VdbFetcher = Callable[[str], VdbResponse]
"""Reads the VDB API for an identifier already validated; raises `VdbUnavailableError`
for a transport failure or a response that is too large.
"""


# --------------------------------------------------------------------------
# Network read
# --------------------------------------------------------------------------


class _RefuseRedirects(urllib.request.HTTPRedirectHandler):
    """A redirect would lead outside the fixed address: it is not followed, and the 3xx
    comes back as an unexpected status.
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_OPENER = urllib.request.build_opener(_RefuseRedirects)


def _read_bounded(stream: Any, limit: int) -> bytes:
    body = stream.read(limit + 1)
    if len(body) > limit:
        raise VdbUnavailableError(
            "VDB returned a response that is too large.",
            code="vdb_response_too_large",
        )
    return body


def fetch_from_vdb(
    vdb_deck_id: str,
    *,
    timeout: float = VDB_TIMEOUT_SECONDS,
    max_bytes: int = VDB_MAX_RESPONSE_BYTES,
) -> VdbResponse:
    """Real read from VDB, through `urllib`, without following redirects."""
    request = urllib.request.Request(
        VDB_API_DECK_URL + vdb_deck_id, headers={"Accept": "application/json"}
    )
    try:
        with _OPENER.open(request, timeout=timeout) as response:
            return VdbResponse(response.status, _read_bounded(response, max_bytes))
    except urllib.error.HTTPError as error:
        # The body of an error is of no use: only the status counts.
        error.close()
        return VdbResponse(error.code, b"")
    except (urllib.error.URLError, http.client.HTTPException, OSError) as error:
        raise VdbUnavailableError(
            "VDB is unreachable or did not answer in time.", code="vdb_unreachable"
        ) from error


def stub_file_name(vdb_deck_id: str) -> str:
    """Name of the file that simulates a deck under `VDB_STUB_DIR`: `:` (forbidden in a
    Windows file name) is written `_` there.
    """
    return vdb_deck_id.replace(":", "_") + ".json"


def make_stub_fetcher(directory: Path) -> VdbFetcher:
    """Simulated read for the e2e: `<directory>/<id>.json` is VDB's response, a missing
    file an unknown deck (400, like VDB).
    """

    def fetch(vdb_deck_id: str) -> VdbResponse:
        path = directory / stub_file_name(vdb_deck_id)
        if not path.is_file():
            return VdbResponse(400, b"")
        return VdbResponse(200, path.read_bytes())

    return fetch


def default_fetcher() -> VdbFetcher:
    """The real read, or the simulated read if `VDB_STUB_DIR` is set (read on every
    call, like the rate limits).
    """
    stub_dir = os.getenv("VDB_STUB_DIR")
    if stub_dir:
        return make_stub_fetcher(Path(stub_dir))
    return fetch_from_vdb


# --------------------------------------------------------------------------
# Shape of the response
# --------------------------------------------------------------------------


def _unexpected(what: str) -> VdbUnavailableError:
    return VdbUnavailableError(
        f"VDB returned an unexpected response ({what}).",
        code="vdb_response_unexpected",
    )


def _decode_object(body: bytes) -> Mapping[str, Any]:
    try:
        payload = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as error:
        raise _unexpected("unreadable body") from error
    if not isinstance(payload, dict):
        raise _unexpected("not a JSON object")
    return payload


def _deck_id(payload: Mapping[str, Any]) -> str:
    value = payload.get("deckid")
    if not isinstance(value, str) or not _DECK_ID_RE.fullmatch(value):
        raise _unexpected("deck identifier")
    return value


def _name(payload: Mapping[str, Any]) -> str:
    value = payload.get("name")
    if not isinstance(value, str):
        raise _unexpected("deck name")
    return value


def _optional_text(payload: Mapping[str, Any], key: str) -> str | None:
    """Author or description: absent, null or made of spaces counts as null; a text is
    returned as is, Markdown and line breaks included.
    """
    value = payload.get(key)
    if value is None:
        return None
    if not isinstance(value, str):
        raise _unexpected(key)
    return value if value.strip() else None


def _vekn_id(key: Any) -> int:
    if not isinstance(key, str) or not _VEKN_ID_RE.fullmatch(key):
        raise _unexpected("card identifier")
    value = int(key)
    if value > MAX_DB_INT:
        raise _unexpected("card identifier")
    return value


def _quantity(value: Any) -> int:
    # `bool` is an `int` in Python: `true` is not a quantity.
    if isinstance(value, bool) or not isinstance(value, int):
        raise _unexpected("quantity")
    if value < 0 or value > MAX_DB_INT:
        raise _unexpected("quantity out of bounds")
    return value


def _cards(payload: Mapping[str, Any]) -> list[VdbDeckCardRead]:
    """VDB's `cards`: an object VEKN identifier (as text) → quantity, crypt and library
    mixed. A zero quantity is a removed card that VDB would have left in the
    dictionary: it is omitted, not refused. An empty object is an empty deck,
    allowed.
    """
    raw = payload.get("cards")
    if not isinstance(raw, dict):
        raise _unexpected("card list")
    pairs = [(_vekn_id(key), _quantity(value)) for key, value in raw.items()]
    return [
        VdbDeckCardRead(vekn_id=vekn_id, quantity=quantity)
        for vekn_id, quantity in sorted(pairs)
        if quantity > 0
    ]


def _is_snapshot(payload: Mapping[str, Any]) -> bool:
    """“Snapshot URL”: a user deck without an owner, which VDB says cannot be edited
    (observed in its code and its API on 2026-12-30). The TWDA and the precons cannot
    either: the shape of the identifier rules them out.
    """
    return payload.get("isNonEditable") is True and bool(
        _USER_DECK_ID_RE.fullmatch(_deck_id(payload))
    )


def parse_vdb_deck(body: bytes, *, fetched_at: datetime) -> VdbDeckRead:
    """Reduces a VDB API response to the fields common to the three kinds of deck (user,
    TWDA, precon). The other fields (`tags`, `timestamp`, `creation_date`…) are
    ignored, whatever their shape; `isNonEditable` only serves to recognise a frozen
    copy.
    """
    payload = _decode_object(body)
    return VdbDeckRead(
        vdb_deck_id=_deck_id(payload),
        name=_name(payload),
        author=_optional_text(payload, "author"),
        description=_optional_text(payload, "description"),
        cards=_cards(payload),
        snapshot=_is_snapshot(payload),
        fetched_at=fetched_at,
    )


# --------------------------------------------------------------------------
# Entry point
# --------------------------------------------------------------------------


def _now() -> datetime:
    return datetime.now(UTC)


def read_vdb_deck(
    vdb_deck_id: str,
    *,
    fetch: VdbFetcher | None = None,
    now: Callable[[], datetime] = _now,
) -> VdbDeckRead:
    """Reads the deck `vdb_deck_id` from VDB.

    Raises `VdbDeckNotFoundError` if VDB does not know it, `VdbUnavailableError` for any
    outcome other than a well-formed 200. An identifier outside the pattern raises
    `ValueError` without an outgoing call: the route has already refused it with a 422,
    this check is a second safety net for any other caller.
    """
    if not _DECK_ID_RE.fullmatch(vdb_deck_id):
        raise ValueError("VDB deck identifier does not match the pattern.")
    response = (fetch or default_fetcher())(vdb_deck_id)
    if response.status in VDB_NOT_FOUND_STATUSES:
        raise VdbDeckNotFoundError(vdb_deck_id)
    if response.status != 200:
        raise _unexpected(f"status {response.status}")
    return parse_vdb_deck(response.body, fetched_at=now())
