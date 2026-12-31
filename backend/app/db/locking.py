"""Write lock: a transaction that holds the database alone to write.

**The problem** (known limit no. 1 of `docs/lots/00-02-socle/decisions.md`). The
stock and deck services "check then write": they read what is allocated, judge that
enough copies remain, then write. Between the read and the write, another request can
do the same; together they over-allocate an entry that each, separately, had found
sufficient. No database constraint forbids it (the sum spans several rows).

**The mechanism.** SQLite has only one writer at a time, but by default only knows it
at the first `INSERT` / `UPDATE` / `DELETE`: the reads before it are made without a
lock, hence on a state that others can change. The counter is `BEGIN IMMEDIATE`,
which takes the write lock **before any read**: check and write then see the same
state, and a competitor who also wants to write waits (at most the driver's
`timeout`, 5 s by default) instead of slipping in between. Readers are not blocked
before the commit.

**Why one connection and one `SAVEPOINT` per operation.** The services call
`db.commit()` and `db.rollback()` themselves; plugged into an ordinary session, each
of their commits would release the lock. The session returned here is bound to a
connection whose outer transaction is opened by hand
(`join_transaction_mode="create_savepoint"`): a service's `commit()` only **releases
a savepoint**, its `rollback()` only undoes that one, and the real `COMMIT` only
happens on leaving the block. Consequences:

* the lock is held from the start to the end of the block, whatever the services do;
* a refused operation is undone alone (nothing partial remains), without dragging
  along what was done before it in the same block;
* everything written in the block, business effects *and* journal, is committed or
  lost **together**: no window where an operation would be applied without the
  journal knowing, which would replay a product deposit.

Python's `sqlite3` driver only opens a transaction at the first write (legacy mode);
an explicit `BEGIN IMMEDIATE` opens one right away, and it does not open a second one
afterwards. The `SAVEPOINT`s therefore nest inside it properly, which legacy mode
does not guarantee when a `SAVEPOINT` opens the transaction itself (its `RELEASE`
would then commit for good).

**Scope.** The lock protects what goes through this block, that is `POST /sync`. The
online routes (`POST /decks/{id}/cartes`, …) write without it: a race between an
online route and a batch remains possible, only the race between two batches is
closed. See the Lot 3 report.

Specific to SQLite. On Postgres (§2: possible migration), the equivalent would be an
advisory lock (`pg_advisory_xact_lock`) or `SELECT … FOR UPDATE` on the `card_copy`
rows: the block refuses to open rather than pretend.
"""

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import Engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session


class WriteLockTimeout(Exception):
    """The write lock was not obtained within the driver's timeout."""


@contextmanager
def serialized_writes(engine: Engine) -> Iterator[Session]:
    """Opens an exclusive write transaction and yields a session inside it.

    On normal exit, everything is committed in one `COMMIT`; on exception, everything
    is rolled back and the exception propagates. `WriteLockTimeout` if the lock stays
    taken beyond the driver's waiting time (another write is in progress).

    The session is configured like `SessionLocal` (`autoflush=False`), but leaves
    `expire_on_commit` at its default: objects are reread after each service commit,
    which rules out any stale state from one operation to the next.
    """
    if engine.dialect.name != "sqlite":
        raise NotImplementedError(
            "serialized_writes can only take the write lock on "
            f"SQLite, not on {engine.dialect.name!r}."
        )
    with engine.connect() as connection:
        try:
            connection.exec_driver_sql("BEGIN IMMEDIATE")
        except OperationalError as error:
            connection.rollback()
            raise WriteLockTimeout(str(error.orig)) from error
        try:
            with Session(
                bind=connection,
                join_transaction_mode="create_savepoint",
                autoflush=False,
            ) as session:
                yield session
        except BaseException:
            connection.rollback()
            raise
        connection.commit()
