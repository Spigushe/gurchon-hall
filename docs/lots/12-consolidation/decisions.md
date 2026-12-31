# Decisions: Lot 12, Consolidation (v1.1.0)

> Status: closed on 2026-11-21, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Lot 12, Consolidation (v1.1.0)
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullets) was touched up on 2026-11-29. A decision replaced since then stays here, with its
“*Amended*” or “*Settled*” note from the time. What holds today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it stood at commit `5376a8c`.

Settled during Lot 12 (P1 to P10 settled by the user on 2026-11-18, design decisions
A1 to A11, deck filters added on 2026-11-20; plan, step-by-step deliveries and
deviations in `docs/lots/12-consolidation/plan.md`, which is authoritative for the
detail, handoff in `docs/lots/12-consolidation/handoff/LOT12.md`):

- No v1.0.1 (P7). v1.1.0 realigns tag and release; it combines the first run of the
  playbook on an ordinary release, the first migration in production (R15) and the
  service worker's switch to `prompt` mode. Hence, at F, the staging of the whole lot
  on `main` and the trial of R15 on a copy of the served database.
- Sliding sessions (P10, A10). 14 days without use, 90 days at most after sign-in
  (`SESSION_IDLE_DAYS`, `SESSION_MAX_DAYS`), against a fixed 14 days in Lot 6; the
  cookie remains the transport. `current_session` renews a session whose last use is at
  least 24 hours old, in a short separate write, under a `busy_timeout` lowered to
  250 ms: a busy lock skips the renewal, never the request, and the write is committed
  before the `BEGIN IMMEDIATE` of a `/sync` batch. The token does not change (a
  rotation would have complicated two tabs and a queue replayed at the same moment). A
  setting where the idle duration exceeds the cap makes startup refuse. A v1.0 session
  is renewed on its first request.
- Session list (P1, R15). Device noted at sign-in (`user_agent`, without IP address)
  and last use to the day; the client derives a label from it (“Chrome on Android”,
  `deviceLabel.ts`), “Unknown device” failing that. Closing a session happens without
  confirmation, “Close all others” asks for one; the current session is only closed by
  signing out, the only action that purges the local database (409 otherwise).
- Password (P2). Changing your password closes the other sessions and keeps the current
  one; a wrong current password returns 422 and never 401, which a client would read as
  a lost session. `manage_accounts.py set-password` still closes everything.
- Export by the server (P3, A4). `GET /moi/export`, online only: the database has the
  deleted decks and all the played versions, which the mirror does not. One function
  per domain, each with a mandatory `user_id`; a test fails on any table with `user_id`
  that is neither exported nor excluded by decision (`auth_session`, `sync_operation`).
  An entry still in the queue is not in it, and the screen says so. No import of an
  export: it is a readable backup.
- Observability (P4, A5). One JSON line per request (`http.request`: method, route
  template, status, duration, account) and per `/sync` batch (`sync.batch`: outcomes,
  refusals by code and by type), written by a pure ASGI middleware and by `apply_batch`
  after the `COMMIT` (`app/observability.py`). Never a raw path, a body, an address, a
  password, a token, a search text or a deck name. `LOG_LEVEL`, `LOG_FORMAT` (`json`,
  `text` in development). uvicorn access log turned off in the unit by
  `UVICORN_ACCESS_LOG=false`, without touching the copied role. `scripts/sync_report.py`
  reads `sync_operation` read-only. No admin route and no external collector.
- Service worker in `prompt` mode (P5, A6). The “new version” banner waits for pending
  operations (“It will be installed once your 3 entries are synchronised”, without a
  button), and only warns for refused ones, which can stay for weeks; “Later” hides it
  until the next start. Generic store `AppUpdateStore` and hook `useAppUpdate` in
  `offline/`, with no logic in the banner; a safety net that forces a reload 10 s after
  installation if the service worker has not taken over. Transition: a v1.0 device is
  in `autoUpdate` and installs v1.1 on its own, one last time.
- Folded sorts (A7). Folded name, then raw name, then the previous keys, on the API
  side (`folded_order`) and on the mirror side (`compareFolded`,
  `offline/core/foldText.ts`), on a shared case table
  (`backend/tests/fixtures/folded_sort_cases.json`). Measured cost: the page of 200
  cards goes from 65 to 126 ms; accepted, an index on `fold_text(name)` requiring the
  function on every connection that writes `card`.
- Catalogue being loaded (A8, amended). Tracked while the catalogue is being read
  (`useCatalog().loading`, `isCatalogLoading`), and not during the Dexie transaction,
  which only lets you see the before or the after.
- Shortcut legend (P8). `?` on desktop, or “Shortcuts” in the account menu; no
  hand-written list: each `useKeyboardShortcuts` publishes its labelled shortcuts,
  mounted and active, in a registry, so that the legend only shows what works. The
  other shortcuts are suspended while it is open.
- **Synchronisation from the Account screen (A11)**, requested by the user: no more tab
  in the top bar or link in the Workshop alert (reverses Lot 5c), a “Synchronisation”
  row in Account with the queue state, a “← Account” back link; `G S` and the top bar
  alert remain.
- **Account screen (P9)**, on a Claude Design handoff: two columns on desktop; on
  mobile, sign out leaves the top bar for the Account screen, on desktop the account
  menu moves up into the top bar (deviations 1 and 2 from the handoff, kept); version of
  the shell (`__APP_VERSION__`, injected at build time) and of the API in the footer.
