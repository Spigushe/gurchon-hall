# Tracking of `POST /sync`

> Status: reference, updated at each release that touches `/sync`
> Lot: 3 (creation), then each lot or version that changes it
> See also: [routes.md](routes.md), [../lots/03-sync/brief.md](../lots/03-sync/brief.md) (Lot 3 brief), `frontend/src/offline/README.md`, `contracts/openapi.json`

This file follows the contract of the offline queue from one version to the next. It
takes over, on 2026-11-28, the text that `docs/lots/03-sync/brief.md` had accumulated
from Lot 3 to Lot 9, then completes it up to v2.0.0. The Lot 3 brief itself
has been returned to its state at the end of its lot. The formal description stays in
`contracts/openapi.json` (`SyncRequest`, `SyncResult`) and in
`backend/app/schemas/sync.py`; the service is `app.services.sync`.

**Upkeep of the file.** Any release that changes an operation shape, a type,
an error code or a side effect of an operation adds a line to the
log below and, if need be, a section at the end of the file. A release that
does not touch `/sync` adds nothing.

## State in v2.9.0

- 35 operation types (32 in v2.8.0, 30 in v2.6.0 to v2.7.1, 29 in v2.5.0 and v2.5.1, 25 in v2.4.0, 24 in v2.0.0, 20 in
  v1.2.2), one per write of the collection, storage places, decks,
  loans, play, tutorials, account languages and card scan, over 13 resource kinds: table of Lot 3
  below for the first eight, table of the section “Lot 7” for the
  next twelve, section “Lot 14” for the next four, section
  “Lot 18” for `deck_card.reprint`, section “Lot 14b” for the four
  `loan.*`, section “Lot 19” for `tutorial.record`, section “Account language”
  for the two language types, section “Card scan” for the last three.
- 3 outcomes (`applied`, `replayed`, `rejected`) and **5 refusal codes**
  (`not_found`, `conflict`, `invalid`, `unresolved_client_ref`,
  `mismatched_replay`), one verdict per operation in a 200 response; since v2.8.0, a
  refusal also carries optional details (`reason`, `params`, `causes`), section
  “Details of a refusal”.
- Outside verdicts: 401 (no session), 422 (malformed batch), 503 +
  `Retry-After` (lock not obtained); in all three cases nothing was applied.
- Batch capped at 200 operations, applied in the order received under a write
  lock, with one savepoint per operation and a single `COMMIT`.
- Idempotence and client references per account since Lot 6.
- Outside the queue: `POST /langues`, shared links (Lot 13), the link and the
  online settings of the report, `PATCH /moi` (v1.2.2) and all
  reads.

## Change log

| Version | Lot | Change to `/sync` | Section |
| --- | --- | --- | --- |
| before v1.0.0 | Lot 3 | route created: eight types, `sync_operation` journal, lock per batch | body of the document |
| before v1.0.0 | Lot 4 | `proxy_allowed` carried by the deck; `card_set_id` required wherever `language_code` appears, without compatibility | “Lot 4, pass B” |
| before v1.0.0 | Lot 4b | `acquired_quantity` on `deck_card.upsert` | “Lot 4b” |
| before v1.0.0 | Lot 6 | session required, journal, keys and references per account | “Lot 6” |
| before v1.0.0 | Lot 7 | twelve more types (players, venues, tournaments, games), twenty in all | “Lot 7” |
| before v1.0.0 | Lot 8 | optional opposing deck fields and `refreeze_decklists`; archetype closed to six codes | “Lot 8” |
| v1.0.0 | Lot 9 | optional `vdb_deck_id` in `deck.create` | “Lot 9” |
| v1.1.0 | Lot 12 | no shape changed; session renewal outside the lock; `sync.batch` log line | “Lot 12” |
| v1.2.0 | Lot 13 | `deck.delete` removes the deck's live links | “Lot 13” |
| v1.2.1 | Report | `report` field of `tournament.update`; `tournament.delete` refused while a report exists | “Report” |
| v1.2.2 | Usage feedback | `include_my_notes` box in `report` | “v1.2.2” |
| v2.0.0 | Lot 14 | four more types (storage places and transfer), twenty-four in all; optional storage place on `stock.*` and `bundle.deposit` | “Lot 14” |
| v2.2.0 | VDB import | no shape changed; six-step write order of the import, of the update from VDB and of “Take from collection” | “VDB import lot” |
| v2.3.0 | Lot 17 | no shape changed; `status` of `deck.create` and `deck.update` deprecated, accepted and without effect (status computed at read time); no more refusals for illegality | “Lot 17” |
| v2.4.0 | Lot 18 | one more type, `deck_card.reprint` (change the printing of part of a line, in one block), twenty-five in all; no existing shape changed; journal CHECK widened by R21 | “Lot 18” |
| v2.5.0 | Lot 14b | four more types (`loan.create`, `loan.update`, `loan.return`, `loan.delete`), twenty-nine in all, `loan` kind and `loan_id` column in the journal (R22); no existing shape changed; D12 and D20 add a `conflict` reason to `game.*` and `tournament.update`; a borrowing line can name a deck (D19); the “−” of a line that holds borrowed cards writes a proxy there, the permission first, without a new shape (D23) | “Lot 14b” |
| v2.5.1, in production since 2026-12-29 | loan follow-ups | no type changed; an optional field, `base_lines`, added to `loan.update`: the server only rewrites the lines the action changed, and returns `conflict` without writing anything if one of them has changed elsewhere since (D37); a borrowed card enters a deck through a proxy line then a `loan.update`, last in the transaction (D24); the reasons of a refusal are separated by a line break, and D12 and D20 state their number of cards (D25) | “v2.5.1” |
| v2.6.0, in production since 2026-12-30 | Lot 19 | one more type, `tutorial.record` (outcome of a tutorial, per account), thirty in all, and one kind, `tutorial`; no existing shape changed; journal CHECKs widened by R23 | “Lot 19” |
| v2.7.0, in production since 2026-12-31 | Lot 20 | no type changed; an optional field, `played_decklist`, in `game.create`: the list played with the deck of my row | “Lot 20” |
| v2.8.0, in production since 2026-12-31 | Lot 21 | two more types, `account.set_locale` and `account.set_card_language`, thirty-two in all, and one kind, `account`; a refusal gains `reason`, `params` and `causes`, all optional and stored in the journal (R24); no existing form changed | "Account language", "Details of a refusal" |
| v2.9.0, in production since 2027-01-01 | Lot 22 | three more types, `scan.confirm`, `scan.delete` and `account.set_scan_sharing`, thirty-five in all, and one kind, `scan`; no existing form changed; journal CHECKs widened by R25 | "Card scan" |
| v2.10.0, in preparation | Lot 23 | five more types, `scan.confirm_deck`, `scan.confirm_loan`, `scan.confirm_return`, `loan_draft.save` and `loan_draft.delete`, forty in all, and one kind, `loan_draft`; no existing form changed; journal CHECKs widened by R27 | "Card scan for decks and loans" |

Lots 3 to 8 were delivered before the first release (v1.0.0, 2026-11-17).

## What `/sync` does, and what it does not

An entry made at the club without a network goes into an IndexedDB queue. When the
connection returns, the client sends this queue to `/sync` as an ordered
batch, and receives a verdict per operation. That is all. Nothing comes back
down but verdicts: after a sync, the client refreshes what
interests it through the existing `GET`s, since it is online by
construction. A downward delta of the kind “what has changed since?”
would make no sense here, where the server only moves under the action of this single
client.

The scope is limited to the resources that already exist: the collection, the
decks, their composition, adding a product. Eight operation types:

| `type` | Online equivalent |
| --- | --- |
| `stock.upsert` | `POST` or `PATCH /stock` |
| `stock.delete` | `DELETE /stock/{card_id}/{language_code}/{card_set_id}` |
| `deck.create` | `POST /decks` |
| `deck.update` | `PATCH /decks/{id}` (archiving included) |
| `deck.delete` | `DELETE /decks/{id}` |
| `deck_card.upsert` | `POST` or `PATCH /decks/{id}/cartes` |
| `deck_card.delete` | `DELETE /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}` |
| `bundle.deposit` | `POST /bundles/{id}/stock` |

The catalogue is not there: it only moves through the krcg import. Languages are not
either, `POST /langues` remaining an online write (see the open points).
Games and tournaments were waiting for Lot 7: listing them here before they
had a route would have promised a sync without a destination. They
arrived with their routes, and twelve more types take `/sync` to twenty (see
the section “Lot 7” at the end of the document).

Two differences of vocabulary from REST. First, `upsert`: a replayed queue
does not know what the server already holds, so the operation creates or
replaces, and the payload carries the complete desired state. Then, no
archiving operation: archiving is `deck.update` with `archived`,
exactly as online.

For the rest, the payload is that of the corresponding route, reused
as is (`CardCopyCreate`, `DeckCreate`, `DeckUpdate`, `DeckCardCreate`,
`BundleDeposit`). The front end therefore has only one shape to write, store and
test, online as offline.

Since Lot 4 (pass A), the proxy permission belongs to the deck and no
longer to the collection entry. `deck.create` and `deck.update` carry it
in `data.proxy_allowed` (`DeckCreate`: optional, `false` by default;
`DeckUpdate`: optional, not nullable). `stock.upsert` no longer carries it:
`CardCopyCreate` has lost the field, without a compatibility period (decision D4,
`docs/lots/04-inventaire/plan.md`). An old `stock.upsert` operation that
still contained it would be refused with 422 (unknown field), and the client's
bisection would isolate it.

Since Lot 4 (pass B), a collection entry is designated by card ×
language × set. `card_set_id` is **required** wherever
`language_code` appears: in `data` of `stock.upsert` (`CardCopyCreate`) and of
`deck_card.upsert` (`DeckCardCreate`), and flat in `stock.delete` and
`deck_card.delete`. Same rule as for the proxy, without a compatibility
period (D4): a queued operation without `card_set_id` is refused with
422 and isolated by the bisection. `bundle.deposit` does not change, the set
coming from the product. The detail is in the last section of this document.

## Idempotence keys

Each operation carries an `operation_id`, a UUID that the client draws **at
the moment of entry**, not at the moment of sending. This is the most
important point of the lot: it, and it alone, distinguishes “the user has
added the same product twice” from “the network dropped and the client replayed
the same addition”.

The server records each verdict in `sync_operation`
(`backend/app/models/sync.py`), indexed on this key. A key already decided
is not applied again: the server returns the stored verdict, and the outcome becomes
`replayed`. This is what makes `bundle.deposit` safe to replay, where
`POST /bundles/{id}/stock` adds at each call. Known limit no. 2 of
Lot 2 (`docs/lots/00-02-socle/decisions.md`) is settled this way, for writes that
go through the queue.

The journal also stores a fingerprint of the received body (sha256 of the
JSON representation of the supplied fields, sorted keys; recipe frozen in
`fingerprint()`). A key already seen that comes back with a different body is not
a replay but a collision, and returning the verdict of another request would be
more serious than refusing: that is the `mismatched_replay` reason. Corollary for
the client: never change an operation already queued without giving it a
new key.

A batch cannot contain the same key twice, nor two creations sharing
the same client reference. The case is handled with 422, before any write: a
batch that contradicts itself signals a client-side bug, and guessing which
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
therefore works as well in the same batch as a month later, and even if the
client lost the response that gave it the identifier.

A reference is only reserved by an **applied** creation. A refused creation
leaves its trace in the journal without condemning the reference: the client
corrects its entry and replays, with a new idempotence key and the same
reference.

## Order of application

The operations of a batch are applied in the order received, and this order is
meaningful: a card can only be added to a deck already created. The client therefore
sends its queue in the order of entry, without reordering or compacting it.
A batch is capped at 200 operations; a longer queue is split, which
costs nothing since keys and references survive from one batch to the next.

