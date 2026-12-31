# Lot 9, Deck import from VDB: implementation plan

> Status: closed on 2026-11-17
> Lot: 9, Deck import from VDB
> See also: [../03-sync/brief.md](../03-sync/brief.md)

Status: **A0 settled on 2026-11-13 (P1 to P10); A1 delivered on 2026-11-13;
B1, C1, D1, D2, D4 and D3 delivered on 2026-11-14; E and F on 2026-11-17, lot
closed and checked on a phone** (see
“Delivered at A1” to “Delivered at F” after the breakdown). Written on
`main` at `745c0a5` (Lot 8 closed), proposed then settled the same day. The
real VDB exports are added to `frontend/tests/fixtures/vdb/` the same
day (list at the end of the breakdown). Decisions
A1 to A8 are design decisions that the layer agents will take up
or amend in this file. The form follows `docs/lots/08-analyse/plan.md`.

## Scope

The roadmap (`docs/roadmap.md`, item 12) gives Lot 9 one object:
**to import a decklist coming from VDB** (`github.com/smeea/vdb`) and make it a
deck of the account, attached to the Lot 4 model (lines card × language × set,
discriminator drawn by the server). It left two open questions, which
the user settled in P4 and P5:

1. the matching of an external card with the catalogue (VEKN identifier, or
   name, group and *advanced*), to be written as a reusable function;
2. the fate of a card missing from the collection: for this lot, everything goes in as
   proxy (P5).

The lot also does, by the user's decision at A0:

- **read the URL of a VDB deck** (`vdb.im/decks/<id>`) through our server (P1,
  P3), and **keep that link on the deck** so as to be able to **update it**
  from VDB later (P7, P8);
- **export a deck** and a played version in VDB's text format, as a
  `.txt` file (P9).

What the lot does not do:

- synchronise a tournament from Archon (after v1 goes to production,
  `docs/lots/a-venir/brief-archon.md`);
- import a collection or an inventory from VDB, nor load the TWDA
  (Inventories lot);
- take copies from stock, buy or leave a card out of the deck
  at import (P5, after going live and the first feedback);
- update a deck from a text list, nor link afterwards to VDB a
  deck created otherwise (P8);
- publish a link to a decklist (“public link” avenue, Lot 11 at the
  earliest).

### Postponement of the Inventories lot (decision of 2026-11-13)

The Inventories lot, placed until now just after this lot, moves **after the
first go-live** (Lot 11). Two effects on Lot 9:

- the only other planned consumer of matching by name, the import of a
  VDB inventory (A10 of `docs/lots/a-venir/inventaires-plan.md`), moves further off. Lot 9
  writes this matching where it serves, in the browser (P1), with a case
  table that the Inventories lot will take up, in TypeScript or in a Python
  twin. The server route of this lot only relays VEKN
  identifiers: it matches no name;
- an imported deck lives in today's single collection, like any
  deck. The migration of the Inventories lot will attach it to the main inventory
  with the others, this time on the production database.

### Starting state read on 2026-11-13

Development database `backend/vtes.db`, read read-only: revision
`ac6cda5ad252` (R13), 28 tables, 4212 cards, acceptance test data.

Catalogue, measured with the VDB normalisation described below:

- the triplet name + group + *advanced* is unique (no collision);
- no library name repeats, and no name is borne both
  by a crypt card and a library card;
- **15 crypt names have two non-*advanced* versions**, a vampire
  reprinted in a recent group. The two groups are always at least three
  apart, which serves P4:
  - G1 and G6: Gilbert Duane;
  - G2 and G6: Aisling Sturbridge, Dónal O'Connor, François Villon, Hesha
    Ruhadze, Kalinda, Nikolaus Vermeulen, Queen Anne, Tegyrius, Vizier,
    Theo Bell;
  - G2 and G7: Victoria Ash;
  - G3 and G6: Annabelle Triabell, Evan Klein, Mithras;
  - G3 and G7: Lucinde, Alastor;
- 93 names contain a non-ASCII letter. The decomposition of `fold_text`
  brings 88 of them back to ASCII; five remain: “Bang Nakh — Tiger's Claws”,
  “Bolesław Gutowski”, “Clara Hjortshøj”, “Przemysław, War Beast”,
  “Sacré-Cœur Cathedral, France” (A2).

Code:

- the Dexie mirror (`CardRow`, `offline/vtes/db.ts`) carries `veknId`, `name`,
  `foldedName`, `groupCode`, `advanced` and `latestCardSetId`: everything
  needed to match **offline**;
- a deck is created by `actions.createDeck` (one `client_ref`), then one line
  by `actions.saveDeckCard`; each action stores **one** operation in
  **its own** transaction (`Outbox.enqueue`, `offline/core/outbox.ts`);
- a deck has `name`, `notes` (free text, unbounded in the contract),
  `archetype` (one of six, Lot 8), `proxy_allowed` and `status`; the
  discriminator is drawn by the server;
- the deckbuilder's `−` lowers the quantity of a line keeping its proxies
  within the limit of the new quantity (`DeckComposition.tsx`): it gives back
  a real copy first. At 1, it removes the line;
- the composition tables (`DeckTables`, `deckTablesModel.ts`) already group
  the library by type, in the order VDB uses at export;
- today the server makes no outgoing call during a request. The
  only code that reads the network is the catalogue import, through `urllib`
  (`services/catalog_import.py`); `httpx` is only a development
  dependency.

Starting figures: 2680 backend tests (2 `xfail`), 1163 vitest tests over 73
files, 82 Playwright e2e, 563 distinct `data-testid`, CRAP references
empty on both sides, 51 operations on 31 paths in the contract.

## What VDB produces (read on 2026-11-13)

Read in VDB's source code, `master` branch: client side
`frontend/src/utils/exportDeck.js`, `importDeck.js`, `getDeckInUrl.js`,
`frontend/src/services/deckServices.js` and `frontend/.env`; server side
`backend/api.py` and `backend/routes/decks_routes.py`. The text formats are **not**
read on real files: the real exports requested at the end of the
plan will be added as they are to the fixtures.

| VDB format | Form | Card identifier |
| --- | --- | --- |
| `TEXT` | header `Deck Name:`, `Author:`, `Description:`; `Crypt (12 cards, min=… max=… avg=…)` underlined with `=`; crypt lines in columns (`2x  Name  6 FOO BAR  Title  Clan:3`); `Library (90 cards)` then a title per type (`Master (15; 3 trifle)`) and lines `3x Name` | no |
| `TWD`, `TWD_HINTS` | same body as `TEXT`, preceded by an event header in square brackets or commented with `#` | no |
| `JOL` | one line per card, `2xName`, without a header | no |
| `LACKEY` | library first, a line `Crypt:`, then the crypt; quantity padded to 8 characters, name in ASCII, `/` removed from library names | no |
| `XLSX` | two sheets, Crypt and Library, columns Quantity, Card… | no |
| URL with the list | `…/decks/deck?name=…&author=…&description=…#200001=2;100002=4` | **yes**, in the fragment |
| URL of a deck | `https://vdb.im/decks/<id>`, the address of a deck saved at VDB, of a TWDA deck or of a precon | yes, read from VDB's API |

In all the text formats, a crypt name carries `(ADV)` for an
*advanced* and `(G<n>)` for the **new** version of a reprinted vampire;
the original version has no mark. `TEXT` and `TWD` additionally give the
group at the end of the line (`Clan:3`, `Clan:ANY`).

VDB's own import (`importDeck.js`) reads the header by prefix, silently
ignores any line that is empty or does not start with a digit, then
tries four line forms in order: *advanced*, group in
brackets, group after a colon, name alone. It compares “minified”
names: transliteration (`unidecode`), lowercase, leading “The” moved
to the end, cut after `--`, removal of any non-alphanumeric character.
Unrecognised lines are returned to the caller, not guessed. This plan
takes over that behaviour, with two departures (A1, A2).

### The API of a VDB deck (checked for P2 and P3)

- **Address**: `https://vdb.im/api/deck/<id>` (VDB's `VITE_API_URL` is
  `https://vdb.im/api`). VDB's client brings the address of a deck down to
  `/decks/<first 9 characters>`; the identifier of a precon has the form
  `set:precon`, that of a TWDA deck is numeric.
- **Availability**: the route `GET /api/deck/<id>` requires no sign-in
  and does not look at whether the deck is hidden; it answers **400** for an
  unknown identifier (checked live: `V5:Ma` returns 400). No rate
  limit in the code. **Undocumented** API: nothing promises that it will stay
  stable.
- **CORS**: `CORS(app, supports_credentials=True)`, without a list of origins.
  `flask-cors` then returns the origin of the request: a browser can
  call it from any site. Reading from the browser is
  therefore possible; the user preferred the server (P3).
- **What it returns**: `name`, `author`, `description`, `cards` (a
  dictionary VEKN identifier → quantity, crypt and library mixed),
  `tags`, `timestamp`, `deckid`, and fields specific to VDB
  (`isNonEditable`, `publicParent`, `favorited`…). For a TWDA deck, the
  description is made up of the date, the number of players, the event
  and the venue.
- **Read on real decks on 2026-11-13** (the user's fixtures and
  reads outside a browser): `cards` has VEKN identifiers as
  text for keys and integers for values; `deckid` is the identifier of the address
  (9 characters for a user deck, `12761` for the TWDA,
  `SV5:PCaine` for a precon). All three kinds answer the API read outside
  a browser, precons included. A TWDA deck returns other fields
  (`creation_date`, `sect`, `v5_crypt`, `v5_library`, without `timestamp`):
  `VdbDeckRead` reads only the common fields. Opened **in a tab** of the
  browser, the API address returns a 404 for a user deck;
  the response is then read in the Network tab of the developer
  tools. Without effect on the route, which reads the API from the server.

