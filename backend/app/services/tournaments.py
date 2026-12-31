"""Tournaments: `/tournois` (Lot 7, B2).

Scoped to the account: a tournament or a venue of another account returns 404, with the
message of an unknown identifier.

**My record** (A12) is computed on every read, by `vtes_rules.tournament_summary`, from
my participations only: GW and VP of the preliminaries, rounds played, VP and GW of the
final. No tournament points, no place at the table.

**Checks of a write** (A7, A11, A12), all on the merged state:

* 422: dates, tier against deck policy, final rule against policy, ranking against the
  number of players and my final;
* 409: what the games already recorded contradict (single-deck, final deck according to
  the announced rule, number of rounds below a round already played) and the deletion of
  a tournament that contains games (A9) or a report (Compte-rendu lot, P10).

**Report**: the `report` field of a modification applies after the others, in the same
transaction (`tournament_reports.apply_request`).
"""

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Game, Tournament
from app.models.enums import RoundType
from app.schemas.play import (
    TournamentCreate,
    TournamentDeckVersionRead,
    TournamentDetailRead,
    TournamentRead,
    TournamentSummary,
    TournamentUpdate,
)
from app.services import deck_versions, games, refs, tournament_reports, vtes_rules
from app.services.errors import ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import commit_or_conflict, integrity_as_conflict
from app.services.play_checks import (
    Round,
    TournamentState,
    admissible_decks,
    deck_problems,
    lent_problems,
    load_rounds,
    proxy_problems,
    ranking_problems,
    rounds_by_tournament,
    split,
    state_issues,
    state_of,
)
from app.services.text_search import contains_folded


def _write_conflict() -> ConflictError:
    return ConflictError(
        "The tournament contradicts existing data.", code="tournament_write_conflict"
    )


def _not_found(tournament_id: int) -> NotFoundError:
    return NotFoundError(
        f"Tournament {tournament_id} not found.",
        code="tournament_not_found",
        tournament_id=tournament_id,
    )


def _load(db: Session, user_id: int, tournament_id: int) -> Tournament:
    tournament = db.scalar(
        select(Tournament).where(
            Tournament.id == tournament_id, Tournament.user_id == user_id
        )
    )
    if tournament is None:
        raise _not_found(tournament_id)
    return tournament


def summary_of(rounds: list[Round]) -> TournamentSummary:
    """My record, built explicitly: `my_summary` has no default value, an omission
    fails.
    """
    preliminaries, final = split(rounds)
    tally = vtes_rules.tournament_summary(
        [r.result for r in preliminaries], None if final is None else final.result
    )
    return TournamentSummary(
        preliminary_game_wins=tally.preliminary_game_wins,
        preliminary_victory_points=tally.preliminary_victory_points,
        rounds_played=tally.rounds_played,
        final_victory_points=tally.final_victory_points,
        final_game_win=tally.final_game_win,
    )


_PLAIN_FIELDS = [
    name for name in TournamentRead.model_fields if name != "my_summary"
]


def _read(tournament: Tournament, rounds: list[Round]) -> TournamentRead:
    return TournamentRead(
        **{name: getattr(tournament, name) for name in _PLAIN_FIELDS},
        my_summary=summary_of(rounds),
    )


def _game_sort_key(game: Game) -> tuple[bool, int, int]:
    return (game.round_type is RoundType.FINAL, game.round_number or 0, game.id)


def list_tournaments(
    db: Session,
    user_id: int,
    *,
    q: str | None = None,
    start_from: date | None = None,
    start_to: date | None = None,
) -> list[TournamentRead]:
    """Tournaments of the account, most recent first, each with my record. `from` and
    `to` bound the start date, inclusive.
    """
    stmt = select(Tournament).where(Tournament.user_id == user_id)
    if q:
        stmt = stmt.where(contains_folded(Tournament.name, q))
    if start_from is not None:
        stmt = stmt.where(Tournament.start_date >= start_from)
    if start_to is not None:
        stmt = stmt.where(Tournament.start_date <= start_to)
    found = list(
        db.scalars(stmt.order_by(Tournament.start_date.desc(), Tournament.id.desc()))
    )
    rounds = rounds_by_tournament(db, user_id, [t.id for t in found])
    return [_read(t, rounds[t.id]) for t in found]


def get_tournament(
    db: Session, user_id: int, tournament_id: int
) -> TournamentDetailRead:
    """The tournament, my record, my games (rounds in order, final last), the decks my
    final can play when it can be computed and the version of each played deck (A9),
    sorted by deck.
    """
    tournament = _load(db, user_id, tournament_id)
    rounds = load_rounds(db, user_id, tournament_id)
    played = db.scalars(
        select(Game)
        .where(Game.user_id == user_id, Game.tournament_id == tournament_id)
        .options(selectinload(Game.participations))
        .execution_options(populate_existing=True)
    ).unique()
    return TournamentDetailRead(
        **_read(tournament, rounds).model_dump(),
        games=[games.to_read(g) for g in sorted(played, key=_game_sort_key)],
        admissible_final_decks=admissible_decks(state_of(tournament), rounds),
        deck_versions=[
            TournamentDeckVersionRead.model_validate(row)
            for row in deck_versions.tournament_versions(db, user_id, tournament_id)
        ],
        report=tournament_reports.read_for_tournament(db, user_id, tournament_id),
    )


