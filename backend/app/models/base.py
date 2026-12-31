"""SQLAlchemy 2.0 declarative base and common conventions.

All tables of the project inherit from `Base`. The naming convention of constraints
is set here: without it, SQLite generates anonymous names that Alembic's batch mode
(table recreation, see the `migrations-alembic` skill) cannot target in a
`drop_constraint` / `alter_column`.
"""

from datetime import UTC, datetime

from sqlalchemy import MetaData, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.models.types import UtcDateTime

NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


# Table option for resources that are physically deleted and that the client designates
# by their identifier or by a `client_ref` of the sync journal: `player`, `venue`,
# `tournament`, `game` (Lot 7, R11). Without `AUTOINCREMENT`, SQLite gives the next row
# the identifier of the last deleted row, and a stale reference would silently designate
# another resource (the `client_ref` of Marc, deleted, would rename Julie). With it, an
# identifier is never reassigned: the stale reference finds nothing any more and returns
# `not_found`. No effect outside SQLite. Tables with soft deletion (`deck`) or never
# designated by their identifier (`participation`, replaced as a block with its game) do
# not need it. SQLite trade-off: the primary key is rendered inline (`id INTEGER NOT
# NULL PRIMARY KEY AUTOINCREMENT`) and loses its `pk_…` name.
NEVER_REUSE_IDS = {"sqlite_autoincrement": True}


class Base(DeclarativeBase):
    """Base class of all models."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def utcnow() -> datetime:
    """UTC timestamp, used as the Python-side default value."""
    return datetime.now(UTC)


class TimestampMixin:
    """Audit columns `created_at` / `updated_at`.

    Reserved for entities entered by the user (decks, games, tournaments…). The card
    catalogue is a reproducible import: it does not need a timestamp on every row.

    Like all date-time columns of the model, they are naive UTC (see
    `app.models.types.UtcDateTime`): `utcnow()` produces an *aware* instant, which
    the type converts before writing. `CURRENT_TIMESTAMP`, the database-side default,
    is already UTC in SQLite, so both paths agree.
    """

    created_at: Mapped[datetime] = mapped_column(
        UtcDateTime(),
        default=utcnow,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        UtcDateTime(),
        default=utcnow,
        onupdate=utcnow,
        server_default=func.now(),
    )
