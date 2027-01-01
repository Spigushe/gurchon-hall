# VtES rules of the product

> Status: reference, state as of v2.6.0, in production since 2026-12-30 (conventions of Lot 17 laid down on 2026-12-10, that of Lot 18, changing the printing of a line, on 2026-12-12; those of Lot 14b, card loans, laid down at step A1 on 2026-12-17 and completed at step A2 on 2026-12-21 (D19, D20) then on 2026-12-23 (D21, D22, interface of step D2, then D23 at step A3), in production since v2.5.0; D24 and D25, v2.5.1, in production since 2026-12-29, designed on 2026-12-28); TypeScript twin of deck legality added at Lot 15 (v2.6.0); to be updated when a rule changes
> Lot: VEKN rules reread at Lot 7, conventions decided from Lot 2 to Lot 17
> See also: [modele-donnees.md](modele-donnees.md), CLAUDE.md §5, `backend/app/services/vtes_rules.py`

This file says what the tool applies today. It separates two sources:

- part 1, VEKN rules: taken from the VEKN tournament rules
  (vekn.net/tournament-rules, sections cited in brackets), reread on
  2026-10-28 and adopted by the user for Lot 7;
- part 2, the tool's conventions: the user's decisions, which the
  rulebook does not state. They can change without the rulebook changing.

All the rules below are settled. A new rule that is still uncertain
is marked **[to be confirmed]** and is checked in the official rulebook before being
coded. The Primogen MCP server (`.mcp.json`) helps search cards and rulings;
the VEKN rulebook is authoritative, and this file prevails over an external answer. No
call to Primogen is part of the application.

The rules are coded as pure functions in `backend/app/services/vtes_rules.py`.
When a rule is also applied offline, its TypeScript twin is in
`frontend/src/offline/vtes/`, on a shared case table in
`backend/tests/fixtures/`: any change touches both.

## Part 1: VEKN rules

### Cards

- Two categories: **Crypt** (vampires and *imbued*: capacity, group, clan,
  disciplines, sect) and **Library** (one or more types: Master, Action,
  Action Modifier, Ally, Combat, Equipment, Event, Political Action, Power,
  Reaction, Retainer; list read from krcg at import).

### Deck legality

Five rules (`deck_issues`, `deck_is_legal`), evaluated on a date passed as a
parameter:

| Rule | Threshold | Code |
| --- | --- | --- |
| Crypt | at least 12 cards | `CRYPT_MINIMUM` |
| Crypt groups | at most two groups, adjacent (1+2 … 6+7, never 2+4); a single group always allowed; “Any” neutral | `group_issues` |
| Library | 60 to 90 cards | `LIBRARY_MINIMUM`, `LIBRARY_MAXIMUM` |
| Banned cards | no banned card from its `banned_on`, that day included | `_is_banned` |
| Not yet legal cards | no card before its `legal_from`, that day included | `_is_not_yet_legal` |

A card without a date is held to be playable. Proxies count in the
totals. The legality of a played version (part 2) is read by the same five
rules, on the date of the tournament.

The server judges a deck through `_legality_fields` (`backend/app/services/decks.py`),
which gathers the lines by card then calls `deck_issues`. A deck's page reads
this verdict (`GET /decks/{id}/legalite`), and the status deduced from it is still
computed by the server (part 2, “Deck status”, decision of 2026-12-10).

Since Lot 15 (D2, D6), the rule has a TypeScript twin for the home page,
`deckLegality` (`frontend/src/offline/vtes/deckLegality.ts`), read in the local
mirror by `useDeckLegalities` (`useDeckLegality.ts`): the home page no longer makes
any server call for legality and says the same thing online and
offline. It returns the counts, the groups, the offending cards and the reasons
in the terms of `deck_issues`, labels included (“Theo Bell (G2, Adv)”).
A card on two lines (two languages) adds up its quantities but counts only
once for groups and dates, as on the server. It has no
default verdict: if a card of the deck is missing from the local catalogue or from its
details (`cardDetails`, which carry `bannedOn` and `legalFrom`), the verdict is
“unavailable”, never “legal”. Both implementations read the same case
table, `backend/tests/fixtures/deck_legality_cases.json`
(`backend/tests/test_vtes_rules_deck_legality.py`,
`frontend/tests/unit/offline/vtesDeckLegality.test.ts`); the cases of
unavailability there only concern the client. The status “Complete” or “In
preparation” never comes from the twin.

### Game

- In a tournament, **4 or 5 players** per table, 5 being the ideal table. Directional
  table: each player has a prey and a predator.

### Victory Points (3.7.2)

- 1 VP to the predator each time their prey is ousted;
- 1 VP to the last survivor;
- 0.5 VP to each player still in the running when time runs out;
- 0.5 VP to a player who withdraws.

All VP are multiples of 0.5 (`VP_STEP`). A table of *n* players
distributes at most *n* VP; a single player never exceeds *n* (`vp_issues`).

