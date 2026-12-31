# v2.5.1: loan follow-ups and fixes: plan

> Status: opened on 28 December 2026, after v2.5.0 was released to production; D24 to D29 decided by the user the same day; step A (design) done the same day, C37 to C53 below, contract unchanged in shape (two descriptions), Q8 and Q9 settled the same day as proposed (D30, D31, [decisions.md](decisions.md)); step B (service, #101 and service cases) done the same day; step C done the same day, D24 then the twin of D25; step D done the same day, with D32 to D36 ([decisions.md](decisions.md)); step E to do; D37 (`loan.update` guard, one optional field in the contract) decided and put into the contract on 29 December 2026, line-by-line merge, shared table M1 to M12, cases N44 to N55 and R29 to R41 in [decisions.md](decisions.md); D38 and D39 on 29 December 2026; delivered to production on 29 December 2026 (PR #107 merged into `98bc2d2`, tag `v2.5.1` on the closure commit)
> Lot: follow-ups to Lot 14b (v2.5.1), issues #100 to #106
> See also: [decisions.md](decisions.md), [../14b-prets/decisions.md](../14b-prets/decisions.md), [../14b-prets/plan.md](../14b-prets/plan.md), [../14b-prets/recette.md](../14b-prets/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

v2.5.1 takes up the seven issues opened during the acceptance testing and the release
of v2.5.0. Four come from the Lot 14b acceptance testing (#100 to #103),
two from CI (#104, #105) and one from the deployment (#106). The decisions keep
the Lot 14b numbering, which they continue: D24 to D29, detailed
in [decisions.md](decisions.md).

The contract does not change shape: D24 goes through writes that exist
(`deck_card.upsert`, `loan.update`), and D25 only changes the text of a refusal.
Step A checked it (C46, C53): two descriptions only, no
Alembic revision, no Dexie version, no `/sync` type. Since
2026-12-29, D37 adds an optional field, `base_lines`, to `LoanUpdate`
(hence to `PATCH /prets/{id}` and to `loan.update`), still with no revision,
Dexie version or new type.

## Issues and decisions

| Issue | Subject | Decision | Layers |
| --- | --- | --- | --- |
| #100 | a borrowed card with no deck goes into a deck in one action | D24: everywhere (picker, `+`, “Take from stock”, VDB import) | rules, offline, interface |
| #101 | D12 and D20 refusals readable together | D25: formatted text, D12 counts the lent cards | rules (back end and twin), interface |
| #102 | “Lend” and “Borrow” buttons on a card's sheet | D26: icons, order and style of “My loans”, short labels | interface |
| #103 | Address book on the phone: buttons under the name | D27: buttons on the name's line | interface |
| #104 | `CatalogProvider` after the end of a test | D28: fix the cause | interface, tests |
| #105 | 15 pytest warnings | D28: fix, without a global filter | back end, tests |
| #106 | notes of all the missed versions in the popup | D29: list of releases, reading without a token; “Version history” page from the Account | deployment, offline, interface |
| T10 acceptance test | a replayed `loan.update` erases a return entered on another device | D37: `base_lines`, line-by-line merge, refusal if a line changed by the action has changed elsewhere | contract, back end, offline |

## Steps

Contract-first order, as in Lot 14b. Each step ends with its tests and
an entry in [decisions.md](decisions.md).

1. **A (architecte-contrat).** Design D24: order of sources (available copies first
   or borrowed cards first), writes and their order in one `/sync` batch,
   printing of the proxy created, interaction with D12, D20, D21 and C19, what
   the VDB import and the update from VDB do with a borrowed card, refusal and
   replay. Design the D12 count (D25) and the text of the two refusals, on the
   server side and in the twin, with the case tables
   (`backend/tests/fixtures/lent_deck_cases.json`, `proxy_deck_cases.json`).
   Check that the contract changes only in its descriptions. Open
   questions to put to the user.
2. **B (backend-fastapi).** D25 on the server side (`vtes_rules.lent_deck_issues`,
   `proxy_deck_issues`, `services/loans.py`), and what A plans for D24 on
   replay. #105: the five warnings of `test_schemas_write.py`, then the
   dependencies (Starlette and `httpx`, `anyio`, slowapi), without a global filter.
3. **C (pwa-offline).** D24 offline: client writes in the same
   queue transaction, overlay, twin of D12 and D20 (`loanRules.ts`,
   `proxyRules.ts`, `loanChecks.ts`). D29 client side: `parseReleaseNotes`
   accepts the list and the old object, filters by version (semver) and sorts.
4. **D (frontend-react).** D24 in the four paths; D25 on screen (one
   sentence per line, quantities in bold, form and Synchronisation); D26,
   D27; D29 in the popup; #104 in `CatalogProvider`.
5. **DevOps (devops-deploiement).** D29 in `ops/roles/react_frontend`:
   reading the public releases without a token, list written into
   `release-notes.json` next to the current object, a failed read having no
   effect on the build; `run.ps1 dev -UpdateNote` fixture.
6. **E (qa-tests).** Tests of the three layers, D24 e2e at both widths,
   `data-testid` census (none disappears), CRAP without increase,
   screenshots redone (`docs/qa-baselines/lot14b-d2/`, Address book), staging
   acceptance testing (`recette.md`, to be written).

Then closure: `chore(release): v2.5.1`, release, deployment, readings,
`docs/CHANGELOG.md`, `CLAUDE.md`, `docs/README.md`, roadmap.

## Design from step A (2026-12-28)

Made by the architect on 28 December 2026, on D24 and D25. The numbering follows
that of Lot 14b, which stops at C36. The contract does not change shape: 84
operations on 52 paths, 29 `/sync` types, 10 kinds, no field, no
Alembic revision, no Dexie version. Two descriptions change, those of the
separator of a refusal's reasons (C53). Two points affect usage and are
put as questions, with the proposal applied in the meantime: Q8 (C42) and
Q9 (C45), in [decisions.md](decisions.md).

### What the code does today (survey)

- **Picker** (`useAddDeckCard.ts`, `AddDeckCardForm.tsx`). Copies, “Already
  owned”, the rest in proxy. Owned copies are counted against the available copies of the
  deck's storage place (`useAvailableStock`, hence `availableStock`), where a borrowed
  card never enters (C20). `saveDeckCard` queues the line in proxy then the
  take (P11, `stockTakeWrites`), the permission first when the line adds
  proxies.
- **A table's `+`** (`plusDecision`, `useDeckStockAvailability`). An identical
  available copy: a real one. Available copies of another printing: the choice in the
  detail (`CardLinesDetail`, `addFrom`, or `replaceFrom` and `planReplaceOne` if
  the card plays proxies). Otherwise a proxy if the deck allows them, otherwise
  nothing. No borrowing is read.
- **“Take from stock”, import and update from VDB** (`stockServe/`,
  `vdb/`). Needs per card (`needsFromImport`, `needsFromDeck`,
  `deckRefreshModel.ts`), sources that are the available entries of all
  storage places (`readStockSnapshot`), ordered by `orderSources`, nothing chosen
  in advance (P2), a pure plan (`planStockServe`: `saved`, `dropped`,
  `transfers`, `takes`) that `orderDeckWrites` arranges into one queue
  transaction. `useFreeCopies` and `hasFreeCopies` decide whether the button or the section
  is shown.
- **Offline layer.** `checkLoanWrite` and `checkBorrowing` refuse a
  borrowing for a deck that is absent, archived or without enough proxies of the printing,
  on the projection at the moment of the call; `updateLoan` queues a `loan.update`
  on its own. The overlay applies the proxy variation of a borrowing at the position of
  the operation in the queue (step C2 of Lot 14b). `splitIntoDeck` and
  `unservedLines` (`features/loans/borrowDeckModel.ts`) split a borrowing
  line with no deck and list those that can be put in a deck.
- **Server** (`services/loans.py`). `update_loan` resolves the deck of a borrowing
  line by account, client references accepted through `/sync`
  (`_resolve_served_deck`), computes per deck and per printing the difference
  in copies served over the whole loan (`_borrowing_changes`), refuses an
  entry on a deck that is deleted, archived or without enough proxies
  (`_check_borrowing`, 409), then lowers `proxy_quantity` going through the
  Lot 17 decision and the `/sync` watch (`_apply_borrowing`). A borrowing
  checks neither D12 nor D20. Nothing has to change on the server for D24.
- **Joining refusals.** The server joins with a space:
  `games._check_tournament`, `tournaments.update_tournament` (three blocks, where
  D12 raises before D20 is looked at) and `loans._check_recorded_games`. The
  client too: `LoanRefusedError`, `LentDeckError` and `ProxyDeckError`
  (`loanChecks.ts`). Screens show `action.error` in a paragraph
  (`GameForm`, `TournamentForm`, `GameDetail`, `TournamentDetail`),
  `LoanForm` lists its `problems`, and Synchronisation displays
  `rejection.message` in `rejection-reason` (`RejectedOperations.tsx`, three
  places).

### D24: a borrowed card goes into a deck in one action

**C37. Available copies first.** A borrowed card is offered after the
available copies of the collection, never before: it has to be returned, and
an owned copy stays in the deck after the return. In practice: in
source lists, borrowed cards form a group after all the
storage places; the counters are bounded in this order (`clampedPicks`), available
copies first; “Take all from Unsorted” takes none; the `+`
takes an identical available copy before anything. Nothing is chosen in advance (P2). Between
two borrowed cards, the printing order of `orderSources` (the line's
language, best stocked language, most recent set), then the oldest
loan.

**C38. The proxy takes the borrowed card's printing.** C19 requires the same
printing (card, language, set): the line written as proxy therefore has that
of the borrowing line, and no `deck_card.reprint` is needed. In the
picker, choosing borrowed cards sets the language and set to those
of the borrowing. On `+` and in the detail, a borrowed card of the line's
printing adds to it (q+1, p+1); of another printing, it writes or increases
the line of its printing, like `addFrom`. In the serving form, the
plan treats it like a take: the line of the same printing gives its
proxies first (`takeOnOwnLine`), otherwise proxies of another printing move to
the line of the borrowed printing (`takeOnOtherLines`, q−n and p−n on one side,
q+n and p+n on the other). Only the execution changes: a `loan.update` instead
of a second `deck_card.upsert`.

**C39. The writes and their order.** A single queue transaction
(`Outbox.enqueueAll`), in this order:

- first today's writes (`orderDeckWrites`, or P11 for the
  picker and the `+`): the permission before the first proxy line, the
  lines, where the borrowed card counts as a proxy, the transfers, the
  takes;
- then one `loan.update` per borrowing touched, whose `lines` gives the complete
  list of the loan's lines, split (C40);
- finally, if the deck did not allow proxies before the action and the plan
  leaves none, `deck.update` `proxy_allowed: false` (C42, Q8).

The `loan.update` is the last write of its deck line in the
transaction. A take is a `deck_card.upsert` with an absolute proxy
quantity: queued after the borrowing, it would keep the borrowed card among the
real copies and put the proxy back, so that an owned copy would
return to stock in place of the proxy.

“In the same `/sync` batch” therefore reads as “in the same queue
transaction, in this order”. The transaction usually leaves in one batch, but the
engine cuts the queue into 200 operations without looking at transactions, and the
bisection of a 422 cuts it too (`docs/reference/sync.md`, section “Lot
Import VDB”, “Limite connue”). The order is kept from one batch to the next, and the
guarantee holds (C44).

**C40. A part, several borrowings, a borrowing with several lines.** A
borrowing that covers only a part leaves the rest in proxy, or to the available copies that
the user chose. A borrowing line only part of which goes in is
split in two, like `splitIntoDeck`: the rest with no deck keeps the returns,
the part that goes in has none. Each borrowing is a separate source, and each
borrowing touched receives a single `loan.update` in the transaction, with all
the splits of the action: two `loan.update` computed on the same state
would overwrite each other, `lines` being a complete state. A split towards a deck that the
same printing of the same borrowing already serves is added to that line (`addLine`):
two lines with the same printing and the same deck would get the batch refused with 422.
Untouched lines are rewritten as they are, returns included.

**C41. The borrowing's lines are computed on the state after the deck
lines.** The screen passes intentions (the borrowing, the printing, the number). The
offline layer computes the lines of the `loan.update` and checks them
(`checkLoanWrite`) on the projection augmented with the operations that precede it
in the transaction (`project` is pure): on the earlier projection,
`checkBorrowing` would refuse, since the proxies do not exist yet. A refusal before
the queue refuses the whole action, nothing is queued (`LoanRefusedError`, with its
reasons). The pure functions `unservedLines` and `splitIntoDeck` move down into
`frontend/src/offline/vtes/`, and “Replace with a borrowed card” (D2 of
Lot 14b) picks them up there. The sources are read on the projection from before the
action: a borrowed card that an update from VDB takes out of the deck
in the same transaction (C23) is not offered by that action. It stays
in “My loans”, and “Take from stock” offers it afterwards.

**C42. A deck that does not allow proxies (Q8).** This is the case of every
“Complete” deck since Lot 17, which loses its permission on becoming so.
Proposal applied: the borrowed card is offered to it anyway. The
transaction sets the permission before the line, as today for any
line that adds proxies, then closes it after the borrowing (last write of C39)
if the plan leaves no proxy in the deck. In the picker, without permission,
the copies are shared between owned and borrowed, with no proxy. The
closing only happens for a deck that did not allow proxies before the
action. It does not duplicate D21: the `/sync` watch removes the
permission only from a deck that went from “In preparation” to “Complete” over the batch,
not from a deck already “Complete” at the start of the batch, nor from a deck that stays “In
preparation”. Alternative: not offering a borrowed card to these decks,
just as “For a deck” (D19) offers to add a proxy only to a deck that
allows them.

**C43. D21, D12, D20, D23 and C19.** Nothing changes in these rules:

- D21: the borrowed card counts as real. A deck that allowed
  proxies, “In preparation” at its first write of the batch, and that the action
  makes “Complete”, loses its permission at the end of the batch (`settle_proxy_watch`).
  Offline, the status is not recomputed (a limit from Lot 17). The sentences that
  announce the loss of the permission (`importSheetModel.ts`) count the borrowed
  card as real: the plan's `remaining` already does so, since it
  consumes a replaceable proxy.
- D12: a borrowed card cannot be lent (C20) and does not enter D12.
- D20: the card counts as real if it is in the deck from the first to the
  last day. The day used is the loan's `lent_on`, not the day the card
  enters the deck: nothing dates the assignment without a new column. A
  card assigned during a tournament of several days is therefore counted present
  from the first one. This is already true of “Replace with a borrowed card”
  since v2.5.0, only matters for a tournament in progress, and remains a limit.
- D23 and C23: once in the deck, the card follows “−” and removals
  like any borrowed card.
- C19: the card still only enters in place of a proxy; the action writes
  that proxy itself.

**C44. Refusal on replay and bisection.** Nothing new on the server, each
operation receives its verdict:

- line applied, borrowing refused (`conflict`: not enough proxies any more because
  another write changed the line, deck archived or deleted in the meantime;
  `not_found`: borrowing deleted on another device; `unresolved_client_ref`:
  deck of a refused import): the line stays in proxy, the borrowing has no deck, the
  deck keeps its number of cards. The refusal shows in Synchronisation, and the
  action is redone through “Take from stock” or “Replace with a borrowed
  card”. With C42, the closing of the permission is then refused as
  well (`conflict`, a proxy remains): the deck keeps the proxy and the permission;
- line refused (deck archived): the borrowing is refused in turn, for lack of
  proxies, and nothing moves;
- the same operation replayed returns `replayed`; the same values under another
  key change nothing, `loan.update` being a state;
- a batch cut between the line and the borrowing (200 operations, or bisection of a
  422) gives the same result: the first batch ends with a proxy, so the deck is
  “In preparation” at its first write of the second one, which the watch judges
  as if everything were in one batch;
- inherited limit: `loan.update` rewrites the lines and their returns, last
  write wins. A return entered on another device between the action and its
  replay is overwritten, as for any change to a loan since v2.5.0.
  Guarding against it would require a loan version in the shape, out of scope.

*Amended on 29 December 2026 by D37* ([decisions.md](decisions.md)), after T10
failed on staging: `loan.update` gains `base_lines`, the state of the lines
from which `lines` was computed. The server merges line by line: it rewrites
only the lines the action changed, keeps the others as it has them,
and refuses everything (`conflict`, nothing written) if a line changed by the action has
changed elsewhere since. The inherited limit now applies only to an operation
without `base_lines`, queued by a v2.5.0. The third point remains true: the
same values under another key find the server already in the wanted state,
and are applied without changing anything. A D37 refusal follows the path of the
first point: line in proxy, borrowing as the server has it, closing of
C42 refused.

**C45. On screen.** An offered borrowed card is always shown with
`HandArrowDownIcon`, the “Borrow” icon (D26), the text “Borrowed from
{person}” (`personName`, “…” as long as the address book has not been read), its
printing (language · set) and its number. By path:

- picker: an “Of which borrowed” counter after “Already owned”,
  shown only if the card has borrowed copies with no deck, with
  the hint “Borrowed from Paul: 1 in EN · Third Edition, no deck.”. If
  the borrowing is of a printing other than the chosen one, the hint stays and
  a “Take this printing” button selects it. The availability line
  becomes “Available in collection: 2 copies · 1 borrowed · 1 proxy”;
- `+` and detail of a card: a “Borrowed cards” group after the stock
  copies, one chip per borrowing and printing, “Borrowed from
  Paul · EN · TR · 1”. When the card plays proxies (`replacesProxy`), the
  chip replaces a proxy instead of adding a card, like “Replace with a
  borrowed card”. The `+` never takes a borrowed card automatically: without
  an identical available copy, if there is a borrowed card with no deck, it opens the choice
  (`plusDecision` returns `choose`), where it is offered next to the available copies and
  “A proxy” (Q9);
- “Take from stock”, import and update from VDB: a “Borrowed
  cards” group after the storage places, one row per borrowing and printing,
  “Borrowed from Paul · EN · Third Edition”, a counter like the others. The
  “Take from stock” button also shows when only a borrowed card
  is offered (`useFreeCopies`, `hasFreeCopies`);
- the summary and the feedback of the action: “1 card borrowed from Paul goes into the
  deck in place of a proxy: it stays in “My loans” until it is
  returned.”, or “2 borrowed cards (from Paul, from Marie) go into the deck in
  place of proxies: they stay in “My loans” until they are
  returned.”;
- afterwards, the deck line carries the “borrowed” icon and its number, and “My
  loans” names the deck served, as since v2.5.0.

**C46. D13 amended, with no new shape.** A borrowed card stays outside the
available copies: it cannot be lent, does not count in “Unsorted” nor in
`availableStock`, and draws nothing from the collection. It is offered for
a deck by all four paths, apart from the available copies. The operations are
today's (`deck.update`, `deck_card.upsert`, `deck_card.delete`,
`stock.transfer`, `loan.update`); a borrowing line of `loan.update` that
names a deck by its client reference (import) has been accepted since C28. The
new fields of the offline layer (the borrowings to put into the deck,
for `importDeck`, `refreshDeck`, `serveDeckFromStock` and `saveDeckCard`) are
not in the contract. A v2.5.0 queue replays as it is.

### D25: D12 counts its cards, both refusals are readable

**C47. The D12 count.** For a tournament from `start` to `end` (a single day
without `end`, or if `end` precedes `start`), a line lent from the deck
counts the copies out for at least one day of the tournament. Since a card never
comes back by itself on a line, this is the number out on the first
day on which the line and the tournament overlap: zero if the line is lent
after the last day, otherwise its quantity minus the returns made at the latest
on that first day (`first = max(start, lent_on)`; a card returned on a given day has
come back that day), never below zero. The deck counts the sum of its lines;
D12 refuses as soon as it is positive, exactly when a line runs during
the tournament in the sense of `loan_runs_during` (tested property). The sum counts
twice a copy returned then lent again during a tournament of several
days, on two lines: there is no knowing that it is the same one, and the case is rare.
Copies moved to “Unsorted” by D14 do not count (C7, as
today).

In `vtes_rules.py`: `LentCopies` (loan day, quantity, returns), like
`BorrowedCopies`; `lent_copies_during(copies, start, end) -> int`;
`tournament_lent_count(lines, start, end) -> int`; `lent_deck_issues(event_tier,
start, end, lines: Iterable[LentCopies], label="Ce deck")`, which takes
`LentCopies` instead of `LoanSpan`. `LoanSpan`, `loan_line_closed_on` and
`loan_runs_during` remain, for the “blocked” table and the property. Twin
in `loanRules.ts`: `LentCopies { lentOn, quantity, returns }`,
`lentCopiesDuring`, `tournamentLentCount`, `lentDeckIssues`. The callers
pass the returns of each line: `loans._spans_by_deck` (to be renamed) and
`lentDeckProblems` already read the lines and their returns.

**C48. The text of the two sentences.** Singular for one card, plural beyond;
the deck name stays `name#discriminator`. These are the French refusal texts
(the C50 expression depends on their wording), each followed by its meaning:

- D12, one card: “Grinder#0002 a 1 carte prêtée pendant le tournoi : il ne se
  joue pas en championnat national, en Grand Prix ni en championnat
  continental tant qu'elle est prêtée (avec un proxy à sa place, il ne serait
  pas admis).” (Grinder#0002 has 1 card lent during the tournament: it cannot be
  played in a national championship, a Grand Prix or a continental championship
  while it is lent; with a proxy in its place, it would not be admitted.)
- D12, several: “Grinder#0002 a 3 cartes prêtées pendant le tournoi : il ne
  se joue pas en championnat national, en Grand Prix ni en championnat
  continental tant qu'elles sont prêtées (avec des proxies à leur place, il ne
  serait pas admis).” (3 lent cards, same meaning in the plural.)
