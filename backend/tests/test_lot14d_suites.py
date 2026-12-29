"""v2.5.1, suites des prêts : cas de service N37 à N43 et R22 à R28.

La table de cas est dans `docs/lots/14d-suites-prets/plan.md` (« Conception de
l'étape A »). N37 à N43 et R22 à R24 fixent ce sur quoi le client s'appuie pour
D24 : une carte empruntée entre dans un deck par une ligne en proxy puis un
`loan.update`, dans l'ordre de C39, sans code nouveau au serveur. R25 à R28
portent sur D25 : D12 compte ses cartes et les motifs d'un refus se séparent par
un saut de ligne (C47 à C52).

N44 à N55 et R29 à R41, et la table M1 à M15 (`fixtures/loan_merge_cases.json`),
portent sur D37 (`decisions.md`) : un `loan.update` à base est fusionné ligne à
ligne avec l'état du serveur.

N56, N57 et R42 à R44 : un deck supprimé n'est refusé, sur un prêt sortant, que
sur une ligne qui a encore des exemplaires dehors.
"""

import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models import CardCategory, CardSet, DeckCard, Loan
from app.services import decks, loans, players, stock
from app.services.errors import ConflictError
from tests.auth_helpers import make_account
from tests.helpers import (
    add_languages,
    default_user_id,
    login_default_account,
    make_card,
    make_deck,
    make_player,
    make_printing,
    unsorted_inventory_id,
)
from tests.test_lot14b_loans import (
    allows_proxies,
    loan_lines,
    play,
    sync_game,
    tournament,
)
from tests.test_lot17_proxy_drop import deck_with
from tests.test_lot17_proxy_drop import status as deck_status_of
from tests.test_lot_import_vdb_sync import (
    by_id,
    composition,
    key,
    line,
    op,
    outcomes,
    own,
    patch,
    put,
    send,
)


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    players.get_or_create_me(db, default_user_id(db), "defaut")
    unsorted_inventory_id(db)
    db.commit()  # sinon SQLite rend « database is locked » à l'écriture de l'API
    return api


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    """Le jour UTC du serveur (D22) : le premier jour des tournois du fichier,
    sans quoi D20 ne contrôlerait pas un tournoi terminé."""
    monkeypatch.setattr(loans, "_today", lambda: date(2026, 12, 10))


@pytest.fixture
def cards(db):
    """Les cartes d'un deck légal (`deck_with`) : 12 vampires et 59 Livre
    possédés ; Govern et Deflection ne le sont pas."""
    add_languages(db, "EN")

    def printing(name, category=CardCategory.LIBRARY, **fields):
        return make_printing(db, make_card(db, name, category, **fields))

    made = SimpleNamespace(
        vampire=printing("Vampire", CardCategory.CRYPT, group_code="G1"),
        livre=printing("Livre"),
        govern=printing("Govern"),
        deflection=printing("Deflection"),
    )
    own(db, made.vampire, 12)
    own(db, made.livre, 59)
    made.friend_id = make_player(db, "Léa").id
    db.commit()
    return made


def empty_deck(db, *, allowed: bool = True, name: str = "Grinder"):
    deck = make_deck(db, name, proxy_allowed=allowed)
    db.commit()
    return deck


def loan_line(printing, quantity: int = 1, deck: dict | None = None, **fields):
    found = {
        "card_id": printing.card_id,
        "language_code": "EN",
        "card_set_id": printing.card_set_id,
        "quantity": quantity,
        **fields,
    }
    return found if deck is None else found | {"deck": deck}


def loan_create(cards, *lines: dict, direction: str = "in") -> dict:
    return op(
        "loan.create",
        client_ref=str(uuid4()),
        data={
            "direction": direction,
            "player": {"player_id": cards.friend_id},
            "lent_on": "2026-12-01",
            "lines": list(lines),
        },
    )


def borrowed(api, cards, *lines: dict) -> int:
    """Un emprunt déjà saisi, sans deck."""
    [created] = send(api, loan_create(cards, *lines))
    assert outcomes([created]) == ["applied"]
    return created["resource"]["loan_id"]


def loan_update(loan_id: int, *lines: dict) -> dict:
    return op("loan.update", loan={"loan_id": loan_id}, data={"lines": list(lines)})


def taken(db, printing) -> int:
    """Exemplaires que les decks prélèvent dans « Non rangé » : un exemplaire
    emprunté n'en est pas (C20)."""
    db.expire_all()
    user_id = default_user_id(db)
    return stock.allocated_real(
        db,
        user_id,
        unsorted_inventory_id(db, user_id),
        printing.card_id,
        "EN",
        printing.card_set_id,
    )


# --------------------------------------------------------------------------
# D24 : une carte empruntée entre dans un deck (N37 à N43)
# --------------------------------------------------------------------------


def test_n37_a_new_proxy_line_then_the_borrowing_in_one_batch(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    deck = empty_deck(db)
    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 1),
        loan_update(loan_id, loan_line(cards.govern, deck=by_id(deck))),
    )
    assert outcomes(results) == ["applied", "applied"]
    assert composition(db, deck.id) == {key(cards.govern): (1, 0)}
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0)]
    assert taken(db, cards.govern) == 0


