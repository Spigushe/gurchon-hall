# Decisions: Lot 9, Deck import from VDB

> Status: closed on 2026-11-17, text copied on 2026-11-28 from the “Decisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Lot 9, Deck import from VDB
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullets) was touched up on 2026-11-29. A decision replaced since then stays in it, with its
“*Amended*” or “*Settled*” note from the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
stood at commit `5376a8c`.

Settled during Lot 9 (P1 to P10 settled by the user on 2026-11-13 at
step A0, design decisions A1 to A8; plan, deliveries by step and deviations in
`docs/lots/09-import-vdb/plan.md`, which is authoritative for the detail; no handoff, screens
validated on screenshots in `docs/qa-baselines/lot9-mobile-390x844/` and
`lot9-desktop-1440x900/`):

- A list is read in the browser, a deck link by the server (P1, P3). Pasted
  text, a `.txt` file or an address that carries the list are read and
  matched against the mirror, offline. The address of a VDB deck
  (`vdb.im/decks/<id>`) is read by `GET /vdb/decks/{id}`, online, although the
  browser could have called VDB itself (open CORS): a single place to adapt
  if VDB's undocumented API changes, and the stored link is in any case a
  server piece of data. Offline, a message replaces the preview and invites the user to paste the
  exported text. In all cases, the deck is written through the queue, never by the
  server.
- **Formats (P2)**: `TEXT`, `TWD` (with or without hints), `JOL`, `LACKEY`, and
  any line “quantity, then name”; the address with the list and the address of a deck.
  Ruled out: `XLSX` and the Amaranth address. VDB's `tags` are not carried over.
- **Matching (P4, A2)**, as pure functions over a shared case table
  (`frontend/tests/fixtures/vdb-import-cases.json`, ready for a Python twin):
  VEKN identifier, then `(ADV)`, then written group (`(G6)` or `Clan:6`), then name
  alone. The name key takes VDB's minification over `foldText`, plus ł, ø, œ and
  long dashes; it produces no collision on the full catalogue. A name
  alone of one of the **fifteen reprinted vampires** takes the version that the rest of the
  crypt makes legal (“group deduced from the crypt”), settled name by name; failing that,
  the original version, as VDB does (“version assumed: G2; write (G6) for
  the other one”). Enumeration capped at 4096 combinations. Deliberate departure from VDB: a
  malformed line ends up in the report with its number instead of raising an exception, and
  the header of an export (“13 players” of `TWD`) is never read as a card.
- Everything goes in as proxy (P5, P6). The imported deck receives `proxy_allowed`, each
  card a single line, all proxy, in the language chosen at the preview (EN by
  default) and under its latest set (D2a of Lot 4). Nothing is taken from stock or
  bought; the conversion is then done in the deckbuilder. Intended side effect: an
  import cannot be refused at replay for insufficient copies. Taking from
  stock or buying waits for feedback after going live
  (reserve of ideas in `docs/roadmap.md`).
- Name, notes, archetype, status (P7; the notes amended in v2.7.1, see below). Name of the list, editable, “Imported
  deck” (“Deck importé”) failing that; archetype chosen among the six; always a draft; notes
  “Author: …” (“Auteur : …”), the description, then “Imported from VDB on …” (“Importé de VDB le …”) for an unlinked deck,
  **editable in the preview**, which deals with long descriptions without a truncation
  rule. The Markdown stays raw. Along the way, the deck detail keeps the line
  breaks of the notes, and “Edit deck” edits them in a text area.
- The stored link and the update from VDB (P7, P8, A6). A deck imported from
  the address of a deck keeps `deck.vdb_deck_id` (R14), and its detail shows the link.
  “Update from VDB”, online only, shows the changes before
  writing: the deck goes back to draft; a new card goes in as proxy (EN,
  latest set); an increase on a single line is added to it as proxies; a
  decrease on a single line follows the deckbuilder's `−` (`lowerLine`, real
  copies given back first); a card whose quantity changes while the deck plays it
  on **several lines** is rebuilt as one line, all proxy, with a message;
  a card removed at VDB is removed; an unchanged card is not touched;
  name, notes and archetype do not move. Refused for an archived deck; the played
  versions do not move. “Apply” recomputes the plan on the deck read again from the
  database. Deviation from P7: if the deck no longer allows proxies and the update
  writes some, it gives the authorisation back to it, and the screen says so, without which the server
  would refuse the lines. Pasting the address of an already linked VDB deck offers to update that
  deck instead of creating a second one; a text always creates a new, unlinked
  deck.
- One entry, one queue transaction (A4). The generic core gains
  `Outbox.enqueueAll`, which stores several operations in order in one
  IndexedDB transaction, with the checks of `enqueue` extended to the batch (repeated
  key or reserved reference); nothing in it names a deck, and `enqueue` is now just one case of it. The adapter
  gains `actions.importDeck` and `actions.refreshDeck`, removals going before
  writes so that a rebuilt card takes over the key of a removed line. The replay
  stays operation by operation: the transaction protects the entry, not the application
  on the server side. Ruled out: an atomic `deck.import` on the server side.
