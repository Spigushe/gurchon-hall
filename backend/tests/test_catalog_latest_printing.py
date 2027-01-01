"""`catalog.latest_card_set_id` (Lot 4, decision D2a).

The three rules, in order: most recent effective date, then a dated set before an
undated one at a tie, then the abbreviation in alphabetical order. The placeholder
set (D2b) only counts if it is the only printing of the card, a promo set if the card
has no other real set (Lot 22).

The lot plan (`docs/lots/04-inventaire/plan.md`) quotes four real ties of the full
catalogue (*Ashur Tablets*, *Emerald Legionnaire*, *Carlton Van Wyk*, *The
Unmasking*), checked by hand on the 4149 krcg cards
(`docs/lots/00-02-socle/decisions.md` of CLAUDE.md). The backend test fixture only
embeds a sample of ten cards (`tests/fixtures/`): reproducing them identically would
need the full catalogue. The tests below therefore exercise the same three rules,
including the two tipping points (dated set against undated, alphabetical
abbreviation), on synthetic data that isolate each rule. Accepted coverage gap, to be
reported: no test replays the four real cases named by the plan against the full krcg
catalogue.
"""

from datetime import date

import pytest
from sqlalchemy import select

from app.models import Card, CardPrintingOccurrence, CardSet
from app.models.enums import PrintOccurrence
from app.services.catalog import latest_card_set_id
from tests.helpers import make_card, make_card_set, make_printing


def occurrence(db, printing, released_on=None):
    row = CardPrintingOccurrence(
        card_printing_id=printing.id,
        occurrence_type=PrintOccurrence.SINGLE,
        released_on=released_on,
    )
    db.add(row)
    db.flush()
    return row


def loaded_card(db, card_id: int) -> Card:
    """A `Card` with `printings` (and their `card_set`/`occurrences`) loaded, as
    `latest_card_set_id` requires (no hidden query).
    """
    db.expire_all()
    return db.scalars(select(Card).where(Card.id == card_id)).unique().one()


def test_rule_1_the_most_recent_effective_date_wins(db):
    """An occurrence dated later than another set wins, even if its set is older
    (effective date = max of the occurrences, else the set's release date).
    """
    card = make_card(db, "Carte à deux versions")
    old_set = make_card_set(db, "OLD", release_date=None)
    new_set = make_card_set(db, "NEW", release_date=None)
    old_printing = make_printing(db, card, old_set)
    new_printing = make_printing(db, card, new_set)
    occurrence(db, old_printing, released_on=None)
    occurrence(db, new_printing, released_on=None)
    db.commit()
    # Without an occurrence date, we fall back to the set's `release_date`.
    old_set.release_date = date(2000, 1, 1)
    new_set.release_date = date(2010, 1, 1)
    db.commit()

    assert latest_card_set_id(loaded_card(db, card.id)) == new_set.id


def test_rule_1_an_occurrence_date_overrides_the_set_release_date(db):
    """A standalone reprint (`single` occurrence, late promo) can be dated later than
    the official release of its own set.
    """

    card = make_card(db, "Carte rééditée en promo")
    old_set = make_card_set(db, "BOOSTER", release_date=date(2020, 1, 1))
    promo_set = make_card_set(db, "PROMO", release_date=date(2000, 1, 1))
    old_printing = make_printing(db, card, old_set)
    promo_printing = make_printing(db, card, promo_set)
    occurrence(db, old_printing, released_on=None)
    # The promo itself does appear well after the booster, despite the date of the
    # "Promo" set (grouped, not dated as such here: 2000-01-01, earlier): the occurrence
    # is authoritative.
    occurrence(db, promo_printing, released_on=date(2023, 6, 1))
    db.commit()

    assert latest_card_set_id(loaded_card(db, card.id)) == promo_set.id