- D20, one card: “Grinder#0002 joue 1 carte proxy pendant le tournoi : les
  proxies ne sont pas admis en championnat national, en Grand Prix ni en
  championnat continental (VEKN 4.5). Une carte empruntée ne compte comme
  réelle que si elle est dans le deck du premier au dernier jour du tournoi.”
  (Grinder#0002 plays 1 proxy card during the tournament: proxies are not
  admitted in those three championships. A borrowed card counts as real only if
  it is in the deck from the first to the last day of the tournament.)
- D20, several: the same sentence with “joue 2 cartes proxy”.

The quantities in bold are “1 carte prêtée”, “3 cartes prêtées”, “1 carte
proxy”, “2 cartes proxy”. “Proxy” stays invariable in “cartes proxy”,
as D25 asks. Retroactive D12 keeps its prefix: “Tournoi « Grand Prix
de Paris » : Grinder#0002 a 1 carte prêtée pendant le tournoi : …”.

**C49. One reason per line.** The reasons of one refusal are separated by a
line break (`\n`), on the server as on the client, D12 before D20. On the server:
`games._check_tournament`, the three blocks of `tournaments.update_tournament`
and `loans._check_recorded_games`, hence all the reason lists of a 409
(mono-deck, final deck and standings included). On the client: the message of
`LoanRefusedError`, `LentDeckError` and `ProxyDeckError` (`reasons` and
`problems` do not change). A D20 sentence holds two sentences on the same
line: the line is the reason. A refusal already recorded by a v2.5.0, joined
with a space, is displayed on one line, without conversion. A v2.5.0 app shell
displays the line break as a space, as today.

