"""Lot 14, étape A1 : le contrat des rangements (`docs/lots/14-inventaires/plan.md`).

Ce que ce fichier fige (A1, A2, A3, A6, A7) :

* les six opérations nouvelles (`/inventaires`, `/inventaires/{id}`,
  `POST /stock/transferts`), sous session, avec les réponses que le client doit
  typer ;
* le rangement **facultatif** des routes de collection : paramètre de requête
  `inventory_id` sur les routes par clé et sur `GET /stock`, `InventoryRef` dans
  `CardCopyCreate` et `BundleDeposit` ; `inventory_id` en lecture dans
  `CardCopyRead` et `DeckRead`, mais pas dans `DeckCreate` ni `DeckUpdate` ;
* les schémas d'entrée et leurs règles (genre réservé, listes fermées de
  pictogrammes et de couleurs, désignation exacte, transfert vers soi-même) ;
* les quatre types `/sync` joints à l'union, `SyncResourceRef.inventory_id`, et
  une opération d'avant le lot dont l'empreinte ne change pas ;
* les gardes provisoires : 501 après la session, la validation et le refus en
  422 d'une référence client en ligne, et 501 de `/sync` avant toute écriture
  pour un lot qui désigne un rangement. Ils sont à retirer à B1 et B2, avec les
  tests `..._is_not_delivered_yet` ;
* « Non rangé » posé par l'inscription et par les chemins existants (stock,
  versement, decks, `/sync`), si bien que tout ce qui existait continue de
  marcher.

La migration est éprouvée dans la section « Lot 14 » de `test_migrations.py`.
"""

from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import func, select

from app.main import app
from app.models import (
    CardCopy,
    Deck,
    Inventory,
    InventoryColor,
    InventoryIcon,
    InventoryKind,
    SyncOperation,
)
from app.models.enums import SyncOperationType, SyncResourceKind
from app.models.inventory import (
    DEFAULT_ICON_BY_KIND,
    DEFAULT_INVENTORY_COLOR,
    UNSORTED_INVENTORY_NAME,
)
from app.schemas.collection import StockTransfer
from app.schemas.inventory import InventoryCreate, InventoryUpdate
from app.schemas.refs import InventoryRef
from app.schemas.sync import StockUpsertOperation, fingerprint
from tests.auth_helpers import log_in, make_account
from tests.helpers import (
    add_languages,
    make_card,
    make_printing,
    unsorted_inventory_id,
)

RECORDED_AT = "2026-11-29T20:00:00+01:00"

INVENTORY_ROUTES = {
    ("get", "/inventaires"): "listInventories",
    ("post", "/inventaires"): "createInventory",
    ("get", "/inventaires/{inventory_id}"): "getInventory",
    ("patch", "/inventaires/{inventory_id}"): "updateInventory",
    ("delete", "/inventaires/{inventory_id}"): "deleteInventory",
}
TRANSFER_ROUTE = ("post", "/stock/transferts")
STOCK_KEY = "/stock/{card_id}/{language_code}/{card_set_id}"


@pytest.fixture
def schema():
    return app.openapi()


@pytest.fixture
def me_api(api, db):
    make_account(db, email="lot14@example.com", username="lot14")
    log_in(api, "lot14@example.com")
    return api


@pytest.fixture
def printing(db):
    add_languages(db, "EN")
    card = make_card(db)
    printing = make_printing(db, card)
    db.commit()
    return printing


def operation(schema, method: str, path: str) -> dict:
    return schema["paths"][path][method]


def ref(name: str) -> dict:
    return {"$ref": f"#/components/schemas/{name}"}


def component(schema, name: str) -> dict:
    return schema["components"]["schemas"][name]


def properties(schema, name: str) -> dict:
    return component(schema, name)["properties"]


def statuses(schema, method: str, path: str) -> set[str]:
    return set(operation(schema, method, path)["responses"])


def nullable_ref(name: str) -> dict:
    return {"anyOf": [ref(name), {"type": "null"}]}