- Backups pulled from the workstation (P6). `ops/fetch_backups.sh`, in WSL, without
  installing anything on the VPS; nothing is ever deleted; copied under a hidden name
  then renamed, on both sides (`compare_db.py backup` also writes to `.part`).
- **Two CSS fixes from the brief (D4)**: `.underline-field` without the browser's
  border, `.btn-ghost` and `.chip-action--text` without its background or border.
- **Type checking of the tests** (`tsconfig.test.json`, `npm run typecheck:tests`,
  in `run.ps1 test` and the CI): 65 errors on the first run, including two tests that
  checked nothing.
- **Deck list tabs** (added outside the plan on 2026-11-20): Played (not archived, the
  former “In progress”), Active, Drafts, Archived, All; the tab stays in the address
  (`#/decks?filtre=…`), rewritten without a history entry and not consumed as an
  intent; the Workshop counters open the matching tab. “Played” collides with the Lot 8
  vocabulary (“never-played deck”), the user's choice. Renaming the statuses is put off
  to Lot 17 (`docs/roadmap.md`).
- **`data-testid`**: closing reference `docs/qa-baselines/testids-lot12-cloture.txt`
  (674 distinct static literals, 611 at the close of Lot 9); gone and justified,
  `topnav-sync` and `sync-alert-link` (A11).

Applied on 2026-11-20 (release of v1.1.0, step F; checklist and full readings in
“Progress on F” of `docs/lots/12-consolidation/plan.md`):

- **Staging first**: R15 applied on `gurchon-staging.spigushe.com`, Account screen,
  Synchronisation, `?` legend and Decks tabs gone through, `prompt` mode banner seen
  after a second run of the playbook.
- **R15 tried on a copy of the served database** (the night's backup, `compare_db.py`):
  the 27 other tables identical row by row, only `auth_session` gains its two columns,
  `integrity_check` at `ok` and `foreign_key_check` empty. This is the first revision
  applied in production.
- **Before the tag**, the day's two Dependabot updates, including jsdom 31, with a fix
  (PR #66): the “Copies” field («Ex.») of the collection table goes from `disabled` to
  `readOnly` while saving, failing which the `blur` sent by jsdom 31 and recent browsers
  gave the focus back to `<body>`.
- **Tag `v1.1.0` on `ddb2cf3`**, full release “On the Qui Vive v1.1.0”,
  `--tags backend` then `--tags frontend`; pre-deployment backup present and copied to
  the workstation.
- **On the phone**: v1.1 installs without a banner (last pass in `autoUpdate`), the
  entry deliberately left in the queue is replayed without refusal or loss, the
  IndexedDB database in service upgrades without loss, the Account screen lists “Chrome
  on Windows” and “Chrome on Android”, footer “Application 1.1.0 · Server 1.1.0”.
- **Renewal read on 2026-11-21**: the session opened on 2026-11-20 at 12:29 UTC on
  Chrome Windows, reopened at 14:31 UTC, has `last_used_at` at 14:31 and `expires_at`
  at 2026-12-05 14:31, that is 14 days later; no v1.0 session remained for the planned
  reading (limit below).
- **On the VPS**: unit with `UVICORN_ACCESS_LOG=false` and `LOG_LEVEL=INFO`,
  `journalctl` in JSON lines only (a `sync.batch` before each `POST /sync`, route
  templates, `user_id` on routes under session only); `sync_report.py` at 375
  operations, all applied, no refusal; `ops/fetch_backups.sh` copies the backup of the
  night of 2026-11-21 without leaving a `.part`.

Known limits at the close of Lot 12:

- **The device label sometimes lies**: a `User-Agent` can be forged and some browsers
  reduce it; it helps to recognise, it proves nothing.
- **A longer session is a stolen cookie usable for longer**, bounded by the 90-day cap,
  expiry after 14 days without use and closing from the Account screen.
- **`prompt` mode can only be checked in production at the next update**: v1.0
  installed v1.1 in `autoUpdate`, without a banner, as expected. The banner was seen on
  staging, after a second run of the playbook, and an e2e covers it on a real service
  worker update. *Checked in production at v1.2.0 (2026-11-22)*: on the phone, the
  banner waited for the queued entry, then offered the update once the entry was
  synchronised.
- **Renewal of a v1.0 session never observed in production**: none remained at
  deployment. The renewal of a v1.1 session goes through the same code and was read;
  the tests cover the case of a session without `last_used_at`.
- **`persist()` not read on the phone** (USB debugging would be needed): `persisted`
  on the Windows workstation, in production as on staging.
- **Folded sort slower** on the server side (about one second more for a full read of
  the catalogue).
- **e2e instabilities** noted on the last run, unrelated to the lot and not reproduced
  in three runs: `chercher-ajout` (click sent during a reload) and `lot9-import-vdb`
  (Playwright process crashed). The vitest flakiness of Lots 5c and 6 did not come back
  in five full runs.
- **Reference tests**: `backend/tests/test_lot12_contract.py`,
  `test_lot12_account_sessions.py`, `test_lot12_account_export.py`,
  `test_lot12_observability.py`, `test_lot12_folded_sort.py`, “Lot 12” section of
  `test_migrations.py`; client side `accountPure.test.ts`, `foldedSort.test.ts`,
  `appUpdate.test.tsx`, `registerServiceWorker.test.ts`, `shortcutLegend.test.ts`,
  `tests/unit/ui/account.test.tsx` and `lot12Shell.test.tsx`; e2e `lot12-compte` at
  both widths against the real back end (session closed from another device, password
  changed elsewhere, export, `prompt` mode update blocked by an offline entry).
