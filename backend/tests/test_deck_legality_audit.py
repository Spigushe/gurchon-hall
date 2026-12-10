"""Légalité et statut d'un deck : frontières de dates, variantes, combinaisons.

Complète `test_api_decks.py`. Depuis le Lot 17 (P11), le statut se calcule à la
lecture (légal et sans proxy : complet) ; plus aucun passage n'est refusé.
Toutes les dates d'évaluation sont explicites (`get_legality(..., on=...)`) ou
figées (`_today` remplacée) : aucun test ne
dépend de l'horloge, donc aucun ne bascule au passage de minuit UTC.
"""

from datetime import date, timedelta

import pytest

from app.models import CardCategory
from app.services import decks
from tests.helpers import (
    add_languages,
    default_user_id,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
)

DAY = date(2026, 6, 15)
LIBRARY = CardCategory.LIBRARY


@pytest.fixture
def api(api, db):
    """`api` authentifié par défaut (Lot 6) : ce module teste la légalité des
    decks, pas l'authentification elle-même."""
    return login_default_account(api, db)


@pytest.fixture
def frozen_today(monkeypatch):
    """Le service croit que nous sommes le 15 juin 2026."""
    monkeypatch.setattr(decks, "_today", lambda: DAY)
    return DAY


def add_line(api, deck_id, card_id, card_set_id, language="EN", quantity=1, proxy=0):
    return api.post(
        f"/decks/{deck_id}/cartes",
        json={
            "card_id": card_id,
            "language_code": language,
            "card_set_id": card_set_id,
            "quantity": quantity,
            "proxy_quantity": proxy,
        },
    )


def build(api, db, *specs, name="Deck"):
    """Un deck composé des cartes décrites, chacune possédée en quantité voulue.

    Une spec est un dict : `name`, `quantity`, `category` (crypt par défaut) et
    tout champ de `Card` (`group_code`, `advanced`, `banned_on`, `legal_from`).
    """
    add_languages(db, "EN", "FR")
    made = []
    for spec in specs:
        fields = dict(spec)
        quantity = fields.pop("quantity")
        category = fields.pop("category", CardCategory.CRYPT)
        card = make_card(db, fields.pop("name"), category=category, **fields)
        copy = make_copy(db, card, quantity_owned=quantity)
        made.append((card, copy.card_set_id, quantity))
    deck = make_deck(db, name)
    db.commit()
    for card, card_set_id, quantity in made:
        response = add_line(api, deck.id, card.id, card_set_id, quantity=quantity)
        assert response.status_code == 201
    return deck


def crypt(name="Vampire", quantity=12, group="G1", **fields):
    return {"name": name, "quantity": quantity, "group_code": group, **fields}


def library(name="Livre", quantity=60, **fields):
    return {"name": name, "quantity": quantity, "category": LIBRARY, **fields}


def legal_deck(api, db, **extra_crypt):
    return build(api, db, crypt(**extra_crypt), library())


def activate(api, deck_id, **fields):
    """La demande de passage en `active` d'avant le Lot 17 : `status` reste
    accepté par `PATCH /decks/{id}`, sans effet (P11)."""
    return api.patch(f"/decks/{deck_id}", json={"status": "active", **fields})


def status_of(api, deck_id) -> str:
    return api.get(f"/decks/{deck_id}").json()["status"]


# Le message de refus d'avant le Lot 17, qui ne doit plus jamais paraître.
REFUSAL = "Un deck illégal ne devrait pas être monté"


def issue_starting_with(body, prefix):
    (issue,) = [i for i in body["issues"] if i.startswith(prefix)]
    return issue


# --- Frontière de dates : service, date explicite ---------------------------


@pytest.mark.parametrize(
    ("offset", "banned"),
    [(-30, False), (-1, False), (0, True), (1, True), (400, True)],
)
def test_ban_boundary_is_inclusive_on_the_ban_day(api, db, offset, banned):
    deck = build(api, db, crypt(banned_on=DAY), library())

    on = DAY + timedelta(days=offset)
    result = decks.get_legality(db, default_user_id(db), deck.id, on=on)

    assert result.evaluated_on == on
    assert [c.name for c in result.banned_cards] == (["Vampire"] if banned else [])
    assert result.is_legal is (not banned)
    assert result.not_yet_legal_cards == []


