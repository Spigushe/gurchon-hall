# Decisions: Lot 13c, Usage feedback (v1.2.2)

> Status: delivered, in production since 2026-11-28, text copied on 2026-11-28 from the “Decisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: v1.2.2, Usage feedback
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Issues #72 and #73, described as open further down, were closed on 2026-11-28 at
the production release (21:12 UTC on GitHub).

This text is frozen in substance: only its punctuation (em dashes, bold in bullet
points) was touched up on 2026-11-29. A decision replaced since then stays in it, with its
“*Amended*” or “*Settled*” note from the time. What holds today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during v1.2.2 (content fixed by the user on 2026-11-26, P1 to P3
settled and A8 amended on 2026-11-27; plan, decisions and deviations in
`docs/lots/13c-retours-usage/plan.md`, which is authoritative for the detail):

- Dependabot updates taken on board (step 0). The open PRs (#75, #76, #77)
  enter the branch by merging their head, before the code, so that a single
  test pass validates them with the rest and a single release ships them.
- Legality without manual recalculation (issue #72). No click on the badge, no `R`, no
  “recalculate” on mobile: `useDeckLegality` reruns on a fingerprint of the
  composition read from the mirror (`deckLegalityVersion`, pending state, status,
  card × quantity), so that a deck modified on another device is re-read as soon
  as the mirror reflects it. “Legal” / “Illegal” label, reasons on hover on
  desktop and on tap on the phone, a single badge (`DeckLegalityBadge`) at both
  widths; `DeckLegalityPanel` and `DeckLegalityTag` disappear. A played version
  says “Illegal on 24 October” (P1). On a read error, you modify the deck.
- Products in a list (issue #73). A `<select>` grouped by set, most recent
  first, read by a single `GET /bundles` (`groupBundles`).
- Table notes (P2, A7, A8). A “Note” field per table row, mine
  included: it describes what concerns only me (the opening draw), where the
  game notes recount how it unfolded. In the report, my note goes behind an
  “Include my table notes” checkbox, ticked by default, a server setting since the server
  builds the snapshot (R18); the shape of the snapshot does not change.
- Report screen redone (handoff `COMPTE-RENDU-ECRAN.md`, added on
  2026-11-27). On desktop, the report and a non-sticky settings panel
  (P5); on the phone, a version bar and a Settings sheet, which receives
  printing (P6); toggles through `Switch`, version badge on the owner's
  screen, result as a grid, one row per seat. The public page follows
  (`ReportView`), the printed page does not change layout.
- Display name (P4, A9 to A12). Rather than choosing between “Me (@pseudo)” and
  a badge repeating it, the Account screen sets a display name (R19, `PATCH /moi`).
  It goes into the snapshot (`my_display_name`, omitted from the canonical text when it is
  null, so that a version from before v1.2.2 does not appear changed): a version
  keeps the name of its time. My row carries this name, failing that `@pseudo`, failing
  that “Me”, with the “Me” badge except in that last case. The name is on a single
  line: a control character returns 422.
- **`data-testid`**: closing reference `docs/qa-baselines/testids-v1.2.2-cloture.txt`
  (834 distinct static literals, 825 at the closing of the Report lot);
  gone and justified, the six of the mobile legality panel (`legality-panel`,
  `legality-verdict`, `legality-badge`, `legality-crypt`, `legality-library`,
  `legality-refresh`) and `deck-legality-refresh`, now `deck-legality-toggle`.

Applied on 2026-11-28 (release of v1.2.2, step F; checklist and full records
in “Progress of F” of `docs/lots/13c-retours-usage/plan.md`):

- **Dependabot put back into ancestry**: the commit that took up PRs #75, #76 and #77
  had only one parent, so that GitHub would not have marked them as merged. A
  `-s ours` merge of their three heads (`301cd95`, without changing the content) made
  them ancestors of the branch.
- **Staging on the branch, before the PR**, so that a fix found there goes into the
  same PR: R18 then R19 applied, v1.2.1 report updated without
  cutting a version, then the write scenarios (#72, #73, table notes entered
  in aeroplane mode, the two report checkboxes, display name, public page and
  printing on Chrome Windows and Chrome Android).
- **Three pieces of feedback, fixed on the branch**: on the phone, the “Legal” badge
  carried the default `<button>` border (CSS only); the card image on
  hover or tap was missing on the played list of the report (`CardNamePreview`
  wired into `ReportView`, as on a shared list); on desktop, the “Report”
  button of a tournament's detail moves next to “Edit”.
- **R18 and R19 tried on a copy of production** (nightly backup of
  2026-11-27, `compare_db.py`): the 30 other tables identical row by row
  (12 decks, 421 rows, 7 accounts, 464 operations in the journal, no tournament),
  `display_name` null everywhere, `integrity_check` at `ok`, `foreign_key_check` empty; on
  a second copy, thrown away afterwards, a disposable account sets its name and cuts two
  versions, and the downgrade is refused before any modification.
- **PR #78 merged by merge commit, tag `v1.2.2` on `e68a3a7`**, full
  release, `--tags backend` then `--tags frontend`; pre-deployment backup
  present and copied back to the workstation. R18 and R19 are the fourth and fifth
  revisions applied in production; PRs #75, #76 and #77 are marked
  merged.
- **On the phone**, from v1.2.1 with an entry queued: the banner waits for
  the queue then offers the update, entry replayed without refusal or loss,
  IndexedDB database still at version 8, opening in aeroplane mode, footer “Application 1.2.2 ·
  Server 1.2.2”; read-only, a deck shows its verdict without a click and
  “Add a product” its list.
- **From the workstation**, read-only: `/health` at `1.2.2`, `/comptes-rendus/zzzzzzzz`
  and `/listes/zzzzzzzz` as 404 without `Set-Cookie`, no error in `journalctl`.

Known limits at the closing of v1.2.2:

- **Issues #72 and #73 still open** on 2026-11-28: closing them is up to
  the user.
- **My table note is public by default** on a shared report, as long as the
  “Include my table notes” checkbox stays ticked (P2, A8); an opponent's note,
  for its part, stays private by default.
- **Legality still requires the network**, as do the product list and the setting
  of the display name; a deck modified on another device is only re-read once the
  mirror has been refreshed.
- **R18 converted no real row**: `tournament_report` was empty in
  production. Its default value is only exercised on existing reports by
  staging and the round-trip tests.
- **The report has still not served for any real tournament** in production.
- **Playwright instability on Windows**: a worker crashed (`0xC0000409`) on
  `carnet.spec.ts` on desktop, green when rerun alone, of the same nature as in Lot 13.
- **Reference tests**: `backend/tests/test_v122_display_name.py`,
  `test_tournament_reports.py`, R18 and R19 sections of `test_migrations.py`, authorisation
  matrix; on the client side `deckLegalityVersion.test.ts`, `bundleOptions.test.ts`,
  `tests/unit/features/report/` (`ReportView`, `printModel`, `reportModel`),
  `tests/unit/ui/account.test.tsx` and `tournamentReport.test.tsx`; e2e `compte-rendu`
  extended, at both widths against the real back end.
