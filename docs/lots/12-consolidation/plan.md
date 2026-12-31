# Lot 12, Consolidation (v1.1): implementation plan

> Status: closed on 2026-11-21, v1.1.0 in production since 2026-11-20
> Lot: 12, Consolidation (v1.1)
> See also: [handoff/LOT12.md](handoff/LOT12.md)

Status: **proposed on 2026-11-17, P1 to P10 settled and Claude Design brief
written on 2026-11-18, D0 closed on 2026-11-18; A1, B1, B2, B3, B4, D4 and C1
delivered on 2026-11-18, D1, D5, D2 and D3 on 2026-11-19, E on 2026-11-20**
(cf. “Delivered at A1” to “Delivered at E”); A0 HTTPS readings made on 2026-11-20;
F done on 2026-11-20, v1.1.0 in production, renewal of a session read
on 2026-11-21; **lot closed on 2026-11-21** (cf. “Progress on F”).
Written on the
branch `lot12-consolidation`, opened from `main` at `e9dd7bf` (v1.0.0 in
production, v2 roadmap settled). Decisions A1 to A10 are
design decisions that the layer agents will take up or amend
in this file. The form follows `docs/lots/09-import-vdb/plan.md`.

## Scope

The roadmap (`docs/roadmap.md`, point 14, and
its v2 decisions) gives Lot 12 one object: what an
application in production lacks, **without new business features**. It
does:

- the release work left pending on 2026-11-17: tag and release
  realigned by v1.1.0 (P7), clipboard copy and `persist()` read over HTTPS,
  backups copied off the VPS;
- three things the account cannot do by itself today: change its
  password, see and close its sessions, export all its data;
- sessions that last as long as they are used, instead of a fixed 14 days:
  14 days without use, 90 days at most after sign-in (P10, settled);
- minimal observability: structured API logs, `/sync` refusals
  counted by reason;
- the service worker in `prompt` mode, with an update that waits for an
  empty queue;
- four debts: sorts on `fold_text`, “catalogue
  loading” state at first sign-in, `?` shortcut legend,
  attribution of the vitest flakiness if it comes back;
- Synchronisation leaves the navigation (top bar tab, highlight
  in the mobile tab bar, link in the Workshop alert) for the Account screen,
  at both widths (A11, requested by the user on 2026-11-18, without a
  handoff).

What the lot does not do:

- nothing in the collection, decks, games or statistics changes
  behaviour; no new `/sync` operation type;
- neither password reset by e-mail (the server sends no
  mail), nor account deletion, nor change of address or name;
- no import of an account export: the file serves as a readable backup,
  not as an exchange format;
- no metrics exposed by a route, no Prometheus, no dashboard;
- no per-account `/sync` lock, no optimistic guard, no Background Sync (still
  in the idea backlog of `docs/roadmap.md`);
- the public link, the other export formats and set art, which
  are in Lot 13.

§1 of CLAUDE.md, which the roadmap proposal still placed
in this lot, was rewritten on 2026-11-17 with the roadmap: nothing to
redo. Likewise, `docs/reference/deploiement.md` already documents `--tags backend` and
`--tags frontend` instead of `--tags deploy`.

### Starting state read on 2026-11-17

Production: v1.0.0 served since 2026-11-17 on `gurchon.spigushe.com`.
The `v1.0.0` tag points to `5038fb3`, four commits before `main` (domain fix
in `ops/` and the doc, roles brought back in, roadmap). The application
code did not change between the two: only `ops/`, `docs/`,
CLAUDE.md and one statistics test move. `package.json` and `pyproject.toml`
are at `1.0.0`. Open issues: #48 and #49, which belong to Lots 14 and 15.

Accounts (`backend/app/models/account.py`, `app/services/auth.py`):

- `auth_session` has only `id`, `user_id`, `token_hash`, `created_at` and
  `expires_at`. No trace of the device, no last-use
  date. Lot 6 wanted an authenticated request to write nothing
  (D1 of `docs/lots/06-comptes/plan.md`);
- `set_password` changes the hash and deletes **all** the sessions of the
  account in one transaction; only `manage_accounts.py set-password`
  calls it;
- `revoke_all_sessions` exists, called by `revoke-sessions`;
- on the client side, there is no account screen: `features/auth/` holds
  sign-in, registration, the reconnect banner and `AccountMenu`, from which
  sign out starts. Routes under `/moi` are already outside the service worker
  (`API_ROUTE_PREFIXES`).

Observability: a single `logging.getLogger` in all of `backend/app`
(`db/schema_check.py`). uvicorn runs under systemd with its default
access logs, which go to journald. The `sync_operation` journal
already keeps, per operation, `status` (`applied`, `replayed`, `rejected`),
`error_code` (five reasons, `SyncErrorCode`), `operation_type`, `user_id` and
`processed_at`: counting refusals by reason is a read of this journal,
without storing anything more.

Service worker (`frontend/vite.config.ts`,
`src/offline/registerServiceWorker.ts`): `registerType: "autoUpdate"`,
manual registration, check for an update every hour,
`onNeedRefresh` only logs. The module comment already describes
the switch to `prompt`.

Sorts:

- on the API side, `ORDER BY Card.name` (cards, `services/catalog.py`, and stock,
  `services/stock.py`) and `ORDER BY Deck.name` (`services/decks.py`) follow
  SQLite's binary collation; players and venues have sorted by
  `fold_text` since Lot 7;
- on the mirror side, `reads.ts` compares raw strings (`compare`, line 87)
  for stock, decks, venues, tournaments and sets; only
  a card's decks (line 266) go through `foldText`.

Backups: role `gurchon_sqlite_backup`, one copy before each
deployment and one every night at 03:30 UTC, erased after fourteen days,
all on the VPS (`~/backups/gurchon-hall/`).

Starting figures: 2848 backend tests (2 `xfail`), 1569 vitest tests over 89
files, 90 Playwright e2e, 611 distinct `data-testid`, CRAP references
empty on both sides, 52 operations on 32 paths in the contract, 28 tables,
fourteen revisions (head `5f2b8e9d0c41`).

## Proposals to be settled by the user (A0)

Each point carries a recommendation, first.

**Settled on 2026-11-18**:

| Point | Decision |
| --- | --- |
| P1 | recommendation: device and last use, revision R15 |
| P2 | recommendation: other sessions closed, current one kept |
| P3 | recommendation: export built by the server, `GET /moi/export` |
| P4 | recommendation: JSON logs and `scripts/sync_report.py` |
| P5 | recommendation: the update waits for pending operations, warns for refused ones |
| P6 | recommendation: backups pulled from the workstation by `ops/fetch_backups.ps1` and `.sh`; at D3 (2026-11-19), `.sh` alone, run in WSL, to `ops/sauvegardes/` ignored by git |
| P7 | **option 2**: no v1.0.1, v1.1.0 realigns tag and release |
| P8 | recommendation: `?` lists the shortcuts of the current screen, on desktop, and a “Shortcuts” link in the account menu |
| P9 | **option 2**: a Claude Design handoff |
| P10 | option 1 with other durations: 14 days without use, 90 days at most |

The detail of P7 and P9 is under each of the two points.

### P1. What does the session list show?

`auth_session` does not know where a session comes from. Three levels:

1. Recommended: the device, noted at sign-in, and last
   use to the day. A revision R15 adds `user_agent` (raw
   text, cut at 256 characters, nullable), written at session
   creation, and `last_used_at`, which the P10 renewal writes at most once
   a day: P10 being adopted, this date costs nothing more. The
   client derives a readable label from the `User-Agent` (“Chrome on Android”)
   through a pure function. Sessions opened before the lot show
   “unknown device”. No IP address: it would hardly help to
   recognise a device and would be one more piece of personal data to
   keep.
2. The device alone, without last use (if P10 is not adopted, an
   authenticated request goes on writing nothing).
3. Without revision: opening date, expiry and “this device”. Enough to
   close everything, but not to recognise the lost phone among three
   sessions.

### P2. Does changing your password close the other sessions?

1. Recommended: all the others, not the current one. You stay signed in
   on the device where you just changed the password, the others
   will have to sign in again (their queue waits without harm, Lot 6). That is
   the usual practice, and the most frequent reason to change a password
   is to cut off another device.
2. All of them, including the current one, like `set-password`: immediate
   re-sign-in, with no real security gain.
3. None: leaves open the session one precisely wanted to close.

The current password is required, and the route is rate-limited like
sign-in.

### P3. Where is the account export built?

1. **Recommended: by the server** (`GET /moi/export`, online only).
   The database is authoritative: it has the deleted decks and their frozen list, all
   the played versions, the complete tournaments and games, which the mirror
   does not always have. The file states at the top the date and the revision of the
   database. An entry still queued is not in it, and the screen says so when the
   queue is not empty.
2. By the client, from the mirror: works offline and includes what is
   queued, but the mirror does not keep deleted decks and may be
   incomplete.

Proposed content: the account (`email`, `username`, `role`, `created_at`, without
hash or session), the collection, the decks (archived and deleted
included) with their lines, the played versions, the players, the venues, the
tournaments and the games with their tables. Each card carries its
`vekn_id` and its name, the set its abbreviation, so that the file can be
read without the database. The `sync_operation` journal does not go in it (technical,
bulky, of no value to the user).

### P4. What does “minimal observability” mean?

1. Recommended: JSON logs and a script that reads the journal.
   The API writes one JSON line per request on standard output, picked up by
   journald (method, path template and not the raw path, status, duration,
   account identifier if there is a session) and one line per `/sync` batch
   (size, outcomes, refusals by code and by operation type). Never a body,
   an address, a password or a token. A script
   `scripts/sync_report.py` counts refusals by reason over a period by
   reading `sync_operation`, read-only, on the VPS or on a copy.
2. The same, plus an admin route (`GET /admin/stats`,
   role `admin`): a screen to build, one more route to protect, for a
   single reader who already has SSH access.
3. An external collector (Sentry or equivalent): a third-party service, an
   account, data leaving the VPS.

### P5. What does the “new version” banner do when the queue is not empty?

`prompt` mode leaves the new version waiting until the
user takes it. Lots 14 and later will change Dexie and the shape
of `/sync` operations: a new version taken with pending
operations must know how to replay the old shape, which the lots already
require of themselves, but better not to depend on it without reason.

1. Recommended: wait for pending operations, warn for
   refused ones. As long as an operation waits for its replay, the banner says
   “New version ready. It will be installed once your N entries are
   synchronised”, without a button, with a link to Synchronisation (link
   removed on 2026-11-18, A11); as soon as
   the queue is empty, it offers “Update”. A refused operation does not
   block (it can stay for weeks): the banner flags it and
   lets go ahead. “Later” hides the banner until the next
   start.
2. Warn only: the banner says how many operations are waiting and
   lets you update. Simpler, but relies entirely on the
   compatibility of queues.
3. Block as long as the queue contains anything, refusals included: a
   forgotten refused operation would prevent any update.

### P6. Backups off the VPS: to where?

The choice depends on what the user has at hand; I cannot
settle it.

1. Recommended to start with: pulled from the workstation. A script
   `ops/fetch_backups.ps1` (and `.sh`) copies by `scp` the VPS copies
   missing from the workstation, to be run by hand or by the Windows task
   scheduler. Nothing to open on the server side, no extra secret on the VPS. The
   workstation becomes the second copy; if it is in OneDrive, a third
   follows.
2. Pushed by the VPS to object storage (rclone to a bucket):
   automatic, but an account and a key to keep on the server.
3. Pushed to another machine of the user's, if they have one that
   stays on.

### P7. Should v1.0.1 be cut before starting?

1. **Recommended: yes, on `main` as it is**, before any code of the lot:
   versions moved to `1.0.1` in `package.json` and `pyproject.toml`, tag,
   full release (not a pre-release, Lot 11), then redeployment of
   production with `gurchon_release_tag=v1.0.1`. The release then reflects the
   repository, and the first run of the playbook on an “ordinary” release is
   checked before the lot brings a migration to it. v1.1.0 is cut at
   the end of the lot.
2. Skip v1.0.1 and realign directly with v1.1.0.

**Settled on 2026-11-18: option 2.** Step A0' disappears. Production
stays on v1.0.0 until F, and the `v1.0.0` tag goes on pointing to `5038fb3`.
No application code separates that commit from `main`, so this has no
effect on the service. Consequence at F: v1.1.0 will be both the first
run of the playbook on an ordinary release since going live and the
first deployment carrying a migration (R15). So as not to discover everything
in production, staging, on `main`, first deploys the complete lot
(migration and catalogue import included), and R15 is tried on a copy
of the served database. v1.1.0 is published as a **full release**: a
pre-release is ignored by `GET /releases/latest` (Lot 11). The versions of
`package.json` and `pyproject.toml` go directly from `1.0.0` to `1.1.0`.

### P8. Shortcut legend: what scope?

1. **Recommended: `?` opens a sheet that lists the shortcuts of the current
   screen**, on desktop only (mobile has no keyboard, verdict of
   Lot 5c), with a discreet “Shortcuts” link in the account menu to
   find it without knowing `?`.
2. A fixed help page that lists all the application's shortcuts:
   simpler to write, but to be kept up to date by hand.

### P9. Design

1. **Recommended: no handoff**, as in Lot 9. The screens are built with
   the existing components (sheets, lists, reconnect banner) and are
   approved on screenshots at 390 and 1440 px.
2. A Claude Design handoff for the Account screen.

**Settled on 2026-11-18: option 2, a handoff**, on the pattern of Lots 7 and
8 and of the Search lot. The brief is written at A0
(`docs/lots/12-consolidation/handoff/brief-claude-design.md`). The user passes
it to Claude Design, then adds the handoff received to
`docs/design/` (`LOT12.md` and its prototypes): this is step D0. The
brief covers the Account screen, core of the handoff, and the three other new
interface elements of the lot: the update banner (P5), the shortcut
legend (P8) and the “catalogue being written” state (A8), on mobile and
desktop. D1 and D2 wait for the handoff. A1 to C1 do not depend on it and
progress in the meantime. The brief follows decisions P1 to P10, and any
decision that departs from it before it is sent must be carried over into it.

