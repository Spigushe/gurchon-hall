# Inventories lot: several inventories, and the decks that can be built with them

> Status: delivered in part by Lots 14 and 17 and the VDB import lot; the rest (inventory of a deck, decklist suggestions, loans) in Lot 14b, to be delivered before the cut-over to v3 (V21 of the roadmap), and in Lot 15b, moved to v3 on 2026-12-17 (V23 of `docs/roadmap-v3.md`); originally a proposal, points P1 to P9 to be settled when Lot 14 opens
> Lot: Lots 14 to 17 and decklist suggestions; *note of 14 December 2026 (V17 of the roadmap): the Lot 15 “decks by inventory” of this plan is not taken up; Lot 15 becomes the home page redesign, with no data change, and the decklist suggestions, now Lot 15b, close #49*
> See also: [roadmap.md](../../roadmap.md), [prendre-au-stock-plan.md](prendre-au-stock-plan.md)

Implementation plan proposed on 3 November 2026 and revised the same day after a
clarification from the user, **before any decision and before any code**. It
answers the repository's two open issues:

| Issue | Title | Body |
| --- | --- | --- |
| #48 | Multiple inventories | “And binders” |
| #49 | use a specific inventory to build a deck | (empty) |

Both issues come down to a title. This document draws a reading from them,
justifies it, and files what is still a matter of interpretation in proposals P1
to P9, to be settled by the user when the lot opens. Decisions A1 to A11 are
design proposals for the architecte-contrat, who will take them up in their
brief. The rest (breakdown, risks, completion criterion) follows the form of
`docs/lots/04-inventaire/plan.md` and `docs/lots/07-parties/plan.md`.

The name “Inventories lot” is provisional and does not shift the numbering of
Lots 8 to 11, in the manner of the Search lot (`docs/roadmap.md`).

## Purpose, as clarified by the user (3 November 2026)

> The idea of taking an inventory or a binder would be to let the tool suggest
> viable decklists.

An inventory is therefore not an end in itself, nor a mere storage arrangement.
It is the **perimeter** from which the tool answers the question “which decks can
I build with those cards?”: with this binder, with what the collection still has
free, with the box I take to the club. Issue #49, building a deck from a precise
inventory, is the action that follows the suggestion.

Two consequences, decided by the user the same day:

- **the lot is postponed until after Lot 9** (P0 below), then, on 13 November
  2026, **until after the first release online** (revision of P0);
- **it benefits from the VDB import**: VDB can export a collection, and an
  inventory kept in VDB must be able to come into the tool as it is.

## Reading of the two issues

Today, an account has **a single** collection: a stock entry is identified by
card × language × set (Lot 4), and a deck consumes its real copies in that single
collection (`services/stock.py`, `allocated_real`). Nothing makes it possible to
separate two physical groups, or to ask what a group allows one to play.

Issue #48 asks for several inventories per account. “And binders” names the
concrete case: a binder is a group of cards stored together, next to a box or the
main collection. The reading retained makes the binder an inventory like any
other, with a kind that distinguishes it on display (P1, P2).

Issue #49 is the follow-up: building a deck from a precise inventory. A deck
built with the cards of the “Trades” binder only counts what is available in that
binder, and leaves the accounting of the main collection intact (P3).

## Scope

The lot does six things:

