"""Replayable import of the krcg catalogue (`docs/lots/00-02-socle/decisions.md`,
decision 1).

Two sources since the Search lot (P15, amendment to decision 1):

* krcg, the two JSON files it publishes (MIT licence), which make up the whole
  catalogue. The krcg `id` is the VEKN identifier, natural key of `card`;
* `vteslibmeta.csv` from the vtescsv repository, for a single piece of data krcg does
  not publish: the requirement of a library card on the vampire playing it
  (`card.library_requirement`, raw copy). Joined by VEKN identifier. The repository
  declares no licence; krcg already derives from it. Optional for the import: without it
  (`library_meta=None`), the column is not touched. A line whose identifier is unknown,
  which targets a crypt card, or whose name differs from that of krcg is flagged in the
  report (`ImportReport.library_meta_issues`), without failing the import; the last one
  is applied all the same, the identifier being authoritative. A card without a line in
  the file has no requirement.

The sect of a crypt card, which krcg does not publish either, is derived from its text
(`vtes_rules.crypt_sect`, P13); a vampire whose text does not start with a known sect is
flagged (`ImportReport.unknown_sect_cards`).

**Replayable**: the import is an *upsert* from end to end, to replay whenever krcg
publishes something new (translations, reprints, recent cards).

* a known card is updated, never duplicated; its links (types, disciplines) and
  printings are aligned on the source;
* the occurrences of a printing are rewritten as a block;
* translations are merged: falling back to the English name is the display's job, so the
  import never deletes an already known translation;
* a card absent from the source is **not** deleted, since copies or decks may reference
  it;
* everything is done in a single transaction: a corrupt file does not leave a
  half-imported catalogue;
* the version of the catalogue is written in that same transaction (Lot 22): devices
  compare it with theirs to know whether to download the catalogue again.

The date of legality (`legal` in krcg) feeds `Card.legal_from`, updated on replay. The
krcg list appears after the commercial release: the rule applies as is (card not yet
legal = illegal deck), and a card without a date is held to be legal.

Not imported by choice (`docs/lots/00-02-socle/decisions.md`): `rulings`,
`name_variants`, `variants`, `formats`.

The logic is pure with respect to the network: `import_catalog` receives already parsed
data (easy to test against a fixture); `fetch_krcg_sources` and `fetch_library_meta` do
the download, called by `scripts/import_catalog.py`, and `parse_library_meta` reads the
CSV.

**Stable identifiers on replay** (Lot 4, D2/D2a): `card_set` and `card_printing` are now
referenced by the stock (`CardCopy.card_set_id`, composite FK to `card_printing`).
`_sync_card_sets` and `_sync_printings` therefore always reuse the existing instance
(key `abbrev` for the set, `card_set_id` for the printing) rather than creating a new
one: a replay changes neither.

**Placeholder set** (D2b, D2c): a card published without any printing gets a printing
under a placeholder set (`card_set.is_placeholder`), created only once for the whole
catalogue. `ImportReport.placeholder_cards` lists these cards;
`scripts/import_catalog.py` shows them as a warning, without failing the import. On
replay, once the real printing is published by the source, the placeholder printing is
removed if the stock does not reference it, and kept otherwise, the card then appearing
in `ImportReport.reassign_cards` (“to reassign”). This is the only deletion the import
allows itself, limited to what it made itself.
"""

import csv
import io
import json
import re
import urllib.request
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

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
    DeckCard,
    Discipline,
    DisciplineRequirement,
    Language,
    LoanLine,
    PrintOccurrence,
    Sect,
)
from app.services.catalog import record_version
from app.services.catalog_promos import PROMO_SET_CODE
from app.services.vtes_rules import crypt_sect

KRCG_SOURCES: dict[str, str] = {
    "vtes.json": "https://static.krcg.org/data/v5/vtes.json",
    "expansions.json": "https://static.krcg.org/data/v5/expansions.json",
}

# Second source (Search lot, P15). Fixed on the `main` branch of the official
# repository, as krcg is on `v5`: a change in the shape of the file shows when the
# header is read (`parse_library_meta`), not silently.
LIBRARY_META_FILE = "vteslibmeta.csv"
LIBRARY_META_URL = (
    "https://raw.githubusercontent.com/GiottoVerducci/vtescsv/main/vteslibmeta.csv"
)
LIBRARY_META_HEADER = ("Id", "Name", "Requirement")

