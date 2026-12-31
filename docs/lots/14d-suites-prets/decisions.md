# Decisions: v2.5.1, loan follow-ups and fixes

> Status: opened on 28 December 2026; D24 to D29 decided by the user the same day, before any code; step A (design of D24 and D25) done the same day, C37 to C53 in the plan, Q8 and Q9 settled the same day as proposed (D30, D31); step B (service) done the same day; step C done the same day, for D24 then for the twin of D25; D26, D27, D28 and D29 done the same day; step D (interface of D24 and D25) done the same day, then D32 to D36 on the user's feedback; step E (full suite, staging acceptance testing) to do; D37 decided on 29 December 2026 after T10 failed, contract set the same day, then amended the same day (line-by-line merge), service and client done the same day, T10 replayed successfully; D38 (style checks, overflows, npm vulnerabilities) decided and done on 29 December 2026 after T21, D39 (version history from the account menu) the same day; acceptance testing played, T22 on `4d135b5`; delivered to production on 29 December 2026 (PR #107 merged into `98bc2d2`, tag `v2.5.1` on the closure commit)
> Lot: follow-ups to Lot 14b (v2.5.1), issues #100 to #106
> See also: [plan.md](plan.md), [../14b-prets/decisions.md](../14b-prets/decisions.md)

The numbering follows that of Lot 14b, which stops at D23. D13, D19, D21 and
C19, quoted further down, are in [../14b-prets/decisions.md](../14b-prets/decisions.md)
and [../14b-prets/plan.md](../14b-prets/plan.md).

## Settled on 2026-12-28