def test_rule_2_a_dated_extension_wins_a_tie_over_an_undated_one(db):
    """At equal effective date, a dated set (commercial product) comes before an undated
    set (Promo, POD).
    """

    card = make_card(db, "Carte égalité datée")
    dated_set = make_card_set(db, "COM", release_date=date(2021, 3, 7))
    undated_set = make_card_set(db, "POD", release_date=None)
    dated_printing = make_printing(db, card, dated_set)
    undated_printing = make_printing(db, card, undated_set)
    # Same effective date on both sides (2021-03-07).
    occurrence(db, dated_printing, released_on=None)
    occurrence(db, undated_printing, released_on=date(2021, 3, 7))
    db.commit()

    assert latest_card_set_id(loaded_card(db, card.id)) == dated_set.id


def test_rule_3_alphabetical_abbreviation_breaks_a_remaining_tie(db):
    """At equal effective date and equal "dated" status on both sides, the set
    abbreviation in alphabetical order decides (stable from one database to another).
    """

    card = make_card(db, "Carte égalité alphabétique")
    same_date = date(2019, 2, 16)
    set_b = make_card_set(db, "SP", release_date=same_date)
    set_a = make_card_set(db, "Ant1", release_date=same_date)
    make_printing(db, card, set_b)
    make_printing(db, card, set_a)
    db.commit()

    # "Ant1" precedes "SP" in the alphabetical order of abbreviations.
    assert latest_card_set_id(loaded_card(db, card.id)) == set_a.id


def test_the_placeholder_extension_only_counts_when_it_is_the_only_printing(db):
    """D2b: a placeholder printing only comes into play if it is the only known printing
    of the card, even if it carries a recent date.
    """

    card = make_card(db, "Carte avec tampon et vraie impression")
    real_set = make_card_set(db, "REAL", release_date=date(2000, 1, 1))
    placeholder = CardSet(
        abbrev="TAMPON", is_placeholder=True, release_date=date(2099, 1, 1)
    )
    db.add(placeholder)
    db.flush()
    make_printing(db, card, real_set)
    make_printing(db, card, placeholder)
    db.commit()

    # The placeholder is ignored despite its "most recent" date.
    assert latest_card_set_id(loaded_card(db, card.id)) == real_set.id

    # Only remaining printing: the placeholder becomes the only candidate.
    only_placeholder = make_card(db, "Carte uniquement tampon")
    make_printing(db, only_placeholder, placeholder)
    db.commit()
    assert latest_card_set_id(loaded_card(db, only_placeholder.id)) == placeholder.id


def test_a_promo_set_only_counts_without_another_real_set(db):
    """Lot 22: “Promo” and the promo packs are never the default printing of a card
    that has another set, however recent they are.
    """
    booster = make_card_set(db, "BOOSTER", release_date=date(2000, 1, 1))
    promo = make_card_set(db, "Promo", release_date=None)
    promo.full_name = "Promo"
    pack = make_card_set(db, "PP3", release_date=date(2025, 9, 20))
    pack.full_name = "Promo Pack 3 – Icons"
    placeholder = CardSet(abbrev="TAMPON", is_placeholder=True)
    db.add(placeholder)
    db.flush()

    reprinted = make_card(db, "Reprinted as a promo")
    make_printing(db, reprinted, booster)
    make_printing(db, reprinted, pack)
    occurrence(db, make_printing(db, reprinted, promo), released_on=date(2025, 12, 1))
    promo_only = make_card(db, "Only ever a promo")
    make_printing(db, promo_only, promo)
    make_printing(db, promo_only, placeholder)
    both_promos = make_card(db, "Promo and promo pack")
    make_printing(db, both_promos, promo)
    make_printing(db, both_promos, pack)
    db.commit()

    assert latest_card_set_id(loaded_card(db, reprinted.id)) == booster.id
    assert latest_card_set_id(loaded_card(db, promo_only.id)) == promo.id
    # Between promo sets, the ordinary rules decide: here the most recent date.
    assert latest_card_set_id(loaded_card(db, both_promos.id)) == pack.id


def test_a_card_without_any_printing_is_a_programming_error(db):
    """Should never happen once the import is in place (D2b guarantees at least one
    printing, real or placeholder): `NotImplementedError` rather than a silent
    verdict.
    """
    card = make_card(db, "Carte fantôme, sans impression")
    db.commit()

    with pytest.raises(NotImplementedError):
        latest_card_set_id(loaded_card(db, card.id))