# krcg only publishes the three-letter codes of disciplines; the full name is that of
# the rules. An unknown code (future discipline) falls back to the code in uppercase
# rather than failing the import.
DISCIPLINE_NAMES: dict[str, str] = {
    "abo": "Abombwe",
    "ani": "Animalism",
    "aus": "Auspex",
    "cel": "Celerity",
    "chi": "Chimerstry",
    "dai": "Daimoinon",
    "def": "Defense",
    "dem": "Dementation",
    "dom": "Dominate",
    "fli": "Flight",
    "for": "Fortitude",
    "inn": "Innocence",
    "jud": "Judgment",
    "mal": "Maleficia",
    "mar": "Martyrdom",
    "mel": "Melpominee",
    "myt": "Mytherceria",
    "nec": "Necromancy",
    "obe": "Obeah",
    "obf": "Obfuscate",
    "obl": "Oblivion",
    "obt": "Obtenebration",
    "pot": "Potence",
    "pre": "Presence",
    "pro": "Protean",
    "qui": "Quietus",
    "red": "Redemption",
    "san": "Sanguinus",
    "ser": "Serpentis",
    "spi": "Spiritus",
    "str": "Striga",
    "tem": "Temporis",
    "tha": "Thaumaturgy",
    "thn": "Thanatosis",
    "val": "Valeren",
    "ven": "Vengeance",
    "vic": "Vicissitude",
    "vis": "Visceratika",
    "viz": "Visions",
}

# Placeholder set (Lot 4, decision D2b): reserved abbreviation, unlikely on the krcg
# side (real codes are two to six characters without an underscore).
PLACEHOLDER_CARD_SET_ABBREV = "_placeholder_"
PLACEHOLDER_CARD_SET_NAME = "Extension tampon (carte sans impression connue)"


@dataclass(frozen=True, slots=True)
class PlaceholderCard:
    """A card flagged by the import (D2c, then unknown sect in the Search lot): VEKN
    identifier and name.
    """

    vekn_id: int
    name: str


@dataclass(frozen=True, slots=True)
class LibraryMetaRow:
    """A line of `vteslibmeta.csv`, as read (trimmed fields)."""

    row_id: str
    name: str
    requirement: str


class LibraryMetaIssue:
    """Reasons for a discrepancy between `vteslibmeta.csv` and the krcg catalogue."""

    UNKNOWN_ID = "unknown_id"
    """Identifier unknown to the catalogue (or unreadable): line ignored."""
    CRYPT_CARD = "crypt_card"
    """The line targets a crypt card: ignored, a library requirement makes no sense for
    it.
    """
    NAME_MISMATCH = "name_mismatch"
    """The name differs from that of krcg: the line is applied, the VEKN identifier
    being authoritative, and flagged so that it gets checked.
    """
    DUPLICATE_ID = "duplicate_id"
    """Second copy of an identifier already read: ignored, the first stays."""


@dataclass(frozen=True, slots=True)
class LibraryMetaReport:
    """A CSV line flagged by the import, without failing it."""

    row_id: str
    name: str
    reason: str
    catalog_name: str | None = None


@dataclass
class ImportReport:
    """What the import did, for display on the command line."""

    cards_created: int = 0
    cards_updated: int = 0
    card_sets: int = 0
    bundles: int = 0
    translations: int = 0
    # D2c: cards placed under the placeholder set for lack of a known printing in the
    # source, and cards that keep one although a real printing is now known (the stock
    # still uses it: “to reassign” on the user's side).
    placeholder_cards: list[PlaceholderCard] = field(default_factory=list)
    reassign_cards: list[PlaceholderCard] = field(default_factory=list)
    # Search lot (P13): crypt cards classified by sect, and vampires whose text does not
    # start with a known sect (sect left empty).
    crypt_sects: dict[str, int] = field(default_factory=dict)
    unknown_sect_cards: list[PlaceholderCard] = field(default_factory=list)
    # Search lot (P15): `None` when `vteslibmeta.csv` was not supplied (column left as
    # is), otherwise the number of cards that got a requirement; and the flagged lines.
    library_requirements: int | None = None
    library_meta_issues: list[LibraryMetaReport] = field(default_factory=list)

    @property
    def cards(self) -> int:
        return self.cards_created + self.cards_updated


