"""Authentication: passwords and sessions (Lot 6, step A2).

Two families of functions, independent of the HTTP transport (the routers handle it,
`docs/lots/06-comptes/plan.md`):

* **passwords**: Argon2id hashing (`argon2-cffi`), costs of barrins-project (P1),
  overridable by environment variable; `dummy_verify` evens out the response time when
  the sign-in address matches no account;
* **sessions**: an opaque token (`secrets.token_urlsafe(32)`), of which only the SHA-256
  hash is stored (`AuthSession.token_hash`, D1); create, resolve, delete a session, and
  purge expired sessions.

Lot 12 (`docs/lots/12-consolidation/plan.md`, step B1): a session no longer has a fixed
deadline. It expires after `SESSION_IDLE_DAYS` days without use (14 by default) and at
the latest `SESSION_MAX_DAYS` days after signing in (90 by default); `renew_session`
extends it at most once a day (P10, A10). Added to this are changing the password from
the application, which closes the other sessions of the account (P2, A3), the list of
sessions and closing them one by one or all but the current one (P1), and the device
recorded at opening (`user_agent`, A2).

Nothing here reads a cookie or raises an `HTTPException`: that is the role of
`app.routers.common` (dependencies `current_session` / `current_user`) and of the routes
themselves. This module is also the one reused by `scripts/manage_accounts.py`, which
has no HTTP request at hand.
"""

import hashlib
import os
import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from email_validator import EmailNotValidError, validate_email
from sqlalchemy import delete, func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.models.account import (
    SESSION_LIFETIME,
    USER_AGENT_MAX_LENGTH,
    AuthSession,
    UserAccount,
)
from app.models.enums import Locale, UserRole
from app.schemas.account import SessionRead, UserUpdate, normalize_email
from app.services import catalog, inventories, players
from app.services.errors import ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import integrity_as_conflict

# ---------------------------------------------------------------------------
# Mots de passe (P1)
# ---------------------------------------------------------------------------


def _env_int(name: str, default: int) -> int:
    """Reads an integer from the environment; the default value otherwise.

    Called once, when the module loads (`_hasher` below): the Argon2 costs of a running
    process never change, unlike the rate of `app.services.rate_limit`, which a test may
    want to vary without restarting.
    """
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return int(raw)


ARGON2_MEMORY_COST_KIB = _env_int("ARGON2_MEMORY_COST_KIB", 65536)
ARGON2_TIME_COST = _env_int("ARGON2_TIME_COST", 3)
ARGON2_PARALLELISM = _env_int("ARGON2_PARALLELISM", 4)

# A single `PasswordHasher`, built once when the module loads: the costs are fixed for
# the life of the process (P1). `needs_rehash` lets them evolve, on each successful
# sign-in, without a data migration.
_hasher = PasswordHasher(
    memory_cost=ARGON2_MEMORY_COST_KIB,
    time_cost=ARGON2_TIME_COST,
    parallelism=ARGON2_PARALLELISM,
)


def hash_password(plain: str) -> str:
    """Argon2id hash of a plaintext password (string in PHC format)."""
    return _hasher.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    """Checks a password against its hash.

    Never raises: an invalid or malformed hash (including `!`, the unusable password of
    the legacy account, D6) simply returns `False`.
    """
    try:
        return _hasher.verify(hashed, plain)
    except (VerificationError, InvalidHashError):
        return False


def needs_rehash(hashed: str) -> bool:
    """True if `hashed` was produced with costs lower than the current ones (after an
    adjustment of `ARGON2_*`). Like `verify_password`, does not raise on an invalid
    hash: only called after a successful check, but defensive all the same.
    """
    try:
        return _hasher.check_needs_rehash(hashed)
    except InvalidHashError:
        return False


# Dummy hash, computed once when the module loads: `dummy_verify` runs Argon2 on a known
# input when the sign-in address matches no account, so that an unknown account and a
# wrong password cost the same response time (no sign-in oracle, P1).
_DUMMY_HASH = _hasher.hash("mot-de-passe-factice-pour-egaliser-le-temps")


def dummy_verify(plain: str) -> None:
    """Dummy check, to even out the response time (P1)."""
    try:
        _hasher.verify(_DUMMY_HASH, plain)
    except (VerificationError, InvalidHashError):
        pass


# ---------------------------------------------------------------------------
# Comptes
# ---------------------------------------------------------------------------


