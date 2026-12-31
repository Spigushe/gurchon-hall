# Lot 17: staging acceptance tests and release

> Status: proposed on 11 December 2026, to be run by the user on `gurchon-staging.spigushe.com` (branch `lot-17-manques`, `6f15767`, revision of P12 included, redeployed on 12 December 2026)
> Lot: 17, missing cards and assembly (v2.3)
> See also: [plan.md](plan.md) (P11, P12), [../14c-import-vdb/recette.md](../14c-import-vdb/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

No revision, no Dexie version, no new operation: still 77 operations on 48 paths.
What changes in use: a deck's status is computed by the server on read (“Complete”
if the deck is legal that very day and plays no proxy, “In preparation” otherwise),
the assembly checklist, the removal of the proxy permission when the last proxy
disappears, the ADV icon. The `status` field sent by the API or by a v2.2 queue is
ignored.

Nothing is written in production: everything is run on staging. The `deck.status`
column stays in the database without being read, so rollback is a simple
redeployment of `v2.2.0` (no database to restore).

The “Auto” mention says whether an automated test already covers the scenario. When
there is one, attention goes to what it does not see: the real rendering, touch, the
browser's PDF, real devices.

## What the production report announces

Read-only report, on 11 December 2026, on the 03:30 UTC copy (v2.2.0, revision
`af86e280b054`, the head), computed on the day. Eight non-archived decks are today
“Assembled”: all are legal and all play proxies (from 87 to 102 each). All eight
will therefore move to “In preparation” at release. The other four decks were
already in preparation and remain so. No deck becomes “Complete”, none archived. No
“illegal” case: the case of an assembled deck that becomes illegal does not exist in
this data, test it on staging (T1).

## Before starting

Staging already runs on the branch: the v2.2 queue of T11 can now only be written by
redeploying `main` (see T11). The rest does not depend on the order.

Data to have on staging (the decks of the acceptance tests of 10 December 2026 are
enough, otherwise create some):

- a **legal deck without proxies** (12 crypt cards minimum, 60 to 90 library cards,
  no banned card);
- a **legal deck that plays proxies**;
- an **illegal** deck (crypt too short);
- available copies in “Unsorted” and in a binder, so that the storage places bubble
  has something to say;
- an advanced vampire in a deck, and a POD card (Print on Demand printing) for the
  “POD” of the checklist.

### Data prepared on staging

On 12 December 2026, a test account, `recette-lot17` (staging only, password outside
the repository), received what is needed to run T1 to T10 without entering anything:

| Deck | Used for | Expected state |
| --- | --- | --- |
| T1 Légal sans proxy | T1, T2, T3 | Complete (legal, no proxy, permission ticked for T3) |
| T1 Légal avec proxies | T1, T2, T3 | In preparation (legal, 9 proxies) |
| T1 Illégal | T1, T2, T3 | In preparation (crypt of 8) |
| T4 Checklist | T4, T5, T6, T10 | In preparation, 44 proxies: 28 coloured boxes, 16 empty; advanced vampire (Batsheva), 3 POD cards, notes of 12 lines |
| T7 Prendre au stock | T7 | In preparation, legal, 9 proxies all covered by available copies of “Unsorted”, permission ticked |
| T8a Retirer la ligne | T8 (a) | legal, a single proxy (`1x` line, without an available copy), permission ticked |
| T8b Remplacer depuis le stock | T8 (b) | legal, a single proxy, one available copy in “Unsorted”, permission ticked |
| T8c Mise à jour VDB | T8 (c) | legal, linked to the VDB deck `12761` (TWDA, “Baby meeting”), plus a proxy line absent from VDB (available copy in “Unsorted”): the update removes the line; permission ticked |
| T8d Illégal un proxy | T8 (variant) | In preparation, **illegal** (crypt of 8), a single proxy on a `1x` line (without an available copy), permission ticked: removing the line changes neither the status nor the permission |
| T10 Vampire advanced joué | T10 | Complete, two advanced vampires, one game played (version 1) and a live public link |

