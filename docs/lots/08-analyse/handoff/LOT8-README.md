# Lot 8 handoff: analysis (Gurchon Hall)

> Filed here on 2026-11-29. The `.dc.html` prototypes, screenshots (`screenshots/`) and design system (`nocturne/`) it mentions are in [`docs/design/`](../../../design/README.md).

## Overview
Lot 8 of Gurchon Hall, the offline PWA for tracking *VtES* practice. It adds:
- a **Statistics** page («Bilan»), third segment of the Games tab (`#/bilan`);
- the **opponents' decks** in the entry of a game;
- the **deck version** played and the action “Freeze on the current list” («Figer sur la liste actuelle») in a game's detail;
- the **list of a version**, read-only, with its changes;
- a **Results** panel in decks;
- versions and **legality on the date** in a tournament's detail;
- the **archetype** as six chips in the deck form.

The source brief is `docs/lots/08-analyse/handoff/brief-claude-design.md` of the repository `Spigushe/gurchon-hall`.

`LOT8.md` (in this folder) is the screen-by-screen specification: exact French copy, sizes, colours, states. This README summarises and situates it. **In case of discrepancy, `LOT8.md` is authoritative.**

## About the Design Files
The `.dc.html` files in this folder are **design references in HTML**. They are prototypes showing the expected look and behaviour, not production code to copy. The task is to **recreate them in the existing front end** (React + TypeScript + Vite, `frontend/src/`), with its established patterns: `Sheet`, `BackRow`, `Pill`, `.seg`, `.row` rows, desktop table, master/detail, `DeckTables`, `features/search/glyphs.ts`, the offline Dexie database. The desktop threshold stays at 1024px.

To open the prototypes, serve the folder over HTTP (for example `npx serve .`): `lot8-data.js` is loaded by dynamic `import()` and does not load from `file://`.

## Fidelity
**High fidelity.** Colours, typography, spacing and copy are final, on the Nocturne tokens and **without any new token**. Templates follow the prototypes of Lots 5 to 7 and of the deck display.

The demonstration data is that of the brief: 14 games, 6 GW, 26.5 VP. The v1/v2 lists of Banu Princes and the tournament standings are invented for illustration.

## Screens / Views
Mobile 390 × 844 (direction 1b) and desktop 1440 × 900 (direction 3a). The full detail of each screen is in `LOT8.md`.

| Mobile | Desktop | Screen |
| --- | --- | --- |
| 1b-46, 1b-46b | d25 | Statistics: filters, summary, axes Deck / Venue / Month / Position / Opponents |
| 1b-47 | (filter bar of d25) | Filters: period, game type, deck |
| 1b-48, 1b-49 | d27 | Entry: “Their deck” («Son deck») sub-block, clan choice, unnamed seat, prey/predator help |
| 1b-50 | d28 | Game detail: version, freeze, table with decks and positions |
| 1b-51 | d29 | “Freeze” («Figer») confirmation: tournament text (mobile), casual game text (desktop) |
| 1b-52 | d30 | List of a version, read-only, with the changes since the previous one |
| 1b-53 | d31 | “Results” panel of a deck |
| 1b-54 | d32 | Tournament detail: versions and “Legal on 24 October” («Légal le 24 octobre») pill |
| 1b-55 | d33 | New deck: archetype as six chips |
| 1b-56 to 1b-58 | d34 | States |

### Statistics, the essentials
- Mobile, one axis at a time. Scrollable underlined tabs. Summary with a 2px accent rule: “6 GW out of 14 games” («6 GW sur 14 parties») in 22px heading, then “26.5 VP, 1.9 VP per game”, then “2 tournaments played · 1 final reached”.
- Mobile axis row. Clan glyph, name 16px heading, archetype label; on the right the average VP in 16px + “VP / game” («VP / partie») in 11px. Below, “5 GW out of 9 games · 20.5 VP” in 12px, then two 3px bars.
- Desktop, grid of axes. The filter bar is inline, with 32px chips. The grid has two columns; Deck and Position take the full width. Each table has the columns `Group · Games · GW · Total VP · Average VP` (`Groupe · Parties · GW · VP total · VP moyen`; `minmax(0,1fr) 44px 44px 54px 64px`, gap 8). The header is 30px and the rows 40px. A click on a row opens the **right-hand panel** (360px, `border-left`, pattern d10), which lists the group's games.

## Interactions & Behavior
- Percentages: never. We write “6 GW out of 14 games” and “1.9 VP per game” («1,9 VP par partie»), with a decimal comma.
- **Bars.** They are CSS, without a library. The GW bar represents GW / games, in `--color-accent`. The VP bar represents the average VP out of 5, in `--color-neutral-400`, capped at 100%. The track is `--color-neutral-800`.
- Row order. Alphabetical, with “unknown” always last. By month, the most recent is at the top. On desktop, a click on a header sorts the column; a second click reverses the sort; “unknown” stays last.
- **Deck.** The row expands into versions. A not yet synchronised game forms its own line “list frozen at synchronisation” («liste figée à la synchronisation»).
- **Position.**
  - Two exclusive choices: My prey / My predator («Ma proie / Mon prédateur»), and Archetype / Clan.
  - A footnote: “N games without a seat are not counted here.” («N parties sans siège ne sont pas comptées ici.»)
  - “Further round the table” («Plus loin à la table») is collapsed by default. It covers grand prey and grand predator, in a dimmed style. Games with 3 players or fewer are excluded from it, with a note.