@pytest.mark.parametrize(
    ("offset", "early"),
    [(-400, True), (-1, True), (0, False), (1, False), (30, False)],
)
def test_legality_boundary_is_inclusive_on_the_legal_day(api, db, offset, early):
    deck = build(api, db, crypt(legal_from=DAY), library())

    on = DAY + timedelta(days=offset)
    result = decks.get_legality(db, default_user_id(db), deck.id, on=on)

    early_names = [c.name for c in result.not_yet_legal_cards]
    assert early_names == (["Vampire"] if early else [])
    assert result.is_legal is (not early)
    assert result.banned_cards == []


@pytest.mark.parametrize(
    ("offset", "banned", "early"),
    [
        (-11, False, True),  # avant l'entrée en légalité
        (-10, False, False),  # le jour de l'entrée : jouable
        (-1, False, False),
        (0, True, False),  # le jour du ban : banni
        (5, True, False),
    ],
)
def test_a_card_with_both_dates_follows_the_timeline(api, db, offset, banned, early):
    deck = build(
        api,
        db,
        crypt(legal_from=DAY - timedelta(days=10), banned_on=DAY),
        library(),
    )

    on = DAY + timedelta(days=offset)
    result = decks.get_legality(db, default_user_id(db), deck.id, on=on)

    assert bool(result.banned_cards) is banned
    assert bool(result.not_yet_legal_cards) is early
    assert result.is_legal is (not banned and not early)


def test_a_card_without_any_date_is_legal_at_any_date(api, db):
    deck = legal_deck(api, db)

    for on in (date(1990, 1, 1), DAY, date(2999, 12, 31)):
        result = decks.get_legality(db, default_user_id(db), deck.id, on=on)
        assert result.is_legal is True, on
        assert (result.banned_cards, result.not_yet_legal_cards) == ([], [])


def test_the_verdict_can_be_replayed_at_two_dates_on_the_same_deck(api, db):
    deck = build(api, db, crypt(banned_on=DAY), library())
    uid = default_user_id(db)
    the_day_before = DAY - timedelta(days=1)

    before = decks.get_legality(db, uid, deck.id, on=the_day_before)
    after = decks.get_legality(db, uid, deck.id, on=DAY)
    again = decks.get_legality(db, uid, deck.id, on=the_day_before)

    assert (before.is_legal, after.is_legal, again.is_legal) == (True, False, True)


def test_the_http_verdict_is_dated_by_the_service_clock(api, db, frozen_today):
    deck = legal_deck(api, db)

    body = api.get(f"/decks/{deck.id}/legalite").json()

    assert body["evaluated_on"] == DAY.isoformat()


@pytest.mark.parametrize(
    ("banned_on", "expected_banned"),
    [(DAY - timedelta(days=1), True), (DAY, True), (DAY + timedelta(days=1), False)],
)
def test_the_http_ban_boundary_follows_the_service_clock(
    api, db, frozen_today, banned_on, expected_banned
):
    deck = build(api, db, crypt(banned_on=banned_on), library())

    body = api.get(f"/decks/{deck.id}/legalite").json()

    assert bool(body["banned_cards"]) is expected_banned
    assert body["is_legal"] is (not expected_banned)


# --- Variantes d'un même nom -------------------------------------------------


def test_the_base_variant_is_designated_when_only_it_is_banned(api, db):
    deck = build(
        api,
        db,
        crypt("Theo Bell", 6, "G2", banned_on=DAY),
        crypt("Theo Bell", 6, "G2", advanced=True),
        library(),
    )

    body = decks.get_legality(db, default_user_id(db), deck.id, on=DAY).model_dump()

    (card,) = body["banned_cards"]
    assert (card["group_code"], card["advanced"]) == ("G2", False)
    (issue,) = [i for i in body["issues"] if i.startswith("Carte(s) bannie")]
    assert "Theo Bell (G2)" in issue and "Adv" not in issue


def test_only_the_banned_group_variant_is_designated(api, db):
    deck = build(
        api,
        db,
        crypt("Theo Bell", 6, "G2", banned_on=DAY),
        crypt("Theo Bell", 6, "G6"),
        library(),
    )

    body = decks.get_legality(db, default_user_id(db), deck.id, on=DAY).model_dump()

    assert [c["group_code"] for c in body["banned_cards"]] == ["G2"]
    issue = issue_starting_with(body, "Carte(s) bannie")
    assert "Theo Bell (G2)" in issue and "G6" not in issue
    assert body["crypt_groups"] == ["G2", "G6"]  # illégal aussi par les groupes


