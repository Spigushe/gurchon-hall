# Lot 17: missing cards and assembly (v2.3): implementation plan

> Status: proposed on 10 December 2026, P2, P5, P6 and P8 to P10 settled the same day (P5 and P9 against the proposal); P1, P3, P4 and P7 follow the proposal; scope revised the same day (missing cards pages removed, POD in the checklist, automatic status P11); P12 revised and extended during the acceptance tests; **delivered and put into production on 12 December 2026** (v2.3.0, PR #93, tag on `a362a1a`, staging acceptance tests passed: [recette.md](recette.md), decisions: [decisions.md](decisions.md))
> Lot: 17 (v2.3), placed before Lot 15 on 9 December 2026 (V11), in v2.3 since V12
> See also: [../../roadmap.md](../../roadmap.md), [../14c-import-vdb/plan.md](../14c-import-vdb/plan.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md), [../a-venir/inventaires-plan.md](../a-venir/inventaires-plan.md)

Status: **proposed on 10 December 2026**, the day v2.2.0 was put into production
(`main` at `6ff57e4`). **Settled by the user the same day**: P2, P6, P8 and P10 as
proposed, P5 and P9 against the proposal (see each point). P1, P3, P4 and P7 were
not asked and follow the proposal, unless objected to. Branch `lot-17-manques`,
opened from `main` at `6ff57e4` the same day.

## Scope

Three subjects, set by the roadmap (item 19):

1. **The list of missing cards**: what my decks play as proxy, minus what lies idle
   in my storage places, exportable as text for a print on demand (POD) order.
2. **The printable assembly checklist**: one box per copy, and for each card the
   storage place to take it from.
3. **The renaming of the deck statuses**: `active` becomes “Assembled” («Monté»,
   «Montés» for the tab), `draft` becomes “In preparation” («En préparation»).
   Labels only, codes unchanged. Three rules are to be settled on this occasion
   (P8 to P10).

The first two subjects replace two Claude skills that the user uses outside the
application, `checklist-assemblage-vtes` and `manquantes-pod-vtes`. The second
reads a hand-ticked checklist to deduce what is missing; in the tool, the deck
already knows what it plays as proxy, and the collection what is available, so
nothing needs to be ticked to compute what is missing.

What the lot does not do: choose a deck's storage place (Lot 15, v2.5; every deck
still draws from “Unsorted”), decklist suggestions (v2.5), changing the set or
language of a proxy line (v2.4), the mechanical analysis header that the skill
prints at the top of the checklist (it would require writing text about the cards;
see P6).

**Scope revised by the user on 10 December 2026, after A2.** The lot refocuses:

- the general missing cards page (`#/manques`) and the per-deck view
  (`#/manques?deck=<clé>`) are removed, with their two exports and the “What's
  missing” links. P2 to P5 now only apply to what the checklist keeps of them
  (available copies for the “Take from stock” prompt, POD status);
- the checklist carries the POD status: each row has, on the left, “`<qté>x <nom>`”,
  and on the right “POD” if the card exists in print on demand, one greyed box per
  real copy of the deck, then one empty box per proxy; no other mention (P6).
  *Clarified later*: the “Take from stock” prompt is removed from the checklist
  (the action exists on the deck page); a proxy that an available copy of the
  collection could replace has a box of a separate colour, between the greyed and
  the empty ones, and a legend at the bottom of the page explains the three kinds
  of boxes and “POD”;
- the “Assembled” label becomes “Complete”, and the status becomes automatic (P11):
  a legal deck without proxies is complete, every other deck is in preparation.

The checklist therefore replaces the two skills on its own: what a deck is missing
is read on its empty boxes, and the POD mention says what can be ordered.

## What the code does today

A deck carries its lines per card × language × set, each with a `quantity` and a
`proxy_quantity`; the real copies (`quantity - proxy_quantity`) are reserved in the
deck's storage place, `deck.inventory_id`, “Unsorted” for all until Lot 15. An
available copy is a `card_copy` entry that no live deck of the account reserves.

On the front-end side, `availableStock` (`offline/vtes/stockLines.ts`) reads the
availabilities on the projection, pending queue included, and
`useDeckStockAvailability` filters them by storage place. “Take from stock” (VDB
import lot) accepts any printing and any language of the card, and files a
`stock.transfer` to “Unsorted” when the available copies are elsewhere.

