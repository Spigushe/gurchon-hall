"""Progression des tutoriels, par compte (Lot 19, D4).

Trois formes :

* `TutorialKey` — la clé d'un tutoriel, choisie par le client qui en porte le
  contenu (D1) : minuscules, chiffres et tirets simples, 64 caractères au plus
  (`decouvrir-l-application`, `ajouter-une-carte`). Le serveur n'en tient
  aucune liste : une clé bien formée qu'il ne connaît pas est acceptée ;
* `TutorialProgressWrite` — le corps de `PUT /moi/tutoriels/{tutorial_key}`,
  repris tel quel par l'opération `/sync` `tutorial.record` ;
* `TutorialProgressRead` — une ligne de `GET /moi/tutoriels`, et la réponse du
  `PUT`, qui rend l'état **après fusion** (A4) : un `dismissed` envoyé sur un
  tutoriel déjà terminé rend `completed`.
"""

from datetime import datetime
from typing import Annotated

from pydantic import Field, StringConstraints

from app.models.enums import TutorialStatus
from app.models.tutorial import TUTORIAL_KEY_MAX_LENGTH, TUTORIAL_KEY_PATTERN
from app.schemas.base import ReadModel, WriteModel

TutorialKey = Annotated[
    str,
    StringConstraints(
        min_length=1,
        max_length=TUTORIAL_KEY_MAX_LENGTH,
        pattern=TUTORIAL_KEY_PATTERN,
    ),
    Field(
        description=(
            "Clé stable du tutoriel, tenue par le client : minuscules, chiffres "
            "et tirets simples, 64 caractères au plus."
        ),
        examples=["decouvrir-l-application"],
    ),
]


class TutorialProgressWrite(WriteModel):
    """Issue d'un tutoriel à enregistrer pour le compte de la session."""

    status: TutorialStatus = Field(
        description=(
            "`completed` (terminé) ou `dismissed` (quitté, ou proposition "
            "refusée). Le serveur garde le plus avancé des deux : un "
            "`dismissed` ne défait jamais un `completed`."
        )
    )


class TutorialProgressRead(ReadModel):
    """Issue enregistrée d'un tutoriel pour le compte de la session."""

    tutorial_key: str
    status: TutorialStatus
    created_at: datetime = Field(description="Première issue enregistrée (UTC).")
    updated_at: datetime = Field(
        description="Dernier changement de statut (UTC), à l'horloge du serveur."
    )
