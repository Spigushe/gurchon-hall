# Lot 6, accounts and multi-user: implementation plan

> Status: closed, Lot 6 delivered (PR #39)
> Lot: 6, Accounts and multi-user
> See also: [../03-sync/brief.md](../03-sync/brief.md)

Entry brief of the lot, written by the contract architect before any
implementation, on the principle of `docs/lots/04-inventaire/plan.md` and of
`docs/lots/03-sync/brief.md`. It sets out what is settled, proposes what remains to be
settled, splits the work by agent and lists what can break. It does not
replace `docs/roadmap.md` (the scope); the formal detail of the schemas
will come from the exported contract (`contracts/openapi.json`).

All the decisions have been taken as of 2026-10-01. Proposals P1 to P5
of the first draft were settled by the user, partly otherwise than
proposed: the “Final decisions” section replaces them. Several of
them align with barrins-project (`apps/barrins_identity`), so that the
pilot stays transposable.

## Scope

The pilot leaves single-user. The lot brings four things:

1. **Accounts**: sign-up, sign-in, sign-out, reading the current
   account, hashed passwords, revocable server-side sessions.
2. **An owner on every private piece of data**: collection, decks, synchronisation
   log, and right now the Lot 7 tables, still empty.
3. **Partitioning of the API**: every business route requires a session and only
   sees the account's data; what belongs to another account does not
   exist (404, never 403).
4. **Partitioning of the client**: IndexedDB database, `/sync` queue, idempotency
   keys, HTTP cache, change of account and sign-out let
   no data pass from one account to another.

Added to this is a two-level role (`user`, `admin`), which in this lot only serves
to restrict `POST /langues` to administrators (P4).

What the lot does not do: no games or tournaments (Lot 7, of which it only sets
the owner of the tables), no e-mail sending (the address serves
as sign-in identifier, it is never verified nor used to
write), no deck sharing between accounts, no account deletion,
no password change through the API (reset by CLI
only, see P2). The deck legality rules do not change.

**D0: Order of the lots.** Lot 6 starts on 2026-10-01, right after
Lot 5c, **before** the Search lot, which is postponed. It is an accepted departure from
the order planned until then (5c, Search, Lot 6), recorded as a fact and not
reopened. Lot 6 arrives after the desktop breakpoint and after the symmetry
audit: it **delivers its screens in both layouts**, mobile and
desktop, and leaves nothing for a symmetry lot to catch up on.

### Starting state

Read on `backend/vtes.db` on 2026-10-01, at revision `f3a91c47b2de`:

| Table | Rows |
| --- | --- |
| `card_copy` | 28 |
| `deck` | 1 (“Banu Princes”) |
| `deck_card` | 20 |
| `deleted_deck_card` | 0 |
| `sync_operation` | 58 |
| `player`, `tournament`, `game`, `participation`, `venue` | 0 |
| `language` | 4 (EN, ES, FR, XX) |

CLAUDE.md still announces eight stock entries and no composition line:
the database has lived since. It is the user's database, with their real collection,
and that is what drives the choice of migration (D5). The figures are to be
read again just before applying the migrations.

## Decisions settled by the user

**D1, A single server-side session, no JWT.** No access/refresh
pair: a single token, a single lifetime. An `auth_session` table
holds the sessions; the browser receives an opaque token in an
`HttpOnly`, `Secure`, `SameSite` cookie. Only the digest of the token is stored in
the database. Revoking a session means deleting its row: immediate effect, without
a deny list or waiting for expiry. A JWT would have required the opposite (validity
carried by the token, revocation by list) for no gain on an
application with a single API.

A session lasts **14 days** from sign-in. The figure replaces
the 30 sliding days and the 180-day cap of the first draft; there is only
one deadline, `expires_at`, set at sign-in and never pushed back
(the reading retained of a single lifetime, see “Points of interpretation”). Offline,
local access survives expiry as long as the queue is not empty,
until reconnection (P3).

**D2: The deck discriminator becomes unique per account.** Uniqueness goes from
(`name`, `discriminator`) to (`user_id`, `name`, `discriminator`). It is a
**change to the identity rule** settled in Lot 2 pass 2 (`docs/lots/00-02-socle/decisions.md`), not an
index detail. Rewording, to be carried over to `docs/lots/06-comptes/decisions.md` at closing:

> The pair (name, discriminator) is unique among **all the decks of one
> account**, deleted ones included. The server draws the discriminator among those that this
> account has not yet taken for this name; the 409 “the 9999 discriminators of this
> name are taken” counts only the account's decks. Two accounts may each have
> a “Banu Princes#1234”: the display identity of a deck is no longer
> global.

Why: with global uniqueness, a discriminator collision between two
accounts would make the draw retry, and the 9999 discriminators of a common name
could run out because of other people's decks. The exhaustion 409
would become an oracle (“other accounts have many decks of this name”).
A consequence to keep in mind for Lot 9 (VDB import) and for any future
sharing: a deck can no longer be designated unambiguously without its owner.

**D3, Sign-out with a non-empty queue: warn, then purge on
confirmation.** If the local queue holds unsettled operations (pending
**or** refused: a refused operation is an entry that the
user has not yet corrected), sign-out displays the number
of operations concerned and warns that they will be lost. On explicit
confirmation, the account's IndexedDB database is deleted in full (mirrors, queue,
`settled`, `client_ref` mappings). Without confirmation, nothing moves. An
empty queue signs out without a question, with the same purge.

**D4, Order of the lots**: replaced by D0 (immediate start, Search
postponed). The lot's screens are still born in both layouts.

## Architect's decisions, confirmed by the user

**D5: Existing data is converted, not refused.** First
migration of the project that rewrites business data. Lot 4 had done
the opposite (D3 of `docs/lots/04-inventaire/plan.md`: migrations refused on
non-empty tables). The choice differs for three reasons:

1. There is data, and it is the real data. In Lot 4, the tables were
   empty and conversion code would never have run. Here, refusing would force
   the user to empty their collection to move up a version.
