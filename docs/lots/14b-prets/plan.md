# Lot 14b: card loans (v2.5): implementation plan

> Status: in preparation since 2026-12-17 on the `lot-14b-prets` branch, opened before Lots 15 and 15b by the user's decision; D1 to D14 decided on 2026-12-17; contract, model and revision R22 laid down at step A1 (architecte-contrat) the same day, C1 to C18; Q1 and Q2 settled the same day (D15, D16); step B1 (loan service) done, commit `75d4d26`; step C1 (offline) done on 2026-12-20, commit `782fecf`; step D1 (interface) done on 2026-12-21, commit `7ef644d`; D17 to D20 decided the same day at its review (borrowing for a deck, proxy check in championships, shortcuts), hence a second pass A2, B2, C2, D2 before E1; step A2 (contract, R22 reworked in place, D20 rule) done on 2026-12-21, commit `c57b9fd`, C19 to C29, questions Q3 and Q4 settled on 2026-12-23 (D21, D22); step B2 (service) done on 2026-12-23, commit `1e7e7d6`; step C2 (offline) done on 2026-12-23, commit `c6cbdab`; step D2 (interface) done on 2026-12-23, commit `f958aba`; step E1 (QA validation) done on 2026-12-23; closure prepared on 2026-12-23, acceptance run on staging still to be played ([recette.md](recette.md)), not in production; D23 decided by the user after closure, on 2026-12-23 (a borrowed card leaving a line kept in the deck leaves a proxy there), hence a pass A3, C3, D3, E2: step A3 done the same day, C30 to C36, without change to the contract or server code (B3 not applicable); questions Q5 to Q7 settled the same day (Q5 and Q7 per the proposal, Q6 against it: the “−” at 1 swaps first), A3 amended accordingly; steps C3 and D3 done on 2026-12-23 and 24, E2 on 2026-12-27; **delivered and put into production on 2026-12-28** (v2.5.0, PR #99, tag on `ed713c1`, staging acceptance run passed: [recette.md](recette.md), decisions: [decisions.md](decisions.md))
> Lot: 14b (v2.5), item 22 of the v2 roadmap (added on 2026-11-29, P2 of Lot 14)
> See also: [decisions.md](decisions.md), [recette.md](recette.md), [../../roadmap-v2.md](../../roadmap-v2.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/modele-donnees.md](../../reference/modele-donnees.md)

## Scope

Keep track of what we lend and what is lent to us: to whom or from whom, the loan
date, the detail, the actual return date and notes. Loans live in
the Collection, under a fictitious storage place, “My loans”; a lent card leaves
the collection temporarily, a borrowed card enters it until it is
returned, and can stand in for a proxy in a deck (D19). A deck that has
lent one of its cards signals it, and can no longer be played in a National
Championship, a Grand Prix or a Continental Championship while the loan runs;
at those three levels, a deck playing a proxy is refused (D20, VEKN 4.5). The
lot replaces the “Lending cards to a friend” idea from the idea backlog.

The lot is v2.5, before Lots 15 and 15b (v2.6) and Lot 16, all to be delivered
before the cut-off towards v3 (V21). It touches all layers: model and
migration, contract, `/sync` and offline mirror, Collection, decks and home,
on phone and desktop.

## What the code does today

A collection entry (`card_copy`) counts copies of a printing
(card × language × set) in a storage place. Nothing marks a copy in
particular: a deck moves no card, it **draws** real
copies from the storage place it takes from (“Unsorted” for all decks). The
available count of an entry is the owned count minus what the live decks
draw from it.

- On the server side, this drawing is computed by `allocated_real`
  (`backend/app/services/stock.py`), called by the write of a deck line,
  by lowering a collection entry, by “Take from stock”, VDB
  import and the change of printing. It counts only decks.
- On the offline side, the per-line projection (`projectStockLines`,
  `frontend/src/offline/vtes/stockLines.ts`) splits the owned count into zones:
  one per storage place (its available count) and one per deck (its drawing). Lot 14
  foresaw loans: one more `ComputedZoneSource` and a variant of
  `ComputedZoneId`, without touching the split.
- The `/sync` journal (`sync_operation`) carries a CHECK on the operation
  types: adding some recreates the table, as R20 did in Lot 14.
- The address book (Lot 8, `player`) already keeps persons per account, with
  creation on the fly from game entry.
- The home screen is still that of v2.4: the Lot 15 redesign comes after this
  lot.

## The user's decisions (2026-12-17)

Copied into [decisions.md](decisions.md).

**D1. Version.** Lot 14b is v2.5; Lots 15 and 15b move to v2.6.

**D2. A lent card leaves the collection temporarily.** It is no longer
available and no longer appears in its storage place, but in “My loans”, until
it is returned. If it is lent from a deck, the deck line keeps it and
carries a “lent” icon.

**D3. The person comes from the address book** (Lot 8), with creation on the fly.

**D4. A lent card comes from anywhere**: from a storage place, including
“Unsorted”, or from a deck. Lent from a deck, it remains counted in the
deck (D2); it is the deck that no longer has it in hand.

**D5. A borrowed card enters the collection**, in the pseudo storage place
“My loans”, until it is returned. It serves no deck (D13): this point
corrects a first draft of D5, which had it serve a deck with a
“borrowed” icon.

**D6. Partial return possible.** All or some of a loan's cards are returned.
The return date defaults to the same day and can be changed on entry as
on editing.

**D7. Offline.** A loan is entered, modified, returned and deleted
offline: new `/sync` types, journal recreated.

**D8. “My loans” is a fictitious storage place** of the Collection, next to the
storage places and the “In a deck” zone: it has no `inventory_id`, it is
computed from the current loans.

**D9. Overdue loans show on the home screen.** A loan whose expected return date
(optional) has passed carries a marker, and the home screen flags it.

**D10. Loans go into the account export** (form 5).

**D11. A loan can be deleted**, current or returned, in addition to being returned.

Then, in answer to questions Q1 to Q3 of the first version of this plan:

**D12. A card lent from a deck stays in the deck for the whole
loan** (Q1). It remains counted there as owned, and not as a proxy: a
card already in a deck has its own life cycle during a loan. The deck carries
the mention “with at least one card on loan”. While one of its loans runs,
it cannot be played in a National Championship, a Grand Prix or a
Continental Championship: data entry refuses it, as it already refuses
multi-deck at those levels (VEKN 3.1.5). The rule comes close to VEKN 4.5, which
does not allow proxies there: without its card, the deck can only be played with a
proxy.

**D13. A card on loan cannot be taken from stock** (Q2). A lent card
is no longer available; a borrowed card is never offered to a deck, neither by
the picker and the `+` of the tables, nor by “Take from stock”, nor by VDB
import.

**D14. A deck line can drop below the number of its lent
copies** (Q3). Those that leave the deck stay lent and take “Unsorted”,
from which the deck took them, as their source. The deck loses the D12 mention
when it no longer has a lent card.

Then, in answer to questions Q1 and Q2 of step A1:

**D15. D12 is judged over the whole duration of the tournament** (Q1, proposal C9
retained). A deck entered in a several-day tournament is refused for the whole
tournament if one of its loans runs on a single one of those days.

**D16. D12 only checks the deck of my row** (Q2, proposal C10
retained). One of my decks played by an opponent is neither checked nor annotated,
as for mono-deck.

Then, at the review of step D1 (2026-12-21), copied into
[decisions.md](decisions.md):

**D17. A card is borrowed, or lent, from its sheet** in the
Collection, without going through “My loans”.

**D18. The home screen carries a “Track my loans” button**, which opens “My
loans”.

**D19. A borrowed card can temporarily belong to a deck**, which
partly goes back on D5 and D13. Closing the borrowing from “My loans” replaces
the card with a proxy in the deck; it can also be returned from its line
in the deck. A borrowed card without a deck is still offered to no
deck, and a lent card is still not available.

**D20. Data entry refuses a deck playing a proxy in a National Championship, a
Grand Prix or a Continental Championship** (VEKN 4.5, re-read on 2026-12-21). A
borrowed card standing in for a proxy counts as a real card.
Until now, game entry did not check proxies.

D21 and D22, answers to Q3 and Q4, are in [decisions.md](decisions.md) and
in the notes of C22 and C26 below. Then, after closure of the lot,
copied into [decisions.md](decisions.md):

