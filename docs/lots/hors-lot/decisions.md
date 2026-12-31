# Decisions: Off-lot fixes and decisions

> Status: closed, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Off-lot fixes and decisions
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullets) was touched up on 2026-11-29. A decision replaced since then stays here, with its
“*Amended*” or “*Settled*” note from the time. What holds today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it stood at commit `5376a8c`.

Settled as a fix, outside any lot (2026-09-29): **the deck line is detached from the
collection**. Diagnosis, rejected leads and design in
`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md` (lead “A1”); the
essentials fit in a few points:

- **The defect.** A deck line played entirely in proxy, for a card absent from the
  collection, was **impossible to write**: without `acquired_quantity`, the server
  answered “the card is not in the collection”; with it, the value exceeded the bound of
  real copies added, which is zero for such a line. No value of the field went through.
  Observed on 19 refused operations of the “Banu Princes” deck.
- The fix. `deck_card` no longer points to `card_copy`: its foreign keys target
  `card_printing` (card + set, the same constraint that `card_copy` carries, D2) and
  `language`. A line that consumes no real copy therefore neither creates nor requires
  any collection entry. `DeletedDeckCard` had already been doing exactly that since
  Lot 2; the pattern was written, it only remained to apply it to live lines.
- Rejected lead: the ghost entry with `quantity_owned = 0`. It would have made a card
  one does not own appear in the collection, merely because a deck plays it in proxy.
  Also rejected, the idea of two SQLite triggers reproducing a conditional foreign key:
  DDL invisible to SQLAlchemy and to Alembic autogeneration, hence a porting debt
  towards Barrin for a risk already covered.
- What stock accounting loses, and what it does not. The invariant of §6 holds without
  change: an all-proxy line counts for 0, and the sums already treat an absent key as an
  empty sum. On the other hand the database no longer guarantees that a deck line
  references an existing copy: the services do. The race “deletion of an entry during
  the addition of a real line” becomes possible in direct writing, which widens an
  already documented breach (`docs/lots/03-sync/decisions.md`, with its `xfail`) rather
  than opening a new one; it remains closed for `/sync` batches by the write lock.
- Two consequences to know. `deck_card` becomes a second place where card × language ×
  set triplets without a collection entry live, alongside `deleted_deck_card`. And there
  is no longer a cross-cutting view “the cards I play in proxy”: no collection row left
  to filter for that, a derived read would be needed if the need is confirmed.
- **Migration.** Seventh revision, `f3a91c47b2de`, on `deck_card` alone: no
  conversion, no emptiness guard, applicable on a populated database (§6). The table is
  renamed then recreated by hand rather than passed through Alembic's batch mode: the
  latter copies the constraints in an order that changes from one process to the next,
  which would make a round trip compared to the exact text green one time in two
  (measured). A welcome side effect: the upgrade can be rendered offline, which no
  revision since the first could do.

Settled as a fix, outside any lot (2026-10-01): **a refusal aimed at a deck deleted
since**. Diagnosis and scenario in
`docs/incidents/2026-10-01-deck-inconnu-apres-suppression.md`:

- The refusal was legitimate, the wording at fault. The line had been refused for a
  reason unrelated to the deletion (not enough copies, another device having reserved
  the copy during the outage). The batch goes out in entry order, without reordering or
  merging: valid lines go through before the deletion. A resend after the deletion is
  refused as `conflict`, as `POST /decks/{id}/cartes` on a deleted deck would have been
  online (409). No change to the contract or to the backend.
- **“Deck unknown deck” («Deck deck inconnu») was an assembly defect on the client
  side** (`frontend/src/features/sync/useOperationLabels.ts`): a deck created offline,
  then deleted, is no longer in the mirror and its creation, applied, is no longer in
  the queue; only a `client_ref` remains, and the fallback “unknown deck” was prefixed
  with “Deck”. The wording becomes “Deck not found locally (deleted?): …” [«Deck
  introuvable localement (supprimé ?) : …»]. The mirror does not keep deleted decks, so
  the exact name cannot be recovered.
