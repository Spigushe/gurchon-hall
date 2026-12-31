"""Lot 20, P11 and P12: the played decklist of a received game (`played_decklist`)."""

from datetime import datetime

import pytest

from app.models import Game, Tournament
from app.schemas.sync import GameCreateOperation, fingerprint
from tests.test_lot8_freeze import (  # noqa: F401 (`w` is a fixture)
    ME,
    PLAYED,
    _deck,
    _game,
    _number,
    _put,
    _tournament,
    _version_of,
    w,
)

OLD = datetime(2026, 1, 1)
OLD_FINGERPRINT = "dd545c1c4823a323b1ea1091945ea58a580d60f479e2114cbca8c35325c9952a"


def _played(w, crypt):  # noqa: F811
    return [{"card_id": w.crypt.id, "quantity": crypt}]


def _lists(w, deck):  # noqa: F811
    """Crypt quantity of each version, by number."""
    versions = w.api.get(f"/decks/{deck}/versions").json()
    return {v["number"]: v["cards"][0]["quantity"] for v in versions}


@pytest.mark.parametrize(
    ("frozen", "current", "played", "number", "lists"),
    [
        pytest.param([12], 13, 13, 2, {1: 12, 2: 13}, id="A-nouvelle"),
        pytest.param([12, 13], 12, 12, 3, {1: 12, 2: 13, 3: 12}, id="A-avant-B"),
        pytest.param([12, 13, 12, 14], 14, 12, 3, None, id="B-la-plus-recente"),
        pytest.param([12], 13, 14, 2, {1: 12, 2: 14}, id="C"),
        pytest.param([], 13, 14, 1, {1: 14}, id="C-sans-version"),
        pytest.param([12, 13], 13, 14, 2, {1: 12, 2: 14, 3: 13}, id="D"),
    ],
)
def test_cases_a_to_d(w, frozen, current, played, number, lists):  # noqa: F811
    deck = _deck(w)
    for quantity in frozen:
        _put(w, deck, w.crypt, quantity)
        _game(w, deck)
    before = _lists(w, deck)
    _put(w, deck, w.crypt, current)

    # The same deck lent to an opponent at the table follows the same version.
    lent = {"seat": 2, "deck": {"deck_id": deck}}
    game = _game(w, deck, others=[lent], played_decklist=_played(w, played))

    assert {p["deck_version_number"] for p in game["participations"]} == {number}
    assert _lists(w, deck) == (before if lists is None else lists)


def test_the_shifted_version_keeps_its_games_and_touches_them(w):  # noqa: F811
    deck, tournament = _deck(w), _tournament(w)
    _put(w, deck, w.crypt, 12)
    older = _game(w, deck)
    _put(w, deck, w.crypt, 13)
    casual = _game(w, deck)
    ronde = _game(w, deck, tournament=tournament, number=1)
    version_id = _version_of(w, casual["id"])[0]
    for model, id_ in (
        (Game, older["id"]),
        (Game, casual["id"]),
        (Game, ronde["id"]),
        (Tournament, tournament),
    ):
        w.db.get(model, id_).updated_at = OLD
    w.db.commit()

    _game(w, deck, played_decklist=_played(w, 14))

    assert _version_of(w, casual["id"]) == (version_id, 3)
    assert _version_of(w, ronde["id"]) == (version_id, 3)
    assert _number(w, older["id"]) == 1
    w.db.expire_all()
    assert w.db.get(Game, older["id"]).updated_at == OLD
    assert w.db.get(Game, casual["id"]).updated_at > OLD
    assert w.db.get(Game, ronde["id"]).updated_at > OLD
    assert w.db.get(Tournament, tournament).updated_at > OLD


def test_the_tournaments_version_wins_and_none_is_created(w):  # noqa: F811
    deck, tournament = _deck(w), _tournament(w)
    _put(w, deck, w.crypt, 12)
    first = _game(
        w, deck, tournament=tournament, number=1, played_decklist=_played(w, 14)
    )
    second = _game(
        w, deck, tournament=tournament, number=2, played_decklist=_played(w, 15)
    )
    assert _version_of(w, first["id"]) == _version_of(w, second["id"])
    assert _lists(w, deck) == {1: 14}


def test_refusals(w):  # noqa: F811
    deck = _deck(w)

    def post(lines, **mine):
        body = {
            "played_at": PLAYED,
            "player_count": 5,
            "participations": [{"player": ME, **mine}],
            "played_decklist": lines,
        }
        return w.api.post("/parties", json=body)

    mine = {"deck": {"deck_id": deck}}
    line = _played(w, 1)
    for lines in ([], line * 2, _played(w, 0)):
        assert post(lines, **mine).status_code == 422
    without_deck = post(line)
    assert without_deck.status_code == 422
    assert without_deck.json()["detail"][0]["loc"] == ["body", "played_decklist"]
    unknown = post([{"card_id": 999999, "quantity": 1}], **mine)
    assert unknown.status_code == 404
    assert unknown.json()["detail"] == "Card 999999 not found."
    assert w.api.get("/parties").json() == []


def test_sync_replay_changes_nothing_and_old_fingerprint_holds(w):  # noqa: F811
    deck = _deck(w)
    _put(w, deck, w.crypt, 12)
    _game(w, deck)
    data = {
        "played_at": PLAYED,
        "player_count": 5,
        "participations": [{"player": ME, "deck": {"deck_id": deck}}],
    }
    operation = {
        "type": "game.create",
        "operation_id": "5f0c7f0e-6a57-4a0a-9a0e-3a5a0f6f2b11",
        "recorded_at": PLAYED,
        "client_ref": "jeu-85e4d8d6ff1bb3d1",
        "data": data | {"played_decklist": _played(w, 14)},
    }
    outcomes = [
        w.api.post("/sync", json={"operations": [operation]}).json()["results"][0]
        for _ in range(2)
    ]
    assert [o["outcome"] for o in outcomes] == ["applied", "replayed"]
    assert _number(w, outcomes[0]["resource"]["game_id"]) == 1
    assert _lists(w, deck) == {1: 14, 2: 12}

    old = GameCreateOperation.model_validate(operation | {"data": data})
    assert "played_decklist" not in old.model_dump(exclude_unset=True)["data"]
    # Fingerprint computed on the code from before the lot, deck 1.
    fixed = operation | {
        "data": data | {"participations": [{"player": ME, "deck": {"deck_id": 1}}]}
    }
    assert fingerprint(GameCreateOperation.model_validate(fixed)) == OLD_FINGERPRINT
