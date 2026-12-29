"""Légalité d'un deck sur la table de cas commune au client (Lot 15, D2).

`deck_legality_cases.json` est lue ici et par le test vitest de la jumelle
TypeScript (`frontend/src/offline/vtes/deckLegality.ts`). Le serveur juge un
deck par `_legality_fields` (`app/services/decks.py`), qui réunit les lignes
par carte puis appelle `deck_issues` (`app/services/vtes_rules.py`) : c'est ce
chemin que la jumelle reproduit, et que ce test exerce.

Les cas « indisponible » (`expected.available` faux) ne concernent que le
client, dont le miroir du catalogue peut être incomplet : ils sont lus ici
seulement pour vérifier leur forme.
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
    """Une carte du catalogue réduite à ce que lisent `_legality_fields` et
    `CardSummary` : pas besoin de base pour une fonction de calcul."""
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
    assert verdict["issues"] == expected["issues"]


@pytest.mark.parametrize("case", SERVER_CASES, ids=SERVER_IDS)
def test_deck_issues_alone_gives_the_same_reasons(case):
    """`deck_issues` appelé directement, sur les pièces que le cas attend :
    les messages de la table sont bien ceux de la fonction pure."""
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
    assert issues == expected["issues"]


def test_the_table_covers_every_rule_and_bound():
    issues = [issue for case in SERVER_CASES for issue in case["expected"]["issues"]]
    for start in (
        "Crypt trop petite : 11 ",
        "Library trop petite : 59 ",
        "Library trop grande : 91 ",
        "Groupes de crypt incompatibles",
        "Carte(s) bannie(s)",
        "Carte(s) pas encore légale(s)",
    ):
        assert any(issue.startswith(start) for issue in issues), start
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
    """Un cas indisponible désigne exactement les cartes du deck absentes du
    catalogue ou sans détails, triées et sans doublon."""
    known = {raw["id"] for raw in case["cards"] if not raw.get("details_missing")}
    missing = sorted({line["card_id"] for line in case["lines"]} - known)
    assert case["expected"] == {"available": False, "missing_card_ids": missing}
