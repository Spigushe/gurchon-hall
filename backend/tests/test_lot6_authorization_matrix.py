"""Complete authorisation matrix, route by route (Lot 6, step E, QA).

`test_lot6_isolation.py` itself documents its reduced scope: "the three scenarios
step A3 must guarantee itself", not the complete matrix. This one completes it,
enumerating systematically, for each protected route of the contract (§7 and §11 of
the plan `docs/lots/06-comptes/plan.md`):

* **401** without any session, on every protected route, with the same message
  ("Authentication required."), never another code, including on an identifier that
  designates nobody's resource (`docs/lots/06-comptes/decisions.md`, the order of
  checks);
* **404**, never 403, for any resource of another account, with the same message as
  an unknown identifier;
* a **list** of one account that ignores the other entirely;
* the points of the expected tests section (E) not covered elsewhere: roles (`POST
  /langues`, together with `tests/test_auth_routes.py`), stock accounting on the
  404/list side, `/sync` in full (idempotence and client references per account,
  `mismatched_replay` only within an account, 401 that neither applies nor journals
  anything).

What this file does not redo, because it is already tested elsewhere and duplicating
adds nothing:

* the discriminator per account (D2): `test_deck_discriminator_service.py`,
  `test_two_accounts_can_share_the_same_name_and_discriminator` and
  `test_saturating_one_accounts_discriminators_does_not_affect_another`;
* the composite FKs of Lot 7: `test_models_constraints.py`,
  `test_participation_deck_fk_rejects_deck_of_another_account` and the neighbouring
  tests, plus their migration counterpart in `test_migrations.py`
  (`test_a_participation_cannot_point_at_another_accounts_deck`);
* the roles of `POST /langues` (401 without session, 403 for `user`, 201 for
  `admin`): `test_auth_routes.py`; this file only adds the reminder in the 401 sweep
  list and an explicit check that the comparison is made by level, not by name. The
  legacy `admin` account after migration (D6) is checked by direct read in
  `test_migrations.py::test_head_creates_the_legacy_account`; no fixture of a
  migrated database is available here to redo it end to end through the API.
"""

from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import DeckShare, SyncOperation
from app.models.enums import DeckShareKind, UserRole
from app.routers.common import ACTIVE_SESSION_COOKIE_NAME
from tests.auth_helpers import DEFAULT_PASSWORD, log_in, make_account
from tests.helpers import add_languages, make_card, make_deck, make_printing

RECORDED_AT = "2026-09-20T20:00:00+02:00"
UNAUTHENTICATED_BODY = {
    "detail": "Authentication required.",
    "code": "session_required",
    "params": {},
}


@pytest.fixture
def two_accounts(api_client_factory, db):
    """Two authenticated `TestClient`s, under two distinct accounts, on the same
    throwaway database (same pattern as `test_lot6_isolation.py`).
    """
    make_account(db, email="matrice-a@example.com", username="matrice-a")
    make_account(db, email="matrice-b@example.com", username="matrice-b")
    db.commit()

    client_a = api_client_factory()
    client_b = api_client_factory()
    log_in(client_a, "matrice-a@example.com", DEFAULT_PASSWORD)
    log_in(client_b, "matrice-b@example.com", DEFAULT_PASSWORD)
    return client_a, client_b


def _deck_create_operation(name: str) -> dict:
    return {
        "type": "deck.create",
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
        "client_ref": str(uuid4()),
        "data": {"name": name},
    }


# ---------------------------------------------------------------------------
# 401: sweep of all protected routes, without any session
# ---------------------------------------------------------------------------

