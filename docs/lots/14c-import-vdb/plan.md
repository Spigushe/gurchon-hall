# VDB import lot (v2.2.0): implementation plan

> Status: proposed on 9 December 2026, P1 to P9 settled the same day (A0), P2 against the proposal; P10 and P11 added and settled on 10 December 2026
> Lot: VDB import (v2.2), decided on 2026-12-09 (V11 of the roadmap), moved from v2.1 to v2.2 the same day (V12)
> See also: [../a-venir/prendre-au-stock-plan.md](../a-venir/prendre-au-stock-plan.md), [../09-import-vdb/plan.md](../09-import-vdb/plan.md), [../14-inventaires/plan.md](../14-inventaires/plan.md), [../../roadmap.md](../../roadmap.md)

Status: **proposed on 9 December 2026**, the day after v2.0.1 reached production
(tag on `1ec0318`, `main` at `4513b07`). **P1 to P9 settled by the user
the same day, before any code**: P1, P3 and P4 to P9 as proposed, P2
against it (nothing is ticked by default). Branch `lot-import-vdb`, opened
from `main` at `4513b07` the same day. The folder is called
`14c-import-vdb` because the lot comes after Lot 14 and `14b` is reserved
for loans (v2.6); the lot remains “VDB import lot” in the text, like
Search, so that Lot 15 keeps issue #49.

## Scope

Three topics, set by V11 and clarified the same day:

1. **When importing a VDB deck**, a form offers, card by card, the
   available copies in the collection before putting the rest in proxy. This is
   the Lot 9 lead “VDB import: stock, purchase or card left out”.
2. **On “Update from VDB”**, the form listing the changes (cards
   added, removed, quantities modified) lets the user choose how to serve what
   goes into the deck.
3. **“Take from stock”** on a deck that plays proxies: replace its proxies with
   available copies in a single action. The plan of the action is in
   `docs/lots/a-venir/prendre-au-stock-plan.md`, settled on 23 November 2026 except P6.

All three forms also offer the available copies of storage places other than
“Unsorted”. Choosing one queues a transfer to “Unsorted”
before taking them, since every deck draws from “Unsorted” until
Lot 15.

What the lot does not do: choose or change a deck's storage place (Lot 15,
v2.5), the list of missing cards and the assembly checklist (Lot 17, v2.3), the
renaming of deck statuses (Lot 17), the import of a VDB collection (Lot 16,
postponed).

## What the code does today

The import (`planDeckImport`, `features/decks/import/deckImportPlan.ts`) writes one
line per card, entirely in proxy, in the chosen language (EN by default) and under
the card's latest set. The deck is born as a draft with the proxy
permission. The runtime (`importDeck`, `offline/vtes/runtime.ts`) queues one
`deck.create` then one `deck_card.upsert` per line in a single transaction of
the queue. The plan reads no availability: an import cannot be refused
on replay.

The update (`planDeckRefresh`, `deckRefreshPlan.ts`) compares the deck's list
with VDB's through a case table (added, increased, decreased, redone,
removed). What goes in is written as proxy; the deck patch (back to
draft, proxy permission granted back) goes first, then the removals, then
the writes.

Availabilities are read by `availableStock` on `readProjection`, pending
queue included, and `useDeckStockAvailability` filters them by the deck's
storage place (“Unsorted” for all). The transfer has existed since Lot 14
(`stock.transfer`, a delta refused as `conflict` beyond what is available at the
source).

