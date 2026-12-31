"""Énumérations métier réellement fermées.

Règle : une valeur n'a sa place ici que si la liste est **close et connue**.
Tout ce qui est encore ouvert (les langues, cf. `docs/lots/00-02-socle/decisions.md`
(décision 2) ; les
lieux ; les clans du catalogue VEKN) reste une table de référence dans
`app.models.reference`, pas une énumération figée dans le code.
"""

from enum import StrEnum

from sqlalchemy import Enum as SAEnum


def enum_column(enum_cls: type[StrEnum], name: str) -> SAEnum:
    """Type colonne pour une `StrEnum`.

    `native_enum=False` + `create_constraint=True` produit un `VARCHAR` assorti
    d'une contrainte `CHECK ... IN (...)` nommée (portable SQLite/Postgres) :
    la liste fermée est alors garantie par la base, pas seulement par le code.
    `values_callable` stocke la *valeur* des membres et non leur nom, pour que
    le contenu de la base reste lisible et identique à ce que voit le front via
    l'OpenAPI.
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
    """Les deux moitiés d'un deck VtES (CLAUDE.md §5)."""

    CRYPT = "crypt"
    LIBRARY = "library"


class CostType(StrEnum):
    """Nature du coût d'une carte de library.

    krcg n'expose qu'un coût par carte (`{"type": ..., "value": ...}`) : une
    carte ne coûte jamais à la fois du sang et du pool.
    """

    POOL = "pool"
    BLOOD = "blood"
    CONVICTION = "conviction"


class DisciplineRequirement(StrEnum):
    """Manière dont une carte de library combine ses disciplines requises.

    `MONO` : une seule discipline (ou aucune). `CHOICE` : l'une au choix
    parmi plusieurs. `COMBO` : toutes exigées ensemble. Remplace le champ
    textuel brut qu'imposaient les CSV, où « / » et « & » portaient cette
    nuance.
    """

    MONO = "mono"
    CHOICE = "choice"
    COMBO = "combo"


class PrintOccurrence(StrEnum):
    """Manière dont une carte apparaît dans une extension.

    Les trois cas sont disjoints dans le catalogue krcg et n'utilisent pas les
    mêmes champs : `RARITY` porte une fréquence et un multiplicateur (booster),
    `PRECON` un produit et un nombre d'exemplaires, `SINGLE` une date de mise
    en vente (promo, impression à la demande).
    """

    RARITY = "rarity"
    PRECON = "precon"
    SINGLE = "single"


class DeckStatus(StrEnum):
    """Statut d'un deck, calculé par le serveur à chaque lecture (Lot 17, P11).

    `active` (« Complet ») : le deck est légal au jour UTC et ne joue aucun
    proxy ; `draft` (« En préparation ») : tout autre deck. Le statut ne se
    saisit pas : il se déduit de la liste, et un bannissement ou une entrée en
    légalité le change le jour dit, sans écriture. « Rangé » et « supprimé » ne
    sont pas des statuts mais des dates (`deck.archived_at`, `deck.deleted_at`).
    """

    DRAFT = "draft"
    ACTIVE = "active"


class DeckArchetype(StrEnum):
    """Archétype d'un deck, le mien comme celui d'un adversaire (Lot 8, P5).

    Liste fermée, choisie par l'utilisateur pour toute l'application : un axe
    d'analyse qui ne se fragmente pas (« Ministry », « ministry bleed » et
    « Ministère » ne font plus trois groupes). Un deck à cheval sur deux
    archétypes se range sous un seul ; le nom de deck adverse, libre, garde la
    nuance. Les libellés affichés sont ceux des joueurs, en anglais (Bleed,
    Vote…), et ne vivent que côté client.

    Remplace le texte libre de `deck.archetype` (Lot 1) : la révision R13
    convertit une valeur égale à un code une fois repliée et refuse de monter
    sur toute autre.
    """

    BLEED = "bleed"
    VOTE = "vote"
    WALL = "wall"
    TOOLBOX = "toolbox"
    RUSH = "rush"
    COMBO = "combo"


class DeckShareKind(StrEnum):
    """Genre d'un lien public vers une decklist (Lot 13, P1).

    `LIVE` suit le deck : chaque consultation montre sa composition du moment.
    `FROZEN` montre la liste copiée à la création du lien (`deck_share_card`),
    avec le nom, l'archétype et les notes de ce moment ; une version jouée se
    partage toujours en figé.
    """

    LIVE = "live"
    FROZEN = "frozen"


