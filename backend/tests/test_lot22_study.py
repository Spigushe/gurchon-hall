"""Lot 22: study set of the card scan (`/etude`), benches, import and purge."""

import json
from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy.orm import sessionmaker

from app.models import (
    CardCopy,
    ScanOutcome,
    StudyPhoto,
    StudyPhotoSource,
    UserAccount,
)
from app.models.base import utcnow
from app.models.enums import UserRole
from app.services import scan_storage
from app.services.study_benches import BENCHES, BenchPhoto
from scripts import study_photos
from tests.auth_helpers import authenticated_api, log_in, make_account
from tests.helpers import add_languages, make_card, make_card_set, make_printing
from tests.scan_helpers import encoded, jpeg


@pytest.fixture
def cards(db):
    """Two cards: one in two sets, the other in one, which is a promo."""
    add_languages(db, "EN", "FR", "ES", "XX")
    old = make_card_set(db, "Jyhad", company="Wizards of the Coast")
    new = make_card_set(db, "V5", company="Paradox Interactive AB")
    promo = make_card_set(db, "Promo")
    govern = make_card(db, "Govern the Unaligned")
    deflection = make_card(db, "Deflection")
    for card, card_set in ((govern, old), (govern, new), (deflection, promo)):
        make_printing(db, card, card_set)
    db.commit()
    return {
        "govern": govern.id,
        "deflection": deflection.id,
        "old": old.id,
        "new": new.id,
        "promo": promo.id,
        "govern_vekn": govern.vekn_id,
        "deflection_vekn": deflection.vekn_id,
    }


@pytest.fixture
def people(api_client_factory, db):
    """A tester, another tester and an administrator, signed in."""
    clients = {}
    for name, role in (
        ("alice", UserRole.TESTER),
        ("bruno", UserRole.TESTER),
        ("admin", UserRole.ADMIN),
    ):
        clients[name], _ = authenticated_api(
            api_client_factory(),
            db,
            email=f"{name}@example.com",
            username=name,
            role=role,
        )
    return clients


def study_body(cards, **changes) -> dict:
    return {
        "photo": encoded(jpeg()),
        "card_id": cards["govern"],
        "card_set_id": cards["old"],
        "language_code": "EN",
        "conditions": ["glare"],
        "note": " in a sleeve ",
        **changes,
    }


def add_user_photo(db, cards, **changes) -> StudyPhoto:
    fields = {
        "id": str(uuid4()),
        "source": StudyPhotoSource.USER_SUBMITTED,
        "beta": True,
        "card_id": cards["govern"],
        "card_set_id": cards["new"],
        "language_code": "FR",
        "outcome": ScanOutcome.CORRECTED,
        "read_card_id": cards["deflection"],
        "read_card_set_id": cards["promo"],
        "read_language_code": "EN",
        "sha256": "x",
        "bytes": 1,
        **changes,
    }
    photo = StudyPhoto(**fields)
    db.add(photo)
    db.commit()
    return photo


def files() -> list[str]:
    return sorted(name for name, _ in scan_storage.study_files())


# --------------------------------------------------------------------------
# Photos
# --------------------------------------------------------------------------


def test_a_tester_manages_their_photos_and_only_theirs(people, db, cards):
    alice, bruno, admin = people["alice"], people["bruno"], people["admin"]
    url = f"/etude/photos/{uuid4()}"
    created = alice.put(url, json=study_body(cards))
    assert created.status_code == 200, created.text
    assert created.json()["note"] == "in a sleeve"
    assert created.json()["person"]["username"] == "alice"
    assert created.json()["reading"] is None
    assert alice.put(url, json=study_body(cards)).json() == created.json()

    # Somebody else's is not found, whatever the verb.
    assert bruno.get("/etude/photos").json() == {"items": [], "total": 0}
    assert bruno.get(f"{url}/image").status_code == 404
    assert bruno.patch(url, json={"note": "x"}).status_code == 404
    assert bruno.delete(url).status_code == 404
    taken = bruno.put(url, json=study_body(cards))
    assert (taken.status_code, taken.json()["code"]) == (409, "study_photo_id_taken")

    changed = alice.patch(url, json={"card_set_id": None, "conditions": []})
    assert (changed.json()["card_set_id"], changed.json()["conditions"]) == (None, [])
    assert changed.json()["language_code"] == "EN"

    image = admin.get(f"{url}/image")
    assert image.content == jpeg()
    assert image.headers["cache-control"] == "private, no-store"

    assert admin.delete(url).status_code == 204
    assert files() == []
    assert alice.get("/etude/photos").json()["total"] == 0
    assert db.query(CardCopy).count() == 0


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"card_id": 999_999, "card_set_id": None}, "card_not_found"),
        ({"card_set_id": 999_999}, "printing_not_found"),
        ({"language_code": "ZZ"}, "language_not_found"),
    ],
)
def test_a_label_outside_the_catalogue_is_refused(people, db, cards, changes, code):
    url = f"/etude/photos/{uuid4()}"
    refused = people["alice"].put(url, json=study_body(cards, **changes))
    assert (refused.status_code, refused.json()["code"]) == (404, code)
    assert (db.query(StudyPhoto).count(), files()) == (0, [])