On the server side, two facts matter for what follows: `/sync` applies a batch in
the order received and a refusal does not stop the following operations
(`docs/reference/sync.md`, “Ordre d'application”); a deck's legality
is checked only when it moves to `active` (`_ensure_can_activate`,
`services/decks.py`), never when a line is written.

## The central idea: proxy first, taking second

P5 of “Take from stock” limited the action to the same printing because
taking another printing required two operations, the first of which could
be refused while the second went through, and the deck lost cards.

Another way of ordering the operations avoids this gap without a new
`/sync` type. Each line served from the collection is written in two stages on the same
key: first entirely in proxy, which cannot be refused on a deck that
allows proxies, then a second upsert that lowers `proxy_quantity` by as many
copies as are taken. If this second upsert is refused on replay (copies taken
in the meantime on another device), the line stays as a proxy: the deck keeps the
right number of cards, only the take is lost, and it can be redone through “Take
from stock”.

For a transfer from another storage place, the `stock.transfer` goes between
the two stages. If it is refused, so is the take, for lack of available copies
in “Unsorted”, and the line stays as a proxy. If it goes through and the take is
refused, the cards have only changed storage place.

The order of a transaction therefore becomes, for all three forms:

1. the deck patch that grants the proxy permission back if needed (or the
   `deck.create` on import);
2. the removals (update only);
3. the lines written as proxy for what goes in, including the lines that
   go down (see the A1 amendment below);
4. the transfers to “Unsorted”;
5. the takes (same key as step 3, `proxy_quantity` lowered);
6. the removal of the proxy permission, if no proxy remains (P4 of
   “Take from stock”).

Between two steps, a deck can count more cards than its final list
(step 3 of another printing before the origin line is lowered). The
server does not refuse it, since legality is only checked on activation,
and the transaction is queued as one block. A1 checks this through tests.

**Amended at A1, on 9 December 2026.** The architect's tests
(`backend/tests/test_lot_import_vdb_sync.py`) confirm the idea on four
conditions, which refine steps 1 and 3:

- “entirely in proxy” applies to a new line. A line that already holds
  real copies (increase on update, printing already partly played)
  receives only the part that goes in, as proxy: quantity `q+n`, proxies `p+n`.
  Rewritten entirely as proxy, it would return its real copies to stock, and a refused
  take would leave it in proxy for cards the deck really held;
- the origin line goes down by removing proxies (`q-n`, `p-n`), without going
  through `lowerLine`, which returns the real copies first;
- an origin line replaced entirely is removed by `deck_card.delete` at
  step 3: the schema requires a quantity of at least 1, and an upsert to 0 gets
  the whole batch refused with 422;
- step 1 goes out as soon as the transaction writes a proxy, even if the mirror says
  the permission is already granted: it may be lagging behind on another device, and
  the step 3 lines would then be refused.

Known limit: the queue cuts what it sends into 200 operations without looking at
transactions, so a large import can leave in two batches. The guarantee
still holds, since a pre-empted take is refused and leaves the line as
a proxy.

No route, contract field, operation type, migration or Dexie version
follows from this. The lot is a front-end and runtime lot; the back end only
has tests to gain.

## The common form

The three entry points share one form for serving cards, computed
by a pure function (`planStockServe`, provisional name, in
`features/decks/stockServe/`) over a case table, like the Lot 9 plans.
It takes the needs (card, number of copies to serve, origin line),
the availabilities of all storage places and the user's choices, and returns
the operations in the order above, the label of each card and the summary
before writing.

For each card that has something available, a line shows what has to be
served and the available printings, storage place by storage place (“2 in FR · Third
Edition, Unsorted; 1 in EN · Fifth Edition, Toreador binder”). Nothing is
ticked in advance (P2): each printing has a counter at zero, raised
up to what is available or up to the need. Cards
with nothing available are summed up in a collapsed line (“31 cards stay as
proxies, nothing available”). Before “Apply”, the summary says what will be taken, what
will be transferred and from where, and what stays as proxy. The plan is recomputed on
“Apply” against the stock at that moment, like the Lot 9 update.

Everything is computed on the local mirror: entry works offline. Only
reading a VDB address requires the network, as today.

## Decisions (A0, settled on 9 December 2026)

**P1. Lift the “same printing” limit of “Take from stock”.** Proposal:
yes. The “proxy first” order makes it safe to take another printing, which
was option (c) of P5 without its `/sync` type. A collection in French or
in older sets, a common case after an import in EN latest
set, gets served by the action instead of pointing to messages. If
the user keeps P5, the section “Available under another printing” remains a
message, as planned on 23 November 2026. *Settled: the proposal.* The P5 of
2026-11-23 is replaced; the printing order of that day's P1 is used
again, to sort the printings offered.

**P2. What is ticked by default.** Proposal: the available copies of
“Unsorted” are taken automatically, in the order already chosen in P1 of “Take from
stock” (the line's language, then the best stocked language, then the most
recent set); those of other storage places are shown but not ticked, since they
move cards. Alternative: nothing ticked, everything is chosen. *Settled:
the alternative, nothing is ticked by default.* The form offers a shortcut
“Take all from Unsorted” so as not to raise each counter by hand;
P3 of 23 November 2026 (boxes ticked by default) is replaced likewise.

**P3. The rest in proxy, on import and on update.** Proposal: the
remaining proxies keep today's line (chosen language, latest
set). A card served under two printings therefore gives two lines, plus
the proxy one if any remain. Alternative: the proxies join the line of the
printing taken, for one line fewer. *Settled: the proposal.*

**P4. The proxy permission on import.** Proposal: if everything is served from
the collection, the import removes the permission as the last operation, like
“Take from stock” (P4 of 23 November 2026). An update that rewrites proxies
already grants it back (`allowsProxies`). *Settled: the proposal.*

**P5. The update from VDB.** Proposal: the form serves what goes in
(added card, increase, card redone because of a conflict); decreases and removals
remain those of Lot 9 (`lowerLine` returns the real copies first). The deck
goes back to draft as today; that point belongs to Lot 17. *Settled: the
proposal.*

**P6. The “One more proxy” button in the detail of a card.** Proposal: the
new proposal of the “Take from stock” plan (label “Add to my
collection”, warning sentence when the card has available copies, “Add a
copy from stock” placed above). It goes into this lot, since the three
forms send the user to the detail for the cases they do not cover. *Settled:
the proposal.*

