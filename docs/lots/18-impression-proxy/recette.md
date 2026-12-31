# Lot 18: staging acceptance tests and release

> Status: proposed on 14 December 2026, run the same day on `gurchon-staging.spigushe.com` (branch `lot-v24`, CI green on `c7d0dfe`, then on `c8c3cf0` after D17); **v2.4.0 in production on 14 December 2026** (PR #94, tag on `d7f6ab7`), release steps 1 to 5 done
> Lot: 18, changing the printing of a deck line (v2.4)
> See also: [plan.md](plan.md) (case table, client writes), [decisions.md](decisions.md) (D1 to D16, C1 to C14), [../17-manques-assemblage/recette.md](../17-manques-assemblage/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

One revision, R21 (`c18e5a7d3f20`), which recreates the `sync_operation` journal to
widen its type CHECK; no new table or column, no Dexie version. A new `/sync` type,
`deck_card.reprint`, and its route: 78 operations on 49 paths. What changes in use:

- the “Printing” button in a card line of a deck, which unfolds the control under
  it: the part that changes (“Proxies” or “Owned”), the target printing, the number,
  and for owned copies the storage places from which to take what “Unsorted” is
  missing;
- “Replace proxies · N”, a folded pill in a card's detail, which gathers the
  conversion from the collection and the “Newly acquired cards”, with a single
  “Confirm · N” for all the proxy lines;
- “+ One proxy” on the row of additions from stock;
- the Dark Pack footer at the bottom of the screen, including on the two public
  pages.

Nothing is written in production: everything is run on staging. The “Auto” mention
of each test says what an automated test already covers; attention goes to what it
does not see: the real rendering, touch, real devices, a real queue.

## What the trial on the copy of production announces

Trial on 14 December 2026 on a copy of the backup of 12 December 2026 at 03:30 UTC
(`vtes-20261212T033001Z.db`, revision `af86e280b054`), taken by
`compare_db.py backup` into a temporary folder, the original backup and
`backend/vtes.db` never opened for writing:

- `alembic upgrade head` applies R21 in 1.6 s;
- `compare_db.py diff` before and after: the 33 tables identical, journal included
  (712 rows), `integrity_check` ok, no foreign key discrepancy;
- `alembic downgrade af86e280b054` then `upgrade head` on the same copy: again
  identical to the original (the journal does not yet carry any
  `deck_card.reprint`, the downgrade is allowed).

On this copy, all 12 decks allow proxies and their 420 lines play some (1140 proxies
in all): every production line can change printing as soon as released. The copy
dates from before v2.3.0; redo the trial on the previous day's copy before the
release (release, step 2).

## Before starting

The order matters for only one thing: T12 (replay of a v2.3 queue) is prepared
**while staging still serves v2.3.0**. If staging already serves `lot-v24`, R21 has
been applied there and v2.3 no longer restarts on it (the API refuses a database
that is not at the head of its scripts): see the variant of T12.

### Data prepared on staging

On 14 December 2026, a test account, `recette-lot18` (staging only, password outside
the repository), received through the API what is needed to run T1 to T11 without
entering anything. All lines are in English unless mentioned; every deck allows
proxies.

| Deck | Used for | Contents |
| --- | --- | --- |
| T1 Proxies | T1, T2, T10 | Govern the Unaligned, 3 proxies; list shared live (`#/liste/_7ORi51P`) |
| T3 Fusion | T3 | Deflection, 2 proxies, and Deflection FR of the same set, 1 owned |
| T4 Possédés | T4 to T7 | Dodge, 2 owned; Forced Awakening, 1 owned; Conditioning, 1 owned and 1 proxy |
| T8 Remplacer | T8 | Bum's Rush, 2 proxies; Blood Doll, 3 proxies; Wake with Evening's Freshness, 1 proxy |
| T10 Archivé | T10 | Govern the Unaligned, 2 proxies, archived deck |

Collection: for Dodge, besides the 2 copies played, 2 available of another set in
“Unsorted” (T4), 2 of a third set in “Classeur bleu” only (T5) and 1 available in
FR (T6); 2 available Bum's Rush in “Unsorted”, of the same printing as the line
(T8). Forced Awakening and Conditioning have nothing else in the collection (T7).
The public report of T10 could not arise from an empty tournament: take a report
already published on staging during an earlier acceptance run.

## Tests

### Changing the printing of proxies

- [x] **T1. Part of the proxies changes set and language**, on phone (auto: e2e
  `lot18-reprint` «des proxies changent d'extension et de langue en partie…»
  (“proxies change set and language in part…”), at both widths; vitest
  `deckReprint`).
  *Actions*: page of deck T1 Proxies, line of 3 proxies, “Printing”; choose a set
  then a language in “Other printings (as proxy)”, set 1, “Change printing”.
  *Expected*: the button fits at the end of the first row of the line, without
  making it wrap. The control unfolds under the line, without a sheet or overflow at
  390 px. The stepper stops at 3. After sending, the original line carries 2 proxies
  and a new line 1 proxy in the chosen printing; after sync and a reload, same
  state. Start again with the 2 remaining proxies: the original line disappears.
  *Validated on 14 December 2026 by the e2e (CI green on `c7d0dfe`), without any
  action on staging.*

- [x] **T2. Changing the language only** (auto: vitest «ne changer que la langue…»
  (“changing the language only…”); no e2e).
  *Actions*: on a proxy line, “Printing”, without touching the set, choose another
  language.
  *Expected*: the choice of language is offered from the start, with “Choose a
  language” as long as nothing is chosen; the set remains that of the line. The new
  line keeps the set, changes language.
  *Validated on 14 December 2026 on staging.*

- [x] **T3. Merge with an existing line** (auto: e2e «des proxies fusionnent dans
  une ligne qui a des possédés…» (“proxies merge into a line that has owned
  copies…”)).
  *Actions*: deck T3 Fusion, EN line of 2 proxies, to the FR printing that already
  has 1 owned.
  *Expected*: a single FR line, 3 copies of which 2 proxies; the owned copy stays an
  owned copy; the EN line disappears. The deck's status and proxy permission do not
  move.
  *Validated on 14 December 2026 by the e2e (CI green on `c7d0dfe`), without any
  action on staging.*

### Changing the printing of owned copies

- [x] **T4. Owned copies to a printing in “Unsorted”** (auto: e2e «tous les
  possédés passent à une impression de « Non rangé »…» (“all owned copies move to a
  printing in ‘Unsorted’…”)).
  *Actions*: deck T4 Possédés, “Printing”, “Owned”, choose the printing that has 2
  available in “Unsorted”, 2.
  *Expected*: the “In collection” head of the list shows only the printings that
  have available copies, with their number (D13); nothing is greyed out or hidden
  (D11). No storage place choice is asked. After sending, the original line
  disappears; in the Collection, its 2 copies have become available again and the 2
  of the new printing are in the deck.
  *Validated on 14 December 2026 by the e2e (CI green on `c7d0dfe`), without any
  action on staging.*

- [x] **T5. Owned copies with a transfer from a binder** (auto: e2e «des possédés
  avec transfert depuis un classeur choisi…» (“owned copies with a transfer from a
  chosen binder…”)).
  *Actions*: same deck, to the printing that only has available copies in “Classeur
  bleu”.
  *Expected*: the sentence «« Non rangé » couvre 0 exemplaire : 2 à prendre dans
  d'autres rangements.» (“‘Unsorted’ covers 0 copies: 2 to take from other storage
  places.”) names “Unsorted”, never “the deck's storage place” (D14). “Change
  printing” stays inactive as long as the chosen storage places do not cover the
  need (D10). The summary says «(2 de Classeur bleu transférés dans « Non rangé »)»
  (“2 from Classeur bleu transferred to ‘Unsorted’”). After sync, the binder has 2
  copies fewer, the deck plays them.
  *Validated on 14 December 2026 by the e2e (CI green on `c7d0dfe`), without any
  action on staging.*

- [x] **T6. The stepper follows the available copies** (auto: vitest «ramène le
  nombre réglé quand l'impression choisie a moins de libres…» (“brings the set
  number back down when the chosen printing has fewer available copies…”); no e2e).
  *Actions*: set 2, then choose a printing that has only one available copy.
  *Expected*: «Ramené à 1 : … n'a que 1 exemplaire libre.» (“Brought back to 1: …
  has only 1 available copy.”); the stepper stops at 1.
  *Validated on 14 December 2026 on staging.*

