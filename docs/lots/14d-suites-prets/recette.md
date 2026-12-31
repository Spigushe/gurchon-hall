# v2.5.1: acceptance testing on staging and release

> Status: proposed on 28 December 2026, played on `gurchon-staging.spigushe.com` (branch `v2.5.1`) on 28 and 29 December 2026; released on 29 December 2026 (`98bc2d2`, tag `v2.5.1` then moved to the closure commit)
> Lot: follow-ups to Lot 14b (v2.5.1), issues #100 to #106
> See also: [plan.md](plan.md) (C37 to C53), [decisions.md](decisions.md) (D24 to D36), [../14b-prets/recette.md](../14b-prets/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

v2.5.1 brings no Alembic revision, no Dexie version, no `/sync` type or
shape: the contract keeps its 84 operations, only two descriptions change.
What changes in use:

- a borrowed card that serves no deck goes into one in a single action, through the
  picker, the `+`, “+ A borrowed card”, “Take from stock”, import and
  update from VDB, and the add sheet of Search (D24, D30 to
  D35);
- championship refusals give the number of lent cards, one sentence per
  line, quantities in bold, and D12 and D20 come out together (D25);
- the “Lend” and “Borrow” buttons on a card's sheet, the Address book on the
  phone, the loan counters (D26, D27, D32, D36);
- the update popup shows the notes of all the missed versions, and
  the Account opens a “Version history” (D29);
- on the technical side: `CatalogProvider` (#104), the pytest warnings and
  Starlette 1.11.2 (#105).

Nothing is written in production: everything is played on staging. The “auto”
column says what an automated test already covers (the lot's e2e in
`frontend/tests/e2e-real/support/lot14bPrets.ts`: `borrowedByPickerThenStock`,
`borrowedIntoCompleteDeck`, `borrowedAddButton`, at both widths). The acceptance testing
looks at what they do not see: rendering, touch, the phone, real
queues, and the paths without e2e (VDB import, Search, refusal on replay,
version history).

## Before starting

Staging serves v2.5.0 (tag, redeployed on 28 December 2026). T20 is prepared
**while it still serves it**: a queue written offline by v2.5.0,
replayed after the branch is deployed. With no revision, v2.5.0 can be
redeployed at any time (`-e gurchon_git_branch=v2.5.0`) if T20 has to be redone.

Deploying the branch, from `ops/`, in WSL:
`ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=v2.5.1`.

### Data to prepare on staging

A dedicated test account, `recette-v251` (staging only, password
typed at the keyboard, outside the repository), filled through the API once the branch is
deployed. Cards are in English unless stated; dates are read relative
to the day of the testing.

| Data | Used for | Content |
| --- | --- | --- |
| Address book | T1 to T12 | “Paul” and “Marie” (lenders), “Alice” (outgoing loans) |
| Borrowings with no deck | T1 to T10 | from Paul: 6 Blood Doll (EN, Third Edition), 2 Deflection (EN); from Marie: 2 Blood Doll (FR, another set), 2 Govern the Unaligned (EN). The tests consume these borrowings in order: the quantities leave some margin |
| Unsorted | T5 | 1 available Govern the Unaligned, so that “Take from stock” shows available copies before borrowed ones |
| V1 Proxies | T2 to T5, T10, T19 | deck that allows proxies: Blood Doll, 2 proxies EN Third Edition; Deflection, 1 proxy FR; Govern the Unaligned, 2 proxies |
| V2 Complet | T8 | legal deck, no proxy, “Complete” (without proxy permission), with fewer than 90 library cards or with a crypt card to add |
| V3 Vide | T1, T9 | empty deck, which allows proxies |
| V4 Championnat | T11 | legal deck that plays 2 proxies (Bum's Rush) and 3 real Dodge, 2 of them lent to Alice from the deck, loan dated yesterday |
| V5 Sans proxy | T12 | legal deck without proxy, 3 real Dodge, no loan |
| Tournaments | T11, T12 | “GP du jour” (Grand Prix, today), “Standard du jour” (standard, today), “GP deux jours” (Grand Prix, yesterday and today, one game of yesterday already entered with V5) |

## Tests

### A borrowed card in a deck (D24, D30 to D35)

- [x] **T1. The picker offers a borrowed card** (auto: e2e
  `borrowedByPickerThenStock`).
  *Actions*: V3 Vide, picker, search for Blood Doll; choose the FR printing,
  then “Take this printing”.
  *Expected*: “Of which borrowed” appears after “Already owned”, with
  “Borrowed from Paul: 2 in EN · Third Edition, no deck.” and the
  “borrow” icon. The availability line says “… · 2 borrowed · …”. “Take this
  printing” selects the borrowing's printing. Adding puts the
  borrowed cards into the deck: the line carries the “borrowed” icon and its
  number, “My loans” names V3 as the deck served.
  *Covered*: e2e `borrowedByPickerThenStock`, green in the CI of PR #107
  (`e6deeb0`, 2026-12-28), at 390 and 1440 px.

- [x] **T2. A line's `+` never takes automatically** (auto: vitest
  `lot14dBorrow`, D31).
  *Actions*: V1, detail of Govern the Unaligned (2 proxies), `+` of the counter.
  *Expected*: “Replace proxies” unfolds; nothing is written until
  a choice is made. Marie's borrowed card appears there with her name.
  *Covered*: vitest `lot14dBorrow` and `stockServeBorrowed` (D31), green
  in the CI of PR #107 (`e6deeb0`, 2026-12-28).

- [x] **T3. “+ A borrowed card” replaces a proxy** (auto: e2e
  `borrowedAddButton`, D33).
  *Actions*: V1, detail of Blood Doll, “+ A borrowed card” (next to
  “+ A proxy”); then likewise on Deflection, whose proxy is FR and
  borrowing EN.
  *Expected*: on Blood Doll, several borrowings are possible (Paul, Marie): the
  choice unfolds. On Deflection, only one: the replacement is direct and the
  message names Paul. The line quantity does not change, one proxy fewer,
  including from one printing to another. The button does not exist on a card
  without a proxy, where the row of “Borrowed cards” chips is enough.
  *Covered*: e2e `borrowedAddButton`, green in the CI of PR #107
  (`e6deeb0`, 2026-12-28), at 390 and 1440 px.

- [x] **T4. “Replace with a borrowed card” and its counter** (auto:
  vitest, screenshots `compteur-02-*`, D32, D36).
  *Actions*: V1, Blood Doll, “Replace proxies”, the section
  “Replace with a borrowed card”; set the counter to 2, confirm.
  *Expected*: the counter has the shape of the “Newly acquired
  cards” one (framed “−”, the number without a frame, accent “+”, 44 px on the
  phone). A single entry in Synchronisation for the action. The line
  loses 2 proxies, with no “Printing” to redo.
  *Covered*: vitest `lot14dBorrow` (D32) and `stockServeBorrowed` (a proxy
  replaced without writing the line), green in the CI of PR #107 (`e6deeb0`,
  2026-12-28); screenshots `compteur-02-*` at both widths.

- [x] **T5. “Take from stock” and the summary by lender** (auto: e2e
  `borrowedByPickerThenStock`, vitest `stockServeBorrowed`, D35).
  *Actions*: V1, “Take from stock”; look at Govern the Unaligned, then
  “Take all from Unsorted”; then also take the borrowed cards of
  Paul and Marie for Blood Doll and Deflection.
  *Expected*: the “Borrowed cards” group comes after the storage places, nothing
  in it is chosen in advance; “Take all from Unsorted” takes none.
  The summary says “N borrowed cards (2 from Paul, 1 from Marie) go into the
  deck in place of proxies: they stay in “My loans” until they are
  returned.”, the largest number first.
  *Covered*: e2e `borrowedByPickerThenStock` (one lender) and vitest
  `stockServeBorrowed` (several lenders, order), green in the CI of
  PR #107 (`e6deeb0`, 2026-12-28), at 390 and 1440 px.

- [x] **T6. Import of a VDB list** (no e2e in the lot; vitest of
  `importSheetModel`).
  *Actions*: Decks, “Import”, paste a TEXT list containing 2 Blood
  Doll and 1 Deflection; on the preview, take the borrowed cards.
  *Expected*: the “Borrowed cards” group appears in the preview; the import
  effect names the lenders. The created deck plays these cards as borrowed,
  with no proxy for them. If the borrowings already serve a deck (after T1 to T5),
  first return one of them to “no deck” through “My loans”, or enter a
  new one.
  *Covered*: vitest `lot14dBorrow` (the import offers the borrowed card),
  `vtesLot14dBorrow` (N40, N41, R24) and `stockServeBorrowed`, green in the
  CI of PR #107 (`e6deeb0`, 2026-12-28). Not played against a real VDB
  list.

- [x] **T7. Update from VDB** (vitest of `deckRefreshModel`; to be played
  if staging reaches vdb.im).
  *Actions*: a deck linked to VDB whose new version adds a borrowed
  card with no deck.
  *Expected*: same group and same summary as in T6. A card that the update
  takes out of the deck is not offered (limit from step A).
  *Covered*: vitest `deckRefreshModel` and `vtesLot14dBorrow`
  (`refreshDeck`, card taken out not picked up again), green in the CI of PR #107
  (`e6deeb0`, 2026-12-28). Not played against vdb.im.

- [x] **T8. A “Complete” deck** (auto: e2e `borrowedIntoCompleteDeck`,
  D30).
  *Actions*: V2 Complet, picker or detail, add a borrowed card with no
  deck; synchronise.
  *Expected*: the card goes in, Synchronisation counts no refusal; after
  synchronisation, V2 stays “Complete” and still does not allow proxies.
  If V2 has 90 library cards, take a crypt card: a
  91st library card would make it illegal, hence “In preparation”.
  *Covered*: e2e `borrowedIntoCompleteDeck`, green in the CI of PR #107
  (`e6deeb0`, 2026-12-28), at 390 and 1440 px.

- [x] **T9. The add sheet of Search** (vitest, D34).
  *Actions*: Search, a borrowed card with no deck, “Add”, choice
  “Deck”, V3.
  *Expected*: borrowed cards are offered with the lender's name,
  as in the picker; for the “Collection” or “Storage place” choices, they are
  not.

- [x] **T10. A borrowing refused on replay** (replay vitest, C44; no e2e).
  *Actions*: two devices. On the phone, airplane mode; in V1, put
  Marie's borrowed card in place of a proxy. On the desktop,
  online, return that borrowing in full. Restore the phone's network.
  *Expected*: Synchronisation shows the refusal of the borrowing, with its reason; the
  V1 line keeps its proxy and the closed borrowing stays in the loan log.
  Nothing else is lost.
  *Played on 28 December 2026, failed*: the phone's `loan.update` (entered at
  23:42:56 UTC) was applied at 23:43:39, after the desktop's full return
  (23:43:26); no refusal, the return was erased and Marie's borrowing
  reopened. This is the inherited limit of C44 (last write wins), which
  this test contradicted. Decision of 29 December 2026: lift it in v2.5.1 (D37),
  then replay T10.
  *Replayed on 29 December 2026, after D37*, branch deployed at `91968e3`, new
  account `recette-v251b`: the phone's `loan.update` (entered at 11:43:03
  UTC) was refused at 11:43:36 (`conflict`), after the desktop's full return
  (11:43:27), with “… Ligne qui a changé : Govern the Unaligned (EN · SV5),
  sans deck. Rien n'est écrit : …” (line that changed: Govern the Unaligned,
  no deck; nothing is written). Marie's borrowing stays closed, its
  returns intact; the V1 line keeps its 2 proxies; nothing else
  moves.

