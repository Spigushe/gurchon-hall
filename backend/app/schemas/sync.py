"""Contrat de la file de synchronisation hors ligne — `POST /sync` (Lot 3).

Le principe, posé au §3 de CLAUDE.md : une saisie faite sans réseau part en
file d'attente côté navigateur (IndexedDB), puis se rejoue vers l'API au retour
de la connexion. `/sync` est le seul point d'entrée de ce rejeu.

## Ce qu'une requête transporte

Un **lot ordonné** d'opérations, chacune étant une écriture que le client
aurait faite en ligne sur une route existante. Deux champs sont communs à
toutes :

* `operation_id` — la **clé d'idempotence**, un UUID tiré par le client au
  moment de la saisie, jamais réutilisé. C'est lui, et lui seul, qui distingue
  « l'utilisateur a versé deux fois le même produit » de « le réseau a coupé et
  le client a rejoué le même versement ». Une clé qui revient avec un corps
  différent n'est pas un rejeu mais une collision, et se refuse
  (`mismatched_replay`) : une opération déjà en file ne se modifie pas sans
  changer de clé.
* `recorded_at` — l'instant de la saisie à l'horloge du client, fuseau
  obligatoire. Il documente le journal ; aucune règle métier ne s'y adosse
  (l'horloge d'un téléphone n'est pas une autorité).

Le reste est la charge utile de la route correspondante, **réutilisée telle
quelle** : `data: CardCopyCreate`, `data: DeckCreate`, `data: DeckUpdate`,
`data: DeckCardCreate`, `data: BundleDeposit` (et depuis, celles des lots
suivants, `data: DeckCardReprint` au Lot 18, `data: LoanCreate`,
`LoanUpdate` et `LoanReturnCreate` au Lot 14b). Ce n'est pas un détail
d'implémentation : le client construit la même charge utile qu'il aurait
envoyée en ligne, et n'a donc qu'une forme à écrire, à stocker et à tester.

## Ce qu'une réponse rend

Un résultat **par opération, dans le même ordre** (`SyncResult.results`). Trois
issues possibles (`SyncOutcome`) : appliquée, rejouée (le verdict venait du
journal, rien n'a été refait), ou refusée avec un motif lisible. Un refus ne
fait jamais échouer le lot : les opérations suivantes sont traitées.

Le « conflit » n'est pas une quatrième issue mais un **motif** de refus
(`outcome = "rejected"`, `error.code = "conflict"`). Deux axes valent mieux
qu'un : l'issue dit si l'écriture a eu lieu, le code dit pourquoi elle n'a pas
eu lieu, et le client trie sa file sur le second sans réécrire sa logique à
chaque motif ajouté.

## Politique de conflit : la file fait foi, les invariants font loi

Décidée au Lot 3, et volontairement simple — les données d'un compte ne
bougent que sous l'action de ce compte (l'application était mono-utilisateur
au Lot 3 ; depuis le Lot 6, chaque compte a les siennes, que nul autre ne
touche) :

1. **Pas d'arbitrage sur l'horloge.** Aucune comparaison entre `recorded_at` et
   la date de dernière modification côté serveur : l'horloge d'un téléphone
   dérive, se remet à l'heure d'un coup et voyage avec son propriétaire.
   L'ordre qui compte est celui de la file.
2. **La dernière écriture de la file gagne.** Les opérations d'un lot sont
   appliquées dans l'ordre reçu, et les charges utiles d'upsert portent l'état
   complet voulu : une file rejouée écrase donc l'état serveur, sans se
   demander ce qu'il contenait. C'est le comportement attendu d'une saisie
   faite « pour de vrai » au club, que le réseau n'a fait que retarder.
3. **Un invariant refuse, et lui seul.** Une opération n'est rejetée que si le
   serveur l'aurait refusée en ligne : ressource introuvable (`not_found`),
   règle métier contredite (`conflict` — exemplaires insuffisants, proxy
   non autorisé par le deck, deck archivé ou supprimé), ou
   charge utile invalide après fusion (`invalid`). Les règles restent celles
   des services : `/sync` ne les assouplit ni ne les durcit.
4. **Un refus n'arrête rien.** Le lot continue, et le client garde la main :
   un refus lui revient avec son message, à lui de corriger la saisie. Seule
   conséquence en chaîne : une création refusée rend irrésolvables les
   opérations qui la désignaient, refusées à leur tour
   (`unresolved_client_ref`).

Ce qui n'est **pas** fait, et qui reste ouvert : aucune garde optimiste
(« n'applique que si la ressource est encore dans l'état X »). Le jour où deux
appareils écriraient la même base, il faudrait ajouter une condition par
opération ; le contrat l'accueillerait sans rupture, puisque ce serait un champ
facultatif de plus.

## Désigner un deck qui n'existe pas encore

C'est le point structurant du lot. Un deck créé hors ligne n'a pas d'`id`
serveur, et il ne peut pas en avoir : son **discriminant est tiré par le
serveur** (`docs/lots/00-02-socle/decisions.md`), donc son identité n'est connue
qu'après coup. Le
client lui donne alors une référence à lui, un `client_ref` (un UUID, comme
`operation_id`, jamais réutilisé), que `DeckCreateOperation` porte et que les
opérations suivantes réemploient via `DeckRef`.

La correspondance `client_ref` → `deck_id` est **mémorisée au journal**
(`app.models.sync.SyncOperation`), pas seulement le temps d'une requête : un
lot ultérieur peut encore désigner le deck par sa référence client, même si le
client a perdu la réponse qui lui donnait l'`id`. Ajouter des cartes au deck
tout juste créé fonctionne donc aussi bien dans le même lot qu'un mois plus
tard.

## Ce que `/sync` n'est pas

Un canal de lecture. Rien ne redescend ici que des verdicts : après une
synchronisation, le client rafraîchit ce qui l'intéresse par les `GET`
existants (il est en ligne, par construction). Un delta descendant
(« qu'est-ce qui a changé depuis ? ») n'a pas de sens tant que les données
d'un compte ne bougent que sous l'action de ce compte.
"""

