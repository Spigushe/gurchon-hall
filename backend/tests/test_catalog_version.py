"""Version of the catalogue (Lot 22): what tells a device to download it again."""

import copy
import json
from pathlib import Path

import pytest

from app.models import Card
from app.services.catalog import VERSION_PAGE, read_version
from app.services.catalog_import import import_catalog

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def krcg():
    def load(name):
        return json.loads((FIXTURES / name).read_text(encoding="utf-8"))

    return load("krcg_vtes.json"), load("krcg_expansions.json")


def test_no_version_before_the_first_import(db, api):
    assert read_version(db) is None
    response = api.get("/cartes/version")
    assert response.status_code == 200
    assert response.json() == {"version": None}


def test_the_route_returns_what_the_import_wrote(db, api, krcg):
    import_catalog(db, *krcg)
    version = read_version(db)
    assert version is not None and len(version) == 64
    assert api.get("/cartes/version").json() == {"version": version}


def test_replaying_the_same_import_keeps_the_version(db, krcg):
    import_catalog(db, *krcg)
    before = read_version(db)
    import_catalog(db, *krcg)
    assert read_version(db) == before


@pytest.mark.parametrize("change", ["text", "printing", "translation", "new card"])
def test_any_change_a_device_would_see_changes_the_version(db, krcg, change):
    vtes, expansions = krcg
    import_catalog(db, vtes, expansions)
    before = read_version(db)

    changed = copy.deepcopy(vtes)
    translated = next(card for card in changed if card.get("i18n"))
    if change == "text":
        changed[0]["text"] = "Other."
    elif change == "printing":
        # The same card, no longer printed in one of its sets.
        card = next(card for card in changed if len(card["prints"]) > 1)
        card["prints"] = card["prints"][:1]
    elif change == "translation":
        next(iter(translated["i18n"].values()))["name"] = "Autre nom"
    else:
        changed.append({**changed[0], "id": 299999})
    import_catalog(db, changed, expansions)

    assert read_version(db) != before


def test_a_failed_import_keeps_the_version(db, krcg):
    vtes, expansions = krcg
    import_catalog(db, vtes, expansions)
    before = read_version(db)
    with pytest.raises(KeyError):
        import_catalog(db, [*vtes, {"id": 299999}], expansions)
    assert read_version(db) == before


def test_cards_beyond_the_first_page_count(db, krcg, monkeypatch):
    monkeypatch.setattr("app.services.catalog.VERSION_PAGE", 3)
    import_catalog(db, *krcg)
    assert db.query(Card).count() > 3
    small_pages = read_version(db)
    monkeypatch.setattr("app.services.catalog.VERSION_PAGE", VERSION_PAGE)
    import_catalog(db, *krcg)
    assert read_version(db) == small_pages