## The user's decisions (A0, 2026-11-13)

### P1. Where the import happens

**In the browser for a list, on the server for a link.**

- Pasted text, a `.txt` file or a URL with the list are read and
  matched in the browser, against the catalogue mirror, **offline**.
  The URL with the list is a link, but it carries the list
  itself: nothing has to be fetched, it stays on the browser side
  (interpretation to be confirmed).
- The URL of a VDB deck is read **by our server**, online only (P3).
  Offline, the import screen displays an information message instead of
  the preview: “A VDB link is read online. When offline, paste the text
  exported from VDB (Export, then Text).” (“Un lien VDB se lit en ligne. Hors
  connexion, collez le texte exporté depuis VDB (Exporter, puis Texte).”)
- In both cases, the deck is written through the `/sync` queue, like any entry
  (A4): the server returns the list, it does not create the deck.

### P2. Accepted formats

**The three entries proposed, plus the URL of a VDB deck**:

- pasted text, in `TEXT`, `TWD`, `JOL` or `LACKEY` format, and more
  generally any line “quantity, then name”;
- a `.txt` file, read by the same parser;
- a URL with the list (`vdb.im/decks/deck?…#…`);
- **the URL of a deck** (`vdb.im/decks/<id>`), with or without `https://`.

Available information, checked: the API returns the name, author,
description and cards **by VEKN identifier**, with neither version ambiguity
nor matching by name; its labels (`tags`) are not carried over,
the archetype being chosen at import (P7). The URL with the list carries name,
author, description and identifiers. The text formats carry only
names. Ruled out: `XLSX` and the Amaranth URL.

### P3. The URL of a VDB deck: through the server

**Through our server**, the user's choice although the browser could
have called it (open CORS, noted above). Reasons retained: a single
place to adapt if VDB's API changes; timeout, errors and rate limit
handled in the same place; and the link kept on the deck (P7) is in any case
a server piece of data. Route, safeguards and errors in A7.

### P4. How a line becomes a card

**Rules 1 to 5 are retained as they are; rule 6 begins by
deducing the group from the rest of the crypt.**

1. an identifier (URL with the list, API) designates the card with the same
   `vekn_id`;
2. `(ADV)` designates the *advanced* version of the name;
3. a group, in brackets (`(G6)`) or at the end of the line (`Clan:6`),
   designates the version of that group;
4. a library name alone designates the card of that name, unique;
5. a crypt name alone that has only one non-*advanced* version designates it;
6. a crypt name alone that has two (the 15 reprinted vampires):
   - **first deduced**: the version choices that make the
     crypt legal are sought (at most two adjacent groups, “Any” groups
     neutral), with the groups of the cards already determined. If all these
     combinations give the same version to the line, it is retained and
     flagged “group deduced from the crypt”;
   - **otherwise, VDB convention**: no legal combination, or several
     that contradict each other (a crypt made only of reprinted vampires,
     for example). The line takes the original version, the smallest
     VEKN identifier, and the report says “version assumed: G2; write
     (G6) for the other one”.

The catalogue survey makes the deduction almost always conclusive: the
two versions of one vampire are at least three groups apart, so
that only one of the two can hold with any other card of
known group. The computation enumerates at most 2^k combinations for k ambiguous
lines, k being in practice 0 to 2. This deduction only applies to
text formats: an identifier is never ambiguous.

Any other line that starts with a digit is **unrecognised** and listed
with its number and text, never guessed. Two lines that designate the
same card are added together. Deliberate departure from VDB: a malformed line ends up
in the report, where VDB raises an exception.

### P5. A card I do not own

**For this lot, everything goes in as proxy.** The imported deck receives `proxy_allowed`,
and each card a single line played entirely as proxy; the import takes
nothing from stock and buys nothing. The user then converts proxies into
real copies from the deckbuilder (conversion delivered in the Deck display
lot). Interpretation to be confirmed: “import with proxies allowed” is
understood as “all lines as proxy”, which P6 and the update rule
of P7 (“adding the new cards as proxy”) confirm.

A second pass, after going live and the first feedback, will say whether
one must take from stock first, buy what is missing or leave a card out of
the deck (reserve of ideas in `docs/roadmap.md`). Useful side effect: a line entirely in
proxy asks nothing of the collection, so **an import cannot be
refused at replay for insufficient copies**.

### P6. Language and set

**English and latest set by default.** Each line takes the language
chosen in the preview (EN preselected, Lot 5 language chips) and the
latest version of the card (`latest_card_set_id`, D2a of Lot 4), the current
rule for a card played as proxy.

### P7. Name, notes, archetype, status, stored link

- **name**: the `Deck Name:` line, the `name` parameter of the URL or the name
  returned by the API, editable in the preview; “Imported deck” (“Deck importé”) failing that;
- **archetype**: chosen in the preview, among the six chips of Lot 8;
  optional as everywhere;
- **status**: always draft;
- **notes**: the description, preceded by “Author: …” (“Auteur : …”) if there is one, and
  followed by “Imported from VDB on 13 November 2026” (“Importé de VDB le 13 novembre
  2026”). **Relevance to be checked
  on the real exports** (D2): a VDB description may be long or
  carry Markdown, and that of a TWDA deck repeats the event. The
  mention of the import date is useless for a linked deck, whose detail
  shows the link (A8);
- **stored link**: a deck imported from the URL of a VDB deck keeps
  the identifier of that deck **on the server** (`deck.vdb_deck_id`, A6),
  the address being rebuilt from it. It allows **updating the
  deck from VDB**:
  - the deck goes back to **draft** and keeps `proxy_allowed`;
  - a new card goes in **as proxy**, in EN and latest set (P6);
  - a card whose quantity increases, on a single line: the increase
    is added as proxies on that line;
  - a card whose quantity decreases, on a single line (a single language
    and set, **no conflict**): the line **decreases normally**,
    like the deckbuilder's `−` (real copies given back first), and
    disappears at 0;
  - a card whose quantity changes while the deck plays it on
    **several lines** (several languages or sets, **conflict**): its
    lines are **removed** and rebuilt as **a single proxy line** at the
    new quantity, and a **message** says so (“Theo Bell (G2): 2 lines
    replaced by 3 proxies, the real copies have been returned to the
    collection”);
  - a card removed at VDB is removed from the deck;
  - an unchanged card is not touched, whatever its distribution;
  - name, notes and archetype do not move: they are local entries.

  The update shows what is going to change before writing. It is refused
  for an archived deck (“Unarchive the deck to update it”) and
  does not exist for a deleted deck. The played versions (Lot 8) do not
  move: only the live list changes, and the next game will freeze it.

### P8. Importing into an existing deck

**Only through the stored link; otherwise, always a new deck.** Pasting the URL
of a VDB deck already linked to a live deck of the account offers to **update**
that deck (P7), rather than create a second one. A text or a URL with the
list always creates a new, unlinked deck: they carry no VDB deck
identifier.

### P9. Export

**Text export only**: VDB's `TEXT` format, which VDB reads back and a
human reads without difficulty, with **“Copy”** and **“Download (.txt)”**
(Copy button confirmed by the user on 2026-11-13). From the detail
of a deck and from the list of a played version
(`#/decks/<clé>/versions/<n>`, Lot 8). No other format (`TWD`, `JOL`,
`LACKEY`).

**Noted limitation: the clipboard requires HTTPS.** `navigator.clipboard`
only exists in a secure context; over `http://` on the local network
address, as during the checks on a phone until Lot 11, the
button falls back to selecting the text and downloading (A5). The
copy will only really be checked on a phone after going live.

The round trip (export, reimport, find the same list card ×
quantity) remains the best test of the import.

### P10. Design

**No Claude Design handoff.** The screens are built with the
existing components, on mobile and desktop, and are validated on screenshots at
390 and 1440px.

## Design decisions

### A1. Pure parser

`frontend/src/features/decks/import/parseDecklist.ts`: a text becomes a
header (name, author, description), a sequence of lines read (number, original
text, quantity, name, *advanced*, group, Crypt or Library section when the
text has one) and a list of ignored lines. Each line form is a
small function of a table tried in the order of P4, without a `switch`, to
keep the CRAP references empty.

`parseVdbUrl` recognises the two URL forms: with the list, it returns the same
structure as the parser, with the identifiers; for the URL of a deck, it
returns only the identifier, validated by the same pattern as the server (A7). The
browser never sends a whole URL to the server.

Deliberate departure from VDB: a line that starts with a digit and cannot be
read is **reported**, neither ignored nor fatal. Title lines (`Crypt (…)`,
`Master (15; 3 trifle)`, underlines, `#` headers of `TWD_HINTS`) are
ignored silently.

### A2. Pure matching, on a case table

`matchDecklist(lines, index)`, with `buildCardIndex(cards)` which files the mirror
by VEKN identifier and by minified name, group and *advanced*. Returns matched
cards (card, quantity, and how: identifier, name, deduced group,
assumed version) and unrecognised lines with their reason. The deduction of
rule 6 is a separate function, `resolveReprintedVampires(matched,
ambiguous)`, which reuses the computation of the crypt groups of legality
(client twin of the functions of `vtes_rules.py`, to be taken up or written on
the same rule).

