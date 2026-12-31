# Lot 14: acceptance plan and release checklist (F)

> Status: proposed on 2026-12-04, trimmed on 2026-12-08 (“Trimmed version”, 13 tests); played and ticked on 2026-12-08, v2.0.0 in production, the next day's check (5.6) remains
> Lot: 14, Inventories and binders (v2.0.0), issue #48
> See also: [plan.md](plan.md) (“Release (F)”, “Delivered at E”), [rapprochement-r20.sql](rapprochement-r20.sql), [../../reference/deploiement.md](../../reference/deploiement.md)

v2.0.0 is the first version that converts production data
(R20, `af86e280b054`) and the first Dexie upgrade since v1.2 (8 → 10,
displayed 80 → 100 in the Application panel). This document has two parts:
the acceptance plan (sections 1 to 4), which says what to check and where, then the
release checklist (section 5), in the order in which things are done.

**Rule of this lot: all acceptance testing is done locally or on staging, never
in production.** Production only receives the deployment, read-only
records and the user's real entries, as the
instruction of 2026-11-26 requires (`docs/reference/deploiement.md`). The copies of the
production database pulled back to the workstation serve for local trials, and
are thrown away afterwards.

The `ansible-playbook` commands are run from `ops/` (WSL), the `uv`
commands from `backend/` (PowerShell), `npm` and `node` from `frontend/`.

## Trimmed version (decision of 2026-12-08)

The user reduced the acceptance testing to 13 tests, to move on to the rest of the
work on the inventory. This list replaces the grid of section 3 and
the “acceptance” parts of 5.1 to 5.3; those sections remain the reference for
the detail of a scenario and the commands. The release steps that are
not tests (5.4 to 5.6: PR, release, deployment, read-only records
of production, closing) do not change. Nor does the rule:
nothing is written in production.

**Locally, on the workstation** (`scripts\run.ps1 preview`, `backend/vtes.db`)

- [X] **T1. Sheet of a row, at both widths** (R4 and R5, after the
  fixes of 2026-12-08): in the “All” view, the “Owned
  copies” block carries the total; raise it then raise a storage place, in a single
  “Save”; two “Add to another storage place” on the same
  sheet; “Store…”; notes folded behind “Add a note”.
- [X] **T2. Symbol detail, at both widths** (R2): the name of a
  storage place filters the Collection; the detail folds back on a choice, a tap
  elsewhere or Escape.
- [X] **T3. Storage places on the phone** (R1, local Wi-Fi): grids 8 × 4 and
  5 × 2, 44 px cells that do not overflow, refusal of a taken name.
- [X] **T4. Accounts and export** (R12): disposable account, “Unsorted” from the
  first opening; account export in `format_version` 4.
- [X] **T5. Full pytest, machine idle**: 3470 green and 2 `xfail`.
  Played on 2026-12-08, after the full e2e (122 green): 3470 green,
  2 `xfail`, in 32 min 36 s, while T6 to T8 and the `preview` build were
  running in parallel.

Record of 2026-12-08: T2 and T4 good; T1 in error and T3 with a message, to be
detailed and fixed; T5 to be run.

Fixes of 2026-12-08, T1 and T3 to be replayed:

- T1: the note entered in the “Owned copies” block belongs to
  “Unsorted”. When the row had no copy there (everything filed elsewhere),
  it was lost without a message. The total block no longer offers a note in that
  case, and when it offers one, its button and field name “Unsorted”
  (“Add a note to “Unsorted””). A note left on an “Unsorted”
  that is being emptied is refused with a message rather than lost. The note of another
  storage place is entered in its own block; it is sent properly and the row displays it
  (tests at both widths).
- T3: the refusal of a name takes the Nocturne alert status, that of
  `.sync-alert` (accent rule on the left, `color-accent-200` text, in bold). The
  field becomes invalid, the refusal is linked to it and focus returns there.

**On a copy of production** (5.2, locally)

- [X] **T6. R20 on the copy**: migration, time noted, section 4 points 1
  and 2, all the reconciliation counters at 0.
  Played on 2026-12-08 on the nightly backup
  (`vtes-20261208T033005Z.db`): `f7a3c9e1b5d2` → `af86e280b054` in 2.8 s,
  `uv` startup included. Point 1 compliant, exit code 1 expected:
  29 tables identical, `card_copy` 189 “gone” and 189 “new”,
  `deck` (12) and `sync_operation` (476) modified on the single column
  `inventory_id`, `inventory` 0 → 7, `integrity_check` at `ok`,
  `foreign_key_check` at 0. Point 2: 7 accounts, 189 entries (432
  copies), 12 decks, 476 operations in the journal, all the other
  counters at 0.
- [X] **T7. The real volume** (`recette.db`): Collection in the “All” view
  identical to production (rows, total, availability of each deck);
  R11 (Atelier, statistics, picker of a deck, Search, VDB export); a binder
  filled with a few hundred rows then deleted (R8), time noted.
  Scripted part, 2026-12-08 (back-end services on `recette.db`): the
  fullest account has 126 rows, not a few hundred; a binder
  filled with all of them (126 transfers, 216 copies, 3.4 s, 27 ms each),
  then deleted in 49 ms (126 entries, 216 copies back in
  “Unsorted”). The reconciliation of `recette.db` against `avant.db`, replayed
  afterwards, is again at 0 everywhere: the deletion lost nothing.
  `preview` run on `recette.db` (`/health` at `2.0.0`, `/inventaires` as
  401); on-screen comparison with production and R11 done by
  the user on 2026-12-08: good. Copies `apres.db` and `recette.db`
  deleted afterwards, `avant.db` kept.
- [X] **T8. Downgrade refused** on `recette.db`, database left at
  `af86e280b054`. Played on 2026-12-08, binder of T7 still full: refusal
  `RuntimeError` before any modification (« 1 » other storage place, 126
  entries outside “Unsorted”); `alembic current` at `af86e280b054`,
  `integrity_check` at `ok`, `foreign_key_check` at 0.

**On staging** (5.3)