def create_account(
    db: Session,
    *,
    email: str,
    username: str,
    password: str,
    role: UserRole = UserRole.USER,
    locale: Locale | None = None,
) -> UserAccount:
    """Creates an account; 409 if the address or the name is already taken.

    `email` and `username` are assumed already validated and normalised by the caller
    (Pydantic schemas on the API side, `app.schemas.account`, or the same normalisation
    on the script side): this service only revalidates their uniqueness, never their
    shape. Also creates the “Moi” player (name = `username`, A1) and the “Non rangé”
    storage (Lot 14, A1). Preliminary check (precise message, email first as in
    barrins-project) then `integrity_as_conflict` as a safety net, for the race between
    two concurrent sign-ups.
    """
    existing_email = db.scalar(select(UserAccount).where(UserAccount.email == email))
    if existing_email is not None:
        raise ConflictError(
            f"The address {email!r} is already in use.",
            code="account_email_taken",
            email=email,
        )
    existing_username = db.scalar(
        select(UserAccount).where(UserAccount.username == username)
    )
    if existing_username is not None:
        raise ConflictError(
            f"The username {username!r} is already taken.",
            code="account_username_taken",
            username=username,
        )
    account = UserAccount(
        email=email,
        username=username,
        password_hash=hash_password(password),
        role=role,
        locale=locale,
    )
    db.add(account)
    # “Moi” is born with the account, in the same transaction (Lot 7, A1): never an
    # account without it, nor a “Moi” without an account.
    with integrity_as_conflict(
        db,
        ConflictError(
            "The address or the username is already taken.",
            code="account_identity_taken",
        ),
    ):
        db.flush()
        players.get_or_create_me(db, account.id, account.username)
        # Lot 14 (A1, A9): “Non rangé” is born with the account too.
        inventories.get_or_create_unsorted(db, account.id)
        db.commit()
    db.refresh(account)
    return account


def _login_email(value: str) -> str | None:
    """Canonical form of an address typed at sign-in, or `None` if it is not a valid
    address.

    Same normalisation as `EmailAddress` (`email-validator`, then `normalize_email`),
    without raising: a malformed address designates an account that cannot be found, not
    an invalid request.
    """
    try:
        parts = validate_email(value, check_deliverability=False)
    except EmailNotValidError:
        return None
    return normalize_email(parts.normalized)


def find_login_account(db: Session, login: str) -> UserAccount | None:
    """The account designated by the identifier typed at sign-in, or `None`.

    An entry that contains “@” is an address, since a username never contains one
    (`USERNAME_PATTERN`). Otherwise it is a name: first case sensitively, then case
    insensitively if it then designates a single account (a phone keyboard often puts an
    initial capital, and since name uniqueness is case sensitive, “Alice” and “alice”
    can coexist: in that case only the exact form signs in). Names are ASCII, so
    SQLite's `lower()` is enough.
    """
    if "@" in login:
        email = _login_email(login)
        if email is None:
            return None
        return db.scalar(select(UserAccount).where(UserAccount.email == email))
    exact = db.scalar(select(UserAccount).where(UserAccount.username == login))
    if exact is not None:
        return exact
    matches = db.scalars(
        select(UserAccount)
        .where(func.lower(UserAccount.username) == login.lower())
        .limit(2)
    ).all()
    return matches[0] if len(matches) == 1 else None


def authenticate(db: Session, *, login: str, password: str) -> UserAccount | None:
    """Checks an identifier (address or username) and a password; returns the account,
    or `None`.

    An unknown identifier and a wrong password both return `None`: it is up to the
    caller (the router) to produce the same 401 in both cases, without ever telling
    which. `dummy_verify` is only called in the first case, to even out the response
    time (P1). Upgrades the hash along the way (`needs_rehash`) if the costs have
    changed since.
    """
    account = find_login_account(db, login)
    if account is None:
        dummy_verify(password)
        return None
    if not verify_password(password, account.password_hash):
        return None
    if needs_rehash(account.password_hash):
        account.password_hash = hash_password(password)
        db.add(account)
        db.commit()
    return account


def set_password(db: Session, account: UserAccount, password: str) -> None:
    """Changes the password of an account and revokes all its sessions.

    A single transaction: the new secret and the revocation take effect together, or not
    at all (`scripts/manage_accounts.py set-password`).
    """
    account.password_hash = hash_password(password)
    db.add(account)
    db.execute(delete(AuthSession).where(AuthSession.user_id == account.id))
    db.commit()


WRONG_CURRENT_PASSWORD = "The current password is wrong."


