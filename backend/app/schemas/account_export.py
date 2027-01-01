"""Full export of an account: `GET /moi/export` (Lot 12, P3, A4).

The file serves as a **readable backup**, not as an exchange format: nothing
reimports it. It reads without the database, hence three choices:

* a card is designated by its VEKN identifier and English name (`vekn_id`,
  `card_name`), a set by its abbreviation (`card_set_abbrev`), a clan by its name;
  never by an internal identifier of the catalogue, which means nothing outside the
  database;
* private resources keep their identifier (`id`), because the file refers to it from
  one section to another: a game names its tournament and venue, a table line its
  player and deck. These identifiers are only valid within the file;
* played versions are filed under their deck, and the version of a table line is
  given by its number (`deck_version_number`), the one the screen displays ("v2").

Content (P3): the account without hash or session, the collection, the decks
(archived and deleted included, a deleted deck with its frozen list), their versions,
the players, the venues, the tournaments (with the version of each deck played) and
the games with their tables. The `sync_operation` journal and the sessions are not
included.

`format_version` changes if the shape of the file changes in a way a reader must know
about (field removed or renamed); an added field does not change it. It went to 2 in
Lot 13 (A5), when the public links (`shares`) were added, by the user's decision
rather than by necessity: form 1, without that field, stays readable as is. The links
there **never carry their token**: the file may lie around, and a token is enough to
read the list. `schema_revision` says which Alembic revision the database was at.

Went to 4 in Lot 14 (A9): the collection has one entry **per storage**
(`collection[].inventory`, the storage name), so the same card × language × set may
appear several times, which a form 3 reader does not expect. The storages themselves
are in `inventories`, "Non rangé" included, designated by their name, unique per
account.

Went to 5 in Lot 14b (D10, C14 of the lot plan): loans enter the file (`loans`),
ongoing and returned, with their lines and returns. A line names its source like the
rest of the file: a storage by its name, a deck by its identifier in the file
(`decks[].id`), the person by `players[].id`. Since step A2 of the lot (D19), a
borrowing line may also name, by `deck_id`, the deck it serves; the form does not
change. A form 4 reader would ignore lent cards, out of the collection, hence the
change of form rather than a quietly added field. The service fills `loans` since
step B1; at A1, no loan could exist.
"""

from datetime import date, datetime
from typing import Literal

from pydantic import Field

from app.models.enums import (
    DeckArchetype,
    DeckPolicy,
    DeckShareKind,
    DeckStatus,
    EventTier,
    FinalDeckRule,
    InventoryColor,
    InventoryIcon,
    InventoryKind,
    LoanDirection,
    Locale,
    RoundType,
    TournamentFormat,
    UserRole,
)
from app.schemas.base import ReadModel
from app.schemas.report import ReportSnapshot

ACCOUNT_EXPORT_FORMAT_VERSION = 5

_VEKN_ID = "VEKN identifier of the card, stable from one database to another."
_CARD_NAME = "English name of the card, as the catalogue carries it."
_CARD_SET_ABBREV = "Abbreviation of the printing's set (\"KoT\")."


class ExportedAccount(ReadModel):
    """The account, without identifier, hash or session."""

    email: str
    username: str
    role: UserRole
    created_at: datetime
    display_name: str | None = Field(
        default=None,
        description=(
            "Display name in reports (v1.2.2, A10), null if it "
            "has not been chosen; field added without changing `format_version`."
        ),
    )
    locale: Locale | None = Field(
        default=None,
        description=(
            "Interface language, null if never chosen; added without changing "
            "`format_version`."
        ),
    )
    card_language: str | None = Field(
        default=None,
        description=(
            "Default card language, null if never chosen; added without changing "
            "`format_version`."
        ),
    )
    scan_sharing: bool | None = Field(
        default=None,
        description=(
            "Whether scanned photos may join the study set, null if never answered; "
            "added without changing `format_version`."
        ),
    )


class ExportedInventory(ReadModel):
    """A collection storage (Lot 14), "Non rangé" included."""

    name: str
    kind: InventoryKind
    icon: InventoryIcon | None = None
    color: InventoryColor | None = None
    notes: str | None = None
    created_at: datetime


