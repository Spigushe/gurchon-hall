"""Machine-readable refusals: `code`, `params` and `causes` (R24).

Every addition is optional: the last section replays what a v2.7 client sends
and reads what a v2.7 client reads.
"""

from uuid import uuid4

import pytest
from sqlalchemy import select

from app.main import app
from app.models import SyncOperation, Venue
from app.models.enums import (
    SyncErrorCode,
    SyncOperationStatus,
    SyncOperationType,
)
from app.schemas.errors import ErrorResponse
from app.schemas.sync import SyncOperationError, SyncRequest, fingerprint
from app.services import venues
from app.services.errors import (
    Cause,
    ConflictError,
    DomainError,
    InvalidRequestError,
    NotFoundError,
)
from tests.helpers import default_user_id, login_default_account, make_venue

RECORDED_AT = "2026-12-31T20:00:00+01:00"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    db.commit()
    return api


def delete_op(venue_id: int) -> dict:
    return {
        "type": "venue.delete",
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
        "venue": {"venue_id": venue_id},
    }


def send(api, *operations: dict) -> list[dict]:
    response = api.post("/sync", json={"operations": list(operations)})
    assert response.status_code == 200, response.text
    return response.json()["results"]


# --------------------------------------------------------------------------
# Errors and their bodies
# --------------------------------------------------------------------------


def test_an_error_carries_its_code_and_params_in_the_body():
    error = NotFoundError("Venue 3 not found.", code="venue_not_found", venue_id=3)
    assert error.body() == {
        "detail": "Venue 3 not found.",
        "code": "venue_not_found",
        "params": {"venue_id": 3},
    }
    ErrorResponse.model_validate(error.body())


def test_a_code_without_params_gives_an_empty_object():
    assert ConflictError("No.", code="rate_limited").body()["params"] == {}


def test_a_422_keeps_the_fastapi_shape_with_the_details_in_ctx():
    error = InvalidRequestError(
        "No.", code="venue_name_taken", loc=("body", "name"), name="Club"
    )
    assert error.body() == {
        "detail": [
            {
                "type": "value_error",
                "loc": ["body", "name"],
                "msg": "No.",
                "ctx": {"code": "venue_name_taken", "params": {"name": "Club"}},
            }
        ]
    }


def test_an_error_without_a_code_keeps_its_former_body():
    assert ConflictError("Non.").body() == {"detail": "Non."}
    assert InvalidRequestError("Non.").body() == {
        "detail": [{"type": "value_error", "loc": ["body"], "msg": "Non."}]
    }


# --------------------------------------------------------------------------
# Several reasons
# --------------------------------------------------------------------------


def test_a_cause_is_still_its_sentence():
    cause = Cause("Too few.", code="venue_name_taken", name="Club")
    assert cause == "Too few."
    assert " ".join([cause, "End."]) == "Too few. End."
    assert (cause.code, cause.params) == ("venue_name_taken", {"name": "Club"})


def test_a_single_cause_gives_the_error_its_code():
    error = ConflictError.from_causes([Cause("One.", code="venue_in_use", name="X")])
    assert error.body() == {
        "detail": "One.",
        "code": "venue_in_use",
        "params": {"name": "X"},
    }


def test_several_causes_are_listed_in_order():
    error = InvalidRequestError.from_causes(
        [Cause("One.", code="venue_in_use", name="X"), "Two."],
        sep=" ",
        loc=("body", "table"),
    )
    [item] = error.body()["detail"]
    assert item["msg"] == "One. Two."
    assert item["loc"] == ["body", "table"]
    assert item["ctx"] == {
        "code": "several_reasons",
        "params": {"count": 2},
        "causes": [
            {"code": "venue_in_use", "params": {"name": "X"}, "message": "One."},
            {"code": None, "params": None, "message": "Two."},
        ],
    }


def test_a_context_introduces_the_causes():
    error = ConflictError.from_causes(
        [Cause("One.", code="venue_in_use", name="X"), "Two."],
        context=Cause("Removing this game:", code="rate_limited"),
    )
    assert error.message == "Removing this game: One.\nTwo."
    assert [str(cause) for cause in error.causes] == [
        "Removing this game:",
        "One.",
        "Two.",
    ]
    assert error.params == {"count": 3}
    plain = ConflictError.from_causes(["One."], context="Context:")
    assert plain.body() == {"detail": "Context: One."}