- [X] **T9. Database upgrade**: starting set and queue in aeroplane mode
  (section 2), deployment of the branch, section 4 at 0, record of the set
  replayed with an empty `diff`.
  State surveyed on 2026-12-08, staging still at R19: the set of 2.1 is in
  the database (account `spigushe`, product added on 2026-12-07), but the
  queue of 2.2, entered in aeroplane mode on 2026-12-07 around 17:00, replayed
  against v1.2.2 at 17:43, without refusal. The record of the day
  (`releve-jeu-r19-20261208.txt`) is therefore the one after replay: Deflection
  V5 at 3 owned, 1 played, 2 available, without Anson. It becomes the
  pre-upgrade reference, and a new queue is to be entered before the deployment
  (2.2 bis below).
  Played on 2026-12-08: pre-deployment record identical to the reference
  (database at `f7a3c9e1b5d2`, clone at `e68a3a7`); queue of 2.2 bis entered in
  aeroplane mode on the phone, workstation tab left open; playbook on
  the branch (`7585f5b`, `failed=0`), `/health` at `2.0.0`. Copy
  `vtes-apres-r20.db` taken before any entry (`sync_operation` at 265 on
  both sides), pulled back with `vtes-avant-deploiement-20261208T151753Z.db`.
  Point 1 compliant, exit code 1 expected: 29 tables identical
  (`card_printing_occurrence` in `--by-content`, its keys being rewritten
  by the catalogue import), `card_copy` 45 “gone” and 45
  “new”, `deck` (9) and `sync_operation` (265) modified on the
  single column `inventory_id`, `inventory` 0 → 1, `integrity_check` at
  `ok`, `foreign_key_check` at 0. Point 2: 1 account, 45 entries, all the
  other counters at 0. `releve-jeu-r20.txt`: empty `diff` with
  `releve-jeu-r19-20261208.txt`.
- [X] **T10. Upgrade of a device** (R13): the phone reopened online
  replays its queue without refusal before reloading; banner, database at 100,
  Collection with the recorded numbers.
  Played on 2026-12-08. Phone good: one `sync.batch` batch at 15:22 UTC,
  5 applied, 0 refused, no `"level":"error"` line; record
  (`releve-jeu-r20-apres-file.txt`) equal to the expectation of 2.2 bis. Workstation:
  the tab left open (“Application 1.2.2 · Server 2.0.0”) did not
  show the banner in five minutes, v1.2.2 only rechecking its service
  worker on load and once an hour; “Update” in the
  Application panel made it appear. Fix: version probe
  (`versionProbe.ts`, `decisions.md`), to be checked at the next staging
  deployment (banner in under 5 minutes on a tab in 2.0.0).
- [X] **T11. Short run on the installed phone, in aeroplane mode** (R1, R5,
  R8 and R9 combined): create a binder, file a card into it from the sheet
  of a row, delete a full storage place, come back online; Sync
  screen empty.
  Played on 2026-12-08, staging at `7585f5b`: Sync screen empty
  (observed by the user). Server side, one `sync.batch` batch at 15:41 UTC,
  5 applied, 0 refused: `inventory.create` (storage place 2), `stock.transfer`
  to it, `inventory.create` (storage place 3), `stock.transfer` to it,
  `inventory.delete` of 3, full. Database afterwards: “Unsorted” at 45 entries
  (105 copies), « T11-classeur » (binder) at 1 entry, storage place 3
  deleted, its content back in “Unsorted”.
- [X] **T12. Offline and logs** (R14): opening in aeroplane mode,
  `check-pwa-installability.mjs`, persistent storage; `journalctl` without
  `"level":"error"`, some `sync.batch` with `inventory.*` and `stock.transfer`.
  Played on 2026-12-08, staging redeployed at `fd815b2` (version probe
  served, database left at `af86e280b054`). Workstation: service worker #3
  (`fd815b2`) *activated* after “Update”; “Offline” of DevTools,
  page reloaded: Collection (46 rows, 106 copies, equal to the database) and
  Decks (“Legality offline”) display, “Legal” back online;
  console `[offline] stockage persistant : persisted`.
  `check-pwa-installability.mjs --url https://gurchon-staging.spigushe.com`:
  OK on the automatable criteria. `journalctl` of the day: no
  `"level":"error"` line, two `sync.batch` (T10 and T11) without refusal; the types
  `inventory.create`, `inventory.delete` and `stock.transfer` can be read in
  `sync_operation` (the log only names the types of refusals).
- [X] **T13. Rollback rehearsal**: restore the pre-deployment
  copy, v1.2.2 redeployed, behaviour of a device on Dexie
  10 noted in `deploiement.md`, a queued `inventory.*` refused and isolated,
  then the branch redeployed and section 4 at 0 again.
  Played on 2026-12-08. API stopped, R20 database kept as
  `vtes.db.avant-restauration`, `vtes-avant-deploiement-20261208T151753Z.db`
  put back (R19, SQLite journal in `delete`, no `-wal` to mix in); playbook
  on `main` (`2e22287`): `/health` at `1.2.2`. The entries of T10 and T11
  are lost, as expected.
  Queue: aeroplane mode not being available, the creation of a storage place
  « T13-retour » and a +1 (Gurchon Hall EN Third) were entered on the phone
  while the API was stopped, then replayed against v1.2.2: a `POST /sync`
  as 422 at 16:05:15 UTC (type `inventory.create` unknown, refused before any
  write, absent from `sync_operation`), then the `stock.upsert` alone as 200
  at 16:05:26, applied; the Sync screen shows the refused creation.
  Workstation (tab at `fd815b2`): v1.2.2 banner in a little under
  2 minutes, thanks to the version probe; v1.2.2 shell accepted on a
  Dexie 10 database: it opens, a +1 (.44 Magnum EN Jyhad, 16:10 UTC) is sent
  and applied; Collection not re-read card by card.
  Branch redeployed (`fd815b2`): R20 passes again, copy `vtes-apres-r20-t13.db`
  taken before any entry (267 operations on both sides). Section 4 on
  `vtes-avant-deploiement-20261208T161230Z.db` and this copy: point 1
  compliant (29 tables identical, `card_copy` 46 “gone” and 46
  “new”, `deck` 9 and `sync_operation` 267 on `inventory_id` alone,
  `inventory` 0 → 1, `integrity_check` at `ok`, `foreign_key_check` at 0);
  point 2: 1 account, 46 entries, all the other counters at 0;
  `releve-jeu-r20-t13.txt`: empty `diff` with `releve-jeu-r19-20261208.txt`.

Taken out of the acceptance testing, and why:

- R3, R6 and R7 on staging, and R1 to R8 apart from T1, T2, T3, T7 and T11:
  same code as locally, where they are good at both widths (record of 5.1);
- R9 locally: covered against the real back end by the e2e `parcoursHorsLigne` and
  `fileCompleteRejouee`; the real aeroplane mode is in T11;
- R10: the storage place deleted elsewhere is covered by the e2e
  `correctionVersUnAutreRangement`, the same name created on both sides by
  `test_inventory_create_binds_its_reference_to_the_same_name` (pytest).

## 1. What is played where

