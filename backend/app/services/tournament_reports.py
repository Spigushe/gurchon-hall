"""Tournament reports (Compte-rendu lot, `docs/lots/13b-compte-rendu/plan.md`).

One report per tournament, generated in a fixed template (P1, P2): this module knows no
text, only the **snapshot** of what the template displays.

* **Cut a version** (`apply_request`, P5): called by `tournaments.update_tournament`
  when the write carries `report`, hence also by `/sync` in the order of the queue. The
  snapshot is built from the database alone (`build_snapshot`); it becomes a new version
  if it differs, in canonical JSON, from the latest. Otherwise, nothing.
* **Public link** (P8): one token per report, in the format of Lot 13, created online
  once a version is cut, revoked by purge.
* **Public read** (P9): the latest version, or an earlier one if the owner allows it;
  the same 404 for everything else.

**Scope by account.** Every owner function takes `user_id`, without a default value; a
tournament of another account returns the 404 of an unknown identifier. Only the public
read does not take it.

This module does not import `app.services.tournaments`, which imports it.
"""

import json
from collections.abc import Callable

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import (
    Card,
    Deck,
    DeckVersion,
    Game,
    Participation,
    Tournament,
    TournamentDeckVersion,
    TournamentReport,
    TournamentReportVersion,
    UserAccount,
)
from app.models.base import utcnow
from app.models.enums import RoundType
from app.schemas.report import (
    REPORT_FORMAT_VERSION,
    MyTournamentReportRead,
    PublicTournamentReportRead,
    ReportDeck,
    ReportDeckCard,
    ReportRound,
    ReportSeat,
    ReportSnapshot,
    ReportSummary,
    ReportTournament,
    ReportVenue,
    TournamentReportRead,
    TournamentReportRequest,
    TournamentReportSettings,
    TournamentReportVersionRead,
    TournamentReportVersionSummary,
)
from app.services import catalog, vtes_rules
from app.services.errors import ConflictError, NotFoundError
from app.services.persistence import commit_or_conflict
from app.services.play_checks import load_rounds, split
from app.services.shares import SHARE_TOKEN_ATTEMPTS, pick_token

REPORT_NOT_FOUND = "Report not found."
"""Single message of the public read: unknown token, purged, or version the link does
not show are not told apart.
"""

type TokenPicker = Callable[[], str]


def _report_missing(tournament_id: int) -> NotFoundError:
    return NotFoundError(
        f"Report of tournament {tournament_id} not found.",
        code="report_not_found",
        tournament_id=tournament_id,
    )


def _load_tournament(db: Session, user_id: int, tournament_id: int) -> Tournament:
    tournament = db.scalar(
        select(Tournament).where(
            Tournament.id == tournament_id, Tournament.user_id == user_id
        )
    )
    if tournament is None:
        raise NotFoundError(
            f"Tournament {tournament_id} not found.",
            code="tournament_not_found",
            tournament_id=tournament_id,
        )
    return tournament


def find_report(
    db: Session, user_id: int, tournament_id: int
) -> TournamentReport | None:
    """The report of a tournament of the account, or nothing."""
    return db.scalar(
        select(TournamentReport)
        .where(
            TournamentReport.user_id == user_id,
            TournamentReport.tournament_id == tournament_id,
        )
        .options(selectinload(TournamentReport.versions))
        .execution_options(populate_existing=True)
    )


def _load_report(db: Session, user_id: int, tournament_id: int) -> TournamentReport:
    _load_tournament(db, user_id, tournament_id)
    report = find_report(db, user_id, tournament_id)
    if report is None:
        raise _report_missing(tournament_id)
    return report


# --------------------------------------------------------------------------
# Snapshot
# --------------------------------------------------------------------------