**D23. A borrowed card that leaves a deck line leaves a proxy there**
(decided by the user on 2026-12-23, after closure, on reviewing
screenshot 16 of C23). When a deck line that holds borrowed
cards is lowered (the “−” of the composition), the borrowed card leaves the deck and
stays in “My loans”, as C23 did, **and a proxy takes its place**,
as on the return of a loan (D19). The proxy permission is restored to the deck if
it had been withdrawn from it, symmetrical with D21. D23 replaces C23 for this case;
C30 to C36 set its form and scope.

## Design decisions (A1)

Taken by the architect at step A1, on 2026-12-17, on D1 to D14. They
take up the sketch of the first version of this plan and settle the five
points it left “to be specified”: the history of returns (C4), D12
over time (C9), D12 backwards and at replay (C10), the view of “My loans”
(C17), the icons and the deck mention (C18). Q1 and Q2, below, were
settled by the user the same day: C9 and C10 hold as they are
(D15, D16).

**C1. One direction per loan, set at creation.** `loan.direction` is `out` (I
lend) or `in` (someone lends to me) and cannot be modified: switching from one to the other
would change all the drawing rules at once. Each line copies the
direction and the account of its loan, held by a composite foreign key
(`loan_id`, `user_id`, `direction`) to a uniqueness of `loan`: the database refuses
a borrowing line under an outgoing loan, and the line's CHECKs can read
the direction without a join.

**C2. Three tables, all private.** `loan` (the loan: direction, person, date,
expected return date, notes), `loan_line` (a printing, its quantity, its
source) and `loan_return` (a return of a line: a day, a quantity). The
model goes from 33 to 36 tables. `loan` and `loan_line` carry `user_id`;
`loan_return` reads it through its line, like `deck_version_card` through its
version. The person comes from the address book through the composite key (`player_id`,
`user_id`), like a participation (D3).

**C3. The source of an outgoing line, and only of it.** An outgoing
loan line carries exactly one of `inventory_id` or `deck_id`, each through a composite
key to its account; a borrowing line carries neither
(`ck_loan_line_one_source`, `ck_loan_line_source_iff_out`). In the contract,
`inventory` and `deck` are two optional and exclusive designations; both
omitted on an outgoing loan mean “Unsorted”, as everywhere a
storage place has been optional since Lot 14, and the service writes it out in full. One
printing can appear on several lines of a loan, one per source.

**C4. A history of returns, one row per day.** Rather than a returned
quantity and the date of the last return, `loan_return` keeps each return (key:
the line and the day). Three reasons. A partial return followed by another keeps
its two dates, each modifiable (D6); D12 is judged exactly at a past
date, since we know how many copies remained lent each day; a
return is entered as a delta (`loan.return`, C11), which becomes a row
added or increased, without re-reading the state. The cost is one more table, without
`user_id`, deleted with its line. Two returns on the same day on a line
add up: the day is what counts for D12, and the interface shows
no more than that.

**C5. The drawing of a card lent from a storage place.** `allocated_real`
(`backend/app/services/stock.py`) becomes “what the decks that
take from the storage place take, plus the unreturned copies of lines lent
from that storage place”. Everything that reads it inherits this without other change:
write of a deck line, lowering of a collection entry, “Take from
stock”, VDB import, change of printing, transfer between storage places.
The invariant remains that of Lot 14: per entry, drawing ≤ owned. A
lent card is therefore no longer available (D2), is not taken from stock (D13), and
the entry does not go below what is lent.

**C6. A card lent from a deck remains counted in the deck.** Nothing
changes in the collection's counts: the copies remain drawn by
the deck (D12), real and not proxies, and the computed status of the deck (Lot 17) does not
move. A new invariant, held by the service: per deck and per
printing, the unreturned copies lent from the deck do not exceed
its real copies (`quantity − proxy_quantity`). A loan from a deck is therefore
refused (409) when the line no longer has enough unlent real copies. An
archived deck can lend; a deleted deck cannot (409).

**C7. A deck line that drops below its lent copies (D14).** Any
write that lowers the real copies of a deck line (modification, removal,
change of printing, deletion of the deck) moves the surplus onto a line of the
same loan drawn from the storage place the deck takes from (“Unsorted” today),
created or increased; the original line drops by as much, or disappears if it
keeps nothing. The most recent lines give way first (loan date
descending, then identifier), and only unreturned copies
move: the returns stay on the original line. The move never
creates an overdraw: what the deck stops drawing from the storage place
covers what the loan line takes there. The other reading, a minimum computed on
the fly without writing anything, is rejected: raising the deck line again would
silently attach to it cards lent in the meantime from the storage place.
Known limit: after a move, D12 no longer sees, for past dates,
the copies moved (they are no longer lent from the deck).

**C8. A borrowed card is not a `card_copy`.** It exists only through a
current borrowing line. The allocation does not see it, no deck takes it
(D13), and the Collection's projection adds it in the “My loans” zone,
outside the available count. Proposal for C1 and D1: the “My loans” zone counts the
unreturned copies of all current lines, outgoing (all
sources) and incoming; a storage place's zone keeps its available count (already reduced
by the loans leaving it, C5); a deck's zone counts its real copies minus its
lent copies, the latter marked “lent” on the deck line (D2).

**C9. D12 over time.** A tournament is played with a deck entered for its whole
duration: the rule is judged over the period of the tournament, from `start_date` to
`end_date` inclusive (a single day without `end_date`), in calendar dates, with no
time-zone question. A line lent from a deck runs from the day of the loan,
inclusive, to the day of the return that settles it, exclusive: a card returned one day is
back that day, in time for a tournament that same day. A partial return settles
nothing, a single copy still lent is enough. The deck is refused if one
of its lines runs at least one day of the tournament, in a National Championship, a
Grand Prix or a Continental Championship. Pure functions in
`vtes_rules.py` (`LENT_DECK_FORBIDDEN_TIERS`, `LoanSpan`,
`loan_line_closed_on`, `loan_runs_during`, `lent_deck_issues`), shared case
table `backend/tests/fixtures/lent_deck_cases.json`, TypeScript twin at
step C1. The levels are those of multi-deck, but the constant is separate:
one can change without the other. Variant of Q1: judge on the day of the
game.

**C10. Where D12 is checked, and its verdict.** On every write that can
break it, like mono-deck: creation and modification of a
tournament game, for the deck of my row, including when the game enters a
tournament; modification of a tournament that changes its
level or its dates; and backwards, every
loan write that extends a loan from a deck over an already
recorded game (creation, earlier `lent_on`, line added, return removed or
delayed). The refusal is a 409, verdict `conflict` through `/sync`, like anything that the
games already entered contradict: no new error code. A return,
which only shortens a loan, checks nothing. Only the deck of my row
counts, as for mono-deck: a deck I lend to an opponent for the
game is not checked (Q2).

**C11. Four `/sync` types and six routes.** `loan.create` (a `client_ref`,
the body of `POST /prets`, without upsert), `loan.update` (`loan` designated by
`loan_id` or `client_ref`, body of `PATCH`), `loan.return` (same designation,
body of `POST /prets/{id}/retours`) and `loan.delete`. Resource kind
`loan`, column `loan_id` in the journal. `loan.update` with `lines` replaces
all the lines and their returns (a desired state); it is the only way to
correct a return. `loan.return` is a delta, like `stock.transfer`: “these
copies come back that day”, which keeps two returns entered on two
devices, where two complete states would overwrite each other. A line is designated by
its printing and its source, as on entry; there is no line
identifier in the contract, because a line created offline has none. Routes,
under the new prefix `/prets` (in `API_ROUTE_PREFIXES`): `listLoans`,
`createLoan`, `getLoan`, `updateLoan`, `deleteLoan` (204, never refused for
a rule, D11) and `returnLoan` (200, the loan re-read). The contract moves to 84
operations on 52 paths, 29 `/sync` types and 10 kinds.

**C12. Reading a loan.** `LoanRead` gives the lines, each with its
source, its returns (by ascending date), `returned_quantity` and the card
(`CardSummary`). The list sorts outgoing loans then borrowings, and within
each direction those running before those returned, by loan date
descending then identifier. No field depending on the day: lateness (D9)
is computed on the client, at its local date, like the whole offline
projection. No field added to the reading of a deck either: the client counts
a deck's lent copies from its mirror of loans.

