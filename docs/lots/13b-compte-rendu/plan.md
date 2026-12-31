# Report lot, tournament report (v1.2.1): implementation plan

> Status: closed on 27/11/2026, v1.2.1 in production since 2026-11-26
> Lot: Tournament report (v1.2.1)
> See also: [handoff/COMPTE-RENDU.md](handoff/COMPTE-RENDU.md), [../13c-retours-usage/plan.md](../13c-retours-usage/plan.md)

Status: **opened on 2026-11-23, P1 to P12 settled the same day (A0),
print handoff received the same day, A1 to E delivered on 2026-11-23 on the
branch `issue71-compte-rendu`** (see “Delivered on 2026-11-23”), committed the
same day (`3f9d1e0`, then `928466e` and `b0a90ed`) and pushed; **F opened on
2026-11-26, v1.2.1 in production the same day (PR #74, tag `v1.2.1` on
`a9573ea`), lot closed on 2026-11-27** (see “Progress on F”). Written on `main` at `48cd1a4` (v1.2.0
in production since 2026-11-22, Lot 13 closed on 2026-11-23). The decisions A1 to A9 are
design decisions that the layer agents will take up or amend
in this file. The form follows `docs/lots/13-partage/plan.md`.

A0 amends three points of decision V7 (`docs/roadmap.md`):
the PDF no longer comes from the server but from printing the page (P6, P11), and
no address carries `?v=<n>` any more (P9).

**Version**: user decision of 2026-11-23, v1.2.1 takes in all
the changes of the branch, that is issue #71 (card image on a
shared list), the order of library types taken from VDB and this lot.
The v1.3 planned by V7 disappears.

## Scope

The lot answers issue #68, except its comments, postponed to v2.x. The
roadmap (`docs/roadmap.md`, point 16) and decision V7, with its ten
clarifications of 2026-11-21, fix its content, amended by A0:

- a report on a tournament (`#/tournois/<clé>/compte-rendu`), generated
  in a fixed template of the application, which opens, generates and is modified
  offline;
- versions, cut only by “Update the report”, and
  only if one of the elements of the generation has changed (notes of the tournament
  and of the games, games, standings, lists played). A version locks
  what it contains; the next one can change everything;
- an always-live public link, which shows the latest version;
- earlier versions readable by the visitor of the link, if the
  owner allows it, chosen in the page and never in the address;
- a PDF obtained by printing the page, on a dedicated print
  stylesheet, laid out by Claude Design.

A version points to the Lot 8 decklist versions it shows. After
a “Freeze on the current list”, the new list only appears at the
next update (point 10 of V7).

What the lot does not do:

- no comments (v2.x, entry 21 of `docs/roadmap.md`);
- no report of a friendly game, only of a tournament;
- no tournament points or opponents' scores: the tool does not have them
  (P7 of Lot 7), the report does not invent them;
- no PDF made by the server, nor any rendering dependency on the backend side;
- no results imported from Archon (conditional lot, entry 23);
- no report editable by several people, nor a read counter.

### Starting state recorded on 2026-11-23

Production: v1.2.0 on `gurchon.spigushe.com`, tag `v1.2.0` on `2b26ab1`.
`main` has one more commit (`48cd1a4`, closure of Lot 13 in the docs).

What the tool knows about a tournament:

- `tournament`: name, start and end dates, venue (`venue`, with city),
  single or multi-deck, format, level (`event_tier`), final deck
  rule, number of rounds and players, my standing (`my_ranking`) and
  notes (`notes`, free text);
- `game`: date and time, round or final, number of players at the table,
  notes; `participation`, one row per seat: player from the address book or
  unnamed opponent, seat, deck (one of mine, lent or not), frozen
  version, my VP and my GW on the “Me” row, opponent's deck (clan,
  archetype, name) and notes;
- `tournament_deck_version`: the version of each deck played in the
  tournament, one per deck (Lot 8), and the game that froze it;
- the preliminaries record (`my_summary`) is computed by the server and
  recomputed offline.

A game is physically deleted, table included; a tournament too, but
only when it contains no more games (409 otherwise, A9 of Lot 7). A
decklist version is never modified or deleted.

