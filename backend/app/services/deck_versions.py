"""Played versions of a deck (Lot 8, A3, A4, A9).

**Freeze.** `freeze_decklist` aggregates the live lines of a deck by card (total
quantity, without language, set or proxy, P2), compares the result with the latest
version of the deck, reuses it if identical, otherwise creates the next one. A deleted
deck is frozen from `deleted_deck_card`. Nothing is committed here: the caller keeps the
transaction (like `refs.resolve_player`).

**Played decklist** (Lot 20, P11). A game can bring the list actually played:
`freeze_played` then takes the identical version or creates one. The list of a version
never changes, its number can move up by one (case D).

**Tournament rule** (P3, A9, “Clarifications for B1”). In a tournament, a deck has only
one version: the `tournament_deck_version` row exists if and only if a game of the
tournament plays this deck, and all these games carry this version. `assign_versions`
decides the version of each deck of a game being written; `hand_over` restores the
second invariant once the game is written (the row passes to the remaining game with the
smallest identifier, or disappears). Since the foreign key `frozen_by_game_id` does not
cascade, the database refuses without it to delete the game that froze.

`autoflush` is off on the application's session: every read that follows a write goes
through an explicit `flush`.
"""

from collections import Counter

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import Session

from app.models import (
    Card,
    Deck,
    DeckCard,
    DeckVersion,
    DeckVersionCard,
    DeletedDeckCard,
    Game,
    Participation,
    Tournament,
    TournamentDeckVersion,
)
from app.models.base import utcnow
from app.models.enums import CardCategory
from app.schemas.collection import DeckVersionCardRead, DeckVersionRead

# --------------------------------------------------------------------------
# Gel
# --------------------------------------------------------------------------


def _current_list(db: Session, deck: Deck) -> dict[int, int]:
    """`card_id -> total quantity` of the live list, or the frozen one if the deck is
    deleted.
    """
    line_type = DeletedDeckCard if deck.deleted_at is not None else DeckCard
    rows = db.execute(
        select(line_type.card_id, func.sum(line_type.quantity))
        .where(line_type.deck_id == deck.id)
        .group_by(line_type.card_id)
    )
    return {card_id: int(total) for card_id, total in rows}


def _latest(db: Session, deck_id: int) -> DeckVersion | None:
    return db.scalars(
        select(DeckVersion)
        .where(DeckVersion.deck_id == deck_id)
        .order_by(DeckVersion.number.desc())
        .limit(1)
    ).first()


def _same_list(version: DeckVersion, current: dict[int, int]) -> bool:
    return {card.card_id: card.quantity for card in version.cards} == current


def freeze_decklist(db: Session, deck: Deck, user_id: int) -> DeckVersion:
    """The version that matches the current list of the deck: the latest if it is
    identical, otherwise the next one (number + 1). An empty deck gives a version
    without cards, reused as long as it stays empty.
    """
    current = _current_list(db, deck)
    latest = _latest(db, deck.id)
    if latest is not None and _same_list(latest, current):
        return latest
    number = 1 if latest is None else latest.number + 1
    return _add_version(db, deck, user_id, number, current)


def _add_version(
    db: Session, deck: Deck, user_id: int, number: int, cards: dict[int, int]
) -> DeckVersion:
    version = DeckVersion(
        user_id=user_id,
        deck_id=deck.id,
        number=number,
        cards=[
            DeckVersionCard(card_id=card_id, quantity=quantity)
            for card_id, quantity in sorted(cards.items())
        ],
    )
    db.add(version)
    db.flush()
    return version


def _move_up(db: Session, version: DeckVersion) -> None:
    """The latest version moves up one number. The games and tournaments that carry it
    keep the same version, but their `updated_at` is touched: the mirror would
    otherwise keep the old number.
    """
    version.number += 1
    db.flush()
    carriers = (
        (Game, Participation.game_id, Participation.deck_version_id),
        (
            Tournament,
            TournamentDeckVersion.tournament_id,
            TournamentDeckVersion.deck_version_id,
        ),
    )
    for model, owner_id, version_id in carriers:
        db.execute(
            update(model)
            .where(model.id.in_(select(owner_id).where(version_id == version.id)))
            .values(updated_at=utcnow())
        )