1. an **inventory** resource private to each account, with a main inventory that
   always exists (on the pattern of Lot 7's “Me”);
2. the inventory **enters the identity of a stock entry**, which becomes
   inventory × card × language × set, from the database to the Dexie mirror;
3. a deck **draws from one inventory**, and stock accounting is read per
   inventory;
4. a **transfer** of copies from one inventory to another, offline as well as
   online;
5. the **import of an inventory** from VDB's collection export, reusing the card
   matching written in Lot 9;
6. **suggestions of viable decklists** for an inventory, and building a deck from
   a suggestion.

What the lot does not do: no inventory shared between accounts (P5), no fine
location within a binder (page, sleeve), no wish list. No deck generation by the
tool either: it suggests lists that exist (P8), it does not invent any. The
legality of a deck does not change: it bears on the composition and the
catalogue, never on where the copies come from.

### Starting state (to be checked again at opening)

According to the header of CLAUDE.md on 2 November 2026, `backend/vtes.db` is at
revision `e2a7819dd4a2` (R11) and contains the user's real collection: 28 stock
entries, the deck “Banu Princes” and its 20 rows, all in account `1`, plus 66
operations in the journal. The lot coming after Lots 8 and 9, these figures will
have moved, and the database will have gained the revisions of those lots. It is
at least the third time, after R9 and R10, that a migration will have to
**convert** real data.

## Proposals

### P0. Place in the roadmap (settled on 3 November 2026)

**After Lot 9, before Lot 10.** The order becomes: Lot 7, Search, Lot 8, Lot 9,
Inventories, Lot 10, Lot 11.

The purpose justifies it. Suggesting decklists requires decklists to compare, and
Lot 9 is the lot that brings in decks from elsewhere. It also writes the matching
of an external card with the catalogue, which the import of a VDB inventory will
reuse. Lot 10 (porting the offline foundation to Barrin) does not depend on it,
and the Inventories lot adds nothing to the generic core (A8): the order between
the two can still be reversed if Barrin is pressing.

Consequences: the “to the collection” add of the Search lot targets today's
single inventory, which becomes the main one at migration; a deck imported in
Lot 9 draws from the single collection, and the migration attaches it to the main
one like the others.

**Revised on 13 November 2026, by the user: after the first release online.**
The order becomes: Lot 9, Lot 10, Lot 11 (first release online), then this lot;
its place relative to the Archon sync, also pushed back to after v1, remains to
be settled. What the postponement changes, to be taken up at opening:

- **the migration will convert production data**, and no longer the
  acceptance-testing database: trial on a copy of the served database, dated
  backup, row-by-row comparison by `backend/scripts/compare_db.py`, and queues
  possibly pending on phones, which the optional inventory references in `/sync`
  (A8) must let replay without loss. The point “a queue pending on a phone” of
  the risks ceases to be theoretical;
- **the Lot 9 matching is proposed on the client side**
  (`docs/lots/09-import-vdb/plan.md`, P1), on a common table of cases. The import
  of an inventory, planned here on the server side (A10), will require a Python
  twin tested on that table, or will also move to the client side;
- **the count of revisions and tables** (A9) has to be redone against what Lots 9
  to 11 will have added;
- the “list of missing cards” and “assembly checklist” leads, filed “after
  Inventories” in the ideas reserve of `docs/roadmap.md`, follow the
  postponement.

**Revised on 17 November 2026, by the user: split into several lots, binders
before suggestions** (V3 of `docs/roadmap.md`). The lot no longer exists under
this name; this document remains the design reference of its successors, and its
proposals P1 to P9 are settled at the opening of each:

| Lot | Content | Steps taken up | Closes |
| --- | --- | --- | --- |
| 14, inventories and binders (v2.0.0) | inventory resource, inventory in the key of `card_copy`, `deck.inventory_id` set and fixed to the main one, accounting per inventory, Collection with selector, transfer, production migration | A1, B1, part of B2 (A4, A8), C1, D1, E, F | #48 |
| 15, decks by inventory | choosing and changing the inventory of a deck (A3, A5), picker and availability per inventory, import of a VDB deck that takes from stock | the rest of B2, D2 | #49 |
| 16, import of a VDB collection | import (A10, P7) and export of a collection | B3 without the TWDA | |
| 17, missing cards and assembly | list of missing cards, assembly checklist (leads from the ideas reserve of `docs/roadmap.md`) | none, new lot | |
| suggestions (end of v2 or v3) | TWDA, suggestions, building from a suggestion (P6, P8, P9, A11) | B3 for the TWDA, B4, D0, D3 | |

Consequences for the design: `deck.inventory_id` comes in at Lot 14, in the same
revision as the key of `card_copy`, since accounting per inventory makes no sense
without it; Lot 15 therefore has no migration to plan, but a `/sync` operation
type to change the inventory of a deck. The numbering R12 and R13 of A9 has been
wrong since Lots 8 and 9 (R12 to R14 already exist) and is redone at the opening
of Lot 14.

### P1. What is an inventory?

**Proposal: a physical group of cards, at a single level.** Each owned copy is in
exactly one inventory; an account's collection is the sum of its inventories. A
binder, a box, the main collection are inventories of different kinds.

Alternative ruled out by default: **two levels**, an inventory (the “holdings”,
on which accounting, decks and suggestions bear) that contains locations (binder,
box), which only say *where* the cards are. The cost is a second level in the
key, in the UI and in transfers, for a need the issues do not express.

### P2. What does “binder” mean?

**Proposal: a kind of inventory** (`binder`), next to `collection` (the main
collection), `box` (storage box) and `other`. The kind changes the icon and the
display order, nothing else: a binder feeds a deck and receives suggestions like
any inventory.

Sub-question: is a `loan` kind needed for cards **lent by a friend**, which feed a
deck but do not count in “my collection”? To be settled; without an answer, the
lot keeps to the four kinds.

### P3. At what level does a deck choose its inventory?

**Proposal: at deck level.** A deck draws from a single inventory, the main
inventory by default. That is the text of issue #49, and it keeps the key of
`deck_card` intact.

Alternative: at row level. More flexible, but the inventory enters the key of
`deck_card`, of `deleted_deck_card`, of two `/sync` operation types and of the
local mirror, and the picker gets heavier. The transfer (A6) covers the common
case: move the missing card into the deck's inventory, then add it.

A third form, “this deck draws from all my inventories”, is ruled out: one would
have to decide from which inventory each copy is debited, which turns a sum into
an assignment problem. Suggestions, for their part, can bear on several
inventories at once (P9), since they reserve nothing.

### P4. What does the Collection show?

**Proposal:** an inventory selector at the top of the screen, with an “All”
position that aggregates. The screen opens on the device's last choice. As long as
an account has only one inventory, the selector is hidden: for the user who
creates no binder, nothing changes on screen. In the “All” view, the meta of a row
gains the name of the inventory (“Crypt · FR · KMW · Trades”), and one card
appears on as many rows as it has inventories.

### P5. Can an inventory be shared between accounts?

**Proposal: no, not in this lot.** An inventory is private, like a deck or a venue
(Lot 6, P5). The case of “the club box, which three accounts use” is real, but it
requires a notion of member, rights, and accounting that crosses accounts, which
is precisely what Lot 6 partitioned. Filed in the ideas reserve of
`docs/roadmap.md`.

### P6. Is a design handoff needed?

**Proposal: a short handoff, for the suggestions screen only.** Inventory
management, the selector and the transfer reuse components that exist (language
chips, sheets, the Lot 7 address book). The suggestions screen is new: a list of
decks ranked by what is missing, a detail that separates owned from missing, and
the “build” action. It deserves a pass through Claude Design, like Lot 7
(`docs/lots/07-parties/handoff/LOT7.md`).

### P7. Which VDB export do we import?

The user says that VDB exports a collection as CSV. What was observed on
3 November 2026, to be checked against a real file exported by the user before any
line of code:

- the VEKN forum (thread of the VDB developer, 2021) describes a CSV export of
  deck and inventory in the “Quantity,Card ID” format, the identifier being that
  of the VEKN database, hence our `card.vekn_id`;
- VDB's current code (`github.com/smeea/vdb`,
  `frontend/src/services/deckServices.js`) produces an Excel export in two sheets,
  Crypt and Library, with a `Quantity` column and a `Card` column, card name
  suffixed “(ADV)” and “(G*n*)” for the crypt, **without an identifier**; text
  formats (TWD, Lackey, JOL) come in addition.