# One route per contract entry that requires a session (§7, the table of what is public
# and what is protected). The bodies are valid shapes of the write schema:
# authentication must be decided before any validation of body or path
# (`docs/lots/06-comptes/decisions.md`, the order of checks), so a 401 must come out
# even of an otherwise admissible request.
_SCAN_ID = "0f8f8b8e-1111-4222-8333-444444444444"
_PROTECTED_ROUTES = [
    ("GET", "/stock", None),
    (
        "POST",
        "/stock",
        {
            "card_id": 1,
            "language_code": "EN",
            "card_set_id": 1,
            "quantity_owned": 1,
        },
    ),
    ("GET", "/stock/1/EN/1", None),
    ("PATCH", "/stock/1/EN/1", {"quantity_owned": 2}),
    ("DELETE", "/stock/1/EN/1", None),
    ("GET", "/decks", None),
    ("POST", "/decks", {"name": "Deck"}),
    ("GET", "/decks/1", None),
    ("PATCH", "/decks/1", {"notes": "x"}),
    ("DELETE", "/decks/1", None),
    ("GET", "/decks/1/legalite", None),
    # Lot 8, step B1: the played versions of a deck.
    ("GET", "/decks/1/versions", None),
    # Lot 8, step B3: legality of a version on a date (P11).
    ("GET", "/decks/1/versions/1/legalite?on=2026-11-01", None),
    (
        "POST",
        "/decks/1/cartes",
        {"card_id": 1, "language_code": "EN", "card_set_id": 1, "quantity": 1},
    ),
    ("PATCH", "/decks/1/cartes/1/EN/1", {"quantity": 2}),
    ("DELETE", "/decks/1/cartes/1/EN/1", None),
    # Lot 18: changing the printing of a share of a line.
    (
        "POST",
        "/decks/1/cartes/1/EN/1/impression",
        {"language_code": "FR", "card_set_id": 1, "proxy_quantity": 1},
    ),
    ("POST", "/bundles/1/stock", {"language_code": "EN", "count": 1}),
    ("POST", "/sync", {"operations": [_deck_create_operation("Deck sans session")]}),
    ("GET", "/moi", None),
    # v1.2.2 (A10): display name in the reports.
    ("PATCH", "/moi", {"display_name": "Martin"}),
    ("POST", "/langues", {"code": "DE", "label": "Allemand"}),
    # Lot 7, step B1: the address book.
    ("GET", "/joueurs", None),
    ("POST", "/joueurs", {"name": "Marc"}),
    ("GET", "/joueurs/1", None),
    ("PATCH", "/joueurs/1", {"name": "Marc F."}),
    ("DELETE", "/joueurs/1", None),
    ("GET", "/lieux", None),
    ("POST", "/lieux", {"name": "Le Bar à Dés"}),
    ("GET", "/lieux/1", None),
    ("PATCH", "/lieux/1", {"city": "Lyon"}),
    ("DELETE", "/lieux/1", None),
    # Lot 7, step B2: tournaments and games.
    ("GET", "/tournois", None),
    ("POST", "/tournois", {"name": "Open", "start_date": "2026-10-24"}),
    ("GET", "/tournois/1", None),
    ("PATCH", "/tournois/1", {"notes": "x"}),
    ("DELETE", "/tournois/1", None),
    ("GET", "/parties", None),
    (
        "POST",
        "/parties",
        {
            "played_at": "2026-10-24T20:00:00+02:00",
            "player_count": 5,
            "participations": [{"player": {"me": True}}],
        },
    ),
    ("GET", "/parties/1", None),
    ("PATCH", "/parties/1", {"notes": "x"}),
    (
        "PUT",
        "/parties/1/participations",
        {"participations": [{"player": {"me": True}}]},
    ),
    ("DELETE", "/parties/1", None),
    # Lot 9, step A1: reading a VDB deck through the server (A7).
    ("GET", "/vdb/decks/4fc0ee5e9", None),
    # Lot 12, step A1: password, sessions and account export (A1).
    (
        "POST",
        "/moi/mot-de-passe",
        {"current_password": "Sup3r-Secret-1!", "new_password": "N0uveau-Secret!"},
    ),
    ("GET", "/moi/sessions", None),
    ("DELETE", "/moi/sessions", None),
    ("DELETE", "/moi/sessions/1", None),
    ("GET", "/moi/export", None),
    # Lot 13, step A1: public links to a decklist (A1). The public read, `GET
    # /listes/{token}`, requires no session.
    ("GET", "/decks/1/partages", None),
    ("POST", "/decks/1/partages", {"kind": "frozen", "show_notes": True}),
    ("GET", "/moi/partages", None),
    ("DELETE", "/moi/partages?scope=selected&share_id=1", None),
    # Tournament report lot (A1): the public read, `GET /comptes-rendus/{token}` and its
    # per-version variant, requires no session.
    ("GET", "/tournois/1/compte-rendu", None),
    ("GET", "/tournois/1/compte-rendu/versions/1", None),
    ("PATCH", "/tournois/1/compte-rendu", {"show_previous_versions": True}),
    ("POST", "/tournois/1/compte-rendu/lien", None),
    ("DELETE", "/tournois/1/compte-rendu/lien", None),
    ("GET", "/moi/comptes-rendus", None),
    # Lot 14, step A1: storages and transfer (A6).
    ("GET", "/inventaires", None),
    ("POST", "/inventaires", {"name": "Échanges", "kind": "binder"}),
    ("GET", "/inventaires/1", None),
    ("PATCH", "/inventaires/1", {"notes": "x"}),
    ("DELETE", "/inventaires/1", None),
    (
        "POST",
        "/stock/transferts",
        {
            "source": {"inventory_id": 1},
            "destination": {"inventory_id": 2},
            "card_id": 1,
            "language_code": "EN",
            "card_set_id": 1,
            "quantity": 1,
        },
    ),
    # Lot 14b, step A1: card loans (C11).
    ("GET", "/prets", None),
    (
        "POST",
        "/prets",
        {
            "direction": "out",
            "player": {"player_id": 1},
            "lent_on": "2026-12-17",
            "lines": [
                {"card_id": 1, "language_code": "EN", "card_set_id": 1, "quantity": 1}
            ],
        },
    ),
    ("GET", "/prets/1", None),
    ("PATCH", "/prets/1", {"notes": "x"}),
    ("DELETE", "/prets/1", None),
    (
        "POST",
        "/prets/1/retours",
        {
            "returned_on": "2026-12-17",
            "lines": [
                {"card_id": 1, "language_code": "EN", "card_set_id": 1, "quantity": 1}
            ],
        },
    ),
    # Lot 19 (A7, A8): tutorial progress, per account.
    ("GET", "/moi/tutoriels", None),
    ("PUT", "/moi/tutoriels/decouvrir-l-application", {"status": "completed"}),
    # R24: interface language of the account.
    ("PUT", "/moi/langue", {"locale": "fr"}),
    ("PUT", "/moi/langue-cartes", {"language_code": "FR"}),
    # Lot 22: card scan. There is no scan without an account.
    ("PUT", "/moi/partage-scans", {"enabled": True}),
    ("GET", "/scans", None),
    ("PUT", f"/scans/{_SCAN_ID}", {}),
    ("DELETE", f"/scans/{_SCAN_ID}", None),
    ("GET", f"/scans/{_SCAN_ID}/image", None),
    ("POST", f"/scans/{_SCAN_ID}/validation", {}),
    # Lot 23, step A1: scan for decks and loans, loans being prepared.
    ("POST", f"/scans/{_SCAN_ID}/validation/deck", {}),
    ("POST", f"/scans/{_SCAN_ID}/validation/pret", {}),
    ("POST", f"/scans/{_SCAN_ID}/validation/retour", {}),
    ("GET", "/prets/preparations", None),
    ("PUT", f"/prets/preparations/{_SCAN_ID}", {}),
    ("DELETE", f"/prets/preparations/{_SCAN_ID}", None),
    ("GET", "/etude/photos", None),
    ("PUT", f"/etude/photos/{_SCAN_ID}", {}),
    ("PATCH", f"/etude/photos/{_SCAN_ID}", {}),
    ("DELETE", f"/etude/photos/{_SCAN_ID}", None),
    ("GET", f"/etude/photos/{_SCAN_ID}/image", None),
    ("GET", "/etude/bancs", None),
    ("GET", "/etude/bancs/all/etiquettes", None),
]