def test_n38_a_part_of_a_borrowing_line_enters_and_the_line_is_split(api, db, cards):
    returned = [{"returned_on": "2026-12-03", "quantity": 1}]
    loan_id = borrowed(api, cards, loan_line(cards.govern, 3, returns=returned))
    deck = empty_deck(db)
    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 1),
        loan_update(
            loan_id,
            loan_line(cards.govern, 2, returns=returned),
            loan_line(cards.govern, 1, deck=by_id(deck)),
        ),
    )
    assert outcomes(results) == ["applied", "applied"]
    assert composition(db, deck.id) == {key(cards.govern): (1, 0)}
    assert loan_lines(db, loan_id) == [(2, None, None, 1), (1, None, deck.id, 0)]


def test_n39_a_free_copy_and_a_borrowed_one_for_the_same_line(api, db, cards):
    """C39 : la ligne, la prise, puis l'emprunt en dernier."""
    own(db, cards.govern, 1)
    db.commit()
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    deck = empty_deck(db)
    results = send(
        api,
        line(by_id(deck), cards.govern, 2, 2),
        line(by_id(deck), cards.govern, 2, 1),
        loan_update(loan_id, loan_line(cards.govern, deck=by_id(deck))),
    )
    assert outcomes(results) == ["applied"] * 3
    assert composition(db, deck.id) == {key(cards.govern): (2, 0)}
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0)]
    assert taken(db, cards.govern) == 1  # l'emprunté ne prélève rien


def import_ops(cards, loan_id: int) -> tuple[list[dict], dict]:
    """L'import d'un deck légal dont tout est pris au stock sauf le Govern,
    emprunté : (écritures du deck, `loan.update` qui le nomme par référence)."""
    deck = {"client_ref": "import-d24"}
    writes = [
        op(
            "deck.create",
            client_ref="import-d24",
            data={"name": "Importé", "proxy_allowed": True},
        ),
        line(deck, cards.vampire, 12, 12),
        line(deck, cards.livre, 59, 59),
        line(deck, cards.govern, 1, 1),
        line(deck, cards.vampire, 12, 0),
        line(deck, cards.livre, 59, 0),
    ]
    return writes, loan_update(loan_id, loan_line(cards.govern, deck=deck))


def test_n40_an_import_with_a_borrowed_card_is_complete(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    writes, affect = import_ops(cards, loan_id)
    results = send(api, *writes, affect)
    assert outcomes(results) == ["applied"] * 7
    deck_id = results[0]["resource"]["deck_id"]
    assert api.get(f"/decks/{deck_id}").json()["status"] == "active"
    assert allows_proxies(db, deck_id) is False
    assert loan_lines(db, loan_id) == [(1, None, deck_id, 0)]


def test_n41_one_update_puts_two_borrowing_lines_into_the_deck(api, db, cards):
    loan_id = borrowed(
        api, cards, loan_line(cards.govern), loan_line(cards.deflection, 2)
    )
    deck = empty_deck(db)
    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 1),
        line(by_id(deck), cards.deflection, 2, 2),
        loan_update(
            loan_id,
            loan_line(cards.govern, deck=by_id(deck)),
            loan_line(cards.deflection, 2, deck=by_id(deck)),
        ),
    )
    assert outcomes(results) == ["applied"] * 3
    assert composition(db, deck.id) == {
        key(cards.govern): (1, 0),
        key(cards.deflection): (2, 0),
    }


def test_n42_a_complete_deck_opens_then_closes_the_permission(api, db, cards):
    """C42 (D30) : autorisation, ligne en proxy, emprunt, fermeture."""
    loan_id = borrowed(api, cards, loan_line(cards.deflection))
    own(db, cards.govern, 1)
    db.commit()
    deck = deck_with(db, cards, govern_proxy=0, allowed=False)
    assert deck_status_of(api, deck) == "active"
    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), cards.deflection, 1, 1),
        loan_update(loan_id, loan_line(cards.deflection, deck=by_id(deck))),
        patch(by_id(deck), proxy_allowed=False),
    )
    assert outcomes(results) == ["applied"] * 4
    assert allows_proxies(db, deck.id) is False
    assert composition(db, deck.id)[key(cards.deflection)] == (1, 0)
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0)]
    assert deck_status_of(api, deck) == "active"


def test_n43_the_import_cut_in_two_batches_ends_the_same(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    writes, affect = import_ops(cards, loan_id)
    first = send(api, *writes)
    assert outcomes(first) == ["applied"] * 6
    deck_id = first[0]["resource"]["deck_id"]
    assert allows_proxies(db, deck_id) is True
    assert outcomes(send(api, affect)) == ["applied"]
    assert api.get(f"/decks/{deck_id}").json()["status"] == "active"
    assert allows_proxies(db, deck_id) is False
    assert loan_lines(db, loan_id) == [(1, None, deck_id, 0)]


# --------------------------------------------------------------------------
# D24 : les refus au rejeu (R22 à R24)
# --------------------------------------------------------------------------


def test_r22_proxies_removed_before_the_borrowing_is_replayed(api, db, cards):
    """La ligne (2, 2) du geste a perdu un proxy avant que l'emprunt de 2
    arrive : l'emprunt et la fermeture de C42 sont refusés."""
    own(db, cards.govern, 1)
    db.commit()
    loan_id = borrowed(api, cards, loan_line(cards.govern, 2))
    deck = empty_deck(db, allowed=False)
    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), cards.govern, 2, 2),
        line(by_id(deck), cards.govern, 2, 1),
        loan_update(loan_id, loan_line(cards.govern, 2, deck=by_id(deck))),
        patch(by_id(deck), proxy_allowed=False),
    )
    assert outcomes(results) == ["applied"] * 3 + ["rejected:conflict"] * 2
    assert composition(db, deck.id) == {key(cards.govern): (2, 1)}
    assert loan_lines(db, loan_id) == [(2, None, None, 0)]
    assert allows_proxies(db, deck.id) is True