| Environment | What is checked there | Limit |
| --- | --- | --- |
| **Local, suites** | pytest, vitest, Playwright (122 tests), CRAP, census, contract, links | already green at E, to be rerun on the final tree |
| **Local, workstation** (`scripts\run.ps1 preview`, `http://localhost:4173`) | all screens at both widths (window at 390 px and at 1440 px), offline through DevTools, two devices simulated by two Chrome profiles | the service worker runs on `localhost`; database `backend/vtes.db`, already at R20 |
| **Local, phone over Wi-Fi** (`http://<ip-lan>:4173`) | rendering and touch (pictogram grid, symbol detail, sheets) | over `http://`, no service worker: **no offline test** on this path |
| **Local, production copy** | R20 on the real data, reconciliation, screens with the real volume, deletion of a big binder | copy thrown away at the end; nothing goes back to the VPS |
| **Staging** (`gurchon-staging.spigushe.com`) | real upgrade from v1.2.2, pending queue replayed, installed phone over HTTPS, aeroplane mode, two devices, rollback rehearsal | test data only |
| **Production** | deployment, `/health`, logs, `check-me` without `--fix`, reconciliation on a pulled-back copy | no scenario, no acceptance write |

## 2. Starting set of staging, in v1.2.2

To be put in place **before** deploying the branch, on staging still on
v1.2.2, so that R20 converts something representative. It has two
parts: what is in the database (online), injected by a script, then the pending
queue, entered by hand on the phone.

### 2.1 Online part: `jeu-de-depart-staging.sql`

[jeu-de-depart-staging.sql](jeu-de-depart-staging.sql) writes, for the
acceptance account, seven entries (12 copies) and three decks, all drafts:
an active deck must be legal, and a draft reserves its copies like
an active deck. What the set covers:

| Case | In the set |
| --- | --- |
| a card in two languages | Govern the Unaligned, EN and FR (Jyhad) |
| a card in two sets | Deflection, Jyhad and V5 |
| an entry with a note | Blood Doll V5, 3 copies |
| a deck in progress, real and proxy | « Recette R20 en cours »: Blood Doll 2, Majesty 1, Conditioning 1 as proxy, without an entry |
| an archived deck that plays real copies | « Recette R20 archivé »: Majesty 1, Govern EN 1 and FR 1 |
| a deleted deck | « Recette R20 supprimé »: frozen list, reserves nothing |
| entries with nothing available | Majesty V5 (2 of 2), Govern FR (1 of 1) |
| a crypt card | Anson, Jyhad |

The script stops without writing anything, on a constraint with a telling name, if the
database is not at R19, if the pseudo is unknown, if a card is missing from the
catalogue, or if the account already has these printings or a « Recette R20 » deck.
It therefore cannot be replayed on the same account: if need be, take
another acceptance account.

Exercised on 2026-12-04 on an R19 copy in the scratchpad: the four refusals
(pseudo left as is, second run, database at R20), then the application; the database
stays sound (`integrity_check`, `foreign_key_check`), the back-end services
re-read the three decks (the deleted one stays readable), R20 passes, the
reconciliation is at 0 and the record below does not change by one line.

From the repository root, in WSL, `<pseudo>` being the acceptance account
of staging (no file to copy to the VPS: the script goes through standard
input, and the pseudo is replaced on the fly):

```bash
STAGING='cd ~/projects/api-gurchon-staging.spigushe.com/backend'

# 1. backup of the staging database, before injection
ssh spigushe@146.59.146.57 "$STAGING && .venv/bin/python scripts/compare_db.py backup vtes.db ~/backups/gurchon-hall-staging/vtes-avant-jeu-r20.db"

# 2. injection (no output if all goes well)
sed "s/'A_REMPLACER'/'<pseudo>'/" docs/lots/14-inventaires/jeu-de-depart-staging.sql \
  | ssh spigushe@146.59.146.57 "$STAGING && .venv/bin/python -c 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.executescript(sys.stdin.buffer.read().decode())' vtes.db"

# 3. record, read-only: to be kept, it is the post-upgrade reference
mkdir -p ops/sauvegardes/staging
sed "s/'A_REMPLACER'/'<pseudo>'/" docs/lots/14-inventaires/releve-jeu-de-depart.sql \
  | ssh spigushe@146.59.146.57 "$STAGING && .venv/bin/python -c 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1],uri=True); [print(*r,sep=chr(9)) for r in c.execute(sys.stdin.buffer.read().decode())]' 'file:vtes.db?mode=ro'" \
  | tee ops/sauvegardes/staging/releve-jeu-r19.txt
```

Expected in the record, for the rows of the set (card, language, set, owned,
played, available, proxies, note), plus the rows the account would already have on
other printings of these six cards:

```text
Anson                 EN  Jyhad  1  0  1  0
Blood Doll            EN  V5     3  2  1  0  Recette R20 : note d'avant le lot
Conditioning          EN  V5     0  0  0  1
Deflection            EN  Jyhad  1  0  1  0
Deflection            EN  V5     2  0  2  0
Govern the Unaligned  EN  Jyhad  2  1  1  0
Govern the Unaligned  FR  Jyhad  1  1  0  0
Majesty               EN  V5     2  2  0  0
```

[releve-jeu-de-depart.sql](releve-jeu-de-depart.sql) is valid before as after
R20: it adds up the storage places. Replayed right after the upgrade (5.3), before
any entry, it must yield exactly the same text (empty `diff`).

Left to do by hand, online: adding a product from the
Collection, and opening the application **online** on the phone
and on the workstation, so that their mirrors receive the set before the queue.

### 2.2 Pending queue, by hand

- on the phone (staging PWA installed), in aeroplane mode: +1 on
  Deflection V5, a new entry (any other card), Anson
  removed, a real copy of Deflection V5 added to « Recette R20 en
  cours », a game entered; close the application without reopening it
  online;
- on the workstation, a tab left open on v1.2.2, without a queue, to see
  the update banner.

**2.2 bis (2026-12-08)**: the first queue having replayed before the upgrade,
a second one, on cards of the set it did not touch: +1 on
Deflection Jyhad, a new entry (a card the account does not have), −1
on Govern the Unaligned EN Jyhad, a real copy of Deflection Jyhad
added to « Recette R20 en cours », a game entered. Expected record after
the upgrade and the replay: that of 2026-12-08 with Deflection Jyhad at 2
owned, 1 played, 1 available, and Govern the Unaligned EN Jyhad at 1 owned,
1 played, 0 available.

These five operations replay after the upgrade (R13): expected record then,
that of 2.1 with Deflection V5 at 3 owned, 1 played, 2 available, and without the
Anson row; the new entry does not appear in it (the record only reads the
six cards of the set), it is checked in the Collection.

## 3. Acceptance scenarios

Each scenario is played locally (L) and on staging (S); “Mob.” and
“Desk.” are the two widths. An offline scenario is played in aeroplane mode
on staging, in DevTools “Offline” locally, then we come back online
and the queue replays **without refusal** (Sync screen empty).

