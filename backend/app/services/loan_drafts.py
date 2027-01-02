"""Loans being prepared: `/prets/preparations` and `loan_draft.*` (Lot 23, D15, D26).

**Step A1: stubs.** The routes and `/sync` already call these functions, which raise
`NotImplementedError` until step B1. The design, the order of the checks and the cases
are in `docs/lots/23-scan-decks-prets/plan.md` ("Design decisions (A1)", "Cases").

A prepared loan is a header without cards: its cards are the waiting scans whose target
it is. The first one confirmed creates the loan (`app.services.scans`), which keeps the
identifier in `loan.draft_id`, and deletes the draft.
"""

from sqlalchemy.orm import Session

from app.schemas.loan import LoanDraftRead, LoanDraftWrite

PENDING_B1 = "Scan for decks and loans: service of step B1 (Lot 23)."


def list_drafts(db: Session, user_id: int) -> list[LoanDraftRead]:
    """The loans being prepared of the account, the most recent first."""
    raise NotImplementedError(PENDING_B1)


def save_draft(
    db: Session,
    user_id: int,
    draft_id: str,
    payload: LoanDraftWrite,
    *,
    allow_client_ref: bool = False,
) -> LoanDraftRead:
    """Creates or rewrites a draft. Checks, before any write:

    1. no loan of the account comes from it (`loan.draft_id`): 409,
       `loan_draft_confirmed`;
    2. the person: 404, `unresolved_client_ref`, 422 for an online `client_ref` and for
       "Moi", like `loans.create_loan`;
    3. `due_on` before `lent_on`: 422, `loan_due_before_lent`.
    """
    raise NotImplementedError(PENDING_B1)


def delete_draft(db: Session, user_id: int, draft_id: str) -> None:
    """Deletes a draft and its waiting scans (`ON DELETE CASCADE`); the caller then
    calls `scans.sweep` for the photos. An unknown draft, or one that became a loan,
    changes nothing."""
    raise NotImplementedError(PENDING_B1)
