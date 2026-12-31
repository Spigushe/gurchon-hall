"""Score and tournament: pure functions of `app.services.vtes_rules` (Lot 7).

Rules (CLAUDE.md §5, reread in the VEKN tournament rules): VP by half points, at most
the table size; GW at 2 VP at least, at any table, certain above half of the VP the
table can distribute (rule deduced from the scale, corrected on 2026-11-02);
multi-deck forbidden at three championship levels; final deck according to the
announced rule; bounded final ranking. Only one's own VP and GW are tracked (P7).
"""

import json
from datetime import date
from pathlib import Path

import pytest

from app.models.enums import DeckPolicy, EventTier, FinalDeckRule, RoundType
from app.services.vtes_rules import (
    FINAL_TABLE_SIZE,
    GAME_WIN_MINIMUM_VP,
    MULTI_DECK_FORBIDDEN_TIERS,
    VP_STEP,
    RoundResult,
    TableLine,
    TournamentTally,
    admissible_final_decks,
    certain_game_win,
    date_range_issues,
    final_deck_issues,
    final_deck_rule_issues,
    game_win_issues,
    mono_deck_issues,
    multi_deck_tier_issues,
    ranking_issues,
    resolved_game_win,
    round_issues,
    table_issues,
    tournament_summary,
    vp_issues,
)

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "certain_game_win_cases.json").read_text(
        encoding="utf-8"
    )
)["cases"]


def test_constants_match_the_vekn_rules():
    assert (GAME_WIN_MINIMUM_VP, VP_STEP, FINAL_TABLE_SIZE) == (2.0, 0.5, 5)
    assert MULTI_DECK_FORBIDDEN_TIERS == set(EventTier) - {EventTier.STANDARD}


# --------------------------------------------------------------------------
# VP (A5)
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("player_count", "vp"),
    [(5, None), (5, 0), (5, 0.5), (5, 2.5), (5, 5), (4, 4), (2, 2)],
)
def test_plausible_victory_points(player_count, vp):
    assert vp_issues(player_count, vp) == []


def test_victory_points_above_the_table_size_are_refused():
    (issue,) = vp_issues(4, 4.5)
    assert issue == "4.5 VP at a table of 4 players: 4 at most."


@pytest.mark.parametrize("vp", [0.25, 1.3, 2.75])
def test_victory_points_come_in_half_points(vp):
    (issue,) = vp_issues(5, vp)
    assert "half points" in issue


def test_negative_victory_points_are_refused():
    assert any("Negative" in issue for issue in vp_issues(5, -0.5))


def test_victory_point_anomalies_add_up():
    assert len(vp_issues(5, -0.25)) == 2
    assert vp_issues(2, 2) == []
    assert len(vp_issues(2, 2.5)) == 1


# --------------------------------------------------------------------------
# Game Win (A4)
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "case", CASES, ids=lambda c: f"{c['player_count']}j-{c['vp']}VP"
)
def test_certain_game_win_follows_the_shared_case_table(case):
    """Same table as the TypeScript test of `certainGameWin` (A14)."""
    assert certain_game_win(case["player_count"], case["vp"]) is case["expected"]


def test_the_shared_table_covers_the_edges_named_by_the_plan():
    seen = {(c["player_count"], c["vp"]): c["expected"] for c in CASES}
    assert seen[(4, 2.5)] is True  # more than half at four
    assert seen[(4, 2)] is None  # exactly half is not enough
    assert seen[(5, 3)] is True  # more than half at five
    # Correction of 2026-11-02: half a VP caps the table at 4.5 VP at five.
    assert seen[(5, 2.5)] is True
    assert seen[(5, 2)] is None  # 2 VP at five: left to the declaration
    assert seen[(6, 2.5)] is None  # two players can finish at 2.5 at six
    assert seen[(6, 3)] is None
    assert seen[(6, 3.5)] is True


