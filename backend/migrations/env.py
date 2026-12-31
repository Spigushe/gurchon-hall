"""Alembic environment.

Three structuring points:

* `target_metadata` points to the metadata of the models of `app.models`; this is
  what lets `--autogenerate` compare the code and the database.
* `render_as_batch=True`: SQLite cannot do most `ALTER TABLE`s. Alembic's batch mode
  recreates the table and copies the data instead. Without it, the first migration
  that modifies a column or a constraint fails (see the `migrations-alembic` skill).
* Under SQLite, foreign keys are **disabled during the migration**, then checked. See
  `_disable_sqlite_foreign_keys`: it is the indispensable corollary of the previous
  point.
"""

from logging.config import fileConfig

from alembic import context
from sqlalchemy import Connection, engine_from_config, pool, text

from app.db.session import database_url
from app.models import Base

config = context.config
config.set_main_option("sqlalchemy.url", database_url())

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Generates the SQL without opening a connection (`alembic upgrade --sql`)."""
    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=True,
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def _disable_sqlite_foreign_keys(connection: Connection) -> bool:
    """Turns referential integrity off for the duration of the migration (SQLite).

    Batch mode recreates the tables: `deck` is copied, *dropped*, then replaced. With
    `PRAGMA foreign_keys = ON` (which the global listener of `app.db.session` sets on
    every connection, Alembic's included), this `DROP TABLE` triggers the `ON DELETE
    CASCADE`s that point to it: `deck_card` empties silently, and a `participation`
    that references a deck makes the migration fail outright, with a half-written
    temporary table to boot. This is SQLite's own instructions: cut the foreign keys,
    recreate, put back.

    The `PRAGMA` has **no effect inside a transaction**: it must therefore be
    executed before the migration opens one. The `rollback` that follows closes the
    transaction SQLAlchemy opens automatically at the first statement: it undoes
    nothing (a `PRAGMA` is not transactional) and leaves the connection clean for
    `context.begin_transaction()`.

    Returns true if the cut took place (hence whether to check and restore).
    """
    if connection.dialect.name != "sqlite":
        return False
    connection.exec_driver_sql("PRAGMA foreign_keys = OFF")
    connection.rollback()
    return True


def _check_sqlite_foreign_keys(connection: Connection) -> None:
    """Restores referential integrity and refuses an inconsistent database.

    Cutting foreign keys means accepting that a clumsy migration leaves orphan rows.
    `PRAGMA foreign_key_check` reviews the whole database: a single violation and the
    migration stops here, before the application works on false data.
    """
    violations = connection.execute(text("PRAGMA foreign_key_check")).fetchall()
    connection.exec_driver_sql("PRAGMA foreign_keys = ON")
    connection.rollback()
    if violations:
        raise RuntimeError(
            "Migration aborted: the database contains orphan references "
            f"after migration ({len(violations)} row(s), "
            f"for example {tuple(violations[0])}). No foreign key was "
            "active during the migration: the fix is in the revision, "
            "not here."
        )


def run_migrations_online() -> None:
    """Applies the migrations on a real connection."""
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        foreign_keys_were_disabled = _disable_sqlite_foreign_keys(connection)

        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=True,
            compare_type=True,
        )

        with context.begin_transaction():
            context.run_migrations()

        if foreign_keys_were_disabled:
            _check_sqlite_foreign_keys(connection)


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
