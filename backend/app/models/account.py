"""Accounts and sessions (Lot 6, `docs/lots/06-comptes/plan.md`).

Two tables, which is all the pilot needs to leave single-user mode:

1. `UserAccount` — an account. The email address is the sign-in identifier, the
   username a public handle; both are unique. No address verification and no
   deactivation: no email is ever sent (P2), and deleting or suspending an account is
   out of the lot.
2. `AuthSession` — a session opened by a sign-in. The browser holds the token in an
   `HttpOnly` cookie; the database only keeps its SHA-256 hash. Revoking means
   deleting the row (D1).

All private data carries a `user_id` pointing to `user_account.id` (see `collection`,
`play`, `reference.Venue`, `sync`). These foreign keys have **no** `ON DELETE`:
deleting an account, once possible, will go through an explicit service, not through
a cascade that would silently empty a collection. Only sessions follow their account
by cascade: they are worth nothing without it.

**The legacy account** (D6) has the identifier `LEGACY_ACCOUNT_ID`: the revision that
creates these tables inserts it, and the next one attaches to it all the data from
before Lot 6. Its stored password, `UNUSABLE_PASSWORD_HASH`, is not an Argon2 hash:
verification always fails, and nobody can sign in to it until the script
`manage_accounts.py claim-legacy` has set a real secret.
"""

from datetime import datetime, timedelta

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, utcnow
from app.models.enums import Locale, UserRole, enum_column
from app.models.types import UtcDateTime

LEGACY_ACCOUNT_ID = 1
"""Identifier of the legacy account, owner of the data from before Lot 6."""

LEGACY_USERNAME = "compte-historique"
LEGACY_EMAIL = "compte-historique@gurchon-hall.invalid"
"""Temporary address of the legacy account. The `.invalid` domain is reserved (RFC
2606): it cannot belong to anyone, and `email-validator` rejects it at sign-up, so
the address can be neither taken nor typed through the API.
"""

UNUSABLE_PASSWORD_HASH = "!"
"""Value of an unusable password: not an Argon2 PHC string, so no verification succeeds
against it (`verify_password` returns `False`).
"""

EMAIL_MAX_LENGTH = 320
"""Cap of an address: 64 characters of local part, `@`, 255 of domain. `email-validator`
is stricter (254 in total); the column keeps the historical bound, the wider one.
"""

USERNAME_MAX_LENGTH = 32
PASSWORD_HASH_MAX_LENGTH = 255
"""An Argon2id PHC string is about a hundred characters long with Barrin's costs; 255
leaves room for longer costs or salt.
"""

TOKEN_HASH_LENGTH = 64
"""SHA-256 in hexadecimal."""

SESSION_LIFETIME = timedelta(days=14)
"""Default initial lifetime of a session, and unused duration after which it expires
(Lot 12, P10 and A10 of `docs/lots/12-consolidation/plan.md`).

In Lot 6 (D1, P3) it was a **fixed** expiry, never pushed back. Since Lot 12, use
extends it at most once a day, up to a cap counted from sign-in (90 days); both
durations are set by `SESSION_IDLE_DAYS` and `SESSION_MAX_DAYS`, read by
`app.services.auth`, of which this constant is only the default value of the first.
"""

DISPLAY_NAME_MAX_LENGTH = 64
"""Cap of `user_account.display_name` (v1.2.2, R19, A9), once trimmed."""

USER_AGENT_MAX_LENGTH = 256
"""Cap of `auth_session.user_agent` (Lot 12, A2): the header is cut to this length
before being written. A common `User-Agent` is 100 to 200 characters long; beyond
that, the end no longer helps recognise the device.
"""