2. The conversion is total and involves no choice. In Lot 4, attaching an existing
   stock entry to a set would have required guessing a printing
   row by row. Here, every existing row has exactly one possible
   owner, since there has only ever been one user: the conversion is an
   `UPDATE` with a constant value, without heuristics.
3. It is the Barrin case. D3 of Lot 4 described itself as a “pilot choice, not a
   model to reproduce on Barrin, where there will be data to take over”.
   Barrin will have the same move from single to multi-user on a database in
   service: this lot is its model, and must be tested on a populated database.

The `sync_operation` log is converted like the rest, and this is essential:
an already settled operation still waiting in a queue (`settled` case, or
lost response) must remain a replay after the migration. If its 58 rows
had no owner, the replay under the legacy account would not
find them and would apply again, for example, the adding of a product.

**D6: A legacy account receives the existing data.** The first
revision creates an account with fixed identifier `1`, provisional username
`compte-historique`, provisional address
`compte-historique@gurchon-hall.invalid` (reserved domain, RFC 2606, which cannot
belong to anyone), role **`admin`** (P4), with an **unusable
password**: the stored value (`!`) is not an Argon2 digest, the
verification always fails, no sign-in is possible. A CLI script
then sets the real address, the real name and the real secret (`claim-legacy`,
see A2). The migration therefore knows no secret, reads no environment
variable and replays identically everywhere. The account is claimed by
CLI and not at the first `POST /inscription`, which would let the first person
to sign up inherit the collection: all the more necessary since
sign-up is open (P2). Confirmed by the user.

**D7: All private data has an explicit owner from this lot on,
Lot 7 tables included.** `player`, `tournament`, `game`, `participation`
and `venue` receive their `user_id` now, while they are empty. Lot 7
will thus have no ownership migration to write, and its routes will be
born scoped. The cost is zero today; later, it would be a
second conversion. Confirmed by the user, `venue` included (P5).

D5 is also confirmed as it stands.

## Data model

Two new tables, owner columns on nine existing tables. The
model goes from 23 to **25 tables**. The `signup_invitation` table of the first draft
is dropped: sign-up is open (P2).

### New tables

**`user_account`**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | integer, PK | the legacy account has identifier `1` (D6) |
| `email` | `String(320)`, unique, NOT NULL | sign-in identifier (P2); unique index `uq_user_account_email`; normalisation rule (case) to be set by the architect and applied on write as on lookup |
| `username` | `String(32)`, unique, NOT NULL | public handle, `^[A-Za-z0-9_-]{3,32}$` (P2); unique index `uq_user_account_username` |
| `password_hash` | `String(255)` | Argon2id PHC string; `!` for an unusable password |
| `role` | `String`, NOT NULL, default `user` | closed enum `user` / `admin` carried by a named CHECK, like the other enums of the model (P4); `admin` for the legacy account |
| `created_at`, `updated_at` | `UtcDateTime` | `TimestampMixin`, output suffixed “Z” |

No address verification or deactivation column: there is no
e-mail verification (P2), and account deletion or suspension are
out of the lot. Adding them later is an additive migration.

**`auth_session`**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | integer, PK | |
| `user_id` | FK `user_account.id`, `ON DELETE CASCADE` | indexed |
| `token_hash` | `String(64)`, unique | hexadecimal SHA-256 of the token (P1); it is the lookup key |
| `created_at` | `UtcDateTime` | instant of sign-in |
| `expires_at` | `UtcDateTime` | `created_at` + 14 days, never pushed back (D1) |

No `revoked_at`: revoking means deleting the row (D1). No
`last_used_at` nor absolute cap: with a fixed deadline, no request
has to write to `auth_session`, and the question of a refresh that
would wait for the write lock disappears. Expired sessions are purged
at the sign-in of the account concerned and by a CLI command; they serve
no other purpose.

### Owner columns

General rule: integer `user_id`, **NOT NULL**, foreign key to
`user_account.id` **without** `ON DELETE` (account deletion is out of the lot;
when it comes, it will be done by an explicit service, not by a cascade
that would silently empty a collection). Exception: `sync_operation`, which has
no foreign key by design (CLAUDE.md § 6, portability to Barrin) and
keeps that principle: `user_id` there is an identifier, not a relation.

| Table | Change | Why |
| --- | --- | --- |
| `card_copy` | `user_id` enters **at the head of the primary key**: (`user_id`, `card_id`, `language_code`, `card_set_id`). The composite FK to `card_printing` does not change. | Two accounts each own their entry for the same card, language and set. The paths `/stock/{card_id}/{language_code}/{card_set_id}` stay as they are: the account comes from the session, not from the URL. |
| `deck` | `user_id`; `uq_deck_name_discriminator` replaced by `uq_deck_user_id_name_discriminator` (`user_id`, `name`, `discriminator`); new uniqueness `uq_deck_id_user_id` (`id`, `user_id`), target of the composite FKs below. | D2; the second uniqueness is logically redundant with the PK, but SQLite requires a declared unique key for a composite FK to target it. |
| `deck_card` | `user_id`, a copy of the deck's; the simple FK `deck_id → deck.id` (CASCADE) becomes the composite FK (`deck_id`, `user_id`) → `deck` (`id`, `user_id`), CASCADE. The index `ix_deck_card_card_id_language_code_card_set_id` becomes `ix_deck_card_user_id_card_id_language_code_card_set_id`. PK unchanged. | See below. |
| `deleted_deck_card` | none | The owner is read through the deck; a frozen decklist counts in no sum. |
| `sync_operation` | `user_id`; the uniqueness of `operation_id` becomes `uq_sync_operation_user_id_operation_id`; the partial index `ux_sync_operation_client_ref` becomes (`user_id`, `client_ref`) with the same condition `client_ref IS NOT NULL AND status = 'applied'`. | Idempotency and client references per account (§ “Contract”, `/sync`). |
| `player` | `user_id`; unique `name` becomes (`user_id`, `name`); `ux_player_is_me` becomes a partial unique index on `user_id` with `WHERE is_me = 1`. | One “Me” per account, not only one in the whole database. |
| `venue` | `user_id`; unique `name` becomes (`user_id`, `name`). | P5. |
| `tournament`, `game` | `user_id`; uniqueness (`id`, `user_id`) on each. | Targets of the composite FKs. |
| `participation` | `user_id`; composite FKs (`game_id`, `user_id`) → `game`, (`deck_id`, `user_id`) → `deck`. Likewise `game` (`tournament_id`, `user_id`) → `tournament` and (`venue_id`, `user_id`) → `venue`, `tournament` (`venue_id`, `user_id`) → `venue`. | The database refuses that a game points to the deck, tournament or venue of another account. |

