# v1 roadmap (v1.0.0 to v1.2.2)

> Status: closed; v1.0.0 in production on 2026-11-17, v1.2.2 on 2026-11-28, then v2.0.0 on 2026-12-08
> Lot: Lots 0 to 13, Search, Deck display, Report, usage feedback
> See also: [roadmap.md](roadmap.md), [roadmap-v2.md](roadmap-v2.md), [CHANGELOG.md](CHANGELOG.md)

Split from `docs/roadmap.md` on 2026-12-16 (V21), at the split towards v3, without
changing the text of the lots. Their numbering, from 1 to 16, is that of the common list
from before the split; the continuation, from 17 to 28, is in
[roadmap-v2.md](roadmap-v2.md), which also keeps decisions V1 to V21.

## Lots

1. **Lot 0: Skeleton + minimal PWA**, *delivered.*
   Monorepo, FastAPI `/health`, React+Vite, manifest + service worker, automated
   tests (pytest, vitest, Playwright offline), CI. Verified by hand on
   2026-10-28: Chrome DevTools Application panel (manifest without warning,
   SW *activated*), real network cut, install prompt on mobile.
2. **Lot 1: Contract & model**, *delivered.* Tooling debts settled
   (uv + `uv.lock`, ruff, ESLint, unified scripts), model of 21 tables at the time (22
   since Lot 2), initial migration, Pydantic schemas, TS client generation
   chain. No route added:
   the contract stays limited to `/health`. CI (`astral-sh/setup-uv`, ruff, ESLint, tests)
   verified green at the first push. Dependabot in `uv` mode is confirmed: it opens
   PRs on `backend/uv.lock` (branches `dependabot/uv/backend/…`).
3. **Lot 2: CRUD**, *delivered, passes 1 and 2 (back end and contract, no UI).* Import of the
   krcg catalogue (replayable, see `docs/lots/00-02-socle/decisions.md` (decision 1)), stock by language, decks + composition, adding
   a bundle to the stock; in pass 2, complete deck legality (the five rules of
   §5), deck discriminator, archiving then logical deletion, and the contract
   conventions of §7. The OpenAPI contract has 22 operations, the TS client is regenerated;
   1358 backend tests and 21 vitest tests pass, with one accepted `xfail` (`docs/lots/00-02-socle/decisions.md`). The
   points left by the Lot 1 QA are handled: `proxy_quantity <= quantity` rechecked
   after merging with the existing line (422), ORM objects created with an explicit `db.add`.
   Two limits noted at closing have since been lifted: accent-insensitive
   search and language codes never empty (`docs/lots/00-02-socle/decisions.md`). A viewing
   UI (catalogue, collection, decks) can come before Lot 3, but any
   write on the front end side waits for the offline layer.
4. **Lot 3: Offline-first**, *delivered.* `POST /sync` (23rd operation of the contract, idempotency
   log `sync_operation`, per-batch write lock), offline layer
   `frontend/src/offline/` (Dexie, queue, replay engine, search folded
   like `fold_text`), first business UI (collection, decks) on a hash router. Complete
   detail of the decisions in `docs/lots/03-sync/decisions.md`; contract brief in `docs/lots/03-sync/brief.md`,
   documentation of the offline package in `frontend/src/offline/README.md`. 1488 backend
   tests (2 accepted `xfail`, `docs/lots/03-sync/decisions.md`) and 216 vitest tests pass; 22 Playwright tests,
   13 of which run against a real back end on a throwaway database (`frontend/tests/e2e-real/`) and
   cover the full journey (cut, entry, offline reload, network return,
   replay), end-to-end idempotency (lost response, simulated 503), refusals/conflicts
   and sync with two tabs. A defect found by QA (the
   `Retry-After` header was not exposed in CORS) was fixed before closing the lot. Two
   limits remain open by accepted decision, not by oversight: the race between a batch
   and an online write (`docs/lots/03-sync/decisions.md`), and the `downgrade` of the migration that drops the
   log (§6, `docs/lots/03-sync/decisions.md`).