import json
from datetime import datetime
from enum import StrEnum
from hashlib import sha256
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import (
    SyncErrorCode,
    SyncOperationType,
    SyncResourceKind,
)
from app.schemas.account import LocaleWrite
from app.schemas.base import (
    MAX_DB_INT,
    AwareDateTime,
    ReadModel,
    RequiredText,
    WriteModel,
)
from app.schemas.collection import (
    INVENTORY_REF_DESCRIPTION,
    BundleDeposit,
    CardCopyCreate,
    CardSetId,
    DeckCardCreate,
    DeckCardReprint,
    DeckCreate,
    DeckUpdate,
    StockTransfer,
)
from app.schemas.errors import (
    CAUSES_DESCRIPTION,
    CODE_DESCRIPTION,
    PARAMS_DESCRIPTION,
    ErrorCause,
    ErrorParams,
)
from app.schemas.inventory import InventoryCreate, InventoryUpdate
from app.schemas.loan import LoanCreate, LoanReturnCreate, LoanUpdate
from app.schemas.play import (
    GameCreate,
    GameTableReplace,
    GameUpdate,
    PlayerCreate,
    PlayerUpdate,
    TournamentCreate,
    TournamentUpdate,
)
from app.schemas.reference import VenueCreate, VenueUpdate

# `ClientRef` et `DeckRef` sont nés ici au Lot 3 ; ils vivent dans
# `app.schemas.refs` depuis le Lot 7 et s'importent toujours d'ici.
from app.schemas.refs import (
    ClientRef,
    DeckRef,
    GameRef,
    InventoryRef,
    LoanRef,
    PlayerRef,
    TournamentRef,
    VenueRef,
)
from app.schemas.tutorial import TutorialKey, TutorialProgressWrite

MAX_SYNC_OPERATIONS = 200
"""Opérations acceptées dans un lot.

Une borne plutôt qu'un flux : un lot est traité en une passe, sous verrou
d'écriture (cf. `app.routers.sync`), et un lot sans limite tiendrait ce verrou
aussi longtemps que le client le voudrait. Une file plus longue se découpe côté
client, ce qui est sans danger puisque chaque opération porte sa propre clé
d'idempotence et que les références client survivent d'un lot à l'autre.
"""


class SyncOutcome(StrEnum):
    """Issue d'une opération, du point de vue du client.

    `REPLAYED` n'est pas un état stocké (le journal ne connaît que « appliquée »
    et « refusée ») : c'est la façon dont le serveur a répondu — il a retrouvé
    la clé d'idempotence et rendu le verdict d'alors sans rien refaire. Ce
    verdict peut très bien avoir été un refus : `error` le dit.
    """

    APPLIED = "applied"
    REPLAYED = "replayed"
    REJECTED = "rejected"


class SyncOperationBase(WriteModel):
    """Ce que toute opération porte, quelle que soit son intention."""

    operation_id: UUID = Field(
        description=(
            "Clé d'idempotence tirée par le client (UUID), fixée à la saisie et "
            "jamais réutilisée. Rejouer le même identifiant rend le verdict "
            "d'origine sans rien réappliquer."
        )
    )
    recorded_at: AwareDateTime = Field(
        description=(
            "Instant de la saisie à l'horloge du client, fuseau obligatoire, "
            "normalisé en UTC. Journalisé ; sans effet sur les règles métier."
        )
    )


class StockUpsertOperation(SyncOperationBase):
    """Crée ou remplace une entrée de collection (carte × langue × extension).

    `data` porte l'**état complet voulu** de l'entrée : les champs omis
    reprennent leur valeur par défaut (0 exemplaire, pas de note), ils ne
    conservent pas ce que le serveur avait. C'est ce qui rend l'opération
    indifférente à l'ordre du rejeu.

    Les règles de stock restent celles du serveur : descendre
    `quantity_owned` sous ce que les decks ont déjà alloué est refusé
    (`conflict`), et une extension où la carte n'a pas été imprimée est
    refusée (`not_found`), comme une carte ou une langue inconnue.
    L'autorisation de proxy n'est plus une propriété de l'entrée de collection
    (Lot 4) : elle voyage avec le deck (`deck.create`, `deck.update`).
    """

    type: Literal["stock.upsert"]
    data: CardCopyCreate


