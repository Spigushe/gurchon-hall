"""Schémas de la collection et des decks.

Le vocabulaire du contrat suit celui du modèle : une *copie* (`CardCopy`) est
l'ensemble des exemplaires d'une carte dans une langue, pour une impression
(extension) donnée — c'est ce que la ressource `/stock` du §7 manipule. Une
ligne de deck (`DeckCard`) est une *allocation* prise sur ces exemplaires.

Lot 4 : l'extension (`card_set_id`) complète la clé partout où figure la
langue, en lecture comme en écriture, et elle est **obligatoire** (décisions
D1 et D4 de `docs/lots/04-inventaire/plan.md`). Le couple (carte, extension) doit
être une impression du catalogue (`CardRead.card_set_ids`) ; sinon 404.

Lot 14 : une entrée appartient à un rangement (`inventory_id`, lu dans
`CardCopyRead`). En écriture, le rangement est **facultatif** partout
(`InventoryRef`, paramètre de requête `inventory_id`) : omis, c'est « Non
rangé », où se trouvait toute la collection avant le lot. Un deck expose le
rangement d'où il puise (`DeckRead.inventory_id`) sans encore le recevoir en
écriture : le choisir vient au Lot 15.
"""

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated

from pydantic import Field, model_validator

from app.models.enums import DeckArchetype, DeckStatus
from app.schemas.base import (
    MAX_DB_INT,
    UNSET,
    ReadModel,
    RequiredText,
    WriteModel,
)
from app.schemas.catalog import CardSummary
from app.schemas.refs import InventoryRef
from app.schemas.vdb import VDB_DECK_ID_DESCRIPTION, VdbDeckId

CardSetId = Annotated[
    int,
    Field(
        ge=1,
        le=MAX_DB_INT,
        description=(
            "Extension de l'impression (`GET /extensions`). Le couple carte × "
            "extension doit être une impression du catalogue "
            "(`CardRead.card_set_ids`), sinon 404."
        ),
    ),
]
"""Extension d'une entrée de collection ou d'une ligne de deck, en écriture."""


class DeckListState(StrEnum):
    """Quels decks une liste renvoie.

    Purement contractuel (pas de colonne en face) : l'archivage est une date,
    pas un statut. Les decks supprimés ne sont dans aucun de ces trois cas.
    """

    ACTIVE = "active"
    ARCHIVED = "archived"
    ALL = "all"


INVENTORY_REF_DESCRIPTION = (
    "Rangement visé (Lot 14), par identifiant, ou par référence client par "
    "`/sync` seulement (422 en ligne). Omis : « Non rangé »."
)


class CardCopyRead(ReadModel):
    """Exemplaires possédés d'une carte, dans une langue, pour une impression,
    dans un rangement."""

    inventory_id: int = Field(
        description=(
            "Rangement de l'entrée (Lot 14, `GET /inventaires`). Une même carte "
            "× langue × extension a une entrée par rangement qui en contient."
        )
    )
    card_id: int
    language_code: str
    card_set_id: int = Field(
        description="Extension de l'impression possédée (`GET /extensions`)."
    )
    quantity_owned: int = Field(
        description=(
            "Nombre d'exemplaires réellement possédés. Une entrée à 0 reste "
            "valide — on garde la trace d'une carte vendue ou perdue —, mais "
            "jouer une carte en proxy n'en crée aucune : une ligne de deck qui "
            "ne consomme aucun exemplaire réel ne passe pas par la collection."
        )
    )
    notes: str | None = None
    card: CardSummary | None = None


class CardCopyCreate(WriteModel):
    """Déclaration d'une entrée de collection."""

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    # Rogné puis non vide (cf. `RequiredText`) : un exemplaire a toujours une
    # langue d'impression. Sans rognage, « " " » passait la validation puis
    # ressortait en 404 « langue inconnue », là où la saisie est simplement
    # vide — donc 422. La normalisation en majuscules reste au service.
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    quantity_owned: int = Field(default=0, ge=0, le=MAX_DB_INT)
    notes: str | None = None
    inventory: InventoryRef | None = Field(
        default=None, description=INVENTORY_REF_DESCRIPTION
    )


