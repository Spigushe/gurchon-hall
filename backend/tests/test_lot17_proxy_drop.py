"""Lot 17, P12 : le serveur retire `proxy_allowed` quand une écriture de cartes
rend complet un deck en préparation.

Règle (`docs/reference/regles-vtes.md`, « Autorisation de proxy et statut »,
décidée par l'utilisateur le 2026-12-12) : après une écriture de ligne, si le deck
était « En préparation » avant, s'il est « Complet » après (légal le jour même et
sans aucun proxy) et s'il autorisait les proxies, l'autorisation tombe dans la
même transaction. Chaque cas se joue par `/sync` et par les routes de cartes.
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
    """12 vampires et 60 Livre possédés ; un Govern possédé, un Govern en plus."""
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
    """Un deck de 12 + 59 + 1 Govern (dont `govern_proxy` en proxy)."""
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
# Un deck en préparation devient complet : l'autorisation tombe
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
    """12 vampires, 60 Livre et un Govern en proxy : 61 cartes de bibliothèque,
    illégal. Retirer la ligne en proxy rend le deck légal et sans proxy."""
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
    """Un deck neuf qui n'a jamais joué de proxy perd l'autorisation le jour où
    il devient complet (remplace la précision du 2026-12-11)."""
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
# Les cas où l'autorisation reste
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

    # Le deck reste en préparation : il joue encore un proxy (un autre Govern).
    results = send(api, line(by_id(deck), cards.govern, 2, 1))

    assert outcomes(results) == ["applied"]
    assert proxy_allowed(db, deck.id) is True


def test_a_deck_already_complete_keeps_the_permission_the_user_ticked(
    api, db, cards
):
    """Recocher la case sur un deck complet la garde, et une écriture de cartes
    qui le laisse complet ne la retire pas : seul le passage de « En
    préparation » à « Complet » la retire."""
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
# /sync : granularité, files v2.2, rejeu
# --------------------------------------------------------------------------


def test_sync_the_drop_is_decided_at_the_end_of_the_batch(api, db, cards):
    """Une fois par deck, sur le résultat du lot : la prise qui ôte le dernier
    proxy ne retire pas l'autorisation sur-le-champ. Une ligne en proxy qui suit
    dans le lot est acceptée, le deck reste en préparation et garde sa case."""
    deck = deck_with(db, cards)
    extra = make_printing(db, make_card(db, "Autre", CardCategory.LIBRARY))
    db.commit()

    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 0),  # complet un instant
        line(by_id(deck), extra, 1, 1),  # un proxy de plus
    )

    assert outcomes(results) == ["applied", "applied"]
    assert proxy_allowed(db, deck.id) is True
    assert status(api, deck) == "draft"


def test_sync_a_batch_that_ends_complete_drops_at_its_end(api, db, cards):
    """Prise du dernier proxy dans un lot, suivie d'autres opérations : le retrait
    est écrit à la fin du lot."""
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
    """Un deck légal sans A (12 vampires, 60 Livre) qui joue un seul proxy (A, un
    Govern), et la ligne B qui le remplacerait (un autre proxy)."""
    deck = deck_with(db, cards, livre=60)
    other = make_printing(db, make_card(db, "Autre", CardCategory.LIBRARY))
    db.commit()
    return SimpleNamespace(deck=deck, a=cards.govern, b=other)


def test_sync_replacing_a_proxy_by_another_loses_nothing(api, db, swap):
    """Retirer A rend le deck complet un instant ; B arrive ensuite en proxy.
    Les deux sont acceptés, l'autorisation reste, le deck reste en préparation."""
    deck, a, b = swap.deck, swap.a, swap.b

    results = send(api, drop(by_id(deck), a), line(by_id(deck), b, 1, 1))

    assert outcomes(results) == ["applied", "applied"]
    assert proxy_allowed(db, deck.id) is True
    assert status(api, deck) == "draft"


def test_sync_a_v22_replacement_keeps_its_lines_and_refuses_the_final_drop(
    api, db, swap
):
    """File v2.2 : tête `proxy_allowed: true`, retrait, ligne en proxy, puis le
    `deck.update` `proxy_allowed: false` de fin. Il reste un proxy : le dernier
    est refusé (`conflict`), comme avant, et aucune ligne n'est perdue."""
    deck, a, b = swap.deck, swap.a, swap.b

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        drop(by_id(deck), a),
        line(by_id(deck), b, 1, 1),
        patch(by_id(deck), proxy_allowed=False),
    )

    assert outcomes(results) == ["applied"] * 3 + ["rejected:conflict"]
    assert "jouent un proxy" in results[3]["error"]["message"]
    assert proxy_allowed(db, deck.id) is True
    assert composition(db, deck.id)[(b.card_id, b.card_set_id, "EN")] == (1, 1)


def test_sync_a_split_replacement_is_accepted_after_the_permission_is_given_again(
    api, db, swap
):
    """Lot coupé en deux : le premier retire A (deck complet, l'autorisation
    tombe) ; le second redonne l'autorisation avant la ligne en proxy."""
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
    """La file écrite par la v2.2 range une `deck.update` `proxy_allowed: false`
    en dernière opération : le serveur a déjà retiré l'autorisation à la prise,
    l'opération passe sans effet."""
    deck = deck_with(db, cards)

    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 0),
        patch(by_id(deck), proxy_allowed=False),
    )

    assert outcomes(results) == ["applied", "applied"]
    assert proxy_allowed(db, deck.id) is False


def test_sync_a_vdb_update_in_two_steps_ends_without_permission(api, db, cards):
    """Mise à jour depuis VDB : les lignes d'abord en proxy, puis la prise. Le
    deck est en préparation après l'étape 3, complet à la prise."""
    deck = make_deck(db, "VDB", proxy_allowed=False)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.livre, 59, 0)
    db.commit()

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),  # 1
        line(by_id(deck), cards.govern, 1, 1),  # 3 : proxy d'abord
        line(by_id(deck), cards.govern, 1, 0),  # 5 : la prise
    )

    assert outcomes(results) == ["applied"] * 3
    assert proxy_allowed(db, deck.id) is False
    assert status(api, deck) == "active"


def test_sync_a_refused_take_leaves_the_proxy_and_the_permission(api, db, cards):
    deck = make_deck(db, "VDB", proxy_allowed=False)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.livre, 59, 0)
    rival = make_deck(db, "Rival")
    put(db, rival, cards.govern, 1, 0)  # le Govern possédé est déjà pris
    db.commit()

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), cards.govern, 1, 1),
        line(by_id(deck), cards.govern, 1, 0),  # refusée : plus d'exemplaire libre
    )

    assert outcomes(results) == ["applied", "applied", "rejected:conflict"]
    assert proxy_allowed(db, deck.id) is True
    assert status(api, deck) == "draft"


def test_sync_an_import_of_a_complete_list_ends_without_permission(api, db, cards):
    """`deck.create` avec `proxy_allowed: true` : un deck sans ligne est en
    préparation ; les lignes proxy puis les prises le rendent complet."""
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