#### Handoff received (first delivery, 2026-11-18)

The archive `gurchon-hall-handoff-lot12.zip`, added on 2026-11-18, is the package
given to Claude Design. It **does not yet contain any mock-up** of the lot:
no `LOT12.md`, no new `.dc.html` prototype, no screenshot. Its
`design-handoff/` folder is that of the repository at commit `0ed427a`, with one
difference. Two contributions, added to the repository:

- **The brief gains a “Requested fixes” section**
  (`docs/lots/12-consolidation/handoff/brief-claude-design.md`): two defects of
  `frontend/src/index.css`, noted while extracting the design system,
  predating the lot. The mock-ups will draw them fixed; the code is
  fixed at step D4 (below).
- **The design system extracted from the code** (artefact “Nocturne — Gurchon Hall”),
  added to `docs/design/nocturne/` next to the `styles.css` of Lot 5,
  the original guide becoming `readme-lot5.md` there: tokens, guide, static previews of
  sixteen components, and `lot12.md`, which says for each screen of the brief which
  component or class already exists (no new token planned, nor
  “danger” colour, nor success green). The last two rules of
  `components/bundle.css` are the fixes, absent from the code.

This first delivery did not close D0: D1 and D2 were waiting for the mock-ups, which
the second delivery brings (below). D4 does not depend on them.

#### Handoff received (second delivery, 2026-11-18): the mock-ups

The archive `gurchon-hall-lot12.zip` brings what the first delivery lacked,
added to `docs/design/`: `LOT12.md`, `Gurchon Hall Compte.dc.html`
(mobile, 1b-59 to 1b-78) and `Gurchon Hall Compte Bureau.dc.html` (desktop, d35 to
d49), their 35 screenshots in `screenshots/`, and the scripts that generate the
prototypes in `sources/lot12/`. The rest of the archive (brief, design system,
`nocturne/styles.css`, `TabBar.dc.html`, `support.js`, plan) is identical to
what the repository already contains. **D0 is closed**: D1 and D2 can start as soon as
the deviations below are settled.

Designer's choices, on the three points the brief left open,
**all three approved by the user on 2026-11-18**:

- closing **one** session happens without confirmation (the row disappears, a
  feedback line says so); only “Close all other sessions”
  confirms, as `.confirm-row`;
- the Account screen on desktop holds in **two columns**: account, password,
  data, sign out and versions on the left (400 px), sessions as a table on the
  right;
- on mobile, a session holds in three short lines (signed in on, used,
  expires on).

**Deviations from the brief** (section “Deviations from the brief” of `LOT12.md`), **1 and 2
adopted by the user on 2026-11-18**:

1. **On mobile, “Sign out” leaves the top bar** for the Account
   screen: at 390 px, the name, sign out and “Offline” do not fit
   on one line. The bar keeps the brand, the name (entry to Account) and
   the network state. The brief said the menu kept sign out.
2. **On desktop, the account menu moves up into the top bar**: “Online”,
   then `lea-v ▾`, which opens a menu Account · Shortcuts `?` · Sign
   out (d36); the `.shell-bar` disappears on desktop. Today
   `AccountMenu` and the network state fall into a bar under the top
   bar.
3. **Desktop demonstration data**: the current session there is
   the computer, to illustrate the lost phone. No effect on the code;
   nothing to settle, just to take note of.

**Relation with A11**, decided after the brief was sent: the mock-ups keep
the Synchronisation tab in the top bar (d35 to d49) and have no
“Synchronisation” row in the Account screen. D5 departs from them as A11
provides: the row goes in the left column on desktop, before “My
data”. The “new version” banner loses its
“Synchronisation →” action (1b-73 and its desktop equivalent), the user's
decision on 2026-11-18 (A11). Deviation 2 being adopted, the `lea-v ▾` menu
has no Synchronisation entry: Account stands in for it.

The “Fixes” section of `LOT12.md` takes up the two defects of the brief
without adding anything: D4 unchanged.

The two defects, reread in `index.css` on 2026-11-18:

1. **`.underline-field` keeps the browser's border** on three sides: the
   rule (l. 1069) only sets `border-bottom`, and nothing resets the
   border of `input` and `select` (only `textarea.underline-field` sets its
   own). Visible on `docs/qa-baselines/lot9-mobile-390x844/02-nouveau-deck.png`,
   “Deck name” field. The rules that deliberately frame the field on
   desktop (`.sheet .underline-field:not(textarea)`,
   `.deck-builder-picker …`, `.sync-correction …`) must not move.
2. `.btn-ghost` and `.chip-action--text` on a `<button>` keep the browser's background or
   border. `.btn-ghost` alone resets neither one nor
   the other: affected, “Sign in again →” of `ReconnectBanner` and
   “Clear filters” of `BilanFilters`, both a `<button class="btn-ghost">`
   without `.btn` (a `btn btn-ghost`, as in `DeckDetailPage`, inherits the
   reset of `.btn`). `.chip-action` already sets `background: transparent`
   but no border: “Discard” of `RejectedOperations` therefore only keeps
   the border. The brief gives it as read from the CSS, not seen
   on screen: reading the code confirms it, a screenshot before fixing
   remains to be taken. The actions of the D2 “new version” banner will be
   `<button class="btn-ghost">` elements and depend on it.

### P10. Session persistence (added on 2026-11-17)

**Settled on 2026-11-18: option 1, with other durations than those
proposed.** The cookie remains the transport. A session expires after
**14 days without use**, extended at each use (at most once a
day), and at the latest **90 days after sign-in** (“3 months maximum”).
These are the default values of `SESSION_IDLE_DAYS` and `SESSION_MAX_DAYS`.
In practice, a phone used at least every fortnight only asks for
the password again once a quarter; a lost phone closes its
session by itself after two weeks. The rest of this section keeps the
proposal as it was made (30 and 180 days).

Requested by the user after the plan was written. Today, the cookie
is already persistent (it carries a `Max-Age` and survives closing the
browser), but the session dies **14 days after sign-in**, even on
a phone used every day (D1 of Lot 6, “never pushed back”). On
an installed PWA, that means retyping your password every two
weeks, sometimes at the club, without a reliable network to do it.

**The transport remains the cookie.** It is the right tool for this case, and nothing
in the request pushes to change it:

- `HttpOnly`: no script of the page reads the token. A token kept in
  `localStorage` or IndexedDB and sent in `Authorization` would be readable by
  any XSS flaw, and would moreover have to survive the purge of the local database
  at sign out;
- the browser sends it by itself, including from the sync engine: nothing to
  change in the transport or in the queue;
- an access and refresh JWT pair was ruled out in Lot 6 (P3):
  revoking requires a blacklist, and the session list of P1 would
  no longer have anything reliable to show.

What changes is the duration. Three ways:

1. Recommended: a sliding expiry, capped. A session expires
   after **30 days without use**, and at the latest **180 days after
   sign-in**. Any authenticated request renews it, **at most once
   a day**: the server pushes back `expires_at`, notes `last_used_at` (P1) and
   sets the cookie again with the new remaining duration. A phone used
   every week only signs in again once every six months; a
   lost, unused phone closes its session on its own after a
   month, and the P1 screen lets it be closed at once. Both durations
   are set by environment variable (`SESSION_IDLE_DAYS`,
   `SESSION_MAX_DAYS`).
2. A longer fixed duration (90 days, without renewal): no new
   code apart from a constant, a request still writes nothing; but a
   stolen cookie is worth 90 days whatever happens, and the forced sign out
   still comes, just more rarely.
3. A “Stay signed in” checkbox at sign-in, which chooses between a fixed 14
   days and option 1: useful on a shared workstation, superfluous for a PWA
   installed on one's own phone. Can be added later without breaking
   anything.

Option 1 amends two Lot 6 decisions, to be carried over into `docs/lots/06-comptes/decisions.md`:
the session no longer has a fixed expiry, and an authenticated request may
write, once a day and per session at most (A10).

## Design decisions

### A1. Contract: five operations under `/moi`

All require a session, all are online only (like
sign-in: a password is not checked offline), none goes
through `/sync`. `/moi` is already in `API_ROUTE_PREFIXES`.

| Route | Role |
| --- | --- |
| `POST /moi/mot-de-passe` (`changePassword`) | `current_password`, `new_password` (same rules as registration); 204; rehashes, closes the other sessions (P2) in one transaction; **422** “Current password incorrect.”, never 401; 429 + `Retry-After` |
| `GET /moi/sessions` (`listSessions`) | unexpired sessions of the account: `id`, `created_at`, `last_used_at`, `expires_at`, `user_agent` (P1), `current`; the current one first then by last use, newest first |
| `DELETE /moi/sessions/{id}` (`revokeSession`) | 204; 404 for a session of another account or unknown, same message; **409 for the current session** |
| `DELETE /moi/sessions` (`revokeOtherSessions`) | 204; closes all sessions except the current one |
| `GET /moi/export` (`exportAccount`) | JSON (P3), `Content-Disposition: attachment; filename="gurchon-hall-<username>-<date>.json"`, `Cache-Control: private, no-store` like any authenticated response |

Two choices to explain:

- Never 401 for a wrong current password. The client reads a 401
  as a lost session: the sync engine pauses and the reconnect
  banner is displayed (Lot 6). A 422 stays in the form.
- Closing the current session goes through sign out. It alone purges
  the account's IndexedDB database, after warning of queued operations
  (D3 of Lot 6). Letting it be closed by `DELETE /moi/sessions/{id}` would open
  a second path that would forget the purge.

The contract goes to 57 operations on 36 paths (35 written here at first, an
error in the count: `/moi/mot-de-passe`, `/moi/sessions`,
`/moi/sessions/{session_id}` and `/moi/export` make four paths); the
authorisation matrix (`test_lot6_authorization_matrix.py`) receives them
all.

### A2. Revision R15: `auth_session.user_agent` and `last_used_at` (P1, P10)

Two nullable `ADD COLUMN`, on the pattern of R12 and R14: no table
recreation, no conversion. `user_agent` (`VARCHAR(256)`) is written at
`create_session`, from the `User-Agent` header of `POST /connexion` and
`POST /inscription`, cut and stripped of control characters.
`last_used_at` (`UtcDateTime`) is written by the renewal (A10); NULL is
read as `created_at`, which avoids converting existing sessions.
Upgrade and downgrade can be rendered offline; the downgrade removes the columns
without a guard (the information rebuilds itself with use). The CHECK
`expires_after_creation` still holds: a pushed-back expiry remains
later than creation. This is the **first migration
applied to the production database**: the deployment backs it up before
migrating (Lot 11), and a trial on a copy of the served database, compared by
`scripts/compare_db.py`, precedes going to production.

### A3. Account service

`set_password` keeps its behaviour (all sessions), used by the
script. A neighbouring function, `change_password(db, account, current, new,
keep_session_id)`, checks the current one by `verify_password`, rehashes and
deletes the account's sessions other than `keep_session_id`, in one
transaction. `current_session` is already resolved by the session dependency;
it gives the identifier to keep and to mark `current`.

### A4. Export

`services/account_export.py`, one function per domain, each a read
per account (`user_id` mandatory, without a default value, like stock
accounting). Pydantic schema `AccountExport` with
`format_version: 1`, `exported_at`, `schema_revision`. No pagination: a
real account fits in a few hundred KB. A test checks that no
data of a second account gets into it and that every private table is
represented in it, so that a table added in Lot 14 is not silently
forgotten.

### A5. Logs

A pure ASGI middleware (not `BaseHTTPMiddleware`, so as not to add a
layer that relays the body, cf. the compression of the Search lot) measures each
request and writes a JSON line via `logging` to standard output. The
path template comes from the resolved route (`/decks/{deck_id}`), never from
the raw URL: no identifier and no `q` query in the logs. The
uvicorn access logs are turned off so as not to double each line
(`--no-access-log` in the unit, or a `log_config` setting). The `/sync`
service logs one summary per batch after the `COMMIT`. Format and fields
frozen by tests, level adjustable by `LOG_LEVEL`. In development, a
readable output rather than JSON (`LOG_FORMAT=text`).

### A6. Service worker in `prompt` mode

`registerType: "prompt"`; `registerServiceWorker` returns an
`applyUpdate` function and publishes an `updateReady` state. A generic hook in
`offline/react/` (`useAppUpdate`) crosses it with the queue state
(`pending`, `rejected`) for P5. `applyUpdate` sends `SKIP_WAITING` then
reloads the page. The hourly check remains.

Transition to know: devices running v1.0 have a service
worker in `autoUpdate`. They will install v1.1 on their own, one last
time; `prompt` mode applies from the following update on. Nothing to
do, but the update e2e must start from a build in `prompt`.

### A7. Folded sorts, one rule on both sides

Order: folded name (`fold_text` / `foldText`), then raw name, then the keys
already in place (group, identifier, language, set, discriminator). The raw
name separates two names that differ only by case or an accent, for
a stable order. On the API side: cards, stock, decks (bundles and sets
keep their own keys). On the mirror side: a `compareFolded` function in
`reads.ts` replaces `compare` on names. A shared case table
(`backend/tests/fixtures/folded_sort_cases.json`) freezes the expected order
(“Élan” between “Dame” and “Zoé”, “abbot” next to “Abbot”) and serves
both suites. Performance: 4212 cards sorted by a Python function
registered in SQLite, to be measured on `GET /cartes` (page of 200) before and
after; the index `ix_card_name_group_code_advanced` was already not serving the
sort.

### A8. Catalogue being loaded

