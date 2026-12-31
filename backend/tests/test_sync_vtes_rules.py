"""The VtES rules crossed by `POST /sync`, one by one.

`test_sync_service.py` sets the semantics of the queue; `test_vtes_rules.py` and
`test_deck_legality_audit.py` freeze the rules themselves, online. Here we prove that
**each rule that gates a write** also holds when the write arrives through the queue:
`/sync` neither loosens nor tightens them (contract document, the conflict policy
section).

Rules covered, see `docs/reference/regles-vtes.md`:

* deck legality, five rules: crypt ≥ 12, adjacent groups, library 60 to 90, banned
  card, card not yet legal, with their boundaries;
* since Lot 17 (P11), legality gates nothing any more: it makes the status, computed
  at read time (legal and without proxy: `active`, otherwise `draft`). An old request
  to move to `active` still queued is applied without effect, never refused; proxies
  count in the totals;
* stock accounting: real copies only (proxies consume none), deletion and forbidding
  of proxy refused as long as a deck depends on it, archived deck that holds, deleted
  deck that gives back;
* no rule marked "[to be confirmed]" is here: VP/GW and single-deck tournament have
  no route (Lot 4), so nothing to cross through `/sync`.
"""

from datetime import date, timedelta

import pytest

from app.services import decks, stock
from tests.helpers import (
    login_default_account,
    make_card,
    make_copy,
    unsorted_inventory_id,
)
from tests.test_deck_legality_audit import DAY, LIBRARY, build, crypt, library
from tests.test_sync_service import op, sync_batch


@pytest.fixture
def api(api, db):
    """`api` authenticated by default (Lot 6): this module replays VtES rules already
    tested online, through `/sync`.
    """
    return login_default_account(api, db)


@pytest.fixture
def frozen_today(monkeypatch):
    """The service believes we are on 15 June 2026: no real clock."""
    monkeypatch.setattr(decks, "_today", lambda: DAY)
    return DAY


def activate(api, deck_id: int) -> dict:
    """A request to move to `active` written before Lot 17 and still queued: applied,
    without effect (P11).
    """
    return sync_batch(
        api, op("deck.update", deck={"deck_id": deck_id}, data={"status": "active"})
    )["results"][0]


def status_of(api, deck_id: int) -> str:
    return api.get(f"/decks/{deck_id}").json()["status"]


# --------------------------------------------------------------------------
# Legality: the computed status crosses the five rules
# --------------------------------------------------------------------------


def test_a_legal_deck_is_complete_after_the_queue(api, db, frozen_today):
    deck = build(api, db, crypt(quantity=12), library(quantity=60))

    result = activate(api, deck.id)

    assert result["outcome"] == "applied"
    assert status_of(api, deck.id) == "active"


@pytest.mark.parametrize(
    ("crypt_quantity", "library_quantity", "legal"),
    [
        (12, 60, True),  # both minimums, included
        (11, 60, False),  # crypt one card too small
        (12, 59, False),  # library one card too small
        (12, 90, True),  # library maximum, included
        (12, 91, False),  # library one card too big
    ],
)
def test_the_size_boundaries_hold_through_the_queue(
    api, db, frozen_today, crypt_quantity, library_quantity, legal
):
    deck = build(
        api, db, crypt(quantity=crypt_quantity), library(quantity=library_quantity)
    )

    result = activate(api, deck.id)

    assert result["outcome"] == "applied"
    assert result["error"] is None
    assert status_of(api, deck.id) == ("active" if legal else "draft")


@pytest.mark.parametrize(
    ("groups", "legal"),
    [
        (["G2"], True),  # a single group
        (["G2", "G3"], True),  # two adjacent groups
        (["G6", "G7"], True),  # the last adjacent pair
        (["G2", "G4"], False),  # never 2 + 4
        (["G1", "G2", "G3"], False),  # never three groups
        (["G3", "ANY"], True),  # "Any" is neutral
    ],
)
def test_the_adjacent_groups_rule_holds_through_the_queue(
    api, db, frozen_today, groups, legal
):
    """Twelve crypt cards spread over the requested groups."""
    per_group, remainder = divmod(12, len(groups))
    specs = [
        crypt(
            name=f"Vampire {group}",
            quantity=per_group + (i < remainder),
            group=group,
        )
        for i, group in enumerate(groups)
    ]
    deck = build(api, db, *specs, library(quantity=60))

    result = activate(api, deck.id)

    assert result["outcome"] == "applied"
    assert status_of(api, deck.id) == ("active" if legal else "draft")


