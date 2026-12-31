"""Import VDB lot (v2.1), step A1: the proxy first, the take afterwards.

The lot plan (`docs/lots/14c-import-vdb/plan.md`, the section on the central idea)
orders the writes of the import, of the update from VDB and of "Prendre au stock" in
six steps, in a single transaction of the queue:

1. `deck.create` (import) or `deck.update` which returns `proxy_allowed`;
2. the `deck_card.delete`s (update);
3. each line written with everything that comes in as proxy, lowering of the original
   line included;
4. the `stock.transfer`s from another storage to "Non rangé";
5. the takes: a second `deck_card.upsert` on the key of step 3, with `proxy_quantity`
   lowered;
6. the `deck.update` that removes `proxy_allowed` if no proxy remains.

This file proves, without changing anything on the server, that this order never
makes the deck lose a card: a take refused on replay (copies taken in the meantime)
leaves the line as proxy, with the right total. It also fixes the edge cases the
client must respect (`docs/reference/sync.md`, the Import VDB lot section): a line
that already holds real copies is not written "all proxy" at step 3, the original
line drops by its proxies, and a line replaced entirely is removed instead of going
down to zero.
"""

from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import CardCategory, CardCopy, Deck, DeckCard
from app.services import stock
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

RECORDED_AT = "2026-12-09T20:00:00+01:00"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    unsorted_inventory_id(db)
    db.commit()  # otherwise SQLite returns "database is locked" on the API's write
    return api


@pytest.fixture
def govern(db):
    """A library card under two printings: `old` (an old set) and `new` (the latest,
    that of an import's proxies).
    """
    add_languages(db, "EN", "FR")
    card = make_card(db, "Govern the Unaligned", CardCategory.LIBRARY)
    printings = SimpleNamespace(
        old=make_printing(db, card), new=make_printing(db, card)
    )
    db.commit()
    return printings


# --------------------------------------------------------------------------
# Operations and readings
# --------------------------------------------------------------------------


def op(type_: str, **fields) -> dict:
    return {
        "type": type_,
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
    } | fields


def send(api, *operations: dict) -> list[dict]:
    response = api.post("/sync", json={"operations": list(operations)})
    assert response.status_code == 200, response.text
    return response.json()["results"]


def by_id(deck: Deck) -> dict:
    return {"deck_id": deck.id}


def line(deck: dict, printing, quantity: int, proxy: int, language="EN") -> dict:
    return op(
        "deck_card.upsert",
        deck=deck,
        data={
            "card_id": printing.card_id,
            "language_code": language,
            "card_set_id": printing.card_set_id,
            "quantity": quantity,
            "proxy_quantity": proxy,
        },
    )


def drop(deck: dict, printing, language="EN") -> dict:
    return op(
        "deck_card.delete",
        deck=deck,
        card_id=printing.card_id,
        language_code=language,
        card_set_id=printing.card_set_id,
    )


def patch(deck: dict, **data) -> dict:
    return op("deck.update", deck=deck, data=data)


def transfer(printing, source: int, destination: int, quantity: int, language="EN"):
    return op(
        "stock.transfer",
        data={
            "source": {"inventory_id": source},
            "destination": {"inventory_id": destination},
            "card_id": printing.card_id,
            "language_code": language,
            "card_set_id": printing.card_set_id,
            "quantity": quantity,
        },
    )


def outcomes(results: list[dict]) -> list[str]:
    return [
        result["outcome"]
        if result["error"] is None
        else f"{result['outcome']}:{result['error']['code']}"
        for result in results
    ]


def put(db, deck: Deck, printing, quantity: int, proxy: int, language="EN") -> None:
    """A line set in the database, as an earlier write would have left it."""
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=printing.card_id,
            language_code=language,
            card_set_id=printing.card_set_id,
            quantity=quantity,
            proxy_quantity=proxy,
        )
    )
    db.flush()