**Proposal:** accept the CSV with VEKN identifier first, matched on `vekn_id`
without ambiguity; then accept text and Excel by name, with the Lot 9 matching
(name, group, *advanced*, which is unique on the krcg crypt,
`docs/lots/00-02-socle/decisions.md`), and a report of unrecognised rows rather
than a failure of the whole.

Neither carries the **language** or the **set**. The import therefore asks for one
language for the whole file, and files each card under its latest printing
(`latest_card_set_id`, D2a of Lot 4), correctable afterwards. That is the Lot 4
rule for a copy whose set is unknown.

Still to be settled: does an import **replace** the content of the target
inventory (resyncing a binder kept in VDB) or **add** to it? Proposal: replace, in
a new or empty inventory by default, and refuse to lower an entry below what the
decks consume of it (same rule as a manual decrease).

### P8. Where do the suggested decklists come from?

**Proposal: from the TWDA, published by krcg, and from the account's decks.**

- **TWDA** (archive of tournament-winning decks): krcg publishes it at
  `https://static.krcg.org/data/v5/twda.json`, a file of about 30 MB modified the
  night of the observation (3 November 2026), which counts 4708 decks. Each deck
  lists its cards by VEKN identifier and number of copies, with its name, its
  player, its author and the tournament (field `event`). Same source and same
  licence as the catalogue (`docs/lots/00-02-socle/decisions.md` (decision 1)),
  hence no new source to justify. VDB already offers a search in the TWDA filtered
  by inventory, which confirms that the need exists.