def change_password(
    db: Session,
    account: UserAccount,
    *,
    current_password: str,
    new_password: str,
    keep_session_id: int,
) -> None:
    """Changes the password from the application (`POST /moi/mot-de-passe`).

    Checks the current one, sets the new one and closes all the sessions of the account
    **except** `keep_session_id`, that of the request (P2): one stays signed in where
    the secret has just been changed, the other devices will have to sign in again
    (their queue waits unharmed, Lot 6). A single transaction, like `set_password`,
    which stays that of the script and closes everything.

    A wrong current password raises `InvalidRequestError` (422), never a 401: the client
    reads a 401 as a lost session (A1). The new password has already passed the sign-up
    rule in the schema (`NewPassword`).
    """
    if not verify_password(current_password, account.password_hash):
        raise InvalidRequestError(
            WRONG_CURRENT_PASSWORD,
            code="current_password_wrong",
            loc=("body", "current_password"),
        )
    account.password_hash = hash_password(new_password)
    db.add(account)
    db.execute(
        delete(AuthSession).where(
            AuthSession.user_id == account.id,
            AuthSession.id != keep_session_id,
        )
    )
    db.commit()


def update_account(
    db: Session, account: UserAccount, changes: UserUpdate
) -> UserAccount:
    """Applies `PATCH /moi` (v1.2.2, A10): only the fields sent.

    `display_name` arrives already trimmed, and null if it was empty (`UserUpdate`). No
    write lock: a single row, of the session's account only, and no invariant across
    several rows. The name touches no existing report; it will go into the next version
    cut (A11).
    """
    for name, value in changes.model_dump(exclude_unset=True).items():
        setattr(account, name, value)
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


def set_locale(db: Session, account: UserAccount, locale: Locale) -> UserAccount:
    """Stores the interface language of an account.

    Shared by `PUT /moi/langue` and the `account.set_locale` sync operation. The
    last write received wins; storing the current value again writes nothing.
    """
    if account.locale is not locale:
        account.locale = locale
        db.commit()
        db.refresh(account)
    return account


def set_card_language(
    db: Session, account: UserAccount, language_code: str
) -> UserAccount:
    """Stores the default card language of an account, shared like `set_locale`."""
    code = catalog.get_language(db, language_code).code
    if account.card_language != code:
        account.card_language = code
        db.commit()
        db.refresh(account)
    return account


def set_scan_sharing(db: Session, account: UserAccount, enabled: bool) -> UserAccount:
    """Stores whether the scanned photos of an account may join the study set, shared
    like `set_locale`. Applies to the scans validated from then on."""
    if account.scan_sharing is not enabled:
        account.scan_sharing = enabled
        db.commit()
        db.refresh(account)
    return account


# ---------------------------------------------------------------------------
# Sessions (D1)
# ---------------------------------------------------------------------------

_TOKEN_BYTES = 32


def naive_utcnow() -> datetime:
    """**Naive** UTC instant, in the same storage convention as the model's date-time
    columns (`app.models.types.UtcDateTime`): comparing a value read back (naive)
    directly with an *aware* instant would raise a `TypeError`.

    The only clock of sessions, here as in `app.routers.common` (`Max-Age` of the
    cookie): a test simulates time by replacing this single function.
    """
    return datetime.now(UTC).replace(tzinfo=None)


# --- Durations (Lot 12, P10, A10) -------------------------------------------

DEFAULT_SESSION_IDLE_DAYS = SESSION_LIFETIME.days
"""Days without use after which a session expires (14)."""

DEFAULT_SESSION_MAX_DAYS = 90
"""Days after signing in beyond which a session expires, even if used every day (“three
months at most”, P10).
"""

SESSION_RENEWAL_INTERVAL = timedelta(hours=24)
"""Minimum gap between two renewals of a same session: an authenticated request writes
at most once a day per session (A10).
"""

RENEWAL_BUSY_TIMEOUT_MS = 250
"""Wait for the write lock granted to the renewal, in milliseconds, instead of the
driver's 5 s: if a `/sync` batch holds the database, a read must not wait for a write
that can be done the next day (A10).
"""


class SessionSettingsError(RuntimeError):
    """`SESSION_IDLE_DAYS` or `SESSION_MAX_DAYS` badly set: the API refuses to start
    (`app.main`, lifespan), as against a database that is behind.
    """


def _env_days(name: str, default: int) -> int:
    """Number of days read from the environment, on each call (a test can vary it
    without restarting, like the rates of `rate_limit`).
    """
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError:
        raise SessionSettingsError(
            f"{name} must be a whole number of days, not {raw!r}."
        ) from None
    if value < 1:
        raise SessionSettingsError(f"{name} must be at least 1 day, not {value}.")
    return value


def session_idle() -> timedelta:
    """Duration without use after which a session expires, and initial duration of a new
    session (`SESSION_IDLE_DAYS`).
    """
    return timedelta(days=_env_days("SESSION_IDLE_DAYS", DEFAULT_SESSION_IDLE_DAYS))


