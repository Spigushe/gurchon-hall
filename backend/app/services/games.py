"""Games: `/parties` and `/parties/{id}/participations` (Lot 7, B2).

Scoped to the account: the game, tournament, venue, player or deck of another account
returns 404, with the message of an unknown identifier (never the 409 of a composite
foreign key).

**A single service to write a game.** `create_game` and `update_game` (fields and table,
together or separately) each make a single `commit`. The service of `game.update` of
`/sync` (B3) is the same: the commit releases the operation's savepoint, as for the deck
and stock services.

**Resolution, check, then write.** All references are resolved before the first write
(`app.services.refs`); the rules are checked on the **merged** state before any `flush`,
without which the CHECKs of R10 would answer with a 500; the tournament is checked on
the hypothetical state where this game has its new shape (`app.services.play_checks`).

* 422: shape rules of the game (round, table, VP, GW, opponent with a result);
* 409: what contradicts existing data (round or final already recorded, single-deck,
  final deck, ranking, deleted deck);
* 404: a designated resource that is absent or belongs to another account.

**The table is replaced in one block** (A3): the old one is emptied then a `flush` is
made before inserting, because reassigning `game.participations` emits the INSERTs
before the DELETEs and hits the uniqueness constraints (game, player) and (game, seat).
"""

from dataclasses import dataclass, replace
from datetime import UTC, datetime

from sqlalchemy import and_, select
from sqlalchemy.orm import Session, selectinload

from app.models import Card, Clan, Game, Participation, Player, Tournament
from app.models.base import utcnow
from app.models.enums import DeckArchetype, RoundType
from app.schemas.play import (
    GameCreate,
    GameDetailRead,
    GameRead,
    GameUpdate,
    ParticipationCreate,
    ParticipationRead,
)
from app.services import deck_versions, refs, vtes_rules
from app.services.errors import Cause, ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import commit_or_conflict, integrity_as_conflict
from app.services.play_checks import (
    Round,
    deck_label,
    deck_problems,
    lent_problems,
    load_rounds,
    proxy_problems,
    ranking_problems,
    state_of,
)

_LEAVING = Cause(
    "Removing this round would change the deck expected in the final:",
    code="round_removal_changes_final",
)


def _write_conflict() -> ConflictError:
    return ConflictError(
        "The game contradicts existing data.", code="game_write_conflict"
    )


def _slot_taken() -> ConflictError:
    return ConflictError(
        "This round or the final is already recorded for this tournament "
        "(on another device?).",
        code="game_slot_taken",
    )


def _not_found(game_id: int) -> NotFoundError:
    return NotFoundError(
        f"Game {game_id} not found.", code="game_not_found", game_id=game_id
    )


# --------------------------------------------------------------------------
# Lecture
# --------------------------------------------------------------------------


def _my_line(game: Game) -> Participation:
    me = game.me
    if me is None:
        # Invariant of the service (A2), never reached through the API: we say so rather
        # than letting the response validation fail without explanation.
        raise RuntimeError(
            f"Game {game.id} has no “Moi” line: inconsistent data."
        )
    return me


def to_read(game: Game) -> GameRead:
    """A game as a summary (list shape). Assumes participations, players and tournament
    loaded beforehand.
    """
    _my_line(game)
    return GameRead.model_validate(game)


def _table_order(participation: Participation) -> tuple[bool, int, int]:
    seat = participation.seat
    return (seat is None, seat or 0, participation.id)


def to_detail(game: Game) -> GameDetailRead:
    """A game and its table, sorted by seat (those without a seat last)."""
    base = to_read(game)
    table = [
        ParticipationRead.model_validate(p)
        for p in sorted(game.participations, key=_table_order)
    ]
    return GameDetailRead(**base.model_dump(), participations=table)


def _load(db: Session, user_id: int, game_id: int) -> Game:
    """The account's game, reloaded from the database with its table: without
    `populate_existing`, a table replaced in the same session would remain the one it
    had.
    """
    game = db.scalar(
        select(Game)
        .where(Game.id == game_id, Game.user_id == user_id)
        .options(selectinload(Game.participations))
        .execution_options(populate_existing=True)
    )
    if game is None:
        raise _not_found(game_id)
    return game


def get_game(db: Session, user_id: int, game_id: int) -> GameDetailRead:
    return to_detail(_load(db, user_id, game_id))


