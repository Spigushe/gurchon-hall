"""`/stock` API and product deposit (`POST /bundles/{id}/stock`)."""

import pytest

from tests.helpers import (
    add_languages,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
    make_printing,
)


@pytest.fixture
def api(api, db):
    """`api` authenticated by default (Lot 6): this module does not exercise the
    authentication routes themselves, it only needs an account to pass the session
    check now required by `/stock`.
    """
    return login_default_account(api, db)


def entry(api, card_id, code="EN", *, card_set_id):
    return api.get(f"/stock/{card_id}/{code}/{card_set_id}")


def test_create_entry_returns_the_card_summary(api, db):
    add_languages(db, "EN", "FR")
    card = make_card(db, "Nefertiti")
    printing = make_printing(db, card)
    db.commit()

    response = api.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "FR",
            "card_set_id": printing.card_set_id,
            "quantity_owned": 2,
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["card_id"] == card.id
    assert body["language_code"] == "FR"
    assert body["quantity_owned"] == 2
    assert body["card"]["name"] == "Nefertiti"


def test_language_code_is_case_insensitive(api, db):
    add_languages(db, "EN", "FR")
    card = make_card(db)
    printing = make_printing(db, card)
    db.commit()

    created = api.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "fr",
            "card_set_id": printing.card_set_id,
        },
    )
    assert created.status_code == 201
    assert created.json()["language_code"] == "FR"
    found = entry(api, card.id, "fr", card_set_id=printing.card_set_id)
    assert found.status_code == 200


def test_create_duplicate_entry_conflicts(api, world):
    response = api.post(
        "/stock",
        json={
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": world.printing.card_set_id,
        },
    )
    assert response.status_code == 409
    assert "already in the collection" in response.json()["detail"]


def test_create_entry_for_unknown_card_or_language_is_404(api, db):
    add_languages(db, "EN")
    card = make_card(db)
    db.commit()

    unknown_card = api.post(
        "/stock",
        json={"card_id": 9999, "language_code": "EN", "card_set_id": 1},
    )
    unknown_language = api.post(
        "/stock",
        json={"card_id": card.id, "language_code": "ZZ", "card_set_id": 1},
    )

    assert unknown_card.status_code == 404
    assert unknown_language.status_code == 404


def test_create_entry_for_a_card_set_missing_a_printing_is_404(api, world):
    """Lot 4, D2: the pair (card, set) must be a real printing, online as through
    `/sync`. The application check (`catalog.get_printing`) runs before that of
    "already in the collection".
    """
    response = api.post(
        "/stock",
        json={
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": world.printing.card_set_id + 1,
        },
    )
    assert response.status_code == 404


def test_create_entry_in_a_real_but_unrelated_card_set_is_404(api, db, world):
    """Distinct from the previous test: here the set does exist in the catalogue
    (another card is printed in it), but not `world.card`. An unknown set and a real
    set without a printing of the card must both be a 404, never a confusion with
    another card of the same set identifier.
    """
    other_card = make_card(db, "Autre carte du catalogue")
    other_printing = make_printing(db, other_card)
    db.commit()

    response = api.post(
        "/stock",
        json={
            "card_id": world.card.id,
            "language_code": "EN",
            "card_set_id": other_printing.card_set_id,
        },
    )
    assert response.status_code == 404


def test_create_entry_rejects_a_blank_language_code(api, world):
    """Blank = empty input (422), not a language absent from the reference (404).

    The 404 was misleading: it designated a missing resource where it is the payload
    that is at fault, and an offline client replaying its queue cannot tell the two
    apart.
    """
    for blank in ("   ", "\t", "\n", "   "):
        response = api.post(
            "/stock",
            json={
                "card_id": world.card.id,
                "language_code": blank,
                "card_set_id": world.printing.card_set_id,
            },
        )
        assert response.status_code == 422, blank
        assert response.json()["detail"][0]["loc"] == ["body", "language_code"]


def test_create_entry_trims_the_language_code(api, db):
    """A code pasted with its spaces does designate the language, without 404."""
    add_languages(db, "EN", "FR")
    card = make_card(db)
    printing = make_printing(db, card)
    db.commit()

    response = api.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "  fr  ",
            "card_set_id": printing.card_set_id,
        },
    )

    assert response.status_code == 201
    assert response.json()["language_code"] == "FR"


def test_deposit_bundle_rejects_a_blank_language_code(api, world):
    response = api.post(
        f"/bundles/{world.bundle.id}/stock", json={"language_code": "  "}
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "language_code"]