**C13. The person.** `PlayerRead` gains `loan_count` (loans that designate them,
current or returned, 0 until B1). A person who has a loan cannot be
deleted (409), like a venue that has games; their loans are deleted first.
“Me” does not lend to “Me”: 422, verdict `invalid`.

**C14. The account export, form 5 (D10).** `AccountExport.loans`, each loan
with its lines and their returns; a line names its source like the rest of the
file (a storage place by its name, a deck by its identifier in the
file). `ACCOUNT_EXPORT_FORMAT_VERSION` moves to 5 from A1: no loan can
exist before B1, and the empty list is the right answer until then.

**C15. R22 without conversion.** Revision `d4b7e2a9c615` creates the three tables
and recreates the journal by hand, like R21: `loan_id` added, four types and
one more kind in the CHECKs, rows copied identically. The upgrade renders
offline. The downgrade refuses, before any modification, as soon as a loan
exists or a loan operation is journalled; otherwise it gives back the
R21 journal to the character. It does not render offline.

**C16. Compatibility.** No existing shape changes: a queue waiting
on a v2.4 device replays as is. A v2.5 queue that reached
a v2.4 server would see its `loan.*` operations refused with a 422 for the whole
batch, isolated by the client's bisection; going live deploys the
server before the client, as with every lot.

**C17. The view of “My loans” (proposal for D1).** Outgoing loans, then
borrowings; within each direction, current then returned; among current loans,
overdue ones first, then by expected return date, those without a date at the
end. A loan shows its person, its date, its expected return date and its
lines; returning, modifying and deleting start from it.

**C18. Icons and mention (proposal for D1).** “My loans” takes an icon
that is neither one of the 32 of a storage place (`handshake` is one of them) nor those
of the existing zones: Phosphor's `ArrowsLeftRight`. A deck line some of whose
copies are lent carries `HandArrowUp` and their number. The mention “with at
least one card on loan” goes under the deck name, next to its status,
in the list as in the detail.

**Rules at step B1, without contract.** An expected return date or a return
before the loan day is a 422 (`invalid`) from the service, not the schema: through
`/sync`, a schema refusal would make the whole batch fail (decision of 2026-10-29).
Deleting a storage place moves its lent lines to “Unsorted”,
with its entries (P6 of Lot 14). Changing a deck's storage place does not touch
its lent lines, counted in the deck wherever it takes from.

## Design decisions (A2)

Made by the architect at step A2, on 2026-12-21, about D17 to D20. D17 and D18 ask
nothing of the contract (C29). D19 and D20 add no route, no `/sync` type and no
column: one CHECK changes in R22, reworked in place since it is not in production,
and D20 has its pure functions. Two points touch a decision of the user's and are
put as questions, with the proposal applied in the meantime: Q3 (C22) and Q4 (C26).

**C19. A borrowed card enters a deck through its loan line, in place of a proxy.**
A borrowing line designates at most one deck (`deck`, like an outgoing line), never
a storage place: the CHECK `ck_loan_line_source_by_direction` replaces
`ck_loan_line_source_iff_out` (outgoing: exactly one source, with
`ck_loan_line_one_source`; borrowing: no storage place, a deck or nothing). The card
serves the deck line of the **same printing** (card, language, set) and replaces
proxies there: the line must have at least as many as the borrowing has unreturned
copies, across all the lines of the loan (409 otherwise). It does not add a copy to
the deck: D20 speaks of a card that takes the place of a proxy, and the return
replaces it with a proxy (D19). To play a card one does not have at all, add it as a
proxy then borrow it; for a printing other than that of the proxies, the client
first changes the printing of the proxies (`deck_card.reprint`, unrestricted since
Lot 18), in the same batch. The deck belongs to the account (404), and is neither
deleted nor archived (409): an archived deck no longer changes composition. Two
actions, with no new type: a new borrowing for the deck (`loan.create`, from the
entry of a borrowing or from the deck line); a current borrowing that moves into the
deck (`loan.update`, the line without a deck split in two). Entry checks neither D12
nor D20.

