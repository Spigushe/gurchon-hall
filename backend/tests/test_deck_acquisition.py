"""Acquisition from a deck (Lot 4b): `acquired_quantity`.

Brief: `docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`. Two uses:

* build a deck already made by hand: the line makes its copies enter the collection
  (entry created or incremented);
* replace a proxy with a real card: `proxy_quantity` drops by `n`,
  `acquired_quantity` is `n`, the collection entry gains `n` copies.

Each rule has its test: nominal case, bounds (422), ceiling (409), inherited refusals
(archived or deleted deck, proxy, language, printing), atomicity (stock and line
together or nothing), replay through `/sync`.
"""

import json
from hashlib import sha256
from uuid import uuid4

import pytest
from sqlalchemy import select, text

from app.models import CardCategory, CardCopy, DeckCard
from app.schemas.base import MAX_DB_INT
from app.schemas.sync import SyncRequest, fingerprint
from tests.helpers import (
    add_languages,
    default_user_id,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
    make_printing,
    unsorted_inventory_id,
)

RECORDED_AT = "2026-09-25T20:00:00+02:00"


@pytest.fixture
def api(api, db):
    """`api` authenticated by default (Lot 6): this module tests acquisition from a
    deck, not authentication itself.
    """
    return login_default_account(api, db)


# --------------------------------------------------------------------------
# Outils
# --------------------------------------------------------------------------


@pytest.fixture
def card(db):
    """A library card printed in a set, without stock entry.

    `card_set_id` is set as a dynamic attribute, as in the other suites.
    """
    add_languages(db, "EN", "FR")
    card = make_card(db, "Govern the Unaligned", CardCategory.LIBRARY)
    card.card_set_id = make_printing(db, card).card_set_id
    db.commit()
    return card


def owned(db, card, language="EN") -> int | None:
    db.expire_all()
    return db.scalar(
        select(CardCopy.quantity_owned).where(
            CardCopy.card_id == card.id,
            CardCopy.language_code == language,
            CardCopy.card_set_id == card.card_set_id,
        )
    )


def line_of(db, deck_id, card, language="EN") -> DeckCard | None:
    db.expire_all()
    return db.get(DeckCard, (deck_id, card.id, language, card.card_set_id))


def body(card, quantity, proxy=0, acquired=None, language="EN", **extra) -> dict:
    payload = {
        "card_id": card.id,
        "language_code": language,
        "card_set_id": card.card_set_id,
        "quantity": quantity,
        "proxy_quantity": proxy,
    } | extra
    if acquired is not None:
        payload["acquired_quantity"] = acquired
    return payload


def url(deck_id, card, language="EN") -> str:
    return f"/decks/{deck_id}/cartes/{card.id}/{language}/{card.card_set_id}"


def op(type_: str, **fields) -> dict:
    return {
        "type": type_,
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
    } | fields


def sync_batch(api, *operations: dict) -> dict:
    response = api.post("/sync", json={"operations": list(operations)})
    assert response.status_code == 200, response.text
    return response.json()


def outcomes(result: dict) -> list[tuple[str, str | None]]:
    return [
        (r["outcome"], r["error"]["code"] if r["error"] else None)
        for r in result["results"]
    ]


# --------------------------------------------------------------------------
# Building a deck already made: POST /decks/{id}/cartes
# --------------------------------------------------------------------------


def test_acquiring_creates_the_missing_stock_entry(api, db, card):
    deck = make_deck(db)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 3, acquired=3))

    assert response.status_code == 201, response.text
    assert response.json()["quantity"] == 3
    assert owned(db, card) == 3
    stock = api.get(f"/stock/{card.id}/EN/{card.card_set_id}").json()
    assert stock["quantity_owned"] == 3
    assert stock["notes"] is None


def test_acquiring_increments_an_existing_entry(api, db, card):
    """Two copies owned, all taken by another deck: 3 are acquired."""
    make_copy(db, card, quantity_owned=2, card_set_id=card.card_set_id)
    other = make_deck(db, "Autre")
    db.add(
        DeckCard(
            deck_id=other.id,
            user_id=other.user_id,
            card_id=card.id,
            language_code="EN",
            card_set_id=card.card_set_id,
            quantity=2,
            proxy_quantity=0,
        )
    )
    deck = make_deck(db)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 3, acquired=3))

    assert response.status_code == 201, response.text
    assert owned(db, card) == 5