The mirror knows whether the catalogue is empty, incomplete or complete (Search lot).
One more state, “being written”, published by `refreshCatalog` during
its transaction, lets the deck list and the preview display
“Catalogue loading” instead of “0 / 0” and “Outside
local catalogue”. Front end only.

### A9. What does not change

No `/sync` operation type, no Dexie version, no VtES rule, no
change of shape of existing operations: a queue written by v1.0
is replayed as is on v1.1. The cookie's name and attributes
(`__Host-gurchon_session`, `HttpOnly`, `Secure`, `SameSite=Lax`) and the
rate limiting keep their settings; only the duration changes (P10, A10).

### A10. Session renewal (P10)

`SESSION_IDLE` is 14 days and `SESSION_MAX` 90 days by default, read from
`SESSION_IDLE_DAYS` and `SESSION_MAX_DAYS`; the `SESSION_LIFETIME` constant
of `models/account.py` (14 days) becomes the initial duration of a session,
equal to `SESSION_IDLE`. A setting where `SESSION_IDLE` exceeds `SESSION_MAX`
makes startup refuse, like a database that is behind.

In `current_session` (`routers/common.py`), which already receives the `Response` of
the route to set `Cache-Control` on it. After resolution, if the last
noted use (`last_used_at`, or `created_at`) is at least
24 hours old, the `renew_session` service sets:

- `last_used_at = now`;
- `expires_at = min(now + SESSION_IDLE, created_at + SESSION_MAX)`;

then the dependency sets the cookie again through `set_session_cookie`, which already computes
`Max-Age` on the **remaining** duration. The token does not change: a rotation
would complicate two open tabs and a queue replayed at the moment of
renewal, for a small gain with an `HttpOnly` cookie.

Three rules around this write:

- It never makes the request fail. A short separate transaction,
  before the body of the route; if SQLite refuses the lock (a `/sync` batch
  of another account holds it), the renewal is skipped without error and
  will be retried at the next request. The lock waiting time is
  lowered for this write, so that a read does not wait 5 s.
- It does not go through the `/sync` lock. The dependency is resolved
  before the route takes `serialized_writes`: the renewal is
  committed before the `BEGIN IMMEDIATE` of the batch, not inside it.
- An existing session benefits from it. At going to production, a
  v1.0 session has `last_used_at` at NULL: its first request renews it, its
  expiry moves to 14 days from then and its limit to 90 days from its creation.

Extra writes: at most one per session and per day, that is a few
a day for real usage. Offline, nothing changes: a session expired
during an absence of more than 14 days gives the reconnect banner, and the
queue waits (Lot 6).

### A11. Synchronisation: from the navigation to the Account screen

Requested by the user on 2026-11-18, **to be done in the lot without a handoff**:
the brief is not modified, and if the D0 mock-ups still show
the tab in the top bar or the link of the Workshop alert, D5 departs
from them and records it. The Account screen becomes **the** way into
Synchronisation, at both widths.

Today, the Synchronisation screen (`#/synchronisation`) is reached:

- on desktop, by a fifth tab of the top bar (`topnav-sync`, chord
  `G S`) and by the `topbar__alert` alert when there is a problem;
- on mobile, by the link of the Workshop alert (`sync-alert-link`,
  “Fix now →” or “See synchronisation →”, brought by
  Lot 5c); the tab bar has no Synchronisation tab, but its
  Workshop tab is highlighted on `#/synchronisation` (`active.home || active.sync`),
  as if the screen were part of it.

What changes:

- **Top bar**: the `sync` entry leaves `TOP_NAV_ITEMS`; four tabs
  remain (Workshop, Collection, Decks, Games). `NavKey` and `navActive`
  lose `sync`: on `#/synchronisation`, no tab is highlighted.
- **Mobile tab bar**: the Workshop tab is no longer highlighted on
  `#/synchronisation`; no tab is, as on desktop. The red
  dot for refusals stays on Workshop: it flags the Workshop alert, which
  remains, and not the Synchronisation screen.
- **Workshop alert** (`HomePage`, `sync-alert`): the link to
  Synchronisation disappears, at both widths. The alert keeps its title
  (refusals, offline with a queue, server unreachable) and the
  “Synchronise now” button, which acts without leaving the screen; a
  `.hint` line says where to fix: “To be fixed from Account › Synchronisation”
  when there are refusals. Reverses a decision of Lot 5c (link brought to
  mobile, whatever the reason), at the user's wish.
- **Account screen**, at both widths: a “Synchronisation” row
  (`.row--interactive` with `.row__arrow`, pattern of “Change
  password”), with as meta the queue state read by `useSyncStatus`
  (“Up to date”, “3 pending”, “1 refused”, “offline”), which opens
  `#/synchronisation`. It can be read and opened offline, unlike the
  account actions: the Synchronisation screen is local. Placed before
  “My data”, whose non-empty queue warning refers to the same
  screen.
- **Synchronisation screen**: a “← Account” back line at the top
  (`BackRow`), since the screen no longer has a tab to return by.

What does not change:

- the **`G S`** chord stays wired and appears in the `?` legend (P8): the
  `NAV_SHORTCUT_BINDINGS` table, today derived from `TOP_NAV_ITEMS`, keeps
  a `sync` entry outside the bar;
- the **`topbar__alert`** alert stays in the top bar: it is not a
  navigation entry but the signal of a problem (refusals, offline with a
  queue, server unreachable), which must remain visible without opening the account;
- the five tabs of the mobile tab bar;
- the route, `SyncPage` and its `data-testid` do not change.

Added on 2026-11-18 after receiving the mock-ups: the **“new
version” banner** (P5) has no link to Synchronisation, against the brief, P5 and
the mock-ups (1b-73 and its desktop equivalent). With pending entries, it
says “New version ready. It will be installed once your N entries are
synchronised.” and keeps “Later”; a `.hint` says where to follow the sending
(“Sending can be followed in Account › Synchronisation”), on the pattern of
the Workshop alert.

`data-testid`: `topnav-sync` and `sync-alert-link` disappear,
disappearances justified by A11 in the closing reference; new
identifiers for the account row (`account-sync-row`), the back link
(`sync-back`) and the alert's hint (`sync-alert-hint`). Tests to
rework:

- `topnav-sync`: `tests/e2e-desktop/navigation.spec.ts`,
  `tests/e2e-desktop-real/support/nav.ts`, `tests/e2e-real/support/play.ts`,
  `tests/unit/ui/games.test.tsx`;
- `sync-alert-link`: `tests/e2e-real/lot5c-symetrie.spec.ts`,
  `tests/e2e-real/support/app.ts`, `tests/e2e-real/support/play.ts`,
  `tests/unit/ui/sync.test.tsx`;
- the highlighting of Workshop on `#/synchronisation`, if it is checked
  somewhere. The e2e helpers that open Synchronisation go through Account (or through
  the address when the path is not the object of the test).

## Screens (frontend-react)

What follows is the functional content that the brief passes to Claude Design.
The layout comes from the D0 handoff (P9).

**Account** (`#/compte`), reached from `AccountMenu`, mobile and desktop:

- at the top, the address, the name and the role;
- “Change password”: sheet with the current one, the new one and its
  confirmation, the registration rules displayed, disabled offline
  with the reason;
- “Open sessions”: one row per session, device label, opening
  date, “this device” for the current one; “Close” on the others,
  “Close all others” at the foot; read online only, with a
  message offline;
- “Export my data”: downloads the file, warns if the queue
  is not empty;
- “Synchronisation”: row to `#/synchronisation` with the queue
  state (A11, outside the brief, added at D5);
- sign out, which also stays in the menu;
- at the foot, the version of the shell and that of the API (`/health`).

**Update banner**, in the shell, above the content, in the
form of the reconnect banner (P5). **Shortcut legend** as a sheet
(P8). **Catalogue state** in the list and the preview of decks (A8).

## Breakdown into ordered steps

| Step | Agent | Content | Depends on |
| --- | --- | --- | --- |
| A0 | user, orchestrator | settle P1 to P10 and write the Claude Design brief (P9, `docs/lots/12-consolidation/handoff/brief-claude-design.md`): **done on 2026-11-18**; read over HTTPS on a phone the clipboard copy, `persist()` and the upgrade of an already used IndexedDB database, record the results here: **clipboard and `persist()` read on 2026-11-20**, the upgrade of an existing database is read at F, after the update (cf. “Progress on F”) | — |
| D0 | user, Claude Design | mobile and desktop handoff (Account screen, update banner, `?` legend, catalogue state), added to `docs/design/`: **done on 2026-11-18**, in two deliveries (requested fixes and design system, then `LOT12.md`, prototypes and screenshots, P9 “Handoff received”); designer's choices and deviations 1 and 2 adopted on 2026-11-18 | A0 |
| A1 | architecte-contrat | schemas and declared routes (A1), R15 and its round-trip tests (A2), `AccountExport` (A4), contract exported, TS client regenerated: **done on 2026-11-18** (cf. “Delivered at A1”) | A0 |
| B1 | backend-fastapi | password, sessions, `user_agent` written at sign-in (A1 to A3), session renewal (A10): **done on 2026-11-18** (cf. “Delivered at B1”) | A1 |
| B2 | backend-fastapi | account export (A4): **done on 2026-11-18** (cf. “Delivered at B2”) | A1 |
| B3 | backend-fastapi | logs (A5), `/sync` summary, `scripts/sync_report.py`: **done on 2026-11-18** (cf. “Delivered at B3”) | A0 |
| B4 | backend-fastapi | folded sorts on the API side, shared case table (A7): **done on 2026-11-18** (cf. “Delivered at B4”) | A0 |
| C1 | pwa-offline | `prompt` mode, `useAppUpdate` (A6); mirror sorts on the shared table (A7); “catalogue being written” state (A8): **done on 2026-11-18** (cf. “Delivered at C1”) | B4 for the table |
| D1 | frontend-react | Account screen, mobile and desktop, on the handoff: **done on 2026-11-19** (cf. “Delivered at D1 and D5”) | B1, B2, D0 |
| D2 | frontend-react | update banner, `?` legend, catalogue state in decks, on the handoff: **done on 2026-11-19** (cf. “Delivered at D2”) | C1, D0 |
| D3 | devops | backups off the VPS (P6), logs in the systemd unit (`--no-access-log`, `LOG_LEVEL`), `docs/reference/deploiement.md`: **done on 2026-11-19** (cf. “Delivered at D3”) | B3, A0 |
| D4 | frontend-react | CSS fixes requested by the brief (P9 “Handoff received”): `border: 0` before `border-bottom` on `.underline-field`, without touching the rules that frame the field on desktop; `background: transparent; border: 0` on `.btn-ghost` and `.chip-action--text`; screenshots before and after of the “Deck name” field, of “Sign in again →”, of “Clear filters” on the statistics page and of “Discard”, at 390 and 1440 px: **done on 2026-11-18** (cf. “Delivered at D4”) | A0 |
| D5 | frontend-react | Synchronisation reached from the Account screen only (A11), without a handoff: top bar tab removed (`G S` kept), Workshop no longer highlighted on `#/synchronisation` in the tab bar, link of the Workshop alert replaced by a hint, “new version” banner without “Synchronisation →” (D2 writes it so), account “Synchronisation” row at both widths, “← Account” back link on the Synchronisation screen, tests that targeted `topnav-sync` and `sync-alert-link` reworked; screenshots at 390 and 1440 px (**done on 2026-11-19**, with D1 | D1 |
| E | qa-tests | missing tests, e2e, CRAP, `data-testid` census, flakiness) **done on 2026-11-20** (cf. “Delivered at E”) | B1 to D5 |
| F | orchestrator, devops | staging of the complete lot on `main`, trial of R15 on a copy of the production database, versions to `1.1.0`, full release v1.1.0, production redeployed, check on the phone, CLAUDE.md | E |

B3 and B4 can start as soon as A0, in parallel with A1. D3 can start right
away, P6 being settled. D0 progresses in parallel with A1 to C1. D4 can start
right away and preferably goes before D1 and D2, whose sheets and
banner rest on the two corrected classes. D5 follows D1, in the same
delivery: removing the tab and the alert link before the Account screen
exists would leave mobile without any entry to Synchronisation, and
desktop with only the top bar alert and `G S`.

### Delivered at A1 (2026-11-18)

- **Model and R15**: `auth_session.user_agent` (`VARCHAR(256)`, cap
  `USER_AGENT_MAX_LENGTH`) and `auth_session.last_used_at` (naive UTC
  date-time), nullable, at the end of the table (`app/models/account.py`). Revision
  `c4e8a1f2d7b3`
  (`migrations/versions/20261118_c4e8a1f2d7b3_appareil_et_derniere_utilisation_des_sessions.py`):
  two `ADD COLUMN` on the pattern of R12 and R14, without conversion, without index;
  the CHECK `expires_after_creation` is not touched. **Upgrade and downgrade can be
  rendered offline**; the downgrade removes the columns without a guard (nothing in them
  is an entry). 28 tables, fifteen revisions. `SESSION_LIFETIME` stays at
  a fixed 14 days: its docstring announces the B1 renewal, nothing is
  wired.
- **Schemas**: `PasswordChange` (`current_password` as `SubmittedPassword`,
  without a complexity rule as at sign-in; `new_password` as
  `NewPassword`, registration rule; any other field in 422) and
  `SessionRead` (`id`, `created_at`, `last_used_at` not nullable, which the
  service will fill with `created_at` when the column is NULL, `expires_at`,
  `user_agent` nullable, `current`) in `app/schemas/account.py`.
  `AccountExport` and its sub-schemas in `app/schemas/account_export.py`:
  `format_version` (constant 1, `ACCOUNT_EXPORT_FORMAT_VERSION`),
  `exported_at`, `schema_revision`, `account` (address, name, role, creation;
  neither identifier, nor hash, nor session), `collection`, `decks` (archived and
  deleted, lines or frozen list, played versions filed under their deck),
  `players`, `venues`, `tournaments` (with the version of each deck played, by
  number), `games` (with their table). A card is designated there by `vekn_id` and
  `card_name`, a set by `card_set_abbrev`, the clan of an opposing deck
  by its name; private resources keep their `id`, which is only valid within
  the file and serves for cross-references from one section to another. No tournament
  statistics: they are recalculated from the games. Precision to A4: the
  `sync_operation` journal and `auth_session` do not go in, every other private table
  is represented there, `deleted_deck_card` and `deck_version_card` under their
  deck.
