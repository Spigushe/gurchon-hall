"""Lot 19 : progression des tutoriels, par compte (D4, A1 à A10).

`docs/lots/19-aide-utilisateur/decisions.md` fixe la donnée : une ligne par
compte et par tutoriel, l'issue la plus avancée gagnant (`completed` sur
`dismissed`), écrite hors ligne par `tutorial.record` et en ligne par
`PUT /moi/tutoriels/{tutorial_key}`, lue par `GET /moi/tutoriels`. Ces tests
couvrent le contrat, la contrainte de base, le service, les deux routes et
`/sync`, cloisonnement compris.
"""

from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.main import app
from app.models import SyncOperation, TutorialProgress, TutorialStatus
from app.models.enums import SyncOperationType, SyncResourceKind
from app.models.tutorial import MAX_TUTORIALS_PER_ACCOUNT
from app.schemas.sync import SyncRequest, TutorialRecordOperation
from app.schemas.tutorial import TutorialProgressWrite
from app.services import tutorials
from app.services.errors import ConflictError
from tests.auth_helpers import log_in, make_account
from tests.helpers import default_user_id, login_default_account

RECORDED_AT = "2026-12-19T20:00:00+01:00"
DISCOVER = "decouvrir-l-application"
ADD_CARD = "ajouter-une-carte"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    db.commit()
    return api


def record_op(key: str, status: str, **fields) -> dict:
    return {
        "type": "tutorial.record",
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
        "tutorial_key": key,
        "data": {"status": status},
    } | fields


def send(api, *operations: dict) -> list[dict]:
    response = api.post("/sync", json={"operations": list(operations)})
    assert response.status_code == 200, response.text
    return response.json()["results"]


def progress(api) -> dict[str, str]:
    response = api.get("/moi/tutoriels")
    assert response.status_code == 200, response.text
    return {row["tutorial_key"]: row["status"] for row in response.json()}


# --------------------------------------------------------------------------
# Contrat
# --------------------------------------------------------------------------


def test_the_contract_exposes_both_routes_and_the_sync_type():
    schema = app.openapi()
    assert schema["paths"]["/moi/tutoriels"]["get"]["operationId"] == (
        "listTutorialProgress"
    )
    put = schema["paths"]["/moi/tutoriels/{tutorial_key}"]["put"]
    assert put["operationId"] == "recordTutorialProgress"
    assert {"200", "401", "403", "409", "422"} <= set(put["responses"])
    mapping = schema["components"]["schemas"]["SyncRequest"]["properties"][
        "operations"
    ]["items"]["discriminator"]["mapping"]
    assert mapping["tutorial.record"].endswith("/TutorialRecordOperation")
    read = schema["components"]["schemas"]["TutorialProgressRead"]
    assert set(read["required"]) == {
        "tutorial_key",
        "status",
        "created_at",
        "updated_at",
    }


def test_the_enumerations_gain_the_type_and_the_kind():
    assert SyncOperationType("tutorial.record") is SyncOperationType.TUTORIAL_RECORD
    assert SyncResourceKind("tutorial") is SyncResourceKind.TUTORIAL
    assert [status.value for status in TutorialStatus] == ["dismissed", "completed"]
    assert TutorialStatus.COMPLETED.rank > TutorialStatus.DISMISSED.rank


@pytest.mark.parametrize("key", [DISCOVER, ADD_CARD, "a", "x" * 64, "etape-2"])
def test_a_well_formed_key_is_accepted(key):
    operation = TutorialRecordOperation.model_validate(
        record_op(key, "completed")
    )
    assert operation.tutorial_key == key


@pytest.mark.parametrize(
    "key",
    ["", "x" * 65, "Decouvrir", "deux--tirets", "-debut", "fin-", "avec espace", "é"],
)
def test_a_malformed_key_fails_the_whole_batch(key):
    with pytest.raises(ValidationError):
        SyncRequest.model_validate({"operations": [record_op(key, "completed")]})


@pytest.mark.parametrize(
    "data", [{"status": "started"}, {}, {"status": "completed", "step": 3}]
)
def test_the_payload_is_closed(data):
    with pytest.raises(ValidationError):
        TutorialProgressWrite.model_validate(data)


