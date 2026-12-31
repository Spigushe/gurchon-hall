# Lot 13c, Usage feedback (v1.2.2): implementation plan

> Status: delivered, v1.2.2 in production since 2026-11-28; issues #72 and #73 closed the same day
> Lot: v1.2.2, Usage feedback
> See also: [../13b-compte-rendu/plan.md](../13b-compte-rendu/plan.md), [handoff/COMPTE-RENDU-ECRAN.md](handoff/COMPTE-RENDU-ECRAN.md)

Status: **opened on 2026-11-27** on the branch `issues72-73-notes-adversaire`,
started from `main` at `681b844` (v1.2.1 in production since 2026-11-26, Report
lot closed on 2026-11-27). Content fixed by the user on
2026-11-26; the open Dependabot PRs went into it first (step 0, done on 2026-11-27), P1
to P3 settled by the user the same day (A0), **B delivered on 2026-11-27**
(see “Delivered on 2026-11-27”); addition of the same day (report screen, display
name) delivered in B4 to B6; **C green on 2026-11-27** (see “Step C,
full pass”), D done, F to come. The form follows
`docs/lots/13b-compte-rendu/plan.md`, but shorter: the version only touches the model
and the contract through one report checkbox (A8).

After v1.2.2 comes v2.0.0 of Lot 14 (Inventories), with no v1.3.0
(decision of 2026-11-26).

## Scope

Three pieces of usage feedback, front end only apart from one report checkbox (A8):

1. **Issue #72**, legality of a deck: no more manual recalculation, a label
   reduced to “Legal” or “Illegal”, the reasons on hover (desktop) or on
   tap (phone).
2. **Issue #73**, adding a product: a drop-down list of all products in
   place of the two-character search.
3. **Table notes**: a “Note” field per table row in the game
   form, mine included (P2). Without it, the report's “Include notes on
   opponents” checkbox (v1.2.1) has nothing to publish (known limit at the
   closing of the Report lot).

No route, no `/sync` operation type, no Dexie version. A single revision,
R18, for the report's “Include my table notes” checkbox (A8,
amendment of 2026-11-27): a column on `tournament_report` and an optional
field in the contract. Without it, everything else would be front end only.

The branch also carries the dependency updates opened by
Dependabot (step 0), so that a single test pass, at step C, validates
the bumps and the three changes together, and so that the release
ships them in one go instead of reopening F for them.

## What exists

### Legality

`useDeckLegality(deckId, online, version, refreshToken)`
(`frontend/src/features/decks/useDeckLegality.ts`) reads
`GET /decks/{id}/legalite`. The callers all pass
`version = deck.pending ? "pending" : "synced"`: the read reruns on
mount, when the network returns and at every move from “pending” to
“synced”. `refreshToken` serves the manual recalculation.

Four displays use it:

- `DeckLegalityTag`, desktop preview of `#/decks`: “Legal”, or “Illegal ·
  library 56/60” (`illegalReason`, first reason);
- `DeckLegalityBadge`, header of the desktop deck builder: same label, in a
  button that recalculates on click, shortcut `R`, tooltip on hover or focus
  (`DeckLegalityDetails`: reasons, banned cards, warnings, version
  notice);
- `DeckLegalityPanel`, detail of a deck on the phone: “Deck legal” /
  “Deck illegal” block, counts, groups, banned cards, reasons,
  “recalculate” link, and “Recalculate the verdict” on an error;
- `HomeDeckTableRow`, “Played” table of the desktop Atelier: already “Legal” /
  “Illegal”, with no button.

Apart from these, `versionLegalityTag` (`features/games/tournamentDecksModel.ts`) gives the
badge of a played version in a tournament's “Decks played”: “Legal on
24 October”, “Illegal on 24 October · 1 banned card”, reasons in a tooltip.
It never had a recalculation.

One limit of the automatic re-read, today masked by the button: a
deck modified from another device arrives through the mirror refresh
without ever going through “pending”, so that the verdict shown remains
the earlier one until the screen is remounted.

### Products

`BundleDeposit` (`features/stock/BundleDeposit.tsx`) searches with
`GET /bundles?q=…` from two characters, shows twenty results, then a
“Chosen product” line with “Change”. `GET /bundles` without `q` returns all
products at once, without pagination (115 on the development database), and
`BundleRead` carries `card_set_id`, `code`, `name`, `size` and `release_date`. The
sets are in the mirror (`cardSets`, `useLocalCardSets`), so readable
offline. Adding the product goes through the queue, the product list requires the network.

### Participation notes

The server has accepted `participation.notes` on each row since Lot 7, with no
bound. `buildParticipations` (`features/games/gameFormModel.ts`) already sends
`opponent.notes` and `meNotes`, and the form takes back those that exist;
but `OpponentsSection` creates each row with `notes: null` and no field lets you
enter them. In the report, `build_snapshot` only copies an opponent's notes
if `include_opponent_notes` is ticked, and `ReportView` never shows the note
on my own row (`!seat.is_me`).

## Points to settle (P)

Settled by the user on 2026-11-27 (A0): P1 and P3 as recommended, P2
against the recommendation. The original text is kept, the decision follows
each point.

