"""Lot 14b (v2.5), étape A1 : prêts de cartes.

Le plan du lot (`docs/lots/14b-prets/plan.md`, « Décisions de conception
(A1) » et « Table de cas ») fixe le contrat de `/prets` et des quatre types
`/sync` (`loan.create`, `loan.update`, `loan.return`, `loan.delete`), le
prélèvement des cartes prêtées (C5 à C8) et la règle D12 à la saisie (C9,
C10).

Les tests du contrat passent dès A1. Ceux de la table de cas ont été écrits
contre les stubs de `app.services.loans` (en échec attendu strict jusqu'à
l'étape B1, qui a retiré la marque sans changer aucun verdict). Chaque cas porte
le numéro de la table du plan (N1…, R1…).

Étape A2 (D19, D20, C19 à C28 du plan) : une carte empruntée qui sert un deck
et les proxies en championnat. Les cas N14 à N27 et R12 à R20, en fin de
fichier, ont été écrits en échec attendu strict jusqu'à l'étape B2, qui a
retiré la marque ; N22, N24 et N25, qui disent ce qui ne doit **pas** changer,
étaient verts dès A2. Deux verdicts ont changé à B2, sur la réponse de
l'utilisateur du 2026-12-23 (D21, qui remplace C22) : N21 et R19. D22 (pas de
contrôle de D20 pour un tournoi terminé) a ses cas en fin de fichier.

Étape A3 (D23, décidée après la clôture, C30 à C36 du plan) : une carte
empruntée qui sort d'une ligne gardée dans le deck y laisse un proxy, et
l'autorisation part devant. Le client décide de l'échange, le serveur applique
la ligne écrite : ses cas (N28 à N36, R21, table commune
`fixtures/borrowed_swap_cases.json`) sont verts dès A3, sans marque d'échec
attendu, parce qu'aucun code du serveur ne change. Ils fixent ce sur quoi le
client s'appuie.
"""

import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.main import app
from app.models import (
    CardCategory,
    CardCopy,
    Deck,
    DeckCard,
    DeletedDeckCard,
    Loan,
    LoanLine,
    LoanReturn,
)
from app.models.enums import (
    EventTier,
    LoanDirection,
    SyncOperationType,
    SyncResourceKind,
)
from app.schemas.loan import LoanCreate, LoanReturnCreate, LoanUpdate
from app.schemas.play import PlayerRead
from app.schemas.sync import (
    LOT14B_SYNC_OPERATIONS,
    LoanCreateOperation,
    SyncRequest,
    fingerprint,
)
from app.services import loans, players, stock
from tests.helpers import (
    add_languages,
    default_user_id,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
    make_player,
    make_printing,
    unsorted_inventory_id,
)
from tests.test_lot17_proxy_drop import deck_with
from tests.test_lot17_proxy_drop import status as deck_status_of
from tests.test_lot_import_vdb_sync import by_id, drop, own, patch, put
from tests.test_lot_import_vdb_sync import line as deck_line_upsert

RECORDED_AT = "2026-12-17T20:00:00+01:00"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    user_id = default_user_id(db)
    players.get_or_create_me(db, user_id, "defaut")
    unsorted_inventory_id(db)
    db.commit()  # sinon SQLite rend « database is locked » à l'écriture de l'API
    return api


@pytest.fixture
def world(db):
    """Une carte de bibliothèque sous une impression, trois exemplaires dans
    « Non rangé », un deck qui en joue deux en réel, et une amie au carnet."""
    add_languages(db, "EN", "FR")
    card = make_card(db, "Govern the Unaligned", CardCategory.LIBRARY)
    printing = make_printing(db, card)
    make_copy(db, card, "EN", quantity_owned=3, card_set_id=printing.card_set_id)
    deck = make_deck(db, "Ventrue")
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=card.id,
            language_code="EN",
            card_set_id=printing.card_set_id,
            quantity=2,
            proxy_quantity=0,
        )
    )
    db.flush()
    friend = make_player(db, "Léa")
    db.commit()
    return SimpleNamespace(
        printing=printing, card=card, deck_id=deck.id, friend_id=friend.id
    )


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


def outcomes(results: list[dict]) -> list[str]:
    return [
        result["outcome"]
        if result["error"] is None
        else f"{result['outcome']}:{result['error']['code']}"
        for result in results
    ]


def line(world, quantity: int = 1, **source) -> dict:
    return {
        "card_id": world.card.id,
        "language_code": "EN",
        "card_set_id": world.printing.card_set_id,
        "quantity": quantity,
        **source,
    }


def lend(world, *lines: dict, lent_on="2026-12-01", direction="out", **fields):
    return op(
        "loan.create",
        client_ref=str(uuid4()),
        data={
            "direction": direction,
            "player": {"player_id": world.friend_id},
            "lent_on": lent_on,
            "lines": list(lines) or [line(world)],
            **fields,
        },
    )


def give_back(loan_id: int, world, quantity: int, returned_on="2026-12-05", **source):
    return op(
        "loan.return",
        loan={"loan_id": loan_id},
        data={
            "returned_on": returned_on,
            "lines": [
                {
                    "card_id": world.card.id,
                    "language_code": "EN",
                    "card_set_id": world.printing.card_set_id,
                    "quantity": quantity,
                    **source,
                }
            ],
        },
    )


def DECK(world) -> dict:  # noqa: N802 (une désignation, comme `{"deck_id": …}`)
    return {"deck_id": world.deck_id}


def free(db, world, inventory_id=None) -> int:
    """Exemplaires libres de l'impression dans un rangement (« Non rangé » par
    défaut) : possédés moins ce que prennent les decks et, depuis B1, les prêts
    tirés de ce rangement (C5)."""
    db.expire_all()
    user_id = default_user_id(db)
    if inventory_id is None:
        inventory_id = unsorted_inventory_id(db, user_id)
    entry = db.get(
        CardCopy,
        (user_id, inventory_id, world.card.id, "EN", world.printing.card_set_id),
    )
    owned = 0 if entry is None else entry.quantity_owned
    return owned - stock.allocated_real(
        db, user_id, inventory_id, world.card.id, "EN", world.printing.card_set_id
    )


def loan_lines(db, loan_id: int) -> list[tuple]:
    """(quantité, rangement, deck, rendus) de chaque ligne, relu en base."""
    db.expire_all()
    found = db.scalars(
        select(LoanLine).where(LoanLine.loan_id == loan_id).order_by(LoanLine.id)
    )
    return [
        (
            row.quantity,
            row.inventory_id,
            row.deck_id,
            sum(returned.quantity for returned in row.returns),
        )
        for row in found
    ]


def tournament(api, tier: str, start="2026-12-10", end=None) -> int:
    response = api.post(
        "/tournois",
        json={
            "name": "Coupe",
            "start_date": start,
            "end_date": end,
            "event_tier": tier,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def play(api, tournament_id: int, deck_id: int, number: int = 1):
    return api.post(
        "/parties",
        json={
            "played_at": "2026-12-10T14:00:00Z",
            "player_count": 5,
            "tournament": {"tournament_id": tournament_id},
            "round_type": "preliminary",
            "round_number": number,
            "participations": [{"player": {"me": True}, "deck": {"deck_id": deck_id}}],
        },
    )


# --------------------------------------------------------------------------
# Contrat (passe dès A1)
# --------------------------------------------------------------------------


def test_the_four_types_are_in_the_enum_the_union_and_the_contract():
    assert {t.value for t in SyncOperationType} >= {
        "loan.create",
        "loan.update",
        "loan.return",
        "loan.delete",
    }
    assert SyncResourceKind.LOAN.value == "loan"
    assert len(LOT14B_SYNC_OPERATIONS) == 4
    schemas = app.openapi()["components"]["schemas"]
    mapping = schemas["SyncRequest"]["properties"]["operations"]["items"][
        "discriminator"
    ]["mapping"]
    for value, name in {
        "loan.create": "LoanCreateOperation",
        "loan.update": "LoanUpdateOperation",
        "loan.return": "LoanReturnOperation",
        "loan.delete": "LoanDeleteOperation",
    }.items():
        assert mapping[value] == f"#/components/schemas/{name}"
    assert "loan_id" in schemas["SyncResourceRef"]["properties"]
    assert "client_ref" in schemas["LoanCreateOperation"]["required"]


def test_the_six_routes_live_under_prets():
    paths = app.openapi()["paths"]
    assert {
        (verb, path, operation["operationId"])
        for path, item in paths.items()
        if path.startswith("/prets")
        for verb, operation in item.items()
    } == {
        ("get", "/prets", "listLoans"),
        ("post", "/prets", "createLoan"),
        ("get", "/prets/{loan_id}", "getLoan"),
        ("patch", "/prets/{loan_id}", "updateLoan"),
        ("delete", "/prets/{loan_id}", "deleteLoan"),
        ("post", "/prets/{loan_id}/retours", "returnLoan"),
    }
    assert "204" in paths["/prets/{loan_id}"]["delete"]["responses"]


def test_the_player_read_model_counts_loans():
    schema = app.openapi()["components"]["schemas"]["PlayerRead"]
    assert "loan_count" in schema["required"]
    assert PlayerRead.model_fields["loan_count"].default == 0


def test_a_line_read_names_its_source_and_its_returns():
    schema = app.openapi()["components"]["schemas"]["LoanLineRead"]["properties"]
    assert {
        "inventory_id",
        "deck_id",
        "quantity",
        "returned_quantity",
        "returns",
    } <= set(schema)


def test_the_model_ties_a_line_to_the_direction_of_its_loan():
    """C1 : la clé composite (`loan_id`, `user_id`, `direction`)."""
    [fk] = [
        fk
        for fk in LoanLine.__table__.foreign_key_constraints
        if fk.referred_table.name == "loan"
    ]
    assert [c.name for c in fk.columns] == ["loan_id", "user_id", "direction"]
    assert fk.ondelete == "CASCADE"
    assert {c.name for c in LoanReturn.__table__.primary_key} == {
        "loan_line_id",
        "returned_on",
    }
    assert Loan.__table__.c.direction.type.enums == ["out", "in"]


DECK_1 = {"deck_id": 1}
RETURNED = {"returned_on": "2026-12-02", "quantity": 1}
LINE = {"card_id": 1, "language_code": "EN", "card_set_id": 1, "quantity": 2}
LOAN = {
    "direction": "out",
    "player": {"player_id": 2},
    "lent_on": "2026-12-01",
    "lines": [LINE],
}


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (
            {"lines": [LINE | {"inventory": {"inventory_id": 1}, "deck": DECK_1}]},
            "pas des deux",
        ),
        (
            {"direction": "in", "lines": [LINE | {"inventory": {"inventory_id": 1}}]},
            "un emprunt n'a pas de rangement",
        ),
        ({"lines": [LINE, LINE | {"language_code": "en"}]}, "même carte"),
        (
            {
                "lines": [
                    LINE
                    | {
                        "returns": [
                            {"returned_on": "2026-12-02", "quantity": 1},
                            {"returned_on": "2026-12-02", "quantity": 1},
                        ]
                    }
                ]
            },
            "deux retours le même jour",
        ),
        (
            {"lines": [LINE | {"returns": [RETURNED | {"quantity": 3}]}]},
            "on ne rend pas plus",
        ),
        ({"lines": []}, "at least 1"),
    ],
)
def test_r9_the_schema_refuses_what_a_correct_client_never_sends(change, message):
    """R9 : refus du schéma, donc 422 du lot entier par `/sync`."""
    with pytest.raises(ValidationError) as refused:
        LoanCreate.model_validate(LOAN | change)
    assert message in str(refused.value)


