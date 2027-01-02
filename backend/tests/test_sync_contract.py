"""Contract of `POST /sync`: schemas, fingerprint, OpenAPI, route validation.

The service is tested separately (`test_sync_service.py`,
`test_sync_concurrency.py`); what is frozen here is **what the back end must
respect** and what the front end generates:

* the shape of a batch and of its operations, union discriminated by `type`;
* the checks that are worth a 422 *before* any write (duplicate key, ambiguous deck
  designation, bounds);
* the recipe of the fingerprint, which must stay stable over time: changing it would
  make old journalled operations look inconsistent;
* the conventions of §7 applied to a new resource.
"""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.main import app
from app.models.sync import CLIENT_REF_LENGTH, HASH_LENGTH, UUID_LENGTH, SyncOperation
from app.schemas.base import MAX_DB_INT
from app.schemas.sync import (
    MAX_SYNC_OPERATIONS,
    BundleDepositOperation,
    DeckCardUpsertOperation,
    DeckCreateOperation,
    DeckRef,
    DeckUpdateOperation,
    StockUpsertOperation,
    SyncRequest,
    fingerprint,
)
from tests.helpers import login_default_account

RECORDED_AT = "2026-09-20T20:00:00+02:00"


@pytest.fixture
def api(api, db):
    """`api` authenticated by default (Lot 6): this module tests the shape of the
    contract, not authentication itself.
    """
    return login_default_account(api, db)


def operation(**overrides) -> dict:
    """A valid operation, to derive from."""
    return {
        "type": "stock.upsert",
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
        "data": {
            "card_id": 1,
            "language_code": "FR",
            "card_set_id": 1,
            "quantity_owned": 3,
        },
    } | overrides


def batch(*operations: dict) -> dict:
    return {"operations": list(operations) or [operation()]}


# --------------------------------------------------------------------------
# Shape of a batch
# --------------------------------------------------------------------------


def test_a_batch_parses_each_operation_into_its_own_type():
    """The union is discriminated: `type` is enough to decide, without trial and
    error.
    """
    request = SyncRequest.model_validate(
        batch(
            operation(),
            operation(
                type="deck.create",
                client_ref="ref-deck",
                data={"name": "Malkavien 2022"},
            ),
            operation(
                type="deck_card.upsert",
                deck={"client_ref": "ref-deck"},
                data={
                    "card_id": 2,
                    "language_code": "EN",
                    "card_set_id": 1,
                    "quantity": 4,
                },
            ),
            operation(type="bundle.deposit", bundle_id=7, data={"language_code": "ES"}),
        )
    )

    kinds = [type(op) for op in request.operations]
    assert kinds == [
        StockUpsertOperation,
        DeckCreateOperation,
        DeckCardUpsertOperation,
        BundleDepositOperation,
    ]
    # The payload is that of the online route, reused as is.
    assert request.operations[0].data.quantity_owned == 3
    assert request.operations[1].data.name == "Malkavien 2022"


def test_an_unknown_operation_type_is_refused():
    with pytest.raises(ValidationError) as error:
        SyncRequest.model_validate(batch(operation(type="game.create")))
    assert "type" in str(error.value)


def test_an_unknown_field_is_refused_rather_than_ignored():
    """`extra="forbid"`: a queue written by a newer front end does not get through.

    Better a frank 422 than a half-applied operation of which one field would have
    been swallowed in silence.
    """
    with pytest.raises(ValidationError):
        SyncRequest.model_validate(batch(operation(priority="haute")))


def test_an_empty_batch_is_refused():
    with pytest.raises(ValidationError):
        SyncRequest.model_validate({"operations": []})


def test_a_batch_is_bounded():
    """A batch is processed in one pass: its size is capped, not free."""
    too_many = [operation() for _ in range(MAX_SYNC_OPERATIONS + 1)]
    with pytest.raises(ValidationError):
        SyncRequest.model_validate({"operations": too_many})

    at_the_limit = [operation() for _ in range(MAX_SYNC_OPERATIONS)]
    assert len(SyncRequest.model_validate({"operations": at_the_limit}).operations) == (
        MAX_SYNC_OPERATIONS
    )


# --------------------------------------------------------------------------
# Idempotency keys and client references
# --------------------------------------------------------------------------


def test_the_idempotency_key_is_a_uuid():
    with pytest.raises(ValidationError):
        SyncRequest.model_validate(batch(operation(operation_id="op-1")))


