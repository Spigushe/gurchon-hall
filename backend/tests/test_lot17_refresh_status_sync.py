"""Lot 17, P11: a deck's status is computed, it is no longer entered.

Rule (`docs/reference/regles-vtes.md`, the deck status section), decided by the user
on 2026-12-10: a deck legal on the server's day and playing no proxy is complete
(`active`), any other deck is in preparation (`draft`). The server computes it at
each read; the `deck.status` column stays in the database without being read or
written.

This module checks it through the queue (`POST /sync`), where Lot 17 had first set a
mechanism specific to "Mettre à jour depuis VDB" (P9: `status: "draft"` at the head
of the transaction, `deck.update` to `active` as seventh and last step). This
mechanism is removed: the update reconciles the changes of the collection (Import VDB
lot, six steps) and the status follows from it. Two guarantees remain to hold:

* `status` stays in `DeckCreate` and `DeckUpdate`, deprecated, accepted and without
  effect. An operation written in v2.2 (head patch `{status: "draft", proxy_allowed:
  true}`, manual toggle) or on this branch (step 7) replays without refusal, with the
  same fingerprint; none changes the status.
* No more refusal for illegality: neither `conflict` through the queue, nor 409
  online. The message "Un deck illégal ne devrait pas être monté" no longer exists.

The tests marked "(étape backend)" in the report of step A1 bis stay red as long as
`services/decks.py` does not apply the rule.
"""

from types import SimpleNamespace

import pytest
from sqlalchemy import text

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
    binder,
    by_id,
    composition,
    key,
    line,
    outcomes,
    own,
    patch,
    proxy_allowed,
    put,
    send,
    transfer,
)
from tests.test_sync_service import op

REFUSAL = "Un deck illégal ne devrait pas être monté"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    unsorted_inventory_id(db)
    db.commit()  # otherwise SQLite returns "database is locked" on the API's write
    return api


def store_status(db, deck_id: int, value: str) -> None:
    """Writes the `deck.status` column as v2.2 would have left it.

    By SQL, and not through the ORM attribute, which the backend step renames
    (`legacy_status`): the column keeps its name in the database.
    """
    db.execute(
        text("UPDATE deck SET status = :value WHERE id = :id"),
        {"value": value, "id": deck_id},
    )
    db.commit()


@pytest.fixture
def govern(db):
    """Govern the Unaligned under two printings, as in `test_lot_import_vdb_sync.py`:
    `old` (old set) and `new` (the latest, that of an import's proxies).
    """
    add_languages(db, "EN", "FR")
    card = make_card(db, "Govern the Unaligned", CardCategory.LIBRARY)
    printings = SimpleNamespace(
        old=make_printing(db, card), new=make_printing(db, card)
    )
    db.commit()
    return printings


@pytest.fixture
def complete(db, govern):
    """A legal deck without proxy: 12 vampires and 60 library cards, all owned in "Non
    rangé". v2.2 had marked it built.
    """
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    own(db, vampire, 12)
    own(db, livre, 60)
    deck = make_deck(db, "Complet")
    put(db, deck, vampire, 12, 0)
    put(db, deck, livre, 60, 0)
    db.commit()
    store_status(db, deck.id, "active")
    return deck, vampire, livre


def state(api, deck_id: int) -> tuple[str, bool, int, int]:
    """(status, legal, crypt, library), read through the API."""
    legality = api.get(f"/decks/{deck_id}/legalite").json()
    return (
        api.get(f"/decks/{deck_id}").json()["status"],
        legality["is_legal"],
        legality["crypt_count"],
        legality["library_count"],
    )