def _summary(db: Session, user_id: int, tournament_id: int) -> ReportSummary:
    preliminaries, final = split(load_rounds(db, user_id, tournament_id))
    tally = vtes_rules.tournament_summary(
        [r.result for r in preliminaries], None if final is None else final.result
    )
    return ReportSummary(
        preliminary_game_wins=tally.preliminary_game_wins,
        preliminary_victory_points=tally.preliminary_victory_points,
        rounds_played=tally.rounds_played,
        final_victory_points=tally.final_victory_points,
        final_game_win=tally.final_game_win,
    )


def _tournament_part(tournament: Tournament) -> ReportTournament:
    venue = tournament.venue
    return ReportTournament(
        name=tournament.name,
        start_date=tournament.start_date,
        end_date=tournament.end_date,
        venue=None if venue is None else ReportVenue(name=venue.name, city=venue.city),
        deck_policy=tournament.deck_policy,
        format=tournament.format,
        event_tier=tournament.event_tier,
        final_deck_rule=tournament.final_deck_rule,
        round_count=tournament.round_count,
        player_count=tournament.player_count,
        my_ranking=tournament.my_ranking,
        notes=tournament.notes,
    )


def _game_order(game: Game) -> tuple[bool, int, int]:
    return (game.round_type is RoundType.FINAL, game.round_number or 0, game.id)


def _seat_order(line: Participation) -> tuple[bool, int, int]:
    # Seats in order; a line without a seat afterwards, in entry order.
    return (line.seat is None, line.seat or 0, line.id)


def _seat(
    line: Participation, *, include_my_notes: bool, include_opponent_notes: bool
) -> ReportSeat:
    """A line of the table. Its note only enters if the setting of its side includes it:
    my line according to `include_my_notes` (A8 of v1.2.2, true by default), an
    opponent's line according to `include_opponent_notes` (P4).
    """
    is_me = line.player is not None and line.player.is_me
    deck: Deck | None = line.deck
    keep_notes = include_my_notes if is_me else include_opponent_notes
    return ReportSeat(
        seat=line.seat,
        is_me=is_me,
        player_name=None if line.player is None or is_me else line.player.name,
        deck_id=deck.id if is_me and deck is not None else None,
        deck_name=deck.name if deck is not None else line.opponent_deck_name,
        deck_archetype=(
            deck.archetype if deck is not None else line.opponent_deck_archetype
        ),
        clan_name=(
            None
            if deck is not None or line.opponent_clan is None
            else line.opponent_clan.name
        ),
        victory_points=line.victory_points if is_me else None,
        game_win=line.game_win if is_me else None,
        notes=line.notes if keep_notes else None,
    )


def _round(
    game: Game, *, include_my_notes: bool, include_opponent_notes: bool
) -> ReportRound:
    return ReportRound(
        round_type=game.round_type,
        round_number=game.round_number,
        played_at=game.played_at,
        player_count=game.player_count,
        notes=game.notes,
        seats=[
            _seat(
                line,
                include_my_notes=include_my_notes,
                include_opponent_notes=include_opponent_notes,
            )
            for line in sorted(game.participations, key=_seat_order)
        ],
    )


def _decks(
    db: Session, user_id: int, tournament_id: int, games: list[Game]
) -> list[ReportDeck]:
    """My played decks, in the order of their first round, each with the list of its
    version in the tournament (Lot 8, one per deck), copied.
    """
    order: list[Deck] = []
    for game in games:
        for line in game.participations:
            mine = line.player is not None and line.player.is_me
            if mine and line.deck is not None and line.deck not in order:
                order.append(line.deck)
    versions = {
        row.deck_id: row.deck_version_id
        for row in db.scalars(
            select(TournamentDeckVersion).where(
                TournamentDeckVersion.user_id == user_id,
                TournamentDeckVersion.tournament_id == tournament_id,
            )
        )
    }
    loaded = {
        version.id: version
        for version in db.scalars(
            select(DeckVersion)
            .where(DeckVersion.id.in_(set(versions.values())))
            .options(selectinload(DeckVersion.cards))
        )
    }
    decks = []
    for deck in order:
        version = loaded.get(versions.get(deck.id, -1))
        decks.append(
            ReportDeck(
                deck_id=deck.id,
                name=deck.name,
                archetype=deck.archetype,
                version_number=None if version is None else version.number,
                cards=[]
                if version is None
                else [
                    ReportDeckCard(card_id=line.card_id, quantity=line.quantity)
                    for line in sorted(version.cards, key=lambda c: c.card_id)
                ],
            )
        )
    return decks


