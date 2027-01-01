---
name: orchestration
description: Break a project request into tasks, delegate them to the right agents, sequence the dependencies and review the integration between layers. Used by the conductor to steer a lot without writing code.
---

# Orchestration

## When
Any request that touches several layers (contract, back end, front end, PWA, tests, deployment).

## Method
1. Read `CLAUDE.md` (goal, agents, skills), then `docs/roadmap.md` and
   `docs/README.md`.
2. Break the request into tasks, in roadmap order, keeping the
   **priority on the PWA pilot**.
3. Order them by the **contract-first** dependencies:
   `architecte-contrat` → `backend-fastapi` / `frontend-react` → `pwa-offline` → `qa-tests` → `devops-deploiement`.
   The `card-scan` agent keeps the `card-scan/` library (skills `card-scan`, `etude-ocr`);
   what the library returns is settled before the front end that uses it.
4. Delegate each task through `Task` to the competent agent, with a clear goal
   and the input artefacts (contract, schemas, offline layer).
5. Track progress with `TodoWrite`.
6. Review the integration between deliverables before closing.

## Handoff (to pass from one agent to the next)
- Up-to-date OpenAPI contract (architect → back end/front end).
- VtES validation services (architect → back end/QA).
- Packaged offline layer (pwa → front end/QA/devops).

## Integration review: checklist
- Contract, back end and front end consistent (TS client regenerated).
- VtES rules tested; "[à confirmer]" rules flagged, not frozen.
- End-to-end offline scenario checked by `qa-tests`.
- Documentation up to date: `docs/lots/<lot>/decisions.md`, `docs/reference/` if a
  rule, the model, a route or `/sync` changes, `docs/roadmap.md`.

## Do not
Write implementation code, modify the contract/schema/rules yourself.
