---
name: card-scan
description: Develop the gurchon-card-scan library (`card-scan/`), which recognises a VtES card in a photo, entirely on the device: structure, contract of the OCR engines, catalogue format, conventions and pitfalls. Use for any change to `card-scan/`.
---

# gurchon-card-scan library

`run.ps1` does not know this folder: run its commands from `card-scan/`. Commands,
usage and steps of the recognition are in `card-scan/README.md`; this skill holds
what to know before changing the code.

## Structure
- `src/`: the code meant for the PWA. Pure core (`text/`, `match/`, `printing/`,
  `language/`, `scan.ts`), with no network, no Dexie, no file.
- `src/engines/`: one adapter per OCR engine, behind `OcrEngine` (`recognize`,
  `terminate`). Another engine or a trained model is added here without touching
  the core.
- `src/locate/`: place of the card in the photo, flattening, image to read, band of the title
  to read again when no card stands out.
- `src/aim/`: aiming (card still, sharp, not taken yet).
- `src/symbols/`: set symbol on the flattened card, by correlation of outlines with
  templates made by `templates.ts` from `data/symbols.json`. `printing/preferSymbol.ts` derives the
  order of the printings from it.
- `bench/`: study only (krcg catalogue conversion, promos, templates, bench).
  Nothing in `src/` depends on it.
- `data/`: generated files that are versioned (promos, translated texts, set symbols). Regenerate
  them with their script, never by hand.
- `tests/`: vitest, on a real krcg sample (`tests/fixtures/krcg-sample.json`) and
  real Tesseract readings.

## Changing something
1. Keep `npm run typecheck` and `npm test` green: the `card-scan` job of `ci.yml`
   runs both, not the bench.
2. Run the bench again if the reading or the matching changes (`etude-ocr` skill),
   and record the measurement in the journal in the same change.
3. Propose the commits to the user, each with its `git add` and its message
   (`feat(card-scan): …`, in English). The user commits, pushes and opens the PR,
   whose description gives the bench rates before and after.

## Conventions
- The scan **proposes**, it does not decide: ranked cards, ranked printings with
  their reason (`set-symbol`, `only-printing`, `copyright-year`,
  `copyright-holder`, `fallback`), language guessed or null. All printings stay in
  the list.
- A doubtful reading gives null rather than a wrong value (year out of bounds,
  language on a tie).
- Every new rule has a test, on a real reading when possible: add the engine's raw
  reading to the fixtures rather than an invented text.
- Printings, dates and holders come from krcg: `prints[].set.code`,
  `expansions.json` (`company`, `release_date`) and the occurrence dates (promos,
  POD). Check in the data or through Primogen, never from memory.
- Code, comments and docs in English.

## Pitfalls
- Node ≥ 24 runs TypeScript directly: erasable syntax only
  (`erasableSyntaxOnly`: no `enum`, no `namespace`, no parameter properties),
  imports with the `.ts` extension, `import type` for types.
- Run vitest from PowerShell in `C:\…`, as for the front end.
- In Node, Tesseract.js downloads `eng.traineddata` and `fra.traineddata` on the
  first run and keeps them in the current folder (ignored by git): the first bench
  needs the network.
- Tesseract's “Image too small to scale” warnings come from tiny areas of the image
  and do not affect the result.
- The matching compares each line read with the 5,955 names of the index, through a
  lossless prefilter (`similarityAtLeast`) that returns exactly the same cards as
  the full computation; `tests/prefilter.test.ts` checks it against a copy of the
  old one. Any change to the score (`lineScore`) must keep both paths in agreement.
- The Spanish model is left out on purpose (journal, 2026-12-31). Spanish is matched
  through `data/translated-texts.json`.