- No purge of the queue when a deck is deleted. Removing the lines of a deck being
  deleted would rewrite the queue and contradict “the queue is authoritative”; it is
  pointless besides, since entry order already lets the valid lines through. A refused
  line is settled with “Discard” on the Synchronisation screen.
- **Lead not adopted, possible later**: hide “Resend as is” when the targeted deck is
  known to be deleted. Resending is harmless (refusal of the same kind), so not a
  priority.

Settled outside any lot (2026-11-02, during Lot 7): **CRAP score**. Full rules in
`docs/reference/qa-crap.md`:

- Metric and threshold. CRAP = comp² × (1 − cov)³ + comp, per function, threshold 30
  (strictly above = failing), that of crap4j. A function of complexity 31 stays failing
  even when 100% covered: only splitting it fixes it.
- Two analysers written in the repository, no third-party tool.
  `backend/scripts/crap_report.py` (`ast` module) and
  `frontend/scripts/crap-report.mjs` (the TypeScript compiler already installed) apply
  the same McCabe scale, tested by two mirror suites
  (`backend/tests/test_crap_report.py`, `frontend/tests/unit/crapReport.test.ts`).
  radon, lizard or ESLint's `complexity` rule would have counted differently from one
  layer to the other (ESLint counts `?.` and default values), and none of them crosses
  coverage. Not counted: `?.`, default values, decorators; a nested function is measured
  separately.
- Line coverage, vitest only on the front side. Two development dependencies added:
  `coverage` (7.17, `[tool.coverage.run] source = ["app"]`) and `@vitest/coverage-v8`
  (5.0.3, same version as vitest, which it requires). The `def` line is removed from the
  coverage of a Python function, coverage.py marking it as executed at import. The
  Playwright e2e tests do not enter the measure.
- Ratchet rather than hard threshold. The references
  `docs/qa-baselines/crap/backend.json` and `frontend.json` list the functions already
  above 30: the check fails on a new function or a rising score, and flags an entry that
  has gone down so that the reference gets tightened. Designation by file and qualified
  name, never by line. Starting state: back end, 305 functions and none above 30 (worst
  21), hence an empty reference; front end, 1439 functions of which 13 above 30 (worst
  159.5, `describeOperation`), only two fixable by tests, the other eleven exceeding 30
  on complexity alone. All 13 were cleared the same day, by splitting (tables per
  operation type, sub-components with unchanged DOM) and by tests
  (`collectionCorrection.ts`): both references are empty.
- **Integration.** pytest and vitest run under coverage in `run.ps1 test` /
  `run.sh test` and in both CI jobs, each followed by the check; a `crap` subcommand
  does only that. The `qa-tests` agent owns the score, the references and the two
  analysers; the splits fall to the layer agents.
- **Duration.** Overhead measured on the development workstation on 2026-11-02, Argon2
  costs lowered as in CI: pytest 712 s without coverage against 701 s with it
  (difference within the noise, coverage.py going through `sys.monitoring` under Python
  3.14); vitest 179 s against 191 s (+7%). Two successive vitest runs under coverage
  give the same scores, so no unstable check to fear on that side.

Settled as a fix, outside any lot (2026-11-21, branch `fix/mot-de-passe-saisie`,
branched from `main` after v1.1.0), **password entry and sign-in by name**:

- **“Show password” button** on each password field (sign-in, registration, change), one
  per field (`PasswordInput`, `aria-pressed`, type `button`).
- **Rules ticked at registration**, as when changing password (`PasswordRulesList`, on
  `passwordRules.ts`); “Create an account” waits until they are all met, the server
  remaining the judge. Reverses Lot 6, which displayed the rule as help without applying
  it on the client side.