def build_snapshot(
    db: Session,
    user_id: int,
    tournament: Tournament,
    *,
    include_my_notes: bool,
    include_opponent_notes: bool,
) -> ReportSnapshot:
    """The snapshot of the tournament, from the database alone (A3), with the table
    notes the two settings of the report include.
    """
    games = sorted(
        db.scalars(
            select(Game)
            .where(Game.user_id == user_id, Game.tournament_id == tournament.id)
            .options(
                selectinload(Game.participations).selectinload(Participation.player),
                selectinload(Game.participations).selectinload(Participation.deck),
                selectinload(Game.participations).selectinload(
                    Participation.opponent_clan
                ),
            )
            .execution_options(populate_existing=True)
        ).unique(),
        key=_game_order,
    )
    return ReportSnapshot(
        format_version=REPORT_FORMAT_VERSION,
        my_display_name=db.scalar(
            select(UserAccount.display_name).where(UserAccount.id == user_id)
        ),
        tournament=_tournament_part(tournament),
        summary=_summary(db, user_id, tournament.id),
        decks=_decks(db, user_id, tournament.id, games),
        rounds=[
            _round(
                game,
                include_my_notes=include_my_notes,
                include_opponent_notes=include_opponent_notes,
            )
            for game in games
        ],
    )


def canonical(snapshot: ReportSnapshot) -> str:
    """Canonical JSON: sorted keys, no spaces. Two versions are equal if and only if
    their texts are.

    A null `my_display_name` is omitted (v1.2.2, A11): a version frozen before the field
    does not carry it, and an account still without a name must produce the same text as
    it, without which v1.2.2 would cut a version by itself. A name that is set does
    change the text and causes the next version to be cut.
    """
    data = snapshot.model_dump(mode="json")
    if data.get("my_display_name") is None:
        data.pop("my_display_name", None)
    return json.dumps(
        data,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )


# --------------------------------------------------------------------------
# Request carried by `tournament.update`
# --------------------------------------------------------------------------


def _touch(tournament: Tournament) -> None:
    """Advances `updated_at` of the tournament: the mirror rereads the tournament, hence
    its report, on this signal alone (like the refreeze of Lot 8 for games).
    """
    tournament.updated_at = utcnow()


def _cut_version(
    db: Session, user_id: int, tournament: Tournament, report: TournamentReport
) -> bool:
    text = canonical(
        build_snapshot(
            db,
            user_id,
            tournament,
            include_my_notes=report.include_my_notes,
            include_opponent_notes=report.include_opponent_notes,
        )
    )
    last = report.versions[-1] if report.versions else None
    if last is not None and last.snapshot == text:
        return False
    report.versions.append(
        TournamentReportVersion(
            number=1 if last is None else last.number + 1, snapshot=text
        )
    )
    return True


# Report settings carried by an `update` request: omitted (None), a setting does not
# change.
_REQUEST_SETTINGS = ("include_opponent_notes", "include_my_notes")


def _apply_settings(
    report: TournamentReport, request: TournamentReportRequest
) -> bool:
    """Sets the supplied settings on the report; says whether one changed."""
    changed = False
    for name in _REQUEST_SETTINGS:
        value = getattr(request, name)
        if value is not None and value != getattr(report, name):
            setattr(report, name, value)
            changed = True
    return changed


