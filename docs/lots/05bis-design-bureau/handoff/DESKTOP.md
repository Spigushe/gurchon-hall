# Handoff: desktop view (direction “3a”, centred)

> Filed here on 2026-11-29. The `.dc.html` prototypes, the screenshots (`screenshots/`) and the design system (`nocturne/`) it cites are in [`docs/design/`](../../../design/README.md).

Complements `MOBILE.md` (mobile, direction 1b). Same Nocturne tokens, same tone, same French
copy, same hooks/data. This document only describes what changes from
**≥ 1024 px** wide. Reference: 1440 × 900. Fidelity: **high**.

Files: `Gurchon Hall Bureau.dc.html` (section **3a**; ignore 3b, set aside),
`TopBar.dc.html` (top bar), `screenshots/desktop/d01…d09.png`.

## Breakpoint and layout
- `< 1024px`: mobile layout of `MOBILE.md` (tab bar at the bottom).
- `≥ 1024px`: top bar + content column **max-width 1200px centred**,
  vertical padding 28px (48px on Atelier / States). Below 1264px, horizontal
  padding 32px.
- No bottom tab bar on desktop.

## Top bar (replaces the tab bar)
Height 56px, `border-bottom:1px solid var(--color-divider)`, background `--color-bg`.
Inside aligned on the 1200px column, `gap:40px`:
1. Brand: “Gurchon Hall” 16px heading + “VTES” 11px kicker `--color-neutral-500`.
2. Tabs `gap:28px`, 14px: Atelier, Collection, Decks, Sync. Active =
   `--color-text` + underline `box-shadow: inset 0 -2px 0 var(--color-accent)`;
   inactive = `--color-neutral-400`, hover `--color-text`. Each tab carries its
   shortcut as a `kbd` (`G A`, `G C`, `G D`, `G S`).
3. On the right: sync alert **only when there is a problem** (13px `--color-accent-200`,
   `ph-fill ph-warning-circle`, “2 rejected · offline”), then global search
   field 280×34, `--color-surface`, radius md, kbd `/`.

## `kbd` style (visible shortcuts)
11px, `border:1px solid var(--color-divider)`, `border-radius:var(--radius-sm)`,
`padding:0 5px`, `line-height:17px`, colour `--color-neutral-400/500`. In an accent
button: border `--color-accent-700`. Render as `<kbd>` and hide
(`aria-hidden`) from the screen reader if the shortcut is also in `aria-keyshortcuts`.

Global shortcuts: `/` search · `N` new (entry or deck depending on the page) ·
`V` add a product · `G` then `A/C/D/S` navigation · `?` help · `Esc` closes a
panel · `⌘↵` / `Ctrl↵` validates a panel. Inactive when focus is in a field
(except `Esc`, `⌘↵`).

## Side panel (forms)
Replaces the mobile full-screen screens for: Edit an entry, New deck,
Add a product. `position:fixed; top:56px; right:0; bottom:0; width:460px`,
`background:--color-surface`, `box-shadow:--shadow-lg`, padding `28px 32px`, gap 24px.
The content behind goes to `opacity:.35` and is not interactive (`inert`).
Header: title 24px + kbd `Esc` + `ph-x`. Footer: actions aligned right,
secondary “Cancel” (divider border), primary accent outline with kbd `⌘↵`.
Fields on desktop: framed inputs 40px (`border:1px solid --color-divider`, background
`--color-bg`, focus = accent border) instead of the mobile underlined fields; steppers
36px; language chips 34px. Focus trapped in the panel, focus returns to the triggering
element on close. Entry: slide from the right 200ms.

## Screens

**d01 · Deckbuilder** (route `deck`, merges DeckDetailPage + CardPicker + legality).
Header: breadcrumb “← Decks · Active deck · #0001”, title 30px; on the right the verdict
(2px accent rule, “Deck legal” 16px `--color-accent-200`, 12px summary of the counts) and
the “Recalculate” button kbd `R`. Body in a `7fr / 5fr` grid, gap 40px:
- Left, the deck: crypt in 36px lines (`×n` | name | clan · disciplines | capacity);
  library grouped by type over 2 columns, 34px lines; remaining groups collapsed
  (“expand all”). The line just changed is tinted
  `color-mix(accent 12%)` with “+2 just now” ~3s.