| No. | Scenario | L Mob. | L Desk. | S Mob. | S Desk. |
| --- | --- | --- | --- | --- | --- |
| R1 | Storage places: create, modify, refusals | [ ] | [X] | [ ] | [ ] |
| R2 | Collection in the “All” view and symbols | [X] | [X] | [ ] | [ ] |
| R3 | Filters by storage place and by type | [X] | [X] | [ ] | [ ] |
| R4 | Sheet of a row | [X] | [X] | [ ] | [ ] |
| R5 | Transfer | [X] | [X] | [ ] | [ ] |
| R6 | The deck as a computed zone | [X] | [X] | [ ] | [ ] |
| R7 | “Storage place” field of the three creation paths | [X] | [X] | [ ] | [ ] |
| R8 | Delete a full storage place | [X] | [X] | [ ] | [ ] |
| R9 | Everything offline, then replay | [ ] | [ ] | [ ] | [ ] |
| R10 | Two devices and Sync corrections | [ ] | | [ ] | |
| R11 | Unchanged reads elsewhere | [ ] | [ ] | [ ] | [ ] |
| R12 | Accounts and export | [ ] | | [ ] | |
| R13 | Upgrade of a device coming from v1.2.2 | | | [ ] | [ ] |
| R14 | Offline non-regression (CLAUDE.md §3) | | | [ ] | [ ] |

R10 and R12 are played once per environment. Locally, R10 takes two
Chrome profiles on the same account. R13 and R14 require HTTPS and a
real version upgrade: staging only.

### R1. Storage places: create, modify, refusals

From the “Storage places” button of the Collection bar, then from the filter
sheet.

- “Unsorted” at the top, with its counters, without a pictogram; only its
  notes can be modified;
- create a binder, a box, a drawer and an “other”: the proposed pictogram
  follows the kind (`notebook`, `package`, `dresser`, `cube`) as long as one
  has not been chosen, violet colour by default;
- grid of 32 pictograms in 8 × 4 and 10 colours in 5 × 2, full
  rows; on the phone, 44 px cells that do not overflow the sheet;
  each hue readable on the background;
- rename, change kind, pictogram, colour, notes;
- refused: a name already taken regardless of case and accents
  (« classeur echanges » against « Classeur Échanges »), « non range » and its
  variants, an empty name, a name of more than 80 characters (message “The name
  must be 80 characters at most.”).

### R2. Collection in the “All” view and symbols

- the Collection opens on “All”, without a selector at the top; one row per
  card × language × set, whatever the number of storage places;
- on each row: total owned, then one symbol per storage place and one per
  deck that plays real copies; nothing for “Unsorted”;
- detail: hover and keyboard focus on desktop, tap on the phone; it names
  each zone with its number (“Binder Trades: 2 available”,
  “Deck …: 2 played”); the sum of the numbers equals the total;
- on the phone, the floating pill is hidden while the detail is
  open, and the detail stays in view;
- sortable “Storage places” column on desktop; counters of the category
  tabs in agreement with the rows displayed.

### R3. Filters by storage place and by type

- filter by storage place in the sheet: “All”, each storage place, “In a
  deck”; chip of the active filter, removable; number of the storage place highlighted
  on each row;
- the address carries the filter (`#/collection?rangement=<id>`, `ref:<uuid>` for
  a storage place created offline, `decks`): a link pasted into a new tab
  and the back button keep it; a storage place created offline moves from
  `ref:` to its identifier after sync without losing the filter;
- library card type: disabled as long as the local catalogue is
  incomplete, hidden on the Crypt, combinable with the storage place and the
  search;
- storage place filtered then deleted (here or from the other device): back to
  “All”.

### R4. Sheet of a row

Tap on a row on the phone, double-click on desktop on a row
spread across several storage places.

- overline “In my collection”, one block per storage place (symbol, quantity,
  notes, available, “Store…”, “Remove”) and the decks that play the card,
  read-only, with a link that opens the deck;
- one modification per block gives one operation per changed block, none without
  a change;
- lowering below what the decks play: refused before the queue, with a
  message; “Remove” disabled as long as a deck draws from the storage place;
- “Add to another storage place”, several times on the same sheet, a
  different storage place per addition; the hint “For another language or
  another set, add a new row.”;
- in the “All” view, the top block “Owned copies” carries the total:
  raise it, then raise a storage place or add one, in a single
  “Save”;
- `+` and `−` of the row: target the filtered storage place, otherwise “Unsorted”.

### R5. Transfer

- “Store…” from a block: destination among all the other
  storage places (including a storage place created offline), quantity bounded by what is
  available at the source, reminder of what the decks keep;
- source emptied: the row disappears from that storage place; its note goes to the
  destination (taken over if the destination has none, added on a new line
  otherwise, not copied again if identical);
- **sheet that stays open**: after a transfer or an “Add to another
  storage place”, as long as “Unsorted” keeps at least one copy of the
  row, the sheet stays open and up to date; it closes when it is empty.
  A plain “Save” always closes it;
- store three copies one by one in three storage places: three
  transfers, the sheet closes at the third.

### R6. The deck as a computed zone

- a card in “Unsorted” added as a real copy to a deck: deck symbol
  on the row, “Unsorted” goes down by as much, total unchanged;
- a proxy appears nowhere in the Collection;
- a card present only in a binder: the deck sees it as
  unavailable (picker, availability badge); transfer it to
  “Unsorted”, then add it to the deck;
- an archived deck keeps its copies reserved; a deleted deck keeps
  none;
- legality of a deck unchanged wherever the cards come from.

### R7. “Storage place” field of the three creation paths

- creation of an entry in the Collection, adding a product, addition
  from Search: “Unsorted” by default, or the filtered storage place if the
  Collection is filtered on a single one;
- in Search, field hidden as long as the account only has “Unsorted”, and
  only for “Collection”: “Both” acquires into the deck's storage
  place, hence “Unsorted”;
- acquisition from a deck (Lot 4b) arrives in “Unsorted”.

### R8. Delete a full storage place

- first sheet: what leaves (“N copies over M rows will go to
  Unsorted”); second: “Delete the binder …”;
- afterwards: the cards are in “Unsorted”, quantities added on the
  same card × language × set, notes reconciled; Collection total
  unchanged;
- empty state of a filtered storage place: “This storage place is empty.”, “Add a
  card” (storage place pre-filled), “Store cards here” (banner, storage place
  preselected as destination), “Add a product”, “See the whole
  collection”; no floating pill;
- locally, on the production copy (5.2): fill a binder with
  a few hundred rows by transfers, then delete it, and note the
  response time (B1 measured 216 ms for 1000 rows).

### R9. Everything offline, then replay

