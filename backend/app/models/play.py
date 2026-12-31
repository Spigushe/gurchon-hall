"""Play: players, games, tournaments, participations.

Deliberately narrow scope on the opponents' side
(`docs/lots/00-02-socle/decisions.md` (decision 3)): **my** games and **my** results
are tracked, VP and GW only (Lot 7, P7: neither tournament points nor table place).
`Player` mostly serves to identify "Moi" and, if needed, to put a name on a seat;
opponents' results are not modelled. An opponent's `Participation` therefore stays
without VP or GW, which the service enforces (Lot 7, A13); it may carry one of **my**
decks, lent for the game (P4), or, since Lot 8, a description of the opponent's deck
(main clan, archetype, name), and may even designate no player of the address book
(P6: "unnamed player").

**Played versions (Lot 8).** Any row that designates a deck points to the frozen
version of that deck (`deck_version_id`). In a tournament, a deck has only one
version, frozen at its first game: `TournamentDeckVersion` carries it, with the game
that froze it (A9).

**"Moi" always exists (Lot 7, A1).** An account has exactly one `is_me` player,
created by the server: by revision R10 for earlier accounts, at sign-up for later
ones.

**Owner (Lot 6, decision D7).** All four tables carry a `user_id` from now on,
although they are still empty and without routes: Lot 7 will have no ownership
migration to write. Opponents remain names private to the account. The links between
these tables go through **composite** foreign keys (`(x_id, user_id)` to `(id,
user_id)`): the database refuses that a game point to the tournament or venue of
another account, or that a participation point to its game, player or deck. A null
`x_id` column disables the check (SQLite's `MATCH SIMPLE`): this is intended for a
casual game without tournament or venue, or an opponent without a deck.

The corresponding ORM relationships only copy `x_id`: the condition on `user_id`
appears in their join but is not "foreign" there. Without that, two relationships of
one table (game → tournament, game → venue) would each claim to write `user_id`,
which SQLAlchemy reports as a conflict. The account is set by the service, once, on
each row.
"""

from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import NEVER_REUSE_IDS, Base, TimestampMixin
from app.models.collection import Deck, DeckVersion
from app.models.enums import (
    DeckArchetype,
    DeckPolicy,
    EventTier,
    FinalDeckRule,
    RoundType,
    TournamentFormat,
    enum_column,
)
from app.models.reference import Clan, Venue
from app.models.types import UtcDateTime

# Condition of the partial index "a single Moi per account". `is_me = 1` is the SQLite
# spelling of a true boolean; Postgres would refuse to compare a boolean to an integer,
# hence its own variant.
_IS_ME = text("is_me = 1")
_IS_ME_POSTGRES = text("is_me")

# Conditions of the partial indexes of `game` (Lot 7, A6): one preliminary per round
# number, one final per tournament. Same text for both engines.
_PRELIMINARY = text("round_type = 'preliminary'")
_FINAL = text("round_type = 'final'")


