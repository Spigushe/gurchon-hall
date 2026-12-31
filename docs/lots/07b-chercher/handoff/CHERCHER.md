# Handoff: Search lot (mobile 1b, desktop 3a)

> Filed here on 2026-11-29. The `.dc.html` prototypes, the captures (`screenshots/`) and the design system (`nocturne/`) it cites are in [`docs/design/`](../../../design/README.md).

Complements `MOBILE.md`, `DESKTOP.md` and `LOT7.md`; only describes the Search screen and what it touches. Same Nocturne tokens, same French copy, no new colour. `docs/lots/07b-chercher/plan.md` is authoritative for the data and the rules.

Files: `Gurchon Hall Chercher.dc.html` (mobile, screens 26–42), `Gurchon Hall Chercher Bureau.dc.html` (desktop, d17–d21), `TopBar.dc.html` (`field` prop: `idle` / `typing` / `here`), `TabBar.dc.html` (Search active, no longer at 45%). Captures: `screenshots/1b-26…42`, `screenshots/desktop/d17…d21`.

## Decisions taken with the user (D0)

- One proposal per layout, no variants.
- **No thumbnail** in the rows: the image only exists in the card view (and in the picker).
- **KRCG icons precached with the shell** (`ankha2.otf`, `vtes-clans.otf`), used everywhere, offline included. Superior = uppercase ankha2 glyph, inferior = lowercase. No text fallback.
- Mobile filters as a **list → one screen per filter** (settings style).
- Under **All**, the crypt and library filters are hidden; a row “Crypt filters: switch to Crypt” switches the category.
- **Mode button**: a single pill that cycles on tap (OR → AND → NOT → ONLY depending on the filter), with dots showing the position.
- Reminder of active filters: text “4 filters · Edit” in the category row.
- Targeted deck: **banner** under the title (2px accent rule, “For the deck” + name, 44px `ph-x` to remove it).
- No name / text separation in the list, no text excerpt; the counter distinguishes “4 by name · 17 by text”.
- Batches: automatic loading on scroll + “Show 50 more” button as a fallback.
- Mobile card view: **expandable half-sheet**. Desktop card view: **always visible**.
- Add sheet: **steppers only**, no keyboard for quantities.
- Confirmation: the result row is **tinted for ~3 s** (as in d01).

## Icons (KRCG)

`@font-face` “Ankha VTES” (`ankha2.otf`) and “VTES Clans” (`vtes-clans.otf`), to be served from the app and put in the precache. Mappings (taken from `krcg-blogger.js`):

- Disciplines, inferior → letter: abo w, ani i, aus a, cel c, chi k, dai y, dem e, dom d, for f, mel m, myt x, nec n, obe b, obf o, obt $, pot p, pre r, pro j, qui q, san g, ser s, spi z, tem ?, thn h, tha t, val l, vic v, vis u. Superior = uppercase, except TEM `!` and OBT `£`.
- Types: action 0, action modifier 1, political 2, ally 3, combat 4, equipment 5, reflex 6, reaction 7, retainer 8, event `[`. Master has no glyph in ankha2: it is displayed with `src/assets/icons/master.svg`, taken from VDB (see `COMPTE-RENDU.md`, “Glyphe Master”).
- Costs: blood 1 `'`, 2 `;`, 3 `.`, 4 `,`, X `-`; pool 1 `"`, 2 `:`, 3 `/`, 4 `\`, 5 `]`, 6 `` ` ``, X `_`.
- Misc: merged `µ`, advanced `|`, flight `^`, virtues inn #, def @, mar &, jus %, ven (, vin ), red *.
- Clans (modern): Banu Haqim n, Brujah o, Gangrel p, Malkavian q, Ministry r, Nosferatu s, Toreador t, Tremere u, Ventrue v, Lasombra w; the rest is in `krcg-blogger.js`.

Sizes: 15px in the meta, 17px for the disciplines of a row (`letter-spacing:4px`), 20px in the filter grids and the card view, 22px for the cost at the end of a row. Colour `--color-neutral-300` (at rest); in a ticked filter `--color-accent-200` (inf.) or `--color-accent-100` on `--color-accent-800` (sup.).

## Mobile (390 × 844)

**26 · Results.** Title “Search” 30px + “Local catalogue · 4,149 cards”. Targeted deck banner if applicable. Underlined field “Card name or text” (`ph-x-circle` to clear when filled). Underlined tabs All / Crypt / Library, on the right `ph-funnel-simple` + “Filters”, or “N filters · Edit”. 12px counter line + sort (`ph-sort-ascending` + “Name”). Rows `padding:15px 0`, rule on top:
- name 17px heading;
- meta 12px `--color-neutral-500`: type or clan glyph + “Action Modifier” / “Ventrue · Camarilla · Prince · G4”;
- disciplines as glyphs, then “3 in collection” (`--color-neutral-400`), “in this deck ×2” (`--color-accent-300`), legality only if ≠ legal: `ph-prohibit` + “Banned” or `ph-clock` + “Legal on 01/12/2026” (`--color-accent-200`);
- on the right: capacity 18px + “cap.”, or cost glyph 22px + “blood” / “pool”.