def refresh(deck, livre, govern, classeur: int, unsorted: int, *, livre_after=58):
    """An update from VDB as the client files it since Lot 17: the six steps of the
    Import VDB lot, without status. VDB lowers the library cards and adds two
    Governs; the form takes a Govern EN from "Non rangé" and a Govern FR of an old
    set from a binder.
    """
    return [
        patch(by_id(deck), proxy_allowed=True),  # 1
        line(by_id(deck), livre, livre_after, 0),  # 2 : baisse (`lowerLine`)
        line(by_id(deck), govern.new, 1, 1),  # 3: proxy first
        line(by_id(deck), govern.old, 1, 1, "FR"),  # 3
        transfer(govern.old, classeur, unsorted, 1, "FR"),  # 4
        line(by_id(deck), govern.new, 1, 0),  # 5: the takes
        line(by_id(deck), govern.old, 1, 0, "FR"),  # 5
        patch(by_id(deck), proxy_allowed=False),  # 6: no proxy any more
    ]


def p9_refresh(deck, livre, govern, classeur: int, unsorted: int, *, livre_after=58):
    """The same update in the shape of the first version of Lot 17 (P9, never released
    from the branch): `status: "draft"` at the head, like v2.2, and a move to
    `active` as seventh step.
    """
    head, *body = refresh(
        deck, livre, govern, classeur, unsorted, livre_after=livre_after
    )
    head["data"]["status"] = "draft"
    return [head, *body, patch(by_id(deck), status="active")]


@pytest.fixture
def served(api, db, govern):
    """A Govern EN free in "Non rangé", a Govern FR in a binder."""
    classeur = binder(api)
    own(db, govern.new, 1)
    own(db, govern.old, 1, "FR", inventory_id=classeur)
    db.commit()
    return classeur, unsorted_inventory_id(db)


# --------------------------------------------------------------------------
# Update from VDB: the status follows from the resulting list
# --------------------------------------------------------------------------


def test_a_complete_and_legal_update_leaves_the_deck_complete(
    api, db, govern, complete, served
):
    deck, _, livre = complete
    batch = refresh(deck, livre, govern, *served)

    results = send(api, *batch)

    assert outcomes(results) == ["applied"] * len(batch)
    assert state(api, deck.id) == ("active", True, 12, 60)
    expected = composition(db, deck.id)
    assert expected[key(govern.new)] == (1, 0)
    assert expected[key(govern.old, "FR")] == (1, 0)
    assert proxy_allowed(db, deck.id) is False

    # The same batch sent again (lost response): nothing is redone.
    again = send(api, *batch)

    assert [result["outcome"] for result in again] == ["replayed"] * len(batch)
    assert state(api, deck.id) == ("active", True, 12, 60)
    assert composition(db, deck.id) == expected


def test_an_illegal_list_puts_the_deck_in_preparation_without_any_refusal(
    api, db, govern, complete, served
):
    """VDB removes four library cards and adds two Governs: 58 library cards. Everything
    passes, nothing is refused; the deck is in preparation.
    """
    deck, _, livre = complete
    batch = refresh(deck, livre, govern, *served, livre_after=56)

    results = send(api, *batch)

    assert outcomes(results) == ["applied"] * len(batch)
    assert state(api, deck.id) == ("draft", False, 12, 58)
    assert composition(db, deck.id)[key(govern.new)] == (1, 0)


def test_an_update_that_only_removes_cards_is_judged_on_the_result(api, db, complete):
    deck, _, livre = complete

    results = send(api, line(by_id(deck), livre, 58, 0))

    assert outcomes(results) == ["applied"]
    assert state(api, deck.id) == ("draft", False, 12, 58)


def test_a_refused_take_leaves_a_proxy_so_the_deck_is_in_preparation(
    api, db, govern, complete, served
):
    """Another device took the Govern EN before the replay: its take is refused, the
    line stays proxy and so does the withdrawal of the permission. The list stays
    legal, but the deck plays a proxy: in preparation (rule changed on 2026-12-10; A1
    had left it built).
    """
    deck, _, livre = complete
    rival = make_deck(db, "Rival")
    db.commit()
    assert outcomes(send(api, line(by_id(rival), govern.new, 1, 0))) == ["applied"]

    results = send(api, *refresh(deck, livre, govern, *served))

    assert outcomes(results) == [
        "applied",
        "applied",
        "applied",
        "applied",
        "applied",
        "rejected:conflict",
        "applied",
        "rejected:conflict",
    ]
    assert "play a proxy" in results[7]["error"]["message"]
    assert state(api, deck.id) == ("draft", True, 12, 60)
    assert composition(db, deck.id)[key(govern.new)] == (1, 1)
    assert proxy_allowed(db, deck.id) is True


