"""Business enumerations that are really closed.

Rule: a value belongs here only if the list is **closed and known**. Everything still
open (languages, see `docs/lots/00-02-socle/decisions.md` (decision 2); venues; the
clans of the VEKN catalogue) stays a reference table in `app.models.reference`, not
an enumeration frozen in the code.
"""

from enum import StrEnum

from sqlalchemy import Enum as SAEnum


def enum_column(enum_cls: type[StrEnum], name: str) -> SAEnum:
    """Column type for a `StrEnum`.

    `native_enum=False` + `create_constraint=True` produces a `VARCHAR` with a named
    `CHECK ... IN (...)` constraint (portable SQLite/Postgres): the closed list is
    then guaranteed by the database, not only by the code. `values_callable` stores
    the *value* of the members and not their name, so that the database content stays
    readable and identical to what the front end sees through OpenAPI.
    """
    return SAEnum(
        enum_cls,
        name=name,
        native_enum=False,
        create_constraint=True,
        validate_strings=True,
        values_callable=lambda members: [member.value for member in members],
    )


class CardCategory(StrEnum):
    """The two halves of a VtES deck (CLAUDE.md §5)."""

    CRYPT = "crypt"
    LIBRARY = "library"


class CostType(StrEnum):
    """Nature of the cost of a library card.

    krcg exposes only one cost per card (`{"type": ..., "value": ...}`): a card never
    costs both blood and pool.
    """

    POOL = "pool"
    BLOOD = "blood"
    CONVICTION = "conviction"


class DisciplineRequirement(StrEnum):
    """How a library card combines its required disciplines.

    `MONO`: a single discipline (or none). `CHOICE`: one among several. `COMBO`: all
    required together. Replaces the raw text field that the CSVs imposed, where "/"
    and "&" carried this nuance.
    """

    MONO = "mono"
    CHOICE = "choice"
    COMBO = "combo"


class PrintOccurrence(StrEnum):
    """How a card appears in a set.

    The three cases are disjoint in the krcg catalogue and do not use the same
    fields: `RARITY` carries a frequency and a multiplier (booster), `PRECON` a
    product and a number of copies, `SINGLE` a release date (promo, print on demand).
    """

    RARITY = "rarity"
    PRECON = "precon"
    SINGLE = "single"


class DeckStatus(StrEnum):
    """Status of a deck, computed by the server on each read (Lot 17, P11).

    `active` ("Complete"): the deck is legal on the UTC day and plays no proxy;
    `draft` ("In preparation"): any other deck. The status is not entered: it is
    derived from the list, and a ban or a card becoming legal changes it on the day,
    with no write. "Archived" and "deleted" are not statuses but dates
    (`deck.archived_at`, `deck.deleted_at`).
    """

    DRAFT = "draft"
    ACTIVE = "active"


class DeckArchetype(StrEnum):
    """Archetype of a deck, mine as well as an opponent's (Lot 8, P5).

    Closed list, chosen by the user for the whole application: an analysis axis that
    does not fragment ("Ministry", "ministry bleed" and "Ministère" no longer make
    three groups). A deck straddling two archetypes is filed under one; the free
    opponent deck name keeps the nuance. The displayed labels are those of players,
    in English (Bleed, Vote…), and live only on the client side.

    Replaces the free text of `deck.archetype` (Lot 1): revision R13 converts a value
    equal to a code once folded and refuses to upgrade on any other.
    """

    BLEED = "bleed"
    VOTE = "vote"
    WALL = "wall"
    TOOLBOX = "toolbox"
    RUSH = "rush"
    COMBO = "combo"


class DeckShareKind(StrEnum):
    """Kind of a public link to a decklist (Lot 13, P1).

    `LIVE` follows the deck: each view shows its composition of the moment. `FROZEN`
    shows the list copied when the link was created (`deck_share_card`), with the
    name, archetype and notes of that moment; a played version is always shared as
    frozen.
    """

    LIVE = "live"
    FROZEN = "frozen"


