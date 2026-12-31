# Decisions: Lot 8, Analysis

> Status: closed on 2026-11-13, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Lot 8, Analysis
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullets) was touched up on 2026-11-29. A decision replaced since then stays in it, with its “*Amended*” or
“*Settled*” note from the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during Lot 8 (P4 and P10 settled by the user on 2026-11-07, the
others on 2026-11-08 at step A0, A9 the same day after the handoff, clarifications for B1
on 2026-11-12; plan, deliveries per step and deviations in
`docs/lots/08-analyse/plan.md`, which is authoritative for the detail, handoff in
`docs/lots/08-analyse/handoff/LOT8.md`):

- Versions cut at play time (P1, P2). Neither a copy per game, which would have given three
  identical copies for three rounds, nor a version at each change of the deck,
  unusable. The server freezes the decklist when it applies the write of a game
  (`freeze_decklist`, `services/deck_versions.py`): card × total quantity, without
  language, set or proxy, the latest version reused if the list has not changed.
  A deck never played has no version; a deleted deck is frozen from
  `deleted_deck_card`; an empty deck gives a version without cards.
- The server freezes, not the client (P3). Sending the list in the operation would have
  made the contract heavier and required validating a decklist per game from a mirror
  that may be behind. Through `/sync`, the order of the queue makes the order of freezing: a game
  entered offline and then the deck changed arrive in that order, and the game keeps the
  earlier list. Accepted limit: across two devices, the order of arrival at the
  server decides. The client never makes a version; a queued game
  shows “list frozen at synchronisation” («liste figée à la synchronisation»).
- One version per deck and per tournament (P3, wanted by the user, A9). The
  first frozen game that plays a deck fixes its version for the whole tournament, final
  included, and a round 2 entered before round 1 fixes it. The rule is held in the database in
  `tournament_deck_version`, which also says which game froze it (the handoff's
  “frozen at round 2”, which cannot be deduced). It makes P12 (two versions in a single-deck tournament)
  moot. A game that leaves a tournament for a casual game keeps its versions; a
  game that enters a tournament takes the tournament's version, or fixes its own there.
- **“Freeze on the current list” (P3)** («Figer sur la liste actuelle»), through `game.update` and the flag
  `refreeze_decklists`: the only possible correction, on the current list only,
  with no choice among past versions. In a tournament, it refreezes all the games that
  play this deck and touches their `updated_at` so the mirror rereads their tables,
  not the tournament's. The confirmation announces the effect (“it will become v3”, “nothing
  changes”) by comparing the list to the **latest** version, like the server, on a
  table of cases common to both (`backend/tests/fixtures/decklist_freeze_cases.json`);
  the first write compared to the played version, a gap found and fixed at step E.
- Development database wiped, not migrated (P4, F0). Since the application was not
  online and the database held only test data, `backend/vtes.db` was
  rebuilt from scratch at head on 2026-11-12: no game predates freezing,
  and R13 converted nothing for real.
- **Six closed archetypes for the whole application (P5)**, against the recommendation
  of free text: text fragments (“Ministry”, “ministry bleed”), a closed
  list gives a reliable axis of analysis. `deck.archetype` goes from free text to enum,
  a form with six chips. Labels in English, the players' vocabulary.
- **Unnamed opponent (P6)**: a row without a player, shown as “Unnamed player” («Joueur non nommé»),
  to note “they played Tremere” without filling the address book with “Unknown 1”.
- **Starting positions, up to grand prey and grand predator (P7, P8)**, deduced from the
  seats, with nothing stored (§5). Prey and predator are the main axis; the two
  distant positions come after, collapsed (“Further round the table” («Plus loin à la table»)).
- **Never a percentage (P8)**, whatever the number of games: “6 GW out of 14
  games”. The model produces none, even internally, so that a screen cannot
  show one; GW bars are drawn with `flex-grow` from the counts
  (confirmed by the user on 2026-11-12). No curves over time.
- Client-side analysis, offline (P9). Pure functions on the mirror
  (`features/analysis/analysisModel.ts` for positions, `bilanModel.ts` for
  filters, axes and aggregates), as tables of small functions without `switch`. No
  `/analyse` route: it would be unavailable at the club and would ignore queued games.
- Navigation (P10). Third “Statistics” («Bilan») segment in the Games tab
  (`#/bilan`, `#/bilan?deck=<clé>`), without a sixth tab; a deck's “Results” («Résultats») panel;
  list of a version (`#/decks/<clé>/versions/<n>`, `DeckTables` read-only,
  changes since the previous version); the tournament's “Decks played” («Decks joués») block;
  no charting dependency.
- **Legality of a version on the tournament date (P11)**, online only, as a
  pill in “Decks played” (“Legal on 24 October”, “Illegal on 24 October ·
  library 58/60”). The calculation is shared with `GET /decks/{id}/legalite`
  (`_legality_fields`).
- **Dexie version 7**: `deckVersions` store (`id, deckId`) added without a key
  change; the `upgrade` empties `cardDetails` to add `clanId` to it (the form's list
  of clans), which makes the catalogue “incomplete” and triggers its single reread
  when the network returns, without touching `cards`. Versions are reread only for the
  decks designated by the games or tournaments of the mirror, and an already known version
  is never reread.
- **Icon fonts loaded at startup** (`components/glyphs/preloadGlyphFonts.ts`),
  a defect found during the phone check: over `http://` on the local network
  address, without a service worker, a screen with icons opened for the first time in
  airplane mode showed the letters of the fallback font. They are requested while the
  network is there; with the service worker, the precache serves them.