class CardCopyUpdate(WriteModel):
    """Modification d'une entrée de collection.

    Le rangement, la carte, la langue et l'extension forment la clé : ils ne se
    modifient pas, on crée une autre entrée (ou on transfère des exemplaires
    d'un rangement à l'autre, `POST /stock/transferts`). `quantity_owned` est
    facultatif mais non nullable (colonne NOT NULL) ; `notes`, lui, accepte
    `null` pour effacer la note.
    L'autorisation de proxy n'est plus ici : elle appartient au deck.
    """

    quantity_owned: int = Field(default=UNSET, ge=0, le=MAX_DB_INT)
    notes: str | None = None


class BundleDeposit(WriteModel):
    """Versement du contenu d'un produit dans la collection.

    Le produit fixe les cartes et leurs exemplaires ; il ne manque que la
    langue de ce qui a été acheté, et le nombre de produits identiques.
    L'extension n'y figure pas (Lot 4) : chaque carte est rangée sous
    l'extension du produit (`BundleRead.card_set_id`), dont elle est toujours
    une impression.
    """

    language_code: RequiredText = Field(max_length=8)
    count: int = Field(
        default=1,
        ge=1,
        le=MAX_DB_INT,
        description="Nombre de produits identiques versés d'un coup.",
    )
    inventory: InventoryRef | None = Field(
        default=None, description=INVENTORY_REF_DESCRIPTION
    )


class StockTransfer(WriteModel):
    """Transfert d'exemplaires d'un rangement à un autre (Lot 14, A5).

    Un **delta**, comme le versement d'un produit, et non un état : `quantity`
    exemplaires de la carte × langue × extension quittent `source` et arrivent
    dans `destination`. L'entrée de destination est créée au besoin ; celle de
    la source, vidée, est supprimée et sa note rapprochée de la destination
    (P5). 409 si `quantity` dépasse ce qui est disponible à la source (une
    carte jouée dans un deck ne se transfère pas) ; 422 si source et
    destination désignent le même rangement.
    """

    source: InventoryRef = Field(description="Rangement d'où partent les exemplaires.")
    destination: InventoryRef = Field(
        description="Rangement où ils arrivent, entrée créée au besoin."
    )
    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    quantity: int = Field(ge=1, le=MAX_DB_INT, description="Exemplaires transférés.")

    @model_validator(mode="after")
    def _two_distinct_inventories(self) -> StockTransfer:
        if self.source == self.destination:
            raise ValueError(
                "source et destination désignent le même rangement : rien à "
                "transférer."
            )
        return self


class StockTransferResult(ReadModel):
    """Les deux entrées après un transfert."""

    source: CardCopyRead | None = Field(
        description="L'entrée d'origine, nulle si le transfert l'a vidée (supprimée)."
    )
    destination: CardCopyRead


class DeckCardRead(ReadModel):
    """Une ligne de decklist."""

    card_id: int
    language_code: str
    card_set_id: int = Field(
        description=(
            "Extension de l'impression jouée — celle de l'entrée de collection "
            "allouée, quand la ligne consomme des exemplaires réels."
        )
    )
    quantity: int
    proxy_quantity: int = Field(
        description="Part des exemplaires ci-dessus jouée en proxy."
    )
    card: CardSummary | None = None


ACQUIRED_QUANTITY_DESCRIPTION = (
    "Exemplaires physiques que cette écriture **ajoute à la collection** "
    "(entrée carte × langue × extension, créée si elle manque), et que la ligne "
    "consomme aussitôt. Sert à monter un deck déjà construit à la main, ou à "
    "déclarer qu'un proxy est remplacé par une vraie carte (baisser "
    "`proxy_quantity` d'autant). Au plus le nombre d'exemplaires réels que "
    "l'écriture ajoute à la ligne (`quantity - proxy_quantity`, moins ce que la "
    "ligne consommait déjà), sinon 422. 0 par défaut : l'écriture prend alors "
    "dans la collection les exemplaires réels qu'elle consomme, qui doivent y "
    "être (sinon 409). Une ligne entièrement jouée en proxy "
    "(`quantity == proxy_quantity`) n'en consomme aucun : elle n'a besoin ni "
    "d'acquisition ni d'entrée de collection, seulement de `proxy_allowed` sur "
    "le deck."
)


