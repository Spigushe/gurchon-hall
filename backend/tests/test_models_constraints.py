"""Schema constraints: what the database refuses, independently of the calling code.

Scope (Lot 1): composite primary keys, foreign keys with `PRAGMA foreign_keys`
active, `CHECK` constraints (bounds and closed enumerations), uniqueness (including
the partial index of the "Moi" player), nullability.

What is deliberately outside this file: rules that bear on several rows (deck crypt
>= 12, library 60-90, allocated sum <= owned + proxy, single-deck tournament, VP/GW
consistency). They are not in the schema at Lot 1 (they come with the services of Lot
2, `regles-vtes` skill) and so are not tested here as if they existed. The Game Win
rule stays [to be confirmed]: nothing here assumes it.

Violations are provoked in raw SQL when the ORM would intercept them before the
database (`Enum` type with `validate_strings`, identity map on primary keys): it is
the database we want to exercise.
"""

from datetime import date, datetime

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError, StatementError

from app.models import (
    Bundle,
    Card,
    CardCategory,
    CardCopy,
    CardDisciplineLink,
    CardPrinting,
    CardPrintingOccurrence,
    CardSet,
    CardTranslation,
    CardType,
    CardTypeLink,
    Clan,
    CostType,
    Deck,
    DeckCard,
    DeckPolicy,
    DeckStatus,
    DeletedDeckCard,
    Discipline,
    DisciplineRequirement,
    EventTier,
    FinalDeckRule,
    Game,
    Language,
    Participation,
    Player,
    PrintOccurrence,
    RoundType,
    Sect,
    Tournament,
    TournamentFormat,
    Venue,
)
from app.models.base import utcnow
from tests.auth_helpers import make_account
from tests.helpers import (
    add_languages,
    default_user_id,
    make_card,
    make_copy,
    make_deck,
    make_game,
    make_player,
    make_printing,
    make_tournament,
    make_venue,
    unsorted_inventory_id,
)


def run_sql(db, sql: str, **params):
    """Executes raw SQL, bypassing the ORM's validations."""
    return db.execute(text(sql), params)


# --------------------------------------------------------------------------
# PRAGMA foreign_keys
# --------------------------------------------------------------------------


def test_foreign_keys_pragma_is_on_for_every_connection(db_engine):
    """The listener of `app.db.session` applies to each connection of the engine."""
    for _ in range(3):
        with db_engine.connect() as connection:
            assert connection.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1


def test_foreign_key_is_really_enforced(db):
    """End-to-end proof: without the PRAGMA, this insertion would pass."""
    with pytest.raises(IntegrityError):
        run_sql(
            db,
            "INSERT INTO card_copy (card_id, language_code, card_set_id,"
            " quantity_owned) VALUES (999, 'EN', 1, 1)",
        )


# --------------------------------------------------------------------------
# card_copy: composite primary key (card_id, language_code)
# --------------------------------------------------------------------------


def test_card_copy_primary_key_is_card_and_language(db_engine):
    columns = inspect(db_engine).get_pk_constraint("card_copy")
    # `user_id` at the head of the key (Lot 6, Lot 4's D1 widened): two accounts each
    # own their entry for the same card, language and set. The storage follows (Lot 14,
    # A2): one entry per storage that holds some.
    assert columns["constrained_columns"] == [
        "user_id",
        "inventory_id",
        "card_id",
        "language_code",
        "card_set_id",
    ]


def test_card_copy_rejects_duplicate_card_and_language(db):
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "EN")
    with pytest.raises(IntegrityError):
        run_sql(
            db,
            "INSERT INTO card_copy (user_id, card_id, language_code, card_set_id,"
            " quantity_owned) VALUES (:u, :c, 'EN', :s, 2)",
            u=copy.user_id,
            c=card.id,
            s=copy.card_set_id,
        )


def test_card_copy_accepts_same_card_in_another_language(db):
    add_languages(db)
    card = make_card(db)
    printing = make_printing(db, card)
    make_copy(db, card, "EN", card_set_id=printing.card_set_id)
    make_copy(db, card, "FR", card_set_id=printing.card_set_id)
    assert db.query(CardCopy).filter_by(card_id=card.id).count() == 2


def test_card_copy_accepts_same_language_for_another_card(db):
    add_languages(db)
    make_copy(db, make_card(db, "A"), "EN")
    make_copy(db, make_card(db, "B"), "EN")
    assert db.query(CardCopy).count() == 2


