"""Lot 17, P12: the server removes `proxy_allowed` when a card write makes a deck in
preparation complete.

Rule (`docs/reference/regles-vtes.md`, the section on proxy permission and status,
decided by the user on 2026-12-12): after a line write, if the deck was "En
préparation" before, if it is "Complet" after (legal that very day and without any
proxy) and if it allowed proxies, the permission drops in the same transaction. Each
case is played through `/sync` and through the card routes.
"""

from types import SimpleNamespace

import pytest

from app.models import CardCategory
from tests.helpers import (
    add_languages,
    login_default_account,
    make_card,
    make_deck,
    make_printing,
    unsorted_inventory_id,
)
from tests.test_lot_import_vdb_sync import (
    by_id,
    composition,
    drop,
    line,
    outcomes,
    own,
    patch,
    proxy_allowed,
    put,
    send,
)
from tests.test_sync_service import op


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    unsorted_inventory_id(db)
    db.commit()
    return api


@pytest.fixture
def cards(db):
    """12 vampires and 60 library cards owned; one Govern owned, one Govern more."""
    add_languages(db, "EN")
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    govern = make_printing(db, make_card(db, "Govern", CardCategory.LIBRARY))
    own(db, vampire, 12)
    own(db, livre, 59)
    own(db, govern, 1)
    db.commit()
    return SimpleNamespace(vampire=vampire, livre=livre, govern=govern)


def deck_with(db, cards, *, govern_proxy=1, allowed=True, livre=59, name="Deck"):
    """A deck of 12 + 59 + 1 Govern (of which `govern_proxy` as proxy)."""
    deck = make_deck(db, name, proxy_allowed=allowed)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.livre, livre, 0)
    put(db, deck, cards.govern, 1, govern_proxy)
    db.commit()
    return deck


def url(deck, printing) -> str:
    return (
        f"/decks/{deck.id}/cartes/{printing.card_id}/EN/{printing.card_set_id}"
    )


def status(api, deck) -> str:
    return api.get(f"/decks/{deck.id}").json()["status"]


# --------------------------------------------------------------------------
# A deck in preparation becomes complete: the permission drops
# --------------------------------------------------------------------------


def test_sync_the_take_of_the_last_proxy_drops_the_permission(api, db, cards):
    deck = deck_with(db, cards)
    assert status(api, deck) == "draft"

    results = send(api, line(by_id(deck), cards.govern, 1, 0))

    assert outcomes(results) == ["applied"]
    assert status(api, deck) == "active"
    assert proxy_allowed(db, deck.id) is False


def test_rest_the_take_of_the_last_proxy_drops_the_permission(api, db, cards):
    deck = deck_with(db, cards)

    response = api.patch(url(deck, cards.govern), json={"proxy_quantity": 0})

    assert response.status_code == 200
    assert status(api, deck) == "active"
    assert proxy_allowed(db, deck.id) is False


def test_sync_removing_the_last_proxy_line_drops_the_permission(api, db, cards):
    """12 vampires, 60 library cards and a Govern as proxy: 61 library cards, illegal.
    Removing the proxy line makes the deck legal and without proxy.
    """
    deck = deck_with(db, cards, livre=60)
    assert status(api, deck) == "draft"

    results = send(api, drop(by_id(deck), cards.govern))

    assert outcomes(results) == ["applied"]
    assert status(api, deck) == "active"
    assert proxy_allowed(db, deck.id) is False


def test_rest_removing_the_last_proxy_line_drops_the_permission(api, db, cards):
    deck = deck_with(db, cards, livre=60)

    assert api.delete(url(deck, cards.govern)).status_code == 204

    assert proxy_allowed(db, deck.id) is False


def test_sync_adding_the_last_real_card_to_a_new_deck_drops_the_permission(
    api, db, cards
):
    """A new deck that never played a proxy loses the permission the day it becomes
    complete (replaces the precision of 2026-12-11).
    """
    deck = make_deck(db, "Neuf", proxy_allowed=True)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.livre, 59, 0)
    db.commit()
    assert proxy_allowed(db, deck.id) is True

    results = send(api, line(by_id(deck), cards.govern, 1, 0))

    assert outcomes(results) == ["applied"]
    assert status(api, deck) == "active"
    assert proxy_allowed(db, deck.id) is False


def test_rest_adding_the_last_real_card_to_a_new_deck_drops_the_permission(
    api, db, cards
):
    deck = make_deck(db, "Neuf", proxy_allowed=True)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.livre, 59, 0)
    db.commit()

    response = api.post(
        f"/decks/{deck.id}/cartes",
        json={
            "card_id": cards.govern.card_id,
            "language_code": "EN",
            "card_set_id": cards.govern.card_set_id,
            "quantity": 1,
        },
    )

    assert response.status_code == 201
    assert proxy_allowed(db, deck.id) is False


