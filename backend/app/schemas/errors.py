"""Schéma des erreurs métier (404 et 409).

Les 422 de validation gardent le format standard de FastAPI
(`HTTPValidationError`) : le service produit la même forme pour ses propres
refus, cf. `app.services.errors`.
"""

from pydantic import BaseModel, Field


class ErrorResponse(BaseModel):
    """Corps d'une réponse d'erreur métier."""

    detail: str = Field(
        description=(
            "Explication lisible de l'échec. Un refus qui a plusieurs motifs "
            "(contrôles d'une partie ou d'un tournoi, D12 et D20 ensemble, D12 à "
            "rebours d'un prêt) les sépare par un saut de ligne (`\\n`), un motif "
            "par ligne ; un motif peut compter plusieurs phrases (v2.5.1, D25)."
        )
    )