The minification takes over VDB's on `foldText` (A4 of the Search lot), plus
a small table for the letters that do not decompose (ł, ø, œ, em
dash): the five names noted above are cases of the table. VDB's cut
after `--` is taken over so that “Bang Nakh -- Tiger's Claws”,
the likely ASCII form of `LACKEY` exports, finds its card.

The case table lives in `frontend/tests/fixtures/vdb-import-cases.json`, in the
format of the project's shared tables, so that a Python twin can test itself
against it in the Inventories lot. The real exports go into
`frontend/tests/fixtures/vdb/`. The deduction and the assumed version (P4) are
conventions, not VEKN rules: the architecte-contrat reviews the table
(step A1), as for any game rule.

### A3. Pure plans: import and update

- `planDeckImport(matched, choices)` returns what will be written: the fields of the
  deck (name, notes, archetype, `proxy_allowed` true, draft status,
  `vdb_deck_id` if applicable), one all-proxy line per card (chosen
  language, `latestCardSetId`) and a summary (cards, proxies, unrecognised
  lines, deduced groups, assumed versions). With no stock taken (P5), it
  depends on no availability.
- `planDeckRefresh(deckLines, vdbCards, choices)` compares, card by card, the
  live list of the deck with VDB's and returns the writes (lines to
  modify, remove, rebuild as proxy), the return to draft and the
  conflict messages, according to the rules of P7. Each case (new,
  increase, decrease without conflict, conflict, removed, unchanged) is a function
  of a table, covered by a case table. The decrease without conflict reuses
  the computation of the deckbuilder's `−`, extracted as a pure function if it is not.
  The plan is recomputed at the moment of “Apply”, on the deck's list at that
  instant.

### A4. One write, one queue transaction

Creating a 90-card deck is one creation and 40 to 70 lines. Written
action by action, closing a tab in the middle would leave a deck
half stored in the queue. Same for an update. Therefore:

- the generic core gains `Outbox.enqueueAll(operations)`, which stores
  several operations, in order, in **one** IndexedDB transaction, with
  the same checks as `enqueue` (key already seen, `client_ref` already taken).
  Nothing in it names a deck: it is a generic gesture, useful to Barrin as soon as one
  entry produces several operations (README of the offline package to be completed);
- the `vtes/` adapter gains `actions.importDeck(plan)` (one `deck.create`
  then the `deck_card.upsert`, linked by the `client_ref`) and
  `actions.refreshDeck(plan)` (one `deck.update` for the status, then the
  `deck_card.upsert` and `deck_card.delete`), stored by `enqueueAll`.

No new `/sync` operation type. Ruled out: an atomic `deck.import` or
`deck.refresh` on the server side, which would duplicate the existing
operations for a case that the Lot 3 conflict policy already covers.

### A5. Pure export

`exportVdbText(deck, lines, facts)` produces VDB's `TEXT` format from
the groups of `deckTablesModel.ts` (crypt by capacity, library by
type, titles with their counts and the *trifles*). The played version is exported
by the same function, from `deckVersionModel.ts`. The crypt columns
follow VDB's layout, so that a text exported by us and a text
exported by VDB look alike line by line. The file is named after the
deck (`Banu Princes#1234.txt`, forbidden characters replaced), and the version
after its number (`… v2.txt`).

**Copy** goes through `navigator.clipboard.writeText`. Outside a secure context
(`window.isSecureContext` false) or in case of refusal, the button selects the
displayed text and says “Copying is impossible without HTTPS: text selected,
copy it by hand or download the file” (“Copie impossible sans HTTPS : texte sélectionné,
copiez-le à la main ou téléchargez le fichier”). The fallback is a small
function tested without a browser.

### A6. The link on the deck: contract and migration

- **Model**: `deck.vdb_deck_id`, nullable text of at most 64 characters.
  No index or uniqueness: the server never looks up a deck by this
  field, and the client finds it again in its mirror. Two decks linked to the same
  VDB deck remain theoretically possible (two offline devices); the import
  screen then offers the most recent one.
- **Revision R14**: a nullable `ADD COLUMN` on `deck`, without recreating the
  table, on the pattern of R12. The upgrade renders offline (`--sql`). The
  downgrade **refuses to run** (`RuntimeError`, values quoted) if there is
  a linked deck: the link is user data, unlike
  the requirement of R12, which a reimport restored.
- **Contract**: `vdb_deck_id` in `DeckCreate` (optional, same pattern as the
  route, 422 otherwise) and in `DeckRead` (required in output, nullable). Not
  in `DeckUpdate`: neither linking afterwards nor “unlinking” in this lot. Through
  `/sync`, `deck.create` takes the route's schema: the field is
  optional there, an operation written before the lot replays with the same
  digest (`exclude_unset`, as in Lot 8).
- **Mirror**: `DeckRow.vdbDeckId`, filled by the deck refresh.
  Non-indexed field, therefore **no Dexie version**: a row read before the lot
  does not have the field and reads as “not linked” until the next refresh.

### A7. The route that reads a VDB deck

- **`GET /vdb/decks/{vdb_deck_id}`** (`readVdbDeck`), under session like any
  business route. It fetches `https://vdb.im/api/deck/{vdb_deck_id}` and
  returns `VdbDeckRead`: `vdb_deck_id` (the one VDB returns), `name`, `author`,
  `description`, `cards` (list of `{vekn_id, quantity}`, by increasing
  identifier) and `fetched_at`. It stores nothing and matches nothing: the
  VEKN identifiers unknown to the catalogue are reported by the browser
  (A2, rule 1).
- **Safeguards**: host and path fixed in the code, identifier validated by
  a closed pattern (letters, digits, `:`, `-`, `_`, at most 64, to be confirmed
  on real identifiers at A1), so that the route cannot be used to
  reach another address. Timeout of 10 s. `slowapi` rate limit,
  overridable (`VDB_RATE_LIMIT`, 20 per minute by default). VDB's response
  bounded in size before the JSON is read.
- **Errors**: 404 (`ErrorResponse`, “Deck VDB introuvable.”) when VDB
  answers 400 or 404; **502** when VDB is unreachable, exceeds the timeout or
  returns an unexpected response (shape, type, quantity out of bounds); 429 with
  `Retry-After` beyond the limit. No 5xx from VDB is passed up as it is.
- **HTTP client**: `urllib`, like the catalogue import, behind an
  injectable read function (`services/vdb_client.py`) that the tests
  replace; no test reaches vdb.im. `httpx` remains a development
  dependency.
- **Service worker**: `/vdb` joins `API_ROUTE_PREFIXES`, without which the
  service worker would serve the shell instead of the response (`docs/lots/09-import-vdb/decisions.md`,
  Lot 0). Contract at 52 operations on 32 paths; the authorisation matrix
  gains the route.

### A8. What does not change

No `/sync` operation type, no Dexie version, no legality
rule. The changes outside `features/` are `enqueueAll` in
`offline/core/`, `importDeck` and `refreshDeck` in `offline/vtes/`, the
`vdbDeckId` field of the mirror and the `/vdb` prefix; on the server side, route A7, the
field and revision A6.

## Screens (frontend-react)

On mobile then on desktop:

1. **Entry**: “Import from VDB” (“Importer depuis VDB”) next to “New deck”, in the
   deck list (button on desktop, “New deck” sheet on mobile), and
   through the route intent `#/decks?action=importer`, on the pattern of Lot 5c.
2. **Import sheet, step 1**: a text field where a list or a
   URL is pasted, a button to choose a `.txt` file, and what was recognised said
   in plain words (“VDB text format, 12 crypt cards, 90 library
   cards”, “Link to a VDB deck”). For a link, offline: the
   message of P1 instead of the preview; online, the read by the server,
   then the preview. A link already linked to a live deck leads to the update
   (screen 4).
3. **Import sheet, step 2 (preview)**: name, archetype, language of the
   proxies, the effect written out (“102 cards as proxy: the deck will allow
   proxies”); the composition in read-only `DeckTables`; a collapsed
   report of unrecognised lines, deduced groups and assumed
   versions, with their line number. “Create the deck” opens the
   deckbuilder of the created deck.
4. **Update from VDB**: action “Update from VDB” (“Mettre à jour depuis VDB”) of a linked
   deck (detail actions on mobile, deckbuilder header on desktop),
   greyed out offline with the same explanation. It reads the VDB deck then
   shows the changes per card (added, increased, decreased,
   removed, rebuilt as proxy with their message) and the return to draft;
   “Apply” writes, “Nothing to update” if the lists are
   identical. The detail of a linked deck shows the link to VDB.
5. **Export sheet**: from the deck actions (mobile), the deckbuilder
   header (desktop) and the list of a version: the text, then “Copy”
   and “Download (.txt)”.

## Breakdown into ordered steps