- **Filters.**
  - Period: a single value, by default “Last 12 months” («12 derniers mois»).
  - Game type: several may be chosen; if none is ticked, all types count.
  - Deck: a single value.
  - If no game matches: “No game matches these filters.” («Aucune partie ne correspond à ces filtres.») + “Clear filters” («Effacer les filtres»).
- **Entry.**
  - The “Their deck” sub-block is collapsed by default. Collapsed, it sums up what is entered: glyph + “Clan · Archetype”, or “Optional” («Facultatif»).
  - Archetype: a single ticked chip; a second tap unticks it.
  - Clan: list of glyph + name, with “Recent” («Récents») at the top. On desktop, it is a drop-down menu.
  - A lent deck has no sub-block.
  - “Add an unnamed seat” («Ajouter un siège sans nom») creates an “Unnamed player” («Joueur non nommé») row. If this row has neither seat nor deck, an error message is shown (`role="alert"`).
  - Position help: prey = (seat mod n) + 1; predator = previous seat.
- **Freeze.** It is an explicit button, not a menu. The confirmation explains its effect and states whether the list will become a new version. It does not appear while the game is waiting for synchronisation.
- Legality on the date. Pill `.tag.tag-accent` “Legal on 24 October”. Offline, `.tag.tag-neutral` “Legality offline” («Légalité hors ligne»). It is an isolated element, which can be removed without touching the rest.

## State Management
- **Filters** `{ period: 'year' | '12m' | 'all', types: string[], deck: 'all' | key }`.
- **Statistics.** They are computed **on the device**, from the filtered local games (Dexie). `lot8-data.js` gives a reference implementation:
  - `agg(list)`: games, GW, total VP, average VP;
  - `axes(list)`: grouping by deck (with its versions), venue, month and named opponent;
  - `groupPos(list, 'prey' | 'pred' | 'gprey' | 'gpred', 'arch' | 'clan')`: grouping by position, with the counts `noSeat` (games without a seat) and `noGrand` (games without a grand position);
  - `summary(list)`: tournaments played, finals reached.
- Interface state.
  - Mobile: current axis.
  - Desktop: sort per axis and selected row.
  - Common: position, grouping, “Further” open or closed, expanded decks.
- **Entry.** Per opponent: `{ clan?, archetype?, deckName? }`. The server refuses a deck on my row or on a lent deck (pattern of the Lot 7 refusals).
- **Versions.** A frozen list applies to the whole tournament. “Freeze” attaches all the games of this deck in the tournament.

## Design Tokens
They come from `nocturne/styles.css`, with no addition.
- **Colours.**
  - `--color-bg` #161826, `--color-surface` #232532, `--color-text` #e9e9ed, `--color-accent` #9184d9, `--color-divider` = #e9e9ed at 16%.
  - Neutrals: 200 #e4e7f5, 300 #cfd3e5, 400 #b2b6ca, 500 #9397ab, 600 #75798c, 800 #3f424d, 900 #292b31.
  - Accent: 100 #f5f4ff, 200 #e7e5fe, 300 #d2cefd, 700 #5d5294, 800 #423a6a, 900 #2b2741.
- **Typography.**
  - Inter, headings at weight 500.
  - Screen titles: 30px on mobile, 26–30px on desktop.
  - Body: 14–16px.
  - Meta: 12–13px.
  - Kicker: 11px in capitals, `letter-spacing: .16em`.
  - Figures: `font-variant-numeric: tabular-nums`.
- **Radii.** `--radius-sm` 4px, `--radius-md` 8px, `--radius-lg` 14px. Labels use `calc(var(--radius-md) * .75)`.
- **Shadows.**
  - `--shadow-sm`: `0 0 0 1px #3f424d`.
  - `--shadow-md`: `0 0 0 1px #595d6c, 0 6px 18px rgba(0,0,0,.55)`.
  - `--shadow-lg`: `0 0 0 1px #9397ab, 0 16px 40px rgba(0,0,0,.65)`.
- Touch targets. 44px minimum on mobile; 32–34px chips on desktop.

## Assets
- **Icons.** Phosphor 2.1.1 (regular and fill). Used here: `funnel-simple`, `caret-*`, `clock-countdown`, `push-pin`, `user-plus`, `plus`, `hand-arrow-up`, `arrows-clockwise`, `check-circle`, `address-book`, `trash`, `pencil-simple`, `users-three`.
- **Glyphs.** krcg fonts `vtes-clans.otf` (“VtesClans”) and `ankha2.otf` (“Ankha”). The application already serves them; reuse `features/search/glyphs.ts`.
- Check to be made. In the prototypes, Obfuscate (`o`) and Banu Haqim (`n`) display as an empty square. These are the glyph codes of the Decks prototype: check them against the table of `glyphs.ts`.
- **Images.** None.

## Files
- `Gurchon Hall Bilan.dc.html`: mobile prototype, screens 1b-46 to 1b-58. The statistics, filters, entry, clan choice, list of a version and deck form are interactive.
- `Gurchon Hall Bilan Bureau.dc.html`: desktop prototype, d25 and d27 to d34. The statistics (filters, sorting, selection), entry, version tab and deck form are interactive.
- `lot8-data.js`: demonstration data and reference calculations for the statistics.
- `LOT8.md`: screen-by-screen specification (authoritative).
- `TabBar.dc.html`, `TopBar.dc.html`, `DeckTables.dc.html`: existing shared components, imported by the prototypes.
- `support.js`: runtime engine of the prototypes, not to be modified.
- `nocturne/styles.css`: Nocturne tokens and classes.
- `screenshots/1b-*.png`: 390px at scale 2.
- `screenshots/desktop/d*.png`: 1440px at scale 1.
