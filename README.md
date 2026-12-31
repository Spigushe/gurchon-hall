# gurchon-hall

**Gurchon Hall: VTES collection, decks and results.** Practice tracker for
*Vampire: The Eternal Struggle*: the collection, counted by card, language and
set and stored in binders, boxes or drawers, the decks, the games and
the tournaments. The tool has been in production since v1.0.0 (2026-11-17) on
[gurchon.spigushe.com](https://gurchon.spigushe.com), and the version online is
v2.1.0 (2026-12-09).

It is an *offline-first* PWA: a game is recorded at the club, without a reliable
network, and it syncs when the connection returns. This is not an
option, it is a requirement of the tool.

Stack: React + TypeScript (Vite) on the front end, FastAPI + SQLAlchemy + SQLite
on the back end, an OpenAPI contract shared between the two, IndexedDB (Dexie) for
offline storage.

The full detail (goals, data model, API contract, decisions,
Claude Code agents and skills, roadmap) is in
[CLAUDE.md](CLAUDE.md). The lot plans, guides and handoffs are indexed in
[docs/README.md](docs/README.md), and what each version contains is in
[docs/CHANGELOG.md](docs/CHANGELOG.md). The working conventions for agents are
in [AGENTS.md](AGENTS.md).

MCP-compatible assistants can use Primogen, KRCG's public server
for cards, rules and their rulings. It is configured at project
level in [`.mcp.json`](.mcp.json) and is not a dependency of the application.

## Current state

Delivered up to Lot 14, inventories and binders (v2.0.0, 2026-12-08), then
v2.0.1 ("new version" popup with the release notes, full name of the
application, home screen “Home”) and v2.1.0 (bulk deletion
in the Collection), online since 2026-12-09 (details and known limits in [docs/CHANGELOG.md](docs/CHANGELOG.md) and
`docs/lots/`):

- complete catalogue imported from krcg, with an offline search with VDB's
  filters (Search tab);
- collection by card × language × set, adding a whole product;
  storage places (binder, box, drawer, other) with pictogram and colour, and
  “Unsorted”; “All” view with the total of each line and one symbol per
  storage place and per deck, filters by storage place and by card type, “Store…”
  to move copies; bulk deletion, by selecting lines
  (with the number of copies to remove) or the lines displayed under a
  filter, the copies played by a deck staying in the collection;
- decks with VEKN legality, proxies, archiving, composition in tables with
  icons, import from VDB (pasted text, file or deck link) and export
  in VDB's `TEXT`, `TWD`, `JOL` and `LACKEY` formats;
- sharing a decklist through a public link, live or frozen, read without an account:
  revision by the address, duplication and comparison with one of one's decks;
- games and tournaments from the player's point of view (VP, GW, seat, ranking,
  single or multi-deck, one note per table row), played list frozen into
  numbered versions, statistics by deck, venue, month, table position and
  opponent;
- tournament report, generated from its games and notes, in
  versions, shared through a public link and printable as PDF;
- accounts: registration, sign in, sessions of 14 days without use and
  90 days at most, password change, listing and closing of
  sessions, full account export as JSON;
- PWA: app shell cached, offline entry in IndexedDB, operation
  queue replayed to `POST /sync` when the network returns, application
  update offered by a popup that shows the release notes and
  waits for queued entries to be synced;
- mobile and desktop UI (Nocturne design system).

The rest of v2 (taking cards from the collection when importing a VDB deck and
“Take from stock”, list of missing cards and assembly checklist, decks by
storage place and decklist suggestions, loans) is in
[docs/roadmap.md](docs/roadmap.md).

## Installation