def _utc(value: datetime | None, name: str) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        raise InvalidRequestError(
            "A time with its zone is expected (“2026-10-24T20:00:00+02:00”).",
            code="instant_without_timezone",
            loc=("query", name),
        )
    try:
        return value.astimezone(UTC)
    except OverflowError as error:  # 0001-01-01T00:00:00+14:00, for example
        raise InvalidRequestError(
            "Time outside the representable range.",
            code="instant_out_of_range",
            loc=("query", name),
        ) from error


def list_games(
    db: Session,
    user_id: int,
    *,
    tournament_id: int | None = None,
    casual: bool | None = None,
    deck_id: int | None = None,
    venue_id: int | None = None,
    played_from: datetime | None = None,
    played_to: datetime | None = None,
) -> list[GameRead]:
    """Games of the account, most recent first. Bounds `from` and `to` inclusive, as
    instants (not dates: the server's time zone plays no part). `deck_id` only looks
    at **my** line: a lent deck is not a played deck.
    """
    played_from = _utc(played_from, "from")
    played_to = _utc(played_to, "to")
    stmt = select(Game).where(Game.user_id == user_id)
    if tournament_id is not None:
        stmt = stmt.where(Game.tournament_id == tournament_id)
    if casual is not None:
        stmt = stmt.where(
            Game.round_type == RoundType.CASUAL
            if casual
            else Game.round_type != RoundType.CASUAL
        )
    if venue_id is not None:
        stmt = stmt.where(Game.venue_id == venue_id)
    if deck_id is not None:
        mine = (
            select(Participation.game_id)
            .join(
                Player,
                and_(
                    Player.id == Participation.player_id,
                    Player.user_id == Participation.user_id,
                ),
            )
            .where(
                Participation.user_id == user_id,
                Participation.deck_id == deck_id,
                Player.is_me.is_(True),
            )
        )
        stmt = stmt.where(Game.id.in_(mine))
    if played_from is not None:
        stmt = stmt.where(Game.played_at >= played_from)
    if played_to is not None:
        stmt = stmt.where(Game.played_at <= played_to)
    stmt = stmt.options(selectinload(Game.participations)).order_by(
        Game.played_at.desc(), Game.id.desc()
    )
    return [to_read(game) for game in db.scalars(stmt).unique()]


# --------------------------------------------------------------------------
# Checks
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class Line:
    """A resolved table line: player and deck are identifiers of the account, verified.
    A line of an unnamed opponent has no player (Lot 8, P6).
    """

    player_id: int | None
    is_me: bool
    deck_id: int | None
    seat: int | None
    victory_points: float | None
    game_win: bool | None
    notes: str | None
    opponent_deck_name: str | None = None
    opponent_deck_archetype: DeckArchetype | None = None
    opponent_clan_id: int | None = None


def _existing_lines(game: Game) -> list[Line]:
    return [
        Line(
            p.player_id,
            p.is_me,
            p.deck_id,
            p.seat,
            p.victory_points,
            p.game_win,
            p.notes,
            p.opponent_deck_name,
            p.opponent_deck_archetype,
            p.opponent_clan_id,
        )
        for p in game.participations
    ]


_OPPONENT_FIELDS = ("opponent_deck_name", "opponent_deck_archetype", "opponent_clan_id")


def _opponent_field_sent(row: ParticipationCreate) -> str | None:
    """The first opposing field filled in, `None` if there is none."""
    return next((n for n in _OPPONENT_FIELDS if getattr(row, n) is not None), None)


def _resolve_deck_of(
    db: Session,
    user_id: int,
    row: ParticipationCreate,
    where: tuple,
    allow_client_ref: bool,
    kept_decks: set[int],
) -> int | None:
    """The deck of the line. A deleted deck is only refused if it was not already played
    by the old table, on any line (A8, B1 clarifications): without that, a table
    keeping an old deck could no longer be corrected.
    """
    if row.deck is None:
        return None
    deck = refs.resolve_deck(
        db, user_id, row.deck, allow_client_ref=allow_client_ref, loc=(*where, "deck")
    )
    if deck.deleted_at is not None and deck.id not in kept_decks:
        raise ConflictError(
            f"Deck {deck_label(deck)} is deleted: it can no longer be played or "
            "lent.",
            code="game_deck_deleted",
            name=deck_label(deck),
        )
    return deck.id


def _check_clan(db: Session, clan_id: int | None) -> None:
    if clan_id is not None and db.get(Clan, clan_id) is None:
        raise NotFoundError(
            f"Clan {clan_id} not found.", code="clan_not_found", clan_id=clan_id
        )


