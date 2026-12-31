"""Modèles SQLAlchemy 2.0 du suivi VtES.

Importer ce package suffit à peupler `Base.metadata` avec toutes les tables :
c'est ce dont dépendent l'autogenerate d'Alembic (`migrations/env.py`) et les
tests qui créent un schéma en mémoire.

Découpage :

* `reference` — listes de référence (langues, clans, disciplines, extensions…) ;
* `catalog`   — le catalogue VEKN, identité de carte sans langue ;
* `collection`— la collection possédée (langue, proxy) et les decks ;
* `inventory` — les rangements de la collection (Lot 14) ;
* `loan`      — les prêts de cartes, leurs lignes et leurs retours (Lot 14b) ;
* `play`      — joueurs, parties, tournois, participations ;
* `sync`      — journal d'idempotence de la file hors ligne (`POST /sync`) ;
* `share`     — liens publics vers une decklist (Lot 13) ;
* `report`    — comptes-rendus de tournoi et leurs versions (lot Compte-rendu) ;
* `tutorial`  — progression des tutoriels, par compte (Lot 19) ;
* `account`   — comptes et sessions (Lot 6), propriétaires de tout le reste.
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
    SyncErrorCode,
    SyncOperationStatus,
    SyncOperationType,
    SyncResourceKind,
    TournamentFormat,
    TutorialStatus,
    UserRole,
)
from app.models.inventory import Inventory
from app.models.loan import Loan, LoanLine, LoanReturn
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
from app.models.share import DeckShare, DeckShareCard
from app.models.sync import SyncOperation
from app.models.tutorial import TutorialProgress

__all__ = [
    "AuthSession",
    "Base",
    "Bundle",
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
    "Locale",
    "LoanLine",
    "LoanReturn",
    "Participation",
    "Player",
    "PrintOccurrence",
    "RoundType",
    "Sect",
    "SyncErrorCode",
    "SyncOperation",
    "SyncOperationStatus",
    "SyncOperationType",
    "SyncResourceKind",
    "TimestampMixin",
    "TournamentFormat",
    "Tournament",
    "TournamentDeckVersion",
    "TournamentReport",
    "TournamentReportVersion",
    "TutorialProgress",
    "TutorialStatus",
    "UserAccount",
    "UserRole",
    "Venue",
]
