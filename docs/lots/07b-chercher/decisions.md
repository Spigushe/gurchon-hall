# Decisions: Search

> Status: closed on 2026-11-06, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Search
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

This text is frozen in substance: only its punctuation (em dashes, bold in the
bullets) was touched up on 2026-11-29. A decision replaced since then stays in it, with its
“*Amended*” or “*Settled*” of the time. What holds today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it was
at commit `5376a8c`.

Decided during the Search lot (P1 to P15 decided by the user on
2026-11-03 at step A0, nine clarifications the same day after A1, design decisions A1 to
A10; plan, step-by-step deliveries and measurements in `docs/lots/07b-chercher/plan.md`,
which is authoritative for the detail, handoff in `docs/lots/07b-chercher/handoff/CHERCHER.md`):

- Fully offline, filters on the client side (P5, A6). All filters run on
  the local mirror, as pure functions (`frontend/src/offline/vtes/cardSearch.ts`,
  `filterCards`), without any `switch`: each mode is a table of small functions.
  `GET /cartes` gains no filter parameter; it returns everything needed to
  filter (§7), and the text is folded on the client side by the same `foldText` as the
  Lot 3 search (A4, measured at 1.7 ms for 4149 cards).
- VDB's filters, with krcg's meaning (P1). The core of VDB: disciplines
  (levels, OR pairs, virtues), clans, sects, groups (“Any” shown with every ticked
  group), capacity by rows, titles and votes for the crypt; types, required clans, sects
  and titles, costs, disciplines for the library; set, legality of the day,
  “owned” and “in this deck” with three states (P4), AND and NOT text rows on the
  name, the text or both. The AND and ONLY modes of library disciplines
  follow krcg and not VDB (ONLY: “playable with only the ticked disciplines”);
  the help of each mode says so, and the case table of `filterCards` (80 cases) pins it.
  The rest of VDB is moved to the idea backlog of `docs/roadmap.md`.
- Main field on the name and the text (clarification 5). Like VDB, against the
  “name only” recommendation: English name, FR and ES names (P2, `translated_names`) and
  English text (P3). Under the default sort (folded name, P9), cards found by
  their name come before those found by their text alone, and the counter says so;
  a chosen sort removes this grouping.
- A details store, without emptying the mirror (Dexie version 6). `cardDetails`
  (60 in raw IndexedDB) is added with no index and no `upgrade`, and `cards` does not grow,
  so as not to weigh down every read of the application. `refreshCatalog` reads all
  the pages then replaces both stores in one transaction. A server from before the
  lot is recognised by the absence of the fields: `cardDetails` is then neither written nor
  emptied, and the mirror is said to be **incomplete**; Search then only searches the name and
  disables its filters. The catalogue is re-read once, on its own, when the details
  are missing (P11), outside the 60 s delay of the other mirrors and under its own (180 s). A
  Lot 7 build opens a database already upgraded to version 6 without error. Details store
  pattern proposed to Barrin in `frontend/src/offline/README.md`.
- **Persistent storage requested (P14)** by `requestPersistentStorage()`
  (`offline/core/storage.ts`, generic), at startup, without ever throwing.
- Images online only (P7, A8). The per-printing image does not go through the list
  contract: `useCardOnline` reads `GET /cartes/{id}` on demand, once per
  card and per session, and nothing offline. `CardImage` tries the printing's image,
  then the generic one, then the pictogram, and says why (“Image unavailable
  offline”, “No image for this printing”). The flavour text and the artist
  come from the same read.
- Add sheet with three choices (P10). Deck, collection, or both, with the effect
  stated before sending, by a pure function (`buildAddOperation`). “Both” is a
  declared purchase: a single `deck_card.upsert` with `acquired_quantity`, the copies
  bought replacing the line's proxies first. No new `/sync` operation
  type (A9). An added card stays in place until the next filter
  change, even if “not in this deck” should remove it.
- Global field and `/` (P8). Restored in the desktop top bar, it opens Search
  with the text entered; no sixth tab. Only one `/` at a time, carried by `App`:
  it focuses the Search field on Search, the global field elsewhere, and stays with the
  picker on the deckbuilder.
- From a deck (P12). `#/chercher?deck=<clé>` preselects the target deck
  (banner, Deck column, “not in this deck” filter); the link lives under the composition
  of the mobile detail and under the field of the desktop picker, absent from an archived deck.
