# Lots 15 and 19: staging acceptance testing and release

> Status: proposed on 27 December 2026, run on `gurchon-staging.spigushe.com` on 29 December 2026 (T1 to T16); v2.6.0 released on 2026-12-30 (`93e74bb`, PR #97)
> Lots: 15, home page redesign, and 19, help centre and tutorials
> See also: [plan.md](plan.md), [decisions.md](decisions.md) (D1 to D6, A1 to A10, I1 to I10), [../15-accueil/decisions.md](../15-accueil/decisions.md) (D1 to D9), [../18-impression-proxy/recette.md](../18-impression-proxy/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md), [screenshots at 390 and 1440 px](../../qa-baselines/lot15-19-accueil-aide/README.md)

One revision, R23 (`e5c9a1f37b24`), which creates `tutorial_progress` (empty) and
recreates the `sync_operation` journal to widen its CHECKs. One new `/sync` type,
`tutorial.record`, one read route, `GET /moi/tutoriels`, and one write route,
`PUT /moi/tutoriels/{tutorial_key}`: 86 operations on 54 paths, 37 tables. On the
client side, one more Dexie store, `tutorialProgress` (version 12, i.e. 120 on the
IndexedDB side, with no `upgrade`), and an `updatedAt` field on the mirror's
decks. What changes in use:

- the home page: four getting-started steps, side by side, “Done” or “To do”;
  counters that only exist when non-zero (D8); two lists of at most five decks,
  “Recently changed” and “Recently played”; no more “To do” block, the sync alert
  being the only one left; a “GW” box over three months (D9);
- the help centre, `#/aide` and `#/aide/<article>`, ten articles readable
  offline, with search; a “?” icon in the bar, “Help” links in the Collection,
  Decks and Sync, and, on the desktop, a “Help” entry in the account menu, above
  “Shortcuts” (I10);
- two tutorials, “Discover the app” (eight steps) and “Add a card to your
  collection” (six steps), offered once on first launch, whose outcome (finished
  or quit) is kept per account, offline as well as online.

Nothing is written in production: everything is run on staging. The “Auto” note
of each test says what an automated test already covers; attention goes to what
it does not see: the real rendering, touch, the tutorial card laid over the real
page, the service worker, a second device, a real queue.

> Renumbered on 2026-12-28 when Lot 14b was merged (V25): the revision, written
> as R22 `d4b7e2a91c6f`, became R23 `e5c9a1f37b24`; the IndexedDB database moves
> to version 12; the contract counts include those of loans.

## What the trial on the production copy announces

Trial on 27 December 2026 on a copy of the 03:30 UTC backup
(`vtes-20261227T033001Z.db`, revision `c18e5a7d3f20`, 33 tables, 9 accounts,
13 decks, 1,051 copies, 983 operations in the journal), fetched with
`ops/fetch_backups.sh` and worked on a copy of the copy; the backup and the copy
were deleted after the trial:

- `alembic upgrade head` applied the tutorials revision in its old form
  (`d4b7e2a91c6f`, before loans);
- `compare_db.py diff` before and after: the 33 original tables identical,
  journal included, `tutorial_progress` new and empty, `integrity_check` ok, no
  foreign key discrepancy;
- `alembic downgrade -1` gives a snapshot identical to the original, then
  `upgrade head` works again (the downgrade is only allowed as long as no
  tutorial progress and no `tutorial.record` exists).

This trial no longer holds for R23 (`e5c9a1f37b24`), written on top of loans: to
be redone on the copy from the day before the release (release, step 2).

## Before starting

Order matters for one thing only: T14 (replaying a queue written by v2.5) is
prepared **while staging still serves v2.5.1**. If staging already serves the
branch, R23 has been applied there and v2.5 no longer restarts there (the API
refuses a database that is not at the head of its scripts).

### Accounts and data to prepare on staging

Three test accounts, created on staging only (password outside the repository, no
creation on production):

| Account | Used for | Content |
| --- | --- | --- |
| `recette-lot19-neuf` | T1, T2, T9 to T13 | new account, nothing in it; T2 enters data in it, so run T1 first |
| `recette-lot19-neuf2` | T13 | second new account, the one that finishes “Discover the app” |
| `recette-lot19-garni` | T3 to T7, T15 | seven non-archived decks, including one illegal and one in preparation, and one archived; one game 150 days old and six recent ones; the refused entry of T6 remains to be provoked by hand |

The filled account is filled by hand or through the API, never through the
server's database.

For T3, the server dates a deck from its last card added, removed, changed or
reprinted: “Recently changed” therefore follows the order in which the decks were
entered, and all say “Changed today” on the day of preparation.

## Tests

### The home page (Lot 15)

- [x] **T1. A new account** (auto: vitest `home.test.tsx`, “les compteurs
  n'existent que non nuls” and “Reprendre”; e2e `lot5c-symetrie`, at both widths;
  the rendering remains).
  *Actions*: sign in to `recette-lot19-neuf`, open the home page, at 390 then at
  1440 px.
  *Expected*: four getting-started steps (D10), each “To do” with its button, all
  visible at the same time. No counter box, no deck list, no “To do” block, no
  “Resume” title. The “Take the app tour” card is offered under the header. No
  “Help” link under the title.

- [x] **T2. The steps get ticked and the counters appear one by one** (auto:
  vitest; no end-to-end e2e).
  *Actions*: on the new account, add a card to the collection, then create a
  deck, then enter a game, coming back to the home page after each one.
  *Expected*: the matching step turns to “Done” by itself. The “cards in
  collection” box appears after the first card, “in preparation” after the first
  deck, “N GW over M games” after the first game; no box at zero. The collection
  figure counts owned copies, not rows.

- [x] **T3. “Recently changed” and “Recently played”** (auto: vitest
  `homeModel.test.ts` and `home.test.tsx`, e2e `lot5c-symetrie` no. 17b and no.
  17c; the order seen on real data remains).
  *Actions*: open the home page of `recette-lot19-garni`.
  *Expected*: two lists of at most five decks, with no common title, side by side
  on the desktop and one below the other on the phone. In each, the most recent
  deck at the top, with “Changed …” or “Played …” and the Legal or Illegal badge.
  No archived deck. An empty list does not appear. Adding a card to a deck that is
  only sixth in “Recently changed” moves it to the top of the list, without
  reloading. The badge on the home page is the same as that of the deck page.

- [x] **T4. The modification date offline** (auto: vitest `overlay`; no real
  device).
  *Actions*: on the phone, airplane mode; add a card to a deck that is not at the
  top of “Recently changed”, go back to the home page; restore the network.
  *Expected*: offline, the deck moves to the top straight away. When the network
  comes back, it stays there, without flickering or moving back (the server's
  date is read as UTC, with no daylight saving offset).

- [x] **T5. “GW” over three months** (auto: vitest `homeModel.test.ts`,
  `winRecord`).
  *Actions*: on the filled account, note the games: the oldest one is more than
  three months old.
  *Expected*: the box says “N GW over M games” (without “3 months” since D13), and
  M does not count the old game. “Latest games” and the statistics, for their
  part, still show it. On an account whose games are all more than three months
  old, the box does not exist.
  *Ticked on automated tests (29 December 2026)*: window and boundary in
  `homeModel.test.ts`; box, old game left out and absent box in `home.test.tsx`,
  where “Latest games” keeps the game from 200 days ago; twelve-month period of
  the statistics in `bilanModel.test.ts`.

- [x] **T6. The sync alert, on its own** (auto: vitest “alerte de
  synchronisation”; e2e `lot17.ts` for the form).
  *Actions*: provoke a refused entry (two devices, or a card removed from the
  stock on the other one); then a pending entry, offline.
  *Expected*: the home page shows the alert, with no title, with its sync button,
  and no other to-do block. It disappears when the queue is empty.
  *Ticked on automated tests (29 December 2026)*: refusal in `sync.test.tsx`
  (“les refus s'annoncent par une alerte sur l'Atelier”), pending offline,
  unreachable server with the button and absence of an alert in `home.test.tsx`,
  all the states in `homeModel.test.ts` (`syncTodo`). The button only exists
  online, with entries to send.

- [x] **T7. On the desktop** (auto: `desktop-real-backend` project).
  *Actions*: redo T1 and T3 at 1440 px.
  *Expected*: the tour offer, the steps and the two lists fit without
  overflowing; the two lists are side by side.

### The help centre (Lot 19)

- [x] **T8. Where the help is** (auto: vitest `help.test.tsx`; screenshots in the
  QA folder; touch remains).
  *Actions*: on the phone, locate the “?” icon next to the account name; on the
  desktop, locate it in the top bar, then open the account menu; open the
  Collection, Decks and Sync.
  *Expected*: the “?” icon fits in the bar at 390 px without making it overflow
  and leads to `#/aide`. On the desktop, the account menu carries “Help” above
  “Shortcuts”, and choosing it closes the menu and opens the help. Each of the
  three screens has its discreet “Help” link under the title, to the article for
  the screen. The home page no longer has one.

- [x] **T9. Read, search, follow a link** (auto: vitest `help.test.tsx`, walk
  through all the articles; e2e `aide-hors-ligne`; the rendering remains).
  *Actions*: open `#/aide`, type a search with an accent mistake (“collecton”,
  then “Gerer”), open an article, follow an internal link, then open
  `#/aide/inexistant`.
  *Expected*: the ten articles are sorted into five categories; search ignores
  case and accents and only returns the articles that carry all the words; an
  article shows its breadcrumb, its summary and the articles of its category; on
  the desktop, a table of contents accompanies the page. An internal link leads
  to the right route. An unknown article says “Article not found” with a way back
  to the help. No article mentions SSO, Identity, Archon or PostgreSQL.

- [x] **T10. The help offline** (auto: e2e `aide-hors-ligne`, at both widths; the
  staging service worker remains).
  *Actions*: on the phone, open the application online, wait for the installation
  to finish, switch to airplane mode, close the application, reopen it, open
  `#/aide`.
  *Expected*: the page, the search and an article display without a network,
  including an article opened through a deep link from the lock screen or the
  history.

### The tutorials (Lot 19)

- [x] **T11. Discover the app** (auto: vitest `help`/`tour`, eight steps; the card
  on the real page remains).
  *Actions*: on the new account, “Take the tour” from the home page (or the
  button of the “Getting started” article), then move to the end by touch; redo it
  with the keyboard on the desktop (→, ←, Enter, Escape).
  *Expected*: eight steps, “2 of 8” at the top, the ring set on the right target
  (Collection, Decks, Games, Search, account, help) and not on another when two
  elements carry the same anchor on the phone and on the desktop. The card moves
  to the top when the target is in the lower half, to the bottom otherwise, and
  does not cover the target. The page stays usable and scrolls. Focus goes to the
  card at each step and returns where it was on closing. On the desktop, “Escape”
  quits; in front of an open sheet, it closes the sheet first. On the last step
  on the home page, the card may hide part of the figures: acceptable, nothing
  blocks. “Finish” closes the card and the offer does not come back.

- [x] **T12. Add a card to your collection** (auto: vitest; e2e
  `lot19-tutoriels-sync` for the write; touch on the sheet remains).
  *Actions*: from the “My collection” article, start the tour; follow the six
  steps.
  *Expected*: the tour goes to the Collection, opens the add sheet itself, then
  highlights the card, the language, the copies and the save button. It never
  clicks in the user's place: at the last step, nothing is added to the stock as
  long as one does not save. If the sheet is closed by hand, the card says the
  target is missing and offers “Skip”. Going back from the sheet leaves the sheet
  open (known limit, with no consequence).

- [x] **T13. “Later” and the outcome kept per account** (auto: vitest
  `vtesLot19Tutorials`; e2e `lot19-tutoriels-sync`; no real second device).
  *Actions*: on the new account, choose “Later” on the phone; on a computer
  signed in to the same account, after sync, open the home page. On another new
  account, finish “Discover the app” on the phone, then open the home page on the
  computer.
  *Expected*: in both cases, the offer does not come back on the computer once
  synced. The help shows the status of each tour (finished or quit) and allows it
  to be started again without erasing anything. On a new device, before the first
  sync, the offer may show once too often, and starts nothing (A9).

### Offline and replay (offline-first criterion, CLAUDE.md §3)

- [x] **T14. A queue written by v2.5 is replayed without loss** (auto: vitest on
  the upgrade of the local database; no real-device e2e).
  *Preparation, staging still on v2.5.1*: on the phone, open staging, check that
  the shell is v2.5 (no “?” icon in the bar), airplane mode, then enter: a game; a
  card added to a deck; a printing change; a transfer between two storage places.
  Do not restore the network, do not close the application.
  *Deployment*: from `ops/`, in WSL,
  `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=feat/accueil-guide`
  (the role applies R23 with `alembic upgrade head`).
  *Actions*: restore the network, open Sync, wait for it to finish, accept
  “Update”, reopen.
  *Expected*: the queue empties with no refusal; the four entries are there; the
  `sync.batch` line of the journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  carries no refusal; the IndexedDB database moves from version 110 to 120 without
  losing anything from the queue, the mappings or the other mirrors.
  *Variant, staging already on the branch*: v2.5 only restarts there after
  `uv run alembic downgrade d4b7e2a9c615`, refused as soon as a tutorial progress
  row exists. Fall back on a tab left open on the old shell if there is one,
  otherwise on the automated tests and on `scripts/sync_report.py` after the
  production release.
  *Record of 29 December 2026*: eight operations entered offline on v2.5.1
  (`game.create`, `game.update`, `deck_card.upsert`, `deck_card.reprint`, two
  `inventory.create`, two `stock.transfer`), replayed at 16:45 UTC after R23,
  eight applied, no refusal, entries confirmed on screen.

- [x] **T15. Tutorial outcomes entered offline** (auto: e2e
  `lot19-tutoriels-sync`, “issues de tutoriel saisies hors ligne…” and “un
  « quitté » saisi sur un appareil qui ne sait pas que le tutoriel est
  terminé…”).
  *Actions*: on the phone, airplane mode; finish “Discover the app” then quit “Add
  a card to your collection”; restore the network; open Sync.
  *Expected*: when the network comes back, the queue empties with no refusal. The
  journal shows the `tutorial.record` operations applied; a “quit” outcome
  arriving after a “finished” one is accepted without writing anything. On the
  server, the account has only two rows in `tutorial_progress` (read-only check
  on staging).
  *Ticked on automated tests (29 December 2026)*: the two e2e tests against a
  real back end (queue emptied, no refusal, one row per tutorial, “finished”
  kept), which place the outcomes in IndexedDB; offline entry through the
  interface is in `tour.test.tsx`.

### Suites

- [x] **T16. Full suites** (green CI of PR #97 on the head of the branch: pytest
  and back-end coverage, vitest and front-end floors, CRAP of both layers,
  Playwright, census of `data-testid` against
  `docs/qa-baselines/testids-v2.6.0.txt`, documentation links). To be redone on
  the head of the branch if it moves again.
  *`data-testid` baseline, 29 December 2026*: `testids-v2.6.0.txt` (1366 lines)
  replaces those of v2.5.1 and of Lots 15 and 19. Against the first, eight
  `home-deck-*` are missing, removed by D9 of Lot 15; against the second, three
  `deck-card-*` are still rendered, gone through `CountStepper` and counted in the
  `prop` family.
  *CI green on `a91c3d0`, 29 December 2026*, all four jobs: pytest 4033 and 2
  `xfail`, vitest 3541 over 212 files, Playwright 204, CRAP with no rise (worst
  front-end score 30), style and overflow.

## Release

1. [x] Remaining commits (this acceptance plan, the closing documents), green CI,
   delivery number set (V24), `chore(release): vX.Y.Z` (versions of
   `pyproject.toml`, `uv.lock`, `openapi.json`, `package.json`,
   `package-lock.json`), PR taken out of draft, merge.
2. [x] Before the release: `ops/fetch_backups.sh` for the copy from the day
   before, then redo the R23 trial on it (`compare_db.py snapshot`, `upgrade head`
   with `DATABASE_URL` pointed at a working copy, `snapshot`, `diff`, downgrade
   then upgrade again): all tables identical, integrity ok. Delete the copy
   afterwards.
3. [x] Release on `main`, notes for the user (the redone home page, the help
   centre and the two tutorials), then `ansible-playbook gurchon_hall.yml`. The
   role backs up the database before applying R23.
4. [x] Read-only checks: `/health` returns the new version; the Account screen
   says “App … · Server …”; `alembic current` on the VPS returns `e5c9a1f37b24`;
   after the first real tutorial outcome, a `sync.batch` line carries a
   `tutorial.record`.
5. [x] Closure: `docs/CHANGELOG.md`, current state of `CLAUDE.md` (revisions,
   tables, operations, number of tests), status of the lots in `docs/roadmap.md`
   and `docs/README.md`, `decisions.md` of both lots,
   `docs/reference/deploiement.md`.
6. [ ] Optional: `scripts/sync_report.py` over the following days, on the VPS or
   on a fetched copy (no rise in refusals).

*On 30 December 2026*: PR #97 merged on 29 December 2026 as `93e74bb`, release
`v2.6.0` published the same day at 17:50 UTC on that commit. Its CI failed on a
flaky test (`vtesLot19Tutorials.test.tsx`, a mirror read that was not awaited);
fixed in `9add8c1`, which only touches that test and whose four jobs are green.
R23 trial redone on the production copy of 29 December 2026 at 15:03 UTC: tables
identical, integrity ok, downgrade and upgrade with no discrepancy.

Staging deployed on `93e74bb`, then production deployed on the release
(`failed=0`, copy `vtes-avant-deploiement-20261229T233535Z.db`, API restarted on
29 December 2026 at 23:36 UTC, i.e. 30 December 2026 at 00:36 in Paris).
Read-only checks: `/health` returns `2.6.0`, the database is at `e5c9a1f37b24`,
integrity ok and no foreign key at fault; accounts, decks, copies, games and
journal keep the row counts they had before (9, 13, 1,051, 3 and 991);
`GET /moi/tutoriels` without a session returns 401; `release-notes.json` carries
v2.6.0 at the top and 15 versions, back to v1.0.0; the main script goes from 179
to 53 KB compressed. Step 4 confirmed by the user the same day. First real
outcomes on 29 December 2026 at 23:39 UTC: “Dismiss” and the discovery tour set
aside, two `tutorial.record` applied with no refusal. Downgrading R23 is
therefore no longer possible in production.

### Rolling back

The role only goes up (`alembic upgrade head`): redeploying v2.5.1 on a database
at `e5c9a1f37b24` fails, v2.5 does not know that revision. One must first go back
down, on the VPS, from the code of the new version:
`uv run alembic downgrade d4b7e2a9c615`. The downgrade is refused, before any
change, as soon as a tutorial progress row exists or a `tutorial.record` is in
the journal, that is from the first synced tutorial outcome (“Later” included).
In that case, restore the pre-deployment copy (everything entered since is lost),
then redeploy v2.5.1. A `tutorial.record` left in the queue on a device would be
refused with a 422 by v2.5 and isolated by the bisection: redo it after upgrading
again.
