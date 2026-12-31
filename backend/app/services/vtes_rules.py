"""VtES business rules: pure functions, without database or HTTP (skill `regles-vtes`).

Scope: the legality of a deck (CLAUDE.md §5, Lot 2), the status that follows from it
(Lot 17, P11) and the legality of a single card on a date (Search lot, A5), then the
score of a game and the tournament checks (Lot 7, further down), the rule for decks of
which a card is lent (Lot 14b, D12) and that of proxies in championships (Lot 14b, D20,
VEKN 4.5), and finally the sect of a crypt card and the requirement of a library card
(Search lot, P13 and P15, at the end of the module). These last ones follow the VEKN
tournament rules (vekn.net/tournament-rules), reread on 2026-10-28 and adopted for Lot
7; the sections are cited in parentheses.

Legality of a deck, five rules:

* crypt ≥ 12 cards;
* crypt limited to **at most two groups, and adjacent ones** (1+2, 2+3, …, 6+7; never
  2+4): a single group is always allowed, cards of group “Any” are neutral;
* library between 60 and 90 cards, bounds included;
* no banned card: a card is banned **from its `banned_on`**, that is as soon as the
  evaluation date reaches or passes that date;
* no card not yet legal: a card is legal **from its `legal_from`**, so a date strictly
  after the evaluation date makes it unplayable. Without a date, the card is held to be
  legal: the krcg list appears after the commercial release, and absence there does not
  mean a ban.

Both dates follow the same convention (“from”), and both are read at an **evaluation
date** passed as a parameter, never at the clock: a verdict must be replayable
identically, in tests as in a history.

Proxies count in the totals: a proxy takes the place of the card.

Cards circulate here as **labels already formed** (see `card_label`): these functions
need not know the model, and a name alone does not designate a crypt card (three
distinct “Theo Bell” in the catalogue).
"""

import re
from collections.abc import Collection, Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date
from typing import NamedTuple

from app.models.enums import (
    DeckPolicy,
    DeckStatus,
    EventTier,
    FinalDeckRule,
    RoundType,
)
from app.services.errors import Cause

CRYPT_MINIMUM = 12
LIBRARY_MINIMUM = 60
LIBRARY_MAXIMUM = 90

_GROUP_CODE = re.compile(r"G([0-9]+)")
r"""`[0-9]` and not `\\d`: `\\d` covers Unicode digits, and “G٣” is not a group code.
Read with `fullmatch`, which does not tolerate either the trailing line break a `$`
would have let through.
"""


def _counted(count: int, noun: str) -> str:
    """“1 card”, “2 cards”."""
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def crypt_group(group_code: str | None) -> int | None:
    """Group number of a crypt card (`"G3"` → 3); `None` if neutral.

    “Any” (two cards in krcg) and any missing or unexpected value are neutral: they
    count in no group.
    """
    match = _GROUP_CODE.fullmatch(group_code or "")
    return int(match.group(1)) if match else None


def card_label(
    name: str, group_code: str | None = None, advanced: bool = False
) -> str:
    """Label that designates a card without ambiguity.

    “Theo Bell (G2)”, “Theo Bell (G2, Adv)”, and the name alone for a library card or a
    vampire of group “Any”: the triplet (name, group, *advanced*) is unique on the crypt
    cards of the catalogue.
    """
    marks: list[str] = []
    if group_code and crypt_group(group_code) is not None:
        marks.append(group_code)
    if advanced:
        marks.append("Adv")
    return f"{name} ({', '.join(marks)})" if marks else name


def group_issues(groups: Collection[int]) -> list[Cause]:
    """Errors on the groups of the crypt: two at most, and consecutive."""
    distinct = sorted(set(groups))
    if len(distinct) <= 1:
        return []
    if len(distinct) == 2 and distinct[1] - distinct[0] == 1:
        return []
    names = ", ".join(f"G{group}" for group in distinct)
    return [
        Cause(
            f"Incompatible crypt groups: {names}. At most two adjacent groups "
            "(G1+G2, G2+G3…), “Any” aside.",
            code="crypt_groups_incompatible",
            groups=names,
        )
    ]


def _is_banned(banned_on: date | None, on: date) -> bool:
    """Banned **from** `banned_on`, that day included; never without a date."""
    return banned_on is not None and banned_on <= on


def _is_not_yet_legal(legal_from: date | None, on: date) -> bool:
    """Not yet legal as long as `legal_from` is **strictly** after `on`; legal without a
    date.
    """
    return legal_from is not None and legal_from > on


class CardLegality(NamedTuple):
    """Legality verdict of a single card on a date (Search lot, A5).

    Two booleans that **do not exclude each other**: *Playing for Keeps*, banned on
    1995-11-01 and legal from 1996-01-14, is both at once between these two dates. The
    card is legal when neither is true. A named tuple: `banned, not_yet_legal =
    card_legality(...)` reads too.
    """

    banned: bool
    not_yet_legal: bool


def card_legality(
    banned_on: date | None, legal_from: date | None, on: date
) -> CardLegality:
    """Legality of a card on the date `on` (Search lot, A5).

    Same rule as `banned_cards` and `not_yet_legal_cards`, which go through the same two
    predicates. The date is a parameter: only the caller reads the clock, at the UTC
    date (`_today()` on the service side).

    A TypeScript twin (`frontend/src/offline/vtes/`, step C1b) compares ISO strings
    `YYYY-MM-DD`; both read the same case table,
    `backend/tests/fixtures/card_legality_cases.json`.
    """
    return CardLegality(
        banned=_is_banned(banned_on, on),
        not_yet_legal=_is_not_yet_legal(legal_from, on),
    )