“Classeur bleu” (binder) carries the available copies split with “Unsorted” for the
bubble of T5: “Anachronism”, “Body Bag”, “Body of Sun”, “Steadfastness” and “Stone
Dog” of deck T4 say “Unsorted: 1 · Classeur bleu: 2”. For T9, six cards have three
available copies in “Unsorted” and no deck: Far Fatuus, Alpha Glint, Seraph's
Second, Infection, Follow the Alpha, Gargoyle Slave (the first two also have one
available copy in “Classeur bleu”). This data was re-read through the API and on
screen (T4 checklist at 1440 and 390 px) before the acceptance tests.

Restored on 12 December 2026, after a first run of T7, T8 and T9 under the old rule
of P12: T7 and T8a to T8c got back their proxies, their available copies and their
ticked permission, T8d was added, and the deck created during T9 was deleted with
the stock entry it had brought into being. T9 starts again from an account with no
deck other than those of the table, with its six available cards intact.

## Tests

### Computed status

- [X] **T1. Status computed on read** (auto: e2e `lot17-manques` «un deck légal
  sans proxy est Complet…» (“a legal deck without proxies is Complete…”), vitest,
  pytest; still to look at the presentation and a real deck).
  *Setup*: three decks on staging, one legal without proxies, another legal with
  proxies, the last illegal.
  *Actions*: open the deck list, then each deck page.
  *Expected*: the first is “Complete”, the other two “In preparation”. No “Mark as
  assembled” or “Back to in preparation” button, no more sentence “Only a legal
  deck can be marked as assembled”. A deck that was “Assembled” with a proxy or
  illegal before the deployment displays “In preparation”.

- [X] **T2. “Complete” tab («Complets») and home page** (auto: e2e «les statuts
  s'appellent « Complet » et « En préparation »» (“the statuses are called
  ‘Complete’ and ‘In preparation’”)).
  *Actions*: `#/decks`, tabs; then the home page.
  *Expected*: the tab is called “Complete” («Complets», no longer «Montés»), it
  only lists complete decks; the “Drafts” remain separate. The home page says
  “complete decks” («decks complets»). `#/decks?filtre=actifs` still leads to the
  “Complete” tab.

- [X] **T3. The status requested from the API is ignored** (auto: pytest and e2e
  «le statut demandé à l'API est sans effet» (“the status requested from the API
  has no effect”)).
  *Actions*: on a deck in preparation, rename or change the archetype through
  “Edit”. On a complete deck, add a proxy from a card's detail.
  *Expected*: the status only moves by the rule: the complete deck goes back to “In
  preparation” after sync, the deck in preparation does not become complete through
  a form change. Offline, the device keeps the last status known from the server
  until sync (limit decided in the plan, P11).

### Assembly checklist

