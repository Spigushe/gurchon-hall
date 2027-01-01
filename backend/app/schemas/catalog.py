"""Schemas of the card catalogue.

The catalogue is **read-only** on the API side: it comes from the import of the krcg
JSON (`docs/lots/00-02-socle/decisions.md` (decision 1)). No `CardCreate` nor
`CardUpdate`: if a card is missing, the import must be rerun, not entered by hand in
a way that would diverge from the source.
"""

from datetime import date

from pydantic import Field

from app.models.enums import (
    CardCategory,
    CostType,
    DisciplineRequirement,
    PrintOccurrence,
)
from app.schemas.base import ReadModel
from app.schemas.reference import (
    BundleRead,
    CardSetRead,
    CardTypeRead,
    ClanRead,
    DisciplineRead,
    SectRead,
)


class CardDisciplineRead(ReadModel):
    """Discipline required by a card, with its level."""

    discipline: DisciplineRead
    superior: bool = Field(
        description="Superior level (upper-case code at krcg)."
    )


class CardPrintingOccurrenceRead(ReadModel):
    """How a card appears in a set.

    The filled fields depend on the type: frequency and multiplier for a booster,
    product and copies for a precon, date for a promo.
    """

    occurrence_type: PrintOccurrence
    frequency: str | None = Field(
        default=None,
        description="Booster rarity code (C, U, R, V…).",
    )
    multiplier: float | None = Field(
        default=None,
        description="Average number of copies per booster (0.5 possible).",
    )
    copies: int | None = Field(
        default=None,
        description="Number of copies in the product, for a precon.",
    )
    released_on: date | None = None
    bundle: BundleRead | None = None


class CardPrintingRead(ReadModel):
    """Presence of a card in a set, and through which products."""

    card_set: CardSetRead
    image_url: str | None = Field(
        default=None,
        description=(
            "Scan of the card as printed in this set: an absolute URL, or a path of "
            "this API (`/cartes/promos/...`) for a promo krcg does not illustrate."
        ),
    )
    occurrences: list[CardPrintingOccurrenceRead] = []


class CardTranslationRead(ReadModel):
    """Localised labels of a card.

    Distinct from the collection: translating a card says nothing about owning it,
    and owning a copy in French does not imply knowing its official translation.
    """

    language_code: str
    name: str
    card_text: str | None = None
    flavor_text: str | None = None
    image_url: str | None = Field(
        default=None,
        description="Scan of the localised version, when it exists.",
    )


class CardSummary(ReadModel):
    """Short view of a card, for lists and autocompletion."""

    id: int
    vekn_id: int
    name: str
    category: CardCategory
    clan: ClanRead | None = None
    capacity: int | None = None
    group_code: str | None = None
    advanced: bool = False
    image_url: str | None = Field(
        default=None,
        description="Scan of the card (English reference version).",
    )