def freeze_played(
    db: Session, deck: Deck, user_id: int, played: dict[int, int]
) -> DeckVersion:
    """The version of the played list received with a game (Lot 20, P11).

    A. It is the current list: ordinary freeze. B. A version already has it: the most
    recent one. C. New list, current list not yet frozen: the next number. D. New list,
    current list already frozen by the latest version: the played list comes before it
    and takes its number, the latest moves up by one.
    """
    current = _current_list(db, deck)
    if played == current:
        return freeze_decklist(db, deck, user_id)
    versions = db.scalars(
        select(DeckVersion)
        .where(DeckVersion.deck_id == deck.id)
        .order_by(DeckVersion.number.desc())
    ).all()
    known = next((v for v in versions if _same_list(v, played)), None)
    if known is not None:
        return known
    number = versions[0].number + 1 if versions else 1
    if versions and _same_list(versions[0], current):
        number = versions[0].number
        _move_up(db, versions[0])
    return _add_version(db, deck, user_id, number, played)


# --------------------------------------------------------------------------
# Version of a deck in a game and in a tournament
# --------------------------------------------------------------------------


def versions_of(game: Game) -> dict[int, int]:
    """`deck_id -> version` of the current table of a game (a single version per deck in
    a game, whatever line plays it).
    """
    return {
        p.deck_id: p.deck_version_id
        for p in game.participations
        if p.deck_id is not None and p.deck_version_id is not None
    }


def _tournament_row(
    db: Session, tournament_id: int, deck_id: int
) -> TournamentDeckVersion | None:
    return db.get(TournamentDeckVersion, (tournament_id, deck_id))


def _inherited(
    db: Session, tournament_id: int | None, deck_id: int, previous: dict[int, int]
) -> int | None:
    """The version already decided for this deck: the tournament's takes precedence,
    otherwise the one the game already had.
    """
    if tournament_id is not None:
        row = _tournament_row(db, tournament_id, deck_id)
        if row is not None:
            return row.deck_version_id
    return previous.get(deck_id)


def _bind_tournament(
    db: Session,
    user_id: int,
    tournament_id: int,
    deck_id: int,
    version_id: int,
    game_id: int,
) -> TournamentDeckVersion:
    """The tournament's row for this deck, created (frozen by this game) if missing,
    otherwise returned as is.
    """
    row = _tournament_row(db, tournament_id, deck_id)
    if row is None:
        row = TournamentDeckVersion(
            user_id=user_id,
            tournament_id=tournament_id,
            deck_id=deck_id,
            deck_version_id=version_id,
            frozen_by_game_id=game_id,
        )
        db.add(row)
        db.flush()
    return row


def _realign(
    db: Session, user_id: int, tournament_id: int, deck_id: int, version_id: int
) -> None:
    """All the participations of the tournament that play this deck take this version;
    each game with a changed line has its `updated_at` touched, without which the
    mirror would not re-read its table (A6).
    """
    stale = db.scalars(
        select(Participation)
        .join(
            Game,
            and_(
                Game.id == Participation.game_id,
                Game.user_id == Participation.user_id,
            ),
        )
        .where(
            Participation.user_id == user_id,
            Participation.deck_id == deck_id,
            Game.tournament_id == tournament_id,
            or_(
                Participation.deck_version_id.is_(None),
                Participation.deck_version_id != version_id,
            ),
        )
    ).all()
    touched = {p.game_id for p in stale}
    for participation in stale:
        participation.deck_version_id = version_id
    for game_id in touched:
        db.get(Game, game_id).updated_at = utcnow()
    db.flush()


def _refreeze(
    db: Session,
    user_id: int,
    game_id: int,
    tournament_id: int | None,
    deck: Deck,
) -> int:
    """Refreeze of a deck: the current list becomes its version, for this game only when
    casual, for the whole tournament otherwise.
    """
    fresh = freeze_decklist(db, deck, user_id)
    if tournament_id is not None:
        row = _bind_tournament(db, user_id, tournament_id, deck.id, fresh.id, game_id)
        row.deck_version_id = fresh.id
        row.frozen_by_game_id = game_id
        db.flush()
        db.expire(row)
        _realign(db, user_id, tournament_id, deck.id, fresh.id)
    return fresh.id


def _freeze(
    db: Session, deck: Deck, user_id: int, played: dict[int, int] | None
) -> DeckVersion:
    if played is None:
        return freeze_decklist(db, deck, user_id)
    return freeze_played(db, deck, user_id, played)


def _decide(
    db: Session,
    user_id: int,
    game: Game,
    tournament_id: int | None,
    deck: Deck,
    previous: dict[int, int],
    refreeze: bool,
    played: dict[int, int] | None,
) -> int:
    version_id = _inherited(db, tournament_id, deck.id, previous)
    if version_id is None:
        version_id = _freeze(db, deck, user_id, played).id
    if tournament_id is not None:
        _bind_tournament(db, user_id, tournament_id, deck.id, version_id, game.id)
    if refreeze:
        version_id = _refreeze(db, user_id, game.id, tournament_id, deck)
    return version_id