def test_a2_a_borrowing_line_may_name_the_deck_it_serves():
    """D19 : `deck` sur une ligne d'emprunt est une forme valide (A2) ; le
    service contrôle le deck et ses proxies (étape B2)."""
    LoanCreate.model_validate(
        LOAN | {"direction": "in", "lines": [LINE, LINE | {"deck": DECK_1}]}
    )
    LoanReturnCreate.model_validate(
        {"returned_on": "2026-12-05", "lines": [LINE | {"deck": DECK_1}]}
    )


def test_a2_the_contract_says_where_a_borrowed_card_goes():
    schemas = app.openapi()["components"]["schemas"]
    deck = schemas["LoanLineWrite"]["properties"]["deck"]["description"]
    assert "D19" in deck and "proxies" in deck
    assert "D19" in schemas["LoanReturnLine"]["properties"]["deck"]["description"]
    assert "D19" in schemas["LoanLineRead"]["properties"]["deck_id"]["description"]
    paths = app.openapi()["paths"]
    assert "D20" in paths["/parties"]["post"]["description"]


def test_r9_the_schema_leaves_dates_to_the_service():
    """Une date prévue ou un retour avant le prêt est une règle du service
    (verdict `invalid` d'une seule opération), pas un refus de forme."""
    LoanCreate.model_validate(
        LOAN
        | {
            "due_on": "2026-11-01",
            "lines": [LINE | {"returns": [RETURNED | {"returned_on": "2026-11-02"}]}],
        }
    )
    LoanReturnCreate.model_validate({"returned_on": "2020-01-01", "lines": [LINE]})


def test_an_update_cannot_change_the_direction():
    with pytest.raises(ValidationError):
        LoanUpdate.model_validate({"direction": "in"})
    for field in ("player", "lent_on", "lines"):
        with pytest.raises(ValidationError):
            LoanUpdate.model_validate({field: None})


def test_an_operation_keeps_its_fingerprint_whatever_the_key_order():
    body = {
        "type": "loan.create",
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
        "client_ref": "pret-1",
        "data": LOAN,
    }
    shuffled = body | {"data": dict(reversed(list(LOAN.items())))}
    assert fingerprint(LoanCreateOperation.model_validate(body)) == fingerprint(
        LoanCreateOperation.model_validate(shuffled)
    )
    SyncRequest.model_validate({"operations": [body]})


def test_r9_a_malformed_loan_fails_the_whole_batch(api):
    response = api.post(
        "/sync",
        json={
            "operations": [
                op("loan.create", client_ref=str(uuid4()), data=LOAN | {"lines": []}),
            ]
        },
    )
    assert response.status_code == 422


def _three_writes(loan: dict) -> list[dict]:
    data = {"returned_on": "2026-12-05", "lines": [LINE]}
    return [
        op("loan.update", loan=loan, data={"notes": "x"}),
        op("loan.return", loan=loan, data=data),
        op("loan.delete", loan=loan),
    ]


def test_an_unresolved_loan_reference_is_refused_before_the_service(api):
    """Une `client_ref` de prêt jamais créée se résout par
    `refs.resolve_loan_id`, avant le service : le verdict tient dès A1."""
    results = send(api, *_three_writes({"client_ref": "jamais-cree"}))
    assert outcomes(results) == ["rejected:unresolved_client_ref"] * 3


def test_r11_an_unknown_loan_is_not_found(api):
    """Un identifiant inconnu passe la résolution ; le service rend 404."""
    results = send(api, *_three_writes({"loan_id": 999999}))
    assert outcomes(results) == ["rejected:not_found"] * 3


def test_the_direction_enum_is_closed():
    assert [d.value for d in LoanDirection] == ["out", "in"]


# --------------------------------------------------------------------------
# Table de cas (étape B1)
# --------------------------------------------------------------------------


def test_n1_a_loan_from_unsorted_takes_free_copies(api, db, world):
    assert free(db, world) == 1
    [created] = send(api, lend(world, line(world, 1)))
    assert outcomes([created]) == ["applied"]
    loan_id = created["resource"]["loan_id"]
    unsorted = unsorted_inventory_id(db)
    assert loan_lines(db, loan_id) == [(1, unsorted, None, 0)]
    assert free(db, world) == 0


def test_n2_a_loan_from_a_deck_keeps_the_copies_in_the_deck(api, db, world):
    """D12 : la ligne du deck garde ses deux exemplaires réels ; le libre de
    « Non rangé » ne bouge pas."""
    [created] = send(api, lend(world, line(world, 1, deck={"deck_id": world.deck_id})))
    assert outcomes([created]) == ["applied"]
    assert loan_lines(db, created["resource"]["loan_id"]) == [
        (1, None, world.deck_id, 0)
    ]
    assert free(db, world) == 1
    db.expire_all()
    [kept] = db.scalars(select(DeckCard).where(DeckCard.deck_id == world.deck_id))
    assert (kept.quantity, kept.proxy_quantity) == (2, 0)


def test_n3_a_borrowed_card_enters_neither_the_stock_nor_a_deck(api, db, world):
    [created] = send(api, lend(world, line(world, 4), direction="in"))
    assert outcomes([created]) == ["applied"]
    assert loan_lines(db, created["resource"]["loan_id"]) == [(4, None, None, 0)]
    assert free(db, world) == 1
    # D13 : ce qu'on m'a prêté ne se prend pas au stock.
    [taken] = send(
        api,
        op(
            "deck_card.upsert",
            deck={"deck_id": world.deck_id},
            data={
                "card_id": world.card.id,
                "language_code": "EN",
                "card_set_id": world.printing.card_set_id,
                "quantity": 4,
                "proxy_quantity": 0,
            },
        ),
    )
    assert outcomes([taken]) == ["rejected:conflict"]


def test_n4_a_loan_names_a_person_created_in_the_same_batch(api, db, world):
    person = op("player.create", client_ref="personne-1", data={"name": "Marc"})
    loan = lend(world, line(world, 1))
    loan["data"]["player"] = {"client_ref": "personne-1"}
    assert outcomes(send(api, person, loan)) == ["applied", "applied"]


def test_n5_a_partial_return_then_the_last_one(api, db, world):
    """D6 : un retour partiel laisse courir la ligne ; le dernier la solde et
    rend ses exemplaires libres."""
    [created] = send(api, lend(world, line(world, 1), line(world, 2, deck=DECK(world))))
    loan_id = created["resource"]["loan_id"]
    partial = give_back(loan_id, world, 1, deck=DECK(world))
    assert outcomes(send(api, partial)) == ["applied"]
    assert loan_lines(db, loan_id) == [
        (1, unsorted_inventory_id(db), None, 0),
        (2, None, world.deck_id, 1),
    ]
    assert free(db, world) == 0
    assert outcomes(send(api, give_back(loan_id, world, 1))) == ["applied"]
    assert free(db, world) == 1
    read = api.get(f"/prets/{loan_id}").json()
    assert [line_["returned_quantity"] for line_ in read["lines"]] == [1, 1]


def test_n6_two_returns_on_the_same_day_add_up(api, db, world):
    [created] = send(api, lend(world, line(world, 2, deck=DECK(world))))
    loan_id = created["resource"]["loan_id"]
    first = give_back(loan_id, world, 1, deck=DECK(world))
    second = give_back(loan_id, world, 1, deck=DECK(world))
    assert outcomes(send(api, first, second)) == ["applied", "applied"]
    returns = api.get(f"/prets/{loan_id}").json()["lines"][0]["returns"]
    assert returns == [{"returned_on": "2026-12-05", "quantity": 2}]


def test_n7_an_update_replaces_the_lines_and_corrects_a_return(api, db, world):
    [created] = send(api, lend(world, line(world, 1)))
    loan_id = created["resource"]["loan_id"]
    send(api, give_back(loan_id, world, 1, returned_on="2026-12-05"))
    corrected = op(
        "loan.update",
        loan={"loan_id": loan_id},
        data={
            "lines": [
                line(world, 1) | {"returns": [RETURNED | {"returned_on": "2026-12-03"}]}
            ]
        },
    )
    assert outcomes(send(api, corrected)) == ["applied"]
    returns = api.get(f"/prets/{loan_id}").json()["lines"][0]["returns"]
    assert returns == [{"returned_on": "2026-12-03", "quantity": 1}]


def test_n8_deleting_a_running_loan_frees_its_copies(api, db, world):
    [created] = send(api, lend(world, line(world, 1)))
    assert free(db, world) == 0
    deleted = op("loan.delete", loan={"loan_id": created["resource"]["loan_id"]})
    assert outcomes(send(api, deleted)) == ["applied"]
    assert free(db, world) == 1


def test_n9_a_replayed_return_counts_once(api, db, world):
    [created] = send(api, lend(world, line(world, 1)))
    loan_id = created["resource"]["loan_id"]
    once = give_back(loan_id, world, 1)
    assert outcomes(send(api, once)) == ["applied"]
    assert outcomes(send(api, once)) == ["replayed"]
    assert loan_lines(db, loan_id)[0][3] == 1


def test_n10_a_deck_line_lowered_under_its_lent_copies_moves_them_to_unsorted(
    api, db, world
):
    """D14, C7 : la ligne passe de 2 à 1 avec 2 prêtés : un prêté reste au
    deck, l'autre passe sur une ligne du même prêt tirée de « Non rangé »."""
    [created] = send(api, lend(world, line(world, 2, deck={"deck_id": world.deck_id})))
    loan_id = created["resource"]["loan_id"]
    lowered = op(
        "deck_card.upsert",
        deck={"deck_id": world.deck_id},
        data={
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": world.printing.card_set_id,
            "quantity": 1,
            "proxy_quantity": 0,
        },
    )
    assert outcomes(send(api, lowered)) == ["applied"]
    assert loan_lines(db, loan_id) == [
        (1, None, world.deck_id, 0),
        (1, unsorted_inventory_id(db), None, 0),
    ]
    assert free(db, world) == 1  # 3 possédés, 1 au deck, 1 prêté depuis le rangement


def test_n11_deleting_the_deck_moves_every_lent_copy_to_unsorted(api, db, world):
    [created] = send(api, lend(world, line(world, 2, deck={"deck_id": world.deck_id})))
    loan_id = created["resource"]["loan_id"]
    # La suppression d'un deck ne se fait que depuis l'archive.
    archived = api.patch(f"/decks/{world.deck_id}", json={"archived": True})
    assert archived.status_code == 200
    assert api.delete(f"/decks/{world.deck_id}").status_code == 204
    assert loan_lines(db, loan_id) == [(2, unsorted_inventory_id(db), None, 0)]
    assert free(db, world) == 1


def test_n12_a_standard_tournament_ignores_lent_cards(api, db, world):
    send(api, lend(world, line(world, 1, deck={"deck_id": world.deck_id})))
    played = play(api, tournament(api, "standard"), world.deck_id)
    assert played.status_code == 201, played.text


