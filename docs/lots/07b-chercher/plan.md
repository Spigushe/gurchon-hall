# Search lot: catalogue search, offline

> Status: closed on 2026-11-06
> Lot: Search
> See also: [brief.md](brief.md), [handoff/CHERCHER.md](handoff/CHERCHER.md)

Status: A0 closed on 2026-11-03: proposals decided; E0, D1a, D1b and A1
delivered the same day; nine clarifications decided after A1; B1 delivered on
2026-11-05, go-live trial on a copy included; C1a, C1b and E1
delivered the same day; B1b, the go-live on `backend/vtes.db`, done
on 2026-11-05 with the user's go-ahead; D0, the design handoff, received
and filed the same day (“Handoff received”, under P6); D1c and D2 delivered the same
day, D3 on 2026-11-06; E2, E3 and F the same day, phone check
included (“Delivered at step F”). Lot closed.

Written on 2026-11-03 by the orchestrator on the `lot-chercher` branch, starting
from `fce352f` (Lot 7 delivered, Inventories lot plan filed), reviewed the same
day by architecte-contrat, backend-fastapi, pwa-offline, frontend-react and
qa-tests, then decided by the user at step A0, still on 2026-11-03.
The reviews are summarised at the end of the document; their corrections, their measurements
and the user's decisions are integrated into the body of the plan, which
is authoritative. It takes up the brief of 2026-09-25 (`docs/lots/07b-chercher/brief.md`), the
two points that Lot 5c deferred to this lot (`docs/lots/05c-symetrie/plan.md`,
gap table, row 8 and unnumbered row of the global search field), and
the place the user gave the lot on 2026-10-29: after Lot 7,
before Lot 8 (P9 of `docs/lots/07-parties/plan.md`, `docs/roadmap.md`, point 9).

It follows the form of `docs/lots/07-parties/plan.md` and of
`docs/lots/a-venir/inventaires-plan.md`: the user's decisions (P1 to P15),
the design decisions (A1 to A10), the breakdown by agent, what was
delivered step by step, what may break.

The name “Search lot” does not shift the numbering of Lots 8 to 11.

## Scope

The lot replaces the Search tab, disabled since Lot 5, with a screen that
browses the whole catalogue with VDB's filters, offline as well as
online, and that lets you add a card found to a deck, to the collection, or to
both. It delivers its two layouts, mobile and desktop, leaving nothing to
a symmetry lot (`docs/lots/05bis-design-bureau/decisions.md`, opening of Lot 5bis).

It brings:

1. the core of VDB's search filters (P1), with the krcg meaning of
   discipline requirements, plus legality at a date and the collection
   and deck status, which are specific to the tool;
2. two new catalogue data items, imported: the **sect** of crypt
   cards, derived from the text as VDB does (P13), and the **sect and title
   requirements** of library cards, read from
   `vteslibmeta.csv` of the official vtescsv repository (P15), a second source alongside
   krcg; hence a migration (twelfth revision) and a replay of the import on
   `backend/vtes.db`;
3. a local mirror of the catalogue enriched with what is needed to filter, stored
   in a separate Dexie store so as not to weigh down the existing reads;
4. local filtering functions, tested on case tables, and a
   rule for the legality of a card at a date written on both sides on a shared case
   table, like the certain GW in Lot 7;
5. compression of the API responses, which brings the full read of the
   enriched catalogue from 3.3 MB down to about 440 KB;
6. the Search screen and its card view, on mobile and on desktop;
7. an add sheet with three choices (deck, collection, both) that shares
   its logic with the deckbuilder's line adding (hook delivered at step D1a)
   and the acquisition of Lot 4b, with no new `/sync` operation type;
8. the return of the global search field of the desktop top bar, hidden
   since Lot 5c, and the card image where Lot 5c left it
   pending.

Size of the lot. The A0 decisions widened it compared with the reviewed plan:
a migration, a second import source, a replay on the development
database, and a richer set of filters (text rows, discipline
pairs, votes, capacity rows, four discipline modes for the
library, sect and title on both sides). It remains a lot with no new
route, no new `/sync` type and no new table if the architect
keeps the recommended storage form (A3). It is the biggest lot on the front
side since Lot 7, and the first since Lot 6 to change the import.

For the pilot, the interest is twofold: the catalogue mirror gets heavier, and its
Dexie version upgrade must be done without leaving a phone with no catalogue
at the club. Barrin will meet both.

What the lot does not do. No multiple inventories or binders, no
import of a collection or deck from VDB, no decklist suggestion:
all of that belongs to the Inventories lot and to Lot 9. Adding “to the collection”
targets today's single collection, which will become the main inventory
in the Inventories lot (P0 of `docs/lots/a-venir/inventaires-plan.md`). No deck
statistics. No shortcut legend `?`. No search in the translated
texts. The VDB filters left outside the core (traits, free regex,
required capacity, artist, precon, “Not in TWD”, set options) are
moved to the idea backlog of `docs/roadmap.md`. No deck legality rule
changes.

## What has changed since the brief

The brief dates from 2026-09-25, before Lots 6 and 7. Reviewed against the code as of
2026-11-03:

- `GET /cartes`, `GET /cartes/{id}` and `GET /extensions` remain public
  (Lot 6, P5). The lot adds no route.
- The mirror lives in one IndexedDB database per account
  (`gurchon-hall-offline-u<id>`, Lot 6): the catalogue is copied into the database
  of each account that opens the application on a device.
- The Dexie database has been at version 5 since Lot 7. The brief spoke of an
  upgrade “as for versions 3 and 4”, that is, by emptying stores:
  the plan instead adds a store, without emptying anything.
- The client references of Lot 7 do not touch this lot: additions go
  through `stock.upsert` and `deck_card.upsert`.
- The brief proposed a sect filter, impossible without import. The user
  brought sect into the lot (P13), and with it the sect and
  title requirement of library cards (P15).
- The per-printing image URLs already exist in the database
  (`card_printing.image_url`) and are served by `GET /cartes/{id}`.

## Starting state noted in the code

### Back end

`GET /cartes` (`backend/app/routers/catalog.py`, operation `listCards`) takes
`q` (1 to 80 characters, substring of the English name, folded by
`contains_folded`), `category`, `clan_id`, `limit` (1 to 200, 50 by default) and
`offset`. It returns `CardListItem`s sorted by `Card.name`, `group_code`,
`id`, in SQLite binary collation (known limit no. 5 of `docs/lots/07b-chercher/decisions.md`).

`CardListItem` (`backend/app/schemas/catalog.py`) inherits from `CardSummary`
(`id`, `vekn_id`, `name`, `category`, `clan`, `capacity`, `group_code`,
`advanced`, `image_url`) and adds `card_set_ids` and `latest_card_set_id`
(Lot 4). `CardRead`, the card sheet of `GET /cartes/{id}`, inherits from `CardListItem`
and adds `sect`, `title`, `path`, `cost_type`, `cost_value`, `burn_option`,
`trifle`, `clan_requirement`, `path_requirement`, `discipline_requirement`
(`mono`, `choice`, `combo`), `card_text`, `flavor_text`, `artist`,
`banned_on`, `legal_from`, `types`, `discipline_links`, `printings` and
`translations`. `CardSummary` remains the short view embedded in the stock, the
decks and the products.

The service (`backend/app/services/catalog.py`) builds the list with
`CardListItem(**CardSummary.model_validate(card).model_dump(), …)`: this path
ignores any field that is not in `CardSummary`. `list_cards` preloads the
clan, the printings, their sets and their occurrences, but neither the types
nor the disciplines; `get_card` preloads both and fills `CardRead` by
`getattr` on each field of the schema. The relations `Card.types` and
`Card.discipline_links` have no `order_by`. No `GZipMiddleware`.

The import (`backend/app/services/catalog_import.py`) only reads krcg
(`vtes.json`, `expansions.json`; `docs/lots/07b-chercher/decisions.md` decision 1, “single source”). It
fills clan, capacity, group, *advanced*, title, cost (as a string, 25 cards
costing “X”), clan and path prerequisites joined by `", "`, discipline
requirement, text, dates, types and disciplines (virtues of the *imbued* included,
codes `def`, `inn`, `jud`, `mar`, `red`, `ven`, `viz`). Sect is not
imported: the `sect` table is empty and `card.sect_id` null ([to be
confirmed] point of §6). No sect or title requirement of library
cards is known: krcg v5 does not expose it.

The API refuses to start against a database that is not at the head of the scripts
(`backend/app/db/schema_check.py`): as soon as a twelfth revision exists,
`backend/vtes.db` must be migrated for the application to start.

Noted on a copy of `backend/vtes.db` (revision `e2a7819dd4a2`) by
the architect, the back end and pwa-offline: 4149 cards (1785 crypt, of which 1765
vampires and 20 *imbued*, and 2364 library), 51 sets, 113
products, 47 clans including the 7 *imbued* creeds, no clan name with a
comma, 39 disciplines, 13 types, no sect; 428 translated cards (FR and
ES); 435 titled cards (13 values: Prince, Primogen, Bishop, Archbishop,
Justicar, Priscus, Cardinal, Baron, Magaji, Inner Circle, Regent, “1 Vote”,
“2 Votes”); 20 banned cards; `legal_from` filled for all 4149
cards, at the latest 2026-02-28, so that no card is today
“not yet legal”; 10,010 printings, 676 of them without an image; texts of 168
characters on average, 0.7 MB in total; 1215 texts with discipline icons
(`[pot]`, `[POT]`), 52 `[MERGED]` texts. The 1765 vampires all begin
their text with one of the five sects (Camarilla 606, Sabbat 600, Independent
374, Anarch 102, Laibon 83), preceded where needed by “Advanced, ”; six
*advanced* have a merged text that changes sect. The fixture
`backend/tests/fixtures/krcg_vtes.json` has ten cards, not nine as
CLAUDE.md writes (to be corrected at step F).

### Front end

The catalogue mirror is the Dexie store `cards`
(`frontend/src/offline/vtes/db.ts`), key `id`, indexes `foldedName` and
`category`, filled by `refreshCatalog` (`refresh.ts`), which reads `GET /cartes`
in pages of 200 (21 requests), then empties and rewrites the store in one
transaction.

`cards` is not read only by the search: `readProjection` (`reads.ts`),
called by almost every read of the application, does `db.cards.toArray()`
and only takes the name and the category from it. Any row made heavier in `cards`
would be deserialised at every projection read, on every screen.

History of the Dexie versions, with the multiplication by 10 that Dexie
applies (declared version 5 is IndexedDB version 50): version 3
deletes `stock` and `deckCards` and adds `cardSets`; version 4 recreates
`stock` and `deckCards` with the set in their key, and empties `cards` and
`decks` in its `upgrade`; version 5 adds the four stores of
play (declared in `VTES_STORES_V4`), with no `upgrade`.

The catalogue is only re-read on request, by `refresh({ catalog: true })`:
`CatalogProvider` downloads it once when the store is empty, and
`CatalogPanel` offers the button “Update the catalogue”. The re-read of the
catalogue is the last step of `runRefresh` (`runtime.ts`), under a global
delay of 60 s, and the whole sequence is replayed up to three times if a
sync verdict arrives during the read.

The local search is `searchCards`: a pass of `db.cards.filter(...)`
on the folded name and the category. `CardPicker` calls it with `limit: 20` and from
two letters on. `foldText` reproduces the back end's `fold_text` identically.

The Search tab of the mobile tab bar is a `<span aria-disabled="true">`
with no `data-testid` (`App.tsx`, `TabBar`). The desktop top bar has five tabs
(shortcuts `G A/C/D/P/S`) and no longer renders the global search field. Each
page is loaded with `lazy`, with a warm-up list. The hash router
(`frontend/src/app/routes.ts`) only reads the `action` parameter in the query.

`useKeyboardShortcuts` installs a `keydown` listener on `document` per call,
with no priority: two bindings of the same key both fire.
`AddDeckCardForm` already binds `/` to the field of the desktop deckbuilder picker; the
single page keys all avoid `A`, `C`, `D`, `P` and `S`, taken by
the navigation chords. On the Collection, `F` opens the filter sheet.

`CardImage` takes a single URL, in two sizes (`sm`, `lg`), without
`crossOrigin`, and falls back to a pictogram if the URL is missing, if the image
fails or offline. It is used on desktop only, with the generic image.
No `runtimeCaching` in the service worker, no CSP. `static.krcg.org`
replies with `Access-Control-Allow-Origin: *` (noted on 2026-11-03).

`AddDeckCardForm` sent `quantity: copies`, with `copies` starting again from 1, whereas
`deck_card.upsert` replaces the quantity of an existing line: the defect
presumed at review was confirmed and fixed at step D1a (section
“Deliveries”).

### Design handoffs

No handoff designs the Search screen. `MOBILE.md` only describes the tab;
`DESKTOP.md` describes the field of the top bar (280 × 34, kbd `/`), the two
forms of krcg image URL, and an `img-src` CSP that has no object as long as no CSP
exists (to be taken up at Lot 11).

### VDB and vtescsv

VDB's filters were noted on 2026-11-03 in its source code
(`smeea/vdb`, `master` branch, commit `99520ec991fac52c57cb629b0585d796aecb27ee`,
`frontend/src/utils/cardFilters.js` and `components/search_forms/`). VDB filters
entirely on the client side, on files generated from the vtescsv CSVs.
The useful tables of the survey are copied into the idea backlog of `docs/roadmap.md`
(entry “Filtres de VDB non repris par le lot Chercher”); the core kept
is described in P1.

`vteslibmeta.csv` is published in GiottoVerducci's official vtescsv repository,
the source of the card texts:
`https://raw.githubusercontent.com/GiottoVerducci/vtescsv/main/vteslibmeta.csv`,
header `"Id","Name","Requirement"`, about 380 lines, `Id` = VEKN
identifier, hence our `card.vekn_id`. Values noted: `sabbat`, `anarch`,
`laibon`, `imbued`, `justicar,inner circle`, `prince,justicar`,
`non-anarch,titled`, `non-sterile`, `1 Gehenna`, `2 Gehenna`,
`capacity 7 or …`. The repository declares no licence; krcg (MIT) itself derives
from vtescsv.

### Tests and starting figures

2276 pytest tests and 2 `xfail`, 752 vitest tests on 49 files, 59 Playwright
tests in 28 files (8 `chromium`, 30 `real-backend`, 3 `desktop`, 18
`desktop-real-backend`), empty CRAP baselines on both sides. Neighbouring tests to
extend rather than recreate: `frontend/tests/e2e-real/search-parity.spec.ts`,
`frontend/tests/unit/offline/vtesDbV5.test.ts`, `vtesReads.test.ts`,
`offline-db-schema.spec.ts`, `vtesLegacyAdoption.test.ts`. After E0 and D1a,
vitest has 766 tests on 51 files (section “Deliveries”).

## The user's decisions

Decided on 2026-11-03 at step A0. P1, P13 and P15 were decided by
the user beyond the recommendations; P2 to P12 and P14 adopt the
recommendations of the reviewed plan.

