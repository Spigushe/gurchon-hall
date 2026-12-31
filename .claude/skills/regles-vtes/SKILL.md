---
name: regles-vtes
description: VtES business rules to validate decks, scores and tournaments, with sourced lookup of cards and rulings through Primogen: deck legality, VP, Game Win, single/multi-deck, final deck, entered standings. Business source of truth, to be exposed as testable pure functions. Explicitly marks any rule not confirmed by the VEKN rules.
---

# VtES business rules

> Truthfulness principle: rules marked **[à confirmer]** are not
> established with certainty. Never code them as definitive: make them
> **configurable**, document them, and flag the doubt. Check against the VEKN
> rules in force before freezing them.

## Lookup with Primogen

The project's Primogen MCP is configured in `.mcp.json` at
`https://mcp.krcg.org/mcp`. When it is available, use it as a research
aid on VtES cards, rulings and rules: `vtes_cards` for a card,
`vtes_rules_case` for a rules question, `vtes_rules_search` and
`vtes_rules_read` for the documents, and `vtes_rulings_archive` for the history.
The deck, statistics, meta and events tools serve the corresponding content
questions, not to define a rule of the product.

Primogen makes lookup and citation easier, but its answer is not by itself
an authority: for a tournament or game rule, check the official
VEKN document in force and distinguish the official text from an interpretation,
a ruling or an unofficial advanced rule. Decisions already settled
in `CLAUDE.md` and the tool's own choices remain the priority for
implementation. If the MCP is not accessible, say so rather than
claiming to have consulted it.

Do not call `vtes_feedback` without an explicit request: it creates a public ticket.
Do not attempt to access Archon data reserved for members without
explicitly authorised authentication. For protected card texts,
prefer a reference and a short excerpt needed for the analysis rather than
reproducing the full text.

The game and tournament rules below were reread on 2026-10-28 in
the VEKN tournament rules (vekn.net/tournament-rules, sections in
brackets) and adopted for Lot 7 (P1 of `docs/lots/07-parties/plan.md`): they
are no longer **[à confirmer]**. §5 of CLAUDE.md is their reference version.

## Rules

- **Legal deck** (coded since Lot 2): crypt ≥ 12 cards; crypt limited to
  two **adjacent** groups at most (group "Any" neutral); library between 60 and
  90 cards (inclusive); no banned card (from `banned_on`, that day included);
  no card not yet legal (playable from `legal_from`, that day included;
  without a date, legal). Proxies count in the totals. Everything is read at an
  evaluation date passed as a parameter, never from the clock.
- **Table**: 4 or 5 players in tournaments. The tool accepts 2 to 6 players per
  game (input bound, not a VEKN rule).
- **Victory Points** (3.7.2): 1 VP to the predator when its prey is ousted; 1 VP
  to the last survivor; 0.5 VP to each player still in play at time; 0.5 VP
  to a player who withdraws. Multiples of 0.5; a table of *n* players
  distributes at most *n* VP, so a player never exceeds *n*.
- **Game Win** (3.7.1): at least **2 VP**, at any table, and strictly more than
  each of the others; no GW on a tie for the lead. **Certain GW**: at least
  2 VP and more than half of the VP the table can distribute, that is *n*, or
  *n* − 0.5 when my VP are not whole (the player is necessarily alone in the
  lead). Thresholds: 2 VP at two and three, 2.5 VP at four and five, 3.5 VP at
  six. **Rule deduced, not written** in the 3.7.2 scale (correction of
  2026-11-02, decided by the user; it set 3 VP at five): a
  half VP only comes from an end at time (at least two survivors at 0.5 VP,
  total ≤ *n* − 1) or from a withdrawal (0.5 to the player, nothing to the predator, total
  ≤ *n* − 0.5). The test `test_certain_game_win_matches_every_possible_end_of_game`
  confronts it with the enumeration of all game endings, from two to six
  players: a lower threshold would be wrong, a higher one would let
  a certain GW slip through. A rule of the tool, not of the VEKN: a GW declared without entered VP
  is refused.
