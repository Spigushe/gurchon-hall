# Tournament report handoff: A4 printing

> Filed here on 2026-11-29. The `.dc.html` prototypes, the screenshots (`screenshots/`) and the design system (`nocturne/`) it quotes are in [`docs/design/`](../../../design/README.md).

Completes the brief [`brief-claude-design.md`](brief-claude-design.md),
which is authoritative for the game and data rules; this document fixes the form and the copy of
the **printed page** of the report (tournament report lot, v1.3). According to decision
P12 quoted by the brief, the PDF comes out of the browser's printing (“Save as
PDF” of Chrome Android and Chrome Windows): no PDF is made by the server, which
replaces point 2 of decision V7 (`docs/roadmap.md`). The screens of the
report are made with the components in place and are not covered here.

> The plan `docs/lots/13b-compte-rendu/plan.md`, where the brief places P12, is not yet in the
> repository (checked on `48cd1a4`).

Files:

- `Gurchon Hall Compte-rendu Impression.dc.html`: the eight A4 pages of the two examples of the brief
  (single-deck, 4 pages; multi-deck printed as an unsynced preview, 4 pages), on a grey
  screen background.
- `compte-rendu-print.css`: complete print sheet (`@page`, footer, breaks, sizes,
  rules, glyphs in black).
- `frontend/src/assets/icons/master.svg`: the icon of the Master type (see “Master glyph”).

Variant adopted: **template A “Sheet”**, dense, close to a tournament export. Template B
“Chronicle” (12 pt body, burgundy accent, lists one after another) was ruled out.

## Common rules

- White paper, black ink. Text `#111111`, secondary `#333333`, labels `#444444`,
  nothing lighter. No accent colour. A single background tint, the grey `#ececec` of
  my row in a table, which doubles the bold and never carries the information alone.
- **Inter font**, tabular figures everywhere (`font-variant-numeric: tabular-nums`).
- **Rules**: 3 px under a result and a list title, 2 px at the head of a round, 1 px `#111111`
  under table headers, 1 px `#9a9a9a` between rows. Nothing under 1 px.
- Never a percentage. “2 GW · 6,5 VP” “in 3 rounds” [« en 3 rondes »].
- **Never the others' scores**: neither their VP, nor their points, nor their place. No column
  for them.
- **“no GW” [« pas de GW »] is written nowhere**: a round without GW shows only its VP
  (“1 VP”), a round with GW “3 VP · GW”.
- **Missing data disappears** with its label: no dash, no “unknown”, no empty cell.
  Only exception, the seat “–” of “Me” [« Moi »] when my seat has not been entered (see Rounds).
- **Numbers**: decimal comma (“6,5 VP”, “0,5 VP”); ordinals “1st”, “2nd”, “3rd” [« 1er », « 2e », « 3e »].
- **Dates**: one day, “Saturday 14 November 2026” [« Samedi 14 novembre 2026 »]; two days of the same month, “From 5 to
  6 December 2026” [« Du 5 au 6 décembre 2026 »]; of different months, “From 30 November to 1 December 2026” [« Du 30 novembre au 1er décembre 2026 »]; of different
  years, “From 31 December 2026 to 1 January 2027” [« Du 31 décembre 2026 au 1er janvier 2027 »]. The 1st of the month is written “1er” in French.

## Page

- **A4 portrait**, `@page` margins 14 mm at the top, 15 mm on the sides, 18 mm at the bottom.
  Usable area ≈ 680 px wide.
- **Footer, in the bottom margin, on each page**: 1 px rule across the whole width, then on the
  left “Report of Coupe de Lutèce · version 2 of 24 November 2026 ·
  gurchon.spigushe.com”, on the right “Page 1 / 4”. 12 px `#333333`. It carries everything that
  matters, since the user can turn off the browser's headers and footers.
- **Status banner, in the top margin, on each page**, only for a preview or an
  earlier version (see “States”). 2 px frame, 12 px. Top margin raised to 24 mm. The
  prototype draws it at the head of the text area; in production, it is a margin box.
- The text of the footer and banner varies: the component writes its own `@page` rule (instructions
  at the end of `compte-rendu-print.css`).

## Blocks, in order

### 1 · Header

- Kicker, 11 px label in capitals `.08em` `#444444`:
  **“V:TES · Tournament report · Gurchon Hall”** [« V:TES · Compte-rendu de tournoi · Gurchon Hall »].
