"""Lot 18 (v2.4), étape A1 : changer l'impression d'une ligne de deck.

Le plan du lot (`docs/lots/18-impression-proxy/plan.md`, « Table de cas »)
fixe le contrat de `deck_card.reprint` et de sa route en ligne
(`POST /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}/impression`,
`reprintDeckCard`) : une part de la ligne d'origine, proxies et exemplaires
réels comptés à part, passe d'un bloc sous une autre impression (langue ×
extension). Tout passe, ou rien n'est écrit.

Les tests du contrat passent dès A1. Ceux de la table de cas ont été écrits à A1
contre le stub de `decks.reprint_card` ; le service est celui de l'étape B1.
Chaque cas porte le numéro de la table du plan (N1…, R1…).
"""

from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.main import app
from app.models import Card, CardCategory, CardCopy, Deck, DeckCard
from app.models.enums import SyncOperationType
from app.schemas.collection import DeckCardReprint
from app.schemas.sync import DeckCardReprintOperation, SyncRequest, fingerprint
from app.services import stock
from tests.auth_helpers import make_account
from tests.helpers import (
    add_languages,
    default_user_id,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
    make_legal_deck,
    make_printing,
    unsorted_inventory_id,
)

RECORDED_AT = "2026-12-12T20:00:00+01:00"

ROUTE = "/decks/{deck}/cartes/{card}/{language}/{card_set}/impression"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    unsorted_inventory_id(db)
    db.commit()  # sinon SQLite rend « database is locked » à l'écriture de l'API
    return api


@pytest.fixture
def govern(db):
    """Une carte de bibliothèque sous deux impressions : `old` (une ancienne
    extension) et `new` (la dernière, celle des proxies d'un import)."""
    add_languages(db, "EN", "FR")
    card = make_card(db, "Govern the Unaligned", CardCategory.LIBRARY)
    printings = SimpleNamespace(
        card=card, old=make_printing(db, card), new=make_printing(db, card)
    )
    db.commit()
    return printings


# --------------------------------------------------------------------------
# Opérations et relevés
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


def reprint(
    deck: dict,
    source,
    target,
    *,
    proxies: int = 0,
    real: int = 0,
    source_language: str = "EN",
    target_language: str = "EN",
) -> dict:
    return op(
        "deck_card.reprint",
        deck=deck,
        card_id=source.card_id,
        language_code=source_language,
        card_set_id=source.card_set_id,
        data={
            "language_code": target_language,
            "card_set_id": target.card_set_id,
            "proxy_quantity": proxies,
            "real_quantity": real,
        },
    )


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
    """Une ligne posée en base, comme l'aurait laissée une écriture antérieure."""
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
    """(carte, extension, langue) -> (quantité, proxies), relu en base."""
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


def free(db, printing, language="EN", inventory_id=None) -> int:
    """Exemplaires libres d'une impression dans un rangement (« Non rangé » par
    défaut) : possédés moins joués en réel par les decks qui y puisent."""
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
# Contrat (passe dès A1)
# --------------------------------------------------------------------------


def test_the_type_is_in_the_enum_the_union_and_the_contract():
    assert SyncOperationType("deck_card.reprint") is SyncOperationType.DECK_CARD_REPRINT
    schemas = app.openapi()["components"]["schemas"]
    mapping = schemas["SyncRequest"]["properties"]["operations"]["items"][
        "discriminator"
    ]["mapping"]
    assert mapping["deck_card.reprint"] == (
        "#/components/schemas/DeckCardReprintOperation"
    )
    operation = schemas["DeckCardReprintOperation"]
    assert set(operation["required"]) >= {
        "type",
        "operation_id",
        "recorded_at",
        "deck",
        "card_id",
        "language_code",
        "card_set_id",
        "data",
    }
    assert operation["properties"]["data"] == {
        "$ref": "#/components/schemas/DeckCardReprint"
    }
    assert set(schemas["DeckCardReprint"]["properties"]) == {
        "language_code",
        "card_set_id",
        "proxy_quantity",
        "real_quantity",
    }