def banned_cards(cards: Iterable[tuple[str, date | None]], on: date) -> list[str]:
    """Labels (sorted, without duplicates) of the cards banned on the date `on`.

    `cards`: pairs (label, `banned_on`), the label coming from `card_label`. A card is
    banned **from** that date, that day included; without a date, it never is, and a
    future date is not yet.
    """
    return sorted({name for name, banned_on in cards if _is_banned(banned_on, on)})


def not_yet_legal_cards(
    cards: Iterable[tuple[str, date | None]], on: date
) -> list[str]:
    """Labels (sorted, without duplicates) of the cards not yet legal on the day `on`.

    `cards`: pairs (label, `legal_from`). A card is legal **from** that date, that day
    included; it is therefore not yet legal if the date is strictly after `on`. Without
    a date, it is held to be legal: the krcg list appears after the commercial release,
    and the absence of information does not amount to a ban.
    """
    return sorted(
        {name for name, legal_from in cards if _is_not_yet_legal(legal_from, on)}
    )


def deck_issues(
    crypt_count: int,
    library_count: int,
    *,
    crypt_groups: Collection[int] = (),
    banned: Collection[str] = (),
    not_yet_legal: Collection[str] = (),
) -> list[Cause]:
    """Reasons why a deck is not legal; empty if it is.

    `crypt_groups` receives **numbers** (2, 3); the “G2” format only appears in the
    messages. `banned` and `not_yet_legal` receive labels already formed (`card_label`).

    TypeScript twin for the home screen (Lot 15, D2): `deckIssues` and `deckLegality`
    (`frontend/src/offline/vtes/deckLegality.ts`), on the case table
    `backend/tests/fixtures/deck_legality_cases.json`: a message that changes is changed
    in the table and on both sides.
    """
    issues: list[Cause] = []
    if crypt_count < CRYPT_MINIMUM:
        issues.append(
            Cause(
                f"Crypt too small: {_counted(crypt_count, 'card')}, "
                f"{CRYPT_MINIMUM} minimum.",
                code="crypt_too_small",
                cards_count=crypt_count,
                minimum=CRYPT_MINIMUM,
            )
        )
    issues.extend(group_issues(crypt_groups))
    if library_count < LIBRARY_MINIMUM:
        issues.append(
            Cause(
                f"Library too small: {_counted(library_count, 'card')}, "
                f"{LIBRARY_MINIMUM} minimum.",
                code="library_too_small",
                cards_count=library_count,
                minimum=LIBRARY_MINIMUM,
            )
        )
    elif library_count > LIBRARY_MAXIMUM:
        issues.append(
            Cause(
                f"Library too large: {_counted(library_count, 'card')}, "
                f"{LIBRARY_MAXIMUM} maximum.",
                code="library_too_large",
                cards_count=library_count,
                maximum=LIBRARY_MAXIMUM,
            )
        )
    if banned:
        noun = "Banned card" if len(banned) == 1 else "Banned cards"
        cards = ", ".join(sorted(banned))
        issues.append(
            Cause(
                f"{noun}: {cards}.",
                code="deck_cards_banned",
                cards_count=len(banned),
                cards=cards,
            )
        )
    if not_yet_legal:
        noun = "Card" if len(not_yet_legal) == 1 else "Cards"
        cards = ", ".join(sorted(not_yet_legal))
        issues.append(
            Cause(
                f"{noun} not yet legal: {cards}.",
                code="deck_cards_not_yet_legal",
                cards_count=len(not_yet_legal),
                cards=cards,
            )
        )
    return issues


def deck_is_legal(
    crypt_count: int,
    library_count: int,
    *,
    crypt_groups: Collection[int] = (),
    banned: Collection[str] = (),
    not_yet_legal: Collection[str] = (),
) -> bool:
    """All the rules above are met."""
    return not deck_issues(
        crypt_count,
        library_count,
        crypt_groups=crypt_groups,
        banned=banned,
        not_yet_legal=not_yet_legal,
    )


def deck_status(*, is_legal: bool, proxy_count: int) -> DeckStatus:
    """Status of a deck, deduced from its list (Lot 17, P11): never entered.

    `active` (“Complete”) if the deck is legal on the evaluation date and plays no
    proxy, `draft` (“In preparation”) otherwise. `proxy_count` is the sum of the
    `proxy_quantity` of the deck's lines; the proxy permission of the deck
    (`proxy_allowed`) does not enter into it. The server applies it on every read of a
    deck, on the UTC day: a ban or an entry into legality changes the status on the day
    itself, without any write.
    """
    if proxy_count < 0:
        raise ValueError(f"Negative number of proxies: {proxy_count}.")
    if is_legal and proxy_count == 0:
        return DeckStatus.ACTIVE
    return DeckStatus.DRAFT


# --------------------------------------------------------------------------
# Score of a game (Lot 7)
# --------------------------------------------------------------------------
#
# Only my own VP and my own GW are tracked (P7 of the Lot 7 plan): neither the
# opponents' VP, nor the place at the table, nor the tournament points. The only checks
# possible are those drawn from my VP and the size of the table.

GAME_WIN_MINIMUM_VP = 2.0
"""Game Win threshold, at any table (3.7.1). Named constant: a change in the rules only
touches this line and its TypeScript double (`frontend/src/offline/vtes/`, A14 of the
Lot 7 plan).
"""

FINAL_WIN_MINIMUM_VP = 0.5
"""Game Win threshold in a final. The winner has the most VP of the final, and a tie is
broken by the ranking of the preliminaries (3.7.5): they can have fewer than 2 VP,
never 0, a game ended on time giving 0.5 to each survivor. TypeScript double in
`frontend/src/offline/vtes/`.
"""

VP_STEP = 0.5
"""All VP are multiples of 0.5 (3.7.2)."""

FINAL_TABLE_SIZE = 5
"""The final table brings together the five best ranked (3.1)."""

