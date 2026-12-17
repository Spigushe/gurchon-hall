"""Lot 14, étape B1 : les rangements servis (`docs/lots/14-inventaires/plan.md`).

Ce que ce fichier éprouve, par l'API et par les services :

* `/inventaires` : création (pictogramme et couleur par défaut, unicité du nom
  sans casse ni accents, refus du nom de « Non rangé »), liste et compteurs,
  modification, règles de « Non rangé », isolation entre comptes (404) ;
* le rangement des routes de collection : paramètre de requête et `InventoryRef`,
  « Non rangé » par défaut, une même clé indépendante dans chaque rangement ;
* la comptabilité par rangement (A4) : une entrée d'un classeur ne sert pas un
  deck qui puise dans « Non rangé », et inversement ;
* le transfert (A5) et la suppression par versement (P5, P6), y compris le rejet
  complet d'un versement qui dépasserait le plafond ;
* le versement d'un produit dans un rangement, l'export et `check-me`.

La matrice d'autorisation couvre déjà l'accès sans session ; ici, l'isolation
entre deux comptes de bout en bout.
"""

import sys
from datetime import UTC, datetime
from pathlib import Path

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Card, CardCopy, Deck, DeckCard, Inventory
from app.models.enums import InventoryColor, InventoryIcon, InventoryKind
from app.schemas.base import MAX_DB_INT
from app.services import inventories, stock
from app.services.errors import ConflictError, InvalidRequestError, NotFoundError
from tests.auth_helpers import DEFAULT_PASSWORD, log_in, make_account
from tests.helpers import (
    add_languages,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
    make_printing,
    unsorted_inventory_id,
)


def committed_unsorted(db) -> int:
    """Le « Non rangé » du compte de test, créé et validé : une transaction
    laissée ouverte par le test bloquerait les écritures de l'API (SQLite)."""
    inventory_id = unsorted_inventory_id(db)
    db.commit()
    return inventory_id


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    committed_unsorted(db)
    return api


@pytest.fixture
def card_in(db):
    add_languages(db, "EN", "FR")
    card = make_card(db, "Nefertiti")
    printing = make_printing(db, card)
    db.commit()
    return printing


def create_inventory(api, name="Échanges", kind="binder", **extra) -> dict:
    response = api.post("/inventaires", json={"name": name, "kind": kind} | extra)
    assert response.status_code == 201, response.text
    return response.json()


def stock_path(printing, language="EN") -> str:
    return f"/stock/{printing.card_id}/{language}/{printing.card_set_id}"


def put_in(api, printing, inventory_id, quantity, **extra):
    return api.post(
        "/stock",
        json={
            "card_id": printing.card_id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity_owned": quantity,
            "inventory": {"inventory_id": inventory_id},
        }
        | extra,
    )


def transfer_body(printing, source, destination, quantity, language="EN") -> dict:
    return {
        "source": {"inventory_id": source},
        "destination": {"inventory_id": destination},
        "card_id": printing.card_id,
        "language_code": language,
        "card_set_id": printing.card_set_id,
        "quantity": quantity,
    }


def deck_plays(db, printing, quantity, *, inventory_id=None, proxy=0, user_id=None):
    """Un deck vivant qui joue `quantity` exemplaires de la carte, puisant dans
    `inventory_id` (« Non rangé » par défaut)."""
    fields = {} if inventory_id is None else {"inventory_id": inventory_id}
    deck = make_deck(db, proxy_allowed=bool(proxy), user_id=user_id, **fields)
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=printing.card_id,
            language_code="EN",
            card_set_id=printing.card_set_id,
            quantity=quantity,
            proxy_quantity=proxy,
        )
    )
    db.commit()
    return deck


# --- /inventaires -------------------------------------------------------------


def test_a_new_inventory_takes_the_icon_of_its_kind_and_violet(api):
    expected = {
        "binder": "notebook",
        "box": "package",
        "drawer": "dresser",
        "other": "cube",
    }
    for kind, icon in expected.items():
        created = create_inventory(api, name=f"Rangement {kind}", kind=kind)
        assert (created["icon"], created["color"]) == (icon, "violet")
        assert (created["entry_count"], created["copy_count"]) == (0, 0)
        assert created["deck_count"] == 0
        assert created["notes"] is None


