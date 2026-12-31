---
name: contrat-openapi
description: Drive the contract in a contract-first approach: Pydantic v2 schemas → OpenAPI exposed by FastAPI → typed TypeScript client on the front end side. Use as soon as an API is created or modified, to keep back end and front end aligned.
---

# OpenAPI contract (contract-first)

## Principle
The OpenAPI contract is the shared **source of truth**. Any API change
starts with the contract, before the back end or front end implementation.

## Flow
1. Define/update the **Pydantic v2 schemas** (`backend/app/schemas/`).
2. Export the OpenAPI to `contracts/openapi.json` (versioned), from
   `backend/`: `uv run python scripts/export_openapi.py` (`--check` to
   verify without writing; runs in CI and in pytest).
3. Regenerate the **typed TypeScript client**, from `frontend/`:
   `npm run generate:client` (writes `src/api-client/schema.d.ts`, versioned;
   `tests/unit/api-client/schema-sync.test.ts` fails if it has drifted).

## TS client generation
Tool fixed in Lot 1: `openapi-typescript` (types) + `openapi-fetch` (wrapper,
`src/api-client/client.ts`, `credentials: "include"` since Lot 6).
`openapi-typescript` runs with `--default-non-nullable false`, without which a
request field with a default value would become mandatory on the TypeScript side. Do
not introduce a second generator.

## Contract conventions (§7 of CLAUDE.md)
- Paths in French, `operationId` in English camelCase.
- Complete outputs: a read field with a default value is mandatory in the
  response (`ReadModel`, `json_schema_serialization_defaults_required`).
- Outgoing date-times in UTC with a "Z" suffix.
- Bounds rather than 500: integers capped at `MAX_DB_INT`, mandatory texts
  trimmed then refused if empty (`RequiredText`).
- Errors: `ErrorResponse` for 401/403/404/409/429/503, FastAPI format for 422.
- Session declared as security scheme `sessionCookie`; no `user_id`
  in a body.

## Rules
- The front end **never rewrites** API types by hand: it consumes the
  generated client.
- `contracts/openapi.json` is committed and serves as the contract diff at review.
- A Pydantic schema change that breaks the contract is an API
  change: go through architecte-contrat, regenerate client + contract tests.

## Pitfalls
- Set `response_model` and the input schemas properly so that the OpenAPI is
  precise (otherwise the generated client is vague).
- Pydantic v2: `ConfigDict(from_attributes=True)` to map from ORM
  objects (already set on `ReadModel`).
- A new resource in the contract must go into
  `frontend/src/offline/apiRoutes.ts` (service worker denylist): a test
  compares the two.
