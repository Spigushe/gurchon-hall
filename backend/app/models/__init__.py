"""SQLAlchemy 2.0 models of the VtES tracker.

Importing this package is enough to fill `Base.metadata` with every table: Alembic
autogenerate (`migrations/env.py`) and the tests that create an in-memory schema
depend on it.

Layout:

* `reference` — reference lists (languages, clans, disciplines, sets…);
* `catalog`   — the VEKN catalogue, card identity without language;
* `collection`— the owned collection (language, proxy) and the decks;
* `inventory` — the collection's storages (Lot 14);
* `loan`      — card loans, their lines and their returns (Lot 14b);
* `play`      — players, games, tournaments, participations;
* `sync`      — idempotency journal of the offline queue (`POST /sync`);
* `share`     — public links to a decklist (Lot 13);
* `report`    — tournament reports and their versions (tournament report lot);
* `tutorial`  — tutorial progress, per account (Lot 19);
* `scan`      — scans waiting for validation and study set (Lot 22);
* `account`   — accounts and sessions (Lot 6), owners of everything else.
"""

from app.models.account import AuthSession, UserAccount
from app.models.base import Base, TimestampMixin
from app.models.catalog import (
    Card,
    CardDisciplineLink,
    CardPrinting,
    CardPrintingOccurrence,
    CardTranslation,
    CardTypeLink,
    CatalogVersion,
)
from app.models.collection import (
    CardCopy,
    Deck,
    DeckCard,
    DeckVersion,
    DeckVersionCard,
    DeletedDeckCard,
)
from app.models.enums import (
    CaptureMode,
    CardCategory,
    CostType,
    DeckArchetype,
    DeckPolicy,
    DeckShareKind,
    DeckStatus,
    DisciplineRequirement,
    EventTier,
    FinalDeckRule,
    InventoryColor,
    InventoryIcon,
    InventoryKind,
    LoanDirection,
    Locale,
    PrintOccurrence,
    RoundType,
    ScanOutcome,
    ScanTargetKind,
    StudyPhotoSource,
    SyncErrorCode,
    SyncOperationStatus,
    SyncOperationType,
    SyncResourceKind,
    TournamentFormat,
    TutorialStatus,
    UserRole,
)
from app.models.inventory import Inventory
from app.models.loan import Loan, LoanDraft, LoanLine, LoanReturn
from app.models.play import (
    Game,
    Participation,
    Player,
    Tournament,
    TournamentDeckVersion,
)
from app.models.reference import (
    Bundle,
    CardSet,
    CardType,
    Clan,
    Discipline,
    Language,
    Sect,
    Venue,
)
from app.models.report import TournamentReport, TournamentReportVersion
from app.models.scan import Scan, StudyPhoto
from app.models.share import DeckShare, DeckShareCard
from app.models.sync import SyncOperation
from app.models.tutorial import TutorialProgress

__all__ = [
    "AuthSession",
    "Base",
    "Bundle",
    "CaptureMode",
    "Card",
    "CardCategory",
    "CardCopy",
    "CardDisciplineLink",
    "CardPrinting",
    "CardPrintingOccurrence",
    "CardSet",
    "CardTranslation",
    "CardType",
    "CardTypeLink",
    "CatalogVersion",
    "Clan",
    "CostType",
    "Deck",
    "DeckArchetype",
    "DeckCard",
    "DeckPolicy",
    "DeckShare",
    "DeckShareCard",
    "DeckShareKind",
    "DeckStatus",
    "DeckVersion",
    "DeckVersionCard",
    "DeletedDeckCard",
    "Discipline",
    "DisciplineRequirement",
    "EventTier",
    "FinalDeckRule",
    "Game",
    "Inventory",
    "InventoryColor",
    "InventoryIcon",
    "InventoryKind",
    "Language",
    "Loan",
    "LoanDirection",
    "LoanDraft",
    "LoanLine",
    "LoanReturn",
    "Locale",
    "Participation",
    "Player",
    "PrintOccurrence",
    "RoundType",
    "Scan",
    "ScanOutcome",
    "ScanTargetKind",
    "Sect",
    "StudyPhoto",
    "StudyPhotoSource",
    "SyncErrorCode",
    "SyncOperation",
    "SyncOperationStatus",
    "SyncOperationType",
    "SyncResourceKind",
    "TimestampMixin",
    "Tournament",
    "TournamentDeckVersion",
    "TournamentFormat",
    "TournamentReport",
    "TournamentReportVersion",
    "TutorialProgress",
    "TutorialStatus",
    "UserAccount",
    "UserRole",
    "Venue",
]