def _reachable_outcomes(player_count: int) -> set[tuple[int, ...]]:
    """All the possible game endings of a table, in half VP per seat.

    Enumeration of scale 3.7.2, independent of `certain_game_win`: a circular table
    where each player's prey is the next player still in. As long as at least two
    players are in, one of them can be ousted (1 VP to their predator) or withdraw
    (0.5 VP for them, nothing to the predator), or time can run out (0.5 VP to each
    player still in). The last one in wins 1 VP. Rarer endings (simultaneous ousts,
    VP not awarded) only lower the table's total: they make no certain GW uncertain.
    """
    outcomes: set[tuple[int, ...]] = set()
    seen: set[tuple[tuple[int, ...], tuple[int, ...]]] = set()

    def play(alive: tuple[int, ...], halves: tuple[int, ...]) -> None:
        if (alive, halves) in seen:
            return
        seen.add((alive, halves))
        if len(alive) == 1:
            final = list(halves)
            final[alive[0]] += 2
            outcomes.add(tuple(final))
            return
        timed_out = list(halves)
        for seat in alive:
            timed_out[seat] += 1
        outcomes.add(tuple(timed_out))
        for index, seat in enumerate(alive):
            predator = alive[index - 1]
            rest = alive[:index] + alive[index + 1 :]
            ousted = list(halves)
            ousted[predator] += 2
            play(rest, tuple(ousted))
            withdrawn = list(halves)
            withdrawn[seat] += 1
            play(rest, tuple(withdrawn))

    play(tuple(range(player_count)), (0,) * player_count)
    return outcomes


@pytest.mark.parametrize("player_count", [2, 3, 4, 5, 6])
def test_certain_game_win_matches_every_possible_end_of_game(player_count):
    """The deduced rule (correction of 2026-11-02) against the enumeration: a GW
    declared certain always leaves the player alone in the lead with 2 VP at least,
    and any reachable uncertain score can be matched or exceeded by another player.
    The threshold is therefore neither too low nor too high.
    """
    alone: dict[int, bool] = {}
    for outcome in _reachable_outcomes(player_count):
        for seat, mine in enumerate(outcome):
            best_other = max(outcome[:seat] + outcome[seat + 1 :])
            alone[mine] = alone.get(mine, True) and mine > best_other
    for halves, always_alone in alone.items():
        vp = halves / 2
        expected = True if always_alone and vp >= GAME_WIN_MINIMUM_VP else None
        assert certain_game_win(player_count, vp) is expected, (player_count, vp)


def test_a_certain_game_win_leaves_no_one_able_to_catch_up():
    """Invariant of the case table: if the GW is certain, the VP the table can still
    distribute (at most n, at most n − 0.5 with a half VP) cannot equal mine.
    """
    for case in CASES:
        if certain_game_win(case["player_count"], case["vp"]):
            vp, table = case["vp"], case["player_count"]
            ceiling = table - 0.5 if vp % 1 == 0.5 else table
            assert vp > ceiling - vp


def test_certain_game_win_threshold_is_a_parameter():
    assert certain_game_win(5, 3, minimum=3.5) is None
    assert certain_game_win(2, 1.5, minimum=1.5) is True


def test_game_win_below_two_victory_points_is_refused():
    (issue,) = game_win_issues(5, 1.5, True)
    assert issue == "Game Win with 1.5 VP: at least 2 are needed."


def test_a_final_is_won_below_two_victory_points():
    # 3.7.5: at a tie of VP, the best ranked of the preliminaries wins the final.
    assert game_win_issues(5, 1.5, True, is_final=True) == []
    assert game_win_issues(5, 0.5, True, is_final=True) == []
    (issue,) = game_win_issues(5, 0, True, is_final=True)
    assert issue == "Game Win with 0 VP: at least 0.5 are needed."


def test_game_win_without_victory_points_is_refused():
    (issue,) = game_win_issues(5, None, True)
    assert "no VP recorded" in issue


