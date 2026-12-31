"""Schemas of the tournament report lot: tournament reports
(`docs/lots/13b-compte-rendu/plan.md`, A1, A3).

A report is generated in a fixed template from the tournament (P1, P2). This module
describes:

* the **snapshot** of a version (`ReportSnapshot`): everything the template displays,
  frozen by the server when it applies "Update the report" (P5, P6). It no longer
  depends on the database afterwards;
* the **request** carried by `tournament.update` (`TournamentReportRequest`): cut a
  version, set the inclusion of notes on opponents, or delete the report. It goes
  through the existing operation rather than through two new `/sync` types, which
  would have forced recreating the journal (amendment of A1);
* the owner's reads, and the public read by token (P8, P9), never with a `?v=<n>`
  address: a version is read by a separate path.

This module does not import `app.schemas.play`, which imports it in turn.
"""

from datetime import date, datetime
from typing import Literal

from pydantic import Field, model_validator

from app.models.enums import (
    DeckArchetype,
    DeckPolicy,
    EventTier,
    FinalDeckRule,
    RoundType,
    TournamentFormat,
)
from app.schemas.base import ReadModel, WriteModel
from app.schemas.catalog import CardSearchItem

REPORT_FORMAT_VERSION = 1
"""Shape of the snapshot. A new shape does not rewrite the old versions: the client
template can read all published shapes (A3).
"""


# --------------------------------------------------------------------------
# Snapshot of a version
# --------------------------------------------------------------------------


class ReportVenue(ReadModel):
    """The tournament venue: name and city, never its notes (P4)."""

    name: str
    city: str | None = None


class ReportTournament(ReadModel):
    """The tournament, as the template displays it in the header (P3)."""

    name: str
    start_date: date
    end_date: date | None = None
    venue: ReportVenue | None = None
    deck_policy: DeckPolicy
    format: TournamentFormat
    event_tier: EventTier
    final_deck_rule: FinalDeckRule | None = None
    round_count: int | None = None
    player_count: int | None = None
    my_ranking: int | None = None
    notes: str | None = None


class ReportSummary(ReadModel):
    """My record, that of `TournamentRead.my_summary` at the time of the version."""

    preliminary_game_wins: int
    preliminary_victory_points: float
    rounds_played: int
    final_victory_points: float | None = None
    final_game_win: bool | None = None


class ReportDeckCard(ReadModel):
    """A card of a played list, with its total quantity."""

    card_id: int
    quantity: int


class ReportDeck(ReadModel):
    """One of my decks played in the tournament, with the list the version shows (the
    Lot 8 version it has in this tournament), copied. Name without discriminator, as
    on a public page of Lot 13.
    """

    deck_id: int
    name: str
    archetype: DeckArchetype | None = None
    version_number: int | None = Field(
        default=None,
        description="Number of the version played (Lot 8); null if none is frozen.",
    )
    cards: list[ReportDeckCard] = []


class ReportSeat(ReadModel):
    """A line of the table of a round, in seat order.

    My line carries `is_me`, the deck I play (`deck_id`, which refers to
    `ReportSnapshot.decks`), my VPs and my GW. An opponent line carries its name
    (null for an unnamed player) and its deck: one of my lent decks (`deck_name`,
    `deck_archetype`) or an opponent's deck (`clan_name`, `deck_archetype`,
    `deck_name`). Its notes are only there if the report includes them (P4); mine,
    only if it includes my table notes (A8 of v1.2.2, box ticked by default).
    """

    seat: int | None = None
    is_me: bool
    player_name: str | None = None
    deck_id: int | None = None
    deck_name: str | None = None
    deck_archetype: DeckArchetype | None = None
    clan_name: str | None = None
    victory_points: float | None = None
    game_win: bool | None = None
    notes: str | None = None


class ReportRound(ReadModel):
    """A preliminary round or the final: its table and its notes."""

    round_type: RoundType
    round_number: int | None = None
    played_at: datetime
    player_count: int
    notes: str | None = None
    seats: list[ReportSeat] = []