@pytest.mark.parametrize(
    ("offset", "banned"),
    # `banned_on` = today + offset: banned from its date on, day included.
    [(-1, True), (0, True), (1, False)],
)
def test_a_banned_card_keeps_the_deck_in_preparation_from_its_ban_day(
    api, db, frozen_today, offset, banned
):
    deck = build(
        api,
        db,
        crypt(name="Bannie", banned_on=DAY + timedelta(days=offset)),
        library(),
    )

    result = activate(api, deck.id)

    assert result["outcome"] == "applied"
    assert status_of(api, deck.id) == ("draft" if banned else "active")


@pytest.mark.parametrize(
    ("offset", "early"),
    # `legal_from` = today + offset: playable from its date on, day included.
    [(-1, False), (0, False), (1, True)],
)
def test_a_card_not_yet_legal_keeps_the_deck_in_preparation_until_its_legal_day(
    api, db, frozen_today, offset, early
):
    deck = build(
        api,
        db,
        crypt(name="Trop tôt", legal_from=DAY + timedelta(days=offset)),
        library(),
    )

    result = activate(api, deck.id)

    assert result["outcome"] == "applied"
    assert status_of(api, deck.id) == ("draft" if early else "active")


def test_a_card_without_dates_is_playable(api, db, frozen_today):
    deck = build(
        api,
        db,
        crypt(name="Sans date", banned_on=None, legal_from=None),
        library(),
    )

    assert activate(api, deck.id)["outcome"] == "applied"
    assert status_of(api, deck.id) == "active"


def test_a_ban_that_starts_after_the_evaluation_day_is_not_a_ban_yet(
    api, db, frozen_today
):
    """`banned_on` is evaluated on the server's day: the future forbids nothing."""
    deck = build(
        api,
        db,
        crypt(name="Bientôt bannie", banned_on=date(2030, 1, 1)),
        library(),
    )

    assert activate(api, deck.id)["outcome"] == "applied"
    assert status_of(api, deck.id) == "active"


# --------------------------------------------------------------------------
# Legality gates no write
# --------------------------------------------------------------------------


def test_building_an_illegal_deck_is_never_blocked_through_the_queue(api, db, world):
    """A draft is incomplete by nature: composition is not guarded."""
    card = make_card(db, "Carte seule", LIBRARY)
    copy = make_copy(db, card, "EN", quantity_owned=1)
    db.commit()
    deck_id = sync_batch(
        api, op("deck.create", client_ref="brouillon", data={"name": "Incomplet"})
    )["results"][0]["resource"]["deck_id"]

    result = sync_batch(
        api,
        op(
            "deck_card.upsert",
            deck={"deck_id": deck_id},
            data={
                "card_id": card.id,
                "language_code": "EN",
                "card_set_id": copy.card_set_id,
                "quantity": 1,
            },
        ),
    )["results"][0]

    assert result["outcome"] == "applied"
    legality = api.get(f"/decks/{deck_id}/legalite").json()
    assert legality["is_legal"] is False


def test_a_complete_deck_that_turns_illegal_stays_editable_through_the_queue(
    api, db, frozen_today
):
    """The deck stays editable; its status follows the list (Lot 17, P11)."""
    deck = build(api, db, crypt(quantity=12), library(quantity=60))
    assert status_of(api, deck.id) == "active"
    line = api.get(f"/decks/{deck.id}").json()["cards"][0]
    card_id, card_set_id = line["card_id"], line["card_set_id"]

    result = sync_batch(
        api,
        op(
            "deck_card.delete",
            deck={"deck_id": deck.id},
            card_id=card_id,
            language_code="EN",
            card_set_id=card_set_id,
        ),
        op(
            "deck.update",
            deck={"deck_id": deck.id},
            data={"notes": "encore actif"},
        ),
    )

    assert [r["outcome"] for r in result["results"]] == ["applied", "applied"]
    assert status_of(api, deck.id) == "draft"
    assert api.get(f"/decks/{deck.id}/legalite").json()["is_legal"] is False