class InventoryKind(StrEnum):
    """Genre d'un rangement de la collection (Lot 14, P2 et A1).

    `UNSORTED` est le rangement réservé « Non rangé », un par compte, créé avec
    le compte et par la révision R20 : il reçoit toute carte sans rangement et
    ne se choisit pas. Les quatre autres genres sont ceux que l'utilisateur
    donne à ses rangements ; le genre propose le pictogramme par défaut
    (`app.models.inventory.DEFAULT_ICON_BY_KIND`) et l'ordre d'affichage, dans
    l'ordre de cette énumération.
    """

    UNSORTED = "unsorted"
    BINDER = "binder"
    BOX = "box"
    DRAWER = "drawer"
    OTHER = "other"


class InventoryIcon(StrEnum):
    """Pictogramme d'un rangement (Lot 14, P2, liste arrêtée à A1).

    Trente-deux pictogrammes de la bibliothèque d'icônes du client,
    `@phosphor-icons/react` (2.1.10) : chaque valeur est le nom d'un composant
    Phosphor en `snake_case` (`treasure_chest` pour `TreasureChestIcon`), et le
    client fait la correspondance. Une liste fermée plutôt qu'un nom libre : le
    rendu est le même sur tous les appareils, hors ligne compris, puisque les
    icônes sont dans le paquet de l'application.

    Deux pictogrammes de l'application en sont exclus exprès : `Stack`, qui
    désigne la Collection dans la barre d'onglets, et `Cards`, qui désigne les
    decks et que la Collection affiche pour un deck vu comme une zone calculée
    (P4) ; un rangement ne doit pas se confondre avec eux. Ajouter une valeur
    demande une révision (CHECK nommé), c'est le prix d'une liste fermée.

    Quatre groupes, dans l'ordre de la grille de choix : contenants, lieux,
    échanges, marques.
    """

    # Contenants (seize).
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
    # Lieux (trois).
    HOUSE = "house"
    DESK = "desk"
    STOREFRONT = "storefront"
    # Échanges (trois).
    HANDSHAKE = "handshake"
    TAG = "tag"
    GIFT = "gift"
    # Marques (dix).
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
    """Couleur du pictogramme d'un rangement (Lot 14, P2, liste arrêtée à A1).

    Le thème Nocturne (`docs/design/nocturne/`) n'a qu'un accent et une rampe
    neutre : il n'offre pas de teintes à choisir. La liste fixe donc dix noms de
    teinte, dont deux reprennent le thème (`neutral` pour `color-neutral-300`,
    `violet` pour la rampe de l'accent) ; les huit autres deviennent des tokens
    du design system à l'étape D1 (`--color-inventory-<nom>`), un trait de
    pictogramme lisible sur `color-bg` et `color-surface` (4,5:1 au moins),
    jamais un aplat. Le contrat ne porte que le nom ; la valeur vit côté
    client, si bien qu'un rangement s'affiche pareil partout.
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
    """Sens d'un prêt de cartes (Lot 14b, v2.5, C1 de l'étape A1).

    `OUT` : je prête des cartes de ma collection, prises dans un rangement ou
    dans un deck (D4) ; elles sortent temporairement de la collection et
    entrent dans « Mes prêts » jusqu'à leur retour (D2). `IN` : on me prête
    des cartes ; elles entrent dans « Mes prêts » sans entrer dans la
    collection (D5), et peuvent tenir dans un deck la place d'un proxy jusqu'à
    leur retour (D19). Le sens d'un prêt ne change jamais : il est recopié sur
    chacune de ses lignes, dont il décide la source (`loan_line`, CHECK
    `source_by_direction`).
    """

    OUT = "out"
    IN = "in"


class TutorialStatus(StrEnum):
    """Issue d'un tutoriel pour un compte (Lot 19, D4).

    Deux valeurs, ordonnées : `DISMISSED` (« quitté » : l'utilisateur a refusé
    la proposition ou fermé le tutoriel avant la fin) puis `COMPLETED`
    (« terminé »). L'état d'un tutoriel ne fait que monter dans cet ordre
    (`rank`) : un « quitté » reçu après un « terminé » ne le défait pas, d'où
    qu'il vienne et dans quelque ordre que les appareils synchronisent. Un
    tutoriel en cours n'a pas de ligne : sa progression étape par étape reste
    sur l'appareil.
    """

    DISMISSED = "dismissed"
    COMPLETED = "completed"

    @property
    def rank(self) -> int:
        """Rang dans l'ordre de fusion : 1 pour `dismissed`, 2 pour `completed`."""
        return _TUTORIAL_STATUS_RANKS[self]