- **Routes** (`app/routers/auth.py`, tag `comptes`), all under session:
  `POST /moi/mot-de-passe` (`changePassword`, 204, 422, 429 declared, origin
  403), `GET /moi/sessions` (`listSessions`), `DELETE /moi/sessions`
  (`revokeOtherSessions`), `DELETE /moi/sessions/{session_id}`
  (`revokeSession`, 404 and 409), `GET /moi/export` (`exportAccount`,
  `Content-Disposition` header declared). Contract at **57 operations on 36 paths**,
  TS client regenerated. `/moi` was already in `API_ROUTE_PREFIXES`.
- **Temporary guard**: the body of the five routes returns **501** (“Route not
  yet delivered (Lot 12, step B1).”, B2 for the export), after the session
  check and the validation of the body and the path. **To be removed at B1 and B2**,
  with `test_the_routes_are_a_provisional_501_until_b1_and_b2`. Rate
  limiting of the password change is declared in the contract but not
  yet put in place: it comes with the body of the route, at B1 (setting to create
  in `app/services/rate_limit.py`, on the pattern of `LOGIN_RATE_LIMIT`).
- **Tests**: `backend/tests/test_lot12_contract.py` (declaration of the five
  routes and their responses, rules of `PasswordChange`, `SessionRead`
  complete on output, export without secret or account identifier, domains
  covered, `format_version` fixed, model columns, temporary guard,
  validation before the guard); “Lot 12” section of `test_migrations.py`
  (columns and types, neither table nor index, database populated with two accounts and
  their sessions kept with empty columns, CHECK still in place,
  downgrade without guard, round trip, offline rendering in both directions);
  authorisation matrix, expected operations and contract count brought to
  57. **2893 backend tests green and the 2 known `xfail`** (2848 at the start),
  under coverage, without CRAP regression; `ruff check` clean; `tsc`, lint
  and the vitest of the contract, routes and prefixes green (full vitest suite
  and e2e not rerun: no front end code changes apart from the generated
  client).
- **Development database**: `backend/vtes.db` was not migrated. The API
  refuses to start as long as it is not at `c4e8a1f2d7b3`
  (`schema_check.py`): `uv run alembic upgrade head` from `backend/`, after
  checking `DATABASE_URL`.

### Delivered at B1 (2026-11-18)

- **Password**: `POST /moi/mot-de-passe` calls
  `auth.change_password`, which checks the current one, rehashes and closes the account's
  sessions other than that of the request, in one transaction (P2, A3).
  Wrong current one: **422** `[{"loc": ["body", "current_password"], "msg": "Mot de
  passe actuel incorrect."}]`, no session touched. `set_password` (script)
  still closes everything. Rate limited by `PASSWORD_CHANGE_RATE_LIMIT`
  (`5/minute` by default, `app/services/rate_limit.py`); order 401, 422, 429.
- **Sessions**: `GET /moi/sessions` (`auth.list_sessions`), the current one at
  the top then by last use, opening and identifier
  breaking ties, without the expired ones; `DELETE /moi/sessions/{id}` (409 on the
  current one, “is closed by signing out”; 404 “Session N not found.”
  for an unknown, expired or other account's one); `DELETE /moi/sessions`
  (all except the current one, idempotent).
- **Device**: `create_session(…, user_agent=)` receives the header of
  `POST /connexion` and `POST /inscription`; `clean_user_agent` removes the
  non-printable characters, trims and cuts at 256, and returns `None` for an
  absent or empty header.
- **Renewal (A10)**: `auth.renew_session`, called by
  `current_session` after resolution. Nothing if the last use
  (`last_used_at`, failing that `created_at`) is less than 24 hours old; otherwise
  `last_used_at = now` and `expires_at = min(now + idle,
  created_at + max)`, then the dependency sets the cookie again (`Max-Age` on the
  remaining duration). The `flush` goes under a `PRAGMA busy_timeout` lowered to
  250 ms (`RENEWAL_BUSY_TIMEOUT_MS`), set and restored on the driver's
  connection; an `OperationalError` skips the renewal without failure.
  Durations read at each call from `SESSION_IDLE_DAYS` (14) and
  `SESSION_MAX_DAYS` (90); `check_session_settings`, called by the lifespan
  before the revision check, refuses startup on an unreadable value,
  lower than 1, or an idle duration above the cap
  (`SessionSettingsError`). A new session lasts `min(idle, max)`.
  `SESSION_LIFETIME` is no more than the default value of the first.
  The session clock is a single function, `auth.naive_utcnow`, which the
  cookie's `Max-Age` also reads (formerly `_naive_utcnow`, duplicated in
  `common.py`).
- **The 204s return the injected response**: FastAPI only copies the headers
  set by a dependency onto the response it builds itself. The seven routes
  that returned `Response(status_code=204)` (deletion of a deck, of a
  deck line, of a stock entry, of a player, of a venue, of a tournament,
  of a game) go through `no_content(response)` (`common.py`), like the
  four B1 routes: otherwise the renewed cookie, and already the
  `Cache-Control: private, no-store`, got lost there.
- **Contract**: only two descriptions change (security scheme
  `sessionCookie` and `logIn`, which announced a fixed expiry); contract
  exported, TS client regenerated, still 57 operations on 36 paths.
- **Temporary guard**: only remains on `GET /moi/export`, to be removed at B2
  (`test_the_export_is_a_provisional_501_until_b2`).
- **Tests**: `backend/tests/test_lot12_account_sessions.py` (password,
  listing and closing of sessions, device, renewal on a simulated
  clock: 24 hours, 90-day cap, expiry at 14 days without use,
  v1.0 session renewed at its first request, durations set by
  the environment, cookie set again on a 204, lock held by another
  connection without waiting or failure, `busy_timeout` restored, renewal
  committed before `/sync` takes its lock, startup refused);
  `test_lot12_contract.py` reduced to the export guard.
  **2932 backend tests green and the 2 known `xfail`** (2893 at A1), under
  coverage, without CRAP regression; `ruff check` clean; `tsc` and the
  contract and prefixes vitest green (no front end code changes apart
  from the generated client, full vitest suite and e2e not rerun).
- **Remaining for E**: the check in production that a v1.0 session
  is renewed at its first request (lot completion criterion); D3 has nothing
  to set in the systemd unit for the durations, the default values being
  those of P10.

### Delivered at B2 (2026-11-18)

- **Service**: `app/services/account_export.py`, one function per domain
  (`export_collection`, `export_decks`, `export_players`, `export_venues`,
  `export_tournaments`, `export_games`), each with `user_id` as a mandatory
  named parameter, without a default value. Each read joins the
  catalogue through a column query (vekn_id, name, abbreviation, clan
  name) instead of loading the relations row by row: a handful of
  queries per export, whatever the size of the account. The nested
  lists (lines, versions, tables) are filled from these reads, not
  through `model_validate` on the ORM object, which would have loaded the relations of the
  same name in another shape.
- **Order**: collection by card name, VEKN identifier, language and
  set; decks, players and venues by identifier; tournaments by start
  date; games by date of play; a table by seat, those without a seat
  last, like `GET /parties/{id}`. Sorting by name follows binary
  collation: B4 will move it to folded sorting with the rest.
- **Deleted deck**: it carries its frozen list (`deleted_deck_card`), a
  live or archived deck its lines. Played versions are filed under their
  deck, the cards of a version by name.
- **Revision**: `schema_revision` is read from `alembic_version` on the
  request's connection, not assumed equal to the head of the scripts;
  `inconnue` (`UNKNOWN_REVISION`) without the table, the case of a test database or
  of a disabled revision check.
- **Route**: the 501 guard is removed. `GET /moi/export` sets
  `Content-Disposition: attachment; filename="gurchon-hall-<username>-<AAAA-MM-JJ>.json"`
  (UTC day of the export, `export_filename`) on the injected `Response`, which
  FastAPI merges with `Cache-Control: private, no-store` and the renewed
  cookie. The username follows the Lot 6 pattern: nothing to escape.
  Contract unchanged (already described at A1).
- **Tests**: `backend/tests/test_lot12_account_export.py` (headers and file
  name, empty account with its “Moi”, 401 without session, collection, live,
  archived and deleted decks with their frozen list, versions under their
  deck, address book, tournament and version of each deck played, game and table by
  seat with unnamed opponent and clan by its name, isolation in both
  directions, no secret or account identifier, revision read or
  unknown); **every table with `user_id` is exported or excluded by
  decision** (`auth_session`, `sync_operation`), a test that will fail on a
  table added in Lot 14 without a decision. 501 guard removed from
  `test_lot12_contract.py`. **2950 backend tests green and the 2 known `xfail`**
  (2932 at B1), under coverage, without CRAP regression; `ruff check`
  clean; contract unchanged (`export_openapi.py --check`). No front end code
  changes.

### Delivered at B3 (2026-11-18)

- **Module**: `app/observability.py`. `configure_logging` sets a
  handler on the `app` logger (standard output reread at each line,
  replaced and not stacked on a second call), at level `LOG_LEVEL` (`INFO` by
  default) and in format `LOG_FORMAT` (`json` by default, `text` for
  development); an unknown value raises `LoggingSettingsError` before any
  modification, and since the call is made when `app.main` is loaded,
  startup is refused. The logger propagates: under uvicorn the root has no
  handler, nothing is doubled; under pytest, `caplog` sees everything. The
  existing warnings (`app.db.schema_check`) come out in the same format.
- **Shape of a line**: `ts` (UTC, milliseconds, “Z”), `level`, `logger`,
  `event`, then only the fields passed in `extra={"fields": …}`; an
  exception only appears through `exc_type` (the message of an `IntegrityError`
  quotes the SQL parameters). The text format gives the same thing as
  `key=value` on one line.
- **`http.request`** (logger `app.access`): `RequestLogMiddleware`, pure ASGI,
  added last, hence the outermost layer under Starlette's error
  handling. Fields `method`, `route` (template read from `scope["route"]`,
  `<aucune route>` for a router 404 or a CORS preflight request),
  `status`, `duration_ms`, and `user_id` when a session has been resolved:
  `current_session` puts it in `request.state`. Level `error` from
  500 (an exception that bubbles up is noted 500 and re-raised), `info` otherwise.
  The 401s, the origin 403s and slowapi's 429s are logged like the
  rest.
- **`sync.batch`** (logger `app.sync`): written by `apply_batch` after
  leaving `serialized_writes`, hence after the `COMMIT`. Fields `user_id`,
  `batch_id`, `size`, `applied`, `replayed`, `rejected`, `rejected_by_code`
  and `rejected_by_type` (sorted dictionaries, empty without refusals). A memorised
  refusal returned by a replay is not counted again. Level `warning` if there are
  refusals. Neither refusal message (it quotes deck names), nor client
  reference.
- **`scripts/sync_report.py`**: database path mandatory, opened in
  `mode=ro`, bounds `--since` and `--until` as inclusive UTC days on
  `processed_at`, `--user`, `--json`. Report: operations decided,
  applied, refused, first and last verdict, refusals by reason, by reason
  and type, and by day. Code 2 on a missing file, a database without
  `sync_operation` or an unreadable date. Run on a copy of
  `backend/vtes.db`: 232 operations, no refusal.
- **Development**: `scripts/run.ps1` and `run.sh` set `LOG_FORMAT=text`
  (unless the variable is already set) and start uvicorn with `--no-access-log`. The e2e
  tests against the real back end start the API with `LOG_LEVEL=WARNING`, as uvicorn
  (`--log-level warning`), so that the end of the log kept in case of failure
  is not filled with requests.
- **Remaining for D3**: `--no-access-log` in the systemd unit, otherwise each
  request is written twice; `LOG_LEVEL` need not appear there as long as
  `INFO` is suitable.
- **Tests**: `backend/tests/test_lot12_observability.py` (24 tests:
  formatters, settings, idempotence, standard output; route template,
  account, 401, 404 without raw path, origin 403, 500 as `error`; neither
  address, nor password, nor token, nor search text, nor deck name
  in any line; `/sync` summary by reason and by type, level, writing
  after the `COMMIT` checked from another connection; report on a
  fabricated journal, period, account, read-only, refusals).

### Delivered at B4 (2026-11-18)

- **Rule**: `folded_order(colonne)` (`app/services/text_search.py`) returns
  `(fold_text(colonne), colonne)`; `GET /cartes` (`catalog.list_cards`),
  `GET /stock` (`stock.list_stock`) and `GET /decks` (`decks.list_decks`) sort
  by these two keys, then by their previous keys (group and identifier;
  language and set; discriminator and identifier). The account export (B2)
  follows the same rule for the collection, the deck lines and the cards
  of a version. Bundles and sets keep their own keys.
- **Shared case table**: `backend/tests/fixtures/folded_sort_cases.json`,
  ten cases (initial accent, initial lowercase, four spellings of one name
  separated by the raw name, tilde, ß, œ which stays after z, space,
  punctuation and digits, uppercase, cedilla and caron). The names stay
  within the basic multilingual plane, where JavaScript and SQLite order alike;
  no name repeated, so that the expected order does not depend on the following
  keys. C1 takes it up for `compareFolded`.
- **Performance**, measured on a copy of `backend/vtes.db` (4212 cards),
  service alone, median of fifteen calls: `list_cards` at 200 cards goes from
  65 ms to 126 ms for the first page, from 67 ms to 111 ms for the last.
  A full read of the catalogue (22 pages) therefore costs about one second
  more on the server, to be compared with the 14 to 16 s of the read over a
  throttled network (Search lot). Accepted; an index on `fold_text(name)` would require
  the function to exist on every connection that writes `card`, the
  `sqlite3` client included.