# --- Routes ------------------------------------------------------------------


@pytest.mark.parametrize(
    "method,path",
    [*INVENTORY_ROUTES, TRANSFER_ROUTE],
    ids=[p for _, p in [*INVENTORY_ROUTES, TRANSFER_ROUTE]],
)
def test_each_new_route_is_declared_under_session(schema, method, path):
    declared = operation(schema, method, path)
    expected_id = INVENTORY_ROUTES.get((method, path), "transferStock")
    assert declared["operationId"] == expected_id
    assert declared["security"] == [{"sessionCookie": []}]
    assert "401" in declared["responses"]
    tag = "stock" if path == "/stock/transferts" else "inventaires"
    assert declared["tags"] == [tag]


def test_the_responses_of_each_new_route(schema):
    assert statuses(schema, "get", "/inventaires") == {"200", "401"}
    assert statuses(schema, "post", "/inventaires") == {
        "201", "401", "403", "409", "422",
    }
    path = "/inventaires/{inventory_id}"
    assert statuses(schema, "get", path) == {"200", "401", "404", "422"}
    assert statuses(schema, "patch", path) == {
        "200", "401", "403", "404", "409", "422",
    }
    assert statuses(schema, "delete", path) == {
        "200", "401", "403", "404", "409", "422",
    }
    assert statuses(schema, *TRANSFER_ROUTE) == {
        "200", "401", "403", "404", "409", "422",
    }


def test_the_bodies_and_answers_of_the_new_routes(schema):
    def answer(method, path, status="200"):
        return operation(schema, method, path)["responses"][status]["content"][
            "application/json"
        ]["schema"]

    def body(method, path):
        return operation(schema, method, path)["requestBody"]["content"][
            "application/json"
        ]["schema"]

    path = "/inventaires/{inventory_id}"
    assert answer("get", "/inventaires") == {
        "type": "array",
        "items": ref("InventoryRead"),
        "title": "Response Listinventories",
    }
    assert answer("post", "/inventaires", "201") == ref("InventoryRead")
    assert body("post", "/inventaires") == ref("InventoryCreate")
    assert answer("get", path) == ref("InventoryRead")
    assert answer("patch", path) == ref("InventoryRead")
    assert body("patch", path) == ref("InventoryUpdate")
    assert answer("delete", path) == ref("InventoryDeleteResult")
    assert answer(*TRANSFER_ROUTE) == ref("StockTransferResult")
    assert body(*TRANSFER_ROUTE) == ref("StockTransfer")


def test_the_contract_counts_seventy_seven_operations_on_forty_eight_paths(schema):
    verbs = {"get", "post", "put", "patch", "delete"}
    paths = schema["paths"]
    assert len(paths) == 48
    assert sum(1 for item in paths.values() for verb in item if verb in verbs) == 77


# --- Le rangement facultatif des routes de collection ------------------------


def _query_parameter(schema, method: str, path: str) -> dict:
    (parameter,) = [
        p
        for p in operation(schema, method, path)["parameters"]
        if p["name"] == "inventory_id"
    ]
    return parameter


@pytest.mark.parametrize(
    "method,path",
    [
        ("get", "/stock"),
        ("get", STOCK_KEY),
        ("patch", STOCK_KEY),
        ("delete", STOCK_KEY),
    ],
)
def test_the_stock_routes_take_an_optional_inventory_in_the_query(
    schema, method, path
):
    parameter = _query_parameter(schema, method, path)
    assert parameter["in"] == "query"
    assert parameter["required"] is False
    assert parameter["schema"]["anyOf"][0] == {
        "type": "integer",
        "maximum": 2147483647,
        "minimum": 1,
    }


def test_the_writing_bodies_take_an_optional_inventory_reference(schema):
    for name in ("CardCopyCreate", "BundleDeposit", "StockDeleteOperation"):
        field = properties(schema, name)["inventory"]
        assert field["anyOf"] == [ref("InventoryRef"), {"type": "null"}], name
        assert "inventory" not in component(schema, name).get("required", []), name
    inventory_ref = properties(schema, "InventoryRef")
    assert set(inventory_ref) == {"inventory_id", "client_ref"}


