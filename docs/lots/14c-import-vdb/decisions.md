# Decisions: VDB import lot (v2.2.0)

> Status: written on 9 December 2026 during step A4, completed on 10 December 2026 (P10, P11, acceptance testing and release); lot closed, v2.2.0 in production
> Lot: VDB import (v2.2), decided on 2026-12-09 (V11 of the roadmap), moved from v2.1 to v2.2 the same day (V12)
> See also: [plan.md](plan.md), [../a-venir/prendre-au-stock-plan.md](../a-venir/prendre-au-stock-plan.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Settled during the VDB import lot: P1 to P9 by the user on 9 December 2026 at
step A0, P10 and P11 on 10 December 2026, then the architect's clarifications at A1 and the
orchestrator's at A2. The plan, which is authoritative for the detail, is in [plan.md](plan.md).
What applies today is in `docs/reference/`: the order of writes in `sync.md`
(section “Lot Import VDB (v2.2)”), the import conventions in
`regles-vtes.md`.

## Settled

- **Proxy first, taking second.** A card served from the collection is written
  as two `deck_card.upsert` on the same key: the part that goes in, as a
  proxy, then the take, which lowers `proxy_quantity`. A transfer from another
  storage place to “Unsorted” goes between the two. A take refused on replay
  leaves the line as a proxy, never a deck with cards missing. No route, no
  contract field, no `/sync` type, no migration, no Dexie version.
- **Fixed order within a transaction**, arranged by `orderDeckWrites`
  (`frontend/src/offline/vtes/deckWrites.ts`): deck creation or patch,
  removals of the update, lines written, origin lines removed
  entirely (`dropped`), transfers, takes, removal of the proxy permission.
- **Four conditions set at A1** (tests in
  `backend/tests/test_lot_import_vdb_sync.py`): a line that already holds real
  copies receives only the part that goes in (`q+n`, `p+n`); the origin line
  goes down by removing proxies (`q-n`, `p-n`), without `lowerLine`; an emptied
  origin line is removed by `deck_card.delete`, never by an upsert to 0
  (422 on the whole batch); the proxy permission goes first as soon as the
  transaction writes a proxy.
- **The proxy permission is always granted back (A2, orchestrator's decision).**
  It goes first even when the mirror says it is already granted, and also for an
  update from VDB without a take: a mirror lagging behind on another device
  would get the redone lines refused after their removals. Two Lot 9 tests
  now expect this leading `deck.update`.
- **Any printing can be taken (P1).** P5 of the “Take from stock” plan (same
  printing only) is replaced: the order above makes it safe to take
  another language or set. Printings are sorted by the line's language,
  then the best stocked language, then the most recent set.
- **Nothing is chosen by default (P2, against the proposal).** Each
  printing has one counter per storage place, at zero. “Take all from Unsorted”
  fills the “Unsorted” counters up to the need; “Reset all to
  zero” empties them. P3 of the “Take from stock” plan (ticked boxes) is
  replaced.
- **Remaining proxies keep the Lot 9 line (P3)**: chosen language,
  latest set.
- **Import removes the proxy permission** if no card is a proxy any more
  (P4).
- **The update serves what goes in (P5)**: added cards, increases, redone
  cards. For a redone card, the real copies that the removal returns to “Unsorted”
  are offered as available. Decreases and removals remain those of Lot 9.
- **“Add to my collection” (P6)** replaces “One more proxy” in the detail
  of a card, with a warning sentence when the card has available copies,
  and “Add a copy from stock” placed above.
- **“Take from stock” covers the whole deck (P7)**, with no second sheet
  after import (P8). The button is absent from a deck with no proxy or an archived deck;
  with nothing available, the sheet explains and offers only “Close”.
- **“Take from stock” for a single card (P10, 2026-12-10)**, from the
  detail of a card that plays proxies and has available copies: the same
  sheet, limited to that card. P7 is lifted for this case; the whole-deck
  button stays. Takes up point 24 of the roadmap (V13).
- **Proxy first for any addition taken from stock (P11, 2026-12-10)**, coming
  from acceptance test T7: `saveDeckCard` writes a line that takes real
  copies from the collection in two stages, the line with those
  copies as proxies, then the take (`stockTakeWrites`,
  `frontend/src/offline/vtes/deckWrites.ts`). This covers adding a card, the `+`
  of the table, the steppers, the detail buttons and the add sheet of
  Search. A write that takes nothing from stock (removal, proxy added,
  acquired copies) goes on its own, as before. A deck without proxies receives
  the permission first and loses it last; if the take is refused, that
  removal is refused too and the deck keeps its line as a proxy.
- **A copy from stock replaces a proxy (2026-12-10)**, decided
  by the user while reviewing P10: in the detail of a card that plays
  proxies, the “+ EN · NB · 4 available” buttons replace a proxy instead
  of adding a card to the deck, under the title “Replace a proxy with a
  copy from stock” (the P6 warning sentence repeats it). Same plan as
  “Take from stock” with a single copy chosen (`planReplaceOne`), hence
  the same two-stage writes. Without a proxy, the button adds as before, under
  “Add a copy from stock”; the `+` of the table does not change.
- **Owned copies and proxies of the same printing on two rows (2026-12-10)**,
  in the detail of a card: “1 × EN · KMW · owned copy” then
  “1 × EN · KMW · proxy”, each with its own removal (its part only, never the
  whole line) and, when the card has several lines, its stepper; the
  conversion stays on the proxy row. Display only: the deck line
  and its operations do not change. Decided by the user after an
  update from VDB where “2 × EN · KMW · 1 proxy” read as a line
  entirely in proxies.
- **The change list of the update follows the counters (2026-12-10)**:
  “2 copies: 1 from the collection, 1 proxy” instead of “2 proxies” when
  the form takes one. Same review.
- **v2.2.0, acceptance testing on staging (P9).** P9 said v2.1.0; V12 gave that version to bulk deletion in the Collection.

## Checked at A4 (2026-12-09)

On branch `lot-import-vdb`, before any commit: pytest 3488 passed and
2 `xfail` (3470 before the lot, plus 18 from A1); vitest 2395 tests in 144
files; Playwright 132 tests (122 before the lot, plus five scenarios at 390 and
at 1440 px against the real back end: offline import with take, transfer and another
printing, “Take from stock” which removes the permission, take refused on
replay, update from VDB served by the collection, P6); CRAP without
regression in both layers, no `data-testid` gone. After reading the
screenshots, the form switches to two columns through a container query at
640 px and no longer through the screen width: in the desktop side
sheet, it stays stacked as on the phone. Disabled `+` buttons keep a frame.

## Release (2026-12-10)

Acceptance testing ([recette.md](recette.md)): T1 to T4 locally, T5 to T7 on staging,
with a phone over HTTPS. T6 (take refused on replay) left the line as a
proxy. The first run of T7 (addition from the deck form, refused on
replay) made the deck lose the line: it gave P11, then it passed once
P11 was deployed to staging. The PR's CI first failed twice: on
the CRAP score of `PartStepper`, then on the operation counts of three
e2e scenarios, which P11 changes; it passed green on `a8c15cc`.

PR #89 merged on 10 December 2026, tag `v2.2.0` on `a71a86e`, production deployed the
same day by the playbook: `/health` answers `2.2.0`. No revision, no
Dexie version, contract unchanged (77 operations on 48 paths). On the reading of
the same day, the production `/sync` log has no refusal since
2026-12-01 and no entry made under v2.2.0; it is to be read again in the following
days (refusals of `deck_card.upsert`). Counts at closure: pytest 3488 and
2 `xfail`, vitest 2475 in 147 files, Playwright 132, CRAP without increase;
`data-testid` with no disappearance, baseline
`docs/qa-baselines/testids-lot-import-vdb-cloture.txt` (1112 identifiers).

## Known limits

- The queue cuts what it sends into 200 operations without looking at transactions:
  a large import can leave in two batches, between which another device can
  write. A take that has been pre-empted is refused and the line stays as a proxy.
- Until Lot 15 is done, every deck draws from “Unsorted”: taking
  a card from a binder transfers it.
- If another device removes a deck's proxy permission while an
  offline device adds cards taken from stock to it, the proxy line of
  P11 is refused on replay and the take goes through alone: the deck does have its line,
  but the Synchronisation screen shows one more refusal, to be discarded.
- The fake server of the vitest tests does not handle `stock.transfer`: the refusal of a
  transfer on replay is covered by pytest and by the e2e tests against the real back end.
