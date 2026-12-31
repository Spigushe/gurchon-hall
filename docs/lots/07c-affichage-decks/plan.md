# Deck display lot: crypt / library tables

> Status: closed on 2026-11-07 according to `docs/roadmap.md` (this plan written 2026-11-06)
> Lot: Deck display
> See also: [handoff/DECKS.md](handoff/DECKS.md)

Status: **lot closed on 2026-11-06.** Plan written the same day; A0 closed immediately,
P1 to P10 and A3 settled by the user (“Settled at A0” under each
proposal), P5 completed by the VDB screenshot for the crypt on phones, then
approved on screen at the end of D5. Deliveries and closing at the end of the file.

Written on the branch `design-affichage-decks`, started from `e69ecec` (Search
lot merged, #54), from the handoff received the same day and added at
`docs/lots/07c-affichage-decks/handoff/DECKS.md`. This handoff was not commissioned by a brief,
unlike those of Lot 7 and the Search lot: it does not know part of what
the code can already do, and its section “Fitting the code” lists nine
points that this plan takes up.

The name “Deck display lot” does not shift the numbering of Lots 8 to
11. It sits between the Search lot and Lot 8, unless the user decides
otherwise (P10).

## Scope

The lot replaces the two ways the application currently shows a deck's
composition with a single component, `DeckTables`, in two tables with
icons:

1. the desktop preview of `#/decks` (`DeckCompositionColumns`, `DecksPage.tsx`),
   today two columns of text “2× Name”, becomes **read-only**
   tables;
2. the composition of the deckbuilder `#/decks/{key}` (`DeckComposition`,
   `DeckComposition.tsx`), today a flat list of one row per
   card × language × set triplet, with stepper, “Remove” («Retirer») and proxy
   conversion, becomes **editable** tables (read-only for an archived
   deck);
3. the deck row in the list gains the crypt's clan icons and the
   crypt / library count;
4. the desktop deckbuilder's picker becomes collapsible, with Crypt /
   Library tabs.

It is a **front end only** lot. No route, no contract field, no `/sync`
operation type, no migration, no Dexie version: everything the
tables display has been in the local mirror since the Search lot
(`cards` and `cardDetails`). Writes remain today's
(`saveDeckCard`, `removeDeckCard`, `convertProxies`).

What the lot does not do: neither freeze the played decklist (prerequisite of Lot 8), nor
offline legality, nor decklist export, nor a redesign of the picker's add
sheet beyond the tabs.

## Starting state found in the code

- `DeckComposition.tsx` (329 lines): `CompositionRow` per triplet, −/+ stepper
  that sends `saveDeckCard(quantity ± 1, proxyQuantity)` (`−` is disabled
  at 1), “Remove” button (`deck-card-remove`), `ConvertProxiesControl` on
  a row with proxies, “+N just now” («+N à l'instant») tint on desktop
  (`useRecentIncreases`). No crypt / library separation.
- `DecksPage.tsx`: `DeckCompositionColumns` already merges rows by card
  and separates crypt and library with `useCardCategoriesById`; no
  grouping by type, since the mirror had no type at the time of Lot 5bis.
  `DeckItem` shows neither clan nor count.
- `DeckDetailPage.tsx`: on desktop, `deck-builder-columns` grid with the
  picker (`AddDeckCardForm`) always visible; on mobile, composition, link
  “Search for a card for this deck” («Chercher une carte pour ce deck»), “Add cards” («Ajouter des cartes») pill.
- `features/search/glyphs.ts` and `Glyph.tsx`: the table of krcg icons,
  more complete than the handoff's (Oblivion, Striga, Maleficia, virtues,
  creeds, Flight), and `GlyphIcon` with an accessible name. Fonts
  self-hosted and precached (“Ankha VTES”, “VTES Clans”).
- `useLocalDeckCounts` (Lot 5c) already computes a deck's crypt / library.
- `useAddDeckCard` and `computeAddedLine` (Search lot, D1a): the calculation of an
  addition that takes first from available stock.
- Starting figures: 983 vitest tests on 61 files, 73 Playwright e2e,
  464 distinct `data-testid`, empty CRAP baselines on both sides.

## User decisions (settled at A0, 2026-11-06)

Each proposal carries the recommendation submitted, then what the user
settled. P1 to P4 change the behaviour of the most used screen of
the application; the others are about rendering.

### P1. Colour of the Ankha icons, one rule for the whole application

Search displays them solid, `--color-neutral-300`. The handoff wants them
dark (`--color-neutral-900`) with a one-pixel light outline in
`text-shadow`, on the grounds that the glyphs are drawn dark on light; that is
what can be seen on d23. Two different rules from one screen to another would
show at once, since the same card goes from Search to the deck.

Recommendation: adopt the handoff's rendering everywhere, in the class
`.glyph--ankha`, and check Search by eye at both widths (the filter
grid, where a ticked glyph takes an accent colour, is the case to
look at). Clans stay solid, `--color-neutral-100` in the tables.

**Settled at A0**: recommendation adopted.

### P2. Merging the rows of a same card

The key of a deck row is card × language × set (Lot 4). The handoff
merges the rows of a same card on display and leaves open what
becomes of the stepper.

Recommendation:

- one row per card in both tables, quantities and proxies summed;
- if the card has only one row (the usual case), the stepper acts on it;
- if it has several, the merged row has no stepper but a total
  and a chevron; editing happens in the detail;
- a click on the name opens a **detail** under the row (accordion) listing
  each triplet with its language, its set, its stepper and, if it has
  proxies, “convert proxies”. The detail exists for every card, not
  only merged ones: that is where language, set and
  conversion go, which the 34px row no longer has room to display.

No “main row” to define: that is what made the handoff's proposal
fragile (what does `−` do when the main row drops to 0 and another
remains?).

**Settled at A0**: recommendation adopted, with one clarification. The merged
row of a card with several printings carries, in place of the stepper,
an icon that explains why it cannot be edited there (`ph-stack`, accessible
name and tooltip “2 printings: change the quantities in the
detail”), and whose click opens the detail.

### P3. What `+` does

Today, `+` adds a real copy; if it is missing from stock, the server
refuses the operation on replay, and the user finds it on the
Synchronisation screen. The handoff says nothing more.

Recommendation: route `+` through `computeAddedLine`, like the picker and
Search. An available copy in stock is taken; otherwise, if the deck
allows proxies, the added copy is a proxy; otherwise, `+` is
disabled with a tooltip “No more copies available in stock”. The
refusal is known in advance, better not to send it.

**Settled at A0**: recommendation adopted, with a rule for language and
set. A row's `+` takes first from **identical** stock (same
card, same language, same set as the row). If there is none left but
a copy of the same card remains in stock in another language or
another set, there is doubt: `+` does not guess and does not silently add a
proxy, it opens the card's detail (P2), where the user chooses
between the available copies (“FR · KoT · 2 available”) and the proxy.
With no copy of the card in stock at all, the rule above applies
(proxy if the deck allows it, otherwise disabled).

