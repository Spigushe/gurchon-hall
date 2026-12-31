"""Export complet d'un compte : `GET /moi/export` (Lot 12, P3, A4).

Le fichier sert de **sauvegarde lisible**, pas de format d'échange : rien ne
le réimporte. Il se lit sans la base, d'où trois choix :

* une carte est désignée par son identifiant VEKN et son nom anglais
  (`vekn_id`, `card_name`), une extension par son abréviation
  (`card_set_abbrev`), un clan par son nom ; jamais par un identifiant interne
  du catalogue, qui ne veut rien dire hors de la base ;
* les ressources privées gardent leur identifiant (`id`), parce que le
  fichier s'y réfère d'une section à l'autre : une partie nomme son tournoi
  et son lieu, une ligne de table son joueur et son deck. Ces identifiants ne
  valent que dans le fichier ;
* les versions jouées sont rangées sous leur deck, et la version d'une ligne
  de table se donne par son numéro (`deck_version_number`), celui que l'écran
  affiche (« v2 »).

Contenu (P3) : le compte sans hachage ni session, la collection, les decks
(archivés et supprimés compris, un deck supprimé avec sa liste figée), leurs
versions, les joueurs, les lieux, les tournois (avec la version de chaque deck
joué) et les parties avec leurs tables. Le journal `sync_operation` et les
sessions n'y entrent pas.

`format_version` change si la forme du fichier change d'une façon qu'un
lecteur doit connaître (champ retiré ou renommé) ; un champ ajouté ne la
change pas. Elle est passée à 2 au Lot 13 (A5), à l'ajout des liens publics
(`shares`), par décision de l'utilisateur plutôt que par nécessité : la forme 1,
sans ce champ, reste lisible telle quelle. Les liens n'y portent **jamais leur
jeton** : le fichier peut traîner, et un jeton suffit à lire la liste.
`schema_revision` dit à quelle révision Alembic était la base.

Passée à 4 au Lot 14 (A9) : la collection compte une entrée **par rangement**
(`collection[].inventory`, le nom du rangement), si bien qu'une même carte ×
langue × extension peut y figurer plusieurs fois, ce qu'un lecteur de la forme 3
ne prévoit pas. Les rangements eux-mêmes sont dans `inventories`, « Non rangé »
compris, désignés par leur nom, unique par compte.

Passée à 5 au Lot 14b (D10, C14 du plan du lot) : les prêts entrent dans le
fichier (`loans`), en cours et rendus, avec leurs lignes et leurs retours. Une
ligne nomme sa source comme le reste du fichier : un rangement par son nom, un
deck par son identifiant dans le fichier (`decks[].id`), la personne par
`players[].id`. Depuis l'étape A2 du lot (D19), une ligne d'emprunt peut aussi
nommer, par `deck_id`, le deck qu'elle sert ; la forme ne change pas. Un
lecteur de la forme 4 ignorerait des cartes prêtées, sorties de la collection,
d'où le changement de forme plutôt qu'un champ ajouté sans bruit. Le service
remplit `loans` depuis l'étape B1 ; à A1, aucun prêt ne pouvait exister.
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

_VEKN_ID = "Identifiant VEKN de la carte, stable d'une base à l'autre."
_CARD_NAME = "Nom anglais de la carte, tel que le catalogue le porte."
_CARD_SET_ABBREV = "Abréviation de l'extension de l'impression (« KoT »)."


class ExportedAccount(ReadModel):
    """Le compte, sans identifiant, hachage ni session."""

    email: str
    username: str
    role: UserRole
    created_at: datetime
    display_name: str | None = Field(
        default=None,
        description=(
            "Nom à afficher dans les comptes-rendus (v1.2.2, A10), nul s'il "
            "n'a pas été choisi ; champ ajouté sans changer `format_version`."
        ),
    )
    locale: Locale | None = Field(
        default=None,
        description=(
            "Interface language, null if never chosen; added without changing "
            "`format_version`."
        ),
    )


class ExportedInventory(ReadModel):
    """Un rangement de la collection (Lot 14), « Non rangé » compris."""

    name: str
    kind: InventoryKind
    icon: InventoryIcon | None = None
    color: InventoryColor | None = None
    notes: str | None = None
    created_at: datetime


class ExportedCollectionEntry(ReadModel):
    """Une entrée de collection : rangement × carte × langue × extension."""

    inventory: str = Field(
        description=(
            "Nom du rangement de l'entrée (Lot 14, forme 4), unique par compte : "
            "il désigne un élément d'`inventories`."
        )
    )
    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    language_code: str
    card_set_abbrev: str = Field(description=_CARD_SET_ABBREV)
    quantity_owned: int
    notes: str | None = None


class ExportedDeckLine(ReadModel):
    """Une ligne de deck. Pour un deck supprimé, une ligne de sa liste figée."""

    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    language_code: str
    card_set_abbrev: str = Field(description=_CARD_SET_ABBREV)
    quantity: int
    proxy_quantity: int


class ExportedDeckVersionCard(ReadModel):
    """Une carte d'une version jouée : carte × quantité, sans langue ni
    extension (Lot 8, P1)."""

    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    quantity: int


class ExportedDeckVersion(ReadModel):
    """Une version jouée d'un deck, figée au jeu."""

    number: int
    created_at: datetime
    cards: list[ExportedDeckVersionCard] = []


