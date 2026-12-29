"""Progression des tutoriels, par compte (Lot 19, D4).

Une table, `tutorial_progress` : une ligne par compte et par tutoriel dont
l'utilisateur a vu l'issue, « terminé » ou « quitté »
(`docs/lots/19-aide-utilisateur/decisions.md`, D4 et A1 à A8).

* **Clé naturelle** (`user_id`, `tutorial_key`) : un tutoriel n'a qu'une ligne
  par compte, et le client la désigne par la clé qu'il connaît déjà, sans
  identifiant serveur ni référence client. Pas d'`AUTOINCREMENT` : rien ne se
  désigne par un identifiant qui pourrait être réattribué.
* **`tutorial_key` ouverte** : le contenu des tutoriels vit dans le client (D1),
  qui en tient la liste. Le serveur n'en connaît que le format (minuscules,
  chiffres et tirets, 64 caractères au plus, CHECK nommé) : un tutoriel ajouté
  par une version du client n'exige ni révision ni déploiement du back.
* **`status` monotone** (`TutorialStatus.rank`) : `dismissed` puis
  `completed`, jamais en sens inverse. Le service garde le plus haut des deux
  (A4), ce qui rend la fusion de deux appareils indifférente à l'ordre.
* **Horodatages serveur** (`TimestampMixin`) : `created_at` à la première
  issue, `updated_at` au dernier changement réel de statut. L'heure du
  téléphone reste au journal (`sync_operation.recorded_at`), comme ailleurs.

La clé étrangère vers `user_account` n'a pas de `ON DELETE`, comme toutes les
données privées : supprimer un compte passera par un service explicite.
"""

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin
from app.models.enums import TutorialStatus, enum_column

TUTORIAL_KEY_MAX_LENGTH = 64
"""Plafond d'une clé de tutoriel (`decouvrir-l-application` en fait 23)."""

TUTORIAL_KEY_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
"""Forme d'une clé, vérifiée par le schéma d'entrée. La base n'en garde que
l'alphabet et la longueur (CHECK `ck_tutorial_progress_tutorial_key_format`)."""

MAX_TUTORIALS_PER_ACCOUNT = 100
"""Lignes de progression qu'un compte peut avoir (A6). La clé étant ouverte,
le plafond borne ce qu'un client défaillant pourrait écrire ; deux tutoriels
existent en v2.5, et l'aide n'en prévoit qu'une poignée."""

# Alphabet et longueur. `GLOB` est sensible à la casse et propre à SQLite,
# comme le CHECK du jeton de `deck_share` (équivalent Postgres :
# `tutorial_key ~ '^[a-z0-9-]{1,64}$'`).
_TUTORIAL_KEY_FORMAT = (
    f"length(tutorial_key) BETWEEN 1 AND {TUTORIAL_KEY_MAX_LENGTH} "
    "AND tutorial_key NOT GLOB '*[^a-z0-9-]*'"
)


class TutorialProgress(Base, TimestampMixin):
    """Issue d'un tutoriel pour un compte : terminé ou quitté."""

    __tablename__ = "tutorial_progress"
    __table_args__ = (
        CheckConstraint(_TUTORIAL_KEY_FORMAT, name="tutorial_key_format"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("user_account.id"), primary_key=True
    )
    tutorial_key: Mapped[str] = mapped_column(
        String(TUTORIAL_KEY_MAX_LENGTH), primary_key=True
    )
    status: Mapped[TutorialStatus] = mapped_column(
        enum_column(TutorialStatus, "tutorial_status")
    )
