# Decisions: Lot 6, Accounts and multi-user

> Status: closed, text copied on 2026-11-28 from the “Decisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Lot 6, Accounts and multi-user
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullets) was touched up on 2026-11-29. A decision replaced since then stays in it, with its
“*Amended*” or “*Settled*” note from the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
stood at commit `5376a8c`.

Settled during Lot 6 (decisions taken on 2026-10-01; plan, justifications and
points of interpretation in `docs/lots/06-comptes/plan.md`, which is authoritative for the detail):

- Order of the lots (D0). Lot 6 started right after Lot 5c, **before** the Search
  lot, which stays postponed. An accepted departure from the order proposed when Lot 5bis was opened
  (5c, Search, Lot 6), recorded as a fact. Coming after the desktop breakpoint, Lot 6
  delivered its screens in both layouts and leaves nothing for a symmetry lot.
- A single server session, no JWT (D1, P3). An opaque 32-byte token in
  an `HttpOnly`, `Secure`, `SameSite=Lax` cookie, of which only the SHA-256 digest is in
  the database (`auth_session`): a copy of `vtes.db` yields no usable session.
  Lifetime of **14 fixed days** from sign-in, never pushed back; an authenticated
  request therefore writes nothing and does not wait for the write lock. Revoking means
  deleting the row, with immediate effect. No access/refresh pair: a JWT would have
  carried its validity in the token and required a deny list to revoke, without gaining
  anything on an application with a single API. *Amended in Lot 12 (P10, A10)*: the
  session slides, 14 days without use and 90 days at most, and an authenticated
  request writes at most once per day and per session, outside the `/sync`
  lock; the token still does not change.
- Hashing and sign-in protection, aligned with barrins-project (P1). Argon2id
  through `argon2-cffi`, Barrin's costs, overridable (`ARGON2_MEMORY_COST_KIB`,
  `ARGON2_TIME_COST`, `ARGON2_PARALLELISM`), `needs_rehash` on every successful sign-in.
  A dummy verification (`dummy_verify`) evens out the response time for an unknown
  address, and a single 401 message covers both cases. `slowapi` rate limiting
  per IP on `POST /connexion` and `POST /inscription` (`LOGIN_RATE_LIMIT`,
  `SIGNUP_RATE_LIMIT`, 5 per minute by default). In CI, the Argon2 costs are lowered
  for the speed of the pytest suite, almost all tests now going through a
  hash.