### Championship refusals (D25)

- [x] **T11. D12 and D20 together, in the form and on the tournament** (auto:
  pytest N37 to N43 and R22 to R28, vitest `refusalMessage`, “messages”
  tables; C49, C51).
  *Actions*: enter a game of “GP du jour” with V4. Then enter a
  game of “Standard du jour” with V4 (accepted), and change that tournament to
  Grand Prix.
  *Expected*: the entry is refused before the queue; two sentences, each on
  its own line, D12 first: “V4 Championnat a **2 cartes prêtées** pendant le
  tournoi : … tant qu'elles sont prêtées (…)” (V4 has 2 lent cards during the
  tournament) then “V4 Championnat joue
  **2 cartes proxy** pendant le tournoi : …” (V4 plays 2 proxy cards). On
  changing to Grand Prix, the
  refusal gives both sentences at once, and no longer D12 alone. With a single
  lent copy or a single proxy, the singular: “1 carte prêtée”,
  “1 carte proxy”.
  *Covered*: pytest N37 to N43 and R22 to R28, vitest `refusalMessage` and
  `loansD2` (D12 and D20 together), green in the CI of PR #107
  (`e6deeb0`, 2026-12-28).

- [x] **T12. Retroactive D12 and Synchronisation** (C52).
  *Actions*: lend Alice, from V5, 2 Dodge dated yesterday, which covers the
  game already entered for “GP deux jours”; then the same action entered offline
  on the phone, replayed when the network returns.
  *Expected*: online, the loan is refused, with the number of cards in bold.
  Offline, if it gets past the twin, the server's refusal shows in
  Synchronisation in the same form; the first reason follows “Conflit :” (conflict) on
  the same line.
  *Played on 29 December 2026*, account `recette-v251b`: the loan was refused online
  and offline, each time on the device, before the queue (twin of
  C52); the staging log holds no operation and no new loan.
  The server's refusal on replay, and its display in Synchronisation, therefore
  did not come up: covered by pytest R28 and vitest
  `refusalMessage`.

