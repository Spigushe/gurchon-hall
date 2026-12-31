# Decisions: Lot 14, Inventories and binders (v2.0.0)

> Status: written on 2026-12-07 during step F; applied on 2026-12-08 (v2.0.0 in production, section “Applied on 2026-12-08”)
> Lot: 14, Inventories and binders (v2.0.0), issue #48
> See also: [plan.md](plan.md), [recette.md](recette.md), [../../reference/modele-donnees.md](../../reference/modele-donnees.md), [../../reference/sync.md](../../reference/sync.md)

Settled during Lot 14 (P1 to P9 settled by the user on 2026-11-29 at
step A0, with four follow-up questions; design decisions A1 to A10,
clarified by the architect at A1; deviations and requirements added at each step from B1
to E). The plan, the deliveries per step and the detail of the deviations are in
[plan.md](plan.md), which is authoritative for the detail. What holds today is in
`docs/reference/`: model, contract, routes and `/sync`.

On screen we speak of **storage places** (binder, box, drawer); in the code, the
contract and the database, the resource is called `inventory`. “Unsorted” is the
reserved storage place of each account, “All” the view of the Collection that brings together
storage places and decks.

## Settled

- **A storage place (P1)** is a physical set of cards, at a single level.
  Each owned copy is in exactly one storage place, “Unsorted”
  included, and an account's stock is the sum of its storage places. Decks are
  not storage places in the database.
- **Kinds and symbols (P2, A1).** Four kinds to choose from, `binder`, `box`,
  `drawer` and `other`; `unsorted` is reserved for “Unsorted”. Each storage place has
  a pictogram and a colour, taken from closed lists for an identical rendering
  everywhere, offline included. Thirty-two pictograms from
  `@phosphor-icons/react` 2.1.10, without `Stack` or `Cards`, already taken by the
  Collection and the decks; the kind proposes its own (`notebook`, `package`,
  `dresser`, `cube`) as long as the user has not chosen one. The krcg clan
  glyphs are discarded: their font declares no licence. The lists are
  named CHECKs, so one more pictogram will require a revision.
- **Ten colours, deviation from the plan validated on 2026-11-29.** The Nocturne theme has
  only one accent and a neutral ramp, nothing to choose from: `neutral`, `violet` (the accent,
  default colour) and eight new hues, now the tokens
  `--color-inventory-<nom>` of the design system. They serve as the stroke of the
  pictogram, never as a flat fill, at 4.5:1 at least on the background and the surface (4.7:1
  at the lowest, checked by a test). A `red` chosen for a box is not an
  interface state.
- **“Unsorted” (A1)**, one per account (partial unique index), stored under that name.
  It cannot be renamed, changes neither kind nor symbol and cannot be deleted;
  only its notes can be modified. A name that folds to « non range » is refused
  with 409. R20, registration and `manage_accounts.py create` create it;
  `check-me` reports an account without “Me” or without “Unsorted”, and `--fix` creates
  what is missing.
- **The Collection in the “All” view (P3).** It always opens on “All”, without a
  selector: the storage place is a filter, carried by the address
  (`#/collection?rangement=<id>|ref:<uuid>|decks`) so that a link and the back
  button keep it. A row remains a card × language × set and groups
  its entries from all storage places; this grouping is done in the mirror, it
  is not an API resource (A2). The row carries the total, then one symbol
  per storage place and one per deck that plays real copies; “Unsorted” has
  no symbol. The detail opens on hover and keyboard focus on desktop, on
  tap on the phone. The filter by library card type reads
  `cardDetails`, is disabled as long as the local catalogue is incomplete and
  disappears on the Crypt.
- **The deck, a computed zone (P4, A3).** Nothing moves in the database: a played card
  remains counted in its storage place and reduces its number of available copies. On screen, the
  deck shows its real copies under the same pictogram for all decks,
  the storage place it draws from shows what remains available, and the sum equals the total.
  Proxies do not appear in the Collection. `deck.inventory_id` is
  mandatory for a non-deleted deck, archived included, and null for a deleted
  deck, which reserves nothing. In Lot 14 the service always sets “Unsorted”,
  and `DeckCreate` like `DeckUpdate` refuse the field: playing a card from a
  binder means transferring it to “Unsorted” then adding it to the deck.