def test_the_online_route_reuses_the_payload():
    path = "/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression"
    route = app.openapi()["paths"][path]["post"]
    assert route["operationId"] == "reprintDeckCard"
    body = route["requestBody"]["content"]["application/json"]["schema"]
    assert body == {"$ref": "#/components/schemas/DeckCardReprint"}
    answer = route["responses"]["200"]["content"]["application/json"]["schema"]
    assert answer == {"$ref": "#/components/schemas/DeckCardReprintResult"}
    assert {"401", "403", "404", "409", "422"} <= set(route["responses"])


@pytest.mark.parametrize(
    "data",
    [
        {"language_code": "FR", "card_set_id": 1},
        {"language_code": "FR", "card_set_id": 1, "proxy_quantity": 0},
        {"language_code": "FR", "card_set_id": 1, "proxy_quantity": -1},
        {"language_code": "FR", "card_set_id": 1, "real_quantity": -1},
        {"language_code": "FR", "card_set_id": 0, "proxy_quantity": 1},
        {"language_code": "", "card_set_id": 1, "proxy_quantity": 1},
        {"language_code": "FR", "card_set_id": 1, "proxy_quantity": 1, "extra": 1},
    ],
    ids=["rien", "zero", "proxy-negatif", "reel-negatif", "extension-0", "langue-vide",
         "champ-inconnu"],
)
def test_a_payload_that_moves_nothing_or_is_malformed_is_refused_before_the_service(
    data,
):
    """R14 : refus de schéma, donc 422 de tout le lot par `/sync`, avant toute
    écriture, comme `DeckCardWrite`."""
    with pytest.raises(ValidationError):
        DeckCardReprint.model_validate(data)


def test_a_reprint_carries_its_own_fingerprint():
    """Un delta : deux saisies identiques sous deux clés sont deux opérations,
    et la même clé revenue avec une autre quantité est une collision."""
    body = op(
        "deck_card.reprint",
        deck={"deck_id": 1},
        card_id=1,
        language_code="EN",
        card_set_id=1,
        data={"language_code": "FR", "card_set_id": 2, "proxy_quantity": 1},
    )
    request = SyncRequest.model_validate({"operations": [body]})
    [operation] = request.operations
    assert isinstance(operation, DeckCardReprintOperation)
    more = body | {"data": body["data"] | {"proxy_quantity": 2}}
    assert fingerprint(operation) != fingerprint(
        DeckCardReprintOperation.model_validate(more)
    )


# --------------------------------------------------------------------------
# Table de cas : nominaux (B1)
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "line,moved,after",
    [
        # N1 : une part des proxies
        ((3, 3), {"proxies": 1}, {"old": (2, 2), "new": (1, 1)}),
        # N2 : tous les proxies, la ligne d'origine disparaît
        ((3, 3), {"proxies": 3}, {"new": (3, 3)}),
        # N3 : les proxies d'une ligne mixte, les possédés restent
        ((3, 1), {"proxies": 1}, {"old": (2, 0), "new": (1, 1)}),
    ],
    ids=["N1-partie", "N2-totalite", "N3-ligne-mixte"],
)
def test_proxies_change_printing_freely(api, db, govern, line, moved, after):
    """Les proxies vont sous n'importe quelle impression, sans rien demander à
    la collection (aucune entrée de la nouvelle impression)."""
    own(db, govern.old, line[0] - line[1])
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, *line)
    db.commit()

    results = send(api, reprint(by_id(deck), govern.old, govern.new, **moved))

    assert outcomes(results) == ["applied"]
    expected = {key(getattr(govern, name)): value for name, value in after.items()}
    assert composition(db, deck.id) == expected
    resource = results[0]["resource"]
    assert resource["kind"] == "deck_card"
    touched = (resource["card_id"], resource["card_set_id"], resource["language_code"])
    assert touched == key(govern.new)


