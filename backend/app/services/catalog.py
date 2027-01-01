"""Reading the catalogue: cards, products, languages.

The catalogue is read-only on the API side (it comes from the krcg import); only the
list of languages, open by decision (`docs/lots/00-02-socle/decisions.md`), accepts
additions.
"""

import hashlib
from collections.abc import Sequence
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import (
    Bundle,
    Card,
    CardCategory,
    CardDisciplineLink,
    CardPrinting,
    CardPrintingOccurrence,
    CardSet,
    CatalogVersion,
    Language,
    PrintOccurrence,
)
from app.schemas.catalog import (
    BundleCardRead,
    BundleContentRead,
    CardListItem,
    CardRead,
    CardSearchItem,
    CardSummary,
)
from app.schemas.reference import LanguageCreate
from app.services.errors import ConflictError, NotFoundError
from app.services.persistence import commit_or_conflict
from app.services.text_search import contains_folded, folded_order
from app.services.vtes_rules import library_requirement


def normalize_language_code(code: str) -> str:
    """Language codes in uppercase (“fr” and “FR” designate the same)."""
    return code.strip().upper()


def list_languages(db: Session) -> list[Language]:
    stmt = select(Language).order_by(Language.sort_order, Language.code)
    return list(db.scalars(stmt))


def get_language(db: Session, code: str) -> Language:
    language = db.get(Language, normalize_language_code(code))
    if language is None:
        raise NotFoundError(
            f"Unknown language: {code!r}.",
            code="language_not_found",
            language_code=code,
        )
    return language


def _language_exists(code: str) -> ConflictError:
    return ConflictError(
        f"The language {code} already exists.",
        code="language_exists",
        language_code=code,
    )


def create_language(db: Session, payload: LanguageCreate) -> Language:
    code = normalize_language_code(payload.code)
    if db.get(Language, code) is not None:
        raise _language_exists(code)
    language = Language(code=code, label=payload.label, sort_order=payload.sort_order)
    db.add(language)
    commit_or_conflict(db, _language_exists(code))
    return language


def list_card_sets(db: Session) -> list[CardSet]:
    """Sets of the catalogue (`GET /extensions`), oldest first; sets without a date
    (Promo, POD, placeholder) last.
    """
    stmt = select(CardSet).order_by(
        CardSet.release_date.is_(None), CardSet.release_date, CardSet.abbrev
    )
    return list(db.scalars(stmt))


def _printing_effective_date(printing: CardPrinting) -> date | None:
    """Date of a printing (D2a, rule 1): the most recent `released_on` of its
    occurrences, failing that the `release_date` of its set.
    """
    occurrence_dates = [
        occurrence.released_on
        for occurrence in printing.occurrences
        if occurrence.released_on is not None
    ]
    if occurrence_dates:
        return max(occurrence_dates)
    return printing.card_set.release_date


def _is_promo_set(card_set: CardSet) -> bool:
    """“Promo” and the promo packs, recognised by the start of their full name."""
    return (card_set.full_name or "").casefold().startswith("promo")


def latest_card_set_id(card: Card) -> int:
    """Set of the latest version of a card (decision D2a).

    `card.printings` must be preloaded with `card_set` and `occurrences`
    (`selectinload`/`joinedload` on the caller's side): this function makes no query, to
    stay free of N+1 on a page of results.

    Rule, in order: the most recent date (rule 1, above); on a tie, a dated set
    (commercial product) comes before a set without a date (Promo, POD), rule 2; then
    the set abbreviation in alphabetical order, rule 3, stable from one database to
    another. A promo set (“Promo”, “Promo Pack 1”…) only counts if the card has no other
    real printing (Lot 22), and the placeholder set (D2b) if it is the only printing.
    """
    printings = card.printings
    if not printings:
        # Impossible once the import is in place (D2b guarantees at least one printing,
        # real or placeholder, for every card of the catalogue).
        raise NotImplementedError(
            f"Card {card.id} without a printing: the import must set a "
            "placeholder set (D2b) before this function is called."
        )
    candidates = [p for p in printings if not p.card_set.is_placeholder]
    if not candidates:
        # Only remaining printing(s): the placeholder one(s).
        candidates = printings
    candidates = [p for p in candidates if not _is_promo_set(p.card_set)] or candidates

    def sort_key(printing: CardPrinting) -> tuple[int, bool, str]:
        effective = _printing_effective_date(printing) or date.min
        extension_dated = printing.card_set.release_date is not None
        return (-effective.toordinal(), not extension_dated, printing.card_set.abbrev)

    return min(candidates, key=sort_key).card_set_id


