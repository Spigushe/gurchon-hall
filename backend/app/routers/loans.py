"""Prêts de cartes : `/prets` (Lot 14b, v2.5, A1).

Sous session et scopé au compte, sur le patron de `/inventaires` : le prêt d'un
autre compte rend 404, avec le message d'un identifiant inconnu. Chaque
écriture a son équivalent `/sync` (`loan.create`, `loan.update`, `loan.return`,
`loan.delete`), que le client emploie toujours ; les routes servent la règle
« `/sync` ne refuse que ce que la route aurait refusé » et les tests.

Les six routes sont au contrat depuis l'étape A1 et servies depuis l'étape B1.
L'étape A2 (D19) n'ajoute aucune route : une carte empruntée entre dans un deck
par `createLoan` ou `updateLoan`, et se rend depuis sa ligne de deck par
`returnLoan`.
"""

from fastapi import APIRouter, Response

from app.routers.common import (
    CONFLICT,
    FORBIDDEN_ORIGIN,
    NOT_FOUND,
    UNAUTHENTICATED,
    CurrentUser,
    DbSession,
    PathId,
    no_content,
)
from app.schemas.loan import LoanCreate, LoanRead, LoanReturnCreate, LoanUpdate
from app.services import loans

router = APIRouter(prefix="/prets", tags=["prets"], responses=UNAUTHENTICATED)


@router.get(
    "",
    response_model=list[LoanRead],
    operation_id="listLoans",
    summary="Liste les prêts",
    description=(
        "Tous les prêts du compte, en cours et rendus, lignes et retours "
        "compris : prêts sortants (`out`) puis emprunts (`in`), et dans chaque "
        "sens ceux qui courent encore avant ceux qui sont rendus, par date de "
        "prêt décroissante."
    ),
)
def list_loans(db: DbSession, user: CurrentUser):
    return loans.list_loans(db, user.id)


@router.post(
    "",
    response_model=LoanRead,
    status_code=201,
    operation_id="createLoan",
    summary="Crée un prêt",
    description=(
        "Un prêt sortant (`out`) prend ses cartes dans un rangement, « Non "
        "rangé » par défaut, ou dans un deck, qui les garde comptées comme "
        "possédées (D12) ; un emprunt (`in`) n'entre dans aucun rangement, et "
        "peut servir un deck à la place de proxies de la même impression (D19). "
        "404 si la personne, une impression, une langue, un rangement ou "
        "un deck n'existe pas ; 409 si un deck source est supprimé, si le deck "
        "servi par un emprunt est archivé, supprimé ou n'a pas assez de proxies "
        "de l'impression, si les "
        "exemplaires libres du rangement ou les exemplaires réels non prêtés de "
        "la ligne du deck ne suffisent pas, ou si une partie déjà enregistrée "
        "joue un deck source en championnat national, en Grand Prix ou en "
        "championnat continental pendant le prêt ; 422 pour « Moi », une date "
        "prévue ou un retour avant le prêt. Équivalent hors ligne : "
        "`loan.create` (`POST /sync`)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_loan(payload: LoanCreate, db: DbSession, user: CurrentUser):
    return loans.create_loan(db, user.id, payload)


@router.get(
    "/{loan_id}",
    response_model=LoanRead,
    operation_id="getLoan",
    summary="Lit un prêt",
    responses={**NOT_FOUND},
)
def get_loan(loan_id: PathId, db: DbSession, user: CurrentUser):
    return loans.get_loan(db, user.id, loan_id)


@router.patch(
    "/{loan_id}",
    response_model=LoanRead,
    operation_id="updateLoan",
    summary="Modifie un prêt",
    description=(
        "Modification partielle ; `due_on` et `notes` acceptent `null` pour "
        "effacer, le sens ne change pas. `lines`, s'il est fourni, remplace "
        "toutes les lignes, retours compris : c'est ainsi qu'on corrige un "
        "retour, ou qu'on fait servir un deck à un emprunt déjà saisi (D19). "
        "Mêmes refus que la création, sur l'état final ; ce qu'un emprunt cesse "
        "de tenir dans un deck y redevient proxy. Avec `lines`, `base_lines` "
        "(facultatif, D37, v2.5.1) donne l'état d'où `lines` a été calculé : "
        "seules les lignes que le client a changées sont réécrites, et 409, "
        "sans rien écrire, si l'une d'elles a changé ailleurs depuis. "
        "Équivalent hors ligne : `loan.update`."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def update_loan(
    loan_id: PathId, payload: LoanUpdate, db: DbSession, user: CurrentUser
):
    return loans.update_loan(db, user.id, loan_id, payload)


@router.delete(
    "/{loan_id}",
    status_code=204,
    operation_id="deleteLoan",
    summary="Supprime un prêt",
    description=(
        "Supprime le prêt, en cours ou rendu, ses lignes et ses retours (D11) : "
        "ce qu'il prélevait redevient libre, et une carte empruntée qui servait "
        "un deck y redevient un proxy (D19). Jamais refusé pour une règle. "
        "Équivalent hors ligne : `loan.delete`."
    ),
    responses={**NOT_FOUND, **FORBIDDEN_ORIGIN},
)
def delete_loan(loan_id: PathId, db: DbSession, user: CurrentUser, response: Response):
    loans.delete_loan(db, user.id, loan_id)
    return no_content(response)


@router.post(
    "/{loan_id}/retours",
    response_model=LoanRead,
    operation_id="returnLoan",
    summary="Rend tout ou partie d'un prêt",
    description=(
        "Ajoute un retour daté à chaque ligne désignée (impression et source, "
        "ou deck servi pour un emprunt), additionné au retour du même jour s'il "
        "existe (D6). Une carte empruntée rendue depuis un deck y redevient un "
        "proxy (D19). Un delta : rejoué "
        "en ligne, il compte deux fois ; par `/sync` (`loan.return`), la clé "
        "d'idempotence l'en empêche. 404 si le prêt n'a pas l'une des lignes ; "
        "409 au-delà de ce qui court encore ; 422 pour un retour avant le prêt."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def return_loan(
    loan_id: PathId, payload: LoanReturnCreate, db: DbSession, user: CurrentUser
):
    return loans.return_loan(db, user.id, loan_id, payload)