**P7. “Take from stock” from the detail of a card.** Proposal: no, the
whole deck only (P2 of 23 November 2026). The pure function will allow it
later. *Settled: the proposal.*

**P8. Place of “Take from stock” after import.** Proposal: no
second sheet after import, since import now has its own
form; the button stays on the deck for later. *Settled: the
proposal.*

**P9. Version and release.** Proposal: v2.1.0, with no migration and no
contract change, deployed by the playbook like v2.0.1, after
acceptance testing on `gurchon-staging.spigushe.com` (import of a deck part of which is
in the collection, in “Unsorted” and in a binder, offline then network
back). Production readings stay read-only. *Settled: the
proposal.* *Became v2.2.0 the same day: V12 gives v2.1.0 to
bulk deletion in the Collection, delivered outside the lots.*

**P10. “Take from stock” for a single card, from its detail.** Added on
10 December 2026, on point 24 of the roadmap (V13): take cards from
the collection for a proxy line, replacing its proxies, without
deleting the line. The two detail buttons do not do this: “Add a
copy from stock” adds a card to the deck without removing a proxy, and
“Add to my collection” (P6) brings new copies into the
collection. Proposal: in the detail of a card that plays proxies and has
available copies, a “Take from stock” button opens the “Take
from stock” sheet limited to that card (`needsFromDeck` filtered, same
form, same two-stage writes). Any printing can be taken (P1),
nothing is chosen in advance (P2), the proxy permission is removed if the deck has
no proxy left (P4). No route, no `/sync` type. *Settled on 10 December 2026: the
proposal; P7 is lifted for a single card, the whole-deck button stays.* *The same day, “Add a copy from stock”
became “Replace a proxy with a copy from stock” when the card plays
proxies (see decisions.md): it replaces a proxy instead of adding a
card.*

**P11. Proxy first for any addition taken from stock.** Added on 10 December 2026,
coming from acceptance test T7 on staging: an addition of owned cards
from the deck's add form, refused on replay because another device
had taken the copies in the meantime, made the deck lose the line.
Adding a card, the `+` of the table, the steppers, the “Add a
copy from stock” buttons of the detail and the add sheet of Search all go
through `saveDeckCard`, which wrote the real copies in a single operation. Decision:
`saveDeckCard` writes in two stages, like the import, every write that takes
real copies from stock (`stockTakeWrites`); acquired copies
(`acquiredQuantity`, Lot 4b) stay on the first write, since they cannot
be missing. A deck without proxies allows them for the duration of the transaction
and forbids them again last, as on import (P4). No route, no `/sync`
type. *Decided by the user on 10 December 2026.*

## Breakdown and delegation

Contract-first order, on branch `lot-import-vdb`. No commit without the user's
“yes”, no outgoing git action.

- **A1, architecte-contrat.** Confirm that no contract field or `/sync` type
  is needed. Write the `/sync` pytest tests that ground the central
  idea: proxy then take on the same key, refused take that leaves the line
  as proxy, refused transfer then refused take, transfer then take on
  another printing, `active` deck that temporarily counts more cards than its
  list, removal of the permission last refused if a take was.
  Update `docs/reference/sync.md` (writes of the import and of the
  update) and the import conventions of `docs/reference/regles-vtes.md`.
- **A2, pwa-offline.** The runtime: an action that queues the six steps in one
  transaction (`Outbox.enqueueAll`), used by `importDeck`, `refreshDeck` and
  “Take from stock” (`patchLast` or a neighbouring action, as planned in the plan of
  2026-11-23). Vitest tests of the queueing and of replay with refusal.
- **A3, frontend-react.** `planStockServe` and its case table, the common
  form at both widths, its three entry points (import preview, update
  step, “Take from stock” button in the deckbuilder header on
  desktop and under the composition on the phone), P6. Vitest tests of the plan and of
  the components. Screenshots at 390 and 1440 px.
- **A4, qa-tests.** e2e against the real back end at both widths: offline import
  of a pasted list with available cards in “Unsorted”, under another
  printing and in a binder, reload, network back, replay without
  refusal, collection and deck checked; “Take from stock” which removes
  the permission; a simulated refused take that leaves the line as proxy. CRAP
  without increase, `data-testid` census against
  `docs/qa-baselines/testids-lot14-cloture.txt`, full suites.
- **A5, devops-deploiement.** Nothing to change in the playbook a priori; prepare
  release v2.2.0 (versions, changelog) and the staging acceptance testing.
- **Closure, orchestrator.** The lot's `decisions.md`, `docs/roadmap.md`,
  `docs/README.md`, `docs/CHANGELOG.md`, current state of `CLAUDE.md`, “Take
  from stock” plan marked as done.