def _printing_fields(card: Card) -> dict[str, object]:
    """The two printing fields of `CardListItem` (Lot 4)."""
    return {
        "card_set_ids": sorted(p.card_set_id for p in card.printings),
        "latest_card_set_id": latest_card_set_id(card),
    }


def _requirement_fields(card: Card) -> dict[str, object]:
    """Reading of `card.library_requirement` (Search lot, A3): the rule “a title implies
    its sect” is in `vtes_rules`, never in the client.
    """
    requirement = library_requirement(card.library_requirement)
    return {
        "required_sects": list(requirement.sects),
        "required_titles": list(requirement.titles),
        "requires_titled": requirement.titled,
        "requires_non_titled": requirement.non_titled,
        "other_requirements": list(requirement.other),
    }


def _translated_names(card: Card) -> dict[str, object]:
    """Translated names of the list line (A7), sorted by language."""
    return {
        "translated_names": [
            {"language_code": t.language_code, "name": t.name}
            for t in sorted(card.translations, key=lambda t: t.language_code)
        ]
    }


def _ordered_relations(card: Card) -> dict[str, object]:
    """Defined order of types (by name) and disciplines (by abbreviation): without it,
    the order depends on SQLite's query plan, and an identical response from one call
    to the next is no longer guaranteed (Search lot, B1).
    """
    return {
        "types": sorted(card.types, key=lambda t: t.name),
        "discipline_links": sorted(
            card.discipline_links,
            key=lambda link: (link.discipline.abbrev or "", link.discipline_id),
        ),
    }


_COMPUTED_FIELDS = frozenset(
    {
        "types",
        "discipline_links",
        "card_set_ids",
        "latest_card_set_id",
        "required_sects",
        "required_titles",
        "requires_titled",
        "requires_non_titled",
        "other_requirements",
        "translated_names",
    }
)
"""Read fields computed by the service, which are neither columns nor relationships of
`Card`.
"""


def _card_read[T: CardListItem](card: Card, schema: type[T]) -> T:
    """Fills `schema` from the card: each field read with `getattr`, except the computed
    ones. The relationships read must be preloaded by the caller, otherwise each card
    of a page triggers its own queries.
    """
    computed = {
        **_printing_fields(card),
        **_requirement_fields(card),
        **_ordered_relations(card),
    }
    if "translated_names" in schema.model_fields:
        computed.update(_translated_names(card))
    return schema.model_validate(
        {
            **{
                name: getattr(card, name)
                for name in schema.model_fields
                if name not in _COMPUTED_FIELDS
            },
            **computed,
        }
    )