def test_an_inventory_keeps_the_icon_color_and_notes_it_was_given(api):
    created = create_inventory(
        api, name="  Coffre  ", kind="box", icon="vault", color="red", notes="Cave"
    )
    assert created["name"] == "Coffre"
    assert (created["icon"], created["color"], created["notes"]) == (
        "vault",
        "red",
        "Cave",
    )
    assert api.get(f"/inventaires/{created['id']}").json() == created


@pytest.mark.parametrize("other", ["échanges", "ECHANGES", " Échanges "])
def test_a_name_is_unique_per_account_without_case_nor_accents(api, other):
    create_inventory(api, name="Échanges")
    response = api.post("/inventaires", json={"name": other, "kind": "box"})
    assert response.status_code == 409, response.text
    assert "existe déjà" in response.json()["detail"]


@pytest.mark.parametrize("name", ["Non rangé", "non range", "NON RANGÉ"])
def test_the_reserved_name_cannot_be_taken(api, name):
    response = api.post("/inventaires", json={"name": name, "kind": "binder"})
    assert response.status_code == 409, response.text
    assert "réservé" in response.json()["detail"]


def test_the_reserved_name_is_refused_even_if_unsorted_is_missing(api, db):
    db.query(Inventory).delete()
    db.commit()
    response = api.post("/inventaires", json={"name": "non range", "kind": "box"})
    assert response.status_code == 409


def test_the_list_puts_unsorted_first_then_kinds_then_folded_names(api):
    create_inventory(api, name="Zèbre", kind="other")
    create_inventory(api, name="étagère", kind="drawer")
    create_inventory(api, name="Boîte B", kind="box")
    create_inventory(api, name="boîte a", kind="box")
    create_inventory(api, name="Classeur", kind="binder")
    listed = api.get("/inventaires").json()
    assert [(i["kind"], i["name"]) for i in listed] == [
        ("unsorted", "Non rangé"),
        ("binder", "Classeur"),
        ("box", "boîte a"),
        ("box", "Boîte B"),
        ("drawer", "étagère"),
        ("other", "Zèbre"),
    ]
    assert (listed[0]["icon"], listed[0]["color"]) == (None, None)


def test_the_counters_follow_entries_copies_and_decks(api, db, card_in):
    binder = create_inventory(api)
    other = make_card(db, "Autre")
    other_printing = make_printing(db, other)
    db.commit()
    assert put_in(api, card_in, binder["id"], 3).status_code == 201
    assert put_in(api, other_printing, binder["id"], 2).status_code == 201
    unsorted = committed_unsorted(db)
    make_copy(db, other, "EN", 5, card_set_id=other_printing.card_set_id)
    deck_plays(db, other_printing, 1, inventory_id=binder["id"])
    deck_plays(db, other_printing, 1)
    now = datetime.now(UTC)
    make_deck(db, name="Parti", archived_at=now, deleted_at=now)  # n'y puise plus
    db.commit()

    by_id = {i["id"]: i for i in api.get("/inventaires").json()}
    assert (
        by_id[binder["id"]]["entry_count"],
        by_id[binder["id"]]["copy_count"],
        by_id[binder["id"]]["deck_count"],
    ) == (2, 5, 1)
    assert (
        by_id[unsorted]["entry_count"],
        by_id[unsorted]["copy_count"],
        by_id[unsorted]["deck_count"],
    ) == (1, 5, 1)


def test_an_inventory_is_modified_partially_and_notes_can_be_cleared(api):
    created = create_inventory(api, notes="À trier")
    path = f"/inventaires/{created['id']}"
    changed = api.patch(path, json={"name": "Duplicatas", "kind": "box"}).json()
    assert (changed["name"], changed["kind"], changed["notes"]) == (
        "Duplicatas",
        "box",
        "À trier",
    )
    # Le genre change, pas le pictogramme choisi à la création.
    assert changed["icon"] == created["icon"]
    cleared = api.patch(path, json={"notes": None}).json()
    assert cleared["notes"] is None
    assert api.patch(path, json={"icon": "star", "color": "cyan"}).json()["icon"] == (
        "star"
    )


def test_renaming_to_itself_with_another_case_is_allowed_but_not_to_a_sibling(api):
    first = create_inventory(api, name="Premier")
    create_inventory(api, name="Second", kind="box")
    path = f"/inventaires/{first['id']}"
    assert api.patch(path, json={"name": "PREMIER"}).status_code == 200
    assert api.patch(path, json={"name": "second"}).status_code == 409
    assert api.patch(path, json={"name": "Non Rangé"}).status_code == 409


