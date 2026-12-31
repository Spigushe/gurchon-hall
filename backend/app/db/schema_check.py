"""Check of the database's Alembic revision at start-up.

The code expects a precise schema (the head of the scripts of `backend/migrations/`).
Against a database that is behind, the application starts and answers on the routes
that do not touch the missing columns, then fails with a 500 later (`no such column:
...`). `check_schema_revision` therefore compares the revision recorded in
`alembic_version` to the head of the scripts, and raises `SchemaRevisionError` on the
slightest difference, with what to do.

Read only: no automatic migration, no write. `migrations/env.py` is not executed (it
manipulates PRAGMAs and serves the migrations): the scripts are read through
`ScriptDirectory` and the database through `MigrationContext`.

Setting: `SCHEMA_REVISION_CHECK` (enabled by default); see `schema_check_enabled`.
"""

import logging
import os
from pathlib import Path

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from alembic.script.revision import RevisionError
from alembic.util import CommandError
from sqlalchemy import Engine

logger = logging.getLogger(__name__)

_MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "migrations"

_UPGRADE_HINT = (
    "Check DATABASE_URL first (without it, the targeted database is backend/vtes.db, "
    "the development database), then run from backend/: "
    "uv run alembic upgrade head. See CLAUDE.md, \"Before running Alembic\"."
)


class SchemaRevisionError(RuntimeError):
    """The database revision does not match the code."""


def schema_check_enabled() -> bool:
    """Reads `SCHEMA_REVISION_CHECK` (true by default) on each call."""
    raw = os.getenv("SCHEMA_REVISION_CHECK")
    if raw is None:
        return True
    return raw.strip().lower() not in {"0", "false", "no", "off"}


def describe_database(engine: Engine) -> str:
    """Targeted database, without password: the path for SQLite, the URL otherwise."""
    url = engine.url
    if url.get_backend_name() == "sqlite":
        return f"SQLite {url.database or '(in memory)'}"
    return url.render_as_string(hide_password=True)


def _script_heads() -> tuple[ScriptDirectory, list[str]]:
    config = Config()
    config.set_main_option("script_location", str(_MIGRATIONS_DIR))
    script = ScriptDirectory.from_config(config)
    return script, list(script.get_heads())


def _database_heads(engine: Engine) -> list[str]:
    """Revisions recorded in the database; empty if the table is missing or empty.

    A missing SQLite file database is not opened: connecting would create it empty,
    which is a write.
    """
    url = engine.url
    is_sqlite_file = url.get_backend_name() == "sqlite" and url.database not in (
        None,
        "",
        ":memory:",
    )
    if is_sqlite_file and not Path(url.database).exists():
        return []
    with engine.connect() as connection:
        context = MigrationContext.configure(connection)
        return sorted(context.get_current_heads())


def check_schema_revision(engine: Engine) -> None:
    """Raises `SchemaRevisionError` if the database is not at the head of the
    scripts.
    """
    base = describe_database(engine)
    script, script_heads = _script_heads()

    if len(script_heads) != 1:
        raise SchemaRevisionError(
            f"The migration scripts have {len(script_heads)} heads "
            f"({', '.join(script_heads) or 'none'}): only one is expected. "
            "Merge the branches (uv run alembic merge) before starting."
        )
    head = script_heads[0]

    db_heads = _database_heads(engine)
    if not db_heads:
        raise SchemaRevisionError(
            f"Database {base}: no Alembic revision (alembic_version table "
            f"missing or empty), while the code expects {head}. The database is "
            "new or was not created by Alembic. " + _UPGRADE_HINT
        )
    if len(db_heads) > 1:
        raise SchemaRevisionError(
            f"Database {base}: several Alembic revisions recorded "
            f"({', '.join(db_heads)}), the code expects {head}. Ambiguous state: "
            "do not migrate blindly: inspect the alembic_version table."
        )
    current = db_heads[0]
    if current == head:
        return

    try:
        script.get_revision(current)
    except (CommandError, RevisionError):
        raise SchemaRevisionError(
            f"Database {base}: revision {current} unknown to the migration "
            f"scripts, the code expects {head}. The database is ahead of the "
            "code (code older than the database) or comes from another branch: "
            "update the code, do not downgrade the database without a backup. "
            "See CLAUDE.md, \"Before running Alembic\"."
        ) from None
    raise SchemaRevisionError(
        f"Database {base}: revision {current}, the code expects {head}. The database "
        "is behind the code. " + _UPGRADE_HINT
    )


def enforce_schema_revision(engine: Engine) -> None:
    """Entry point of the lifespan: checks, logs the failure as ERROR, or warns if the
    check is turned off.
    """
    if not schema_check_enabled():
        logger.warning(
            "SCHEMA_REVISION_CHECK disabled: the database revision (%s) "
            "is not checked at start-up.",
            describe_database(engine),
        )
        return
    try:
        check_schema_revision(engine)
    except SchemaRevisionError as error:
        logger.error("Start-up blocked: %s", error)
        raise
