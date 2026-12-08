"""Lot 14, étape B2 : les rangements par `POST /sync` (plan du lot, A7).

Ce que ce fichier éprouve :

* les quatre types (`inventory.create`, `inventory.update`, `inventory.delete`,
  `stock.transfer`) traversent les services de B1 tels quels ;
* une opération de collection **sans** rangement, saisie avant le lot, se
  rejoue sur « Non rangé » ; avec une référence, sur le rangement désigné, créé
  plus haut dans le même lot ou dans un lot antérieur ;
* l'upsert par nom de `inventory.create` et le refus du nom réservé ;
* les trois familles de refus (`not_found`, `conflict`, `invalid`) ;
* le journal et `SyncResourceRef.inventory_id` ;
* l'idempotence par `operation_id` et l'isolation entre comptes.
"""

from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.models import CardCopy, Inventory, SyncOperation
from app.models.enums import InventoryKind, SyncResourceKind
from tests.auth_helpers import log_in, make_account
from tests.helpers import (
    add_languages,
    login_default_account,
    make_card,
    make_copy,
    make_printing,
    populate_world,
    unsorted_inventory_id,
)

RECORDED_AT = "2026-11-30T20:00:00+01:00"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    unsorted_inventory_id(db)
    db.commit()  # sinon SQLite rend « database is locked » à l'écriture de l'API
    return api


@pytest.fixture
def printing(db):
    add_languages(db, "EN", "FR")
    printing = make_printing(db, make_card(db, "Nefertiti"))
    db.commit()
    return printing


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


def create(ref, name="Échanges", kind="binder", **data) -> dict:
    return op(
        "inventory.create", client_ref=ref, data={"name": name, "kind": kind, **data}
    )


def upsert(printing, quantity, inventory=None, **data) -> dict:
    body = {
        "card_id": printing.card_id,
        "language_code": "EN",
        "card_set_id": printing.card_set_id,
        "quantity_owned": quantity,
        **data,
    }
    if inventory is not None:
        body["inventory"] = inventory
    return op("stock.upsert", data=body)


def delete_entry(printing, inventory=None) -> dict:
    body = {
        "card_id": printing.card_id,
        "language_code": "EN",
        "card_set_id": printing.card_set_id,
    }
    if inventory is not None:
        body["inventory"] = inventory
    return op("stock.delete", **body)


def transfer(printing, source, destination, quantity) -> dict:
    return op(
        "stock.transfer",
        data={
            "source": source,
            "destination": destination,
            "card_id": printing.card_id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity": quantity,
        },
    )


def ref(client_ref) -> dict:
    return {"client_ref": client_ref}


def by_id(inventory_id) -> dict:
    return {"inventory_id": inventory_id}


def applied(result) -> dict:
    assert result["outcome"] == "applied", result
    assert result["error"] is None
    return result["resource"]


def rejected(result, code) -> None:
    assert result["outcome"] == "rejected", result
    assert result["error"]["code"] == code, result
    assert result["resource"] is None


def named(db, name) -> Inventory:
    return db.scalars(select(Inventory).where(Inventory.name == name)).one()


def owned(db, inventory_id, printing, language="EN") -> int | None:
    db.expire_all()
    copy = db.get(
        CardCopy,
        (
            db.scalar(select(Inventory.user_id).where(Inventory.id == inventory_id)),
            inventory_id,
            printing.card_id,
            language,
            printing.card_set_id,
        ),
    )
    return None if copy is None else copy.quantity_owned


def unsorted(db) -> int:
    return db.scalars(
        select(Inventory.id).where(Inventory.kind == InventoryKind.UNSORTED)
    ).one()


# --------------------------------------------------------------------------
# inventory.create / update / delete
# --------------------------------------------------------------------------


def test_inventory_create_makes_the_inventory_with_default_symbol(api, db):
    [result] = send(api, create("c1", notes="Doublons"))
    resource = applied(result)
    assert resource["kind"] == "inventory"
    assert result["client_ref"] == "c1"
    inventory = db.get(Inventory, resource["inventory_id"])
    assert (inventory.name, inventory.kind, inventory.notes) == (
        "Échanges",
        InventoryKind.BINDER,
        "Doublons",
    )
    assert inventory.icon is not None and inventory.color is not None


