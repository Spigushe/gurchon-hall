"""Rangements de la collection (Lot 14, `docs/lots/14-inventaires/plan.md`).

**État à l'étape A1** : ce module ne porte encore que « Non rangé », le
rangement réservé de chaque compte, dont les services existants ont besoin
depuis que le rangement est dans la clé de `card_copy` (R20) et sur chaque deck
non supprimé. La gestion des rangements (`/inventaires`, suppression par
versement, compteurs) et le transfert viennent à l'étape B1, `/sync` à B2.

**« Non rangé » existe toujours.** R20 le crée pour chaque compte existant et
`app.services.auth.create_account` avec chaque compte suivant, dans la même
transaction. `get_or_create_unsorted` le recrée pourtant s'il manque, sur le
patron de `players.get_or_create_me` : une écriture de collection ou de deck
ne doit pas échouer parce qu'un compte aurait été créé hors de ces deux
chemins (insertion à la main, fabrique de test). Les lectures, elles, ne
créent rien : un compte sans « Non rangé » n'a, par construction, aucune
entrée de collection (clé étrangère composite).
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Inventory
from app.models.enums import InventoryKind
from app.models.inventory import UNSORTED_INVENTORY_NAME


def get_unsorted(db: Session, user_id: int) -> Inventory | None:
    """Le « Non rangé » du compte, ou `None` s'il manque (rien n'est créé)."""
    return db.scalar(
        select(Inventory).where(
            Inventory.user_id == user_id,
            Inventory.kind == InventoryKind.UNSORTED,
        )
    )


def get_or_create_unsorted(db: Session, user_id: int) -> Inventory:
    """Le « Non rangé » du compte, créé s'il manque. Ne valide pas : `flush`
    seulement, la transaction de l'appelant décide."""
    unsorted = get_unsorted(db, user_id)
    if unsorted is not None:
        return unsorted
    unsorted = Inventory(
        user_id=user_id,
        name=UNSORTED_INVENTORY_NAME,
        kind=InventoryKind.UNSORTED,
    )
    db.add(unsorted)
    db.flush()
    return unsorted


def unsorted_id(db: Session, user_id: int) -> int:
    """Identifiant du « Non rangé » du compte, créé s'il manque."""
    return get_or_create_unsorted(db, user_id).id