- **Accounting per storage place (A4).** For each storage place and each entry, the
  real copies allocated by the non-deleted decks that draw from it do not exceed
  `quantity_owned`. The storage place is a mandatory parameter, without a default, of
  each function of `services/stock.py`, so that an omission fails at type checking;
  “Unsorted” by default is only resolved in the routes. Acquisition from
  a deck (Lot 4b) goes into the deck's storage place. Since all entries and
  all decks are on “Unsorted” after R20, the availability of each entry
  there is the same as before: that is what the reconciliation compares.
- **The transfer (A5, P5)** is a delta, `POST /stock/transferts` and
  `stock.transfer`, idempotent through the journal like adding a product. Two
  `stock.upsert` would leave the collection wrong if the second were refused. 409
  beyond what is available at the source or the destination's ceiling, 422 for the same
  storage place compared after resolution. The destination is created if needed; the
  emptied source is deleted, and its note goes to the destination: taken over if the
  destination has none, added on a new line otherwise, not copied again if identical.
- **Deleting a full storage place (P6)** is allowed. The server pours each entry
  into “Unsorted”, quantities added under the same key and notes reconciled
  as in the transfer, then deletes the storage place, in one transaction and a single
  `inventory.delete` operation. Exceeding the ceiling returns 409 without moving
  anything. The route returns 200 and what it poured (`InventoryDeleteResult`), not
  204. On screen, two confirmations in the same sheet, the first announcing
  what leaves. Measured at B1: 1000 rows in 216 ms, 3000 in 724 ms.
- **Management (P7, P8)** in a “Storage places” sheet, opened from the Collection
  bar and from the filter, without a design handoff. Grids with full
  rows (requirement of 2026-12-03): 32 pictograms in 8 × 4, 10 colours in
  5 × 2; the labels of the four pictogram groups are therefore no longer
  rendered, the grid order keeps them.
- **Sheet of a row and “Storage place” field (D2).** One block per storage place
  (quantity, notes, available, “Move…”, “Remove”), the decks that play the
  card read-only, “Add to another storage place”. One `stock.upsert` per modified
  block, none without a change; a decrease below what the decks play is
  refused before the queue. After a transfer, the sheet stays open as long as
  “Unsorted” keeps a copy of the row (requirement of 2026-12-03). The `+` and
  the `−` of a row target the filtered storage place, otherwise “Unsorted”. Creation,
  adding a product and Search have a “Storage place” field, “Unsorted” by default or
  the filtered storage place; in Search it stays hidden as long as the account only has
  “Unsorted”, and “Both” acquires into the deck's storage place.
- **Sheet of a row in the “All” view, fixed during acceptance testing (F, decisions of
  2026-12-07 and 2026-12-08).** The sheet no longer creates copies without
  saying so. As soon as the row is filed elsewhere than in “Unsorted”, the top
  block is titled “Owned copies” and carries the total: it is the only
  place where copies are added or removed, and what no storage place takes stays
  in “Unsorted”. Raising another storage place takes available copies from it,
  lowering it gives them back to it, through `stock.transfer`; one can therefore raise the total then
  file without saving in between, a single “Save” sending the
  “Unsorted” entry then the transfers. The total does not go below what is filed
  elsewhere and played by decks. In a view filtered on a storage place, each block
  keeps its direct write. “Add to another storage place” opens
  several times on the same sheet, a different storage place per addition. The
  transfer is called “Store” [French « Ranger »] everywhere (“Store…”, “Store cards
  here” [« Ranger… », « Ranger des cartes ici »]), in place of “Move” [« Déplacer »].
  Other touch-ups from acceptance testing: the name of a
  storage place, in the symbol detail, filters the Collection on it; this
  detail folds back on a choice, a tap elsewhere or Escape; the notes of an
  entry are folded behind “Add a note” as long as they are empty.
- **Contract (A6): 77 operations on 48 paths.** `/inventaires` and
  `/inventaires/{id}` on the pattern of `/lieux`, with three read counters.
  The `/stock` routes keep their paths and take `inventory_id` as an
  optional parameter, “Unsorted” by default: an old call targets the place
  where the whole collection was before the lot. `CardCopyCreate` and
  `BundleDeposit` take an optional `InventoryRef`; a `client_ref`
  sent online returns 422, another account's storage place 404.