### Game Win (3.7.1)

To the player who has **at least 2 VP** (`GAME_WIN_MINIMUM_VP`) and **strictly more**
than each of the others; no GW in case of a tie for the lead. The threshold is 2 VP at
every table, except in a final (part 2, “GW in a final”).

### Tournament points (3.7.3)

60 / 48 / 36 / 24 / 12 according to the rank at the table (with 4 players: 60 / 48 / 24 / 12),
ties averaged. **Not tracked by the tool** (part 2, “The player's point of
view”).

### Tournament (3.1)

- At least three preliminary rounds, then a final table of the **five** best
  ranked (`FINAL_TABLE_SIZE`), optional under 8 players (3.1.6).
- Preliminary standings by GW, then VP, then TP.
- The winner has the most VP **in the final only**; a tie is broken
  by the preliminary standings; the other finalists are tied second
  (3.7.5).
- **Constructed** or **draft** format, at the organiser's choice.

### Single-deck and multi-deck (3.1.5)

- Single: the same deck in all my games of the tournament, final included.
- Multi: deck may vary from one round to another, announced in advance,
  **forbidden at a national championship, a Grand Prix and a continental
  championship** (`MULTI_DECK_FORBIDDEN_TIERS`). The rulebook knows no
  limit by number of players.
- In multi, the organiser announces before round 1 the rule for the final deck
  (3.1.5a): **best-performing deck** (that of the best preliminary round, by GW,
  then VP, then TP; perfect tie: drawn at random) or **free choice**
  (any deck played in the preliminaries).

### Proxies (4.5)

