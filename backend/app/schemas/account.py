"""Schemas of accounts and authentication (Lot 6).

Four routes consume them (`docs/lots/06-comptes/plan.md`, "Contrat d'API"): `POST
/inscription` (`UserSignUp` → `UserRead`), `POST /connexion` (`UserLogIn` →
`UserRead`), `POST /deconnexion` (no body) and `GET /moi` (→ `UserRead`). No token
and no hash appears in a body: the session token only travels in the `Set-Cookie`
header. Since v1.2.2, `PATCH /moi` (`UserUpdate` → `UserRead`) sets the display name.

The input rules are those of barrins-project
(`apps/barrins_identity/app/schemas/auth.py`), with two differences, both deliberate:

* a **maximum length** of the password (`PASSWORD_MAX_LENGTH`), which Barrin does not
  have: without it, a password of several megabytes would run Argon2 on an outsized
  input before any refusal;
* the email address is **normalised to lower case** (`normalize_email`), where Barrin
  keeps it as `email-validator` returns it (domain lower-cased, local part intact).

These functions and types also serve the script `scripts/manage_accounts.py`: a
password set from the command line obeys the same rule as the API, and an address is
normalised there the same way.
"""

import re
import unicodedata
from datetime import datetime
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    EmailStr,
    Field,
    StringConstraints,
    model_validator,
)

from app.models.account import (
    DISPLAY_NAME_MAX_LENGTH,
    EMAIL_MAX_LENGTH,
    USERNAME_MAX_LENGTH,
)
from app.models.enums import Locale, UserRole
from app.schemas.base import ReadModel, RequiredText, WriteModel

# ---------------------------------------------------------------------------
# Password
# ---------------------------------------------------------------------------

PASSWORD_PATTERN = re.compile(
    r"^(?=.*[a-z])"  # at least one lower-case letter
    r"(?=.*[A-Z])"  # at least one upper-case letter
    r"(?=.*\d)"  # at least one digit
    r"(?=.*[^\w\s])"  # at least one symbol (`_` is not one: it is in \w)
    r".{12,}$"
)
"""Barrin's complexity rule, identical (P1).

Pydantic v2's Rust engine does not know lookaheads: the pattern is **exposed** in the
OpenAPI schema (`json_schema_extra`) so that the client can reuse it, but it is
**applied** by `AfterValidator`, on the Python side.
"""

PASSWORD_MIN_LENGTH = 12
PASSWORD_MAX_LENGTH = 128
"""Cap of a password, in characters (Lot 6, "Bornes").

128 leaves plenty of room for a passphrase or the output of a password manager (the
longest generate 64 to 100 characters), and bounds Argon2's work to a few hundred
bytes. Checked by Pydantic **before** the complexity rule and before any hashing: an
outsized input is refused with 422 without having cost more than a length measure.
"""

PASSWORD_RULE = (
    "At least 12 characters, including a lower-case letter, an upper-case letter, a "
    "digit and "
    "a symbol; 128 at most."
)


def check_password_complexity(value: str) -> str:
    """Applies the complexity rule; raises `ValueError` otherwise.

    Public for the account management script, which reuses it as is. The password is
    neither trimmed nor normalised: what is typed is what is hashed.
    """
    if not PASSWORD_PATTERN.fullmatch(value):
        raise ValueError(PASSWORD_RULE)
    return value


NewPassword = Annotated[
    str,
    Field(
        min_length=PASSWORD_MIN_LENGTH,
        max_length=PASSWORD_MAX_LENGTH,
        json_schema_extra={"pattern": PASSWORD_PATTERN.pattern},
        description=PASSWORD_RULE,
    ),
    AfterValidator(check_password_complexity),
]
"""Chosen password (sign-up, and later password change)."""