What orders nothing, on the other hand, is `recorded_at`. This field exists (time zone
required, normalised to UTC), it is logged, and it documents when
the user acted. No rule relies on it: a phone's clock
drifts, resets all at once and travels with its owner. A
`recorded_at` in the future is accepted without complaint: losing an entry because
the phone is two minutes ahead would be absurd.

## Conflict policy

Decided in Lot 3, in one sentence: **the queue is authoritative, the invariants are
law**.

The queue is authoritative. Upsert payloads carry the complete desired state, and
the server writes them without wondering what it held before. Last
write wins, therefore, the order being that of the queue. This is the expected
behaviour of an entry really made at the club, which the network has only
delayed. No version comparison, no clock comparison.

The invariants are law. An operation is only refused if the server would have
refused it online, and for the same reasons: not enough copies, proxy
not allowed by the deck, forbidding proxies on a deck that plays some, deck
archived or deleted, stock entry still allocated, set in which the card was
not printed (up to v2.2, also activating an illegal deck; see
the v2.3.0 log). `/sync` neither relaxes nor tightens the rules of the services;
it goes through them.

A refusal stops nothing. The batch continues, each operation receives its verdict, and
the client keeps control to correct. The only knock-on consequence is
intended: a refused creation makes unresolvable the operations that
designated it, refused in turn with the reason `unresolved_client_ref`.

What is not done: no optimistic guard of the kind “only apply if the
resource is still in state X”. The day two devices write the
same database, a condition per operation would have to be added. The contract
would accommodate it without a break, it would be one more optional field.

## What the server answers

One result per operation, in the same order as the request, plus three
counters and a `batch_id` that the server draws to link a client trace to what
was logged. The response to a processed batch is always a 200: a batch never
fails as a whole, and neither 404 nor 409 come out of this route.

Each result carries an outcome (`outcome`) and, where relevant, a reason
(`error`). Three outcomes only: `applied` (written now), `replayed`
(the key was known, the verdict of that time is returned as is, nothing was
redone) and `rejected`. A conflict is not a fourth outcome but an error
code, because two axes are better than one: the outcome says whether the write
took place, the code says why it did not.

The five reasons: `not_found` (the resource does not exist, including a
printing: a card filed under a set in which it was not printed), `conflict` (a business
rule is against it), `invalid` (invalid payload, typically after merging
with the existing row), `unresolved_client_ref` (the resource designated by
a client reference, a deck until Lot 7, was never created, or its
creation failed) and `mismatched_replay` (same key, other
body). The `message` field repeats the service's text, the very one that the
online route would have put in its 404 or its 409: it is made to be
displayed.

A `replayed` operation may well carry an error. It is the stored
refusal, returned identically.

The touched resource comes back as identifiers only (`resource`), not as
objects. Adding a product touches hundreds of collection entries, and
the client refreshes through the `GET`s. What it really needs here is the
`deck_id` given to a deck created offline. Since Lot 4, `resource`
also carries `card_set_id` for `stock.*` and `deck_card.*` operations (null
for a deck, a product addition, or an operation logged before Lot 4).

## The two responses that decide nothing

Two codes come out of `/sync` without carrying a verdict on a single operation.
They are alike in this, and must be confused neither with each other nor
with a refusal.

**422: the batch is malformed.** Repeated idempotence key, deck designated both
by its identifier and by its reference, bound exceeded, unknown field:
Pydantic refuses before the service is called. Nothing was written, and
sending the same batch again would be of no use, it is the queue that must be fixed.

**503: the write lock was not obtained.** A batch is processed under an
exclusive transaction (`app.db.locking`), taken before any read; if another
write holds the database beyond the SQLite driver's timeout (5 s
by default), the route returns a 503 in the `ErrorResponse` format
(`{"detail": "…"}`), with a `Retry-After` header in seconds (one
second, the lock only covering the time of a batch). This is not a refusal,
it is a temporary unavailability: the lock is taken *before* the first
read, so the batch has not started, and **nothing was applied**.

The client retries after this delay and sends **the same batch, keys included**. The
resend is safe even in the edge case where the lock was in fact taken and the
response lost on the way: the idempotence keys are there for that, the
operations already decided would simply come back as `replayed`. What must
absolutely not be done is to treat the 503 as a verdict: empty the queue,
mark the operations as refused, or draw new keys for them (this
last move would turn a safe replay into a double write).

## What the client must store

In IndexedDB, for each queued operation:

- the complete payload, in the exact shape of the contract (that is what will
  be sent, and that is what the fingerprint covers);
- its `operation_id`, drawn at entry and **never regenerated**, including after
  a network failure, a reload of the application or an update of the
  service worker;
- its `recorded_at`, with the local time zone of the moment;
- its rank in the queue, the order being meaningful;
- its local state: pending, sent, decided.

And, outside the queue, a `client_ref` → `deck_id` mapping table,
fed by the results. It is what allows the application to display
a deck entered offline before it even exists server-side, then to
connect it to its real identity. A reference is drawn once for an object
and never reused, even between two installations.

On receiving a `replayed`, there is nothing more to do than on receiving an
`applied`: in both cases, the operation is decided and leaves the queue.
A `rejected` must not be replayed as is: the same key would give
the same refusal for ever. It is an entry to correct, hence a new
operation with a new key.

## Known limits of the lock (and two neighbouring ones)

**The lock closes one race, not all of them.** A batch is serialised with respect to
another batch: two concurrent `/sync`s queue up, and the stock
accounting (“check then write”, known limit no. 1 of Lot 2)
becomes safe between them. It is not safe with respect to the online routes:
`POST /decks/{id}/cartes`, `PATCH /stock/{card_id}/{language_code}/{card_set_id}` and their
neighbours write on an ordinary session, without going through
`serialized_writes`. An entry made in the interface while a batch is
syncing can therefore still over-allocate an entry. No effect in sequential
single-user use, which is ours.

**The lock is specific to SQLite.** `serialized_writes` relies on
`BEGIN IMMEDIATE` and raises `NotImplementedError` on any other dialect, rather
than opening a block that would protect nothing. A migration to Postgres (§2 of
CLAUDE.md) would require the equivalent: an advisory lock
(`pg_advisory_xact_lock`) or a `SELECT … FOR UPDATE` on the `card_copy` rows
involved.

**`invalid` is reachable through `/sync`.** It already was since Lot 4b
(`acquired_quantity` beyond what the replacement adds); since Lot 7,
it is the common reason for the table, round, score, level,
date and standings rules, which the play services return as 422. The
client must know how to read it and offer to correct the entry.

**An unknown language is not folded back server-side.** An operation that
designates a language code absent from the table is refused `not_found`, as
`POST /stock` would refuse it online. The fallback to `XX` (“other”) described
below is the responsibility of the client queue, at the time of entry: the
server does not guess what the user meant.

## Open points, to be decided later

A language unknown to the server cannot be born offline, `POST /langues`
having no equivalent in the queue. An entry in an absent language must
fall back to `XX` (“other”), even if it is corrected online later. The list of
languages stays open on the database side, so nothing prevents adding
`language.create` later if use calls for it.

Making online writes go through the same lock is still to be decided. It would
close the last race described above, at the price of serialising
all the application's writes, a high price while a single user
writes, to be reconsidered if that is no longer the case.

Finally, rolling back migration `8cc70f4bbbcc` drops the journal.
A queue already synced and replayed afterwards would be applied again, product
additions included. Empty the queue on the client side before any `downgrade`.

## Lot 4, pass B: the set in the stock identity

Schema decisions taken at step B1 (architecte-contrat), for the use of the
back end (B2) and the front end (C, D, E). The framework is in
`docs/lots/04-inventaire/plan.md` (D1 to D6); what follows is its translation
into the model and the contract.

**Revision `b7e41d0c9a52`**, following `6c9a178b7a1d`. Same guard as
pass A: it requires `card_copy`, `deck_card` and `deleted_deck_card` empty, on
upgrade as on downgrade, and otherwise stops with an explicit message
(D3). The three tables are dropped then recreated (they are empty), in
the order imposed by their references; the downgrade gives back exactly the schema of
`6c9a178b7a1d`. It cannot be replayed offline (`--sql`), since the guard reads the
database.

**Model.**

- `card_copy`: key (`card_id`, `language_code`, `card_set_id`). Composite
  foreign key (`card_id`, `card_set_id`) to `card_printing`, which
  has carried since the initial revision the uniqueness
  `uq_card_printing_card_id_card_set_id`: the database refuses an entry in a
  set in which the card was not printed. The foreign keys to `card`
  and `language` remain. No `ondelete`: a printing used by the
  stock is not deleted, which protects the only deletion that the import
  allows itself (the placeholder printing, D2c).
- `deck_card`: key (`deck_id`, `card_id`, `language_code`, `card_set_id`),
  three-column foreign key to `card_copy`. The reconciliation index
  is now called `ix_deck_card_card_id_language_code_card_set_id`.
- `deleted_deck_card`: `card_set_id` in the key, foreign key to
  `card_set` (not to `card_printing` or `card_copy`).
- `card_set.is_placeholder`: NOT NULL boolean, `false` by default (also
  on the database side), marker of the placeholder set (D2b).
- `sync_operation.card_set_id`: nullable integer, so that the replayed verdict
  of a `stock.*` or `deck_card.*` operation returns the same `SyncResourceRef`
  as the original verdict. An addition that was not in the plan: without this
  column, `resource.card_set_id` of a `replayed` would always be null.

**Contract** (24 operations, 16 paths).

- `card_set_id` required, integer from 1 to 2³¹ − 1: `CardCopyCreate`,
  `DeckCardCreate`, `StockDeleteOperation`, `DeckCardDeleteOperation`, and on
  read `CardCopyRead`, `DeckCardRead`. `SyncResourceRef.card_set_id` is
  nullable. `BundleDeposit` and `CardCopyUpdate` do not change.
- Paths: `/stock/{card_id}/{language_code}/{card_set_id}` and
  `/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}`. The
  `operationId`s do not change.
- `GET /stock` accepts a `card_set_id` filter.
- New operation `GET /extensions` (`listCardSets`): list of
  `CardSetRead`, which gains `is_placeholder`. Sorted by release date, sets
  without a date last, then by abbreviation.
- `GET /cartes` now returns `CardListItem`s (and no longer
  `CardSummary`s): `CardSummary` plus `card_set_ids` (printing
  sets, sorted by identifier) and `latest_card_set_id` (D2a). The
  `CardRead` record inherits both fields. `CardSummary` itself does not
  change: it is the short view embedded in the stock, decks and
  products, where these fields would have no use and would cost a query.
- “Not printed there” refusal: 404 online (`POST /stock`,
  `POST /decks/{id}/cartes`), `not_found` through `/sync`, as for an unknown card or
  language. For a deck line, the printing check comes
  before that of presence in the collection: an entry that cannot
  exist is a 404, an entry that could exist but is missing remains a
  409.

**Left to B2** (marked `TODO B2` in the code):

- the printing check before writing in `stock.create_copy` and
  `decks.add_card`; meanwhile, the foreign key refuses and the refusal comes out
  as 409 through `commit_or_conflict` (stock creation) or as 409 “not in
  collection” (deck line), not as 404;
- `catalog.latest_card_set_id`: provisional computation on the set's
  `release_date` alone; the complete rule of D2a (occurrence
  dates, dated set before undated, abbreviation, placeholder as
  a last resort) and its computation per page of results remain to be written;
- the import: set and printing identifiers stable on replay,
  placeholder set, enriched report, `--json` (D2b, D2c);
- legality: aggregation of the lines of one card over its printings,
  deduplication of `banned_cards` and `not_yet_legal_cards`.

The key has already been propagated mechanically in the services (searches,
writes, accounting by card × language × set, addition under
`bundle.card_set_id`, copy into `deleted_deck_card`, `/sync` journal),
so that the routes stay consistent with their signatures.

