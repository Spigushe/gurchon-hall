"""Account management, on the command line (Lot 6, step A2).

Usage, from `backend/`:

    uv run python scripts/manage_accounts.py claim-legacy --email E --username U
    uv run python scripts/manage_accounts.py create --email E --username U [--role
    ...]
    uv run python scripts/manage_accounts.py check-me [--fix]
    uv run python scripts/manage_accounts.py set-password --email E
    uv run python scripts/manage_accounts.py set-role --email E --role user|admin
    uv run python scripts/manage_accounts.py revoke-sessions --email E
    uv run python scripts/manage_accounts.py purge-sessions

A password is always read with `getpass` (never as an argument: it would end up in
the shell history), typed twice, and subject to the same complexity rule as the API
(`app.schemas.account.check_password_complexity`). The address is validated and
normalised as at sign-up (`app.schemas.account.EmailAddress`, which applies
`normalize_email`).

**`claim-legacy`** sets the address, username and password of the legacy account (`id
= 1`, D6 of `docs/lots/06-comptes/plan.md`), only once: the command refuses if its
password is no longer the unusable value set by migration R8
(`UNUSABLE_PASSWORD_HASH`). It is the only way to claim this account: it is not
created by `POST /inscription`, which would let the first person to sign up inherit
the collection.

**`check-me`** lists the accounts without a "Moi" player (Lot 7, A1) and those
without a "Non rangé" storage (Lot 14, A1), and exits with code 1 if any remain;
`--fix` creates what is missing. `claim-legacy` and `create` take care of "Moi"
themselves: the first renames the one R10 set, the second creates it with the
account, along with "Non rangé" (R20 set it on existing accounts).

**`set-password`** revokes all sessions of the targeted account along the way: a
changing secret invalidates what was opened with the old one.

The targeted database is that of `DATABASE_URL` (default: `backend/vtes.db`); the
schema must exist (`uv run alembic upgrade head`), and the legacy account must have
been inserted by revision R8.
"""

import argparse
import getpass
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent

# Allows running the script directly, without having installed the `app` package.
sys.path.insert(0, str(BACKEND_DIR))

from pydantic import TypeAdapter, ValidationError  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.exc import IntegrityError  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db.session import SessionLocal  # noqa: E402
from app.models import Inventory, Player  # noqa: E402
from app.models.account import (  # noqa: E402
    LEGACY_ACCOUNT_ID,
    UNUSABLE_PASSWORD_HASH,
    UserAccount,
)
from app.models.enums import InventoryKind, UserRole  # noqa: E402
from app.schemas.account import (  # noqa: E402
    PASSWORD_MAX_LENGTH,
    USERNAME_PATTERN,
    USERNAME_RULE,
    EmailAddress,
    check_password_complexity,
)
from app.services import auth, inventories, players  # noqa: E402
from app.services.errors import ConflictError  # noqa: E402

_email_adapter = TypeAdapter(EmailAddress)


def _validate_email(raw: str) -> str:
    """Validates and normalises an address as `POST /inscription` would (same Pydantic
    type, hence same rule, `normalize_email` included).
    """
    try:
        return _email_adapter.validate_python(raw)
    except ValidationError as error:
        raise SystemExit(f"Invalid address: {error}") from error


def _validate_username(raw: str) -> str:
    value = raw.strip()
    if not USERNAME_PATTERN.fullmatch(value):
        raise SystemExit(f"Invalid username: {USERNAME_RULE}")
    return value


def _read_new_password() -> str:
    """Reads a password with `getpass`, typed twice, subject to the complexity rule of
    the API. Asks again as long as the input is not suitable.
    """
    while True:
        value = getpass.getpass("New password: ")
        if len(value) > PASSWORD_MAX_LENGTH:
            print(
                f"Too long ({PASSWORD_MAX_LENGTH} characters at most).",
                file=sys.stderr,
            )
            continue
        try:
            check_password_complexity(value)
        except ValueError as error:
            print(str(error), file=sys.stderr)
            continue
        confirm = getpass.getpass("Confirm: ")
        if value != confirm:
            print("The two entries do not match.", file=sys.stderr)
            continue
        return value