@pytest.mark.parametrize(
    "method,path,body",
    _PROTECTED_ROUTES,
    ids=[f"{m} {p}" for m, p, _ in _PROTECTED_ROUTES],
)
def test_every_protected_route_rejects_an_unauthenticated_request(
    api, method, path, body
):
    """Without a session, every protected route returns 401 with the same message: never
    404 for an unknown identifier, never 403, never 422: the session check precedes
    any other validation.
    """
    response = api.request(method, path, json=body)
    assert response.status_code == 401, f"{method} {path} -> {response.status_code}"
    assert response.json() == UNAUTHENTICATED_BODY


def test_public_routes_need_no_session_at_all(api):
    """Counterpoint of the sweep above: the shared catalogue stays accessible without
    any session (§7, P5).
    """
    assert api.get("/cartes").status_code == 200
    assert api.get("/cartes/version").status_code == 200
    assert api.get("/extensions").status_code == 200
    assert api.get("/bundles").status_code == 200
    assert api.get("/langues").status_code == 200
    assert api.get("/health").status_code == 200


def test_the_shared_list_route_is_public_and_ignores_a_session_cookie(
    api, api_client_factory, db
):
    """Lot 13 (A4): `GET /listes/{token}` is the only route to read private data without
    a session. Same response without cookie, with a valid account's session and with
    a bogus session cookie: the session is never read, neither to open access nor to
    refuse it.
    """
    owner = make_account(db, email="liste@example.com", username="liste-pub")
    deck = make_deck(db, "Liste publique", user_id=owner.id)
    db.add(
        DeckShare(
            user_id=owner.id,
            deck_id=deck.id,
            token="aB3x_9pQ",
            kind=DeckShareKind.LIVE,
        )
    )
    db.commit()
    anonymous = api.get("/listes/aB3x_9pQ")
    assert anonymous.status_code == 200
    assert "private" not in anonymous.headers["cache-control"]

    stranger = api_client_factory()
    make_account(db, email="autre-liste@example.com", username="autre-liste")
    log_in(stranger, "autre-liste@example.com", DEFAULT_PASSWORD)
    with_session = stranger.get("/listes/aB3x_9pQ")
    assert with_session.status_code == 200
    assert with_session.json() == anonymous.json()
    assert with_session.headers["cache-control"] == anonymous.headers["cache-control"]

    api.cookies.set(ACTIVE_SESSION_COOKIE_NAME, "n-importe-quoi")
    bogus = api.get("/listes/aB3x_9pQ")
    assert bogus.status_code == 200
    assert bogus.json() == anonymous.json()