**Why `deck_card` carries its own `user_id`, a consequence of
`f3a91c47b2de`.** As long as `deck_card` pointed to `card_copy` through an FK, the database
linked a deck line to the collection entry it consumes; with a
`user_id` in the key of `card_copy`, this FK would by itself have guaranteed that
the deck and the copy had the same owner. The seventh revision
removed that link to allow the all-proxy line: nothing any longer links a
deck line to a collection entry, other than the equality of keys that the
service computes. Without `user_id` on `deck_card`, this equality could no longer
be computed without joining `deck` on every sum, and a forgotten join in a
single service would make one account's decks count against another's
collection. With `user_id` on the line, the match becomes again an equality of
four columns, the same on both sides (`CardCopy.deck_allocations`,
`DeckCard.card_copy`), served by an index; and the composite FK to
`deck (id, user_id)` guarantees that this copy cannot diverge from the deck.
`deleted_deck_card` does not need it: it reserves nothing and is only read
through its deck.

For composite FKs with a nullable column (`participation.deck_id`,
`game.tournament_id`, `game.venue_id`, `tournament.venue_id`): SQLite applies
`MATCH SIMPLE`, a NULL column disables the check. This is the intended
behaviour (friendly game without a tournament, opponent participation without a deck).

### Rules spanning several rows, reworded (skill `regles-vtes`)

**Stock accounting (CLAUDE.md § 6), new scope.** This is not an
implementation detail of `services/stock.py`, it is the rule itself that
changes domain:

> For **each account** and each entry of its collection (card × language ×
> set), the sum of the real copies (`quantity - proxy_quantity`)
> allocated by the live decks **of that account** (archived included) does not exceed
> the `quantity_owned` of that entry. A deck line that consumes at least
> one real copy requires an entry **of the same account**. The decks of another
> account never enter the sum.

If the sum stayed global (today's `allocated_real`, which filters card,
language and set without an owner), two defects would appear from the
second account on: B's decks would prevent A from lowering their own quantity
or deleting their entry, and the message of the 409 (“3 copy(ies) are
allocated to decks”) would reveal to A what B plays. `allocated_real`,
`proxies_allocated`, `update_copy`, `delete_copy`, `deposit_bundle` and the adding
of a deck line all take the account as a mandatory parameter, without a default
value: a call that forgets it must fail at type checking, not count
globally.

**Identity of a deck**: D2 above.

**Single-deck tournament** (Lot 7): unchanged in its wording (“all my
participations in a single-deck tournament point to the same deck”), but “my”
now designates the `is_me` player **of the account** that owns the tournament.

**Legality of a deck**: unchanged. The five rules of § 5 bear on the
composition and the catalogue, which is shared.

## Alembic migration sequence (skill `migrations-alembic`)

Two revisions after `f3a91c47b2de`. Identifiers to be drawn by Alembic; they are
noted here R8 and R9.

### R8: accounts and sessions

- Creates `user_account` and `auth_session`.
- Inserts the legacy account: `id = 1`, `username = 'compte-historique'`,
  `email = 'compte-historique@gurchon-hall.invalid'`, `role = 'admin'`,
  `password_hash = '!'`, timestamps at the time of the migration. Literal
  values, no read of the database: the upgrade renders offline
  (`upgrade f3a91c47b2de:R8 --sql`).
- Touches no existing table.
- **Downgrade**: refused (`RuntimeError` before any change) if there is an
  account other than `1`. Dropping `user_account` would lose accounts that
  the user created, with their identifiers; better an explicit stop
  that says which ones. With the legacy account alone, the downgrade drops the
  tables (and the sessions with them).

### R9: owner on the data

Order imposed by the key dependencies: `deck` before `deck_card`, `venue` and
`tournament` before `game`, `game` before `participation`.

For each table concerned, the same sequence, whether it is empty or not:

1. rename the table (`ALTER TABLE … RENAME TO _old_…`);
2. create the new one with hand-written DDL, `user_id` NOT NULL and the
   new constraints;
3. copy the rows across setting `user_id = 1` (`INSERT INTO … SELECT …, 1
   FROM _old_…`); for `deck_card`, `user_id` comes from the constant, since
   all existing decks belong to account `1`;
4. drop the old table, recreate the indexes.

A single rule for all the tables, empty or not: no emptiness guard
on the Lot 7 tables, and no different conversion code depending on whether there
are rows. If a Lot 7 table held a forgotten test row, it
would be attached to the legacy account instead of blocking the migration, the
opposite of the trap experienced on 2026-09-29 with the Lot 4 guards.

**Recreation by hand rather than batch mode**, for the reason already measured at
`f3a91c47b2de`: batch mode copies the constraints in an order that varies
from one process to another, and a round trip compared to the letter would only be
green one time in two. A welcome side effect, as for the seventh
revision: without schema reflection or data reads, the upgrade renders
offline (`upgrade R8:R9 --sql`), and the `xfail` that targets the head must be
re-examined (it bears on the Lot 2 and Lot 4 revisions, not on these).

`migrations/env.py` already switches off `PRAGMA foreign_keys` during the migration and
runs `foreign_key_check` at the end: without that switch, renaming then
dropping `deck` would trigger the cascades to `deck_card`. The final check
also verifies that each copied `user_id` designates an existing account.

The existing constraint names (`discriminator_format`,
`quantity_owned_positive`, `proxy_quantity_within_quantity`…) are copied
identically: the round-trip test compares the schema to the letter.