The catalogue knows print on demand: krcg files these printings under the `POD` set
(“Print on Demand”), which covers 1,059 cards out of 4,212 in the development
database. A card is therefore available in POD if it has a `card_printing` under
that set. It remains to be checked (A1) that the offline mirror of the catalogue
does carry each card's printings.

Printing a page has existed since v1.2.1: the tournament report has its
`@media print` style sheet (`features/report/reportPrint.css`). Exporting a text
file exists for decks (`features/decks/export/exportFile.ts`).

For the statuses, the labels live in `frontend/src/labels.ts` and in the tabs of
`DecksPage.tsx` (“Active”, “Drafts”). The server refuses to move an illegal deck to
`active` (`_ensure_can_activate`, `services/decks.py`), “Update from VDB” puts the
deck back to draft, and a draft reserves its real copies like an active deck.

## Proposals to settle

**P1. Where the list is computed.** Proposal: in the front end, as a pure function
on the offline projection, like `availableStock`. No route, contract field, `/sync`
type or migration. The list opens and exports without network, and it takes into
account an entry still in the queue. If A1 shows that the mirror does not have the
cards' printings, the POD status displays as “unknown” offline rather than adding a
Dexie version for this need alone.

*Verified at A1 (10 December 2026).* No route, field, `/sync` type, migration or
Dexie version. The mirror carries the printings: `cards.cardSetIds` (all the card's
sets, POD included, `GET /cartes`) and `cardSets.abbrev` (`GET /extensions`). The
POD set is recognised by its abbreviation, not by its identifier. The status is only
unknown without a mirror of the sets or for a card absent from the mirror. Case
table: `frontend/tests/fixtures/missing-cards-cases.json`; rules in
`docs/reference/regles-vtes.md`, sections “Manques” and “Impression à la demande”.

**P2. What counts as missing.** Proposal: reasoning is per card, all printings and
languages together, like “Take from stock”. For each card, the sum of the proxies of
the selected decks, minus the available copies of the card in all storage places.
The available copies are only used once, even if several decks play the card. The
page separates two parts:

- “To take from the collection”: the proxies that available copies already cover,
  with the storage place where they are and a link to the deck's “Take from stock”;
- “To order”: the rest, what is really missing.

*Settled on 10 December 2026: the proposal.* *Question from A1, settled the same
day:* in the per-deck display, the available copies go first to the assembled
decks, then to the decks in preparation, each by name.