def test_unsorted_only_changes_its_notes(api, db):
    unsorted = committed_unsorted(db)
    path = f"/inventaires/{unsorted}"
    assert api.patch(path, json={"notes": "En vrac"}).json()["notes"] == "En vrac"
    for body in (
        {"name": "Autre"},
        {"kind": "box"},
        {"icon": "star"},
        {"color": "red"},
        {"notes": "x", "name": "Autre"},
    ):
        response = api.patch(path, json=body)
        assert response.status_code == 409, body
        assert "réservé" in response.json()["detail"]
    after = api.get(path).json()
    assert (after["name"], after["notes"]) == ("Non rangé", "En vrac")


def test_unsorted_cannot_be_deleted(api, db):
    unsorted = committed_unsorted(db)
    response = api.delete(f"/inventaires/{unsorted}")
    assert response.status_code == 409
    assert api.get(f"/inventaires/{unsorted}").status_code == 200


def test_an_unknown_inventory_is_a_404_everywhere(api, card_in):
    gone = 9999
    message = f"Rangement {gone} introuvable."
    for method, path, body in (
        ("GET", f"/inventaires/{gone}", None),
        ("PATCH", f"/inventaires/{gone}", {"notes": "x"}),
        ("DELETE", f"/inventaires/{gone}", None),
        ("GET", f"/stock?inventory_id={gone}", None),
        ("GET", f"{stock_path(card_in)}?inventory_id={gone}", None),
        ("PATCH", f"{stock_path(card_in)}?inventory_id={gone}", {"notes": "x"}),
        ("DELETE", f"{stock_path(card_in)}?inventory_id={gone}", None),
    ):
        response = api.request(method, path, json=body)
        assert response.status_code == 404, (method, path)
        assert response.json()["detail"] == message
    assert put_in(api, card_in, gone, 1).json()["detail"] == message
    moved = api.post("/stock/transferts", json=transfer_body(card_in, gone, 1, 1))
    assert moved.status_code == 404


# --- Isolation entre comptes ---------------------------------------------------


@pytest.fixture
def two_accounts(api_client_factory, db, card_in):
    for email, username in (("a@example.com", "a"), ("b@example.com", "b")):
        unsorted_inventory_id(db, make_account(db, email=email, username=username).id)
    db.commit()
    api_a, api_b = api_client_factory(), api_client_factory()
    log_in(api_a, "a@example.com", DEFAULT_PASSWORD)
    log_in(api_b, "b@example.com", DEFAULT_PASSWORD)
    return api_a, api_b


def test_another_accounts_inventory_is_a_404_like_an_unknown_one(
    two_accounts, card_in
):
    api_a, api_b = two_accounts
    theirs = create_inventory(api_b, name="Chez B")
    mine = create_inventory(api_a, name="Chez A")
    unknown = api_a.get("/inventaires/9999")
    foreign = api_a.get(f"/inventaires/{theirs['id']}")
    assert foreign.status_code == unknown.status_code == 404
    assert foreign.json()["detail"].replace(str(theirs["id"]), "N") == (
        unknown.json()["detail"].replace("9999", "N")
    )
    path = f"/inventaires/{theirs['id']}"
    assert api_a.patch(path, json={"notes": "x"}).status_code == 404
    assert api_a.delete(f"/inventaires/{theirs['id']}").status_code == 404
    assert put_in(api_a, card_in, theirs["id"], 1).status_code == 404
    assert api_a.get(f"/stock?inventory_id={theirs['id']}").status_code == 404
    body = transfer_body(card_in, mine["id"], theirs["id"], 1)
    assert api_a.post("/stock/transferts", json=body).status_code == 404
    assert [i["name"] for i in api_a.get("/inventaires").json()] == [
        "Non rangé",
        "Chez A",
    ]
    assert api_b.get(f"/inventaires/{theirs['id']}").status_code == 200


def test_the_same_name_is_free_in_each_account(two_accounts):
    api_a, api_b = two_accounts
    create_inventory(api_a, name="Échanges")
    assert create_inventory(api_b, name="Échanges")["name"] == "Échanges"


