"""Status of a deck, deduced from its list (Lot 17, P11): the pure function.

Rule (`docs/reference/regles-vtes.md`, deck status section): a legal deck that plays
no proxy is complete (`active`), any other deck is in preparation (`draft`). Legality
comes from the five rules (`deck_issues`); here, only the combination of the two
conditions is at stake. The computation at read time, on the server's day, is tested
through the API in `test_deck_legality_audit.py` and through the queue in
`test_lot17_refresh_status_sync.py`.
"""

import pytest

from app.models import DeckStatus
from app.services.vtes_rules import deck_issues, deck_status


@pytest.mark.parametrize(
    ("is_legal", "proxy_count", "expected"),
    [
        (True, 0, DeckStatus.ACTIVE),  # legal, no proxy: complete
        (True, 1, DeckStatus.DRAFT),  # a single proxy is enough
        (True, 102, DeckStatus.DRAFT),  # all proxy: legal, but in preparation
        (False, 0, DeckStatus.DRAFT),  # without proxy but illegal
        (False, 3, DeckStatus.DRAFT),  # neither one nor the other
    ],
)
def test_a_deck_is_complete_only_when_legal_and_without_proxy(
    is_legal, proxy_count, expected
):
    assert deck_status(is_legal=is_legal, proxy_count=proxy_count) is expected


def test_an_empty_deck_is_in_preparation():
    """An empty deck is illegal (crypt and library under their minimums)."""
    is_legal = not deck_issues(0, 0)

    assert deck_status(is_legal=is_legal, proxy_count=0) is DeckStatus.DRAFT


def test_a_negative_proxy_count_is_refused():
    with pytest.raises(ValueError, match="Negative"):
        deck_status(is_legal=True, proxy_count=-1)


def test_both_arguments_are_named():
    """Two arguments of similar types (boolean, integer): never by position."""
    with pytest.raises(TypeError):
        deck_status(True, 0)  # type: ignore[misc]