def test_n13_a_card_back_on_the_tournament_day_is_back_in_time(api, db, world):
    [created] = send(api, lend(world, line(world, 1, deck={"deck_id": world.deck_id})))
    deck = {"deck": {"deck_id": world.deck_id}}
    send(api, give_back(created["resource"]["loan_id"], world, 1, "2026-12-10", **deck))
    played = play(api, tournament(api, "grand_prix"), world.deck_id)
    assert played.status_code == 201, played.text


def test_r1_a_loan_cannot_take_copies_that_are_not_free(api, db, world):
    [refused] = send(api, lend(world, line(world, 2)))
    assert outcomes([refused]) == ["rejected:conflict"]
    assert free(db, world) == 1


def test_r2_a_deck_cannot_lend_more_than_its_unlent_real_copies(api, db, world):
    deck = {"deck": {"deck_id": world.deck_id}}
    assert outcomes(send(api, lend(world, line(world, 2, **deck)))) == ["applied"]
    assert outcomes(send(api, lend(world, line(world, 1, **deck)))) == [
        "rejected:conflict"
    ]


def test_r3_a_loan_to_me_is_invalid(api, db, world):
    me = players.get_or_create_me(db, default_user_id(db), "defaut")
    loan = lend(world, line(world, 1))
    loan["data"]["player"] = {"player_id": me.id}
    assert outcomes(send(api, loan)) == ["rejected:invalid"]


def test_r4_a_due_date_before_the_loan_is_invalid(api, db, world):
    loan = lend(world, line(world, 1), due_on="2026-11-30")
    assert outcomes(send(api, loan)) == ["rejected:invalid"]


def test_r5_a_return_beyond_what_runs_is_a_conflict(api, db, world):
    [created] = send(api, lend(world, line(world, 1)))
    loan_id = created["resource"]["loan_id"]
    assert outcomes(send(api, give_back(loan_id, world, 2))) == ["rejected:conflict"]
    deck = {"deck": {"deck_id": world.deck_id}}
    assert outcomes(send(api, give_back(loan_id, world, 1, **deck))) == [
        "rejected:not_found"
    ]


def test_r6_the_stock_cannot_drop_under_decks_and_loans(api, db, world):
    send(api, lend(world, line(world, 1)))
    lowered = op(
        "stock.upsert",
        data={
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": world.printing.card_set_id,
            "quantity_owned": 2,
        },
    )
    assert outcomes(send(api, lowered)) == ["rejected:conflict"]


@pytest.mark.parametrize(
    "tier", ["national_championship", "grand_prix", "continental_championship"]
)
def test_r7_a_deck_with_a_running_loan_is_refused_at_a_championship(
    api, db, world, tier
):
    send(api, lend(world, line(world, 1, deck={"deck_id": world.deck_id})))
    played = play(api, tournament(api, tier), world.deck_id)
    assert played.status_code == 409
    assert "carte prêtée" in played.text


def test_r7_raising_the_tier_of_a_played_tournament_is_refused(api, db, world):
    send(api, lend(world, line(world, 1, deck={"deck_id": world.deck_id})))
    tournament_id = tournament(api, "standard")
    assert play(api, tournament_id, world.deck_id).status_code == 201
    raised = api.patch(f"/tournois/{tournament_id}", json={"event_tier": "grand_prix"})
    assert raised.status_code == 409
    assert "carte prêtée" in raised.text


def test_r8_a_loan_cannot_cover_a_recorded_championship_game(api, db, world):
    """D12 à rebours (C10) : la partie de Grand Prix est déjà saisie."""
    assert play(api, tournament(api, "grand_prix"), world.deck_id).status_code == 201
    loan = lend(world, line(world, 1, deck={"deck_id": world.deck_id}))
    assert outcomes(send(api, loan)) == ["rejected:conflict"]
    after = lend(
        world, line(world, 1, deck={"deck_id": world.deck_id}), lent_on="2026-12-11"
    )
    assert outcomes(send(api, after)) == ["applied"]


def test_r10_a_person_with_a_loan_cannot_be_deleted(api, db, world):
    send(api, lend(world, line(world, 1)))
    assert api.get(f"/joueurs/{world.friend_id}").json()["loan_count"] == 1
    assert api.delete(f"/joueurs/{world.friend_id}").status_code == 409


def test_r11_another_accounts_loan_is_not_found(api, db, world, api_client_factory):
    from tests.auth_helpers import log_in, make_account

    [created] = send(api, lend(world, line(world, 1)))
    loan_id = created["resource"]["loan_id"]
    make_account(db, email="autre-pret@example.com", username="autre-pret")
    db.commit()
    other = api_client_factory()
    log_in(other, "autre-pret@example.com")
    assert other.get(f"/prets/{loan_id}").status_code == 404
    assert other.delete(f"/prets/{loan_id}").status_code == 404
    assert outcomes(send(other, op("loan.delete", loan={"loan_id": loan_id}))) == [
        "rejected:not_found"
    ]


# --------------------------------------------------------------------------
# Routes en ligne (B1)
# --------------------------------------------------------------------------

ALIEN = {"Origin": "https://attacker.example"}


def online_body(world, quantity: int = 1, **fields) -> dict:
    return {
        "direction": "out",
        "player": {"player_id": world.friend_id},
        "lent_on": "2026-12-01",
        "lines": [line(world, quantity)],
        **fields,
    }


def online_return(world, quantity: int = 1, returned_on="2026-12-05") -> dict:
    return {
        "returned_on": returned_on,
        "lines": [
            {
                "card_id": world.card.id,
                "language_code": "EN",
                "card_set_id": world.printing.card_set_id,
                "quantity": quantity,
            }
        ],
    }


