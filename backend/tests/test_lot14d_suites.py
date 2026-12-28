"""v2.5.1, suites des prêts : cas de service N37 à N43 et R22 à R28.

La table de cas est dans `docs/lots/14d-suites-prets/plan.md` (« Conception de
l'étape A »). N37 à N43 et R22 à R24 fixent ce sur quoi le client s'appuie pour
D24 : une carte empruntée entre dans un deck par une ligne en proxy puis un
`loan.update`, dans l'ordre de C39, sans code nouveau au serveur. R25 à R28
portent sur D25 : D12 compte ses cartes et les motifs d'un refus se séparent par
un saut de ligne (C47 à C52).
"""

from datetime import date
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models import CardCategory, DeckCard
from app.services import decks, loans, players, stock
from app.services.errors import ConflictError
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