def test_a_decks_allocation_never_counts_another_accounts_inventory(db, card_in):
    user_a = make_account(db, email="a2@example.com", username="compte-a2").id
    user_b = make_account(db, email="b2@example.com", username="compte-b2").id
    unsorted_a = unsorted_inventory_id(db, user_a)
    unsorted_b = unsorted_inventory_id(db, user_b)
    make_copy(db, db.get(Card, card_in.card_id), "EN", 4,
              card_set_id=card_in.card_set_id, user_id=user_b)
    deck_plays(db, card_in, 3, user_id=user_b)
    key = (card_in.card_id, "EN", card_in.card_set_id)
    assert stock.allocated_real(db, user_b, unsorted_b, *key) == 3
    assert stock.allocated_real(db, user_a, unsorted_a, *key) == 0
    # Un rangement d'un autre compte ne se somme pas, même désigné par erreur.
    assert stock.allocated_real(db, user_a, unsorted_b, *key) == 0


# --- Le rangement des routes de collection --------------------------------------


def test_an_entry_without_inventory_goes_to_unsorted_and_can_be_read_back(
    api, db, card_in
):
    unsorted = committed_unsorted(db)
    created = api.post(
        "/stock",
        json={
            "card_id": card_in.card_id,
            "language_code": "EN",
            "card_set_id": card_in.card_set_id,
            "quantity_owned": 2,
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["inventory_id"] == unsorted
    assert api.get(f"{stock_path(card_in)}?inventory_id={unsorted}").status_code == 200


def test_the_same_key_lives_independently_in_each_inventory(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    assert put_in(api, card_in, unsorted, 4).status_code == 201
    assert put_in(api, card_in, binder, 2, notes="Rare").status_code == 201
    # Deux fois dans le même rangement : 409, dans l'autre : permis.
    assert put_in(api, card_in, binder, 1).status_code == 409

    in_binder = api.get(f"{stock_path(card_in)}?inventory_id={binder}").json()
    assert (in_binder["quantity_owned"], in_binder["notes"]) == (2, "Rare")
    assert in_binder["inventory_id"] == binder
    # Sans paramètre : « Non rangé », pas le classeur.
    assert api.get(stock_path(card_in)).json()["quantity_owned"] == 4

    patched = api.patch(
        f"{stock_path(card_in)}?inventory_id={binder}", json={"quantity_owned": 7}
    )
    assert patched.json()["quantity_owned"] == 7
    assert api.get(stock_path(card_in)).json()["quantity_owned"] == 4

    assert api.delete(f"{stock_path(card_in)}?inventory_id={binder}").status_code == 204
    assert api.get(f"{stock_path(card_in)}?inventory_id={binder}").status_code == 404
    assert api.get(stock_path(card_in)).status_code == 200


def test_the_list_gives_every_inventory_or_the_filtered_one(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 4)
    put_in(api, card_in, binder, 2)
    everything = api.get("/stock").json()
    assert sorted((e["inventory_id"], e["quantity_owned"]) for e in everything) == (
        sorted([(unsorted, 4), (binder, 2)])
    )
    only = api.get(f"/stock?inventory_id={binder}").json()
    assert [(e["inventory_id"], e["quantity_owned"]) for e in only] == [(binder, 2)]
    empty = create_inventory(api, name="Vide", kind="box")["id"]
    assert api.get(f"/stock?inventory_id={empty}").json() == []


def test_a_bundle_is_deposited_in_the_chosen_inventory(api, db, world):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    response = api.post(
        f"/bundles/{world.bundle.id}/stock",
        json={"language_code": "EN", "count": 2, "inventory": {"inventory_id": binder}},
    )
    assert response.status_code == 200, response.text
    (row,) = response.json()
    assert (row["inventory_id"], row["quantity_owned"]) == (binder, 4)
    kept = db.get(
        CardCopy,
        (world.account.id, unsorted, world.card.id, "EN", world.printing.card_set_id),
    )
    assert kept.quantity_owned == 4  # le stock de « Non rangé » n'a pas bougé


# --- Comptabilité par rangement (A4) ----------------------------------------------


def test_only_the_decks_drawing_from_an_inventory_count_against_it(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    user = db.scalar(select(Inventory.user_id).where(Inventory.id == unsorted))
    put_in(api, card_in, unsorted, 5)
    put_in(api, card_in, binder, 5)
    deck_plays(db, card_in, 4, proxy=1)  # 3 réels dans « Non rangé »
    deck_plays(db, card_in, 2, inventory_id=binder)

    key = (card_in.card_id, "EN", card_in.card_set_id)
    assert stock.allocated_real(db, user, unsorted, *key) == 3
    assert stock.allocated_real(db, user, binder, *key) == 2
    assert stock.proxies_allocated(db, user, unsorted, *key) == 1
    assert stock.proxies_allocated(db, user, binder, *key) == 0
    assert stock.allocated_real(db, user, unsorted + 99, *key) == 0


def test_lowering_below_the_allocation_is_refused_in_the_drawn_inventory_only(
    api, db, card_in
):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 5)
    put_in(api, card_in, binder, 5)
    deck_plays(db, card_in, 4)  # puise dans « Non rangé »

    in_unsorted = api.patch(stock_path(card_in), json={"quantity_owned": 3})
    assert in_unsorted.status_code == 409, in_unsorted.text
    assert api.patch(stock_path(card_in), json={"quantity_owned": 4}).status_code == 200
    # Le classeur n'alimente aucun deck : on peut le vider et le supprimer.
    in_binder = f"{stock_path(card_in)}?inventory_id={binder}"
    assert api.patch(in_binder, json={"quantity_owned": 0}).status_code == 200
    assert api.delete(in_binder).status_code == 204


def test_an_entry_still_drawn_by_a_deck_cannot_be_deleted_but_the_other_can(
    api, db, card_in
):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 2)
    put_in(api, card_in, binder, 2)
    deck_plays(db, card_in, 1)
    assert api.delete(stock_path(card_in)).status_code == 409
    assert api.delete(f"{stock_path(card_in)}?inventory_id={binder}").status_code == 204


def test_a_deck_is_not_served_by_an_entry_of_another_inventory(api, db, card_in):
    binder = create_inventory(api)["id"]
    put_in(api, card_in, binder, 5)  # rien dans « Non rangé »
    deck = make_deck(db)
    db.commit()
    response = api.post(
        f"/decks/{deck.id}/cartes",
        json={
            "card_id": card_in.card_id,
            "language_code": "EN",
            "card_set_id": card_in.card_set_id,
            "quantity": 1,
        },
    )
    assert response.status_code == 409, response.text
    assert "pas en collection" in response.json()["detail"]


def test_acquiring_for_a_deck_fills_the_decks_inventory(api, db, card_in):
    binder = create_inventory(api)["id"]
    put_in(api, card_in, binder, 5)
    deck = make_deck(db)
    db.commit()
    response = api.post(
        f"/decks/{deck.id}/cartes",
        json={
            "card_id": card_in.card_id,
            "language_code": "EN",
            "card_set_id": card_in.card_set_id,
            "quantity": 2,
            "acquired_quantity": 2,
        },
    )
    assert response.status_code == 201, response.text
    assert api.get(stock_path(card_in)).json()["quantity_owned"] == 2
    kept = api.get(f"{stock_path(card_in)}?inventory_id={binder}").json()
    assert kept["quantity_owned"] == 5


# --- Transfert (A5) ------------------------------------------------------------


def test_a_transfer_moves_a_delta_and_creates_the_destination(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 5)
    response = api.post(
        "/stock/transferts", json=transfer_body(card_in, unsorted, binder, 2)
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["source"]["inventory_id"], body["source"]["quantity_owned"]) == (
        unsorted,
        3,
    )
    assert (
        body["destination"]["inventory_id"],
        body["destination"]["quantity_owned"],
    ) == (binder, 2)
    assert body["destination"]["card"]["name"] == "Nefertiti"
    # Un second transfert s'ajoute à la destination existante.
    again = api.post(
        "/stock/transferts", json=transfer_body(card_in, unsorted, binder, 1)
    ).json()
    assert again["destination"]["quantity_owned"] == 3
    assert again["source"]["quantity_owned"] == 2


def test_an_emptied_source_is_deleted_and_its_note_goes_to_the_destination(
    api, db, card_in
):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 2, notes="Signée")
    response = api.post(
        "/stock/transferts", json=transfer_body(card_in, unsorted, binder, 2)
    ).json()
    assert response["source"] is None
    assert response["destination"]["notes"] == "Signée"
    assert api.get(stock_path(card_in)).status_code == 404


def test_the_note_of_an_emptied_source_is_appended_to_the_destinations(
    api, db, card_in
):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 1, notes="Signée")
    put_in(api, card_in, binder, 1, notes="Foil")
    done = api.post(
        "/stock/transferts", json=transfer_body(card_in, unsorted, binder, 1)
    ).json()
    assert done["destination"]["notes"] == "Foil\nSignée"
    assert done["destination"]["quantity_owned"] == 2