def test_r23_a_borrowing_deleted_before_the_replay(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    deck = empty_deck(db)
    assert outcomes(send(api, op("loan.delete", loan={"loan_id": loan_id}))) == [
        "applied"
    ]
    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 1),
        loan_update(loan_id, loan_line(cards.govern, deck=by_id(deck))),
    )
    assert outcomes(results) == ["applied", "rejected:not_found"]
    assert composition(db, deck.id) == {key(cards.govern): (1, 1)}


def test_r24_a_refused_import_leaves_the_borrowing_alone(api, db, cards, monkeypatch):
    loan_id = borrowed(api, cards, loan_line(cards.govern))

    def refuse(*args, **kwargs):
        raise ConflictError("Refus simulé.")

    monkeypatch.setattr(decks, "create_deck", refuse)
    deck = {"client_ref": "import-refuse"}
    results = send(
        api,
        op("deck.create", client_ref="import-refuse", data={"name": "Refusé"}),
        line(deck, cards.govern, 1, 1),
        loan_update(loan_id, loan_line(cards.govern, deck=deck)),
    )
    assert outcomes(results) == ["rejected:conflict"] + [
        "rejected:unresolved_client_ref"
    ] * 2
    assert loan_lines(db, loan_id) == [(1, None, None, 0)]
    assert api.get("/decks").json() == []


# --------------------------------------------------------------------------
# D25 : D12 compte ses cartes, les deux refus se lisent (R25 à R28)
# --------------------------------------------------------------------------

D12_TWO = (
    "a 2 cartes prêtées pendant le tournoi : il ne se joue pas en championnat "
    "national, en Grand Prix ni en championnat continental tant qu'elles sont "
    "prêtées (avec des proxies à leur place, il ne serait pas admis)."
)
D20_ONE = (
    "joue 1 carte proxy pendant le tournoi : les proxies ne sont pas admis en "
    "championnat national, en Grand Prix ni en championnat continental (VEKN "
    "4.5). Une carte empruntée ne compte comme réelle que si elle est dans le "
    "deck du premier au dernier jour du tournoi."
)


@pytest.fixture
def lent_and_proxied(api, db, cards):
    """Un deck à 2 cartes prêtées et 1 proxy ; `detail` est le refus attendu."""
    own(db, cards.govern, 2)
    deck = empty_deck(db)
    put(db, deck, cards.govern, 3, 1)
    db.commit()
    lent = loan_line(cards.govern, 2, deck=by_id(deck))
    [created] = send(api, loan_create(cards, lent, direction="out"))
    assert outcomes([created]) == ["applied"]
    label = f"{deck.name}#{deck.discriminator}"
    return SimpleNamespace(
        deck_id=deck.id, detail=f"{label} {D12_TWO}\n{label} {D20_ONE}"
    )


def test_r25_a_game_names_both_reasons_on_two_lines(api, lent_and_proxied):
    refused = play(api, tournament(api, "grand_prix"), lent_and_proxied.deck_id)
    assert refused.status_code == 409
    assert refused.json()["detail"] == lent_and_proxied.detail


def test_r26_the_same_message_by_sync(api, lent_and_proxied):
    [refused] = send(api, sync_game(lent_and_proxied, tournament(api, "grand_prix")))
    assert outcomes([refused]) == ["rejected:conflict"]
    assert refused["error"]["message"] == lent_and_proxied.detail


def test_r27_a_tournament_entering_championships_says_both_at_once(
    api, lent_and_proxied
):
    """C51 : un seul 409, D12 d'abord."""
    tournament_id = tournament(api, "standard")
    assert play(api, tournament_id, lent_and_proxied.deck_id).status_code == 201
    raised = api.patch(f"/tournois/{tournament_id}", json={"event_tier": "grand_prix"})
    assert raised.status_code == 409
    assert raised.json()["detail"] == lent_and_proxied.detail


def test_r28_a_backdated_loan_counts_its_lines_per_deck_and_tournament(
    api, db, cards
):
    """C52 : deux lignes du même deck (1 et 2), deux parties de Grand Prix :
    un motif par tournoi, qui dit 3 cartes."""
    deck = empty_deck(db)
    put(db, deck, cards.govern, 1, 0)
    put(db, deck, cards.deflection, 2, 0)
    own(db, cards.govern, 1)
    own(db, cards.deflection, 2)
    db.commit()
    assert db.query(DeckCard).filter(DeckCard.deck_id == deck.id).count() == 2
    for day in ("2026-12-10", "2026-12-12"):
        played = play(api, tournament(api, "grand_prix", start=day), deck.id)
        assert played.status_code == 201, played.text
    lines = [
        loan_line(cards.govern, 1, deck=by_id(deck)),
        loan_line(cards.deflection, 2, deck=by_id(deck)),
    ]
    [refused] = send(api, loan_create(cards, *lines, direction="out"))
    assert outcomes([refused]) == ["rejected:conflict"]
    reasons = refused["error"]["message"].split("\n")
    start = (
        f"Tournoi « Coupe » : {deck.name}#{deck.discriminator} a 3 cartes prêtées "
        "pendant le tournoi : "
    )
    assert len(reasons) == 2
    assert all(reason.startswith(start) for reason in reasons)


