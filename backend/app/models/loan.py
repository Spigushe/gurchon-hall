"""Prêts de cartes (Lot 14b, v2.5, `docs/lots/14b-prets/plan.md`, A1).

Trois tables, toutes privées :

1. `Loan` — un prêt : son sens (`out`, je prête ; `in`, on me prête), la
   personne du carnet (`player`, D3), la date du prêt, la date de retour prévue
   (facultative, D9) et des notes.
2. `LoanLine` — une impression prêtée (carte × langue × extension) et sa
   quantité. Pour un prêt sortant, sa **source** (D4) : un rangement
   (`inventory_id`) ou un deck (`deck_id`), exactement l'un des deux. Pour un
   emprunt, jamais de rangement (D5), et au plus un deck, celui que la carte
   empruntée sert à la place d'un proxy (D19, étape A2).
3. `LoanReturn` — un retour d'une ligne : une date et une quantité (D6). Une
   ligne en a autant que de jours où on l'a rendue en partie, si bien qu'on
   sait à toute date passée ce qui restait prêté (C4 du plan, pour D12).

**Ce que la base garantit.** Une ligne appartient au compte de son prêt et en
recopie le sens, par une clé étrangère composite (`loan_id`, `user_id`,
`direction`) vers `loan` (`uq_loan_id_user_id_direction`) ; le sens d'une
ligne décide alors de sa source (`ck_loan_line_source_by_direction`,
`ck_loan_line_one_source`) : une ligne sortante en a exactement une, une ligne
d'emprunt n'a jamais de rangement et au plus un deck. La personne, le
rangement et le deck sont du même compte (clés composites vers `player`,
`inventory` et `deck`). Les quantités
sont positives, la date de retour prévue ne précède pas le prêt. Supprimer un
prêt (D11) supprime ses lignes, et une ligne ses retours (`ON DELETE CASCADE`).

**Ce qui reste au service** (`app.services.loans`, étape B1), parce que la
règle porte sur plusieurs lignes ou tables :

* une ligne prêtée depuis un rangement y prélève ses exemplaires non rendus,
  comme un deck (`app.services.stock.allocated_real`) : la somme ne dépasse
  pas `quantity_owned` de l'entrée ;
* une ligne prêtée depuis un deck ne prélève rien de plus : ses exemplaires
  restent comptés dans le deck (D12). Pour chaque deck et chaque impression,
  les exemplaires non rendus prêtés depuis le deck ne dépassent pas les
  exemplaires réels de sa ligne (`quantity - proxy_quantity`). Quand la ligne
  baisse en dessous, le surplus passe sur une ligne prise dans le rangement
  d'où le deck puise (D14) ;
* une ligne d'emprunt affectée à un deck (D19) y tient la place de proxies de
  la même impression : à l'entrée, `proxy_quantity` de la ligne du deck baisse
  de ses exemplaires non rendus, et remonte de ce qui en sort (retour,
  suppression, modification). Par deck et par impression, les exemplaires
  empruntés non rendus ne dépassent pas les exemplaires réels de la ligne
  (`quantity - proxy_quantity`), et les exemplaires prêtés depuis le deck ne
  dépassent pas ce qu'il reste, les réels possédés ; les empruntés ne
  prélèvent rien dans la collection (C19 à C23 du plan, étape A2) ;
* la somme des retours d'une ligne ne dépasse pas sa quantité ; un retour ne
  précède pas le prêt ;
* une impression et une source n'apparaissent qu'une fois par prêt ;
* la personne n'est pas le « Moi » du compte.

Identifiant du prêt jamais réattribué (`AUTOINCREMENT`, comme les tables du
Lot 7) : un prêt supprimé sur un appareil peut encore être désigné par une
opération en file sur un autre, qui doit rendre `not_found`. Les lignes et les
retours ne sont jamais désignés par leur identifiant : une ligne se désigne par
son impression et sa source à l'intérieur de son prêt.
"""

from datetime import date

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import NEVER_REUSE_IDS, Base, TimestampMixin
from app.models.catalog import Card
from app.models.enums import LoanDirection, enum_column