class DeckCardWrite(WriteModel):
    """Base commune aux écritures de ligne de decklist."""

    quantity: int = Field(ge=1, le=MAX_DB_INT)
    proxy_quantity: int = Field(default=0, ge=0, le=MAX_DB_INT)
    acquired_quantity: int = Field(
        default=0, ge=0, le=MAX_DB_INT, description=ACQUIRED_QUANTITY_DESCRIPTION
    )

    @model_validator(mode="after")
    def _proxy_within_quantity(self) -> DeckCardWrite:
        if self.proxy_quantity > self.quantity:
            raise ValueError(
                "proxy_quantity ne peut pas dépasser quantity : on ne joue pas "
                "plus de proxies que d'exemplaires dans le deck."
            )
        # Borne d'une ligne neuve (elle ne consommait rien) ; sur une ligne
        # existante (`deck_card.upsert` qui remplace), le service resserre la
        # borne à ce que l'écriture ajoute réellement.
        if self.acquired_quantity > self.quantity - self.proxy_quantity:
            raise ValueError(
                "acquired_quantity ne peut pas dépasser quantity - proxy_quantity : "
                "un exemplaire acquis depuis un deck est consommé par sa ligne."
            )
        return self


class DeckCardCreate(DeckCardWrite):
    """Ajout d'une carte à un deck.

    Les exemplaires réels que la ligne consomme (`quantity - proxy_quantity`)
    doivent être dans la collection pour la langue et l'extension demandées,
    **ou y entrer par cette écriture** : `acquired_quantity` crée ou incrémente
    l'entrée de collection dans la même transaction que la ligne (Lot 4b,
    `docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`). Une ligne
    entièrement jouée en proxy ne consomme rien et n'a donc pas besoin d'entrée
    du tout ; le deck doit en revanche autoriser les proxies. La vérification de
    disponibilité relève du service.
    """

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId


class DeckCardUpdate(WriteModel):
    """Modification d'une ligne de decklist.

    Le contrôle `proxy_quantity <= quantity` n'est complet que si les deux
    valeurs sont fournies. Sinon la comparaison porterait sur une valeur que
    seule la base connaît : **le service du Lot 2 doit refaire la vérification**
    après fusion avec la ligne existante (la contrainte `CHECK` de `deck_card`
    reste le dernier filet, mais elle produirait un 500 plutôt qu'un 422).

    `acquired_quantity` n'est pas un état de la ligne mais un effet de bord sur
    la collection, borné par ce que la modification ajoute d'exemplaires réels
    à la ligne : c'est au service de le vérifier, lui seul connaît la ligne
    d'avant. Convertir un proxy en vraie carte s'écrit donc
    `{"proxy_quantity": p - n, "acquired_quantity": n}`.
    """

    quantity: int = Field(default=UNSET, ge=1, le=MAX_DB_INT)
    proxy_quantity: int = Field(default=UNSET, ge=0, le=MAX_DB_INT)
    acquired_quantity: int = Field(
        default=0, ge=0, le=MAX_DB_INT, description=ACQUIRED_QUANTITY_DESCRIPTION
    )

    @model_validator(mode="after")
    def _proxy_within_quantity(self) -> DeckCardUpdate:
        provided = self.model_fields_set
        if {"quantity", "proxy_quantity"} <= provided and (
            self.proxy_quantity > self.quantity
        ):
            raise ValueError(
                "proxy_quantity ne peut pas dépasser quantity : on ne joue pas "
                "plus de proxies que d'exemplaires dans le deck."
            )
        return self


