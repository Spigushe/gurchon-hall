# Lot 7, games and tournaments: implementation plan

> Status: closed, Lot 7 delivered, checked on a phone on 2026-11-02
> Lot: 7, Games and tournaments
> See also: [handoff/LOT7.md](handoff/LOT7.md)

Lot kick-off brief, on the principle of `docs/lots/06-comptes/plan.md` and of
`docs/lots/04-inventaire/plan.md`. It fixes what is already settled, proposes what
remains to be decided, splits the work by agent and lists what can break. It
does not replace `docs/roadmap.md` (the scope); the formal detail of the schemas
will come from the exported contract (`contracts/openapi.json`).

Written on 2026-10-28 on the `lot7-plan-parties` branch, from `main`
(`319cbc7`, Lot 6 delivered). P1, P2, P3, P5, P6 and P7 were decided by
the user on 2026-10-28, P4, P8 and P9 on 2026-10-29, with a clarification
on P7 in two stages the same day: tracking is done **from the player's point of view
only**, and **without tournament points**; VP and GW are the common
denominator. No proposal remains open. Five more decisions were
taken on 2026-10-29 after the agents' review of A0 to A2 (section
“Agents' review of A0 to A2”).

## Scope

The lot opens the “play” part of the tool (§ 1 of CLAUDE.md, objective 2)
and, above all, the use case that justifies the pilot: **entering a game or a
tournament at the club, without a reliable network** (§ 3, point 2). Until now, the offline
queue has only served the collection and the decks, which are mostly edited
at home. Lot 7 puts it to the test on entries made standing up, between two
rounds, with a phone that loses the bar's Wi-Fi.

It brings:

1. **Games**: when, where, how many players, in which tournament and at which round,
   with which deck, for what result: my VP, my Game Win, my seat.
2. **Tournaments** grouping consecutive games, mono-deck or
   multi-deck, with the VEKN rulebook's checks on the choice of decks
   (P1), my GW and VP record (P7), the number of players and my final
   standing entered by hand (P6).
3. **Opponents and venues**, reduced to names specific to the account.
   An opponent can appear at a table (name, seat, and where relevant one
   of my decks that I lent them, P4), never with a result.
4. **The score and tournament rules** as pure functions (`regles-vtes`
   skill), tested one by one.
5. **Four families of `/sync` operations**, with client references that
   chain: a tournament created offline, its first round, the deck played, also created
   offline the day before.
6. **The screens** on mobile and desktop, from a Claude Design handoff (P3).

What the lot does not do: no cross-cutting statistics (performance per
deck, history per venue: Lot 8); no detailed standings of a table or
a tournament, no performance of the players met, no tournament points
(P7: you enter only your own VP and GW, and your final standing is entered
and checked); no tracking of opponents' own decks (`docs/lots/07-parties/decisions.md`,
decision 3),
no tooled draft tournament (the format is noted, nothing more), no
decklist registration with an organiser, no sharing between
accounts. The deck legality rules do not change, and a game consumes
and reserves no copy of the collection.

### Starting state

The five tables have existed since Lot 1 and have carried their `user_id` since
Lot 6 (D7): `player`, `venue`, `tournament`, `game`, `participation`, all
empty, linked by composite foreign keys (`(x_id, user_id)` to
`(id, user_id)`), so that the database already refuses a game pointing to another
account's deck or tournament. The read and write Pydantic schemas
also exist (`backend/app/schemas/play.py`), but no route exposes them:
they do not appear in the contract and can still change without breaking anyone.

What is missing: no “Me” player exists, not even for the historical
account; `sync_operation` can only resolve a deck created offline (its
only resolvable identifier column is `deck_id`); the CHECKs of the enums
`sync_operation_type` and `sync_resource_kind` only know the current eight types
and four kinds; a tournament knows neither its level, nor its final deck
rule, nor its number of players.

On `backend/vtes.db`, at revision `89695b77ef45`: 28 stock entries,
1 deck, 20 composition lines, 58 operations in the journal, one account.

## The VEKN rules, reread on 2026-10-28 (P1, adopted)

§ 5 of CLAUDE.md marked VP and Game Win **[à confirmer]**. The tournament rules
published by the VEKN (vekn.net/tournament-rules) were reread for this
plan, and the user adopted this survey on 2026-10-28: it replaces § 5 where
they diverge (step A0).

| Rule | VEKN text (section) | § 5 before the lot | What changes |
| --- | --- | --- | --- |
| Ousting VP | 1 VP each time **your prey** is ousted (3.7.2) | “1 VP per ousted player” | clarification: it is the predator who scores |
| Withdrawal | 0.5 VP for a player who withdraws (3.7.2) | absent | added |
| End on time | 0.5 VP to each player not ousted (3.7.2) | same | nothing |
| Last survivor | 1 VP instead of the 0.5 (3.7.2) | “+1 VP” | nothing |
| Game Win | at least **2 VP** and strictly more than any other player; no GW on a tie (3.7.1) | 2 VP with 4 players, 2.5 VP with 5 | **2 VP at any table** |
| Rank at the table | by descending VP; ties: TP averaged (3.7.2, 3.7.3) | absent | mentioned in § 5, **not tracked** (P7) |
| Tournament points | 60 / 48 / 36 / 24 / 12 by rank; with 4 players, 3rd place is empty: 60 / 48 / 24 / 12 (3.7.3) | absent | mentioned in § 5, **not tracked** (P7) |
| Preliminary standings | GW, then VP, then TP (3.1) | “by GW then VP” | TP mentioned as last tie-break, not tracked (P7) |
| Final table | the **five** best ranked (3.1); optional final under 8 players (3.1.6) | “final of 4 or 5” | **5** |
| Winner | most VP **in the final only**; tie broken by the preliminary standings; the other finalists are joint second (3.7.5) | absent | added, check on the entered standing |
| Rounds | at least three preliminary rounds (3.1) | absent | a marker, not a constraint |
| Multi-deck | forbidden in national championship, Grand Prix and continental championship; announced in advance (3.1.5) | “up to 12 players” | **the 12-player limit disappears**; the ban by level is checked |
| Final deck (multi) | the organiser announces before round 1: “best deck” or “free choice” (3.1.5a) | absent | **checked** (A11) |
| Best deck | the deck of the best score **in a single** preliminary **round**, compared by GW, then VP, then TP; perfect tie: drawn at random (3.1.5a) | absent | computed on GW then VP (A11) |
| Free choice | any deck played in the preliminaries (3.1.5a) | absent | checked (A11) |

Two arithmetic consequences, useful as checks: a table of *n*
players hands out at most *n* VP in all (each ousting brings 1 VP to a
single player, the last survivor takes 1, a withdrawal or an end on time
gives fewer), and a single player cannot exceed *n* VP. All VP are
multiples of 0.5. Corollary, the only cross-check possible without the VP of the
others: with more than half of the VP the table can hand out, I am
alone in the lead at my table, so I have the GW as soon as I also have at least 2 VP.
This bound is *n*, and *n* − 0.5 when my VP are not whole: a
half VP implies an end on time (at least two survivors at 0.5 VP, so at
least 1 VP less in total) or a withdrawal (0.5 VP to the player, nothing to their
predator, so 0.5 VP less). The rulebook does not say so, it is a
deduction from the scoring scale (correction of 2026-11-02, see A4).

**What is tracked (P7).** My VP and my GW, nothing else: neither the VP of
opponents, nor my place at the table, nor tournament points. VP and GW are
the common denominator, what every player knows about their game on getting up from the
table and what every organiser publishes. The GW is declared; the corollary
above allows it to be deduced in one case (2.5 VP with four or five
players, 3.5 VP with six) and a declaration that contradicts it to be refused. TP only comes into
the rulebook as a last tie-break, for the preliminary standings
and the best deck in the final: these tie-breaks are done here on
GW then VP, and a tie that remained is not broken.

## Architect's decisions

Taken by this plan because they follow from what is already settled;
A4, A5, A12, A13 and A14 were rewritten on 2026-10-29 after the two
clarifications on P7. They can be reopened at the user's request.

- **A1: “Me” always exists.** Each account has exactly one `is_me`
  player, created by the server: by migration R10 for existing
  accounts, by `create_account` in the registration transaction for
  later ones (route and `manage_accounts.py create`). Its initial name is the
  account's `username`, editable afterwards. `is_me` leaves `PlayerCreate` and
  `PlayerUpdate`: no route makes or removes a “Me”, and it cannot be
  deleted (409). The partial unique index `ux_player_is_me` remains the
  last safety net.
- **A2: A game always contains my participation.** We track “my”
  games (`docs/lots/07-parties/decisions.md`, decision 3): a game without “Me” makes no sense here.
  `GameCreate` and the table replacement require exactly one participation
  of “Me” (422 otherwise).
- **A3: The table is replaced as a whole.** A game is entered in one go
  (`GameCreate` already carries its participations) and is corrected the same way:
  `PUT /parties/{id}/participations` replaces the whole table, and
  `game.update` through `/sync` can carry the complete desired table. No
  `POST`, `PATCH` or `DELETE` per participation: the queue applies “the full
  desired state, not a delta” (`docs/lots/03-sync/decisions.md`), and it is the only way to
  check the rules that bear on the whole table (a single participation
  of “Me”, distinct seats, number of lines) without a false
  intermediate state. The path
  `/parties/{id}/participations` of § 7 is kept, with this verb only.
- **A4: The Game Win is checked, not overwritten.** `participation.game_win` stays
  stored, as the model provides, on my participation only, and it is
  declared. The server refuses (422) a GW with fewer than 2 VP, or with no VP
  entered (specified at step A2: the record would otherwise count a GW with 0 VP).
  When my VP exceed half of the VP the table can hand out
  (`player_count`, or `player_count` − 0.5 if my VP are not whole) and
  are at least 2, the GW is certain: the server sets it if the field is
  left empty and refuses a `false`. Outside these two cases, the declaration
  is authoritative.
  - *Corrected on 2026-11-02, by decision of the user.* The first
    version took half of `player_count` in all cases, that is 3 VP
    with five players. But a half VP only comes from an end on time or a
    withdrawal, each of which removes at least 0.5 VP from the table's total: at five,
    2.5 VP leave at most 2 VP to the others, and the GW is certain. Only the
    table of five changes (2.5 VP at four and 3.5 VP at six remain the thresholds;
    at six, two players can finish on 2.5 VP). A rule **deduced** from the 3.7.2
    scoring scale, not written in the rulebook; a test checks it against
    the enumeration of every possible end of game, from two to six
    players (`test_certain_game_win_matches_every_possible_end_of_game`).
    Python, TypeScript, shared case table and tests updated together;
    no migration, no contract change.
- **A5: My VP are bounded.** Multiples of 0.5, at most `player_count` (422).
  A seat is at most `player_count`, a table has at most
  `player_count` participations.
- **A6: Tournament and round hold together.** A game outside a tournament is
  `casual`; a tournament game is `preliminary` or `final`. A
  preliminary carries a round number, unique among my games of the tournament,
  at most `round_count` if it is known; a final has no number and there is
  only one per tournament. All this holds in CHECK and partial indexes (R10)
  plus a service check for `round_count`. No check of a game's date
  against the tournament's dates: `played_at` is a UTC instant,
  `start_date` a local date, and a night tournament straddling midnight
  would be wrongly refused.
- **A7: Mono-deck checked on write.** In a `mono` tournament, all my
  participations carry the same deck, final included, participations without
  a deck being ignored (409 otherwise, with the name of the expected deck). Switching a
  tournament from `multi` to `mono` is refused (409) if it already contains two
  different decks.
- **A8: A deck played need not be active or legal.** A casual game with
  a draft is commonplace, and a deck archived since was indeed played. Only a
  **deleted** deck is refused for a new participation (409, like
  any write aimed at a deleted deck). Existing participations that
  point to a deck deleted afterwards stay as they are (`docs/lots/00-02-socle/decisions.md` pass 2).
  Legality is not recomputed here.
- **A9: What can be deleted.** A game is physically deleted, its table
  with it (`ON DELETE CASCADE` already in place): it is my notebook, not a
  decklist that would have to be frozen. A tournament that contains games refuses
  deletion (409, `passive_deletes="all"` already in place): you delete or
  detach its games first. A player or venue still referenced refuses
  too (409). No soft delete on these tables. Deleting a
  game, like taking it out of its tournament, is a checked write (A11):
  removing a preliminary can change the deck the final had to play.
- **A10: The sync journal learns four identifiers.** `sync_operation`
  receives `player_id`, `venue_id`, `tournament_id` and `game_id`, nullable, on
  the model of `deck_id`, rather than a generic `resource_id`: the existing
  columns are enough to reconstruct the original response, and the rule stays
  true. The resolution of a `client_ref` checks the kind of the resource:
  a deck reference passed where a tournament is expected is
  `unresolved_client_ref`, never an identifier picked at random.
