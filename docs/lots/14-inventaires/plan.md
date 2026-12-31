# Lot 14, Inventories and binders (v2.0.0): implementation plan

> Status: proposed on 2026-11-29, P1 to P9 settled the same day (A0)
> Lot: 14, Inventories and binders (v2.0.0), issue #48
> See also: [../a-venir/inventaires-plan.md](../a-venir/inventaires-plan.md), [../04-inventaire/plan.md](../04-inventaire/plan.md), [../../roadmap.md](../../roadmap.md)

Status: **proposed on 2026-11-29, P1 to P9 settled by the user the same
day, before any code.** Written on the branch `lot14-inventaires`, opened
from `main` at `2e22287` (reorganisation of the documentation, PR #79), after
v1.2.2 in production since 2026-11-28 on `e68a3a7`. The usage feedback
period (V5) is closed by the user's request, on
2026-11-29, to open Lot 14. **A1 entrusted to architecte-contrat the same
day and delivered the same day** (see “Delivered at A1”).

The starting design is that of `docs/lots/a-venir/inventaires-plan.md`
(P1 to P9, A1 to A11), written on 2026-11-03 for a single lot then split on
2026-11-17 between Lots 14 to 17 and the suggestions. The answers of A0 depart
from it on three points, which change the screen more than the database: the
Collection opens on “All” and shows on each row where the cards are,
a deck appears there as one more storage place, and deleting a storage place
gives its cards back to “Unsorted” instead of being refused. Decisions A1 to A10
are design decisions that architecte-contrat and the layer agents
will take up or amend in this file. The form follows
`docs/lots/13-partage/plan.md`.

## Vocabulary

On screen, we speak of **storage places** (binder, box, drawer…); in the
code, the contract and the database, the resource is called `inventory`, as the
roadmap and issue #48 foresaw. “Unsorted” is the reserved storage place
that receives any card without a storage place; “All” is the view of the
Collection that brings together all storage places and the decks.

## Scope

The roadmap (`docs/roadmap.md`, point 17) gives the lot five subjects,
clarified by A0:

1. a **storage place** resource, private to the account, with a reserved storage place
   “Unsorted” always present (pattern of the “Me” of Lot 7), a kind, a
   symbol and a colour chosen by the user;
2. the storage place **in the key of `card_copy`**, from the database to the Dexie
   mirror, and `deck.inventory_id` set by the same revision, fixed to
   “Unsorted” for all decks;
3. **stock accounting per storage place**;
4. the **Collection in the “All” view**, each row carrying the symbols of the
   storage places and decks where its copies are, filters by storage place
   and by card type, management of storage places and the **transfer**
   of copies from one to another, offline;
5. the **migration of production data**, the first in the project that
   converts the real data of an account.

What the lot does not do:

- no deck draws from anywhere other than “Unsorted”: choosing or changing the
  storage place of a deck, the picker read from that storage place and “Take from stock”
  are in Lot 15 (#49). Until then, playing a card from a binder means
  transferring it to “Unsorted” then adding it to the deck;
- no loan tracking: decided at A0, it makes a lot of its own, **Lot 14b**
  (v2.1), right after this one (P2);
- no import or export of a VDB collection (Lot 16), no list of
  missing cards or assembly checklist (Lot 17), no suggestions;
- no storage place shared between accounts (P9), no fine position in a
  binder (page, pocket), no wishlist;
- the legality of a deck does not change: it bears on the composition and the
  catalogue, never on where the copies come from.

### Starting state surveyed on 2026-11-29

Production: v1.2.2 served on `gurchon.spigushe.com`, database at head
`f7a3c9e1b5d2` (R19). The real content of the production collection is not
surveyed here: it will be, read-only, at A1, on a copy pulled by
`scripts/compare_db.py backup`, to size the migration trial.

Database (`docs/reference/modele-donnees.md`): 32 tables, nineteen
revisions. What the lot touches:

- `card_copy` has for key (`user_id`, `card_id`, `language_code`,
  `card_set_id`), without a technical key (D1 of Lot 4), a composite foreign
  key to `card_printing` and the CHECK `quantity_owned_positive`
  (`backend/app/models/collection.py`);
- `deck` carries the uniqueness `uq_deck_id_user_id`, target of the composite keys;
  `deck_card` and `deleted_deck_card` no longer depend on `card_copy` since
  `f3a91c47b2de` (deck row without a collection entry), to be checked again at A1
  since `card_copy` will be recreated;
- `sync_operation` journals `deck_id` and the four identifiers of Lot 7;
  its CHECK on the type enumerates twenty values (`SyncOperationType`,
  `backend/app/models/enums.py`). Widening it forces recreating the journal,
  as at R10.

Services: `backend/app/services/stock.py` exposes `allocated_real`,
`proxies_allocated`, `list_stock`, `get_copy`, `create_copy`, `update_copy`,
`delete_copy` and `deposit_bundle`, all per account; `services/decks.py`
calls `allocated_real` for the accounting and the acquisition from a deck
(Lot 4b).

Contract: 71 operations on 45 paths. The collection fits in five
operations on `/stock` and `/stock/{card_id}/{language_code}/{card_set_id}`,
plus `POST /bundles/{bundle_id}/stock` (`docs/reference/routes.md`).

Client side:

- Dexie is at version 8 (`frontend/src/offline/vtes/db.ts`); `stock`
  has for key `[cardId+languageCode+cardSetId]`. IndexedDB does not change the
  key of an existing store: Lot 4 did it in two notches (versions 3
  and 4), this lot will do the same;
- the Collection (`features/stock/StockPage.tsx`, `StockList.tsx`) has one
  row per card × language × set entry, a search, a category
  filter in tabs, and a filter sheet (language, set, owned
  or at 0, sorting);
- three paths write to the collection: the Collection (`StockForm.tsx`,
  `BundleDeposit.tsx`), the addition from Search
  (`features/search/addOperation.ts`) and the corrections of the
  Sync screen (`features/sync/collectionCorrection.ts`,
  `CorrectionForm.tsx`);
- availability is read in `offline/vtes/overlay.ts` and in two deck
  hooks, `features/decks/useAvailableStock.ts` and
  `useDeckStockAvailability.ts`. In Lot 14 they stay on “Unsorted”,
  but they must name it;
- the client references of offline creations go through
  `offline/vtes/references.ts` (decks, then players, venues, tournaments and
  games in Lot 7).

Starting figures (CLAUDE.md, closing of v1.2.2): 3293 backend tests
(2 `xfail`), 2040 vitest tests in 120 files, 112 Playwright e2e (9
`chromium`, 57 `real-backend`, 4 `desktop`, 42 `desktop-real-backend`),
`data-testid` census in
`docs/qa-baselines/testids-v1.2.2-cloture.txt`, CRAP references of
`docs/qa-baselines/crap/`.

## Proposals settled by the user (A0)

Proposed on 2026-11-29 and settled the same day, in two stages: the
user's answers to P1 to P9, then four follow-up questions on what
those answers changed in the model (deck as a storage place, loans, name of the
reserved storage place, form of the symbols), where the recommendation was taken
each time. Each point keeps the answer, then what the plan makes of it.

| Point | Subject | Decision |
| --- | --- | --- |
| P1 | what a storage place is | a collection = a stock split into storage places, plus the decks; as many binders, boxes, drawers as wanted |
| P2 | kinds, symbols, loans | `binder`, `box`, `drawer`, `other`; a pictogram and a colour chosen for each storage place; loans in **Lot 14b** |
| P3 | Collection | “All” by default, symbols of the storage places on each row, detail on hover, filters by storage place and by card type |
| P4 | deck and played card | the deck is shown as a storage place with its own symbol, **computed** from its rows, without moving anything in the database |
| P5 | source emptied by a transfer | deleted from the origin |
| P6 | deleting a storage place | allowed after double confirmation, its content goes into “Unsorted” |
| P7 | management of storage places | a “Storage places” sheet opened from the Collection |
| P8 | design handoff | no |
| P9 | sharing between accounts | no; stays in the reserve, low priority as long as usage feedback does not ask for it |

### P1. What is a storage place?

Answer: “a collection comprises a stock (tracked through an inventory) and
decks (proxy or not, total or partial). There can be one or several
binders, one or several boxes, one or several drawers according to each
person's preferences.”

The plan makes of it: a storage place is a physical set of cards, at a single
level. Each owned copy is in exactly one storage place, “Unsorted”
included; an account's stock is the sum of its storage places. The
decks are not storage places in the database: they consume copies
from a storage place (P4).

### P2. Kinds, symbols and loans

Answer: the four kinds proposed, with the possibility of choosing the
symbol of each storage place created, to personalise one's organisation and
find one's way faster. Add tracking of what is lent and what
is lent to us (to whom or from whom, loan date, detail, actual return date,
comments), simple or detailed as needed.

Follow-up of 2026-11-29: the symbol is a **pictogram and a colour**, taken
from closed lists (about thirty pictograms of the application, the
theme colours), for an identical rendering on all devices, offline
included, in light as in dark. Loans go to **Lot 14b**
(v2.1), right after this lot.

The plan makes of it: the kinds of the storage places created by the user are
`binder`, `box`, `drawer` (quoted in P1) and
`other`; the reserved storage place carries the kind `unsorted`, which cannot be
chosen. The kind gives the pictogram proposed by default and the display order;
the user then changes pictogram and colour as they please. Lot 14
creates nothing for loans, but Lot 14b is expected on the same pattern as
the decks (P4): an outgoing loan would be a computed zone with its own symbol,
whose copies are no longer available.

### P3. What does the Collection show?

Answer: “All” by default, with on each row the symbols of the card's
storage places; on hovering a symbol, the detail. Filters by
storage place, by card type, etc., to search and get organised.

The plan makes of it:

- the Collection always opens on “All”; no selector at the top, the
  storage place becomes a **filter**, in the filter sheet and in
  the address (`#/collection?rangement=<id>`), so that a link and the back
  button keep it;
- a row remains a card × language × set, as today, and
  brings together all its storage places. It carries the total owned and, after it, one
  symbol per storage place that contains some and one symbol per deck that plays
  real copies of it (P4). Cards in “Unsorted” have no
  symbol;
- on desktop, hovering a symbol shows its name and its number
  (“Binder Trades: 2 available”); on the phone, where hover does not
  exist, a tap on the symbol area opens the same detail;
- new filters: storage place (“Unsorted”, each storage place, “In a
  deck”), and library card type next to the existing category
  tab. Filtered on a storage place, the screen shows the rows that have
  copies there and highlights their number in that storage place.

### P4. A played card, and the deck as a storage place

Answer: a played card goes into the corresponding deck, which becomes a storage
zone like any other, with a specific symbol, without changing the
“All” view.

Follow-up of 2026-11-29: the deck is a **computed zone**. Nothing moves in the
database: a card put into a deck remains counted in its storage place and only
reduces the number of available copies, as today. On screen, the
deck shows its real copies, and the storage place it draws from only shows
what remains available; the sum of the numbers of a row remains the total owned.

The plan makes of it: the same pictogram for all decks, the detail naming
each one (“Deck Banu Princes: 2 played”). Proxies are not owned
copies and do not appear in the Collection. In Lot 14 all
decks draw from “Unsorted”, so it is the one that displays the available
copies minus those of the decks. Adding a card to a deck requires
no transfer.

### P5. A source emptied by a transfer

Answer: a row of the origin stock that falls to zero is deleted from
the origin.

The plan makes of it: deletion without exception, note included. A note is not
lost for all that: if the destination entry has none, it takes
it over; if it has one, the source's note is added to it on a new line. The
same reconciliation applies to the deletion of a storage place (P6).

### P6. Deleting a storage place

Answer: possible after double confirmation that the content will be moved
into “All” without being deleted, to reorganise the collection without losing
cards.

Follow-up of 2026-11-29: “All” is a view, not a place; the cards go
into the reserved storage place **“Unsorted”**, without a symbol, neither renamable nor
deletable, where the whole current collection goes at the migration.

The plan makes of it: deletion is no longer refused for a full storage place.
The server pours each entry into “Unsorted” (quantities added under
the same key, notes reconciled as in P5), then deletes the storage place, in
a single transaction and a single `inventory.delete` operation, offline
as online. The double confirmation is on screen: a first sheet
announces what leaves (“143 copies over 58 rows will go to Unsorted”),
a second asks “Delete the binder Trades”. In Lot 15, a deck that
drew from this storage place will move to “Unsorted” in the same transaction;
in Lot 14 the case does not exist.

### P7. Where are storage places managed?

Answer: follow the recommendation, adapted to the previous answers.

The plan makes of it: a “Storage places” sheet opened from a button of the
Collection bar and from the storage place filter: list with
symbols and counters, creation, renaming, kind, pictogram, colour,
notes, deletion in two steps (P6). Sheet on the phone, panel on
desktop, on the pattern of the address book of Lot 7. “Unsorted” appears at the top of it, with
its counters, without any action.

### P8. Is a design handoff needed?

Answer: no. The screens rest on the existing components (chips,
sheets, address book, Collection table); the choice of pictogram and
colour is a grid in the storage place sheet.

### P9. Can a storage place be shared between accounts?

Answer: no, the idea stays in the ideas reserve of `docs/roadmap.md`, at
low priority as long as usage feedback does not ask for it.

## Proposed design decisions

### A1. The `inventory` table

`id` (`AUTOINCREMENT`, like the Lot 7 tables), `user_id`, `name` (unique
per account after trimming), `kind` (closed enum `InventoryKind`: `unsorted`,
`binder`, `box`, `drawer`, `other`), `icon` and `color` (closed enums
`InventoryIcon` and `InventoryColor`, lists fixed at A1 with the
pictograms and colours of the design system, null for `unsorted`), `notes`,
`created_at`, `updated_at`. A uniqueness (`id`, `user_id`) serves as target for the
composite foreign keys, on the pattern of `uq_deck_id_user_id`. A partial unique
index on `user_id` when `kind = 'unsorted'` guarantees a single
“Unsorted” per account, like `ux_player_is_me`. The enums follow the
convention of named CHECKs: adding a pictogram later will require a
revision, which is the price of a closed list.

“Unsorted” cannot be renamed, changes neither kind nor symbol and cannot be
deleted; only its notes can be modified. It is created by the migration
for each existing account, by `POST /inscription` and by
`manage_accounts.py create`; `check-me` also checks its presence and
recreates it if needed, or a neighbouring subcommand does this work (the
architect's choice).

### A2. The storage place in the key of `card_copy`

The key becomes (`user_id`, `inventory_id`, `card_id`, `language_code`,
`card_set_id`), with a composite foreign key (`inventory_id`, `user_id`)
to `inventory`. Still no technical key (D1 of Lot 4): the offline
client designates an entry by values it knows. `user_id` stays first,
the primary key serves as index for reads per account.

The Collection row (P3) brings together several entries: it is a
grouping on the client side, in the mirror, and not an API resource.

### A3. `deck.inventory_id`, fixed to “Unsorted”

`deck.inventory_id`, composite foreign key (`inventory_id`, `user_id`) to
`inventory`, mandatory for a non-deleted deck (archived included), NULL
for a deleted deck: a deleted deck reserves nothing (Lot 2). A CHECK ties
the two columns (`inventory_id` null if and only if `deleted_at` is
set). Index on `deck (user_id, inventory_id)`.

In Lot 14, the service always sets “Unsorted”: at the creation of a deck, at
duplication, at VDB import, from a public page. `DeckRead` exposes
`inventory_id` for reading; `DeckCreate` and `DeckUpdate` do not accept it
yet. `deck_card` does not change: the sum of allocations goes through a
join on `deck`.

Lot 15 will change a deck's storage place through `PATCH /decks/{id}` and
`deck.update` (A5 of the Inventories plan), without a new `/sync` type. If
the architect judges that it needs one, its value goes into the CHECK of R20
as of this lot, so as to recreate the journal only once (precedent of R10). P4
also raises a question for Lot 15, to be settled when it opens: a deck that
draws from a specific storage place, or a deck that takes its cards “from All”
while remembering for each copy the storage place it comes from.

### A4. Stock accounting per storage place

> For each account, each storage place and each entry of that storage place
> (card × language × set), the sum of the real copies
> (`quantity - proxy_quantity`) allocated by the non-deleted decks that
> draw from this storage place, archived included, does not exceed
> `quantity_owned`.

All the functions of `services/stock.py` take the storage place as a
mandatory parameter, without a default value, like the account in Lot 6: an
omission must fail at type checking. `acquired_quantity` (Lot 4b) creates or increments
the entry in the deck's storage place, hence “Unsorted” in Lot 14. An
all-proxy row still requires no entry.

The number displayed for a storage place (P3, P4) is its available count, owned minus
allocated; that of a deck is its real allocated count. Both come from the same
projection, on the server side as in the mirror.

A useful consequence for the release: since all decks draw
from “Unsorted” and all entries are attached to it, the
availability of each entry is the same before and after R20. This is what
step F compares.

### A5. The transfer

`POST /stock/transferts` and a `/sync` type `stock.transfer`: source,
destination, card, language, set, quantity. It is a **delta**, like
`bundle.deposit`, and not a full state: two successive `stock.upsert`
would leave the collection wrong if the second were refused. Idempotence
comes from the journal (`operation_id`), as for adding a product.

Refusal with 409 (`conflict` through `/sync`) if the quantity exceeds what is available at
the source: a card played in a deck is not transferred. Refusal with 422 if
source and destination are the same storage place. The destination is created if
needed; the emptied source is deleted and its note reconciled (P5).

### A6. API contract

- `/inventaires` (`GET`, `POST`) and `/inventaires/{id}` (`GET`, `PATCH`,
  `DELETE`), on the pattern of `/lieux`, with read counters
  (entries, copies, decks that draw from it);
- `DELETE /inventaires/{id}` pours the content into “Unsorted” (P6) and returns
  what it poured (rows, copies); only “Unsorted” is refused
  (409);
- `/stock` keeps its paths. The routes by key take `inventory_id` as an
  **optional** query parameter, “Unsorted” by default;
  `GET /stock` without a filter returns all storage places, each row carrying its
  `inventory_id`, and accepts an `inventory_id` filter;
- `CardCopyCreate` and `BundleDeposit` gain an optional `InventoryRef`,
  `{"inventory_id": n}` or `{"client_ref": "…"}`, like the
  references of Lot 7 (`backend/app/schemas/refs.py`); a `client_ref`
  sent to an online route returns 422;
- `POST /stock/transferts` (A5);
- `/inventaires` goes into `API_ROUTE_PREFIXES`
  (`frontend/src/offline/apiRoutes.ts`); a storage place of another account returns
  404; the authorisation matrix (`test_lot6_authorization_matrix.py`)
  extends to the six new operations.

The contract would go from 71 operations on 45 paths to 77 on 48, to be recounted
at A1. An optional parameter rather than new paths keeps an old call
on “Unsorted”, where the whole collection sits before the lot.

### A7. `/sync` and the journal

Four more types: `inventory.create`, `inventory.update`,
`inventory.delete`, `stock.transfer`. The types that touch the collection
(`stock.upsert`, `stock.delete`, `bundle.deposit`) gain an **optional** storage
place reference, “Unsorted” by default. This is the intended deviation from
Lot 4 (D4, “no compatibility with the old queue”): the database
contains real data, and a phone may have a pending queue at
the time of the release. An operation entered before the lot replays on
“Unsorted”, where it would have applied.

`sync_operation` gains `inventory_id`, on the pattern of `deck_id`; the
storage place client reference becomes one more kind in
`services/refs.py` and `offline/vtes/references.ts`. `inventory.create` binds its
`client_ref` to the existing storage place when the name already exists, like
`player.create` and `venue.create` (P5 of Lot 7). `SyncResourceRef` carries
`inventory_id` for the `stock.*` and `inventory.*` operations.

An operation that targets a storage place deleted in the meantime (by another
device) is refused as `not_found`, and the Sync screen offers to
correct it to another storage place, like a collection operation refused
today.

`docs/reference/sync.md` receives a “Lot 14” section in the same PR
(CLAUDE.md §11).

### A8. Migration R20, “inventories”

In the form of R9 to R11 (rename then recreation by hand, outside batch
mode, upgrade rendered offline by `--sql`):

1. creates `inventory` and inserts “Unsorted” for each account of
   `user_account`;
2. recreates `card_copy` with `inventory_id` in its key, each row attached
   to the “Unsorted” of its account;
3. adds `deck.inventory_id`, filled with “Unsorted” for any non-deleted
   deck, NULL for the others, then sets the CHECK;
4. recreates `sync_operation` with `inventory_id` and the CHECK widened to the four
   types, the journal copied row by row as at R10.

Downgrade refused (`RuntimeError`, before any modification) as soon as an account
has a second storage place, an entry is outside “Unsorted” or a
storage place operation appears in the journal. Otherwise the downgrade removes the
columns and the table. The model goes to 33 tables and twenty revisions.

The revision is tried on a copy of the served database before production
(CLAUDE.md §6). The two Lot 4 migrations that refuse to run on
full tables (trap of 2026-09-29) are not involved: production is
already beyond them.

### A9. Accounts, export and cross-cutting reads

- `POST /inscription` and `manage_accounts.py create` create “Unsorted”
  in the same transaction as the account;
- the full account export (Lot 12, `services/account_export.py`) exports
  `inventory` and the storage place of each entry; the test that fails on any
  table with `user_id` not exported will be a reminder of it;
- `scripts/compare_db.py` learns to reconcile two records whose `card_copy`
  key differs (before and after R20), or step F writes the reconciliation
  query separately (the devops agent's choice);
- every read that sums an account's copies is listed at B1
  (Atelier, tab counters, “in N decks”, statistics): the storage place as a
  mandatory parameter makes them fail at type checking on the back-end side.

### A10. Offline layer

- Dexie in two notches. Version 9: adds `inventories` (key `id`) and
  drops `stock`. Version 10: recreates `stock` with the key
  `[inventoryId+cardId+languageCode+cardSetId]` and empties `decks`, which gains
  `inventoryId`. The core stores (queue, settled operations) do not
  move: the pending queue survives the upgrade, and the emptied mirrors
  reload at the next refresh;
- a queued operation without a storage place reference targets “Unsorted”,
  in the overlay as on the server;
- a single projection gives, for each card × language × set row,
  the total owned, the available count per storage place and the real allocated count per deck
  (P3, P4); the deck hooks read from it the available count of the deck's storage place;
- overlay for the transfer, creation, modification and
  deletion of a storage place (pouring into “Unsorted” included); a
  storage place created offline carries a client reference until it is
  synced;
- the card type filter reads the type in the catalogue mirror, to be
  checked at C1 (`cards` or `cardDetails`);
- labels of the Sync screen for the four types, and corrections
  of a refused collection operation (`collectionCorrection.ts`) that
  keep or change its storage place;
- the generic core (`core/`, `react/`) names no storage place.

### Clarified and amended at A1 (2026-11-29)

What the architect settled while writing the model and the contract, and the three
points where it departs from the decisions above.

**Pictograms (A1, P2).** Thirty-two values of `InventoryIcon`, taken from
the application's icon library, `@phosphor-icons/react` 2.1.10 (component
name in `snake_case`, each name checked in the installed package), in
four groups, in grid order: sixteen containers (`notebook`,
`books`, `book_open`, `folder`, `archive`, `package`, `cube`, `tray`,
`dresser`, `lockers`, `toolbox`, `treasure_chest`, `vault`, `briefcase`,
`suitcase`, `backpack`), three places (`house`, `desk`, `storefront`), three
exchanges (`handshake`, `tag`, `gift`) and ten marks (`star`, `heart`,
`crown`, `trophy`, `sword`, `shield`, `skull`, `drop`, `moon`, `flame`).
`Stack` (the Collection in the tab bar) and `Cards` (the decks, hence the
symbol of the deck seen as a computed zone, P4) are excluded on purpose. The clan
glyphs of the krcg fonts were discarded: `vtes-clans.otf` declares no
licence (`docs/design/nocturne/README.md`), and a closed list of application
pictograms is enough for the need of P2. Default pictogram of the kind:
`notebook` (binder), `package` (box), `dresser` (drawer), `cube` (other).

**Colours (A1, P2): deviation from the plan.** The plan spoke of the “theme
colours”; the Nocturne theme has none to choose from: a single accent, a
neutral ramp, and the rule “no red danger state”. `InventoryColor` therefore fixes
ten hue names: `neutral` (`color-neutral-300`), `violet` (ramp of
the accent, default colour), and eight new hues, `blue`, `cyan`,
`green`, `yellow`, `orange`, `red`, `pink`, `brown`. The contract carries only the
name. **Validated by the user on 2026-11-29, with the list of
pictograms above**: these eight hues become at D1 tokens of the
design system (`--color-inventory-<nom>`), as a pictogram stroke readable on
`color-bg` and `color-surface` (4.5:1 at least), never as a flat fill; a `red`
chosen by the user for a box is not an interface state, and
it is the first colour outside the accent, accepted as such.
“In light as in dark” does not arise: the application has only a dark
theme.

**Constraints of `inventory` (A1).** A pictogram and a colour are
mandatory for any storage place other than “Unsorted” and forbidden for it
(two CHECKs); the server sets those of the kind and `violet` when the creation
omits them, so that the Collection never has a storage place without a symbol. The name
(80 characters, trimmed by the schema) is unique per account in the database; the service
also compares ignoring case and accents (`fold_text`), as for venues and
opponents. “Unsorted” is stored under that name, which no other storage place
can therefore take.

**`check-me` (A1).** It is the same command that will also check “Unsorted”
(and will create it with `--fix`), rather than a neighbouring subcommand: an account
lacking one or the other falls under the same post-release check. To be
written at B1. In the meantime, `inventories.get_or_create_unsorted` recreates it if
needed during a write, on the pattern of `get_or_create_me`.

**ORM relationships (A2, A3): deviation.** `CardCopy.deck_allocations` and
`DeckCard.card_copy` are removed: since R20, the correspondence goes through
`deck.inventory_id`, and no service read them.

**Contract (A6).** `DELETE /inventaires/{id}` returns 200 and
`InventoryDeleteResult` (`unsorted_inventory_id`, `moved_entries`,
`moved_copies`), not 204. `POST /stock/transferts` returns `StockTransferResult`
(`source`, null if the transfer emptied it, and `destination`). The “same
storage place” 422 of `StockTransfer` only compares the two designations received; an
identifier and a client reference that designate the same storage place are to be
refused by the service (B1, B2). Counts: 77 operations on 48 paths, as
expected.

**`/sync` (A7): deviation.** The four types are joined to the union as of A1 (in
Lot 7, they had only been at B3), so that the generated client carries them when
C1 starts; in return, `POST /sync` refuses with 501 any batch that
contains one or that designates a storage place, without journalling anything, until B2, and
the client excludes them from `VtesOperation` until C1. `stock.transfer` touches an
entry: its kind is `card_copy` and its `inventory_id` that of the
destination. `inventory.create` will refuse the name of “Unsorted” as `conflict`
rather than binding the reference to the reserved storage place (pattern of the “Me”).
**Lot 15: no `/sync` type goes into the CHECK**; changing a
deck's storage place will go through `deck.update`, as A3 recommended. Lot 14b
(loans) will recreate the journal if it queues loans: their form not being
fixed, the architect reserved no values for them.

**R20 (A8): one more refusal.** The downgrade is also refused when an
“Unsorted” carries a note, input that nothing would rebuild (precedent of R19), and
when the journal keeps an `inventory_id` that does not designate an “Unsorted”
(trace of a storage place deleted since).

## Screens (frontend-react)

Mobile and desktop in the same lot:

- **Collection**: “All” view by default; on each row, total then
  symbols of the storage places and decks (P3, P4), detail on hover on desktop
  and on tap on the phone; filters by storage place and by card type in
  the filter sheet, chips of the active filters at the top; empty state of a
  filtered storage place that offers to add or move cards;
- **“Storage places” sheet** (P7): list with symbols and counters,
  creation, renaming, kind, grid of pictograms and colours, notes,
  deletion in two confirmations (P6);
- **Sheet of a row**: the current entry sheet becomes that of a
  card × language × set row. It details each storage place (modifiable
  quantity, note) and each deck that plays the card (read-only, link to the
  deck), and offers “Move…” (transfer) and “Add to another
  storage place”;
- **Creation of an entry**, **adding a product** and **addition from
  Search**: “Storage place” field, “Unsorted” by default, or the filtered
  storage place if the Collection is filtered on a single one; hidden in Search as long as the
  account only has “Unsorted”;
- **Transfer**: destination, quantity bounded by what is available, reminder of what
  the decks play;
- **Deck**: nothing changes on screen; availability remains that of
  “Unsorted”.

## Breakdown into ordered steps

| Step | Agent | Content | Skills |
| --- | --- | --- | --- |
| A0 | orchestrator | P1 to P9 settled and usage feedback closed by the request to open the lot: **done on 2026-11-29** | `orchestration` |
| A1 | architecte-contrat | survey of the production copy (deferred to F), lists of pictograms and colours, model, R20, schemas, contract regenerated, `docs/reference/` (model, contract, routes, sync): **done on 2026-11-29** (see “Delivered at A1”) | `modele-donnees`, `migrations-alembic`, `contrat-openapi` |
| B1 | backend-fastapi | `/inventaires` and deletion by pouring, stock per storage place (A4), adding a product, transfer (A5), accounts and export (A9): **done on 2026-11-30** (see “Delivered at B1”) | `fastapi-endpoint`, `tests-backend` |
| B2 | backend-fastapi | `/sync`: four types, optional references, journal, replay of an operation from before the lot (A7): **done on 2026-12-03** (see “Delivered at B2”) | `fastapi-endpoint`, `tests-backend` |
| C1 | pwa-offline | Dexie 9 and 10, refresh, overlay, references, per-row projection, labels (A10): **done on 2026-11-30** (see “Delivered at C1”) | `pwa-offline` |
| D1 | frontend-react | Collection in the “All” view, symbols and detail, filters, Storage places sheet: **done on 2026-12-03** (see “Delivered at D1”) | `react-feature`, `tests-frontend` |
| D2 | frontend-react | sheet of a row, transfer, creation, adding a product, Search, Sync corrections: **done on 2026-12-03** (see “Delivered at D2”) | `react-feature`, `tests-frontend` |
| E | qa-tests | coverage gaps, e2e at both widths, CRAP, matrix, `data-testid` census: **done on 2026-12-03** (see “Delivered at E”) | `tests-backend`, `tests-frontend` |
| F | orchestrator, devops | staging, trial of R20 on a production copy, production release, v2.0.0 release, CLAUDE.md | `ci-cd-deploiement` |

B1 and B2 wait for A1. C1 can start as soon as the contract is regenerated; D1
and D2 wait for C1. E runs over the end of B and D.

### Delivered at A1 (2026-11-29)

- **Starting figures recounted** before any modification, on the branch at
  `a80ebac`: 3295 backend tests collected (3293 green and 2 `xfail`), 71
  operations on 45 paths in the contract, 32 tables, nineteen revisions (head
  `f7a3c9e1b5d2`). Those of the closing of v1.2.2 hold.
- **Survey of the production copy: not done.** The architect has no access
  to the VPS, and the release rule reserves to the user and the devops
  agent the copy by `scripts/compare_db.py backup`. Sizing the
  R20 trial therefore moves to step F, where it is done in any case.
- **Model** (`app/models/inventory.py`, `enums.py`, `collection.py`,
  `sync.py`): `inventory` table on A1, `InventoryKind`, `InventoryIcon`
  (32 values) and `InventoryColor` (10 values), constants
  `UNSORTED_INVENTORY_NAME`, `INVENTORY_NAME_MAX_LENGTH` (80),
  `DEFAULT_ICON_BY_KIND` and `DEFAULT_INVENTORY_COLOR`; `card_copy.inventory_id`
  in the key; `deck.inventory_id` with `ck_deck_inventory_iff_not_deleted` and
  `ix_deck_user_id_inventory_id`; `sync_operation.inventory_id`;
  `SyncOperationType` widened to the four types and `SyncResourceKind` to the kind
  `inventory`. The `viewonly` relationships `CardCopy.deck_allocations` and
  `DeckCard.card_copy` are **removed**: the row ↔ entry correspondence
  now goes through `deck.inventory_id`, which a column join
  can no longer express, and no service read them (the test that compared them
  now checks the correspondence through the deck's storage place). **33 tables.**
- **R20** `af86e280b054`
  (`migrations/versions/20261129_af86e280b054_inventaires.py`): creates
  `inventory` and one “Unsorted” per account, recreates `card_copy` (all
  entries in the “Unsorted” of their account), `deck` (“Unsorted” for a
  non-deleted deck, archived included, NULL for a deleted one) and
  `sync_operation` (journal copied, `inventory_id` to NULL, CHECKs widened).
  Upgrade without a guard, rendered offline. Downgrade refused before any
  modification, with figures to back it, and not rendered offline. **Twenty
  revisions.** No `upgrade` run on `backend/vtes.db`: only
  scratchpad databases and those of the tests.
- **Schemas**: `app/schemas/inventory.py` (`InventoryCreate`,
  `InventoryUpdate`, `InventoryRead` with `entry_count`, `copy_count`,
  `deck_count`, `InventoryDeleteResult` with `unsorted_inventory_id`,
  `moved_entries`, `moved_copies`); `InventoryRef` in `app/schemas/refs.py`;
  in `app/schemas/collection.py`, `inventory_id` for reading on
  `CardCopyRead` and `DeckRead` (not in `DeckCreate` or `DeckUpdate`),
  optional `inventory` on `CardCopyCreate` and `BundleDeposit`,
  `StockTransfer` and `StockTransferResult`; in `app/schemas/sync.py`, the
  four operations (`LOT14_SYNC_OPERATIONS`), `StockDeleteOperation.inventory`
  and `SyncResourceRef.inventory_id`.
- **Routes** (`app/routers/inventories.py`, tag `inventaires`;
  `app/routers/stock.py`): `/inventaires`, `/inventaires/{inventory_id}`,
  `POST /stock/transferts`, parameter `inventory_id` on `GET /stock` and the
  three routes by key. Contract at **77 operations on 48 paths**,
  `contracts/openapi.json` exported, `schema.d.ts` regenerated, `/inventaires`
  added to `API_ROUTE_PREFIXES`.
- **Temporary guards**: 501 « Rangements pas encore livrés (Lot 14, étape
  B1). » on the six operations and on any explicit storage place of the
  existing routes (`refuse_inventory_until_b1`, `not_yet_delivered`), after the
  session, the validation and the 422 refusal of an online `client_ref`
  (`services/refs.inventory_id_of`). `POST /sync` returns 501 (step B2) for a
  batch that contains a Lot 14 type or designates a storage place
  (`refuse_inventories_until_b2`), before the lock, without applying or
  journalling anything. **To be removed at B1 and B2**, with
  `test_each_inventory_route_or_parameter_is_not_delivered_yet` and
  `test_sync_is_not_delivered_yet_for_inventories_and_writes_nothing`.
- **Minimal adaptation of the services**, everything that existed targeting
  “Unsorted”: `app/services/inventories.py` (`get_unsorted`,
  `get_or_create_unsorted`, `unsorted_id`); `auth.create_account` creates
  “Unsorted” in the account's transaction (registration and
  `manage_accounts.py create`); `stock.get_copy` reads the “Unsorted” entry
  through a subquery (a read creates nothing), `create_copy` and
  `deposit_bundle` file there; `decks.create_deck` sets “Unsorted” (all
  creation paths go through it: creation, duplication, VDB import,
  public page), `delete_deck` clears `inventory_id`; the entry that a row
  consumes or acquires is that of the deck's storage place (`_deck_copy`,
  `_acquire`); `/sync` targets “Unsorted” for `stock.upsert`.
  `allocated_real` and `proxies_allocated` are unchanged: they sum all
  the account's decks, which equals the sum per storage place as long as all draw
  from “Unsorted”.
- **Account export**: `inventory` appears in `PENDING_EXPORT_TABLES` of
  `test_lot12_account_export.py`; B1 moves it into `EXPORTED_TABLES`.
- **Front end, outside `apiRoutes.ts` and the client**: `VtesOperation`
  (`src/offline/vtes/types.ts`) excludes the four types until C1, which
  keeps intact the exhaustiveness checks of `describeOperation.ts`,
  `overlay.ts` and `references.ts`, which made `tsc` fail as soon as
  regenerated; `CREATION_BINDINGS` is indexed by any contract type, so
  that `transport.ts` reads a verdict of any type. No screen
  touched.
- **Tests**: `backend/tests/test_lot14_contract.py` (60); section “Lot 14”
  of `test_migrations.py` (28: rules of the head, two accounts and two
  storage places for the same entry, identifier never reassigned, journal,
  upgrade on a populated database without loss and identical availability, downgrade
  that restores the DDL of R19 to the character, five downgrade refusals and that
  of a deck filed elsewhere, round trip, offline rendering of the upgrade, offline
  refusal of the downgrade); six more routes in the authorisation
  matrix; counters of tables, operations, `/sync` types and
  revisions updated; factories `make_copy` and `make_deck` and new
  `unsorted_inventory_id` in `tests/helpers.py`; `card_copy` and
  `deck` rows written by hand in a dozen tests and about thirty
  SQL insertions at the head of `test_migrations.py` completed with their
  storage place (`add_account` creates the account's “Unsorted” as soon as the table
  exists), two CHECK tests tightened on the name of their constraint, which
  the new deck CHECK would otherwise have made pass for another reason;
  `test_schemas_write.py` covers the new write schemas (17 more
  cases through its parametrisation).
- **Checks at the end of A1**: `ruff check` clean; full pytest,
  **3404 green and 2 `xfail`** (3406 collected, 111 more than at the start: 60
  from the contract, 28 migration, 6 from the matrix, 17 from the parametrisation of
  `test_schemas_write.py`); pytest under coverage then back-end CRAP on 538
  functions, none above 30 (worst 21), no regression against
  the reference; `export_openapi.py --check` up to date; `alembic check` without
  drift on a scratchpad database upgraded to the head, downgrade to R19 with identical
  DDL, upgrade rendered offline; on the front-end side, `npm run lint`,
  `tsc -p tsconfig.app.json` and `npm run typecheck:tests` clean, vitest
  tests of the contract, routes and references (`apiRoutes`, `routes`,
  `api-client`, `barrel`, `vtesReferences`, `vtesTransport`,
  `coreReferences`) green, 77 in 8 files; the full vitest suite was not
  rerun (only types changed on the client side);
  `check-docs-links.mjs` clean.
- **What remains for B1**: complete `services/inventories.py` (list with
  counters, creation with default pictogram and colour, uniqueness by
  `fold_text`, modification with the rules of “Unsorted”, deletion by
  pouring in one transaction, notes reconciled); the storage place as a
  **mandatory** parameter of each function of `services/stock.py` (A4), resolved and
  checked per account (404) from the query parameter or the `InventoryRef`
  ; `allocated_real` and `proxies_allocated` bounded to the decks that draw from
  the storage place (join on `deck`); `list_stock` filtered by `inventory_id`;
  the transfer (A5); removal of B1's 501 guards; `check-me` extended to
  “Unsorted” (A1's choice: the same command, rather than a neighbouring subcommand)
  ; account export (`inventory` and the storage place of each entry,
  `format_version` to be raised); census of the reads that sum the stock
  (A9).
- **At B2**: the four types in `services/sync.py`, resolution of the
  `InventoryRef` by `/sync` (`inventory_id_of` with `allow_client_ref=True`,
  then loading per account), `inventory_id` set in the journal and in
  `SyncResourceRef` for `stock.*`, `bundle.deposit`, `inventory.*` and
  `stock.transfer`, upsert by name of `inventory.create` (refusal of the name of
  “Unsorted”), `not_found` for a deleted storage place, removal of
  `refuse_inventories_until_b2`.
- **At C1**: remove the exclusion from `VtesOperation`, then everything that `tsc`
  then points out (overlay, references, labels), Dexie 9 and 10, per-row
  projection (A10).

### Delivered at B1 (2026-11-30)

Entrusted to the backend-fastapi agent on 2026-11-30, in parallel with C1.

- **Storage places** (`services/inventories.py`): list with its three
  counters, sorted “Unsorted”, then by kind, then by folded name;
  creation, modification and deletion according to A1, P5 and P6. A name that
  folds to « non range » is refused with 409, even if “Unsorted” is missing;
  on “Unsorted”, any field other than `notes` returns 409. Deletion
  (`delete_inventory`, relying on `pour_into_unsorted`) pours everything into
  “Unsorted” in a single commit, and moves to “Unsorted” the decks that drew
  from the storage place (none in Lot 14, useful in Lot 15). The resolvers
  `load`, `resolve_id`, `resolve_read_id` and `resolve_ref` (with
  `allow_client_ref`) serve the routes and will serve B2.
- **Stock per storage place** (`services/stock.py`): the storage place is a
  mandatory parameter, without a default, of `allocated_real`, `proxies_allocated`,
  `get_copy`, `create_copy`, `update_copy`, `delete_copy` and `deposit_bundle`,
  checked per account (404 with the same message as an unknown identifier);
  `list_stock` takes it as a mandatory keyword, `None` for all
  storage places. The allocations join `deck` on `deck.inventory_id`.
  “Unsorted” by default is only resolved in the routes.
- **Transfer**: `stock.transfer` returns the source (null if emptied) and the
  destination, in one commit; 409 beyond what is available at the source or
  the destination's ceiling, 422 for the same storage place compared after
  resolution. B2 will call it as is.
- **Guards**: those of B1 are removed with their test;
  `refuse_inventories_until_b2` and `not_yet_delivered` remain for `/sync`.
- **`check-me`** reports accounts without “Me” or without “Unsorted”, exits
  with code 1 if any remain, and `--fix` creates what is missing.
- **Account export**: `format_version` moves to 4, with `inventories` (without
  identifier) and the name of the storage place on each entry; `inventory` moves
  into `EXPORTED_TABLES`. The contract changes for the export and a few
  descriptions, still 77 operations on 48 paths; `openapi.json` and
  `schema.d.ts` are regenerated.
- **A9 census**: besides the stock functions above,
  `decks._check_allocation` passes the deck's storage place; `_deck_copy` and
  `_acquire` had it since A1; the export reads the storage place of each
  entry; the buffer printing of `catalog_import` counts the entries of all
  storage places, which is intended. The Atelier, the tab counters,
  “in N decks” and the statistics are computed on the client side: nothing on the back end.
- **Large deletion measured** on a file database, half of the rows
  with a counterpart: 300 rows in 129 ms, 1000 in 216 ms, 3000 in 724 ms. The
  plan's risk is lifted.
- **Docs**: `routes.md`, `contrat-api.md` (export in form 4) and
  `modele-donnees.md` describe the six operations as served.
- **Checks**: `ruff check` clean; full pytest rerun by
  the orchestrator after both steps, **3443 green and 2 `xfail`** (51 from
  `test_lot14_inventaires.py`, 12 guard tests removed from
  `test_lot14_contract.py`); back-end CRAP on 558 functions, worst 21
  (`admissible_final_decks`, unchanged), no regression;
  `export_openapi.py --check` up to date; documentation links clean.

Deviations from the plan:

- `services/sync.py` is touched minimally: the four calls of `_execute`
  pass `inventories.unsorted_id(...)`, without which they no longer
  compiled. B2 replaces them with the operation's reference;
- the quantity ceiling also applies to the deletion of a storage place: an
  overflow returns 409 and nothing moves;
- on reconciliation, a note identical to that of the destination is not
  copied again;
- **the export moves to form 4**, because the same card can now
  appear several times in it. **Accepted by the user on 2026-11-30.**

Still open after B1:

- `frontend/tests/e2e-real/support/lot12.ts` expected `format_version` at
  3: moved to 4 by the orchestrator on 2026-11-30, with the storage place of
  the entry and the `inventories` list; green in `real-backend`;
- B2, as “Delivered at A1” describes it, with in addition the replacement of the
  temporary `unsorted_id` of `_execute`; the test factories create
  “Unsorted” on demand, and a test that writes through the API must commit
  this creation first, otherwise SQLite returns “database is locked”.

### Delivered at C1 (2026-11-30)

Entrusted to the pwa-offline agent on 2026-11-30, in parallel with B1, on the
offline layer only: no screen, no `backend/`, no contract.

- **Types**: the exclusion of the four types is removed from `VtesOperation`;
  `describeOperation`, the overlay and the references handle them, with a
  reference kind `inventory` and an operation family `inventory`.
- **Dexie** (`offline/vtes/db.ts`): version 9 adds `inventories` and
  drops `stock`, version 10 recreates `stock` under the key
  `[inventoryId+cardId+languageCode+cardSetId]` and empties `decks`. `outbox`,
  `settled` and `refs` do not move. The upgrade test from 8 to 10 checks
  that a pending queue keeps its operations, their `operation_id` and their
  order, then that it replays without loss.
- **Refresh**: `refreshStock` reads `GET /inventaires` then
  `GET /stock` before any write, and replaces `inventories` and `stock` in
  a single transaction. There is no separate refresh of the
  storage places: a settled `inventory.delete` moves stock, and two
  transactions would leave for an instant entries in a vanished storage place.
  Against an API from before the lot (404 on `/inventaires`, entry without
  `inventory_id`), it fails without touching the mirror.
- **Overlay** (`overlayInventory.ts`, `overlayStock.ts`): an operation without a
  storage place targets “Unsorted”; a storage place created offline is read under
  `ref:<uuid>` before as after its verdict; creation is an upsert by
  name that refuses “Unsorted”; the transfer is a delta, the emptied source
  deleted and its note reconciled; deletion pours the content into
  “Unsorted” like the server; an operation that targets a storage place
  deleted earlier in the queue is ignored; the acquisition of a deck
  row goes into the deck's storage place. A write without a storage place does not write
  the field, so that the fingerprint of an operation from before the lot does not
  change.
- **Per-row projection** (`stockLines.ts`): `projectStockLines`, read by
  `readStockLines` and `useLocalStockLines`. A row carries the total owned and
  its zones: one per storage place (available, owned, notes, pending), one
  per deck that plays real copies (allocated). The sum of the zones equals the
  total. The computed zones go through `COMPUTED_ZONE_SOURCES`: the loans of
  Lot 14b will add a source there. `availableStock` reads the available count of the
  given storage place, failing that of the deck's, failing that of “Unsorted”.
- **Reads listed**: the Atelier counts rows and no longer
  entries; `CardPicker` totals all storage places; the addition from
  Search starts from the “Unsorted” copies; `useDeckStockAvailability`
  only offers the deck's storage place. `languages.ts` read the language at
  the old index of the `stock` key, fixed. The Collection stays on
  “Unsorted” until D1.
- **Sync corrections**: `CollectionFields` gains `inventory`
  (keep, put back on “Unsorted” or change) and `destination`;
  `stock.delete` and `stock.transfer` become correctable, so a
  `not_found` refusal on a deleted storage place is corrected to another.
- **Card type**: it is in `cardDetails` (`types`, sorted like the
  server), not in `cards`, which only carries the category. D1's filter depends on it,
  and the completeness of the local catalogue conditions it
  (`readCatalogState().complete`).
- **Checks**: lint, `tsc -p tsconfig.app.json` and
  `typecheck:tests` clean; vitest **2125 tests in 126 files**, all
  green; front-end CRAP on 4043 functions, worst 30.0 (three functions of
  `useOperationLabels.ts`, including the new `inventory`, since covered by
  a test of `sync.test.tsx`), no regression; no e2e.

Still open after C1:

- **Old shell against new API.** A device still on the
  previous shell, database at version 8, refreshes `GET /stock` under the old
  key: two entries of the same row in two storage places overwrite each other, and a
  tap on the stepper would write into “Unsorted” the quantity of another
  storage place. No simple server guard recognises the old client, and
  the user sees no other (2026-11-30): **risk accepted**, held in check
  by F's instruction, update all devices before creating a
  second storage place.
- **Temporary “Unsorted”**: as long as the mirror has not received it, its key
  is `id:0` (`PROVISIONAL_UNSORTED_KEY`); D2 disables the transfer from
  or to it in that case.
- **`CorrectionForm`** does not have a storage place selector yet: D2 adds it.
- **Emptying `decks` at version 10** was not necessary (`inventoryId`
  optional, read as “Unsorted”); the user keeps the emptying foreseen
  by A10 (2026-11-30).
- `docs/reference/sync.md` still says that the client excludes the four types
  “until C1”: fixed at B2.

### Delivered at B2 (2026-12-03)

Entrusted to the backend-fastapi agent on 2026-12-03, in parallel with D1.

- **The four types** (`services/sync.py`) call the B1 services as they
  are. For the CRAP score, `_execute` remains a `match`, `_stock_upsert` is
  extracted from it and the lot's types go through `_execute_inventory`.
- **Storage place of an operation**: resolved by `inventories.resolve_ref` with
  `allow_client_ref=True`, loaded per account; absent, it targets “Unsorted”,
  so that an operation from before the lot replays without change. The
  temporary `unsorted_id` of `_execute` are replaced.
- **`inventory.create`** is an upsert by folded name (pattern of
  `venue.create`): the `client_ref` is bound to the existing storage place, whose
  received kind, pictogram and colour are ignored; the name of
  “Unsorted” is refused as `conflict`. Two helpers shared with the route,
  `find_by_name` and `reserved_name_error`, in `services/inventories.py`.
- **Journal and verdict**: `inventory_id` for `stock.*`, `bundle.deposit` and
  `inventory.*`; for `stock.transfer`, kind `card_copy` and destination
  storage place.
- **Refusals**: `not_found` for a storage place deleted, unknown or of another
  account, and for an absent transfer source; `conflict` beyond what is
  available or the ceiling; `invalid` for the same storage place after
  resolution; `unresolved_client_ref` for a reference whose creation was
  not applied.
- **Guards removed**: `refuse_inventories_until_b2`, `not_yet_delivered` and
  their test.
- **Contract**: only the description of `POST /sync` changes; still 77
  operations on 48 paths, `openapi.json` and `schema.d.ts` regenerated.
- **Docs**: section “Lot 14” of `docs/reference/sync.md` rewritten, no
  more mention of the 501 in `contrat-api.md` and `routes.md`.
- **Tests**: `test_lot14_sync.py` (31); `test_sync_service.py` now expects
  the identifier of “Unsorted” in the verdict of a `stock.upsert`, and
  no longer `null` (intended deviation).
- **Checks**: `ruff check` clean; full pytest rerun by
  the orchestrator on the combined state of B2 and D1, **3467 green and 2
  `xfail`**; back-end CRAP on 560 functions, worst
  21 (`admissible_final_decks`, unchanged), no regression;
  `export_openapi.py --check` up to date; documentation links clean.

Still open after B2:

- **D2**: a refused storage place creation (reserved name) does not reserve its
  `client_ref`, and the following operations that refer to it are refused as
  `unresolved_client_ref`; the Sync screen must be able to correct them,
  with the storage place selector of `CorrectionForm`;
- **E**: an e2e against the real back end that replays creation, writing, transfer
  then deletion of a storage place in a single queue.

### Delivered at D1 (2026-12-03)

Entrusted to the frontend-react agent on 2026-12-03, in parallel with B2. Neither
`backend/`, nor the contract, nor `src/offline/` is touched.

- **Hues**: eight tokens `--color-inventory-<nom>` in `index.css`,
  `docs/design/nocturne/tokens.json` and the Nocturne README (rule « Teintes de
  rangement »); `neutral` yields `color-neutral-300` and `violet` the accent, without
  a token of its own. Contrast checked by a vitest test that reads `index.css`:
  minimum 4.7:1 (violet on `color-surface`), all above 4.5:1.
- **Symbols**: `InventorySymbol` (Phosphor pictogram and hue, `Record`
  exhaustive over the client's enums, so that an omission fails at type checking),
  `DeckSymbol` (`Cards`), French names in `components/inventoryLabels.ts`.
- **Collection in the “All” view**: the page reads `useLocalStockLines` and
  `useLocalInventories`, without any stock logic of its own. Each row carries the
  total, then one symbol per storage place and per deck; “Unsorted” has none.
  The detail (`ZoneSymbols`) opens on tap on the phone, on hover and
  keyboard focus on desktop. Sortable “Storage places” column on desktop.
- **Writing from a row**: the `+`, the `−` and in-place editing target
  the filtered storage place, otherwise “Unsorted”, omitted from the operation (the fingerprint
  stays that from before the lot, the temporary key `id:0` is never sent).
  The `−` is only disabled without a copy in that storage place: the server
  refuses a decrease below the allocations, as before the lot.
- **Filters**: storage place (“All”, each storage place, “In a deck”) in the
  sheet and in the address (`#/collection?rangement=<id>|ref:<uuid>|decks`);
  library card type read in `cardDetails.types`, disabled as long as
  the local catalogue is incomplete, hidden on the Crypt; removable chips of the
  active filters; number of the filtered storage place highlighted; empty
  state; a storage place deleted while it is filtered brings back to “All”.
- **“Storage places” sheet** (`InventoriesSheet.tsx`, `inventoriesModel.ts`),
  from the Collection bar and the filter sheet: “Unsorted” at the
  top (notes only), creation and modification (name checked as on the
  server, kind, grid of 32 pictograms in four groups, ten colours,
  notes; the pictogram follows the kind as long as the user has not
  chosen one), deletion in two confirmations. Everything goes through the queue.
- **Split for CRAP**: `StockPage` (42) and `StockForm` (34) exceeded
  the threshold; split into `useStockFilters`, `useStockCollection`,
  `useStockSheets`, `StockFilterRow`, `StockFilterSheet`, `ActiveFilterChips`
  and `stockChips.ts`.
- **Checks**: lint, `tsc -p tsconfig.app.json` and `typecheck:tests`
  clean, rerun by the orchestrator on the combined state of B2 and D1;
  vitest **2202 tests in 130 files**; front-end CRAP on 4184 functions, worst
  30.0 (the same three as at C1), no regression; `data-testid`
  census with no disappearance (975 in reference). No e2e run, no
  visual rendering: the new CSS (`:has`, popover, grids) is only exercised by
  jsdom. Rerun by the orchestrator on the combined state, while pytest
  was loading the machine, vitest had one failure: `decks.test.tsx`, « borne le
  nombre de proxies à convertir », green when its file is replayed alone
  (53 out of 53). It is a screen that D1 does not touch, with synchronous
  assertions right after clicks: a test unstable under load, to be hardened
  at E.

Deviations from the plan:

- the double confirmation fits in two successive screens of the same sheet;
- the empty state of a storage place offers “See the whole collection”, adding and
  transfer coming at D2;
- `StockForm` modifies the entry of the targeted storage place and announces it
  (`stock-form-scope`, “… out of 5 in total”) when the row has copies
  elsewhere; on desktop, without a filter, double-clicking such a row opens
  the sheet instead of editing in place a total that is not an entry;
- `stock-language-active` now carries all the active filter chips;
  `stock-total-copies` keeps its exact text, the scope label is outside the
  span.

Still open after D1:

- **D2**: sheet of a row (quantity and note per storage place, decks
  read-only), transfer, “Storage place” field of creation, adding a product and
  Search, selector of `CorrectionForm`; the `stock-form-scope`
  hint then disappears;
- **E**: e2e at both widths, visual check of the new CSS, new
  reference of the `data-testid` census.

### Delivered at D2 (2026-12-03)

Entrusted to the frontend-react agent on 2026-12-03, after commit `32e4956` (B2
and D1). Neither `backend/`, nor the contract, nor `src/offline/` is touched. Two
requirements of the user were added during the step.

- **Sheet of a row** (`StockLineSheet.tsx`, `StockFormParts.tsx`,
  `stockLineSheetModel.ts`): one block per storage place that contains the card
  (symbol, quantity, notes, available, “Move…”, confirmed “Remove”), the
  decks that play it read-only with a link, and “Add to another
  storage place”. One `stock.upsert` per modified block, nothing without a change. A
  decrease below what the decks play is refused before the queue, and
  “Remove” is disabled as long as a deck draws from the storage place.
  `StockForm` now only creates; `stock-form-scope` disappears. The
  desktop double-click on a spread-out row opens the sheet of the row;
  the `+` and the `−` keep D1's rule.
- **Transfer** (`StockTransferForm.tsx`): a single `stock.transfer`
  operation, destination among all the other storage places (`ref:`
  included), quantity bounded by what is available at the source with the reminder of what
  the decks keep. Transfer from or to “Unsorted” disabled as long as
  its key is `PROVISIONAL_UNSORTED_KEY`.
- **The sheet stays open (requirement of the user, 2026-12-03)**: after
  a transfer or an “Add to another storage place”, as long as the row
  keeps at least one copy in “Unsorted”, the sheet stays open
  on the up-to-date row to file the rest; it closes when “Unsorted”
  is empty. Whatever the source of the transfer. A plain “Save”
  still closes the sheet.
- **“Storage place” field** (`InventoryField.tsx`, `useInventoryChoice.ts`) in
  creation, adding a product and addition from Search: “Unsorted” by
  default (omitted from the operation), or the filtered storage place. In Search, hidden
  as long as the account only has “Unsorted”, and only for “Collection”:
  “Both” acquires into the deck's storage place.
- **Empty state of a filtered storage place**: “Add a card” (storage place
  pre-filled), “Move cards here” (lifts the filter, banner
  `stock-move-hint`, storage place preselected as destination) and “See
  the whole collection”.
- **Sync screen** (`InventoryCorrectionFields.tsx`,
  `inventoryCorrection.ts`): storage place selector (keep, “Unsorted” or
  another; origin and destination for a transfer), which corrects a
  `not_found` on a deleted storage place and an `unresolved_client_ref`. An
  `inventory.create` refused for a reserved name is corrected by renaming it.
  `NameField` is extracted from `CorrectionForm`.
- **Grids with full rows (requirement of the user, 2026-12-03)**:
  the 32 pictograms form a single grid of 8 columns, 4 full
  rows at both widths, cells stretched and square; the 10 colours, 5
  columns over 2 rows. A test checks that each closed list is a
  multiple of its number of columns.
- **Unstable test**: `decks.test.tsx` (« borne le nombre de proxies à
  convertir ») re-reads its buttons and runs its assertions through `waitFor`, without
  changing what it checks.
- **Checks**: lint, `tsc -p tsconfig.app.json` and `typecheck:tests`
  clean, rerun by the orchestrator; vitest **2236 tests in 133
  files**; front-end CRAP on 4261 functions, worst 30.0 (the same three),
  no regression, `StockForm` out of the hot spots; census with no
  disappearance (975 in reference), about thirty new identifiers.
  Selectors of the e2e of the Collection, Search, adding a product and
  Sync re-read, none broken; no e2e run, no visual rendering.

Deviations from the plan:

- the labels of the four pictogram groups are no longer rendered: they would
  leave incomplete rows. The order of A1 is kept, and
  `ICON_GROUPS` stays in the model;
- on the phone, a pictogram cell is about 42 px, not 44: no
  divisor of 32 fits 44 px on 350 usable px (4 columns would give
  83 px). To be judged by eye at E.

Still open after D2, for E:

- e2e at both widths: sheet of a row, transfer, deck symbol,
  sheet that stays open, deletion of a full binder; e2e of replay
  of a complete queue (creation, writing, transfer, deletion) against the
  real back end;
- visual check of the new CSS: 8-column grid on the phone, storage place
  blocks, move banner, detail popover;
- new reference of the `data-testid` census.

### Delivered at E (2026-12-03)

Entrusted to the qa-tests agent on 2026-12-03, on D2's uncommitted tree. Neither
the contract, nor the model, nor staging is touched.

- **Authorisation matrix** (`test_lot6_authorization_matrix.py`, 3 tests):
  the storage place of another account returns 404 with the message of an unknown
  identifier, on the six operations, as `inventory_id` parameter, as
  `InventoryRef` and as source or destination of a transfer; the list and the
  stock of an account never show another's storage places; five
  `/sync` operations towards another account's storage place return `not_found`
  without effect. For the rest, “Expected tests” is covered, on the back-end side as
  on the vitest side, with no test to add.
- **e2e against the real back end, at both widths** (`e2e-real/support/lot14.ts`,
  `lot14-inventaires.spec.ts` in `e2e-real/` and `e2e-desktop-real/`, five
  scenarios per width): offline journey (binder created with its
  symbol, filing through the sheet, symbols and detail, filter through the
  sheet and through the address, `ref:` then identifier, three transfers where the
  sheet stays open then closes when “Unsorted” is empty, deck
  symbol, queue of eight operations replayed without refusal); complete queue creation,
  writing by `ref:`, transfer, deletion; deletion of a full binder
  in two confirmations, empty state and “Move cards here” banner;
  operations from before the lot (`stock.upsert`, `bundle.deposit`, `stock.delete`
  without a storage place) applied to “Unsorted”; correction to another
  storage place of an operation refused as `not_found`.
- **Existing e2e repaired**: `offline-db-schema.spec.ts`, `support/search.ts`
  and `chercher-filtres.spec.ts` at both widths still expected the
  Dexie version from before C1 (80 instead of 100) and the old `stock` key.
- **Screenshots** (`frontend/tests/visual-baseline/lot14-e.spec.ts`): 18 per
  width in `docs/qa-baselines/lot14-e/`, with `mesures.json`. Grids
  measured: 32 pictograms in 8 × 4 and 10 colours in 5 × 2 at both
  widths, pictogram cells of 40.5 px on the phone.
- **CSS fixed** (`index.css`): on the phone, the floating pill
  “Add a card” went in front of every sheet of the Collection (a defect
  already present in v1.2.2, but which blocked “New storage place”), hidden
  when a sheet is open; spacing of the Sync correction
  in a sheet, of the storage places' “Edit” and “Delete” buttons
  on desktop, and alignment of the move banner.
- **Checks**: pytest **3470 green and 2 `xfail`**, `ruff check`
  clean; vitest **2236 in 133 files**; lint and both type
  checks clean (rerun by the orchestrator); `npm run test:e2e`, **122
  tests** (9 `chromium`, 62 `real-backend`, 4 `desktop`, 47
  `desktop-real-backend`): first run at 116 green, the 3 Dexie version
  failures fixed, the other 3 due to Windows (`EPERM` when cleaning up
  the disposable database, crash of a Chromium worker), then green on replay; back-end
  CRAP 560 functions, worst 21, front end 4261 functions, worst 30.0 (three
  functions predating the lot), no regression, references unchanged;
  census with no disappearance, new reference
  `docs/qa-baselines/testids-lot14-cloture.txt` (1050 identifiers, 75
  more); documentation links clean.

Defects noted at E, fixed on 2026-12-04 at the user's request
(frontend-react agent, screenshots of `docs/qa-baselines/lot14-e/` regenerated):

- **empty state of a filtered storage place**: the floating pill is hidden when
  a filtered storage place has no row, as for an empty Collection;
  “Add a product”, which it carried, moves into the empty state
  (`stock-empty-deposit`). The text says “This storage place is empty.” without a
  search or content filter, otherwise it speaks of the search or the
  filters (`isContentFiltered` of `useStockCollection`);
- **symbol detail**: on the phone, the pill is hidden as long as a
  detail is open and the detail scrolls into view; on desktop, the
  “Unsorted” row reserves the space for the symbol;
- **refusal on a deleted storage place**: “in the deleted storage place”, or its
  name when the queue keeps it (creation or latest rename,
  `features/sync/inventoryNames.ts`, read-only on `db.refs`). Deleted
  from another device, the name is known nowhere on the client side;
- **sheet of a row**: overline “In my collection”, hint “For another
  language or another set, add a new row.”;
- **pictogram cells**: on the phone, the grid overflows by 14 px into the
  sheet margin on each side; cells of **44 × 44 px**, still in
  8 × 4.

Checks after the fix: lint, two type checks, census
(1051 identifiers, `stock-empty-deposit` added, no disappearance) and documentation
links clean, rerun by the orchestrator on the final state;
vitest **2249 in 134 files**; front-end CRAP without regression; `npm run
test:e2e` at 122 tests (two Windows mishaps replayed), then both lot14 specs
replayed on the final build, 10 green.

Still open for F:

- replay the five scenarios on staging, especially the queue entered
  offline before the service worker update, then the trial of R20 on a
  production copy;
- an e2e run is only green with 122 tests; `EPERM` at cleanup and crash
  of a Chromium worker are Windows mishaps, to be replayed;
- closing figures for CLAUDE.md: pytest 3470 and 2 `xfail`, vitest 2249
  in 134, e2e 122 (9, 62, 4, 47), census 1051
  (`testids-lot14-cloture.txt`).

## Expected tests

- **Back end**: creation of “Unsorted” at registration and by
  `manage_accounts.py`; uniqueness of the name, a single “Unsorted”, neither renamable
  nor deletable; pictogram and colour outside the list refused; accounting
  per storage place (an entry of a binder does not serve a deck, a decrease below
  the allocations refused in “Unsorted” only); transfer bounded by
  what is available, emptied source deleted and note reconciled, destination
  created; deletion of a full storage place, content added into
  “Unsorted” under the same key; `deck` set to “Unsorted” by all
  creation paths; replay of a `stock.upsert`, `stock.delete` and
  `bundle.deposit` operation from before the lot, without a storage place; operation towards a
  deleted storage place refused as `not_found`; `inventory.create` bound by
  name; `client_ref` refused online; authorisation matrix extended;
  account export; R20 on upgrade, conversion of a populated database, downgrade
  accepted then refused.
- **Front end**: Dexie upgrade from 8 to 10 with a pending queue, without loss;
  old operation of the queue read on “Unsorted” by the overlay;
  per-row projection (total, available per storage place, allocated per deck, the
  sum equal to the total); overlay of the transfer and of the deletion of a
  storage place; filters by storage place and by type; double confirmation before
  deletion; default storage place of the three creation paths.
- **e2e against the real back end**, at both widths: create a binder
  offline with its symbol, add cards to it, read the symbols on the
  row in the “All” view, move a card to “Unsorted”, add it to a
  deck and see the deck symbol, come back online and replay; delete a
  full binder and find its cards again in “Unsorted”.

## Release (F)

This is the first revision that converts production data. The acceptance
plan and the detailed checklist are in [recette.md](recette.md)
(2026-12-04: all acceptance testing local or on staging, never in
production). In order:

1. **Staging** (`gurchon-staging.spigushe.com`): deployment, R20, then the
   complete write scenario (create a binder, transfer, delete a
   full storage place), and a queue entered offline before the service
   worker update, replayed afterwards;
2. **Trial on a production copy**: `compare_db.py backup`, then
   `snapshot` before and after `upgrade head` on the copy, and reconciliation of the
   entries (same account, same card, same language, same set, same
   quantity, storage place “Unsorted”), of the decks, of their rows and of the
   availabilities. No discrepancy allowed;
3. **Production**: dated backup, deployment, `upgrade head`, read-only
   records only, as the release rule requires
   (CLAUDE.md §11); real entries are the user's;
4. **Phone**: IndexedDB database upgraded to version 10, pending queue
   replayed without loss (non-regression criterion of §3 of CLAUDE.md);
5. **Release v2.0.0**, tag and versions in agreement, CHANGELOG, closing of
   issue #48, `decisions.md` of the lot and header of CLAUDE.md.

## Risks and points of attention

- **The conversion of real data.** Trial on a copy, dated
  backup, row-by-row reconciliation. The downgrade refused as soon as a second
  storage place exists makes rollback impossible once use
  has started: the pre-release backup is the only way
  back.
- **A pending queue on a phone.** Covered by the optional
  references (A7). To be checked on staging then on the user's
  phone, with an operation entered offline before the update.
- **A device left on the old shell** after the server
  update: its `stock.*` without a storage place go to “Unsorted”, but its
  mirror does not know `inventory_id`. The `prompt` mode of the service worker
  (Lot 12) waits for the queue before reloading; to check that the
  refresh of an old shell against a new API fails
  cleanly rather than writing a wrong mirror.
- **The grouped row of the Collection** (P3) shifts the granularity of
  the screen: the row is no longer a stock entry. Sorting, tab
  counters, search, the `+` of the table and the `data-testid` of
  `StockList.tsx` must be reworked accordingly; the `data-testid`
  census will tell what disappears, to be justified.
- **Scattered stock reads.** Census at B1 on the back-end side, at C1 on the front-end
  side (availability projection, deck hooks, Atelier).
- **A deletion that pours a lot.** Deleting a binder of several
  hundred rows is a single operation, but a transaction of
  several hundred writes; to be measured at B1 on a set of that
  size.
- **CRAP score.** `services/stock.py`, the overlay, the per-row projection and
  the sheet of a row grow; split rather than add an
  entry to the references (CLAUDE.md §10).
- **Lots 14b and 15 in sight.** Nothing in this lot must close the door to
  the loan displayed as a computed zone (14b) or to the change of a deck's
  storage place (15): `deck.inventory_id` exists, the stock functions take the
  storage place, the per-row projection accepts computed zones other than the
  decks.

## Lot completion criterion

Issue #48 closes when an account can create a binder, a box or a
drawer with its symbol, fill it by hand or by transfer, read its
Collection in the “All” view with the symbols of its storage places and its
decks, filter it by storage place and by type, delete a full storage place without
losing a card, all offline, on mobile and desktop; when
production is migrated without discrepancy on its data and a pending queue
has replayed on a phone; when back end, front end, e2e and CRAP are green, the
`data-testid` census without unjustified disappearance; and when
v2.0.0 is published, with the decisions recorded in the `decisions.md` of the
lot, to be created next to this plan.
