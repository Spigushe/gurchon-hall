# Lot 5, Nocturne design pass: implementation plan

> Status: closed, Lot 5 delivered; paths of the former `docs/design-handoff-mobile/` replaced on 2026-11-29 by their current location
> Lot: 5, Mobile design pass
> See also: [handoff/MOBILE.md](handoff/MOBILE.md)

Implementation brief for the handoff `docs/lots/05-design-mobile/handoff/MOBILE.md` (direction “1b”,
Nocturne system), written before any implementation, on the same principle as
`docs/lots/03-sync/brief.md`: it breaks down the work, says who carries it and lists
what can break. The visual content itself (colours, type, screen drawings)
stays in the handoff and in `docs/design/nocturne/`, which are
authoritative; this document is not a paraphrase of them but a marching order.

Reminder of scope, as set by the handoff: ten screens plus the empty /
loading / not-found states, without any change of behaviour, same
routes, same data, same offline semantics. Only layout, type, colour,
spacing and navigation chrome move.

**This lot delivers the mobile display.** The handoff (`docs/lots/05-design-mobile/handoff/MOBILE.md`) is
phone-first and covers no dedicated desktop layout; the Lot 5 implementation
therefore stays in a single column, with no layout break beyond the existing centring
(`max-width: 560px`). The desktop layout is the subject of a separate handoff
(`docs/lots/05bis-design-bureau/handoff/DESKTOP.md`), and its implementation is a separate lot,
**Lot 5bis** (`docs/lots/05bis-design-bureau/plan.md`).

## What this lot does not touch

No Alembic migration, no Pydantic schema, no route. The OpenAPI
contract does not move by a single operation. The **architecte-contrat** and the
**backend-fastapi** therefore have no role in this lot, and nothing here
justifies calling on them.

Only one point of vigilance on this subject: the **Search** tab of the new
tab bar (search in the full catalogue, beyond the owned
collection) has neither a client route nor a screen today: `frontend/src/app/routes.ts`
only knows `home`, `stock`, `decks` and `deck`. The handoff knows it and
explicitly asks to keep the tab disabled (45% opacity) rather than
implementing or removing it. This lot therefore does not build this screen. The
day it is built (online catalogue search, potentially beyond the
already existing `GET /cartes`), it will be a separate lot with a role for
the contract architect if the contract has to change: but nothing suggests so for
now, `GET /cartes` already covering catalogue search on the API side.

## Breakdown into ordered steps

Order designed so that the foundations precede the screens, and so that screens
sharing a component or a pattern (full-screen sheet, language chip,
accent-edged rule) are handled one after the other rather than in
disorderly parallel. Each step ends independently testable
(`npm run lint`, `npm run test`) before moving on to the next.

| # | Step | Main files | Depends on |
| --- | --- | --- | --- |
| 1 | Dependencies and font | `frontend/package.json`, Inter font | — |
| 2 | Tokens and global classes | `frontend/src/index.css` | 1 |
| 3 | Shell and navigation | `frontend/src/App.tsx`, `frontend/src/app/Link.tsx`, manifest (`vite.config.ts`) | 2 |
| 4 | Atelier (home) | `frontend/src/features/home/HomePage.tsx`, `CatalogPanel.tsx` | 3 |
| 5 | Decks (list) + New deck | `frontend/src/features/decks/DecksPage.tsx` | 3 |
| 6 | Collection | `frontend/src/features/stock/StockPage.tsx`, `StockList.tsx` | 3 |
| 7 | Edit an entry | `frontend/src/features/stock/StockForm.tsx`, `useLanguageOptions.ts` | 6 |
| 8 | Add a product | `frontend/src/features/stock/BundleDeposit.tsx` | 7 |
| 9 | Deck detail + legality | `frontend/src/features/decks/DeckDetailPage.tsx`, `DeckComposition.tsx`, `DeckLegalityPanel.tsx` | 5 |
| 10 | Add (card picker) | `frontend/src/features/catalog/CardPicker.tsx`, `frontend/src/features/decks/AddDeckCardForm.tsx` | 7, 9 |
| 11 | Sync and correction | `frontend/src/features/sync/SyncStatusBar.tsx`, `RejectedOperations.tsx`, `CorrectionForm.tsx` | 3 |
| 12 | Empty / loading / not-found states | empty branches of the components above, `App.tsx` (`not-found` route) | 4 to 11 |
| 13 | Non-regression and lot validation | existing vitest/Playwright suites, manual PWA check | 1 to 12 |