def test_a_batch_refuses_two_operations_sharing_an_idempotency_key():
    """The client duplicated an entry of its queue: undecidable, hence 422."""
    key = str(uuid4())
    with pytest.raises(ValidationError) as error:
        SyncRequest.model_validate(
            batch(operation(operation_id=key), operation(operation_id=key))
        )
    assert "appears twice" in str(error.value)


def test_a_batch_refuses_two_creations_sharing_a_client_reference():
    with pytest.raises(ValidationError) as error:
        SyncRequest.model_validate(
            batch(
                operation(type="deck.create", client_ref="ref", data={"name": "A"}),
                operation(type="deck.create", client_ref="ref", data={"name": "B"}),
            )
        )
    assert "client reference" in str(error.value)


def test_a_creation_must_carry_its_client_reference():
    """Without it, nothing in the rest of the queue can designate the created deck."""
    with pytest.raises(ValidationError):
        SyncRequest.model_validate(
            batch(operation(type="deck.create", data={"name": "Sans référence"}))
        )


def test_a_deck_is_designated_by_its_identifier_or_its_reference_but_not_both():
    assert DeckRef.model_validate({"deck_id": 3}).client_ref is None
    assert DeckRef.model_validate({"client_ref": "ref"}).deck_id is None

    for ambiguous in ({}, {"deck_id": 3, "client_ref": "ref"}):
        with pytest.raises(ValidationError) as error:
            DeckRef.model_validate(ambiguous)
        assert "both nor neither" in str(error.value)


def test_a_client_reference_is_trimmed_and_never_blank():
    assert DeckRef.model_validate({"client_ref": "  ref  "}).client_ref == "ref"
    with pytest.raises(ValidationError):
        DeckRef.model_validate({"client_ref": "   "})


def test_a_client_reference_fits_the_column_that_stores_it():
    """The contract and the column must agree, otherwise it is a 500 at insert."""
    longest = "r" * CLIENT_REF_LENGTH
    assert DeckRef.model_validate({"client_ref": longest}).client_ref == longest
    with pytest.raises(ValidationError):
        DeckRef.model_validate({"client_ref": "r" * (CLIENT_REF_LENGTH + 1)})


def test_the_client_never_provides_a_deck_discriminator():
    """Offline as online, the display identity comes from the server."""
    with pytest.raises(ValidationError):
        SyncRequest.model_validate(
            batch(
                operation(
                    type="deck.create",
                    client_ref="ref",
                    data={"name": "Malkavien", "discriminator": "8561"},
                )
            )
        )


# --------------------------------------------------------------------------
# Conventions of §7: mandatory time zone, bounds, non-empty texts
# --------------------------------------------------------------------------


def test_the_capture_instant_requires_a_timezone_and_lands_in_utc():
    with pytest.raises(ValidationError) as naive:
        SyncRequest.model_validate(batch(operation(recorded_at="2026-09-20T20:00:00")))
    assert "time zone" in str(naive.value)

    request = SyncRequest.model_validate(batch(operation()))
    assert request.operations[0].recorded_at == datetime(
        2026, 9, 20, 18, 0, tzinfo=UTC
    )


def test_a_clock_ahead_of_the_server_is_accepted_and_arbitrates_nothing():
    """The client's clock is not an authority: it is journalled, full stop.

    Refusing a `recorded_at` in the future would amount to losing an entry because
    the player's phone is two minutes ahead.
    """
    ahead = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    request = SyncRequest.model_validate(batch(operation(recorded_at=ahead)))
    assert request.operations[0].recorded_at > datetime.now(UTC)


@pytest.mark.parametrize("card_id", [0, -1, MAX_DB_INT + 1])
def test_identifiers_are_bounded(card_id):
    with pytest.raises(ValidationError):
        SyncRequest.model_validate(
            batch(
                operation(
                    type="stock.delete", card_id=card_id, language_code="FR"
                )
            )
        )


def test_a_language_code_is_never_blank():
    with pytest.raises(ValidationError):
        SyncRequest.model_validate(
            batch(operation(type="stock.delete", card_id=1, language_code="   "))
        )


def test_a_deck_update_keeps_the_semantics_of_the_online_patch():
    """Only the fields provided count, archiving included."""
    request = SyncRequest.model_validate(
        batch(
            operation(
                type="deck.update", deck={"deck_id": 3}, data={"archived": True}
            )
        )
    )
    update = request.operations[0]
    assert isinstance(update, DeckUpdateOperation)
    assert update.data.model_fields_set == {"archived"}
    assert update.data.archived is True


