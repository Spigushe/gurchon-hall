"""Where a scanned card comes from, and which proxy it replaces (Lot 23).

Pure functions, with TypeScript twins for the offline projection (step C1), on a shared
table of cases: `tests/fixtures/scan_source_cases.json`. The device shows what they
give, and the server applies them again on the state it finds when the answer arrives.

* `deck_source`: D9 and D10. "Unsorted" first, otherwise the only storage that has a
  free copy of the printing.
* `loan_source`: D16 and D17. The only source, storage or deck; "Unsorted" has no
  privilege here.
* `replaced_proxy`: D11. The line that gives up a proxy to the card.
"""

from collections.abc import Hashable, Sequence
from dataclasses import dataclass
from enum import StrEnum


class SourceVerdict(StrEnum):
    TAKE = "take"
    NEW = "new"
    """No free copy: one joins the collection (D10, D17)."""
    ASK = "ask"
    """Several sources: the person chooses."""


@dataclass(frozen=True, slots=True)
class SourceChoice[K: Hashable]:
    verdict: SourceVerdict
    source: K | None = None


@dataclass(frozen=True, slots=True)
class ProxyLine:
    """A line of the deck, all of the scanned card, and its proxies."""

    language_code: str
    card_set_id: int
    proxy_quantity: int


def loan_source[K: Hashable](free: Sequence[tuple[K, int]]) -> SourceChoice[K]:
    """`free`: free copies of the printing by source, storage or deck."""
    sources = [key for key, count in free if count > 0]
    if not sources:
        return SourceChoice(SourceVerdict.NEW)
    if len(sources) > 1:
        return SourceChoice(SourceVerdict.ASK)
    return SourceChoice(SourceVerdict.TAKE, sources[0])


def deck_source[K: Hashable](
    free: Sequence[tuple[K, int]], unsorted: K
) -> SourceChoice[K]:
    """`free`: free copies of the printing by storage."""
    if any(key == unsorted and count > 0 for key, count in free):
        return SourceChoice(SourceVerdict.TAKE, unsorted)
    return loan_source(free)


def replaced_proxy(
    lines: Sequence[ProxyLine], language_code: str, card_set_id: int
) -> ProxyLine | None:
    """The line that gives up a proxy, null if the card is to be added.

    The line of the scanned printing first, then one of the same language, then the one
    with the most proxies; the set and the language settle what is left, so that the
    device and the server name the same line.
    """
    candidates = [line for line in lines if line.proxy_quantity > 0]
    if not candidates:
        return None
    return min(
        candidates,
        key=lambda line: (
            (line.language_code, line.card_set_id) != (language_code, card_set_id),
            line.language_code != language_code,
            -line.proxy_quantity,
            line.card_set_id,
            line.language_code,
        ),
    )