# ---------------------------------------------------------------------------
# 404, never 403: each deck route on another account's resource
# ---------------------------------------------------------------------------


def _not_found_message(deck_id: int) -> str:
    return f"Deck {deck_id} not found."


def test_the_report_routes_are_public_and_answer_the_same_404(api):
    """Tournament report lot (P8): reading a shared report requires no session; an
    unknown token returns 404, never 401.
    """
    for path in ("/comptes-rendus/aB3x_9pQ", "/comptes-rendus/aB3x_9pQ/versions/1"):
        response = api.get(path)
        assert response.status_code == 404, path
        assert response.json()["detail"] == "Report not found."


def test_deck_routes_all_render_a_plain_404_for_another_accounts_deck(two_accounts):
    """Extends `test_lot6_isolation.py` (which only covers `GET` and `PATCH`) to **all**
    routes of `/decks/{id}`: legality, composition included.
    """
    api_a, api_b = two_accounts
    deck_a = api_a.post("/decks", json={"name": "Deck privé A"}).json()
    deck_id = deck_a["id"]
    reference = api_b.get("/decks/999999")
    assert reference.status_code == 404
    expected_message = reference.json()["detail"]
    assert expected_message == _not_found_message(999999)

    checks = [
        api_b.get(f"/decks/{deck_id}"),
        api_b.patch(f"/decks/{deck_id}", json={"notes": "intrusion"}),
        api_b.delete(f"/decks/{deck_id}"),
        api_b.get(f"/decks/{deck_id}/legalite"),
        api_b.get(f"/decks/{deck_id}/versions"),
        api_b.get(f"/decks/{deck_id}/versions/1/legalite"),
        api_b.post(
            f"/decks/{deck_id}/cartes",
            json={
                "card_id": 1,
                "language_code": "EN",
                "card_set_id": 1,
                "quantity": 1,
            },
        ),
        api_b.patch(f"/decks/{deck_id}/cartes/1/EN/1", json={"quantity": 2}),
        api_b.delete(f"/decks/{deck_id}/cartes/1/EN/1"),
        api_b.post(
            f"/decks/{deck_id}/cartes/1/EN/1/impression",
            json={"language_code": "FR", "card_set_id": 1, "proxy_quantity": 1},
        ),
    ]
    for response in checks:
        assert response.status_code == 404, response.request.url
        assert response.json()["detail"] == _not_found_message(deck_id)


def test_player_and_venue_routes_render_a_plain_404_for_another_accounts_row(
    two_accounts,
):
    """Lot 7, B1: same guarantees as for decks, on the address book. The full detail
    (lists, counters) is in `test_players_venues_routes.py`.
    """
    api_a, api_b = two_accounts
    player = api_a.post("/joueurs", json={"name": "Marc"}).json()
    venue = api_a.post("/lieux", json={"name": "Club"}).json()
    for base, row, message in (
        ("/joueurs", player, f"Player {player['id']} not found."),
        ("/lieux", venue, f"Venue {venue['id']} not found."),
    ):
        for response in (
            api_b.get(f"{base}/{row['id']}"),
            api_b.patch(f"{base}/{row['id']}", json={"name": "Intrus"}),
            api_b.delete(f"{base}/{row['id']}"),
        ):
            assert response.status_code == 404, response.request.url
            assert response.json()["detail"] == message