- **`data-testid`**: closing baseline `docs/qa-baselines/testids-lot8-cloture.txt`
  (563 distinct static literals, 475 at opening), none gone.

Known limits at the closing of Lot 8:

- **R13 never applied to a real populated database**: the development database was
  rebuilt from scratch, so the archetype conversion and the recreation of
  `participation` and `deck` are only proven by the round-trip tests on a
  database populated by the fixtures. To be tried on a copy before going to production.
- **Two devices**: freezing follows the order of application on the server, not the order
  of entry across devices; a game entered offline on the phone while
  the deck changes online on the computer takes the computer's list. Remedy:
  “Freeze on the current list”.
- **Small numbers**: the statistics weight nothing and show no percentage, but
  a few games are enough to make a group; the number of games is always
  written next to it.
- **Only six archetypes**: a hybrid deck is filed under only one; the free
  opposing deck name keeps the nuance without entering any axis.
- **Mirror reads**: the statistics reread all games and their tables, already
  slow to load on a long record (limit from Lot 7); to be measured beyond a few
  hundred games.
- **Version number collision** between two concurrent online writes: the games'
  generic 409 (“The game contradicts existing data.” («La partie contredit des données existantes.»)).
- **Phone check of 2026-11-13**, over `http://` on the local network
  as in the Search lot: game entered in airplane mode with the prey's deck, deck
  changed afterwards, synchronisation, list kept and statistics correct. The font
  fix was checked in Chromium on the same address (fonts loaded on
  opening, without a service worker).
- **Deviations from the handoff** kept: no “Open these games in the list” link
  (the games list reads no filter from the address); “Decks played” on
  desktop as a list and not a four-column table.
- **Reference tests**: `backend/tests/test_lot8_freeze.py` (freezing and tournament
  rule, shared table of cases), `test_sync_lot8.py`, `test_lot8_contract.py`,
  `test_lot8_version_legality.py`, “Lot 8” section of `test_migrations.py`; client
  side `vtesLot8.test.ts`, `seatPositions.test.ts`, `bilanModel.test.ts`,
  `freezeModel.test.ts`, `deckVersionModel.test.ts`, `tests/unit/ui/gamesLot8.test.tsx`
  and `bilan.test.tsx`; e2e `lot8-analyse` at both widths against the real back end (game
  offline then deck changed, list frozen; statistics filtered on a deck, with its prey and
  predator).

## Appendix: history of the development database

Copied as is from the header of CLAUDE.md (“Avant de lancer Alembic”, before running Alembic) on
2026-11-28. The revision it calls “the head” is that of Lot 13; the development
database has not been checked since.

This database is not versioned. **Since 2026-11-12 (F0 of Lot 8),
it has started again from scratch**: deleted, brought up by `upgrade head` to `ac6cda5ad252`
(R13), catalogue reimported (4212 cards), then migrated during Lot 9 to
`5f2b8e9d0c41` (R14, an `ADD COLUMN` without conversion), and during Lot 12 to
`c4e8a1f2d7b3` (R15, two `ADD COLUMN`), then during Lot 13 to `dda2c510a2f2`
(R16, the head, two new tables). It now holds only test data
and two accounts, the historical account (`id = 1`) left unclaimed and an
account created by `manage_accounts.py create` (`id = 2`). What follows, up to the
claim of 2026-10-02, describes the old database, and the `.bak` backups it
mentions no longer have any use (P4 of `docs/lots/08-analyse/plan.md`). It had been rebuilt on 2026-09-29 at revision `b7e41d0c9a52`,
with the krcg catalogue imported (4149 cards, 51 sets, 113 products), then migrated
the same day to `f3a91c47b2de`, then on 2026-10-02 to `89695b77ef45` (Lot 6), then on
2026-11-02 to `e2a7819dd4a2` (Lot 7: R10 then R11 in a single `upgrade head`), then
on 2026-11-05 to `8ab23342a26f` (the head, Search lot, catalogue reimported: 4212
cards, 115 products, a sect for each of the 1822 crypt cards, 382 library
requirements), each time after a trial on a copy; the pre-migration backups
are kept in `backend/vtes.db.pre-lot6-20261002-201755.bak`,
`backend/vtes.db.lot-7-etape-e.bak` (at the Lot 6 revision) and
`backend/vtes.db.pre-lot-chercher-20261105.bak` (at the Lot 7 revision), the
Search lot import report in `backend/vtes.db.lot-chercher-import-20261105.json.bak`. It contains the user's
real collection: 28 stock entries, the “Banu Princes” deck and its 20
lines, all on the historical account (`user_account.id = 1`, role `admin`). In Lot 6,
stock availability was compared line by line before and after:
identical. In Lot 7, the 58 journal operations, the stock, the decks and the account
were compared line by line with the backup: identical, with a “Me” for
the only account, `player`, `venue`, `tournament` and `game` in `AUTOINCREMENT`,
`foreign_key_check` empty and `integrity_check` at `ok`. To this have been added since the entries
of the phone check (two venues, one opponent, one tournament, two games,
that is 66 journal operations). In the Search lot, the thirteen private or
non-imported reference tables were compared line by line before and after migration and
reimport (`scripts/compare_db.py`): identical; the second replay of the import
changed nothing. This account was **claimed by the user on 2026-10-02**
(`manage_accounts.py claim-legacy`): it now carries a real address, a name and
a password, in place of the provisional address
`compte-historique@gurchon-hall.invalid` and the unusable password set by the
migration.