def fetch_krcg_sources(
    urls: dict[str, str] = KRCG_SOURCES, timeout: float = 60.0
) -> tuple[list[dict], list[dict]]:
    """Downloads `vtes.json` and `expansions.json`."""
    parsed: dict[str, Any] = {}
    for name, url in urls.items():
        with urllib.request.urlopen(url, timeout=timeout) as response:  # noqa: S310
            parsed[name] = json.load(response)
    return parsed["vtes.json"], parsed["expansions.json"]


def fetch_library_meta(url: str = LIBRARY_META_URL, timeout: float = 60.0) -> str:
    """Downloads `vteslibmeta.csv` and returns it as text (UTF-8, BOM removed)."""
    with urllib.request.urlopen(url, timeout=timeout) as response:  # noqa: S310
        return response.read().decode("utf-8-sig")


def parse_library_meta(text: str) -> list[LibraryMetaRow]:
    """Reads `vteslibmeta.csv`: header `"Id","Name","Requirement"` required.

    A different header raises `ValueError` before the import touches the database: the
    file is followed on a branch, not on a version, and a change of shape must show. An
    empty line is skipped; a line that does not have three fields is too, under an
    unreadable identifier, so as to be flagged as unknown.
    """
    reader = csv.reader(io.StringIO(text.removeprefix("﻿")))
    header = tuple(next(reader, ()))
    if header != LIBRARY_META_HEADER:
        raise ValueError(
            f"{LIBRARY_META_FILE}: unexpected header {header!r}, "
            f"expected {LIBRARY_META_HEADER!r}."
        )
    return [_library_meta_row(fields) for fields in reader if any(fields)]


def _library_meta_row(fields: list[str]) -> LibraryMetaRow:
    if len(fields) != len(LIBRARY_META_HEADER):
        return LibraryMetaRow(row_id="", name=",".join(fields), requirement="")
    row_id, name, requirement = (value.strip() for value in fields)
    return LibraryMetaRow(row_id=row_id, name=name, requirement=requirement)


_VEKN_ID = re.compile(r"[0-9]{1,9}")
r"""`[0-9]` and not `\\d`, which covers Unicode digits; nine digits at most, hence below
`MAX_DB_INT`.
"""

_TRAILING_ARTICLE = re.compile(r"^(?P<rest>.+), The$")


def same_card_name(catalog_name: str, csv_name: str) -> bool:
    """Does the vtescsv name designate the krcg card? vtescsv puts the article at the
    end of the name (“Embrace, The”), krcg leaves it at the start (“The Embrace”): 18
    cards as of 2026-11-03, which are not discrepancies.
    """
    match = _TRAILING_ARTICLE.match(csv_name)
    expected = f"The {match['rest']}" if match else csv_name
    return expected == catalog_name


def _date_or_none(value: str | None) -> date | None:
    """Full ISO date, or `None`: a partial krcg date (“2020-01”) or an empty one counts
    as “unknown” and must not fail the whole import.
    """
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _text_or_none(value: str | None) -> str | None:
    return value or None