def _find_account(db: Session, email: str) -> UserAccount | None:
    return db.scalar(select(UserAccount).where(UserAccount.email == email))


def cmd_claim_legacy(args: argparse.Namespace) -> int:
    email = _validate_email(args.email)
    username = _validate_username(args.username)
    password = _read_new_password()
    with SessionLocal() as db:
        account = db.get(UserAccount, LEGACY_ACCOUNT_ID)
        if account is None:
            print(
                "Legacy account not found: has revision R8 been "
                "applied (`uv run alembic upgrade head`)?",
                file=sys.stderr,
            )
            return 1
        if account.password_hash != UNUSABLE_PASSWORD_HASH:
            print("The legacy account has already been claimed.", file=sys.stderr)
            return 1
        if (
            db.scalar(
                select(UserAccount).where(
                    UserAccount.email == email, UserAccount.id != LEGACY_ACCOUNT_ID
                )
            )
            is not None
        ):
            print(
                f"Address already used by another account: {email!r}.",
                file=sys.stderr,
            )
            return 1
        if (
            db.scalar(
                select(UserAccount).where(
                    UserAccount.username == username,
                    UserAccount.id != LEGACY_ACCOUNT_ID,
                )
            )
            is not None
        ):
            print(
                f"Username already taken by another account: {username!r}.",
                file=sys.stderr,
            )
            return 1
        previous_username = account.username
        account.email = email
        account.username = username
        account.password_hash = auth.hash_password(password)
        db.add(account)
        # The "Moi" set by R10 carries the old username (Lot 7, A1): it follows the new
        # one, as long as the user has not already renamed it.
        warning = _follow_username(db, account.id, previous_username, username)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            print("Conflict on write (address or name already taken).", file=sys.stderr)
            return 1
    print(f"Legacy account claimed: {email} / {username}.")
    if warning:
        print(warning, file=sys.stderr)
    return 0


def _follow_username(
    db: Session, user_id: int, previous_username: str, username: str
) -> str | None:
    """Renames the account's "Moi" so that it follows its new `username`.

    Creates it if missing. Does not touch a "Moi" already renamed by hand, nor rename
    it to a name another player already bears (falls back to a warning). Does not
    commit: the transaction stays with the caller.
    """
    me = players.get_me(db, user_id)
    if me is None:
        players.get_or_create_me(db, user_id, username)
        return None
    if me.name != previous_username or me.name == username:
        return None
    if players.find_by_name(db, user_id, username, exclude_id=me.id) is not None:
        return (
            f"The Moi player keeps the name {me.name!r}: another player already bears "
            f"{username!r}. To be renamed through the application."
        )
    me.name = username
    return None


def cmd_create(args: argparse.Namespace) -> int:
    email = _validate_email(args.email)
    username = _validate_username(args.username)
    role = UserRole(args.role)
    password = _read_new_password()
    with SessionLocal() as db:
        try:
            account = auth.create_account(
                db, email=email, username=username, password=password, role=role
            )
        except ConflictError as error:
            print(str(error), file=sys.stderr)
            return 1
        print(f"Account created: #{account.id} {account.email} ({account.role.value}).")
    return 0


def _accounts_without(db: Session, present):
    """The accounts for which `present` (a `select` correlated on `UserAccount.id`)
    finds no row.
    """
    return list(
        db.scalars(
            select(UserAccount).where(~present.exists()).order_by(UserAccount.id)
        )
    )