def test_the_note_of_a_partially_emptied_source_stays_put(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 3, notes="Signée")
    done = api.post(
        "/stock/transferts", json=transfer_body(card_in, unsorted, binder, 1)
    ).json()
    assert done["source"]["notes"] == "Signée"
    assert done["destination"]["notes"] is None


def test_a_transfer_is_bounded_by_what_the_decks_leave_available(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 5)
    deck_plays(db, card_in, 3)
    refused = api.post(
        "/stock/transferts", json=transfer_body(card_in, unsorted, binder, 3)
    )
    assert refused.status_code == 409, refused.text
    assert "insuffisants" in refused.json()["detail"]
    assert api.get(stock_path(card_in)).json()["quantity_owned"] == 5
    assert api.get(f"/stock?inventory_id={binder}").json() == []
    ok = api.post("/stock/transferts", json=transfer_body(card_in, unsorted, binder, 2))
    assert ok.status_code == 200
    assert ok.json()["source"]["quantity_owned"] == 3


def test_a_transfer_from_an_inventory_no_deck_draws_from_is_unbounded_by_decks(
    api, db, card_in
):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, binder, 2)
    deck_plays(db, card_in, 2)  # puise dans « Non rangé »
    put_in(api, card_in, unsorted, 2)
    body = transfer_body(card_in, binder, unsorted, 2)
    done = api.post("/stock/transferts", json=body)
    assert done.status_code == 200
    assert done.json()["destination"]["quantity_owned"] == 4