class _References:
    """Open reference tables (clans, disciplines, types, languages).

    Loaded once, completed on demand: a new value from krcg becomes a row, not an error.
    """

    def __init__(self, db: Session) -> None:
        self._db = db
        self.clans = {c.name: c for c in db.scalars(select(Clan))}
        self.disciplines = {d.abbrev: d for d in db.scalars(select(Discipline))}
        self.card_types = {t.name: t for t in db.scalars(select(CardType))}
        self.languages = {lang.code: lang for lang in db.scalars(select(Language))}
        self.sects = {s.name: s for s in db.scalars(select(Sect))}

    def sect(self, name: str) -> Sect:
        if name not in self.sects:
            self.sects[name] = Sect(name=name)
            self._db.add(self.sects[name])
        return self.sects[name]

    def clan(self, name: str) -> Clan:
        if name not in self.clans:
            self.clans[name] = Clan(name=name)
            self._db.add(self.clans[name])
        return self.clans[name]

    def discipline(self, code: str) -> Discipline:
        abbrev = code.lower()
        if abbrev not in self.disciplines:
            name = DISCIPLINE_NAMES.get(abbrev, code.upper())
            self.disciplines[abbrev] = Discipline(name=name, abbrev=abbrev)
            self._db.add(self.disciplines[abbrev])
        return self.disciplines[abbrev]

    def card_type(self, name: str) -> CardType:
        if name not in self.card_types:
            self.card_types[name] = CardType(name=name)
            self._db.add(self.card_types[name])
        return self.card_types[name]

    def language(self, code: str) -> Language:
        if code not in self.languages:
            self.languages[code] = Language(code=code, label=code, sort_order=50)
            self._db.add(self.languages[code])
        return self.languages[code]


def _sync_card_sets(
    db: Session, expansions: list[dict], report: ImportReport
) -> dict[str, CardSet]:
    """Sets, keyed on `abbrev` (the krcg `id` is not unique, see §6)."""
    card_sets = {s.abbrev: s for s in db.scalars(select(CardSet))}
    for raw in expansions:
        card_set = card_sets.get(raw["code"])
        if card_set is None:
            card_set = card_sets[raw["code"]] = CardSet(abbrev=raw["code"])
            db.add(card_set)
        card_set.full_name = _text_or_none(raw.get("name"))
        card_set.release_date = _date_or_none(raw.get("release_date"))
        card_set.company = _text_or_none(raw.get("company"))
        report.card_sets += 1
    db.flush()
    return card_sets


def _card_set_for(
    code: str, card_sets: dict[str, CardSet], db: Session
) -> CardSet:
    """The set `code`, created on the fly if `expansions.json` does not know it.

    As for products: keep the link rather than lose the card; the other fields stay null
    (a replay will fill them if krcg publishes them).
    """
    card_set = card_sets.get(code)
    if card_set is None:
        card_set = card_sets[code] = CardSet(abbrev=code)
        db.add(card_set)
        db.flush()
    return card_set


def _sync_bundles(
    db: Session,
    expansions: list[dict],
    card_sets: dict[str, CardSet],
    report: ImportReport,
) -> dict[tuple[int, str], Bundle]:
    """Products, keyed on (set, code); the code may be empty."""
    bundles = {(b.card_set_id, b.code): b for b in db.scalars(select(Bundle))}
    for raw_set in expansions:
        card_set = card_sets[raw_set["code"]]
        for raw in raw_set.get("bundles", {}).values():
            key = (card_set.id, raw["code"])
            bundle = bundles.get(key)
            if bundle is None:
                bundle = bundles[key] = Bundle(card_set_id=card_set.id, code=key[1])
                db.add(bundle)
            bundle.name = _text_or_none(raw.get("name"))
            # `size >= 1` in the database: a declared 0 counts as “unknown”.
            bundle.size = raw.get("size") or None
            bundle.release_date = _date_or_none(raw.get("release_date"))
            report.bundles += 1
    db.flush()
    return bundles


def _card_fields(raw: dict, refs: _References) -> dict[str, Any]:
    is_crypt = raw["kind"] == "Crypt"
    cost = raw.get("cost")
    requirement = raw.get("discipline_requirement") or {}
    return {
        "name": raw["printed_name"],
        "category": CardCategory.CRYPT if is_crypt else CardCategory.LIBRARY,
        "clan": refs.clan(raw["clan"]) if raw.get("clan") else None,
        "capacity": raw.get("capacity"),
        "group_code": raw.get("group"),
        "advanced": raw.get("advanced", False),
        "title": _text_or_none(raw.get("title")),
        # A value “X” is textual: `cost_value` is a string.
        "cost_type": CostType(cost["type"].lower()) if cost else None,
        "cost_value": str(cost["value"]) if cost else None,
        "burn_option": raw.get("burn_option", False),
        "trifle": raw.get("trifle", False),
        "clan_requirement": ", ".join(raw.get("clan_requirement") or []) or None,
        "path_requirement": ", ".join(raw.get("path_requirement") or []) or None,
        # “Mono” without a discipline = no requirement: the model wants it null.
        "discipline_requirement": (
            DisciplineRequirement(requirement["type"].lower())
            if requirement.get("disciplines")
            else None
        ),
        "path": _text_or_none(raw.get("path")),
        "card_text": _text_or_none(raw.get("text")),
        "flavor_text": _text_or_none(raw.get("flavor")),
        "artist": ", ".join(raw.get("artists") or []) or None,
        "banned_on": _date_or_none(raw.get("banned")),
        "legal_from": _date_or_none(raw.get("legal")),
        "image_url": _text_or_none(raw.get("url")),
    }