def test_the_online_routes_create_read_return_and_delete(api, db, world):
    created = api.post("/prets", json=online_body(world, notes="pour le tournoi"))
    assert created.status_code == 201, created.text
    loan = created.json()
    assert loan["lines"][0]["card"]["name"] == "Govern the Unaligned"
    assert loan["lines"][0]["inventory_id"] == unsorted_inventory_id(db)
    assert api.get(f"/prets/{loan['id']}").json() == loan
    assert [row["id"] for row in api.get("/prets").json()] == [loan["id"]]

    patched = api.patch(
        f"/prets/{loan['id']}", json={"due_on": "2026-12-20", "notes": None}
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["due_on"] == "2026-12-20"
    assert patched.json()["notes"] is None

    returned = api.post(f"/prets/{loan['id']}/retours", json=online_return(world))
    assert returned.status_code == 200, returned.text
    assert returned.json()["lines"][0]["returned_quantity"] == 1
    assert api.delete(f"/prets/{loan['id']}").status_code == 204
    assert api.get(f"/prets/{loan['id']}").status_code == 404


def test_an_online_write_from_a_foreign_origin_is_refused(api, db, world):
    loan_id = api.post("/prets", json=online_body(world)).json()["id"]
    refused = [
        api.post("/prets", json=online_body(world), headers=ALIEN),
        api.patch(f"/prets/{loan_id}", json={"notes": "x"}, headers=ALIEN),
        api.post(
            f"/prets/{loan_id}/retours", json=online_return(world), headers=ALIEN
        ),
        api.delete(f"/prets/{loan_id}", headers=ALIEN),
    ]
    assert [response.status_code for response in refused] == [403] * 4
    assert api.get(f"/prets/{loan_id}").json()["notes"] is None


def test_the_online_routes_refuse_what_a_correct_client_never_sends(api, db, world):
    me = players.get_or_create_me(db, default_user_id(db), "defaut")
    to_me = api.post(
        "/prets", json=online_body(world) | {"player": {"player_id": me.id}}
    )
    assert to_me.status_code == 422
    by_ref = api.post(
        "/prets", json=online_body(world) | {"player": {"client_ref": "marc"}}
    )
    assert by_ref.status_code == 422
    early = api.post("/prets", json=online_body(world, due_on="2026-11-30"))
    assert early.status_code == 422
    loan_id = api.post("/prets", json=online_body(world)).json()["id"]
    too_early = api.post(
        f"/prets/{loan_id}/retours", json=online_return(world, returned_on="2026-11-01")
    )
    assert too_early.status_code == 422
    too_many = api.post(f"/prets/{loan_id}/retours", json=online_return(world, 3))
    assert too_many.status_code == 409
    assert api.post("/prets", json=online_body(world, 3)).status_code == 409


def test_the_online_routes_of_another_account_answer_404(
    api, db, world, api_client_factory
):
    from tests.auth_helpers import log_in, make_account

    loan_id = api.post("/prets", json=online_body(world)).json()["id"]
    unknown = loan_id + 1000
    make_account(db, email="autre-ligne@example.com", username="autre-ligne")
    db.commit()
    other = api_client_factory()
    log_in(other, "autre-ligne@example.com")

    def answers(ident: int) -> list[int]:
        return [
            other.get(f"/prets/{ident}").status_code,
            other.patch(f"/prets/{ident}", json={"notes": "x"}).status_code,
            other.post(
                f"/prets/{ident}/retours", json=online_return(world)
            ).status_code,
            other.delete(f"/prets/{ident}").status_code,
        ]

    assert answers(loan_id) == answers(unknown) == [404] * 4
    # Le message ne dit que l'identifiant demandé : rien ne distingue le prêt
    # d'un autre compte d'un prêt qui n'existe pas.
    assert other.get(f"/prets/{loan_id}").json()["detail"] == (
        f"Prêt {loan_id} introuvable."
    )
    assert other.get("/prets").json() == []
    assert api.get(f"/prets/{loan_id}").status_code == 200


def test_another_accounts_person_or_source_is_not_found(
    api, db, world, api_client_factory
):
    from tests.auth_helpers import log_in, make_account

    make_account(db, email="autre-source@example.com", username="autre-source")
    db.commit()
    other = api_client_factory()
    log_in(other, "autre-source@example.com")
    # Le compte voisin désigne la personne et le deck du premier : 404.
    foreign_person = other.post("/prets", json=online_body(world))
    assert foreign_person.status_code == 404
    mine = online_body(world)["lines"][0] | {"deck": {"deck_id": world.deck_id}}
    foreign_deck = other.post("/prets", json=online_body(world) | {"lines": [mine]})
    assert foreign_deck.status_code == 404


def test_the_list_puts_running_before_returned_and_loans_before_borrowings(
    api, db, world
):
    first = api.post("/prets", json=online_body(world, lent_on="2026-12-02")).json()
    api.post(f"/prets/{first['id']}/retours", json=online_return(world))
    second = api.post("/prets", json=online_body(world, lent_on="2026-12-01")).json()
    borrowed = api.post(
        "/prets", json=online_body(world, 2, direction="in", lent_on="2026-12-09")
    ).json()
    listed = [row["id"] for row in api.get("/prets").json()]
    assert listed == [second["id"], first["id"], borrowed["id"]]


def test_a_deleted_deck_cannot_lend_and_a_missing_source_is_not_found(api, db, world):
    archived = api.patch(f"/decks/{world.deck_id}", json={"archived": True})
    assert archived.status_code == 200
    # Un deck archivé peut prêter (C6).
    lent = line(world, 1, deck={"deck_id": world.deck_id})
    body = online_body(world)
    assert api.post("/prets", json=body | {"lines": [lent]}).status_code == 201
    other_deck = line(world, 1, deck={"deck_id": 999_999})
    assert api.post("/prets", json=body | {"lines": [other_deck]}).status_code == 404
    gone = line(world, 1, inventory={"inventory_id": 999_999})
    assert api.post("/prets", json=body | {"lines": [gone]}).status_code == 404


# --------------------------------------------------------------------------
# D14, rangements, D12 au rejeu, export (B1)
# --------------------------------------------------------------------------


@pytest.fixture
def second_printing(db, world):
    """Une seconde impression de la même carte, avec deux exemplaires en
    « Non rangé »."""
    printing = make_printing(db, world.card)
    make_copy(db, world.card, "EN", quantity_owned=2, card_set_id=printing.card_set_id)
    db.commit()
    return printing


def lent_lines(api, loan_id: int) -> list[tuple]:
    lines = api.get(f"/prets/{loan_id}").json()["lines"]
    return [
        (row["card_set_id"], row["quantity"], row["inventory_id"], row["deck_id"])
        for row in lines
    ]


def test_n10_reprinting_a_lent_deck_line_moves_the_surplus(
    api, db, world, second_printing
):
    """D14 depuis `reprint_card` : la ligne passe de 2 à 1 sous l'ancienne
    impression, un exemplaire prêté passe sur « Non rangé » dans l'ancienne."""
    loan_id = api.post(
        "/prets",
        json=online_body(world) | {"lines": [line(world, 2, deck=DECK(world))]},
    ).json()["id"]
    moved = api.post(
        f"/decks/{world.deck_id}/cartes/{world.card.id}/EN/"
        f"{world.printing.card_set_id}/impression",
        json={
            "language_code": "EN",
            "card_set_id": second_printing.card_set_id,
            "proxy_quantity": 0,
            "real_quantity": 1,
        },
    )
    assert moved.status_code == 200, moved.text
    unsorted = unsorted_inventory_id(db)
    set_id = world.printing.card_set_id
    assert lent_lines(api, loan_id) == [
        (set_id, 1, None, world.deck_id),
        (set_id, 1, unsorted, None),
    ]
    assert free(db, world) == 1


def test_n10_removing_the_deck_line_moves_every_lent_copy(api, db, world):
    loan_id = api.post(
        "/prets",
        json=online_body(world) | {"lines": [line(world, 2, deck=DECK(world))]},
    ).json()["id"]
    removed = api.delete(
        f"/decks/{world.deck_id}/cartes/{world.card.id}/EN/"
        f"{world.printing.card_set_id}"
    )
    assert removed.status_code == 204, removed.text
    assert lent_lines(api, loan_id) == [
        (world.printing.card_set_id, 2, unsorted_inventory_id(db), None)
    ]
    assert free(db, world) == 1


def test_n10_the_most_recent_loans_yield_first_and_returns_stay_put(api, db, world):
    older = api.post(
        "/prets",
        json=online_body(world, lent_on="2026-12-01")
        | {"lines": [line(world, 1, deck=DECK(world))]},
    ).json()["id"]
    newer = api.post(
        "/prets",
        json=online_body(world, lent_on="2026-12-03")
        | {"lines": [line(world, 1, deck=DECK(world))]},
    ).json()["id"]
    lowered = api.patch(
        f"/decks/{world.deck_id}/cartes/{world.card.id}/EN/"
        f"{world.printing.card_set_id}",
        json={"quantity": 1},
    )
    assert lowered.status_code == 200, lowered.text
    set_id = world.printing.card_set_id
    assert lent_lines(api, older) == [(set_id, 1, None, world.deck_id)]
    assert lent_lines(api, newer) == [(set_id, 1, unsorted_inventory_id(db), None)]


def test_a_returned_part_stays_on_the_deck_line_when_the_rest_moves(api, db, world):
    loan_id = api.post(
        "/prets",
        json=online_body(world) | {"lines": [line(world, 2, deck=DECK(world))]},
    ).json()["id"]
    on_deck = online_return(world)
    on_deck["lines"][0]["deck"] = DECK(world)
    api.post(f"/prets/{loan_id}/retours", json=on_deck)
    api.delete(
        f"/decks/{world.deck_id}/cartes/{world.card.id}/EN/"
        f"{world.printing.card_set_id}"
    )
    read = api.get(f"/prets/{loan_id}").json()["lines"]
    by_source = {row["deck_id"]: row for row in read}
    # La ligne d'origine garde son exemplaire rendu ; l'autre part l'a quittée.
    assert by_source[world.deck_id]["quantity"] == 1
    assert by_source[world.deck_id]["returned_quantity"] == 1
    assert by_source[None]["quantity"] == 1
    assert by_source[None]["returned_quantity"] == 0


def test_deleting_an_inventory_moves_its_lent_lines_to_unsorted(api, db, world):
    created = api.post(
        "/inventaires", json={"name": "Classeur", "kind": "binder"}
    ).json()
    binder = created["id"]
    more = op(
        "stock.upsert",
        data={
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": world.printing.card_set_id,
            "quantity_owned": 5,
        },
    )
    assert outcomes(send(api, more)) == ["applied"]
    moved = api.post(
        "/stock/transferts",
        json={
            "source": {"inventory_id": unsorted_inventory_id(db)},
            "destination": {"inventory_id": binder},
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": world.printing.card_set_id,
            "quantity": 1,
        },
    )
    assert moved.status_code in (200, 201), moved.text
    from_binder = line(world, 1, inventory={"inventory_id": binder})
    from_unsorted = line(world, 1)
    loan_id = api.post(
        "/prets",
        json=online_body(world) | {"lines": [from_binder, from_unsorted]},
    ).json()["id"]
    from_binder_back = online_return(world, returned_on="2026-12-04")
    from_binder_back["lines"][0]["inventory"] = {"inventory_id": binder}
    api.post(f"/prets/{loan_id}/retours", json=from_binder_back)
    assert api.delete(f"/inventaires/{binder}").status_code == 200
    unsorted = unsorted_inventory_id(db)
    read = api.get(f"/prets/{loan_id}").json()["lines"]
    # Les deux lignes se fondent en une, quantités et retours additionnés.
    assert len(read) == 1
    assert (read[0]["inventory_id"], read[0]["quantity"]) == (unsorted, 2)
    assert read[0]["returns"] == [{"returned_on": "2026-12-04", "quantity": 1}]
    assert free(db, world) == 2  # 5 possédés, 2 au deck, 1 encore prêté


def test_deleting_an_inventory_keeps_a_lent_line_without_twin(api, db, world):
    box = api.post("/inventaires", json={"name": "Boîte", "kind": "box"})
    binder = box.json()["id"]
    api.post(
        "/stock/transferts",
        json={
            "source": {"inventory_id": unsorted_inventory_id(db)},
            "destination": {"inventory_id": binder},
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": world.printing.card_set_id,
            "quantity": 1,
        },
    )
    loan_id = api.post(
        "/prets",
        json=online_body(world)
        | {"lines": [line(world, 1, inventory={"inventory_id": binder})]},
    ).json()["id"]
    assert api.delete(f"/inventaires/{binder}").status_code == 200
    assert lent_lines(api, loan_id) == [
        (world.printing.card_set_id, 1, unsorted_inventory_id(db), None)
    ]


def sync_game(world, tournament_id: int) -> dict:
    return op(
        "game.create",
        client_ref=str(uuid4()),
        data={
            "played_at": "2026-12-10T14:00:00Z",
            "player_count": 5,
            "tournament": {"tournament_id": tournament_id},
            "round_type": "preliminary",
            "round_number": 1,
            "participations": [
                {"player": {"me": True}, "deck": {"deck_id": world.deck_id}}
            ],
        },
    )


def test_d12_is_judged_again_when_a_game_is_replayed_by_sync(api, db, world):
    send(api, lend(world, line(world, 1, deck=DECK(world))))
    grand_prix = tournament(api, "grand_prix")
    standard = tournament(api, "standard")
    refused = send(api, sync_game(world, grand_prix))
    assert outcomes(refused) == ["rejected:conflict"]
    assert "carte prêtée" in refused[0]["error"]["message"]
    assert outcomes(send(api, sync_game(world, standard))) == ["applied"]


def test_d12_is_judged_when_a_synced_tournament_changes_tier_or_dates(api, db, world):
    send(api, lend(world, line(world, 1, deck=DECK(world))))
    tournament_id = tournament(api, "standard")
    assert play(api, tournament_id, world.deck_id).status_code == 201
    raise_tier = op(
        "tournament.update",
        tournament={"tournament_id": tournament_id},
        data={"event_tier": "continental_championship"},
    )
    assert outcomes(send(api, raise_tier)) == ["rejected:conflict"]
    # Un tournoi qui n'est pas de championnat ne change rien aux dates.
    moved = op(
        "tournament.update",
        tournament={"tournament_id": tournament_id},
        data={"start_date": "2026-12-11"},
    )
    assert outcomes(send(api, moved)) == ["applied"]


def test_d12_judges_the_whole_tournament_not_the_day_of_the_game(api, db, world):
    """D15 : une carte rendue le second jour d'un tournoi de deux jours."""
    [created] = send(api, lend(world, line(world, 1, deck=DECK(world))))
    loan_id = created["resource"]["loan_id"]
    send(api, give_back(loan_id, world, 1, "2026-12-11", deck=DECK(world)))
    two_days = tournament(api, "grand_prix", start="2026-12-10", end="2026-12-11")
    assert play(api, two_days, world.deck_id).status_code == 409
    one_day = tournament(api, "grand_prix", start="2026-12-11")
    assert play(api, one_day, world.deck_id).status_code == 201


def test_d12_ignores_a_deck_played_by_an_opponent(api, db, world):
    """D16 : seul le deck de ma ligne est contrôlé."""
    send(api, lend(world, line(world, 1, deck=DECK(world))))
    other = make_deck(db, "Brujah")
    db.commit()
    response = api.post(
        "/parties",
        json={
            "played_at": "2026-12-10T14:00:00Z",
            "player_count": 5,
            "tournament": {"tournament_id": tournament(api, "grand_prix")},
            "round_type": "preliminary",
            "round_number": 1,
            "participations": [
                {"player": {"me": True}, "deck": {"deck_id": other.id}},
                {"player": {"player_id": world.friend_id}, "deck": DECK(world)},
            ],
        },
    )
    assert response.status_code == 201, response.text


def test_an_update_that_lengthens_a_loan_over_a_recorded_game_is_refused(
    api, db, world
):
    played = play(api, tournament(api, "grand_prix"), world.deck_id)
    assert played.status_code == 201
    [created] = send(
        api, lend(world, line(world, 1, deck=DECK(world)), lent_on="2026-12-11")
    )
    loan_id = created["resource"]["loan_id"]
    earlier = op(
        "loan.update", loan={"loan_id": loan_id}, data={"lent_on": "2026-12-09"}
    )
    assert outcomes(send(api, earlier)) == ["rejected:conflict"]
    assert api.get(f"/prets/{loan_id}").json()["lent_on"] == "2026-12-11"
    same_day_return = op(
        "loan.update",
        loan={"loan_id": loan_id},
        data={
            "lent_on": "2026-12-09",
            "lines": [
                line(world, 1, deck=DECK(world))
                | {"returns": [{"returned_on": "2026-12-10", "quantity": 1}]}
            ],
        },
    )
    assert outcomes(send(api, same_day_return)) == ["applied"]


def test_an_update_checks_the_draw_without_counting_what_the_loan_took(api, db, world):
    [created] = send(api, lend(world, line(world, 1)))
    loan_id = created["resource"]["loan_id"]
    # Le prêt prend déjà l'unique libre : le garder à l'identique passe,
    # en prendre deux de plus non.
    ref = {"loan_id": loan_id}
    same = op("loan.update", loan=ref, data={"lines": [line(world, 1)]})
    assert outcomes(send(api, same)) == ["applied"]
    more = op("loan.update", loan=ref, data={"lines": [line(world, 2)]})
    assert outcomes(send(api, more)) == ["rejected:conflict"]
    assert loan_lines(db, loan_id)[0][0] == 1
    to_me = op(
        "loan.update",
        loan={"loan_id": loan_id},
        data={"player": {"player_id": players.get_me(db, default_user_id(db)).id}},
    )
    assert outcomes(send(api, to_me)) == ["rejected:invalid"]
    early = op("loan.update", loan={"loan_id": loan_id}, data={"due_on": "2026-11-01"})
    assert outcomes(send(api, early)) == ["rejected:invalid"]


def test_the_player_read_counts_loans_and_the_list_agrees(api, db, world):
    send(api, lend(world, line(world, 1)))
    listed = {row["id"]: row["loan_count"] for row in api.get("/joueurs").json()}
    assert listed[world.friend_id] == 1
    assert api.get(f"/joueurs/{world.friend_id}").json()["loan_count"] == 1
    me = players.get_me(db, default_user_id(db))
    assert listed[me.id] == 0


def test_the_export_carries_loans_with_their_lines_and_returns(api, db, world):
    lines = [line(world, 1), line(world, 2, deck=DECK(world))]
    [created] = send(api, lend(world, *lines, due_on="2026-12-20"))
    send(api, give_back(created["resource"]["loan_id"], world, 1, deck=DECK(world)))
    exported = api.get("/moi/export").json()
    assert exported["format_version"] == 5
    [loan] = exported["loans"]
    assert loan["direction"] == "out"
    assert loan["due_on"] == "2026-12-20"
    by_source = {(row["inventory"], row["deck_id"]): row for row in loan["lines"]}
    assert by_source[("Non rangé", None)]["quantity"] == 1
    deck_line = by_source[(None, world.deck_id)]
    assert deck_line["returns"] == [{"returned_on": "2026-12-05", "quantity": 1}]
    assert "user_id" not in api.get("/moi/export").text


# --------------------------------------------------------------------------
# Étape A2 : emprunt qui sert un deck (D19) et proxies en championnat (D20)
# --------------------------------------------------------------------------
#
# Table de cas N14 à N27 et R12 à R20 du plan (C19 à C28). Départ commun, sauf
# mention : celui de B1, le deck autorisant les proxies et jouant un troisième
# exemplaire en proxy, ligne (3, 1) : deux réels pris à « Non rangé », un
# libre.


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    """Le jour UTC du serveur (D22) : le 10 décembre 2026, premier jour des
    tournois de ce fichier. Un tournoi dont le dernier jour est avant cette date
    est terminé, et D20 ne le contrôle pas."""
    monkeypatch.setattr(loans, "_today", lambda: date(2026, 12, 10))


@pytest.fixture
def proxied(db, world):
    """Le départ commun, avec une ligne de deck (3, 1) qui autorise les
    proxies."""
    db.expire_all()
    db.get(Deck, world.deck_id).proxy_allowed = True
    deck_line = db.get(
        DeckCard, (world.deck_id, world.card.id, "EN", world.printing.card_set_id)
    )
    deck_line.quantity, deck_line.proxy_quantity = 3, 1
    db.commit()
    return world


def deck_line_of(db, world) -> tuple[int, int] | None:
    """(quantité, proxies) de la ligne du deck, relue en base."""
    db.expire_all()
    found = db.get(
        DeckCard, (world.deck_id, world.card.id, "EN", world.printing.card_set_id)
    )
    return None if found is None else (found.quantity, found.proxy_quantity)


def borrow(world, *lines: dict, lent_on="2026-12-01", **fields) -> dict:
    return lend(world, *lines, lent_on=lent_on, direction="in", **fields)


def served(world, quantity: int = 1) -> dict:
    """Une ligne d'emprunt qui sert le deck (D19)."""
    return line(world, quantity, deck=DECK(world))


def upsert_deck_line(world, quantity: int, proxy_quantity: int) -> dict:
    return op(
        "deck_card.upsert",
        deck=DECK(world),
        data={
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": world.printing.card_set_id,
            "quantity": quantity,
            "proxy_quantity": proxy_quantity,
        },
    )


def allows_proxies(db, deck_id: int) -> bool:
    db.expire_all()
    return db.get(Deck, deck_id).proxy_allowed


def borrowed_into_deck(api, db, world, quantity: int = 1, **fields) -> int:
    [created] = send(api, borrow(world, served(world, quantity), **fields))
    assert outcomes([created]) == ["applied"]
    return created["resource"]["loan_id"]


def test_n14_a_borrowed_card_takes_the_place_of_a_proxy(api, db, proxied):
    loan_id = borrowed_into_deck(api, db, proxied)
    assert loan_lines(db, loan_id) == [(1, None, proxied.deck_id, 0)]
    assert deck_line_of(db, proxied) == (3, 0)
    # La carte empruntée ne prend rien à la collection (C20).
    assert free(db, proxied) == 1


def test_n15_returning_from_the_deck_line_puts_the_proxy_back(api, db, proxied):
    loan_id = borrowed_into_deck(api, db, proxied)
    results = send(api, give_back(loan_id, proxied, 1, deck=DECK(proxied)))
    assert outcomes(results) == ["applied"]
    assert loan_lines(db, loan_id) == [(1, None, proxied.deck_id, 1)]
    assert deck_line_of(db, proxied) == (3, 1)
    assert allows_proxies(db, proxied.deck_id) is True
    assert free(db, proxied) == 1


def test_n16_deleting_the_borrowing_puts_the_proxy_back(api, db, proxied):
    loan_id = borrowed_into_deck(api, db, proxied)
    assert outcomes(send(api, op("loan.delete", loan={"loan_id": loan_id}))) == [
        "applied"
    ]
    assert deck_line_of(db, proxied) == (3, 1)


def test_n17_an_update_puts_a_running_borrowing_into_the_deck(api, db, proxied):
    [created] = send(api, borrow(proxied, line(proxied, 2)))
    loan_id = created["resource"]["loan_id"]
    assert deck_line_of(db, proxied) == (3, 1)
    split = op(
        "loan.update",
        loan={"loan_id": loan_id},
        data={"lines": [line(proxied, 1), served(proxied, 1)]},
    )
    assert outcomes(send(api, split)) == ["applied"]
    assert deck_line_of(db, proxied) == (3, 0)
    # Et l'inverse : sorti du deck sans être rendu, le proxy revient.
    back = op(
        "loan.update", loan={"loan_id": loan_id}, data={"lines": [line(proxied, 2)]}
    )
    assert outcomes(send(api, back)) == ["applied"]
    assert deck_line_of(db, proxied) == (3, 1)


def test_n18_a_deck_line_lowered_under_its_borrowed_copies_lets_them_go(
    api, db, proxied
):
    """C23 : la ligne passe tout en proxy ; l'emprunt reste en cours, sans deck."""
    loan_id = borrowed_into_deck(api, db, proxied)
    assert outcomes(send(api, upsert_deck_line(proxied, 3, 3))) == ["applied"]
    assert deck_line_of(db, proxied) == (3, 3)
    assert loan_lines(db, loan_id) == [(1, None, None, 0)]


def test_n19_borrowed_copies_keep_their_place_before_lent_ones(api, db, proxied):
    """C23 : une ligne (3, 0) qui tient un emprunté et a prêté un possédé
    descend à (1, 0) : l'emprunté reste, le prêté passe sur « Non rangé »."""
    borrowed_id = borrowed_into_deck(api, db, proxied)
    [lent] = send(api, lend(proxied, line(proxied, 1, deck=DECK(proxied))))
    assert outcomes([lent]) == ["applied"]
    assert outcomes(send(api, upsert_deck_line(proxied, 1, 0))) == ["applied"]
    assert loan_lines(db, borrowed_id) == [(1, None, proxied.deck_id, 0)]
    unsorted = unsorted_inventory_id(db)
    assert loan_lines(db, lent["resource"]["loan_id"]) == [(1, unsorted, None, 0)]


def test_n20_deleting_the_deck_lets_its_borrowed_copies_go(api, db, proxied):
    loan_id = borrowed_into_deck(api, db, proxied)
    assert api.patch(f"/decks/{proxied.deck_id}", json={"archived": True}).is_success
    assert api.delete(f"/decks/{proxied.deck_id}").status_code == 204
    assert loan_lines(db, loan_id) == [(1, None, None, 0)]
    db.expire_all()
    [frozen] = db.scalars(
        select(DeletedDeckCard).where(DeletedDeckCard.deck_id == proxied.deck_id)
    )
    # La liste figée garde la ligne telle qu'elle était (C23).
    assert (frozen.quantity, frozen.proxy_quantity) == (3, 0)


def test_n21_the_permission_follows_the_lot_17_rule_with_a_borrowed_card(
    api, db, proxied
):
    """D21 (Q3, qui remplace C22) : la carte empruntée compte comme réelle. Le
    deck de départ n'est pas légal, il reste « En préparation » : l'entrée ne
    lui retire pas l'autorisation, et `proxy_allowed: false` est accepté tant
    que la ligne n'a plus de proxy. Le retour remet un proxy et rend
    l'autorisation d'office."""
    loan_id = borrowed_into_deck(api, db, proxied)
    assert allows_proxies(db, proxied.deck_id) is True
    assert outcomes(send(api, upsert_deck_line(proxied, 3, 0))) == ["applied"]
    forbidden = op("deck.update", deck=DECK(proxied), data={"proxy_allowed": False})
    assert outcomes(send(api, forbidden)) == ["applied"]
    assert allows_proxies(db, proxied.deck_id) is False
    send(api, give_back(loan_id, proxied, 1, deck=DECK(proxied)))
    assert deck_line_of(db, proxied) == (3, 1)
    assert allows_proxies(db, proxied.deck_id) is True


def test_n21_an_online_borrowing_that_completes_a_deck_drops_the_permission(
    api, db, legal_cards
):
    """D21, en ligne : le dernier proxy d'un deck légal remplacé par une carte
    empruntée rend le deck « Complet », qui perd son autorisation comme tout
    deck complété ; le retour la rend d'office."""
    cards = legal_cards
    deck = deck_with(db, cards)
    friend = make_player(db, "Léa")
    db.commit()
    assert deck_status_of(api, deck) == "draft"
    body = {
        "direction": "in",
        "player": {"player_id": friend.id},
        "lent_on": "2026-12-01",
        "lines": [
            {
                "card_id": cards.govern.card_id,
                "language_code": "EN",
                "card_set_id": cards.govern.card_set_id,
                "quantity": 1,
                "deck": {"deck_id": deck.id},
            }
        ],
    }
    created = api.post("/prets", json=body)
    assert created.status_code == 201, created.text
    assert deck_status_of(api, deck) == "active"
    assert allows_proxies(db, deck.id) is False
    back = api.post(
        f"/prets/{created.json()['id']}/retours",
        json={
            "returned_on": "2026-12-05",
            "lines": [body["lines"][0] | {"quantity": 1}],
        },
    )
    assert back.status_code == 200, back.text
    assert deck_status_of(api, deck) == "draft"
    assert allows_proxies(db, deck.id) is True


@pytest.fixture
def legal_cards(db):
    """Les cartes du Lot 17 (`tests/test_lot17_proxy_drop.py`) : 12 vampires
    et 59 Livre possédés, un Govern possédé, pour un deck légal dont le Govern
    se joue en proxy (`deck_with`)."""
    add_languages(db, "EN")
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    govern = make_printing(db, make_card(db, "Govern", CardCategory.LIBRARY))
    own(db, vampire, 12)
    own(db, livre, 59)
    own(db, govern, 1)
    db.commit()
    return SimpleNamespace(vampire=vampire, livre=livre, govern=govern)


def test_n21_a_batch_completing_a_deck_by_a_borrowing_drops_the_permission(
    api, db, legal_cards
):
    """D21, par `/sync` : un deck légal dont le seul proxy est remplacé par une
    carte empruntée, dans un lot qui écrit aussi une ligne. La veille du Lot 17
    note le deck « En préparation » à la première écriture ; en fin de lot, il
    est « Complet » : l'autorisation tombe, comme pour tout deck complété."""
    cards = legal_cards
    deck = deck_with(db, cards)
    borrowing = served_by(db, cards, deck)
    results = send(api, deck_line_upsert(by_id(deck), cards.livre, 59, 0), borrowing)
    assert outcomes(results) == ["applied", "applied"]
    assert deck_status_of(api, deck) == "active"
    assert allows_proxies(db, deck.id) is False


def served_by(db, cards, deck, lent_on="2026-12-01") -> dict:
    """`loan.create` d'un emprunt du Govern qui sert le deck de `deck_with`."""
    friend = make_player(db, f"Ami {uuid4().hex[:8]}")
    db.commit()
    return op(
        "loan.create",
        client_ref=str(uuid4()),
        data={
            "direction": "in",
            "player": {"player_id": friend.id},
            "lent_on": lent_on,
            "lines": [
                {
                    "card_id": cards.govern.card_id,
                    "language_code": "EN",
                    "card_set_id": cards.govern.card_set_id,
                    "quantity": 1,
                    "deck": {"deck_id": deck.id},
                }
            ],
        },
    )


def give_back_govern(loan_id, cards, deck) -> dict:
    return op(
        "loan.return",
        loan={"loan_id": loan_id},
        data={
            "returned_on": "2026-12-05",
            "lines": [
                {
                    "card_id": cards.govern.card_id,
                    "language_code": "EN",
                    "card_set_id": cards.govern.card_set_id,
                    "quantity": 1,
                    "deck": {"deck_id": deck.id},
                }
            ],
        },
    )


def test_n21_entry_then_return_in_one_batch_leaves_the_permission(
    api, db, legal_cards
):
    """D21 par `/sync`, l'enchaînement dans un même lot : l'entrée puis le
    retour. Le résultat du lot est celui d'avant (« En préparation », un
    proxy) : l'autorisation reste, comme pour toute opération intermédiaire
    que la veille du Lot 17 ne juge pas."""
    cards = legal_cards
    deck = deck_with(db, cards)
    entry = served_by(db, cards, deck)
    results = send(api, entry)
    loan_id = results[0]["resource"]["loan_id"]
    # Le lot de l'entrée l'a rendu « Complet » : autorisation retirée.
    assert allows_proxies(db, deck.id) is False
    leave = give_back_govern(loan_id, cards, deck)
    assert outcomes(send(api, leave)) == ["applied"]
    assert deck_status_of(api, deck) == "draft"
    assert allows_proxies(db, deck.id) is True


def test_n21_return_then_entry_in_one_batch_keeps_the_restored_permission(
    api, db, legal_cards
):
    """L'inverse, dans un même lot : le retour d'un emprunt qui rendait le deck
    « Complet » puis un nouvel emprunt. Le deck est « Complet » au début comme à
    la fin du lot : la veille ne décide rien (rien n'est passé de « En
    préparation » à « Complet »), et le retour a rendu l'autorisation d'office :
    elle reste."""
    cards = legal_cards
    deck = deck_with(db, cards)
    [created] = send(api, served_by(db, cards, deck))
    loan_id = created["resource"]["loan_id"]
    assert allows_proxies(db, deck.id) is False
    results = send(
        api, give_back_govern(loan_id, cards, deck), served_by(db, cards, deck)
    )
    assert outcomes(results) == ["applied", "applied"]
    assert deck_status_of(api, deck) == "active"
    assert allows_proxies(db, deck.id) is True


def test_n22_a_deck_with_a_proxy_plays_a_standard_tournament(api, db, proxied):
    """D20 ne touche que les trois niveaux de championnat : vert dès A2, et
    doit le rester."""
    assert play(api, tournament(api, "standard"), proxied.deck_id).status_code == 201


def test_n23_a_borrowing_over_the_whole_tournament_counts_as_real(
    api, db, proxied
):
    borrowed_into_deck(api, db, proxied)
    grand_prix = tournament(api, "grand_prix", start="2026-12-10", end="2026-12-11")
    r = play(api, grand_prix, proxied.deck_id)
    assert r.status_code == 201, r.text


def test_n24_editing_a_recorded_championship_game_does_not_judge_d20(
    api, db, world
):
    """C26 : une partie de Grand Prix saisie quand le deck n'avait pas de
    proxy ; le deck en a gagné un depuis. Corriger les notes, mes VP par la
    table (même deck) ou les dates du tournoi ne la rejuge pas. Vert dès A2,
    et doit le rester."""
    grand_prix = tournament(api, "grand_prix")
    played = play(api, grand_prix, world.deck_id)
    assert played.status_code == 201
    game_id = played.json()["id"]
    db.expire_all()
    db.get(Deck, world.deck_id).proxy_allowed = True
    db.get(
        DeckCard, (world.deck_id, world.card.id, "EN", world.printing.card_set_id)
    ).proxy_quantity = 1
    db.commit()

    assert api.patch(f"/parties/{game_id}", json={"notes": "relu"}).status_code == 200
    table = op(
        "game.update",
        game={"game_id": game_id},
        table={
            "participations": [
                {
                    "player": {"me": True},
                    "deck": {"deck_id": world.deck_id},
                    "victory_points": 1.0,
                }
            ]
        },
    )
    assert outcomes(send(api, table)) == ["applied"]
    moved = api.patch(f"/tournois/{grand_prix}", json={"start_date": "2026-12-09"})
    assert moved.status_code == 200, moved.text


def test_n25_d20_ignores_my_deck_played_by_an_opponent(api, db, proxied):
    """D16 vaut pour D20 : vert dès A2, et doit le rester."""
    other = make_deck(db, "Brujah")
    db.commit()
    response = api.post(
        "/parties",
        json={
            "played_at": "2026-12-10T14:00:00Z",
            "player_count": 5,
            "tournament": {"tournament_id": tournament(api, "grand_prix")},
            "round_type": "preliminary",
            "round_number": 1,
            "participations": [
                {"player": {"me": True}, "deck": {"deck_id": other.id}},
                {"player": {"player_id": proxied.friend_id}, "deck": DECK(proxied)},
            ],
        },
    )
    assert response.status_code == 201, response.text


def test_n26_a_borrowed_card_returns_even_from_an_archived_deck(api, db, proxied):
    loan_id = borrowed_into_deck(api, db, proxied)
    assert api.patch(f"/decks/{proxied.deck_id}", json={"archived": True}).is_success
    results = send(api, give_back(loan_id, proxied, 1, deck=DECK(proxied)))
    assert outcomes(results) == ["applied"]
    assert deck_line_of(db, proxied) == (3, 1)


def test_n27_the_export_names_the_deck_a_borrowing_serves(api, db, proxied):
    borrowed_into_deck(api, db, proxied)
    [loan] = api.get("/moi/export").json()["loans"]
    assert loan["direction"] == "in"
    assert [(row["inventory"], row["deck_id"]) for row in loan["lines"]] == [
        (None, proxied.deck_id)
    ]


def test_r12_a_borrowing_needs_proxies_of_the_same_printing(api, db, world):
    """Le deck de départ n'a aucun proxy ; une autre impression n'a pas de
    ligne dans le deck."""
    assert outcomes(send(api, borrow(world, served(world)))) == ["rejected:conflict"]
    other = make_printing(db, world.card)
    db.commit()
    elsewhere = served(world) | {"card_set_id": other.card_set_id}
    assert outcomes(send(api, borrow(world, elsewhere))) == ["rejected:conflict"]
    assert deck_line_of(db, world) == (2, 0)


def test_r13_a_borrowing_cannot_serve_an_archived_or_deleted_deck(
    api, db, proxied
):
    assert api.patch(f"/decks/{proxied.deck_id}", json={"archived": True}).is_success
    assert outcomes(send(api, borrow(proxied, served(proxied)))) == [
        "rejected:conflict"
    ]
    assert api.delete(f"/decks/{proxied.deck_id}").status_code == 204
    assert outcomes(send(api, borrow(proxied, served(proxied)))) == [
        "rejected:conflict"
    ]


def test_r14_an_update_cannot_put_a_borrowing_in_an_inventory(api, db, proxied):
    [created] = send(api, borrow(proxied, line(proxied, 1)))
    stored = op(
        "loan.update",
        loan={"loan_id": created["resource"]["loan_id"]},
        data={"lines": [line(proxied, 1, inventory={"inventory_id": 1})]},
    )
    assert outcomes(send(api, stored)) == ["rejected:invalid"]


@pytest.mark.parametrize(
    "tier", ["national_championship", "grand_prix", "continental_championship"]
)
def test_r15_a_deck_with_a_proxy_is_refused_at_a_championship(
    api, db, proxied, tier
):
    played = play(api, tournament(api, tier), proxied.deck_id)
    assert played.status_code == 409
    assert "proxy" in played.text


def test_r16_a_borrowing_must_cover_the_whole_tournament(api, db, proxied):
    """Empruntée le second jour d'un Grand Prix de deux jours : refusé ; un
    Grand Prix d'un jour, ce second jour : admis."""
    borrowed_into_deck(api, db, proxied, lent_on="2026-12-11")
    two_days = tournament(api, "grand_prix", start="2026-12-10", end="2026-12-11")
    assert play(api, two_days, proxied.deck_id).status_code == 409
    one_day = tournament(api, "grand_prix", start="2026-12-11")
    assert play(api, one_day, proxied.deck_id).status_code == 201


def test_r17_raising_a_tournament_played_with_a_proxy_is_refused(api, db, proxied):
    tournament_id = tournament(api, "standard")
    assert play(api, tournament_id, proxied.deck_id).status_code == 201
    raised = api.patch(f"/tournois/{tournament_id}", json={"event_tier": "grand_prix"})
    assert raised.status_code == 409
    assert "proxy" in raised.text


def test_r18_d20_is_judged_when_a_game_is_replayed_by_sync(api, db, proxied):
    game = op(
        "game.create",
        client_ref=str(uuid4()),
        data={
            "played_at": "2026-12-10T14:00:00Z",
            "player_count": 5,
            "tournament": {"tournament_id": tournament(api, "grand_prix")},
            "round_type": "preliminary",
            "round_number": 1,
            "participations": [{"player": {"me": True}, "deck": DECK(proxied)}],
        },
    )
    [result] = send(api, game)
    assert outcomes([result]) == ["rejected:conflict"]
    assert "proxy" in result["error"]["message"]


def test_r19_the_permission_is_refused_only_while_a_line_plays_a_proxy(
    api, db, proxied
):
    """D21 change le verdict de A2 : une carte empruntée ne retient plus
    l'autorisation. `proxy_allowed: false` reste refusé (409) tant qu'une ligne
    joue un proxy, empruntée ou non pour les autres lignes."""
    loan_id = borrowed_into_deck(api, db, proxied)
    # La ligne n'a plus de proxy : l'autorisation se retire (200).
    assert api.patch(
        f"/decks/{proxied.deck_id}", json={"proxy_allowed": False}
    ).is_success
    # Le retour remet un proxy et rend l'autorisation d'office, sans refus.
    send(api, give_back(loan_id, proxied, 1, deck=DECK(proxied)))
    assert allows_proxies(db, proxied.deck_id) is True
    refused = api.patch(f"/decks/{proxied.deck_id}", json={"proxy_allowed": False})
    assert refused.status_code == 409
    assert allows_proxies(db, proxied.deck_id) is True


def test_r20_a_deck_does_not_lend_a_borrowed_card(api, db, proxied):
    """Ligne (3, 0) dont un emprunté : deux possédés seulement à prêter."""
    borrowed_into_deck(api, db, proxied)
    three = lend(proxied, line(proxied, 3, deck=DECK(proxied)))
    assert outcomes(send(api, three)) == ["rejected:conflict"]
    two = lend(proxied, line(proxied, 2, deck=DECK(proxied)))
    assert outcomes(send(api, two)) == ["applied"]


# --------------------------------------------------------------------------
# D22 : pas de contrôle rétroactif de D20 (réponse à Q4, 2026-12-23)
# --------------------------------------------------------------------------


def set_today(monkeypatch, day: date) -> None:
    monkeypatch.setattr(loans, "_today", lambda: day)


def test_d22_a_game_of_a_finished_championship_is_not_judged(
    api, db, proxied, monkeypatch
):
    """Le Grand Prix s'est fini le 10 décembre ; nous sommes le 11 : la partie
    avec un deck à proxies est acceptée, à la création comme à la
    modification."""
    set_today(monkeypatch, date(2026, 12, 11))
    finished = tournament(api, "grand_prix", start="2026-12-09", end="2026-12-10")
    played = play(api, finished, proxied.deck_id)
    assert played.status_code == 201, played.text
    other = make_deck(db, "Brujah")
    db.commit()
    game_id = played.json()["id"]
    swapped = api.put(
        f"/parties/{game_id}/participations",
        json={
            "participations": [
                {"player": {"me": True}, "deck": {"deck_id": other.id}}
            ]
        },
    )
    assert swapped.status_code == 200, swapped.text
    back = api.put(
        f"/parties/{game_id}/participations",
        json={
            "participations": [{"player": {"me": True}, "deck": DECK(proxied)}]
        },
    )
    assert back.status_code == 200, back.text


def test_d22_the_same_game_is_refused_for_a_running_or_coming_tournament(
    api, db, proxied, monkeypatch
):
    set_today(monkeypatch, date(2026, 12, 10))
    running = tournament(api, "grand_prix", start="2026-12-09", end="2026-12-11")
    assert play(api, running, proxied.deck_id).status_code == 409
    coming = tournament(api, "national_championship", start="2026-12-20")
    assert play(api, coming, proxied.deck_id).status_code == 409


def test_d22_the_last_day_itself_is_still_judged(api, db, proxied, monkeypatch):
    """Le dernier jour est « aujourd'hui » : le tournoi n'est pas terminé. Sans
    `end_date`, c'est `start_date`."""
    set_today(monkeypatch, date(2026, 12, 10))
    one_day = tournament(api, "continental_championship", start="2026-12-10")
    assert play(api, one_day, proxied.deck_id).status_code == 409
    set_today(monkeypatch, date(2026, 12, 11))
    other = tournament(api, "continental_championship", start="2026-12-10")
    assert play(api, other, proxied.deck_id).status_code == 201


def test_d22_raising_a_finished_tournament_is_not_judged(
    api, db, proxied, monkeypatch
):
    set_today(monkeypatch, date(2026, 12, 12))
    past = tournament(api, "standard", start="2026-12-10", end="2026-12-11")
    assert play(api, past, proxied.deck_id).status_code == 201
    raised = api.patch(f"/tournois/{past}", json={"event_tier": "grand_prix"})
    assert raised.status_code == 200, raised.text


def test_d22_d12_keeps_its_exact_control_on_a_finished_tournament(
    api, db, world, monkeypatch
):
    """D12 se juge sur l'historique des retours : un prêt depuis le deck qui
    couvrait un Grand Prix terminé est toujours refusé (C9, C10)."""
    set_today(monkeypatch, date(2026, 12, 20))
    finished = tournament(api, "grand_prix", start="2026-12-09", end="2026-12-10")
    assert play(api, finished, world.deck_id).status_code == 201
    lent = lend(world, line(world, 1, deck=DECK(world)), lent_on="2026-12-09")
    assert outcomes(send(api, lent)) == ["rejected:conflict"]


# --------------------------------------------------------------------------
# C26 et C27 : la paire (deck de ma ligne, tournoi) décide du contrôle
# --------------------------------------------------------------------------


def test_c26_a_game_moved_to_a_championship_or_given_a_proxy_deck_is_judged(
    api, db, proxied
):
    standard = tournament(api, "standard")
    played = play(api, standard, proxied.deck_id)
    assert played.status_code == 201
    game_id = played.json()["id"]
    grand_prix = tournament(api, "grand_prix")
    moved = api.patch(
        f"/parties/{game_id}", json={"tournament": {"tournament_id": grand_prix}}
    )
    assert moved.status_code == 409
    assert "proxy" in moved.text
    # Un deck sans proxy y entre, puis le deck à proxies le remplace.
    clean = make_deck(db, "Brujah")
    db.commit()
    clean_game = play(api, grand_prix, clean.id)
    assert clean_game.status_code == 201
    swapped = api.put(
        f"/parties/{clean_game.json()['id']}/participations",
        json={"participations": [{"player": {"me": True}, "deck": DECK(proxied)}]},
    )
    assert swapped.status_code == 409


def test_c26_a_tournament_passing_from_a_championship_to_another_is_not_rejudged(
    api, db, proxied
):
    """Un deck à proxies joue un tournoi passé en Grand Prix en base (l'état
    qu'une partie d'avant D20 a pu laisser) : le faire passer à un autre
    championnat ne rejuge pas, seule l'entrée dans les trois niveaux le fait."""
    from app.models import Tournament

    standard = tournament(api, "standard")
    assert play(api, standard, proxied.deck_id).status_code == 201
    db.expire_all()
    db.get(Tournament, standard).event_tier = EventTier.GRAND_PRIX
    db.commit()
    moved = api.patch(
        f"/tournois/{standard}", json={"event_tier": "national_championship"}
    )
    assert moved.status_code == 200, moved.text


def test_c27_a_notes_correction_no_longer_rejudges_d12(api, db, world):
    """C27 : D12 se juge avec D20, quand la paire est nouvelle. Un prêt posé
    depuis le deck après une partie de Grand Prix déjà saisie est refusé à
    rebours (C10) ; ici l'état est posé en base, et une correction de notes ne
    le rejuge pas."""
    grand_prix = tournament(api, "grand_prix")
    played = play(api, grand_prix, world.deck_id)
    assert played.status_code == 201
    from_deck = line(world, 1, deck=DECK(world))
    [created] = send(api, lend(world, from_deck, lent_on="2026-12-11"))
    assert outcomes([created]) == ["applied"]  # prêt daté après le tournoi
    deck_loan = db.scalars(
        select(LoanLine).where(LoanLine.deck_id == world.deck_id)
    ).one()
    loan = db.get(Loan, deck_loan.loan_id)
    loan.lent_on = date(2026, 12, 9)  # le prêt couvre maintenant le tournoi
    db.commit()
    notes = api.patch(f"/parties/{played.json()['id']}", json={"notes": "relu"})
    assert notes.status_code == 200, notes.text


# --------------------------------------------------------------------------
# Routes en ligne, C20 à C23 : ce que la ligne du deck compte
# --------------------------------------------------------------------------


def test_online_a_served_borrowing_then_its_return_move_the_proxy(api, db, proxied):
    created = api.post(
        "/prets",
        json={
            "direction": "in",
            "player": {"player_id": proxied.friend_id},
            "lent_on": "2026-12-01",
            "lines": [served(proxied, 1)],
        },
    )
    assert created.status_code == 201, created.text
    assert deck_line_of(db, proxied) == (3, 0)
    returned = api.post(
        f"/prets/{created.json()['id']}/retours",
        json={"returned_on": "2026-12-02", "lines": [served(proxied, 1)]},
    )
    assert returned.status_code == 200, returned.text
    assert deck_line_of(db, proxied) == (3, 1)
    refused = api.post(
        "/prets",
        json={
            "direction": "in",
            "player": {"player_id": proxied.friend_id},
            "lent_on": "2026-12-01",
            "lines": [served(proxied, 2)],
        },
    )
    assert refused.status_code == 409
    assert deck_line_of(db, proxied) == (3, 1)


def test_the_collection_entry_cannot_go_below_the_possessed_cards_of_decks(
    api, db, proxied
):
    """Une carte empruntée ne prend rien à la collection : l'entrée ne doit
    couvrir que les réels possédés (deux sur trois)."""
    borrowed_into_deck(api, db, proxied)
    url = f"/stock/{proxied.card.id}/EN/{proxied.printing.card_set_id}"
    assert api.patch(url, json={"quantity_owned": 2}).status_code == 200
    assert api.patch(url, json={"quantity_owned": 1}).status_code == 409


def test_c23_changing_the_printing_of_a_line_holding_a_borrowed_card(api, db, proxied):
    """Une ligne (3, 0) qui tient un emprunté change d'impression pour deux
    réels : l'emprunté reste sur la ligne d'origine (un réel y reste) ; pour les
    trois, il quitte le deck, et l'emprunt court."""
    loan_id = borrowed_into_deck(api, db, proxied)
    other = make_printing(db, proxied.card)
    make_copy(db, proxied.card, "EN", quantity_owned=3, card_set_id=other.card_set_id)
    db.commit()
    url = (
        f"/decks/{proxied.deck_id}/cartes/{proxied.card.id}/EN/"
        f"{proxied.printing.card_set_id}/impression"
    )
    body = {
        "language_code": "EN",
        "card_set_id": other.card_set_id,
        "proxy_quantity": 0,
        "real_quantity": 2,
    }
    moved = api.post(url, json=body)
    assert moved.status_code in (200, 201), moved.text
    assert deck_line_of(db, proxied) == (1, 0)
    assert loan_lines(db, loan_id) == [(1, None, proxied.deck_id, 0)]
    body["real_quantity"] = 1
    moved = api.post(url, json=body)
    assert moved.status_code in (200, 201), moved.text
    assert deck_line_of(db, proxied) is None
    assert loan_lines(db, loan_id) == [(1, None, None, 0)]


def test_c21_an_update_that_lowers_a_served_borrowing_never_fails_on_an_archive(
    api, db, proxied
):
    loan_id = borrowed_into_deck(api, db, proxied)
    assert api.patch(f"/decks/{proxied.deck_id}", json={"archived": True}).is_success
    out = op(
        "loan.update", loan={"loan_id": loan_id}, data={"lines": [line(proxied, 1)]}
    )
    assert outcomes(send(api, out)) == ["applied"]
    assert deck_line_of(db, proxied) == (3, 1)
    again = op(
        "loan.update", loan={"loan_id": loan_id}, data={"lines": [served(proxied, 1)]}
    )
    assert outcomes(send(api, again)) == ["rejected:conflict"]


# --------------------------------------------------------------------------
# Étape A3 (D23, 2026-12-23, après la clôture) : une carte empruntée qui sort
# d'une ligne gardée dans le deck y laisse un proxy (C30 à C36 du plan)
# --------------------------------------------------------------------------
#
# Verts dès A3 : le client décide de l'échange (C30) et fait passer
# l'autorisation devant (C31) ; le serveur applique la ligne écrite, la sortie
# de la carte empruntée étant celle de C23. Départ : celui de B1 (trois
# exemplaires possédés dans « Non rangé »), la ligne du deck posée à la forme du
# cas.

SWAP_CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "borrowed_swap_cases.json").read_text(
        encoding="utf-8"
    )
)["cases"]


