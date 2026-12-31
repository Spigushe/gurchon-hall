# `POST /sync`: the offline queue contract

> Status: closed, Lot 3 brief, restored on 2026-11-28 to its state at the end of the lot (commit `d98f6c6`), punctuation retouched on 2026-11-29
> Lot: 3, Offline-first
> See also: [reference/sync.md](../../reference/sync.md), which has followed `/sync` since then, release by release

Starting brief of Lot 3, written by the contract architect before any
implementation. It describes what the route promises; the service that will keep that promise
falls to the backend, the queue that will feed it to the offline layer, and both
read the same text. The formal description is in
`contracts/openapi.json` (schemas `SyncRequest` / `SyncResult`) and in the
docstrings of `backend/app/schemas/sync.py`.

State at the time these lines are written: the route is served by
`app.services.sync`, the idempotency journal exists, the batch is processed under
a write lock, and the TypeScript client is generated from the contract. The 501
of the very first days has disappeared, as planned.

## What `/sync` does, and what it does not

An entry made at the club without a network goes into an IndexedDB queue. When
the connection returns, the client sends this queue to `/sync` as an ordered
batch, and receives a verdict per operation. That is all. Nothing comes back down
other than verdicts: after a synchronisation, the client refreshes what
interests it through the existing `GET`s, since it is online by
construction. A downward delta of the “what has changed since?” kind
would make no sense here, where the server only moves under the action of this single
client.

The scope is limited to the resources that already exist: the collection, the
decks, their composition, adding a product. Eight types of operations:

| `type` | Online equivalent |
| --- | --- |
| `stock.upsert` | `POST` or `PATCH /stock` |
| `stock.delete` | `DELETE /stock/{card_id}/{language_code}` |
| `deck.create` | `POST /decks` |
| `deck.update` | `PATCH /decks/{id}` (archiving included) |
| `deck.delete` | `DELETE /decks/{id}` |
| `deck_card.upsert` | `POST` or `PATCH /decks/{id}/cartes` |
| `deck_card.delete` | `DELETE /decks/{id}/cartes/{card_id}/{language_code}` |
| `bundle.deposit` | `POST /bundles/{id}/stock` |

The catalogue is not in it: it only moves through the krcg import. Nor are
languages, `POST /langues` remaining an online write (see the open points).
Games and tournaments wait for Lot 4; listing them here before they
have a route would be promising a synchronisation with no destination.

Two differences of vocabulary from REST. First, `upsert`: a replayed queue
does not know what the server already holds, so the operation creates or
replaces, and the payload carries the complete desired state. Then, no
archiving operation: archiving is `deck.update` with `archived`,
exactly as online.

For the rest, the payload is that of the corresponding route, reused
as it is (`CardCopyCreate`, `DeckCreate`, `DeckUpdate`, `DeckCardCreate`,
`BundleDeposit`). The frontend therefore has only one shape to write, store and
test, online and offline alike.

## Idempotency keys

Each operation carries an `operation_id`, a UUID that the client draws **at
the moment of entry**, not at the moment of sending. This is the most
important point of the lot: it, and it alone, distinguishes “the user
added the same product twice” from “the network cut out and the client replayed
the same addition”.

The server logs each verdict in `sync_operation`
(`backend/app/models/sync.py`), indexed on this key. A key already decided
is not reapplied: the server returns the stored verdict, and the outcome becomes
`replayed`. This is what makes `bundle.deposit` safe to replay, where
`POST /bundles/{id}/stock` adds on each call: known limit no. 2 of
`docs/lots/03-sync/decisions.md` is settled in this way, for the writes that go through the queue.

The journal also stores a fingerprint of the received body (sha256 of the
JSON representation of the supplied fields, sorted keys; recipe frozen in
`fingerprint()`). An already seen key that comes back with a different body is not
a replay but a collision, and returning the verdict of another request would be
more serious than refusing: this is the `mismatched_replay` reason. Corollary for
the client: never modify an operation already queued without giving it a
new key.

A batch cannot contain the same key twice, nor two creations sharing
the same client reference. The case is handled with 422, before any write: a
batch that contradicts itself signals a bug on the client side, and guessing which
of the two entries counts would be worse than refusing.