| Step | Agent | Content | Depends on |
| --- | --- | --- | --- |
| A0 | user, orchestrateur | P1 to P10 settled (done on 2026-11-13); real exports provided (see below) | nothing |
| A1 | architecte-contrat | contract (route A7, `VdbDeckRead`, `vdb_deck_id` in `DeckCreate`, `DeckRead` and `deck.create`), revision R14, identifier pattern, review of the matching case table (deduction and assumed version), `docs/lots/03-sync/brief.md`: **done on 2026-11-13** (see “Delivered at A1”) | A0 |
| B1 | backend-fastapi | `services/vdb_client.py`, route, rate limit, errors, `vdb_deck_id` at creation and on read, tests (simulated read, authorisation matrix, replay of a `deck.create` from before the lot); recording of the real response on one of the user's decks: **done on 2026-11-14** (see “Delivered at B1”) | A1 |
| C1 | pwa-offline | `Outbox.enqueueAll`, `actions.importDeck` and `refreshDeck`, `vdbDeckId` in the mirror, `/vdb` prefix, README of the offline package: **done on 2026-11-14** (see “Delivered at C1”) | A1 |
| D1 | frontend-react | parser, matching with deduction, import and update plans (A1 to A3), as pure functions on the case tables: **done on 2026-11-14** (see “Delivered at D1”) | A1 |
| D2 | frontend-react | import screens (text, file, URL with the list, URL of a deck), mobile and desktop; relevance of the notes on the real exports: **done on 2026-11-14** (see “Delivered at D2”) | B1, C1, D1 |
| D3 | frontend-react | update from VDB, mobile and desktop: **done on 2026-11-14** (see “Delivered at D3”) | D2 |
| D4 | frontend-react | export (A5) and its sheet, Copy and Download, from a deck and from a version: **done on 2026-11-14** (see “Delivered at D4”) | D1 |
| E | qa-tests | tests, e2e at both widths, CRAP, census of `data-testid`: **done on 2026-11-17** (see “Delivered at E”) | D2, D3, D4 |
| F | orchestrateur | check on a phone, CLAUDE.md, avenues: **done on 2026-11-17** (see “Delivered at F”) | E |

Exports to be provided before D1, from the user's VDB account, copied
as they are (without retouching, in UTF-8), one file per export, added to
`frontend/tests/fixtures/vdb/`. These files will be committed: author name and
description will appear in them.

1. **Reference deck**, a real complete deck (crypt of at least 12,
   library of 60 to 90, several library types including *trifle*
   masters), with an author and a description of several lines:
   `ref-text.txt` (`TEXT`), `ref-twd.txt` (`TWD`), `ref-twd-hints.txt` (`TWD`
   with hints), `ref-jol.txt` (`JOL`), `ref-lackey.txt` (`LACKEY`),
   `ref-urls.txt` (the URL with the list, then the URL of the deck), `ref-api.json`
   (the page `https://vdb.im/api/deck/<id>` saved as it is).