def list_cards(
    db: Session,
    *,
    q: str | None = None,
    category: CardCategory | None = None,
    clan_id: int | None = None,
    ids: Sequence[int] | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[CardSearchItem]:
    # Search lot (A1, B1): same assembler as `get_card`, hence same shape; the number of
    # queries does not depend on the page size (dedicated test).
    stmt = select(Card).options(
        joinedload(Card.clan),
        joinedload(Card.sect),
        selectinload(Card.types),
        selectinload(Card.discipline_links).joinedload(CardDisciplineLink.discipline),
        selectinload(Card.translations),
        selectinload(Card.printings).joinedload(CardPrinting.card_set),
        # Needed by `latest_card_set_id` (D2a, rule 1): without this preload, each card
        # of the page would trigger its own query for occurrences (N+1).
        selectinload(Card.printings).selectinload(CardPrinting.occurrences),
    )
    if q:
        stmt = stmt.where(contains_folded(Card.name, q))
    if category is not None:
        stmt = stmt.where(Card.category == category)
    if clan_id is not None:
        stmt = stmt.where(Card.clan_id == clan_id)
    if ids:
        stmt = stmt.where(Card.id.in_(ids))
    stmt = stmt.order_by(*folded_order(Card.name), Card.group_code, Card.id)
    stmt = stmt.limit(limit).offset(offset)
    return [_card_read(card, CardSearchItem) for card in db.scalars(stmt)]


VERSION_ROW_ID = 1
VERSION_PAGE = 500


def read_version(db: Session) -> str | None:
    """Version written by the last import; `None` if there was none since R26."""
    row = db.get(CatalogVersion, VERSION_ROW_ID)
    return None if row is None else row.version


def record_version(db: Session) -> str:
    """Fingerprint of every line of `GET /cartes`, kept for `read_version`.

    Taken on what a device downloads, identifiers included: an import that changes
    nothing keeps the version, a new field of the contract changes it. Does not commit.
    """
    digest = hashlib.sha256()
    offset = 0
    while page := list_cards(db, limit=VERSION_PAGE, offset=offset):
        for card in page:
            digest.update(card.model_dump_json().encode())
        offset += VERSION_PAGE
    version = digest.hexdigest()
    db.merge(CatalogVersion(id=VERSION_ROW_ID, version=version))
    return version


def get_card(db: Session, card_id: int) -> CardRead:
    """Full sheet, with everything `CardRead` exposes preloaded."""
    stmt = (
        select(Card)
        .where(Card.id == card_id)
        .options(
            joinedload(Card.clan),
            joinedload(Card.sect),
            selectinload(Card.types),
            selectinload(Card.discipline_links).joinedload(CardDisciplineLink.discipline),
            selectinload(Card.printings).joinedload(CardPrinting.card_set),
            selectinload(Card.printings)
            .selectinload(CardPrinting.occurrences)
            .joinedload(CardPrintingOccurrence.bundle),
            selectinload(Card.translations),
        )
    )
    card = db.scalars(stmt).one_or_none()
    if card is None:
        raise NotFoundError(
            f"Card {card_id} not found.", code="card_not_found", card_id=card_id
        )
    return _card_read(card, CardRead)


def list_bundles(
    db: Session, *, card_set_id: int | None = None, q: str | None = None
) -> list[Bundle]:
    stmt = select(Bundle)
    if card_set_id is not None:
        stmt = stmt.where(Bundle.card_set_id == card_set_id)
    if q:
        stmt = stmt.where(contains_folded(Bundle.name, q))
    return list(db.scalars(stmt.order_by(Bundle.card_set_id, Bundle.code)))


def get_bundle(db: Session, bundle_id: int) -> Bundle:
    bundle = db.get(Bundle, bundle_id)
    if bundle is None:
        raise NotFoundError(
            f"Product {bundle_id} not found.",
            code="bundle_not_found",
            bundle_id=bundle_id,
        )
    return bundle


def get_printing(db: Session, card_id: int, card_set_id: int) -> CardPrinting:
    """The designated printing (card × set), or a readable 404.

    `card_copy.card_set_id` (D2, Lot 4) must always point to a real printing: the
    composite foreign key to `card_printing` already guarantees it at database level,
    but a 404 refusal is more readable than an integrity 409 (§ B1 of
    `docs/lots/04-inventaire/plan.md`). To check before any write to `card_copy` or
    `deck_card`, even before the “not in the collection” check.
    """
    printing = db.scalars(
        select(CardPrinting).where(
            CardPrinting.card_id == card_id, CardPrinting.card_set_id == card_set_id
        )
    ).one_or_none()
    if printing is None:
        raise NotFoundError(
            f"Card {card_id} was not printed in set {card_set_id}.",
            code="printing_not_found",
            card_id=card_id,
            card_set_id=card_set_id,
        )
    return printing


def bundle_contents(db: Session, bundle_id: int) -> list[tuple[Card, int]]:
    """Contents of a product: (card, copies), crypt first then by name.

    Projection of the `precon` occurrences that designate the product. A card listed by
    several occurrences of the same product has its copies added up.
    """
    copies_by_card = dict(
        db.execute(
            select(CardPrinting.card_id, func.sum(CardPrintingOccurrence.copies))
            .join(
                CardPrintingOccurrence,
                CardPrintingOccurrence.card_printing_id == CardPrinting.id,
            )
            .where(
                CardPrintingOccurrence.bundle_id == bundle_id,
                CardPrintingOccurrence.occurrence_type == PrintOccurrence.PRECON,
            )
            .group_by(CardPrinting.card_id)
        ).all()
    )
    cards = db.scalars(
        select(Card).where(Card.id.in_(list(copies_by_card))).options(joinedload(Card.clan))
    )
    contents = [(card, int(copies_by_card[card.id] or 1)) for card in cards]
    contents.sort(
        key=lambda item: (item[0].category is not CardCategory.CRYPT, item[0].name)
    )
    return contents


def get_bundle_content(db: Session, bundle_id: int) -> BundleContentRead:
    bundle = get_bundle(db, bundle_id)
    cards = [
        BundleCardRead(card=CardSummary.model_validate(card), copies=copies)
        for card, copies in bundle_contents(db, bundle_id)
    ]
    return BundleContentRead.model_validate(bundle).model_copy(update={"cards": cards})