def test_entries_and_decks_expose_their_inventory_only_in_reading(schema):
    assert "inventory_id" in component(schema, "CardCopyRead")["required"]
    assert properties(schema, "DeckRead")["inventory_id"]["anyOf"] == [
        {"type": "integer"},
        {"type": "null"},
    ]
    for name in ("DeckCreate", "DeckUpdate"):
        assert "inventory_id" not in properties(schema, name), name
        assert "inventory" not in properties(schema, name), name


def test_no_inventory_schema_carries_an_owner(schema):
    for name in (
        "InventoryRead",
        "InventoryCreate",
        "InventoryUpdate",
        "InventoryDeleteResult",
        "InventoryRef",
        "StockTransfer",
        "StockTransferResult",
    ):
        assert "user_id" not in properties(schema, name), name


def test_the_read_schema_carries_the_three_counters(schema):
    read = component(schema, "InventoryRead")
    assert set(read["properties"]) == {
        "id", "name", "kind", "icon", "color", "notes",
        "entry_count", "copy_count", "deck_count", "created_at", "updated_at",
    }
    assert {"entry_count", "copy_count", "deck_count"} <= set(read["required"])
    assert set(properties(schema, "InventoryDeleteResult")) == {
        "unsorted_inventory_id", "moved_entries", "moved_copies",
    }
    transfer_result = properties(schema, "StockTransferResult")
    assert transfer_result["source"]["anyOf"] == nullable_ref("CardCopyRead")["anyOf"]
    assert transfer_result["destination"] == ref("CardCopyRead")


# --- Listes fermées ----------------------------------------------------------


def test_the_closed_lists_are_in_the_contract(schema):
    assert component(schema, "InventoryKind")["enum"] == [
        "unsorted", "binder", "box", "drawer", "other",
    ]
    icons = component(schema, "InventoryIcon")["enum"]
    assert len(icons) == len(set(icons)) == 32
    # Réservés : la Collection (`Stack`) et le deck vu comme zone (`Cards`).
    assert "stack" not in icons and "cards" not in icons
    colors = component(schema, "InventoryColor")["enum"]
    assert colors == [
        "neutral", "violet", "blue", "cyan", "green",
        "yellow", "orange", "red", "pink", "brown",
    ]


def test_every_chosen_kind_has_a_default_icon():
    chosen = set(InventoryKind) - {InventoryKind.UNSORTED}
    assert set(DEFAULT_ICON_BY_KIND) == chosen
    assert DEFAULT_INVENTORY_COLOR is InventoryColor.VIOLET


# --- Règles des schémas d'entrée ---------------------------------------------


def test_the_reserved_kind_cannot_be_chosen():
    with pytest.raises(ValidationError, match="réservé"):
        InventoryCreate(name="Mon classeur", kind="unsorted")
    with pytest.raises(ValidationError, match="réservé"):
        InventoryUpdate(kind="unsorted")
    assert InventoryUpdate(notes="Sous le lit").kind is None


def test_a_name_is_trimmed_bounded_and_required():
    assert InventoryCreate(name="  Échanges  ", kind="binder").name == "Échanges"
    with pytest.raises(ValidationError):
        InventoryCreate(name="   ", kind="box")
    with pytest.raises(ValidationError):
        InventoryCreate(name="x" * 81, kind="box")
    assert len(InventoryCreate(name="x" * 80, kind="box").name) == 80


def test_icon_and_color_come_from_the_closed_lists():
    created = InventoryCreate(name="Boîte", kind="box", icon="vault", color="red")
    assert created.icon is InventoryIcon.VAULT
    assert created.color is InventoryColor.RED
    with pytest.raises(ValidationError):
        InventoryCreate(name="Boîte", kind="box", icon="bat")
    with pytest.raises(ValidationError):
        InventoryCreate(name="Boîte", kind="box", color="#ff0000")
    # Facultatifs mais non nullables en modification.
    with pytest.raises(ValidationError):
        InventoryUpdate(icon=None)
    with pytest.raises(ValidationError):
        InventoryUpdate(color=None)