- [x] **T7. Nothing to offer** (auto: vitest «sur une ligne possédée, le panneau
  n'a que l'explication…» (“on an owned line, the panel only has the
  explanation…”); D16).
  *Actions*: deck T4 Possédés, “Printing” on Forced Awakening (owned only), then on
  Conditioning (one owned and one proxy), “Owned”.
  *Expected*: the panel shows only the explanation and “Cancel”: «Aucune autre
  impression de cette carte n'a d'exemplaire libre dans votre collection…” (“No
  other printing of this card has an available copy in your collection…”); on
  Conditioning, the sentence adds “Proxies, for their part, change printing
  freely.”, and “Proxies” does offer printings. The case “This card has no other
  printing to offer.”, for proxies, only occurs for a card without a real set (every
  language of the table is offered for each set): covered by vitest only.
  *Validated on 14 December 2026 on staging.*

### Replacing proxies (D15)

- [x] **T8. The pill and its single confirmation** (auto: e2e `lot-import-vdb` «le
  détail d'une carte replie « Remplacer des proxies »…» (“a card's detail folds
  ‘Replace proxies’…”); vitest `stockServe`; rendering and touch remain).
  *Actions*: deck T8 Remplacer, detail of Bum's Rush, then of Blood Doll.
  *Expected*: on the row of additions, in order, the stock chips, “Replace proxies ·
  N”, “+ One proxy”. Unfolded: “From your collection” only if there are available
  copies, then “Newly acquired cards”, one stepper per proxy line, at 0 at the
  start. “Confirm · 0” is greyed; setting 1 on two lines gives “Confirm · 2”, which
  goes in a single write: the Sync screen shows both lines in the same send. A card
  without proxies does not have the pill, and “+ One proxy” stays on the row of
  additions.
  *Validated on 14 December 2026 by the e2e (CI green on `c7d0dfe`), without any
  action on staging.*