- **Tournament points** (3.7.3): 60 / 48 / 36 / 24 / 12 by rank, 60 / 48 /
  24 / 12 at four, ties averaged. **Not tracked** by the tool (P7): do not
  compute them, do not enter a table placing.
- **Tracking from the player's point of view only** (P7): one enters one's own VP and GW;
  never an opponent's score or GW. An opponent only has a name, a seat
  and, if they play one of my lent decks, that deck (P4).
- **Tournament** (3.1, 3.7.5): at least three preliminary rounds (guideline, not
  a constraint), then a final of **five**, optional under 8 players. Preliminary
  standings by GW, VP, then TP (the tool stops at VP). Winner: the
  most VP in the final only; the other finalists are tied second,
  but the tool accepts an entered ranking from 2 to 5.
- **Single-deck**: all my participations in a single-deck tournament, final
  included, reference the **same** deck, "my" designating the `is_me` player of the
  account that owns the tournament (Lot 6). A deck lent to an opponent does not
  enter the check.
- **Multi-deck** (3.1.5): free deck per round, **forbidden** in national
  championship, Grand Prix and continental championship. No 12-player limit.
- **Final deck in multi-deck** (3.1.5a), according to the rule announced by
  the organiser: **best deck** = deck of my best preliminary round,
  compared by GW then VP (TP not being tracked, all decks tied on
  GW and VP are admitted, as is the outcome of a random draw); **free choice** =
  any deck from my preliminaries. Rule not announced, or no
  preliminary with a deck: nothing to check. An incomplete entry never
  causes a refusal: in free choice, a round without a deck makes the check
  impossible; in best deck, a round without VP may be the best (its
  deck is admitted), and a round without a deck that could equal the best makes
  the check impossible. The check may be more permissive than the
  rules, never stricter.
- **Entered final ranking**: at most the number of players in the tournament; from 1 to 5
  if I played the final; 1 if I have the GW there (the final GW implies
  victory). The converse is not checked: a final can be won without a GW with
  1.5 VP alone in the lead. The check is run again when the final changes.
- **Table**: exactly one "Me" row, distinct players and seats, at most
  `player_count` rows and seats; to be checked once the players are resolved.

## Implementation shape

**Pure and testable** functions, independent of the HTTP transport, reused
by the back end and covered by `qa-tests`. Everything lives in
`backend/app/services/vtes_rules.py`.

Legality (Lot 2): `deck_issues`, `deck_is_legal`, `group_issues`,
`banned_cards`, `not_yet_legal_cards`, `card_label`; cards circulate there as
already formed labels ("Theo Bell (G2, Adv)"), a name alone not designating a
crypt card.

Cards alone (Search lot, step A1, tests in `backend/tests/test_vtes_rules_catalog.py`
on three case tables of `backend/tests/fixtures/`):

```python
class CardLegality(NamedTuple): banned: bool; not_yet_legal: bool  # not mutually exclusive
def card_legality(banned_on: date | None, legal_from: date | None, on: date) -> CardLegality: ...
def crypt_sect(card_text: str | None, *, imbued: bool) -> str | None: ...
def library_requirement(raw: str | None) -> LibraryRequirement: ...
```

- `card_legality` gives two booleans and not a single verdict: *Playing for
  Keeps*, banned on 1995-11-01 and legal from 1996-01-14, is both at
  once between those dates. `banned_cards` and `not_yet_legal_cards` go through
  the same predicates. Table `card_legality_cases.json`, also read by vitest
  (`cardLegality`, TypeScript twin of `frontend/src/offline/vtes/`).
- `crypt_sect` reads the first word of the text (the second after "Advanced, "),
  like VDB; an *imbued* is "Imbued". An unknown first word returns `None`,
  which the import reports without guessing. A merged *advanced* that changes sect
  keeps that of its face. Table `crypt_sect_cases.json`.
- `library_requirement` splits the `Requirement` column of `vteslibmeta.csv`
  (vtescsv). A title implies its sect (`TITLE_SECTS`, that of VDB except
  "bishop", a Sabbat title here); an exclusion ("non-anarch") requires
  any other vampire sect and restricts a sect required elsewhere;
  Black Hand, Seraph and unknown values stay raw. Table
  `library_requirement_cases.json`.