**C20. The deck line counts the borrowed card among its real cards.** On
entry, `proxy_quantity` drops by the unreturned copies; `quantity` does not
change. Two other representations are rejected: a
`borrowed_quantity` column on `deck_card` (one more migration, and a piece of data to
keep in duplicate), and an unchanged `proxy_quantity` whose status would be computed
by reading the loans (the Lot 17 status, the checklist and D20 would all have to
read the loans). Here, the status, legality, the checklist and D20 read
`proxy_quantity` as before, and no read field is added (C12 holds:
the client counts a deck's borrowed cards on its mirror of loans). In
exchange, three service invariants, per deck and per printing:

- unreturned borrowed ≤ real cards of the line (`quantity - proxy_quantity`);
- lent from the deck ≤ **owned** real cards, `quantity - proxy_quantity -
  borrowed`: a borrowed card is not lent (C6 amended);
- the line draws from the deck's storage place its owned real cards, not its
  borrowed ones: `stock.allocated_real` removes `loans.borrowed_in_inventory_decks`,
  and the write of a deck line (`_check_allocation`, `_check_acquisition`)
  counts owned real cards.

The deck is “Complete” during the borrowing if it is legal and without any other proxy:
the borrowed card counts as real (D20). Played versions (Lot 8) only
keep the quantity per card, without proxy or printing: a borrowing does not
create any and does not change them.

**C21. When the card leaves the deck, a proxy comes back.** A return
(`loan.return`), a deletion (`loan.delete`) or a modification
(`loan.update`) that sends borrowed copies out of a deck raises
`proxy_quantity` by as much; the line keeps its quantity. Never refused for a
rule (like D11): neither on an archived deck, nor for the proxy permission
(C22). Every write that changes `proxy_quantity` touches `deck.updated_at`, so
that the client re-reads the deck after synchronisation.

**C22. A deck holding a borrowed card keeps its proxy permission
(Q3).** Without a rule, a deck made “Complete” by a borrowing would lose
`proxy_allowed` at the next card write (Lot 17, P12), and the return
would put a proxy back into a deck that no longer allows them. Proposal
applied: for the withdrawal of the permission, and for the refusal of
`proxy_allowed: false`, the borrowed copies of a deck count as
proxies (`_proxy_total` increased by the borrowed ones, at step B2). The invariant
becomes “a deck that plays a proxy or holds a borrowed card allows
proxies”. Entry and exit of a borrowing leave the sum of proxies plus
borrowed unchanged: they never decide the withdrawal and do not enter
the `/sync` watch (`begin_proxy_watch`). For safety, an exit that puts
proxies back restores `proxy_allowed` if it was missing (a net, with no known case
leading there). Variant rejected: withdraw the permission during the borrowing and
restore it on return, without the user having asked for it.

> **Replaced by D21 (2026-12-23).** The user retains the variant: the
> borrowed card counts as real for the withdrawal of the permission (Lot 17,
> P12), and the return that puts a proxy back restores the permission automatically.
>
> *Note of step B2 (2026-12-23).* Applied thus: neither `_proxy_total` nor the
> 409 of `update_deck` counts borrowed cards; the entry of a borrowing into a
> deck goes through `_status_before_write` and `_drop_proxy_on_completion` like a
> line write, hence through the `/sync` watch (`begin_proxy_watch`,
> `settle_proxy_watch`); an exit (return, deletion, modification) restores
> `proxy_allowed` automatically. Through `/sync`, the sequencing is judged on the result
> of the batch: entry then return of the same card in one batch leaves a deck “In
> preparation” with its permission; return then entry on a deck “Complete”
> thanks to the borrowing leaves it “Complete” with the permission restored by the
> return (no move from “In preparation” to “Complete” over the batch). Cases
> N21 (three cases, two through `/sync` and one online) and R19 changed
> verdict accordingly.

**C23. A deck line that drops below its borrowed cards (symmetrical with D14),
and deletion of the deck.** Every write that lowers the real cards of a line
(modification, removal, change of printing, deletion of the deck) goes
through `release_beyond_deck_line`, in two steps. First the borrowed: those
the line no longer holds leave the deck, onto a line of the same borrowing without
a deck, created or increased, the most recent borrowings first; the borrowing
still runs, the card is in “My loans”, and no proxy is put back,
since it is the line itself that dropped. Its returns stay on the original
line, as in C7. Then D14, as before, against the owned real cards that
remain. Borrowed cards keep their place ahead of lent ones: they are in the
deck, lent ones are not, and a lent one that moves to “Unsorted” changes
nothing in the deck. On deletion, the frozen list (`deleted_deck_card`) keeps the
line as it was; known limit: it counts as real the
borrowed copies that have just left.

> **Refined by D23 (2026-12-23, after closure).** For a write of the
> composition that keeps the line in the deck, the borrowed card that leaves
> leaves a proxy in its place, and the proxy permission comes back (C30 to C33).
> The server mechanism described here does not change: it is the client that writes
> the proxy into the line, “−” at 1 included (Q6). C23 holds for the explicit removal of the line,
> the change of printing, the deletion of the deck, the import and update
> from VDB, and every write through the API or `/sync` (C33). Order of
> exit, to remove an ambiguity: owned cards leave the line before
> borrowed ones; “first the borrowed” designates the order of the two passes
> (borrowed, then D14's lent), not the exit order (C32).

**C24. Returning from the deck line is `loan.return`.** The borrowing
line is designated by its printing and the deck it serves (`deck`), like
a line lent from a deck (C11): no new route or type. A deck
line served by several borrowings needs as many (one per loan), the client
offering the choice. “Close the borrowing” from “My loans” is the same
operation on all running lines.

**C25. D20, a VEKN rule as pure functions.** In `vtes_rules.py`:
`PROXY_FORBIDDEN_TIERS` (the three championships, a constant separate from those of
multi-deck and D12), `BorrowedCopies` (a borrowing line: day, quantity,
returns), `DeckProxyLine` (a deck line: today's proxies and its
borrowings), `borrowed_outstanding`, `borrowed_throughout`,
`tournament_proxy_count` and `proxy_deck_issues`. Like D15 for D12, the rule
looks at the whole tournament: a borrowed card only counts as real if
it is in the deck from the first to the last day, borrowed at the latest on the
first day and not returned at the latest on the last (returned on the last day, it
left that day). Per line: today's proxies, plus borrowed cards
still held, minus borrowed cards present the whole tournament, never below zero. Shared
case table `backend/tests/fixtures/proxy_deck_cases.json`, green from A2
(`tests/test_vtes_rules_proxies.py`), TypeScript twin at step C2. The
message names the deck, the number of proxies and VEKN 4.5. Refusal as 409,
`conflict` through `/sync`, without a new error code.

**C26. Where and when D20 is checked, and against what state (Q4).** Only the deck of
my row, like D12 (D16). The check is done when the pair (deck of my
row, tournament) is new:

- creation of a tournament game;
- modification that brings the game into a tournament, moves it to another
  tournament, or changes the deck of my row;
- modification of a tournament whose level **enters** the three
  championships: all my games of the tournament.

Nothing is checked by: a modification that keeps the pair (notes, date, round,
my VPs through the table with the same deck), a tournament whose dates alone
change or that moves from one championship to another, a loan write (a
return is never refused, and D20 has no backwards check, unlike
D12), a deck write (no retroactive check). D20 is judged against
**the current state** of the deck's lines (frozen for a deleted deck) and against
the history of its borrowings: played versions do not keep proxies.
Known limit: a championship game entered afterwards with a deck that has
gained proxies since is refused, and a game whose deck has lost its
proxies since passes. Games already in production, perhaps played with a
deck with proxies, remain as they are and remain modifiable as long as the pair
does not change.

> **Refined by D22 (2026-12-23).** No retroactive check: a game
> of a tournament already over (last day passed) does not check D20. The limit
> above therefore only matters for a tournament in progress or upcoming.
>
> *Note of step B2 (2026-12-23).* Applied in `loans.proxy_deck_problems`,
> hence for the three triggers (creation, game modification, tournament
> level): a tournament is over when `end_date` (failing that `start_date`) is
> strictly before the server's UTC day (`loans._today`, replaceable in a
> test). On the last day itself, the tournament is checked. D12 is not
> concerned. C27 is applied: `games._is_new_pair` decides, for games, the
> joint check of D12 and D20.

**C27. D12 under the same trigger as D20, for games.** B1 judges D12 on
every modification of a tournament game (`games._check_tournament` receives my
round each time), while the offline layer (C1) only judges it if the
table or the tournament changes. Proposal for B2 and C2: D12 and D20 are judged
together, for games, when the pair is new (C26). Nothing changes
for a user, since a loan is already checked backwards (C10), except
that a correction of notes is no longer refused after a D14 move
(limit of C7). Tournaments keep their D12 trigger (level or dates).

**C28. Compatibility.** No new type, route or field: the
contract stays at 84 operations on 52 paths, 29 `/sync` types and 10 kinds, the
journal does not change. The only widened shape is `deck` on a borrowing
line, until now refused by the schema; no published client sends it.
R22 is not in production: its CHECK is reworked in place, without a new
revision (upgrade, downgrade and upgrade again tried on a fresh database; the
development database, without a loan, downgraded to R21 then upgraded again identically).
The export stays in form 5: a borrowing line names its deck by `deck_id`,
a field already present. D20 adds a reason for `conflict` to `game.create`,
`game.update` and `tournament.update`: a championship game played with a
deck with proxies, entered offline in v2.4 and still in the queue at the update,
would be refused at replay and would remain visible in Synchronisation. The case is
unlikely (the queue empties at each sign-in) and accepted.

**C29. D17 and D18 ask nothing of the contract.** Borrowing or lending from
a card's sheet queues the same `loan.create`, prefilled; “Track my
loans” opens `#/collection?rangement=prets`.

## Design decisions (A3)

Taken by the architect at step A3, on 2026-12-23, on D23. No route,
`/sync` type, field or column: the client already knows how to write
a proxy and put the permission first, and the server already knows how to send
a borrowed card out of a line that no longer holds it. The cases of the step
are green from A3 on the current server. Three points touching the scope of
D23 were put as questions, Q5 (C30), Q6 (C33) and Q7 (C31), and settled
by the user the same day: Q5 and Q7 per the proposal, Q6 against it
(the “−” at 1 swaps first). The text below follows these answers.

**C30. The client decides the swap, the server applies the line written.**
A line write remains a desired state (`deck_card.upsert`, absolute quantity and
proxies). The composition's gesture computes its write as before
(`lowerLine` for the “−” of a line, `partWrite` for a part). If this
write keeps the line in the deck and would send `L` borrowed cards out of it
(`L` = borrowed minus real cards of the write, never below zero), the client adds
to it `L` copies and `L` proxies. A “−” on a line (q, p) without
owned cards, that holds borrowed cards, therefore writes (q, p + 1) instead of
(q − 1, p). The real cards of the write do not change: the server sends out the
same `L` cards as before, by C23 unchanged (line of the same borrowing without a deck,
most recent borrowings first, returns left on the original line),
and the line keeps the proxy the client wrote. The borrowing still runs, the
card is in “My loans”. Variant rejected: let the server decide (the
client would send (q − 1, p), the server would write (q, p + 1)). The server
would rewrite one desired state into another; an update from VDB or an API
call aiming at a number of cards would no longer reach it; and nothing, in
the shape of the operation, distinguishes a “−” from an intended lowering.
Consequence intended by D23, confirmed by the user (Q5): as long as the
line holds borrowed cards and no more owned ones, the “−” does not lower
the total, it swaps. The “−” at 1, which removed the line (P4), is read as
an emptied line, (0, 0), and follows the same rule (Q6): a borrowed line (1, 0)
writes (1, 1), and only the next “−”, on a line that no longer
holds a borrowed card, removes it.

**C31. The permission goes first, in the same queue transaction.**
Since Lot 17 (P12) and the VDB import lot, the client queues a `deck.update`
`proxy_allowed: true` just before any line write that adds
proxies, even if the mirror says the deck is allowed (`saveDeckCard`,
`frontend/src/offline/vtes/runtime.ts`; [sync.md](../../reference/sync.md),
“What the client must do”). The C30 swap inherits it without new
code: a deck that the borrowed card had made “Complete”, and that
lost the permission (D21), gets it back in the same write. Safety:

- the two operations are in one queue transaction, in this order, and
  each has its own verdict. The permission applied without the line (line
  refused, or queue cut between the two at 200 operations) leaves a deck
  allowed without one more proxy, never a proxy without permission. The line
  alone, on a deck without permission, would be refused as `conflict` (R21);
  the client does not send it that way;
- the Lot 17 watch withdraws nothing: the deck ends the batch with a proxy;
- offline, the projection applies the permission then the line, and the C23
  pass of `releaseBeyondDeckLines` sends the borrowed card out like the
  server;
- at replay, the same operation returns `replayed`, and the same values under
  another key send no more cards out (N33).

Variant rejected: a server rule that would accept, on a deck without
permission, the proxies replacing outgoing borrowed cards, and
would restore the permission automatically, like D21's return. It would require
server code for a case the client already covers, and a second way
of allowing proxies. D21's return is a loan operation, which does not
target the deck; D23's swap is a write of the deck, which follows the
rule of deck writes. The permission only comes back if a proxy takes
the place of a card: a removed line that held borrowed cards does not
restore it (Q7, confirmed by the user).

**C32. The order of exit does not change.** The “−” keeps the proxies and lowers
the real cards (`lowerLine`, since the Deck display lot); among the real cards,
owned ones leave first, and go back to stock, the line dropping by one
copy. A borrowed card only leaves if the line has no more owned cards,
and only then does D23 come into play. A line (3, 0) holding one borrowed
card and two owned therefore goes down to (2, 0) at the first “−”, the borrowed
card staying. This is already the order of C23 (the line's real cards cover
its borrowed ones first). D14 and D23 do not meet on the same “−”:
cards lent from the deck do not exceed owned ones (C20), and the swap
only happens at zero owned.

**C33. Where D23 applies.** To every write of a deck's composition,
except the explicit removal of the line: the “−” of a line, **at 1 included**
(Q6, which then removes the line only if it no longer holds a borrowed
card), the “−” of the “owned” part when the line reads as two
parts, and the removal of that part (“Remove the owned copies from the
deck”), which leaves the proxies. C23 holds, with no proxy put back:

- the explicit removal of the whole line, by its button (“Remove … from the
  deck”, `deck-card-detail-remove` in the detail): the card is being asked to
  leave the deck, and there is no line left to put a proxy on. The notice at the top
  of the composition, decided on 2026-12-23 for a removed line, now only
  shows there: the “−” at 1 no longer leads to it with a borrowed card (it swaps),
  and the “−” that then removes a line already swapped sends no
  borrowed card out, hence no notice;
- the change of printing (Lot 18): it is the copies of the other
  printing, taken from stock, that take the place; one more proxy
  would double the card;
- the deletion of the deck;
- VDB import and update from VDB: the line must have the number in
  the list (P7 of Lot 9);
- every write through the API or `/sync`: the server applies the line as
  it is written. A client that wants D23 writes the C30 form, the permission
  first.

“Return” from the deck line (C24) and the return from “My loans”
remain D19 and D21: a return, not a swap.

**C34. Status, D12, D20, D21, D22.** After the swap, the line plays a proxy:
the deck is “In preparation” (Lot 17), on the server as soon as written, on
the device at the refresh that follows synchronisation (the status is not
recomputed offline, Lot 17 limit). This is the symmetric of D21: the
borrowed card had made the deck “Complete” and withdrawn the permission,
the swap gives back both (N32). D20: the deck plays a proxy, a
new pair (deck of my row, tournament) in a National Championship, Grand Prix
or Continental Championship is refused, except for a tournament that is over (D22, N34).
Limit, like C7 for D12: the card that left moves to a borrowing line without
a deck, and D20 no longer sees it in the deck for the days it was there; this
only matters for a tournament in progress or upcoming and a new pair. D12 does not
move: neither owned nor lent cards change.

**C35. The texts.** The notice under the line keeps its place, look and
identifier (`deck-card-borrowed-leaving`):

- “1 borrowed card leaves the deck, replaced by a proxy: it stays in
  “My loans” until it is returned.”;
- “N borrowed cards leave the deck, replaced by N proxies: they
  stay in “My loans” until they are returned.”;
- followed by “The deck allows proxies again.” when the mirror said
  the deck had no permission before the write. Limit: a device that has not
  re-read the deck since the borrowing made it “Complete” still believes it
  allowed (Lot 17 limit), and the sentence is then missing; the permission is
  restored all the same.

The “−” that would do the swap says so: `aria-label` and `title` “Replace
with a proxy a borrowed card of X (EN)”, at 1 as above it, instead of
“Remove one copy of X (EN)” or, at 1, of “Remove X (EN) from the deck”. At 1
without a borrowed card, the “−” keeps “Remove X (EN) from the deck”. The top notice
of a removed line keeps its text and now only shows on explicit removal
(C33). The C23 sentence
“and no proxy replaces it” disappears from the composition, where no
gesture produces it any more.

**C36. Contract and compatibility.** No route, `/sync` type, field,
column or revision: the contract stays at 84 operations on 52 paths,
29 types and 10 kinds, descriptions included (that of `LoanLineRead.deck_id`
already says that what the deck line can no longer hold moves to a line of the
same borrowing without a deck). No server code changes. A queue stored before
D23 replays as is: a “−” already in the queue, (q − 1, p), keeps the effect
of C23. Shared case table `backend/tests/fixtures/borrowed_swap_cases.json`:
the line and its borrowed cards, the write of the gesture before D23, what the
client sends, the cards that leave, the permission before and after. The
server reads it in `tests/test_lot14b_loans.py`; the client's pure function
will read it at step D3.

## Case table

Each case has its test in `backend/tests/test_lot14b_loans.py`, with the same
number, as a strict expected failure (`PENDING_B1`) until the step B1 service,
which removed the mark.
Common starting point: one card, three copies in “Unsorted”, a deck that
plays two of them as real, hence one available; a friend in the address book.

| No. | Situation | Verdict | Effect |
| --- | --- | --- | --- |
| N1 | loan of one copy, source omitted | `applied` | line drawn from “Unsorted”, no more available |
| N2 | loan of one copy from the deck | `applied` | deck line intact (2, 0), available unchanged |
| N3 | borrowing of four copies | `applied` | no collection entry, available unchanged; the deck cannot take them (`conflict`) |
| N4 | loan to a person created earlier in the batch | `applied`, `applied` | person designated by `client_ref` |
| N5 | partial return, then the last | `applied`, `applied` | the line runs after the first; the available count comes back after the second |
| N6 | two returns the same day on a line | `applied`, `applied` | a single return of two copies |
| N7 | `loan.update` that corrects the date of a return | `applied` | return at the new date |
| N8 | deletion of a current loan | `applied` | available restored |
| N9 | same return replayed | `applied`, `replayed` | counted once |
| N10 | deck line lowered from 2 to 1 with 2 lent (D14) | `applied` | 1 lent stays in the deck, 1 moves to a line drawn from “Unsorted” |
| N11 | deck deleted with 2 lent (D14) | 204 | 2 lent on a line drawn from “Unsorted” |
| N12 | deck with a current loan, standard tournament | 201 | game recorded |
| N13 | card returned on the very day of a Grand Prix | 201 | game recorded |
| R1 | loan beyond the storage place's available copies | `conflict` | nothing |
| R2 | loan from the deck beyond its unlent real cards | `conflict` | nothing |
| R3 | loan to “Me” | `invalid` | nothing |
| R4 | expected return date before the loan | `invalid` | nothing |
| R5 | return beyond what is running; line absent from the loan | `conflict`; `not_found` | nothing |
| R6 | collection entry lowered below decks and loans | `conflict` | intact |
| R7 | deck with a current loan in a National Championship, Grand Prix or Continental Championship; standard tournament moved to Grand Prix | 409 | nothing |
| R8 | loan from a deck that covers an already entered Grand Prix game; then the same loan dated the next day | `conflict`; `applied` | nothing; loan written |
| R9 | two sources, source on a borrowing, two identical lines, two returns the same day, more returns than copies, no line | 422 for the batch | nothing |
| R10 | deletion of a person who has a loan | 409 | intact |
| R11 | loan of another account, read, deleted or designated through `/sync`; unknown identifier through `/sync` | 404, `not_found` | intact |

The R9 cases pass from A1 (the schema). The D12 rule itself has its table in
`lent_deck_cases.json`: returned the day before, the same day or the next, lent
during the tournament, several-day tournament, several lines, each
level.

Cases of step A2 (D19, D20), in the same file, as strict expected failures
(`PENDING_B2`) until step B2, except N22, N24 and N25, which say what must
not change and pass from A2. Common starting point, unless stated: that of
B1, the deck allowing proxies and playing a third copy as a proxy,
line (3, 1), hence still one available in “Unsorted”.

| No. | Situation | Verdict | Effect |
| --- | --- | --- | --- |
| N14 | borrowing of one copy for the deck | `applied` | deck line (3, 0); borrowing line naming the deck; available unchanged |
| N15 | return from the deck line | `applied` | deck line (3, 1), proxy permission kept |
| N16 | deletion of the borrowing | `applied` | deck line (3, 1) |
| N17 | `loan.update` that brings a current borrowing into the deck, then takes it out | `applied`, `applied` | (3, 0), then (3, 1) |
| N18 | deck line moved to (3, 3) below its borrowed card | `applied` | the borrowing runs, without a deck; no proxy put back |
| N19 | line (3, 0) with one borrowed and one lent, lowered to (1, 0) | `applied` | the borrowed one stays, the lent one moves to “Unsorted” |
| N20 | deck deleted with one borrowed | 204 | the borrowing runs, without a deck; frozen list (3, 0) |
| N21 | card write during the borrowing, then `proxy_allowed: false` | `applied`; `conflict` | permission kept (Q3) |
| N22 | proxy deck, standard tournament | 201 | game recorded (green from A2) |
| N23 | proxy replaced by a borrowed card before a two-day Grand Prix | 201 | game recorded |
| N24 | Grand Prix game entered without proxy, the deck gains one; notes, VPs through the table, tournament dates | 200, `applied`, 200 | nothing is re-judged (green from A2) |
| N25 | my proxy deck played by an opponent in a Grand Prix | 201 | game recorded (green from A2) |
| N26 | return of a borrowed card in an archived deck | `applied` | deck line (3, 1) |
| N27 | account export | 200 | the borrowing line names its deck (`deck_id`) |
| R12 | borrowing for a deck without a proxy of the printing; printing absent from the deck | `conflict` | nothing |
| R13 | borrowing for an archived deck; deleted | `conflict` | nothing |
| R14 | `loan.update` that puts a storage place on a borrowing line | `invalid` | nothing |
| R15 | proxy deck in a National Championship, Grand Prix or Continental Championship | 409 | nothing |
| R16 | card borrowed on the second day of a two-day Grand Prix; one-day Grand Prix on that second day | 409; 201 | game refused, then recorded |
| R17 | standard tournament played with a proxy deck, moved to Grand Prix | 409 | nothing |
| R18 | same game as R15 through `/sync` | `conflict` | nothing |
| R19 | `proxy_allowed: false` online on a deck holding a borrowed card | 409 | permission kept |
| R20 | loan from the deck of three copies, one of them borrowed; then of two | `conflict`; `applied` | a borrowed card is not lent |

The schema accepts `deck` on a borrowing line and refuses a storage place (R9,
green from A2). The D20 rule has its table in `proxy_deck_cases.json`: borrowing
before, on the first or the second day, returned on the last day or the next,
partial return, past tournament, game entered afterwards, several lines and
several borrowings, line modified since, each level.

Cases of step A3 (D23), in the same file, **green from A3**: the server
has nothing to change (C36), they fix what the client relies on. Starting point:
that of B1, the deck line set to the shape of the case, its borrowed cards
served by a borrowing of 1 December. The writes are those the client
queues since D23 (C30, C31).

| No. | Situation | Verdict | Effect |
| --- | --- | --- | --- |
| N28 | “−” on an entirely borrowed (2, 0): permission, then (2, 1) | `applied`, `applied` | line (2, 1); one borrowed card on a line of the same borrowing without a deck, the borrowing runs |
| N29 | following “−”, (2, 1) with one borrowed card: (2, 2) | `applied`, `applied` | line all proxies, the borrowing without a deck |
| N30 | “−” on (3, 0) with one borrowed card and two owned: (2, 0) | `applied` | one owned goes back to stock, the borrowed card stays (C32) |
| N31 | removal of the “owned” part of (3, 1), one borrowed card and one owned: (2, 2) | `applied`, `applied` | the owned one goes back to stock, the borrowed card leaves, a proxy in its place |
| N32 | legal deck made “Complete” by two borrowed cards (permission withdrawn, D21), then “−” | `applied`, `applied` | “In preparation”, permission restored, one borrowed card without a deck |
| N33 | same batch replayed; same values under other keys | `replayed`; `applied` | no second card leaves |
| N34 | Grand Prix before the swap, then a new pair after | 201; 409 | the deck plays a proxy (D20) |
| N35 | “−” at 1 on a borrowed line (1, 0), with or without permission: permission, then (1, 1); then “−” on (1, 1) | `applied`, `applied`; `applied` | the card leaves, a proxy in its place, permission restored (Q6); then line removed, nothing leaves |
| N36 | explicit removal of a line holding borrowed cards, with or without permission | `applied` | line removed, the cards leave without a proxy, permission unchanged (C23, Q7) |
| R21 | the line (2, 1) alone, without the permission first, on a deck that lost it | `conflict` | nothing moves |

N28 to N31, N35 and N36 are cases of the shared table `borrowed_swap_cases.json`
(a parametrised test, `test_n28_the_server_applies_the_swap_as_written`, and a
consistency test of the table), which holds four more: N28 on a deck
without permission, the “−” that keeps the proxies, (3, 1) entirely borrowed
becoming (3, 2), the line (2, 2) that finally drops to (1, 1), and the “−” of the
“owned” part that gives back an owned one. N35 is there as three cases (“−” at 1,
with and without permission, then the “−” that removes the swapped line), N36 as
two.

## The client's writes

Each interface gesture queues an operation, offline as online:

- enter a loan: `loan.create`, preceded by a `player.create` in the same
  transaction if the person is new (D3);
- return all or part: `loan.return`, dated today by default (D6);
- modify a loan, its lines or an already entered return: `loan.update`;
- delete a loan: `loan.delete`;
- since step A2, have a borrowed card serve a deck (D19):
  `loan.create` whose line names the deck, or `loan.update` of a current
  borrowing, preceded by a `deck_card.reprint` of the proxies when their printing
  differs from that of the card (C19);
- return a borrowed card from its deck line: `loan.return`, the
  line designated by its deck (C24);
- since step A3 (D23), lower in the composition a line that holds
  borrowed cards: the same `deck_card.upsert` as before, plus one copy
  and one proxy per borrowed card that leaves, the permission first
  (`deck.update`), in one transaction (C30, C31), the “−” at 1 included (Q6);
  the explicit removal of a line remains a `deck_card.delete` (C23).

A loan from a deck is queued without any other operation: the deck line does not
change (D12). Nor does a borrowing that serves a deck: it is the server, and the
projection, that lower then raise its proxies (C20, C21). A refusal at replay removes the operation from the projection, as
for any other write. The offline projection applies C5 to C8; the
entry of a tournament game applies the twin of D12 before queuing
the operation, as it does for multi-deck.

## Breakdown and delegation

Contract-first order, on the `lot-14b-prets` branch. No git write,
no outgoing action without the user's consent.

**A1, architecte-contrat (done on 2026-12-17).** Model (`app/models/loan.py`,
`LoanDirection`, `sync_operation.loan_id`), revision R22 `d4b7e2a9c615`
tried as upgrade, downgrade and upgrade again on a fresh database and on a copy of
the development database, downgrade refused with a loan or a loan
operation in the journal, upgrade rendered offline and downgrade refused offline;
schemas (`app/schemas/loan.py`, `LoanRef`, `PlayerRead.loan_count`, form 5 of
the export); `/prets` routes and `app/services/loans.py` stubs; wiring of
`/sync`; D12 pure functions and their case table; `contracts/openapi.json`
and `frontend/src/api-client/schema.d.ts` regenerated, `/prets` in
`API_ROUTE_PREFIXES`, the four types removed from `VtesOperation` until C1
(`NotYetQueuedOperationType`, as at step A1 of Lot 14); contract
and migration tests green, case table as expected failure; reference docs.

**B1, backend-fastapi.** Write `app/services/loans.py` according to its docstrings and
C3 to C13: the six functions, `lent_from_inventory`, `lent_from_deck`,
`release_beyond_deck_line` and `lent_deck_problems`. Extend
`stock.allocated_real` (C5); call `release_beyond_deck_line` from
`decks.update_card`, `remove_card`, `reprint_card` and `delete_deck` (C7);
plug D12 into `play_checks` for games and into `tournaments` for the
level and dates (C10); `loan_count` and the 409 of `players.delete_player`
(C13); the lines of a deleted storage place to “Unsorted”; `loans` in
the export (C14), and take `loan` and `loan_line` out of `PENDING_EXPORT_TABLES`
(`tests/test_lot12_account_export.py`). Remove `PENDING_B1` from
`tests/test_lot14b_loans.py`: all cases pass without changing verdict.
Add the tests missing from the online route (`Origin` refused with 403,
404 for another account on each route, 422 “Me” online), from the D14
move from `reprint_card`, and from the deletion of a storage place. `uv run ruff
check .`, full `uv run pytest`, back-end CRAP without rise.

**C1, pwa-offline.** In `frontend/src/offline/`: delete
`NotYetQueuedOperationType` (`vtes/types.ts`) and complete what `tsc` then
points out (operation constructors, overlay, `REFERENCE_FIELDS` for `player`,
`inventory`, `deck` and `loan`, `CREATION_BINDINGS` for `loan.create`,
labels of the Synchronisation screen); a Dexie loan store (new
version of the local database), filled on reading `GET /prets`; the TypeScript
twin of D12 on `lent_deck_cases.json`; the projection (C5, C6, C8):
one `ComputedZoneSource` and one variant of `ComputedZoneId` for “My loans”,
the available count of a storage place reduced by its loans, the lent copies of a
deck line; the offline refusal of a championship game (D12) and of a
loan beyond the available copies. Vitest tests: operations, projection, replay, refusals.
Check that a waiting queue from before the update replays (§3 of
`CLAUDE.md`).

**D1, frontend-react.** “My loans” in the Collection (D8, C17, C18), on
phone and desktop; entry of a loan (direction, person from the address book with
creation on the fly, date, expected date, notes, lines taken from a storage place
or a deck for an outgoing loan, from the catalogue for a borrowing); partial
or full return, dated today by default (D6); modification, including the
correction of a return; deletion (D11); “lent” icon and deck mention
(D2, D12); overdue marker on the home screen (D9); `loan_count` in the address book
and the message of the refused deletion. Vitest tests, screenshots at 390 and
1440 px.

**A2, architecte-contrat (done on 2026-12-21).** C19 to C29 above. Model:
CHECK `ck_loan_line_source_by_direction` in place of
`ck_loan_line_source_iff_out`, in R22 `d4b7e2a9c615` reworked in place
(upgrade, downgrade and upgrade again on a fresh database; development database
backed up to `backend/vtes.db.pre-lot14b-a2-20261221.bak`, then
downgraded to R21 and upgraded, readings identical table by table). Schemas:
`deck` admitted on a borrowing line, storage place refused (422 for the batch);
contract descriptions (`/prets`, `/parties`, `/tournois`, `/sync`, export).
D20 pure functions and their case table, green. Stubs
`loans.borrowed_in_deck`, `borrowed_in_inventory_decks`, `proxy_deck_problems`
and `play_checks.proxy_problems`, not plugged in; a borrowing that names a deck
raises `NotImplementedError` until B2, rather than being written without its deck.
Case table N14 to N27 and R12 to R20 as strict expected failure (`PENDING_B2`),
except N22, N24, N25. `contracts/openapi.json` and
`frontend/src/api-client/schema.d.ts` regenerated: descriptions only,
still 84 operations on 52 paths. Reference docs.

**B2, backend-fastapi.** According to the docstrings of `app/services/loans.py` and
C19 to C27:

- `loans`: the three stubs; a borrowing line naming a deck in
  `_resolve_lines` (remove the `NotImplementedError`), a storage place on a
  borrowing line as 422 on modification; in `_check_draw`, the proxies of
  the deck line for a borrowing (C19), and cards lent from a deck bounded
  by the owned real cards (C20); `proxy_quantity` lowered on entry, raised on
  exit in `create_loan`, `update_loan`, `return_loan` and `delete_loan`,
  with `deck.updated_at` and the `proxy_allowed` net (C21, C22);
  `release_beyond_deck_line` in two passes (C23);
- `stock.allocated_real` minus `borrowed_in_inventory_decks`; in `decks`,
  `_check_allocation` and `_check_acquisition` on owned real cards, the
  borrowed ones added to `_proxy_total` for the withdrawal of the permission
  (`_status_before_write`, `_drop_if_completed`, hence `settle_proxy_watch`),
  and the 409 of `update_deck` on `proxy_allowed: false` extended to borrowed cards
  (C22);
- `games._check_tournament`: D12 and D20 (`play_checks.proxy_problems`) when
  the pair (deck of my row, tournament) is new (C26, C27);
  `tournaments.update_tournament`: D20 when the level enters the three
  championships, D12 unchanged;
- remove `PENDING_B2`: all cases pass without changing verdict. Add
  the tests of the online routes (`createLoan` and `returnLoan` with a deck
  served, 409 of `updateDeck`), of the change of printing of a line holding
  a borrowed card, and of D12 no longer judging a modification of notes. Check
  that no existing test unintentionally plays a championship with a proxy deck
  (D20 would now refuse it); `uv run ruff check .`,
  full `uv run pytest`, back-end CRAP without rise.

**C2, pwa-offline.** The TypeScript twin of D20 on `proxy_deck_cases.json`
(`proxyRules.ts`, next to `loanRules.ts`). In the projection: a borrowing
line keeps its deck (`vtesLot14bOverlay.test.ts` today describes
the opposite, “a borrowing has no source: those given to it are
ignored” [« un emprunt n'a pas de source : celles qu'on lui donnerait sont
ignorées »]), `proxy_quantity` of the deck line lowered and raised as on the
server (C19 to C21), a deck's zone counts only its owned real cards, the
borrowed ones remaining in the “My loans” zone, the C23 pass before the D14
one. Offline refusals: borrowing for an archived or deleted deck or without enough
proxies of the printing; D20 with the C26 trigger, and D12 aligned on it
(C27). Refresh the decks touched by a `loan.*` operation. Labels of
the Synchronisation screen for a borrowing that serves a deck. No new Dexie
version a priori: the loan store already keeps `deck_id` per line. A
queue from before the update replays.

**D2, frontend-react.** D17: “Borrow” and “Lend” on a card's sheet
in the Collection, which open the entry of a prefilled loan (card,
language, set). D18: a “Track my loans” button on the home screen, towards
`#/collection?rangement=prets`. D19: in the entry of a borrowing, the choice
of a deck among those whose line for that card has proxies (with the
change of printing of the proxies if the printing differs, C19); on a
deck line in proxy, “Replace with a borrowed card” (new borrowing, or
current borrowing without a deck); a “borrowed” icon and its number on the
deck line (proposal: Phosphor's `HandArrowDown`, counterpart of
`HandArrowUp`), “Return” from that line (choice of loan if there are
several, C24); “with at least one borrowed card” next to the status,
like the D12 mention; in “My loans”, the deck served by a borrowing
line, and on return the sentence “the deck … gets N proxy(ies) back”; a
warning when a line write sends a borrowed card out of the deck
(C23). D20: the refusal of the entry of a game or a tournament, like that of
D12. Vitest tests, screenshots at 390 and 1440 px, `data-testid` baseline.

**E1, qa-tests.** e2e against the real back end at both widths: loan from a
storage place then from a deck, partial then full return, borrowing visible
in “My loans” but absent from the picker, deck line lowered below its
lent cards (D14), Grand Prix game refused then accepted after the return; offline,
reload, network back, replay without refusal. CRAP without rise on
both layers, `data-testid` census against the latest baseline,
full suites.

**Closure, orchestrator.** `decisions.md` completed (C1 to C29 and the answers to
Q1 to Q4), `docs/roadmap-v2.md`, `docs/README.md`, counts of `CLAUDE.md`
(36 tables, twenty-two revisions, 84 operations on 52 paths, unchanged by
A2), acceptance run on staging, log and release.

Then, after closure, on D23:

**A3, architecte-contrat (done on 2026-12-23).** C30 to C36 above. Shared
case table `backend/tests/fixtures/borrowed_swap_cases.json`; server
tests N28 to N36 and R21 in `tests/test_lot14b_loans.py`, green without an
expected-failure mark (no server code changes). Reference docs
(`regles-vtes.md`, `sync.md`, `modele-donnees.md`,
`frontend/src/offline/README.md`). Contract, `contracts/openapi.json` and
`schema.d.ts` unchanged.

**B3, backend-fastapi: not applicable.** Nothing to code. Optional touch-up, to
be done with the PR: specify in the docstrings of
`loans.release_beyond_deck_line` (“No proxy is put back”) and of
`decks.update_card` that the D23 proxy comes from the client's write.

**C3, pwa-offline.** No production code expected: the layer already knows how
to do it. Vitest tests pin it down:

- N28: `saveDeckCard` of (2, 1) from an entirely borrowed (2, 0) line queues
  `deck.update { proxyAllowed: true }` then `deck_card.upsert`, in one
  transaction; the projection gives the line (2, 1), `borrowedQuantity` 1, a
  running borrowing line without a deck, `proxyAllowed` true, even when the
  mirror said false;
- N35: `saveDeckCard` of (1, 1) from a borrowed (1, 0), same transaction;
  projection (1, 1), `borrowedQuantity` 0, the borrowing without a deck; then
  `removeDeckCard` of the line (1, 1): line removed, no loan touched;
- N36: `removeDeckCard` of a line holding borrowed cards, on a
  deck without permission: the borrowing moves without a deck, `proxyAllowed` stays
  false;
- the replay of these transactions to `/sync` returns no refusal; a queue
  stored before D23 replays with the effect of C23.

If a test reveals a gap, it is fixed here. Can run at the same time as
D3.

**D3, frontend-react.** A pure function next to `lowerLine` and `partWrite`
(`features/decks/deckTablesModel.ts`, proposed name `keepBorrowedPlaces(line,
next)`), which adds to a gesture's write one copy and one proxy per borrowed
card it would send out; a null write of the “−” (the line at 1)
reads as (0, 0), so that the “−” at 1 of a line holding a borrowed
card writes (1, 1) (Q6), and the result is null only if no copy
remains. Tested on `borrowed_swap_cases.json` (`gesture` to `sent`,
`leaving`, all cases except `remove-line`, which the function does not see).
Applied to the “−” of `LineStepper`, at 1 included (the `minus` only removes the line
if the function returns `null`), to the “−” of `PartStepper` and to the removal of the
“owned” part (`useLineWriter`); never to the explicit removal of the line
(`deck-card-detail-remove`), which keeps C23 and the top notice, nor to the `+`.
Labels of the “−” (“Replace with a proxy a borrowed card of X (EN)”
as soon as the “−” swaps, at 1 as above it; “Remove X (EN) from the deck” at 1
without a borrowed card), new line notice and mention of the permission
(C35); the line notice counts the cards that leave (`leaving`), and the top
notice now only comes from explicit removal. Vitest tests
(`loansModel.test.ts`, `loansD2.test.tsx`, including “removing the whole line
warns at the top” [« retirer la ligne entière avertit en tête »] which must go through the removal button and not through the “−”
at 1), screenshots 16 and 17 of `docs/qa-baselines/lot14b-d2/` redone at both
widths and their spec `frontend/tests/visual-baseline/lot14b-d2.spec.ts`
adjusted (C35, C33), `data-testid` census without loss.

**E2, qa-tests.** e2e at both widths against the real back end: the
`borrowedLeavesDeck` scenario (`frontend/tests/e2e-real/support/lot14bPrets.ts`) moves
to D23: on the “−” of an entirely borrowed line (2, 0), the line keeps 2
copies including 1 proxy, the notice says “replaced by a proxy”, the borrowing
runs with a line without a deck, nothing is refused; then the explicit removal
of the line (`deck-card-detail-remove`) keeps the top notice (C23). The “−” at
1 of a borrowed line (1, 0) leaves it at (1, 1), without a top notice, and the
following “−” removes it, still without a notice (Q6). One D21 case: deck made “Complete” by
the borrowing, “−”, deck “In preparation” and “proxies allowed” after
synchronisation. Offline: the “−”, reload, network back, one batch
without refusal. Full suites, CRAP without rise.

**Resumption of closure, orchestrator.** `decisions.md` (C30 to C36, answers
to Q5 to Q7), acceptance run (T12), test counts of `CLAUDE.md`, then the rest of
closure unchanged.

## Questions for the user

Q1 and Q2, settled on 2026-12-17: see D15 and D16, which take precedence over the
proposals below. Q3 and Q4, put at step A2, settled on
2026-12-23: see D21 (variant of Q3 retained) and D22 (no retroactive
check of D20), which step B2 applies without touching the contract.

**Q1. D12 over the duration of the tournament or on the day of the game.** A two-day
tournament whose card comes back on the evening of the first day: proposal (C9),
the deck is refused for the whole tournament, since it is entered in it as is from
start to finish. Variant: judge each game on its day, which would accept
the games of the second day. The difference only matters for several-day
tournaments.

**Q2. D12 for a deck I lend to an opponent.** The Lot 8 address book notes
that an opponent played one of my decks. Proposal (C10): D12 checks only
the deck of my row, like mono-deck, and ignores a deck lent to an
opponent. Variant: check it too, since the same card is missing.

**Q3. The proxy permission of a deck made complete by a borrowing (C22).**
Lot 17 withdraws the proxy permission when a deck moves from “In
preparation” to “Complete”. A deck whose last proxy is replaced by a
borrowed card becomes “Complete”, but the return will put the proxy back.
Proposal: the borrowed card counts as a proxy for this rule,
the permission stays, and it cannot be unticked as long as the deck holds a
borrowed card. Variant: withdraw it during the borrowing and restore it automatically
on return.

**Q4. D20 and the history of games (C26).** D20 is judged against the current
state of the deck, only when the pair (deck of my row, tournament) is new, and
not when only the dates of a tournament change. Consequences: games
already entered, even with a deck with proxies, are corrected freely; a
championship game entered afterwards with a deck that has gained proxies since is
refused. Proposal: hold as is. Variants: do not check a game
of a tournament already over at entry, or also re-judge on date change.

Q5 to Q7, put at step A3 on D23, settled by the user the same
day: Q5, the swap (proposal retained); Q6, “Swap first” (variant
retained, against the proposal); Q7, no (proposal retained). C30, C31 and
C33 follow these answers.

**Q5. The “−” of an entirely borrowed line does not lower the total.** With D23,
the “−” of a line that has no more owned cards and holds borrowed cards
swaps a borrowed card for a proxy: the line keeps its number. A
line (2, 0) of two borrowed cards goes to (2, 1), then (2, 2), then
(1, 1): one press per borrowed card is needed before the line drops.
Proposal: hold it so, the button saying what it does (“Replace with a
proxy a borrowed card of …”, C35). Variant: the “−” first removes a
proxy from the line if there is one (the line drops, the borrowed card stays), and
only swaps at zero proxy; an entirely borrowed line (3, 1) would then go to
(2, 0) instead of (3, 2). **Proposal retained by the user.**

**Q6. The “−” at 1 and the removal of the line.** The “−” of a line with a
single copy removes the line (P4): proposal, C23 holds, the borrowed
card leaves without a proxy and the top notice says so, as decided on
2026-12-23 for the removed line. Variant: at 1, the “−” swaps first
(line (1, 1)), and only a second “−” removes the line; the “Remove” button
of the detail would keep C23. **Variant retained by the user.**

**Q7. The permission and a removed line.** D23 restores the proxy permission
when a proxy takes the place of a borrowed card. Proposal (C31): a
removed line that held borrowed cards does not restore it, since no
proxy comes in; the deck stays “Complete” if it is still legal, without
permission. Variant: any borrowed card leaving a deck gives it back
the permission, whatever the gesture (like D21 on return). **Proposal retained by the user.**