### Screens

- [x] **T9. On desktop** (auto: `desktop-real-backend` project, same scenarios as
  T1 to T5).
  *Actions*: redo T1 and T5 on a 1440 px screen.
  *Expected*: the control unfolds in the table row without shifting it elsewhere;
  the lists of printings remain readable; nothing overflows.
  *Validated on 14 December 2026 by the e2e (CI green on `c7d0dfe`), without any
  action on staging.*

- [x] **T10. Archived deck and public pages** (auto: e2e «un deck archivé n'a pas
  le bouton « Impression »» (“an archived deck does not have the ‘Printing’
  button”); captures at 390 and 1440 px for the footer).
  *Actions*: open T10 Archivé; then a short page (Home page of an empty account), a
  shared list (`#/liste/<jeton>`) and a public report (`#/compte-rendu/<jeton>`), on
  phone and on desktop; print the report.
  *Expected*: no “Printing” button on an archived deck. The Dark Pack footer is
  stuck to the bottom of the screen when the page is short, after the content when
  it is long; the two public pages have the “Gurchon Hall” mark at the top and the
  same footer. The printed report has neither the mark, nor the footer, nor the Dark
  Pack notice.
  *Validated on 14 December 2026 on staging.* Observation outside this expected
  result: the archived deck still offers “Assembly checklist”, and the checklist
  prints. This was intended by the Lot 17 code, without a written decision. Fixed
  the same day (D17): the button disappears from an archived deck; vitest and the
  e2e «un deck archivé n'a pas le bouton « Impression »», at both widths, verify it.
  Reviewed on staging on 14 December 2026 (`c8c3cf0`): the archived deck “T1 Légal
  avec proxies” of the `recette-lot17` account, which plays 7 proxies, no longer has
  the button.

