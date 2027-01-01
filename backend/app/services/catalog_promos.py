"""Promos of Black Chantry that krcg does not have yet (Lot 22). Pure functions.

`card-scan/data/promos.json` is read from Black Chantry's promo page (`npm run promos`
in `card-scan/`). `with_promos` adds them to krcg's data before the import, as
occurrences of the `Promo` set. As soon as krcg publishes a promo, its own data is used
alone: nothing to clean up, since the import rewrites the printings each time.
"""

import re

PROMO_SET_CODE = "Promo"
_YEAR = re.compile(r"\b(?:19|20)\d{2}\b")
_PACK = re.compile(r"promo pack", re.IGNORECASE)


def _released_on(promo: dict) -> str:
    """The year the promo announces ("April 2025 Promo"), otherwise the date of the
    page. Same rule as `promoDate` in `card-scan/bench/promos.ts`."""
    year = _YEAR.search(" ".join(promo["details"]))
    if year and not promo["listed"].startswith(year[0]):
        return f"{year[0]}-01-01"
    return promo["listed"]


def _is_known(prints: list[dict], promo: dict) -> bool:
    """True if krcg already has this promo: a Promo Pack, or a promo of the same
    year."""
    year = _released_on(promo)[:4]
    pack = any(_PACK.search(detail) for detail in promo["details"])
    for raw in prints:
        code = raw["set"]["code"]
        if pack and code.startswith("PP"):
            return True
        if code == PROMO_SET_CODE and any(
            (occurrence.get("date") or "").startswith(year)
            for occurrence in raw["occurrences"]
        ):
            return True
    return False


def _completed(prints: list[dict], promos: list[dict]) -> list[dict]:
    dates = [_released_on(p) for p in promos if not _is_known(prints, p)]
    if not dates:
        return prints
    added = [{"type": "single", "date": day} for day in sorted(set(dates))]
    if any(raw["set"]["code"] == PROMO_SET_CODE for raw in prints):
        return [
            {**raw, "occurrences": [*raw["occurrences"], *added]}
            if raw["set"]["code"] == PROMO_SET_CODE
            else raw
            for raw in prints
        ]
    return [*prints, {"set": {"code": PROMO_SET_CODE}, "occurrences": added}]


def with_promos(vtes: list[dict], promos: list[dict]) -> list[dict]:
    """krcg's cards, completed with the missing promos; the input is not modified."""
    by_card: dict[int, list[dict]] = {}
    for promo in promos:
        by_card.setdefault(promo["cardId"], []).append(promo)
    return [
        {**raw, "prints": _completed(raw["prints"], by_card[raw["id"]])}
        if raw["id"] in by_card
        else raw
        for raw in vtes
    ]
