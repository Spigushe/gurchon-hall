# Decisions: Lot 18, changing the printing of a deck line (v2.4.0)

> Status: opened on 12 December 2026 at step A1, D1 to D9 decided by the user, C1 to C14 set by the architect the same day; Q1 to Q4 settled on 13 December 2026 (D10 to D13), D14 to D16 the same day; core of the lot delivered on `lot-v24` (CI green on `c7d0dfe` on 14 December 2026), acceptance tests passed on staging the same day ([recette.md](recette.md)), D17 arising from the acceptance tests; completed at close, v2.4.0 in production on 14 December 2026
> Lot: 18 (v2.4), item 27 of the roadmap (V13, brought forward to v2.4 by V15, clarified on 12 December 2026)
> See also: [plan.md](plan.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md), [../14c-import-vdb/decisions.md](../14c-import-vdb/decisions.md)

The plan, which is authoritative for the detail (shape of the operation, case table,
breakdown), is in [plan.md](plan.md). What applies today is in `docs/reference/`:
the operation in `sync.md` (section “Lot 18 (v2.4)”), the route in `contrat-api.md`
and `routes.md`, the R21 revision in `modele-donnees.md`, the usage convention in
`regles-vtes.md`.

## Decided by the user (12 December 2026)

**D1. The lot.** Lot 18, folder `docs/lots/18-impression-proxy/`, version v2.4.0.
The core of the lot is the feature with its tests green: contract, `/sync`, back
end, offline projection and queue, interface on phone and desktop, pytest, vitest,
e2e, CRAP, reference docs. The staging acceptance tests, the changelog and the
release are not part of it.

**D2. What changes printing.** In a deck, the printing (set × language) of a line
is changed without removing it. Proxies change freely, to any printing, in whole or
in part (a stepper from 1 to the number of proxies of the line). Owned copies too,
in whole or in part, but only to a printing of which the collection has available
copies.

**D3. Where the owned copies come from.** The owned copies of the new printing are
taken from all storage places, like “Take from stock”: first from “Unsorted” (or
the storage place the deck draws from), then from another storage place, through a
`stock.transfer` to that storage place sent just before, in the same queue
transaction. An applied transfer followed by a refused change has only moved cards
from one storage place to another, which is accepted, as in the VDB import lot.

**D4. An atomic `/sync` type.** A new operation type, applied as one block by the
server, for proxies as for owned copies: either everything goes through, or the
operation is refused and the original line stays intact. No two-step write in this
lot. A v2.4 queue may fail to replay on a v2.3 server (back end and front end are
deployed together); a queue written by v2.3 must replay as is on v2.4.

**D5. Merge.** If the chosen printing already has a line in the deck, the two
merge, owned copies and proxies kept separate. An original line that falls to zero
disappears.

**D6. The released owned copies.** They go back to “Unsorted” (or wherever any card
removed from a deck goes), like any card removed from a deck.

**D7. The choice of printing.** It offers first the printings present in the
collection, with their number of available copies across all storage places, then,
for a proxy part only, all the sets in which the card was printed crossed with all
the languages of the `language` table.

**D8. The interface.** The “Change printing” control lives in the line, in the card
detail, under each language × set line, without a sheet on top, one part at a time:
choice of the part (proxies or owned) when the line has both, stepper, choice of
printing, confirmation. A single control, without a separate block for the released
owned copies. The assembly checklist does not show the printing. On phone and
desktop.

**D9. Git.** Everything stays uncommitted on `lot-v24`: no commit, no stash, no
branch, no push.

## Architect's design (A1, 12 December 2026)

Justified in [plan.md](plan.md), “Design decisions”.

- **C1.** The type is called `deck_card.reprint`; its online route is
  `POST /decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression`
  (`reprintDeckCard`), as each `/sync` type has its own. 78 operations on 49 paths,
  25 `/sync` types.
- **C2.** The operation is a delta (parts moved), not the state of the two lines: it
  is the refusal of a part that the line no longer holds that guarantees D4.