2. **Deck of difficult cases**, a test deck without concern for legality, which
   contains: an *advanced* vampire; a reprinted vampire in its recent
   version (VDB writes `(G6)`) and another in its original version (without a
   mark), for example Theo Bell G6 and Dónal O'Connor G2; a vampire of
   group “Any” or an *imbued*; one or more cards with a special
   letter (Bolesław Gutowski, Clara Hjortshøj, Przemysław, War Beast,
   Sacré-Cœur Cathedral, France, Bang Nakh: Tiger's Claws); a card whose
   name begins with “The”; a card in several copies. Same
   seven files, prefix `difficile-`.
3. **Update**: deck 2 itself, modified in VDB (`maj-url.txt`):
   its API response before the change (`maj-avant-api.json`, same cards
   as `difficile-api.json`), then after adding Theo Bell (G6) and
   Sacré-Cœur Cathedral, France, removing Torn Signpost, Pursuit going from
   6 to 4 and Blur from 2 to 3 (`maj-apres-api.json`, differences checked on
   2026-11-13). `maj-apres-text.txt` and
   `maj-apres-lackey.txt` remain optional, the text exports of the “after” state, which
   would show how VDB writes a marked reprinted vampire and a special
   letter, cases that deck 2 does not have; failing that, the case table writes them
   from VDB's code.
4. **Identifiers**: the URL and the API response of a TWDA deck and
   of a precon opened in VDB: `twda-url.txt`, `twda-api.json`,
   `precon-url.txt`, `precon-api.json`.
5. **Optional**: a list from elsewhere (Amaranth export, tournament
   list copied from vekn.net), for the tolerant parser:
   `autre-source.txt`.

B1, C1 and D1 move forward in parallel after A1; D4 only depends on the pure
functions.

### Delivered at A1 (2026-11-13)

- **Model and R14**: `deck.vdb_deck_id`, nullable `VARCHAR(64)`, without index,
  uniqueness or CHECK (`app/models/collection.py`). Revision `5f2b8e9d0c41`
  (`migrations/versions/20261113_5f2b8e9d0c41_lien_vdb_sur_le_deck.py`): an
  `ADD COLUMN` on the pattern of R12, without conversion; offline upgrade
  possible. Deviation from A6: the pattern is not a CHECK in the database, which would have
  forced recreating `deck` (four foreign keys target it); it is held by
  the schema, the only way in. The downgrade refuses to run as soon as a deck
  is linked, quoting the first ten (name#discriminator, identifier, VDB
  deck) and the number of the others; like those of R10 and R13, **it does not
  render offline**, its guard reading the database. 28 tables, fourteen revisions.
- **Identifier pattern**: `^[A-Za-z0-9:_-]{1,64}$`
  (`app/schemas/vdb.py`, `VDB_DECK_ID_PATTERN`), confirmed on the real
  identifiers of the fixtures (`4fc0ee5e9`, `b4a7ee6d5`, `31203cb9e`, `6cd179ff5`,
  `12761`, `SV5:PCaine`). Neither trimming nor folding: `/`, `.`, `?`, `#`, `%`, a
  space or a whole address are refused, so that the route can only
  reach `https://vdb.im/api/deck/<id>`.
- **Schemas and contract**: `vdb_deck_id` optional in `DeckCreate` (therefore
  in `deck.create`), required and nullable in `DeckRead`, absent from
  `DeckUpdate`; `VdbDeckRead` (`vdb_deck_id`, `name`, `author` and
  `description` nullable, `cards` as `VdbDeckCardRead`: `vekn_id`,
  `quantity` ≥ 1, `fetched_at`). Route `GET /vdb/decks/{vdb_deck_id}`
  (`readVdbDeck`, `app/routers/vdb.py`) declared with 401, 404, 422, 429
  (`Retry-After`) and 502 (`BAD_GATEWAY`, `app/routers/common.py`). Contract at
  **52 operations on 32 paths**, TS client regenerated. Since `Deck(**data)`
  copies the schema, the link is already saved at creation and returned on
  read, online as through `/sync`: only the read at
  VDB remains for B1.
- **Temporary guard**: the body of the route returns **501** (“Lecture d'un
  deck VDB pas encore livrée (Lot 9, étape B1).”), after the check of
  session and pattern. **To be removed at B1**, with its test
  (`test_the_route_is_a_provisional_501_until_b1`).
- **`/vdb` in `API_ROUTE_PREFIXES`** (`frontend/src/offline/apiRoutes.ts`),
  taken from C1 to keep green the vitest test that compares the list to the contract;
  the README of the offline package stays with C1. `tsc` clean after regenerating the
  client.
- **Matching case table**: `frontend/tests/fixtures/vdb-import-cases.json`,
  written at A1 rather than reviewed, since it did not exist yet. It fixes the form
  of a read line (`line`, `quantity`, then `vekn_id`, or `name`, `advanced`
  and `group` as `G1`…`G7`/`Any`), the name key (`minify`, 16 cases), and 30
  matching cases: identifier, *advanced*, written group, `Any`, leading
  “The” in both spellings, five names with special letters in their two
  spellings, case, duplicated lines, reasons `unknown_vekn_id`,
  `unknown_name`, `no_such_version`, and twelve cases of rule 6 (deduction
  for G2, G6, G1/G6, G3/G7, neutral Any, written group or *advanced* that fixes
  the crypt, two ambiguous lines, one vampire on two lines; assumed
  version for a lone vampire, a crypt of only reprints, an already
  illegal crypt). It carries an extract of the catalogue with all the versions
  of the names used.
- **Review of the conventions** (deduction and assumed version), settled
  on a throwaway reference implementation, against the full catalogue of
  the development database (4212 cards): the 30 cases give the same
  result on the extract and on the catalogue; the name key produces **no
  collision** (triplet key + group + *advanced* unique in crypt, key unique
  in library, no key shared between crypt and library), and the
  table of letters comes down to ł, ø, œ and the long dashes, only “Bang Nakh
  — Tiger's Claws” carrying a dash. Details added to P4: the
  deduction is settled **name by name** (one name can be deduced while
  another is assumed); the lines of one same ambiguous name share a choice;
  unrecognised lines and the library do not enter the computation;
  a library name that carries *advanced* or a group is
  `no_such_version`. The `JOL` and `LACKEY` exports of the reference and
  difficult decks, read cursorily, find **exactly** the list of their
  `*-api.json`, without any unrecognised line: no name divergence between VDB
  and krcg on these two decks (including “Sargon Fragment, The” against krcg's “The
  Sargon Fragment”).
- **Tests**: `backend/tests/test_lot9_contract.py` (pattern on the
  real identifiers and 13 refusals, link online and through `/sync`, `PATCH`
  refused, link shared by two decks, batch refused with 422, digest and replay
  of a `deck.create` from before the lot, shape of the contract, temporary guard);
  “Lot 9” section of `test_migrations.py` (column, neither table nor index,
  populated database preserved, downgrade without a link, downgrade refused and message
  bounded to ten decks, round trip, offline rendering of the upgrade only);
  authorisation matrix, expected operations and contract count raised to
  52; `test_a_populated_lot6_database_crosses_r10_and_r11_without_loss`
  now compares `deck` at head without its new column. **2732 backend
  tests green and the 2 known `xfail`**, `ruff check` clean, no
  CRAP regression; `tsc`, lint and the vitest of the contract and of the prefixes green
  (full vitest suite and e2e not rerun: no front end code changes
  outside `apiRoutes.ts` and the generated client).
- **Development database**: `backend/vtes.db` has not been migrated. The API
  refuses to start as long as it is not at `5f2b8e9d0c41`
  (`schema_check.py`): `uv run alembic upgrade head` from `backend/`, after
  checking `DATABASE_URL`.

### Delivered at B1 (2026-11-14)

- **Client** (`app/services/vdb_client.py`): `read_vdb_deck(id, fetch=…)`
  reads `https://vdb.im/api/deck/<id>` and returns `VdbDeckRead`, or raises
  `VdbDeckNotFoundError` (VDB answers 400 or 404) or `VdbUnavailableError`
  (everything else, with a reason in French that never quotes the body received).
  The identifier pattern is checked again before any call (`ValueError`),
  a second net behind the route. The network read (`fetch_from_vdb`) goes
  through `urllib`, timeout of 10 s, response read up to 256 KB at most (a deck
  weighs 1 to 2), and **no redirection followed**: a 3xx is an unexpected
  status. Any transport failure (`URLError`, timeout, `OSError`,
  `http.client.HTTPException`) becomes a 502.
- **Shape checked**, in small functions: `deckid` against the closed pattern (the one
  VDB returns is kept, not the one requested), `name` text (empty allowed, the
  browser puts “Imported deck”), `author` and `description` text or null,
  a text made of spaces counting as null, the description relayed as it is;
  `cards` an object whose keys are VEKN identifiers written in digits
  (without a leading zero, at most `MAX_DB_INT`) and whose values are integers
  (`true`, `2.0` and `"2"` refused), sorted by identifier. The other fields
  are ignored whatever their shape (`tags` is a list for a user
  deck, an object for the TWDA). **Deviation from A7**: a **zero** quantity
  is omitted instead of causing a 502, since VDB may leave a removed card
  at 0 in its dictionary; a negative or outsized quantity remains a 502.
- **Route**: the temporary 501 body and its test are removed. 404 “Deck VDB
  introuvable.”, 502 with the reason, 429 with `Retry-After` beyond
  `VDB_RATE_LIMIT` (20 per minute by default, per IP address, like
  sign-in). Order checked: 401 first, then 422 of the pattern, then the limit;
  a 401 or a 422 does not consume the limit, a 404 or a 502 does (VDB was
  reached). A slash, even encoded (`%2F`), leaves the path: 404 from routing,
  without a call. The network read is a dependency (`get_vdb_fetcher`) that the
  tests replace through `app.dependency_overrides`. Contract unchanged.
- **Simulated read for the e2e**: `VDB_STUB_DIR` makes it read
  `<folder>/<id>.json` (`:` written `_`), a missing file counting as an unknown
  deck. Taken at B1 so that step E only has to set the variable when
  launching the back end (`frontend/tests/e2e-real/support/backend.ts`). Documented
  in `backend/.env.example` with `VDB_RATE_LIMIT`. The folder is filled by
  `uv run python scripts/vdb_stub.py <dossier> [--etat avant|apres]`, from
  the real responses of the fixtures, each stored under its `deckid` and
  read back by `parse_vdb_deck`: `4fc0ee5e9` (reference), `12761` (TWDA),
  `SV5:PCaine` (precon) and `31203cb9e`, the deck of difficult cases, in
  the `avant` state (`maj-avant-api.json`, same cards as
  `difficile-api.json`) or `apres` (`maj-apres-api.json`). Running the script again
  with `--etat apres` switches the deck while the back end is running (write by
  renaming, read again on each call): it is the update path of
  P7, by hand offline as in the e2e of E, which will be able to call the
  script as `backend.ts` already calls Alembic. `backend/.vdb-stub/` is
  ignored by git. Tests in `backend/tests/test_vdb_stub_script.py`.
- **Real recording** (2026-11-14): a call of `read_vdb_deck("4fc0ee5e9")`
  from the workstation, with `urllib`'s default `User-Agent` header, returns
  exactly the list of `ref-api.json` (30 cards, 92 copies); an
  unknown identifier does give “introuvable”. No test reaches vdb.im.
- **Tests**: `backend/tests/test_lot9_vdb_route.py` (the six real responses
  read without loss, tolerances, 25 malformed responses, VDB statuses, network
  read on a fake `urllib`: address, header, timeout, size bound,
  failures, refused redirection; simulated read; route: 200, 404, 502 in
  five forms, 401 and 422 without a call, encoded slash, 429 and order of the
  checks), 109 tests; `test_vdb_stub_script.py`, 8 tests. Full suite
  under coverage: **2848 tests green and the 2 known `xfail`** (2840 in the
  full run, the 8 of the stub script added afterwards and run
  separately), `ruff check` clean, contract unchanged (`export_openapi.py --check`),
  `vdb_client.py` and `routers/vdb.py` covered at 100%, no
  CRAP regression. Duration of the full run: 21 min, against 12 noted in Lot 7.

### Delivered at C1 (2026-11-14)

- **`Outbox.enqueueAll(items)`** (`offline/core/outbox.ts`): several
  operations, in the given order, in **one** IndexedDB transaction (`bulkAdd`),
  appended to the queue. Same checks as `enqueue`, extended to the batch: a key
  already queued **or repeated in the batch**, a reserved reference already taken
  **or reserved twice**, and nothing is stored. A single announcement, in
  the tab and to the others; an empty batch does nothing. `enqueue` is now just
  a batch of one operation. Type `EnqueueItem` exported by the core.
- **`actions.importDeck({ deck, lines })`**: `deck.create` under a new
  `client_ref`, then one `deck_card.upsert` per line that designates it,
  languages resolved like `saveDeckCard`; returns `{ clientRef, key, entries }`.
  **`actions.refreshDeck(deck, { deck, removed, saved })`**: `deck.update` if
  the patch has a defined field, then the `deck_card.delete`, then the
  `deck_card.upsert`. **Deviation from A4**: removals go before
  writes, so that a card in conflict can be rebuilt under the key
  of a removed line. Raises `DeckNotRefreshableError`, without storing anything, for
  a deck absent from the device or archived (“Désarchivez le deck pour le
  mettre à jour.”); stores nothing if there is nothing to write. Types
  `DeckImportInput`, `DeckRefreshInput` and `DeckCardKey` (`operations.ts`).
- **Mirror**: `deckCreate` carries `vdb_deck_id` (omitted if not
  provided); `DeckRow.vdbDeckId` optional, filled by `refreshDecks`;
  `LocalDeck.vdbDeckId` always present, null for a row read before the lot
  or an unlinked deck, set as soon as a creation is entered. No Dexie version.
- **README of the offline package**: section “Plusieurs opérations pour une
  saisie (Lot 9)”, including the replay which stays operation by operation (the
  transaction protects the entry, not the application on the server side), and `/vdb`
  in the service worker section. The prefix itself was taken at A1.
- **Fake server of the tests** (`tests/unit/offline/fakeServer.ts`): it
  now handles `deck.update` and `deck_card.delete`, keeps the status, notes and
  `vdb_deck_id` of a deck, refuses a proxy in a deck that does not allow them
  and accepts an all-proxy line without a stock entry, like the real
  server since `f3a91c47b2de`. Four tests of the Synchronisation screen
  used its refusal of `deck.update` to obtain a refusal without a field to
  correct: they ask for it through `state.refusedTypes`.
- **Tests**: `outboxEnqueueAll.test.ts` (order, rank, whole-batch refusal on a
  key or reference already taken or repeated, empty batch, one announcement in
  the tab and one in the other, `enqueue` unchanged) and
  `vtesDeckImport.test.ts` (offline read at once, shared `client_ref`,
  link down to the mirror, unlinked list, resolved language; update
  in order, line rebuilt under the same key, empty patch, deck created
  offline, refusal of an archived or unknown deck).

### Delivered at D1 (2026-11-14)

Module `frontend/src/features/decks/import/`, pure functions without React or
network, exported by `index.ts`:

- **`cardIndex.ts`**: `minifyName` (the key of the case table, table of
  letters reduced to ł, ø, œ and the long dashes), `buildCardIndex` (by
  VEKN identifier, by name key, by catalogue identifier),
  `cryptGroup` and `cryptGroupsLegal`, twins of `crypt_group` and
  `group_issues`. The label of a card takes `cardLabel` from `labels.ts`
  (which writes “(Any)”, unlike the server).
- **`parseDecklist.ts`**: `parseDecklist(text)` returns a format (`text`,
  `twd`, `jol`, `lackey`, `list`), the header, the lines read (number, original
  text, quantity, name, *advanced*, group, section) and the
  **unreadable** lines (`unreadable`: a leading digit, but a zero quantity or
  above 999, or no name). The lines preceding the first
  `Crypt (` or `Library (` form the header and are never read as
  cards: “13 players” and “3R+F” of `TWD_HINTS` do not end up in the
  report. The description runs over several lines there; the comments of
  `TWD_HINTS` (`#` preceded by two spaces), an example line in square
  brackets (`[Description]` of `TWD`) and the example author “Author Name”
  are removed. The `x` of the quantity is only taken when stuck to the digits or
  followed by a space (“1       Xaviar” of `LACKEY` keeps its name); the
  group at the end of the line (`Brujah:4`, `Caitiff:ANY`) is only read after
  columns, so that “Trophy: Domain” remains a name. `parseVdbUrl` reads
  the address with the list (header and identifiers, unreadable entry
  reported) and the address of a deck (identifier decoded then validated by the
  server's pattern), and returns “invalid” for another VDB address;
  `parseImportInput` routes a one-word text to the addresses;
  `decklistFromVdbDeck` puts the response of `GET /vdb/decks/{id}` into the same
  shape. The address with the list is still read in the browser (P1).
- **`matchDecklist.ts`**: `matchDecklist(lines, index)` follows the case table
  as it is, rules in a table (`MATCHERS`); `resolveReprintedVampires`
  enumerates the combinations, name by name, capped at 4096 (beyond that, everything is
  assumed). Each returned line keeps its text, and a deduced or
  assumed line carries the other versions of the name, for the report (“write (G6)
  for the other one”).
- **`deckImportPlan.ts`**: `planDeckImport({ header, unreadable, match },
  choices)` returns the deck (name entered, otherwise that of the list, otherwise “Deck
  importé”; notes; archetype; draft; proxies allowed;
  `vdbDeckId` only for a linked deck), one all-proxy line per card
  (chosen language, EN by default, `latestCardSetId`), a summary (cards,
  crypt, library, proxies) and the report (unreadable, unrecognised,
  deduced, assumed). The plan is passed as it is to `actions.importDeck`.
  Notes: “Auteur : …”, the description, then “Importé de VDB le 13
  novembre 2026” for an unlinked deck, in paragraphs; their relevance on
  the real exports remains to be judged at D2.
- **`deckRefreshPlan.ts`**: `planDeckRefresh(deckLines, vdbCards, choices)`
  classifies each card by a table of rules (unchanged, added, removed,
  rebuilt, increased, decreased) and writes each case by a table of
  functions; it returns the patch, the removals, the writes (to be passed as
  they are to `actions.refreshDeck`), the changes per card with their conflict
  message, the number of unchanged cards and `empty`. The return to
  draft only happens if there is something to write. **Deviation from P7**
  (“keeps `proxy_allowed`”): if the deck no longer allows proxies (all
  converted then the authorisation removed) and the update writes some, the
  patch gives it back (`allowsProxies`), without which the server would refuse the lines
  at replay; the D3 screen will have to say so.
- **`lowerLine`** (`deckTablesModel.ts`): the computation of the deckbuilder's `−`,
  extracted as a pure function and taken up by the stepper of `DeckComposition.tsx`
  and by the decrease without conflict.
- **Fixture**: `frontend/tests/fixtures/vdb/catalog-extract.json`, 134
  cards read read-only in the development database: all those
  cited by the `*-api.json`, with all the versions of their names.
- **Tests** (`tests/unit/features/decks/import/`): `matchDecklist.test.ts`
  (the 16 keys and the 30 cases of the shared table, group rule,
  name-by-name deduction on synthetic cards, cap),
  `parseDecklist.test.ts` (the **ten real text exports**, `TEXT`, `TWD`,
  `TWD_HINTS`, `JOL` and `LACKEY` of the two decks, read without any unreadable line and
  matched **exactly** to the list of their `*-api.json`; headers; line
  forms; the two addresses of each `*-urls.txt`, the list of
  `difficile` finding that of the API again; refused identifiers; API
  responses) and `deckPlans.test.ts` (import plan, notes, `lowerLine`, one case
  per rule of P7, and the real update `maj-avant` → `maj-apres`: the
  five changes noted at A0, then VDB's list found again and a
  second read that is empty). **1333 vitest tests green over 78 files** under
  coverage, lint and `tsc` clean, no function above 30 nor
  CRAP regression.

### Delivered at D2 (2026-11-14)

Screens in `frontend/src/features/decks/vdb/`, pure labels in
`import/importLabels.ts` and `vdb/importSheetModel.ts`:

- **Entries**: “Import from VDB” next to “New” in the header of
  the list on desktop; on mobile, a link in the “New deck” sheet, which
  closes it and opens the import; a second button in the empty state, at both
  widths; intent `#/decks?action=importer` (`DecksIntent` `import`),
  consumed like those of Lot 5c. No keyboard shortcut.
- **Step 1** (`ImportInputStep`): a text area for a list or an
  address, a `.txt` file picker (512 KB at most) that fills the same
  area, and what was recognised, said in plain words and matched as you type against the
  in-memory catalogue of Search (`useSearchCatalog`): “VDB text format
  · 12 crypt cards, 80 library cards · 1 unrecognised line”, “VDB
  link that carries the list”, “Link to a VDB deck (4fc0ee5e9), read by the
  server”. Offline, a deck link shows the message of P1 and the button
  is greyed out; online, “Read from VDB” calls `GET /vdb/decks/{id}`
  (`useReadVdbDeck`), and each refusal is stated according to its status (404, 422, 429
  with its `Retry-After`, 502 with the server's reason, 401, server
  unreachable). The entered text is kept by the sheet: “change the list”
  from the preview finds it again. Without a catalogue on the device, the import waits
  and says so.
- **Already linked link (P8)**: a deck of the account, archived included, that carries the
  same `vdbDeckId` is flagged before any read (“This VDB deck is already linked
  to “…””), with a link to it, and nothing is imported. The check is
  done again **after** the read, on the identifier that VDB returns, read again in the
  database rather than in the rendered list, which could be stale (defect
  found by the tests). If there are two, the most recently created, a deck not
  yet synchronised coming first (A6). The update stays with D3: until then, the
  notice leads to the deck.
- **Step 2** (`ImportPreviewStep`): name (that of the list, editable),
  archetype (six chips), language of the proxies (Lot 5 chips, EN by default),
  **editable** notes, the effect written out (“92 cards as proxy: the deck
  will allow proxies. It is created as a draft, without taking anything from the
  collection.”), the collapsed report (`ImportReportDetails`: “Line 8 1x Theo
  Bell — group deduced from the crypt: G6”, “version assumed: G2; write
  (G6) for the other one”, reason for each unrecognised line, “Entry n” for
  an address), then the composition in read-only `DeckTables`.
  “Create the deck” passes the plan to `actions.importDeck` and opens the
  deckbuilder of the created deck; it is greyed out if no card is recognised.
- **Relevance of the notes, judged on the real exports**: the form of D1 is
  kept (“Auteur : …”, the description, the import date for an unlinked
  deck). The description of a TWDA deck (date, players, event, venue)
  is the useful information of the deck and not a repetition; the Markdown stays
  raw, the application displaying none anywhere. Since a description can be
  long, the notes are **edited in the preview** before writing, which settles
  the case without a truncation rule. Two defects fixed along the way: the detail of a
  deck was crushing the line breaks of the notes (`.deck-notes`, `white-space:
  pre-line`), and “Edit deck” edited the notes in a single-line
  field, which lost those breaks at the first keystroke (now a text area).
- **Link to VDB** (taken from screen 4): the detail of a linked deck shows
  “Imported from VDB: `vdb.im/decks/<id>`” (`vdbDeckUrl`, `import/vdbLinks.ts`).
- **Interface test bench**: `tests/unit/ui/harness.tsx` serves
  `GET /vdb/decks/{id}` from `ui.vdbDecks` (body, error response with
  `Retry-After`, or network failure).
- **Tests**: `tests/unit/ui/deckImport.test.tsx` (list pasted offline
  down to the queue, in one transaction, all as proxy, chosen language, latest
  set; deduced group and assumed version; address that carries the list,
  without a call to the server; file; invalid address; link offline; link
  read online then linked deck; deck already linked, before and after the read; six
  refusals; desktop, mobile and empty-state entries; missing catalogue),
  `tests/unit/features/decks/import/importLabels.test.ts` (report, refusals,
  linked deck, “Continue” button) and the intent in `routes.test.ts`.

### Delivered at D4 (2026-11-14)

Module `frontend/src/features/decks/export/`:

- **`exportVdbText`** (pure): VDB's `TEXT` format, laid out after the
  real exports. Checked **to the byte** against `ref-text.txt`, author
  line excepted, and against the crypt of `difficile-text.txt` (*advanced*,
  titles, two-word clan, two-digit capacity). Each crypt
  column has the width of its longest value plus three spaces, the capacity
  right-aligned; `Crypt (n cards, min=… max=… avg=…)` is computed on the
  four lowest and the four highest capacities, in copies;
  superior disciplines in capitals first; title in lowercase;
  `Clan:group`, `ANY` for a neutral group; `(ADV)`, and `(G6)` for the
  recent version of a reprinted vampire (`reprintedCardIds`, from the
  other versions of the name, read through the `foldedName` index of the mirror), the original
  version remaining without a mark; “The X” written “X, The”, like VDB.
  Library by type **in VDB's order**, noted on the real exports
  and different from that of the tables (Reaction before Combat, Action Modifier
  after Retainer: `VDB_LIBRARY_TYPE_ORDER`), a combination of types
  (`Action Modifier/Reaction`) at the rank of its first type, titles underlined
  with one extra character, *trifles* counted as in the tables.
- **Deviations**: no `Author:` line, the deck having no author; the
  notes go into `Description:`; a crypt without any title keeps a
  title column of three spaces (VDB's form unknown in this case); a
  card without details in the mirror is exported in an `Unknown` group, which both
  imports ignore like any title. A played version is exported under the name
  “Banu Princes v2”, without the notes, which describe the live list.
- **Round trip**: exporting then reimporting finds exactly the list of the
  five real API responses (reference, difficult cases, update, TWDA,
  precon), without any unreadable or unrecognised line or assumed version.
- **Sheet** (`DeckExportSheet`): the text read-only, “Copy” and
  “Download (.txt)”, the file name announced and the result stated in an
  `aria-live` area (no `role="status"`, reserved for the shell).
  `copyText` (pure) falls back outside a secure context, without a clipboard or on
  refusal: the text is then selected and the message of A5 is displayed.
  `exportFileName`: `Banu Princes#1234.txt`, `… v2.txt`, without a discriminator
  before synchronisation, forbidden and control characters replaced by
  `_`. The download goes through a temporary `blob:` link.
- **Entries**: “Export” in the deck actions (under the composition on
  mobile, in the deckbuilder header on desktop), including for an
  archived deck; “Export” under the title of the list of a played version, when
  the version is read on the device. Everything is read in the mirror, offline.
  Card facts and name versions are read in one query
  attached to the requested identifiers (`useDeckExportText`): a first
  draft reused for an instant the read of a previous list and showed
  “Unknown” cards (defect found by the tests).
- **Tests**: `tests/unit/features/decks/export/exportVdbText.test.ts`
  (real exports, marks, type combinations, crypt header,
  `reprintedCardIds`, round trip on five real responses),
  `exportFile.test.ts` (file names, three copy fallbacks) and
  `tests/unit/ui/deckExport.test.tsx` (exact text offline, copy in
  a secure context, fallback with selection, download, archived deck,
  played version).

State after D2 and D4: **1402 vitest tests green over 84 files** under
coverage, `tsc` and lint clean, no function above 30 nor
CRAP regression (`DeckView` rises to 27), no `data-testid` gone compared
with the closing reference of Lot 8.

**Screenshots at 390 and 1440px (P10), on 2026-11-14**, on the `dist-real` build
against a back end launched on a copy of `backend/vtes.db` (full catalogue,
4212 cards), with a screenshot account and the simulated VDB read
(`VDB_STUB_DIR`): deck list, “New deck” sheet, import of a
text, preview, report, created deck, export and copy, link offline on
mobile; list, link read by the server, preview of a linked deck, deckbuilder
with its VDB link, export, already linked link and report on desktop. They are
added to `docs/qa-baselines/lot9-mobile-390x844/` (11 screenshots, taken
at density 2, that is 780 × 1688 px) and `docs/qa-baselines/lot9-desktop-1440x900/`
(8 screenshots), after the touch-ups below. Three touch-ups
came out of them: the native file picker (“Choose File”, in English)
becomes a “Choose a .txt file” button; both steps take the
footer of the other sheets (`ImportFooter`: pill and caption on mobile,
“Cancel” and the main action on desktop); the header of the deck
list on desktop lets its two buttons move below the title, which they
were crushing in the 360px column. Noted outside the lot: just after a
device's first sign-in, the deck list and preview show
counts “0 / 0” and cards “Not in the local catalogue” for a few seconds,
the time it takes for the catalogue to finish being written; everything is right
afterwards.

### Delivered at D3 (2026-11-14)

Screen 4, in `frontend/src/features/decks/vdb/`:

- **Entries**: “Update from VDB” in the actions of a linked deck
  (under the composition on mobile, in the deckbuilder header on desktop),
  absent from an unlinked deck. Greyed out for an archived deck (reason in a
  tooltip) and offline, the reason then written under the actions (“The
  update reads the deck from VDB: it is done online.”). The block
  of actions moves out of `DeckView` into a `DeckActions` component, which
  lowers the complexity of `DeckView` instead of raising it. From the import
  (P8), the notice of an already linked link offers “Update from VDB” next
  to “Open the deck” and moves, in the same sheet, to the update
  of that deck; a linked archived deck does not offer it and says so. When the
  import screen has already read the deck from VDB (link pasted under another identifier),
  the update reuses that response without reading again.
- **Sheet** (`DeckRefreshSheet`, step `DeckRefreshStep`): read from VDB
  once at opening, online only; a refusal is stated with the
  message of D2, and “Retry” reads again. Then the effect in plain words
  (`refreshEffectText`: cards that change and unchanged ones, return to
  draft, proxy authorisation given back, what does not move), the
  changes card by card (“Increased Blur — 2 → 3, 1 proxy added”,
  “Rebuilt as proxy Theo Bell (G2) — 2 lines replaced by 3 proxies, the
  real copies have been returned to the collection.”), and the collapsed report
  if there are identifiers unknown to the catalogue. “Apply” **recomputes
  the plan on the deck read again from the database** (A3) then passes it to
  `actions.refreshDeck`, in one queue transaction; the write does not
  require the network. Identical lists: “Nothing to update”, button
  greyed out. After an update launched from the import, the deck opens.
- **D1 deviation made visible**: a deck that no longer allows proxies and
  in which the update writes some gets them back, and the effect says so (“It
  will allow proxies again, which the update adds.”).
- **Language**: a new or rebuilt line goes in EN, latest set
  (P7); no language choice on this screen.
- **Shared matching index**: `useImportCardIndex` serves the import and the
  update. Pure labels in `vdb/deckRefreshModel.ts`.
- **Tests**: `tests/unit/features/decks/vdb/deckRefreshModel.test.ts`
  (labels of each change, effect, reason for greying out) and
  `tests/unit/ui/deckRefresh.test.tsx` (complete update online then
  written offline, five kinds of change and an unknown card, order
  of the queued operations; identical lists; refusal then “Retry”;
  greyed out offline on mobile; archived deck; unlinked deck; proxy
  authorisation given back; from the import, with and without a read already done, and linked
  archived deck).

State after D3: **1430 vitest tests green over 86 files** under coverage
(run with `--maxWorkers=1`: the workstation was short of memory, two parallel
workers being killed along the way without any test failing), `tsc` and
lint clean, no function above 30 nor CRAP regression, no
`data-testid` gone compared with the closing reference of Lot 8. Neither
e2e nor screenshots at this step: they belong to E and to the check at
390 and 1440px.

### Delivered at E (2026-11-17)

Review of coverage gaps, e2e against the real back end at both widths, full
runs. No application code touched, no defect found.

- Review, bullet by bullet. Back end: nothing to add. The route (200, 404, 502 on
  four transport failures including the timeout, 24 malformed responses including
  out-of-bounds quantities, VDB statuses, 429 and the order of the checks, 422, 401),
  `vdb_deck_id` online and through `/sync`, the replay of a `deck.create` from before the
  lot, R14 on upgrade, downgrade and refused downgrade, the matrix and the contract at
  52 operations were already covered by A1 and B1. Offline layer: `enqueueAll`,
  `importDeck` and `refreshDeck` covered at C1. Three gaps on the pure functions side,
  filled below.
- **Round trip over all types**
  (`tests/unit/features/decks/export/exportRoundTripAllTypes.test.ts`, 6 tests).
  That of D4 passed without card details: everything went under “Unknown”, so
  it proved nothing about the order or the type headers. This one exports,
  with the card facts, a list of 15 vampires (two versions of Theo Bell,
  an *advanced*, an “Any” group, an *imbued*, a title) and 20 library
  cards that cover the thirteen types of `VDB_LIBRARY_TYPE_ORDER` and five
  combinations, then reads and matches again: same list, no unreadable,
  unrecognised or assumed line, headers in VDB's order (combination at the rank of its
  first type), `Master (5; 3 trifle)`, “X, The”, special letters, and a
  second round that returns the same text.
- **Update plan, the combined rules**
  (`tests/unit/features/decks/import/deckRefreshCombinations.test.ts`, 9 tests).
  `deckPlans.test.ts` had one case per rule and the real update, which has
  no rebuilt card. Here a deck where at the same time a card is added,
  increased, decreased, rebuilt, removed and two are unchanged (one of them on two
  lines): order of the changes, removals before writes, no write for the
  unchanged ones, conflict message, plan applied then read again empty, draft and
  proxy authorisation given back (with and without a proxy written), two conflicts at
  once, conflict whose total does not move, empty VDB list.
- **Deduction on the fifteen vampires** (`reprintedVampires.test.ts`, 124 tests,
  survey `tests/fixtures/vdb/reprinted-vampires.json`). The fifteen non-*advanced*
  crypt names with two versions were surveyed in the development
  catalogue on 2026-11-17 (copy read read-only, database not modified).
  For each: no legal crypt brings together its two versions; a written
  group, in brackets or at the end of the line, designates exactly its own;
  with one card of each of the seven groups in the crypt, the version is
  deduced when only one holds and assumed original otherwise, with the other
  version in the report; alone, it is assumed original. The fifteen together
  exceed the cap of 4096 combinations and are all assumed original, which
  the report says; twelve are still enumerated.
- **e2e against the real back end**, `tests/e2e-real/lot9-import-vdb.spec.ts` (390 px) and
  `tests/e2e-desktop-real/lot9-import-vdb.spec.ts` (1440 px), body shared in
  `tests/e2e-real/support/lot9.ts`, four scenarios per width:
  1. `ref-text.txt` pasted **offline**: recognised (12 crypt cards, 80
     library cards), preview and effect (“92 cards as proxy”), deck created; 31
     operations in the queue (one deck, thirty lines); offline reload, the
     deck and the queue are there; network return, everything goes without refusal; on the
     server an unlinked draft, 30 lines all as proxy (92 copies),
     no stock entry, legal (crypt 12, library 80, groups G5 and
     G6); the legality is read on screen (badge on desktop, panel on mobile);
  2. link `vdb.im/decks/4fc0ee5e9` pasted offline: message displayed, “Read
     from VDB” greyed out, then allowed when the network returns without redoing anything;
  3. update of a linked deck, VDB read simulated on the server side: deck
     `31203cb9e` imported in the `avant` state (link kept, 35 lines), a
     second line of Pursuit (FR) set on the server, the stub switched to `apres`,
     page reloaded, “Update from VDB”: five changes (Theo Bell
     G6 and Sacré-Cœur added, Torn Signpost removed, Blur 2 → 3, Pursuit
     rebuilt as “2 lines replaced by 4 proxies”), applied; on the server
     36 lines, 103 copies as VDB's `apres` state, Pursuit in one
     EN line of 4 proxies;
  4. played version exported: the reference deck set up through the API, played
     once, `#/decks/<id>/versions/1`, “Export”, “Download”: file
     `Guns and shit (mostly guns)#<discriminant> v1.txt`, identical to the text of
     the sheet, first line “Deck Name: … v1” and, from `Crypt (` to the end,
     **the same text as VDB's real export `ref-text.txt`**.
- Support choice. `backend.ts` sets `VDB_STUB_DIR` (a throwaway folder
  next to each test's database, filled by `scripts/vdb_stub.py` before the
  back end starts, deleted at stop) and exposes
  `api.setVdbState("avant" | "apres")`; no call goes to vdb.im. The
  catalogue of the template database (ten cards) does not know the cards of the
  exports; adding them there would have changed the count expected by the other
  scenarios (`expectCatalogDownloaded`, Search searches).
  `api.importVdbCatalog()` therefore replays the catalogue import on the test's
  database, with the 65 cards of `tests/fixtures/vdb/e2e-krcg-extra.json`, before
  opening the application (75 cards). That file has the shape of krcg and is deduced
  from the real exports: library types read in the sections of
  `ref-text.txt` and `difficile-text.txt`, crypt (clan, group, capacity,
  disciplines, title) read in their crypt lines, identifiers read in
  `catalog-extract.json`; simplified records (set FN, empty text, word
  “trifle” in the text of Villein and Vessel); Theo Bell G6, absent from the
  text exports, has a makeshift record. Generated once by a throwaway script,
  not versioned.
- Limitation of the update e2e. The deck of `31203cb9e` has 92 library
  cards for a maximum of 90: it is illegal and stays a draft, so
  the return to draft by the update (rule of P7) is not visible in
  e2e; it is covered by the pure tests. The message of a rebuilt card only mentions
  the real copies returned if the line held some: here everything is proxy
  (intended behaviour, pure test of D1).
- **Results.**
  - Back end: `ruff check` clean; **2848 tests green and the 2 known `xfail`**,
    under coverage, in 14 min 47 s; CRAP: 387 functions, none above
    30, worst 21.0 (`admissible_final_decks`), no regression, empty reference.
  - Front end: `npm run lint` and `tsc` clean; **1569 vitest tests green over 89
    files** under coverage, with `--maxWorkers=1`, in 9 min 10 s (+139 tests
    and +3 files compared with D3); CRAP: 3107 functions, none above
    30, worst 30.0 (four functions of complexity 5 without coverage, at the threshold without
    exceeding it, already there before the step), no regression, empty reference.
  - Playwright: **90 tests green** in 17 min 30 s, that is 82 + 8: `chromium` 8,
    `real-backend` 47 (43 + 4), `desktop` 3, `desktop-real-backend` 32 (28 + 4).
    Count checked on the output. Neither of the two known “Reconnexion
    nécessaire” failures of the `desktop` project occurred.
  - `data-testid`: none gone compared with `testids-lot8-cloture.txt`.
    New closing reference `docs/qa-baselines/testids-lot9-cloture.txt`:
    611 distinct static literals (563 at the closing of Lot 8, +48), 709 lines
    with the `prop` and `dynamic` families (657 before).

### Delivered at F (2026-11-17)

- **Commissioning**: nothing to do. `backend/vtes.db` is at head
  (`5f2b8e9d0c41`, R14), read read-only on 2026-11-17: 4212 cards,
  two accounts, three decks. `backend/.env` does not set `VDB_STUB_DIR`: the back end
  launched by `run.ps1 preview` reads the real vdb.im.
- **Check on a phone** by the user on 2026-11-17, on the build
  of `scripts\run.ps1 preview` over Wi-Fi (`http://` on the local network
  address), according to the end-of-lot criterion: list pasted in aeroplane mode, deck created
  then synchronised on leaving aeroplane mode; VDB link of a real deck read by the
  server (vdb.im, without a simulated read), imported, then updated after a
  change in VDB; list exported then pasted back into VDB, which finds the
  same list again. Compliant, no defect noted. The clipboard copy cannot
  be checked without HTTPS: it remains to be seen in Lot 11.
- **Documentation**: CLAUDE.md (header and commands, §5, §6, §7, `docs/lots/09-import-vdb/decisions.md`, `docs/roadmap.md`);
  the reserve of ideas of `docs/roadmap.md`: the delivered text export becomes an avenue for the
  other formats (`TWD`, `JOL`, `LACKEY`), “update from a text
  list” added (P8), stock or purchase at import and linking or unlinking kept as
  they are, and the “0 / 0” counts just after the first sign-in added to the
  known debts.
- **Checks**: no code touched since E; suites not rerun.

## Expected tests (E)

- **Pure functions** (vitest): parser on each real export and on the
  case table (headers, section titles ignored, unrecognised lines
  reported with their number, two URL forms, identifier refused by the
  pattern); matching (identifier, *advanced*, group in brackets and
  after a colon, `ANY` group, five names with special letters, leading
  “The”, duplicated lines added together, unknown card); **deduction** on the
  15 vampires (crypt that decides for G2, for G6, crypt made only of
  reprinted vampires, crypt already illegal, two ambiguous lines); import
  plan (all lines as proxy, chosen language, latest set,
  `proxy_allowed`); **update plan**, one case per rule of P7 and their
  combinations; export (compliant `TEXT`, played version, file name,
  fallback of “Copy” outside a secure context);
  **round trip** export then import on a list that covers crypt,
  *advanced* and all library types.
- **Offline layer**: `enqueueAll` (order, one transaction, whole-batch refusal
  on a key already seen, cross-tab broadcast); `importDeck` and
  `refreshDeck` (shared `client_ref`, draft status).
- **Back end** (pytest): route (success, 404, 502 on timeout, malformed response
  and out-of-bounds quantity, 429, pattern refused with 422, 401 without a session) with
  a simulated read; `vdb_deck_id` at creation, online and through `/sync`,
  and identical replay of a `deck.create` from before the lot; R14 on upgrade,
  downgrade and refused downgrade; authorisation matrix at 52 operations.
- **e2e against the real back end, at both widths**: paste a `TEXT` export
  offline; create the deck as proxy; reload offline; come back
  online, replay; the deck is on the server and its legality can be read. VDB
  link offline: the message is displayed. Update of a linked deck, with the
  VDB read simulated on the server side (test setting, never vdb.im): a
  card added as proxy, a line in conflict rebuilt with its message.
  Export the list of a played version and find the file again.
- **Non-regression**: empty CRAP references, no `data-testid` gone
  (`testid-census.mjs`, new closing reference).

## Risks and points of attention

- VDB's API is not documented. It can change or close without
  warning. Everything goes through `services/vdb_client.py`, an unexpected response
  returns a readable 502, and import by text always remains possible.
- First outgoing call during a request. Timeout, rate limit and
  closed identifier pattern (A7); the call blocks a uvicorn thread for
  at most 10 s, acceptable for rare use.
- The real format of the exports. The text formats rest on VDB's code,
  not on files. Nothing is coded before the exports requested
  above. The tolerant parser (“quantity, then name”) limits breakage.
- Diverging names. VDB takes its names from vtescsv, the catalogue from krcg;
  the import of the Search lot has already seen differences. Any line that does not match
  is reported, and each difference found becomes a case of the table.
- **The assumed version** (P4, rule 6) now only applies if the crypt does not
  decide; the report says so, line by line.
- **An update in conflict returns real copies** to the collection:
  intended (P7), stated by the message before applying.
- Two devices. An update prepared on one device while the
  other touches the deck: the queue is authoritative, the last to arrive wins line
  by line. The plan is recomputed at “Apply” on the device's mirror.
- **The clipboard outside HTTPS** (P9): “Copy” falls back to selecting
  the text as long as the phone opens the application over `http://`;
  the real copy is checked after Lot 11.
- All-proxy decks. An imported deck is playable right away in a
  tournament that accepts proxies, and only there; the conversion is done by
  hand. To be revisited with the feedback after going live (P5).
- **CRAP score.** Parser, matching and update plan are
  tables of small functions; the preview screen and the update screen are
  to be split into sub-components from the start.

## End-of-lot criterion

- Real exports added to the fixtures; real API response recorded.
- A deck is imported from a VDB text (`TEXT`, `TWD`, `JOL`, `LACKEY`), a
  `.txt` file or a URL with the list, offline, and from the URL of a
  VDB deck, online; on mobile and desktop; all as proxy, with a
  report of unrecognised lines, deduced groups and assumed
  versions.
- A deck imported through its URL is updated from VDB according to the rules of
  P7; a deck is exported in `TEXT` format, copied or downloaded as `.txt`,
  from the deck and from a played version.
- Contract at 52 operations on 32 paths, R14 (28 tables, fourteen
  revisions), no new `/sync` type, no Dexie version;
  `enqueueAll` documented in the README of the offline package.
- `uv run pytest` green apart from the two known `xfail`, `ruff check` clean;
  `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run test` and the
  Playwright suite green; CRAP references empty.
- Check on a phone: paste a list in aeroplane mode, create the deck,
  leave aeroplane mode, see the deck synchronised; import a VDB link and
  update it; export a list and paste it back into VDB.
- CLAUDE.md updated (header, §6, §7, `docs/lots/09-import-vdb/decisions.md`, `docs/roadmap.md`); avenues updated
  (export, second pass of P5, linking and unlinking a VDB deck).
