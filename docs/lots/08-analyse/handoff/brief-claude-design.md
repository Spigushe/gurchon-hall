# Claude Design brief: Lot 8, analysis

> Filed here on 2026-11-29. The `.dc.html` prototypes, screenshots (`screenshots/`) and design system (`nocturne/`) it mentions are in [`docs/design/`](../../../design/README.md).

To be sent to Claude Design with the folder `docs/design/` (tokens
`nocturne/`, prototypes of Lots 5 to 7, of the Search lot and of the deck
display, screenshots `screenshots/`). Decision P10 of the plan
`docs/lots/08-analyse/plan.md`: the Lot 8 screens wait for this handoff before
being implemented.

## The product, in two sentences

Gurchon Hall is a personal PWA for tracking one's practice of *Vampire: The
Eternal Struggle*: collection, decks, games and tournaments. The application
works offline and synchronises when the network returns; this lot's analysis
is also computed on the phone, without a network.

## What is expected

The same kind of deliverable as in Lots 7 and Search:

- a **mobile** section (390 × 844, direction “1b”) and a
  **desktop** section (1440 × 900, direction “3a”, above 1024px), in the
  Nocturne design system, without a new token unless necessary;
- one `.dc.html` prototype per layout (`Gurchon Hall Bilan.dc.html`,
  `Gurchon Hall Bilan Bureau.dc.html`), or pages added to the existing Games
  prototypes for screens 1 and 2;
- screenshots following on from the existing ones: mobile from `1b-45-…`,
  desktop from `d25-…`;
- a handoff text, `LOT8.md`, describing each screen, its states and its
  French copy, on the model of `LOT7.md`.

Constraints carried over from what exists: dark-only application, Inter
font, Phosphor icons, krcg clan glyphs (`vtes-clans.otf`, already in
the Search and Decks prototypes) following the rule of `DECKS.md`, copy in
French. Reuse the components in place: `Sheet`, `Pill`, chips,
`.seg` segmented selector, `.row` rows, desktop table, master/detail.
**No charting library**: if a bar or a gauge helps to read
a figure, it is drawn in CSS or simple SVG.

## The two moments of use

**At the club, between two rounds**, the moment already polished in Lot 7: entering
a game must stay under a minute. This lot adds my opponents' decks to it,
which must not slow anything down. It is optional, collapsed, and often
partial: one knows that one's prey played Ministry without knowing their name.

**The next day, at leisure**, in front of the statistics: “does my Banu Princes deck win
more since I changed the crypt?”, “how do I fare when my prey
plays vote?”, “do I play better at the Bar à Dés than at the
Villeurbanne club?”. The statistics are read on a phone as much as on a desktop.

Scope reminder: only **my** results are tracked, VP and Game Win (GW). No
opponents' score, tournament points, or place at the table.

## Vocabulary and rules to know

- Version of a deck. When I play a deck, the application freezes its list:
  if it has changed since the last game, it becomes the next version
  (v1, v2, v3…). A deck never played has no version. A game entered
  offline only has its version at synchronisation (“list frozen at
  synchronisation” («liste figée à la synchronisation»)).
- One version per tournament. In a tournament, the list frozen at the first
  game played with a deck applies to all the other games of the tournament with
  that deck, final included: a deck does not change during a tournament. A
  change made between two rounds only counts from the next tournament.
- **Archetypes**: six, for the whole application, only one per deck and
  optional: **Bleed, Vote, Wall, Toolbox, Rush, Combo**, written thus, in
  English. They replace the “Archetype” («Archétype») text field of my own decks.
- **Main clan**: for an opposing deck, it is chosen from the list of the
  game's clans, with its glyph. For my decks, it is not entered: it is the
  most represented clan of the crypt.
- Positions at the table. Play goes in seat order: my prey
  is the player seated after me, my predator the one seated before (seat 1 has
  the last seat as predator). These are those of the start of the game, and they are
  the two decks that matter most. Further: my **grand prey** is
  two seats after me, my **grand predator** two seats before. With five, my
  four opponents are exactly these four positions; with four, the player
  opposite is both grand prey and grand predator; with three or fewer,
  there is no grand position. The seat is optional: a game without
  my seat does not count in the analysis by position, and the screen says how many
  games are in that case. If I know my seat but nothing is
  entered for the targeted seat, the opponent at that position is “unknown”, which
  remains a displayed group.