def test_a_certain_game_win_cannot_be_declared_absent():
    (issue,) = game_win_issues(5, 3, False)
    assert issue == (
        "3 VP at a table of 5 players: alone in the lead with at least 2 VP, the "
        "Game Win is certain."
    )
    (issue,) = game_win_issues(4, 2.5, False)
    assert issue.startswith("2.5 VP at a table of 4 players")


def test_two_and_a_half_at_five_cannot_be_declared_absent():
    # Correction of 2026-11-02: half a VP caps the table at 4.5 VP.
    (issue,) = game_win_issues(5, 2.5, False)
    assert issue == (
        "2.5 VP at a table of 5 players: alone in the lead with at least 2 VP, the "
        "Game Win is certain."
    )
    (issue,) = game_win_issues(6, 3.5, False)
    assert issue.startswith("3.5 VP at a table of 6 players")


def test_half_the_table_is_not_enough_to_impose_the_game_win():
    assert game_win_issues(4, 2, False) == []
    assert game_win_issues(4, 2, True) == []
    assert game_win_issues(6, 3, False) == []
    assert game_win_issues(6, 2.5, False) == []


@pytest.mark.parametrize(
    ("player_count", "vp", "declared"),
    [
        (5, 2, True),  # 2 VP at five: the declaration is authoritative
        (5, 2, False),
        (5, 2.5, True),
        (5, 2.5, None),  # empty: the service sets it
        (6, 2.5, False),
        (5, 3, True),
        (5, 1.5, False),
        (5, None, None),
        (5, 3, None),  # empty: the service sets it
        (5, 0, False),
    ],
)
def test_declarations_that_nothing_contradicts(player_count, vp, declared):
    assert game_win_issues(player_count, vp, declared) == []


@pytest.mark.parametrize(
    ("player_count", "vp", "declared", "expected"),
    [
        (5, 3, None, True),  # certain: set
        (5, 2, None, None),  # uncertain: left empty
        (5, 2, True, True),
        (5, 2.5, None, True),  # certain since 2026-11-02: set
        (6, 2.5, None, None),
        (6, 2.5, False, False),
        (6, 3.5, None, True),
        (4, 2.5, None, True),
    ],
)
def test_resolved_game_win(player_count, vp, declared, expected):
    assert resolved_game_win(player_count, vp, declared) is expected


# --------------------------------------------------------------------------
# Rondes (A6)
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("round_type", "in_tournament", "round_number", "round_count"),
    [
        (RoundType.CASUAL, False, None, None),
        (RoundType.PRELIMINARY, True, 1, None),
        (RoundType.PRELIMINARY, True, 3, 3),
        (RoundType.FINAL, True, None, 3),
    ],
)
def test_consistent_rounds(round_type, in_tournament, round_number, round_count):
    assert round_issues(round_type, in_tournament, round_number, round_count) == []


@pytest.mark.parametrize(
    ("round_type", "in_tournament", "round_number", "round_count", "message"),
    [
        (RoundType.CASUAL, True, None, None, "not a casual game"),
        (RoundType.PRELIMINARY, False, 1, None, "belongs to a tournament"),
        (RoundType.FINAL, False, None, None, "belongs to a tournament"),
        (RoundType.PRELIMINARY, True, None, None, "has its number"),
        (RoundType.FINAL, True, 4, None, "Only a preliminary round"),
        (RoundType.CASUAL, False, 2, None, "Only a preliminary round"),
        (RoundType.PRELIMINARY, True, 4, 3, "Round 4 of a tournament with 3 round(s)."),
    ],
)
def test_inconsistent_rounds(
    round_type, in_tournament, round_number, round_count, message
):
    issues = round_issues(round_type, in_tournament, round_number, round_count)
    assert any(message in issue for issue in issues), issues


# --------------------------------------------------------------------------
# Single-deck (A7) and multi-deck (A11)
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "deck_ids", [[], [None], [7], [7, 7, None, 7], [None, None]]
)
def test_mono_deck_with_a_single_deck(deck_ids):
    assert mono_deck_issues(deck_ids) == []