# --------------------------------------------------------------------------
# D37 : la fusion pure, sur la table commune avec le client (M1 à M15)
# --------------------------------------------------------------------------

MERGE_CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "loan_merge_cases.json").read_text(
        encoding="utf-8"
    )
)["cases"]


def merge_line(row: dict, ids: dict[str, int]):
    card_id = ids.setdefault(row["key"], len(ids) + 1)
    returns = tuple(
        (date.fromisoformat(day), count) for day, count in row["returns"]
    )
    return loans._Line(card_id, "EN", 1, row["quantity"], None, None, returns)


def plain(rows: list[dict]) -> dict:
    return {
        row["key"]: (row["quantity"], sorted(map(tuple, row["returns"])))
        for row in rows
    }


@pytest.mark.parametrize("case", MERGE_CASES, ids=lambda case: case["name"])
def test_d37_merge_table(case):
    ids: dict[str, int] = {}
    states = [
        [merge_line(row, ids) for row in case[name]]
        for name in ("base", "target", "current")
    ]
    merged, conflicts = loans.merge_loan_lines(*states)
    names = {card_id: name for name, card_id in ids.items()}
    expected = case["expected"]
    if "conflicts" in expected:
        assert [names[found[0]] for found in conflicts] == expected["conflicts"]
        return
    assert conflicts == []
    got = [
        {
            "key": names[item.card_id],
            "quantity": item.quantity,
            "returns": [(day.isoformat(), count) for day, count in item.returns],
        }
        for item in merged
    ]
    assert len(got) == len(expected["merged"])
    assert plain(got) == plain(expected["merged"])


# --------------------------------------------------------------------------
# D37 : un `loan.update` à base (N44 à N55)
# --------------------------------------------------------------------------

DAY = "2026-12-05"


def back(quantity: int = 1, day: str = DAY) -> list[dict]:
    return [{"returned_on": day, "quantity": quantity}]


def based(loan_id: int, base: list[dict], lines: list[dict], **data) -> dict:
    return op(
        "loan.update",
        loan={"loan_id": loan_id},
        data={"lines": lines, "base_lines": base, **data},
    )


def returned(loan_id: int, printing, quantity: int = 1, **source) -> dict:
    row = {
        "card_id": printing.card_id,
        "language_code": "EN",
        "card_set_id": printing.card_set_id,
        "quantity": quantity,
        **source,
    }
    return op(
        "loan.return",
        loan={"loan_id": loan_id},
        data={"returned_on": DAY, "lines": [row]},
    )


def applied(api, *operations: dict) -> None:
    results = send(api, *operations)
    assert outcomes(results) == ["applied"] * len(operations), results


def label(db, printing, source: str) -> str:
    abbrev = db.get(CardSet, printing.card_set_id).abbrev
    return f"{printing.card.name} (EN · {abbrev}), {source}"


def changed(*labels: str) -> str:
    head = "Ligne qui a changé" if len(labels) == 1 else "Lignes qui ont changé"
    return (
        "Ce prêt a changé depuis que cette modification a été préparée, par "
        "exemple par un retour saisi sur un autre appareil. "
        f"{head} : {' ; '.join(labels)}. Rien n'est écrit : relire le prêt dans "
        "« Mes prêts » et refaire la modification."
    )


def deck_label(deck) -> str:
    return f"deck {deck.name}#{deck.discriminator}"


def refused_as(result: dict, message: str) -> None:
    assert outcomes([result]) == ["rejected:conflict"], result
    assert result["error"]["message"] == message


def lent_out(api, cards, *lines: dict) -> int:
    [created] = send(api, loan_create(cards, *lines, direction="out"))
    assert outcomes([created]) == ["applied"], created
    return created["resource"]["loan_id"]


def gesture(loan_id: int, cards, deck, *, based_on=None) -> list[dict]:
    """D24 pour un Govern emprunté sans deck : la ligne en proxy, puis
    l'emprunt."""
    lines = [loan_line(cards.govern, deck=by_id(deck))]
    update = (
        loan_update(loan_id, *lines)
        if based_on is None
        else based(loan_id, based_on, lines)
    )
    return [line(by_id(deck), cards.govern, 1, 1), update]


def test_n44_without_a_base_the_v250_behaviour_is_kept(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    deck = empty_deck(db)
    applied(api, returned(loan_id, cards.govern))
    applied(api, *gesture(loan_id, cards, deck))
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0)]
    assert composition(db, deck.id) == {key(cards.govern): (1, 0)}


def test_n45_a_base_equal_to_the_loan(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    deck = empty_deck(db)
    applied(
        api,
        *gesture(loan_id, cards, deck, based_on=[loan_line(cards.govern)]),
    )
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0)]
    assert composition(db, deck.id) == {key(cards.govern): (1, 0)}


def test_n46_a_return_earlier_in_the_batch_is_in_the_base(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern, 3))
    deck = empty_deck(db)
    applied(
        api,
        returned(loan_id, cards.govern),
        line(by_id(deck), cards.govern, 1, 1),
        based(
            loan_id,
            [loan_line(cards.govern, 3, returns=back())],
            [
                loan_line(cards.govern, 2, returns=back()),
                loan_line(cards.govern, deck=by_id(deck)),
            ],
        ),
    )
    assert loan_lines(db, loan_id) == [(2, None, None, 1), (1, None, deck.id, 0)]


