"""Venues (Lot 7, B1), private to each account since Lot 6.

Same pattern as `app.services.players`: scoped to the account (404 for the venue
of another account), names compared folded before writing (P5: "Le Bar à Dés" and
"le bar a des" are the same venue), 409 online on a duplicate. A venue that a
game or a tournament refers to cannot be deleted (A9).
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Game, Tournament, Venue
from app.schemas.reference import VenueCreate, VenueRead, VenueUpdate
from app.services.errors import ConflictError, NotFoundError
from app.services.persistence import commit_or_conflict, integrity_as_conflict
from app.services.text_search import contains_folded, equals_folded


def _not_found(venue_id: int) -> NotFoundError:
    return NotFoundError(
        f"Venue {venue_id} not found.", code="venue_not_found", venue_id=venue_id
    )


def _name_taken(name: str | None) -> ConflictError:
    return ConflictError(
        f"A venue named {name!r} already exists.", code="venue_name_taken", name=name
    )


def _games():
    return (
        select(func.count(Game.id))
        .where(Game.venue_id == Venue.id, Game.user_id == Venue.user_id)
        .correlate(Venue)
        .scalar_subquery()
    )


def _tournaments():
    return (
        select(func.count(Tournament.id))
        .where(Tournament.venue_id == Venue.id, Tournament.user_id == Venue.user_id)
        .correlate(Venue)
        .scalar_subquery()
    )


def _read(venue: Venue, game_count: int, tournament_count: int) -> VenueRead:
    return VenueRead(
        id=venue.id,
        name=venue.name,
        city=venue.city,
        notes=venue.notes,
        game_count=game_count,
        tournament_count=tournament_count,
    )


def find_by_name(
    db: Session, user_id: int, name: str, *, exclude_id: int | None = None
) -> Venue | None:
    """The account's venue whose folded name equals `name` folded."""
    stmt = select(Venue).where(
        Venue.user_id == user_id, equals_folded(Venue.name, name)
    )
    if exclude_id is not None:
        stmt = stmt.where(Venue.id != exclude_id)
    return db.scalars(stmt.order_by(Venue.id)).first()


def _check_name_free(
    db: Session, user_id: int, name: str, *, exclude_id: int | None = None
) -> None:
    existing = find_by_name(db, user_id, name, exclude_id=exclude_id)
    if existing is not None:
        raise _name_taken(existing.name)


def _load(db: Session, user_id: int, venue_id: int) -> Venue:
    venue = db.scalar(
        select(Venue).where(Venue.id == venue_id, Venue.user_id == user_id)
    )
    if venue is None:
        raise _not_found(venue_id)
    return venue


def _counts(db: Session, venue: Venue) -> tuple[int, int]:
    games = db.scalar(
        select(func.count(Game.id)).where(
            Game.venue_id == venue.id, Game.user_id == venue.user_id
        )
    )
    tournaments = db.scalar(
        select(func.count(Tournament.id)).where(
            Tournament.venue_id == venue.id, Tournament.user_id == venue.user_id
        )
    )
    return games or 0, tournaments or 0


def list_venues(db: Session, user_id: int, *, q: str | None = None) -> list[VenueRead]:
    stmt = select(Venue, _games(), _tournaments()).where(Venue.user_id == user_id)
    if q:
        stmt = stmt.where(contains_folded(Venue.name, q))
    stmt = stmt.order_by(func.fold_text(Venue.name), Venue.id)
    return [_read(venue, g, t) for venue, g, t in db.execute(stmt).all()]


def get_venue(db: Session, user_id: int, venue_id: int) -> VenueRead:
    venue = _load(db, user_id, venue_id)
    return _read(venue, *_counts(db, venue))


def create_venue(db: Session, user_id: int, payload: VenueCreate) -> VenueRead:
    _check_name_free(db, user_id, payload.name)
    venue = Venue(user_id=user_id, **payload.model_dump())
    db.add(venue)
    commit_or_conflict(db, _name_taken(payload.name))
    db.refresh(venue)
    return _read(venue, 0, 0)


def update_venue(
    db: Session, user_id: int, venue_id: int, payload: VenueUpdate
) -> VenueRead:
    venue = _load(db, user_id, venue_id)
    changes = payload.model_dump(exclude_unset=True)
    name = changes.get("name")
    if name is not None and name != venue.name:
        _check_name_free(db, user_id, name, exclude_id=venue.id)
    for field, value in changes.items():
        setattr(venue, field, value)
    if changes:
        commit_or_conflict(db, _name_taken(name))
    return _read(venue, *_counts(db, venue))


def delete_venue(db: Session, user_id: int, venue_id: int) -> None:
    venue = _load(db, user_id, venue_id)
    games, tournaments = _counts(db, venue)
    if games or tournaments:
        parts = []
        if games:
            parts.append("1 game" if games == 1 else f"{games} games")
        if tournaments:
            parts.append(
                "1 tournament" if tournaments == 1 else f"{tournaments} tournaments"
            )
        raise ConflictError(
            f"{venue.name} is used by {' and '.join(parts)}: it cannot be deleted.",
            code="venue_in_use",
            name=venue.name,
            game_count=games,
            tournament_count=tournaments,
        )
    # A game or a tournament created meanwhile: the foreign key refuses.
    refusal = ConflictError(
        f"{venue.name} is still in use: it cannot be deleted.",
        code="venue_still_referenced",
        name=venue.name,
    )
    db.delete(venue)
    with integrity_as_conflict(db, refusal):
        db.commit()