def test_mono_deck_with_two_decks_names_them():
    (issue,) = mono_deck_issues([7, None, 9], {7: "Banu Princes", 9: "Malkavien"})
    assert issue == (
        "Single-deck tournament played with several decks: Banu Princes, Malkavien."
    )


def test_mono_deck_message_falls_back_on_the_identifier():
    (issue,) = mono_deck_issues([7, 9])
    assert "deck 7, deck 9" in issue


@pytest.mark.parametrize("tier", sorted(MULTI_DECK_FORBIDDEN_TIERS))
def test_multi_deck_is_forbidden_at_championship_tiers(tier):
    assert multi_deck_tier_issues(DeckPolicy.MULTI, tier)
    assert multi_deck_tier_issues(DeckPolicy.MONO, tier) == []


def test_multi_deck_is_allowed_at_a_standard_event():
    assert multi_deck_tier_issues(DeckPolicy.MULTI, EventTier.STANDARD) == []


@pytest.mark.parametrize("rule", list(FinalDeckRule))
def test_a_final_deck_rule_only_makes_sense_in_multi_deck(rule):
    assert final_deck_rule_issues(DeckPolicy.MONO, rule)
    assert final_deck_rule_issues(DeckPolicy.MULTI, rule) == []


@pytest.mark.parametrize("policy", list(DeckPolicy))
def test_an_unknown_final_deck_rule_is_always_allowed(policy):
    assert final_deck_rule_issues(policy, None) == []


# --------------------------------------------------------------------------
# Final deck (A11)
# --------------------------------------------------------------------------


def r(deck_id, vp=None, gw=None):
    return RoundResult(deck_id=deck_id, victory_points=vp, game_win=gw)


def test_nothing_is_checkable_without_a_rule():
    assert admissible_final_decks(None, [r(1, 3, True)]) is None


def test_nothing_is_checkable_without_a_preliminary_played_with_a_deck():
    rule = FinalDeckRule.BEST_PERFORMING
    assert admissible_final_decks(rule, []) is None
    assert admissible_final_decks(rule, [r(None, 4, True)]) is None


def test_free_choice_admits_every_deck_of_the_preliminaries():
    rounds = [r(1, 0), r(2, 3, True), r(1, 1)]
    assert admissible_final_decks(FinalDeckRule.FREE_CHOICE, rounds) == {1, 2}


def test_free_choice_with_a_round_without_deck_is_not_checkable():
    """The round without a deck may have been played with the final's deck: refusing
    would be stricter than the rules (review of step A2).
    """
    rounds = [r(None, 2), r(2, 1)]
    assert admissible_final_decks(FinalDeckRule.FREE_CHOICE, rounds) is None
    assert final_deck_issues(FinalDeckRule.FREE_CHOICE, rounds, 1) == []


def test_best_deck_is_decided_by_game_wins_first():
    rounds = [r(1, 3.5), r(2, 2, True)]
    assert admissible_final_decks(FinalDeckRule.BEST_PERFORMING, rounds) == {2}


def test_best_deck_is_decided_by_victory_points_next():
    rounds = [r(1, 2, True), r(2, 3, True), r(3, 1.5)]
    assert admissible_final_decks(FinalDeckRule.BEST_PERFORMING, rounds) == {2}


def test_a_tie_on_game_wins_and_victory_points_admits_both_decks():
    """Without TP, the third criterion of the rules, the tie is not decided."""
    rounds = [r(1, 3, True), r(2, 3, True), r(3, 1)]
    assert admissible_final_decks(FinalDeckRule.BEST_PERFORMING, rounds) == {1, 2}


def test_best_deck_is_judged_on_a_single_round_not_a_sum():
    """"Best round", not best total: two average rounds with deck 1 do not beat a good
    round with deck 2 (3.1.5a).
    """
    rounds = [r(1, 2, True), r(1, 2, True), r(2, 3, True)]
    assert admissible_final_decks(FinalDeckRule.BEST_PERFORMING, rounds) == {2}


