"""Lot 17, étape A1 : un deck monté qui reste monté après une mise à jour VDB.

P9 du plan (`docs/lots/17-manques-assemblage/plan.md`), tranché le 2026-12-10 :
« Mettre à jour depuis VDB » repasse toujours un deck monté en préparation en
tête de transaction, comme avant ; quand l'import est complet (aucune carte n'a
plus de proxies après qu'avant, impressions et langues confondues), le client
ajoute en toute dernière opération un `deck.update` vers `active`. Le serveur
tranche la légalité (`_ensure_can_activate`) : liste légale, le deck est de
nouveau monté ; liste illégale, ce passage est refusé en `conflict`, le refus
reste visible dans l'écran Synchronisation et le deck reste en préparation.
Le serveur ne change pas.

Ordre d'une mise à jour depuis VDB, étapes du lot Import VDB plus la septième :

1. `deck.update` : `status: "draft"` si le deck était monté, `proxy_allowed:
   true` si la transaction écrit un proxy ;
2. à 5. retraits, lignes en proxy, transferts, prises (inchangés) ;
6. `deck.update` qui retire `proxy_allowed`, s'il ne reste aucun proxy ;
7. `deck.update` vers `active`, si le deck était monté et l'import complet.

Les étapes 6 et 7 restent deux opérations distinctes : l'une ne dépend pas de
l'autre (leur ordre ne change aucun résultat, test dédié), alors qu'un seul
`deck.update` portant les deux serait refusé en bloc dès que l'une l'est.
"""

from types import SimpleNamespace

import pytest

from app.models import CardCategory, DeckStatus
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


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    unsorted_inventory_id(db)
    db.commit()  # sinon SQLite rend « database is locked » à l'écriture de l'API
    return api


@pytest.fixture
def govern(db):
    """Govern the Unaligned sous deux impressions, comme dans
    `test_lot_import_vdb_sync.py` : `old` (ancienne extension) et `new` (la
    dernière, celle des proxies d'un import)."""
    add_languages(db, "EN", "FR")
    card = make_card(db, "Govern the Unaligned", CardCategory.LIBRARY)
    printings = SimpleNamespace(
        old=make_printing(db, card), new=make_printing(db, card)
    )
    db.commit()
    return printings


@pytest.fixture
def mounted(db, govern):
    """Un deck monté et légal, sans proxy : 12 vampires et 60 cartes de
    bibliothèque, tous possédés dans « Non rangé »."""
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    own(db, vampire, 12)
    own(db, livre, 60)
    deck = make_deck(db, "Monté", status=DeckStatus.ACTIVE)
    put(db, deck, vampire, 12, 0)
    put(db, deck, livre, 60, 0)
    db.commit()
    return deck, vampire, livre


def state(api, deck_id: int) -> tuple[str, bool, int, int]:
    """(statut, légal, crypte, bibliothèque), lus par l'API."""
    legality = api.get(f"/decks/{deck_id}/legalite").json()
    return (
        api.get(f"/decks/{deck_id}").json()["status"],
        legality["is_legal"],
        legality["crypt_count"],
        legality["library_count"],
    )


def complete_update(
    deck, livre, govern, classeur: int, unsorted: int, *, livre_after: int = 58
) -> list[dict]:
    """VDB baisse les Livre et ajoute deux Govern ; le formulaire prend un Govern
    EN dans « Non rangé » et un Govern FR d'une ancienne extension dans un
    classeur : l'import est complet, d'où l'étape 7."""
    return [
        patch(by_id(deck), status="draft", proxy_allowed=True),  # 1
        line(by_id(deck), livre, livre_after, 0),  # baisse (`lowerLine`)
        line(by_id(deck), govern.new, 1, 1),  # 3 : proxy d'abord
        line(by_id(deck), govern.old, 1, 1, "FR"),  # 3
        transfer(govern.old, classeur, unsorted, 1, "FR"),  # 4
        line(by_id(deck), govern.new, 1, 0),  # 5 : les prises
        line(by_id(deck), govern.old, 1, 0, "FR"),  # 5
        patch(by_id(deck), proxy_allowed=False),  # 6 : plus aucun proxy
        patch(by_id(deck), status="active"),  # 7 : de nouveau monté
    ]


@pytest.fixture
def served(api, db, govern):
    """Un Govern EN libre dans « Non rangé », un Govern FR dans un classeur."""
    classeur = binder(api)
    own(db, govern.new, 1)
    own(db, govern.old, 1, "FR", inventory_id=classeur)
    db.commit()
    return classeur, unsorted_inventory_id(db)


def test_a_complete_and_legal_update_mounts_the_deck_again(
    api, db, govern, mounted, served
):
    deck, _, livre = mounted
    batch = complete_update(deck, livre, govern, *served)

    results = send(api, *batch)

    assert outcomes(results) == ["applied"] * len(batch)
    assert state(api, deck.id) == ("active", True, 12, 60)
    expected = composition(db, deck.id)
    assert expected[key(govern.new)] == (1, 0)
    assert expected[key(govern.old, "FR")] == (1, 0)
    assert proxy_allowed(db, deck.id) is False

    # Le même lot renvoyé (réponse perdue) : rien n'est refait, le deck reste monté.
    again = send(api, *batch)

    assert [result["outcome"] for result in again] == ["replayed"] * len(batch)
    assert state(api, deck.id) == ("active", True, 12, 60)
    assert composition(db, deck.id) == expected