class ReportSnapshot(ReadModel):
    """Everything a version of the report shows (P3, P6, A3)."""

    format_version: int = Field(description="Shape of the snapshot (1).")
    tournament: ReportTournament
    summary: ReportSummary
    decks: list[ReportDeck] = Field(
        default=[],
        description="My decks played, in the order of their first round.",
    )
    rounds: list[ReportRound] = Field(
        default=[],
        description="The rounds in order, the final last.",
    )
    my_display_name: str | None = Field(
        default=None,
        description=(
            "Display name of the author at the time of the version (v1.2.2, A11), "
            "null if they had none: my line carries it, failing that `@username`. "
            "Absent from a version frozen before v1.2.2, which reads as null; "
            "omitted from the canonical text when null, so that an account without a "
            "name causes no version to be cut."
        ),
    )


# --------------------------------------------------------------------------
# Request carried by `tournament.update`
# --------------------------------------------------------------------------


class TournamentReportRequest(WriteModel):
    """`report` field of `TournamentUpdate`: what the report must do.

    `update` ("Update the report") creates the report if it does not exist, applies
    `include_opponent_notes` and `include_my_notes` if provided, then cuts a version
    if the snapshot differs from the last one (P5). `delete` deletes the report, its
    versions and its link (P10). Both apply after the other fields of the same write.
    """

    action: Literal["update", "delete"]
    include_opponent_notes: bool | None = Field(
        default=None,
        description=(
            "Include the notes on opponents (P4), with `update` only; "
            "omitted, the setting does not change (false at creation)."
        ),
    )
    include_my_notes: bool | None = Field(
        default=None,
        description=(
            "Include my table notes, those of my line (v1.2.2, A8), with "
            "`update` only; omitted, the setting does not change (true at "
            "creation)."
        ),
    )

    @model_validator(mode="after")
    def _notes_only_with_update(self) -> TournamentReportRequest:
        if self.action == "delete":
            for name in ("include_opponent_notes", "include_my_notes"):
                if getattr(self, name) is not None:
                    raise ValueError(f"{name} is only valid with action=update.")
        return self


# --------------------------------------------------------------------------
# Owner's reads
# --------------------------------------------------------------------------


class TournamentReportVersionSummary(ReadModel):
    """A version, without its snapshot: number and date."""

    number: int
    created_at: datetime


class TournamentReportRead(ReadModel):
    """The report of a tournament: settings, link and versions."""

    tournament_id: int
    include_opponent_notes: bool
    include_my_notes: bool = Field(
        description="My table notes enter the report (v1.2.2, A8)."
    )
    show_previous_versions: bool = Field(
        description="Earlier versions can be read through the public link (P9)."
    )
    token: str | None = Field(
        default=None,
        description=(
            "Token of the public link (`#/compte-rendu/<token>`), null as long as the "
            "report is not shared or after a purge."
        ),
    )
    created_at: datetime
    versions: list[TournamentReportVersionSummary] = Field(
        default=[], description="The versions, by increasing number."
    )


class TournamentReportVersionRead(ReadModel):
    """A version and its snapshot."""

    number: int
    created_at: datetime
    snapshot: ReportSnapshot


class TournamentReportSettings(WriteModel):
    """Body of `PATCH /tournois/{id}/compte-rendu`: online settings (P7)."""

    show_previous_versions: bool


class MyTournamentReportRead(ReadModel):
    """A report of the account, for the Account screen ("Shares")."""

    tournament_id: int
    tournament_name: str
    start_date: date
    token: str | None = None
    latest_number: int | None = None


# --------------------------------------------------------------------------
# Public read
# --------------------------------------------------------------------------


class PublicTournamentReportRead(ReadModel):
    """A version of a report read through its link, without a session (P8, P9).

    `versions` lists the versions readable through the link: all of them if the owner
    allows it, otherwise the last only. `cards` carries the facts of the cards of the
    played lists, in the shape of `GET /cartes`.
    """

    author: str
    number: int
    created_at: datetime
    latest_number: int
    versions: list[TournamentReportVersionSummary] = []
    snapshot: ReportSnapshot
    cards: list[CardSearchItem] = []