**C50. Bold without a new field.** The screen splits the message on `\n`: each
line is a block, separated from the next by vertical space. In each line,
it puts in bold (`<strong>`) what is found by the expression
`/\d+ cartes? (?:prêtées?|proxy)(?= pendant le tournoi)/g`, anchored on
“pendant le tournoi”: a number elsewhere (the discriminator, “VEKN 4.5”, the
name of a tournament) is not. A single pure function, for example
`refusalLines(message)`, returns the lines and their pieces, and a component
displays them: game form, tournament form and detail, game
detail (`action.error`), problems of `LoanForm`, and the three
`rejection-reason` of `RejectedOperations.tsx`. The `data-testid` stay on
the same elements; the content of a `<p>` becomes block `<span>`, or the
`<p>` a `<div>`. Its test table is the “messages” section of the two shared
tables (field `strong`), so that the expression follows the server's text.

**C51. A tournament that becomes a championship states D12 and D20 together.**
`tournaments.update_tournament` currently raises D12 alone when both
apply, D20 not being looked at. It now joins the two lists
into a single 409, D12 first, when the level enters the three
championships. The twin already does so (`guardChampionship`, `LentDeckError`
with both series). A change of dates alone judges only D12, as
before.

**C52. Retroactive D12 counts the lines of the written loan.** On the server, one reason
per deck and per tournament, over the lines of the entered or modified loan drawn from
that deck; on the client, `checkRecordedGames` currently gives one reason per line and
is regrouped by deck like the server. The other loans of the deck do not
count: a recorded championship game guarantees that none was running
during that tournament (D12 would have refused it), except after a D14 move
(C7).