def test_an_incomplete_update_leaves_the_deck_in_preparation(api, db, govern, complete):
    """Nothing free for the two Governs coming in: they stay proxy."""
    deck, _, livre = complete

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), livre, 58, 0),
        line(by_id(deck), govern.new, 2, 2),
    )

    assert outcomes(results) == ["applied"] * 3
    assert state(api, deck.id) == ("draft", True, 12, 60)


def test_a_deck_becomes_complete_when_its_last_proxy_is_taken(api, db, govern):
    """The deck played two Governs as proxy, v2.2 had left it built: it is in
    preparation. The two Governs arrive in the collection and are taken from stock:
    the deck is complete, without any status patch.
    """
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    own(db, vampire, 12)
    own(db, livre, 58)
    deck = make_deck(db, "Deux proxies", proxy_allowed=True)
    put(db, deck, vampire, 12, 0)
    put(db, deck, livre, 58, 0)
    put(db, deck, govern.new, 2, 2)
    db.commit()
    store_status(db, deck.id, "active")

    assert state(api, deck.id) == ("draft", True, 12, 60)

    own(db, govern.new, 2)
    db.commit()
    results = send(
        api,
        line(by_id(deck), govern.new, 2, 0),
        patch(by_id(deck), proxy_allowed=False),
    )

    assert outcomes(results) == ["applied", "applied"]
    assert state(api, deck.id) == ("active", True, 12, 60)


# --------------------------------------------------------------------------
# Old queue shapes replay without refusal and without effect
# --------------------------------------------------------------------------


@pytest.mark.parametrize("take_refused", [False, True])
def test_a_queued_p9_refresh_replays_and_its_status_patches_change_nothing(
    api, db, govern, complete, served, take_refused
):
    """An update filed with `status: "draft"` at the head and step 7: no status
    operation is refused, and the status follows the list.
    """
    deck, _, livre = complete
    if take_refused:
        rival = make_deck(db, "Rival")
        db.commit()
        send(api, line(by_id(rival), govern.new, 1, 0))
    batch = p9_refresh(deck, livre, govern, *served)

    results = send(api, *batch)

    assert results[0]["outcome"] == "applied"  # the head patch, status included
    assert results[-1]["outcome"] == "applied"  # step 7, without effect
    if take_refused:
        assert state(api, deck.id) == ("draft", True, 12, 60)
    else:
        assert state(api, deck.id) == ("active", True, 12, 60)
        assert outcomes(results) == ["applied"] * len(batch)


def test_a_v22_head_patch_keeps_its_proxy_permission(api, db, govern, complete):
    """The head patch of a v2.2 update carries `status` and `proxy_allowed`: refused as
    a whole, it would make the proxy lines that follow be refused, after the removals
    (deck cut off). It passes, and the permission with it.
    """
    deck, _, livre = complete

    results = send(
        api,
        patch(by_id(deck), status="draft", proxy_allowed=True),
        line(by_id(deck), livre, 58, 0),
        line(by_id(deck), govern.new, 2, 2),
    )

    assert outcomes(results) == ["applied"] * 3
    assert proxy_allowed(db, deck.id) is True
    assert composition(db, deck.id)[key(govern.new)] == (2, 2)
    assert state(api, deck.id) == ("draft", True, 12, 60)


def test_a_status_operation_applied_before_the_update_replays_unchanged(
    api, db, complete
):
    """Same key, same payload: the fingerprint follows `exclude_unset` and `status`
    stays a field of the schema, so a replay returns `replayed`, never
    `mismatched_replay`.
    """
    deck, _, _ = complete
    toggle = patch(by_id(deck), status="draft")

    assert outcomes(send(api, toggle)) == ["applied"]
    assert outcomes(send(api, toggle)) == ["replayed"]
    assert state(api, deck.id)[0] == "active"


