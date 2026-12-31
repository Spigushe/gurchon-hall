---
name: fastapi-endpoint
description: Pattern for adding a FastAPI endpoint in line with the contract: router + Pydantic schema + service + test, with DB session injection and HTTP code handling. Use to create or modify server logic.
---

# FastAPI endpoint

## Structure
Separate the responsibilities:
- **router** (`app/routers/…`): declares the routes, validates through schemas, calls
  the service. No business logic here.
- **service** (`app/services/…`): logic and data access; reuses the
  VtES validations (`regles-vtes` skill).
- **schemas** (`app/schemas/…`): Pydantic v2, input and `response_model`.

```python
router = APIRouter(prefix="/decks", tags=["decks"], responses=UNAUTHENTICATED)

@router.post(
    "",
    response_model=DeckRead,
    status_code=201,
    operation_id="createDeck",
    summary="Create a deck",
    responses={**CONFLICT, **FORBIDDEN_ORIGIN},
)
def create_deck(payload: DeckCreate, db: DbSession, user: CurrentUser):
    return decks.create_deck(db, user.id, payload)
```

`DbSession`, `CurrentUser`, `PathId` and the documented responses (`NOT_FOUND`,
`CONFLICT`, `UNAUTHENTICATED`, `FORBIDDEN_ORIGIN`) come from
`app/routers/common.py`.

## Rules
- Always an explicit `response_model` and an `operation_id` in English
  camelCase (a test freezes them; the TS client depends on them). Paths in French.
- Input schemas inherit from `WriteModel`, read schemas from `ReadModel`
  (`app/schemas/base.py`): unknown fields refused, complete outputs, UTC dates
  with a "Z" suffix.
- **Session and owner (Lot 6)**: every private route injects `CurrentUser`
  and passes `user.id` to the service, which filters each query by account. Another
  account's resource returns 404 with the message of an unknown identifier,
  never 403. No `user_id` in a body.
- The service raises `NotFoundError`, `ConflictError` or `InvalidRequestError`
  (`app/services/errors.py`), which `app.main` translates into 404, 409 or 422.
- Apply the VtES rules through the validation functions, do not redefine them.
- `/sync`: **idempotent** operations (idempotency key provided by the client;
  replaying the same operation twice leaves the same state). A refusal there is a
  verdict in a 200, never a 404 or a 409.

## To do for each endpoint
- Write the **test** at the same time (`tests-backend` skill), and add the route to
  the authorisation matrix (`tests/test_lot6_authorization_matrix.py`).
- Regenerate `contracts/openapi.json` if the API changed (`contrat-openapi` skill).

## Do not
Modify the schema/contract (→ architecte-contrat); put logic in the router.