def apply_request(
    db: Session, user_id: int, tournament: Tournament, request: TournamentReportRequest
) -> None:
    """Applies `report` of a tournament write, without commit: the caller commits the
    whole in its transaction. The other fields of the tournament are already set (and
    sent to the database by a `flush`).
    """
    report = find_report(db, user_id, tournament.id)
    if request.action == "delete":
        if report is not None:
            db.delete(report)
            _touch(tournament)
        return
    created = report is None
    if report is None:
        # Settings set explicitly: `_cut_version` reads the object before any `flush`,
        # hence before the database applies its default values.
        report = TournamentReport(
            user_id=user_id,
            tournament_id=tournament.id,
            include_opponent_notes=False,
            include_my_notes=True,
        )
        db.add(report)
    changed = _apply_settings(report, request) or created
    if _cut_version(db, user_id, tournament, report) or changed:
        _touch(tournament)


def has_report(db: Session, user_id: int, tournament_id: int) -> bool:
    return find_report(db, user_id, tournament_id) is not None


# --------------------------------------------------------------------------
# Owner reads
# --------------------------------------------------------------------------


def _version_summaries(versions) -> list[TournamentReportVersionSummary]:
    return [
        TournamentReportVersionSummary(number=v.number, created_at=v.created_at)
        for v in versions
    ]


def to_read(report: TournamentReport) -> TournamentReportRead:
    return TournamentReportRead(
        tournament_id=report.tournament_id,
        include_opponent_notes=report.include_opponent_notes,
        include_my_notes=report.include_my_notes,
        show_previous_versions=report.show_previous_versions,
        token=report.token,
        created_at=report.created_at,
        versions=_version_summaries(report.versions),
    )


def read_for_tournament(
    db: Session, user_id: int, tournament_id: int
) -> TournamentReportRead | None:
    """The report of a tournament for `TournamentDetailRead.report`."""
    report = find_report(db, user_id, tournament_id)
    return None if report is None else to_read(report)


def get_report(db: Session, user_id: int, tournament_id: int) -> TournamentReportRead:
    return to_read(_load_report(db, user_id, tournament_id))


def _version_of(
    report: TournamentReport, number: int
) -> TournamentReportVersion | None:
    return next((v for v in report.versions if v.number == number), None)


def get_version(
    db: Session, user_id: int, tournament_id: int, number: int
) -> TournamentReportVersionRead:
    report = _load_report(db, user_id, tournament_id)
    version = _version_of(report, number)
    if version is None:
        raise NotFoundError(
            f"Version {number} of the report of tournament {tournament_id} not found.",
            code="report_version_not_found",
            tournament_id=tournament_id,
            version_number=number,
        )
    return TournamentReportVersionRead(
        number=version.number,
        created_at=version.created_at,
        snapshot=ReportSnapshot.model_validate_json(version.snapshot),
    )


def update_settings(
    db: Session, user_id: int, tournament_id: int, payload: TournamentReportSettings
) -> TournamentReportRead:
    report = _load_report(db, user_id, tournament_id)
    if report.show_previous_versions != payload.show_previous_versions:
        report.show_previous_versions = payload.show_previous_versions
        _touch(report.tournament)
    refusal = ConflictError(
        "The setting could not be saved.", code="report_settings_write_conflict"
    )
    commit_or_conflict(db, refusal)
    return get_report(db, user_id, tournament_id)


def create_link(
    db: Session, user_id: int, tournament_id: int, *, pick: TokenPicker | None = None
) -> TournamentReportRead:
    """Draws the token of the link (P8); returns the existing link if there is one. 409
    as long as no version is cut: the link would show an empty page.
    """
    report = _load_report(db, user_id, tournament_id)
    if report.token is not None:
        return to_read(report)
    if not report.versions:
        raise ConflictError(
            "The report has no version yet: update it before sharing it.",
            code="report_without_version",
        )
    draw = pick or pick_token
    for _ in range(SHARE_TOKEN_ATTEMPTS):
        report.token = draw()
        _touch(report.tournament)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()  # token already taken: another draw
            report = _load_report(db, user_id, tournament_id)
            continue
        refusal = ConflictError(
            "The link could not be saved.", code="report_link_write_conflict"
        )
        commit_or_conflict(db, refusal)
        return get_report(db, user_id, tournament_id)
    raise ConflictError(
        f"No free token could be drawn after {SHARE_TOKEN_ATTEMPTS} attempts: "
        "try again.",
        code="share_token_unavailable",
        attempts_count=SHARE_TOKEN_ATTEMPTS,
    )


