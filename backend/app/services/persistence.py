"""Writing to the database: integrity refusals turned into domain errors.

A service checks first (duplicate, stock...) then writes; a concurrent request
can slip in between. The database has the last word (unique indexes, foreign
keys): its refusal must become a readable 409, not a 500.
"""

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.services.errors import ConflictError


@contextmanager
def integrity_as_conflict(db: Session, refusal: ConflictError | str) -> Iterator[None]:
    """Turns an `IntegrityError` raised in the block into `refusal`: the error to
    raise, code included, or a plain sentence for a service without codes yet.

    The session is rolled back first, so that it stays usable.
    """
    try:
        yield
    except IntegrityError as error:
        db.rollback()
        if isinstance(refusal, str):
            refusal = ConflictError(refusal)
        raise refusal from error


def commit_or_conflict(db: Session, refusal: ConflictError | str) -> None:
    """`db.commit()`, an integrity refusal being raised as `refusal` (409)."""
    with integrity_as_conflict(db, refusal):
        db.commit()
