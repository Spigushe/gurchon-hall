"""Collection et decks — le niveau « exemplaire », qui porte la langue.

Trois idées, dans l'ordre où elles s'empilent :

1. `CardCopy` — les exemplaires d'une **carte donnée, dans une langue donnée,
   issus d'une extension donnée** que je possède. C'est le `Stock` du §6 (PK
   composite carte + langue + extension depuis le Lot 4, décision D1) :
   `quantity_owned` compte ce que je possède réellement. Une entrée à 0
   exemplaire reste valide — on a vendu ou perdu ce qu'on avait, la note et
   l'historique restent —, mais elle ne se crée plus pour les besoins d'un
   proxy : une carte qu'on ne possède pas n'entre pas en collection. Le couple
   (carte, extension) doit être une impression réelle du catalogue : une clé
   étrangère composite vers `card_printing` l'impose (décision D2).
2. `Deck` — un deck que je joue. Il porte `proxy_allowed` (Lot 4) :
   l'autorisation de jouer des proxies dépend du tournoi visé, pas de la carte
   ni de l'entrée de collection.
3. `DeckCard` — l'**allocation** d'exemplaires vers un deck. Ses clés
   étrangères visent l'impression du catalogue (`card_printing`, par carte +
   extension) et la langue, jamais `card_copy` : une ligne entièrement jouée en
   proxy ne consomme aucun exemplaire réel et n'a donc pas d'entrée de
   collection en face. C'est le service qui exige une entrée dès qu'un
   exemplaire réel est consommé. La langue et l'extension font partie de la
   clé, donc un même deck peut contenir la même carte en plusieurs langues
   (`docs/lots/00-02-socle/decisions.md` (décision 4)) et en plusieurs impressions (Lot
   4).
4. `DeletedDeckCard` — la decklist **figée** d'un deck supprimé. Mêmes colonnes
   que `DeckCard`, et une intégrité voisine, à un cran près : elle pointe
   `card_set` là où une ligne vivante pointe `card_printing`, parce qu'une
   decklist figée ne doit même pas retenir l'impression tampon de l'import
   (décision D2c).
5. `DeckVersion` et `DeckVersionCard` (Lot 8) — la liste d'un deck **telle
   qu'elle a été jouée**, coupée par le serveur quand une partie désigne le
   deck, en carte × quantité totale. Une participation pointe sa version, si
   bien qu'un deck retouché après un tournoi ne réécrit plus l'historique de
   ce tournoi.

**Propriétaire (Lot 6).** `card_copy`, `deck` et `deck_card` portent un
`user_id` : une collection et des decks appartiennent à un compte. La clé de
`card_copy` commence par lui, si bien que deux comptes possèdent chacun leur
entrée pour la même carte, langue et extension. `deck_card` en garde une copie,
contrainte par sa clé étrangère composite vers `deck (id, user_id)` : la ligne
ne peut pas appartenir à un autre compte que son deck, et la correspondance
ligne de deck ↔ entrée de collection redevient une égalité de quatre colonnes
(`user_id`, carte, langue, extension) des deux côtés. `deleted_deck_card` n'en
a pas besoin : elle ne réserve rien et ne se lit qu'à travers son deck.

**Rangement (Lot 14, R20).** Une entrée de `card_copy` est rangée dans un
rangement du compte (`app.models.inventory`), qui entre dans sa clé ; un deck
non supprimé puise dans un rangement (`deck.inventory_id`). La correspondance
ligne de deck ↔ entrée devient une égalité de cinq colonnes, le rangement
venant du deck : (`user_id`, `deck.inventory_id`, carte, langue, extension).

Ce que le schéma ne dit **pas**, et qui reste du ressort des services de
validation (skill `regles-vtes`) : pour chaque compte, chaque rangement et
chaque entrée de ce rangement, la somme des exemplaires réels alloués par les
decks vivants **de ce compte** qui puisent dans ce rangement ne dépasse pas
`quantity_owned` (A4 du Lot 14) ; un deck doit respecter les cinq règles de
légalité du §5.
"""