**D24 (#100).** A borrowed card that serves no deck can go into a
deck in one action, by every path into a deck: the picker, the
`+` of a table, “Take from stock” and the import or update from
VDB. The action makes two writes: a line in proxy, then the borrowing assigned
to the deck in place of that proxy (C19), in the same `/sync` batch and in this
order. D13 is amended accordingly: a borrowed card stays outside the
available copies (it cannot be lent and does not count in “Unsorted”), but it
is offered for a deck. The design (order between available copies and borrowings,
printing, D21) is at step A.

**D25 (#101).** Championship refusals stay sentences, with no new
field in the contract. When D12 and D20 apply together, each sentence
is displayed on its own line, separated from the other by a space. Quantities are
in bold: “N cartes prêtées” (N lent cards) for D12, “N cartes proxy” (N proxy cards) for D20, in the
singular for one card. D12 therefore counts the copies lent from the
deck during the tournament, in the server's rule, in its TypeScript twin
and in the shared case table. The formatting applies to the entry form
and to the Synchronisation screen.

**D26 (#102).** The buttons of a card's sheet take the order, the
icons and the style of “My loans”: “Lend” first, as a primary button,
with `HandArrowUpIcon`, then “Borrow”, as secondary, with
`HandArrowDownIcon`. The labels stay short, since the sheet is about one card. The
home page button takes the “Lend” icon. The `data-testid` do not
change. *Clarified the same day*: “Lend a card”, on the home page, already had
that icon; “Track my loans” keeps its own, `ArrowsLeftRightIcon`, by
the user's decision.

**D27 (#103).** On the phone, the “Rename” and “Delete” buttons of the
Address book stay on the name's line, on the right, the usage counter under the name,
as for the “Me” row. The venue row, renaming mode, the refusals
displayed under the row and the Collection's storage places, which reuse
`.notebook-row__actions`, follow; 44 px targets kept.

**D28 (#104, #105).** Both test defects are fixed at the cause.
`CatalogProvider` no longer updates its state after unmounting, without
a rise in the CRAP score of `update`. The 15 pytest warnings
disappear without a global filter in the configuration; a targeted filter, per
module, is admitted only for a dependency that has no fixed version,
with its reason written down.

**D29 (#106).** The update popup shows the notes of all the versions
published after the device's one, up to the one being installed, from the
most recent to the oldest, each under its title (label and date).
`release-notes.json` keeps the fields of the current object for the deployed
release, which v2.5.0 app shells read, and adds a
`releases` list to it. The `react_frontend` role reads the repository's public releases without
a token; a failed read leaves the popup without notes and no longer fails
the deployment. The client compares versions by their numbers, not by
their text.

*Completed the same day*: the Account screen opens a “Version
history” page from its versions line. The page shows all the releases
of the `releases` list, from the most recent to the oldest, each under its
title, and marks the one running on the device. The list therefore goes up to 50
releases, which covers all those published since v1.0.0. Offline, the
page shows the last copy read on the device or, failing that, says that the
history needs the network.

## Design from step A (2026-12-28)

The architect's decisions C37 to C53 are in [plan.md](plan.md),
“Design from step A”, with the survey of the code, cases N37 to N43 and R22
to R28, and what steps B to D have to do. In short:

- **D24.** Available copies first, a borrowed card next, never chosen
  in advance (C37). The proxy created has the borrowed card's printing, so that
  no printing change is needed (C38). One queue
  transaction: today's writes (permission, proxy lines,
  transfers, takes), then one `loan.update` per borrowing touched, last on
  its line (C39). A borrowing line served in part is split, its returns
  on the part that remains; a single `loan.update` per borrowing, all splits
  combined (C40). The offline layer computes and checks these lines on the
  projection augmented with the writes that precede them, and refuses the whole action
  before the queue in case of refusal (C41). D21, D12, D20, D23 and C19 do not
  change (C43); a refusal on replay leaves the line in proxy and the borrowing with no deck
  (C44). On screen, an offered borrowed card carries the “Borrow” icon
  and “Borrowed from {person}” (C45). D13 is amended with no new shape
  (C46).
- **D25.** D12 counts the copies out for at least one day of the tournament, line
  by line (C47, `LentCopies` and its twin). The text of the two sentences, in the
  singular and plural, is set in C48. The reasons of a refusal are separated
  by a line break, on the server as on the client (C49), and the screen puts in
  bold “N cartes prêtées” and “N cartes proxy” through an expression anchored on
  “pendant le tournoi”, with no new field (C50). A tournament that becomes a
  championship states D12 and D20 in the same refusal (C51). Retroactive D12 counts the
  lines of the written loan, per deck (C52).
- **Contract (C53).** Shape unchanged. The descriptions of
  `ErrorResponse.detail` and `SyncOperationError.message` state the
  separator; `contracts/openapi.json` and `frontend/src/api-client/schema.d.ts`
  are regenerated, only these comments change.

**Added limits.** D20 dates a borrowed card by the loan day, not by
the day it enters the deck: a card assigned during a tournament of
several days counts as present from the first one (already true of “Replace
with a borrowed card” in v2.5.0). An update from VDB does not offer
a borrowed card that it takes out of the deck itself. The D12 count
adds up the lines: a copy returned then lent again during the same
tournament counts twice. A replayed `loan.update` overwrites a return entered
in the meantime on another device, like any change to a loan.
*Lifted on 29 December 2026 by D37*: a `loan.update` carrying `base_lines`
rewrites only the lines it changed, and it is refused if one of them has
changed elsewhere since the action; only an operation without `base_lines`,
queued by a v2.5.0, keeps this behaviour.

## Step B, service (2026-12-28)

`vtes_rules.py` counts the lent cards (`LentCopies`, `lent_copies_during`,
`tournament_lent_count`) and `lent_deck_issues` takes `LentCopies` (C47). The
sentences of D12 and D20 are those of C48. `services/loans.py` passes the
returns of each line (`_spans_by_deck` becomes `_lent_copies_by_deck`), retroactive
D12 counts the lines of the written loan (C52), and the reasons of a 409 are
separated by a line break (C49). A tournament that becomes a championship returns
D12 and D20 in the same refusal (C51). No server code changes for D24.

The shared tables have their “count” sections (twelve cases) and “messages”
sections (two cases each), whose shape is in [plan.md](plan.md). Cases N37 to N43
and R22 to R28 are in `backend/tests/test_lot14d_suites.py`.

Clarifications on the plan:

- the “messages” cases also carry `start` and `end`;
- the two blocks of `update_tournament` that judge D12 then D20 are now
  just one (C51): the separator is written in two places of this service instead of
  three;
- R22 is played with one proxy removed out of two, so that the C42 closing is
  refused too;
- R24 simulates the refusal of `deck.create`, which no ordinary data provokes;
- `_Line.closed_on` was no longer used and goes. `LoanSpan`, `loan_line_closed_on`
  and `loan_runs_during` stay in the rules, read only by the tests
  on the server side.

Counts: the four files touched or added pass (220 tests), as do
`ruff check` and the contract check. The full suite and the CRAP score
are not checked at this step: they are run once all the
work of the version is finished.

## Step C, D24 offline (2026-12-28)

The borrowing intentions (`BorrowIntent`: borrowing, printing, number) come in
through `borrows` on `importDeck`, `refreshDeck`, `serveDeckFromStock` and
`saveDeckCard`. The transaction is composed in
`frontend/src/offline/vtes/loanDeck.ts` (`appendBorrows`): deck writes,
one `loan.update` per borrowing, closing of the permission (C39, C40, C42).
Each `loan.update` is computed on the projection augmented with what precedes it,
other `loan.update` included, so that two borrowings do not replace the same
proxy twice (C41). `unservedLines` and `splitIntoDeck` moved down
there, and `borrowedSources` lists the cards that can be offered. No
Dexie version, no new `/sync` type or shape.

Three choices made at implementation:

- the C42 closing does not apply to import, since the deck does not exist before the
  action: the server removes the permission from a deck that became “Complete” (D21);
- `saveDeckCard` with `borrows` does not write an unchanged line (a proxy already
  there, replaced by a borrowed card);
- `saveDeckCard` with `borrows` queues the take from stock after the proxy line
  (P11) even in a deck without permission, since the action opens it.

## Twin of D25 (2026-12-28)

`loanRules.ts` counts the lent cards (`LentCopies`, `lentCopiesDuring`,
`tournamentLentCount`) and `lentDeckIssues` takes `LentCopies` (C47);
`proxyRules.ts` takes up the sentence of C48. In `loanChecks.ts`, the three error
classes separate reasons with a line break (C49) and retroactive D12 is
grouped by deck (C52). The D12 then D20 order (C51) was already the client's.
The C50 function is `refusalLines(message)` (`offline/vtes/refusalLines.ts`),
which returns reasons made of `{ text, strong }` pieces. The “count”
and “messages” sections of the two tables are read by the vitest tests. No
Dexie version, no new `/sync` shape.

## Questions from step A, settled on 2026-12-28

**D30 (Q8).** A borrowed card is also offered to a deck that does not allow
proxies, as proposed: the action opens the permission before the
proxy line and closes it after the borrowing if nothing stays in proxy (C42).

**D31 (Q9).** The `+` never takes a borrowed card automatically: it opens
the choice, where it appears with the lender's name, as proposed.

The questions, as step A put them:

**Q8. A borrowed card for a deck that does not allow proxies (C42).**
This is the case of every “Complete” deck, which loses its permission on
becoming so (Lot 17). Proposal applied: offer it to it anyway. The
action sets the permission before the proxy line and closes it after
the borrowing, if nothing stays in proxy; one can thus slip a borrowed
card into a complete deck in one action. If the borrowing is refused on replay,
the deck keeps a proxy and its permission, and Synchronisation shows two
refusals. Alternative: not offering a borrowed card to these decks, just as “For
a deck” offers to add a proxy only to a deck that allows them; one would
then have to allow proxies in the deck's editing before the
action.

**Q9. A line's `+` when no identical available copy remains (C45).**
Proposal applied: the `+` never takes a borrowed card automatically.
If one with no deck exists, it opens the choice in the card's detail, where
it appears with the lender's name, next to the available copies of other printings and
“A proxy”. Alternative: when the borrowed card has the line's printing,
the `+` takes it directly (proxy line then borrowing) and the action's feedback
names the lender; one click less, but someone else's card goes in without
having been seen offered.

## D29, popup and version history (2026-12-28)

Delivered without the full suite, which the end of the lot will replay.

- `release-notes.json` keeps the fields of the deployed release, for
  v2.5.0 app shells, and adds `releases` to them. The list goes from the most recent to the
  oldest, the deployed release first, without drafts or pre-releases, and
  holds at most 50 releases. An old single object reads as a list of one
  element.
- The `react_frontend` role reads the releases without a token
  (`files/release_notes.py`, `tasks/release_notes.yml`). A failed read
  deletes the file and the deployment continues. On the front end side, the token is now only
  used for cloning; `fastapi_backend` still sends it.
- The client keeps the versions more recent than the app shell and at most equal
  to the one being installed, compared by their numbers.
- The “Version history” page is at `#/compte/versions` and opens through a
  link on the Account. Its offline copy is in `localStorage`
  (`gurchon:release-notes`), with no new Dexie version.

Three choices by the agent, validated by the user the same day:

1. a failed read shows the device's copy if it has one; “No release
   notes available.” is displayed only failing that;
2. the front end task “Resolve the latest release tag” no longer sends the
   token;
3. the new styles are in `releaseNotes.css`; the
   `.app-update-dialog__subtitle` rules of `index.css` are no longer used and will be
   removed.

Still to check in the full suite: `tests/e2e-real/release-journal.spec.ts`,
which has never passed on a saturated machine.

## D28, pytest warnings (2026-12-28)

The 15 warnings of #105 are fixed at the cause:

- the five in `test_schemas_write.py`: the deprecated field `status` is read under
  `pytest.warns` and has its own test, with the same cases;
- `httpx` is replaced by `httpx2` as a development dependency, as
  Starlette's `TestClient` asks;
- the `anyio.abc.BlockingPortal` alias disappears with the Starlette upgrade from
  1.6.0 to 1.11.2, through `uv.lock`;
- slowapi 0.1.10, its latest published version, still calls
  `asyncio.iscoroutinefunction`. An `ignore` filter limited to the
  `slowapi.extension` module and to that message covers it, with a comment: it will be
  an error under Python 3.16.

The user chose the same day to keep Starlette 1.11.2 rather than
1.7.0, the first fixed version. It is a runtime dependency: it goes
to production with v2.5.1.

Still to check in the full suite: no warning across the whole
suite, and `TestClient` with `httpx2` across the whole suite. A
`filterwarnings` configuration that would fail pytest on any new deprecation is
proposed, not yet enabled.

## Step D, interface of D24 and D25 (2026-12-28)

D24 is on screen in the four paths, with the labels of C45. An offered borrowed
card goes through `borrows`: “Of which borrowed” counter of the picker,
“Borrowed cards” chips of a card's detail, “Borrowed cards” group
of “Take from stock”, of import and of update from VDB. “Take all
from Unsorted” takes none and the `+` makes the user choose (D31).
“Replace with a borrowed card” goes out in a single transaction, without
`deck_card.reprint`. “Take from stock” also shows for a borrowed
card alone. D25 goes through a single component, `RefusalMessage`, which consumes
`refusalLines`.

Feedback D32 to D35, done:

- D32: the counter became `components/CountStepper.tsx`, common to the two
  blocks of the panel;
- D33: “+ A borrowed card” is on the row of “+ A proxy” when the
  card plays proxies, and replaces one (`planBorrowOne`, then
  `serveDeckFromStock`), including of another printing, without
  `deck_card.reprint`. Without a proxy, the row of “Borrowed cards” chips
  stays alone, so as not to offer the same thing twice. A line's `+`
  still unfolds “Replace proxies” (D31);
- D34: the add sheet of Search offers borrowed cards for the choice
  “Deck” only, with the same field as the picker
  (`features/loans/BorrowedField.tsx`);
- D35: the action's summary counts the copies by lender
  (`borrowedSentence`);
- D36: `Stepper` in `row` hides its label and `index.css` removes the field's
  frame. Screenshots before and after: `docs/qa-baselines/v2.5.1/<largeur>/compteur-*`
  (`tests/visual-baseline/v2-5-1-compteurs.spec.ts`).

The e2e `borrowedByPickerThenStock`, `borrowedIntoCompleteDeck` and
`borrowedAddButton` (`support/lot14bPrets.ts`, two widths) pass with the
rest of `lot14b-prets` (36 out of 36), and so do the vitest tests of the files touched.

## User feedback on step D (2026-12-28)

Reviewed on the application in development, in the detail of a card of a deck.

**D32.** The counter of “Replace with a borrowed card” takes the format
of the other counters of the same panel, that of “Newly acquired
cards”: “−”, the number, “+”, without an input field.

**D33.** A card's detail gains a “+” button that adds a borrowed card to the deck,
like “+ A proxy” adds a proxy, next to it. It appears
only if a borrowed card with no deck exists for this card, and goes
through the same action as D24 (a proxy line, then the borrowing assigned to the deck).
It is the row of chips that step D had not put when the card already plays
proxies. *Clarified the same day*: the button appears only on a card
that plays proxies; without a proxy, the row of “Borrowed cards” chips,
which names the lender, is enough, by the user's decision.
*Clarified again the same day*: like the stock buttons since the VDB
import lot, “+ A borrowed card” first replaces a proxy of the card
(`serveDeckFromStock` with `borrows`), without changing the line quantity;
it only adds a copy if no proxy remains to be replaced.

**D34.** The add sheet of Search (`AddSheet`) also offers borrowed
cards with no deck, like the deck picker: D24 covers this path.

**D35.** The action's summary counts the cards by lender as soon as there are
several lenders: “3 borrowed cards (2 from Paul, 1 from Marie) go into
the deck in place of proxies: they stay in “My loans” until they are
returned.”. With a single lender, the sentence stays “2 cards borrowed from Paul
go…”, and “1 card borrowed from Paul goes…” for a single card.

**D36.** D32 extends to all `Stepper` counters in the `row` variant, those of the
loans since Lot 14b: “Return the cards” (`LoanReturnSheet`), the lines
of a loan (`LoanLinesField`), returning from a deck (`ReturnFromDeck`) and
“Replace with a borrowed card”. Their field kept the default style
of an input field (background and frame), which only the `form` variant removes. The
`row` variant takes the format of `CountStepper`: framed “−”, the number without
frame or background, accent “+”; the label, already given by the card name
next to it, is now read only by the screen reader. The fix is made in
`Stepper` and its stylesheet, once and for all.

## `data-testid` census (2026-12-28)

The check against `docs/qa-baselines/testids-lot-14b.txt` reported three
disappearances: `deck-card-convert-count`, `deck-card-proxies-minus` and
`deck-card-proxies-plus`. None is one. D32 moved the counter of
“Replace with a borrowed card” to `CountStepper`, which receives its three
identifiers in an object prop (`testIds={{ minus, plus, count }}`) instead
of three `data-testid` attributes. The tests that target them still pass.

The census did not read this form: it was missing these three identifiers
and the three new ones of `BorrowForDeck` (`deck-card-borrow-*`). It now
counts every literal of a prop ending in `testIds`, in the
`prop` family (`frontend/scripts/testid-census.mjs`, case added to
`testidCensus.test.ts`). The three identifiers thus move from `static` to
`prop`, which a comparison by family reads as a disappearance. The
v2.5.1 baseline, `docs/qa-baselines/testids-v2.5.1.txt` (1309
identifiers), differs from the Lot 14b one only by this change of family
and by additions.

## D37, a `loan.update` no longer undoes a return (2026-12-29)

**Finding (T10 on staging, 2026-12-28).** The phone, offline, puts into
V1 the card borrowed from Marie (D24): `deck_card.upsert`, then
`loan.update` with the complete lines of the borrowing, returns included, taken
from its projection. Meanwhile, the desktop, online, returns that borrowing in
full (`loan.return`, applied). On replay, the phone's `loan.update` is
applied: the return is erased and the borrowing reopens, with no refusal at all.
This was the inherited limit of C44, noted since v2.5.0. The user
decided on 29 December 2026 to lift it in v2.5.1.

**D37.** A `loan.update` that replaces the lines of a loan can say from which
state it started. The server then rewrites only the lines the client
changed, and refuses everything if one of them has changed elsewhere since.

*Amended the same day, by the user's decision*: the comparison is made
line by line, not on the whole loan. A return entered elsewhere on a
line the action does not touch is kept, and the action goes through (former R31,
now N51).

### Shape

`LoanUpdate` gains `base_lines`, optional and non-nullable, with the same shape as
`lines` (a list of `LoanLineWrite`, returns included): the lines of the loan
as the client saw them when it computed `lines`. Both fields
go as they are into `loan.update` through `/sync`. Nothing else changes: 84
operations on 52 paths, 29 `/sync` types, no new refusal code,
no column, no Alembic revision, no Dexie version.

The schema refuses, with 422 (the whole batch through `/sync`), what a correct client
never sends: `base_lines` without `lines`, `base_lines: null`, two base
lines with the same printing and the same source. The checks of
`LoanLineWrite` also apply to the base (two returns on the same day, more
returns than copies). The base may be empty: it describes a state, and a
whole batch refused for a badly described state would cost more than a `conflict`.

A comparison by value rather than a version number: v2.5.1 has
no Alembic revision, and several offline `loan.update` of the same loan
may follow each other in the queue, each carrying the base the previous one
produced. A version number would require the client to predict the one the
server will assign, and it would not say which line changed.

### The rule: a line-by-line merge

**A line's key** is its printing (card, language normalised by
`catalog.normalize_language_code`, set) and its resolved source: storage place
or deck by identifier, “Unsorted” for a storage place omitted on an outgoing
loan, no source for a borrowing with no deck. **Its value** is its
quantity and its returns, compared by day and by quantity, regardless
of their order. Each key is read in three states: the base (`base_lines`), the
target (`lines`) and the server (the lines of the loan at the moment of applying
the operation, after those that precede it in the batch). A key absent from a
state counts there as “no line”.

For each key of the base or the target:

- **same value in the base and in the target**: the client did not touch the
  line. The result takes the server's version, returns included, without
  checking; if the server no longer has the line, it is not there;
- **different values** (line changed, added or removed by the client):
  the server's version must equal the base's, or already the
  target's. The result takes the target, which removes the line if the target does not
  have it. Otherwise, the key is in conflict.

A key that only the server has (line added elsewhere, which the client neither
saw nor removed) is kept as it is.

Consequences, on the requested cases:

- a line added by the client assumes the key is absent from the server, or already
  with the same value;
- a line removed by the client assumes the server still has the base value,
  or no longer has it;
- a line changed by the client and also changed elsewhere is in conflict,
  unless the two changes are the same.

**Equality with the target** was not asked for; I keep it. It
changes nothing in what is written (the server already has the wanted value), and it
avoids three pointless refusals: the same action done on two devices, the
same values replayed under another key, a line that the client removes and
that another device has already removed. The third point of C44 (“the same
values under another key change nothing”) therefore stays true.

**The D24 action.** `splitIntoDeck` splits a line with no deck K (2) into K (1)
and K' (the deck, 1). K is changed and K' added: K must have on the server the
base value, K' must be absent there (or already be what the action writes).
In T10, K received the desktop's return: K is in conflict, the action is
refused, as intended. A split towards a line K' that already serves the deck
(`moveIntoDeck` adds to it) changes K', which must be intact too.

**One conflict refuses everything.** A single key in conflict is enough: `ConflictError`,
409 online, `conflict` through `/sync`, and nothing is written (neither the lines, nor the
person, nor the dates, nor the notes of the same patch). The lines of an action
hang together: applying K' without K would put into the deck a card that the loan no longer
counts.

**The written state is the merge**: the touched lines taken from the target, the
others taken from the server, then the lines that only the server has. The write
order is that of `lines`, then that of the server for the latter.
All the checks that follow bear on this merged state, not on
`lines`: dates (a return before the loan day), draw
(`_check_draw`: available copies of the storage place, real copies of the deck), proxies of the deck served
(`_borrowing_changes` between the server's lines and the merge, then
`_check_borrowing`), retroactive D12. A merge that neither device has
seen can therefore be refused by these rules, with their own reason (R41).

**The base designations** are resolved like those of `lines`: by
account, client references accepted through `/sync` only (a `client_ref`
online remains a 422, as everywhere). A deck is resolved by `refs.resolve_deck`,
whether it is deleted or archived, without the refusals of `_resolve_source` or of
`_check_borrowing`: the base describes a state, it asks for nothing. No
catalogue check on the base. A base line whose designation leads
nowhere (identifier unknown or of another account, client reference never
created or refused, storage place on a borrowing line), or two base lines
that resolve to the same key, are in conflict: the refusal is D37's,
not `not_found`, `unresolved_client_ref` or `invalid`.

**The function.** The merge is a pure function on already resolved lines,
`merge_loan_lines(base, target, current)` in `services/loans.py`, which returns the
merge or the list of keys in conflict, in the order of their first
appearance in `base_lines`, then in `lines`. It is tested on a table
shared with the client (below).

### The message

A single reason, without a line break (C49), that names each line in conflict:

> Ce prêt a changé depuis que cette modification a été préparée, par exemple
> par un retour saisi sur un autre appareil. Ligne qui a changé : Govern the
> Unaligned (EN · Third), sans deck. Rien n'est écrit : relire le prêt dans
> « Mes prêts » et refaire la modification.

In English: “This loan has changed since this change was prepared, for example
through a return entered on another device. Line that changed: Govern the
Unaligned (EN · Third), no deck. Nothing is written: read the loan again in
“My loans” and redo the change.”

In the plural: “Lignes qui ont changé : {ligne} ; {ligne}.” (Lines that changed). A line is written
“{card name} ({language} · {set abbreviation}), {source}”, the
source being “deck {name}#{discriminant}” (like `_deck_labels`), “rangement
{name}” (storage place), “Non rangé” (Unsorted), “sans deck” (no deck) for a borrowing that serves no deck,
or “source introuvable” (source not found) for a base designation that leads nowhere. The
lines follow the order of the keys in conflict. The text does not say what has
changed in the line: the loan read again after synchronisation shows it.

### Order of the checks

The loan (404), the person, then the resolution of the lines of `lines` (404,
`unresolved_client_ref`, 409 for a deleted source deck, 422 for a storage place on
a borrowing), unchanged; then the resolution of the base and the merge (D37);
then, on the merge, the dates, the draw, the proxies of the deck served (D19)
and retroactive D12. On a loan that has not moved, the verdicts of R22 to R24 do not
change. An action computed on an outdated line is refused for that
reason first, rather than judged by rules on a state it has not seen:
a line in conflict whose target would also lack proxies, or
would contradict D12, returns the D37 reason alone.

**Without `base_lines`.** Nothing changes: `lines` is the complete state and replaces
all the lines without this check, last write wins. This is the case
of a queue written by a v2.5.0, which replays as it is, fingerprints
included (N44). It is also that of any `loan.update` without `lines`.

### Settled points

- **A merge with no line at all** (the client removes a line, the others have
  been removed elsewhere) is refused by the service, with the D37 message
  that names the base lines absent from the server: a loan has at least one
  line. The pure function then returns an empty merge, without conflict.
- **A deleted deck on a returned line (2026-12-29).** Since v2.5.0, the
  server refused (409, “Le deck … est supprimé : il ne peut plus prêter de
  cartes.”, the deck is deleted: it can no longer lend cards) any line of an outgoing loan naming a deleted deck, even
  entirely returned: the lines of that loan could no longer be changed, not even
  to correct the date of a return. Fixed in v2.5.1 by the user's
  decision, as for borrowing (N49): a deleted deck is refused only
  on a line that still has copies out (quantity beyond the
  sum of the returns), on creation as on modification. A loan entered
  after the fact, line entirely returned on a deleted deck, is therefore accepted.
  D12 still applies over the period during which the line ran (N56, N57, R42 to
  R44).
- **A source created offline.** The base designates it like `lines`, by its
  client reference (a deck imported in the same queue, a storage place created
  offline), resolved by the log at the moment of applying.
- **A deleted or archived deck.** Archiving a deck changes no loan
  line: nothing special. A deletion moves the non-returned
  copies out of the deck (D14, C23), which changes two lines on the server: that
  of the deck and the one receiving them. An action that touches one of them is
  refused. An action that touches neither does not go through either if it was
  prepared before the device saw the deletion: `lines` still carries
  the old deck line with copies out, and the resolution of
  `lines`, which comes before the merge (“Order of the checks”), returns “Le deck
  … est supprimé” (the deck is deleted). Nothing is written or lost: the action is redone after
  reading the loan again. Judging the deleted deck after the merge would let it through;
  the user chose on 29 December 2026 to keep this refusal. An entirely returned
  line stays on the deleted deck; a base that names it is
  resolved.
- **Changing a line's source** (storage place, or deck) in the form
  removes a key and adds another: both are judged.
- **D12, D19, D21, C19 and C42.** Unchanged, judged on the merge. D37 bears
  only on the lines and their returns; the person, the dates and the notes
  remain last write wins, field by field, the form
  sending only the fields it changes (`patchOf`).
- **A return from the same device earlier in the queue.** It is up to the client to
  build the base on its up-to-date projection, pending operations
  included: a `loan.return` queued before the `loan.update` is in the base,
  and the server applied it just before. The same goes for the effects that the
  server writes on the lines of a loan and that the projection already reproduces:
  deletion of a storage place (`moveInventory`), deck line that drops below
  its lent or borrowed copies (`releaseBeyondDeckLines`, D14, C23).
- **Several `loan.update` in a row.** The base of the second is the state the
  first wrote. If the first is refused and the second touches a line
  the first changed, the second is refused too, by D37; if it touches
  other lines, it goes through.
- **Replay.** The same operation, under the same key, returns `replayed`, the
  log coming before the service. Its values under another key are
  applied without changing anything (equality with the target).
- **What the client does with the refusal.** Nothing new: the verdict removes
  the operation from the queue, Synchronisation shows the reason, and the
  refresh reads the loan again as the other device left it. For D24,
  this is the C44 path: the deck line stays in proxy, the borrowing keeps
  the server's state (no deck, or returned as in T10), and the closing of
  the C42 permission is refused too, a proxy remaining. For the
  form, nothing is written; the loan is read again and the change
  redone.
- **An older server.** A `loan.update` with `base_lines` sent to a
  v2.5.0 receives a 422 for the batch (unknown field), which the bisection isolates. This
  only happens after a server rollback.

### Limits

- The “whole loan” limit of the first version of D37 is removed: only
  a line the action touches can get it refused.
- Lines are not judged together: the merge can form a state
  that no device has seen. The server's rules judge it, with their own
  reason and not D37's. In practice, only the dates can then
  refuse (a `lent_on` changed in the same patch against a return entered
  elsewhere, R41), the other checks being made per line.
- A server effect on a touched line that the projection does not reproduce
  (a deck that the device's reads do not have yet, for which
  `DeckFloor.handles` returns false) gets an action refused that could have gone through. A
  wrong refusal is redone; an erased return went unseen.
- The idea backlog keeps “Optimistic guard by version” for the other
  writes: D37 applies only to the lines of a loan.

### Client side (for the pwa-offline agent)

Every `loan.update` with `lines` queued by v2.5.1 carries `base_lines`. Two
producers:

1. `loanWrite` (`frontend/src/offline/vtes/loanDeck.ts`), called by
   `appendBorrows`, for all the D24 paths (picker through `saveDeckCard`,
   `+` and a card's detail, “Take from stock” through `serveDeckFromStock`,
   import through `importDeck`, update from VDB through `refreshDeck`),
   “Replace with a borrowed card” (`BorrowForDeck`, D19, through
   `serveDeckFromStock`), the add sheet of Search (D34) and “+ A
   borrowed card” (D33). The base is `loan.lines.map(writeLineOf)` of the
   augmented projection, the starting point of the line computation. Base and
   projected server are the same state: the merge equals `lines`, no refusal
   before the queue is possible for D37, and `checkLoanWrite` stays on
   `lines`.
2. `updateLoan` (`frontend/src/offline/vtes/runtime.ts`), sole caller
   `useLoanSubmit` (`features/loans/useLoanSubmit.ts`), the loan
   editing form (`LoanForm`), D19 through the form included. The
   draft is initialised once (`useState`) while the received loan may
   change during typing: the base is the loan the draft started from,
   kept by the form (`patchOf` also compares against it), and `lines` the
   draft. `updateLoan` merges base, draft and projected loan: a key in
   conflict refuses before the queue (`LoanRefusedError`, same text as the server,
   names taken from the projection); otherwise `checkLoanWrite` judges the **merge**, and
   the operation goes out with the base and the draft as they are, the server
   redoing the merge on its own state. Without a base provided, the base is the
   projected loan and the merge equals `lines`.

*Clarification at implementation*: the form sometimes writes before the loan (the
deck served of D19, a new person in the address book). So that a D37 refusal
leaves nothing of these writes, `useLoanSubmit` first calls
`checkLoanBase(prêt, patch)`, which only does the merge and the same refusal, without
queuing anything.

*Addition of 29 December 2026: returned line of a deleted deck.* Since v2.5.0,
the device refused any change to the lines of a borrowing, D24 action
included, as soon as an entirely returned line named a deck deleted since,
whereas the server accepts it (N49). Fixed in v2.5.1 by the user's
decision: `checkBorrowing` judges only the current lines, the projection
keeps the deck of a returned line, and the form prepares a deck only for
non-returned copies. A current line whose deck is missing stays
refused.

*Addition of 29 December 2026: the same line on an outgoing loan.* The projection also keeps
the deleted deck of an entirely returned line of an outgoing loan, on
creation as on modification, without which the screen ignored the correction of a
return. The checks before the queue already drew nothing for such a
line; a current line on a deleted deck stays refused (the user's
decision).

The D23 “−” writes no `loan.update` (`deck_card.upsert` only), no more
than `returnLoan` or `deleteLoan` do.

Also to be done:

- `LoanPatch` and `loanUpdate` (`operations.ts`) gain the base;
- `REFERENCE_FIELDS["loan.update"]` (`references.ts`) reads
  `data.base_lines[].inventory` and `data.base_lines[].deck`, so that the cascading
  refusals of a client reference are grouped;
- the projection (`overlayLoan.ts`, `update`) applies a `loan.update` with a base
  like the server: base and target read by `linesOf`, merge with the lines
  projected at its place in the queue. A key in conflict, or a base
  designation that leads nowhere, and the operation is ignored (the server will refuse it);
  otherwise the lines become the merge, not `data.lines`. Without a base,
  `data.lines` as today. A borrowing returned elsewhere and read again by the
  mirror thus does not show as reopened while waiting for the replay, and a return
  read again on an untouched line is not erased from the screen;
- `describeOperation.ts` does not have to read the base.

**A twin, on a shared table.** D37 is not a game rule, but
the projection must merge exactly like the server, without which the screen
would show a state the server will not write. `sameLoanLines`, planned by the
first version of D37, becomes `mergeLoanLines(base, target, current)` (in
`loanDeck.ts`, next to `writeLineOf`), twin of `merge_loan_lines`. It
takes lines whose key is already canonical (client side: printing,
language in upper case, storage place or deck key, “Unsorted” omitted or named
treated as the same) and returns the merge or the keys in conflict, in the same order as the
server. Both read `backend/tests/fixtures/loan_merge_cases.json`: cases
`{ name, base, target, current, expected }`, a line being
`{ key, quantity, returns: [[day, quantity], …] }` with an abstract key
(`"K"`, `"K'"`), `expected` being `{ merged: [...] }` (compared without order) or
`{ conflicts: [key, …] }` (in order). The message text is not in the
table: the names come from the catalogue on the server and from the projection on
the client; a test on each side checks the template, in the singular and
plural. The table takes at least M1 to M12 below.

### Merge table (pure, shared)

| Case | Base | Target | Server | Expected |
| --- | --- | --- | --- | --- |
| M1 | K 2 | K 2 | K 2 | merge K 2 |
| M2 | K 2 | K 2 | K 2, return 1 | merge K 2 with the return (untouched, the server wins) |
| M3 | K 2 | K 1, K' 1 | K 2 | merge K 1, K' 1 (D24) |
| M4 | K 2 | K 1, K' 1 | K 2, return 2 | conflict K (T10) |
| M5 | K 2, L 1 | K 1, K' 1, L 1 | K 2, L 1, return 1 | merge K 1, K' 1, L 1 with its return |
| M6 | K 2 | K 2 | K 2, M 1 | merge K 2, M 1 (line added elsewhere kept) |
| M7 | K 2, L 1 | K 2 | K 2, L 1, return 1 | conflict L (removed by the client, changed elsewhere) |
| M8 | K 2, L 1 | K 2 | K 2 | merge K 2 (already removed elsewhere) |
| M9 | K 2 | K 2, K' 1 | K 2, K' 2 | conflict K' (added on both sides, differently) |
| M10 | K 2 | K 1, K' 1 | K 1, K' 1 | merge K 1, K' 1 (same action already applied) |
| M11 | K 2, L 1 | K 2, L 1 | K 2 | merge K 2 (untouched, removed elsewhere) |
| M12 | K 2, L 1 | K 1, K' 1 (L removed) | K 2, return 1; L 1, return 1 | conflicts K then L (order of the base) |

Returns compared by day: `K 2, return 1` means two copies of which one
returned on a given day; two returns of the same number on different days
differ.

### Case table (service)

To be coded in `backend/tests/test_lot14d_suites.py`, after R28. The accepted
cases follow on from N43, the refusals from R28. “Elsewhere” is played
by a `/sync` batch or an online route before the action, under another key.

| Case | Situation | Verdict | Expected state |
| --- | --- | --- | --- |
| N44 | T10 without `base_lines` (queue of a v2.5.0): full return elsewhere, then line (1, 1) and `loan.update` that puts the borrowing into the deck | `applied`, `applied` | return erased, borrowing in the deck, line (1, 0): the v2.5.0 behaviour, kept |
| N45 | N37 with a base equal to the state of the loan | `applied`, `applied` | that of N37 |
| N46 | same batch: `loan.return` of one copy out of 3, then line (1, 1) and `loan.update` whose base carries that return | `applied` × 3 | borrowing line split, the return on the part with no deck |
| N47 | N40 followed, in the same batch, by a second `loan.update` of the same borrowing whose base is the `lines` of the first, deck named by its client reference | `applied` for each | both assignments made |
| N48 | equivalent base written differently: lines and returns in another order, language in lower case, “Unsorted” line of an outgoing loan without a storage place while the server carries its identifier, and the reverse | `applied` | the merge equals `lines` |
| N49 | borrowing with an entirely returned line naming a deleted deck, untouched; `lines` puts another line into a deck | `applied` | the returned line keeps its deck |
| N50 | `PATCH /prets/{id}` with an up-to-date base | 200 | the lines of `lines` |
| N51 | (former R31) borrowing of two cards; return elsewhere on line B; the action puts A into a deck, base from before the return | `applied`, `applied` | A in the deck, B keeps the return entered elsewhere |
| N52 | line added elsewhere to the loan (`loan.update` without base, one more printing), then action on another line, base from before | `applied` | the line added elsewhere is kept |
| N53 | the same action done on two devices (same values, another key), the second replayed after the first | `applied`, `applied` | a single assignment, `proxy_quantity` lowered once, deck line (1, 0) |
| N54 | untouched line removed elsewhere, or its quantity changed elsewhere | `applied` | the server's version kept (absent, or at its new quantity) |
| N55 | the N45 operation resent under the same key | `replayed` | state of N45 |
| R29 | T10: full return elsewhere, then line (1, 1) and `loan.update` whose base is from before the return | `applied`, `conflict` | D37 message naming the line with no deck; line (1, 1), borrowing closed with its return, `proxy_quantity` unchanged |
| R30 | R29 on a “Complete” deck without permission (C42): permission, line, borrowing, closing | `applied` × 2, `conflict` × 2 | deck allowed, one proxy, borrowing closed |
| R31 | form: quantity of a line changed by the client, return entered elsewhere on that same line | `conflict` | message naming the line; the return kept |
| R32 | line removed by the client (form), changed elsewhere (return or quantity) | `conflict` | the server's line kept |
| R33 | deck line added by the client (2 copies) while another device put 1 copy of the same borrowing into the same deck | `conflict` | message naming the deck line (“deck {name}#{discriminant}”) |
| R34 | same batch: `loan.return`, then `loan.update` that touches the returned line, base without that return | `applied`, `conflict` | the return kept |
| R35 | two `loan.update` in a row on the same line, the first refused for lack of proxies (R22), the second with a base equal to the `lines` of the first | `conflict`, `conflict` | the second with the D37 message |
| R36 | touched line in conflict, and target that would also lack proxies; then touched line in conflict on an outgoing loan that D12 would refuse | `conflict` | the D37 message alone, each time |
| R37 | base naming an unknown deck, a deck of another account, a client reference never created or a storage place on a borrowing line; two base lines that resolve to the same key | `conflict` | D37 message, the line called “source introuvable” (source not found) for the first ones; neither `not_found`, nor `unresolved_client_ref`, nor `invalid` |
| R38 | R24 (deck of a refused import in `lines`), up-to-date base then outdated base | `unresolved_client_ref` | the resolution of `lines` comes before D37 |
| R39 | `base_lines` without `lines`, `base_lines: null`, two identical base lines | 422 for the batch; 422 online | nothing written |
| R40 | `PATCH /prets/{id}` with two lines in conflict and a `notes` | 409 | `detail`: “Lignes qui ont changé : … ; …”, in the order of the base; neither lines nor notes written, `updated_at` unchanged |
| R41 | form: `lent_on` pushed back to the 10th and a line changed; elsewhere, a return of the 5th entered on another, untouched line | `invalid` (422 online) | “Un retour précède le jour du prêt.” (a return precedes the loan day): the merge is judged, and D37 does not mask this reason; nothing written |

R41 is the only refusal specific to the merge that we know how to provoke. The
draw, the proxies of the deck served and the storage place are judged per line,
hence per key: a line kept from the server does not change what a target
line can take. D12 is judged per source deck, but a single line is enough
to trigger it, on the server as in the target.

## D38, style checks and overflows (2026-12-29)

T21 showed a defect that nothing could catch: a 60-character name
without spaces went outside the “Who” column of “My loans”. CI checked the
TypeScript and the rendering through tests, but not the stylesheets, and no
test measured a width. The user decided on 29 December 2026 to bring
three checks into v2.5.1: Stylelint on the CSS, Prettier on the
CSS only, and an overflow check in e2e. They also decided to fix
all the overflows found, and to add detection of the overlap of
two neighbouring columns.

### Stylelint and Prettier

- `npm run lint:css` runs Stylelint 18 with `stylelint-config-standard`
  (`frontend/stylelint.config.mjs`). Each rule that departs from the
  standard configuration carries its reason in the file. The added rule
  refuses an unknown value (`display: flexx`). The removed rules are writing
  preferences (colour notation, empty lines, quotes),
  plus `no-descending-specificity`, which the order of the per-screen stylesheets
  triggers with no effect on rendering, and `media-feature-range-notation`, because
  `(width <= 439px)` is not understood by Safari before 16.4.
- `npm run format:css:check` runs Prettier 3 on `src/**/*.css`, and on nothing
  else (`.prettierignore`). TypeScript stays outside: formatting it
  would have rewritten the whole front end for no gain.
- Both checks run in the CI job “Style and overflow” and
  in `run.ps1 test` and `run.sh test`.
- The first run found nine duplicated selectors or properties, merged
  in `e5619a1` (for example `.filter-chips`, `.seat-list__sub` and
  `.topbar__actions`, each written twice in `index.css`). The stylesheets were
  formatted in the same commit.

### Overflow check

The check has its two Playwright projects, `overflow` and `desktop-overflow`,
outside `npm run test:e2e`: `npm run test:overflow` runs them, in the job
“Style and overflow” and in `run.ps1 test` and `run.sh test`.

`tests/e2e-real/overflow.spec.ts` (390 and 320 px) and
`tests/e2e-desktop-real/overflow.spec.ts` (1440 px) fill an account with
long data (`seedScreens`): a 60-character name without spaces, a
long sentence, a card and a set with long names, a deck with vampires.
They then walk through the Collection and its storage places, “My loans” and its
log, the lending and borrowing sheets, the detail of a deck and of its
lines, “Take from stock”, the Address book, the Account and Synchronisation
(`walkScreens`). Each screen goes through `expectNoHorizontalOverflow`
(`tests/e2e-real/support/overflow.ts`), which refuses three things:

- a page that scrolls sideways;
- a box or a line of text that goes past the edge of the screen, or of an
  ancestor that clips its content;
- two neighbouring cells of the same row that overlap
  (`measureOverlap`), the T21 defect on desktop.

The check ignores what scrolls sideways by a CSS rule, text truncated
on purpose (`text-overflow: ellipsis`), what is hidden for screen
readers and the content of input fields. It was proven in reverse: a
`white-space: nowrap` put back on the names makes it fail on desktop as on
the phone. The composition rules removed make it fail at 320 and
390 px. The check also counts a line's bin, positioned absolutely, the
icons and the buttons, and reports a text cell crushed to zero
width: without that, a vanished name went unnoticed.

### Fixes

The screens walked through overflowed in several places, all predating v2.5.1:

- “My loans”, the log and the loan sheet (`loans.css`): the
  people suggestions, the name of a borrowing in a deck, the “What”
  column and the header of a loan line;
- list rows, page titles, the sheet header, the filter
  chips, the stock notes and the Address book (`index.css`);
- the composition of a deck in editable mode, at 320 and 390 px. The name
  column fell to zero width: card names disappeared and the
  disciplines went over the `+` button. Under 440 px of section, the name now takes
  a row to itself, above the stepper and the icons. Under 320 px,
  a vampire's disciplines go on two rows. Rows are
  taller than before, and disciplines no longer line up from one card to another.
  The space reserved for the bin is computed from the button size
  (`--row-end-size`), which was biting 2 px into the name;
- “My loans” and the log at 320 px: the T21 fix let the
  “Who” column be crushed to zero width, and the name was written one
  letter per line. Under 440 px, “Lent to …” or “Borrowed from …” now
  takes a line to itself under the card, with the date and the due date
  below. At 390 px, the column otherwise stayed at 65 px: “Marc Lefèvre” took
  three lines there. Two other forms were rejected by
  the user after a trial on screenshots: a horizontal scroll, which
  hides the name without signalling it, and a name cut by “…” after its first
  word, which left ordinary names on three lines.

Everywhere, a word that is too long wraps (`overflow-wrap: anywhere`) instead
of overflowing, and the buttons and icons that follow it keep their size
(`flex: none`).

### Before and after comparison

To check that these fixes change nothing with ordinary data,
`tests/visual-baseline/css-compare.spec.ts` walks through the same screens with
ordinary names and compares the images of the previous CSS with those of the tree, at the
three widths (`npm run test:visual`, instructions at the top of
`compare-css.mjs`). The images are not versioned.

The user asked the same day to make it a CI step, and to
gather the style checks into a fourth job, “Style and overflow”.
On a PR where a `src/**/*.css` sheet differs from the common base, CI
takes the “before” screenshots (the base CSS) then “after” (the head of the
PR), with the same TSX code, the same back end and the same data. It reports without
blocking: table in the job summary, warning and images as an artefact.
It fails only if a build or the walk breaks. A pixel counts beyond a
colour difference of 0.02 (`threshold`), an image beyond 8 pixels
(`maxDiffPixels`), to let rendering noise through.

Result on 56 images, against the CSS of `e5619a1`: 18 differ, two of them
at 1440 px through rendering noise alone (a few pixels at 1/255 or 4/255, which
change from one run to the next). The other 16 are intended, all at 320 and
390 px:

- 8 for the composition of a deck (detail, line with borrowed card,
  “Return”, “Replace proxies”), at both widths;
- 4 for “My loans” and the log, where “Who” moves to its own line;
- 3 sheets at 320 px (suggestions, filled loan, borrowing), for the same
  cause: the sheet is identical, but the “My loans” text that
  overflowed behind it has changed;
- 1 for the cross of a filter chip, which is no longer squashed at 320 px.

On desktop, nothing changes. No ordinary word is cut.

### npm vulnerabilities

`npm audit` reported seven vulnerabilities in the build and
test dependencies (`cross-spawn`, `semver`, `terser`, `minimatch`, `glob`). None of these
packages goes into the served bundle. The lock file (`package-lock.json`) raises
their versions, and the `glob` override goes from `^13.0.6` to `glob` 14.0.9
with `minimatch` 11.0.12, pinned for `workbox-build`. The user preferred
these versions, published for a while, to the latest ones (`glob` 15.0.19,
`minimatch` 11.0.30), too recent.
`npm audit` returns 0. The build, redone in Node 22.24.0 (the VPS one) and in
Node 24, is byte-for-byte identical to the previous one, `sw.js` and its
97 precache entries included.

### Limits of D38

- The check sees only the screens of `walkScreens` and the data of
  `seedScreens`. A screen that is not there, such as games, tournaments or
  statistics, is not checked. To extend it, add a visit to the walk.
- Prettier does not format TypeScript, and Stylelint only reads `.css`
  files: a `style` attribute written in a component escapes it.
- The image comparison sees only what the CSS changes: a layout change
  coming from the TSX is the same on both sides. A screen that only exists
  after the modification is out of reach, the walk failing on the “before”
  side.

## D39, the version history from the account menu (2026-12-29)

The user asked on 29 December 2026, after the branch was deployed to
staging, for a “Version history” entry in the account dropdown menu,
under “Shortcuts”. Until then, the D29 page (`#/compte/versions`) opened
only through a link on the Account screen.

- The desktop menu (`AccountMenu.tsx`, `menu` variant) now reads:
  Account, Shortcuts `?`, Version history, then Sign out under the
  rule. Without “Shortcuts”, the entry follows “Account”.
- The entry leads to the same page as the Account screen link, which does not
  change. Its icon, `ClockCounterClockwiseIcon`, is used by no other
  menu entry. `NotebookIcon` was rejected: it is already used for the
  report of a tournament and for storage places.
- On the phone, the name at the top of the screen leads directly to the Account screen,
  without a dropdown menu. Nothing changes there.
- The identifier `account-menu-releases` is added to the `data-testid`
  census. An addition does not fail the check, and the baseline
  `testids-v2.5.1.txt` stays at 1309.