- **Export in VDB's `TEXT` format (P9, A5)**, from a deck (archived included) and
  from the list of a played version, read in the mirror, offline: “Copy” and
  “Download (.txt)” (`Banu Princes#1234.txt`, `… v2.txt`). Layout checked
  to the byte against a real VDB export, VDB's type order (shared by the
  tables since 2026-11-23: `libraryTypeOrder.ts`), `(G6)` for the recent version of a
  reprinted vampire, “X, The”. No `Author:` line; a version is exported without
  the notes. Outside a secure context, “Copy” selects the text and says so.
- **No handoff (P10)**: existing components, screenshots at 390 and 1440px.
- **No Dexie version**: `DeckRow.vdbDeckId` is not indexed; a row read
  before the lot reads as “not linked” until the next refresh.
- **Real exports as fixtures**: `frontend/tests/fixtures/vdb/` (reference decks,
  difficult cases, update before and after, TWDA, precon), with author name and
  description, committed by the user's decision.
- **`data-testid`**: closing reference `docs/qa-baselines/testids-lot9-cloture.txt`
  (611 distinct static literals, 563 at opening), none gone.

Known limitations at the closing of Lot 9:

- **VDB's API is not documented**: it can change or close without warning.
  An unexpected shape returns a readable 502, and import by text remains possible.
  A call blocks a uvicorn thread for at most 10 s, acceptable for rare use.
- **All-proxy decks**: an imported deck is only playable in a tournament that
  accepts proxies as long as its lines have not been converted by hand.
- **The clipboard requires HTTPS**: over `http://` on the local network, “Copy” falls
  back to the selection; the real copy can only be checked after Lot 11.
  *Checked over HTTPS on 2026-11-20* (Lot 12, A0).
- **Link only at import**: neither linking afterwards a deck created otherwise, nor
  unlinking, nor updating from a text (P8). Two decks linked to the same VDB deck
  remain possible (two offline devices); import offers the most recent one.
- **Check on a phone on 2026-11-17**, over `http://` on the local network
  as in previous lots: list pasted in aeroplane mode, deck created then synchronised
  on leaving aeroplane mode; VDB link of a real deck read by the server, imported, then
  updated after a change in VDB; list exported then pasted back into VDB,
  which finds the same list again. Compliant. The clipboard copy still has to be
  checked over HTTPS (Lot 11).
- **Update on two devices**: the queue is authoritative, the last to arrive wins line
  by line; a line rebuilt as proxy returns its real copies to the collection,
  which the screen announces before applying.
- **Fifteen vampires all together** exceed the enumeration cap and are all
  assumed to be original, which the report says; a textbook case.
- **Just after a device's first sign-in**, the deck list and preview
  show counts “0 / 0” and “Not in the local catalogue” (“Hors catalogue local”) for a few seconds, the
  time it takes for the catalogue to be written (noted on the screenshots, predates the lot).
  *Settled in Lot 12 (A8)*: “Catalogue loading” (“Catalogue en cours de chargement”) instead.
- **Update e2e**: the deck of difficult cases is illegal (92 library
  cards), so the return to draft is not visible there; it is
  covered by the pure tests.
- **Reference tests**: `backend/tests/test_lot9_contract.py`,
  `test_lot9_vdb_route.py`, `test_vdb_stub_script.py`, “Lot 9” section of
  `test_migrations.py`; on the client side `outboxEnqueueAll.test.ts`,
  `vtesDeckImport.test.ts`, `tests/unit/features/decks/import/` (including
  `matchDecklist`, `parseDecklist` on the ten real exports, `deckPlans`,
  `deckRefreshCombinations`, `reprintedVampires`), `export/exportVdbText.test.ts` and
  `exportRoundTripAllTypes.test.ts`, `tests/unit/ui/deckImport.test.tsx`,
  `deckRefresh.test.tsx`, `deckExport.test.tsx`; e2e `lot9-import-vdb` at both
  widths against the real back end (list pasted offline then replayed, link offline,
  update of a linked deck on the simulated read, export of a played version
  identical to VDB's real export).

Amendment (2026-12-31, v2.7.1): **“Update from VDB” also offers the notes**.

- When the VDB description differs from the deck's notes, the sheet shows both texts
  and “Replace the notes with those from VDB”. The text written is that of an import:
  “Author: …”, then the description.
- The choice is unticked when the deck has notes, so as not to lose those entered in
  the application, and ticked when it has none.
- The update applies even if only the notes change. An empty description on VDB
  never erases anything.
- Front end only: the notes go in the existing `deck.update`.
