# Handoff: deck display (crypt / library)

> Filed here on 2026-11-29. The `.dc.html` prototypes, screenshots (`screenshots/`) and design system (`nocturne/`) it mentions are in [`docs/design/`](../../../design/README.md).

Complements `MOBILE.md`, `DESKTOP.md`, `LOT7.md` and `CHERCHER.md`; describes only the reading and editing of a deck's composition. Same Nocturne tokens, same French copy, no new colour. Received on 2026-11-06 (archive “Révision page deck application.zip”, folder `design_handoff_deck_display/`), added here with no change of substance: the only touch-ups are listed at the end of the file, and the section “Fitting the code” points out what the handoff does not know about the current code.

Files: `Gurchon Hall Decks.dc.html` (both routes, `#/decks` and `#/decks/{key}`, sample data, sorting, groups and legality in the `<script>`), `DeckTables.dc.html` (the table component, editable or read-only, imported by the former), `Gurchon Hall Deck Page.dc.html` (first version of the deckbuilder alone, kept for reference). Screenshots: `screenshots/desktop/d22…d24`, `screenshots/1b-43`, `1b-44`.

## Purpose

A single, dense crypt + library table component, with krcg's icons. It replaces:

- `DeckCompositionColumns` in `DecksPage.tsx` (desktop preview of `#/decks`), in **read-only** mode;
- `DeckComposition` in `DeckDetailPage.tsx` (`#/decks/{key}`, desktop and mobile), in **editable** mode, read-only if the deck is archived.

The `.dc.html` files are rendering and behaviour references, not code to copy: they are recreated in React + TypeScript with what exists (`src/components`, hooks from `offline/vtes`, `useIsDesktop`, `useGuardedAction`, classes from `index.css`, Phosphor).

**Fidelity** high for the tables (sizes, colours, icons, density). The page header, master list and picker keep the structure of the code; only the differences below apply.

## Screens

### d22 · `#/decks`, list + preview (desktop ≥ 1024px)

- Flex layout, `gap` `--space-8` (22.4px). Master column `flex: 0 1 360px`, preview `flex: 1 1 560px`. Below 1024px, no preview, the row opens the deck (unchanged).
- Deck row, additions: on the right, the icons of the crypt's distinct clans (VTES Clans 18px, `--color-neutral-200`). Meta `#0001 · actif · combat · proxies autorisés · 12 / 80` (active · combat · proxies allowed · crypt / library). Desktop selection: background `--color-neutral-800` and 3px `--color-accent` left bar.
- Preview: kicker “APERÇU” (preview; 12px, uppercase, `letter-spacing: .06em`, `--color-neutral-300`), title 26px/500, meta 13px + legality badge (`.tag.tag-accent` “Legal” («Légal») or `.tag.tag-outline` “Illegal · crypt 8/12” («Illégal · crypte 8/12»)), `.btn-primary` button “Ouvrir le deckbuilder ↵” (open the deckbuilder), then `DeckTables` in read-only mode.

### d23, d24 · `#/decks/{key}`, deckbuilder

- Header unchanged in its logic: breadcrumb “← Decks · Deck actif · #0001”, title, meta, legality, Edit / status / Archive actions.
- Body in flex wrap, `gap` 16.8px. Tables `flex: 1 1 640px`, picker `flex: 0 1 300px; min-width: 260px`.
- **Collapsible** picker: `›` button (`.btn-ghost.btn-icon`) in its header; once collapsed, it becomes a vertical `.btn-secondary` button (`writing-mode: vertical-rl`) “+ Ajouter des cartes” (add cards). Crypt / Library tabs as a `.seg` (`label.seg-opt` + hidden radio).
- Mobile (1b-44): tables stacked, floating “Add cards” pill unchanged.
- Archived deck: `DeckTables` in read-only mode, no picker.

## `DeckTables` component (`editable: boolean`)

Outer grid `grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr))`, `gap` 16.8px: side by side from 2 × 440px, stacked below that.

Each section: background `--color-surface`, `border-radius` 8px, `box-shadow: var(--shadow-sm)`, `overflow: hidden`. Header: padding 11.2px 11.2px 8.4px, 1px bottom rule `--color-neutral-800`, title 16px/500 + total in `--color-accent-300`, stats on the right in 12px `--color-neutral-300`.