### Offline and replay (offline-first criterion, CLAUDE.md §3)

- [x] **T11. Offline entry, then replay** (auto: e2e «un changement saisi hors
  ligne se voit dans la projection…» (“a change entered offline is seen in the
  projection…”) and «un rejeu refusé (libres pris ailleurs)…» (“a refused replay
  (available copies taken elsewhere)…”); no real device).
  *Actions*: on the phone, aeroplane mode; change the printing of proxies, then of
  owned copies with a transfer from a binder; restore the network. Two-device
  variant: offline on the first, take on the second, online, the available copies
  targeted by the first, then restore the network on the first.
  *Expected*: offline, the line changes immediately on screen and Sync counts the
  pending operations (a `stock.transfer` then the change). When the network returns,
  the queue empties without refusal. In the variant, the change is refused and is
  read in Sync; the original line reappears intact, the transfer that went through
  has only moved the cards from one storage place to another (D3).
  *Validated on 14 December 2026*. Staging journal, account 3: one `sync.batch` send
  at 11:06:06 (14 operations, 14 applied), no replay, no refusal. The two-device
  variant was not run: the refusal remains covered by the e2e «un rejeu refusé
  (libres pris ailleurs)…».

- [x] **T12. A queue written by v2.3 is replayed without loss** (auto: pytest and
  vitest on the v2.3 shapes; no e2e on a real device).
  *Preparation, staging still on v2.3.0*: on the phone, open staging, check that the
  shell is v2.3 (no “Printing” button in a deck line), aeroplane mode, then enter: a
  game; a card added to a deck; a proxy replaced by a copy from stock; a transfer
  between two storage places. Do not restore the network, do not close the
  application.
  *Deployment*: from `ops/`, in WSL,
  `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot-v24`
  (the role applies R21 through `alembic upgrade head`).
  *Actions*: restore the network, open Sync, wait for the end, accept “Update”,
  reopen.
  *Expected*: the queue empties without refusal; the four entries are there; the
  `sync.batch` line of the journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  carries no refusal; the IndexedDB database stays at its version (100).
  *Variant, staging already on `lot-v24`*: v2.3 only restarts there after
  `uv run alembic downgrade af86e280b054` on the VPS, from the branch code, refused
  as soon as a `deck_card.reprint` is in the journal. Rather than going back down,
  fall back on a tab left open on the old shell if one remains (DevTools, Network,
  Offline), otherwise on the automated tests and on `scripts/sync_report.py` after
  the release to production.
  *Validated on 14 December 2026*, main variant (preparation on v2.3.0, then
  deployment of `lot-v24`). Staging journal, account 3: two `sync.batch` sends, at
  10:54:12 (8 operations, 8 applied) and at 11:03:22 (13 operations, 13 applied), no
  replay, no refusal.

### Suites

- [x] **T13. Full suites** (CI green on `c8c3cf0` on 14 December 2026, after D17:
  pytest 3594 and 2 `xfail`, back-end coverage above its floor of 98 %; vitest 2818
  over 180 files, above the floors 97/98/97/90; CRAP of both layers; Playwright 162
  out of 162; `data-testid` census against `docs/qa-baselines/testids-lot-18.txt`).
  To be redone on the head of the branch if it moves again.

## Release

1. [X] Remaining commits (these acceptance tests, the closing documents), CI green,
   `chore(release): v2.4.0` (versions of `pyproject.toml`, `uv.lock`,
   `openapi.json`, `package.json`, `package-lock.json`), PR taken out of draft,
   merge. The Dependabot PRs #90, #91 and #92, integrated into the branch, close
   with the merge or by hand.