### P4. Going to 0 removes the row

The handoff removes the “Remove” button: `−` at 1 removes the row. It is
quick, but a removal by mistake makes the row disappear: to
restore it, you have to go back through the picker, which asks for language and set again.

Recommendation: follow the handoff, without confirmation, and keep a
“Remove from deck” action in the detail of P2 for whoever wants to remove a row of
several copies at once.

**Settled at A0**: recommendation adopted.

### P5. The tables on phones

The two “mobile” screenshots were taken at 909px. At 390px, an editable
crypt row leaves the name less than 60px: stepper 78px, capacity 26px,
four to six disciplines at 22px, clan 30px, group 30px, plus the margins.

Recommendation: below a 440px section width, disciplines move to
a second line under the name, at 17px (Search's `glyph--row` size), and
the row height becomes free. Above that, the handoff's grid. Have the user
approve the 390px screenshot at step D4 rather than asking for a
new handoff.

**Settled at A0, in part**: for the crypt, the user will provide a
screenshot of VDB's display (smeea/vdb), which inspires this handoff; the
mobile layout of the crypt waits for this screenshot. The library follows the
recommendation, to be approved on screen at D4.

### P6. Order of library types and multi-type cards

The handoff gives the order Master, Action, Action Modifier, Political Action,
Ally, Equipment, Retainer, Combat, Reaction, Event. It forgets Reflex, Power and
Conviction (imbued cards) and says nothing of a two-type card
(“Action Modifier/Reaction”).

Recommendation: a multi-type card forms its own group, titled
with its types joined by “/” as in TWDA decklists, placed at the
rank of its first type; Reflex, Power and Conviction come after Event,
in that order.

**Settled at A0**: recommendation adopted.

### P7. Deck row in the list, at both widths

The handoff adds, on desktop, the crypt's clan icons and “12 / 80”
in each row's meta. This requires reading the rows of all
listed decks.

Recommendation: do it at both widths (the Lot 5c rule: information
present on one side is present on the other), with a single grouped
read of the rows of the listed decks, not one subscription per deck.

**Settled at A0**: to be approved visually during implementation. Step
D3 stops at a **manual confirmation** by the user (screenshots of the
list at both widths) before moving to D4.

### P8. Proxy column and total

The handoff provides `showProxies` without saying when to set it to false.

Recommendation: column and total shown when the deck allows proxies
or when one of its rows has some; hidden otherwise.

**Settled at A0**: recommendation adopted.

### P9. Collapsible picker and tabs

Recommendation: collapsed state remembered per device (`localStorage`, read and
write under `try/catch`, open by default). Crypt / Library tabs
that filter the category of the picker's search, Library by default;
no third “All” tab. On mobile, the add sheet gets the
same tabs, so as not to open a gap.

**Settled at A0**: recommendation adopted.

### P10. Place of the lot

Recommendation: before Lot 8. The lot touches neither the model nor the contract,
and Lot 8 will start by freezing the played decklist, which will touch the same
screens: better that it finds the final component.

**Settled at A0**: the lot is done now, before Lot 8.

## Design decisions

### A1. A targeted read, not the catalogue in memory

The tables read the deck's card facts through a hook
`useDeckCardFacts(cardIds)`, on the pattern of `useCardCategoriesById`: stable
sorted key, `anyOf` on `cards` then `cardDetails`, in a read
transaction. A deck has forty to ninety distinct cards; loading the
4,212 cards of `CatalogMemory` to display them would cost from 1.3 to 4.3 s
cold on a slow phone (E3 measurements of the Search lot). `useCardCategoriesById`
and `useLocalDeckCounts` are rewritten on this hook.

A card fact carries: category, name, capacity, group, clan, disciplines
(code and level), types, `costType` and `costValue`, required clans, text
(for trifles, A3). The incomplete mirror (empty `cardDetails`) gives facts
without disciplines, types or cost: see A5.

### A2. The table calculation is a pure function

`buildDeckTables(lines, facts)` returns the two sections ready to display:
rows merged by card with their triplets (P2), crypt sorted by decreasing
capacity then folded name, library grouped by type (P6), header
statistics. It is tested on a table of cases like `filterCards`, and keeps the
complexity out of the components (CRAP rule).

The statistics:

- crypt: groups present (`G5–6`, “Any” neutral), average capacity weighted
  by quantities, to one decimal;
- library: blood total and pool total, each cost multiplied by its
  quantity; an X cost does not add up and adds “+ X” to the total; number
  of proxies (P8).

### A3. “Trifle”

The handoff writes “· 7 trifle” for masters “without a cost”. Trifle is a
keyword in the text of masters (“Master: trifle.”), unrelated to cost.
The counter counts masters whose English text contains “trifle”, and
not masters without a cost.

Confirmed by the user at A0: a trifle is a master whose first
one played in the turn gives a new master phase action. The keyword opens the
text (“Master: trifle.”); detection looks for “trifle” as a whole word,
folded by `foldText`, in the English text of a card of type Master, and
a table of cases freezes it (trifle master, master without the word, non-master
card that mentions it).

### A4. Shared icons

`features/search/glyphs.ts` and `Glyph.tsx` move up into `src/components/glyphs/`,
imported by Search and by the tables; no separate `vtesGlyphs.ts` module.
An unknown icon is never rendered as a raw letter (handoff, and already
`CHERCHER.md`): the `.glyph-fallback` fallback that shows the code disappears from
the tables, the cell stays empty with the name in a tooltip. Search keeps its
fallback until decided otherwise, the deviation predating this lot.

Accessibility: a discipline or clan icon alone in its cell keeps
its accessible name (`role="img"`); the column header (“Disc.”, “Clan”)
is still read by the screen reader thanks to a real table (`role="table"` or
`<table>`), which also lets the e2e tests target a cell by column.

### A5. Incomplete mirror and cards outside the catalogue

Without `cardDetails` (server from before the Search lot), the tables remain
readable: crypt and library separated by `cards.category`, capacity, clan
and group shown, library in a single group “Library · details to
come”, without icon or cost, like Search without its filters. A card missing
from `cards` (catalogue not yet loaded) goes into a group “Not in the local
catalogue” at the bottom of the library, with “Card no. …” («Carte n° …») as today.

### A6. What the deckbuilder keeps

The desktop “+N just now” tint (`useRecentIncreases`, DESKTOP.md d01)
stays, applied to the merged row. The “Pending
synchronisation” badge becomes a `ph-clock-countdown` icon at the end of the name, with
the full text in the detail and as accessible name. Existing shortcuts
do not change; `↵` in the preview still opens the deckbuilder.

### A7. Legality in the preview

The “Legal” / “Illegal · crypt 8/12” badge comes from the verdict already read
online by `useDeckLegality`. Offline, no badge but the current note
of `DeckLegalitySummary`; the figures summary stays under the title, restyled.

### A8. `data-testid`

The following disappear, with their justification in the PR: `deck-card-remove` (P4,
the action moves into the detail as `deck-card-detail-remove`),
`deck-cards-total` (replaced by the header totals, `deck-tables-crypt-total`
and `deck-tables-library-total`), `decks-detail-columns`, `decks-detail-crypt`,
`decks-detail-library` (replaced by `deck-tables` and its sections). The
baseline census is taken at E0.

`deck-card` changes target: it designates a **merged** row
(`data-card-id`, `data-quantity`, `data-proxy-quantity` as totals), and each
triplet of the detail carries `deck-card-line` with `data-language`, the set in
`deck-card-set` and its own quantity. The `deckCardLine` helper of the e2e tests
(`tests/e2e-real/support/app.ts`) opens the detail then targets `deck-card-line`;
it is the only way to keep `printings.spec.ts`, which places two printings
of the same card in a deck and counts them.

## Breakdown into ordered steps

The whole lot goes to `frontend-react`, except E0 and E1 (`qa-tests`) and F
(orchestrator). `pwa-offline` reviews A1 (Dexie read) and the switch to
`computeAddedLine` (P3), without writing anything in `offline/`.

| Step | Content | Agent |
| --- | --- | --- |
| A0 | Settle P1 to P10 and A3 | user |
| E0 | Opening `data-testid` census (`docs/qa-baselines/testids-affichage-decks-ouverture.txt`), check of the CRAP baselines | qa-tests |
| D1 | Icons in `src/components/glyphs/`, P1 colour applied, Search checked at both widths | frontend-react |
| D2 | `useDeckCardFacts`, `buildDeckTables` and its table of cases, rewrite of `useCardCategoriesById` and `useLocalDeckCounts` | frontend-react |
| D3 | Read-only `DeckTables`, desktop preview of `#/decks`, deck row with clans and counts at both widths (P7); **stop for manual confirmation** by the user on screenshots | frontend-react |
| D4 | Editable `DeckTables`: stepper, 0 removes, `+` through `computeAddedLine` with P3's doubt rule, per-card detail with P2's icon, proxy conversion; mobile layout of the library (P5), that of the crypt after receipt of the VDB screenshot | frontend-react |
| D5 | Deckbuilder: flex body, collapsible and remembered picker, Crypt / Library tabs on desktop and in the mobile sheet | frontend-react |
| E1 | Update of `decks.test.tsx` and the affected e2e tests; new e2e tests at both widths (A8, below); census and CRAP | qa-tests |
| F | CLAUDE.md (`docs/lots/07c-affichage-decks/decisions.md` and `docs/roadmap.md`), `DECKS.md` (retained deviations), closing | orchestrator |

D1 and D2 are independent; D3 depends on both; D4 and D5 on D3.

Tests to write at E1, at minimum:

- table of cases for `buildDeckTables`: crypt sorting, order and merging of
  types (P6), cards with several rows, X in costs, trifles, incomplete
  mirror, card outside the catalogue;
- component: `−` at 1 removes the row, `+` takes from stock then as proxy then
  disables itself (P3), detail of a card with two printings, archived deck without
  stepper or picker;
- e2e `real-backend` and `desktop-real-backend`: offline, a deck changed
  with the steppers (increase, decrease down to removal) then synchronised; two
  printings of the same card, edited from the detail;
- e2e `desktop`: picker collapsed, reload, still collapsed.

## What can break

- **Tests that read the composition** (recorded on 2026-11-06): on the
  `real-backend` side, `acquisition`, `chercher-ajout`, `journey`,
  `lot5c-symetrie`, `printings`, `rejections` and the helpers of
  `support/app.ts`; on the `desktop-real-backend` side, `chercher-ajout`,
  `deckbuilder`, `decks-and-stock` and `lot5c-symetrie`; in vitest,
  `decks.test.tsx` and `search.test.tsx`. A8 keeps them possible; recount at
  E1, as usual under OneDrive (a run is only green with the right number
  of tests).
- **The `−` that removes**: a user used to the “Remove” button may
  remove a row unintentionally. P4 keeps a way back with `+` as long as the
  row has only one printing; beyond that, you have to go back through the picker.
- **The icon colour** (P1) changes Search, delivered and checked on a
  phone the same day. A visual check of both layouts of
  Search is part of D1.
- **Reading the rows of all decks** (P7): negligible for about ten
  decks, to be measured if the list has hundreds (archived ones included
  under “All”).
- **Mobile width** (P5): no reference screenshot at 390px; the rendering is
  approved on screen rather than against a handoff.
- **Missing glyphs**: the empty square visible on d23 comes from the prototype's
  table; the project's table covers these disciplines, but any new
  discipline at krcg will fall into A4's “empty cell” case.

## Deliveries

### Delivered at steps E0, D1, D2 and D3 (2026-11-06)

- **E0.** Opening baseline `docs/qa-baselines/testids-affichage-decks-ouverture.txt`
  (464 distinct literals, 42 per prop, 32 dynamic patterns); no identifier
  gone compared with that of the Search lot. CRAP baselines empty on both sides.
- **D1.** `glyphs.ts` and `Glyph.tsx` move up into `src/components/glyphs/`;
  `costLabel` follows them (re-exported by `searchFormat.ts`). P1 rendering in
  `.glyph--ankha` (ink `--glyph-ink`, rule `--glyph-line` in all eight
  directions); Search's ticked discipline boxes change the rule and
  no longer the glyph colour. Checked over the whole font: all glyphs
  remain legible. Obfuscate (`o` / `O`) is an empty frame in `ankha2.otf`,
  as at krcg (font identical byte for byte, same mapping in
  `krcg-blogger.js`): it is not a rendering defect.
- **D2.** `deckTablesModel.ts` (`buildDeckTables`, `mergeDeckLines`,
  `cryptGroupsLabel`, `isTrifle`, `cryptClans`, `deckListSummary`) and its table
  of cases; `useDeckCardFacts` reads `cards` and `cardDetails` with `anyOf` and
  `bulkGet`. Naming deviation: the pure module cannot be called
  `deckTables.ts` next to `DeckTables.tsx` on a case-insensitive disk.
  Deviation from the breakdown: `useCardCategoriesById` and `useLocalDeckCounts` are
  not rewritten, nothing required it.
- **D3.** `DeckTables.tsx` (tables with ARIA roles, render functions for the
  editable version), desktop preview of `#/decks` (kicker, 26px title, meta,
  legality badge `DeckLegalityTag` and its label in a pure function
  `legalityTagModel.ts`, read-only tables), deck row with clans and
  counts at both widths. The offline layer gains a read,
  `readDeckCardsByDeck` and its hook `useLocalDeckCardsByDeck`, for the list's
  counts in a single read (the plan said “nothing in `offline/`”:
  it is a read, no write and no Dexie version). On desktop, the row's
  arrow disappears (the row selects, it no longer opens); master column
  of 360px, without rule. The figures summary (`DeckLegalitySummary`) leaves
  the preview, the badge and the table headers replace it; it stays in
  the deckbuilder. Pool total shown as “pool” and not “réserve”, as
  everywhere else in the application.
- Tests: `deckTablesModel.test.ts` (19 cases), `legalityTagModel.test.ts`, three
  preview tests rewritten in `decks.test.tsx` (badge, tables, merged
  row, list counts).
- **Manual confirmation of P7**: screenshots of the list and preview at 1440 and
  390px, taken on a copy of `backend/vtes.db`, submitted to the user.

### Delivered at steps D4, D5 and E1 (2026-11-06)

The implementation was interrupted by a shutdown of the application during D5;
D4 and D5 were written, E1 was done on resumption.

- **D4.** `DeckComposition` renders `DeckTables` in its editable version: one row
  per card, stepper when the card has only one language × set row, `StackIcon`
  icon (accessible name and tooltip “N printings: change the
  quantities in the detail”) otherwise, which opens the detail (P2). The name opens the
  detail under the row: each line with language, set, proxies, pending
  synchronisation, its stepper when the card has several, “Remove from
  deck” (`deck-card-detail-remove`) and proxy conversion; then the
  free copies of other languages or sets (`deck-card-stock-option`,
  “EN · KoT · 2 available”) and “A proxy” if the deck allows it. `−` at 1
  removes the row (P4). `+` follows the pure function `plusDecision` (P3):
  identical stock, otherwise choice in the detail, otherwise proxy if the deck
  allows it, otherwise disabled with the reason in a tooltip; the decision is
  set on the button (`data-plus`). Availability through
  `useDeckStockAvailability`, same accounting as `useAvailableStock`.
  `useLastDefined` keeps the last read while a new one is under way,
  so the tables do not flicker on each write. Error kept per
  card, one send at a time per card. Mobile layout of the crypt following
  the VDB screenshot received: disciplines in aligned columns
  (`cryptDisciplineColumns`), on the row while there are at most five,
  under the name beyond that. Library on phones following P5's recommendation.
  *Amended in Lot 13 (2026-11-21)*: only four aligned columns, the
  following disciplines packed per vampire, at all widths; under the
  name, six disciplines at most per vampire, then “…” (detail in
  `docs/lots/13-partage/plan.md`, “User feedback on the preview”).
- **D5.** On desktop, the deckbuilder header carries the deck actions (status,
  archiving, editing), the legality verdict goes below; the picker
  becomes a collapsible panel (`deck-picker-collapse`, `deck-picker-expand`),
  open by default, remembered under `gurchon-hall:deck-picker-open` (read and
  write under `try/catch`). An archived deck has neither picker nor button to
  reopen it. Crypt / Library tabs (`deck-card-form-category`),
  Library by default, on desktop and in the mobile sheet: `CardPicker`
  gains a `category` parameter passed to `useLocalCardSearch`. The body CSS
  was missing on resumption (the verdict spread over the whole page, the `›` button
  fell under the picker's title): body in flex wrap as in d23, tables
  `1 1 640px`, picker `0 1 300px` (260px at least), vertical button once
  collapsed, actions on the right of the header, detailed verdict over 560px.
- **Figures at the end of E1**: 1030 vitest tests on 63 files, lint and
  `tsc` clean; 78 Playwright e2e (8 `chromium`, 41 `real-backend`, 3
  `desktop`, 26 `desktop-real-backend`); CRAP baselines unchanged, no
  regression; 480 distinct literal `data-testid` (464 at opening).
- **User approval** (P5): screenshots of the deckbuilder at 390px
  (crypt and library, detail open, add sheet) and at 1440px (picker
  open and collapsed), on a copy of `backend/vtes.db`, approved on
  2026-11-06.
- **E1.** vitest: four D5 tests in `decks.test.tsx` (picker collapsed then
  reopened after returning to the deck, archived deck without picker, tabs on
  desktop and in the mobile sheet), on top of the D4 tests written with it
  (`−` at 1, `+` on identical stock then choice, proxy, disabled, archived deck).
  e2e: the `deckCardLine` helper targets `deck-card-line` when given a
  set, `openDeckCardDetail` opens the detail; `printings.spec.ts` reads the
  merged row then the detail, `decks-and-stock.spec.ts` targets
  `deck-tables-library`. New scenarios common to both widths
  (`tests/e2e-real/support/deckTables.ts`): steppers offline then replay
  (identical stock until exhaustion, `+` disabled, `−` at 1 which removes), and
  two printings edited from the detail, with the choice of another
  printing when identical stock is exhausted; on desktop only, collapsed
  picker that stays so after a reload. The picker scenario is in
  `desktop-real-backend` and not `desktop`: that project has no back end, and a
  deck opens behind a session.
- **`data-testid`**: gone compared with the opening baseline,
  `deck-card-remove`, `deck-cards-total` and `decks-detail-columns` (planned by
  A8), plus `deck-cards`, the container of the old list, which A8 had not
  listed and no test targeted; `deck-tables` replaces it.
  `decks-detail-crypt` and `decks-detail-library` disappeared too, but the
  census did not see them: they were passed as an argument to a
  function (`column(…, "decks-detail-crypt")`), not written in an attribute.
  The `deck-summary*` disappeared at closing, see below.

### Closing (F, 2026-11-06 and 2026-11-07)

- **Screenshots approved** by the user (P5): deckbuilder at 390px and at
  1440px, picker open and collapsed.
- **Legality of the desktop deckbuilder: a pill with a tooltip**, the user's
  choice at closing, in line with d23. The four-figure summary
  (`DeckLegalitySummary`) and the “Recalculate” («Recalculer») button disappear. The pill
  (`DeckLegalityBadge`) takes up the label of the preview's badge
  (“Illegal · library 39/60”, `legalityTag`) next to the meta; its
  tooltip (`role="tooltip"`, linked by `aria-describedby`, opened on hover
  or focus) gives the verdict with figures and date, then the Lot 5c detail
  (`DeckLegalityDetails`: reasons, banned and not-yet-legal cards, draft
  note, illegal active deck alert, version warning, unavailable
  and error states). The pill is a button: a click reloads the
  verdict, like `R`. A single server read, as before. Mobile keeps
  `DeckLegalityPanel`. What is lost on desktop: the detail is no
  longer readable without hovering, and the “illegal active deck” alert is no longer
  displayed up front; the “Illegal” pill next to “Active deck” stands in for
  it.
- **`data-testid`**: also disappear `deck-summary`,
  `deck-summary-verdict`, `deck-summary-crypt`, `deck-summary-library`,
  `deck-summary-groups` and `deck-summary-banned`, with the summary;
  `deck-builder-legality` and `deck-legality-refresh` stay, carried by the
  pill; `deck-legality-tooltip` is added. Closing baseline
  `docs/qa-baselines/testids-affichage-decks-cloture.txt`: 475 distinct
  literals, 42 per prop, 33 dynamic patterns. It is the one the
  check command in CLAUDE.md now targets.
- **Tests**: the Lot 5c vitest test (detailed legality on desktop) checks
  the pill, the tooltip and its `aria-describedby`; Lot 5c's e2e no. 14
  (`lot5c-symetrie.spec.ts`) checks that the detail is hidden then visible on
  hovering the pill.
- **User feedback on screen** (2026-11-07): the printings
  icon (`deck-card-merged`) opens and closes the detail, like the name,
  with `aria-expanded`; the `+` that asks for a choice only opens. Clan
  glyphs, too busy at 22px (Banu Haqim, Giovanni, Salubri), go to
  `--color-neutral-300` and grey anti-aliasing everywhere (`filter: opacity(1)`, which
  removes the coloured fringes of Chrome's subpixel anti-aliasing on Windows
  without creating a graphics layer), and grow in the tables: 26px in
  the crypt, 24px in the library. Variant E of a sample board of six settings; the
  font contains no simplified version of these symbols. Finally,
  addresses keep their colons in clear (`#/decks/id:1`,
  `#/chercher?deck=id:4`, instead of `id%3A1`): `hrefFor` no longer encodes `:`,
  which is allowed in a fragment, and reading always decodes, so that an old
  link with `%3A` still opens.
- **Pitfall noted**: the `real-backend` projects serve the `dist-real/` build
  and reuse an already running preview server; an `npx playwright test`
  without a prior `npm run build:e2e` runs on a stale build and fails on
  an identifier that is nonetheless present in the code. `npm run test:e2e` always
  rebuilds.