Tapping a row opens the card view (33).

**27 · All + field.** Active field (accent rule, caret). Counter “4 by name · 17 by text”; cards found by name come first, with no separator. A chosen sort removes this grouping and the counter goes back to “N results”.

**28 · End of batch.** Sticky header (tabs + counter + sort) once scrolled. After the 50th row: a skeleton row during loading, then “50 of 312 · more loads as you scroll” and the “Show 50 more” button (44px, divider border), which stays available if auto-loading does not fire (screen reader, reduced motion).

**29 · Filters: list.** Full-screen sheet, no tab bar. Kicker “Library · 86 results”, title “Filters”, `ph-x`. Sections “Common” then “Crypt” or “Library” (depending on the category). 48px rows: label 15px, value 13px on the right (`--color-neutral-500` by default, `--color-accent-200` if active), `ph-caret-right`. The active mode is shown as a 10px pill next to the label. Fixed footer: faded rule, “Reset” (text `--color-accent-300`) + pill “Show 86 results”; the number updates on every change.

**30 · Disciplines (library).** Back “← Filters”. 30px mode pill in a 44px target; under it, the help sentence of the mode:
- OR “At least one of the ticked disciplines.”
- AND “All the ticked disciplines, on the same card.”
- NOT “None of the ticked disciplines.”
- ONLY “Playable with only the ticked disciplines: cards without a discipline stay, those that require another one drop out.”

4-column grid, 48px boxes (20px glyph + 10px trigram). Then “Not required (cards without a discipline)”. Footer: “Clear” + “Show N results”.

**31 · Disciplines (crypt).** Caption “Tap: nothing → inferior → superior”. Same grid, three states. “OR” pairs: one row per pair (two disciplines at their level, separated by an “OR” pill, `ph-x`), “+ Add a pair”. Help “OR within the pair, AND between pairs”. The virtues follow the same screen (grid of 7).

**32 · Text.** Help “A short word also finds the icons: “pre” finds all the cards with a Presence icon.” Each row: segmented “Name and text | Name | Text”, AND / NOT pill, underlined field, `ph-trash`. “+ Add a row”.

The other filters reuse these three patterns: multiple choice as chips (set, clan, sect, group, type, title), mode pill to the right of the title; capacity and costs as `≤ = ≥` rows + stepper. Capacity help: “Capacity also covers the life of the imbued.” Legality help: “Legality is read as of today's date (UTC).”

**33 · Card view, half-sheet.** Sheet `--color-surface`, `border-radius:var(--radius-lg)` at the top, `--shadow-lg`, 36×4 handle `--color-neutral-700`, content behind at 35% and `inert`. Category kicker, name 24px, type · discipline · cost line as glyphs; card text 15px with inline glyphs; “In collection” and “In my decks”; “Pull up: image, printings, legality”; pill “Add…”.

**34 · Expanded card view, online.** The sheet goes up to 44px from the top. 132×184 image (`CardImage`) + column of facts (type, discipline, cost, legality; for the crypt capacity, group, clan · sect, title, disciplines). Text, flavour text as a quote (divider rule) + artist, “My copies” by language and set, “Played in”, “Printings”. Floating “Add…” pill.

**35 · Crypt card view offline.** In place of the image: `--color-neutral-900` box with `ph-wifi-slash` and “Image unavailable offline” (same text when the printing has no image, with `ph-image` and “No image for this printing”). `[MERGED]` → `µ` glyph.

**36 · Add sheet (interactive).** Tall half-sheet. Segmented Deck / Collection / Both.
- Deck: deck (preselected if targeted; never an archived one), language (chips), set, Copies (48px stepper), “of which owned” (stepper, capped at the available stock, shown as “4 available in stock”).
- Collection: language, set, quantity (“added to the 4 owned”).
- Both: deck, language, set, quantity bought (“the deck plays 2 as proxies”).

Accent-ruled block that states the effect before sending: “2 taken from stock · 1 as proxy”, “You will have 6 in English (KoT)”, “2 copies replace 2 proxies · 1 is added to the deck”. Pill “Add to the deck” / “Add to the collection” / “Add to the deck and the collection” + “Saved locally, sent at the next network connection”. No text field, so no keyboard.

**37 · Local error.** `role="alert"`, 13px `--color-accent-200`, `ph-warning-circle`: “This deck does not allow proxies: 2 copies are missing from stock. Lower the copies to 6 or add them to the collection too (Both).” Button at 45%. Same place for “impossible quantity”.

**38 · Confirmation.** The sheet closes and Search stays open. The row is tinted (`color-mix(accent 12%)`, radius md) with `ph-fill ph-check-circle` “+3 just now” for ~3 s; its status changes to “in this deck ×3”. It stays in place until the next filter change, even if “not in this deck” should remove it. `aria-live="polite"` announces the addition.

