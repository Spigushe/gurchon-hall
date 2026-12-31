# Lot 4, inventory by printing: implementation plan

> Status: closed, Lot 4 delivered
> Lot: 4, Inventory by printing
> See also: [04b-acquisition-depuis-deck.md](04b-acquisition-depuis-deck.md)

Lot entry brief, written before any implementation, on the same principle
as `docs/lots/03-sync/brief.md` and `docs/lots/05-design-mobile/plan.md`: it sets down what
was settled before writing code, breaks down the work, says which agent carries
it with which skills, and lists what can break. It replaces neither
`docs/roadmap.md` (the scope) nor the architect's contract brief (the detail
of the schemas).

## Scope

The lot does two things, which CLAUDE.md has already recorded in the text but not
in the code:

1. `proxy_allowed` moves from the collection to the deck. The current code still carries it
   on `card_copy` (`app/models/collection.py`, `app/services/stock.py`,
   `CardCopyCreate`, `StockRow.proxyAllowed` on the Dexie side). CLAUDE.md § 5 and `docs/lots/04-inventaire/decisions.md`
   now describe it as a property of the deck, chosen according to the targeted
   tournament. This is a change of semantics as much as of schema: the 409 refusals
   no longer bear on the stock entry but on the deck.
2. The identity of a stock entry becomes card × language × set.
   Today `card_copy` is keyed on (card, language), and `deck_card` points to
   this key. Two French copies of *Govern the Unaligned* from two
   sets merge together. The dimension must go through the model, the contract,
   the `/sync` queue, the IndexedDB mirror and the UI.

What the lot does not do: no accounts (Lot 6), no games or
tournaments (Lot 7), no design pass (Lot 5). The legality of a deck does not change
rules: it bears on the card, not on the printing.

Starting state, recorded on `backend/vtes.db` on 2026-09-24:

- 51 sets, 4149 cards, 113 products;
- **every card has at least one printing** (1386 have only one), and
  every set carries at least one printing;
- each `precon` occurrence of a product designates a printing of
  that product's set (no exception): adding a product therefore knows
  without ambiguity under which printing to store each card;
- **no stock entry, no deck**, and no operation pending in
  the offline queue.

## Settled decisions

Validated by the user on 2026-09-24, to be recorded by the contract architect
in its brief then by the orchestrator in `docs/lots/04-inventaire/decisions.md` at close.

**D1: The set widens the primary key.** `card_copy` has as PK
(`card_id`, `language_code`, `card_set_id`); `deck_card` and
`deleted_deck_card` take the same column into their PK, and the composite FK
from `deck_card` to `card_copy` goes to three columns. No technical key:
the offline client designates an entry by values it knows, and the
paths stay readable (`/stock/{card_id}/{language_code}/{card_set_id}`).

**D2: Every entry points to a real printing of the catalogue.** No card
in the catalogue is without an edition, so no “unknown” pseudo-set on the
entry side. `card_copy` carries a **composite FK to `card_printing` (`card_id`,
`card_set_id`)**, which already has its uniqueness constraint: the database itself refuses
a copy in a set where the card was not printed. A
copy whose set is unknown is stored under a plausible printing,
corrected later if needed. Three rules complete the decision.

*D2a: A card played as a proxy comes in under its latest version.* When an
unowned card enters the collection to be played as a proxy (entry with 0
copies, `docs/lots/00-02-socle/decisions.md` (decision 2)), it takes the most recent printing of the card.
Definition, checked against the catalogue on 2026-09-24:

1. date of a printing = the most recent `released_on` of its occurrences,
   failing that the `release_date` of the set. The only two sets without a
   date (Promo, 1162 printings, and POD) all have dated occurrences:
   no card is without a date;
2. at equal date, a dated set (commercial product) comes before a
   set without a date (Promo, POD);
3. then the set abbreviation, in alphabetical order: a rule that is stable
   from one database to another, unlike the identifier.

Only four cards get past rule 1: *Ashur Tablets* and
*Emerald Legionnaire* (Promo and POD on 2024-01-01, broken by alphabetical
order: POD), *Carlton Van Wyk* and *The Unmasking* (SP and Ant1 on
2019-02-16: Ant1). The placeholder set (D2b) only counts if it is the only one.