def test_only_the_early_variant_is_designated_as_not_yet_legal(api, db):
    deck = build(
        api,
        db,
        crypt("Theo Bell", 6, "G2", advanced=True, legal_from=DAY),
        crypt("Theo Bell", 6, "G2"),
        library(),
    )

    verdict = decks.get_legality(
        db, default_user_id(db), deck.id, on=DAY - timedelta(days=1)
    )
    body = verdict.model_dump()

    (card,) = body["not_yet_legal_cards"]
    assert (card["group_code"], card["advanced"]) == ("G2", True)
    issue = issue_starting_with(body, "Carte(s) pas encore")
    assert "Theo Bell (G2, Adv)" in issue


def test_both_variants_are_designated_when_both_are_banned(api, db):
    deck = build(
        api,
        db,
        crypt("Theo Bell", 6, "G2", banned_on=DAY),
        crypt("Theo Bell", 6, "G2", advanced=True, banned_on=DAY),
        library(),
    )

    body = decks.get_legality(db, default_user_id(db), deck.id, on=DAY).model_dump()

    assert [(c["group_code"], c["advanced"]) for c in body["banned_cards"]] == [
        ("G2", False),
        ("G2", True),
    ]
    issue = issue_starting_with(body, "Carte(s) bannie")
    assert "Theo Bell (G2), Theo Bell (G2, Adv)" in issue


def test_two_distinct_same_name_cards_only_the_banned_one_is_reported(api, db):
    banned = library("Doublon", 1, banned_on=DAY - timedelta(days=5))
    fine = library("Doublon", 1)
    deck = build(api, db, crypt(), library(), banned, fine)

    body = decks.get_legality(db, default_user_id(db), deck.id, on=DAY).model_dump()

    assert len(body["banned_cards"]) == 1


def test_two_distinct_same_name_cards_only_the_early_one_is_reported(api, db):
    early = library("Doublon", 1, legal_from=DAY + timedelta(days=5))
    fine = library("Doublon", 1)
    deck = build(api, db, crypt(), library(), early, fine)

    body = decks.get_legality(db, default_user_id(db), deck.id, on=DAY).model_dump()

    assert len(body["not_yet_legal_cards"]) == 1


def test_a_banned_card_in_two_printings_is_reported_once(api, db):
    """Lot 4, B2 : les effectifs additionnent une même carte sur toutes ses
    impressions, et `banned_cards` la signale une seule fois, pas une par
    extension possédée."""
    add_languages(db, "EN")
    vampire = make_card(
        db, "Vampire Banni", group_code="G1", banned_on=DAY - timedelta(days=1)
    )
    book = make_card(db, "Livre", category=LIBRARY)
    copy_a = make_copy(db, vampire, quantity_owned=6)
    copy_b = make_copy(db, vampire, quantity_owned=6)
    book_copy = make_copy(db, book, quantity_owned=60)
    deck = make_deck(db)
    db.commit()
    added_a = add_line(api, deck.id, vampire.id, copy_a.card_set_id, quantity=6)
    assert added_a.status_code == 201
    added_b = add_line(api, deck.id, vampire.id, copy_b.card_set_id, quantity=6)
    assert added_b.status_code == 201
    added_book = add_line(api, deck.id, book.id, book_copy.card_set_id, quantity=60)
    assert added_book.status_code == 201

    body = decks.get_legality(db, default_user_id(db), deck.id, on=DAY)

    # Les deux lignes (deux extensions différentes) s'additionnent bien.
    assert body.crypt_count == 12
    # Mais la carte n'est signalée qu'une fois.
    assert [c.id for c in body.banned_cards] == [vampire.id]
    assert body.is_legal is False


def test_same_name_cards_count_separately_in_the_deck_sizes(api, db):
    deck = build(
        api, db, crypt("Homonyme", 6, "G1"), crypt("Homonyme", 6, "G1"), library()
    )

    body = decks.get_legality(db, default_user_id(db), deck.id, on=DAY)

    assert body.crypt_count == 12
    assert body.is_legal is True



# --- Effectifs : proxies et deux langues ------------------------------------