from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.account import UserAccount
from app.models.base import NEVER_REUSE_IDS, Base, TimestampMixin, utcnow
from app.models.catalog import Card, CardPrinting
from app.models.enums import DeckArchetype, DeckStatus, enum_column
from app.models.reference import CardSet, Language
from app.models.types import UtcDateTime


class CardCopy(Base):
    """Exemplaires possédés d'une carte, dans une langue, pour une impression,
    rangés dans un rangement.

    Clé : (compte, rangement, carte, langue, extension) — décision D1 du Lot 4,
    élargie par le propriétaire au Lot 6 puis par le rangement au Lot 14 (A2,
    R20). Pas de clé technique : le client hors ligne désigne une entrée par
    des valeurs qu'il connaît déjà, et les chemins restent lisibles
    (`/stock/{card_id}/{language_code}/{card_set_id}`, le rangement en
    paramètre de requête) — le compte vient de la session, jamais de l'URL.
    `user_id` est en **tête** de la clé, `inventory_id` juste après : toute
    lecture de la collection filtre d'abord sur le compte, puis sur le
    rangement, et la clé primaire sert alors d'index. La clé étrangère
    composite (`inventory_id`, `user_id`) vers `inventory` interdit de ranger
    une entrée dans le rangement d'un autre compte ; sans `ondelete` : la
    suppression d'un rangement verse d'abord ses entrées dans « Non rangé »
    (P6, `app.services.inventories.delete_inventory`).

    La clé étrangère composite vers `card_printing` (`card_id`, `card_set_id`),
    adossée à l'unicité `uq_card_printing_card_id_card_set_id`, fait refuser
    par la base un exemplaire rangé dans une extension où la carte n'a pas été
    imprimée (décision D2). C'est un dernier filet : le service vérifie
    l'impression avant d'écrire et rend un 404 lisible. Sans `ondelete` : une
    impression utilisée par le stock ne se supprime pas (l'import ne supprime
    rien, sauf l'impression tampon inutilisée, décision D2c).
    """

    __tablename__ = "card_copy"
    __table_args__ = (
        ForeignKeyConstraint(
            ["card_id", "card_set_id"],
            ["card_printing.card_id", "card_printing.card_set_id"],
        ),
        ForeignKeyConstraint(
            ["inventory_id", "user_id"],
            ["inventory.id", "inventory.user_id"],
        ),
        CheckConstraint("quantity_owned >= 0", name="quantity_owned_positive"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("user_account.id"),
        primary_key=True,
    )
    # Lot 14 (A2) : le rangement de l'entrée, deuxième colonne de la clé.
    inventory_id: Mapped[int] = mapped_column(primary_key=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"), primary_key=True)
    language_code: Mapped[str] = mapped_column(
        ForeignKey("language.code"),
        primary_key=True,
    )
    card_set_id: Mapped[int] = mapped_column(primary_key=True)
    quantity_owned: Mapped[int] = mapped_column(default=0)
    notes: Mapped[str | None] = mapped_column(Text())

    card: Mapped[Card] = relationship()
    language: Mapped[Language] = relationship()
    # Raccourcis de lecture : l'impression et son extension. `viewonly`, car
    # `card_id` est déjà écrit par la relation `card` ; les services posent
    # `card_set_id` directement.
    printing: Mapped[CardPrinting] = relationship(
        primaryjoin=(
            "and_(CardCopy.card_id == CardPrinting.card_id, "
            "CardCopy.card_set_id == CardPrinting.card_set_id)"
        ),
        foreign_keys="[CardCopy.card_id, CardCopy.card_set_id]",
        viewonly=True,
    )
    card_set: Mapped[CardSet] = relationship(
        primaryjoin="CardCopy.card_set_id == CardSet.id",
        foreign_keys="CardCopy.card_set_id",
        viewonly=True,
    )
    # Lot 14 : la relation `deck_allocations` (lignes de deck adossées à cette
    # entrée) est retirée. Depuis R20, une ligne de deck correspond à l'entrée
    # (`user_id`, `deck.inventory_id`, carte, langue, extension) : la jointure
    # passe par le deck, ce qu'une relation `viewonly` sur des colonnes ne
    # sait plus dire, et aucun service ne la lisait. Les sommes d'allocation
    # vivent dans `app.services.stock`.
    user: Mapped[UserAccount] = relationship(viewonly=True)


class Deck(Base, TimestampMixin):
    """Un deck construit par le joueur.

    Cycle de vie en deux temps (Lot 2, passe 2), indépendant de `status` :

    * `archived_at` — le deck est rangé : il sort des listes par défaut et n'est
      plus modifiable, mais garde sa composition et ses exemplaires alloués ;
    * `deleted_at` — suppression **logique**, possible seulement depuis
      l'archive : la ligne reste en base (l'historique des parties garde son
      deck) et les exemplaires alloués retournent au stock — la composition,
      elle, migre de `deck_card` vers `deleted_deck_card`, qui la fige sans plus
      rien réserver. Le deck sort de toutes les listes de l'API mais reste
      lisible par son identifiant, en lecture seule, `deleted_at` à l'appui.

    **Nom et discriminant.** Deux decks peuvent porter le même nom : rien
    n'oblige un joueur à inventer un nom neuf à chaque itération d'un même
    archétype. Ce qui les distingue est un discriminant de quatre chiffres,
    tiré par le serveur à la création (« Malkavien 2022#8561 », comme un pseudo
    Discord). Le couple (nom, discriminant) est unique parmi **tous les decks
    d'un même compte**, supprimés compris (Lot 6, D2) : un deck supprimé garde
    son identité d'affichage, et rien ne la réattribue dans ce compte. Deux
    comptes peuvent avoir chacun leur « Banu Princes#1234 » : l'identité
    d'affichage d'un deck n'est plus globale.

    `uq_deck_id_user_id` est redondante avec la clé primaire en logique, mais
    SQLite exige une clé unique déclarée pour qu'une clé étrangère composite la
    vise : c'est la cible de `deck_card` et de `participation`, qui garantit
    qu'une ligne de deck ou une participation appartient au compte du deck.
    """

    __tablename__ = "deck"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "name",
            "discriminator",
            name="uq_deck_user_id_name_discriminator",
        ),
        UniqueConstraint("id", "user_id", name="uq_deck_id_user_id"),
        # Quatre chiffres, zéros initiaux compris, « 0000 » exclu. `GLOB` est
        # propre à SQLite (équivalent Postgres : `discriminator ~ '^[0-9]{4}$'`)
        # ; la contrainte serait à retraduire lors d'un éventuel portage.
        CheckConstraint(
            "discriminator GLOB '[0-9][0-9][0-9][0-9]' "
            "AND discriminator <> '0000'",
            name="discriminator_format",
        ),
        # Lot 14 (A3) : le rangement d'où le deck puise, dans le compte du deck.
        ForeignKeyConstraint(
            ["inventory_id", "user_id"],
            ["inventory.id", "inventory.user_id"],
        ),
        # Un deck non supprimé (archivé compris) puise dans un rangement ; un
        # deck supprimé ne réserve rien et n'en a pas (Lot 2).
        CheckConstraint(
            "(inventory_id IS NULL) = (deleted_at IS NOT NULL)",
            name="inventory_iff_not_deleted",
        ),
        # « Quels decks puisent dans ce rangement ? » : compteurs de
        # `GET /inventaires` et somme des allocations par rangement (A4).
        Index("ix_deck_user_id_inventory_id", "user_id", "inventory_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"))
    name: Mapped[str] = mapped_column(String(120))
    # Tiré par le service, jamais fourni par le client, et stable au renommage.
    discriminator: Mapped[str] = mapped_column(String(4))
    created_on: Mapped[date | None] = mapped_column()
    # Colonne héritée : depuis le Lot 17 (P11) le statut est calculé à la lecture
    # (`app.services.decks.attach_status`), cette valeur n'est ni lue ni écrite
    # par le service. Colonne et CHECK inchangés, aucune révision Alembic.
    legacy_status: Mapped[DeckStatus] = mapped_column(
        "status",
        enum_column(DeckStatus, "deck_status"),
        default=DeckStatus.DRAFT,
    )
    # Un des six archétypes fermés (Lot 8, P5), ou rien. Texte libre jusqu'à
    # R13, qui a converti les valeurs égales à un code une fois repliées.
    archetype: Mapped[DeckArchetype | None] = mapped_column(
        enum_column(DeckArchetype, "deck_archetype")
    )
    notes: Mapped[str | None] = mapped_column(Text())
    # Autorisation de jouer des proxies dans ce deck, choisie selon le tournoi
    # visé (certains les refusent, d'autres les acceptent). Le nombre de
    # proxies reste porté par chaque ligne (`DeckCard.proxy_quantity`).
    # `server_default` en plus du défaut Python : une ligne insérée hors ORM
    # (migration, SQL à la main) reçoit la même valeur prudente.
    proxy_allowed: Mapped[bool] = mapped_column(
        default=False,
        server_default=false(),
    )
    archived_at: Mapped[datetime | None] = mapped_column(UtcDateTime())
    deleted_at: Mapped[datetime | None] = mapped_column(UtcDateTime())
    # Identifiant du deck VDB dont ce deck a été importé (Lot 9, P7, A6), ou
    # rien. Posé à la création seulement, jamais modifié : il sert à mettre le
    # deck à jour depuis VDB, l'adresse se reconstruisant à partir de lui. Ni
    # index ni unicité : le serveur ne cherche jamais un deck par ce champ, et
    # deux decks liés au même deck VDB restent possibles (deux appareils hors
    # ligne). Le motif de l'identifiant est vérifié par le schéma
    # (`app.schemas.vdb.VDB_DECK_ID_PATTERN`), pas par un CHECK : R14 ajoute la
    # colonne en place, sans recréer `deck`.
    vdb_deck_id: Mapped[str | None] = mapped_column(String(64))
    # Rangement d'où le deck puise ses exemplaires réels (Lot 14, A3, R20),
    # nul pour un deck supprimé. Toujours « Non rangé » au Lot 14 : le service
    # le pose à la création et l'efface à la suppression ; le choisir ou le
    # changer vient au Lot 15. Les lignes (`deck_card`) n'en portent pas de
    # copie : la somme des allocations d'un rangement joint `deck`.
    inventory_id: Mapped[int | None] = mapped_column()

    cards: Mapped[list[DeckCard]] = relationship(
        back_populates="deck",
        cascade="all, delete-orphan",
    )
    frozen_cards: Mapped[list[DeletedDeckCard]] = relationship(
        back_populates="deck",
        cascade="all, delete-orphan",
    )
    # Pas de cascade : une version est désignée par les participations qui
    # l'ont jouée, et un deck ne se supprime que logiquement. Jointure sur le
    # compte, qui n'est pas « étrangère » ici (même patron que `play.py`) : le
    # service pose `user_id` sur la version.
    versions: Mapped[list[DeckVersion]] = relationship(
        back_populates="deck",
        order_by="DeckVersion.number",
        primaryjoin=(
            "and_(Deck.id == DeckVersion.deck_id, Deck.user_id == DeckVersion.user_id)"
        ),
        foreign_keys="DeckVersion.deck_id",
        passive_deletes="all",
    )