def test_card_copy_requires_existing_card(db):
    add_languages(db)
    card_set = CardSet(abbrev="TS")
    db.add(card_set)
    db.flush()
    db.add(
        CardCopy(
            user_id=default_user_id(db),
            inventory_id=unsorted_inventory_id(db, default_user_id(db)),
            card_id=424242,
            language_code="EN",
            card_set_id=card_set.id,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_card_copy_requires_existing_language(db):
    """Real printing set on purpose: only the language must make it fail."""
    add_languages(db)
    card = make_card(db)
    printing = make_printing(db, card)
    db.add(
        CardCopy(
            user_id=default_user_id(db),
            inventory_id=unsorted_inventory_id(db, default_user_id(db)),
            card_id=card.id,
            language_code="ZZ",
            card_set_id=printing.card_set_id,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_card_copy_requires_a_real_printing(db):
    """Lot 4, D2: the composite FK to `card_printing` refuses a set in which the card
    was not printed, the last net behind the application check
    (`catalog.get_printing`, B1/B2).
    """
    add_languages(db)
    card = make_card(db)
    card_set = CardSet(abbrev="TS")
    db.add(card_set)
    db.flush()
    db.add(
        CardCopy(
            user_id=default_user_id(db),
            inventory_id=unsorted_inventory_id(db, default_user_id(db)),
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set.id,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_card_copy_accepts_a_zero_owned_entry(db):
    """0 copies owned: the "played only as proxy" case
    (`docs/lots/00-02-socle/decisions.md` (decision 2)). The proxy itself is allowed
    on the deck, not here (Lot 4).
    """
    add_languages(db)
    copy = make_copy(db, make_card(db), "EN", quantity_owned=0)
    db.commit()
    db.refresh(copy)
    assert copy.quantity_owned == 0


def test_card_copy_rejects_negative_quantity(db):
    add_languages(db)
    card = make_card(db)
    printing = make_printing(db, card)
    db.add(
        CardCopy(
            user_id=default_user_id(db),
            inventory_id=unsorted_inventory_id(db, default_user_id(db)),
            card_id=card.id,
            language_code="EN",
            card_set_id=printing.card_set_id,
            quantity_owned=-1,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


# --------------------------------------------------------------------------
# deck_card: PK (deck_id, card_id, language_code, card_set_id, Lot 4). Since Lot 4b
# (track A1, docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md), the
# line no longer references `card_copy`: its foreign keys target `card_printing` (card +
# set) and `language` separately, to allow a line entirely proxy without collection
# entry.
# --------------------------------------------------------------------------


def test_deck_card_primary_key_is_deck_card_and_language(db_engine):
    columns = inspect(db_engine).get_pk_constraint("deck_card")
    assert columns["constrained_columns"] == [
        "deck_id",
        "card_id",
        "language_code",
        "card_set_id",
    ]


def test_deck_card_foreign_key_no_longer_targets_card_copy(db_engine):
    """Since Lot 4b (track A1): two separate foreign keys.

    The printing (`card_id`, `card_set_id` -> `card_printing`) and the language
    (`language_code` -> `language`), never `card_copy` any more: a line entirely
    proxy can therefore exist without a collection entry.
    """
    foreign_keys = inspect(db_engine).get_foreign_keys("deck_card")
    referred = {fk["referred_table"] for fk in foreign_keys}
    assert "card_copy" not in referred
    assert {"card_printing", "language", "deck"} <= referred

    to_printing = [fk for fk in foreign_keys if fk["referred_table"] == "card_printing"]
    assert len(to_printing) == 1
    assert to_printing[0]["constrained_columns"] == ["card_id", "card_set_id"]
    assert to_printing[0]["referred_columns"] == ["card_id", "card_set_id"]

    to_language = [fk for fk in foreign_keys if fk["referred_table"] == "language"]
    assert len(to_language) == 1
    assert to_language[0]["constrained_columns"] == ["language_code"]

    # No direct FK to `card`: integrity goes through `card_printing`.
    assert not [fk for fk in foreign_keys if fk["referred_table"] == "card"]


def test_deck_card_rejects_duplicate_line(db):
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "EN", quantity_owned=4)
    deck = make_deck(db)
    insert = (
        "INSERT INTO deck_card (deck_id, user_id, card_id, language_code, card_set_id,"
        " quantity, proxy_quantity) VALUES (:d, :u, :c, 'EN', :s, 1, 0)"
    )
    run_sql(db, insert, d=deck.id, u=deck.user_id, c=card.id, s=copy.card_set_id)
    with pytest.raises(IntegrityError):
        run_sql(db, insert, d=deck.id, u=deck.user_id, c=card.id, s=copy.card_set_id)


def test_deck_card_no_longer_requires_a_collection_entry(db):
    """Since Lot 4b (track A1): card in the catalogue, known language, no copy declared,
    and yet the line is written, even when it consumes real copies
    (`proxy_quantity=0` by default). The model no longer links `deck_card` to
    `card_copy`; it is now up to the service (`decks.add_card`) to require an entry
    for a real consumption, not to the database
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`).
    """
    add_languages(db)
    card = make_card(db)
    printing = make_printing(db, card)
    deck = make_deck(db)
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=card.id,
            language_code="EN",
            card_set_id=printing.card_set_id,
            quantity=1,
        )
    )
    db.commit()
    assert db.query(DeckCard).count() == 1


def test_deck_card_rejects_a_language_unknown_to_the_language_table(db):
    """The FK to `language` remains a last net: a code never seeded (not just absent
    from the collection) is still refused.
    """
    add_languages(db)
    card = make_card(db)
    printing = make_printing(db, card)
    deck = make_deck(db)
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=card.id,
            language_code="ZZ",
            card_set_id=printing.card_set_id,
            quantity=1,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_deck_card_rejects_another_cards_printing(db):
    """The printing of another card, in the same set, does not cover this one: the FK to
    `card_printing` bears on (card_id, card_set_id).

    Before Lot 4b, this case was refused via `card_copy` (no collection entry for
    `other`); it still is, but now because `other` has no printing in this set.
    """
    add_languages(db)
    owned = make_card(db, "Possédée")
    other = make_card(db, "Autre")
    copy = make_copy(db, owned, "EN")
    deck = make_deck(db)
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=other.id,
            language_code="EN",
            card_set_id=copy.card_set_id,
            quantity=1,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_deck_card_requires_existing_deck(db):
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "EN")
    db.add(
        DeckCard(
            deck_id=777,
            user_id=default_user_id(db),
            card_id=card.id,
            language_code="EN",
            card_set_id=copy.card_set_id,
            quantity=1,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_deck_card_accepts_same_card_in_two_languages(db):
    """`docs/lots/00-02-socle/decisions.md` (decision 4): a deck may mix the languages
    of a same card.
    """
    add_languages(db)
    card = make_card(db)
    printing = make_printing(db, card)
    make_copy(db, card, "EN", quantity_owned=2, card_set_id=printing.card_set_id)
    make_copy(db, card, "FR", quantity_owned=2, card_set_id=printing.card_set_id)
    deck = make_deck(db)
    db.add_all(
        [
            DeckCard(
                deck_id=deck.id,
                user_id=deck.user_id,
                card_id=card.id,
                language_code="EN",
                card_set_id=printing.card_set_id,
                quantity=2,
            ),
            DeckCard(
                deck_id=deck.id,
                user_id=deck.user_id,
                card_id=card.id,
                language_code="FR",
                card_set_id=printing.card_set_id,
                quantity=1,
            ),
        ]
    )
    db.commit()
    assert db.query(DeckCard).filter_by(deck_id=deck.id).count() == 2


def test_deck_card_accepts_proxy_line_backed_by_a_proxy_only_copy(db):
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "FR", quantity_owned=0)
    deck = make_deck(db, proxy_allowed=True)
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=card.id,
            language_code="FR",
            card_set_id=copy.card_set_id,
            quantity=3,
            proxy_quantity=3,
        )
    )
    db.commit()


def test_same_card_can_be_in_several_decks(db):
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "EN", quantity_owned=4)
    first, second = make_deck(db, "Un"), make_deck(db, "Deux")
    db.add_all(
        [
            DeckCard(
                deck_id=first.id,
                user_id=first.user_id,
                card_id=card.id,
                language_code="EN",
                card_set_id=copy.card_set_id,
                quantity=2,
            ),
            DeckCard(
                deck_id=second.id,
                user_id=second.user_id,
                card_id=card.id,
                language_code="EN",
                card_set_id=copy.card_set_id,
                quantity=2,
            ),
        ]
    )
    db.commit()


@pytest.mark.parametrize(
    ("quantity", "proxy_quantity"),
    [
        pytest.param(0, 0, id="quantity-zero"),
        pytest.param(-1, 0, id="quantity-negative"),
        pytest.param(2, -1, id="proxy-negative"),
        pytest.param(2, 3, id="proxy-above-quantity"),
    ],
)
def test_deck_card_check_rejects_invalid_quantities(db, quantity, proxy_quantity):
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "EN", quantity_owned=4)
    deck = make_deck(db)
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=card.id,
            language_code="EN",
            card_set_id=copy.card_set_id,
            quantity=quantity,
            proxy_quantity=proxy_quantity,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


@pytest.mark.parametrize(
    ("quantity", "proxy_quantity"),
    [(1, 0), (1, 1), (3, 2), (3, 3)],
)
def test_deck_card_check_accepts_boundary_quantities(db, quantity, proxy_quantity):
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "EN", quantity_owned=0)
    deck = make_deck(db, proxy_allowed=True)
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=card.id,
            language_code="EN",
            card_set_id=copy.card_set_id,
            quantity=quantity,
            proxy_quantity=proxy_quantity,
        )
    )
    db.flush()