def session_max() -> timedelta:
    """Maximum lifetime of a session, counted from signing in (`SESSION_MAX_DAYS`)."""
    return timedelta(days=_env_days("SESSION_MAX_DAYS", DEFAULT_SESSION_MAX_DAYS))


def check_session_settings() -> None:
    """Raises `SessionSettingsError` if the durations are unreadable or if the duration
    without use exceeds the limit: a new session would then be born beyond its own
    limit. Called when the API starts.
    """
    idle, maximum = session_idle(), session_max()
    if idle > maximum:
        raise SessionSettingsError(
            f"SESSION_IDLE_DAYS ({idle.days}) exceeds SESSION_MAX_DAYS "
            f"({maximum.days}): a session would expire after its limit."
        )


# --- Appareil (Lot 12, A2) --------------------------------------------------


def clean_user_agent(raw: str | None) -> str | None:
    """`User-Agent` ready to be stored in `auth_session.user_agent`.

    Non-printable characters (control, format, line separators) are removed, edge spaces
    trimmed, the whole cut to `USER_AGENT_MAX_LENGTH`. A missing or empty header returns
    `None` (“unknown device”). The header can be forged: it helps recognise a session,
    it proves nothing.
    """
    if raw is None:
        return None
    printable = "".join(char for char in raw if char.isprintable())
    cleaned = printable.strip()[:USER_AGENT_MAX_LENGTH].rstrip()
    return cleaned or None


def generate_session_token() -> str:
    """Opaque session token: 32 random bytes, base64url encoded."""
    return secrets.token_urlsafe(_TOKEN_BYTES)