**For the front end.** The local mirrors are keyed on the same triples
(`[cardId+languageCode+cardSetId]`), `cardSets` is filled by
`GET /extensions`, and `CardRow` stores `card_set_ids` and
`latest_card_set_id` as the server returns them: the default printing
of a card played as a proxy is not recomputed client-side.

## Lot 4b: acquisition from a deck

`deck_card.upsert` accepts `data.acquired_quantity` (optional, 0 by
default): physical copies that enter the collection with the line,
under the same savepoint. No new operation type (it would have
required migrating the CHECK of `operation_type`). The field is a delta, bounded by what
the upsert adds in real copies to the line (`invalid` beyond); the
journal prevents replaying it, the bound prevents counting twice an entry
queued under two keys. Detail and test cases:
`docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`.

## Lot 6: one journal per account

Lot 6 puts an owner on every piece of private data
(`docs/lots/06-comptes/plan.md`). For `/sync`, the eight operation types and
their payloads do not change, and no body carries a `user_id`:
the account comes from the session, never from the client. A `user_id` slipped into an
operation is an unknown field, hence a 422 like the others.

**Session.** The route requires a session (cookie, security scheme
`sessionCookie` of the contract). It is checked **once**, before taking
the write lock; a session that expires during the batch does not interrupt
it. A 401 has the meaning of a 503: **nothing was applied or logged**, and the
batch is sent again identically after signing in again, same keys and same bodies. The
client must neither bisect on a 401 (it says nothing about any particular
operation), nor mark an operation refused, nor purge: it is a pause.
To this is added the 403 of the `Origin` check of writes, common to all the
write methods of the contract; it too decides nothing.

**Idempotence per account.** The idempotence key becomes (`user_id`,
`operation_id`): constraint `uq_sync_operation_user_id_operation_id`, and the
search for already decided keys filters on the session's account. An
`operation_id` already used by another account is **new** for this one:

- no `replayed`, which would return another account's verdict;
- no `mismatched_replay`, which would reveal that the key exists elsewhere.

`mismatched_replay` therefore only happens within one account. A
key drawn as a UUID v4 should never turn up in two accounts; the
rule closes the leak in case a client reused it anyway.

**Client references per account.** The `client_ref` → `deck_id` resolution and
the uniqueness of applied creations filter on the account (partial index
`ux_sync_operation_client_ref` on (`user_id`, `client_ref`), same condition
`client_ref IS NOT NULL AND status = 'applied'`). A `client_ref` taken by
another account behaves **exactly** like an unknown reference: same
code (`unresolved_client_ref`, the Lot 3 refusal for a reference absent from the
journal), same message. The current account can create a deck under that same
reference, without conflict.

**Another account's decks.** Any operation that designates a deck by
`deck_id` (`deck.update`, `deck.delete`, `deck_card.upsert`,
`deck_card.delete`) returns `not_found` for a deck of another account, with the
message of a non-existent deck. Nothing distinguishes “does not exist” from
“belongs to another”.

**Invariants, restated per account.** The conflict policy does not change
(“the queue is authoritative, the invariants are law”), but the invariants are
now those of the account:

- stock accounting compares the real copies allocated by the
  living decks **of the account** with `quantity_owned` of its entry; the decks of another
  account never enter the sum nor the message of a `conflict`;
- a deck line that consumes a real copy requires a collection
  entry **of the same account**;
- a deck's discriminator is unique among the account's decks (D2): two
  accounts can each have their “Banu Princes#1234”, and exhausting the
  9999 discriminators of a name only counts the account's decks;
- `bundle.deposit` adds the (shared) product to the account's collection.

**Journal converted, not emptied.** Revision `89695b77ef45` attaches the existing
rows of `sync_operation` to the legacy account (`1`). An already
decided operation still waiting in a queue remains a replay after the migration,
provided that the queue is sent under that account: this is why the client
never sends one account's queue under another's session (one
IndexedDB database per account, explicit adoption of the database from before Lot 6; see
step C of the brief). The journal keeps its “no foreign key” rule:
`user_id` there is an identifier, not a relationship.

**Lock.** `serialized_writes` remains global to the database: one account's batch makes
another's wait, at worst up to the 503 + `Retry-After`. A limit
accepted for the pilot; a Postgres port could lock per account
(`pg_advisory_xact_lock(user_id)`), the invariants now all being per
account.

## Lot 7: players, venues, tournaments, games

Lot 7 (`docs/lots/07-parties/plan.md`) adds twelve operation types, which
takes `/sync` to twenty. The principle of Lot 3 does not move: each operation
takes the payload of the online route as is, and
`app.services.sync` calls that route's service, with
`allow_client_ref=True` where it exists. No business rule is written in
the sync module. The contract keeps its 49 operations; only the
body of `POST /sync` widens. No migration at this step: revision
R10 had already widened the CHECKs of `operation_type` and `resource_kind`.

| `type` | Designation | Payload | Online equivalent |
| --- | --- | --- | --- |
| `player.create` | `client_ref` | `PlayerCreate` | `POST /joueurs`, as upsert by name |
| `player.update` | `player` (`PlayerRef`) | `PlayerUpdate` | `PATCH /joueurs/{id}` |
| `player.delete` | `player` (`PlayerRef`) | — | `DELETE /joueurs/{id}` |
| `venue.create` | `client_ref` | `VenueCreate` | `POST /lieux`, as upsert by name |
| `venue.update` | `venue` (`VenueRef`) | `VenueUpdate` | `PATCH /lieux/{id}` |
| `venue.delete` | `venue` (`VenueRef`) | — | `DELETE /lieux/{id}` |
| `tournament.create` | `client_ref` | `TournamentCreate` | `POST /tournois` |
| `tournament.update` | `tournament` (`TournamentRef`) | `TournamentUpdate` | `PATCH /tournois/{id}` |
| `tournament.delete` | `tournament` (`TournamentRef`) | — | `DELETE /tournois/{id}` |
| `game.create` | `client_ref` | `GameCreate`, table included | `POST /parties` |
| `game.update` | `game` (`GameRef`) | `data` (`GameUpdate`) and `table` (`GameTableReplace`), both optional | `PATCH /parties/{id}` and `PUT /parties/{id}/participations`, in one go |
| `game.delete` | `game` (`GameRef`) | — | `DELETE /parties/{id}` |

**Designating.** The four new references follow the pattern of `DeckRef`:
`{"player_id": 12}` or `{"client_ref": "…"}`, exactly one of the two (likewise
with `venue_id`, `tournament_id`, `game_id`). Creations carry a
required `client_ref`, flat in the operation; an update or a
deletion never carries one flat, it designates. The payloads
designate by reference in turn: `venue` in a tournament and in a
game, `tournament` in a game, and on each table row `player`
(`ParticipantRef`, which also accepts `{"me": true}` for “Me”) and `deck`
(`DeckRef`). A `client_ref` is only admitted through `/sync`: the same
payload sent to an online route with a client reference gives a 422.

**What the verdict returns.** `SyncResourceKind` gains `player`, `venue`,
`tournament` and `game`, and `SyncResourceRef` the four corresponding
identifiers. For a Lot 7 operation, only one of the four is filled,
that of its kind, and all the other columns stay null: a
`tournament.create` that designates a venue returns no `venue_id`. Updates
and deletions also return the identifier of their kind,
as `deck.update` returns its `deck_id`, but only creations send back a
`client_ref`, in the result as in the journal. A `replayed` rereads these
columns from the journal and therefore returns the same identifiers, the same verdict and the
same `processed_at` as originally.

**Resolving a reference.** A `client_ref` is resolved in the account's journal,
among the applied creations **of the expected kind** (`resource_kind`): that
of a venue passed where a tournament is expected designates nothing. A reference
of another kind, of another account, never created or whose creation was
refused is rejected as `unresolved_client_ref`, with a message such as
“No tournament was created under client reference 'x' (creation missing from the
journal, or refused).”. Resolution ignores the current state of the resource:
the reference of a player deleted since still resolves to their
identifier, and it is the service that then answers `not_found` (“Player 12
not found.”). An identifier of another account gives `not_found` with the
message of an unknown identifier, whether it designates the resource of the operation or
a nested resource (the venue of a game, the player or the deck of a table
row).

**A reference already taken.** The uniqueness of references applies to all
kinds at once: the index `ux_sync_operation_client_ref` covers
(`user_id`, `client_ref`) without looking at the kind. Before writing, each of the
five creations (`deck.create` included) therefore checks that its reference has not been
given to any applied creation of the account, whatever its kind. If
it has, the refusal is a `conflict`, never an integrity error that
would make the batch fail: “Client reference 'x' already designates venue 4: a
reference is never reused, draw a new one.” The message of
`deck.create` has not changed. A refused creation reserves nothing: it can be
corrected and sent again under the same reference, with a new idempotence
key. In one batch, two creations that share a
`client_ref`, of identical kinds or not, give a 422 for the whole batch,
before any write.

**Upsert by name (P5).** `player.create` and `venue.create` first look for a
resource of the account with the same name, after trimming and folding with `fold_text`, like
the search (“Éloïse” and “eloise” are the same player). If there is one,
the operation is `applied` without writing anything, and the reference is linked to
the existing identifier. Three consequences:

- an `applied` does not mean “created”; two references can designate the
  same player or the same venue, and a rename made through one is seen through
  the other;
- a `venue.create` whose name already exists applies neither its city nor its
  notes: the venue stays as it was, and it is a `venue.update` that
  changes it;
- a table that designates the same player twice through two references so
  linked is refused as `invalid` (“The table names the same player
  more than once.”).

“Me” is excluded from the upsert. A `player.create` whose folded name is
that of “Me” is a `conflict`, “This name is already the one of your Me
player.”, instead of linking an opponent reference to my own row. The
routes `POST /joueurs` and `POST /lieux` keep their 409 on a duplicate, and
renaming (`player.update`, `venue.update`) the rules of the route: a name
already taken is a `conflict` (“A player named 'Marc' already exists.”).
The upsert is only decided on first application: a replay returns the verdict
of the journal without recomputing anything, even if the player has been renamed or deleted
since.

**`game.update`.** `data` (`GameUpdate`) is an empty object by default and follows
the semantics of the `PATCH`: omitted fields unchanged, `venue`, `tournament`,
`round_number` and `notes` sent as `null` reset. `table`, if
supplied, is the body of `PUT /parties/{id}/participations`, the complete desired
table (A3); omitted, the table does not change. When both are there, they
apply together through a single call to the service, under a single check of
the final state and a single `commit` (a single savepoint). Taking a
game from 5 to 3 players while bringing the seats back into the new table therefore
fits in one operation, where the `PATCH` alone would be refused because of the existing
seats. A refusal leaves nothing: neither the fields nor the table have moved.

**Classification of refusals.** Same codes and same messages as online: a 422 from the
service becomes `invalid`, a 409 `conflict`, a 404 `not_found`. A refusal
never interrupts the batch.

- `invalid`: the shape of a game (round type and number against the tournament
  and its number of rounds; table without my row or with it twice, player
  or seat repeated, more rows than players, seat beyond the table;
  VP beyond what the table distributes; GW contradicted by my VP, or declared
  without VP; VP or GW on an opponent row) and, on `tournament.*`, the
  merged state of the tournament: dates, multi-deck at a level that forbids it, final
  deck rule against the deck policy, standing against the number of
  players and my final. Moving a tournament from `multi` to `mono` without sending
  `final_deck_rule: null` in the same `data` is an `invalid`: the server
  does not clear the rule of its own accord.