class InventoryKind(StrEnum):
    """Kind of a collection storage (Lot 14, P2 and A1).

    `UNSORTED` is the reserved storage "Non rangé", one per account, created with the
    account and by revision R20: it receives every card without a storage and is not
    chosen. The four other kinds are those the user gives their storages; the kind
    suggests the default icon (`app.models.inventory.DEFAULT_ICON_BY_KIND`) and the
    display order, in the order of this enumeration.
    """

    UNSORTED = "unsorted"
    BINDER = "binder"
    BOX = "box"
    DRAWER = "drawer"
    OTHER = "other"


class InventoryIcon(StrEnum):
    """Icon of a storage (Lot 14, P2, list settled at A1).

    Thirty-two icons of the client's icon library, `@phosphor-icons/react` (2.1.10):
    each value is the name of a Phosphor component in `snake_case` (`treasure_chest`
    for `TreasureChestIcon`), and the client does the mapping. A closed list rather
    than a free name: the rendering is the same on all devices, offline included,
    since the icons are in the application bundle.

    Two icons of the application are deliberately excluded: `Stack`, which designates
    the Collection in the tab bar, and `Cards`, which designates the decks and which
    the Collection shows for a deck seen as a computed zone (P4); a storage must not
    be confused with them. Adding a value requires a revision (named CHECK), the
    price of a closed list.

    Four groups, in the order of the picker grid: containers, places, exchanges,
    marks.
    """

    # Containers (sixteen).
    NOTEBOOK = "notebook"
    BOOKS = "books"
    BOOK_OPEN = "book_open"
    FOLDER = "folder"
    ARCHIVE = "archive"
    PACKAGE = "package"
    CUBE = "cube"
    TRAY = "tray"
    DRESSER = "dresser"
    LOCKERS = "lockers"
    TOOLBOX = "toolbox"
    TREASURE_CHEST = "treasure_chest"
    VAULT = "vault"
    BRIEFCASE = "briefcase"
    SUITCASE = "suitcase"
    BACKPACK = "backpack"
    # Venues (three).
    HOUSE = "house"
    DESK = "desk"
    STOREFRONT = "storefront"
    # Exchanges (three).
    HANDSHAKE = "handshake"
    TAG = "tag"
    GIFT = "gift"
    # Marks (ten).
    STAR = "star"
    HEART = "heart"
    CROWN = "crown"
    TROPHY = "trophy"
    SWORD = "sword"
    SHIELD = "shield"
    SKULL = "skull"
    DROP = "drop"
    MOON = "moon"
    FLAME = "flame"


class InventoryColor(StrEnum):
    """Colour of a storage icon (Lot 14, P2, list settled at A1).

    The Nocturne theme (`docs/design/nocturne/`) has only one accent and a neutral
    ramp: it offers no hues to choose from. The list therefore sets ten hue names,
    two of which reuse the theme (`neutral` for `color-neutral-300`, `violet` for the
    accent ramp); the eight others become design system tokens at step D1
    (`--color-inventory-<name>`), an icon stroke readable on `color-bg` and
    `color-surface` (at least 4.5:1), never a fill. The contract only carries the
    name; the value lives on the client side, so a storage looks the same everywhere.
    """

    NEUTRAL = "neutral"
    VIOLET = "violet"
    BLUE = "blue"
    CYAN = "cyan"
    GREEN = "green"
    YELLOW = "yellow"
    ORANGE = "orange"
    RED = "red"
    PINK = "pink"
    BROWN = "brown"


class LoanDirection(StrEnum):
    """Direction of a card loan (Lot 14b, v2.5, C1 of step A1).

    `OUT`: I lend cards of my collection, taken from a storage or from a deck (D4);
    they temporarily leave the collection and enter "My loans" until their return
    (D2). `IN`: cards are lent to me; they enter "My loans" without entering the
    collection (D5), and may take the place of a proxy in a deck until their return
    (D19). The direction of a loan never changes: it is copied onto each of its
    lines, whose source it decides (`loan_line`, CHECK `source_by_direction`).
    """

    OUT = "out"
    IN = "in"