def own(db, printing, quantity: int, language="EN", inventory_id=None) -> None:
    make_copy(
        db,
        printing.card,
        language,
        quantity_owned=quantity,
        card_set_id=printing.card_set_id,
        inventory_id=inventory_id,
    )


def binder(api) -> int:
    [made] = send(
        api,
        op(
            "inventory.create",
            client_ref=str(uuid4()),
            data={"name": "Classeur Toreador", "kind": "binder"},
        ),
    )
    return made["resource"]["inventory_id"]


def composition(db, deck_id: int) -> dict[tuple[int, int, str], tuple[int, int]]:
    """(card, set, language) -> (quantity, proxies), reread from the database."""
    db.expire_all()
    return {
        (row.card_id, row.card_set_id, row.language_code): (
            row.quantity,
            row.proxy_quantity,
        )
        for row in db.scalars(select(DeckCard).where(DeckCard.deck_id == deck_id))
    }


def key(printing, language="EN") -> tuple[int, int, str]:
    return (printing.card_id, printing.card_set_id, language)


def cards_in(db, deck_id: int) -> int:
    return sum(quantity for quantity, _ in composition(db, deck_id).values())


def free(db, printing, language="EN", inventory_id=None) -> int:
    """Free copies of a printing in a storage ("Non rangé" by default): owned minus
    played for real by the decks that draw from it.
    """
    db.expire_all()
    user_id = default_user_id(db)
    if inventory_id is None:
        inventory_id = unsorted_inventory_id(db, user_id)
    entry = db.get(
        CardCopy,
        (user_id, inventory_id, printing.card_id, language, printing.card_set_id),
    )
    owned = 0 if entry is None else entry.quantity_owned
    allocated = stock.allocated_real(
        db, user_id, inventory_id, printing.card_id, language, printing.card_set_id
    )
    return owned - allocated


def proxy_allowed(db, deck_id: int) -> bool:
    db.expire_all()
    return db.get(Deck, deck_id).proxy_allowed


# --------------------------------------------------------------------------
# The core: proxy then take on the same key
# --------------------------------------------------------------------------


def test_a_proxy_line_then_a_take_on_the_same_key_both_apply(api, db, govern):
    own(db, govern.new, 2)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    db.commit()

    results = send(
        api,
        line(by_id(deck), govern.new, 3, 3),  # step 3: all proxy
        line(by_id(deck), govern.new, 3, 1),  # step 5: two taken
    )

    assert outcomes(results) == ["applied", "applied"]
    assert composition(db, deck.id) == {key(govern.new): (3, 1)}
    assert free(db, govern.new) == 0


@pytest.mark.parametrize("taken_in", ["earlier_batch", "same_batch"])
def test_a_refused_take_leaves_the_line_all_proxy(api, db, govern, taken_in):
    """Another deck took the copies before the replay: the take is refused, the line
    keeps its three cards, all proxy.
    """
    own(db, govern.new, 2)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    rival = make_deck(db, "Rival")
    db.commit()
    rival_takes = line(by_id(rival), govern.new, 2, 0)

    if taken_in == "earlier_batch":
        assert outcomes(send(api, rival_takes)) == ["applied"]
        results = send(
            api,
            line(by_id(deck), govern.new, 3, 3),
            line(by_id(deck), govern.new, 3, 1),
        )
    else:
        results = send(
            api,
            rival_takes,
            line(by_id(deck), govern.new, 3, 3),
            line(by_id(deck), govern.new, 3, 1),
        )[1:]

    assert outcomes(results) == ["applied", "rejected:conflict"]
    assert "Not enough copies" in results[1]["error"]["message"]
    assert composition(db, deck.id) == {key(govern.new): (3, 3)}
    assert composition(db, rival.id) == {key(govern.new): (2, 0)}


# --------------------------------------------------------------------------
# Another storage, another printing
# --------------------------------------------------------------------------