## Designating a deck created offline

A deck created without a network has no server identifier, and cannot
have one: its discriminator is drawn by the server, so its identity only exists
afterwards. The client therefore gives it a reference of its own, `client_ref` (a
UUID, never reused), which `deck.create` carries and which the following
operations reuse through `DeckRef` (`{"deck_id": 12}` or
`{"client_ref": "…"}`, one or the other, never both).

The reference → identifier mapping is stored in the journal, not
only for the duration of a request. Adding cards to the deck just created
therefore works just as well in the same batch as a month later, and even if the
client lost the response that gave it the identifier.

A reference is only reserved by an **applied** creation. A refused
creation leaves its trace in the journal without condemning the reference: the client
corrects its entry and replays, with a new idempotency key and the same
reference.

## Order of application

The operations of a batch are applied in the order received, and this order is
meaningful: a card can only be added to a deck already created. The client therefore sends
its queue in the order of entry, without reordering or compacting it.
A batch is capped at 200 operations; a longer queue is split, which
costs nothing since the keys and references survive from one batch to the next.

What orders nothing, on the other hand, is `recorded_at`. This field exists (timezone
mandatory, normalised to UTC), it is logged, and it documents when
the user acted. No rule rests on it: a phone's clock
drifts, resets itself all at once and travels with its owner. A
`recorded_at` in the future is accepted without a murmur: losing an entry because
the phone is two minutes ahead would be absurd.

## Conflict policy

Decided in Lot 3, in one sentence: **the queue is authoritative, the invariants are
law**.

The queue is authoritative. The upsert payloads carry the complete desired state, and
the server writes them without asking what it held before. Last
write wins, then, the order being that of the queue. This is the expected behaviour
of an entry really made at the club, that the network only
delayed. No version comparison, no clock comparison.

The invariants are law. An operation is only refused if the server would have
refused it online, and for the same reasons: insufficient copies, proxy
not allowed, archived or deleted deck, activation of an illegal deck, stock
entry still allocated. `/sync` neither relaxes nor tightens the rules of the services;
it goes through them.

A refusal stops nothing. The batch continues, each operation receives its verdict, and
the client keeps control to correct. The only chain consequence is
intentional: a refused creation makes unresolvable the operations that
designated it, refused in turn with the `unresolved_client_ref` reason.

What is not done: no optimistic guard of the “only apply if the
resource is still in state X” kind. The day two devices wrote to the
same database, a condition would have to be added per operation. The contract
would take it in without breaking, it would be one more optional field.

## What the server answers

One result per operation, in the same order as the request, plus three
counters and a `batch_id` that the server draws to link a client trace to what
was logged. The response to a processed batch is always a 200: a batch never
tips over as a block, and neither 404 nor 409 comes out of this route.

Each result carries an outcome (`outcome`) and, where applicable, a reason
(`error`). Only three outcomes: `applied` (written now), `replayed`
(the key was known, the verdict of the time is returned as it was, nothing was
redone) and `rejected`. A conflict is not a fourth outcome but an error
code, because two axes are better than one: the outcome says whether the write
took place, the code says why it did not.

The five reasons: `not_found` (the resource does not exist), `conflict` (a business
rule opposes it), `invalid` (invalid payload, typically after merging
with the existing line), `unresolved_client_ref` (the designated deck was never
created, or its creation failed) and `mismatched_replay` (same key, different
body). The `message` field repeats the service's text, the very one the
online route would have put in its 404 or its 409: it is made to be
displayed.

A `replayed` operation may well carry an error. It is the stored refusal,
returned identically.

The affected resource comes back as identifiers only (`resource`), not as
objects. Adding a product touches hundreds of collection entries, and
the client refreshes through the `GET`s. What it really needs here is the
`deck_id` assigned to a deck created offline.

## The two responses that decide nothing

Two codes come out of `/sync` without carrying a verdict on a single operation.
They resemble each other in that respect, and they must be confused neither with each other, nor
with a refusal.

**422, the batch is malformed.** Repeated idempotency key, deck designated both
by its identifier and by its reference, limit exceeded, unknown field:
Pydantic refuses before the service is called. Nothing was written, and
resending the same batch would be useless: the queue is what needs correcting.

