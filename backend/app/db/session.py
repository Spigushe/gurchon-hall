"""SQLAlchemy engine and sessions.

The URL comes from the `DATABASE_URL` environment variable, with a SQLite fallback in
the `backend/` folder. Same logic as `BACKEND_CORS_ORIGINS` on the application side:
an explicit dev default, overridable without touching the code.

Important SQLite point: foreign key constraints are **not** applied until `PRAGMA
foreign_keys = ON` has been executed on the connection. The model relies on them
(`card_copy` and `deck_card` reference `card_printing` to forbid a copy or a deck
line filed under a set where the card was not printed, see decision D2 of Lot 4).
Hence the listener below.

The same listener registers `fold_text(text)`, a deterministic SQL function that
folds case and accents: `ilike` only covers ASCII on SQLite. Set on the `Engine`
class, it applies to the application, the tests and the migrations.
"""

import os
from collections.abc import Iterator
from pathlib import Path

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.db.folding import fold_text

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_DEFAULT_SQLITE_PATH = _BACKEND_DIR / "vtes.db"
DEFAULT_DATABASE_URL = f"sqlite+pysqlite:///{_DEFAULT_SQLITE_PATH}"


def database_url() -> str:
    """Current connection URL."""
    return os.getenv("DATABASE_URL") or DEFAULT_DATABASE_URL


@event.listens_for(Engine, "connect")
def _configure_sqlite_connection(dbapi_connection, connection_record) -> None:
    """Settings of every SQLite connection: foreign keys, `fold_text`."""
    if dbapi_connection.__class__.__module__.startswith("sqlite3"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys = ON")
        cursor.close()
        dbapi_connection.create_function("fold_text", 1, fold_text, deterministic=True)


def create_app_engine(url: str | None = None) -> Engine:
    """Creates an engine configured for the application."""
    return create_engine(url or database_url(), future=True)


engine = create_app_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    """FastAPI dependency: one session per request (used since Lot 2)."""
    with SessionLocal() as session:
        yield session