- Scope of the account (P2). The e-mail address is the sign-in identifier, a separate
  username serves as the public handle. *Amended on 2026-11-21*: the username
  can also be used to sign in (`docs/lots/06-comptes/decisions.md`, fix outside a lot). Open sign-up, with neither invitation nor
  e-mail verification: the account is active and the session open as soon as the response arrives. The
  server sets the `user` role itself. Accepted oracle: a 409 “address already
  used” reveals that an account exists, which is inherent in open sign-up.
  No password change through the API, no account deletion:
  resets, roles and sessions go through `backend/scripts/manage_accounts.py`
  (`set-password` revokes all of the account's sessions).
- Two-level role, `user` and `admin` (P4). `StrEnum` with a `.level`
  property and a factory-built `require_role(min_role)` dependency, as at Barrin, so that
  an intermediate level can be inserted later. It only serves to restrict
  `POST /langues`, the `language` table being shared. No route changes a role:
  a second administrator is created with `set-role`.
- Shared or private (P5). The catalogue, sets, products and languages
  remain shared and readable without a session. Collection, decks, sync log, and
  `venue`, are private to each account: a venue is something the user enters, not a
  public reference.
- **Deck discriminator unique per account (D2)**, and no longer across the whole database:
  rewording of the Lot 2 pass 2 rule above, detail in §6. With global
  uniqueness, one account's decks could have exhausted the 9999 discriminators of a name
  at another's, and the 409 would have become an oracle.
- **Stock accounting per account**: new wording in §6. A sum left
  global would have let B's decks prevent A from lowering their quantity, and the message
  of the 409 would have revealed to A what B plays.
- Existing data is converted, not refused (D5). Lot 4 refused to
  migrate non-empty tables because there was nothing to convert and because
  attaching to a set would have required a heuristic; here the database holds the
  real collection and every row has only one possible owner, so that the
  conversion comes down to an `UPDATE` with a constant value. It is also the model that
  Barrin will follow for its own move to multi-user on a database in service.
  The `sync_operation` log is converted like the rest, without which an already
  settled operation still waiting in a queue (lost response) would be applied again.
- **A legacy account receives this data (D6)**: `id = 1`, role `admin`, address
  `compte-historique@gurchon-hall.invalid` (reserved domain), unusable password.
  It is claimed with `manage_accounts.py claim-legacy`, never by the first
  sign-up, which would otherwise have inherited the collection. The migration knows no
  secret and replays identically everywhere.
- **Owner set right now on the Lot 7 tables (D7)**: `player`,
  `tournament`, `game`, `participation` and `venue`, still empty, have their `user_id`.
  Lot 7 will have no ownership migration to write and its routes will be born scoped.
- **On the client side, one IndexedDB database per account** (`gurchon-hall-offline-u<id>`, through
  the runtime's `dbName` option). If A's session expires and B signs in on the
  same browser, A's queue sleeps in A's database and is never sent under B's
  session. The pre-Lot 6 database is not adopted by any account automatically: at the
  first sign-in, the application offers to attach its queued operations, which
  are copied over unchanged (same keys, same digests, a replay remains a
  replay). The client keeps a non-secret copy of the last `GET /moi` to know, offline,
  who is signed in.
- 401 = pause of the sync engine. The transport gains an `unauthenticated` state,
  generic and therefore reusable by Barrin. The engine pauses (status
  `auth_required`): no backoff, **never any bisection**, **never a local
  refusal**, no operation leaves the queue; the replay resumes after a successful
  sign-in. Mirror refreshes that receive a 401 keep the mirrors
  as they are. Offline, the session does not count: the application reads and records as
  before. A 401 observed with a non-empty queue leaves the application open with a
  reconnection banner; with an empty queue, it displays the sign-in screen without
  purging the local database.
- Sign-out: warn, then purge on confirmation (D3). If the queue holds
  unsettled operations, pending or refused, sign-out gives their number and
  warns that they will be lost. On confirmation, `POST /deconnexion` goes first,
  then the account's IndexedDB database is deleted in full (mirrors, queue, `settled`,
  `client_ref` mappings); without confirmation, nothing moves. Sign-out is
  **refused offline**: the cookie being `HttpOnly`, the client can neither erase it nor
  have the session deleted, and purging the database while leaving it in place would send, when the
  network returns, requests under the previous account. The service worker precache
  holds only the shell and is not purged. It is the only purge of the queue that the
  project allows itself, and it is explicitly requested by the user; it does not
  contradict the decision of 2026-10-01 not to purge the queue when a deck is
  deleted.
- **Commissioning order**: migrate, then claim the legacy account, **before**
  opening the application. Migration and claim done on 2026-10-02 on
  `backend/vtes.db` (header of this file).

Known limitations at the closing of Lot 6:

- **The `/sync` write lock stays global to the SQLite database**, an accepted limitation:
  one account's batch makes another's wait, at worst up to the 503 +
  `Retry-After` after 5 s (about one second for a full batch of 200). The invariants
  all being per account, a Postgres port could take an advisory lock per
  account (`pg_advisory_xact_lock(user_id)`). The race between a batch and an online
  write (`docs/lots/03-sync/decisions.md`, `xfail` of `test_sync_online_race.py`) stays open, without
  widening across accounts since two accounts share no written row.
- **Residual vitest flakiness, of the same nature as in Lot 5c, not a Lot 6
  regression**: two runs of the full suite out of four saw one test fail,
  a different one each time and unrelated to authentication, with no reproduction in
  isolation. Still to be attributed if it comes back.
- **`Secure` cookie on `http://localhost`**: Chrome and Firefox are documented as
  accepting it; *checked by hand on 2026-10-28* on the browser in use (sign-in
  then usable application, without a 401 on `GET /moi`). Another browser or
  another version might behave differently. Symptom of a refusal: successful
  sign-in then an immediate 401 on `GET /moi`. Fallback:
  `SESSION_COOKIE_SECURE=false` in local development (`backend/.env.example`). Mixing
  `localhost` and `127.0.0.1` also breaks the session without a message (two distinct sites).
- **Rate limiting in process memory**: counters reset on
  restart and not shared between processes, acceptable for a single-process
  uvicorn; behind Barrin's proxy, the IP will come from `X-Forwarded-For`, to be
  configured in Lot 11.
- **Sequential identifiers across the whole database**: an account can estimate the total number
  of decks created by watching its own grow. Nothing else follows from it, any
  foreign identifier returning 404.
- **The downgrades of R8 and R9 are blocked as soon as a second account exists** (§6). The
  hand-written migration forms (rename then copy) and the composite FKs
  are specific to SQLite and would have to be rewritten for Postgres.
- **Reference tests**: the complete authorisation matrix, route by route, is in
  `backend/tests/test_lot6_authorization_matrix.py` (401 without a session, 404 for another
  account, role 403 on `POST /langues`, `/sync` isolation); the targeted isolation
  tests of step A3 stay in `backend/tests/test_lot6_isolation.py`, narrower
  in scope; the three end-to-end scenarios are in
  `frontend/tests/e2e-real/lot6-comptes.spec.ts`.
