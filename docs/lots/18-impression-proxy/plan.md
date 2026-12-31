# Lot 18: changing the printing of a deck line (v2.4): implementation plan

> Status: opened on 12 December 2026 on the `lot-v24` branch, after the V16 review; D1 to D9 decided by the user the same day, contract and migration set at step A1 (architecte-contrat) the same day; Q1 to Q4 settled on 13 December 2026 (D10 to D13); **delivered and put into production on 14 December 2026** (v2.4.0, PR #94, tag on `d7f6ab7`, staging acceptance tests passed: [recette.md](recette.md), decisions: [decisions.md](decisions.md))
> Lot: 18 (v2.4), item 27 of the roadmap (V13, brought forward to v2.4 by V15, clarified on 12 December 2026)
> See also: [decisions.md](decisions.md), [../../roadmap.md](../../roadmap.md), [../14c-import-vdb/plan.md](../14c-import-vdb/plan.md), [../17-manques-assemblage/decisions.md](../17-manques-assemblage/decisions.md), [../../reference/sync.md](../../reference/sync.md)

Status: **opened on 12 December 2026**, on the `lot-v24` branch, where the review of
the appearance redesign (V16) is finished. Decisions D1 to D9 are the user's, taken
the same day before any code; they are copied into [decisions.md](decisions.md).
Decisions C1 to C14 are the architect's at step A1, who set the contract, the
migration and the tests of the case table. Q1 to Q4 touch what the user sees and
remain to be settled. Nothing is committed (D9).

## Scope

In a deck, change the printing (set × language) of a line without removing it, for
a part of its proxies or of its owned copies, in a single action, online as
offline. The core of the lot (D1): the contract, `/sync`, the service, the offline
projection and queue, the interface on phone and desktop, the tests (pytest,
vitest, e2e), the CRAP score and the reference docs. The staging acceptance tests,
the changelog and the release are not part of it.

What the lot does not do: choose the storage place a deck draws from (Lot 15),
display the printing in the assembly checklist (D8), buy cards (acquisition remains
that of “Add to my collection” and of the conversion).

## What the code does today

The set and the language are part of the key of a deck line (`deck_card`: deck,
card, language, set). Changing the printing therefore amounts to lowering or
removing one line and writing another. No screen offers it: the card must be removed
then added again, in two entries. “Take from stock” (VDB import lot, P1 and P10)
already knows how to serve a proxy line with copies of another printing, in two
steps on the key of the new printing (the proxy part, then the take), because at the
time no `/sync` type could write two lines as one block.

The server applies each operation of a `/sync` batch under its own savepoint: a
refused operation writes nothing. That is what makes a single operation touching two
lines atomic, and that is what D4 asks.

On the collection side, a deck draws from a storage place (`deck.inventory_id`),
“Unsorted” for all decks until Lot 15. A line never writes into `card_copy`: it
allocates real copies from the card × language × set entry of that storage place.
Lowering or removing a line therefore moves no card; the copies stop being allocated
and become available again where they were. “Take from stock” first transfers to
“Unsorted” the copies chosen in another storage place (`stock.transfer`), then takes
them.

## The `deck_card.reprint` operation

A new `/sync` type, the twenty-fifth, and its online route:

```json
{
  "type": "deck_card.reprint",
  "operation_id": "…",
  "recorded_at": "2026-12-12T20:00:00+01:00",
  "deck": { "deck_id": 12 },
  "card_id": 100,
  "language_code": "EN",
  "card_set_id": 7,
  "data": {
    "language_code": "FR",
    "card_set_id": 3,
    "proxy_quantity": 2,
    "real_quantity": 0
  }
}
```

- `deck` (`DeckRef`), `card_id`, `language_code`, `card_set_id` flat: the original
  line, like `deck_card.delete`;
- `data` (`DeckCardReprint`): the new printing (`language_code`, `card_set_id`) and
  what moves to it, `proxy_quantity` proxies and `real_quantity` real copies, each
  from 0 to 2³¹ − 1, at least one of the two non-zero;
- online route: `POST /decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression`
  (`reprintDeckCard`), body `DeckCardReprint`, response 200
  `DeckCardReprintResult` (`source`, the original line after the change, null if it
  was removed; `target`, the line of the new printing), codes 401, 403, 404, 409,
  422.

Effect, as one block: the original line goes from (`q`, `p`) to
(`q − proxy − real`, `p − proxy`) and disappears if it falls to zero; the line of
the new printing goes from (`q'`, `p'`), or from nothing, to
(`q' + proxy + real`, `p' + proxy`). The real copies of the new printing are
allocated in the storage place the deck draws from, those of the old one become
available there again. No write into `card_copy`, no change of `proxy_allowed` or
of the status.

Applied verdict: `resource.kind = "deck_card"`, `deck_id`, `card_id`, and the
language and set of the **new** printing, the line that exists after the change. The
journal needs no new column.

Service: `decks.reprint_card(db, user_id, deck_id, card_id, language_code,
card_set_id, payload) -> (DeckCard | None, DeckCard)`, stub set at A1 with the
order of its checks in the docstring; `services/sync.py` and the route already call
it.

## Design decisions (A1)

**C1. One name, one route.** `deck_card.reprint`, on the `<resource>.<verb>` pattern
of the other twenty-four types: the verb says that a line is “reprinted” under
another printing. It has its online route, like each `/sync` type: `/sync` goes
through the service of the equivalent route and takes its payload as is
(`docs/reference/sync.md`, “Ce que `/sync` fait”). The front end does not use the
route (every entry goes through the queue), but it keeps the rule “an operation is
refused by `/sync` only if the route would have refused it online”, and it serves
the tests. The contract moves to 78 operations on 49 paths.

**C2. A delta, not the state of the two lines.** The operation says “move `n`
proxies and `m` real copies from this line to this printing”, as `stock.transfer`
says “move `n` copies from this storage place to that other one”. A complete state
of the two lines (two disguised upserts) would overwrite at replay what another
device had changed in the meantime, and would not allow refusing when the original
line no longer holds the part: it is that refusal that guarantees “all or nothing,
the original line intact” (D4). The idempotency key prevents applying the same
change twice.

**C3. Both parts in the contract.** The interface sends one part at a time (D8),
but the contract accepts both together: a single code path, no cost, and a future
plan (“move everything under printing X”) will not have to split.

**C4. The original line flat, the target in `data`.** The route's path designates
the line being acted on, like `PATCH` and `DELETE` on that same path; `data` is the
body. The fields have the names of `DeckCardCreate` (`language_code`,
`card_set_id`, `proxy_quantity`); `real_quantity` takes up the vocabulary of the
service (`allocated_real`, “real copies”).

**C5. The order of the checks and their codes.** Resource not found before rule
contradicted, like `add_card` («une entrée qui ne peut pas exister est un 404», “an
entry that cannot exist is a 404”): deck (`not_found`, `unresolved_client_ref`,
then `conflict` if it is archived or deleted), identical printing (`invalid`),
original line (`not_found`), new printing then its language (`not_found`), parts of
the original line (`conflict`), merged quantity (`invalid`), then the common check
`_check_allocation` on the final state of the target line (`conflict`).

**C6. A part that the line no longer holds is a `conflict`.** It is a state that has
changed (another device removed or converted proxies), not a badly formed payload:
same code as `stock.transfer` beyond the available quantity.

**C7. The original printing as target is `invalid`, by the service.** The check is
made after normalising the language (“en” and “EN” designate the same one), hence in
the service, not in the schema: a verdict on an operation, not a 422 that would have
the whole batch refused. The schema, for its part, refuses an operation that moves
nothing (both quantities at 0): a client bug, 422 before any write, like
`proxy_quantity > quantity` in `DeckCardWrite`.

**C8. The storage place the deck draws from (D3, D6 verified).** The server
allocates the real copies of the new printing in `deck.inventory_id`, like any line,
and the released real copies become available there again without a write. Until Lot
15, that is “Unsorted” for all decks, and that is where “Take from stock”
transfers. The client therefore files, before the change and in the same
transaction, a `stock.transfer` from another storage place to “Unsorted” for what
“Unsorted” is missing. D6 asks that the released copies go “to Unsorted, like any
card removed from a deck”: that is exactly what happens, without one more
operation.

**C9. No acquisition.** `DeckCardReprint` has no `acquired_quantity`: bringing
cards into the collection remains the business of “Add to my collection” and of the
conversion of a proxy.

**C10. Neither proxy permission nor status.** Legality is counted per card,
printings together, and the deck's proxy total does not move: the status is the same
before and after, and the Lot 17 removal of `proxy_allowed` (P12) never triggers.
The service still goes through `_status_before_write` and
`_drop_proxy_on_completion`, like the other three line writes, so that the
end-of-batch watch notes the deck. The client does not send a
`deck.update proxy_allowed: true` around the change: a line that plays a proxy
implies the permission, and moving proxies adds none. The case “proxy to a deck
without permission” therefore does not occur as long as the invariants hold;
`_check_allocation` would refuse it anyway (`conflict`, R13).

**C11. The R21 migration recreates the journal by hand.** The brief asked for batch
mode; the revision follows instead the form of R7 to R20 (rename, recreate with a
fixed DDL, copy back), because batch mode copies the constraints in an order that
varies from one process to another (measured at `f3a91c47b2de`) and the round trip
is compared to the exact text. Only the type CHECK changes; no new kind. The
downgrade is refused as long as a `deck_card.reprint` is in the journal: deleting it
would turn a replay into a second application of a delta.

**C12. Queue compatibility.** No existing shape changes: a queue written by v2.3 is
replayed as is on v2.4, fingerprints included. A v2.4 queue that carries a
`deck_card.reprint`, sent to a v2.3 server, receives a 422 from the batch (unknown
type), which the client's bisection isolates: accepted by D4, back end and front end
are deployed together.

**C13. No new VtES rule.** Nothing goes into `vtes_rules.py` or its TypeScript twin:
available copies are counted by `availableStock` on the projection, as for “Take
from stock”. The usage convention is described in
`docs/reference/regles-vtes.md`, “Changer l'impression d'une ligne”.

**C14. No Dexie version a priori.** The queue stores JSON operations without an
index by type; one more type does not change the IndexedDB schema. Step C1 confirms
it.

## Case table

Each case has its test in `backend/tests/test_lot18_reprint.py`, with the same
number. The cases marked B1 are strict expected failures (`PENDING_B1`) until the
service is implemented. “Intact”: the original line and the collection are exactly
those from before.

| No. | Situation | Verdict | Effect |
| --- | --- | --- | --- |
| N1 | line (3, 3), 1 proxy to a printing without a collection entry | `applied` | (2, 2) and (1, 1) |
| N2 | line (3, 3), all 3 proxies | `applied` | original removed, (3, 3) |
| N3 | mixed line (3, 1), its proxy | `applied` | (2, 0) and (1, 1), the owned copies stay |
| N4 | same set, other language | `applied` | FR line, without a collection entry |
| N5 | line (2, 0), 1 owned, 2 available of the target | `applied` | (1, 0) and (1, 0), one more available of the original |
| N6 | line (2, 0), both owned | `applied` | original removed, (2, 0), two available of the original |
| N7 | line (3, 1), 1 proxy and 2 owned together | `applied` | (3, 1) under the target |
| N8 | merge: 2 proxies to a line (1, 0) | `applied` | (3, 2), original removed |
| N9 | merge: 1 owned to a line (2, 1) | `applied` | (3, 1), one more available taken |
| N10 | `stock.transfer` from a binder then the change, same transaction | `applied`, `applied` | owned copies under the target, binder emptied |
| N11 | deck created earlier in the batch, designated by `client_ref` | `applied` | line under the target |
| N12 | complete deck (owned) or in preparation (proxies) | `applied` | status and `proxy_allowed` unchanged |
| N13 | same key, same body; then same key, other body | `replayed`; `mismatched_replay` | applied once |
| N14 | the online route, in part then in full | 200 | `source` then `source: null` |
| R1 | owned: no entry of the target, a single available copy, or available copies taken by another deck | `conflict` | intact |
| R2 | refused transfer (binder emptied elsewhere), then change | `not_found`, `conflict` | intact |
| R3 | applied transfer, refused change (available copies taken in the meantime) | `applied`, `conflict` | intact; the cards have only changed storage place |
| R4 | archived deck | `conflict` | intact |
| R5 | deleted deck | `conflict` | nothing |
| R6 | deck of another account, or unknown identifier | `not_found` (same message) | intact |
| R7 | deck `client_ref` never created | `unresolved_client_ref` | nothing |
| R8 | original line absent | `not_found` | nothing |
| R9 | more proxies, or owned copies, than the line holds | `conflict` | intact |
| R10 | target identical to the original, lower-case language included | `invalid` (422 online) | intact |
| R11 | the card was not printed in the target set | `not_found` | intact |
| R12 | target language absent from the table | `not_found` | intact |
| R13 | proxies to a deck without permission (state set in the database, impossible through the API) | `conflict` | intact |
| R14 | nothing to move, negative quantity, set 0, empty language, unknown field | 422 from the batch | nothing |
| R15 | merged quantity beyond 2³¹ − 1 | `invalid` | intact (not tested, unreachable in practice) |

## The client's writes

A single queue transaction (`Outbox.enqueueAll`), in this order:

1. for the owned part only, one `stock.transfer` per other storage place (source) to
   “Unsorted” (destination), for what the available copies of “Unsorted” are missing
   in the new printing (D3, C8; the order of the storage places is question Q1);
2. the `deck_card.reprint`.

No `deck.update`, no other line. If a transfer is refused at replay, the change is
too for lack of available copies, and the line stays intact; if a transfer goes
through and the change is refused, the cards have only changed storage place. The
queue cuts its sends at 200 operations without regard to transactions: a transfer
and the change may go in two batches, with no other consequence than that delay.

The offline projection applies the change like the server: original lowered or
removed, target created or merged, nothing on the collection; the available copies
of `availableStock` follow by themselves, since they are computed on the deck lines.
A refusal removes the operation from the projection and the original line reappears
as it was.

## Breakdown and delegation

Contract-first order, on the `lot-v24` branch. Nothing is committed, no git write,
no outgoing action (D9).

- **A1, architecte-contrat (done on 12 December 2026).** Schemas `DeckCardReprint`,
  `DeckCardReprintResult` and `DeckCardReprintOperation`, joined to the union;
  `SyncOperationType.DECK_CARD_REPRINT`; route `reprintDeckCard`; wiring of
  `services/sync.py`; stub `decks.reprint_card`; revision R21 `c18e5a7d3f20`, tried
  upgrade, downgrade refused then allowed, and offline, on a database in the
  scratchpad; `contracts/openapi.json` and `frontend/src/api-client/schema.d.ts`
  regenerated; contract and migration tests green, case table tests expected to
  fail; counts of the old contract tests updated (78 operations, 49 paths, 25
  types); reference docs.
- **B1, backend-fastapi.** Write `decks.reprint_card` according to its docstring and
  C5: checks before any write, then lowering or removal of the original line,
  creation or merge of the target, `deck.updated_at`, the Lot 17 watch, `_commit`,
  and return the two lines re-read (`_load_line`, with the card, for
  `DeckCardReprintResult`). Remove `PENDING_B1` from
  `tests/test_lot18_reprint.py`; all cases pass without changing their verdict. Add
  the missing online route tests (404 for another account, 409 archived, 422
  identical, `Origin` refused with 403 like the other writes). `uv run ruff check .`,
  full `uv run pytest`, back-end CRAP without a function above 30 (split if needed).
- **C1, pwa-offline.** In `frontend/src/offline/`: the `deckCardReprint` builder
  (`vtes/operations.ts`), the application of the type in `vtes/overlay.ts` (out of
  the `assertNever`), `REFERENCE_FIELDS` (`[DECK]`), a runtime action
  (`reprintDeckCard(deck, line, target, part, count, transfers)`) that files the
  transfers then the change in one transaction, and that throws without filing
  anything if the original line does not hold the part in the projection; the fake
  server of the vitest tests, if it must know the type; the minimal labels of the
  Sync screen (`features/sync/describeOperation.ts`, `useOperationLabels.ts`, which
  no longer compile without them) and `features/share/shareModel.ts` if the compiler
  asks for it. Vitest tests: operation, projection (part, whole, merge, refusal that
  returns the line), transaction filed as one block, replay. Confirm C14 (no Dexie
  version).
- **D1, frontend-react.** The pure function for the choice of printing
  (`features/decks/reprint/`, name free) and its case table: printings of the
  collection first with their available copies across all storage places, then, for
  a proxy part, each set of the card crossed with each language of `language`, the
  line's printing excluded (D7, Q2, Q4); the computation of the transfers (D3, Q1).
  The “Change printing” control under each language × set row of a card's detail
  (`DeckComposition.tsx` and neighbours), in the line and without a sheet on top:
  choice of the part if the line has proxies and owned copies, stepper from 1 to the
  number of the part, choice of printing, confirmation (D8); absent from an archived
  deck. Labels of the Sync screen taken over from C1. Vitest tests of the plan and
  the components, captures at 390 and 1440 px.
- **E1, qa-tests.** e2e against the real back end at both widths: proxies changed in
  part then in full, owned copies changed to a printing of “Unsorted” then of a
  binder (transfer), merge with an existing line; offline, reload, return of the
  network, replay without refusal, deck and collection checked; a refusal at replay
  (available copies taken on another device) that leaves the line intact. CRAP with
  no increase on both layers, `data-testid` census against
  `docs/qa-baselines/testids-lot-17-cloture.txt`, full suites.
- **Close, orchestrator.** `decisions.md` completed, `docs/roadmap.md`,
  `docs/README.md`, counts in `CLAUDE.md` (twenty-one revisions, 78 operations on
  49 paths), then acceptance tests, changelog and release outside this perimeter
  (D1).

## Questions for the user

Settled on 13 December 2026: see D10 to D13 in [decisions.md](decisions.md), which
take precedence over the proposals below.

**Q1. Where the owned copies missing from “Unsorted” come from.** D3 says “first
Unsorted, then another storage place”. When several are needed, proposal: the
storage place with the most available copies of that printing first (as few
transfers as possible), in case of a tie in the order of the Collection. Variant:
the order of the Collection alone, more predictable.

**Q2. A printing that does not have enough available copies for the stepper.** D8
has the number chosen before the printing. Proposal: for an owned part, the printing
stays in the list, greyed out, with “2 available”, as long as the stepper asks for
more; lowering the stepper makes it selectable. Variant: the list shows only the
printings that are sufficient.

**Q3. What the control shows on the line.** Proposal: a “Change printing” link under
each row (owned and proxies, since the review of the VDB import lot, are already two
rows), which unfolds the control in the line; the choice of the part then
disappears, the row already saying which. D8 provided for a choice of the part “when
the line has both”: to be confirmed depending on whether the control lives under the
line or under each row.

**Q4. Which printings are “present in collection” for a proxy part.** Proposal:
every printing of which the collection has at least one copy, even if they are all
played elsewhere (the counter then says “0 available”), so that proxies can be
lined up with the cards one owns. For an owned part, only those that have at least
one available copy.