- Right, the picker **always visible** (`border-left` divider, padding-left 32px):
  field focused by `/`, selected card at the top (KRCG image 112×156, type,
  “in collection 6 · in the deck 6”, 32px stepper, “Add” kbd `↵`), then the
  other results in 40px lines, shortcut legend at the foot
  (`↑↓` browse, `+ −` quantity, `↵` add, `Esc` clear).
Each addition = one queued `addDeckCard` operation (no basket on desktop).

**d02 · Collection** (route `stock`). Header title + totals; buttons “Add a
product” `V` and “Add a card” `N`. Underline tabs All / Crypt /
Library / Proxy with counters, on the right the language selector and a text
filter kbd `F`. **Table**: columns `Name (2.1fr) · Type 110 · Clan / discipline (1.3fr) ·
Cap./cost 96 · Language 72 · Copies 64 · Decks 64 · Notes (1.5fr)`, gap 16, header 34px
12px `--color-neutral-500`, rows 42px separated by a rule. Sort by clicking the header
(accent caret on the active column). Row hover: background `color-mix(text 7%)` and
floating preview of the KRCG image (180×251, `--shadow-lg`) anchored under the name after
300ms. **Double-click on Copies**: input 56×30 accent border, `↵` validates
(`saveStock`), `Esc` cancels; the Notes column shows the help during editing.
`↵` on a selected row opens d03. “Decks” = number of decks using the
card (local computation).

**d03 · Edit an entry**: side panel. Language (chips), copies, proxy
switch 40×24, notes, “Used in” (list of decks), “Remove” on the left of the footer.

**d04 · Decks** (route `decks`). Grid `380px / 1fr`, gap 48. Left: title, “New”
button `N`, tabs In progress / Archived / All, list (active item = background
`--color-accent-900` + 2px accent rule on the left). Right (`border-left`): preview of
the selected deck, title 30px, verdict, 4 figures (crypt, library, groups,
banned), crypt and library by type in two columns, “Open the
deckbuilder” button `↵`.

**d05 · New deck**: side panel, Name and Archetype fields, note as a quotation
(divider rule), primary “Create and open” `⌘↵` → opens d01.

**d06 · Sync** (new route `sync`, dedicated tab). Grid `1fr / 440px`.
Left: state (title 30px “Offline” / “Syncing…” / “Everything is up to
date”), “Sync now” button `S` (disabled offline), rejected block,
Rejected list (selection = accent-900 background) then Pending (40px lines, time on the
right). Right: `--color-surface` card with the correction of the selected
operation (CorrectionForm) and the actions Discard / Resend as is / Resend
the correction `⌘↵`.

**d07 · Add a product**: side panel; product search with results in a
framed list (accent-900 selection), language, number (1–1000); primary
“Add 77 cards” with the number of cards in the product.

**d08 · Atelier** (route `home`). Grid `1fr / 340px`, gap 72. Left: date kicker,
title 40px, 3 figures 36px, alert (if problem), “In progress” table
(name 18px | counts | legality | arrow). Right: main shortcuts, faded rule,
catalogue state.

**d09 · States**: same layout; empty (title 24px + 2 buttons), loading (table
skeleton, rows 42px, bars 12px `--color-neutral-900`), 404.

## Card images (KRCG)
Two URL forms, same name normalisation (lowercase, no accents or non-alphanumeric
characters: `Govern the Unaligned` → `governtheunaligned`, `.44 Magnum` → `44magnum`):
- **Generic lookup** (picker, collection preview without a known set):
  `https://static.krcg.org/card/<nom>.jpg`
- **Card of a precise set** (collection entry attached to an edition, contents of an
  added product): `https://static.krcg.org/card/set/<set>/<nom>.jpg`:
  e.g. `https://static.krcg.org/card/set/jyhad/44magnum.jpg`. If the set's image
  does not exist (404), fall back to the generic URL.
KRCG also exposes the image URL in its card API, to be preferred if available. Lazy loading, `alt` = card name,
background `--color-neutral-900` during loading; offline, hide the preview (do not
precache all the images). Add `static.krcg.org` to the CSP `img-src`.

## Repo files concerned
Same files as `MOBILE.md`, plus: `App.tsx` (top bar + breakpoint),
new `features/sync/SyncPage.tsx` (d06), a shared `useKeyboardShortcuts` hook,
a shared `SidePanel` component (d03, d05, d07), a `CardImage` component (KRCG).