- **Tests**: `backend/tests/test_lot12_folded_sort.py` (49 tests: the table
  itself, with at least one case where binary order gets it wrong; each case
  on the three routes; following keys kept; search then sort;
  export); `test_list_cards_is_sorted_by_name` and
  `test_the_folded_search_keeps_the_existing_order_and_pagination`, which
  froze the binary order, follow the folded rule.
  **3023 backend tests green and the 2 known `xfail`** after B3 and B4 (2950 at
  B2), under coverage, without CRAP regression; `ruff check` clean; contract
  unchanged (no schema or route moves).

### Delivered at D4 (2026-11-18)

- **Fixes** (`frontend/src/index.css`): `border: 0` before
  `border-bottom` on `.underline-field`; `background: transparent; border: 0`
  on `.btn-ghost` and `.chip-action--text`. The rules that frame the field
  (`.sheet`, deckbuilder picker, Synchronisation correction, `textarea`)
  are more specific and do not move: the “Deck name” field on desktop
  is identical before and after.
- **Side effect, accepted**: the only `btn btn-ghost` placed on a `<button>`,
  “Collapse the picker” of the deckbuilder (`deck-picker-collapse`), loses the
  1 px transparent border of `.btn`, that is 2 px in height and in width.
- **Screenshots**: `docs/qa-baselines/lot12-d4/avant/` and `apres/`, at 390 and
  1440 px, taken by `frontend/tests/visual-baseline/lot12-d4.spec.ts` (capture
  tool without assertions, outside `npm run test:e2e`, phase chosen by
  `D4_PHASE`, `dist-real` built on the `index.css` of each phase). The
  four defects are visible before (inset border of the field, light background of
  “Sign in again →” and of “Clear filters”, outline of “Discard”)
  and absent after, at both widths. “Clear filters” only exists on
  mobile: desktop has the filter bar, without this button.
- **Tests**: no test reads these styles (jsdom does not compute
  layout); lint and `tsc` clean, no `data-testid` touched.

### Delivered at C1 (2026-11-18)

- **`prompt` mode (A6)**: `registerType: "prompt"` (`vite.config.ts`). The
  generated service worker only calls `skipWaiting()` on receiving the
  `SKIP_WAITING` message, without `clientsClaim` (checked in `dist/sw.js`). The generic
  store `AppUpdateStore` (`offline/core/appUpdate.ts`, singleton
  `appUpdateStore`) keeps the version that is waiting: `offer(install)`,
  `dismiss()` (“Later”, in memory, hence until the next start),
  `apply()` (a single installation even on two clicks; a failure gives back
  control). `registerServiceWorker(store, reload)` offers it the version in
  `onNeedRefresh`; the installation calls `updateSW()`, then a safety net
  forces a page reload after `RELOAD_FALLBACK_MS` (10 s) if the service
  worker has not taken over (risk “a badly wired `prompt` mode may freeze
  a version”). When it does take over, the plugin reloads every tab that
  had seen it waiting, a behaviour kept: a tab left on the old
  JavaScript would request lazily loaded chunks (`lazy` in
  `App.tsx`) that the new precache no longer has. The hourly check remains.
- **`useAppUpdate` (P5)**, in `offline/react/`, generic: crosses the store
  and `useSyncStatus` through a pure function, `appUpdateViewOf`, into three views.
  `hidden` (no version or “Later”); `waiting` (`pending > 0`:
  `pending`, `online`, `authRequired`, no update possible);
  `ready` (`rejected` counted, not blocking; `applying`). `apply()` does
  nothing outside `ready`, so that an entry arriving between display and
  click is not followed by an installation. **For D2**: the banner reads
  `useAppUpdate()` and has no logic of its own; 1b-72 = `ready` without refusals,
  1b-73 = `waiting`, 1b-74 = `waiting` and `!online`, 1b-75 = `ready` with
  `rejected > 0`, 1b-76 = `waiting` and `authRequired` (under the reconnect
  banner).
- **Mirror sorts (A7)**: `compareFolded` and `compareFoldedKeys` in
  `offline/core/foldText.ts` (and not in `reads.ts`: the rule is
  generic), with `compareCodeUnits` for the keys that are not names.
  `reads.ts` applies them to stock, decks, deck lines,
  `searchCards` (on `foldedName`, without folding 4,000 names per comparison),
  a card's decks, players, venues, the tie-break of tournaments and
  clans. Languages, abbreviations, dates and discriminators are still compared
  by code units.