def test_proxies_count_in_the_deck_sizes(api, db):
    """Un deck tout en proxy est légal (les proxies comptent dans les
    effectifs), mais il joue des proxies : il est en préparation (Lot 17, P11)."""
    add_languages(db, "EN")
    vampire = make_card(db, "Vampire", group_code="G1")
    book = make_card(db, "Livre", category=LIBRARY)
    vampire_copy = make_copy(db, vampire, quantity_owned=0)
    book_copy = make_copy(db, book, quantity_owned=0)
    deck = make_deck(db, proxy_allowed=True)
    db.commit()
    added_vampire = add_line(
        api, deck.id, vampire.id, vampire_copy.card_set_id, quantity=12, proxy=12
    )
    assert added_vampire.status_code == 201
    added_book = add_line(
        api, deck.id, book.id, book_copy.card_set_id, quantity=60, proxy=60
    )
    assert added_book.status_code == 201

    result = decks.get_legality(db, default_user_id(db), deck.id, on=DAY)

    assert (result.crypt_count, result.library_count) == (12, 60)
    assert result.is_legal is True
    assert status_of(api, deck.id) == "draft"


# --- Statut calculé (Lot 17, P11) : chaque règle, aucun refus ---------------
#
# Le statut se déduit de la liste à chaque lecture : `active` (complet) si le
# deck est légal au jour du serveur et ne joue aucun proxy, `draft` sinon.
# `status` reste accepté par `PATCH /decks/{id}`, sans effet : le passage à
# `active` n'est plus jamais refusé, et le message « Un deck illégal ne devrait
# pas être monté » n'existe plus.


@pytest.mark.parametrize(
    ("crypt_quantity", "library_quantity"),
    [(11, 60), (0, 60), (12, 59), (12, 91)],
)
def test_each_size_rule_keeps_the_deck_in_preparation(
    api, db, frozen_today, crypt_quantity, library_quantity
):
    specs = [library(quantity=library_quantity)]
    if crypt_quantity:
        specs.insert(0, crypt(quantity=crypt_quantity))
    deck = build(api, db, *specs)

    assert status_of(api, deck.id) == "draft"
    response = activate(api, deck.id)
    assert response.status_code == 200
    assert response.json()["status"] == "draft"
    assert REFUSAL not in response.text


@pytest.mark.parametrize(("crypt_quantity", "library_quantity"), [(12, 60), (12, 90)])
def test_a_legal_deck_without_proxy_is_complete_on_the_size_boundaries(
    api, db, frozen_today, crypt_quantity, library_quantity
):
    deck = build(
        api, db, crypt(quantity=crypt_quantity), library(quantity=library_quantity)
    )

    assert status_of(api, deck.id) == "active"


def test_non_adjacent_groups_keep_the_deck_in_preparation(api, db, frozen_today):
    deck = build(api, db, crypt("A", 6, "G1"), crypt("B", 6, "G3"), library())

    assert status_of(api, deck.id) == "draft"
    assert activate(api, deck.id).status_code == 200
    assert status_of(api, deck.id) == "draft"


def test_adjacent_groups_and_any_make_a_complete_deck(api, db, frozen_today):
    deck = build(
        api,
        db,
        crypt("A", 4, "G1"),
        crypt("B", 4, "G2"),
        crypt("C", 4, "Any"),
        library(),
    )

    assert status_of(api, deck.id) == "active"


@pytest.mark.parametrize(
    ("banned_on", "status"),
    [
        (DAY - timedelta(days=1), "draft"),
        (DAY, "draft"),
        (DAY + timedelta(days=1), "active"),
    ],
)
def test_the_status_follows_the_ban_boundary(api, db, frozen_today, banned_on, status):
    deck = build(api, db, crypt(banned_on=banned_on), library())

    assert status_of(api, deck.id) == status


@pytest.mark.parametrize(
    ("legal_from", "status"),
    [
        (DAY - timedelta(days=1), "active"),
        (DAY, "active"),
        (DAY + timedelta(days=1), "draft"),
    ],
)
def test_the_status_follows_the_legal_date_boundary(
    api, db, frozen_today, legal_from, status
):
    deck = build(api, db, crypt(), library(legal_from=legal_from))

    assert status_of(api, deck.id) == status


def test_a_status_patch_is_ignored_and_the_other_fields_apply(api, db, frozen_today):
    """Avant le Lot 17, un passage refusé n'appliquait rien de la requête. Le
    champ est désormais sans effet, et les autres champs passent."""
    deck = build(api, db, crypt(quantity=11), library())

    response = activate(api, deck.id, notes="passe désormais")

    assert response.status_code == 200
    body = api.get(f"/decks/{deck.id}").json()
    assert (body["status"], body["notes"]) == ("draft", "passe désormais")


def test_a_draft_patch_never_takes_a_complete_deck_out_of_complete(
    api, db, frozen_today
):
    deck = legal_deck(api, db)

    response = api.patch(f"/decks/{deck.id}", json={"status": "draft"})

    assert response.status_code == 200
    assert response.json()["status"] == "active"