Client side, the Dexie mirror (version 7) has the tournaments, the games with
their table, and the decklist versions of the decks these games point to
(`deckVersions`). A game still queued has no version: the screen says
“list frozen on sync”. The application is dark only
(Lot 5) and has no print stylesheet.

Lot 13 laid down the pattern of a public page: token of eight characters
from `[A-Za-z0-9_]`, in clear text in the database; `GET /listes/{token}` without session,
422 for a malformed token, then 429 beyond 60 reads per minute and
per IP, then an identical 404 for any unknown or purged token;
`Cache-Control: public, max-age=60` and `X-Robots-Tag: noindex`; page
intercepted by `src/app/Root.tsx` before `AuthGate`, without IndexedDB database or
sync engine; purging is the only way to revoke. The API's logs
only write the route template, nginx's the full path.

Starting figures, to be recounted at A1: 3161 backend tests (2 `xfail`), 1942
vitest tests in 111 files, 108 Playwright e2e, 768 distinct
`data-testid`, empty CRAP baselines, 62 operations on 39 paths in the contract,
30 tables, sixteen revisions (head `dda2c510a2f2`), Dexie version 7, twenty
`/sync` operation types.

## Proposals settled by the user (A0)

The order follows the journey: what a report is made of, how it is
modified and frozen, what becomes public, then the PDF and the design. Each
point keeps the options proposed, recommendation first, then the
decision.

**Settled on 2026-11-23**:

| Point | Subject | Decision |
| --- | --- | --- |
| P1 | what is modified | recommendation: entirely generated text, modified through the notes from the report screen |
| P2 | format | **other**: a standard template of the application, the notes go into it as text |
| P3 | content and order | proposed order, **plus the name of the deck or decks played in the header** |
| P4 | what becomes public | **other**: notes of opponent rows optional, in the report's options |
| P5 | who freezes a version | recommendation: the server, when the operation is applied |
| P6 | form of a version | recommendation (structured snapshot), **PDF by printing the page**, with a `print` stylesheet |
| P7 | offline | recommendation |
| P8 | the link | recommendation: only one per report, created online, revoked by purge |
| P9 | earlier versions | recommendation (off by default), **and never `?v=<n>` in an address** |
| P10 | deletions | recommendation: tournament cannot be deleted as long as it has a report |
| P11 | PDF | **other**: printing the client page to PDF, dedicated styles |
| P12 | design | **other**: handoff for the printed layout only |

### P1. What exactly is modified?

V7 says at once that the report “is modified offline” (point 1),
that an update “takes in the changes of notes” (point 6) and that it
can change everything in the text (point 8). These three sentences only hold together
if one knows where what is written lives.

1. Recommended: the text is entirely generated, and is modified through the
   notes. The report is a function of the tournament data. What
   one writes in it is the notes that already exist: those of the tournament
   (introduction, conclusion) and those of each game (account of the
   round). The report screen makes them editable in place, and each
   change goes through the existing operations (`tournament.update`,
   `game.update`), hence offline, with no new `/sync` type for editing.
   “Update” cuts a version of what this data has become.
   Nothing is ever lost on regeneration, since there is no text
   proper to the report to merge.
2. The same, plus two fields proper to the report (title, standfirst), so as
   not to mix into the public account the tournament notes, which may serve as
   memos.
3. Free text, generated once then rewritten by hand. An update
   would have to merge three texts (the old generation, the new one, the
   retouches), and would sooner or later end up overwriting a retouch.

**Decision**: option 1.

### P2. The format

Notes are today plain text, whose line breaks the deck detail has kept
since Lot 9. Options proposed: a restricted Markdown in
the notes (recommended), or plain text everywhere.

**Decision**: **the report is generated in a standard template, proper to
the application.** Headings, sections, order and formatting of the data
(tables, scores, lists) come from the template; the user writes none of
them. The notes go into it as text, line breaks kept, without
Markdown: formatting is the business of the template, not of entry. A
note written before the lot is displayed as is. The template is the same for
the screen, the public page and printing; only the stylesheet
changes (P6).

### P3. Content and order

Proposal adopted, with one addition in the header:

1. header: tournament name, **name of the deck or decks played**, dates, venue and
   city, level, format, single or multi-deck, number of players and rounds,
   author (`@username`);
2. result: my standing, the preliminaries record (GW, VP, rounds
   played), the final if I played it;
