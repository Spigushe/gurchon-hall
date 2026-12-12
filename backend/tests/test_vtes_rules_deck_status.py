"""Statut d'un deck, déduit de sa liste (Lot 17, P11) : la fonction pure.

Règle (`docs/reference/regles-vtes.md`, « Statut d'un deck ») : un deck légal
qui ne joue aucun proxy est complet (`active`), tout autre deck est en
préparation (`draft`). La légalité vient des cinq règles (`deck_issues`) ; ici,
seule la combinaison des deux conditions est en jeu. Le calcul à la lecture, au
jour du serveur, est testé par l'API dans `test_deck_legality_audit.py` et par
la file dans `test_lot17_refresh_status_sync.py`.
"""

import pytest

from app.models import DeckStatus
from app.services.vtes_rules import deck_issues, deck_status


@pytest.mark.parametrize(
    ("is_legal", "proxy_count", "expected"),
    [
        (True, 0, DeckStatus.ACTIVE),  # légal, aucun proxy : complet
        (True, 1, DeckStatus.DRAFT),  # un seul proxy suffit
        (True, 102, DeckStatus.DRAFT),  # tout en proxy : légal, mais en préparation
        (False, 0, DeckStatus.DRAFT),  # sans proxy mais illégal
        (False, 3, DeckStatus.DRAFT),  # ni l'un ni l'autre
    ],
)
def test_a_deck_is_complete_only_when_legal_and_without_proxy(
    is_legal, proxy_count, expected
):
    assert deck_status(is_legal=is_legal, proxy_count=proxy_count) is expected


def test_an_empty_deck_is_in_preparation():
    """Un deck vide est illégal (crypte et bibliothèque sous leurs minimums)."""
    is_legal = not deck_issues(0, 0)

    assert deck_status(is_legal=is_legal, proxy_count=0) is DeckStatus.DRAFT


def test_a_negative_proxy_count_is_refused():
    with pytest.raises(ValueError, match="négatif"):
        deck_status(is_legal=True, proxy_count=-1)


def test_both_arguments_are_named():
    """Deux arguments de types voisins (booléen, entier) : jamais par position."""
    with pytest.raises(TypeError):
        deck_status(True, 0)  # type: ignore[misc]
