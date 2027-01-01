"""Lot 22: scans waiting for validation (`/scans`), `scan.*` operations, sharing with
the study set and cleaning."""

import logging
import os
import time
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import main
from app.models import CardCopy, Scan, StudyPhoto, SyncOperation, UserAccount
from app.models.base import utcnow
from app.services import scan_storage, scans
from tests.auth_helpers import log_in, make_account
from tests.helpers import (
    add_languages,
    login_default_account,
    make_card,
    make_card_set,
    make_printing,
)
from tests.scan_helpers import encoded, exif, jpeg


@pytest.fixture
def cards(db):
    """Two cards: one in two sets, the other in one."""
    add_languages(db, "EN", "FR", "ES", "XX")
    old, new = make_card_set(db, "Jyhad"), make_card_set(db, "V5")
    govern, deflection = make_card(db, "Govern"), make_card(db, "Deflection")
    for card, card_set in ((govern, old), (govern, new), (deflection, new)):
        make_printing(db, card, card_set)
    db.commit()
    return {
        "govern": govern.id,
        "deflection": deflection.id,
        "old": old.id,
        "new": new.id,
    }


@pytest.fixture
def api(api, db, cards):
    return login_default_account(api, db)


@pytest.fixture
def sharing(api, draw):
    """An account that shares its scans, every draw won."""
    assert api.put("/moi/partage-scans", json={"enabled": True}).status_code == 200
    draw(0)


@pytest.fixture
def draw(monkeypatch):
    def fix(value: float) -> None:
        monkeypatch.setattr(scans.random, "random", lambda: value)

    return fix


def scan_body(cards, **changes) -> dict:
    return {
        "photo": encoded(jpeg(exif(6))),
        "taken_at": datetime.now(UTC).isoformat(),
        "card_ids": [cards["govern"], cards["deflection"]],
        "card_set_id": cards["new"],
        "set_sure": True,
        "language_code": "EN",
        "read_ms": 1200,
        "capture": "auto",
        "zoom": 2,
        "device": "Pixel 9",
        "browser": "Chrome 143",
        **changes,
    }


def answer(cards, **changes) -> dict:
    return {
        "card_id": cards["govern"],
        "card_set_id": cards["new"],
        "language_code": "EN",
        **changes,
    }


def send(api, cards, scan_id=None, **changes) -> str:
    scan_id = str(scan_id or uuid4())
    response = api.put(f"/scans/{scan_id}", json=scan_body(cards, **changes))
    assert response.status_code == 200, response.text
    return scan_id


def confirm(api, scan_id, body):
    return api.post(f"/scans/{scan_id}/validation", json=body)


def sync(api, type_, **fields) -> dict:
    operation = {
        "type": type_,
        "operation_id": str(uuid4()),
        "recorded_at": "2027-01-01T20:00:00+01:00",
        **fields,
    }
    response = api.post("/sync", json={"operations": [operation]})
    assert response.status_code == 200, response.text
    return response.json()["results"][0]


def owned(db) -> dict[tuple, int]:
    rows = db.execute(
        select(
            CardCopy.card_id,
            CardCopy.card_set_id,
            CardCopy.language_code,
            CardCopy.quantity_owned,
        )
    )
    return {tuple(row[:3]): row[3] for row in rows}


def pending_files() -> list[str]:
    return sorted(name for _, name, _ in scan_storage.pending_files())


def study_rows(db) -> list[StudyPhoto]:
    db.expire_all()
    return list(db.scalars(select(StudyPhoto)))


# --------------------------------------------------------------------------
# Reception
# --------------------------------------------------------------------------


def test_a_scan_is_visible_from_another_device(api, api_client_factory, cards):
    scan_id = send(api, cards)
    other = api_client_factory()
    log_in(other, "joueur@example.com")
    [scan] = other.get("/scans").json()
    assert scan["id"] == scan_id
    assert scan["card_ids"] == [cards["govern"], cards["deflection"]]
    assert (scan["card_set_id"], scan["set_sure"]) == (cards["new"], True)
    lifetime = datetime.fromisoformat(scan["expires_at"]) - datetime.fromisoformat(
        scan["taken_at"]
    )
    assert lifetime == timedelta(days=7)
    image = other.get(f"/scans/{scan_id}/image")
    assert image.headers["content-type"] == "image/jpeg"
    assert image.headers["cache-control"] == "private, no-store"
    assert b"GPS!" not in image.content