**C53. Contract.** Two descriptions change, at step A:
`ErrorResponse.detail` and `SyncOperationError.message` say that the reasons
are separated by a line break. `contracts/openapi.json` is regenerated
(`scripts/export_openapi.py`), then `frontend/src/api-client/schema.d.ts`
(`npm run generate:client`); only these comments change. The
descriptions of the 409s of the game and tournament routes do not quote the
refusal texts and do not change.

### Case table

Rules, shared tables (`backend/tests/fixtures/`), read by both
twins:

- `lent_deck_cases.json`, new “count” section (`start`, `end`, `lines` as
  `{lent_on, quantity, returns}`, `expected` the count): line of 2 with no return,
  2; line of 3 of which 1 returned the day before, 2; line of 2 of which 1 returned the first
  day, 1; two-day Grand Prix, line of 2 of which 1 returned the second day, 2;
  line of 1 lent on the second day of a two-day Grand Prix, 1; line
  lent the next day, 0; line settled the day before, 0; line settled the first
  day, 0; two loans from the deck of 1 and 2, 3; three-day tournament, one
  copy returned on the second day and lent again the same day on another line,
  2 (the sum, C47); over-returned, 0; end before start read as a single day.
  The “blocked” section keeps its shape: each duration is read there as a line
  of one copy, returned on the day of `closed_on`, and `bool(issues)` must equal
  `expected`.
