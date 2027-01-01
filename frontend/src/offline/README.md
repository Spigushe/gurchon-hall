# Offline layer

This directory holds everything that lets the app be used without a network: an
IndexedDB database, a queue of writes, the replay of that queue to
`POST /sync`, a local search and the React hooks that expose the state. It is
written to be copied into barrins-project; only the `vtes/` directory is specific to
this repository.

> Since 2026-11-17, no porting is planned: gurchon-hall and
> barrins-project are decoupled (CLAUDE.md §1) and Lot 10 is dropped. The
> separation between `core/`, `react/` and `vtes/` remains as a code organisation.
> The sections "For Barrin" and the notes addressed to Barrin describe
> the original intention; their technical content (version upgrade on a database
> in service, details store) still holds for gurchon.

The server-side contract is described in `docs/reference/sync.md`. This file
does not repeat it: it says how the client layer upholds it.

## Organisation

```text
offline/
├─ core/            generic: queue, replay engine, text folding, base database
├─ react/           generic: provider and hooks (queue state, connectivity)
├─ vtes/            specific to VtES: Dexie schema, operations, reads, transport
├─ tools/           generators of the text folding tables
├─ apiRoutes.ts     API prefixes, excluded from the service worker
└─ registerServiceWorker.ts   to be imported directly, absent from the barrel (see below)
```

Dependency rule: `core/` and `react/` import nothing from `vtes/` or from the generated
API client. `vtes/runtime.ts` is the only file that assembles the whole.

## What is generic (to be copied as is)

- `core/db.ts`: `OfflineCoreDb`, a Dexie database with four tables (`outbox`,
  `refs`, `meta`, and `settled` since version 2). An application database inherits
  from it and adds its tables.
- `core/outbox.ts`: the queue. `enqueue`, `enqueueAll` (Lot 9), `list`, `counts`,
  `reissue`, `discard`.
  Option `retainSettled`: see "Between the verdict and the refresh".
- `core/settled.ts`: the settled operations awaiting a refresh
  (`lastSettledSeq`, `readSettled`, `pruneSettled`).
- `core/references.ts` (Lot 7): `collectClientRefs`, a walker of client references
  that reads paths declared by the adapter (`data.rows[].who`), and `groupCascades`,
  which files under the refused creation the refusals that designate it. The kind of a
  reference is an opaque string there.
- `core/assertNever.ts`: exhaustiveness guard of the `switch` on the operation type.
- `core/syncEngine.ts`: the engine. `start`, `stop`, `flush`, `getStatus`,
  `subscribe`, `whenIdle`, `whenDrained`, `resumeAfterAuthentication` (Lot 6,
  see "Authentication pause" below).
- `core/foldText.ts`: `foldText` and `containsFolded`, the case and accent folding;
  `compareFolded` and `compareFoldedKeys` (Lot 12), the sorting of names.
- `core/appUpdate.ts` (Lot 12): `AppUpdateStore`, the shell version that
  is waiting to be taken (`offer`, `dismiss`, `apply`), knowing nothing about the service
  worker.
- `core/types.ts`: `SyncTransport`, `SyncVerdict`, `OutboxEntry`, `TransportResult`
  (including the `unauthenticated` state, Lot 6).
- `react/`: `OfflineProvider`, `useSyncStatus`, `useConnectivity`,
  `useRejectedOperations`, `useFlush`, `useLiveQuery`, and `useAppUpdate` (Lot 12),
  which crosses the pending version with the state of the queue.
- `apiRoutes.ts`: the list of API prefixes. To be adapted, it is the only place.

What the core assumes about the server: each operation carries `operation_id`,
`recorded_at` and `type`, and the server answers with a verdict `applied`,
`replayed` or `rejected` per operation, in an ordered batch. If Barrin's API
follows the same protocol, nothing else has to be written in `core/`.

## What is specific to VtES

