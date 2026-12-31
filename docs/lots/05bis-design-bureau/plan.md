# Lot 5bis, Nocturne desktop design pass: implementation plan

> Status: closed, Lot 5bis delivered (PR #17); document of its time, paths from before the renaming at step 15
> Lot: 5bis, Desktop design pass
> See also: [handoff/DESKTOP.md](handoff/DESKTOP.md), [../05c-symetrie/plan.md](../05c-symetrie/plan.md)

> **Path renamed at step 15**: this plan was written and followed throughout the lot
> citing `docs/design-handoff-mobile/`, the real path until step 15, where the folder
> became `docs/design-handoff/` (`README.md` + `MOBILE.md` + `DESKTOP.md`, see
> “Step 15” below). On 2026-11-29, `docs/design-handoff/` became
> `docs/design/`, and the handoffs joined their lot's folder
> (`docs/lots/05-design-mobile/handoff/MOBILE.md`,
> `docs/lots/05bis-design-bureau/handoff/DESKTOP.md`). The references to the handoff were
> updated that day; the “Step 15” section keeps the names of the time.

Implementation brief for the handoff `docs/lots/05bis-design-bureau/handoff/DESKTOP.md` (direction
“3a”, Nocturne system), written before any implementation, on the same principle as
`docs/lots/03-sync/brief.md` and `docs/lots/05-design-mobile/plan.md`: it breaks down the work, says
who carries it and lists what can break. The visual content itself (colours, type,
screen drawings) stays in the handoff, which is authoritative; this document is not a
paraphrase of it but a marching order.

Reminder of scope, as set by the handoff: `DESKTOP.md` **complements**
`docs/lots/05-design-mobile/handoff/MOBILE.md` (mobile, direction “1b”, delivered in Lot 5), same
French copy, same Nocturne tokens, same hooks and data, no change of
behaviour. It only describes what changes from **≥ 1024 px**: a top bar
replaces the bottom tab bar, the full-screen sheets become side
panels, and three screens (Deckbuilder, Collection, Decks) go from one column to a
master/detail or two-column layout. Below 1024 px, nothing moves:
Lot 5 remains the reference implementation.

## What this lot does not touch

No Alembic migration, no Pydantic schema, no API route. The OpenAPI contract
does not move by a single operation. The **architecte-contrat** and the **backend-fastapi**
therefore have no implementation role here. This statement holds only on one condition,
checked on 2026-09-28 in `backend/app/schemas/catalog.py` and
`frontend/src/offline/vtes/refresh.ts`: the handoff displays data that the local mirror
does not contain, and this lot **leaves them aside** instead of widening the contract.

| Data requested by the handoff | Where | In the mirror? | Fate in Lot 5bis |
| --- | --- | --- | --- |
| clan, capacity, group | d01, d02 | yes (`CardRow.clanName`, `capacity`, `groupCode`) | displayed |
| generic card image | d01, d02 | yes (`CardRow.imageUrl`, from `CardSummary.image_url`, itself the krcg URL) | displayed |
| disciplines | d01 (crypt), d02 “Clan / discipline” | no (`CardRead` only, outside the mirror) | column reduced to the clan |
| library type(s) | d01 and d04 “library grouped by type”, d02 “Type” | no | Crypt / Library category instead, without grouping by type |
| cost | d02 “Cap./cost” | no | capacity only for the crypt, empty for the library |
| image of a precise printing | d02 (entry attached to a set), d07 | no: `card_printing.image_url` exists in the database but is not exposed | generic image only |

**Decided with the user (2026-09-28): the gap is accepted and postponed to the Search
lot**, as in Lot 5 (“the mirror has neither clan nor capacity; filled by the Search
lot”, `docs/lots/05-design-mobile/decisions.md`). Lot 5bis therefore delivers the reduced columns and
sections of the last column of the table above, without waiting for
the mirror to be enriched. Filling the gap belongs to the **Search** lot
(`docs/lots/07b-chercher/brief.md`), which already plans to enrich `CardListItem` with types,
disciplines and cost, with a version upgrade of the Dexie mirror: the order between the two
lots is not reversed, the contract architect has no role in Lot 5bis. Do not
rebuild this data on the client side from something else.

**No mobile design along the way (decided on 2026-09-29).** If this lot
introduces a screen, an action or an interaction specific to desktop that has no
equivalent under 1024 px, it delivers and carries on. It does not have to ask itself at each screen
“does this exist on the mobile side?”, nor to open a mobile design work site to
fill the gap. Catching up is the role of **Lot 5c** (`docs/lots/05c-symetrie/plan.md`),
which audits the functional symmetry between the two modes once both passes are
delivered, in both directions. This framing also applies the other way round: an action that
mobile offers today and that the desktop layout does not take up is a gap
like any other, dealt with in Lot 5c and not here. Corollary: no gap journal
is expected from this lot, the audit will be made on the delivered code, not on the lot's memory.

The client route `sync` (`/#/synchronisation`) already exists
(`frontend/src/app/routes.ts`, delivered during Lot 5 for the full-screen
`SyncPage.tsx`): this lot creates no route, it adds a top bar tab that
points to it and a two-column layout beyond 1024 px.

A point of vigilance carried over from Lot 5: the **Search** tab still has neither route nor
screen (`GET /cartes` already covers catalogue search on the API side, but nothing on the client side).
The desktop handoff does not build it either: the top bar's `/` shortcut
opens the **existing** search (in the current screen), not a new catalogue screen.

**Decided with the user (2026-09-28)**: the handoff draws in the top bar a
*global* search field (280 × 34, kbd `/`), present on all screens, whereas
the Collection additionally has its own filter (kbd `F`) and neither the Atelier nor
Sync have a search to delegate to. The top bar field
delegates to the search of the current screen (Decks: list filter; Deckbuilder:
picker; Collection: same filter as `F`) and, on the Atelier and Sync, leads
to the Collection with the typed text, solution (a) of the choice initially posed here, which
invents no screen. This behaviour is a **temporary fallback**: the user
confirms that Search remains a screen planned for a later lot
(`docs/lots/07b-chercher/brief.md`), not an abandonment. When that lot delivers the
Search screen, it will have to **repoint** the top bar's global field to Search (at
least for the Atelier and Sync, which have no other search of their own) instead
of the Collection: to be carried by that future lot, not by Lot 5bis, but to be kept in
mind so as not to code this fallback as a final choice (avoid for example coupling
the label or the shortcut to “Collection” in a way that would make repointing
costly).