def _sync_links(card: Card, raw: dict, refs: _References) -> None:
    """Aligns the card's types and disciplines on the source."""
    wanted_types = {refs.card_type(name) for name in raw["types"]}
    kept = []
    for link in card.type_links:
        if link.card_type in wanted_types:
            wanted_types.discard(link.card_type)
            kept.append(link)
    kept.extend(CardTypeLink(card_type=card_type) for card_type in wanted_types)
    card.type_links = kept

    # Crypt: the case of the code carries the level (uppercase = superior). Library: the
    # required disciplines, always in lowercase.
    if raw["kind"] == "Crypt":
        codes = raw.get("disciplines") or []
    else:
        codes = (raw.get("discipline_requirement") or {}).get("disciplines") or []
    wanted = {}
    for code in codes:
        wanted[refs.discipline(code)] = code.isupper()
    kept_disciplines = []
    for link in card.discipline_links:
        if link.discipline in wanted:
            link.superior = wanted.pop(link.discipline)
            kept_disciplines.append(link)
    kept_disciplines.extend(
        CardDisciplineLink(discipline=discipline, superior=superior)
        for discipline, superior in wanted.items()
    )
    card.discipline_links = kept_disciplines


def _sync_sect(card: Card, raw: dict, refs: _References, report: ImportReport) -> None:
    """Sect derived from the text for a crypt card (P13), null otherwise."""
    if raw["kind"] != "Crypt":
        card.sect = None
        return
    name = crypt_sect(raw.get("text"), imbued="Imbued" in raw["types"])
    if name is None:
        card.sect = None
        report.unknown_sect_cards.append(
            PlaceholderCard(vekn_id=card.vekn_id, name=card.name)
        )
        return
    card.sect = refs.sect(name)
    report.crypt_sects[name] = report.crypt_sects.get(name, 0) + 1


def _library_meta_verdict(
    row: LibraryMetaRow, cards: dict[int, Card], seen: set[int]
) -> tuple[Card | None, LibraryMetaReport | None]:
    """The card the line feeds (or none), and the discrepancy to flag."""
    vekn_id = int(row.row_id) if _VEKN_ID.fullmatch(row.row_id) else None
    card = cards.get(vekn_id) if vekn_id is not None else None
    if card is None:
        return None, _issue(row, LibraryMetaIssue.UNKNOWN_ID)
    if card.vekn_id in seen:
        return None, _issue(row, LibraryMetaIssue.DUPLICATE_ID, card)
    seen.add(card.vekn_id)
    if card.category is CardCategory.CRYPT:
        return None, _issue(row, LibraryMetaIssue.CRYPT_CARD, card)
    if not same_card_name(card.name, row.name):
        return card, _issue(row, LibraryMetaIssue.NAME_MISMATCH, card)
    return card, None


def _issue(
    row: LibraryMetaRow, reason: str, card: Card | None = None
) -> LibraryMetaReport:
    return LibraryMetaReport(
        row_id=row.row_id,
        name=row.name,
        reason=reason,
        catalog_name=card.name if card is not None else None,
    )