class ExportedCollectionEntry(ReadModel):
    """A collection entry: storage × card × language × set."""

    inventory: str = Field(
        description=(
            "Name of the entry's storage (Lot 14, form 4), unique per account: "
            "it designates an element of `inventories`."
        )
    )
    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    language_code: str
    card_set_abbrev: str = Field(description=_CARD_SET_ABBREV)
    quantity_owned: int
    notes: str | None = None


class ExportedDeckLine(ReadModel):
    """A deck line. For a deleted deck, a line of its frozen list."""

    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    language_code: str
    card_set_abbrev: str = Field(description=_CARD_SET_ABBREV)
    quantity: int
    proxy_quantity: int


class ExportedDeckVersionCard(ReadModel):
    """A card of a played version: card × quantity, without language or set (Lot 8,
    P1).
    """

    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    quantity: int


class ExportedDeckVersion(ReadModel):
    """A played version of a deck, frozen at play."""

    number: int
    created_at: datetime
    cards: list[ExportedDeckVersionCard] = []


class ExportedDeck(ReadModel):
    """A deck, archived and deleted included, with its lines and versions."""

    id: int = Field(description="Deck identifier, valid within this file.")
    name: str
    discriminator: str
    status: DeckStatus = Field(
        description=(
            "Computed at export as on any read (Lot 17, P11): `active` "
            "(complete) if the deck is legal that day and plays no proxy, "
            "`draft` (in preparation) otherwise; for a deleted deck, on its "
            "frozen list."
        )
    )
    archetype: DeckArchetype | None = None
    notes: str | None = None
    proxy_allowed: bool
    created_on: date | None = None
    vdb_deck_id: str | None = None
    archived_at: datetime | None = None
    deleted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    cards: list[ExportedDeckLine] = Field(
        default=[],
        description=(
            "Composition of the deck; for a deleted deck, its list frozen at "
            "deletion."
        ),
    )
    versions: list[ExportedDeckVersion] = Field(
        default=[], description="Played versions, by increasing number."
    )


class ExportedDeckShareCard(ReadModel):
    """A card of the copied list of a frozen link."""

    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    quantity: int


class ExportedDeckShare(ReadModel):
    """A public link of the account (Lot 13), without its token."""

    id: int = Field(description="Link identifier, valid within this file.")
    deck_id: int = Field(description="Deck of the link (`decks[].id` of this file).")
    kind: DeckShareKind
    show_notes: bool
    created_at: datetime
    frozen_name: str | None = None
    frozen_archetype: DeckArchetype | None = None
    frozen_notes: str | None = None
    deck_version_number: int | None = Field(
        default=None,
        description=(
            "Number of the played version copied by a frozen link, null "
            "otherwise."
        ),
    )
    cards: list[ExportedDeckShareCard] = Field(
        default=[], description="Copied list of a frozen link; empty for a live one."
    )


class ExportedPlayer(ReadModel):
    """A player of the address book, "Moi" included."""

    id: int = Field(description="Player identifier, valid within this file.")
    name: str
    is_me: bool


class ExportedVenue(ReadModel):
    """A venue."""

    id: int = Field(description="Venue identifier, valid within this file.")
    name: str
    city: str | None = None
    notes: str | None = None


class ExportedTournamentDeckVersion(ReadModel):
    """The version of a deck in a tournament (Lot 8, A9)."""

    deck_id: int
    deck_version_number: int
    frozen_by_game_id: int


class ExportedTournament(ReadModel):
    """A tournament, without a record: the record is recomputed from the games."""

    id: int = Field(description="Tournament identifier, valid within this file.")
    name: str
    start_date: date
    end_date: date | None = None
    venue_id: int | None = None
    deck_policy: DeckPolicy
    format: TournamentFormat
    event_tier: EventTier
    final_deck_rule: FinalDeckRule | None = None
    round_count: int | None = None
    player_count: int | None = None
    my_ranking: int | None = None
    notes: str | None = None
    created_at: datetime
    updated_at: datetime
    deck_versions: list[ExportedTournamentDeckVersion] = []