- `conflict`: what contradicts existing data. Round or final already
  entered (“Round 2 is already recorded for this tournament (on another
  device?).”, “The final is already recorded for this tournament.”); deck
  deleted on a new row or on one whose deck changes; game write
  that contradicts the tournament (single-deck, final deck according to the announced rule,
  standing); removal of a preliminary, by `game.delete` or by a
  `game.update` that takes it out of the tournament, which would change the deck expected in
  the final (message prefixed with “Removing this round would change the deck expected in the
  final: ”); `tournament.update` whose number of rounds drops below a
  round already played, or whose `deck_policy` or `final_deck_rule` contradicts the
  games entered; deletion of a tournament that contains games, of a
  venue still in use, of a player present at a table; deletion of
  “Me”; name already taken; client reference already taken.
- `not_found`: designated resource absent or of another account, at whatever
  level it is designated.
- `unresolved_client_ref`: reference unknown, of another kind or of another
  account, or whose creation was refused.

A contradicted standing therefore changes code according to the write: `invalid` on
`tournament.*`, like the 422 of `PATCH /tournois/{id}`, and `conflict` on
`game.*`, like the 409 of the game routes (a final with GW added to a
tournament in which I ranked second). The field bounds remain in the schema,
as in Lot 3 (table of 1 to 6 rows, VP in steps of 0.5 and at most 6, seat
at most 6, `player_count` of a game from 2 to 6, length of names):
exceeding them gives a 422 for the whole batch, which the client's bisection isolates.

**Idempotence.** Nothing new compared with the section “Lot 6”: idempotence
keys and client references belong to the account, a `client_ref`
of another account behaves like an unknown reference, and
`mismatched_replay` only happens within one account.

**What the client must do.**

- Draw a new `client_ref` for each object created, of whatever kind,
  and never reuse it for another object; a creation that was refused
  then corrected keeps its own.
- Link the reference to the identifier of the returned kind (`resource.player_id` for
  `player.create`, and likewise `venue_id`, `tournament_id`, `game_id`,
  `deck_id`), in a mapping that distinguishes the kinds: a player 12
  and a deck 12 are not the same object.
- Do not assume that an `applied` player or venue is new: the row entered
  offline can merge into an existing row, and a venue can keep
  a city other than the one entered.
- Handle cascading refusals: a refused creation makes
  `unresolved_client_ref` all the operations that designated it, in this batch
  and the following ones. Once the creation is corrected and applied, these operations
  are to be sent again under new keys, since a replayed refusal remains a refusal.
- Send `game.update` with the complete table, never part of a table, and
  only offer to edit a known table; send `final_deck_rule: null`
  with the move to single-deck.

**Identifiers never reassigned (revision R11, `e2a7819dd4a2`).** Up to
R10, the tables `player`, `venue`, `tournament` and `game` did not have
`AUTOINCREMENT`: when the row with the highest identifier was deleted,
SQLite gave that identifier again to the next creation. Since the journal keeps the
reference → identifier mapping, the reference of the deleted resource
then designated the new one, and an operation still queued that targeted it, or
that targeted the old identifier, applied to it without refusal: a `player.update`
through the reference of Marc, deleted, renamed Julie, created just after. The case
did not arise before Lot 7, a deck only being soft-deleted and
a collection entry being designated by its natural key.

Decision of 2026-10-29: an eleventh revision, rather than an amendment of the already
published R10, moves the four tables to `AUTOINCREMENT`. SQLite remembers in
`sqlite_sequence` the largest identifier ever assigned, so that a stale
reference or identifier no longer designates anything: resolution still finds
the identifier in the journal, and the service answers `not_found`
(“Player 12 not found.”), as for any deleted resource. Nothing
changes in the contract or the client. On upgrade, each table's sequence starts
from the largest known identifier, that of the copied rows as well as the one the
journal still cites for a vanished resource (columns `player_id`,
`venue_id`, `tournament_id`, `game_id`); an identifier assigned then
deleted outside `/sync` before R11, which nothing remembered, is not
reconstructed. `participation` stays without `AUTOINCREMENT`: it too is deleted
physically, but no operation, reference or journal column
designates it by its identifier. Non-regression tests in
`backend/tests/test_sync_lot7.py` (section “Identifiers never
reassigned”) and `backend/tests/test_migrations.py` (section R11).

## Lot 8: played versions, opposing deck, closed archetype

Lot 8 (`docs/lots/08-analyse/plan.md`, A4 and A5) adds **no operation
type**: `/sync` keeps twenty. The game payloads gain
fields, all optional, and the deck ones close their archetype. Written at
step A2, applied by the service at B1; the queue tests are in
`backend/tests/test_sync_lot8.py` (B2).

**New fields**, taken as is from the online routes:

| Payload | Field | Role |
| --- | --- | --- |
| table row (`ParticipationCreate`), in `game.create` and in `table` of `game.update` | `player` becomes optional | omitted, the row is an unnamed opponent (P6) |
| same | `opponent_deck_name` (120 characters), `opponent_deck_archetype` (the six codes), `opponent_clan_id` | an opponent's deck (P5) |
| `data` of `game.update` (`GameUpdate`) | `refreeze_decklists`, false by default | “Freeze to the current list” (P3) |

**No version is sent by the client** (since Lot 20, a game can
bring the list played, never a number). A deck's version is frozen
server-side, when it applies a game write: creation, replacement
of the table, change that changes the deck of a row, or the
`refreeze_decklists` flag. A row carrying `deck_version_id` is refused by the
schema (`extra="forbid"`), hence by a 422 for the whole batch. The order of the queue
makes the order of freezing: a game entered offline at the club, then the deck
tweaked on the train, arrive in that order, and the game takes the list
from before the tweak. Accepted limit: on two devices, the order of
arrival at the server decides, and the refreeze flag is the remedy. In a
tournament, a deck has only one version, frozen at its first game received; the
refreeze of a tournament game refreezes all the games of the tournament played with
that deck (P3, A9).

**Fingerprint and replay.** The fingerprint follows `exclude_unset` (section “Idempotence
keys”): a game operation written before the lot, without the new
fields, keeps its fingerprint and replays as is, as `replayed`. A replay
returns the stored verdict and **refreezes nothing**, even if the deck's list has
changed since: the version remains that of the first application.

**Intended break: deck archetypes.** `deck.create` and `deck.update`
now only accept one of the six codes, `bleed`, `vote`, `wall`, `toolbox`,
`rush`, `combo`, or `null`. A queued operation with a free-text
archetype (“Vote”, “stealth bleed”) causes **the whole batch** to be refused with 422, like
any schema bound, and the client's bisection isolates it. No transition
period: no queue exists outside the acceptance-testing workstations, whose database is
overwritten (F0). For a database in service, like Barrin's, the procedure
remains that of `frontend/src/offline/README.md`: first tolerate
the old shape, long enough to empty the queues.

**Classification of refusals (B1).** Same codes as online, a refusal never
interrupting the batch:

- `invalid`: a row without a player that carries neither seat, nor lent deck, nor
  opposing field (notes alone are not enough); an opposing
  field on my row, or on a row that plays one of my lent decks;
- `not_found`: an `opponent_clan_id` that designates no clan of the catalogue;
- the table rules of Lot 7 remain, the rule “exactly one row for
  Me” being read on the rows that have a player.

**Provisional guard removed at B1.** Between A2 and B1, a row without a player, an opposing field or `refreeze_decklists: true` were refused as `invalid`. The B1 service records them: only the refusals of the classification above remain.

**Reads.** `ParticipationRead` and `ParticipationSummary` return
`deck_version_id` and `deck_version_number`; `ParticipationRead`, the three
opposing fields and a null `player_id` for an unnamed opponent;
`TournamentDetailRead.deck_versions`, the version of each deck played in the
tournament and the game that froze it. A version's list is read through
`GET /decks/{id}/versions`, a route added at B1, outside `/sync` like any
read.

**What the client must do.**

- Send only the six archetype codes, never the displayed label.
- Never send a version; show “list frozen on sync”
  for a game still queued, then reread the returned version.
- Send `refreeze_decklists: true` only on an explicit action, after a
  confirmation that says, for a tournament game, that the whole tournament is
  refrozen for that deck.
- Put no opposing field on my row or on a row that plays one of
  my decks.

## Lot 9: a deck imported from VDB

Lot 9 (`docs/lots/09-import-vdb/plan.md`, A4 and A6) adds **no operation
type**: `/sync` keeps twenty. An import and an update from VDB
are written with the existing deck operations, put away by the client in
a single transaction of the queue (`Outbox.enqueueAll`, step C1). Written at
step A1; the contract tests are in `backend/tests/test_lot9_contract.py`.

**One new field, at creation only.**

| Payload | Field | Role |
| --- | --- | --- |
| `data` of `deck.create` (`DeckCreate`) | `vdb_deck_id`, optional, null by default | identifier of the VDB deck from which the deck is imported by its address (P7) |

The field follows the closed pattern `^[A-Za-z0-9:_-]{1,64}$` (identifiers observed:
`4fc0ee5e9` for a user's deck, `12761` for the TWDA, `SV5:PCaine`
for a precon). An identifier outside the pattern causes **the whole batch** to be refused with
422, like any schema bound, and the client's bisection isolates
the operation. The client takes the identifier as `GET /vdb/decks/{id}`
returned it (`VdbDeckRead.vdb_deck_id`), without retyping it.

`deck.update` does not accept it (`extra="forbid"`, hence 422): in this lot, a
deck created otherwise is not linked afterwards, and an imported
deck is not unlinked. The link is read in `DeckRead.vdb_deck_id`, always present, null for
an unlinked deck. Two decks can carry the same link (two devices
offline): the server does not forbid it, and the import screen offers the most
recent one.

**Fingerprint and replay.** The fingerprint follows `exclude_unset`: a `deck.create`
written before the lot, without the field, keeps its fingerprint and replays as
`replayed`, its deck remaining unlinked.

**What the client must do.**

- Create an imported deck through a `deck.create` (with `proxy_allowed: true`, P5
  and P7; up to v2.2 also `status: "draft"`, without effect since Lot 17)
  then one `deck_card.upsert` per card, linked
  by the deck's `client_ref`, and put it all away in one block. Up to v2.0.1,
  all lines were entirely in proxies: a line all in proxies asks
  nothing of the collection, and an import could not be refused at
  replay for insufficient copies. Since the VDB import lot (v2.2), the import
  takes the chosen copies from the collection, in the order described in the
  section “VDB import lot”, which keeps this guarantee for the number of cards
  of the deck.
- Set `vdb_deck_id` only on a deck imported by the address of a VDB deck;
  never for a pasted list, a file or a URL that carries the list.
- Update a linked deck through the `deck_card.upsert` and `deck_card.delete`
  operations of the update plan, put away in one block, the plan recomputed on the mirror at the
  moment of “Apply” (A3), preceded by a `deck.update` when the proxy
  permission must be given back. Up to v2.2, this `deck.update` also
  carried `status: "draft"` (return to draft), without effect since Lot 17:
  the status is computed at read time (section “Lot 17”). Since the VDB import
  lot (v2.2), what comes in can also be served by the collection, in the same
  order as the import.
- Reading a VDB deck (`GET /vdb/decks/{vdb_deck_id}`) is an online
  route, outside `/sync`, like any read: it creates nothing.

## Lot 12: nothing in the shape, two neighbours

Lot 12 (`docs/lots/12-consolidation/plan.md`) changes neither operation type nor
shape: a queue written by v1.0 replays as is. Two things
touch the route without touching its contract:

- Session renewal (P10, A10): the session dependency
  extends a session at most once a day, in a short separate
  write, committed before the batch's `BEGIN IMMEDIATE`, under a lowered
  `busy_timeout`; a busy lock makes the renewal be skipped, never the batch
  (`renew_session`, `backend/app/services/auth.py`).
- Log (A5): one `sync.batch` line per batch, written after the `COMMIT`,
  with the outcomes and the refusals counted by code and by type
  (`batch_summary_fields`, `backend/app/services/sync.py`), without body or deck
  name. `scripts/sync_report.py` reads `sync_operation` read-only.

