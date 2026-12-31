"""Checks of a tournament over several games (Lot 7, B2).

The pure functions of `vtes_rules` judge values; this module feeds them with the
account's state and, above all, with a **hypothetical** state: a write is checked on the
merged state, before any `flush`, without which the CHECKs of R10 would answer with a
500. The caller removes from `load_rounds` the game it modifies, adds its intended
version, and hands the whole to `deck_problems` and `ranking_problems`.

Only looks at **my** participation in each game (A7, A11, A12): a deck lent to an
opponent (P4) never enters these checks.

The functions return messages; choosing the HTTP code is up to the caller: a game write
that contradicts the tournament is a 409 (the state of the data), a tournament `PATCH`
whose merged state contradicts itself is a 422.
"""

from dataclasses import dataclass
from datetime import date

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.models import Deck, Game, Participation, Player, Tournament
from app.models.enums import DeckPolicy, EventTier, FinalDeckRule, RoundType
from app.services import loans, vtes_rules
from app.services.vtes_rules import RoundResult


@dataclass(frozen=True)
class Round:
    """My participation in a tournament game, what the rules look at."""

    game_id: int | None
    round_type: RoundType
    round_number: int | None
    deck_id: int | None
    victory_points: float | None
    game_win: bool | None

    @property
    def result(self) -> RoundResult:
        return RoundResult(self.deck_id, self.victory_points, self.game_win)


@dataclass(frozen=True)
class TournamentState:
    """The fields of a tournament that the checks read, copied: a merged state is built
    without touching the session object.
    """

    start_date: date
    end_date: date | None
    deck_policy: DeckPolicy
    event_tier: EventTier
    final_deck_rule: FinalDeckRule | None
    round_count: int | None
    player_count: int | None
    my_ranking: int | None


def state_of(tournament: Tournament) -> TournamentState:
    return TournamentState(
        start_date=tournament.start_date,
        end_date=tournament.end_date,
        deck_policy=tournament.deck_policy,
        event_tier=tournament.event_tier,
        final_deck_rule=tournament.final_deck_rule,
        round_count=tournament.round_count,
        player_count=tournament.player_count,
        my_ranking=tournament.my_ranking,
    )


def rounds_by_tournament(
    db: Session, user_id: int, tournament_ids: list[int]
) -> dict[int, list[Round]]:
    """My games of these tournaments, one query, grouped by tournament."""
    grouped: dict[int, list[Round]] = {ident: [] for ident in tournament_ids}
    if not tournament_ids:
        return grouped
    rows = db.execute(
        select(
            Game.tournament_id,
            Game.id,
            Game.round_type,
            Game.round_number,
            Participation.deck_id,
            Participation.victory_points,
            Participation.game_win,
        )
        .join(
            Participation,
            and_(
                Participation.game_id == Game.id,
                Participation.user_id == Game.user_id,
            ),
        )
        .join(
            Player,
            and_(
                Player.id == Participation.player_id,
                Player.user_id == Participation.user_id,
            ),
        )
        .where(
            Game.user_id == user_id,
            Game.tournament_id.in_(tournament_ids),
            Player.is_me.is_(True),
        )
        .order_by(Game.round_number, Game.id)
    ).all()
    for tournament_id, *fields in rows:
        grouped[tournament_id].append(Round(*fields))
    return grouped


def load_rounds(db: Session, user_id: int, tournament_id: int) -> list[Round]:
    return rounds_by_tournament(db, user_id, [tournament_id])[tournament_id]


def split(rounds: list[Round]) -> tuple[list[Round], Round | None]:
    """Preliminaries in round order, and the final if there is one."""
    preliminaries = sorted(
        (r for r in rounds if r.round_type is RoundType.PRELIMINARY),
        key=lambda r: (r.round_number or 0, r.game_id or 0),
    )
    final = next((r for r in rounds if r.round_type is RoundType.FINAL), None)
    return preliminaries, final


def deck_label(deck: Deck) -> str:
    return f"{deck.name}#{deck.discriminator}"