- **Unnamed opponent**: a table row can carry a seat and a
  deck without a player name. It displays as “Unnamed player” («Joueur non nommé»).
- **Never a percentage**, whatever the number of games. We write
  “6 GW out of 14 games” («6 GW sur 14 parties»), never “43%”. The average VP per game stays
  (“1.9 VP per game” («1,9 VP par partie»)). The number of games behind each figure always
  remains visible.

## Screens

### 1. Entering a game: the opponents' decks

Existing screen (`LOT7.md`, screens 13 and 14 mobile, d11 desktop). Under each
opponent of the “Opponents” («Adversaires») block, a “Their deck” («Son deck») sub-block, collapsed by
default, with three fields: **Main clan** («Clan principal», glyph selector),
**Archetype** (six chips, only one ticked, a second tap unticks),
**Deck name** («Nom du deck», free text, optional, “Ministry stealth bleed”). Collapsed,
the sub-block sums up what is entered (Ministry glyph · Bleed). The clan and
the archetype must be enterable with the thumb in two gestures: the name is the least
important of the three.

Added to this:

- an action **“Add an unnamed seat”** («Ajouter un siège sans nom») next to adding an
  opponent from the address book: it creates an “Unnamed player” row that waits for a
  seat or a deck;
- on an opponent who plays one of **my** lent decks (existing case), no
  “Their deck” sub-block: the deck is already known;
- when my seat and the number of players are known, a discreet help line
  names prey and predator (“Your prey: seat 4 · Your predator:
  seat 2” («Votre proie : siège 4 · Votre prédateur : siège 2»)), so the player knows which decks to note first.

Messages: a deck field on my row or on a lent deck is refused by
the server (pattern of the Lot 7 refusals, Synchronisation screen); a row without
a name that carries neither seat nor deck cannot be saved.

### 2. Game detail

Existing screen (`LOT7.md`, screen 16 mobile, detail panel of d10 on desktop). It gains:

- under my deck, **the version played** (“Banu Princes#1234 · v3”) with a
  link to the list of that version, and, for a game not yet
  synchronised, “list frozen at synchronisation”;
- for a tournament game, the mention of the game where the list was frozen
  (“tournament list, frozen at round 1” («liste du tournoi, figée à la ronde 1»));
- an action **“Freeze on the current list”** («Figer sur la liste actuelle»), as an explicit button among the
  others (no overflow menu), with a confirmation that says what it does.
  Two texts: in a casual game, “The game will be attached to the current list of
  Banu Princes. Useful if you entered the game after changing the
  deck.” («La partie sera rattachée à la liste actuelle de Banu Princes. Utile si vous avez saisi la partie après avoir modifié le deck.»); in a tournament, “The 3 games of the Open de Lyon played with Banu
  Princes (rounds 2 and 3, final) will be attached to its current list.” («Les 3 parties de l'Open de Lyon jouées avec Banu Princes (rondes 2 et 3, finale) seront rattachées à sa liste actuelle.»)
- in the table by seat, each opponent's deck (clan glyph,
  archetype, name), and each seat's position relative to mine
  (“prey”, “predator”, “grand prey”, “grand predator”), the first
  two more visible than the other two.

### 3. List of a deck version

Read-only, opened from a game's detail or from a deck's
results: deck name, version number, date of the first game played with
it, number of games, then the list in two tables, crypt and
library, **without quantities owned or proxies** (a version only keeps
card × quantity). Reuse `DeckTables` read-only (`DECKS.md`)
rather than a new table. Between two versions, showing what changed
would be useful (cards added, removed, quantities changed): to be offered if
it fits, otherwise leave for later.

### 4. Statistics (new screen)

Third segment of the Games tab selector: **“Games | Tournaments |
Statistics”** («Parties | Tournois | Bilan»), route `#/bilan`. No sixth tab.

At the top, **common filters**: period (from, to, with shortcuts “this
year”, “last 12 months”, “all”), game type (casual,
preliminary, final; several may be chosen), deck. Then a **summary**: games
played, GW, total VP, average VP per game.

Then five sections, one per axis, each as a table (mobile: stacked
rows; desktop: sortable table) with the same columns: games, GW,
total VP, average VP.

1. **By deck**, with the glyph of its main clan and its archetype, each
   deck expandable into its versions;
2. **By venue**;
3. **By month**, the most recent at the top;
4. **Against my prey / against my predator**: a selector for prey or
   predator, a second to group by archetype or by clan (glyph and
   name), then one row per group, “unknown” included; in the footer, “N games
   without a seat are not counted here”. Under the same axis, a section
   **collapsed by default**, “Further round the table” («Plus loin à la table»), repeats the same reading
   for grand prey and grand predator, with its own footnote
   (“games with three players or fewer have no grand position”):
   it must read as a complement, not on a par with prey and
   predator;
5. **By named opponent**: my results at the tables where they were.

For a tournament, the existing statistics of Lot 7 (rounds, final, standing) stay
in the tournament detail; the general statistics only add, in the summary,
“tournaments played” and “finals reached”.

On mobile, five stacked sections make a long page: propose a way
to move from one axis to another (anchor chips, collapsible sections, or other).
On desktop, the layout is free: for example filters and summary on the left,
axes on the right.

### 5. Results of a deck

A **“Results”** («Résultats») panel in the desktop preview of `#/decks` (under the
tables of `DECKS.md`) and in a deck's mobile detail: games, GW, average
VP, then one line per version. A “View in statistics” («Voir dans le bilan») link opens the
statistics filtered on that deck. A deck never played does not show the panel, or a
single line “Not played yet” («Pas encore joué»).

### 6. Tournament detail

Existing screen (`LOT7.md`, screen 19 mobile, detail of d12 on desktop). Two additions:

- for each deck played in the tournament, its version and the game where it was
  frozen (“Banu Princes · v2, frozen at round 2” («Banu Princes · v2, figée à la ronde 2»)), with a link to the
  list; in multi-deck, one line per deck;
- next to each deck, a legality pill **on the date of the tournament**
  (“Legal on 24 October” («Légal le 24 octobre»)), on the model of the desktop deckbuilder pill
  (`DECKS.md`), unavailable offline like all legality. Draw it so
  that it can be removed without touching the rest: it is the last step of the
  lot, detachable if it drags on.

### 7. Deck form: the archetype

Existing screen (“New deck” («Nouveau deck») sheet and deck editing, `MOBILE.md`
and `DESKTOP.md`). The “Archetype” text field becomes the six chips Bleed,
Vote, Wall, Toolbox, Rush, Combo, the same component as in an opponent's
deck (screen 1), one ticked or none.

## Demonstration data

To be taken as is so that the screenshots can be compared. It
extends that of `LOT7.md` (Open de Lyon, Bar à Dés).

- Decks: **Banu Princes** (Banu Haqim, Toolbox; v1 played in September, v2
  since 10 October) and **Toreador Mass Vote** (Toreador, Vote; v1).
- Venues: Bar à Dés (Lyon), Le Donjon (Villeurbanne).
- 14 games from September to November: 9 with Banu Princes (4 in v1, 5 in
  v2), 5 with Toreador Mass Vote; 6 casual, 7 preliminaries, 1 final;
  in total 6 GW and 26.5 VP. At the Open de Lyon (24 October, multi-deck),
  Toreador Mass Vote in round 1, Banu Princes v2 in rounds 2 and 3 and in
  the final, list frozen at round 2.
- Prey met: Ministry (4 times, Bleed), Tremere (3, Wall),
  Malkavian (2, Bleed), unknown prey (3); two games without my seat; one
  three-player game (no grand position).
- Predators met: Brujah (4, Rush), Ventrue (3, Vote), Nosferatu
  (2, Toolbox), unknown predator (3).
- Named opponents: Marc, Léa, Mikael; one Ministry “Unnamed player” at
  the Open de Lyon.

## States to draw

Statistics with no game at all; statistics whose filters leave no game;
prey / predator axis with no game with a seat; “Further round the
table” section with no game of four players or more; deck never played;
game pending synchronisation (version not yet frozen); list of a
version unavailable offline if it has never been read; loading.

## Outside the brief

Opponents' results and scores, tournament points, full standings
of a table or tournament, evolution curves over time, deck composition
statistics (disciplines, costs), import from Archon (Lot 9),
deck suggestions (Inventories lot), light mode.