**P1. The badge of a played version in “Decks played”.** Issue #72 is about
the legality of a deck; a version's badge carries a date that matters
(legality on the day of the tournament). Recommendation: “Legal on 24 October” /
“Illegal on 24 October”, the reason moving into the tooltip that already exists,
for a single labelling rule across the whole application. Other choice: do not
touch it.
*Settled: as recommended.*

**P2. A note on my own row.** `meNotes` exists but the report does not
display it, and the game already has its “Notes” field. Recommendation: no
field for my row; the form keeps taking back an existing note
as it is. Other choice: a “Note” field on my row too, and then
decide whether the report shows it.
*Settled: a field on my row too.* It serves to describe what concerns me
alone, such as the opening draw, where the game notes recount how it
unfolded, its dynamics, the mistakes. The report shows it (A8).

**P3. Editing an opponent note from the report preview.** The preview
edits the tournament and game notes in place. Recommendation: no for
this version, the game form is enough; the “Include notes on
opponents” checkbox gets a hint saying where they are entered. Other choice:
in-place editing per seat, which would go through a `game.update` of the whole
table.
*Settled: as recommended*, and also valid for the note on my row.

## Design decisions (A)

**A1. Automatic re-read, without a recalculation token.** `useDeckLegality` loses
`refreshToken`. Its `version` becomes a fingerprint of the deck as the mirror
knows it, computed by a pure function (`deckLegalityVersion`): pending
state, status, and the sorted list of card × total quantity. A deck modified on
another device therefore reruns the read as soon as the mirror reflects it, which
closes the limit described above. The screens already have the rows in hand
(`useLocalDeckCards` in the deck builder, `useLocalDeckCardsByDeck` in the
list and the Atelier). A change to the catalogue alone (a
card banned between two imports) still triggers no re-read: it appears the next time the screen is mounted,
an accepted limit.

**A2. Label.** `legalityTag` returns “Legal” or “Illegal”, without a reason. The
states without a verdict keep their label (“Verdict pending”, “Legality
offline”, “Legality…”, “Legality unavailable”): these are not
verdicts. After P1, `versionLegalityTag` returns “Legal on 24 October” /
“Illegal on 24 October” and keeps its tooltip of reasons (`issues`);
`illegalReason` has no caller any more and disappears with its test cases.

**A3. A single badge at both widths.** `DeckLegalityBadge` becomes the
component for the legality of a deck wherever the detail is read: header of the
desktop deck builder, and header of the mobile detail in place of
`DeckLegalityPanel`, which disappears. The badge remains a `<button>`: on desktop,
the detail opens on hover and focus as today; on touch, a tap
opens and closes it (`aria-expanded`), unfolded under the header rather than as a
floating tooltip, which the phone has no room to hold. The click no longer
recalculates anything. The detail is `DeckLegalityDetails` at both widths; its
title carries the counts (crypt, library) and the date of the verdict, the
groups are added to it. The list of facts of the mobile panel is not taken up
line by line: the counts are also in the headers of `DeckTables`.
In the desktop preview of `#/decks`, `DeckLegalityTag` is only a label, with no
detail: it gives way to the same badge, so that the reasons can be read there
on hover too. `DeckLegalityTag` disappears if it has no caller left.

**A4. Read error.** No button: the detail says “Verdict
unavailable: (reason for the failure). Modify the deck to rerun the calculation.” The read
also reruns by itself when the network returns.

**A5. Shortcut `R` removed** from the desktop deck builder, and therefore from the `?` legend,
which reads the register of mounted shortcuts.

**A6. Product list.** When the sheet opens, online, a single
`GET /bundles` without `q`, rerun when the network returns as long as it has not succeeded.
A pure function, `groupBundles(bundles, cardSets)`
(`features/stock/bundleOptions.ts`), arranges the products by set: one
`<optgroup>` per set, with the full name (`full_name`, failing that
the abbreviation), sets from the most recent to the oldest (undated
last, then by abbreviation), and within each the products by descending
date then by folded name. The option shows the current label
(`bundleLabel`) followed by the number of cards. A native `<select>`, first option
“Choose a product…”; the “Chosen product” line and “Change”
disappear, the `<select>` showing the choice. Offline, the `<select>` is
disabled with the existing hint (`bundle-offline-hint`); a read error
keeps “The products could not be loaded.” After adding a product, the
`<select>` goes back to “Choose a product…”, as today.

**A7. A note per table row.** In `OpponentRow`, under the block for the opposing
deck, a “Note” field (two-line text area, optional), at both
widths. My row gets the same field in the block of my participation (deck,
seat, VP), bound to `meNotes`, with a hint that distinguishes it from the game
notes: “What concerns only you, such as your opening draw. How
the game unfolded goes in its notes.” The draft keeps the text as it is; on sending, a note that is empty
once trimmed goes as `null`, like the game notes. A note alone does not make
a row without a player valid (`isEmptyUnnamed` unchanged, the server would
refuse it); the existing error message already says so. No change to
`buildParticipations` or `participationsOf`, which already carry the notes;
only the normalisation by trimming is added, with its test cases. In the
report, the hint of the “Include notes on opponents” checkbox says
that they are entered in the game form (P3).