**P3. Which decks.** Proposal: by default, all non-archived decks that play at least
one proxy, assembled or in preparation, with a checkbox per deck to remove some. The
same reading, limited to one deck, opens from the deck page (“What's missing”).

**P4. The POD status.** Proposal: “To order” splits into “Available in POD” first,
then “Not in POD”, with for the latter the sets in which the card exists. The status
comes from the imported catalogue (krcg's `POD` set); the page reminds you to check
the card on DriveThruCards when ordering, since the catalogue is only up to date as
of its last import. The skill's “depending on version” case disappears: each group
and each advanced version of a vampire is a distinct card of the catalogue.

**P5. The export.** Proposal: a text “3x Card name” in English (catalogue names),
one line per card, the POD part first, with two actions: copy, and download a `.txt`
(like a deck export). No format specific to DriveThruCards, which to our knowledge
does not publish one for a bulk order; to be confirmed by the user.

*Settled on 10 December 2026, against the proposal: two exports.* A “search list”
with all the cards to order, in POD or not, and a “cards available in POD” export
with only the POD cards. Same line format (“3x Name”, English catalogue names); each
can be copied and downloaded as `.txt`. The “To take from the collection” cards go
into neither. *Question from A1, settled on 10 December 2026:* a vampire is exported
with its group (“2x Dusk Warden (G2)”).

**P6. The checklist.** Proposal: one page per deck (`#/decks/<clé>/checklist`),
printed by the browser's style sheet on one A4 page when the deck fits on it. At the
top, the deck name and the crypt and library totals; then the deck's sections in the
order of types (the tool's convention), in two columns, each row with quantity, name
and one box per copy, like the skill. No counter, footer or analysis header (the
deck notes can play that role if the user wishes).

For the storage place: next to the boxes, a mention per part of the line. The real
copies are taken from the deck's storage place (“Unsorted” until Lot 15). The
proxies carry “proxy”; if there are available copies elsewhere, the mention gives
the storage place (“available in Blue binder: 2”) and the page offers, before
printing, to do “Take from stock” so that the collection follows what will leave the
binder.

*Settled on 10 December 2026: the proposal.* *Clarified the same day after A2*: no
ADV icon in the checklist; the “(G5, Adv)” label of the name is enough. The ADV icon
of the deck tables is a separate fix (commit `2138c2d`). *Added by the user the same
day*: the checklist displays the deck notes, on about five lines, as far as printing
allows. *Clarified later*: when printing, the notes are optional; if they take too
much room, they are cut further, or even removed, so that the checklist fits on one
page. The boxes of the copies already in the deck (the real ones of the line) are
greyed, on screen and when printed; those of the proxies remain to be ticked.
*Settled later*: no more mention next to the boxes (neither storage place, nor
“proxy”, nor “available in …”); the prompt to “Take from stock” before printing
stays.

**P7. The renaming.** Proposal: “Assembled” («Monté» / «Montés») for `active`, “In
preparation” («En préparation») for `draft` (tab plural: «En préparation»),
everywhere the interface today says «Actif», «Actifs», «Brouillon», «Brouillons»:
tabs, badges, home page (`home-drafts`), statistics filters if the word appears
there, server error messages («Un deck illégal ne peut pas être actif», “An illegal
deck cannot be active”). The codes, the contract, the `data-testid`s and the
`filtre=actifs|brouillons` value of the address do not change, so as to break
neither a saved link nor a test. *Question from A1, settled on 10 December 2026:*
the description of `DeckStatus` in the contract (“draft or playable”) stays as it
is, P7 does not change the contract.

*Clarified by the user on 10 December 2026*: the server's refusal message says «Un
deck illégal ne devrait pas être monté :» (“An illegal deck should not be
assembled:”) followed by the reasons. The wording is intended; the move to `active`
remains refused (409).

**P8. The legality that blocks the move to “Assembled”.** Proposal: keep it. An
assembled deck is ready to be played physically, hence in a tournament: it must be
legal. *Settled on 10 December 2026: the proposal.* *Question from A1, settled the
same day:* nothing more. An assembled deck can become illegal through the
deckbuilder or a ban; legality only blocks the move to `active`.

**P9. “Update from VDB” putting the deck back in preparation.** Proposal: keep the
return to in preparation when the list changes. After the update, the physical deck
no longer matches the list, which is exactly what “In preparation” says. An update
without change does not touch the status.

*Settled on 10 December 2026, against the proposal.* The update keeps the v2.2 form,
which offers to take from stock what comes in; it no longer puts the deck back in
preparation when the import is complete. Reading retained, to be confirmed by the
architect at A1: the import is complete when everything that comes in is served by
the collection, without a new proxy, and the resulting list is legal (P8: an illegal
assembled deck must not be able to exist). Otherwise the deck goes back to
preparation as today. A deck that already played proxies before the update stays
assembled if the update adds none. The server does not change: it is the runtime's
leading patch (`planDeckRefresh`) that omits the move to `draft`.

*Clarified at A1, then settled on 10 December 2026: the server decides.* The import
is complete when no card has more proxies after than before, card by card, all
printings and languages together (the deck total is not enough). The client does not
compute legality. An update of an assembled deck still files `status: "draft"` at
the head, as today; if the import is complete, it ends with a `deck.update` to
`active`, as the very last operation, after any removal of the proxy permission and
never merged with it. The server accepts it if the list is legal; otherwise the
refusal (`conflict`) remains visible in Sync and the deck stays in preparation,
which the user accepts. If the import is not complete, no final move. A deck in
preparation before the update is never assembled by it. A take refused at replay
leaves a proxy: the list remains legal, the final move goes through, the deck is
assembled with that proxy. Case table of what the client files:
`frontend/tests/fixtures/deck-refresh-status-cases.json`; `/sync` tests:
`backend/tests/test_lot17_refresh_status_sync.py`; order of operations in
`docs/reference/sync.md`, section “Lot Import VDB”.

**P10. A deck in preparation reserving its real copies.** Proposal: keep the
reservation. Lifting it would change the stock accounting in the service and its
offline twin, and two decks in preparation could then count on the same copy; yet it
is precisely during preparation that the cards are gathered. *Settled on 10 December
2026: the proposal.*

**P11. An automatic status.** *Decided by the user on 10 December 2026, after A2.*
The “Mark as assembled / Back to in preparation” button of a deck's page is removed,
with the sentence “Only a legal deck can be marked as assembled.”. The status is
deduced from the deck: a legal deck that plays no proxy is “Assembled”, every other
deck is “In preparation”. This rule replaces the manual move, and probably the
mechanism of P9 (move to `draft` at the head, `activate` last) as well as the case,
accepted at A1, of an assembled deck that keeps a proxy after a refused take. To be
examined by the architect (A1 bis): where the status is computed and when (on each
write or on read, the day of a ban included), what becomes of the `status` field of
`DeckUpdate` and of the `deck.update` operations already queued on devices, and what
the screen displays offline, legality having no client-side twin (P9).

*Settled by the user the same day, on four points:*

- the “Assembled” label becomes “Complete” (“Complete” for the tab); `draft`
  remains “In preparation”, the codes do not change;
- the mechanism of P9 is replaced by the rule: the update from VDB merely reconciles
  the changes with the collection (v2.2 form), and the status follows from it;
- the rule accepted at A1, an assembled deck that keeps a proxy after a refused
  take, is changed: that deck is in preparation;
- offline, only edge cases would need the status right after a local write; they are
  ignored for now. The device displays the last status known from the server until
  sync (known limit).

*Settled later*: the refusal message “An illegal deck should not be assembled” is
deleted; no status move is refused any more for illegality, the status following
from the rule.

*Architect's design (A1 bis, 10 December 2026).* To be applied, on the decisions
above. Its two questions were settled the same day: the column is kept unused
(point 2), and the question of the missing cards list is moot, its pages having been
removed (commit `adaa570`).

**1. Derived on read, not stored.** The server computes the status each time it
returns a deck: `active` if the deck is legal today (UTC day, same five rules as
`GET /decks/{id}/legalite`, proxies counted in the totals) and none of its lines
carries a proxy (sum of `proxy_quantity` is zero), `draft` otherwise. An empty deck
is illegal, hence in preparation. The proxy permission (`proxy_allowed`) does not
enter into the rule: only the lines count. The decision fits in a pure function of
`vtes_rules.py` (`deck_is_complete(is_legal, proxy_count)`, indicative name),
without a TypeScript twin since the client reads the server's value.

Why not a column recomputed on each write: the status also changes without any
write. A card banned at a future date (krcg carries the effective date) or a set
imported before its release (`legal_from`) flips a deck on the day in question,
without anything being written. A stored column would additionally require a
recomputation on each catalogue import and a daily task, that is three paths to
maintain to obtain what reading gives on its own. It would also require a
realignment migration that computes legality, which an Alembic revision must not do
by importing the application's code.

Consequences:

- On the day of a ban or of becoming legal, the status returned by the server
  changes on the first UTC day concerned. The device sees it at the next refresh of
  the mirror (`refreshDecks`, after a sync or on opening), not before.
- Reads concerned: `GET /decks` (the `status` filter applies after the computation),
  `GET /decks/{id}`, the responses of `POST /decks` and `PATCH /decks/{id}`, and the
  account export (`ExportedDeck.status`). The computation for a list is done in one
  query (lines and cards of all the listed decks), not one per deck.
- Archived deck: same rule, without exception. Its list no longer moves, its status
  only changes on a ban or legality date. The “Complete” and “In preparation” tabs
  do not list archived decks (`state=active`), so nothing changes in the list.
- Deleted deck: same rule, computed on its frozen list (`deleted_deck_card`); it is
  in no list, the value only serves its reading by identifier and the export.
- No more refusal for illegality: `_ensure_can_activate` and its message disappear,
  with the 409 of `POST` and `PATCH /decks` in that case, and the `conflict` of
  `deck.create` and `deck.update` in `/sync`. The other 409s of these routes remain
  (archived, proxies present when forbidding them, discriminators exhausted), so
  `routes.md` does not change codes.

**2. The `deck.status` column stays, neither read nor written. No revision.** The
service no longer writes the column (creations keep the default value, `draft`) and
no longer reads it. On the model side, the ORM attribute changes name
(`legacy_status`, the column keeps its name in the database): a `model_validate`
that still read `deck.status` fails instead of returning a stale value. No
realignment migration: the production decks take their computed status as soon as
the release is made. No `downgrade` to write. Reverting the code to v2.2.0 finds in
the column the earlier manual statuses (values that v2.2 can read), and `draft` for
the decks created since.

Visible effect at release: an assembled deck that plays proxies, or that has become
illegal, moves to “In preparation”; a legal deck in preparation without proxies
moves to “Complete”. A5 records these numbers on a copy of the production database
(`scripts/compare_db.py snapshot`, then a read of `GET /decks` on the copy) to
announce them before the release.

*Settled on 10 December 2026: the column is kept unused, no migration in this lot*
(option a). It is documented as obsolete in `modele-donnees.md` and will be removed
by a revision that recreates `deck` for another reason. The other option, removing
it in this lot through a batch-mode revision, required recreating `deck` (target of
several composite FKs) and a `downgrade` that sets `draft` everywhere.

**3. Contract: `status` accepted and ignored on write.** `DeckRead.status` remains
mandatory, with a new description (“computed by the server on read: `active`
(complete) if the deck is legal that day and plays no proxy, `draft` (in
preparation) otherwise”). The description of `DeckStatus` (“draft or playable”)
changes in the same direction: P11 reverses A1's answer to P7. `DeckCreate.status`
and `DeckUpdate.status` remain in the schemas, optional, marked `deprecated` in the
OpenAPI, and without effect. The `status` filter of `GET /decks` remains, on the
computed value. `openapi.json` and `schema.d.ts` are regenerated; the TypeScript
types only change in their comments.

Why not remove the field (which, with `extra="forbid"`, would return a 422) or
refuse it (`conflict`): devices may have in their queue a `deck.update` that carries
`status` alongside other fields. The most exposed is the leading patch of a v2.2
update from VDB (`{proxy_allowed: true, status: "draft"}`). A 422 would have it
isolated by bisection and refused locally, the proxy permission would be lost, and
the proxy lines of step 3 would be refused after the removals of step 2: an
amputated deck, contrary to asset no. 3. Keeping the field in the schema also keeps
the fingerprint (`exclude_unset`): an operation applied before the release, whose
response was lost, comes back as `replayed` and not as `mismatched_replay`.

The service removes `status` from the changes **before** any other check. A
`deck.update` that carries only `status` is applied without writing anything, even
on an archived deck (today, it would be refused there with `conflict`): nothing is
lost, and the Sync screen no longer has a refusal to show for it. An old request to
move to `active` on an illegal deck is no longer refused and no longer has any
effect. The client stops sending `status` in new operations. `sync.md`: a v2.3.0
line in the log (“no shape changed; `status` of `deck.create` and `deck.update`
accepted and ignored; no more refusal for illegality”), and the “Lot Import VDB”
section goes back to six steps, without `status: "draft"` at step 1. Step 7 never
left this branch: no production queue contains it.

**4. Offline.** The mirror keeps the status returned by the server at the last
refresh, and the projection no longer modifies it. `applyDeckUpdate` no longer
applies `data.status`: an old queued operation that carries it no longer has any
effect on the server, it must not have one on screen. A deck created offline reads
as “In preparation” until its first refresh. The deck's “pending” mark (`pending`)
already says that the display may change when the network returns. Known limit:
after an offline entry, the displayed status may be wrong until sync, in both
directions (a deck that gains its last real copy stays “In preparation”, a deck made
illegal stays “Complete”). A legality twin would correct it. It is feasible (the
catalogue mirror carries category, group, `bannedOn` and `legalFrom`, and
`cardLegality.ts` already exists), but it has not been done: it is up to the user to
reopen this point if they wish.

**5. What changes in the work already committed.**

Server:

- `backend/app/services/vtes_rules.py`: add the pure status function.
- `backend/app/services/decks.py`: remove `_ensure_can_activate` and its two calls;
  remove `status` from the changes of `create_deck` and `update_deck` before any
  check; compute the status in `list_decks` (filter after computation),
  `get_deck_detail` and the creation and modification responses. Update the module
  docstring («Elle ne gate qu'une chose», “It gates only one thing”).
- `backend/app/services/account_export.py`: computed status.
- `backend/app/models/collection.py`: ORM attribute renamed, column unchanged.
- `backend/app/models/enums.py`, `backend/app/schemas/collection.py`,
  `backend/app/routers/decks.py`: descriptions, `deprecated` on the two write
  fields.
- `contracts/openapi.json`, `frontend/src/api-client/schema.d.ts`: regenerated.

Server tests:

- `backend/tests/test_lot17_refresh_status_sync.py`: rewritten, not deleted. The
  scenarios remain (complete and legal update, complete but illegal, decreases only,
  refused take, incomplete, earlier proxies), without step 7. The expectations
  follow the rule: the refused take gives a deck in preparation. Added to these are
  the old queued form (leading patch with `status: "draft"` and, for the record, a
  step 7), which is replayed without refusal, and the replay of an already applied
  operation, which comes back as `replayed`.
- `backend/tests/test_deck_legality_audit.py`: the activation refusals by size rule
  become computed statuses, without the message. The day of a ban and that of
  becoming legal are tested there with `frozen_today`, without writing.
- `backend/tests/test_sync_vtes_rules.py`: the size bounds through the queue check
  the computed status, no more `conflict` or message.
- To be reviewed for status expectations: `test_api_decks.py`,
  `test_sync_service.py`, `test_api_deck_lifecycle.py`,
  `test_deck_state_matrix.py`, `test_deck_acquisition.py`,
  `test_lot_import_vdb_sync.py`, `test_schemas_write.py`, `test_schemas_read.py`,
  `helpers.py`. `test_models_*` only change through the renamed attribute.
- New: `GET /decks?status=` on the computed value; archived deck; deleted deck;
  `deck.update` reduced to `status` on an archived deck, applied without effect;
  account export.

Client:

- `frontend/src/features/decks/import/deckRefreshStatus.ts`, its test
  `tests/unit/features/decks/import/deckRefreshStatus.test.ts` and the case table
  `frontend/tests/fixtures/deck-refresh-status-cases.json`: removed.
- `frontend/src/features/decks/import/index.ts`: exports removed.
- `frontend/src/features/decks/import/deckRefreshPlan.ts`: no more `toDraft` or
  `status` in the leading patch. The patch keeps `proxy_allowed: true` when written
  lines carry proxies (v2.2).
- `frontend/src/features/decks/vdb/DeckRefreshStep.tsx`: no more
  `decideRefreshStatus` or `activate`.
- `frontend/src/features/decks/vdb/deckRefreshModel.ts` (`refreshEffectText`) and
  `importSheetModel.ts` (`importEffectText`): the status sentence becomes the rule
  (“The deck will be complete if its list is legal and without proxies.”), instead
  of “goes back to in preparation…” and “It is created in preparation”.
- `frontend/src/offline/vtes/deckWrites.ts` and `operations.ts`: `activate` and
  step 7 removed. Step 6 (removal of the proxy permission) stays: it is a v2.2
  decision, independent of the status.
- `frontend/src/offline/vtes/operations.ts`: no more `status` in the inputs for
  creating and modifying a deck; `features/decks/import/deckImportPlan.ts` and
  `features/share/duplicateModel.ts` no longer send it.
- `frontend/src/offline/vtes/overlay.ts`: `applyDeckUpdate` ignores `data.status`;
  `applyDeckCreate` sets `draft`.
- `frontend/src/features/decks/DeckDetailPage.tsx`: `deck-status-toggle` button and
  sentence “Only a legal deck can be marked as assembled” removed; the `deck-status`
  badge stays. *Done (commit `630c04d`).*
- `frontend/src/features/decks/DeckLegalityDetails.tsx`: the
  `legality-active-illegal` alert and the `legality-draft-note` note no longer
  correspond to anything. In their place, an explanation of the status: why the deck
  is in preparation (illegal list, with the reasons already displayed, or number of
  proxies). The offline sentence stops talking about an “assembled” deck.
- `frontend/src/labels.ts`, `features/decks/DecksPage.tsx`,
  `features/home/HomePage.tsx`: “Complete” («Complet» and «Complets»). The home
  page counters stay, on the same `data-testid`s.
- `frontend/src/features/games/GameForm.tsx`: the sort (complete first) stays.
- `frontend/src/features/sync/describeOperation.ts`: “moved to assembled” and “back
  to in preparation” become a mention without effect (“status requested, ignored
  since v2.3”), for an old operation still queued.
- `frontend/src/features/sync/correctable.ts`, `CorrectionForm.tsx`,
  `collectionCorrection.ts`: no more status correction, nothing left to correct on
  this field.
- `frontend/src/features/missing/` and its case table: moot, removed with the
  missing cards pages (commit `adaa570`).
- Tests to be reviewed: `deckRefreshCombinations.test.ts`, `deckPlans.test.ts`,
  `vtesDeckServe.test.ts`, `ui/deckRefresh.test.tsx`, `ui/decks.test.tsx`,
  `ui/home.test.tsx`, `collectionCorrection.test.ts`,
  `lot14LabelsAndCorrections.test.ts`, `vtesReads.test.ts`, `vtesLot8.test.ts`,
  `deckLegalityVersion.test.ts`, `e2e-desktop-real/lot5c-symetrie.spec.ts`,
  `e2e-real/support/lot17.ts`, and the `visual-baseline/lot13-d2` and `lot13-d3`
  captures if the button appears in them.
- `data-testid` census: `deck-status-toggle`, `legality-active-illegal` and
  `legality-draft-note` disappear. The baseline is updated in the PR, with this
  justification.

Documentation: `docs/reference/regles-vtes.md`, section “Statut d'un deck” rewritten
on the rule (Complete / In preparation, computed on read, day of a ban, offline
limit, no more refusal), section “Statut après une mise à jour depuis VDB” removed,
and in “Proxies” the sentence «un deck intégralement joué en proxy […] peut être
monté» (“a deck played entirely in proxies […] can be assembled”) corrected (it
remains legal, but in preparation); section “Manques” replaced by “Checklist
d'assemblage” (real, available and proxy parts; available copies from `freeCover`)
and “POD” adjusted to the checklist; `sync.md`, as said in point 3, in the sections
“Lot 9” and “Lot Import VDB”, and a section “Lot 17”; `contrat-api.md` (computed
status, `status` deprecated); `modele-donnees.md` (column kept unused,
`legacy_status` attribute); `routes.md` unchanged (no code changes). *Done at step
1, on 10 December 2026.* P7, P8 and P9 of this plan remain, referred here (close).

**6. Breakdown, contract-first.**

1. **architecte-contrat**: the pure function `deck_status` and its tests; the
   schemas (descriptions, `deprecated`); `openapi.json` regenerated; the reference
   docs above; the rewrite of `test_lot17_refresh_status_sync.py`, of the “status”
   part of `test_deck_legality_audit.py` and of `test_sync_vtes_rules.py`, which
   establish the expected behaviour of the service. *Done on 10 December 2026.* 43
   of these tests are red until step 2; they all pass against a disposable
   simulation of the service.
2. **backend-fastapi**: `decks.py` (computation on read in one query per list,
   `status` removed before any check, deletion of `_ensure_can_activate`), ORM
   attribute renamed `legacy_status`, account export, server tests listed in
   point 5.
3. **frontend-react**: `schema.d.ts` regenerated, P9 mechanism removed from the
   update form, “Complete” labels (`labels.ts`, `DecksPage.tsx`, home page), status
   explanation in the legality panel, Sync screen, vitest tests. The button is
   already removed (`630c04d`).
4. **pwa-offline**: `overlay.ts`, `operations.ts`, `deckWrites.ts`, README of the
   offline layer. To be verified by a test: a queue written in v2.2 (import creation
   with `status: "draft"`, leading update patch, manual toggle) is replayed without
   loss and without refusal after the update, and the display stays on the last
   server status until the refresh.
5. **qa-tests**: e2e at both widths (taking the last proxy from stock, deck that
   moves to “Complete” after sync; deck made illegal that goes back to “In
   preparation”; complete then incomplete update from VDB; date flip frozen on the
   server side), `data-testid` census with the three justified removals, CRAP.
6. **devops-deploiement (A5)**: report, on a copy of production, of the decks whose
   status changes at release, before the staging acceptance tests.

*Question (2), on the missing cards list: moot.* The missing cards pages and their
exports have been removed (commit `adaa570`); the checklist keeps the reading of
available copies (`freeCover`) and the POD status, without ordering between decks.

**P12. A complete deck has neither checklist nor proxy permission.** *Decided by the
user on 11 December 2026, after the front-end step of P11 (`ac7ffd0`).*

- On a complete deck's page, the “Assembly checklist” button is hidden: the deck is
  already assembled. *Extended by the user on 12 December 2026, during the
  acceptance tests (T11)*: the button is hidden as soon as the deck plays no proxy,
  legal or not, since there is then nothing to assemble (an illegal deck without
  proxies would only have grey boxes).
- As soon as a write leaves a deck without any proxy (deckbuilder, “Take from
  stock”, update from VDB, import), the proxy permission is removed as the last
  operation of the same transaction, as “Take from stock” has done since v2.2 (P4 of
  the “Take from stock” plan). The server does not change; a take refused at replay
  leaves a proxy, and the removal is then refused too. *Clarified the same day*: the
  removal only happens if the write removes the last proxy of a deck that played
  some; a new deck that allows proxies and has never had any keeps its permission
  when real cards are added to it.
- *Revised by the user on 12 December 2026, during the acceptance tests (T9).* A
  deck that is not legal keeps its permission, even if it loses its last proxy: it
  is still being built. The permission lapses when a card write makes the deck
  **complete**: it was “In preparation” before the write, and afterwards it is legal
  that very day and plays no proxy. It does not matter whether it played proxies or
  not: a new deck assembled with real cards also loses its permission on the day it
  becomes complete, which replaces the clarification above. Ticking the box again on
  an already complete deck keeps it: only the move from “In preparation” to
  “Complete” through a card write removes it. The removal moves to the **server**,
  the only one to compute legality: it applies it on the same write, through `/sync`
  as through the card routes; the device no longer sends a removal by itself.
  Offline, the box stays ticked until sync, like the status (limit of P11).
- On a complete deck, the “proxies allowed” mention of the subtitle is hidden. The
  “Proxies allowed” checkbox of the “Edit” form stays, to be able to allow proxies
  again (clarified by the user the same day).

## Breakdown and delegation

Contract-first order, on the `lot-17-manques` branch. No commit without the user's
“yes”, no outgoing git action.

- **A0, orchestrator.** P1 to P10 settled, branch opened, this plan updated.
- **A1, architecte-contrat.** Confirm that no contract field, route, `/sync` type or
  migration is needed (P1). Check what the offline mirror of the catalogue carries
  of the printings (POD status offline). Write the case table for computing missing
  cards (P2, P3: available copies allocated only once, printings and languages
  together, pending queue included, archived deck excluded). Update the conventions
  of `docs/reference/regles-vtes.md` (missing cards, POD, status labels, status
  after a VDB update) and the error message of `_ensure_can_activate` (P7). For P9,
  set the “complete import” condition in a case table and write the pytest tests of
  `/sync` that establish it: update of an `active` deck without a status patch,
  lines served in two stages, take refused at replay (the deck then stays assembled
  with a proxy: say whether that is acceptable or whether a last patch is needed).
- **A2, frontend-react.** The pure function for missing cards and its tests on the
  case table; the missing cards page (entry from the deck list and from a deck), the
  two exports (P5); the checklist page and its print sheet (P6); the renaming (P7);
  the status kept by `planDeckRefresh` when the import is complete (P9). Vitest
  tests, captures at 390 and 1440 px, print preview.
- **A1 bis, P11 (automatic status), on 10 December 2026.** Design under P11,
  point 6: architecte-contrat (contract, docs, tests; done), then backend-fastapi,
  frontend-react, pwa-offline, qa-tests, and the A5 report. Replaces, for the
  status, what A1 and A2 had done under P9.
- **A3, pwa-offline.** Only if A1 shows a gap in the mirror: otherwise, check that
  both pages open offline on the cached app shell.
- **A4, qa-tests.** e2e against the real back end at both widths: decks with
  proxies, available copies in “Unsorted” and in a binder, missing cards list
  offline, export copied, checklist opened and printed to PDF by Playwright;
  renaming checked on the tabs and the home page. CRAP with no increase,
  `data-testid` census against
  `docs/qa-baselines/testids-lot-import-vdb-cloture.txt`, full suites.
- **A5, devops-deploiement.** v2.3.0 release (versions, changelog) and acceptance
  tests on staging.
- **Close, orchestrator.** The lot's `decisions.md`, `docs/roadmap.md`,
  `docs/README.md`, `docs/CHANGELOG.md`, current state of `CLAUDE.md`.