def test_inventory_create_binds_its_reference_to_the_same_name(api, db):
    [first] = send(api, create("c1", "Échanges"))
    existing = applied(first)["inventory_id"]
    [second] = send(api, create("c2", "  échanges ", kind="box"))
    assert applied(second)["inventory_id"] == existing
    assert db.scalar(select(func.count()).select_from(Inventory)) == 2  # + Non rangé
    # La seconde référence désigne bien le rangement existant.
    [update] = send(
        api,
        op("inventory.update", inventory=ref("c2"), data={"notes": "via c2"}),
    )
    assert applied(update)["inventory_id"] == existing
    db.expire_all()
    assert db.get(Inventory, existing).notes == "via c2"
    # Rien d'autre n'a été écrit par l'upsert : le genre est resté celui d'origine.
    assert db.get(Inventory, existing).kind is InventoryKind.BINDER


@pytest.mark.parametrize("name", ["Non rangé", "NON RANGE"])
def test_inventory_create_refuses_the_reserved_name(api, db, name):
    [result] = send(api, create("c1", name))
    rejected(result, "conflict")
    assert db.scalar(select(func.count()).select_from(Inventory)) == 1
    # Aucune référence réservée : elle ne se résout pas.
    [later] = send(api, op("inventory.delete", inventory=ref("c1")))
    rejected(later, "unresolved_client_ref")


def test_a_client_reference_is_never_reused(api):
    send(api, create("c1"))
    [again] = send(api, create("c1", "Autre"))
    rejected(again, "conflict")


def test_inventory_update_by_id_and_by_reference(api, db):
    [made] = send(api, create("c1"))
    inventory_id = applied(made)["inventory_id"]
    results = send(
        api,
        op("inventory.update", inventory=by_id(inventory_id), data={"name": "Boîte"}),
        op("inventory.update", inventory=ref("c1"), data={"color": "green"}),
    )
    assert [applied(r)["inventory_id"] for r in results] == [inventory_id] * 2
    db.expire_all()
    inventory = db.get(Inventory, inventory_id)
    assert (inventory.name, inventory.color) == ("Boîte", "green")


def test_inventory_update_on_unsorted_only_takes_notes(api, db):
    target = by_id(unsorted(db))
    [renamed] = send(api, op("inventory.update", inventory=target, data={"name": "X"}))
    rejected(renamed, "conflict")
    [noted] = send(api, op("inventory.update", inventory=target, data={"notes": "ok"}))
    assert applied(noted)["inventory_id"] == unsorted(db)


def test_inventory_delete_pours_into_unsorted_in_one_operation(api, db, printing):
    results = send(
        api,
        create("c1"),
        upsert(printing, 3, ref("c1")),
        upsert(printing, 2),
        op("inventory.delete", inventory=ref("c1")),
    )
    assert [r["outcome"] for r in results] == ["applied"] * 4
    deleted = applied(results[3])["inventory_id"]
    db.expire_all()
    assert db.get(Inventory, deleted) is None
    assert owned(db, unsorted(db), printing) == 5
    # La référence survit au journal mais ne vise plus rien.
    [after] = send(api, upsert(printing, 1, ref("c1")))
    rejected(after, "not_found")


def test_deleting_unsorted_is_a_conflict(api, db):
    [result] = send(api, op("inventory.delete", inventory=by_id(unsorted(db))))
    rejected(result, "conflict")
    assert db.get(Inventory, unsorted(db)) is not None


def test_a_deleted_inventory_is_not_found(api, db):
    [made] = send(api, create("c1"))
    inventory_id = applied(made)["inventory_id"]
    send(api, op("inventory.delete", inventory=by_id(inventory_id)))
    [update] = send(
        api, op("inventory.update", inventory=by_id(inventory_id), data={"notes": "x"})
    )
    rejected(update, "not_found")
    [again] = send(api, op("inventory.delete", inventory=by_id(inventory_id)))
    rejected(again, "not_found")


# --------------------------------------------------------------------------
# stock.*, bundle.deposit : rangement facultatif
# --------------------------------------------------------------------------