- Tournament name, 30 px, weight 800, line height 1.15.
- One line per deck played, 16 px weight 500:
  - single-deck: “Guns and shit (mostly guns) — Rush”;
  - multi-deck: “Guns and shit (mostly guns) — Rush · rounds 1 and 3”, “Brujah Trophy
    Hunter · round 2”. Rounds are written “round 2”, “rounds 1 and 3”, “rounds 1, 2
    and 3” [« ronde 2 », « rondes 1 et 3 », « rondes 1, 2 et 3 »], and “final” [« finale »] is added after a comma (“rounds 2 and 3, final”).
  - without archetype, the dash and the archetype disappear (“Brujah Trophy Hunter · round 2”).
- Fact grid, three columns (24 px gutter, 12 px between rows), each fact =
  label + 14 px value. In this order, those that exist:

  | Label | Value | Absent if |
  | --- | --- | --- |
  | Date / Dates | “Saturday 14 November 2026” or “From 5 to 6 December 2026” | never |
  | Venue [Lieu] | “Le Dé Pipé, Paris”, or the city alone “Lyon” | neither venue nor city |
  | Level [Niveau] | Standard, National championship, Grand Prix, Continental championship | not entered |
  | Format | “Constructed · single-deck · 3R+F” | never |
  | Attendance [Participation] | “22 players” [« 22 joueuses et joueurs »] | number not entered |
  | Final [Finale] | “Best deck” [« Au meilleur deck »] (final rule) | single-deck, or rule not entered |
  | Author [Auteur] | “@spigushe” | never |

  **Format**: “Constructed” or “Draft”, then “single-deck” or “multi-deck”, then the
  structure “3R+F” (3 rounds followed by a final) or “3R” (no final at the tournament). The
  number is that of the tournament's preliminary rounds.
- 1 px rule under the header, 18 px further down.

### 2 · Result

3 px rule above, 1 px below; three columns. Each cell: label, value 22 px
weight 700, optional 13 px `#333333` sub-line.

| Cell | Value | Sub-line | Absent if |
| --- | --- | --- | --- |
| Standing [Classement] | “3rd of 22” [« 3e sur 22 »] (“3rd” without a number of players) | “final standing” [« classement final »] | no standing |
| Preliminaries [Préliminaires] | “2 GW · 6,5 VP” (“0 GW · 4 VP” is said) | “in 3 rounds” (“in 1 round”) | no round played |
| Final [Finale] | “1 VP”, or “3 VP · GW” | none | final not played |

The cells present pack to the left (example 2: Preliminaries alone).

### 3 · Tournament notes

Label “Tournament notes” [« Notes du tournoi »], then the text, 14 px, line height 1.5, 640 px of measure at
most. **Plain text**: one paragraph per block separated by an empty line (8 px between
paragraphs), a single line break kept (`white-space: pre-line`). No bold, list or link
interpreted. Absent if empty: the block disappears.

### 4 · Rounds, then the final

One section per round in order, then the final, 22 px above.

- **Head line**, 2 px rule above: “Round 1” [« Ronde 1 »] or “Final” (17 px, 800); after
  it, 13 px `#333333`, the deck of the round in multi-deck then the table, separated by “·”
  (“Guns and shit (mostly guns) · Table of 5” [« Table à 5 »]); on the right the score, 15 px weight 700:
  “3 VP · GW”, “1 VP”, “0 VP”. Without an entered score, nothing on the right.
- **Seat table**, columns `Seat 44 px · Player 170 px · Deck · Position 110 px`,
  10 px header in capitals, 24 px rows:
  - **Player** [Joueur]: the address book name or “Unnamed player” [« Joueur non nommé »].
  - Opponent's **Deck**: clan glyph + clan · archetype · “free name” between French
    guillemets (“[glyph] Ventrue · Vote · « Princes de Paris »”). Missing fields omitted, with
    their separator; cell empty if all three are missing.
  - **My row**: “Me” in bold, `#ececec` background, and in Deck the name of my deck.
  - **Position**: framed label (1 px, radius 3 px, 12 px weight 600) “my prey” [« ma proie »] on
    the seat after mine, “my predator” [« mon prédateur »] on the previous one, according to the starting
    seats. With two players, the same seat carries “my prey and my predator” [« ma proie et mon prédateur »].
  - **Note on an opponent** (if the user included them): a line under theirs,
    offset under the Player column, 13 px: 10 px label “Note on Thomas · ” [« Note sur Thomas · »] then the
    text. For an “Unnamed player”: “Note on seat 4 · ” [« Note sur le siège 4 · »]. No note, no line.
- **Game notes**, 10 px under the table, same rules as the tournament notes.

Variants:

- **Without an entered table**: the head line alone (“Round 2”, “Brujah Trophy Hunter”, “0,5
  VP”), without “Table of n”.
- **My seat not entered**: the opponents at their seat, then a last row, `#ececec`
  background: “–” · “Me” · “Guns and shit (mostly guns) · seat not entered” [« siège non saisi »]. No prey or
  predator.
- **Without notes**: nothing under the table.
- **Round with no table, notes or score**: “Round 3” alone, with its rule.

### 5 · Lists played

Each list starts a new page, one per deck played, in order of first round.

- **Head**: label “List played” [« Liste jouée »]; deck name 24 px 800 and, beside it, a framed label
  “list v2” [« liste v2 »] (13 px 700); 13 px sub-line “Crypt 12 cards · library 80 cards ·
  Rush” [« Crypte 12 cartes · bibliothèque 80 cartes · Rush »] (archetype omitted if missing). 3 px rule below.
- **Crypt**: title “Crypt” [« Crypte »] 15 px 800, on the right “12 cards · groups 5 and 6” (“group
  6”, “groups 4, 5 and 6”). Table `Qty · Cap. · Name · Disciplines · Clan · Gr.`, 13 px,
  22 px rows: “2×”, capacity in bold, name, disciplines as glyphs (18 px, 5 px
  apart, server order), clan glyph + clan name, group aligned right. An advanced vampire
  carries the “ADV” label (10 px 700, framed) after its name.
- **Library**: title “Library” [« Bibliothèque »], on the right “80 cards”, 1 px rule. Three
  columns (26 px gutter). Groups in the order and grouping of `DeckTables`,
  those of VDB for all decklists since 2026-11-23 (`cardtypeSortedFull.json`, read
  by `features/decks/libraryTypeOrder.ts`: Master, Conviction, Power, Action, Political
  Action, Ally, Equipment, Retainer, Action Modifier, Reaction, Combat, Event, each
  combination in its place in the list); group head: 16 px type icon, name 13 px 700, total on the right,
  1 px rule; then one card per line, “7 Villein” (quantity over 26 px, without “×”).
- No language, set, proxy or “trifle”. No legend of disciplines.

## krcg glyphs

- **Where**: opponents' clan (seat table), disciplines and clan of the crypt, card
  type at the head of a group. The clan is also always written out in full next to its
  glyph; disciplines are glyphs only (the shape distinguishes inferior and
  superior).
- **Ink**: black, without the screen's light outline (`text-shadow` and `filter` removed in
  printing); ankha2's dark-on-light drawing reads as is on white paper.
- **Unknown glyph**: the name (clan) or the code (discipline, “dom”) as text, never a
  raw letter of the font. The functions `clanGlyph`, `disciplineGlyph` and `typeGlyph`
  already return `null` in that case.

### Master glyph

`ankha2.otf` has no Master icon (checked on 2026-11-23: 106 glyphs, all encoded, none
hidden or produced by ligature, no Master drawing). The icon comes from VDB
(`smeea/vdb`, `frontend/public/images/types/master.svg`, MIT licence):
`frontend/src/assets/icons/master.svg`. Three paths: a black square pierced by a disc, a
black “M”, and the white disc with the hollow “M”; so dark on light, like ankha2.

It applies to **the whole project**, not only printing: `typeGlyph("Master")` returns
`MASTER_GLYPH` (`font: "image"`), which `GlyphIcon` renders as a 1 em `<img>` in
`.glyph--image`, with the same light outline as the ankha glyphs on screen. It therefore appears
wherever a type has its icon: group titles of `DeckTables`, Search results and card
record, type filters.

## Page breaks

- **A round is not split** if it fits on one page (`break-inside: avoid`): it moves
  whole to the next page, even if that leaves white space (example 2: round 3 opens
  page 2).
- **Taller than a page**, it breaks within its notes, never between its head line and
  its table (`.cr-round__top` unbreakable, `break-after: avoid`).
- **Notes**: may break between two lines, at least 3 lines on each side (`orphans`,
  `widows`).
- **Lists**: `break-before: page`; the head stays with the crypt; the crypt and each
  library group are not split.
- Header and Result are not split.

## States