# --------------------------------------------------------------------------
# deleted_deck_card: the frozen decklist no longer holds the collection
# --------------------------------------------------------------------------


def test_deleted_deck_card_primary_key_is_deck_card_and_language(db_engine):
    columns = inspect(db_engine).get_pk_constraint("deleted_deck_card")
    assert columns["constrained_columns"] == [
        "deck_id",
        "card_id",
        "language_code",
        "card_set_id",
    ]


def test_deleted_deck_card_has_no_foreign_key_to_the_collection(db_engine):
    keys = inspect(db_engine).get_foreign_keys("deleted_deck_card")
    # `card_set` (Lot 4, D1): the set stays known, without reserving stock (no FK to
    # `card_copy` nor `card_printing`).
    assert {fk["referred_table"] for fk in keys} == {
        "deck",
        "card",
        "language",
        "card_set",
    }


def test_deleted_deck_card_accepts_a_line_without_any_collection_entry(db):
    """The nominal case: the card is no longer in stock, the frozen line remains."""
    add_languages(db)
    card = make_card(db)
    card_set = CardSet(abbrev="TS")
    db.add(card_set)
    db.flush()
    deck = make_deck(db, deleted_at=utcnow())
    db.add(
        DeletedDeckCard(
            deck_id=deck.id,
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set.id,
            quantity=2,
        )
    )
    db.commit()
    assert db.query(DeletedDeckCard).count() == 1


def test_deleting_a_collection_entry_no_longer_trips_on_a_live_or_frozen_line(db):
    """Since Lot 4b (track A1), a live line no longer blocks the deletion of stock at
    the database: `deck_card` no longer references `card_copy`. It is
    `services/stock.delete_copy` that now refuses, and only if the entry is still
    consumed by real copies
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). A frozen
    line (`deleted_deck_card`) never blocked: it already did not point to the
    collection before this lot.
    """
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "EN", quantity_owned=2)
    card_set_id = copy.card_set_id
    deck = make_deck(db)
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set_id,
            quantity=2,
        )
    )
    db.commit()

    db.delete(copy)
    db.commit()  # no longer raises: the database no longer links the two tables
    assert db.query(CardCopy).count() == 0
    assert db.query(DeckCard).count() == 1  # the deck line survives, orphaned

    # Same observation on the frozen decklist side, which never referenced the
    # collection.
    db.query(DeckCard).delete()
    other_copy = make_copy(db, card, "FR", quantity_owned=1, card_set_id=card_set_id)
    db.add(
        DeletedDeckCard(
            deck_id=deck.id,
            card_id=card.id,
            language_code="FR",
            card_set_id=card_set_id,
            quantity=1,
        )
    )
    db.commit()

    db.delete(other_copy)
    db.commit()

    assert db.query(DeletedDeckCard).count() == 1


def test_deleted_deck_card_disappears_with_its_deck(db):
    """`ON DELETE CASCADE`: a *physical* deletion of the deck takes everything."""
    add_languages(db)
    card = make_card(db)
    card_set = CardSet(abbrev="TS")
    db.add(card_set)
    db.flush()
    deck = make_deck(db, deleted_at=utcnow())
    db.add(
        DeletedDeckCard(
            deck_id=deck.id,
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set.id,
            quantity=1,
        )
    )
    db.commit()

    run_sql(db, "DELETE FROM deck WHERE id = :id", id=deck.id)
    db.commit()
    assert db.query(DeletedDeckCard).count() == 0


