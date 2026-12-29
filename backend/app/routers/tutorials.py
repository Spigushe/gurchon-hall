"""Progression des tutoriels : `/moi/tutoriels` (Lot 19, D4).

Sous session, sous le préfixe `/moi` (déjà dans `API_ROUTE_PREFIXES`) : la
progression est une donnée du compte, sans identifiant serveur. Le tutoriel se
désigne par sa clé, que le client tient (D1) ; aucune clé ne désigne la ligne
d'un autre compte, si bien qu'il n'y a pas de 404 à rendre.

`PUT` est l'équivalent en ligne de l'opération `/sync` `tutorial.record`, qui
en reprend le corps tel quel (`app.schemas.sync.TutorialRecordOperation`).
Le client écrit par la file, hors ligne comme en ligne ; la route sert le
contrat, les tests et un client qui écrirait sans file.
"""

from typing import Annotated

from fastapi import APIRouter, Path

from app.models.tutorial import TUTORIAL_KEY_MAX_LENGTH, TUTORIAL_KEY_PATTERN
from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
)
from app.schemas.tutorial import TutorialProgressRead, TutorialProgressWrite
from app.services import tutorials

router = APIRouter(prefix="/moi/tutoriels", tags=["comptes"], responses=UNAUTHENTICATED)

TutorialKeyPath = Annotated[
    str,
    Path(
        min_length=1,
        max_length=TUTORIAL_KEY_MAX_LENGTH,
        pattern=TUTORIAL_KEY_PATTERN,
        description=(
            "Clé stable du tutoriel : minuscules, chiffres et tirets simples, "
            "64 caractères au plus."
        ),
        examples=["decouvrir-l-application"],
    ),
]


@router.get(
    "",
    response_model=list[TutorialProgressRead],
    operation_id="listTutorialProgress",
    summary="Progression des tutoriels du compte",
    description=(
        "Une ligne par tutoriel dont l'issue est connue (`completed` ou "
        "`dismissed`), par clé croissante. Un tutoriel absent n'a jamais été "
        "terminé ni quitté : c'est ce qui le fait proposer au premier lancement "
        "de l'accueil guidé."
    ),
)
def list_tutorial_progress(db: DbSession, user: CurrentUser):
    return tutorials.list_progress(db, user.id)


@router.put(
    "/{tutorial_key}",
    response_model=TutorialProgressRead,
    operation_id="recordTutorialProgress",
    summary="Enregistrer l'issue d'un tutoriel",
    description=(
        "Enregistre `completed` ou `dismissed` pour le tutoriel du chemin, en "
        "gardant le plus avancé : un `dismissed` ne défait jamais un "
        "`completed`, et renvoyer le même statut ne change rien. Rend l'état "
        "après fusion. Idempotente et indifférente à l'ordre, d'où le `PUT`. "
        "409 si le compte a déjà son plafond de tutoriels et que la clé est "
        "nouvelle. Équivalent hors ligne : `tutorial.record`."
    ),
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def record_tutorial_progress(
    tutorial_key: TutorialKeyPath,
    payload: TutorialProgressWrite,
    db: DbSession,
    user: CurrentUser,
):
    return tutorials.record_progress(db, user.id, tutorial_key, payload)