- [X] **T4. Checklist on screen, mobile and desktop** (auto: e2e «la checklist d'un
  deck : une case par exemplaire» (“a deck's checklist: one box per copy”), at both
  widths; vitest; still to be checked by eye).
  *Setup*: a deck in preparation with real cards, proxies that available copies
  could replace, proxies without an available copy, a POD card.
  *Actions*: deck page, “Assembly checklist”; on a phone, then on a desktop screen
  of 1024 px and more.
  *Expected*: one row per card “3x Card name”; on the right, “POD” where
  applicable, then one box per copy: **grey** (real copy in the deck), **coloured**
  (proxy that an available copy could replace), **empty** (proxy to obtain). The
  legend states the three states. The deck notes fit on about five lines. Two
  columns from 1024 px, one column below. No row overflows, no box changes size
  from one row to another.

- [X] **T5. Storage places bubble** (auto: vitest `checklistFreeWhere`,
  `bubblePlacement`, and the fix `f057775`; real touch is not covered).
  *Actions*: on desktop, hover over a coloured box; on phone, touch it, then touch
  elsewhere.
  *Expected*: a bubble to the left of the boxes, of the kind “Unsorted: 1 · Blue
  binder: 2”, which makes no box move and does not leave the screen, including on a
  row of the right-hand column and on a row at the very top. On touch, it opens,
  then closes at the next touch elsewhere. A grey or empty box shows none.

- [X] **T6. PDF printing** (auto: e2e «la checklist rendue en PDF (média print)
  tient sur une page A4» (“the checklist rendered as PDF (print media) fits on one
  A4 page”); the browser's own PDF is not covered, that is the point of this test).
  *Actions*: on the checklist, “Print” or Ctrl+P in Chrome, destination “Save as
  PDF”, A4, default margins. Once **with** and once **without** “Background
  graphics”. Redo with a deck whose notes are long.
  *Expected*: a single A4 page, white margins, regular side inset, **nothing
  cropped on the right**. With background graphics: grey and coloured boxes in
  colour. Without: the three states remain distinguishable (the legend says so too)
  and the text stays readable. Long notes do not push the checklist onto a second
  page. On Chrome Android, same rendering if possible.

### Proxy permission (P12)

- [X] **T7. “Take from stock” removing the last proxy** (passed on 12 December
  2026, replayed the same day on `6f15767` after the revision of P12, the removal
  moving to the server; auto: e2e ««Prendre au stock » qui retire le dernier proxy
  fait passer le deck Complet» (“‘Take from stock’ removing the last proxy makes
  the deck Complete”)).
  *Setup*: a legal deck all of whose proxies have an available copy, `proxies
  autorisés` (“proxies allowed”) ticked.
  *Actions*: “Take from stock” on the whole deck, wait for sync.
  *Expected*: the deck moves to “Complete”; the “Assembly checklist” button and the
  “proxies allowed” mention of the subtitle disappear; the “Proxies allowed”
  checkbox of the “Edit” form stays and is unticked; ticking it again keeps it
  ticked, with no mention in the subtitle or in the deck list as long as the deck
  remains complete.

- [X] **T8. The other writes that remove the last proxy** (passed on 12 December
  2026, replayed the same day on `6f15767`, illegal deck variant included; auto:
  vitest on the queues; e2e for the VDB update only).
  *Actions*: on a legal deck that plays a single proxy, allowed: (a) remove the
  proxy line from the deck; (b) variant: replace the proxy from a card's detail
  with a copy from stock; (c) an update from VDB that deletes the proxy line.
  *Expected*: in each case, the deck is “Complete” and the proxy permission is
  removed by the same write, after sync. Offline, the box stays ticked until sync.
  *Variant (P12 revised on 12 December 2026)*: on an **illegal** deck that plays a
  single proxy, remove the proxy line: the deck stays “In preparation” and keeps
  its permission.

- [X] **T9. A deck under construction keeps its permission** (passed on 12 December
  2026 under the old rule; rule revised the same day by the user, replayed on
  `6f15767`; auto: pytest; no e2e).
  *Actions*: create a deck with “Proxies allowed” ticked, add real cards from stock
  to it, never a proxy; put a proxy in it then remove it while the deck is illegal;
  finally complete it with real cards until it is legal.
  *Expected*: the permission stays ticked as long as the deck is illegal, proxy
  added then removed included. It lapses at the write that makes it “Complete”
  (after sync). Ticking the box again on this complete deck keeps it, even after a
  card write that leaves it complete. A VDB update that adds proxies to a complete
  deck puts it back to “In preparation” (auto: e2e «une mise à jour VDB qui ajoute
  des proxies…» (“a VDB update that adds proxies…”)).

### ADV icon

- [X] **T10. ADV icon** (auto: e2e «une ligne de crypte advanced porte l'icône ADV
  dans un deck» (“an advanced crypt line carries the ADV icon in a deck”); the
  rendering is still to be seen).
  *Actions*: open a deck with an advanced vampire, on phone and on desktop; the
  played version (`#/decks/<clé>/versions/<n>`); the preview of a shared deck.
  *Expected*: the ADV icon next to the name of the advanced vampire in the tables,
  without breaking the row; nothing next to a non-advanced vampire.

### Replaying a v2.2 queue (offline-first criterion, CLAUDE.md §3)

- [X] **T11. A queue written by v2.2 is replayed without loss** (auto: vitest and
  pytest on a `deck.update` carrying `status`; no e2e on a real device). Staging is
  already on v2.3: v2.2 must first be put back on it.
  *Preparation*: from `ops/`, in WSL, redeploy `main` (v2.2.0) on staging only:
  `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=main`.
  On the phone, open staging, let the update banner be accepted, then check that the
  old shell is indeed loaded: a deck's page shows the “Mark as assembled” button and
  not “Assembly checklist” (“Application 2.2.0” in the Account screen is not enough,
  the branch still carries that number). Cut the network (aeroplane mode) and enter,
  **with the old shell**: a game; a “Mark as assembled” on a legal deck without
  proxies; a “Mark as assembled” on an illegal deck (v2.2 allows it offline); a card
  added to a deck. Do **not** restore the network and do not close the application.
  *Deployment*: redeploy the branch
  (`ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot-17-manques`).
  *Actions*: restore the network on the phone, open the Sync screen, wait for the
  end, accept “Update”, reopen.
  *Expected*: the queue empties without refusal; the game and the card are there;
  the two `deck.update` operations carrying `status` are accepted (the field is
  ignored), and the decks display their computed status (the legal one without
  proxies “Complete”, the illegal one “In preparation”); the `sync.batch` line of the
  journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  carries no refusal; the IndexedDB database stays at its version (100). A v2.2 shell
  still open on another device keeps syncing without error.
  *If redeploying `main` is not wanted*: leave open a staging tab from before
  11 December 2026 22:52 UTC, if one remains, and cut the network in it (DevTools,
  Network, Offline): the page keeps the old code as long as it is not reloaded; its
  offline entry writes the v2.2 queue. Otherwise, no device to prepare: fall back on
  the automated tests and on what the `/sync` refusal journal records after the
  release to production (`scripts/sync_report.py`).
  *Result, on 12 December 2026*: the v2.2 queue entered offline on the phone
  (account `recette-lot17`) was replayed after the redeployment of the branch in a
  batch of 4 operations, 4 applied, no refusal (`sync.batch` of 17:04 UTC); no other
  batch in the journal carries a refusal. Re-read through the API: the game is there,
  the added card too (deck “t9”), “T1 Légal sans proxy” is “Complete” and
  “T1 Illégal” “In preparation”. The version of the IndexedDB database was not
  recorded. Observation during the test: the checklist was offered on “T1 Illégal”,
  without proxies; P12 is extended (button hidden as soon as a deck plays no proxy).

### Suites

- [X] **T12. Full suites** (CI green on `6f15767`, then on `7902982`, on
  12 December 2026: pytest 3530 and 2 `xfail`, vitest 2529 over 156 files, CRAP of
  both layers, Playwright 148 out of 148). To be redone on the head of the branch if
  it moves: `scripts\run.ps1 test`, `npm run test:e2e`, `data-testid` census
  (`docs/qa-baselines/testids-lot-17-cloture.txt`, green on 12 December 2026).

## Release

1. [X] Remaining commits (these acceptance tests, the closing documents), CI green,
   `chore(release): v2.3.0` (versions of `pyproject.toml`, `uv.lock`,
   `openapi.json`, `package.json`, `package-lock.json`), PR taken out of draft,
   merge. Staging today answers `2.2.0` on `/health`: it is the version of the
   branch's `pyproject.toml`, not a defect.
2. [X] Before the release: redo `ops/fetch_backups.sh` to have the previous day's
   copy, and run the status report again (eight “Assembled” announced “In
   preparation”). *Done on 12 December 2026* on the 03:30 UTC copy
   (`vtes-20261212T033001Z.db`), read-only, identical fingerprint before and after:
   nothing has moved since 11 December 2026, eight “Assembled” decks move to “In
   preparation”, none becomes “Complete”, four drafts stay as they are.
3. [X] Release `v2.3.0` on `main`, notes for the user (the status becomes
   automatic, eight decks change display, the checklist), then
   `ansible-playbook gurchon_hall.yml`. The deployment performs neither migration
   nor data write.
4. [X] Read-only reports: `/health` returns `2.3.0`; the Account screen says
   “Application 2.3.0 · Server 2.3.0”; the deck list displays “In preparation” on
   the eight decks recorded; `scripts/sync_report.py` in the following days (no
   rise in `deck.update` refusals).
   *Re-read on 28 December 2026*, on a copy of the night's production backup: no
   entry between v2.3.0 and v2.4.0 (12 and 13 December); since then, 5
   `deck.update` among 271 operations, none refused.
5. [X] Close: `docs/CHANGELOG.md`, current state of `CLAUDE.md`, status of the lot
   in `docs/roadmap.md` and `docs/README.md`, the lot's `decisions.md`,
   `docs/reference/deploiement.md` (rollback: `-e gurchon_release_tag=v2.2.0` is
   enough, no revision; a v2.3 queue that carries a deck that no longer has the
   proxy permission is replayed without any other effect).