def test_a_scan_is_invisible_to_another_account(api, api_client_factory, db, cards):
    scan_id = send(api, cards)
    make_account(db, email="other@example.com", username="other")
    other = api_client_factory()
    log_in(other, "other@example.com")
    assert other.get("/scans").json() == []
    assert other.get(f"/scans/{scan_id}/image").status_code == 404
    # The same identifier is free for them, and reveals nothing.
    send(other, cards, scan_id, photo=encoded(jpeg()))
    assert other.delete(f"/scans/{scan_id}").status_code == 204
    assert [scan["id"] for scan in api.get("/scans").json()] == [scan_id]
    assert api.get(f"/scans/{scan_id}/image").status_code == 200


def test_sending_again_changes_nothing_and_restores_a_lost_file(api, db, cards):
    scan_id = send(api, cards)
    [(_, _, path)] = scan_storage.pending_files()
    path.unlink()
    assert api.get(f"/scans/{scan_id}/image").status_code == 404
    send(api, cards, scan_id)
    assert api.get(f"/scans/{scan_id}/image").status_code == 200
    assert len(api.get("/scans").json()) == 1
    other = api.put(
        f"/scans/{scan_id}", json=scan_body(cards, photo=encoded(jpeg()))
    )
    assert (other.status_code, other.json()["code"]) == (409, "scan_id_taken")


def test_references_the_catalogue_ignores_are_dropped(api, cards):
    send(
        api,
        cards,
        card_ids=[999_999, cards["deflection"]],
        card_set_id=999_999,
        language_code="ZZ",
    )
    [scan] = api.get("/scans").json()
    assert scan["card_ids"] == [cards["deflection"]]
    assert (scan["card_set_id"], scan["language_code"]) == (None, None)


def test_a_future_date_counts_as_now(api, cards):
    send(api, cards, taken_at="2099-01-01T00:00:00Z")
    [scan] = api.get("/scans").json()
    assert datetime.fromisoformat(scan["taken_at"]) <= datetime.now(UTC)


def test_an_old_scan_is_refused(api, cards):
    old = (datetime.now(UTC) - timedelta(days=8)).isoformat()
    refused = api.put(f"/scans/{uuid4()}", json=scan_body(cards, taken_at=old))
    assert (refused.status_code, refused.json()["code"]) == (409, "scan_expired")


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"photo": encoded(b"nope")}, "photo"),
        ({"photo": "§"}, "photo"),
        ({"card_ids": [1, 2, 3, 4]}, "card_ids"),
        ({"taken_at": "2027-01-01T00:00:00"}, "taken_at"),
        ({"email": "a@example.com"}, "email"),
    ],
)
def test_a_malformed_scan_is_a_422(api, db, cards, changes, field):
    response = api.put(f"/scans/{uuid4()}", json=scan_body(cards, **changes))
    assert response.status_code == 422
    assert field in response.json()["detail"][0]["loc"]
    assert db.query(Scan).count() == 0
    assert pending_files() == []


def test_the_limit_of_an_account(api, cards, monkeypatch):
    monkeypatch.setattr(scans, "MAX_PENDING_SCANS", 1)
    first = send(api, cards)
    refused = api.put(f"/scans/{uuid4()}", json=scan_body(cards))
    assert (refused.status_code, refused.json()["code"]) == (507, "scan_limit_reached")
    # The scan already there can still be sent again, and handling it makes room.
    send(api, cards, first)
    api.delete(f"/scans/{first}")
    send(api, cards)


def test_the_room_on_the_server_is_capped(api, cards, monkeypatch):
    monkeypatch.setenv("SCAN_PHOTO_MAX_BYTES", "10")
    refused = api.put(f"/scans/{uuid4()}", json=scan_body(cards))
    assert (refused.status_code, refused.json()["code"]) == (507, "photo_storage_full")
    assert api.get("/scans").json() == []


# --------------------------------------------------------------------------
# Answer
# --------------------------------------------------------------------------


