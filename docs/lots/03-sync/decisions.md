# Decisions: Lot 3, Offline-first

> Status: closed, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation retouched on 2026-11-29
> Lot: Lot 3, Offline-first
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

This text is frozen in substance: only its punctuation (em dashes, bold in
bullets) was retouched on 2026-11-29. A decision replaced since then stays here, with its “*Amended*” or
“*Settled*” note of the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during Lot 3:

- **`/sync` contract**: an offline entry goes into an IndexedDB queue; when the
  network returns, the client sends this queue as one ordered batch and receives a verdict per
  operation. Nothing else comes back down: after a synchronisation, the client is
  online by construction and refreshes what interests it through the existing `GET`s. Each
  operation carries an `operation_id` drawn by the client **at entry**, never regenerated;
  the server logs it (`sync_operation`, §6) with a fingerprint of the received body. A
  key already decided is not reapplied: stored verdict, outcome `replayed`. A key
  already seen with a different body is a collision, not a replay (`mismatched_replay`).
  Full brief, kept up to date by the contract architect: `docs/reference/sync.md` (the Lot 3 brief remains `docs/lots/03-sync/brief.md`).
- Conflict policy: the queue is authoritative, the invariants are law. Last write
  wins (the upserts carry the complete desired state, not a delta), no arbitration on
  the clock; the only refusals are those the server would already have raised online
  (proxy not allowed, insufficient copies, archived deck, colliding discriminator…).
  A refusal never interrupts the batch: the following operations are applied. Three
  outcomes (`applied` / `replayed` / `rejected`); a conflict is an **error code**, not
  a fourth outcome: the outcome says whether the write took place, the code says why it
  did not. No optimistic guard (comparison of a version known by the client with
  the server version): a possible extension, not implemented.
- **Designating a deck created offline**: the client assigns it a `client_ref` (UUID),
  which the following operations of the same deck reuse. The
  `client_ref` → `deck_id` mapping is stored in the journal, not only for the duration of a request,
  and resolved ignoring the current state of the deck (renamed, archived or deleted since):
  replaying a creation always returns the same identity as originally. A `client_ref`
  already taken by an applied creation is refused as a conflict, with no write.
- **Per-batch write lock** (`backend/app/db/locking.py`, `serialized_writes`):
  `BEGIN IMMEDIATE` held for the whole batch, a savepoint per operation, a single
  final `COMMIT` that validates business effects and journal together: a bundle
  addition is therefore never applied without being logged. Closes the race between two concurrent
  batches (limit no. 1 above, *for batches*); measured at 4-5 ms per operation on
  a batch of 200. Specific to SQLite: `NotImplementedError` on another engine (the Postgres
  equivalent would be an advisory lock or `SELECT … FOR UPDATE`). If the lock is not
  obtained within 5 s, the route returns a 503 + `Retry-After`: nothing was applied, the batch can be
  resent identically without risk (§7).
- **Limit not closed, accepted**: the race between a `/sync` batch and an online
  write (`POST /decks/{id}/cartes`, `PATCH /stock/...`, which do not use the lock)
  remains open: closing it would serialise all the application's writes, judged
  disproportionate for this lot. Documented by an `xfail(strict=True)` test
  (`backend/tests/test_sync_online_race.py`), the second of the two `xfail` mentioned in
  point 3 above.
- **Offline layer** (`frontend/src/offline/`, packaged for Barrin: generic core
  `core/`/`react/` without dependency on the VtES domain, `vtes/` adapter): Dexie database,
  queue (`Outbox`), replay engine in batches of 200 triggered by the network
  returning, the foreground, start-up or a manual action, with backoff (1 s to 60 s,
  never less than the received `Retry-After`) and bisection on a 422 to isolate only
  the faulty operation. A `settled` table retains the decided operations until
  the local mirror reflects them, to prevent a deck or a stock quantity from
  disappearing a moment after its synchronisation. Local search reproduces
  `fold_text` (`docs/lots/00-02-socle/decisions.md`) identically, including its two JS/Python gaps
  (`casefold()` vs `toLowerCase()`, `\p{M}` vs `unicodedata.combining()`), filled by
  tables generated from the Python code (`frontend/src/offline/tools/`). Detail of the package
  API: `frontend/src/offline/README.md`.
- **First business UI**: collection and decks, on a hand-written hash router
  (`frontend/src/app/routes.ts`), no client route bears the name of an API
  resource (`/decks`, `/stock`…), otherwise it would no longer open offline on
  reload (service worker denylist, `docs/lots/00-02-socle/decisions.md`). Every write goes through
  `useVtesOffline().actions`, never through a blocking call. The legality of a deck remains
  an online read (computed on demand, `docs/lots/00-02-socle/decisions.md`): unavailable offline,
  displayed with a warning when the deck has unsynchronised changes.
- **Fallback to `XX` for an unknown language**: decided on the client side only, in the
  offline queue. The server keeps answering `not_found` for a language missing
  from the `language` table (as online, `docs/lots/00-02-socle/decisions.md`): no new rule on the API side.
- **`bundle.deposit` not idempotent on direct call, safe through `/sync`**: replaying an
  addition through the queue no longer double counts (verdict stored in the journal), but
  `POST /bundles/{id}/stock` called outside the queue remains as it is (adds on each call).
