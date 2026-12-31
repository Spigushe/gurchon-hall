"""Schemas of players, games, tournaments and participations (Lot 7, Lot 8).

Note on incoming date-times: `played_at` requires an instant **with a time zone** and
converts it to UTC. A game entered offline at 8 pm in Paris and synchronised the next
day from another time zone must designate the same instant as when it was entered;
without a time zone, "20:00" is ambiguous and the Lot 3 sync queue has no way to
decide. Storage is naive UTC (see `app.models.types.UtcDateTime`).

`AwareDateTime`, which carries this rule, used to live here; it moved to
`app.schemas.base` in Lot 3, the sync queue needing it for `recorded_at`
(`app.schemas.sync`): two families of payloads, a single place where the rule is
written.

**Designations rather than identifiers.** Writes designate the venue, the tournament,
each player and each deck by a reference (`app.schemas.refs`): the server identifier,
or the client reference of an object created offline. The `/sync` operations reuse
these payloads as they are (Lot 3 principle), and a game entered at the club almost
always designates a venue, a tournament or an opponent created the same evening,
without network. Reads return identifiers.

An **online** write designates by identifier only: a `client_ref` is refused there
(422, service check). The client writes only through the queue (CLAUDE.md §10), and
only `/sync` knows the references it created.

**The schema checks the shape, the service the rules.** The schemas only carry field
bounds and the "exactly one designation" rule of references. All the game and
tournament rules (pure functions of `app.services.vtes_rules`) apply in the service,
at creation as at change. This is not only a matter of place: through `/sync`, a
schema that refuses fails the **whole batch** with 422, with no verdict, whereas a
service refusal is the `invalid` verdict of a single operation, with its message,
which the Synchronisation screen can fix (decision of 2026-10-29, after the review of
step A2).

**Lot 8.** A table line carries the frozen version of the deck it plays
(`deck_version_id`, `deck_version_number`), set by the server and never written by
the client; an opponent line may describe its deck (main clan, archetype, name) and
designate no player (P5, P6); a tournament says the version of each deck played and
the game that froze it (A9).
"""

from datetime import date, datetime

from pydantic import Field, model_validator

from app.models.enums import (
    DeckArchetype,
    DeckPolicy,
    EventTier,
    FinalDeckRule,
    RoundType,
    TournamentFormat,
)
from app.schemas.base import (
    MAX_DB_INT,
    UNSET,
    AwareDateTime,
    ReadModel,
    RequiredText,
    WriteModel,
)
from app.schemas.refs import DeckRef, ParticipantRef, TournamentRef, VenueRef
from app.schemas.report import TournamentReportRead, TournamentReportRequest
from app.services.vtes_rules import VP_STEP

MAX_TABLE_SIZE = 6
"""Largest table the tool accepts. An entry bound, not a VEKN rule (a tournament table
has 4 or 5 players): it refuses a typo, a 42 instead of a 4, and bounds seats, VPs
and table lines at the same time.
"""



# --------------------------------------------------------------------------
# Joueurs
# --------------------------------------------------------------------------


class PlayerRead(ReadModel):
    """A player: the account's "Moi", or a named opponent."""

    id: int
    name: str
    is_me: bool = Field(
        description=(
            "True only for the player who is the user. Created by the server, "
            "it is neither created nor deleted through the API."
        )
    )
    game_count: int = Field(
        description=(
            "Games where this player sits at the table, computed by the server. An "
            "opponent who sits at a table is not deleted."
        )
    )
    loan_count: int = Field(
        default=0,
        description=(
            "Loans, ongoing or returned, made to or by this player (Lot 14b), "
            "computed by the server. A player with a loan is not deleted."
        ),
    )


class PlayerCreate(WriteModel):
    """Creation of an opponent. "Moi" already exists (A1)."""

    name: RequiredText = Field(max_length=80)


class PlayerUpdate(WriteModel):
    """Renaming a player, "Moi" included. The name is optional but not nullable: the
    column is NOT NULL, so optional does not mean "clearable".
    """

    name: RequiredText = Field(default=UNSET, max_length=80)


# --------------------------------------------------------------------------
# Participations: a line of the table
# --------------------------------------------------------------------------


