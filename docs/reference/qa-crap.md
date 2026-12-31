# CRAP score

> Status: reference, owner: `qa-tests` agent
> Lot: set up during Lot 7
> See also: `qa-baselines/crap/`

Set up on 2026-11-02, during Lot 7. This document sets what is measured,
how it is counted and what makes CI fail. The `qa-tests` agent owns
it.

## What the score measures

CRAP (*Change Risk Anti-Patterns*) is a metric by Alberto Savoia and Bob Evans
(crap4j, 2007), taken up by Robert C. Martin. For each function, it crosses
cyclomatic complexity with test coverage:

```text
CRAP(f) = comp(f)² × (1 − cov(f))³ + comp(f)
```

with `cov` between 0 and 1. A fully covered function scores its complexity. A
function of complexity 5 never executed by a test scores 30. At complexity 10, a
little over 40% coverage is needed to get back under 30.

The threshold chosen is that of crap4j: **a function is at fault above 30**
(strictly). A corollary to keep in mind: a function of complexity 31 remains at
fault even when 100% covered: the only fix is to split it.

## Counting rules

Two analysers, one per language, apply the same rules:
`backend/scripts/crap_report.py` (Python's `ast` module) and
`frontend/scripts/crap-report.mjs` (the TypeScript compiler already installed). Their
tests (`backend/tests/test_crap_report.py`, `frontend/tests/unit/crapReport.test.ts`)
cover the same cases, so that the two counts do not diverge silently.

Complexity is McCabe's: 1, plus one point per decision found in the
body of the function.

| Decision | Python | TypeScript |
| --- | --- | --- |
| condition | `if`, `elif`, `x if c else y` | `if`, `else if`, `c ? x : y` |
| loop | `for`, `async for`, `while` | `for`, `for…in`, `for…of`, `while`, `do` |
| exception | each `except` | `catch` |
| switch | each `case`, except the wildcard `case _:` without a guard | each `case`, never `default` |
| logical operator | each extra operand in `and` / `or` | each `&&`, `\|\|`, `??`, `&&=`, `\|\|=`, `??=` |
| comprehension | each `for` and each `if` | (not applicable) |

Not counted: optional chaining `?.`, parameter default values
and decorators. ESLint has counted `?.` and default values since its version 9;
we depart from it to keep a single scale across the two layers, and because `?.`,
present everywhere in the front end, would have inflated the score without pointing at a real path
to test.

A nested function (callback, local function, method of a class) is a
function of its own, which counts neither in the complexity nor in the coverage of the one
that contains it. A Python lambda is still counted in its function.

Coverage is that of the statements in the function body, nested ones
excluded: coverage.py in lines on the back end, vitest's v8 provider in
statements on the front end. On the back end, the `def` line and the decorators are removed,
because coverage.py marks them as executed as soon as the module is imported: without this removal, a
function never called would appear partly covered. A file absent from the coverage
report is taken as uncovered.

Each function is designated by its file and a qualified name, never by a
line number, so that an addition higher up in the file does not make it pass
for a new one: `app/services/sync.py::_execute_play`,
`src/offline/vtes/overlay.ts::project.apply`. An anonymous function takes the name of
its context (`Page.useEffect(callback)`, `Page.onClick`, `compareGames.<retournée>`),
and two namesakes in the same scope get a suffix (`transform#2`).

## What makes it fail

The rule is a ratchet. A baseline per layer, versioned in
`docs/qa-baselines/crap/backend.json` and `docs/qa-baselines/crap/frontend.json`,
lists the functions already above 30 with their score. The check fails (exit
code 1) in two cases:

1. a function goes over 30 without appearing in the baseline;
2. a function in the baseline has a score higher than the one retained.

An entry that has gone down or disappeared does not cause a failure, but the report flags it:
the baseline must then be tightened (`--update-baseline`) in the same change,
so that the gain can no longer be lost again.

Rewriting the baseline to **add** a function to it or **raise** a score is not
a way of getting CI to pass. It is a decision, to be justified in the PR
(for example: a form component whose complexity comes from the JSX, and whose
paths are covered by the e2e tests), and which `qa-tests` validates. By default, a
function at fault is fixed by tests if it lacks coverage, or by
splitting it if its complexity exceeds 30. The fix falls to the agent of the layer
concerned, as for a red test.

## Overall coverage floors

Since 2026-12-14 (Lot 18), the coverage of each layer also has a floor,
independent of the CRAP score: the request is that at least 95% of the application be
covered, 98% if possible. The front end had been brought that day to 98.1% of
statements, 98.8% of lines, 97.8% of functions and 91.8% of branches, through
tests and without excluding any file; the back end was at 99.3% of lines.

| Layer | Where | Floor |
| --- | --- | --- |
| Back end, lines of `app/` | `[tool.coverage.report] fail_under` of `backend/pyproject.toml` | 98% |
| Front end, statements | `coverage.thresholds` of `frontend/vitest.config.ts` | 97% |
| Front end, lines | same | 98% |
| Front end, functions | same | 97% |
| Front end, branches | same | 90% |

Below a floor, `uv run coverage json` (or `coverage report`) exits with code 2 and
`npm run test:coverage` fails: CI and `scripts/run.ps1 test` therefore stop there.
The floors leave a margin of about one point under the state reached, so that a
function added without its test does not break CI on its own; they are raised
when coverage goes up, they are not lowered to get a PR through. As
for the CRAP baseline, a shortfall is fixed with tests, never by
excluding a file or changing `include`.

## Commands

Back end, from `backend/`:

```sh
uv run coverage run -m pytest        # full suite under coverage (.coverage)
uv run coverage json -q              # writes coverage.json
uv run python scripts/crap_report.py # report, then baseline check
```

Front end, from `frontend/`:

```sh
npm run test:coverage   # vitest under coverage (coverage/coverage-final.json)
npm run crap            # report, then baseline check
```

Both reports accept `--top <n>` (number of worst functions displayed, 15 by
default), `--json <file>` (all the scores, for a finer analysis),
`--threshold <n>` and `--update-baseline`. From the root, `scripts/run.ps1 crap`
(or `scripts/run.sh crap`) chains both layers, and `scripts/run.ps1 test` now
runs pytest and vitest under coverage then runs the check. CI does
the same in its two jobs.

## Starting state (2026-11-02)

Back end: 305 functions in `app/`, none above 30, the worst being
`vtes_rules.py::admissible_final_decks` (complexity 21, 100% covered). The
overall coverage of `app/` is 99%. The baseline is empty: any function that
goes over 30 makes CI fail.

Front end: 1439 functions in `src/`, 13 above 30, all in the baseline.
Only two could leave it through tests, their complexity staying under 30:
`CorrectionForm.submit` (96: complexity 20, 43% covered) and the comparator returned
by `compareGames` in `GamesPage.tsx` (34.1: complexity 13, 50% covered). The
other eleven have a complexity of 31 to 77 and will only leave the baseline by being
split, covered or not: the worst, `describeOperation` (159.5), combines a
complexity of 64 with 71% coverage, and most of the following ones are
page or form components already 100% covered (`GameFormBody`: 77).

The 13 entries were cleared the same day, and the front-end baseline has been empty
since, like the back-end one. The pure logic functions were split by operation
type: `describeOperation` became a table of labels, which the typing
forces to cover every type, and `applyDraft` like `project.apply` delegate to a
handler per type. The validation of `CorrectionForm.submit` moved into
`collectionCorrection.ts`, tested directly. The components were split into
subcomponents that render the same DOM, `data-testid` included: the e2e tests are the
verification of this. Six functions remain at exactly 30, hence compliant, but without margin
(`AddDeckCardForm`, `DeckView`, and four callbacks of complexity 5 that no unit
test executes): the slightest drop in coverage or the slightest extra decision would
make them fail.

## Known limits

- The front end only counts vitest coverage. The Playwright e2e tests do not enter
  into the measure: a path tested only end to end appears uncovered.
  This penalises above all the components that the unit tests do not mount.
- Line coverage, not branch coverage. A line carrying a condition
  counts as covered as soon as it is executed, whichever branch is taken.
  This is the original measure of crap4j, simpler and identical between the two
  layers.
- JSX weighs heavily. Each `cond && <X />` and each rendering ternary is a
  decision, which mechanically puts large components above 30. This is
  intended: they are also the most painful functions to change.
- The score depends on the test suite. A test removed or become flaky can
  raise the score of a function in the baseline and make the check fail
  without a line of production code having changed. The report message gives
  the old and new score to find the cause.
- Duration. The overhead of coverage is low (measurements in
  `docs/lots/hors-lot/decisions.md`: about nil for pytest, 7% for vitest).