**Downgrade of R9**: refused (`RuntimeError`, before any change, with
the number of rows per table) as soon as a row of one of the nine tables
belongs to an account other than `1`. It is the exact criterion of what the
previous schema cannot represent: two homonymous decks with the same
discriminator in two accounts, two stock entries with the same key, two
operations with the same `operation_id`. A second account without any data does not
block R9, but it blocks R8: in practice, **one does not go back below
Lot 6 as long as there is an account other than the legacy account**. Otherwise, the
downgrade removes the columns and restores the global uniquenesses without loss.

Migration tests (QA): upgrade and downgrade on an empty database; **upgrade on a
populated database** reproducing the starting state (stock entries, deck with
real and all-proxy lines, log with an applied `client_ref`
creation), then checking that everything belongs to account `1`, that the
stock accounting gives the same availabilities as before and that the replay
of a logged operation stays `replayed`; refusal to downgrade with a second
account or a foreign piece of data; `--sql` of R8 and R9; round trip to the
letter.

## API contract

### Authentication routes

Paths in French, `operationId` in English camelCase, like the rest of the
contract. Four operations.

| Route | `operationId` | Role | Responses |
| --- | --- | --- | --- |
| `POST /inscription` | `signUp` | creates an account (`email`, `username`, `password`), active at once, role `user` forced by the server, and opens a session | 201 `UserRead` + `Set-Cookie`; 409 address or name already taken; 422 (including any unknown field, `role` among them); 429 + `Retry-After` |
| `POST /connexion` | `logIn` | opens a session (`email`, `password`) | 200 `UserRead` + `Set-Cookie`; 401 invalid credentials; 429 + `Retry-After` (P1) |
| `POST /deconnexion` | `logOut` | deletes the current session, erases the cookie | 204, **always**, even without a valid session: sign-out is idempotent |
| `GET /moi` | `readCurrentUser` | account of the session | 200 `UserRead`; 401 |

`UserRead`: `id`, `email`, `username`, `role`, `created_at` (UTC suffixed
“Z”), all required in output (`ReadModel`). Never a digest or a
token in a response body: the token only travels in `Set-Cookie`.

`POST /moi/mot-de-passe`, proposed as an option in the first draft, does not appear in
the final decisions and **does not go into** this lot, for lack of validation: a
password is reset by CLI (P2). Adding it later is one more
route, without a migration.

`POST /langues` stays in the contract, restricted to the `admin` role (P4).

The contract goes from 24 to **28** operations (+ 4 authentication routes).

### Session cookie

- Token: 32 random bytes (`secrets.token_urlsafe(32)`), never stored in
  clear text.
- Attributes: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, without `Domain`,
  `Max-Age` equal to the remaining absolute cap. In production, name prefixed
  `__Host-` (which imposes `Secure`, `Path=/` and the absence of `Domain`).
- `SameSite=Lax` rather than `Strict`: `Strict` brings nothing more to an
  SPA that only calls the API with `fetch` from its own origin, and neither of the
  two protects against a neighbouring subdomain, which is of the same site. For
  the latter, write methods (`POST`, `PATCH`, `DELETE`) check
  the `Origin` header against `BACKEND_CORS_ORIGINS` and return 403 if it does not
  match: the only 403 of the contract that bears on no resource and
  therefore reveals nothing. Hosting on Barrin's infrastructure (Lot 11)
  makes this case realistic.
- CORS: `allow_credentials` goes from `False` to `True` (`backend/app/main.py`),
  with the current closed list of origins, which remains mandatory (no `*`
  with cookies). On the client side, `credentials: "include"` on the generated
  client and on the `/sync` transport.
- Development: `localhost:5173` and `localhost:8000` are of the same site
  (the port does not count), the cookie passes. `127.0.0.1` and `localhost`, on the other hand,
  are two sites: mixing the two breaks the session without a message. The
  `Secure` flag is driven by a variable (`SESSION_COOKIE_SECURE`, true by
  default); Chrome and Firefox accept a `Secure` cookie on
  `http://localhost`, **[to be checked]** on the versions in use, hence the
  fallback variable. *Checked by hand on 2026-10-28 on the browser in use.*

### 401 and 404

- **401**: no session, session unknown, expired or deleted. Body
  `ErrorResponse` (`{"detail": "Authentification requise."}`). The refusal is
  produced by a FastAPI dependency written for the project, not by
  `APIKeyCookie(auto_error=True)`, whose refusal code (403 or 401) has varied
  across FastAPI versions. The cookie is declared in the contract as a
  security scheme (`apiKey`, `in: cookie`) so that the client and the docs
  know about it, and each protected operation documents its 401.
- **404**: everything that belongs to another account, with **the same message**
  as for an identifier that does not exist (“Deck 12 introuvable.”). Never
  403, never a message that would tell the two cases apart.
- **Order of the checks**: authentication first. An unauthenticated
  request on `/decks/999999` returns 401, not 404: without a session, one
  learns nothing about the existence of a resource.
- **403 for an insufficient role**: `POST /langues` called by a `user`
  account returns 403 (“Droits insuffisants.”), like Barrin's
  `require_role`. This refusal bears on a **route**, not on a resource of another
  account: it reveals the existence of nothing, and the rule “404, never 403”
  for other people's data remains whole. It is, with the `Origin` check
  above, the only other 403 of the contract.

### What is public, what is protected

| Routes | Access |
| --- | --- |
| `/health` | public |
| `GET /cartes`, `GET /cartes/{id}`, `GET /extensions`, `GET /bundles`, `GET /bundles/{id}`, `GET /langues` | public: shared read-only catalogue, public krcg data, needed by the local mirror even before the first sign-in (P5) |
| `POST /inscription`, `POST /connexion`, `POST /deconnexion` | public |
| `POST /langues` | session required **and** `admin` role (P4) |
| everything else: `/stock…`, `/decks…`, `POST /bundles/{id}/stock`, `POST /sync`, `GET /moi` | session required, the account's data only |

Every authenticated response carries `Cache-Control: private, no-store`. The service
worker caches no API route (no `runtimeCaching`, `docs/lots/00-02-socle/decisions.md`), but the browser's HTTP cache, for its part, could serve again the response
`GET /stock` of account A after account B signs in in the same
browser.