def deck_labels(db: Session, user_id: int, deck_ids: set[int]) -> dict[int, str]:
    """`name#discriminator` of the account's decks, for the rule messages."""
    if not deck_ids:
        return {}
    decks = db.scalars(
        select(Deck).where(Deck.user_id == user_id, Deck.id.in_(deck_ids))
    )
    return {deck.id: deck_label(deck) for deck in decks}


def state_issues(state: TournamentState) -> list[str]:
    """What contradicts the state of a tournament in itself (422): dates, tier against
    deck policy (A11), final rule against policy.
    """
    return [
        *vtes_rules.date_range_issues(state.start_date, state.end_date),
        *vtes_rules.multi_deck_tier_issues(state.deck_policy, state.event_tier),
        *vtes_rules.final_deck_rule_issues(state.deck_policy, state.final_deck_rule),
    ]


def ranking_problems(state: TournamentState, rounds: list[Round]) -> list[str]:
    """My recorded ranking against the number of players and my final (A12)."""
    _, final = split(rounds)
    return vtes_rules.ranking_issues(
        state.my_ranking,
        state.player_count,
        final is not None,
        None if final is None else final.game_win,
    )


def deck_problems(
    db: Session, user_id: int, state: TournamentState, rounds: list[Round]
) -> list[str]:
    """Single-deck (A7) or final deck according to the announced rule (A11)."""
    deck_ids = {r.deck_id for r in rounds if r.deck_id is not None}
    if len(deck_ids) < 2 and state.deck_policy is DeckPolicy.MONO:
        return []
    labels = deck_labels(db, user_id, deck_ids)
    if state.deck_policy is DeckPolicy.MONO:
        return vtes_rules.mono_deck_issues((r.deck_id for r in rounds), labels)
    preliminaries, final = split(rounds)
    if final is None:
        return []
    return vtes_rules.final_deck_issues(
        state.final_deck_rule,
        [r.result for r in preliminaries],
        final.deck_id,
        labels,
    )


def lent_problems(
    db: Session, user_id: int, state: TournamentState, rounds: list[Round]
) -> list[str]:
    """D12 (Lot 14b, C9 and C10): my line does not play, at a championship tier, a deck
    of which a lent card runs during the tournament. Only looks at the deck of my
    line: a deck lent to an opponent is neither checked nor annotated (D16).
    """
    deck_ids = {r.deck_id for r in rounds if r.deck_id is not None}
    return loans.lent_deck_problems(db, user_id, deck_ids, state)


def proxy_problems(
    db: Session, user_id: int, state: TournamentState, rounds: list[Round]
) -> list[str]:
    """D20 (Lot 14b, VEKN 4.5, C25 and C26): my line does not play, at a championship
    tier, a deck that carries a proxy during the tournament, a borrowed card covering
    the whole tournament counting as real (D19). My line only, like D12 (D16).

    Called with D12, only when the pair (deck of my line, tournament) is new: creation
    of a tournament game, modification that brings the game into a tournament or changes
    it, or that changes the deck of my line (`games._check_tournament`); and for a
    tournament, when its tier enters `PROXY_FORBIDDEN_TIERS`
    (`tournaments.update_tournament`). A modification that touches neither the deck of
    my line nor the tournament of the game does not check it (C26). A tournament already
    over is never checked (D22, `loans.proxy_deck_problems`).
    """
    deck_ids = {r.deck_id for r in rounds if r.deck_id is not None}
    return loans.proxy_deck_problems(db, user_id, deck_ids, state)


def admissible_decks(state: TournamentState, rounds: list[Round]) -> list[int] | None:
    """Decks my final can play, sorted; `None` when nothing can be checked (single-deck
    included).
    """
    if state.deck_policy is not DeckPolicy.MULTI:
        return None
    preliminaries, _ = split(rounds)
    admissible = vtes_rules.admissible_final_decks(
        state.final_deck_rule, [r.result for r in preliminaries]
    )
    return None if admissible is None else sorted(admissible)