def test_a_new_card_must_match_the_kept_set(people, cards):
    alice = people["alice"]
    url = f"/etude/photos/{uuid4()}"
    alice.put(url, json=study_body(cards))
    refused = alice.patch(url, json={"card_id": cards["deflection"]})
    assert refused.status_code == 404
    [photo] = alice.get("/etude/photos").json()["items"]
    assert photo["card_id"] == cards["govern"]


def test_a_missing_file_reads_as_a_missing_photo(people, cards):
    photo_id = str(uuid4())
    people["alice"].put(f"/etude/photos/{photo_id}", json=study_body(cards))
    scan_storage.study_path(photo_id).unlink()
    assert people["alice"].get(f"/etude/photos/{photo_id}/image").status_code == 404


def test_the_room_is_capped(people, cards, monkeypatch):
    monkeypatch.setenv("SCAN_PHOTO_MAX_BYTES", "10")
    refused = people["alice"].put(f"/etude/photos/{uuid4()}", json=study_body(cards))
    assert (refused.status_code, files()) == (507, [])


def test_the_list_filters_and_pages(people, db, cards):
    alice, admin = people["alice"], people["admin"]
    for _ in range(3):
        alice.put(f"/etude/photos/{uuid4()}", json=study_body(cards))
    add_user_photo(db, cards)
    assert alice.get("/etude/photos").json()["total"] == 3
    assert admin.get("/etude/photos").json()["total"] == 4
    page = admin.get("/etude/photos?source=study&limit=2&offset=2").json()
    assert (len(page["items"]), page["total"]) == (1, 3)


def test_a_person_to_contact_is_named_to_administrators(people, db, cards):
    player = make_account(db)
    add_user_photo(db, cards, user_id=player.id)
    add_user_photo(db, cards, read_card_id=None)
    photos = people["admin"].get("/etude/photos").json()["items"]
    assert sorted(
        (photo["person"] or {}).get("email", "") for photo in photos
    ) == ["", player.email]
    assert {photo["reading"]["card_name"] for photo in photos} == {"Deflection", None}
    assert people["alice"].get("/etude/photos").json()["total"] == 0


def test_the_study_set_requires_a_role(api, db):
    make_account(db)
    log_in(api, "joueur@example.com")
    for path in ("/etude/photos", "/etude/bancs", "/etude/bancs/all/etiquettes"):
        refused = api.get(path)
        assert (refused.status_code, refused.json()["code"]) == (
            403,
            "role_insufficient",
        )


def test_roles_are_ordered():
    levels = [role.level for role in (UserRole.USER, UserRole.TESTER, UserRole.ADMIN)]
    assert levels == sorted(set(levels))


def test_a_tester_gets_no_admin_right(people, db):
    account = db.query(UserAccount).filter_by(username="alice").one()
    assert account.role is UserRole.TESTER
    created = people["alice"].post("/langues", json={"code": "DE", "label": "German"})
    assert created.status_code == 403


# --------------------------------------------------------------------------
# Benches
# --------------------------------------------------------------------------


def test_benches_count_users_photos_everywhere_and_apart(people, db, cards):
    alice, admin = people["alice"], people["admin"]
    alice.put(f"/etude/photos/{uuid4()}", json=study_body(cards))
    add_user_photo(db, cards)
    other = {"card_id": cards["deflection"], "card_set_id": cards["promo"]}
    add_user_photo(db, cards, language_code="XX", read_card_id=None, **other)

    benches = {b["name"]: b for b in alice.get("/etude/bancs").json()}
    counts = {n: (b["count"], b["user_submitted"]) for n, b in benches.items()}
    assert counts == {
        "all": (3, 2),
        "users": (2, 2),
        "all-en": (1, 0),
        "all-fr": (1, 1),
        "all-es": (0, 0),
        "mixed": (3, 2),
        "set-extract": (2, 1),
        "old-prints": (1, 0),
        "hard": (1, 0),
    }
    assert list(counts) == list(BENCHES)

    assert alice.get("/etude/bancs/all/etiquettes").status_code == 403
    assert admin.get("/etude/bancs/nope/etiquettes").status_code == 404
    [label] = admin.get("/etude/bancs/hard/etiquettes").json()
    assert (label["vekn_id"], label["set_code"]) == (cards["govern_vekn"], "Jyhad")
    assert (label["language"], label["reading"]) == ("en", None)
    assert label["note"] == "[glare] in a sleeve"
    [given] = admin.get("/etude/bancs/all-fr/etiquettes").json()
    assert given["reading"] == {
        "vekn_id": cards["deflection_vekn"],
        "set_code": "Promo",
        "language": "en",
    }
    users = admin.get("/etude/bancs/users/etiquettes").json()
    assert {photo["language"] for photo in users} == {"fr", None}
    assert not any("person" in photo for photo in users)


