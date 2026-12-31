# Lot 7 handoff: games and tournaments

> Filed here on 2026-11-29. The `.dc.html` prototypes, the screenshots (`screenshots/`) and the design system (`nocturne/`) it cites are in [`docs/design/`](../../../design/README.md).

Complements `MOBILE.md` (direction 1b) and `DESKTOP.md` (direction 3a). Same Nocturne tokens,
**no new token**, same components (`Sheet`, `SheetHeader`, `SheetFooter`, `BackRow`,
`Stepper`, `Switch`, `Pill`, language chips, `.row` lines, desktop table, Decks
master/detail). `docs/lots/07-parties/plan.md` is authoritative for data and rules; this document
sets the form and the copy.

Files:

- `Gurchon Hall Parties.dc.html`: mobile, screens 12 to 25 (390 × 844). Screen 13 is
  interactive (players, seat, VP, Game Win).
- `Gurchon Hall Parties Bureau.dc.html`: desktop, screens d10 to d16 (1440 × 900).
- `TabBar.dc.html`: five-entry mobile tab bar (new reference template).
- `TopBar.dc.html`: gains the “Games” tab (`G P`), between Decks and Sync.
- Screenshots: `screenshots/1b-12-…` to `1b-25-…`, `screenshots/desktop/d10-…` to `d16-…`.

Demonstration data: Saturday 24 October, Open de Lyon (standard tournament, multi-deck,
“best deck” rule, number of players unknown), at the Bar à Dés. Round 1 Toreador Mass Vote
1.5 VP; round 2 Banu Princes 3 VP · GW; round 3 Banu Princes 3 VP · GW (entered offline).

## Navigation

- **Mobile**: five-column tab bar `repeat(5, minmax(0,1fr))`, padding `10px 6px 26px`
  (instead of `10px 14px`), otherwise unchanged: Workshop, Collection, Decks, **Games**
  (`ph-trophy`, routes `#/parties`, `#/parties/<clé>`, `#/tournois…`, `#/carnet`), Search
  (disabled, 45%). “Collection” at 11 px fits in 78 px. `data-testid="nav-games"`.
- **Desktop**: “Games” tab, kbd `G P`, between Decks and Sync
  (`topnav-games`). Same active rule as Decks/Deck: active on all game,
  tournament and address book routes.
- **Games | Tournaments selector**: mobile, full-width segmented control, height 42 px,
  `border:1px solid --color-divider`, `radius-md`; active option `--color-accent`, heading
  font, `box-shadow: inset 0 0 0 1px var(--color-accent)` (Nocturne `.seg` pattern).
  Desktop: underlined tabs with counters (“Games · 14”, “Tournaments · 3”), like the
  Collection. The selector changes route (`#/parties` ↔ `#/tournois`), not a mere state.
- **Address book**: “Address book” button (`ph-address-book`) at the head of the Games screen,
  44 px high on mobile, 36 px secondary button on desktop. Back through `BackRow` “Games”.

## Mobile screens

### 12 · Games: list (`#/parties`)
Title “Games” 30 px + “14 games · local read”. Selector. Row of underlined
tabs `All` / `Tournament` / `Casual` + on the right “Deck, venue” (`ph-funnel-simple`)
which opens a filter sheet (deck, venue; simple checklists). Games grouped by
day (11 px kicker “Saturday 24 October”), most recent at the top. Line (`padding:16px 0`,
top rule): deck 17 px heading; meta 12 px `--color-neutral-500`
“Open de Lyon · round 2 · 16:35 · Le Bar à Dés” (or “Casual · 20:30 · Chez Marc”,
“Final”); on the right the result, 15 px tabular heading, “3 VP” followed by “· GW” in
`--color-accent-200`. Pending: `ph-clock-countdown` line “Waiting for
sync” `--color-accent-300` (Decks pattern). Floating pill
“New game”. Tap on a line → 16.

### 13 · New game: entry (full-screen `Sheet`, no tab bar)
Kicker = context (“Open de Lyon · round 3” or “Casual”), title 26 px, `ph-x`.
Field order, as in the brief:

1. **Guessed context**, 2 × 2 grid of compact underlined fields (label 12 px, value
   15 px, `min-height:44px`): When (“Today, 21:42”), Venue (last used),
   Tournament (none → “Casual”), Round (next round; “Final” possible; hidden for
   casual). A tap opens the matching picker (15 for the venue).
2. **Players at the table**: 44 px chips `4` / `5` (default) / `Other`; “Other” opens a
   2–6 list and the chip then shows “6 players”.