def test_plain_sentences_give_no_code():
    error = ConflictError.from_causes(["Un.", "Deux."])
    assert error.body() == {"detail": "Un.\nDeux."}


# --------------------------------------------------------------------------
# Routes and contract
# --------------------------------------------------------------------------


def test_the_routes_return_the_details(api, db):
    make_venue(db, name="Club")
    db.commit()
    missing = api.get("/lieux/999999")
    assert (missing.status_code, missing.json()) == (
        404,
        {
            "detail": "Venue 999999 not found.",
            "code": "venue_not_found",
            "params": {"venue_id": 999999},
        },
    )
    taken = api.post("/lieux", json={"name": "club"})
    assert taken.status_code == 409
    assert taken.json()["code"] == "venue_name_taken"
    assert taken.json()["params"] == {"name": "Club"}


def test_an_integrity_refusal_carries_the_code_too(api, db, monkeypatch):
    """The race: the check sees nothing, the unique index refuses."""
    make_venue(db, name="Club")
    db.commit()
    monkeypatch.setattr(venues, "find_by_name", lambda *a, **k: None)
    response = api.post("/lieux", json={"name": "Club"})
    assert response.status_code == 409
    assert response.json()["code"] == "venue_name_taken"


def test_a_validation_error_from_the_service_is_a_standard_422(api, monkeypatch):
    def refuse(*args, **kwargs):
        raise InvalidRequestError("No.", code="venue_name_taken", name="Club")

    monkeypatch.setattr(venues, "create_venue", refuse)
    response = api.post("/lieux", json={"name": "Club"})
    assert response.status_code == 422
    [item] = response.json()["detail"]
    assert item["type"] == "value_error"
    assert item["ctx"] == {"code": "venue_name_taken", "params": {"name": "Club"}}


def test_the_new_fields_are_optional_in_the_contract():
    components = app.openapi()["components"]["schemas"]
    assert components["ErrorResponse"]["required"] == ["detail"]
    assert {"code", "params", "causes"} < set(components["ErrorResponse"]["properties"])
    assert components["SyncOperationError"]["required"] == ["code", "message"]
    assert {"reason", "params", "causes"} < set(
        components["SyncOperationError"]["properties"]
    )
    assert "ctx" in components["ValidationError"]["properties"]


# --------------------------------------------------------------------------
# /sync
# --------------------------------------------------------------------------


def test_sync_returns_the_details_and_a_replay_returns_them_again(api, db):
    operation = delete_op(999_999)
    expected = {
        "code": "conflict",
        "message": "One.\nTwo.",
        "reason": "several_reasons",
        "params": {"count": 2},
        "causes": [
            {"code": "venue_in_use", "params": {"name": "X"}, "message": "One."},
            {"code": None, "params": None, "message": "Two."},
        ],
    }

    def refuse(*args, **kwargs):
        raise ConflictError.from_causes(
            [Cause("One.", code="venue_in_use", name="X"), "Two."]
        )

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr("app.services.refs.resolve_venue", refuse)
        [first] = send(api, operation)
    [replay] = send(api, operation)

    assert (first["outcome"], replay["outcome"]) == ("rejected", "replayed")
    assert first["error"] == replay["error"] == expected
    entry = db.scalars(select(SyncOperation)).one()
    assert (entry.error_reason, entry.error_params) == (
        "several_reasons",
        {"count": 2},
    )


def test_sync_gives_the_reason_of_the_venue_service(api, db):
    make_venue(db, name="Club")
    other = make_venue(db, name="Bar")
    db.commit()
    [result] = send(
        api,
        {
            "type": "venue.update",
            "operation_id": str(uuid4()),
            "recorded_at": RECORDED_AT,
            "venue": {"venue_id": other.id},
            "data": {"name": "club"},
        },
    )
    assert result["error"] == {
        "code": "conflict",
        "message": "A venue named 'Club' already exists.",
        "reason": "venue_name_taken",
        "params": {"name": "Club"},
        "causes": None,
    }


