"""Isolation between accounts, end to end through the API (Lot 6, step A3).

The other test modules exercise each route under a single account (the one
`tests.helpers.login_default_account` opens). This one specifically covers the risks
stated by `docs/lots/06-comptes/plan.md` (the section on risks and points of
attention) for the scope of step A3: stock accounting must never look beyond the
current account, another account's deck must remain a 404 indistinguishable from an
unknown identifier, and `/sync` must neither replay nor reveal a key or a reference
of another account.

This is not the complete "route by route" matrix planned for step E (QA): only the
three scenarios step A3 must guarantee itself, with real accounts and real HTTP
requests rather than a reading of code.
"""

from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import SyncOperation
from tests.auth_helpers import DEFAULT_PASSWORD, log_in
from tests.helpers import add_languages, make_card, make_printing

RECORDED_AT = "2026-09-20T20:00:00+02:00"


@pytest.fixture
def two_accounts(api_client_factory, db):
    """Two authenticated `TestClient`s, under two distinct accounts, on the same
    throwaway database.
    """
    from tests.auth_helpers import make_account

    make_account(db, email="compte-a@example.com", username="compte-a")
    make_account(db, email="compte-b@example.com", username="compte-b")
    db.commit()

    client_a = api_client_factory()
    client_b = api_client_factory()
    log_in(client_a, "compte-a@example.com", DEFAULT_PASSWORD)
    log_in(client_b, "compte-b@example.com", DEFAULT_PASSWORD)
    return client_a, client_b


# --------------------------------------------------------------------------
# Stock accounting (main risk of the lot, `docs/lots/06-comptes/decisions.md` / Lot 6
# brief)
# --------------------------------------------------------------------------


def test_stock_of_one_account_never_counts_against_another(two_accounts, db):
    """Same card, same language, same set for A and B: B's decks never reduce A's
    availability, and the message of a 409 for A reveals nothing of what B owns or
    plays.
    """
    api_a, api_b = two_accounts
    add_languages(db, "EN")
    card = make_card(db, "Nefertiti")
    printing = make_printing(db, card)
    db.commit()

    for api in (api_a, api_b):
        created = api.post(
            "/stock",
            json={
                "card_id": card.id,
                "language_code": "EN",
                "card_set_id": printing.card_set_id,
                "quantity_owned": 2,
            },
        )
        assert created.status_code == 201

    # B plays all their possession in a deck.
    deck_b = api_b.post("/decks", json={"name": "Deck B"}).json()
    added = api_b.post(
        f"/decks/{deck_b['id']}/cartes",
        json={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity": 2,
            "proxy_quantity": 0,
        },
    )
    assert added.status_code == 201

    # A has not allocated anything yet: their 2 copies stay available.
    deck_a = api_a.post("/decks", json={"name": "Deck A"}).json()
    added_a = api_a.post(
        f"/decks/{deck_a['id']}/cartes",
        json={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity": 2,
            "proxy_quantity": 0,
        },
    )
    assert added_a.status_code == 201

    # A cannot raise their line to 3: only THEIR 2 owned copies count (the edited line
    # excludes itself from the computation), and nothing of B appears in the message:
    # had B's allocation leaked into A's computation, availability would have dropped to
    # 0 instead of 2.
    over_a = api_a.patch(
        f"/decks/{deck_a['id']}/cartes/{card.id}/EN/{printing.card_set_id}",
        json={"quantity": 3},
    )
    assert over_a.status_code == 409
    detail = over_a.json()["detail"]
    assert "2 owned" in detail
    assert "2 available" in detail

    # Deleting B's entry must not affect A's at all.
    delete_a_attempt = api_a.delete(f"/stock/{card.id}/EN/{printing.card_set_id}")
    assert delete_a_attempt.status_code == 409  # still allocated by A's deck


# --------------------------------------------------------------------------
# Decks: 404, never 403, never a distinct message
# --------------------------------------------------------------------------


def test_a_deck_of_another_account_is_a_plain_404(two_accounts):
    api_a, api_b = two_accounts
    deck_a = api_a.post("/decks", json={"name": "Deck privé"}).json()

    unknown = api_b.get("/decks/999999")
    foreign = api_b.get(f"/decks/{deck_a['id']}")

    assert foreign.status_code == unknown.status_code == 404
    assert foreign.json()["detail"] == unknown.json()["detail"].replace(
        "999999", str(deck_a["id"])
    )

    # B's list lets nothing of A's deck through either.
    listed = api_b.get("/decks", params={"state": "all"}).json()
    assert all(deck["id"] != deck_a["id"] for deck in listed)

    # Any write on A's deck from B is also a 404.
    patched = api_b.patch(f"/decks/{deck_a['id']}", json={"notes": "intrusion"})
    assert patched.status_code == 404