### Screens (D26, D27, D36)

- [x] **T13. A card's sheet** (auto: vitest `loansD2`, screenshots
  `01-fiche-*`, D26).
  *Actions*: Collection, a card that has available copies, then a card with none.
  *Expected*: “Lend” first, as a primary button, hand-up icon,
  then “Borrow”, as secondary, hand-down icon, 44 px. With nothing available,
  only “Borrow”. On the home page, “Track my loans” keeps its double
  arrow icon.
  *Covered*: vitest `loansD2` (D26), green in the CI of PR #107
  (`e6deeb0`, 2026-12-28); screenshots `01-fiche-*` at both widths.

- [x] **T14. The Address book on the phone** (auto: e2e `carnet-mise-en-page`,
  screenshots `02-` to `07-carnet-*`, D27).
  *Actions*: Address book at 390 px then, if possible, at 320 px: an opponent with
  and without a loan, “Rename”, a deletion refusal (“Paul” has a loan), the
  venues.
  *Expected*: the buttons stay on the name's line, on the right, the usage
  counter below; nothing overflows. The Collection and its storage places do not
  change.
  *Covered*: e2e `carnet-mise-en-page`, green in the CI of PR #107
  (`e6deeb0`, 2026-12-28), at 390 and 320 px.

- [x] **T15. The loan counters** (screenshots `compteur-01-*`, D36).
  *Actions*: “Return the cards” on a loan with several lines; the entry
  of a loan (lines); “Return” from a deck line.
  *Expected*: each counter has the shape of T4, with no greyed field and no label
  above; the card name is enough. The number can still be typed at the
  keyboard, on desktop.
  *Played on 29 December 2026*: conforming.