class TutorialStatus(StrEnum):
    """Outcome of a tutorial for an account (Lot 19, D4).

    Two values, ordered: `DISMISSED` ("left": the user declined the offer or closed
    the tutorial before the end) then `COMPLETED` ("finished"). The state of a
    tutorial only goes up in this order (`rank`): a "left" received after a
    "finished" does not undo it, wherever it comes from and in whatever order the
    devices synchronise. A tutorial in progress has no row: its step-by-step progress
    stays on the device.
    """

    DISMISSED = "dismissed"
    COMPLETED = "completed"

    @property
    def rank(self) -> int:
        """Rank in the merge order: 1 for `dismissed`, 2 for `completed`."""
        return _TUTORIAL_STATUS_RANKS[self]


_TUTORIAL_STATUS_RANKS: dict[TutorialStatus, int] = {
    TutorialStatus.DISMISSED: 1,
    TutorialStatus.COMPLETED: 2,
}


class DeckPolicy(StrEnum):
    """Deck constraint of a tournament (CLAUDE.md §5, "single / multi-deck")."""

    MONO = "mono"
    MULTI = "multi"


class EventTier(StrEnum):
    """Level of a tournament, as the VEKN rules distinguish it (Lot 7, A11).

    The level serves only one rule: multi-deck is forbidden in a national
    championship, a Grand Prix and a continental championship (VEKN 3.1.5, CLAUDE.md
    §5). Any other tournament is `standard`, the default value.
    """

    STANDARD = "standard"
    NATIONAL_CHAMPIONSHIP = "national_championship"
    GRAND_PRIX = "grand_prix"
    CONTINENTAL_CHAMPIONSHIP = "continental_championship"


class FinalDeckRule(StrEnum):
    """Rule for the final deck of a multi-deck tournament (VEKN 3.1.5a, Lot 7, A11).

    Announced by the organiser before the first round. `BEST_PERFORMING`: the deck of
    the best preliminary round, compared by GW then VP (TP is not tracked, CLAUDE.md
    §5). `FREE_CHOICE`: any deck played in the preliminaries. Not applicable in
    single-deck; a null column says the rule is not (yet) known.
    """

    BEST_PERFORMING = "best_performing"
    FREE_CHOICE = "free_choice"


class TournamentFormat(StrEnum):
    """Tournament format.

    [to be confirmed] The list of VEKN sanctioned formats may go beyond
    constructed/draft; `OTHER` serves as a safety valve pending verification.
    """

    CONSTRUCTED = "constructed"
    DRAFT = "draft"
    OTHER = "other"


class RoundType(StrEnum):
    """Nature of a game in a tournament (or outside one)."""

    CASUAL = "casual"
    PRELIMINARY = "preliminary"
    FINAL = "final"


class UserRole(StrEnum):
    """Role of an account, by increasing access level (Lot 6, decision P4).

    Pattern taken from barrins-project (`apps/barrins_api/app/core/roles.py`): a
    `StrEnum` whose members each have a **level**, and every authorisation is decided
    by comparing levels (`role.level >= minimum.level`), never names. An
    intermediate role is inserted by renumbering `level`, without touching the
    dependencies that compare: that is how `tester` arrived (Lot 22, R25).

    `tester` opens the study set of the card scan (`/etude`, own photos only);
    `admin` sees all of it, and opens `POST /langues`. The role is never supplied by
    the client: the server sets `user` at sign-up, and only the script
    `manage_accounts.py set-role` changes it.
    """

    USER = "user"
    TESTER = "tester"
    ADMIN = "admin"

    @property
    def level(self) -> int:
        """Access level of the role: 1 `user`, 2 `tester`, 3 `admin`."""
        return _ROLE_LEVELS[self]


_ROLE_LEVELS: dict[UserRole, int] = {
    UserRole.USER: 1,
    UserRole.TESTER: 2,
    UserRole.ADMIN: 3,
}


class StudyPhotoSource(StrEnum):
    """Where a photo of the study set comes from (Lot 22).

    `study`: taken and labelled on purpose, by a tester or an administrator.
    `user-submitted`: a user's scan, labelled by their answer.
    """

    STUDY = "study"
    USER_SUBMITTED = "user-submitted"