class StockDeleteOperation(SyncOperationBase):
    """Retire une entrée de collection.

    Refusée (`conflict`) tant qu'un deck vivant l'utilise, comme
    `DELETE /stock/{card_id}/{language_code}/{card_set_id}`. Depuis le Lot 14,
    l'entrée est celle du rangement `inventory`, « Non rangé » s'il est omis :
    une opération saisie avant le lot se rejoue là où elle aurait porté.
    """

    type: Literal["stock.delete"]
    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId
    inventory: InventoryRef | None = Field(
        default=None, description=INVENTORY_REF_DESCRIPTION
    )


class DeckCreateOperation(SyncOperationBase):
    """Crée un deck saisi hors ligne.

    `client_ref` est **obligatoire** : sans elle, aucune des opérations
    suivantes de la file ne pourrait désigner le deck, puisque son identifiant
    n'existe pas encore. Le discriminant, lui, reste tiré par le serveur
    (`docs/lots/04-inventaire/decisions.md`) — un client ne le fournit jamais, hors
    ligne pas plus
    qu'en ligne. `data.proxy_allowed` fixe l'autorisation de proxy du deck
    (interdite si omise).
    """

    type: Literal["deck.create"]
    client_ref: ClientRef = Field(
        description=(
            "Référence du deck côté client, unique et jamais réutilisée (UUID "
            "attendu). Les opérations suivantes s'en servent pour désigner ce "
            "deck, dans ce lot comme dans les suivants."
        )
    )
    data: DeckCreate


class DeckUpdateOperation(SyncOperationBase):
    """Modifie un deck — y compris pour l'archiver ou le désarchiver.

    `data` suit la sémantique de `PATCH /decks/{id}` : seuls les champs fournis
    sont appliqués, et `archived` range ou sort de l'archive. Passer
    `proxy_allowed` à `false` est refusé (`conflict`) tant qu'une ligne du deck
    joue un proxy. `status` est accepté et sans effet depuis la v2.3 (Lot 17,
    P11) : le statut se calcule à la lecture, et une opération qui ne porte que
    lui est appliquée sans rien écrire, même sur un deck archivé.
    """

    type: Literal["deck.update"]
    deck: DeckRef
    data: DeckUpdate


class DeckDeleteOperation(SyncOperationBase):
    """Supprime logiquement un deck archivé (cf. `DELETE /decks/{id}`)."""

    type: Literal["deck.delete"]
    deck: DeckRef


class DeckCardUpsertOperation(SyncOperationBase):
    """Place une carte dans un deck, ou remplace sa ligne.

    `data` porte l'état complet voulu de la ligne (`quantity`,
    `proxy_quantity`). Les exemplaires réels que la ligne consomme
    (`quantity - proxy_quantity`) doivent être disponibles en collection dans
    cette langue et cette extension, et un `proxy_quantity` non nul exige un
    deck qui autorise les proxies : sinon `conflict`, comme en ligne. Une ligne
    entièrement jouée en proxy ne consomme rien et n'exige aucune entrée de
    collection. Une extension où la carte n'a pas été imprimée est refusée
    (`not_found`).

    Lot 4b : `data.acquired_quantity` fait entrer des exemplaires physiques en
    collection avec la ligne (entrée créée ou incrémentée, sous le même point
    de sauvegarde que la ligne). Ce n'est pas un état mais un delta : sur une
    ligne existante, il est borné par ce que le remplacement ajoute
    d'exemplaires réels (`invalid` au-delà), et c'est la clé d'idempotence qui
    empêche de le compter deux fois au rejeu, comme pour `bundle.deposit`.
    """

    type: Literal["deck_card.upsert"]
    deck: DeckRef
    data: DeckCardCreate


class DeckCardDeleteOperation(SyncOperationBase):
    """Retire une carte d'un deck."""

    type: Literal["deck_card.delete"]
    deck: DeckRef
    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(max_length=8)
    card_set_id: CardSetId


class BundleDepositOperation(SyncOperationBase):
    """Verse le contenu d'un produit dans la collection.

    L'opération qui justifie à elle seule le journal : hors `/sync`,
    `POST /bundles/{id}/stock` additionne le produit à chaque appel, donc un
    rejeu double le stock. Passée par ici, elle est tranchée une fois pour
    toutes — un second envoi de la même clé d'idempotence est « rejouée », sans
    effet.
    """

    type: Literal["bundle.deposit"]
    bundle_id: int = Field(ge=1, le=MAX_DB_INT)
    data: BundleDeposit