def revoke_link(db: Session, user_id: int, tournament_id: int) -> TournamentReportRead:
    """Purges the link (P8); no effect if there is none. A new share will draw a fresh
    token.
    """
    report = _load_report(db, user_id, tournament_id)
    if report.token is not None:
        report.token = None
        _touch(report.tournament)
        refusal = ConflictError(
            "The revocation could not be saved.",
            code="report_revocation_write_conflict",
        )
        commit_or_conflict(db, refusal)
    return get_report(db, user_id, tournament_id)


def list_my_reports(db: Session, user_id: int) -> list[MyTournamentReportRead]:
    """The account's reports, from the most recent tournament to the oldest."""
    reports = db.scalars(
        select(TournamentReport)
        .join(
            Tournament,
            (Tournament.id == TournamentReport.tournament_id)
            & (Tournament.user_id == TournamentReport.user_id),
        )
        .where(TournamentReport.user_id == user_id)
        .options(
            selectinload(TournamentReport.versions),
            selectinload(TournamentReport.tournament),
        )
        .order_by(Tournament.start_date.desc(), Tournament.id.desc())
    )
    return [
        MyTournamentReportRead(
            tournament_id=report.tournament_id,
            tournament_name=report.tournament.name,
            start_date=report.tournament.start_date,
            token=report.token,
            latest_number=report.versions[-1].number if report.versions else None,
        )
        for report in reports
    ]


# --------------------------------------------------------------------------
# Lecture publique
# --------------------------------------------------------------------------


def _snapshot_cards(db: Session, snapshot: ReportSnapshot):
    ids = sorted({card.card_id for deck in snapshot.decks for card in deck.cards})
    if not ids:
        return []
    found = {
        card_id
        for (card_id,) in db.execute(select(Card.id).where(Card.id.in_(ids)))
    }
    known = [card_id for card_id in ids if card_id in found]
    items = catalog.list_cards(db, ids=known, limit=len(known)) if known else []
    return sorted(items, key=lambda item: item.id)


def read_public(
    db: Session, token: str, number: int | None = None
) -> PublicTournamentReportRead:
    """A version through the link, without a session (P8, P9). The latest if `number` is
    omitted; an earlier one only if the owner allows it. Unknown or purged token,
    report without a version or hidden version: the same 404.
    """
    report = db.scalar(
        select(TournamentReport)
        .where(TournamentReport.token == token)
        .options(selectinload(TournamentReport.versions))
    )
    if report is None or not report.versions:
        raise NotFoundError(REPORT_NOT_FOUND, code="shared_report_not_found")
    latest = report.versions[-1]
    wanted = latest if number is None else _version_of(report, number)
    if wanted is None or (wanted is not latest and not report.show_previous_versions):
        raise NotFoundError(REPORT_NOT_FOUND, code="shared_report_not_found")
    visible = report.versions if report.show_previous_versions else [latest]
    snapshot = ReportSnapshot.model_validate_json(wanted.snapshot)
    author = db.scalar(
        select(UserAccount.username).where(UserAccount.id == report.user_id)
    )
    return PublicTournamentReportRead(
        author=author,
        number=wanted.number,
        created_at=wanted.created_at,
        latest_number=latest.number,
        versions=_version_summaries(visible),
        snapshot=snapshot,
        cards=_snapshot_cards(db, snapshot),
    )