### Scoping of the existing routes

No path changes and no existing body schema gains a
`user_id`: the owner comes from the session, never from the client. A
`user_id` field sent in a body would be refused with 422 (`extra="forbid"` of the
write schemas), like any unknown field.

- `/stock`: list, read, create, update, delete on the
  account's entries; one same key (card, language, set) exists
  independently in each account.
- `POST /bundles/{id}/stock`: the product is shared, the adding goes into the
  account's collection.
- `/decks`: lists and reads filtered by account; a deck of another account,
  live or deleted, returns 404 on all routes, `/legalite` included.
- `/decks/{id}/cartes`: a line that consumes real copies draws from the
  collection of the deck's account, which is the session's.

### `/sync`

- The route requires a session. It is checked **once**, before taking
  the write lock; a session that expires during the processing of the batch does not
  interrupt it. A 401 means, like a 503, that **nothing has been
  applied**: the batch is sent again unchanged after reconnection.
- **Idempotency per account**: the key is (`user_id`, `operation_id`). The
  search for already settled keys filters on the account. An `operation_id`
  already used by another account is treated as new: no
  `replayed` that would return someone else's verdict (data leak), no
  `mismatched_replay` that would reveal that the key exists elsewhere.
- **Client references per account**: the `client_ref → deck_id` resolution and
  the uniqueness of applied creations filter on the account. A `client_ref`
  taken by another account behaves exactly like an unknown reference
  (`not_found`, same message), and can be created by the current account.
- All operations designating a deck (`deck_id` or `client_ref`) return
  `not_found` for a deck of another account, with the message of a
  non-existent deck.
- The eight operation types and their payloads do not change. The
  brief `docs/lots/03-sync/brief.md` receives a “Lot 6” section in the same
  step as the contract (A1).

### Bounds

As everywhere else, 422 rather than 500: `username` follows
`^[A-Za-z0-9_-]{3,32}$` (P2); `email` is validated as an address (`EmailStr`,
like Barrin, which adds the `email-validator` dependency) and bounded to 320
characters; the password follows the complexity rule of P1, **not trimmed**,
with a maximum length (128 in the first draft, value to be confirmed by
the architect). A password of several megabytes must be refused before
hashing, otherwise it becomes a means of running Argon2 on an oversized
input.

## Final decisions (P1 to P5), settled by the user on 2026-10-01

The five points proposed in the first draft are settled. Where the user
chose to align with barrins-project, the reference is
`C:\Users\Martin\Desktop\barrins-project\apps\barrins_identity`:
`app/core/security.py` (hashing), `app/schemas/auth.py` (password
and name rules), `app/config/base.py` (costs and rate limit),
`app/core/rate_limit.py` (slowapi), `app/dependencies/auth.py` and
`apps/barrins_api/app/core/roles.py` (roles).

### P1: Hashing and sign-in protection (aligned with Barrin)

- **Password: Argon2id**, through `argon2-cffi`, with **Barrin's costs**,
  read from the configuration and overridable by environment variable
  as at Barrin: `ARGON2_MEMORY_COST_KIB=65536`, `ARGON2_TIME_COST=3`,
  `ARGON2_PARALLELISM=4`. A single `PasswordHasher` built when the module
  is loaded; `verify_password` never raises (returns `False` on an invalid
  digest, which covers the `!` of the legacy account); `needs_rehash` on
  each successful sign-in to evolve the costs without a migration.
  Checked on 2026-10-01: `argon2-cffi` 25.1.0 with `argon2-cffi-bindings`
  26.1.0 installs as a wheel under CPython 3.14.4 Windows; installation under
  Linux remains to be confirmed in CI (`abi3` wheels).
- **Evening out the response time, taken from Barrin**: a dummy
  digest is computed once when the module is loaded, and `dummy_verify` verifies it
  when the sign-in address matches no account. An existing account
  and a non-existent one thus cost the same Argon2 pass.
- **Password policy, Barrin's**: at least 12 characters, including
  one lowercase letter, one uppercase letter, one digit and one symbol, by the expression of
  `PASSWORD_PATTERN`. As at Barrin, the check goes through a
  Pydantic `AfterValidator` (the Rust engine of Pydantic v2 does not support
  lookaheads); the pattern is only **exposed** in the OpenAPI schema through
  `json_schema_extra`, not applied by `Field(pattern=...)`. Added to this is a
  maximum length (see “Bounds”), which Barrin does not have. The NFKC
  normalisation of the first draft is not taken over, Barrin does not do it.
- **Rate limiting through `slowapi`, like Barrin**: a shared `Limiter`,
  key = IP address (`get_remote_address`), decorator on `POST /connexion` at
  **5 per minute** by default, read from a variable (`LOGIN_RATE_LIMIT`) to
  adjust it to the pilot's scale. Beyond that, 429 + `Retry-After`. Counters in
  process memory: reset on restart, not shared between
  processes, a limitation accepted for a single-process uvicorn. Behind Barrin's
  proxy, the IP will come from `X-Forwarded-For`, to be configured in Lot 11.
  Sign-up being open, `POST /inscription` receives the same protection,
  with its own variable (see “Points of interpretation”).
- Session tokens: digest at rest, yes. Plain SHA-256, not Argon2:
  the token has 256 bits of entropy, a slow hash protects against nothing and
  would cost 64 MiB of memory per request. The benefit is real: a copy of
  `vtes.db` (backup, file attached to a ticket) yields no usable
  session.
- **No oracle on sign-in**: a single 401 message for an unknown
  address and a wrong password, and `dummy_verify` when the address
  does not exist, so that both cases take the same time. No periodic
  password expiry, no check against a list of compromised
  passwords (no network dependency on the server).

### P2: Scope of the account (aligned with Barrin, without e-mail verification)

- **The e-mail address is the sign-in identifier**: unique, not null.
  A **separate username** serves as the public handle: unique, pattern
  `^[A-Za-z0-9_-]{3,32}$`, Barrin's (`USERNAME_PATTERN`). A pattern without
  lookaround can be applied directly by `Field(pattern=...)`.