3. **My deck**: underlined line + “Change” `--color-accent-300`; 12 px help
   “Last played · round 2”. Picker list: active decks first, then drafts,
   archived last. In mono-deck: tournament deck imposed, warning if it is
   changed (25). In a multi-deck final: only the admitted decks (14).
4. **My seat**: square 44 × 44 chips from 1 to *n*, none preselected; tapping again deselects.
5. **My VP**: 48 px `Stepper` in steps of 0.5, 30 px tabular value with a comma
   (“2,5”), help “steps of 0.5”; `+` disabled at *n*.
6. **Game Win**: 46 × 28 `Switch` in a ruled row. Dynamic help:
   - certain (VP > *n*/2 and ≥ 2) → ticked automatically, 14 px `ph-lock-simple` icon
     `--color-accent-300`, “Ticked automatically: 3 VP with 5 players, you are alone in the lead.”;
     trying to untick it keeps the switch and replaces the help with “Certain
     victory: the server will refuse a game without a Game Win.”;
   - uncertain with ≥ 2 VP → “It is up to you to say: 2 VP with 5 is not enough to know.”;
   - fewer than 2 VP → “Possible from 2 VP.”; ticked anyway → error
     “A Game Win requires at least 2 VP.” (`role="alert"`).
   The rule is `certainGameWin` (A14); the client suggests, it does not block sending.
7. **Opponents**: collapsed row “Opponents · Optional · none named” + `ph-caret-down`
   (expanded: 14).
8. **Notes**: textarea of the “Edit an entry” pattern, below the fold.

Floating foot: pill “Save the game” + 12 px “Saved on this device,
sent when there is next a network”, on a fade `linear-gradient(transparent, --color-bg 24px)`.
After saving: back to the list (or to the originating tournament), where the line appears
at once with its “pending” badge. Editing: same screen, title “Edit the
game”, pill “Save”.

### 14 · Entry: multi-deck final, opponents expanded
My deck becomes a list of admitted decks (selected line: background `--color-accent-900`,
accent border, `ph-fill ph-check-circle`, meta “Best round: round 2 · GW · 3 VP”),
help “Only deck admitted by this tournament's “best deck” rule.” With free choice:
“Decks played in the preliminaries”. VP and seat side by side when space is short.
**Opponents** block expanded (`ph-caret-up`): one line per opponent, 44 px seat square
(tap = choose the seat), name 15 px, sub-line “Lend one of my decks” in
`--color-accent-300` or `ph-hand-arrow-up` “Plays my Nosferatu Rush”; a 44 px `ph-x` removes the
line. Active underlined field `ph-user-plus` to add: suggestions from the address book, then
“Add “So” to the address book”. Never an opponent score. Pill “Save the final”.

### 15 · Choose or create a venue (same pattern for an opponent)
Sheet, kicker “New game”, title “Venue”. Active underlined search; results
(selected one in `--color-accent-200` + tick; meta “Lyon · last used”); last line
`ph-plus` “Create the venue “Le Bar””. Discreet quote: “A venue created here waits for the
network like everything else. If it already exists under the same name, the server merges them.” (P5).
“Recent” section. Tap = choose and close.

### 16 · Game detail (`#/parties/<clé>`)
`BackRow` “Games”. Kicker “Open de Lyon · round 2” (or “Casual”), title 30 px
“3 VP · Game Win” (“· Game Win” in `--color-accent-200`; without GW: “2 VP”). List of
facts (deck pattern): My deck, Tournament, Venue, Date. Kicker “Table · 5 players” then one
line per seat: number 15 px heading `--color-neutral-500` (mine in accent-300), name,
optional sub-line “with my Nosferatu Rush, on loan”; my seat = “Me” + my deck;
seat without a name = “not named”. Actions as 44 px pills, no overflow menu:
“Edit” (accent), “Edit the table” (divider, opens 14 at the opponents block),
“Delete” (accent-300 text, confirmation 25).

### 17 · Tournaments: list (`#/tournois`)
Same header, selector on “Tournaments”. Line `padding:18px 0`: name 18 px; meta 12 px
“24 Oct. · Le Bar à Dés · multi-deck”; record 13 px `--color-neutral-300`
“2 GW · 7.5 VP · 3 rounds” (+ “· finalist”); on the right the standing “3rd” 16 px +
“/ 27” 12 px, or “in progress” `--color-accent-300` as long as it has not been entered;
pending badge. Pill “New tournament”.