def test_a_round_whose_victory_points_are_missing_may_be_the_best():
    """VP not entered do not count as 0: the round may be the best, its deck is
    admitted.
    """
    rounds = [r(1), r(2, 0.5)]
    assert admissible_final_decks(FinalDeckRule.BEST_PERFORMING, rounds) == {1, 2}
    assert admissible_final_decks(FinalDeckRule.BEST_PERFORMING, [r(1), r(2)]) == {
        1,
        2,
    }


def test_a_deckless_round_that_could_be_the_best_makes_it_uncheckable():
    rule = FinalDeckRule.BEST_PERFORMING
    # Round 1: 3 VP and GW, deck not entered; round 2: deck B, 1 VP.
    assert admissible_final_decks(rule, [r(None, 3, True), r(2, 1)]) is None
    assert final_deck_issues(rule, [r(None, 3, True), r(2, 1)], 1) == []
    # At a tie with the best known round: its deck would have been admitted.
    assert admissible_final_decks(rule, [r(None, 2, True), r(2, 2, True)]) is None
    # Missing VP: it may just as well be the best.
    assert admissible_final_decks(rule, [r(None), r(2, 3, True)]) is None


def test_a_deckless_round_below_the_best_does_not_matter():
    rule = FinalDeckRule.BEST_PERFORMING
    rounds = [r(None, 1), r(1, 3, True), r(2, 2)]
    assert admissible_final_decks(rule, rounds) == {1}
    (issue,) = final_deck_issues(rule, rounds, 2)
    assert "best deck of the preliminaries: deck 1" in issue


def test_a_final_with_the_best_deck_passes():
    rounds = [r(1, 3, True), r(2, 1)]
    assert final_deck_issues(FinalDeckRule.BEST_PERFORMING, rounds, 1) == []


def test_a_final_with_either_tied_deck_passes():
    rounds = [r(1, 3, True), r(2, 3, True)]
    for final_deck in (1, 2):
        assert (
            final_deck_issues(FinalDeckRule.BEST_PERFORMING, rounds, final_deck)
            == []
        )


def test_a_final_with_another_deck_names_the_expected_one():
    rounds = [r(1, 3, True), r(2, 1)]
    (issue,) = final_deck_issues(
        FinalDeckRule.BEST_PERFORMING, rounds, 2, {1: "Banu Princes", 2: "Malkavien"}
    )
    assert issue == (
        "Final played with Malkavien; best deck of the preliminaries: Banu Princes."
    )


def test_a_free_choice_final_with_an_unplayed_deck_is_refused():
    (issue,) = final_deck_issues(FinalDeckRule.FREE_CHOICE, [r(1), r(2)], 3)
    assert issue == (
        "Final played with deck 3, which played no preliminary; "
        "deck(s) allowed: deck 1, deck 2."
    )


@pytest.mark.parametrize(
    ("rule", "rounds", "final_deck"),
    [
        (FinalDeckRule.BEST_PERFORMING, [r(1, 3, True)], None),
        (None, [r(1, 3, True)], 2),
        (FinalDeckRule.BEST_PERFORMING, [r(None, 3, True)], 2),
        (FinalDeckRule.FREE_CHOICE, [r(None), r(1)], 2),
    ],
)
def test_an_uncheckable_final_is_not_refused(rule, rounds, final_deck):
    assert final_deck_issues(rule, rounds, final_deck) == []


# --------------------------------------------------------------------------
# Final ranking (A12)
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("ranking", "player_count", "played_final", "final_gw"),
    [
        (None, 27, True, True),
        (3, 27, False, None),
        (27, 27, False, None),
        (12, None, False, None),
        (1, 27, True, True),  # final won with GW
        (1, 27, True, False),  # final won without GW (1.5 VP alone in the lead)
        (2, 27, True, False),  # final lost
        (5, 27, True, None),
        (6, 27, False, None),  # without final
    ],
)
def test_plausible_rankings(ranking, player_count, played_final, final_gw):
    assert ranking_issues(ranking, player_count, played_final, final_gw) == []


