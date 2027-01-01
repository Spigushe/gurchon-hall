# CLAUDE.md: VtES tracker (React + FastAPI + PWA)

> Project context file for Claude Code. Describes the goal, the stack, the data
> model, the API contract, the agents and the skills. Read it before doing
> anything.

**Current state**: v2.9.0 in production since 2027-01-01 (Lot 22: card scan in beta,
recognition on the device, study set, missing promos, catalogue downloaded again by itself;
PR #121 merged as `42c9ceb`,
[`docs/lots/22-card-scan/decisions.md`](docs/lots/22-card-scan/decisions.md)), which succeeds
v2.8.0 of 2026-12-31 (Lot 21: the interface in
five languages, English by default, the choice on the account, as is the default card
language `card_language`, English until chosen; PR #112 merged as `4352677`,
[`docs/lots/21-langues/decisions.md`](docs/lots/21-langues/decisions.md)),
v2.7.1 of the same day (fixes and usage
feedback: Hecata symbol, desktop top bar, notes when updating from VDB, help
article on Master of the Night, PR #117 merged as `8e14d01`),
v2.7.0 of the same day (Lot 20: link with Master of the Night, copied VDB link,
Games, Tournaments and Statistics redone, PR #110 merged as `29bc222`), v2.6.0 of
2026-12-30 (Lots 15 and 19: guided
home page, help centre `#/aide` and its two tutorials, PR #97 merged as
`93e74bb`), v2.5.1 of 2026-12-29 (follow-ups to
Lot 14b, issues #100 to #106: borrowed card in a deck in one gesture, readable
championship refusals, notes for every version and version log,
line-by-line merge of a replayed `loan.update`, fixed overflows and CI job
"Style et débordement", PR #107 merged as `98bc2d2`, tag on the closing commit), v2.5.0
of 2026-12-28 (Lot 14b: card loans, “My loans” and its log, borrowings that
take the place of a proxy in a deck, refusal in championships of a deck with a lent
card or a proxy, PR #99, tag on `ed713c1`) and v2.4.0 of
2026-12-14 (Lot 18: changing the printing of a deck line, PR #94, tag on
`d7f6ab7`). In preparation: Lot 23 (v2.10.0), card scan for decks and loans
([`docs/lots/23-scan-decks-prets/decisions.md`](docs/lots/23-scan-decks-prets/decisions.md)).
Lot 16 is dropped and v2 stays open (V28 of
[`docs/roadmap-v3.md`](docs/roadmap-v3.md)), Lot 15b moving to v3 (V26). The model has
40 tables and twenty-six Alembic revisions, all applied in production (the
last two, R25 `c4e8b2f71a35`, card scan, and R26 `f1d6a93b7c28`, catalogue
version); the contract, 103 operations on 68 paths, and `/sync`, 35 types.

Where to read the rest: [`docs/README.md`](docs/README.md) indexes all the
documentation; [`docs/CHANGELOG.md`](docs/CHANGELOG.md) says what each version
contains; [`docs/reference/regles-vtes.md`](docs/reference/regles-vtes.md) describes the current
state (rules, model, contract, routes, `/sync`); `docs/lots/<lot>/decisions.md`
keeps the decisions and limits of each lot. The full version of this file,
before that split, is at commit `5376a8c`.

Actual commands: a single script per platform, `scripts/run.ps1 <install|test|crap|build|dev|preview>`
(equivalent `scripts/run.sh`); `preview` rebuilds then starts the back end and
`vite preview` (port 4173, service worker included), with CORS and the cookie set up
for a phone on the local network, like `dev`. Back end (from `backend/`, via uv): `uv sync --extra dev`,
`uv run pytest` (4293 green tests and 2 expected `xfail`, described in `docs/lots/00-02-socle/decisions.md` and `docs/lots/03-sync/decisions.md`),
`uv run ruff check .`, `uv run alembic upgrade head`,
`uv run python scripts/import_catalog.py` (imports or updates the krcg catalogue and
the requirements from `vteslibmeta.csv`;
`--from-dir` for local files, the CSV then being optional, `--json` for a
report readable by a script; to be run once the database is migrated),
`uv run python scripts/compare_db.py <backup|snapshot|diff>` (copy of a database
through the SQLite backup API, read-only snapshot, line-by-line comparison of
two snapshots: the tool for going live, since the Search lot),
`uv run python scripts/manage_accounts.py <claim-legacy|create|set-password|set-role|revoke-sessions|purge-sessions|check-me>`
(accounts, Lot 6, `check-me` in Lot 7; the password is typed at the keyboard through `getpass`, never passed as an argument),
`uv run python scripts/vdb_stub.py <dir> [--etat avant|apres]` (Lot 9: fills
a directory with VDB responses taken from the fixtures; with `VDB_STUB_DIR` pointing at it,
the back end reads that directory instead of reaching vdb.im, which is what the e2e tests do),
`uv run python scripts/sync_report.py <database> [--since YYYY-MM-DD] [--until …] [--user N] [--json]`
(Lot 12: `/sync` refusals counted by reason, by type and by day, database opened
read-only, on the VPS or on a copy),
`uv run python scripts/study_photos.py <import <folder>|purge --before YYYY-MM-DD [--yes]>`
(Lot 22: photos of the study set of the card scan, never in a collection; on a server,
`SCAN_PHOTO_DIR` must be that of the service),
`uv run --extra images python scripts/promo_images.py` (Lot 22: downloads and crops into
`PROMO_IMAGE_DIR` the images of the promos krcg does not illustrate, slowly; to be run before
`import_catalog.py`, which links them).
Front end (from `frontend/`): `npm run lint`, `npm run typecheck:tests` (type
check of `tests/` through `tsconfig.test.json`, since Lot 12), `npm run test` (vitest, 3912 tests in 242 files, to be run from PowerShell in
`C:\…` and not from Git Bash in `/c/…`, where every file fails),
`npm run test:e2e` (Playwright, 212 tests over four projects: at 390 × 844, 10 in
`chromium` and 112 against a real back end on a throwaway database (project `real-backend`, see
`frontend/tests/e2e-real/`); at 1440 × 900, 5 in `desktop` and 85 in
`desktop-real-backend`; if a development back end is running and
`frontend/.env.local` points at it, as after `run.ps1 preview`, three tests of the
`desktop` project (the two in `navigation.spec.ts` and the one in `side-panel.spec.ts`)
fail on “Reconnection required” without it being a defect, and pass on a
`dist/` rebuilt with `VITE_API_BASE_URL=http://127.0.0.1:9`, an address where nothing
answers (even `localhost:8000`, the default value, reaches that back end); it rebuilds `dist/` and `dist-real/` before launching
Playwright, whereas a bare `npx playwright test` runs on the last build, stale
if the code has changed since),
`npm run lint:css` (Stylelint, `stylelint.config.mjs`) and `npm run format:css:check`
(Prettier on CSS only; `npm run format:css` reformats), `npm run test:overflow`
(overflow check, 9 tests in the Playwright projects `overflow` and
`desktop-overflow`, outside `test:e2e`, at 390, 320 and 1440 px), `npm run test:visual` (image comparison of
the CSS of the `VB_REF` commit, mandatory, against that of the tree; outside `run.ps1`), all
since v2.5.1 and in the "Style et débordement" CI job (D38,
`docs/lots/14d-suites-prets/decisions.md`),
`node scripts/testid-census.mjs --check ../docs/qa-baselines/testids-v2.9.0.txt`
(census of `data-testid`, fails if an identifier has disappeared),
`npx tsc --noEmit -p tsconfig.app.json` (the root `tsconfig.json` lists no
file: a `tsc --noEmit` without `-p` checks nothing),
`npm run generate:client` (regenerates `src/api-client/schema.d.ts`).
Documentation (from the root): `node scripts/check-docs-links.mjs` fails on a
broken relative link in a Markdown file or a `docs/…` path that leads nowhere,
anywhere in the repository; it runs in `run.ps1 test` and in the `docs` job of the
CI. A file moved or renamed under `docs/` therefore requires rewriting its references
in the same PR.
CRAP score (since 2026-11-02, `docs/reference/qa-crap.md`): `scripts/run.ps1 crap` for
both layers; on the back end side `uv run coverage run -m pytest`, `uv run coverage json -q` then
`uv run python scripts/crap_report.py`; on the front end side `npm run test:coverage` then
`npm run crap`. Both reports fail on a new function above 30 or on a score that has
risen compared with `docs/qa-baselines/crap/`; `--update-baseline`
tightens the baseline. `run.ps1 test` and the CI run pytest and vitest under
coverage and apply this check.

**Before running Alembic**: without `DATABASE_URL`, the command targets `backend/vtes.db`,
the development database. Check the variable before any migration. Since
2026-11-02, the API refuses to start against a database that is not at the head of
the scripts (`backend/app/db/schema_check.py`, read-only, no automatic
migration; `SCHEMA_REVISION_CHECK=false` reduces the stop to a warning, reserved
for tests). This database is not versioned and only holds acceptance data; its
history is in the appendix of [`docs/lots/08-analyse/decisions.md`](docs/lots/08-analyse/decisions.md).
On a new database migrated to head, the claim still has to be done before
opening the application, from `backend/`:
`uv run python scripts/manage_accounts.py claim-legacy --email <address> --username <name>`
(both options are mandatory; interactive password entry), without which
nobody can sign in to reach that data or replay the queues of
existing devices (they wait without harm). An older database
is brought up to date by that same `upgrade head`; a database restarted from scratch is rebuilt
by `upgrade head` followed by `uv run python scripts/import_catalog.py`.

**Pitfall experienced (2026-09-29)**: the two Lot 4 migrations (`6c9a178b7a1d`,
`b7e41d0c9a52`) convert no data and refuse to run
(`RuntimeError`) if `card_copy`, `deck_card` or `deleted_deck_card` contain a
row (D3, `docs/lots/04-inventaire/plan.md`). A local database left behind on these
two revisions because of a forgotten test row blocks the catalogue import at the
same time: the code on `main` reads `card_set.is_placeholder` (added by
`b7e41d0c9a52`), absent until the database is at head, hence an
`OperationalError: no such column: card_set.is_placeholder` on
`scripts/import_catalog.py`. Remedy: empty the three tables (or start again from a new
database), then `upgrade head` before rerunning the import.

**API routes**: 103 operations on 68 paths since Lot 22 (v2.9.0),
tracked one by one in
[`docs/reference/routes.md`](docs/reference/routes.md). A business UI
for viewing and entering data exists for the collection and its storage places
(`#/collection?rangement=<id>|ref:<uuid>|decks`, since Lot 14), card
loans, under the fictitious storage place “My loans”
(`#/collection?rangement=prets`, with `&vue=journal` for the log of closed
loans and `&tri=<key>` for sorting, read by `features/loans/loansHash.ts` and
ignored by the router, since Lot 14b, which also adds “Borrow” and
“Lend” on a card's sheet and the “Lend a card” or
“Track my loans” button on the home page), the scanned cards to review (`#/collection?rangement=a-valider`, Lot 22), decks, games,
tournaments, the address book of opponents and venues, the catalogue search
(`#/chercher`, since the Search lot), the statistics (`#/bilan`) and the list of a
played version (`#/decks/<key>/versions/<n>`, since Lot 8), VDB import
and export (`#/decks?action=importer`, since Lot 9), the tab of the deck
list (`#/decks?filtre=actifs|brouillons|archives|tous`, since Lot 12, Played by
default), the comparison of a shared list with a deck
(`#/decks/<key>/comparer/<token>`) and the public page of a list
(`#/liste/<token>`, outside `AuthGate`, since Lot 13), the report of a tournament
(`#/tournois/<key>/compte-rendu`) and its public page (`#/compte-rendu/<token>`,
since v1.2.1), the version log (`#/compte/versions`, since v2.5.1),
the help centre (`#/aide` and `#/aide/<article>`, since v2.6.0),
the assembly checklist of a deck
(`#/decks/<key>/checklist`, since Lot 17), the study set of the card scan
(`#/etude`, roles `tester` and `admin`, Lot 22) (`frontend/src/features/`, hash
router `/#/...`), as well as the Lot 6 account screens (sign in, registration,
account, sign out) and the Lot 12 Account screen (`#/compte`: password,
sessions, export, access to Sync, versions, and “Shared lists” since
Lot 13), mobile and desktop.

---

## 1. Goal of the project

**VtES tool**: keep track of one's practice of *Vampire: The Eternal Struggle*, that is the
collection (stock **counted separately per language**), the decks and their composition,
the games (when / where / which deck / what result) and the **tournaments** that
group consecutive games (single-deck or multi-deck). The tool has been in
production since v1.0.0 (2026-11-17), and that is its only goal: at each
trade-off, favour what serves this practice and the safety of its users'
data.

**Offline-first** is a requirement of the tool, not an object of experiment: a game
is recorded at the club, without a reliable network. Its four guarantees are
achievements of v1, not to be regressed (§3, §10).

History: until v1, the project had a primary goal, to serve as a low-stakes
pilot to de-risk an offline-first PWA before carrying the approach over to
**barrins-project**, the VtES domain being only a support. That pilot is validated
(§3), and the user **decoupled the two projects on 2026-11-17** (V1 of
`docs/roadmap.md`): no more porting planned (Lot 10 is dropped),
no more "transfer to Barrin" criterion. The mentions of Barrin in `docs/lots/` describe
the decisions of their time. The separation of the offline layer between a generic
core (`core/`, `react/`) and the `vtes/` adapter remains a code organisation,
with no porting constraint to defend. The two projects now share only
the VPS (`docs/lots/11-deploiement/decisions.md`).

---

## 2. Technical stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Front end | **React + TypeScript (Vite)** | same base as barrins-project |
| PWA | **vite-plugin-pwa** (Workbox) | manifest + service worker |
| Client storage | **IndexedDB** (via Dexie) | local data + offline queue |
| Back end | **FastAPI + Pydantic v2** | generated OpenAPI contract |
| ORM / DB | **SQLAlchemy 2.0 + Alembic + SQLite** | multi-user since Lot 6 (an owner on each private piece of data); Postgres migration possible later |
| API client | **typed TS client generated** from OpenAPI | contract-first, no types rewritten by hand |

> Exact versions to be pinned at start-up (lockfiles). Do not pin version numbers
> here from memory: set them through `package.json` / `pyproject.toml`
> at project init.

**PWA factual reminder**: a PWA belongs to the **front end** (manifest + service
worker + HTTPS). It imposes nothing on the back end; FastAPI serves the API, the service
worker handles cache and offline on the browser side. **HTTPS is required** (except
`localhost` in dev).

---

## 3. Offline-first: the achievements of v1

These four points were the object of the pilot (§1, history). They have been held in
production since v1.0.0 and now serve as **non-regression
criteria**:

1. **App shell cached**: the app opens and displays without network (Workbox precache).
2. **Offline entry**: record a game / a tournament at the club without a
   reliable connection, stored in **IndexedDB**.
3. **Sync**: replay the queue to the API when the network
   returns, with conflict handling and idempotency.
4. **Installability**: valid manifest, registered service worker, HTTPS,
   installable on a phone. Checked through the Chrome DevTools Application panel:
   the PWA category of Lighthouse was removed in v12, so there is no
   "PWA score" to aim for.

They pass automated tests (vitest, Playwright e2e offline against a
real back end) and installability validation (`scripts/check-pwa-installability.mjs`),
and were verified by hand on a phone over HTTPS on 2026-11-17. Any change
touching the service worker, the Dexie mirror or the shape of `/sync` operations
checks them again, in particular that a queue pending on a device replays
without loss after an update.

---

## 4. Repository architecture (monorepo)

```text
/
├─ CLAUDE.md                  ← this file
├─ backend/                   ← FastAPI, SQLAlchemy, Alembic, pytest tests
│  ├─ app/ (routers, models, schemas, services, db)
│  └─ tests/
├─ frontend/                  ← React + Vite + TS, PWA, vitest/playwright tests
│  ├─ src/ (features, components, generated api-client, offline/)
│  └─ tests/
├─ contracts/openapi.json     ← source of the contract (generated from the back end)
├─ docs/                      ← index (README.md), current state (reference/, including
│                               deploiement.md and qa-crap.md), one directory per lot (lots/:
│                               plan, decisions, handoff; a-venir/ for what comes next), roadmap
│                               (roadmap.md), version log (CHANGELOG.md),
│                               prototypes and design system (design/), incidents
│                               (incidents/) and QA baselines (qa-baselines/)
├─ scripts/                   ← unified commands (install/test/build/dev, .ps1 + .sh)
│                               and check-pwa-installability.mjs
├─ card-scan/                 ← gurchon-card-scan library: recognises a card in a photo,
│                               on the device (own npm commands, outside `run.ps1`)
├─ ops/                       ← Ansible go-live playbook (Lot 11), self-contained:
│                               roles, inventory, GitHub token (ignored by git),
│                               fetch_backups.sh and sauvegardes/ (ignored, Lot 12)
├─ .github/                   ← workflows (CI, order of VDB types) + Dependabot
└─ .claude/
   ├─ agents/                 ← 1 .md file per agent (see §8)
   └─ skills/                 ← 1 SKILL.md directory per skill (see §9)
```

---

## 5. Glossary and VtES rules

The rules applied by the tool are in
[`docs/reference/regles-vtes.md`](docs/reference/regles-vtes.md), in two parts:
the VEKN rules (deck legality, VP, Game Win, tournament, single and multi-deck),
reread in the VEKN tournament rules on 2026-10-28, then the conventions
specific to the tool (the player's point of view, certain GW, proxies, played versions,
archetypes, table positions, languages, VDB import, order of types). They are
coded as pure functions in `backend/app/services/vtes_rules.py`, with a TypeScript
twin in `frontend/src/offline/vtes/` when they serve offline, on a shared table of
cases: any change touches both.

A new rule that is still uncertain is marked **[à confirmer]** and is checked in
the official rules before being coded.

The **Primogen** MCP server (`.mcp.json`, `https://mcp.krcg.org/mcp`) helps
assistants look up cards, rulings and rules. The VEKN rules remain the authority,
and what is settled here takes precedence over an external answer. Its `vtes_feedback` tool
publishes a public ticket: use it only at the user's explicit request.
No call to the MCP is part of the application.

These rules fall to the **architecte-contrat** agent (`regles-vtes` skill).

---

## 6. Data model (relational)

Tables, invariants and revisions: [`docs/reference/modele-donnees.md`](docs/reference/modele-donnees.md).
In short: SQLAlchemy 2.0 (`backend/app/models/`), 40 tables, twenty-six
Alembic revisions from `a59a3613de12` to `f1d6a93b7c28` (R26, Lot 22, in production
since 2027-01-01), SQLite with `PRAGMA foreign_keys = ON`
on each connection. Each private piece of data carries a `user_id`; the catalogue and the
reference tables (except `venue`) are shared. Dates in UTC, closed enums as named
CHECKs. Rules that span several rows (per-account stock accounting,
single-deck, freezing of played lists…) live in the services and their tests.
Any revision is tried on a copy of the served database before production
(`scripts/compare_db.py`).

---

## 7. API contract (contract-first)

The **OpenAPI contract is the source of truth** shared between front end and back end:
Pydantic schemas → `contracts/openapi.json` (generated, never written by hand) →
typed TS client. No API type is rewritten on the front end side. Any change goes
through the **architecte-contrat** agent before implementation.

- [`docs/reference/contrat-api.md`](docs/reference/contrat-api.md): role of each
  route, authentication, errors, contract conventions;
- [`docs/reference/routes.md`](docs/reference/routes.md): access, codes and lot of
  origin of each of the 103 operations;
- [`docs/reference/sync.md`](docs/reference/sync.md): `POST /sync`, maintained at each
  release.

To keep in mind before writing a route: every route outside catalogue, authentication
and reading of a public token requires a session; another account's resource returns
404, never 403; the owner comes from the session, never from the body; a new
path prefix goes into `API_ROUTE_PREFIXES` (`frontend/src/offline/apiRoutes.ts`).

---

## 8. Agents

Orchestration model: the **conductor** plans, breaks down and **delegates**
through the `Task` tool, then reviews the integration. It writes no business code. The
specialised agents each work in their layer, behind the API contract.

Each agent is defined in `.claude/agents/<name>.md` (YAML front matter
`name` / `description` / `tools` / `model`, then system prompt).

| Agent | File | Scope | Model |
| --- | --- | --- | --- |
| **Orchestrator** (conductor) | `orchestrateur.md` | plan, breakdown, delegation, integration review, upkeep of CLAUDE.md | opus |
| **Contract & data architect** | `architecte-contrat.md` | SQLAlchemy model, Alembic, Pydantic schemas, OpenAPI, **VtES rules** | opus |
| **FastAPI backend** | `backend-fastapi.md` | routers, services, persistence, validation | sonnet |
| **React frontend** | `frontend-react.md` | UI, components, forms, views, typed client | sonnet |
| **PWA & Offline** | `pwa-offline.md` | manifest, service worker, IndexedDB, sync, installability | sonnet |
| **QA & Tests** | `qa-tests.md` | test strategy, pytest, vitest, Playwright e2e (offline) | sonnet |
| **DevOps & Deployment** | `devops-deploiement.md` | monorepo, CI/CD, HTTPS, installability, deployment playbook (`ops/`) | sonnet |
| **Card scan** | `card-scan.md` | `card-scan/` library, study set, bench and journal of card recognition by photo | sonnet |

Total: 1 conductor + 7 specialised agents.

---

## 9. Core skills

Skills = reusable `SKILL.md` modules in `.claude/skills/`, all created in the
repository (except `ecriture-naturelle`, which exists on the user side and not in the repository). Each
skill has an **owner agent** and **consumer agents**.

| Skill | Role | Owner | Consumers |
| --- | --- | --- | --- |
| `orchestration` | breakdown, backlog, handoffs, integration review | Orchestrator | — |
| `modele-donnees` | relational schema, SQLAlchemy 2.0, naming conventions | Architect | Backend |
| `contrat-openapi` | contract-first: Pydantic ↔ OpenAPI ↔ typed TS client | Architect | Backend, Frontend |
| `migrations-alembic` | create / apply / review safe migrations | Architect | Backend |
| `regles-vtes` | business rules (deck legality, VP/GW, single/multi tournament) and sourced lookup through Primogen | Architect | Backend, QA |
| `fastapi-endpoint` | endpoint pattern (router + schema + service + test) | Backend | — |
| `react-feature` | component / state / form / client consumption pattern | Frontend | PWA |
| `pwa-offline` | Workbox service worker, IndexedDB/Dexie, sync, installability | PWA | QA, DevOps |
| `tests-backend` | pytest: units, services, contract | QA | Backend |
| `tests-frontend` | vitest + Testing Library; Playwright e2e (including offline) | QA | Frontend |
| `ci-cd-deploiement` | build, HTTPS, Lighthouse PWA gate, deployment | DevOps | — |
| `card-scan` | gurchon-card-scan library: structure, OCR engines, conventions, pitfalls | Card scan | Frontend, PWA |
| `etude-ocr` | study set, measurement bench, journal, order of the leads | Card scan | QA |
| `ecriture-naturelle` *(existing)* | readable docs / README, without AI markers | Orchestrator | all (docs) |

View by agent:

- **Orchestrator**: `orchestration`, `ecriture-naturelle`.
- **Contract architect**: `modele-donnees`, `contrat-openapi`, `migrations-alembic`, `regles-vtes`.
- **Backend**: `fastapi-endpoint`, `contrat-openapi`, `migrations-alembic`, `regles-vtes`, `tests-backend`.
- **Frontend**: `react-feature`, `contrat-openapi`, `tests-frontend`.
- **PWA & Offline**: `pwa-offline`, `react-feature`.
- **QA & Tests**: `tests-backend`, `tests-frontend`, `pwa-offline`, `regles-vtes`.
- **DevOps**: `ci-cd-deploiement`, `pwa-offline`.
- **Card scan**: `card-scan`, `etude-ocr`, `regles-vtes`, `ecriture-naturelle`.

---

## 10. Conventions

- **Contract-first**: any API change starts with the OpenAPI contract.
- **Interface texts**: never written in a component; one key in the five catalogues of
  `frontend/src/i18n/messages/` ([`frontend/src/i18n/README.md`](frontend/src/i18n/README.md),
  with the glossary). `node scripts/i18n-hardcoded.mjs` (from `frontend/`) finds the
  ones left in the code.
- **Refusals**: a service raises an English message, a code of
  `backend/app/services/error_codes.py` and its params; the code gets a sentence in the
  `errors` catalogue of each language. A released code never changes.
- **Naming**: code and schema in technical English on the implementation side;
  interface text in five languages through `frontend/src/i18n` (English is the reference
  and default), code comments, docs and commit messages in English.
- **Tests**: every VtES business rule has a dedicated test (back end side and, if visible, e2e).
- **Migrations**: never a schema change without an Alembic migration.
- **Offline**: every front end write must work offline then
  sync (no blocking API call in the entry path).
- **Docs** written with the `ecriture-naturelle` skill.
- **CRAP score**: no new function above 30, no score rising compared with
  the `docs/qa-baselines/crap/` baselines (`docs/reference/qa-crap.md`, owner
  `qa-tests`). Fix through tests or by splitting the function; adding an entry
  to a baseline is a decision justified in the PR, not a fix.

---

## 11. Decisions

The decisions, known limits and go-lives of each lot are in
`docs/lots/<lot>/decisions.md`, copied from this section on 2026-11-28, their
punctuation retouched on 2026-11-29; out-of-lot fixes are in
[`docs/lots/hors-lot/decisions.md`](docs/lots/hors-lot/decisions.md). What holds
today is in `docs/reference/`.

The references to this section and to the "Roadmap" section written before the split were rewritten on
2026-11-29 to the `decisions.md` of the lot cited, or `docs/roadmap.md`. A reference
"CLAUDE.md §5", "§6" or "§7" left in a closed document or a code comment
targets this file at commit `5376a8c`; that text is now read in
`docs/reference/`.

During a lot, a decision is written in the lot's `decisions.md`. If it changes
a rule, the model, a route or `/sync`, the matching file in
`docs/reference/` is updated in the same PR. This file only changes for a
convention of §10 or a pitfall to know before coding, such as these:

- Python 3.14: do not write `from __future__ import annotations` (PEP 649).
- `ruff format` (0.16.8) corrupts `except (A, B):` under the py314 target: only
  `ruff check` is wired up.
- No `/api` prefix: routes stay out of the precache and out of the service worker's
  navigation fallback, hence `API_ROUTE_PREFIXES`.
- `openapi-typescript` runs with `--default-non-nullable false`, without which a
  request field with a default value becomes mandatory on the TypeScript side.
- The repository is no longer under OneDrive: the Desktop is outside the synced folder
  (checked on 2026-12-28). The Lot 4 precautions only apply if it goes back:
  `UV_LINK_MODE=copy`, and a Playwright run there is only green with the right number of
  tests, files not rewritten locally being ignored without warning
  (`docs/lots/04-inventaire/decisions.md`).
- Going live: write scenarios (create, cut, share, purge) are
  played on `gurchon-staging.spigushe.com`; in production, only read-only
  readings and the user's real entries (`docs/reference/deploiement.md`).
- The `downgrade` of `5dc50e3c1701` drops `deleted_deck_card`, that of
  `8cc70f4bbbcc` the `sync_operation` log, and that of `c18e5a7d3f20` (R21)
  refuses to run as soon as a `deck_card.reprint` is in the log, which has been the
  case in production since 2026-12-14: keep this in mind before any
  rollback. That of `d4b7e2a9c615` (R22, Lot 14b) refuses to run, before
  any modification, as soon as a loan exists or a loan operation is in the
  log (type `loan.*`, kind `loan` or `loan_id` set), on the whole
  database; it cannot be rendered offline (`--sql`), whereas the upgrade can.
  In production, R22 was applied on 2026-12-28 and no loan existed there
  yet on 2026-12-29, at the deployment of v2.5.1: the downgrade becomes
  impossible again at the first synced loan.
  That of `e5c9a1f37b24` (R23) refuses likewise as soon as a tutorial
  progress or a `tutorial.record` exists, “Hide” and “Later” included.
  In production, R23 was applied on 2026-12-30 and the downgrade is no longer possible:
  two `tutorial.record` have existed there since that day.
  That of `a7d3c1e94b60` (R24) refuses likewise as soon as an account has chosen a
  language (interface or cards), an `account.*` operation is in the log or a refusal
  carries its reason: in production, consider it impossible.
  That of `c4e8b2f71a35` (R25, Lot 22) refuses likewise as soon as a scan, a study photo, a
  `tester` account, an answer about sharing or a scan operation in the log exists.
  In production, R25 was applied on 2027-01-01: consider the downgrade impossible from the first answer about sharing.
- Photos of the card scan: the API deletes the files its database does not know
  (`scans.sweep`). Two databases never share a `SCAN_PHOTO_DIR`; by default, the folder
  sits next to the SQLite file and carries its name.

---

## 12. Roadmap

The roadmap has been split by major version since 2026-12-16:
[`docs/roadmap.md`](docs/roadmap.md) is its table of contents and keeps the ideas
backlog, [`docs/roadmap-v1.md`](docs/roadmap-v1.md) and
[`docs/roadmap-v2.md`](docs/roadmap-v2.md) the lots and decisions of each
version; that of the current version is authoritative for the scope and order of
lots. Delivered: Lots 0 to 9, Search, Deck
display, Lot 11 (v1.0.0), Lot 12 (v1.1.0), sign-in fix (v1.1.1), Lot 13
(v1.2.0), Report and issue #71 (v1.2.1), usage feedback (v1.2.2), Lot 14,
inventories and binders (v2.0.0, first production data conversion),
update popup and full application name (v2.0.1), bulk deletion
in the Collection (v2.1.0), VDB import lot (v2.2.0: taking cards from the
collection when importing and updating from VDB, “Take from stock” for the
deck or one card, the proxy line first for any addition taken from stock),
Lot 17, missing cards and assembly (v2.3.0: assembly checklist, computed deck
status “Complete” or “In preparation”, proxy permission withdrawn by the
server on moving to “Complete”, ADV icon), Lot 18 (v2.4.0: changing
the printing of a deck line, proxies freely, owned towards a
printing that has free copies, “Replace proxies” collapsed, after the
review of the V16 visual redesign), Lot 14b (v2.5.0: card loans,
“My loans” and its log, borrowings that take the place of a proxy in a
deck, refusal of a deck with a lent card or a proxy in national championship, Grand
Prix and continental championship, direct addition to the address book), follow-ups to Lot 14b
(v2.5.1: issues #100 to #106, borrowed card in a deck in one gesture, notes
for every version, line-by-line merge of `loan.update`, overflows and
CI job "Style et débordement"), Lots 15 and 19 (v2.6.0: guided home page, help
centre readable offline, tutorials “Discover the app” and “Add a
card to your collection”), Lot 20 (v2.7.0: link with Master of the Night, game
received and list really played, import of a copied VDB link, Games, Tournaments
and Statistics in the same style), fixes and usage feedback (v2.7.1), Lot 21
(v2.8.0: interface in five languages, default card language), Lot 22 (v2.9.0:
card scan in beta). Lot 10 was
dropped on 2026-11-17.

In preparation: Lot 23 (v2.10.0), card scan for decks and loans, loans following
decks on a common base. Lot 16, import of a VDB collection, was dropped on 2027-01-01,
and v2 stays open without an announced last version (V28).

Outside v2, in v3 ([`docs/roadmap-v3.md`](docs/roadmap-v3.md), in
preparation): the rest of Lot 19, dedicated domain `gurchon-hall.org`
with one subdomain per service, and PostgreSQL (V19, V23); Lot 15b, decklist
suggestions and inventory of a deck (issue #49), after PostgreSQL (V26); comments
(V14); Archon sync (conditional, V20). The Identity service and
SSO are delayed (V23).

An undecided idea goes into the ideas backlog of [`docs/roadmap.md`](docs/roadmap.md);
it only enters the list of lots by decision of the user.