class ExportedDeck(ReadModel):
    """Un deck, archivé et supprimé compris, avec ses lignes et ses versions."""

    id: int = Field(description="Identifiant du deck, valable dans ce fichier.")
    name: str
    discriminator: str
    status: DeckStatus = Field(
        description=(
            "Calculé à l'export comme à toute lecture (Lot 17, P11) : `active` "
            "(complet) si le deck est légal ce jour et ne joue aucun proxy, "
            "`draft` (en préparation) sinon ; pour un deck supprimé, sur sa "
            "liste figée."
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
            "Composition du deck ; pour un deck supprimé, sa liste figée à la "
            "suppression."
        ),
    )
    versions: list[ExportedDeckVersion] = Field(
        default=[], description="Versions jouées, par numéro croissant."
    )


class ExportedDeckShareCard(ReadModel):
    """Une carte de la liste copiée d'un lien figé."""

    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    quantity: int


class ExportedDeckShare(ReadModel):
    """Un lien public du compte (Lot 13), sans son jeton."""

    id: int = Field(description="Identifiant du lien, valable dans ce fichier.")
    deck_id: int = Field(description="Deck du lien (`decks[].id` de ce fichier).")
    kind: DeckShareKind
    show_notes: bool
    created_at: datetime
    frozen_name: str | None = None
    frozen_archetype: DeckArchetype | None = None
    frozen_notes: str | None = None
    deck_version_number: int | None = Field(
        default=None,
        description="Numéro de la version jouée copiée par un figé, nul sinon.",
    )
    cards: list[ExportedDeckShareCard] = Field(
        default=[], description="Liste copiée d'un lien figé ; vide pour un vivant."
    )


class ExportedPlayer(ReadModel):
    """Un joueur du carnet, « Moi » compris."""

    id: int = Field(description="Identifiant du joueur, valable dans ce fichier.")
    name: str
    is_me: bool


class ExportedVenue(ReadModel):
    """Un lieu."""

    id: int = Field(description="Identifiant du lieu, valable dans ce fichier.")
    name: str
    city: str | None = None
    notes: str | None = None


class ExportedTournamentDeckVersion(ReadModel):
    """La version d'un deck dans un tournoi (Lot 8, A9)."""

    deck_id: int
    deck_version_number: int
    frozen_by_game_id: int