### 18 · New tournament: sheet
Order: Name (underlined), Start / End (optional) in two columns, Venue (+ Change), Level
(wrapping chips: Standard tournament, National championship, Grand Prix,
Continental championship), Decks (segmented Mono-deck | Multi-deck), Final deck (multi
only: Not yet announced / Best deck / Free choice + the brief's help sentence),
Format (Constructed / Draft / Other), then below the fold Planned rounds and Number of players
(48 px `Stepper`, empty by default, help “often unknown on arrival; can be corrected at any
time”), Notes. Pill “Create the tournament”. Multi-deck disabled: see 25.

### 19 · Tournament detail: in progress (`#/tournois/<clé>`)
`BackRow` “Tournaments”. Kicker “Standard tournament · multi-deck”, title, meta
“Saturday 24 October · Le Bar à Dés · constructed”. **Record** in the order of the official
standings (row of figures as in the Workshop, 30 px): GW, preliminary VP | rule | final
(“—” as long as it has not been played). Provisional record: `ph-clock-countdown` line
“Provisional record: round 3 is waiting for the network”. **Final deck** in a block with an
accent rule: mono → “Tournament deck: Banu Princes”; multi → “In the final: Banu Princes”
+ ““Best deck” rule: the deck of your best round, here round 2.” (free choice:
“In the final: one deck among Banu Princes, Toreador Mass Vote”; rule not announced: nothing).
**My rounds**: lines “Round N” + “deck · time”, result on the right; the final apart
(10 px margin) “not played yet”. Pills: “Add round N” (accent) +
“Enter the final” (surface), which open 13 pre-filled. “Add round” disappears when
`round_count` is reached; “Enter the final” when the final exists. “Edit” and
“Delete the tournament” as pills under the list (not in the screenshot).

### 20 · End of tournament: final standing
Record completed: “2 VP in the final · no GW”. Final line. “Final standing” section:
“My place” (24 px underlined field, suffix “e”) “out of” “Players”. If the number of
players is missing, it is asked here with the help “The number of players had not been entered:
fill it in at the same time.”; finalist: “your place is from 1 to 5”; GW in the final:
place 1 pre-filled. Pill “Save the standing”.

### 21 · Address book (`#/carnet`)
`BackRow` “Games”, title “Address book”, meta “Names are created while entering a
game”. Segmented “Opponents · 9 | Venues · 5”. “Me” at the top: name + `Me` label
(`--color-accent-900` / `--color-accent-200`), “Renamable, never deleted”, only
`ph-pencil-simple`. Other lines: name 17 px, “at 4 tables” (venues: “7 games · 1 tournament”),
44 px `ph-pencil-simple` and `ph-trash`. Rename = underlined field in place + “OK”.
Deletion refused: message with an accent rule under the line, `role="alert"`:
“Marc F. appears at 6 tables: remove them from these games first to delete them.” /
“Le Bar à Dés is used by 7 games and 1 tournament: it cannot be deleted.”
Deletion allowed: two-step confirmation (25).

### 22 · Workshop
After the title, and only if a tournament started less than two days ago with no
final standing: kicker “Current tournament”, name 22 px, “Last round: round 2 ·
Banu Princes · 3 VP · GW”, full-width pill “Enter round 3” (or “Enter the
final” if the planned rounds are reached). Then the “New game” shortcut
(44 px divider pill, `ph-trophy`): the only mobile shortcut. Figures, sync alert and
“In progress” unchanged below. No statistics.

### 23 · Sync: refused games
Pattern unchanged (MOBILE.md § 8). Operation labels: “Game of 24/10, round 2 — Open
de Lyon”, “Game of 24/10, final — …”, “Tournament “Open de Lyon””, “Venue “Le Bar””.
Reasons (13 px `--color-accent-200`, prefixed with the `REJECTION_LABELS`):

- “Invalid data: VP go in half points.”
- “Invalid data: at most 5 VP with five players.”
- “Invalid data: a Game Win requires at least 2 VP.”
- “Invalid data: 2.5 VP with five players, the Game Win is certain.” (threshold corrected
  on 2026-11-02: 2.5 VP is enough at five, see A4 of `docs/lots/07-parties/plan.md`)
- “Conflict: mono-deck tournament, your rounds are played with Banu Princes.”
- “Conflict: the “best deck” rule imposes Banu Princes, the final was entered with
  Toreador Mass Vote.”
- “Conflict: this deck has been deleted.”
- “Conflict: round 2 is already entered for this tournament (on another device?).”

“Fix and resend” opens entry screen 13 pre-filled from the refused operation. A cascading
cause (venue or tournament refused) is shown first, its consequences below.

### 24 · States
Same template as 1b-11: “No games” + “Record your first game: your deck and
your VP are enough.” + pill “New game”; “No tournaments” + “Create the tournament when you
arrive: the rounds then attach to it.” + “New tournament”; loading (existing
skeleton); “Game not found” / “Tournament not found” + “It may have been
deleted from another device.” + “Back to games →”. Filter with no result:
“No game matches these filters.” Offline: no banner of its own, the “pending”
badge and the Workshop alert are enough.

### 25 · Messages that can be checked on the spot
Under the field concerned, 13 px `--color-accent-200`, `role="alert"`:
- mono-deck: “Mono-deck tournament: your rounds were played with Banu Princes. The server
  will refuse another deck.” + link “Go back to Banu Princes”;
- multi-deck at a level that forbids it: option greyed to 45%, 12 px help “The VEKN rules
  forbid multi-deck in a national championship, a Grand Prix and a continental
  championship.” (choosing one of these levels switches to mono and hides “Final deck”);
- VP beyond the table (after lowering the number of players): “At most 4 VP with four
  players.”;
- deleting a game: “Delete this game? Its table goes with it.” +
  “Confirm deletion” / “Keep”;
- deleting a non-empty tournament: “This tournament contains 4 games: delete them or
  detach them from the tournament first.”

## Desktop (≥ 1024 px)

- **d10 · Games**: grid `minmax(0,1fr) / 400px`, gap 48. Left: title, buttons
  “Address book” and “New game” `N`; tabs Games · 14 / Tournaments · 3 with, on the right,
  three text selectors “Type: all ⌄”, “Deck: all ⌄”, “Venue: all ⌄”. Table
  `118px · My deck 1.2fr · Tournament · round 1.4fr · Venue 1fr · Result 84px`, header 34 px,
  rows 42 px, sort by header (Date descending by default), selected row
  `--color-accent-900` + 2 px accent rule. Right (`border-left`): detail 16 in dense
  version, buttons “Edit” `E`, “Edit the table” `T`, “Delete”.
- **d11 · New game**: `Sheet` as a 460 px side panel. Same fields as 13, 40 px framed
  inputs; 34 px chips; 36 px stepper “+ / − on the keyboard, steps of 0.5”; 40 × 24 switch;
  collapsible “Opponents” (“Name the table ⌄”); `SheetFooter` “Cancel” /
  “Save the game” `⌘↵`.
- **d12 · Tournaments**: master/detail `380px / 1fr` (d04 pattern). Item: name + standing or
  “in progress”, meta, record. Detail: buttons “Add round 4” `R`, “Enter the final”
  `F`, “Edit”; four 26 px figures (preliminary GW and VP, final VP and GW);
  final deck block; table of rounds `Round · My deck · Time · Table · Result`, final
  apart; “Final standing” in one line: “My place [ ] out of [ ] players” + “Save”
  (disabled until the tournament is over, no rule imposes it, it is a marker).
- **d13 · New tournament**: side panel, Start / End / Venue on one line, Format /
  Rounds / Players on one line.
- **d14 · Address book**: two columns Opponents | Venues, 44–52 px rows, text actions
  “Rename” / “Delete”; renaming in place (`↵` / `Esc`).
- **d15 · Workshop**: “Current tournament” block between the figures and “In progress”, between
  two rules, button “Enter round 3” `↵`. Shortcuts: “New game” first (accent,
  `ph-trophy`), then the three existing ones.
- **d16 · States**: empty, loading (table skeleton), not found.

Shortcuts added: `G P` (Games), `N` (new game / new tournament depending on the tab),
`E` / `T` (game detail), `R` / `F` (tournament detail). Inactive inside a field.

## Repo

| Screen | Files |
| --- | --- |
| Tab bar, top bar | `frontend/src/App.tsx`, `index.css` (`.tabbar` goes to 5 columns) |
| Games, Tournaments | new `features/games/GamesPage.tsx`, `TournamentsPage.tsx` |
| Entry, game detail | `features/games/GameForm.tsx`, `GameDetailPage.tsx` |
| Tournament | `features/games/TournamentForm.tsx`, `TournamentDetailPage.tsx` |
| Address book | `features/games/NotebookPage.tsx` |
| Workshop | `features/home/HomePage.tsx` |
| Sync | `features/sync/*` (labels and corrections, `useOperationLabels.ts`, `correctable.ts`) |
