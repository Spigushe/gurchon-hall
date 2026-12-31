# API contract

This directory holds `openapi.json`, the OpenAPI description of the project's API.
It is the reference document shared between back end and front end: what is not in
it does not exist for the front end, and what changes in it is an API
change.

## A generated file, never written by hand

`openapi.json` is produced from the FastAPI application, itself described
by Pydantic v2 schemas. The chain is one-way:

```
Pydantic schemas (backend/app/schemas/) → app.openapi() → contracts/openapi.json → TypeScript client (frontend)
```

Editing `openapi.json` directly therefore has no effect on the behaviour of
the API: the change would be overwritten at the next generation. To change the
contract, change the Pydantic schemas and the route declarations, then
regenerate.

The file is versioned in git. This is deliberate: the diff of `openapi.json`
in a pull request is the most direct way to see that an API has moved, and
to spot an unintended breaking change.

## Regenerating

From `backend/`:

```
uv run python scripts/export_openapi.py
```

The script imports the FastAPI application, serialises its OpenAPI schema and writes
`contracts/openapi.json` at the root of the repository. It also accepts `--check`, which
rewrites nothing and exits with an error if the versioned file no longer matches the
application. This check runs in CI (dedicated step of the backend job), in
`scripts/run.ps1 test` / `run.sh test`, and in a pytest test
(`backend/tests/test_openapi_contract.py`).

## Error codes

`error-codes.json` lists every error code the API can return, with the names of its
params, for the frontend to check that its catalogues have a sentence for each. It is
generated too, from `backend/app/services/error_codes.py`. From `backend/`:

```
uv run python scripts/export_error_codes.py
```

`--check` compares without writing. `backend/tests/test_error_codes.py` runs it.

## Front end side

The front end never rewrites the API types by hand. It consumes a TypeScript
client generated from this file.

**Tool chosen (Lot 1)**: `openapi-typescript` + `openapi-fetch`.
`openapi-typescript` only generates TS *types* from `openapi.json` (no
client class per endpoint); `openapi-fetch` is a very light `fetch` wrapper
that consumes these types to offer typed calls (`apiClient.GET("/health")`,
etc.). This pair was chosen to stay consistent with a minimal Vite project and
so as not to clash with the future offline layer (IndexedDB/sync,
Lot 3, pwa-offline agent): that layer handles the request life cycle itself
(queue, replay, idempotency), so a more opinionated client
generator (an SDK with its own request/error handling) would have added a
layer to work around rather than reuse.

Location and command, from `frontend/`:

```
npm run generate:client
```

which runs `openapi-typescript ../contracts/openapi.json -o ./src/api-client/schema.d.ts --default-non-nullable false`
and writes the types into `frontend/src/api-client/schema.d.ts`. The wrapper
`frontend/src/api-client/client.ts` instantiates `openapi-fetch` with the generated
`paths` type, a `baseUrl` configurable through `VITE_API_BASE_URL` (by
default `http://localhost:8000`, the backend dev port, see
`scripts/run.ps1 dev` / `scripts/run.sh dev`) and `credentials: "include"`,
so that the session cookie goes out with each request (Lot 6).

**Commit policy for `schema.d.ts`**: versioned in git, for the same
reason as `openapi.json` (see above): the diff of the generated file in
a pull request directly shows the effect of a contract change on the
front end types, without requiring each reviewer to rerun the generation to
check. Generating this file is deterministic (same input → same output,
verified by running `npm run generate:client` twice in a row with no diff) and
fast (no network call, no build), so committing it introduces no
risk of silent drift: any divergence between the versioned `openapi.json` and
`schema.d.ts` fails a vitest test
(`frontend/tests/unit/api-client/schema-sync.test.ts`), which plays on the front end
side the role of `export_openapi.py`'s `--check` on the back end side. The file is nevertheless marked as generated
(header "Do not make direct changes") and excluded from the application lint
(`eslint.config.js`, `globalIgnores`): never edited by hand, never
retouched to satisfy a style rule.

## Current state (Lot 6)

The contract has 28 operations on 20 paths: `GET /health`; the catalogue
(`/cartes`, `/extensions`, `/bundles`, `/langues`); the collection (`/stock`, one
entry per card, language and set); the decks (`/decks`, with their composition
and legality); `POST /sync`, which receives the offline operation queue
(brief in `docs/reference/sync.md`); and the accounts (`/inscription`,
`/connexion`, `/deconnexion`, `/moi`). The list of routes and error rules
is in §7 of `CLAUDE.md`. Games and tournaments (`/joueurs`, `/tournois`,
`/parties`) arrive in Lot 7.

Since Lot 6, every route outside catalogue and authentication requires a session,
declared in the contract as security scheme `sessionCookie` (`apiKey` in a cookie).
Without a session, the response is a 401 before any other check; a resource of
another account returns 404, with the same message as a non-existent identifier. No
body carries a `user_id`: the owner comes from the session.

A deck is removed in two stages. Archiving is not a separate route: it is a
`PATCH /decks/{id}` with `{"archived": true}`, and `false` does the reverse. The list
is filtered on `state`, with three values: `active` (default), `archived`, `all`.
`DELETE /decks/{id}` only accepts an archived deck (409 otherwise) and is only a
logical deletion: the row stays in the database, the deck leaves all lists,
but `GET /decks/{id}` keeps returning it, read-only, with its
`deleted_at` filled in, enough to display a game history without gaps.

Two read fields deserve a word. `discriminator` is a four-digit
number drawn by the server, which tells apart two decks of the same name: the name alone
no longer identifies anything, it is displayed stuck to the discriminant (“Malkavien 2022#8561”).
And `GET /decks/{id}/legalite` no longer returns a mere verdict: it dates its
evaluation (`evaluated_on`, because a ban depends on the day), lists the
groups present in the crypt (`crypt_groups`, in the card format) and names the
offending cards (`banned_cards`, `not_yet_legal_cards`), as whole cards rather
than as names.

Three conventions to know when reading the contract:

- every outgoing date-time is an explicit UTC instant, suffixed with "Z"
  (`2026-09-19T17:47:27Z`). Never local time, never a string without a time zone:
  the front end passes it to `new Date()` without correcting it, and the Lot 3 sync
  queue can compare two timestamps without interpreting them;
- the 401, 403, 404, 409, 429 and 503 carry the `ErrorResponse` schema
  (`{"detail": "…"}`); the 422 keep FastAPI's standard format
  (`HTTPValidationError`), including those the service produces for a rule that
  depends on the state of the data. `POST /sync` never returns 404 or 409: a refusal there
  is a verdict in the body of a 200;
- each operation has an `operationId` in English camelCase (`listCards`,
  `addDeckCard`…), which a test freezes: renaming it would break the client's calls.