def test_sync_an_error_without_a_code_leaves_the_columns_null(api, db, monkeypatch):
    def refuse(*args, **kwargs):
        raise DomainError("Non.")

    monkeypatch.setattr("app.services.refs.resolve_venue", refuse)
    [result] = send(api, delete_op(1))
    assert result["error"]["reason"] is None
    entry = db.scalars(select(SyncOperation)).one()
    assert (entry.error_reason, entry.error_params, entry.error_causes) == (
        None,
        None,
        None,
    )


# --------------------------------------------------------------------------
# A v2.7 client and its queue
# --------------------------------------------------------------------------

# Bodies as v2.7.0 writes them, with the fingerprint v2.7.0 computes (taken from
# the code of `29bc222`): a changed fingerprint would turn a queue waiting on a
# phone into `mismatched_replay`.
V27_QUEUE = [
    (
        {
            "type": "venue.create",
            "operation_id": "0c0f3a52-5f0e-4a53-9d0a-6d3a1f0f2701",
            "recorded_at": "2026-12-30T21:15:00+01:00",
            "client_ref": "venue-ref-27",
            "data": {"name": "Le Bar à Dés", "city": None},
        },
        "1bfdff6696d253cad06eff26864271f12949c6a232e1d70712efb30355a1ef06",
    ),
    (
        {
            "type": "venue.delete",
            "operation_id": "0c0f3a52-5f0e-4a53-9d0a-6d3a1f0f2702",
            "recorded_at": "2026-12-30T21:16:00+01:00",
            "venue": {"venue_id": 999999},
        },
        "c1ae5ae750ce90c3d00e497c645cc8ea224a9b43b2ee37b07fc7e3e97fa966ef",
    ),
    (
        {
            "type": "tutorial.record",
            "operation_id": "0c0f3a52-5f0e-4a53-9d0a-6d3a1f0f2703",
            "recorded_at": "2026-12-30T21:17:00+01:00",
            "tutorial_key": "ajouter-une-carte",
            "data": {"status": "completed"},
        },
        "bff899661bbb8883d3a44d54c70f1ae3829de4759e276bba2013c8056a9f0b8e",
    ),
]
V27_RESULT_KEYS = {
    "operation_id",
    "type",
    "outcome",
    "client_ref",
    "resource",
    "error",
    "processed_at",
}


def test_a_v27_queue_keeps_its_fingerprints():
    request = SyncRequest.model_validate({"operations": [op for op, _ in V27_QUEUE]})
    assert [fingerprint(op) for op in request.operations] == [
        digest for _, digest in V27_QUEUE
    ]


def test_a_v27_queue_is_applied_and_answered_as_before(api, db):
    created, refused, recorded = send(api, *(op for op, _ in V27_QUEUE))
    assert [r["outcome"] for r in (created, refused, recorded)] == [
        "applied",
        "rejected",
        "applied",
    ]
    for result in (created, refused, recorded):
        assert set(result) == V27_RESULT_KEYS
    venue = db.scalars(select(Venue)).one()
    assert created["client_ref"] == "venue-ref-27"
    assert created["resource"]["venue_id"] == venue.id
    assert created["error"] is None
    assert refused["error"]["code"] == "not_found"
    assert isinstance(refused["error"]["message"], str)


def test_a_verdict_recorded_by_v27_is_replayed_as_it_was(api, db):
    """A row written before R24 has none of the details: they come back null, next to
    the code and the French message of the time.
    """
    operation, digest = V27_QUEUE[1]
    db.add(
        SyncOperation(
            user_id=default_user_id(db),
            operation_id=operation["operation_id"],
            batch_id=str(uuid4()),
            operation_type=SyncOperationType.VENUE_DELETE,
            request_hash=digest,
            status=SyncOperationStatus.REJECTED,
            error_code=SyncErrorCode.NOT_FOUND,
            error_message="Lieu 999999 introuvable.",
            recorded_at=SyncRequest.model_validate({"operations": [operation]})
            .operations[0]
            .recorded_at,
        )
    )
    db.commit()

    [replay] = send(api, operation)

    assert replay["outcome"] == "replayed"
    assert replay["error"] == {
        "code": "not_found",
        "message": "Lieu 999999 introuvable.",
        "reason": None,
        "params": None,
        "causes": None,
    }
    SyncOperationError.model_validate({"code": "not_found", "message": "x"})