def test_create_entry_rejects_negative_quantity(api, world):
    response = api.post(
        "/stock",
        json={
            "card_id": world.card.id,
            "language_code": "ES",
            "card_set_id": world.printing.card_set_id,
            "quantity_owned": -1,
        },
    )
    assert response.status_code == 422


def test_zero_owned_is_valid(api, db):
    """An entry with 0 copies is the normal case of a card played as proxy (the
    permission lives on the deck, Lot 4).
    """
    add_languages(db, "EN")
    card = make_card(db)
    printing = make_printing(db, card)
    db.commit()

    response = api.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "quantity_owned": 0,
        },
    )
    assert response.status_code == 201


def test_stock_entry_no_longer_accepts_proxy_allowed(api, db):
    """Lot 4: the proxy permission left the collection entry."""
    add_languages(db, "EN")
    card = make_card(db)
    printing = make_printing(db, card)
    db.commit()

    response = api.post(
        "/stock",
        json={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": printing.card_set_id,
            "proxy_allowed": True,
        },
    )
    assert response.status_code == 422


def test_list_stock_filters(api, db):
    add_languages(db, "EN", "FR")
    crypt = make_card(db, "Zebulon")
    library = make_card(db, "Blood Doll", category="library")
    make_copy(db, crypt, "EN")
    make_copy(db, crypt, "FR")
    make_copy(db, library, "EN")
    db.commit()

    everything = api.get("/stock").json()
    assert [row["card"]["name"] for row in everything] == [
        "Blood Doll",
        "Zebulon",
        "Zebulon",
    ]
    assert len(api.get("/stock", params={"language_code": "fr"}).json()) == 1
    assert len(api.get("/stock", params={"category": "library"}).json()) == 1
    (only,) = api.get("/stock", params={"q": "zeb", "language_code": "EN"}).json()
    assert only["card"]["name"] == "Zebulon"
    assert len(api.get("/stock", params={"limit": 1, "offset": 1}).json()) == 1


def test_search_treats_like_wildcards_literally(api, db):
    add_languages(db, "EN")
    make_copy(db, make_card(db, "Alpha"))
    db.commit()

    assert api.get("/stock", params={"q": "%"}).json() == []
    assert api.get("/stock", params={"q": "_lph"}).json() == []


def test_get_unknown_entry_is_404(api, world):
    found = entry(api, world.card.id, "ES", card_set_id=world.printing.card_set_id)
    assert found.status_code == 404


def test_patch_updates_owned_quantity_and_notes(api, world):
    url = f"/stock/{world.card.id}/EN/{world.printing.card_set_id}"
    response = api.patch(
        url,
        json={"quantity_owned": 6, "notes": "Reliure abîmée"},
    )
    assert response.status_code == 200
    assert response.json()["quantity_owned"] == 6
    assert response.json()["notes"] == "Reliure abîmée"

    cleared = api.patch(url, json={"notes": None})
    assert cleared.json()["notes"] is None
    assert cleared.json()["quantity_owned"] == 6  # field not provided = unchanged


def test_patch_rejects_null_for_non_nullable_field(api, world):
    url = f"/stock/{world.card.id}/EN/{world.printing.card_set_id}"
    response = api.patch(url, json={"quantity_owned": None})
    assert response.status_code == 422


def test_patch_cannot_drop_below_what_decks_use(api, world):
    # `world`'s deck consumes 4 real EN copies.
    url = f"/stock/{world.card.id}/EN/{world.printing.card_set_id}"
    below = api.patch(url, json={"quantity_owned": 3})
    exact = api.patch(url, json={"quantity_owned": 4})

    assert below.status_code == 409
    assert "allocated" in below.json()["detail"]
    assert exact.status_code == 200


def test_proxies_in_decks_do_not_count_against_owned_quantity(api, world):
    # 4 EN in the deck of which 3 proxies: only one real copy is consumed.
    card_set_id = world.printing.card_set_id
    api.patch(f"/decks/{world.deck.id}", json={"proxy_allowed": True})
    api.patch(
        f"/decks/{world.deck.id}/cartes/{world.card.id}/EN/{card_set_id}",
        json={"proxy_quantity": 3},
    )

    url = f"/stock/{world.card.id}/EN/{card_set_id}"
    assert api.patch(url, json={"quantity_owned": 1}).status_code == 200
    assert api.patch(url, json={"quantity_owned": 0}).status_code == 409


