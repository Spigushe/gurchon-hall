"""Players: the account's “Moi” and the named opponents (Lot 7, B1).

Everything is scoped to the account: a player of another account cannot be found (404),
with the message of an unknown identifier.

**“Moi” always exists (A1).** `get_or_create_me` creates it if needed and only
`flush`es: the caller keeps control of the transaction (sign-up creates it with the
account, `/sync` and games resolve it for `{"me": true}`).

**Names compared folded (P5).** “Marc” and “marc” are the same player: creation and
renaming compare through `fold_text` before writing, whereas the database's unique
constraint (`user_id`, `name`) stays case sensitive. Online creation refuses the
duplicate (409); the `/sync` upsert (B3) reuses `find_by_name` and `ME_NAME_TAKEN`.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Loan, Participation, Player, UserAccount
from app.schemas.play import PlayerCreate, PlayerRead, PlayerUpdate
from app.services.errors import ConflictError, NotFoundError
from app.services.persistence import commit_or_conflict, integrity_as_conflict
from app.services.text_search import contains_folded, equals_folded

ME_NAME_TAKEN = "This name is already the one of your Me player."
"""Refusal of a folded name identical to that of “Moi”: online creation, and
`player.create` of `/sync` (“Moi” is excluded from the upsert, P5).
"""


def name_taken_by_me() -> ConflictError:
    return ConflictError(ME_NAME_TAKEN, code="player_name_taken_by_me")


def _name_taken(name: str) -> ConflictError:
    return ConflictError(
        f"A player named {name!r} already exists.",
        code="player_name_taken",
        name=name,
    )


def _not_found(player_id: int) -> NotFoundError:
    return NotFoundError(
        f"Player {player_id} not found.",
        code="player_not_found",
        player_id=player_id,
    )


def _game_count():
    """Correlated subquery: tables where the player appears."""
    return (
        select(func.count(Participation.id))
        .where(
            Participation.player_id == Player.id,
            Participation.user_id == Player.user_id,
        )
        .correlate(Player)
        .scalar_subquery()
    )


def _loan_count():
    """Correlated subquery: loans that designate the player, running or returned (Lot
    14b, C13).
    """
    return (
        select(func.count(Loan.id))
        .where(Loan.player_id == Player.id, Loan.user_id == Player.user_id)
        .correlate(Player)
        .scalar_subquery()
    )


def _read(player: Player, game_count: int, loan_count: int = 0) -> PlayerRead:
    return PlayerRead(
        id=player.id,
        name=player.name,
        is_me=player.is_me,
        game_count=game_count,
        loan_count=loan_count,
    )


def get_me(db: Session, user_id: int) -> Player | None:
    return db.scalar(
        select(Player).where(Player.user_id == user_id, Player.is_me.is_(True))
    )


def get_or_create_me(db: Session, user_id: int, username: str | None = None) -> Player:
    """The account's “Moi”, created if missing (starting name: `username`).

    `username` is read from the account when it is not given. If an opponent already has
    that folded name (an old account without “Moi”), the name gets a suffix rather than
    failing. Does not commit: `flush` only.
    """
    me = get_me(db, user_id)
    if me is not None:
        return me
    if username is None:
        account = db.get(UserAccount, user_id)
        if account is None:
            raise NotFoundError(
                f"Account {user_id} not found.",
                code="account_not_found",
                user_id=user_id,
            )
        username = account.username
    name = username
    suffix = 1
    while find_by_name(db, user_id, name) is not None:
        suffix += 1
        name = f"{username} ({suffix})"
    me = Player(user_id=user_id, name=name, is_me=True)
    db.add(me)
    db.flush()
    return me


def find_by_name(
    db: Session, user_id: int, name: str, *, exclude_id: int | None = None
) -> Player | None:
    """Player of the account whose folded name equals `name` folded, “Moi” included."""
    stmt = select(Player).where(
        Player.user_id == user_id, equals_folded(Player.name, name)
    )
    if exclude_id is not None:
        stmt = stmt.where(Player.id != exclude_id)
    return db.scalars(stmt.order_by(Player.id)).first()


def _check_name_free(
    db: Session, user_id: int, name: str, *, exclude_id: int | None = None
) -> None:
    existing = find_by_name(db, user_id, name, exclude_id=exclude_id)
    if existing is None:
        return
    if existing.is_me:
        raise name_taken_by_me()
    raise _name_taken(existing.name)


def _load(db: Session, user_id: int, player_id: int) -> Player:
    player = db.scalar(
        select(Player).where(Player.id == player_id, Player.user_id == user_id)
    )
    if player is None:
        raise _not_found(player_id)
    return player


def _count_for(db: Session, player: Player) -> int:
    return (
        db.scalar(
            select(func.count(Participation.id)).where(
                Participation.player_id == player.id,
                Participation.user_id == player.user_id,
            )
        )
        or 0
    )


def _loans_for(db: Session, player: Player) -> int:
    return (
        db.scalar(
            select(func.count(Loan.id)).where(
                Loan.player_id == player.id, Loan.user_id == player.user_id
            )
        )
        or 0
    )


def list_players(
    db: Session, user_id: int, *, q: str | None = None
) -> list[PlayerRead]:
    """Players of the account, “Moi” first, then by folded name."""
    stmt = select(Player, _game_count(), _loan_count()).where(
        Player.user_id == user_id
    )
    if q:
        stmt = stmt.where(contains_folded(Player.name, q))
    stmt = stmt.order_by(Player.is_me.desc(), func.fold_text(Player.name), Player.id)
    return [_read(player, *counts) for player, *counts in db.execute(stmt).all()]


def get_player(db: Session, user_id: int, player_id: int) -> PlayerRead:
    player = _load(db, user_id, player_id)
    return _read(player, _count_for(db, player), _loans_for(db, player))


def create_player(db: Session, user_id: int, payload: PlayerCreate) -> PlayerRead:
    """Creates an opponent; 409 if a player with the same folded name exists."""
    _check_name_free(db, user_id, payload.name)
    player = Player(user_id=user_id, name=payload.name, is_me=False)
    db.add(player)
    commit_or_conflict(db, _name_taken(payload.name))
    db.refresh(player)
    return _read(player, 0)


def update_player(
    db: Session, user_id: int, player_id: int, payload: PlayerUpdate
) -> PlayerRead:
    """Renames a player, “Moi” included; 409 if the folded name is taken by another
    player.
    """
    player = _load(db, user_id, player_id)
    changes = payload.model_dump(exclude_unset=True)
    name = changes.get("name")
    if name is not None and name != player.name:
        _check_name_free(db, user_id, name, exclude_id=player.id)
        player.name = name
        commit_or_conflict(db, _name_taken(name))
    return _read(player, _count_for(db, player), _loans_for(db, player))


def delete_player(db: Session, user_id: int, player_id: int) -> None:
    """Deletes an opponent; 409 for “Moi” and for a player present at a table (A9)."""
    player = _load(db, user_id, player_id)
    if player.is_me:
        raise ConflictError(
            "Your Me player can be renamed, never deleted.",
            code="player_me_not_deletable",
        )
    count = _count_for(db, player)
    if count:
        tables = "1 table" if count == 1 else f"{count} tables"
        raise ConflictError(
            f"{player.name} appears at {tables}: remove them from those games "
            "first to delete them.",
            code="player_at_tables",
            name=player.name,
            tables_count=count,
        )
    loans = _loans_for(db, player)
    if loans:
        noun = "1 loan" if loans == 1 else f"{loans} loans"
        raise ConflictError(
            f"{player.name} has {noun} (running or returned): delete them first "
            "to delete them.",
            code="player_has_loans",
            name=player.name,
            loans_count=loans,
        )
    db.delete(player)
    refusal = ConflictError(
        f"{player.name} appears at a table: cannot be deleted.",
        code="player_still_referenced",
        name=player.name,
    )
    with integrity_as_conflict(db, refusal):
        db.commit()