def _check_state(state: TournamentState, rounds: list[Round]) -> None:
    """422: the merged state contradicts itself, or contradicts my final."""
    issues = [*state_issues(state), *ranking_problems(state, rounds)]
    if issues:
        raise InvalidRequestError.from_causes(issues, sep=" ")


def create_tournament(
    db: Session,
    user_id: int,
    payload: TournamentCreate,
    *,
    allow_client_ref: bool = False,
) -> TournamentRead:
    venue = refs.resolve_venue(
        db, user_id, payload.venue, allow_client_ref=allow_client_ref
    )
    data = payload.model_dump(exclude={"venue"})
    state = TournamentState(
        **{name: data[name] for name in TournamentState.__dataclass_fields__}
    )
    _check_state(state, [])
    tournament = Tournament(
        user_id=user_id, venue_id=None if venue is None else venue.id, **data
    )
    db.add(tournament)
    commit_or_conflict(db, _write_conflict())
    db.refresh(tournament)
    return _read(tournament, [])


def update_tournament(
    db: Session,
    user_id: int,
    tournament_id: int,
    payload: TournamentUpdate,
    *,
    allow_client_ref: bool = False,
) -> TournamentRead:
    """Partial modification. Nullable fields sent as `null` are reset; the others,
    omitted, do not change.
    """
    tournament = _load(db, user_id, tournament_id)
    fields = payload.model_fields_set
    changes = {
        name: getattr(payload, name)
        for name in fields
        if name not in ("venue", "report")
    }

    venue_id = tournament.venue_id
    if "venue" in fields:
        venue = refs.resolve_venue(
            db, user_id, payload.venue, allow_client_ref=allow_client_ref
        )
        venue_id = None if venue is None else venue.id

    before = state_of(tournament)
    state = TournamentState(
        **{
            name: changes.get(name, getattr(before, name))
            for name in TournamentState.__dataclass_fields__
        }
    )
    rounds = load_rounds(db, user_id, tournament_id)
    _check_state(state, rounds)

    preliminaries, _ = split(rounds)
    last_round = max((r.round_number or 0 for r in preliminaries), default=0)
    if state.round_count is not None and state.round_count < last_round:
        raise ConflictError(
            f"Round {last_round} is already recorded: the tournament cannot count "
            f"fewer than {last_round} round(s).",
            code="tournament_round_count_too_low",
            round_number=last_round,
        )
    if fields & {"deck_policy", "final_deck_rule"}:
        problems = deck_problems(db, user_id, state, rounds)
        if problems:
            raise ConflictError.from_causes(problems)
    if fields & {"event_tier", "start_date", "end_date"}:
        # D12 (C10): the tier or the dates change, the decks already played are judged
        # again over the whole duration of the tournament (D15).
        problems = lent_problems(db, user_id, state, rounds)
        if (
            "event_tier" in fields
            and before.event_tier not in vtes_rules.PROXY_FORBIDDEN_TIERS
            and state.event_tier in vtes_rules.PROXY_FORBIDDEN_TIERS
        ):
            # D20 (C26): the tier enters the three championships, my games are judged
            # again; a tournament already over is not (D22). A single refusal with D12,
            # D12 first (C51).
            problems += proxy_problems(db, user_id, state, rounds)
        if problems:
            raise ConflictError.from_causes(problems)

    for name, value in changes.items():
        setattr(tournament, name, value)
    tournament.venue_id = venue_id
    if payload.report is not None:
        # After the other fields: the snapshot sees the modified tournament.
        with integrity_as_conflict(db, _write_conflict()):
            db.flush()
        tournament_reports.apply_request(db, user_id, tournament, payload.report)
    commit_or_conflict(db, _write_conflict())
    db.refresh(tournament)
    return _read(tournament, rounds)


def delete_tournament(db: Session, user_id: int, tournament_id: int) -> None:
    """Refused as long as the tournament contains games (A9): they are deleted or
    detached first.
    """
    tournament = _load(db, user_id, tournament_id)
    count = db.scalar(
        select(func.count(Game.id)).where(
            Game.tournament_id == tournament_id, Game.user_id == user_id
        )
    )
    if count:
        noun = "1 game" if count == 1 else f"{count} games"
        raise ConflictError(
            f"This tournament contains {noun}: delete them or detach them from "
            "the tournament first.",
            code="tournament_has_games",
            games_count=count,
        )
    if tournament_reports.has_report(db, user_id, tournament_id):
        raise ConflictError(
            "This tournament has a report: delete it first.",
            code="tournament_has_report",
        )
    db.delete(tournament)
    with integrity_as_conflict(db, _write_conflict()):
        db.commit()

