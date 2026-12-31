"""Interface language of an account (R24).

NULL until chosen, set online by `PUT /moi/langue` and offline by the
`account.set_locale` sync operation, through the same service. The last write
received wins, and nothing is written when the value does not change.
"""

from uuid import uuid4

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.main import app
from app.models import Locale, SyncOperation, UserAccount
from tests.auth_helpers import log_in, make_account
from tests.helpers import default_user_id, login_default_account

LOCALES = ["en", "fr", "es", "de", "pt-BR"]
SIGN_UP = {
    "email": "nova@example.com",
    "username": "nova",
    "password": "Sup3r-Secret-1!",
}


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    db.commit()
    return api


def locale_op(locale: str, **fields) -> dict:
    return {
        "type": "account.set_locale",
        "operation_id": str(uuid4()),
        "recorded_at": "2026-12-31T20:00:00+01:00",
        "data": {"locale": locale},
    } | fields


def send(api, *operations: dict) -> list[dict]:
    response = api.post("/sync", json={"operations": list(operations)})
    assert response.status_code == 200, response.text
    return response.json()["results"]


def current(api) -> str | None:
    return api.get("/moi").json()["locale"]


# --------------------------------------------------------------------------
# Contract and database
# --------------------------------------------------------------------------


def test_the_contract_exposes_the_route_the_field_and_the_sync_type():
    schema = app.openapi()
    components = schema["components"]["schemas"]
    put = schema["paths"]["/moi/langue"]["put"]
    assert put["operationId"] == "setAccountLocale"
    assert {"200", "401", "403", "422"} <= set(put["responses"])
    assert components["Locale"]["enum"] == LOCALES
    assert "locale" in components["UserRead"]["properties"]
    assert "locale" in components["ExportedAccount"]["properties"]
    assert "locale" not in components["UserSignUp"]["required"]
    mapping = components["SyncRequest"]["properties"]["operations"]["items"][
        "discriminator"
    ]["mapping"]
    assert mapping["account.set_locale"].endswith("/AccountSetLocaleOperation")
    assert "account" in components["SyncResourceKind"]["enum"]


def test_the_database_refuses_a_language_outside_the_list(db):
    user_id = default_user_id(db)
    with pytest.raises(IntegrityError, match="ck_user_account_locale"):
        db.execute(
            text("UPDATE user_account SET locale = 'pt' WHERE id = :id"),
            {"id": user_id},
        )


# --------------------------------------------------------------------------
# Online
# --------------------------------------------------------------------------


def test_an_account_starts_without_a_language(api):
    assert current(api) is None


@pytest.mark.parametrize("locale", LOCALES)
def test_put_stores_the_language_and_returns_the_account(api, locale):
    response = api.put("/moi/langue", json={"locale": locale})
    assert response.status_code == 200, response.text
    assert response.json()["locale"] == locale
    assert response.json() == api.get("/moi").json()


@pytest.mark.parametrize(
    "body",
    [{"locale": "it"}, {"locale": "pt-br"}, {"locale": None}, {}, {"langue": "fr"}],
)
def test_put_refuses_anything_else(api, body):
    api.put("/moi/langue", json={"locale": "de"})
    assert api.put("/moi/langue", json=body).status_code == 422
    assert current(api) == "de"


def test_put_from_a_foreign_origin_is_refused(api):
    response = api.put(
        "/moi/langue",
        json={"locale": "fr"},
        headers={"Origin": "https://attacker.example"},
    )
    assert response.status_code == 403
    assert response.json()["code"] == "origin_not_allowed"
    assert current(api) is None


def test_the_same_value_does_not_touch_updated_at(api, db):
    user_id = default_user_id(db)
    api.put("/moi/langue", json={"locale": "fr"})
    updated_at = select(UserAccount.updated_at).where(UserAccount.id == user_id)
    before = db.scalar(updated_at)
    db.rollback()
    api.put("/moi/langue", json={"locale": "fr"})
    assert db.scalar(updated_at) == before


def test_the_language_belongs_to_the_account_of_the_session(
    api, api_client_factory, db
):
    make_account(db, email="other@example.com", username="other")
    other = api_client_factory()
    login = log_in(other, "other@example.com")
    assert login.json()["locale"] is None

    other.put("/moi/langue", json={"locale": "es"})

    assert current(api) is None
    assert log_in(other, "other@example.com").json()["locale"] == "es"


def test_the_export_carries_the_language(api):
    api.put("/moi/langue", json={"locale": "pt-BR"})
    assert api.get("/moi/export").json()["account"]["locale"] == "pt-BR"


@pytest.mark.parametrize(
    ("extra", "expected"),
    [({}, None), ({"locale": None}, None), ({"locale": "de"}, "de")],
)
def test_sign_up_may_carry_a_language(client, api, extra, expected):
    response = api.post("/inscription", json=SIGN_UP | extra)
    assert response.status_code == 201, response.text
    assert response.json()["locale"] == expected


def test_sign_up_refuses_an_unknown_language(api):
    response = api.post("/inscription", json=SIGN_UP | {"locale": "it"})
    assert response.status_code == 422


# --------------------------------------------------------------------------
# /sync
# --------------------------------------------------------------------------


def test_sync_applies_the_language_and_names_the_kind_only(api):
    [result] = send(api, locale_op("fr"))
    assert result["outcome"] == "applied"
    assert {k: v for k, v in result["resource"].items() if v is not None} == {
        "kind": "account"
    }
    assert current(api) == "fr"


def test_sync_the_last_operation_of_the_queue_wins(api):
    send(api, locale_op("fr"), locale_op("de"))
    assert current(api) == "de"
    api.put("/moi/langue", json={"locale": "es"})
    # Recorded long before, received last: no clock is compared.
    send(api, locale_op("en", recorded_at="2026-01-01T00:00:00Z"))
    assert current(api) == "en"


def test_sync_a_replay_does_not_undo_a_later_choice(api, db):
    operation = locale_op("fr")
    send(api, operation)
    api.put("/moi/langue", json={"locale": "de"})

    [replay] = send(api, operation)

    assert replay["outcome"] == "replayed"
    assert current(api) == "de"
    assert len(db.scalars(select(SyncOperation)).all()) == 1


def test_sync_an_unknown_language_fails_the_batch(api):
    response = api.post(
        "/sync", json={"operations": [locale_op("fr"), locale_op("it")]}
    )
    assert response.status_code == 422
    assert current(api) is None


def test_the_enumeration_is_closed():
    assert [locale.value for locale in Locale] == LOCALES