class DeckCardReprint(WriteModel):
    """Changement d'impression d'une part d'une ligne de deck (Lot 18, v2.4).

    La ligne d'origine est désignée à part (chemin de la route, champs à plat de
    `deck_card.reprint`) ; ce corps porte la **nouvelle impression** (langue ×
    extension) et ce qui y passe : `proxy_quantity` proxies et `real_quantity`
    exemplaires réels, pris sur la part correspondante de la ligne d'origine.

    Un **delta**, comme `StockTransfer`, et non l'état des deux lignes : le
    serveur vérifie que la ligne d'origine tient encore ces parts, sinon il
    refuse tout (409) et ne touche à rien. La clé d'idempotence de `/sync`
    empêche de compter deux fois le même changement.

    Effet, appliqué d'un bloc : la ligne d'origine perd `proxy_quantity +
    real_quantity` exemplaires, dont `proxy_quantity` proxies, et disparaît si
    elle tombe à zéro ; la ligne de la nouvelle impression est créée ou reçoit
    ces exemplaires, possédés et proxies gardés séparés (fusion). Les
    exemplaires réels se prennent dans le rangement d'où le deck puise, comme
    toute ligne ; ceux que la ligne d'origine libère y redeviennent libres.
    """

    language_code: RequiredText = Field(
        max_length=8, description="Langue de la nouvelle impression."
    )
    card_set_id: CardSetId
    proxy_quantity: int = Field(
        default=0,
        ge=0,
        le=MAX_DB_INT,
        description=(
            "Proxies de la ligne d'origine qui passent sous la nouvelle "
            "impression. Ils ne demandent rien à la collection."
        ),
    )
    real_quantity: int = Field(
        default=0,
        ge=0,
        le=MAX_DB_INT,
        description=(
            "Exemplaires réels de la ligne d'origine qui passent sous la nouvelle "
            "impression. Ceux de la nouvelle impression doivent être libres dans "
            "le rangement d'où le deck puise (409 sinon) ; ceux de l'ancienne y "
            "redeviennent libres."
        ),
    )

    @model_validator(mode="after")
    def _moves_something(self) -> DeckCardReprint:
        if self.proxy_quantity + self.real_quantity < 1:
            raise ValueError(
                "proxy_quantity et real_quantity valent 0 : rien ne change "
                "d'impression."
            )
        return self


class DeckCardReprintResult(ReadModel):
    """Les deux lignes après un changement d'impression."""

    source: DeckCardRead | None = Field(
        description="La ligne d'origine, nulle si le changement l'a vidée (retirée)."
    )
    target: DeckCardRead = Field(
        description="La ligne de la nouvelle impression, créée ou fusionnée."
    )


ARCHETYPE_DESCRIPTION = (
    "Un des six archétypes (Lot 8) : `bleed`, `vote`, `wall`, `toolbox`, `rush`, "
    "`combo`, ou rien. Les libellés affichés (Bleed, Vote…) vivent côté client."
)


STATUS_READ_DESCRIPTION = (
    "Calculé par le serveur à chaque lecture (Lot 17, P11) : `active` (complet) "
    "si le deck est légal au jour UTC (cf. `/decks/{id}/legalite`) et qu'aucune "
    "ligne ne porte de proxy, `draft` (en préparation) sinon. Un deck archivé ou "
    "supprimé suit la même règle, sur sa liste vivante ou figée."
)

STATUS_WRITE_DESCRIPTION = (
    "Déprécié depuis la v2.3 (Lot 17, P11) : accepté et sans effet, le statut "
    "étant calculé par le serveur. Gardé pour que les opérations écrites avant "
    "la v2.3 et encore en file se rejouent sans refus ni changement d'empreinte. "
    "Ne plus l'envoyer."
)