def test_a_transfer_errors(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 2)
    # Aucune entrée source.
    assert (
        api.post(
            "/stock/transferts", json=transfer_body(card_in, binder, unsorted, 1)
        ).status_code
        == 404
    )
    # Plus que possédé.
    assert (
        api.post(
            "/stock/transferts", json=transfer_body(card_in, unsorted, binder, 3)
        ).status_code
        == 409
    )
    # Même rangement : refusé par le schéma.
    same = api.post(
        "/stock/transferts", json=transfer_body(card_in, unsorted, unsorted, 1)
    )
    assert same.status_code == 422
    # Langue inconnue du stock.
    assert (
        api.post(
            "/stock/transferts",
            json=transfer_body(card_in, unsorted, binder, 1, language="FR"),
        ).status_code
        == 404
    )


def test_the_service_refuses_the_same_inventory_designated_twice_differently(
    db, card_in
):
    unsorted = committed_unsorted(db)
    user = db.get(Inventory, unsorted).user_id
    with pytest.raises(InvalidRequestError) as raised:
        stock.transfer(
            db, user, unsorted, unsorted, card_in.card_id, "EN", card_in.card_set_id, 1
        )
    assert raised.value.loc == ("body", "destination")


def test_a_transfer_over_the_ceiling_is_refused_and_writes_nothing(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 5)
    put_in(api, card_in, binder, MAX_DB_INT - 1)
    refused = api.post(
        "/stock/transferts", json=transfer_body(card_in, unsorted, binder, 2)
    )
    assert refused.status_code == 409
    assert "plafond" in refused.json()["detail"]
    assert api.get(stock_path(card_in)).json()["quantity_owned"] == 5