def test_validating_adds_one_copy_on_top(api, db, cards):
    key = (cards["govern"], cards["new"], "EN")
    for expected in (1, 2):
        response = confirm(api, send(api, cards), answer(cards))
        assert response.status_code == 200, response.text
        assert response.json()["quantity_owned"] == expected
    assert owned(db) == {key: 2}
    assert api.get("/scans").json() == []
    assert pending_files() == []


def test_the_copy_goes_to_the_chosen_storage(api, cards):
    binder = api.post("/inventaires", json={"name": "Binder", "kind": "binder"}).json()
    body = answer(cards, inventory={"inventory_id": binder["id"]})
    response = confirm(api, send(api, cards), body)
    assert response.json()["inventory_id"] == binder["id"]


def test_a_scan_is_only_handled_once(api, db, cards):
    scan_id = send(api, cards)
    assert confirm(api, scan_id, answer(cards)).status_code == 200
    again = confirm(api, scan_id, answer(cards, language_code="FR"))
    assert (again.status_code, again.json()["code"]) == (409, "scan_already_handled")
    resent = api.put(f"/scans/{scan_id}", json=scan_body(cards))
    assert resent.json()["code"] == "scan_already_handled"
    assert api.delete(f"/scans/{scan_id}").status_code == 204
    assert list(owned(db).values()) == [1]
    row = db.query(Scan).one()
    kept = (row.card_ids, row.card_set_id, row.language_code, row.sha256, row.device)
    assert kept == ([], None, None, None, None)


def test_a_scan_never_sent_still_adds_its_card(api, db, cards):
    scan_id = str(uuid4())
    assert confirm(api, scan_id, answer(cards)).status_code == 200
    # Its photo, sent too late, is not filed.
    late = api.put(f"/scans/{scan_id}", json=scan_body(cards))
    assert (late.status_code, pending_files()) == (409, [])
    assert confirm(api, scan_id, answer(cards)).status_code == 409
    assert list(owned(db).values()) == [1]


def test_an_expired_scan_still_adds_its_card_without_sharing(
    api, db, cards, sharing
):
    scan_id = send(api, cards)
    db.query(Scan).update({Scan.taken_at: utcnow() - timedelta(days=8)})
    db.commit()
    assert api.get("/scans").json() == []
    assert confirm(api, scan_id, answer(cards)).status_code == 200
    assert list(owned(db).values()) == [1]
    assert study_rows(db) == []


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"card_set_id": 999_999}, "printing_not_found"),
        ({"card_id": 999_999}, "printing_not_found"),
        ({"language_code": "ZZ"}, "language_not_found"),
        ({"inventory": {"inventory_id": 999_999}}, "inventory_not_found"),
    ],
)
def test_a_refused_answer_leaves_the_scan_waiting(
    api, db, cards, sharing, change, code
):
    scan_id = send(api, cards)
    refused = confirm(api, scan_id, answer(cards, **change))
    assert (refused.status_code, refused.json()["code"]) == (404, code)
    assert [scan["id"] for scan in api.get("/scans").json()] == [scan_id]
    assert api.get(f"/scans/{scan_id}/image").status_code == 200
    assert (owned(db), study_rows(db)) == ({}, [])


def test_the_entry_has_a_ceiling(api, db, cards):
    api.post("/stock", json=answer(cards, quantity_owned=2**31 - 1))
    refused = confirm(api, send(api, cards), answer(cards))
    assert (refused.status_code, refused.json()["code"]) == (409, "card_copy_overflow")
    assert len(api.get("/scans").json()) == 1


def test_discarding_adds_nothing_and_never_shares(api, db, cards, sharing):
    scan_id = send(api, cards)
    for _ in range(2):
        assert api.delete(f"/scans/{scan_id}").status_code == 204
    assert api.get("/scans").json() == []
    assert (owned(db), study_rows(db), pending_files()) == ({}, [], [])


# --------------------------------------------------------------------------
# Offline queue
# --------------------------------------------------------------------------