def _leaving(case: dict) -> int:
    """Les cartes empruntées que le geste d'avant D23 ferait sortir."""
    write = case["gesture"]["write"]
    real = 0 if write is None else write["quantity"] - write["proxy_quantity"]
    return max(case["line"]["borrowed"] - real, 0)


@pytest.mark.parametrize("case", SWAP_CASES, ids=[case["id"] for case in SWAP_CASES])
def test_d23_the_shared_table_is_consistent(case):
    """La table dit la règle du client (C30, C33) : le geste, plus autant
    d'exemplaires et de proxies qu'il ferait sortir de cartes empruntées ; le
    « − » à 1 se lit comme une ligne vidée, (0, 0), et échange donc d'abord
    (Q6) ; seul le retrait explicite de la ligne reste un retrait (C23) ;
    l'autorisation passe devant dès que la ligne gagne des proxies (C31)."""
    leaving = _leaving(case)
    assert case["leaving"] == leaving
    write = case["gesture"]["write"]
    if case["gesture"]["kind"] == "remove-line":
        assert case["sent"] is None
    else:
        base = write or {"quantity": 0, "proxy_quantity": 0}
        quantity = base["quantity"] + leaving
        expected = (
            None
            if quantity == 0
            else {
                "quantity": quantity,
                "proxy_quantity": base["proxy_quantity"] + leaving,
            }
        )
        assert case["sent"] == expected
    proxies = 0 if case["sent"] is None else case["sent"]["proxy_quantity"]
    assert case["permission_first"] is (proxies > case["line"]["proxy_quantity"])