_VERSION_ID_DESCRIPTION = (
    "Frozen version of the deck played (`GET /decks/{id}/versions`), set by the "
    "server; null without a deck, or as long as the game is not frozen."
)
_VERSION_NUMBER_DESCRIPTION = "Number of this version within its deck (\"v3\")."
_OPPONENT_DECK_NAME_DESCRIPTION = (
    "Name of an opponent's deck, kept for the record; enters no analysis "
    "axis. Only on an opponent line that does not play one of my "
    "decks."
)
_OPPONENT_ARCHETYPE_DESCRIPTION = (
    "Archetype of an opponent's deck, among the six. Same conditions as the "
    "opponent deck name."
)
_OPPONENT_CLAN_DESCRIPTION = (
    "Main clan of an opponent's deck, among the clans of the catalogue. "
    "Same conditions as the opponent deck name."
)


class ParticipationSummary(ReadModel):
    """My line of a game, in summary: what a list displays."""

    deck_id: int | None = None
    deck_version_id: int | None = Field(
        default=None, description=_VERSION_ID_DESCRIPTION
    )
    deck_version_number: int | None = Field(
        default=None, description=_VERSION_NUMBER_DESCRIPTION
    )
    seat: int | None = None
    victory_points: float | None = None
    game_win: bool | None = None


class ParticipationRead(ReadModel):
    """The place of a player in a game.

    Only my line carries a result (VP, GW): the performance of the players met is not
    tracked (A13). An opponent line may carry one of my decks, lent for the game
    (P4), or the description of the opponent's deck (Lot 8, P5), and may designate no
    player (P6).
    """

    id: int
    game_id: int
    player_id: int | None = Field(
        default=None,
        description="Player of the line; null for an unnamed opponent.",
    )
    is_me: bool = Field(description=(
        "True for my line, the only one to carry VP and "
        "GW."
    ))
    deck_id: int | None = None
    deck_version_id: int | None = Field(
        default=None, description=_VERSION_ID_DESCRIPTION
    )
    deck_version_number: int | None = Field(
        default=None, description=_VERSION_NUMBER_DESCRIPTION
    )
    seat: int | None = Field(
        default=None,
        description="Seat at the table, 1 = first player.",
    )
    victory_points: float | None = Field(
        default=None,
        description=(
            "My VPs, in half points; always null on an opponent line."
        ),
    )
    game_win: bool | None = Field(
        default=None,
        description="My Game Win; always null on an opponent line.",
    )
    opponent_deck_name: str | None = Field(
        default=None, description=_OPPONENT_DECK_NAME_DESCRIPTION
    )
    opponent_deck_archetype: DeckArchetype | None = Field(
        default=None, description=_OPPONENT_ARCHETYPE_DESCRIPTION
    )
    opponent_clan_id: int | None = Field(
        default=None, description=_OPPONENT_CLAN_DESCRIPTION
    )
    notes: str | None = None


class ParticipationCreate(WriteModel):
    """A table line, in a game entered or replaced as a block.

    `player` designates the player: `{"me": true}`, an opponent by `player_id`, or,
    through `/sync`, an opponent created offline by `client_ref`. Omitted, the line
    is that of an unnamed opponent (Lot 8, P6), which must then carry a seat or a
    deck. `deck` is my deck on my line, a lent deck on an opponent's (P4).
    `victory_points` and `game_win` are only accepted on my line (A13); left empty,
    the GW is set by the server when it is certain (A4). The three `opponent_*`
    fields are only accepted on an opponent line without a lent deck (P5). Table
    (exactly one "Moi" line, distinct players and seats), bounds relative to the
    table, GW and opponent fields: checks of the service, after resolving the players
    (`vtes_rules.table_issues`).

    No deck version: the server freezes it itself (Lot 8, P3).
    """

    player: ParticipantRef | None = Field(
        default=None,
        description="Player of the line; omit for an unnamed opponent.",
    )
    deck: DeckRef | None = None
    seat: int | None = Field(default=None, ge=1, le=MAX_TABLE_SIZE)
    victory_points: float | None = Field(
        default=None, ge=0, le=MAX_TABLE_SIZE, multiple_of=VP_STEP
    )
    game_win: bool | None = None
    opponent_deck_name: str | None = Field(
        default=None, max_length=120, description=_OPPONENT_DECK_NAME_DESCRIPTION
    )
    opponent_deck_archetype: DeckArchetype | None = Field(
        default=None, description=_OPPONENT_ARCHETYPE_DESCRIPTION
    )
    opponent_clan_id: int | None = Field(
        default=None, ge=1, le=MAX_DB_INT, description=_OPPONENT_CLAN_DESCRIPTION
    )
    notes: str | None = None


TableLines = list[ParticipationCreate]

_TABLE_FIELD = {
    "min_length": 1,
    "max_length": MAX_TABLE_SIZE,
    "description": (
        "The whole table, my line included (exactly one). Opponents "
        "are optional: a table can be reduced to my participation alone."
    ),
}