MULTI_DECK_FORBIDDEN_TIERS = frozenset(
    {
        EventTier.NATIONAL_CHAMPIONSHIP,
        EventTier.GRAND_PRIX,
        EventTier.CONTINENTAL_CHAMPIONSHIP,
    }
)
"""Tiers where multi-deck is forbidden (3.1.5)."""


def _vp(value: float) -> str:
    """“2.5”: without a useless zero."""
    return f"{value:g}"


def vp_issues(player_count: int, vp: float | None) -> list[Cause]:
    """My VP are positive, by half points, at most the size of the table (A5).

    A table of *n* players distributes at most *n* VP in all, so a single player never
    exceeds *n*. VP not entered are not an error.
    """
    if vp is None:
        return []
    issues: list[Cause] = []
    if vp < 0:
        issues.append(
            Cause(
                f"Negative VP: {_vp(vp)}.",
                code="victory_points_negative",
                victory_points=vp,
            )
        )
    if vp % VP_STEP != 0:
        issues.append(
            Cause(
                f"VP go by half points only: {_vp(vp)} is not one.",
                code="victory_points_not_half_step",
                victory_points=vp,
            )
        )
    if vp > player_count:
        issues.append(
            Cause(
                f"{_vp(vp)} VP at a table of {player_count} players: "
                f"{player_count} at most.",
                code="victory_points_above_table",
                victory_points=vp,
                players_count=player_count,
            )
        )
    return issues


def certain_game_win(
    player_count: int, vp: float | None, minimum: float = GAME_WIN_MINIMUM_VP
) -> bool | None:
    """`True` when my GW is certain, `None` when nothing says so (A4).

    With more than half of the VP the table can still distribute, I am necessarily alone
    in the lead; with at least `minimum` VP in addition, I have the GW. Outside this
    case, the GW depends on the VP of the others, which are not entered, and the
    declaration is authoritative. Never `False`: fewer than 2 VP forbids the GW, but it
    is `game_win_issues` that says so, not a deduction.

    Rule **deduced** from the 3.7.2 scale, which does not write it (correction of
    2026-11-02, decided by the user). A table of *n* players distributes at most *n* VP.
    A half VP only comes from an end on time (0.5 to each survivor, two at least) or
    from a withdrawal (0.5 to the player, nothing to their predator): each of these
    cases takes at least 0.5 VP off the total, which is then at most *n* − 1 or *n* −
    0.5. With non-integer VP, the total of the table is therefore bounded by *n* − 0.5,
    and I am alone in the lead as soon as `vp > (n − 0.5) − vp`; with integer VP, the
    bound remains *n*. Thresholds obtained: 2 VP at two and at three, 2.5 VP at four
    **and at five**, 3.5 VP at six. Checked by enumeration of all the possible game
    endings (`backend/tests/test_vtes_rules_play.py`).
    """
    if vp is None or vp < minimum:
        return None
    table_total = player_count - VP_STEP if vp % 1 == VP_STEP else player_count
    if vp > table_total - vp:
        return True
    return None


def game_win_issues(
    player_count: int,
    vp: float | None,
    declared: bool | None,
    *,
    is_final: bool = False,
) -> list[Cause]:
    """What contradicts the declared GW (A4).

    A GW implies at least 2 VP, hence VP entered; a certain GW cannot be declared
    absent. A GW left empty is never an error: the service resolves it with
    `resolved_game_win`. In a final, the GW is the victory of the tournament (3.7.5): it
    is declared from `FINAL_WIN_MINIMUM_VP`.
    """
    minimum = FINAL_WIN_MINIMUM_VP if is_final else GAME_WIN_MINIMUM_VP
    if declared is True and vp is None:
        return [
            Cause(
                f"Game Win with no VP recorded: at least {_vp(minimum)} are needed.",
                code="game_win_without_victory_points",
                minimum=minimum,
            )
        ]
    if declared is True and vp < minimum:
        return [
            Cause(
                f"Game Win with {_vp(vp)} VP: at least {_vp(minimum)} are needed.",
                code="game_win_too_few_victory_points",
                victory_points=vp,
                minimum=minimum,
            )
        ]
    if declared is False and certain_game_win(player_count, vp):
        return [
            Cause(
                f"{_vp(vp)} VP at a table of {player_count} players: alone in the "
                f"lead with at least {_vp(GAME_WIN_MINIMUM_VP)} VP, the Game Win "
                "is certain.",
                code="game_win_certain",
                victory_points=vp,
                players_count=player_count,
                minimum=GAME_WIN_MINIMUM_VP,
            )
        ]
    return []


def resolved_game_win(
    player_count: int, vp: float | None, declared: bool | None
) -> bool | None:
    """The GW to record: the declaration, or failing that the certain GW."""
    return declared if declared is not None else certain_game_win(player_count, vp)


# --------------------------------------------------------------------------
# Rounds and tournaments (Lot 7)
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class RoundResult:
    """My participation in a round, reduced to what the rules look at."""

    deck_id: int | None
    victory_points: float | None
    game_win: bool | None


@dataclass(frozen=True)
class TournamentTally:
    """My record of a tournament (A12): GW and VP of the preliminaries, then the final.

    The order is that of the VEKN ranking of the preliminaries, reduced to its first two
    criteria (3.1; TP are not tracked). `final_*` are null without a final.
    """

    preliminary_game_wins: int
    preliminary_victory_points: float
    rounds_played: int
    final_victory_points: float | None
    final_game_win: bool | None