def test_proxies_count_in_the_deck_sizes_through_the_queue(api, db, frozen_today):
    """Twelve crypt vampires of which six proxies: the total is twelve."""
    deck = build(api, db, crypt(quantity=12), library(quantity=60))
    lines = api.get(f"/decks/{deck.id}").json()["cards"]
    crypt_line = next(line for line in lines if line["quantity"] == 12)
    card_id, card_set_id = crypt_line["card_id"], crypt_line["card_set_id"]

    def own(quantity: int) -> dict:
        return op(
            "stock.upsert",
            data={
                "card_id": card_id,
                "language_code": "EN",
                "card_set_id": card_set_id,
                "quantity_owned": quantity,
            },
        )

    # Twelve copies allocated: one cannot own six of them...
    assert sync_batch(api, own(6))["results"][0]["error"]["code"] == "conflict"
    # ... unless six are first put as proxy in the deck (the deck must first allow
    # proxies; Lot 4: property of the deck).
    body = sync_batch(
        api,
        own(12),  # the proxy must be allowed before being used
        op(
            "deck.update",
            deck={"deck_id": deck.id},
            data={"proxy_allowed": True},
        ),
        op(
            "deck_card.upsert",
            deck={"deck_id": deck.id},
            data={
                "card_id": card_id,
                "language_code": "EN",
                "card_set_id": card_set_id,
                "quantity": 12,
                "proxy_quantity": 6,
            },
        ),
        own(6),
    )
    assert [r["outcome"] for r in body["results"]] == ["applied"] * 4
    assert activate(api, deck.id)["outcome"] == "applied"
    legality = api.get(f"/decks/{deck.id}/legalite").json()
    assert (legality["crypt_count"], legality["is_legal"]) == (12, True)
    # Legal, but six proxies: in preparation.
    assert status_of(api, deck.id) == "draft"


# --------------------------------------------------------------------------
# Stock accounting
# --------------------------------------------------------------------------


def test_a_proxy_consumes_no_owned_copy_through_the_queue(api, db, world):
    """4 owned: a line of 6 of which 2 proxies consumes 4 real, not 6."""
    card = world.card
    card_set_id = world.printing.card_set_id
    # `world.deck` already allocates the 4 EN copies: it is emptied to start again, and
    # proxies are allowed on the deck (Lot 4).
    sync_batch(
        api,
        op(
            "deck_card.delete",
            deck={"deck_id": world.deck.id},
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set_id,
        ),
        op(
            "stock.upsert",
            data={
                "card_id": card.id,
                "language_code": "EN",
                "card_set_id": card_set_id,
                "quantity_owned": 4,
            },
        ),
        op(
            "deck.update",
            deck={"deck_id": world.deck.id},
            data={"proxy_allowed": True},
        ),
    )
    unsorted = unsorted_inventory_id(db, world.user_id)
    assert (
        stock.allocated_real(db, world.user_id, unsorted, card.id, "EN", card_set_id)
        == 0
    )

    result = sync_batch(
        api,
        op(
            "deck_card.upsert",
            deck={"deck_id": world.deck.id},
            data={
                "card_id": card.id,
                "language_code": "EN",
                "card_set_id": card_set_id,
                "quantity": 6,
                "proxy_quantity": 2,
            },
        ),
        op(  # a line of 7 of which 2 proxies would ask for 5 real: refused
            "deck_card.upsert",
            deck={"deck_id": world.deck.id},
            data={
                "card_id": card.id,
                "language_code": "EN",
                "card_set_id": card_set_id,
                "quantity": 7,
                "proxy_quantity": 2,
            },
        ),
    )

    assert [r["outcome"] for r in result["results"]] == ["applied", "rejected"]
    assert "Not enough" in result["results"][1]["error"]["message"]
    db.expire_all()
    unsorted = unsorted_inventory_id(db, world.user_id)
    assert (
        stock.allocated_real(db, world.user_id, unsorted, card.id, "EN", card_set_id)
        == 4
    )