class CardListItem(CardSummary):
    """A catalogue card with everything search filters on.

    Common base of the list row (`CardSearchItem`) and of the sheet (`CardRead`). Two
    families of fields:

    * the printings (Lot 4): what the offline client must know to file a copy under a
      real printing without calling the API again, the sets where the card was
      printed and the one to take by default when nothing designates the printing (a
      card played as proxy, decision D2a);
    * since the Chercher lot (A1), what the filters of the Search screen read in the
      local mirror: sect, title, path, cost, requirements, disciplines, types,
      English text, legality dates, and the requirement towards the vampire, read by
      the server (A3).

    Distinct from `CardSummary`, which remains the short view embedded in stock,
    decks and products: these fields have no use there.
    """

    card_set_ids: list[int] = Field(
        default=[],
        description=(
            "Sets where the card was printed (`GET /extensions`), sorted "
            "by identifier. Never empty: every card has at least one "
            "printing, if need be under the placeholder set."
        ),
    )
    latest_card_set_id: int = Field(
        description=(
            "Set of the latest version of the card, computed by the "
            "server: most recent date among the occurrences of "
            "the printing (failing that, the date of the set); at equal date, "
            "a dated set comes before a set without a date, then the "
            "first abbreviation in alphabetical order. A promo set (full name "
            "starting with “Promo”) only counts if the card has no other "
            "real set, and the placeholder set if it is the only one. Default "
            "printing when nothing designates which to play, a card as proxy "
            "for example."
        ),
    )


    sect: SectRead | None = Field(
        default=None,
        description=(
            "Sect of a crypt card, derived from its text at import "
            "(first word, or second after \"Advanced\"; \"Imbued\" for an "
            "imbued). Empty for a library card, and for a vampire "
            "whose text does not start with a known sect."
        ),
    )
    title: str | None = Field(
        default=None,
        description=(
            "Title of a vampire, as krcg writes it (\"Prince\", \"Inner "
            "Circle\", \"1 Vote\"…): that of its face, not of a merged text."
        ),
    )
    path: str | None = None
    cost_type: CostType | None = Field(
        default=None,
        description="Nature of the cost: a card never has more than one.",
    )
    cost_value: str | None = Field(
        default=None,
        description=(
            "Amount of the cost. String and not integer: 25 cards cost \"X\"."
        ),
    )
    clan_requirement: str | None = Field(
        default=None,
        description=(
            "Clan(s) required by the card, joined by \", \" (comma and "
            "space); no clan name contains a comma."
        ),
    )
    path_requirement: str | None = None
    discipline_requirement: DisciplineRequirement | None = Field(
        default=None,
        description=(
            "How to combine the listed disciplines: a single one, a choice, "
            "or all together."
        ),
    )
    library_requirement: str | None = Field(
        default=None,
        description=(
            "Requirement towards the vampire who plays the card, raw, as "
            "`vteslibmeta.csv` (vtescsv) writes it: values separated by a "
            "comma (\"prince,justicar\", \"sabbat,titled\"). Empty when the "
            "file has no row for the card. The four fields "
            "`required_*` and `other_requirements` are its reading."
        ),
    )
    required_sects: list[str] = Field(
        default=[],
        description=(
            "Required sects, any one of them, names from the sect table "
            "(Camarilla, Sabbat, Laibon, Independent, Anarch, Imbued), including those "
            "that a required title implies (a Prince requires the "
            "Camarilla). An exclusion reads on vampire sects: "
            "\"non-anarch\" requires Camarilla, Sabbat, Laibon or Independent, and "
            "\"non-anarch,prince\" the Camarilla. Empty: no sect required."
        ),
    )
    required_titles: list[str] = Field(
        default=[],
        description=(
            "Precise titles required, any one of them, written like a "
            "vampire's title (`title`): \"Prince\", \"Inner Circle\", \"1 Vote\"…"
        ),
    )
    requires_titled: bool = Field(
        default=False,
        description="Requires a titled vampire, whatever the title.",
    )
    requires_non_titled: bool = Field(
        default=False,
        description="Requires a vampire without a title.",
    )
    other_requirements: list[str] = Field(
        default=[],
        description=(
            "The rest of the requirement, as written in the file: capacity "
            "(\"capacity 5 or more\"), Gehenna, Black Hand, Seraph, "
            "\"non-sterile\", \"non-red list\"… Not filterable in the Chercher lot."
        ),
    )
    card_text: str | None = Field(
        default=None,
        description="English text of the card (discipline icons \"[pot]\").",
    )
    banned_on: date | None = Field(
        default=None,
        description="Ban date published by the VEKN, empty otherwise.",
    )
    legal_from: date | None = Field(
        default=None,
        description=(
            "Date the card became tournament legal. Empty = no information, "
            "hence legal: the list appears after the commercial release."
        ),
    )
    types: list[CardTypeRead] = []
    discipline_links: list[CardDisciplineRead] = []


class CardTranslatedName(ReadModel):
    """Name of a card in a translation language (Chercher lot, A7)."""

    language_code: str = Field(description="Language code, upper case.")
    name: str


class CardSearchItem(CardListItem):
    """A card in the results of `GET /cartes` (Chercher lot, A7).

    Adds the translated names, which local search compares to the typed text.
    Specific to the list: the sheet (`CardRead`) already carries the whole
    translations and does not inherit them.
    """

    translated_names: list[CardTranslatedName] = Field(
        default=[],
        description=(
            "Known translated names (FR and ES today), sorted by language "
            "code. Without the text or the image, which stay on the sheet."
        ),
    )


class CatalogVersionRead(ReadModel):
    """`GET /cartes/version` (Lot 22): compared, never interpreted."""

    version: str | None = Field(
        description="Opaque; null as long as no import has written it."
    )


class CardRead(CardListItem):
    """Full sheet of a catalogue card."""

    burn_option: bool = False
    trifle: bool = False
    flavor_text: str | None = None
    artist: str | None = None
    printings: list[CardPrintingRead] = []
    translations: list[CardTranslationRead] = []


class BundleCardRead(ReadModel):
    """One line of a product's content: a card, in n copies."""

    card: CardSummary
    copies: int = Field(ge=1)


class BundleContentRead(BundleRead):
    """Full content of a product.

    Response of a future `GET /bundles/{id}` (Lot 2). Two uses motivate it: knowing
    which product to buy to complete a deck, and adding this content to the
    collection; `cards` has exactly the shape expected by the creation of stock
    entries (card + quantity), which only lacks the language of the copy bought.

    The service assembles these lines from the product's occurrences of type
    "precon"; it is not a direct ORM relationship, the card being one notch further,
    behind the printing.
    """

    cards: list[BundleCardRead] = []
