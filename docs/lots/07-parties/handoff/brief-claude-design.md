# Claude Design brief: Lot 7, games and tournaments

> Filed here on 2026-11-29. The `.dc.html` prototypes, the screenshots (`screenshots/`) and the design system (`nocturne/`) it cites are in [`docs/design/`](../../../design/README.md).

To be passed to Claude Design with the `docs/design/` folder (`nocturne/`
tokens, prototypes `Gurchon Hall.dc.html` and `Gurchon Hall Bureau.dc.html`,
screenshots `screenshots/`). Decision P3 of the plan `docs/lots/07-parties/plan.md`: the
Lot 7 screens wait for this handoff before being implemented.

## The product, in two sentences

Gurchon Hall is a personal PWA for tracking one's play of *Vampire: The
Eternal Struggle*: card collection, decks, and from this lot on,
games and tournaments. The application works offline and synchronises
when the network returns; that is the heart of the project.

## What is expected

The same kind of deliverable as for Lots 5 and 5bis:

- a **mobile** section (390 × 844, direction “1b”) and a **desktop**
  section (1440 × 900, direction “3a”, above 1024 px), in the
  existing Nocturne design system, with no new token unless necessary;
- one `.dc.html` prototype per layout, or a page added to the existing
  prototypes;
- screenshots, named following the existing ones (`1b-12-…`, `d0…`);
- a handoff text (`MOBILE.md`, `DESKTOP.md` completed, or a `LOT7.md`)
  describing each screen, its states and its French copy.

Constraints carried over from what exists: dark-only application, Inter
font, Phosphor icons, copy in French, existing components
reused as much as possible (`Sheet`, `Stepper`, `Switch`, `Pill`,
chips, floating action pill, collection lists, desktop table,
master/detail layout of Decks).

## The moment of use to get right

A tournament evening, at the club, between two rounds. The phone is held in one
hand, the bar's Wi-Fi drops every other time. The game that has just
ended must be noted in under a minute, with the thumb: my deck, my points, whether I
won, and possibly who was at the table. Everything that can be guessed
must be (time, venue, tournament, next round, deck already played).

Tracking is done **from the player's point of view only**, with just two
results: my VP and my Game Win (GW). We never enter an
opponent's score, nor my place at the table, nor tournament points (TP), nor the
full standings of a table or a tournament.

## Navigation

- Mobile: a **fifth “Games” tab** in the bottom bar, between
  Decks and Search (Search stays disabled). All five must fit at
  390 px, labels included.
- Desktop: a “Games” tab in the top bar.
- The Games screen opens on a **“Games | Tournaments”** selector.
- Opponents and venues are managed in a secondary screen, the
  **Address book**, opened from the Games screen (no tab).

## Screens

### 1. Game list

One line per game, most recent at the top: date and time, venue, deck
played, my VP and the Game Win (“2.5 VP · GW”), tournament and round
(“Open de Lyon · round 2”, “Final”, or “Casual”). A game entered
offline and not yet synchronised carries the “pending” badge already
used for decks. Main action: “New game”. Filters:
tournament or casual, deck, venue. Desktop: sortable table and detail on the right.

### 2. Game entry (creation and editing)

The most important screen. Fields, in order:

| Field | Default value | Note |
| --- | --- | --- |
| Date and time | now | |
| Venue | last used | choose, or create by typing a name |
| Tournament | none (casual) | pre-filled from a tournament |
| Round | next round | numbered preliminary, or “Final” |
| Number of players | 5 | chips 4 / 5 / other |
| My deck | last played | active decks first; in a mono-deck tournament, imposed with a warning if it differs; in the final of a multi-deck tournament, only the decks admitted by the organiser's rule are offered |
| My seat | empty | 1 to number of players |
| My VP | 0 | in steps of 0.5 |
| Game Win | no | switch, ticks itself when it is certain (see below) |
| Opponents | none | optional block, collapsed by default: names (choose or create), each with a seat and, if they play one of my decks on loan, that deck; no score |
| Notes | empty | |

The Game Win is declared. It is certain when my VP exceed half of what
the table can hand out and are at least 2 (2.5 VP at four as at
five, 3.5 VP at six; threshold corrected on 2026-11-02, it gave 3 VP at five):
the switch then ticks itself, even before synchronisation, and
the server will refuse to have it unticked. In the other cases (2 VP at five, for example), it is
for the player to say whether they won.

Error messages to plan for (coming from the server, shown afterwards on
the Sync screen, or live when it can be checked locally):
VP that are not multiples of 0.5 or exceed the number of players,
Game Win with fewer than 2 VP, Game Win unticked when it is certain, different
deck in a mono-deck tournament, final deck not admitted (“the ‘best
deck’ rule imposes Banu Princes”), deleted deck, round already entered.

### 3. Game detail

My results at the top (VP, GW), the context (tournament, round, venue,
date), then the table by seat: “Me”, the named opponents and, where
relevant, the deck I lent them. No opponent score. Actions as explicit buttons, as in the deck
detail: “Edit”, “Edit the table”, “Delete” (with
confirmation). No overflow menu.

### 4. Tournament list

Name, dates, venue, mono or multi-deck, my standing (“3rd / 27”), my preliminary
record (“2 GW · 7.5 VP”), “pending” badge.
Action: “New tournament”.

### 5. Creating or editing a tournament

Sheet, in order:

| Field | Default value | Note |
| --- | --- | --- |
| Name | empty | |
| Dates | today | end optional |
| Venue | last used | |
| Level | Standard tournament | or National championship, Grand Prix, Continental championship |
| Decks | Mono-deck | Multi-deck disabled, with an explanatory sentence, at the three levels that forbid it |
| Final deck | Not yet announced | multi-deck only: “Best deck” or “Free choice” |
| Format | Constructed | Draft, Other |
| Planned rounds | empty | |
| Number of players | empty | asked here, but optional: often unknown on arrival; can be corrected at any time |
| Notes | empty | |

A short sentence under “Final deck” helps with the choice: “Best deck: the
deck of your best round. Free choice: any deck played in the
preliminaries.”

### 6. Tournament detail

At the top, my record in the order of the official standings: GW then VP from the
preliminaries, then my VP and my GW in the final. Next, the tournament deck if it is
mono-deck, or, in multi-deck, the decks admitted for the final. Then my rounds
in order, the final apart, and two actions: “Add round N”, which
opens the entry screen pre-filled, and “Enter the final”. At the end of the tournament,
entry of my final standing, with the number of players if still missing.
Deletion is refused as long as the tournament
contains games: plan for the message.

### 7. Address book (opponents and venues)

Two simple lists. Rename, delete. The “Me” player appears at the top,
renamable but not deletable. A refused deletion (player or venue already
used) shows its reason.

### 8. Workshop

A “New game” shortcut next to the existing shortcuts, on mobile
and on desktop, and a “Current tournament” card when a tournament started
less than two days ago with no final standing: its name, my last round,
an “Enter round N” button. At the club, the application opens on the Workshop:
the next round must be one gesture away there. No statistics.

## States to draw

Empty list (no game, no tournament), loading, game or tournament
not found, offline entry (existing banner or badge), refused
operation pointing to the Sync screen (existing pattern).

## Outside the brief

Statistics and charts (Lot 8), full standings of a table or a
tournament, opponents' scores and performances, place at the table and tournament
points (we only track our own VP and GW), decks belonging to opponents, Search screen, light mode.
