# Take from stock: replacing a deck's proxies with one's own cards

> Status: closed on 2026-12-10 by the VDB import lot (v2.2.0); proposal settled on 2026-11-23 except P6, attached to Lot 15, then to the VDB import lot (v2.1) on 2026-12-09, shifted to v2.2 the same day (V12)
> Lot: VDB import (v2.2), at first 15, Decks by inventory
> See also: [inventaires-plan.md](inventaires-plan.md)

Lead opened on 23 November 2026, following a question from the user: “is there an
option to put the cards from one's collection into the deck without having to
enter everything again?”. This plan says what the action would do, what it reuses,
and what the user settled.

**Decisions of 23 November 2026**: P1, P2, P3 as proposed, P4 removing the proxy
permission, P5 keeping to the same printing with an explanatory message (which
makes P1 moot for the action), P7 in **Lot 15**. P6 stays open. The action
therefore goes into Lot 15 (Decks by inventory, CLAUDE.md `docs/roadmap.md`),
where free copies are read in the deck's inventory and no longer in the whole
collection.

**Decision of 9 December 2026** (V11 of `docs/roadmap.md`): the action moves to the
VDB import lot (v2.1), before Lot 15, which goes into v2.3. Until Lot 15, every
deck draws from “Unsorted”. The lot's forms also offer the free copies of the
other storage places, and choosing one requires transferring it to “Unsorted”.
Shifted the same day (V12): the VDB import lot moves to v2.2 and Lot 15 to v2.4,
v2.1 being taken by bulk deletion in the Collection. Then Lot 15 to v2.5 (V15,
2026-12-10).

## The problem

A deck imported from VDB arrives entirely in proxies, in English, under the latest
set of each card (P5 and P6 of Lot 9). A deck built in the tool can also keep
proxies while waiting for the cards. When one already owns some of those cards,
they have to be brought into the deck one by one, and the deckbuilder does not
lend itself well to it:

- in the detail of a card, “Add a copy from stock” adds a real copy without
  removing a proxy. A `−` on the proxy row is then needed, that is two clicks per
  copy;
- if the owned copy has the same language and set as the proxy row, `+` then `−`
  cancel each other out, because `−` gives back the real copies first
  (`lowerLine`, `deckTablesModel.ts`). The row has to be removed and put back from
  stock;
- the conversion button “No longer a proxy” («Plus un proxy»)
  (`ConvertProxiesControl`, `DeckComposition.tsx`) takes nothing from the
  collection: it is the declared purchase of Lot 4b, which **adds** copies to the
  collection (`acquired_quantity`). On a card already owned, the card ends up
  counted twice.

For a 90-card deck of which one has half, that makes several dozen manipulations,
with a trap in the middle.

## What the action does

A “Take from stock” button on a deck that has proxies. For each proxy row, the
tool looks for **free** copies of the card **in the same language and the same set
as the row**: owned and allocated to no live deck, archived included. In Lot 15,
“owned” means “in the deck's inventory”. This is the server's accounting, already
reproduced on the client side by `availableStock` (`offline/vtes/overlay.ts`) and
read by `useDeckStockAvailability`.

The action replaces as many proxies as it finds copies, with a single upsert of
the row: the quantity does not move and `proxy_quantity` goes down. The number of
copies of each card in the deck therefore never changes, and a card played by
another deck is never taken. One operation per row, so that a refusal on replay
(copies taken in the meantime on another device) leaves the row as it was, proxies
included (P5).

Free copies under **another language or another set** are not taken. The sheet
flags them card by card, with the procedure to follow: “Deflection: 2 free copies
in FR · Third Edition, a different printing from the deck row (EN · Fifth
Edition). To use them, open the card in the deck and choose them in “Add a copy
from stock”, then remove as many proxies with `−`.” A proxy with no free copy
remains a proxy, and the sheet says so too (“1 proxy remains, nothing free in
stock”).

Before writing, the sheet shows the plan card by card, on the model of the update
from VDB (Lot 9): “Theo Bell (G2): 2 proxies replaced by 2 copies EN · Fifth
Edition”. Each replaceable card has a checkbox, ticked by default (P3). Then
“Apply”, which recomputes the plan on the deck and the stock at that moment, and
“Cancel”. If no row can be converted, the button stays active but the sheet only
shows the explanatory messages, without “Apply”: that is precisely the case where
the user needs to know why. With no proxy at all, the button is absent.

When the action leaves no proxy in the deck, it also removes its proxy permission
(P4), and the sheet says so before applying (“This deck will no longer play
proxies: the permission will be removed”). An unticked card, a proxy with no free
copy or a card free only under another printing leaves the permission in place.

In Lot 15, the sheet is also offered just after importing a VDB deck, when
imported cards are free in the chosen inventory. It partly fills the Lot 9 lead
“take from stock before setting as proxy” without touching the import, which keeps
writing everything as proxies in English and latest set. A consequence of P5 to be
aware of: on a collection in French, or in English under other sets, the action
after import will convert few rows and will mostly refer to the messages. If use
confirms it, the answer lies in the import (choosing the language and set of each
row according to the inventory) rather than in this action.

### What does not change

The status of the deck, since the card × quantity composition is the same and so
is legality (proxies already count in the numbers, §5). The played versions of
Lot 8, which look at neither language, set nor proxy: no new version at the next
freeze. The share links of Lot 13, which show neither language, set nor proxies.