def test_tournament_and_game_routes_render_a_plain_404_for_another_accounts_row(
    two_accounts,
):
    """Lot 7, B2: tournaments and games, including through a nested reference (a game of
    B that targets A's deck, tournament, venue or player). The detail of the refusals
    is in `test_play_routes.py`.
    """
    api_a, api_b = two_accounts
    tournament = api_a.post(
        "/tournois", json={"name": "Open", "start_date": "2026-10-24"}
    ).json()
    deck = api_a.post("/decks", json={"name": "Deck privé A"}).json()
    venue = api_a.post("/lieux", json={"name": "Bar"}).json()
    marc = api_a.post("/joueurs", json={"name": "Marc"}).json()
    game = api_a.post(
        "/parties",
        json={
            "played_at": "2026-10-24T20:00:00+02:00",
            "player_count": 5,
            "participations": [{"player": {"me": True}}],
        },
    ).json()
    table = {"participations": [{"player": {"me": True}}]}
    for response, noun, ident in (
        (api_b.get(f"/tournois/{tournament['id']}"), "Tournament", tournament["id"]),
        (api_b.get(f"/parties/{game['id']}"), "Game", game["id"]),
        (
            api_b.put(f"/parties/{game['id']}/participations", json=table),
            "Game",
            game["id"],
        ),
        (api_b.delete(f"/parties/{game['id']}"), "Game", game["id"]),
    ):
        assert response.status_code == 404, response.request.url
        assert response.json()["detail"] == f"{noun} {ident} not found."
    base = {
        "played_at": "2026-10-24T20:00:00+02:00",
        "player_count": 5,
        "participations": [{"player": {"me": True}}],
    }
    nested = [
        (
            {"tournament": {"tournament_id": tournament["id"]}, "round_type": "final"},
            "Tournament",
        ),
        ({"venue": {"venue_id": venue["id"]}}, "Venue"),
        (
            {
                "participations": [
                    {"player": {"me": True}, "deck": {"deck_id": deck["id"]}}
                ]
            },
            "Deck",
        ),
        (
            {
                "participations": [
                    {"player": {"me": True}},
                    {"player": {"player_id": marc["id"]}},
                ]
            },
            "Player",
        ),
    ]
    for extra, noun in nested:
        response = api_b.post("/parties", json={**base, **extra})
        assert response.status_code == 404, extra
        assert response.json()["detail"].startswith(f"{noun} ")
    assert api_b.get("/parties").json() == []
    assert api_b.get("/tournois").json() == []


def test_deck_list_of_b_never_shows_a_s_deck(two_accounts):
    api_a, api_b = two_accounts
    deck_a = api_a.post("/decks", json={"name": "Deck privé A"}).json()
    api_b.post("/decks", json={"name": "Deck de B"})

    listed = api_b.get("/decks", params={"state": "all"}).json()

    assert all(deck["id"] != deck_a["id"] for deck in listed)
    assert any(deck["name"] == "Deck de B" for deck in listed)


# ---------------------------------------------------------------------------
# Stock: a (card, language, set) key owned by A does not exist for B, and the message
# does not distinguish this case from a really unknown key.
# ---------------------------------------------------------------------------


def test_stock_entry_of_a_is_a_plain_404_for_b(two_accounts, db):
    """`GET`/`PATCH`/`DELETE` of an entry only A owns: B receives the same 404, with the
    same message, as a key that exists for nobody: nothing must distinguish "this key
    belongs to someone else" from "this key does not exist".
    """
    api_a, api_b = two_accounts
    add_languages(db, "EN")
    card = make_card(db, "Nefertiti")
    printing = make_printing(db, card)
    db.commit()
    key = f"{card.id}/EN/{printing.card_set_id}"

    created = api_a.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity_owned": 3,
        },
    )
    assert created.status_code == 201

    truly_unknown = api_b.get(f"/stock/{card.id}/EN/999999")
    assert truly_unknown.status_code == 404

    get_response = api_b.get(f"/stock/{key}")
    patch_response = api_b.patch(f"/stock/{key}", json={"quantity_owned": 1})
    delete_response = api_b.delete(f"/stock/{key}")

    for response in (get_response, patch_response, delete_response):
        assert response.status_code == 404, response.request.url
        assert response.json()["detail"] == truly_unknown.json()["detail"].replace(
            "999999", str(printing.card_set_id)
        )


def test_stock_list_of_b_never_shows_a_s_entries(two_accounts, db):
    api_a, api_b = two_accounts
    add_languages(db, "EN")
    card = make_card(db, "Nefertiti")
    printing = make_printing(db, card)
    db.commit()
    api_a.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity_owned": 3,
        },
    )

    listed = api_b.get("/stock").json()

    assert listed == []