3. tournament notes;
4. one section per round, then the final: the table in seat
   order (player or “Unnamed player”, opponent's deck: clan, archetype,
   name), my position (prey and predator, computed as in Lot 8), my VP
   and my GW, then the game notes;
5. the lists played, one per deck in multi-deck, crypt then library
   by type, with their version number, without language, set or proxy
   (same rule as the Lot 13 public page).

Never a percentage (P8 of Lot 8). A round with no table or notes is still
displayed, reduced to its number and to my score if it exists.

**Decision**: the proposed order, with the name of the deck or decks played in
the header. A deck name is written there without discriminator, as on the Lot 13
public page, with its archetype.

### P4. What becomes public

V7 settled that opponents' names and their decks are public.
There remained the notes carried by an opponent row
(`participation.notes`), which often serve to remember someone and
are not written to be read by them. Options proposed: these notes
private, the rest public (recommended); everything public; one more checkbox to
hide the names.

**Decision**: **at the user's choice, in the report's
options**, checkbox “Include notes on opponents”, unticked by
default. The rest follows the recommendation: tournament and game notes
public, notes of my own participation rows with those of the
game, public venue (name and city) without its notes, opponents' names
always public. The option is an element of the generation: changing it,
then “Update”, cuts a version if the snapshot changes (A3).

### P5. Who freezes a version?

“Update” is clicked at the club, hence sometimes offline. A game
entered just before has no decklist version yet: it is the server
that freezes it (P3 of Lot 8).

1. Recommended: the server freezes, when the operation is applied. The
   button queues a `tournament_report.update` operation. The server
   applies it in queue order: the games and notes entered
   before have already gone through, so that it sees what the user saw.
   It builds the snapshot from the database, compares it with the last one and cuts
   a version only if it differs. Meanwhile, the screen shows a
   local preview marked “version frozen on sync”, on the pattern of
   the Lot 8 lists. Limit, the same as in Lot 8: on two devices,
   it is the order of arrival at the server that decides.
2. The client freezes and sends the snapshot, with unknown lists for the
   games still queued.

**Decision**: option 1.

### P6. The form of a version

1. **Recommended: a structured snapshot** (versioned JSON, `format_version`)
   of everything the report displays: header, result, rounds and
   tables, notes, lists played with the card facts needed. No
   read depends on the state of the database afterwards: a deleted game
   stays in the version that showed it. The equality of two versions is
   the equality of their snapshots.
2. The rendered text, stored as is.

**Decision**: option 1, and **the PDF is obtained by printing the application's
page**. The template (P2) is formatted only once, client side,
for the private screen, the public page and printing; an `@media print`
stylesheet (P11) adapts it to paper. The server no longer has to know how to lay
out a snapshot, and the two renderings a server PDF would have required
disappear.

### P7. What works offline

1. **Recommended**: offline, one opens the report and its versions
   (mirror, Dexie version 8), modifies the notes, sees the preview of the
   next version and requests the update. Online only:
   creating and purging the link, setting earlier versions, and the public
   page.
2. Setting earlier versions offline too, through the queue.

**Decision**: option 1. Consequence of P6 and P11: printing to PDF
also works offline, since it only needs the page already open.
The opponent notes option (P4) can be set offline, because it
travels with the update request (A1).

### P8. The link

1. **Recommended: a single link per report**, created online from
   the report screen once a first version has been cut, with the Lot 13
   token (eight characters, in clear text, same 404, same rate limit). It
   always shows the latest version. Purging is the only way to
   revoke it, from the report or from the Account screen, where “Shared
   lists” becomes “Shares” and also lists the reports.
   Sharing again after a purge draws a new token. Public page on
   `#/compte-rendu/<jeton>`, intercepted by `Root.tsx` like `#/liste/…`;
   route `GET /comptes-rendus/{token}`.
2. Several links per report.

**Decision**: option 1.

### P9. Earlier versions

Proposal: a setting of the report, off by default, online
only. Off, a version that is not the latest returns the same 404
as an unknown token and the public page shows no selector. On, the
page lists the versions with their date. The owner always sees all
their versions in the application.