## What it reuses

Almost everything is already there. No route, contract field, `/sync` operation
type, migration or Dexie version on its account (Lot 15 may have some for its own
needs).

- **Availability**: `availableStock` on `readProjection`, which includes the
  pending queue. A plan computed offline therefore sees the entries not yet
  synced. Lot 15 adds the filter by inventory.
- **Writing**: Lot 9's `actions.refreshDeck(deck, { deck, saved })`, which files
  the operations in a single transaction of the queue (`Outbox.enqueueAll`) and
  refuses an archived or unknown deck without queueing anything
  (`DeckNotRefreshableError`). Nothing in its code talks about VDB; only its JSDoc
  needs widening. No row is removed. **One change is needed for P4**: it files the
  `deck.update` first, whereas the server refuses to remove the permission from a
  deck that still plays proxies (409, `conflict` through `/sync`). It must be
  possible to file the patch **after** the rows: a `patchLast` option, or a
  neighbouring action `rewriteDeckLines` that does that order. If a row is refused
  on replay, the removal of the permission is too, which is the right result.
- **Screen**: the form of `DeckRefreshStep` (`features/decks/vdb/`), list of
  changes then confirmation.

To be written: a pure function, `planStockTake` (for example
`features/decks/stockTakePlan.ts`), which takes the deck rows, the availability
per card and the unticked cards, and returns
`{ saved, changes, elsewhere, remaining, dropsProxyAllowed }`: the converted
rows, their label, the cards free only under another printing (with those
printings and their quantities, for the message), the proxies with nothing free,
and the removal of the permission. No `switch`: a small table by case (same
printing, other printing, nothing free), like the Lot 9 plans.

## Decisions

**P1. Order of the other printings** (settled: the proposal, then made moot by
P5). The action no longer takes any other printing. The order retained (language
of the row, then the best-stocked language, then the most recent set) only serves
to sort the printings quoted in the messages, and would serve again if the action
were one day extended to other printings.

**P2. The whole deck first** (settled: the proposal). The action applies to the
entire deck; “Take from stock” in the detail of a card will come if use calls for
it. The pure function serves both, the second only costing a filter and a button.

**P3. One checkbox per card** (settled: the proposal), all ticked by default, to
keep a proxy on purpose.

**P4. The proxy permission is removed** (settled, against the proposal) when no
row of the deck carries a proxy any more after the action. The order of the
operations follows from it (see “Writing” above).

**P5. The same printing only, with an explanatory message** (settled, option (b)).
Taking a card under another printing requires two operations (add the real copies
on one row, lower the proxy row), which the server applies separately: if the
first is refused because another device took the copies in the meantime, the
second goes through and the deck loses cards. On the same printing, everything
fits in one upsert, applied or refused as a block. The options ruled out: (a)
accept the risk with a refusal message, (c) an atomic `/sync` operation
(`deck_card.move`), the only complete answer but one that costs an operation type
for this single case. (c) remains the way if the user one day wants the action to
take other printings too.

**P6. The label “No longer a proxy”** (open, see below).

**P7. In Lot 15** (settled, against the proposal of a patch version). The action
is born with inventories, which avoids writing it a first time on the single
collection and then reworking it.

## P6: the conversion button in the detail

The first proposal, “Bought” or “Declare a purchase”, is not retained. The flaw is
not only the word: next to a card one already owns, the button invites an action
that counts it twice. New proposal, in three touches:

- **Label**: “Add to my collection”, which says where the copies go. The stepper
  stays, with the help text “N proxies become owned cards, added to your
  collection”.
- **Guard**: if the card has free copies in stock, a sentence above the button
  flags it before any click: “You already have 2 free in your collection: Add a
  copy from stock uses them without adding anything”. The button stays active,
  since one may have bought new cards on top.
- **Order**: when the card has free copies, “Add a copy from stock” moves above
  the conversion in the detail.

This fix does not depend on the action and can ship on its own, in a patch
version, before Lot 15: that is the trap that is there today. It also serves the
P5 messages, which refer to the card detail.

## Screens

On desktop, a button in the actions of the deckbuilder header, next to the export;
on the phone, in the actions below the composition of the detail. Absent from a
deck with no proxy or an archived one. The sheet takes up the components of
`DeckRefreshStep`, with a “Free under another printing” section for the P5
messages. No handoff: screenshots at 390 and 1440 px, as in Lot 9.

## Tests

- **Pure function**: table of cases for `planStockTake` (same printing converted,
  other printing quoted and not taken, sorting of the quoted printings, several
  proxy rows of the same card, card played by another deck, unticked card, nothing
  free, deck without proxy, removal of the permission only when no proxy remains,
  total quantity kept in every case).
- **Runtime**: the patch filed after the rows in the queue transaction.
- **Component**: the sheet, the checkboxes, the P5 messages, the announcement of
  the removal of the permission, the sheet without “Apply” when nothing is
  convertible.
- **e2e against the real back end, at both widths**: deck imported all in proxies,
  collection entered with one card under the same printing and one card under
  another language; “Take from stock” offline converts the first and explains the
  second; reload, network return, replay without refusal, collection and deck
  checked; a second case where all rows are converted and the permission removed.
- **CRAP**: no new function above 30, baselines unchanged.
- **`data-testid`**: census against the latest baseline, none gone.