class ExportedTournament(ReadModel):
    """Un tournoi, sans bilan : le bilan se recalcule depuis les parties."""

    id: int = Field(description="Identifiant du tournoi, valable dans ce fichier.")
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
    """Une ligne de la table d'une partie."""

    player_id: int | None = Field(
        default=None,
        description="Joueur de la ligne ; nul pour un adversaire non nommé.",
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
        default=None, description="Nom du clan principal du deck adverse."
    )
    notes: str | None = None


class ExportedGame(ReadModel):
    """Une partie et sa table."""

    id: int = Field(description="Identifiant de la partie, valable dans ce fichier.")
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
    """Une version d'un compte-rendu et son instantané (lot Compte-rendu)."""

    number: int
    created_at: datetime
    snapshot: ReportSnapshot


class ExportedTournamentReport(ReadModel):
    """Le compte-rendu d'un tournoi, **sans le jeton** de son lien : un jeton
    suffit à le lire, et le fichier peut traîner (comme les liens du Lot 13)."""

    tournament_id: int
    include_opponent_notes: bool
    include_my_notes: bool = Field(
        description=(
            "Mes notes de table entrent au compte-rendu (v1.2.2, A8) ; champ "
            "ajouté sans changer `format_version`."
        )
    )
    show_previous_versions: bool
    shared: bool = Field(description="Le compte-rendu a un lien public.")
    created_at: datetime
    versions: list[ExportedTournamentReportVersion] = []


class ExportedLoanReturn(ReadModel):
    """Un retour d'une ligne de prêt (Lot 14b, D6)."""

    returned_on: date
    quantity: int


class ExportedLoanLine(ReadModel):
    """Une ligne de prêt : impression, quantité, source et retours."""

    vekn_id: int = Field(description=_VEKN_ID)
    card_name: str = Field(description=_CARD_NAME)
    language_code: str
    card_set_abbrev: str = Field(description=_CARD_SET_ABBREV)
    quantity: int
    inventory: str | None = Field(
        default=None,
        description=(
            "Rangement source d'une ligne prêtée depuis un rangement, par son nom "
            "(`inventories[].name`) ; nul sinon."
        ),
    )
    deck_id: int | None = Field(
        default=None,
        description=(
            "Deck source d'une ligne prêtée depuis un deck, ou deck que sert la "
            "ligne d'un emprunt à la place d'un proxy (D19), par `decks[].id`. "
            "La ligne de ce deck compte alors parmi ses exemplaires réels ceux de "
            "l'emprunt qui ne sont pas rendus, sans les prendre à la collection."
        ),
    )
    returns: list[ExportedLoanReturn] = []


class ExportedLoan(ReadModel):
    """Un prêt (Lot 14b, forme 5), en cours ou rendu."""

    id: int = Field(description="Identifiant du prêt, valable dans ce fichier.")
    direction: LoanDirection
    player_id: int = Field(description="La personne (`players[].id`).")
    lent_on: date
    due_on: date | None = None
    notes: str | None = None
    created_at: datetime
    updated_at: datetime
    lines: list[ExportedLoanLine] = []


class AccountExport(ReadModel):
    """Toutes les données d'un compte, lisibles sans la base (P3, A4)."""

    format_version: Literal[1, 2, 3, 4, 5] = Field(
        description=(
            "Version de la forme du fichier ; change si un champ est retiré ou "
            "renommé, pas quand un champ s'ajoute. 2 depuis l'ajout des liens "
            "publics (`shares`), 3 depuis celui des comptes-rendus "
            "(`tournament_reports`), 4 depuis les rangements (`inventories`, "
            "`collection[].inventory`), 5 depuis les prêts (`loans`) ; les "
            "formes antérieures restent décrites, sans ces champs."
        )
    )
    exported_at: datetime = Field(description="Instant de l'export, en UTC.")
    schema_revision: str = Field(
        description="Révision Alembic de la base au moment de l'export."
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
        description="Prêts et emprunts, en cours et rendus (Lot 14b, forme 5).",
    )