## Breakdown into ordered steps

Same logic as Lot 5: the shared foundations (breakpoint, cross-cutting
components) before the screens, and the screens sharing a pattern (side panel,
keyboard shortcuts) handled together. Each step ends independently testable
(`npm run lint`, `npm run test`) before moving on to the next.

**Prerequisite: Lot 5 is closed.** Its step 13 is done (check of
2026-09-28): 25 Playwright tests green (9 `chromium`, 16 `real-backend`, acquisition
e2e included), 247 vitest tests, `data-testid` counted (170 occurrences over
23 files). Only the manual PWA check in Chrome DevTools remains to be done by
the user. Lot 5bis is measured against this validated state, once Lot 5 is committed.
Caution: these 25 tests run as `Desktop Chrome` (1280 × 720), not at mobile
width. Step 0 below fixes this point before any breakpoint.

| # | Step | Main files | Depends on |
| --- | --- | --- | --- |
| 0 | Test widths fixed (mobile and desktop) | `frontend/playwright.config.ts`, mobile reference screenshots | close of Lot 5 |
| 1 | Breakpoint, top bar and `kbd` style | `frontend/src/App.tsx`, `frontend/src/index.css` | 0 |
| 2 | `useKeyboardShortcuts` hook and navigation shortcuts (`G` then `A/C/D/S`, `?`) | new file under `frontend/src/components/` (or `app/`), `App.tsx` | 1 |
| 3 | Side panel (d03, d05, d07) and desktop fields (framed inputs 40 px, steppers 36 px, chips 34 px) | `frontend/src/components/Sheet.tsx` extended, or `SidePanel.tsx` reusing it; `Stepper.tsx`, `LanguageChips.tsx`; `index.css` | 1 |
| 4 | `CardImage` component (KRCG images) | new `frontend/src/components/CardImage.tsx` | — |
| 5 | Atelier (d08) | `frontend/src/features/home/HomePage.tsx` | 1, 2 |
| 6 | Decks, master/detail (d04) | `frontend/src/features/decks/DecksPage.tsx` | 1, 2 |
| 7 | New deck (d05) | `DecksPage.tsx` (creation sheet) | 3, 6 |
| 8 | Collection, table view (d02) | `frontend/src/features/stock/StockPage.tsx`, `StockList.tsx` | 1, 2, 4 |
| 9 | Edit an entry (d03) | `frontend/src/features/stock/StockForm.tsx` | 3, 8 |
| 10 | Add a product (d07) | `frontend/src/features/stock/BundleDeposit.tsx` | 3, 8 |
| 11 | Deckbuilder (d01) | `DeckDetailPage.tsx`, `DeckComposition.tsx`, `DeckLegalityPanel.tsx`, `CardPicker.tsx`, `AddDeckCardForm.tsx` | 2, 3, 4, 6; `data-testid` decision taken with qa-tests |
| 12 | Sync, two columns (d06) | `frontend/src/features/sync/SyncPage.tsx`, `CorrectionForm.tsx`, `RejectedOperations.tsx` | 1, 2 |
| 13 | Empty / loading / not-found states (d09) | empty branches of the components above, `Loading.tsx`, 404 screen of `App.tsx` | 5 to 12 |
| 14 | Non-regression and lot validation | vitest/Playwright suites at both widths, desktop scenarios, manual PWA check | 0 to 13 |
| 15 | **Merging the handoff folders** | `docs/design-handoff-mobile/` → single folder, `CLAUDE.md` | 14 |