**Decision**: the proposal, **with no address in `?v=<n>`**, neither in
the public page, nor in the application, nor in what the application gives
to copy. The suffix disappears from the project: the choice of a version is made
in the page and is not seen in the address, which stays
`#/compte-rendu/<jeton>` and always shows the latest version on
opening. On the API side, a version is read by a separate path
(`GET /comptes-rendus/{token}/versions/{n}`, A1), which the page calls without
ever putting it in the hash. Amends point 1 of V7, which wrote
`…/compte-rendu?v=1`.

### P10. Deletions

A game deleted after a version stays in that version (P6). For
the tournament:

1. **Recommended**: a tournament cannot be deleted as long as it has a
   report, just as it cannot be deleted as long as it has games (409
   online, `conflict` through `/sync`). The report is deleted
   explicitly, versions and link included, with a confirmation that
   says so. Offline through the queue, like the deletion of a game.
2. Deleting the tournament takes the report with it.

**Decision**: option 1.

### P11. The PDF

Proposal: PDF rendered by the server on demand, library chosen at
A1 among Typst, fpdf2 and WeasyPrint.

**Decision**: **no server PDF. The PDF is the printing of the client
page** (“Save as PDF” of the browser), on a dedicated print
style file. Amends points 2 and 9 of V7. What this
implies:

- a button “Print or save as PDF” on the report (private)
  and on the public page, which calls `window.print()`;
- a stylesheet loaded under `@media print`, proper to the report:
  white paper, dark ink, no top bar, tab bar, buttons, banners
  or sync alert; controlled page breaks (`break-inside:
  avoid` on a round, a table, the header of a list; `break-before`
  for the lists played if the handoff asks for it); margins and A4 format
  through `@page`;
- the clan and discipline icons (krcg fonts, already precached)
  print in black, with their name as text when the handoff provides for it;
- printing shows the displayed version, with its number and date in the
  footer or header; the unsynced preview prints marked as such,
  or not at all (to be settled with the handoff);
- no dependency on the backend, no PDF route, no rate limit to
  provide for the PDF; works offline.

The rendering depends on the browser (Chrome on Android and Windows first, the
two of real use): the check of F is done on those two.

### P12. Design

Proposal: a handoff covering the PDF and the screens.

**Decision**: **a Claude Design handoff for the printed layout
only**: how the structured information of the report is
arranged on white paper (hierarchy, header, result, round
tables, lists played, notes), in a structure proper to printing and
not a copy of the dark screen. The screens (report in
the application, public page) are made with the existing components and are
validated on screenshots, as in Lot 13.

## Design decisions

### A1. Contract

Under session: `GET /tournois/{id}/compte-rendu` (the report, its
settings, the list of its versions with number and date) and
`GET /tournois/{id}/compte-rendu/versions/{n}` (snapshot);
`PATCH /tournois/{id}/compte-rendu` (earlier versions visible, online
only); `POST /tournois/{id}/compte-rendu/lien`; the purge, attached to
that of Lot 13 (`DELETE /moi/partages`, `scope` extended) or separate, to
be settled at A1, `GET /moi/partages` then also listing the reports.

Public: `GET /comptes-rendus/{token}` (latest version, plus the list
of versions if the setting allows it) and
`GET /comptes-rendus/{token}/versions/{n}` (404 if the setting is off and
`n` is not the latest). Same order of checks and same headers
as `GET /listes/{token}`, under its own rate limit. No version query
parameter, no PDF route. `/comptes-rendus` joins
`API_ROUTE_PREFIXES`.

Through `/sync`, two types: `tournament_report.update` (carries the reference of the
tournament and the `include_opponent_notes` option, optional, absent = current
value; the first one creates the report; cuts a version if
the snapshot has changed) and `tournament_report.delete`. An older
operation is replayed with the same fingerprint, no existing field changing.

*Amended at implementation (2026-11-23)*: **no new `/sync` type**.
`sync_operation` carries a CHECK on `operation_type`; two types would have
forced R17 to recreate the table, hence to copy the production journal. The
request travels in `tournament.update`, field `report`
(`{action: "update", include_opponent_notes?}` or `{action: "delete"}`), on
the pattern of `refreeze_decklists` of Lot 8, and is applied after the other
fields of the same write. The purge of the link is separate
(`DELETE /tournois/{id}/compte-rendu/lien`), and the Account screen reads
`GET /moi/comptes-rendus`: Lot 13's `/moi/partages` does not change. Eight
operations on six paths: 70 operations on 45 paths.

