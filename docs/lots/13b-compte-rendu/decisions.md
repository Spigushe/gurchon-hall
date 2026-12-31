# Decisions: Tournament report (v1.2.1)

> Status: closed on 27/11/2026, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation retouched on 2026-11-29
> Lot: Tournament report (v1.2.1)
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullet points) was retouched on 2026-11-29. A decision replaced since then stays in it, with its
“*Amended*” or “*Settled*” of the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during the Report lot (P1 to P12 settled by the user on
2026-11-23 at step A0, print handoff received the same day; plan and deviations in
`docs/lots/13b-compte-rendu/plan.md`, which is authoritative for the detail, handoff in
`docs/lots/13b-compte-rendu/handoff/COMPTE-RENDU.md`):

- A fixed template, modified through the notes (P1, P2). The report has no
  text of its own: it lays out the tournament, its games and their notes, which are edited
  in place from the preview (`tournament.update`, `game.update`). Notes stay
  plain text, line breaks kept.
- The server freezes (P5, P6). “Update” queues a `tournament.update`
  carrying `report: {action: "update"}`; the server builds the snapshot from the
  database on application, in queue order, and only cuts a version if it
  differs from the last one. Amendment of A1: no new `/sync` type, which would have
  forced R17 to recreate `sync_operation` in production. A version cut moves
  `tournament.updated_at` forward so that the mirror rereads the tournament.
- Offline preview. `buildPreview` builds the same snapshot from the
  mirror; a queued game takes the deck's current list there. The comparison with
  the last version (`sameSnapshot`) is only an offline estimate.
- **Notes on opponents optional (P4)**, in the report's options,
  false by default; the option travels with the update request, so it can be set
  offline. Venue public without its notes; opponents' names always public.
- Link (P8, P9). Only one per report, with the Lot 13 token, created online
  after a first version, purged from the report or from “Shared
  reports” in the Account screen. Earlier versions shown only if
  the author allows it, chosen in the page: never `?v=` in an address.
- Deletion (P10). A tournament cannot be deleted as long as it has a report
  (409, `conflict` through `/sync`); `report: {action: "delete"}` deletes it.
- PDF by printing (P6, P11, P12). Two sibling blocks: the screen template
  (`.cr-screen`, `ReportView`, the one read and shared in the application) and the
  printed page (`.cr-print`, `ReportPrint`, template A “Sheet” of the handoff,
  `features/report/reportPrint.css`). The footer (tournament, version, date, site,
  “Page n / N”) and the banner of a preview or of an earlier version go through
  an `@page` rule written by the component. Labels of the handoff, on screen too:
  capitalised dates with “1er”, scores without “no GW”.
- **Dexie version 8**: `reportVersions` store (key `<tournoi>:<numéro>`), added
  without a key change; `TournamentRow.report` read in the tournament detail.
- **Account export in form 3**: the reports and their versions, without token.
- **`data-testid`**: closing baseline
  `docs/qa-baselines/testids-compte-rendu-cloture.txt` (825 distinct static
  literals, 768 at the close of Lot 13), none disappeared.
- **Delivery**: user decision of 2026-11-23, v1.2.1 takes in all the
  changes of the `issue71-compte-rendu` branch (image on hover, VDB type
  order, report), instead of a corrective v1.2.1 followed by a v1.3. Dependabot
  PR #64 (`@types/node` 22 → 26) went into it too, with no effect at runtime
  (the VPS and the CI stay on Node 22).
- **Issue #71, feedback of 2026-11-26**: on phone, tapping anywhere on the
  line of a shared list opens the image, except a control and, in revision, the
  quantity (`wholeRow` of `CardNamePreview`, `cardRowTrigger.ts`); a mouse click
  on the line does nothing.