**503: the write lock was not obtained.** A batch is processed under an
exclusive transaction (`app.db.locking`), taken before any read; if another
write holds the database beyond the SQLite driver's timeout (5 s
by default), the route returns a 503 in the `ErrorResponse` format
(`{"detail": "…"}`), with a `Retry-After` header in seconds, one
second, the lock only covering the duration of a batch. It is not a refusal,
it is a temporary unavailability: the lock is taken *before* the first
read, so the batch did not start, and **nothing was applied**.

The client retries after this delay and resends **the same batch, keys included**. The
resend is safe even in the edge case where the lock had in fact been taken and the
response lost on the way: the idempotency keys are there for that, the
operations already decided would simply come back as `replayed`. What must
absolutely not be done is to treat the 503 as a verdict: emptying the queue,
marking the operations as refused, or drawing new keys for them (this
last move would turn a safe replay into a double write).

## What the client must store

In IndexedDB, for each queued operation:

- the complete payload, in the exact shape of the contract (it is what
  will be sent, and it is what the fingerprint bears on);
- its `operation_id`, drawn at entry and **never regenerated**, including after
  a network failure, an application reload or a service worker
  update;
- its `recorded_at`, with the local timezone of the moment;
- its position in the queue, the order being meaningful;
- its local state: pending, sent, decided.

And, outside the queue, a `client_ref` → `deck_id` mapping table,
fed by the results. It is what allows the application to display
a deck entered offline even before it exists on the server side, then to
connect it to its real identity. A reference is drawn once for an object
and never reused, even between two installations.

On the return of a `replayed`, there is nothing more to do than on the return of an
`applied`: in both cases, the operation is decided and leaves the queue.
A `rejected` one must not be replayed as it is: the same key would return
the same refusal forever. It is an entry to correct, therefore a new
operation with a new key.

## Known limits of the lock (and two neighbouring ones)

**The lock closes one race, not all of them.** A batch is serialised with respect to
another batch: two concurrent `/sync` calls queue up behind each other, and the stock
accounting, “check then write”, known limit no. 1 of `docs/lots/03-sync/decisions.md` —
becomes safe between them. It is not safe with respect to the online routes:
`POST /decks/{id}/cartes`, `PATCH /stock/{card_id}/{language_code}` and their
neighbours write on an ordinary session, without going through
`serialized_writes`. An entry made in the interface while a batch is
synchronising can therefore still over-allocate an entry. No effect in
sequential single-user use, which is ours.

**The lock is specific to SQLite.** `serialized_writes` relies on
`BEGIN IMMEDIATE` and raises `NotImplementedError` on any other dialect, rather
than opening a block that would protect nothing. A migration to Postgres (§2 of
CLAUDE.md) would require the equivalent: an advisory lock
(`pg_advisory_xact_lock`) or a `SELECT … FOR UPDATE` on the
`card_copy` lines involved.

**`invalid` is not reachable through `/sync`.** The reason is in the contract because
it is on the services side (the 422 a service returns after merging with the existing
line), but no path of the queue produces it today: an upsert
payload carries the complete state, so `quantity` and `proxy_quantity` always
arrive together and the schema has already compared them. It stays declared: the
client must know how to read it the day an operation produces it, and removing
it to put it back later would cost a contract break.

**An unknown language is not folded on the server side.** An operation that
designates a language code absent from the table is refused `not_found`, as
`POST /stock` would refuse it online. The fallback to `XX` (“other”) described
below is the responsibility of the client queue, at the moment of entry: the
server does not guess what the user meant.

## Open points, to be settled later

A language unknown to the server cannot be born offline, `POST /langues`
having no equivalent in the queue. An entry in a missing language must
fall back to `XX` (“other”), even if it is corrected online. The list of
languages stays open on the database side, so nothing forbids adding
`language.create` later if usage calls for it.

Routing online writes through the same lock remains to be decided. This would
close the last race described above, at the price of serialising
all the application's writes: a high price as long as a single user
writes, to be reconsidered if that is no longer the case.

Finally, a rollback of migration `8cc70f4bbbcc` drops the journal.
A queue already synchronised and replayed afterwards would be reapplied, product
additions included. Empty the queue on the client side before any `downgrade`.