## Lot 13: deleting a deck removes its live links

Lot 13 (`docs/lots/13-partage/plan.md`, P5) adds no type: public
links are created and purged online, outside the queue. A single effect changes:
`deck.delete`, like `DELETE /decks/{id}`, deletes in the same transaction the
deck's **live** links; its frozen links remain
(`shares.revoke_live_shares`, called by `decks.delete_deck`, which
`app.services.sync` reuses). The verdict does not say so; the UI's deletion
confirmation announces it before the entry.

## Report (v1.2.1): the `report` field of `tournament.update`

The Report lot (`docs/lots/13b-compte-rendu/plan.md`, P5, P6, P10) adds no
type: a new type would have forced `sync_operation` to be recreated for its CHECKs.
“Update the report” is a `tournament.update` whose `data` carries
`report` (`TournamentReportRequest`):

| Field | Values | Effect |
| --- | --- | --- |
| `action` | `update` | creates the report if it does not exist, sets the supplied settings, builds the snapshot from the database and cuts a version if it differs from the latest |
| `action` | `delete` | deletes the report and its versions |
| `include_opponent_notes` | boolean, optional, with `update` only | omitted: the setting does not change (false at creation) |

Rules, read in `tournament_reports.apply_request` and
`tournaments.update_tournament`:

- `report` is applied **after** the other tournament fields of the same
  operation: the snapshot sees the changed tournament.
- The snapshot is built when the server applies the operation, in
  the order of the queue: a game entered before the update appears in it, a
  game entered after is not there.
- A version cut, a report created or deleted, or a setting changed
  advance `tournament.updated_at`, so that the mirror rereads the tournament.
- `tournament.delete` is refused as `conflict` as long as the tournament has a
  report (“This tournament has a report: delete it first.”).
- The link token and `show_previous_versions` do not go through the queue
  (`POST/DELETE /tournois/{id}/compte-rendu/lien`, `PATCH …/compte-rendu`).

**Fingerprint and replay.** `report` is optional and the fingerprint follows
`exclude_unset`: a `tournament.update` written before v1.2.1 keeps its
fingerprint. A replay returns the stored verdict without rebuilding the snapshot.

## v1.2.2: the “Include my table notes” box

`TournamentReportRequest` gains `include_my_notes`, an optional boolean, with
`update` only; omitted, the setting does not change, and it is true at
creation (R18). Same fingerprint rule as `include_opponent_notes`.

The per-row note of the table changes the shape of neither `game.create` nor
`game.update`: `notes` existed on each row (`ParticipationCreate`) since
Lot 7, only the screen that writes it is new. The name to display is set through
`PATCH /moi`, online, outside the queue.


## Lot 14: storage places and transfer

Lot 14 (`docs/lots/14-inventaires/plan.md`, A7) organises the collection into storage places: a
stock entry belongs to a storage place (`inventory`), and “Unsorted” is the
reserved storage place of each account, where R20 puts the whole collection from before the
lot. The contract is laid down at step A1, applied by the server at step B2
(`services/sync.py`) and produced by the client since step C1.

**Four more types**, entered into the journal CHECK by R20 (24 in all),
so as to recreate `sync_operation` only once:

| Type | Payload | Effect |
| --- | --- | --- |
| `inventory.create` | `client_ref` required, `data: InventoryCreate` | creates a storage place; upsert by name (case and accents ignored) like `player.create` and `venue.create`, the reference being linked to the existing storage place; a name that is that of “Unsorted” is refused as `conflict` rather than linked |
| `inventory.update` | `inventory: InventoryRef`, `data: InventoryUpdate` | like `PATCH /inventaires/{id}`; on “Unsorted”, the notes only |
| `inventory.delete` | `inventory: InventoryRef` | moves the contents into “Unsorted” then deletes, in one operation; `conflict` for “Unsorted” |
| `stock.transfer` | `data: StockTransfer` | a **delta**, like `bundle.deposit`: the idempotence key prevents it from being counted twice; `conflict` beyond what is available at the source |

Each type calls the service of the equivalent online route, as is
(`services/inventories.py`, `services/stock.py`), and is refused for the same
reasons and with the same message. `stock.transfer` only writes through this service:
emptied source deleted, note carried over, destination created if need be. Every
designated storage place is resolved, and checked per account, before the first write
of the operation.

**The optional storage place of collection operations.** `stock.upsert` (through
`data.inventory`, since `data` is `CardCopyCreate`), `stock.delete`
(`inventory`) and `bundle.deposit` (`data.inventory`) gain an **optional**
`InventoryRef`: omitted, it means “Unsorted”. This is the intended departure from
Lot 4 (D4, “no compatibility with the old queue”): a phone may
have a queue waiting at the time of the release, and an operation
entered before the lot replays where it would have applied. Its fingerprint does not
change, `fingerprint` only reading the supplied fields
(`test_an_operation_saved_before_the_lot_keeps_its_fingerprint`).

**Client references.** `InventoryRef` is `{"inventory_id": n}` or
`{"client_ref": "…"}`, exactly one of the two. The `inventory` kind enters
`SyncResourceKind` and the resolution by kind of `services/refs.py`
(column `sync_operation.inventory_id`), so that a storage-place reference
never resolves to a deck. An operation that targets a storage place deleted
in the meantime by another device returns `not_found` (identifiers never
reassigned, `AUTOINCREMENT`), and another account's storage place returns the same
verdict, with the same message. A reference that designates no applied creation
returns `unresolved_client_ref`.

**Refusals, type by type.**

| Case | Verdict |
| --- | --- |
| designated storage place deleted, unknown or of another account | `not_found` |
| source entry of the transfer absent | `not_found` |
| `inventory.create` under the name of “Unsorted” (case and accents ignored) | `conflict` |
| `inventory.update` of a field other than the notes on “Unsorted” | `conflict` |
| `inventory.delete` of “Unsorted” | `conflict` |
| transfer beyond what is available at the source (the rest is played in decks), or beyond the cap of the destination | `conflict` |
| transfer whose source and destination designate the same storage place after resolution (an identifier and a reference, for example) | `invalid` |
| creation `client_ref` already used by an applied creation | `conflict` |

**`inventory.create` is an upsert by name.** A storage place with the same folded name
is reused, nothing is written (kind, icon and colour of the request are
ignored), and the `client_ref` is linked to it: a queue replayed from a second
device does not double the binder. The name of “Unsorted” is refused instead
of being linked, so that a binder reference never designates the reserved
storage place. A refused creation does not reserve its reference.

**What the verdict returns, and what the journal keeps.** The journal
(`sync_operation.inventory_id`) and `SyncResourceRef.inventory_id` carry: the storage place
itself for `inventory.*` (kind `inventory`), that of the entry for
`stock.upsert`, `stock.delete` and `bundle.deposit`, the destination for
`stock.transfer` (kind `card_copy`). Null for any operation logged
before R20, which the revision copies identically, `inventory_id` NULL, and for
a refusal (a refusal carries no resource). A replay returns the stored verdict,
storage place included, without recomputing anything: a replayed `stock.transfer` or `bundle.deposit`
is not added twice.

**A queue from before the lot.** `stock.upsert`, `stock.delete` and `bundle.deposit`
entered before the release have no storage place: they replay on
“Unsorted”, where they would have applied, with the same fingerprint. The four types
never have an old shape to replay. There is no more 501 guard:
step A1 had set one, removed at step B2.

**No change of a deck's storage place yet.** Removed from Lot 15 on
2026-12-14 (V17 of the v2 roadmap), it comes back in Lot 15b on
2026-12-15 (V18): until then, every deck draws from “Unsorted”. It will go through
`deck.update`, without a new type in the CHECK. Lot 14b (loans) will add some
if it queues them, at the price of a new recreation of the journal.

## VDB import lot (v2.2): the proxy first, the take afterwards

The VDB import lot (`docs/lots/14c-import-vdb/plan.md`, “The central idea”)
changes neither type, nor operation shape, nor refusal code: a queue written by
v2.0 replays as is. It changes the use the client makes of the
deck operations. Since v2.2, importing a VDB deck, updating
from VDB and “Take from collection” serve cards from the collection: a
line can receive real copies taken from “Unsorted”, if need be
after a transfer from another storage place. The tests of step A1 are in
`backend/tests/test_lot_import_vdb_sync.py`.

**The order of a transaction.** The client puts the writes in a single
transaction of the queue (`Outbox.enqueueAll`), in this order:

1. the `deck.create` of the import (`proxy_allowed: true`), or the head patch
   of an update. Up to v2.2, this patch also gave `proxy_allowed:
   true` (and `status: "draft"` for an update from VDB of an active deck,
   without effect since Lot 17). Since Lot 17 (P12), the permission of an
   update goes at the start of step 3, through a `deck.update`
   `proxy_allowed: true` just before the first proxy line: a removal of
   step 2 can make the deck complete for an instant, and if the queue is cut
   there, the server removes the permission at the end of the first batch;
2. the `deck_card.delete`s of the update, and those of the original lines
   replaced entirely by another printing;
3. the lines written with everything that comes in as proxies: a new line is
   therefore all in proxies, and the original line of a card taken under another
   printing drops here, by its proxies;
4. the `stock.transfer`s from another storage place to “Unsorted”;
5. the takes: a second `deck_card.upsert` on the key of step 3, with
   `proxy_quantity` lowered by the number of copies taken;
6. up to v2.2, a `deck.update` that removed `proxy_allowed`, if no
   proxy remained in the deck. Since Lot 17 (P12), the client no longer
   sends it: the server removes the permission at the end of the batch that makes the
   deck complete (section “Lot 17”, “Removal of the proxy permission”).
   A queue written by v2.2 still carries it, and it goes through.

No step writes the status: since Lot 17, it is computed at read time,
on the list that comes out of the transaction (section “Lot 17”). A seventh
step, `deck.update` `{status: "active"}`, existed on the Lot 17 branch
before being removed the same day; it never went to production, and
the server would apply it without effect.

**The guarantee.** A write of step 3 asks nothing more of the stock than
what the line already held in real copies, and the accounting never lets an
entry drop below what the decks play in it: it is not refused for lack
of copies. If a take is refused at replay (copies taken in the meantime
by another operation, of the same batch or an earlier one), the line stays
in the state of step 3. The deck keeps the right number of cards, only the take
is lost, and it is redone through “Take from collection”. A refused transfer causes
the take that depended on it to be refused, for lack of available copies in
“Unsorted”; an applied transfer followed by a refused take has only moved
cards between storage places. The explicit removal of the permission in a v2.2 queue, last, is
refused as `conflict` as long as a line of the deck plays a proxy, hence as soon as a
take was; since Lot 17, the server no longer needs that operation
(the deck then keeps its permission, since a proxy remains). A deck archived or deleted in the meantime refuses each of its writes and
keeps its list; the transfer, which does not target the deck, goes through.

Legality is never checked when a line is written. A deck can therefore
for a while count more cards than its final list (the new line of
step 3 before the drop of the original line): the server accepts it. Since
Lot 17, the status read between two operations follows that intermediate list;
only the one read once the transaction is applied counts.

**What the client must do.**

- Send the permission as soon as the transaction writes a proxy, even if the
  mirror says the deck is already allowed: another device, or the server at the end
  of a batch (Lot 17, P12), may have removed it, and the lines of step 3 would
  then be refused. Since Lot 17, it goes just before the first proxy
  line, after the removals of step 2 (in the `deck.create` for an import).
- Do not write all in proxies a line that already holds real copies:
  only the part that comes in goes in proxy (`quantity + n`, `proxy_quantity + n`).
  Written all in proxies, the line would give its real copies back to the
  collection, and a refused take would leave it playing in proxy cards that
  the deck held for real.
- Lower the original line by its proxies (`quantity - n`,
  `proxy_quantity - n`), and not like the deckbuilder's `−` (`lowerLine`, which
  returns the real copies first): the deck would end up with one real copy
  too few and one proxy too many.
