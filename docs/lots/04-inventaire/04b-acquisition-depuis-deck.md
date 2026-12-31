# Lot 4b: Adding a card to the collection from a deck

> Status: closed, amended on 2026-09-29
> Lot: 4b, Acquisition from a deck (taken during Lot 5)
> See also: [../../incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md](../../incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md)

Contract decision taken on 2026-09-25 by the contract architect. It relaxes
decision `docs/lots/00-02-socle/decisions.md` (decision 2) without bypassing it: what changes is that a
deck line write can create the collection entry it needs,
or add to it, in the same transaction.

> **Amendment of 2026-09-29.** This brief stated further down that “there is
> still no deck line without a collection entry”. That is no longer true,
> and this requirement proved untenable: it made a line entirely
> played as proxies impossible to write, whatever the value of the field described
> here. `deck_card` no longer references `card_copy` (revision `f3a91c47b2de`), and
> a line that consumes no real copy no longer asks anything of the
> collection. The rest of the brief holds: `acquired_quantity` is still used to
> bring in **real** copies along with the line that consumes them.
> Full diagnosis in
> `docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`.

## The two needs

1. A proxy becomes a real card. The player was playing a card as a proxy,
   then obtained the physical copy. The line loses a proxy, the collection
   gains a copy, and the line now consumes that copy.
2. A deck existed before the application. It is already built on the table;
   entering it must not require filling in the collection card by
   card first. Adding a line creates the copies at the same time.

## The chosen shape: a field, not a route

A single field, `acquired_quantity`, on the existing line writes:

- `DeckCardCreate` (`POST /decks/{id}/cartes`, and `data` of `deck_card.upsert`);
- `DeckCardUpdate` (`PATCH /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}`).

Integer from 0 to 2³¹ − 1, optional, 0 by default. It says how many physical
copies the write **adds to the collection** under the line's key (card
× language × set), copies that the line consumes immediately.

Converting `n` proxies is therefore written:

```json
PATCH /decks/12/cartes/100432/FR/7
{ "proxy_quantity": 1, "acquired_quantity": 2 }
```

for a line that played three proxies. Building a deck is written:

```json
POST /decks/12/cartes
{ "card_id": 100432, "language_code": "FR", "card_set_id": 7,
  "quantity": 4, "acquired_quantity": 4 }
```

Avenues set aside:

- **A dedicated conversion route** (`POST …/convertir`): one more operation
  in the contract, and one more type in `/sync`, for an effect that a field
  already expresses.
- **A new `/sync` operation type**: the `operation_type` column of the
  journal carries a named CHECK; a new type required a migration. Extending
  `deck_card.upsert` requires none, and the client keeps a single payload
  shape per line write, online and offline alike.
- **An “add to the collection” boolean**: it does not say how many. In a
  line of four copies, two may already be owned and two
  newly acquired.
- **The composition in `DeckCreate`**: creating a deck and its composition in a
  single request would have duplicated all the line rules, and through `/sync` a
  single refused line would have got the whole deck refused. Creating a
  deck with its composition remains a sequence: `deck.create`, then one
  `deck_card.upsert` per line (with `client_ref`), in the same batch. Each
  line carries its `acquired_quantity`.

## The bound that makes the field safe

`acquired_quantity` is not a state of the line but a **delta** on the
collection. It is bounded by the number of real copies the write adds to the
line:

```
acquired_quantity ≤ (quantity − proxy_quantity) après − (quantity − proxy_quantity) avant
```

a new line starting from 0. Beyond that, 422 (`loc = body.acquired_quantity`),
or `invalid` through `/sync`. Three reasons:

- a copy acquired from a deck is, by definition, in that deck;
  adding to the collection alone belongs to `/stock`;
- converting more proxies than the line removes becomes impossible to
  write;
- replaying identically a `PATCH` that acquires returns a 422 instead of counting
  the same cards twice, and a replayed `POST` already returns a 409 (existing
  line). The direct routes are therefore safe to replay, without a journal.

For a new line, the schema checks the bound on its own
(`acquired_quantity ≤ quantity − proxy_quantity`). For an existing line,
only the service knows the previous state.

## Rules, point by point