def _refuse_misplaced(
    row: ParticipationCreate,
    player: Player | None,
    is_me: bool,
    deck_id: int | None,
    where: tuple,
) -> None:
    """What the place of the line forbids: VP and GW of an opponent, opposing deck on my
    line or on a line that plays one of my decks, a line without a player that says
    nothing (P5, P6).
    """
    if not is_me and (row.victory_points is not None or row.game_win is not None):
        name = None if player is None else player.name
        raise InvalidRequestError(
            f"{name or 'Unnamed opponent'}: the VP and the Game Win of an "
            "opponent are not tracked, only mine.",
            code="opponent_score_not_tracked",
            loc=(*where, "victory_points"),
            name=name,
        )
    sent = _opponent_field_sent(row)
    if sent is not None and (is_me or deck_id is not None):
        raise InvalidRequestError(
            "The opposing deck is only described on an opponent who does not "
            "play one of my decks: my line and a lent deck already know it.",
            code="opponent_deck_not_allowed",
            loc=(*where, sent),
        )
    if player is None and row.seat is None and deck_id is None and sent is None:
        raise InvalidRequestError(
            "An unnamed opponent has a seat, a lent deck or a description of "
            "their deck (notes alone say nothing).",
            code="opponent_unnamed_empty",
            loc=(*where, "player"),
        )


def _resolve_row(
    db: Session,
    user_id: int,
    row: ParticipationCreate,
    index: int,
    allow_client_ref: bool,
    kept_decks: set[int],
) -> Line:
    where = ("body", "participations", index)
    player = None
    if row.player is not None:
        player = refs.resolve_player(
            db,
            user_id,
            row.player,
            allow_client_ref=allow_client_ref,
            loc=(*where, "player"),
        )
    deck_id = _resolve_deck_of(db, user_id, row, where, allow_client_ref, kept_decks)
    _check_clan(db, row.opponent_clan_id)
    is_me = player is not None and player.is_me
    _refuse_misplaced(row, player, is_me, deck_id, where)
    return Line(
        None if player is None else player.id,
        is_me,
        deck_id,
        row.seat,
        row.victory_points,
        row.game_win,
        row.notes,
        row.opponent_deck_name,
        row.opponent_deck_archetype,
        row.opponent_clan_id,
    )


def _resolve_table(
    db: Session,
    user_id: int,
    table: list[ParticipationCreate],
    *,
    allow_client_ref: bool,
    kept_decks: set[int],
) -> list[Line]:
    """Resolves players and decks of the table, before any write.

    `kept_decks`: the decks the current table already plays.
    """
    return [
        _resolve_row(db, user_id, row, index, allow_client_ref, kept_decks)
        for index, row in enumerate(table)
    ]


def _check_table(
    round_type: RoundType, player_count: int, lines: list[Line]
) -> list[Line]:
    """Table, VP and GW on the merged state (A2, A4, A5, A13); returns the lines with
    the GW to record on mine.
    """
    issues = vtes_rules.table_issues(
        player_count,
        (vtes_rules.TableLine(line.player_id, line.is_me, line.seat) for line in lines),
    )
    mine = [line for line in lines if line.is_me]
    if len(mine) == 1:
        me = mine[0]
        issues += vtes_rules.vp_issues(player_count, me.victory_points)
        issues += vtes_rules.game_win_issues(
            player_count,
            me.victory_points,
            me.game_win,
            is_final=round_type is RoundType.FINAL,
        )
    if issues:
        raise InvalidRequestError.from_causes(
            issues, sep=" ", loc=("body", "participations")
        )
    return [
        _with_game_win(line, player_count) if line.is_me else line for line in lines
    ]


def _with_game_win(line: Line, player_count: int) -> Line:
    win = vtes_rules.resolved_game_win(
        player_count, line.victory_points, line.game_win
    )
    return replace(line, game_win=win)