**A8. My note in the report, behind a pre-ticked checkbox.** Amended on
2026-11-27 by the user: first published unconditionally, it goes
behind an “Include my table notes” checkbox, ticked by default, next to
“Include notes on opponents” in the report options.

Today, the snapshot already carries my note unconditionally, on both sides
(`_seat` on the server side, `buildPreview` on the client side: `is_me or
include_opponent_notes`); only the two renderings hide it. Since the server
builds the snapshot, the setting has to live on its side, like
`include_opponent_notes`:

- **R18**, eighteenth revision: `ADD COLUMN include_my_notes BOOLEAN NOT
  NULL DEFAULT 1` on `tournament_report`, on the pattern of R12, R14 and R15,
  without recreating the table or converting data; upgrade offline. The
  downgrade refuses to run as soon as a report has the checkbox unticked, the only
  value it would lose, and therefore does not render offline (like R14).
  Model: `default=True, server_default=true()`.
- **Contract**: `include_my_notes: bool | None` in
  `TournamentReportRequest` (with `update` only, omitted = unchanged, true at
  creation), required in `TournamentReportRead` and in the
  report of the account export (added field: `format_version` stays at
  3, according to the rule in `account_export.py`). Still 70 operations on 45
  paths.
- **`/sync`**: no new type; the field, optional in
  `tournament.update`, lets an operation written before v1.2.2 replay
  with the same fingerprint (`exclude_unset`), as in Lot 8.
- **Server**: `build_snapshot` receives both settings, and `_seat` keeps my
  note if `include_my_notes`, an opponent's if
  `include_opponent_notes`. The shape of the snapshot does not change
  (`REPORT_FORMAT_VERSION` stays at 1): with the checkbox ticked, it is identical to
  today's, so that v1.2.2 cuts no version by itself.
- **Client**: `TournamentRow.report.includeMyNotes`, not indexed hence without
  a Dexie version, read as true if missing (row read before the update);
  `buildPreview` follows the same rule as the server. The checkbox travels with the
  update request, like the other one, and can therefore be set offline.
- **Renderings**: `ReportView` displays my note under my row (removal of
  `!seat.is_me`), `printModel` gives it a label in the printed page,
  like an opponent's. They show what the snapshot contains, without
  re-reading the setting.

A version frozen before a change of the checkbox keeps what it contained:
unticking then “Update” cuts a version without my note, the previous one
keeps it.

## Steps

**Step 0. Dependabot updates**, before any line of code. The PRs
open on 2026-11-27 enter the branch through a `git merge --no-ff` of
their head (`origin/<branch>`), without cherry-pick, so that GitHub marks each
PR as merged when the branch reaches `main`. All three start from
`a9573ea`, carry one commit each and touch distinct files: no
conflict expected (checked with `git merge-tree` for the heaviest).

| PR | Branch | Content | CI of the PR |
| --- | --- | --- | --- |
| #75 | `dependabot/github_actions/github-actions-ab053d56de` | `astral-sh/setup-uv` 10.3.3 → 10.4.0 (`.github/workflows/ci.yml`) | green |
| #76 | `dependabot/npm_and_yarn/frontend/frontend-929f08b76d` | `@testing-library/jest-dom` 7.0.1 → **8.0.0** (major), `@vitest/coverage-v8` and `vitest` 5.1.0 → 5.1.1, `typescript-eslint` 8.73.0 → 8.74.0 | green |
| #77 | `dependabot/uv/backend/backend-f691e3fcab` | `fastapi` 0.163.1 → 0.165.0, `pydantic` 2.14.3 → 2.14.4, `ruff` 0.17.5 → 0.17.6, `coverage` 7.17.3 → 7.17.5 (`backend/uv.lock`) | backend green; frontend job red on a single test of `decks.test.tsx` (« borne le nombre de proxies à convertir… »), a known instability under load, unrelated to a `uv.lock` |