def test_a_complete_but_illegal_update_leaves_the_deck_in_preparation(
    api, db, govern, mounted, served
):
    """VDB retire quatre Livre et ajoute deux Govern : 58 cartes de
    bibliothèque. Tout le lot passe, sauf l'étape 7, refusée avec les motifs ;
    le deck reste en préparation."""
    deck, _, livre = mounted
    batch = complete_update(deck, livre, govern, *served, livre_after=56)

    results = send(api, *batch)

    assert outcomes(results) == ["applied"] * 8 + ["rejected:conflict"]
    message = results[8]["error"]["message"]
    assert message.startswith("Un deck illégal ne devrait pas être monté")
    assert "Library trop petite : 58" in message
    assert state(api, deck.id) == ("draft", False, 12, 58)
    assert composition(db, deck.id)[key(govern.new)] == (1, 0)
    assert proxy_allowed(db, deck.id) is False


def test_an_update_that_only_removes_cards_is_judged_by_the_server(api, db, mounted):
    """Rien n'entre (aucun proxy écrit) : l'import est complet, le patch de
    tête ne porte que le statut. La bibliothèque tombe à 58 : l'étape 7 est
    refusée."""
    deck, _, livre = mounted

    results = send(
        api,
        patch(by_id(deck), status="draft"),
        line(by_id(deck), livre, 58, 0),
        patch(by_id(deck), status="active"),
    )

    assert outcomes(results) == ["applied", "applied", "rejected:conflict"]
    assert state(api, deck.id) == ("draft", False, 12, 58)


def test_a_refused_take_still_mounts_the_deck_with_a_proxy(
    api, db, govern, mounted, served
):
    """Un autre appareil a pris le Govern EN avant le rejeu : sa prise est
    refusée, la ligne reste en proxy et le retrait de l'autorisation l'est
    aussi. La liste, carte par quantité, ne change pas : elle reste légale et
    l'étape 7 passe. Le deck est monté avec un proxy."""
    deck, _, livre = mounted
    rival = make_deck(db, "Rival")
    db.commit()
    assert outcomes(send(api, line(by_id(rival), govern.new, 1, 0))) == ["applied"]

    results = send(api, *complete_update(deck, livre, govern, *served))

    assert outcomes(results) == [
        "applied",
        "applied",
        "applied",
        "applied",
        "applied",
        "rejected:conflict",
        "applied",
        "rejected:conflict",
        "applied",
    ]
    assert "jouent un proxy" in results[7]["error"]["message"]
    assert state(api, deck.id) == ("active", True, 12, 60)
    assert composition(db, deck.id)[key(govern.new)] == (1, 1)
    assert proxy_allowed(db, deck.id) is True


def test_an_incomplete_update_leaves_the_deck_in_preparation(
    api, db, govern, mounted
):
    """Rien de libre pour les deux Govern qui entrent : ils restent en proxy,
    l'import n'est pas complet et le client n'envoie pas l'étape 7."""
    deck, _, livre = mounted

    results = send(
        api,
        patch(by_id(deck), status="draft", proxy_allowed=True),
        line(by_id(deck), livre, 58, 0),
        line(by_id(deck), govern.new, 2, 2),
    )

    assert outcomes(results) == ["applied"] * 3
    assert state(api, deck.id) == ("draft", True, 12, 60)
    assert composition(db, deck.id)[key(govern.new)] == (2, 2)


def test_a_deck_with_earlier_proxies_is_mounted_again_when_the_update_adds_none(
    api, db, govern
):
    """Le deck jouait deux Govern en proxy. VDB ajoute deux Livre, servis par la
    collection : aucune carte n'a plus de proxies qu'avant, l'étape 7 part et
    passe. L'autorisation de proxy reste (pas d'étape 6)."""
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    own(db, vampire, 12)
    own(db, livre, 60)
    deck = make_deck(db, "Monté", proxy_allowed=True, status=DeckStatus.ACTIVE)
    put(db, deck, vampire, 12, 0)
    put(db, deck, livre, 58, 0)
    put(db, deck, govern.new, 2, 2)
    db.commit()

    results = send(
        api,
        patch(by_id(deck), status="draft", proxy_allowed=True),
        line(by_id(deck), livre, 60, 2),  # 3 : la part qui entre, en proxy
        line(by_id(deck), livre, 60, 0),  # 5 : la prise
        patch(by_id(deck), status="active"),  # 7
    )

    assert outcomes(results) == ["applied"] * 4
    assert state(api, deck.id) == ("active", True, 12, 62)
    assert composition(db, deck.id)[key(govern.new)] == (2, 2)
    assert composition(db, deck.id)[key(livre)] == (60, 0)


@pytest.mark.parametrize("take_refused", [False, True])
@pytest.mark.parametrize("last", ["activation", "permission", "merged"])
def test_the_last_two_steps_are_independent_but_not_mergeable(
    api, db, govern, mounted, served, take_refused, last
):
    """Étapes 6 et 7 dans un ordre ou dans l'autre : même résultat, car le
    retrait de l'autorisation ne regarde que les proxies et le passage en
    `active` que la légalité. Fusionnées en un seul `deck.update`, une prise
    refusée fait aussi refuser le passage en `active` : le deck resterait en
    préparation alors que sa liste est légale. L'ordre retenu est 6 puis 7,
    le passage en `active` en toute dernière opération."""
    deck, _, livre = mounted
    if take_refused:
        rival = make_deck(db, "Rival")
        db.commit()
        send(api, line(by_id(rival), govern.new, 1, 0))
    *body, permission, activation = complete_update(deck, livre, govern, *served)
    tail = {
        "activation": [permission, activation],
        "permission": [activation, permission],
        "merged": [patch(by_id(deck), proxy_allowed=False, status="active")],
    }[last]

    send(api, *body, *tail)

    if last == "merged" and take_refused:
        assert state(api, deck.id)[0] == "draft"
    else:
        assert state(api, deck.id) == ("active", True, 12, 60)
    assert proxy_allowed(db, deck.id) is take_refused