def test_n47_two_updates_follow_each_other(api, db, cards):
    loan_id = borrowed(
        api, cards, loan_line(cards.govern), loan_line(cards.deflection)
    )
    writes, _ = import_ops(cards, loan_id)
    deck = {"client_ref": "import-d24"}
    start = [loan_line(cards.govern), loan_line(cards.deflection)]
    first = [loan_line(cards.govern, deck=deck), loan_line(cards.deflection)]
    second = [
        loan_line(cards.govern, deck=deck),
        loan_line(cards.deflection, deck=deck),
    ]
    results = send(
        api,
        *writes,
        based(loan_id, start, first),
        line(deck, cards.deflection, 1, 1),
        based(loan_id, first, second),
    )
    assert outcomes(results) == ["applied"] * 9, results
    deck_id = results[0]["resource"]["deck_id"]
    assert sorted(loan_lines(db, loan_id)) == [(1, None, deck_id, 0)] * 2


@pytest.mark.parametrize("omitted", ["base", "lines"])
def test_n48_a_base_written_otherwise_is_the_same_state(api, db, cards, omitted):
    own(db, cards.govern, 3)
    db.commit()
    unsorted = {"inventory_id": unsorted_inventory_id(db)}
    two = back(1, "2026-12-03") + back(1, DAY)
    loan_id = lent_out(api, cards, loan_line(cards.govern, 3, returns=two))
    named = {"inventory": unsorted}
    base = loan_line(cards.govern, 3, returns=two[::-1])
    base["language_code"] = "en"
    target = loan_line(cards.govern, 2, returns=two)
    base |= {} if omitted == "base" else named
    target |= {} if omitted == "lines" else named
    applied(api, based(loan_id, [base], [target]))
    assert loan_lines(db, loan_id) == [(2, unsorted["inventory_id"], None, 2)]


def test_n49_a_returned_line_keeps_its_deleted_deck(api, db, cards):
    loan_id = borrowed(
        api, cards, loan_line(cards.govern), loan_line(cards.deflection)
    )
    old, new = empty_deck(db, name="Ancien"), empty_deck(db, name="Neuf")
    in_old = loan_line(cards.govern, deck=by_id(old))
    loose = loan_line(cards.deflection)
    applied(
        api,
        line(by_id(old), cards.govern, 1, 1),
        loan_update(loan_id, in_old, loose),
        returned(loan_id, cards.govern, deck=by_id(old)),
        patch(by_id(old), archived=True),
        op("deck.delete", deck=by_id(old)),
    )
    done = in_old | {"returns": back()}
    applied(
        api,
        line(by_id(new), cards.deflection, 1, 1),
        based(
            loan_id,
            [done, loose],
            [done, loan_line(cards.deflection, deck=by_id(new))],
        ),
    )
    assert sorted(loan_lines(db, loan_id), key=lambda row: row[2]) == [
        (1, None, old.id, 1),
        (1, None, new.id, 0),
    ]


def test_n50_patch_with_an_up_to_date_base(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    response = api.patch(
        f"/prets/{loan_id}",
        json={
            "lines": [loan_line(cards.govern, 2)],
            "base_lines": [loan_line(cards.govern)],
        },
    )
    assert response.status_code == 200, response.text
    assert [row["quantity"] for row in response.json()["lines"]] == [2]


def test_n51_a_return_on_another_line_is_kept(api, db, cards):
    start = [loan_line(cards.govern), loan_line(cards.deflection)]
    loan_id = borrowed(api, cards, *start)
    deck = empty_deck(db)
    applied(api, returned(loan_id, cards.deflection))
    applied(
        api,
        line(by_id(deck), cards.govern, 1, 1),
        based(
            loan_id,
            start,
            [loan_line(cards.govern, deck=by_id(deck)), start[1]],
        ),
    )
    assert sorted(loan_lines(db, loan_id), key=lambda row: row[3]) == [
        (1, None, deck.id, 0),
        (1, None, None, 1),
    ]


def test_n52_a_line_added_elsewhere_is_kept(api, db, cards):
    start = loan_line(cards.govern)
    loan_id = borrowed(api, cards, start)
    deck = empty_deck(db)
    applied(api, loan_update(loan_id, start, loan_line(cards.deflection)))
    applied(api, *gesture(loan_id, cards, deck, based_on=[start]))
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0), (1, None, None, 0)]


def test_n53_the_same_gesture_from_two_devices(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    deck = empty_deck(db)
    for _ in range(2):
        applied(
            api,
            *gesture(loan_id, cards, deck, based_on=[loan_line(cards.govern)]),
        )
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0)]
    assert composition(db, deck.id) == {key(cards.govern): (1, 0)}


@pytest.mark.parametrize(
    "elsewhere, expected", [(None, []), (3, [(3, None, None, 0)])]
)
def test_n54_an_untouched_line_follows_the_server(
    api, db, cards, elsewhere, expected
):
    start = [loan_line(cards.govern), loan_line(cards.deflection)]
    loan_id = borrowed(api, cards, *start)
    deck = empty_deck(db)
    other = [start[0]]
    if elsewhere is not None:
        other.append(loan_line(cards.deflection, elsewhere))
    applied(api, loan_update(loan_id, *other))
    applied(
        api,
        line(by_id(deck), cards.govern, 1, 1),
        based(
            loan_id,
            start,
            [loan_line(cards.govern, deck=by_id(deck)), start[1]],
        ),
    )
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0), *expected]