### Crypt

- Sorted by decreasing capacity.
- Header stats: groups (`G5–6`) and “cap. moy. 6.2” (average capacity).
- Column labels 11px, uppercase, `letter-spacing: .05em`, `--color-neutral-400`: Qté · Cap · Nom · Disc. · Clan · G.
- **34px** row, horizontal padding 11.2px, `gap` 8.4px, grid `[qté] 26px minmax(0,1fr) auto 30px 30px`.
  - qté (quantity): 78px (stepper) when editable, 26px (`2×`, 14px, `--color-neutral-200`) when read-only;
  - capacity: 22×22 round pill, background `--color-neutral-800`, `inset 0 0 0 1px var(--color-accent-700)`, 12px/600;
  - name: 14px, ellipsis, hover `--color-accent-200`;
  - disciplines: Ankha 22px, `gap` 5px;
  - clan: VTES Clans 22px, `--color-neutral-100`, `title` = clan name;
  - group: `G6`, 12px, tabular figures, right-aligned.

### Library

- Header stats: blood total, pool total, number of proxies (can be hidden).
- Groups by type, in this order: Master, Action, Action Modifier, Political Action, Ally, Equipment, Retainer, Combat, Reaction, Event.
- Group title: padding 11.2px 11.2px 5.6px; type icon (Ankha 18px; Master: `master.svg`, same size), name (12px uppercase, `.06em`, `--color-accent-300`), total (12px `--color-neutral-400`), and “· 7 trifle” for masters without a cost (12px `--color-neutral-500`).
- Rule under the title: 1px, margin 0 11.2px 2.8px, `linear-gradient(90deg, var(--color-accent-600), var(--color-neutral-700) 40%, transparent)`.
- **32px** row, grid `[qté] minmax(0,1fr) auto 28px 28px 24px`: quantity · name · disciplines (Ankha 20px) · required clan (VTES Clans 20px) · cost (Ankha 20px, `title` “2 réserve”, i.e. 2 pool) · proxies (`P2`, 11px `--color-neutral-500`, empty at 0).

### Common to both sections

- Zebra striping: odd rows `color-mix(in oklab, var(--color-neutral-800) 45%, transparent)`, even rows transparent, the index restarting at each section or group.
- Stepper: 22×22 buttons, 1px `--color-neutral-700` border, radius 4px, text `--color-neutral-200`; on hover border `--color-accent` and text `--color-accent-200`; value over 24px, 14px tabular. Placed **to the left** of the name.
- **Going to 0 removes the row**: the “Remove” button of `CompositionRow` disappears, and `−` is no longer disabled at 1.
- Several rows of a same card (language × set) are merged on display (sum of quantities and proxies). When editable, the stepper acts on the main row; the language / set detail and “convert proxies” move into a detail on clicking the name. **To be decided**, according to the handoff itself.
- Ankha glyphs (disciplines, types, costs): `color: var(--color-neutral-900)` and a light 1px `text-shadow` outline in all eight directions, in `--color-neutral-100`, because the glyphs are drawn dark on light. Clans: solid, `--color-neutral-100`.

## State

- `DecksPage`: unchanged (`selectedKey`, filter, term).
- `DeckView`: adds `pickerOpen` (desktop; the handoff advises keeping it in `localStorage`).
- `DeckTables`: stateless; receives `lines`, `editable`, `onSetQuantity(line, n)` (n = 0 → `removeDeckCard`, otherwise `saveDeckCard` with `proxyQuantity = min(proxy, n)`), and `showProxies` to hide the proxy column and total.

## Data expected by the handoff

For each row: `cardType`, `disciplines` (trigrams, the case carrying the level), `clan` (crypt) or `requiredClan` (library), `capacity`, `group`, `bloodCost`, `poolCost` (number or `"X"`). An unknown value is displayed without an icon, never as a raw letter.

## Nocturne tokens used