In aeroplane mode (staging) or “Offline” (local), chain: create a binder,
pour cards into it, transfer, rename, filter by `ref:`, add a
card to a deck, delete another full storage place. Then come back online:

- the queue replays without refusal, in order;
- after refresh, the Collection is identical to what it showed
  offline (same rows, same symbols, same numbers);
- the other device sees the same state after its refresh.

### R10. Two devices and Sync corrections

- **storage place deleted elsewhere**: A, offline, files a card in the
  binder X; B, online, deletes X; A comes back online. Refusal
  `not_found`, label that names X (or “in the deleted storage place”);
  correct to “Unsorted” or another storage place, the correction applies;
- **same name on both sides**: A and B, offline, create « Boîte rouge » and
  each file a card in it; on replay, a single storage place, which contains
  both cards.

The refusal of a creation with the reserved name and its correction by renaming are not
played by hand: the sheet refuses that name before the queue, like the
server. They are covered by vitest (D2) and by `test_lot14_sync.py`.

### R11. Unchanged reads elsewhere

Against the numbers recorded before the upgrade (staging) or against production
read in another window (local copy, 5.2):

- Atelier, “in N decks”, statistics, availability in the picker of a deck,
  availability badges, Search (“owned”);
- VDB export of a deck, comparison of a shared list, report:
  unchanged.

### R12. Accounts and export

- registration of a disposable account: “Unsorted” present from the first
  opening of the Collection, online as after a first offline use;
- full account export (Account screen): `format_version` at 4, list
  `inventories`, name of the storage place on each entry;
- `uv run python scripts/manage_accounts.py check-me`: no account reported
  (without `--fix`).

### R13. Upgrade of a device coming from v1.2.2 (staging)

With the set and the queue of section 2.

- the workstation tab left open shows the new version banner;
- the phone, reopened online: the queue left in aeroplane mode replays
  **before** the reload, without refusal, operations from before the lot applied to
  “Unsorted”; then the banner offers the update;
- as long as the queue is not empty, the banner does not reload (to be forced on
  the workstation by blocking `api-gurchon-staging.spigushe.com` in DevTools “Request
  blocking”, with an entry queued);
- after reload: IndexedDB database at 100 (Dexie 10), stores
  `inventories` and `stock` filled, Collection in the “All” view with the
  recorded numbers, plus the entries of the queue; footer “Application 2.0.0 ·
  Server 2.0.0”;
- **instruction to keep**: no second storage place is created as long as a device
  of the account is still on the old shell (risk accepted at C1).

### R14. Offline non-regression (staging)

- the application opens in aeroplane mode, Collection and decks included;
- `node scripts/check-pwa-installability.mjs --url https://gurchon-staging.spigushe.com`
  (repository root); Application panel: manifest, service worker
  *activated*;
- `navigator.storage.persist()` still granted (console
  `[offline] stockage persistant : persisted`).

## 4. Reconcile before and after R20

Three runs of the same procedure: the local acceptance database does not need
it (already at R20), but the **production copy** (5.2), the **staging**
database (5.3) and **production** itself, on a pulled-back copy
(5.5), each have one.

1. Two records and the diff, the list of the 29 unchanged tables as argument:

   ```powershell
   uv run python scripts/compare_db.py snapshot <avant.db> avant.json
   uv run python scripts/compare_db.py snapshot <apres.db> apres.json
   uv run python scripts/compare_db.py diff avant.json apres.json --same auth_session bundle card card_discipline_link card_printing card_printing_occurrence card_set card_translation card_type card_type_link clan deck_card deck_share deck_share_card deck_version deck_version_card deleted_deck_card discipline game language participation player sect tournament tournament_deck_version tournament_report tournament_report_version user_account venue
   ```

   Expected, and **exit code 1 expected**: the key of `card_copy` changes,
   `diff` sees all rows as “gone” then “new” there, which it
   counts as a loss. It is the reconciliation of point 2 that judges
   `card_copy`. The rest: the 29 tables identical; `deck` modified on the
   single column `inventory_id`; `sync_operation` modified on the single
   column `inventory_id` (absent before, null after); `inventory` gains
   as many rows as there are accounts; `integrity_check` at `ok`,
   `foreign_key_check` at 0; revision `f7a3c9e1b5d2` → `af86e280b054`.

   On staging, the catalogue update done by the playbook may
   touch the catalogue tables if krcg changed: read their difference as
   information, and switch `card_printing_occurrence` to `--by-content`.

2. The row-by-row reconciliation, migrated database first, earlier copy
   second, both opened read-only:

   ```powershell
   uv run python -c "import sqlite3,sys; from pathlib import Path; ro=lambda p: 'file:'+Path(p).resolve().as_posix()+'?mode=ro'; c=sqlite3.connect(ro(sys.argv[1]),uri=True); c.execute('ATTACH ? AS avant',(ro(sys.argv[2]),)); q=c.execute(Path(sys.argv[3]).read_text(encoding='utf-8')); print(dict(zip([d[0] for d in q.description],q.fetchone())))" <apres.db> <avant.db> ..\docs\lots\14-inventaires\rapprochement-r20.sql
   ```

   Expected: `entrees` and `comptes` to be copied into the checklist, **0 on
   all the other counters** (entries lost, changed or extra, entries
   outside the “Unsorted” of their account, accounts without one “Unsorted”,
   other storage places, decks wrongly attached, availabilities changed, journal
   with a storage place). No discrepancy allowed (plan, F.2).

   Exercised on 2026-12-04 on a copy of the development database brought back to
   R19 in the scratchpad: 68 entries, all at 0; then on a copy damaged
   on purpose (a quantity changed, a binder added), where the query picks up
   the four expected discrepancies.

## 5. Release checklist

Two steps are not to be skipped: the trial on the production copy (5.2)
before staging, and the rollback rehearsal on staging (5.3)
before production. R20 cannot go back down as soon as a second storage place exists:
the pre-deployment backup is the only way back.

### 5.0 Starting survey

- [X] `lot14-inventaires` pushed, up to date with `origin/main` (`2e22287`), without
  a PR. Surveyed on 2026-12-07: seven commits ahead, the last pushed being
  `46495f0` (this acceptance plan); the two Dependabot merges and
  `chore(release): v2.0.0` (`2f517a1`) came afterwards, locally.
- [X] Production and staging: `/health` at `1.2.2` on both (surveyed on
  2026-12-07), release v1.2.2 “Latest”. The tag `v1.2.2` is on `f4194a5`,
  two documentation commits after `e68a3a7` (merge of PR #78): same
  code. Staging on `main` (clone on the VPS, surveyed on 2026-12-07).
- [X] Dependabot PRs opened since v1.2.2: merged into the branch
  (decision of 2026-12-07), one merge per PR so that they close at the
  merge of the lot into `main`: #80 (back end, httpx 0.29.0 and coverage 7.18.0,
  `1d5e3a4`) and #81 (front end, seven updates including vite 8.4.0 and vitest 5.1.2,
  `f90a11a`).
