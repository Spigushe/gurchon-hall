"""Lot 14b (v2.5), étape A1 : prêts de cartes.

Le plan du lot (`docs/lots/14b-prets/plan.md`, « Décisions de conception
(A1) » et « Table de cas ») fixe le contrat de `/prets` et des quatre types
`/sync` (`loan.create`, `loan.update`, `loan.return`, `loan.delete`), le
prélèvement des cartes prêtées (C5 à C8) et la règle D12 à la saisie (C9,
C10).

Les tests du contrat passent dès A1. Ceux de la table de cas sont écrits contre
les stubs de `app.services.loans` et restent en échec attendu strict
(`PENDING_B1`) jusqu'à l'étape B1, qui retire la marque sans changer aucun
verdict. Chaque cas porte le numéro de la table du plan (N1…, R1…).
"""

from types import SimpleNamespace
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.main import app
from app.models import CardCategory, CardCopy, DeckCard, Loan, LoanLine, LoanReturn
from app.models.enums import LoanDirection, SyncOperationType, SyncResourceKind
from app.schemas.loan import LoanCreate, LoanReturnCreate, LoanUpdate
from app.schemas.play import PlayerRead
from app.schemas.sync import (
    LOT14B_SYNC_OPERATIONS,
    LoanCreateOperation,
    SyncRequest,
    fingerprint,
)
from app.services import players, stock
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

RECORDED_AT = "2026-12-17T20:00:00+01:00"

PENDING_B1 = pytest.mark.xfail(
    strict=True,
    reason="Prêts pas encore livrés : service de l'étape B1 (Lot 14b).",
)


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
            "un emprunt n'a pas de source",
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


@PENDING_B1
def test_r11_an_unknown_loan_is_not_found(api):
    """Un identifiant inconnu passe la résolution ; le service rend 404."""
    results = send(api, *_three_writes({"loan_id": 999999}))
    assert outcomes(results) == ["rejected:not_found"] * 3


def test_the_direction_enum_is_closed():
    assert [d.value for d in LoanDirection] == ["out", "in"]


# --------------------------------------------------------------------------
# Table de cas (étape B1)
# --------------------------------------------------------------------------


@PENDING_B1
def test_n1_a_loan_from_unsorted_takes_free_copies(api, db, world):
    assert free(db, world) == 1
    [created] = send(api, lend(world, line(world, 1)))
    assert outcomes([created]) == ["applied"]
    loan_id = created["resource"]["loan_id"]
    unsorted = unsorted_inventory_id(db)
    assert loan_lines(db, loan_id) == [(1, unsorted, None, 0)]
    assert free(db, world) == 0


@PENDING_B1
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


@PENDING_B1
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
            card_id=world.card.id,
            language_code="EN",
            card_set_id=world.printing.card_set_id,
            data={"quantity": 4, "proxy_quantity": 0},
        ),
    )
    assert outcomes([taken]) == ["rejected:conflict"]


@PENDING_B1
def test_n4_a_loan_names_a_person_created_in_the_same_batch(api, db, world):
    person = op("player.create", client_ref="personne-1", data={"name": "Marc"})
    loan = lend(world, line(world, 1))
    loan["data"]["player"] = {"client_ref": "personne-1"}
    assert outcomes(send(api, person, loan)) == ["applied", "applied"]


@PENDING_B1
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


@PENDING_B1
def test_n6_two_returns_on_the_same_day_add_up(api, db, world):
    [created] = send(api, lend(world, line(world, 2, deck=DECK(world))))
    loan_id = created["resource"]["loan_id"]
    first = give_back(loan_id, world, 1, deck=DECK(world))
    second = give_back(loan_id, world, 1, deck=DECK(world))
    assert outcomes(send(api, first, second)) == ["applied", "applied"]
    returns = api.get(f"/prets/{loan_id}").json()["lines"][0]["returns"]
    assert returns == [{"returned_on": "2026-12-05", "quantity": 2}]


@PENDING_B1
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


@PENDING_B1
def test_n8_deleting_a_running_loan_frees_its_copies(api, db, world):
    [created] = send(api, lend(world, line(world, 1)))
    assert free(db, world) == 0
    deleted = op("loan.delete", loan={"loan_id": created["resource"]["loan_id"]})
    assert outcomes(send(api, deleted)) == ["applied"]
    assert free(db, world) == 1


@PENDING_B1
def test_n9_a_replayed_return_counts_once(api, db, world):
    [created] = send(api, lend(world, line(world, 1)))
    loan_id = created["resource"]["loan_id"]
    once = give_back(loan_id, world, 1)
    assert outcomes(send(api, once)) == ["applied"]
    assert outcomes(send(api, once)) == ["replayed"]
    assert loan_lines(db, loan_id)[0][3] == 1


