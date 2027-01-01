"""Benches of the study set (Lot 22): pure functions.

A photo is labelled once, then joins every bench whose rule it meets. Users' photos
count as soon as they arrive, in their own bench and in the others; the report of
`card-scan` separates the two origins. The screen holds the names to display.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass

from app.models.enums import StudyPhotoSource

TARGET = 100
"""A goal, not a limit: photos beyond it count too."""


@dataclass(frozen=True)
class BenchPhoto:
    """What the benches need to know of a photo."""

    id: str
    source: StudyPhotoSource
    language_code: str | None
    card_set_id: int | None
    company: str | None
    """Publisher of the labelled set, according to krcg."""
    printing_count: int
    """Number of sets where the card was printed."""
    has_conditions: bool


Selection = Callable[[Sequence[BenchPhoto]], list[BenchPhoto]]


def _where(rule: Callable[[BenchPhoto], bool]) -> Selection:
    return lambda photos: [photo for photo in photos if rule(photo)]


def _in_language(code: str) -> Selection:
    return _where(lambda photo: photo.language_code == code)


def _balanced(photos: Sequence[BenchPhoto]) -> list[BenchPhoto]:
    """As many English as French, plus at most as many in other languages."""
    english = _in_language("EN")(photos)
    french = _in_language("FR")(photos)
    others = _where(lambda photo: photo.language_code not in (None, "EN", "FR"))(photos)
    size = min(len(english), len(french))
    chosen = {photo.id for group in (english, french, others) for photo in group[:size]}
    return [photo for photo in photos if photo.id in chosen]


def _is_old_print(photo: BenchPhoto) -> bool:
    """A publisher other than Paradox. Promo and POD have none at krcg: their photos do
    not count, for want of knowing."""
    return bool(photo.company) and not photo.company.startswith("Paradox")


BENCHES: dict[str, Selection] = {
    "all": list,
    "users": _where(lambda photo: photo.source is StudyPhotoSource.USER_SUBMITTED),
    "all-en": _in_language("EN"),
    "all-fr": _in_language("FR"),
    "all-es": _in_language("ES"),
    "mixed": _balanced,
    # Known set, on a card printed in at least two sets.
    "set-extract": _where(
        lambda photo: photo.card_set_id is not None and photo.printing_count >= 2
    ),
    "old-prints": _where(_is_old_print),
    "hard": _where(lambda photo: photo.has_conditions),
}