- Remove with `deck_card.delete` an original line replaced entirely:
  `quantity` is at least 1, and a line at zero causes the whole batch to be refused with 422.
- Up to v2.2: send step 6 only if the plan leaves no proxy
  in the deck, untouched lines included. Since Lot 17, no longer
  send it.

**Known limit.** A transaction of the queue is not a `/sync` batch: the
engine cuts the queue at 200 operations without looking at transactions
(`Outbox.nextPending`). A large import, one line and one take per card, can
go out in two batches, between which another device can write. The guarantee
holds: a take that is beaten to it is refused and the line stays in proxy.

## Lot 17 (v2.3): a deck's status is no longer written

Lot 17 (`docs/lots/17-manques-assemblage/plan.md`, P11) changes neither type,
nor operation shape, nor refusal code: a queue written by v2.2 replays
as is. A deck's status is now computed at read time (legal on the
server's day and without proxy: `active`, otherwise `draft`; `regles-vtes.md`,
“Deck status”).

**`status` accepted, without effect.** `DeckCreate.status` and `DeckUpdate.status`
remain in the schemas, marked `deprecated` in the contract. The service
removes them from the changes before any other check. The field is neither removed
(a 422, with `extra="forbid"`) nor refused (`conflict`), for two reasons:

- devices may have queued a `deck.update` that carries it alongside
  other fields, the most exposed being the head patch of an update
  from VDB of v2.2, `{proxy_allowed: true, status: "draft"}`. Refused, it
  would take the proxy permission with it, and the proxy lines that follow
  would be refused after the removals: a mutilated deck;
- the fingerprint of an operation follows `exclude_unset`: with the field staying in the
  schema, an operation applied before the release and replayed after
  (lost response) comes back as `replayed`, never as `mismatched_replay`.

The client stops sending it in new operations.

**What changes in the verdicts.**

| Operation | Up to v2.2 | Since v2.3 |
| --- | --- | --- |
| `deck.create` with `status: "active"` (empty deck, hence illegal) | `conflict` | `applied`; the deck is `draft` |
| `deck.update` `{status: "active"}` on an illegal deck | `conflict`, with the reasons | `applied`, without effect |
| `deck.update` carrying only `status`, on an archived deck | `conflict` (archived deck) | `applied`, without writing anything |
| `deck.update` carrying `status` and another field, on an archived deck, without `archived: false` | `conflict` | `conflict`, unchanged |
| `deck.update` `{status: "draft"}` on a legal deck without proxy | `applied`, the deck becomes a draft | `applied`, the deck stays `active` |

The message “An illegal deck should not be built” no longer exists.
The Sync screen therefore has no activation refusal left to show; a refusal
of this kind received before the update stays in the device's history
until the user deals with it.

**What the client reads.** The status arrives in `DeckRead.status` (list and
detail), at the mirror refresh that follows each sync. The
offline projection does not recompute it and no longer applies `data.status` of a
pending operation: between an offline entry and that refresh,
the device shows the last status returned by the server (known limit).

**Removal of the proxy permission (P12, 2026-12-12).** The client no longer decides
the removal: it asks for legality, which only the server computes. The server
removes `deck.proxy_allowed` if the deck still allowed proxies at the end of the
batch, was “In preparation” before and is “Complete” after (legal on the server's
day, no proxy; `regles-vtes.md`, “Proxy permission and status”).

- *Grain: once per deck, at the end of the batch.* `apply_batch` opens a watch
  (`decks.begin_proxy_watch`); the first line write that touches a deck
  (`add_card`, `update_card`, `remove_card`) records its status in it, read before
  the write; after the last operation, `decks.settle_proxy_watch` compares that
  “before” with the status of the result. A decision per operation would be wrong: the
  VDB update of a legal deck that replaces a proxy A with a proxy B removes A
  (step 2, the deck is legal and without proxy, hence complete for an instant) before
  writing B (step 3). Removing the permission between the two would cause B to be
  refused, and the queue, v2.2 included, would lose the line. Only the result of the batch counts.
  The online card routes keep the decision per call: each request is
  a batch of one operation.
- *The “before”.* Taken once per deck, at the first line write that
  touches it in the batch, even if the deck does not allow proxies yet (a
  `deck.update` of the same batch can allow them afterwards). A refused operation undoes
  its writes without changing this state: the “before” remains right. A deck deleted
  in the batch is not stripped of it.
- *Cut batch.* If the queue is cut at 200 operations between the removal of A and
  line B, the first batch makes the deck complete and removes the permission. The client
  therefore sends a `deck.update` `proxy_allowed: true` just before the first
  proxy line of a transaction (after its line removals), and before
  any deckbuilder line that adds proxies: it is accepted, and the
  next batch finds it before its line B.
- *Refusal.* A refused take leaves a proxy: the deck stays in preparation and
  keeps its permission.
- *No spurious conflict.* The server keeps neither version nor comparison
  base on a deck: a later `deck.update`, of the same batch or of
  another device, applies field by field without concurrency check. The
  removal therefore creates none; the mirror reads it at the next refresh.
- *Compatibility.* A `deck.update` `proxy_allowed: false` from a v2.2 client remains
  accepted: with no proxy left it changes nothing, with a proxy left it is
  refused (`conflict`) as before, and no line is lost.
- *Cost.* One status computation per touched deck before (a sum of proxies, and
  legality only if no proxy is played), then, at the end of the batch, a sum and,
  if the deck still allowed proxies, was in preparation and no longer has a
  proxy, a legality. Online, a deck that does not allow proxies costs
  no computation.

Tests: `backend/tests/test_lot17_refresh_status_sync.py` (update from
VDB, old queue shapes, ignored column, export),
`backend/tests/test_sync_vtes_rules.py` (the five rules through the queue) and
`backend/tests/test_lot17_proxy_drop.py` (the removal, through the queue and through the
card routes).

## Lot 18 (v2.4): change the printing of a line, in one block

Lot 18 (`docs/lots/18-impression-proxy/plan.md`) adds one type, the
twenty-fifth, entered into the journal CHECK by R21 (`c18e5a7d3f20`). No
existing shape changes: a queue written by v2.3 replays as is,
fingerprints included. A v2.4 queue carrying this type, sent to a v2.3
server, receives a 422 for the batch (unknown type), which the client's bisection isolates;
back end and front end are deployed together (D4).

| Type | Payload | Online equivalent |
| --- | --- | --- |
| `deck_card.reprint` | `deck: DeckRef`, `card_id`, `language_code`, `card_set_id` (the original line, flat like `deck_card.delete`), `data: DeckCardReprint` | `POST /decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression` (`reprintDeckCard`) |

`DeckCardReprint` carries the new printing (`language_code`, `card_set_id`)
and what moves to it: `proxy_quantity` proxies and `real_quantity` real copies
of the original line, from 0 to 2³¹ − 1 each, at least one of the two non-zero (otherwise
422 for the batch, before any write).

**A delta, applied in one block.** Under the operation's savepoint, the
original line goes from (`q`, `p`) to (`q − proxy − real`, `p − proxy`) and
disappears if it drops to zero; the line of the new printing is created or
merged (`q' + proxy + real`, `p' + proxy`), owned copies and proxies kept
separate. The real copies of the new printing are allocated in the storage place
the deck draws from, those of the old one become available there again, without a write in the
collection. Status and `proxy_allowed` do not change: legality is counted
per card and the total of proxies does not move (the watch of Lot 17 records the deck,
without ever removing the permission). Like `stock.transfer`, it is the idempotence
key that prevents it from being applied twice.

**What the verdict returns.** `resource.kind = "deck_card"`, with `deck_id`,
`card_id`, and the language and set of the **new** printing: the line
that exists after the change. No new column in the journal.

**Refusals.** Nothing is written, the original line stays intact.

| Case | Verdict |
| --- | --- |
| deck of another account, or unknown identifier (same message) | `not_found` |
| client reference of the deck never created | `unresolved_client_ref` |
| deck archived or deleted | `conflict` |
| new printing identical to the original, after normalising the language | `invalid` |
| original line absent | `not_found` |
| card never printed in the target set, or unknown target language | `not_found` |
| more proxies, or real copies, than the original line holds | `conflict` |
| quantity of the merged line beyond 2³¹ − 1 | `invalid` |
| not enough real copies of the new printing in the deck's storage place | `conflict` |
| proxies to a deck that does not allow them (impossible as long as the invariants hold: a line that plays a proxy implies the permission) | `conflict` |

**The order of a transaction.** The client puts into a single transaction of the
queue (`Outbox.enqueueAll`), for an owned part, first a `stock.transfer`
per other storage place to “Unsorted” for what “Unsorted” lacks, then
the `deck_card.reprint`; for a proxy part, the change alone. No
`deck.update`: a line that plays a proxy implies the permission, and moving
proxies adds none. A refused transfer causes the change to be refused,
for lack of available copies; an applied transfer followed by a refused change has only
moved cards between storage places (accepted, as in the VDB import lot). Cutting the
queue at 200 operations can separate a transfer from the change, with no other effect
than a delay.

**Why a type, this time.** The VDB import lot had avoided a new type by
writing in two stages (the proxy line, then the take), at the price of a line
that can stay in proxy if the take is refused. Here, the user wants the
owned copies to change printing too, and a refusal to leave the original line
as it was: only a single operation, applied under its
savepoint, guarantees this (D4).

Tests: `backend/tests/test_lot18_reprint.py` (contract and case table, numbered
like the plan), `backend/tests/test_migrations.py` (R21).

## Lot 14b (v2.5.0): card loans

Lot 14b (`docs/lots/14b-prets/plan.md`, C11) adds four types, from the
twenty-sixth to the twenty-ninth, entered into the journal CHECK by R22
(`d4b7e2a9c615`), with the `loan` kind and the `loan_id` column. Contract laid down at
step A1; the service is delivered at step B1 (`backend/app/services/loans.py`)
and the client queue is delivered at step C1 (`frontend/src/offline/vtes/`, see the offline layer README). No existing
shape changes: a queue written by v2.4 replays as is,
fingerprints included. A v2.5 queue carrying one of these types, sent to a
v2.4 server, receives a 422 for the batch, which the client's bisection isolates.

| Type | Payload | Online equivalent |
| --- | --- | --- |
| `loan.create` | `client_ref`, `data: LoanCreate` | `POST /prets` (`createLoan`) |
| `loan.update` | `loan: LoanRef`, `data: LoanUpdate` | `PATCH /prets/{loan_id}` (`updateLoan`) |
| `loan.return` | `loan: LoanRef`, `data: LoanReturnCreate` | `POST /prets/{loan_id}/retours` (`returnLoan`) |
| `loan.delete` | `loan: LoanRef` | `DELETE /prets/{loan_id}` (`deleteLoan`) |

`LoanRef` is `{"loan_id": n}` or `{"client_ref": "…"}`, the latter
resolved through the `loan_id` column of the journal. In `LoanCreate`, the person is
a `PlayerRef` (a `player.create` of the same queue, D3), and the source of a
line an `InventoryRef` or a `DeckRef`, client references included; a
`loan.create` has no upsert, its `client_ref` must be free.

**A state, a delta.** `loan.update` with `lines` replaces all the lines of the
loan and their returns: that is how a return is corrected. `loan.return` is a
delta, “these copies come back on that day”: each designated line (by
its printing and its source, a line created offline having no
identifier) receives a return, added to that of the same day if it exists. Two
returns entered on two devices add up; the idempotence key prevents
counting one twice.
A state replayed after a return entered elsewhere erased it: since v2.5.1
(D37), `loan.update` says through `base_lines` which state `lines` started from: the
server only rewrites the lines changed by the action, and refuses it if one
of them changed elsewhere (section “v2.5.1”).

**What the verdict returns.** `resource.kind = "loan"`, with `loan_id`, for the
four types.