def test_a_transfer_then_a_take_on_another_printing_lowers_the_origin_line(
    api, db, govern
):
    """"Prendre au stock" on an imported line (EN, latest set, all proxy) with two FR
    copies of an old set filed in a binder.
    """
    classeur = binder(api)
    own(db, govern.old, 2, "FR", inventory_id=classeur)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    put(db, deck, govern.new, 3, 3)
    db.commit()
    unsorted = unsorted_inventory_id(db)

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),  # 3: the new line
        line(by_id(deck), govern.new, 1, 1),  # 3: the original line drops
        transfer(govern.old, classeur, unsorted, 2, "FR"),  # 4
        line(by_id(deck), govern.old, 2, 0, "FR"),  # 5: the take
    )

    assert outcomes(results) == ["applied"] * 4
    assert composition(db, deck.id) == {
        key(govern.new): (1, 1),
        key(govern.old, "FR"): (2, 0),
    }
    assert free(db, govern.old, "FR") == 0
    # The binder emptied: its entry disappeared, nothing is free there.
    assert free(db, govern.old, "FR", inventory_id=classeur) == 0


def test_a_refused_transfer_then_a_refused_take_leave_the_deck_whole(
    api, db, govern
):
    """The binder's copies disappeared before the replay (deleted on another device):
    the transfer and the take are refused, the deck keeps its three cards, split as
    after step 3.
    """
    classeur = binder(api)
    own(db, govern.old, 2, "FR", inventory_id=classeur)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    put(db, deck, govern.new, 3, 3)
    db.commit()
    unsorted = unsorted_inventory_id(db)
    gone = op(
        "stock.delete",
        card_id=govern.old.card_id,
        language_code="FR",
        card_set_id=govern.old.card_set_id,
        inventory={"inventory_id": classeur},
    )
    assert outcomes(send(api, gone)) == ["applied"]

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),
        line(by_id(deck), govern.new, 1, 1),
        transfer(govern.old, classeur, unsorted, 2, "FR"),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == [
        "applied",
        "applied",
        "rejected:not_found",
        "rejected:conflict",
    ]
    assert composition(db, deck.id) == {
        key(govern.new): (1, 1),
        key(govern.old, "FR"): (2, 2),
    }
    assert cards_in(db, deck.id) == 3