The calculation is made **only once, on the server side**: `GET /cartes` exposes
`latest_card_set_id` for each card, and the local mirror stores it.
Recalculating it in TypeScript would run the risk of a gap between the online
calculation and the offline calculation, the one Lot 3 had to close for
`fold_text`. It is a default value applied by the UI (and, later, by
the VDB import of Lot 9), not a database constraint: an entry with 0 copies
may exist under another printing (cards sold on, for example). A later
reprint does not move existing entries.

*D2b: A card without a set at import receives a placeholder set.* If
krcg publishes a card without any printing, the import attaches it to a
placeholder set that it creates as needed (a single one for the whole catalogue, with
a marker in `card_set`, for example `is_placeholder`), with a
placeholder printing for that card. The card therefore stays enterable. Nothing of
the sort exists today; if the case arises, the user checks then
corrects the source by a PR on krcg.

*D2c: The import reports these cards in its return value.* `ImportReport`
(`app/services/catalog_import.py`) gains the list of cards placed under
the placeholder set (VEKN identifier and name). The script
(`scripts/import_catalog.py`) displays it separately, as a warning on standard
error, without making the import fail. It also accepts `--json`, so that a
run triggered without a human at the console (the deployed server, see Lot 11)
can read the report back. On replay, once krcg is corrected, the real
printing is added: the placeholder printing is removed if no stock entry uses
it, and kept otherwise, with the card flagged “to be reassigned”. This is the
only deletion the import allows itself (`docs/lots/04-inventaire/decisions.md`: it deletes nothing
else), limited to what it manufactured itself.

**D3: No data conversion.** Apart from the catalogue, the database is empty. The
migrations convert nothing: they check that `card_copy`, `deck_card`
and `deleted_deck_card` are empty and stop with an explicit message
otherwise, rather than carrying conversion code that would never be run. The
`downgrade` follows the same rule. This is a pilot choice, not a model to
reproduce on Barrin, where there will be data to carry over.

**D4: No compatibility with the old queue.** No operation is waiting
in the queue, and the application has only one user. `card_set_id` is therefore
**mandatory** in all writes and in the `/sync` operations, and
`proxy_allowed` simply disappears from `CardCopyCreate` and `CardCopyUpdate`.
A safeguard on the client side nonetheless: on the Dexie version upgrade, if the queue
still contains operations, they are not rewritten (changing the body
would change the fingerprint and turn a replay into a collision); they
will go out and be refused with 422, isolated by the bisection. What matters
for Barrin is to be written in `frontend/src/offline/README.md`: a contract
change that makes a new field mandatory must, on a database in service,
declare it optional for as long as it takes to empty the queues, because the fingerprint
(`schemas/sync.py`, `fingerprint`, with `exclude_unset=True`) only takes into account
the fields sent.

**D6: The source remains krcg, with its breakdown into sets.** The
vtescsv repository (GiottoVerducci, from which krcg derives) was evaluated on 2026-09-24 as
a replacement source. It breaks the promos down more finely (75
`Promo-AAAAMMJJ` sets, dated and named, where krcg has only one `Promo` set
without a date) but groups the reissues (KoTR, HttBR, Ant1, PP1 to PP3) into
their original set, and it has neither translations, nor `legal_from`, nor product
names, with 24 malformed promo codes. The import therefore stays on krcg, with no
second source, and takes its sets as they are published.

Accepted limit: the 26 cards that have several distinct promos (three for
*The Capuchin*, for example) have only one `Promo` printing, and their
promo copies merge in stock. The dates of these promos remain
known through the printing occurrences; a later breakdown could use
them without changing source. To be recorded in `docs/lots/04-inventaire/decisions.md` with the limits of the lot.
Outside the lot, `vteslibmeta.csv` structures the prerequisites of Library cards (379
cards), which krcg does not expose: it is the only lead that would one day justify
importing vtescsv as a complement.

**D5: The local catalogue knows the printings.** To offer a
set offline, a `GET /extensions` route is needed (read-only, list
of `card_set`) and, in the results of `GET /cartes`, the set
identifiers of each card. The contract goes from 23 to 24 operations.