def test_an_inventory_reference_designates_exactly_once():
    assert InventoryRef(inventory_id=3).inventory_id == 3
    assert InventoryRef(client_ref=" abc ").client_ref == "abc"
    with pytest.raises(ValidationError, match="exactement"):
        InventoryRef()
    with pytest.raises(ValidationError, match="exactement"):
        InventoryRef(inventory_id=3, client_ref="abc")


def _transfer(**overrides) -> dict:
    return {
        "source": {"inventory_id": 1},
        "destination": {"inventory_id": 2},
        "card_id": 1,
        "language_code": "EN",
        "card_set_id": 1,
        "quantity": 1,
    } | overrides


def test_a_transfer_moves_at_least_one_copy_between_two_inventories():
    assert StockTransfer(**_transfer()).quantity == 1
    with pytest.raises(ValidationError):
        StockTransfer(**_transfer(quantity=0))
    with pytest.raises(ValidationError, match="même rangement"):
        StockTransfer(**_transfer(destination={"inventory_id": 1}))
    with pytest.raises(ValidationError, match="même rangement"):
        StockTransfer(
            **_transfer(source={"client_ref": "c"}, destination={"client_ref": "c"})
        )


# --- /sync ---------------------------------------------------------------------


def test_the_four_sync_types_are_in_the_union_and_the_enum(schema):
    mapping = component(schema, "SyncRequest")["properties"]["operations"]["items"][
        "discriminator"
    ]["mapping"]
    expected = {
        "inventory.create": "InventoryCreateOperation",
        "inventory.update": "InventoryUpdateOperation",
        "inventory.delete": "InventoryDeleteOperation",
        "stock.transfer": "StockTransferOperation",
    }
    for value, name in expected.items():
        assert mapping[value] == f"#/components/schemas/{name}"
        assert value in component(schema, "SyncOperationType")["enum"]
    assert len(mapping) == 24
    assert "inventory" in component(schema, "SyncResourceKind")["enum"]
    assert "inventory_id" in properties(schema, "SyncResourceRef")
    assert properties(schema, "InventoryCreateOperation")["data"] == ref(
        "InventoryCreate"
    )
    assert properties(schema, "StockTransferOperation")["data"] == ref(
        "StockTransfer"
    )
    assert "client_ref" in component(schema, "InventoryCreateOperation")["required"]


def test_an_operation_saved_before_the_lot_keeps_its_fingerprint():
    """L'empreinte ne lit que les champs fournis : le rangement facultatif
    n'en change pas une opération en file depuis la v1.2.2."""
    body = {
        "type": "stock.upsert",
        "operation_id": "6f0c2d55-7b44-4c7e-9b7f-3a7f1b1b1b1b",
        "recorded_at": RECORDED_AT,
        "data": {"card_id": 1, "language_code": "EN", "card_set_id": 1},
    }
    operation = StockUpsertOperation.model_validate(body)
    dumped = operation.model_dump(mode="json", exclude_unset=True)
    assert dumped["data"] == body["data"]
    assert "inventory" not in dumped["data"]
    # Un `inventory: null` explicite, lui, est une autre requête.
    with_inventory = body | {"data": body["data"] | {"inventory": None}}
    assert fingerprint(operation) != fingerprint(
        StockUpsertOperation.model_validate(with_inventory)
    )


def test_the_journal_accepts_the_lot14_types_and_kind():
    assert {t.value for t in SyncOperationType} >= {
        "inventory.create", "inventory.update", "inventory.delete", "stock.transfer",
    }
    assert len(SyncOperationType) == 24
    assert SyncResourceKind.INVENTORY.value == "inventory"
    assert "inventory_id" in SyncOperation.__table__.c


# --- Gardes provisoires (à retirer à B1 et B2) ---------------------------------