### A2. Revision R17

Two new tables, no conversion: `tournament_report` (`id`, `user_id`,
`tournament_id` unique, composite FK to `tournament`, `token` nullable and
unique under the Lot 13 CHECK, `include_opponent_notes`,
`show_previous_versions`, `created_at`) and `tournament_report_version`
(`report_id`, `number` unique per report, `created_at`, `snapshot` in
JSON, in `AUTOINCREMENT`). The decklist versions that a version shows
are in its snapshot, by identifier. The downgrade refuses to run as soon as
a report exists, like that of R16.

### A3. Snapshot

Built by a function of the service from the database alone, then
serialised canonically (sorted keys, ordered lists), so that
comparing two versions is a text equality. It contains the
opponent notes if and only if the option is ticked. `format_version`
lets the form evolve without rewriting old versions; the
client's template can read all published forms.

### A4. Client: mirror and preview

Dexie version 8: *amended*, a single store, `reportVersions` (key
`<tournoi>:<numéro>`), added without a key change; the report
itself travels in `TournamentDetailRead.report` and is stored in the
tournament row (`TournamentRow.report`), so that no further read is
needed. The preview of the
next version is built by a pure twin function of A3, from
the mirror, and compared with the latest version to say whether “Update”
would cut a version or change nothing, on a table of cases
common to both layers (pattern of
`backend/tests/fixtures/decklist_freeze_cases.json`).

### A5. Client: template

A single template component, which takes a snapshot and renders the report,
used by the private screen (latest version, past versions, preview) and
by the public page. The notes are displayed there as text, line breaks
kept (`white-space: pre-line`), never interpreted. The public page
reuses the interception of `Root.tsx` and the Lot 13 token.

### A6. Client: printing

Print stylesheet proper to the report, written from the
handoff (P12), loaded under `@media print`. It hides the whole shell,
switches to a white background and dark ink, sets `@page` (A4, margins) and the
page breaks. A Playwright e2e prints the page to PDF (`page.pdf()`, in
`print` emulation) to check that the shell is not in it and that each
round appears; the quality of the layout is checked by hand.

### A7. Account export

`format_version` 3: the reports and their versions go into it, never
the token.

### A8. What does not change

The score, tournament and list freezing rules; the existing `/sync`
operations and their shape; the public page of the lists; the
backend dependencies.

### A9. Version

*Amended on 2026-11-23* (user decision): the lot comes out as v1.2.1,
with issue #71 and the VDB type order, instead of a v1.3.0.

## Breakdown into ordered steps

- **A0**: done on 2026-11-23.
- **Handoff**: request to Claude Design for the printed layout, in
  parallel with A1. Brief written on 2026-11-23,
  `docs/lots/13b-compte-rendu/handoff/brief-claude-design.md`, with two
  examples (single and multi-deck, a table of five, a final, long
  notes); the handoff received will go into `docs/design/`.
- **A1**: contract, R17, snapshot form and common table of cases.
- **B1**: service, private routes, `/sync`; **B2**: public routes.
- **C1**: mirror, operations, local preview.
- **D1**: report screen in the application, at both widths;
  **D2**: public page; **D3**: print sheet from the handoff;
  **D4**: “Shares” in the Account screen.
- **E**: QA, including an e2e “at the club without network”: game entered, notes
  modified and update requested in airplane mode, then version cut on
  return of the network with the list frozen by the server; and the printing
  e2e of A6.
- **F**: release of v1.2.1, R17 tried on a copy of production,
  printing to PDF checked on Chrome Android and Chrome Windows, **opened
  on 2026-11-26, closed on 2026-11-27** (see “Progress on F”).

### Delivered on 2026-11-23

**Backend.** `app/models/report.py`, R17 (`b3f1c7a9e2d4`),
`app/schemas/report.py` (typed snapshot: the TypeScript client knows its
shape), `app/services/tournament_reports.py`, `app/routers/reports.py`,
`REPORT_RATE_LIMIT`. `tournaments.update_tournament` applies `report` after
the other fields, in the same transaction; `delete_tournament` refuses a
tournament that has a report; `TournamentDetailRead.report`. A version
cut moves `tournament.updated_at` forward. Account export in form 3. Tests:
`tests/test_tournament_reports.py` (versions, snapshot content, notes
on opponents, permanence, `/sync` and replay, link, public read,
earlier versions, isolation, export), R17 section of
`test_migrations.py`, authorisation matrix, contract.

