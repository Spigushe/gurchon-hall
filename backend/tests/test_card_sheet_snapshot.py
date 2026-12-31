"""Snapshot of the `GET /cartes/{id}` card sheet (Chercher lot, A1, B1).

`CardRead` kept its properties in A1, apart from the library requirement, but the
order of its properties changed (Pydantic puts inherited fields first): the
comparison bears on the **content**, never on the text. Three sheets of the krcg
fixture and of the vtescsv sample: a vampire with superior disciplines, a card with a
title requirement, a card with two types.

The technical identifiers are removed: they depend on the import's insertion order
and say nothing about the content. Types and disciplines keep their order, defined
since B1; printings, occurrences and translations, without a defined order, are
compared sorted.

To regenerate the snapshot after a wanted change of the sheet: `uv run python -m
tests.test_card_sheet_snapshot`.
"""

import json
from pathlib import Path

import pytest

from app.services.catalog_import import import_catalog, parse_library_meta

FIXTURES = Path(__file__).parent / "fixtures"
SNAPSHOT = FIXTURES / "card_sheet_snapshot.json"
SHEETS = (200025, 100002, 102308)  # Aidan Lyle, 419 Operation, Tyranny
UNORDERED = {"printings", "occurrences", "translations"}


def _is_technical_id(key: str) -> bool:
    return key == "id" or key.endswith("_id") or key.endswith("_ids")


def normalized(value):
    """Sheet without technical identifiers, lists without a defined order sorted."""
    if isinstance(value, dict):
        return {
            key: _normalized_field(key, item)
            for key, item in value.items()
            if not _is_technical_id(key)
        }
    if isinstance(value, list):
        return [normalized(item) for item in value]
    return value


def _normalized_field(key: str, item):
    result = normalized(item)
    if key in UNORDERED:
        result.sort(key=lambda entry: json.dumps(entry, sort_keys=True))
    return result


def import_fixture(db) -> None:
    vtes = json.loads((FIXTURES / "krcg_vtes.json").read_text(encoding="utf-8"))
    expansions = json.loads(
        (FIXTURES / "krcg_expansions.json").read_text(encoding="utf-8")
    )
    meta = parse_library_meta(
        (FIXTURES / "vteslibmeta_sample.csv").read_text(encoding="utf-8")
    )
    import_catalog(db, vtes, expansions, meta)


def read_sheets(api) -> dict[str, dict]:
    ids = {card["vekn_id"]: card["id"] for card in api.get("/cartes").json()}
    return {
        str(vekn_id): normalized(api.get(f"/cartes/{ids[vekn_id]}").json())
        for vekn_id in SHEETS
    }


@pytest.fixture
def catalog(db):
    import_fixture(db)


def test_card_sheets_match_the_snapshot(api, catalog):
    expected = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    assert read_sheets(api) == expected


def test_a_sheet_reads_the_same_twice(api, catalog):
    """Same response from one call to the next, to the character: the order of types and
    disciplines no longer depends on the query plan (B1).
    """
    ids = {card["vekn_id"]: card["id"] for card in api.get("/cartes").json()}
    first = api.get(f"/cartes/{ids[200025]}").content
    assert api.get(f"/cartes/{ids[200025]}").content == first


if __name__ == "__main__":  # pragma: no cover - regeneration by hand
    import shutil
    import tempfile

    from fastapi.testclient import TestClient
    from sqlalchemy.orm import Session

    from app.db.session import create_app_engine, get_session
    from app.main import app
    from app.models import Base

    with tempfile.TemporaryDirectory() as folder:
        engine = create_app_engine(f"sqlite+pysqlite:///{folder}/snapshot.db")
        Base.metadata.create_all(engine)
        with Session(engine) as session:
            import_fixture(session)

        def override_session():
            with Session(engine, expire_on_commit=False) as session:
                yield session

        app.dependency_overrides[get_session] = override_session
        # Without `with`: the lifespan, which would check the revision of
        # `backend/vtes.db`, does not run; only the throwaway database is read.
        sheets = read_sheets(TestClient(app))
        engine.dispose()
        shutil.rmtree(folder, ignore_errors=True)
    SNAPSHOT.write_text(
        json.dumps(sheets, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Instantané écrit : {SNAPSHOT}")