- [X] Devices of the account in production: which ones, on which shell, with
  which queue. They will serve to keep the instruction of R13 in 5.6.

### 5.1 Preparation on the workstation

- [X] Versions at `2.0.0`: `frontend/package.json`, `backend/pyproject.toml`,
  `frontend/package-lock.json`, `backend/uv.lock`, contract re-exported
  (`uv run python scripts/export_openapi.py`, then `--check`) and client
  regenerated (`npm run generate:client`, nothing else must change).
  Commit `2f517a1` of 2026-12-07, five files, one line each; the regenerated
  client does not change.
- [X] `docs/reference/deploiement.md`: “After that of v2.0.0”
  (`/health`, `GET /inventaires` as 401 without a session, `check-me` without
  `--fix`, `sync.batch` line carrying `inventory.*` after a first
  real entry, IndexedDB database at 100) and the rollback (5.7). Written on
  2026-12-07; what becomes of a Dexie 10 device on rollback was
  written there on 2026-12-08, after the rehearsal (T13).
- [X] [decisions.md](decisions.md) of the lot created on 2026-12-07 (decisions A0 to E, deviations,
  known limits: old shell against new API, name of a storage place
  deleted elsewhere unknown to the client, 44 px cells). The “Applied” part
  is added to it in 5.6.