Justification of the groupings and the order:

Steps 1 to 3 are a strict prerequisite: as long as the Nocturne variables
do not exist in `index.css` and the tab bar does not exist in `App.tsx`,
no individual screen can be restyled without work to be redone afterwards.
Step 3 also takes with it the removal of the old `.nav` (row of tabs at the
top) and of the permanent `.topbar` (network pill + `SyncStatusBar`
always visible): the handoff replaces them with the bottom tab bar and with a
conditional alert on the Atelier (step 4), so the two changes are
linked and must land together, without an intermediate screen where the top
bar would have disappeared with nothing replacing it.

Steps 4 and 5 come before the Collection and the deck detail because
they are the entry points of the tab bar and introduce no
new pattern (rows with a separating rule, chips): they serve as
calibration before the busier screens.

Steps 6 to 8 go together because they share the language chip
pattern (selectable chip, `Other ⌄` opening `useLanguageOptions`) introduced
on the “Edit an entry” screen (7) and reused as is on “Add a
product” (8); the Collection (6) must come first since it is what opens
the editing form.

Step 9 (deck detail) is handled after the deck list for the same
entry-point reason, and before step 10 because the card picker
(“Add”) opens from a deck's detail.

Step 10 is deliberately isolated and placed late: it is the only one where the
mock-up changes the interaction mechanics, not just the dressing (see
§ Risks, point on the picker). It needs the language chips (7) and
the deck detail (9) to exist already.

Step 11 (sync, rejected operations, correction) is independent
of the rest visually (three components already self-contained) but depends on
the shell (3) for its entry point: the Atelier alert and the Sync
screen it opens.

Step 12 is not one more screen but a cross-cutting pass: each
component touched in steps 4 to 11 has an empty branch, a
loading branch or (for `App.tsx`) a not-found branch that must receive the
same visual treatment (skeletons, status pill) once the “full” shape of
the screen is stabilised: handling it earlier would mean doing the work
twice if the structure of the full screen changes again.

## Split by agent

The work falls almost entirely to **frontend-react**: components,
JSX, CSS classes, `index.css`. Two agents have a one-off role, not a
cross-cutting one.

**pwa-offline** steps in on two precise points, both tied to the pilot
objective “app shell in cache” (CLAUDE.md § 3):

- precaching the Inter font and the Phosphor icons. Today,
  `frontend/vite.config.ts` only precaches
  `**/*.{js,css,html,svg,png,ico,webmanifest}` (no font) and the project
  loads no external font (`system-ui, sans-serif` in `index.css`,
  no font dependency in `package.json`). If the font is
  self-hosted (recommended for a shell that must display offline from
  the first load, rather than Google Fonts in `runtimeCaching`, which
  assumes a first visit online), the extension of the font
  files (`woff2`) has to be added to `globPatterns`, or the files listed in
  `additionalManifestEntries`. An explicit choice between self-hosting and Google
  Fonts + `runtimeCaching` is a deliverable of this step, not an execution
  detail;
- consistency of the PWA manifest (`theme_color: "#1a0410"`,
  `background_color: "#1a0410"` in `vite.config.ts`) with the new
  Nocturne background (`--color-bg #161826`). A manifest whose theme colour no
  longer matches the real background of the app shell is the kind of gap that
  Chrome DevTools flags in the Application panel: to be checked at step 13.

**qa-tests** steps in for non-regression, not to write new
behaviour scenarios (no behaviour changes). Two angles:

- check after each step that the existing suites stay green and that
  every `data-testid` touched is indeed kept: 108 occurrences today
  spread over 17 files of `frontend/src/`, counted before this lot to
  serve as a landmark. The most exposed suites: the vitest component
  tests (`frontend/tests/unit/App.test.tsx`,
  `frontend/tests/unit/ui/stock.test.tsx`, `ui/decks.test.tsx`,
  `ui/sync.test.tsx`) and two Playwright e2e tests that bear directly on the
  shell (`frontend/tests/e2e/installability.spec.ts`,
  `frontend/tests/e2e/offline-app-shell.spec.ts`);