def test_n55_the_same_operation_sent_again(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    deck = empty_deck(db)
    ops = gesture(loan_id, cards, deck, based_on=[loan_line(cards.govern)])
    applied(api, *ops)
    assert outcomes(send(api, *ops)) == ["replayed"] * 2
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0)]
    assert composition(db, deck.id) == {key(cards.govern): (1, 0)}


# --------------------------------------------------------------------------
# D37 : les refus (R29 à R41)
# --------------------------------------------------------------------------


def test_r29_a_return_entered_elsewhere_is_not_undone(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern))
    deck = empty_deck(db)
    applied(api, returned(loan_id, cards.govern))
    first, second = send(
        api,
        *gesture(loan_id, cards, deck, based_on=[loan_line(cards.govern)]),
    )
    assert outcomes([first]) == ["applied"]
    refused_as(second, changed(label(db, cards.govern, "sans deck")))
    assert loan_lines(db, loan_id) == [(1, None, None, 1)]
    assert composition(db, deck.id) == {key(cards.govern): (1, 1)}


def test_r30_a_complete_deck_stays_open_with_a_proxy(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.deflection))
    own(db, cards.govern, 1)
    db.commit()
    deck = deck_with(db, cards, govern_proxy=0, allowed=False)
    applied(api, returned(loan_id, cards.deflection))
    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), cards.deflection, 1, 1),
        based(
            loan_id,
            [loan_line(cards.deflection)],
            [loan_line(cards.deflection, deck=by_id(deck))],
        ),
        patch(by_id(deck), proxy_allowed=False),
    )
    assert outcomes(results) == ["applied"] * 2 + ["rejected:conflict"] * 2
    assert allows_proxies(db, deck.id) is True
    assert composition(db, deck.id)[key(cards.deflection)] == (1, 1)
    assert loan_lines(db, loan_id) == [(1, None, None, 1)]


def test_r31_a_changed_line_returned_elsewhere(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern, 2))
    applied(api, returned(loan_id, cards.govern))
    [refused] = send(
        api,
        based(
            loan_id,
            [loan_line(cards.govern, 2)],
            [loan_line(cards.govern, 3)],
        ),
    )
    refused_as(refused, changed(label(db, cards.govern, "sans deck")))
    assert loan_lines(db, loan_id) == [(2, None, None, 1)]


@pytest.mark.parametrize("how", ["return", "quantity"])
def test_r32_a_removed_line_changed_elsewhere(api, db, cards, how):
    start = [loan_line(cards.govern, 2), loan_line(cards.deflection)]
    loan_id = borrowed(api, cards, *start)
    if how == "return":
        applied(api, returned(loan_id, cards.govern))
        expected = (2, None, None, 1)
    else:
        applied(
            api,
            loan_update(loan_id, loan_line(cards.govern, 3), start[1]),
        )
        expected = (3, None, None, 0)
    [refused] = send(api, based(loan_id, start, [start[1]]))
    refused_as(refused, changed(label(db, cards.govern, "sans deck")))
    assert expected in loan_lines(db, loan_id)
    assert len(loan_lines(db, loan_id)) == 2


def test_r33_a_deck_line_added_on_both_sides(api, db, cards):
    start = [loan_line(cards.govern)]
    loan_id = borrowed(api, cards, *start)
    deck = empty_deck(db)
    applied(api, *gesture(loan_id, cards, deck, based_on=start))
    [refused] = send(
        api,
        based(
            loan_id,
            start,
            [*start, loan_line(cards.govern, 2, deck=by_id(deck))],
        ),
    )
    refused_as(refused, changed(label(db, cards.govern, deck_label(deck))))
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 0)]


def test_r34_a_base_that_misses_a_return_of_the_same_batch(api, db, cards):
    loan_id = borrowed(api, cards, loan_line(cards.govern, 2))
    first, second = send(
        api,
        returned(loan_id, cards.govern),
        based(
            loan_id,
            [loan_line(cards.govern, 2)],
            [loan_line(cards.govern, 3)],
        ),
    )
    assert outcomes([first]) == ["applied"]
    refused_as(second, changed(label(db, cards.govern, "sans deck")))
    assert loan_lines(db, loan_id) == [(2, None, None, 1)]


def test_r35_a_second_update_built_on_a_refused_one(api, db, cards):
    start = [loan_line(cards.govern, 2)]
    loan_id = borrowed(api, cards, *start)
    deck = empty_deck(db)
    first = [loan_line(cards.govern, 2, deck=by_id(deck))]
    second = [
        loan_line(cards.govern),
        loan_line(cards.govern, deck=by_id(deck)),
    ]
    results = send(
        api,
        line(by_id(deck), cards.govern, 1, 1),
        based(loan_id, start, first),
        based(loan_id, first, second),
    )
    assert outcomes(results) == ["applied"] + ["rejected:conflict"] * 2
    assert results[2]["error"]["message"] == changed(
        label(db, cards.govern, deck_label(deck)),
        label(db, cards.govern, "sans deck"),
    )
    assert loan_lines(db, loan_id) == [(2, None, None, 0)]


def test_r36_the_conflict_is_said_before_missing_proxies(api, db, cards):
    start = [loan_line(cards.govern)]
    loan_id = borrowed(api, cards, *start)
    deck = empty_deck(db)
    applied(api, returned(loan_id, cards.govern))
    [refused] = send(
        api,
        based(loan_id, start, [loan_line(cards.govern, deck=by_id(deck))]),
    )
    refused_as(refused, changed(label(db, cards.govern, "sans deck")))