def test_a_proxy_changes_language_only(api, db, govern):
    """N4 : même extension, autre langue (FR), sans entrée de collection."""
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.new, 2, 2)
    db.commit()

    results = send(
        api,
        reprint(
            by_id(deck), govern.new, govern.new, proxies=2, target_language="FR"
        ),
    )

    assert outcomes(results) == ["applied"]
    assert composition(db, deck.id) == {key(govern.new, "FR"): (2, 2)}


@pytest.mark.parametrize(
    "real,after",
    [
        (1, {"old": (1, 0), "new": (1, 0)}),  # N5 : une partie des possédés
        (2, {"new": (2, 0)}),  # N6 : tous les possédés
    ],
    ids=["N5-partie", "N6-totalite"],
)
def test_owned_copies_change_printing_and_free_the_old_ones(
    api, db, govern, real, after
):
    own(db, govern.old, 2)
    own(db, govern.new, 2)
    deck = make_deck(db, "Impression")
    put(db, deck, govern.old, 2, 0)
    db.commit()

    results = send(api, reprint(by_id(deck), govern.old, govern.new, real=real))

    assert outcomes(results) == ["applied"]
    expected = {key(getattr(govern, name)): value for name, value in after.items()}
    assert composition(db, deck.id) == expected
    # D6 : les exemplaires libérés redeviennent libres là où le deck puise.
    assert free(db, govern.old) == real
    assert free(db, govern.new) == 2 - real


def test_both_parts_move_in_one_operation(api, db, govern):
    """N7 : le contrat accepte les deux parts à la fois (l'interface en envoie
    une seule)."""
    own(db, govern.old, 2)
    own(db, govern.new, 2)
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 3, 1)
    db.commit()

    results = send(
        api, reprint(by_id(deck), govern.old, govern.new, proxies=1, real=2)
    )

    assert outcomes(results) == ["applied"]
    assert composition(db, deck.id) == {key(govern.new): (3, 1)}
    assert free(db, govern.old) == 2
    assert free(db, govern.new) == 0


@pytest.mark.parametrize(
    "source,existing,moved,merged",
    [
        # N8 : des proxies vers une ligne de possédés
        ((2, 2), (1, 0), {"proxies": 2}, (3, 2)),
        # N9 : un possédé vers une ligne mixte, un libre de plus
        ((1, 0), (2, 1), {"real": 1}, (3, 1)),
    ],
    ids=["N8-proxies", "N9-possedes"],
)
def test_a_printing_already_in_the_deck_merges_keeping_the_parts(
    api, db, govern, source, existing, moved, merged
):
    """D5 : fusion, possédés et proxies gardés séparés ; la ligne d'origine
    vidée disparaît."""
    own(db, govern.old, 2)
    own(db, govern.new, 2)
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, *source)
    put(db, deck, govern.new, *existing)
    db.commit()

    results = send(api, reprint(by_id(deck), govern.old, govern.new, **moved))

    assert outcomes(results) == ["applied"]
    assert composition(db, deck.id) == {key(govern.new): merged}


def test_a_transfer_then_a_reprint_in_one_transaction(api, db, govern):
    """N10 : D3, les exemplaires d'un classeur passent d'abord dans le
    rangement d'où le deck puise (« Non rangé »), dans la même transaction."""
    classeur = binder(api)
    own(db, govern.new, 1)
    own(db, govern.new, 2, inventory_id=classeur)
    own(db, govern.old, 3)
    deck = make_deck(db, "Impression")
    put(db, deck, govern.old, 3, 0)
    db.commit()
    unsorted = unsorted_inventory_id(db)

    results = send(
        api,
        transfer(govern.new, classeur, unsorted, 2),
        reprint(by_id(deck), govern.old, govern.new, real=3),
    )

    assert outcomes(results) == ["applied", "applied"]
    assert composition(db, deck.id) == {key(govern.new): (3, 0)}
    assert free(db, govern.new) == 0
    assert free(db, govern.old) == 3