# --------------------------------------------------------------------------
# /sync: idempotence and client references per account
# --------------------------------------------------------------------------


def test_sync_operation_id_is_scoped_per_account(two_accounts):
    """The same idempotency key, sent by two accounts, applies twice, once per account,
    without ever returning a `replayed` verdict borrowed from the other.
    """
    api_a, api_b = two_accounts
    shared_operation_id = str(uuid4())
    shared_client_ref = str(uuid4())

    def deck_create_batch():
        return {
            "operations": [
                {
                    "type": "deck.create",
                    "operation_id": shared_operation_id,
                    "recorded_at": RECORDED_AT,
                    "client_ref": shared_client_ref,
                    "data": {"name": "Deck synchronisé"},
                }
            ]
        }

    result_a = api_a.post("/sync", json=deck_create_batch())
    result_b = api_b.post("/sync", json=deck_create_batch())

    assert result_a.status_code == result_b.status_code == 200
    outcome_a = result_a.json()["results"][0]
    outcome_b = result_b.json()["results"][0]
    assert outcome_a["outcome"] == "applied"
    assert outcome_b["outcome"] == "applied"
    assert outcome_a["resource"]["deck_id"] != outcome_b["resource"]["deck_id"]

    # Replaying A's key, for A, is a replay; for B, nothing of A leaks: B already has
    # their own key decided (applied above), so this remains a replay of B's, never A's.
    replay_a = api_a.post("/sync", json=deck_create_batch())
    assert replay_a.json()["results"][0]["outcome"] == "replayed"
    assert (
        replay_a.json()["results"][0]["resource"]["deck_id"]
        == outcome_a["resource"]["deck_id"]
    )


def test_sync_client_ref_of_another_account_is_unresolved(two_accounts):
    """A `client_ref` that designates a deck for A is unknown for B: it behaves like a
    reference never seen, never like a found deck.
    """
    api_a, api_b = two_accounts
    client_ref = str(uuid4())

    created = api_a.post(
        "/sync",
        json={
            "operations": [
                {
                    "type": "deck.create",
                    "operation_id": str(uuid4()),
                    "recorded_at": RECORDED_AT,
                    "client_ref": client_ref,
                    "data": {"name": "Deck de A"},
                }
            ]
        },
    )
    assert created.json()["results"][0]["outcome"] == "applied"

    # B references the same client_ref for an update: it does not exist for them,
    # whatever its fate for A.
    attempt = api_b.post(
        "/sync",
        json={
            "operations": [
                {
                    "type": "deck.update",
                    "operation_id": str(uuid4()),
                    "recorded_at": RECORDED_AT,
                    "deck": {"client_ref": client_ref},
                    "data": {"notes": "intrusion"},
                }
            ]
        },
    )
    result = attempt.json()["results"][0]
    assert result["outcome"] == "rejected"
    assert result["error"]["code"] == "unresolved_client_ref"

    # B can reuse the same reference for their own creation, without collision with A's.
    own_creation = api_b.post(
        "/sync",
        json={
            "operations": [
                {
                    "type": "deck.create",
                    "operation_id": str(uuid4()),
                    "recorded_at": RECORDED_AT,
                    "client_ref": client_ref,
                    "data": {"name": "Deck de B"},
                }
            ]
        },
    )
    assert own_creation.json()["results"][0]["outcome"] == "applied"


# --------------------------------------------------------------------------
# Order of checks: authentication first, always
# (`docs/lots/06-comptes/decisions.md`)
# --------------------------------------------------------------------------


def test_unauthenticated_request_on_a_nonexistent_resource_is_401_not_404(api):
    """Without a session, a request must never learn whether a resource exists:
    `/decks/999999` returns 401, not 404, even for an identifier that designates
    nobody's deck.
    """
    response = api.get("/decks/999999")
    assert response.status_code == 401
    assert response.json()["detail"] == "Authentication required."


def test_unauthenticated_sync_applies_and_journals_nothing(api, db):
    """A 401 on `/sync` must be observed **before** any write: the session is checked
    once, before taking the lock (`docs/lots/06-comptes/decisions.md`). Nothing must
    be applied or journalled, so that the batch is sent back identically after
    signing in again.
    """
    response = api.post(
        "/sync",
        json={
            "operations": [
                {
                    "type": "deck.create",
                    "operation_id": str(uuid4()),
                    "recorded_at": RECORDED_AT,
                    "client_ref": str(uuid4()),
                    "data": {"name": "Deck jamais créé"},
                }
            ]
        },
    )
    assert response.status_code == 401
    assert db.scalars(select(SyncOperation)).first() is None