def test_acquisition_completes_the_free_stock(api, db, card):
    """One free copy in the collection, two acquired: the line consumes three."""
    make_copy(db, card, quantity_owned=1, card_set_id=card.card_set_id)
    deck = make_deck(db)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 3, acquired=2))

    assert response.status_code == 201, response.text
    assert owned(db, card) == 3


def test_acquisition_with_proxies_on_a_deck_that_allows_them(api, db, card):
    deck = make_deck(db, proxy_allowed=True)
    db.commit()

    response = api.post(
        f"/decks/{deck.id}/cartes", json=body(card, 4, proxy=1, acquired=3)
    )

    assert response.status_code == 201, response.text
    assert owned(db, card) == 3
    assert line_of(db, deck.id, card).proxy_quantity == 1


def test_without_acquisition_the_card_must_already_be_in_collection(api, db, card):
    """Decision `docs/lots/00-02-socle/decisions.md` (decision 2) relaxed, not
    abolished: without acquisition, still 409.
    """
    deck = make_deck(db)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 1))

    assert response.status_code == 409
    assert "acquired_quantity" in response.json()["detail"]
    assert owned(db, card) is None


def test_explicit_zero_acquisition_behaves_like_its_absence(api, db, card):
    deck = make_deck(db)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 1, acquired=0))

    assert response.status_code == 409
    assert owned(db, card) is None


def test_an_all_proxy_line_needs_no_collection_entry_for_a_card_never_owned(
    api, db, card
):
    """The exact case of the incident report (track A1): the card **never** had a
    collection entry (not even with 0 owned, unlike the `proxied` fixture), the line
    is entirely proxy and does not even send `acquired_quantity`. Accepted, and above
    all, no entry is created for all that
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`).
    """
    deck = make_deck(db, proxy_allowed=True)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 3, proxy=3))

    assert response.status_code == 201, response.text
    assert response.json()["proxy_quantity"] == 3
    assert owned(db, card) is None


def test_an_all_proxy_line_still_needs_the_deck_to_allow_proxies(api, db, card):
    """Counter-test: same line, on a deck that does not allow proxies.

    A1's relaxation does not waive the rule already in place (`deck.proxy_allowed`):
    the refusal stays a 409, and no entry is created in passing.
    """
    deck = make_deck(db, proxy_allowed=False)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 3, proxy=3))

    assert response.status_code == 409
    assert "proxy" in response.json()["detail"]
    assert owned(db, card) is None
    assert line_of(db, deck.id, card) is None


def test_insufficient_copies_despite_acquisition_writes_nothing(api, db, card):
    """Atomicity: the allocation refusal leaves neither entry nor increment."""
    deck = make_deck(db)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 3, acquired=2))

    assert response.status_code == 409
    assert "Not enough" in response.json()["detail"]
    assert owned(db, card) is None
    assert line_of(db, deck.id, card) is None


@pytest.mark.parametrize(
    ("quantity", "proxy", "acquired"),
    [(2, 0, 3), (4, 2, 3), (1, 1, 1)],
    ids=["more-than-quantity", "more-than-real", "all-proxies"],
)
def test_acquiring_more_than_the_line_consumes_is_invalid(
    api, db, card, quantity, proxy, acquired
):
    deck = make_deck(db, proxy_allowed=True)
    db.commit()

    response = api.post(
        f"/decks/{deck.id}/cartes",
        json=body(card, quantity, proxy=proxy, acquired=acquired),
    )

    assert response.status_code == 422
    assert owned(db, card) is None


@pytest.mark.parametrize("value", [-1, MAX_DB_INT + 1, None, 1.5])
def test_acquired_quantity_bounds(api, db, card, value):
    deck = make_deck(db)
    db.commit()
    payload = body(card, 3) | {"acquired_quantity": value}

    assert api.post(f"/decks/{deck.id}/cartes", json=payload).status_code == 422


def test_acquisition_ceiling_is_a_conflict(api, db, card):
    make_copy(db, card, quantity_owned=MAX_DB_INT, card_set_id=card.card_set_id)
    deck = make_deck(db)
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 1, acquired=1))

    assert response.status_code == 409
    assert "limit" in response.json()["detail"]
    assert owned(db, card) == MAX_DB_INT


def test_acquisition_needs_a_known_language(api, db, card):
    deck = make_deck(db)
    db.commit()

    response = api.post(
        f"/decks/{deck.id}/cartes", json=body(card, 1, acquired=1, language="DE")
    )

    assert response.status_code == 404
    assert owned(db, card, "DE") is None