- `lent_deck_cases.json` and `proxy_deck_cases.json`, new “messages”
  section (`tier`, `label`, `lines`, `expected` the exact text, `strong` the
  quantity to put in bold): D12 with 1 and with 3 cards, D20 with 1 and with 2 cards.

Shape of the sections added at step B, which the twin reuses as it is
(dates as YYYY-MM-DD, `end` null for a single day, `returns` as
`[[day, copies], …]`):

- `count`: `{ name, start, end, lines: [{ lent_on, quantity, returns }],
  expected }`, `expected` being the result of `tournament_lent_count`;
- `messages` of the two tables: `{ name, tier, start, end, label, lines,
  expected, strong }`. `lines` are `LentCopies`
  (`{ lent_on, quantity, returns }`) in `lent_deck_cases.json`, and deck
  lines (`{ proxy_quantity, borrowed: [{ lent_on, quantity, returns }] }`)
  in `proxy_deck_cases.json`. The refusal returns a single message, equal to
  `expected`; the C50 expression finds only `strong` in it. `start` and `end`
  are added to the planned fields, since both functions require them.

Service, in a test file of the lot (`backend/tests/test_lot14d_suites.py`
for example). The D24 cases are green as soon as they are written, no server
code changing; the D25 ones become green at step B.

| Case | What is done | Verdict | What must hold |
| --- | --- | --- | --- |
| N37 | new line (1, 1) then `loan.update` that puts the borrowing into the deck, same batch | `applied`, `applied` | line (1, 0), borrowing naming the deck, available copies unchanged |
| N38 | borrowing of 3, 1 of which goes in | `applied` | borrowing line split (2 with no deck with the returns, 1 for the deck) |
| N39 | same card, one available copy and one borrowed card: line (2, 2), take of one copy, borrowing of one | `applied` × 3 | line (2, 0), one owned drawn, one borrowed |
| N40 | import of a legal deck all of whose cards are taken from stock except one, borrowed: `deck.create` by client reference, lines in proxy, takes, `loan.update` naming the deck by its reference | `applied` for each | deck “Complete”, permission removed at the end of the batch (D21) |
| N41 | borrowing of two lines (two cards) put into the deck by a single `loan.update` | `applied` | both deck lines lower their proxies |
| N42 | “Complete” deck without permission: permission, line (1, 1), borrowing, closing (C42) | `applied` × 4 | deck without permission, line (1, 0) borrowed |
| N43 | N40 cut into two batches before the borrowing | `applied` for each | same state as in N40, permission removed at the end of the second batch |
| R22 | proxies removed by an earlier write, then the borrowing; with C42, the closing | `conflict`; `conflict` | line in proxy, borrowing with no deck, permission kept |
| R23 | borrowing deleted before replay | `not_found` | line in proxy |
| R24 | import whose `deck.create` is refused | `unresolved_client_ref` for the line and the borrowing | nothing is written |
| R25 | Grand Prix game with a deck having 2 lent cards and 1 proxy | 409 | `detail`: the D12 sentence (2 cards), `\n`, the D20 one (1 card) |
| R26 | R25 through `/sync` | `conflict` | same message |
| R27 | tournament changed to Grand Prix, D12 and D20 | 409 | a single refusal, both reasons, D12 first (C51) |
| R28 | loan entered after a Grand Prix game, two lines of the same deck (1 and 2) | 409 | “Tournoi « … » : … a 3 cartes prêtées …”, one reason per tournament, separated by `\n` |