@pytest.mark.parametrize(
    ("quantity", "proxy_quantity"),
    [
        pytest.param(0, 0, id="quantity-zero"),
        pytest.param(-1, 0, id="quantity-negative"),
        pytest.param(2, -1, id="proxy-negative"),
        pytest.param(2, 3, id="proxy-above-quantity"),
    ],
)
def test_deleted_deck_card_check_rejects_invalid_quantities(
    db, quantity, proxy_quantity
):
    add_languages(db)
    card = make_card(db)
    card_set = CardSet(abbrev="TS")
    db.add(card_set)
    db.flush()
    deck = make_deck(db, deleted_at=utcnow())
    db.add(
        DeletedDeckCard(
            deck_id=deck.id,
            card_id=card.id,
            language_code="EN",
            card_set_id=card_set.id,
            quantity=quantity,
            proxy_quantity=proxy_quantity,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_deleted_deck_card_still_requires_a_known_card_and_language(db):
    add_languages(db)
    card_set = CardSet(abbrev="TS")
    db.add(card_set)
    db.flush()
    deck = make_deck(db, deleted_at=utcnow())
    db.add(
        DeletedDeckCard(
            deck_id=deck.id,
            card_id=999,
            language_code="EN",
            card_set_id=card_set.id,
            quantity=1,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()
    card = make_card(db)
    deck = make_deck(db, deleted_at=utcnow())
    db.add(
        DeletedDeckCard(
            deck_id=deck.id,
            card_id=card.id,
            language_code="ZZ",
            card_set_id=card_set.id,
            quantity=1,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_deleted_deck_card_still_requires_a_known_card_set(db):
    """Lot 4, D1: `card_set_id` is part of the key and keeps its FK."""
    add_languages(db)
    card = make_card(db)
    deck = make_deck(db, deleted_at=utcnow())
    db.add(
        DeletedDeckCard(
            deck_id=deck.id,
            card_id=card.id,
            language_code="EN",
            card_set_id=424242,
            quantity=1,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


# --------------------------------------------------------------------------
# Other bounded CHECKs
# --------------------------------------------------------------------------


@pytest.mark.parametrize("player_count", [-1, 0, 1])
def test_game_rejects_fewer_than_two_players(db, player_count):
    db.add(Game(played_at=datetime(2026, 1, 1, 20), player_count=player_count))
    with pytest.raises(IntegrityError):
        db.flush()


@pytest.mark.parametrize("player_count", [2, 4, 5, 6])
def test_game_accepts_two_or_more_players(db, player_count):
    """The schema does not set 4-5 players (§5: standard, not a constraint)."""
    make_game(db, player_count=player_count)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        pytest.param("victory_points", -0.5, id="vp-negative"),
        pytest.param("seat", 0, id="seat-zero"),
        pytest.param("seat", -2, id="seat-negative"),
    ],
)
def test_participation_check_rejects_out_of_range(db, field, value):
    game = make_game(db)
    player = make_player(db, user_id=game.user_id)
    db.add(
        Participation(
            game_id=game.id,
            user_id=game.user_id,
            player_id=player.id,
            **{field: value},
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


@pytest.mark.parametrize(
    ("victory_points", "seat"),
    [(0, 1), (0.5, 2), (2.5, 5), (None, None)],
)
def test_participation_accepts_boundaries_and_half_points(db, victory_points, seat):
    game = make_game(db)
    player = make_player(db, user_id=game.user_id)
    participation = Participation(
        game_id=game.id,
        user_id=game.user_id,
        player_id=player.id,
        victory_points=victory_points,
        seat=seat,
    )
    db.add(participation)
    db.commit()
    db.refresh(participation)
    assert participation.victory_points == victory_points


# --------------------------------------------------------------------------
# Closed enums: named CHECK in the database
# --------------------------------------------------------------------------

# (table, column, expected constraint name, enum, valid mandatory columns)
ENUM_COLUMNS = [
    pytest.param(
        "card",
        "category",
        "ck_card_card_category",
        CardCategory,
        {"vekn_id": 1, "name": "X", "advanced": 0, "burn_option": 0, "trifle": 0},
        id="card.category",
    ),
    pytest.param(
        "card",
        "cost_type",
        "ck_card_cost_type",
        CostType,
        {
            "vekn_id": 1,
            "name": "X",
            "category": "library",
            "advanced": 0,
            "burn_option": 0,
            "trifle": 0,
        },
        id="card.cost_type",
    ),
    pytest.param(
        "card",
        "discipline_requirement",
        "ck_card_discipline_requirement",
        DisciplineRequirement,
        {
            "vekn_id": 1,
            "name": "X",
            "category": "library",
            "advanced": 0,
            "burn_option": 0,
            "trifle": 0,
        },
        id="card.discipline_requirement",
    ),
    pytest.param(
        "deck",
        "status",
        "ck_deck_deck_status",
        DeckStatus,
        {"name": "X", "discriminator": "0001"},
        id="deck.status",
    ),
    pytest.param(
        "tournament",
        "deck_policy",
        "ck_tournament_deck_policy",
        DeckPolicy,
        {"name": "X", "start_date": "2026-01-01", "format": "constructed"},
        id="tournament.deck_policy",
    ),
    pytest.param(
        "tournament",
        "format",
        "ck_tournament_tournament_format",
        TournamentFormat,
        {"name": "X", "start_date": "2026-01-01", "deck_policy": "mono"},
        id="tournament.format",
    ),
    pytest.param(
        "tournament",
        "event_tier",
        "ck_tournament_event_tier",
        EventTier,
        {
            "name": "X",
            "start_date": "2026-01-01",
            "deck_policy": "mono",
            "format": "constructed",
        },
        id="tournament.event_tier",
    ),
    pytest.param(
        "tournament",
        "final_deck_rule",
        "ck_tournament_final_deck_rule",
        FinalDeckRule,
        # The final rule only exists in multi-deck (Lot 7, A11).
        {
            "name": "X",
            "start_date": "2026-01-01",
            "deck_policy": "multi",
            "format": "constructed",
        },
        id="tournament.final_deck_rule",
    ),
    pytest.param(
        "game",
        "round_type",
        "ck_game_round_type",
        RoundType,
        {"played_at": "2026-01-01 20:00:00", "player_count": 4},
        id="game.round_type",
    ),
]


def insert_row(db, table: str, values: dict) -> None:
    columns = ", ".join(values)
    placeholders = ", ".join(f":{name}" for name in values)
    run_sql(db, f"INSERT INTO {table} ({columns}) VALUES ({placeholders})", **values)


@pytest.mark.parametrize(
    ("table", "column", "constraint", "enum", "base"), ENUM_COLUMNS
)
def test_enum_column_has_a_named_check_constraint(
    db_engine, table, column, constraint, enum, base
):
    checks = inspect(db_engine).get_check_constraints(table)
    by_name = {check["name"]: check["sqltext"] for check in checks}
    assert constraint in by_name
    # The constraint lists exactly the values of the enum, no more no less.
    for member in enum:
        assert f"'{member.value}'" in by_name[constraint]
    assert by_name[constraint].count("'") == 2 * len(enum)


@pytest.mark.parametrize(
    ("table", "column", "constraint", "enum", "base"), ENUM_COLUMNS
)
@pytest.mark.parametrize("bogus", ["bogus", "", "CRYPT", "Active"])
def test_enum_column_rejects_invalid_value_in_database(
    db, table, column, constraint, enum, base, bogus
):
    row = {**base, column: bogus}
    if table in ("deck", "tournament", "game"):
        row["user_id"] = default_user_id(db)
    with pytest.raises(IntegrityError) as excinfo:
        insert_row(db, table, row)
    assert "CHECK" in str(excinfo.value)


@pytest.mark.parametrize(
    ("table", "column", "constraint", "enum", "base"), ENUM_COLUMNS
)
def test_enum_column_accepts_every_member_value(
    db, table, column, constraint, enum, base
):
    for index, member in enumerate(enum):
        row = {**base, column: member.value}
        # `card.vekn_id` is unique, so is the name + discriminator pair of a deck: vary
        # the natural key.
        if table == "card":
            row["vekn_id"] = index + 1
        if table == "deck":
            row["name"] = f"deck-{index}"
        if table in ("deck", "tournament", "game"):
            row["user_id"] = default_user_id(db)
        if table == "deck":
            row["inventory_id"] = unsorted_inventory_id(db, row["user_id"])
        # A tournament game has its tournament, a preliminary its number (Lot 7, A6):
        # each member receives the context that makes it valid.
        if table == "game" and member is not RoundType.CASUAL:
            row["tournament_id"] = make_tournament(db, name=f"t-{index}").id
            if member is RoundType.PRELIMINARY:
                row["round_number"] = 1
        insert_row(db, table, row)


@pytest.mark.parametrize(
    ("factory", "field"),
    [
        pytest.param(
            lambda: Deck(name="X", discriminator="0001"),
            "status",
            id="deck.status",
        ),
        pytest.param(
            lambda: Tournament(name="X", start_date=date(2026, 1, 1)),
            "deck_policy",
            id="tournament.deck_policy",
        ),
        pytest.param(
            lambda: Tournament(name="X", start_date=date(2026, 1, 1)),
            "format",
            id="tournament.format",
        ),
        pytest.param(
            lambda: Game(played_at=datetime(2026, 1, 1), player_count=4),
            "round_type",
            id="game.round_type",
        ),
        pytest.param(
            lambda: Card(vekn_id=1, name="X"),
            "category",
            id="card.category",
        ),
    ],
)
def test_enum_invalid_string_is_also_refused_by_the_orm(db, factory, field):
    """Double guard: the ORM refuses before even emitting the SQL."""
    obj = factory()
    setattr(obj, field, "bogus")
    db.add(obj)
    with pytest.raises((LookupError, StatementError)):
        db.flush()


def test_enum_values_are_stored_as_values_not_member_names(db):
    """`CardCategory.CRYPT` is stored as "crypt": the database stays readable."""
    make_card(db, category=CardCategory.CRYPT)
    make_deck(db, status=DeckStatus.ACTIVE)
    tournament = make_tournament(
        db, deck_policy=DeckPolicy.MULTI, format=TournamentFormat.DRAFT
    )
    make_game(db, round_type=RoundType.FINAL, tournament_id=tournament.id)
    db.commit()
    assert run_sql(db, "SELECT category FROM card").scalar() == "crypt"
    assert run_sql(db, "SELECT status FROM deck").scalar() == "active"
    row = run_sql(db, "SELECT deck_policy, format FROM tournament").one()
    assert tuple(row) == ("multi", "draft")
    assert run_sql(db, "SELECT round_type FROM game").scalar() == "final"


def test_language_is_an_open_list_without_check_constraint(db_engine, db):
    """`docs/lots/00-02-socle/decisions.md` (decision 2): the list of languages is not
    closed, no CHECK constraint.

    Adding a language is a simple row insertion.
    """
    inspector = inspect(db_engine)
    assert inspector.get_check_constraints("language") == []
    assert not [
        check
        for table in ("card_copy", "card_translation")
        for check in inspector.get_check_constraints(table)
        if "language" in check["sqltext"]
    ]

    db.add(Language(code="DE", label="Allemand", sort_order=40))
    db.commit()
    assert db.get(Language, "DE") is not None


def test_language_code_is_the_primary_key(db):
    add_languages(db, "EN")
    db.add(Language(code="EN", label="Doublon"))
    with pytest.raises(IntegrityError):
        db.flush()


# --------------------------------------------------------------------------
# "Moi" player: partial unique index
# --------------------------------------------------------------------------


def test_player_is_me_partial_unique_index_exists(db):
    sql = run_sql(
        db, "SELECT sql FROM sqlite_master WHERE name = 'ux_player_is_me'"
    ).scalar()
    assert sql is not None
    assert "UNIQUE" in sql.upper()
    assert "WHERE is_me = 1" in sql


def test_second_me_is_rejected(db):
    make_player(db, "Moi", is_me=True)
    db.add(Player(name="Autre moi", is_me=True))
    with pytest.raises(IntegrityError):
        db.flush()


def test_many_non_me_players_are_accepted(db):
    for index in range(5):
        make_player(db, f"Adversaire {index}", is_me=False)
    db.commit()
    assert db.query(Player).count() == 5


def test_one_me_and_many_others_are_accepted(db):
    make_player(db, "Moi", is_me=True)
    for index in range(3):
        make_player(db, f"Adversaire {index}")
    db.commit()
    assert db.query(Player).filter_by(is_me=True).count() == 1


def test_me_can_be_handed_over_to_another_player(db):
    old = make_player(db, "Ancien moi", is_me=True)
    new = make_player(db, "Nouveau moi")
    old.is_me = False
    db.flush()
    new.is_me = True
    db.commit()
    assert db.query(Player).filter_by(is_me=True).one().name == "Nouveau moi"


def test_me_slot_is_freed_when_me_is_deleted(db):
    me = make_player(db, "Moi", is_me=True)
    db.delete(me)
    db.flush()
    make_player(db, "Moi bis", is_me=True)


def test_player_name_is_unique(db):
    make_player(db, "Alice")
    db.add(Player(name="Alice"))
    with pytest.raises(IntegrityError):
        db.flush()


# --------------------------------------------------------------------------
# Uniqueness
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "model",
    [
        pytest.param(lambda user_id: Clan(name="Ventrue"), id="clan.name"),
        pytest.param(lambda user_id: Discipline(name="Dominate"), id="discipline.name"),
        pytest.param(lambda user_id: Sect(name="Camarilla"), id="sect.name"),
        pytest.param(lambda user_id: CardType(name="Action"), id="card_type.name"),
        pytest.param(lambda user_id: CardSet(abbrev="FN"), id="card_set.abbrev"),
        pytest.param(
            lambda user_id: Venue(user_id=user_id, name="Club"), id="venue.name"
        ),
        pytest.param(
            lambda user_id: Deck(
                user_id=user_id,
                name="Grinder",
                discriminator="8561",
                inventory_id=1,
            ),
            id="deck.name_discriminator",
        ),
    ],
)
def test_natural_keys_are_unique(db, model):
    user_id = default_user_id(db)
    unsorted_inventory_id(db, user_id)  # id 1, targeted by the deck above
    db.add(model(user_id))
    db.flush()
    db.add(model(user_id))
    with pytest.raises(IntegrityError):
        db.flush()


# --------------------------------------------------------------------------
# Deck: free name, mandatory discriminator
# --------------------------------------------------------------------------


def test_two_decks_may_share_a_name_with_different_discriminators(db):
    """The name alone identifies nothing: two "Grinder"s coexist."""
    make_deck(db, "Grinder", discriminator="0001")
    make_deck(db, "Grinder", discriminator="8561")
    db.commit()

    assert db.query(Deck).filter_by(name="Grinder").count() == 2


def test_a_deleted_deck_keeps_its_name_and_discriminator(db):
    """Unlike the earlier partial index: identity is not recycled."""
    make_deck(db, "Grinder", discriminator="0001", deleted_at=utcnow())
    db.commit()

    db.add(Deck(name="Grinder", discriminator="0001"))
    with pytest.raises(IntegrityError):
        db.flush()


def test_an_archived_deck_also_keeps_its_pair(db):
    make_deck(db, "Grinder", discriminator="0001", archived_at=utcnow())
    db.add(Deck(name="Grinder", discriminator="0001"))
    with pytest.raises(IntegrityError):
        db.flush()


def test_deck_name_uniqueness_is_a_plain_unique_constraint(db_engine):
    """No partial index any more: an ordinary constraint on the triple.

    Lot 6, D2: the (name, discriminator) uniqueness became (account, name,
    discriminator): two accounts may each have a "Grinder#8561".
    """
    inspector = inspect(db_engine)
    indexes = {ix["name"] for ix in inspector.get_indexes("deck")}
    assert "uq_deck_name_not_deleted" not in indexes
    uniques = {
        tuple(uq["column_names"]): uq["name"]
        for uq in inspector.get_unique_constraints("deck")
    }
    assert uniques == {
        ("user_id", "name", "discriminator"): "uq_deck_user_id_name_discriminator",
        ("id", "user_id"): "uq_deck_id_user_id",
    }


def test_deck_requires_a_discriminator(db):
    db.add(Deck(name="Sans discriminant"))
    with pytest.raises(IntegrityError) as excinfo:
        db.flush()
    assert "NOT NULL" in str(excinfo.value)


@pytest.mark.parametrize("value", ["0001", "0042", "9999", "1234"])
def test_deck_accepts_four_digit_discriminators(db, value):
    make_deck(db, "Grinder", discriminator=value)
    db.commit()


@pytest.mark.parametrize(
    "value", ["", "1", "42", "00042", "abcd", "004a", "12 4", "0000", " 001"]
)
def test_deck_refuses_anything_but_four_digits(db, value):
    user_id = default_user_id(db)
    db.add(
        Deck(
            user_id=user_id,
            name="Grinder",
            discriminator=value,
            inventory_id=unsorted_inventory_id(db, user_id),
        )
    )
    with pytest.raises(IntegrityError) as excinfo:
        db.flush()
    assert "CHECK" in str(excinfo.value)


def test_card_vekn_id_is_unique(db):
    db.add(Card(vekn_id=42, name="A", category=CardCategory.LIBRARY))
    db.flush()
    db.add(Card(vekn_id=42, name="B", category=CardCategory.LIBRARY))
    with pytest.raises(IntegrityError):
        db.flush()


def test_card_name_is_not_unique(db):
    """79 names of the VEKN catalogue are shared: `name` is only indexed."""
    db.add_all(
        [
            Card(vekn_id=1, name="Anarch Convert", category=CardCategory.CRYPT),
            Card(vekn_id=2, name="Anarch Convert", category=CardCategory.LIBRARY),
        ]
    )
    db.flush()


def test_card_name_is_indexed(db_engine):
    indexes = {ix["name"]: ix for ix in inspect(db_engine).get_indexes("card")}
    assert indexes["ix_card_name"]["column_names"] == ["name"]
    assert not indexes["ix_card_name"]["unique"]


def test_card_identity_triplet_is_indexed_but_not_unique(db):
    """(name, group, advanced) identifies a vampire, without imposing it at import.

    The triple is unique on the 1785 crypt cards of krcg, but a duplicate appearing
    on their side must not fail the import: the index is not unique, and the database
    therefore accepts the duplicate row.
    """
    indexes = {ix["name"]: ix for ix in inspect(db.get_bind()).get_indexes("card")}
    index = indexes["ix_card_name_group_code_advanced"]
    assert index["column_names"] == ["name", "group_code", "advanced"]
    assert not index["unique"]

    make_card(db, "Theo Bell", group_code="G2", advanced=False)
    make_card(db, "Theo Bell", group_code="G2", advanced=True)
    make_card(db, "Theo Bell", group_code="G6", advanced=False)
    make_card(db, "Theo Bell", group_code="G6", advanced=False)  # duplicate tolerated
    db.commit()
    assert db.query(Card).filter_by(name="Theo Bell").count() == 4


def test_card_legal_from_is_optional(db):
    """No information = legal card: the column is nullable."""
    card = make_card(db, "Neuve", legal_from=date(2026, 1, 1))
    other = make_card(db, "Ancienne")
    db.commit()
    assert card.legal_from == date(2026, 1, 1)
    assert other.legal_from is None


def test_card_printing_is_unique_per_card_and_set(db):
    """A single row per card × set pair.

    Uniqueness no longer bears on a nullable column: it is therefore really enforced,
    where a NULL `rarity` let through as many duplicates as wanted (SQLite holds two
    NULLs to be distinct). The different ways of obtaining the card in this set now
    live in `card_printing_occurrence`.
    """
    card = make_card(db)
    card_set = CardSet(abbrev="FN")
    other_set = CardSet(abbrev="CE")
    db.add_all([card_set, other_set])
    db.flush()
    db.add(CardPrinting(card_id=card.id, card_set_id=card_set.id))
    db.add(CardPrinting(card_id=card.id, card_set_id=other_set.id))
    db.flush()  # the same card in another set is legitimate
    db.add(CardPrinting(card_id=card.id, card_set_id=card_set.id))
    with pytest.raises(IntegrityError):
        db.flush()


def test_bundle_is_unique_per_set_and_code(db):
    """A product's code is only unique within its set.

    "PV" designates a Ventrue precon in several sets, and 14 sets have a precon with
    an empty code: the empty string, rather than NULL, keeps the constraint
    operative.
    """
    first = CardSet(abbrev="SW")
    second = CardSet(abbrev="CE")
    db.add_all([first, second])
    db.flush()
    db.add(Bundle(card_set_id=first.id, code="PV", name="Ventrue antitribu"))
    db.add(Bundle(card_set_id=second.id, code="PV", name="Ventrue"))
    db.add(Bundle(card_set_id=first.id, code="", name="Précon sans code"))
    db.flush()
    db.add(Bundle(card_set_id=first.id, code="PV"))
    with pytest.raises(IntegrityError):
        db.flush()


def test_bundle_with_an_empty_code_still_collides_with_itself(db):
    """Two precons without code in the same set remain impossible."""
    card_set = CardSet(abbrev="BSC")
    db.add(card_set)
    db.flush()
    db.add(Bundle(card_set_id=card_set.id, code=""))
    db.flush()
    db.add(Bundle(card_set_id=card_set.id, code=""))
    with pytest.raises(IntegrityError):
        db.flush()


@pytest.mark.parametrize(
    ("column", "value"),
    [
        pytest.param("copies", 0, id="copies-zero"),
        pytest.param("copies", -1, id="copies-negative"),
        pytest.param("multiplier", 0, id="multiplier-zero"),
        pytest.param("multiplier", -1.0, id="multiplier-negative"),
    ],
)
def test_printing_occurrence_check_rejects_out_of_range(db, column, value):
    card = make_card(db)
    card_set = CardSet(abbrev="FN")
    db.add(card_set)
    db.flush()
    printing = CardPrinting(card_id=card.id, card_set_id=card_set.id)
    db.add(printing)
    db.flush()
    db.add(
        CardPrintingOccurrence(
            card_printing_id=printing.id,
            occurrence_type=PrintOccurrence.PRECON,
            **{column: value},
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_printing_occurrence_accepts_the_three_shapes(db):
    """Booster, precon and promo do not use the same columns.

    The half multiplier is real: two cards only appear once every two boosters.
    """
    card = make_card(db)
    card_set = CardSet(abbrev="FN")
    db.add(card_set)
    db.flush()
    bundle = Bundle(card_set_id=card_set.id, code="PS", name="Followers of Set")
    printing = CardPrinting(card_id=card.id, card_set_id=card_set.id)
    db.add_all([bundle, printing])
    db.flush()
    db.add_all(
        [
            CardPrintingOccurrence(
                card_printing_id=printing.id,
                occurrence_type=PrintOccurrence.RARITY,
                frequency="U",
                multiplier=0.5,
            ),
            CardPrintingOccurrence(
                card_printing_id=printing.id,
                occurrence_type=PrintOccurrence.PRECON,
                bundle_id=bundle.id,
                copies=2,
            ),
            CardPrintingOccurrence(
                card_printing_id=printing.id,
                occurrence_type=PrintOccurrence.SINGLE,
                released_on=date(2021, 3, 7),
            ),
        ]
    )
    db.commit()
    assert len(printing.occurrences) == 3
    assert [o.copies for o in bundle.card_occurrences] == [2]


def test_participation_player_is_unique_per_game(db):
    game, player = make_game(db), make_player(db)
    db.add(Participation(game_id=game.id, user_id=game.user_id, player_id=player.id))
    db.flush()
    db.add(Participation(game_id=game.id, user_id=game.user_id, player_id=player.id))
    with pytest.raises(IntegrityError):
        db.flush()


def test_participation_seat_is_unique_per_game(db):
    game = make_game(db)
    first, second = (
        make_player(db, "A", user_id=game.user_id),
        make_player(db, "B", user_id=game.user_id),
    )
    db.add(
        Participation(
            game_id=game.id, user_id=game.user_id, player_id=first.id, seat=2
        )
    )
    db.flush()
    db.add(
        Participation(
            game_id=game.id, user_id=game.user_id, player_id=second.id, seat=2
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_participation_same_seat_and_player_across_games_is_fine(db):
    first_game, second_game = make_game(db), make_game(db)
    player = make_player(db, user_id=first_game.user_id)
    db.add_all(
        [
            Participation(
                game_id=first_game.id,
                user_id=first_game.user_id,
                player_id=player.id,
                seat=2,
            ),
            Participation(
                game_id=second_game.id,
                user_id=second_game.user_id,
                player_id=player.id,
                seat=2,
            ),
        ]
    )
    db.flush()


def test_participation_seat_may_stay_unknown_for_several_players(db):
    """The seat is optional: several `NULL`s in a game are legitimate."""
    game = make_game(db)
    db.add_all(
        [
            Participation(
                game_id=game.id,
                user_id=game.user_id,
                player_id=make_player(db, f"J{i}", user_id=game.user_id).id,
            )
            for i in range(4)
        ]
    )
    db.flush()


# --------------------------------------------------------------------------
# Nullability
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "factory",
    [
        pytest.param(
            lambda: Card(vekn_id=1, category=CardCategory.CRYPT), id="card.name"
        ),
        pytest.param(
            lambda: Card(name="X", category=CardCategory.CRYPT), id="card.vekn_id"
        ),
        pytest.param(lambda: Card(vekn_id=1, name="X"), id="card.category"),
        pytest.param(lambda: Deck(discriminator="0001"), id="deck.name"),
        pytest.param(lambda: Deck(name="X"), id="deck.discriminator"),
        pytest.param(lambda: Player(), id="player.name"),
        pytest.param(lambda: Language(code="ZZ"), id="language.label"),
        pytest.param(lambda: Venue(), id="venue.name"),
        pytest.param(lambda: Tournament(name="X"), id="tournament.start_date"),
        pytest.param(
            lambda: Tournament(start_date=date(2026, 1, 1)), id="tournament.name"
        ),
        pytest.param(lambda: Game(player_count=4), id="game.played_at"),
        pytest.param(
            lambda: Game(played_at=datetime(2026, 1, 1)), id="game.player_count"
        ),
        pytest.param(
            lambda: CardTranslation(card_id=1, language_code="EN"),
            id="translation.name",
        ),
    ],
)
def test_required_columns_reject_null(db, factory):
    add_languages(db)
    make_card(db)  # provides a valid card_id for the cases that need it
    db.add(factory())
    with pytest.raises(IntegrityError) as excinfo:
        db.flush()
    assert "NOT NULL" in str(excinfo.value)


def test_participation_requires_game_and_player(db):
    game, player = make_game(db), make_player(db)
    db.add(Participation(player_id=player.id))
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()
    game, player = make_game(db), make_player(db)
    db.add(Participation(game_id=game.id))
    with pytest.raises(IntegrityError):
        db.flush()


def test_adversary_participation_may_be_almost_empty(db):
    """`docs/lots/00-02-socle/decisions.md` (decision 3): for an opponent, no deck, no
    VP, no GW, no seat.
    """
    game = make_game(db)
    player = make_player(db, "Adversaire", user_id=game.user_id)
    participation = Participation(
        game_id=game.id, user_id=game.user_id, player_id=player.id
    )
    db.add(participation)
    db.commit()
    db.refresh(participation)
    assert participation.deck_id is None
    assert participation.victory_points is None
    assert participation.game_win is None
    assert participation.seat is None


def test_game_and_tournament_optional_columns_accept_null(db):
    tournament = make_tournament(db)
    game = make_game(db)
    db.commit()
    assert tournament.end_date is None and tournament.venue_id is None
    assert tournament.round_count is None and tournament.my_ranking is None
    assert game.tournament_id is None and game.round_number is None


# --------------------------------------------------------------------------
# Simple foreign keys
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "factory",
    [
        pytest.param(
            lambda: Game(
                played_at=datetime(2026, 1, 1), player_count=4, tournament_id=999
            ),
            id="game.tournament_id",
        ),
        pytest.param(
            lambda: Game(played_at=datetime(2026, 1, 1), player_count=4, venue_id=999),
            id="game.venue_id",
        ),
        pytest.param(
            lambda: Tournament(name="X", start_date=date(2026, 1, 1), venue_id=999),
            id="tournament.venue_id",
        ),
        pytest.param(
            lambda: Card(vekn_id=1, name="X", category=CardCategory.CRYPT, clan_id=999),
            id="card.clan_id",
        ),
        pytest.param(
            lambda: Card(vekn_id=1, name="X", category=CardCategory.CRYPT, sect_id=999),
            id="card.sect_id",
        ),
        pytest.param(
            lambda: CardTypeLink(card_id=999, card_type_id=999), id="card_type_link"
        ),
        pytest.param(
            lambda: CardDisciplineLink(card_id=999, discipline_id=999),
            id="card_discipline_link",
        ),
        pytest.param(
            lambda: CardPrinting(card_id=999, card_set_id=999), id="card_printing"
        ),
        pytest.param(
            lambda: CardTranslation(card_id=999, language_code="EN", name="X"),
            id="card_translation",
        ),
    ],
)
def test_dangling_foreign_keys_are_rejected(db, factory):
    add_languages(db)
    db.add(factory())
    with pytest.raises(IntegrityError):
        db.flush()


@pytest.mark.parametrize("missing", ["game_id", "player_id", "deck_id"])
def test_participation_foreign_keys_are_rejected_when_dangling(db, missing):
    game, player = make_game(db), make_player(db)
    ids = {"game_id": game.id, "player_id": player.id, "deck_id": None}
    ids[missing] = 999
    db.add(Participation(**ids))
    with pytest.raises(IntegrityError):
        db.flush()


def test_card_translation_requires_existing_language(db):
    add_languages(db, "EN")
    card = make_card(db)
    db.add(CardTranslation(card_id=card.id, language_code="FR", name="Nom"))
    with pytest.raises(IntegrityError):
        db.flush()


def test_card_translation_is_unique_per_card_and_language(db):
    add_languages(db)
    card = make_card(db)
    db.add(CardTranslation(card_id=card.id, language_code="FR", name="Un"))
    db.flush()
    db.add(CardTranslation(card_id=card.id, language_code="FR", name="Deux"))
    with pytest.raises(IntegrityError):
        db.flush()


# --------------------------------------------------------------------------
# Lot 6: composite FKs between Lot 7 tables, per account
# --------------------------------------------------------------------------
#
# No routes for these tables before Lot 7 (`docs/roadmap.md`): the only way to exercise
# these constraints is a model test, as asked by `docs/lots/06-comptes/plan.md` (step
# A3, Lot 7 tables). Each composite FK targets `(x.id, x.user_id)`: attaching a row to
# account A while pointing at a resource of account B must be refused by the database
# itself, independently of any service.


def _second_account_id(db) -> int:
    return make_account(
        db, email="autre-compte@example.com", username="autre-compte"
    ).id


def test_participation_deck_fk_rejects_deck_of_another_account(db):
    """`docs/lots/06-comptes/decisions.md` (Lot 6): a participation cannot point at
    another account's deck.
    """
    other_user_id = _second_account_id(db)
    other_deck = make_deck(db, user_id=other_user_id)
    game = make_game(db)
    player = make_player(db, user_id=game.user_id)
    db.add(
        Participation(
            game_id=game.id,
            user_id=game.user_id,
            player_id=player.id,
            deck_id=other_deck.id,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_participation_player_fk_rejects_player_of_another_account(db):
    other_user_id = _second_account_id(db)
    other_player = make_player(db, user_id=other_user_id)
    game = make_game(db)
    db.add(
        Participation(game_id=game.id, user_id=game.user_id, player_id=other_player.id)
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_participation_game_fk_rejects_game_of_another_account(db):
    """`user_id` of the participation cannot differ from that of its game: the composite
    FK targets `(game.id, game.user_id)`.
    """
    other_user_id = _second_account_id(db)
    game = make_game(db)  # default account
    player = make_player(db, user_id=other_user_id)
    db.add(
        Participation(
            game_id=game.id,
            user_id=other_user_id,
            player_id=player.id,
        )
    )
    with pytest.raises(IntegrityError):
        db.flush()


def test_game_tournament_fk_rejects_tournament_of_another_account(db):
    other_user_id = _second_account_id(db)
    other_tournament = make_tournament(db, user_id=other_user_id)
    # A numbered preliminary: the game is valid apart from the key, which is therefore
    # alone able to refuse it.
    with pytest.raises(IntegrityError) as refused:
        make_game(
            db,
            tournament_id=other_tournament.id,
            round_type=RoundType.PRELIMINARY,
            round_number=1,
        )
    assert "FOREIGN KEY" in str(refused.value)


def test_game_venue_fk_rejects_venue_of_another_account(db):
    other_user_id = _second_account_id(db)
    other_venue = make_venue(db, user_id=other_user_id)
    with pytest.raises(IntegrityError):
        make_game(db, venue_id=other_venue.id)


def test_tournament_venue_fk_rejects_venue_of_another_account(db):
    other_user_id = _second_account_id(db)
    other_venue = make_venue(db, user_id=other_user_id)
    with pytest.raises(IntegrityError):
        make_tournament(db, venue_id=other_venue.id)


def test_link_tables_reject_duplicates(db):
    card = make_card(db)
    card_type, discipline = CardType(name="Action"), Discipline(name="Dominate")
    db.add_all([card_type, discipline])
    db.flush()
    db.add_all(
        [
            CardTypeLink(card_id=card.id, card_type_id=card_type.id),
            CardDisciplineLink(card_id=card.id, discipline_id=discipline.id),
        ]
    )
    db.flush()
    db.expunge_all()
    db.add(CardTypeLink(card_id=card.id, card_type_id=card_type.id))
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()
    db.add(CardDisciplineLink(card_id=card.id, discipline_id=discipline.id))
    with pytest.raises(IntegrityError):
        db.flush()