def test_a_deck_created_earlier_in_the_batch_is_designated_by_reference(
    api, db, govern
):
    """N11 : la ligne et son changement d'impression saisis hors ligne avec le
    deck."""
    ref = str(uuid4())
    results = send(
        api,
        op("deck.create", client_ref=ref, data={"name": "Neuf", "proxy_allowed": True}),
        op(
            "deck_card.upsert",
            deck={"client_ref": ref},
            data={
                "card_id": govern.new.card_id,
                "language_code": "EN",
                "card_set_id": govern.new.card_set_id,
                "quantity": 2,
                "proxy_quantity": 2,
            },
        ),
        reprint({"client_ref": ref}, govern.new, govern.old, proxies=2),
    )

    assert outcomes(results) == ["applied"] * 3
    deck_id = results[0]["resource"]["deck_id"]
    assert composition(db, deck_id) == {key(govern.old): (2, 2)}


@pytest.mark.parametrize("proxies", [0, 1], ids=["complet", "en-preparation"])
def test_a_reprint_changes_neither_the_status_nor_the_proxy_permission(
    api, db, proxies
):
    """N12 : la légalité se compte par carte et le total des proxies ne bouge
    pas : le statut et `proxy_allowed` sont les mêmes avant et après (P12 du
    Lot 17 ne se déclenche jamais)."""
    deck = make_legal_deck(
        db, "Impression", proxy_quantity=proxies, proxy_allowed=bool(proxies)
    )
    library = db.scalars(
        select(DeckCard).where(DeckCard.deck_id == deck.id, DeckCard.quantity == 60)
    ).one()
    card = db.get(Card, library.card_id)
    source = SimpleNamespace(card_id=card.id, card_set_id=library.card_set_id)
    target = make_printing(db, card)
    make_copy(db, card, "EN", quantity_owned=1, card_set_id=target.card_set_id)
    db.commit()
    status = "draft" if proxies else "active"
    assert api.get(f"/decks/{deck.id}").json()["status"] == status

    move = {"proxies": 1} if proxies else {"real": 1}
    results = send(api, reprint(by_id(deck), source, target, **move))

    assert outcomes(results) == ["applied"]
    assert api.get(f"/decks/{deck.id}").json()["status"] == status
    assert proxy_allowed(db, deck.id) is bool(proxies)


def test_a_replayed_reprint_is_not_applied_twice(api, db, govern):
    """N13 : même clé, même corps : `replayed`, rien ne bouge ; même clé,
    autre corps : `mismatched_replay`."""
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 3, 3)
    db.commit()
    first = reprint(by_id(deck), govern.old, govern.new, proxies=1)

    assert outcomes(send(api, first)) == ["applied"]
    assert outcomes(send(api, first)) == ["replayed"]
    changed = first | {"data": first["data"] | {"proxy_quantity": 2}}
    assert outcomes(send(api, changed)) == ["rejected:mismatched_replay"]
    assert composition(db, deck.id) == {
        key(govern.old): (2, 2),
        key(govern.new): (1, 1),
    }


def test_the_online_route_applies_and_answers_both_lines(api, db, govern):
    """N14 : la route en ligne, même service ; `source` nul quand la ligne
    d'origine a été vidée."""
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 3, 3)
    db.commit()
    url = ROUTE.format(
        deck=deck.id, card=govern.old.card_id, language="EN",
        card_set=govern.old.card_set_id,
    )
    body = {"language_code": "EN", "card_set_id": govern.new.card_set_id}

    partial = api.post(url, json=body | {"proxy_quantity": 1})
    assert partial.status_code == 200, partial.text
    assert partial.json()["source"]["quantity"] == 2
    assert partial.json()["target"]["proxy_quantity"] == 1

    whole = api.post(url, json=body | {"proxy_quantity": 2})
    assert whole.status_code == 200, whole.text
    assert whole.json()["source"] is None
    assert whole.json()["target"]["quantity"] == 3