# --------------------------------------------------------------------------
# The cases where the permission stays
# --------------------------------------------------------------------------


def test_an_illegal_deck_losing_its_last_proxy_keeps_the_permission(api, db, cards):
    deck = make_deck(db, "Illégal", proxy_allowed=True)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.govern, 1, 1)
    db.commit()

    sync = send(api, line(by_id(deck), cards.govern, 1, 0))
    assert outcomes(sync) == ["applied"]
    assert proxy_allowed(db, deck.id) is True
    assert status(api, deck) == "draft"

    put_back = api.patch(url(deck, cards.govern), json={"proxy_quantity": 0})
    assert put_back.status_code == 200
    assert proxy_allowed(db, deck.id) is True


def test_a_write_that_leaves_a_proxy_keeps_the_permission(api, db, cards):
    deck = deck_with(db, cards, govern_proxy=1)

    # The deck stays in preparation: it still plays a proxy (another Govern).
    results = send(api, line(by_id(deck), cards.govern, 2, 1))

    assert outcomes(results) == ["applied"]
    assert proxy_allowed(db, deck.id) is True


def test_a_deck_already_complete_keeps_the_permission_the_user_ticked(
    api, db, cards
):
    """Ticking the box again on a complete deck keeps it, and a card write that leaves
    it complete does not remove it: only the move from "En préparation" to "Complet"
    removes it.
    """
    deck = deck_with(db, cards, govern_proxy=0, allowed=False)
    assert status(api, deck) == "active"
    assert outcomes(send(api, patch(by_id(deck), proxy_allowed=True))) == ["applied"]
    assert proxy_allowed(db, deck.id) is True

    sync = send(api, line(by_id(deck), cards.govern, 1, 0))
    rest = api.patch(url(deck, cards.govern), json={"proxy_quantity": 0})

    assert outcomes(sync) == ["applied"]
    assert rest.status_code == 200
    assert status(api, deck) == "active"
    assert proxy_allowed(db, deck.id) is True


def test_a_deck_that_does_not_allow_proxies_is_left_alone(api, db, cards):
    deck = deck_with(db, cards, govern_proxy=0, allowed=False)

    assert outcomes(send(api, line(by_id(deck), cards.govern, 1, 0))) == ["applied"]
    assert proxy_allowed(db, deck.id) is False


# --------------------------------------------------------------------------
# /sync: granularity, v2.2 queues, replay
# --------------------------------------------------------------------------


def test_sync_the_drop_is_decided_at_the_end_of_the_batch(api, db, cards):
    """Once per deck, on the result of the batch: the take that removes the last proxy
    does not withdraw the permission on the spot. A proxy line that follows in the
    batch is accepted, the deck stays in preparation and keeps its box.
    """
    deck = deck_with(db, cards)
    extra = make_printing(db, make_card(db, "Autre", CardCategory.LIBRARY))
    db.commit()

    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 0),  # complete for an instant
        line(by_id(deck), extra, 1, 1),  # one more proxy
    )

    assert outcomes(results) == ["applied", "applied"]
    assert proxy_allowed(db, deck.id) is True
    assert status(api, deck) == "draft"


def test_sync_a_batch_that_ends_complete_drops_at_its_end(api, db, cards):
    """Take of the last proxy in a batch, followed by other operations: the withdrawal
    is written at the end of the batch.
    """
    deck = deck_with(db, cards)

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), cards.govern, 1, 0),
        patch(by_id(deck), notes="pris au stock"),
    )

    assert outcomes(results) == ["applied"] * 3
    assert proxy_allowed(db, deck.id) is False
    assert status(api, deck) == "active"


@pytest.fixture
def swap(db, cards):
    """A legal deck without A (12 vampires, 60 library cards) that plays a single proxy
    (A, a Govern), and line B which would replace it (another proxy).
    """
    deck = deck_with(db, cards, livre=60)
    other = make_printing(db, make_card(db, "Autre", CardCategory.LIBRARY))
    db.commit()
    return SimpleNamespace(deck=deck, a=cards.govern, b=other)


def test_sync_replacing_a_proxy_by_another_loses_nothing(api, db, swap):
    """Removing A makes the deck complete for an instant; B then arrives as proxy. Both
    are accepted, the permission stays, the deck stays in preparation.
    """
    deck, a, b = swap.deck, swap.a, swap.b

    results = send(api, drop(by_id(deck), a), line(by_id(deck), b, 1, 1))

    assert outcomes(results) == ["applied", "applied"]
    assert proxy_allowed(db, deck.id) is True
    assert status(api, deck) == "draft"