class DeckRead(ReadModel):
    """Un deck, sans sa composition."""

    id: int
    name: str
    discriminator: str = Field(
        description=(
            "Quatre chiffres tirés par le serveur, qui distinguent deux decks "
            "de même nom. À afficher collé au nom : « Malkavien 2022#8561 »."
        )
    )
    created_on: date | None = None
    status: DeckStatus = Field(description=STATUS_READ_DESCRIPTION)
    archetype: DeckArchetype | None = Field(
        default=None, description=ARCHETYPE_DESCRIPTION
    )
    notes: str | None = None
    proxy_allowed: bool = Field(
        description=(
            "Autorise à jouer des proxies dans ce deck, selon le tournoi visé "
            "(certains les refusent, d'autres les acceptent). Le nombre de "
            "proxies est porté par chaque ligne (`proxy_quantity`)."
        )
    )
    archived_at: datetime | None = Field(
        default=None,
        description=(
            "Instant d'archivage (UTC), nul si le deck n'est pas archivé. Un deck "
            "archivé sort des listes par défaut et n'est plus modifiable."
        ),
    )
    deleted_at: datetime | None = Field(
        default=None,
        description=(
            "Instant de suppression logique (UTC), nul si le deck n'est pas "
            "supprimé. Un deck supprimé n'apparaît dans aucune liste, reste "
            "lisible par identifiant et n'est plus modifiable."
        ),
    )
    vdb_deck_id: str | None = Field(
        default=None,
        description=(
            "Deck VDB dont ce deck a été importé par son adresse (Lot 9), nul "
            "sinon. Posé à la création, jamais modifié : il permet de mettre le "
            "deck à jour depuis VDB. " + VDB_DECK_ID_DESCRIPTION
        ),
    )
    inventory_id: int | None = Field(
        default=None,
        description=(
            "Rangement d'où le deck puise ses exemplaires réels (Lot 14), nul "
            "pour un deck supprimé. Toujours « Non rangé » au Lot 14 ; il se "
            "choisit au Lot 15 et ne s'écrit pas encore."
        ),
    )
    created_at: datetime
    updated_at: datetime


class DeckDetailRead(DeckRead):
    """Un deck avec sa composition."""

    cards: list[DeckCardRead] = []


class DeckCreate(WriteModel):
    """Création d'un deck.

    Pas de discriminant : il est tiré par le serveur, qui garantit son unicité
    au sein du nom. Un client qui l'imposerait entrerait en course avec un
    autre, pour un gain nul.
    """

    name: RequiredText = Field(max_length=120)
    created_on: date | None = None
    status: DeckStatus = Field(
        default=DeckStatus.DRAFT,
        deprecated=True,
        description=STATUS_WRITE_DESCRIPTION,
    )
    archetype: DeckArchetype | None = Field(
        default=None, description=ARCHETYPE_DESCRIPTION
    )
    notes: str | None = None
    proxy_allowed: bool = Field(
        default=False,
        description=(
            "Autorise à jouer des proxies dans ce deck, selon le tournoi visé "
            "(certains les refusent, d'autres les acceptent). Le nombre de "
            "proxies est porté par chaque ligne (`proxy_quantity`)."
            " Interdit par défaut."
        ),
    )
    vdb_deck_id: VdbDeckId | None = Field(
        default=None,
        description=(
            "Deck VDB dont ce deck est importé par son adresse (Lot 9, P7), à "
            "reprendre de `VdbDeckRead.vdb_deck_id` ; omis ou nul pour un deck "
            "créé autrement, ou importé d'une liste. Ne se modifie plus ensuite "
            "(absent de `DeckUpdate`). " + VDB_DECK_ID_DESCRIPTION
        ),
    )


class DeckUpdate(WriteModel):
    """Modification partielle d'un deck.

    `name`, `proxy_allowed` et `archived` sont facultatifs mais non nullables ;
    `created_on`, `archetype` et `notes` acceptent `null` pour effacer la
    valeur. `status` est déprécié depuis la v2.3 : accepté, sans effet, le
    statut étant calculé par le serveur (Lot 17, P11). Le discriminant ne se
    modifie pas : renommer un deck ne change pas son identité (le serveur n'en
    retire un autre que si le nouveau couple est déjà pris).
    """

    name: RequiredText = Field(default=UNSET, max_length=120)
    created_on: date | None = None
    status: DeckStatus = Field(
        default=UNSET, deprecated=True, description=STATUS_WRITE_DESCRIPTION
    )
    archetype: DeckArchetype | None = Field(
        default=None, description=ARCHETYPE_DESCRIPTION
    )
    notes: str | None = None
    proxy_allowed: bool = Field(
        default=UNSET,
        description=(
            "Autorise (`true`) ou interdit (`false`) les proxies dans ce deck. "
            "Interdire est refusé tant qu'une ligne du deck en joue."
        ),
    )
    archived: bool = Field(
        default=UNSET,
        description=(
            "Range le deck (`true`) ou le sort de l'archive (`false`). Pose ou "
            "efface `archived_at` ; un deck archivé n'est plus modifiable."
        ),
    )