def test_acquisition_needs_a_real_printing(api, db, card):
    other_set = make_printing(db, make_card(db, "Autre carte")).card_set_id
    deck = make_deck(db)
    db.commit()

    payload = body(card, 1, acquired=1) | {"card_set_id": other_set}
    response = api.post(f"/decks/{deck.id}/cartes", json=payload)

    assert response.status_code == 404
    assert db.scalar(select(CardCopy).where(CardCopy.card_id == card.id)) is None


def test_acquisition_of_an_unknown_card_is_not_found(api, db, card):
    deck = make_deck(db)
    db.commit()

    payload = body(card, 1, acquired=1) | {"card_id": 999_999}
    assert api.post(f"/decks/{deck.id}/cartes", json=payload).status_code == 404


def test_acquisition_needs_a_deck_that_allows_the_proxies_it_plays(api, db, card):
    deck = make_deck(db, proxy_allowed=False)
    db.commit()

    response = api.post(
        f"/decks/{deck.id}/cartes", json=body(card, 3, proxy=1, acquired=2)
    )

    assert response.status_code == 409
    assert owned(db, card) is None


def test_acquisition_into_an_archived_deck_is_refused(api, db, card):
    deck = make_deck(db)
    db.commit()
    api.patch(f"/decks/{deck.id}", json={"archived": True})

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 1, acquired=1))

    assert response.status_code == 409
    assert owned(db, card) is None


def test_acquisition_into_a_deleted_or_unknown_deck_is_refused(api, db, card):
    deck = make_deck(db)
    db.commit()
    api.patch(f"/decks/{deck.id}", json={"archived": True})
    assert api.delete(f"/decks/{deck.id}").status_code == 204

    deleted = api.post(f"/decks/{deck.id}/cartes", json=body(card, 1, acquired=1))
    unknown = api.post("/decks/999999/cartes", json=body(card, 1, acquired=1))

    assert deleted.status_code == 409
    assert unknown.status_code == 404
    assert owned(db, card) is None


def test_acquisition_on_a_line_already_in_the_deck_is_refused(api, db, card):
    deck = make_deck(db)
    db.commit()
    first = api.post(f"/decks/{deck.id}/cartes", json=body(card, 1, acquired=1))
    assert first.status_code == 201

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 1, acquired=1))

    assert response.status_code == 409
    assert "already in the deck" in response.json()["detail"]
    assert owned(db, card) == 1


def test_database_refusal_rolls_back_the_acquisition_too(api, db, card):
    """Real atomicity: the database refuses the line, the created entry disappears with
    it.

    A trigger makes the insertion into `deck_card` fail at commit time, after the
    collection entry was added in the same transaction.
    """
    deck = make_deck(db)
    db.commit()
    db.execute(
        text(
            "CREATE TRIGGER refuse_deck_card BEFORE INSERT ON deck_card "
            "BEGIN SELECT RAISE(ABORT, 'refus de test'); END"
        )
    )
    db.commit()

    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 2, acquired=2))

    assert response.status_code == 409
    assert owned(db, card) is None


def test_acquired_copies_stay_in_collection_after_the_deck_is_deleted(api, db, card):
    """`deleted_deck_card` is not concerned: the acquisition is definitive."""
    deck = make_deck(db)
    db.commit()
    api.post(f"/decks/{deck.id}/cartes", json=body(card, 2, acquired=2))
    api.patch(f"/decks/{deck.id}", json={"archived": True})

    assert api.delete(f"/decks/{deck.id}").status_code == 204
    assert owned(db, card) == 2
    assert api.get(f"/decks/{deck.id}").json()["cards"][0]["quantity"] == 2


# --------------------------------------------------------------------------
# A proxy becomes a real card: PATCH /decks/{id}/cartes/...
# --------------------------------------------------------------------------


@pytest.fixture
def proxied(api, db, card):
    """A deck that plays the card as three proxies; stock entry at 0."""
    make_copy(db, card, quantity_owned=0, card_set_id=card.card_set_id)
    deck = make_deck(db, proxy_allowed=True)
    db.commit()
    response = api.post(f"/decks/{deck.id}/cartes", json=body(card, 3, proxy=3))
    assert response.status_code == 201, response.text
    return deck


def test_converting_proxies_adds_real_copies(api, db, card, proxied):
    response = api.patch(
        url(proxied.id, card), json={"proxy_quantity": 1, "acquired_quantity": 2}
    )

    assert response.status_code == 200, response.text
    assert (response.json()["quantity"], response.json()["proxy_quantity"]) == (3, 1)
    assert owned(db, card) == 2