## Breakdown into ordered steps

Two passes, as in Lot 2, to keep each migration readable: pass A
moves the proxy (small, with no key change), pass B adds
the set. Each pass has its Alembic revision.

| # | Step | Agent | Skills | Main files | Depends on |
| --- | --- | --- | --- | --- | --- |
| A1 | Proxy: model, migration, schemas, contract | architecte-contrat | `modele-donnees`, `migrations-alembic`, `contrat-openapi`, `regles-vtes` | `models/collection.py`, new revision, `schemas/collection.py`, `contracts/openapi.json` | — |
| A2 | Proxy: services, routes, `/sync` | backend-fastapi | `fastapi-endpoint`, `regles-vtes`, `tests-backend` | `services/stock.py`, `services/decks.py`, `services/sync.py` | A1 |
| B1 | Set: model, migration, schemas, contract, brief | architecte-contrat | `modele-donnees`, `migrations-alembic`, `contrat-openapi`, `regles-vtes` | `models/collection.py`, new revision, `schemas/collection.py`, `schemas/sync.py`, `schemas/catalog.py`, `docs/lots/03-sync/brief.md` | A1 |
| B2 | Set: services, routes, import | backend-fastapi | `fastapi-endpoint`, `contrat-openapi`, `regles-vtes`, `tests-backend` | `services/stock.py`, `services/decks.py`, `services/catalog.py`, `services/catalog_import.py`, `services/sync.py`, `routers/stock.py`, `routers/decks.py`, `routers/catalog.py` | B1 |
| C | TS client regenerated | frontend-react | `contrat-openapi` | `frontend/src/api-client/schema.d.ts` | A1, B1 |
| D | Offline layer | pwa-offline | `pwa-offline`, `react-feature` | `offline/vtes/db.ts`, `operations.ts`, `overlay.ts`, `refresh.ts`, `reads.ts`, `types.ts`, `offline/README.md` | C |
| E | Collection and deck UI | frontend-react | `react-feature`, `contrat-openapi`, `tests-frontend` | `features/stock/*`, `features/decks/*`, `features/sync/CorrectionForm.tsx`, `useOperationLabels.ts` | D |
| F | Tests and lot validation | qa-tests | `tests-backend`, `tests-frontend`, `pwa-offline`, `regles-vtes` | `backend/tests/`, `frontend/tests/` | A2 to E |
| G | Close: CLAUDE.md § 6, § 7, `docs/lots/04-inventaire/decisions.md`, `docs/roadmap.md` | orchestrateur | `orchestration`, `ecriture-naturelle` | `CLAUDE.md` | F |

The orchestrator steers the whole (`orchestration` skill): it delegates each
step, reviews the integration between layers at the end of A2, B2 and E, and
writes no business code.

Parallelism: once B1 is delivered (contract frozen and exported), B2 on the backend and C
then D on the frontend move forward at the same time, since the frontend depends only on the
generated types. QA does not wait for F to start: it writes the migration
tests from A1 and B1, and the service tests as A2 and B2 progress.

### A1: Proxy at deck level (contract architect)

- `deck.proxy_allowed` boolean, default `false`; `card_copy.proxy_allowed`
  removed. Migration without conversion (D3).
- `DeckCreate`, `DeckUpdate`, `DeckRead` gain `proxy_allowed`;
  `CardCopyRead`, `CardCopyCreate` and `CardCopyUpdate` lose it (D4).
- An entry with 0 copies owned remains valid: this is always how a
  card played only as a proxy enters a deck (`docs/lots/00-02-socle/decisions.md` (decision 2)).

### A2: Proxy rules (backend-fastapi)

- 409 refusals moved: “proxy not allowed by the deck” on adding or
  changing a line; “disabling proxies on a deck that uses
  some” on the deck `PATCH`. The refusal “forbidding proxies on a stock
  entry in use” disappears.
- `/sync`: `deck.create` and `deck.update` carry the field; the refusal
  reasons follow, without a new error code.

### B1: Set in the model and the contract (contract architect)