def round_issues(
    round_type: RoundType,
    in_tournament: bool,
    round_number: int | None,
    round_count: int | None = None,
) -> list[Cause]:
    """Tournament and round go together (A6).

    A game outside a tournament is casual; a tournament game is a numbered preliminary
    or an unnumbered final. The number does not exceed the number of planned rounds, if
    known. The uniqueness of a round among my games of the tournament is the business of
    the database indexes.
    """
    issues: list[Cause] = []
    if round_type is RoundType.CASUAL and in_tournament:
        issues.append(
            Cause(
                "A tournament game is a preliminary or a final, not a casual game.",
                code="round_casual_in_tournament",
            )
        )
    if round_type is not RoundType.CASUAL and not in_tournament:
        issues.append(
            Cause(
                "A preliminary or a final belongs to a tournament.",
                code="round_without_tournament",
            )
        )
    if round_type is RoundType.PRELIMINARY and round_number is None:
        issues.append(
            Cause("A preliminary round has its number.", code="round_number_missing")
        )
    if round_type is not RoundType.PRELIMINARY and round_number is not None:
        issues.append(
            Cause(
                "Only a preliminary round has a number.",
                code="round_number_not_allowed",
            )
        )
    if (
        round_type is RoundType.PRELIMINARY
        and round_number is not None
        and round_count is not None
        and round_number > round_count
    ):
        issues.append(
            Cause(
                f"Round {round_number} of a tournament with {round_count} round(s).",
                code="round_number_above_count",
                round_number=round_number,
                rounds_count=round_count,
            )
        )
    return issues


@dataclass(frozen=True)
class TableLine:
    """A table line, once the player is resolved into an identifier. A line of an
    unnamed opponent (Lot 8, P6) has no player.
    """

    player_id: int | None
    is_me: bool
    seat: int | None


def table_issues(player_count: int, lines: Iterable[TableLine]) -> list[Cause]:
    """A table holds together (A2, A5): exactly one “Moi” line, no player or seat
    repeated (a line without a player has no identity to repeat), at most
    `player_count` lines and seats.

    To call **after** the players are resolved: an opponent designated once by
    identifier and once by client reference, or a “Moi” designated by its identifier,
    are only seen once resolved.
    """
    lines = list(lines)
    issues: list[Cause] = []
    mine = sum(1 for line in lines if line.is_me)
    if mine == 0:
        issues.append(
            Cause("The table does not include my seat.", code="table_without_me")
        )
    elif mine > 1:
        issues.append(
            Cause("The table includes me more than once.", code="table_me_repeated")
        )
    players = [line.player_id for line in lines if line.player_id is not None]
    if len(players) != len(set(players)):
        issues.append(
            Cause(
                "The table names the same player more than once.",
                code="table_player_repeated",
            )
        )
    seats = [line.seat for line in lines if line.seat is not None]
    if len(seats) != len(set(seats)):
        issues.append(
            Cause(
                "Two players at the table have the same seat.",
                code="table_seat_repeated",
            )
        )
    if len(lines) > player_count:
        issues.append(
            Cause(
                f"{len(lines)} lines for a table of {player_count} players.",
                code="table_too_many_lines",
                lines_count=len(lines),
                players_count=player_count,
            )
        )
    if any(seat > player_count for seat in seats):
        issues.append(
            Cause(
                f"Seat beyond the table: {player_count} players, seats 1 to "
                f"{player_count}.",
                code="table_seat_out_of_range",
                players_count=player_count,
            )
        )
    return issues


def date_range_issues(start_date: date, end_date: date | None) -> list[Cause]:
    """A tournament does not end before it has started."""
    if end_date is not None and end_date < start_date:
        return [
            Cause(
                f"The tournament ends ({end_date.isoformat()}) before it starts "
                f"({start_date.isoformat()}).",
                code="tournament_ends_before_start",
                starts_on=start_date.isoformat(),
                ends_on=end_date.isoformat(),
            )
        ]
    return []


def _deck_label(deck_id: int, labels: Mapping[int, str]) -> str:
    return labels.get(deck_id, f"deck {deck_id}")


def _deck_list(deck_ids: Iterable[int], labels: Mapping[int, str]) -> str:
    return ", ".join(sorted(_deck_label(deck_id, labels) for deck_id in deck_ids))


def mono_deck_issues(
    deck_ids: Iterable[int | None], labels: Mapping[int, str] | None = None
) -> list[Cause]:
    """A single-deck tournament is played with a single deck, final included (A7).

    `deck_ids`: the decks of **my** participations; a deck lent to an opponent is not
    among them (P4). A round without a deck entered is ignored. `labels` gives the name
    of the decks for the message.
    """
    distinct = {deck_id for deck_id in deck_ids if deck_id is not None}
    if len(distinct) <= 1:
        return []
    decks = _deck_list(distinct, labels or {})
    return [
        Cause(
            f"Single-deck tournament played with several decks: {decks}.",
            code="tournament_single_deck_broken",
            decks=decks,
        )
    ]


def multi_deck_tier_issues(
    deck_policy: DeckPolicy, event_tier: EventTier
) -> list[Cause]:
    """Multi-deck is forbidden at three championship tiers (3.1.5, A11)."""
    if deck_policy is DeckPolicy.MULTI and event_tier in MULTI_DECK_FORBIDDEN_TIERS:
        return [
            Cause(
                "Multi-deck is forbidden in a national championship, a Grand Prix "
                "and a continental championship.",
                code="multi_deck_tier_forbidden",
            )
        ]
    return []


def final_deck_rule_issues(
    deck_policy: DeckPolicy, rule: FinalDeckRule | None
) -> list[Cause]:
    """A final deck rule only makes sense in multi-deck (3.1.5a, A11)."""
    if deck_policy is DeckPolicy.MONO and rule is not None:
        return [
            Cause(
                "Final deck rule announced for a single-deck tournament: it only "
                "applies to multi-deck.",
                code="final_deck_rule_without_multi_deck",
            )
        ]
    return []