def _sync_library_requirements(
    cards: dict[int, Card], rows: list[LibraryMetaRow], report: ImportReport
) -> None:
    """Aligns `card.library_requirement` on `vteslibmeta.csv` (P15).

    Every card of the catalogue is revisited: the one a retained line designates gets
    its raw value, the others no longer have a requirement. A replay rewrites the same
    values, with no possible duplicate (one column per card).
    """
    wanted: dict[int, str | None] = {}
    seen: set[int] = set()
    for row in rows:
        card, issue = _library_meta_verdict(row, cards, seen)
        if issue is not None:
            report.library_meta_issues.append(issue)
        if card is not None:
            wanted[card.vekn_id] = row.requirement or None
    for card in cards.values():
        card.library_requirement = wanted.get(card.vekn_id)
    report.library_requirements = sum(1 for value in wanted.values() if value)


def _occurrences(
    raw_print: dict,
    card_set: CardSet,
    bundles: dict[tuple[int, str], Bundle],
    db: Session,
) -> list[CardPrintingOccurrence]:
    result = []
    for raw in raw_print["occurrences"]:
        kind = PrintOccurrence(raw["type"].lower())
        occurrence = CardPrintingOccurrence(occurrence_type=kind)
        if kind is PrintOccurrence.RARITY:
            occurrence.frequency = _text_or_none(raw.get("frequency"))
            occurrence.multiplier = raw.get("multiplier") or None
        elif kind is PrintOccurrence.PRECON:
            code = raw.get("bundle") or ""
            bundle = bundles.get((card_set.id, code))
            if bundle is None:
                # Precon cited but missing from expansions.json: keep the link rather
                # than lose the contents of the product.
                bundle = bundles[(card_set.id, code)] = Bundle(
                    card_set_id=card_set.id, code=code
                )
                db.add(bundle)
                db.flush()
            # By the key and not by the relationship: `occurrence.bundle = ...` would
            # bring it into the session (backref) before its printing.
            occurrence.bundle_id = bundle.id
            occurrence.copies = raw.get("copies") or None
        else:
            occurrence.released_on = _date_or_none(raw.get("date"))
        result.append(occurrence)
    return result


def _placeholder_card_set(db: Session, card_sets: dict[str, CardSet]) -> CardSet:
    """The placeholder set (D2b), created if needed: a single one for the whole
    catalogue, found by its marker rather than recreated on each import.
    """
    card_set = card_sets.get(PLACEHOLDER_CARD_SET_ABBREV)
    if card_set is not None:
        return card_set
    card_set = db.scalars(
        select(CardSet).where(CardSet.is_placeholder.is_(True))
    ).one_or_none()
    if card_set is None:
        card_set = CardSet(
            abbrev=PLACEHOLDER_CARD_SET_ABBREV,
            full_name=PLACEHOLDER_CARD_SET_NAME,
            is_placeholder=True,
        )
        db.add(card_set)
        db.flush()
    card_sets[PLACEHOLDER_CARD_SET_ABBREV] = card_set
    return card_set


def _still_used(db: Session, printing: CardPrinting) -> bool:
    """True if a collection entry, a deck line or a loan line references the
    printing: the database would refuse its deletion."""
    return any(
        db.scalar(
            select(model.card_id)
            .where(
                model.card_id == printing.card_id,
                model.card_set_id == printing.card_set_id,
            )
            .limit(1)
        )
        for model in (CardCopy, DeckCard, LoanLine)
    )