def test_the_mixed_bench_is_balanced():
    def photo(index: int, language: str | None) -> BenchPhoto:
        return BenchPhoto(
            id=str(index),
            source=StudyPhotoSource.STUDY,
            language_code=language,
            card_set_id=None,
            company=None,
            printing_count=1,
            has_conditions=False,
        )

    codes = ["EN", "EN", "EN", "FR", "FR", "ES", "ES", "XX", None]
    chosen = BENCHES["mixed"]([photo(i, code) for i, code in enumerate(codes)])
    assert [p.language_code for p in chosen] == ["EN", "EN", "FR", "FR", "ES", "ES"]


# --------------------------------------------------------------------------
# Import and purge
# --------------------------------------------------------------------------


@pytest.fixture
def corpus(tmp_path):
    """A study set in the format of the `card-scan` bench."""
    folder = tmp_path / "corpus"
    (folder / "photos").mkdir(parents=True)
    (folder / "all").mkdir()
    return folder


def write_labels(corpus, cards, *changes: dict) -> list[str]:
    labels = []
    for change in changes:
        photo_id = str(uuid4())
        (corpus / "photos" / f"{photo_id}.jpg").write_bytes(jpeg())
        labels.append(
            {
                "file": f"../photos/{photo_id}.jpg",
                "cardId": cards["govern_vekn"],
                "setCode": "Jyhad",
                "language": "en",
                **change,
            }
        )
    (corpus / "all" / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
    return [label["file"][10:-4] for label in labels]


def test_import_fills_the_study_set_and_never_a_collection(db, cards, corpus):
    make_account(db)
    promo = {"cardId": cards["deflection_vekn"], "setCode": "BC014db9b6"}
    plain, hard, listed, unlisted, unknown = write_labels(
        corpus,
        cards,
        {"capture": "auto", "zoom": 2, "straightened": -3.5},
        {"note": "[blur, low-light] at night", "language": None, "setCode": None},
        promo,
        {"setCode": "BC014db9b6", "note": "[glare]"},
        {"cardId": 1},
    )
    counts = study_photos.import_photos(db, corpus)
    assert counts == {"imported": 4, "without their set": 1, "refused": 1}
    rows = {row.id: row for row in db.query(StudyPhoto)}
    assert unknown not in rows
    assert {(row.source, row.user_id, row.beta) for row in rows.values()} == {
        ("study", None, False)
    }
    assert (rows[plain].language_code, rows[plain].card_set_id) == ("EN", cards["old"])
    assert (rows[plain].capture, rows[plain].straightened) == ("auto", -3.5)
    assert rows[hard].conditions == ["blur", "low-light"]
    assert (rows[hard].note, rows[hard].language_code) == ("at night", None)
    assert rows[listed].card_set_id == cards["promo"]
    assert rows[unlisted].card_set_id is None
    assert rows[unlisted].note == "Set BC014db9b6."
    assert rows[unlisted].conditions == ["glare"]
    assert files() == sorted(rows)
    assert db.query(CardCopy).count() == 0

    again = study_photos.import_photos(db, corpus)
    assert again == {"already there": 4, "refused": 1}


def test_purge_counts_first_then_deletes(db, cards, corpus):
    old, kept = write_labels(corpus, cards, {}, {})
    study_photos.import_photos(db, corpus)
    past = utcnow().replace(year=2026)
    db.query(StudyPhoto).filter_by(id=old).update({StudyPhoto.created_at: past})
    db.commit()
    limit = date(2027, 1, 1)
    assert study_photos.purge(db, limit, None, apply=False) == 1
    assert db.query(StudyPhoto).count() == 2
    users = StudyPhotoSource.USER_SUBMITTED
    assert study_photos.purge(db, limit, users, apply=True) == 0
    assert study_photos.purge(db, limit, None, apply=True) == 1
    assert files() == [kept]


def test_the_command_line(db_engine, db, cards, corpus, monkeypatch, capsys):
    monkeypatch.setattr(study_photos, "SessionLocal", sessionmaker(db_engine))
    write_labels(corpus, cards, {})
    assert study_photos.main(["import", str(corpus)]) == 0
    assert "imported: 1" in capsys.readouterr().out
    assert study_photos.main(["import", str(corpus / "absent")]) == 1
    write_labels(corpus, cards, {"cardId": 1})
    assert study_photos.main(["import", str(corpus)]) == 1
    assert study_photos.main(["purge", "--before", "2100-01-01"]) == 0
    assert "--yes" in capsys.readouterr().out
    source = ["--source", "study", "--yes"]
    assert study_photos.main(["purge", "--before", "2100-01-01", *source]) == 0
    assert db.query(StudyPhoto).count() == 0