def test_r36_the_conflict_is_said_before_d12(api, db, cards):
    own(db, cards.govern, 2)
    deck = empty_deck(db)
    put(db, deck, cards.govern, 1, 0)
    db.commit()
    start = [loan_line(cards.govern)]
    loan_id = lent_out(api, cards, *start)
    assert play(api, tournament(api, "grand_prix"), deck.id).status_code == 201
    applied(api, returned(loan_id, cards.govern))
    [refused] = send(
        api,
        based(loan_id, start, [loan_line(cards.govern, deck=by_id(deck))]),
    )
    refused_as(refused, changed(label(db, cards.govern, "Non rangé")))


@pytest.mark.parametrize(
    "designation",
    ["unknown_deck", "other_account_deck", "unknown_ref", "inventory"],
)
def test_r37_a_base_that_leads_nowhere(api, db, cards, designation):
    start = loan_line(cards.govern)
    loan_id = borrowed(api, cards, start)
    other = make_account(db, email="autre@example.com", username="autre")
    foreign = make_deck(db, "Ailleurs", user_id=other.id)
    db.commit()
    nowhere = {
        "unknown_deck": {"deck": {"deck_id": 999999}},
        "other_account_deck": {"deck": {"deck_id": foreign.id}},
        "unknown_ref": {"deck": {"client_ref": "jamais-cree"}},
        "inventory": {"inventory": {"inventory_id": unsorted_inventory_id(db)}},
    }[designation]
    [refused] = send(api, based(loan_id, [start | nowhere], [start]))
    refused_as(refused, changed(label(db, cards.govern, "source introuvable")))
    assert loan_lines(db, loan_id) == [(1, None, None, 0)]


def test_r37_two_base_lines_resolving_to_the_same_key(api, db, cards):
    own(db, cards.govern, 2)
    db.commit()
    unsorted = {"inventory_id": unsorted_inventory_id(db)}
    start = loan_line(cards.govern)
    loan_id = lent_out(api, cards, start)
    [refused] = send(
        api, based(loan_id, [start, start | {"inventory": unsorted}], [start])
    )
    refused_as(refused, changed(label(db, cards.govern, "Non rangé")))


@pytest.mark.parametrize("stale", [False, True])
def test_r38_lines_are_resolved_before_the_base(
    api, db, cards, monkeypatch, stale
):
    start = [loan_line(cards.govern)]
    loan_id = borrowed(api, cards, *start)
    if stale:
        applied(api, returned(loan_id, cards.govern))

    def refuse(*args, **kwargs):
        raise ConflictError("Refus simulé.")

    monkeypatch.setattr(decks, "create_deck", refuse)
    deck = {"client_ref": "import-refuse"}
    results = send(
        api,
        op("deck.create", client_ref="import-refuse", data={"name": "Refusé"}),
        based(loan_id, start, [loan_line(cards.govern, deck=deck)]),
    )
    assert outcomes(results) == [
        "rejected:conflict",
        "rejected:unresolved_client_ref",
    ]


@pytest.mark.parametrize("shape", ["alone", "null", "duplicate"])
def test_r39_a_base_the_schema_refuses(api, db, cards, shape):
    start = loan_line(cards.govern)
    loan_id = borrowed(api, cards, start)
    body = {
        "alone": {"base_lines": [start]},
        "null": {"lines": [start], "base_lines": None},
        "duplicate": {"lines": [start], "base_lines": [start, start]},
    }[shape]
    body["notes"] = "non écrit"
    batch = [op("loan.update", loan={"loan_id": loan_id}, data=body)]
    assert api.post("/sync", json={"operations": batch}).status_code == 422
    assert api.patch(f"/prets/{loan_id}", json=body).status_code == 422
    assert api.get(f"/prets/{loan_id}").json()["notes"] is None


def test_r40_two_conflicts_write_nothing(api, db, cards):
    start = [loan_line(cards.govern), loan_line(cards.deflection)]
    loan_id = borrowed(api, cards, *start)
    applied(
        api,
        returned(loan_id, cards.govern),
        returned(loan_id, cards.deflection),
    )
    before = db.get(Loan, loan_id).updated_at
    response = api.patch(
        f"/prets/{loan_id}",
        json={
            # L'ordre du message est celui de la base, pas de `lines`.
            "lines": [
                loan_line(cards.deflection, 2),
                loan_line(cards.govern, 2),
            ],
            "base_lines": start,
            "notes": "non écrit",
        },
    )
    assert response.status_code == 409
    assert response.json()["detail"] == changed(
        label(db, cards.govern, "sans deck"),
        label(db, cards.deflection, "sans deck"),
    )
    db.expire_all()
    loan = db.get(Loan, loan_id)
    assert (loan.notes, loan.updated_at) == (None, before)
    assert loan_lines(db, loan_id) == [(1, None, None, 1)] * 2