# --------------------------------------------------------------------------
# Table de cas : refus, la ligne d'origine reste intacte (B1)
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "owned_new,rival_takes",
    [(0, 0), (1, 0), (2, 1)],
    ids=["R1-aucune-entree", "R1-un-seul-libre", "R1-pris-par-un-autre-deck"],
)
def test_not_enough_free_copies_of_the_new_printing_refuses_everything(
    api, db, govern, owned_new, rival_takes
):
    own(db, govern.old, 2)
    if owned_new:
        own(db, govern.new, owned_new)
    deck = make_deck(db, "Impression")
    put(db, deck, govern.old, 2, 0)
    if rival_takes:
        rival = make_deck(db, "Rival")
        put(db, rival, govern.new, rival_takes, 0)
    db.commit()

    results = send(api, reprint(by_id(deck), govern.old, govern.new, real=2))

    assert outcomes(results) == ["rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.old): (2, 0)}
    assert free(db, govern.old) == 0


def test_a_refused_transfer_then_a_refused_reprint_leave_the_line_whole(
    api, db, govern
):
    """R2 : les exemplaires du classeur ont disparu avant le rejeu."""
    classeur = binder(api)
    own(db, govern.new, 2, inventory_id=classeur)
    own(db, govern.old, 2)
    deck = make_deck(db, "Impression")
    put(db, deck, govern.old, 2, 0)
    db.commit()
    unsorted = unsorted_inventory_id(db)
    gone = op(
        "stock.delete",
        card_id=govern.new.card_id,
        language_code="EN",
        card_set_id=govern.new.card_set_id,
        inventory={"inventory_id": classeur},
    )

    results = send(
        api,
        gone,
        transfer(govern.new, classeur, unsorted, 2),
        reprint(by_id(deck), govern.old, govern.new, real=2),
    )

    assert outcomes(results)[1:] == ["rejected:not_found", "rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.old): (2, 0)}


def test_an_applied_transfer_then_a_refused_reprint_only_moved_cards(
    api, db, govern
):
    """R3 : un autre deck a pris entre-temps les exemplaires de « Non rangé » ;
    le transfert passe, le changement est refusé : les cartes ont seulement
    changé de rangement (D3)."""
    classeur = binder(api)
    own(db, govern.new, 1)
    own(db, govern.new, 1, inventory_id=classeur)
    own(db, govern.old, 2)
    deck = make_deck(db, "Impression")
    rival = make_deck(db, "Rival")
    put(db, deck, govern.old, 2, 0)
    put(db, rival, govern.new, 1, 0)
    db.commit()
    unsorted = unsorted_inventory_id(db)

    results = send(
        api,
        transfer(govern.new, classeur, unsorted, 1),
        reprint(by_id(deck), govern.old, govern.new, real=2),
    )

    assert outcomes(results) == ["applied", "rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.old): (2, 0)}
    assert free(db, govern.new) == 1
    assert free(db, govern.new, inventory_id=classeur) == 0


@pytest.mark.parametrize(
    "state,code",
    [
        ({"archived_at": datetime(2026, 12, 1, tzinfo=UTC)}, "conflict"),  # R4
        ({"deleted_at": datetime(2026, 12, 1, tzinfo=UTC)}, "conflict"),  # R5
    ],
    ids=["R4-archive", "R5-supprime"],
)
def test_an_archived_or_deleted_deck_refuses_the_reprint(api, db, govern, state, code):
    deck = make_deck(db, "Impression", proxy_allowed=True, **state)
    if "deleted_at" not in state:
        put(db, deck, govern.old, 2, 2)
    db.commit()

    results = send(api, reprint(by_id(deck), govern.old, govern.new, proxies=1))

    assert outcomes(results) == [f"rejected:{code}"]


def test_a_deck_of_another_account_does_not_exist(api, db, govern):
    """R6 : même verdict et même message qu'un identifiant inconnu."""
    other = make_account(db, email="autre@example.com", username="autre")
    theirs = make_deck(db, "Leur deck", proxy_allowed=True, user_id=other.id)
    put(db, theirs, govern.old, 2, 2)
    db.commit()

    foreign = send(api, reprint(by_id(theirs), govern.old, govern.new, proxies=1))
    unknown = send(
        api, reprint({"deck_id": 999_999}, govern.old, govern.new, proxies=1)
    )

    assert outcomes(foreign) == outcomes(unknown) == ["rejected:not_found"]
    assert composition(db, theirs.id) == {key(govern.old): (2, 2)}


def test_an_unresolved_deck_reference_is_refused_as_such(api, db, govern):
    """R7 : la résolution de la référence précède le service (passe dès A1)."""
    results = send(
        api, reprint({"client_ref": str(uuid4())}, govern.old, govern.new, proxies=1)
    )
    assert outcomes(results) == ["rejected:unresolved_client_ref"]


def test_a_missing_source_line_is_not_found(api, db, govern):
    """R8 : la ligne d'origine a été retirée (ou n'a jamais été dans cette
    impression)."""
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.new, 2, 2)
    db.commit()

    results = send(api, reprint(by_id(deck), govern.old, govern.new, proxies=1))

    assert outcomes(results) == ["rejected:not_found"]
    assert composition(db, deck.id) == {key(govern.new): (2, 2)}


@pytest.mark.parametrize(
    "line,moved",
    [
        ((2, 1), {"proxies": 2}),  # plus de proxies que la ligne n'en joue
        ((2, 1), {"real": 2}),  # plus de possédés que la ligne n'en tient
        ((2, 2), {"real": 1}),  # des possédés pris sur une ligne tout en proxy
    ],
    ids=["R9-proxies", "R9-possedes", "R9-tout-proxy"],
)
def test_a_part_the_source_line_no_longer_holds_is_a_conflict(
    api, db, govern, line, moved
):
    own(db, govern.old, 2)
    own(db, govern.new, 2)
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, *line)
    db.commit()

    results = send(api, reprint(by_id(deck), govern.old, govern.new, **moved))

    assert outcomes(results) == ["rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.old): line}


@pytest.mark.parametrize("target_language", ["EN", "en"], ids=["meme", "minuscules"])
def test_the_source_printing_as_target_is_invalid(api, db, govern, target_language):
    """R10 : refus du service après normalisation de la langue, pas du schéma :
    un verdict `invalid`, pas un 422 de tout le lot."""
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 2, 2)
    db.commit()

    results = send(
        api,
        reprint(
            by_id(deck), govern.old, govern.old, proxies=1,
            target_language=target_language,
        ),
    )

    assert outcomes(results) == ["rejected:invalid"]
    assert composition(db, deck.id) == {key(govern.old): (2, 2)}


def test_a_printing_that_does_not_exist_is_not_found(api, db, govern):
    """R11 : la carte n'a pas été imprimée dans cette extension."""
    other = make_card(db, "Deflection", CardCategory.LIBRARY)
    elsewhere = make_printing(db, other)  # une extension où Govern n'est pas
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 2, 2)
    db.commit()
    target = SimpleNamespace(
        card_id=govern.old.card_id, card_set_id=elsewhere.card_set_id
    )

    results = send(api, reprint(by_id(deck), govern.old, target, proxies=1))

    assert outcomes(results) == ["rejected:not_found"]
    assert composition(db, deck.id) == {key(govern.old): (2, 2)}