def _check_round_slot(
    db: Session,
    user_id: int,
    tournament_id: int,
    round_type: RoundType,
    round_number: int | None,
    game_id: int | None,
) -> None:
    """“Round N already recorded” and “final already recorded”, before the write: the
    unique indexes of R10 are the last safety net, not the message.
    """
    if round_type is RoundType.CASUAL:
        return
    stmt = select(Game.id).where(
        Game.user_id == user_id,
        Game.tournament_id == tournament_id,
        Game.round_type == round_type,
    )
    if round_type is RoundType.PRELIMINARY:
        stmt = stmt.where(Game.round_number == round_number)
    if game_id is not None:
        stmt = stmt.where(Game.id != game_id)
    if db.scalar(stmt.limit(1)) is None:
        return
    if round_type is RoundType.FINAL:
        raise ConflictError(
            "The final is already recorded for this tournament.",
            code="game_final_taken",
        )
    raise ConflictError(
        f"Round {round_number} is already recorded for this tournament "
        "(on another device?).",
        code="game_round_taken",
        round_number=round_number,
    )


def _check_tournament(
    db: Session,
    user_id: int,
    tournament: Tournament,
    game_id: int | None,
    new_round: Round | None,
    context: Cause | None = None,
    *,
    new_pair: bool = True,
) -> None:
    """Single-deck, final deck and ranking of the tournament, in the state where the
    game `game_id` is replaced by `new_round` (or removed if `None`). `context`
    prefixes the message: removing a round does not say, without it, why the final is
    at stake.

    D12 (loans) and D20 (proxies) are only judged if the pair (deck of my line,
    tournament) is new (`new_pair`, C26 and C27): a correction of notes, date or VP that
    keeps the pair judges nothing again.
    """
    current = load_rounds(db, user_id, tournament.id)
    rounds = [r for r in current if r.game_id != game_id]
    if new_round is not None:
        rounds.append(new_round)
    state = state_of(tournament)
    problems = [
        *deck_problems(db, user_id, state, rounds),
        *ranking_problems(state, rounds),
    ]
    if new_round is not None and new_pair:
        # D12 and D20: only the deck of my line in this game (C10, D16).
        problems += lent_problems(db, user_id, state, [new_round])
        problems += proxy_problems(db, user_id, state, [new_round])
    if problems:
        raise ConflictError.from_causes(problems, context=context)


def _is_new_pair(game: Game | None, tournament: Tournament, my_deck_id) -> bool:
    """True if the pair (deck of my line, tournament) is new (C26): creation, entry into
    a tournament or change of tournament, or change of the deck of my line.
    """
    if game is None or game.tournament_id != tournament.id:
        return True
    return _my_line(game).deck_id != my_deck_id


def _round_of(
    game_id: int | None,
    round_type: RoundType,
    round_number: int | None,
    me: Line,
) -> Round:
    return Round(
        game_id, round_type, round_number, me.deck_id, me.victory_points, me.game_win
    )


def _validate(
    db: Session,
    user_id: int,
    game: Game | None,
    *,
    tournament: Tournament | None,
    round_type: RoundType,
    round_number: int | None,
    player_count: int,
    lines: list[Line],
) -> list[Line]:
    """All the rules of the merged state; returns the lines to write."""
    issues = vtes_rules.round_issues(
        round_type,
        tournament is not None,
        round_number,
        None if tournament is None else tournament.round_count,
    )
    if issues:
        raise InvalidRequestError.from_causes(
            issues, sep=" ", loc=("body", "round_type")
        )
    lines = _check_table(round_type, player_count, lines)
    game_id = None if game is None else game.id
    if tournament is not None:
        _check_round_slot(
            db, user_id, tournament.id, round_type, round_number, game_id
        )
        me = next(line for line in lines if line.is_me)
        mine = _round_of(game_id, round_type, round_number, me)
        new_pair = _is_new_pair(game, tournament, me.deck_id)
        _check_tournament(db, user_id, tournament, game_id, mine, new_pair=new_pair)
    old = None if game is None else game.tournament
    if old is not None and (tournament is None or tournament.id != old.id):
        # The game leaves the tournament: what its presence held no longer holds.
        _check_tournament(db, user_id, old, game_id, None, _LEAVING)
    return lines


# --------------------------------------------------------------------------
# Writing
# --------------------------------------------------------------------------


def _add_lines(
    db: Session,
    user_id: int,
    game: Game,
    lines: list[Line],
    versions: dict[int, int],
) -> None:
    for line in lines:
        db.add(
            Participation(
                user_id=user_id,
                game_id=game.id,
                player_id=line.player_id,
                deck_id=line.deck_id,
                deck_version_id=versions.get(line.deck_id),
                seat=line.seat,
                victory_points=line.victory_points,
                game_win=line.game_win,
                opponent_deck_name=line.opponent_deck_name,
                opponent_deck_archetype=line.opponent_deck_archetype,
                opponent_clan_id=line.opponent_clan_id,
                notes=line.notes,
            )
        )
    db.flush()