2. [x] Before the release: `ops/fetch_backups.sh` for the previous day's copy, then
   redo the R21 trial on it (`compare_db.py backup`, `snapshot`, `upgrade head`
   with `DATABASE_URL` pointed at the copy, `snapshot`, `diff`): all tables
   identical, integrity ok.
   *Done on 14 December 2026* on the 03:30 UTC copy (`vtes-20261214T033008Z.db`,
   revision `af86e280b054`), copied again by `compare_db.py backup` into a temporary
   folder, SHA-256 fingerprint of the backup identical before and after.
   `upgrade head` applies R21; `diff`: the 33 tables identical, journal included
   (712 rows), `integrity_check` ok, no foreign key discrepancy. The downgrade to
   `af86e280b054` returns a database again identical to the original. Nothing has
   moved since the copy of 12 December 2026: last synced operation on 9 December
   2026, 12 decks all allowing proxies, 420 lines and 1140 proxies.
3. [X] Release `v2.4.0` on `main`, notes for the user (changing the printing of a
   line, “Replace proxies” folded, “+ One proxy” on the row of additions), then
   `ansible-playbook gurchon_hall.yml`. The role backs up the database before
   applying R21.
   *Done on 14 December 2026*: PR #94 merged at 17:27 UTC (`d7f6ab7`), release
   published at 17:29, pre-deployment copy
   `vtes-avant-deploiement-20261214T173159Z.db`, API restarted at 17:32:34.
4. [x] Read-only reports: `/health` returns `2.4.0`; the Account screen says
   “Application 2.4.0 · Server 2.4.0”; `alembic current` on the VPS returns
   `c18e5a7d3f20`; after a first real entry, a `sync.batch` line carries a
   `deck_card.reprint`.
   *Recorded on 14 December 2026 at 17:34 UTC*: `/health` returns `2.4.0` (staging,
   deployed from `lot-v24` before the version bump, still returns `2.3.0`); the VPS
   clone is on `v2.4.0`; `alembic current` returns `c18e5a7d3f20 (head)`. First real
   entry after the deployment of the API: one `sync.batch` send at 17:33:52 (63
   `stock.delete`, 63 applied, no refusal), coming from a v2.3 shell, the front end
   only being built at 17:34:36: a v2.3 entry goes through on the v2.4 server. The
   production front end is on `v2.4.0` (`d7f6ab7`), `dist/` built at 17:34:36,
   `sw.js` served since 17:34:40, new entry point `index-ByCdXQZH.js`. First real
   printing change: one `sync.batch` send at 17:38:25 (1 operation, 1 applied, no
   refusal), a `deck_card.reprint` in the `sync_operation` journal in the `applied`
   state. From then on, the downgrade of R21 is refused: a rollback goes through
   restoring the pre-deployment copy (see below). The Account screen says
   “Application 2.4.0 · Server 2.4.0” at 17:39 UTC, the Dark Pack footer at the
   bottom.
5. [x] Close: `docs/CHANGELOG.md`, current state of `CLAUDE.md`, status of the lot
   in `docs/roadmap.md` and `docs/README.md`, the lot's `decisions.md`,
   `docs/reference/deploiement.md` (rollback below).
   *Written on 14 December 2026.*
6. [x] Optional: `scripts/sync_report.py` in the following days, on the VPS or on a
   copy brought back by `ops/fetch_backups.sh` (no rise in refusals).
   *Done on 28 December 2026*, on a copy of the night's production backup
   (`vtes-20261228T033001Z.db`): since 14 December 2026, 271 operations applied over
   four days (14, 16, 17 and 18 December), none refused, including 58
   `deck_card.reprint` and 116 `deck_card.upsert`. Before v2.4.0, 712 operations,
   none refused either: no rise.

### Rolling back from v2.4.0

The role only upgrades (`alembic upgrade head`): redeploying
`-e gurchon_release_tag=v2.3.0` on a database at `c18e5a7d3f20` fails, v2.3 does
not know that revision. You must first downgrade, on the VPS, from the v2.4 code:
`uv run alembic downgrade af86e280b054`. The downgrade is refused, before any
change, as soon as a `deck_card.reprint` is in the journal, that is from the first
synced printing change: removing it would have its replay reapplied. In that case,
restore the pre-deployment copy (everything entered since is lost), then redeploy
v2.3.0. A `deck_card.reprint` left in the queue on a device would be refused with
422 by v2.3 and isolated by bisection: redo it after moving back up.