def swap_start(api, db, world, case: dict) -> int | None:
    """La ligne du cas : posée à (quantité, proxies + empruntés), autorisée,
    puis les cartes empruntées pour le deck (D19) la ramènent à (quantité,
    proxies) ; l'autorisation est retirée ensuite si le cas le dit, comme D21 la
    retire à un deck complété. Rend l'emprunt, s'il y en a un."""
    start = case["line"]
    db.expire_all()
    deck = db.get(Deck, world.deck_id)
    deck.proxy_allowed = True
    deck_line = db.get(
        DeckCard, (world.deck_id, world.card.id, "EN", world.printing.card_set_id)
    )
    deck_line.quantity = start["quantity"]
    deck_line.proxy_quantity = start["proxy_quantity"] + start["borrowed"]
    db.commit()
    loan_id = None
    if start["borrowed"]:
        loan_id = borrowed_into_deck(api, db, world, start["borrowed"])
    assert deck_line_of(db, world) == (start["quantity"], start["proxy_quantity"])
    if not case["proxy_allowed"]:
        db.get(Deck, world.deck_id).proxy_allowed = False
        db.commit()
    return loan_id


def swap_operations(world, case: dict) -> list[dict]:
    """Ce que le client range, dans une transaction de la file (C30, C31)."""
    sent = case["sent"]
    if sent is None:
        return [drop(DECK(world), world.printing)]
    operations = [upsert_deck_line(world, sent["quantity"], sent["proxy_quantity"])]
    if case["permission_first"]:
        operations.insert(0, patch(DECK(world), proxy_allowed=True))
    return operations