class Player(Base):
    """A player. At least "Moi" (`is_me = True`), one per account."""

    __tablename__ = "player"
    __table_args__ = (
        # A single "Moi" **per account**. Partial unique index on `user_id`: rows with
        # `is_me = False` are not constrained.
        Index(
            "ux_player_is_me",
            "user_id",
            unique=True,
            sqlite_where=_IS_ME,
            postgresql_where=_IS_ME_POSTGRES,
        ),
        UniqueConstraint("user_id", "name"),
        # Target of the composite key of `participation`.
        UniqueConstraint("id", "user_id"),
        # Identifier never reassigned after a deletion (Lot 7, R11).
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"))
    name: Mapped[str] = mapped_column(String(80))
    is_me: Mapped[bool] = mapped_column(default=False)


class Tournament(Base, TimestampMixin):
    """A tournament: consecutive games, possibly a final.

    Level and final deck rule (Lot 7, A11): the two cross constraints below only
    concern the row, and the database holds them. The check of the decks played spans
    several games and stays in the service.
    """

    __tablename__ = "tournament"
    __table_args__ = (
        CheckConstraint("round_count >= 1", name="round_count_positive"),
        CheckConstraint("my_ranking >= 1", name="my_ranking_positive"),
        CheckConstraint("player_count >= 2", name="player_count_minimum"),
        # The final deck rule only makes sense in multi-deck.
        CheckConstraint(
            "deck_policy = 'multi' OR final_deck_rule IS NULL",
            name="final_deck_rule_only_multi",
        ),
        # Multi-deck forbidden outside a standard tournament (VEKN 3.1.5).
        CheckConstraint(
            "deck_policy = 'mono' OR event_tier = 'standard'",
            name="multi_only_standard_tier",
        ),
        ForeignKeyConstraint(["venue_id", "user_id"], ["venue.id", "venue.user_id"]),
        # Target of the composite key of `game`.
        UniqueConstraint("id", "user_id"),
        # Identifier never reassigned after a deletion (Lot 7, R11).
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    start_date: Mapped[date] = mapped_column()
    end_date: Mapped[date | None] = mapped_column()
    venue_id: Mapped[int | None] = mapped_column()
    deck_policy: Mapped[DeckPolicy] = mapped_column(
        enum_column(DeckPolicy, "deck_policy"),
        default=DeckPolicy.MONO,
    )
    format: Mapped[TournamentFormat] = mapped_column(
        enum_column(TournamentFormat, "tournament_format"),
        default=TournamentFormat.CONSTRUCTED,
    )
    # Database-side default too, like `deck.proxy_allowed`: an insert that ignores the
    # level (raw SQL, tool) gets the standard tournament.
    event_tier: Mapped[EventTier] = mapped_column(
        enum_column(EventTier, "event_tier"),
        default=EventTier.STANDARD,
        server_default=EventTier.STANDARD.value,
    )
    final_deck_rule: Mapped[FinalDeckRule | None] = mapped_column(
        enum_column(FinalDeckRule, "final_deck_rule")
    )
    round_count: Mapped[int | None] = mapped_column()
    player_count: Mapped[int | None] = mapped_column()
    """Number of entrants (Lot 7, P6): often unknown on arrival, hence nullable; upper
    bound of the entered standing.
    """
    my_ranking: Mapped[int | None] = mapped_column()
    notes: Mapped[str | None] = mapped_column(Text())

    venue: Mapped[Venue | None] = relationship(
        primaryjoin=(
            "and_(Tournament.venue_id == Venue.id, Tournament.user_id == Venue.user_id)"
        ),
        foreign_keys="Tournament.venue_id",
    )
    # `passive_deletes="all"`: deleting a tournament that contains games must fail, not
    # silently detach the games. Without this option, the ORM would try to set
    # `game.tournament_id` to NULL, and a game would lose its round and standing without
    # anyone asking. The database already refuses (no ON DELETE); the ORM falls in line.
    games: Mapped[list[Game]] = relationship(
        back_populates="tournament",
        passive_deletes="all",
        primaryjoin=(
            "and_(Tournament.id == Game.tournament_id, "
            "Tournament.user_id == Game.user_id)"
        ),
        foreign_keys="Game.tournament_id",
    )


class Game(Base, TimestampMixin):
    """A game, in a tournament (`tournament_id` set) or casual."""

    __tablename__ = "game"
    __table_args__ = (
        # Deliberately wide: 4 to 5 players is the standard (§5), not a schema
        # constraint. Only the absurd is refused.
        CheckConstraint("player_count >= 2", name="player_count_minimum"),
        CheckConstraint("round_number >= 1", name="round_number_positive"),
        # Tournament and round go together (Lot 7, A6): a casual game has no tournament,
        # a tournament game is a preliminary or the final, and only a preliminary
        # carries a round number.
        CheckConstraint(
            "(round_type = 'casual') = (tournament_id IS NULL)",
            name="casual_iff_no_tournament",
        ),
        CheckConstraint(
            "(round_type = 'preliminary') = (round_number IS NOT NULL)",
            name="round_number_iff_preliminary",
        ),
        Index(
            "ux_game_preliminary_round",
            "user_id",
            "tournament_id",
            "round_number",
            unique=True,
            sqlite_where=_PRELIMINARY,
            postgresql_where=_PRELIMINARY,
        ),
        Index(
            "ux_game_final",
            "user_id",
            "tournament_id",
            unique=True,
            sqlite_where=_FINAL,
            postgresql_where=_FINAL,
        ),
        ForeignKeyConstraint(["venue_id", "user_id"], ["venue.id", "venue.user_id"]),
        ForeignKeyConstraint(
            ["tournament_id", "user_id"],
            ["tournament.id", "tournament.user_id"],
        ),
        # Target of the composite key of `participation`.
        UniqueConstraint("id", "user_id"),
        # Identifier never reassigned after a deletion (Lot 7, R11).
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"), index=True)
    # Naive UTC, like every date-time of the model: an *aware* instant is converted on
    # write (see `app.models.types.UtcDateTime`).
    played_at: Mapped[datetime] = mapped_column(UtcDateTime())
    venue_id: Mapped[int | None] = mapped_column()
    tournament_id: Mapped[int | None] = mapped_column(index=True)
    round_number: Mapped[int | None] = mapped_column()
    round_type: Mapped[RoundType] = mapped_column(
        enum_column(RoundType, "round_type"),
        default=RoundType.CASUAL,
    )
    player_count: Mapped[int] = mapped_column()
    notes: Mapped[str | None] = mapped_column(Text())

    venue: Mapped[Venue | None] = relationship(
        primaryjoin="and_(Game.venue_id == Venue.id, Game.user_id == Venue.user_id)",
        foreign_keys="Game.venue_id",
    )
    # `lazy="joined"`: `GameRead.tournament_name` reads the tournament of each game of a
    # list; without a join, one query per game (Lot 7, B2).
    tournament: Mapped[Tournament | None] = relationship(
        back_populates="games",
        primaryjoin=(
            "and_(Game.tournament_id == Tournament.id, "
            "Game.user_id == Tournament.user_id)"
        ),
        foreign_keys="Game.tournament_id",
        lazy="joined",
    )
    participations: Mapped[list[Participation]] = relationship(
        back_populates="game",
        cascade="all, delete-orphan",
        primaryjoin=(
            "and_(Game.id == Participation.game_id, "
            "Game.user_id == Participation.user_id)"
        ),
        foreign_keys="Participation.game_id",
    )

    # Derived reads for `GameRead` (Lot 7): navigation only, no computation. The service
    # loads `participations`, their players and the tournament ahead, otherwise a list
    # would make one query per game.

    @property
    def me(self) -> Participation | None:
        """My line of the table; a game always has one (A2)."""
        return next((p for p in self.participations if p.is_me), None)

    @property
    def tournament_name(self) -> str | None:
        return self.tournament.name if self.tournament is not None else None


class Participation(Base):
    """The place and result of a player in a game.

    `victory_points` is a float: the §5 scale grants half points (0.5 VP per survivor
    at the end of the game or on withdrawal). `game_win` is declared by the player
    and stored: without the opponents' VPs, the server can only deduce it when it is
    certain (more than half of the VPs the table can distribute and at least 2,
    CLAUDE.md §5). These checks, like the absence of VP and GW on an opponent's line,
    are service rules (Lot 7, A4 and A13).

    **Lot 8.** `deck_version_id` designates the frozen list of the deck played; the
    composite key (`deck_version_id`, `deck_id`, `user_id`) guarantees it is a
    version **of this deck** and of this account, and the CHECK
    `version_requires_deck` covers the case where `deck_id` is null, which `MATCH
    SIMPLE` would let through. The three `opponent_*` fields describe an opponent's
    deck (P5); `player_id` becomes optional (P6). Left to the service, like A13:
    opponent fields refused on my line and on a line that plays one of my lent decks,
    a line without a player carries a seat or a deck, exactly one "Moi" line per
    game. The uniqueness (`game_id`, `player_id`) holds with several lines without a
    player: SQLite does not compare NULLs with one another.
    """

    __tablename__ = "participation"
    __table_args__ = (
        UniqueConstraint("game_id", "player_id"),
        UniqueConstraint("game_id", "seat"),
        CheckConstraint("victory_points >= 0", name="victory_points_positive"),
        CheckConstraint("seat >= 1", name="seat_positive"),
        CheckConstraint(
            "deck_version_id IS NULL OR deck_id IS NOT NULL",
            name="version_requires_deck",
        ),
        ForeignKeyConstraint(
            ["game_id", "user_id"],
            ["game.id", "game.user_id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(["player_id", "user_id"], ["player.id", "player.user_id"]),
        ForeignKeyConstraint(["deck_id", "user_id"], ["deck.id", "deck.user_id"]),
        ForeignKeyConstraint(
            ["deck_version_id", "deck_id", "user_id"],
            ["deck_version.id", "deck_version.deck_id", "deck_version.user_id"],
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"))
    game_id: Mapped[int] = mapped_column()
    # Null for an opponent whose name is unknown (Lot 8, P6).
    player_id: Mapped[int | None] = mapped_column()
    deck_id: Mapped[int | None] = mapped_column(index=True)
    deck_version_id: Mapped[int | None] = mapped_column()
    seat: Mapped[int | None] = mapped_column()
    victory_points: Mapped[float | None] = mapped_column(Float())
    game_win: Mapped[bool | None] = mapped_column()
    # An opponent's deck (Lot 8, P5): the name is kept for the record and enters no
    # analysis axis; main clan and archetype do.
    opponent_deck_name: Mapped[str | None] = mapped_column(String(120))
    opponent_deck_archetype: Mapped[DeckArchetype | None] = mapped_column(
        enum_column(DeckArchetype, "deck_archetype")
    )
    opponent_clan_id: Mapped[int | None] = mapped_column(ForeignKey("clan.id"))
    notes: Mapped[str | None] = mapped_column(Text())

    game: Mapped[Game] = relationship(
        back_populates="participations",
        primaryjoin=(
            "and_(Participation.game_id == Game.id, "
            "Participation.user_id == Game.user_id)"
        ),
        foreign_keys="Participation.game_id",
    )
    # `lazy="joined"`: `is_me` and `Game.me` read the player of each line.
    player: Mapped[Player | None] = relationship(
        primaryjoin=(
            "and_(Participation.player_id == Player.id, "
            "Participation.user_id == Player.user_id)"
        ),
        foreign_keys="Participation.player_id",
        lazy="joined",
    )
    deck: Mapped[Deck | None] = relationship(
        primaryjoin=(
            "and_(Participation.deck_id == Deck.id, "
            "Participation.user_id == Deck.user_id)"
        ),
        foreign_keys="Participation.deck_id",
    )
    # Read only: `deck_version_id` is set by the freezing service, and the version is
    # never written through the line that plays it. `lazy="joined"`:
    # `ParticipationSummary.deck_version_number` reads it for each game of a list.
    deck_version: Mapped[DeckVersion | None] = relationship(
        primaryjoin="Participation.deck_version_id == DeckVersion.id",
        foreign_keys="Participation.deck_version_id",
        viewonly=True,
        lazy="joined",
    )
    opponent_clan: Mapped[Clan | None] = relationship()

    @property
    def is_me(self) -> bool:
        """My line, the only one to carry VP and GW (A13); read for `ParticipationRead`.
        A line without a player (P6) is never mine.
        """
        return self.player is not None and self.player.is_me

    @property
    def deck_version_number(self) -> int | None:
        """Number of the version played ("v3"), read for `ParticipationRead`."""
        return self.deck_version.number if self.deck_version is not None else None


class TournamentDeckVersion(Base):
    """The version of a deck in a tournament, and the game that froze it (A9).

    P3 rule: in a tournament, the list frozen at the first game where a deck is
    played is the version of that deck for all the other games of the tournament,
    final included. The primary key (`tournament_id`, `deck_id`) holds it in the
    database: a single version per deck and per tournament. "First" means the first
    **frozen**, not the round with the smallest number, hence `frozen_by_game_id`,
    which the screen names ("frozen at round 2") and which nothing else would allow
    finding after a refreeze.

    Composite keys to the tournament, the version (which must be that of the deck,
    through `deck_id`) and the game, all of the same account. None cascades: deleting
    the game that froze is refused by the database as long as the row designates it,
    and it is up to the service to move it to the next game of the tournament with
    this deck, or to remove it if none remains.
    """

    __tablename__ = "tournament_deck_version"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tournament_id", "user_id"],
            ["tournament.id", "tournament.user_id"],
        ),
        ForeignKeyConstraint(
            ["deck_version_id", "deck_id", "user_id"],
            ["deck_version.id", "deck_version.deck_id", "deck_version.user_id"],
        ),
        ForeignKeyConstraint(
            ["frozen_by_game_id", "user_id"],
            ["game.id", "game.user_id"],
        ),
    )

    tournament_id: Mapped[int] = mapped_column(primary_key=True)
    deck_id: Mapped[int] = mapped_column(primary_key=True)
    # No simple foreign key: the composite ones imply them all.
    user_id: Mapped[int] = mapped_column()
    deck_version_id: Mapped[int] = mapped_column()
    # Indexed: deleting a game asks "which versions did it freeze?".
    frozen_by_game_id: Mapped[int] = mapped_column(index=True)

    deck_version: Mapped[DeckVersion] = relationship(
        primaryjoin="TournamentDeckVersion.deck_version_id == DeckVersion.id",
        foreign_keys="TournamentDeckVersion.deck_version_id",
        viewonly=True,
        lazy="joined",
    )
    frozen_by_game: Mapped[Game] = relationship(
        primaryjoin="TournamentDeckVersion.frozen_by_game_id == Game.id",
        foreign_keys="TournamentDeckVersion.frozen_by_game_id",
        viewonly=True,
    )

    @property
    def deck_version_number(self) -> int:
        """Number of the tournament's version, read for `TournamentDeckVersionRead`."""
        return self.deck_version.number