def test_a_transfer_leaves_the_decks_allocation_untouched(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    user = db.get(Inventory, unsorted).user_id
    put_in(api, card_in, unsorted, 5)
    deck_plays(db, card_in, 3)
    api.post("/stock/transferts", json=transfer_body(card_in, unsorted, binder, 2))
    db.expire_all()
    key = (card_in.card_id, "EN", card_in.card_set_id)
    assert stock.allocated_real(db, user, unsorted, *key) == 3
    assert api.get(stock_path(card_in)).json()["quantity_owned"] == 3


# --- Suppression par versement (P5, P6) ------------------------------------------


def test_deleting_an_inventory_pours_it_into_unsorted_adding_quantities(
    api, db, card_in
):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    other = make_card(db, "Autre")
    other_printing = make_printing(db, other)
    db.commit()
    put_in(api, card_in, unsorted, 4, notes="Base")
    put_in(api, card_in, binder, 3, notes="Classeur")
    put_in(api, other_printing, binder, 2)

    result = api.delete(f"/inventaires/{binder}")
    assert result.status_code == 200, result.text
    assert result.json() == {
        "unsorted_inventory_id": unsorted,
        "moved_entries": 2,
        "moved_copies": 5,
    }
    assert api.get(f"/inventaires/{binder}").status_code == 404
    added = api.get(stock_path(card_in)).json()
    assert (added["quantity_owned"], added["notes"]) == (7, "Base\nClasseur")
    moved = api.get(stock_path(other_printing)).json()
    assert (moved["quantity_owned"], moved["inventory_id"]) == (2, unsorted)
    assert {e["inventory_id"] for e in api.get("/stock").json()} == {unsorted}
    assert db.scalar(select(func.count()).select_from(CardCopy)) == 2


def test_deleting_an_empty_inventory_moves_nothing(api, db):
    binder = create_inventory(api)["id"]
    result = api.delete(f"/inventaires/{binder}").json()
    assert (result["moved_entries"], result["moved_copies"]) == (0, 0)
    assert result["unsorted_inventory_id"] == committed_unsorted(db)


def test_a_poured_note_is_not_duplicated_when_already_there(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 1, notes="Même note")
    put_in(api, card_in, binder, 1, notes="Même note")
    api.delete(f"/inventaires/{binder}")
    assert api.get(stock_path(card_in)).json()["notes"] == "Même note"


def test_a_pour_over_the_ceiling_is_refused_and_nothing_moves(api, db, card_in):
    binder = create_inventory(api)["id"]
    unsorted = committed_unsorted(db)
    other = make_card(db, "Autre")
    other_printing = make_printing(db, other)
    db.commit()
    put_in(api, card_in, unsorted, MAX_DB_INT)
    put_in(api, card_in, binder, 1)
    put_in(api, other_printing, binder, 1)
    refused = api.delete(f"/inventaires/{binder}")
    assert refused.status_code == 409, refused.text
    assert api.get(f"/inventaires/{binder}").json()["entry_count"] == 2
    assert api.get(stock_path(card_in)).json()["quantity_owned"] == MAX_DB_INT
    assert api.get(f"/stock?inventory_id={unsorted}").json()[0]["inventory_id"] == (
        unsorted
    )


def test_decks_drawing_from_a_deleted_inventory_fall_back_to_unsorted(db, card_in):
    """Au Lot 14 aucun deck n'en puise ailleurs ; le service est prêt pour le
    Lot 15 sans contredire la clé étrangère."""
    unsorted = committed_unsorted(db)
    user = db.get(Inventory, unsorted).user_id
    binder = Inventory(
        user_id=user,
        name="Classeur",
        kind=InventoryKind.BINDER,
        icon=InventoryIcon.NOTEBOOK,
        color=InventoryColor.VIOLET,
    )
    db.add(binder)
    db.commit()
    make_copy(
        db,
        db.get(Card, card_in.card_id),
        "EN",
        2,
        card_set_id=card_in.card_set_id,
        user_id=user,
        inventory_id=binder.id,
    )
    deck = deck_plays(db, card_in, 1, inventory_id=binder.id)
    db.commit()
    result = inventories.delete_inventory(db, user, binder.id)
    assert result.moved_entries == 1
    db.refresh(deck)
    assert deck.inventory_id == unsorted
    key = (user, unsorted, card_in.card_id, "EN", card_in.card_set_id)
    assert db.get(CardCopy, key).quantity_owned == 2


def test_a_large_inventory_is_poured_in_one_go(db, card_in):
    """Plusieurs centaines de lignes versées en une transaction (risque du
    plan) : la moitié ont un homologue dans « Non rangé »."""
    unsorted = committed_unsorted(db)
    user = db.get(Inventory, unsorted).user_id
    binder = Inventory(
        user_id=user,
        name="Gros",
        kind=InventoryKind.BINDER,
        icon=InventoryIcon.NOTEBOOK,
        color=InventoryColor.VIOLET,
    )
    db.add(binder)
    db.flush()
    cards = [make_card(db, f"Carte {i}") for i in range(300)]
    for index, card in enumerate(cards):
        printing = make_printing(db, card)
        make_copy(db, card, "EN", 2, card_set_id=printing.card_set_id,
                  user_id=user, inventory_id=binder.id)
        if index % 2:
            make_copy(db, card, "EN", 1, card_set_id=printing.card_set_id,
                      user_id=user, inventory_id=unsorted)
    db.commit()

    result = inventories.delete_inventory(db, user, binder.id)

    assert (result.moved_entries, result.moved_copies) == (300, 600)
    rows = db.scalars(select(CardCopy).where(CardCopy.user_id == user)).all()
    assert len(rows) == 300
    assert {r.inventory_id for r in rows} == {unsorted}
    assert sum(r.quantity_owned for r in rows) == 600 + 150
    assert db.get(Inventory, binder.id) is None


def test_the_service_deletes_nothing_when_unsorted_is_targeted(db):
    unsorted = committed_unsorted(db)
    user = db.get(Inventory, unsorted).user_id
    with pytest.raises(ConflictError):
        inventories.delete_inventory(db, user, unsorted)
    with pytest.raises(NotFoundError):
        inventories.delete_inventory(db, user, unsorted + 99)


def test_merge_notes_rules():
    merge = inventories.merge_notes
    assert merge(None, None) is None
    assert merge("A", None) == "A"
    assert merge("A", "  ") == "A"
    assert merge(None, "B") == "B"
    assert merge("  ", "B") == "B"
    assert merge("A", "B") == "A\nB"
    assert merge("A", " A ") == "A"


# --- Comptes, export, check-me -------------------------------------------------------


def test_the_export_lists_inventories_and_names_the_inventory_of_each_entry(
    api, db, card_in
):
    binder = create_inventory(api, name="Échanges", icon="handshake", color="green")
    unsorted = committed_unsorted(db)
    put_in(api, card_in, unsorted, 4)
    put_in(api, card_in, binder["id"], 2, notes="Rare")
    body = api.get("/moi/export").json()
    assert body["format_version"] == 5  # 5 depuis le Lot 14b (C14)
    listed = [
        (i["name"], i["kind"], i["icon"], i["color"]) for i in body["inventories"]
    ]
    assert listed == [
        ("Non rangé", "unsorted", None, None),
        ("Échanges", "binder", "handshake", "green"),
    ]
    assert "id" not in body["inventories"][1]
    assert [(e["inventory"], e["quantity_owned"]) for e in body["collection"]] == [
        ("Non rangé", 4),
        ("Échanges", 2),
    ]


def test_the_export_of_one_account_never_names_anothers_inventory(
    two_accounts, card_in
):
    api_a, api_b = two_accounts
    create_inventory(api_b, name="Secret de B")
    assert "Secret de B" not in api_a.get("/moi/export").text


def _manage_accounts(monkeypatch, db_engine):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
    import manage_accounts

    monkeypatch.setattr(manage_accounts, "SessionLocal", lambda: Session(db_engine))
    return manage_accounts, manage_accounts.argparse.Namespace


def test_check_me_reports_and_creates_a_missing_unsorted(
    db_engine, monkeypatch, capsys
):
    manage_accounts, ns = _manage_accounts(monkeypatch, db_engine)
    with Session(db_engine) as setup:
        account = make_account(setup, email="sans@example.com", username="sans-rangt")
        user_id = account.id
        manage_accounts.players.get_or_create_me(setup, user_id, "sans-rangt")
        setup.commit()
        setup.query(Inventory).filter(Inventory.user_id == user_id).delete()
        setup.commit()
    assert manage_accounts.cmd_check_me(ns(fix=False)) == 1
    assert "pas de rangement Non rangé" in capsys.readouterr().out
    assert manage_accounts.cmd_check_me(ns(fix=True)) == 0
    assert manage_accounts.cmd_check_me(ns(fix=False)) == 0
    with Session(db_engine) as check:
        unsorted = inventories.get_unsorted(check, user_id)
        assert unsorted is not None
        assert unsorted.kind is InventoryKind.UNSORTED


def test_manage_accounts_create_gives_the_account_its_unsorted(
    db_engine, monkeypatch
):
    manage_accounts, ns = _manage_accounts(monkeypatch, db_engine)
    monkeypatch.setattr(manage_accounts, "_read_new_password", lambda: DEFAULT_PASSWORD)
    args = ns(email="cli14@example.com", username="cli14", role="user")
    assert manage_accounts.cmd_create(args) == 0
    with Session(db_engine) as check:
        names = check.scalars(select(Inventory.name)).all()
        assert names == ["Non rangé"]


def test_every_deck_creation_path_still_draws_from_unsorted(api, db):
    created = api.post("/decks", json={"name": "Rangé"}).json()
    assert created["inventory_id"] == committed_unsorted(db)
    assert db.get(Deck, created["id"]).inventory_id == created["inventory_id"]