class ScanOutcome(StrEnum):
    """What the user did with the reading the scan proposed (Lot 22)."""

    VALIDATED = "validated"
    CORRECTED = "corrected"


class ScanTargetKind(StrEnum):
    """What the cards of a scan are for (Lot 23, D1). No value: the Collection."""

    DECK = "deck"
    """Cards to put in a deck."""
    CHECKLIST = "checklist"
    """Cards checked against a deck: most of them are already in it (D29)."""
    LOAN = "loan"
    """Lent or borrowed cards, by the direction of the loan, running or prepared."""
    RETURN = "return"


class CaptureMode(StrEnum):
    """How a photo was taken (Lot 22, same codes as `card-scan`)."""

    AUTO = "auto"
    SHUTTER = "shutter"
    CAMERA = "camera"
    GALLERY = "gallery"


class Locale(StrEnum):
    """Language of the interface, chosen by an account (R24).

    Values are BCP 47 tags, those the client uses to pick its catalogue.
    Nothing to do with `language`, the printed language of a card. An account
    that never chose has NULL; the client then decides what to display.
    """

    EN = "en"
    FR = "fr"
    ES = "es"
    DE = "de"
    PT_BR = "pt-BR"


class SyncOperationType(StrEnum):
    """Writes that an offline queue can replay through `POST /sync` (Lot 3).

    One value per user intention: collection, decks, composition, adding a product,
    and since Lot 7 players, venues, tournaments and games. The catalogue stays
    read-only (it only moves through the import,
    `docs/lots/00-02-socle/decisions.md`). The twelve values of Lot 7 entered the
    database constraint with revision R10, before `/sync` could apply them: widening
    this CHECK forces recreating the journal, and that is done only once. A
    participation has no operation of its own: the table of a game is replaced as a
    block with the game (`game.create`, `game.update`).

    Languages are not in it either: `POST /langues` stays an online write. An offline
    entry in a language unknown to the server must fall back to "XX" (other), see the
    open point of the lot report.

    Two vocabulary nuances compared with the REST routes:

    * `stock.upsert` and `deck_card.upsert` create **or** replace the entry, where
      REST distinguishes `POST` and `PATCH`. A replayed queue has no guarantee about
      what the server already holds; the upsert makes the order of operations
      irrelevant and the payload carries the complete desired state.
    * there is no archive operation: archiving is `deck.update` with `archived`,
      exactly like `PATCH /decks/{id}`.
    """

    STOCK_UPSERT = "stock.upsert"
    STOCK_DELETE = "stock.delete"
    DECK_CREATE = "deck.create"
    DECK_UPDATE = "deck.update"
    DECK_DELETE = "deck.delete"
    DECK_CARD_UPSERT = "deck_card.upsert"
    DECK_CARD_DELETE = "deck_card.delete"
    BUNDLE_DEPOSIT = "bundle.deposit"
    PLAYER_CREATE = "player.create"
    PLAYER_UPDATE = "player.update"
    PLAYER_DELETE = "player.delete"
    VENUE_CREATE = "venue.create"
    VENUE_UPDATE = "venue.update"
    VENUE_DELETE = "venue.delete"
    TOURNAMENT_CREATE = "tournament.create"
    TOURNAMENT_UPDATE = "tournament.update"
    TOURNAMENT_DELETE = "tournament.delete"
    GAME_CREATE = "game.create"
    GAME_UPDATE = "game.update"
    GAME_DELETE = "game.delete"
    # Lot 14 (A7): entered the constraint through R20, before `/sync` could apply them
    # (step B2), following R10's precedent. Lot 15 adds none: changing the storage of a
    # deck goes through `deck.update`.
    INVENTORY_CREATE = "inventory.create"
    INVENTORY_UPDATE = "inventory.update"
    INVENTORY_DELETE = "inventory.delete"
    STOCK_TRANSFER = "stock.transfer"
    # Lot 18 (v2.4, A1): change the printing of a deck line, as a block. Entered the
    # constraint through R21 (`c18e5a7d3f20`); no new kind, the operation touches a deck
    # line (`deck_card`).
    DECK_CARD_REPRINT = "deck_card.reprint"
    # Lot 14b (v2.5, A1): card loans (D7). Entered the constraint through R22
    # (`d4b7e2a9c615`), with the kind `loan` and the column `loan_id` of the journal.
    # Applied by `/sync` since step B1 (`app.services.loans`).
    LOAN_CREATE = "loan.create"
    LOAN_UPDATE = "loan.update"
    LOAN_RETURN = "loan.return"
    LOAN_DELETE = "loan.delete"
    # Lot 19 (D4): the progress of a tutorial, per account. Entered the constraint
    # through R23 (`e5c9a1f37b24`), with the kind `tutorial`.
    TUTORIAL_RECORD = "tutorial.record"
    # R24 (`a7d3c1e94b60`): the interface language and the default card language
    # of the account, with the `account` kind.
    ACCOUNT_SET_LOCALE = "account.set_locale"
    ACCOUNT_SET_CARD_LANGUAGE = "account.set_card_language"
    # Lot 22 (R25, `c4e8b2f71a35`): scans waiting for validation, and whether the
    # account shares its photos with the study.
    SCAN_CONFIRM = "scan.confirm"
    SCAN_DELETE = "scan.delete"
    ACCOUNT_SET_SCAN_SHARING = "account.set_scan_sharing"
    # Lot 23 (R27, `b6e2d84f0c19`): a scan answered from a deck or a loan, and the loan
    # prepared before its first card. `scan.confirm` keeps its meaning and its shape.
    SCAN_CONFIRM_DECK = "scan.confirm_deck"
    SCAN_CONFIRM_LOAN = "scan.confirm_loan"
    SCAN_CONFIRM_RETURN = "scan.confirm_return"
    LOAN_DRAFT_SAVE = "loan_draft.save"
    LOAN_DRAFT_DELETE = "loan_draft.delete"