# --------------------------------------------------------------------------
# Lot 7 : joueurs, lieux, tournois, parties
# --------------------------------------------------------------------------
#
# Douze types, au nom calqué sur les huit précédents. Chaque création porte une
# `client_ref` obligatoire, et les opérations suivantes désignent la ressource
# par une référence de son genre (`PlayerRef`, `VenueRef`, `TournamentRef`,
# `GameRef`) ; les charges utiles désignent à leur tour lieu, tournoi, joueurs
# et decks par référence (`app.schemas.play`). Le scénario visé : un tournoi,
# son lieu, deux adversaires et trois rondes saisis au club dans un même lot,
# avec le deck créé la veille hors ligne.
#
# Écrits à l'étape A2 du Lot 7, ils sont joints à `AnySyncOperation` à l'étape B3,
# en même temps que leur exécution par `app.services.sync` : `/sync` ne doit pas
# accepter un type qu'il ne sait pas appliquer.

_CREATION_REF = Field(
    description=(
        "Référence de la ressource côté client, unique et jamais réutilisée (UUID "
        "attendu). Les opérations suivantes s'en servent pour la désigner, dans ce "
        "lot comme dans les suivants."
    )
)


class PlayerCreateOperation(SyncOperationBase):
    """Crée un adversaire saisi hors ligne.

    Upsert par nom (P5) : si le compte a déjà un adversaire de ce nom (comparé
    par `fold_text`, comme la recherche), l'opération est appliquée sans rien
    écrire et la référence client est liée à l'adversaire existant. Deux
    saisies de « Marc » sur deux appareils ne laissent pas en plan les parties
    qui désignent la seconde. Le « Moi » est exclu de l'upsert : un nom qui est
    le sien est refusé (`conflict`, « nom déjà porté par votre joueur Moi »),
    sans quoi la référence d'un adversaire désignerait « Moi ».
    """

    type: Literal["player.create"]
    client_ref: ClientRef = _CREATION_REF
    data: PlayerCreate


class PlayerUpdateOperation(SyncOperationBase):
    """Renomme un joueur, « Moi » compris (cf. `PATCH /joueurs/{id}`)."""

    type: Literal["player.update"]
    player: PlayerRef
    data: PlayerUpdate


class PlayerDeleteOperation(SyncOperationBase):
    """Supprime un adversaire ; refusée (`conflict`) pour « Moi » ou pour un
    joueur présent à une table."""

    type: Literal["player.delete"]
    player: PlayerRef


class VenueCreateOperation(SyncOperationBase):
    """Crée un lieu saisi hors ligne ; upsert par nom, comme `player.create`."""

    type: Literal["venue.create"]
    client_ref: ClientRef = _CREATION_REF
    data: VenueCreate


class VenueUpdateOperation(SyncOperationBase):
    """Modifie un lieu (cf. `PATCH /lieux/{id}`)."""

    type: Literal["venue.update"]
    venue: VenueRef
    data: VenueUpdate


class VenueDeleteOperation(SyncOperationBase):
    """Supprime un lieu ; refusée (`conflict`) s'il est référencé."""

    type: Literal["venue.delete"]
    venue: VenueRef


class TournamentCreateOperation(SyncOperationBase):
    """Crée un tournoi saisi hors ligne ; son lieu se désigne par référence."""

    type: Literal["tournament.create"]
    client_ref: ClientRef = _CREATION_REF
    data: TournamentCreate


class TournamentUpdateOperation(SyncOperationBase):
    """Modifie un tournoi (cf. `PATCH /tournois/{id}`).

    Les contrôles portent sur l'état fusionné et sur les parties déjà
    enregistrées : passer en mono-deck un tournoi joué avec deux decks, ou
    changer la règle de finale après la finale, est refusé (`conflict`), comme
    un niveau ou des dates de championnat qui font jouer à ma ligne un deck à
    carte prêtée (D12) et un passage à un niveau de championnat d'un tournoi
    où ma ligne a joué un deck qui porte un proxy (D20).
    """

    type: Literal["tournament.update"]
    tournament: TournamentRef
    data: TournamentUpdate


class TournamentDeleteOperation(SyncOperationBase):
    """Supprime un tournoi ; refusée (`conflict`) s'il contient des parties."""

    type: Literal["tournament.delete"]
    tournament: TournamentRef


class GameCreateOperation(SyncOperationBase):
    """Crée une partie saisie hors ligne, table comprise."""

    type: Literal["game.create"]
    client_ref: ClientRef = _CREATION_REF
    data: GameCreate


class GameUpdateOperation(SyncOperationBase):
    """Modifie une partie, et au besoin remplace sa table.

    `data` suit `PATCH /parties/{id}` (omis, rien ne change hors de la table) ;
    `table`, s'il est fourni, est le corps de `PUT /parties/{id}/participations`
    repris tel quel : la table complète voulue (A3). Les deux s'appliquent
    ensemble, sous le même point de sauvegarde et après un seul contrôle de
    l'état final : corriger mes VP et mon GW se fait en une opération.
    """

    type: Literal["game.update"]
    game: GameRef
    data: GameUpdate = Field(default_factory=GameUpdate)
    table: GameTableReplace | None = Field(
        default=None,
        description="Table complète voulue ; omise, la table ne change pas.",
    )


class GameDeleteOperation(SyncOperationBase):
    """Supprime une partie et sa table (suppression physique, A9)."""

    type: Literal["game.delete"]
    game: GameRef