- **Open sign-up**, self-service, without invitation. The
  `signup_invitation` table, the `invite` command and the `SIGNUP_MODE` variable of the
  first draft are dropped.
- No e-mail verification. An account is active and usable from its
  sign-up, and `POST /inscription` opens the session in the same response.
  It is the behaviour of Barrin's `require_email_verification=False` mode,
  but here it is the only mode: no variable to switch it, gurchon-hall
  having no sending infrastructure.
- **No privilege escalation at sign-up**, like Barrin's
  `UserSignup`: the sign-up schema does not declare `role` and forbids unknown
  fields (`extra="forbid"`), so that a `role` sent returns 422; the
  server sets `user` itself.
- **Password reset by CLI**, not by e-mail. Barrin is not
  followed on this point, its flow going through sending a code. The
  `set-password` command also revokes all of the account's sessions.
- **Accepted oracle**: “this address is already used” or “this name is already
  taken” (409) reveals that an account exists. It is inherent in an open
  sign-up without verification; rate limiting applies.
- CLI commands, in a script `backend/scripts/manage_accounts.py`:
  `claim-legacy` (sets address, name and password of the legacy account, a
  single time), `create`, `set-password`, `set-role` (promote or demote
  an account, the only way to create a second administrator), `revoke-sessions`,
  `purge-sessions`. Password read by `getpass`, never as an argument (it
  would end up in the shell history), and subject to the same complexity
  rule as the API.

### P3: Session and offline behaviour

- **Lifetime: 14 fixed days**, see D1. Replaces the 30 sliding days and
  180-day cap of the first draft, as well as the daily refresh
  of `last_used_at` that went with it.
- Offline, the session does not count. The cookie is only checked by the
  server; as long as the device is offline, the application reads and records
  in its local database as today, session expired or not. When the
  network returns, an expired session is discovered through a 401: the engine
  pauses (“reconnection required”), the queue stays intact, the user
  signs in again, the replay resumes.
- **Local access survives expiry as long as the queue is not empty**,
  until reconnection. That is the rule agreed by the user;
  the widening “empty queue or not” proposed in the first draft is **not**
  retained. In practice: a 401 observed while the queue holds
  operations leaves the application open on the local database, with a
  reconnection banner; a 401 observed with an empty queue displays the sign-in
  screen (see “Points of interpretation” for what then becomes of the
  local database). The sign-in wall is also displayed at first launch and
  after a sign-out.
- Offline, who is signed in? The client keeps in its local database a
  non-secret copy of the last `GET /moi` (identifier and name). The cookie being
  `HttpOnly`, the JavaScript knows neither the token nor its expiry, and does not
  need to.
- One IndexedDB database per account. Name derived from the identifier
  (`gurchon-hall-offline-u<id>`), through the `dbName` option that
  `createVtesOfflineRuntime` already accepts (`frontend/src/offline/vtes/runtime.ts`).
  If A's session expires and B signs in on the same browser, A's
  queue sleeps in A's database, is never sent under B's session,
  and leaves again when A signs back in. A single database would have forced a choice
  between purging A's entries and sending them under B's account.
- **The pre-Lot 6 database** (`gurchon-hall-offline`) is adopted by
  no account automatically. At the first sign-in, if there is one with
  queued operations, the application asks: “Entries made before
  accounts are waiting on this device. Attach them to <name>?”. On
  confirmation, the queue, `settled` and the `client_ref` mappings are
  copied **unchanged** into the account's database (same keys, same
  bodies, therefore same digests: a replay remains a replay), then the old database
  is deleted. The mirrors are not copied, they reload.
- Offline sign-out: refused. The cookie is `HttpOnly`: offline,
  the client can neither erase it nor have the session deleted on the server side.
  Purging the local database while leaving the cookie in place would give, when the
  network returns, a “signed out” application whose requests would still go
  under the previous account. The button is therefore disabled offline, with
  the explanation. Alternative ruled out: a “pending” sign-out
  remembered outside the purged database, replayed first when the network returns:
  possible, but one more state to test for a rare case.
- **Purge at sign-out (D3)**: `POST /deconnexion` first; the account's
  database is only deleted after its response (or after a 401, which says that the
  session was already dead). The service worker precache holds only the
  application shell, without account data: it is not purged.

### P4: Languages, `POST /langues` restricted to an admin role (aligned with Barrin)

`language` is a shared table: a language added by one account
would appear for everyone. The route is **not removed**; it requires a session
and the `admin` role. The pattern is Barrin's
(`apps/barrins_identity/app/dependencies/auth.py`,
`apps/barrins_api/app/core/roles.py`): a **FastAPI dependency built**
by `require_role(min_role)`, neither decorator nor middleware, which compares
`current_user.role.level >= min_role.level` and returns 403 otherwise.

- Role enum with **two levels**: `user` (level 1), `admin` (level 2). Barrin's
  intermediate levels (`moderator`, `ml_developer`) make no
  sense here and are not taken over, but the structure stays the same
  (`StrEnum` + `.level` property, comparison by level, never by name) so
  that an intermediate role can be inserted later without touching the
  dependencies.
- The default role at sign-up is `user`, forced by the server (P2).
- The legacy account receives `admin` (D6). Another administrator is only created
  by CLI (`set-role`); no route changes a role.
- No UI creates a language today (the front end only reads
  `GET /langues`, and the offline queue has no corresponding operation, the
  fallback to `XX` covering the unknown): the route is only used through the API, and the
  lot does not add an administration screen.

### P5: Shared or private (confirmed as proposed)

| Data | Decision | Reason |
| --- | --- | --- |
| Catalogue (`card` and links, `card_printing` and occurrences, `card_translation`), `card_set`, `bundle`, `clan`, `discipline`, `sect`, `card_type` | shared, read-only, public (accessible without authentication, as today) | only moves through the krcg import, public data |
| `language` | shared, public read, write restricted to the `admin` role | P4 |
| `venue` | **per account** | “My club” is something the user enters, not a public reference. Shared, it would turn the uniqueness of the name into an oracle and let one account rename other people's venue. The duplicate between accounts (two “Le Bar à Dés”) is of no consequence, since nothing compares the games of two accounts. |
| `card_copy`, `deck`, `deck_card`, `deleted_deck_card`, `sync_operation` | per account | heart of the lot |
| `player`, `tournament`, `game`, `participation` | per account, from this lot | D7; opponents remain names specific to the account (`docs/lots/00-02-socle/decisions.md` (decision 3)) |