def test_a_stock_operation_without_inventory_replays_on_unsorted(api, db, printing):
    """Une file d'avant le lot, rejouée sans changement (A7)."""
    [first] = send(api, upsert(printing, 4))
    resource = applied(first)
    assert resource["inventory_id"] == unsorted(db)
    assert owned(db, unsorted(db), printing) == 4
    [second] = send(api, upsert(printing, 6))  # état complet : remplace
    applied(second)
    assert owned(db, unsorted(db), printing) == 6
    [gone] = send(api, delete_entry(printing))
    assert applied(gone)["inventory_id"] == unsorted(db)
    assert owned(db, unsorted(db), printing) is None


def test_a_deposit_without_inventory_lands_on_unsorted(api, db):
    world = populate_world(db)
    db.commit()
    log_in(api, "joueur@example.com")
    [result] = send(
        api,
        op(
            "bundle.deposit",
            bundle_id=world.bundle.id,
            data={"language_code": "FR", "count": 1},
        ),
    )
    resource = applied(result)
    assert resource["kind"] == "bundle"
    assert resource["inventory_id"] == unsorted(db)
    assert owned(db, unsorted(db), world.printing, "FR") == 2


def test_a_deposit_into_an_inventory_created_in_the_same_batch(api, db):
    world = populate_world(db)
    db.commit()
    log_in(api, "joueur@example.com")
    results = send(
        api,
        create("c1"),
        op(
            "bundle.deposit",
            bundle_id=world.bundle.id,
            data={"language_code": "FR", "inventory": ref("c1")},
        ),
    )
    inventory_id = applied(results[0])["inventory_id"]
    assert applied(results[1])["inventory_id"] == inventory_id
    assert owned(db, inventory_id, world.printing, "FR") == 2
    assert owned(db, unsorted(db), world.printing, "FR") == 0  # inchangée


def test_offline_created_inventory_then_writes_by_reference_in_one_batch(
    api, db, printing
):
    results = send(
        api,
        create("classeur"),
        upsert(printing, 3, ref("classeur")),
        upsert(printing, 1),
        delete_entry(printing, ref("classeur")),
    )
    assert [r["outcome"] for r in results] == ["applied"] * 4
    classeur = applied(results[0])["inventory_id"]
    assert applied(results[1])["inventory_id"] == classeur
    assert applied(results[2])["inventory_id"] == unsorted(db)
    assert applied(results[3])["inventory_id"] == classeur
    assert owned(db, classeur, printing) is None
    assert owned(db, unsorted(db), printing) == 1


def test_a_reference_from_an_earlier_batch_resolves(api, db, printing):
    send(api, create("classeur"))
    [result] = send(api, upsert(printing, 2, ref("classeur")))
    classeur = named(db, "Échanges").id
    assert applied(result)["inventory_id"] == classeur
    assert owned(db, classeur, printing) == 2


def test_an_unknown_reference_is_unresolved_and_a_deleted_id_is_not_found(
    api, db, printing
):
    [unknown] = send(api, upsert(printing, 1, ref("jamais-creee")))
    rejected(unknown, "unresolved_client_ref")
    [missing] = send(api, upsert(printing, 1, by_id(999_999)))
    rejected(missing, "not_found")
    [gone] = send(api, delete_entry(printing, by_id(999_999)))
    rejected(gone, "not_found")
    assert db.scalar(select(func.count()).select_from(CardCopy)) == 0


def test_a_reference_of_another_kind_does_not_resolve(api, printing):
    send(api, op("deck.create", client_ref="d1", data={"name": "Deck"}))
    [result] = send(api, upsert(printing, 1, ref("d1")))
    rejected(result, "unresolved_client_ref")


# --------------------------------------------------------------------------
# stock.transfer
# --------------------------------------------------------------------------