| # | Subject | Decision |
| --- | --- | --- |
| P1 | Filters | the core of VDB's filters, with the krcg meaning for the AND and ONLY modes of library disciplines; legality and status in addition; the rest of VDB as ideas |
| P2 | Translated names | yes, FR and ES names only |
| P3 | Card text | yes, English text, by the text rows of P1 |
| P4 | Status | “owned” and “in this deck” with three states |
| P5 | Server-side filters | no |
| P6 | Design handoff | yes, short, for Search only |
| P7 | Images | online only; per-printing image read on demand |
| P8 | Desktop global field | restored, it opens Search; no sixth tab |
| P9 | Sort | folded name by default, secondary sorts by category |
| P10 | “Both” | declared purchase, total quantity, proxies replaced first |
| P11 | Catalogue update | automatic re-read once, when the details are missing |
| P12 | Search from a deck | yes, target deck preselected |
| P13 | Sect | in this lot, derived from the text at import as VDB does |
| P14 | Persistent storage | yes, one call to `navigator.storage.persist()` at startup |
| P15 | `vteslibmeta.csv` | integrated into the import as a second source, sect and title requirements filterable |

### Clarifications decided on 2026-11-03 (after A1)

After the delivery of A1 and D1b, the user decided nine points that the
plan or the deliveries left open or presented as choices of the
orchestrator to be confirmed. They are carried into the sections concerned.

| # | Point | Decision |
| --- | --- | --- |
| 1 | Bishop | implies the Sabbat, against VDB (P15) |
| 2 | “non-anarch” | any sect except Anarch: a sect is necessary, the card matches neither “not required” nor Anarch, and matches the other sects; form at the architect's choice (P1, P15) |
| 3 | Black Hand and Seraph | Sabbat traits left in the other values, without implying the Sabbat; handling moved to the ideas (P15) |
| 4 | ONLY mode of library disciplines | “playable with only the ticked disciplines”, validated (P1) |
| 5 | Main field of Search and global field | name (FR and ES included) and English text, like VDB, against the “name only” recommendation (P1, P3, P8, P9) |
| 6 | Group “Any” cards | shown with every ticked group, validated (P1) |
| 7 | Merged *advanced* that changes sect | sect of its face, validated (P1, P13) |
| 8 | Temporary link to Search in the top bar | none before D3 (P8) |
| 9 | Go-live on `backend/vtes.db` | B1 stops before; migration and reimport of the real database with the user's explicit go-ahead, in B1b (breakdown, risks) |

### P1. VDB's filters: decided on 2026-11-03

Decision: “the filters follow those of VDB”, in their core, with three
rulings by the user. The VDB survey is summarised in the starting state
and copied into the ideas. Between different filters, everything combines with AND,
as in VDB. The combination modes of a filter follow VDB's button:
OR, AND, NOT (none of the values), ONLY, according to what each filter
exposes.

Common:

- Text, in multiple rows. Each row carries a field (name and text, name
  only, text only) and a mode, AND (must match) or NOT (must not);
  the rows combine with AND. The main field of the screen, and that of the
  top bar, search the name (FR and ES names included, P2) and the
  English text, like VDB: decided on 2026-11-03 (after A1) by
  the user, against the orchestrator's “name only” recommendation. The
  added rows are “name and text” by default, and each can be
  restricted to the name alone or the text alone. Everything goes through `foldText`, so
  that the search is sensitive neither to case nor to accents, name as well as
  text (VDB is sensitive to accents on the text: defect not reproduced).
- Consequences of the main field on name and text. Relevance: “bleed”
  brings back a few cards by name and hundreds by text.
  Proposal, to be validated at D1c: under the default sort, cards whose
  name matches (name, variants, translated names) come before those that
  only match by text, each group then keeping the sort of P9;
  an explicit sort chosen by the user (capacity, cost) ignores this
  grouping. The result counter may distinguish the two groups.
  Performance: the folded text is already in memory (memory read of the
  offline layer) and a pass over the name and text of the 4149 cards was measured at
  about 1 ms by pwa-offline; the cost remains that of rendering, handled by
  display in batches. The main field is therefore not disabled on an
  incomplete mirror for the name, but it only searches the name there as long as
  the text is missing, and the screen says so.
- Name variants kept: the name without punctuation (“44 magnum” finds
  “.44 Magnum”, “jacks” finds a name with an apostrophe); the initials, for
  an entry of two to five letters without a space, compared with the initials of the
  words of the name (“tb” finds “Theo Bell”), in addition to the substring; the
  translated names (P2). VDB's “The X” finds “X, The” variant comes from the
  form of the vtescsv names; it is only taken up if the krcg catalogue
  contains names in “X, The”, which C1b checks (otherwise the substring
  is enough). Not kept: VDB's ASCII name (`unidecode`), which `foldText`
  covers for every letter that decomposes, the others (“œ”, “ł”) remaining
  the known limit of `docs/lots/07b-chercher/decisions.md`; the `aka` aliases (krcg `name_variants`, not
  imported), moved to the ideas.
- Free regex: moved to the ideas. If it comes in one day, an invalid
  expression matches nothing and says so, instead of matching everything
  as in VDB.
- Category: all, crypt, library.
- Set: several, with OR (card printed in one of the sets).
  VDB's options for a single set (Or Newer, Or Older, Not Newer,
  Not Older), the Only In, First Print and Reprint modes, and “ANY BCP” are
  moved to the ideas: nothing in usage asks for them today, and First
  Print and Reprint assume a per-card chronology of printings that the
  mirror does not have. Or Newer would be cheap (the set dates are in
  `cardSets`); it will wait for a need.
- Legality, outside VDB: legal, banned, not yet legal, as of today's date
  (A5). VDB only has “Banned”, as a positive.
- Status, outside VDB: “owned” and “in this deck”, with three states (P4).

Crypt:

- Disciplines: the discipline grid, a click going from nothing to
  inferior, to superior, then back to nothing. AND between disciplines; inferior
  reads “at least inferior”, superior “superior only”.
- “OR” pairs: groups of exactly two disciplines, each at a
  level; OR within a group, AND between groups and with the grid.
- Virtues of the *imbued*: the seven virtues, with AND, with the same grid (they are
  disciplines in our table).
- Clan: several, with OR, AND or NOT, compared with the card's clan and path
  (AND only makes sense between a clan and a path). The *imbued* creeds and the
  four paths are offered, as in VDB.
- Sect (P13): Camarilla, Sabbat, Laibon, Independent, Anarch, Imbued, with OR
  or NOT.
- Group: several, with OR. Difference from VDB, decided on 2026-11-03 (after A1):
  VDB discards the two group “Any” cards as soon as a group is ticked;
  here they stay shown with every ticked group, as in the legality
  of a deck (§5), where they are neutral, because they go into any
  crypt.
- Capacity: `≤`, `=` or `≥` rows followed by a value from 1 to 11, with OR
  or NOT (a range 4 to 7 is written NOT [`≤ 3`, `≥ 8`], as in VDB). The
  *imbued* put their life there, which the help says.
- Title: Primogen, Prince, Justicar, Inner Circle, Baron, 1 vote, 2 votes,
  Bishop, Archbishop, Priscus, Cardinal, Regent, Magaji, Untitled, with OR.
- Votes: either, none, 1 and more, 2 and more, 3 and more, 4 and more,
  according to VDB's scale: primogen 1, prince 2, justicar 3, imperator 3,
  inner circle 4, bishop 1, archbishop 2, priscus 3, cardinal 3, regent 4,
  1 vote 1, 2 votes 2, magaji 2, kholo 2, baron 2.

The title and sect of an *advanced* are those of its face (first word of the
text, krcg title), not those of its merged text (decided on 2026-11-03,
after A1); VDB does the same for the sect, but also matches a title named after `[MERGED]`. This
catch-up of merged titles is moved to the ideas; the six cases of merged
sect are listed in the case table of the derivation (P13), with their
expected value.

Library:

- Type: several, with OR, AND or NOT; a card with several types matches
  each. Values: the types present in the catalogue, plus “Reflex”, which VDB
  defines as “the text contains `[REFLEX]`”.
- Disciplines: first ruling, below.
- Required clan: several, with OR or NOT, plus “not required” (neither clan nor
  path required). The two-clan prerequisite is split before comparison.
- Required sect (P15): Camarilla, Sabbat, Laibon, Independent, Anarch,
  Imbued, with OR or NOT, plus “not required”. A required title implies its sect
  (a card that requires a Prince requires a Camarilla vampire; a Bishop, a
  Sabbat vampire, against VDB which puts it in the Camarilla, decided on
  2026-11-03 after A1). A “non-anarch” requirement reads “any sect except
  Anarch” (decided on 2026-11-03, after A1): a sect is necessary, so
  that the card matches neither “not required” nor Anarch, and matches
  each of the other vampire sects. The form is for the architect to decide; in
  the orchestrator's opinion, the required sects then equal the vampire
  sects except Anarch. Black Hand and Seraph, Sabbat traits, stay in the
  other values without implying the Sabbat; their handling is moved to the
  ideas.
- Required title (P15): any title (requirement `titled`), untitled
  (`non-titled`), or a specific title, with OR or NOT. VDB's option “Titled
  (specific)”, whose meaning is not confirmed by the survey, is only
  taken up if A1 establishes it in `generate_library.py`.
- Blood cost and pool cost: one row each, `≤`, `=` or `≥` followed by a
  value (0 to 4 for blood, 0 to 6 for pool); an absent cost counts as 0, an
  “X” cost always passes, as in VDB. The conviction cost is not
  filterable (not in VDB either; six cards).

#### Library disciplines: VDB's interface, krcg's meaning

First ruling by the user. The interface is VDB's: discipline
rows (disciplines, Flight, Maleficia, Striga and virtues), a button with
four modes, OR, AND, NOT, ONLY, and a “not required” value. The meaning
differs: VDB compares substrings of the requirement string
(`Dominate/Obfuscate/Vicissitude`), so that its AND returns *The World's a
Canvas*, a choice card, for Dominate AND Obfuscate. Here AND and ONLY read
the krcg requirement, `mono`, `choice` or `combo`, with the set *D* of its
disciplines.

Let *S* be the set of ticked disciplines. A card with no discipline
requirement has no *D*.

| Mode | `mono` (*D* = {d}) | `choice` (one of *D*) | `combo` (all of *D*) | no requirement |
| --- | --- | --- | --- | --- |
| OR: mentions one of the ticked | d ∈ *S* | *D* ∩ *S* non-empty | *D* ∩ *S* non-empty | no |
| AND: requires each of the ticked | *S* = {d} | never, unless *S* and *D* reduce to the same discipline | *S* ⊆ *D* | no |
| NOT: mentions none of the ticked | d ∉ *S* | *D* ∩ *S* empty | *D* ∩ *S* empty | yes |
| ONLY: playable with only the ticked | d ∈ *S* | *D* ∩ *S* non-empty | *D* ⊆ *S* | no |
| not required | no | no | no | yes |

OR and NOT keep VDB's meaning (mention). AND reads “the card cannot be
played without each of the ticked disciplines”: a choice card requires
no discipline in particular. ONLY reads “a vampire that has only the
ticked disciplines can play the card” (“playable with only the ticked
disciplines”, meaning validated by the user on 2026-11-03, after
A1): it is the question of someone building a library for their crypt. VDB, for its part, reads ONLY as “the string
mentions exactly the ticked ones”, and returns 34 cards for Dominate alone, where
this plan returns the Dominate `mono` cards and the choice cards that offer
Dominate.

Example engraved in the case table of `filterCards`, *S* = {Dominate,
Obfuscate}:

- OR: the Dominate and Obfuscate `mono` cards, and any choice or combo card
  that mentions one of the two, *The World's a Canvas* included;
- AND: only the combo cards that require Dominate and Obfuscate (their
  number is noted at A1; it may be zero). *The World's a Canvas*
  (`choice` Dominate, Obfuscate, Vicissitude) is not in it, whereas VDB
  returns it;
- NOT: any card that mentions neither, cards with no
  discipline included;
- ONLY: the Dominate and Obfuscate `mono` cards, the choice cards that
  offer one of the two (*The World's a Canvas* included, playable with
  Dominate), and the combo cards all of whose disciplines are among the two;
- not required: the cards with no discipline requirement.

Level makes no sense in the library (no superior link out of 1218).

#### VDB defects not reproduced

An invalid regex that matches everything; the text search
sensitive to accents; the exclusion of group “Any” cards.

### P2. Translated names: decided on 2026-11-03

Decision: yes, the FR and ES names only, not the texts. Measured cost:
130 KB raw, 14 KB compressed, one more SQL query per page. The local
search will find “Majesté” where `GET /cartes?q=majeste` will find nothing,
`q` remaining limited to the English name (P5); this is written in the description of
`listCards` and will be in `docs/lots/07b-chercher/decisions.md`.

### P3. Search in the text: decided on 2026-11-03

Decision: yes, on the English text, in the main field (name and text,
decided on 2026-11-03 after A1) and in the text rows of P1. Limit to
write in the help: the discipline icons of the text (`[pot]`, `[POT]`) are
folded in the same way, and a short word such as “pre” finds all the
cards with a Presence icon.

### P4. Status: decided on 2026-11-03

Decision: “owned” with three states (owned, not owned, either),
a card counting as owned as soon as one of its entries has at least one
copy; “deck” with three states (either, in this deck, not in this
deck), one live deck at a time. Both read the local projection.
“Available” is left to the Inventories lot.

### P5. Server-side filters: decided on 2026-11-03

Decision: no. Without them, the rules written twice are limited to the
legality of a card (A5); the sect and the requirements are computed only
once, on the server side, at import or at read (A3), and the client merely
compares them. `GET /cartes` keeps `q`, `category` and `clan_id`, and
`search-parity.spec.ts` checks that the mirror and the API return the same
identifiers for these two filters.

### P6. Design handoff: decided on 2026-11-03

Decision: yes, a short handoff limited to the Search screen. The brief to Claude
Design (D0) will ask for: the result row and its thumbnail, the display in
batches, the filter column on desktop and the filter sheet on mobile
(dense: text rows, three-state discipline grid, OR pairs,
mode buttons), the “catalogue to update” state, the card view, the
add sheet as a segmented control, the size of the mobile picker image, the
place of “Add…” when the keyboard is open, and the label of the global
field.

#### Handoff received (2026-11-05)

Filed in `docs/design/`: `CHERCHER.md`, prototypes `Gurchon Hall
Chercher.dc.html` (mobile, screens 26 to 42) and `Gurchon Hall Chercher
Bureau.dc.html` (desktop, d17 to d21), `TopBar.dc.html` (global field, prop
`field`) and `TabBar.dc.html` (Search tab active) updated. `support.js`
and `nocturne/` of the bundle are identical to those of the repository, apart from
line endings, and were not copied again. The bundle did not contain the captures:
`1b-26` to `1b-42` and `d17` to `d21` were taken from the prototypes by
Playwright, in the format of the previous ones. No new token.

Reviewed against this plan: compliant in substance. No thumbnail in the rows
(P7), filters of P1 with their modes and the four help sentences, category
filters hidden under “All”, name then text grouping removed by a
chosen sort (P9), batches of 50, “catalogue to update” state reduced to the
name (P11), add sheet with three choices with the effect stated before sending
(P10), global field and `/` (P8), link from a deck and targeted deck banner
(P12), shortcuts without `A C D P S`. The handoff is authoritative for form; there remain
the following points, to be decided before or during D1c.

- Incomplete icon table. Oblivion (`obl`, `ø` / `Ø`, the spiral),
  Striga (`str`, `à` / `á`) and Maleficia (`mal`, `â` / `ã`) are missing from the
  handoff table, although the catalogue knows them; `ankha2.otf` contains them
  (`krcg-blogger.js` for Striga and Maleficia, font rendering for
  Oblivion). Obfuscate is indeed `o` / `O`: the icon is a square (inferior)
  or a diamond (superior) with no motif, checked by the user, and not a
  missing glyph. The table is re-read on the font at D1c, by a page
  rendering each code.