No dedicated test pass: each PR already has its CI, and the full pass of
step C covers the bumps with the rest. After the three
merges, we only run `scripts/run.ps1 install`, then `uv run ruff check .`,
`npm run lint` and `npx tsc --noEmit -p tsconfig.app.json`, which tell in a
minute whether a bump breaks the build. Two points to watch at step C:
the `jest-dom` major (matchers renamed or removed) and `fastapi` 0.165, whose
contract export must stay identical (`export_openapi.py --check`). A Dependabot
PR opened between now and step D follows the same path; after D, it waits for the
next version. The two remote branches left without an open PR
(`backend-4165b9db5d`, PR #61 closed; `frontend-ad441a7b4e`, PR #64 merged)
are not taken up.

**A0.** Settle P1 to P3, amend A2, A3 and A7 accordingly. *Done on
2026-11-27: A2 and A7 amended, A8 added.*

**B1. Legality (#72)**, agent `frontend-react`: A1 to A5;
`useDeckLegality`, `legalityTagModel`, `DeckLegalityBadge`, `DeckLegalityTag`,
`DeckLegalityDetails`, `DeckDetailPage`, `HomePage`, and
`tournamentDecksModel` according to P1; removal of `DeckLegalityPanel`.

**B2. Products (#73)**, agent `frontend-react`: A6, `BundleDeposit` and
`bundleOptions.ts`.

**B3. Table notes**, in three stages:

- agent `architecte-contrat`: R18, model, `TournamentReportRequest`,
  `TournamentReportRead`, account export, contract re-exported and TS client
  regenerated (A8);
- agent `backend-fastapi`: `build_snapshot`, `_seat`, application of the setting
  in `tournament.update`, read and export;
- agent `frontend-react`: A7 (`OpponentsSection`, `GameForm` for my row,
  `gameFormModel`) and the client part of A8 (`operations.ts`, `refresh.ts`,
  `overlayPlay.ts`, `reportModel`, checkbox and hint in `TournamentReportPage`,
  `ReportView`, `printModel`).

B1, B2 and B3 are independent; the order B1, B2, B3 is only a suggestion.
Within B3, the contract comes before the back end and the front end.

**C. Tests**, agent `qa-tests`, the only full pass of the version, step 0 bumps
included:

- vitest: `deckLegalityVersion` and `legalityTag` (pure functions),
  `groupBundles` (sorting of sets, undated set, product with neither name nor
  date), note normalisation; `decks.test.tsx` rewritten on the recalculations
  (no more `legality-refresh` or `deck-legality-refresh`, re-read after a
  modification of the deck, detail opened by touch), tests of `BundleDeposit` and
  of the game form (my note and the opponents' notes taken back on
  editing); `ReportView` and `printModel` show my note, and an
  opponent's only if the checkbox is ticked;
- pytest: `_seat` on the four combinations of the two checkboxes, setting applied
  by `tournament.update` online and by `/sync`, replay of an operation without
  the field (same fingerprint, checkbox unchanged), read and account export, R18
  in `test_migrations.py` (upgrade on a populated database, default value,
  downgrade refused with a checkbox unticked), authorisation matrix unchanged;
- e2e: `idempotence.spec.ts` chooses the product in the `<select>`
  (`BUNDLE_KIASYD`); `lot9.ts` still reads `deck-legality-tag`; a scenario
  “note on my row and opponent note entered offline, checkbox ticked,
  version cut when the network returns that contains them” is added to `compte-rendu`, at both widths against the
  real back end;
- CRAP score with no new function above 30 and no rise;
- `data-testid` census: new reference
  `docs/qa-baselines/testids-v1.2.2-cloture.txt`. Expected disappearances, to be
  justified: `legality-refresh`, `legality-panel`, `legality-verdict`,
  `legality-badge`, `legality-crypt`, `legality-library` (mobile panel), and
  `deck-legality-refresh`, renamed `deck-legality-toggle` since it no longer
  recalculates.

**D. Docs and version**, orchestrator: versions to `1.2.2`
(`backend/pyproject.toml`, `frontend/package.json`, `backend/uv.lock` and
`frontend/package-lock.json` for the package itself), contract re-exported;
CLAUDE.md (current state, a “Settled during v1.2.2” entry in `docs/lots/13c-retours-usage/decisions.md`, `docs/roadmap.md`,
eighteen revisions in §6, report field in §7);
README.

**F. Release**, agent `devops-deploiement`, on the checklist of
`docs/reference/deploiement.md`:

- staging first, where all the scenarios that write are played: deck modified
  then verdict re-read without a click, detail by touch on the phone, product added through
  the list, notes on my row and on an opponent entered and published in a
  report, on screen and in print;
- R18 tried first on a copy of the served database (nightly backup,
  `compare_db.py`): the 32 tables identical row by row apart from the new
  column, `integrity_check` at `ok`, `foreign_key_check` empty; R18 will be the
  fourth revision applied in production. The pre-deployment
  backup is still made by the playbook and copied back to the workstation
  (`ops/fetch_backups.sh`);
- on staging, add: checkbox unticked, version cut without my note, the
  previous one keeping it;
- full release v1.2.2, `--tags backend` then `--tags frontend` (the API
  version changes too, so that the footer of the Account screen says
  “Application 1.2.2 · Server 1.2.2”);
- in production, read-only and real entries by the user: `/health`
  at `1.2.2`, banner of `prompt` mode waiting for an entry left in the queue,
  entry replayed without refusal or loss, page footer.

## Delivered on 2026-11-27

B1, B2 and the A7 part of B3 ran in parallel, then the contract of A8, then its
client part. Versions moved to 1.2.2 and contract re-exported before C. Deviations and
clarifications with respect to the decisions:

- **A1**: `deckLegalityVersion` returns `null` as long as the deck rows have not been
  read, and `useDeckLegality` reads nothing as long as the version is null: without that, the
  verdict was read twice on mount. In the Atelier, `HomeDeckTableRow` reads the
  rows with `useLocalDeckCards`, one subscription per row like `HomeDeckListItem`,
  rather than with `useLocalDeckCardsByDeck`.
- **A3**: on the phone, the unfolded detail remains a `role="tooltip"` (class
  `legality-badge__tooltip--open`); in the preview of `#/decks`, the `<p>` that
  surrounded the label becomes a `<div>`. `deck-legality-tag` is on the label of
  the badge at both widths, `data-legal` on the button.
- **A6**: a set missing from the mirror is filed last, under “Set N”;
  the `<select>` stays disabled as long as the list has not been read; the offline hint
  becomes “The product list requires a connection.”.
- **A7**: a note empty once trimmed is not sent at all (the server
  replaces the whole table, the effect is that of a `null`); my note is a
  subcomponent, `MyNoteField`, placed between the VP and the GW; each opponent note
  carries an accessible name “Note on `<name>`”.
- **A8, server**: R18 is `e6d2a4b8c1f5`. The settings go through a small
  function, `_apply_settings`, rather than through one more `if` in `apply_request`.
  A new report receives its two settings explicitly: since the column's default value
  only arrives at flush, the first version would have lost my note.
- **A8, client**: my note is displayed with the testid `report-seat-notes` and, in
  print, the label “My note · ”; “Update” only sends the
  settings that have changed (`updateRequest`). In the e2e `compte-rendu`, the two
  notes are seeded through the API and not entered in the form, which vitest covers
  (`gamesLot8`); the checkbox and the update are indeed done offline there.

## Addition of 2026-11-27: report screen

Added to v1.2.2 by the user on 2026-11-27, on the handoff
`docs/lots/13c-retours-usage/handoff/COMPTE-RENDU-ECRAN.md` (Claude Design, code surveyed at
`681b844`), which redoes the screen `#/tournois/<clé>/compte-rendu` on mobile and on
desktop without changing its behaviour: same routes, data, offline queue and
`data-testid`. Since `ReportView` also serves the public page, the latter follows; the
printed page does not change (`ReportPrint.tsx`, `reportPrint.css`).

### Settled points (P4 to P6), on 2026-11-27

**P4. “Me” badge.** The handoff asked to keep the badge or remove it,
“Me (@pseudo)” already repeating the name. *Settled differently: the Account screen gains
a name to display in the report; my row carries this name and the
“Me” badge.* This adds a piece of data to the account (A9 to A11).

**P5. Sticky panel on desktop.** *Settled: not sticky*, like the rest of
Nocturne outside sheets.

**P6. Printing on the phone.** *Settled: in the Settings sheet*, as the
handoff draws it.

### Design decisions (A9 to A13)

**A9. Display name, a piece of account data.** R19, nineteenth revision:
`ADD COLUMN user_account.display_name VARCHAR(64)`, nullable, on the pattern of
R15; upgrade offline; the downgrade refuses to run as soon as an account has one
(user input, like the VDB link of R14) and therefore does not render offline. R18 is
already committed: the rule of `docs/lots/00-02-socle/decisions.md` (Lot 1) requires a new revision rather than an
amendment. The name is trimmed; if empty, it becomes null again. This is not the “Me” of the
address book, which remains a renamable player from Lot 7.

**A10. Route.** `PATCH /moi` (`updateCurrentUser`), body `{display_name}`
(`null` erases it), returns `UserRead`, which gains `display_name`; online
only, like the rest of the Account screen (Lot 12). Contract at 71 operations
on 45 paths; the authorisation matrix gains the route. The account export
gains the field (`format_version` unchanged). No `/sync` type.

**A11. The name goes into the snapshot.** `ReportSnapshot` gains
`my_display_name` (null without a name), read by `build_snapshot` when
“Update” is applied; `buildPreview` reads it from the copy of `GET /moi` that the
client already keeps, hence offline. A changed name makes the next
update cut a version; a frozen version keeps the name of its time. Field
optional on read: a version from before v1.2.2 is read without it, and
`REPORT_FORMAT_VERSION` stays at 1.

**A12. My row.** Name displayed: `my_display_name`, failing that `@pseudo`, failing that
“Me” (without a badge in that last case, which would repeat it). “Me” badge on my
row on the owner's screen as on the public page; the printed page
takes the same name, without a badge.

**A13. Handoff layout**, as written in
`COMPTE-RENDU-ECRAN.md` (arrangement, panel and sheet, header, result as a
grid, headings, rounds, CSS): `useIsDesktop()` chooses between an in-place panel and
a Settings sheet; toggles through `components/Switch.tsx`; version badge
through a prop (`showVersionBadge`) of `ReportView`, on the owner's screen
only; new copy from the handoff (“Frozen version, read-only…”,
“Taken into account at the next update.”, “Copy” with
`aria-label="Copy link"`, “The tournament and game notes
remain.”). The second checkbox, “Include my table notes” (A8), which came after
the handoff survey, sits next to the opponents' one, following the same
model. Same `data-testid`; an added identifier is written down, none disappears.

### Steps of the addition

- **B4**, agent `frontend-react`: A13, without waiting for the contract; the name of my
  row stays as today until B6.
- **B5**, agent `architecte-contrat`: A9 to A11 on the server side (R19, `PATCH /moi`,
  `UserRead`, export, snapshot), contract and client regenerated, pytest. After the
  back-end part of C, so as not to change the migrations while a pass is running.
- **B6**, agent `frontend-react`: “Name displayed in reports” field
  of the Account screen (online), copy of `GET /moi`, `buildPreview`, A12 in
  `ReportView` and `printModel`.
- **C** is then replayed in full on the front-end side (vitest, Playwright, `data-testid`
  census), and on the back-end side for B5; F adds on staging: name entered in
  Account, version cut that carries it, public page and printing; and R19 on
  trial on a copy of the served database, with R18.

### Delivered on 2026-11-27 (B4 to B6)

- **B4**: two new files, `ReportSettings.tsx` (panel, version bar,
  Settings sheet, groups) and `ReportShare.tsx` (public link); `ReportView`
  takes `showVersionBadge`. Deviations: “Edit” for a round's notes stays under
  the notes, as on the desktop screenshot; the pressed style of the chips
  (`.chip[aria-pressed]`) is added; on the phone, “Print” closes the sheet
  (`flushSync`) before `window.print()`, the sheet being a portal outside the
  printed area. The hint of the opponents' checkbox keeps both sentences, “Taken into
  account at the next update. They are entered in the game
  form.” (decision by the user). Testids added: `report-version-badge`,
  `report-version-bar`, `report-version-group`, `report-status`,
  `report-notes-options`, `report-settings-open`, `report-settings-sheet`,
  `report-seat-me-badge`.
- **B5**: R19 is `f7a3c9e1b5d2`. `my_display_name` is omitted from the canonical text
  when it is null, without which the first update of an account without a name would have
  cut a version. `PATCH /moi` follows the convention of the `*Update` schemas: an omitted field changes
  nothing. Added on the orchestrator's decision: a control character
  (category `Cc`) remaining after trimming returns 422, the name fitting on one line.
- **B6**: “Reports” section of the Account screen, before the password; the
  local copy of the account (`LocalAccount`, `meta` store) is rewritten after a
  successful `PATCH /moi`. The owner's screen now passes the pseudo to
  `ReportView`: without a display name, my row there says “@pseudo” with the badge, and the
  public page replaces “Me (@author)” with “@author” with the badge (A12).
  Testids added: `account-display-name`, `account-display-name-save`,
  `account-display-name-error`, `account-display-name-done`.

## Step C, full pass (2026-11-27)

A single pass on the final state, step 0 bumps included, after a first
run stopped at the front-end lint during B4.

- **pytest** under coverage: 3293 passed, 2 expected `xfail`; `ruff` clean;
  contract up to date (`fastapi` 0.165 does not change the export).
- **vitest** under coverage: 2040 tests in 120 files; lint and typecheck of the
  tests clean.
- **Playwright**: 112 tests (9 `chromium`, 57 `real-backend`, 4 `desktop`, 42
  `desktop-real-backend`), no new test, the existing scenarios extended.
  A worker crash (`0xC0000409`, known instability on Windows) on
  `carnet.spec.ts` on desktop, green when rerun alone: the 112 are green, not in the
  same run.
- **CRAP**: back end, 516 functions, none above 30 (worst 21.0); front end, 3943
  functions, none above 30 (worst 30.0, `AddDeckCardForm.moveNav` and two
  entries of `useOperationLabels.ts`, unchanged). The alert on `ShareBlock` came
  from stale coverage: the function has no longer existed since B4.
- **`data-testid`**: against `testids-compte-rendu-cloture.txt`, exactly the
  seven expected disappearances; closing reference
  `docs/qa-baselines/testids-v1.2.2-cloture.txt`, 834 distinct static
  literals (825 before, −7 and +16).
- **Fixed along the way** (tests only, no product defect):
  `bilan.test.tsx` still expected the reason in the label of a played version
  (P1); `account.test.tsx` typed the name before the field was enabled,
  a failure visible only under coverage in the full suite.
- The bumps (jest-dom 8, vitest 5.1.1, typescript-eslint 8.74, fastapi 0.165,
  pydantic 2.14.4, ruff 0.17.6, coverage 7.17.5, setup-uv 10.4) broke nothing.

## Progress of F

Checklist opened on 2026-11-27, on the model of that of the Report lot. The
steps are in the order in which they are done. The `ansible-playbook` commands are
run from `ops/` (WSL), the `uv` commands from `backend/`. Two revisions
go up together: `b3f1c7a9e2d4` (R17) → `e6d2a4b8c1f5` (R18) → `f7a3c9e1b5d2`
(R19), fourth and fifth applied in production. No Dexie version,
no `/sync` type: a device's IndexedDB database stays at version 8.

### 0. Starting survey

- [X] `origin/main` at `681b844`; `issues72-73-notes-adversaire` 13 commits
  ahead, nothing behind, pushed up to `091fade`, without a PR (surveyed on
  2026-11-27).
- [X] **Dependabot, missing ancestry** (surveyed on 2026-11-27): `b1e9998`
  (“Merge PRs #75 #76 #77”) has only one parent. The content of the three PRs is in
  the branch (setup-uv 10.4.0, jest-dom 8, typescript-eslint 8.74, fastapi 0.165,
  pydantic 2.14.4, ruff 0.17.6, coverage 7.17.5), but their heads (`76a904d`,
  `639e88d`, `ea40706`) are not ancestors of it: GitHub will not mark them
  merged, against the completion criterion. Proposed remedy, without changing anything in
  the content: `git merge -s ours --no-ff origin/dependabot/github_actions/github-actions-ab053d56de origin/dependabot/npm_and_yarn/frontend/frontend-929f08b76d origin/dependabot/uv/backend/backend-f691e3fcab`,
  then `git diff HEAD~1 HEAD` empty and `git merge-base --is-ancestor` at 0 for
  each. Failing that, close the three PRs by hand after the merge into `main`,
  citing `b1e9998`. *Done by `301cd95`*: `git diff 091fade 301cd95` empty,
  the three heads ancestors of the branch (checked on 2026-11-27).
- [X] Production and staging: `/health` at `1.2.1`, tag `v1.2.1` on `a9573ea`,
  release “Latest”.
- [X] No Dependabot PR opened since step D: a new one waits for the
  next version.
- [X] **Before touching production**, on the phone still in v1.2.1:
  leave an offline entry in the queue (aeroplane mode, close the application), in order to
  check at 5 that the banner waits and that the entry is replayed without loss.

### 1. Preparation on the workstation

- [X] Versions at `1.2.2` (`41147b3`), contract re-exported.
- [X] `docs/reference/deploiement.md`: checks after the deployment of v1.2.2
  (`/health`, page footer, `PATCH /moi` under the `/moi` template in `journalctl`
  after a real setting of the name) and rollback: R19 cannot go back down as soon as
  an account has a name, R18 as soon as a report has the checkbox unticked;
  restore the pre-deployment copy (names and settings entered since then are lost),
  then redeploy `v1.2.1`. A cached v1.2.2 shell that sent
  `include_my_notes` to a v1.2.1 API would be refused with 422: in case of
  rollback, the shell goes back down with the API.
- [X] README: nothing to change before the closing (“v1.2.2 is in
  preparation”). `backend/.env.example`: no new variable.
- [X] Suites: the full pass of C runs on `e450f6e`. From there to `301cd95`,
  only documents change (README, plan, handoff `COMPTE-RENDU-ECRAN.md`
  with its screenshots and its capture script), and the `-s ours` merge changes
  nothing: no new pass. To be rerun if code changes before the tag. The CI
  of #78 runs on `301cd95`.
- [X] **Visual check** by the user on 2026-11-27, `scripts\run.ps1 preview`,
  at both widths: legality badge without recalculation (hover on desktop,
  tap on the phone, no more `R` in the `?` legend); “Add a product”
  as a grouped list; “Note” on each table row; report screen
  against `COMPTE-RENDU-ECRAN.md` (non-sticky panel on desktop,
  version bar and Settings sheet on the phone, “Print” in the
  sheet); display name in Account; public page; printing unchanged
  apart from “My note · ” and the name on my row.
- [X] **Feedback of 2026-11-27, fixed**: on the phone, the “Legal” badge
  carried the default light `<button>` border, which only the desktop
  rule removed. Reset moved out of the `@media` (`index.css`, CSS only);
  “Illegal” and “Unknown” lose the button background along the way.
- [X] Proofreading and commit of this checklist and of `docs/reference/deploiement.md`.

### 2. Staging

Proposed: staging **on the branch, before the PR**
(`-e deploy_env=staging -e gurchon_git_branch=issues72-73-notes-adversaire`),
so that a fix found there goes into the same PR instead of one more PR
(the case of #70 in Lot 13); then a last pass on `main` after the merge.

- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=issues72-73-notes-adversaire`:
  R18 then R19 are applied; `/health` and Account footer at `1.2.2`.
- [X] “New version” banner on a device that had already visited.
- [X] **Neutrality of the revisions**: the test report left by
  v1.2.1, “Update” without changing anything and without a display name, cuts
  no version (`include_my_notes` true by default, `my_display_name` omitted
  when it is null).
- [X] **#72**: remove a crypt card from a legal deck → “Illegal” without a
  click, reason on hover on desktop, on tap on the phone; put it back →
  “Legal”; deck modified from the other device → the badge follows at the
  mirror refresh; no badge or key recalculates; played
  version in “Decks played”: “Illegal on …”.
- [X] **#73**: “Add a product” lists all products grouped by
  set, most recent first; one product added and applied; offline, the
  list disabled with “The product list requires a connection.”.
- [X] **Table notes**: on a tournament game, a note on my row and
  one on an opponent, entered in aeroplane mode, synced when the
  network returns, taken back on editing the game.
- [X] **Report**: “Update” → version that shows my note, not
  the opponent's; opponents' checkbox ticked → next version that
  shows it; “Include my table notes” checkbox unticked → version without my note,
  the previous one keeps it; on screen, on the public page (private window) and
  in print, on Chrome Windows and Chrome Android.
- [X] **Display name**: entered in Account (field disabled offline),
  “Update” → version that carries it with the “Me” badge, the previous one
  keeps “@pseudo”; public page with the badge, printing without a badge; name
  erased → back to “@pseudo” at the next version.
- [X] Reviewed by the user; any fixes on the branch, then
  staging run again.

### 3. Trial of R18 and R19 on a copy of production

- [X] `bash ops/fetch_backups.sh`, then the most recent nightly backup
  copied with
  `uv run python scripts/compare_db.py backup ..\ops\sauvegardes\vtes-<date>.db ..\ops\sauvegardes\essai-r18-r19\copie.db`.
  *Done on 2026-11-27*: one copy copied back, `vtes-20261127T033011Z.db`.
- [X] `compare_db.py snapshot` before; `$env:DATABASE_URL` pointed at the copy
  (checked before running), `uv run alembic upgrade head`:
  `b3f1c7a9e2d4` → `e6d2a4b8c1f5` → `f7a3c9e1b5d2`; `snapshot` after;
  `compare_db.py diff avant.json apres.json --same <the 30 other tables>`.
- [X] Expected: the 30 other tables identical row by row;
  `tournament_report` and `user_account` only gain one column,
  `include_my_notes` at 1 everywhere, `display_name` null everywhere, other values
  unchanged; `integrity_check` at `ok`, `foreign_key_check` empty.
  *Record*: the 30 tables identical (12 decks, 421 rows, 7 accounts,
  464 operations in the journal, no tournament or report);
  `user_account` differs only by `display_name`, null on the 7 accounts;
  `include_my_notes` as `BOOLEAN NOT NULL DEFAULT 1`, on a table still
  empty in production; `integrity_check` at `ok`, `foreign_key_check` empty.
- [X] Check on a second copy, thrown away afterwards: the API starts (`/health`
  at `1.2.2`, `/decks` as 401 without a session); a disposable account sets its name
  (`PATCH /moi`), enters a tournament and a game with two table notes;
  “Update” cuts v1 with my note and the name; checkbox unticked, v2
  without my note; downgrade refused before any modification (R19 cites the named
  account). *Compliant*: name trimmed, line break refused with 422, opponent's
  note absent from v1, no version on an update without
  a change, v1 keeps my note after v2; downgrade refused (« 1
  compte(s) ont un nom à afficher »), database still at `f7a3c9e1b5d2`; no
  error in the API logs.
- [X] `Remove-Item Env:DATABASE_URL` at the end.

### 4. Merge, release and production

- [X] PR `issues72-73-notes-adversaire` → `main`, CI green, **merge by merge
  commit** (like #74), not squash, without which neither the branch
  commits nor the Dependabot heads reach `main`.
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging` (on `main`):
  `/health` at `1.2.2`, nothing to migrate.
- [X] Tag `v1.2.2` on the head of `main`, **full release, not a
  pre-release** (`fastapi_backend` reads `GET /releases/latest`).
- [X] `ansible-playbook gurchon_hall.yml --tags backend` then
  `--tags frontend`; backup `vtes-avant-deploiement-<date>.db` present
  on the VPS and copied back with `bash ops/fetch_backups.sh`.
- [X] From the workstation, read-only: `/health` at `1.2.2`,
  `/comptes-rendus/zzzzzzzz` and `/listes/zzzzzzzz` still 404 without
  `Set-Cookie`; `journalctl -u gurchon-api -o cat --since today` with no
  `"level":"error"` line. Release v1.2.2 “Latest”.
- [X] PRs #75, #76 and #77 marked merged by GitHub (otherwise, closed by
  hand, see 0).

### 5. On the phone and closing

- [X] The banner of `prompt` mode waits for the entry left in the queue at 0, then
  offers the update; entry replayed without refusal or loss; IndexedDB database
  still at version 8; opening in aeroplane mode; footer “Application 1.2.2 ·
  Server 1.2.2”.
- [X] Read-only: an opened deck shows its verdict without a click; the
  “Add a product” sheet, once opened, shows the list, without adding anything.
  Optional, real entry: the display name, if wanted.
- [X] Issues #72 and #73 closed by the user.
- [X] Closing: CLAUDE.md (header, §6 for R18 and R19 applied, `docs/lots/13c-retours-usage/decisions.md`
  “Applied on …” and known limits, `docs/roadmap.md`), README, this plan.

## Completion criterion

- No button, click or shortcut recalculates legality; the verdict follows the
  deck, including when modified from another device, and its reasons can be read on
  hover on desktop, on tap on the phone.
- A product is chosen from a list grouped by set, without typing anything.
- A note is entered on each table row, mine included,
  offline; in the report, each appears when its checkbox is ticked, mine
  being so by default.
- Dependabot PRs #75, #76 and #77 merged into the branch, and marked
  merged by GitHub on arrival on `main`.
- Green suites (pytest, vitest, Playwright with the right number of tests), lint and
  `tsc` clean, CRAP without a rise, disappeared `data-testid` justified.
- The report screen follows the handoff `COMPTE-RENDU-ECRAN.md` at both
  widths; my row carries my display name and the “Me” badge.
- v1.2.2 in production, issues #72 and #73 closed by the user.
