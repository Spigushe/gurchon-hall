"""Lot 17, P11 : le statut d'un deck se calcule, il ne se saisit plus.

Règle (`docs/reference/regles-vtes.md`, « Statut d'un deck »), décidée par
l'utilisateur le 2026-12-10 : un deck légal au jour du serveur et qui ne joue
aucun proxy est complet (`active`), tout autre deck est en préparation
(`draft`). Le serveur la calcule à chaque lecture ; la colonne `deck.status`
reste en base sans être lue ni écrite.

Ce module la vérifie par la file (`POST /sync`), là où le Lot 17 avait d'abord
posé un mécanisme propre à « Mettre à jour depuis VDB » (P9 : `status: "draft"`
en tête de transaction, `deck.update` vers `active` en septième et dernière
étape). Ce mécanisme est retiré : la mise à jour rapproche les changements de la
collection (lot Import VDB, six étapes) et le statut en découle. Deux garanties
restent à tenir :

* `status` reste dans `DeckCreate` et `DeckUpdate`, déprécié, accepté et sans
  effet. Une opération écrite en v2.2 (patch de tête `{status: "draft",
  proxy_allowed: true}`, bascule manuelle) ou sur cette branche (étape 7) se
  rejoue sans refus, avec la même empreinte ; aucune ne change le statut.
* Plus aucun refus pour illégalité : ni `conflict` par la file, ni 409 en
  ligne. Le message « Un deck illégal ne devrait pas être monté » n'existe plus.

Les tests marqués « (étape backend) » dans le rapport de l'étape A1 bis restent
rouges tant que `services/decks.py` n'applique pas la règle.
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
    db.commit()  # sinon SQLite rend « database is locked » à l'écriture de l'API
    return api


def store_status(db, deck_id: int, value: str) -> None:
    """Écrit la colonne `deck.status` comme l'aurait laissée la v2.2.

    Par SQL, et non par l'attribut ORM, que l'étape backend renomme
    (`legacy_status`) : la colonne garde son nom en base."""
    db.execute(
        text("UPDATE deck SET status = :value WHERE id = :id"),
        {"value": value, "id": deck_id},
    )
    db.commit()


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
def complete(db, govern):
    """Un deck légal sans proxy : 12 vampires et 60 cartes de bibliothèque, tous
    possédés dans « Non rangé ». La v2.2 l'avait marqué monté."""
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
    """(statut, légal, crypte, bibliothèque), lus par l'API."""
    legality = api.get(f"/decks/{deck_id}/legalite").json()
    return (
        api.get(f"/decks/{deck_id}").json()["status"],
        legality["is_legal"],
        legality["crypt_count"],
        legality["library_count"],
    )


def refresh(deck, livre, govern, classeur: int, unsorted: int, *, livre_after=58):
    """Une mise à jour depuis VDB telle que le client la range depuis le Lot 17 :
    les six étapes du lot Import VDB, sans statut. VDB baisse les Livre et ajoute
    deux Govern ; le formulaire prend un Govern EN dans « Non rangé » et un
    Govern FR d'une ancienne extension dans un classeur."""
    return [
        patch(by_id(deck), proxy_allowed=True),  # 1
        line(by_id(deck), livre, livre_after, 0),  # 2 : baisse (`lowerLine`)
        line(by_id(deck), govern.new, 1, 1),  # 3 : proxy d'abord
        line(by_id(deck), govern.old, 1, 1, "FR"),  # 3
        transfer(govern.old, classeur, unsorted, 1, "FR"),  # 4
        line(by_id(deck), govern.new, 1, 0),  # 5 : les prises
        line(by_id(deck), govern.old, 1, 0, "FR"),  # 5
        patch(by_id(deck), proxy_allowed=False),  # 6 : plus aucun proxy
    ]


def p9_refresh(deck, livre, govern, classeur: int, unsorted: int, *, livre_after=58):
    """La même mise à jour sous la forme de la première version du Lot 17 (P9,
    jamais sortie de la branche) : `status: "draft"` en tête, comme la v2.2, et
    un passage en `active` en septième étape."""
    head, *body = refresh(
        deck, livre, govern, classeur, unsorted, livre_after=livre_after
    )
    head["data"]["status"] = "draft"
    return [head, *body, patch(by_id(deck), status="active")]


@pytest.fixture
def served(api, db, govern):
    """Un Govern EN libre dans « Non rangé », un Govern FR dans un classeur."""
    classeur = binder(api)
    own(db, govern.new, 1)
    own(db, govern.old, 1, "FR", inventory_id=classeur)
    db.commit()
    return classeur, unsorted_inventory_id(db)


# --------------------------------------------------------------------------
# Mise à jour depuis VDB : le statut découle de la liste qui en sort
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

    # Le même lot renvoyé (réponse perdue) : rien n'est refait.
    again = send(api, *batch)

    assert [result["outcome"] for result in again] == ["replayed"] * len(batch)
    assert state(api, deck.id) == ("active", True, 12, 60)
    assert composition(db, deck.id) == expected