- Self-hosted fonts. They cannot be loaded from krcg
  offline: copied into `frontend/`, added to the precache (185 KB and
  336 KB as OTF, less as `woff2`). `ankha2.otf` declares the SIL OFL licence,
  with the Paradox Interactive notice; `vtes-clans.otf` only carries the
  Paradox notice, with no licence. To be recorded in `docs/lots/07b-chercher/decisions.md` at step F, with the
  vtescsv licence.
- Accessibility of the glyphs. An icon is a letter: without a label, a
  screen reader reads “p” for Potence. Each glyph has an accessible
  name (“Superior Potence”), and the cycling mode pill
  announces its current mode and the help sentence that goes with it.
- Desktop table. The “Deck” column only exists in the library
  table; the crypt needs it too when a deck is targeted. Sorting
  by header click is to be limited to the sorts of P9 (name, capacity, group,
  cost): type, clan, collection and deck are not planned sorts.
- **Expandable mobile card view** (33, 34). The “pull up” gesture must
  have an equivalent on a simple tap and on the keyboard (the handle or the prompt
  row as a button).
- **Confirmed row kept** (38). An added card stays in place
  until the next filter change, even if “not in this deck” should
  remove it: retained, so the added cards must be kept in page
  memory and reinjected into the filtering.
- **Entry from the desktop deckbuilder** (d21). P12 places the link in the
  detail of a deck; on desktop, this detail is the deckbuilder, and the handoff
  puts the link under the field of the picker. Same entry, retained.

### P7. Images: decided on 2026-11-03

Decision: online only, no precache or cache (4149 images, more
than 200 MB). A runtime cache would require `crossOrigin="anonymous"` on
the image, without which the response would be opaque and counted far above its
size in the quota; it remains an idea. The printing image is used when
speaking of a copy, the generic image otherwise. The per-printing image is read
on demand, online, by `GET /cartes/{id}`, kept in memory per card
for the session; `CardImage` falls back to the generic image (676 printings
without an image) before the pictogram, and gains a size for the mobile picker.

### P8. Desktop global field: decided on 2026-11-03

Decision: the field comes back in the top bar, labelled “Search for a card
(catalogue)”. Submitting opens Search with the text in the main field,
which searches the name and the text (decided on 2026-11-03, after A1); on
Search, it writes into the page's field. `/` focuses it from every
screen, the Collection included, except the deckbuilder. No sixth tab and no
chord. No temporary link to Search in the top bar before D3
(decided on 2026-11-03, after A1): until then, desktop only reaches Search
by the address `#/chercher`.

### P9. Sort: decided on 2026-11-03

Decision: folded name, then group and identifier, by default; capacity and
group for the crypt, cost for the library (ascending value, “X”
after the numbers, no cost last). Local sort, order difference with the
Collection accepted. Proposal to be validated at D1c, born from the main field on
name and text: under the default sort, matches by name come
before those by text alone (P1).

### P10. “Both”: decided on 2026-11-03

Decision, for *n* copies entered, the quantities being states and not
deltas:

- Deck: the deckbuilder's logic, shared by `useAddDeckCard` (D1a); the
  quantity sent is that of the line after adding;
- Collection: a `stock.upsert` at the projection quantity plus *n*;
- Both: a declared purchase, a single `deck_card.upsert` operation with
  `acquired_quantity = n`. If the line already plays the card as a proxy, the *n*
  copies replace proxies first, then are added beyond; the screen
  says so before sending.

### P11. Catalogue update: decided on 2026-11-03

Decision: an automatic re-read, once, when the details store is
empty or incomplete and one is online; otherwise the current button. The `ETag` is
moved to the ideas.

### P12. Search from a deck: decided on 2026-11-03

Decision: a link “Search for a card for this deck” in the detail of a
non-archived deck opens Search with this deck as target and the deck filter on “not
in this deck”; the target travels in the hash (`#/chercher?deck=<clé>`),
validated by the key shape of a deck, an unknown key being ignored.

### P13. Sect of crypt cards: decided on 2026-11-03

Decision: in this lot. The sect is derived from the text at import, as VDB
does: the first word of the text, or the second when the first is “Advanced”;
an *imbued* card receives the sect “Imbued”. The derivation is a pure
server-side function (`regles-vtes` skill), tested on a case table, and the import
fills the `sect` table and `card.sect_id`, which already exist: no migration
for the crypt sect. A card whose first word is not a known
sect is flagged in the import report, without failing the import.

The six *advanced* vampires whose merged text changes sect keep the
sect of their face (first word), as in VDB; they appear by name in
the case table with this expected value, so that the behaviour is fixed
and not endured. The [to be confirmed] point of §6 on sect is lifted at step F.

### P14. Persistent storage: decided on 2026-11-03

Decision: a call to `navigator.storage.persist()` at startup (step C1a),
with no screen, result noted in the README of the offline layer and checked by
hand at step F. Behaviour varies between browsers (Chrome grants
according to usage, including installation; Firefox may ask the user),
point [to be checked] at C1a.

### P15. Sect and title requirements of library cards: decided on 2026-11-03

Third ruling by the user. krcg v5 does not expose what a library
card requires of the vampire that plays it; VDB reads it from `vteslibmeta.csv`,
published in the official vtescsv repository, the source of the card texts. Decision:
this file enters the import as a second source, alongside krcg.

Consequences:

- the decision `docs/lots/00-02-socle/decisions.md` (decision 1) “krcg, single source” is amended; the amendment is
  recorded in `docs/lots/07b-chercher/decisions.md` at step F;
- pinned URL (`main` branch of the repository, like `v5` for krcg), sample
  file in the test fixtures, replayable import;
- join by VEKN identifier; an `Id` unknown to krcg, a
  crypt card, or a name that does not match are flagged in the import
  report, without failure;
- storing the requirement requires a migration (A3), whose form is for
  the architect to decide;
- reading the requirement follows VDB's rules: a required title implies its
  sect (prince, primogen, justicar, inner circle, imperator ⇒ camarilla;
  bishop, archbishop, priscus, cardinal, regent ⇒ sabbat; baron ⇒ anarch;
  magaji, kholo ⇒ laibon; 1 vote, 2 votes ⇒ independent; checked at A1, cf.
  “Delivered at step A1”); a card with no sect requirement matches “not
  required”;
- difference from VDB, decided on 2026-11-03 (after A1): bishop implies the Sabbat,
  where VDB puts it in the Camarilla;
- “non-anarch” reads “any sect except Anarch”, decided on 2026-11-03
  (after A1): a sect is necessary, the card matches neither “not
  required” nor Anarch, and matches each of the other sects. The form
  is for the architect to decide (in the orchestrator's opinion, required sects = vampire
  sects except Anarch);
- the values that are neither a sect nor a title (`non-sterile`, `Gehenna`,
  `capacity …`, `black hand`, `seraph`, `red list`…) are stored raw and
  not filtered in this lot; filtering them is moved to the ideas. Black Hand and
  Seraph, Sabbat traits, stay in these other values without implying the
  Sabbat (decided on 2026-11-03, after A1, handling deferred).

The vtescsv repository declares no licence: point noted, to be carried into `docs/lots/07b-chercher/decisions.md` with
the amendment. krcg, under the MIT licence, already derives from it.

## Design decisions

Proposed by the orchestrator, reviewed by the architect and the back end, adjusted
after A0. They can be reopened at the user's request.

### A1. Enriching `CardListItem`

