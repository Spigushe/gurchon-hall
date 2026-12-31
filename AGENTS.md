# AGENTS.md

This repository is the VtES practice tracker (an offline-first PWA) described in
[CLAUDE.md](CLAUDE.md), which is the source of truth for goals, architecture,
rules, decisions and the roadmap. Current status and delivered lots are kept there
and in [docs/README.md](docs/README.md), not in this file.

## Where things are

- [CLAUDE.md](CLAUDE.md): project brief, commands, conventions and pitfalls; it points to the rest.
- [docs/roadmap.md](docs/roadmap.md), [docs/CHANGELOG.md](docs/CHANGELOG.md): roadmap and released versions.
- `docs/reference/`: current rules, data model, API contract, routes and `/sync`; `docs/lots/<lot>/decisions.md`: decisions of each lot.
- [docs/README.md](docs/README.md): index of plans, reference documents, design handoffs and incidents, each with its status.
- `.claude/agents/` and `.claude/skills/`: specialised agents and playbooks.
- `backend/`, `frontend/`, `contracts/`, `scripts/`, `ops/`: see CLAUDE.md §4.

## Durable conventions

- Offline-first is a requirement: every front-end write must work offline, then sync (CLAUDE.md §3, §10).
- Contract-first: API changes start with the Pydantic schemas and the OpenAPI contract, then the generated TS client.
- Every private resource belongs to an account: scope every query by the session user and answer 404 (never 403) for another account's resource.
- No schema change without an Alembic migration.
- Keep the CRAP gate green ([docs/reference/qa-crap.md](docs/reference/qa-crap.md)): no new function above 30, no score increase over `docs/qa-baselines/crap/`.
- VtES rules marked [à confirmer] are not established facts.
- Code in technical English; interface text in five languages through `frontend/src/i18n` (English is the reference and default), code comments, docs and commit messages in English.