_TUTORIAL_STATUS_RANKS: dict[TutorialStatus, int] = {
    TutorialStatus.DISMISSED: 1,
    TutorialStatus.COMPLETED: 2,
}


class DeckPolicy(StrEnum):
    """Contrainte de deck d'un tournoi (CLAUDE.md §5, « mono / multi-deck »)."""

    MONO = "mono"
    MULTI = "multi"


class EventTier(StrEnum):
    """Niveau d'un tournoi, au sens où le règlement VEKN le distingue (Lot 7, A11).

    Le niveau ne sert qu'à une règle : le multi-deck est interdit en championnat
    national, en Grand Prix et en championnat continental (VEKN 3.1.5, CLAUDE.md
    §5). Tout autre tournoi est `standard`, valeur par défaut.
    """

    STANDARD = "standard"
    NATIONAL_CHAMPIONSHIP = "national_championship"
    GRAND_PRIX = "grand_prix"
    CONTINENTAL_CHAMPIONSHIP = "continental_championship"


class FinalDeckRule(StrEnum):
    """Règle du deck de finale d'un tournoi multi-deck (VEKN 3.1.5a, Lot 7, A11).

    Annoncée par l'organisateur avant la première ronde. `BEST_PERFORMING` : le
    deck de la meilleure ronde préliminaire, comparée par GW puis VP (le TP
    n'est pas suivi, CLAUDE.md §5). `FREE_CHOICE` : n'importe quel deck joué en
    préliminaires. Sans objet en mono-deck ; une colonne nulle dit que la règle
    n'est pas (encore) connue.
    """

    BEST_PERFORMING = "best_performing"
    FREE_CHOICE = "free_choice"


class TournamentFormat(StrEnum):
    """Format de tournoi.

    [à confirmer] La liste des formats sanctionnés VEKN dépasse peut-être
    construit/draft ; `OTHER` sert de soupape en attendant vérification.
    """

    CONSTRUCTED = "constructed"
    DRAFT = "draft"
    OTHER = "other"


class RoundType(StrEnum):
    """Nature d'une partie dans un tournoi (ou hors tournoi)."""

    CASUAL = "casual"
    PRELIMINARY = "preliminary"
    FINAL = "final"


class UserRole(StrEnum):
    """Rôle d'un compte, par niveau d'accès croissant (Lot 6, décision P4).

    Patron repris de barrins-project (`apps/barrins_api/app/core/roles.py`) :
    une `StrEnum` dont chaque membre a un **niveau**, et toute autorisation se
    décide en comparant des niveaux (`role.level >= minimum.level`), jamais des
    noms. Deux niveaux seulement ici — les intermédiaires de Barrin
    (`moderator`, `ml_developer`) n'ont pas d'usage dans le pilote —, mais un
    rôle intermédiaire pourra s'insérer plus tard en renumérotant `level`,
    sans toucher aux dépendances qui comparent.

    Dans ce lot, `admin` ne sert qu'à `POST /langues`. Le rôle n'est jamais
    fourni par le client : le serveur pose `user` à l'inscription, et seul le
    script `manage_accounts.py set-role` le change.
    """

    USER = "user"
    ADMIN = "admin"

    @property
    def level(self) -> int:
        """Niveau d'accès du rôle : 1 pour `user`, 2 pour `admin`."""
        return _ROLE_LEVELS[self]


