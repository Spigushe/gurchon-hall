---
name: ci-cd-deploiement
description: Monorepo pipeline: lint + tests + build for back end and front end, HTTPS required by the PWA, installability validation (by the real criteria, the Lighthouse PWA category having been removed), deployment by the Ansible playbook of `ops/`. Use for anything touching build, continuous integration and deployment.
---

# CI/CD & deployment

## Pipeline (at each change)
`.github/workflows/ci.yml`, on push to `main` and on every PR, five jobs
in parallel:
1. **docs**: `node scripts/check-docs-links.mjs` (relative links and `docs/…`
   paths).
2. **backend**: `uv sync --extra dev`, `uv run ruff check .`,
   `uv run coverage run -m pytest`, the CRAP score (`coverage json` then
   `scripts/crap_report.py`), then `uv run python scripts/export_openapi.py --check`.
3. **frontend** (Node 22): `npm ci`, `npm run lint`, `npm run typecheck:tests`,
   build (`tsc -b && vite build`), `scripts/check-pwa-installability.mjs`,
   `npm run test:coverage`, `npm run crap`, then `npm run test:e2e` (Playwright,
   projects `chromium`, `real-backend`, `desktop` and `desktop-real-backend`).
4. **style** ("Style et débordement", v2.5.1, D38): `npm run lint:css`
   (Stylelint, `frontend/stylelint.config.mjs`), `npm run format:css:check`
   (Prettier on CSS only), `npm run test:overflow` (projects `overflow` and
   `desktop-overflow`, at 390, 320 and 1440 px). On a PR where a
   `frontend/src/**/*.css` sheet differs from the common base, `npm run test:visual`
   compares the screenshots of the base CSS with those of the head: table in the
   job summary, warning and `comparaison-css` artefact, without blocking
   (`VB_BLOCKING`). The job fails if a build or the walkthrough breaks.
5. **card-scan** (Node 24): `npm ci`, `npm run typecheck`, `npm test` in
   `card-scan/`. The measurement bench stays local, its photos being kept out of
   the repository.
The CRAP score (`docs/reference/qa-crap.md`, owner `qa-tests`) fails on a
new function above 30 or on a score that has risen compared with the
`docs/qa-baselines/crap/` baselines; never rewrite a baseline to
unblock a pipeline.
Argon2 costs lowered at the workflow level (`ARGON2_MEMORY_COST_KIB=8192`,
`ARGON2_TIME_COST=1`), never in production. Merge gate: all five jobs
green.
Locally, the same sequence goes through `scripts/run.ps1 test` / `run.sh test`
and `build`, except for `card-scan/`, whose commands run from its folder.

## PWA constraints
- **HTTPS mandatory** outside `localhost`: without it, no service
  worker and no installation.
- **Installability validation**: check the real criteria: valid manifest
  (required icons, start_url, display), registered service worker, HTTPS. The
  **PWA category of Lighthouse was removed in v12.0.0**; do not rely on
  a "PWA score". Use the Chrome DevTools Application panel and/or a
  scripted check of the criteria above.

## Reproducibility
- **Lockfiles** committed: `backend/uv.lock`, `frontend/package-lock.json`,
  `card-scan/package-lock.json`.
  Dependabot follows `uv`, `npm` (both folders) and `github-actions`.
- Pinned versions; environment variables documented in
  `backend/.env.example` (the backend loads no `.env` by itself).

## Deployment
- Go-live order (Lot 6) and production variables:
  `docs/reference/deploiement.md`. Migrate, claim the legacy account by CLI, then
  only then open the application.
- The `__Host-` session cookie requires HTTPS outside `localhost`, like the PWA.
- Hosting: Lot 11, Ansible playbook `ops/gurchon_hall.yml`, self-contained since
  2026-11-17 (roles, inventory and GitHub token template in `ops/`), on the
  VPS that gurchon shares with barrins-project. The roles copied from Barrin no
  longer follow its changes.
- One release per version (v1.1 at the end of Lot 12, etc., `docs/roadmap.md`), noted in `docs/CHANGELOG.md`: the
  production deploys the latest GitHub release, never a pre-release.

## Do not
Design the business logic, the endpoints or the service worker (you build and
deploy; design belongs to the layer agents).
