"""Règle D12 du Lot 14b : un deck à carte prêtée ne se joue pas à trois niveaux.

Fonctions pures de `app.services.vtes_rules`, sur la table de cas commune
`tests/fixtures/lent_deck_cases.json`, que la jumelle TypeScript lira à
l'étape C1 (`docs/lots/14b-prets/plan.md`, C9).
"""

import json
from datetime import date
from pathlib import Path

import pytest

from app.models.enums import EventTier
from app.services.vtes_rules import (
    LENT_DECK_FORBIDDEN_TIERS,
    MULTI_DECK_FORBIDDEN_TIERS,
    LoanSpan,
    lent_deck_issues,
    loan_line_closed_on,
    loan_runs_during,
)

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "lent_deck_cases.json").read_text(
        encoding="utf-8"
    )
)


def _day(value: str | None) -> date | None:
    return None if value is None else date.fromisoformat(value)


@pytest.mark.parametrize("case", CASES["closed_on"], ids=lambda case: case["name"])
def test_closed_on_follows_the_case_table(case):
    returns = [(date.fromisoformat(day), count) for day, count in case["returns"]]
    assert loan_line_closed_on(case["quantity"], returns) == _day(case["expected"])


@pytest.mark.parametrize("case", CASES["blocked"], ids=lambda case: case["name"])
def test_lent_deck_issues_follows_the_case_table(case):
    spans = [
        LoanSpan(_day(span["lent_on"]), _day(span["closed_on"]))
        for span in case["spans"]
    ]
    issues = lent_deck_issues(
        EventTier(case["tier"]), _day(case["start"]), _day(case["end"]), spans
    )
    assert bool(issues) is case["expected"]


def test_the_table_covers_every_tier():
    assert {case["tier"] for case in CASES["blocked"]} == {t.value for t in EventTier}


def test_the_forbidden_tiers_are_the_three_championships():
    assert LENT_DECK_FORBIDDEN_TIERS == {
        EventTier.NATIONAL_CHAMPIONSHIP,
        EventTier.GRAND_PRIX,
        EventTier.CONTINENTAL_CHAMPIONSHIP,
    }
    # Les mêmes niveaux que la règle multi-deck aujourd'hui, mais deux règles.
    assert LENT_DECK_FORBIDDEN_TIERS == MULTI_DECK_FORBIDDEN_TIERS
    assert LENT_DECK_FORBIDDEN_TIERS is not MULTI_DECK_FORBIDDEN_TIERS


def test_the_message_names_the_deck_and_the_three_tiers():
    [message] = lent_deck_issues(
        EventTier.GRAND_PRIX,
        date(2026, 12, 10),
        None,
        [LoanSpan(date(2026, 12, 1), None)],
        label="Grinder#0002",
    )
    assert message.startswith("Grinder#0002 a une carte prêtée pendant le tournoi")
    for tier in ("championnat national", "Grand Prix", "championnat continental"):
        assert tier in message


def test_a_line_without_copies_is_refused():
    with pytest.raises(ValueError):
        loan_line_closed_on(0, [])


def test_a_running_line_runs_during_any_later_tournament():
    span = LoanSpan(date(2026, 1, 1), None)
    assert loan_runs_during(span, date(2030, 6, 1), date(2030, 6, 2))