def _sync_printings(
    db: Session,
    card: Card,
    raw: dict,
    card_sets: dict[str, CardSet],
    bundles: dict[tuple[int, str], Bundle],
    report: ImportReport,
) -> None:
    existing = {p.card_set_id: p for p in card.printings}
    kept = []
    for raw_print in raw["prints"]:
        card_set = _card_set_for(raw_print["set"]["code"], card_sets, db)
        printing = existing.get(card_set.id) or CardPrinting(card_set=card_set)
        printing.image_url = _text_or_none(raw_print.get("url"))
        printing.occurrences = _occurrences(raw_print, card_set, bundles, db)
        kept.append(printing)

    if kept:
        # Real printings exist. A placeholder printing set by a previous import (D2b)
        # then has no reason to exist any more (the only deletion the import allows
        # itself, `docs/lots/00-02-socle/decisions.md`, limited to what it made itself),
        # unless the stock still references it: in that case it is kept and the card is
        # flagged “to reassign” (D2c).
        placeholder = next(
            (p for p in card.printings if p.card_set.is_placeholder and p not in kept),
            None,
        )
        if placeholder is not None:
            # Since Lot 4b (track A1,
            # `docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`), a
            # deck line can reference a printing without going through a collection
            # entry (all-proxy line, `card_copy` absent): count it too, otherwise the
            # import would delete a placeholder printing still used by a deck and would
            # fail with an `IntegrityError`.
            if _still_used(db, placeholder):
                kept.append(placeholder)
                report.reassign_cards.append(
                    PlaceholderCard(vekn_id=card.vekn_id, name=card.name)
                )
            # otherwise: not adding it to `kept` is enough to make it disappear at the
            # assignment `card.printings = kept` below (delete-orphan).

        # Same care for a promo added by our own list (`catalog_promos`) that krcg now
        # publishes under another set: an account may own it.
        kept += [
            printing
            for printing in card.printings
            if printing.card_set.abbrev == PROMO_SET_CODE
            and printing not in kept
            and _still_used(db, printing)
        ]
    else:
        # No printing known from the source (D2b): placeholder set, created if needed,
        # with a placeholder printing for this card.
        placeholder_set = _placeholder_card_set(db, card_sets)
        placeholder = existing.get(placeholder_set.id) or CardPrinting(
            card_set=placeholder_set
        )
        placeholder.occurrences = []
        kept.append(placeholder)
        report.placeholder_cards.append(
            PlaceholderCard(vekn_id=card.vekn_id, name=card.name)
        )

    card.printings = kept


def _sync_translations(
    card: Card, raw: dict, refs: _References, report: ImportReport
) -> None:
    existing = {t.language_code: t for t in card.translations}
    for lang, raw_tr in (raw.get("i18n") or {}).items():
        code = lang.upper()
        refs.language(code)
        translation = existing.get(code)
        if translation is None:
            translation = CardTranslation(language_code=code)
            card.translations.append(translation)
        translation.name = raw_tr["name"]
        translation.card_text = _text_or_none(raw_tr.get("text"))
        translation.flavor_text = _text_or_none(raw_tr.get("flavor"))
        translation.image_url = _text_or_none(raw_tr.get("url"))
        report.translations += 1


def import_catalog(
    db: Session,
    vtes: list[dict],
    expansions: list[dict],
    library_meta: list[LibraryMetaRow] | None = None,
) -> ImportReport:
    """Imports (or updates) the catalogue, in a single transaction.

    `library_meta`: lines of `vteslibmeta.csv` (`parse_library_meta`). Without them, the
    requirements already in the database are not touched: a krcg-only import does not
    erase them.
    """
    report = ImportReport()
    try:
        refs = _References(db)
        card_sets = _sync_card_sets(db, expansions, report)
        bundles = _sync_bundles(db, expansions, card_sets, report)

        existing = {
            card.vekn_id: card
            for card in db.scalars(
                select(Card).options(
                    selectinload(Card.type_links).selectinload(CardTypeLink.card_type),
                    selectinload(Card.discipline_links).selectinload(
                        CardDisciplineLink.discipline
                    ),
                    # The occurrences too, otherwise a replay loads them one printing at
                    # a time (they are rewritten as a block).
                    selectinload(Card.printings).selectinload(
                        CardPrinting.occurrences
                    ),
                    selectinload(Card.translations),
                )
            )
        }
        for raw in vtes:
            card = existing.get(raw["id"])
            created = card is None
            if created:
                card = existing[raw["id"]] = Card(vekn_id=raw["id"])
            for attr, value in _card_fields(raw, refs).items():
                setattr(card, attr, value)
            if created:
                # Added once its mandatory columns are filled in: an automatic flush
                # must never see a card without a name.
                db.add(card)
                report.cards_created += 1
            else:
                report.cards_updated += 1
            _sync_sect(card, raw, refs, report)
            _sync_links(card, raw, refs)
            _sync_printings(db, card, raw, card_sets, bundles, report)
            _sync_translations(card, raw, refs, report)
        if library_meta is not None:
            _sync_library_requirements(existing, library_meta, report)
        db.flush()
        # The version is read back from the database, not from the objects just edited.
        db.expire_all()
        record_version(db)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return report