@PENDING_B1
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
        card_id=world.card.id,
        language_code="EN",
        card_set_id=world.printing.card_set_id,
        data={"quantity": 1, "proxy_quantity": 0},
    )
    assert outcomes(send(api, lowered)) == ["applied"]
    assert loan_lines(db, loan_id) == [
        (1, None, world.deck_id, 0),
        (1, unsorted_inventory_id(db), None, 0),
    ]
    assert free(db, world) == 1  # 3 possédés, 1 au deck, 1 prêté depuis le rangement


@PENDING_B1
def test_n11_deleting_the_deck_moves_every_lent_copy_to_unsorted(api, db, world):
    [created] = send(api, lend(world, line(world, 2, deck={"deck_id": world.deck_id})))
    loan_id = created["resource"]["loan_id"]
    assert api.delete(f"/decks/{world.deck_id}").status_code == 204
    assert loan_lines(db, loan_id) == [(2, unsorted_inventory_id(db), None, 0)]
    assert free(db, world) == 1


@PENDING_B1
def test_n12_a_standard_tournament_ignores_lent_cards(api, db, world):
    send(api, lend(world, line(world, 1, deck={"deck_id": world.deck_id})))
    played = play(api, tournament(api, "standard"), world.deck_id)
    assert played.status_code == 201, played.text


@PENDING_B1
def test_n13_a_card_back_on_the_tournament_day_is_back_in_time(api, db, world):
    [created] = send(api, lend(world, line(world, 1, deck={"deck_id": world.deck_id})))
    deck = {"deck": {"deck_id": world.deck_id}}
    send(api, give_back(created["resource"]["loan_id"], world, 1, "2026-12-10", **deck))
    played = play(api, tournament(api, "grand_prix"), world.deck_id)
    assert played.status_code == 201, played.text


@PENDING_B1
def test_r1_a_loan_cannot_take_copies_that_are_not_free(api, db, world):
    [refused] = send(api, lend(world, line(world, 2)))
    assert outcomes([refused]) == ["rejected:conflict"]
    assert free(db, world) == 1


@PENDING_B1
def test_r2_a_deck_cannot_lend_more_than_its_unlent_real_copies(api, db, world):
    deck = {"deck": {"deck_id": world.deck_id}}
    assert outcomes(send(api, lend(world, line(world, 2, **deck)))) == ["applied"]
    assert outcomes(send(api, lend(world, line(world, 1, **deck)))) == [
        "rejected:conflict"
    ]


@PENDING_B1
def test_r3_a_loan_to_me_is_invalid(api, db, world):
    me = players.get_or_create_me(db, default_user_id(db), "defaut")
    loan = lend(world, line(world, 1))
    loan["data"]["player"] = {"player_id": me.id}
    assert outcomes(send(api, loan)) == ["rejected:invalid"]


@PENDING_B1
def test_r4_a_due_date_before_the_loan_is_invalid(api, db, world):
    loan = lend(world, line(world, 1), due_on="2026-11-30")
    assert outcomes(send(api, loan)) == ["rejected:invalid"]


@PENDING_B1
def test_r5_a_return_beyond_what_runs_is_a_conflict(api, db, world):
    [created] = send(api, lend(world, line(world, 1)))
    loan_id = created["resource"]["loan_id"]
    assert outcomes(send(api, give_back(loan_id, world, 2))) == ["rejected:conflict"]
    deck = {"deck": {"deck_id": world.deck_id}}
    assert outcomes(send(api, give_back(loan_id, world, 1, **deck))) == [
        "rejected:not_found"
    ]


@PENDING_B1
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


@PENDING_B1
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


@PENDING_B1
def test_r7_raising_the_tier_of_a_played_tournament_is_refused(api, db, world):
    send(api, lend(world, line(world, 1, deck={"deck_id": world.deck_id})))
    tournament_id = tournament(api, "standard")
    assert play(api, tournament_id, world.deck_id).status_code == 201
    raised = api.patch(f"/tournois/{tournament_id}", json={"event_tier": "grand_prix"})
    assert raised.status_code == 409
    assert "carte prêtée" in raised.text


@PENDING_B1
def test_r8_a_loan_cannot_cover_a_recorded_championship_game(api, db, world):
    """D12 à rebours (C10) : la partie de Grand Prix est déjà saisie."""
    assert play(api, tournament(api, "grand_prix"), world.deck_id).status_code == 201
    loan = lend(world, line(world, 1, deck={"deck_id": world.deck_id}))
    assert outcomes(send(api, loan)) == ["rejected:conflict"]
    after = lend(
        world, line(world, 1, deck={"deck_id": world.deck_id}), lent_on="2026-12-11"
    )
    assert outcomes(send(api, after)) == ["applied"]


@PENDING_B1
def test_r10_a_person_with_a_loan_cannot_be_deleted(api, db, world):
    send(api, lend(world, line(world, 1)))
    assert api.get(f"/joueurs/{world.friend_id}").json()["loan_count"] == 1
    assert api.delete(f"/joueurs/{world.friend_id}").status_code == 409


@PENDING_B1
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
