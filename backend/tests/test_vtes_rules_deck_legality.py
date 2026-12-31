"""Deck legality on the case table common with the client (Lot 15, D2).

`deck_legality_cases.json` is read here and by the vitest test of the TypeScript twin
(`frontend/src/offline/vtes/deckLegality.ts`). The server judges a deck through
`_legality_fields` (`app/services/decks.py`), which gathers the lines by card then
calls `deck_issues` (`app/services/vtes_rules.py`): this is the path the twin
reproduces, and that this test exercises.

The "unavailable" cases (`expected.available` false) only concern the client, whose
catalogue mirror can be incomplete: they are read here only to check their shape.
"""

import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.models.enums import CardCategory
from app.services import vtes_rules
from app.services.decks import _legality_fields

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "deck_legality_cases.json").read_text(
        encoding="utf-8"
    )
)["cases"]
SERVER_CASES = [case for case in CASES if case["expected"]["available"]]
CLIENT_ONLY_CASES = [case for case in CASES if not case["expected"]["available"]]
SERVER_IDS = [case["description"] for case in SERVER_CASES]


def iso(value: str | None) -> date | None:
    return date.fromisoformat(value) if value is not None else None


def card_of(raw: dict) -> SimpleNamespace:
    """A catalogue card reduced to what `_legality_fields` and `CardSummary` read: no
    need for a database for a calculation function.
    """
    return SimpleNamespace(
        id=raw["id"],
        vekn_id=100000 + raw["id"],
        name=raw["name"],
        category=CardCategory(raw["category"]),
        clan=None,
        capacity=None,
        group_code=raw["group_code"],
        advanced=raw["advanced"],
        image_url=None,
        banned_on=iso(raw["banned_on"]),
        legal_from=iso(raw["legal_from"]),
    )


def messages_of(issues: list[dict]) -> list[str]:
    return [issue["message"] for issue in issues]


def details_of(issue) -> dict:
    return {"code": issue.code, "params": issue.params, "message": str(issue)}


def entries_of(case: dict) -> list[tuple[SimpleNamespace, int]]:
    cards = {raw["id"]: card_of(raw) for raw in case["cards"]}
    return [(cards[line["card_id"]], line["quantity"]) for line in case["lines"]]


@pytest.mark.parametrize("case", SERVER_CASES, ids=SERVER_IDS)
def test_legality_follows_the_shared_case_table(case):
    on = date.fromisoformat(case["on"])
    verdict = _legality_fields(entries_of(case), on)
    expected = case["expected"]
    assert verdict["evaluated_on"] == on
    assert verdict["crypt_count"] == expected["crypt_count"]
    assert verdict["library_count"] == expected["library_count"]
    assert verdict["crypt_groups"] == expected["crypt_groups"]
    assert [c.id for c in verdict["banned_cards"]] == expected["banned_cards"]
    early = [c.id for c in verdict["not_yet_legal_cards"]]
    assert early == expected["not_yet_legal_cards"]
    assert verdict["is_legal"] is expected["is_legal"]
    assert verdict["issues"] == messages_of(expected["issues"])
    assert verdict["issue_details"] == expected["issues"]


@pytest.mark.parametrize("case", SERVER_CASES, ids=SERVER_IDS)
def test_deck_issues_alone_gives_the_same_reasons(case):
    """`deck_issues` called directly, on the pieces the case expects: the table's
    messages are indeed those of the pure function.
    """
    expected = case["expected"]
    labels = {
        raw["id"]: vtes_rules.card_label(
            raw["name"], raw["group_code"], raw["advanced"]
        )
        for raw in case["cards"]
    }
    issues = vtes_rules.deck_issues(
        expected["crypt_count"],
        expected["library_count"],
        crypt_groups=[int(group[1:]) for group in expected["crypt_groups"]],
        banned={labels[i] for i in expected["banned_cards"]},
        not_yet_legal={labels[i] for i in expected["not_yet_legal_cards"]},
    )
    assert [details_of(issue) for issue in issues] == expected["issues"]


def test_the_table_covers_every_rule_and_bound():
    codes = {i["code"] for c in SERVER_CASES for i in c["expected"]["issues"]}
    assert codes >= {
        "crypt_too_small",
        "library_too_small",
        "library_too_large",
        "crypt_groups_incompatible",
        "deck_cards_banned",
        "deck_cards_not_yet_legal",
    }
    legal_counts = {
        (c["expected"]["crypt_count"], c["expected"]["library_count"])
        for c in SERVER_CASES
        if c["expected"]["is_legal"]
    }
    assert (12, 60) in legal_counts
    assert (12, 90) in legal_counts
    assert any(
        len({line["card_id"] for line in c["lines"]}) < len(c["lines"])
        for c in SERVER_CASES
    ), "aucun cas avec une carte sous deux langues"
    assert CLIENT_ONLY_CASES, "aucun cas d'indisponibilité"


@pytest.mark.parametrize(
    "case", CLIENT_ONLY_CASES, ids=[c["description"] for c in CLIENT_ONLY_CASES]
)
def test_unavailable_cases_name_the_cards_the_mirror_lacks(case):
    """An unavailable case designates exactly the deck's cards absent from the catalogue
    or without details, sorted and without duplicates.
    """
    known = {raw["id"] for raw in case["cards"] if not raw.get("details_missing")}
    missing = sorted({line["card_id"] for line in case["lines"]} - known)
    assert case["expected"] == {"available": False, "missing_card_ids": missing}