class DeckCard(Base):
    """Allocation d'exemplaires de la collection vers un deck.

    `quantity` compte le total d'exemplaires de cette carte, dans cette langue
    et cette impression, présents dans le deck ; `proxy_quantity` dit combien,
    parmi eux, sont des proxies (donc non adossés à un exemplaire réellement
    possédé).

    **La ligne ne pointe pas `card_copy`.** Une ligne entièrement jouée en
    proxy (`quantity == proxy_quantity`) ne consomme aucun exemplaire réel :
    exiger une entrée de collection pour l'écrire revenait à faire apparaître
    en collection une carte qu'on ne possède pas, et rendait cette ligne
    purement et simplement impossible à enregistrer
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). Les clés
    étrangères visent donc ce qui existe indépendamment de la collection :
    l'impression du catalogue (`card_printing`, sur carte + extension — la
    même contrainte que porte `card_copy`, décision D2 du Lot 4) et la langue.
    Ce qui reste du ressort du service : une ligne qui consomme un exemplaire
    réel exige une entrée de collection **du même compte**, suffisante, et la
    somme des consommations ne dépasse pas ce qui est possédé
    (`services/stock.py`).

    **`user_id` est une copie de celui du deck** (Lot 6). Tant que la ligne
    pointait `card_copy`, la base reliait d'elle-même le deck et l'exemplaire
    consommé ; depuis `f3a91c47b2de`, seule l'égalité des clés les relie. Avec
    le compte sur la ligne, cette égalité porte sur quatre colonnes servies par
    un index, sans jointure vers `deck` à chaque somme — et la clé étrangère
    composite vers `deck (id, user_id)` interdit que la copie diverge du deck.
    Ajoutée par la relation `Deck.cards`, une ligne reçoit les deux colonnes de
    son deck.
    """

    __tablename__ = "deck_card"
    __table_args__ = (
        ForeignKeyConstraint(
            ["deck_id", "user_id"],
            ["deck.id", "deck.user_id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["card_id", "card_set_id"],
            ["card_printing.card_id", "card_printing.card_set_id"],
        ),
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint(
            "proxy_quantity >= 0 AND proxy_quantity <= quantity",
            name="proxy_quantity_within_quantity",
        ),
        # « Quels decks consomment cet exemplaire ? » est la requête centrale
        # de la réconciliation stock ↔ decks : la PK commence par `deck_id` et
        # ne la sert pas. L'index couvre la clé entière de `card_copy`, dans
        # l'ordre de sa clé primaire — extension comprise depuis le Lot 4,
        # compte en tête depuis le Lot 6. C'est par lui que le service retrouve
        # les lignes de deck adossées à une entrée de collection.
        Index(
            "ix_deck_card_user_id_card_id_language_code_card_set_id",
            "user_id",
            "card_id",
            "language_code",
            "card_set_id",
        ),
    )

    deck_id: Mapped[int] = mapped_column(primary_key=True)
    card_id: Mapped[int] = mapped_column(primary_key=True)
    language_code: Mapped[str] = mapped_column(
        String(8),
        ForeignKey("language.code"),
        primary_key=True,
    )
    card_set_id: Mapped[int] = mapped_column(primary_key=True)
    # Hors de la clé primaire : `deck_id` désigne déjà un seul compte. Pas de
    # clé étrangère simple vers `user_account` : la composite vers `deck`
    # l'implique, puisque `deck.user_id` en porte une.
    user_id: Mapped[int] = mapped_column()
    quantity: Mapped[int] = mapped_column(default=1)
    proxy_quantity: Mapped[int] = mapped_column(default=0)

    deck: Mapped[Deck] = relationship(back_populates="cards")
    # Lot 14 : le raccourci `card_copy` est retiré, pour la raison donnée sur
    # `CardCopy` : l'entrée d'une ligne se trouve dans le rangement de son deck.
    # Raccourci de lecture vers le catalogue. Pas de clé étrangère directe vers
    # `card` : l'intégrité passe déjà par `card_printing`, qui référence la carte.
    card: Mapped[Card] = relationship(
        primaryjoin="DeckCard.card_id == Card.id",
        foreign_keys="DeckCard.card_id",
        viewonly=True,
    )


class DeletedDeckCard(Base):
    """Decklist figée d'un deck supprimé.

    À la suppression logique, le service recopie ici les lignes de `deck_card`
    puis efface les vivantes. Deux conséquences voulues :

    * le deck supprimé garde la trace de ce qu'il contenait — utile pour un
      deck qui a servi en tournoi ;
    * il ne consomme plus rien, donc plus aucune entrée de collection n'est
      retenue par un deck que l'API ne montre plus : le service de stock ne
      compte que les lignes vivantes. Les clés étrangères vont vers `card`,
      `language` et `card_set`, qui ne s'effacent pas.

    L'extension (Lot 4) est recopiée de la ligne vivante et fait partie de la
    clé, comme dans `deck_card` : une decklist figée distingue encore deux
    impressions de la même carte dans la même langue. Elle pointe `card_set`
    et non `card_printing` : une decklist figée ne réserve rien, et la seule
    suppression d'impression que l'import s'autorise (l'impression tampon,
    D2c) ne doit pas buter sur un deck supprimé.

    Les colonnes et les `CHECK` reprennent ceux de `deck_card` : une decklist
    figée reste une decklist lisible, pas un cimetière de valeurs douteuses.
    """

    __tablename__ = "deleted_deck_card"
    __table_args__ = (
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint(
            "proxy_quantity >= 0 AND proxy_quantity <= quantity",
            name="proxy_quantity_within_quantity",
        ),
    )

    deck_id: Mapped[int] = mapped_column(
        ForeignKey("deck.id", ondelete="CASCADE"),
        primary_key=True,
    )
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"), primary_key=True)
    language_code: Mapped[str] = mapped_column(
        ForeignKey("language.code"),
        primary_key=True,
    )
    card_set_id: Mapped[int] = mapped_column(
        ForeignKey("card_set.id"),
        primary_key=True,
    )
    quantity: Mapped[int] = mapped_column(default=1)
    proxy_quantity: Mapped[int] = mapped_column(default=0)

    deck: Mapped[Deck] = relationship(back_populates="frozen_cards")
    card: Mapped[Card] = relationship()
    language: Mapped[Language] = relationship()


class DeckVersion(Base):
    """Une liste figée d'un deck, coupée au moment où il est joué (Lot 8, P1).

    Quand une partie désigne un deck, le serveur compare la liste courante à la
    dernière version du deck : identique, il la réutilise ; différente, il crée
    la suivante (`number` 1, 2, 3…). La participation pointe la version. Un deck
    jamais joué n'a aucune version, et une modification qui ne passe pas par
    une partie n'en crée pas.

    Une partie peut aussi apporter la liste jouée (Lot 20). La liste d'une
    version ne change jamais ; son numéro peut avancer d'un, quand cette liste
    jouée doit la précéder.

    Deux versions se distinguent par la liste **carte × quantité totale**, sans
    langue, extension ni proxy (P2) : convertir un proxy ou changer
    d'impression ne change pas le deck joué. D'où `deck_version_card`, qui ne
    garde que ces deux colonnes.

    Clé composite (`deck_id`, `user_id`) vers `deck` : la version appartient au
    compte de son deck. L'unicité (`id`, `deck_id`, `user_id`) sert de cible aux
    clés composites de `participation` et de `tournament_deck_version`, qui
    garantissent ainsi qu'une ligne ne pointe que la version **de son deck**.
    Identifiant jamais réattribué (`AUTOINCREMENT`), comme les tables du Lot 7
    depuis R11 : un client le garde dans son miroir.
    """

    __tablename__ = "deck_version"
    __table_args__ = (
        ForeignKeyConstraint(["deck_id", "user_id"], ["deck.id", "deck.user_id"]),
        UniqueConstraint("deck_id", "number"),
        UniqueConstraint("id", "deck_id", "user_id"),
        CheckConstraint("number >= 1", name="number_positive"),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # Pas de clé étrangère simple vers `user_account` : la composite vers
    # `deck` l'implique, comme pour `deck_card`.
    user_id: Mapped[int] = mapped_column()
    deck_id: Mapped[int] = mapped_column()
    number: Mapped[int] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(
        UtcDateTime(),
        default=utcnow,
        server_default=func.now(),
    )

    deck: Mapped[Deck] = relationship(
        back_populates="versions",
        primaryjoin=(
            "and_(DeckVersion.deck_id == Deck.id, DeckVersion.user_id == Deck.user_id)"
        ),
        foreign_keys="DeckVersion.deck_id",
    )
    cards: Mapped[list[DeckVersionCard]] = relationship(
        back_populates="version",
        cascade="all, delete-orphan",
        order_by="DeckVersionCard.card_id",
    )


class DeckVersionCard(Base):
    """Une carte d'une version figée, avec sa quantité totale (Lot 8, P2).

    Clé étrangère vers `card` seulement, comme `deleted_deck_card` vers
    `card_set` : une liste figée ne réserve rien, ni exemplaire, ni impression.
    """

    __tablename__ = "deck_version_card"
    __table_args__ = (CheckConstraint("quantity >= 1", name="quantity_positive"),)

    deck_version_id: Mapped[int] = mapped_column(
        ForeignKey("deck_version.id", ondelete="CASCADE"),
        primary_key=True,
    )
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"), primary_key=True)
    quantity: Mapped[int] = mapped_column()

    version: Mapped[DeckVersion] = relationship(back_populates="cards")
    card: Mapped[Card] = relationship()