- **The account's decks**, archived and deleted included (their decklist is
  frozen): “can I rebuild my old Malkavian deck with this binder?”.
- Decks imported from VDB in Lot 9 are decks of the account and come in by the
  same door.

The TWDA is loaded like the catalogue, by a replayable import script, into tables
shared between accounts and read-only on the API side. A complete local copy in
the Dexie mirror is ruled out: 30 MB for a read that is done rarely (P9, A11).

### P9. What is a “viable” deck?

**Proposal:** a deck is suggested with what it is missing, and it is up to the
user to judge. The tool ranks, it does not decide.

- **What counts as available**: by default, the free copies of the chosen
  inventory (owned minus allocated to its live decks), all languages and all sets
  combined, since the identity of a card does not depend on its language (§5). An
  option also counts the copies taken by other decks (“if I take apart what I
  already have”). Another combines several inventories.
- **The ranking**: number of missing copies, ascending, then date of the
  tournament for the TWDA. Each suggestion also shows the number of distinct cards
  missing and its legality as of today (a card banned since makes the deck drop
  down the list without removing it).
- **Proxies**: a shortfall can be filled with a proxy, but only in a deck that
  allows them. The suggestion says how many proxies would be needed; “viable
  without proxy” is a filter.
- **Filters**: main clan of the crypt, maximum number of missing cards, TWDA
  period.

## Design decisions proposed to the architect

### A1. The `inventory` table

`id` (`AUTOINCREMENT`, like the Lot 7 tables since R11), `user_id`, `name`
(unique per account, compared after trimming), `kind` (closed enum, named CHECK),
`is_default`, `notes`, timestamps. A uniqueness (`id`, `user_id`) serves as the
target of composite foreign keys, on the pattern of `deck`. A partial unique index
guarantees at most one main inventory per account, like `ux_player_is_me`.