def test_a_stock_entry_used_by_a_deck_cannot_be_removed_through_the_queue(
    api, db, world
):
    card = world.card
    card_set_id = world.printing.card_set_id

    refused = sync_batch(
        api,
        op(
            "stock.delete",
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set_id,
        ),
    )["results"][0]
    assert refused["error"]["code"] == "conflict"

    # The deck lets go of the card: the same deletion, under a new key, passes.
    released = sync_batch(
        api,
        op(
            "deck_card.delete",
            deck={"deck_id": world.deck.id},
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set_id,
        ),
        op(
            "stock.delete",
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set_id,
        ),
    )
    assert [r["outcome"] for r in released["results"]] == ["applied", "applied"]
    assert api.get("/stock", params={"language_code": "EN"}).json() == []


def test_the_proxy_authorization_lives_on_the_deck_not_the_stock_entry(api, db, world):
    """Lot 4: `stock.upsert` no longer carries the proxy permission; it is `deck.update`
    that refuses it as long as a line of the deck plays one (the refusal itself is
    covered by
    `test_sync_service.py::test_disabling_proxy_on_a_deck_that_plays_one_is_refused`).
    """
    card = world.card
    card_set_id = world.printing.card_set_id
    # FR: 0 copies owned, and a deck that uses it as proxy.
    sync_batch(
        api,
        op(
            "deck.update",
            deck={"deck_id": world.deck.id},
            data={"proxy_allowed": True},
        ),
        op(
            "deck_card.upsert",
            deck={"deck_id": world.deck.id},
            data={
                "card_id": card.id,
                "language_code": "FR",
                "card_set_id": card_set_id,
                "quantity": 2,
                "proxy_quantity": 2,
            },
        ),
    )

    # The stock entry itself no longer holds anything from the proxy.
    accepted = sync_batch(
        api,
        op(
            "stock.upsert",
            data={
                "card_id": card.id,
                "language_code": "FR",
                "card_set_id": card_set_id,
                "quantity_owned": 0,
            },
        ),
    )["results"][0]
    assert accepted["outcome"] == "applied"

    refused = sync_batch(
        api,
        op(
            "deck.update",
            deck={"deck_id": world.deck.id},
            data={"proxy_allowed": False},
        ),
    )["results"][0]
    assert refused["error"]["code"] == "conflict"
    assert "proxy" in refused["error"]["message"]


def test_an_archived_deck_keeps_its_copies_and_a_deleted_one_gives_them_back(
    api, db, world
):
    card = world.card
    card_set_id = world.printing.card_set_id
    deck = {"deck_id": world.deck.id}
    lower = op(
        "stock.upsert",
        data={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": card_set_id,
            "quantity_owned": 1,
        },
    )

    # Archived: the 4 copies stay reserved, one does not go down to 1.
    sync_batch(api, op("deck.update", deck=deck, data={"archived": True}))
    kept = sync_batch(api, lower)["results"][0]
    assert kept["error"]["code"] == "conflict"
    assert "allocated" in kept["error"]["message"]

    # Deleted (softly): the frozen decklist no longer holds anything.
    sync_batch(api, op("deck.delete", deck=deck))
    lower_again = op(
        "stock.upsert",
        data={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": card_set_id,
            "quantity_owned": 1,
        },
    )
    given_back = sync_batch(api, lower_again)["results"][0]
    assert given_back["outcome"] == "applied"


def test_languages_are_counted_separately_through_the_queue(api, db, world):
    """4 EN allocated to the deck: 3 more FR form a separate stock."""
    card = world.card
    card_set_id = world.printing.card_set_id
    sync_batch(
        api,
        op(
            "stock.upsert",
            data={
                "card_id": card.id,
                "language_code": "FR",
                "card_set_id": card_set_id,
                "quantity_owned": 3,
            },
        ),
    )

    over_en = sync_batch(
        api,
        op(
            "deck_card.upsert",
            deck={"deck_id": world.deck.id},
            data={
                "card_id": card.id,
                "language_code": "EN",
                "card_set_id": card_set_id,
                "quantity": 5,
            },
        ),
    )["results"][0]
    fr_line = sync_batch(
        api,
        op(
            "deck_card.upsert",
            deck={"deck_id": world.deck.id},
            data={
                "card_id": card.id,
                "language_code": "FR",
                "card_set_id": card_set_id,
                "quantity": 3,
            },
        ),
    )["results"][0]

    assert over_en["error"]["code"] == "conflict"  # 5 EN for 4 owned
    assert fr_line["outcome"] == "applied"  # FR ones are a separate stock