def named(client) -> set[str]:
    """The storage names of an account, without the reserved "Non rangé" (created at the
    first write, outside these fixtures).
    """
    listed = client.get("/inventaires").json()
    return {i["name"] for i in listed if i["kind"] != "unsorted"}


def test_inventory_routes_render_a_plain_404_for_another_accounts_inventory(
    two_accounts, db
):
    """Lot 14, step E: the six new operations (`/inventaires` and `/stock/transferts`)
    return the same 404, with the same message as an unknown identifier, for another
    account's storage, never 403; and another account's storage is designated neither
    as a query parameter nor in the `InventoryRef` of a collection write.
    """
    api_a, api_b = two_accounts
    add_languages(db, "EN")
    card = make_card(db, "Nefertiti")
    printing = make_printing(db, card)
    db.commit()
    theirs = api_a.post("/inventaires", json={"name": "Chez A", "kind": "binder"})
    assert theirs.status_code == 201
    theirs_id = theirs.json()["id"]
    mine = api_b.post("/inventaires", json={"name": "Chez B", "kind": "box"}).json()

    unknown = api_b.get("/inventaires/999999")
    assert unknown.status_code == 404
    expected = unknown.json()["detail"].replace("999999", str(theirs_id))

    key = f"/stock/{card.id}/EN/{printing.card_set_id}"
    entry = {
        "card_id": card.id,
        "language_code": "EN",
        "card_set_id": printing.card_set_id,
        "quantity_owned": 2,
    }
    assert (
        api_a.post(
            "/stock", json={**entry, "inventory": {"inventory_id": theirs_id}}
        ).status_code
        == 201
    )
    transfer = {
        "source": {"inventory_id": theirs_id},
        "destination": {"inventory_id": mine["id"]},
        "card_id": card.id,
        "language_code": "EN",
        "card_set_id": printing.card_set_id,
        "quantity": 1,
    }
    for response in (
        api_b.get(f"/inventaires/{theirs_id}"),
        api_b.patch(f"/inventaires/{theirs_id}", json={"notes": "Intrus"}),
        api_b.delete(f"/inventaires/{theirs_id}"),
        api_b.get(f"/stock?inventory_id={theirs_id}"),
        api_b.get(f"{key}?inventory_id={theirs_id}"),
        api_b.patch(
            f"{key}?inventory_id={theirs_id}", json={"quantity_owned": 1}
        ),
        api_b.delete(f"{key}?inventory_id={theirs_id}"),
        api_b.post("/stock", json={**entry, "inventory": {"inventory_id": theirs_id}}),
        api_b.post("/stock/transferts", json=transfer),
        api_b.post(
            "/stock/transferts",
            json={
                **transfer,
                "source": {"inventory_id": mine["id"]},
                "destination": {"inventory_id": theirs_id},
            },
        ),
    ):
        assert response.status_code == 404, response.request.url
        assert response.json()["detail"] == expected, response.request.url

    # Nothing moved for A, and B received nothing.
    assert api_a.get(f"/inventaires/{theirs_id}").json()["copy_count"] == 2
    assert named(api_a) == {"Chez A"}
    assert named(api_b) == {"Chez B"}
    assert api_b.get("/stock").json() == []


def test_the_inventory_list_and_stock_of_b_never_show_a_s_inventories(
    two_accounts, db
):
    api_a, api_b = two_accounts
    add_languages(db, "EN")
    card = make_card(db, "Nefertiti")
    printing = make_printing(db, card)
    db.commit()
    mine = api_a.post("/inventaires", json={"name": "Chez A", "kind": "binder"}).json()
    api_a.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity_owned": 3,
            "inventory": {"inventory_id": mine["id"]},
        },
    )
    assert named(api_b) == set()
    assert named(api_a) == {"Chez A"}
    assert api_b.get("/stock").json() == []
    # A's "Non rangé" (created by a write without storage) stays invisible to B.
    api_a.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity_owned": 1,
        },
    )
    unsorted_a = next(
        i["id"] for i in api_a.get("/inventaires").json() if i["kind"] == "unsorted"
    )
    assert api_b.get(f"/inventaires/{unsorted_a}").status_code == 404