def admissible_final_decks(
    rule: FinalDeckRule | None, preliminaries: Iterable[RoundResult]
) -> set[int] | None:
    """The decks my final can play in multi-deck (3.1.5a, A11).

    `None` when nothing can be checked: rule unknown, no preliminary played with a deck,
    or an incomplete entry that could change the answer. An empty set does not occur,
    but would not say the same thing (no deck admitted).

    * free choice: any deck of my preliminaries. A round without a deck entered may have
      been played with any: nothing can be checked.
    * best deck: that of my best round, compared by GW then VP. TP, the third criterion,
      is not tracked: all decks tied on GW and VP are admitted, like the outcome of the
      draw of lots that would break the tie. A GW not entered counts as “no GW”.

    The check can be more permissive than the rules, never stricter: a round whose VP
    are missing may be the best, its deck is admitted; a round without a deck that could
    equal the best (missing VP, or a score at least equal) makes the check impossible,
    since the deck it would impose is unknown.
    """
    played = [round_ for round_ in preliminaries if round_.deck_id is not None]
    deckless = [round_ for round_ in preliminaries if round_.deck_id is None]
    if rule is None or not played:
        return None
    if rule is FinalDeckRule.FREE_CHOICE:
        return None if deckless else {round_.deck_id for round_ in played}

    def score(round_: RoundResult) -> tuple[bool, float]:
        return (round_.game_win is True, round_.victory_points or 0.0)

    known = [round_ for round_ in played if round_.victory_points is not None]
    unknown = {round_.deck_id for round_ in played if round_.victory_points is None}
    best = max((score(round_) for round_ in known), default=None)
    for round_ in deckless:
        if best is None or round_.victory_points is None or score(round_) >= best:
            return None
    return unknown | {round_.deck_id for round_ in known if score(round_) == best}


def final_deck_issues(
    rule: FinalDeckRule | None,
    preliminaries: Iterable[RoundResult],
    final_deck_id: int | None,
    labels: Mapping[int, str] | None = None,
) -> list[Cause]:
    """The deck of my final complies with the announced rule (A11).

    A final without a deck entered is not checked, nor is a final whose admitted decks
    cannot be computed (`admissible_final_decks` at `None`). The message names the
    admitted deck or decks.
    """
    admissible = admissible_final_decks(rule, preliminaries)
    if final_deck_id is None or admissible is None or final_deck_id in admissible:
        return []
    labels = labels or {}
    played = _deck_label(final_deck_id, labels)
    allowed = _deck_list(admissible, labels)
    if rule is FinalDeckRule.FREE_CHOICE:
        return [
            Cause(
                f"Final played with {played}, which played no preliminary; "
                f"deck(s) allowed: {allowed}.",
                code="final_deck_not_played_before",
                deck_name=played,
                decks=allowed,
            )
        ]
    return [
        Cause(
            f"Final played with {played}; best deck of the preliminaries: {allowed}.",
            code="final_deck_not_best",
            deck_name=played,
            decks=allowed,
        )
    ]


def ranking_issues(
    my_ranking: int | None,
    player_count: int | None,
    played_final: bool,
    final_game_win: bool | None,
) -> list[Cause]:
    """My recorded final ranking is plausible (3.7.5, A12).

    It does not exceed the number of players; a finalist is ranked from 1 to 5 (the
    beaten ones are tied second in the rules, but many organisers publish a complete
    order); a GW in a final implies victory, since it requires strictly the most VP of
    the table. The converse is not checked: a final is won without a GW, with 1.5 VP
    alone in the lead.
    """
    if my_ranking is None:
        return []
    issues: list[Cause] = []
    if player_count is not None and my_ranking > player_count:
        issues.append(
            Cause(
                f"Ranked {my_ranking} in a tournament of {player_count} players.",
                code="ranking_above_player_count",
                ranking=my_ranking,
                players_count=player_count,
            )
        )
    if played_final and my_ranking > FINAL_TABLE_SIZE:
        issues.append(
            Cause(
                f"Ranked {my_ranking} after playing the final: a finalist ends "
                f"between 1 and {FINAL_TABLE_SIZE}.",
                code="ranking_finalist_out_of_range",
                ranking=my_ranking,
                maximum=FINAL_TABLE_SIZE,
            )
        )
    if played_final and final_game_win is True and my_ranking != 1:
        issues.append(
            Cause(
                f"Ranked {my_ranking} with a Game Win in the final: the GW of the "
                "final gives the victory.",
                code="ranking_final_winner_not_first",
                ranking=my_ranking,
            )
        )
    return issues


def tournament_summary(
    preliminaries: Iterable[RoundResult], final: RoundResult | None
) -> TournamentTally:
    """My record of a tournament (A12). VP not entered count as 0."""
    rounds = list(preliminaries)
    return TournamentTally(
        preliminary_game_wins=sum(1 for r in rounds if r.game_win is True),
        preliminary_victory_points=sum(r.victory_points or 0.0 for r in rounds),
        rounds_played=len(rounds),
        final_victory_points=None if final is None else final.victory_points or 0.0,
        final_game_win=None if final is None else final.game_win is True,
    )


# --------------------------------------------------------------------------
# Card loans (Lot 14b, D12)
# --------------------------------------------------------------------------
#
# A card lent from a deck stays counted there, as owned, for the whole loan; as long as
# one of its loans runs, the deck is not played in a national championship, a Grand Prix
# or a continental championship, like multi-deck at these tiers (3.1.5). It is a
# convention of the tool, decided by the user on 2026-12-17 and linked by them to the
# VEKN proxy rule (4.5): without its card, the deck could only be played with a proxy.
#
# Dates are calendar days, without time or time zone, like those of a tournament, and
# the rule looks at the whole tournament, from the first to the last day (C9 of the lot
# plan): a deck is registered for the whole event. A loan line runs from the day of the
# loan, included, to the day of the return that settles it, excluded: a card returned on
# a day is back that day. TypeScript twin in `frontend/src/offline/vtes/` (step C1 of
# the lot), on the common case table `backend/tests/fixtures/lent_deck_cases.json`.
#
# Since v2.5.1 (D25), the refusal says how many copies are out: D12 counts the loan
# lines (`LentCopies`), and the screen puts this number in bold by reading “N lent
# cards” in front of “during the tournament” (C50). Any change to the text follows the
# common table, section “messages”.

