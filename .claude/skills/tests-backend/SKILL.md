---
name: tests-backend
description: Backend tests with pytest: units, services, contract conformity, with an isolated SQLite test database. Covers the VtES rules and the idempotency of /sync first. Use to write or check server tests.
---

# Backend tests (pytest)

## Test database
- Throwaway SQLite file per test (`db_engine`, copied from a template with a blank
  schema created once per session), fixtures in `backend/tests/conftest.py`:
  `db`, `api` (`TestClient` on the test's database), `world` (object graph already
  persisted), `api_client_factory` (several clients on the same database).
- Session and accounts (Lot 6): helpers in `tests/auth_helpers.py`; the rate
  limiting counters are reset between two tests.
- Run from `backend/`: `uv run pytest`. In CI, the Argon2 costs are
  lowered (`ARGON2_MEMORY_COST_KIB=8192`, `ARGON2_TIME_COST=1`); locally,
  export them likewise if the suite is too slow.

## Priority coverage
- **VtES rules** (`regles-vtes` skill): one test per rule.
  - legal / illegal deck on the five rules (crypt < 12, non-adjacent
    groups, library < 60 or > 90, banned card, card not yet legal,
    with the date bounds, that day included);
  - single-deck tournament respected / violated;
  - VP computation; Game Win **[à confirmer]** tested as configurable.
- **Idempotent `/sync`**: replaying the same operation twice (same idempotency
  key) leaves the same state; check it explicitly.
- Conformity of responses to the `response_model` (the contract holds);
  `test_openapi_contract.py` checks that `contracts/openapi.json` is up to date.
- **Isolation between accounts** (Lot 6): every private route goes into
  `test_lot6_authorization_matrix.py` (401 without session, 404 for another
  account, isolation of `/sync`).
- Accepted limits documented by `xfail(strict=True)` (2 today, described in `docs/lots/00-02-socle/` and `docs/lots/03-sync/`):
  do not "fix" them by removing the marker.

## CRAP score
The suite runs under coverage (`uv run coverage run -m pytest`, then
`uv run coverage json -q`) and `uv run python scripts/crap_report.py` computes
`comp² × (1 − cov)³ + comp` for each function of `app/`. Threshold 30, baseline
`docs/qa-baselines/crap/backend.json`, empty at the start: any function that
exceeds 30 fails the CI. Counting rules in `docs/reference/qa-crap.md`.
- A failing function of complexity ≤ 30 is fixed by tests; above that,
  by splitting it, asked of backend-fastapi.
- The counting is tested in `tests/test_crap_report.py`, mirror of
  `frontend/tests/unit/crapReport.test.ts`: a rule change goes into
  both.

## Organisation
`backend/tests/`, one file per subject (`test_api_*`, `test_sync_*`,
`test_models_*`, `test_migrations.py`…); shared fixtures in `conftest.py`,
helpers in `helpers.py` and `auth_helpers.py`, frozen krcg fixture in
`fixtures/`.

## Role
`qa-tests` designs and writes; code fixes go back to the agent of the
layer concerned (backend-fastapi / architecte-contrat).