### Points of interpretation

Readings retained by the orchestrator for details that the decisions
do not fix word for word. Each one comes down to a constant or a
localised behaviour, and can be reversed without redoing the rest.

1. **“14 days” is a fixed deadline**, not a sliding expiry: a
   single lifetime replaces the sliding / absolute pair of the first draft.
2. **401 with an empty queue**: the sign-in screen is displayed, but the account's
   local database is **not** purged (only an explicit sign-out
   purges, D3). Signing back in under the same account finds it again; signing in
   under another account opens another database (database per account).
3. **Limiting of `POST /inscription`**: same slowapi mechanism per IP, with
   its own variable (`SIGNUP_RATE_LIMIT`), same default value as
   sign-in as long as nothing justifies better.
4. **Case of the e-mail address**: to be normalised so that `A@x.fr` and
   `a@x.fr` designate the same account; the exact rule (lowercase on the whole
   address or on the domain only) is left to the architect and will be
   written into the contract.

## Breakdown into ordered steps

| # | Step | Agent | Skills | Main files | Depends on |
| --- | --- | --- | --- | --- | --- |
| A1 | Model, R8, R9, schemas, contract, reworded rules, `/sync` brief | architecte-contrat | `modele-donnees`, `migrations-alembic`, `contrat-openapi`, `regles-vtes` | `models/` (new `account.py`, `collection.py`, `play.py`, `reference.py`, `sync.py`), two revisions, `schemas/account.py`, `contracts/openapi.json`, `docs/lots/03-sync/brief.md` | final decisions (done) |
| A2 | Authentication: service, Barrin-style hashing, session dependency, `require_role`, cookie, `Origin` check, slowapi, CORS, CLI scripts | backend-fastapi | `fastapi-endpoint`, `contrat-openapi`, `tests-backend` | `core/security.py` or `services/auth.py`, `routers/auth.py`, `routers/common.py`, `main.py`, `scripts/manage_accounts.py`, `pyproject.toml` (`argon2-cffi`, `slowapi`, `email-validator`) | A1 |
| A3 | Scoping of all the routes and of `/sync`, accounting per account | backend-fastapi | `fastapi-endpoint`, `regles-vtes`, `tests-backend` | `services/stock.py`, `services/decks.py`, `services/sync.py`, all business routers | A2 |
| B | TS client regenerated, `credentials: "include"` | frontend-react | `contrat-openapi` | `frontend/src/api-client/` | A1 |
| C | Offline layer: 401 = pause, database per account, adoption of the old database, purge | pwa-offline | `pwa-offline`, `react-feature` | `offline/core/types.ts`, `syncEngine.ts`, `offline/vtes/transport.ts`, `refresh.ts`, `runtime.ts`, `offline/README.md` | B |
| D | Screens: sign-in, sign-up, account, sign-out with warning, reconnection banner, adoption of the old database, mobile and desktop | frontend-react | `react-feature`, `contrat-openapi`, `tests-frontend` | `features/auth/*`, shell, hash routes | C |
| E | Lot tests and validation | qa-tests | `tests-backend`, `tests-frontend`, `pwa-offline`, `regles-vtes` | `backend/tests/`, `frontend/tests/` | A3 to D |
| F | CI and configuration: variables (`SESSION_COOKIE_SECURE`, `ARGON2_*`, `LOGIN_RATE_LIMIT`, `SIGNUP_RATE_LIMIT`), ephemeral database of the `real-backend` project with an account, deployment note for Lot 11 | devops-deploiement | `ci-cd-deploiement` | `.github/`, `scripts/`, Playwright config | A2 |
| G | Closing: CLAUDE.md § 5, § 6, § 7, `docs/lots/06-comptes/decisions.md`, `docs/roadmap.md` | orchestrateur | `orchestration`, `ecriture-naturelle` | `CLAUDE.md` | E |

Parallelism: once A1 is delivered and the contract exported, A2/A3 on the back end and B,
C, D on the front end move forward together. QA writes the migration tests from A1
(populated database included) and the isolation tests as A3 goes.

### Step details

**C, offline layer.** The `/sync` transport today returns
`unavailable` for any unexpected response, 401 included: the engine
would retry in a loop with backoff, losing nothing but never saying
anything. The lot adds to `TransportResult` an `unauthenticated` state, generic
(it applies to Barrin), which the engine treats as a **pause**:

- no automatic retry, no backoff, status `auth_required`
  exposed to the UI;
- **never any bisection** (a 401 says nothing about any particular
  operation), **never a local refusal**, never a purge: all the
  operations of the batch stay pending under their keys;
- resumption by an explicit call after a successful sign-in.

Mirror refreshes (`refresh.ts`) that receive a 401 keep the
mirrors as they are. The `core/` knows neither accounts nor cookies:
it only learns that a send can be suspended for lack of authentication.
The choice of the database name per account, the adoption of the old database and the purge
live in the `vtes/` adapter and the shell. The README of the package receives the
steps to follow for Barrin: database per account, pause on 401, sign-out
online only.

**D: screens.** All business writes keep going through
`useVtesOffline().actions`. The authentication routes, for their part, are
necessarily online (a password cannot be verified offline): the
sign-in and sign-up forms say so when there is no network.
Client routes do not bear the name of an API route (`/connexion`,
`/moi`…), for the same reason as in Lot 3: the service worker would exclude them
from the navigation fallback (`navigateFallbackDenylist`), and they would no
longer open offline on reload. `apiRoutes.ts` receives the
new prefixes.

### Expected tests (E)

On the back end, in addition to adapting the existing suites (almost all of which
will have to run under an account: an authenticated client fixture):