def hash_session_token(token: str) -> str:
    """SHA-256 hash of a session token, hexadecimal.

    Plain SHA-256 and not Argon2: the token has 256 bits of entropy, a slow hash would
    protect from nothing and cost memory on every authenticated request (P1).
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def purge_expired_sessions(db: Session, user_id: int | None = None) -> int:
    """Deletes expired sessions (of one account, or of all), returns the number of rows
    deleted. Called when an account signs in, and by the CLI command `purge-sessions`
    (without `user_id`, for the whole database).
    """
    stmt = delete(AuthSession).where(AuthSession.expires_at <= naive_utcnow())
    if user_id is not None:
        stmt = stmt.where(AuthSession.user_id == user_id)
    result = db.execute(stmt)
    db.commit()
    return result.rowcount or 0


def create_session(
    db: Session, user: UserAccount, *, user_agent: str | None = None
) -> tuple[AuthSession, str]:
    """Opens a session for `user`: first purges its expired sessions, then sets the
    initial deadline, `session_idle()` (14 days by default), which use will push back
    (`renew_session`). `user_agent` is the raw header of the sign-in or sign-up
    request, cleaned here (`clean_user_agent`). Returns the row and the plaintext
    token: this is the only time it exists anywhere but with the client, long enough
    to set it as a cookie.
    """
    purge_expired_sessions(db, user.id)
    token = generate_session_token()
    created_at = naive_utcnow()
    session = AuthSession(
        user_id=user.id,
        token_hash=hash_session_token(token),
        created_at=created_at,
        expires_at=created_at + min(session_idle(), session_max()),
        user_agent=clean_user_agent(user_agent),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session, token


def resolve_session(db: Session, token: str) -> AuthSession | None:
    """Resolves a token into a valid session, or `None` (unknown or expired).

    A session found but expired is deleted along the way (lazy purge): it must never
    validate again, and is not worth waiting for the next sign-in or the next
    `purge-sessions` to disappear.
    """
    token_hash = hash_session_token(token)
    session = db.scalar(select(AuthSession).where(AuthSession.token_hash == token_hash))
    if session is None:
        return None
    if session.expires_at <= naive_utcnow():
        db.delete(session)
        db.commit()
        return None
    return session


@contextmanager
def _short_busy_timeout(db: Session) -> Iterator[None]:
    """Lowers the SQLite lock timeout for the duration of a block, on the connection of
    `db`, then restores it.

    The `PRAGMA` goes through the driver's connection, not through SQLAlchemy: it must
    be possible to restore it even when the write has just failed and the session's
    transaction awaits its `rollback()`. The block closes before this `rollback()` or
    `commit()`, while the connection is still held by the session and not returned to
    the pool.
    """
    connection = db.connection()
    if connection.dialect.name != "sqlite":
        yield
        return
    driver_connection = connection.connection.dbapi_connection
    previous = int(driver_connection.execute("PRAGMA busy_timeout").fetchone()[0])
    driver_connection.execute(f"PRAGMA busy_timeout = {RENEWAL_BUSY_TIMEOUT_MS:d}")
    try:
        yield
    finally:
        driver_connection.execute(f"PRAGMA busy_timeout = {previous:d}")


def renew_session(db: Session, session: AuthSession) -> bool:
    """Extends a resolved session, at most once a day (A10).

    Nothing if the last recorded use (`last_used_at`, or `created_at` failing that,
    which renews a session from before Lot 12 on its first request) is less than
    `SESSION_RENEWAL_INTERVAL` old. Otherwise: `last_used_at` = now, `expires_at` = now
    + `session_idle()`, without ever exceeding `created_at` + `session_max()`. The token
    does not change. Returns `True` if the deadline was written, so that the caller sets
    the cookie again with the remaining duration.

    Never makes the request fail: a short transaction, before the body of the route,
    with a lowered lock wait (`RENEWAL_BUSY_TIMEOUT_MS`). If the database is held (a
    `/sync` batch), the renewal is skipped and will be tried again on the next request.
    Called from the session dependency, it is committed before `/sync` takes its lock,
    never inside it.
    """
    now = naive_utcnow()
    last_used = session.last_used_at or session.created_at
    if now - last_used < SESSION_RENEWAL_INTERVAL:
        return False
    session.last_used_at = now
    session.expires_at = min(now + session_idle(), session.created_at + session_max())
    try:
        with _short_busy_timeout(db):
            db.flush()
        db.commit()
    except OperationalError:
        db.rollback()
        return False
    return True


def delete_session(db: Session, token: str) -> None:
    """Deletes the session matching this token, if it exists.

    Idempotent by construction: an unknown token deletes nothing and does not raise
    (`POST /deconnexion` returns 204 in every case).
    """
    token_hash = hash_session_token(token)
    db.execute(delete(AuthSession).where(AuthSession.token_hash == token_hash))
    db.commit()


def revoke_all_sessions(db: Session, user_id: int) -> int:
    """Deletes all the sessions of an account; returns the number deleted
    (`scripts/manage_accounts.py revoke-sessions`).
    """
    result = db.execute(delete(AuthSession).where(AuthSession.user_id == user_id))
    db.commit()
    return result.rowcount or 0


# ---------------------------------------------------------------------------
# Sessions of the account, seen from the application (Lot 12, P1)
# ---------------------------------------------------------------------------

CURRENT_SESSION_CONFLICT = (
    "This session is the one of the request: close it by signing out."
)


def list_sessions(db: Session, current: AuthSession) -> list[SessionRead]:
    """Unexpired sessions of the account of `current` (`GET /moi/sessions`).

    The session of the request first (`current`), then by last use, most recent first,
    opening and identifier breaking ties next. A NULL `last_used_at` reads as
    `created_at` (A2).
    """
    rows = db.scalars(
        select(AuthSession).where(
            AuthSession.user_id == current.user_id,
            AuthSession.expires_at > naive_utcnow(),
        )
    ).all()
    items = [
        SessionRead(
            id=row.id,
            created_at=row.created_at,
            last_used_at=row.last_used_at or row.created_at,
            expires_at=row.expires_at,
            user_agent=row.user_agent,
            current=row.id == current.id,
        )
        for row in rows
    ]
    items.sort(
        key=lambda item: (item.current, item.last_used_at, item.created_at, item.id),
        reverse=True,
    )
    return items


def revoke_session(db: Session, current: AuthSession, session_id: int) -> None:
    """Closes another session of the account (`DELETE /moi/sessions/{id}`).

    409 for the session of the request: it is closed by signing out, the only path that
    purges the account's local database (A1). 404, with the same message, for an
    unknown, expired or another account's session.
    """
    if session_id == current.id:
        raise ConflictError(
            CURRENT_SESSION_CONFLICT, code="session_current_not_revocable"
        )
    target = db.scalar(
        select(AuthSession).where(
            AuthSession.id == session_id,
            AuthSession.user_id == current.user_id,
            AuthSession.expires_at > naive_utcnow(),
        )
    )
    if target is None:
        raise NotFoundError(
            f"Session {session_id} not found.",
            code="session_not_found",
            session_id=session_id,
        )
    db.delete(target)
    db.commit()


def revoke_other_sessions(db: Session, current: AuthSession) -> int:
    """Closes all the sessions of the account except the one of the request (`DELETE
    /moi/sessions`); returns the number of sessions closed.
    """
    result = db.execute(
        delete(AuthSession).where(
            AuthSession.user_id == current.user_id,
            AuthSession.id != current.id,
        )
    )
    db.commit()
    return result.rowcount or 0