- **C3.** The contract accepts proxies and real copies together; the interface
  sends one part at a time.
- **C4.** The original line is flat (and in the path), the new printing and the
  quantities in `data` (`DeckCardReprint`: `language_code`, `card_set_id`,
  `proxy_quantity`, `real_quantity`).
- **C5.** Order of the checks: deck, identical printing, original line, new
  printing and its language, parts, merged quantity, allocation.
- **C6.** A part that the line no longer holds is a `conflict`.
- **C7.** The original printing as target is `invalid`, decided by the service
  after normalising the language; an operation that moves nothing is a 422 from the
  schema.
- **C8.** D3 and D6 verified in the code: the server allocates in the storage place
  the deck draws from (`deck.inventory_id`, “Unsorted” until Lot 15), and the
  released real copies become available there again without any write. The client
  transfers to “Unsorted”, like “Take from stock”.
- **C9.** No acquisition in the operation.
- **C10.** Neither status nor proxy permission changes; no `deck.update` around the
  change. The Lot 17 watch still notes the deck.
- **C11.** The R21 revision (`c18e5a7d3f20`) recreates `sync_operation` by hand,
  like R7 to R20, and not in batch mode; only the type CHECK widens. Its downgrade
  is refused as long as a `deck_card.reprint` is in the journal.
- **C12.** No existing shape changes: a v2.3 queue is replayed as is. A v2.4 queue
  sent to a v2.3 server receives a 422 from the batch.
- **C13.** No new VtES rule, no TypeScript twin.
- **C14.** No Dexie version a priori, to be confirmed at step C1. Confirmed at step
  C1 (13 December 2026): no Dexie version, the queue stores the operation as JSON
  under indexes that do not carry the type (`operationId`, `rank`, `state`,
  `clientRef`), and the projection reads the deck lines and the mirror entries
  already in the database, so a v2.3 queue is projected and replayed as is.

## Settled by the user (13 December 2026), answers to Q1 to Q4 of the plan

- **D10 (Q1).** When “Unsorted” does not have enough available copies of the chosen
  printing for an owned part, the user chooses the storage place or places they come
  from. No automatic order: the control shows the storage places that have available
  copies of that printing, with their number, and the transfers follow that choice.
- **D11 (Q2).** No printing is greyed out or hidden because it has fewer available
  copies than the number set: the user may want to mismatch their copies. The
  stepper of an owned part is bounded by the available copies of the chosen
  printing; to split the part between several printings, the change is done again
  towards another one.
- **D12 (Q3).** The control folds behind a button placed in the language × set line,
  to save room: the button unfolds the control under the line, with the choice of
  the part when the line has owned copies and proxies (D8 holds).
- **D13 (Q4).** For a proxy part, the “In collection” head of the list shows only
  the printings that have at least one available copy (all storage places), then
  come all the card's sets crossed with all languages (D7).