def test_transfer_moves_copies_and_empties_the_source(api, db, printing):
    results = send(
        api,
        create("c1"),
        upsert(printing, 5),
        transfer(printing, by_id(unsorted(db)), ref("c1"), 2),
        transfer(printing, by_id(unsorted(db)), ref("c1"), 3),
    )
    assert [r["outcome"] for r in results] == ["applied"] * 4
    classeur = applied(results[0])["inventory_id"]
    resource = applied(results[2])
    assert resource["kind"] == "card_copy"
    assert resource["inventory_id"] == classeur  # la destination
    assert (resource["card_id"], resource["language_code"]) == (printing.card_id, "EN")
    assert resource["card_set_id"] == printing.card_set_id
    assert owned(db, classeur, printing) == 5
    assert owned(db, unsorted(db), printing) is None  # vidée, supprimée (P5)


def test_transfer_is_a_delta_replay_does_not_count_twice(api, db, printing):
    send(api, create("c1"), upsert(printing, 5))
    move = transfer(printing, by_id(unsorted(db)), ref("c1"), 2)
    [first] = send(api, move)
    [replay] = send(api, move)
    assert (first["outcome"], replay["outcome"]) == ("applied", "replayed")
    assert replay["resource"] == first["resource"]
    assert owned(db, unsorted(db), printing) == 3
    assert owned(db, named(db, "Échanges").id, printing) == 2


def test_transfer_beyond_the_available_is_a_conflict(api, db, printing):
    classeur = named_after(api, db, "c1")
    send(api, upsert(printing, 3))
    # 3 possédés, 2 joués par un deck qui puise dans « Non rangé » : 1 disponible.
    [played_deck] = send(
        api, op("deck.create", client_ref="d", data={"name": "En ligne"})
    )
    applied(played_deck)
    [played] = send(
        api,
        op(
            "deck_card.upsert",
            deck=ref("d"),
            data={
                "card_id": printing.card_id,
                "language_code": "EN",
                "card_set_id": printing.card_set_id,
                "quantity": 2,
            },
        ),
    )
    applied(played)
    [too_many] = send(api, transfer(printing, by_id(unsorted(db)), by_id(classeur), 2))
    rejected(too_many, "conflict")
    assert owned(db, unsorted(db), printing) == 3
    assert owned(db, classeur, printing) is None
    [ok] = send(api, transfer(printing, by_id(unsorted(db)), by_id(classeur), 1))
    applied(ok)
    assert owned(db, classeur, printing) == 1


def named_after(api, db, client_ref) -> int:
    [made] = send(api, create(client_ref))
    return applied(made)["inventory_id"]


def test_transfer_from_a_missing_source_entry_is_not_found(api, db, printing):
    classeur = named_after(api, db, "c1")
    [result] = send(api, transfer(printing, by_id(unsorted(db)), by_id(classeur), 1))
    rejected(result, "not_found")


def test_transfer_to_a_deleted_inventory_is_not_found(api, db, printing):
    classeur = named_after(api, db, "c1")
    send(api, upsert(printing, 2), op("inventory.delete", inventory=by_id(classeur)))
    [result] = send(api, transfer(printing, by_id(unsorted(db)), by_id(classeur), 1))
    rejected(result, "not_found")
    assert owned(db, unsorted(db), printing) == 2


def test_transfer_to_the_same_inventory_after_resolution_is_invalid(api, db, printing):
    classeur = named_after(api, db, "c1")
    send(api, upsert(printing, 2, by_id(classeur)))
    # Un identifiant et une référence qui désignent le même rangement : le schéma
    # ne les compare pas, le service le fait (422 en ligne, `invalid` ici).
    [result] = send(api, transfer(printing, by_id(classeur), ref("c1"), 1))
    rejected(result, "invalid")
    assert owned(db, classeur, printing) == 2


# --------------------------------------------------------------------------
# Journal, idempotence, isolation
# --------------------------------------------------------------------------