def test_an_illegal_list_puts_the_deck_in_preparation_without_any_refusal(
    api, db, govern, complete, served
):
    """VDB retire quatre Livre et ajoute deux Govern : 58 cartes de
    bibliothèque. Tout passe, rien n'est refusé ; le deck est en préparation."""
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
    """Un autre appareil a pris le Govern EN avant le rejeu : sa prise est
    refusée, la ligne reste en proxy et le retrait de l'autorisation l'est
    aussi. La liste reste légale, mais le deck joue un proxy : en préparation
    (règle changée le 2026-12-10 ; A1 l'avait laissé monté)."""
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
    assert "jouent un proxy" in results[7]["error"]["message"]
    assert state(api, deck.id) == ("draft", True, 12, 60)
    assert composition(db, deck.id)[key(govern.new)] == (1, 1)
    assert proxy_allowed(db, deck.id) is True


def test_an_incomplete_update_leaves_the_deck_in_preparation(api, db, govern, complete):
    """Rien de libre pour les deux Govern qui entrent : ils restent en proxy."""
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
    """Le deck jouait deux Govern en proxy, la v2.2 l'avait laissé monté : il
    est en préparation. Les deux Govern arrivent dans la collection et sont pris
    au stock : le deck est complet, sans aucun patch de statut."""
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
# Les formes anciennes de la file se rejouent sans refus et sans effet
# --------------------------------------------------------------------------


@pytest.mark.parametrize("take_refused", [False, True])
def test_a_queued_p9_refresh_replays_and_its_status_patches_change_nothing(
    api, db, govern, complete, served, take_refused
):
    """Une mise à jour rangée avec `status: "draft"` en tête et l'étape 7 :
    aucune opération de statut n'est refusée, et le statut suit la liste."""
    deck, _, livre = complete
    if take_refused:
        rival = make_deck(db, "Rival")
        db.commit()
        send(api, line(by_id(rival), govern.new, 1, 0))
    batch = p9_refresh(deck, livre, govern, *served)

    results = send(api, *batch)

    assert results[0]["outcome"] == "applied"  # le patch de tête, statut compris
    assert results[-1]["outcome"] == "applied"  # l'étape 7, sans effet
    if take_refused:
        assert state(api, deck.id) == ("draft", True, 12, 60)
    else:
        assert state(api, deck.id) == ("active", True, 12, 60)
        assert outcomes(results) == ["applied"] * len(batch)


def test_a_v22_head_patch_keeps_its_proxy_permission(api, db, govern, complete):
    """Le patch de tête d'une mise à jour v2.2 porte `status` et
    `proxy_allowed` : refusé en bloc, il ferait refuser les lignes en proxy qui
    suivent, après les retraits (deck amputé). Il passe, et l'autorisation avec."""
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
    """Même clé, même charge : l'empreinte suit `exclude_unset` et `status`
    reste un champ du schéma, donc un rejeu rend `replayed`, jamais
    `mismatched_replay`."""
    deck, _, _ = complete
    toggle = patch(by_id(deck), status="draft")

    assert outcomes(send(api, toggle)) == ["applied"]
    assert outcomes(send(api, toggle)) == ["replayed"]
    assert state(api, deck.id)[0] == "active"


def test_a_manual_status_toggle_never_forces_the_status(api, db, complete):
    """La bascule manuelle de la v2.2 dans les deux sens : appliquée, sans
    effet ; le deck légal sans proxy reste complet."""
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
    """Un deck vide créé `active` et une demande de passage en `active` sur un
    deck illégal : avant le Lot 17, deux `conflict` ; désormais appliqués, et le
    deck est en préparation."""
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
    """Avant le Lot 17, refusée en `conflict` (deck archivé). Le service retire
    `status` avant tout contrôle : il ne reste rien à appliquer, l'opération
    passe et le deck reste archivé."""
    deck, _, _ = complete
    assert outcomes(send(api, patch(by_id(deck), archived=True))) == ["applied"]
    archived_at = api.get(f"/decks/{deck.id}").json()["archived_at"]

    results = send(api, patch(by_id(deck), status="draft"))

    assert outcomes(results) == ["applied"]
    body = api.get(f"/decks/{deck.id}").json()
    assert body["archived_at"] == archived_at
    assert body["status"] == "active"  # légal et sans proxy, même archivé
    # Un autre champ que `status` reste refusé sur un deck archivé.
    refused = send(api, patch(by_id(deck), status="draft", notes="non"))
    assert outcomes(refused) == ["rejected:conflict"]


# --------------------------------------------------------------------------
# La colonne n'est plus lue : listes, filtre et export
# --------------------------------------------------------------------------


def test_the_stored_column_is_ignored_by_every_read(api, db, govern, complete):
    """La colonne dit le contraire de la règle pour les deux decks : la v2.2
    avait marqué monté un deck à proxies, et laissé en brouillon un deck
    complet. Détail, liste, filtre et export rendent le statut calculé."""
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
