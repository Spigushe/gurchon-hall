# Lot 8, Analysis: implementation plan

> Status: closed on 2026-11-13
> Lot: 8, Analysis
> See also: [handoff/LOT8.md](handoff/LOT8.md)

Status: **A0 closed on 2026-11-08; A1 and A2 delivered on 2026-11-08, B1 and B2
on 2026-11-12** (models and R13, `ac6cda5ad252`, then schemas and contract, then
version freezing, opposing deck and versions route, then `/sync` tests, cf.
“Delivered at A1”, “Delivered at A2”, “Delivered at B1” and “Delivered at B2” under the
breakdown; A9 settled on 2026-11-08: dedicated table; front end failing
type checking until C1, by decision; F0, C1, D1, D2 and B3 done on 2026-11-12, E
on 2026-11-13, cf. their “Delivered at”). **Lot closed on 2026-11-13** (F: check
on phone, icon font fix, CLAUDE.md, cf. “Delivered at F”). Written on the
branch `lot-8-analyse`, started from `75367a7` (Deck display lot closed). P4 and P10
settled by the user on 2026-11-07, the others on 2026-11-08 (“Settled
at A0” under each proposal). Three deviations from the recommendations: one
version per deck and per tournament (P3, which makes P12 moot), a closed
list of six archetypes for the whole application (P5), never a percentage
and the study of the grand prey and grand predator (P8). Claude Design brief
written (`docs/lots/08-analyse/handoff/brief-claude-design.md`), handoff received and
added on 2026-11-08 (`docs/lots/08-analyse/handoff/LOT8.md`, D0); it adds a
model proposal, A9. Decisions A1 to A8 are design proposals for
the contract architect, who will take them up or amend them in this file. The
form follows `docs/lots/07-parties/plan.md`.

## Scope

The roadmap (`docs/roadmap.md`, point 11) gives Lot 8 three objects, one of
which is a prerequisite noted on 2026-11-03:

1. **freeze the played decklist** at each game, so that a deck changed after
   a tournament does not rewrite that tournament's history (prerequisite, first
   lead in the pool of ideas of `docs/roadmap.md`);
2. **the deck of each named opponent** (name and archetype), to read the
   results of one of my decks against my prey's deck and against my
   predator's (decision 3 of `docs/lots/08-analyse/decisions.md`, revised on 2026-11-02);
3. **the analysis itself**: performance per deck, history by venue and by
   date.

A fourth, optional object comes from the pool of ideas of `docs/roadmap.md`: the
legality of a deck on the date of a tournament (P11).

What the lot does not do: track opponents' results (decision 3
upheld), compute tournament points (P7 of Lot 7), import a tournament
from Archon (after v1 goes to production), suggest decks (Inventories lot), or produce
deck composition statistics (disciplines, costs), which remain a
lead.

### Starting state recorded on 2026-11-07

Development database `backend/vtes.db`, read-only:

- revision `8ab23342a26f` (R12), 25 tables, twelve revisions;
- one account, two players (the “Me” («Moi») and Mikael Lavallee), two venues, one
  tournament (Championnat de France, single-deck, 67 players, ranked 56,
  three rounds), two games, three participations, two decks of which one
  deleted, 20 deck lines, 29 stock entries, 71 journal operations;
- both games (round 1 of the championship on 2026-10-31, a five-player casual game
  on 2026-11-02) point to deck 1, “Banu Princes”, **last changed
  on 2026-11-07**, after both games. The risk that the
  prerequisite wants to close has therefore already happened: nothing today says
  which list was played at the championship (P4);
- seats: in the casual game, I am in seat 3 and Mikael Lavallee in seat 2, that is
  my predator by the convention proposed in P7; in round 1, I am in
  seat 1, with no opponent entered.

Code:

- `participation.deck_id` points to the live deck; `deck.archetype` is free
  text of 120 characters; `deleted_deck_card` already freezes a decklist at
  logical deletion (Lot 2), the closest pattern to what the
  prerequisite asks for;
- an opponent's row carries only their player, seat, a lent deck
  and notes; VP and GW are reserved for my row by the service (A13 of
  Lot 7);
- client side, Dexie version 6; a game's table is stored in its row
  of the `games` store and reread when `updated_at` changes; a tournament's summary
  is already recomputed offline (`playRules.tournamentSummary`);
- no charting library in `frontend/package.json` (Inter,
  Phosphor, Dexie, openapi-fetch, React);
- Games tab with the “Games | Tournaments” selector (`PlaySwitcher`),
  address book at `#/carnet`.

Starting figures: 2491 backend tests (2 `xfail`), 1030 vitest tests on 63
files, 78 Playwright e2e, 475 distinct `data-testid`, empty CRAP baselines
on both sides, 49 operations on 29 paths in the contract.

## Proposals for the user to settle

Each proposal gives a recommendation and what it rules out. P1 to P4
are about the prerequisite and change the model: they are the ones A1 is waiting for.

### P1. Freeze: a copy per game, or deck versions?

Three possible forms.

- **A copy per participation**, on the pattern of `deleted_deck_card`: at
  each game, the deck's list is copied under the participation. Simple,
  but three rounds of a single-deck tournament give three identical copies, and
  nothing lets you say “April's list and June's” without comparing
  the copies with one another.
- **A version at each deck change**: each `+` of the deckbuilder would
  create one. Unusable.
- **Versions cut at the moment the deck is played** (recommended). When
  a game designates a deck, the server compares the current list to the
  latest version of that deck: identical, it reuses it; different, it
  creates a new one, numbered (v1, v2…). The participation points to the version.

Recommendation: the third. A tournament's three rounds share one
version, the analysis can compare “Banu Princes v2” with “v3”, and the
“version history of a deck” lead finds its support with no extra work.
A deck never played has no version.

**Settled at A0 (2026-11-08)**: recommendation adopted, completed by the
tournament rule of P3.

### P2. What tells two versions apart?

Recommendation: **the list card × total quantity**, without language, set or
proxy. Converting a proxy into a real copy or replacing a French printing
with an English one does not change the deck played, and must not cut
a version. The version therefore stores only card × quantity, which is enough to
reconstitute a tournament list.

Ruled out: copying the full lines like `deleted_deck_card`. They
would say which physical copies I played with, which nobody
asked for, and each change of printing would create a version.

**Settled at A0 (2026-11-08)**: recommendation adopted.

### P3. At what moment is the list frozen?

Recommendation: **by the server, when it applies the write of the game**
(creation, replacement of the table, or a change that alters the deck of a
row), never on any other occasion. Through `/sync`, the order of the queue reproduces
the order of entry on a single device: a game entered offline at the club,
then the deck changed on the train, arrive in that order, and the game
takes the list from before the change.

On top of this comes an explicit action in a game's detail, **“Freeze on the
current list”** («Figer sur la liste actuelle»), for a game entered after the fact (the next day, once the
deck already changed) or for games from before the lot (P4). It goes through
`game.update`, with a flag, and offers only the current list: no
choice among past versions.

Ruled out: having the client send the list in the operation. More accurate
when two devices cross, but the contract becomes heavy, the server
must validate an entire decklist per game, and the client's mirror may be
behind. Accepted limit in exchange: a game entered offline on the
phone while the deck is changed online on the computer takes the
computer's list.

**Settled at A0 (2026-11-08)**: recommendation adopted, with one more rule
for tournaments, wanted by the user: **in a tournament, the list
frozen at the first game where a deck is played is that deck's version for
all the other games of the tournament**, final included. A deck does not change
during a tournament (VEKN), and the application does not let a change made
between two rounds produce two versions in the same tournament.

Consequences:

- when freezing a tournament game, the server first looks for a game of the
  same tournament already frozen for this deck; if it finds one, it reuses its
  version, whatever the current list. “First” means the
  first frozen, not the round with the lowest number: a round 2 entered before
  round 1 fixes the version, and round 1 reuses it;
- the rule applies per deck: in multi-deck, each deck has its version in the
  tournament, frozen at its first game;
- a game moved into a tournament (`game.update` changing its tournament)
  takes the tournament's version for its deck if there is one, and fixes it otherwise;
- “Freeze on the current list” on a tournament game refreezes **all**
  the games of the tournament played with this deck, and the confirmation says so. It is
  the only way to correct a tournament's version, and it keeps the rule
  of one version per deck and per tournament;
- a casual game remains frozen game by game.

### P4. What to do with games already entered?

Two games exist, and the deck they designate has changed since.

- **(a) Leave them without a version** (recommended): the migration converts
  nothing, the analysis counts them under the deck, in a “list not frozen” line.
  The user, who alone knows whether “Banu Princes” has changed since the
  championship, can freeze each game on the current list with the action of
  P3.
- **(b) Freeze the current list** for all, with a “reconstructed” mark.
  The migration would guess in the user's place, and the mark would have to
  live in the model for ever.

Direct question, to decide between (a) and (b): is the current list of “Banu
Princes” the one played at the Championnat de France?

**Settled at A0 (2026-11-07)**: neither (a) nor (b). The application is not yet
online, and what `backend/vtes.db` contains (games, decks, stock) is
test data: the database will be **wiped** and rebuilt from scratch at
roll-out (F0). There will therefore be no game predating freezing, and R13 has nothing
to convert. The “Freeze on the current list” action of P3 keeps its use
for a game entered after the fact.

### P5. How to describe an opponent's deck?

The roadmap proposes two free texts on the opponent's row, name
and archetype, with already entered values as suggestions.

Recommendation: **name and archetype as free text, plus an optional clan
chosen from the catalogue's list of clans.** Players and organisers
describe a deck first by its clan (“a Ministry”, “some Tremere”), and free
text fragments quickly: “Ministry”, “ministry bleed”, “Ministère”
make three groups. The clan, taken from a closed list that already exists, gives
a reliable axis of analysis; the archetype stays free, grouped on display by
`foldText`, and suggested from already entered archetypes, those of my own
decks included.