class GameTableReplace(WriteModel):
    """Replacement of a game's table (`PUT /parties/{id}/participations`).

    The table is replaced as a block, never line by line (A3): it is the only way to
    check the rules that bear on the whole table without a false intermediate state.
    """

    participations: TableLines = Field(**_TABLE_FIELD)


# --------------------------------------------------------------------------
# Parties
# --------------------------------------------------------------------------


class GameRead(ReadModel):
    """A game, as a list displays it: my line in summary and the tournament name, to
    read a list without one call per game.
    """

    id: int
    played_at: datetime
    venue_id: int | None = None
    tournament_id: int | None = None
    tournament_name: str | None = None
    round_number: int | None = None
    round_type: RoundType
    player_count: int
    me: ParticipationSummary = Field(description="My line of the table, in summary.")
    notes: str | None = None
    created_at: datetime
    updated_at: datetime


class GameDetailRead(GameRead):
    """A game with the complete table."""

    participations: list[ParticipationRead] = []


class PlayedDecklistLine(WriteModel):
    """A card of the played list and its total quantity (Lot 20, P11), in the shape of
    versions: neither language, set nor proxy.
    """

    card_id: int = Field(ge=1, le=MAX_DB_INT)
    quantity: int = Field(ge=1, le=MAX_DB_INT)


class GameCreate(WriteModel):
    """Creation of a game, table included.

    At the club, a game is entered in one go, often offline, and the sync queue has
    every interest in replaying a single operation rather than six. A game outside a
    tournament is casual; a tournament game is a numbered preliminary or a final (A6,
    service check).
    """

    played_at: AwareDateTime = Field(
        description="Instant of the game, time zone required, normalised to UTC.",
    )
    venue: VenueRef | None = None
    tournament: TournamentRef | None = None
    round_number: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    round_type: RoundType = RoundType.CASUAL
    player_count: int = Field(
        ge=2,
        le=MAX_TABLE_SIZE,
        description="Players at the table: 4 or 5 in a tournament, 2 to 6 accepted.",
    )
    notes: str | None = None
    participations: TableLines = Field(**_TABLE_FIELD)
    played_decklist: list[PlayedDecklistLine] | None = Field(
        default=None,
        min_length=1,
        description=(
            "List actually played with the deck of my line, each card only "
            "once (Lot 20). The server compares it to the versions of the deck and "
            "reuses or creates the matching version, unless the tournament already "
            "has one for this deck: that one prevails. Omitted or null, the "
            "current list of the deck is frozen. 422 if my line has no deck, 404 "
            "for an unknown card."
        ),
    )

    @model_validator(mode="after")
    def _distinct_played_cards(self) -> GameCreate:
        cards = [line.card_id for line in self.played_decklist or []]
        if len(cards) != len(set(cards)):
            raise ValueError(
                "played_decklist repeats a card: add its quantities "
                "on a single line."
            )
        return self


class GameUpdate(WriteModel):
    """Change of a game, outside the table (`PUT …/participations` for that).

    `played_at`, `round_type` and `player_count` are optional but not nullable;
    venue, tournament, round and notes can be reset to `null`. Tournament and round
    are checked on the merged state, in the service.

    `refreeze_decklists` (Lot 8, P3) freezes the decks of the table again on their
    current list: for a casual game, this game only; for a tournament game, all the
    games of the tournament played with each of these decks, the version of a deck in
    a tournament being unique.
    """

    played_at: AwareDateTime = UNSET
    venue: VenueRef | None = None
    tournament: TournamentRef | None = None
    round_number: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    round_type: RoundType = UNSET
    player_count: int = Field(default=UNSET, ge=2, le=MAX_TABLE_SIZE)
    notes: str | None = None
    refreeze_decklists: bool = Field(
        default=False,
        description=(
            "Freezes the decks of the table again on their current list (\"Freeze "
            "on the current list\"). In a tournament, applies to all the "
            "games of the tournament played with these decks. False by default: a "
            "change that does not change the deck of a line keeps its version."
        ),
    )


# --------------------------------------------------------------------------
# Tournois
# --------------------------------------------------------------------------


class TournamentSummary(ReadModel):
    """My record of a tournament (A12), computed by the server.

    GW then VP of the preliminaries, in the order of the VEKN standings reduced to
    their first two criteria (no tournament points, P7); then the number of rounds
    played and the final. VPs not entered count as 0.
    """

    preliminary_game_wins: int
    preliminary_victory_points: float
    rounds_played: int = Field(description="Preliminary rounds played.")
    final_victory_points: float | None = Field(
        default=None, description="My VPs in the final; null without a final."
    )
    final_game_win: bool | None = Field(
        default=None, description="My GW in the final; null without a final."
    )