class DeckLegality(ReadModel):
    """Verdict de légalité d'un deck (CLAUDE.md §5).

    Règles vérifiées : crypt ≥ 12 ; crypt sur deux groupes adjacents au plus
    (« Any » neutre) ; library entre 60 et 90 ; aucune carte bannie ; aucune
    carte pas encore légale. Les seuils voyagent dans la réponse pour que le
    front affiche « 58 / 60 » sans les redéfinir de son côté ; `issues` dit, en
    clair, chaque règle enfreinte.

    Le verdict est daté (`evaluated_on`) : bannissements et entrées en légalité
    dépendent du jour où l'on regarde.
    """

    deck_id: int
    evaluated_on: date = Field(
        description="Date à laquelle le verdict a été rendu (bans, légalité)."
    )
    crypt_count: int
    library_count: int
    crypt_minimum: int
    library_minimum: int
    library_maximum: int
    crypt_groups: list[str] = Field(
        default=[],
        description=(
            "Groupes présents dans la crypt, au format des cartes (« G2 »), "
            "sans doublon, triés par numéro, « Any » exclu."
        ),
    )
    banned_cards: list[CardSummary] = Field(
        default=[],
        description=(
            "Cartes du deck bannies à la date d'évaluation. Des cartes entières "
            "et non des noms : « Theo Bell » ne désigne rien sans son groupe."
        ),
    )
    not_yet_legal_cards: list[CardSummary] = Field(
        default=[],
        description=(
            "Cartes dont la date d'entrée en légalité est postérieure à la date "
            "d'évaluation : imprimées, mais pas encore jouables."
        ),
    )
    is_legal: bool
    issues: list[str] = []


class DeckVersionLegality(DeckLegality):
    """Verdict de légalité d'une version jouée, à une date choisie (Lot 8, P11).

    Mêmes règles et mêmes champs que `DeckLegality`, évaluées sur la liste figée
    et non sur la composition vivante : « la liste jouée était-elle légale le jour
    du tournoi ? ». Une version ne retient ni langue ni proxy, les proxies
    comptant de toute façon dans les effectifs.
    """

    deck_version_id: int
    number: int = Field(description="Numéro de la version évaluée (« v3 »).")


class DeckVersionCardRead(ReadModel):
    """Une carte d'une version figée, avec sa quantité totale (Lot 8, P2).

    Ni langue, ni extension, ni proxy : deux versions ne se distinguent que par
    carte × quantité, et c'est tout ce qu'une liste de tournoi demande. Le
    client lit le reste de la carte dans son miroir du catalogue.
    """

    card_id: int
    quantity: int


class DeckVersionRead(ReadModel):
    """Une liste d'un deck telle qu'elle a été jouée (Lot 8, P1).

    Coupée par le serveur quand une partie désigne le deck et que sa liste
    diffère de la dernière version, ou quand la partie apporte une liste jouée
    nouvelle (Lot 20). Sa liste ne change jamais ; son numéro peut avancer d'un,
    `id` la désigne donc seul durablement. Un deck jamais joué n'a aucune version.
    """

    id: int
    deck_id: int
    number: int = Field(
        description="Numéro de la version dans son deck, à partir de 1 (« v3 »)."
    )
    created_at: datetime = Field(
        description="Instant où la version a été figée (UTC)."
    )
    crypt_count: int = Field(description="Cartes de crypte, quantités comprises.")
    library_count: int = Field(
        description="Cartes de bibliothèque, quantités comprises."
    )
    cards: list[DeckVersionCardRead] = Field(
        default=[],
        description=(
            "Les cartes de la version, par identifiant de carte croissant ; "
            "vide pour un deck joué sans aucune ligne."
        ),
    )