The three fields are refused on my row and on a row that plays one of my
lent decks (P4 of Lot 7): there, the deck is already known.

Ruled out: a closed list of archetypes. No reference is authoritative (the TWDA
publishes none in structured form), and maintaining one would be endless work.

**Settled at A0 (2026-11-08)**: **closed list of archetypes, for the whole
application**, against the recommendation: Bleed, Vote, Wall, Toolbox, Rush,
Combo. The main clan is adopted. What this gives:

- **a single choice** among the six, optional, on my decks as on opponents'.
  Codes `bleed`, `vote`, `wall`, `toolbox`, `rush`, `combo` in the
  database and contract (closed enum, named CHECK, convention of §6); labels
  shown as the user gave them, in English, since that is the players'
  vocabulary;
- `deck.archetype`, free text since Lot 1, **becomes this enum**:
  deck form with six chips instead of a text field, and a contract
  change on `DeckCreate`, `DeckUpdate`, `DeckRead` and the
  `deck.create` / `deck.update` operations of `/sync` (A4, A5, A8);
- an opponent's deck: **main clan** (list of the catalogue's clans, with
  its glyph), **archetype** (the six), and a deck **name** as free text,
  kept for the record but entering no axis of analysis;
- the main clan of **my** decks is not entered: it is deduced from the
  crypt of the played version (the clan with the most copies there), and
  is used for display in the statistics. The orchestrator's interpretation, to be corrected
  if the user also wanted a field on their own decks.

### P6. Can a nameless opponent have a deck?

Today, a table row requires a player from the address book. At the Championnat de
France, 67 players: you do not always remember your prey's name, but you know
they played Tremere. The analysis against prey and predator rests on
seats and decks, not names.

Recommendation: **yes, an opponent's row may designate no player**,
provided it carries a seat or a deck (otherwise it says nothing). The interface
shows it as “Unnamed player” («Joueur non nommé»). Without this, the user would create
players “Unknown 1”, “Unknown 2” that would pollute the address book.

Cost: `participation.player_id` becomes nullable, and the rule “exactly one
Me row” is read over the rows that have a player. To be ruled out if
the user prefers to keep the address book as the only source of rows.

**Settled at A0 (2026-11-08)**: recommendation adopted.

### P7. Seating convention

The seat is optional and the model only says “1 = first player”.

Recommendation: **play goes in seat order**; the prey of seat
*n* is seat *n* + 1, that of the last seat is seat 1, and the
predator of seat *n* is seat *n* − 1 (the last for seat 1). These
are the **starting** prey and predator: ousts during the game
are not entered.

Consequences, to be written as such in the screen's help:

- a game without my seat drops out of the prey / predator analysis, and the screen
  says how many (“3 games out of 12 without a seat”); it counts everywhere else;
- my seat and the number of players are enough to know **which** seat is my
  prey; if no row is entered for that seat, the prey is “unknown”,
  which remains a displayed group;
- with two players, prey and predator are the same opponent: the game counts
  on both sides, with no particular mark.

**Settled at A0 (2026-11-08)**: recommendation adopted. Reason given by
the user: at the start of a game, play is mostly against the two neighbouring
decks, left and right. Prey and predator therefore remain the main axis
of the analysis by position (P8).

### P8. What does the analysis show?

Recommendation, as indicators: games played, GW, total VP and average VP per
game; for tournaments, rounds played, finals reached and standing.
No percentage below five games: “2 GW out of 3” rather than “67%”.

As axes, each filterable by period (from, to), by game type (casual,
preliminary, final) and by deck:

- **by deck**, then by version of that deck;
- **by venue**;
- **by period**: one line per month, and the running total;
- **against prey and predator**: by clan, then by archetype;
- **by named opponent**: my results at the tables where they were, which remains
  tracking **my** results (decision 3).

Ruled out for this lot: curves over time. The volume (two games
today) does not yet justify them.

**Settled at A0 (2026-11-08)**: recommendation adopted, with two
changes.

- **Never a percentage**, whatever the number of games: “6 GW out of
  14 games”, never “43%”. Average VP per game stays, it is not a
  percentage.
- **Grand prey and grand predator**, to be studied “without creating overly
  literal data”. Answer: nothing to enter or store, everything is deduced from the seats
  already entered, like prey and predator. The grand prey of seat *n* is
  seat *n* + 2, the grand predator seat *n* − 2. What this means
  depending on table size:

  | Players | Grand prey | Grand predator | Treatment |
  | --- | --- | --- | --- |
  | 5 | *n* + 2 | *n* − 2 | the four opponents are exactly prey, grand prey, grand predator and predator |
  | 6 | *n* + 2 | *n* − 2 | the seat opposite (*n* + 3) falls into none of the four positions |
  | 4 | *n* + 2 | *n* + 2 | the seat opposite is both at once; it counts on both sides, like the two-player table of P7 |
  | 3 or fewer | — |, | *n* + 2 is my predator: no grand position, the game drops out of this axis |

  On screen, these two positions come **after** prey and predator,
  in a collapsed section (“Further round the table” («Plus loin à la table»)), so as not to give them
  the same weight (P7). They follow the same rules: a game without a seat is
  excluded and counted, a seat with no row entered is “unknown”.

With P5's closed archetype, the axis by position groups, as chosen, by
archetype or by clan, and no longer by clan then free archetype.

### P9. Where is the analysis computed?

Recommendation: **client side, as pure functions on the mirror**, offline
like the rest of the application, with no analysis route. The mirror already contains
the games and their tables; it only needs the versions (A6). The
target volume, a few hundred games, is traversed in a few
milliseconds.

Ruled out: a server-side `/analyse` route. It would be unavailable at the club,
would duplicate the calculation for games still queued, and would add nothing
to the port to Barrin.

**Settled at A0 (2026-11-08)**: recommendation adopted.

### P10. Navigation and design

Recommendation:

- a third **“Statistics”** («Bilan») segment in the Games tab selector
  (“Games | Tournaments | Statistics”, route `#/bilan`), without a sixth tab;
- a **“Results”** («Résultats») panel in the desktop preview of a deck and in the
  mobile detail, linking to the statistics filtered on that deck;
- in a game's detail, the version played (“Banu Princes#1234, v3”) and
  the action “Freeze on the current list”; in the form, the opposing
  deck fields under each opponent;
- **a Claude Design handoff** before the screens, as in Lot 7 and Search:
  the statistics are a new screen, made of figures, and its readability on a phone
  cannot be guessed. Brief to be written in
  `docs/lots/08-analyse/handoff/brief-claude-design.md` as of A0;
- **no charting dependency**: tables and bars in CSS or hand-written
  SVG.

**Settled at A0 (2026-11-07)**: recommendation adopted. The brief is written at
this step (`docs/lots/08-analyse/handoff/brief-claude-design.md`), then
the user sends it to Claude Design and adds the handoff received to
`docs/design/` (step D0). The brief follows the recommendations of P5 to
P8; a decision that departs from them is carried into the brief before sending.

#### Handoff received (2026-11-08)