def test_a_transfer_applied_before_a_refused_take_only_moves_the_cards(
    api, db, govern
):
    """The transfer passes, the take does not (the copies that arrived in "Non rangé"
    are taken higher up in the batch by another deck): the cards only changed
    storage, the line stays proxy.
    """
    classeur = binder(api)
    own(db, govern.old, 2, "FR", inventory_id=classeur)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    rival = make_deck(db, "Rival")
    put(db, deck, govern.new, 2, 2)
    db.commit()
    unsorted = unsorted_inventory_id(db)

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),
        drop(by_id(deck), govern.new),  # replaced entirely: removed
        transfer(govern.old, classeur, unsorted, 2, "FR"),
        line(by_id(rival), govern.old, 2, 0, "FR"),  # another deck takes them
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == ["applied"] * 4 + ["rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.old, "FR"): (2, 2)}
    assert free(db, govern.old, "FR", inventory_id=classeur) == 0


# --------------------------------------------------------------------------
# Legality: never checked on the way, only at activation
# --------------------------------------------------------------------------


def test_a_deck_may_count_more_cards_than_its_final_list_for_a_while(
    api, db, govern
):
    """A legal deck with 90 library cards goes through 92 for a while (the new line of
    step 3 before the original line drops): the server accepts it. The batch is cut
    in two, like a queue of more than 200 operations, to read the intermediate state.
    The status is computed (Lot 17, P11): "En préparation" at 92 cards, and still
    afterwards, the proxy line remaining.
    """
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    own(db, vampire, 12)
    own(db, livre, 87)
    own(db, govern.old, 2, "FR")
    deck = make_deck(db, "Actif", proxy_allowed=True)
    put(db, deck, vampire, 12, 0)
    put(db, deck, livre, 87, 0)
    put(db, deck, govern.new, 3, 3)
    db.commit()
    assert api.get(f"/decks/{deck.id}/legalite").json()["is_legal"] is True

    first = send(api, line(by_id(deck), govern.old, 2, 2, "FR"))

    assert outcomes(first) == ["applied"]
    legality = api.get(f"/decks/{deck.id}/legalite").json()
    assert (legality["library_count"], legality["is_legal"]) == (92, False)
    assert api.get(f"/decks/{deck.id}").json()["status"] == "draft"

    rest = send(
        api,
        line(by_id(deck), govern.new, 1, 1),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(rest) == ["applied", "applied"]
    legality = api.get(f"/decks/{deck.id}/legalite").json()
    assert (legality["library_count"], legality["is_legal"]) == (90, True)
    # Legal, but the "Govern" line still plays proxies.
    assert api.get(f"/decks/{deck.id}").json()["status"] == "draft"


# --------------------------------------------------------------------------
# The proxy permission, removed last
# --------------------------------------------------------------------------


@pytest.mark.parametrize("take_refused", [False, True])
def test_removing_the_proxy_permission_last_follows_the_takes(
    api, db, govern, take_refused
):
    """An import entirely served by the collection removes the permission in its last
    operation (P4); if a take was refused, a proxy remains and the removal is refused
    in turn, the deck keeping the permission.
    """
    own(db, govern.new, 2)
    rival = make_deck(db, "Rival")
    db.commit()
    if take_refused:
        assert outcomes(send(api, line(by_id(rival), govern.new, 1, 0))) == [
            "applied"
        ]
    deck = {"client_ref": "import-p4"}

    results = send(
        api,
        op(
            "deck.create",
            client_ref="import-p4",
            data={"name": "Importé", "proxy_allowed": True},
        ),
        line(deck, govern.new, 2, 2),
        line(deck, govern.new, 2, 0),
        patch(deck, proxy_allowed=False),
    )

    deck_id = results[0]["resource"]["deck_id"]
    if take_refused:
        assert outcomes(results) == [
            "applied",
            "applied",
            "rejected:conflict",
            "rejected:conflict",
        ]
        assert "play a proxy" in results[3]["error"]["message"]
        assert composition(db, deck_id) == {key(govern.new): (2, 2)}
        assert proxy_allowed(db, deck_id) is True
    else:
        assert outcomes(results) == ["applied"] * 4
        assert composition(db, deck_id) == {key(govern.new): (2, 0)}
        assert proxy_allowed(db, deck_id) is False


# --------------------------------------------------------------------------
# A complete import
# --------------------------------------------------------------------------


def test_a_whole_import_fits_in_one_batch_and_replays_without_doubling(
    api, db, govern
):
    """Three cards: Govern ×3 (one EN latest set free in "Non rangé", one FR old set in
    a binder, the last one as proxy), Vampire ×2 (two free in "Non rangé"), library
    ×2 (nothing free).
    """
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    db.commit()  # before the API write, as in the `api` fixture
    classeur = binder(api)
    own(db, govern.new, 1)
    own(db, govern.old, 1, "FR", inventory_id=classeur)
    own(db, vampire, 2)
    db.commit()
    unsorted = unsorted_inventory_id(db)
    deck = {"client_ref": "import-1"}
    batch = [
        op(
            "deck.create",
            client_ref="import-1",
            data={"name": "Importé de VDB", "proxy_allowed": True},
        ),
        # 3: remaining proxies (chosen language, latest set) plus what will be taken
        # under the same key, then the other printing, all proxy.
        line(deck, govern.new, 2, 2),
        line(deck, govern.old, 1, 1, "FR"),
        line(deck, vampire, 2, 2),
        line(deck, livre, 2, 2),
        # 4
        transfer(govern.old, classeur, unsorted, 1, "FR"),
        # 5
        line(deck, govern.new, 2, 1),
        line(deck, govern.old, 1, 0, "FR"),
        line(deck, vampire, 2, 0),
        # 6: nothing, proxies remain.
    ]

    results = send(api, *batch)

    assert outcomes(results) == ["applied"] * len(batch)
    deck_id = results[0]["resource"]["deck_id"]
    expected = {
        key(govern.new): (2, 1),
        key(govern.old, "FR"): (1, 0),
        key(vampire): (2, 0),
        key(livre): (2, 2),
    }
    assert composition(db, deck_id) == expected
    deck_row = db.get(Deck, deck_id)
    assert deck_row.proxy_allowed is True
    assert api.get(f"/decks/{deck_id}").json()["status"] == "draft"
    assert free(db, govern.old, "FR") == 0

    # The same batch sent again (lost response): everything is returned as is, the
    # transfer does not count twice.
    again = send(api, *batch)

    assert [result["outcome"] for result in again] == ["replayed"] * len(batch)
    assert composition(db, deck_id) == expected
    db.expire_all()
    entry = db.get(
        CardCopy,
        (
            default_user_id(db),
            unsorted,
            govern.old.card_id,
            "FR",
            govern.old.card_set_id,
        ),
    )
    assert entry.quantity_owned == 1


# --------------------------------------------------------------------------
# Edge cases the client must respect
# --------------------------------------------------------------------------


def test_a_raised_line_puts_only_what_enters_in_proxy(api, db, govern):
    """Update from VDB: a line playing two real copies goes to four. Written at step 3
    with two more proxies (and not all proxy), it keeps its two real ones when the
    take is refused.
    """
    own(db, govern.new, 3)
    deck = make_deck(db, "Mis à jour", proxy_allowed=True)
    rival = make_deck(db, "Rival")
    put(db, deck, govern.new, 2, 0)
    put(db, rival, govern.new, 1, 0)  # the third copy is already taken
    db.commit()

    results = send(
        api,
        line(by_id(deck), govern.new, 4, 2),
        line(by_id(deck), govern.new, 4, 0),
    )

    assert outcomes(results) == ["applied", "rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.new): (4, 2)}
    assert free(db, govern.new) == 0


def test_writing_a_line_that_holds_real_copies_all_in_proxy_frees_them(
    api, db, govern
):
    """The trap step 3 must avoid: the same increase written all proxy gives the line's
    two real copies back to the collection. If the take is then refused, the deck
    keeps its four cards but plays as proxy two cards it held for real.
    """
    own(db, govern.new, 3)
    deck = make_deck(db, "Mis à jour", proxy_allowed=True)
    rival = make_deck(db, "Rival")
    put(db, deck, govern.new, 2, 0)
    put(db, rival, govern.new, 1, 0)
    db.commit()

    # Between step 3 and the take, another batch takes the two freed ones.
    first = send(api, line(by_id(deck), govern.new, 4, 4))
    taken = send(api, line(by_id(rival), govern.new, 3, 0))
    last = send(api, line(by_id(deck), govern.new, 4, 0))

    assert outcomes(first + taken + last) == [
        "applied",
        "applied",
        "rejected:conflict",
    ]
    assert composition(db, deck.id) == {key(govern.new): (4, 4)}


@pytest.mark.parametrize(
    ("origin_after", "real_kept"),
    [
        ((1, 0), True),  # the drop removes two proxies: the right move
        ((1, 1), False),  # like `lowerLine`, real ones first: to avoid
    ],
)
def test_the_origin_line_is_lowered_by_its_proxies(
    api, db, govern, origin_after, real_kept
):
    """"Prendre au stock" under another printing for a mixed line (one real, two
    proxies): the original line must lose two proxies. Lowering it like the
    deckbuilder's `−` would give back its real copy, and the deck would end with one
    proxy too many.
    """
    own(db, govern.new, 1)
    own(db, govern.old, 2, "FR")
    deck = make_deck(db, "Mixte", proxy_allowed=True)
    put(db, deck, govern.new, 3, 2)
    db.commit()

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),
        line(by_id(deck), govern.new, *origin_after),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == ["applied"] * 3
    assert cards_in(db, deck.id) == 3
    assert free(db, govern.new) == (0 if real_kept else 1)
    proxies = sum(proxy for _, proxy in composition(db, deck.id).values())
    assert proxies == (0 if real_kept else 1)


def test_a_line_replaced_in_full_is_removed_never_written_at_zero(api, db, govern):
    """An original line entirely replaced by another printing is removed
    (`deck_card.delete`): `quantity` is at least 1 in the schema, and a line at zero
    makes the whole batch refused as 422, before any write.
    """
    own(db, govern.old, 2, "FR")
    deck = make_deck(db, "Remplacé", proxy_allowed=True)
    put(db, deck, govern.new, 2, 2)
    db.commit()

    zero = api.post(
        "/sync",
        json={
            "operations": [
                line(by_id(deck), govern.old, 2, 2, "FR"),
                line(by_id(deck), govern.new, 0, 0),
            ]
        },
    )
    assert zero.status_code == 422
    assert composition(db, deck.id) == {key(govern.new): (2, 2)}

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),
        drop(by_id(deck), govern.new),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == ["applied"] * 3
    assert composition(db, deck.id) == {key(govern.old, "FR"): (2, 0)}


@pytest.mark.parametrize("with_step_one", [False, True])
def test_step_one_is_sent_even_when_the_mirror_says_proxies_are_allowed(
    api, db, govern, with_step_one
):
    """The device mirror is behind: another device converted the line into real copies
    and removed the proxy permission. "Prendre au stock" replaces the line with
    another printing whose copies were taken in the meantime. Without step 1, the new
    line of step 3 is refused (proxy not allowed) after the original was removed, and
    the deck loses its two cards; with it, it passes and the deck keeps them as
    proxy.
    """
    own(db, govern.new, 2)
    own(db, govern.old, 2, "FR")
    deck = make_deck(db, "Converti ailleurs", proxy_allowed=False)
    rival = make_deck(db, "Rival")
    put(db, deck, govern.new, 2, 0)
    put(db, rival, govern.old, 2, 0, "FR")
    db.commit()
    transaction = [
        drop(by_id(deck), govern.new),
        line(by_id(deck), govern.old, 2, 2, "FR"),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    ]
    if with_step_one:
        transaction.insert(0, patch(by_id(deck), proxy_allowed=True))

    results = send(api, *transaction)

    if with_step_one:
        assert outcomes(results) == [
            "applied",
            "applied",
            "applied",
            "rejected:conflict",
        ]
        assert composition(db, deck.id) == {key(govern.old, "FR"): (2, 2)}
    else:
        assert outcomes(results) == [
            "applied",
            "rejected:conflict",
            "rejected:conflict",
        ]
        assert "does not allow proxies" in results[1]["error"]["message"]
        assert composition(db, deck.id) == {}


def test_an_archived_deck_refuses_the_whole_transaction_and_keeps_its_list(
    api, db, govern
):
    """The deck was archived on another device before the replay: each write to the deck
    is refused, its list does not move. The transfer, which does not target the deck,
    passes: the cards only change storage.
    """
    classeur = binder(api)
    own(db, govern.old, 2, "FR", inventory_id=classeur)
    deck = make_deck(
        db, "Archivé", proxy_allowed=True, archived_at=datetime.now(UTC)
    )
    put(db, deck, govern.new, 3, 3)
    db.commit()
    unsorted = unsorted_inventory_id(db)

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), govern.old, 2, 2, "FR"),
        line(by_id(deck), govern.new, 1, 1),
        transfer(govern.old, classeur, unsorted, 2, "FR"),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == [
        "rejected:conflict",
        "rejected:conflict",
        "rejected:conflict",
        "applied",
        "rejected:conflict",
    ]
    assert composition(db, deck.id) == {key(govern.new): (3, 3)}
    assert free(db, govern.old, "FR") == 2