class UserAccount(Base, TimestampMixin):
    """An account.

    `email` is stored **normalised** (trimmed, the whole address lower-cased): it is
    the form produced by the input schema (`app.schemas.account.normalize_email`), on
    write as on lookup, so that `A@x.fr` and `a@x.fr` designate the same account.
    Uniqueness applies to this form. `username`, on the other hand, keeps the typed
    case: it is a displayed name, and its uniqueness is case-sensitive as in Barrin.

    `display_name` (v1.2.2, R19, A9 of `docs/lots/13c-retours-usage/plan.md`) is the
    name the user chooses to sign their line in a tournament report, frozen in the
    snapshot of each version (`ReportSnapshot.my_display_name`). Nullable, neither
    unique nor indexed; never blank, as the input schema trims the input and turns an
    empty one into NULL. It is not the address book's "Moi", a renamable player of
    Lot 7.
    """

    __tablename__ = "user_account"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH), unique=True)
    username: Mapped[str] = mapped_column(String(USERNAME_MAX_LENGTH), unique=True)
    password_hash: Mapped[str] = mapped_column(String(PASSWORD_HASH_MAX_LENGTH))
    # Closed enum carried by a named CHECK, like the others. `server_default` on top of
    # the Python default: a row inserted outside the ORM (script, hand-written SQL) gets
    # the least privileged role, never `admin` by accident.
    role: Mapped[UserRole] = mapped_column(
        enum_column(UserRole, "user_role"),
        default=UserRole.USER,
        server_default=UserRole.USER.value,
    )
    # v1.2.2, R19: added at the end of the table by `ADD COLUMN`.
    display_name: Mapped[str | None] = mapped_column(String(DISPLAY_NAME_MAX_LENGTH))
    # R24: interface language, NULL until the user chooses one. Never set by the
    # server on its own: NULL and `en` are different answers.
    locale: Mapped[Locale | None] = mapped_column(enum_column(Locale, "locale"))
    # R24: card language preselected when nothing the account owns decides. NULL
    # until chosen; clients then propose English.
    card_language: Mapped[str | None] = mapped_column(ForeignKey("language.code"))
    # Lot 22, R25: whether scanned photos may join the study set. NULL until the
    # account has answered the message that asks, and NULL shares nothing.
    scan_sharing: Mapped[bool | None] = mapped_column()

    sessions: Mapped[list[AuthSession]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class AuthSession(Base):
    """A session opened by a successful sign-in.

    `token_hash` is the lookup key: the server hashes the token received in the
    cookie and looks for the row. The token itself is never stored: a copy of the
    database (backup, attachment) gives no usable session. Plain SHA-256 and not
    Argon2: the token has 256 bits of entropy, a slow hash would protect against
    nothing (P1).

    No `revoked_at`: revoking means deleting the row. Expired sessions are of no
    further use; they are purged when the account signs in and by the account
    management script.

    Two columns from Lot 12 (R15, P1 and A2 of `docs/lots/12-consolidation/plan.md`),
    nullable, to recognise a session in the list of the Account screen:

    * `user_agent`, the `User-Agent` header of the sign-in or sign-up that opened the
      session, cut to `USER_AGENT_MAX_LENGTH` and stripped of control characters.
      NULL for a session opened before the lot, or by a client that does not send the
      header ("unknown device"). The client derives a readable label from it; no IP
      address is kept;
    * `last_used_at`, the last use recorded, to the day: session renewal (A10) writes
      it at most once a day. NULL reads as `created_at`, so existing sessions have
      nothing to convert.
    """

    __tablename__ = "auth_session"
    __table_args__ = (
        CheckConstraint("expires_at > created_at", name="expires_after_creation"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("user_account.id", ondelete="CASCADE"),
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(String(TOKEN_HASH_LENGTH), unique=True)
    created_at: Mapped[datetime] = mapped_column(UtcDateTime(), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UtcDateTime())
    # Lot 12, R15: added at the end of the table by `ADD COLUMN`, in this order.
    user_agent: Mapped[str | None] = mapped_column(String(USER_AGENT_MAX_LENGTH))
    last_used_at: Mapped[datetime | None] = mapped_column(UtcDateTime())

    user: Mapped[UserAccount] = relationship(back_populates="sessions")