- **Write scenarios on staging only** (user instruction of
  2026-11-26, for every future release to production): creating, cutting, sharing or purging
  to check is done on `gurchon-staging.spigushe.com`. In production, the
  checklist sticks to read-only readings (`/health`, unknown token,
  logs, page footer) and to the user's real entries, such as the entry
  left in the queue for the update banner (`docs/reference/deploiement.md`).

Applied on 2026-11-26 (release of v1.2.1 to production, step F; checklist and
full readings in “Progress on F” of `docs/lots/13b-compte-rendu/plan.md`):

- **Preparation**: versions at 1.2.1, contract re-exported (only its version changes),
  seven e2e left behind by the lot brought back in line (Dexie version 8, export in
  form 3, tap of issue #71); visual check of the screens and of
  printing done by the user on `run.ps1 preview`, at both widths.
- **Staging first**: R17 applied; test tournament, v1 then v2 after a modified
  note, no v3 without a change; link opened without an account, earlier
  versions shown according to the setting, without `?v=`; two purges; deletion of the
  tournament refused as long as it has a report; card preview of issue #71 at
  both widths; then, after the release to production, notes modified and update
  requested in airplane mode, version cut on return of the network with the right lists,
  and printing to PDF on Chrome Android and Chrome Windows, from the application and
  from the public page.
- **R17 tried on a copy of production** (backup from the night of
  2026-11-25, `compare_db.py`): the 30 existing tables identical row by row
  (11 decks, 387 rows, 2 accounts, 1 link, 417 journal operations, no
  tournament), `integrity_check` `ok`, `foreign_key_check` empty; on a second
  copy, thrown away afterwards, a disposable account cuts a version, reads it without a cookie, and
  the downgrade is refused.
- **Tag `v1.2.1` on `a9573ea`** (merge of PR #74), full release,
  `--tags backend` then `--tags frontend`; pre-deployment backup present
  and copied to the computer; production database intact. R17 is the third
  revision applied in production.
- **On the phone**, from v1.2.0 with an entry queued: the banner waits for
  the queue then offers the update, entry replayed without refusal or loss, IndexedDB
  database upgraded to version 8, opening in airplane mode, footer “Application 1.2.1 ·
  Server 1.2.1”.
- **From the computer**: `/health` at `1.2.1`, `/comptes-rendus/zzzzzzzz` 404
  “Report not found.” without `Set-Cookie`.

Known limits at the close of the Report lot:

- **Notes on an opponent cannot be entered anywhere** (*settled in v1.2.2*,
  “Note” field per table line): no screen has written
  `participation.notes` since Lot 7 (the game form keeps those that
  exist and creates each line without a note). The option “Include notes on
  opponents” works, but has nothing to publish. A “Note” field per table
  line is planned in v1.2.2 (user decision of 2026-11-26).
- **Never used in production**: production had no tournament at
  deployment; the real journey will be checked at the first tournament entered.
- **The offline preview is an estimate**: `buildPreview` and `build_snapshot`
  have no common table of cases, and “nothing has changed” is judged on the mirror;
  the server alone decides that a version is cut.
- **A version points to the Lot 8 decklist versions**: after “Freeze on the
  current list”, you have to “Update” the report to see the new
  list.
- **Deviations of the template**: “+F” in the format as soon as a final appears in the report
  (the tool does not know of a final that I did not play); free name of a deck at the table
  in quotation marks, even for one of my decks that was lent.
- **Printing checked on Chrome only** (Android and Windows); Safari on iOS
  goes through sharing and was not tried.
- **nginx logs**: as for the Lot 13 lists, the full path
  `/comptes-rendus/<jeton>` appears there; the API's only have the template.
- **vitest instability under load** (`decks.test.tsx`, one failure in one run,
  green alone), of the same nature as in previous lots.
- **Reference tests**: `backend/tests/test_tournament_reports.py`, R17 section
  of `test_migrations.py`, authorisation matrix; client side
  `tests/unit/features/report/`, `CardNamePreview.test.tsx`; e2e `compte-rendu`
  and `issue71-apercu-carte` at both widths against the real backend.