The following move up from `CardRead` to `CardListItem`: `sect`, `title`, `path`,
`path_requirement`, `cost_type`, `cost_value`, `clan_requirement`,
`discipline_requirement`, `card_text`, `banned_on`, `legal_from`, `types`,
`discipline_links`, and the library requirement of P15 is added to it (form
at the architect's choice, A3). The following stay specific to the card sheet: `burn_option`,
`trifle`, `flavor_text`, `artist`, `printings`, `translations`. `CardSummary`
does not change.

`CardRead` keeps the same set of properties, types and obligations, apart from
the library requirement, which it gains by inheritance; the order of its
properties changes (Pydantic puts inherited fields first), in the
exported contract as in the response. The test compares the sets, the schema
of each property, and a JSON snapshot of a card sheet by content.

`list_cards` takes up the pattern of `get_card` (validation from the object, plus
the computed fields), preloads `types`, `discipline_links` and `sect` (without
which a page costs 401 queries instead of 5 or 6), and sorts the types by name
and the disciplines by abbreviation. `clan_requirement` remains a string joined
by `", "`, split by the client. `discipline_links` keeps its object
form: the compression of A2 makes the difference with a list of codes
negligible. Pure addition to the contract, new fields required on output (§7).

### A2. Response compression, pagination unchanged

Measurements by the back end and the architect on a copy of `vtes.db`, full read
in 21 pages of 200:

| Form | JSON | Compressed | Queries per page | Server-side duration |
| --- | --- | --- | --- | --- |
| current | 1.08 MB | 132 KB | 3 to 4 | 1.2 to 1.4 s |
| enriched (A1 before A0) | 3.28 MB | 440 KB | 5 to 6 | 1.6 to 2.0 s |
| enriched, translated names (A7) | 3.41 MB | 454 KB | 6 to 7 | 1.7 to 1.9 s |

The sect and the P15 requirements add little (one sect per crypt card,
about 380 requirements); B1 redoes the measurement. Compression is a delivery
of B1: `GZipMiddleware`, threshold of the order of 1000 bytes, on the whole
application, checking that it removes neither the CORS exposure of
`Retry-After` nor `Cache-Control: private, no-store`. No body carries a
secret (§7), hence no risk of the BREACH type. `limit` stays at 200.

### A3. A migration, for the library requirement

The first version of this plan had no migration. P15 requires one:
the requirement of a library card has no place in the schema. The
crypt sect, for its part, goes into `sect` and `card.sect_id`, which exist.

Question put to the architect for step A1, with three options:

1. a nullable text column `card.library_requirement`, a raw copy of
   `vteslibmeta.csv` (`"prince,justicar"`), read by the client. Minimal
   migration; but the rule “a title implies its sect” would be written in the
   client alone, with no pytest test or shared table;
2. the raw column, plus two link tables (`card_required_sect`,
   `card_required_title`) filled by the import. Queries and constraints
   possible on the database side; but two more tables (27), a heavier
   migration, and more preloading in `list_cards`, for filters
   that only run in the client (P5);
3. recommended: the raw column alone in the database, and a pure server-side
   function (`vtes_rules.py`) that reads it into three lists exposed in the contract
   (required sects, required titles, other values), on the model of
   `latest_card_set_id`, computed once by the server so as not to open a
   gap between online and offline. The rule is written once, is tested
   in pytest on a case table, and the client compares lists. One
   column, no table: the model stays at 25 tables.

In all three cases: twelfth revision, nullable, without data conversion
(the import fills it at replay), in the form of the recent revisions (outside batch
mode, upgrade rendered offline by `--sql`); downgrade with no guard, or which
empties the column, at the architect's choice. The import changes: derivation of the
sect (P13), reading of `vteslibmeta.csv` (P15), enriched report. The replay on
`backend/vtes.db` is done in B1 (section “Breakdown”).

### A4. Text folding is done on the client side

The client folds text, translated names and name variants with `foldText`, whose
parity with Python is guaranteed by the generated tables. Storing the folded
text or recomputing it at load is decided at C1b on a measurement; by
default, it is stored.

### A5. Legality of a card at a date: two booleans, two implementations

`card_legality(banned_on, legal_from, on)` returns two booleans, `banned`
(from `banned_on` on, that day included) and `not_yet_legal` (`legal_from`
strictly later than `on`), which are not mutually exclusive; the card is legal
when neither is true. *Playing for Keeps*, banned on 1995-11-01 and legal from
1996-01-14, is both at once between those dates. `banned_cards`,
`not_yet_legal_cards` and `/legalite` do not change their output. In Search,
each filter option reads its own boolean, and the result row
displays “banned” in preference.

The TypeScript twin, in `vtes/`, compares ISO `YYYY-MM-DD` strings,
never `Date`s. Both functions take the date as a parameter; only
the caller reads the clock (`todayUtc()`), at the UTC date like `_today()` on the
server side, which the filter help explains.

Shared table `backend/tests/fixtures/card_legality_cases.json`, with a
`description` field and expected values `{banned, not_yet_legal}`: the day before, the day and
the day after each date; absent dates; `banned_on` alone; `legal_from`
alone; `banned_on` before, equal to and after `legal_from`; *Playing for Keeps*.
Each test checks that the table contains at least one case per combination of
results. Since no card is “not yet legal” in the database, the end-to-end
tests go through synthetic cards or an injected date.

### A6. The filters are pure client functions

`filterCards(cards, criteria, context)` in `vtes/`, where `cards` is the
array already joined from the two stores and `context` carries what does not come from the
catalogue (cards owned, lines of the chosen deck, evaluation date). One
function per filter of P1, composed by a short function, without any `switch`
on the keys (which the CRAP analyser would count per `case`). The filters with
modes are themselves written as small functions: the four modes and “not
required” of the library disciplines (table of P1), the text
rows, the crypt OR pairs, the capacity rows, the vote
scale. The required sects and titles already arrive read by the server (A3,
option 3): the client does not rewrite the rule “a title implies its sect”.
The precomputed sets live in a separate object, built and invalidated
with the memory read.

### A7. Translated names

The list route returns a subclass of `CardListItem`, specific to it (name
at the architect's choice), which adds `translated_names`, a list of
`{language_code, name}`; `CardRead` does not inherit from it. The contract gains two
schemas. Language codes in uppercase.

### A8. Per-printing images outside the list contract

`GET /cartes/{id}` already serves `printings[].image_url`: no contract
change for the images. Rebuilding a printing URL from the generic
URL is ruled out (a third party's convention).

### A9. `/sync` unchanged

No new operation type, reference kind or journal column. The
quantities are states (P10).

### A10. Contract: what moves, what does not

49 operations on 29 paths, `API_ROUTE_PREFIXES` unchanged. `CardListItem`
is enriched (A1, A3), the order of the properties of `CardRead` changes, two schemas
appear (A7), and one or more depending on the form of the requirement (A3). The
description of `listCards` and the docstring of `CardListItem` are rewritten.
TS client regenerated; `fakeServer.ts` learns the new fields and a
pagination beyond 200 rows.

## Offline layer

### A details store in version 6

`cards` changes neither shape nor key. Version 6 adds a store
`cardDetails`, key `id`, with no `upgrade`, on the model of version 5
(constants `VTES_STORES_V5`, declared in version 6). It carries what the
filters ask for: sect, title, path, cost, split clan prerequisites,
requirement and disciplines with their level, types, required sects and titles,
text and folded text, legality dates, translated names and folded name
variants.

- No row is emptied: a phone that runs the new code for the
  first time offline keeps its catalogue, its picker and its labels.
- “Incomplete mirror” is read without a marker: `cardDetails` empty or shorter
  than `cards`. While it is so, Search keeps the main field, reduced to the
  English name for lack of text and translated names, and the category, and disables the other filters, legality included, with the message
  “catalogue to update, network required”. The legality filter never
  reads a card without details as legal.
- `refreshCatalog` writes both stores in a single transaction, after
  having read everything; an interrupted read touches neither of the two.
- Facing a server that does not return the new fields, `cards` is re-read
  as before, `cardDetails` is not written, the mirror stays incomplete.
- The upgrade plays in each account database and in the database from before
  Lot 6 when `legacy.ts` opens it, without touching the queue, `settled`, the
  mappings or the mirrors of play.
- To be checked at C1a: the opening by the old code of a database upgraded to
  version 6; result noted in the README.

This is the pattern that the README proposes to Barrin: a mirror that is enriched is
doubled by a details store with an identical key, added without migration.

The replay of the import at B1 changes the content of the served catalogue (sects,
requirements) without changing its shape: a device already up to date gets it by the
“Update the catalogue” button; a device whose `cardDetails` is
empty re-reads it on its own (P11).

### Catalogue re-read outside the 60 s sequence

`refresh({ catalog: true })` starts the catalogue re-read after the other
mirrors, with its own delay (of the order of 180 s, set at C1a), without
replaying it if a sync verdict arrives on the way. `CatalogProvider` triggers the
automatic re-read when the mirror is empty or incomplete (P11).

### Reading and filtering

The filter costs almost nothing (about 1 ms per pass over 4149 cards,
measured outside a browser). What costs: the deserialisation, the join, the
sets, the rendering. The joined catalogue is loaded once into memory and
filtered in memory, without a Dexie pass per keystroke. This cache lives in the
runtime, one per account database, re-read when `cards` or `cardDetails` change,
thrown away by `purge()` and at the closing of the database, in `vtes/`. Results
displayed in batches. On desktop, the search restarts at each change
after a short delay (VDB: 250 ms). The picker and the entry sheet of the
Collection can go through this read while keeping `limit: 20` and at least
two letters.

### Projections, weight, persistence

The status filters read the existing projection; the availability of the
add sheet comes from `useAvailableStock`. Measured weight: 1.5 to 2.5 MB per
account database, no quota stake. P14 handles eviction.

## Screens

The screens follow the handoff (P6); what follows is the functional intent
and the constraints of the code.

### Routes

`#/chercher`, with in the query of the hash the searched text (`q`) and the target
deck (`deck`), read on arrival; afterwards the page only writes to the address through
`history.replaceState`, with no history entry per keystroke. `parseHash` reads them
without confusing them with `action`. The card view opens in a sheet (mobile) or
in the detail column (desktop). The rule of `apiRoutes.ts` targets the
paths, not the hash; `#/chercher` is preferred to `#/cartes` so as not to
suggest that it is lifted. The page is added to the lazy loading
and to the warm-up of `App.tsx`, and `NavKey` and `navActive` learn it.

### Mobile

Search tab enabled (`nav-search`). At the top, the main field (name and
text, P1), then category chips and a “Filters” button that opens a sheet, with the
number of active filters. A result row: name (`cardLabel`), meta depending on
the category (clan, sect, capacity, disciplines; or type, cost, prerequisites),
mention “3 in collection”, legality mention. A tap opens the card view:
image (online), text, prerequisites and requirements, legality, printings,
copies owned by language and set, decks that play it, “Add…”.
States: catalogue absent, catalogue to update, no result,
offline.

### Desktop

Filters in a column on the left; results in the centre as a sortable table; card view on
the right. Page shortcuts: `F` focuses the filter column, `↑↓`
browse, `↵` opens the card view (with `ignoreTarget: isInteractiveTarget`), `N`
opens the add sheet. The single page keys never take `A`,
`C`, `D`, `P` or `S`.

### Keyboard: the global `/`

Only one `/` exists at a time. The global binding lives in `App`, with
`enabled: false` on the deckbuilder route, where `/` stays with the picker; it is
inert in a field and under an open sheet (target in a
`[role="dialog"]`); on Search, the page does not bind `/`, the global one focuses
its main field. A vitest test counts a single `onTrigger` per keystroke.

### Add sheet

Segmented control with three exclusive choices, according to P10. The deckbuilder's logic
is in `useAddDeckCard` (D1a); the computation of the operation is a pure
function, `buildAddOperation(choix, état)`, which reuses `computeAddedLine` (D1a)
and adds the proxy replacement specific to “both”. An archived deck
is not offered. Prefix `search-add-*`. Nothing waits for the network.

### Images and global field

`CardImage` gains a second source and a mobile size; the card sheet read
online is kept in memory per card, nothing is started offline. The global
field reappears in `TopBar`. The existing `data-testid`s do not
disappear; the new ones are those that E0 fixed (section “Deliveries”).

## Breakdown into ordered steps

| Step | Agent | Content | Depends on |
| --- | --- | --- | --- |
| A0 | orchestrator, user | P1 to P15 decided, brief updated, ideas filed (**done on 2026-11-03** | nothing |
| E0 | qa-tests | census of the `data-testid`s with its method, new identifiers for D1b) **done on 2026-11-03** | nothing |
| D1a | frontend-react | hook `useAddDeckCard`, overwrite defect confirmed and fixed, **done on 2026-11-03** | nothing |
| A1 | architecte-contrat, qa-tests | form of the requirement (A3) and twelfth revision; import: derivation of the sect (P13), reading of `vteslibmeta.csv` (P15), fixture, report; pure functions and case tables (sect, requirement, `card_legality`); enriched `CardListItem`, subclass for translated names; contract export, TS client: **done on 2026-11-03**, “non-anarch” fix in progress (clarification 2 after A1) | A0 |
| B1 | backend-fastapi | `list_cards` (pattern of `get_card`, preloading, sort), `GZipMiddleware`, tests; measurements; full trial of the migration and import replay on a **copy** of `backend/vtes.db` (check of `DATABASE_URL`, `upgrade head`, replay, row-by-row comparisons), procedure and results recorded; CRAP check. B1 does not touch `backend/vtes.db`, **done on 2026-11-05** | A1 |
| B1b | backend-fastapi, with the user's explicit go-ahead | go-live on `backend/vtes.db`: check of `DATABASE_URL`, dated backup, `upgrade head`, import replay, row-by-row comparisons with the backup, following the procedure tried at B1: **done on 2026-11-05** | B1, go-ahead |
| C1a | pwa-offline | `cardDetails` in version 6, `refreshCatalog` on two stores, incomplete mirror, re-read outside the 60 s and P11, old server, old code, `persist()` (P14), README; CRAP check: **done on 2026-11-05** | A1 |
| C1b | pwa-offline | TS legality, `filterCards` and its modes (A6), name variants, memory read in the runtime, hooks, measurement of `foldText`; CRAP check: **done on 2026-11-05** | A1 |
| E1 | qa-tests | synthetic catalogue factory, case table of `filterCards` with pwa-offline (discipline modes, text rows, votes, capacity, requirements), paginated fake server, skeleton of the upgrade test (**done on 2026-11-05** | A1 |
| D0 | orchestrator, user, Claude Design | design brief, then handoff of the Search screen) **done on 2026-11-05** (`CHERCHER.md`; open points in “Handoff received”, under P6) | A0 |
| D1b | frontend-react | route, tab, lazy loading and warm-up, page with the existing search by name, mobile and desktop: **done on 2026-11-03** | A0, E0 |
| D1c | frontend-react | filters of P1, sort, card view, mobile then desktop; CRAP check: **done on 2026-11-05** | C1a, C1b, D0, D1b |
| D2 | frontend-react | add sheet (P10, `buildAddOperation`); CRAP check: **done on 2026-11-05** | D1a, D1c |
| D3 | frontend-react | global field and `/`, `CardImage`, mobile picker image, on-demand read, entry from a deck (P12); CRAP check: **done on 2026-11-06** | D2 |
| E2 | qa-tests | search and filter e2e at both widths, Dexie 5 database scenario, extension of `search-parity.spec.ts`, `desktop-real-backend` of `deckbuilder.spec.ts` (not run at D1a): **done on 2026-11-06** | D1c |
| E3 | qa-tests | e2e of adding, `/`, images, P12; manual measurements; final count and closing check of the `data-testid`s: **done on 2026-11-06**, measurements taken on a throttled Chromium, the phone being left to F | D3 |
| F | orchestrator | CLAUDE.md (§5 or §6 sect, §6 revision and requirement, §7, `docs/lots/07b-chercher/decisions.md` with the amendment of `docs/lots/00-02-socle/decisions.md` (decision 1), the vtescsv licence and the D1a fix, `docs/roadmap.md`, fixture with ten cards), brief closed, manual check on a phone: **done on 2026-11-06**, phone included; `persist()` not recorded for lack of a secure context | E3, B1b |

Who does what. The architect carries in A1 everything that touches the model, the
import and the rules: migration, derivation of the sect, reading of
the requirement, `card_legality`, schemas. qa-tests writes the shared case
tables with them. The back end takes over in B1 the list service and the compression, and
tries the go-live on a copy of the database; it only migrates
`backend/vtes.db` in B1b, with the user's explicit go-ahead
(clarification 9 after A1). In the meantime, the tests and the e2e against the real back end
run on ephemeral databases and are not hindered, but the API refuses to
start against `backend/vtes.db` left at the eleventh revision
(`schema_check.py`): manual use of the application on the real database
waits for B1b. pwa-offline and the front end only read the contract.

B1, C1a, C1b and E1 proceed in parallel once the contract is exported at A1. D1b
depends only on A0 and E0 and can start right away. D0 is on the
critical path of D1c and D2 only.

## Deliveries

### Delivered at step E0 (2026-11-03)

Census of the `data-testid`s by a versioned script,
`frontend/scripts/testid-census.mjs`, with its mirror test
`frontend/tests/unit/testidCensus.test.ts` (8 tests). Three families are
counted separately: the `data-testid` literals (403 distinct, 480 mentions,
the figure comparable to the 193 of Lot 5c), the literals passed by a prop in
`…testId` (17), and the `${…}` templates (24 patterns, excluded from the totals and listed
as patterns). The expressions that relay a prop or set a literal in
a condition are not counted. Opening baseline:
`docs/qa-baselines/testids-lot-chercher-ouverture.txt` (444 lines).
`node scripts/testid-census.mjs --check <référence>` fails if an identifier has
gone, ignores additions, and serves as the closing check. No npm script
is added, a point left to be decided.

New identifiers for D1b, under the prefixes `search-*`, `search-add-*`,
`nav-search`, `topnav-search` and `topbar-search`. Nine are to be fixed from D1b:
`nav-search`, `topnav-search`, `topbar-search`, `search-page`,
`search-input`, `search-results`, `search-row`, `search-no-result`,
`search-empty-catalog`. Full list proposed: `search-clear`,
`search-count`, `search-category-all`, `-crypt`, `-library`,
`search-filters-open`, `-count`, `-sheet`, `-done`, `-reset`, `-column`,
`search-row-owned`, `search-row-legality`, `search-sort-*`,
`search-outdated`, `search-offline`, `search-loading`, `search-detail` (and
`-empty`, `-close`, `-sheet`, `-image`, `-printings`, `-owned`, `-decks`,
`-add`), `search-add-sheet`, `search-add-target-deck`, `-collection`, `-both`,
`search-add-deck`, `search-add-copies`, `search-add-card-set`,
`search-add-submit`, `search-add-error`, `search-add-feedback`. The filters of
P1 decided since will ask for more identifiers (text rows,
discipline grid, modes), fixed by qa-tests at the brief of D1c.

### Delivered at step D1a (2026-11-03)

The add logic was moved out of `AddDeckCardForm` into the hook
`useAddDeckCard(deck, card)` (`frontend/src/features/decks/useAddDeckCard.ts`),
which knows neither the picker nor Search; the form is reduced to
presentation, DOM and `data-testid`s unchanged.

Defect confirmed: `AddDeckCardForm` sent `quantity: copies`, with `copies`
starting again from 1. Adding one copy to an Élan vital FR line with two copies
and two proxies brought it back to 1/1 instead of 3/3, on mobile as on desktop
(same `submit`); “In the deck: N” was purely informative. The defect is
reproduced by a test in `tests/unit/ui/decks.test.tsx`, which failed before the
fix, and fixed in the pure function `computeAddedLine`:
`quantity` = existing + copies; `proxyQuantity` = existing proxies +
(copies − owned); `acquiredQuantity` = min(owned, max(0, existing
real + owned − available)), the available being counted outside this
deck. Without an existing line, nothing changes. Replacing proxies
first (P10) remains specific to “both” (D2). New local refusal if the line
would exceed 2³¹ − 1 (“The deck cannot hold that many copies of
this card.”).

No change to the contract, the backend or `offline/core`. Files:
`src/features/decks/useAddDeckCard.ts` (new), `AddDeckCardForm.tsx`,
`tests/unit/addDeckCardLine.test.ts` (new, 4 tests),
`tests/unit/ui/decks.test.tsx` (2 more tests). Vitest: 766 tests on 51
files (752 on 49 before the lot, plus 8 at E0 and 6 at D1a), lint and `tsc`
clean, CRAP without regression (`AddDeckCardForm` at 23). The acquisition e2e
and `lot5c-symetrie` are green in `real-backend`; `deckbuilder.spec.ts` in
`desktop-real-backend` was not run and is at E2. Fix to be recorded
in `docs/lots/07b-chercher/decisions.md` at step F.

### Delivered at step D1b (2026-11-03)

Client route `#/chercher`, which reads `q` and a `deck` of valid shape (the deck
is kept in the address without being used, P12 being for D3); the searched
text is rewritten by `history.replaceState` (`replaceSearchQuery`), with no
history entry. Page `features/search/SearchPage.tsx`, loaded on
demand and warmed up in `App.tsx`; the Search tab of the tab bar is
active (`nav-search`). The page reuses `useLocalCardSearch` (threshold of 2
letters, cap of 200 results, counter) and renders one row per card: name,
category, clan, capacity and copies in collection; states catalogue absent
(`CatalogPanel compact`, field disabled) and no result.

No entry in the desktop top bar (P8): the page opens there by its
address until the global field of D3. Identifiers set: `nav-search`,
`search-page`, `search-input`, `search-count`, `search-results`, `search-row`,
`search-no-result`, `search-empty-catalog`; `topnav-search` and `topbar-search`
are left to D3. 7 vitest tests (773 on 52 files), 2 e2e against the real back end
(`e2e-real/chercher-d1b.spec.ts` at 390 px, `e2e-desktop-real/chercher-d1b.spec.ts`
at 1440 px: search by name, offline reload), lint and `tsc` clean,
CRAP without regression, no identifier gone at the census.

### Delivered at step A1 (2026-11-03)

Form of the library requirement (A3): option 3. A raw column
`card.library_requirement`, a copy of `vteslibmeta.csv`, read by
`vtes_rules.library_requirement` into required sects (those a title implies
included), specific titles, titled, untitled and other values, exposed in the
contract (`required_sects`, `required_titles`, `requires_titled`,
`requires_non_titled`, `other_requirements`). An exclusion (“non-anarch”)
stays in the other values: it does not match the Anarch filter, and the
card matches “not required”. The title ⇒ sect table is VDB's, except
“bishop”, which VDB puts in the Camarilla and which here is a Sabbat title
(no line of the file requires it). “Titled (specific)” is deduced from
`required_titles` being non-empty.

Twelfth revision, `8ab23342a26f`: nullable `ADD COLUMN`, without recreating `card`
(targeted by six foreign keys) or converting data, rendered offline in
both directions. Its downgrade removes the column with no guard, the requirement being the
copy of a public source that a replay of the import restores. Still 25
tables. Checked on a throwaway database; `backend/vtes.db` was not touched
(go-live at B1).

Import: the sect of vampires is derived from the text (`vtes_rules.crypt_sect`)
and stored in `sect` and `card.sect_id`; an unknown first word is flagged
(`unknown_sect_cards`), never guessed, and the report gives the count per sect.
The six *advanced* whose merged text changes sect (Count Germaine,
Dominique, Jeremy MacNeil, Tariq, Valerius Maior, Yazid Tamari) keep the
sect of their face. `vteslibmeta.csv` is the second source: URL pinned on
`main`, header checked before any write, join by VEKN identifier.
An unknown identifier, a crypt card, a divergent name or a duplicate
are flagged in the report and in `--json` without failure; the divergent name is
applied anyway. The trailing article of vtescsv (“Embrace, The ”) is not a
discrepancy (18 cards). The file is optional with `--from-dir`: without it, the
requirements in the database do not move. krcg fixture unchanged at ten cards,
CSV sample separate (`vteslibmeta_sample.csv`).

Pure functions and case tables: `card_legality(banned_on, legal_from, on)`
returns two booleans and serves as the basis of `banned_cards` and `not_yet_legal_cards`,
whose outputs do not change. Tables `card_legality_cases.json` (23 cases,
shared with C1b, *Playing for Keeps* at seven dates), `crypt_sect_cases.json`
(23) and `library_requirement_cases.json` (40), these last two read by
pytest alone.

Contract: enriched `CardListItem` (A1, A3); `GET /cartes` returns
`CardSearchItem`, which inherits from it and adds `translated_names`
(`CardTranslatedName`, all known translations, FR and ES today).
`CardRead` gains the requirement and nothing else. `CardListItem` no longer appears
as a schema in the exported contract: the front end will read `CardSearchItem`. Still 49
operations on 29 paths; new test `test_contract_card_search.py` by
property sets; TS client regenerated. `list_cards` already fills the
new shape with the common assembler of `get_card` and its preloads
(a response without them would have been wrong or N+1); the order of types and
disciplines, the query count, compression, measurements and
go-live on `vtes.db` are left to B1.

Figures: pytest 2446 tests and 2 `xfail` (2276 at opening), 711 s under
coverage; ruff clean; back CRAP without regression (`library_requirement` at
10, 100% covered); vitest 773 tests and `tsc` clean. Observations: krcg counts
4212 cards on 2026-11-03, 63 more than in the database, of which 1822 crypt (B1
will expect 1822 sects, not 1785); no combo card requires Dominate and
Obfuscate, so that the AND mode of the P1 example returns no real
card. Open points: vtescsv declares no licence (`docs/lots/07b-chercher/decisions.md` at F); Black
Hand and Seraph stay in the other values without implying the Sabbat, as
in VDB; “city title” and “inquisitor” stay raw; the `SKILL.md` of
`regles-vtes` is to be completed with the three new functions at F.

**Fixed after review by the user (2026-11-03).** A sect exclusion
of `vteslibmeta.csv` (“non-anarch”) means “any vampire sect except
that one”. `required_sects` keeps its “one of” semantics: “non-anarch”
gives there Camarilla, Sabbat, Laibon and Independent, without Imbued since these
cards target a vampire. The card therefore no longer matches “sect not required”,
nor Anarch, but each of the four other sects. Combined with a sect
required or implied by a title, the exclusion restricts it (“non-anarch,prince”
gives the Camarilla) instead of widening it; a test crosses it for the fifteen
titles. Exclusions leave `other_requirements`; the raw value stays
in `library_requirement`. The contract keeps its shape, only two descriptions
change (contract re-exported, TS client regenerated). Bishop remains a Sabbat
title, against VDB. Black Hand and Seraph stay raw and do not imply the
Sabbat, their handling being deferred (ideas). The table
`library_requirement_cases.json` pins these readings (49 cases). pytest counts 2474
tests and 2 `xfail`, ruff is clean, and the back CRAP check is without
regression (331 functions, worst score 21).

### Delivered at step B1 (2026-11-05)

List service. The common assembler of `list_cards` and `get_card` orders the
types by name and the disciplines by abbreviation (then by identifier), so
that the list and the card sheet return the same order from one call to the next;
before, it depended on SQLite's query plan. The order test fails
without the sort. A page costs the same number of queries for one card as for
ten (six on the fixture); on the copy of the real database, six or seven per page
of 200, the seventh coming from SQLAlchemy splitting a `selectin` beyond
500 keys when the printings of the page exceed that number. The contract does not
change (`export_openapi.py --check` up to date).

Compression. Starlette's `GZipMiddleware`, threshold of 1000 bytes, level 6.
It is added **first**, hence closest to the routes, and not
last on top of CORS: the two layers written as
`BaseHTTPMiddleware` (slowapi and the origin check of Lot 6) relay the
body as a stream, and a compression placed above them took every
response for a stream, compressed `/health` under the threshold and lost the
`Content-Length`. The short-response test showed it. Level 6 rather than
Starlette's 9: on the full read, 501 KB against 496, for a compression
time of 121 to 132 ms against 186 to 205 ms over the 22 pages.
`test_compression.py` checks the compression of a catalogue page, a
short response in clear, the CORS headers and the exposure of `Retry-After`
on a compressed response as on a 429, and `Cache-Control: private,
no-store` on a compressed authenticated response (`GET /stock`, twenty
entries).

Card sheet snapshot. `test_card_sheet_snapshot.py` compares by content three
card sheets of the fixture (Aidan Lyle, 419 Operation, Tyranny) with
`fixtures/card_sheet_snapshot.json`, technical identifiers removed,
printings, occurrences and translations sorted (their order is not defined),
types and disciplines in their order. It is regenerated by
`uv run python -m tests.test_card_sheet_snapshot`. The same sheets produced
by the code from before A1 (`00336ec`, in a throwaway worktree) only differ
by what was intended: the derived sect, the six requirement fields and
the order of the disciplines.

Measurements, on the migrated and reimported copy, full read by
`TestClient` in pages of 200 (two passes):

| Measurement | Value |
| --- | --- |
| Pages, cards | 22, 4212 |
| JSON | 4.32 MB |
| Transmitted, gzip level 6 | 501 KB |
| gzip level 9 | 496 KB |
| Queries per page | 6 to 7 |
| Duration per page, median | 185 to 200 ms |
| Total duration | 4.6 to 5.5 s |
| Of which service alone (queries and assembly) | 3.0 s, that is 135 ms per page |
| Of which JSON serialisation | 0.1 s |

The JSON exceeds the estimate of A2 (3.41 MB): 63 more cards, the sect and
the six requirement fields. The durations do not compare with those of A2,
measured differently; the profile of a page puts the time in the loading of the
objects by the ORM, not in the sort or in Pydantic. The full read
only happens at the first load and at each catalogue update.

Go-live trial, on a copy. A versioned tool,
`backend/scripts/compare_db.py`, makes the copy and the comparisons, so that
B1b replays the same procedure: `backup` copies through SQLite's backup API,
source opened read-only, never overwriting a file; `snapshot`
records read-only all the rows of all the tables, the revision,
`integrity_check` and `foreign_key_check`; `diff` compares two snapshots by primary
key, fails on a discrepancy in a table declared untouchable (`--same`),
on a row gone from any table and on an unhealthy database, and
compares by content the tables that the import rewrites in bulk (`--by-content`).
Eight tests (`test_compare_db_script.py`). The trial was done twice on
2026-11-05, the second time with the tool, on a fresh copy; same results.

Procedure, from `backend/`, to be taken up as is in B1b:

1. `DATABASE_URL` empty (checked: the command then targets `backend/vtes.db`),
   API stopped.
2. `uv run python scripts/compare_db.py backup vtes.db <copie>`; in B1b, the
   copy is the dated backup (`vtes.db.pre-lot-chercher-<date>.bak`).
3. `snapshot` of the database before migration.
4. `upgrade head`: in B1, `DATABASE_URL` targets the copy; in B1b, it is empty
   and targets `vtes.db`.
5. `snapshot`, then `diff` before/after with `--same` on the thirteen private
   or reference tables not imported: `user_account`, `auth_session`,
   `language`, `card_copy`, `deck`, `deck_card`, `deleted_deck_card`,
   `sync_operation`, `player`, `venue`, `tournament`, `game`,
   `participation`.
6. `uv run python scripts/import_catalog.py --json`, report kept.
7. `snapshot`, then `diff` before/after with the same `--same` and
   `--by-content card_printing_occurrence`.
8. Second replay of the import, `snapshot`, and `diff` between the two replays: nothing
   must move.

Results of the trial. Starting database at `e2a7819dd4a2`, matching the known
state: 28 stock entries, one deck and its 20 lines, 66 operations in the
journal, two games, three participations, one tournament, two players, two
venues, five sessions. The migration runs in under two seconds and only touches
`card`, with the new column. After the import, the thirteen protected
tables are identical row by row, `integrity_check` is `ok` and
`foreign_key_check` is empty. Catalogue: no card, set, product,
printing, clan, discipline or type gone, no natural key changed,
so all identifiers kept; 63 new cards (37 crypt, 26
library, identifiers 4150 to 4212), 2 products, 121 printings and
their occurrences, 135 discipline links, 63 type links; the six sects
created; the 1822 crypt cards have a sect (Anarch 109, Camarilla 625,
Imbued 20, Independent 379, Laibon 83, Sabbat 606), none is flagged;
382 library cards have a requirement (379 among the cards already in the
database); no discrepancy with vtescsv in the report. On the 4149 cards already in the database,
42 rules texts and one flavour text change: they are corrections
published by krcg since the last import (2026-09-29), not spaces. The
stock entries and the deck lines all point to an existing
printing. The second replay changes nothing. `backend/vtes.db` was not
touched: same SHA-256 fingerprint before and after the trial.

Consequence for C1a: the replay changes the content of 42 texts in addition to the
sects and requirements, which the “Update the catalogue” button or the
re-read of P11 bring back without any particular handling.

Figures: pytest 2491 tests and 2 `xfail` (2474 after A1; 2483 in 887 s
under coverage, plus the 8 of `compare_db.py` run separately); ruff clean;
contract unchanged; back CRAP without regression (332 functions, none above
30, worst score 21; `compare_db.py` is outside the measure, which only covers
`app`). On the browser side, against the compressed real back end: the two D1b Search
e2e, `idempotence.spec.ts` (simulated and real 503, `Retry-After`
exposed over CORS) and `club-sans-reseau.spec.ts`, 8 tests green. The user's
go-ahead for B1b is to be requested now.

### Delivered at step B1b (2026-11-05)

Go-ahead from the user given on 2026-11-05 (“yes for b1b”). Procedure
of B1 followed as is, from `backend/`, with `compare_db.py`; snapshots
kept outside the repository.

1. `DATABASE_URL` empty, target checked (`database_url()` returns
   `backend/vtes.db`), no API running. Database at `e2a7819dd4a2`,
   head of the scripts at `8ab23342a26f`.
2. Backup `backend/vtes.db.pre-lot-chercher-20261105.bak`, through SQLite's backup
   API. Its fingerprint differs from the database (pages rewritten),
   but its snapshot is identical row by row to that of the database.
3. Before snapshot: 28 stock entries, one deck and its 20 lines, 66
   operations in the journal, two games, three participations, one tournament,
   two players, two venues, five sessions, one account; `integrity_check` at
   `ok`, `foreign_key_check` empty. It is the known state.
4. `upgrade head`: `e2a7819dd4a2` to `8ab23342a26f`, only `card` changes, with
   the column `library_requirement`. The thirteen protected tables are
   identical row by row.
5. `import_catalog.py --json`: 4212 cards, of which 63 created; 115 products;
   sects Anarch 109, Camarilla 625, Imbued 20, Independent 379, Laibon 83,
   Sabbat 606 (1822, no crypt card without a sect, none flagged); 382
   library requirements; no discrepancy with vtescsv, no placeholder
   set. Report kept in
   `backend/vtes.db.lot-chercher-import-20261105.json.bak` (name ignored by
   git, like the backups).
6. Comparison with the before snapshot (`--same` on the thirteen tables,
   `--by-content card_printing_occurrence`): thirteen tables identical, no
   row gone; 63 cards, 2 products, 121 printings and their
   occurrences, 135 discipline links, 63 type links and the six sects in
   addition; on the existing cards, 42 rules texts and one flavour
   text corrected by krcg, and the sect of the 1785 crypt cards. The
   same figures as in the trial on a copy.
7. Second replay: nothing changes, occurrences included (compared by
   content).

Checks afterwards, read-only: all stock entries and
all deck lines point to an existing printing; the API starts
against the database (the revision check passes) and `GET /cartes` returns sect and
requirements, compressed. The application is usable by hand again on the
real database. The header of CLAUDE.md (revision of `backend/vtes.db`, list of
backups) is updated at step F, with the rest.

### Delivered at steps C1a, C1b and E1 (2026-11-05)

The three steps were done together: E1 provides the synthetic catalogue
that C1a and C1b need for their tests, and the case table of
`filterCards` is written with the function. No contract or
back end change.

**C1a, the enriched mirror.** Version 6 of the database (60 for IndexedDB) adds
the store `cardDetails` (`VTES_STORES_V5`), key `id`, with no index or
`upgrade`. A row (`CardDetailRow`) carries sect, title, path, cost,
split clan and path prerequisites, requirement and disciplines (code in
lowercase, name, level), types, raw requirement and its reading by the server
(`requiredSects`, `requiredTitles`, `requiresTitled`, `requiresNonTitled`,
`otherRequirements`), text and folded text, legality dates, translated names
and folded translated names. `cards` does not change.

`refreshCatalog` reads all the pages, then replaces both stores in a
single transaction; an interrupted read touches neither of the two. A
server from before the lot is recognised by the absence of the lists that the contract always
returns: `cards` is re-read as before and `cardDetails` left as is, neither
written nor emptied. `readCatalogState` says the mirror is complete when `cardDetails`
covers `cards`. `CatalogProvider` restarts the read once, online, when
the catalogue is empty or incomplete (P11), without looping if the server still does not
return the details; `CatalogState` gains `detailsComplete`, which D1c
will read.

The catalogue is now read after the other mirrors, outside their 60 s
delay, under its own (`catalogTimeoutMs`, 180 s), and is not replayed when a
sync verdict arrives during its read. A failure of the catalogue alone leaves
the other mirrors up to date.

P14: `requestPersistentStorage()`, generic (`offline/core/storage.ts`), is
called at startup in `main.tsx`, never throws and writes its result to the
console. The result on the phone remains to be recorded at step F.

Finding requested by the plan: under Dexie 4.4, the Lot 7 code opens a database already
upgraded to version 6, at the installed version, without `VersionError`, and reads its
stores from it; `cardDetails` remains intact. Recorded in the README of the offline
layer, with the details store pattern proposed to Barrin.

**C1b, the search.** `cardLegality(bannedOn, legalFrom, on)` and `todayUtc()`
(`vtes/cardLegality.ts`) read the table shared with pytest
(`card_legality_cases.json`, 23 cases). `vtes/cardSearch.ts` carries the index
(`buildSearchCatalog`: name without punctuation, initials, disciplines by code,
types with “Reflex”, title votes), the criteria (`SearchCriteria`, with
`crypt` and `library`), one function per filter of P1, `filterCards`,
`sortCards` and `nameMatchesFirst`. No function has a `switch`: the modes
are tables of small functions. `vtes/catalogMemory.ts` keeps the
catalogue joined and indexed in memory, one per runtime, re-read by `liveQuery`
when `cards` or `cardDetails` change, thrown away by `dispose()` and `purge()`.
Hooks: `useSearchCatalog`, `useCardSearchStatus` (cards owned and cards
of the chosen deck, read in the projection, queue included) and `useCardSearch`,
whose computation is moved into a pure function (`runCardSearch`).

Choices made while writing, to be reviewed at D1c:

- a filter specific to a category discards the other: a library card
  matches no crypt filter, even under the “all” category;
- a card without details matches no filter that needs them, legality
  included; the main field only searches it by its English name;
  category, set, group, capacity and status remain usable;
- variant without punctuation: only the card's name loses its punctuation, not
  the input, otherwise “[obf]” found any name containing “obf”; the
  initials are compared for equality (“tb” finds “Theo Bell”, not every name
  whose initials start with “tb”);
- the “The X” finds “X, The” variant is not taken up: the development
  database has no name in “X, The” (read-only observation on
  2026-11-05; 123 names start with “The”), the substring is enough;
- required title in the library: the specific titles, plus three values,
  “titled” (`requires_titled`), “a specific title, whichever it is”
  (`required_titles` non-empty, VDB's “Titled (specific)”) and “untitled”;
- sort: folded name, group, identifier by default; capacity, group (“Any”
  last) and cost (“X” after the numbers, no cost last) with the
  name as tie-breaker, in both directions. The proposal of P1,
  matches by name first, is written (`nameMatchesFirst`, option
  of `useCardSearch`) and remains to be validated at D1c.

The picker and the entry sheet of the Collection keep `searchCards`: making
them go through the memory read is allowed by the plan, not required, and
belongs to D1c or D3 if there is a gain.

Measurement of `foldText` (A4) on 4149 synthetic cards, under vitest and jsdom:
1.7 ms to fold all the texts, 10.9 ms to build the index. The folded
text stays stored, which keeps a single writing of the folding, at the read of the
server.

**E1, the test bench.** `tests/unit/offline/fixtures/syntheticCatalog.ts`
builds cards in the shape of the contract (`CardSearchItem`), with
neutral default values: `searchItem`, `crypt`, `library`, `mirrorRows`
(the rows `refreshCatalog` would write), `legacyListItem` (the shape of an
old server) and `bulkCatalog` (4149 volume cards). The case table
(`fixtures/searchCases.ts`) has 32 cards and 80 cases, including the table of P1
with *S* = {Dominate, Obfuscate} and *The World's a Canvas*, the OR pairs, the
virtues, the “Any” group, capacity in NOT, the vote scale,
“non-anarch”, the “X” cost, the text rows, the name variants and
*Playing for Keeps* at an injected date; the test checks that each case has at
least one positive and one negative card. The fake server serves
`state.catalog` in the contract shape, page by page beyond 200 cards,
or in the shape from before the lot (`legacyCatalog`). The upgrade test did not
stay a skeleton: `vtesDbV6.test.ts` covers the upgrade without loss, the database
from before Lot 6 opened by adoption, the double opening and the old code.
The back end's krcg fixture was not extended (default decision of E1).

Files. New: `src/offline/vtes/cardLegality.ts`, `cardSearch.ts`,
`catalogMemory.ts`, `src/offline/core/storage.ts`; six test files
(`vtesDbV6`, `vtesCatalogRefresh`, `storage`, `vtesCardLegality`,
`vtesCardSearch`, `vtesCatalogMemory`) and two fixtures. Modified: `db.ts`,
`refresh.ts`, `reads.ts`, `runtime.ts`, `hooks.ts`, both barrels,
`CatalogProvider.tsx`, `catalogContext.ts`, `main.tsx`, the README of the offline
layer, `fakeServer.ts`, `stock.test.tsx` (four P11 cases), `vtesDbV5` and
`vtesDbUpgrade` (expected version 6, `versionchange` tried at version 7),
and `e2e-real/offline-db-schema.spec.ts` (version 60, store `cardDetails`).

Figures: vitest 923 tests on 58 files (773 on 52 after D1b), under
coverage; lint and `tsc` clean; front CRAP 1731 functions, none
above 30, without regression, baselines still empty. Playwright against
the real back end, on a rebuilt `dist-real`: `offline-db-schema`,
`chercher-d1b`, `search-parity`, `club-sans-reseau`, `printings`, `acquisition`
at 390 px, and `chercher-d1b`, `club-sans-reseau`, `deckbuilder` at 1440 px,
11 tests green. `deckbuilder.spec.ts` in `desktop-real-backend`, which D1a
had not run, therefore passes. Full suite (`npm run test:e2e`): 61 tests,
60 green on the first pass; the last one, `rejections.spec.ts` (deck archived
in the meantime), still expected that “Add 2” on a line at 1 gives 2,
the old overwrite that D1a fixed, and D1a had not run it. Expectation
raised to 3 with a comment; the file passes green again (4 tests).

### Delivered at step D1c (2026-11-05)

The Search page of D1b becomes the screen of the handoff, mobile then desktop:
filters of P1, sort of P9, card view of a card. A single source of state
(`useSearchPage`) for two layouts chosen by width
(`SearchMobile`, `SearchDesktop`); the translation of the state into criteria of
`filterCards`, the summaries, the counter, the reset and the sorts are
pure functions (`searchModel.ts`). No contract or back end
change.

**Icons.** The two krcg fonts are copied into
`frontend/src/assets/fonts/` (`ankha2.otf`, 185 KB; `vtes-clans.otf`,
336 KB) and precached (`otf` added to the `globPatterns` of `vite.config.ts`),
without conversion to `woff2` for lack of an installed tool. The handoff table was
re-read on the fonts by a page rendering each code: Oblivion
(`ø` / `Ø`), Striga (`à` / `á`) and Maleficia (`â` / `ã`) are there and go
into `glyphs.ts`, with Flight and the seven virtues (a single glyph). Hecata has
no known glyph in `vtes-clans.otf`: it is displayed without an icon rather
than with a guessed icon. Each glyph carries `role="img"` and an accessible
name (“Superior Potence”, “Defense” for a virtue), including
in the card text, where `[pot]`, `[POT]`, `[MERGED]`, `[FLIGHT]`, the types
and `[N CONVICTION]` become icons. The licences remain to be recorded
in `docs/lots/07b-chercher/decisions.md` at step F.

**Filters.** All those of P1, as shared editors: full-screen sheet on
mobile (list, then one screen per filter), column on the left on desktop (rows
that unfold, discipline grids open straight away). Cycling mode
pill, with its dots and its help sentence; the four sentences of the
handoff for the library disciplines, a generic sentence elsewhere.
The offered values (disciplines, virtues, clans, creeds and paths, types,
titles) are read from the catalogue in memory (`searchOptions.ts`); the
closed lists of P1 (sects, crypt titles, votes) keep their order.
Choices made while writing:

- under “All”, the crypt and library filters are hidden and
  do not apply; they stay in the state, so that returning to their
  category brings them back;
- an emptied filter keeps its mode: choosing NOT before the first value is not
  lost, and the filter stays inactive while it is empty;
- changes apply at once, without a draft; “Show N
  results” closes the sheet, “Clear” empties the open filter,
  “Reset” empties those of the chosen category and keeps the text, the
  category, the target deck and the sort;
- the “deck” filter offers all live decks, stored ones included (marked
  “stored”): filtering modifies nothing. The add sheet of D2 will discard
  archived decks;
- on an incomplete mirror, the “Filters” button (mobile) and the column
  (desktop, at 45%) are disabled, the search only covers the name, and
  the block “Searching the name only” offers the update, greyed out
  offline and hidden during the automatic re-read (P11).

**Sort and counter.** The proposal of P1 and P9, retained by the handoff, is
applied: under the default sort, cards found by their name come
before those found by their text, and the counter says “1 by name ·
1 by text”; a chosen sort removes this grouping. Mobile: a
`<select>` of the category's sorts. Desktop: click on the headers Name,
Cap., Grp and Cost only, the second click reversing the direction.

**Results.** Mobile: one row per card (name, meta with clan or
type glyph, disciplines, “3 in collection”, “in this deck ×2”, legality
only when the card is not legal, capacity or cost on the right). Desktop:
table with the columns of the handoff; the Deck column is added as soon as a deck is
targeted, for the crypt as for the library. Batches of 50 at both widths, on
scroll (`IntersectionObserver`) and with the “Show 50 more” button.

**Card view.** Mobile: half-sheet that the handle or the prompt row expand,
both of them buttons (`aria-expanded`), hence reachable by a simple tap
and by keyboard. Desktop: right-hand column always visible. Content: category
and group, name, facts (crypt: capacity, group, clan · sect · path, title,
disciplines; library: types, choice or combo disciplines,
requirement, cost), legality of the day, text with its icons, my copies by
language and set, decks that play it, printings. The image is the
generic one of the mirror; the per-printing image comes at D3. The flavour text
and the artist of the handoff are not in the mirror and are not displayed.

**Target deck.** The `deck` of the address targets a deck (banner “For the
deck”, filter “not in this deck”, P12). A key unknown to the local decks
is ignored without being erased, and only leaves the address once the decks
are read. `App.tsx` no longer remounts the page on a change of deck (the `key`
of D1b): `useRoute` re-reads the address at each render, and choosing or removing the
target deck remounted the page, losing the filters.

**Keyboard, desktop.** `F` focuses the filter column, `↑ ↓` browse the
table and update the card view, `↵` moves focus to the card view; none
takes `A C D P S`, and `↑ ↓ ↵` leave the hand to a focused control.
`N` and `/` come with D2 and D3.

**Offline layer.** Two read additions, with no schema change:
`CardSearchStatus` gains `ownedCounts` and `deckQuantities` (quantities per
card, collection and target deck); `readCardUsage` and `useCardUsage` give
the copies and the decks of a card for the card view.

New identifiers, under `search-*`: `search-meta`, `search-clear`,
`search-category-all`, `-crypt`, `-library`, `search-filters-open`, `-count`,
`-sheet`, `-done`, `-reset`, `-column`, `-to-crypt`, `-to-library`,
`search-filter-<clé>-open` (one per filter), `search-filter-back`,
`search-filter-clear`, the editors (`search-filter-crypt-disciplines`,
`-library-disciplines` and its `-mode` and `-none`, `-virtues`, `-crypt-clans`,
`-crypt-sects`, `-groups`, `-capacity-mode`, `-capacity-line`,
`-capacity-add`, `-crypt-titles`, `-votes`, `-types`, `-library-clans`,
`-library-sects`, `-library-titles`, `-bloodCost`, `-poolCost`,
`-card-sets`, `-legality`, `-owned`, `-deck`, `-deck-state`, `-pairs`),
`search-pair`, `search-pair-add`, `search-text-line`, `-input`, `-mode`,
`search-text-add`, `search-row-owned`, `search-row-legality`, `search-more`,
`search-sort`, `search-sort-<colonne>`, `search-outdated`,
`search-outdated-update`, `search-offline`, `search-loading`,
`search-no-result-clear`, `-reset`, `-all`, `search-deck-banner`,
`search-deck-clear`, `search-detail`, `-empty`, `-sheet`, `-expand`,
`-close`, `-image`, `-owned`, `-decks`, `-printings`. No identifier
gone at the census (444 in the baseline).

Files. New, in `src/features/search/`: `glyphs.ts`, `Glyph.tsx`,
`searchModel.ts`, `searchOptions.ts`, `searchFormat.ts`, `useSearchPage.ts`,
`useTranches.ts`, `FilterControls.tsx`, `FilterEditor.tsx`,
`FilterPanels.tsx`, `SearchResults.tsx`, `CardDetail.tsx`, `SearchParts.tsx`,
`SearchMobile.tsx`, `SearchDesktop.tsx`; `src/assets/fonts/`; two test
files (`tests/unit/features/search/searchModel.test.ts`, `glyphs.test.ts`).
Modified: `SearchPage.tsx` (rewritten), `App.tsx`, `index.css`,
`vite.config.ts`, `offline/vtes/reads.ts`, `hooks.ts`, `index.ts`,
`tests/unit/ui/search.test.tsx` (rewritten at both widths, on the synthetic
catalogue of E1).

Figures: vitest 956 tests on 60 files (923 on 58 before D1c), under
coverage; lint and `tsc` clean; front CRAP 2151 functions, none
above 30 (`LibraryFacts`, at 110 on the first pass for lack of a test,
split and covered), baselines still empty. Playwright against the real
back end, on a rebuilt `dist-real`: `chercher-d1b` at both widths,
`search-parity` and `offline-db-schema`, 5 tests green. The rendering was reviewed on
captures at 390 and 1440 px against the real back end.

### Delivered at step D2 (2026-11-05)

The add sheet of P10, from the card view of a card: “Add…” in the
mobile half-sheet, button “Add…” and key `N` in the card view column
on desktop, where the same sheet becomes the side panel and is confirmed
with `⌘↵`. No contract, back end or offline layer change: the
writes go through `saveDeckCard` and `saveStock`, hence through the queue.

The computation is a pure function, `buildAddOperation(choix, état, où)`
(`features/search/addOperation.ts`), which returns the operation, the effect stated before
sending, the detail of the quantities and the number of copies added, or the
reason for refusal:

- **Deck**: the deckbuilder's logic (`computeAddedLine`, D1a). “Of which
  owned” takes from the stock available for this deck, existing line deducted
  (`stockFreeFor`), and never acquires anything: purchase belongs to “Les
  deux”. The rest is a proxy. A deck that refuses proxies only takes
  what the stock covers, otherwise the refusal of the handoff (screen 37): “This deck
  does not allow proxies: 2 copies are missing from stock. Lower the
  copies to 6 or add them to the collection too (Both).”;
- **Collection**: `stock.upsert` at the projection quantity plus *n*,
  effect “You will have 6 in English (KoT)”;
- **Both**: a single `deck_card.upsert` with `acquired_quantity = n`;
  the *n* copies replace the line's proxies first, then are added
  to it (“2 copies replace 2 proxies · 1 is added to the deck”).
  The acquisition equals exactly the real copies that the write adds,
  the bound of `saveDeckCard` and of the server.

Choices made while writing:

- starting language and set: the best-stocked collection entry,
  otherwise the latest version of the card in French, like the deckbuilder;
- starting choice: “Deck” with a non-archived targeted deck, “Collection”
  otherwise; “Deck” and “Both” are disabled without an active deck, and
  archived decks are not offered;
- nothing is judged before decks, collection and available stock are read
  (otherwise “Choose a deck” was displayed for the duration of a read);
- quantities are set with the existing steppers (`Stepper`), whose numeric
  field stays typable.

Confirmation (screen 38, d19): the sheet closes, the row is tinted three
seconds with “+3 just now”, and stays in place until the next
filter change even when “not in this deck” should remove it
(`withHeld`, pure function of `searchModel.ts`). An `aria-live` region
announces the addition; the announcement waits for the panel to close, the rest of
the application being `inert` as long as it is open on desktop.

New identifiers: `search-detail-add`, `search-add-sheet`,
`search-add-target-deck`, `-collection`, `-both`, `search-add-deck`,
`search-add-copies`, `search-add-possessed`, `search-add-card-set`,
`search-add-effect`, `search-add-error`, `search-add-submit`,
`search-add-feedback`, `search-row-confirmed`.

Files. New: `src/features/search/addOperation.ts`, `AddSheet.tsx`,
`tests/unit/features/search/addOperation.test.ts`. Modified:
`searchModel.ts` (`withHeld`), `useSearchPage.ts`, `SearchResults.tsx`,
`SearchMobile.tsx`, `SearchDesktop.tsx`, `SearchParts.tsx`, `index.css`,
`tests/unit/ui/search.test.tsx` (five add scenarios at both widths).

Figures: vitest 972 tests on 61 files, under coverage; lint and `tsc`
clean; front CRAP 2211 functions, none above 30 (`AddSheet`, at
36 on the first pass from its complexity alone, split into a hook and three
subcomponents), baselines still empty. Playwright against the real back end,
on a rebuilt `dist-real`: `chercher-d1b` at both widths,
`search-parity`, `deckbuilder` in `desktop-real-backend`, 6 tests green, plus
a capture of the add sheet reviewed at 390 px. A timing test of C1a
(`vtesCatalogRefresh`, catalogue slower than the mirrors' delay) failed
once under the full suite, green in isolation; its delays were widened
(600 ms for the mirrors, 900 ms for the catalogue) without changing what it
checks.

### Delivered at step D3 (2026-11-06)

The entry points of Search and the images. No contract, back end
or offline layer change.

**Global field and `/` (P8).** The field comes back in the desktop top bar
(`GlobalSearchField`, loaded with the shell): “Search for a card
(catalogue)”, kbd `/` at rest and `↵` while typing. `↵` opens Search with the
text in the main field, then empties the global field. On Search, it does not
double the page's field: it becomes an underlined button “Search ·
on this page” that moves the focus there. Only one `/` at a time: the binding lives
in `App`, cut off on the deckbuilder route where `/` stays with the picker, inert
in a field (default behaviour of the hook) and as long as a sheet is
open; it focuses the page's field on Search, the global field
elsewhere (`focusSearch`). On mobile, the top bar is hidden and `/` has no
target outside Search.

**On-demand read (P7).** `useCardOnline` (`features/catalog/`) reads
`GET /cartes/{id}` online only, once per card and per session
(module cache, the catalogue being common to all accounts); offline,
nothing is started. It brings the per-printing images, and also the flavour
text and the artist, which the expanded card view now displays as a quote
when they exist (D1c did not have them, for lack of a mirror).

**Images.** `CardImage` gains a second source (`fallbackSrc`, the generic
image, tried after the printing image and before the pictogram),
a `picker` size (88 × 123) and an explained fallback (`explain`): “Image
unavailable offline” or “No image for this printing”. The screens
from before the lot do not pass `explain` and keep the pictogram alone. The
card view shows the generic image (it is about the card) with the explained
fallback. The deckbuilder picker shows the image of the chosen printing (it
is about a copy), then the generic one: on desktop in place of the generic
image of D1c, on mobile in the row of the chosen card (screen 41),
online only, a tap enlarging or shrinking it. Offline, the
mobile row stays as before. The component is separate
(`ChosenCardImage`), so as not to weigh down `AddDeckCardForm`.

**From a deck (P12).** “Search for a card for this deck” under the
composition of the mobile detail (screen 42), “Search for a card for this deck,
with filters” under the field of the desktop picker (d21); both lead to
`#/chercher?deck=<clé>`, hence to the banner and the “not in this deck” filter of
D1c. Absent from an archived deck (`SearchForDeckLink`).

**Fixed in passing.** The class `.filter-row` of the Search filters
took the name of a Collection class; it becomes `.filter-line`.
A survey of the lot's selectors against the rest of `index.css` finds
no other collision.

New identifiers: `topbar-search` (the field, or the button on
Search), `topnav-search` (its container), `search-from-deck`,
`search-detail-flavor`, `deck-card-form-image`.

Files. New: `src/features/search/GlobalSearchField.tsx`,
`globalSearch.ts`, `src/features/catalog/useCardOnline.ts`,
`ChosenCardImage.tsx`, `src/features/decks/SearchForDeckLink.tsx`. Modified:
`App.tsx`, `CardImage.tsx`, `AddDeckCardForm.tsx`, `DeckDetailPage.tsx`,
`CardDetail.tsx`, `SearchParts.tsx`, `FilterPanels.tsx`, `index.css`,
`tests/unit/components/CardImage.test.tsx` (three cases), `tests/unit/ui/harness.tsx`
(the bench serves `GET /cartes/{id}`), `tests/unit/ui/search.test.tsx` (six
scenarios at both widths).

Figures: vitest 981 tests on 61 files, under coverage; lint and `tsc`
clean; front CRAP 2235 functions, none above 30, baselines
still empty; no identifier gone at the census. Full Playwright
suite (`npm run test:e2e`, both builds included): 61 tests, 60 green on
the first pass. The last one, `lot5c-symetrie.spec.ts` in
`desktop-real-backend`, checked that the top bar no longer had a search
field, removed at Lot 5c for lack of a target; P8 restores it. The test keeps
its purpose (no inert field “Recherche”) and now checks that there is only
one field in the bar, “Search for a card (catalogue)”, and that it opens
Search with the text entered; the file passes green again (10 tests).

### Delivered at steps E2 and E3 (2026-11-06)

The Playwright scenarios of the lot, against the real back end, at both widths. No
change to the application: only tests and their harness.

**Harness.** The e2e template database now imports, beside the krcg
fixture, a two-line `vteslibmeta.csv` (419 Operation: `prince,justicar`;
Absolute Tyranny: `non-anarch,titled`), taken from the pytest sample without
its deliberate error lines. The filters “Required title” and “Required
sect” thus have something to bite on in the fixture, which the plan left
open (point 7 of the Playwright list). The Search gestures are gathered
in `tests/e2e-real/support/search.ts`: filter sheet and column, chips
by value, discipline grid, text rows, interception of the images of
`static.krcg.org` (`serveKrcgImages`, a one-pixel image, each address
noted), and `rebuildAsDexieV5`, described below.

**E2, search and filters.**

- `chercher-filtres.spec.ts`, at both widths: offline, superior Potence
  (two cards), Ventrue clan (one), text row “bleed”; the
  same row changed to “transfer” returns zero cards, which shows that the
  filters combine with AND (“transfer” is in the text of Tarbaby Jack,
  which the clan discards). The card view opens on Aaradhya, “Reset” returns
  the five crypt cards. The three filters each remove one card instead of
  the Tremere combination of the plan, which removed none: Aidan
  Lyle is the only Tremere of the fixture.
- On mobile, sect and requirements: sect Camarilla (Aidan Lyle), Sabbat (two
  cards); required title Prince (419 Operation); required sect Camarilla
  (419 Operation, whose title implies the sect, and Absolute Tyranny, through
  “non-anarch”); required sect Sabbat (Absolute Tyranny alone).
- Scenarios 3 and 4, Dexie 5 database: the account database is re-read, deleted,
  then recreated at version 50 with the same stores minus `cardDetails`, and an
  old catalogue (Tarbaby Jack removed). So that no connection of the
  application holds the database during the operation, the active account is
  forgotten for the duration of a reload: the sign-in wall opens no database.
  Opened offline, the database upgrades to version 6 without losing anything (nine cards,
  zero details); the Collection picker finds Awe; Search displays “Searching
  the name only”, disables the filter button on mobile and switches off
  the column on desktop; “intercept”, which is only in a text, finds
  nothing. On the network's return, the re-read starts on its own (P11): ten cards, ten
  details, filters active, Tarbaby Jack found again.
- `search-parity.spec.ts` gains two tests. The text and the translated names
  have no server equivalent (`GET /cartes?q=` only looks at the name, P5):
  the reference is `fold_text`, called in the back end's Python on `name`,
  `card_text` and `translated_names` of `GET /cartes`, for fifteen inputs
  (icons `[pre]`, full width, accent, card without a set…). The category
  and each crypt clan are compared with `?category=` and `?clan_id=`. A
  combination with `q` was removed while writing: the main field
  also searches the text, and “ab” finds “able” there.
- `deckbuilder.spec.ts` in `desktop-real-backend`, left open at D1a: run
  since at D2 and at D3, nothing to add.

**E3, adding, `/`, images and P12.**

- `chercher-ajout.spec.ts`, at both widths: offline, two copies
  of Aaradhya to the deck (two proxies, “0 available in stock”), then “Les
  deux” (“1 copy replaces 1 proxy”); two `deck_card.upsert` in the
  queue, offline reload, “1 in collection” on the row, no
  `POST /sync` sent; on the network's return, two operations sent once,
  and on the server a deck line at 2 of which 1 proxy and a collection
  entry at 1 (FR, latest version). On desktop, the same journey with the
  keyboard: `/` on the Workshop focuses the global field, `↵` opens Search
  with the text, `/` on Search focuses the page's field, `↓` chooses,
  `N` opens the panel, `Ctrl+↵` confirms.
- P12: “Search for a card for this deck” leads to `#/chercher?deck=id%3A<n>`,
  deck banner, nine cards out of ten (Awe, already in the deck, discarded), ten
  after “remove the deck”; on mobile, no more link once the deck is archived;
  on desktop, the “with filters” link of the picker.
- `/` kept with the deckbuilder picker: the picker field receives the focus, not
  the global field.
- Images, under interception: on mobile, the expanded card view loads the
  generic scan online and says “Image unavailable offline” once cut off;
  the picker shows the image of the chosen printing, read by `GET /cartes/{id}`,
  enlarges it on tap, and removes it offline. On desktop, the image of
  the printing in the picker.

**Defect noted at E2, fixed the same day.** The clan and type chips
announced themselves twice: the icon is an image whose accessible name is
that of the clan, followed by the same name in text, so that a screen reader
read “Ventrue Ventrue”. Same duplicate in the meta of a result row
(“Ventrue Ventrue · Sabbat”), in the “Clan · sect” column and the Type
column of the desktop table, and in the card view. `GlyphIcon` gains an option
`decorative` (`aria-hidden`, the tooltip stays), passed by `ClanGlyph` and
`TypeGlyph` at the eight places where the name follows the icon; the two where the icon is
alone (reduced row of the card view, “Requires” column under “All”) keep
their name. A vitest test pins it (chip and row); the old test of the desktop
column, which found the chip by the name of the icon, goes through the name of the box.

**Emboldened Councilor under “Required title: Primogen”** (question from the
user, 2026-11-06). On a copy of `backend/vtes.db`: raw requirement
`primogen`, read by the server as `required_titles = ["Primogen"]` and
`required_sects = ["Camarilla"]`; seven library cards require a
Primogen (Backroom Deal, Emboldened Councilor, Expulsion, Of Noble Blood,
Protected District, The Art Hole, New York, Will of the Council). On the client side,
a vitest test loads the card as the server returns it, passes it through
the mirror and ticks “Primogen”: it is the only one to come out.

**Measurements**, failing a phone: Playwright's Chromium at 390 × 844, network
throttled through CDP (150 ms latency, 1.6 Mbit/s down, 750 kbit/s
up) and processor slowed four times, against a copy of
`backend/vtes.db` (4212 cards) served by a local API, copy deleted
afterwards. Full catalogue read after sign-in: 14.3 s (16.1 s on a
first try), 22 pages, 508 KB transferred as gzip.
`navigator.storage.estimate()`: 6.9 MB for the origin, of which 5.4 MB
of IndexedDB, more than the 1.5 to 2.5 MB estimated in the plan (Chromium counts the
pages of the database, not the data alone). `persist()`: refused, expected on a
browser with no usage history; the response of a phone where
the application is installed remains to be recorded. Cold load of Search
(new tab, service worker in place, up to the first row): 1.3 s,
1.3 s and 4.3 s. Filtering and rendering per keystroke, from the `input` event to the
last DOM mutation: 30 to 121 ms (“p” 104, “po” 121, “pot” 47,
“potence” 30, “intercept” 67). `readProjection` cannot be measured from
outside without instrumenting the code, and was not measured. These figures
have no pass value (plan) and do not replace the phone: the
step F check will record at least `persist()` and the catalogue
read on a real network.

Files. New: `tests/e2e-real/support/search.ts`,
`tests/e2e-real/chercher-filtres.spec.ts`, `chercher-ajout.spec.ts`,
`tests/e2e-desktop-real/chercher-filtres.spec.ts`, `chercher-ajout.spec.ts`.
Modified: `tests/e2e-real/support/backend.ts` (library requirements),
`tests/e2e-real/search-parity.spec.ts`. Icon fix:
`src/features/search/Glyph.tsx`, `CardDetail.tsx`, `FilterEditor.tsx`,
`SearchResults.tsx`, `tests/unit/ui/search.test.tsx` (two tests, one selector
fixed).

Figures: full Playwright suite (`npm run test:e2e`, both builds included),
73 tests green on the first pass, broken down as 8 `chromium`, 39 `real-backend`,
3 `desktop`, 23 `desktop-real-backend` (61 at the closure of D3: 12 more,
eight at 390 px and four at 1440 px), identical count by `--list` and at
execution. The lot's end criterion (at least 64, of which 33 and 20) is met.
`npm run lint` clean. `data-testid` census: 464 distinct literals
(403 at opening), `--check` against the opening baseline green, no
identifier gone. After the icon fix: vitest 983 tests on 61
files under coverage, lint and `tsc` clean, no CRAP regression; Search
e2e, `search-parity` and `lot5c-symetrie` re-run at both widths
on a rebuilt `dist-real`, green. An isolated failure of the Dexie 5 scenario on
desktop (database deletion reported “blocked” by the connection of the page
from before the reload) led to waiting for the block to end instead
of failing at once; both Dexie 5 scenarios then passed three times
each.

### Delivered at step F (2026-11-06)

CLAUDE.md updated: header (lot delivered, commands and test figures,
revision `8ab23342a26f` of `backend/vtes.db` and pre-lot backup,
`compare_db.py`, `data-testid` census), §5 (sect of crypt
cards, requirement of library cards, legality of a single card), §6
(twelfth revision, `sect_id` filled, `library_requirement`, “[to be
confirmed]” point on the sect lifted), §7 (`CardSearchItem`, compression,
contract unchanged), `docs/lots/07b-chercher/decisions.md` (amendment of `docs/lots/00-02-socle/decisions.md` (decision 1) for `vteslibmeta.csv` and its
absent licence, fixture with ten cards, Lot 5c deferrals settled, section
“Decided during the Search lot” with the font licences and the
D1a fix, known limits), `docs/roadmap.md` (lot delivered, Lot 8 next). The
`regles-vtes` skill describes `card_legality`, `crypt_sect` and
`library_requirement`, and the second exception to “no rule in the
front end” (`cardLegality`). Brief marked closed.

Closing checks: `pytest --collect-only` counts 2493 tests, that is 2491
green and 2 `xfail` as at B1, no back end code having changed since;
`testid-census.mjs --check` green against the opening baseline; CRAP
baselines empty on both sides.

Manual check on a phone, done by the user on 2026-11-06,
on the build served by `scripts\run.ps1 preview` (subcommand added for
the occasion, with port 4173 allowed in CORS; it was missing until then) and
opened at `http://192.168.1.91:4173` over Wi-Fi:

- catalogue read in full online, 4212 cards, in about ten seconds
  (14 to 16 s measured at E3 on throttled Chromium);
- in aeroplane mode, a search and an add to a deck and to the collection, then
  synchronised on leaving aeroplane mode: everything went through;
- `persist()`: result not recorded. An `http://` page on an IP is not
  a secure context: `navigator.storage` is absent there, so the
  function returns `unsupported` (written to the console only), and the
  service worker does not register either. The real answer requires
  HTTPS, at Lot 11 at the latest;
- upgrade to version 6 of a database already in service: not established. The
  `:4173` origin probably had no database before; the upgrade remains covered by
  `vtesDbV6.test.ts` and by the Dexie 5 e2e scenario at both widths.

The lot is closed.

## Expected tests

### Back end side

- Derivation of the sect on a case table: first word, “Advanced, ” at the
  head, each sect, *imbued*, the six `[MERGED]` texts that change sect
  (expected face sect), an unknown first word (flagged); on the replayed
  database, all the crypt cards with a sect (1822 at the B1 trial).
- Reading of the library requirement on a case table:
  `prince,justicar` (Camarilla implied), `justicar,inner circle`, `baron`,
  `magaji`, `1 vote`, `bishop` (Sabbat implied, against VDB),
  `non-anarch,titled` (a sect necessary: matches Camarilla, Sabbat,
  Laibon, Independent, not Anarch or “not required”), `imbued`,
  `black hand` and `seraph` (other values, without Sabbat implied),
  `non-sterile`, `1 Gehenna`, `capacity 7 or …` (raw values kept,
  not filterable), empty requirement.
- Import of `vteslibmeta.csv` on a sample file: join by
  identifier, unknown `Id`, crypt card, discordant name, all flagged in the
  report; replay without duplicate or change; krcg alone without the file
  (the import must not depend on the presence of both sources if the architect
  so decides at A1).
- Twelfth revision: upgrade and downgrade on an empty database, upgrade on a
  populated database without loss, offline upgrade (`--sql`).
- `GET /cartes` returns the new fields (sect, requirements, types, disciplines,
  text, “X” cost, banned card, multiple type, two-clan prerequisites); a
  card created in a test with `legal_from` the day after the injected date.
- Query count equal for `limit=1` and `limit=10`, and bounded, on the model
  of the counter of `test_play_routes.py`.
- `GET /cartes/{id}`: JSON snapshot compared by content, schema compared
  property by property.
- Compression: response compressed when the client accepts it, `Retry-After`
  exposed, `Cache-Control` unchanged.
- `card_legality` on `card_legality_cases.json`; `/legalite` unchanged,
  *Playing for Keeps* included; an end-to-end test with `_today` replaced.
- Exported contract up to date (`export_openapi.py --check`).

### Front end side

- Upgrade 5 to 6 on the model of `vtesDbV5.test.ts`, database from before Lot 6
  included, double opening, old code facing a version 6 database.
- `refreshCatalog`: both stores together, interrupted read with no effect,
  old server without the fields, two independent accounts.
- `filterCards` on its case table, built on a synthetic catalogue,
  one positive and one negative card per filter and per mode. For the
  library disciplines, the table of P1 line by line, with
  *S* = {Dominate, Obfuscate} and a choice card on the model of *The
  World's a Canvas* (absent in AND, present in OR and in ONLY), a
  Dominate and Obfuscate combo (present in AND), a Dominate and
  Potence combo (absent in AND and in ONLY), a Dominate `mono` (present in OR
  and ONLY, absent in AND), a card with no requirement (present in NOT and
  “not required” only). For the crypt: levels, OR pairs, virtues,
  group “Any” kept, capacity rows in OR and NOT, vote scale,
  sect. For the library: types in OR, AND, NOT and “Reflex”, required clan and
  sect with “not required”, title implying its sect (read from the
  server's lists), “non-anarch” which matches the sects other than Anarch,
  absent cost counting as 0, “X” which always passes. For the text: main
  field on name (FR and ES included) and English text; AND and NOT rows,
  name only, text only, both; name variants (punctuation, initials),
  translated names, discipline icons; main field reduced to the English name
  on an incomplete mirror. If the proposal of P9 is retained at D1c: under the
  default sort, a card found by its name comes before a card found
  by its text alone.
- TS legality on the shared table; clock test around midnight UTC.
- Advanced filters, legality included, disabled on an incomplete mirror.
- Memory read: no Dexie pass per keystroke, re-read after
  `refreshCatalog` and after the upgrade, on 4149 synthetic rows.
- Display in batches; `buildAddOperation` for the three choices, existing
  line, line with proxies; `/` triggered only once, kept with the picker
  on the deckbuilder, inert in a field and under a sheet; tests that
  count the tabs updated.

The coverage that counts for the CRAP score is that of vitest alone.

### Playwright

Against the real back end, with interception of `static.krcg.org` by `page.route`:

1. `real-backend`, 390 × 844: offline, search with three combined filters
   that return only one card of the fixture (clan Tremere, superior
   discipline, a word of the text), open the card view, add to a deck then to
   both, reload offline, come back online, check the replay and the server
   state;
2. `desktop-real-backend`, 1440 × 900: the same journey, plus `/` and the global
   field, and `/` kept with the deckbuilder picker;
3. `real-backend`: Dexie database at version 5 (50 in raw IndexedDB) with an
   old catalogue, opened offline: picker usable, advanced filters
   disabled, everything active on the network's return;
4. `desktop-real-backend`: desktop variant of scenario 3, or a written
   justification;
5. P12: one test per width;
6. `search-parity.spec.ts` extended to the text, to the translated names, and to the
   `category` and `clan_id` filters;
7. a sect filter and a library requirement filter on the fixture,
   if the fixture cards allow it; otherwise, covered by vitest alone, which
   E2 writes.

Count by `--list` and at execution (OneDrive precaution, `docs/lots/04-inventaire/decisions.md`).

### Manual measurements

Recorded at E3, with no pass value: full catalogue read
online on the phone, database weight by `navigator.storage.estimate()`,
cold load, filtering and rendering per keystroke, `readProjection` before and
after the lot, result of `persist()`.

### CRAP score

Check at the end of B1, C1a, C1b, D1c, D2 and D3 (D1a: done, without
regression). Functions at risk: the derivation of the sect and the reading of
the requirement on the back end side, the import function that calls them, `filterCards` and
its modes, the memory read, `buildAddOperation`, the Search page and the
filter column (split into subcomponents from the first version).
No entry added to the `docs/qa-baselines/crap/` baselines.

## Risks and points of attention

- Replay on `backend/vtes.db`: the database contains the user's real collection and
  play. B1 tries migration and replay on a copy
  only; the real database is only touched in B1b, with the user's explicit
  go-ahead (clarification 9 after A1): check `DATABASE_URL`, dated
  backup, then compare row by row stock, decks, lines, journal and play
  before and after (they must not move), and the catalogue (4149 cards,
  same card, set and printing identifiers, sects and requirements
  in addition).
- Waiting for B1b: as long as `backend/vtes.db` stays at the eleventh revision,
  the API refuses to start against it (`schema_check.py`), so the application
  cannot be used by hand on the real database; the tests and e2e, on ephemeral
  databases, are not concerned. The later the go-ahead, the longer this window
  lasts; to be requested as soon as B1 is delivered.
- Main field on name and text: a short search brings back many
  cards by their text; the proposal of P9 (matches by name
  first) is to be validated at D1c, on real searches.
- vtescsv licence: no licence declared. The use remains that of krcg,
  which derives from it; to be recorded in `docs/lots/07b-chercher/decisions.md`, and to be reviewed if the repository publishes a
  restrictive one.
- Desynchronisation between krcg and vtescsv: an identifier present in one
  and not in the other, or a name that diverges, after an update of only one
  of the two repositories. The import report flags it; no requirement is
  invented, and a card with no line in `vteslibmeta.csv` is read “without
  requirement”.
- URL on a branch, `main`, and not on a version: a change in the shape
  of the CSV would break the import on replay; the test on the sample and the header
  checked at read make it visible.
- Derivation of the sect: it depends on the form of the krcg texts; a new card
  that does not start with a sect is flagged, not guessed.
- Weight of the catalogue on a slow connection: covered by compression and the
  re-read's own delay.
- Phone without a catalogue at the club: covered by the details store added
  without emptying; to be checked by hand at step F.
- Regression of all reads: `cards` does not grow; measurement of
  `readProjection` before and after.
- Two writings of the legality of a card: two booleans, one shared
  table.
- Meaning of the discipline filters: deliberate difference from VDB on AND and
  ONLY; a user used to VDB may be surprised. The button's help
  says the meaning of each mode; the case table pins it.
- Density of the filter screen: the core of VDB makes many controls
  for a phone; that is the object of the handoff (P6).
- Images served by a third party, old tab during the upgrade, eviction of the
  database (P14), catalogue copied per account, catalogue never refreshed after a
  server import (outside P11), krcg data that reveals defects: unchanged
  since the review.

## End-of-lot criterion

- A0 decisions carried into `docs/lots/07b-chercher/decisions.md` at step F, with
  the amendment of `docs/lots/00-02-socle/decisions.md` (decision 1) and the vtescsv licence; brief marked closed.
- Handoff filed in `docs/design/` and screens compliant on mobile and
  desktop.
- Twelfth revision applied to `backend/vtes.db` in B1b, with the user's
  go-ahead, after a trial on a copy in B1 and a backup, import replayed: all crypt cards with a sect (1822 at the B1 trial), library
  requirements loaded, row-by-row comparison without discrepancy on the
  user's data.
- Contract at 49 operations, `CardListItem` enriched, TS client regenerated,
  `API_ROUTE_PREFIXES` unchanged; responses compressed.
- `uv run pytest` green at 2276 + N tests, the two `xfail` unchanged, `ruff
  check` clean; `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json` and
  `npm run test` clean, at 766 + N tests on 51 + M files; Playwright green
  at least at 64 tests, broken down as 8 `chromium`, at least 33 `real-backend`, 3
  `desktop`, at least 20 `desktop-real-backend`; exact totals recorded at E3.
- `card_legality_cases.json` read by pytest and by vitest; case tables of the
  sect, the requirement and `filterCards` in place.
- CRAP checks green, baselines still empty.
- `node scripts/testid-census.mjs --check docs/qa-baselines/testids-lot-chercher-ouverture.txt`
  green at closure.
- The two points deferred by Lot 5c settled.
- Manual check on a phone: online update, then in aeroplane
  mode, a filtered search and an add to a deck, synchronised on the network's
  return; result of `persist()`.
- CLAUDE.md up to date: header, §6 (sect, requirement, twelfth revision), §7,
  `docs/lots/07b-chercher/decisions.md`, `docs/roadmap.md`, fixture with ten cards.

## Review by the agents

The five agents reviewed the plan on 2026-11-03, before A0, each within their
scope, with checks in the code and on a read-only copy of
`backend/vtes.db`. All five return “validated with reservations”.
All the reservations were lifted or set aside with their reason. The user's
decisions taken afterwards (P1, P13, P15) widened the lot beyond what
they had reviewed: migration, second source, replay, VDB filters. These
additions were not reviewed by the agents; the architect takes them up
when opening A1, and the other agents at the opening of their step.

### architecte-contrat

Verdict: validated with reservations.

They confirm that no migration was necessary in the reviewed plan, that the contract
stays at 49 operations and that `/sync` does not move. Their reservations: `CardRead`
changes the order of its properties; compression must be delivered; a
single-verdict card legality would make *Playing for Keeps* disappear from
one of the two lists of `/legalite`; the “all” meaning of library
disciplines would discard the `mono` cards. They bring the weight measurements, the
`", "` separator, the sorting of types and disciplines, the limit of the icons in the
text, the titles, the measured feasibility of the sect, and the question of
proxies in “both”.

Integrated: A1, A2, A5, A7, A10, P1 (crypt levels, Any group, capacity of the
*imbued*, creeds, titles), P3, P10, P13, fixture with ten cards. Set aside: the compact
form of `discipline_links`, which compression makes unnecessary; compression
limited to the public routes, no body carrying a secret. Their
“playable with” meaning for library disciplines became, after
A0, the ONLY mode.

### backend-fastapi

Verdict: validated with reservations.

Their measurements make compression a measure of the lot. They note that
assembly by `model_dump` would lose the new fields, that
`translated_names` on `CardListItem` would make `get_card` raise, that the
precedence of the legality reasons is missing, that no card is “not yet
legal”, and that the current form weighs 1.08 MB.

Integrated: A1, A2, A5, A7 (the second of their two solutions), back end tests,
ideas (`ETag`). Set aside: compression at the Lot 11 proxy, the pilot running
without a proxy; the first solution of A7; sorting links by identifier, in
favour of a sort by name and abbreviation.

### pwa-offline

Verdict: validated with reservations.

Their main remark overturns the design of the mirror: `readProjection`
re-reads `cards` at each read, hence the `cardDetails` store added in version
6 without `upgrade`. They ask for both stores to be written in one transaction,
for the catalogue re-read to be moved out of the 60 s, for a mirror read from an old server
not to be declared complete, correct versions 3 and 4,
recall Dexie's multiplication by 10, measure filter and weight, check
CORS and `crossOrigin`, note the double `/`, and propose `persist()`.

Integrated: offline layer, starting state, P7, P14, keyboard, C1a and C1b, tests
and measurements. Set aside: `AbortController` (outside the lot, as they proposed); a
generic helper in `core/`, for lack of use at Barrin.

### frontend-react

Verdict: validated with reservations.

They establish that `/` has no tie-break, that `A` collides with `G
A`, and that the quantity of `deck_card.upsert` is a state, hence the presumed
defect of `AddDeckCardForm`, confirmed since at D1a. They note the lazy
loading, `CardImage`, the meaning of `F` on the Collection, and propose D1a, the
reading of the hash on arrival, the three-state deck filter, `search-add-*` and
`buildAddOperation`.

Integrated: screens, P4, P6, P8, P9, P10, P12, breakdown D1a to D3. Set aside: `/` to
the local field of the Collection, in favour of an explicit label; a store
for the card sheets read online.

### qa-tests

Verdict: validated with reservations.

Their reservations concern A5, the too-poor fixture (synthetic
catalogue), and the absence of volume tests and failure cases. They cite the
neighbouring tests, describe the bootstrapping of the version 5 database scenario, ask for
image interception, the count per project, a CRAP check at each
step, the census of the `data-testid`s with its method and steps E1 to E3.

Integrated: A5, tests, Playwright scenarios, measurements, CRAP, end criterion,
steps E0 to E3. Set aside: a time threshold in a test. Referred to E1 with
the architect: whether or not to add two cards to the krcg fixture; by default no. The
case tables of the sect and the requirement, born of A0, fall under the same
decision: the `vteslibmeta.csv` sample is a separate file.

## Validation by the orchestrator

Verdict: validated, on 2026-11-03, then A0 closed the same day.

The five reviews converged and their reservations are lifted. A0 decided the
fifteen proposals (section “The user's decisions”); none remains
open. Three of the user's decisions go beyond the reviewed plan and change
the nature of the lot: the filters follow the core of VDB (P1), the sect is
derived in this lot (P13), `vteslibmeta.csv` becomes a second source (P15).
They bring a migration, an import change and a replay on the development
database, which the agents had not reviewed; the architect takes them up
when opening A1.

E0 and D1a are delivered (section “Deliveries”): the `data-testid` baseline
is laid down, and the overwrite defect of a deck line is
fixed before Search reuses the add logic.

Opening condition of step A1: met. A single question remains for the
architect, which they settle when opening A1: the storage form of the library
requirement (A3, option 3 recommended).

After A1 and D1b, the user decided nine clarifications (section “Clarifications
decided on 2026-11-03 (after A1)”); the orchestrator's choices that
were awaiting confirmation (meaning of ONLY, “Any” group, face sect
of an *advanced*) are validated, and two recommendations are overturned: the
main field searches the name and the text, and the go-live on
`backend/vtes.db` becomes a separate step, B1b, with explicit go-ahead. There remains
one proposal by the orchestrator to be validated at D1c: under the default sort,
matches by name come before those by text alone (P1,
P9).