The main inventory carries the kind `collection` and the name “Collection”. It can
be renamed but never deleted. It is created by the migration for every existing
account, by `POST /inscription` and by `manage_accounts.py create`. `check-me`
learns to check the main inventory too, or a neighbouring sub-command does this
job (architect's choice).

### A2. The inventory enters the key of `card_copy`

The key becomes (`user_id`, `inventory_id`, `card_id`, `language_code`,
`card_set_id`), with a composite foreign key (`inventory_id`, `user_id`) to
`inventory`. No surrogate key, for the reason of Lot 4 (D1): the offline client
designates an entry by values it knows. An entry at 0 copies remains valid, as
today.

### A3. A deck carries its inventory

`deck.inventory_id`, composite foreign key (`inventory_id`, `user_id`) to
`inventory`. Mandatory for a live deck, archived included. On soft deletion, it
goes to NULL: a deleted deck reserves nothing any more (Lot 2), and without that
it would forever prevent the deletion of its inventory. A CHECK ties the two
columns (`inventory_id` null if and only if `deleted_at` is set).

`deck_card` does not change. The sum of allocations goes through a join on `deck`
(`deck.inventory_id = :inventaire`), rather than a copy of the inventory on each
row. In Lot 6, `user_id` had been copied onto `deck_card` to serve the sums by an
index; here, copying the inventory would force updating all the rows of a deck
that changes inventory (or setting an `ON UPDATE CASCADE` on a composite key), for
no gain at the scale of a few dozen decks. An index on
`deck (user_id, inventory_id)` is enough. The architect can choose the other form
if measurements justify it.

### A4. Stock accounting, restated per inventory

> For each account, each inventory and each entry of that inventory
> (card × language × set), the sum of real copies (`quantity - proxy_quantity`)
> allocated by the live decks that draw from that inventory (archived included)
> does not exceed `quantity_owned`.

All functions of `services/stock.py` take the inventory as a mandatory parameter,
with no default value, for the same reason as the account in Lot 6: an omission
must fail type checking, not count on the wrong sum. `acquired_quantity` (Lot 4b)
creates or increments the entry in the deck's inventory. An all-proxy row still
requires no entry.

### A5. Changing the inventory of a deck

Two actions, both through `PATCH /decks/{id}` and `deck.update`:

- **draw from elsewhere from now on** (`inventory`): each row that consumes real
  copies is checked again against the availability of the target inventory.
  Refused with 409 (`conflict` through `/sync`), naming the first missing card,
  without writing anything;
- **take the cards along** (`inventory` and `carry_copies: true`): the allocated
  real copies are transferred from the old inventory to the new one in the same
  transaction, then the deck changes inventory. This is the action “I put this
  deck and its cards in the box”.

An archived deck refuses the change, like any modification (Lot 2), except in a
request that unarchives it.

### A6. The transfer

`POST /stock/transferts` and a `/sync` type `stock.transfer`: source,
destination, card, language, set, quantity. It is a **delta**, like
`bundle.deposit`, and not a full state: two successive `stock.upsert`s would leave
the collection wrong if the second were refused. Idempotence comes from the
journal (`operation_id`), as for adding a product.

Refused if the quantity exceeds what is **available** at the source (owned minus
allocated): one does not transfer a card that is in a deck. The destination is
created if needed. A source that falls to 0 is deleted if it has no note, kept
otherwise. This is a proposal: the other choice would leave dozens of entries at 0
after moving a binder.

### A7. API contract

- `/inventaires` (`GET`, `POST`) and `/inventaires/{id}` (`GET`, `PATCH`,
  `DELETE`), with read counters (entries, copies, decks drawing from it), on the
  pattern of `/lieux`;
- deletion refused (409) as long as an entry has a copy or a live deck draws from
  it; entries at 0 go with the inventory; the main inventory is never deleted;
- `/stock` keeps its paths. The routes by key take `inventory_id` as an
  **optional** query parameter, the main inventory by default; `GET /stock` with
  no filter returns all inventories, each row carrying its `inventory_id`; the
  write bodies (`CardCopyCreate`, `BundleDeposit`, `DeckCreate`, `DeckUpdate`)
  gain an optional `InventoryRef`;
- an `InventoryRef` is `{"inventory_id": n}` or `{"client_ref": "…"}`, like the
  Lot 7 references (`backend/app/schemas/refs.py`); a `client_ref` sent to an
  online route returns 422;
- `POST /inventaires/{id}/import` (A10) and
  `GET /inventaires/{id}/suggestions` (A11), plus reading the TWDA (`GET /twda`,
  `GET /twda/{id}`, public like the catalogue);
- the authorisation matrix (`test_lot6_authorization_matrix.py`) is extended to
  the new operations; another account's inventory returns 404.

The choice of an optional parameter rather than new paths
(`/inventaires/{id}/stock/...`) is due to compatibility: an old call keeps
targeting the main inventory, as before the lot.

### A8. `/sync` and offline layer

Four more types: `inventory.create`, `inventory.update`, `inventory.delete`,
`stock.transfer`. The existing types that touch the collection (`stock.upsert`,
`stock.delete`, `bundle.deposit`, `deck.create`, `deck.update`) gain an
**optional** inventory reference, the main inventory by default.

This optional character is intended, and it is the main departure from Lot 4 (D4,
“no compatibility with the old queue”): the database contains real data and a
phone may have a queue pending at the time of release. An operation entered before
the lot will be replayed on the main inventory, where it would have applied. It is
also the procedure that `frontend/src/offline/README.md` describes for Barrin.

The `sync_operation` journal learns `inventory_id`, on the pattern of `deck_id`
and the four Lot 7 identifiers (A10 of that lot); the inventory client reference
becomes a fifth kind. `inventory.create` binds its `client_ref` to the existing
inventory when the name already exists, like `player.create` and `venue.create`
(P5 of Lot 7).

File import and suggestions do **not** go through `/sync`: they are online
actions, like reading legality (`docs/lots/03-sync/decisions.md`). An import is a
write, but it starts from a file the user has at hand at the moment they import
it, and making it a queue operation would force putting the whole file in the
journal. The button is greyed out when offline, like that of the Archon sync
planned after v1. It is an accepted departure from the rule “every write works
offline” (§10), to be recorded in the lot's `decisions.md` at closure.

### A9. Migrations

**R12, “inventories”**, in the form of R9 to R11 (rename then recreate by hand,
outside batch mode, upgrade rendered offline with `--sql`):

1. creates `inventory` and inserts one main inventory per account;
2. recreates `card_copy` with `inventory_id` in its key, each row attached to the
   main inventory of its account;
3. adds `deck.inventory_id`, filled in for every non-deleted deck;
4. adds `sync_operation.inventory_id` and widens its enum CHECKs (the journal is
   copied over, as in R10).

Downgrade refused (`RuntimeError`, before any change) as soon as an account has a
second inventory, a deck draws from elsewhere than the main one or an inventory
operation appears in the journal.

**R13, “archive of tournament decks”**: two shared tables, `twda_deck` (krcg
identifier, name, player, and what krcg's `event` field gives about the
tournament, to be checked at opening) and `twda_deck_card` (deck, card, count).
Nothing to convert, downgrade free. If Lot 9 has already imported the TWDA, this
lot reuses its tables.

The number of revisions and tables will depend on what Lots 8 and 9 will have
added; to be recounted at opening.

### A10. Importing an inventory

`POST /inventaires/{id}/import`, body: file content, format (P7), language, mode
(`replace` or `add`). Response: a report, on the pattern of the catalogue's
`ImportReport`, with the recognised rows, the unrecognised rows and their reason,
and the entries that could not be lowered because a deck consumes them. All or
nothing by default; a `dry_run` option returns the report without writing
anything, so that the screen shows what will happen before confirming.

The matching is a pure function shared with the Lot 9 deck import, in
`services/`: an external card (VEKN identifier, or suffixed name) becomes a
catalogue card or an unrecognised row.

### A11. Suggestions

Computed **server side, on demand**, like legality: a pure function takes the
quantities available per card and a list of decklists, and returns for each the
missing cards and a ranking (P9). The service reads the inventory, the allocations
and the decklists, then calls the function. 4708 TWDA decks against an account's
collection is a sum per card in memory, with no index to design; to be measured
all the same, and cached per inventory if the measurement requires it.

**Building from a suggestion** takes up the path of acquisition from a deck
(Lot 4b): `deck.create` in the chosen inventory, then one `deck_card.upsert` per
card, each row first taking the free copies (language and set chosen by
availability), the rest as proxies if the deck allows them. That action is a
series of ordinary queue operations, so it works offline once the suggestion is
displayed.

## Screens (frontend-react)

Mobile and desktop in the same lot, as since Lot 6:

- **Collection**: inventory selector (P4), counters per inventory, enriched row
  meta in the “All” view;
- **Inventory management**: list, creation, renaming, kind, notes, deletion with
  its refusals explained, and import of a VDB file with its report as a preview;
- **Entry sheet**: choice of inventory on creation (disabled when editing, it is
  part of the key, like the language), and a “Move to…” action that opens the
  transfer;
- **Adding a product**: destination inventory;
- **Deck**: “Draws from: Trades” in the “New deck” sheet and in the detail,
  changed with the two actions of A5;
- **Picker**: availability is read in the deck's inventory, and a mention flags
  the copies available elsewhere (“2 in Collection”), with a shortcut to the
  transfer;
- **Suggestions** (handoff, P6): from an inventory, the list of decks ranked by
  missing cards with their filters (P9), a detail that separates owned, missing
  and proxy, and the “Build this deck” button.

On the offline side (pwa-offline): Dexie in two steps, as in Lot 4, since
IndexedDB does not change the key of an existing store (adding `inventories` and
deleting `stock`, then recreating `stock` with the key
`[inventoryId+cardId+languageCode+cardSetId]`, `decks` emptied to gain
`inventoryId`); availability projection per inventory; overlay of the transfer and
of the inventory change; labels and corrections of the Sync screen for the four
new types. The generic core (`core/`, `react/`) names no inventory.

## Breakdown into ordered steps

| Step | Agent | Content | Skills |
| --- | --- | --- | --- |
| A0 | orchestrator | P1 to P9 settled, a real VDB export in hand, brief up to date | `orchestration` |
| A1 | architecte-contrat | model, R12 and R13, schemas, contract, “Inventories lot” section of `docs/lots/03-sync/brief.md` | `modele-donnees`, `migrations-alembic`, `contrat-openapi` |
| B1 | backend-fastapi | `/inventaires`, stock per inventory, transfer, adding a product | `fastapi-endpoint`, `tests-backend` |
| B2 | backend-fastapi | deck and inventory (A3, A5), accounting (A4), `/sync` (A8) | `fastapi-endpoint`, `regles-vtes` |
| B3 | backend-fastapi | TWDA import (replayable script), import of an inventory (A10) | `fastapi-endpoint`, `tests-backend` |
| B4 | architecte-contrat, backend-fastapi | suggestions as a pure function, then service and route (A11) | `regles-vtes`, `fastapi-endpoint` |
| C1 | pwa-offline | Dexie, refresh, overlay, references, labels | `pwa-offline` |
| D0 | orchestrator | handoff of the suggestions screen (P6) | `orchestration` |
| D1 | frontend-react | Collection, inventory management, import, transfer | `react-feature`, `tests-frontend` |
| D2 | frontend-react | deck, picker, adding a product | `react-feature`, `tests-frontend` |
| D3 | frontend-react | suggestions and building from a suggestion | `react-feature`, `tests-frontend` |
| E | qa-tests | coverage gaps, e2e, CRAP, matrix | `tests-backend`, `tests-frontend` |
| F | orchestrator, devops | migration of `backend/vtes.db` after a trial on a copy, CLAUDE.md | `ci-cd-deploiement` |

B1, B3 and C1 can progress in parallel once the contract is regenerated; D1 waits
for C1, D3 waits for B4 and the handoff.

### Expected tests

- **Back end**: accounting per inventory (two decks on two inventories do not get
  in each other's way, a deck does not see the stock of another inventory);
  changing the inventory of a deck, refused then accepted with `carry_copies`;
  transfer bounded by what is available; inventory deletion and its refusals;
  replay of a pre-lot operation without inventory; `inventory.create` bound by
  name; import in `replace` and in `add`, `dry_run` without writing, unrecognised
  row, decrease refused below allocations; suggestions on a table of cases
  (missing cards, proxies, banned card, several inventories); replayable TWDA
  import on a frozen sample, like the catalogue fixture; migrations upgrade,
  conversion and refused downgrade; extended authorisation matrix.
- **Front end**: Dexie upgrade without loss of the queue; availability projection
  per inventory; overlay of the transfer; selector hidden with a single inventory;
  building from a suggestion in a series of operations.
- **e2e against the real back end**, at both widths: import a binder from a file,
  read the suggestions, build a deck, cut the network, transfer a missing card and
  add it, come back online and replay.

## Risks and points of attention

- The actual format of the VDB export. The two observations of P7 do not say the
  same thing. Nothing is coded before having a file exported by the user, put as
  it is into the test fixtures.
- Converting real data. Trial on a copy, dated backup, then row-by-row comparison
  of entries, decks, their rows and availability before and after.
- A queue pending on a phone. Covered by the optional references (A8). To be
  checked by hand at step F, with an operation entered offline before the service
  worker update.
- **The TWDA is a third-party schema**, like the catalogue: fixed URL, import
  tested against a sample, and a replay that deletes nothing. A deck removed from
  the archive at krcg would remain in the database.
- Disappointing suggestions. The TWDA only contains winning decks, often highly
  specialised: with a small collection, almost everything will be missing. The
  account's decks and the “maximum number of missing cards” filter compensate; the
  verdict will come from use.
- Scattered stock reads. Every read that sums an account's copies (Workshop, tab
  counters, “in N decks”) has to be reworked. The inventory as a mandatory
  parameter of the service functions makes those that would be forgotten on the
  back end fail type checking; on the front end, a census of the calls to
  `availableStock` is to be done at step C1.
- **CRAP score.** `services/stock.py`, the overlay and the suggestion computation
  grow; split rather than adding an entry to the baselines (CLAUDE.md §10).

## Lot completion criterion

Both issues close when an account can create a binder, fill it by hand or from a
VDB export, read the decks it makes it possible to build, build one of them from
the suggestion, and transfer into it what is missing, offline for everything that
is neither the import nor the reading of suggestions, on mobile and desktop; when
the development database is migrated with no discrepancy in its data; and when
back end, front end, e2e and CRAP are green, with the decisions recorded in the
lot's `decisions.md`.