def test_a_manual_status_toggle_never_forces_the_status(api, db, complete):
    """The manual toggle of v2.2 in both directions: applied, without effect; the legal
    deck without proxy stays complete.
    """
    deck, _, _ = complete

    results = send(
        api,
        patch(by_id(deck), status="draft"),
        patch(by_id(deck), status="active"),
        patch(by_id(deck), status="draft", notes="repris au club"),
    )

    assert outcomes(results) == ["applied"] * 3
    body = api.get(f"/decks/{deck.id}").json()
    assert body["status"] == "active"
    assert body["notes"] == "repris au club"


def test_an_old_activation_of_an_illegal_deck_is_no_longer_refused(api, db):
    """An empty deck created `active` and a request to move to `active` on an illegal
    deck: before Lot 17, two `conflict`; now applied, and the deck is in preparation.
    """
    created = send(
        api,
        op("deck.create", client_ref="vide", data={"name": "Vide", "status": "active"}),
    )
    assert outcomes(created) == ["applied"]
    deck_id = created[0]["resource"]["deck_id"]

    results = send(api, patch({"deck_id": deck_id}, status="active"))

    assert outcomes(results) == ["applied"]
    assert all(REFUSAL not in str(result) for result in [*created, *results])
    assert api.get(f"/decks/{deck_id}").json()["status"] == "draft"


def test_a_status_only_update_on_an_archived_deck_applies_and_does_nothing(
    api, db, complete
):
    """Before Lot 17, refused as `conflict` (archived deck). The service removes
    `status` before any check: nothing is left to apply, the operation passes and the
    deck stays archived.
    """
    deck, _, _ = complete
    assert outcomes(send(api, patch(by_id(deck), archived=True))) == ["applied"]
    archived_at = api.get(f"/decks/{deck.id}").json()["archived_at"]

    results = send(api, patch(by_id(deck), status="draft"))

    assert outcomes(results) == ["applied"]
    body = api.get(f"/decks/{deck.id}").json()
    assert body["archived_at"] == archived_at
    assert body["status"] == "active"  # legal and without proxy, even archived
    # Another field than `status` stays refused on an archived deck.
    refused = send(api, patch(by_id(deck), status="draft", notes="non"))
    assert outcomes(refused) == ["rejected:conflict"]


# --------------------------------------------------------------------------
# The column is no longer read: lists, filter and export
# --------------------------------------------------------------------------


def test_the_stored_column_is_ignored_by_every_read(api, db, govern, complete):
    """The column says the opposite of the rule for both decks: v2.2 had marked a proxy
    deck as built, and left a complete deck as draft. Detail, list, filter and export
    return the computed status.
    """
    deck, _, _ = complete
    store_status(db, deck.id, "draft")
    proxied = make_deck(db, "Proxies", proxy_allowed=True)
    put(db, proxied, govern.new, 2, 2)
    db.commit()
    store_status(db, proxied.id, "active")

    assert api.get(f"/decks/{deck.id}").json()["status"] == "active"
    assert api.get(f"/decks/{proxied.id}").json()["status"] == "draft"
    listed = {item["id"]: item["status"] for item in api.get("/decks").json()}
    assert listed == {deck.id: "active", proxied.id: "draft"}
    complete_ids = [item["id"] for item in api.get("/decks?status=active").json()]
    preparing_ids = [item["id"] for item in api.get("/decks?status=draft").json()]
    assert (complete_ids, preparing_ids) == ([deck.id], [proxied.id])
    exported = api.get("/moi/export")
    assert exported.status_code == 200, exported.text
    statuses = {item["id"]: item["status"] for item in exported.json()["decks"]}
    assert (statuses[deck.id], statuses[proxied.id]) == ("active", "draft")


def test_a_deleted_deck_is_judged_on_its_frozen_list(api, db, complete):
    deck, _, _ = complete
    store_status(db, deck.id, "draft")
    send(api, patch(by_id(deck), archived=True))
    assert api.delete(f"/decks/{deck.id}").status_code == 204

    body = api.get(f"/decks/{deck.id}").json()

    assert body["deleted_at"] is not None
    assert body["status"] == "active"