SubmittedPassword = Annotated[
    str,
    Field(
        min_length=1,
        max_length=PASSWORD_MAX_LENGTH,
        description=(
            "Account password, as is. Only the length is bounded: "
            "the complexity rule only applies when choosing a password."
        ),
    ),
]
"""Password submitted at sign-in.

Deliberately without a complexity rule: a secret set under an older rule (or from the
command line) must stay usable, and refusing with 422 what is only a wrong password
would distinguish two failures that sign-in must merge into a single 401.
"""

# ---------------------------------------------------------------------------
# Username
# ---------------------------------------------------------------------------

USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_-]{3,32}$")
"""Barrin's pattern (`USERNAME_PATTERN`): without lookaround, hence applied directly by
`Field(pattern=...)`.
"""

USERNAME_RULE = (
    "3 to 32 characters: unaccented letters, digits, hyphen or underscore."
)

Username = Annotated[
    str,
    Field(
        pattern=USERNAME_PATTERN.pattern,
        min_length=3,
        max_length=USERNAME_MAX_LENGTH,
        description=USERNAME_RULE,
    ),
]
"""Username. Its case is kept and uniqueness is case-sensitive, as in Barrin: it is a
displayed name. It also serves to sign in, in place of the address, since the fix
that followed v1.1.0 (`UserLogIn`).
"""

# ---------------------------------------------------------------------------
# Adresse e-mail
# ---------------------------------------------------------------------------


def normalize_email(value: str) -> str:
    """Canonical form of an address, on write as on lookup.

    Rule adopted (interpretation point 4 of the brief): **the whole address in lower
    case**, local part included, after `email-validator`'s normalisation (surrounding
    spaces removed, domain lower-cased and converted, local part in NFC). `A@x.fr`
    and `a@x.fr` therefore designate the same account.

    RFC 5321 lets a server distinguish the case of the local part, but no common
    provider does, and the address only serves here to sign in: it is never used to
    write (no email is sent, P2). The opposite risk is concrete (two accounts for the
    same person, or a refused sign-in over a capital letter), hence this choice.
    `str.lower()` and not `casefold()`: `casefold` rewrites some letters ("ß" becomes
    "ss"), which would change the address instead of only its case.

    Without a database constraint: SQLite's `lower()` only knows ASCII and would
    wrongly refuse an accented address already normalised by Python. Normalisation is
    therefore the business of this module, which the API (schemas below) and the
    account management script both apply.
    """
    return value.strip().lower()


EmailAddress = Annotated[
    EmailStr,
    Field(
        max_length=EMAIL_MAX_LENGTH,
        description=(
            "Email address, sign-in identifier. Compared ignoring "
            "case: the server converts it to lower case."
        ),
    ),
    AfterValidator(normalize_email),
]
"""Address as typed: validated by `email-validator` (without DNS resolution), bounded to
320 characters, then normalised. Reserved domains (`.invalid`, `.test`, `localhost`…)
are refused: this is what makes the address of the legacy account impossible to take
through sign-up.
"""


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class UserSignUp(WriteModel):
    """Body of `POST /inscription`.

    No `role` field: the server sets `user` itself (P2), and `extra="forbid"`
    (inherited from `WriteModel`) turns a sent `role`, like any unknown field, into
    an explicit 422 rather than a silently ignored value. Same defence as Barrin's
    `UserSignup`.
    """

    email: EmailAddress
    username: Username
    password: NewPassword
    locale: Locale | None = Field(
        default=None,
        description=(
            "Interface language chosen before signing up; omitted or null, the "
            "account has none until `PUT /moi/langue`."
        ),
    )


LoginIdentifier = Annotated[
    str,
    Field(
        min_length=1,
        max_length=EMAIL_MAX_LENGTH,
        description=(
            "Email address or username, in the same field. An "
            "entry containing \"@\" is an address (compared ignoring "
            "case); otherwise it is a username, which never contains "
            "one (compared case-sensitively, then ignoring case if it then "
            "designates only one account)."
        ),
    ),
    AfterValidator(str.strip),
]
"""Sign-in identifier, trimmed of surrounding spaces. No other rule: an invalid shape
(badly written address, name outside the pattern) is not a 422 but an account not
found, hence the same 401 as a wrong password.
"""