- [X] Suites on the final tree, each with the right number (T5, then CI of PR #82:
  pytest 3470 and 2 `xfail`, vitest 2300 in 136, Playwright 122):
  - [X] `uv run ruff check .`; `uv run pytest`: **3470 green and 2 `xfail`**;
    run of 2026-12-07 under coverage, loaded machine (37 min): `ruff`
    clean, 3469 green, 2 `xfail` and one failure,
    `test_sync_concurrency.py::test_concurrent_replays_of_one_batch_apply_it_once`
    (503 after 5.7 s), green when its file is replayed alone (8 out of 8).
    Second full run the same day (35 min, machine still loaded):
    3468 green, 2 `xfail`, two failures in `test_migrations.py`
    (`MemoryError` of the Alembic subprocess, workstation memory exhausted at the same
    moment), green when the file is replayed alone (279 green, 1 `xfail`); the
    concurrency failure did not recur. To be replayed in full on an idle
    machine;
  - [X] `uv run alembic check` on a scratchpad database upgraded to the head:
    `af86e280b054`, « No new upgrade operations detected » (2026-12-07);
  - [X] `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`,
    `npm run typecheck:tests`: clean on 2026-12-07, after the fixes
    R5 and R2;
  - [X] `npm run test` (PowerShell, `C:\…`): **2300 in 136 files**
    (2249 in 134 before the R5 and R2 fixes, which add
    `stockLineSheetModel.test.ts` and six sheet tests, 2273 before the
    touch-ups of 2026-12-08); 2275 green on 2026-12-08 under coverage, with
    lint, types, front-end CRAP and census; 2288 green the same day on
    the tree after the T1 and T3 fixes; 2300 in 136 green the same
    day under coverage, CRAP without regression, after the version probe
    (T10);
  - [X] `npm run test:e2e`: **122 tests** (9 `chromium`, 62 `real-backend`,
    4 `desktop`, 47 `desktop-real-backend`); an `EPERM` at cleanup or a
    crashed Chromium worker is replayed, a total other than 122 does not count as
    green; if a development back end is running, the two “Reconnection
    needed” failures of the `desktop` project are known. Run of 2026-12-07 on
    the final tree: 120 green and two workers crashed (`0xC0000409`,
    `offline-db-schema.spec.ts` and `lot13-dupliquer-comparer.spec.ts`), green
    on replay. `playwright.config.ts` had to be fixed first: since
    Vite 8.4.0 (#81), a second `vite preview` of the same project refuses to
    start (« Found another Vite preview process »), and the config runs
    two (`dist/` and `dist-real/`); both receive `--bypass-lock`. The
    CI would have failed likewise;
  - [X] `scripts\run.ps1 crap` without regression; back end done on 2026-12-07
    (560 functions, worst 21, no regression, `export_openapi --check` up to
    date); front end the same day on the final tree (4292 functions, none
    above 30, no regression);
  - [X] `node scripts/testid-census.mjs --check ../docs/qa-baselines/testids-lot14-cloture.txt`
    (1051 identifiers): none gone (2026-12-07);
  - [X] `node scripts/check-docs-links.mjs` (root): clean on 2026-12-07,
    after fixing the reference to `decisions.md`, not yet created at the time.
- [X] **Local acceptance testing on the workstation** (section 3, L columns; replaced on
  2026-12-08 by T1 to T4 of the trimmed version), with
  `scripts\run.ps1 preview` against `backend/vtes.db` (already at R20, three
  acceptance storage places). Defects fixed on the branch, suites rerun
  on what changed.

  Record of 2026-12-07 (width stated when the user gave it):

  - R1: good on desktop;
  - R2: good on phone and desktop;
  - R3, R4, R6: good at both widths;
  - R5: good at both widths, with one request (below);
  - R7: good from the Collection, from a deck (Lot 4b acquisition
    checked on Masika: the copy goes into “Unsorted”, reserved by
    the deck) and from Search, after a first run noted as failed (below);
  - R8: good at both widths; binder of 188 rows deleted, response
    immediate to the eye.

  To be fixed or settled at the end of local acceptance testing:

  - [X] R5, adding to a storage place from the sheet of a row, in the “All”
    view: the quantity can exceed the total that the Collection announces for
    the row, which creates copies without saying so. Example noted:
    Ariete, added by 4 preconstructed decks, reached 30 copies. In a view
    filtered on a storage place, addition remains normal. Decision of the user
    (2026-12-07): in the “All” view, the quantity is bounded by the total of the
    row. With 4 in total including 2 in GTEST, Trades does not go beyond 2; to
    go further, raise “Unsorted” or lower GTEST.
    Fixed on 2026-12-07 (`stockLineSheetModel.ts`, `pooledPlan`): in the
    “All” view, “Unsorted” is the reserve of the row and the only block whose
    quantity adds or removes copies (shown at 0 if it has no
    entry). Raising another storage place, or “Add to another
    storage place”, goes as `stock.transfer` from “Unsorted”, bounded by what
    it has available, decks deducted; lowering a storage place gives it back its
    copies. The filtered view keeps the direct write. Tests:
    `stockLineSheetModel.test.ts` and `stockLineSheet.test.tsx`. To be reviewed on
    the workstation;
  - [X] improvement (R2): in the symbol detail, clicking the name of a
    storage place opens the Collection filtered on that storage place. Done on 2026-12-07
    (`ZoneSymbols.tsx`, `stock-entry-zone-link`); a deck remains text. To be
    reviewed on the workstation, at both widths;
  - [X] touch-ups of 2026-12-08: the symbol detail folds back on a
    choice, a tap elsewhere or Escape, and on desktop hover only reopens it
    once the mouse has left the zone (`data-dismissed`); the notes
    of an entry, in the sheet of a row and at creation, are folded
    behind “Add a note” (`NotesField.tsx`, `stock-notes-toggle`),
    a note already written stays visible. To be reviewed on the workstation, at both widths;
  - [X] R5, request of 2026-12-08: in the sheet of a row in the “All”
    view, one must be able to add a copy then file it without
    saving in between. The top block is titled “Owned
    copies” and carries the total of the row (field “Total, all storage places
    combined”), with what remains in “Unsorted” and what the
    decks play there; raising the total immediately opens room in the other
    storage places, a single “Save” sends the “Unsorted” entry then
    the transfer. The total does not go below what is filed elsewhere and
    played. Under the total, “Remove” disappears; a row that is in
    no other storage place keeps the “Unsorted” block as before. Fixed on
    2026-12-08 (`pooledTotal`, `pooledTotalFloor`, `StockLineSheet.tsx`);
    e2e `lot14-inventaires` green (10). To be reviewed on the workstation, at both widths;
  - [X] requests of 2026-12-08, same sheet: “Move” becomes
    “Store” [« Déplacer » becomes « Ranger »] everywhere (“Store…” button of each block,
    transfer sheet “Store copies”, “Store” button, “Copies to
    store”, “Store cards here” of the empty state and its banner); and
    “Add to another storage place” opens several times on the same
    sheet, a different storage place per addition, the additions bounded together by
    what “Unsorted” has available, one transfer each on the same
    “Save”. To be reviewed on the workstation, at both widths.

### 5.2 Trial of R20 on a copy of production (local)

Played on 2026-12-08 in the form of T6 to T8 (trimmed version, records at the top
of this document); the boxes below are ticked on that basis.

Working folder: `ops\sauvegardes\essai-r20\`, ignored by git with the
rest of `ops/sauvegardes/`.

- [X] `bash ops/fetch_backups.sh` (WSL), then, from `backend/`:
  `uv run python scripts/compare_db.py backup ..\ops\sauvegardes\vtes-<date>.db ..\ops\sauvegardes\essai-r20\avant.db`,
  and the same command to `apres.db`. `avant.db` will never be migrated.
- [X] `$env:DATABASE_URL = "sqlite:///C:/Users/Martin/Desktop/gurchon-hall/ops/sauvegardes/essai-r20/apres.db"`,
  **checked with `$env:DATABASE_URL` before running**, then
  `uv run alembic upgrade head`: `f7a3c9e1b5d2` → `af86e280b054`, time
  noted.
- [X] Section 4, points 1 and 2. Record: accounts …, entries …, decks …,
  operations in the journal …; all the reconciliation counters at 0.
- [X] Third copy `recette.db` (`backup` from `apres.db`), for
  local acceptance testing on the real data: `$env:DATABASE_URL` pointed at it,
  `scripts\run.ps1 preview` in the same console (the launched back end inherits the
  variable), sign-in to one's own account in a separate Chrome profile.
  - [X] the API starts (`/health` at `2.0.0`, `/inventaires` as 401 without a
    session);
  - [X] Collection in the “All” view: same number of rows and same total
    of copies as production read in another window; no
    symbol; each deck shows the same availability;
  - [X] R1 to R8 and R11 on the real volume, including the deletion of a big
    binder (R8);
  - [X] downgrade refused before any modification (`uv run alembic downgrade f7a3c9e1b5d2`
    on `recette.db`, which now has storage places), database left at
    `af86e280b054`.
- [X] `Remove-Item Env:DATABASE_URL`, then deletion of `apres.db` and
  `recette.db` (`avant.db` may remain, like any pulled-back backup).

### 5.3 Staging, on the branch

As for v1.2.2: staging on the branch before the PR, so that a
fix found there goes into the same PR.

- [X] Starting set of section 2 on staging still on v1.2.2:
  backup, `jeu-de-depart-staging.sql`, record kept in
  `ops/sauvegardes/staging/releve-jeu-r19.txt`, product added, mirrors
  refreshed online, then pending queue (2.2).
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot14-inventaires`:
  R20 applies, the API restarts, `/health` at `2.0.0`.
- [X] `bash ops/fetch_backups.sh --environment staging` pulls back
  `vtes-avant-deploiement-<date>.db`; a post-deployment copy, taken
  **before any entry** on the VPS
  (`cd ~/projects/api-gurchon-staging.spigushe.com/backend && uv run python scripts/compare_db.py backup vtes.db ~/backups/gurchon-hall-staging/vtes-apres-r20.db`),
  pulled back by the same script; section 4 on the pair, all at 0; record of
  2.1 replayed (into `releve-jeu-r20.txt`), empty `diff` with
  `releve-jeu-r19.txt` (reference taken on 2026-12-08:
  `releve-jeu-r19-20261208.txt`, see T9).
- [X] R13 (upgrade of the devices), then section 3, S columns, phone and
  workstation.
- [X] R14.
- [X] `journalctl -u gurchon-api-staging -o cat --since today`: no
  `"level":"error"` line; `sync.batch` lines with the types `inventory.*` and
  `stock.transfer`.
- [X] **Rollback rehearsal**, on staging only:
  - [X] restore the pre-deployment copy (commands of
    `deploiement.md`, « Restaurer une copie », with `gurchon-api-staging` and
    the clone `api-gurchon-staging.spigushe.com`), then
    `ansible-playbook gurchon_hall.yml -e deploy_env=staging` (on `main`,
    v1.2.2): `/health` at `1.2.2`;
  - [X] on a device upgraded to Dexie 10 with an empty queue: what the
    v1.2.2 shell does (does it open, is the Collection right, must
    the site data be erased?). Note it in `deploiement.md`, rollback
    from v2.0.0;
  - [X] an `inventory.*` operation left in the queue facing the v1.2.2 API:
    refusal expected and isolated by the bisection, without blocking the rest;
  - [X] redeploy the branch: R20 passes again on the restored database, section 4
    at 0 again.
- [X] Reviewed by the user; fixes on the branch, staging run again,
  affected scenarios replayed.

### 5.4 Merge and release

- [X] PR `lot14-inventaires` → `main`, CI green, **merge by merge
  commit**, not squash.
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging` (on `main`):
  `/health` at `2.0.0`, nothing to migrate, a short scenario (create a storage place,
  transfer a card into it, delete it).
  Played on 2026-12-08: staging at `fad8743` (merge of PR #82), database
  left at `af86e280b054`, `integrity_check` at `ok`. Scenario: three
  `sync.batch` batches at 17:08 UTC, `inventory.create`, `stock.transfer` then
  `inventory.delete`, each applied, no refusal; only “Unsorted”
  remains.
- [X] Tag `v2.0.0` on the head of `main`, **full release, not a
  pre-release** (`fastapi_backend` reads `GET /releases/latest`).

### 5.5 Production

Nothing that follows writes acceptance data.

- [X] Just before: the nightly backup present and pulled back
  (`bash ops/fetch_backups.sh`); no real entry in progress.
- [X] `ansible-playbook gurchon_hall.yml --tags backend` then
  `--tags frontend`; `vtes-avant-deploiement-<date>.db` present on the VPS.
- [X] Post-deployment copy, **before any real entry**, on the VPS:
  `cd ~/projects/api-gurchon.spigushe.com/backend && uv run python scripts/compare_db.py backup vtes.db ~/backups/gurchon-hall/vtes-apres-r20.db`
  (read-only access to the served database); both copies pulled back by
  `bash ops/fetch_backups.sh`, then section 4 locally: all at 0, same
  `comptes` and `entrees` as in 5.2 give or take the real entries made
  between the two copies.
- [X] From the workstation, read-only: `/health` at `2.0.0`;
  `curl -si https://api-gurchon.spigushe.com/inventaires` as 401 without
  `Set-Cookie`; `/listes/zzzzzzzz` and `/comptes-rendus/zzzzzzzz` still
  as 404; `journalctl -u gurchon-api -o cat --since today` without
  `"level":"error"`.
- [X] On the VPS: `uv run python scripts/manage_accounts.py check-me`, without
  `--fix`: no account without “Me” or without “Unsorted”.
- [X] Release v2.0.0 “Latest”.

Record of 5.5, on 2026-12-08: release v2.0.0 “Latest”, tag on `fad8743`
(published at 17:15 UTC). Before: production at `1.2.2` (`e68a3a7`), nightly
backup `vtes-20261208T033005Z.db` pulled back, no write for
30 minutes (reads from a device of the account around 17:08 UTC). Playbooks
`--tags backend` then `--tags frontend` passed;
`vtes-avant-deploiement-20261208T171844Z.db` on the VPS. `/health` at `2.0.0`
on `fad8743`, database at `af86e280b054`. Copy `vtes-apres-r20.db` taken at
17:23 UTC, no sync between the two copies (479 operations in the
journal, including 3 real entries of the day made before the deployment). Section
4: point 1 compliant, exit code 1 expected (29 tables identical,
`card_printing_occurrence` in `--by-content` after the catalogue re-read,
`card_copy` 189 “gone” and 189 “new”, `deck` 12 and
`sync_operation` 479 modified on `inventory_id` alone, `inventory` 0 → 7,
`integrity_check` at `ok`, `foreign_key_check` at 0); point 2: 7 accounts,
189 entries, all the other counters at 0, as in T6. `/inventaires` as
401 without `Set-Cookie`, `/listes/zzzzzzzz` and `/comptes-rendus/zzzzzzzz` as
404, no `"level":"error"` line of the day, `check-me`: « Tous les comptes
ont un joueur Moi et un rangement Non rangé. »

### 5.6 Devices and closing

- [X] Each device of the account (surveyed in 5.0): banner accepted, database at
  100, footer “Application 2.0.0 · Server 2.0.0”, Collection in the
  “All” view with the previous total, no symbol. Read-only; if a
  real entry was waiting, it replayed (Sync screen empty),
  but none is provoked.
  Observed by the user, on 2026-12-08: all devices moved to
  2.0.0, Collection good.
- [X] **Instruction**: first real storage place created only once all the
  devices have moved to 2.0.0. Lifted on 2026-12-08, all devices being on
  2.0.0.
- [X] The next day: nightly backup pulled back, `.vtes-*.db.part`
  absent from the VPS.
  Record of 2026-12-09: `bash ops/fetch_backups.sh` copies
  `vtes-20261209T033011Z.db` (19 copies on the server, 18 already on the
  workstation); no `.vtes-*.db.part` in `~/backups/gurchon-hall/`. The
  pulled-back copy, opened read-only: `integrity_check` at `ok`, database at
  `af86e280b054`, 7 rows in `inventory`.
- [X] Issue #48 closed by the user.
- [X] Closing: `docs/CHANGELOG.md` (v2.0.0, date, tag, R20, content, link
  to `decisions.md`); CLAUDE.md (header: v2.0.0, 33 tables, twenty
  revisions applied, 77 operations on 48 paths; suite figures:
  pytest 3470 and 2 `xfail`, vitest 2300 in 136, e2e 122 (9, 62, 4, 47);
  census `testids-lot14-cloture.txt`); `docs/roadmap.md` and
  `docs/README.md` (Lot 14 delivered, Lot 14b next); `decisions.md`
  “Applied on …”; this checklist ticked.

### 5.7 Rollback from v2.0.0

To be copied into `deploiement.md` in 5.1, completed by the rehearsal of 5.3.

- R20 cannot go back down as soon as an account has a second storage place, an entry
  or a deck targets a storage place other than “Unsorted”, a storage
  place operation is in the journal or an “Unsorted” carries a note. In practice,
  the rollback is the restoration of `vtes-avant-deploiement-<date>.db`,
  then `ansible-playbook gurchon_hall.yml -e gurchon_release_tag=v1.2.2`. Everything
  entered since is lost, storage places included.
- On each device upgraded to Dexie 10: nothing to do according to the rehearsal
  (T13); the v1.2.2 shell opens on the database and syncs. If the
  Collection seemed wrong, empty the queue then erase the site data.
- An `inventory.*` or `stock.transfer` operation left in the queue would be
  refused by the v1.2.2 API and isolated by the bisection: enter it again after
  upgrading again.

## 6. Completion criterion

Taken from the plan: an account creates its storage places with their symbol, fills them
by hand or by transfer, reads its Collection in the “All” view with the
symbols of its storage places and its decks, filters it by storage place and by
type, deletes a full storage place without losing a card, all offline,
on mobile and desktop (T1 to T13 of the trimmed version of 2026-12-08, which
replaces section 3 here); production is
migrated without discrepancy (5.2 and 5.5, all at 0); a pending queue has replayed
on a phone (R13, staging); green suites with the right numbers; v2.0.0
published, issue #48 closed, decisions recorded.