### Release notes (D29)

- [x] **T16. The version history on staging** (auto: e2e
  `release-journal`, vitest `releaseNotesViews`).
  *Actions*: Account, “Version history” link, back; then airplane mode,
  reopen the application and the page.
  *Expected*: `#/compte/versions` opens at both widths. Staging has no
  `release-notes.json`: “No release notes available.” In airplane mode,
  with no kept copy, “The version history needs the network.” Back
  returns to the Account.
  *Covered*: e2e `release-journal` (390 px) and vitest `releaseNotesViews`
  (missing file, offline without copy, back), green in the CI of
  PR #107 (`e6deeb0`, 2026-12-28); screenshots `journal-*` at both widths.

- [x] **T17. The popup with several versions, locally** (vitest, screenshots
  `popup-*`).
  *Actions*: `scripts/run.ps1 dev -UpdateNote`, sign in.
  *Expected*: the popup shows three blocks (v9.9.9, v9.9.8, v9.9.0), from most
  recent to oldest, each under its label and date; the height is
  bounded and scrolls, on phone and desktop alike.
  *Played on 28 December 2026*: conforming.

- [x] **T18. The popup on staging** (e2e `lot12-compte`).
  *Actions*: a device still on the v2.5.0 app shell when the branch is
  deployed.
  *Expected*: the popup opens without notes (no file on staging), and
  “Update” installs the branch. The Account screen says “Application 2.5.0
  · Server 2.5.0”: the numbers move to 2.5.1 only at the release commit,
  and it is the content (the “Version history” page) that shows the branch
  is served.
  *Played on 28 December 2026*, with T20: popup without notes, “Update”
  installed the branch, Account at 2.5.0 in both layers.