Justification of the groupings and the order:

Step 0 exists because the Playwright suite does **not** run today at mobile
width: both projects of `frontend/playwright.config.ts` (`chromium` and
`real-backend`) use `devices["Desktop Chrome"]`, that is 1280 × 720, above the
1024 px threshold. As soon as step 1 sets the breakpoint, the whole existing suite
would switch to the desktop layout (bottom tab bar absent, `nav-home`,
`nav-stock`, `nav-decks` to be found again in the top bar) and mobile non-regression
would no longer be checked by anyone. An explicit mobile width therefore has to be set
for the existing projects before the breakpoint (for example 390 × 844) and desktop
projects added (1440 × 900, the handoff reference) that will only take the
scenarios of step 14. The mobile reference screenshots taken at the same time
serve the “no mobile regression” criterion at the end of the lot.

Steps 1 to 4 are a strict prerequisite, as in Lot 5: as long as the top bar and
the breakpoint do not exist in `App.tsx`/`index.css`, no screen can be adapted
without work to be redone afterwards. The `kbd` style joins step 1 and not step 2: the
top bar displays it on each tab (`G A`, `G C`…), it cannot be delivered
without it. The side panel and `CardImage` are factored out before the screens that
use them rather than rewritten on each screen (panel at steps 7, 9, 10; `CardImage`
at steps 8 and 11). Steps 5, 6, 8 and 12 depend on step 2 because each of
these screens carries its shortcuts (`N`, `V`, `F`, `S`, `↵`).

The side panel is not a component to write from scratch: `Sheet.tsx` (Lot 5) already
carries `role="dialog"`, `aria-modal`, closing on Esc and focus on the title at
opening. It lacks what the desktop handoff requires: trapped focus, focus returning
to the triggering element, `inert` background at 35% opacity, action footer with `⌘↵`,
slide-in entry. In line with the “a single component” principle (§ Risks),
step 3 extends `Sheet` with a desktop layout driven by the media query, or creates
a `SidePanel` that wraps it; it does not duplicate its logic. Trapped focus and
focus return would also benefit mobile: enabling them there is a change of
mobile behaviour, to be declared against the non-regression criterion. The desktop field styles
(framed inputs, steppers, chips) are described by the handoff in the panel
section but are also used by the Deckbuilder's picker: they are set here, hence the
dependency of step 11 on step 3.