LENT_DECK_FORBIDDEN_TIERS = frozenset(
    {
        EventTier.NATIONAL_CHAMPIONSHIP,
        EventTier.GRAND_PRIX,
        EventTier.CONTINENTAL_CHAMPIONSHIP,
    }
)
"""Tiers where a deck is not played while one of its cards is lent (D12). The same as
`MULTI_DECK_FORBIDDEN_TIERS`, but a separate rule: one can change without the other.
"""


@dataclass(frozen=True)
class LoanSpan:
    """The duration of a loan line from a deck: from the day of the loan, included, to
    the day of the return that settled it, excluded; `closed_on` null as long as it
    runs.
    """

    lent_on: date
    closed_on: date | None


def loan_line_closed_on(
    quantity: int, returns: Iterable[tuple[date, int]]
) -> date | None:
    """The day a line of `quantity` copies was entirely returned, or `None` if it is
    still running.

    `returns` gives each return, (day, copies), in any order: the line is settled on the
    first day the sum of the returns reaches its quantity. A partial return does not
    settle it: a single copy still lent is enough for the loan to run (D12).
    """
    if quantity < 1:
        raise ValueError(f"Loan line with no copy: {quantity}.")
    remaining = quantity
    for returned_on, count in sorted(returns):
        remaining -= count
        if remaining <= 0:
            return returned_on
    return None


def loan_runs_during(span: LoanSpan, start: date, end: date | None) -> bool:
    """True if the line runs at least one day of the tournament, from `start` to `end`
    included (`end` null: the tournament lasts one day).
    """
    last = start if end is None else max(start, end)
    first = max(start, span.lent_on)
    if first > last:
        return False
    return span.closed_on is None or span.closed_on > first


@dataclass(frozen=True)
class LentCopies:
    """A loan line from a deck (D12): the day of the loan, its copies and its returns,
    (day, copies).
    """

    lent_on: date
    quantity: int
    returns: tuple[tuple[date, int], ...] = ()


def lent_copies_during(copies: LentCopies, start: date, end: date | None) -> int:
    """Copies of the loan line out at least one day of the tournament, from `start` to
    `end` included (`end` null or before `start`: a single day).

    A card never comes back by itself onto a line: it is therefore the number out on the
    first day the line and the tournament overlap. Zero if the line is lent after the
    last day; otherwise its quantity minus the returns made at the latest on that first
    day (a card returned on a day is back that day), never below zero.
    """
    last = start if end is None else max(start, end)
    first = max(start, copies.lent_on)
    if first > last:
        return 0
    returned = sum(count for day, count in copies.returns if day <= first)
    return max(copies.quantity - returned, 0)


def tournament_lent_count(
    lines: Iterable[LentCopies], start: date, end: date | None
) -> int:
    """Cards lent from the deck during the tournament: the sum of its lines.

    A copy returned then lent again during a tournament of several days, on two lines,
    counts twice: nothing says it is the same one (C47).
    """
    return sum(lent_copies_during(line, start, end) for line in lines)


def lent_deck_issues(
    event_tier: EventTier,
    start: date,
    end: date | None,
    lines: Iterable[LentCopies],
    label: str | None = None,
) -> list[Cause]:
    """D12: a deck of which a lent card runs during the tournament is not played there,
    at three championship tiers.

    `lines`: the loan lines **from this deck**, returned or not; a line lent from a
    storage location is not among them, nor is the part of a line the deck left on its
    storage location (D14). `label` names the deck in the message
    (`name#discriminator`).
    """
    if event_tier not in LENT_DECK_FORBIDDEN_TIERS:
        return []
    count = tournament_lent_count(lines, start, end)
    if count == 0:
        return []
    cards, held, stand_in = (
        ("lent card", "the card is on loan", "a proxy in its place, it")
        if count == 1
        else ("lent cards", "they are on loan", "proxies in their place, it")
    )
    return [
        Cause(
            f"{label or 'This deck'} has {count} {cards} during the tournament: it "
            "cannot be played in a national championship, a Grand Prix or a "
            f"continental championship while {held} (with {stand_in} would not be "
            "allowed).",
            code="deck_has_lent_cards",
            name=label,
            cards_count=count,
        )
    ]


# --------------------------------------------------------------------------
# Proxies in championships (Lot 14b, D20, VEKN 4.5)
# --------------------------------------------------------------------------
#
# “The organiser of an event that is not National Championship, Grand Prix or a
# Continental Championship can choose to allow proxy cards in their event” (VEKN
# tournament rules, 4.5, reread by the user on 2026-12-21): at these three tiers, no
# proxy. This is a VEKN rule, not a convention of the tool like D12.
#
# A borrowed card that takes the place of a proxy counts as a real card (D19, D20). The
# deck line already counts it among its real copies (`quantity - proxy_quantity`) as
# long as the borrowing runs: its `proxy_quantity` went down when the card came in and
# goes back up on its return (C20, C21 of the lot plan). For a tournament, the rule
# looks at the whole tournament, like D15: a borrowed card only counts if it is in the
# deck **from the first to the last day**, borrowed at the latest on the first day and
# not yet returned on the last (a card returned on a day is gone that day). Each deck
# line is therefore judged again from its proxies of today and its borrowings, returned
# or not (`tournament_proxy_count`). TypeScript twin in `frontend/src/offline/vtes/`
# (step C2 of the lot), on the common case table
# `backend/tests/fixtures/proxy_deck_cases.json`.

