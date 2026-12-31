"""Text normalisation for search: ignoring case and accents.

A single function, used on both sides of a search: in Python on the typed text, and
in SQL (registered under the name `fold_text` on every SQLite connection, see
`app.db.session`) on the column. Both sides therefore fold the same way, by
construction.

This module lives in `app.db` (and not in the services) so that `session.py` can
import it without depending on the service layer.

Actual scope, not to be over-promised: the NFKD decomposition separates letters from
their marks (é -> e + accent, ç -> c + cedilla, ñ -> n + tilde), the marks are
removed, then `casefold()` folds the case (ß -> ss, Ł -> ł). Letters that do not
decompose stay as they are: "œ" and "ł" become neither "oe" nor "l".

Two evolutions to keep in mind:

* if the database moves to Postgres (§2), the equivalent would be the `unaccent`
  extension (plus `lower`), to plug in at the same call point
  (`app.services.text_search`);
* the local search of Lot 3 (IndexedDB, front end side) must apply the same
  normalisation (`normalize("NFKD")`, removal of `\\p{M}`, `toLowerCase`) so that
  offline and online find the same cards.
"""

import unicodedata


def _strip_marks(text: str) -> str:
    return "".join(char for char in text if not unicodedata.combining(char))


def fold_text(text: str | None) -> str | None:
    """Text without case or accents; `None` stays `None` (NULL column in SQL)."""
    if text is None:
        return None
    # The second removal of marks catches those that `casefold` creates ("İ" becomes "i"
    # + combining dot).
    return _strip_marks(_strip_marks(unicodedata.normalize("NFKD", text)).casefold())