**Refusals.** Nothing is written.

| Case | Verdict |
| --- | --- |
| loan, person, storage place or deck of another account, or unknown identifier | `not_found` |
| client reference never created (loan, person, storage place, deck) | `unresolved_client_ref` |
| `client_ref` of a `loan.create` already taken | `conflict` |
| unknown printing or language, line absent from the loan (`loan.return`) | `not_found` |
| loan to “Me”, due date or return before the day of the loan | `invalid` |
| source deck deleted, on a line that still has copies out (a fully returned line can keep it; v2.5.1) | `conflict` |
| not enough available in the source storage place, or not enough real copies not lent in the source deck | `conflict` |
| return beyond what is still outstanding | `conflict` |
| loan from a deck that would cover a championship game already entered (D12) | `conflict` |
| borrowing that serves a deck that is archived, deleted, or whose line of the same printing has not enough proxies (D19, step B2) | `conflict` |
| storage place on a borrowing line, through `loan.update` (D19, step B2) | `invalid` |
| `loan.update` in which a line changed by the action (according to `base_lines` and `lines`) no longer has on the server the value of `base_lines`, nor already that of `lines` (D37, v2.5.1) | `conflict` |

Shape refused by the schema, hence 422 for the whole batch: two sources on one
line, a storage place on a borrowing line (a borrowing line can name a
deck since step A2), two lines of the same printing and same source, two
returns on the same day on one line, more returns than the line has
copies, no line; since v2.5.1, `base_lines` without `lines` or
null.

