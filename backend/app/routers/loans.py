"""Card loans: `/prets` (Lot 14b, v2.5, A1).

With a session and scoped to the account, on the pattern of `/inventaires`: the loan of
another account returns 404, with the message of an unknown identifier. Each write has
its `/sync` equivalent (`loan.create`, `loan.update`, `loan.return`, `loan.delete`),
which the client always uses; the routes serve the rule “`/sync` only refuses what the
route would have refused” and the tests.

The six routes have been in the contract since step A1 and served since step B1. Step A2
(D19) adds no route: a borrowed card goes into a deck through `createLoan` or
`updateLoan`, and is returned from its deck line through `returnLoan`.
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
    summary="List the loans",
    description=(
        "All the loans of the account, running and returned, lines and returns "
        "included: outgoing loans (`out`) then borrowed ones (`in`), and in each "
        "direction those still running before those returned, by loan date, most "
        "recent first."
    ),
)
def list_loans(db: DbSession, user: CurrentUser):
    return loans.list_loans(db, user.id)


@router.post(
    "",
    response_model=LoanRead,
    status_code=201,
    operation_id="createLoan",
    summary="Create a loan",
    description=(
        "An outgoing loan (`out`) takes its cards from a storage, “Non rangé” by "
        "default, or from a deck, which keeps counting them as owned (D12); a "
        "borrowed loan (`in`) goes into no storage, and can serve a deck in place of "
        "proxies of the same printing (D19). 404 if the person, a printing, a "
        "language, a storage or a deck does not exist; 409 if a source deck is "
        "deleted, if the deck served by a borrowed loan is archived, deleted or does "
        "not have enough proxies of the printing, if the available copies of the "
        "storage or the real unlent copies of the deck line are not enough, or if a "
        "game already recorded plays a source deck in a national championship, a "
        "Grand Prix or a continental championship during the loan; 422 for “Moi”, an "
        "expected date or a return before the loan. Offline equivalent: `loan.create` "
        "(`POST /sync`)."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_loan(payload: LoanCreate, db: DbSession, user: CurrentUser):
    return loans.create_loan(db, user.id, payload)


@router.get(
    "/{loan_id}",
    response_model=LoanRead,
    operation_id="getLoan",
    summary="Read a loan",
    responses={**NOT_FOUND},
)
def get_loan(loan_id: PathId, db: DbSession, user: CurrentUser):
    return loans.get_loan(db, user.id, loan_id)


@router.patch(
    "/{loan_id}",
    response_model=LoanRead,
    operation_id="updateLoan",
    summary="Change a loan",
    description=(
        "Partial update; `due_on` and `notes` accept `null` to clear, the direction "
        "does not change. `lines`, if given, replaces all the lines, returns "
        "included: this is how a return is corrected, or how an already recorded "
        "borrowed loan is made to serve a deck (D19). Same refusals as at creation, "
        "on the final state; what a borrowed loan stops holding in a deck becomes a "
        "proxy again there. With `lines`, `base_lines` (optional, D37, v2.5.1) gives "
        "the state from which `lines` was computed: only the lines the client changed "
        "are rewritten, and 409, without writing anything, if one of them has changed "
        "elsewhere since. Offline equivalent: `loan.update`."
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
    summary="Delete a loan",
    description=(
        "Deletes the loan, running or returned, its lines and its returns (D11): what "
        "it drew becomes available again, and a borrowed card that served a deck "
        "becomes a proxy again there (D19). Never refused for a rule. Offline "
        "equivalent: `loan.delete`."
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
    summary="Return all or part of a loan",
    description=(
        "Adds a dated return to each designated line (printing and source, or served "
        "deck for a borrowed loan), added to the return of the same day if there is "
        "one (D6). A borrowed card returned from a deck becomes a proxy again there "
        "(D19). A delta: replayed online, it counts twice; through `/sync` "
        "(`loan.return`), the idempotency key prevents that. 404 if the loan lacks "
        "one of the lines; 409 beyond what is still out; 422 for a return before the "
        "loan."
    ),
    responses={**NOT_FOUND, **CONFLICT, **FORBIDDEN_ORIGIN},
)
def return_loan(
    loan_id: PathId, payload: LoanReturnCreate, db: DbSession, user: CurrentUser
):
    return loans.return_loan(db, user.id, loan_id, payload)
