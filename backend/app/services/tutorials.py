"""Progression des tutoriels, par compte (Lot 19, D4).

Deux fonctions, appelées par `GET` et `PUT /moi/tutoriels…` et par l'opération
`/sync` `tutorial.record` (`docs/lots/19-aide-utilisateur/decisions.md`, A3 à
A6) :

* `list_progress` — les issues du compte, par clé croissante ;
* `record_progress` — enregistre une issue en gardant **la plus avancée**
  (`TutorialStatus.rank`) : `completed` l'emporte sur `dismissed`, quel que
  soit l'ordre d'arrivée. Une issue égale ou moins avancée que celle de la
  base est acceptée sans rien écrire ; seule une montée change `updated_at`.
  L'écriture est donc idempotente et commutative, si bien que deux appareils
  qui synchronisent dans n'importe quel ordre aboutissent au même état, sans
  arbitrage d'horloge.

Le propriétaire vient toujours de la session (`user_id`) : la clé d'un
tutoriel ne désigne que la ligne de ce compte, et aucune ressource d'un autre
compte n'est jamais atteignable par ce chemin. Seul refus : le plafond de
lignes par compte (`MAX_TUTORIALS_PER_ACCOUNT`, `ConflictError`), pour une clé
nouvelle seulement.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.enums import TutorialStatus
from app.models.tutorial import MAX_TUTORIALS_PER_ACCOUNT, TutorialProgress
from app.schemas.tutorial import TutorialProgressRead, TutorialProgressWrite
from app.services.errors import ConflictError

TOO_MANY_TUTORIALS = (
    f"Ce compte a déjà {MAX_TUTORIALS_PER_ACCOUNT} tutoriels enregistrés : "
    "aucun autre ne peut l'être."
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
    """Enregistre une issue, la plus avancée gagnant (A4)."""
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
        raise ConflictError(TOO_MANY_TUTORIALS)