@pytest.mark.parametrize("case", SWAP_CASES, ids=[case["id"] for case in SWAP_CASES])
def test_n28_the_server_applies_the_swap_as_written(api, db, world, case):
    """N28 à N31, N35 et N36 de la table du plan, des cas de la table commune : la
    ligne est celle que le client a écrite, les cartes empruntées qu'elle ne
    tient plus passent sur une ligne du même emprunt sans deck (C23), l'emprunt
    court toujours, les possédés qui sortent reviennent au stock."""
    loan_id = swap_start(api, db, world, case)
    results = send(api, *swap_operations(world, case))
    assert outcomes(results) == ["applied"] * len(results)
    sent, after = case["sent"], case["after"]
    expected = None if sent is None else (sent["quantity"], sent["proxy_quantity"])
    assert deck_line_of(db, world) == expected
    key = (world.card.id, "EN", world.printing.card_set_id)
    user_id = default_user_id(db)
    assert loans.borrowed_in_deck(db, user_id, world.deck_id, *key) == after[
        "borrowed_in_deck"
    ]
    if loan_id is not None:
        lines = loan_lines(db, loan_id)
        off_deck = sum(qty - back for qty, _, deck, back in lines if deck is None)
        assert off_deck == case["leaving"]
        # L'emprunt court toujours : rien n'est rendu, la carte est dans « Mes prêts ».
        assert sum(qty - back for qty, *_, back in lines) == case["line"]["borrowed"]
    owned = (
        0
        if sent is None
        else sent["quantity"] - sent["proxy_quantity"] - after["borrowed_in_deck"]
    )
    assert owned == after["owned_in_deck"]
    assert free(db, world) == 3 - owned
    assert allows_proxies(db, world.deck_id) is after["proxy_allowed"]