Colours: background `#161826`, surface `#232532`, text `#e9e9ed`, accent `#9184d9`, ramps `--color-neutral-100…900` and `--color-accent-200/300/600/700`. Spacing `--space-1` 2.8 · `-2` 5.6 · `-3` 8.4 · `-4` 11.2 · `-6` 16.8 · `-8` 22.4px. Radius 4 / 8 / 14px, shadow `--shadow-sm`. Inter: 26 (page titles), 16 (section titles), 14 (rows), 13 (meta), 12 (stats, kickers), 11 (column labels, proxies); weight 500 at most, 600 for capacity. The `styles.css` attached to the archive is identical, byte for byte, to `nocturne/styles.css`: it was not copied again.

## Fitting the code

Recorded on 2026-11-06 on `main` after the merge of the Search lot (#54). The handoff was designed without knowing what that lot delivered; these points are to be taken up in the implementation plan, not applied to the letter. They are, in `docs/lots/07c-affichage-decks/plan.md`, which is authoritative for data and rules.

1. **Fonts.** The handoff loads `ankha2.otf` and `vtes-clans.otf` from static.krcg.org under the names “Ankha” and “VtesClans”. The application already serves them itself, precached, as “Ankha VTES” and “VTES Clans” (`frontend/src/index.css`, classes `.glyph--ankha` and `.glyph--clans`). Nothing to add, and above all no call to static.krcg.org, which would break offline display.
2. Glyph table. The handoff asks for a module `features/decks/vtesGlyphs.ts`. It already exists in `features/search/glyphs.ts` (`disciplineGlyph`, `typeGlyph`, `costGlyph`, `clanGlyph`) with the `GlyphIcon` component of `features/search/Glyph.tsx`, and it is more complete than the handoff's extracts (Oblivion, Striga, Maleficia, virtues, Flight). To be shared between the two screens, for instance by moving it up into `src/components/`, rather than duplicated. The empty square in the Disc. column on d23 comes from the prototype's incomplete table.
3. Glyph colour, a contradiction with `CHERCHER.md`. Search displays Ankha glyphs solid, `--color-neutral-300`, whereas this handoff wants them dark with a light outline. A single rule must win for the whole application: to be decided.
4. **Text fallback.** This handoff forbids the raw letter for an unknown value; `Glyph.tsx` currently renders the code as `.glyph-fallback`. Same thing in `CHERCHER.md` (“Aucun repli texte”, no text fallback), so an existing deviation, not a new one.
5. **Data.** Everything the handoff asks for has been in the local mirror since the Search lot, but not in `LocalDeckCard` (`offline/vtes/overlay.ts`, which only carries card, language, set, quantities and name): capacity, group and clan are in `cards` (`CardRow`), types, disciplines and cost in `cardDetails` (`CardDetailRow`), the required clan in `clanRequirements`. The cost there is a `costType` / `costValue` pair and not two `bloodCost` / `poolCost` fields. No data needs to be added to the contract or to `/sync`. An **incomplete** mirror (server from before the Search lot, empty `cardDetails`) must remain readable: rows without icon or cost, like Search without its filters.
6. Merging the rows of a same card. The key of a deck row is card × language × set (Lot 4). Displaying a merged row with a stepper that acts on “the main row” requires defining that main row and what `−` does when it drops to 0 while another remains. An open point of the handoff, to be decided along with the detail on clicking the name.
7. Stepper and acquisition. `onSetQuantity` with `proxyQuantity = min(proxy, n)` is exactly what the current stepper of `CompositionRow` does: a `+` adds a real copy, which the server refuses if it is missing from stock. The handoff changes nothing there and mentions neither proxy nor acquisition (Lot 4b). Keeping this behaviour, or routing `+` through the picker's calculation (`computeAddedLine`, `useAddDeckCard`), is a decision to make, not a rendering detail.
8. Going to 0 removes the row. Removes the “Remove” button: check the `data-testid` values and the e2e tests that rely on it (`node scripts/testid-census.mjs --check …`), since a vanished identifier must be justified.
9. **Screenshots.** Those in the archive are JPEGs 909 to 924px wide, named `.png`, and the two “mobile” ones were taken at the same width as the desktop ones. They are added as `.jpg` under the folder's numbering, without touch-ups; they do not replace a rendering at 390px. Regenerating them from the prototypes with Playwright, as in the Search lot, remains possible.

## Touch-ups on adding

- Prototypes renamed following the folder's practice (`Decks.dc.html` → `Gurchon Hall Decks.dc.html`, `Deck Page.dc.html` → `Gurchon Hall Deck Page.dc.html`); `DeckTables.dc.html` keeps its name, which `<dc-import name="DeckTables">` looks for.
- Stylesheet pointed at `nocturne/styles.css` instead of `_ds/nocturne-…/styles.css`, and the loading of `_ds/nocturne-…/_ds_bundle.js` removed: neither was in the archive, and the prototypes already added do without them.
- Screenshots renamed: `desktop-01-liste-apercu` → `desktop/d22-decks-apercu.jpg`, `desktop-02-deck-crypte` → `desktop/d23-deck-crypte.jpg`, `desktop-03-deck-bibliotheque` → `desktop/d24-deck-bibliotheque.jpg`, `mobile-01-liste` → `1b-43-decks.jpg`, `mobile-02-deck` → `1b-44-deck.jpg`.

## Deviations retained at implementation

Deck display lot, closed on 2026-11-07; decisions and justifications in `docs/lots/07c-affichage-decks/plan.md` (P1 to P10, A1 to A8, deliveries).

- **Ankha glyphs**: the handoff's rendering (dark ink, light outline in all eight directions) applies to the whole application, Search included (P1). A ticked discipline box in Search changes the outline, no longer the glyph colour.
- **Merged rows** (point 6 of the fitting section): no “main row”. A card with a single language × set row keeps its stepper; with several, a `ph-stack` icon replaces it, which opens and closes the detail. For every card, the name opens a detail under the row with each language × set row, its stepper, “Remove from deck”, proxy conversion, then the free copies of other languages or sets and “A proxy” (P2).
- **`+`** (point 7): it takes from identical stock; if the same card remains in another language or set, it opens the detail so one can choose; otherwise it adds a proxy if the deck allows it; otherwise it is disabled, with the reason in a tooltip (P3). The handoff kept the real `+`, which the server refused on replay.
- **`−` at 1 removes the row**, as in the handoff, without confirmation; “Remove from deck” stays in the detail (P4).
- **Phone, 390px**: the crypt aligns its disciplines in columns, following a VDB screenshot provided by the user, on the row up to five columns and under the name beyond that; in the library, disciplines move under the name in 17px below a 440px section width (P5). Rendering approved on screenshots, for lack of a mock-up at this width. *Amended in Lot 13 (2026-11-21), at all widths*: only the four most widespread disciplines stay aligned, the following ones are packed per vampire; under the name, six at most per vampire, then “…”.
- **Library types**: Reflex, Power and Conviction come after Event; a multi-type card forms its own group, “Action Modifier/Reaction”, at the rank of its first type (P6).
- **“trifle”** counts the masters whose text contains the keyword, not the masters without a cost (A3).
- **Proxy column and total** shown if the deck allows them or if a row carries some (P8).
- **Deck row in the list**: clan icons and “crypt / library” at both widths, not only on desktop (P7). On desktop, the row selects and no longer opens; its arrow disappears.
- **Desktop preview**: the four-figure summary disappears, replaced by the badge and the table headers; the pool total (“réserve” in the handoff) is written “pool”, as elsewhere in the application.
- **Desktop deckbuilder header**: deck actions on the right; legality is the pill of d23, next to the meta, and the detail of the verdict (reasons, banned cards, alerts, Lot 5c) moves into its tooltip, on hover or focus. A click on the pill or `R` recalculates; the “Recalculate” button disappears.
- **Picker**: collapsed state remembered per device (`localStorage`), open by default; Crypt / Library tabs, Library by default, carried over to the mobile add sheet (P9). No picker for an archived deck.
- **Clan glyphs**: `--color-neutral-300` instead of `--color-neutral-100`, grey anti-aliasing, and 26px in the crypt, 24px in the library instead of 22 and 20: the detailed symbols (Banu Haqim, Giovanni, Salubri) were blurring. Colour and anti-aliasing apply to the whole application.
- **Unknown icon**: empty cell, name in a tooltip, in the tables; Search keeps its text fallback, an earlier deviation (A4).
- **Incomplete mirror**: library in a single group “details to come”, cards outside the catalogue in a group “Not in the local catalogue” (A5).
