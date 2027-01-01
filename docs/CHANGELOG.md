# Version log

> Status: steering, one entry per production release (checklist of [deploiement.md](reference/deploiement.md))
> Lot: all, since v1.0.0
> See also: [roadmap.md](roadmap.md), [README.md](README.md), GitHub releases (`Spigushe/gurchon-hall`)

One version per entry, the most recent first. The date is that of the production
release; the GitHub release carries its own publication date, sometimes the
next day (v1.2.0 published on 2026-11-23, v1.2.1 on 2026-11-27). The detail of each
version is in the notes of its release and in the lot's `decisions.md`.

## v2.9.0, 2027-01-01

Lot 22, card scan in beta, on the branch `feat/lot-22-card-scan` (PR #121 merged as `42c9ceb`), with the review of the
translations (PR #122). Two revisions: R25 (`c4e8b2f71a35`), `scan` and `study_photo`, `scan_sharing`
and the `tester` role on `user_account`, the `sync_operation` CHECKs widened; R26 (`f1d6a93b7c28`),
`catalog_version`. 40 tables, 103 operations on 68 paths. Three `/sync` types, `scan.confirm`,
`scan.delete` and `account.set_scan_sharing` (35 types, 13 resource kinds). No new version of the
Dexie mirror: scans have a database of their own on the device.

- Scan of cards in a burst or from photos, read on the device by the `card-scan/` library, offline
  after a first download of about 10 MB. Each reading waits in “Scans to review” for a validation, a
  correction or a deletion; photos wait on the server for 7 days at most.
- Study set: one correction in two and one validation in three, once the person has answered about
  sharing. Screen `#/etude` for the roles `tester` and `admin`.
- Promos krcg does not have, or does not illustrate: they are in the catalogue, their images
  downloaded and cropped on the server. A “Promo” set is no longer proposed by default, unless it is
  the card's only one.
- A device downloads the catalogue again by itself when an import has changed it.
- Help article and guided tour “Scan cards”; “Discover the app” shows the scan, opens the screen of
  each step and keeps its card above the tab bar.
- Translations reviewed in the five languages, one glossary in `frontend/src/i18n/README.md`, no
  gendered word for a person (PR #122). Refusals of the account forms and the manifest are translated.
- Language choice above the sign-in button; counters of the tournament form kept inside the sheet on
  phones.
- A queue written by v2.8.0 replays as is. A v2.8 server refuses the three new types with 422: the
  back end is deployed before the front end, or with it.

Decisions: [lots/22-card-scan/decisions.md](lots/22-card-scan/decisions.md).

## v2.8.0, 2026-12-31

Lot 21, interface languages, on the branch `feat/i18n` (PR #112 merged as `4352677`). One revision, R24
(`a7d3c1e94b60`): `locale` and `card_language` on `user_account`, and the
`sync_operation` log recreated with the details of refusals; still 37 tables. Two
routes, `PUT /moi/langue` and `PUT /moi/langue-cartes`: 88 operations on 56 paths. Two
`/sync` types, `account.set_locale` and `account.set_card_language` (32 types, 12 resource
kinds). No new Dexie version.

- Interface in English, French, Spanish, German and Brazilian Portuguese. English is the
  default, existing accounts included. The choice is made on the Account page, the sign-in
  screen and the public pages; it is kept on the account and works offline. Help and
  tutorials are translated too.
- Default card language, on the Account page: the forms and the proxies of an import start
  from it. It is English until chosen (it was French); nothing already recorded changes.
- Refusals are sent as codes with their params, listed in `contracts/error-codes.json`,
  and shown in the interface language, with the server's English sentence as fallback.
- “Update from VDB” recognises notes already imported whatever the language they were
  imported in.
- The origin check now covers `PUT` requests.
- Back end, documentation, scripts and release notes in English.
- A queue written by v2.7.1 replays as is. A v2.7 server refuses the two new types with
  422: the back end is deployed before the front end, or with it.

Decisions: [lots/21-langues/decisions.md](lots/21-langues/decisions.md).

## v2.7.1, 2026-12-31

Fixes and usage feedback after v2.7.0, on the branch `fix/v2.7.1`, one PR per
subject (#111, #113, #114 and #115), gathered by PR #117 merged as `8e14d01`. Front end
only: no new revision, route, contract field, `/sync` type or Dexie version. The database
stays at `e5c9a1f37b24` and the contract at 86 operations on 54 paths.

- Symbol of the Hecata clan, missing from the clan font: it is displayed wherever the
  other clans have theirs, printing included (#111).
- Desktop top bar: it fits on one line when sync fails or offline, and the account menu
  no longer leaves the screen. Below 1200 px wide, the shortcuts `G A`, `G C`, `G D` and
  `G P` still work but are no longer displayed (#113).
- “Update from VDB” also offers the notes when the VDB description differs: both texts
  can be read before choosing. Notes already written in the application are kept by
  default, and an empty description erases nothing (#114).
- Help: an eleventh article, “Playing on Master of the Night”, with the first images of
  the help centre, readable offline (#115).
- Home page: “Paste a VDB link” becomes a pill and only appears where the browser does
  not offer the copied link by itself.
- A queue written by v2.7.0 replays as is.

Decisions: [out of lot](lots/hors-lot/decisions.md) (Hecata, top bar),
[Lot 9](lots/09-import-vdb/decisions.md) (notes),
[Lot 19](lots/19-aide-utilisateur/decisions.md) (article) and
[Lot 20](lots/20-lien-jeu/decisions.md) (home page button).

## v2.7.0, 2026-12-31

Lot 20, link with Master of the Night, placed before Lot 16 (V27 of
[roadmap-v3.md](roadmap-v3.md)), on the branch `feat/lien-jeu` (PR #110 merged as `29bc222`). No new
revision, route, `/sync` type or Dexie version: the database stays at
`e5c9a1f37b24` and the contract at 86 operations on 54 paths. Two fields are added to the
contract: `played_decklist`, optional, in `GameCreate` and `game.create`, and
`snapshot` in `VdbDeckRead`.

- Link with the game. “Copy for Master of the Night” gives the game a deck and its
  list; at the end of a game, “Send to Gurchon” opens an entry already filled in,
  saved only after validation. The deck is found by its reference, by VDB or
  by its list, and the game keeps the list really played. A link received during an
  entry waits until it is finished. “Paste a link” remains the fallback when the PWA
  does not catch the link. Format: [reference/lien-jeu.md](reference/lien-jeu.md).
- Copied VDB link. The application offers to import the deck whose address has just been
  copied on VDB, or to update it if it is already linked, on any page. A live deck
  stays linked to VDB, a snapshot or a list carried by the address does not.
- Games, Tournaments, Statistics and report in the same style: the result in large,
  “Game Win” as a tag, cards on the phone, a list and a panel on desktop.
  Statistics show one axis at a time. The printing of a report does not change.
- Tournament in progress: a pill counts them in the “Tournaments” tab, and “Enter the
  ranking” leads, at the top of the page, to the step that finishes the tournament.
- Final won on ranking: the Game Win of a final is recorded from 0.5 VP, a
  VP tie being broken by the ranking of the rounds (VEKN 3.7.5). Other
  games keep the 2 VP threshold.
- Deck actions gathered into three menus, Edit, Collection and Share, at the top
  of the editor on the phone.
- Sync: correcting a refused operation, on desktop, starts again from the values
  of the chosen operation, and not from the one displayed before.
- Staging: name and icon specific to the staging PWA.
- A queue written by v2.6.0 replays as is. A game with
  `played_decklist`, sent to a v2.6 server, is refused there: back end and front end are
  deployed together, and before the public release of the button in the game.

Decisions: [lots/20-lien-jeu/decisions.md](lots/20-lien-jeu/decisions.md).

## v2.6.0, 2026-12-30

Lots 15 and 19 taken up in parallel on 2026-12-19 (V24 of
[roadmap-v3.md](roadmap-v3.md)), for the home page and onboarding, on the branch
`feat/accueil-guide` (V25, PR #97 merged as `93e74bb`, release published on
2026-12-29). One
revision, R23 (`e5c9a1f37b24`), after that of loans: a new table,
`tutorial_progress` (37 tables), and the
`sync_operation` log recreated to widen its two CHECKs. One new `/sync`
type, `tutorial.record` (30 types, 11 resource kinds), and two routes,
`GET /moi/tutoriels` and `PUT /moi/tutoriels/{tutorial_key}`: 86 operations
on 54 paths. Version 12 of the Dexie mirror (`tutorialProgress` store).

- Home page (Lot 15, no data change). The set-up is done in
  the home page, as a table on desktop and a list on the phone; its steps
  are concurrent, “Done” or “To do”, with a button on each step
  not done (D1, D7), and “Hide” removes the block for the account, for good
  (D12). Two lists of five decks at most, “Recently edited” and
  “Recently played”, show when and a legality badge (D9); the “To
  do” block is removed, the sync alert remains alone. The latest
  games have a link to the statistics (D5). The home page no longer makes any
  server call: the legality of a deck has a TypeScript twin, on a case table
  common with the server (D2, D6). The collection figure counts
  owned copies, not lines. Counters are only displayed when
  non-zero, box by box, the row disappears on an empty account (D8), and the
  “GW” box only counts the last three months (D9). On the phone, the
  counters fit in a square, over two equal columns.
- Help centre (Lot 19). The page `#/aide`, with deep links
  `#/aide/<article>`, carries ten Markdown articles embedded in the PWA, hence
  readable offline, filed in five categories and searchable. A “?” icon
  in the top bar and on the phone leads to it, with contextual
  links from the Collection, the Decks and Sync, and a “Help”
  entry in the account menu, on desktop.
- Tutorials (Lot 19). Two walkthroughs, “Discover the app” and “Add a
  card to your collection”, which highlight an element and are driven from the
  keyboard; they save no business data. The home page offers the tour at
  first launch, never automatically. The outcome of a tutorial, finished or
  quit, is remembered per account: the most advanced status wins, within
  the limit of 100 rows per account. No reset (D5), and the
  progress stays out of the account export (D6).
- Loans in the onboarding: a fourth set-up step, the loans button
  as a secondary action on the home page, a help article “Loans and
  borrowings” and an eighth step of the guided tour.
- Assembly checklist: the boxes of a card that do not fit on one
  line go to an additional line, on screen and in print.
- “Newly acquired cards”: the stepper moves to the left of the line.
- Deployment: nginx compresses the front end's static files (`react_frontend`
  role), 856 KB to download for the complete application instead of
  2,270 KB.
- Documentation: roadmap split by version (`roadmap-v1`,
  `roadmap-v2`, `roadmap-v3`), architecture vision of the ecosystem and
  proposal for modular splitting.
- Dependencies: update of the Dependabot groups of the front end (9 packages, including
  `vite` 8.4.3 and `@playwright/test` 1.66.0) and of the back end (`fastapi` 0.168.1,
  `ruff` 0.17.7).
- A queue written by v2.5.1 replays as is after the mirror upgrade.
  A queue that carries a `tutorial.record`, sent to a v2.5 server, is
  refused there: back end and front end are deployed together. The `downgrade` of R23 is
  refused as soon as a progress or a `tutorial.record` operation exists. The
  revision was tried on a copy of the served database before going live.

Decisions: [lots/15-accueil/decisions.md](lots/15-accueil/decisions.md),
[lots/19-aide-utilisateur/decisions.md](lots/19-aide-utilisateur/decisions.md).

## v2.5.1, 2026-12-29

Follow-ups to Lot 14b and fixes, issues #100 to #106, PR #107 merged as
`98bc2d2`, tag on the closing commit, which only changes the documentation. No revision or Dexie version. The contract keeps its
84 operations: `LoanUpdate` gains an optional field, `base_lines` (D37), and
two error descriptions change.

- A borrowed card that serves no deck enters a deck in one gesture,
  by every path: picker, card detail, “Take from stock”,
  import and update from VDB, addition from Search. Free copies go
  first, and the `+` of a line never takes a borrowed card as a matter of course
  (D24, D31, D34). “+ A borrowed card”, in the detail of a line,
  first replaces a proxy of the card, even of another printing (D33).
  A “Complete” deck receives one: the proxy permission opens for the duration of the
  gesture (D30). The summary counts the cards by lender (D35).
- D12 counts the cards lent during the tournament, on both sides of the
  twin. Championship refusals are written one sentence per line, with the
  numbers in bold, by a single component (#101); a tournament that becomes
  a championship returns D12 and D20 in the same 409.
- On a card's sheet, “Lend” first, then “Borrow”, at 44 px
  (D26); on the phone, the address book buttons stay on the name line
  (D27); the loan counters take the `CountStepper` format (D32,
  D36).
- The update popup shows the notes of all the versions released
  since that of the device (D29). The “Version log”
  (`#/compte/versions`) keeps them all and can be read offline; it opens
  from the Account screen and, on desktop, from the account menu (D39).
  `release-notes.json` carries a `releases` list, read without a token at
  deployment.
- A replayed `loan.update` no longer erases a return entered on another device:
  the server merges line by line against `base_lines` and refuses with
  `conflict`, writing nothing, a touched line that has changed (D37, acceptance
  T10). A returned line that names a deleted deck no longer prevents modifying
  the loan.
- Long names no longer overflow, at 390, 320 and 1440 px (D38, acceptance T21).
  Below 440 px, “Lent to …” moves to its own line in “My loans” and the
  log, and the name of a card takes its own row in the composition of a deck,
  where it disappeared at 320 px.
- The CI gains a fourth job, “Style et débordement”: Stylelint, Prettier
  on the CSS, an e2e check of overflow and overlap, and on a
  PR a comparison of images of the CSS of the base and the head, which reports
  without blocking (D38). Seven npm vulnerabilities of the build tools are
  fixed.
- Technical: the `CatalogProvider` leak that turned the CI red
  intermittently is fixed (#104); the pytest warnings are treated
  at the cause, with Starlette 1.11.2 (#105).

Decisions: [lots/14d-suites-prets/decisions.md](lots/14d-suites-prets/decisions.md),
acceptance: [lots/14d-suites-prets/recette.md](lots/14d-suites-prets/recette.md).

## v2.5.0, 2026-12-28

Lot 14b, card loans, PR #99, tag on `ed713c1`. One revision, R22
(`d4b7e2a9c615`), which creates `loan`, `loan_line` and `loan_return` (36 tables) and
recreates the `sync_operation` log with a `loan_id` column; no
data conversion. Four new `/sync` types (`loan.create`,
`loan.update`, `loan.return`, `loan.delete`, twenty-nine in all) and six routes
under `/prets`: 84 operations on 52 paths. IndexedDB database at version 11
(110 in the Application panel), with a `loans` store; account export
in shape 5.

- “My loans”, a fictitious storage place of the Collection under “Unsorted”, shows
  the loans in progress in both directions; its “Loan log” keeps the
  closed loans. Both can be sorted by due date, overdue first, by date,
  card, quantity, person, direction or notes.
- One lends from a storage place or from a deck, to a person of the address book or
  created on the fly, with an expected return date if wanted. A lent card
  is no longer free; lent from a deck, it stays in its line
  with the “lent” icon. A loan is returned in one or several goes, can be
  modified and deleted.
- A borrowed card enters “My loans”. It can serve a deck, where
  it takes the place of a proxy of the same printing, through “For a deck” at
  the entry of the borrowing or through “Replace with a borrowed card” in the
  detail of the line. Returned, or removed from the line by the “−”, it leaves
  a proxy again (D23). A deck that the borrowing makes complete loses its
  proxy permission and gets it back on return. A borrowed card that serves
  no deck is offered nowhere.
- In national championship, Grand Prix and continental championship, the
  entry of a game refuses a deck that has a card lent during the tournament
  (D12) or that plays a proxy (D20, VEKN rules 4.5). A borrowed card
  counts as real there if it is in the deck from the first to the last day. The
  games of a tournament already finished are not checked (D22).
- “Borrow” and “Lend” on the sheet of a card of the Collection; on
  the home page, “Lend a card”, which becomes “Track my loans” as soon as a
  loan is running, and overdue ones signalled.
- The address book adds a person or a venue directly, through the field at the head
  of each list; a person who has a loan cannot be deleted.
- Everything works offline, loans and returns included. A queue written by
  v2.4 replays as is; a `loan.*` operation sent to a v2.4
  server would be refused there with a 422: back end and front end are deployed together.

Decisions: [lots/14b-prets/decisions.md](lots/14b-prets/decisions.md),
acceptance: [lots/14b-prets/recette.md](lots/14b-prets/recette.md).

## v2.4.0, 2026-12-14

Lot 18, change the printing of a deck line, PR #94, tag on `d7f6ab7`.
One revision, R21 (`c18e5a7d3f20`), which widens the type CHECK of the
`sync_operation` log; no new table or column, no Dexie version. One
new `/sync` type, `deck_card.reprint`, and its route: 78 operations on
49 paths.

- Change the printing of a deck line. In the detail of a card, the
  “Printing” button at the end of a line unfolds a control under it. Proxies
  can move to any set and any language,
  in full or in part: one can change only the language. Owned
  copies move to a printing that has free copies; if “Unsorted”
  does not have enough, one chooses the storage places from which to take the rest,
  transferred to “Unsorted”. A line that already exists in the chosen
  printing absorbs the change, owned and proxies counted separately. The
  freed copies return to “Unsorted”. The change goes through in
  full or is refused, the original line intact.
- “Replace proxies” collapses behind a pill
  “Replace proxies · N”. Unfolded, it offers first the free
  cards of the collection, if any, then “Newly acquired cards”:
  one counter per proxy line and a single “Confirm · N” for all the
  lines, sent in a single transaction of the queue.
- “+ A proxy” joins the buttons for adding from stock, on the same row.
- The Dark Pack mention sits at the bottom of the screen, on every page, including
  a shared list and a public report, which now share
  the same header brand. It is not printed with the report.
- An archived deck no longer has “Printing” or “Assembly checklist” (D17,
  observed during acceptance).
- The branch also carries the review of the visual redesign (V16): Collection
  filters as pills, bulk deletion in three stages, detail of a
  proxy card. The CI now holds coverage floors: 98 % of
  lines on the back end; on the front end, 97 % of statements, 98 % of lines, 97 % of
  functions and 90 % of branches.
- A queue written by v2.3 replays as is. A queue that carries a
  `deck_card.reprint`, sent to a v2.3 server, is refused there: back end and front end are
  deployed together.

Decisions: [lots/18-impression-proxy/decisions.md](lots/18-impression-proxy/decisions.md),
acceptance: [lots/18-impression-proxy/recette.md](lots/18-impression-proxy/recette.md).

## v2.3.0, 2026-12-12

Lot 17, missing cards and assembly, PR #93, tag on `a362a1a`. No revision,
contract unchanged in shape,
no new `/sync` type.

- The status of a deck is no longer set by hand, it is computed. A deck is
  “Complete” when its list is legal on that day and it plays no proxy:
  it is ready to play with your own cards. Every other deck is “In
  preparation”. The “Mark as assembled” button disappears, the “Assembled” tab
  is called “Complete”, and the home page counts the “complete decks”. A deck
  can also change status on the day a card is banned or a set
  becomes legal.
- On update, the decks until now “Assembled” that play proxies move to
  “In preparation”. In production, eight decks are in that case. They
  become “Complete” again once their proxies are replaced by real
  cards, for example with “Take from stock”.
- The assembly checklist, from the page of a deck that plays proxies: one
  line per card and one box per copy, grey for a card already in the
  deck, coloured for a proxy that a free card of your collection can
  replace, empty for a card to get hold of. A coloured box says, on hover
  or touch, in which storage places the free cards are. “POD” signals
  the cards available in print on demand. The deck's notes are at the
  top, a legend at the bottom. It prints on an A4 page and opens offline.
- When a modification makes a deck complete, the proxy permission is
  withdrawn by itself, and the “proxies allowed” mention disappears from a
  complete deck. A still illegal deck keeps its own. The box stays in
  “Edit” to put it back.
- An advanced vampire carries the ADV icon in the deck tables.
- Offline, the status and the proxy permission remain those the server last
  gave, until the sync.

Decisions: [lots/17-manques-assemblage/decisions.md](lots/17-manques-assemblage/decisions.md),
acceptance: [lots/17-manques-assemblage/recette.md](lots/17-manques-assemblage/recette.md).

## v2.2.0, 2026-12-10

VDB import lot, PR #89, tag on `a71a86e`. No revision, contract unchanged,
no new `/sync` type: only the order of the writes of a deck changes.

- When importing a VDB deck, a form offers card by card the free
  copies of the collection, storage place by storage place, in any language and any
  set; nothing is chosen in advance. What is not taken enters as a proxy,
  as before. A card taken from another storage place moves to “Unsorted”
  (as long as Lot 15 is not done).
- “Update from VDB” offers the same copies for the cards
  added and the increases, and its list of changes says what comes from the
  collection.
- “Take from stock” replaces the proxies of a deck with the free copies,
  for the whole deck or, from its detail, for a single card; the proxy
  permission goes when none are left.
- In the detail of a card, a copy from stock replaces a proxy instead
  of adding a card, “Add to my collection” replaces “One proxy fewer”, and
  a line that mixes owned cards and proxies is displayed on two rows.
- Offline, a card taken from the collection is written in two stages: the line in
  proxy, then the take. If another device took the copies in the meantime,
  only the take is refused and the line stays in proxy. This also applies to a
  simple addition to the deck in a deck that allows proxies (P11, arising from the
  acceptance on staging).

Decisions: [lots/14c-import-vdb/decisions.md](lots/14c-import-vdb/decisions.md),
acceptance: [lots/14c-import-vdb/recette.md](lots/14c-import-vdb/recette.md).

## v2.1.0, 2026-12-09

Out of lot, PR #88 and the fix `bae18e4`, tag on `bae18e4`. No revision,
contract unchanged, no new `/sync` type.

- Bulk deletion in the Collection, following usage feedback: a precon added
  in the wrong language could only be removed line by line. “Select”
  puts a box in front of each line (mobile and desktop), and a ticked line
  shows “− 1/3 + to delete”. “Delete the N displayed lines” takes what
  a search, a filter or a storage place shows, and is only offered
  under one of them. A sheet summarises the lines, then confirms.
- Only free copies leave: an entry partly played by a deck
  goes down to the number played, a line entirely played stays, and the sheet says
  in which deck. Fixed at acceptance on staging, before production: the
  tag, first set on `8b1cb5b`, was moved to the fix.
- The writes go into the queue in a single transaction
  (`actions.writeStockEntries`): deletion works offline.
- Roadmap: v2.1 being taken, the planned lots move back by one
  minor version (V12); the VDB import lot moves to v2.2.

## v2.0.1, 2026-12-09

Out of lot, PR #84, #85 and #87, tag on `1ec0318`. No revision, contract
unchanged.

- A popup announces a new version with the notes of its GitHub release,
  read at production deployment into `release-notes.json`, and only offers
  “Update” once the queue of entries is empty; it replaces the
  banner. The notes only appear from the next version on: a
  v2.0.0 shell cannot read them and still shows the banner.
- The application is called “Gurchon Hall: VTES collection, decks and results”
  (manifest and page title), and the “Atelier” screen becomes “Home”.
- An unstable vitest test stabilised (#84).
- Deployment: the JS chunks of previous builds stay served for 90 days,
  and a file absent from `/assets/` returns a 404. Without that, a page left
  on the old version during the update received the home page instead
  of a chunk and stayed blank until reload (seen on
  staging when going from 2.0.0 to 2.0.1, fixed before production, commit
  `36e9a85`).

Decisions: [lots/hors-lot/decisions.md](lots/hors-lot/decisions.md), and
[reference/deploiement.md](reference/deploiement.md) for the release notes
and the kept chunks.

## v2.0.0, 2026-12-08

Lot 14, inventories and binders, PR #82, tag on `fad8743`. Revision R20, the
first to convert production data.

- Storage places (binder, box, drawer, other) with pictogram and colour, and
  “Unsorted”, reserved, where R20 puts the whole collection from before; managed in
  a “Storage places” sheet, offline included.
- Collection in “All” view: one line per card, language and set, with the
  total and one symbol per storage place and per deck; filters by storage place (in
  the address) and by library card type.
- Sheet of a line by storage place, “Store…” (`stock.transfer`), “Add to
  another storage place”; “Storage place” field at creation, at adding a product and in
  Search. Deleting a full storage place pours its content into “Unsorted”.
- The deck becomes a computed zone and still draws from “Unsorted”; the choice
  of the storage place of a deck comes in Lot 15.
- Contract at 77 operations on 48 paths, four more `/sync` types (24), Dexie 10,
  account export in `format_version` 4.
- The shell probes the server version and offers a new version within
  a few minutes (acceptance T10); entry chunk brought from 633 down to 140 kB.
- Dependabot updates #80 and #81.

Decisions: [lots/14-inventaires/decisions.md](lots/14-inventaires/decisions.md),
acceptance and go-live readings in
[lots/14-inventaires/recette.md](lots/14-inventaires/recette.md).

## v1.2.2, 2026-11-28

Usage feedback, PR #78, tag on `e68a3a7`. Revisions R18 and R19.

- The legality of a deck rereads by itself, with no click or `R` key (issue #72);
  a single “Legal” / “Illegal” pill, reasons on hover or touch.
- “Add a product” chooses from a list grouped by set (issue #73).
- A note per row of the table of a game, mine included, and the box
  “Include my table notes” of the report, ticked by default.
- Report screen remade (panel on desktop, Settings sheet on the phone).
- Name to display in reports, set in the Account screen (`PATCH /moi`),
  taken up in the account export without changing `format_version`.
- Dependabot updates #75, #76 and #77.

Decisions: [lots/13c-retours-usage/decisions.md](lots/13c-retours-usage/decisions.md). Issues
#72 and #73 were closed at production release.

## v1.2.1, 2026-11-26

Tournament report and issue #71, PR #74, tag on `a9573ea`. Revision R17.

- Report of a tournament (issue #68, without its comments): fixed layout fed
  by the notes, offline preview, versions cut by the server, public link
  always live, PDF through printing the page.
- Image of a card on hover or touch of a line on a shared list
  (issue #71).
- All decklists follow the VDB order of library types.
- Account export in `format_version` 3.

Decisions: [lots/13b-compte-rendu/decisions.md](lots/13b-compte-rendu/decisions.md).

## v1.2.0, 2026-11-22

Lot 13, sharing, tag on `2b26ab1`. Revision R16.

- Public link to a decklist, live or frozen, read without an account on `#/liste/<token>`,
  revoked only by a purge.
- From the public page: export, “Revise”, “Duplicate” and “Compare”.
- Export in VDB's `TWD`, `JOL` and `LACKEY` formats; set art in the
  Collection.
- Fix of the purge of a selection found on staging (PR #70).

Decisions: [lots/13-partage/decisions.md](lots/13-partage/decisions.md).

## v1.1.1, 2026-11-21

Out-of-lot fix, tag on `c954d51`, without revision.

- Sign in with the address or the user name, in a single field.
- “Show password” button and password rules ticked at
  registration.

The version numbers had not been bumped: `/health` and the Account screen
still displayed 1.1.0 until v1.2.0. Decisions:
[lots/hors-lot/decisions.md](lots/hors-lot/decisions.md).

## v1.1.0, 2026-11-20

Lot 12, consolidation, tag on `ddb2cf3`. Revision R15, the first applied to the
production database.

- Account screen: password, open sessions and closing, account export.
- Sliding sessions, 14 days without use and 90 days at most.
- Service worker in `prompt` mode, with a banner that waits for the queue.
- JSON logs of the API, `scripts/sync_report.py`, `ops/fetch_backups.sh`.
- Folded sorting, shortcut legend `?`, tabs of the deck list.
- Fix of the “Ex.” field of the Collection with jsdom 31 (PR #66).

Decisions: [lots/12-consolidation/decisions.md](lots/12-consolidation/decisions.md).

## v1.0.0, 2026-11-17

First go-live (Lot 11), on `gurchon.spigushe.com`. It contains
Lots 0 to 9, Search and Deck display. First published as a pre-release, it was
turned into a full release because the deployment role only reads
`/releases/latest`. The tag had been cut before the domain correction in
`ops/`, realigned by v1.1.0.

Decisions: [lots/11-deploiement/decisions.md](lots/11-deploiement/decisions.md) and
the directories of the previous lots.