Archive “Implémentation mobile et desktop.zip” added to
`docs/design/`: `LOT8.md` (authoritative for form and copy),
`LOT8-README.md` (the designer's summary, with the expected interface state),
`Gurchon Hall Bilan.dc.html`, `Gurchon Hall Bilan Bureau.dc.html`,
`lot8-data.js` (the prototype's reference data and calculations), screenshots
`1b-46` to `1b-58` (including `1b-46b`) and `d25`, `d27` to `d34`. There is neither `1b-45`
nor `d26`: the numbering skips the discarded variant. `TabBar`, `TopBar`,
`DeckTables`, `support.js` and `nocturne/styles.css` of the archive are those of the
repository, apart from line endings: not copied again.

Variants chosen by the designer: on mobile, one axis at a time under
underlined tabs (Deck, Venue, Month, Position, Opponents); on desktop, an
inline filter bar and the axes in a grid, a row opening on the right the
panel of the group's games (pattern d10). The A0 rules are upheld:
no percentage written, distant positions collapsed and dimmed, version per
tournament, six archetype chips, main clan in two gestures.

Points noted, to be settled or applied:

1. **“Frozen at round 2”** (1b-50, 1b-54, d32). The screen names the game that
   froze a deck's list in a tournament. This cannot be deduced: the
   first frozen is not necessarily the round with the lowest number (P3), and
   after a refreeze, it is the game it started from. **The only point of the handoff
   that touches the model**; proposal A9 below.
2. **“It will become v3”** (1b-51, d29). The confirmation announces whether the
   current list differs from the version. Computable on the device, by
   comparing the deck's lines in the mirror and the version, by the rule of P2
   (card × total quantity). The server remains the judge; the sentence is an
   announcement, and a table of cases common to both comparisons stops them
   diverging.
3. **“First game on 15 October · 5 games”** (1b-52), “Since”
   column (d31): deduced from the games of the mirror, with no contract field.
4. **“Open these games in the list”** (panel of d25): the games
   list only filters by type, deck and venue (Lot 7). Proposal for D2:
   the link only appears for the Deck and Venue axes; elsewhere, each game
   of the panel opens its detail, which is enough.
5. **Bars**: the GW bar shows the share of games won, with no figure
   written; the brief allowed it. **Confirmed by the user on
   2026-11-12**: the bars stay, since no percentage is written.
6. **Glyphs**: the designer reported Banu Haqim (`n`) and an `o` as an empty square
   in their prototypes. The codes are those of
   `frontend/src/components/glyphs/glyphs.ts` (`"banu haqim": "n"`,
   `brujah: "o"`, `obf` in Ankha): the defect comes from the font loaded by the
   prototype, nothing to fix in the application.
7. **Files proposed** by the designer (`StatsPage.tsx`,
   `DeckVersionPage.tsx`): indicative. The analysis model stays in
   `features/analysis/` (A7); page names are fixed at D2.

### P11. The legality of a deck on the date of a tournament

Lead from `docs/lots/00-02-socle/decisions.md` (limit no. 6 of Lot 2), filed under Lot 8 by the pool of ideas of `docs/roadmap.md`.
With versions, the question becomes precise: was the list played
legal on the day of the tournament?

Recommendation: **include it, as the last back-end step, detachable**: a route
`GET /decks/{id}/versions/{numero}/legalite?on=AAAA-MM-JJ`, which reuses the
existing pure functions, and a pill in the tournament detail, online
only like all legality. If the lot drags on, it is cut without undoing
anything.

**Settled at A0 (2026-11-08)**: recommendation adopted. With the rule of P3,
the version assessed is that of the tournament, the same for all its games.

### P12. A list that changes during a single-deck tournament

The rules forbid changing one's deck between two rounds. With
versions, two rounds of a single-deck tournament can show two versions of the
same deck.

Recommendation: **flag it in the tournament detail, without refusing.** A
correction after the fact (P3) can legitimately produce this state, and Lot 7's
single-deck check only looks at the deck, not its version.

**Settled at A0 (2026-11-08)**: moot. With the rule of P3 (one version
per deck and per tournament, frozen at its first game), two versions of a same
deck can no longer coexist in a tournament. Nothing to flag, nothing to
check; the tournament detail only says at which game the list was
frozen.

## Design decisions proposed to the architect

Written from the decisions of A0 (2026-11-08).

### A1. Two tables: `deck_version` and `deck_version_card`

`deck_version`: `id` (in `AUTOINCREMENT`, like the Lot 7 tables since
R11), `user_id`, `deck_id`, `number` (≥ 1), `created_at`. Unique constraints
(`deck_id`, `number`) and (`id`, `deck_id`, `user_id`), the second serving as
the target of the composite key of `participation`. Composite key (`deck_id`,
`user_id`) to `deck`.

`deck_version_card`: `deck_version_id`, `card_id`, `quantity` (≥ 1), primary
key on the first two, foreign key to `card` only, like
`deleted_deck_card` to `card_set`: a frozen list reserves nothing.

No fingerprint column: comparing the current list with the latest
version is done on at most a hundred or so lines, in memory.

### A2. `participation` gains four columns, `deck.archetype` becomes an enum

- `deck_version_id`, nullable, with a composite key (`deck_version_id`,
  `deck_id`, `user_id`) to `deck_version`: the database guarantees that the version
  belongs to the row's deck and to the account. A CHECK
  `deck_version_id IS NULL OR deck_id IS NOT NULL` completes the key, which
  `MATCH SIMPLE` disables as soon as `deck_id` is null;
- `opponent_deck_name`, text of 120 characters;
- `opponent_deck_archetype`, enum `DeckArchetype` (P5);
- `opponent_clan_id`, foreign key to `clan`.

An enum `DeckArchetype` (`bleed`, `vote`, `wall`, `toolbox`, `rush`, `combo`)
in `app/models/enums.py`, carried by a named CHECK on `participation` and on
`deck.archetype`, which goes from `String(120)` to this enum, nullable.

With P6, `player_id` becomes nullable; the uniqueness (`game_id`, `player_id`)
holds, since SQLite does not compare NULLs with one another. The rules “opposing
fields only on an opponent's row without a lent deck” and “a row without a
player carries a seat or a deck” are service rules, like A13.

### A3. Freeze service

A function `freeze_decklist(db, deck, user_id) -> DeckVersion` aggregates the
live lines by card, compares with the deck's latest version, reuses it
or creates the next one. A deleted deck is frozen from `deleted_deck_card`.
Called by the creation of a game, the replacement of its table and a
change that alters the deck of a row, for every row that designates a
deck (loans included: the rule stays uniform), and by the flag
`refreeze_decklists` of P3. A write that does not touch a row's deck
keeps its version.

Tournament rule (P3): for a tournament game, the function first looks
for a participation of another game of the same tournament, with the same
deck, already frozen; it then reuses its version without looking at the current
list. The `refreeze_decklists` flag on a tournament game freezes the
current list then applies it to all the participations of the tournament that
play this deck, in the same transaction. An opponent's row that plays a
lent deck follows the same rule: the version is that of the deck in the tournament,
whoever the player.

Freezing by flag must touch `updated_at` of each changed game, without
which the mirror would not reread their tables (A6).

### A4. Contract

- `ParticipationRead`: `deck_version_id`, `deck_version_number`, and the
  opposing fields; `ParticipationSummary` (my row in summary): `deck_version_id` and
  `deck_version_number`.
- `ParticipationCreate`: the opposing fields, checked for form only;
  the refusal on my row is a verdict of the service, so that a refusal through `/sync`
  stays that of a single operation (Lot 7 convention).
- `GameUpdate`: `refreeze_decklists: bool = false`.
- `DeckCreate`, `DeckUpdate`, `DeckRead`: `archetype` becomes `DeckArchetype`
  (P5); a value outside the six returns 422.
- A new route, `GET /decks/{id}/versions`: each version with its
  number, date, cards (card × quantity) and crypt and
  library counts; readable for a deleted deck, like `GET /decks/{id}`.
- With P11, `GET /decks/{id}/versions/{numero}/legalite` with `on`.

That makes 50 operations on 30 paths (51 on 31 with P11). `API_ROUTE_PREFIXES`
does not move, everything staying under `/decks`.

### A5. `/sync`

No new operation type. `game.create`, `game.update` and the table
replacement gain **optional** fields: a game operation
already queued, written before the lot, remains valid and replays as
is. A replay returns the memorised verdict and refreezes nothing.

One exception, wanted by P5: `deck.create` and `deck.update` now only accept
one of the six archetypes. A queued operation with a free-text
archetype would get the batch refused with 422, and bisection would isolate it. No queue
exists outside test machines (database wiped, application running locally), so
the break is accepted without a transition period; for Barrin, the
procedure for a database in service remains that of the offline README (field
first tolerated, long enough to empty the queues).
“Lot 8” section to be added to `docs/lots/03-sync/brief.md`.

### A6. Offline layer: Dexie version 7

A `deckVersions` store (`id, deckId`), added without a key change or
`upgrade`. `GameMeRow` and `GameTableLineRow` gain the fields of A4. A
game already in the mirror without these fields reads them as null; with the database wiped
(P4), this case only arises in version upgrade tests.

Versions are reread with decks, at each refresh, through
`GET /decks/{id}/versions` for the decks that have games. A game
entered offline shows “list frozen at synchronisation” until replay.
The generic core (`core/`) does not change.

### A7. Client-side analysis model

`frontend/src/features/analysis/analysisModel.ts`, as pure functions and as
tables of small functions per axis, without `switch`, to keep the CRAP
baselines empty: `seatPositions(seat, playerCount)` (P7, P8: prey, predator,
grand prey, grand predator, each a seat or absent according to P8's
table), `gameFacts(game)` (my row, opponent at each position, type),
`aggregate(games, axis, filters)`, `mainClan(versionCards)` (P5, the most
represented clan of the crypt). No more grouping of free text:
archetypes are closed. No percentage produced, even internally, so that the
screen cannot show one by mistake. A table of cases for the
seats (tables of 2 to 6, missing seat, position not entered), in the manner of
`certain_game_win_cases.json`, but client side only since the server
computes nothing (P9).

### A8. Migration R13

A thirteenth revision: creation of the two tables, then `participation`
renamed and recreated by hand, outside batch mode, like R9 and R10 (a composite
foreign key cannot be added by `ALTER TABLE` under SQLite). `deck`
is recreated the same way for the CHECK on its archetype, as R9 did;
it is the table targeted by the most foreign keys (`deck_card`,
`deleted_deck_card`, `participation`, and now `deck_version`), hence the
switching off of foreign keys during the migration and the final
`foreign_key_check`, already ensured by `migrations/env.py`.

A single conversion: `deck.archetype`. A value equal to one of the six
codes once folded (`fold_text`, “Toolbox” → `toolbox`) is converted;
any other value makes the **upgrade refuse** (`RuntimeError`, before any
change, with the list of offending values in the message), on the pattern
of the Lot 4 guards: the migration does not guess that a “stealth bleed” is
a Bleed. The downgrade refuses to run if there is a version or a row
with an opposing field, on the pattern of R10; it returns archetypes to
text, without loss. Upgrade and downgrade rendered offline (`--sql`).

Since the development database is wiped (P4), R13 will not be applied to
data in place there. It must nevertheless be able to: the production
database, in Lot 11, may start from an earlier revision. The
round-trip tests therefore run it on a database populated by the fixtures (games,
tables, lent decks, convertible and non-convertible archetypes), and
check that participations come out identical, with the new columns
null.

The model goes to 27 tables and thirteen revisions (28 with A9).

### A9. Version of a deck in a tournament (added after the handoff)

The handoff shows the game where a tournament's list was frozen (“Handoff
received”, point 1). Two routes:

- **a `tournament_deck_version` table** (recommended): `user_id`,
  `tournament_id`, `deck_id`, `deck_version_id`, `frozen_by_game_id`, unique
  on (`tournament_id`, `deck_id`), composite keys to `tournament`,
  `deck_version` and `game`. It says which game froze the list, and the
  rule “one version per deck and per tournament” of P3 is held in the database instead of
  resting on a search by the service. Freezing a tournament game first reads
  this row; refreezing rewrites it, then realigns the participations.
  `frozen_by_game_id` must be revised when the game that froze is
  deleted: the row passes to the next game of the tournament with this deck, or
  disappears if there is none;
- **change the copy** to “tournament list”, without naming a round, and
  keep the search of A3. Less model, but a piece of information that
  the user approved in the handoff disappears.

Exposed in the contract in `TournamentDetailRead`: one row per deck played, with
version, number and the game that froze it. The mirror stores it in the
tournament's row, like `admissibleFinalDecks`.

**Settled on 2026-11-08** (opening of A1): dedicated table, the recommendation.
Primary key (`tournament_id`, `deck_id`) rather than a unique constraint next to an
identifier: nothing designates a row other than by this pair.
`frozen_by_game_id` is not null and its foreign key does not cascade: the database
refuses to delete the game that froze while the row designates it, and
it is the service (B1) that passes it to the next game or removes it,
in the same transaction.

#### Clarifications for B1 (2026-11-12)

Rules that A3 and A9 left open, settled by the architect before B1.
None reverses a decision of A0. Two invariants sum them up:

- in a game, a deck has only one version, whatever the row that plays
  it (mine or a loan);
- in a tournament, a `tournament_deck_version` row exists for a deck if
  and only if a game of the tournament plays it, and all these games carry
  its version.

1. Table replacement. Rows are recreated and may have
   no player: the version is kept per deck, within the game. If
   the old table already played this deck with a version, the new row
   reuses it; otherwise the deck is frozen. In a tournament, the tournament's version
   prevails. A row without a version (a game from before freezing, which only exists in
   migration tests) has nothing to keep: its deck is frozen. Correcting a VP
   the next day therefore does not change the list played.
2. Row without a player. “A seat or a deck” (P6) means: a seat, a
   lent deck, or one of the three opposing fields; “they played Tremere”
   is enough. Notes alone are not enough, the row is refused (`invalid`).
   Such a row is not the “Me”: neither VP nor GW, and no opposing field
   if it plays one of my decks, like a named row. The “same
   player twice” check ignores rows without a player; seats and number of
   rows count them.
3. Deleted deck. Accepted on a row if the old table already played
   it, on any row: same matching by deck as in point 1,
   in place of `kept_decks` by player. It keeps its version; if it has to be
   frozen (row without a version, or refreeze), it is from `deleted_deck_card` (A3).
4. Next game. When the game designated by `frozen_by_game_id` no longer
   plays this deck in this tournament, the row passes to the remaining game of the
   tournament that plays it (loan included) with the lowest identifier, without changing
   version, and disappears if none remains. Since identifiers are
   never reassigned (R11), this is creation order, the closest to “the
   first frozen”. Four cases: game deleted, game leaving the
   tournament, row whose deck changes or is erased, table replaced without this
   deck. With the second invariant, deleting an empty tournament has nothing to
   clean up.
5. Game changing tournament. To a casual game, it keeps the version
   of each row, without refreezing: its deck has not changed, and a casual game is
   frozen game by game. To a tournament (from another one or from a
   casual game), each deck takes that tournament's version if it has one; otherwise
   its current version becomes the tournament's, this game freezing it.
   “Fixes it otherwise” (P3) means “fixes the tournament's version”, not “freezes
   the current list”: the version kept is the best estimate of the
   list played that day, the current list may be later. A row
   without a version is frozen.
6. Refreeze (`refreeze_decklists`). It applies to each deck of the table,
   loans included, and applies after the other changes of the same
   write, on the final state. In a casual game, on the rows of this game
   only. In a tournament, for each deck: freeze of the current list (the
   latest version is reused if it is identical), rewrite of the
   `tournament_deck_version` row (version, and this game as
   `frozen_by_game_id`), realignment of all the participations of the tournament
   that play this deck, `updated_at` touched on each game where a row has
   changed version. `tournament.updated_at` does not move: `deck_versions`
   is a derived read, like `admissible_final_decks`, which already changes
   without it, and the mirror rereads the detail of each tournament at each
   refresh; a future optimisation on this timestamp will have to handle
   both together. A refreeze on a game without a deck is accepted without
   effect. The client-side confirmation names each deck whose version
   will change.
7. **Empty deck.** A deck without lines, when played, gives a version without cards,
   reused as long as it stays empty. Accepted: a game requires neither an active deck
   nor a legal deck (A8 of Lot 7).
8. `GET /decks/{id}/versions`. Versions by increasing number, cards of
   each version by increasing card identifier; 404 for an unknown
   deck or one of another account, readable for a deleted deck, empty list for
   a deck never played. `DeckVersionRead` and `DeckVersionCardRead` are enough for
   A4; only the description of `cards` was clarified (order, empty version),
   with no effect on the contract while the route does not exist. The rows of
   `TournamentDetailRead.deck_versions` are returned by increasing `deck_id`.

## Screens (frontend-react)

On D0's handoff, mobile then desktop:

1. **Game form**: under each opponent, main clan,
   archetype (six chips) and deck name, collapsed by default; help “Your
   prey: seat 4 · Your predator: seat 2”. “Add an unnamed seat”
   (P6).
2. **Game detail**: version played, link to its list, action “Freeze on
   the current list” (on the whole tournament for a tournament game, P3),
   each opponent's deck, positions marked.
3. **List of a version**: `DeckTables` read-only.
4. **Statistics** (`#/bilan`): common filters, then the axes of P8 as tables, the
   number of games always visible, games excluded from an axis counted,
   no percentage; grand prey and grand predator in a
   collapsed section.
5. **Results of a deck**: panel in the desktop preview of `#/decks` and in the
   mobile detail, per version.
6. **Tournament detail**: tournament version and game where it was frozen,
   legality on the tournament date (P11).
7. **Deck form** (creation and editing, mobile and desktop):
   the archetype goes from a text field to six chips (P5).

## Breakdown into ordered steps

| Step | Agent | Content | Depends on |
| --- | --- | --- | --- |
| A0 | user, orchestrator | P1 to P12 settled in this file; Claude Design brief written (**done on 2026-11-08** | nothing |
| A1 | architecte-contrat | models, R13, round trip on an empty database and on a database populated by the fixtures) **done on 2026-11-08** (cf. “Delivered at A1”) | A0 |
| A2 | architecte-contrat | schemas, contract export, TS client, “Lot 8” section of the sync contract: **done on 2026-11-08** (cf. “Delivered at A2”) | A1 |
| B1 | backend-fastapi | version freezing and tournament rule (A3), opposing fields and their rules, closed deck archetype, `GET /decks/{id}/versions`: **done on 2026-11-12** (cf. “Delivered at B1”) | A2 |
| B2 | backend-fastapi | `/sync`: optional fields, `refreeze_decklists` flag, closed archetype in `deck.*`, **done on 2026-11-12** (cf. “Delivered at B2”) | B1 |
| F0 | orchestrator | `vtes.db` **wiped** and rebuilt from scratch at head (P4): **done on 2026-11-12** by the user (cf. “Delivered at F0”) | B2 |
| C1 | pwa-offline | Dexie 7, mirror of versions, row fields, operation builders, overlay: **done on 2026-11-12** (cf. “Delivered at C1”) | B2 |
| D0 | user, Claude Design | mobile and desktop handoff, added to `docs/design/`: **done on 2026-11-08** (cf. “Handoff received”, under P10) | A0 |
| D1 | frontend-react | game form and detail (screens 1 and 2): **done on 2026-11-12** (cf. “Delivered at D1”) | C1, D0 |
| D2 | frontend-react | analysis model (A7), list of a version, statistics, results of a deck, tournament detail, deck form (screens 3 to 7): **done on 2026-11-12** (cf. “Delivered at D2”) | D1 |
| B3 | backend-fastapi | P11: legality of a version on a date, detachable if the lot drags on, **done on 2026-11-12**, with its pill (cf. “Delivered at B3”) | B1 |
| E | qa-tests | tests, authorisation matrix, e2e at both widths: **done on 2026-11-13** (cf. “Delivered at E”) | D2 (and B3) |
| F | orchestrator | final roll-out, CLAUDE.md, phone check: **done on 2026-11-13** (cf. “Delivered at F”) | E |

**F0: the database is wiped, not migrated** (decision of 2026-11-07, P4).
The application is not online and the current data is test data.
Placed after B2, the rebuild gives a database where every game entered
during the rest of the lot has its list frozen. Since the contract changes for
games are additive, today's front end works against B2's back end
while waiting for the screens, with one exception: a deck's archetype (P5).
Until D2, create a deck leaving the archetype empty, or type exactly one
of the six codes in lower case; any other input is refused.

The application only runs locally: no device to disconnect (stated
by the user on 2026-11-08). Procedure:

1. copy of `vtes.db` to `.bak` out of habit, without comparison;
2. deletion of `vtes.db`, `uv run alembic upgrade head` (checking
   `DATABASE_URL`), `uv run python scripts/import_catalog.py`;
3. claim of the historical account recreated by R8 (`manage_accounts.py
   claim-legacy`) or creation of an account (`create`), at the user's
   choice;
4. if the machine's browser then shows decks or games from the
   old database, clear the site data: the claimed account takes back
   identifier `1`, hence the same IndexedDB database name
   (`gurchon-hall-offline-u1`);
5. CLAUDE.md header corrected: the database no longer holds “the real
   collection”, the `.bak` backups of previous roll-outs
   become moot.

D0 proceeds in parallel with A1 to C1. C1 can start what does not depend on the
generated types as of A2, like C1a in Lot 7.

### Delivered at A1 (2026-11-08)

- `DeckArchetype` (`app/models/enums.py`); `deck.archetype` moves to this enum,
  CHECK `ck_deck_deck_archetype`.
- `DeckVersion` and `DeckVersionCard` in `app/models/collection.py`, with the
  `Deck.versions` relationship (without cascade); `deck_version` in `AUTOINCREMENT`,
  `created_at` only (a version is not modified).
- `Participation`: nullable `player_id`, `deck_version_id` and its composite
  key, CHECK `ck_participation_version_requires_deck`, the three opposing
  fields (CHECK `ck_participation_deck_archetype`, key to `clan`);
  `is_me` returns false for a row without a player, and `Game.me` goes through it.
- `TournamentDeckVersion` in `app/models/play.py` (A9, settled above),
  index on `frozen_by_game_id`.
- R13, `ac6cda5ad252`: 28 tables, thirteen revisions. Three deviations from A8, to
  know about:
  - **the downgrade cannot be rendered offline**, like R10's: its guard
    reads the database, and a downgrade rendered without a guard would lose versions without
    warning;
  - an archetype value that is **empty or made of spaces becomes NULL** instead of
    blocking the upgrade: it said nothing, the conversion does not guess;
  - the offline script of the upgrade calls `fold_text`: it runs on a
    connection opened by the application, not in the bare `sqlite3` client.
- Tests: “Lot 8” section of `backend/tests/test_migrations.py` (27 tests:
  conversion and preservation of rows on a database populated by the fixtures,
  upgrade refused on a non-convertible archetype, thirteen constraint refusals
  at head, rows without a player, cascade of a version's cards, downgrade identical to
  the character and its four refusals, round trip, offline rendering);
  table counts raised to 28.
- **Left to A2**: the schemas `DeckCreate`, `DeckUpdate` and `DeckRead`
  still accept a free archetype, which the database now refuses, and
  `ParticipationRead` does not expose the new columns. Five tests
  fail until A2, and only those (2511 green and 2 `xfail` otherwise):
  `test_api_decks::test_create_deck_defaults_to_draft` and two tests of
  `test_sync_service` (“Bleed”, “Vote” sent as they are),
  `test_schemas_write::test_string_limits_do_not_exceed_the_database_column_lengths`
  (`max_length=120` against an enum column) and
  `test_schemas_read::test_read_schema_exposes_every_column_of_its_model[Participation]`.
  All green since A2.

### Delivered at A2 (2026-11-08)

- **Schemas** (`app/schemas/collection.py`, `app/schemas/play.py`):
  `archetype` moves to `DeckArchetype` in `DeckCreate`, `DeckUpdate` and
  `DeckRead`, without case folding or trimming (the client sends the code);
  `ParticipationCreate.player` becomes optional and the row gains the three
  opposing fields (name of 120 characters, not trimmed, like `notes`);
  `ParticipationRead` and `ParticipationSummary` return `deck_version_id` and
  `deck_version_number`, `ParticipationRead` also the opposing fields and a
  nullable `player_id`; `GameUpdate.refreeze_decklists`;
  `TournamentDeckVersionRead` and `TournamentDetailRead.deck_versions` (A9);
  `DeckVersionRead` and `DeckVersionCardRead`, written but outside the contract
  until their route, like the game schemas in Lot 7.
- **Models**: `deck_version_number` properties on `Participation` and
  `TournamentDeckVersion`, version loaded by join (a list of games
  does not make one query per row).
- **Contract**: still 49 operations on 29 paths; two new schemas
  (`DeckArchetype`, `TournamentDeckVersionRead`); TS client regenerated.
  No new `/sync` type; the fingerprint of an operation written before the lot
  does not change (`exclude_unset`). “Lot 8” section written in
  `docs/lots/03-sync/brief.md`.
- **Temporary guard** in `app/services/games.py`
  (`_refuse_what_b1_brings`, and the flag in `update_game`): a row
  without a player, an opposing field or `refreeze_decklists: true` are refused with
  422 (verdict `invalid` through `/sync`) until B1 knows how to
  record them. **To be removed at B1** (done, cf. “Delivered at B1”).
- **Front end red until C1**, the user's decision of 2026-11-08: A2
  touches no front-end file other than `src/api-client/schema.d.ts`.
  `npx tsc --noEmit -p tsconfig.app.json` reports 10 errors, so the build and
  `preview` fail; `vite` in development runs. The errors, all
  for C1 (and D1/D2 for the screens): the free-text archetype of
  `offline/vtes/operations.ts` (two, which surface in `DecksPage.tsx` and
  `DeckDetailPage.tsx`), the optional player of a row in
  `features/sync/playCorrection.ts` (five) and `offline/vtes/overlayPlay.ts`
  (two), and the nullable `player_id` in `offline/vtes/refresh.ts` (one), which
  goes up to `LocalTableLine.playerKey` and the game screens.
- **Tests**: `backend/tests/test_lot8_contract.py` (46: closed archetype online
  and through `/sync`, batch refused with 422 for a queued free archetype,
  bounds of the opposing fields, no version written by the client, fingerprint
  unchanged, reads of the version and opposing deck, temporary guards,
  refusal of a single operation through `/sync`); expectations aligned in
  `test_api_decks`, `test_deck_state_matrix`, `test_sync_service`,
  `test_schemas_write`, `test_schemas_read` and `test_play_routes`.

### Delivered at B1 (2026-11-12)

The rules followed are those of A3 and A9, completed before the code by
the contract architect in “Clarifications for B1 (2026-11-12)”, under A9:
one version per deck in a game, matching by deck when replacing
a table, passing the tournament row to the next game.

- **Freeze** (`app/services/deck_versions.py`, new): `freeze_decklist`
  aggregates the list by card, without language, set or proxy (P2), then
  reuses the latest version if the list has not changed, or creates the
  next one. A deleted deck is frozen from `deleted_deck_card`; an empty deck
  gives a version without cards.
- **Tournament rule** (A9), in the same module:
  - `assign_versions` decides the version of each deck of a game being
    written. The tournament's version comes first, then the one the game
    already had, and otherwise the deck is frozen. The `tournament_deck_version` row
    is created if missing.
  - The refreeze comes last, on the final state. In a tournament, it rewrites the
    row, realigns all the participations of the deck and touches `updated_at`
    of the changed games. `tournament.updated_at` does not move.
  - `hand_over` passes the row to the remaining game with the lowest
    identifier, or removes it. It is called after each write that may
    change a tournament's decks, and before the deletion of a game,
    since the foreign key does not cascade.
- **`app/services/games.py`**:
  - creation freezes;
  - modification only decides versions if the table is replaced,
    if the tournament changes or if `refreeze_decklists` is set; any other
    write keeps the versions;
  - `update_game` is split into `_resolve_targets`, `_apply_fields` and
    `_write_table`.
- **Row without a player and opposing deck** (P5, P6):
  - `Line` accepts a null player and carries the three opposing fields.
  - Refusals return 422 (`invalid` through `/sync`): an opposing field on my
    row or on a row that plays one of my decks, a row without a player that
    carries neither seat, nor lent deck, nor opposing field (notes alone are not
    enough), and VP on a row without a player.
  - An unknown clan returns 404.
  - A deleted deck stays accepted if the old table already played it, on
    any row (`kept_decks` becomes a set of decks).
  - `vtes_rules.table_issues` ignores null players in the duplicate
    check.
- **A2's temporary guard removed**: `_refuse_what_b1_brings`, `_NOT_YET` and
  the refusal of the flag are gone. The tests that expected these refusals
  now observe the recording.
- **Closed archetype**: no free-text remnant in services or
  routers, nothing to change after A2.
- **Contract**: `GET /decks/{id}/versions` (`listDeckVersions`) returns the
  versions by increasing number, cards by increasing identifier, with the
  crypt and library counts. A deck never played gives an empty
  list, a deleted deck stays readable, and another account gets 404.
  `TournamentDetailRead.deck_versions` is filled, sorted by deck. The
  description of `frozen_by_game_id` no longer says “the first frozen”. The
  contract goes to **50 operations on 30 paths**, TS client regenerated.
- **Tests**: `backend/tests/test_lot8_freeze.py` (57, including 5 added by
  qa-tests: moving from one tournament to another, refreeze in a tournament with a lent
  deck, refreeze in the same write as a move into a tournament, refreeze
  of a deleted deck, refreeze with no change of list). The route is added to
  the authorisation matrix (401 without a session, 404 for another account). The
  operation counts are aligned in `test_contract_card_search` and
  `test_openapi_contract`.
- **Checks** (CI's Argon2 costs):
  - full run under coverage: 2612 green and 2 `xfail`, no failure;
  - the 5 QA tests, which came after this run, are green on their own (57 green
    in `test_lot8_freeze.py`), so 2617 green expected at the next
    full run;
  - `ruff check` clean, contract up to date (`--check`);
  - back-end CRAP: 363 functions, none above 30, worst 21
    (`admissible_final_decks`, unchanged), no regression. Among the
    functions touched, `table_issues` is at 14, `update_game` at 13;
  - front end: still 10 `tsc` errors, same files and same nature as at A2.
- **`/sync`, ahead of B2**: `game.create`, `game.update` and
  `game.delete` go through the modified services, so freezing, the
  opposing deck and the flag already apply through the queue. Only the `/sync`
  test of the row without a player has changed: it sends notes alone and
  expects `invalid`. B2 keeps the dedicated `/sync` tests (flag, opposing deck,
  replay without refreeze, pre-lot operation) and the combination of a
  table replacement and the flag in a single `game.update`, which only
  the queue allows writing (`PUT /parties/{id}/participations` has no
  flag).
- **Deviations from the plan**: none on the rules. Two points to know:
  - a version number collision between two concurrent writes returns
    the games' generic 409 (“The game contradicts existing
    data.” («La partie contredit des données existantes.»));
  - the case “row without a version, which gets frozen” (point 1 of the clarifications) only
    occurs after R13 on a populated database. It has no service
    test, since the development database will be wiped (P4).

### Delivered at B2 (2026-11-12)

- **No service or schema code**: B1 had already routed
  `game.create`, `game.update` and `game.delete` through the modified services,
  and A2 had closed the archetype of `deck.create` and `deck.update`. B2 comes
  down to the `/sync` tests B1 left it.
- **Tests**: `backend/tests/test_sync_lot8.py` (29), all through the queue:
  - the order of the queue makes the order of freezing, in a single batch (game, then
    deck changed) and from one batch to the next;
  - a replay of `game.create` or of a refreeze refreezes nothing, even if the deck
    has changed since, and creates no version;
  - a game operation written before the lot (without any new field)
    applies, freezes on creation, keeps its version on a change of
    notes, and replays as `replayed`;
  - flag omitted, `false` or `data` absent: no refreeze;
  - flag through `game.update`: current list frozen, `updated_at` touched;
    in a tournament, all rounds realigned and the tournament row attached
    to the refreezing game;
  - **table replacement and flag in the same operation**: the kept
    deck is refrozen, the new deck is frozen on its current list; without the
    flag, the replacement keeps the version;
  - a refused refreeze (faulty table) writes no version;
  - opposing deck and row without a player recorded through the queue, and rewritten
    by a table replacement;
  - five refusals returned as the verdict of a single operation, the batch continuing:
    opposing field on my row or on a lent deck, notes alone and VP on
    a row without a player (`invalid`), unknown clan (`not_found`);
  - a row carrying `deck_version_id` gets the whole batch refused with 422;
  - the six archetypes and `null` through `deck.create` and `deck.update`; a
    free archetype in `deck.update` (case, spaces, empty string) gets
    the batch refused with 422 without journalling anything.
- **Check**: removing the flag from `update_game`, tried
  for one run, brings down the four tests that target it. `ruff
  check` clean. The contract does not move (50 operations on 30 paths), nor does
  the CRAP score, since no function of `app/` changed.

### Delivered at F0 (2026-11-12)

Done by the user. Recorded after the fact on `backend/vtes.db` (`DATABASE_URL`
not set): revision `ac6cda5ad252` (the head), catalogue reimported
(4212 cards), no deck, no game, no version. Two accounts: the
historical account recreated by R8 (`id = 1`), left unclaimed with its
provisional address, and an account created by `manage_accounts.py create`
(`id = 2`), which has its “Me”. The account used is therefore `2`: its
IndexedDB database is called `gurchon-hall-offline-u2`, new, and point 4 of the
procedure (clearing the site data) becomes moot. No `.bak`
copy of the previous database appears next to `vtes.db`; point 1 was
optional.

### Delivered at C1 (2026-11-12)

- **Dexie version 7** (`offline/vtes/db.ts`): `deckVersions` store
  (`id, deckId`), added without a key change. Deviation from A6: the `upgrade` empties
  `cardDetails`. The game form needs the list of clans with
  their identifier (`opponent_clan_id`), which the mirror did not keep and
  which no route serves; `CardDetailRow` gains `clanId`, and emptying makes
  the catalogue “incomplete”, which triggers the single reread of the Search
  lot (P11) when the network returns. `cards` is not touched: the picker and
  labels work offline meanwhile, only Search's
  filters wait.
- **Mirror rows**: `GameTableLineRow` (nullable player, version, three
  opposing fields), `GameMeRow` (version) and `TournamentRow.deckVersions`
  (A9). The new fields are optional in the type: a row written
  before version 7 reads them as null, without emptying the games mirror.
  `DeckRow.archetype` moves to `DeckArchetype`.
- **Refresh** (`refresh.ts`): the new fields are read, and
  `refreshDeckVersions` is added after the games in `runtime.ts`. It only reads
  `GET /decks/{id}/versions` for the decks designated by the games or
  tournaments of the mirror, and skips a deck whose designated versions
  are all already known (a version never changes). A deck no longer
  played leaves the store; a deck not found (404) is omitted.
- **Builders** (`operations.ts`): `ParticipationInput.player` becomes
  optional (omitted for an unnamed opponent, as the contract
  documents it), and the row gains `opponentDeckName`, `opponentDeckArchetype`,
  `opponentClanId`. `GameUpdate.refreezeDecklists` only writes
  `refreeze_decklists: true` into `data` if it is true: `false` and
  absence keep the fingerprint of a pre-lot operation. The archetype of
  `deck.create` and `deck.update` is typed on the six codes.
- **Overlay** (`overlayPlay.ts`): nullable `LocalTableLine.playerKey`,
  opposing fields, and `deckVersionId` / `deckVersionNumber` on each row
  and on my row in summary; `LocalTournament.deckVersions`, with the game
  that froze designated by its overlay key. The client never makes a
  version. For a queued write, it applies the server's rules to what
  it knows: the tournament's version for this deck, otherwise the one the game
  already had for this deck, otherwise nothing, which the screen will read as “list frozen at
  synchronisation”. A queued refreeze erases the version of the refrozen decks on
  the game and, in a tournament, on all the rounds that play them, and removes the
  tournament row for these decks until replay.
- **Reads**: `readDeckVersions` (by deck key, client reference
  included, without going through the projection so that a deleted deck stays
  readable), `readDeckVersion`, `readClans` (clans deduced from the crypt
  cards, sorted by name), and the hooks `useLocalDeckVersions`,
  `useLocalDeckVersion`, `useLocalClans`. `DECK_ARCHETYPES` and
  `DECK_ARCHETYPE_LABELS` (Bleed, Vote, Wall, Toolbox, Rush, Combo) are
  exported with the type.
- **Front end compiles again**: the 10 `tsc` errors left by A2 are
  fixed. `playCorrection.ts` takes up the generated type of the row and
  copies the opponent rows as they are. The screens that show an
  opponent say “Unnamed opponent” («Adversaire sans nom») for a row without a player
  (`opponentName`, in `gameFormat.ts`). The game form carries over the
  opposing deck and the row without a player when editing a table, without
  entering them yet (D1): replacing the table without them would have erased them.
  The archetype of the deck forms temporarily becomes a drop-down
  list of the six codes (`ArchetypeSelect`), which the handoff's chips
  will replace at D2, and is shown by its label.
- **Tests**: `tests/unit/offline/vtesLot8.test.ts` (22: builders, reading
  the mirror with and without the new fields, versions of a queued write
  in each case of the clarifications for B1, refreeze in a casual game and in a tournament,
  round trip of the table through the form, upgrade from version 6 to
  version 7, mirror of versions and its cache, read by client reference,
  clans). The fake server returns the Lot 8 fields and the versions
  route. Updated expectations: base version 7 in three upgrade
  tests, `clanId` in a card's detail, label “Vote” in
  the Workshop. A decks test now waits for the list counts with
  `waitFor`, like the neighbouring rows: the refresh has one more
  step, and these counts arrive one cycle later.
- **Checks**: vitest under coverage, 1052 tests green on 64
  files; `npm run lint` and `npx tsc --noEmit -p tsconfig.app.json`
  clean; front-end CRAP without regression; no `data-testid` gone.
  Playwright not rerun.
- **Left to D1 and D2**: entry of the opposing deck and of the row without a player,
  the “Freeze on the current list” action (`updateGame(game,
  { refreezeDecklists: true })`, which already goes through the queue), the display of
  versions, and the archetype chips.

### Delivered at D1 (2026-11-12)

Screens 1 and 2 of the handoff (1b-48 to 1b-51, d27 to d29), on mobile and desktop.

- **Positions at the table** (`features/analysis/analysisModel.ts`, put here
  so that D2 can add the aggregates of A7 to it): `seatPositions` (P7, P8),
  `positionsOfSeat`, `positionLabel`, `preyPredatorHint`. With two players, the
  only opponent is “prey and predator”; with four, the seat opposite is
  “grand prey and grand predator”; with six, it has no position.
- **Entry** (`GameForm.tsx`, opponents block moved out into
  `OpponentsSection.tsx`):
  - help “Your prey: seat 3 · Your predator: seat 1” as soon as my
    seat is entered, and the position after each opponent's name;
  - “Their deck” («Son deck») sub-block, collapsed, which sums up “[glyph] Clan · Archetype ·
    name” or “Optional”. Expanded: main clan (sheet 1b-49 on mobile,
    with the three recent clans at the top and “No main clan”; drop-down
    list on desktop), six archetype chips (a second tap unticks),
    deck name (120 characters, sent trimmed);
  - a lent deck removes the sub-block and erases the opposing deck entered (the
    server would refuse it); “· deck already known” is shown next to the choice;
  - “Add an unnamed seat” creates an “Unnamed player” row (seat in
    dotted outline). As long as it has neither seat, nor lent deck, nor opposing deck,
    the handoff's alert blocks submission (`formErrors`, identifier `unnamed`);
  - pure functions in `gameFormModel.ts`: `isEmptyUnnamed`,
    `hasOpponentDeck`, `opponentDeckSummary`, `recentClanIds`.
- **Detail** (`GameDetail.tsx`):
  - “My deck”: “Banu Princes#1234 · v2”, then “tournament list, frozen
    at this round” or “… frozen at round 2” (from
    `TournamentRow.deckVersions`), “list frozen at synchronisation” for
    a queued game, “list not frozen” for a game from before freezing;
  - table by seat: opposing deck with its clan's glyph, “Banu Princes ·
    v2” on my row, position on the right (prey and predator in accent,
    distant positions dimmed);
  - “Freeze on the current list” button, absent for a queued game or one
    with no deck at the table. The confirmation (`FreezeDialog.tsx`) is a bottom
    sheet on mobile and a 500px dialog on desktop (Escape keeps, Enter
    freezes). It names the attached games and their rounds, the game of the
    tournament that does not change, and announces for each deck “it will become
    v3”, “the game will move to v3” (list equal to a more
    recent version), “nothing changes”, or that the server will decide (version never
    read, deleted deck). It sends `updateGame(…, { refreezeDecklists: true })`;
  - pure functions in `freezeModel.ts`: card × quantity comparison (P2),
    `freezeOutcome`, `freezeScope`, texts, `versionNote`.
- **Games list**: “v2” after the deck name, on mobile and in the
  desktop table (d28).
- **Deviations from the handoff**:
  - the “View list v2” link is not placed: the page of a version
    (screen 3) arrives at D2, which will add it to the detail;
  - “The 3 games **of the tournament “Open de Lyon”**” («du tournoi « Open de Lyon »») instead of “de l'Open
    de Lyon”: the French elision cannot be guessed from an entered name (“du Championnat de
    France”);
  - “Unnamed player” («Joueur non nommé»), the handoff's label, replaces “Unnamed
    opponent” («Adversaire sans nom») set at C1 (`opponentName`); the empty seat of the detail keeps “not
    named” («non nommé»);
  - when the table plays several of my decks (loans), the quotation gives one
    sentence per deck, named (clarification 6 of B1).
- **Left to E**: the table of cases common to client and server for the
  comparison of two lists (point 2 of the handoff); `freezeOutcome` has its
  own on the client side only. Done at E, which found a gap there (cf.
  “Delivered at E”).
- **Tests**: `tests/unit/features/analysis/seatPositions.test.ts` (table of
  seat cases, from two to six players), `features/games/freezeModel.test.ts`,
  `features/games/opponentDeck.test.ts`, and `tests/unit/ui/gamesLot8.test.tsx`
  (8: full entry on mobile with the clans sheet, unnamed row and
  lent deck on desktop, carry-over of the opposing deck on editing, detail with
  version and positions, queued game, refreeze in a tournament and in a casual game).
- **Checks**: vitest under coverage, 1100 tests green on 68
  files; `npm run lint` and `tsc` clean; front-end CRAP without regression
  (`GameDetail` at 25); no `data-testid` gone; e2e `games-saisie` and
  `club-sans-reseau` green at both widths against the real back end.

### Delivered at D2 (2026-11-12)

Screens 3 to 7 of the handoff (1b-46 to 1b-58, d25, d30 to d34), on mobile and
desktop. No change of contract, `/sync`, model or Dexie version.

- **Statistics model** (`features/analysis/bilanModel.ts`, next to
  `analysisModel.ts`, which keeps the positions): `gameFact` reduces a game
  to what the statistics group, with the opponent's deck at each position
  (opposing deck entered, or archetype and main clan of a lent deck).
  Filters (period, types, deck); aggregates `statsOf`, `averageVp`; axes
  `deckAxis` (and `versionGroups`), `venueAxis`, `monthAxis`, `opponentAxis`,
  `positionAxis`; `bilanSummary`, `sortGroups`, `mainClan`. Tables of small
  functions, without `switch`. **No percentage**, even internally: the bars
  are drawn with `flex-grow` from the counts. A game without VP counts
  as 0, a GW not entered as “no”.
- **Statistics** (`#/bilan`, `BilanPage.tsx` and its pieces in
  `features/analysis/`): third segment of `PlaySwitcher`. On mobile, filter
  line and sheet 1b-47 (live count, “Clear filters”), summary
  with an accent rule, one axis at a time under underlined tabs; versions
  expandable under each deck with “View list”; Position with “My prey
  | My predator”, “Archetype | Clan”, note on games without a seat, and
  “Further round the table” collapsed. On desktop, inline filter bar, axes
  in a grid, sort by header click (“unknown” stays last) and right-hand
  panel of the group's games. Empty, no-match and no-seat
  states. `#/bilan?deck=<clé>` opens the statistics filtered on a deck.
- **List of a version** (`#/decks/<clé>/versions/<n>`,
  `DeckVersionPage.tsx`): `DeckTables` read-only without proxies,
  “First game on … · N games”, changes since the previous
  version (`deckVersionModel.ts`), as a segmented control on mobile and as a card on
  desktop with the version tabs; “List unavailable offline” for
  a version never read. Links from a game's detail (left by D1),
  the statistics, the Results panel and the tournament.
- **Results of a deck** (`DeckResults.tsx`): in the mobile detail and under
  the tables of the desktop preview, one line per version, the most recent at
  the top, “Not played yet” otherwise, “View in statistics”.
- **Tournament detail**: “Decks played” block (`TournamentDecks.tsx`), version
  of each deck, round that froze it, rounds played with it; the version is added
  to each round's deck in “My rounds”.
- **Deck form**: six chips (`ArchetypeChips.tsx`) in place of C1's
  drop-down list, creation and editing.
- **Read added**: `readAllDeckVersions` / `useLocalAllDeckVersions`
  (main clan of my decks, clan of a lent deck).
- **Deviations from the handoff**:
  - no “Legal on 24 October” pill: it waits for B3's route and will be
    placed next to the tournament row, without touching anything else (placed
    at B3);
  - no “Open these games in the list” link (point 4 of the handoff): the
    games list reads no filter from the address; each game of the
    panel opens its detail;
  - the return from a version's list says “Back” and returns to the screen
    you came from, since you can get there from five places;
  - the From / To fields of the period are editable, and switch the period to
    “Chosen period”;
  - the GW bars are placed as the brief allowed, and the user
    confirmed them on 2026-11-12 (point 5 of the handoff).
- **Tests**: `tests/unit/features/analysis/bilanModel.test.ts` (filters,
  axes, positions with four and three players, sorting, main clan, no
  output with “%”), `features/decks/deckVersionModel.test.ts` (changes,
  tournament labels), `tests/unit/ui/bilan.test.tsx` (statistics on mobile and on
  desktop, list of a version and unavailable version, results of a deck,
  decks of a tournament, archetype chips), routes of the statistics and of a version
  in `routes.test.ts`.
- **Checks**: vitest under coverage, 1135 tests green on 71
  files; `npm run lint`, `tsc` and `vite build` clean; front-end CRAP without
  regression, no function above 30; no `data-testid` gone.
  Playwright not rerun (step E).

### Delivered at B3 (2026-11-12)

P11, back end and pill together: the route has only one use, and the
“Decks played” block was waiting for it (D2's deviation).

- **Route** `GET /decks/{id}/versions/{number}/legalite?on=AAAA-MM-JJ`
  (`getDeckVersionLegality`), under session: the five rules of §5 on the
  frozen list of the version, on the date `on`, the UTC day if missing.
  Readable for a deleted deck, like its versions; 404 “Version 2 of deck
  12 not found.” («Version 2 du deck 12 introuvable.») for a number the deck does not have (so for a deck
  never played), 404 of the deck for another account, 422 for a malformed number or
  date. An empty version is judged like an empty deck: illegal.
- **Schema** `DeckVersionLegality`: `DeckLegality` plus `deck_version_id` and
  `number`. Contract at **51 operations on 31 paths**, the count of the lot completion
  criterion; TS client regenerated. No `/sync` type, no migration.
- **Service** (`app/services/decks.py`): the calculation of `get_legality` moves out into
  `_legality_fields`, which takes (card, quantity) pairs and serves both
  routes; `get_version_legality` reads the version and its cards in one query.
  `get_legality` does not change behaviour.
- **Pill** (`TournamentDecks.tsx`, `VersionLegalityTag`): a separate element
  in each row of “Decks played”, read online at the tournament's start
  date by `useVersionLegality`. “Legal on 24 October”, “Illegal on
  24 October · library 58/60” (first reason, through `illegalReason` of
  the deck preview) with all reasons in a tooltip, “Legality
  offline” (1b-58), “Legality…”, “Legality unavailable”. The year is added
  outside the current year. `legality-tag` classes of the desktop preview.
  Pure model in `tournamentDecksModel.ts` (`versionLegalityTag`,
  `legalityDayLabel`).
- **Overlay**: `LocalTournamentDeckVersion` gains `deckId`, the server
  identifier of the deck, since the key may be a `ref:` for a deck created
  offline. No Dexie version: the field comes from the row already mirrored.
- **Deviation from the handoff**: on desktop, “Decks played” remains D2's list and
  not the four-column table of d32; the pill sits between the
  deck row and “View list”.
- **Tests**: `backend/tests/test_lot8_version_legality.py` (19: frozen
  and not live list, one version per list, ban and entry into legality
  day included, UTC day by default, deleted deck, empty version, 404, 422);
  the route in the authorisation matrix (401, 404 of another account) and in
  the contract tests. Client side, `tournamentDecksModel.test.ts` and two
  cases in `tests/unit/ui/bilan.test.tsx` (pills on desktop with the date
  sent, no read offline); the UI harness serves the route.
- **Checks**: 2666 backend tests green under coverage (2 known
  `xfail`), `ruff check` clean; vitest under coverage, 1144 tests green
  on 72 files; `npm run lint` and `tsc` clean; CRAP without regression
  on both sides; no `data-testid` gone. Playwright not rerun
  (step E).

### Delivered at E (2026-11-13)

The existing tests were compared with “Expected tests (E)”, below, then
what was missing was added. The only application code touched is the fix
of `freezeOutcome`. Neither the contract, `/sync`, the model, the Dexie
version, nor any `data-testid` moved.

- **Back end: almost everything was covered** by A1 (R13, 27 tests), A2 (46), B1
  (57), B2 (29) and B3 (19), with the authorisation matrix that already contains
  `GET /decks/{id}/versions` and the legality of a version. The only hole: the
  shared table of cases that D1 had left.
- **Table of refreeze cases**, common to server and client:
  `backend/tests/fixtures/decklist_freeze_cases.json`. It contains 14 cases:
  same list, printings and proxies without effect, reuse of the latest
  version, new list, list gone back to an older version, deck
  emptied or staying empty. Server side
  (`test_refreeze_follows_the_shared_case_table`, in
  `test_lot8_freeze.py`), a casual game is entered per version then refrozen
  by `PATCH`, through the real route. Client side, `freezeOutcome` reads the same
  table (`freezeModel.test.ts`).
- **Gap found and fixed, client side**: the confirmation of “Freeze on
  the current list” first compared the list with the **played** version. The
  server, for its part, only reuses the **latest** version (clarification 6 of
  B1). Example: a game in v1, a v2 since, then the deck gone back to the
  v1 list. The confirmation announced “the game does not change”,
  whereas the server creates a v3. `freezeOutcome` now compares with the
  latest version. The wording of the sentences does not change.
- **e2e against the real back end, at both widths**
  (`tests/e2e-real/lot8-analyse.spec.ts`,
  `tests/e2e-desktop-real/lot8-analyse.spec.ts`, shared body in
  `tests/e2e-real/support/lot8.ts`):
  - a game entered offline (“list frozen at synchronisation”),
    then the deck changed offline with the `+` of the tables. On replay, without
    refusal, the server has a single version, the one from before the change, and the
    live deck has the new quantity. The game shows v1, and its list
    reads read-only at the old quantity;
  - the statistics opened through `#/bilan?deck=…` and read offline, with two games
    of the deck and one of another deck: 2 games in the summary, without
    percentage, a single group in the Deck axis. My prey: Bleed over 2
    games. My predator: Vote and Wall, one game each. The other deck
    appears nowhere.
- **e2e stale since C1, updated**: three tests still expected the
  IndexedDB database at version 60 (Dexie 6): `offline-db-schema` and
  `chercher-filtres` at both widths. They now expect 70, and the
  `deckVersions` store with its index. The helper that rebuilds a
  “Dexie 5” database (`rebuildAsDexieV5`) also removes `deckVersions`, otherwise the
  upgrade would find the store already there. No defect of the upgrade itself.
- **Environment pitfall, to know about**: the projects without a back end (`chromium`,
  `desktop`) turn protected routes into network errors. If a
  development back end is running and `frontend/.env.local` points at it (which
  `run.ps1 preview` sets up for the phone), `npm run test:e2e`
  compiles `dist/` against that server. It then replies 401 to the simulated cookie, and
  two desktop tests (`navigation`, `side-panel`) fail on “Reconnection
  required” («Reconnexion nécessaire»). This is not a defect: a build with an unreachable `VITE_API_BASE_URL`
  makes them pass. On the vitest side, running it from Git Bash
  (`/c/…`) makes every file fail (“failed to find the current
  suite”): it has to be run from PowerShell, as `C:\…`.
- **Checks**:
  - `uv run pytest` under coverage: 2680 green, the 2 known `xfail`;
    `ruff check` clean; back-end CRAP without regression;
  - vitest under coverage: 1159 tests green on 72 files;
    `npm run lint` and `tsc` (app and node) clean; front-end CRAP without
    regression;
  - no `data-testid` gone (`testid-census.mjs --check`);
  - Playwright: 82 tests on 38 files (8 `chromium`, 43 `real-backend`,
    3 `desktop`, 28 `desktop-real-backend`). On the first full run,
    77 green. The five failures are those described above (three stale
    e2e, two tests skewed by the environment). After correction, they
    pass, with the `chromium` and `desktop` projects in full: 43 tests
    on the second run.
- **Rest of the lot completion criterion, outside E**: the phone check
  and step F (CLAUDE.md, leads removed from the pool of ideas of `docs/roadmap.md`).

### Delivered at F (2026-11-13)

- **Roll-out**: nothing to do. `backend/vtes.db` has been at head
  (`ac6cda5ad252`) since F0, no revision has been added since, and the
  contract counts 51 operations on 31 paths, as the lot completion criterion
  requires.
- **Phone check** by the user, on the `scripts\run.ps1 preview` build
  over Wi-Fi (`http://` on the local network address):
  game entered in airplane mode with my prey's deck, deck changed afterwards,
  synchronisation, the game keeping its list and the statistics counting it against that
  deck. Conforming.
- Defect found and fixed: icon fonts missing in airplane mode. The
  “Main clan” sheet and the deck tables, opened for the first
  time offline, showed the letters of the fallback font. This is not
  a regression of the lot: `ankha2.otf` and `vtes-clans.otf` are in the
  precache, but over `http://` on an IP the service worker does not register,
  and a browser only downloads a `@font-face` at the first glyph that
  uses it. Fix: `preloadGlyphFonts`
  (`frontend/src/components/glyphs/preloadGlyphFonts.ts`, called in
  `main.tsx`) requests both fonts at startup, never throwing; with the
  service worker, the precache serves them. Checked in Chromium on
  `http://<IP>:4180`, with neither secure context nor service worker: both
  fonts are loaded on opening, before any screen with icons. Test:
  `tests/unit/components/preloadGlyphFonts.test.ts` (4).
- **Documentation**: CLAUDE.md (header, §5 versions, archetypes and
  positions, §6, §7, `docs/lots/08-analyse/decisions.md`, `docs/roadmap.md`); “freeze the played decklist” and “legality on
  the date of a tournament” removed from the pool of ideas of `docs/roadmap.md`, with two lines
  for what remains (comparing any two versions, dated legality of a
  live deck); closing baseline of `data-testid`,
  `docs/qa-baselines/testids-lot8-cloture.txt` (563 distinct static
  literals, 475 at opening).
- **Checks**: pytest unchanged since E (no back-end file
  touched); after the fix, vitest under coverage green, 1163 tests on 73
  files, front-end CRAP without regression, `npm run lint` and `tsc` (app and node)
  clean, no `data-testid` gone. Over three vitest runs without
  coverage, one saw an unidentified test fail, not reproduced in the next
  two: the residual flakiness of Lots 5c and 6, still to be attributed.
  Playwright not rerun since E, the fix only touching startup.

### Expected tests (E)

- Back end: freeze (identical list reused, changed list numbered, deleted
  deck frozen from its frozen list, change of printing or proxy without a
  new version, game modified without changing deck keeping its version,
  flag that refreezes and touches `updated_at`); tournament rule (deck changed
  between two rounds keeping the version of the first, round 2 entered before
  round 1, multi-deck with one version per deck, game moved into a
  tournament, flag that refreezes the whole tournament for this deck and only it);
  closed archetype (422 outside the six, online and through `/sync`); rules of the
  opposing fields; row without a player (P6); versions route and dated
  legality under the authorisation matrix (401, 404 for another account);
  `/sync` with a pre-lot game operation, replay without refreeze; R13
  round trip, archetype conversion, upgrade refused on a non-convertible
  archetype, downgrade refused.
- Client: `vtesDbV7` (upgrade from a populated version 6 database),
  `seatPositions` on its table of cases (tables of 2 to 6, missing seat, position
  not entered, seat opposite with four and six), `mainClan`, aggregates per
  axis, absence of any percentage in the outputs.
- e2e against the real back end, at both widths: a game entered offline,
  the deck then changed offline, then replay, the game having to show
  the old list; the statistics filtered on a deck, with its prey and
  predator.
- Non-regression: empty CRAP baselines, no `data-testid` gone without
  justification (`testid-census.mjs`).

## Risks and points of attention

- **IndexedDB database on the machine**: after F0, the account takes back identifier `1`
  and finds its previous IndexedDB database again, with mirrors pointing at a database
  that has vanished (F0 procedure, point 4).
- **Tournament rule and out-of-order entry**: a tournament's version is
  that of the first game **frozen**, not necessarily of round 1. Across two
  devices, the order of arrival at the server decides. The refreeze flag
  corrects the whole tournament in one gesture.
- **Two devices**: freezing follows the order of application on the server, not
  the order of entry across devices (P3). The refreeze flag is the remedy.
- **Small numbers**: with two games in the database, the whole statistics screen
  will at first rest on test datasets. The e2e tests must seed enough for
  each axis to have several groups.
- **Only six archetypes**: a hybrid deck (stealth-bleed with votes)
  is filed under only one. It is the price of an axis of analysis that does not
  fragment; the free opposing deck name keeps the nuance for the record.
- **`deck` recreated by R13**: a table targeted by four foreign keys. Same
  form as R9, which already did it without loss.
- **Mirror reads**: the analysis rereads all the game tables, whose
  first load is already slow on a long record (limit from Lot 7).
  To be measured beyond a few hundred games.
- **R13 recreates `participation`**: not exercised on a real database in Lot 8,
  since the development one is wiped. The round-trip tests on a
  populated database (A8) are the only guarantee before Lot 11 goes to
  production.

## Lot completion criteria

- P1 to P12 settled and recorded under each proposal; handoff added to
  `docs/design/` and screens conforming on mobile and desktop.
- `backend/vtes.db` rebuilt from scratch at head (F0, before the screens),
  account recreated or claimed; R13 proven in a round trip on a database populated
  by the tests.
- Contract at 51 operations on 31 paths (P11 included), closed archetype in
  the deck schemas, TS client regenerated, “Lot 8” section of the sync contract
  written.
- `uv run pytest` green apart from the two known `xfail`, `ruff check` clean;
  `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run test` and
  the Playwright suite green; CRAP baselines empty.
- Phone check: a game entered in airplane mode with my
  prey's deck, the deck changed afterwards, then synchronisation, the game keeping
  its list and the statistics counting it against that deck.
- CLAUDE.md updated (§ 5 for archetypes and positions at the table,
  § 6, 7, 11, 12); the leads “freeze the played decklist” and “legality on the
  date of a tournament” removed from the pool of ideas of `docs/roadmap.md`.