- **D14 (13 December 2026).** The control names “Unsorted” where it said “the deck's
  storage place”: that is where the copies of the new printing come from, and where
  those transferred from another storage place arrive (until Lot 15, all decks draw
  from “Unsorted”; *since 14 December 2026, V17 of the roadmap, Lot 15 no longer
  changes a deck's storage place: all decks still draw from it*). The released
  copies also go back there, with nothing more on screen (D6).
- **D15 (13 December 2026).** The “Replace proxies” section of a card's detail folds
  behind a “Replace proxies · N” pill, placed after the additions of owned cards and
  before “+ One proxy”. Unfolded, it shows two blocks: “From your collection” (only
  if there are available copies: “Take from stock” and the buttons of the printings
  that replace a proxy), then “Newly acquired cards” (one stepper per proxy line, at
  0 by default, a single summary sentence, a single “Confirm · N” pill, greyed at
  0). The conversions of all the lines go in a single queue transaction, without a
  new `/sync` type. The printing change stays on the line.
- **D16 (13 December 2026).** When the printing control has nothing to offer, it
  shows only the explanation and “Cancel”; on a line without proxies, the
  explanation adds that proxies, for their part, change printing freely.
- **D17 (14 December 2026, acceptance test T10).** An archived deck no longer has
  the “Assembly checklist” button: it is no longer assembled. Lot 17 left it on
  purpose, without a written decision. As on a deck without proxies (Lot 17, P12),
  the address `#/decks/<clé>/checklist` stays open.

## Known limits

- Owned copies only move to a printing that has available copies, and the number is
  bounded by the available copies of the chosen printing (D11). To split a part
  between several printings, the change is done again towards another one.
- A change of owned copies that takes copies from another storage place is written
  in two steps in the queue: the `stock.transfer` to “Unsorted”, then the
  `deck_card.reprint`. If the change is refused (another device took the available
  copies in the meantime), the applied transfers remain: the cards have changed
  storage place, nothing more (D3).
- A queue that carries a `deck_card.reprint`, sent to a v2.3 server, receives a 422
  that bisection isolates. Back end and front end are therefore deployed together,
  and a rollback leaves these changes to be redone after moving back up.
- The downgrade of R21 is refused as soon as a `deck_card.reprint` is in the
  journal, which has been the case in production since the first printing change, on
  14 December 2026 at 17:38 UTC. Going back to v2.3.0 goes through restoring the
  copy taken before deployment (`docs/reference/deploiement.md`).
- The assembly checklist does not show the chosen printing: it counts copies per
  card, as in Lot 17.
- On an archived deck, only the buttons disappear (D17): the checklist's address
  stays open, and the server refuses a printing change (`conflict`).
- “This card has no other printing to offer.” is only displayed for a card without a
  real set: every language of the table is offered for each set, even where the card
  was never printed in that language.

## Verified at close (14 December 2026)

CI green on `c8c3cf0`, after D17: pytest 3594 green and 2 `xfail` (3530 before the
lot), back-end coverage above its floor of 98 % of lines; vitest 2818 tests over
180 files (2529 over 156), above the floors of 97 % of statements, 98 % of lines,
97 % of functions and 90 % of branches; Playwright 162 tests (148), namely 9 in
`chromium`, 82 in `real-backend`, 4 in `desktop` and 67 in `desktop-real-backend`,
including the Lot 18 scenarios at each width against the real back end; CRAP with
no increase on both layers.

`data-testid` census: no identifier disappears compared with the close of Lot 17.
Lot 18 and the V16 review add 30. The baseline is
`docs/qa-baselines/testids-lot-18.txt` (1160 lines).

## Release

Acceptance tests ([recette.md](recette.md)): T1 to T13 passed on 14 December 2026,
on staging for what the tests do not see (rendering, touch, phone, real queue), by
the e2e for the rest. T11 replayed an entry made offline on a phone (14 operations,
14 applied). T12 replayed a queue written offline by v2.3.0 after the deployment of
the branch (two sends, 8 and 13 operations, all applied). T10 gave rise to D17,
fixed the same day (`c8c3cf0`) and reviewed on staging.

Trial of R21 on the copy of production of 14 December 2026 at 03:30 UTC: the 33
tables identical after the upgrade, journal included, `integrity_check` ok; the
downgrade returns a database identical to the original. The same trial on the copy
of 12 December 2026 had given the same result.

Put into production on 14 December 2026: PR #94 merged (`d7f6ab7`) at 17:27 UTC,
release `v2.4.0` on that commit, then `ansible-playbook gurchon_hall.yml`, the API
first (copy `vtes-avant-deploiement-20261214T173159Z.db`, R21 applied, restart at
17:32:34), the front end next (`dist/` built at 17:34:36). Read-only reports:
`/health` returns `2.4.0`, `alembic current` returns `c18e5a7d3f20`, the Account
screen says “Application 2.4.0 · Server 2.4.0”. Between the two deployments, a bulk
deletion made from the v2.3 shell (63 `stock.delete`) went through without refusal
on the v2.4 server. The first real printing change, at 17:38:25, was applied.
Rollback is described in [deploiement.md](../../reference/deploiement.md).