- **A11, Multi-deck: tournament level and final deck (P1).** Two
  columns on `tournament`. `event_tier` (`standard` by default,
  `national_championship`, `grand_prix`, `continental_championship`): a
  tournament of one of the last three levels cannot be `multi` (422,
  checked on the merged state, like `proxy_quantity <= quantity` in Lot 2).
  `final_deck_rule` (`best_performing`, `free_choice`, or null as long as the rule
  is not known) only makes sense in `multi`: a CHECK imposes it null in
  `mono`. The check on the final follows, on my participations only:
  - with `free_choice`, the deck of my final must be one of the decks of my
    preliminaries;
  - with `best_performing`, it must be the deck of my best preliminary
    round, compared by GW, then VP. TP, the rulebook's third criterion,
    is not tracked (P7): when several decks remain tied
    on GW and VP, all tied decks are accepted, just as the
    rulebook's random draw is not entered;
  - an incomplete entry never causes a refusal: without any preliminary
    played with a deck, or with a null rule, nothing is checked; with
    `free_choice`, a round with no deck entered makes the check impossible (it
    may have been played with the final's deck); with `best_performing`, a
    round whose VP are missing may be the best one and its deck is admitted, and
    a round without a deck that could equal the best one makes the check
    impossible. Corrected after the review of step A2: the first draft ignored
    rounds without a deck and counted 0 for missing VP, which could
    refuse a legal final.

  A refusal is a 409 that names the expected deck or decks. The check is
  replayed on every write that can break it: creating or editing the
  final, editing a preliminary (deck, VP, GW, table) of a tournament
  that already has a final, moving a game from one tournament to another (on
  both tournaments), taking a game out of its tournament, deleting a
  game, changing `deck_policy`, `final_deck_rule` or
  `event_tier`. The decision to override (an organiser who changes
  method along the way) is made by correcting `final_deck_rule`, not by
  disabling the rule.
- **A12: My record and my standing (P7).** No tournament points, neither
  stored nor computed, and no place at the table. A tournament exposes my
  preliminary record in the order of the VEKN standings, reduced to its
  first two criteria: number of GW, sum of VP; then the number of rounds
  played and my VP in the final. The final standing is still entered (`my_ranking`),
  but checked (422): it does not exceed `player_count`; if I played the
  final, it is from 1 to 5; if I have the GW there, it is 1 (the final's GW
  implies strictly the most VP at the table, hence victory). The converse
  cannot be checked: one can win the final without a GW, with 1.5 VP alone in
  the lead or tied and separated by the preliminaries. The rulebook places all
  the beaten finalists joint second; 2 to 5 are accepted because
  many organisers publish a full order anyway. This check
  depends on the final: it is replayed on the tournament's `PATCH` and on creation,
  editing or deletion of the final (added after the review
  of A2; otherwise a final with a GW entered after a standing of 7 would pass
  without a word).
- **A13: An opponent has no result.** An opponent line carries a
  named player, an optional seat and, where relevant, a lent deck (P4).
  Its `victory_points` and `game_win` are refused (422) if they are
  filled in: the performance of the players met is not
  tracked (P7). Naming one's opponents stays optional; a table
  may contain only my participation. `participation.player_id` stays
  non-null: an opponent line without a name would bring nothing, and the idea of an
  anonymous opponent, which only served to carry VP, is abandoned.
- **A14: Offline, a GW suggestion and a provisional record.** A
  game entered at the club ticks the GW by itself when it is certain (A4),
  before any synchronisation, and a tournament entered offline shows its
  GW and VP record, marked provisional. The rule fits in a few lines, without
  a scoring scale (table bound at *n* or *n* − 0.5 depending on whether my VP are whole,
  since the correction of 2026-11-02, see A4): it is written in TypeScript in the `vtes/` adapter with the same case
  table as its Python test, without a vector generator (that was justified
  for the TP scale, abandoned). The server remains the sole judge: the client
  suggests, it does not refuse. The best deck (A11) is only computed on the
  server, the client merely offering the last deck played.

## Proposals for the user to decide

| P | Subject | State |
| --- | --- | --- |
| P1 | surveyed VEKN rules | **decided on 2026-10-28: adopted, multi-deck and its checks included in the lot** |
| P2 | “Games” tab | **decided on 2026-10-28: recommendation kept** |
| P3 | design handoff | **decided on 2026-10-28: handoff entrusted to Claude Design** |
| P4 | can an opponent play one of my decks? | **decided on 2026-10-29: yes, everywhere (B)** |
| P5 | upsert by name of venues and opponents | **decided on 2026-10-28: recommendation kept** |
| P6 | number of players of a tournament | **decided on 2026-10-28: entered, correctable** |
| P7 | tournament points | **decided on 2026-10-28: in the lot; revised on 2026-10-29: from the player's point of view only, TP dropped, VP and GW only** |
| P8 | Workshop | **decided on 2026-10-29: shortcut and “Current tournament” card (B)** |
| P9 | order of the lots | **decided on 2026-10-29: Lot 7, Search, Lot 8 (A)** |

### P1: Are the surveyed rules authoritative?

*Decided on 2026-10-28: adopted.* The user additionally asks for the lot to
**implement multi-deck and its checks**, where the first draft left the
final rule (3.1.5a) out of the code. Hence A11: tournament level, final deck
rule announced by the organiser, computation of the best deck, check
of the final and of every write that can break it. § 5 of CLAUDE.md and
the `regles-vtes` skill are corrected at step A0, before the code: GW threshold
of 2 VP at any table, final of 5, withdrawal at 0.5 VP, “multi-deck up to
12 players” limit removed, final rules added, TP mentioned as a VEKN rule
not tracked by the tool (P7).

### P2: Where do games live in the navigation?

*Decided on 2026-10-28: recommendation kept.*

The mobile tab bar has four slots (Workshop, Collection, Decks, Search
disabled). Kept: a fifth **Games** tab, between Decks and Search,
which fits at 390 px; tournaments open from this screen through a “Games |
Tournaments” selector. On desktop, one more “Games” tab in the top
bar. The rejected alternative replaced the Search slot while it is
disabled, at the price of a move the day Search arrives.

### P3: Is a design handoff needed before the screens?

*Decided on 2026-10-28: the design is entrusted to Claude Design, before
the screens are implemented.* The recommendation (build without a handoff) is not
kept.

The Lot 5 and Lot 5bis handoffs draw neither a game nor a tournament. A
dedicated handoff will be produced by Claude Design, like the previous ones, from
the brief `docs/lots/07-parties/handoff/brief-claude-design.md`, which takes up the
“Screens” section below. The latter therefore becomes the functional intention
passed to design, not the reference mock-up: in case of divergence, the handoff
is authoritative for form, this plan for data and rules. Consequence on
sequencing: steps D1 and D2 wait for the handoff (step D0), whereas
the back end and the offline layer (A to C) do not depend on it and move on
in the meantime.

#### Handoff received (2026-10-29)

Filed in `docs/design/`: `LOT7.md`, prototypes `Gurchon Hall
Parties.dc.html` (mobile, screens 12 to 25) and `Gurchon Hall Parties
Bureau.dc.html` (desktop, d10 to d16), template `TabBar.dc.html`, `TopBar.dc.html`
updated (Games tab, `G P`), screenshots `1b-12` to `1b-25` and `d10` to
`d16`, and `support.js`, the prototypes' runtime, which was missing from the repository while
the Lot 5 and 5bis prototypes were already loading it. No new
token.

Reread against this plan: compliant in substance. No TP, no place at the
table, no opponent score, deck on loan, certain GW ticked automatically,
final standing from 1 to 5 in the final and pre-filled to 1 with a GW in the final,
upsert by name of venues, P8's “Current tournament” card, refusal labels
aligned with A4, A5, A7, A8, A11 and A6. Four points settled here, the
handoff being authoritative for all the rest of the form:

- **Top bar search field**: the desktop screenshots show it
  (“Search for a card /”). It stays **hidden** until the Search lot,
  as decided in Lot 5c; the prototype simply reuses the old bar.
- **“Save” for the standing, disabled “until the tournament is
  over”** (d12): **not kept**. “Over” is defined nowhere, the
  handoff itself says no rule imposes it, and mobile screen 20 does not
  have this restriction; keeping it would create an asymmetry that Lot 5c
  would have to catch up. The button is active as soon as the place is entered, and the
  note “to be entered at the end of the tournament” stays as a marker.
- **GW locked when it is certain** (13): **kept**. The switch does not
  untick and the help explains why. It is the only place where the
  client prevents an entry the server would refuse; it does so because
  the rule is certain and local (A4, A14), without blocking anything else.
- **Desktop shortcuts** (`N`, `E`, `T`, `R`, `F`, and `G P`): **kept**. They
  are specific to each page, like the `N` of Collection and Decks or the `R`
  of the deck detail, hence without collision; `G P` is free in
  `NAV_SHORTCUT_BINDINGS`. They have no mobile equivalent, which is out of
  scope according to Lot 5c's verdict on shortcuts.

To watch at implementation: the tab bar goes to five columns with a
reduced padding (`10px 6px 26px`), which touches every mobile screen; the
existing mobile e2e tests and the check on a real device (risks) cover
it.

### P4: Can an opponent play one of my decks?

*Decided on 2026-10-29: B, yes, everywhere.* An opponent line can
point to one of my decks, in casual play as in tournaments. The mono-deck
and final checks (A7, A11) only look at my participation; the refusal
of a deleted deck (A8) applies to a lent deck too. Consequence of the
clarification on P7: since the opponent has no result (A13), a loan says who
played the deck and when, not how they got on. Lot 8 will be able
to count a deck's loans, not measure their performance, and a deck's
sheet will separate “played” from “lent”.

The text submitted to the user, for the record:

**The situation.** When entering a game, each named opponent has their line
(name, seat). The database would allow adding a deck to it, but only one
**of my** decks, since the foreign key targets my `deck` table. The real case
is the loan: tonight, I lend “Banu Princes” to Marc, who has no deck, and
I play something else. This is not about an opponent's own deck, which is
never entered (`docs/lots/07-parties/decisions.md`, decision 3); that is settled whatever the answer.

**What had to be decided**, and what each answer entailed:

- A, recommended: no. Only my participation carries a deck; an opponent
  line with a deck is refused (422). The loan is noted as free text
  (“Marc with my Banu Princes”). Everything that counts per deck (mono-deck,
  best deck in the final, and in Lot 8 the performances) only looks at a
  single participation per game, with no special case.
- B: yes, everywhere. An opponent line can point to one of my decks.
  The mono-deck and final checks (A7, A11) still only look at
  my participation, so the loan does not get in their way. On the other hand, Lot 8 will have to
  distinguish “played by me” and “lent” in every statistic, and a deck's
  sheet will list games where I did not have it in hand.
- C: yes, in casual play only. Like B, but refused in tournaments, where
  the loan is rarer and where the checks must stay simple to explain.

The answer changes one service check and one line of the table form,
nothing in the model.

### P5: Creating a venue or an opponent that already exists

*Decided on 2026-10-28: recommendation adopted.*

Two offline entries of “Marc” or of the “Bar à Dés”, on two devices or
twice in a row, run into the uniqueness of the name per account. A refused
creation would leave every game that designates it by its
`client_ref` unresolved, in a cascade. Kept: `player.create` and `venue.create` behave
like an **upsert by name** (after trimming, and compared by
`fold_text`, like search): if the name exists, the operation is applied
and the client reference is bound to the existing identifier, without modifying anything.
The routes `POST /joueurs` and `POST /lieux`, for their part, keep a 409 online,
where the user sees the duplicate and chooses.

A consequence to keep in mind: comparing by `fold_text` makes “Marc” and
“marc” identical on creation through `/sync`, whereas the database's uniqueness
constraint (`user_id`, `name`) stays case-sensitive. The online creation
service must make the same comparison before writing, otherwise
a “marc” created online and a “Marc” created offline would coexist. Renaming
(`PATCH /joueurs`, `PATCH /lieux`, `player.update`, `venue.update`)
makes the same comparison, so as not to recreate the duplicate by another path.

*Specified on 2026-10-29, after the review of step A2:* “Me” is **excluded
from the upsert**. A `player.create` whose folded name is that of “Me” (by
default the `username`) is refused as `conflict`, “name already carried by your
Me player”, instead of binding an opponent's reference to “Me”, which
would put my line twice at the table of the game that designates it.

### P6: Does the tournament record its number of players?

*Decided on 2026-10-28: the number of players is asked at entry and
correctable afterwards.*

R10 adds `tournament.player_count` (at least 2). It is asked in the
creation form, but stays nullable in the contract: the tournament is often created
on arrival, before the organiser has counted the entrants. The
form asks for it again when the final standing is entered if it is still empty,
and it can be corrected at any time (`PATCH /tournois/{id}`, `tournament.update`).
It serves as a bound for `my_ranking` (A12), situates the standing (“3rd / 27”) and
will serve Lot 8. No other refusal rests on it: the optional final under
8 players (3.1.6) remains a piece of information, not a constraint.

### P7: Tournament points in this lot?

*Decided on 2026-10-28: yes, with the associated GW and VP. Revised on 2026-10-29,
in two stages: tracking is done from the player's point of view only, without
detailed standings or information on the performance of the players met;
then the TP computation is dropped, VP and GW remaining the common
denominator.*

History, so that the same avenues are not reopened:

1. The first draft computed TP from the VP of the whole table, which
   forced entering each opponent's score, anonymous if need be.
   Ruled out by the first clarification: opponents are not tracked.
2. The next version deduced them from my place at the table (“2nd, tied
   with another”), declared by me. Ruled out by the second: one more piece of data
   to enter at the club, which the server could not check, for a
   criterion that only serves the last tie-break.

What remains is what A4, A12 and A14 describe: my VP, my declared GW (and deduced
when it is certain), a tournament record in GW and VP, and a tie-break of the
best deck in the final that stops at VP. No column is added to
`participation`.

### P8: What does the Workshop show?

*Decided on 2026-10-29: B, a “New game” shortcut and a “Current
tournament” card.* Added to the design brief.

**The situation.** The Workshop is the home screen (left tab). It
currently shows the sync state, two counters (collection,
decks), the decks in progress and, on desktop, three shortcuts (new deck,
add a card, add a product). It knows nothing about games. The
question: does the Workshop change in this lot, and how far?

- **A: nothing.** Games are only visible from their tab; any
  addition to the Workshop waits for Lot 8 and its statistics. This was the
  recommendation of the first draft.
- B, now recommended: a shortcut and a “Current tournament” card.
  A “New game” shortcut joins the three existing ones (and also exists
  on mobile), and a card appears when a tournament is in progress (started
  less than two days ago, with no final standing entered): its name, my
  last round, and an “Enter round N” button. At the club, the application
  opens on the Workshop; the next round is then one gesture away, which directly
  serves the one-minute entry. No statistics.
- C: B, plus a game counter and the last three games. More
  complete, but that is already analysis, which encroaches on Lot 8.

The first draft recommended A; the recommendation moves to B because the
Claude Design handoff (P3) is the opportunity to draw this card at the same
time as the rest, and because it serves the pilot's scenario more than any other
screen.

### P9: What comes after Lot 7?

*Decided on 2026-10-29: A, Lot 7, then Search, then Lot 8.* To be carried into
`docs/roadmap.md` at step F.

**The situation.** Two lots can follow, and the roadmap does not order them.

The **Search lot** (`docs/lots/07b-chercher/brief.md`) has been postponed since
Lot 5. It adds the catalogue search screen, with filters
(clan, disciplines, type, cost, text, legality, owned or not) that run
entirely offline, and the addition of a found card to the deck, to the
collection, or to both. It reactivates the Search tab and the search field
of the top bar, and brings the card image. For the pilot, it tests a
much heavier local mirror (4149 cards with their texts) and the Dexie version
upgrade with reload, two subjects Barrin will meet. It does not
depend on Lot 7.

**Lot 8, analysis**, computes performance per deck and history per venue
and per date, from the games of Lot 7. It only makes sense with real games
in the database.

- A, recommended: Lot 7, then Search, then Lot 8. During Search, real
  games pile up; Lot 8 then starts on data that says
  something, instead of being designed on three test games.
- B: Lot 7, then Lot 8, then Search. Analysis comes while the game
  model is fresh. Search waits longer.
- **C: Search after Lot 9** (VDB import), if catalogue search
  is not a need in use.

Nothing in this lot depended on the answer.

## Data model

No new table: the model stays at **25 tables**. Two revisions, the
tenth (R10, planned in the plan) and the eleventh (R11, corrective, added after the
review of B3).

### R10: “play tracking”

| Table | Change | Data |
| --- | --- | --- |
| `player` | no column change | **inserts one “Me” per account** (`name = username`, `is_me = 1`) |
| `tournament` | `player_count` nullable, CHECK `player_count >= 2` (P6); `event_tier` non-null, `standard` by default, enum in a named CHECK; `final_deck_rule` nullable, enum in a named CHECK; CHECK `deck_policy = 'multi' OR final_deck_rule IS NULL`; CHECK `deck_policy = 'mono' OR event_tier = 'standard'` (A11) | empty |
| `game` | CHECK `(round_type = 'casual') = (tournament_id IS NULL)`; CHECK `(round_type = 'preliminary') = (round_number IS NOT NULL)`; partial unique index (`user_id`, `tournament_id`, `round_number`) where `round_type = 'preliminary'`; partial unique index (`user_id`, `tournament_id`) where `round_type = 'final'` (A6) | empty |
| `participation` | no change (P7: neither place nor TP) | empty |
| `sync_operation` | columns `player_id`, `venue_id`, `tournament_id`, `game_id` nullable (A10); CHECK of the enums `sync_operation_type` and `sync_resource_kind` widened to the new values | **58 rows to copy identically** |

The VP bounds (A5, which depend on the game's `player_count`), the GW (A4), the absence of an opponent's result (A13, which depends on
`player.is_me`), mono-deck (A7), the final (A11) and the standing (A12)
stay in the service.

Form: the same as R9 and `f3a91c47b2de`, rename then recreation by hand,
outside batch mode, so that the order of constraints is stable from one process to
another and the upgrade can be rendered offline (`--sql`). The change of the enum
CHECKs forces recreating `sync_operation`, the only populated table of the lot: that is the
delicate point of the revision, to be checked row by row (counts, fingerprints,
verdicts, `client_ref` and partial index). The insertion of the “Me” players is the
second data conversion of the project after R9, just as simple: one row per
account, with no choice to make.

Downgrade: refused (`RuntimeError`, before any modification) if there is a
row in `tournament`, `game` or `participation`, or a journal operation
of a Lot 7 type, kind or identifier. Venues and opponents, whose
shape does not change, do not block and survive (tightened at
implementation: the first draft counted them, with no schema reason). Otherwise
it removes the “Me” players, the columns, the constraints and the indexes.

Upgrade guards, added at implementation, skipped offline: a game
that would contradict the new constraints of `game`, or an account without “Me”
whose `username` is already the name of one of its players, stop the revision
before any modification, with a message.

Revision delivered at step A1: `783b24f9e769`
(`backend/migrations/versions/20261029_783b24f9e769_pratique_de_jeu.py`).

Release on `backend/vtes.db`: as in Lot 6, trial on a copy,
dated backup (`vtes.db.pre-lot7-<horodatage>.bak`), comparison of the journal
before and after, then `upgrade head`, which applies **R10 then R11**. Check
`DATABASE_URL` first.

### R11: “identifiers never reassigned”

Revision `e2a7819dd4a2`
(`backend/migrations/versions/20261029_e2a7819dd4a2_identifiants_jamais_reattribues.py`),
decided on 2026-10-29 by the user: a new revision, not an
amendment of R10, already committed and pushed.

**Reason.** `player`, `venue`, `tournament` and `game` are physically
deleted, and their key had no `AUTOINCREMENT`: SQLite gave the next
row the identifier of the last deleted row. A `client_ref`
of the journal, or an identifier kept by a stale local mirror, that targeted the
deleted resource then silently designated the next one (`player.update`
via the reference of Marc, deleted, renamed Julie). Found while reviewing
B3, reproduced by QA.

| Table | Change | Data |
| --- | --- | --- |
| `venue`, `player`, `tournament`, `game` | `AUTOINCREMENT` key (the models' `sqlite_autoincrement` option, `NEVER_REUSE_IDS` in `app/models/base.py`); columns, composite keys, uniqueness, named CHECKs and partial indexes unchanged | all rows copied with their identifier |
| `participation` | none: nothing designates it by its identifier (no route, `/sync` operation, reference or journal column), its table is replaced as a whole with its game | none |

Form: that of R10, rename (`<table>_avant_e2a7819dd4a2`) then recreation
by hand, `PRAGMA legacy_alter_table = ON` so that the foreign keys of
`tournament`, `game` and `participation` keep targeting the table names.
Order `venue`, `player`, `tournament`, `game`, the downgrade in reverse. After
copying, each table's sequence (`sqlite_sequence`) is set to the largest
known identifier: that of the copied rows, or one the journal
still cites for a deleted resource (`sync_operation.player_id`, etc.);
an identifier assigned then deleted outside `/sync` without a trace cannot be
reconstructed. Under SQLite, an `AUTOINCREMENT` key is written inline and loses
its `pk_<table>` name, with no effect on the rest.

Neither guard nor conversion: upgrade and downgrade can both be rendered offline
(`--sql`). The downgrade recreates the R10 tables to the character, without loss
of rows; the `sqlite_sequence` table remains, empty (SQLite forbids
dropping it). The contract does not change.

Trial on a copy of `backend/vtes.db` (2026-10-29): `upgrade head` from R9 to
R11, journal of 58 rows identical row by row, stock, decks and catalogue
identical, one “Me” for the single account, `foreign_key_check` empty,
`integrity_check` at `ok`, `player` sequence at 1; then downgrade below R10 (DDL
identical to a copy upgraded to R10 only) and upgrade again, identical.

### Rules bearing on several rows (`regles-vtes` skill)

Pure functions in `backend/app/services/vtes_rules.py`, next to deck
legality, each with its tests:

- `vp_issues(player_count, vp)`: multiples of 0.5, at most `player_count`
  (A5);
- `certain_game_win(player_count, vp, minimum=2.0)`: `True` when my VP
  reach the minimum and exceed half of the VP the table can
  hand out (*n*, or *n* − 0.5 with a half VP, corrected on 2026-11-02),
  `None` otherwise (A4);
- `game_win_issues(player_count, vp, declared)`: the contradictions of A4;
- `mono_deck_issues(deck_ids)`: more than one distinct deck among the non-null
  values (A7);
- `multi_deck_tier_issues(deck_policy, event_tier)`: multi-deck forbidden at this
  level (A11);
- `admissible_final_decks(rule, preliminaries)`: the set of decks allowed
  in the final, `None` when nothing can be checked (A11);
- `ranking_issues(my_ranking, player_count, played_final, final_game_win)`:
  the bounds of A12.

Step A2 completed this list (exact signatures in the `regles-vtes`
skill): `resolved_game_win`, `round_issues` (A6), `table_issues`
(A2, A5, on already resolved `TableLine`), `final_deck_rule_issues`,
`final_deck_issues`, `date_range_issues`, `tournament_summary`;
`mono_deck_issues` and `final_deck_issues` additionally take the deck names
for their messages.

The 2 VP threshold of the GW remains a named constant rather than a hard-coded value,
so that a change to the rulebook touches only one line.

## API contract

Paths in French, `operationId` in English camelCase, all routes under
session, 404 for another account's resource (§ 7, Lot 6). No body
carries a `user_id`.

| Route | Role |
| --- | --- |
| `GET /joueurs` (`listPlayers`), `POST /joueurs` (`createPlayer`) | list (`q`, “Me” at the top) and creation; 409 name already taken |
| `GET/PATCH/DELETE /joueurs/{id}` | read, rename, delete (409 “Me” or player present at a table) |
| `GET /lieux` (`listVenues`), `POST /lieux` (`createVenue`) | list (`q`) and creation (`name`, `city`, `notes`); 409 name already taken |
| `GET/PATCH/DELETE /lieux/{id}` | read, edit, delete (409 if referenced) |
| `GET /tournois` (`listTournaments`), `POST /tournois` (`createTournament`) | list (`q`, `from`, `to`), sorted by descending start date, with my record; creation (422 multi-deck at a level that forbids it) |
| `GET /tournois/{id}` | tournament, my record and my games, in round order, final last, with the decks admitted in the final when it can be computed |
| `PATCH /tournois/{id}` | partial edit; 422 on the merged state (level, standing); 409 if switching to `mono` or changing the final rule contradicts the games (A7, A11) |
| `DELETE /tournois/{id}` | 409 if it contains games (A9) |
| `GET /parties` (`listGames`), `POST /parties` (`createGame`) | filtered list (`tournament_id`, `casual`, `deck_id`, `venue_id`, `from`, `to`), sorted by descending `played_at`; creation with the table |
| `GET/PATCH/DELETE /parties/{id}` | detail with the table; edit outside the table; physical deletion |
| `PUT /parties/{id}/participations` (`replaceGameParticipations`) | replaces the whole table (A3) |

That is **21 operations on 9 paths** more: 49 operations on 29 paths.

Schema changes compared with the current `schemas/play.py`:

- `ParticipationCreate.player` becomes a mandatory reference:
  `{"player_id": n}`, `{"client_ref": "…"}` (opponent created offline,
  accepted by `/sync` only, 422 online) or `{"me": true}`. The `me`
  form spares the client from needing the identifier of “Me” to enter
  its first game;
  the server resolves it. `deck` follows the same pattern as `DeckRef`, on my line
  as on an opponent's (P4).
- `victory_points` and `game_win` are only accepted on my line (A13).
- `ParticipationRead` gains `is_me`.
- `GameRead` (list shape) gains `me`, the participation of “Me” in
  summary (deck, VP, GW, seat), and `tournament_name`: a list of
  games can be read without one call per line.
- `PlayerCreate` and `PlayerUpdate` lose `is_me` (A1).
- `TournamentRead/Create/Update` gain `player_count` (P6), `event_tier` and
  `final_deck_rule` (A11). `TournamentRead` gains `my_summary`: preliminary GW and VP,
  number of rounds played, VP and GW in the final (null without a
  final). `TournamentDetailRead` gains `admissible_final_decks` (list of
  `deck_id`, null when nothing can be checked).
- `VenueRead`, `VenueCreate` and `VenueUpdate` have existed since Lot 1
  (`schemas/reference.py`); `VenueRead` gains `game_count` and
  `tournament_count` at step A2, and `PlayerRead` `game_count`, Address book counters
  computed by the server.
- Two new enums, `EventTier` and `FinalDeckRule`, in named CHECKs like
  the others.

Bounds: names trimmed and non-empty (`RequiredText`), 80 characters for a
player, 120 for a venue or a tournament; a game's `player_count` between 2 and
6, to refuse a typo rather than a 42; a tournament's `player_count`
at least 2 and at most `MAX_DB_INT`; identifiers at most
`MAX_DB_INT`.

The TS client is regenerated by `npm run generate:client`; `API_ROUTE_PREFIXES`
(`frontend/src/offline/apiRoutes.ts`) receives `/joueurs`, `/lieux`, `/tournois`
and `/parties`, which the test comparing the list with the contract will require
anyway.

### Delivered at step A2 (2026-10-29)

Schemas in `backend/app/schemas/play.py` and `backend/app/schemas/refs.py`,
twelve operations in `backend/app/schemas/sync.py`, rules in
`backend/app/services/vtes_rules.py`. What was specified while writing, beyond
the above:

- **All writes designate by reference**, not only the table
  line: `GameCreate`, `GameUpdate`, `TournamentCreate` and `TournamentUpdate`
  carry `venue` (`VenueRef`) and `tournament` (`TournamentRef`) instead of
  `venue_id` and `tournament_id`. This is the condition for the `/sync`
  operations to take the route's payload as is (Lot 3
  principle). Reads keep identifiers. A `client_ref` sent to
  an online route is refused with 422 (decision of 2026-10-29): the client
  only writes through the queue, and only `/sync` knows its references. The refusal
  is a service check, since the schema is common to both paths.
  The references (`DeckRef`, `PlayerRef`,
  `ParticipantRef`, `VenueRef`, `TournamentRef`, `GameRef`, `ClientRef`)
  live in `refs.py`; `DeckRef` has moved there, is still imported from
  `app.schemas.sync` and keeps its name in the contract.
- **`ParticipationUpdate` disappears** (A3); the body of
  `PUT /parties/{id}/participations` is `GameTableReplace`,
  `{"participations": [...]}`, an object rather than a bare list so as to stay
  extensible. `game.update` takes it as is in its `table` field, and its
  `data` is optional (a table correction alone sends nothing else).
- **The schema checks the shape, the service the rules** (decision of
  2026-10-29). The first draft had the creation schemas refuse whatever
  their payload was enough to decide (table, round, level, final
  rule, standing). Through `/sync`, such a refusal fails the whole batch with
  422, without a verdict, whereas the same rule on an edit gave an
  `invalid` verdict. All these rules therefore move to the service, on creation
  as on edit: their refusal is the `invalid` (or
  `conflict`) verdict of a single operation, which the Sync screen knows how to
  correct. The schemas keep only the field bounds (table of 1 to 6
  lines, VP in steps of 0.5 and at most 6, seat at most 6, a game's
  `player_count` from 2 to 6) and the “exactly one designation” rule of the references.
- **A GW declared without VP entered is refused**, like a GW with fewer than 2 VP:
  the record would otherwise count a GW with 0 VP.
- **Functions added to the plan's list**: `resolved_game_win` (the GW to
  record), `round_issues` (A6), `table_issues` (A2, A5, after resolution
  of the players), `final_deck_rule_issues` (R10's CHECK rendered as a message),
  `final_deck_issues` (the message naming the expected deck),
  `date_range_issues` (end before start), `tournament_summary` (the record
  of A12), and three structures, `RoundResult`, `TableLine` and
  `TournamentTally`. `mono_deck_issues` and `final_deck_issues` take the
  deck names for their messages.
- Derived reads. `GameRead.me`, `GameRead.tournament_name` and
  `ParticipationRead.is_me` are navigation properties of the models
  (`Game.me`, `Game.tournament_name`, `Participation.is_me`): the services
  will have to load participations, players and tournament in advance. `my_summary` and
  `admissible_final_decks` are computed by the service; `my_summary` has no
  default value, so that an omission fails.
- **Shared case table for the certain GW** (A14):
  `backend/tests/fixtures/certain_game_win_cases.json`, read by the Python test
  and to be reread by the TypeScript test of `certainGameWin` (C1).
- **Contract.** The twelve operations are written but only enter
  `AnySyncOperation` at step B3, with their execution: `/sync` must not
  accept a type it cannot apply. The game schemas, for their part,
  only appear in the contract with the routes of B1 and B2. At the end of A2, the
  contract therefore only changes through `SyncResourceRef`, which gains `player_id`,
  `venue_id`, `tournament_id` and `game_id` (A10). Corollary: the part of
  C1 that is coded against the generated types waits for B3; C1 is therefore split into
  C1a and C1b (see “Breakdown”, decision of 2026-10-29).

### Agents' review of A0 to A2 (2026-10-29)

The seven agents reviewed A0 to A2 read-only. No point blocked B1.
QA replayed R10 on a copy of `vtes.db`: the 58 rows of the journal are
identical column by column, one “Me” is inserted, `foreign_key_check` and
`integrity_check` are empty. The architecte-contrat agent confirmed the three
decisions of A2 (writes by references, twelve operations registered at B3,
GW refused without VP).

Corrected straight away, before the A2 commit: the final deck that could
refuse a legal final (A11), the standing check replayed when the
final changes (A12), the exclusion of “Me” from the upsert by name (P5), the
Address book counters (`game_count`, `tournament_count`), the check of a
tournament's dates, the move of the rules from the schema to the service, the tests
that the rewrite had lost or weakened, and a provisional warning
in CLAUDE.md (the development database must not be upgraded to R10 before
step F).

User's decisions, the same day: an online `client_ref` returns 422;
C1 is split; the rules move to the service; the CLAUDE.md warning
is put in place; “Me” is excluded from the upsert.

Points noted for the following steps, to be taken up in their briefs:

- **B1**: create “Me” in `create_account` (route and
  `manage_accounts.py create`) and rename it in `claim-legacy`, which changes
  the `username` without touching the “Me” set by R10; a
  `get_or_create_me` which also serves to resolve `{"me": true}`; a command
  or check that lists the accounts without “Me”; `equals_folded` in
  `text_search.py` for the upsert and renaming; the Address book counters and
  the handoff's refusal messages (“appears at N tables…”);
  `API_ROUTE_PREFIXES`, the service worker denylist and `schema.d.ts` up to date
  from the first routes, otherwise `apiRoutes.test.ts` fails.
- **B2**:
  - replace a table by emptying the old one then doing a `flush` before
    inserting: reassigning `game.participations` emits the INSERTs before the
    DELETEs and hits the uniqueness constraints (measured by the architect and the back end);
  - a single service and a single `commit` for `game.update` (fields and table),
    the commit releasing the operation's savepoint;
  - resolve all references before the first write, in a
    `services/refs.py` module common to the routes and to `/sync`, with an
    `UnresolvedClientRef` turned `DomainError`; refuse an online `client_ref`
    (422); load each designated resource limited to the account,
    so as to return 404 and not the misleading 409 of a composite foreign key;
  - `table_issues` after resolution (a “Me” designated by its identifier and
    by `me`, an opponent designated twice); VP and GW refused on an opponent
    line (A13);
  - checks on the merged state before any `flush`, otherwise the CHECKs of
    R10 answer with a 500: `round_issues` with `round_count`, level and
    final rule, `vp_issues`, `game_win_issues` and seats against the existing
    table when `player_count` changes; moving a game from one
    tournament to another; lowering `round_count` below a round already entered
    (proposed: 409);
  - a deleted deck is only refused for a new or changed line,
    otherwise a table keeping an old deck could no longer be corrected (A8);
  - “round N already entered” and “final already entered” checked before writing,
    with the handoff's message, rather than by the `IntegrityError` of the indexes;
  - `lazy="joined"` on `Participation.player` and `Game.tournament`,
    `selectinload` of the tables in lists (without it, about six queries
    per game); a game without a “Me” line must raise an explicit
    error, not a 500 of response validation; table sorted by seat;
  - `my_summary` built explicitly (`DeckDetailRead` pattern), `games`
    of a detail sorted by round then final; deck names
    (`nom#discriminant`) passed to the rule messages;
  - list parameters: `from` as `Query(alias="from")`, instants with
    time zone for `/parties`; `deck_id` filter on my line only.
- **B3**: journal `client_ref` and the identifier of its kind for the
  four new creations, and nothing else (a `tournament.create` must not
  fill `venue_id`); resolve by filtering on `resource_kind`;
  generalise the check for a reference already taken before writing (otherwise
  the unique index raises an `IntegrityError` as a 500 that cancels the batch); a
  `player.create` applied by upsert returns the existing identifier; add
  `LOT7_SYNC_OPERATIONS` to the union; a replay that returns non-null
  Lot 7 identifiers; “Lot 7” section of `docs/lots/03-sync/brief.md`, which
  also corrects the line saying `invalid` is unreachable.
- **C1a / C1b** (pwa-offline): `RefBinding` gains an opaque kind
  (`kind?: string`, with no Dexie version step, absent = `deck`), otherwise the
  inverse id → reference map of `overlay.ts` confuses a deck and a player with the same
  identifier; `toVerdict` (`vtes/transport.ts`) binds every creation through a
  type → kind table, and no longer `deck.create` only; `Outbox.reissue` with
  a position (`same` or `end`) for a correction that requires a later
  operation; a walker of an operation's references to group
  cascading refusals; `assertNever` in the `switch`es on operation type;
  mirror of the game tables (detail of all games, or table editing
  reserved for games whose table is known: to be decided at the start of
  C1a); pruning of `settled` by operation family; Dexie
  `versionchange` handler; next round offered by
  `max(round_number) + 1`, and not by the number of rounds played; case
  table read by `readFileSync`, `toBeNull()` for the `null` cases.
- **E**: a richer journal for the R10 copy test (eight types,
  four kinds, five error codes, two accounts, non-contiguous
  identifiers); game and tournament rows that go through the upgrade; the
  check “no DDL references `_avant_`”; the downgrade guards
  parameterised over the four columns. On the vitest side, the cause of the flakiness
  is identified: `StockPage.tsx` reads the list and the counters through two
  independent Dexie queries, and `stock.test.tsx` reads the counters without
  waiting for them; same pattern to be looked for in `decks.test.tsx`.
- **F**: detailed release procedure for R10 (and now R11) proposed by
  devops-deploiement (check of `DATABASE_URL`, `alembic current`,
  backup, trial and round trip on a copy, row-by-row comparison of the
  journal, check of one “Me” per account), removal of the CLAUDE.md
  warning; in CI, `timeout-minutes` and the contract `--check` before
  pytest.

### Delivered at step B1 (2026-10-29)

Services `services/players.py` and `services/venues.py`, routes
`routers/players.py` and `routers/venues.py`, ten more operations in the contract
(38 on 24 paths; the remaining eleven, tournaments and games, come with B2).
What was specified while writing:

- Names compared folded, everywhere. `equals_folded` (`text_search.py`) serves
  creation, renaming and, at B3, the upsert; `find_by_name` of both services
  is the entry point of that upsert. Renaming a player or a venue with a different
  case of its own name stays allowed. A player of the account whose folded
  name is that of “Me” is refused with 409 and `players.ME_NAME_TAKEN`
  (“This name is already carried by your Me player.”), a constant planned for the
  `conflict` of `player.create` through `/sync`.
- **`get_or_create_me(db, user_id, username=None)`** only does a `flush`:
  the caller keeps the transaction (`create_account` adds its own
  validation there, which also covers a race on account uniqueness). If an
  opponent already carries the folded name of the `username` (old account without “Me”),
  “Me” takes a suffix, “name (2)”, rather than failing.
- Accounts without “Me”. `manage_accounts.py check-me` lists them (exit
  code 1 if any remain) and `--fix` creates it. `claim-legacy` renames the “Me”
  of R10 to the new `username` only if it still carries the old one (a
  “Me” renamed by hand is not touched) and if there is no collision;
  it creates it if missing. A warning is displayed in the collision case.
- **Deletion messages**: “Marc F. appears at 6 tables: remove them from
  these games first to delete them.” (“1 table” in the singular), “Le Bar à Dés
  is used by 7 games and 1 tournament: it cannot be deleted.” (a single term
  when the other counts zero), “Your Me player is renamable, never
  deleted.” The venue name is taken as is, article included.
- **List order**: players, “Me” first then folded name; venues, folded
  name. An empty `PATCH` is a 200 with no effect.
- No `client_ref` here. The player and venue schemas carry
  none: the plan's “422 online” check only concerns the routes of B2
  (game, tournament) and has nothing to do at B1.
- **The tests** (`tests/test_players_venues_routes.py`) create “Me” through
  `get_or_create_me`; `tests.auth_helpers.make_account` does not create it, so as
  not to disrupt the existing tests that set an `is_me` player themselves.
- **Front**: `/lieux` added to `API_ROUTE_PREFIXES` (the three others were
  already there), TS client regenerated. The service worker denylist is derived from it.

### Delivered at step C1a (2026-10-29)

Everything that is coded without the generated types of the game schemas and of the twelve
operations. Code in `frontend/src/offline/`, tests in
`frontend/tests/unit/offline/` (vitest: 416 tests on 30 files before, 478 on
35 after). Neither the contract, nor `backend/`, nor `apiRoutes.ts` were touched.

- **Dexie version 5** (`vtes/db.ts`, `VTES_STORES_V4`): `players` and `venues`
  (`id, foldedName`), `tournaments` (`id, startDate`), `games`
  (`id, tournamentId, playedAt`). Addition of stores only, one version step, no
  `upgrade`, no data lost (upgrade test from a populated schema 4).
  `OfflineCoreDb` closes its connection on `versionchange` (Dexie's default
  behaviour, made explicit and with no console noise). **Mirror row types
  provisional** (`PlayerRow`, `VenueRow`, `TournamentRow`, `GameRow`,
  `GameTableLineRow`, text unions of the enums), written by hand from the reads
  of `play.py` and `reference.py`: **to be realigned on the generated types in C1b**.
- **Kind in `RefBinding`**: opaque `kind?: string`, absent = deck, non-indexed
  field hence no version step. `SyncVerdict.refs` carries it as far as `Outbox.settle`.
  `overlay.ts` now only returns mappings of kind deck
  (`bindingsOfKind`), so that a player 12 and a deck 12 are no longer confused.
  `core/` names neither game, nor tournament, nor player.
- **`toVerdict`** reads `CREATION_BINDINGS` (`vtes/references.ts`): creation type
  -> kind and identifier field of the verdict. The five creations (deck, player,
  venue, tournament, game) are already there, written as strings: C1b only has to type them.
- **`Outbox.reissue(id, transform, { position })`**, `same` (default) or `end`.
- **Reference walker**: `collectClientRefs` and `groupCascades` in
  `core/references.ts` (generic), `REFERENCE_FIELDS` and `referencesOf` on the
  adapter side. Cascading refusals are grouped under their root, including when
  the corrected creation has been filed at the end of the queue.
- **`assertNever`** (`core/assertNever.ts`) in `overlay.ts` and
  `useOperationLabels.ts`. Neither `correctable.ts` nor `CorrectionForm.tsx`
  uses it: their `default` is deliberate (the non-correctable types are
  resent as they are). When C1b widens the union, `tsc` will point to each
  `switch` to complete.
- **`vtes/playRules.ts`**: `certainGameWin` (tested on the shared case table,
  read by `readFileSync`, `toBeNull()` for the `null` cases), `tournamentSummary`
  (provisional record aligned with `tournament_summary`), `nextRoundNumber`
  (`max + 1`).
- **Overlay keys** `PlayerKey`, `VenueKey`, `TournamentKey`, `GameKey`: four
  aliases of the form `id:<n>` / `ref:<uuid>`, with `resourceKeyOf` and
  `parseResourceKey`. TypeScript distinguishes neither between them nor from `DeckKey`
  (same shape); an accepted limit, noted in the README.
- **Pruning of `settled` by family**: done (`vtes/families.ts`), since it only
  depends on the text of the types. `refresh.ts` already uses it for stock and
  decks. C1b still has to apply it to the four new mirrors.
- **README** of `frontend/src/offline/`: section “Chaining references of
  several kinds in the same batch”, schema version 5, new files.

**Choice of the mirror for game tables: proposed by pwa-offline, validated by
the user on 2026-10-29.** Option kept: the full table of each game lives in the mirror
(`GameRow.table`), loaded by `GET /parties/{id}` **incrementally** (a
game whose `updated_at` has not changed since the last refresh is not
reread), and table editing is only offered for a known table
(`table !== null`). Justification:
- `game.update` replaces the table as a whole (A3): editing a table one does not know
  would erase the opponents. Reserving editing to known tables is therefore a
  substantive safeguard, not only a saving; it remains the fallback for a
  game whose detail could not be read.
- `GET /parties` only returns `me` in summary: reading all the tables costs one
  request per game, as `refreshDecks` already does for decks. The cost
  is only paid once, then only for modified games (`updated_at`
  appears in the list), which bounds the network load of a growing address book.
- Offline at the club, a game's detail (the table by seat, the names, the
  lent decks) and the editing of its table remain available without network for
  all games already synchronised, which the summary alone would not allow.
- A game entered offline carries its table in the queued operation: the
  overlay knows it from the outset.
Option rejected: mirror only the summary and read the table when a
detail is opened. Less network on the first refresh, but a game's detail
and the editing of its table would become unavailable offline until it
had been opened online, which contradicts the pilot.

Deferred to C1b: operation builders for the twelve types and their typing against
the contract, refresh of the four mirrors (including the incremental loading of the
tables), projection of these types in `overlay.ts` (provisional record,
`ref:<uuid>` keys), actions of `useVtesOffline()`, labels and corrections
(`useOperationLabels.ts`, `correctable.ts`), `CREATION_BINDINGS` and
`REFERENCE_FIELDS` typed against `AnySyncOperation`, realignment of the provisional
row types, pruning of `settled` for the four new mirrors.

### Delivered at step B2 (2026-10-29)

Services `services/games.py`, `services/tournaments.py`, `services/refs.py` and
`services/play_checks.py`, routes `routers/games.py` and `routers/tournaments.py`,
eleven more operations in the contract: 49 operations on 29 paths, TS client
regenerated. The twelve `/sync` operations still do not enter
`AnySyncOperation` (B3). What was specified while writing:

- The split of the services. `play_checks.py` carries what the rules
  need to read in the account: my participation in each game of a tournament
  (`Round`), the state of a copied tournament (`TournamentState`, to check a merged
  state without touching the session object) and the checks that play out
  over several games (mono-deck, final deck, standing). `games.py` and
  `tournaments.py` both use it, without importing each other in both
  directions (`tournaments` reads `games.to_read`).
- A game write, in three stages. All references are resolved
  first (`refs.py`), then the rules are checked on the merged state, and only
  then is the database written. The tournament is checked in the hypothetical state where
  the game has its new shape: the tournament's games, minus this one, plus its
  desired version. The same check serves creation, editing, table
  replacement, moving between tournaments (both are checked) and
  deletion: removing a preliminary can change the deck the final
  had to play, so deletion is refused (409) in that case, which the plan
  did not say. `update_game(db, user_id, game_id, payload, table)` does a single
  `commit` for the fields and the table, like the deck services, and
  `PUT …/participations` is only a particular call of it: it is the one B3
  will call for `game.update`. It also sets `updated_at` by hand when only
  the table changes, the `game` row then not being modified and the offline
  mirror (C1a) using this timestamp to know which table to reread.
- **`refs.py`.** `UnresolvedClientRef` has become a `DomainError` (HTTP code 404,
  `/sync` verdict `unresolved_client_ref`) and lives here; `sync.py` imports it, and
  now resolves a deck's reference through `refs.resolve_client_ref`, which filters
  on the kind of the resource. The resolvers return the account's object (404 otherwise)
  and take `allow_client_ref`: false online, where a client reference returns 422
  with its location in the body, true for `/sync`. `{"me": true}` goes through
  `get_or_create_me`, which also means that an old account without “Me” can enter
  its first game.
- Which code for which refusal. 422 for the shape of a game (round, table, VP,
  GW, result on an opponent line) and for the merged state of a tournament
  (dates, level, final rule, standing). 409 for everything that contradicts
  existing data: round or final already entered, mono-deck, final deck, deleted
  deck, number of rounds below a round already played, and the entered standing
  when it is **a game write** that contradicts it (a final with a GW
  added to a tournament already ranked second). The plan did not settle this last
  case; the same standing refused by a tournament `PATCH` remains a 422.
- Checks on a tournament `PATCH`. The deck check (mono-deck, final
  deck) is only replayed if `deck_policy` or `final_deck_rule` are sent; the
  state checks (dates, level, standing) are always replayed. Going from `multi` to `mono`
  requires sending `final_deck_rule: null` at the same time, otherwise it is a 422: the
  final rule makes no sense in mono-deck, and the server does not erase it
  of its own accord.
- Deleted deck (A8). Refused for a new line or one whose deck changes,
  compared with the current table by player; a table that keeps a deleted deck can still
  be corrected, but the deck cannot be taken again after having been left.
- **Messages.** “Round 2 is already entered for this tournament (on another
  device?).”, “The final is already entered for this tournament.”, “This tournament
  contains 4 games: delete them or detach them from the tournament first.” (“1
  game” in the singular). The rule messages name decks as
  `nom#discriminant`. Several refusals of one write are joined in a single
  message.
- **Reads.** `lazy="joined"` set on `Participation.player` and `Game.tournament`
  (the only model change, with no effect on the schema) and `selectinload` of the
  tables in lists; a test bounds the number of queries of a list of six
  games. A game without a “Me” line raises an explicit `RuntimeError` instead
  of a response validation error. Game details return the table by
  seat, lines without a seat last; a tournament's `games` come by
  round, final last; `my_summary` is built explicitly.
- List parameters. `from` and `to` (aliases, the Python names being
  `start_from`/`played_from`) are dates for `/tournois` (start date,
  inclusive) and instants with time zone for `/parties` (an instant without a time zone
  returns 422), bounds inclusive. `casual` true keeps only casual games, false
  only tournament games. `deck_id` only looks at my line.
- **Responses.** The four routes that write or read a single game
  (`POST`, `GET`, `PATCH` and `PUT …/participations`) return `GameDetailRead`, table
  included; the list returns `GameRead`. `PATCH /parties/{id}` accepts the
  fields of `GameUpdate` only: to detach a game from a tournament, the body
  carries `tournament: null`, `round_type: "casual"` and `round_number: null` together,
  each rule being read on the merged state.
- **Tests.** `tests/test_play_routes.py` (89 tests) covers each refusal above,
  the table replacement without a uniqueness clash, the records, the sorts, the filters
  and the isolation between accounts; the Lot 6 matrix receives the eleven routes in its
  401 sweep and a test of the 404s, including through a nested reference.

Corrections from the review by the architecte-contrat agent and QA, validated by
the user the same day:

- Extreme instants. An instant like `0001-01-01T00:00:00+14:00` or
  `9999-12-31T23:59:59-05:00` does not convert to UTC (`OverflowError`, a 500).
  The `_to_utc` validator of `schemas/base.py` (shared with the sync queue)
  turns it into a `ValueError`, hence a 422, and `_utc` of `games.py` into an `InvalidRequestError`
  on `from` and `to`.
- Online race. The `flush`es of a creation or a table replacement are
  under `integrity_as_conflict`: two concurrent `POST /parties` on the same round
  give a 409 “This round or the final is already entered…”, no longer a 500. The
  exact message of `_check_round_slot` remains that of the non-concurrent case.
- Removing a round. The 409 of a deletion or of leaving a tournament is
  prefixed: “Removing this round would change the deck expected in the final: Final
  played with A#8470; best deck of the preliminaries: B#4887.”
- **Contract.** `createTournament` also declares the 409 (`commit_or_conflict` can
  return one).
- Why `PATCH /tournois` only replays the deck checks if
  `deck_policy` or `final_deck_rule` are sent. This assumes that every
  game write, `DELETE` included, replays them: the stored state is therefore already
  consistent. If a write on `game` stopped doing so, this saving
  would become a hole.
- **For C1b.** The tournament form sends `final_deck_rule: null` at the same time
  as the switch to mono, and `correctable.ts` can offer this fix on an
  `invalid` for this reason.
- Usage limits. Swapping the numbers of two rounds requires an intermediate
  step (a free number), the round being unique among my games of the
  tournament. A game without a “Me” line (only possible through direct SQL) raises an
  explicit `RuntimeError` on read rather than a response validation
  error: the user keeps this behaviour, a test freezes it.

### Delivered at step B3 (2026-10-29)

The twelve Lot 7 `/sync` operations are added to `AnySyncOperation` and
executed by `services/sync.py` (function `_execute_play`, called by `_execute`
for any type that is not one of the eight of Lot 3). No service of B1 or B2
is rewritten: each operation calls the service of the online route, with
`allow_client_ref=True` where it exists. Contract unchanged in number at 49
operations (the body of `POST /sync` widens), TS client regenerated. No migration
for the operations themselves; the review added the corrective revision R11
(second-to-last point below). What was specified while writing:

- Journal by kind. `Touched` gains `player_id`, `venue_id`, `tournament_id`
  and `game_id`, copied into the journal column of their kind and into no
  other: a `tournament.create` does not fill `venue_id`, even when it
  designates a venue. Updates and deletions also journal
  the identifier of their kind (as `deck.update` does `deck_id`), but only the
  creations carry a `client_ref` (`getattr(operation, "client_ref", None)`).
- Reference already taken. The pre-write check of `deck.create` becomes
  `_check_ref_free`, common to the five creations. It searches without a kind
  (`refs.applied_creation`), since the journal's unique index applies to all
  kinds: a venue `client_ref` reused for a player is a `conflict`
  “Client reference 'x' already designates venue 4…”, never an
  `IntegrityError`. The message of `deck.create` is unchanged (`refs.designation`
  composes it). A refused creation does not reserve its reference.
- Upsert by name. `player.create` and `venue.create` search with
  `find_by_name` (folded comparison): a known name returns the existing identifier,
  verdict `applied`, nothing is written, and the `client_ref` is bound to that
  identifier. Two references can therefore designate the same player. A folded name
  equal to that of “Me” is a `conflict` with message `players.ME_NAME_TAKEN`.
  Renaming (`player.update`, `venue.update`) keeps the route's rules: a
  name already taken is a `conflict`.
- **Designation.** Player, venue and tournament are resolved by `refs.resolve_*` (404
  for another account's identifier, `unresolved_client_ref` for an
  unknown reference or one of another kind); the game by `resolve_game_id`, whose
  existence is checked by the service. `game.update` calls
  `update_game(db, user_id, game_id, op.data, op.table.participations or None,
  allow_client_ref=True)`: fields and table in a single `commit`.
- **Codes.** Those of the plan, through `_error_code` without change: service 422
  `invalid`, 409 `conflict`, 404 `not_found`, unresolved reference
  `unresolved_client_ref`. The messages are those of the routes (a test compares the
  refusal of `player.delete` with the 409 of `DELETE /joueurs/{id}`).
- **Replay.** `SyncResourceRef` reads the nine identifier columns of the journal: a
  `replayed` returns the same Lot 7 identifiers as originally, along with the
  original verdict and timestamp.
- **Adjusted test.** `test_the_new_operations_are_not_accepted_by_sync_yet`
  (`test_lot7_sync_schemas.py`) becomes `test_the_new_operations_are_accepted_by_sync`.
- **`docs/lots/03-sync/brief.md`.** The sentence “`invalid` is not reachable through
  `/sync`” is corrected, and the “Lot 7” section is written by
  the architecte-contrat agent on 2026-10-29 (types, designation, verdicts, resolution,
  reference already taken, upsert by name, `game.update`, classification of refusals, what
  the client must do, identifiers never reassigned).
- **Tests.** `tests/test_sync_lot7.py` (36 tests): the plan's scenario in a single
  batch, spread over six batches, and replayed identically; journal by kind;
  references by kind; reference already taken (ten combinations); upsert by name
  and name of “Me”; replay, replay of a refusal, `mismatched_replay`; the three
  families of refusal in the same batch without interrupting it; invalid table without
  residue; isolation between two accounts (references, idempotency keys,
  identifiers, player and deck of another account in a table).
- **Additions after review** (backend agent). The message of an unresolved
  `client_ref` agrees with the kind (“No game was created…”); the
  docstring of `schemas/refs.py` says that a `client_ref` sent to an online
  route returns 422; the description of `POST /sync` in the contract covers the five
  kinds. 33 test cases added to `test_sync_lot7.py`, in a section
  “Coverage additions” and in “Isolation”: journal by kind
  (creations, updates, deletions), designations of the wrong kind,
  reference already taken (four creations against five), refused creation that does not
  reserve its reference, partial replay, `mismatched_replay` by kind, upsert
  replayed after renaming then after deletion, batch of 200 mixed operations,
  absence of residue, empty `game.update`, 422s that cancel the whole batch,
  isolation on a real game of the other account.
- Correction: identifiers never reassigned (R11). The review showed
  that the reference of a deleted player, venue, tournament or game
  designated the resource created just afterwards, SQLite reassigning the identifier of
  the last deleted row. Revision R11 (`e2a7819dd4a2`, section “Data
  model”) moves the four tables to `AUTOINCREMENT`: the stale
  reference now returns `not_found`. `participation` is not concerned, nothing
  designating it by its identifier. Three regression tests at the end of
  `test_sync_lot7.py` (player, game, venue and tournament, by reference and by
  identifier), which fail without the correction; migration tests in
  `test_migrations.py` (R11 section).
- **For C1b.** `tsc --noEmit -p tsconfig.app.json` fails in two places on
  the `assertNever` set by C1a (`features/sync/useOperationLabels.ts` l. 101 and
  `offline/vtes/overlay.ts` l. 313): the generated union now contains the twelve
  types, the `switch`es must handle them. A batch of a single write of several
  creations cannot repeat a `client_ref` (422 of the whole batch); the client
  queue draws a new one per creation, as for decks. A `client_ref` of
  a player or venue can designate an object that already existed (upsert): the
  `applied` verdict binds the reference to the returned identifier, and one must not
  assume that a “created” player is new.

### Delivered at step C1b (2026-10-29)

Everything that is coded against the generated types. Code in `frontend/src/offline/vtes/`
and `frontend/src/features/sync/`, tests in `frontend/tests/unit/` (vitest: 478
tests on 35 files before, 556 on 40 after, 606 on 42 after the review corrections). Neither the contract, nor `backend/`, nor
`schema.d.ts`, nor `apiRoutes.ts` were touched. `tsc --noEmit -p
tsconfig.app.json` and `npm run lint` are clean. The `core/` still names
neither game, nor tournament, nor player.

- **Builders** (`operations.ts`): all twelve, typed against `OperationOf<…>`,
  designations by overlay key (`id:<n>` / `ref:<uuid>`) or by selector
  (`toPlayerRef`, `toVenueRef`, `toTournamentRef`, `toGameRef`, `toParticipantRef`,
  `"me"` for my line). Fields not provided are omitted, `null` kept. `tournamentUpdate`
  sends `final_deck_rule: null` with a switch to `mono` (unless a rule is provided, left
  to the server). `gameUpdate` only writes `data` and `table` if they are provided: `data: {}`
  and `data` omitted keep their two fingerprints. `gameCreate` takes the current instant
  as default `played_at`.
- **Typing of the reference tables** (`references.ts`): `CREATION_BINDINGS` is written
  `satisfies Record<CreationOperationType, …>`, so that a creation added to the contract
  without an entry makes `tsc` fail; `REFERENCE_FIELDS` has the types of the union as keys.
  The paths remain strings, covered by a test that compares them with what the
  builders write.
- **The two exhaustive `switch`es** are completed: `overlay.ts` and `describeOperation.ts`
  (the label has left `useOperationLabels.ts`, which now only assembles the context).
- **Row types** realigned: the text unions of `db.ts` are aliases of the generated
  types (`TournamentFormat` gains `other`), and `refresh.ts` builds each row from
  the generated types, so a field that moves in the contract breaks compilation at that place.
- **Refresh** (`refresh.ts`): `refreshPlayers`, `refreshVenues`,
  `refreshTournaments`, `refreshGames`, added to `runtime.refresh()` in this order
  (tournaments before games: a settled game leaves `settled` when the games
  mirror is replaced, and its tournament's record must already be up to date). Games are
  reread incrementally (mirror choice validated at C1a); tournaments, in
  detail, **every time**: the decks admitted in the final change with a game without the
  tournament's `updated_at` moving, a reread conditional on this field would have left them
  stale. 404 on a detail: row omitted; 401: mirrors intact, `authRequired`;
  other error: refresh cancelled, old mirror intact. Each mirror only prunes
  its own family of `settled`.
- **Projection** (`overlayPlay.ts`, called by `overlay.ts`): players, venues, tournaments and
  games created offline under `ref:<uuid>`. Each resource carries a canonical key
  (`key`) and its `aliases` (`id:<n>`, each bound `ref:<uuid>`); `findByKey` and the hooks
  find it by any of them. **Upsert by name**: a creation under the name of an
  existing resource, from the mirror or the queue (case and accents ignored), adds nothing and
  adds its reference to the aliases; the name of “Me” is a refusal by the server, so nothing is
  projected. Two references bound to the same identifier are deduplicated, the one bound
  earliest giving the canonical key (on equal `boundAt`, the alphabetical order of
  references: hence the aliases). Tournament record recomputed locally as soon as a game
  write touches it (creation, correction, deletion, change of tournament: both
  records), `summaryProvisional` true while the write is in the queue; a settled
  operation not yet picked up recomputes without the provisional mark. The decks admitted in the final
  and the counters of players and venues are not recomputed offline.
  Before the first refresh, my table line carries the key `id:0` (“Me” is
  unknown to the mirror); `isMe` is authoritative.
- **Reads and hooks**: `readPlayers/Venues/Tournaments/Games` and their “by
  key” versions, `useLocalPlayers`, `useLocalVenues`, `useLocalTournaments`, `useLocalGames`,
  `useLocalPlayer`, `useLocalVenue`, `useLocalTournament`, `useLocalGame` (see the README).
- **Actions** (`runtime.ts`): `createPlayer`, `ensurePlayer`, `updatePlayer`,
  `deletePlayer`, `createVenue`, `ensureVenue`, `updateVenue`, `deleteVenue`,
  `createTournament`, `updateTournament`, `deleteTournament`, `createGame`, `updateGame`,
  `deleteGame`. Creations return `{ clientRef, key, entry }` (a new `client_ref`
  each time). `ensurePlayer` and `ensureVenue` (added to the plan's list) put nothing
  in the queue for a known name, useful for entry “as you type”; the server does
  the upsert anyway. `updateGame` with `table` raises `GameTableUnknownError` (nothing in
  the queue) for an unknown table or a game not found: the substantive safeguard of the mirror
  choice.
- **Sync screen**: labels (“Game of 24/10, round 2”, “Creation of tournament
  “X””, “Player “Marc”: renamed to “Marco””…), citing resources by name including
  for a refused creation; corrections (`playCorrection.ts`, pure, and
  `PlayCorrectionFields.tsx`): round, players at the table, seat, VP, GW and deck of my line
  for a game; policy, final rule, level, rounds, players, standing for a
  tournament (a switch to mono always sends the rule as `null`, and an operation without
  `final_deck_rule: null` receives the correction automatically, with its explanation); name
  of a player or venue, city; the decks admitted in the final are cited after a `conflict`
  when the tournament knows them. Cascading refusals are filed under their root
  (`groupCascades` + `referencesOf`, all kinds) with the note “Follows from the refusal of: …”;
  the order of the list follows the groups. The reason `unresolved_client_ref` is no longer labelled
  “Original deck…” but “Original creation not found or refused”.
- **Tests**: `vtesPlayOperations` (builders, references, cascades), `vtesPlayOverlay`
  (keys, aliases, upsert, provisional record, tables), `vtesPlayRuntime` (the plan's scenario
  offline then replayed against the fake server, identifiers that overlap across kinds,
  upsert with two references, incremental, 404, 401, pruning by family, table safeguard),
  `features/sync/playLabelsAndCorrections` (labels, corrections), `ui/syncPlay`
  (cascade, round correction, mono correction, label without an invented name). The fake
  server (`fakeServer.ts`) now knows the twelve operations and the six `GET`s.
  A Workshop test (`home.test.tsx`) expected an archetype that the fake server did not
  keep and only passed through a display timing effect: the fake
  server now keeps the archetype.
- **Review corrections (2026-10-30)**, after QA's review, which had mutated the
  code and found four reproduced defects and uncovered cases.
  1. *Final rule alone.* Correcting a `tournament.update` that only carries
     `final_deck_rule` erased the rule: the draft assumed mono by default.
     The draft's policy is now that of the operation, or empty if it does not
     carry it; `final_deck_rule` is only forced to `null` if the operation carries
     `deck_policy: "mono"`. The “Final deck” selector stays displayed for an
     operation that does not touch the policy. I did not plug in the policy of the
     known tournament: it would change nothing of what the correction sends.
  2. *Omitted GW.* The projection applies `certainGameWin` when the GW is absent or null,
     like `resolved_game_win`: three preliminaries at 1, 2 and 3 VP with four players
     give one GW, locally as on the server. Tested on the shared case table, and on
     a table correction (number of players of the game).
  3. *Stale name.* A game without a tournament no longer has a `tournamentName`; a game
     that changes tournament takes the new one's name.
  4. *Partial refresh.* If reading the tournaments fails, games are neither
     reread nor pruned in that pass, otherwise a settled game left `settled`
     before its tournament carried the record: the tournament fell back to zero rounds, with no
     provisional mark. The report stays `complete: false`; the behaviour on 401 is
     unchanged.
  Coverage added: pruning by family of tournaments and venues, 404 on a tournament
  detail, tournaments-then-games order, filters and sorts of the four reads, the four
  hooks by key (not read, not found, alias, key change), “Me” guard at
  upsert, `tournamentName` taken from `GET /parties`. The new tests are in
  `vtesPlayCoverage.test.tsx`, `vtesPlayOverlay.test.ts`, `playCorrectionFields.test.tsx` and
  `playLabelsAndCorrections.test.ts`. Each correction was checked by undoing it: the
  corresponding test fails. The comments of `core/references.ts` no longer cite any
  VtES notion.
- **Vitest flakiness (2026-10-30)**: three causes, all unrelated to Lot 7.
  1. *Collection counters lagging behind the list* (`StockPage.tsx`): the list and
     the tab counters came from two independent `useLocalStock`, hence two
     Dexie `liveQuery` that complete in any order; `stock.test.tsx` read
     the counters as soon as the list was there. A defect also visible on screen (list
     displayed, counters absent for a moment). Minimal correction **of the component**: a
     single read (language, set, search), the category then applies as a
     mere predicate (it was already on the client side in `readStock`); the tests wait
     for the value of the counters with `waitFor` / `findBy*`.
  2. *Enter shortcut read before the effects are set* (`decks.test.tsx`, “opens the
     deckbuilder… Enter shortcut”, and two neighbours): `useKeyboardShortcuts` updates its
     bindings in a passive effect, and `findBy*` returns as soon as the DOM has
     changed, sometimes before that effect; the keystroke then saw the `selectedDeck` of the
     previous render (`null`). Test correction: `flushEffects()` (new, `harness.tsx`)
     between waiting for the screen and the keystroke. The hook is unchanged: a human does not type
     within the millisecond that follows the render.
  3. *Cold dynamic `import()` under load* (`accountMenu.test.tsx`, `<ReconnectBanner />`):
     the test imported the component in the test body; on a saturated machine the
     cold transformation of the module took 22 s for a 15 s timeout. Static import. The
     `import()`s of `client.test.ts` and `barrel.test.ts` are intentional (they test the import
     itself) and remain exposed to the same risk under extreme saturation.
  No `retry`, no timeout raised. Measure: a full run under heavy load (4
  saturated cores) failed on cause 3; causes 1 and 2 do not reproduce in
  isolation, they were established by reading the code. After correction, 12 consecutive full
  runs (606 tests on 42 files) are green.
- **E2E**: no new scenario (the bulk of the e2e comes with the screens). The 51
  existing tests pass, after one correction: `offline-db-schema.spec.ts` still expected
  version 40 of the IndexedDB schema and ten stores, C1a's version 5 (50, fourteen
  stores) had made it wrong without anyone seeing (C1a had not rerun the e2e).
- **README** of `frontend/src/offline/`: section “Play tracking”, order and
  incremental nature of the refresh, limits.

For D1 (frontend-react), the essentials: write through `useVtesOffline().actions`, read through the
`useLocal*` hooks, designate every resource by its key (`ref:<uuid>` / `id:<n>`), never
compare two keys by hand (aliases), only offer “Edit the table” if
`game.table !== null`, offer the round through `nextRoundNumber` and the GW through
`certainGameWin`. Detail in the README.

### Delivered at step D1 (2026-11-02)

Navigation, game list, entry and detail, on mobile then on desktop. Code in
`frontend/src/features/games/`, tests in `frontend/tests/unit/ui/games.test.tsx`
(vitest: 606 tests on 42 files before, 660 on 43 after the QA review corrections) and two e2e against the real
back end (`tests/e2e-real/games-saisie.spec.ts` at 390 × 844,
`tests/e2e-desktop-real/games-saisie.spec.ts` at 1440 × 900; 51 Playwright tests before, 53
after). Neither the contract, nor `backend/`, nor `schema.d.ts`, nor the offline layer were
touched. `tsc --noEmit -p tsconfig.app.json` and `npm run lint` are clean.

- Navigation (P2). Fifth “Games” tab (`ph-trophy`, `nav-games`) between Decks
  and Search, tab bar with five `minmax(0, 1fr)` columns and margin `10px 6px 26px`; desktop
  tab `topnav-games` between Decks and Sync, chord `G P` in
  `NAV_SHORTCUT_BINDINGS` (derived from `TOP_NAV_ITEMS`). The tab is active on `#/parties`,
  `#/parties/<clé>` and `#/tournois`. Three hash routes (`games`, `game`, `tournaments`) and
  the intent `#/parties?action=nouvelle`, consumed once by `consumeIntent` like
  `#/decks?action=nouveau`. None carries the name of an API resource.
- **Games | Tournaments selector** (`PlaySwitcher`): two links, hence two routes, segmented
  on mobile and as underlined tabs with counters on desktop, through the stylesheet alone.
  `#/tournois` renders `TournamentsPage`, read-only: local list or “No tournaments”,
  with no creation or link to the Address book. It is the only component D2 replaces.
- **List** (`GamesPage`). Mobile: groups by day, tabs All / Tournament / Casual,
  “Deck, venue” sheet, “Waiting for sync” badge, “New game” pill.
  Desktop: sortable table (Date descending by default, a click on a header
  reverses the direction), three text selectors Type / Deck / Venue on the same state as mobile,
  dense detail on the right, `N` shortcut. Empty, loading and “No game
  matches these filters.” states. The “Games · N” counters count the total, the subtitle
  the filtered list (Decks pattern).
- **Entry** (`GameForm`, `ChoicePanel`). A single `Sheet`: full-screen on mobile with floating
  pill, on desktop a 460 px panel with a `SheetFooter` foot and `⌘↵`. Guessed context (when
  as `datetime-local`, venue of the last game, tournament, round offered by `nextRoundNumber`),
  players 4 / 5 / “Other” (2 to 6), my deck (active first, the last played at the head of its
  group, help “Last played · round 2”), seat, VP in steps of 0.5, GW, collapsed opponents,
  notes. The venue and the opponent are created as you type through `ensureVenue` /
  `ensurePlayer`. The messages checkable on the spot of screen 25 are all there: mono-deck
  with the link “Go back to …”, VP beyond the table (“At most 4 VP with four players.”),
  GW below 2 VP. In a multi-deck final the list is reduced to the tournament's admitted decks
  (`admissibleFinalDecks`, read at the last refresh), with the best round of
  each. When correcting, only the modified fields are sent, and the table only if it has
  changed; the notes of each line are carried over as they are.
- **Local rules** (`gameFormModel.ts`, pure, tested without an interface): `gameWinAdvice`
  (certain GW locked, uncertain to be declared, forbidden below 2 VP), `vpOverTable`,
  `buildParticipations`, `formErrors`. The certain GW does not untick, and errors
  checkable on the spot block sending (see below); the rest is suggested or flagged.
- **Detail** (`GameDetail`, `GameDetailPage`): title “3 VP · Game Win”, facts, table by
  seat (free seats as “not named”, lines without a seat below the table, the lent
  deck as “with my X, on loan”), “Edit”, “Edit the table” (hidden when
  `game.table === null`, and table entry then absent), “Delete” in two
  steps. On desktop, the same component makes the right panel (`dense`) and the page
  `#/parties/<clé>`, with `E` and `T`, inactive inside a field and behind a sheet.
- **Departures from the handoff**, all intentional:
  1. The selector for venue, tournament, round, deck and number of players **replaces
     the form in the same sheet** instead of stacking a second sheet: two
     open `Sheet`s would both respond to `Esc` (each listens to the document) and
     would close the entry. `Esc` in a selector therefore returns to the entry.
  2. An opponent's seat and the lent deck are native `<select>`s (44 px square
     for the seat), not a tap that cycles or a sheet: the thumb choice stays that of the
     system, and everything fits in the same sheet.
  3. The mobile filter sheet uses two `<select>`s (deck, venue) like the
     Collection's, not checklists.
  4. The “When” field is a native `datetime-local`, not a drawn picker.
  5. The tournament selector offers no creation: that belongs to D2.
  6. The round offered at entry is always a preliminary; “Final” is chosen in
     the round selector, with no rule on the number of planned rounds.
  7. The venue selector has neither a “Recent” section nor a “last used” note: the venue
     of the last game is only offered by default.
  8. Desktop has no “Name the table ⌄”: the “Opponents” block is the same,
     collapsed, as on mobile.
  9. The detail's actions are buttons (deck detail pattern), not 44 px
     pills.
  10. VP and seat are not side by side when space is short (screen 14): they follow one another.
  11. The selected deck line of the selector has neither an `accent-900` background nor a filled
     `check-circle`: it is in `accent-200` with a tick, like the other selectors.
- Invalid entries: sending is refused (user's decision, 2026-11-02). The
  handoff said “the client suggests, it does not block”; the user decided the
  opposite for errors checkable on the spot. As long as one of them is displayed
  (GW ticked below 2 VP, VP beyond the table, table too full), “Save” stays active
  but refuses to send and moves focus to the first alert (`role="alert"`, `tabIndex=-1`):
  more accessible than a greyed button, which does not say why. VP typed on the keyboard are
  rounded to the half point. Mono-deck and final deck remain warnings (the
  client does not always know the exact rule), the server decides them.
- Corrections after the QA review (2026-11-02).
  1. *Focus.* Towards a selector, focus goes to its title; on return, to the button that
     opened it (`data-return-focus`).
  2. *Table too full.* The alert moves out of the collapsed block, under the choice of number of players;
     switching to a smaller table also flags the seat removed (“David's seat 5”).
  3. *`N` during an edit.* `GameDetail` lifts `onEditingChange`; `GamesPage`
     cuts `N` during the “Edit” sheet.
  4. *Blocking*: see above.
  5. *Deck.* The selector offers “No deck” (outside a restricted final). A deck absent from the
     mirror is called “Deck unknown on this device”, never “deleted”: the mirror does not keep
     deleted decks. On the server side (`games.py`, read-only), replacing a
     table only raises the “deleted deck” refusal against a new line or one whose deck changes
     (`kept_decks`, A8): sending back the table with a deck deleted since, unchanged, passes, and
     the entry has nothing to avoid. Choosing it again, for its part, would be refused.
  6. *Blanks.* The draft's `vp` and `gameWin` are nullable: a corrected game whose VP
     had not been entered keeps them `null`, does not send back the table for a correction of
     the notes alone, and never turns them into 0 or `false` without an action. The notes of
     each opponent line are carried over; the model has nothing else to preserve (VP,
     GW and line notes are the only data of a line, A13).
  7. *Creations.* `ensureVenue` / `ensurePlayer` go through `useGuardedAction` (error
     displayed), and the draft is updated by function, with no stale state.
  8. *Remembered GW.* As soon as it becomes certain, `gameWin: true` enters the draft and stays
     there: if the VP drop afterwards, it stays ticked, the help becomes “It is up to you to say”.
  9. *Copy.* No more reference to the Tournaments tab; the help for admitted decks goes to the plural
     (“Decks tied for best round…”); “Today, 21:42” is displayed under the
     “When” field; `TournamentsPage` and the tournament selector give a readable date.
  10. *Desktop selection.* The created game becomes the selected line (`onSaved`).
  11. *Style.* The tint of disabled boxes now only targets the seats (`.chip--square`).
  The certain GW is never hard-coded in the interface: everything goes through `certainGameWin`.
- **Small additions to the common components**: `Stepper` gains a `step` prop (1 by default,
  0.5 for VP), `Switch` two optional props (`labelIcon` for the padlock,
  `hintTestId`). No style class changed behaviour; the new ones are
  grouped at the end of `index.css`, with no new token.
- **What is missing from the offline layer**: nothing that blocked a screen. Two remarks for
  D2: the decks admitted in the final are not recomputed offline (already noted), so a final
  entered in the same session as the round that determines it is only restricted at the
  next refresh; and `updateGame` only accepts a complete `table`, which the entry
  respects by carrying the notes over and only sending the table back once modified.
- **Left for D2**: tournament creation, detail, standing and deletion (`TournamentsPage`
  to be replaced, route `tournament`), “Add round N” / “Enter the final” (the entry
  already accepts `initial={{ tournamentKey, roundType }}`), Address book and its button, “Current
  tournament” card and “New game” shortcut of the Workshop, extension of the active state of
  the Games tab to the Address book route, shortcuts `R` and `F`.

### Delivered at step D2 (2026-11-02)

Tournaments, Address book and Workshop, on mobile then on desktop. Code in `frontend/src/features/games/`
(`TournamentsPage`, `TournamentDetail`, `TournamentDetailPage`, `TournamentForm`,
`NotebookPage`, and two pure modules, `tournamentModel.ts` and `notebookModel.ts`) and in
`frontend/src/features/home/HomePage.tsx`. Tests in
`frontend/tests/unit/ui/tournaments.test.tsx` (51 tests) and, after the QA review,
`frontend/tests/unit/tournamentModelEdges.test.ts` (8 edge-case tests); vitest goes from 660
tests on 43 files to 719 on 45 (708 before the planned-rounds fix, see “Planned rounds
and final”). The QA review of the fix then adds `tests/unit/roundCountEffectEdges.test.ts`
(5 tests) and `tests/unit/optionalStepper.test.tsx` (3 tests), which brings the suite to 727 tests
on 47 files, green on a full run (2026-11-02).
`games.test.tsx` and `routes.test.ts` followed the routes
that became real. No e2e was added (53 Playwright tests before as after): the tournament
journeys against the real back end are at step E. Over four full runs, three gave 53 out of 53
and one 52 out of 53: `tests/e2e-real/rejections.spec.ts:202` (deck archived in the meantime), unrelated
to D2, failed once then passed on every following run. Its error
message was not kept. It is an e2e flakiness to watch at step E. Neither the contract, nor `backend/`, nor `schema.d.ts`, nor the offline layer
were touched. `tsc --noEmit -p tsconfig.app.json` and `npm run lint` are clean.

- **Routes.** `#/tournois/<clé>` (same key form as games, `id:<n>` or
  `ref:<uuid>`) and `#/carnet`, two hashes: the service worker never sees them, and neither carries
  the name of an API resource. The Games tab is active on these two routes, tab bar as top
  bar; `routeId` carries the tournament's key, so that focus returns to the content when moving from one
  tournament to another. Both pages are loaded on demand and preheated like the others.
- **Tournament list** (screen 17, d12). One line: name, meta “24 Oct. · Le Bar à Dés ·
  multi-deck” (the year only appears if it is not the current year), record “2 GW · 7.5 VP ·
  3 rounds” (+ “· finalist”), standing “3rd / 27” or “in progress”, “pending” badge.
  Mobile: the line leads to the detail, creation too. Desktop: master/detail `380px / 1fr`, the line
  selects, creation selects the new tournament, `N` opens the creation of a tournament (and not
  of a game: the Games page keeps its own). Empty state with its “New tournament” button.
- **Creation sheet** (screen 18, d13). The handoff's fields; a level that forbids
  multi-deck (national championship, Grand Prix, continental championship) greys the option, switches to
  mono and removes “Final deck”. When editing, only the changed fields are sent; switching to
  mono sends `final_deck_rule: null` automatically (the offline layer takes care of it). The venue is chosen or
  created as you type, in the same sheet.
- **Detail** (screens 19 and 20, d12). Preliminary GW and VP record | final (“—” before the final),
  line “Provisional record: round 3 is waiting for the network” when a game of the tournament is queued;
  “final deck” block (mono: the deck of my rounds; multi: the admitted decks read at the last
  refresh, with “here round 2” for the “best deck” rule; nothing as long as the rule
  is not announced); my rounds (each leads to its game), the final apart; “Add
  round N” (disappears once `round_count` is reached, and as soon as a final exists, whether
  `round_count` is known or not) and “Enter the final” (disappears when it exists) open the
  pre-filled entry; “Edit”; “Delete the tournament”. See “Planned rounds and final”
  below for the detail of the behaviour.
- Final standing. “My place [ ] out of [ ] players”. Place 1 pre-filled with a GW in the
  final; the number of players is asked again if missing, with the brief's help; a finalist reads
  “your place is from 1 to 5”. Same rule as game entry (decision of 2026-11-02):
  “Save the standing” is active as soon as a place is entered, but as long as a checkable
  error is displayed (beyond the number of players, a place other than first with a GW in the
  final, beyond fifth after a final), it refuses to send and moves focus to
  the alert (`role="alert"`, `tabIndex=-1`). Nothing is sent if neither the place nor the number of players
  has changed.
- **Deletion.** Refused on the spot, without queuing anything, when the tournament contains
  games (“This tournament contains 4 games: delete them or detach them from the tournament first.”);
  otherwise two steps, “Confirm deletion” / “Keep”. The button waits for the games
  to be read, so as not to let a non-empty tournament through.
- **Desktop shortcuts `R` and `F`** (add the round, enter the final), same mechanics as `E` and
  `T` of the game detail: inactive inside a field and behind a sheet, and the parent page
  cuts `N` while a sheet of the detail is open.
- **Address book** (screens 21 and d14). “Address book” button at the head of the Games screen and of the
  Tournaments tab. Mobile: segmented “Opponents · N | Venues · N”; desktop: two columns. “Me” at the
  top, with its label, renamable and never deletable. Renaming in place (`Enter` confirms,
  `Esc` cancels), duplicate refused by folded comparison (case and accents ignored, like
  `fold_text`, Me included). Deletion refused with its reason when the opponent or the venue
  is used, otherwise two steps. The usage retained is the larger of the server counter and what
  the games and tournaments read on the device show: the counter does not follow the queue, but a
  game entered offline must already count.
- **Workshop** (P8, screens 22 and d15). “Current tournament” card (started today or yesterday, in
  local date, with no final standing): name, last round, “Enter round N” or “Enter the
  final”, which opens the pre-filled entry; on desktop, `↵` outside an interactive control does
  the same. Once the final is entered, the button becomes a link “Enter the standing” to the detail.
  “New game” shortcut to `#/parties?action=nouvelle`: 44 px pill on mobile, first
  shortcut (accent, trophy) on desktop. No statistics.
- **Planned rounds and final** (user's decision, 2026-11-02, which settles the open
  point “one more round is still offered after the final when `round_count` is unknown”).
  `round_count` is the number of **preliminary** rounds; the final has no number and there
  is only one. The computation (`nextRoundOf`, `canAddRound`, `roundCountEffect` in
  `tournamentModel.ts`) follows the current value of `round_count`, so that an edit of the
  tournament is reflected at once in the detail and in the Workshop:
  - `round_count` unknown: “Add round N+1” (primary) and “Enter the final”
    (secondary); once the final is entered, no more round button.
  - known, not reached: “Add round N+1” remains the primary button.
  - known and reached, without a final: “Add round” has disappeared and “Enter the final” becomes
    the primary button (accent); the Workshop offers “Enter the final”.
  - final entered: neither one more round, nor a final; the Workshop offers the standing.
  - raising `round_count`: the next round comes back; lowering it to the highest round
    entered: the final takes over.
  - lowering it **one** round below the highest round entered, without a final (also when going from
    “unknown” to N − 1): that round's game becomes the final. The “Edit” sheet
    announces it (“Round N, already entered, will become the final.”); on sending, two operations
    **in this order**: `game.update` (`round_type: "final"`, `round_number: null`), then
    `tournament.update` with the new `round_count`. In the other order, the server would refuse the
    lowering (`backend/app/services/tournaments.py`). The overlay reflects both pending
    operations: the game appears as the final offline and the provisional record follows; no
    change to the offline layer was needed.
  - lowering it by **more than one** round, or below the highest round while a final exists: local,
    blocking refusal. “Save” stays active but sends nothing and moves focus to the alert
    (`role="alert"`, `tabIndex=-1`), with the message of the 409: “Round N is already entered: the
    tournament cannot have fewer than N round(s).”
  - Final deck rule (A11): not checked on the spot. The client does not know how to compute the
    admitted decks (`admissibleFinalDecks` is only a mirror of the last server read, with no
    equivalent pure function in `offline/vtes/`). If the converted game plays a deck that the
    `best_performing` or `free_choice` rule does not admit among the remaining preliminaries, or if
    removing the last preliminary changes the deck expected in the final, it is the server that
    decides on replay, with a refusal visible on the Sync screen. Nothing is established on the
    client side. The QA review checked it against the service with pytest on a throwaway database, through the
    `PATCH` routes (the `/sync` path calls the same service, without having been replayed): the
    nominal case passes in the announced order, and the reverse order returns 409. In the three refusals tried
    (`free_choice`, `best_performing`, standing contradicted by a GW of the converted game),
    the conversion is refused, then the lowering is too, since a preliminary remains above
    the new `round_count`. Both refusals are displayed and nothing is half applied.
  - **Known limit**: two local games on the same highest round (two devices
    offline; the server, for its part, forbids it through a unique index). `roundCountEffect` converts the most
    recent, the other stays preliminary, and the lowering is refused with 409 on replay. Nothing
    inconsistent is written. No fix planned.
  - During the local read of the games (a few milliseconds), “Save” waits when
    the number of rounds has changed, so that the conversion or the refusal are judged on the real
    rounds.
- **Departures from the handoff**, all intentional:
  1. The actions of the tournament detail are buttons (deck and game detail pattern),
     not 50 px floating pills; “Add round N” is the accent button.
  2. The final standing is always displayed, not only “at the end of the tournament” (screen 20):
     nothing tells the tool that a tournament is over, and d12 greyed it “until the tournament is
     over”, which the decision of 2026-11-02 replaces by the refusal of an invalid entry.
  3. “Tournament not found” points back to “Back to tournaments →”, not “Back to games →”.
  4. Address book renaming has an “OK” button and a “Cancel” button at both widths (the
     handoff only shows the keyboard on desktop), with the reminder “↵ confirm · Esc cancel” on
     desktop. Desktop actions are text, mobile ones 44 px icons.
  5. The “Current tournament” card is only rendered in one place at a time, chosen by the
     width (under the title on mobile, between the figures and “In progress” on desktop), and the
     “New game” pill on mobile is a styled link, not a `Pill`.
  6. On desktop, the “Table” column of the rounds states the number of players and names the opponents,
     truncated to the width; the page `#/tournois/<clé>` opened by hand on desktop keeps the mobile
     shape of the detail (the table is specific to the panel).
  7. The `.seg` selector (segmented) also serves the Address book; the classes `.seg`, `.seg__option`,
     `.seg-field` and those of the tournament sheet are grouped at the end of `index.css`, with no
     new token.
- **What is missing from the offline layer**: nothing that blocked a screen. Two limits already
  announced now show on screen: the decks admitted in the final are not recomputed
  offline (the block then merely says that the deck of the best round will be read at the next
  refresh); the `gameCount` and `tournamentCount` counters do not follow the queue (the
  Address book crosses them with the local reads). `LocalTournament` carries neither the number of games
  nor the date of last write: the deletion refusal counts the games read locally.
- **Left for E**: mobile and desktop e2e of the three screens against the real back end (offline
  creation, rounds, standing, Address book, Workshop card), extended authorisation matrix, and
  end-to-end check of the labels and corrections of the Sync screen for the
  tournament operations (written at step C1b, not yet exercised by an e2e). Still pending, outside D2: the
  `?` shortcut legend and the global search field, which come back with Search.

### Delivered at step E (2026-11-02)

Audit of the tests against “Expected tests (E)”, then addition of what was missing. Only
test files were touched: neither the app's code, nor the contract, nor `data-testid`.
No code defect was found.

- **Back end.** Most bullets were already covered by steps A2 to B3 (authorisation
  matrix of 49 operations, `test_vtes_rules_play.py`, `test_play_routes.py`,
  `test_sync_lot7.py`, `test_migrations.py`). 19 tests fill the gaps: 18 in
  `backend/tests/test_lot7_qa_gaps.py`, and one in `test_migrations.py` (database at Lot 6 with a
  deck and a journal, upgraded to head then downgraded, deck and journal identical at each
  step). The gaps filled: VP off the 0.5 grid through the route (refused at the schema,
  422 `multiple_of`); the three championship levels by creation and by `PATCH` (only the
  continental one was by `PATCH`); VP or GW of an opponent through table `PUT` and through `/sync`;
  lent deck with no effect on the admitted decks and on the best deck; table reduced to my
  line only; “Me” unique from `POST /inscription` to reconnection; final deck refused through
  `/sync`; and the conversion “last round → final then lowering of `round_count`” **through
  `/sync`**, which D2 had only checked through `PATCH` (nominal order applied, reverse order:
  lowering refused as `conflict` and conversion applied alone, replay as `replayed`).
  `uv run pytest` under coverage: 2258 passed, 2 known `xfail`; `ruff check` clean;
  back-end CRAP empty (worst 21, `admissible_final_decks`, 100% covered).
- Front end, e2e against the real back end. Six tests, 59 Playwright on 28 files instead of 53
  (8 `chromium`, 30 `real-backend`, 3 `desktop`, 18 `desktop-real-backend`, checked by
  `--list` and at run time), two green full passes. Shared helpers in
  `tests/e2e-real/support/play.ts`.
  - `club-sans-reseau.spec.ts`, **at both widths**: the plan's “at the club without network”
    scenario. Offline, a multi tournament (best deck) and its venue, two rounds with Marc (deck
    on loan) and Léa, provisional record “1 GW · 4 VP” read before synchronisation, offline
    reload, then a single `POST /sync` without refusal; the server has each object once, and the
    replay of the captured batch returns six `replayed`.
  - `finale-refusee.spec.ts` (mobile): `free_choice` final played with a deck outside the
    preliminaries, refused, corrected from the Sync screen; then a
    `tournament.update` refused and corrected. It is the first e2e to exercise the labels and
    corrections of tournament operations written at C1b.
  - `partie-amicale-deck-hors-ligne.spec.ts` (desktop): `deck.create`, `player.create` and
    `game.create` in the same batch, the game and the loan pointing to the deck's `id`.
  - `tournoi-en-cours-classement.spec.ts` (mobile): “Current tournament” card of the Workshop,
    round 2 pre-filled, then “Enter the final”, then “Enter the standing”; two invalid
    places refused on the spot without sending anything, then “3rd / 27”.
  - `carnet.spec.ts` (desktop): “Me” renamable and not deletable, folded duplicate refused,
    deletions refused with a reason then accepted on unused names, five operations
    reflected by the server.
  One width only for the last four, each time the one the existing e2e did not
  already cover or the most constrained one. Vitest: 752 tests on 49 files, none to add
  (`certainGameWin` on the shared table and Dexie 4 → 5 were covered); lint, `tsc` and
  front-end CRAP clean (worst 30.0, no rise). `rejections.spec.ts:202` did not fail.
- Note on the projection. After synchronisation, the key of an object created offline
  remains `ref:<uuid>` and `id:<n>` is added to it as an alias: `#/tournois/id:<n>` opens the same
  tournament. This is intentional (stable key); the e2e check it in this form.
- Observation without fix. The Workshop card designates the last round by
  `played_at`, rounded to the minute at entry: two rounds entered in the same minute may be
  poorly separated. No effect in real use.
- **Left of the end-of-lot criterion, outside E**: the manual check on a phone (a
  game in airplane mode, synchronised when the network returns) and step F.

### Delivered at step F (2026-11-02)

- Development database. `backend/vtes.db` is at `e2a7819dd4a2` (R10 then R11 in a
  single `upgrade head`), pre-migration backup in `backend/vtes.db.lot-7-etape-e.bak`
  (at `89695b77ef45`; the name differs from the `pre-lot7-<horodatage>` planned above). Compared
  row by row with the backup: the 58 journal operations, the 28 stock entries, the
  deck and its 20 lines, `deleted_deck_card` and the account are identical; one “Me” for
  the single account; `player`, `venue`, `tournament` and `game` with `AUTOINCREMENT`,
  `participation` not (intentional, R11); `foreign_key_check` empty, `integrity_check` at `ok`.
- **Check on a phone** done by the user the same day. It left in the database
  two venues, one opponent, one tournament and two games, that is eight more operations in the
  journal (66), all `applied`.
- **Documentation.** CLAUDE.md updated (header, § 5, 6, 7, 11, 12, P9 carried over,
  provisional warning removed). The README of `frontend/src/offline/` had already received
  its Lot 7 sections at steps C1a and C1b (“Chaining references of several kinds
  in the same batch”, “Play tracking”, limits): nothing to add there.

### `/sync`

Twelve more types, named on the model of the existing eight:

| Type | Designation | Note |
| --- | --- | --- |
| `player.create` | mandatory `client_ref` | upsert by name (P5) |
| `player.update`, `player.delete` | `PlayerRef` | |
| `venue.create` | mandatory `client_ref` | upsert by name (P5) |
| `venue.update`, `venue.delete` | `VenueRef` | |
| `tournament.create` | mandatory `client_ref` | `venue` as `VenueRef` |
| `tournament.update`, `tournament.delete` | `TournamentRef` | |
| `game.create` | mandatory `client_ref` | full table; `tournament`, `venue`, each `player` and `deck` as references |
| `game.update` | `GameRef` | game fields, and optional full table |
| `game.delete` | `GameRef` | |

Each `XRef` is `{"x_id": n}` or `{"client_ref": "…"}`, never both,
like `DeckRef`. `SyncResourceKind` gains `player`, `venue`, `tournament`,
`game`; `SyncResourceRef` gains the four identifiers. Refusals follow the
Lot 3 rule: those the online route would have raised, with the same
message: `invalid` for a table, round, score, level,
date or standing rule, on creation as on edit, since these
rules are in the service and not in the schema (the contradicted standing is `invalid`
on `tournament.*` and `conflict` on `game.*`, like the 422 and 409 of the
routes); `conflict` for mono-deck, the
final deck, a deleted deck, a round already entered, a name already carried
by “Me”, the deletion of “Me” (never deletable), the deletion
of a resource still used (tournament containing games, venue in
use, player present at a table), a `round_count` brought below a round
already played, the removal of a preliminary that would change the deck expected in
the final, a name already taken on renaming (`player.update`, `venue.update`) and a
client reference already taken by another creation; `not_found` for a
resource absent, deleted (the reference of a deleted resource never designates
the next one, R11) or belonging to another account. A refusal does not interrupt
the batch.

The scenario that must work end to end, in a single batch or spread over
several: `deck.create` (the day before, offline), `venue.create`,
`tournament.create` (multi, free choice), `player.create` ×2, `game.create`
round 1 with two named opponents, one of whom plays one of my decks on
loan, `game.create` round 2 with another deck, `game.create` final with the
deck of round 1, `game.update` (correction of my VP and my GW),
`tournament.update` (`player_count`, `my_ranking`). Each operation designates
the previous ones by their `client_ref`.

“Lot 7” section of `docs/lots/03-sync/brief.md` written by the architecte-contrat agent
on 2026-10-29, as for Lots 4, 4b and 6; it is authoritative for the detail of
refusals and of reference resolution.

## Offline layer

- **Dexie database, version 5**: stores `players` (`id, foldedName`), `venues`
  (`id, foldedName`), `tournaments` (`id, startDate`) and `games`
  (`id, tournamentId, playedAt`), a game's table being kept in its
  row, since it is replaced as a whole (A3). Addition of stores only,
  with no key change: a single version step, no data lost, unlike
  versions 3 and 4 of Lot 4.
- **Mirrors and refresh** (`refresh.ts`) through the four list `GET`s,
  plus `GET /tournois/{id}` and `GET /parties/{id}` when a detail is opened.
  A 401 leaves the mirrors as they are, as in Lot 6. A tournament's record
  and the decks admitted in the final come from the server; for an entry not yet
  synchronised, the record is recomputed locally (A14) and marked provisional.
- **Overlay** (`overlay.ts`): a game, tournament, venue or player
  created offline appears under a `ref:<uuid>` key, like a deck. Keys
  `PlayerKey`, `VenueKey`, `TournamentKey`, `GameKey` on the model of
  `DeckKey`.
- **Actions** (`useVtesOffline().actions`): one per operation type, with no
  blocking call. Entering a game at the club must never wait for the
  network (§ 10).
- **`client_ref` mappings**: `RefBinding` of the generic core (`core/`)
  only knows `ref → id` and stays as is, the UUIDs not overlapping
  from one kind to another. It is the `vtes/` adapter that reads the right identifier
  in the verdict according to the kind. No line of `core/` must name a
  game or a tournament: that is the condition for the port to Barrin (Lot 10).
- **Ported rule** (A14): `certainGameWin` in `vtes/`, tested on the same
  case table as `certain_game_win` on the Python side.
- **Labels and corrections** (`useOperationLabels.ts`, `correctable.ts`):
  readable label for each new type (“Game of 24/10, round 2”),
  correction offered for the `invalid` refusals of a table and the mono-deck
  and final deck `conflict`s, with the admitted decks in the message.
- **Pre-filling on the client side, arbitration on the server side**: in a mono tournament, the
  form offers the deck already played and warns if it differs; in a multi
  final, it offers the admitted decks known to the mirror; the next round is
  offered; the GW ticks itself when it is certain. The client refuses
  nothing on its own, as for deck lines since Lot 4b.

The README of `frontend/src/offline/` receives a note: chaining references
of several kinds in the same batch, and what that requires of the adapter.

## Screens

Functional intention passed to Claude Design (P3), on mobile and on
desktop; the resulting handoff will set the form. Hash routes:
`#/parties`, `#/parties/<clé>`, `#/tournois`, `#/tournois/<clé>`, `#/carnet`
(opponents and venues), with the intent `#/parties?action=nouvelle` on the
model of `#/decks?action=nouveau`.

**Games (list).** Mobile: “Games | Tournaments” selector at the top, then
one line per game: date, venue, deck played, “2.5 VP · GW”,
tournament and round in the meta, “pending” badge for an unsynchronised
entry. Floating “New game” pill. Filters in a sheet:
tournament or casual, deck, venue. Desktop: sortable table, detail on the right as
for Decks.

**Entering a game.** This is the pilot's screen: everything must fit in one
minute, with the thumb, offline. In order: date and time (now by
default), venue (last used by default, creation as you type),
tournament and round (optional; from a tournament, pre-filled), 4 or 5
players (chips, 5 by default, “other” for the rest), my deck (live decks,
active first, the last played first; in a multi final, the admitted decks),
my seat, my VP (`Stepper` in steps of 0.5), GW (`Switch`, ticked by itself
when it is certain, A4). An “Opponents” block, optional and collapsed by default,
takes names (creation as you type), with for each a seat and,
if they play one of my decks, that deck (P4); no score. Notes last.
Validation: the game enters the queue and the list shows it at once.

**Game detail.** My results at the top (VP, GW), then the
table by seat, with the opponents' names and the lent decks, without
score; buttons “Edit”, “Edit the table”,
“Delete” (with confirmation), like the Lot 5 deck detail (no
overflow menu).

**Tournaments.** List: name, dates, venue, mono or multi, my standing
(“3rd / 27”), my record (“2 GW · 7.5 VP”). Creation in a
sheet: name, dates, venue, level (standard by default; national championship,
Grand Prix, continental championship), deck policy (multi disabled and
explained at a level that forbids it), final deck rule if multi
(“best deck”, “free choice”, “not yet announced”), format, planned
rounds, number of players (asked, optional, P6). Detail: the preliminary
GW · VP record and the final's VP and GW, the mono-deck deck at the
top or, in multi, the decks admitted in the final, my rounds in order, the
final apart, “Add round N” which opens the pre-filled entry,
“Enter the final”, and at the end of the tournament the final standing (with the number
of players if missing).

**Address book.** Opponents and venues: list, renaming, deletion (refused
with the reason if they are used). Reachable from the Games screen, not
from the tab bar.

**Workshop (P8).** A “New game” shortcut, on mobile as on
desktop, and a “Current tournament” card when a tournament started less
than two days ago with no final standing entered: its name, my last round,
an “Enter round N” button. No statistics.

The existing `data-testid` (193 distinct static identifiers at the close
of Lot 5c) must not disappear; the new ones follow the prefixes in
place (`game-*`, `tournament-*`, `nav-games`, `topnav-games`).

## Breakdown into ordered steps

| Step | Agent | Content | Depends on |
| --- | --- | --- | --- |
| A0 | architecte-contrat | P1 applied: § 5 of CLAUDE.md and `regles-vtes` skill corrected (GW, final, withdrawal, multi-deck; TP noted as not tracked), **done on 2026-10-29** | nothing |
| A1 | architecte-contrat | models, enums `EventTier` and `FinalDeckRule`, R10, round-trip trial on an empty database and on a copy of `vtes.db`: **done on 2026-10-29**; widening the `/sync` enums changes the contract, exported and TS client regenerated from this step | A0 |
| A2 | architecte-contrat | schemas, pure functions of `vtes_rules.py` and their tests, contract export, TS client: **done on 2026-10-29** (see “Delivered at step A2”) | A1 |
| B1 | backend-fastapi | services and routes `/joueurs`, `/lieux`; “Me” at registration: **done on 2026-10-29** (see “Delivered at step B1”) | A2 |
| B2 | backend-fastapi | services and routes `/tournois`, `/parties`, table replacement, records, mono-deck, multi-deck and standing checks: **done on 2026-10-29** (see “Delivered at step B2”) | B1 |
| B3 | backend-fastapi | twelve `/sync` types, resolution of the four kinds of reference: **done on 2026-10-29** (see “Delivered at step B3”); “Lot 7” section of `docs/lots/03-sync/brief.md` written by the architect the same day | B2 |
| C1a | pwa-offline | what does not depend on the contract types: Dexie v5 stores, kind in `RefBinding`, `toVerdict` by kind, positional `reissue`, reference walker, `certainGameWin` on the case table, provisional record, overlay keys, and the choice of the mirror for game tables: **done on 2026-10-29** (see “Delivered at step C1a”; table mirror validated the same day) | A2 |
| C1b | pwa-offline | what is coded against the generated types: operation builders, mirrors and refresh, projection, actions, labels and corrections, **done on 2026-10-29** (see “Delivered at step C1b”) | B3 |
| D0 | user, Claude Design | mobile and desktop handoff from `docs/lots/07-parties/handoff/brief-claude-design.md`, filed in `docs/design/`: **done on 2026-10-29** (`LOT7.md`; arbitrations in “Handoff received”, under P3) | nothing |
| D1 | frontend-react | navigation (P2), game list and entry, mobile then desktop: **done on 2026-11-02** (see “Delivered at step D1”) | C1b, D0 |
| D2 | frontend-react | tournaments, address book and Workshop (P8), mobile then desktop: **done on 2026-11-02** (see “Delivered at step D2”) | D1 |
| E | qa-tests | extended authorisation matrix, rules, sync, mobile and desktop e2e: **done on 2026-11-02** (see “Delivered at step E”) | B3, D2 |
| F | orchestrator | release of R10 and R11 on `vtes.db` (a single `upgrade head`), CLAUDE.md (§ 5, 6, 7, 11, 12, with P9), offline README: **done on 2026-11-02** (see “Delivered at step F”) | E |

The first draft had B and C start in parallel as soon as the contract of
A2 was exported. That is no longer possible: the game schemas only enter the contract
with the routes of B1 and B2, and the twelve `/sync` operations only at B3
(“Delivered at step A2”). Hence the split of C1, decided on 2026-10-29:
C1a, which does not depend on the generated types, moves in parallel with B1 to B3;
C1b waits for B3. D0 is delivered; its requests for read fields were taken
into account at A2 before the routes froze them (Address book counters).

### Expected tests (E)

Back end:

- a family of tests per pure function of `vtes_rules.py`, edge cases
  included: tables of 4 and 5, certain GW at 2.5 VP with four and at 2.5 VP with
  five (set if empty, `false` refused; 3 VP at five before the correction of
  2026-11-02), 2 VP at five left to the declaration, 2.5 VP at six not certain
  and 3.5 VP at six certain, thresholds checked against the enumeration of game endings,
  GW at 1.5 VP refused, GW without VP entered refused, VP beyond the table, VP
  not a multiple of 0.5; free choice or best deck final with a
  round without a deck or without VP, never wrongly refused;
  best deck separated by GW, by VP, and a tie on both which
  admits two decks; free choice; levels that forbid multi-deck;
  standing after a final won with a GW (1 imposed), won without a GW,
  lost, and without a final;
- the 21 new operations in `test_lot6_authorization_matrix.py` (401
  without a session, 404 for another account's resource, including through a
  nested reference: a game that targets B's deck or tournament);
- “Me”: created at registration, by `manage_accounts.py create`, by R10;
  neither deletable nor duplicated;
- replayed checks: editing a preliminary that makes the final illegal,
  going from `free_choice` to `best_performing` after the final, switching a
  multi tournament to national championship, switching a two-deck tournament
  to `mono`;
- opponents: a VP or GW on an opponent line refused
  (422); a lent deck accepted in casual play and in tournaments, with no effect on
  mono-deck or on the final; a deleted deck refused on loan too; a
  table reduced to my participation only;
- `/sync`: each type, replay, body collision, chaining of references over
  four kinds in one batch and across two batches, reference of a wrong
  kind, upsert by name (P5), final deck refusal;
- R10: upgrade and downgrade on an empty database, upgrade on a populated Lot 6 database
  (journal copied identically), downgrade refused as soon as a game exists,
  offline upgrade (`--sql`);
- R11: rows of the five play tables and journal identical across
  upgrade and downgrade, R10 DDL restored to the character, sequence
  above the identifiers the journal still cites, deleted identifier
  never reassigned on the four tables, offline upgrade and downgrade.

Front end:

- vitest: overlay of the four kinds, labels, pre-filling (next
  round, mono-deck deck, decks admitted in the final, certain GW ticked),
  `certainGameWin` on the case table shared with Python, provisional record
  of an offline tournament, Dexie 4 → 5 upgrade without loss of the queue;
- e2e against the real back end, at 390 × 844 then at 1440 × 900: **at the club without
  network**, create a multi tournament and a venue, enter two rounds with
  named opponents, one with a lent deck, see the GW and VP record before
  synchronisation,
  reload offline, find everything again, go back online, check the replay,
  the identifiers and the record; a final refused for its deck, corrected
  from the Sync screen; a casual game with a deck created offline
  in the same batch.

The count of Playwright tests is checked by `--list` and at run time,
for the OneDrive reason noted in `docs/lots/04-inventaire/decisions.md` (Lot 4).

## Risks and points of attention

- **The recreation of `sync_operation`** is the only operation of the lot that
  touches data in service. A badly copied journal would make already settled
  operations replayable, product additions included. Trial on a copy,
  backup, row-by-row comparison, as in Lot 6.
- Cascading references. A creation refused offline (venue, tournament)
  leads to the refusal of everything that designates it, as `unresolved_client_ref`.
  P5 defuses the most likely case; for the others, the
  Sync screen must show the cause first, not ten refusals that
  follow from it.
- The GW is declared. Without the opponents' VP, the server can
  only check a GW at the extremes (A4): a GW with 2 VP at a table of five,
  or its absence, is taken on trust. A mistake distorts the record and can
  distort the best deck in the final (A11), without anything flagging it:
  that is the accepted trade-off of P7.
- Incomplete tie-break for the best deck. Without TP, two rounds tied on
  GW and VP admit both their decks in the final, where the rulebook would
  perhaps have imposed one. The check is therefore more permissive than the
  rule, never stricter: it will not refuse a legal final.
- Checks that are replayed. With A11, correcting a VP of round 2 can
  be refused because it changes the best deck and makes the final illegal.
  It is exact under the rulebook, but surprising: the message must say
  what blocks (“the final was played with X, the best deck would become
  Y”) and the Sync screen offer to correct the rule or the final.
- Two writings of the same rule. The certain GW exists in Python and in
  TypeScript (A14). A few lines on each side and a common case table
  are enough, but any change to the threshold must touch both, on pain of
  a gap between the offline suggestion and the server's verdict.
- Mono-deck and offline entry. Two devices can enter two rounds
  with two different decks; the second batch is refused on replay. That is the
  intended behaviour (the queue is authoritative, the invariants are law), but it must
  be correctable in two gestures.
- Time zone of `played_at`. The form sends an instant with the phone's
  offset; a game entered at 23:30 in Paris is the 24th in local time
  and can be the 23rd in UTC. Display is always in local time, and
  the `from`/`to` filters of `GET /parties` bear on instants, not
  dates, so as not to depend on the server's time zone.
- The “Me” of accounts created between the migration and the deployment of the
  code. The migration and the code that creates “Me” at registration must
  go out together; a check at startup (or in `manage_accounts.py`)
  that flags an account without “Me” costs little.
- Global `/sync` lock. A club evening with several accounts will make
  short concurrent batches; the Lot 6 limit (waiting until the 503 after
  5 s) does not change, but it will be its first real test.
- Size of the tab bar. Five tabs at 390 px, labels included, to be checked
  on the real device, not only in Playwright.

## End-of-lot criterion

- § 5 of CLAUDE.md corrected (P1), order of the lots carried into `docs/roadmap.md` (P9).
- Claude Design handoff filed in `docs/design/` and screens compliant,
  on mobile and on desktop.
- R10 and R11 applied to `backend/vtes.db` after a trial on a copy, journal
  identical before and after, one “Me” per account, four tables with
  `AUTOINCREMENT`.
- 49 operations in the contract, TS client regenerated, `API_ROUTE_PREFIXES` up to date.
- `uv run pytest` green (apart from the two known `xfail`), `ruff check` clean;
  `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json` and `npm run test`
  clean; Playwright suite green, with the “at the club without network” scenario on
  mobile and desktop against the real back end.
- Manual check on a phone: a game entered in airplane mode, then
  synchronised when the network returns, VP and GW displayed before and after.
- CLAUDE.md updated (§ 5, 6, 7, 11, 12) and “Lot 7” section added to
  `docs/lots/03-sync/brief.md`.