Steps 5 to 7 (Atelier, Decks, New deck) come first among the screens:
they are the entry points of the top bar and they introduce no pattern that
the following steps do not already know. Step 7 follows step 6 and not only
step 3, because both modify `DecksPage.tsx`. The deck preview of step 6
displays a verdict and the count of banned cards: that is legality, read online
(`GET /decks/{id}/legalite`, `docs/lots/03-sync/decisions.md` of CLAUDE.md). Offline, the preview keeps the
local counts (crypt, library) and flags the verdict as unavailable, as
`DeckLegalityPanel` already does; the “verdict + counts” block is factored out here to
be reused by the Deckbuilder header (step 11).

Steps 8 to 10 (Collection, Edit an entry, Add a product) go together
for the same reason as in Lot 5: they share the side panel and the Collection
screen opens the other two.

Step 11 (Deckbuilder) is deliberately the latest among the screens: it is the
deepest merge (deck detail + legality + picker in a single two-column
view, **without a basket** unlike mobile, each addition goes immediately into the
queue). It needs `CardImage` (preview of the selected card, step 4), the
keyboard shortcuts (`↑↓` navigation, `+ −`, `↵` validation, step 2), the desktop field
styles (step 3; the panel itself is not used there) and the verdict block factored out
with the deck preview (step 6). The previous version of this plan made it depend
on step 9 (Edit an entry): no element of d03 is taken up by d01, this
dependency is removed. Two points of behaviour to design before writing:
the acquisition of Lot 4b (“owned” counter, proxies for the rest,
`acquired_quantity`) must remain possible in basket-free mode, and the “+2 just
now” tint of the changed line rests on the optimistic write of the mirror, not on the
server's return.

Step 12 (Sync) is independent visually: it extends
`SyncPage.tsx`, already self-contained since Lot 5: but depends on the top bar (1) for
its dedicated tab and on the shortcuts (2) for `S` and `⌘↵`. The handoff presents it as a
“new route `sync`”: that predates Lot 5, the route exists. Under 1024 px,
nothing changes: Sync stays outside the bottom tab bar, reached
from the Atelier alert.

Step 13 takes up the Lot 5 principle: a cross-cutting pass once the “full”
shape of each screen is stabilised, not before.

Step 14 (non-regression) validates that Lot 5 (< 1024 px) has not regressed: the main
risk of this lot is precisely to break the mobile layout by generalising a
shared component (see § Risks). It relies on the widths and screenshots
fixed at step 0.

Step 15 is described in detail below.

## Split by agent

As in Lot 5, the work falls almost entirely to **frontend-react**. The table
below sets, step by step, the agent that **carries** the step (it writes the code and
delivers the step green: `npm run lint`, `npm run test`) and those that step in as
**support** (a bounded part of the work) or **review** (re-reading before closing
the step, without writing the code). The orchestrator delegates each step to the carrier, hands
it this plan and the handoff, then triggers the review. No step is carried by
the contract architect, backend-fastapi or devops-deploiement within the chosen scope
(see “What this lot does not touch”).