- **`/sync` (A7).** Four types, `inventory.create`, `inventory.update`,
  `inventory.delete` and `stock.transfer`. `stock.upsert`, `stock.delete` and
  `bundle.deposit` gain an optional storage place reference: it is an intended
  deviation from D4 of Lot 4, so that an operation entered before the lot replays on
  “Unsorted”, where it would have applied. `inventory.create` binds its `client_ref`
  to the storage place with the same folded name, without taking the received kind or symbol, and
  refuses the name of “Unsorted” as `conflict`. A storage place that is deleted, unknown or
  of another account returns `not_found`. The journal carries `inventory_id`, that of the
  destination for a transfer. The verdict of a `stock.upsert` now gives
  the identifier of “Unsorted” instead of `null`. Lot 15 will change the storage
  place of a deck through `deck.update`, without a new type; Lot 14b will recreate the journal
  if it queues loans.
- **R20, `af86e280b054` (A8).** Creates `inventory` and one “Unsorted” per account,
  then recreates `card_copy` (storage place in the key, all entries in the
  “Unsorted” of their account), `deck` and `sync_operation`, journal copied row by
  row. Upgrade without a guard, rendered offline by `--sql`. The downgrade is refused
  before any modification as soon as an account has a second storage place, an entry
  or a deck targets another storage place, a storage place operation is in the journal
  or has left in it an `inventory_id` outside “Unsorted”, or an “Unsorted”
  carries a note. The ORM relationships `CardCopy.deck_allocations` and
  `DeckCard.card_copy` are removed, since the correspondence now goes
  through `deck.inventory_id`. 33 tables, twenty revisions.
- **Account export in form 4 (A9)**, accepted on 2026-11-30: list of
  `inventories` without identifier and name of the storage place on each entry, the same
  card possibly appearing several times.
- **Offline layer (A10).** Dexie in two notches, as in Lot 4: version 9
  adds `inventories` and drops `stock`, version 10 recreates `stock` under the
  key `[inventoryId+cardId+languageCode+cardSetId]` and empties `decks` (not
  necessary, kept by the user on 2026-11-30). The queue, the settled
  operations and the references do not move. `refreshStock` reads `/inventaires`
  then `/stock` and replaces both stores in a single transaction; against
  an API from before the lot, it fails without touching the mirror. An operation without a
  storage place targets “Unsorted” and does not write the field, so that the fingerprint
  of an operation from before the lot does not change. A storage place created offline is
  read under `ref:<uuid>`. A single projection (`projectStockLines`) gives for
  each row the total, the available count per storage place and the allocated count per deck; its computed
  zones go through `COMPUTED_ZONE_SOURCES`, where the loans of Lot 14b
  will be added. The generic core names no storage place.
- **Sync screen.** A storage place selector (keep, “Unsorted” or
  another, origin and destination for a transfer) corrects a `not_found` on
  a deleted storage place and an `unresolved_client_ref`. An `inventory.create`
  refused for a reserved name is corrected by renaming it. The label of a refusal names
  the storage place when the queue keeps its name, otherwise it says “in the deleted
  storage place”.