### What the following steps have to do

**B (backend-fastapi).** `LentCopies`, `lent_copies_during`,
`tournament_lent_count` and the new `lent_deck_issues` (C47), the sentences of
C48 in `lent_deck_issues` and `proxy_deck_issues`, the “count” and
“messages” sections of the two tables and their tests (`test_vtes_rules_loans.py`,
`test_vtes_rules_proxies.py`, including the two tests that read the start of the
message). `loans._spans_by_deck` and `_check_recorded_games` pass
`LentCopies` (C52). The `\n` separator in the four places of C49, and C51 in
`tournaments.update_tournament`. Cases N37 to N43 and R22 to R28. The tests that
read the old sentences (“a une carte prêtée”, “proxy(s)”) in
`test_lot14b_loans.py` and elsewhere. Then #105.

**C (pwa-offline).** The twin of C47 and C48 in `loanRules.ts` and
`proxyRules.ts`, on both tables; `lentDeckProblems` passes
`LentCopies`; `checkRecordedGames` grouped by deck (C52); the separator in
the three error classes (C49). For D24: the borrowing intentions on
`importDeck`, `refreshDeck`, `serveDeckFromStock` and `saveDeckCard`; the computation
of the lines of `loan.update` (one per borrowing, splits combined, C40) and their
check on the projection augmented with the preceding operations (C41); the
transaction in the order of C39, C42 closing included; a reading of the
borrowed copies with no deck by card and printing (`unservedLines`
moved down from `features/`, with `splitIntoDeck`); the replay tests (cut
queue, refused borrowing) against the fake server, which must model
`loan.update` on a deck. No Dexie version.

**D (frontend-react).** D24 in the four paths (C38, C45): “Of which
borrowed” counter of the picker, detail chips and `plusDecision`, “Borrowed
cards” group of the serving forms and of the plan
(`stockServeSources.ts`, `stockServePlan.ts`, where a borrowed card is
consumed like a take and executed as a borrowing), summaries and feedback, “Take
from stock” button; D25 on screen (C50) through a single function and a single
component, tested on the “messages” section of the tables. Then D26, D27, D29
and #104 according to the plan. No `data-testid` disappears; those added
enter the census.
