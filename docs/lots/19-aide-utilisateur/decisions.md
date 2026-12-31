# Decisions: Lot 19, help centre and tutorials (delivery of the guided home page)

> Status: opened on 19 December 2026 when the lot was resumed (V24), D1 to D4 decided by the user, A1 to A10 set by the architect the same day for the data of D4; delivered in v2.6.0 (V25), in production on 2026-12-30 (PR #97)
> Lot: 19 (v3 according to V23), resumed in parallel with Lot 15 for the home page and onboarding; this delivery only covers what the help and tutorials need
> See also: [plan.md](plan.md), [../15-accueil/plan.md](../15-accueil/plan.md), [../../roadmap-v3.md](../../roadmap-v3.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/modele-donnees.md](../../reference/modele-donnees.md)

The plan frames the whole of Lot 19 (PostgreSQL, identity, documentation site,
domain, Archon). This delivery takes only the help centre and the first two
tutorials; the rest keeps its place in the roadmap (V19, V23). What holds today
is in `docs/reference/`: the table and revision R23 in `modele-donnees.md`, the
two routes in `contrat-api.md` and `routes.md`, the `tutorial.record` operation
in `sync.md`.

> Renumbered on 2026-12-28 when Lot 14b was merged (V25): the revision, written
> as R22 `d4b7e2a91c6f`, became R23 `e5c9a1f37b24`; the IndexedDB database moves
> to version 12; the contract counts include those of loans.

## Decided by the user (19 December 2026)

These four decisions answer questions 8 to 10 of the plan (§9) and the question
of where the content lives, which the estimate of 6.5 to 10 days already assumed.

**D1. The content lives in the application.** The help articles are Markdown
files versioned in the repository, embedded in the PWA and readable offline. No
standalone site or domain in this delivery: objective 2 of the plan
(documentation that can be read on the web) and objective 6 (dedicated domain)
are still to come.

**D2. A dedicated page.** The help centre opens on the `#/aide` route, and an
article on `#/aide/<article>`, which allows deep links from a screen or a
tutorial. Neither a side panel nor a new tab.

**D3. Tutorials are started on demand.** “Discover the app” and “Add a card to
your collection” are started from the application or from the matching help
article. They are offered on the first launch of the guided home page, never
started automatically.

**D4. Progress is stored in the database, per account.** Not only on the device:
a tutorial finished on the phone is not offered again on the computer. The write
follows the rule of the tool (CLAUDE.md §10): it works offline and syncs.

**D5 (19 December 2026). No reset.** No “see the guided home page again” action
and no `tutorial.reset` type: progress only ever goes up (A4). A tutorial that
was finished or quit can still be started again on demand, from the help or the
matching article, without erasing the row.

**D6 (19 December 2026). Progress stays out of the account export.** The export
(`GET /moi/export`, `format_version` 4) does not change: tutorial progress has no
restore value.

## Set by the architect (19 December 2026): the data of D4

**A1. No existing table fits.** The model has no table of preferences or
per-account settings. `user_account` only carries the identity and
`display_name`; one column per tutorial there would require a revision for each
tutorial added, and a JSON field would escape the named constraints and the
row-by-row merge. Progress therefore gets a table of its own,
`tutorial_progress`, the thirty-fourth.

**A2. One row per account and per tutorial, for the outcome only.** Columns:
`user_id` (foreign key to `user_account`, with no `ON DELETE`, like all private
data), `tutorial_key`, `status`, `created_at`, `updated_at`. Primary key
(`user_id`, `tutorial_key`): the client designates the row by the key it already
knows, with no server identifier, no `client_ref`, and therefore no
`AUTOINCREMENT`. A tutorial in progress has no row: the current step stays on the
device, and a tutorial interrupted by a tab being closed starts again from the
beginning. The plan only asks for a tutorial to be restartable, not for it to be
resumed at the step where it was left.

**A3. Two statuses: `dismissed` then `completed`.** `completed` (finished) when
the user reaches the end; `dismissed` (quit) when they close the tutorial before
the end or decline the offer on first launch (D3). A tutorial with no row has
never had an outcome: that is what gets it offered. Closed list, under the named
CHECK `ck_tutorial_progress_tutorial_status`.

**A4. The most advanced one wins.** The server keeps the status of highest rank
(`completed` over `dismissed`): a `dismissed` received after a `completed` is
accepted without writing anything, and sending the same status again changes
nothing. The write is thus idempotent and indifferent to order: two devices that
sync in any order reach the same state, with no clock arbitration (`sync.md`,
“Politique de conflit”, point 1). `updated_at` only moves on an actual rise in
status; the phone's time stays in the journal (`recorded_at`).

**A5. The key is open, its shape is closed.** The content of the tutorials lives
in the client (D1), which holds the list: the database does not enumerate
tutorials, and a tutorial added by a client version requires neither a revision
nor a back-end deployment. The schema requires `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 64
characters at most; the database keeps the alphabet and the length under the
CHECK `ck_tutorial_progress_tutorial_key_format` (`GLOB`, specific to SQLite like
that of the `deck_share` token, to be rewritten at the PostgreSQL migration).
Keys proposed for the first two tutorials: `decouvrir-l-application` and
`ajouter-une-carte`. Once published, a key no longer changes: renaming it would
get the tutorial offered again to every account.

**A6. A cap of 100 rows per account.** Since the key is free, the cap bounds what
a faulty client could write. It only applies to a new key: 409 online, `conflict`
through `/sync`. It is the only business refusal.

**A7. The write goes through `/sync`: one type, `tutorial.record`.** Payload:
`tutorial_key` and `data: TutorialProgressWrite` (`{"status": …}`), taken from the
online route `PUT /moi/tutoriels/{tutorial_key}` (`recordTutorialProgress`),
which returns the state after the merge. Verdict: `resource.kind = "tutorial"`,
with no identifier (no new column in the journal: the key is in the operation the
client keeps). The type and the kind enter the journal's CHECKs through R23,
which recreates `sync_operation` as R21 did. Twenty-six types, ten kinds.
Refusal: `conflict` (cap, A6); a malformed key returns the 422 of the batch, like
any out-of-bounds payload.

**A8. Reading is a route, `GET /moi/tutoriels`.** `listTutorialProgress`, under a
session, returns all the rows of the account by ascending key. The `/moi` prefix
is already in `API_ROUTE_PREFIXES`. There is no 404 to return: the owner comes
from the session, and no key designates another account's row. The contract moves
to 86 operations on 54 paths.

**A9. The client-side mirror (to be done by `pwa-offline`).** A Dexie table
`tutorialProgress`, key `tutorialKey`, filled by `GET /moi/tutoriels` when the
account is refreshed and emptied with the rest of the local database on sign-out.
The outcome of a tutorial is written in a transaction that updates the mirror
with the same merge rule (A4) and queues `tutorial.record`; the displayed state
is the mirror merged with the pending operations, as for other data. The decision
“offer on first launch” is read from the mirror: no row for
`decouvrir-l-application`. Offline and before the first sync of a new device, the
mirror is empty and the offer may show once too often; it starts nothing (D3).

**A9, carried out (19 December 2026).** The local layer follows A9 without
departing from it: Dexie table `tutorialProgress` (key `tutorialKey`, status,
`createdAt`, `updatedAt`) in **version 12** of the database, with no `upgrade`,
so that the queue, `settled`, the mappings and the other mirrors come through the
upgrade intact; `refreshTutorialProgress` as the last step of `refresh`, which
picks up the settled `tutorial.record` operations; `purge()` deletes the whole
database, progress included; `actions.recordTutorial(clé, statut)` merges the
mirror and queues the operation in a single transaction, and returns `null`
without storing anything when the outcome adds nothing; reading is
`useTutorialProgress()` (mirror plus queue, the most advanced wins) and
`useShouldProposeDiscovery()`. Two implementation details: an outcome with no
effect (already reached or passed) queues nothing, which the server would have
accepted without writing anything (A4); a cap refusal stays under “refused” on
the Sync screen, with no automatic resend, and the local mirror goes back to the
server's at the next refresh. Signatures and tests:
`frontend/src/offline/README.md`,
`frontend/tests/unit/offline/vtesLot19Tutorials.test.tsx`, and the replay against
a real back end, `frontend/tests/e2e-real/lot19-tutoriels-sync.spec.ts` (written,
not yet run).

**A10. Revision R23 (`e5c9a1f37b24`).** Creates `tutorial_progress` (empty) and
recreates the journal; the upgrade has no guard and renders offline. The
downgrade is refused, before any change, as soon as a progress row exists or a
`tutorial.record` is in the journal, on the pattern of R16, R17 and R21;
otherwise it restores the R21 journal to the character and drops the table. Tried
on 19 December 2026 on a copy of the acceptance-testing database with
`scripts/compare_db.py` (upgrade, downgrade, identical snapshots,
`integrity_check` and `foreign_key_check` clean). Tried again on 27 December 2026
on a copy of that night's production backup (`vtes-20261227T033001Z.db`, fetched
with `ops/fetch_backups.sh`, database at `c18e5a7d3f20`, 33 tables, 9 accounts,
13 decks, 1,051 copies, 983 operations in the journal): the upgrade changes no row
in the 33 tables (identical snapshots by `compare_db.py`) and adds
`tutorial_progress`, empty; the downgrade gives a snapshot identical to the
starting one, then upgrading again works; `integrity_check` and
`foreign_key_check` clean at every step. The working copy and the snapshots were
deleted. Still to do: the release on staging (the API against the migrated
database, the write scenarios), then production.

## Carried out on the interface side (20 December 2026)

The help centre, the two tutorials and the offer on first launch. Front-end
choices, within the limits of D1 to D6; no decision above is changed. Code:
`frontend/src/features/help/`, `frontend/src/features/tour/`.

**I1. Where the help is found.** Three entry points, from the least to the most
visible. A “?” icon (`aria-label` and tooltip “Help”) in the shell: in
`.shell-bar` next to the account name on the phone (`shell-help`), in the top bar
before the network status on the desktop (`topbar-help`). It has no label, so as
not to add anything to a bar that is already tight at 390 px, and no entry in the
account menu: a closed menu would not show where the help is in the “Discover the
app” tutorial. Then discreet “Help” links, 12 px text under the title, to the
article for the screen: the home page (Getting started), the Collection, Decks
and Sync (`help-link-*`, `features/help/helpTopics.ts`). Finally the `#/aide` and
`#/aide/<article>` route, front end only: `API_ROUTE_PREFIXES` does not change.
The gap on the phone could only be checked by reading the CSS, not on screen (see
“Limits”).

**I2. Article format.** One Markdown file per article in
`features/help/articles/`, the identifier being the file name (hence the end of
the address). Header `title`, `summary`, `category`, `order`, and an optional
`tutorial` (key of the tutorial the article starts). Loaded by
`import.meta.glob(…, { query: "?raw", eager: true })` into the help page chunk
(28.7 kB, 10.3 kB compressed): the service worker precaches it like the other
chunks (`globPatterns` covers `.js`), with no change to `vite.config.ts`, and the
articles add no weight to the screens that only show a link (`helpTopics.ts` only
carries the identifier and the title, a test cross-checks it against the files).
Five categories: Start, Collection, Decks, Games and tournaments, Account and
device. Nine articles, those of plan §3, written against the delivered interface:
“Account and sign-in” describes the current sign-in and session, nothing about SSO
or Identity. A test goes through all the articles (title, summary, category,
body, `#/…` links that lead to an existing route and article, none of the words
SSO, Identity, Archon, PostgreSQL).

**I3. Markdown rendering, with no dependency.** A 150-line in-house reader
(`markdownParser.ts`, modelled on `releaseNotesMarkdown.ts`, which stays as it
is): headings, paragraphs, lists, quotes, bold, italic, code, links. The text
becomes React elements, which React escapes: no injected HTML, no
`dangerouslySetInnerHTML`, and a tag written in an article stays text. A link is
only followed if it is internal (`#/…`) or `https://` (opened in another tab,
`rel="noopener noreferrer"`); `javascript:`, `data:`, `http:` and the rest leave
only the link text. No dependency added.

**I4. Search and page.** Local search in the title, summary and content, through
`foldText` (case and accents ignored, like the rest of the application), all the
words typed being required, the title ranked before the summary and the content.
What is typed is not in the address. The help home page lists the topics then the
guided tours (with their status: finished or quit, read from local progress); an
article shows its breadcrumb, its summary, the button of its guided tour if it
has one and the articles of its category. On the desktop (≥ 1024 px), a sticky
table of contents accompanies the page. An unknown article remains a valid route
and shows “Article not found” with a way back to the help. No server call: the
page reads offline.

**I5. Tutorial engine.** A tutorial is data (`tours.ts`): a key (that of the
local layer), a title, a summary, the article that starts it, and steps
`{ id, title, text, target?, targetLabel?, route?, missing? }`. `target` is the
name of a `data-tour` anchor, never a CSS class; the same name can be set on the
phone and on the desktop, and the step takes the first **visible** element
(`getClientRects`). `route` is the screen of the step: the tutorial goes there
(through the hash) when one is not there, and always when it carries an intention
to open something (the add sheet of the Collection); that is the only thing a
tutorial “does”. The state of the current step is a `useState` of the provider
(`TourProvider`, mounted around the shell): in memory only (A2), a reload closes
the tour. “Finish” writes `recordTutorial(clé, "completed")`; Quit, Escape or
starting another tour writes `"dismissed"`, through the local layer (mirror and
queue in one transaction, with no server call); the write never blocks the tour.
Starting again, from the help or the article, a tutorial that was finished or
quit undoes nothing (A4, D5).

**I6. The tutorial card and its accessibility.** A floating card
(`role="region"` named “Tutorial: …”), with no blocking backdrop: the target gets
a ring set by the `data-tour-active` attribute, the page stays usable and
scrolls. The card moves to the top when the target is in the lower half of the
screen (tab bar, foot of a sheet), to the bottom otherwise, and on the desktop to
the side opposite the target. It carries “2 of 7”, Previous, Next (or Skip, or
Finish) and Quit. It is rendered through a portal marked like a sheet
(`components/sheetPortal.ts`): under a desktop sheet, the rest of the application
is `inert`, not the card. Focus goes to the card at each step and returns where
it was on closing, and the shell does not take it back on a screen change while a
tour is in progress. An `aria-live="polite"` region announces “Step 2 of 7:
title”. Keyboard: Escape quits (in front of an open sheet, Escape closes it and
the tour goes on), → and Enter (on the card) move forward, ← goes back; the
buttons keep their native meaning. Alternative to visual highlighting alone:
“Landmark: …”, the name of the element spelled out.

**I7. Missing or hidden target.** The card looks for the target on arrival, then
at each change of the document, resize or scroll (page loading, sheet opening).
Absent after 600 ms, or hidden by CSS at that width, it shows the step's message
(“The sheet … is not open…”) or a common message, the step is announced with it,
and “Next” becomes “Skip”. Nothing blocks: Previous, Skip and Quit stay active.

**I8. The two paths.** “Discover the app”: seven steps (welcome, Collection,
Decks, Games, Search, account and sync, help), without changing screen. “Add a
card to your collection”: six steps (the Collection, the add button, then, after
the tutorial opens the sheet, the card, the language, the copies and the set, the
save button). It never clicks in the user's place: the last step says that saving
remains theirs to do, and the tour ends without writing anything to the stock
(checked by a test). Anchors set: `nav-stock`, `nav-decks`, `nav-games`,
`nav-search`, `account-menu`, `help-link`, `stock-header`, `stock-add`,
`stock-form-card`, `stock-form-language`, `stock-form-quantity`,
`stock-form-submit`.

**I9. Offer on first launch (D3).** On the home page, under the header, when
`useShouldProposeDiscovery()` is true: a “Take the app tour” card with “Take the
tour” and “Later”. Nothing until the read has succeeded (the hook returns false),
nothing during the tour, nothing after an outcome. “Later” writes “quit” and the
offer does not come back; the tutorial stays in the help. No automatic start, no
modal window.

**I10 (27 December 2026). Help in the account menu.** The “Help” link of the home
page, under the title, moves to the account drop-down menu (desktop), as a “Help”
entry above “Shortcuts” (`account-menu-help`, to `#/aide`). This reverses what I1
said about the menu (“no entry in the account menu”): the “?” icon of the bar
remains the access the tutorial shows, the menu is a second one.
`help-link-home` is removed; the links of the other screens (Collection, Decks,
Sync) stay. On the phone, the account name is a link to the Account screen and
not a menu: access to the help there is the “?” icon of `.shell-bar`.

### Limits of this delivery

- Going back from a step of the add sheet to the button step leaves the sheet
  open: the ring is then on a button that it covers. The step message is enough,
  nothing blocks; closing the sheet on the way would require the tutorial to
  drive it.
- The rendering at 390 and 1440 px (position of the card, of the help icon in the
  phone bar, highlight ring) was seen in Chromium on 27 December 2026, on a new
  account: the home page, the help page and an article, the seven steps of
  “Discover the app” and the six of “Add a card to your collection”, with no
  console error. The card moves to the top or bottom depending on the target, the
  ring is set on the right target and the “?” icon fits in the phone bar.
  Screenshots: [lot15-19-accueil-aide](../../qa-baselines/lot15-19-accueil-aide/README.md).
  On the desktop, the card of the last step covers part of the figures of the
  home page, without blocking anything. Still to see: the acceptance testing on a
  real phone and the service worker (the check was made without it). The two
  Playwright e2e tests of the help page offline
  (`tests/e2e/aide-hors-ligne.spec.ts`,
  `tests/e2e-desktop/aide-hors-ligne.spec.ts`) are written; they are run by the
  CI.
- The offer card is added to the home page of an account with no outcome: an e2e
  test that assumes a home page of a precise height or number of elements may
  have moved.

### Ruled out

- **Local memory only** (`localStorage` or Dexie with no server): contrary to D4,
  and lost on sign-out, which purges the local database.
- **A column or a JSON field on `user_account`**: see A1.
- **A closed enumeration of tutorials in the database**: one revision per tutorial
  added, and a client newer than the server would have its operations refused by
  the whole batch.
- **The latest timestamp wins**: a phone's clock is not an authority (`sync.md`),
  and a late “quit” would get a finished tutorial offered again. The monotonic
  merge of A4 needs no clock.
- **The last write in the queue wins**, the general rule of `/sync`: it only holds
  for one queue, not between two devices, which is the case targeted here.
- **An “in progress” status or the step reached in the database**: no use in the
  plan (A2), and each step passed would have made a queued operation.
- **Reading progress in `GET /moi`**: `UserRead` is used everywhere, and every
  read of the account would have carried the list; a separate route refreshes on
  its own.
- **No online route, `/sync` only**: smaller by one operation, but all `/sync`
  operations take the body of an existing route (`sync.md`), a convention that is
  kept.
- **A reset (“see the guided home page again”)**: ruled out by the user (D5). With
  the merge of A4, it would have required one more type (`tutorial.reset`,
  deletion of the rows).

### Point left open, then settled

- **The delivery count**: R23 is delivered in v2.6.0 (V25), in production on
  2026-12-30. The reference files have carried that number since closure.

## Loans in the help (28 December 2026)

Asked for by the user after Lot 14b was merged: a tenth article, “Loans and
borrowing”, linked from “My loans”, and an eighth step in the “Discover the app”
tour, on the “Storage places” button of the Collection. Anyone who has already
finished or quit the tour does not see it again.

## Master of the Night in the help (2026-12-31, v2.7.1)

Asked for by the user: an eleventh article, “Playing on Master of the Night”, explains
how to copy a deck to the game and get the result back. “Recording a game” only keeps a
link to it. The article shows the “Share” menu of a deck and the menu of the game, the
first images of the help: PNG files in `features/help/images/`, bundled and precached,
hence readable offline. The help's Markdown only accepts a file from that directory,
never an address.