- **What the lot does not do**: no deck draws from anywhere other than
  “Unsorted” (Lot 15, #49); no loans (Lot 14b, v2.1); no import or export
  of a VDB collection (Lot 16); no storage place shared between accounts (P9,
  ideas reserve) and no fine position in a binder. The legality of a deck does not
  depend on where the copies come from.
- **Dependabot updates taken on board** (5.0, decision of 2026-12-07): #80
  (back end) and #81 (front end) enter the branch by one merge each, before
  `chore(release): v2.0.0`, so that they close when the lot is merged into
  `main` and a single test pass validates them with the rest.
- **Version probe (acceptance test T10, 2026-12-08).** A tab of the workstation left
  open on v1.2.2 did not show the v2.0.0 banner in five minutes:
  the shell only rechecks its service worker when a page loads and once
  an hour. At the user's request, the shell now probes
  `GET /health` every 5 minutes and rechecks at once, then every minute,
  when the server version differs from its own (`versionProbe.ts`). Nothing
  on the API or contract side. The gain only applies from the next update: the
  production devices in v1.2.2 keep the one-hour delay to move to
  v2.0.0.
- **`data-testid`**: closing reference
  `docs/qa-baselines/testids-lot14-cloture.txt`, 1051 identifiers, none gone.

## Release

This is the first version that converts production data, and the first
Dexie upgrade since v1.2 (8 → 10, displayed 80 → 100 in the Application
panel). The acceptance plan and the checklist are in [recette.md](recette.md):

- all acceptance testing is done locally or on staging, never in production;
- staging, still in v1.2.2, receives a starting set by script
  (`jeu-de-depart-staging.sql`, recorded by `releve-jeu-de-depart.sql`) and a queue
  entered in aeroplane mode, so that R20 and the upgrade of a device have something
  to convert;
- R20 is tried first on a copy of production, then on staging, then
  on production; each run is reconciled row by row
  (`rapprochement-r20.sql`), with no discrepancy allowed;
- the rollback is rehearsed on staging before production;
- instruction: no second storage place as long as a device of the account is still on
  the old shell.

## Known limits

- **Old shell against new API.** A device left on Dexie 8
  refreshes `GET /stock` under the old key: two entries of the same row in
  two storage places overwrite each other there, and a tap on the stepper would write into
  “Unsorted” the quantity of another storage place. No simple server guard
  recognises the old client: risk accepted on 2026-11-30, held in check by the instruction
  above.
- **No rollback through the migration** once use has started: the
  R20 downgrade is refused, and only the pre-deployment backup brings back
  v1.2.2, with the loss of everything entered since.
- **v2.0.0 banner on a tab in v1.2.2**: up to an hour after
  the tab was opened, unless reloaded; the version probe only exists
  from v2.0.0.
- **Name of a storage place deleted from another device**: the client does not
  know it, and the refusal says “in the deleted storage place”.
- **Temporary “Unsorted”**: as long as the mirror has not received it, its key is
  `id:0` and the transfer from or to it is disabled.
- **Pictogram cells on the phone**: 44 × 44 px in 8 × 4, obtained by letting
  the grid encroach by 14 px on each side on the sheet margin; no
  divisor of 32 fits 44 px in the usable width.
- **Creation with the reserved name**: the sheet refuses this name before the queue, like the
  server, so that its refusal by `/sync` and the correction by renaming are not
  played by hand; vitest and `test_lot14_sync.py` cover them.
- **e2e on Windows**: `EPERM` when cleaning up the disposable database and crash of a
  Chromium worker, replayed green; a run only counts if it has 122 tests.
- **Reference tests**: `backend/tests/test_lot14_contract.py`,
  `test_lot14_inventories.py`, `test_lot14_sync.py`, section “Lot 14” of
  `test_migrations.py` and the matrix `test_lot6_authorization_matrix.py`; on the
  client side `vtesLot14Db`, `vtesLot14Lines`, `vtesLot14Operations`,
  `vtesLot14Overlay`, `stockLinesModel`, `inventoriesModel`, `inventorySymbol`,
  `stockInventories`, `stockLineSheet`, `searchInventory`,
  `syncInventoryCorrection` and `lot14LabelsAndCorrections`; e2e
  `lot14-inventaires` at both widths against the real back end; screenshots of
  `docs/qa-baselines/lot14-e/`.

## Applied on 2026-12-08

Release of v2.0.0, step F; checklist and full records in
[recette.md](recette.md), acceptance testing trimmed to thirteen tests on 2026-12-08.

- **Locally (T1 to T5)**: sheet of a row and storage places on the phone fixed
  during acceptance testing (the “Unsorted” note never lost, refusal of a name with alert
  status), then replayed; full pytest, 3470 green and 2 `xfail`.
- **On a copy of production (T6 to T8)**: R20 in 2.8 s, 7 accounts, 189 entries,
  reconciliation at 0; Collection and reads identical to production; a
  binder of 126 rows filled then deleted without loss; downgrade refused.
- **On staging (T9 to T13)**: upgrade from v1.2.2 with starting set and
  pending queue, reconciliation at 0 and identical record; phone queue
  replayed without refusal; offline journey of a binder; rollback rehearsed
  (copy restored, v1.2.2 redeployed, queued `inventory.create` refused with 422
  without blocking the rest, v1.2.2 shell opened on a Dexie 10 database), then R20
  replayed, reconciliation at 0.
- **Version probe** added during acceptance testing (T10, `fd815b2`): banner in
  under 2 minutes on the staging rollback, against at most an hour before.
- **PR #82 merged by merge commit, tag `v2.0.0` on `fad8743`**, release
  “Latest”; staging on `main`, short scenario without refusal.
- **Production**: `--tags backend` then `--tags frontend`; R20 applied,
  reconciliation of the pre-deployment copy and of the copy taken before any
  entry at 0 (7 accounts, 189 entries), `check-me` without `--fix` with no discrepancy, log
  without errors. All the user's devices moved to 2.0.0, Collection
  good; the instruction on the second storage place is lifted.
- **Suites at the merge** (CI of PR #82): pytest 3470 and 2 `xfail`, vitest 2300
  in 136 files, Playwright 122; census of 1051 `data-testid`, none
  gone.