def _deck_ids(lines: list[Line]) -> set[int]:
    return {line.deck_id for line in lines if line.deck_id is not None}


def _played_decklists(
    db: Session, payload: GameCreate, lines: list[Line]
) -> dict[int, dict[int, int]]:
    """The played list received, under the deck of my line (Lot 20, P11); empty without
    a received list. Raises before any write.
    """
    if payload.played_decklist is None:
        return {}
    deck_id = next(line.deck_id for line in lines if line.is_me)
    if deck_id is None:
        raise InvalidRequestError(
            "A played decklist needs a deck on my line.",
            code="played_decklist_without_deck",
            loc=("body", "played_decklist"),
        )
    played = {line.card_id: line.quantity for line in payload.played_decklist}
    known = set(db.scalars(select(Card.id).where(Card.id.in_(played))))
    unknown = sorted(played.keys() - known)
    if unknown:
        raise NotFoundError(
            f"Card {unknown[0]} not found.",
            code="card_not_found",
            card_id=unknown[0],
        )
    return {deck_id: played}


def create_game(
    db: Session,
    user_id: int,
    payload: GameCreate,
    *,
    allow_client_ref: bool = False,
) -> GameDetailRead:
    """Creates a game with its table, in one transaction."""
    venue = refs.resolve_venue(
        db, user_id, payload.venue, allow_client_ref=allow_client_ref
    )
    tournament = refs.resolve_tournament(
        db, user_id, payload.tournament, allow_client_ref=allow_client_ref
    )
    lines = _resolve_table(
        db,
        user_id,
        payload.participations,
        allow_client_ref=allow_client_ref,
        kept_decks=set(),
    )
    lines = _validate(
        db,
        user_id,
        None,
        tournament=tournament,
        round_type=payload.round_type,
        round_number=payload.round_number,
        player_count=payload.player_count,
        lines=lines,
    )
    played = _played_decklists(db, payload, lines)
    tournament_id = None if tournament is None else tournament.id
    game = Game(
        user_id=user_id,
        played_at=payload.played_at,
        venue_id=None if venue is None else venue.id,
        tournament_id=tournament_id,
        round_number=payload.round_number,
        round_type=payload.round_type,
        player_count=payload.player_count,
        notes=payload.notes,
    )
    db.add(game)
    with integrity_as_conflict(db, _slot_taken()):
        db.flush()
        versions = deck_versions.assign_versions(
            db, user_id, game, tournament_id, _deck_ids(lines), {}, played=played
        )
        _add_lines(db, user_id, game, lines, versions)
    commit_or_conflict(db, _write_conflict())
    return get_game(db, user_id, game.id)


def _write_table(
    db: Session,
    user_id: int,
    game: Game,
    table: list[ParticipationCreate] | None,
    lines: list[Line],
    versions: dict[int, int],
) -> None:
    """Writes the table: replaced in one block, or kept with the decided versions."""
    if table is not None:
        with integrity_as_conflict(db, _slot_taken()):
            game.participations.clear()
            db.flush()
            _add_lines(db, user_id, game, lines, versions)
        return
    for participation in game.participations:
        if participation.deck_id in versions:
            participation.deck_version_id = versions[participation.deck_id]
    # The GW is replayed with the table (a changing player count can make a GW certain):
    # only my line is touched.
    win = next(line.game_win for line in lines if line.is_me)
    me = _my_line(game)
    if me.game_win != win:
        me.game_win = win


def _resolve_targets(
    db: Session,
    user_id: int,
    game: Game,
    payload: GameUpdate | None,
    allow_client_ref: bool,
) -> tuple[int | None, Tournament | None]:
    """Venue (identifier) and tournament of the merged state; what is not in the request
    remains what the game had.
    """
    fields = set() if payload is None else payload.model_fields_set
    venue_id = game.venue_id
    if "venue" in fields:
        venue = refs.resolve_venue(
            db, user_id, payload.venue, allow_client_ref=allow_client_ref
        )
        venue_id = None if venue is None else venue.id
    tournament = game.tournament
    if "tournament" in fields:
        tournament = refs.resolve_tournament(
            db, user_id, payload.tournament, allow_client_ref=allow_client_ref
        )
    return venue_id, tournament