PROXY_FORBIDDEN_TIERS = frozenset(
    {
        EventTier.NATIONAL_CHAMPIONSHIP,
        EventTier.GRAND_PRIX,
        EventTier.CONTINENTAL_CHAMPIONSHIP,
    }
)
"""Tiers where a deck plays no proxy (VEKN 4.5, D20). The same as
`MULTI_DECK_FORBIDDEN_TIERS` and `LENT_DECK_FORBIDDEN_TIERS`, but a separate rule:
one can change without the others.
"""


@dataclass(frozen=True)
class BorrowedCopies:
    """A borrowing line assigned to a deck line (D19): its copies, the day of the
    borrowing and its returns, (day, copies).
    """

    lent_on: date
    quantity: int
    returns: tuple[tuple[date, int], ...] = ()


@dataclass(frozen=True)
class DeckProxyLine:
    """A deck line: its proxies **of today** (`proxy_quantity`, already reduced by the
    borrowed copies it still holds) and the borrowing lines that serve or served it.
    """

    proxy_quantity: int
    borrowed: tuple[BorrowedCopies, ...] = ()


def borrowed_outstanding(copies: BorrowedCopies) -> int:
    """Copies of the borrowing line still in the deck: its quantity minus all its
    returns, whatever their date (the return put a proxy back in their place as soon
    as it was entered). Never below zero.
    """
    return max(copies.quantity - sum(count for _, count in copies.returns), 0)


def borrowed_throughout(copies: BorrowedCopies, start: date, end: date | None) -> int:
    """Copies of the borrowing line present in the deck every day of the tournament,
    from `start` to `end` included (`end` null or before `start`: a single day).

    Zero if the borrowing dates from after the first day; otherwise the quantity minus
    the returns made at the latest on the last day (a card returned on the last day is
    no longer there that day).
    """
    last = start if end is None else max(start, end)
    if copies.lent_on > start:
        return 0
    returned = sum(count for day, count in copies.returns if day <= last)
    return max(copies.quantity - returned, 0)


def tournament_proxy_count(
    lines: Iterable[DeckProxyLine], start: date, end: date | None
) -> int:
    """Proxies the deck plays for the whole tournament.

    Per line: its proxies of today, plus the borrowed copies it still holds (without
    them, those would be proxies), minus those that are in the deck from the first to
    the last day; never below zero (a line modified since the tournament does not give a
    proxy back to another one).
    """
    total = 0
    for line in lines:
        held = sum(borrowed_outstanding(copies) for copies in line.borrowed)
        covered = sum(
            borrowed_throughout(copies, start, end) for copies in line.borrowed
        )
        total += max(line.proxy_quantity + held - covered, 0)
    return total


def proxy_deck_issues(
    event_tier: EventTier,
    start: date,
    end: date | None,
    lines: Iterable[DeckProxyLine],
    label: str | None = None,
) -> list[Cause]:
    """D20: a deck that plays a proxy is not played in a national championship, a Grand
    Prix or a continental championship (VEKN 4.5).

    `lines`: the lines of the deck (live, or frozen for a deleted deck), each with its
    borrowings; a line without proxy or borrowing can be omitted. `label` names the deck
    in the message (`name#discriminator`).
    """
    if event_tier not in PROXY_FORBIDDEN_TIERS:
        return []
    count = tournament_proxy_count(lines, start, end)
    if count == 0:
        return []
    cards = "proxy card" if count == 1 else "proxy cards"
    return [
        Cause(
            f"{label or 'This deck'} plays {count} {cards} during the tournament: "
            "proxies are not allowed in a national championship, a Grand Prix or a "
            "continental championship (VEKN 4.5). A borrowed card only counts as "
            "real if it is in the deck from the first to the last day of the "
            "tournament.",
            code="deck_has_proxies",
            name=label,
            cards_count=count,
        )
    ]


# --------------------------------------------------------------------------
# Sect and requirements of cards (Search lot, P13 and P15)
# --------------------------------------------------------------------------
#
# Two readings of the catalogue made only once, on the server side: the sect of a crypt
# card, derived from its text at import (krcg does not publish it), and the requirement
# of a library card (`vteslibmeta.csv` of vtescsv), read on every output of `GET
# /cartes`. The client only compares lists: neither of these two rules has a TypeScript
# twin. Both follow VDB (`smeea/vdb`, `update/generate_crypt.py` and
# `update/generate_library.py`, reread on 2026-11-03), except for the differences each
# docstring points out.

SECTS: tuple[str, ...] = (
    "Camarilla",
    "Sabbat",
    "Laibon",
    "Independent",
    "Anarch",
    "Imbued",
)
"""Canonical names of the sects, in VDB's order. They are also the names of the `sect`
table and those of the sects required by a library card: the client compares both
sides with the same vocabulary.
"""

IMBUED_SECT = "Imbued"

_SECT_BY_KEY = {sect.casefold(): sect for sect in SECTS}
_VAMPIRE_SECTS = frozenset(SECTS) - {IMBUED_SECT}
_WORDS = re.compile(r"\W+")