“The organiser of an event that is not National Championship, Grand Prix or a
Continental Championship can choose to allow proxy cards in their event”
(reread by the user on 2026-12-21,
<https://archon.vekn.net/help/tournament-rules#45-proxy-cards>): at a
national championship, a Grand Prix and a continental championship, no proxy
(`PROXY_FORBIDDEN_TIERS`, a constant separate from `MULTI_DECK_FORBIDDEN_TIERS`).
Elsewhere, the organiser decides; the tool does not track their decision. Applied to
game entry since Lot 14b (D20, part 2, “Card loans”),
except for a tournament already over: no retroactive check (D22, same
section).

## Part 2: the tool's conventions

### The player's point of view (Lot 7, P7)

- The tool only tracks **my** results: my VP, my GW, my seat, my
  final standing. No TP, no place at the table, no opponents' score.
- An opponent is a name, or a row without a player (“Unnamed player”),
  with an optional seat and, where relevant, one of my decks lent. Since
  Lot 8, their row also carries the deck they play: main clan, archetype, name.
- A game accepts **2 to 6 players** (`MAX_TABLE_SIZE`), an input bound and
  not a VEKN rule.

### Certain GW (deduced rule, 2026-11-02)

Without the others' VP, the only possible check: a player who has more than
half of the VP the table can distribute is alone in the lead, hence has the GW as soon
as they also have 2 VP (`certain_game_win`). The bound is *n*, and *n* − 0.5 when
their VP are not whole (a half VP implies an end on time or a withdrawal,
each of which removes at least 0.5 VP from the total).

| Players | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- |
| Certain GW from | 2 VP | 2 VP | 2.5 VP | 2.5 VP | 3.5 VP |

A rule deduced from the scoring, which does not write it, checked by enumerating all
game endings (`backend/tests/test_vtes_rules_play.py`); TypeScript
twin in `frontend/src/offline/vtes/playRules.ts`, shared case table
`backend/tests/fixtures/certain_game_win_cases.json`. The server sets the GW
when it is certain and then refuses a `false`; elsewhere, the declaration is
authoritative. The GW is refused under 2 VP or without VP (`game_win_issues`), except in a final.

### GW in a final (Lot 20, 2026-12-30)

The GW of a final records the tournament victory. It goes to whoever has the most VP of the
final and, in case of a tie, to the best ranked of the preliminaries (3.7.5), hence sometimes with
fewer than 2 VP. The computation of ranking points likewise counts a “GW or final
round victory” (appendix A.2). The tool knows neither the others' VP nor the rank
on entering the final: it accepts the declaration from 0.5 VP (`FINAL_WIN_MINIMUM_VP`),
since the winner cannot have 0. A final changed into a round gets back the
2 VP threshold.

### Tournament checks

- Single-deck: all my participations point to the same deck; rows
  without a deck are ignored, a deck lent to an opponent does not count
  (`mono_deck_issues`). The check looks at the deck, not its version.
- Final deck: in free choice, a deck of the preliminaries; in best-performing
  deck, for want of TP, all the decks tied on GW and VP are admitted
  (`admissible_final_decks`). An incomplete entry (round without a deck or without VP)
  never causes a refusal: the check is more permissive than the rulebook,
  never stricter.
- Entered final standing (`ranking_issues`): at most the number of players;
  from 1 to 5 if I played the final; 1 if I have the GW there.
- Deck with a lent card (Lot 14b, D12, since step B1): refused at a
  national championship, a Grand Prix and a continental championship as long as one
  of its loans is running during the tournament (section “Card loans”).
- Deck that plays a proxy (Lot 14b, D20, VEKN 4.5, since step B2): refused
  at the same three levels, as long as the tournament is not over (D22); a
  borrowed card that takes the place of a proxy for the whole tournament counts
  as real (section “Card loans”).
- These checks are replayed on every write that can break them.

### Proxies (Lot 4)

- Permission to play proxies is a property of the **deck**
  (`proxy_allowed`), which depends on the targeted tournament.
- The number of proxies is carried by each line (`proxy_quantity`); a line
  consumes `quantity - proxy_quantity` real copies from the collection.
- A line entirely in proxies asks nothing of the collection. A deck
  played wholly in proxies can therefore be legal without owning a card;
  since Lot 17, it stays in preparation as long as it plays a proxy (next
  section).
- Since Lot 14b (D19), a borrowed card can take the place of a proxy in a
  deck: `proxy_quantity` drops while it is there, and the line only takes
  from the collection its owned real copies, `quantity - proxy_quantity` minus the
  borrowed ones (section “Card loans”).

### Deck status (Lot 2, automatic since Lot 17)

Two codes, unchanged since Lot 2: `active` is shown as “Complete”
(“Complete” for the tab too; in French «Complet», «Complets» for the tab), `draft` as
“In preparation” (same word for the tab). The codes, the `data-testid` and the value
`filtre=actifs|brouillons` of the address do not change.

Since Lot 17 (P11, decided on 2026-12-10), the status is no longer entered, it is
deduced from the deck:

- **Complete** (`active`): the deck is legal (the five rules of part 1, on the
  server's UTC day, proxies counted in the totals) and none of its
  lines carries a proxy;
- **In preparation** (`draft`): every other deck. An empty deck is illegal, hence
  in preparation.

The deck's proxy permission (`proxy_allowed`) does not enter into the rule:
only the lines count (it has its own removal rule, below). A
borrowed card that takes the place of a proxy (Lot 14b, D19) counts as
real: a legal deck whose last proxy it replaces is “Complete”
while it is there. The
function is `deck_status`
(`backend/app/services/vtes_rules.py`), without a TypeScript twin.

The server computes the status on every read of a deck (list, detail, response
to a write, account export), never on write. A ban or a
card becoming legal (`banned_on`, `legal_from`) therefore changes the status on the
day itself, without anything being written. An archived deck follows the same rule; a
deleted deck too, on its frozen list.

Legality blocks no write: building, changing, archiving an illegal
deck is always allowed, and nothing is refused for illegality any more, neither
online nor through `/sync`. The `status` field of deck writes is accepted and has
no effect, so that operations written before v2.3 replay without refusal
([sync.md](sync.md), v2.3.0 log). The button that changed the status by
hand is removed, and the refusal message “An illegal deck should not be
built” with it.

“Update from VDB” no longer touches the status: it brings the changes closer to
the collection (VDB import lot), and the status follows from the list that
comes out. A take refused at replay leaves a proxy: the deck is then in
preparation, until “Take from collection” takes the copy again.

### Proxy permission and status (Lot 17, P12)

Decided by the user on 2026-12-12. The proxy permission drops when a
card write moves a deck from “In preparation” to “Complete”.
Precisely, after a write that changes the composition (line created,
changed or removed), the server sets `proxy_allowed` to false, in the same
transaction, if the three conditions hold. Through a card route, the
decision is taken at each call; through `/sync`, once per deck, on the
result of the batch (a deck made complete for an instant by removing a proxy that is
followed by adding another proxy keeps its permission, [sync.md](sync.md)):

- the deck allowed proxies;
- it was “In preparation” before the write;
- it is “Complete” after, that is, legal on that very day and without any proxy
  (`deck_status`, same date as the read).

What follows from this:

- an illegal deck that loses its last proxy keeps its permission: it is
  still being built;
- a new deck assembled with real cards only loses it too, at the
  write that makes it complete, whether or not it has ever played proxies. For
  the import of a complete list created with `proxy_allowed: true`, the deck is empty
  hence in preparation, and it is the last line written that removes it;
- an already complete deck whose user ticked the box again keeps it, even on
  a card write that leaves it complete: only the move from “In
  preparation” to “Complete” removes it;
- a `deck.update` that removes `proxy_allowed` remains accepted, as before
  (refused only while a line plays a proxy). The queue of a device on
  v2.2 sends one as its last operation: since the server rule has already
  removed the permission, it goes through with no effect.

Lot 14b (D21, decided by the user on 2026-12-23, which replaces
proposal C22 of the lot's plan): a borrowed card that takes the place of a
proxy counts as **real** for this rule. A deck made “Complete” by a
borrowing therefore loses `proxy_allowed` like any completed deck: the entry
of the borrowing into the deck goes through the same decision as a line write
(card route or `/sync`), and `proxy_allowed: false` remains refused only
while a line plays a proxy, a borrowed card not counting there. The return
of the card, which puts back a proxy (return, deletion of the borrowing or
change that takes it out of the deck), **gives back `proxy_allowed` automatically**,
without ever being refused: a deck does not play a proxy without allowing it. Through
`/sync`, the watch judges the result of the batch: the entry then the return in the same
batch leave the deck as it was (“In preparation”, permission kept);
the return then the entry, on a deck that was “Complete” thanks to the borrowing, leave it
“Complete” with the permission given back by the return, nothing having moved from “In
preparation” to “Complete” over the batch.

Lot 14b (D23, decided by the user on 2026-12-23, after closure): when
a composition write takes a borrowed card out of a line that
stays in the deck, a proxy takes its place, and the permission comes back with
it. It is not a server rule: the client writes the proxy into the line
and passes `proxy_allowed: true` just before, as for any line
write that adds proxies (section “Card loans”). The deck goes back to “In
preparation”. A removed line that held borrowed cards does not give back
the permission, no proxy coming in (the user's answer to Q7, on
2026-12-23).

The client no longer sends a removal of its own, legality being computed only
by the server. Offline, the box stays ticked until sync,
like the status (limit of P11). The code is `_drop_proxy_on_completion`
(`backend/app/services/decks.py`) for the card routes, `settle_proxy_watch`
for `/sync`, both on the writes of `add_card`, `update_card` and
`remove_card`. Tests:
`backend/tests/test_lot17_proxy_drop.py`.

Offline, the device shows the last status returned by the server, until the
refresh that follows sync; the deck's “pending” mark
signals that it may change. Known limit, accepted on 2026-12-10: after an
offline entry, the status shown can be wrong in both directions until
sync. The status has no client-side twin; the legality twin
(Lot 15, part 1) serves only the home page and neither writes nor deduces
any status.

A deck in preparation reserves its real copies like a complete deck (P10
of Lot 17): it is during preparation that the cards are gathered, and two decks
never count on the same copy.

Tests: `backend/tests/test_vtes_rules_deck_status.py` (the function),
`backend/tests/test_deck_legality_audit.py` (online, ban and
legality days), `backend/tests/test_lot17_refresh_status_sync.py` and
`backend/tests/test_sync_vtes_rules.py` (through the queue, old shapes
included).

### Legality of a single card (Search lot, A5)

Two booleans that are not mutually exclusive, banned and not yet legal
(`card_legality`): *Playing for Keeps*, banned on 1995-11-01 and legal from
1996-01-14, is both between those dates. TypeScript twin on
`card_legality_cases.json`.

### Sect of a crypt card (Search lot, P13)

krcg does not publish it; it is derived from the text at import (`crypt_sect`):
first word of the text, or second after “Advanced, ”, if it names Camarilla,
Sabbat, Laibon, Independent or Anarch; an *imbued* is “Imbued”. An unknown
first word is reported, never guessed. A merged *advanced* that changes
sect keeps that of its face.

### Requirement of a library card (Search lot, P15)

Sect and title asked of the vampire who plays the card, read in the
`Requirement` column of `vteslibmeta.csv` (vtescsv) (`library_requirement`):

- a title implies its sect (a Prince is Camarilla); “bishop” is a
  Sabbat title, against VDB which files it under the Camarilla;
- an exclusion (“non-anarch”) requires any other vampire sect;
- Black Hand and Seraph remain raw values, without implying the Sabbat, like
  the non-filterable values (`non-sterile`, `capacity 7 or …`).

Deliberate departure from VDB: in Search, the AND and ONLY modes of the library
disciplines follow the meaning of krcg (P1 of `docs/lots/07b-chercher/plan.md`).

### Played version of a deck (Lot 8, P1 to P3)

- A game points to the list played, frozen by the server when it applies
  the game's write.
- Two lists differ only by card × total quantity: language, set and
  proxies do not split a version. A list identical to the latest version: it
  is reused; different: the next version is numbered (v1, v2…).
- A version's list never changes. Its number can move up by one, in case D
  below.
- A game created with the list played (`played_decklist`, Lot 20, P11) takes its
  version according to that list, `N` being the latest version:

  | Case | Effect |
  | --- | --- |
  | A. list played identical to the deck's current list | ordinary freeze, as above |
  | B. identical to an existing version | the most recent of those versions |
  | C. new, current list not yet frozen | version `N + 1` (v1 without any version); the current list will take the next one when it is played |
  | D. new, current list already frozen by `N` | it takes number `N`, the current version moves to `N + 1` and its games keep it |
- In a tournament, one version per deck: that of the first frozen game
  that plays it holds for all the others, final included, even if a later
  game brings another played list (Lot 20, P12). “Freeze to the current
  list” on a tournament game refreezes all those that play this deck.
  A casual game freezes game by game.

### Archetype (Lot 8, P5)

A closed list of six, for my decks as for the opponents', a single
choice, optional: Bleed, Vote, Wall, Toolbox, Rush, Combo (codes `bleed`,
`vote`, `wall`, `toolbox`, `rush`, `combo`). No VEKN reference publishes any.
The main clan of an opposing deck is entered from the catalogue's clans; that
of my decks is deduced from the crypt of the version played (the clan that has the
most copies there).

### Positions at the table (Lot 8, P7, P8)

Play goes round in seat order. For seat *n*: prey *n* + 1 (the
last has the first as prey), predator *n* − 1, grand-prey *n* + 2,
grand-predator *n* − 2. These are the **starting** positions, ousts are not
entered.

- With two players, the opponent is prey and predator.
- With four, the seat opposite is grand-prey and grand-predator.
- With six, the seat opposite has no position.
- With three or fewer, no grand position.

A game without my seat leaves the axis and is counted; a seat without an entered row
is “unknown”. Computed client-side only
(`frontend/src/features/analysis/analysisModel.ts`, `seatPositions`). The statistics
page never shows a percentage.

### Languages (decision of 2026-11-28)

- Stock counted separately per language; every collection entry carries a
  language code, never empty. A card's identity is independent of language.
- Languages in use: French, English, Spanish, German, Brazilian Portuguese,
  Latin, plus “other” (`XX`). The database only seeds four (`EN`, `FR`, `ES`,
  `XX`, initial revision); the other three remain to be added.
- Open list: `language` is a table, not an enum. A language is added through
  `POST /langues` (`admin` role, the table being shared between accounts), without
  a migration; the UI offers it as soon as the mirror has reread `GET /langues`
  (`frontend/src/features/stock/useLanguageOptions.ts`). A code is at most
  8 characters.
- An unknown language entered offline falls back to `XX` on the client side; the server
  answers `not_found` for a language absent from the table.

### Importing a VDB deck (Lot 9, VDB import lot)

A reprinted vampire written without a group takes the version that the rest of the
crypt makes legal, failing that the original version, like VDB; the import
report says so. TypeScript twin of the adjacent groups rule
(`cryptGroupsLegal`).

The imported deck is born with the proxy permission; its status follows the rule of
the section “Deck status” (in preparation as long as it plays a proxy or
its list is illegal). Up to v2.0.1, all its lines were in proxies, in the chosen language (English by
default) and under the card's latest set.

Since the VDB import lot (v2.2), the import no longer puts everything in proxies. A
form shows, card by card, the available copies of the collection,
storage place by storage place, and the import takes those chosen there. Nothing is
chosen by default: each printing has a counter at zero, and a shortcut
takes everything available in “Unsorted”. A copy chosen in
another storage place is first transferred to “Unsorted”, from which every deck draws
(the choice of a deck's inventory will come in Lot 15b, V18). The remaining proxies keep the chosen language and the latest
set: a card served under two printings gives two lines, plus that
of the proxies if any remain. If everything is served by the collection, the import removes
the proxy permission. Updating from VDB serves what enters the deck in the same
way; decreases and removals do not change. The order of the
writes, which guarantees that a refusal at replay loses no card from the
deck, is described in [sync.md](sync.md), section “VDB import lot”. Neither
the import nor the update writes the status: it follows from the list that
comes out (section “Deck status”).

### Changing the printing of a line (Lot 18, D2 to D7)

In a deck, part of a line moves under another printing (language ×
set) without the card leaving the deck. Proxies go under any
printing of the card, in any language of the `language`
table. Owned copies only go under a printing that has enough
available copies in the collection, all storage places together: what
is missing from “Unsorted” is first transferred there, as for “Take from
collection”. The owned copies left by the old printing become available again in
“Unsorted”, like any card removed from a deck. If the deck already plays the
new printing, the two lines merge, owned copies and proxies counted
separately; an emptied line disappears.

This is not a VEKN rule and nothing goes into `vtes_rules.py`: legality
is counted per card, printings and languages together, and the number of proxies
in the deck does not change, so that neither legality, nor status, nor
proxy permission move. The change is all or nothing: refused, it
leaves the original line as it was ([sync.md](sync.md), “Lot 18”).
The assembly checklist does not show the printing.

### Card loans (Lot 14b, D2 to D23)

Conventions laid down at step A1 (C5 to C10 of `docs/lots/14b-prets/plan.md`),
applied by the service since step B1 (`app.services.loans`), completed
at step A2 (C19 to C27, D19 and D20) and applied at step B2, with the
user's answers of 2026-12-23 (D21, D22).

**Drawing.** A card lent from a storage place is drawn from it as by
a deck: the available part of an entry is what is owned minus what is taken by the decks
that draw from the storage place and the unreturned copies of the lines lent
from that storage place. A lent card is therefore no longer available and cannot be taken
from the collection (D13), and the entry does not drop below what is lent. A card
lent from a deck stays in the deck, counted as owned and not as
a proxy (D12): the collection sees nothing of it, nor does the deck's status. Per
deck and per printing, the copies lent and not returned do not exceed
the real copies of the line. A deck line that drops below that number
passes the surplus to a line of the same loan drawn from the storage place the deck
draws from (“Unsorted”), the most recent loan lines first (D14). A
borrowed card does not enter the collection (D5); it appears in “My
loans” until it is returned, and only serves a deck if its borrowing
line names it (D19, below). In v2.5.0, a card borrowed without a deck
was offered to no deck (D13). **v2.5.1, in production since 2026-12-29 (D24, which amends
D13)**: it stays out of the available cards (it cannot be lent, does not count in
“Unsorted” and draws nothing), but it is offered for a deck, after
the available ones (section “A borrowed card enters a deck in one action”).

**A deck with a lent card at a championship (D12).** A deck with a lent line
running during a tournament is not played there at a national championship, a Grand Prix
or a continental championship (`LENT_DECK_FORBIDDEN_TIERS`, the
multi-deck levels, a separate constant). Without its card, the deck could only be played with a
proxy, which these levels do not allow: it is a convention of the tool, close to
the VEKN rule on proxies, not a rule of the rulebook. In time:

- the tournament covers its calendar dates, from `start_date` to `end_date`
  inclusive, a single day without `end_date`;
- a line lent from the deck runs from the day of the loan, included, to the day of the
  return that settles it, excluded: a card returned on a day is back that day;
- a partial return does not settle the line;
- the deck is refused if one of its lines runs for at least one day of the tournament.

**v2.5.1, in production since 2026-12-29 (D25, C47 and C48 of the v2.5.1 plan).** The refusal says
how many cards are lent. A line counts the copies out for at
least one day of the tournament: zero if it is lent after the last day, otherwise
its quantity minus the returns made at the latest on the first day on which it and the
tournament overlap, never below zero; the deck counts the sum of its lines,
positive exactly when one of them runs during the tournament. A copy returned
then lent again during the same tournament counts twice. The message: “{deck} has
1 card lent during the tournament: it is not played at a national championship,
a Grand Prix or a continental championship while it is lent (with a
proxy in its place, it would not be admitted).”, and in the plural “has N cards
lent … while they are lent (with proxies in their place, it
would not be admitted).”. Pure functions `lent_copies_during`,
`tournament_lent_count` and `lent_deck_issues` (on `LentCopies`), sections
“count” and “messages” of the shared table. The reasons of one refusal are
separated by a line break, D12 before D20, and the screen puts “N lent cards”
and “N proxy cards” in bold.

Only the deck of my row is checked, as for single-deck. The check is
replayed on every write that can break it: tournament game created or
changed, tournament whose level or dates change, loan from a deck
entered or extended after a game already recorded; it is not run on a
return, which only shortens a loan. Refusal with 409, `conflict` through
`/sync`. Pure functions `loan_line_closed_on`, `loan_runs_during` and
`lent_deck_issues`, shared case table
`backend/tests/fixtures/lent_deck_cases.json`, TypeScript twin in
`frontend/src/offline/vtes/loanRules.ts`. The user decided on 2026-12-17
to judge on the duration of the tournament rather than on the day of the game (D15) and
to ignore a deck lent to an opponent (D16). Since step B2 (C27), for a
game, D12 is judged with D20, when the pair (deck of my row, tournament) is
new: a correction of notes or VP that keeps the deck and the tournament no longer
replays it; for a tournament and for a loan, nothing changes. D12 keeps its
exact check on the history of returns, including for a
finished tournament (D22 does not touch it).

**A borrowed card in a deck (D19, served at step B2).** A borrowing line can
name a deck, never a storage place. The card there takes the place of proxies of the
**same printing**: on entry, the `proxy_quantity` of the deck line drops
by the unreturned copies, and the line must have enough of them (409); the deck
is neither archived nor deleted (409). The line counts the card among its real copies
without taking it from the collection: per deck and per printing, borrowed ≤
`quantity - proxy_quantity`, and what the line draws or can lend is
its owned real copies, `quantity - proxy_quantity` minus the borrowed ones (a borrowed
card cannot be lent). A return, a deletion of the borrowing or a
change that takes it out puts back as many proxies, without ever being
refused, even on an archived deck; the card is returned from “My loans” or
from its deck line, through the same `loan.return`. A deck line that drops
below its borrowed copies lets them go (the borrowing still runs, on a line
without a deck, the most recent borrowings first), before moving its
lent ones to “Unsorted” (D14); deleting the deck makes them all go. The
server does not put back a proxy: it applies the line as written (C23).

**The “−” of a line that holds borrowed cards (D23, 2026-12-23,
after closure, step A3).** In the composition, a borrowed card that
leaves a line kept in the deck leaves a proxy there. The “−” keeps the
proxies and lowers the real copies, the owned ones first, which return to stock: the
borrowed card only leaves if the line has no owned copy left. The client then
adds to its write one copy and one proxy for each borrowed card that leaves:
a “−” on (2, 0) all borrowed writes (2, 1), and the line keeps its number
(Q5, confirmed by the user). The “−” at 1 follows the same rule (Q6, “swap
first”): a borrowed (1, 0) line moves to (1, 1), and only the next “−”,
on a line that no longer holds a borrowed card, removes it. The permission goes first, in the same
transaction (`deck.update` `proxy_allowed: true`). Same rule for the “−” and
the removal of the “owned” part. The card leaves without a proxy, as before (C23),
when the line is removed by its button (“Remove … from the deck”), on a change
of printing (the copies of the other printing take the place), on
deletion of the deck, on import and on update from VDB (the line has the
number of the list), and for any write through the API or `/sync`, which the server
applies as is. After the swap, the deck plays a proxy: “In
preparation”, and refused at a championship for a new pair (D20), except for a
finished tournament (D22). Shared case table
`backend/tests/fixtures/borrowed_swap_cases.json`.

For the proxy permission, the borrowed card counts as real (D21):
see “Proxy permission and status”.

**A borrowed card enters a deck in one action (D24, v2.5.1, in
preparation, C37 to C46 of the v2.5.1 plan).** The picker, the `+` of a table,
“Take from collection”, the import and the update from VDB offer the
borrowed copies that serve no deck, after the available ones of the
collection and never pre-selected. The action writes a proxy line of
the borrowed card's printing, then the borrowing assigned to the deck in place
of that proxy (C19), in one transaction of the queue and in that order,
the borrowing last. A partly served borrowing line is split, the part
left without a deck keeping the returns. A deck that did not allow
proxies allows them for the time of the action, and closes them afterwards if nothing remains
in proxy (proposal, question Q8 of the lot). The `+` never takes a borrowed
card automatically (proposal, Q9). For D21, D20 and D23, the card
behaves like any borrowed card of a deck. Limit: D20 dates the card by
the day of the loan, not by the day it enters the deck.

**Proxies at a championship (D20, VEKN 4.5, served at step B2).** A deck that plays a proxy
is not played at a national championship, a Grand Prix or a continental
championship (`PROXY_FORBIDDEN_TIERS`). The number of proxies is read per line:
its proxies of today, plus the borrowed cards it still holds, minus those
that are in the deck **from the first to the last day** of the tournament, borrowed at the
latest on the first day and not returned at the latest on the last (as in D15:
the deck is registered for the whole event); never below zero. Only the deck of
my row is checked (D16), and only when the pair (deck of my row,
tournament) is new: tournament game created, game that enters a
tournament, changes it or changes the deck of my row, tournament whose level moves
into the three championships. Neither a correction that keeps the pair (notes, VP,
table with the same deck), nor a tournament of which only the dates change, nor a
loan or deck write rejudges anything. The rule reads the current state of the
deck's lines. **No retroactive check (D22, decided on 2026-12-23, which
clarifies C26)**: the current state of a deck says nothing about what it was on the day
of the tournament, so a game of an already finished tournament does not check D20, neither on
creation, nor on change, nor on a change of the tournament's level. A
tournament is over when its last day (`end_date`, failing that `start_date`)
is strictly before the server's UTC day, or offline before the device's local
day; on the last day itself, it is still checked. For a tournament in progress or to come, a game entered with
a deck that has gained proxies since remains refused. Refusal with 409, `conflict`
through `/sync`. Pure functions `borrowed_outstanding`, `borrowed_throughout`,
`tournament_proxy_count` and `proxy_deck_issues`, shared case table
`backend/tests/fixtures/proxy_deck_cases.json`, TypeScript twin in
`frontend/src/offline/vtes/proxyRules.ts` since step C2. **v2.5.1, in
preparation (D25, C48).** The message says “{deck} plays 1 proxy card during the
tournament”, or “plays N proxy cards”, instead of “plays N proxy(ies)”; what follows
does not change. A tournament entering the three championships states D12 and D20
in one refusal (C51). Offline, the
twin does not judge a deck that the device no longer knows (deleted): the
server judges it at replay.

**In the interface (Lot 14b, steps D1 and D2).** “My loans” is a fictitious storage place
of the Collection, `#/collection?rangement=prets` (internal value `loans`), which shows
loans and not stock lines, with the `ArrowsLeftRight` icon: the loans in
progress, outgoing then borrowings, sorted by default on the due date (overdue first,
then the nearest, those without a date at the end). A loan all of whose lines are
returned leaves “My loans” for the “Loan history” (`&vue=journal`), one
line per loan line, most recently closed first; the history does not reopen a
loan but can delete it. A “Sort by” menu common to both views keeps its
choice in the address (`&tri=<clé>`); a loan is sorted on its first line. From there one opens
the entry of a loan or a borrowing, the return (partial or full, the same day by
default), the change (including the correction of a return) and the deletion,
confirmed. A card's record in the Collection opens the same entry, pre-filled:
“Borrow” always, “Lend” if there are available copies (D17). The home page carries “Lend
a card” without a loan in progress, “Track my loans” otherwise (D18). A deck line
some of whose copies are lent carries `HandArrowUp` and their number, and the deck carries
“with at least one lent card” next to its status; a line that holds
borrowed cards carries the “borrowed” icon, their number and a “Return” panel, and
the deck “with at least one borrowed card” (D19). The entry of a borrowing offers
“For a deck”: the decks whose line has proxies of the printing, those whose
proxies are of another printing (changed first), those that do not have the card and
allow proxies (added as a proxy first), never an archived deck. A line
lowered or removed below its borrowed cards is flagged, without refusal: under the
line when it stays, the card that left being replaced by a proxy (D23, at
step D3), at the head of the composition when the line is removed by its
button (C23).
The home page flags overdue loans (due date strictly past on the
device's date, cards still out); the Address book directly adds a person or a
venue, and refuses to delete a person who has loans, saying where to
delete them. The picker and the `+` of the tables, “Take from collection”, the VDB import and the
checklist read the available count of the projection: a lent card is no longer available there, a
borrowed card never is. In v2.5.1, in production since 2026-12-29 (D24), the first four
additionally offer, separately, the borrowed cards without a deck, with the
“Borrow” icon and “Borrowed from {person}”.

### Card scan (Lot 22, D1 to D15)

Not in production before v2.9.0. A card read from a photo is a proposal: it enters the collection only once
validated or corrected, and each scan adds one copy to the entry of its card, set and language. When the
language is not found, English is proposed, whatever the default card language. The set comes from
the symbol and the copyright line; without them, the most recent printing is proposed, a “Promo”
set only if the card has no other. Two scans of the same card count for two copies, and one scan answered on
two devices counts for one.

Decisions: [lots/22-card-scan/decisions.md](../lots/22-card-scan/decisions.md).

### Assembly checklist (Lot 17, P1 to P6)

The missing-cards page and its two exports, set up at step A2, were removed on
2026-12-10, before any release: a deck's checklist keeps from it the
reading of the available copies and the POD status. What a deck lacks is read
from its empty boxes, and the “POD” mention says what can be ordered.

The checklist is computed in the front end, as pure functions on the offline
projection (server snapshot plus pending queue) and on the catalogue
mirror, without a route or contract field (`features/decks/checklist/`). It
opens without a network, and an entry still queued counts in it.

Each card line carries one box per copy in the deck, in three parts,
in this order:

- the real copies of the card in the deck (`quantity - proxy_quantity`):
  greyed boxes, already in the deck;
- the proxies that an available copy of the collection could replace: boxes
  of a separate colour;
- the other proxies, to be obtained: empty boxes.

Available copies are counted per card, printings and languages together, like
“Take from collection” (`freeCover`): in each storage place, the owned copies minus
the real copies that all living decks play there (archived included) and
the unreturned copies lent from it (Lot 14b, D13), entry by entry, never below zero, then added up and capped at the number of
proxies of the card in this deck. The computation only looks at one deck at a time: the
same available copy can be announced in the checklist of two decks. An archived deck
has no “available” part. The “Take from collection” prompt is not in the
checklist: the action is on the deck's page.

A legend at the bottom of the page explains the three kinds of boxes and “POD”.

The “Assembly checklist” button of the deck page only appears on a
deck that plays at least one proxy and is not archived (Lot 17, P12; Lot 18,
D17). The checklist's address stays open in both cases.

### Print on demand, POD (Lot 17, P4)

A card is available as POD if one of its printings is filed under
the set with abbreviation `POD` (“Print on Demand” at krcg). The set is
recognised by its abbreviation, never by its identifier, which depends on the database
(2 in the development database, which had 1,059 POD cards out of 4,212 on
2026-12-10). The offline mirror carries what is needed: the printings of each
card (`cardSetIds` of the `cards` store, read through `GET /cartes`) and the abbreviation of
each set (`cardSets` store, read through `GET /extensions`).

The checklist writes “POD” to the right of the line of a card available as POD,
and nothing otherwise. Without a `POD` set in the set mirror, or for a
card absent from the mirror, the status is unknown and the line carries no
mention, like a card that is not POD. The status only holds for the
latest catalogue import. Each group and each advanced version of a
vampire is a distinct card of the catalogue, with its own status.

### Order of library types (2026-11-23)

All decklists (tables, exports, report) follow VDB's order,
copied from `smeea/vdb` into `frontend/src/assets/data/cardtypeSortedFull.json` and
read by `frontend/src/features/decks/libraryTypeOrder.ts`. A combination takes the
VDB label that has its types (`Combat/Reaction`); a label that VDB does not
rank (`Reflex`) comes after Event. The workflow `.github/workflows/vdb-cardtype-order.yml`
compares the copy with VDB's file on the 1st of each month.