**39 · Catalogue to update.** Meta “4,149 names”. Accent-ruled block: “Searching the name only” + “The catalogue is waiting for its update: texts and details are not there yet, nor are the filters. It will run on its own when the network is back.” “Filters” at 45%, rows “Library · details to come”. “Update now” button, at 45% offline, hidden when the update is running on its own.

**40 · States.** Catalogue absent: field at 45%, `CatalogPanel` block (`ph-database`, “Catalogue not loaded yet”). No result: 22px title “No card matches”, reminder ““tabouret” with 4 filters, in Library.”, pills “Remove the 4 filters” (accent) and “All categories”. Loading: skeletons of `MOBILE.md` + “Reading the local mirror — no network call.” Offline: nothing more than the status bar icon and the unavailable image in the card view.

**41 · Picker (1b-05).** The chosen row enlarges: 88×123 image (radius sm) on the left, name `--color-accent-200`, meta, “Tap the image to enlarge it”. Online only; offline the row stays as it is today.

**42 · Deck detail (1b-04).** Under the composition, a 44px row `--color-accent-300`: `ph-magnifying-glass` “Search for a card for this deck” `ph-arrow-right`. It opens Search with the deck targeted and “Deck: not in this deck”. Absent on an archived deck.

## Desktop (1440 × 900, ≥ 1024px)

**Top bar.** Global field 280×34 “Search for a card (catalogue)”, kbd `/`. While typing (`field="typing"`): accent border, caret, kbd `↵`. `↵` opens Search with the text. On Search (`field="here"`), the field carries the active-tab underline (`inset 0 -2px 0 accent`) and shows “Search · on this page”; typing goes to the page's field. `/` focuses the global field everywhere except in the deckbuilder, where it stays with the picker. On Search, `/` focuses the page's field.

**d17 · Search.** `TopBar wide`. Grid `272px / 1fr / 360px`, divider rules between columns.
- Left, filters (`F` focuses them): title “Filters · 4” + “Reset”; Common sections then category. 30px rows, 2px gap within a section: label 13px `--color-neutral-400`, value on the right + `ph-caret-down` (drop-down menu). Discipline grids in 7 columns, 28px boxes, 17px glyph, `title` = name. 22px mode pill, clickable to cycle. 12px `--color-neutral-500` help sentences under their filter. Under All: only the Common sections, plus two rows “switch to Crypt / Library”.
- Centre: title + targeted deck banner on the right; 40px boxed field (kbd `/`); tabs with counter (“Library · 86”) and sort reminder; table, 34px header 12px, 40px rows. Library columns `Name 2fr · Type 150 · Requires 90 · Cost 56 · Coll. 64 · Deck 64`; crypt `Name 1.8fr · Clan · sect 1.2fr · Disciplines 1.2fr · Cap. 48 · Grp 48 · Coll. 56`; under All, the library columns, with clan in “Requires” and capacity in “Cost”. Sort by clicking the header (accent caret). Selected row: `--color-accent-900` background + 2px accent rule on the left. Footer: “1–50 of 86 · more loads as you scroll” + legend `↑↓ browse · ↵ open the card · N add · F filters`.
- Right, card view always visible (empty: “Choose a card in the table.”): 112×156 image + facts, text, flavour text, copies, printings, “Add…” button kbd `N` at the foot.

**d18 · Crypt.** Same columns; crypt filters: three-state disciplines (click), “+ “OR” pair”, clan (chips with glyph, OR / AND / NOT pill, “+ clan, creed, path”), group 1–7, capacity (row `≥` + stepper, OR / NOT pill, imbued help), sect, title, votes; “Common” collapsed. Offline: top bar with alert, meta “offline, images unavailable”, card view with the unavailable image box.

**d19 · Add sheet.** `DESKTOP.md` side panel (460px, `--shadow-lg`, background at 35%, `inert`, trapped focus). 36px segmented control, deck as a boxed select (“Archived decks are not offered.”), language (34px chips), set, 36px stepper, accent-ruled effect block with the detail “Collection: 4 → 7 in English · deck: 6 → 7, no proxy”. Footer: “Saved locally”, “Cancel”, primary “Add to both” kbd `⌘↵`. After the addition, the panel closes and the table row is tinted for ~3 s (“+3 just now”).

**d20 · States.** Catalogue to update: filter column at 45% (“Available once the catalogue details are loaded.”), accent-ruled block + “Update” button. No result: 24px title, reminder, “Clear the field” / “Remove the N filters”.

**d21 · Entry points.** Top bar being typed in on another page. In the deckbuilder picker (d01), under the field: `ph-funnel-simple` “Search for a card for this deck, with filters →”.

## Desktop shortcuts

`/` field · `F` filter column · `↑ ↓` results · `↵` card view · `N` add sheet · `Esc` closes the panel · `⌘↵` confirms. `A C D P S` remain for navigation.

## Outside the handoff

Capture data: real card names, texts and some costs illustrative.
