"""Test helpers for authentication (Lot 6), reusable by step A3.

Two levels:

* `make_account`: an account written directly in the database, for a test that only
  needs an existing account (no `POST /inscription`);
* `log_in` / `authenticated_api`: open a session through the API, so that a test
  takes the same path as a real client: the cookie set by `POST /connexion` lands in
  the `TestClient`'s cookie jar, which sends it back on every following request.

For a **two-account** test (isolation, step A3), use `api_client_factory`
(`tests/conftest.py`) to get two distinct `TestClient`s on the same throwaway
database, then call `authenticated_api` once per client: a single `TestClient` cannot
hold two sessions at once (a single cookie jar).
"""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.account import UserAccount
from app.models.enums import UserRole
from app.services import auth as auth_service

DEFAULT_PASSWORD = "Sup3r-Secret-1!"


def make_account(
    db: Session,
    email: str = "joueur@example.com",
    username: str = "joueur",
    password: str = DEFAULT_PASSWORD,
    role: UserRole = UserRole.USER,
) -> UserAccount:
    """Account created directly in the database, password hashed as at sign-up."""
    account = UserAccount(
        email=email,
        username=username,
        password_hash=auth_service.hash_password(password),
        role=role,
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


def log_in(api: TestClient, email: str, password: str = DEFAULT_PASSWORD):
    """Opens a session through the API. The returned cookie lands in the cookie jar of
    `api`, which will send it back on every following request.
    """
    response = api.post(
        "/connexion", json={"identifier": email, "password": password}
    )
    response.raise_for_status()
    return response


def authenticated_api(
    api: TestClient,
    db: Session,
    email: str = "joueur@example.com",
    username: str = "joueur",
    password: str = DEFAULT_PASSWORD,
    role: UserRole = UserRole.USER,
) -> tuple[TestClient, UserAccount]:
    """Creates an account and opens its session on `api`.

    Returns `api` (now authenticated for every following request) and the created
    account, for tests that also want to check its identifier.
    """
    account = make_account(
        db, email=email, username=username, password=password, role=role
    )
    log_in(api, email, password)
    return api, account
