"""Tutorial progress, per account (Lot 19, D4).

Two functions, called by `GET` and `PUT /moi/tutoriels…` and by the `/sync` operation
`tutorial.record` (`docs/lots/19-aide-utilisateur/decisions.md`, A3 to A6):

* `list_progress`: the account's outcomes, by increasing key;
* `record_progress`: records an outcome, keeping **the most advanced**
  (`TutorialStatus.rank`): `completed` wins over `dismissed`, whatever the order of
  arrival. An outcome equal to or less advanced than the one in the database is accepted
  without writing anything; only a step up changes `updated_at`. The write is therefore
  idempotent and commutative, so that two devices syncing in any order end up in the
  same state, without arbitration by clock.

The owner always comes from the session (`user_id`): a tutorial key only designates this
account's row, and no resource of another account is ever reachable this way. The only
refusal: the limit of rows per account (`MAX_TUTORIALS_PER_ACCOUNT`, `ConflictError`),
for a new key only.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.enums import TutorialStatus
from app.models.tutorial import MAX_TUTORIALS_PER_ACCOUNT, TutorialProgress
from app.schemas.tutorial import TutorialProgressRead, TutorialProgressWrite
from app.services.errors import ConflictError

TOO_MANY_TUTORIALS = (
    f"This account already has {MAX_TUTORIALS_PER_ACCOUNT} tutorials recorded: "
    "no other one can be."
)


def list_progress(db: Session, user_id: int) -> list[TutorialProgressRead]:
    rows = db.scalars(
        select(TutorialProgress)
        .where(TutorialProgress.user_id == user_id)
        .order_by(TutorialProgress.tutorial_key)
    )
    return [TutorialProgressRead.model_validate(row) for row in rows]


def record_progress(
    db: Session, user_id: int, tutorial_key: str, payload: TutorialProgressWrite
) -> TutorialProgressRead:
    """Records an outcome, the most advanced winning (A4)."""
    row = db.get(TutorialProgress, (user_id, tutorial_key))
    if row is None:
        _check_room(db, user_id)
        row = TutorialProgress(
            user_id=user_id, tutorial_key=tutorial_key, status=payload.status
        )
        db.add(row)
        db.commit()
    elif _rank(payload.status) > _rank(row.status):
        row.status = payload.status
        db.commit()
    return TutorialProgressRead.model_validate(row)


def _rank(status: TutorialStatus) -> int:
    return TutorialStatus(status).rank


def _check_room(db: Session, user_id: int) -> None:
    count = db.scalar(
        select(func.count())
        .select_from(TutorialProgress)
        .where(TutorialProgress.user_id == user_id)
    )
    if count >= MAX_TUTORIALS_PER_ACCOUNT:
        raise ConflictError(
            TOO_MANY_TUTORIALS,
            code="tutorials_limit_reached",
            maximum=MAX_TUTORIALS_PER_ACCOUNT,
        )