class ExportedParticipation(ReadModel):
    """A line of the table of a game."""

    player_id: int | None = Field(
        default=None,
        description="Player of the line; null for an unnamed opponent.",
    )
    is_me: bool
    seat: int | None = None
    deck_id: int | None = None
    deck_version_number: int | None = None
    victory_points: float | None = None
    game_win: bool | None = None
    opponent_deck_name: str | None = None
    opponent_deck_archetype: DeckArchetype | None = None
    opponent_clan: str | None = Field(
        default=None, description="Name of the main clan of the opponent's deck."
    )
    notes: str | None = None


class ExportedGame(ReadModel):
    """A game and its table."""

    id: int = Field(description="Game identifier, valid within this file.")
    played_at: datetime
    venue_id: int | None = None
    tournament_id: int | None = None
    round_type: RoundType
    round_number: int | None = None
    player_count: int
    notes: str | None = None
    created_at: datetime
    updated_at: datetime
    participations: list[ExportedParticipation] = []


class ExportedTournamentReportVersion(ReadModel):
    """A version of a report and its snapshot (tournament report lot)."""

    number: int
    created_at: datetime
    snapshot: ReportSnapshot


class ExportedTournamentReport(ReadModel):
    """The report of a tournament, **without the token** of its link: a token is enough
    to read it, and the file may lie around (like the Lot 13 links).
    """

    tournament_id: int
    include_opponent_notes: bool
    include_my_notes: bool = Field(
        description=(
            "My table notes enter the report (v1.2.2, A8); field "
            "added without changing `format_version`."
        )
    )
    show_previous_versions: bool
    shared: bool = Field(description="The report has a public link.")
    created_at: datetime
    versions: list[ExportedTournamentReportVersion] = []


class ExportedLoanReturn(ReadModel):
    """A return of a loan line (Lot 14b, D6)."""

    returned_on: date
    quantity: int


class ExportedLoanLine(ReadModel):
    """A loan line: printing, quantity, source and returns."""

    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    language_code: str
    card_set_abbrev: str = Field(description=_CARD_SET_ABBREV)
    quantity: int
    inventory: str | None = Field(
        default=None,
        description=(
            "Source storage of a line lent from a storage, by its name "
            "(`inventories[].name`); null otherwise."
        ),
    )
    deck_id: int | None = Field(
        default=None,
        description=(
            "Source deck of a line lent from a deck, or deck that the "
            "line of a borrowing serves in place of a proxy (D19), by `decks[].id`. "
            "That deck's line then counts among its real copies those of "
            "the borrowing that are not returned, without taking them from the "
            "collection."
        ),
    )
    returns: list[ExportedLoanReturn] = []


class ExportedLoan(ReadModel):
    """A loan (Lot 14b, form 5), ongoing or returned."""

    id: int = Field(description="Loan identifier, valid within this file.")
    direction: LoanDirection
    player_id: int = Field(description="The person (`players[].id`).")
    lent_on: date
    due_on: date | None = None
    notes: str | None = None
    created_at: datetime
    updated_at: datetime
    lines: list[ExportedLoanLine] = []


class AccountExport(ReadModel):
    """All the data of an account, readable without the database (P3, A4)."""

    format_version: Literal[1, 2, 3, 4, 5] = Field(
        description=(
            "Version of the file form; changes if a field is removed or "
            "renamed, not when a field is added. 2 since the addition of public "
            "links (`shares`), 3 since that of reports "
            "(`tournament_reports`), 4 since storages (`inventories`, "
            "`collection[].inventory`), 5 since loans (`loans`); the "
            "earlier forms remain described, without these fields."
        )
    )
    exported_at: datetime = Field(description="Instant of the export, in UTC.")
    schema_revision: str = Field(
        description="Alembic revision of the database at the time of the export."
    )
    account: ExportedAccount
    inventories: list[ExportedInventory] = []
    collection: list[ExportedCollectionEntry] = []
    decks: list[ExportedDeck] = []
    players: list[ExportedPlayer] = []
    venues: list[ExportedVenue] = []
    tournaments: list[ExportedTournament] = []
    games: list[ExportedGame] = []
    shares: list[ExportedDeckShare] = []
    tournament_reports: list[ExportedTournamentReport] = []
    loans: list[ExportedLoan] = Field(
        default=[],
        description="Loans and borrowings, ongoing and returned (Lot 14b, form 5).",
    )