**Client.** Dexie version 8 (`reportVersions`), `refreshReportVersions`
after the tournaments, `TournamentPatch.report`, `reportState` in the
overlay (`report`, `reportRequest`). `features/report/`:
`reportModel.ts` (`buildPreview` preview, `sameSnapshot`, labels),
`ReportView.tsx` (the screen template), `NotesEditor.tsx`,
`TournamentReportPage.tsx`, `PublicReportPage.tsx` and `publicReportRoute.ts`
(`#/compte-rendu/<jeton>`, intercepted by `Root.tsx`), `AccountReports.tsx`
(“Shared reports”), `reportApi.ts`. “Report” entry in
the tournament detail, local refusal of deletion.

**Printing (handoff `COMPTE-RENDU.md`).** `ReportPrint.tsx` and
`printModel.ts` render `.cr-print`, sibling of the screen template (`.cr-screen`),
which remains the one read and shared in the application;
`reportPrint.css` takes up `compte-rendu-print.css` (hidden shell
extended to the skip link, the sync alert and the update
banner; rounds in `.cr-rounds`). Footer and banner through an
`@page` rule written by the component. The handoff's labels also apply on
screen: capitalised dates with “1er”, scores without “no GW”.
The old provisional print sheet of `index.css` is removed.

**Deviations.** “+F” of the format when a final appears in the report: the tool
does not know whether a tournament had a final that I did not play. The free name
of a deck at the table is in quotation marks even for one of my decks that was lent,
the snapshot not distinguishing them. No common table of cases between
`build_snapshot` and `buildPreview`: the preview remains an estimate, tested on
its own side.

**E2E.** `compte-rendu.spec.ts` at both widths: note modified and update
requested offline, version 1 cut on return of the network with the note,
link created and read without session, emulated printing (`.cr-print` visible, screen
template hidden), purge.

## Risks and points of attention

- First publication of the address book. An opponent's name goes onto a public
  page; the confirmation of link creation must say so, and the opponent
  notes option must say what it publishes.
- Printing depending on the browser. Engines handle page breaks and `@page`
  unevenly; Safari on iOS goes through sharing. Target:
  Chrome, the two devices of real use. A failed print elsewhere
  stays readable, the template being simple HTML.
- **Dark theme on screen, white on paper**: every colour of the
  template must have its print counterpart, otherwise light text comes out
  white on white. The print sheet starts from scratch rather than
  overriding the Nocturne variables one by one.
- **Growing snapshots**: a version with two full lists
  and their card facts weighs a few tens of KB. To be measured at A1.
- **Two snapshot constructions** (server, client preview) can
  diverge. The common table of cases of A4 holds them together.
- **Notes entered by another account** displayed on a public page:
  always as text, never as HTML.

## Lot completion criterion

A tournament played at the club, entered offline, gives a report whose
first version is cut on return of the network with the right lists; a
modified note then “Update” gives a v2, and “Update” without
a change gives none; the opponent notes option makes them
appear at the next version; the link opens without an account over HTTPS and
shows the latest version, earlier ones only if the setting
allows it, without `?v=` in any address; printing to PDF from
the application and from the public page follows the handoff on Chrome Android
and Chrome Windows; a purge takes the link down.

### Progress on F

Checklist opened on 2026-11-26, on the model of that of Lot 13, kept
up to date as the release to production went. The steps are in the order in which they
are done. The `ansible-playbook` commands are run from `ops/` (WSL), the
`uv` commands from `backend/`. v1.2.1 carries three subjects: issue #71
(`fcf5949`), the VDB type order (`5574989`) and the report (#68,
`3f9d1e0`, `928466e`, `b0a90ed`).

#### 0. Starting readings (2026-11-26)

- [X] Production and staging: `/health` at `1.2.0`, tag `v1.2.0` on `2b26ab1`,
  “Latest” release of 2026-11-23.
