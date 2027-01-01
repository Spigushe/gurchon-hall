"""Lot 22: promos of Black Chantry added to the catalogue until krcg has them."""

import json
from datetime import date

import pytest
from sqlalchemy import select

from app.models import Card, CardCopy, CardPrinting, CardSet, Language
from app.services.catalog_import import import_catalog
from app.services.catalog_promos import with_promos
from scripts.import_catalog import PROMOS_FILE
from tests.helpers import add_languages, default_user_id, unsorted_inventory_id
from tests.test_catalog_import import FIXTURES


def printing(code: str, *dates: str | None) -> dict:
    return {
        "set": {"code": code},
        "occurrences": [{"type": "Single", "date": day} for day in dates],
    }


def promo(listed: str, *details: str, card: int = 1) -> dict:
    return {"cardId": card, "name": "X", "details": list(details), "listed": listed}


def promo_dates(prints: list[dict], *promos: dict) -> list[str]:
    [card] = with_promos([{"id": 1, "prints": prints}], list(promos))
    return [
        occurrence["date"]
        for raw in card["prints"]
        if raw["set"]["code"] == "Promo"
        for occurrence in raw["occurrences"]
    ]


@pytest.mark.parametrize(
    ("prints", "promos", "expected"),
    [
        ([printing("KoT")], [promo("2025-07-11")], ["2025-07-11"]),
        # The year it announces wins over the date of the page.
        ([], [promo("2025-07-11", "April 2023 Promo")], ["2023-01-01"]),
        ([], [promo("2025-07-11", "2025 league")], ["2025-07-11"]),
        # krcg has a promo of that year, or the Promo Pack: nothing to add.
        ([printing("Promo", "2025-02-01")], [promo("2025-07-11")], ["2025-02-01"]),
        ([printing("PP3", None)], [promo("2021-10-15", "Promo Pack 3")], []),
        ([printing("PP3", None)], [promo("2021-10-15")], ["2021-10-15"]),
        # A promo of another year joins the printing krcg already has.
        (
            [printing("Promo", "2020-02-01")],
            [promo("2025-07-11"), promo("2024-01-02"), promo("2025-07-11", "foil")],
            ["2020-02-01", "2024-01-02", "2025-07-11"],
        ),
    ],
)
def test_only_the_missing_promos_are_added(prints, promos, expected):
    assert promo_dates(prints, *promos) == expected


def test_the_source_and_the_other_cards_are_untouched():
    vtes = [{"id": 1, "prints": [printing("Promo")]}, {"id": 2, "prints": []}]
    before = json.dumps(vtes)
    completed = with_promos(vtes, [promo("2025-07-11"), promo("2025-07-11", card=9)])
    assert json.dumps(vtes) == before
    assert completed[1] is vtes[1]


def test_the_list_of_the_repository_is_readable():
    promos = json.loads(PROMOS_FILE.read_text(encoding="utf-8"))["promos"]
    vtes = [{"id": entry["cardId"], "prints": []} for entry in promos]
    for card in with_promos(vtes, promos):
        for raw in card["prints"]:
            for occurrence in raw["occurrences"]:
                date.fromisoformat(occurrence["date"])


@pytest.fixture
def krcg():
    def load(name: str) -> list[dict]:
        return json.loads((FIXTURES / name).read_text(encoding="utf-8"))

    return load("krcg_vtes.json"), load("krcg_expansions.json")


def sets_of(db, vekn_id: int) -> set[str]:
    return set(
        db.scalars(
            select(CardSet.abbrev)
            .join(CardPrinting, CardPrinting.card_set_id == CardSet.id)
            .join(Card, Card.id == CardPrinting.card_id)
            .where(Card.vekn_id == vekn_id)
        )
    )


@pytest.mark.parametrize("owned", [False, True])
def test_krcg_takes_over_without_breaking_a_collection(db, krcg, owned):
    vtes, expansions = krcg
    listed = [promo("2025-07-11", "Promo Pack 9", card=100119)]
    before = {raw["id"]: raw for raw in vtes}[100119]
    original = {raw["set"]["code"] for raw in before["prints"]}

    import_catalog(db, with_promos(vtes, listed), expansions)
    assert sets_of(db, 100119) == original | {"Promo"}
    if owned:
        if db.get(Language, "EN") is None:
            add_languages(db, "EN")
        user_id = default_user_id(db)
        card_id = db.scalar(select(Card.id).where(Card.vekn_id == 100119))
        promo_set = db.scalar(select(CardSet.id).where(CardSet.abbrev == "Promo"))
        db.add(
            CardCopy(
                user_id=user_id,
                inventory_id=unsorted_inventory_id(db, user_id),
                card_id=card_id,
                language_code="EN",
                card_set_id=promo_set,
                quantity_owned=1,
            )
        )
        db.commit()

    # krcg now publishes the pack: our own promo leaves, unless an account owns it.
    before["prints"].append(printing("PP9", None))
    import_catalog(db, with_promos(vtes, listed), expansions)
    assert sets_of(db, 100119) == original | {"PP9"} | ({"Promo"} if owned else set())