| Situation | Online response | `/sync` verdict |
| --- | --- | --- |
| Collection entry absent, `acquired_quantity > 0` | entry created with `quantity_owned = acquired_quantity`, empty notes | `applied` |
| Entry absent, `acquired_quantity = 0` (or omitted), line consuming real copies | 409: real copies must come from the collection | `conflict` |
| Entry absent, line entirely proxies (`quantity == proxy_quantity`) | accepted, no entry created (amendment of 2026-09-29) | `applied` |
| Entry present | `quantity_owned += acquired_quantity` | `applied` |
| Total beyond 2³¹ − 1 | 409, nothing written | `conflict` |
| Available copies insufficient despite the acquisition | 409, neither entry created nor increment | `conflict` |
| Bound above exceeded | 422 | `invalid` |
| Archived or deleted deck | 409 | `conflict` |
| Unknown deck | 404 | `not_found` |
| `proxy_quantity > 0` on a deck without `proxy_allowed` | 409 | `conflict` |
| Unknown language (entry to be created) | 404 | `not_found` |
| Non-existent printing, unknown card | 404 | `not_found` |
| Line already present (`POST`) | 409 | the upsert replaces it, bound included |

The acquired copies count in what is owned **before** the availability
check: a line of three cards can acquire two and take the
third from free stock.

The fallback to `XX` for an unknown language remains a decision of the client
queue (`docs/lots/03-sync/decisions.md`); the server answers `not_found`.

## Atomicity

All checks pass before the first write. The collection entry
and the line are then written in the same transaction and validated by a
single commit: a refusal from the database (race, constraint) cancels both. Through
`/sync`, the two writes sit under the operation's savepoint,
and a refusal returns to that point without leaving anything partial.

## Replay through `/sync`

- Same `operation_id`, same body: `replayed`, nothing is reapplied. It is the
  journal that protects the delta, as for `bundle.deposit`.
- Same entry queued twice under two keys: the second lands on the
  line already written, the bound is 0, verdict `invalid`. The collection is
  not counted twice.
- An operation queued before this lot keeps its fingerprint: `fingerprint`
  only hashes the supplied fields, and the new field, absent, does not enter it.

## What does not change

- No migration, no table, no operation and no `/sync` type
  added. The contract stays at 24 operations. (The amendment of 2026-09-29 adds a
  migration, but no operation: it only touches the foreign keys of
  `deck_card`.)
- `deleted_deck_card` is not concerned: a frozen decklist reserves nothing
  and is not written to. Deleting a deck does not remove from the collection the
  copies acquired through it: the acquisition is final.
- A new deck is still not born `active`: create it as a draft,
  compose it, then activate it, in the same batch if need be.
- The responses (`DeckCardRead`, `/sync` verdicts) do not change. The verdict
  of a `deck_card.upsert` designates the line; its triple is also the key of
  the collection entry to refresh.

## Test cases

Covered by `backend/tests/test_deck_acquisition.py`:

- creation of the missing entry, increment of an existing entry (including
  one entirely allocated elsewhere), top-up from free stock, proxies on a deck
  that allows them;
- without acquisition, the entry must exist as soon as the line consumes a
  real copy (409), explicit `0` identical to absence; a line
  entirely proxies passes without an entry (amendment of 2026-09-29);
- allocation refusal without partial write; refusal from the database (test
  trigger on `deck_card`) which also cancels the created entry, online and through
  `/sync`;
- bounds of the field (negative, beyond 2³¹ − 1, `null`, decimal) and business
  bound (more than the line consumes);
- `quantity_owned` ceiling as 409, on addition as on conversion;
- unknown language, non-existent printing, unknown card (404); archived,
  deleted (409) or unknown (404) deck; proxy not allowed (409); line already
  present (409);
- nominal conversion, partial conversion from free stock, conversion without
  lowering the proxies or beyond the proxies removed (422), replay of a `PATCH`
  (422, no double counting), conversion short of copies (409), purchase
  of extra copies for a line, withdrawal of `proxy_allowed`
  after complete conversion;
- acquired copies kept after deletion of the deck;
- `/sync`: deck created and composed in the same batch, complete build of a
  legal deck then activation, `replayed` replay, duplicate under another key
  (`invalid`), conversion on an existing line, refusal that does not stop the batch,
  `conflict` and `not_found` refusals identical to the online route, fingerprint
  unchanged for an operation without the field.

## Left to do outside the contract

- **Offline layer** (`frontend/src/offline/`, pwa-offline): carry
  `acquired_quantity` in the line actions; in the local mirror, create
  or increment the stock entry optimistically at the same time as the
  line; apply the same bound before queuing, so that an `invalid`
  refusal remains the exception; do not empty `settled` before the stock
  mirror reflects the acquisition.
- **UI** (frontend): “I own these cards” checkbox or counter when adding
  a line; “this is no longer a proxy” action on a line with proxies.