# --------------------------------------------------------------------------
# Lot 14 : rangements et transfert
# --------------------------------------------------------------------------
#
# Quatre types (A7). Les opérations de collection d'avant le lot gardent leur
# forme, le rangement y étant facultatif (« Non rangé » par défaut) : une file
# en attente sur un téléphone au moment de la mise en service se rejoue telle
# quelle, et son empreinte ne change pas (`fingerprint` ne lit que les champs
# fournis).
#
# Écrits et joints à `AnySyncOperation` à l'étape A1, appliqués par
# `app.services.sync` depuis l'étape B2.


class InventoryCreateOperation(SyncOperationBase):
    """Crée un rangement saisi hors ligne.

    Upsert par nom, comme `player.create` et `venue.create` (P5 du Lot 7) : si
    le compte a déjà un rangement de ce nom (casse et accents ignorés),
    l'opération est appliquée sans rien écrire et la référence client est liée
    au rangement existant. Un nom qui est celui de « Non rangé » est refusé
    (`conflict`) plutôt que lié : la référence d'un classeur ne doit pas
    désigner le rangement réservé.
    """

    type: Literal["inventory.create"]
    client_ref: ClientRef = _CREATION_REF
    data: InventoryCreate


class InventoryUpdateOperation(SyncOperationBase):
    """Modifie un rangement (cf. `PATCH /inventaires/{id}`) ; sur « Non rangé »,
    seules les notes."""

    type: Literal["inventory.update"]
    inventory: InventoryRef
    data: InventoryUpdate


class InventoryDeleteOperation(SyncOperationBase):
    """Supprime un rangement et verse son contenu dans « Non rangé » (P6), en
    une seule opération, comme `DELETE /inventaires/{id}`. Refusée (`conflict`)
    pour « Non rangé »."""

    type: Literal["inventory.delete"]
    inventory: InventoryRef


class StockTransferOperation(SyncOperationBase):
    """Transfère des exemplaires d'un rangement à un autre (A5).

    Un delta, comme `bundle.deposit` : la clé d'idempotence empêche de le
    compter deux fois au rejeu. Refusée (`conflict`) si la quantité dépasse le
    disponible à la source, (`not_found`) si un rangement a été supprimé
    entre-temps par un autre appareil.
    """

    type: Literal["stock.transfer"]
    data: StockTransfer


# --------------------------------------------------------------------------
# Lot 18 : changer l'impression d'une ligne de deck
# --------------------------------------------------------------------------
#
# Un type (A1, D4 du lot) : le changement d'impression appliqué d'un bloc, pour
# les proxies comme pour les exemplaires réels. Joint à `AnySyncOperation` dès
# l'étape A1, pour que le contrat et le client typé l'exposent ; appliqué par
# `app.services.sync` depuis l'étape B1 (`decks.reprint_card`).


class DeckCardReprintOperation(SyncOperationBase):
    """Change l'impression (langue × extension) d'une part d'une ligne de deck.

    La ligne d'origine se désigne à plat, comme pour `deck_card.delete` et comme
    dans le chemin de la route en ligne (`reprintDeckCard`,
    `POST /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}/impression`) ;
    `data` porte la nouvelle impression et les parts qui y passent
    (`DeckCardReprint`, le corps de la route).

    Tout ou rien, sous le point de sauvegarde de l'opération : la ligne
    d'origine perd ses parts, disparaît si elle tombe à zéro, et la ligne de la
    nouvelle impression les reçoit (créée, ou fusionnée en gardant possédés et
    proxies séparés). Refusée sans rien écrire si la ligne d'origine n'existe
    plus (`not_found`) ou ne tient plus ces parts (`conflict`), si la nouvelle
    impression n'existe pas (`not_found`) ou n'a pas assez d'exemplaires libres
    pour la part réelle (`conflict`), si elle est l'impression d'origine
    (`invalid`), ou si le deck est archivé ou supprimé (`conflict`). Un delta :
    la clé d'idempotence empêche de l'appliquer deux fois.
    """

    type: Literal["deck_card.reprint"]
    deck: DeckRef
    card_id: int = Field(ge=1, le=MAX_DB_INT)
    language_code: RequiredText = Field(
        max_length=8, description="Langue de la ligne d'origine."
    )
    card_set_id: CardSetId
    data: DeckCardReprint


# --------------------------------------------------------------------------
# Lot 14b : prêts de cartes
# --------------------------------------------------------------------------
#
# Quatre types (D7, A1 du lot) : un prêt se saisit, se modifie, se rend et se
# supprime hors ligne. Joints à `AnySyncOperation` dès l'étape A1, pour que le
# contrat et le client typé les exposent ; appliqués par `app.services.sync`
# depuis l'étape B1 (`app.services.loans`).


