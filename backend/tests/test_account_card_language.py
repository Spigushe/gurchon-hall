"""Default card language of an account (R24).

NULL until chosen (clients then propose English), set online by
`PUT /moi/langue-cartes` and offline by `account.set_card_language`, through the
same service. The accepted values are the codes of `GET /langues`.
"""

from uuid import uuid4

import pytest

from tests.auth_helpers import log_in, make_account
from tests.helpers import add_languages, login_default_account

ROUTE = "/moi/langue-cartes"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    add_languages(db, "EN", "FR", "ES")
    db.commit()
    return api


def send(api, code: str) -> dict:
    operation = {
        "type": "account.set_card_language",
        "operation_id": str(uuid4()),
        "recorded_at": "2026-12-31T20:00:00+01:00",
        "data": {"language_code": code},
    }
    response = api.post("/sync", json={"operations": [operation]})
    assert response.status_code == 200, response.text
    return response.json()["results"][0]


def current(api) -> str | None:
    return api.get("/moi").json()["card_language"]


def test_an_account_starts_without_a_card_language(api):
    assert current(api) is None


@pytest.mark.parametrize("sent", ["FR", "fr", " fr "])
def test_put_stores_the_normalised_code_and_returns_the_account(api, sent):
    response = api.put(ROUTE, json={"language_code": sent})
    assert response.status_code == 200, response.text
    assert response.json()["card_language"] == "FR"
    assert response.json() == api.get("/moi").json()


def test_a_language_added_to_the_reference_table_is_accepted(api, db):
    add_languages(db, "DE")
    db.commit()
    assert api.put(ROUTE, json={"language_code": "DE"}).status_code == 200
    assert current(api) == "DE"


def test_an_unknown_code_is_a_404_and_changes_nothing(api):
    api.put(ROUTE, json={"language_code": "ES"})
    response = api.put(ROUTE, json={"language_code": "ZZ"})
    assert response.status_code == 404
    assert response.json()["code"] == "language_not_found"
    assert current(api) == "ES"


@pytest.mark.parametrize(
    "body",
    [{"language_code": None}, {"language_code": " "}, {}, {"language_code": "X" * 9}],
)
def test_a_malformed_body_is_a_422(api, body):
    assert api.put(ROUTE, json=body).status_code == 422


def test_it_is_independent_of_the_interface_language(api):
    api.put("/moi/langue", json={"locale": "de"})
    api.put(ROUTE, json={"language_code": "FR"})
    account = api.get("/moi").json()
    assert (account["locale"], account["card_language"]) == ("de", "FR")


def test_it_belongs_to_the_account_of_the_session(api, api_client_factory, db):
    make_account(db, email="other@example.com", username="other")
    other = api_client_factory()
    log_in(other, "other@example.com")
    other.put(ROUTE, json={"language_code": "ES"})
    assert (current(api), current(other)) == (None, "ES")


def test_the_export_carries_it(api):
    api.put(ROUTE, json={"language_code": "FR"})
    assert api.get("/moi/export").json()["account"]["card_language"] == "FR"


def test_sync_applies_it_and_the_last_operation_wins(api):
    result = send(api, "FR")
    assert result["outcome"] == "applied"
    assert result["resource"]["kind"] == "account"
    send(api, "ES")
    assert current(api) == "ES"


def test_sync_rejects_an_unknown_code_with_its_reason(api):
    result = send(api, "ZZ")
    assert result["outcome"] == "rejected"
    assert result["error"]["code"] == "not_found"
    assert result["error"]["reason"] == "language_not_found"
    assert current(api) is None