def test_patch_no_longer_accepts_proxy_allowed(api, world):
    """Lot 4: the proxy permission is a property of the deck, not of the collection
    entry (see `test_disabling_proxy_is_refused_while_a_line_plays_one` in
    `test_api_deck_lifecycle.py` for the equivalent refusal, on the deck side).
    """
    url = f"/stock/{world.card.id}/FR/{world.printing.card_set_id}"
    response = api.patch(url, json={"proxy_allowed": False})
    assert response.status_code == 422


def test_delete_entry(api, db):
    add_languages(db, "EN")
    card = make_card(db)
    copy = make_copy(db, card)
    db.commit()

    url = f"/stock/{card.id}/EN/{copy.card_set_id}"
    assert api.delete(url).status_code == 204
    assert entry(api, card.id, card_set_id=copy.card_set_id).status_code == 404
    assert api.delete(url).status_code == 404


def test_delete_entry_used_by_a_deck_conflicts(api, world):
    url = f"/stock/{world.card.id}/EN/{world.printing.card_set_id}"
    response = api.delete(url)

    assert response.status_code == 409
    found = entry(api, world.card.id, card_set_id=world.printing.card_set_id)
    assert found.status_code == 200


def test_deposit_bundle_adds_its_content_to_the_stock(api, world):
    # `world`'s product contains the card in 2 copies; the card is already owned in 4 EN
    # copies.
    response = api.post(
        f"/bundles/{world.bundle.id}/stock",
        json={"language_code": "en", "count": 3},
    )

    assert response.status_code == 200
    (row,) = response.json()
    assert row["card_id"] == world.card.id
    assert row["quantity_owned"] == 4 + 2 * 3
    found = entry(api, world.card.id, card_set_id=world.printing.card_set_id)
    assert found.json()["quantity_owned"] == 10


def test_deposit_bundle_does_not_touch_the_same_card_under_another_extension(
    api, db, world
):
    """Lot 4: each card of the product is filed under the product's set
    (`bundle.card_set_id`), never under another set where the same card and language
    would already be owned.
    """
    other_printing = make_printing(db, world.card)
    other_copy = make_copy(
        db, world.card, "EN", quantity_owned=5, card_set_id=other_printing.card_set_id
    )
    db.commit()

    response = api.post(
        f"/bundles/{world.bundle.id}/stock",
        json={"language_code": "EN", "count": 1},
    )

    assert response.status_code == 200
    # The entry under the product's set (already existing, 4 owned) receives the
    # precon's 2 copies...
    under_bundle = entry(api, world.card.id, card_set_id=world.printing.card_set_id)
    assert under_bundle.json()["quantity_owned"] == 4 + 2
    # ...and the entry under the other set stays entirely intact.
    elsewhere = entry(api, world.card.id, card_set_id=other_copy.card_set_id)
    assert elsewhere.json()["quantity_owned"] == 5


def test_deposit_bundle_creates_missing_entries(api, world, db):
    # No ES entry: it must be created, with the content of the product. `POST /langues`
    # is reserved to the `admin` role (Lot 6): outside the scope of this test, the
    # language is set directly, as the migration would.
    add_languages(db, "ES")
    db.commit()

    response = api.post(
        f"/bundles/{world.bundle.id}/stock", json={"language_code": "ES"}
    )

    assert response.status_code == 200
    assert [(r["language_code"], r["quantity_owned"]) for r in response.json()] == [
        ("ES", 2)
    ]


def test_deposit_bundle_errors(api, world, db):
    missing_bundle = api.post("/bundles/9999/stock", json={"language_code": "EN"})
    missing_language = api.post(
        f"/bundles/{world.bundle.id}/stock", json={"language_code": "ZZ"}
    )
    bad_count = api.post(
        f"/bundles/{world.bundle.id}/stock",
        json={"language_code": "EN", "count": 0},
    )

    assert missing_bundle.status_code == 404
    assert missing_language.status_code == 404
    assert bad_count.status_code == 422


def test_deposit_bundle_without_known_content_conflicts(api, world, db):
    from app.models import Bundle

    empty = Bundle(card_set_id=world.card_set.id, code="VIDE")
    db.add(empty)
    db.commit()

    response = api.post(f"/bundles/{empty.id}/stock", json={"language_code": "EN"})

    assert response.status_code == 409


def test_stock_is_untouched_by_an_unrelated_deck(api, db):
    add_languages(db, "EN")
    card = make_card(db)
    copy = make_copy(db, card, quantity_owned=2)
    make_deck(db)
    db.commit()

    found = entry(api, card.id, card_set_id=copy.card_set_id)
    assert found.json()["quantity_owned"] == 2