The last two are read on the server side only (at import for the sect, at
each output of `GET /cartes` for the requirement): the client compares lists
and has no twin.

Score and tournament (Lot 7, delivered at step A2, tests in
`backend/tests/test_vtes_rules_play.py`):

```python
GAME_WIN_MINIMUM_VP = 2.0  # named constant: a change in the rules touches a single line
VP_STEP = 0.5
FINAL_TABLE_SIZE = 5
MULTI_DECK_FORBIDDEN_TIERS: frozenset[EventTier]

@dataclass(frozen=True)
class RoundResult: deck_id: int | None; victory_points: float | None; game_win: bool | None
@dataclass(frozen=True)
class TableLine: player_id: int; is_me: bool; seat: int | None
@dataclass(frozen=True)
class TournamentTally:  # my tally (A12)
    preliminary_game_wins: int; preliminary_victory_points: float; rounds_played: int
    final_victory_points: float | None; final_game_win: bool | None

def vp_issues(player_count: int, vp: float | None) -> list[str]: ...
def certain_game_win(player_count: int, vp: float | None, minimum: float = GAME_WIN_MINIMUM_VP) -> bool | None: ...
def game_win_issues(player_count: int, vp: float | None, declared: bool | None) -> list[str]: ...
def resolved_game_win(player_count: int, vp: float | None, declared: bool | None) -> bool | None: ...
def round_issues(round_type: RoundType, in_tournament: bool, round_number: int | None, round_count: int | None = None) -> list[str]: ...
def table_issues(player_count: int, lines: Iterable[TableLine]) -> list[str]: ...
def date_range_issues(start_date: date, end_date: date | None) -> list[str]: ...
def mono_deck_issues(deck_ids: Iterable[int | None], labels: Mapping[int, str] | None = None) -> list[str]: ...
def multi_deck_tier_issues(deck_policy: DeckPolicy, event_tier: EventTier) -> list[str]: ...
def final_deck_rule_issues(deck_policy: DeckPolicy, rule: FinalDeckRule | None) -> list[str]: ...
def admissible_final_decks(rule: FinalDeckRule | None, preliminaries: Iterable[RoundResult]) -> set[int] | None: ...
def final_deck_issues(rule: FinalDeckRule | None, preliminaries: Iterable[RoundResult], final_deck_id: int | None, labels: Mapping[int, str] | None = None) -> list[str]: ...
def ranking_issues(my_ranking: int | None, player_count: int | None, played_final: bool, final_game_win: bool | None) -> list[str]: ...
def tournament_summary(preliminaries: Iterable[RoundResult], final: RoundResult | None) -> TournamentTally: ...
```

The case table of `certain_game_win` lives in
`backend/tests/fixtures/certain_game_win_cases.json`, shared with the test of
`certainGameWin` on the TypeScript side.

An empty set and `None` do not say the same thing: `None` = nothing that can be
checked, empty set = no deck admitted.

These rules apply **in the service**, on creation as on modification,
never in a schema `model_validator`: through `/sync`, a schema refusal
makes the whole batch fail with a 422, without a verdict (decision of 2026-10-29).

## Do not

- Code a "[à confirmer]" rule as certain.
- Compute TP or ask for a table placing (P7).
- Duplicate these rules in the front end: the front end displays, the back end validates. **Only
  exception** (A14 of the Lot 7 plan): `certainGameWin`, ported into
  `frontend/src/offline/vtes/` to tick the GW offline, tested on the same
  case table as `certain_game_win`. The client suggests, the server decides.
  The Search lot adds a second one, `cardLegality`, to filter the
  catalogue offline: it reads `card_legality_cases.json`, like the Python
  function. Lot 15 (D2) adds a third one, `deckLegality`
  (`frontend/src/offline/vtes/deckLegality.ts`), twin of `_legality_fields`
  and `deck_issues` for the home page, on `deck_legality_cases.json`; without
  catalogue details, its verdict is "unavailable", never "legal".