### Offline and replay (offline-first criterion, CLAUDE.md §3)

- [x] **T19. The D24 actions offline** (auto: vitest
  `vtesLot14dBorrow`, 18 cases, and offline e2e of `lot14b-prets`).
  *Actions*: phone in airplane mode; in V1, a borrowed card through the
  picker, one through “Take from stock”; close and reopen the application;
  restore the network.
  *Expected*: each action shows at once (“borrowed” icon, proxies
  lowered). When the network returns, the queue empties without refusal; the
  `sync_operation` log, read read-only, places for each action the line
  writes before a single `loan.update` per borrowing (C39, C40).
  *Covered*: vitest `vtesLot14dBorrow` (C39, C40: lines before a single
  `loan.update`; replay C44) and offline e2e of `lot14b-prets`, green in
  the CI of PR #107 (`e6deeb0`, 2026-12-28). The `sync_operation` log
  of staging was not read again.

- [x] **T20. A queue written by v2.5.0 replays without loss** (no e2e
  on a real device).
  *Preparation, staging still on v2.5.0*: on the phone, airplane mode:
  a loan from a storage place, a borrowing “For a deck”, a game, a
  partial return. Do not restore the network.
  *Deployment*: the branch, as above.
  *Actions*: restore the network, wait for it to finish, accept “Update”.
  *Expected*: the `sync.batch` line of the log
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  carries no refusal; the entries are there; the IndexedDB database stays at 110
  in the Application panel.
  *Played on 28 December 2026*: queue prepared offline on v2.5.0, replayed after
  the branch was deployed (`13bea79`): `sync.batch` at 22:04:31 UTC,
  8 operations, 8 applied, 0 replayed, 0 refused. The entries are there,
  “Update” accepted, the IndexedDB database stays at 110.

- [x] **T21. On desktop** (auto: project `desktop-real-backend`).
  *Actions*: T1, T3, T5 and T11 at 1440 px.
  *Expected*: same results; a card's detail and “Take from stock”
  do not overflow with long lender and set names.
  *Played on 29 December 2026*, account `recette-v251b`. First run: in “My
  loans”, a lender with a long name without spaces overflowed the “Who”
  column (`white-space: nowrap` on `.ledger__who`); on the phone, the line's
  grid was wider than the screen and its quantity and buttons went off it.
  Fixed in commit `e4251bb` (`min-width: 0`, `overflow-wrap: anywhere`),
  redeployed to staging, checked again at both widths: conforming, like T1, T3,
  T5, T11, a card's detail and “Take from stock”. Follow-up: an
  e2e overflow check and Stylelint in CI (D38).

### Suites