def test_replaying_a_conversion_never_counts_twice(api, db, card, proxied):
    payload = {"proxy_quantity": 1, "acquired_quantity": 2}
    assert api.patch(url(proxied.id, card), json=payload).status_code == 200

    replay = api.patch(url(proxied.id, card), json=payload)

    assert replay.status_code == 422
    assert owned(db, card) == 2


def test_acquiring_without_lowering_proxies_is_invalid(api, db, card, proxied):
    response = api.patch(url(proxied.id, card), json={"acquired_quantity": 1})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "acquired_quantity"]
    assert owned(db, card) == 0


def test_converting_more_than_the_proxies_removed_is_invalid(api, db, card, proxied):
    response = api.patch(
        url(proxied.id, card), json={"proxy_quantity": 2, "acquired_quantity": 2}
    )

    assert response.status_code == 422
    assert owned(db, card) == 0
    assert line_of(db, proxied.id, card).proxy_quantity == 3


def test_partial_conversion_may_draw_on_free_stock(api, db, card, proxied):
    """Two proxies removed: one copy acquired, the other taken from free stock."""
    db.get(
        CardCopy,
        (
            default_user_id(db),
            unsorted_inventory_id(db),
            card.id,
            "EN",
            card.card_set_id,
        ),
    ).quantity_owned = 1
    db.commit()

    response = api.patch(
        url(proxied.id, card), json={"proxy_quantity": 1, "acquired_quantity": 1}
    )

    assert response.status_code == 200, response.text
    assert owned(db, card) == 2


def test_conversion_short_of_copies_writes_nothing(api, db, card, proxied):
    response = api.patch(
        url(proxied.id, card), json={"proxy_quantity": 0, "acquired_quantity": 2}
    )

    assert response.status_code == 409
    assert owned(db, card) == 0
    assert line_of(db, proxied.id, card).proxy_quantity == 3


def test_buying_more_copies_for_a_line(api, db, card):
    deck = make_deck(db)
    db.commit()
    api.post(f"/decks/{deck.id}/cartes", json=body(card, 2, acquired=2))

    response = api.patch(
        url(deck.id, card), json={"quantity": 4, "acquired_quantity": 2}
    )

    assert response.status_code == 200, response.text
    assert owned(db, card) == 4


def test_conversion_on_an_archived_deck_is_refused(api, db, card, proxied):
    api.patch(f"/decks/{proxied.id}", json={"archived": True})

    response = api.patch(
        url(proxied.id, card), json={"proxy_quantity": 1, "acquired_quantity": 2}
    )

    assert response.status_code == 409
    assert owned(db, card) == 0


def test_conversion_ceiling_is_a_conflict(api, db, card, proxied):
    db.get(
        CardCopy,
        (
            default_user_id(db),
            unsorted_inventory_id(db),
            card.id,
            "EN",
            card.card_set_id,
        ),
    ).quantity_owned = MAX_DB_INT
    db.commit()

    response = api.patch(
        url(proxied.id, card), json={"proxy_quantity": 2, "acquired_quantity": 1}
    )

    assert response.status_code == 409
    assert owned(db, card) == MAX_DB_INT


def test_full_conversion_lets_the_deck_drop_proxies(api, db, card, proxied):
    api.patch(url(proxied.id, card), json={"proxy_quantity": 0, "acquired_quantity": 3})

    response = api.patch(f"/decks/{proxied.id}", json={"proxy_allowed": False})

    assert response.status_code == 200
    assert owned(db, card) == 3


# --------------------------------------------------------------------------
# `update_card` facing the dead end of `add_card` (docs/incidents/lot4b-…, question 3)
#
# Before fix A1, `add_card` refused (409) a line without collection entry when
# `acquired_quantity` was 0, and refused (422) any strictly positive value whenever the
# line consumed no real copy (100 % proxy): no value made the write pass for a card
# absent from the collection. Since A1
# (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`), `deck_card`
# no longer references `card_copy`: a 100 % proxy line is accepted without entry (tests
# further down), and `update_card` can therefore now receive an existing line with no
# entry facing it, which `_check_allocation` and `_acquire` already handled without
# condition on `copy` (fixed in the same move as the model, see the incident report).
# The following tests check, by execution, that no variant of the original dead end
# happens again through `PATCH`, including on a line born without any entry:
#
# 1. moving a line that consumed real copies to 100 % proxy succeeds without touching
#    the entry (it already existed);
# 2. growing a line already 100 % proxy succeeds without any acquisition (the
#    `_check_allocation` check tolerates `copy` with 0 owned, or absent, when the real
#    amount requested is also 0);
# 3. a collection entry still consumed by real copies stays protected by `/stock` (409),
#    but an entry that now only holds proxy (`allocated_real == 0`) is now deleted
#    (204): it is no longer the existence of a line that blocks, only its real
#    consumption counts.
# --------------------------------------------------------------------------