_ROLE_LEVELS: dict[UserRole, int] = {
    UserRole.USER: 1,
    UserRole.ADMIN: 2,
}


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
    """Écritures qu'une file hors ligne peut rejouer par `POST /sync` (Lot 3).

    Une valeur par intention de l'utilisateur : collection, decks, composition,
    versement d'un produit, et depuis le Lot 7 joueurs, lieux, tournois et
    parties. Le catalogue reste en lecture seule (il ne bouge que par l'import,
    `docs/lots/00-02-socle/decisions.md`). Les douze valeurs du Lot 7 sont entrées dans
    la contrainte
    de la base par la révision R10, avant que `/sync` sache les appliquer :
    élargir ce CHECK oblige à recréer le journal, et on ne le fait qu'une fois.
    Une participation n'a pas d'opération propre : la table d'une partie se
    remplace d'un bloc avec la partie (`game.create`, `game.update`).

    Les langues n'y sont pas non plus : `POST /langues` reste une écriture en
    ligne. Une saisie hors ligne dans une langue inconnue du serveur doit se
    rabattre sur « XX » (autre), cf. le point ouvert du rapport de lot.

    Deux nuances de vocabulaire par rapport aux routes REST :

    * `stock.upsert` et `deck_card.upsert` créent **ou** remplacent l'entrée,
      là où REST distingue `POST` et `PATCH`. Une file rejouée n'a pas de
      garantie sur ce que le serveur possède déjà ; l'upsert rend l'ordre des
      opérations indifférent et la charge utile porte l'état complet voulu.
    * il n'y a pas d'opération d'archivage : archiver, c'est `deck.update` avec
      `archived`, exactement comme `PATCH /decks/{id}`.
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
    # Lot 14 (A7) : entrés dans la contrainte par R20, avant que `/sync` sache
    # les appliquer (étape B2), sur le précédent de R10. Le Lot 15 n'en ajoute
    # pas : changer le rangement d'un deck passe par `deck.update`.
    INVENTORY_CREATE = "inventory.create"
    INVENTORY_UPDATE = "inventory.update"
    INVENTORY_DELETE = "inventory.delete"
    STOCK_TRANSFER = "stock.transfer"
    # Lot 18 (v2.4, A1) : changer l'impression d'une ligne de deck, d'un bloc.
    # Entré dans la contrainte par R21 (`c18e5a7d3f20`) ; aucun genre nouveau,
    # l'opération touche une ligne de deck (`deck_card`).
    DECK_CARD_REPRINT = "deck_card.reprint"
    # Lot 14b (v2.5, A1) : les prêts de cartes (D7). Entrés dans la contrainte
    # par R22 (`d4b7e2a9c615`), avec le genre `loan` et la colonne `loan_id`
    # du journal. Appliqués par `/sync` depuis l'étape B1 (`app.services.loans`).
    LOAN_CREATE = "loan.create"
    LOAN_UPDATE = "loan.update"
    LOAN_RETURN = "loan.return"
    LOAN_DELETE = "loan.delete"
    # Lot 19 (D4) : la progression d'un tutoriel, par compte. Entré dans la
    # contrainte par R23 (`e5c9a1f37b24`), avec le genre `tutorial`.
    TUTORIAL_RECORD = "tutorial.record"
    # R24 (`a7d3c1e94b60`): the interface language of the account, with the
    # `account` kind.
    ACCOUNT_SET_LOCALE = "account.set_locale"


class SyncOperationStatus(StrEnum):
    """Verdict rendu par le serveur sur une opération, tel qu'il est journalisé.

    Deux valeurs seulement : une opération a été appliquée, ou refusée. Le
    « rejouée » que voit le client (`SyncOutcome`) n'est pas un état stocké
    mais la façon dont le journal a répondu — le verdict mémorisé, lui, reste
    l'un de ces deux-là.
    """

    APPLIED = "applied"
    REJECTED = "rejected"


class SyncErrorCode(StrEnum):
    """Motif de refus d'une opération, lisible par la machine.

    Les trois premiers reprennent les erreurs métier des services
    (`app.services.errors`), qui restent la seule autorité sur les règles :
    `not_found` ← `NotFoundError`, `conflict` ← `ConflictError`, `invalid` ←
    `InvalidRequestError`. Les deux derniers sont propres à la
    synchronisation.
    """

    NOT_FOUND = "not_found"
    CONFLICT = "conflict"
    INVALID = "invalid"
    UNRESOLVED_CLIENT_REF = "unresolved_client_ref"
    MISMATCHED_REPLAY = "mismatched_replay"


class SyncResourceKind(StrEnum):
    """Nature de la ressource touchée par une opération de synchronisation."""

    CARD_COPY = "card_copy"
    DECK = "deck"
    DECK_CARD = "deck_card"
    BUNDLE = "bundle"
    PLAYER = "player"
    VENUE = "venue"
    TOURNAMENT = "tournament"
    GAME = "game"
    # Lot 14 (A7) : `inventory.*` ; un transfert touche une entrée, `card_copy`.
    INVENTORY = "inventory"
    # Lot 14b (A1) : `loan.*` touchent un prêt, lignes et retours compris.
    LOAN = "loan"
    # Lot 19 (D4, R23) : `tutorial.record`. Aucune colonne d'identifiant au
    # journal : le tutoriel se désigne par la clé que le client a envoyée.
    TUTORIAL = "tutorial"
    # R24: `account.*`. No identifier column either: the account is `user_id`.
    ACCOUNT = "account"