def test_an_unknown_language_is_not_found(api, db, govern):
    """R12 : une langue absente de la table (le repli sur `XX` est au client)."""
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 2, 2)
    db.commit()

    results = send(
        api,
        reprint(by_id(deck), govern.old, govern.new, proxies=1, target_language="DE"),
    )

    assert outcomes(results) == ["rejected:not_found"]
    assert composition(db, deck.id) == {key(govern.old): (2, 2)}


def test_proxies_toward_a_deck_without_permission_are_a_conflict(api, db, govern):
    """R13 : ne se produit pas tant que les invariants tiennent (une ligne qui
    joue un proxy implique l'autorisation) ; l'état est posé en base pour
    vérifier que le contrôle commun le refuse quand même."""
    deck = make_deck(db, "Impression", proxy_allowed=False)
    put(db, deck, govern.old, 2, 2)
    db.commit()

    results = send(api, reprint(by_id(deck), govern.old, govern.new, proxies=1))

    assert outcomes(results) == ["rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.old): (2, 2)}


def test_a_reprint_that_moves_nothing_fails_the_whole_batch(api, db, govern):
    """R14 : un 422 avant le service, rien n'est appliqué ni journalisé."""
    response = api.post(
        "/sync",
        json={"operations": [reprint({"deck_id": 1}, govern.old, govern.new)]},
    )
    assert response.status_code == 422


# --------------------------------------------------------------------------
# Route en ligne : refus (B1)
# --------------------------------------------------------------------------


def _url(deck: Deck, printing, language="EN") -> str:
    return ROUTE.format(
        deck=deck.id, card=printing.card_id, language=language,
        card_set=printing.card_set_id,
    )


def _body(printing, **fields) -> dict:
    return {
        "language_code": "EN",
        "card_set_id": printing.card_set_id,
        "proxy_quantity": 1,
    } | fields


def test_the_online_route_hides_the_deck_of_another_account(api, db, govern):
    other = make_account(db, email="autre@example.com", username="autre")
    theirs = make_deck(db, "Leur deck", proxy_allowed=True, user_id=other.id)
    put(db, theirs, govern.old, 2, 2)
    db.commit()

    foreign = api.post(_url(theirs, govern.old), json=_body(govern.new))
    unknown = api.post(
        ROUTE.format(
            deck=theirs.id + 1000, card=govern.old.card_id, language="EN",
            card_set=govern.old.card_set_id,
        ),
        json=_body(govern.new),
    )

    assert foreign.status_code == 404
    assert unknown.status_code == 404
    assert foreign.json()["detail"].replace(str(theirs.id), "X") == (
        unknown.json()["detail"].replace(str(theirs.id + 1000), "X")
    )
    assert composition(db, theirs.id) == {key(govern.old): (2, 2)}


def test_the_online_route_refuses_an_archived_deck(api, db, govern):
    deck = make_deck(
        db, "Archivé", proxy_allowed=True, archived_at=datetime.now(UTC)
    )
    put(db, deck, govern.old, 2, 2)
    db.commit()

    response = api.post(_url(deck, govern.old), json=_body(govern.new))

    assert response.status_code == 409
    assert composition(db, deck.id) == {key(govern.old): (2, 2)}


def test_the_online_route_refuses_the_same_printing_with_a_422(api, db, govern):
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 2, 2)
    db.commit()

    response = api.post(
        _url(deck, govern.old), json=_body(govern.old, language_code="en")
    )

    assert response.status_code == 422
    assert composition(db, deck.id) == {key(govern.old): (2, 2)}


def test_the_online_route_refuses_a_foreign_origin(api, db, govern):
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 2, 2)
    db.commit()

    response = api.post(
        _url(deck, govern.old),
        json=_body(govern.new),
        headers={"Origin": "https://ailleurs.example"},
    )

    assert response.status_code == 403
    assert composition(db, deck.id) == {key(govern.old): (2, 2)}


def test_the_online_route_normalises_the_target_language(api, db, govern):
    deck = make_deck(db, "Impression", proxy_allowed=True)
    put(db, deck, govern.old, 2, 2)
    db.commit()

    response = api.post(
        _url(deck, govern.old, "en"), json=_body(govern.old, language_code="fr")
    )

    assert response.status_code == 200, response.text
    assert response.json()["target"]["language_code"] == "FR"
    assert composition(db, deck.id) == {
        key(govern.old): (1, 1),
        key(govern.old, "FR"): (1, 1),
    }