class TournamentRead(ReadModel):
    """A tournament and my record."""

    id: int
    name: str
    start_date: date
    end_date: date | None = None
    venue_id: int | None = None
    deck_policy: DeckPolicy = Field(
        description=(
            "Single-deck: the same deck on all my rounds, final included. "
            "Multi: deck free per round."
        )
    )
    format: TournamentFormat
    event_tier: EventTier = Field(
        description=(
            "Level of the tournament. Multi-deck is forbidden in a national "
            "championship, a Grand Prix and a continental championship."
        )
    )
    final_deck_rule: FinalDeckRule | None = Field(
        default=None,
        description=(
            "Final deck rule announced by the organiser, in multi-deck "
            "only; null as long as it is not known."
        ),
    )
    round_count: int | None = None
    player_count: int | None = Field(
        default=None,
        description="Number of players of the tournament, often unknown on arrival.",
    )
    my_ranking: int | None = None
    my_summary: TournamentSummary
    notes: str | None = None
    created_at: datetime
    updated_at: datetime


class TournamentDeckVersionRead(ReadModel):
    """The version of a deck in a tournament, and the game that froze it (A9).

    In a tournament, a deck has only one version: the list frozen at the first game
    where it was played, or at the last "Freeze on the current list".
    """

    deck_id: int
    deck_version_id: int
    deck_version_number: int = Field(description=_VERSION_NUMBER_DESCRIPTION)
    frozen_by_game_id: int = Field(
        description=(
            "Game the list is attached to (\"frozen at round 2\"): the "
            "first one frozen, not necessarily the smallest round; it moves to the "
            "next game of the tournament with this deck when that one is deleted or "
            "no longer plays it, and a refreeze replaces it with the refrozen game."
        )
    )


class TournamentDetailRead(TournamentRead):
    """A tournament, my games in round order (final last), the decks admitted to the
    final and the version of each deck played.
    """

    games: list[GameRead] = []
    admissible_final_decks: list[int] | None = Field(
        default=None,
        description=(
            "Decks my final may play, in multi-deck according to the announced "
            "rule; null when nothing can be checked (single-deck, unknown "
            "rule, no preliminary played with a deck)."
        ),
    )
    deck_versions: list[TournamentDeckVersionRead] = Field(
        default=[],
        description=(
            "One line per deck played in the tournament, lent ones included, with its "
            "version and the game that froze it."
        ),
    )
    report: TournamentReportRead | None = Field(
        default=None,
        description=(
            "The tournament report (tournament report lot), without the snapshots "
            "of its versions; null as long as none has been asked for."
        ),
    )



class TournamentCreate(WriteModel):
    """Creation of a tournament.

    Level and multi-deck, final rule, dates and standings are checked in the service
    (A11, A12), as for a change, which is additionally checked on the merged state
    and against the games.
    """

    name: RequiredText = Field(max_length=120)
    start_date: date
    end_date: date | None = None
    venue: VenueRef | None = None
    deck_policy: DeckPolicy = DeckPolicy.MONO
    format: TournamentFormat = TournamentFormat.CONSTRUCTED
    event_tier: EventTier = EventTier.STANDARD
    final_deck_rule: FinalDeckRule | None = None
    round_count: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    player_count: int | None = Field(default=None, ge=2, le=MAX_DB_INT)
    my_ranking: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    notes: str | None = None


class TournamentUpdate(WriteModel):
    """Partial change of a tournament.

    `name`, `start_date`, `deck_policy`, `format` and `event_tier` are optional but
    not nullable; end date, venue, final deck rule, number of rounds, number of
    players, standing and notes accept `null`.
    """

    name: RequiredText = Field(default=UNSET, max_length=120)
    start_date: date = UNSET
    end_date: date | None = None
    venue: VenueRef | None = None
    deck_policy: DeckPolicy = UNSET
    format: TournamentFormat = UNSET
    event_tier: EventTier = UNSET
    final_deck_rule: FinalDeckRule | None = None
    round_count: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    player_count: int | None = Field(default=None, ge=2, le=MAX_DB_INT)
    my_ranking: int | None = Field(default=None, ge=1, le=MAX_DB_INT)
    notes: str | None = None
    report: TournamentReportRequest | None = Field(
        default=None,
        description=(
            "Tournament report: `update` cuts a version if something "
            "has changed (\"Update the report\"), `delete` deletes it. "
            "Applied after the other fields. Omitted, nothing changes."
        ),
    )