class UserLogIn(WriteModel):
    """Body of `POST /connexion`.

    An unknown address and a wrong password return the same 401, at the same cost
    (P1): nothing in this schema must allow telling them apart, hence the absence of
    a complexity rule on the password.

    `identifier` (fix after v1.1.0) accepts the address or the username. `email`, the
    only field until then, stays accepted so that a v1.1.0 shell still cached can
    sign in until it updates; exactly one of the two is needed.
    """

    identifier: LoginIdentifier | None = None
    email: EmailAddress | None = Field(
        default=None,
        deprecated=True,
        description=(
            "Old form: email address only. Prefer `identifier`, which "
            "also accepts the username."
        ),
    )
    password: SubmittedPassword

    # `email` is read through `__dict__`: the attribute, declared deprecated, would
    # raise a `DeprecationWarning` at every sign-in by a v1.1.0 shell.

    @model_validator(mode="after")
    def _one_identifier(self) -> Self:
        if (self.identifier is None) == (self.__dict__["email"] is None):
            raise ValueError(
                "Provide exactly one of `identifier` and `email`."
            )
        if self.identifier == "":
            raise ValueError("`identifier` cannot be empty.")
        return self

    @property
    def login(self) -> str:
        """The identifier typed, whatever field carried it."""
        if self.identifier is not None:
            return self.identifier
        return str(self.__dict__["email"])


class UserRead(ReadModel):
    """The account of the session: `GET /moi`, and the answer to a successful sign-up or
    sign-in.

    Never a password hash or a token. `email` is a string and not an `EmailStr` on
    output: the temporary address of the legacy account (`.invalid` domain) must be
    readable as is before `claim-legacy` replaces it.
    """

    id: int
    email: str = Field(description="Email address, lower case.")
    username: str
    role: UserRole = Field(
        description=(
            "Account role. `tester` opens `/etude` for one's own photos, `admin` "
            "all of it and `POST /langues`; no route changes it."
        )
    )
    created_at: datetime = Field(description="Account creation, in UTC.")
    display_name: str | None = Field(
        default=None,
        description=(
            "Display name in tournament reports (v1.2.2), trimmed, "
            "1 to 64 characters; null if it has not been chosen. Set by "
            "`PATCH /moi`."
        ),
    )
    locale: Locale | None = Field(
        default=None,
        description=(
            "Interface language chosen by the account; null if it never chose "
            "one. Set by `PUT /moi/langue` or, offline, `account.set_locale`."
        ),
    )
    card_language: str | None = Field(
        default=None,
        description=(
            "Card language proposed first when a card is entered, a code of "
            "`GET /langues`; null if never chosen, which clients read as `EN`. Set "
            "by `PUT /moi/langue-cartes` or, offline, `account.set_card_language`."
        ),
    )
    scan_sharing: bool | None = Field(
        default=None,
        description=(
            "Whether scanned photos may join the study set of the card scan; null "
            "until the account has answered, which shares nothing. Set by `PUT "
            "/moi/partage-scans` or, offline, `account.set_scan_sharing`."
        ),
    )


# ---------------------------------------------------------------------------
# v1.2.2: display name (`docs/lots/13c-retours-usage/plan.md`, A9, A10)
# ---------------------------------------------------------------------------


def blank_to_none(value: str | None) -> str | None:
    """An empty input (already trimmed) becomes null: "nothing" has only one form in the
    database.
    """
    return value or None


DISPLAY_NAME_RULE = (
    "A single line: no control character (line break, tab…)."
)


def single_line(value: str | None) -> str | None:
    """Refuses any control character (Unicode category `Cc`) in an already trimmed name:
    the name fits on one table line (v1.2.2, A9). Surrounding line breaks and tabs
    went with the trimming; those in the middle remain and make the input refused.
    """
    if value is not None and any(unicodedata.category(c) == "Cc" for c in value):
        raise ValueError(DISPLAY_NAME_RULE)
    return value