- `vtes/db.ts`: the mirror tables (`stock`, `decks`, `deckCards`, `cards`,
  `cardSets`, `languages`, then `players`, `venues`, `tournaments`, `games` in
  Lot 7) and the schema versions (1 to 5, see "Versioning of the IndexedDB
  schema" below).
- `vtes/references.ts` (Lot 7): reference kinds, creation -> kind table
  (`CREATION_BINDINGS`) and reference fields of each operation type
  (`REFERENCE_FIELDS`, `referencesOf`). See "Chaining references of several
  kinds".
- `vtes/families.ts`: family of an operation by the prefix of its type, so that
  each mirror only erases from `settled` its own.
- `vtes/playRules.ts`: `certainGameWin`, provisional tally of a tournament and next
  round, the game rules that the client suggests without imposing them.
- `vtes/operations.ts`: one builder per operation type of the contract (twenty
  since Lot 7, twelve of which for game practice).
- `vtes/overlayPlay.ts` (Lot 7): projection of players, venues, tournaments and games
  (`ref:<uuid>` keys, aliases, upsert by name, provisional tally). `overlay.ts` calls it
  for these twelve types.
- `vtes/scans.ts` (Lot 22): the scanned cards waiting for validation, in a database of their
  own, `<account's database>-scans`. See "Card scan" below.
- `vtes/transport.ts`: `POST /sync` through the generated typed client.
- `vtes/overlay.ts`, `vtes/reads.ts`: what the UI reads.
- `vtes/refresh.ts`: refresh of the mirrors from the `GET`.
- `vtes/languages.ts`: the fallback to `XX`.
- `vtes/runtime.ts`: `createVtesOffline()`, which assembles database, queue, engine and
  actions, and exposes `purge()` (Lot 6).
- `vtes/account.ts`: local identity of an account: `dbNameForAccount`,
  `saveLocalAccount`/`readLocalAccount` (copy of the last `GET /moi` in the
  account's database), `rememberActiveAccountId`/`readActiveAccountId`/
  `forgetActiveAccountId` (pointer outside the database, see "Multi-account" below).
- `vtes/legacy.ts`: adoption of the database from before accounts:
  `hasPendingLegacyOperations`, `adoptLegacyDatabase`.

To port the layer: copy `core/`, `react/`, `apiRoutes.ts` and
`tools/`, then write an equivalent `vtes/` (Dexie schema, operation
builders, transport, reads). `vtes/runtime.ts` serves as a model.

## Card scan (Lot 22)

- A photo is added (`addScan`), read on the device (`saveReading`), then sent by
  `PUT /scans/{id}`: outside the queue, one at a time, so a photo that fails never blocks a game
  or a deck. A network, session or space failure stops the sending; it starts again when the
  network returns and every quarter of an hour (`features/scan/ScansProvider.tsx`).
- `GET /scans` brings in the scans of the other devices, without their photo, which is read on
  the server.
- The answer goes through the queue: `scan.confirm` (one more copy, projected at once) or
  `scan.delete`. The scan is hidden as long as its answer is not refused, and erased once the
  server took it, before `settled` is pruned. Answered before being sent, a photo never leaves
  the device.
- `purge()` does not touch that database: photos not sent yet leave at the next sign-in of the
  same account. Every scan goes 7 days after the photo, on the device as on the server.
- Sharing with the study set is a setting of the account (`actions.setScanSharing`, queued as
  `account.set_scan_sharing` and written at once in the local copy of `GET /moi`). Null as long as
  nobody answered the message of `features/scan/ScanSharingNotice.tsx`: nothing is shared. The
  server draws the photos it keeps; `keptIfCorrected` tells the device when to ask `contact`.
- The photos of the study screen (`#/etude`) wait for their label in `studyDrafts`, in the same
  database, without the 7-day limit, and never enter the queue nor the collection.
- The files that read cards (`ocrAssets.ts`, about 10 MB per device) stay out of the precache; the
  service worker keeps them at first use.

## Usage

At start-up, once only:

```tsx
const offline = createVtesOffline();

<VtesOfflineProvider runtime={offline}>
  <App />
</VtesOfflineProvider>
```

The provider starts the engine: resumption of the queue, listening to `online` and to the
return to the foreground.

Writing. Each call files the operation in IndexedDB and hands back; the network
is never awaited.

```ts
const { actions } = useVtesOffline();
// Since Lot 4, a collection entry is designated by card × language ×
// set (`cardSetId`, `GET /extensions` or `CardRow.cardSetIds`);
// `proxyAllowed` moved from the stock entry to the deck.
await actions.saveStock({ cardId: 12, languageCode: "FR", cardSetId: 3, quantityOwned: 2 });
const { key } = await actions.createDeck({ name: "Malkavien", proxyAllowed: true });
await actions.saveDeckCard(key, { cardId: 12, languageCode: "FR", cardSetId: 3, quantity: 2 });
```

**Acquisition from a deck (Lot 4b).** `acquiredQuantity` brings physical
copies into the collection with the line, without going through
`saveStock`:

```ts
// Deck already assembled on the table: the collection does not have the card yet.
await actions.saveDeckCard(key, { cardId: 12, languageCode: "FR", cardSetId: 3, quantity: 4, acquiredQuantity: 4 });
// A proxy becomes a real card: the line loses 2 proxies, the collection gains 2 copies.
await actions.convertProxies(key, { cardId: 12, languageCode: "FR", cardSetId: 3 }, 2);
```

- `saveDeckCard(deck, input)`: `input.acquiredQuantity` (integer >= 0, omitted from the
  payload if it is 0). `convertProxies(deck, { cardId, languageCode, cardSetId }, count)`
  is a `saveDeckCard` (same quantity, `proxyQuantity - count`, `acquiredQuantity: count`).
- **Client-side bound, before the queue**: the acquisition cannot exceed the
  real copies that the write adds to the line (`(quantity - proxyQuantity)` after
  minus before, the before being read in the projection, queue included; 0 for a new line).
  Otherwise `AcquisitionBoundError` is raised and **nothing** is queued. This avoids an
  `invalid` from the server, which remains the safeguard. This bound also makes it impossible to count
  the same entry twice on a line already written.
- **Without acquisition**, the collection entry is only required if the line consumes real
  copies (`quantity > proxyQuantity`): a card absent from the stock is not
  refused locally in this case either, the queue goes out and the server returns `conflict`,
  as before (the entry may have been created by a previous operation of the same batch, or
  by another device). A line entirely in proxy (`quantity == proxyQuantity`)
  is written without an entry: the server no longer requires it, and none is created.
- **Mirror**: the projection creates the stock entry (`quantityOwned = acquired`) or
  increments it, with the "pending" mark, at the same time as the line.
- **`settled`**: an operation that acquires touches two mirrors. The stock refresh
  removes `acquired_quantity` from the retained operation (its effect is taken up by the
  mirror, in the same transaction); the deck one only erases operations that no
  longer have it. The operation therefore leaves `settled` after both, in any
  order, with no double counting of the stock and no line disappearing.

Reading. The hooks return the server snapshot plus what is still queued, and
update themselves.

```ts
const stock = useLocalStock({ q: "elan" });      // finds "Élan vital"
const decks = useLocalDecks({ state: "active" });
const cards = useLocalCardSearch({ q: "theo" }); // cached catalogue, with cardSetIds/latestCardSetId
const cardSets = useLocalCardSets();             // sets of the catalogue (GET /extensions)
```

Following the queue:

```ts
const { pending, sending, rejected, online, lastError, nextRetryAt } = useSyncStatus();
const refused = useRejectedOperations();
```

A single deck, with three distinct states:

```ts
const deck = useLocalDeck(key);
// undefined: not read yet (first render, or key that has just changed)
// null     : read, not found on this device
// LocalDeck: the deck, all states included (active, archived)
if (deck === undefined) return <Chargement />;
if (deck === null) return <Introuvable />;
```

The other reads (`useLocalStock`, `useLocalDecks`, `useLocalDeckCards`,
`useLocalCardSearch`) return `undefined` as long as the first read has not
completed, then always a list (empty if nothing).

The full catalogue (about 4,200 cards) is loaded on request, or when its version has changed on the server:
`runtime.refresh({ catalog: true })`. Without it, offline entry cannot
offer a card unknown to the snapshot. Since the Search lot, it fills two
stores (`cards` and `cardDetails`): see "Enriched catalogue and Search".

### Refreshing the mirrors

`runtime.refresh(options)` rereads the mirrors from the `GET` and never throws: it
returns a `RefreshReport` (`complete`, `refreshed`, `errors`). With `autoRefresh` (default),
the layer launches it at start-up, when the network returns and after each replay.

- **Only one at a time, plus one behind.** A call that arrives during a read does
  not merge into it (it started before the call and may not see what has just
  happened): it waits for the next read, which all the callers of the moment
  share. Their options add up: `refresh()` then `refresh({ catalog: true })`
  during the read give a second read, with catalogue.
- **It waits for the end of the sending in progress** (`engine.whenDrained()`), so as not to read a
  server halfway through a batch.
- **Order of the mirrors**: languages, sets, stock, decks, then (Lot 7) players,
  venues, tournaments, games. Tournaments go before games so that their tally
  is up to date when a settled game leaves `settled`. If the tournaments could not
  be read (401 or another error), the games are not refreshed in this pass:
  their operations stay in `settled`, therefore projected with the recomputed tally, and the
  report is `complete: false`.
- **Games are reread incrementally**: `GET /parties` only returns my
  summary, the table comes from `GET /parties/{id}`, read only for a new game
  or one whose `updated_at` has changed. Tournaments, on the other hand, are reread in detail each time
  (`GET /tournois/{id}`: tally and decks admitted in the final, which change with a
  *game* without the tournament's `updated_at` moving). A 404 on a detail (resource
  deleted between the list and the detail) omits the row; a 401 leaves all the mirrors
  as they are and is signalled by `authRequired`.
- **Safeguard**: `refreshTimeoutMs` (60 s by default). A read that never answers
  returns a failure report and frees the slot, instead of muting all the following
  calls.
- **The catalogue apart** (Search lot): it is read *after* the other mirrors, outside
  their 60 s limit, under its own (`catalogTimeoutMs`, 180 s by default: 22 pages of
  200 cards, about 500 KB compressed, which a slow club connection does not read in
  60 s). It is not reread when a sync verdict falls during its read: it does not
  depend on the queue. Offline, nothing is read. A failure of the catalogue alone leaves
  the report `complete: false` with an error `catalog : …` or `catalogue sans
  réponse après … ms`, the other mirrors staying up to date.

`engine.whenIdle()` waits for the replay **and** its `onFlushed` callback; `engine.whenDrained()`
only waits for the sending and the verdicts. An `onFlushed` callback, or what it triggers
(`refresh` is one), must never wait for `whenIdle()`: the replay waits for the callback, which
would wait for the replay. That was the deadlock of `refresh` when the network returned.

## What the layer guarantees

**The idempotency key does not change.** `operation_id` is drawn when the user
enters data, then stored with the operation. Nothing regenerates it: neither a network failure, nor a
reload, nor a service worker update (the queue lives in the page, not
in the worker). A queued operation is not modified: the server would refuse a
replay of the same key with another body (`mismatched_replay`).

**A refusal is not replayed as is.** It stays in the queue with its reason, and
`useRejectedOperations` gives it to the UI. To correct it, `outbox.reissue(id,
transform, { position })` creates a new operation, under a new key, at the same
place in the queue (`position: "same"`, default) or at the end of the queue (`"end"`, for a
correction that requires an operation later than what has already been entered). `outbox.discard(id)` gives it up. A refusal has no local effect: the read
is recomputed from the snapshot, there is nothing to undo.

**One request at a time.** A lock per tab and, when the browser offers it,
a Web Locks lock between tabs. A `flush()` requested during a replay adds one
more at the end, with no parallel sending.

**Nothing is lost.** Network cut, 503, another 5xx, incomplete response: the batch goes back
to waiting under the same keys and the engine retries with a delay that doubles (1 s,
2 s, 4 s, up to 60 s). A 503 with `Retry-After` lengthens this delay if
needed, without ever shortening it. The `online` event restarts at once.

**A 422 does not block the queue.** The batch is cut in two, recursively, until
the malformed operation is isolated. It is refused locally (`invalid_request`), the
others pass.

**A 401 pauses the replay, it does not make it unavailable (Lot 6).** See
"Multi-account and authentication pause" below for the detail: unlike
a 422, no bisection (a 401 designates no operation); unlike a
503, no scheduled backoff. The whole batch stays `pending`, intact, until an
explicit call to `resumeAfterAuthentication()`.

**The order is that of entry.** The queue is never reordered or compacted; the
batches are of 200 operations at most.

**A deck created offline keeps the same key.** `LocalDeck.key` is `ref:<uuid>` for
a deck created without network, before as after its sync. The mapping from
reference to `deck_id` is in the `refs` table, which survives restarts.

## Multi-account and authentication pause (Lot 6)

The pilot leaves single-user: a server-side session (`HttpOnly` cookie,
fixed 14 days, `docs/lots/06-comptes/plan.md`), one account per private piece of data. What the
offline layer upholds of it, in the order in which step D (screens, outside this package) needs
it.

### Pause on 401, not unavailability

`TransportResult` (`core/types.ts`) carries an `unauthenticated` state next to `ok`,
`invalid` and `unavailable`. `vtes/transport.ts` returns it on a 401 from `POST /sync`
(no session, expired or revoked). The engine (`core/syncEngine.ts`) treats it as
a **pause**, not as a transient failure:

- **no bisection**: a 401 designates no operation in particular,
  unlike a 422;
- **no backoff, no scheduled timer**: unlike a 503, nothing is
  rescheduled by itself;
- **no local refusal, no purge**: the whole batch stays `pending`, under its keys,
  exactly as before sending;
- **no new automatic attempt** as long as the pause holds: neither the `online` event,
  nor the return to the foreground, nor a new entry restarts the sending (they would
  make it loop against the same 401, silently). A **manual** `flush()`
  tries anyway, as when offline. It is an explicit call attribute, not an
  automatic trigger.

`engine.getStatus().authRequired` (hence `useSyncStatus().authRequired`, already generalised)
tells the UI that signing in again is necessary. Resumption is done by
`engine.resumeAfterAuthentication()`: it lifts the pause then attempts a sending, exactly
like `flush()` (it is literally the same thing, under an explicit name for the caller).
If the session is still invalid, the transport answers `unauthenticated` again and the
batch goes back to pause, intact. **Entry point for step D**: call this method once
signing in again (`POST /connexion`) is confirmed.

`vtes/refresh.ts` distinguishes the same case on a `GET`: `unwrap()` raises `RefreshAuthError`
(subclass of the ordinary read error) on a 401, and `runtime.ts` converts it into
`RefreshReport.authRequired = true` rather than adding it to `errors`: the mirror
concerned has not moved (writing only happens after everything has been read successfully), so
it is neither a loss of data nor a read error in the sense in which `CatalogProvider` and the
rest of the UI display it today (see "Open point for step D" below).

**The core knows nothing more.** `core/syncEngine.ts` and `core/types.ts` know
neither account nor cookie: `unauthenticated`/`authRequired` only signal that a sending is
suspended for lack of authentication. This is what makes the mechanism reusable as is
for Barrin, provided its API also answers 401 to signal a missing
or expired session on `/sync`.

**Consumed on the step D side.** `features/catalog/CatalogProvider.tsx` now distinguishes
`authRequired` from `errors` (a 401 during a refresh is no longer displayed as
a generic failure); `features/auth/AuthWatcher.tsx` and `ReconnectBanner.tsx` read
`useSyncStatus().authRequired` to, respectively, turn the screen into a sign-in
wall when the queue is empty and display a non-blocking banner otherwise;
`features/auth/AuthGate.tsx` calls `engine.resumeAfterAuthentication()` after a
successful sign in again. These files are outside the scope of this package (`offline/`) and of
step C: checked here only to make sure that the exposed API (`authRequired`,
`resumeAfterAuthentication`, `RefreshReport.authRequired`) is indeed the one they
consume, not reread for their own sake.

### One IndexedDB database per account

`vtes/account.ts`:

- `dbNameForAccount(userId)` returns `gurchon-hall-offline-u<id>`; `createVtesOffline({
  dbName })` uses it directly (the option already existed, it was only waiting to be
  connected to a per-account name).
- `saveLocalAccount(db, account)` / `readLocalAccount(db)`: non-secret copy of the last
  `GET /moi` (`id`, `email`, `username`, `role`, never a token or a hash: the
  `HttpOnly` cookie is neither readable nor needed here), written **in the account's
  database** (`meta` table). Allows "signed in as X" to be displayed offline, without
  network.
- `rememberActiveAccountId(userId)` / `readActiveAccountId()` / `forgetActiveAccountId()`:
  a pointer **outside any IndexedDB database** (in `localStorage`) to the active account
  on this device. Necessary to solve the chicken and egg: `dbName` must be known
  *before* opening a database, hence before being able to read anything in it. An account
  identifier is not secret (`docs/lots/06-comptes/decisions.md` already accepts sequential
  identifiers as a minor oracle). **Decision not dictated word for word by
  `docs/lots/06-comptes/plan.md`** (which places the copy of `/moi` "in the local database",
  without settling how to find that database before opening it): to be validated on the
  orchestrator/architect side if another mechanism is preferred for Barrin (e.g. reading the
  list of existing IndexedDB databases at start-up rather than a `localStorage` pointer).

Expected flow on the step D side:

```ts
// Successful sign in (POST /connexion -> UserRead):
const dbName = dbNameForAccount(user.id);
rememberActiveAccountId(user.id);
const runtime = createVtesOffline({ dbName });
await saveLocalAccount(runtime.db, user);
// ... possible adoption (below), then runtime.start().

// Cold start, without going back through the network:
const id = readActiveAccountId();
if (id !== null) {
  const runtime = createVtesOffline({ dbName: dbNameForAccount(id) });
  // runtime.db already has the last known identity (readLocalAccount), usable
  // offline; an online GET /moi check then confirms or corrects.
}
```

### Adoption of the database from before accounts

`vtes/legacy.ts`:

- `hasPendingLegacyOperations()`: check only, no side effect. Is there, on
  this device, a database named `gurchon-hall-offline` (`LEGACY_DB_NAME`, the former default
  name) with pending operations? Used to decide whether step D must offer the
  confirmation ("Entries made before accounts are waiting on this device. Attach
  them to `<name>`?").
- `adoptLegacyDatabase(targetDbName)`: copies the queue, `settled` and the
  `client_ref` mappings **without modification** (same `operation_id`, same body, hence the same
  idempotency fingerprint as before: a replay remains a replay) into the database of the account that
  has just signed in, then deletes the old database. The mirrors are **not**
  copied: `runtime.refresh()` reloads them from the server. Only the local rank
  (`rank`, never sent to the server) is shifted to be appended after what the
  target database already contains, without ever reordering. Asks for no confirmation
  itself: that is the role of step D, **before** calling this function. Returns
  `{ adopted: false, operations: 0 }` without changing anything if the legacy database does not
  exist or if its queue is empty.

### Sign out: online only

Nothing, in this package, purges a local database on its own initiative: `createVtesOffline()`
never makes data disappear without being explicitly asked.

- **Knowing whether the device is online** to disable the sign-out button
  offline (the cookie being `HttpOnly`, the client can neither erase it offline nor have the
  session deleted on the server side): `engine.getStatus().online` (hence
  `useConnectivity()`, already generic) is enough, no new mechanism was added here.
- **`runtime.purge()`** (new, `vtes/runtime.ts`) deletes the account's IndexedDB database
  **entirely**: mirrors, queue, `settled`, `client_ref` mappings. Stops the
  engine and closes the database along the way. The service worker precache (application
  shell) is not concerned and is not touched.
- **Mandatory order, to be respected by step D**: call `POST /deconnexion` **first**,
  and only call `purge()` **after** its response, success or 401 (which says that the session
  was already dead on the server side). Never before: purging the local database while leaving the
  cookie in place would give, when the network returns, a "signed out" application of which a
  possible request still in flight would go out under the previous account. `purge()` never talks
  to the server on its side; it is up to the caller to respect this order.
- **D3 of the brief (non-empty queue → warn then purge on confirmation)**: the warning
  and the confirmation are on screen (step D); this package only provides the mechanics
  (counting the queue through `outbox.counts()`/`useSyncStatus()`, then `purge()` once
  confirmed).
- **`purge()` does not touch the `localStorage` pointer** (`forgetActiveAccountId`):
  deliberately separate, to stay symmetrical with sign in
  (`rememberActiveAccountId`, not tied to `createVtesOffline`) and not to couple
  `runtime.ts` to a mechanism specific to this repository. Step D calls both:

  ```ts
  // await apiClient.POST("/deconnexion") first, whatever its status (204 or 401):
  await runtime.purge();
  forgetActiveAccountId();
  ```

### `credentials: "include"` and new routes

- `frontend/src/api-client/client.ts` configures `credentials: "include"` on the shared
  client (`apiClient`): necessary for the session cookie to go out with each
  request, including cross-origin (front end and back end are two distinct origins even in
  development). `vtes/transport.ts` reuses this client without reconfiguring anything; any
  authentication route called directly by step D (outside this package, online
  only) also benefits from it as long as it goes through `apiClient`.
- `apiRoutes.ts` now lists `/inscription`, `/connexion`, `/deconnexion`, `/moi`:
  necessarily online (a password is not checked offline), so never a
  client route bearing these names, for the same reason as `/decks` or `/sync`.

### For Barrin

What must come out of it reusable (see also `docs/lots/06-comptes/decisions.md`, points
"Client side, one IndexedDB database per account", "401 = pause of the sync engine" and
"Sign out: warn, then purge on confirmation"): the pause on 401 in `core/syncEngine.ts` (generic, with no notion of
account); `dbNameForAccount`/the `dbName` option for one database per account; the rule
"sign out online only" (`purge()` after the server response, never before);
`adoptLegacyDatabase` as a model for migrating an existing single-user queue to
an account. The `localStorage` pointer of the active account (`account.ts`), for its part, is a
decision local to this repository (see above): to be reviewed case by case.

## Chaining references of several kinds in the same batch (Lot 7)

A batch can create a deck, a venue, a tournament, two players then a game that
names them all, each designated by the `client_ref` of its creation. What this
asks of the adapter, and that the core cannot do alone:

- **The kind travels with the mapping.** Server identifiers overlap
  from one kind to another (player 12 and deck 12 coexist); the `client_ref`, for their part,
  are UUIDs and do not overlap. `RefBinding.kind` (opaque text for the core,
  absent = the historical kind, here a deck) is stored at the verdict, without a Dexie step:
  it is a non-indexed field. Any code that **reverses** the `refs` table (identifier ->
  reference, like `overlay.ts`) must first filter by kind (`bindingsOfKind`),
  otherwise deck 12 takes the reference of player 12.
- **A creation -> kind -> identifier field table.** `toVerdict` reads
  `CREATION_BINDINGS[type]` to know which field of the verdict's resource
  (`deck_id`, `player_id`, `venue_id`, `tournament_id`, `game_id`) carries the identifier
  of the creation, and stores it with its kind. A new kind is declared in one line.
- **An operation type -> reference fields table.** `REFERENCE_FIELDS` says where
  each type designates other resources (`deck`, `data.venue`,
  `data.participations[].player`…). `referencesOf(operation)` draws from it what
  the operation creates and what it designates by client reference; a designation by
  server identifier, or `{"me": true}`, is not a dependency. The core provides the
  walker (`collectClientRefs`) and the grouping (`groupCascades`), not the list of
  fields.
- **Cascading refusals.** If the creation of a player is refused, the game that
  names them is too (`unresolved_client_ref` or `not_found`). `groupCascades(refused,
  referencesOf)` files them under their root: the sync screen shows the
  cause once, and correcting the root (`reissue`, if need be at the end of the queue)
  is often enough to make the others replayable as they are.
- **The overlay keys** (`PlayerKey`, `VenueKey`, `TournamentKey`, `GameKey`,
  like `DeckKey`) are `ref:<uuid>` before and after the sync of an offline
  creation, `id:<n>` for what comes from the server. The five types have the same shape:
  TypeScript does not tell them apart, it is the table consulted that does.
- **A mirror only empties its own family of `settled`** (`vtes/families.ts`): rereading the
  players does not erase a settled game whose mirror is not yet up to date.

## Game practice: players, venues, tournaments, games (Lot 7)

**Writing.** One action per operation type, all through the queue:

```ts
const { actions } = useVtesOffline();
const club = await actions.ensureVenue("Club de Lyon");     // { created, key, clientRef, entry }
const tournoi = await actions.createTournament({
  name: "Régionaux", startDate: "2026-10-24", venue: club.key,
  deckPolicy: "multi", finalDeckRule: "free_choice",
});
const marc = await actions.ensurePlayer("Marc");
const partie = await actions.createGame({
  tournament: tournoi.key, venue: club.key, roundType: "preliminary", roundNumber: 1,
  playerCount: 4,                                   // playedAt: now by default
  participations: [
    { player: "me", deck: "ref:<deck uuid>", seat: 2, victoryPoints: 2.5, gameWin: true },
    { player: marc.key, seat: 1 },
  ],
});
await actions.updateGame(partie.key, { table: [...] });   // FULL table, known table only
await actions.updateTournament(tournoi.key, { deckPolicy: "mono" }); // sends final_deck_rule: null
```

- Creations return `{ clientRef, key, entry }`; the `ref:<uuid>` key designates the
  resource at once, before and after the verdict. Any designation (`venue`, `tournament`,
  `player`, a deck…) accepts an `id:<n>` / `ref:<uuid>` key or a selector
  (`{ id }`, `{ clientRef }`); `"me"` designates my row.
- Fields not provided are omitted, an explicit `null` goes out (reset). `data`
  and `table` of a `game.update` are only written if provided: `data: {}` and
  omitted `data` do not have the same fingerprint, the queue keeps the exact body.
- `ensurePlayer` / `ensureVenue` queue nothing if the name already exists
  (case and accents ignored, "Moi" excluded for players). The server in any
  case does an **upsert by name**: an `applied` does not mean "created", and two
  references can designate the same player.
- `updateGame` with `table` raises `GameTableUnknownError` if the game's table is
  unknown (`LocalGame.table === null`): replacing it wholesale would erase the opponents.

**Reading.** `useLocalPlayers`, `useLocalVenues`, `useLocalTournaments({ q, from, to })`,
`useLocalGames({ tournamentKey, casual, deckKey, venueKey, from, to })` return a list
(`undefined` until it is read); `useLocalPlayer`, `useLocalVenue`,
`useLocalTournament`, `useLocalGame` take a key and return `undefined` (not read),
`null` (not found here) or the resource. The versions without a hook are the `read*` of
`reads.ts`. Games are sorted from the most recent to the oldest, tournaments by
decreasing start date, players with "Moi" first.

- **Canonical key and aliases.** Each resource carries `key` and `aliases` (`id:<n>`,
  each bound `ref:<uuid>`); the "by key" hooks and the filters find by any
  of them, so a selection held by the UI survives the verdict. In the rare case of an
  upsert, the canonical key of a player can move from one reference to another between the queue
  and the mirror: always find by `findByKey` / the hooks, do not compare keys
  by hand.
- **Table of a game.** `LocalGame.table`: `LocalTableLine[]` (`playerKey`, `isMe`,
  `deckKey`, `seat`, VP and GW on my row only), or `null` if unknown. A game entered
  offline carries it from the start. As long as the players mirror has never been read, my row
  carries the key `id:0`: rely on `isMe`, not on the key.
- **Tally of a tournament.** `LocalTournament.summary`: that of the server, recomputed
  locally as soon as a game of the tournament has moved; `summaryProvisional` is true as long
  as an entry of the tournament is still queued. `admissibleFinalDecks` (`DeckKey[] | null`)
  comes from the last refresh and is never recomputed offline.
- **GW omitted.** Like the server (`resolved_game_win`), the projection takes as the GW of a
  row the declared GW, otherwise the certain GW given by its VP (`certainGameWin`), otherwise
  nothing: the provisional tally therefore counts the same GW as the server will count.
- **Name of a game's tournament.** Copied from the projected tournament; `null` as soon as the game
  no longer has a tournament.
- **Counters** (`gameCount`, `tournamentCount`): those of the server, which do not follow the queue.
- For the round to suggest: `nextRoundNumber(tournament's games.map(roundNumber))`;
  for the GW: `certainGameWin` (`playRules.ts`).

**Labels and corrections** (outside this directory, `features/sync/`): `describeOperation.ts`
(pure, one label per type), `playCorrection.ts` (pure, fields and correction draft)
and `PlayCorrectionFields.tsx`. The Sync screen files cascading refusals under
their root (`groupCascades` + `referencesOf`).

## Several operations for one entry (Lot 9)

One entry sometimes produces several operations: importing a VDB deck is one
`deck.create` then 40 to 70 `deck_card.upsert`. Filed one by one, closing the
tab in the middle would leave a half-assembled deck in the queue, and the server
would apply it as is. `Outbox.enqueueAll(items)` files the batch **in a single
IndexedDB transaction**: all or nothing.

```ts
await outbox.enqueueAll([
  { operation: creation, createsRef: clientRef },
  { operation: premiereLigne },
  { operation: secondeLigne },
]);
```

- The order of the array is the order of the queue, after what is already there: the
  engine will send the creation before the lines that designate it by its reference.
- Same checks as `enqueue`, operation by operation and **within the batch**: a key
  already queued or repeated raises `DuplicateOperationError`, a reserved reference already
  taken or reserved twice raises `DuplicateRefError`. A single refusal cancels the whole
  batch.
- A single announcement (`enqueued` in the tab, `updated` in the others) after the
  transaction; an empty batch does nothing. `enqueue` is now only a batch of one
  operation.
- The **replay**, for its part, stays operation by operation: the transaction protects the entry,
  not the application on the server side. A line refused at replay does not undo the deck,
  in line with "the queue is authoritative, the invariants are law" (Lot 3). Nor is the batch
  a slicing for the engine: it can go out in several sendings of 200.

Nothing there names a deck: it is the gesture to take up in Barrin as soon as an entry
produces several operations.

On the VtES side, two actions use it:

- `actions.importDeck({ deck, lines })`: a `deck.create` under a new
  `client_ref`, then a `deck_card.upsert` per line that designates it. Returns `{ clientRef, key,
  entries }`; the deck can be read at once under `key`. `deck.vdbDeckId` (`vdb_deck_id`) links
  the deck to the VDB deck read by its address, it is never modified afterwards.
- `actions.refreshDeck(deck, { deck, removed, saved })`: `deck.update` if the patch has a
  defined field (the move to draft), then a `deck_card.delete` per line removed,
  then a `deck_card.upsert` per line written. Removals go before writes,
  so that a card in conflict (several lines remade into one proxy line) can
  take over the key of a removed line. Raises `DeckNotRefreshableError`, without filing
  anything, for a deck absent from the device or archived; files nothing if there is nothing
  to write.

- `actions.serveDeckFromStock(deck, input)` (VDB import lot): “Take from stock” on an
  existing deck. Same input, same transaction and same refusals as `refreshDeck`.

**Drawing from the collection (VDB import lot).** `importDeck`, `refreshDeck` and
`serveDeckFromStock` accept two optional fields (`DeckStockServe`): `transfers`
(transfers from another storage place to "Unsorted", the destination is read in the storage
places mirror) and `takes` (final state of the lines served, `proxyQuantity` lowered). Without
them, nothing changes. The `dropProxyAllowed` field of v2.2 no longer exists (see P12). The
operations are filed in the fixed order of `orderDeckWrites` (`deckWrites.ts`, pure
function): `deck.create` or patch, removals, lines all in proxy, transfers, takes.
A refusal at replay of a transfer or a take leaves the line
in proxy, never a truncated deck. The projection applies each operation in order: the
deck, the transferred stock and `availableStock` read up to date while waiting.

All three receive already computed writes (the import and update plans
live in `features/decks/import/`, as pure functions): the offline layer does not
decide on proxies or quantities, it guarantees that the batch is filed as one block
and, for the proxy permission, that it is set just before the proxies when the batch writes any
(see P12, further below).

The deck mirror carries `vdbDeckId` since this lot (`DeckRow.vdbDeckId`, filled by
`refreshDecks`). The field is not indexed, hence **without a Dexie version**: a row read
before the lot does not have it and reads "not linked" (`LocalDeck.vdbDeckId === null`) until the
next refresh.

### Lot 17: status and proxy permission computed by the server

**Status (P11).** The status of a deck ("Complete" or "In preparation") is computed by the
server on read: legal and with no proxy, it is complete. The device never sets it and
does not deduce it (legality has no twin on the client side). The projection ignores the
`status` of a `deck.create` or `deck.update` operation: a v2.2 queue that carries one
replays without loss or refusal, and the displayed status stays **the last status known from the
server** until the next refresh (a deck created offline is displayed as in
preparation). Known limit: just after a local write that makes a deck complete,
the device does not say it is complete before the sync.

**Proxy permission (P12, revision of 2026-12-12).** The device never again sends a
withdrawal of the proxy permission: there is no longer a step 6 in `orderDeckWrites`, nor
`needsProxyDrop`, nor `dropProxyAllowed` in the plans of “Take from stock”, import and
update from VDB. The server, alone to compute legality, withdraws it itself when an
write of cards moves a deck from "In preparation" to "Complete" (legal on that very day,
with no proxy); an illegal deck that loses its last proxy keeps it.

The server decides this withdrawal at the end of each `/sync` batch, per deck, and batches (200
operations) are cut without regard to transactions. The permission must therefore go just
before the proxies, not at the head of the transaction: if the batch stopped after the removals, the
deck could be made complete, the permission withdrawn, and the proxy lines of the following batch
refused. When a transaction writes a proxy, `orderDeckWrites` files a
`deck.update { proxyAllowed: true }` at the start of step 3, before the first line written;
the import puts it in the `deck.create` (a new deck has no removal). A head patch
(VDB update) stays at the head, without `proxyAllowed`. `saveDeckCard` does the same: a
`deck.update { proxyAllowed: true }` precedes the upsert when the line adds proxies, even
if the mirror says the deck is already permitted.

Example, VDB update of a deck that removes card 9 and adds a proxy of card 1:
before, `deck.update {proxyAllowed:true}`, `deck_card.delete 9`, `deck_card.upsert 1`;
now, `deck_card.delete 9`, `deck.update {proxyAllowed:true}`, `deck_card.upsert 1`.

Offline, the "Proxies allowed" box stays ticked until the sync, like the
status: it is the accepted limit. After the sync, `refreshDecks` replaces the local
value with the `proxy_allowed` the server returns, in the same refresh as the status
(`tests/unit/offline/vtesLot17ProxyDrop.test.ts`).

A queue already written by v2.2 or by the branch, which contains an
end-of-transaction `deck.update { proxy_allowed: false }`, is projected and replayed
as before (`overlay.ts` applies the operation): the server accepts it, or refuses it with
`conflict` if a take was refused, and the refusal can be read in Sync.

### Lot 18: change the printing of part of a line

`actions.reprintDeckCard(deck, input)` (`vtes/reprint.ts`, `vtes/runtime.ts`) files in one
queue transaction (`Outbox.enqueueAll`) a `stock.transfer` per storage place of
`input.transfers`, then a `deck_card.reprint`, without `deck.update`. `input`:
`{ line, target, part: "proxy" | "real", count, transfers? }` (`DeckReprintInput`); each
transfer is `{ source, quantity }` and goes to "Unsorted", from where the cards of
any deck are taken, for the new printing. The action never chooses the storage places: they
are those the user chose (D10). It raises `DeckReprintError`, without filing anything, if
the deck is unknown or archived, if the line does not hold the part (`count` from 1 to the number of
proxies, or of owned), if the printing is that of the line, or, for an owned part, if
the free copies of the deck's storage place plus the transfers do not cover `count` (or if a
transfer exceeds the free copies of its storage place). The projection applies the operation like the
server, in one block, without writing to the collection: `availableStock` immediately sees the owned
copies freed from the old printing and taken from the new one, queue included.

`useReprintChoices(deckKey, line)` (`readReprintChoices` outside React) returns `{ owned, others }`:
`owned`, the printings of the collection that have at least one free copy, with `free`
(all storage places, the stepper bound of an owned part), `freeInDeck` and `elsewhere` (the
other storage places and their free copies, in the order of the Collection: the possible sources of the
transfers); `others`, for a proxy part, the sets of the card (excluding placeholders) crossed
with all languages, without the printings of `owned` or that of the line.

No Dexie version: the queue files the operation as JSON, and a v2.3 queue replays as is
(`tests/unit/offline/vtesLot18Reprint.test.ts`).

### Lot 19: tutorial progress

The outcome of a tutorial (`completed` or `dismissed`, one row per account and per tutorial) is
read and written offline like the rest, with no screen specific to this layer.

```ts
actions.recordTutorial(tutorialKey: string, status: TutorialStatus): Promise<Entry | null>
useTutorialProgress(): Map<string, TutorialStatus> | undefined
useShouldProposeDiscovery(): boolean
readTutorialProgress(db): Promise<Map<string, TutorialStatus>>
DISCOVER_TUTORIAL_KEY = "decouvrir-l-application"   ADD_CARD_TUTORIAL_KEY = "ajouter-une-carte"
SCAN_TUTORIAL_KEY = "scanner-des-cartes"   // Lot 22
mergeTutorialStatus(current, incoming) · shouldProposeDiscovery(progress) · TUTORIAL_TITLES
```

`recordTutorial` merges the `tutorialProgress` mirror with the server's rule (the most advanced
wins, never a regression) and queues a `tutorial.record`, **in a single
transaction**: nothing partial, no network call. It returns the queued entry, or `null`
without filing anything when the outcome brings nothing (already at that status or further on, mirror and queue
included). The mirror is filled by `GET /moi/tutoriels` (`refreshTutorialProgress`, last
step of `refresh`, which also takes up the settled `tutorial.record`) and leaves with the account's
database on confirmed sign out (`purge`). Reading is the mirror plus the queue: a tutorial
without an outcome has no entry, which is what makes it be offered. A server refusal (`conflict`, cap
of 100 tutorials per account) stays in the "refused" of the Sync screen, without automatic
resending; the local mirror, for its part, becomes the server's again at the next refresh.
Tests: `tests/unit/offline/vtesLot19Tutorials.test.tsx`.

## Between the verdict and the refresh

A settled operation leaves the queue, but the server snapshot is only reread
later. Without care, its effect would disappear in between: a deck created offline
would vanish from the list, its page would say "not found", a stock quantity
would return to the old value.

The VtES queue is therefore created with `retainSettled: true`. In the **same transaction**
as the exit from the queue, the operation is copied into the `settled` table, and the projection
(`project(snapshot, queue, settled)`) applies it before the queued operations, without
a "pending" mark. A settled creation knows its server identifier (`refs`
table); its deck number (discriminator) stays empty until the refresh. When
the mirror already contains the deck, it is authoritative.

A refresh records the cursor `lastSettledSeq` **before** reading the server, then
erases the settled operations up to that cursor in the transaction that replaces the
mirror (`pruneSettled`): what was settled during the read stays, the read possibly
having gone before. A refresh that fails erases nothing. Each mirror only erases
its own family (stock, decks).

For Barrin: enable `retainSettled`, declare `CORE_STORES_V2` in the database, and
apply the same protocol in the refresh functions. If an operation
writes to **two** mirrors (Lot 4b: a deck line that creates stock), `pruneSettled`
accepts a filter over the whole entry: the first mirror reread neutralises its share of
the retained operation (here, removing `acquired_quantity`), the second erases it. Erasing from
one side only would make the other's effect disappear, neutralising nothing would count it
twice.

## Local search

`foldText` reproduces the back end's `app.db.folding.fold_text`: NFKD, removal of combining
marks, case folding. Three points are not those of JavaScript and are
compensated by generated tables:

- `str.casefold()` is not `toLowerCase()` (ß becomes ss, ς becomes σ);
- `unicodedata.combining()` is not `\p{M}`: Python only removes the marks of
  non-zero combining class;
- letters that do not decompose stay themselves: « oe » does not find
  « Œuvre », « lodz » does not find « Łódź ».

The tables are in `core/foldData.ts` (generated, do not modify). To
regenerate them after a change of Python version on the back end side:

```bash
cd backend
uv run python ../frontend/src/offline/tools/dump_fold_reference.py \
  --source /tmp/fold-source.json \
  --fixture ../frontend/tests/unit/offline/fixtures/fold-parity.json
cd ../frontend
node src/offline/tools/gen_fold_data.mjs /tmp/fold-source.json
```

The test `tests/unit/offline/foldText.test.ts` compares `foldText` with the real Python
`fold_text` over all Unicode code points. Only tolerated gap: a character that the
JavaScript engine knows and Python's Unicode version does not.

**Sorting of names (Lot 12, A7).** The reads order names like the API
(`folded_order`): folded name first, raw name then to break ties between “Abbot” and
“abbot”, then the keys specific to each list (language, set, discriminator…).
`compareFolded` folds at each comparison; `compareFoldedKeys` takes the already computed
folded name (`foldedName` of the mirrors), for the 4,000 cards of `searchCards`. The
keys that are not names (language, abbreviation, date) stay compared by code
units (`compareCodeUnits`). The case table is common to both suites
(`backend/tests/fixtures/folded_sort_cases.json`, `tests/unit/offline/foldedSort.test.ts`);
a change of the rule is made in the table and in both implementations.

`searchCards` (the picker) stays a scan of `db.cards`, English name only. The
search of the Search screen, richer, filters a catalogue kept in memory: see
"Enriched catalogue and Search".

## Enriched catalogue and Search (Search lot)

**Two stores with an identical key.** `cards` keeps its shape: it is the short row that
`readProjection` rereads at each read of the application, on every screen. What
the Search filters ask for (sect, title, path, cost, split clan and path
prerequisites, requirement and disciplines with their level, types, required sects and titles
read by the server, text and folded text, legality dates, folded translated names)
lives in `cardDetails`, added in version 6 without `upgrade`. This is the pattern proposed to
Barrin: **a mirror being enriched is doubled with a details store with an identical key,
added without migration**: no row is emptied, so a phone running the
new code for the first time offline keeps its catalogue, its picker and its
labels.

**Incomplete mirror, without a marker.** `readCatalogState(db)` returns `{ cards, details,
complete }`; the mirror is complete when `cardDetails` covers `cards` (an empty
catalogue is not). It is incomplete after the upgrade from version 5, and when the
catalogue was read on a server from before the Search lot: `refreshCatalog` recognises
the latter by the absence of the lists that the contract always returns (`translated_names`,
`discipline_links`, `types`, `required_sects`), rereads `cards` as before and leaves
`cardDetails` as is. Both stores are written in **one** transaction, after
everything has been read: an interrupted read touches neither.

**Automatic reread (P11).** `features/catalog/CatalogProvider.tsx` relaunches the
reading of the catalogue once, online, when it is empty **or incomplete**
(`CatalogState.detailsComplete`); it is not repeated if the server still does not return
the details, the “Update” button remaining there. A return of the network allows a
new attempt.

**Followed by its version (Lot 22).** `refreshCatalog` keeps in `meta` (`catalogVersion`) the version
given by `GET /cartes/version`, read before the cards and written with them. After each
automatic `refresh`, `followCatalog` (`runtime.ts`) compares it with the server's and, if they
differ, downloads the catalogue again without making `refresh` wait. One download at a time:
“Update” joins the one in progress. A failure is silent and tries again after 15 minutes; a
server without the route changes nothing.

**Memory read.** `runtime.catalog` (`CatalogMemory`) reads `cards` and `cardDetails` in
one transaction, joins them and indexes them (`buildSearchCatalog`: name without punctuation,
initials, disciplines by code, types, title votes), once at the first subscriber, then
at each change of either store (Dexie's `liveQuery`, other tabs
included). One per account database, thrown away by `dispose()` and `purge()`. Filtering
(`filterCards`, `sortCards`, `cardSearch.ts`) is made of pure functions over this array:
a keystroke never scans the database. Hooks: `useSearchCatalog()`,
`useCardSearchStatus(deckKey)` (owned cards, cards of the chosen deck, queue included),
and `useCardSearch(criteria, options)`, which composes the three; the criteria must be
memoised by the caller. Measurement on 4149 synthetic cards (vitest, jsdom):
`foldText` over all texts 1.7 ms, index construction 10.9 ms. The folded text
stays stored (A4), which keeps a single write of the folding, at the server read.

**Legality of a card.** `cardLegality(bannedOn, legalFrom, on)` returns two booleans that
are not mutually exclusive, on ISO strings, never `Date`; twin of the back end's
`card_legality`, on the common case table `backend/tests/fixtures/card_legality_cases.json`.
`todayUtc()` gives the UTC date, like `_today()` on the server side. A card without details
is never read as legal.

**Old code facing a version 6 database.** Verified in C1a under Dexie 4.4
(`tests/unit/offline/vtesDbV6.test.ts`): the Lot 7 code, which declares version 5,
opens a database already upgraded to version 6 at the installed version, without `VersionError`, and reads
its stores there; `cardDetails` is unknown to it and stays intact. A tab left open
on the old code, or a rollback of the deployment, therefore blocks nothing. IndexedDB
alone would raise `VersionError` when asking for a version lower than the installed one: the
observation holds for Dexie 4, to be rechecked before carrying the pattern to another version.

**Persistent storage (P14).** `requestPersistentStorage()` (`core/storage.ts`, generic)
calls `navigator.storage.persist()` at start-up (`main.tsx`), without a screen, and never
throws: `persisted`, `denied`, `unsupported` or `error`, written to the console
(`[offline] stockage persistant : …`). Chrome grants or refuses without asking, according to
the use of the origin (an installed PWA is granted); Firefox may show a prompt;
the result on the phone is to be checked by hand at step F of the lot. A refusal
prevents nothing: storage stays "best effort", as before.

## Unknown language

`POST /langues` has no equivalent in the queue. An entry in a language absent
from the known list (mirror of `GET /langues`, languages already in stock, `XX`) goes out with
`XX`, to be corrected online afterwards. As long as the list has never been read, the languages
seeded by the server (`EN`, `FR`, `ES`, `XX`) are authoritative. An empty code is refused.

## Storage places and collection by line (Lot 14)

The collection is spread over **storage places** (`inventory` on the contract and database side,
"storage places" on screen): binders, boxes, drawers, and "Unsorted", the reserved storage
place of each account. A card × language × set has one entry **per storage place**
that contains some. The generic core (`core/`, `react/`) names none of this: everything
lives in `vtes/`.

**Mirrors.** `stock` has the key `[inventoryId+cardId+languageCode+cardSetId]`;
`inventories` (`GET /inventaires`) is the mirror of the storage places; `decks` gains
`inventoryId`. `refreshStock` reads `GET /inventaires` then `GET /stock` (all
storage places, each entry with its `inventory_id`) before writing, replaces the two
mirrors in **one** transaction and removes from `settled` the operations of the families
`stock.*`, `bundle.*` and `inventory.*`: a settled `inventory.delete` pours the content
into "Unsorted", and taking up only one of the two mirrors would leave for a moment
entries in a vanished storage place. A server from before the lot (no `/inventaires`,
entries without `inventory_id`) makes the refresh fail **before** any write:
the mirror stays what it was.

**Overlay** (`overlayInventory.ts`, `overlayStock.ts`). An operation without a storage place
targets "Unsorted", which lets a queue entered before the lot replay. A storage place
created offline is read under `ref:<uuid>` before as after its sync (kind
`inventory` of the mappings); creation is an upsert by name, like venues.
As long as the mirror has not returned "Unsorted" (database upgraded, not yet refreshed), a
provisional "Unsorted" with key `id:0` holds its place (`PROVISIONAL_UNSORTED_KEY`).
Transfer (delta, emptied source deleted, note reconciled), deletion of a storage place
(content poured into "Unsorted", quantities added up, notes reconciled by
`mergeNotes`, like the server's `merge_notes`). A storage place that only entries
designate (deleted elsewhere) gets a provisional storage place "Rangement n° N": no
copy leaves the total.

**Reads.**

| Read | What it returns |
| --- | --- |
| `readProjection` / `project` | `stock` (one entry per storage place, `inventoryKey`), `inventories`, `unsortedKey`, `decks` (`inventoryKey`) |
| `readStock({ inventory })` | the entries of a storage place: **"Unsorted" by default**, `"all"` for all (several per card × language × set) |
| `readStockLines` / `useLocalStockLines` | the Collection by card × language × set **line** (`projectStockLines`, `stockLines.ts`) |
| `readInventories` / `useLocalInventories` | the storage places, "Unsorted" first, counters recomputed over the queue |
| `readInventory` / `useLocalInventory` | a storage place by canonical key or alias |
| `readCardUsage` | `copies` (all storage places together) and `unsortedCopies` (the base of a `stock.upsert` without a storage place) |
| `availableStock(projection, line, deck?, storagePlace?)` | the available count of an entry in a storage place: the one given, the deck's, otherwise "Unsorted" |

**The line** (`LocalStockLine`): `owned` (total owned) and `zones`, whose sum of
`count` equals `owned`. An `inventory` zone carries the **available** count of the storage place
(the entry's `owned` minus what the computed zones draw from it); a computed zone
(today the deck, `{ kind: "deck", deckKey, takesFrom, count }`) carries its real
allocation. The computed zones come from `ComputedZoneSource`: the loans of Lot 14b were
added to it by declaring one more source (`COMPUTED_ZONE_SOURCES`) and a variant of
`ComputedZoneId`, without touching the distribution (zone `{ kind: "loans" }`, further below). A draw that would exceed the
storage place (queued entry that the server will refuse) is brought down to what is left.

**Writes.** `saveStock`, `removeStock` and `depositBundle` take an optional storage
place (omitted: the field is not written, the fingerprint of an operation from before the lot
does not change); `createInventory`, `updateInventory`, `deleteInventory` and
`transferStock` are the four new types. `writeStockEntries` (bulk deletion
of the Collection, after v2.0.1) queues, in a single transaction,
a series of `stock.delete` and `stock.upsert`: no new type.

## Card loans (Lot 14b, step C1)

**Schema.** Version 11 of the database: a `loans` store (`VTES_STORES_V10`, key `id`),
added without `upgrade` or key change. Nothing is emptied: the queue, the settled
operations, the mappings and the other mirrors are intact, and a queue entered
before the update (without loan operations) replays as is after the upgrade
(`tests/unit/offline/vtesLot14bDb.test.ts`). The mirror is filled by a single read
of `GET /prets` (`refreshLoans`, read with the decks since step C2: see further below);
`PlayerRow.loanCount` comes from `PlayerRead.loan_count`. An old version of the server
without `/prets` makes only this refresh fail: the server is deployed before the client.

**Writes** (`runtime.actions`, queue only, never a network call): `createLoan`
(person by key or `{ name }`, a `player.create` filed in the same transaction if the
name is unknown; returns `{ clientRef, key, entry, entries }`), `updateLoan`,
`returnLoan` (a dated delta), `deleteLoan`. Their builders are `loanCreate`,
`loanUpdate`, `loanReturn`, `loanDelete` (`operations.ts`). The key of a loan created
offline stays `ref:<uuid>` after the replay.

**Offline refusals** (`LoanRefusedError`, `LentDeckError`, nothing is queued):
"Moi" as the person, inconsistent dates, a draw beyond the free copies of a
storage place or the real non-lent copies of a deck, a return beyond what is running. D12 is
judged by the twin `loanRules.ts` (common cases `backend/tests/fixtures/lent_deck_cases.json`)
at `createGame`, `updateGame` (table or tournament changed), `updateTournament`
(tier or dates) and at the writing of a loan from a deck (D15: the whole tournament;
D16: my row only). The server remains the authority.

**Projection.** `Projection.loans` (`LocalLoan`, lines, returns, `outstanding`,
`running`); `LocalDeck.lentCount` and `LocalDeckCard.lentQuantity` (copies of the deck
lent, still counted in the deck); a draw from a storage place leaves its
free count; D14 moves the surplus of a deck line lowered below its lent copies to "Non
rangé"; the deletion of a storage place carries its lent lines over there. In
`projectStockLines`, a zone `{ kind: "loans" }` ("My loans", `lent` + `borrowed`);
`LocalStockLine.borrowed` counts borrowings, never counted in the free copies (offered to a deck separately since D24, further below); the sum of the
zones equals owned + borrowed.

**Reads for the screen**: `useLocalLoans`, `useLocalLoan`, `useOverdueLoans`
(`readOverdueLoans`, `overdueLoans`, local date by `todayLocal`, D9: due date strictly
past and copies still out).

### Step C2: a borrowing that serves a deck, D20 and D12 at games

No new Dexie version: the `loans` store already kept `deckId` per line, and a
queue from before the update (a borrowing without a deck) replays as is.

**A borrowing can name a deck** (D19, C19 to C21). Its line keeps its `deckKey`; a
storage place on a borrowing line makes the operation inapplicable (R14). The projection of the
loans does not touch the decks: it gives `overlay.ts` the variation of the borrowed
copies per deck line (`LoanDeps.decks.borrow`), which lowers `proxyQuantity` on entry
and raises it on exit (return, deletion, modification), at the position of the operation
in the queue, without touching `quantity`. The exit restores `proxyAllowed` as a matter of course (D21), on
condition that the line still exists; the deck is marked as pending, as the server touches
its `updated_at`. A loan the mirror already contains does not lower the proxies a second
time ("the mirror is authoritative"). `LocalDeckCard.borrowedQuantity` and
`LocalDeck.borrowedCount` say how many copies are borrowed; the zone of a deck
in `projectStockLines`, `availableStock` and loans from a deck only count the
**owned** real copies (`quantity - proxyQuantity - borrowedQuantity`), the borrowed ones staying in
"My loans" (C20). `borrowedInDeck` and `lentFromDeck` (outgoing loans only)
count them.

**C23, before D14.** `releaseBeyondDeckLines` first makes the borrowed copies that the
line no longer holds leave the deck (onto a line of the same borrowing without a deck, the most recent first, the
returns staying on the original line, no proxy put back), then moves the lent ones against the
owned real copies that remain.

**D23 (step A3, 2026-12-23).** A borrowed card that leaves a line kept in the deck leaves
a proxy there. The layer has no rule of its own for that: it is the interface's write
that carries the proxy (the gesture, plus one copy and one proxy per borrowed card that leaves, step
D3, the "−" at 1 included, which writes (1, 1) instead of removing the line), and `saveDeckCard` already files `deck.update { proxyAllowed: true }` before any line that
adds proxies, in the same transaction. The projection applies the permission, then the
line, then the C23 pass above, which makes the card leave like the server. A
`deck_card.delete` (explicit removal) of a line holding borrowed cards keeps the effect
of C23, without touching `proxyAllowed`. Common case table `backend/tests/fixtures/borrowed_swap_cases.json`.

**Limit (Lot 17).** On entry of a borrowing, the server withdraws `proxy_allowed` from a deck that
the card makes "Complete" (D21). The status being computed by the server and not recomputed
offline, the device keeps the status "In preparation" and the permission until the
sync, as for any line write; the exit, for its part, restores the permission
at once.

**Offline refusals** (`LoanRefusedError`, before the queue): a borrowing for an archived,
deleted deck or one absent from the device, or without enough proxies of the printing (the difference
between the copies wanted and those the modified loan held there); a storage place on a
borrowing. An exit is never refused. `checkLoanReturn` designates the line of a borrowing by
its deck.

**D20 and D12 at their trigger** (`guardChampionship`, `ProxyDeckError` / `LentDeckError`).
The twin of D20 is `proxyRules.ts`, on the common table
`backend/tests/fixtures/proxy_deck_cases.json`; `proxyDeckProblems` feeds it with the
**projected** state of the deck (its proxies of today, the borrowing lines returned or not that
serve it). Only the deck of my row (D16), on creating a tournament game and on the
modification that brings the game into a tournament, changes it, or changes the deck of my
row (C26); D12 follows the same trigger for games (C27), and its own for
tournaments (tier or dates), while D20 only rejudges a tournament when its tier **enters**
the three championships. If both refuse, `LentDeckError` carries both messages,
D12 first (the text and the count: see "Championship refusals", further below).
D22: D20 does not check a tournament whose last day is strictly before the device's
day (`clock.now()`, injectable through `options.clock`); D12 stays exact. A deck unknown to the
device (deleted) is not judged: the server judges it on its frozen lines at replay.

**Refresh.** Decks and loans are read and replaced **in a single
transaction** (`refreshDecksAndLoans`, two steps of the report, "decks" then "loans", after
the storage places, the players and the venues), with the removal of the settled `deck.*` and `loan.*`
operations: a borrowing that serves a deck changes `proxy_quantity`, and two transactions
would have applied twice, for a moment, a settled operation on a snapshot that
contains it. If `GET /prets` fails, the decks are replaced anyway and the error is
reported under "loans", the loans mirror keeping its state.

**Sync screen**: `describeOperation` names the deck of a borrowing ("pour le deck
« Banu »"), of a loan drawn from a deck ("depuis le deck …"), of a return from the deck's
line and of the cards and returns of a `loan.update`.

## Borrowed cards in a deck in one gesture (D24, v2.5.1)

A borrowed card that serves no deck enters one through a proxy line, which
the borrowing replaces at once (C19), in **a single transaction** of the queue.
No Dexie version, no new `/sync` type.

**Reading what is offered.** `borrowedSources(loans)` (pure, to be fed with
`useLocalLoans`) returns one `BorrowedSource` per borrowing and printing: `loan`,
`cardId`, `languageCode`, `cardSetId`, `quantity` (without a deck), `playerKey`,
`lentOn`, the oldest borrowing first. `unservedLines(loans, cardId)` returns
the same copies line by line, and `splitIntoDeck(loan, index, count,
deck)` the list of the lines of a borrowing once split.

**Writing.** `borrows?: BorrowIntent[]` (`{ loan, cardId, languageCode,
cardSetId, quantity }`) on `importDeck`, `refreshDeck`, `serveDeckFromStock` and
`saveDeckCard` (`DeckCardSaveInput`). The rule for the caller: the lines it
writes (`lines`, `saved`, `takes`, or the line of `saveDeckCard`) count the
borrowed copies **as proxies**. A proxy already there is replaced without writing the
line: `serveDeckFromStock(deck, { borrows })`.

```ts
// One more borrowed copy, new line.
await actions.saveDeckCard(deck.key, {
  cardId, languageCode, cardSetId, quantity: 1, proxyQuantity: 1,
  borrows: [{ ...source, quantity: 1 }],
});
```

**Order** (`appendBorrows`, `vtes/loanDeck.ts`): the deck writes
(permission, proxy lines, transfers, takes), then one `loan.update` per
borrowing, all splits together, then `deck.update { proxyAllowed: false }` if the
deck did not allow proxies before the gesture and keeps none. The borrowing
goes after the take, which writes an absolute proxy quantity.

**Refusals.** `LoanRefusedError`, nothing queued: borrowing absent or outgoing, more
copies than the borrowing has without a deck (read on the projection from **before** the
gesture), deck archived or absent, not enough proxies of the printing (read on the
projection augmented with the preceding writes, `readProjection(db, after)`).

**At replay**, each operation has its verdict: a refused borrowing leaves the line
in proxy and the borrowing without a deck, to be redone from “Take from stock”. The queue
can be cut between the line and the borrowing without changing the result.

## Championship refusals (D25, v2.5.1)

With no new field in the contract, no Dexie version, no `/sync` shape.

**D12 count** (C47, `vtes/loanRules.ts`): `LentCopies { lentOn, quantity,
returns }`, `lentCopiesDuring`, `tournamentLentCount`, and `lentDeckIssues` which
takes `LentCopies`. A line counts its quantity minus the returns made at the
latest on the first day common to the line and the tournament. Backwards (C52),
`checkRecordedGames` returns one reason per deck and per tournament, on the lines
of the written loan only.

**Messages** (C48, C49): « N carte(s) prêtée(s) » and « N carte(s) proxy »,
identical to the server. The `message` of `LoanRefusedError`, `LentDeckError` and
`ProxyDeckError` separates the reasons with `\n`, D12 before D20; `reasons` and
`problems` remain lists.

**Display** (C50): `refusalLines(message)` (`vtes/refusalLines.ts`) returns an
array of reasons (`RefusalLine`), each an array of `RefusalSegment
{ text, strong }`. It serves local refusals (`error.message`) as well as those of the
server (`rejection-reason`). The tests read the "messages" section of both
case tables.

## Versioning of the IndexedDB schema

An IndexedDB database has a single version number for all its tables. The current
schema is version 12 (versions 7 to 12 are described below; 11, in Lot 14b,
adds `loans`); up to 6: 1 (`CORE_STORES_V1` plus `VTES_STORES_V1`), 2 which
adds `settled` (`CORE_STORES_V2`), 3 and 4 of Lot 4 (`VTES_STORES_V2`,
`VTES_STORES_V3`), 5 of Lot 7 (`VTES_STORES_V4`: `players`, `venues`,
`tournaments`, `games`, an addition of stores without key change, hence a single
step and no data lost), then 6 of the Search lot (`VTES_STORES_V5`:
`cardDetails`, same form of addition). Dexie multiplies the number by 10: version 6
is IndexedDB version 60. `OfflineCoreDb` closes its connection when another
tab upgrades the version (`versionchange` event): without that, the upgrade
would stay blocked as long as an old tab is open. To evolve the schema in normal times, add a
`this.version(n + 1).stores({...})` with only the modified tables, and an
`.upgrade()` if data must migrate. Never rewrite a version already
delivered: browsers have already opened the database.

**Versions 7 to 10.** 7 (Lot 8, `deckVersions`, `cardDetails` emptied), 8 (Report
lot, `reportVersions`), then the two steps of Lot 14: **9** adds
`inventories` and deletes `stock` (`VTES_STORES_V8`), **10** recreates `stock` with the
storage place at the head of its key (`VTES_STORES_V9`) and empties `decks`, which gains `inventoryId`.
The core's stores (queue, settled operations, mappings) are not touched:
a queue pending on a phone survives the upgrade and replays without loss, its
`stock.*` without a storage place targeting "Unsorted" as on the server
(`tests/unit/offline/vtesLot14Db.test.ts`). The emptied mirrors are reloaded at the first
refresh; in the meantime, the queue is read over a provisional "Unsorted".
**Old shell against an upgraded database:** a tab left on the code from before the lot
reopens the database at the installed version, reads its queue as before, but can no longer
rewrite `stock` under the old key (the write is refused): it cannot overwrite one
storage place with another.

**Version 12 (Lot 19).** `tutorialProgress` (`VTES_STORES_V11`, key `tutorialKey`): an addition of a
store, without `upgrade`. Nothing is emptied, neither mirror nor queue: a queue pending on a
phone replays without loss after the upgrade, and the tutorials mirror is empty until the
first refresh (`tests/unit/offline/vtesLot19Tutorials.test.tsx`).

**Special case: changing the primary key of a table.** IndexedDB does not allow
modifying the `keyPath` of an existing store; Dexie raises `Not yet support for
changing primary key` if one tries it in a single version step. Lot 4 needed
it for `stock` and `deckCards` (the set is added to their key): the only way
is to delete the store in one step (`{ stock: null }`) then recreate it with
its new key in the next (`db.ts`, `VTES_STORES_V2` then `VTES_STORES_V3`,
declared as version 3 then 4). Both steps run in the **same** upgrade
transaction for a browser that opens the database for the first time, and one after
the other for a browser that already has an earlier version. No
need to plan a special case for either. A store of which only the
*shape* of rows changes (one more field, like `cards.cardSetIds` or
`decks.proxyAllowed` in Lot 4), without a key change, does not need to be
deleted: an `.upgrade()` that empties the table is enough to discard the incomplete
rows, the next refresh reloads them in the shape of the contract.

**Note for Barrin (D4, `docs/lots/04-inventaire/plan.md`).** A contract change
that makes a new field **mandatory** (here `card_set_id`) breaks any operation
left in the queue of a client that has not yet updated its application: the
server refuses it with a 422 (missing field), and the engine's bisection isolates it like
any malformed operation. gurchon-hall could afford this break
without a transition period (D4: empty development database, no real user).
On a database in service, the order to respect is the reverse: declare the new
field **optional** on the contract side while deployed clients empty their
queue, and only then make it mandatory. Which the idempotency fingerprint
(`schemas/sync.py`, `fingerprint`, `exclude_unset=True`) directly allows: it
covers only the fields actually sent, so an old operation without the
new field keeps the same fingerprint as long as it is not replayed with a different
body.

## Service worker

`registerServiceWorker.ts` imports `virtual:pwa-register`, provided only by Vite's PWA
plugin: the barrel `offline/index.ts` therefore does not re-export it (it would not be importable
under vitest). The app imports it directly: `import { registerServiceWorker } from
"./offline/registerServiceWorker"`.

API routes have no `/api` prefix, so nothing distinguishes them from a route of
the app. `apiRoutes.ts` lists them, and `vite.config.ts` makes them the
`navigateFallbackDenylist`: a navigation to `/sync` never receives the HTML
shell. `/vdb` (Lot 9, reading a VDB deck through the server) entered it with its route. The queue's `fetch` calls are not intercepted (no `runtimeCaching`),
and the precache only carries the build files. A test compares the list with
`contracts/openapi.json`: a new resource in the contract without an entry here makes
the suite fail.

**Update in `prompt` mode (Lot 12, A6).** A new installed version waits
(`registerType: "prompt"`). `onNeedRefresh` offers it to the `appUpdateStore` store, with the
function that installs it and, when `loadReleaseNotes` is provided, the notes of the
release served (`releaseNotes.ts`: `GET /release-notes.json`, outside precache and outside
HTTP cache, 5 s at most, `null` on any failure; the playbook writes this file at
production deployment, `docs/reference/deploiement.md`). `ReleaseNotes` is
`{ tag, releases }`: the releases strictly more recent than the shell and at
most equal to `tag`, compared by their numbers. `loadReleaseJournal()` returns all
the releases of the file for `#/compte/versions`; the last copy read stays in
`localStorage` (`gurchon:release-notes`), outside Dexie, and serves when the read
fails. At installation, `updateSW()` sends `SKIP_WAITING` to the waiting service worker,
which only takes over on that message (no `clientsClaim`). When it does
take over, the plugin reloads **each tab** that had seen it waiting; a safety net reloads
the page as a matter of course after `RELOAD_FALLBACK_MS` (10 s) if nothing has, so that a
device does not stay on the old shell without knowing it.

**Seeing a new version quickly (Lot 14).** The browser only looks for a new
service worker at a full page load, and the hash router does
none: a tab left open only saw it at the hourly check. `versionProbe.ts`
reads `GET /health` every 5 minutes (tab visible, device online), on return
to the tab and when the network returns (at most once every 30 s). As soon as the server
version differs from `__APP_VERSION__`, it calls `registration.update()`, then every
minute as long as the gap lasts and no version is offered. The hourly check
remains as a safety net. This only applies from a shell that carries the probe: a
device on v1.2.2 sees v2.0.0 at the latest one hour after opening the tab.

`useAppUpdate()` returns a view (`appUpdateViewOf`, pure function):

| View | When | The popup (a banner until 2026-12-09) |
| --- | --- | --- |
| `hidden` | no version, or “Later” | nothing |
| `waiting` | a version is waiting and `pending > 0` | the notes, "will install once your N entries are synced", “Update” inactive; `online` and `authRequired` to say why the sending is not progressing |
| `ready` | a version is waiting, queue emptied of its pending entries | the notes, then “Update”; `rejected` counted, not blocking |

Both visible views carry `notes` (`ReleaseNotes` or `null`). The popup is
modal: “Later”, the cross or Esc close it.

`apply()` does nothing outside `ready`: an entry that arrived between the display and the click
is not followed by an installation. “Later” lives in memory and only lasts
until the next start. Why wait for the queue: the lots that will change Dexie
or the shape of `/sync` operations know how to replay the old shape, but an
update has no reason to depend on it. Transition: a device left on v1.0 has a
service worker in `autoUpdate`, which installs v1.1 by itself one last time.

Chunks loaded on demand (since v2.0.0): when the new version takes
over, its service worker removes the old one's chunks from its cache. A page
still open on the old version may request one before reloading; it then
comes from the server, which keeps the `assets/` files of previous builds
for 90 days and returns 404 for a missing file (`react_frontend` role,
`docs/reference/deploiement.md`). Without this relay, the page stayed blank until the
next reload (staging, 2026-12-09).

Consequence for the UI: do not name a client route like an API resource
(`/decks`), it would no longer open offline on a reload. Prefer a
dedicated prefix or a hash router.

## Known limits

- `bundle.deposit` is not projected into the reads: the content of the product is not
  cached. The matching stock appears at the refresh that follows the
  sync.
- The mirrors are refreshed in full, not by delta, with one exception: the
  tables of games (Lot 7), reread only if `updated_at` has changed. For the size
  of this project it is of no consequence; to be reviewed if Barrin has larger volumes.
- Lot 7: the list of games is read in one request, but the tables in one per new or
  modified game (serial), and the tournaments in one per tournament at each
  refresh. A first load of a long history is therefore slow; what follows only
  costs what has changed.
- Lot 7: the counters of players and venues, and the decks admitted in the final, do not follow
  the queue; they become exact again at the refresh.
- The local sorting of names follows the folded rule of the API since Lot 12; like it,
  it leaves œ, ł or ø, which do not decompose, after z. Beyond the Basic Multilingual
  Plane, JavaScript compares UTF-16 units and SQLite UTF-8 bytes: a name
  outside this plane could sort differently on both sides (none in the catalogue).
- Lot 6: the mechanics (pause, per-account database, adoption, purge) are tested here at the
  package level. `features/auth/`, outside this package, consumes
  `SyncStatus.authRequired` and `RefreshReport.authRequired` for the sign-in wall and
  banner ("Multi-account and authentication pause"); it has its own tests
  (`frontend/tests/unit/features/auth/`) and three end-to-end scenarios against the
  real back end (`frontend/tests/e2e-real/lot6-comptes.spec.ts`).

## Interface language of the account

```ts
actions.setAccountLocale(locale: Locale): Promise<Entry>   // queues `account.set_locale`
actions.setAccountCardLanguage(languageCode: string): Promise<Entry>   // queues `account.set_card_language`, updates the local account copy
```

It resolves once the operation is stored: a language change may then reload the page. See
`features/language/accountLocale.ts` for the reverse direction (account to device).