# --------------------------------------------------------------------------
# Base
# --------------------------------------------------------------------------


@pytest.mark.parametrize("key", ["Majuscule", "avec espace", "x" * 65, ""])
def test_the_database_refuses_a_key_out_of_its_alphabet(db, key):
    user_id = default_user_id(db)
    db.add(
        TutorialProgress(
            user_id=user_id, tutorial_key=key, status=TutorialStatus.COMPLETED
        )
    )
    with pytest.raises(IntegrityError, match="tutorial_key_format"):
        db.commit()


def test_the_database_refuses_an_unknown_account(db):
    db.add(
        TutorialProgress(
            user_id=999_999, tutorial_key=DISCOVER, status=TutorialStatus.COMPLETED
        )
    )
    with pytest.raises(IntegrityError):
        db.commit()


# --------------------------------------------------------------------------
# Service : le plus avancé l'emporte (A4)
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("first", "second", "expected"),
    [
        ("dismissed", "dismissed", "dismissed"),
        ("dismissed", "completed", "completed"),
        ("completed", "dismissed", "completed"),
        ("completed", "completed", "completed"),
    ],
)
def test_the_most_advanced_status_wins_in_any_order(db, first, second, expected):
    user_id = default_user_id(db)
    tutorials.record_progress(
        db, user_id, DISCOVER, TutorialProgressWrite(status=first)
    )
    read = tutorials.record_progress(
        db, user_id, DISCOVER, TutorialProgressWrite(status=second)
    )
    assert read.status == expected
    assert [row.status for row in tutorials.list_progress(db, user_id)] == [expected]


def test_a_status_that_brings_nothing_does_not_touch_updated_at(db):
    user_id = default_user_id(db)
    first = tutorials.record_progress(
        db, user_id, DISCOVER, TutorialProgressWrite(status="completed")
    )
    again = tutorials.record_progress(
        db, user_id, DISCOVER, TutorialProgressWrite(status="dismissed")
    )
    assert again.updated_at == first.updated_at


def test_the_cap_refuses_a_new_key_only(db, monkeypatch):
    monkeypatch.setattr(tutorials, "MAX_TUTORIALS_PER_ACCOUNT", 2)
    user_id = default_user_id(db)
    for key in ("un", "deux"):
        tutorials.record_progress(
            db, user_id, key, TutorialProgressWrite(status="dismissed")
        )
    with pytest.raises(ConflictError):
        tutorials.record_progress(
            db, user_id, "trois", TutorialProgressWrite(status="completed")
        )
    # Une clé déjà connue monte toujours.
    read = tutorials.record_progress(
        db, user_id, "un", TutorialProgressWrite(status="completed")
    )
    assert read.status == "completed"


def test_the_cap_is_a_hundred():
    assert MAX_TUTORIALS_PER_ACCOUNT == 100


# --------------------------------------------------------------------------
# Routes
# --------------------------------------------------------------------------


def test_an_account_starts_with_no_progress(api):
    assert progress(api) == {}


def test_put_records_and_returns_the_merged_state(api):
    response = api.put(f"/moi/tutoriels/{DISCOVER}", json={"status": "completed"})
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "completed"
    assert response.json()["created_at"].endswith("Z")

    response = api.put(f"/moi/tutoriels/{DISCOVER}", json={"status": "dismissed"})
    assert response.status_code == 200
    assert response.json()["status"] == "completed"


def test_the_list_is_sorted_by_key(api):
    api.put(f"/moi/tutoriels/{DISCOVER}", json={"status": "dismissed"})
    api.put(f"/moi/tutoriels/{ADD_CARD}", json={"status": "completed"})
    keys = [row["tutorial_key"] for row in api.get("/moi/tutoriels").json()]
    assert keys == [ADD_CARD, DISCOVER]


@pytest.mark.parametrize("key", ["Majuscule", "x" * 65, "deux--tirets"])
def test_put_refuses_a_malformed_key(api, key):
    response = api.put(f"/moi/tutoriels/{key}", json={"status": "completed"})
    assert response.status_code == 422