def test_sync_inventory_operations_never_reach_another_accounts_inventory(
    two_accounts, db
):
    """Lot 14: `/sync` returns `not_found` for another account's storage (write,
    transfer, deletion, update), without effect for A.
    """
    api_a, api_b = two_accounts
    add_languages(db, "EN")
    card = make_card(db, "Nefertiti")
    printing = make_printing(db, card)
    db.commit()
    chez_a = {"name": "Chez A", "kind": "binder"}
    theirs = api_a.post("/inventaires", json=chez_a).json()
    mine = api_b.post("/inventaires", json={"name": "Chez B", "kind": "box"}).json()

    def operation(type_: str, **fields) -> dict:
        return {
            "type": type_,
            "operation_id": str(uuid4()),
            "recorded_at": RECORDED_AT,
            **fields,
        }

    stock_key = {
        "card_id": card.id,
        "language_code": "EN",
        "card_set_id": printing.card_set_id,
    }
    reply = api_b.post(
        "/sync",
        json={
            "operations": [
                operation(
                    "stock.upsert",
                    data={
                        **stock_key,
                        "quantity_owned": 1,
                        "inventory": {"inventory_id": theirs["id"]},
                    },
                ),
                operation(
                    "stock.delete",
                    **stock_key,
                    inventory={"inventory_id": theirs["id"]},
                ),
                operation(
                    "stock.transfer",
                    data={
                        **stock_key,
                        "quantity": 1,
                        "source": {"inventory_id": mine["id"]},
                        "destination": {"inventory_id": theirs["id"]},
                    },
                ),
                operation(
                    "inventory.update",
                    inventory={"inventory_id": theirs["id"]},
                    data={"notes": "Intrus"},
                ),
                operation(
                    "inventory.delete", inventory={"inventory_id": theirs["id"]}
                ),
            ]
        },
    )
    assert reply.status_code == 200, reply.text
    results = reply.json()["results"]
    assert [r["outcome"] for r in results] == ["rejected"] * 5
    assert [r["error"]["code"] for r in results] == ["not_found"] * 5
    assert api_a.get(f"/inventaires/{theirs['id']}").json()["notes"] is None
    assert api_a.get("/stock").json() == []
    assert api_b.get("/stock").json() == []


# ---------------------------------------------------------------------------
# Roles: `POST /langues` (together with `test_auth_routes.py`)
# ---------------------------------------------------------------------------


def test_create_language_by_role_level_not_by_name(api_client_factory, db):
    """401 without session, 403 for `user`, 201 for `admin`: the comparison is made by
    level (`role.level`), never by the role's name
    (`docs/lots/06-comptes/decisions.md`, P4).
    """
    make_account(
        db, email="role-user@example.com", username="role-user", role=UserRole.USER
    )
    make_account(
        db, email="role-admin@example.com", username="role-admin", role=UserRole.ADMIN
    )
    db.commit()

    anonymous = api_client_factory()
    user_client = api_client_factory()
    admin_client = api_client_factory()
    log_in(user_client, "role-user@example.com", DEFAULT_PASSWORD)
    log_in(admin_client, "role-admin@example.com", DEFAULT_PASSWORD)

    body = {"code": "DE", "label": "Allemand"}
    assert anonymous.post("/langues", json=body).status_code == 401
    assert user_client.post("/langues", json=body).status_code == 403
    assert admin_client.post("/langues", json=body).status_code == 201


# ---------------------------------------------------------------------------
# `/sync` in full: idempotence and references per account
# ---------------------------------------------------------------------------


def test_sync_mismatched_replay_is_only_detected_within_an_account(two_accounts):
    """Same `operation_id`, different bodies, sent by two different accounts: each is
    new for its account, it is never a `mismatched_replay`; that verdict must only
    compare within a same account (`docs/lots/06-comptes/decisions.md`, the section
    on existence oracles).
    """
    api_a, api_b = two_accounts
    shared_operation_id = str(uuid4())

    # Fixed bodies (including their `client_ref`): the idempotency key bears on the
    # whole body, a `client_ref` regenerated at each call would have made A look
    # "different from itself" at replay and skewed the test.
    body_a = {
        "operations": [
            {
                "type": "deck.create",
                "operation_id": shared_operation_id,
                "recorded_at": RECORDED_AT,
                "client_ref": str(uuid4()),
                "data": {"name": "Deck de A"},
            }
        ]
    }
    body_b = {
        "operations": [
            {
                "type": "deck.create",
                "operation_id": shared_operation_id,
                "recorded_at": RECORDED_AT,
                "client_ref": str(uuid4()),
                "data": {"name": "Deck de B"},
            }
        ]
    }

    result_a = api_a.post("/sync", json=body_a)
    # Same key, different body (different name and `client_ref`), for another account: a
    # `mismatched_replay` would be a leak (it would reveal that the key already exists
    # elsewhere). It must be a new application.
    result_b = api_b.post("/sync", json=body_b)

    outcome_a = result_a.json()["results"][0]
    outcome_b = result_b.json()["results"][0]
    assert outcome_a["outcome"] == "applied"
    assert outcome_b["outcome"] == "applied"
    assert outcome_a["resource"]["deck_id"] != outcome_b["resource"]["deck_id"]

    # Replaying for A, identically, stays an ordinary replay (same account, same body):
    # B's key did not disturb it.
    replay_a = api_a.post("/sync", json=body_a)
    assert replay_a.json()["results"][0]["outcome"] == "replayed"

    # Replaying for A with B's body (same key, A's account, body different from its
    # own): this time it is indeed a `mismatched_replay`, within the account.
    conflicting = api_a.post("/sync", json=body_b)
    assert conflicting.json()["results"][0]["outcome"] == "rejected"
    assert conflicting.json()["results"][0]["error"]["code"] == "mismatched_replay"