- **Frozen version** (normal case): footer “… · version 2 of 24 November 2026 · …”.
- **Unsynced preview** (version entered offline, not yet frozen by the server):
  printable, marked. Banner on each page: “**PREVIEW, NOT SYNCED** · This version
  is not yet saved on the server; it may still change.” [« APERÇU, NON SYNCHRONISÉ · Cette version n'est pas encore enregistrée sur le serveur ; elle peut encore changer. »] Footer:
  “Report of Nuit des Anarchs · unsynced preview of 6 December 2026 ·
  gurchon.spigushe.com”. No version number.
- **Earlier version**: banner on each page: “**VERSION 1 OF 3** · A more
  recent version exists: version 3 of 9 December 2026.” Footer: “Report of Nuit des
  Anarchs · version 1 of 7 December 2026 · gurchon.spigushe.com”.

## Copy

| Key | Text |
| --- | --- |
| Kicker | V:TES · Tournament report · Gurchon Hall [V:TES · Compte-rendu de tournoi · Gurchon Hall] |
| Facts | Date, Dates, Venue, Level, Format, Attendance, Final, Author [Date, Dates, Lieu, Niveau, Format, Participation, Finale, Auteur] |
| Attendance | {n} players [{n} joueuses et joueurs] |
| Format | Constructed / Draft · single-deck / multi-deck · {n}R+F / {n}R [Construit / Draft · mono-deck / multi-deck] |
| Final (rule) | Best deck [Au meilleur deck] |
| Result | Standing, Preliminaries, Final; “{r} of {n}”; “final standing”; “{g} GW · {v} VP”; “in {n} rounds” [Classement, Préliminaires, Finale ; « {r} sur {n} » ; « classement final » ; « en {n} rondes »] |
| Notes | Tournament notes [Notes du tournoi] |
| Round | Round {n}, Final, Table of {n}, {v} VP, {v} VP · GW [Ronde {n}, Finale, Table à {n}] |
| Table | Seat, Player, Deck, Position; Me; Unnamed player; my prey; my predator; my prey and my predator; seat not entered; Note on {nom} ·; Note on seat {n} · [Siège, Joueur, Deck, Position ; Moi ; Joueur non nommé ; ma proie ; mon prédateur ; ma proie et mon prédateur ; siège non saisi ; Note sur {nom} · ; Note sur le siège {n} ·] |
| List | List played; list v{n}; Crypt {n} cards · library {n} cards; Crypt; Library; {n} cards; group(s) …; Qty, Cap., Name, Disciplines, Clan, Gr.; ADV [Liste jouée ; liste v{n} ; Crypte {n} cartes · bibliothèque {n} cartes ; Crypte ; Bibliothèque ; {n} cartes ; groupe(s) … ; Qté, Cap., Nom, Disciplines, Clan, Gr. ; ADV] |
| Footer | Report of {tournoi} · version {n} of {date} · gurchon.spigushe.com; Page {n} / {N} [Compte-rendu de {tournoi} · version {n} du {date}] |
| Preview | PREVIEW, NOT SYNCED · This version is not yet saved on the server; it may still change.; unsynced preview of {date} [APERÇU, NON SYNCHRONISÉ · … ; aperçu non synchronisé du {date}] |
| Earlier | VERSION {n} OF {N} · A more recent version exists: version {N} of {date}. [VERSION {n} SUR {N} · Une version plus récente existe : la version {N} du {date}.] |

## Demonstration data

That of the brief for the two tournaments, the decks and the lists (`ref-text.txt`,
`difficile-text.txt`). Invented for illustration: the text of the notes beyond the openings
given by the brief, the tables of rounds 2, 3 and of the final of example 1, the tables and
scores of example 2 (1 GW, 4,5 VP), and the version dates of example 2.

## Points to check at implementation

- The `@page` margin boxes (footer, “Page n / N” number, banner): to be confirmed on Chrome
  Android and Chrome Windows. If they are missing, the footer does not repeat.
- I do not know whether Chrome hides its own headers and footers when the page defines
  margin boxes; the user keeps control over them in any case.
- `break-after: avoid` on the head of a round and of a list: to be checked in Chrome's print
  engine.
- The width of the banner in `@top-left` when the other top boxes are empty.
- The grey background of my row requires `print-color-adjust: exact` (set); bold is enough if it
  drops.

## Repo

| Item | Files |
| --- | --- |
| Printed page | `.cr-print` block rendered by the page `#/tournois/<clé>/compte-rendu` (and its public page), sibling of the `.cr-screen` screen |
| Styles | `compte-rendu-print.css`, to be imported after `index.css` |
| Footer and banner | `@page` rule written by the component, escaped string |
| Glyphs | `GlyphIcon`, `DisciplineGlyph`, `ClanGlyph`, `TypeGlyph` (`components/glyphs/`) |
| Master glyph | `assets/icons/master.svg`, `MASTER_GLYPH` in `glyphs.ts`, `.glyph--image` in `index.css` |