**A borrowed card in a deck (D19, steps A2 and B2).** Without a new type or
shape: a borrowing line of `loan.create` or `loan.update` names the deck
it serves (`deck`), and `proxy_quantity` of the deck line of the same
printing drops by its unreturned copies; `loan.return` designates the
line by that deck (the “Return” of the deck line), and a return, a
`loan.delete` or a `loan.update` that takes the card out of the deck raises
`proxy_quantity` accordingly, without ever being refused for this, even on an archived
deck. The verdict only names the loan: the client rereads the touched decks (since step C2,
the decks and loans of one refresh, in a single client transaction, and the offline
projection reproduces these variations of `proxy_quantity` without recomputing the deck's status).
For the removal of the proxy permission, the borrowed card counts as
**real** (D21, decided on 2026-12-23, which replaces C22): these operations
go through the watch of Lot 17 (`begin_proxy_watch`) like a line
write, and a deck “In preparation” at the start of the batch that the entry of a borrowing
makes “Complete” loses `proxy_allowed` at the end of the batch (`settle_proxy_watch`). A
leaving (`loan.return`, `loan.delete`, `loan.update`) gives back `proxy_allowed`
automatically. The sequence within one batch is only judged on the result: an
entry followed by the return of the same card, or a return followed by an entry on a
deck already “Complete” (permission given back by the return), leave the deck
as the batch found it, no move from “In preparation” to “Complete” happening
over the whole batch.
`deck_card.upsert`, `deck_card.delete`, `deck_card.reprint` and `deck.delete` that
lower a line below its borrowed copies move them to a line of the same
borrowing without a deck, before the move of D14; `deck.update` that removes
`proxy_allowed` only returns `conflict` as long as a line plays a proxy, as
before: a borrowed card is not one (D21).

**The “−” of a line that holds borrowed cards (D23, step A3,
2026-12-23).** Without a new type, shape or refusal code, and without a new
rule on the server: since D23, a borrowed card that leaves a line
kept in the deck leaves a proxy there, and it is the client that writes it. It
puts, in a single transaction of the queue, the `deck.update`
`proxy_allowed: true` that it already sends before any line that adds
proxies (section “VDB import lot”, “What the client must do”), then the
`deck_card.upsert` of the action increased by one copy and one proxy per borrowed
card that leaves: a “−” on a (2, 0) line all borrowed sends
(2, 1), and not (1, 0), and the “−” at 1 of a borrowed (1, 0) line sends
(1, 1), and not `deck_card.delete` (Q6). The server applies the line as is and takes
the card out as above; the batch ends with a proxy, so the watch of Lot 17 does not
remove the permission, and the deck goes back to “In preparation”. The line
alone, without the permission before it, on a deck that has lost it (D21), returns
`conflict`, like any proxy on a deck without permission. The permission
applied without the line (line refused, queue cut at 200 operations between the
two) leaves a deck allowed with no additional proxy. The same operation replayed
returns `replayed`, and the same values under another key take no
other card out (desired state). The explicit removal of a line remains a
`deck_card.delete`, without proxy or permission (C23, Q7). A queue put away before D23 replays as is,
with the effect of C23. Cases N28 to N36 and R21 of
`backend/tests/test_lot14b_loans.py`, shared table
`backend/tests/fixtures/borrowed_swap_cases.json`.

**Effects on the other types (step B1).** The available part of a storage place takes into account
the loans that come out of it: `stock.upsert`, `stock.delete`, `stock.transfer`,
`deck_card.upsert`, `bundle.deposit` and `deck_card.reprint` can return
`conflict` because of a loan, as because of a deck. `deck_card.upsert`,
`deck_card.delete`, `deck_card.reprint` and `deck.delete` that lower a line
below its lent copies move the surplus to a line of the loan drawn from
“Unsorted” (D14), without refusal. `game.create`, `game.update` and
`tournament.update` return `conflict` when a deck with a lent card would play at a
national championship, a Grand Prix or a continental championship (D12). Since
step B2 (D20, VEKN 4.5), they also return `conflict` when the deck of my
row plays a proxy at these levels, a borrowed card present for the whole tournament
counting as real, except for a tournament already over (D22: last day,
`end_date` failing that `start_date`, strictly before the server's UTC day): `game.create`, `game.update` that brings the game
into a tournament, changes it or changes the deck of my row, and `tournament.update`
whose level moves into the three championships. A `game.update` that keeps
the pair (notes, VP through the table with the same deck) rejudges neither D20 nor, since
B2, D12 (C27). A championship game played with a proxy deck, entered
offline in v2.4 and still queued at the update, would be refused at replay
and would remain visible in Sync: an improbable case, accepted (C28).
`player.delete` returns `conflict` for a person who has a loan.
`inventory.delete` moves the lines lent from the storage place to
“Unsorted”.

Tests: `backend/tests/test_lot14b_loans.py` (contract and case table, numbered
like the plan, green since step B1, with the online routes, D14, the
deletion of a storage place, D12 at replay and the export; cases N14 to N27 and R12 to
R20 of step A2, green since step B2, N21 and R19 according to D21, plus the cases
of D22 and of C26 to C27),
`backend/tests/test_vtes_rules_proxies.py` (D20),
`backend/tests/test_migrations.py` (R22).

## v2.5.1: a borrowed card enters a deck, readable refusals

v2.5.1 (`docs/lots/14d-suites-prets/plan.md`, “Design from step A”,
C37 to C53, then D37 in `docs/lots/14d-suites-prets/decisions.md`) adds neither
type nor refusal code. It adds an optional field, `base_lines`, to
`loan.update` (D37, below). A queue written by v2.5.0 replays as
is, fingerprints included.

**The order of a transaction that puts a borrowed card into a deck (D24).**
The picker, the `+` of a table, “Take from collection”, the import and the update
from VDB put, in a single transaction of the queue, the writes
of the section “VDB import lot” (permission before the first proxy
line, lines where the borrowed card is written as a proxy, transfers, takes),
then one `loan.update` per touched borrowing, which assigns to the deck the chosen part
of the borrowing line (line split, the returns staying on the part without
a deck). The `loan.update` comes last on its deck line: a take
put after it, with an absolute proxy quantity, would bring the proxy back and
return an owned copy to stock. It designates an imported deck by its
client reference. If the deck did not allow proxies before the action and
nothing remains in proxy, a `deck.update` `proxy_allowed: false` closes the
transaction (proposal of question Q8 of the lot).

**What the server does with refusals.** Nothing new. A refused borrowing
(`conflict` for lack of proxies, deck archived or deleted; `not_found` for a
borrowing deleted elsewhere; `unresolved_client_ref` for the deck of a refused
import) leaves the line in proxy and the borrowing without a deck; the closing of
the permission is then refused too, a proxy remaining. A transaction
cut into two batches (200 operations, bisection of a 422) keeps its order and
its result: the watch of Lot 17 removes the permission of a deck that
the borrowing makes “Complete” at the end of the batch that carries the borrowing (D21).
Since D37, a `loan.update` replayed on a line that has changed elsewhere
since the action is refused too, by the same path.

**A state that says where it starts from (D37, 2026-12-29).** `loan.update` can carry
`base_lines`, of the same shape as `lines`: the lines of the loan and their returns
as the client saw them when it computed `lines`. The server then merges
line by line with the state of the loan at the moment of applying it, after the
operations that precede it in the batch. A line has as its key its printing
(normalised language) and its resolved source (client references admitted, omitted
storage place meaning “Unsorted” on an outgoing loan), as its value its quantity and its
returns per day, without regard to order. For each key of the base or
of `lines`:

- same value in the base and in `lines`: the line is not touched, the
  server keeps its own, returns included;
- different values (line changed, added or removed): the line takes the
  value of `lines`, provided the server still has that of the base, or
  already that of `lines`; otherwise, conflict.

A line that only the server has, added elsewhere, is kept. A designation
of the base that leads nowhere is a conflict. A single conflict refuses everything:
`conflict`, nothing is written, with a reason that names the lines:

> This loan has changed since this change was prepared, for example
> through a return entered on another device. Line that changed: Govern the
> Unaligned (EN · Third), without a deck. Nothing is written: reread the loan in
> “My loans” and make the change again.

(“Lines that changed: …; …” in the plural; the source is said as “deck
{name}#{discriminator}”, “storage place {name}”, “Unsorted”, “without a deck” or
“source not found”.) Otherwise, the state written is the merge, and it is that which
the following checks judge: dates, drawing, proxies of the served deck, D12.

The resolution of the lines of `lines` comes before the merge (its `not_found`,
`unresolved_client_ref`, `conflict` and `invalid` are unchanged), the merge
before the other checks, so that a conflicting line returns only the
reason of D37. The client builds the base on its projection, queue included:
a `loan.return` put earlier by the same device is in the base, as are
the line moves that the server writes (deletion of a storage place,
D14, C23). Two `loan.update`s of the same loan in a row chain, the base of the
second being the state written by the first. The same operation under the same key
returns `replayed`; its values under another key are applied without changing
anything. Without `base_lines`, nothing changes: `lines` is the complete state,
last write wins, as in v2.5.0. The other fields of the loan are
not guarded this way. A v2.5.0 refuses the field (422 for the batch, which the bisection
isolates), which only happens after a rollback of the server. The merge
has a twin in the client's projection, on the shared table
`backend/tests/fixtures/loan_merge_cases.json` (to be written). Cases M1 to M12, N44 to
N55 and R29 to R41 of `docs/lots/14d-suites-prets/decisions.md`.

**The text of refusals (D25).** The reasons of a `conflict` (and of the `detail` of an
online 409) are separated by a line break (`\n`), one reason per line, D12
before D20: `game.create`, `game.update`, `tournament.update` and the `loan.*`
operations that judge D12 retroactively. `tournament.update` whose level enters the
three championships returns D12 and D20 in one refusal, where it only returned
D12. D12 says “has N cards lent during the tournament”, D20 “plays N proxy
cards during the tournament”, in the singular for one card. A refusal recorded
by a v2.5.0, joined by a space, keeps its text. Descriptions of
`SyncOperationError.message` and `ErrorResponse.detail` updated in
`contracts/openapi.json`.

## Lot 19: the outcome of a tutorial, per account

Lot 19 (`docs/lots/19-aide-utilisateur/decisions.md`, D4 and A1 to A10) adds
one type, the thirtieth, and one kind, `tutorial`, entered into the CHECKs of the
journal by R23 (`e5c9a1f37b24`). No existing shape changes: a queue
written by v2.5 replays as is. A queue carrying this type, sent to
a server that does not know it, receives a 422 for the batch, which the client's
bisection isolates; back end and front end are deployed together, as in Lot 18.

| Type | Payload | Online equivalent |
| --- | --- | --- |
| `tutorial.record` | `tutorial_key` (key of the tutorial, `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 64 characters at most), `data: TutorialProgressWrite` (`status`: `completed` or `dismissed`) | `PUT /moi/tutoriels/{tutorial_key}` (`recordTutorialProgress`) |

**A monotonic state, not a delta.** The server keeps the most advanced status
(`completed` over `dismissed`): an operation that brings nothing is applied
without writing anything. The write is thus idempotent and indifferent to order, so
that two devices reach the same state whatever the order of their
syncs. It is a deliberate exception to “the last write of the queue
wins”: a late “left” does not undo a “finished” (A4). No clock
is compared.

**What the verdict returns.** `resource.kind = "tutorial"`, all identifiers
null: the tutorial is designated by the key that the client sent, and the journal
has no new column. The owner comes from the session; a key only
designates the account's row, there is no `not_found`.

**Refusals.**

| Case | Verdict |
| --- | --- |
| malformed key, unknown status, extra field | 422 for the batch, before any write |
| new key while the account already has 100 tutorials | `conflict` |

**Client side** (A9). The outcome is written in a transaction that merges the
Dexie mirror (`tutorialProgress`, key `tutorialKey`) with the same rule and puts
the operation in the queue. The mirror is filled by `GET /moi/tutoriels` and emptied
with the local database at sign-out.

Tests: `backend/tests/test_lot19_tutorials.py` (contract, service, route and
`/sync`), `backend/tests/test_migrations.py` (R23).

## Lot 20: the played list of a received game

Lot 20 (`docs/lots/20-lien-jeu/plan.md`, P11 and P12) adds no type.
`GameCreate`, hence `game.create` and `POST /parties`, gains an optional field:

| Field | Shape | Omitted or `null` |
| --- | --- | --- |
| `played_decklist` | non-empty list of `{card_id, quantity}`, quantity of at least 1, each card only once | the deck's current list is frozen, as before |

The list applies to the deck of my row. The server compares it at the moment it
applies the operation: an update of the deck placed earlier in the queue is therefore
taken into account. It reuses or creates a version according to cases A to D of
[regles-vtes.md](regles-vtes.md). In a tournament that already has a version of this deck,
that version prevails, the received list is ignored and no version is created.

**Shifted numbers.** In case D, the latest version moves up by one number. The server
touches `updated_at` of the games and tournaments that carry it, so that the mirror
rereads its number. A version is kept by its identifier, not by its number.

**Refusals.**

| Case | Verdict |
| --- | --- |
| empty list, zero quantity, repeated card, extra field | 422 for the batch, before any write |
| my row has no deck | `invalid` |
| card unknown to the catalogue | `not_found` |

**Compatibility.** The fingerprint only counts the supplied fields: a `game.create`
pending since v2.6 replays as is. A replay returns the stored verdict
and touches no version. An older server refuses the field with 422: the
back end is deployed before the front end, or with it.

Tests: `backend/tests/test_lot20_played_decklist.py`.

## Account language

Two types, thirty-two in all, and one kind, `account`, added to the CHECKs of the
journal by R24 (`a7d3c1e94b60`).

| Type | Payload | Online equivalent |
| --- | --- | --- |
| `account.set_locale` | `data: LocaleWrite` (`locale`: `en`, `fr`, `es`, `de` or `pt-BR`) | `PUT /moi/langue` (`setAccountLocale`) |
| `account.set_card_language` | `data: CardLanguageWrite` (`language_code`: a code of `GET /langues`) | `PUT /moi/langue-cartes` (`setAccountCardLanguage`) |

**A state, and the last write wins.** The operation stores the language whatever the
server had, in the order received: with two devices, the last one to synchronise
decides, even if its choice was made earlier. No clock is compared. Storing the
current value writes nothing, and a replay returns the stored verdict without
undoing a later choice.

**The verdict.** `resource.kind = "account"`, all identifiers null: the account is
that of the session. `account.set_locale` is never rejected: an unknown language, or null,
fails the whole batch (422) before any write.

**Deployment.** A server that does not know the type answers 422 to the batch, as for
`tutorial.record`: deploy the backend first, or both together.

Tests: `backend/tests/test_account_locale.py`, `backend/tests/test_account_card_language.py`.

**Default card language.** Same rules, with one difference: `language` is an open
table, so a code it does not hold is refused alone, `not_found` with the reason
`language_not_found`. On the client the choice is also written, in the same
transaction, in the local account copy (`meta`, `card_language`), which entry forms
read; an answer of `GET /moi` never overwrites a choice still queued.

## Card scan

Three types, thirty-five in all, and one kind, `scan`, added to the CHECKs of the journal by
R25 (`c4e8b2f71a35`).

| Type | Payload | Online equivalent |
| --- | --- | --- |
| `scan.confirm` | `scan_id`, `data: ScanValidation` (card, set, language, optional storage place, `contact`) | `POST /scans/{scan_id}/validation` (`confirmScan`) |
| `scan.delete` | `scan_id` | `DELETE /scans/{scan_id}` (`deleteScan`) |
| `account.set_scan_sharing` | `data: ScanSharingWrite` (`enabled`) | `PUT /moi/partage-scans` (`setAccountScanSharing`) |

**`scan.confirm` adds one copy**, where `stock.upsert` sets a quantity. A scan is handled only once,
which makes the addition safe: a second device that answers the same scan is refused, `conflict`
with the reason `scan_already_handled`, and nothing is added. A scan that expired on the server, or
whose photo never left the phone, still adds its card. An unknown card, set, language or storage
place gives `not_found`, and the scan stays open.

**`scan.delete` and `account.set_scan_sharing` are never rejected.** The sharing choice is a state:
the last write wins, and it applies to the `scan.confirm` that follow it in the queue.

**The verdict.** `resource.kind` is `scan` or `account`, all identifiers null. The journal names
neither the scan nor the card: next to a date, they would link the photos of the study set to the
account. The photos of the handled scans are deleted once the batch is committed.

**Outside the queue**: the photos themselves, sent by `PUT /scans/{scan_id}`.

**Deployment.** An older server answers 422 to the batch: deploy the backend first, or both together.

Tests: `backend/tests/test_lot22_scans.py`, `backend/tests/test_migrations.py` (R25).

## Card scan for decks and loans

Lot 23, in preparation: the contract is laid down (step A1), the services come with step B1 and the
queue writes these types from step C1. Five types, forty in all, and one kind, `loan_draft`, added to
the CHECKs of the journal by R27 (`b6e2d84f0c19`).

| Type | Payload | Online equivalent |
| --- | --- | --- |
| `scan.confirm_deck` | `scan_id`, `data: ScanDeckValidation` (`deck`, card, set, language, `new_copy`, optional `inventory` and `in_place_of`, `contact`) | `POST /scans/{scan_id}/validation/deck` (`confirmScanForDeck`) |
| `scan.confirm_loan` | `scan_id`, `data: ScanLoanValidation` (`loan`, card, set, language, optional `inventory` or `deck`, `contact`) | `POST /scans/{scan_id}/validation/pret` (`confirmScanForLoan`) |
| `scan.confirm_return` | `scan_id`, `data: ScanReturnValidation` (`loan`, the line by printing and source, `returned_on`, `contact`) | `POST /scans/{scan_id}/validation/retour` (`confirmScanReturn`) |
| `loan_draft.save` | `draft_id`, `data: LoanDraftWrite` (`direction`, `player`, `lent_on`, `due_on`, `notes`) | `PUT /prets/preparations/{draft_id}` (`saveLoanDraft`) |
| `loan_draft.delete` | `draft_id` | `DELETE /prets/preparations/{draft_id}` (`deleteLoanDraft`) |

**The three answers are deltas of one copy**, safe for the reason `scan.confirm` is: a scan is handled
only once. `deck_card.upsert` and `loan.update` carry a state, and two devices answering the scans of
one deck would overwrite each other. `scan.confirm` does not change: a queue written by v2.9.0 replays
as it is.

**A source left out is looked for by the server**, on the state it finds when the operation arrives:
"Unsorted" or the only storage place for a deck, the only source for a loan, and a copy that joins the
Collection when none is free. Several possible sources give `conflict`, `scan_source_ambiguous`. A source
the operation names is the only one tried.

**A card checked against a deck** (`checklist` target) is answered by `scan.confirm_deck` too. `in_place_of` names a real
copy of the deck: of the same printing, the card is that copy, and only the scan is closed; of another, it
takes its place, and the replaced copy is free again in "Unsorted". `not_found` if the line no longer exists,
`conflict`, `deck_line_real_copies_insufficient`, if it only has proxies.

**A prepared loan is designated by its identifier, as a client reference.** `LoanRef.client_ref` is looked
up in the journal (`loan.create`), then in `loan.draft_id`, then among the prepared loans. The first
`scan.confirm_loan` creates the loan; those of other devices, and a `loan.update` that follows in the
queue, find it by the same reference. `loan_draft.save` is a state, the last one wins; once the loan
exists, it gives `conflict`, `loan_draft_confirmed`.

**A refusal leaves the scan waiting**, since the scan is closed in the same savepoint. An archived deck
gives `conflict`, `deck_archived`, and a loan whose cards are all back `loan_returned_locked`.

**Scans deleted with their target.** `deck.delete`, `loan.delete` and `loan_draft.delete` delete the waiting
scans of what they delete, and their photos once the batch is committed.

**The verdict.** `resource.kind` is `scan` or `loan_draft`, all identifiers null, for the reason given in
"Card scan". The device reads the loan again to learn its identifier (`LoanRead.draft_id`).

**Outside the queue**: the photo, sent by `PUT /scans/{scan_id}` with its target. The device sends it after
the operation that created the deck or prepared the loan; a 404 or a 409 about the target means it was
deleted, and the reading goes with it.

**Deployment.** An older server answers 422 to the batch: deploy the backend first, or both together.

Tests: `backend/tests/test_lot23_scan_targets.py` (cases expected to fail until B1),
`backend/tests/test_migrations.py` (R27).

## Details of a refusal

`error.code` keeps its five values and `error.message` its sentence, in English for
the services already converted. Three optional fields join them, so that the client
can translate the refusal:

| Field | Content |
| --- | --- |
| `reason` | stable code of the refusal (`venue_name_taken`), the `code` of the online route's `ErrorResponse`; the name `code` was taken |
| `params` | values of the sentence, a flat object |
| `causes` | the reasons of a refusal that has several (`reason` is then `several_reasons`), each with `code`, `params` and `message` |

They are stored in `sync_operation` (`error_reason`, `error_params`, `error_causes`):
a `replayed` operation returns them as they were. They are null for a refusal recorded
before R24, for a service that gives no code yet, and for `mismatched_replay` until it
has one. The client then displays `message`.

The fingerprint of an operation does not change: a queue written by v2.7 is replayed as
it is, and a v2.7 client ignores the three fields. Codes and params are listed in
`contracts/error-codes.json`; the rules are in [contrat-api.md](contrat-api.md),
"Codes and params".

Tests: `backend/tests/test_error_details.py`, `backend/tests/test_error_codes.py`,
`backend/tests/test_migrations.py` (R24).

On the client (`frontend/`): `account.set_locale` is queued like any write; no local mirror
holds it, and its settled entry is pruned with the tutorial progress. While one is pending or
being sent, the language read from `GET /moi` is ignored. `reason`, `params` and `causes` are
kept on the rejected queue entry and translated when displayed (`frontend/src/i18n/refusal.ts`).