Prerequisites: Python 3.14, [uv](https://docs.astral.sh/uv/) and Node.js
(20.19+ or 22.12+, required by Vite 8; 22 in CI, also tested on 24) installed
on the machine.

```powershell
.\scripts\run.ps1 install
```

```bash
./scripts/run.sh install
```

`scripts/run.ps1` (Windows) and `scripts/run.sh` (Linux/macOS/WSL) are the
single entry point of this repository's tooling, with one subcommand per
action: `install`, `test`, `crap`, `build`, `dev`, `preview` (detailed
below).

The `install` command installs the backend with `uv sync --extra dev` (creates
`backend/.venv` from `backend/uv.lock`, dev dependencies included:
pytest, httpx, ruff, coverage), and installs the frontend dependencies
(`npm ci` in `frontend/`). It can be rerun safely after pulling
changes that touch `pyproject.toml`, `uv.lock` or `package.json`.

The backend is managed by `uv` (not `pip`/`venv` by hand): `backend/uv.lock`
locks all resolved versions and is committed like
`package-lock.json` on the frontend side. Every Python command of the backend goes through
`uv run` (e.g. `uv run pytest`, `uv run ruff check .`) from `backend/`, so as to
run in the same locked environment as in CI.

A new database is prepared from `backend/` with
`uv run alembic upgrade head`, then `uv run python scripts/import_catalog.py`
to import the catalogue. Without `DATABASE_URL`, these commands target
`backend/vtes.db`. The API refuses to start against a database that is not at the
latest revision.

## Local development

The `dev` subcommand starts the backend and the frontend in parallel,
accessible both locally and from the Wi-Fi network (handy for trying
the application on a phone).

```powershell
.\scripts\run.ps1 dev
```

```bash
./scripts/run.sh dev
```

The backend listens on `http://localhost:8000` (and on the automatically detected
local network IP), the frontend on `http://localhost:5173`. The script
computes and exports `BACKEND_CORS_ORIGINS` on the fly so that the backend
accepts requests coming from these two origins. Ports can be customised through
`-BackendPort`/`-FrontendPort` (`run.ps1`) or the environment variables
`BACKEND_PORT`/`FRONTEND_PORT` (`run.sh`).

The dev server never shows the "new version" popup, for lack of a
service worker. `-UpdateNote` (`run.ps1`, which also accepts `--update-note`) or
`--update-note` (`run.sh`) opens a fake one once signed in, with the notes
of `frontend/dev/release-notes.fixture.json`:

```powershell
.\scripts\run.ps1 dev -UpdateNote
```

```bash
./scripts/run.sh dev --update-note
```

“Update” reloads the tab without a popup; a new tab reopens it. The
detail is in [docs/reference/deploiement.md](docs/reference/deploiement.md),
§ "Notes de release dans l'application".

The Vite dev server has no service worker: to check offline and
installation on a phone, the build is needed. The `preview` subcommand
redoes it, then starts the backend and `vite preview` (port 4173, `-PreviewPort` or
`PREVIEW_PORT`), with the same CORS and cookie settings as `dev`:

```powershell
.\scripts\run.ps1 preview            # -SkipBuild to serve the existing build
```

```bash
./scripts/run.sh preview             # --skip-build to serve the existing build
```

Both subcommands allow ports 5173 and 4173 on each host in CORS,
so that an `npm run preview` launched separately also works behind `dev`. The build
freezes `VITE_API_BASE_URL`: for a phone, `frontend/.env.local` must target the IP of the
machine on the network, and `preview` warns if it is not in it.

### First sign in

Every business route requires a session: at first launch, the application
displays a sign-in wall. Two cases, depending on the database used:

- **New database**: registration is open, the “Create an
  account” form of the sign-in wall is enough, and the account is usable at once.
  An account can also be created on the command line
  (`uv run python scripts/manage_accounts.py create`).
- **Database from before Lot 6**: once migrated, its data belong to the
  legacy account (`id = 1`), whose password is deliberately
  unusable until it has been claimed:

  ```bash
  uv run python scripts/manage_accounts.py claim-legacy --email <address> --username <name>
  ```

`manage_accounts.py` also manages passwords, roles and sessions;
the password is always typed at the keyboard, never passed as an argument.

### How the frontend reaches the backend

The project uses **direct calls to the backend's origin**, opened
through CORS (`BACKEND_CORS_ORIGINS`, see `backend/app/main.py`), rather than a
Vite proxy (`server.proxy`) that would make the API appear on the same origin as the
frontend. This is also the production layout: the PWA on
`gurchon.spigushe.com`, the API on `api-gurchon.spigushe.com`.

- `scripts/run.ps1 dev|preview` / `run.sh dev|preview` compute the list of
  allowed origins (localhost, 127.0.0.1, local Wi-Fi IP) for trials
  on a phone; this mechanism only makes sense if the front end calls the backend
  from another origin.
- The (static) frontend and the backend (FastAPI/uvicorn) stay decoupled and
  are each deployed on their own side.

The generated TS client (`frontend/src/api-client/client.ts`) therefore calls the
backend at the address given by `VITE_API_BASE_URL` (default
`http://localhost:8000`). It sends the session cookie
(`credentials: "include"`), and the backend answers with `allow_credentials` on the
closed list of origins. Practical consequence: opening the front end on
`localhost` and the API on `127.0.0.1` (or the reverse) breaks the session without a
message, the two names being distinct sites for the browser.

## Tests

```powershell
.\scripts\run.ps1 test
```

```bash
./scripts/run.sh test
```

The `test` subcommand runs, in the same order as the CI: the backend lint
(`uv run ruff check .`), the backend tests under coverage
(`uv run coverage run -m pytest`) followed by the CRAP score check, the
contract safeguard (`uv run python scripts/export_openapi.py --check`), the
frontend lint (`npm run lint`, ESLint), the type check of the tests
(`npm run typecheck:tests`), then the frontend tests (`npm run test:coverage`
followed by `npm run crap`, then `npm run test:e2e` and `npm run test:overflow`). Option `-SkipFrontendE2e` /
`--skip-frontend-e2e` to skip the slower Playwright tests, which
require the Playwright browsers installed locally
(`npx playwright install`).

On Windows, vitest is run from PowerShell, in a `C:\…` path:
from Git Bash, in `/c/…`, every test file fails.

The `crap` subcommand (`.\scripts\run.ps1 crap`, `./scripts/run.sh crap`)
only runs the unit tests of both layers under coverage and the
CRAP score check: cyclomatic complexity crossed with coverage,
function by function, threshold 30, compared with the baselines of
`docs/qa-baselines/crap/`. Counting rules and baseline policy
in `docs/reference/qa-crap.md`.

## Build and PWA installability validation

```powershell
.\scripts\run.ps1 build
```

```bash
./scripts/run.sh build
```

The `build` subcommand checks that the backend imports correctly, builds the frontend
(`npm run build`, produces `frontend/dist`), then validates the installability of the
build with `scripts/check-pwa-installability.mjs`:

- presence and JSON validity of `manifest.webmanifest` (fields `name`,
  `short_name`, `start_url`, `display`, `icons`);
- manifest icons actually present in the build and whose real PNG
  dimensions match the declared sizes, with at least
  one icon ≥ 192×192 and one ≥ 512×512 (thresholds used by Chrome/Android
  to offer installation);
- presence of a `maskable` icon (recommended, not blocking);
- presence of a generated service worker (`sw.js`);
- `index.html` does reference the manifest.

This script can also be pointed at a live deployment:

```bash
node scripts/check-pwa-installability.mjs --url https://gurchon.spigushe.com
```

In this mode, it also checks that the URL is served over HTTPS (except
`localhost`) and that the page, the manifest and the service worker are
accessible there.

**Factual reminder**: the "PWA" category of Lighthouse was removed in
v12; there is no longer any "PWA score" to obtain, and this project aims for
none. The validation above covers the real installability criteria,
not a score.

### Manual verification

The script does not replace a check in a real browser. The following remain
deliberately not automated, to be checked in the **Application** panel of
Chrome DevTools and by an installation on a phone, to be redone after a
change to the manifest, the service worker or the Dexie mirror:

- effective registration of the service worker at runtime (not only its
  presence on disk);
- real offline behaviour after a first load;
- appearance of the install prompt and the course of installation on a
  real device;
- actual content of `Storage` (Workbox cache, IndexedDB database of the signed-in
  account, `gurchon-hall-offline-u<id>`);
- an entry left queued before an update replays without loss afterwards.

Latest verifications: over HTTPS on production, on 2026-11-17 (v1.0.0)
then on 2026-11-20 (v1.1.0, with a queued entry replayed after the
update); this last check was redone on the phone at the go-lives
of 2026-11-22 (v1.2.0), 2026-11-26 (v1.2.1) and 2026-11-28 (v1.2.2).

The offline behaviour of the application (cut, entry, reload,
replay) is on the other hand covered by the Playwright tests against a real back end
(`frontend/tests/e2e-real/`).

## HTTPS

- **Outside `localhost`**: HTTPS is required for the service worker
  to register and for the PWA to be installable. It is a requirement of the
  browser, not a configuration option of the project. The `__Host-` session
  cookie requires it too, as do the clipboard (“Copy” in the
  VDB export) and `navigator.storage.persist()`.
- **In dev** (`localhost`/`127.0.0.1`): browsers treat `localhost`
  as a secure context even over HTTP, no local HTTPS configuration
  is needed. A Wi-Fi IP (e.g. `192.168.x.x`) is **not** treated
  like `localhost`: on a phone over `http://` through the local IP, no
  service worker, no installation, and “Copy” falls back to
  selecting the text. This is not a configuration bug.
- **In production**: Let's Encrypt certificates set up by the deployment
  playbook (see below).

## Environment variables

The backend reads its options directly from the process environment
(`os.getenv`, no `.env` file loaded automatically).
`backend/.env.example` documents each variable with its default value and
its use; to use it, export the wanted variable before running a
command (`export X=...` in bash, `$env:X = "..."` in PowerShell). Summary:

- `DATABASE_URL`: SQLAlchemy URL of the database (default `backend/vtes.db`).
- `SCHEMA_REVISION_CHECK` (default true): the API refuses to start against a
  database that is not at the latest Alembic revision; `false` reduces the stop to
  a warning, reserved for tests.
- `BACKEND_CORS_ORIGINS`: allowed origins, separated by commas (see
  above).
- `SESSION_COOKIE_SECURE` (default true): `Secure` attribute of the session
  cookie. Chrome and Firefox accept a `Secure` cookie on
  `http://localhost` (verified on 2026-10-28). If a sign in seems to succeed
  but a following call still returns 401, setting it to `false` in
  local development is the first reflex. Keep the default value in
  production.
- `SESSION_IDLE_DAYS`, `SESSION_MAX_DAYS` (Lot 12, defaults 14 and 90): a
  session expires after that many days without use, and at the latest that many days
  after sign in. The API refuses to start if the first exceeds the
  second.
- `ARGON2_MEMORY_COST_KIB`, `ARGON2_TIME_COST`, `ARGON2_PARALLELISM` (defaults
  65536 / 3 / 4): costs of the Argon2id password hashing. The CI
  lowers them (see below); local development and production keep
  the defaults.
- `LOGIN_RATE_LIMIT`, `SIGNUP_RATE_LIMIT`, `PASSWORD_CHANGE_RATE_LIMIT`
  (default `5/minute` each) and `VDB_RATE_LIMIT` (default `20/minute`): rate
  allowed for `POST /connexion`, `POST /inscription`,
  `POST /moi/mot-de-passe` and `GET /vdb/decks/{id}`, per IP address, in
  process memory (`slowapi`).
- `LOG_LEVEL` (default `INFO`) and `LOG_FORMAT` (`json` by default, or `text`):
  API logs on standard output, one line per request
  (`http.request`) and one per `/sync` batch (`sync.batch`), without request
  body, IP address or password.
- `VDB_STUB_DIR`: never in production. Makes `GET /vdb/decks/{id}` read a
  directory of responses instead of reaching vdb.im (e2e tests,
  `scripts/vdb_stub.py`).

In production, the systemd unit also sets `FORWARDED_ALLOW_IPS=127.0.0.1`
(uvicorn takes the client address from the `X-Forwarded-For` set by nginx) and
`UVICORN_ACCESS_LOG=false` (uvicorn's access logs would duplicate
`http.request`).

## Continuous integration

`.github/workflows/ci.yml` defines four jobs, on push to `main` and on
each PR:

- **docs**: `node scripts/check-docs-links.mjs`, which fails if a relative link
  in a Markdown file or a `docs/…` path cited somewhere in the repository
  leads nowhere (no installation, Node only);
- **backend**: `astral-sh/setup-uv` (with cache), `uv sync --extra dev`,
  `uv run ruff check .`, `uv run coverage run -m pytest` then the CRAP score
  (`scripts/crap_report.py`), then
  `uv run python scripts/export_openapi.py --check` as a separate step
  (explicit contract-first safeguard, even though a pytest test already
  covers it);
- **frontend**: `npm ci`, `npm run lint` (ESLint), `npm run typecheck:tests`,
  build, PWA installability validation, then `vitest` tests under coverage,
  CRAP score (`npm run crap`) and `test:e2e` (Playwright, including the projects that
  run against a real back end on a throwaway database, hence the installation of the
  backend in this job too);
- **style** (« Style et débordement », in parallel with the others): Stylelint,
  Prettier on the CSS and the overflow check (`npm run test:overflow`,
  390, 320 and 1440 px); on a PR that touches a
  `frontend/src/**/*.css` sheet, the before/after image comparison
  (`npm run test:visual`), which reports the differences in the job summary without
  failing it.

Dependabot (`.github/dependabot.yml`) follows the dependencies through the native
`uv` ecosystem (not `pip`) for `backend/uv.lock`, the `npm` ecosystem for
`frontend/package-lock.json`, and the `github-actions` ecosystem for the
workflows.

**Reduced Argon2 costs in CI**: `.github/workflows/ci.yml` sets
`ARGON2_MEMORY_COST_KIB=8192` and `ARGON2_TIME_COST=1` at workflow level
(therefore for all jobs, including the real back end started by the e2e tests). Almost
all tests go through an Argon2 hash, and at full cost the pytest suite
took several minutes longer. The chosen values stay above a
derisory minimum, so that the mechanism is really exercised; local
development and production keep the defaults.

## Deployment

The Ansible playbook `ops/gurchon_hall.yml` puts the application online on a
VPS: the PWA on `gurchon.spigushe.com`, the API on `api-gurchon.spigushe.com`,
and a staging on the same names suffixed with `-staging`. The `ops/` directory is
self-contained (roles, inventory, required collection); only the GitHub token,
ignored by git, has to be provided.

- **Production**: the latest full GitHub release (a pre-release is
  ignored), front end and API together.
- **Staging**: the `main` branch (`-e deploy_env=staging`).
- **At each run**: backup of the SQLite database, Alembic migration,
  krcg catalogue import, then restart of the API. In production, the notes
  of the deployed release are written into the build for the "new
  version" popup. The JS chunks of previous builds stay served for 90 days,
  so that a page left on the old version updates without a blank
  page.
- **Backups**: one before each deployment and one each night, kept
  fourteen days on the VPS; `ops/fetch_backups.sh` copies them to the workstation,
  into `ops/sauvegardes/` (ignored by git).

Commands, order of a first go-live, logs, restoring a
backup and rollback: [docs/reference/deploiement.md](docs/reference/deploiement.md).

## Offline layer

The offline layer (`vite-plugin-pwa`/Workbox config in
`frontend/vite.config.ts`, package `frontend/src/offline/`: service worker
registration, Dexie database, queue and replay engine) separates a generic
core (`core/`, `react/`), which knows nothing about VtES, from the domain
adapter (`vtes/`). Its API, what it guarantees, multi-account, the
versioning of the IndexedDB schema and the service worker are described in
`frontend/src/offline/README.md`.