class SyncOperationStatus(StrEnum):
    """Verdict given by the server on an operation, as journalled.

    Only two values: an operation was applied, or refused. The "replayed" that the
    client sees (`SyncOutcome`) is not a stored state but the way the journal
    answered; the memorised verdict stays one of these two.
    """

    APPLIED = "applied"
    REJECTED = "rejected"


class SyncErrorCode(StrEnum):
    """Reason an operation was refused, machine-readable.

    The first three reuse the business errors of the services
    (`app.services.errors`), which stay the only authority on the rules: `not_found`
    ← `NotFoundError`, `conflict` ← `ConflictError`, `invalid` ←
    `InvalidRequestError`. The last two are specific to synchronisation.
    """

    NOT_FOUND = "not_found"
    CONFLICT = "conflict"
    INVALID = "invalid"
    UNRESOLVED_CLIENT_REF = "unresolved_client_ref"
    MISMATCHED_REPLAY = "mismatched_replay"


class SyncResourceKind(StrEnum):
    """Nature of the resource touched by a sync operation."""

    CARD_COPY = "card_copy"
    DECK = "deck"
    DECK_CARD = "deck_card"
    BUNDLE = "bundle"
    PLAYER = "player"
    VENUE = "venue"
    TOURNAMENT = "tournament"
    GAME = "game"
    # Lot 14 (A7): `inventory.*`; a transfer touches one entry, `card_copy`.
    INVENTORY = "inventory"
    # Lot 14b (A1): `loan.*` touch a loan, lines and returns included.
    LOAN = "loan"
    # Lot 19 (D4, R23): `tutorial.record`. No identifier column in the journal: the
    # tutorial is designated by the key the client sent.
    TUTORIAL = "tutorial"
    # R24: `account.*`. No identifier column either: the account is `user_id`.
    ACCOUNT = "account"
    # Lot 22 (R25): `scan.*`. No identifier column: the client sent it, and the
    # journal does not say which card the scan became.
    SCAN = "scan"
    # Lot 23 (R27): `loan_draft.*`. No identifier column either: the client chose it.
    LOAN_DRAFT = "loan_draft"