def test_ranking_beyond_the_player_count():
    (issue,) = ranking_issues(28, 27, False, None)
    assert issue == "Ranked 28 in a tournament of 27 players."


def test_a_finalist_ranks_between_one_and_five():
    (issue,) = ranking_issues(6, 27, True, False)
    assert "between 1 and 5" in issue


def test_a_game_win_in_the_final_means_first_place():
    (issue,) = ranking_issues(2, 27, True, True)
    assert "gives the victory" in issue
    (issue,) = ranking_issues(5, 27, True, True)
    assert "gives the victory" in issue


def test_ranking_anomalies_add_up():
    assert len(ranking_issues(6, 27, True, True)) == 2
    assert len(ranking_issues(28, 27, True, True)) == 3


# --------------------------------------------------------------------------
# Table (A2, A5) and dates
# --------------------------------------------------------------------------


def line(player_id, is_me=False, seat=None):
    return TableLine(player_id=player_id, is_me=is_me, seat=seat)


@pytest.mark.parametrize(
    "lines",
    [
        [line(1, True)],
        [line(1, True, 3), line(2, seat=1), line(3)],
        [line(1, True, 5), line(2), line(3), line(4), line(5, seat=4)],
    ],
)
def test_tables_that_hold_together(lines):
    assert table_issues(5, lines) == []


@pytest.mark.parametrize(
    ("lines", "message"),
    [
        ([line(2)], "does not include my seat"),
        ([line(1, True), line(1, True)], "includes me more than once"),
        ([line(1, True), line(2), line(2)], "same player"),
        ([line(1, True, 2), line(2, seat=2)], "same seat"),
        (
            [line(1, True), line(2), line(3), line(4), line(5)],
            "5 lines for a table of 4 players.",
        ),
        ([line(1, True, 5)], "Seat beyond the table"),
    ],
)
def test_tables_that_do_not(lines, message):
    issues = table_issues(4, lines)
    assert any(message in issue for issue in issues), issues


def test_a_me_designated_twice_is_caught_once_resolved():
    """`{"me": true}` and the identifier of "Moi" designate the same player: the
    duplicate only appears after resolution, hence this check at the service.
    """
    issues = table_issues(4, [line(1, True), line(1, True)])
    assert "The table includes me more than once." in issues
    assert "The table names the same player more than once." in issues


def test_a_tournament_does_not_end_before_it_starts():
    assert date_range_issues(date(2026, 10, 24), None) == []
    assert date_range_issues(date(2026, 10, 24), date(2026, 10, 24)) == []
    (issue,) = date_range_issues(date(2026, 10, 24), date(2026, 10, 23))
    assert issue == "The tournament ends (2026-10-23) before it starts (2026-10-24)."


# --------------------------------------------------------------------------
# Bilan (A12)
# --------------------------------------------------------------------------


def test_summary_of_a_tournament_with_a_final():
    tally = tournament_summary(
        [r(1, 3, True), r(2, 1.5, False), r(1, 3, True)], r(1, 2.5, True)
    )
    assert tally == TournamentTally(
        preliminary_game_wins=2,
        preliminary_victory_points=7.5,
        rounds_played=3,
        final_victory_points=2.5,
        final_game_win=True,
    )


def test_summary_without_a_final_leaves_the_final_empty():
    tally = tournament_summary([r(1, 2, None)], None)
    assert (tally.final_victory_points, tally.final_game_win) == (None, None)
    assert (tally.preliminary_game_wins, tally.rounds_played) == (0, 1)


def test_summary_counts_missing_results_as_nothing():
    tally = tournament_summary([r(None), r(None, 1)], r(None))
    assert tally.preliminary_victory_points == 1
    assert (tally.final_victory_points, tally.final_game_win) == (0, False)


def test_summary_of_an_empty_tournament():
    assert tournament_summary([], None) == TournamentTally(0, 0, 0, None, None)