- [X] `origin/main` at `48cd1a4`; `issue71-compte-rendu` six commits ahead,
  nothing behind, pushed up to `b0a90ed`, without a PR. Dependabot PR #64
  (`@types/node` 22 → 26), set aside from v1.2.0, goes into v1.2.1:
  original commit `3b20524` merged into the branch on 2026-11-26
  (`0d62c3c`), so that #64 will close with the merge into `main`. Its
  CI failure came from `stock.test.tsx` and `gamesLot8.test.tsx` on a base
  earlier than #66 (jsdom 31); on the branch, `tsc` (application,
  Vite configuration, tests) and lint pass. The VPS and the CI stay on
  Node 22: the types change nothing at runtime.
- [X] Three documents outside the lot (“Take from stock” filed under Lot 15:
  the roadmap and the idea backlog, now combined in `docs/roadmap.md`,
  and `docs/lots/a-venir/prendre-au-stock-plan.md`),
  committed separately on 2026-11-26 (`204abb7`).
- [X] **Before touching production**, on the phone still on v1.2.0:
  leave an offline entry in the queue (airplane mode, close the application),
  to check at 5 that the banner waits and that the entry is replayed without loss at the
  upgrade to Dexie version 8.

#### 1. Preparation on the computer

- [X] Versions at `1.2.1` in `frontend/package.json`, `backend/pyproject.toml`
  and the two lockfiles. Contract re-exported: only its version changes; TS
  client unchanged.
- [X] README, `docs/reference/deploiement.md` (post-deployment checks, rollback
  to `v1.2.0`), `backend/.env.example` (`REPORT_RATE_LIMIT`),
  CLAUDE.md (header, `docs/roadmap.md`).
- [X] Suites rerun on 2026-11-26 on the prepared tree, `@types/node` 26
  included: `ruff` clean, pytest **3212 green and 2 `xfail`**,
  `export_openapi.py --check` up to date, no CRAP regression; lint, `tsc`
  (application, Vite configuration, tests) clean, vitest **2015 green in
  118 files** (one failure of `decks.test.tsx` under load in one run, green
  alone then in the next run), no CRAP regression, no `data-testid`
  disappeared compared with the Lot 13 baseline. e2e: **110 out of 112** after
  correction. Seven e2e tests had been left behind by the lot or came
  from the fix of issue #71: Dexie in version 8 (`reportVersions`) in
  `offline-db-schema` and the two `chercher-filtres` (including `rebuildAsDexieV5`),
  account export in form 3 in the two `lot12-compte`, and the tap on
  an empty cell, with no size, in `issue71-apercu-carte`. The two remaining
  failures, `navigation` of the `desktop` project, fail on “Reconnection
  required” because a development backend is running and
  `frontend/.env.local` points to it (known case, CLAUDE.md).
- [X] **User feedback of 2026-11-26, fixed**: issue #71, on
  phone, a tap anywhere on the line of a shared list opens
  the image, except on a control and, in revision, on the quantity (`wholeRow`
  of `CardNamePreview`, `cardRowTrigger.ts`). Seven vitest cases, e2e
  `issue71-apercu-carte` completed for the tap.
- [X] Closing baseline of the lot's `data-testid`
  (`docs/qa-baselines/testids-compte-rendu-cloture.txt`): 825 distinct static
  literals (768 at the close of Lot 13), 965 identifiers in all,
  none disappeared; the check command in CLAUDE.md targets it.
- [X] **Visual check** done by the user on 2026-11-26, with `scripts\run.ps1 preview`, at both
  widths: report screen (preview, notes edited in place, options,
  “Update”, versions), public page, “Shared reports” of
  the Account screen; card preview of issue #71 on hover and on tap;
  order of library types in the tables and the exports;
  printing from the application and from the public page, compared with the
  handoff (footer, page numbers, preview and earlier-version banner,
  no light colour on white).
- [X] Review and commit.

#### 2. Merge and staging