class LoanCreateOperation(SyncOperationBase):
    """Crée un prêt saisi hors ligne, lignes comprises.

    La personne se désigne par identifiant ou par la référence client d'un
    `player.create` rangé plus haut dans la file (D3). Pas d'upsert : deux prêts
    identiques sont deux prêts. Refusée sans rien écrire si la personne, une
    impression, une langue ou une source n'existe pas (`not_found`), si un deck
    source est supprimé, si les exemplaires libres du rangement source ou les
    exemplaires réels non prêtés de la ligne du deck source ne suffisent pas, ou
    si une partie déjà enregistrée joue un deck source en championnat national,
    en Grand Prix ou en championnat continental pendant le prêt (`conflict`,
    D12), et pour « Moi » ou une date avant le prêt (`invalid`). Un emprunt qui
    sert un deck (D19) est refusé (`conflict`) si ce deck est archivé ou
    supprimé, ou si sa ligne de la même impression n'a pas assez de proxies.
    """

    type: Literal["loan.create"]
    client_ref: ClientRef = _CREATION_REF
    data: LoanCreate


class LoanUpdateOperation(SyncOperationBase):
    """Modifie un prêt (cf. `PATCH /prets/{id}`).

    `data` suit la sémantique de la route : seuls les champs fournis changent,
    et `lines`, s'il est fourni, est l'état complet voulu des lignes, retours
    compris, contrôlé comme à la création sans compter ce que le prêt prélevait
    avant. Un état et non un delta : sans `base_lines`, la dernière écriture
    de la file gagne. Depuis la v2.5.1 (D37), `base_lines` donne l'état d'où
    `lines` a été calculé : seules les lignes que le client a changées sont
    réécrites, et l'opération est `conflict`, sans rien écrire, si l'une
    d'elles a changé ailleurs depuis (un retour saisi sur un autre appareil,
    par exemple). C'est aussi ainsi qu'un emprunt déjà saisi passe dans un deck
    (D19), ou en sort sans être rendu ; un rangement sur une ligne d'emprunt est
    `invalid`.
    """

    type: Literal["loan.update"]
    loan: LoanRef
    data: LoanUpdate


class LoanReturnOperation(SyncOperationBase):
    """Rend tout ou partie d'un prêt (D6, cf. `POST /prets/{id}/retours`).

    Un delta, comme `stock.transfer` : la clé d'idempotence empêche de compter
    deux fois le même retour. Refusée si une ligne désignée n'existe pas
    (`not_found`), si elle ne court plus d'autant (`conflict`) ou si le retour
    précède le prêt (`invalid`). Une ligne d'emprunt qui sert un deck se désigne
    par ce deck : c'est le « Rendre » de la ligne du deck, qui y remet autant de
    proxies (D19).
    """

    type: Literal["loan.return"]
    loan: LoanRef
    data: LoanReturnCreate


class LoanDeleteOperation(SyncOperationBase):
    """Supprime un prêt, en cours ou rendu, ses lignes et ses retours (D11).

    Les exemplaires d'un prêt sortant qui couraient encore redeviennent libres
    là d'où ils étaient partis ; ceux d'un emprunt quittent « Mes prêts », et
    redeviennent des proxies dans le deck qu'ils servaient (D19).
    Jamais refusée pour une règle : seulement `not_found` pour un prêt qui
    n'existe plus.
    """

    type: Literal["loan.delete"]
    loan: LoanRef


LOT14B_SYNC_OPERATIONS = (
    LoanCreateOperation,
    LoanUpdateOperation,
    LoanReturnOperation,
    LoanDeleteOperation,
)
"""Les quatre types du Lot 14b, joints à `AnySyncOperation` dès l'étape A1."""


# --------------------------------------------------------------------------
# # Lot 19 : progression des tutoriels
# --------------------------------------------------------------------------
#
# Un type (D4, A3 de `docs/lots/19-aide-utilisateur/decisions.md`), joint à
# `AnySyncOperation` et appliqué par `app.services.sync` dans la même étape.


class TutorialRecordOperation(SyncOperationBase):
    """Enregistre l'issue d'un tutoriel pour le compte de la session.

    Équivalent de `PUT /moi/tutoriels/{tutorial_key}` (`recordTutorialProgress`),
    corps repris tel quel dans `data`. Un état, pas un delta, et monotone : le
    serveur garde l'issue la plus avancée (`completed` l'emporte sur
    `dismissed`), si bien que l'opération est sans effet quand elle n'apporte
    rien, et que deux appareils qui synchronisent dans n'importe quel ordre
    aboutissent au même état. Seul refus : `conflict` quand la clé est nouvelle
    et que le compte a atteint son plafond de tutoriels.
    """

    type: Literal["tutorial.record"]
    tutorial_key: TutorialKey
    data: TutorialProgressWrite


class AccountSetLocaleOperation(SyncOperationBase):
    """Stores the interface language of the session's account.

    Offline equivalent of `PUT /moi/langue` (`setAccountLocale`), same body in
    `data`. A state, not a delta: the last operation received wins, and no clock
    is compared. Never rejected: an unknown language fails the whole batch (422).
    """

    type: Literal["account.set_locale"]
    data: LocaleWrite