def test_sync_confirms_once_and_says_nothing_of_the_card(api, db, cards):
    scan_id = send(api, cards)
    result = sync(api, "scan.confirm", scan_id=scan_id, data=answer(cards))
    assert result["outcome"] == "applied"
    resource = result["resource"]
    assert {k: v for k, v in resource.items() if v is not None} == {"kind": "scan"}
    again = sync(api, "scan.confirm", scan_id=scan_id, data=answer(cards))
    assert again["outcome"] == "rejected"
    assert again["error"]["code"] == "conflict"
    assert again["error"]["reason"] == "scan_already_handled"
    assert list(owned(db).values()) == [1]
    assert pending_files() == []
    entry = db.scalars(select(SyncOperation)).first()
    assert (entry.card_id, entry.card_set_id) == (None, None)


def test_sync_refuses_without_losing_the_scan(api, db, cards, sharing):
    scan_id = send(api, cards)
    bad = answer(cards, card_set_id=999_999)
    result = sync(api, "scan.confirm", scan_id=scan_id, data=bad)
    assert result["error"]["reason"] == "printing_not_found"
    assert api.get(f"/scans/{scan_id}/image").status_code == 200
    assert len(api.get("/scans").json()) == 1


def test_sync_discards(api, db, cards):
    scan_id = send(api, cards)
    assert sync(api, "scan.delete", scan_id=scan_id)["outcome"] == "applied"
    assert (api.get("/scans").json(), pending_files(), owned(db)) == ([], [], {})


def test_sync_sets_the_sharing(api):
    assert api.get("/moi").json()["scan_sharing"] is None
    for enabled in (True, False):
        data = {"enabled": enabled}
        result = sync(api, "account.set_scan_sharing", data=data)
        assert (result["outcome"], result["resource"]["kind"]) == ("applied", "account")
        assert api.get("/moi").json()["scan_sharing"] is enabled
    assert api.get("/moi/export").json()["account"]["scan_sharing"] is False


# --------------------------------------------------------------------------
# Study set
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "corrected", "kept"),
    [
        (0.0, False, True),
        (0.33, False, True),
        (0.34, False, False),
        (0.34, True, True),
        (0.49, True, True),
        (0.5, True, False),
    ],
)
def test_the_draw_keeps_one_correction_in_two_and_one_validation_in_three(
    api, db, cards, sharing, draw, value, corrected, kept
):
    draw(value)
    scan_id = send(api, cards)
    assert api.get("/scans").json()[0]["kept_if_corrected"] is (value < 0.5)
    body = answer(cards, language_code="FR" if corrected else "EN")
    assert confirm(api, scan_id, body).status_code == 200
    outcomes = [photo.outcome for photo in study_rows(db)]
    expected = "corrected" if corrected else "validated"
    assert outcomes == ([expected] if kept else [])


@pytest.mark.parametrize("choice", [None, False])
def test_nothing_is_shared_without_a_yes(api, db, cards, draw, choice):
    draw(0)
    if choice is not None:
        api.put("/moi/partage-scans", json={"enabled": choice})
    scan_id = send(api, cards)
    assert api.get("/scans").json()[0]["kept_if_corrected"] is False
    confirm(api, scan_id, answer(cards, language_code="FR"))
    assert study_rows(db) == []
    assert list(scan_storage.study_files()) == []


def test_a_given_photo_keeps_no_link_to_the_account(api, db, cards, sharing, caplog):
    scan_id = send(api, cards)
    with caplog.at_level(logging.INFO, logger="app"):
        confirm(api, scan_id, answer(cards, card_id=cards["deflection"]))
    [photo] = study_rows(db)
    assert photo.user_id is None
    assert photo.id != scan_id
    assert (photo.source, photo.beta, photo.outcome) == (
        "user-submitted",
        True,
        "corrected",
    )
    assert (photo.card_id, photo.read_card_id) == (
        cards["deflection"],
        cards["govern"],
    )
    assert (photo.device, photo.zoom, photo.read_ms) == ("Pixel 9", 2, 1200)
    assert photo.created_at.time() == photo.updated_at.time() == datetime.min.time()
    [(name, path)] = scan_storage.study_files()
    assert name == photo.id
    assert path.stat().st_mtime % 86400 == 0
    assert photo.id not in caplog.text
    assert not any(photo.id in str(vars(record)) for record in caplog.records)


def test_contact_goes_with_a_correction_only(api, db, cards, sharing):
    confirm(api, send(api, cards), answer(cards, contact=True))
    confirm(api, send(api, cards), answer(cards, language_code="FR", contact=True))
    people = {photo.outcome.value: photo.user_id for photo in study_rows(db)}
    account = db.scalars(select(UserAccount)).one()
    assert people == {"validated": None, "corrected": account.id}