def test_sync_client_ref_shared_by_both_accounts_resolves_separately(two_accounts):
    """The same `client_ref`, used by A and by B, designates a deck for each, never the
    same, never the other's.
    """
    api_a, api_b = two_accounts
    shared_ref = str(uuid4())

    def create(name: str) -> dict:
        return {
            "operations": [
                {
                    "type": "deck.create",
                    "operation_id": str(uuid4()),
                    "recorded_at": RECORDED_AT,
                    "client_ref": shared_ref,
                    "data": {"name": name},
                }
            ]
        }

    created_a = api_a.post("/sync", json=create("Deck A")).json()["results"][0]
    created_b = api_b.post("/sync", json=create("Deck B")).json()["results"][0]
    assert created_a["outcome"] == created_b["outcome"] == "applied"
    deck_id_a = created_a["resource"]["deck_id"]
    deck_id_b = created_b["resource"]["deck_id"]
    assert deck_id_a != deck_id_b

    def update_via_ref() -> dict:
        return {
            "operations": [
                {
                    "type": "deck.update",
                    "operation_id": str(uuid4()),
                    "recorded_at": RECORDED_AT,
                    "deck": {"client_ref": shared_ref},
                    "data": {"notes": "touché"},
                }
            ]
        }

    updated_a = api_a.post("/sync", json=update_via_ref()).json()["results"][0]
    updated_b = api_b.post("/sync", json=update_via_ref()).json()["results"][0]
    assert updated_a["resource"]["deck_id"] == deck_id_a
    assert updated_b["resource"]["deck_id"] == deck_id_b

    assert api_a.get(f"/decks/{deck_id_a}").json()["notes"] == "touché"
    assert api_b.get(f"/decks/{deck_id_b}").json()["notes"] == "touché"


def test_sync_operation_id_applied_by_a_then_by_b_counts_twice(two_accounts):
    """Same `operation_id`, same body, sent by A then by B: applies twice, once per
    account, never a replay borrowed from the other.
    """
    api_a, api_b = two_accounts
    shared_operation_id = str(uuid4())

    def batch() -> dict:
        return {
            "operations": [
                {
                    "type": "deck.create",
                    "operation_id": shared_operation_id,
                    "recorded_at": RECORDED_AT,
                    "client_ref": str(uuid4()),
                    "data": {"name": "Même clé, deux comptes"},
                }
            ]
        }

    outcome_a = api_a.post("/sync", json=batch()).json()["results"][0]
    outcome_b = api_b.post("/sync", json=batch()).json()["results"][0]

    assert outcome_a["outcome"] == "applied"
    assert outcome_b["outcome"] == "applied"
    assert outcome_a["resource"]["deck_id"] != outcome_b["resource"]["deck_id"]
    assert api_a.get(f"/decks/{outcome_a['resource']['deck_id']}").status_code == 200
    assert api_b.get(f"/decks/{outcome_b['resource']['deck_id']}").status_code == 200


def test_unauthenticated_sync_never_touches_the_journal_even_with_a_full_batch(
    api, db
):
    """Variant of `test_lot6_isolation.py` (which only sends one operation): a batch of
    several operations, all different, leaves nothing in the journal either without a
    session: no partial application.
    """
    response = api.post(
        "/sync",
        json={
            "operations": [
                _deck_create_operation("Jamais créé 1"),
                _deck_create_operation("Jamais créé 2"),
            ]
        },
    )
    assert response.status_code == 401
    assert db.scalars(select(SyncOperation)).first() is None