def test_put_refuses_an_unknown_field(api):
    response = api.put(
        f"/moi/tutoriels/{DISCOVER}", json={"status": "completed", "user_id": 2}
    )
    assert response.status_code == 422


def test_put_rejects_a_new_key_beyond_the_cap(api, monkeypatch):
    monkeypatch.setattr(tutorials, "MAX_TUTORIALS_PER_ACCOUNT", 1)
    assert api.put("/moi/tutoriels/un", json={"status": "completed"}).status_code == 200
    response = api.put("/moi/tutoriels/deux", json={"status": "completed"})
    assert response.status_code == 409
    assert response.json()["detail"] == tutorials.TOO_MANY_TUTORIALS


def test_both_routes_require_a_session(client):
    assert client.get("/moi/tutoriels").status_code == 401
    response = client.put(f"/moi/tutoriels/{DISCOVER}", json={"status": "completed"})
    assert response.status_code == 401


def test_progress_belongs_to_the_account_of_the_session(api, api_client_factory, db):
    api.put(f"/moi/tutoriels/{DISCOVER}", json={"status": "completed"})

    make_account(db, email="autre@example.com", username="autre")
    other = api_client_factory()
    log_in(other, "autre@example.com")
    assert progress(other) == {}
    other.put(f"/moi/tutoriels/{DISCOVER}", json={"status": "dismissed"})

    assert progress(api) == {DISCOVER: "completed"}
    assert progress(other) == {DISCOVER: "dismissed"}


# --------------------------------------------------------------------------
# /sync
# --------------------------------------------------------------------------


def test_sync_applies_a_record_and_names_the_kind_only(api):
    [result] = send(api, record_op(DISCOVER, "completed"))
    assert result["outcome"] == "applied"
    assert result["type"] == "tutorial.record"
    assert result["resource"]["kind"] == "tutorial"
    assert {
        key: value
        for key, value in result["resource"].items()
        if key != "kind" and value is not None
    } == {}
    assert progress(api) == {DISCOVER: "completed"}


def test_sync_replays_a_known_key_without_reapplying(api, db):
    operation = record_op(DISCOVER, "dismissed")
    send(api, operation)
    [replay] = send(api, operation)
    assert replay["outcome"] == "replayed"
    journal = db.scalars(
        select(SyncOperation).where(
            SyncOperation.operation_type == SyncOperationType.TUTORIAL_RECORD
        )
    ).all()
    assert len(journal) == 1


def test_sync_two_devices_converge_whatever_the_order(api):
    """Le téléphone a terminé, l'ordinateur a quitté : « terminé » gagne,
    que l'ordinateur synchronise avant ou après."""
    send(api, record_op(DISCOVER, "dismissed"), record_op(DISCOVER, "completed"))
    assert progress(api) == {DISCOVER: "completed"}
    send(api, record_op(ADD_CARD, "completed"), record_op(ADD_CARD, "dismissed"))
    assert progress(api) == {DISCOVER: "completed", ADD_CARD: "completed"}


def test_sync_rejects_beyond_the_cap_as_a_conflict(api, monkeypatch):
    monkeypatch.setattr(tutorials, "MAX_TUTORIALS_PER_ACCOUNT", 1)
    applied, rejected, known = send(
        api,
        record_op("un", "completed"),
        record_op("deux", "completed"),
        record_op("un", "dismissed"),
    )
    assert applied["outcome"] == "applied"
    assert rejected["outcome"] == "rejected"
    assert rejected["error"]["code"] == "conflict"
    assert known["outcome"] == "applied"
    assert progress(api) == {"un": "completed"}


def test_sync_writes_for_the_account_of_the_session(api, api_client_factory, db):
    make_account(db, email="autre@example.com", username="autre")
    other = api_client_factory()
    log_in(other, "autre@example.com")
    operation = record_op(DISCOVER, "completed")
    send(other, operation)

    assert progress(api) == {}
    # La même clé d'idempotence est neuve pour un autre compte.
    [result] = send(api, operation)
    assert result["outcome"] == "applied"
    assert progress(api) == {DISCOVER: "completed"}