DisplayName = Annotated[
    Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=DISPLAY_NAME_MAX_LENGTH),
    ]
    | None,
    AfterValidator(single_line),
    AfterValidator(blank_to_none),
]
"""Display name as typed: trimmed of surrounding spaces, then at most 64 characters and
on a single line, without control characters. Trimming comes before the checks, as
for `RequiredText`; an empty or blank string becomes `None`, like `null`, which
clears the name.
"""


class UserUpdate(WriteModel):
    """Body of `PATCH /moi` (A10): partial change of the account.

    A single field today, `display_name`. Omitted, it does not change; `null`, empty
    or blank, it clears the name. Any other field (`username`, `email`, `role`…)
    returns 422 (`extra="forbid"`): no route changes the sign-in identity or the
    role.
    """

    display_name: DisplayName = Field(
        default=None,
        description=(
            "Display name in reports, trimmed, 64 characters at "
            "most, on a single line: a control character (Unicode "
            "category `Cc`, line break and tab included) remaining after "
            "trimming returns 422. `null`, an empty or blank string clears it; "
            "omitted, it does not change."
        ),
    )


class LocaleWrite(WriteModel):
    """Body of `PUT /moi/langue`, and `data` of the `account.set_locale` sync
    operation. Not nullable: a choice is replaced, never withdrawn."""

    locale: Locale = Field(description="Interface language to store.")


class CardLanguageWrite(WriteModel):
    """Body of `PUT /moi/langue-cartes`, and `data` of the
    `account.set_card_language` sync operation. Not nullable, like `LocaleWrite`."""

    language_code: RequiredText = Field(
        max_length=8,
        description=(
            "Default card language, a code of `GET /langues` (case ignored)."
        ),
    )


class ScanSharingWrite(WriteModel):
    """Body of `PUT /moi/partage-scans`, and `data` of the `account.set_scan_sharing`
    sync operation."""

    enabled: bool = Field(
        description=(
            "True if photos of scans, validated from now on, may join the study set. "
            "Photos already given carry no link to the account and stay."
        )
    )


# ---------------------------------------------------------------------------
# Lot 12: password and sessions (`docs/lots/12-consolidation/plan.md`, A1)
# ---------------------------------------------------------------------------


class PasswordChange(WriteModel):
    """Body of `POST /moi/mot-de-passe`.

    The current one is a `SubmittedPassword`, without a complexity rule, as at
    sign-in: a secret set under an older rule must be replaceable. The new one
    follows the sign-up rule. A wrong current one returns **422**, never 401: the
    client reads a 401 as a lost session (sync engine paused, reconnection banner),
    while the session is intact.
    """

    current_password: SubmittedPassword
    new_password: NewPassword


class SessionRead(ReadModel):
    """An open session of the account: `GET /moi/sessions` (P1).

    Neither token nor hash. `user_agent` is the raw header noted at sign-in: the
    client derives the readable label from it ("Chrome on Android"), which helps
    recognise a device without proving anything.
    """

    id: int
    created_at: datetime = Field(description="Session opening, in UTC.")
    last_used_at: datetime = Field(
        description=(
            "Last use recorded, to the day (renewal writes it at "
            "most once a day); equal to `created_at` for a session "
            "never renewed."
        )
    )
    expires_at: datetime = Field(
        description=(
            "Current expiry, in UTC: pushed back on use (14 days without "
            "use), never beyond 90 days after opening."
        )
    )
    user_agent: str | None = Field(
        default=None,
        description=(
            "`User-Agent` header of the sign-in that opened the session, cut "
            "to 256 characters; null for a session opened before Lot 12 or "
            "without the header (\"unknown device\")."
        ),
    )
    current: bool = Field(
        description=(
            "True for the session of the request, and only it. It is "
            "closed with `POST /deconnexion`, never with `DELETE /moi/sessions/{id}`."
        )
    )