- migrations: see the dedicated section;
- authentication: open sign-up (account active at once, session
  opened, role `user`; `role` sent in the body refused with 422; address or
  name already taken with 409; password outside the complexity rule with 422),
  sign-in, wrong password and unknown address with the same 401 (and
  going through `dummy_verify`), 429 after the threshold, session expired at 14 days,
  idempotent sign-out, `set-password` which revokes the sessions, digest
  only in the database (no token in clear text in `auth_session`),
  `Cache-Control: no-store`, refusal of a write with a foreign `Origin`;
- roles: `POST /langues` returns 401 without a session, 403 for a `user` account,
  201 for an `admin` account; the legacy account is `admin` after
  migration; comparison by level;
- **isolation, route by route**: with two accounts A and B, each protected
  route called by B on a resource of A returns 404 with the message of a
  non-existent resource; each list of B ignores A; each protected route
  without a session returns 401;
- accounting: A and B own the same card × language × set; B's
  decks do not enter A's availabilities, nor A's 409s, nor
  the message of those 409s;
- discriminator: A and B obtain the same (name, discriminator); exhausting
  the 9999 discriminators at B does not affect A;
- `/sync`: same `operation_id` sent by A then by B, applied twice,
  each in its account; same `client_ref` in both accounts; a
  `client_ref` of A designated by B returns `not_found`; `mismatched_replay`
  only within one account; 401 without applying or
  logging anything;
- Lot 7 tables: the composite FKs refuse a participation that points to
  another account's deck (model test, for lack of routes).

On the front end: vitest on the engine pause (401: no bisection, no
operation out of the queue, resumption after sign-in), on the database name per
account, the adoption of the old database (digests unchanged) and the purge at
sign-out. `e2e-real` scenarios: sign-in, offline entry, session
revoked on the server side during the cut, network return, pause, reconnection,
full replay; two successive accounts in the same browser without any
data of one visible at the other; sign-out with a non-empty queue,
cancelled then confirmed.

## Risks and points of attention

**The scope of stock accounting.** The main risk of the lot: a single
call of `allocated_real` left global is enough to leak and to distort. Hence
the account as a mandatory parameter of all the functions of
`services/stock.py`, without a default value, and an isolation test per
function. Same vigilance on `services/decks.py` (drawing the discriminator,
adding a line) and `services/sync.py` (resolving references).

**Existence oracles.** To be reread as a checklist in review:
403 instead of 404; a different 404 message for “does not exist” and
“belongs to another”; a discriminator or stock 409 that would count the
data of another account; `replayed` or `mismatched_replay` on a key of
another account; another account's `client_ref` resolved or refused as
`conflict`; a sign-in 401 that would single out an unknown name, or a response
time that would betray it. What remains visible, and accepted: integer
identifiers are sequential across the whole database, so an account can estimate the
total number of decks created by watching its own grow. Nothing else
follows from it, every foreign identifier returning 404.

**The write lock stays global to the database.** `serialized_writes` holds
`BEGIN IMMEDIATE` on the whole SQLite file: one account's `/sync` batch makes
another's wait, at worst up to the 503 + `Retry-After` after 5 s. It
is not a defect but an **accepted limitation**: 4 to 5 ms per operation,
that is about one second for a full batch of 200, and a few accounts at
most during the pilot. The invariants now all being per account, a
port to Postgres could take an advisory lock per account
(`pg_advisory_xact_lock(user_id)`) instead of a global lock; to be written in
the docstring of `app/db/locking.py`. The session deadline being fixed (D1),
an authenticated request writes nothing to `auth_session` and does not have to
wait for this lock; only sign-in and sign-out write. The race
already documented between a batch and an online write (`xfail` of
`test_sync_online_race.py`) stays open, without widening across accounts
since two accounts share no written row.

**The 401 in the replay engine.** Treated as a business refusal, it would make
the batch be bisected and then each operation marked refused; treated as an
ordinary unavailability (the current case), it would make the backoff run
indefinitely without warning. It must be an explicit pause (C). Clients
already installed, from before Lot 6, will keep treating it as
unavailability until their update by the service worker (`autoUpdate`):
they lose nothing.

**The deployment order.** Migrate, then claim the legacy account by CLI
(`claim-legacy`), **before** opening the application. As long as the legacy
account has no password, nobody can sign in to replay
the queues of existing devices; they wait without harm.

**The development database.** Check `DATABASE_URL` before any Alembic
command. The database holds the user's real collection: copy it
before `upgrade head`, and test R9 on that copy first.

**Postgres.** The partial unique indexes (`ux_player_is_me`,
`ux_sync_operation_client_ref`) already declare their `postgresql_where` variant
or will have to declare it; the composite FKs and the hand-written table
recreations are, for their part, specific to SQLite in their form (`ALTER TABLE …
RENAME` then copy) and would have to be rewritten as `ALTER TABLE ADD COLUMN … NOT
NULL` under Postgres.

**Barrin.** What must come out of this reusable: the pause on 401 in the core
of the engine, the database per account through the `dbName` option, the rule “sign-out
online only” and the data conversion to a legacy account as a
migration model. The orchestrator reviews any change to `offline/core/`
on that account.

## End-of-lot criterion

- `uv run pytest` green (starting base: 1597 tests, 2 `xfail`, to be re-examined
  for the `--sql` of the new revisions), `uv run ruff check .` clean,
  exported contract identical (`--check`);
- `npm run lint`, `npm run test`, `npx tsc --noEmit -p tsconfig.app.json`,
  `npm run test:e2e` green, with the right number of tests (OneDrive precaution,
  `docs/lots/04-inventaire/decisions.md`), authentication and isolation scenarios included;
- `uv run alembic upgrade head` run on a copy of `backend/vtes.db`, then
  on the database itself; all rows on account `1`; stock
  availabilities identical before and after; legacy account claimed by CLI;
- CLAUDE.md up to date: 25 tables, nine revisions, 28 operations in the contract,
  D2 and the new scope of the accounting in § 6 and in `docs/lots/06-comptes/decisions.md`, D0 and the
  final decisions P1 to P5 in `docs/lots/06-comptes/decisions.md` marked delivered in `docs/roadmap.md` and Search
  lot postponed.