| # | Step | Carrier | Support or review |
| --- | --- | --- | --- |
| 0 | Test widths fixed | **qa-tests** | frontend-react (review: no existing test depends on a desktop width) |
| 1 | Breakpoint, top bar, `kbd` | **frontend-react** | pwa-offline (review: the app shell and offline navigation fallback hold with the new structure of `App.tsx`); qa-tests (review: mobile suite green at the width fixed at step 0, `nav-*` still present under 1024 px) |
| 2 | `useKeyboardShortcuts` | **frontend-react** | qa-tests (support: vitest tests of the shortcuts, including inactivity in an input field except `Esc` and `⌘↵`) |
| 3 | Side panel and desktop fields | **frontend-react** | qa-tests (review: trapped focus, focus return, `inert`, and mobile behaviour of `Sheet` unchanged or change declared) |
| 4 | `CardImage` | **frontend-react** | pwa-offline (support: network and service worker behaviour of images, see below) |
| 5 | Atelier (d08) | **frontend-react** | — |
| 6 | Decks, master/detail (d04) | **frontend-react** | pwa-offline (review: offline legality verdict flagged unavailable, without a blocking call) |
| 7 | New deck (d05) | **frontend-react** | — |
| 8 | Collection, table (d02) | **frontend-react** | pwa-offline (review: “Decks” column and in-place editing through `saveStock` computed and written locally, without a network call) |
| 9 | Edit an entry (d03) | **frontend-react** | — |
| 10 | Add a product (d07) | **frontend-react** | — |
| 11 | Deckbuilder (d01) | **frontend-react** | qa-tests (support, **before** the step: decision on the `data-testid`); pwa-offline (review: immediate addition to the queue, Lot 4b acquisition, optimistic mirror write) |
| 12 | Sync (d06) | **frontend-react** | pwa-offline (review: “Sync now” state disabled offline, selecting a rejected operation with no effect on the queue) |
| 13 | States (d09) | **frontend-react** | qa-tests (review: `aria-busy` contract of `Loading`, a single `role="status"` in the shell) |
| 14 | Non-regression and validation | **qa-tests** | pwa-offline (support: manual PWA check at both widths); frontend-react (fixes of the defects found) |
| 15 | Merging the handoff folders | **orchestrateur** | : (documentation and `CLAUDE.md`, the orchestrator's own role) |

The **architecte-contrat** has no step: the data gap against the handoff (disciplines,
types, cost, image per printing, see “What this lot does not touch”) is settled,
postponed to the Search lot, and does not reopen the order of the lots. **devops-deploiement** has
no step either; it only inherits a note for Lot 11 (CSP, below).

**pwa-offline** steps in on the following points:

- **`CardImage` and the external network** (step 4): card images come from
  `static.krcg.org`. The handoff asks to add this domain to the CSP `img-src`, but
  the repository has **no CSP** today (neither a `meta` tag in `frontend/index.html`,
  nor a header in `vite.config.ts`; checked on 2026-09-28): the images therefore load
  without changing anything. This lot introduces no CSP: that would be a security decision
  in its own right, which would touch the service worker and the development server. The
  instruction is passed on to deployment (Lot 11, devops-deploiement): any future CSP
  must include `img-src https://static.krcg.org`. Lazy loading, no precache:
  CLAUDE.md § 3 requires the app shell to display offline, not that every card
  image be available offline; the handoff says so itself (“offline, hide
  the preview”). To be checked: that a network failure of an image produces neither an unhandled
  error nor a visible broken image. On the service worker side, `vite.config.ts` declares
  `runtimeCaching: []`: no external image is cached, and this lot adds
  no rule;
- **offline reviews** of steps 1, 6, 8, 11 and 12 (table above): no entry may
  go through a blocking call (CLAUDE.md § 10), including the new
  desktop-specific interactions (in-place editing in the table, immediate addition in the
  Deckbuilder);
- **consistency of the manifest and the breakpoint**: no manifest change expected
  here, but the installability check of step 14 must be redone in a desktop
  window since `App.tsx` changes structure beyond 1024 px.

**qa-tests** steps in for non-regression and on a point new compared with
Lot 5: this lot introduces a **real** testable breakpoint, hence a test axis that
did not yet exist (viewport). Three angles:

- fix the widths before any layout change (step 0): contrary to
  what the first version of this plan assumed, the existing suite does not run at
  an implicit mobile width but as `Desktop Chrome` (1280 × 720);
- check that the existing Playwright suites, once brought back to an explicit mobile
  width, stay green without any other change, and add the desktop scenarios worth
  it (at minimum: navigation by the top bar, opening a side panel, the
  two-column Deckbuilder) rather than duplicating the whole mobile journey on
  desktop;
- decide, as in Lot 5 step 10, on the `data-testid` of the merged Deckbuilder:
  does the desktop screen reuse exactly those of the merged mobile picker of Lot 5, or
  are new ones needed for the two-column layout (selected card at the
  top, shortcut legend)? To be settled with frontend-react before step 11, not
  after.

## Risks and points of attention

**A single set of components for two layouts.** The mobile handoff (Lot 5) and the
desktop handoff describe the *same* data with a different layout (full-screen
sheet vs side panel, bottom tab bar vs top bar, basket picker vs immediate
picker). The concrete risk is that a badly placed media query leaks a
desktop style under 1024 px, or that a desktop component is coded as a separate component that
diverges from mobile at the first future change of behaviour. To be settled explicitly
at step 1: a single component per screen, branched by CSS media query and, only where
the interaction really changes (Deckbuilder: basket or not), by reading the
window width, not a second copy of the component.

**The basket-free picker on desktop (step 11).** Lot 5 merged `CardPicker` and
`AddDeckCardForm` into a single screen, **without** the basket of the mobile handoff: one card at
a time, each addition is queued as soon as it is validated (`docs/lots/05-design-mobile/decisions.md`). The desktop
handoff asks the same for the Deckbuilder, so the interaction does not change. What
changes is the layout: a picker always visible in the right column,
instead of a sheet one opens then closes. The risk comes down to this change of
layout, which remains to be handled in the same component and not in a second one.

**Keyboard shortcuts and accessibility.** The global shortcuts (`/`, `N`, `V`, `G` then
`A/C/D/S`, `?`, `Esc`, `⌘↵`/`Ctrl↵`) must stay inactive when focus is in an
input field (the handoff specifies it), otherwise they conflict with normal typing.
The visible `kbd` must be hidden from the screen reader (`aria-hidden`) when the shortcut
is already carried by `aria-keyshortcuts`, so as not to read it twice. The trapped focus of the
side panel (step 3), with focus returning to the triggering element on close, is an
explicit accessibility prerequisite of the handoff, not an optional improvement.

**KRCG images and name normalisation.** The handoff describes two URL forms
(generic vs per set) with fallback to the generic form on 404, and recommends
preferring the URL exposed by the KRCG API rather than rebuilding the normalised name by
hand. Checked: this is already the case for the generic form. The import copies the `url`
field of krcg into `card.image_url`, exposed by `CardSummary.image_url` and stored in the
mirror (`CardRow.imageUrl`); `CardImage` reads it as it is, without normalisation on the
client side. The per-set form is not exposed (`card_printing.image_url` stays in the database), and
rebuilding it by hand would reintroduce a normalisation to maintain: it is out of
scope (see “What this lot does not touch”). For the record, `fold_text`/`foldText`
serves search, not KRCG file names: these are two different
normalisations, not to be confused.

**Manual PWA check to redo.** As with every lot that touches `App.tsx`, the
Chrome DevTools Application panel (manifest, service worker, network cut) is to be
rechecked at step 14, this time in a window ≥ 1024 px in addition to the mobile window
already validated in Lot 5.

## Step 15: Merging the handoff folders

Explicit request for this lot: to date, `docs/design-handoff-mobile/` already contains
both handoffs side by side (the desktop one was added to it as is before this plan was
written, because `DESKTOP.md` references the same tokens and the same canvas as the
mobile handoff). The folder however remains named as if it only covered mobile,
which is misleading once Lot 5bis is delivered. This step adds no new design
file: it files what already exists under a name and a structure that
reflect both layouts.

To be done, once the implementation is validated (step 14):

1. **Rename the folder** `docs/design-handoff-mobile/` → `docs/design-handoff/`
   (which became `docs/design/` on 2026-11-29).
   `git mv` keeps file tracking, but touches the index: offer it to the
   user rather than running it unprompted, and commit nothing without their
   approval (project rule on git history).
2. **A single entry point**: either merge `README.md` and `DESKTOP.md` into a
   single document that first describes what is common (Nocturne tokens, French
   copy, behaviour), then the two layouts (mobile < 1024 px, desktop
   ≥ 1024 px) each in its own section; or keep two files but renamed
   symmetrically (`MOBILE.md` / `DESKTOP.md`) with a short `README.md` that only
   presents them and points to each. A choice to be made at writing time rather
   than here: both options keep the promise of “a single handoff, two
   layouts”; the first avoids duplication between `README.md` and
   `DESKTOP.md` on what they have in common (tokens, copy, scope), which `DESKTOP.md`
   today merely refers back to `README.md`.
3. **Screenshots**: a single `screenshots/` folder, already organised as
   `screenshots/1b-*.png` (mobile) and `screenshots/desktop/d0*.png` (desktop), no
   file renaming needed, only the parent folder changes.
4. **Update the references**:
   - `CLAUDE.md` § 4 (tree, mention of `design-handoff-mobile/`) and `docs/roadmap.md`
     (Lot 5: “a design handoff … in `docs/design-handoff-mobile/`”; Lot 5bis:
     remove the mention “separate desktop handoff … in a separate folder” if it is
     still there, and point to `docs/design-handoff/`);
   - any live link elsewhere in `docs/` that will keep being read after the lot
     closes (this plan itself, a possible update of `docs/lots/05-design-mobile/plan.md` at the
     head of the file).
   - `docs/lots/05-design-mobile/plan.md` describes a past state
     (“This lot delivers the mobile display”, path `docs/design-handoff-mobile/` as it
     was during Lot 5): it is a document of its time, not a living
     reference, do not rewrite it to follow the renaming. At the time of renaming,
     add at the head of this plan a line flagging that the path has changed (it is not
     there yet: this plan still cites `docs/design-handoff-mobile/`, which is the
     real path as long as step 15 is not done).
5. **Check that no application code references the path** (unlikely: the
   handoffs are documentation, not assets served by the frontend, but a
   `grep -r "design-handoff-mobile"` on `frontend/` and `backend/` before closing
   the step costs little).

## Lot completion criterion

Taken from the Lot 5 criterion, with the breakpoint added:

- `npm run lint` and `npm run test` (vitest) green, without deleting or renaming a
  test to make the suite pass;
- `npm run test:e2e` (Playwright) green **at both widths**: the existing suite, brought back
  to an explicit mobile width at step 0 with no other change, and the new
  desktop scenarios of step 14 (under OneDrive, check the number of tests executed,
  see `docs/lots/05bis-design-bureau/decisions.md`);
- all the `data-testid` counted at the close of Lot 5 still present below
  1024 px, or their disappearance justified and recorded with qa-tests (case of the Deckbuilder,
  step 11, symmetrical with step 10 of Lot 5);
- manual PWA installability check redone in a window ≥ 1024 px in addition to the
  mobile window;
- no regression on the Lot 5 mobile display: the < 1024 px layout must
  remain identical to the reference screenshots taken at step 0, except for a
  declared and justified change (for example the trapped focus of `Sheet`, step 3). No
  pixel comparison tool is in place today: the comparison is visual, or through
  `toHaveScreenshot` if qa-tests judges the rendering stable enough to automate it;
- the data gaps against the handoff (disciplines, types, cost, image per printing)
  remain in line with the recorded decision (postponed to the Search lot, not filled here);
- `docs/design-handoff-mobile/` no longer exists as such: a single handoff
  folder, `docs/design-handoff/` (today `docs/design/`), covers mobile and
  desktop (step 15).

## Follow-up

This document is a lot entry plan, not a decision journal in the sense of `docs/lots/05bis-design-bureau/decisions.md` of
CLAUDE.md. Once Lot 5bis is closed, the trade-offs worth it (structure
chosen at step 15, basket/basket-free mode of the Deckbuilder, `data-testid` of the desktop
picker, behaviour of the global search field, absence of CSP and the `img-src`
instruction for Lot 11) are meant to move to `docs/lots/11-deploiement/decisions.md` and `docs/roadmap.md`, as for previous
lots.
