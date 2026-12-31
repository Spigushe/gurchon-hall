"""“Contains” search ignoring case and accents.

Single point for the four `q` searches (cards, products, collection, decks). SQLite only
folds case for ASCII (`ilike`) and knows nothing about accents: we therefore compare
`fold_text(column)`, an SQL function registered at connection time (`app.db.session`),
with a pattern built from the searched text passed through the **same** normalisation
(`app.db.folding.fold_text`).

The order matters: the text is normalised *then* its wildcards are escaped. A typed `%`
or `_` stays literal, including those normalisation would bring out (the full-width “％”
becomes “%” in NFKD).

Target database: the Postgres equivalent would be `unaccent(lower(column)) LIKE ...`
(`unaccent` extension), to plan if the database migrates (§2). The local search of Lot 3
(IndexedDB) must apply the same normalisation on the front side.

Since Lot 12 (A7), the module also carries the display order of names: `folded_order`
sorts by folded name, then by raw name to separate two names that only differ by case or
an accent. The local mirror follows the same rule (`compareFolded`), on the shared case
table `backend/tests/fixtures/folded_sort_cases.json`.
"""

from sqlalchemy import ColumnElement, func
from sqlalchemy.orm import InstrumentedAttribute

from app.db.folding import fold_text


def like_pattern(text: str) -> str:
    """“Contains” `LIKE` pattern of the normalised text, wildcards neutralised."""
    folded = fold_text(text)
    escaped = folded.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def contains_folded(column: InstrumentedAttribute, text: str) -> ColumnElement[bool]:
    """Condition: `column` contains `text`, ignoring case and accents."""
    return func.fold_text(column).like(like_pattern(text), escape="\\")


def equals_folded(column: InstrumentedAttribute, text: str) -> ColumnElement[bool]:
    """Condition: `column` equals `text`, ignoring case and accents.

    Comparison of names (Lot 7, P5): “Marc” and “marc” are the same player, whereas the
    database's unique constraint stays case sensitive. Same normalisation as the search,
    on both sides; no pattern, hence no wildcard to neutralise.
    """
    return func.fold_text(column) == fold_text(text)


def folded_order(column: InstrumentedAttribute) -> tuple[ColumnElement, ...]:
    """Sort keys of a name: folded first, raw next (Lot 12, A7).

    `ORDER BY name` followed SQLite's binary collation: uppercase before lowercase,
    “Élan” after “Zoé”. The folded name puts “Élan” between “Dame” and “Zoé”; the raw
    name, compared code point by code point, makes the order stable between “Abbot” and
    “abbot”. The keys specific to each list (group, identifier, language…) follow, at
    the caller's charge. `fold_text` is called in Python for each row: measured on the
    full catalogue at Lot 12 (`docs/lots/12-consolidation/plan.md`, “Delivered at B4”).
    """
    return (func.fold_text(column), column)