def _apply_fields(
    game: Game,
    changes: dict,
    *,
    venue_id: int | None,
    tournament_id: int | None,
    round_type: RoundType,
    round_number: int | None,
    player_count: int,
) -> None:
    for name in ("played_at", "notes"):
        if name in changes:
            setattr(game, name, changes[name])
    game.venue_id = venue_id
    game.tournament_id = tournament_id
    game.round_number = round_number
    game.round_type = round_type
    game.player_count = player_count


def update_game(
    db: Session,
    user_id: int,
    game_id: int,
    payload: GameUpdate | None = None,
    table: list[ParticipationCreate] | None = None,
    *,
    allow_client_ref: bool = False,
) -> GameDetailRead:
    """Modifies the fields of a game (`payload`), its whole table (`table`), or both in
    a single commit.

    Omitted fields do not change; `venue`, `tournament`, `round_number` and `notes` sent
    as `null` are reset. The check always bears on the merged state: changing
    `player_count` rechecks the VP, the GW and the seats of the existing table, and the
    tournament is checked as if the game already had its new shape.

    Deck versions (Lot 8) are decided on the final state: table replaced, game changing
    tournament, or `refreeze_decklists`. Any other write keeps the versions of the
    table.
    """
    game = _load(db, user_id, game_id)
    fields = set() if payload is None else payload.model_fields_set
    changes = {name: getattr(payload, name) for name in fields}
    venue_id, tournament = _resolve_targets(
        db, user_id, game, payload, allow_client_ref
    )
    round_type = changes.get("round_type", game.round_type)
    round_number = changes.get("round_number", game.round_number)
    player_count = changes.get("player_count", game.player_count)

    if table is not None:
        kept = {p.deck_id for p in game.participations if p.deck_id is not None}
        lines = _resolve_table(
            db, user_id, table, allow_client_ref=allow_client_ref, kept_decks=kept
        )
    else:
        lines = _existing_lines(game)
    lines = _validate(
        db,
        user_id,
        game,
        tournament=tournament,
        round_type=round_type,
        round_number=round_number,
        player_count=player_count,
        lines=lines,
    )

    # No refusal possible beyond this point: we write.
    old_tournament_id = game.tournament_id
    new_tournament_id = None if tournament is None else tournament.id
    previous = deck_versions.versions_of(game)
    _apply_fields(
        game,
        changes,
        venue_id=venue_id,
        tournament_id=new_tournament_id,
        round_type=round_type,
        round_number=round_number,
        player_count=player_count,
    )
    refreeze = payload is not None and payload.refreeze_decklists
    decide = table is not None or old_tournament_id != new_tournament_id or refreeze
    with integrity_as_conflict(db, _write_conflict()):
        db.flush()
        versions = {}
        if decide:
            versions = deck_versions.assign_versions(
                db,
                user_id,
                game,
                new_tournament_id,
                _deck_ids(lines),
                previous,
                refreeze=refreeze,
            )
        _write_table(db, user_id, game, table, lines, versions)
        db.flush()
        deck_versions.hand_over(
            db,
            user_id,
            game.id,
            {t for t in (old_tournament_id, new_tournament_id) if t is not None},
        )
    # The table is replaced without touching the `game` row: the timestamp is set by
    # hand, the offline mirror uses it to know which table to reread.
    game.updated_at = utcnow()
    commit_or_conflict(db, _write_conflict())
    return get_game(db, user_id, game_id)


def replace_table(
    db: Session,
    user_id: int,
    game_id: int,
    table: list[ParticipationCreate],
    *,
    allow_client_ref: bool = False,
) -> GameDetailRead:
    """Replaces the whole table of a game (A3)."""
    return update_game(
        db, user_id, game_id, None, table, allow_client_ref=allow_client_ref
    )


def delete_game(db: Session, user_id: int, game_id: int) -> None:
    """Deletes a game and its table (A9). Removing a preliminary can change the deck the
    final had to play: the tournament is checked again. The versions the game froze
    for its tournament pass to the next game before the deletion, the foreign key not
    cascading.
    """
    game = _load(db, user_id, game_id)
    if game.tournament is not None:
        _check_tournament(db, user_id, game.tournament, game.id, None, _LEAVING)
        deck_versions.hand_over(
            db, user_id, game.id, {game.tournament.id}, leaving=True
        )
    db.delete(game)
    with integrity_as_conflict(db, _write_conflict()):
        db.commit()