def crypt_sect(card_text: str | None, *, imbued: bool) -> str | None:
    """Sect of a crypt card, derived from the text as VDB does (P13).

    An *imbued* is “Imbued”. A vampire takes the first word of its text, or the second
    when the first is “Advanced” (“Advanced, Sabbat: …”), if it names one of the five
    vampire sects; the case is normalised. Otherwise `None`: the import flags the card,
    it does not guess.

    An *advanced* whose merged text (`[MERGED]`) changes sect keeps that of its face, as
    in VDB: six cards as of 2026-11-03, listed in
    `backend/tests/fixtures/crypt_sect_cases.json`.
    """
    if imbued:
        return IMBUED_SECT
    words = [word for word in _WORDS.split(card_text or "") if word]
    if words[:1] == ["Advanced"]:
        words = words[1:]
    sect = _SECT_BY_KEY.get(words[0].casefold()) if words else None
    return sect if sect in _VAMPIRE_SECTS else None


TITLE_SECTS: Mapping[str, tuple[str, str]] = {
    "primogen": ("Primogen", "Camarilla"),
    "prince": ("Prince", "Camarilla"),
    "justicar": ("Justicar", "Camarilla"),
    "imperator": ("Imperator", "Camarilla"),
    "inner circle": ("Inner Circle", "Camarilla"),
    "bishop": ("Bishop", "Sabbat"),
    "archbishop": ("Archbishop", "Sabbat"),
    "priscus": ("Priscus", "Sabbat"),
    "cardinal": ("Cardinal", "Sabbat"),
    "regent": ("Regent", "Sabbat"),
    "1 vote": ("1 Vote", "Independent"),
    "2 votes": ("2 Votes", "Independent"),
    "magaji": ("Magaji", "Laibon"),
    "kholo": ("Kholo", "Laibon"),
    "baron": ("Baron", "Anarch"),
}
"""Required title (lowercase key, as in `vteslibmeta.csv`) → name of the title as krcg
writes it on vampires (`card.title`), and sect the title implies.

VDB's table (`generate_library.py`, `title_sects`), with one correction: VDB files
“bishop” under the Camarilla, while the bishop is a Sabbat title. No effect on the data
as of 2026-11-03, no line of the file requiring “bishop”; noted in case one appears.
"""

_TITLED = "titled"
_NON_TITLED = "non-titled"
_EXCLUSION = "non-"


@dataclass(frozen=True, slots=True)
class LibraryRequirement:
    """Requirement of a library card towards the vampire that plays it.

    * `sects`: required sects, one **or** the other (“Independent,anarch”), in the order
      of `SECTS`. They include those a required title implies, and take exclusions into
      account (“non-anarch”: any vampire sect except Anarch);
    * `titles`: precise required titles, one or the other, names of `TITLE_SECTS`, in
      the order of the file;
    * `titled`: any title (`titled`); `non_titled`: no title (`non-titled`);
    * `other`: everything else, as written in the file, in order: `non-sterile`,
      `non-red list`, `1 Gehenna`, `capacity 5 or more`, `black hand`, `seraph`… These
      values cannot be filtered in the Search lot.

    Two values of different categories add up (“sabbat,titled”: a Sabbat vampire **and**
    titled).
    """

    sects: tuple[str, ...] = ()
    titles: tuple[str, ...] = ()
    titled: bool = False
    non_titled: bool = False
    other: tuple[str, ...] = ()


@dataclass
class _RequirementParts:
    """Values of a requirement sorted by category, before composition."""

    sects: set[str] = field(default_factory=set)
    excluded: set[str] = field(default_factory=set)
    titles: list[str] = field(default_factory=list)
    flags: dict[str, bool] = field(
        default_factory=lambda: {_TITLED: False, _NON_TITLED: False}
    )
    other: list[str] = field(default_factory=list)

    def add(self, value: str) -> None:
        key = value.casefold()
        excluded = _SECT_BY_KEY.get(key.removeprefix(_EXCLUSION))
        if key in self.flags:
            self.flags[key] = True
        elif key in _SECT_BY_KEY:
            self.sects.add(_SECT_BY_KEY[key])
        elif key.startswith(_EXCLUSION) and excluded is not None:
            self.excluded.add(excluded)
        elif key in TITLE_SECTS:
            title, sect = TITLE_SECTS[key]
            self.sects.add(sect)
            self.titles.append(title)
        else:
            self.other.append(value)

    def required_sects(self) -> tuple[str, ...]:
        """Required sects, one or the other. An exclusion is removed from the sects
        required elsewhere; if there are none, it is read on the five vampire sects
        (`non-anarch`: Camarilla, Sabbat, Laibon or Independent; not Imbued, these
        cards targeting a vampire).
        """
        base = self.sects or (_VAMPIRE_SECTS if self.excluded else set())
        return tuple(sect for sect in SECTS if sect in base - self.excluded)


def library_requirement(raw: str | None) -> LibraryRequirement:
    """Splits a raw requirement of `vteslibmeta.csv` (Search lot, P15).

    Comma-separated values, compared without regard to case or edge spaces
    (“Independent” and “independent”). A required title implies its sect
    (`TITLE_SECTS`): a card that requires a Prince requires a Camarilla vampire. A sect
    exclusion (“non-anarch”) requires any **other** vampire sect, decided by the user on
    2026-11-03: the card answers neither to Anarch nor to “not required”, but to each of
    the four other vampire sects; with a sect required elsewhere (“non-anarch,prince”),
    it restricts it instead of widening it. `None` or an empty string: no requirement.

    Difference from VDB: VDB reads exclusions by substring, so that a “non-anarch” card
    answers there neither to “not required” (as here) nor to Camarilla or Sabbat (unlike
    here).
    """
    parts = _RequirementParts()
    for value in (part.strip() for part in (raw or "").split(",")):
        if value:
            parts.add(value)
    return LibraryRequirement(
        sects=parts.required_sects(),
        titles=tuple(dict.fromkeys(parts.titles)),
        titled=parts.flags[_TITLED],
        non_titled=parts.flags[_NON_TITLED],
        other=tuple(dict.fromkeys(parts.other)),
    )