- Self-hosted krcg icons. `ankha2.otf` (disciplines, 185 KB) and
  `vtes-clans.otf` (clans, 336 KB) are copied into `frontend/src/assets/fonts/` and
  precached (`otf` in the `globPatterns`), not converted to `woff2` for lack of a tool.
  **Licences**: `ankha2.otf` declares the SIL OFL with the Paradox
  Interactive notice; `vtes-clans.otf` only carries the Paradox notice, with no licence.
  Each glyph has an accessible name (“Superior Potence”); an icon followed by
  its name in text is decorative, so as not to be read twice. Hecata has no known
  glyph and is displayed without an icon (an SVG since 2026-12-31, see
  [out of lot](../hors-lot/decisions.md)).
- D1a fix: “Add” adds up. The deckbuilder's add form
  sent `quantity: copies`, so that adding one copy to a line with two
  copies brought it back to one, on mobile as on desktop. The logic was moved into
  `useAddDeckCard` and fixed in the pure function `computeAddedLine`: quantity,
  proxies and acquisition are added to the existing line. Search and the deckbuilder
  share this computation.
- Go-live tool. `backend/scripts/compare_db.py` (`backup`,
  `snapshot`, `diff`) makes replayable the procedure tried on a copy then applied to
  `backend/vtes.db`: backup, snapshot, `upgrade head`, comparison with `--same` on
  the thirteen private or reference tables that are not imported, reimport, comparison,
  second replay with no effect.
- **Versioned `data-testid` census** (`frontend/scripts/testid-census.mjs`,
  opening baseline `docs/qa-baselines/testids-lot-chercher-ouverture.txt`): 464
  distinct literals at closure (403 at opening, 193 at Lot 5c with the same counting
  method), none gone. No npm script added.

Known limits at the closure of the Search lot:

- Phone check done on 2026-11-06, two points not recorded. On the
  build served by `scripts\run.ps1 preview`, over Wi-Fi: full catalogue (4212 cards)
  read in about ten seconds, then in aeroplane mode a search and an add to the deck
  and to the collection, synchronised on leaving aeroplane mode. Not recorded: the response
  of `persist()`, and the service worker with it, because an `http://` page on
  an IP is not a secure context (`navigator.storage` absent, the function returns
  `unsupported`); HTTPS will be needed, at Lot 11 at the latest (*recorded over HTTPS on
  2026-11-20: `persisted`*, Lot 12). And the upgrade to version 6
  of a database already in service, the `:4173` origin probably starting from a new database;
  it remains covered by `vtesDbV6.test.ts` and the Dexie 5 e2e tests. The measurements of
  step E3, on a throttled Chromium (150 ms, 1.6 Mbit/s, processor divided by
  four): full catalogue read in 14 to 16 s for 508 KB, 6.9 MB for the origin
  of which 5.4 MB of IndexedDB (more than the 1.5 to 2.5 MB estimated), cold Search in
  1.3 to 4.3 s, 30 to 121 ms per keystroke, `persist()` refused on a browser with no
  history.
- **The catalogue is copied into each account's database**, since there has been one
  IndexedDB database per account since Lot 6: two accounts on the same device store it
  twice.
- **`vteslibmeta.csv` on the `main` branch**, with no version or licence (`docs/lots/00-02-socle/decisions.md` (decision 1)): a
  change in the shape of the file makes the import fail on replay, visibly.
- **The sects rely on the form of the krcg texts**: a new card that does not
  start with a sect is flagged, not guessed. Black Hand and Seraph
  do not imply the Sabbat; “city title” and “inquisitor” stay raw.
- **Difference from VDB on library disciplines** (AND, ONLY) and on sect
  exclusions: intended, but a regular VDB user may be surprised.
- **`readProjection` not measured** from outside; no regression observed in the
  existing e2e tests.
- **Reference tests**: `backend/tests/test_vtes_rules_catalog.py` (sect, requirement,
  legality of a card, on three case tables), `test_catalog_import_chercher.py`,
  `test_compression.py`, `test_card_sheet_snapshot.py`, `test_compare_db_script.py`;
  client side `vtesCardSearch`, `vtesCardLegality`, `vtesDbV6`, `vtesCatalogRefresh`,
  `addOperation` and `tests/unit/ui/search.test.tsx`; e2e `chercher-filtres`,
  `chercher-ajout` and `chercher-d1b` at both widths, `search-parity` extended to the text,
  the translated names, the category and the clans.