LOT14_SYNC_OPERATIONS = (
    InventoryCreateOperation,
    InventoryUpdateOperation,
    InventoryDeleteOperation,
    StockTransferOperation,
)
"""Les quatre types du Lot 14, joints à `AnySyncOperation` dès l'étape A1."""


LOT7_SYNC_OPERATIONS = (
    PlayerCreateOperation,
    PlayerUpdateOperation,
    PlayerDeleteOperation,
    VenueCreateOperation,
    VenueUpdateOperation,
    VenueDeleteOperation,
    TournamentCreateOperation,
    TournamentUpdateOperation,
    TournamentDeleteOperation,
    GameCreateOperation,
    GameUpdateOperation,
    GameDeleteOperation,
)
"""Les douze types du Lot 7, joints à `AnySyncOperation` (étape B3)."""


AnySyncOperation = Annotated[
    StockUpsertOperation
    | StockDeleteOperation
    | DeckCreateOperation
    | DeckUpdateOperation
    | DeckDeleteOperation
    | DeckCardUpsertOperation
    | DeckCardDeleteOperation
    | BundleDepositOperation
    | PlayerCreateOperation
    | PlayerUpdateOperation
    | PlayerDeleteOperation
    | VenueCreateOperation
    | VenueUpdateOperation
    | VenueDeleteOperation
    | TournamentCreateOperation
    | TournamentUpdateOperation
    | TournamentDeleteOperation
    | GameCreateOperation
    | GameUpdateOperation
    | GameDeleteOperation
    | InventoryCreateOperation
    | InventoryUpdateOperation
    | InventoryDeleteOperation
    | StockTransferOperation
    | DeckCardReprintOperation
    | LoanCreateOperation
    | LoanUpdateOperation
    | LoanReturnOperation
    | LoanDeleteOperation
    | TutorialRecordOperation
    | AccountSetLocaleOperation,
    Field(discriminator="type"),
]
"""Union discriminée par `type`.

Le discriminant produit un `oneOf` assorti d'une table de correspondance dans
l'OpenAPI, donc une union discriminée exploitable telle quelle en TypeScript :
tester `op.type === "deck.create"` suffit à obtenir `client_ref` et `data`
correctement typés, sans garde ni cast.
"""


class SyncRequest(WriteModel):
    """Un lot d'opérations à rejouer, dans l'ordre où elles ont été saisies."""

    operations: list[AnySyncOperation] = Field(
        min_length=1,
        max_length=MAX_SYNC_OPERATIONS,
        description=(
            "Opérations à appliquer dans l'ordre donné. L'ordre compte : une "
            "carte ne s'ajoute qu'à un deck déjà créé."
        ),
    )

    @model_validator(mode="after")
    def _keys_are_unique(self) -> SyncRequest:
        """Deux opérations d'un même lot ne partagent ni clé ni référence.

        Ce n'est pas une règle métier mais un contrôle de cohérence : un lot
        qui répète une clé d'idempotence ou une référence client est mal formé
        (le client a dupliqué une entrée de sa file), et le traiter
        reviendrait à deviner laquelle des deux il voulait. 422, donc, avant
        toute écriture.
        """
        seen_ops: set[UUID] = set()
        seen_refs: set[str] = set()
        for index, operation in enumerate(self.operations):
            if operation.operation_id in seen_ops:
                raise ValueError(
                    f"opération {index} : la clé d'idempotence "
                    f"{operation.operation_id} apparaît deux fois dans le lot."
                )
            seen_ops.add(operation.operation_id)
            client_ref = getattr(operation, "client_ref", None)
            if client_ref is not None:
                if client_ref in seen_refs:
                    raise ValueError(
                        f"opération {index} : la référence client {client_ref!r} "
                        "est utilisée par deux créations du même lot."
                    )
                seen_refs.add(client_ref)
        return self


class SyncOperationError(ReadModel):
    """Motif de refus d'une opération.

    `code` est fait pour le code du client (router l'opération vers une file
    « à corriger », par exemple), `message` pour l'utilisateur : c'est le texte
    du service qui a refusé, celui-là même que la route en ligne aurait mis
    dans son 404 ou son 409.

    `reason`, `params` and `causes` (R24) are the `code`, `params` and `causes`
    of the online route's `ErrorResponse`: `code` was already taken here. All
    three are null for a refusal recorded before R24.
    """

    # Optional in the schema: a client may hold verdicts stored without them.
    model_config = ConfigDict(json_schema_serialization_defaults_required=False)

    code: SyncErrorCode
    message: str = Field(
        description=(
            "Texte du refus, le même que le `detail` de la route en ligne : "
            "plusieurs motifs se séparent par un saut de ligne (`\\n`), un motif "
            "par ligne (v2.5.1, D25)."
        )
    )
    reason: str | None = Field(default=None, description=CODE_DESCRIPTION)
    params: ErrorParams | None = Field(default=None, description=PARAMS_DESCRIPTION)
    causes: list[ErrorCause] | None = Field(
        default=None, description=CAUSES_DESCRIPTION
    )