- `card_copy`: `card_set_id` in the PK, composite FK to `card_printing`
  (`card_id`, `card_set_id`) in addition to the FK to `language` (D1, D2).
- `deck_card`: `card_set_id` in the PK, composite FK to `card_copy` with three
  columns, index `ix_deck_card_card_id_language_code` extended to the set.
- `deleted_deck_card`: `card_set_id` in the PK, FK to `card_set` (not to
  `card_copy`: a frozen decklist reserves nothing, as today).
- Migration in batch mode, without conversion (D3).
- Contract: `card_set_id` mandatory on read and on write everywhere
  `language_code` appears (`CardCopyRead`, `CardCopyCreate`, `DeckCardRead`,
  `DeckCardCreate`, `stock.delete` and `deck_card.delete` operations); paths
  `/stock/{card_id}/{language_code}/{card_set_id}` and
  `/decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}`;
  `card_set_id` filter on `GET /stock`; `GET /extensions` (with the placeholder
  set marker) and, in `GET /cartes`, the sets of each card and
  `latest_card_set_id` (D2a, D5). `BundleDeposit` does not change: the set
  comes from the product.
- `card_set` gains its placeholder set marker (D2b); the migration sets it
  to `false` on the 51 existing sets.
- An entry outside any printing is a readable refusal, not an integrity error:
  the service checks the printing before writing and returns a 404 (or
  `not_found` through `/sync`), as for an unknown language. The FK remains the
  last safety net.
- `docs/lots/03-sync/brief.md` updated in the same step; contract export
  (`backend/scripts/export_openapi.py`), the `--check` safeguard must pass.

### B2: Services and import (backend-fastapi)

- `services/stock.py`: `allocated_real` and `proxies_allocated` per card ×
  language × set; `deposit_bundle` writes each card under
  `bundle.card_set_id`.
- `services/decks.py`: a deck line designates a precise entry; soft
  deletion copies the set into `deleted_deck_card`.
- Legality: the counts add up the lines of the same card across all
  its printings, and `banned_cards` / `not_yet_legal_cards` are deduplicated
  by card. The pure functions of `vtes_rules.py` do not change; it is their
  call that aggregates.
- krcg import: the upsert must keep the identifier of each `card_set` and of
  each `card_printing` from one replay to the next, since stock now
  references them. It already deletes nothing (`docs/lots/04-inventaire/decisions.md`); a test must freeze this.
- krcg import, placeholder set (D2b, D2c): creation as needed, enriched
  report, `--json` output of the script, removal of the placeholder printing on replay
  when it is no longer useful. The test fixture gains a card without
  a printing, to exercise the case that does not exist in the real source.
- Calculation of the latest version (D2a): a function of the catalogue service,
  written once and exposed by `GET /cartes`.
- `q` search of `/stock` unchanged in its normalisation (`fold_text`).

### C, D, E: Frontend side

- **C**: `npm run generate:client`, then fix the type errors that
  follow. No type rewritten by hand.
- **D** (pwa-offline): version 3 of the Dexie database. Compound keys
  `[cardId+languageCode+cardSetId]` for `stock`,
  `[deckId+cardId+languageCode+cardSetId]` for `deckCards`; new mirror
  `cardSets`; `CardRow` carries the list of its sets. The mirrors are
  snapshots of the server: the version upgrade empties them and the next
  refresh reloads them. The queue (`outbox`) and `settled` are not
  rewritten (D4). `proxyAllowed` moves from `StockRow` to `DeckRow`. The generic
  core `core/` stays without dependency on the domain: nothing from this lot must enter
  it. The package README receives the D4 note for Barrin.
- **E** (frontend-react): choice of the set in `StockForm` among the
  printings of the card (preselected when there is only one, which applies
  to a third of the catalogue); adding an unowned card as a proxy
  under `latest_card_set_id`, without asking the user (D2a); display
  of the set in `StockList`
  and `DeckComposition`, choice of a precise entry in `AddDeckCardForm`,
  “proxies allowed” checkbox at deck creation and editing, operation labels
  and correction form updated. Everything goes through
  `useVtesOffline().actions`.

### F: Tests (qa-tests)

On the backend, in addition to adapting the existing suites:

- migrations A and B upgraded then downgraded on an empty database; explicit stop on a
  non-empty database (D3); clean `foreign_key_check`;
- two entries of the same card and language in two sets: stock,
  allocations and refusals counted separately;
- entry refused in a set where the card is not printed, online and
  through `/sync`;
- adding a product: each card stored under the product's set;
- proxy: addition refused on a deck without permission, disabling refused on
  a deck that plays some, online and through `/sync`;
- legality of a deck in which a banned card appears in two printings: a single
  report;
- import replayed: set and printing identifiers unchanged;
- latest version (D2a): the three rules, including the four real ties
  (*Ashur Tablets*, *Emerald Legionnaire*, *Carlton Van Wyk*, *The Unmasking*);
- placeholder set (D2b, D2c): card without a printing imported and reported,
  `--json` report, then replay with the real printing, placeholder removed if
  unused and kept if a stock entry uses it.

On the frontend: vitest on the overlay and the Dexie keys (two printings of the same
card and language, version upgrade 2 → 3), and an `e2e-real` scenario that enters
two printings of the same card offline, places them in a deck, then
replays.

### Role of devops-deploiement

None, unless CI breaks: the commands (`scripts/run.ps1`, `run.sh`) and the
workflow do not change. If Playwright's `real-backend` project sets up its
ephemeral database with a fixed command, QA flags it and devops adapts it
(`ci-cd-deploiement` skill).

## Risks and points of attention

**Batch mode and composite primary keys.** Changing the PK of
`card_copy` recreates the table, and `deck_card` references it. `migrations/env.py`
already turns off `PRAGMA foreign_keys` during a migration then checks
`foreign_key_check`. The tables being empty (D3), the loss risk of Lot 2
(`deck_card` emptied by cascade) does not materialise here, but the order of
recreation must stay correct for the migration tests.

**Two more revisions that cannot be replayed offline.** Batch mode
requires a real database, as for the Lot 2 pass 2 migrations: `upgrade
head --sql` will fail on these revisions. Either the existing `xfail` covers the
range, or a new one is needed; to be documented in `docs/lots/04-inventaire/decisions.md`, not discovered in CI.

**The development database.** It is still at `5dc50e3c1701`. Before the lot's
manual tests: check `DATABASE_URL`, then `uv run alembic upgrade head`.

**Catalogue identifiers become references.** Until now, nothing
outside the catalogue pointed to `card_set` or `card_printing`. An import that
recreated a set (abbreviation renamed at krcg, for example)
would break stock entries. The B2 replay test covers the nominal case;
renaming on the krcg side remains a limit to write in `docs/lots/04-inventaire/decisions.md`.

**The race between a `/sync` batch and an online write** remains open
(`docs/lots/03-sync/decisions.md`). The lot does not close it; the `xfail(strict=True)` test of
`test_sync_online_race.py` only has to be adapted to the new key, without
changing its verdict.

**The design handoff** (`docs/lots/05-design-mobile/handoff/MOBILE.md`) does not know
about the set: the “Edit an entry” screen only has the language chip. Lot
4 makes do with a functional field in the current UI; Lot 5 will have to
integrate the set into the design, and `docs/lots/05-design-mobile/plan.md` mentions it.

**Barrin.** Nothing in this lot touches `offline/core/` or `offline/react/`. If a
change there seems necessary (Dexie version upgrade, for example), it is
because it must be generic: the orchestrator reviews it on that basis.

## Lot completion criterion

- `uv run pytest` green (starting baseline: 1488 tests, 2 `xfail`), `uv run ruff
  check .` clean, exported contract identical (`--check`);
- `npm run lint`, `npm run test`, `npm run test:e2e` green, including the
  existing `e2e-real` scenarios and the new two-printing scenario;
- `uv run alembic upgrade head` run on `backend/vtes.db`, then
  `import_catalog.py` replayed with no duplicate and no change of set
  or printing identifier, and with no card reported under the placeholder
  set;
- CLAUDE.md up to date: 24 operations, new revisions, D1 to D6 in `docs/lots/04-inventaire/decisions.md`,
  Lot 4 marked delivered in `docs/roadmap.md`.