def assign_versions(
    db: Session,
    user_id: int,
    game: Game,
    tournament_id: int | None,
    deck_ids: set[int],
    previous: dict[int, int],
    *,
    refreeze: bool = False,
    played: dict[int, dict[int, int]] | None = None,
) -> dict[int, int]:
    """`deck_id -> version` for each deck of the table, final state of the write.

    The tournament's version takes precedence; otherwise the version the game already
    had (table replaced, game leaving or changing tournament); otherwise the deck is
    frozen. In a tournament, the decided version becomes the tournament's if it had
    none. The refreeze (`refreeze`) goes last, on the final state. `played` gives, per
    deck, the played list to freeze instead of the current list (Lot 20). `game` must be
    flushed.
    """
    return {
        deck_id: _decide(
            db,
            user_id,
            game,
            tournament_id,
            db.get(Deck, deck_id),
            previous,
            refreeze,
            (played or {}).get(deck_id),
        )
        for deck_id in sorted(deck_ids)
    }


def _games_playing(db: Session, user_id: int, row: TournamentDeckVersion):
    """Query: the games of the tournament that play the deck of this row."""
    return (
        select(Game.id)
        .join(
            Participation,
            and_(
                Participation.game_id == Game.id,
                Participation.user_id == Game.user_id,
            ),
        )
        .where(
            Game.user_id == user_id,
            Game.tournament_id == row.tournament_id,
            Participation.deck_id == row.deck_id,
        )
    )


def hand_over(
    db: Session,
    user_id: int,
    game_id: int,
    tournament_ids: set[int],
    *,
    leaving: bool = False,
) -> None:
    """Restores “a row if and only if a game plays the deck” for the rows this game
    froze and no longer justifies: they pass to the remaining game with the smallest
    identifier (same version), or disappear. To call once the final state of the game
    is flushed; `leaving` says that the game is about to be deleted (its table still
    exists, it is ignored).
    """
    if not tournament_ids:
        return
    rows = db.scalars(
        select(TournamentDeckVersion).where(
            TournamentDeckVersion.user_id == user_id,
            TournamentDeckVersion.tournament_id.in_(tournament_ids),
            TournamentDeckVersion.frozen_by_game_id == game_id,
        )
    ).all()
    for row in rows:
        playing = _games_playing(db, user_id, row)
        if not leaving and db.scalar(playing.where(Game.id == game_id)) is not None:
            continue
        successor = db.scalar(
            select(func.min(playing.where(Game.id != game_id).subquery().c.id))
        )
        if successor is None:
            db.delete(row)
        else:
            row.frozen_by_game_id = successor
    db.flush()


def tournament_versions(
    db: Session, user_id: int, tournament_id: int
) -> list[TournamentDeckVersion]:
    """The tournament's rows, sorted by deck."""
    return list(
        db.scalars(
            select(TournamentDeckVersion)
            .where(
                TournamentDeckVersion.user_id == user_id,
                TournamentDeckVersion.tournament_id == tournament_id,
            )
            .order_by(TournamentDeckVersion.deck_id)
            .execution_options(populate_existing=True)
        )
    )


# --------------------------------------------------------------------------
# Lecture : `GET /decks/{id}/versions`
# --------------------------------------------------------------------------


def read_versions(db: Session, deck_id: int) -> list[DeckVersionRead]:
    """The versions of the deck by increasing number, cards by increasing identifier,
    crypt and library counts included.
    """
    versions = list(
        db.scalars(
            select(DeckVersion)
            .where(DeckVersion.deck_id == deck_id)
            .order_by(DeckVersion.number)
            .execution_options(populate_existing=True)
        )
    )
    categories = _categories(db, versions)
    return [_to_read(v, categories) for v in versions]


def _categories(db: Session, versions: list[DeckVersion]) -> dict[int, CardCategory]:
    cards = {card.card_id for v in versions for card in v.cards}
    if not cards:
        return {}
    rows = db.execute(select(Card.id, Card.category).where(Card.id.in_(cards)))
    return {card_id: category for card_id, category in rows}


def _to_read(
    version: DeckVersion, categories: dict[int, CardCategory]
) -> DeckVersionRead:
    totals = Counter()
    for card in version.cards:
        totals[categories[card.card_id]] += card.quantity
    return DeckVersionRead(
        id=version.id,
        deck_id=version.deck_id,
        number=version.number,
        created_at=version.created_at,
        crypt_count=totals[CardCategory.CRYPT],
        library_count=totals[CardCategory.LIBRARY],
        cards=[
            DeckVersionCardRead(card_id=c.card_id, quantity=c.quantity)
            for c in version.cards
        ],
    )
