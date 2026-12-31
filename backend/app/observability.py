"""API logs: one line per request, one line per `/sync` batch (Lot 12, A5).

What the module writes, and nothing else:

* `http.request` (logger `app.access`), one line per HTTP request: method, route
  **template** (`/decks/{deck_id}`, never the raw path nor the `q` query), status,
  duration in milliseconds, and the account identifier when a session was resolved;
* `sync.batch` (logger `app.sync`), written by `app.services.sync` after the `COMMIT`
  of a batch: size, outcomes, refusals by code and by operation type.

Never a body, header, IP address, email address, password or token: an event only
carries the fields passed to it in `extra={"fields": {...}}`, and the formatter reads
nothing else from the record. An exception only appears through its type
(`exc_type`): the message of an `IntegrityError` quotes the parameters of the SQL
query.

Standard output, picked up by journald under systemd (`journalctl -u gurchon-api`).
Two settings, read once by `configure_logging`:

* `LOG_LEVEL` (`INFO` by default): `DEBUG`, `INFO`, `WARNING`, `ERROR` or `CRITICAL`;
  any other value makes start-up fail;
* `LOG_FORMAT` (`json` by default): `text` gives a readable line, for development
  (`scripts/run.ps1 dev` sets it).

uvicorn's access logs duplicate `http.request`: they are turned off at launch
(`--no-access-log`), in the systemd unit as in the development scripts.

The handler is set on the `app` logger and lets records propagate: under uvicorn, the
root has no handler, so nothing is written twice; under pytest, `caplog` sees the
records as before. The existing warnings (`app.db.schema_check`) move to the same
format at the same time.
"""

import json
import logging
import os
import sys
import time
from datetime import UTC, datetime

LOG_LEVEL_ENV = "LOG_LEVEL"
LOG_FORMAT_ENV = "LOG_FORMAT"
DEFAULT_LOG_LEVEL = "INFO"
DEFAULT_LOG_FORMAT = "json"
LOG_LEVELS = ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL")
LOG_FORMATS = ("json", "text")

APP_LOGGER = "app"
ACCESS_LOGGER = "app.access"
SYNC_LOGGER = "app.sync"

# Template recorded when no route answered (router 404, CORS preflight request): never
# the raw path, which may carry an identifier.
UNMATCHED_ROUTE = "<no route>"

access_logger = logging.getLogger(ACCESS_LOGGER)

# Mark of the handler set by `configure_logging`, so that a second call (uvicorn reload,
# tests) replaces it instead of stacking another.
_HANDLER_MARK = "_gurchon_hall_handler"


class LoggingSettingsError(RuntimeError):
    """Unreadable `LOG_LEVEL` or `LOG_FORMAT`: start-up is refused."""


def _setting(name: str, default: str, allowed: tuple[str, ...]) -> str:
    raw = os.getenv(name, default).strip()
    value = raw.upper() if allowed is LOG_LEVELS else raw.lower()
    if value not in allowed:
        raise LoggingSettingsError(
            f"{name}={raw!r} is not recognised; accepted values: "
            + ", ".join(allowed)
            + "."
        )
    return value


def _fields(record: logging.LogRecord) -> dict:
    fields = getattr(record, "fields", None)
    return dict(fields) if isinstance(fields, dict) else {}


def _exc_type(record: logging.LogRecord) -> str | None:
    if record.exc_info and record.exc_info[0] is not None:
        return record.exc_info[0].__name__
    return None


def _timestamp(record: logging.LogRecord) -> str:
    instant = datetime.fromtimestamp(record.created, tz=UTC)
    return instant.isoformat(timespec="milliseconds").replace("+00:00", "Z")


class JsonFormatter(logging.Formatter):
    """One JSON line per record: UTC timestamp, level, logger, event (the message), then
    the fields passed in `extra["fields"]`.
    """

    def format(self, record: logging.LogRecord) -> str:
        line = {
            "ts": _timestamp(record),
            "level": record.levelname.lower(),
            "logger": record.name,
            "event": record.getMessage(),
            **_fields(record),
        }
        exc_type = _exc_type(record)
        if exc_type is not None:
            line["exc_type"] = exc_type
        return json.dumps(line, ensure_ascii=False, separators=(",", ":"))


class TextFormatter(logging.Formatter):
    """Readable line for development: same fields, as `key=value`."""

    def format(self, record: logging.LogRecord) -> str:
        fields = _fields(record)
        exc_type = _exc_type(record)
        if exc_type is not None:
            fields["exc_type"] = exc_type
        pairs = " ".join(
            f"{key}={json.dumps(value, ensure_ascii=False, separators=(',', ':'))}"
            if isinstance(value, dict | list)
            else f"{key}={value}"
            for key, value in fields.items()
        )
        head = f"{_timestamp(record)} {record.levelname:<7} {record.name} "
        return (head + record.getMessage() + (" " + pairs if pairs else "")).rstrip()


class _StdoutHandler(logging.StreamHandler):
    """Writes to the standard output **of the moment**: reread at each line, so that an
    output replaced after configuration (pytest capture) is followed.
    """

    def __init__(self) -> None:
        super().__init__(sys.stdout)

    def emit(self, record: logging.LogRecord) -> None:
        self.stream = sys.stdout
        super().emit(record)


def configure_logging() -> None:
    """Sets the handler of the `app` logger according to `LOG_LEVEL` and `LOG_FORMAT`.

    Idempotent: replaces the handler set by a previous call. `LoggingSettingsError`
    on an unknown value, before any change.
    """
    level = _setting(LOG_LEVEL_ENV, DEFAULT_LOG_LEVEL, LOG_LEVELS)
    log_format = _setting(LOG_FORMAT_ENV, DEFAULT_LOG_FORMAT, LOG_FORMATS)
    handler = _StdoutHandler()
    handler.setFormatter(JsonFormatter() if log_format == "json" else TextFormatter())
    setattr(handler, _HANDLER_MARK, True)
    logger = logging.getLogger(APP_LOGGER)
    for previous in [h for h in logger.handlers if getattr(h, _HANDLER_MARK, False)]:
        logger.removeHandler(previous)
    logger.addHandler(handler)
    logger.setLevel(level)


def _route_template(scope: dict) -> str:
    route = scope.get("route")
    path = getattr(route, "path", None)
    return path if isinstance(path, str) else UNMATCHED_ROUTE


def _user_id(scope: dict) -> int | None:
    state = scope.get("state")
    if isinstance(state, dict):
        value = state.get("user_id")
        return value if isinstance(value, int) else None
    return None


class RequestLogMiddleware:
    """Pure ASGI middleware: measures each request and writes `http.request`.

    Not `BaseHTTPMiddleware`, which would relay the response body as a stream (see
    compression, `app.main`). Set last, hence outside the other layers: it also sees
    the origin 403s, slowapi's 429s and the CORS responses. The route template and
    the account are read from the `scope` after the call, which the router
    (`scope["route"]`) and the session dependency (`request.state.user_id`) completed
    along the way. An exception that propagates is recorded as 500 then re-raised,
    without changing anything about how it is handled.
    """

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = time.perf_counter()
        status = 500

        async def send_and_note_status(message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_and_note_status)
        finally:
            fields = {
                "method": scope["method"],
                "route": _route_template(scope),
                "status": status,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            }
            user_id = _user_id(scope)
            if user_id is not None:
                fields["user_id"] = user_id
            level = logging.ERROR if status >= 500 else logging.INFO
            access_logger.log(level, "http.request", extra={"fields": fields})