@pytest.mark.parametrize("online", [False, True])
def test_r41_the_merged_state_is_judged(api, db, cards, online):
    start = [loan_line(cards.govern), loan_line(cards.deflection)]
    loan_id = borrowed(api, cards, *start)
    applied(api, returned(loan_id, cards.deflection))
    body = {
        "lent_on": "2026-12-10",
        "lines": [loan_line(cards.govern, 2), start[1]],
        "base_lines": start,
    }
    message = "Un retour précède le jour du prêt."
    if online:
        response = api.patch(f"/prets/{loan_id}", json=body)
        assert response.status_code == 422
        assert response.json()["detail"][0]["msg"] == message
    else:
        [refused] = send(
            api, op("loan.update", loan={"loan_id": loan_id}, data=body)
        )
        assert outcomes([refused]) == ["rejected:invalid"]
        assert refused["error"]["message"] == message
    assert api.get(f"/prets/{loan_id}").json()["lent_on"] == "2026-12-01"
    assert sorted(loan_lines(db, loan_id), key=lambda row: row[3]) == [
        (1, None, None, 0),
        (1, None, None, 1),
    ]


def test_d37_a_merge_that_would_leave_no_line_is_refused(api, db, cards):
    """Le client retire une ligne, l'autre a été retirée ailleurs."""
    start = [loan_line(cards.govern), loan_line(cards.deflection)]
    loan_id = borrowed(api, cards, *start)
    applied(api, loan_update(loan_id, start[1]))
    [refused] = send(api, based(loan_id, start, [start[0]]))
    refused_as(refused, changed(label(db, cards.govern, "sans deck")))
    assert loan_lines(db, loan_id) == [(1, None, None, 0)]


# --------------------------------------------------------------------------
# Une ligne entièrement rendue garde son deck supprimé (N56, N57, R42 à R44)
# --------------------------------------------------------------------------


def delete_the_deck(api, deck) -> None:
    applied(
        api,
        patch(by_id(deck), archived=True),
        op("deck.delete", deck=by_id(deck)),
    )


def deck_to_lend_from(db, cards):
    own(db, cards.govern, 1)
    deck = empty_deck(db)
    put(db, deck, cards.govern, 1, 0)
    db.commit()
    return deck


def gone(deck) -> str:
    return (
        f"Le deck {deck.name}#{deck.discriminator} est supprimé : il ne peut "
        "plus prêter de cartes."
    )


def lent_then_returned_from_a_deleted_deck(api, db, cards):
    deck = deck_to_lend_from(db, cards)
    start = loan_line(cards.govern, deck=by_id(deck))
    loan_id = lent_out(api, cards, start)
    applied(api, returned(loan_id, cards.govern, deck=by_id(deck)))
    delete_the_deck(api, deck)
    return loan_id, deck, start | {"returns": back()}


@pytest.mark.parametrize("with_base", [False, True])
@pytest.mark.parametrize("online", [False, True])
def test_n56_a_return_date_is_corrected_on_a_deleted_deck(
    api, db, cards, online, with_base
):
    loan_id, deck, done = lent_then_returned_from_a_deleted_deck(api, db, cards)
    body = {"lines": [done | {"returns": back(1, "2026-12-04")}]}
    if with_base:
        body["base_lines"] = [done]
    if online:
        response = api.patch(f"/prets/{loan_id}", json=body)
        assert response.status_code == 200, response.text
    else:
        applied(api, op("loan.update", loan={"loan_id": loan_id}, data=body))
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 1)]
    [read] = api.get(f"/prets/{loan_id}").json()["lines"]
    assert read["returns"] == [{"returned_on": "2026-12-04", "quantity": 1}]


def test_n57_a_returned_loan_entered_after_the_deck_is_deleted(api, db, cards):
    deck = deck_to_lend_from(db, cards)
    delete_the_deck(api, deck)
    done = loan_line(cards.govern, deck=by_id(deck), returns=back())
    loan_id = lent_out(api, cards, done)
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 1)]
    assert taken(db, cards.govern) == 0


@pytest.mark.parametrize("online", [False, True])
def test_r42_a_copy_still_out_of_a_deleted_deck(api, db, cards, online):
    loan_id, deck, done = lent_then_returned_from_a_deleted_deck(api, db, cards)
    body = {"lines": [done | {"returns": []}], "base_lines": [done]}
    if online:
        response = api.patch(f"/prets/{loan_id}", json=body)
        assert response.status_code == 409
        assert response.json()["detail"] == gone(deck)
    else:
        [refused] = send(
            api, op("loan.update", loan={"loan_id": loan_id}, data=body)
        )
        refused_as(refused, gone(deck))
    assert loan_lines(db, loan_id) == [(1, None, deck.id, 1)]


def test_r43_a_loan_entered_with_a_copy_still_out_of_a_deleted_deck(
    api, db, cards
):
    own(db, cards.govern, 2)
    deck = empty_deck(db)
    put(db, deck, cards.govern, 2, 0)
    db.commit()
    delete_the_deck(api, deck)
    partly = loan_line(cards.govern, 2, deck=by_id(deck), returns=back())
    [refused] = send(api, loan_create(cards, partly, direction="out"))
    refused_as(refused, gone(deck))


def test_r44_d12_still_judges_a_returned_line_of_a_deleted_deck(api, db, cards):
    deck = deck_to_lend_from(db, cards)
    assert play(api, tournament(api, "grand_prix"), deck.id).status_code == 201
    delete_the_deck(api, deck)
    done = loan_line(
        cards.govern, deck=by_id(deck), returns=back(1, "2026-12-11")
    )
    [refused] = send(api, loan_create(cards, done, direction="out"))
    assert outcomes([refused]) == ["rejected:conflict"]
    assert refused["error"]["message"].startswith("Tournoi « Coupe » : ")