class Loan(Base, TimestampMixin):
    """Un prêt de cartes, dans un sens, avec une personne du carnet."""

    __tablename__ = "loan"
    __table_args__ = (
        # La personne est du compte du prêt (patron de `participation`).
        ForeignKeyConstraint(["player_id", "user_id"], ["player.id", "player.user_id"]),
        # Cible de la clé composite de `loan_line`, qui en recopie le sens.
        UniqueConstraint("id", "user_id", "direction"),
        CheckConstraint(
            "due_on IS NULL OR due_on >= lent_on",
            name="due_on_not_before_lent_on",
        ),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"), index=True)
    # Fixé à la création, jamais modifié : recopié sur chaque ligne.
    direction: Mapped[LoanDirection] = mapped_column(
        enum_column(LoanDirection, "loan_direction")
    )
    player_id: Mapped[int] = mapped_column()
    # Dates de calendrier, sans heure ni fuseau, comme celles d'un tournoi :
    # le jour où les cartes sont parties, et celui où elles doivent revenir.
    lent_on: Mapped[date] = mapped_column()
    due_on: Mapped[date | None] = mapped_column()
    notes: Mapped[str | None] = mapped_column(Text())

    lines: Mapped[list[LoanLine]] = relationship(
        back_populates="loan",
        cascade="all, delete-orphan",
        passive_deletes=True,
        primaryjoin=(
            "and_(Loan.id == LoanLine.loan_id, Loan.user_id == LoanLine.user_id)"
        ),
        foreign_keys="LoanLine.loan_id",
        order_by="LoanLine.id",
    )


class LoanLine(Base):
    """Une impression d'un prêt, sa quantité et, pour un prêt sortant, sa source.

    `user_id` et `direction` sont des copies de ceux du prêt, garanties par la
    clé étrangère composite : `user_id` sert les sommes de prélèvement par compte
    (`ix_loan_line_user_id_card_id_language_code_card_set_id`, sur le patron de
    `deck_card`), `direction` les CHECK de la source. Le service les pose sur
    chaque ligne.

    Les clés étrangères visent l'impression du catalogue (`card_printing`) et
    la langue, comme `deck_card`, jamais `card_copy` : une carte empruntée n'a
    pas d'entrée de collection, et une ligne prêtée depuis un deck prélève dans
    le deck, pas directement dans une entrée.
    """

    __tablename__ = "loan_line"
    __table_args__ = (
        ForeignKeyConstraint(
            ["loan_id", "user_id", "direction"],
            ["loan.id", "loan.user_id", "loan.direction"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["card_id", "card_set_id"],
            ["card_printing.card_id", "card_printing.card_set_id"],
        ),
        ForeignKeyConstraint(
            ["inventory_id", "user_id"], ["inventory.id", "inventory.user_id"]
        ),
        ForeignKeyConstraint(["deck_id", "user_id"], ["deck.id", "deck.user_id"]),
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint(
            "inventory_id IS NULL OR deck_id IS NULL",
            name="one_source",
        ),
        # Sortant : exactement une source (avec `one_source`). Emprunt : jamais
        # de rangement, au plus le deck qu'il sert (D19, A2).
        CheckConstraint(
            "(direction = 'out' AND (inventory_id IS NOT NULL OR deck_id IS NOT "
            "NULL)) OR (direction = 'in' AND inventory_id IS NULL)",
            name="source_by_direction",
        ),
        # « Combien les prêts prélèvent-ils sur cette impression ? » : la somme
        # de `stock.allocated_real`, dans l'ordre de la clé de `card_copy`.
        Index(
            "ix_loan_line_user_id_card_id_language_code_card_set_id",
            "user_id",
            "card_id",
            "language_code",
            "card_set_id",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    loan_id: Mapped[int] = mapped_column(index=True)
    # Pas de clé étrangère simple vers `user_account` : la composite vers
    # `loan` l'implique, comme pour `deck_card`.
    user_id: Mapped[int] = mapped_column()
    direction: Mapped[LoanDirection] = mapped_column(
        enum_column(LoanDirection, "loan_direction")
    )
    card_id: Mapped[int] = mapped_column()
    language_code: Mapped[str] = mapped_column(String(8), ForeignKey("language.code"))
    card_set_id: Mapped[int] = mapped_column()
    quantity: Mapped[int] = mapped_column()
    # Source d'un prêt sortant (D4) : le rangement d'où partent les cartes, ou
    # le deck qui les garde comptées (D12). Pour un emprunt, jamais de
    # rangement, et le deck que la carte sert, s'il y en a un (D19).
    inventory_id: Mapped[int | None] = mapped_column()
    # Indexée : « ce deck a-t-il une carte prêtée, ou empruntée ? » (D12, D14,
    # D19).
    deck_id: Mapped[int | None] = mapped_column(index=True)

    loan: Mapped[Loan] = relationship(
        back_populates="lines",
        primaryjoin=(
            "and_(LoanLine.loan_id == Loan.id, LoanLine.user_id == Loan.user_id)"
        ),
        foreign_keys="LoanLine.loan_id",
    )
    returns: Mapped[list[LoanReturn]] = relationship(
        back_populates="line",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="LoanReturn.returned_on",
    )
    # Raccourci de lecture vers le catalogue, comme `DeckCard.card`.
    card: Mapped[Card] = relationship(
        primaryjoin="LoanLine.card_id == Card.id",
        foreign_keys="LoanLine.card_id",
        viewonly=True,
    )


class LoanReturn(Base):
    """Un retour d'une ligne de prêt : combien d'exemplaires, quel jour.

    Clé (`loan_line_id`, `returned_on`) : un retour par ligne et par jour, le
    service additionnant deux retours du même jour. Pas de `user_id` : un
    retour se lit à travers sa ligne et n'entre dans aucune somme par compte
    sans elle, comme `deleted_deck_card`.
    """

    __tablename__ = "loan_return"
    __table_args__ = (CheckConstraint("quantity >= 1", name="quantity_positive"),)

    loan_line_id: Mapped[int] = mapped_column(
        ForeignKey("loan_line.id", ondelete="CASCADE"),
        primary_key=True,
    )
    returned_on: Mapped[date] = mapped_column(primary_key=True)
    quantity: Mapped[int] = mapped_column()

    line: Mapped[LoanLine] = relationship(back_populates="returns")