def cmd_check_me(args: argparse.Namespace) -> int:
    """Lists the accounts without a "Moi" player or a "Non rangé" storage; `--fix`
    creates what is missing (name of "Moi" = `username`).

    Neither should be missing (Lot 7, A1; Lot 14, A1): R10 and R20 set them on
    existing accounts, `create_account` on later ones. The command serves as a check
    after going live. Exit code 1 if any remain.
    """
    with SessionLocal() as db:
        no_me = _accounts_without(
            db,
            select(Player.id).where(
                Player.user_id == UserAccount.id, Player.is_me.is_(True)
            ),
        )
        no_unsorted = _accounts_without(
            db,
            select(Inventory.id).where(
                Inventory.user_id == UserAccount.id,
                Inventory.kind == InventoryKind.UNSORTED,
            ),
        )
        for account in no_me:
            print(f"#{account.id} {account.email} ({account.username}): no Moi.")
        for account in no_unsorted:
            print(
                f"#{account.id} {account.email} ({account.username}): "
                "no Non rangé storage."
            )
        if not no_me and not no_unsorted:
            print("All accounts have a Moi player and a Non rangé storage.")
            return 0
        if args.fix:
            for account in no_me:
                players.get_or_create_me(db, account.id, account.username)
            for account in no_unsorted:
                inventories.get_or_create_unsorted(db, account.id)
            db.commit()
            print(
                f"{len(no_me)} Moi player(s) and {len(no_unsorted)} Non rangé "
                "storage(s) created."
            )
            return 0
    return 1


def cmd_set_password(args: argparse.Namespace) -> int:
    email = _validate_email(args.email)
    password = _read_new_password()
    with SessionLocal() as db:
        account = _find_account(db, email)
        if account is None:
            print(f"Account not found: {email!r}.", file=sys.stderr)
            return 1
        auth.set_password(db, account, password)
    print(f"Password changed for {email}; all its sessions have been revoked.")
    return 0


def cmd_set_role(args: argparse.Namespace) -> int:
    email = _validate_email(args.email)
    role = UserRole(args.role)
    with SessionLocal() as db:
        account = _find_account(db, email)
        if account is None:
            print(f"Account not found: {email!r}.", file=sys.stderr)
            return 1
        account.role = role
        db.add(account)
        db.commit()
    print(f"Role of {email}: {role.value}.")
    return 0


def cmd_revoke_sessions(args: argparse.Namespace) -> int:
    email = _validate_email(args.email)
    with SessionLocal() as db:
        account = _find_account(db, email)
        if account is None:
            print(f"Account not found: {email!r}.", file=sys.stderr)
            return 1
        count = auth.revoke_all_sessions(db, account.id)
    print(f"{count} session(s) revoked for {email}.")
    return 0


def cmd_purge_sessions(_args: argparse.Namespace) -> int:
    with SessionLocal() as db:
        count = auth.purge_expired_sessions(db)
    print(f"{count} expired session(s) deleted.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)

    claim_legacy = subparsers.add_parser(
        "claim-legacy",
        help="Sets the address, name and password of the legacy account.",
    )
    claim_legacy.add_argument("--email", required=True)
    claim_legacy.add_argument("--username", required=True)
    claim_legacy.set_defaults(func=cmd_claim_legacy)

    create = subparsers.add_parser("create", help="Creates an account.")
    create.add_argument("--email", required=True)
    create.add_argument("--username", required=True)
    create.add_argument(
        "--role",
        choices=[role.value for role in UserRole],
        default=UserRole.USER.value,
    )
    create.set_defaults(func=cmd_create)

    check_me = subparsers.add_parser(
        "check-me",
        help=(
            "Lists accounts without a Moi player or Non rangé (--fix to create them)."
        ),
    )
    check_me.add_argument("--fix", action="store_true")
    check_me.set_defaults(func=cmd_check_me)

    set_password = subparsers.add_parser(
        "set-password",
        help="Changes the password of an account; revokes all its sessions.",
    )
    set_password.add_argument("--email", required=True)
    set_password.set_defaults(func=cmd_set_password)

    set_role = subparsers.add_parser(
        "set-role",
        help="Changes the role of an account (the only way to create another admin).",
    )
    set_role.add_argument("--email", required=True)
    set_role.add_argument(
        "--role", required=True, choices=[role.value for role in UserRole]
    )
    set_role.set_defaults(func=cmd_set_role)

    revoke_sessions = subparsers.add_parser(
        "revoke-sessions", help="Revokes all sessions of an account."
    )
    revoke_sessions.add_argument("--email", required=True)
    revoke_sessions.set_defaults(func=cmd_revoke_sessions)

    purge_sessions = subparsers.add_parser(
        "purge-sessions", help="Deletes expired sessions, for all accounts."
    )
    purge_sessions.set_defaults(func=cmd_purge_sessions)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