class SyncResourceRef(ReadModel):
    """Identité de la ressource touchée par une opération.

    Volontairement réduite à des identifiants : la réponse ne renvoie pas les
    objets. Un versement de produit touche des centaines d'entrées de
    collection, et le client est en ligne au moment où il synchronise — il
    rafraîchit par les `GET` existants. Ce dont il a réellement besoin ici,
    c'est de l'identifiant attribué à ce qu'il a créé hors ligne : un deck, et
    depuis le Lot 7 un joueur, un lieu, un tournoi ou une partie, chacun dans
    la colonne de son genre (A10).
    """

    kind: SyncResourceKind
    deck_id: int | None = None
    card_id: int | None = None
    language_code: str | None = None
    card_set_id: int | None = Field(
        default=None,
        description=(
            "Extension de l'entrée touchée (`stock.*`, `deck_card.*`). Nulle "
            "pour un deck, un versement de produit, ou une opération "
            "journalisée avant le Lot 4."
        ),
    )
    bundle_id: int | None = None
    player_id: int | None = Field(default=None, description="`player.*` (Lot 7).")
    venue_id: int | None = Field(default=None, description="`venue.*` (Lot 7).")
    tournament_id: int | None = Field(
        default=None, description="`tournament.*` (Lot 7)."
    )
    game_id: int | None = Field(default=None, description="`game.*` (Lot 7).")
    inventory_id: int | None = Field(
        default=None,
        description=(
            "Rangement touché (Lot 14) : le rangement lui-même pour "
            "`inventory.*`, celui de l'entrée pour `stock.*` et `bundle.deposit`, "
            "la destination pour `stock.transfer`. Nul pour une opération "
            "journalisée avant le Lot 14."
        ),
    )
    loan_id: int | None = Field(
        default=None,
        description=(
            "Prêt touché par `loan.*` (Lot 14b), celui que désigne la référence "
            "client d'un `loan.create`. Nul pour toute autre opération."
        ),
    )


class SyncOperationResult(ReadModel):
    """Verdict rendu sur une opération du lot."""

    operation_id: UUID
    type: SyncOperationType
    outcome: SyncOutcome
    client_ref: str | None = Field(
        default=None,
        description=(
            "Référence client de l'opération, renvoyée telle quelle. Avec "
            "l'identifiant du genre de la ressource créée (`resource.deck_id`, "
            "`player_id`, `venue_id`, `tournament_id`, `game_id`, "
            "`inventory_id` ou `loan_id`), c'est la "
            "correspondance que le client doit enregistrer pour ses prochaines "
            "requêtes."
        ),
    )
    resource: SyncResourceRef | None = Field(
        default=None,
        description="Ressource touchée ; nul si l'opération a été refusée.",
    )
    error: SyncOperationError | None = Field(
        default=None,
        description=(
            "Motif du refus ; nul si l'opération a abouti. Une opération "
            "`replayed` peut en porter un : c'est alors le refus mémorisé."
        ),
    )
    processed_at: datetime = Field(
        description=(
            "Instant du verdict (UTC). Pour une opération rejouée, c'est celui "
            "du verdict d'origine, pas celui de ce rejeu."
        )
    )


class SyncResult(ReadModel):
    """Réponse de `POST /sync` : un verdict par opération, dans le même ordre."""

    batch_id: UUID = Field(
        description=(
            "Identifiant de ce traitement, tiré par le serveur. Sans valeur "
            "métier : il sert à relier une trace client à ce qui a été "
            "journalisé côté serveur."
        )
    )
    synced_at: datetime = Field(description="Instant du traitement du lot (UTC).")
    applied: int = Field(description="Opérations appliquées maintenant.")
    replayed: int = Field(description="Opérations déjà connues, non réappliquées.")
    rejected: int = Field(description="Opérations refusées, motif à l'appui.")
    results: list[SyncOperationResult] = Field(
        default=[],
        description="Un résultat par opération reçue, dans l'ordre de la requête.",
    )


def fingerprint(operation: BaseModel) -> str:
    """Empreinte du corps d'une opération, telle que le journal la mémorise.

    Sert à un seul contrôle : un `operation_id` déjà vu doit revenir avec le
    **même corps**. Sinon ce n'est pas un rejeu mais une collision de clé, et
    rendre le verdict d'une autre requête serait plus grave que de refuser.

    La recette est figée ici parce qu'elle doit rester stable dans le temps —
    une empreinte calculée autrement ferait passer d'anciennes opérations pour
    incohérentes :

    1. `model_dump(mode="json", exclude_unset=True)` — la représentation JSON
       des seuls champs **fournis**. `exclude_unset` est essentiel : sans lui,
       « effacer les notes » (`notes: null` explicite) et « ne pas toucher aux
       notes » donneraient la même empreinte alors que ce sont deux requêtes
       différentes ;
    2. `json.dumps` à clés triées, sans espace, sans échappement non-ASCII ;
    3. sha256 de l'UTF-8 obtenu, en hexadécimal (64 caractères).
    """
    payload = operation.model_dump(mode="json", exclude_unset=True)
    canonical = json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    return sha256(canonical.encode("utf-8")).hexdigest()