- [x] **T22. Full suites**, by the CI of PR #107 on `e6deeb0`, on
  28 December 2026, green: pytest 3867 green and 2 `xfail`, without a
  “warnings summary” section (#105, `TestClient` with `httpx2` and Starlette 1.11.2);
  vitest 3266 in 202 files, without unhandled rejection (#104); Playwright 200;
  CRAP without increase (back end 657 functions, worst 21; front end 5547, worst 29). The
  `data-testid` census, outside CI, passes against
  `docs/qa-baselines/testids-v2.5.1.txt` (against the Lot 14b one, three
  identifiers only change family, see `decisions.md`). The local
  suite, slower, was stopped after the back end, which was green too.
  *On 29 December 2026*: CI green on `91968e3`, after D37 (pytest 3929 and 2
  `xfail`, vitest 3305 in 203 files, Playwright 200, CRAP without increase,
  back end 664 functions, worst 21; front end 5590, worst 29). *Replayed on 29 December 2026*
  on the head, `4d135b5`, after T21, D38 and D39: CI green on its four
  jobs. pytest 3929 and 2 `xfail`, without a “warnings summary” section; vitest
  3307 in 203 files, without unhandled rejection; Playwright 200 in `test:e2e`,
  plus the 4 overflow tests of the “Style and overflow” job (204 in
  all); Stylelint and Prettier green; `npm audit` at 0; CRAP without increase,
  back end 664 functions, worst 21; front end 5591, worst 29. The image comparison
  against `main` reports 27 images out of 56, without blocking: the screens whose
  style v2.5.1 changes (loans, a deck's composition, Address book, Account).

## Release

1. [x] CI green on the PR, acceptance testing played, `chore(release): v2.5.1` (versions
   of `pyproject.toml`, `uv.lock`, `openapi.json`, `package.json`,
   `package-lock.json`), PR taken out of draft, merge.
2. [x] No migration trial: v2.5.1 has none. Check that
   `alembic heads` still returns `d4b7e2a9c615`.
3. [x] Release `v2.5.1` on `main`, notes for the user, then
   `ansible-playbook gurchon_hall.yml`. The role backs up the database before
   deploying. Reading the notes no longer requires the token; still check
   its expiry date, since it is still used for cloning.
4. [x] Read-only readings:
   - `/health` returns `2.5.1`; `alembic current` returns `d4b7e2a9c615`;
   - `https://gurchon.spigushe.com/release-notes.json` carries at the top the fields
     of v2.5.1 and a `releases` list that goes back to v1.0.0;
   - the deployment log does not say that the notes were not read;
   - a device still on v2.5.0 sees only the v2.5.1 notes (its
     app shell reads the top object); the list of several versions will only
     show at the next update, from a v2.5.1;
   - after the update, the “Version history” online shows
     “This device's version” on v2.5.1, then opens in airplane mode on
     the kept copy;
   - the first real entry goes through without refusal (`sync.batch`).
5. [x] Closure: `docs/CHANGELOG.md`, current state of `CLAUDE.md` (test
   counts, routes), `docs/README.md`, `docs/roadmap-v2.md`, `decisions.md`,
   rollback section of `docs/reference/deploiement.md`, closing of issues
   #100 to #106.
6. [ ] Optional: `scripts/sync_report.py` in the following days (no rise
   in refusals).

*On 29 December 2026*: CI green on `4d135b5` (T22), PR #107 merged, release
`v2.5.1` published at 15:02 UTC on `98bc2d2`, deployed to production on that
commit
(`failed=0`, copy `vtes-avant-deploiement-20261229T150337Z.db`). `alembic
heads` and the database return `d4b7e2a9c615`; `/health` returns `2.5.1`;
`release-notes.json` carries v2.5.1 at the top and 14 versions in `releases`,
back to v1.0.0; the deployment log did not report missing
notes. On the user's devices: v2.5.1 notes in the
popup, “This device's version” in the Version history, which opens in
airplane mode; first real entries at 15:44 and 15:45 UTC, applied without
refusal. The GitHub token, used for cloning, expires on 2027-01-15. Issues
#100 to #106 are closed by the PR. The tag `v2.5.1` was then moved to the closure
commit, which touches only the documentation: production serves the code of
`98bc2d2`, identical.

### Rollback from v2.5.1

No revision and no Dexie version: `-e gurchon_release_tag=v2.5.0` is enough.
A queue written in v2.5.1 replays on v2.5.0 without loss, with one
exception: a `loan.update` carrying `base_lines` (D37) receives a 422, which the
bisection isolates. The D24 action then leaves the line in proxy and the borrowing
with no deck (C44 path), a change through the form is not
written; the refusal shows in Synchronisation and the action is redone. Championship refusals
revert to their v2.5.0 text. The copy of the version history stays in
`localStorage` without being read. Starlette goes back down to 1.6.0 with the
`uv.lock` of v2.5.0.