NOT_DELIVERED_B1 = {"detail": "Rangements pas encore livrés (Lot 14, étape B1)."}
NOT_DELIVERED_B2 = {"detail": "Rangements pas encore livrés (Lot 14, étape B2)."}


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("GET", "/inventaires", None),
        ("POST", "/inventaires", {"name": "Échanges", "kind": "binder"}),
        ("GET", "/inventaires/1", None),
        ("PATCH", "/inventaires/1", {"notes": "x"}),
        ("DELETE", "/inventaires/1", None),
        ("POST", "/stock/transferts", _transfer()),
        ("GET", "/stock?inventory_id=1", None),
        ("GET", "/stock/1/EN/1?inventory_id=1", None),
        ("PATCH", "/stock/1/EN/1?inventory_id=1", {"quantity_owned": 2}),
        ("DELETE", "/stock/1/EN/1?inventory_id=1", None),
        (
            "POST",
            "/stock",
            {
                "card_id": 1,
                "language_code": "EN",
                "card_set_id": 1,
                "inventory": {"inventory_id": 1},
            },
        ),
        (
            "POST",
            "/bundles/1/stock",
            {"language_code": "EN", "inventory": {"inventory_id": 1}},
        ),
    ],
)
def test_each_inventory_route_or_parameter_is_not_delivered_yet(
    me_api, method, path, body
):
    response = me_api.request(method, path, json=body)
    assert response.status_code == 501, response.text
    assert response.json() == NOT_DELIVERED_B1


@pytest.mark.parametrize(
    "method,path,body,loc",
    [
        ("POST", "/inventaires", {"name": "Échanges", "kind": "unsorted"}, "body"),
        (
            "POST",
            "/inventaires",
            {"name": "Échanges", "kind": "binder", "icon": "bat"},
            "body",
        ),
        ("PATCH", "/inventaires/0", {"notes": "x"}, "path"),
        ("PATCH", "/inventaires/1", {"color": None}, "body"),
        ("GET", "/stock?inventory_id=0", None, "query"),
        (
            "POST",
            "/stock/transferts",
            _transfer(destination={"inventory_id": 1}),
            "body",
        ),
    ],
)
def test_validation_comes_before_the_guard(me_api, method, path, body, loc):
    response = me_api.request(method, path, json=body)
    assert response.status_code == 422, response.text
    assert response.json()["detail"][0]["loc"][0] == loc


@pytest.mark.parametrize(
    "path,body,loc",
    [
        (
            "/stock",
            {
                "card_id": 1,
                "language_code": "EN",
                "card_set_id": 1,
                "inventory": {"client_ref": "hors-ligne"},
            },
            ["body", "inventory", "client_ref"],
        ),
        (
            "/bundles/1/stock",
            {"language_code": "EN", "inventory": {"client_ref": "hors-ligne"}},
            ["body", "inventory", "client_ref"],
        ),
        (
            "/stock/transferts",
            _transfer(destination={"client_ref": "hors-ligne"}),
            ["body", "destination", "client_ref"],
        ),
    ],
)
def test_a_client_reference_online_is_a_422_before_the_guard(me_api, path, body, loc):
    response = me_api.post(path, json=body)
    assert response.status_code == 422, response.text
    assert response.json()["detail"][0]["loc"] == loc


def _sync(operation: dict) -> dict:
    return {
        "operations": [
            {"operation_id": str(uuid4()), "recorded_at": RECORDED_AT} | operation
        ]
    }