def test_converting_a_fully_owned_line_to_all_proxies_keeps_the_entry_intact(
    api, db, card
):
    """The line consumed 2 real copies; it moves to 100 % proxy.

    The collection entry already existed (created by the initial acquisition): no
    collection check triggers, unlike `add_card` for a new line without entry.
    """
    deck = make_deck(db, proxy_allowed=True)
    db.commit()
    created = api.post(f"/decks/{deck.id}/cartes", json=body(card, 2, acquired=2))
    assert created.status_code == 201, created.text

    response = api.patch(url(deck.id, card), json={"proxy_quantity": 2})

    assert response.status_code == 200, response.text
    assert (response.json()["quantity"], response.json()["proxy_quantity"]) == (2, 2)
    # The entry stays at 2: the copies are now free, not removed.
    assert owned(db, card) == 2


def test_growing_an_all_proxy_line_needs_no_acquisition(api, db, card, proxied):
    """An already 100 % proxy line (`proxied` fixture, entry at 0) grows.

    No `acquired_quantity` value is necessary: `_check_allocation` lets a real
    request of zero pass against an entry with 0 owned, whether the entry exists or
    not, so `update_card` does not oppose the 409/422 refusal that `add_card` opposes
    to an equivalent new line.
    """
    response = api.patch(
        url(proxied.id, card), json={"quantity": 5, "proxy_quantity": 5}
    )

    assert response.status_code == 200, response.text
    assert (response.json()["quantity"], response.json()["proxy_quantity"]) == (5, 5)
    assert owned(db, card) == 0


def test_a_stock_entry_backing_only_proxies_can_now_be_deleted(api, db, card, proxied):
    """Reverses what this test documented before A1.

    Before the fix, this test asserted that the sub-case "existing line without
    entry" was unreachable: the composite FK of `deck_card` to `card_copy` guaranteed
    that an entry referenced by a line could not disappear. Since A1,
    `stock.delete_copy` only counts allocated real copies (`allocated_real`); the
    `proxied` fixture is a 100 % proxy line (no real copy consumed), so the entry
    with 0 owned that it references is now deleted (204), and the deck line survives
    it, orphaned
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). The
    symmetric case (an entry still consumed by real copies stays protected) is
    covered elsewhere (`test_deck_stock_lifecycle.py`).
    """
    response = api.delete(f"/stock/{card.id}/EN/{card.card_set_id}")

    assert response.status_code == 204
    assert owned(db, card) is None
    assert line_of(db, proxied.id, card) is not None
    assert line_of(db, proxied.id, card).proxy_quantity == 3


# --------------------------------------------------------------------------
# /sync: deck_card.upsert carries the acquisition
# --------------------------------------------------------------------------


def upsert_line(ref: dict, card, quantity, proxy=0, acquired=None, **envelope):
    return op(
        "deck_card.upsert",
        deck=ref,
        data=body(card, quantity, proxy=proxy, acquired=acquired),
        **envelope,
    )


def test_sync_builds_an_already_mounted_deck(api, db, card):
    """Creation of a deck and its composition offline, in the same batch."""
    ref = str(uuid4())
    result = sync_batch(
        api,
        op("deck.create", client_ref=ref, data={"name": "Déjà monté"}),
        upsert_line({"client_ref": ref}, card, 4, acquired=4),
    )

    assert outcomes(result) == [("applied", None), ("applied", None)]
    assert result["results"][1]["resource"]["kind"] == "deck_card"
    assert owned(db, card) == 4


def test_sync_replay_of_an_acquisition_is_not_reapplied(api, db, card):
    deck = make_deck(db)
    db.commit()
    operation = upsert_line({"deck_id": deck.id}, card, 2, acquired=2)

    first = sync_batch(api, operation)
    again = sync_batch(api, operation)

    assert outcomes(first) == [("applied", None)]
    assert outcomes(again) == [("replayed", None)]
    assert owned(db, card) == 2