- decide, at step 10 in particular, on what must stay identifiable:
  the current picker (`CardPicker.tsx`, catalogue search) and the
  add form (`AddDeckCardForm.tsx`, stock search, one addition
  at a time) are two distinct components with their own `data-testid`
  (`card-picker-*` on one side, `deck-card-*` on the other); the handoff
  merges them into a single multi-selection screen (“basket”). The merge must
  decide which `data-testid` survive before being coded, not after —
  qa-tests is the right agent to settle this point with frontend-react before
  the component is rewritten, rather than discovering afterwards that a
  test targets a vanished testid.

  *Settled during the lot*: the merged picker has no basket, it adds one card
  at a time (`docs/lots/05-design-mobile/decisions.md`).

## Risks and points of attention

**Removal of `color-scheme: light dark`.** `frontend/src/index.css` today
declares a light theme and a dark theme (`@media
(prefers-color-scheme: dark)`), and Nocturne is an exclusively dark
system. The handoff says so explicitly: removing light mode is a
decision to be taken knowingly, not an oversight to be fixed
later. It is recorded by this plan at step 2: the lot delivers a
dark-only app, a possible light ramp derived from Nocturne remaining
future work not planned here.

**Removal of `--ok-*` / `--ko-*` / `--warn-*` / `--info-*`.** These variables
and the classes that rest on them (`badge--ok`, `badge--ko`, `badge--pending`,
`badge--info`, `panel--alert`, `panel--danger`, `network-status--online`,
`network-status--offline`) are used in six component files
(`DeckDetailPage.tsx`, `DecksPage.tsx`, `RejectedOperations.tsx`,
`DeckLegalityPanel.tsx`, `DeckComposition.tsx`, `StockList.tsx`) in addition to
`index.css`. Nocturne replaces them with the accent ramp and with text rather
than colour (“the design uses no status green/red”). This
is therefore not a pure CSS pass: each use of these classes in the
six files must be reviewed and reworded (accent-toned warning, explicit
label) at the step where that file is handled: the step table above
already spreads these six files over several steps (5, 6, 9, 11), so the
risk is to treat `index.css` in one block at step 2 by removing the
variables before the files that consume them are ready to do
without. Chosen solution: keep the old variables in place until
the last of the six files is converted, and only remove them at the end
of step 11.

**The Search tab.** Covered above: stays disabled, no screen, no
route. The concrete risk is that a badly designed tab bar component makes it
clickable by mistake (active link instead of a simple disabled visual item).

**The fate of `CatalogPanel`.** A point not explicitly covered by the handoff:
`CatalogPanel.tsx` (status of the local catalogue and “Update the
catalogue” button) lives today on `HomePage.tsx`. The Atelier mock-up
provides a read-only footer line (“Catalogue up to date — 3,812
cards, synced at 20:41”) but provides no visible update
action. Removing the button would be a change of behaviour (no way
to re-download the catalogue from the UI), which the handoff
otherwise rules out. To be settled explicitly at step 4 rather than improvised: either
the footer becomes clickable and opens the full state of `CatalogPanel`,
or the button stays visible in compact form. A decision for
frontend-react, to be documented in the component when it is written.

**The card picker (step 10).** This is the deepest restructuring
of the lot. Today, `AddDeckCardForm.tsx` searches owned stock and
sends one `saveDeckCard` per submission; `CardPicker.tsx` (used elsewhere
to choose a card from the catalogue) is a separate component. The handoff
asks for a single screen searching the full catalogue (a card absent from
the collection shown but not selectable as “in collection”),
with a basket area that accumulates several lines before a single
save gesture: each line of the basket becoming, on save, a queued
`addDeckCard` operation. The handoff describes this as a pure
interaction change (no new offline action, `useVtesOffline().actions`
unchanged), but it is the only step where the JSX cannot be limited to
changing class names: two components have to be merged and a new
local state introduced (the basket, explicitly provided for in the handoff's § “State
Management”). To be handled last among the screens, with
qa-tests involved from the design stage rather than after the fact.

*Settled during the lot*: the merge took place, but without a basket. The screen adds one
card at a time, like the old form, and each addition is queued as soon as it is
validated. The handoff's basket is not taken up (`docs/lots/05-design-mobile/decisions.md`).

**New dependency `@phosphor-icons/react`.** Absent from
`frontend/package.json` today. Adding it goes through `npm install` on the
frontend-react side; then check that `npm run build` and the e2e bundle
(`npm run build:e2e`) do not suffer in size or in tree-shaking (the
Phosphor icons are imported by name, not as a block).