@pytest.mark.parametrize(
    "operation",
    [
        {
            "type": "inventory.create",
            "client_ref": "classeur",
            "data": {"name": "Échanges", "kind": "binder"},
        },
        {"type": "inventory.update", "inventory": {"inventory_id": 1}, "data": {}},
        {"type": "inventory.delete", "inventory": {"client_ref": "classeur"}},
        {"type": "stock.transfer", "data": _transfer()},
        {
            "type": "stock.upsert",
            "data": {
                "card_id": 1,
                "language_code": "EN",
                "card_set_id": 1,
                "inventory": {"inventory_id": 1},
            },
        },
        {
            "type": "stock.delete",
            "card_id": 1,
            "language_code": "EN",
            "card_set_id": 1,
            "inventory": {"client_ref": "classeur"},
        },
        {
            "type": "bundle.deposit",
            "bundle_id": 1,
            "data": {"language_code": "EN", "inventory": {"inventory_id": 1}},
        },
    ],
    ids=lambda op: op["type"],
)
def test_sync_is_not_delivered_yet_for_inventories_and_writes_nothing(
    me_api, db, operation
):
    response = me_api.post("/sync", json=_sync(operation))
    assert response.status_code == 501, response.text
    assert response.json() == NOT_DELIVERED_B2
    assert db.scalar(select(func.count()).select_from(SyncOperation)) == 0


# --- « Non rangé » sous les chemins existants --------------------------------


def test_registration_creates_the_unsorted_inventory(api, db):
    response = api.post(
        "/inscription",
        json={
            "email": "rangee@example.com",
            "username": "rangee",
            "password": "Sup3r-Secret-1!",
        },
    )
    assert response.status_code == 201, response.text
    (inventory,) = db.scalars(select(Inventory)).all()
    assert inventory.name == UNSORTED_INVENTORY_NAME
    assert inventory.kind is InventoryKind.UNSORTED
    assert (inventory.icon, inventory.color) == (None, None)


def test_a_stock_entry_without_inventory_goes_to_unsorted(me_api, db, printing):
    response = me_api.post(
        "/stock",
        json={
            "card_id": printing.card_id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity_owned": 3,
        },
    )
    assert response.status_code == 201, response.text
    unsorted = db.scalar(select(Inventory).where(Inventory.kind == "unsorted"))
    assert response.json()["inventory_id"] == unsorted.id
    listed = me_api.get("/stock").json()
    assert [entry["inventory_id"] for entry in listed] == [unsorted.id]
    path = f"/stock/{printing.card_id}/EN/{printing.card_set_id}"
    assert me_api.get(path).json()["quantity_owned"] == 3


def test_a_deck_draws_from_unsorted_until_it_is_deleted(me_api, db):
    created = me_api.post("/decks", json={"name": "Rangé"}).json()
    unsorted_id = db.scalar(select(Inventory.id).where(Inventory.kind == "unsorted"))
    assert created["inventory_id"] == unsorted_id
    deck_id = created["id"]
    assert me_api.patch(f"/decks/{deck_id}", json={"archived": True}).status_code == 200
    assert me_api.delete(f"/decks/{deck_id}").status_code == 204
    deleted = me_api.get(f"/decks/{deck_id}").json()
    assert deleted["deleted_at"] is not None
    assert deleted["inventory_id"] is None


def test_an_acquisition_from_a_deck_goes_to_its_inventory(me_api, db, printing):
    deck_id = me_api.post("/decks", json={"name": "Acquis"}).json()["id"]
    response = me_api.post(
        f"/decks/{deck_id}/cartes",
        json={
            "card_id": printing.card_id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity": 2,
            "acquired_quantity": 2,
        },
    )
    assert response.status_code == 201, response.text
    deck = db.get(Deck, deck_id)
    (copy,) = db.scalars(select(CardCopy)).all()
    assert copy.inventory_id == deck.inventory_id
    assert copy.quantity_owned == 2


def test_a_sync_batch_from_before_the_lot_still_lands_in_unsorted(
    me_api, db, printing
):
    operation = {
        "type": "stock.upsert",
        "data": {
            "card_id": printing.card_id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity_owned": 4,
        },
    }
    response = me_api.post("/sync", json=_sync(operation))
    assert response.status_code == 200, response.text
    assert response.json()["applied"] == 1
    (copy,) = db.scalars(select(CardCopy)).all()
    assert copy.inventory_id == unsorted_inventory_id(db, copy.user_id)
    assert copy.quantity_owned == 4
