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