def test_the_journal_keeps_the_inventory_of_each_type(api, db, printing):
    results = send(
        api,
        create("c1"),
        upsert(printing, 2, ref("c1")),
        upsert(printing, 2),
        transfer(printing, by_id(unsorted(db)), ref("c1"), 1),
        op("inventory.update", inventory=ref("c1"), data={"notes": "n"}),
        op("inventory.delete", inventory=ref("c1")),
    )
    classeur = applied(results[0])["inventory_id"]
    db.expire_all()
    rows = {
        row.operation_type.value: row
        for row in db.scalars(select(SyncOperation).order_by(SyncOperation.id))
    }
    assert rows["inventory.create"].resource_kind is SyncResourceKind.INVENTORY
    assert rows["inventory.create"].inventory_id == classeur
    assert rows["inventory.create"].client_ref == "c1"
    assert rows["stock.transfer"].resource_kind is SyncResourceKind.CARD_COPY
    assert rows["stock.transfer"].inventory_id == classeur
    assert rows["inventory.update"].inventory_id == classeur
    assert rows["inventory.delete"].inventory_id == classeur
    upserts = [
        r.inventory_id
        for r in db.scalars(
            select(SyncOperation)
            .where(SyncOperation.operation_type == "stock.upsert")
            .order_by(SyncOperation.id)
        )
    ]
    assert upserts == [classeur, unsorted(db)]


def test_a_refusal_is_journaled_without_inventory_and_without_effect(
    api, db, printing
):
    [result] = send(api, upsert(printing, 1, by_id(999_999)))
    rejected(result, "not_found")
    db.expire_all()
    (entry,) = db.scalars(select(SyncOperation)).all()
    assert entry.inventory_id is None and entry.resource_kind is None


@pytest.mark.parametrize("kind", ["create", "update", "delete"])
def test_each_inventory_type_replays_by_operation_id(api, db, kind):
    send(api, create("base", "Base"))
    base = named(db, "Base").id
    operation = {
        "create": create("c2", "Nouveau"),
        "update": op("inventory.update", inventory=by_id(base), data={"notes": "n"}),
        "delete": op("inventory.delete", inventory=by_id(base)),
    }[kind]
    [first] = send(api, operation)
    [again] = send(api, operation)
    assert (first["outcome"], again["outcome"]) == ("applied", "replayed")
    assert again["resource"] == first["resource"]
    key = operation["operation_id"]
    assert db.scalar(select(func.count()).where(SyncOperation.operation_id == key)) == 1


def test_a_replayed_key_with_another_body_is_a_mismatch(api, printing):
    first = transfer(printing, by_id(1), by_id(2), 1)
    send(api, first)
    changed = first | {"data": first["data"] | {"quantity": 2}}
    [result] = send(api, changed)
    rejected(result, "mismatched_replay")


@pytest.fixture
def two_accounts(api_client_factory, db):
    make_account(db, email="a14@example.com", username="a14")
    make_account(db, email="b14@example.com", username="b14")
    a, b = api_client_factory(), api_client_factory()
    log_in(a, "a14@example.com")
    log_in(b, "b14@example.com")
    return a, b


def test_another_accounts_inventory_is_not_found(two_accounts, db):
    a, b = two_accounts
    add_languages(db, "EN")
    printing = make_printing(db, make_card(db))
    db.commit()
    [made] = send(a, create("c1", "Privé"))
    private = applied(made)["inventory_id"]
    for operation in (
        upsert(printing, 1, by_id(private)),
        delete_entry(printing, by_id(private)),
        op("inventory.update", inventory=by_id(private), data={"notes": "x"}),
        op("inventory.delete", inventory=by_id(private)),
        transfer(printing, by_id(private), by_id(private + 1000), 1),
    ):
        rejected(send(b, operation)[0], "not_found")
    # Sa référence n'existe pas pour l'autre compte, et le nom n'est pas lié.
    rejected(send(b, upsert(printing, 1, ref("c1")))[0], "unresolved_client_ref")
    [own] = send(b, create("c1", "Privé"))
    assert applied(own)["inventory_id"] != private
    assert named_by_user(db, "Privé") == 2


def named_by_user(db, name) -> int:
    return db.scalar(select(func.count()).where(Inventory.name == name))


def test_another_accounts_copies_are_untouched(api, db, printing):
    other = make_account(db, email="autre14@example.com", username="autre14")
    other_unsorted = unsorted_inventory_id(db, other.id)
    make_copy(db, db.get(type(printing.card), printing.card_id), "EN", 7,
              printing.card_set_id, user_id=other.id)
    db.commit()
    send(api, upsert(printing, 1), delete_entry(printing))
    assert owned(db, other_unsorted, printing) == 7