- [X] PR `issue71-compte-rendu` → `main`, CI green, merge.
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging`: R17 is
  applied there.
- [X] On `gurchon-staging.spigushe.com`:
  - “new version” banner on a device that has been before;
  - Account footer at `1.2.1`, like `/health`;
  - a tournament with its games: preview, “Update” (v1), note modified
    then “Update” (v2), “Update” without change (no v3);
  - ~~opponent notes option, visible at the next version
    only~~: **not verifiable in the interface**. Noted on 2026-11-26:
    no screen enters the notes of a table row
    (`participation.notes`), neither for an opponent nor for me, since
    Lot 7; the game form keeps those that exist and creates each
    row without a note. The checkbox works (service and vitest tests) but has
    nothing to publish. A “Note” field per row is pushed back to v1.2.2, with
    issues #72 and #73 (user decision);
  - link created, opened in a private window, without an account; earlier
    versions hidden, then shown once the setting is ticked, without `?v=`
    in the address;
  - purge from the report and from “Shared reports”;
  - deletion of the tournament refused as long as it has a report, then
    deletion of the report;
  - card preview on a shared list (#71), on desktop and on phone.
- [X] Noted on 2026-11-26 by the user: all the checks above
  done and compliant, except the opponent notes option, not verifiable.

#### 3. Trial of R17 on a copy of production

- [X] Done on 2026-11-26 on `vtes-20261125T033011Z.db` (backup from the
  night of 2026-11-25, v1.2.0, the most recent on the computer), copied into
  `ops/sauvegardes/essai-r17/copie.db` by `compare_db.py backup`.
- [X] `upgrade head`: `dda2c510a2f2` → `b3f1c7a9e2d4`. The **30 existing
  tables identical row by row** (11 decks, 387 rows, 2 accounts,
  1 shared link, 417 journal operations; no tournament or game
  in production), `tournament_report` and `tournament_report_version` empty,
  `integrity_check` `ok`, `foreign_key_check` empty.
- [X] Functional check on a second copy, thrown away afterwards: the API
  starts (`/health` at `1.2.1`, `/decks` 401 without session). Since production
  has no tournament, a disposable account receives a tournament and a
  game there. “Update” cuts v1, and a second update without
  a change cuts no other. The link is read without a cookie (200,
  `public, max-age=60`, without `Set-Cookie`), an unknown token returns 404
  “Report not found.”, deleting the tournament is refused (409),
  and the downgrade is refused before any change (1 report quoted).
- [ ] Optional: replay the trial on the backup of the night of
  2026-11-26 (`bash ops/fetch_backups.sh`), if entries were made
  since.

#### 4. Release and production

- [X] Tag `v1.2.1` on the head of `main`, **full release, not a
  pre-release** (`fastapi_backend` ignores pre-releases).
- [X] `ansible-playbook gurchon_hall.yml --tags backend` then
  `--tags frontend`; pre-deployment backup present and copied to
  the computer.
- [X] `/health` at `1.2.1` and `/comptes-rendus/zzzzzzzz` 404 “Report
  not found.”, without `Set-Cookie`, read from the computer on 2026-11-26;
  release v1.2.1 “Latest” on GitHub. Production database intact.

**User instruction of 2026-11-26**: scenarios that write
data (report, link, purge) are played on staging only, so as
not to pollute the production account with actions that do not correspond to
real practice. In production, only read-only readings or readings on
real entries. The three checks of step 5 that follow are therefore
moved to staging, where step 2 has already done the essentials.

#### 5. On the phone and without an account

- [X] The `prompt` mode banner waits for the entry left in the queue at 0, then
  offers the update; entry replayed without refusal or loss; IndexedDB database
  upgraded to version 8; opening in airplane mode; footer “Application 1.2.1 ·
  Server 1.2.1”.
- [X] **On staging**: report of a test tournament, notes modified
  and update requested in airplane mode, version cut on return of the network
  with the right lists. In production, at the first real use
  only.
- [X] **On staging**: printing to PDF on Chrome Android and on Chrome
  Windows, from the application and from the public page.
- [X] **On staging**: link opened without an account over HTTPS, purge that takes it
  down (done at step 2).
- [X] Closing on 2026-11-27: CLAUDE.md (header and commands, §6 for R17, `docs/lots/13b-compte-rendu/decisions.md`
  “Applied on 2026-11-26” and known limits, `docs/roadmap.md`), this plan.

**Lot closed on 2026-11-27.** Still open, outside the lot: the “Note” field per
table row, without which the opponent notes option has nothing to
publish, planned in v1.2.2 with issues #72 and #73. The optional trial of R17
on the backup of 2026-11-26 (step 3) becomes moot, R17 being
applied in production.