def test_sync_duplicate_acquisition_under_a_new_key_is_invalid(api, db, card):
    """The same entry queued twice: the bound refuses the duplicate."""
    deck = make_deck(db)
    db.commit()
    sync_batch(api, upsert_line({"deck_id": deck.id}, card, 2, acquired=2))

    duplicate = sync_batch(api, upsert_line({"deck_id": deck.id}, card, 2, acquired=2))

    assert outcomes(duplicate) == [("rejected", "invalid")]
    assert owned(db, card) == 2


def test_sync_converts_proxies_on_an_existing_line(api, db, card, proxied):
    result = sync_batch(
        api, upsert_line({"deck_id": proxied.id}, card, 3, proxy=0, acquired=3)
    )

    assert outcomes(result) == [("applied", None)]
    assert owned(db, card) == 3
    assert line_of(db, proxied.id, card).proxy_quantity == 0


def test_sync_refusal_keeps_stock_intact_and_the_batch_goes_on(api, db, card):
    other = make_card(db, "Deflection", CardCategory.LIBRARY)
    other.card_set_id = make_printing(db, other).card_set_id
    deck = make_deck(db)
    db.commit()

    result = sync_batch(
        api,
        upsert_line({"deck_id": deck.id}, card, 3, acquired=2),  # 1 manquant
        upsert_line({"deck_id": deck.id}, other, 1, acquired=1),
    )

    assert outcomes(result) == [("rejected", "conflict"), ("applied", None)]
    assert owned(db, card) is None
    assert owned(db, other) == 1


def test_sync_database_refusal_rolls_back_the_acquisition(api, db, card):
    deck = make_deck(db)
    db.commit()
    db.execute(
        text(
            "CREATE TRIGGER refuse_deck_card BEFORE INSERT ON deck_card "
            "BEGIN SELECT RAISE(ABORT, 'refus de test'); END"
        )
    )
    db.commit()

    result = sync_batch(api, upsert_line({"deck_id": deck.id}, card, 2, acquired=2))

    assert outcomes(result) == [("rejected", "conflict")]
    assert owned(db, card) is None


@pytest.mark.parametrize(
    ("setup", "language", "expected"),
    [
        ("ceiling", "EN", "conflict"),
        ("archived", "EN", "conflict"),
        (None, "DE", "not_found"),
    ],
)
def test_sync_refuses_like_the_online_route(api, db, card, setup, language, expected):
    deck = make_deck(db)
    if setup == "ceiling":
        make_copy(db, card, quantity_owned=MAX_DB_INT, card_set_id=card.card_set_id)
    db.commit()
    if setup == "archived":
        api.patch(f"/decks/{deck.id}", json={"archived": True})

    operation = op(
        "deck_card.upsert",
        deck={"deck_id": deck.id},
        data=body(card, 1, acquired=1, language=language),
    )
    result = sync_batch(api, operation)

    assert outcomes(result) == [("rejected", expected)]


def test_fingerprint_of_an_operation_without_acquisition_is_unchanged(card):
    """An operation queued before Lot 4b keeps its fingerprint.

    `fingerprint` only hashes the fields provided: the new field, absent, does not
    enter the computation, and the replay of an old operation stays a `replayed`, not
    a `mismatched_replay`.
    """
    raw = op("deck_card.upsert", deck={"deck_id": 1}, data=body(card, 2))
    [operation] = SyncRequest.model_validate({"operations": [raw]}).operations

    legacy = json.dumps(
        {**raw, "recorded_at": "2026-09-25T18:00:00Z"},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    assert fingerprint(operation) == sha256(legacy.encode("utf-8")).hexdigest()


def test_sync_mounts_a_legal_deck_from_scratch_then_activates_it(api, db, card):
    """The full use case: a deck built before the application, entered in one go.

    No stock at the start. The deck is born a draft (a new deck is empty, hence
    illegal), receives its composition with its copies, then is activated.
    """
    crypt = make_card(db, "Vampire sans groupe", CardCategory.CRYPT)
    crypt.card_set_id = make_printing(db, crypt).card_set_id
    db.commit()
    ref = str(uuid4())

    result = sync_batch(
        api,
        op("deck.create", client_ref=ref, data={"name": "Monté en 2019"}),
        upsert_line({"client_ref": ref}, crypt, 12, acquired=12),
        upsert_line({"client_ref": ref}, card, 60, acquired=60),
        op("deck.update", deck={"client_ref": ref}, data={"status": "active"}),
    )

    assert [o for o, _ in outcomes(result)] == ["applied"] * 4
    assert (owned(db, crypt), owned(db, card)) == (12, 60)