# --------------------------------------------------------------------------
# Fingerprint of the body
# --------------------------------------------------------------------------


def test_the_same_body_always_gives_the_same_fingerprint():
    payload = operation()
    first = SyncRequest.model_validate(batch(payload)).operations[0]
    second = SyncRequest.model_validate(batch(payload)).operations[0]
    assert fingerprint(first) == fingerprint(second)
    assert len(fingerprint(first)) == HASH_LENGTH


def test_the_order_of_the_json_keys_does_not_change_the_fingerprint():
    payload = operation()
    reversed_payload = dict(reversed(list(payload.items())))
    assert fingerprint(
        SyncRequest.model_validate(batch(payload)).operations[0]
    ) == fingerprint(
        SyncRequest.model_validate(batch(reversed_payload)).operations[0]
    )


def test_a_different_body_gives_a_different_fingerprint():
    key = str(uuid4())
    three = SyncRequest.model_validate(
        batch(operation(operation_id=key))
    ).operations[0]
    four = SyncRequest.model_validate(
        batch(
            operation(
                operation_id=key,
                data={
                    "card_id": 1,
                    "language_code": "FR",
                    "card_set_id": 1,
                    "quantity_owned": 4,
                },
            )
        )
    ).operations[0]
    assert fingerprint(three) != fingerprint(four)


def test_an_explicit_null_is_not_the_same_request_as_an_omitted_field():
    """"Clear the notes" and "do not touch the notes" are two requests.

    This is the whole point of `exclude_unset` in the recipe: without it, both would
    give the same fingerprint and a replay would return the wrong verdict.
    """
    key = str(uuid4())
    silent = SyncRequest.model_validate(
        batch(operation(operation_id=key, type="deck.update", deck={"deck_id": 1},
                        data={"name": "Grinder"}))
    ).operations[0]
    erasing = SyncRequest.model_validate(
        batch(operation(operation_id=key, type="deck.update", deck={"deck_id": 1},
                        data={"name": "Grinder", "notes": None}))
    ).operations[0]
    assert fingerprint(silent) != fingerprint(erasing)


# --------------------------------------------------------------------------
# Journal (model)
# --------------------------------------------------------------------------


def test_the_journal_records_a_verdict_and_dates_it_itself(db):
    recorded = datetime(2026, 9, 20, 18, 0, tzinfo=UTC)
    entry = SyncOperation(
        user_id=1,
        operation_id=str(uuid4()),
        batch_id=str(uuid4()),
        operation_type="deck.create",
        request_hash="a" * HASH_LENGTH,
        status="applied",
        client_ref="ref-1",
        resource_kind="deck",
        deck_id=12,
        recorded_at=recorded,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)

    assert entry.id is not None
    assert entry.error_code is None
    # Stored in naive UTC, like any date-time of the model.
    assert entry.recorded_at == recorded.replace(tzinfo=None)
    assert entry.processed_at is not None


def test_the_journal_columns_hold_a_uuid_and_a_sha256():
    columns = SyncOperation.__table__.columns
    assert columns["operation_id"].type.length == UUID_LENGTH
    assert columns["batch_id"].type.length == UUID_LENGTH
    assert columns["request_hash"].type.length == HASH_LENGTH
    assert columns["client_ref"].type.length == CLIENT_REF_LENGTH
    # A journal holds nothing back: no foreign key (see `app.models.sync`).
    assert SyncOperation.__table__.foreign_keys == set()


# --------------------------------------------------------------------------
# OpenAPI contract
# --------------------------------------------------------------------------

SCHEMAS = app.openapi()["components"]["schemas"]
SYNC_POST = app.openapi()["paths"]["/sync"]["post"]


def test_the_batch_is_a_discriminated_union_usable_from_typescript():
    """`oneOf` + `mapping`: `op.type === "deck.create"` is enough on the client side."""
    items = SCHEMAS["SyncRequest"]["properties"]["operations"]["items"]

    assert items["discriminator"]["propertyName"] == "type"
    assert set(items["discriminator"]["mapping"]) == {
        "stock.upsert",
        "stock.delete",
        "deck.create",
        "deck.update",
        "deck.delete",
        "deck_card.upsert",
        "deck_card.delete",
        "bundle.deposit",
        # Lot 7 (step B3)
        "player.create",
        "player.update",
        "player.delete",
        "venue.create",
        "venue.update",
        "venue.delete",
        "tournament.create",
        "tournament.update",
        "tournament.delete",
        "game.create",
        "game.update",
        "game.delete",
        # Lot 14 (step A1, applied at B2)
        "inventory.create",
        "inventory.update",
        "inventory.delete",
        "stock.transfer",
        # Lot 18 (step A1, applied at B1)
        "deck_card.reprint",
        # Lot 14b (step A1, applied at B1)
        "loan.create",
        "loan.update",
        "loan.return",
        "loan.delete",
        # Lot 19 (A7)
        "tutorial.record",
        "account.set_locale",
        "account.set_card_language",
        # Lot 22
        "scan.confirm",
        "scan.delete",
        "account.set_scan_sharing",
        # Lot 23 (step A1)
        "scan.confirm_deck",
        "scan.confirm_loan",
        "scan.confirm_return",
        "loan_draft.save",
        "loan_draft.delete",
    }
    assert len(items["oneOf"]) == len(items["discriminator"]["mapping"]) == 40


