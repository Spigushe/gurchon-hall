---
name: tests-frontend
description: Frontend tests: vitest + Testing Library for the components, and Playwright for e2e including the offline scenarios (network cut, offline entry, network return and sync). Use to write or check interface and end-to-end tests.
---

# Frontend tests

## Units / components (vitest + Testing Library)
- Test the rendering, the interactions and the states (loading, error, offline).
- Query by role/label (accessibility), not by implementation details.

Tests in `frontend/tests/unit/`, run by `npm run test`. Also check the
typing with `npx tsc --noEmit -p tsconfig.app.json` (without `-p`, nothing is
checked).

## CRAP score
`npm run test:coverage` (vitest, v8 provider, `coverage/coverage-final.json`)
then `npm run crap` (`scripts/crap-report.mjs`): score
`comp² × (1 − cov)³ + comp` for each function of `src/`, threshold 30, compared with
`docs/qa-baselines/crap/frontend.json`, empty since 2026-11-02: any function
above 30 fails. Rules and baseline policy in
`docs/reference/qa-crap.md`.
- A growing page component quickly exceeds 30 through its JSX alone (each
  `cond && <X />` and each ternary counts): split it into subcomponents that
  render the same DOM, `data-testid` included.
- Only vitest coverage counts: a path tested only in e2e appears
  uncovered. To bring a score down, a unit test is needed.
- A baseline entry that drops is tightened at once
  (`npm run crap -- --update-baseline`); adding one requires a
  written justification.
- The counting is tested in `tests/unit/crapReport.test.ts`, mirror of
  `backend/tests/test_crap_report.py`.

## E2E (Playwright)
`npm run test:e2e` (build, `dist-real` build, then Playwright). Four projects
(`frontend/playwright.config.ts`):
- `chromium` (`tests/e2e/`) and `real-backend` (`tests/e2e-real/`) at 390 × 844;
- `desktop` (`tests/e2e-desktop/`) and `desktop-real-backend`
  (`tests/e2e-desktop-real/`) at 1440 × 900.
The overflow check (`overflow.spec.ts`, v2.5.1, D38) has its two projects
apart, `overflow` and `desktop-overflow`, run by `npm run test:overflow`: it
fills an account with long data (`tests/e2e-real/support/overflowScreens.ts`)
and refuses, at 390, 320 and 1440 px, a page that scrolls sideways, an element that
sticks out, two neighbouring cells that overlap and a text cell crushed
to zero width (`tests/e2e-real/support/overflow.ts`). A new screen that
displays names is checked by adding a visit to `walkScreens`. The
CSS image comparison (`npm run test:visual`, `VB_REF` mandatory,
`tests/visual-baseline/`) goes through the same screens with ordinary data.
The `*-real-backend` projects start a real FastAPI back end on a throwaway SQLite
database, catalogue imported from the fixture, and go through a session
(helpers in `tests/e2e-real/support/`). A run is only green with the right number of
tests (`--list` to count): under OneDrive, Playwright may ignore
files without warning.
- Nominal journey: create a deck, compose it, view the collection; in
  Lot 7, record a game and view the history.
- **End-to-end offline scenario** (the heart of the pilot):
  1. go offline: `await context.setOffline(true)`;
  2. enter data (stock, deck; a game in Lot 7) → check that it is saved
     locally / queued, including after an offline reload;
  3. come back online: `await context.setOffline(false)`;
  4. check the **sync** to the API and the **idempotency** (no duplicate).
- Check the service worker registration and the presence of the manifest.

## Installability
Manual/scripted validation through the real criteria (manifest + SW + HTTPS);
**not** through a Lighthouse PWA score (category removed in Lighthouse v12).

## Role
`qa-tests` writes the tests; fixes go back to `frontend-react` /
`pwa-offline`.