5. **Lot 4: Inventory by printing**, *delivered.* Proxy permission carried by the
   deck, then inventory identity **card × language × set** across the model
   (two revisions, `6c9a178b7a1d` and `b7e41d0c9a52`), the contract (24th operation,
   `GET /extensions`; `card_set_id` in paths, writes and `/sync`), the krcg
   import (latest version of a card, placeholder set, `--json`), the Dexie mirror
   (versions 3 and 4) and the collection and decks UI. Plan in
   `docs/lots/04-inventaire/plan.md`, decisions and limits in `docs/lots/04-inventaire/decisions.md`. 1552 backend tests
   (2 accepted `xfail`), 228 vitest tests and 23 Playwright tests pass, including a new
   scenario against the real back end: two printings of the same card and language entered
   offline, placed in a deck then replayed. Development database migrated to head and
   import replayed without duplicates or identifier change.
6. **Lot 5: Mobile design pass**, *delivered.* Redesign
   of the UI on handoff "1b" (Nocturne design system, `docs/lots/05-design-mobile/handoff/MOBILE.md`):
   10 phone-first screens plus the empty, loading and not-found states, without
   change of behaviour (same routes, same data, same offline semantics).
   Added to it is acquisition from a deck (Lot 4b, back end `acquired_quantity` and offline
   layer), dressed in the same language. Plan in `docs/lots/05-design-mobile/plan.md`,
   decisions and limits in `docs/lots/05-design-mobile/decisions.md`. 1597 backend tests (2 accepted `xfail`), 247 vitest tests
   and 25 Playwright tests pass (9 `chromium`, 16 `real-backend`, count checked per
   file, by `--list` and at execution), including a new scenario against the real back end:
   a deck assembled offline with total then partial acquisition. The automated
   installability check passes, and the hand verification (Application
   panel, SW *activated*, real network cut, install prompt on
   mobile) was done on 2026-10-28. This lot covers the **mobile** display only (single column);
   desktop is outside its scope and forms a separate lot, **Lot 5bis** (handoff
   `docs/lots/05bis-design-bureau/handoff/DESKTOP.md`, plan `docs/lots/05bis-design-bureau/plan.md`), without
   shifting the numbering of the following lots.
   Lot 5bis is *delivered* (PR #17).
   **Lot 5c** is *delivered*: audit done, each gap settled, the carried gaps
   implemented and each covered by an e2e at the width where it was missing; 364 vitest
   tests and 47 Playwright tests pass (9 `chromium`, 21 `real-backend`, 3 `desktop`,
   14 `desktop-real-backend`). Verdicts in `docs/lots/05-design-mobile/decisions.md`, table in `docs/lots/05c-symetrie/plan.md`.
   Its purpose, for the record: it follows the two passes and audits the
   **functional symmetry** between mobile and desktop screen by screen, on the two
   handoffs and the two implementations, then gives for each gap a written verdict —
   carried into the mode that lacks it, out of scope with justification, or deferred to
   another lot. It exists because Lot 5bis is not in charge of designing mobile
   for what it introduces along the way (`docs/lots/05-design-mobile/decisions.md`); it builds no new
   feature and does not reopen the gaps present on both sides.
   A **Search** lot (catalogue search screen, fully offline, brief
   in `docs/lots/07b-chercher/brief.md`) comes next, and delivers its two layouts
   itself. The order proposed was Lot 5bis, Lot 5c, Search, then Lots 6 to 11,
   whose numbering does not move. In fact, Lot 6 went before Search
   (D0 of `docs/lots/06-comptes/plan.md`, `docs/lots/06-comptes/decisions.md`), then Lot 7; the user placed
   Search **just after Lot 7 and before Lot 8** (P9 of
   `docs/lots/07-parties/plan.md`, 2026-10-29).
7. **Lot 6: Accounts and multi-user**, *delivered* (PR #39). The pilot leaves
   single-user: accounts (open registration, sign in, sign out, `GET /moi`), server session of fixed 14 days in
   an `HttpOnly` cookie (hash only in the database), Argon2id hashing and rate
   limiting aligned on Barrin, `user`/`admin` role reserving `POST /langues`. Two
   revisions, `32d62f354d89` (accounts and sessions) and `89695b77ef45` (owner on
   nine tables, existing data converted to the legacy account): 25 tables,
   nine revisions. Contract at 28 operations, every business route under session, 404 for
   another account's resource; deck discriminator and stock accounting per
   account; owner already set on the Lot 7 tables. On the client side: one IndexedDB
   database per account, adoption on confirmation of the database from before the lot, pause of the
   sync engine on 401, sign out online only with warning then
   purge, account screens on mobile and desktop. Plan in
   `docs/lots/06-comptes/plan.md`, decisions and limits in `docs/lots/06-comptes/decisions.md`. 1719 backend tests pass
   (2 accepted `xfail`, `ruff check` clean), including the 28 of the authorisation matrix
   (`backend/tests/test_lot6_authorization_matrix.py`); 416 vitest tests over 30
   files (with a residual flakiness already known at Lot 5c, `docs/lots/05c-symetrie/decisions.md`), lint and
   `tsc` clean; 51 Playwright tests (8 `chromium`, 26 `real-backend`, 3 `desktop`,
   14 `desktop-real-backend`, against 47 at the closing of Lot 5c), including three account
   scenarios against the real back end: session revoked during a cut, two successive
   accounts in the same browser, sign out with a non-empty queue. Migration
   applied on 2026-10-02 to `backend/vtes.db` after a trial on a copy: 28 stock
   entries, 1 deck, 20 composition lines and 58 log operations attached to
   account `1`, stock availabilities identical before and after, backup in
   `backend/vtes.db.pre-lot6-20261002-201755.bak`. Legacy account claimed by
   the user the same day (`manage_accounts.py claim-legacy`).
8. **Lot 7: Games & tournaments**, *delivered.* The pilot's use case: record a
   game or a tournament at the club, without a reliable network. Players (one "Me" per account),
   venues, tournaments (tier, single or multi, final deck rule, number of players,
   entered ranking) and games with their table, from the player's point of view only: my
   VP, my GW, my seat, and opponents reduced to a name, a seat and a lent deck.
   VEKN rules as pure functions (VP, certain GW, single-deck, multi-deck forbidden at
   championships, final deck, ranking), checks replayed at each write that
   can break them. Two revisions, `783b24f9e769` (R10) and `e2a7819dd4a2` (R11): 25
   tables, eleven revisions. Contract at 49 operations on 29 paths, `/sync` with twenty types,
   client references of four kinds that chain within a batch and from one batch to the next.
   On the client side: Dexie version 5, overlay, provisional tally offline, certain GW
   ticked as a matter of course, labels and corrections of refusals; Games tab, address book, “Tournament
   in progress” card of the Atelier, on mobile and desktop on the handoff
   `docs/lots/07-parties/handoff/LOT7.md`. Plan and deliverables by step (A0 to F) in
   `docs/lots/07-parties/plan.md`, decisions and limits in `docs/lots/07-parties/decisions.md`. 2276 backend tests
   (2 accepted `xfail`, `ruff check` clean), including 18 for the revision check at
   start-up added after step E; 752 vitest tests over 49 files, lint
   and `tsc` clean; 59 Playwright tests (8 `chromium`, 30 `real-backend`, 3
   `desktop`, 18 `desktop-real-backend`), including the "at the club without network" scenario
   at both widths against the real back end; CRAP baselines empty on both sides.
   Migration applied to `backend/vtes.db` (R10 then R11): log, stock, decks and
   account identical to the backup, one "Me" for the only account. Verified by
   hand on a phone on 2026-11-02 (game entered in airplane mode then synced).
9. **Search lot**, *delivered, closed and verified on a phone on 2026-11-06*
   (`persist()` not recorded for lack of HTTPS, `docs/lots/07b-chercher/decisions.md`). Catalogue search screen, fully offline, on mobile and
   desktop on the handoff `docs/lots/07b-chercher/handoff/CHERCHER.md`: VDB filters, sorting, card
   sheet, sheet for adding to the deck, to the collection or both, global field and `/`
   on desktop, images per printing online, entry from a deck. Sect derived from the
   text at import, sect and title requirement read in `vteslibmeta.csv`, second
   source of the catalogue; one revision, `8ab23342a26f` (R12): 25 tables, twelve
   revisions. Contract still at 49 operations, `CardSearchItem` enriched, responses
   compressed; Dexie version 6 (`cardDetails` store, incomplete mirror without
   emptying). Fixed along the way: “Add” overwrote the deck line instead
   of adding up. Plan, deliveries by step (A0 to F) and measurements in
   `docs/lots/07b-chercher/plan.md`, brief closed in `docs/lots/07b-chercher/brief.md`,
   decisions and limits in `docs/lots/07b-chercher/decisions.md`. 2491 backend tests (2 accepted `xfail`, `ruff check`
   clean); 983 vitest tests over 61 files, lint and `tsc` clean; 73 Playwright
   tests (8 `chromium`, 39 `real-backend`, 3 `desktop`, 23
   `desktop-real-backend`); CRAP baselines empty on both sides; no
   `data-testid` disappeared. Migration and reimport applied on 2026-11-05 to
   `backend/vtes.db`, the user's data identical line by line. Its addition
   "to the collection" targets today's single collection, which will become
   the main inventory in the Inventories lot. The **Deck display** lot comes
   next, before Lot 8.
10. **Deck display lot**, *delivered, closed on 2026-11-07.* Front end only, on the
   handoff `docs/lots/07c-affichage-decks/handoff/DECKS.md` received on 2026-11-06: composition of a deck as
   two icon tables (`DeckTables`), read-only in the desktop preview and
   editable in the deckbuilder, one line per card with a detail per printing,
   `+` that takes from identical stock and does not guess, `−` at 1 that removes; clan
   icons and counts on the deck list at both widths; collapsible desktop picker
   with tabs; legality of the desktop deckbuilder as a pill with tooltip. No
   change of route, contract, `/sync`, model or Dexie version. Plan and
   deliveries in `docs/lots/07c-affichage-decks/plan.md`, decisions and limits in `docs/lots/07c-affichage-decks/decisions.md`.
   1030 vitest tests over 63 files, lint and `tsc` clean; 78 Playwright tests
   (8 `chromium`, 41 `real-backend`, 3 `desktop`, 26 `desktop-real-backend`);
   CRAP baselines empty on both sides; 475 distinct `data-testid`, each
   disappearance justified. Screenshots at 390 and 1440px validated by the user.
   **Lot 8** comes next.
11. **Lot 8: Analysis**, *delivered, closed and verified on a phone on 2026-11-13.*
   On the handoff `docs/lots/08-analyse/handoff/LOT8.md` received on 2026-11-08: list of a deck
   frozen at play into numbered versions, one per deck and per tournament, with “Freeze on
   the current list”; six closed archetypes for the whole application; opposing deck
   (main clan, archetype, name) and unnamed opponent; table positions
   up to grand-prey and grand-predator; offline statistics by deck and version, venue,
   month, position and opponent, never a percentage; list of a version, results
   of a deck, legality of a version at the date of the tournament; on mobile and desktop.
   One revision, `ac6cda5ad252` (R13): 28 tables, thirteen revisions. Contract at 51
   operations on 31 paths, no new `/sync` type; Dexie version 7. Development
   database rebuilt from scratch (F0, acceptance data). Plan and deliveries by
   step (A0 to F) in `docs/lots/08-analyse/plan.md`, decisions and limits in `docs/lots/08-analyse/decisions.md`.
   2680 backend tests (2 accepted `xfail`, `ruff check` clean); 1163 vitest tests over
   73 files, lint and `tsc` clean; 82 Playwright tests (8 `chromium`, 43
   `real-backend`, 3 `desktop`, 28 `desktop-real-backend`); CRAP baselines empty on
   both sides; no `data-testid` disappeared. **Lot 9** comes next.
12. **Lot 9: Import of decks from VDB**, *delivered, closed and verified on a phone on
   2026-11-17.* Import a decklist coming from VDB (`github.com/smeea/vdb`)
   and make it a deck of the account, attached to the Lot 4 model (card × language ×
   set lines, discriminator); not to be confused with the import of the krcg catalogue
   (`docs/lots/00-02-socle/decisions.md` (decision 1)). A list (text pasted in the `TEXT`, `TWD`, `JOL`, `LACKEY` formats, `.txt`
   file, address that carries the list) is read and matched **in the browser,
   offline**; the address of a VDB deck is read **by the server**, online
   (`GET /vdb/decks/{id}`, relay of VDB's undocumented API), with a message
   when offline. The deck is written through the existing `/sync` operations, in one
   transaction of the queue (`Outbox.enqueueAll`). **Everything enters as a proxy**, in English
   and latest set by default, as a draft, archetype chosen at import; a
   vampire reprinted without a group takes the group the crypt makes legal, failing that the
   original version, and the report says so. A deck imported by its address keeps
   the VDB identifier (`deck.vdb_deck_id`) and is **updated from VDB**. Export of a
   deck and of a played version in VDB's `TEXT` format, copied or downloaded as `.txt`.
   One revision, `5f2b8e9d0c41` (R14): 28 tables, fourteen revisions. Contract at 52
   operations on 32 paths, no new `/sync` type, no Dexie version. Plan,
   deliveries by step (A0 to F) and departures in `docs/lots/09-import-vdb/plan.md`,
   decisions and limits in `docs/lots/09-import-vdb/decisions.md`. 2848 backend tests (2 accepted `xfail`, `ruff check`
   clean); 1569 vitest tests over 89 files, lint and `tsc` clean; 90 Playwright
   tests (8 `chromium`, 47 `real-backend`, 3 `desktop`, 32
   `desktop-real-backend`); CRAP baselines empty on both sides; no
   `data-testid` disappeared. The matching is written on a common case table, which the
   Inventories lot will take up to import VDB's collection export. The
   sync of a tournament from Archon, added to this lot on 2026-11-02, left it
   on 2026-11-12: it waits for the production release of v1 (after
   Lot 11, below). **Lot 11** comes next: **Lot 10** (package the
   offline base for barrins-project), which became optional on 2026-11-17, was
   **dropped** the same day, the product being decoupled from Barrin (§1). Its number
   is not reassigned.
13. **Lot 11: Ansible deployment playbook**, *delivered, applied on 2026-11-17:
    v1.0.0 online, PWA verified on a phone over HTTPS.* `ops/gurchon_hall.yml` puts gurchon-hall online on the VPS it
    shares with barrins-project (HTTPS mandatory for the PWA, §2), with roles
    copied from that repository into `ops/roles/` since 2026-11-17:
    PWA on `gurchon.spigushe.com`, API on `api-gurchon.spigushe.com`, staging with
    `-staging`, production on the latest GitHub release, migration and catalogue
    import at each run, SQLite backup before each deployment and each
    night. Guide in `docs/reference/deploiement.md`, decisions and limits in `docs/lots/11-deploiement/decisions.md`. It is the
    **first go-live** (v1); it remained to record over HTTPS the clipboard
    copy and `persist()`, and to realign tag and release with the state of the
    repository, both done on 2026-11-20 (Lot 12, v1.1.0).

Points 14 to 16 follow the roadmap settled on 2026-11-17, at the production
release of v1.0.0, whose analysis and decisions are in
[roadmap-v2.md](roadmap-v2.md).

14. **Lot 12: Consolidation (v1.1)**, *delivered, v1.1.0 in production since
    2026-11-20, closed on 2026-11-21.* What an application in production lacks,
    without new business functionality, on the handoff `docs/lots/12-consolidation/handoff/LOT12.md`.
    Account screen (`#/compte`) at both widths: password change (the
    other sessions closed), open sessions with device and last
    use, closing of one session or of all the others, full export of the
    account as JSON, access to Sync, versions of the shell and of the API.
    Sliding sessions, 14 days without use and 90 days at most. JSON logs of
    the API, `scripts/sync_report.py`. Service worker in `prompt` mode, with a
    banner that waits for the queue. Folded sorting on both sides, shortcut legend
    `?`, "catalogue loading" state, CSS corrections of the brief.
    Backups copied to the workstation (`ops/fetch_backups.sh`); HTTPS readings
    made on 2026-11-20. Added during the lot: type check of the tests,
    tabs Played, Active, Drafts, Archived and All in Decks. One revision,
    `c4e8a1f2d7b3` (R15): 28 tables, fifteen revisions. Contract at 57 operations on
    36 paths, no new `/sync` type, no Dexie version. Plan, deliveries
    by step (A0 to F) and departures in `docs/lots/12-consolidation/plan.md`, decisions
    and limits in `docs/lots/12-consolidation/decisions.md`. 3026 backend tests (2 accepted `xfail`, `ruff check` clean,
    99 % of the lines of `app/` covered); 1720 vitest tests over 97 files, lint
    and `tsc` (application, Vite config, tests) clean; 98 Playwright tests (8
    `chromium`, 51 `real-backend`, 3 `desktop`, 36 `desktop-real-backend`);
    CRAP baselines empty on both sides; two `data-testid` disappeared, justified.
    Go-live: staging, R15 tried on a copy of the served database then
    applied in production, the first revision to be so; full release v1.1.0
    on `ddb2cf3`, which realigns tag and repository; on the phone, IndexedDB database
    upgraded and queue replayed without loss; renewed session read in the database on
    2026-11-21 (`docs/lots/12-consolidation/decisions.md`, "Appliqué le 2026-11-20").
15. **Lot 13: Sharing (v1.2)**, *delivered, v1.2.0 in production since
    2026-11-22, closed on 2026-11-23.* Public link to a decklist, live or frozen, read without an account on
    `#/liste/<jeton>` (first public route on private data); sharing sheet
    of a deck and of a played version, “Shared lists” and three purges
    in the Account screen; from the public page, exports, “Revise” without an account,
    “Duplicate” and “Compare”. Export in VDB's `TWD`, `JOL` and `LACKEY`
    formats, beside the Lot 9 `TEXT`; set art in the Collection. One
    revision, `dda2c510a2f2` (R16): 30 tables, sixteen revisions. Contract at 62
    operations on 39 paths, no new `/sync` type, no Dexie version.
    Plan, deliveries by step (A0 to F) and departures in
    `docs/lots/13-partage/plan.md`, decisions and limits in `docs/lots/13-partage/decisions.md`. 3161 backend tests
    (2 accepted `xfail`, `ruff check` clean, 99 % of the lines of `app/` covered);
    1942 vitest tests over 111 files, lint and `tsc` clean; 108 Playwright tests
    (9 `chromium`, 55 `real-backend`, 4 `desktop`, 40 `desktop-real-backend`);
    CRAP baselines empty on both sides; no `data-testid` disappeared. Independent
    of the inventories, it goes before them (V4). Go-live: staging, with a
    fix of the purge of a selection (PR #70); R16 tried on a copy of
    production then applied; full release v1.2.0 on `2b26ab1`, which brings tag
    and versions back into agreement; on the phone, the `prompt` mode banner waited for the
    queue, first verification in production, and the public links were opened
    without an account over HTTPS (`docs/lots/13-partage/decisions.md`, "Appliqué le 2026-11-22").

    **Usage feedback period** (V5), after Lot 12 and before Lot 14: live
    with v1.1 in production before the first conversion of real data,
    collect the feedback several ideas of Lot 9 are waiting for, keep a
    real collection in the tool. It ends on a decision of
    the user, not on a date.

    **v1.2.1: issue #71, order of types, report** ("shared decklist > card image
    on hover"), added on 2026-11-23 (V8, [roadmap-v2.md](roadmap-v2.md)),
    before the Report lot and without depending on it. On the public page of a
    shared list (`#/liste/<jeton>`), the image of the card is displayed on hover
    of a line on desktop, like the preview of the Collection table, and on
    touch on the phone (specified on 2026-11-23). Front end
    only: `GET /listes/{token}` already returns `image_url` in each
    `CardSearchItem`; no route, migration or `/sync` type. Generic image
    of the card (the public list has no set), explained fallback when
    offline. Only the name opens the image: in revision, the quantity keeps its
    buttons (decided on 2026-11-23). *Amended on 2026-11-26*: on touch, the whole
    line opens the image, except its controls and, in revision, the
    quantity cell (`wholeRow` of `CardNamePreview`); a mouse click on the line
    does nothing. Limited to the public page;
    `CardNamePreview` is connected through the `renderName` of `DeckTables`, so
    that another screen can take it up. *Implemented on 2026-11-23 on the
    branch `issue71-compte-rendu`*: preview in `position: fixed`
    (`cardPreviewPosition`, `.deck-table` clipping what overflows),
    `CardImageView` which takes the connectivity from the browser outside the runtime;
    e2e `issue71-apercu-carte` on touch at 390 px and on hover at 1440 px.
    *In production since 2026-11-26*, with the Report lot (entry 16).
16. **Tournament report lot (v1.2.1)**, *delivered, v1.2.1 in production since
    2026-11-26, closed on 2026-11-27.* Opened on 2026-11-23 and implemented the same
    day on the branch `issue71-compte-rendu`, merged by PR #74; tag
    `v1.2.1` on `a9573ea`. 3212 backend tests (2 accepted `xfail`, `ruff check`
    clean); 2015 vitest tests over 118 files, lint and `tsc` clean; 112 Playwright
    tests (9 `chromium`, 57 `real-backend`, 4 `desktop`, 42
    `desktop-real-backend`); CRAP baselines empty on both sides; no
    `data-testid` disappeared. Go-live: R17 tried on a copy of
    production then applied; write scenarios and PDF printing verified
    on staging, production having only received read-only readings and
    the real entry left queued (`docs/lots/13b-compte-rendu/decisions.md`, "Appliqué le 2026-11-26"). Plan in
    `docs/lots/13b-compte-rendu/plan.md`, P1 to P12 settled the same day (A0), which
    amend V7 on the PDF and the address of versions; printing handoff in
    `docs/lots/13b-compte-rendu/handoff/COMPTE-RENDU.md`. Delivered with issue #71 and the VDB order of
    types in v1.2.1, decision of 2026-11-23 (the planned v1.3 disappears). One
    revision, `b3f1c7a9e2d4` (R17): 32 tables, seventeen revisions. Contract at 70
    operations on 45 paths, no new `/sync` type, Dexie version 8.
    Answers issue #68, added to the
    roadmap on 2026-11-21 (V7), except its comments, which will close it
    in v2.x; named and not numbered, like Search,
    so that Lots 14 to 17 keep their number. After Lot 13, whose
    public link it takes up, and during the usage feedback period, since it
    converts no existing data. It starts from what the tool already knows
    about a tournament: its notes and those of its games (`tournament.notes`,
    `game.notes`, `participation.notes`, since Lot 7), my rounds, my
    final and my ranking, and the list played by each deck (one, or
    several in multi-deck, Lot 8 versions). It delivers:
    - a report on the tournament (`#/tournois/<clé>/compte-rendu`),
      generated in a **standard layout** of the application, the notes entering it as
      text, which opens, is generated and is modified **offline**; it is
      modified through the notes of the tournament and of the games;
    - **versions**, cut by a manual action, “Update the
      report”, which integrates the changes made since the previous one:
      notes, games, ranking, played lists, everything used to generate it.
      There is only a new version if one of these elements has changed. An
      update can modify all of the text, and each version **locks**
      what it contains, entered notes included;
    - an **always live public link** (no frozen link, unlike the
      Lot 13 lists), which shows the latest version;
    - earlier versions readable by any visitor of the link, **if the
      owner allows it** in the settings of the report, chosen
      in the page: no address carries `?v=<n>` (amended on 2026-11-23);
    - a **PDF obtained by printing the page** of the application, on a dedicated
      print stylesheet, laid out by a Claude
      Design handoff for white paper; it therefore also works offline (amended on
      2026-11-23: no more server PDF or rendering library on the back end side).

    The names of opponents and the decks played at the table are **public** in
    a shared report: it is the first time the tool publishes the
    address book. The notes about opponents are only so if the user
    includes them, in the options of the report. **Comments** are **postponed to v2.x**, then to v3 or later (V14; point 23 of [roadmap-v2.md](roadmap-v2.md)),
    with their extension to the shared lists of Lot 13; a version will then
    also lock the comments. Decisions taken by the user on 2026-11-21
    (V7, [roadmap-v2.md](roadmap-v2.md)). A version of the report
    designates the Lot 8 decklist versions it shows: after a “Freeze
    on the current list”, the report must be regenerated to display the
    new list.

    **v1.2.2: usage feedback**, *delivered, in production since
    2026-11-28* (issues #72 and #73 closed at production release). Opened
    on 2026-11-27 on the branch `issues72-73-notes-adversaire`, merged by
    PR #78; tag `v1.2.2` on `e68a3a7`. 3293 backend tests (2 accepted
    `xfail`, `ruff check` clean); 2040 vitest tests over 120 files, lint and
    `tsc` clean; 112 Playwright tests (9 `chromium`, 57 `real-backend`, 4
    `desktop`, 42 `desktop-real-backend`); CRAP baselines empty on both
    sides; seven `data-testid` disappeared, justified. Go-live: write
    scenarios on staging, R18 and R19 tried on a copy of
    production then applied, phone verified read-only and through the
    entry left queued (`docs/lots/13c-retours-usage/decisions.md`, "Appliqué le 2026-11-28"). Content settled by the user on
    2026-11-26 and completed on 2026-11-27 (report screen, display name),
    two revisions, R18 and R19, and one route, `PATCH /moi` (no `/sync` type, no
    Dexie version). Issue #72: no more manual recomputation of legality (pill,
    `R`, "recalculate" on mobile), the automatic reread is enough; label
    “Legal” or “Illegal”, reasons on hover on desktop and on touch on the
    phone; on a read error, one modifies the deck to restart.
    Issue #73: “Add a product” chooses from a drop-down list of all
    products, grouped by set, most recent first, instead of the
    two-character search. Table notes: a “Note” field per row of
    the table in the game form, mine included (the initial
    draw, when the game notes tell how it went), without which the
    report box “Include the notes about opponents” has nothing to
    publish; my note appears in the report behind a box “Include my
    table notes”, ticked by default (R18, `tournament_report.include_my_notes`). Plan, settled points
    (P1 to P6, on 2026-11-27) and steps in `docs/lots/13c-retours-usage/plan.md`. The report
    screen is remade on the handoff `docs/lots/13c-retours-usage/handoff/COMPTE-RENDU-ECRAN.md`
    (panel on desktop, Settings sheet on the phone), and my row there carries the
    display name set in the Account screen, with a “Me” badge. It
    first ships the open Dependabot PRs (#75, #76, #77), validated by
    the same test pass.