**Inter font.** Covered in the pwa-offline paragraph above: a choice between
self-hosting (precached, consistent with the pilot objective of offline from the
first opening) and Google Fonts on a CDN (simpler, but depends on the
network at first load, contrary to the spirit of § 3 of CLAUDE.md). This
plan recommends self-hosting.

**List sorting remains case- and accent-sensitive** (known debt,
`docs/lots/00-02-socle/decisions.md`, not handled by Lot 2): this lot does not fix it, it only
re-dresses the lists that expose it (Collection, Decks). Not to be
mistaken for a regression introduced by the redesign.

## Added during the lot: acquisition from a deck (Lot 4b)

During the lot, the backend gained the `acquired_quantity` field on deck line
writes (`docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`). The handoff draws neither
of the two screens concerned: they are designed here, in the Nocturne
language, from existing components. It is not a change of
behaviour from the redesign, it is a new behaviour dressed like the rest.

- **Offline layer** (before steps 9 and 10, pwa-offline agent): `acquired_quantity`
  in the actions and the queue, stock entry created or incremented
  optimistically in the mirror, same bound on the client side, `settled`, the tests' fake server.
- **Step 10, picker and adding a line**: each added line carries a number of
  copies and an **“owned” counter** (`Stepper`, from 0 to the number of copies).
  Unowned copies are proxies: `proxy_quantity = copies − owned`.
  At 0 owned, the whole line is proxies, which requires `proxy_allowed` on the
  deck (otherwise the counter is locked at the number of copies, and the deck refuses
  the addition as today). Owned copies are taken first from
  available stock; only the shortfall is acquired (`acquired_quantity`), which
  makes it possible to build a deck already assembled before the application without counting
  twice a copy already in the collection. No “not in collection” refusal when
  the shortfall is acquired or put as proxies.
- **Step 9, deck detail**: on a line with proxies, a “No longer a proxy” action
  with a counter (from 1 to `proxy_quantity`): `proxy_quantity` goes down by n and
  `acquired_quantity` is n. Visible only if the line has proxies and the
  deck is neither archived nor deleted.
- **Step 13**: an e2e against the real backend (deck built offline with acquisition,
  then replay), and the vitest tests of the two counters, bounds included.

*Found while taking up step 10*: `useAvailableStock` reads availability from
IndexedDB through `liveQuery` (Dexie), therefore asynchronously. A test that chains
several clicks without letting this first read resolve fails through a race,
not through a defect of the component: to be covered by a `waitFor` before the clicks rather
than by a synchronous assertion (no change on the application code side).

## Lot completion criterion

Taken from the Lot 0 criterion (CLAUDE.md § 3) and adapted to a pass that does not touch
offline in depth but modifies its visible shell:

- `npm run lint` and `npm run test` (vitest) green, without deleting or
  renaming a test to make the suite pass;
- `npm run test:e2e` (Playwright, including the 13 tests against a real
  backend in `frontend/tests/e2e-real/`) green without any scenario change —
  only selectors broken by a vanished `data-testid` would justify a
  change, and that case is precisely what step 13 must check does
  not happen;
- all the `data-testid` counted before the lot (108 occurrences, 17 files)
  still present, or their disappearance justified and recorded with qa-tests
  (case of the picker, step 10);
- manual PWA installability check redone (Application panel of
  Chrome DevTools: manifest without warnings, service worker *activated*,
  real network cut) since `App.tsx`, `index.css` and potentially
  `vite.config.ts` (manifest, font precache) change: a shell that
  recompiles differently deserves to have what was validated in
  Lot 0 rechecked, not assumed to hold;
- no regression on the points already settled by previous lots:
  case/accent-insensitive search (`docs/lots/05-design-mobile/decisions.md`), legality read-only
  and online only, offline queue unchanged in its mechanics.

## Follow-up

This document is a lot entry plan, not a decision journal in the sense
of `docs/lots/05-design-mobile/decisions.md`. Once Lot 5 is closed, the trade-offs worth
it (fate of `CatalogPanel`, self-host vs CDN choice for Inter, `data-testid`
kept for the merged picker) are meant to move to `docs/lots/05-design-mobile/decisions.md` and
`docs/roadmap.md`, as for previous lots.