def test_sync_a_v22_replacement_keeps_its_lines_and_refuses_the_final_drop(
    api, db, swap
):
    """v2.2 queue: head `proxy_allowed: true`, removal, proxy line, then the final
    `deck.update` `proxy_allowed: false`. A proxy remains: the last one is refused
    (`conflict`), as before, and no line is lost.
    """
    deck, a, b = swap.deck, swap.a, swap.b

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        drop(by_id(deck), a),
        line(by_id(deck), b, 1, 1),
        patch(by_id(deck), proxy_allowed=False),
    )

    assert outcomes(results) == ["applied"] * 3 + ["rejected:conflict"]
    assert "play a proxy" in results[3]["error"]["message"]
    assert proxy_allowed(db, deck.id) is True
    assert composition(db, deck.id)[(b.card_id, b.card_set_id, "EN")] == (1, 1)


def test_sync_a_split_replacement_is_accepted_after_the_permission_is_given_again(
    api, db, swap
):
    """Batch cut in two: the first removes A (complete deck, the permission drops); the
    second gives the permission back before the proxy line.
    """
    deck, a, b = swap.deck, swap.a, swap.b

    assert outcomes(send(api, drop(by_id(deck), a))) == ["applied"]
    assert proxy_allowed(db, deck.id) is False
    assert status(api, deck) == "active"

    results = send(
        api, patch(by_id(deck), proxy_allowed=True), line(by_id(deck), b, 1, 1)
    )

    assert outcomes(results) == ["applied", "applied"]
    assert proxy_allowed(db, deck.id) is True
    assert status(api, deck) == "draft"


def test_sync_a_v22_queue_with_its_explicit_drop_is_still_accepted(api, db, cards):
    """The queue written by v2.2 puts a `deck.update` `proxy_allowed: false` as last
    operation: the server already withdrew the permission at the take, the operation
    passes without effect.
    """
    deck = deck_with(db, cards)

    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 0),
        patch(by_id(deck), proxy_allowed=False),
    )

    assert outcomes(results) == ["applied", "applied"]
    assert proxy_allowed(db, deck.id) is False


def test_sync_a_vdb_update_in_two_steps_ends_without_permission(api, db, cards):
    """Update from VDB: the lines first as proxy, then the take. The deck is in
    preparation after step 3, complete at the take.
    """
    deck = make_deck(db, "VDB", proxy_allowed=False)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.livre, 59, 0)
    db.commit()

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),  # 1
        line(by_id(deck), cards.govern, 1, 1),  # 3: proxy first
        line(by_id(deck), cards.govern, 1, 0),  # 5: the take
    )

    assert outcomes(results) == ["applied"] * 3
    assert proxy_allowed(db, deck.id) is False
    assert status(api, deck) == "active"


def test_sync_a_refused_take_leaves_the_proxy_and_the_permission(api, db, cards):
    deck = make_deck(db, "VDB", proxy_allowed=False)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.livre, 59, 0)
    rival = make_deck(db, "Rival")
    put(db, rival, cards.govern, 1, 0)  # the owned Govern is already taken
    db.commit()

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), cards.govern, 1, 1),
        line(by_id(deck), cards.govern, 1, 0),  # refused: no free copy left
    )

    assert outcomes(results) == ["applied", "applied", "rejected:conflict"]
    assert proxy_allowed(db, deck.id) is True
    assert status(api, deck) == "draft"


def test_sync_an_import_of_a_complete_list_ends_without_permission(api, db, cards):
    """`deck.create` with `proxy_allowed: true`: a deck without lines is in preparation;
    proxy lines then takes make it complete.
    """
    created = send(
        api,
        op(
            "deck.create",
            client_ref="import",
            data={"name": "Import", "proxy_allowed": True},
        ),
    )
    ref = {"client_ref": "import"}
    deck_id = created[0]["resource"]["deck_id"]
    assert proxy_allowed_of(api, deck_id) is True

    results = send(
        api,
        *[
            line(ref, printing, quantity, 0)
            for printing, quantity in (
                (cards.vampire, 12),
                (cards.livre, 59),
                (cards.govern, 1),
            )
        ],
    )

    assert outcomes(results) == ["applied"] * 3
    assert proxy_allowed_of(api, deck_id) is False
    assert api.get(f"/decks/{deck_id}").json()["status"] == "active"


def test_sync_the_replay_of_a_drop_is_idempotent(api, db, cards):
    deck = deck_with(db, cards)
    take = line(by_id(deck), cards.govern, 1, 0)

    assert outcomes(send(api, take)) == ["applied"]
    assert outcomes(send(api, take)) == ["replayed"]
    assert proxy_allowed(db, deck.id) is False


def proxy_allowed_of(api, deck_id: int) -> bool:
    return api.get(f"/decks/{deck_id}").json()["proxy_allowed"]