def test_creating_a_deck_as_active_is_accepted_and_gives_a_draft(api, db):
    """Un deck neuf est vide, donc illégal : avant le Lot 17, 409."""
    response = api.post("/decks", json={"name": "Neuf", "status": "active"})

    assert response.status_code == 201
    assert response.json()["status"] == "draft"


# --- Le statut change sans écriture ------------------------------------------


def test_a_removal_that_makes_the_deck_illegal_puts_it_in_preparation(
    api, db, frozen_today
):
    deck = legal_deck(api, db)
    assert status_of(api, deck.id) == "active"
    library_line = api.get(f"/decks/{deck.id}").json()["cards"][1]
    library_id = library_line["card_id"]
    library_set_id = library_line["card_set_id"]

    delete_url = f"/decks/{deck.id}/cartes/{library_id}/EN/{library_set_id}"
    assert api.delete(delete_url).status_code == 204

    assert status_of(api, deck.id) == "draft"
    verdict = api.get(f"/decks/{deck.id}/legalite").json()
    assert (verdict["is_legal"], verdict["library_count"]) == (False, 0)
    # Le deck reste modifiable et archivable : la légalité ne gate rien.
    assert api.patch(f"/decks/{deck.id}", json={"notes": "cassé"}).status_code == 200
    assert api.patch(f"/decks/{deck.id}", json={"archived": True}).status_code == 200


def test_the_ban_day_puts_a_complete_deck_in_preparation_without_any_write(
    api, db, monkeypatch
):
    deck = build(api, db, crypt(banned_on=DAY + timedelta(days=1)), library())
    monkeypatch.setattr(decks, "_today", lambda: DAY)
    assert status_of(api, deck.id) == "active"

    monkeypatch.setattr(decks, "_today", lambda: DAY + timedelta(days=1))

    assert status_of(api, deck.id) == "draft"
    assert api.get(f"/decks/{deck.id}/legalite").json()["is_legal"] is False


def test_the_legal_day_makes_a_deck_complete_without_any_write(api, db, monkeypatch):
    """Une extension importée avant sa sortie : le deck qui joue ses cartes
    devient complet le jour de leur entrée en légalité."""
    deck = build(api, db, crypt(), library(legal_from=DAY + timedelta(days=1)))
    monkeypatch.setattr(decks, "_today", lambda: DAY)
    assert status_of(api, deck.id) == "draft"

    monkeypatch.setattr(decks, "_today", lambda: DAY + timedelta(days=1))

    assert status_of(api, deck.id) == "active"


# --- Statut et archivage -----------------------------------------------------


@pytest.mark.parametrize(("crypt_quantity", "status"), [(12, "active"), (11, "draft")])
def test_an_archived_deck_follows_the_same_rule(
    api, db, frozen_today, crypt_quantity, status
):
    deck = build(api, db, crypt(quantity=crypt_quantity), library())
    assert api.patch(f"/decks/{deck.id}", json={"archived": True}).status_code == 200

    assert status_of(api, deck.id) == status


def test_a_status_with_archiving_in_one_patch_archives_and_ignores_the_status(
    api, db, frozen_today
):
    deck = build(api, db, crypt(quantity=11), library())

    response = activate(api, deck.id, archived=True)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "draft" and body["archived_at"] is not None


def test_unarchiving_with_a_status_unarchives_and_ignores_the_status(api, db):
    deck = build(api, db, crypt(quantity=11), library())
    api.patch(f"/decks/{deck.id}", json={"archived": True})

    response = activate(api, deck.id, archived=False)

    assert response.status_code == 200
    body = response.json()
    assert body["archived_at"] is None and body["status"] == "draft"


def test_a_status_alone_on_an_archived_deck_is_a_no_op(api, db, frozen_today):
    """`status` est retiré avant tout contrôle : seul, il ne laisse rien à
    appliquer, d'où un 200 sans effet, comme `{"archived": true}` seul."""
    deck = legal_deck(api, db)
    archived_at = api.patch(f"/decks/{deck.id}", json={"archived": True}).json()[
        "archived_at"
    ]

    for fields in ({}, {"archived": True}):
        response = activate(api, deck.id, **fields)
        assert response.status_code == 200, fields
        assert response.json()["archived_at"] == archived_at
    # Un autre champ reste refusé sur un deck archivé.
    refused = activate(api, deck.id, notes="non")
    assert refused.status_code == 409
    assert "archivé" in refused.json()["detail"]