- **Sign-in by address or username**, in a single field: `UserLogIn.identifier`,
  `email` kept and marked deprecated, so that a cached v1.1.0 shell still signs in. An
  entry with “@” is an address (same normalisation as at registration), otherwise a
  name: exact case first, then case-insensitive if it designates only one account
  (“Alice” and “alice” being able to coexist, only the exact form then signs in). An
  invalid form returns the common 401, not a 422, and goes through `dummy_verify`.
  Contract still at 57 operations; tests in
  `backend/tests/test_login_identifier.py` and
  `frontend/tests/unit/features/auth/authForms.test.tsx`.
- **In production since 2026-11-21**, full release v1.1.1 on `c954d51`. The versions
  had not been bumped: `/health` and the footer of the Account screen still say 1.1.0.
  v1.2.0 brings tag and version back in line (*done on 2026-11-22*: “Application 1.2.0 ·
  Server 1.2.0” in production).

Settled outside any lot (2026-12-08 and 2026-12-09, PR #85 and #87, then the release),
**v2.0.1: application name, update popup and kept chunks**:

- **Full name**: “Gurchon Hall: VTES collection, decks and results”, in the manifest's
  `name` and the page's `<title>`. In English, a deliberate exception to the convention
  of labels in French, which applies only to this name. These remain “Gurchon Hall”: the
  `short_name`, the header brand and the public pages. The manifest's `description` was
  not settled.
- **“Workshop” («Atelier») becomes “Home” («Accueil»)**: page title, bottom tab, top bar
  entry and shortcut legend (`g a` unchanged). The documents of closed lots that say
  “Atelier” describe their time.
- **“New version” popup** in place of the Lot 12 banner: it shows the body of the
  deployed GitHub release, written into `release-notes.json` by `react_frontend` at the
  production deployment, outside the precache, and keeps rule P5 (“Update” waits for an
  empty queue). Operation and limits in `docs/reference/deploiement.md`, “Notes de
  release dans l'application” (release notes in the application).
- **Chunks of previous builds kept** (2026-12-09, commit `36e9a85`): blank page seen on
  staging after “Update” from 2.0.0 to 2.0.1, the old page having requested a chunk that
  the build had erased and nginx having answered with the home page. `react_frontend`
  keeps the `assets/` files of previous builds for 90 days and returns a 404 for a
  missing file. Fixed on the deployment side only, so also valid for devices still on
  v2.0.0; checked on staging with a round trip 2.0.0 → 2.0.1, then in production, where
  the v2.0.0 entry chunk is still served and where a device on v2.0.0 moved to v2.0.1
  without a blank page.
- **In production since 2026-12-09**, release v2.0.1 on `1ec0318`.

Settled outside any lot (2026-12-09, after v2.0.1, branch `multi-delete-collection`),
**v2.1.0: bulk deletion in the Collection** (V12 of `docs/roadmap.md`, which pushes the
planned lots back by one minor version), following user feedback: a precon added in the
wrong language could only be removed line by line.

- **Two entry points.** “Select” puts a checkbox in front of each line (mobile and
  desktop); touching the name ticks the line instead of opening its sheet, and the
  selection survives a change of search or filter. “Delete the N displayed lines…” takes
  in one go what the search, the filters or the filtered storage place display; it is
  only offered under one of them, so that a single gesture cannot empty the whole
  collection.
- **How many to remove is chosen in the line**: in “Select” mode, a ticked line with at
  least one copy shows “− 1/3 + to delete” (from 1 to all, all by default), in place of
  its copy stepper on mobile, in the “Copies” column («Ex.»), widened while selecting,
  on desktop; unticked, it goes back to “all”. From the displayed lines, everything is
  removed.
- **A common sheet** summarises the lines, all ticked and untickable, then confirms in
  two steps. Removing everything deletes the entries (`stock.delete`); removing part of
  them lowers them (`stock.upsert`, notes kept), in the order of the line's storage
  places, an entry emptied along the way being deleted. Under a filtered storage place,
  only its entry is affected.
- **Only available copies leave.** The server refuses to lower an entry below what the
  decks play of it (409), and to delete a played entry: a partly played entry therefore
  goes down to the number played (`stock.upsert`), and a line whose copies are all
  played cannot be ticked. The sheet says how many copies remain and in which deck
  (“1 copy played in « Recette R20 » remains in the collection”). Proxies hold nothing
  back. *Corrected during acceptance testing on staging, on 2026-12-09*: the first
  version kept any entry that a deck played, even partly, so that the available copy of
  a .44 Magnum (2 owned, 1 played) could not leave.
- **Offline and in one block**: the writes go into the queue in a single transaction
  (`actions.writeStockEntries`, `Outbox.enqueueAll`). No new operation type, `/sync` and
  the contract are unchanged.
- **Tag moved before production.** Acceptance testing on staging found the available
  copies defect (above) after the release had been published on `8b1cb5b`
  (`chore(release): v2.1.0`). As v2.1.0 was not yet in production, its tag was moved to
  the fix `bae18e4` rather than shipping a v2.1.1; the fix was reproduced and then
  checked on the development database beforehand.
- **In production since 2026-12-09**, release v2.1.0 on `bae18e4`.

Settled outside any lot (2026-12-12): **Dark Pack notice**.

- In the footer of Home and Account, at both widths, under the desktop columns, as well
  as of the two public pages (shared list, tournament report), under their “Open the
  application” link: the Dark Pack logo and the text of the agreement, left in English
  and as is. The printed version of the report does not carry it. It is the second
  exception to labels in French, after the application name. The link opens
  www.worldofdarkness.com in a new tab.
- The logo is a copy of `https://static.krcg.org/dark-pack.png` (182 × 118, displayed at
  91 × 59), stored in `frontend/src/assets/images/`. The precache keeps it offline, and
  the page requests nothing from another domain.
- Dark red on a transparent background, it got lost on the application's background: it
  is placed on a light patch and keeps its original colours.

Settled outside any lot (2026-12-30): **a deck's actions grouped into three menus**.

- **Edit** («Éditer»): “Modify” («Modifier»: name, archetype, notes, proxies), “Update
  from VDB” for a linked deck, “Archive” or “Unarchive”, and “Delete” for an archived
  deck. Its confirmation unfolds in place, under the button, with no other sheet.
- **Collection**: “Take from stock” and “Assembly checklist”. The menu is absent without
  a proxy or on an archived deck, like its two actions until then.
- **Share**: the share link, “Copy for Master of the Night” (Lot 20), which moves out of
  the export sheet, and export in the existing formats.
- The order of the buttons is Edit, Collection, Share, at both widths.
- On phones, the three menus move to the top of the page, under the title and the
  legality, instead of following the composition. “Add cards” does not move.
- An unavailable action stays visible, greyed out, with its reason.

Settled outside any lot (2026-12-31): **the desktop top bar fits on one line when sync
fails**.

- On Search, “on this page” disappears when the alert (“server unreachable”,
  “offline”) narrows the field, instead of wrapping onto three lines.
- Below 1200 px wide, the `G A`, `G C`, `G D` and `G P` chips are no longer displayed and
  the gaps tighten: the alert pushed the account menu off the screen. The shortcuts still
  work.
- The desktop overflow check verifies it at 1440, 1280 and 1024 px.

Settled outside any lot (2026-12-31): **the symbol of the Hecata clan**, which
`vtes-clans.otf` does not have.

- `src/assets/icons/hecata.svg` takes up VDB's drawing (`smeea/vdb`, commit
  `3a7f13b`), reduced to a single colour: its black areas are cut out by a mask.
- The application uses it as a CSS mask coloured by `currentColor`, in the sizes and
  colours of the other clans, printing included. Adding a letter to the font was ruled
  out: a binary with no declared licence, overwritten the next time krcg's is taken.
- It is a game icon (Paradox Interactive, Dark Pack), not covered by VDB's MIT
  licence. Same correction in the header of `master.svg`.