- **Catalogue being loaded (A8), amended**: the state is not published
  by `refreshCatalog` during its transaction. A Dexie transaction only lets you
  see the before or the after; the window where the deck list showed
  “0 / 0” is the **reading** of the catalogue (about 22 pages, up to 15 s
  on a slow network), which `CatalogProvider` already tracks through `status`. Hence
  `useCatalog().loading`, computed by the pure function `isCatalogLoading`
  (`features/catalog/catalogLoading.ts`): true as long as the mirror has not
  been read, or the catalogue is absent or incomplete during a read;
  false for a complete catalogue, even during its update, and offline
  or after a failure (today's notices remain). **For D2**: the
  deck list and preview (1b-77, 1b-78, d49) read this flag.
- **Documentation**: `frontend/src/offline/README.md` (generic core, sorting
  of names, update in `prompt` mode, limit of local sorting rewritten).
- **Tests**: `tests/unit/offline/foldedSort.test.ts` (the shared table, with
  at least one case where binary order gets it wrong; each case on
  `compareFolded`, `compareFoldedKeys` and five mirror reads;
  discriminator kept as the following key), `appUpdate.test.tsx` (store, view,
  hook wired to a real runtime: blocked by an offline entry, offered
  after the replay, “Later”), `registerServiceWorker.test.ts` (version
  offered without installing anything, `SKIP_WAITING` then fallback reload),
  `features/catalog/catalogLoading.test.ts`. One test froze the binary order
  of same-day tournaments (“Régionaux” before “Éclair”): it follows the
  folded rule. **1619 vitest tests over 92 files** (1569 over 89 at
  the start of the lot), under coverage, without CRAP regression; lint and `tsc`
  clean; build and `check-pwa-installability.mjs` green.
  **90 Playwright e2e green** (`npm run test:e2e`, builds redone), including the
  offline scenarios that wait for the service worker to take control.
- **Remaining for E**: the update e2e on two successive builds (plan,
  “Expected tests”), which needs a real service worker; the hook and the
  store are covered in vitest.

### Delivered at D1 and D5 (2026-11-19)

Delivered together, as the plan requires: removing the tab and the alert
link before the Account screen would have left mobile without an entry to
Synchronisation.

- **Route** `#/compte` (`{ name: "account" }`), page loaded on demand and
  preloaded like the others. No tab is highlighted on `#/compte` or
  on `#/synchronisation`, at both widths.
- **Shell, deviations 1 and 2 of the handoff**: on mobile, `.shell-bar` keeps the
  brand, the account name (link to Account, in accent on this screen,
  `account-menu-link`) and the network state; sign out is no longer there. On
  desktop, `.shell-bar` is hidden; the network state then the menu `lea-v ▾`
  (`account-menu-toggle`) move into `.topbar__actions`, menu Account · Sign
  out closed by Esc and by a click outside. The choice is made by
  `useIsDesktop` in `App`, so that `role="status"` stays unique in the DOM.
  “Shortcuts `?`” will be added to the menu with the legend (D2).
- **Sign out**: `LogoutControl`, taken out of `AccountMenu`, serves the page
  (`account-page-…`) and the menu (`account-menu-…`, Lot 6 identifiers
  kept), same rules as in Lot 6 (offline, non-empty queue, confirmation).
  The identifiers are literals, per location, for the census.
- **Account screen** (`features/auth/AccountPage.tsx`): header read from the local
  copy of `GET /moi` (name, address, “Administrator” for an `admin`);
  “Password” (row on mobile, sentence and button on desktop); “Open
  sessions”; “Synchronisation”; “My data”; “Sign out”;
  versions at the foot. One column on mobile; two on desktop (400 px on the left,
  sessions as a card on the right). Offline: password, export and
  sign out disabled with “Unavailable offline.”, sessions
  replaced by the handoff block; the header and the Synchronisation row
  stay readable.
- **Sessions** (`AccountSessions.tsx`): `GET /moi/sessions` on mount, when
  the network comes back and after a password change. Mobile: three
  short lines; desktop: table Device · Signed in on · Used · Expires
  on. “This device” without a button; “Close” without confirmation, with
  feedback (“Session closed: Firefox on Windows.”); a 404 (already closed
  elsewhere) also removes the row, with “Session already closed”; “Close
  all other sessions” confirms as `.confirm-row`. A 401 says to sign in
  again, without touching the sync engine (it will see it at its next
  request).
- **Device label** (`deviceLabel.ts`): a few patterns, the order settling
  Edge, Opera and Samsung Internet which declare themselves Chrome, and the iPhone which
  declares itself Mac OS X; “Unknown device” for a null or unrecognised header.
  **Dates** (`sessionDates.ts`): day and month without year, days of the local
  calendar; the current session is “used today”; a session whose
  `last_used_at` equals `created_at` is “not seen since”, unless opened
  that very day.
- **Password** (`ChangePasswordSheet.tsx`): sheet on mobile, side
  panel on desktop (`⌘↵`). Rules ticked as you type
  (`passwordRules.ts`, counted in characters like Python, symbol in the sense of
  Unicode `[^\w\s]`); “Save” held back as long as a rule or the
  confirmation is missing. 422 on `current_password` under the field, the other
  entries kept; 429 as `.sync-alert` with a countdown that holds back
  the button; any other refusal as `.error-text`. On success, the sheet closes,
  the screen says so and rereads the sessions.
- **Export**: `GET /moi/export` read as a `Blob`, downloaded by `downloadBlob`
  (generalised from the VDB export of Lot 9) under the server's name;
  “3 entries not yet synchronised will not be in it.” when the queue is not
  empty; “Preparing the file…” during the read; “File
  downloaded: …” afterwards. **On the API side**, `Content-Disposition` joins
  `Retry-After` in `expose_headers`: the front end and the API are on two hosts,
  and the browser was hiding the header (test in
  `test_lot12_account_export.py`); a name rebuilt on the client side serves as a fallback.
- **Versions**: `__APP_VERSION__`, injected at build time from `package.json`
  (`define` of `vite.config.ts`, JSON import, `resolveJsonModule` in
  `tsconfig.node.json`; `0.0.0-test` under vitest), and `/health` for the API,
  omitted if the server does not answer.
- **D5 (A11)**: `sync` leaves `TOP_NAV_ITEMS` and `NavKey` (four tabs);
  `G S` stays wired separately. The tab bar no longer highlights Workshop on
  `#/synchronisation`. The Workshop alert loses its link and gains, if there are
  refusals, “To be fixed from Account › Synchronisation” (`sync-alert-hint`).
  The Account screen has its “Synchronisation” section, whose row “View
  synchronisation” (`account-sync-row`, on the pattern “Password” /
  “Change password”) carries a meta derived
  from the queue by `syncRowMeta` (“Up to date”, “3 pending”, “1 refused”,
  “offline”), placed before “My data” on desktop as on mobile;
  the Synchronisation screen has “← Account” (`sync-back`). The `topbar__alert` alert
  of the top bar remains.
- **Deviations from the handoff**: the desktop menu does not yet have “Shortcuts” (D2);
  no “Synchronisation” row in the mock-ups (A11); on mobile, the
  confirmation of “Close all others” and the feedback of a closed
  session take the short sentence, on desktop the long sentence, like the
  mock-ups; “Used yesterday” for a gap of one day, which the mock-ups do not
  show.
- **`data-testid`**: `topnav-sync` and `sync-alert-link` disappear
  (A11); the census against `testids-lot9-cloture.txt` only flags
  those two, to be justified in the closing reference (E).
- **Tests**: `tests/unit/features/auth/accountPure.test.ts` (password
  rules, compared with the contract pattern; device label on seventeen
  `User-Agent` strings; dates; copy; name of the exported file),
  `tests/unit/ui/account.test.tsx` (23 tests: header, sessions, single
  and grouped closing, 404, 401, offline then network return, desktop
  table, password sheet with 422, 429 and countdown, refusal of the
  new password, network failure, export and its warning, D5 at both
  widths), `accountMenu.test.tsx` rewritten for both shapes of the menu and
  `LogoutControl`; `sync.test.tsx` and `games.test.tsx` follow A11. UI test
  bench: simulated `/moi` and `/health` routes, local account and server setting
  before the first render. e2e reworked: `lot6-comptes` (sign out through
  the Account screen on mobile), `lot5c-symetrie` (alert without link, Account then
  Synchronisation), desktop `navigation`, helpers `goToRejectedOperations`,
  `goToSyncAt` and `goToSyncDesktop` which go through Account. **1679 vitest tests
  over 94 files** (1619 over 92 at C1), under coverage, without CRAP
  regression; lint, `tsc` (application and Vite config) clean. **e2e: 89 out of 90
  on the first full run** (`npm run test:e2e`, 17 min); the only failure,
  `games-saisie` in `real-backend`, came from a back end unreachable from
  sign-in on (“Failed to fetch” on all reads) and passes when rerun
  alone; `lot6-comptes`, `lot5c-symetrie` and `navigation` rerun (20 out of 20)
  on a build redone after the last touch-ups. The e2e count does not
  change (90). Screenshots: `tests/visual-baseline/lot12-d1.spec.ts`, output
  in `docs/qa-baselines/lot12-d1/` (account menu, Account, password
  empty, while typing and current one incorrect, session closed, “close the others”,
  offline with a queued entry, Workshop without link, Synchronisation and
  its back link), to be approved by the user.

### Delivered at D2 (2026-11-19)

- **“New version” banner** (`features/sync/AppUpdateBanner.tsx`,
  P5, 1b-72 to 1b-76, d47, d48): no logic of its own, it reads
  `useAppUpdate()`. `ready`: “A new version is available.”,
  “Update” (“Updating…” during installation) and “Later”;
  with refusals, “2 refused entries remain to be settled; they
  will be kept.”. `waiting`: “New version ready. It
  will be installed once your 3 entries are synchronised.” (“your entry” in the
  singular), “Later” alone, “Offline: sending will resume when
  the network comes back.” offline, and, A11, “Sending can be followed in Account ›
  Synchronisation.” instead of the link. An installation that fails says so
  (“The new version could not be installed. Try again.”) and gives back the
  button. Texts in pure functions (`appUpdateCopy.ts`). No
  `role="status"`, unique in the shell: a region named “New
  version”, `aria-live="polite"`. The reconnect banner and this one
  live in `.shell-banners`, under the bar, in the page column
  (560 px on mobile, 1200 px on desktop), separated by 26 px, hidden by
  `:empty`; the reconnect banner, which until then fell against the edge
  of the screen, now aligns with the page along the way.
- **`?` legend** (`components/ShortcutsLegend.tsx`, P8, d44 to d46): side
  panel, kicker “Keyboard”, title “Shortcuts”; the current screen (title
  taken from the route, “This screen has no shortcuts of its own.” failing that),
  “Everywhere”, “In a sheet” (fixed, “On Mac, ⌘; elsewhere, Ctrl.”).
  Keys as `Kbd` read by screen readers. **No hand-written
  list**: `ShortcutBinding` gains a `legend` (label), and each call of
  `useKeyboardShortcuts` publishes its labelled shortcuts, mounted and active,
  in a registry (`components/shortcutLegend.ts`, scope `screen` by
  default, `global` for those of `App`). The legend therefore shows what works:
  “Add a round” is only there if the tournament accepts one, “Edit
  the table” only if the table can be edited. Two shortcuts with the same label make
  one line with two keys (`↑` `↓`). Labels set on all the existing screen
  shortcuts (Workshop, Collection, Decks, deckbuilder and its picker,
  Games, game, Tournaments, tournament, Search, Synchronisation) and on
  `G A` to `G S`, `/` and `?`. Opened by `?` (desktop only, inert in
  a field and under a sheet) or by “Shortcuts `?`” of the account menu
  (d36, `account-menu-shortcuts`); closed by `?` or Esc. **While
  it is open, the other shortcuts are suspended**
  (`suspendShortcuts`): without that, an `N` typed in front of it opened
  “New deck” behind. Sheets (`Sheet`) are not subject to it
  (`ignoreSuspension`), so that Esc closes it.
- **Catalogue being loaded** (A8, 1b-77, 1b-78, d49): on
  `useCatalog().loading`, read by `useCatalogLoading` (false without
  `CatalogProvider`, for components rendered alone).
  `CatalogLoadingNote` (13 px ring with an accent top quarter, spinning outside
  `prefers-reduced-motion`) replaces counts and clans of a row of the deck
  list, under the meta, at both widths; an empty deck keeps its
  “0 / 0”, correct whatever the catalogue.
  `CatalogLoadingComposition` replaces the composition: four skeleton
  rows in the deckbuilder, at both widths (1b-78), crypt and
  library as skeletons in their cards in the desktop preview (d49), with
  the sentence of each. The file is called `CatalogLoadingState.tsx`: a
  `CatalogLoading.tsx` next to `catalogLoading.ts` gets confused on a
  case-insensitive disk (same trap as `deckTablesModel.ts`).
- **Deviations from the handoff**: “Browse the list `↑` `↓`” of d44 does not exist
  on Decks, the legend does not invent it; d45 files “Screen's search field
  `/`” under Search, the legend leaves it under “Everywhere”, where the
  shortcut lives (“Search (top bar field, or the screen's)”);
  the deckbuilder adds “Recalculate legality” and the shortcuts of its
  picker, in the order React mounts them (picker first); the banner does not
  have “Synchronisation →” (A11); the legend does not appear below 1024 px,
  nor does the menu. On desktop, the catalogue notice stays under the meta
  of a list row, and not at the end of the row as in d49: the
  list column is 360 px (420 in the mock-up), and the notice on the
  right cut the deck name in two (seen on a screenshot).
- **Tests**: `tests/unit/components/shortcutLegend.test.ts` (keys,
  grouping, registry), `useKeyboardShortcuts.test.tsx` (suspension,
  publication in the legend according to `enabled` and mounting),
  `tests/unit/features/sync/appUpdateCopy.test.ts`,
  `tests/unit/ui/lot12Shell.test.tsx` (12 tests: banner alone on a real
  runtime, waiting then offered, failure, “Later”, in the shell
  without a second `role="status"`; legend on Decks, suspension and closing,
  from the menu on Account, nothing on mobile; catalogue held by the fake
  server, desktop list and preview, mobile list and deckbuilder, empty deck).
  The fake server gains `next.catalogGate`, which holds `GET /cartes`.
  **1716 vitest tests over 97 files** (1679 over 94 at D1), under coverage,
  without CRAP regression; lint and `tsc` (application and Vite config)
  clean. Playwright e2e not rerun at this step: no scenario
  targeted what changes, they run again in full at E. An isolated failure of
  `lot12Shell.test.tsx` and `decks.test.tsx` run together, on the first
  run after the last touch-up of the deck list, did not
  reproduce in four following runs; the test name was not noted
  (truncated output). To be attributed at E if it comes back, with the lot's flakiness.
- **Screenshots**: `tests/visual-baseline/lot12-d2.spec.ts`, output in
  `docs/qa-baselines/lot12-d2/`: catalogue being loaded (list,
  desktop preview, mobile deckbuilder), legend on Decks, Search and Account,
  account menu, banner ready, waiting offline, then ready again
  after the replay, to be approved by the user. The banner there comes from a
  **real service worker update**: the script rewrites `dist-real/sw.js`
  by one line, asks for a check, then puts it back as it was; the new
  version installs, waits (`prompt` mode) and the banner goes from `ready` to
  `waiting` at the offline entry, then back to `ready` after the replay.
  A Playwright route is not enough, it does not see the browser's read of the
  script. This is the mechanism the E update e2e
  needs.
- **`data-testid`**: new `app-update-*`, `shortcuts-legend*`,
  `account-menu-shortcuts`, `catalog-loading*`; none gone (the
  census only flags `topnav-sync` and `sync-alert-link`, A11).

### Delivered at D3 (2026-11-19)

- **uvicorn access log turned off without touching the copied role**: the
  systemd unit receives `UVICORN_ACCESS_LOG=false` through `fastapi_backend_env`
  (`ops/gurchon_hall.yml`). uvicorn reads its options from the
  `UVICORN_*` variables (`auto_envvar_prefix`), and this value amounts to `--no-access-log`:
  checked on uvicorn 0.53 by calling its command line with and without the
  variable (`access_log` true, then false). The `service.j2` template of
  `fastapi_backend`, copied from Barrin without modification, stays as is.
  `LOG_LEVEL` is set too, through a playbook variable
  (`gurchon_log_level`, `INFO`), so that a change of level only asks
  for a `-e`. `LOG_FORMAT` keeps its default value (`json`). Standard
  output goes to journald line by line (the B3 handler is a
  `StreamHandler`, which flushes the stream at each line).
- **Backups pulled from the workstation (P6)**: `ops/fetch_backups.sh`, in
  WSL, with the playbook's ssh key. It lists the VPS copies by `ssh` (GNU
  `find … -printf '%s %f'`), keeps only the names matching
  `^vtes-[A-Za-z0-9-]+\.db$` (another name is never passed to `scp`),
  copies by `scp -p` those that are missing under a hidden name (`.NOM.part`),
  checks the announced size, then renames. Nothing is ever deleted, on one
  side or the other. Default folder `ops/sauvegardes/`
  (`ops/sauvegardes/staging/` with `--environment staging`), added to
  `.gitignore`: the copies carry addresses and password hashes.
  `ssh` in `BatchMode` (immediate failure without a key, which suits the
  scheduler), host and user read from `ops/hosts.ini`, `--dry-run`
  which writes nothing, `--destination` for another folder. The user's
  decisions on review: WSL only, hence no PowerShell version
  (a first `.ps1` writing was removed), the folder inside the repository,
  and nothing to install on the VPS that is not indispensable.
- **Atomic copy on the server side**: `scripts/compare_db.py backup` now writes
  under `.COPIE.part`, then renames; a copy that fails leaves
  nothing. Without that, a copy run during the 03:30 backup could
  take away a half-written copy, under a name that the next run
  would have held to be complete. The night backup and the
  pre-deployment one benefit together. Effect at the first deployment of v1.1:
  the pre-deployment backup of that run still uses the v1.0
  script, already in place on the VPS.
- **Trials**: `bash ops/fetch_backups.sh` run for real from WSL,
  first to a temporary folder, erased afterwards, then to
  `ops/sauvegardes/`: 3 copies brought over (the two night ones, the one before
  the 2026-11-17 deployment), in `0600` including under `/mnt/c`, dates
  kept, `integrity_check` at `ok` and revision `5f2b8e9d0c41` on all
  three; a second run copies nothing; `git status` does not see the
  folder. `ansible-playbook --syntax-check` passes. `jq` is not installed
  on the VPS, and nothing is added there: the guide filters the logs with
  `grep`, the JSON lines being compact.
- **`docs/reference/deploiement.md`**: four variables in the unit instead of two;
  “Logs” section (events and fields, what never appears there,
  `journalctl` filtered by `grep`, journald priority always `info` hence
  filter on `level`, `sync_report.py` on the VPS or on a copy);
  “Backups and restore” rewritten (second copy in
  `ops/sauvegardes/`, data a copy contains, Windows scheduled task
  that calls WSL, checking a copy with `compare_db.py snapshot`);
  checks to make after the v1.1 deployment. `ops/README.md`
  cites the script.
- **Left to the user**: register the scheduled task if they want a
  daily copy (command in the guide). The unit only changes on the VPS
  at the next run of the playbook (staging at F, then production).
- **Tests**: `backend/tests/test_compare_db_script.py`, two more tests
  (hidden name during the copy, then renamed, leftover of an interrupted copy
  overwritten; failed copy that leaves no file).

### Delivered at E (2026-11-20)

- **Survey of expected tests, back end side**: the list of “Expected tests
  (E)” was already covered by the B steps (57-operation matrix,
  password and its rate limiting, sessions, R15 on a populated database and
  offline, renewal on a simulated clock including the busy lock and
  the write outside the transaction of a `/sync` batch, startup refused,
  export and its isolation, logs, sorts): nothing to add. **3026 backend tests
  green and the 2 known `xfail`**, **99% of the lines of `app/`
  covered** (27 statements out of 4324), without CRAP regression, `ruff check`
  clean.
- **e2e of the lot** (`tests/e2e-real/support/lot12.ts`, called by
  `tests/e2e-real/lot12-compte.spec.ts` at 390 px and
  `tests/e2e-desktop-real/lot12-compte.spec.ts` at 1440 px, against the real
  back end), four scenarios at each width:
  - **session closed from another device**: the phone enters
    offline; a second context (another `User-Agent`, “Firefox on Android”)
    sees three sessions and closes the phone's, identified by its label
    (computed by `deviceLabel`, the application's function); when the
    network comes back, “Sign in again”, the same operation queued, no
    refusal; sign-in again, replay, collection entry;
  - **password changed on another device**: that device keeps its
    session and its list falls to one; the phone, with an empty queue, finds
    the sign-in screen on reload and gets in with the new
    password;
  - **export**: downloaded (`gurchon-hall-<nom>-<jour>.json`), reread as JSON,
    `format_version` at 1, revision, account, the collection entry made, a
    single “Moi”;
  - **update in `prompt` mode**, on a real service worker
    update (`dist-real/sw.js` rewritten by one line, the mechanism of the D2
    screenshots): offered, a version waiting in the registration; blocked
    by an offline entry (“once your entry is synchronised”, without a
    button); offered again after the replay; “Update” reloads
    the page (marker on `window` erased), no more waiting version, no more
    banner, session and entry kept. The file stays rewritten
    until the end of the scenario: put back earlier, the check that follows the
    reload would see a version different from the installed one and
    would offer a new update. The point the plan called the most
    delicate therefore passes as an e2e; it **does not fall back to a manual check
    at F**, which only keeps the check on the phone.
  The sign-ins stay under the limit of 5 per minute of each test's back
  end (four at most per scenario, fixture included).
- **Type checking of the tests** (added at E, the user's decision of
  2026-11-19): nothing under `tests/` was checked, vitest and Playwright
  transpiling without checking and `tsconfig.app.json` covering only `src/`.
  `tsconfig.test.json` (application rules, Node types, `src`,
  `tests` and both configurations), `@types/node` 22 as a development
  dependency (the Node version of the CI and the server), script
  `npm run typecheck:tests`, run after the front end lint by `run.ps1 test`,
  `run.sh test` and the CI; outside `tsconfig.json`, hence outside the build. The
  first run found **65 errors**, all in `tests/unit`, including
  two tests that checked nothing: `collectionCorrection.test.ts`
  built its operations with snake_case fields that
  `ops.stockUpsert` ignores (operations with `data: {}`), and `client.test.ts`
  called `/stock/{card_id}/{language_code}`, a path gone in Lot 4. The
  rest: stock writes without a set from before Lot 4 (`sync`,
  `stock`), factories behind their types (`deckVersions` of Lot 8,
  `failures` and `authRequired` of the sync status, search status,
  `CardSummary`), JSON conversions. Only change outside the tests: a
  JSDoc return type on `summarize` (`scripts/testid-census.mjs`).
- **Front end**: **1716 vitest tests over 97 files**, under coverage, without
  CRAP regression; **94.9% of the lines of `src/` covered** (93.4% of the
  statements, 86.6% of the branches, 91.6% of the functions, 214 files;
  e2e outside the measure, as since the CRAP score). Lint and `tsc` (application,
  Vite config, tests) clean.
- **`data-testid`**: closing reference
  `docs/qa-baselines/testids-lot12-cloture.txt`, **674 distinct static
  literals** (611 at the close of Lot 9), with `decks-filter` and
  `home-drafts` from the deck filters. Gone and justified:
  `topnav-sync` and `sync-alert-link` (A11, D5).
- **Full e2e**: `npm run test:e2e`, builds redone, **98 tests green**
  in 18 minutes (90 at the start of the lot, plus the 8 of the lot): 8 `chromium`, 51
  `real-backend`, 3 `desktop`, 36 `desktop-real-backend`. Those that D1, D5 and
  C1 had reworked (`lot6-comptes`, `lot5c-symetrie`, `navigation`,
  passes through the Account screen, service worker taking control) pass
  with the rest. Rerun after the deck filters (`a724558`), which came
  after this first run: again **98 tests green** (21 minutes).
- **vitest flakiness**: not reproduced. The full suite run five times
  under PowerShell from the front end folder, in `C:`, once under
  coverage (1716 tests) then four times without, after the deck filters
  (1720 tests): **five green runs, no isolated failure**; the D2 one
  (`lot12Shell.test.tsx` and `decks.test.tsx` together) is recorded as
  absent. A first series of four, launched by mistake from the repository
  root, ran without the front end configuration (143 files, without jsdom or
  `tests/setup.ts`, 582 failures): it measures nothing and is not counted. The limit of Lots 5c and 6
  remains to be attributed if it comes back, by rerunning with full output.
- **Remaining for F**: CLAUDE.md (including the census command, which still targets
  `testids-lot9-cloture.txt`), the A0 HTTPS readings, the
  renewal of a v1.0 session in production.

### Added outside the plan: deck list filters (2026-11-20)

The user's request, taken into the lot after E. Front end only: no API
route, no contract, no `/sync`, no migration, no Dexie version, the local
read already filtering by status (`DeckQuery.status`).

- **Five tabs in Decks** instead of three: **Played** (not archived,
  active and drafts: the former “In progress”, renamed), **Active**,
  **Drafts**, **Archived**, **All**. Each tab is a pair
  `state` × `status` (`FILTERS` of `DecksPage.tsx`). The row scrolls instead
  of wrapping (`.tabs--scroll`), although it fits at 390 px.
- **The tab stays in the address** (`#/decks?filtre=actifs|brouillons|archives|tous`,
  Played being the bare address; type `DecksFilter` of `app/routes.ts`).
  Unlike an intent (`action`), it is not consumed:
  `replaceDecksFilter` rewrites it without a history entry, so that a
  back navigation from a deck finds the tab again, which was not the case.
  `consumeIntent` keeps the tab when it removes the intent. The Decks tab
  of the navigation leads back to Played.
- **Workshop aligned**: the “In progress” list becomes “Played”; the
  “active decks” and “drafts” counters open the matching
  tab (`home-decks`, and `home-drafts`, until then not clickable).
- **Vocabulary collision accepted**: “Played” designates here the decks not
  archived, whereas Lot 8 uses “Decks played”, “played version” and
  “never-played deck” in the sense of “which has games”. The user's
  choice, against the proposal “In play” («En jeu»).
- **Renaming of the statuses put off to Lot 17** (the user's decision):
  `active` will become “Assembled” («Monté», “Montés” for the tab), a deck ready to
  play physically, and `draft` “In preparation”; labels only, codes
  unchanged. The three rules that the new meaning calls into question stay
  as they are until then: legality that blocks the move to `active`, the
  return to draft of “Update from VDB” (P7 of Lot 9), and a
  draft that reserves its real copies. The label “Draft” («Brouillon») does not
  promise the contrary and does not change. Noted in Lot 17 of `docs/roadmap.md` of
  CLAUDE.md. *Note of 2026-12-12: Lot 17 retained “Complete” («Complet») and not
  “Assembled”, for a status now computed (P11,
  `docs/lots/17-manques-assemblage/decisions.md`).*
- **Tests**: round trip of tabbed addresses (`routes.test.ts`), five
  tabs, rewritten address and tab opened from the address
  (`ui/decks.test.tsx`), links of the Workshop counters
  (`ui/home.test.tsx`); titles and comments of the e2e that named
  “In progress” updated, without a change of behaviour. **1720 vitest
  tests over 97 files**, without CRAP regression; lint and `tsc` clean.
  Two `data-testid` added (`decks-filter`, `home-drafts`), none gone
  compared with `testids-lot12-cloture.txt`.
- **Full e2e rerun** (`npm run test:e2e`, builds redone): **96 out of
  98** in 25 minutes, two failures unrelated to the change, each replayed
  three times in a row on the same build without failure. `chercher-ajout` (P12,
  `real-backend`): after `page.reload()` on Search, the click on the Decks
  tab did not leave Search within 5 s (click sent during the
  reload, the Decks page never rendered). `lot9-import-vdb` (list
  pasted offline, `desktop-real-backend`): Playwright process crashed
  (`0xC0000409`), before any check. Two instabilities of the
  e2e environment to watch, next to the vitest flakiness.

### Progress on F

Checklist settled on 2026-11-20, kept up to date as the release went along. The steps are in the order in which they are done. The commands come from [deploiement.md](../../reference/deploiement.md) and from this plan; the `ansible-playbook` commands are run from `ops/`, the `uv` commands from `backend/`.

#### 0. On the phone, before touching production (you)

These readings need a device still on v1.0: once v1.1 is deployed, it will be too late.

- [X] **A0 HTTPS readings**, doable right now on v1.0:
  - “Copy” of the VDB export writes to the clipboard;
  - answer of `persist()`;
  - Application panel: manifest, service worker *activated*.

  Result: “Copy” does write to the clipboard, the Application panel shows the manifest and a service worker *activated*. `persist()` returns **`persisted`** (`[offline] stockage persistant : persisted` in the console), read on `gurchon.spigushe.com` in the PWA installed on the Windows workstation, and likewise on `gurchon-staging.spigushe.com`; the phone's value was not read (it requires USB debugging).
- [X] **Keep the phone's v1.0 session**: do not sign out or sign in again until going to production. *Not held: the sessions read below had disappeared before the deployment (step 5).*
- [X] **Leave an offline entry in the queue** just before going to production (recommended). It will be checked that it replays without loss after the update (§3 of CLAUDE.md).
- [X] **Read the session's expiry in the database**, on the VPS:

  ```bash
  cd ~/projects/api-gurchon.spigushe.com/backend
  uv run python -c "import sqlite3; c=sqlite3.connect('vtes.db'); print(c.execute('select id, user_id, created_at, expires_at from auth_session').fetchall())"
  >>> [(1, 1, '2026-11-17 12:37:36.514852', '2026-12-01 12:37:36.514852'), (2, 1, '2026-11-17 12:39:22.076554', '2026-12-01 12:39:22.076554')]
  ```

#### 1. Preparation on this workstation (me, on your go-ahead)

- [X] Versions to `1.1.0` in `frontend/package.json` and `backend/pyproject.toml`, then the lockfiles. Contract re-exported: only its version changes, TS client unchanged.
- [X] **CLAUDE.md**:
  - header: state, test figures, 57 operations in the contract, fifteen revisions;
  - census command to `testids-lot12-cloture.txt`;
  - §7: five routes under `/moi`;
  - `docs/lots/12-consolidation/decisions.md` “Settled during Lot 12” and limits, deck filters included;
  - `docs/roadmap.md`;
  - [deploiement.md](../../reference/deploiement.md) if need be.
- [X] `run.ps1 test` green after these changes.

#### 2. Merge and staging (you)

- [X] PR #62 `lot12-consolidation` → `main`, CI green, merge.
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging`: R15 is applied there.
- [X] On `gurchon-staging.spigushe.com`, go through:
  - the Account screen: sessions, password, export;
  - Synchronisation, reached from Account;
  - the `?` legend;
  - the new Decks tabs;
  - the shell version at the foot of Account, compared with `/health`.
- [X] `prompt` mode to be seen on staging: a second run of the playbook after a trivial commit on `main` must display the banner. In production, v1.0 will move to v1.1 without a banner, one last time in `autoUpdate` (A6).

#### 3. Trial of R15 on a copy of production (you or me)

- [X] `bash ops/fetch_backups.sh` to bring back a recent copy.
- [X] On a **copy of the copy**:

  ```powershell
  $dir = "..\ops\sauvegardes\essai-r15"
  New-Item -ItemType Directory -Force $dir | Out-Null

  # copy of the copy (refuses to overwrite an existing file)
  uv run python scripts/compare_db.py backup ..\ops\sauvegardes\vtes-20261120T033000Z.db $dir\copie.db
  uv run python scripts/compare_db.py snapshot $dir\copie.db $dir\avant.json

  # migration, variable removed whatever happens
  $env:DATABASE_URL = "sqlite:///" + ((Resolve-Path $dir\copie.db).Path -replace '\\','/')
  try { uv run alembic upgrade head } finally { Remove-Item Env:DATABASE_URL }

  uv run python scripts/compare_db.py snapshot $dir\copie.db $dir\apres.json
  uv run python scripts/compare_db.py diff $dir\avant.json $dir\apres.json --same bundle card card_copy card_discipline_link card_printing card_printing_occurrence card_set card_translation card_type card_type_link clan deck deck_card deck_version deck_version_card deleted_deck_card discipline game language participation player sect sync_operation tournament tournament_deck_version user_account venue
  ```

  ```powershell
  copie écrite : ..\ops\sauvegardes\essai-r15\copie.db
  {"meta": {"alembic": ["5f2b8e9d0c41"], "integrity": "ok", "foreign_keys": []}, "rows": {"auth_session": 2, "bundle": 115, "card": 4212, "card_copy": 0, "card_discipline_link": 7880, "card_printing": 10131, "card_printing_occurrence": 11061, "card_set": 51, "card_translation": 856, "card_type": 14, "card_type_link": 4293, "clan": 47, "deck": 10, "deck_card": 350, "deck_version": 0, "deck_version_card": 0, "deleted_deck_card": 0, "discipline": 39, "game": 0, "language": 4, "participation": 0, "player": 1, "sect": 6, "sync_operation": 371, "tournament": 0, "tournament_deck_version": 0, "user_account": 1, "venue": 0}}
  INFO  [alembic.runtime.migration] Context impl SQLiteImpl.
  INFO  [alembic.runtime.migration] Will assume non-transactional DDL.
  INFO  [alembic.runtime.migration] Running upgrade 5f2b8e9d0c41 -> c4e8a1f2d7b3, Appareil et dernière utilisation des sessions
  {"meta": {"alembic": ["c4e8a1f2d7b3"], "integrity": "ok", "foreign_keys": []}, "rows": {"auth_session": 2, "bundle": 115, "card": 4212, "card_copy": 0, "card_discipline_link": 7880, "card_printing": 10131, "card_printing_occurrence": 11061, "card_set": 51, "card_translation": 856, "card_type": 14, "card_type_link": 4293, "clan": 47, "deck": 10, "deck_card": 350, "deck_version": 0, "deck_version_card": 0, "deleted_deck_card": 0, "discipline": 39, "game": 0, "language": 4, "participation": 0, "player": 1, "sect": 6, "sync_operation": 371, "tournament": 0, "tournament_deck_version": 0, "user_account": 1, "venue": 0}}
  auth_session                      2 ->      2  2 modifiée(s), colonnes {'last_used_at': 2, 'user_agent': 2}
  bundle                          115 ->    115  identique
  card                           4212 ->   4212  identique
  card_copy                         0 ->      0  identique
  card_discipline_link           7880 ->   7880  identique
  card_printing                 10131 ->  10131  identique
  card_printing_occurrence      11061 ->  11061  identique
  card_set                         51 ->     51  identique
  card_translation                856 ->    856  identique
  card_type                        14 ->     14  identique
  card_type_link                 4293 ->   4293  identique
  clan                             47 ->     47  identique
  deck                             10 ->     10  identique
  deck_card                       350 ->    350  identique
  deck_version                      0 ->      0  identique
  deck_version_card                 0 ->      0  identique
  deleted_deck_card                 0 ->      0  identique
  discipline                       39 ->     39  identique
  game                              0 ->      0  identique
  language                          4 ->      4  identique
  participation                     0 ->      0  identique
  player                            1 ->      1  identique
  sect                              6 ->      6  identique
  sync_operation                  371 ->    371  identique
  tournament                        0 ->      0  identique
  tournament_deck_version           0 ->      0  identique
  user_account                      1 ->      1  identique
  venue                             0 ->      0  identique
  révision ['5f2b8e9d0c41'] -> ['c4e8a1f2d7b3'] ; integrity_check ok ; foreign_key_check 0 écart(s)
  ```

- [X] `integrity_check` at `ok`, `foreign_key_check` empty, only `auth_session` gains its two columns.

#### 4. Release and production (you)

- [X] Before the tag, the day's two Dependabot updates go onto `main` (back end `f4aa179`, front end `606ad0f`, including jsdom 31), with the fix that jsdom 31 required (PR #66, `ddb2cf3`). The “Copies” field («Ex.») of the collection table went to `disabled` while saving; the `blur` that jsdom 31 and recent browsers then send gave the focus back to `<body>` instead of the cell. It goes to `readOnly`, with a test that holds back the write so as no longer to depend on the speed of the machine.
- [X] Tag `v1.1.0` on `main` (`ddb2cf3`), **full release, not as a pre-release**: `fastapi_backend` ignores pre-releases. Release “On the Qui Vive v1.1.0” published on 2026-11-20 at 12:20 UTC.
- [X] `ansible-playbook gurchon_hall.yml --tags backend` then `--tags frontend` (`--tags deploy` does not work).
- [X] Check that `vtes-avant-deploiement-<date>.db` exists in `~/backups/gurchon-hall/`. Rollback possible: `-e gurchon_release_tag=v1.0.0` and restoring that copy. Present: `vtes-avant-deploiement-20261120T122145Z.db`, already copied to the workstation.

#### 5. Checks in production

On the phone:

- [X] v1.1 installs, without a banner (last pass in `autoUpdate`, A6); the entry left in the queue is replayed without refusal or loss (12:25:04 UTC).
- [X] The already used IndexedDB database upgrades without loss.
- [X] Sign-in notes the device: the Account screen lists “Chrome on Windows” (“This device”) and “Chrome on Android” (“Close”), page footer “Application 1.1.0 · Server 1.1.0”.
- [X] **Renewal of a session more than 24 hours old**, to be read **after 2026-11-21 at 12:29 UTC** (13:29 in Paris): open the application on the phone, then rerun the command. Expected for `id` 2: `last_used_at` at the time of opening, `expires_at` at that time + 14 days (around 5 December).

  ```bash
  cd ~/projects/api-gurchon.spigushe.com/backend
  uv run python -c "import sqlite3; c=sqlite3.connect('vtes.db'); print(c.execute('select id, user_id, created_at, last_used_at, expires_at, user_agent from auth_session').fetchall())"
  >>> [(2, 1, '2026-11-20 12:29:02.300661', None, '2026-12-04 12:29:02.300661', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36'), (3, 1, '2026-11-20 12:29:33.601318', None, '2026-12-04 12:29:33.601318', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36')]
  ```

  There is **no v1.0 session** left: the planned reading (“the v1.0 session is renewed at its first request”) can no longer be made. The two sessions of 2026-11-17 read at step 0 still existed in the 03:30 UTC backup (step 3); a session without a device, opened by the v1.0 API on 2026-11-20 at 10:08 UTC, had replaced them before the deployment, then was closed after 12:29:02 UTC. The two remaining sessions were opened by v1.1 at 12:29. The renewal of a v1.1 session goes through the same code (`renew_session`: `last_used_at` absent, hence `created_at`, and `user_agent` never read): only the 24-hour delay remains to be waited for.

  **On 2026-11-21 at 14:34 UTC**, rerun the command: `last_used_at` must be at the time of opening, `expires_at` at that time + 14 days.

  ```bash
  cd ~/projects/api-gurchon.spigushe.com/backend
  uv run python -c "import sqlite3; c=sqlite3.connect('vtes.db'); print(c.execute('select id, user_id, created_at, last_used_at, expires_at, user_agent from auth_session').fetchall())"
  >>> [(2, 1, '2026-11-20 12:29:02.300661', None, '2026-12-04 12:29:02.300661', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36'), (3, 1, '2026-11-20 12:29:33.601318', '2026-11-21 14:31:31.319955', '2026-12-05 14:31:31.319955', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36'), (4, 2, '2026-11-21 12:45:27.837320', None, '2026-12-05 12:45:27.837320', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:159.0) Gecko/20100101 Firefox/159.0')]
  ```

  As expected. The renewal concerns the Chrome Windows session (`id` 3) and not the phone's (`id` 2), which has not been used since: `last_used_at` at 14:31:31 and `expires_at` 14 days later, at 2026-12-05 14:31:31. Session `id` 4, opened the same day, belongs to a second account and is not yet 24 hours old.

On the VPS:

- [X] The unit's environment cites `UVICORN_ACCESS_LOG=false` and `LOG_LEVEL=INFO`.

  ```bash
  systemctl show gurchon-api -p Environment --value | tr ' ' '\n'
  BACKEND_CORS_ORIGINS=https://gurchon.spigushe.com
  FORWARDED_ALLOW_IPS=127.0.0.1
  UVICORN_ACCESS_LOG=false
  LOG_LEVEL=INFO
  ```

- [X] `journalctl` shows only JSON lines (no uvicorn access line); each entry from the phone gives a `sync.batch` line followed by the `POST /sync`. `user_id` appears on the routes under session, not on the public routes; the paths are templates (`/decks/{deck_id}`).

  After a batch, the application rereads its mirrors (about fifteen `GET` within the second): `-n 5` no longer shows `sync.batch`. Look for the line with `grep`:

  ```bash
  journalctl -u gurchon-api -o cat --since today | grep -E '"route":"/sync"|sync.batch|Logging error'
  {"ts":"2026-11-20T12:25:04.923Z","level":"info","logger":"app.sync","event":"sync.batch","user_id":1,"batch_id":"2d2bb225-3399-4d8f-8a67-c4ab439eaf25","size":1,"applied":1,"replayed":0,"rejected":0,"rejected_by_code":{},"rejected_by_type":{}}
  {"ts":"2026-11-20T12:25:04.926Z","level":"info","logger":"app.access","event":"http.request","method":"POST","route":"/sync","status":200,"duration_ms":75.2,"user_id":1}
  {"ts":"2026-11-20T12:38:34.374Z","level":"info","logger":"app.sync","event":"sync.batch","user_id":1,"batch_id":"0a07e6c9-acbc-49d5-ae8a-0794f2bab472","size":1,"applied":1,"replayed":0,"rejected":0,"rejected_by_code":{},"rejected_by_type":{}}
  {"ts":"2026-11-20T12:38:34.378Z","level":"info","logger":"app.access","event":"http.request","method":"POST","route":"/sync","status":200,"duration_ms":51.9,"user_id":1}
  {"ts":"2026-11-20T12:38:56.928Z","level":"info","logger":"app.sync","event":"sync.batch","user_id":1,"batch_id":"6beafadc-e797-4ec7-9770-fe674679c28f","size":1,"applied":1,"replayed":0,"rejected":0,"rejected_by_code":{},"rejected_by_type":{}}
  {"ts":"2026-11-20T12:38:56.931Z","level":"info","logger":"app.access","event":"http.request","method":"POST","route":"/sync","status":200,"duration_ms":25.1,"user_id":1}
  {"ts":"2026-11-20T12:38:58.099Z","level":"info","logger":"app.sync","event":"sync.batch","user_id":1,"batch_id":"0f3b14d9-8e21-47d9-9aee-7f64cd637552","size":1,"applied":1,"replayed":0,"rejected":0,"rejected_by_code":{},"rejected_by_type":{}}
  {"ts":"2026-11-20T12:38:58.101Z","level":"info","logger":"app.access","event":"http.request","method":"POST","route":"/sync","status":200,"duration_ms":15.0,"user_id":1}
  ```

  The 12:25:04 batch is the entry left in the queue before the deployment; the next three are entries made for this reading.

- [X] `sync_report.py` run (before then after the three entries of the reading: 372 then 375 operations, all applied, no refusal).

  ```bash
  uv run python scripts/sync_report.py vtes.db

  Journal /sync de vtes.db, du le début à aujourd'hui
  Opérations tranchées : 372 (appliquées 372, refusées 0)
  Premier verdict : 2026-11-17 17:19:11.728564 UTC ; dernier : 2026-11-20 12:25:04.878199 UTC
  Aucun refus sur la période.

  Par jour (UTC) :    appliquées  refusées
    2026-11-17         259         0
    2026-11-19         112         0
    2026-11-20           1         0
  ```

  The header writes «du le début» (“from the the beginning”) when `--since` is missing; left as is (decision of 2026-11-20).

- [X] **On 2026-11-21**, `bash ops/fetch_backups.sh` copies the night's backup (`vtes-20261121T0330…Z.db`), and no `.vtes-*.db.part` is left lying around. The pre-deployment copy (`vtes-avant-deploiement-20261120T122145Z.db`) is already on the workstation.

#### 6. Closing (me)

- [X] Results of the readings recorded in CLAUDE.md, known limits included; status of the lot and of `docs/roadmap.md` moved to “closed” (2026-11-21).
- [X] Tag and release aligned with the repository: `v1.1.0` targets `ddb2cf3`, head of `main` at deployment, full release “On the Qui Vive v1.1.0” published on 2026-11-20 at 12:20 UTC. The Lot 11 limit is settled.

## Expected tests (E)

Back end:

- authorisation matrix at 57 operations: 401 without session on the five
  routes, 404 for another account's session;
- password: wrong current one in 422 (and never 401), new one refused by the
  rules in 422, other sessions closed and current one kept, old
  password refused at the next sign-in, rate limiting;
- sessions: list without the expired ones or those of another account, `current`
  set on a single row, 409 on the current one, “all the others”;
- R15: round trip on a database populated by the fixtures, offline upgrade
  (`--sql`), `user_agent` cut at 256 characters;
- renewal (A10), simulated clock: nothing before 24 hours; beyond,
  expiry pushed back and cookie set again with the remaining duration; 90-day
  cap never exceeded; session expired after 14 days without use;
  startup refused if `SESSION_IDLE_DAYS` exceeds `SESSION_MAX_DAYS`;
  `last_used_at` NULL treated as `created_at`; busy lock, request
  served without renewal; no renewal written inside the
  transaction of a `/sync` batch;
- export: content by domain, isolation between two accounts, deleted decks
  present with their frozen list, every private table covered;
- logs: JSON shape, path template, no body or secret, `/sync`
  summary by code; `sync_report.py` on a fabricated journal;
- sorts: shared case table on `GET /cartes`, `/stock`, `/decks`.

Front end:

- `useAppUpdate`: banner according to the queue (pending, refused, empty), “Later”;
- device label derived from the `User-Agent` (pure function, case table);
- mirror sorts on the shared table;
- Account screen: forms, offline states, error messages;
- top bar with four tabs, `G S` which still opens Synchronisation,
  no tab of the tab bar highlighted on `#/synchronisation`, Workshop
  alert without link and with its hint, account “Synchronisation”
  row and its meta according to the queue (A11).

e2e against the real back end, at both widths:

- a session closed from a second context: the other device goes to
  “Sign in again” and its queue waits without loss (pattern of
  `lot6-comptes.spec.ts`);
- password change, then sign-in again of the other context with the
  new one;
- export downloaded and readable;
- update in `prompt` mode on a build served with its service worker:
  two successive builds, an offline entry in the queue, banner blocked, then
  offered after the replay. The most delicate of the lot; if it proves too fragile
  as an e2e, it goes to a manual check at F, and the plan will say so.

vitest flakiness: the full suite run five times under PowerShell in
`C:\`; a failure is attributed to a test or recorded as absent.

## Risks and points of attention

- First migration on the production database. R15 is an `ADD COLUMN`
  without conversion, the simplest possible, but it is the dress rehearsal
  of Lot 14: backup, trial on a copy, comparison, then production.
- A single deployment for everything (P7). Without v1.0.1, v1.1.0 combines the
  first run on an ordinary release, the first migration in
  production and the service worker's switch to `prompt` mode. If something
  breaks at F, the cause is less easy to isolate. Hence the staging of the complete
  lot and the trial of R15 on a copy before production, and a
  `vtes-avant-deploiement-…` backup taken by the playbook to go back to v1.0.0.
- A badly wired `prompt` mode may freeze a version. If `applyUpdate`
  does not reload, or if the banner never shows, a device stays on
  the old shell without anyone noticing. `/health` already gives
  the API version, but the shell displays its own nowhere:
  D1 adds it at the foot of the Account screen (injected at build time from
  `package.json`), which allows comparing the two at F, on two
  devices.
- Logs and personal data. A log line must never
  carry an address, a password, a token, a body or a search
  text. The tests enforce it, and the B3 review checks it.
- Folded sorting and performance. `ORDER BY fold_text(name)` calls Python
  for each row; measure before and after on the complete catalogue.
- A longer session is a stolen cookie usable for longer.
  The 90-day cap, expiry after 14 days without use and
  closing a session from the Account screen bound this risk; rate
  limiting and the hashing of the token in the database do not change.
- A read that writes. The renewal is the first write on
  the path of an authenticated read. If it were badly isolated, a `GET`
  could wait for the lock of a `/sync` batch, or fail: A10 forbids it,
  and the E tests check it.
- The device label sometimes lies. A `User-Agent` can be forged and
  some browsers reduce it: the label helps to recognise, it
  proves nothing, and the screen does not present it otherwise.
- **OneDrive**: the Lot 4 precautions (uv in copy mode, Playwright which ignores
  files not rewritten) still apply; an e2e run is only green with
  the right number of tests.

## Lot completion criterion

- P1 to P10 settled and recorded; a v1.0 session
  renewed in production at its first request (expiry reread in the database); HTTPS readings made (clipboard,
  `persist()`, upgrade of an existing database);
- the five routes delivered, contract and client regenerated, authorisation
  matrix up to date; R15 applied in production after a trial on
  a copy;
- Account screen, update banner, `?` legend and catalogue state
  delivered at both widths on the D0 handoff, deviations recorded, approved
  on screenshots;
- the two CSS fixes of the brief applied (D4), before and after screenshots
  in support;
- Synchronisation reached from the Account screen, and no longer from the top
  bar, the tab bar or the Workshop alert (A11, D5), at both widths;
- JSON logs in production, readable by `journalctl -u gurchon-api`;
  `sync_report.py` run once on the served database;
- backups copied off the VPS according to P6, procedure in
  `docs/reference/deploiement.md`;
- backend tests, vitest, e2e green, CRAP references empty, no
  `data-testid` gone without justification;
- v1.1.0 cut as a full release and served, tag and release aligned with
  the repository (Lot 11 limit settled); checked on a phone over
  HTTPS, update in `prompt` mode included;
- CLAUDE.md up to date (header, §7, `docs/lots/12-consolidation/decisions.md` “Settled during Lot 12” and
  known limits, `docs/roadmap.md`).
