# Mobile reference screenshots (Lot 5bis, step 0)

This directory is **not** a non-regression suite: `capture.spec.ts` makes
no assertion on the content of the images (no `toHaveScreenshot`, no
pixel comparison). It is a capture tool, to be run by hand, which
produces PNGs in `docs/qa-baselines/lot5bis-mobile-390x844/`, outside
`frontend/tests/e2e/` and `frontend/tests/e2e-real/`, so as never to run
in `npm run test:e2e` or in CI.

## Why

The Lot 5bis plan (`docs/lots/05bis-design-bureau/plan.md`) asks for a visual marker
to check, at the end of the lot, that no regression has appeared on
the mobile display (< 1024 px) during the implementation of the desktop pass. The
plan leaves the choice between an automated comparison (`toHaveScreenshot`) and
a visual comparison through reference screenshots: the second was chosen,
for two reasons. First, several shared components (side panel, field
styles) are going to change behaviour slightly over steps 1 to 13 (the trapped
focus of `Sheet`, notably, a **declared** mobile change, not a
regression), and the app displays real timestamps and counters (`Mardi 29
septembre`, deck counts) that would make pixel-exact snapshots
fragile without stabilisation work (date mocking, etc.) that has no
place at step 0.

## How to regenerate the screenshots

Prerequisites: the `dist-real` build must exist (`npm run build:e2e`, already done
by `npm run test:e2e`), and `backend/.venv` must be ready (`uv sync --extra dev`
in `backend/`, see CLAUDE.md).

```sh
cd frontend
npm run build:e2e   # if dist-real does not already exist
npx playwright test --config tests/visual-baseline/playwright.config.ts
```

The test starts its own test FastAPI back end (throwaway SQLite database, catalogue
import from `backend/tests/fixtures`, like the `e2e-real` suites) and serves
`dist-real/` on port 4174 (reuses a server already started if present). It
captures five screens, in this order, framed to the viewport (390×844, not
`fullPage: true`: see the comment in `capture.spec.ts` about the artefact of
the fixed tab bar in full-page capture):

1. `01-atelier.png`: Atelier, catalogue downloaded, before any entry.
2. `02-collection.png`: Collection, one owned entry (Aura Absorption × 4, EN).
3. `03-deck-detail.png`: Detail of a deck in preparation (status "draft" before Lot 17) with a composition line.
4. `04-decks.png`: Deck list.
5. `05-synchronisation.png`: Sync screen, empty queue, online.

Each run overwrites the five existing files.

## Versioning

The five PNGs (~185 KB in total on 2026-09-29, none ignored by
`.gitignore`) are **versioned**, in `docs/qa-baselines/`, not in this
test directory: they are small images and their weight stays negligible, even
under OneDrive. Keeping them out of the repository would have made the end-of-lot
comparison dependent on the machine that produced them, whereas the team
already works with several agents on the same working tree (observed
during step 0: another concurrent piece of work was modifying `CLAUDE.md` and
creating `docs/lots/05c-symetrie/plan.md` during this capture). A committed
reference survives this kind of crossing; a local file on a single
contributor's machine does not.

## Use at step 14

Visually compare the five screens above, captured again at the same
width (390×844) once the desktop implementation is finished, with the PNGs of this
directory. Any difference must be either nil, or a mobile change **declared**
in the plan's non-regression criterion (e.g. trapped focus of `Sheet`).

# CSS image comparison

`compare-css.mjs` (`npm run test:visual`, with `css-compare.spec.ts`,
`playwright.css.config.ts` and `vite.before.config.ts`) is separate from the screenshots
above: the CI runs it on every pull request, in the "Style et
débordement" job. Its instructions are at the top of the script. No image is
versioned.
