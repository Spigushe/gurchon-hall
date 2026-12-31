"""Rule D12 of Lot 14b: a deck with a lent card is not played at three levels.

Pure functions of `app.services.vtes_rules`, on the common case table
`tests/fixtures/lent_deck_cases.json`, which the TypeScript twin also reads
(`docs/lots/14b-prets/plan.md`, C9). v2.5.1 adds to it the count of cards out and the
text of the refusal (D25, C47 and C48 of `docs/lots/14d-suites-prets/plan.md`).
"""

import json
import re
from datetime import date, timedelta
from itertools import product
from pathlib import Path

import pytest

from app.models.enums import EventTier
from app.services.vtes_rules import (
    LENT_DECK_FORBIDDEN_TIERS,
    MULTI_DECK_FORBIDDEN_TIERS,
    LentCopies,
    LoanSpan,
    lent_copies_during,
    lent_deck_issues,
    loan_line_closed_on,
    loan_runs_during,
    tournament_lent_count,
)

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "lent_deck_cases.json").read_text(
        encoding="utf-8"
    )
)


BOLD = r"\d+ (?:lent|proxy) cards?(?= during the tournament)"


def _day(value: str | None) -> date | None:
    return None if value is None else date.fromisoformat(value)


def _copies(raw: dict) -> LentCopies:
    return LentCopies(
        _day(raw["lent_on"]),
        raw["quantity"],
        tuple((date.fromisoformat(day), count) for day, count in raw["returns"]),
    )


def _copies_of_span(raw: dict) -> LentCopies:
    """A duration of the "blocked" section: a line of one copy, returned on the day of
    `closed_on`.
    """
    closed_on = _day(raw["closed_on"])
    returns = () if closed_on is None else ((closed_on, 1),)
    return LentCopies(_day(raw["lent_on"]), 1, returns)


@pytest.mark.parametrize("case", CASES["closed_on"], ids=lambda case: case["name"])
def test_closed_on_follows_the_case_table(case):
    returns = [(date.fromisoformat(day), count) for day, count in case["returns"]]
    assert loan_line_closed_on(case["quantity"], returns) == _day(case["expected"])


@pytest.mark.parametrize("case", CASES["blocked"], ids=lambda case: case["name"])
def test_lent_deck_issues_follows_the_case_table(case):
    lines = [_copies_of_span(span) for span in case["spans"]]
    issues = lent_deck_issues(
        EventTier(case["tier"]), _day(case["start"]), _day(case["end"]), lines
    )
    assert bool(issues) is case["expected"]


@pytest.mark.parametrize("case", CASES["count"], ids=lambda case: case["name"])
def test_tournament_lent_count_follows_the_case_table(case):
    lines = [_copies(line) for line in case["lines"]]
    assert (
        tournament_lent_count(lines, _day(case["start"]), _day(case["end"]))
        == case["expected"]
    )


@pytest.mark.parametrize("case", CASES["messages"], ids=lambda case: case["name"])
def test_the_lent_messages_follow_the_case_table(case):
    [message] = lent_deck_issues(
        EventTier(case["tier"]),
        _day(case["start"]),
        _day(case["end"]),
        [_copies(line) for line in case["lines"]],
        label=case["label"],
    )
    assert {"code": message.code, "params": message.params} == case["expected"]
    assert message == case["message"]
    # C50: the screen's expression only finds the quantity.
    assert re.findall(BOLD, message) == [case["strong"]]


def test_a_count_is_positive_exactly_when_a_line_runs():
    """C47: D12 refuses exactly when a line runs during the tournament."""
    days = [date(2026, 12, 8) + timedelta(days=offset) for offset in range(5)]
    returns = [(), *(((day, count),) for day in days for count in (1, 2))]
    returns += [((a, 1), (b, 1)) for a, b in product(days, days) if a < b]
    for lent_on, quantity, back, start, end in product(
        days, (1, 2), returns, days, [None, *days]
    ):
        if any(day < lent_on for day, _ in back):
            continue  # a return never precedes the loan
        copies = LentCopies(lent_on, quantity, back)
        span = LoanSpan(lent_on, loan_line_closed_on(quantity, back))
        running = loan_runs_during(span, start, end)
        assert (lent_copies_during(copies, start, end) > 0) is running


def test_the_table_covers_every_tier():
    assert {case["tier"] for case in CASES["blocked"]} == {t.value for t in EventTier}


def test_the_forbidden_tiers_are_the_three_championships():
    assert LENT_DECK_FORBIDDEN_TIERS == {
        EventTier.NATIONAL_CHAMPIONSHIP,
        EventTier.GRAND_PRIX,
        EventTier.CONTINENTAL_CHAMPIONSHIP,
    }
    # The same levels as the multi-deck rule today, but two rules.
    assert LENT_DECK_FORBIDDEN_TIERS == MULTI_DECK_FORBIDDEN_TIERS
    assert LENT_DECK_FORBIDDEN_TIERS is not MULTI_DECK_FORBIDDEN_TIERS


def test_the_message_names_the_deck_and_the_three_tiers():
    [message] = lent_deck_issues(
        EventTier.GRAND_PRIX,
        date(2026, 12, 10),
        None,
        [LentCopies(date(2026, 12, 1), 1)],
        label="Grinder#0002",
    )
    assert message.startswith("Grinder#0002 has 1 lent card during the tournament")
    for tier in ("national championship", "Grand Prix", "continental championship"):
        assert tier in message


def test_a_line_without_copies_is_refused():
    with pytest.raises(ValueError):
        loan_line_closed_on(0, [])


def test_a_running_line_runs_during_any_later_tournament():
    span = LoanSpan(date(2026, 1, 1), None)
    assert loan_runs_during(span, date(2030, 6, 1), date(2030, 6, 2))