@pytest.mark.parametrize(
    ("reading", "outcome"),
    [
        ({"language_code": None}, "validated"),  # an unread language shows as English
        ({"card_ids": []}, "corrected"),
        ({"card_set_id": None}, "corrected"),
    ],
)
def test_the_server_decides_what_a_correction_is(
    api, db, cards, sharing, reading, outcome
):
    confirm(api, send(api, cards, **reading), answer(cards))
    assert [photo.outcome for photo in study_rows(db)] == [outcome]


def test_a_scan_without_its_file_adds_the_card_and_gives_nothing(
    api, db, cards, sharing
):
    scan_id = send(api, cards)
    [(_, _, path)] = scan_storage.pending_files()
    path.unlink()
    assert confirm(api, scan_id, answer(cards)).status_code == 200
    assert (list(owned(db).values()), study_rows(db)) == ([1], [])


# --------------------------------------------------------------------------
# Files and cleaning
# --------------------------------------------------------------------------


def test_housekeeping_deletes_what_expired_and_keeps_the_rest(api, db, cards):
    expired, handled, waiting = (send(api, cards) for _ in range(3))
    old = utcnow() - timedelta(days=8)
    for row_id in (expired, handled):
        db.query(Scan).filter_by(id=row_id).update({Scan.taken_at: old})
    db.commit()
    api.delete(f"/scans/{handled}")

    scans.housekeeping(db)

    assert {row.id for row in db.query(Scan)} == {handled, waiting}
    assert pending_files() == [waiting]


def test_housekeeping_deletes_study_orphans_after_an_hour(api, db, cards, sharing):
    confirm(api, send(api, cards), answer(cards))
    orphan = scan_storage.study_path(str(uuid4()))
    scan_storage.write(orphan, b"x", utcnow())
    scans.housekeeping(db)
    assert orphan.exists()  # its row may be about to be committed

    later = time.time() + scans.ORPHAN_GRACE_SECONDS + 60
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(scans.time, "time", lambda: later)
        scans.housekeeping(db)
    [photo] = study_rows(db)
    assert [name for name, _ in scan_storage.study_files()] == [photo.id]


def test_a_file_that_resists_does_not_fail_the_answer(api, db, cards, monkeypatch):
    scan_id = send(api, cards)

    def resist(self, missing_ok=False):
        raise PermissionError("in use")

    with monkeypatch.context() as patch:
        patch.setattr(scan_storage.Path, "unlink", resist)
        assert confirm(api, scan_id, answer(cards)).status_code == 200
    assert pending_files() == [scan_id]
    scans.housekeeping(db)
    assert pending_files() == []


def test_a_failed_write_leaves_no_temporary_file(tmp_path, monkeypatch):
    monkeypatch.setattr(scan_storage.os, "replace", lambda *_: 1 / 0)
    with pytest.raises(ZeroDivisionError):
        scan_storage.write(tmp_path / "p" / "x.jpg", b"x", utcnow())
    assert list((tmp_path / "p").iterdir()) == []


def test_without_a_setting_the_photos_sit_next_to_their_database(
    tmp_path, monkeypatch
):
    monkeypatch.delenv("SCAN_PHOTO_DIR", raising=False)
    database = tmp_path / "trial.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+pysqlite:///{database.as_posix()}")
    assert scan_storage.photo_dir() == tmp_path / "trial-photos"


def test_the_api_cleans_while_it_runs_and_survives_a_failure(monkeypatch):
    calls = []

    def clean():
        calls.append(os.getpid())
        raise RuntimeError("database closed")

    monkeypatch.setenv("SCAN_HOUSEKEEPING", "true")
    monkeypatch.setattr(main, "_clean_scans", clean)
    monkeypatch.setattr(main, "SCAN_HOUSEKEEPING_SECONDS", 0.01)
    with TestClient(main.app) as client:
        limit = time.monotonic() + 10
        while len(calls) < 2 and time.monotonic() < limit:
            time.sleep(0.01)
        assert client.get("/health").status_code == 200
    assert len(calls) >= 2
