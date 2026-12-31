"""Rule D20 of Lot 14b: no proxy in championship (VEKN 4.5).

Pure functions of `app.services.vtes_rules`, on the common case table
`tests/fixtures/proxy_deck_cases.json`, which the TypeScript twin also reads
(`docs/lots/14b-prets/plan.md`, C25; "messages" section: C48 of
`docs/lots/14d-suites-prets/plan.md`). A borrowed card that takes the place of a
proxy counts as real if it is in the deck from the first to the last day of the
tournament (D19, D20).
"""

import json
import re
from datetime import date
from pathlib import Path

import pytest

from app.models.enums import EventTier
from app.services.vtes_rules import (
    LENT_DECK_FORBIDDEN_TIERS,
    MULTI_DECK_FORBIDDEN_TIERS,
    PROXY_FORBIDDEN_TIERS,
    BorrowedCopies,
    DeckProxyLine,
    borrowed_outstanding,
    borrowed_throughout,
    proxy_deck_issues,
    tournament_proxy_count,
)

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "proxy_deck_cases.json").read_text(
        encoding="utf-8"
    )
)


BOLD = r"\d+ (?:lent|proxy) cards?(?= during the tournament)"


def _day(value: str | None) -> date | None:
    return None if value is None else date.fromisoformat(value)


def _copies(raw: dict) -> BorrowedCopies:
    return BorrowedCopies(
        _day(raw["lent_on"]),
        raw["quantity"],
        tuple((date.fromisoformat(day), count) for day, count in raw["returns"]),
    )


def _lines(raw: list[dict]) -> list[DeckProxyLine]:
    return [
        DeckProxyLine(
            line["proxy_quantity"], tuple(_copies(c) for c in line["borrowed"])
        )
        for line in raw
    ]


@pytest.mark.parametrize("case", CASES["throughout"], ids=lambda case: case["name"])
def test_borrowed_throughout_follows_the_case_table(case):
    copies = _copies(case["copies"])
    assert (
        borrowed_throughout(copies, _day(case["start"]), _day(case["end"]))
        == case["expected"]
    )


@pytest.mark.parametrize("case", CASES["count"], ids=lambda case: case["name"])
def test_tournament_proxy_count_follows_the_case_table(case):
    lines = _lines(case["lines"])
    start, end = _day(case["start"]), _day(case["end"])
    assert tournament_proxy_count(lines, start, end) == case["expected"]
    issues = proxy_deck_issues(EventTier(case["tier"]), start, end, lines)
    refused = case["expected"] > 0 and EventTier(case["tier"]) in PROXY_FORBIDDEN_TIERS
    assert bool(issues) is refused


@pytest.mark.parametrize("case", CASES["messages"], ids=lambda case: case["name"])
def test_the_proxy_messages_follow_the_case_table(case):
    [message] = proxy_deck_issues(
        EventTier(case["tier"]),
        _day(case["start"]),
        _day(case["end"]),
        _lines(case["lines"]),
        label=case["label"],
    )
    assert {"code": message.code, "params": message.params} == case["expected"]
    assert message == case["message"]
    # C50: the screen's expression only finds the quantity.
    assert re.findall(BOLD, message) == [case["strong"]]


def test_the_table_covers_every_tier():
    assert {case["tier"] for case in CASES["count"]} == {t.value for t in EventTier}


def test_the_forbidden_tiers_are_the_three_championships_in_a_constant_apart():
    assert PROXY_FORBIDDEN_TIERS == {
        EventTier.NATIONAL_CHAMPIONSHIP,
        EventTier.GRAND_PRIX,
        EventTier.CONTINENTAL_CHAMPIONSHIP,
    }
    # The same levels as multi-deck and D12 today, but three rules.
    assert PROXY_FORBIDDEN_TIERS == MULTI_DECK_FORBIDDEN_TIERS
    assert PROXY_FORBIDDEN_TIERS is not MULTI_DECK_FORBIDDEN_TIERS
    assert PROXY_FORBIDDEN_TIERS is not LENT_DECK_FORBIDDEN_TIERS


def test_the_message_names_the_deck_the_count_and_the_rule():
    [message] = proxy_deck_issues(
        EventTier.GRAND_PRIX,
        date(2026, 12, 10),
        None,
        [DeckProxyLine(2)],
        label="Grinder#0002",
    )
    assert message.startswith("Grinder#0002 plays 2 proxy cards during the tournament")
    for words in ("national championship", "Grand Prix", "continental championship"):
        assert words in message
    assert "VEKN 4.5" in message


def test_a_deck_without_lines_plays_no_proxy():
    assert proxy_deck_issues(EventTier.GRAND_PRIX, date(2026, 12, 10), None, []) == []


def test_outstanding_counts_every_return_whatever_its_date():
    copies = BorrowedCopies(
        date(2026, 12, 1), 3, ((date(2026, 12, 20), 1), (date(2026, 12, 5), 1))
    )
    assert borrowed_outstanding(copies) == 1
    over = BorrowedCopies(date(2026, 12, 1), 1, ((date(2026, 12, 2), 2),))
    assert borrowed_outstanding(over) == 0