def test_the_batch_reuses_the_payloads_of_the_online_routes():
    """The client writes only one shape of payload, online as offline."""
    reused = {
        "StockUpsertOperation": "CardCopyCreate",
        "DeckCreateOperation": "DeckCreate",
        "DeckUpdateOperation": "DeckUpdate",
        "DeckCardUpsertOperation": "DeckCardCreate",
        "BundleDepositOperation": "BundleDeposit",
        "DeckCardReprintOperation": "DeckCardReprint",
    }
    for wrapper, payload in reused.items():
        assert SCHEMAS[wrapper]["properties"]["data"] == {
            "$ref": f"#/components/schemas/{payload}"
        }, wrapper


def test_the_outcome_and_the_reason_are_two_separate_fields():
    """The conflict is a refusal reason, not a fourth outcome."""
    assert SCHEMAS["SyncOutcome"]["enum"] == ["applied", "replayed", "rejected"]
    assert SCHEMAS["SyncErrorCode"]["enum"] == [
        "not_found",
        "conflict",
        "invalid",
        "unresolved_client_ref",
        "mismatched_replay",
    ]
    assert SCHEMAS["SyncOperationError"]["required"] == ["code", "message"]


def test_every_field_of_a_result_is_present_in_the_response():
    """Convention §7: a read field with a default is required on output."""
    for name in ("SyncResult", "SyncOperationResult", "SyncResourceRef"):
        schema = SCHEMAS[name]
        assert set(schema["required"]) == set(schema["properties"]), name


def test_a_result_dates_its_verdict_as_an_instant():
    processed = SCHEMAS["SyncOperationResult"]["properties"]["processed_at"]
    assert processed["type"] == "string"
    assert processed["format"] == "date-time"
    assert SCHEMAS["SyncResult"]["properties"]["synced_at"]["format"] == "date-time"


def test_the_capture_instant_is_required_on_every_operation():
    for name, schema in SCHEMAS.items():
        if not name.endswith("Operation") or "properties" not in schema:
            continue
        if "recorded_at" not in schema["properties"]:
            continue
        assert {"operation_id", "recorded_at", "type"} <= set(schema["required"]), name


def test_the_batch_never_fails_as_a_whole():
    """Neither 404 nor 409 on `/sync`: a refusal lives in the body of the 200 response.

    The other codes carry no verdict: 422 refuses a malformed batch before any write,
    503 says the batch could not be processed at all, 401 (Lot 6) says nothing was
    applied for lack of a session, 403 says that `Origin` matches no allowed origin.
    """
    assert set(SYNC_POST["responses"]) == {"200", "401", "403", "422", "503"}
    assert SYNC_POST["responses"]["200"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/SyncResult"
    }


def test_a_busy_write_lock_is_declared_as_a_transient_503():
    """The client must be able to tell "not now" from "no".

    Without this declaration, 503 would be a response unknown to the contract, hence
    to the generated client, which would treat it as any failure, and might believe
    the batch decided. It is not: nothing was applied, and the same batch is sent
    back as is, its idempotency keys making it safe.
    """
    unavailable = SYNC_POST["responses"]["503"]

    assert unavailable["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/ErrorResponse"
    }
    retry_after = unavailable["headers"]["Retry-After"]
    assert retry_after["required"] is True
    assert retry_after["schema"]["type"] == "integer"
    assert "transient" in unavailable["description"]


# --------------------------------------------------------------------------
# Route validation
# --------------------------------------------------------------------------


def test_a_malformed_batch_is_refused_with_a_422(api):
    """Validation precedes any processing: 422, nothing is written."""
    response = api.post("/sync", json={"operations": []})
    assert response.status_code == 422