def test_r21_without_the_permission_first_the_swap_is_refused(api, db, world):
    """R21 : la ligne seule, sur un deck qui a perdu l'autorisation (D21), est
    refusée comme tout proxy ; c'est pourquoi le client fait passer
    l'autorisation devant (C31). Rien ne bouge."""
    case = next(case for case in SWAP_CASES if case["id"] == "no-permission")
    loan_id = swap_start(api, db, world, case)
    sent = case["sent"]
    alone = upsert_deck_line(world, sent["quantity"], sent["proxy_quantity"])
    assert outcomes(send(api, alone)) == ["rejected:conflict"]
    assert deck_line_of(db, world) == (2, 0)
    assert loan_lines(db, loan_id) == [(2, None, world.deck_id, 0)]
    assert allows_proxies(db, world.deck_id) is False


def test_n32_a_deck_completed_by_borrowings_gets_its_permission_back(
    api, db, legal_cards
):
    """N32 : un deck légal dont les deux Govern en proxy sont remplacés par des
    cartes empruntées devient « Complet » et perd l'autorisation (D21). Le « − »
    de la ligne fait sortir une carte empruntée, un proxy prend sa place,
    l'autorisation revient (D23) : le deck repasse « En préparation » et la
    veille du Lot 17 ne la retire pas, le lot finissant avec un proxy."""
    cards = legal_cards
    deck = make_deck(db, "Deux Govern", proxy_allowed=True)
    put(db, deck, cards.vampire, 12, 0)
    put(db, deck, cards.livre, 58, 0)
    put(db, deck, cards.govern, 2, 2)
    friend = make_player(db, "Léa")
    db.commit()
    body = {
        "direction": "in",
        "player": {"player_id": friend.id},
        "lent_on": "2026-12-01",
        "lines": [
            {
                "card_id": cards.govern.card_id,
                "language_code": "EN",
                "card_set_id": cards.govern.card_set_id,
                "quantity": 2,
                "deck": {"deck_id": deck.id},
            }
        ],
    }
    created = api.post("/prets", json=body)
    assert created.status_code == 201, created.text
    assert deck_status_of(api, deck) == "active"
    assert allows_proxies(db, deck.id) is False

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        deck_line_upsert(by_id(deck), cards.govern, 2, 1),
    )
    assert outcomes(results) == ["applied", "applied"]
    assert deck_status_of(api, deck) == "draft"
    assert allows_proxies(db, deck.id) is True
    assert loan_lines(db, created.json()["id"]) == [
        (1, None, deck.id, 0),
        (1, None, None, 0),
    ]


def test_n33_the_swap_replays_without_letting_a_second_card_go(api, db, world):
    """N33 : la ligne est un état voulu. Le même lot rejoué rend `replayed` ;
    les mêmes valeurs sous de nouvelles clés s'appliquent sans faire sortir une
    seconde carte empruntée."""
    case = next(case for case in SWAP_CASES if case["id"] == "minus-all-borrowed")
    loan_id = swap_start(api, db, world, case)
    operations = swap_operations(world, case)
    assert outcomes(send(api, *operations)) == ["applied", "applied"]
    assert outcomes(send(api, *operations)) == ["replayed", "replayed"]
    again = swap_operations(world, case)
    assert outcomes(send(api, *again)) == ["applied", "applied"]
    assert deck_line_of(db, world) == (2, 1)
    assert loan_lines(db, loan_id) == [(1, None, world.deck_id, 0), (1, None, None, 0)]


def test_n34_after_the_swap_the_deck_plays_a_proxy_again(api, db, world):
    """N34 : avant l'échange, les deux cartes empruntées depuis le 1er décembre
    comptent comme réelles en Grand Prix (D20, N23) ; après, le deck joue un
    proxy, et une nouvelle paire (deck, Grand Prix) est refusée."""
    case = next(case for case in SWAP_CASES if case["id"] == "minus-all-borrowed")
    swap_start(api, db, world, case)
    assert play(api, tournament(api, "grand_prix"), world.deck_id).status_code == 201
    assert outcomes(send(api, *swap_operations(world, case))) == ["applied", "applied"]
    refused = play(api, tournament(api, "grand_prix"), world.deck_id)
    assert refused.status_code == 409, refused.text
