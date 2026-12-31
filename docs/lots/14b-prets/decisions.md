# Decisions: Lot 14b, card loans (v2.5)

> Status: opened on 17 December 2026; D1 to D14 decided by the user that day, before any code; step A1 (contract, model, R22) done the same day, C1 to C18 in the plan; D17 to D20 decided on 2026-12-21 at the review of D1; step A2 done the same day, C19 to C29 in the plan, Q3 and Q4 opened then settled on 2026-12-23 (D21, D22); step B2 (service) done on 2026-12-23; step C2 (offline) done on 2026-12-23; step D2 (interface) done on 2026-12-23; step E1 (QA validation) done on 2026-12-23; closure prepared on 2026-12-23, acceptance run on staging still to be played, not in production; D23 decided after closure, on 2026-12-23, step A3 done the same day (C30 to C36 in the plan, contract unchanged, no server code), Q5 to Q7 settled the same day; steps C3 and D3 done on 2026-12-23 and 24, E2 on 2026-12-27; acceptance run passed on staging on 2026-12-28 ([recette.md](recette.md)), follow-ups in issues #100 to #103; completed at closure, v2.5.0 in production on 2026-12-28
> Lot: 14b (v2.5), item 22 of the v2 roadmap
> See also: [plan.md](plan.md), [recette.md](recette.md), [../../roadmap-v2.md](../../roadmap-v2.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md)

The plan, which is authoritative for the detail, is in [plan.md](plan.md). The lot goes
before Lots 15 and 15b by the user's decision of 2026-12-17.

## Settled on 2026-12-17

**D1.** Lot 14b is v2.5; Lots 15 and 15b move to v2.6.

**D2.** A lent card leaves the collection temporarily. Lent from a deck, it stays on the
deck line, which carries a “lent” icon.

**D3.** The person of a loan comes from the address book, with creation on the fly.

**D4.** A lent card comes from anywhere: a storage place or a deck.

**D5.** A borrowed card enters the collection, in the pseudo storage place
“My loans”. It serves no deck (D13), which corrects a first
draft in which it served one, under a “borrowed” icon.

**D6.** The return can be partial. Its date defaults to the same day and
can be changed both on entry and on editing.

**D7.** Everything works offline: new `/sync` types, journal recreated.

**D8.** “My loans” is a fictitious storage place of the Collection, computed from
the current loans, without `inventory_id`.

**D9.** An overdue loan (expected return date passed) is flagged on
the home screen.

**D10.** Loans go into the account export, in form 5.

**D11.** A loan can be deleted.

Then, in answer to questions Q1 to Q3 of the plan:

**D12.** A card lent from a deck stays in the deck, counted as
owned, for the whole loan. The deck carries the mention “with at least one
card on loan” and, as long as one of its loans is running, data entry refuses to play it
in a National Championship, a Grand Prix or a Continental Championship, just as
it refuses multi-deck there (VEKN 3.1.5). The rule comes close to VEKN 4.5,
which does not allow proxies at those levels.

**D13.** A card on loan cannot be taken from stock: a lent card is no longer
available, a borrowed card is offered to no deck (picker, `+`,
“Take from stock”, VDB import).

**D14.** A deck line can drop below the number of its lent copies;
those that leave it stay lent and take “Unsorted” as their
source.

Then, in answer to questions Q1 and Q2 of step A1:

**D15.** D12 is judged over the whole duration of the tournament: a loan running a single
day of a several-day tournament makes the deck refused for the whole tournament.

**D16.** D12 only checks the deck of my row: one of my decks played by an
opponent is neither checked nor annotated, as for mono-deck.

## Design of step A1 (2026-12-17)

The architect's decisions C1 to C18 are in [plan.md](plan.md),
“Design decisions (A1)”, with the case table. In short: three tables
(`loan`, `loan_line`, `loan_return`), a history of returns rather than a
last-return date (C4), a loan from a storage place that draws from it like a
deck does (C5), a loan from a deck counted within the deck (C6), the surplus of D14
moved onto a line drawn from “Unsorted” (C7), D12 judged over the period of the
tournament (C9) and checked on every write that can break it, including a
loan entered after the game, with a 409 (C10), four `/sync` types and six routes
under `/prets` (C11), the export in form 5 (C14), revision R22 `d4b7e2a9c615`
(C15). Q1 and Q2 are settled by D15 and D16.

## Step C1, offline (2026-12-20)

Choices of the pwa-offline agent, where the plan left it a free hand:

- The “My loans” zone of a collection line gathers the copies
  lent from a deck and the current borrowings. The sum of a line's zones
  therefore equals owned plus borrowed; a card that is only borrowed has a line
  with zero owned.
- The D14 move is replayed in the projection after each operation
  on a deck line, and only for decks present in the mirror,
  so as not to move wrongly during a partial refresh.
- A loan modification that touches neither the lines nor the loan date
  (notes, person, expected date) is not blocked offline by an available count that
  the queue has not yet settled.
- Offline, an expected date or a return earlier than the loan is refused before
  entering the queue, as the server would refuse it (`invalid`).

## Step D1, interface (2026-12-21)

Choices of the frontend-react agent, where the plan left it a free hand:

- **Route of “My loans”.** `#/collection?rangement=prets`, internal value `loans`
  (`StockInventoryParam`, `WhereFilter`). It follows the Lot 14 convention: the filter
  stays in the address, a link and the back button keep it. The address `rangement=loans`
  is not recognised (it is written in French, like `rangement=decks`).
- **A view of loans, not a list of lines.** Under “My loans”, the Collection shows
  loans (`features/loans/LoansView.tsx`) and not stock lines: the Collection's search,
  tabs, sort and bulk deletion do not apply there, and the
  shortcuts N, V and F are inactive. You get in through the “Storage places” sheet (a
  “My loans” row at the end of the list, without notes or deletion), through the “Storage place” filter of the
  filter sheet, through the name of the loans zone in a line's detail, and through the
  home screen alert.
- **Entry.** An outgoing loan takes its lines from one source (a storage place, “Unsorted”
  included, or a deck) among what that source can still lend (the available count of the projection); a
  borrowing takes them from the catalogue (card, language, set, quantity). The person is
  typed: the address book suggests them, an unknown name creates them on save (`createLoan` with
  `{ name }`, `ensurePlayer` when editing). The refusals of the offline layer
  (`LoanRefusedError`, `LentDeckError`) appear under the form, their reasons
  gathered into a single sentence; draft problems (person, dates, lines) are
  listed before any write.
- **Return.** One quantity per running line, all remaining cards by default, the
  same day by default (D6). A return is corrected in the loan's edit form: each
  return of a line is edited there (day, quantity, removal), and the full list of lines
  then goes in `loan.update`. The direction cannot be changed.
- **Overdue.** Orange badge with pictogram and sentence (“Overdue since …”), never
  colour alone. The home screen flags overdue loans with a single block leading to “My loans” (three
  loans named, then “and N more”), without touching the rest of the v2.4 home screen.
- **Decks.** `HandArrowUp` and the number on the line's name in the tables and in the
  line detail; “with at least one card on loan” after the status, in the list
  (mobile and desktop), the desktop preview, the deck page and the home screen. In the deck page,
  the `deck-status` identifier moves from `<p>` to `<span>` on mobile (same text), so that the
  mention is not counted within the status.
- **Address book.** The usage counter adds loans (the larger of the server counter and
  what the queue shows); the refusal says how many loans and points to “My loans”.
- **D13 outside the plan's list: the checklist.** `readChecklistSource` did not retain the
  copies lent from a storage place: a proxy would have been announced there as covered by a
  lent card. Unreturned loan lines now go into `reservedByEntry`.
- **Borrow-only line.** It has zero owned and is filed under “All”, with the
  loans symbol. It does not go under “Proxy”: at the orchestrator's review,
  the tab keeps a line with zero owned only if it has a zone other than “My
  loans” (an entry at 0 kept for a proxy, or a deck).
- **Screenshots**: `frontend/tests/visual-baseline/lot14b-d1.spec.ts`, output in
  `docs/qa-baselines/lot14b-d1/`. `data-testid` baseline:
  `docs/qa-baselines/testids-lot-14b.txt`.

## Direct addition to the Address book (2026-12-21)

At the user's request, at the review of D1: the Address book adds a
person or a venue directly, through a field at the top of each list (`player.create`,
`venue.create`, through the queue, offline). It replaces the Lot 7 rule whereby
names were only created while entering a game: with loans, people want to
note someone down without having played against them yet. Same guard as on renaming (empty
name, duplicate ignoring case and accents). A venue is added by its name alone; city
and notes cannot yet be entered from the Address book.

## Settled on 2026-12-21, at the review of D1

**D17.** A card is borrowed from its sheet in the Collection, without going
through “My loans”. The same shortcut allows lending it (confirmed by
the user the same day).

**D18.** The home screen carries a “Track my loans” button, which opens “My loans”.

**D19.** A borrowed card can temporarily belong to a deck, which
partly goes back on D13. Closing the borrowing from “My loans” replaces the
card with a proxy in the deck. The card can also be returned from its line
in the deck. The rest of D13 holds: a lent card is not available, and a
borrowed card without a deck is offered to no deck.

**D20.** Data entry refuses a deck playing a proxy in a National Championship, a
Grand Prix or a Continental Championship (VEKN 4.5: “The organiser of an event
that is not National Championship, Grand Prix or a Continental Championship can
choose to allow proxy cards in their event”, re-read in the tournament rules
on 2026-12-21). Until now, the tool did not check proxies when a
game was entered: they only went through the deck's `proxy_allowed` permission.
A borrowed card standing in for a proxy (D19) counts as a real
card.

## Design of step A2 (2026-12-21)

The architect's decisions C19 to C29 are in [plan.md](plan.md),
“Design decisions (A2)”, with the extended case table (N14 to N27, R12
to R20). In short: a borrowing line can name the deck it serves, never
a storage place (CHECK `ck_loan_line_source_by_direction`, R22 reworked in place),
the card replacing proxies of the same printing there (C19); the deck line
counts it among its real cards without taking it from the collection, and does not lend it
(C20); a return, a deletion or a modification puts the proxy back, never
refused (C21); a deck line that drops lets its borrowed copies go before
its lent ones (C23); “Return” from the deck line is a `loan.return`
(C24); D20 as pure functions, a borrowed card counting only if it is
in the deck from the first to the last day of the tournament (C25), checked when the
pair (deck of my row, tournament) is new, against the current state of the deck
(C26), D12 aligned on this trigger for games (C27). No new route, `/sync`
type or column (C28); D17 and D18 do not touch the contract
(C29). Two questions for the user, applied as proposals: Q3,
the proxy permission of a deck made complete by a borrowing (C22), and Q4, D20
and the history of games (C26).

## Settled on 2026-12-23, in answer to Q3 and Q4

**D21 (Q3).** A deck made “Complete” by a borrowed card loses its
proxy permission, per the Lot 17 rule (P12), in which the borrowed card
counts as real. Returning the card, which puts a proxy back, restores
the permission automatically. This answer replaces proposal C22.

**D22 (Q4).** No retroactive check for D20: entering or modifying
a game of a tournament already over does not check proxies, since
the current state of the deck says nothing about what it was that day. A tournament is
over when its last day (`end_date`, failing that `start_date`) has passed, by the
device's day offline and by the server's UTC day. D12 keeps its check,
which is judged exactly on the history of returns (C9). This answer refines
C26.

## Step B2, service (2026-12-23)

Choices of the backend-fastapi agent, where the plan left it a free hand:

- **D21 applied without a rule of its own.** Borrowed cards are added neither to
  `_proxy_total` nor to the 409 of `update_deck`: a borrowing's entry into a deck
  goes through the Lot 17 decision like a line write, online
  (`_drop_proxy_on_completion`) as through `/sync` (`settle_proxy_watch`). An
  exit restores `proxy_allowed` automatically. Verdicts changed: N21 (both cases, and
  an online case added) and R19. Sequencing through `/sync` within one batch:
  entry then return leave the deck as before; return then
  entry on a deck “Complete” thanks to the borrowing leave it “Complete”,
  permission restored.
- **D22 in the D20 service.** The “tournament over” test is in
  `loans.proxy_deck_problems`, on the server's UTC day (`loans._today`). The
  tests in that file pin this day to 10 December 2026 with a fixture, without
  which the real date would make their tournaments count as over.
- **A borrowing checks neither D12 nor D20** (C19, C26): only outgoing
  lines enter the D12 durations, the backwards D12 check ignores
  borrowings, and `lent_from_deck` counts only outgoing loans.
- **Deleted or archived deck served by a borrowing.** The refusal only happens at
  the entry of copies: changing the date of a return of a borrowing that serves an
  archived deck is not refused.
- **C27 applied**: D12 for games is no longer replayed on a correction that
  keeps the pair (deck of my row, tournament).

## Step C2, offline (2026-12-23)

Choices of the pwa-offline agent, where the plan left it a free hand. No change to the contract or the
server; no new Dexie version (the `loans` store already kept `deckId` per line).

- **Projection of a borrowing that serves a deck (C19 to C21).** The borrowing line keeps its
  `deck_id`. On entry, the deck line's `proxyQuantity` drops by the unreturned copies,
  on exit (return, deletion, `loan.update`) it goes back up, `quantity` does not change, and the
  deck is marked as pending (the twin of `updated_at`). The variation is computed per
  operation, on the loan touched, before and after; it is played at the operation's position
  in the queue, so that a deck line rewritten further down (absolute proxy quantity)
  wins, as on the server. A loan the mirror already contains does not lower anything again. An absent deck
  line does not move and does not restore the permission, like the server.
- **Deck zone and available copies (C20).** `LocalDeckCard.borrowedQuantity` and
  `LocalDeck.borrowedCount` (required field, zero without borrowing). The deck zone, `availableStock`
  and lending from a deck count only owned real cards; `lentFromDeck` now counts only
  outgoing loans, `borrowedInDeck` the borrowings. A fix to the D1 mock-up:
  `lendableFromDeck` also removes borrowed cards, without which the screen offered a copy
  that `checkLoanWrite` refuses.
- **C23 before D14.** `releaseBeyondDeckLines` has two passes, borrowed first (most recent
  first, a line of the same borrowing without a deck, returns left on the original line, no proxy
  put back), then lent against owned real cards. Deleting a deck sends away all its
  borrowed cards.
- **D21 offline.** Exit: `proxyAllowed` goes to true automatically, if the line exists. Entry:
  nothing is removed, the “Complete” status being computed by the server (known limit of Lot 17).
  What remains until synchronisation: a deck that the borrowing makes complete keeps its status
  “In preparation” and its proxy permission on the device; `refreshDecks` replaces them with
  the server's. No loss, no extra refusal.
- **Refusal before the queue** (`LoanRefusedError`, same messages as the server when there is one):
  borrowing for an archived, deleted or device-unknown deck, or with fewer proxies of the
  same printing than additional copies (the difference from what the modified loan held there,
  like `_borrowing_changes`); a storage place on a borrowing (R14). Exits are never
  refused. The return of a borrowing designates the line by its deck (C24).
- **D20 (`proxyRules.ts`, `ProxyDeckError`).** Twin on `proxy_deck_cases.json`, message identical
  to the server's. It feeds on the projected state: today's proxies of each deck line
  and the borrowing lines, returned or not, that serve it. C26 trigger: creation of a
  tournament game, a modification that brings the game into a tournament, changes it or changes the
  deck of my row, a tournament whose level **enters** the three championships (then all my
  games of the tournament). D12 is aligned on the same trigger for games (C27) and, for a game,
  now judges only the deck of my row in that game (the server already judged only that one; the
  twin also judged the other rounds); for a tournament it keeps its trigger (level or
  dates) on all my decks of the tournament. If D12 and D20 refuse together, `LentDeckError` carries both
  series of messages; `ProxyDeckError` serves only D20 alone.
- **D22.** A tournament whose last day (`end_date`, failing that `start_date`) is strictly before
  the device's day is not checked by D20; the last day itself is. The device's
  day is the local date of the layer's clock (`clock.now()`, injectable through
  `options.clock`). D12 keeps its exact check. A deck the device no longer knows (deleted)
  is not judged offline: its frozen lines are on the server.
- **Refresh.** “Re-read the decks touched”: a refresh already re-reads all
  decks after a replay, but two separate transactions for decks and loans would have
  applied, for an instant, a settled `loan.*` operation onto a snapshot of the decks that already
  contains it (the proxy lowered twice). `refreshDecksAndLoans` therefore replaces both mirrors in a
  single transaction and removes their settled operations together, as `refreshStock` does for
  stock and storage places. The report keeps both steps, “decks” then “loans”, after
  storage places, players and venues. If `GET /prets` fails, the decks are replaced all the same
  and the error is reported under “loans”; if `GET /decks` fails, nothing is written.
- **Synchronisation labels.** A borrowing says “for the deck “X””, a loan drawn from a deck
  “from the deck “X””, a return “from the deck “X””, a modification “cards and returns
  (deck “X”)”.
- **A queue from before the update replays.** A borrowing without a deck, with its returns, is projected
  and replayed as before (replay test towards `/sync`); no existing type or shape changes.

Limits: the status and permission of a deck that the borrowing makes “Complete” (above); D20
offline does not judge a deleted deck; the frozen list of a deleted deck that the server counts as
real for D20 (C23) does not exist on the client side. No discrepancy from the server met.

For D2 (interface): `LocalDeckCard.borrowedQuantity` and `LocalDeck.borrowedCount` carry the
“borrowed” icon and its number; a borrowing's `LocalLoanLine.deckKey` says the deck served; `createLoan`
and `updateLoan` accept `deck` on a borrowing line and refuse a storage place;
`returnLoan` designates the line by its deck; `ProxyDeckError.problems` reads like
`LentDeckError.problems` (refusal of the entry of a game or a tournament); before opening the
choice of a deck for a borrowed card, read the line's proxies
(`LocalDeckCard.proxyQuantity`), `checkLoanWrite` refuses otherwise; changing the printing of the proxies
is `deck_card.reprint`, to be queued before the `loan.create`.

## Step D2, interface (2026-12-23)

Done by the frontend agent, without touching the back end, the contract or `frontend/src/offline/`. All
writes go through `useVtesOffline().actions`; no production line outside
`frontend/src/features/`.

**D17, card sheet.** The sheet of a Collection line offers “Borrow” (always)
and “Lend” (only if a block has available copies), which open the entry form prefilled with the
card, language and set; for a loan, the source is the first block that has available copies. Closing the
entry form returns to the sheet.

**D18, home button (user's decision of 2026-12-23).** The button leaves its place and
moves down to last in the right column (`home-shortcuts`, under “Add a product”, same style);
on mobile it follows “New game”. Its label depends on the current loans, read in the offline
projection: no current loan, “Lend a card” (opens the entry form of a loan); at least one current
loan, in either direction, “Track my loans” (leads to `#/collection?rangement=prets`).
Stable identifier `home-loans-follow`, with `data-mode="lend"` or `"follow"`.

**D19, a borrowed card serves a deck.** The entry of a borrowing offers “For a deck”: the decks
whose line has proxies of this printing (served as they are), those whose proxies are of
another printing (`deck_card.reprint` first), those that do not have the card and allow proxies
(addition as a proxy first). An archived deck, or one without proxy or permission, is not offered. In the
deckbuilder, “Replace proxies” carries a “Replace with a borrowed card” block: put
into the deck part of a current borrowing without a deck (`loan.update`, line split in two) or
borrow a card (prefilled entry form, deck chosen). The deck line carries the “borrowed” icon and
its number, a “Return” panel (a `loan.return` that designates the line by its deck, a choice of loan
when two serve the line), the mention “with at least one borrowed card” on the deck and in the
list. “My loans” says the deck served, and the return as well as the deletion say “the deck “X”
gets N proxy(ies) back”. Lowering a line below its borrowed cards warns, without refusing anything (C23).

**D20, refusal of a game or a tournament.** No code: the message of `ProxyDeckError` (VEKN 4.5)
is displayed through `action.error`, like that of `LentDeckError`. When D12 and D20 refuse together,
the error carries both series. Covered by tests.

**D21.** When a deck is made “Complete” by the borrowing, the edit sheet says that the
return will restore the proxy permission; unticking the box remains possible. The confirmation of
deletion of a deck says it has borrowed cards.

**User's decisions of 2026-12-23 on “My loans”.**

- *Loan log.* A loan whose lines are all returned leaves “My loans” (a partly returned loan
  stays there); the counters and the home button count only current loans. It goes to the
  “Loan log”, reached by a secondary button (an `<a>` link, `loans-journal-open`,
  books icon): one condensed row per loan line, most recently closed first (card, quantity,
  who with the direction, from, to = last return of the line, truncated notes, the deck served or source
  discreetly on the card). **Confirmed by the user**: one log row per card; no
  reopening, deletion remains (same confirmation); the deck served shown discreetly. Layout:
  grid with regular columns, discreet header on desktop (Card, Qty, Who, From, To, Notes), the
  Notes column exists even when empty, “Delete” as an icon at the end of the row; on mobile, two
  visual lines, deletion to the right of the first.
- *Columns of “My loans”* aligned with the log by the same grid component: Card, Remaining
  (“2 / 3”), Who, From, Due (date and overdue badge), Notes, then Return, Edit, Delete at the
  end of the row, on the right.
- *“Sort by” menu.* A single component (`LoansSortSelect`) and a single logic (`sortLoans`) for
  both views, aligned to the right of the title row (it moves under the title on mobile), one option
  per column, each in its natural direction: texts in `fr` ignoring case and accents, dates and
  quantities from largest to smallest, empty notes last. Log: closing date (default),
  loan date, card, quantity, person, direction, notes; on a tie, the most recent closing then loan.
  My loans: due date, loan date, card, remaining quantity, person, direction, notes; on a
  tie, the due date then the most recent loan; the order applies within each of the two lists
  (Lent, Borrowed), hence the “Direction” option with no visible effect within a list. **Confirmed by
  the user: the default sort of “My loans” is the due date, overdue loans first, then
  the nearest due date, then those that have none.**
- *The sort and the view are in the address*: `#/collection?rangement=prets[&vue=journal][&tri=<clé>]`.
  The router (`routes.ts`) ignores these parameters and has not changed; `loansHash.ts` reads them and changes
  `tri` through `history.replaceState` (without a history entry). An unknown value or one from the other view
  falls back to the default, and moving from one view to the other drops `tri`.
- *“Storage places” button* removed from the My loans and Log views (`loans-inventories-open` disappears,
  intended); it stays on the Collection and the other filters; the “My loans ×” chip is the way out.
- *List of storage places*: the “My loans” row comes right below “Unsorted”.

**Touch-ups validated by the user on 2026-12-23, after reviewing the screenshots.**

- *Due column of “My loans”*: the date alone (“15 Dec 2026” [« 15 déc. 2026 »]), without “return expected on”;
  once passed, it takes the overdue colour (orange) and a short “Overdue” badge follows it, without repeating
  the date; the full sentence (“Overdue since …”) is still read by screen readers (`sr-only`
  text). A single visual line on desktop (190 px column). Without a due date, the cell is
  empty. `loan-due` and `loan-overdue` are kept; the “N overdue” counter and `OverdueLoansAlert`
  (home) do not read this text, they start from `overdueLabel` and the dates. The home alert
  keeps its own sentence “return expected on …”.
- *“Sort by” menu*: same field as the application's other `<select>` elements (`underline-field`),
  theme background, border and radius, chevron, width fitted to the text, identical in both views.
- *“To” column of the log*: the 7 px shift came from the empty “to” [« au »] pseudo-element, which counted
  as an item of the flex cell; it is removed on desktop. Columns of both views checked on
  the screenshots: aligned with their headers.
- *Screenshots added*: D20 refusal (Grand Prix, deck playing a proxy), D21 help of the deck sheet,
  C23 warning.

**Touch-ups from the screenshot review (2026-12-23).**

- *C23 warning on a lowered line*: placed in the composition, aligned under the line's
  detail (icon, discreet orange, rule), and agreeing in number: “1 borrowed card leaves the deck: it stays
  in “My loans”, and no proxy replaces it.” in the singular, “… they stay …, no proxy
  replaces them” in the plural.
- *Card cell of the log*: the metadata (“EN · 30th · from Unsorted”) take the
  `ledger__meta` class of “My loans” (grey, small), since the grid is shared.

**Line removed entirely, settled by the user (2026-12-23).** When a deck line that
holds borrowed cards is removed, the warning is shown at the top of the composition, in
place of the limit noted earlier (it disappeared with the line): “The borrowed card Awe leaves the
deck: it stays in “My loans”.”, or “N borrowed cards (Awe) leave the deck: they
stay in “My loans”.”. Same notice style as that of the line, `role="status"`. It stays
until the next line write from the composition or until it is closed (discreet button,
`aria-label` “Close notice” [« Fermer l'avis »]), and disappears on navigation: local interface state, nothing
persisted. A line lowered without being removed keeps its notice on the line, without a duplicate at the top.
Identifiers `deck-removed-borrowed-notice` and `deck-removed-borrowed-close`. Limit: only the
composition's line writes clear the notice; an addition through the “Add cards” panel
does not clear it.

**Test identifiers removed, to be justified at step E1.** `loans-inventories-open` (button removed
above) and `loans-returned` (the “Returned” section no longer exists, its loans are in the log);
`loan-returned` is no longer rendered in “My loans” (a closed loan is no longer there). The baseline
`docs/qa-baselines/testids-lot-14b.txt` is regenerated. `loan-dates` now designates only the
“from” date (the “return expected” line is `loan-due`, the “copies to return” is
`loan-line-remaining` “2 / 3”).

**Choices to validate.** “For a deck” is one menu per borrowing line (one deck per line; two lines
identical except for the deck are not merged); the deckbuilder block opens inside “Replace
proxies”; on mobile the home button is under “New game” for want of a shortcuts
column; the C23 warning is a note, not a refusal.

**Limits.** A loan is sorted on its first line (card); the log does not reopen a
loan; without a network, the sort and the view depend only on the address. A deckbuilder test
(“Borrow a card…” [« Emprunter une carte… »]) has already failed once on the local re-read that rebuilds the detail;
the test helpers re-expand until they see the section.

**For E1 (e2e).** Real journeys to cover: card sheet, borrowing for a deck with a change
of printing, “Return” from the deck, return “the deck gets a proxy back”, D20 refusal at a Grand
Prix, log (sort, deletion), home button in its two states. Screenshots:
`docs/qa-baselines/lot14b-d2/` (spec `frontend/tests/visual-baseline/lot14b-d2.spec.ts`).

## Step E1, validation (2026-12-23)

Done by the qa-tests agent. No production code touched.

**Covered in e2e** (projects `real-backend` at 390 px and `desktop-real-backend` at 1440 px, against a real back end;
scenarios in `frontend/tests/e2e-real/support/lot14bPrets.ts`, specs `lot14b-prets.spec.ts` of both
folders, 11 per width):

- loan from a storage place, partial then full return, the closed loan leaves “My loans” and enters the log;
- loan from a deck (icon, mention), line lowered below its lent cards (D14, line split towards “Unsorted”);
- Grand Prix game refused while a card of the deck is lent (D12), accepted after a return dated before
  the tournament; refused for a deck with proxies (D20), accepted when borrowed cards replace them,
  tournament over not checked (D22);
- D21: a borrowing makes a full-size deck “Complete” and withdraws its proxy permission, “Return”
  from the deck line restores it (message “The deck gets 1 proxy back”);
- borrowing without a deck, absent from what can be lent and from “Take from stock” (D7, D13), then put into a deck,
  sentence “gets N proxy(ies) back” on deletion and on return;
- deck line lowered then removed below its borrowed cards: warning on the line, notice at the top (C23);
- borrowing for a deck whose proxies are of another printing: `deck_card.reprint` then `loan.create` (C19);
- card sheet, “Borrow” and “Lend” prefilled (D17), home button in its two states (D18);
- “Sort by” menu of “My loans” and of the log, kept in the address and on reload, deletion
  of a loan from the log;
- offline: loan and borrowing for a deck, reload, network back, a single batch replayed without refusal,
  deck and loan mirrors up to date; an offline refusal (modifying a borrowing that serves a deck archived
  on the device) puts nothing in the queue.

**Identifiers removed (item 8).** No e2e targeted `loans-returned`, `loans-inventories-open`, or the text
“return expected” of `loan-dates`: the only use is in vitest, which now asserts their absence
(`loansD2.test.tsx`) and that `loan-due` no longer says “return expected” (`loans.test.tsx`). `loans-returned`
disappears because the “Returned” section no longer exists: a closed loan goes to the log (`journal-*`).
`loans-inventories-open` disappears because the “Storage places” button was removed from the “My loans” and
log views (the “My loans ×” chip is the way out). `loan-dates` now carries only the “from” date; the due date
is `loan-due`, the remainder to return `loan-line-remaining` (“2 / 3”). The census against
`testids-lot-14b.txt` sees none of the baseline disappear (regenerated at D2).

**Outdated assertions fixed** (they had been failing since Dexie version 11 and export format 5):
Dexie version 110 and `loans` store (`offline-db-schema`, `chercher-filtres` at both widths, `support/search.ts`),
`format_version` 5 (`support/lot12.ts`). `support/lot17.ts` exports `vdbCatalog` and `newFullDeck`.

**Figures.** pytest under coverage: 3806 passed, 2 `xfail`. vitest: 193 files, 3123 tests. Playwright:
184 tests (162 plus the 22 of this lot), including 11 more in each of `real-backend` (93) and
`desktop-real-backend` (78); `chromium` 9 and `desktop` 4 unchanged. ESLint, `tsc -p tsconfig.app.json` and
`typecheck:tests` without error. CRAP: back end 656 functions, none above 30, worst 21; front end with no rise;
baselines untouched. Identifier census, `check-docs-links` and `check-pwa-installability` green.

**Limits.** The offline refusal “borrowing for an archived deck” cannot be reached at entry (an
archived deck is not offered): the e2e plays it through the modification of a borrowing that served a deck archived on
the device; the other refusals remain in vitest. The D21 e2e waits for the reload of a hundred-card deck, where
“Unknown person” [« Personne inconnue »] stayed more than 5 s on desktop once: it therefore reopens the return panel while it
is not complete. Under load, 17 old tests failed in a full run (catalogue at 0, sign-in wall)
and passed again in isolation. The final full run was not redone after the correction of the 5 outdated assertions,
which were replayed alone.

## Closure (2026-12-23)

**State of the lot.** The nine steps are done: A1, B1 (`75d4d26`), C1
(`782fecf`), D1 (`7ef644d`), then A2 (`c57b9fd`), B2 (`1e7e7d6`), C2
(`c6cbdab`), D2 (`f958aba`) and E1, still to be committed at the time these lines
are written. The PR's CI will replay the e2e, whose full run was not
redone locally after the last corrections. The acceptance run on staging
is written ([recette.md](recette.md), T1 to T24) and has not been played. Nothing is
in production: v2.4.0 remains the served version, and R22 (`d4b7e2a9c615`)
has been tried neither on a copy of production nor on staging.

The decisions are all there: D1 to D22 from the user, including the answers
to the four questions of the plan (Q1 by D15, Q2 by D16, Q3 by D21, Q4 by D22),
and C1 to C29 from the architect in [plan.md](plan.md), C22 replaced by D21 and
C26 refined by D22.

**Known limits**, gathered from the steps:

- *Sorting of “My loans” and of the log.* A loan with several lines is sorted
  on its first line (the card). The log does not reopen a closed loan; it
  can only be deleted. Without a network, the sort and the view depend only
  on the address.
- *Notice at the top of the composition* (removed line that held borrowed
  cards). Only the composition's line writes clear it: an
  addition through the “Add cards” panel leaves it displayed.
- *D20 offline.* The twin does not judge a deck the device no longer knows
  (deleted): the server judges it at replay on its frozen lines. The frozen
  list of a deleted deck, which the server counts as real, does not exist
  on the client side.
- *Offline status.* As in Lot 17, the “Complete” status is not
  recomputed offline: a deck that a borrowing makes complete keeps “In
  preparation” and its proxy permission on the device until
  synchronisation. The exit of the card, however, restores the permission at
  once. No loss, no extra refusal.
- *Borrowing for an archived deck.* The offline refusal exists, but cannot be
  reached at entry, since an archived deck is not offered: the e2e
  plays it through the modification of a borrowing that served a deck archived on
  the device. On the server side, changing the date of a return of such a borrowing is
  not refused: the refusal only comes at the entry of copies.
- *D12 after a D14 move* (C7). The copies moved to “Unsorted” are
  no longer lent from the deck: for a past date, D12 no longer
  sees them.
- *Frozen list of a deleted deck* (C23). It counts as real the
  borrowed copies that have just left.
- *D20 on the current state of the deck* (C26, D22). For a tournament in progress or
  upcoming, a game entered afterwards with a deck that has gained proxies
  since is refused, and a game whose deck has lost some passes. A tournament
  that is over is no longer checked.
- *Queue from a v2.4* (C28). A championship game of a tournament in progress,
  played with a deck with proxies, entered offline in v2.4 and still in the queue at
  the update, would be refused at replay and would remain visible in
  Synchronisation. A case judged unlikely and accepted.
- *Address book.* A venue is added by its name alone; city and notes cannot
  be entered from the Address book.

**Instability seen in e2e, to be settled by the user.** On desktop, on the
hundred-card deck of the D21 test, just after a reload, the line's
“Return” panel closed once on its own, and another time it
displayed “Unknown person” for more than five seconds instead of the lender's name.
At step D2, a deckbuilder test (“Borrow a card…” [« Emprunter une carte… »]) had already
failed once on the local re-read that rebuilds the detail. The e2e test works around the
fault: it reopens the panel while it is not complete
(`frontend/tests/e2e-real/support/lot14bPrets.ts`, around line 423, 45 s
`toPass` loop). The cause is not established; the leads are the reading of the
address book persons (`useLocalPlayers`) and the local re-read that rebuilds the
line's detail after the reload. Nothing is decided: fix before the
release, or note the limit and take it up later.

**Step D2 choices still to be validated** (“Choices to validate”, above):
“For a deck” is one menu per borrowing line, and two lines identical
except for the deck are not merged; the deckbuilder block opens inside
“Replace proxies”; on the phone, the home button is under
“New game”; the C23 warning is a note, not a refusal. The
acceptance run shows them (T9, T12, T17); the user confirms them or revisits them
at that point.

**Still to do**, in the order of [recette.md](recette.md): closure
commit (E1 is, `35f2c02`), PR and green CI, acceptance run on staging, `chore(release): v2.5.0`
by the user, trial of R22 on the previous day's copy, release and
deployment, readings, then the entry in `docs/CHANGELOG.md`, the current state of
`CLAUDE.md` and the rollback of `docs/reference/deploiement.md`.

## After closure (2026-12-23)

The user re-read the closure and asked for three interface touch-ups.

**A line's “Return” panel no longer closes on its own.** The cause: its
open state lived in the detail line (`DetailLine`). But the composition
replaces its tables with a loading screen as soon as a read starts again (catalogue
being read, lines or facts re-read), and the line, unmounted, loses its state.
The state is now held by `DeckComposition`, like that of the open details
(`returningOf` and `toggleReturning`, one key per line). The panel also keeps
the previous display during its own re-reads (`useLastDefined` on borrowings
and the address book). The e2e test no longer has its `toPass` loop: it opens the panel once,
waits for the name, confirms.

**“Unknown person” is no longer shown wrongly.** `personName` renders “…” as long as
the address book has not been read, and “Unknown person” only for a person absent
from the address book once read. The panel's “Return” button stays greyed out until the address book is read.
The rule applies everywhere the name is rendered: “My loans”, loan cards, log,
overdue alert on the home screen, entry of a borrowing for a deck.

**The C23 warning is more visible.** The text and logic do not change, and the look will be used again under D23. Still a note, without refusal: background
tinted orange, border and thick left rule, solid icon, text in the text colour
for contrast, and what leaves the deck in bold. The top notice of a removed line
has the same look (`.deck-card-notice`, `loans.css`).

**Home on the phone.** “New game” and the loans button sit side by
side, half each, on the same pill shape (`.home-actions`, the class
`home-new-game` is reused). At 320 px they go one under the other. Desktop does not
change. Screenshots 01 and 07 of `docs/qa-baselines/lot14b-d2/mobile-390x844/` are redone;
screenshots 16 and 17 (the C23 note, in the new look) will be after D23, which changes this rule.

## Settled on 2026-12-23, after closure (D23)

**D23.** When a deck line that holds borrowed cards is lowered (the
“−” of the composition), the borrowed card leaves the deck and stays in
“My loans”, on a line of the same borrowing without a deck, **and a proxy takes its
place**, as on the return of a loan (D19). The proxy permission is restored
to the deck if it had been withdrawn from it, symmetrical with D21. Decided by
the user on reviewing screenshot 16 of C23. For this case, D23
replaces C23, which let the card leave without replacing it: the line dropped
by one copy.

## Design of step A3 (2026-12-23)

The architect's decisions C30 to C36 are in [plan.md](plan.md),
“Design decisions (A3)”, with cases N28 to N36 and R21. In short:

- **The client decides the swap (C30).** The gesture computes its write as
  before, then adds to it one copy and one proxy per borrowed card it
  would send out: a “−” on a line (2, 0) entirely borrowed writes (2, 1),
  and not (1, 0). The server applies the line written, the card's exit
  remaining that of C23 (line of the same borrowing without a deck, most recent borrowings
  first).
- **The permission goes first (C31)**, through the `deck.update`
  `proxy_allowed: true` that the client already queues before any line that adds
  proxies, since Lot 17. Nothing new on the server: the line alone,
  on a deck without permission, is still refused (R21).
- **Order unchanged (C32).** The “−” keeps the proxies; owned copies leave
  before borrowed cards, which only leave at zero owned. C23 did not
  send borrowed cards out first: “first” there designated the order
  of the passes (borrowed, then D14's lent).
- **Scope (C33).** D23 applies to every write of the composition except the
  explicit removal of the line: the “−” of a line, at 1 included (Q6: a
  borrowed line (1, 0) goes to (1, 1), and only the next “−”, on a
  line that no longer holds a borrowed card, removes it), the “−” and the
  removal of the “owned” part. C23 holds, without a proxy, for the explicit
  removal of the line by its button (“Remove … from the deck”), the change of
  printing, the deletion of the deck, the import and update from VDB,
  and every write through the API or `/sync`. The notice at the top of the composition therefore only
  appears on explicit removal of a line that holds borrowed
  cards: the “−” that removes a line already swapped sends no
  borrowed card out.
- **Status and championships (C34).** After the swap, the deck plays a proxy:
  “In preparation”, permission restored, refused in a championship for a
  new pair (D20), except for a tournament that is over (D22). D12 does not move.
- **Texts (C35).** “1 borrowed card leaves the deck, replaced by a
  proxy: it stays in “My loans” until it is returned.”, “N borrowed
  cards leave the deck, replaced by N proxies: they stay in
  “My loans” until they are returned.”, then “The deck allows proxies
  again.” if the deck no longer allowed them. The “−” that swaps says
  “Replace with a proxy a borrowed card of …”, at 1 as above it; at 1
  without a borrowed card, it keeps “Remove … from the deck”. The top notice of a
  removed line keeps its text.
- **Contract unchanged (C36).** No route, `/sync` type, field, column
  or revision; no server code. Shared case table
  `backend/tests/fixtures/borrowed_swap_cases.json`, read by the server and, at
  step D3, by the client's pure function. The server tests are green
  from A3. A queue stored before D23 keeps the effect of C23.

**Limits added.** D20 no longer sees in the deck, for past days, the
card sent out by the swap (like C7 for D12), which only matters for a
tournament in progress or upcoming and a new pair. Offline, the status only
changes at the refresh that follows synchronisation (Lot 17), and the
sentence “The deck allows proxies again.” is missing on a device that
still believes the deck allowed; the permission is restored all the same.

## Settled on 2026-12-23, in answer to Q5 to Q7

**Q5.** The “−” of a line that holds only borrowed cards (and
proxies) swaps a card for a proxy instead of lowering the total: a
line (2, 0) goes to (2, 1), then (2, 2), then (1, 1). Proposal retained.

**Q6. Swap first.** On a line with a single, borrowed copy, the
first “−” puts a proxy in its place, (1, 0) becoming (1, 1); only a following “−”
removes the line. Variant retained, against the proposal of step A3
(which removed the line without a proxy). Explicit removal by the line's
button keeps C23.

**Q7.** A removed line that held borrowed cards does not restore
the proxy permission, since no proxy comes in. Proposal retained.

## Steps C3 and D3, offline and interface of D23 (2026-12-23 and 2026-12-24)

**C3, offline (commit `0fc7332`).** No gap: `saveDeckCard` already queues
`deck.update { proxy_allowed: true }` ahead of a line whose proxies go up,
in the same queue transaction (C31). The D23 swap inherits it, and
the interface only has to write the line with one more proxy per borrowed card
that leaves. `removeDeckCard` queues only a `deck_card.delete`, without permission
(Q7). A queue from before D23 replays without refusal. Tests in
`frontend/tests/unit/offline/loansD23.test.ts`. The fake server of the tests
refused any lowering of a line without acquisition, a fault the real server does not
have: fixed. It still does not model the exit of a borrowed card,
verified by the local projection and by the server tests.

**D3, interface.** The pure function `keepBorrowedPlaces(line, next)`
(`features/decks/deckTablesModel.ts`) adds one copy and one proxy per borrowed
card that would leave, and returns `null` only if no copy remains.
Its tests follow the shared table and check that the table's gesture is
indeed what `lowerLine` and `partWrite` compute. It applies to the “−”
of the line, to the “−” of a part and to the removal of the part of real copies.
The “−” that swaps is called “Replace with a proxy a borrowed card of
X (EN)”. The notice under the line says “1 borrowed card leaves the deck,
replaced by a proxy: it stays in “My loans” until it is returned.”
(plural agreement as needed), followed by “The deck allows proxies again.”
when the device knew the deck had no permission. The line's help now
says “… : below that, each borrowed card that leaves is replaced by a
proxy.”

**Line trash button, decided by the user on reviewing D3.** The
trash button removes the whole line at once; the steppers go through all the
D23 steps. The trash button (`deck-card-line-remove`, “Remove the whole line X
(EN) from the deck”) follows C23: real copies, borrowed ones and proxies leave
together, borrowed cards without a proxy in their place, with the notice at the top of the
composition, and without restoring the permission (Q7). It is the only way to this
notice. One per deck line, always visible: at the end of the table row
for a card with one line, next to the stepper of each line in the detail
for a card with several lines. The part removals (`deck-card-detail-remove`)
keep “Remove from the deck” [« Retirer du deck »], in text only, so as not to be confused with it.
A part that holds at least one borrowed card is titled “real copy”
(“real copies”) instead of “owned”; without a borrowing, nothing changes.
`data-testid` census: 1288, one identifier added.

**Limits.** The margin reserved for the trash button takes 24 px from the name on a row
on the phone; not checked on a crypt row loaded with disciplines, to
look at during the acceptance run. The “Change printing” panel of a line
(`reprinting`, in `DetailLine`) still closes when the composition re-reads
while it is open, as the “Return” panel did before its
fix; outside the lot, left as is. The C23 e2e
(`frontend/tests/e2e-real/support/lot14bPrets.ts`) still targets the old
behaviour: it is to be redone at step E2.

## Step E2, validation of D23 (2026-12-27)

**e2e.** Against the real back end, at both widths, in
`frontend/tests/e2e-real/support/lot14bPrets.ts`: the C23 scenario follows D23
(the “−” of an entirely borrowed line gives (2, 1), permission kept, borrowing
split between the deck and a line without a deck; removal at once goes through the
trash button, with the notice at the top). Four scenarios are added: the “−” at 1 that
swaps then removes (Q6, N35), a deck made “Complete” by the borrowing whose
“−” restores the permission and the “In preparation” status (D21, N32), the
trash button on that same deck, which does not restore the permission (Q7, N36), and the
“−” offline, queued as `deck.update` then `deck_card.upsert` and replayed as
one batch without refusal (C31). The (2, 2) then (1, 1) steps of Q5 are left to the client
and server tests. The 30 tests of the lot pass; the full e2e suite
is left to the PR's CI.

**Defect found and fixed: the composition rendered once with stale
facts.** The D21 scenario of step E1 failed 4 times out of 5 at 390 px: the
“Borrow” button of an open detail disappeared under the click. The Playwright
traces show that, when a deck loads, the composition first rendered
all its cards under “Not in the local catalogue” [« Hors catalogue local »], then its real groups about a
hundred milliseconds later, which rebuilt the rows and closed
what had just been opened. The cause: `useLiveQuery` keeps the old result
when its query changes, and `useDeckCardFacts` returned the empty table of the list
from before the lines arrived as if it were that of the real cards. The
result now carries its key, and the hook returns `undefined` until the
read of the current list has succeeded
(`frontend/src/features/decks/useDeckCardFacts.ts`, test
`useDeckCardFacts.test.tsx`); the composition no longer relays the facts of the
empty list. The defect dated from before the lot; step D3, by making the
rendering heavier, had widened the window. After the fix, the scenario passes 5 times
out of 5 at 390 px (one rerun counted as failed because of an `EPERM` while cleaning up the temporary
database under Windows, unrelated to the test) and the 30 tests of the lot pass.

**To watch.** The other readers of `useDeckCardFacts` (assembly
checklist, statistics, played version, “Take from stock”, deck list)
now see `undefined` for an instant when the list changes, instead of a
stale result; the vitest suite passes, and the acceptance run checks that they do not
flicker. `useDeckStockAvailability` relies on the same mechanism and has
not been checked.

**Counts.** pytest: 3838 tests collected (3836 expected green, plus the 2
`xfail`); vitest: 3170 tests in 197 files, all green; Playwright: 192
tests (9 `chromium`, 97 `real-backend`, 4 `desktop`, 82
`desktop-real-backend`); census: 1288 `data-testid`.

## Acceptance run on staging (2026-12-28)

Acceptance run ([recette.md](recette.md)) played on 2026-12-28 on staging, branch
`lot-14b-prets` at `622243e`, with the account `recette-lot14b`, filled by a
preparation script, and `recette-lot18` for T23: T1 to T24, T12b and T21b
compliant. The automated tests covered the rest; the acceptance run looked at the
rendering, the touch, the phone and real queues. T22 replayed two queues
entered offline on the phone (5 operations, including a
`deck_card.reprint` followed by a `loan.create`, C19, then 4 returns), all
applied. T23 replayed a queue written by v2.4.0 after the
branch and R22 had gone in (7 operations, 7 applied), the IndexedDB database moved to 110
without loss.

The step D2 choices left to validate (“For a deck” as one menu per borrowing
line, the deckbuilder block inside “Replace proxies”, the home
button, the C23 note) are confirmed by T9, T12 and T17, in the form
given to them by the touch-ups after closure and D23.

Four follow-ups, not blocking the release, are deferred to issues:

- #100 (T6): a deck's picker does not offer a borrowed card without a deck
  (D13), and the way to play it (add it as a proxy, then assign it the
  borrowing) is not guessable. The need: add it to the deck in one gesture
  (D24 proposed in the issue);
- #101 (T14): when D12 and D20 refuse a game together, the two messages
  follow each other without a line break; the quantities (“x lent cards”,
  “x proxy cards”) are to be put in bold;
- #102 (T16): the “Borrow” and “Lend” buttons of a card's sheet
  do not have the look of those of “My loans”;
- #103 (T19): on the phone, the Rename and Delete buttons of the Address book
  wrap under the name.

The first CI run of the PR, on `e23672a`, failed on a Lot 17 test,
“illegal deck with one proxy” [« deck illégal à un proxy »], at both widths: its selector
`/^Retirer .* du deck$/` found both the “−” and the D3 line
trash button. The selector now excludes the trash button
(`frontend/tests/e2e-real/support/lot17.ts`), without changing the application's
code; CI green on `622243e`.

## Verified at closure (2026-12-28)

CI of PR #99 green on `622243e`, then on `5a97bd1`
(`chore(release): v2.5.0`): pytest 3836 green and 2 `xfail` (3594 before the
lot), with 15 warnings; vitest 3170 tests in 197 files (2818 in
180); Playwright 192 tests (162), that is 9 in `chromium`, 97 in
`real-backend`, 4 in `desktop` and 82 in `desktop-real-backend`; CRAP without
rise on both layers; `data-testid` census against
`docs/qa-baselines/testids-lot-14b.txt` (1288 identifiers, none disappeared).

The Frontend job of `5a97bd1` first failed on an unhandled rejection,
“window is not defined”, thrown by `CatalogProvider.tsx` after the end of
`tournamentReportVersions.test.tsx`: an end-of-test race, unrelated
to the lot. Rerun, it passed. The race is tracked in #104, and the
15 pytest warnings in #105.

## Going live (2026-12-28)

Trial of R22 on the night's backup, `vtes-20261228T033001Z.db`, copied
into a temporary folder: the upgrade leaves the 33 previous tables
identical, journal included (983 lines, `loan_id` null everywhere), creates the
three empty tables, `integrity_check` ok, no foreign key discrepancy; the
downgrade then the upgrade again give the same state (detail in
[recette.md](recette.md)).

Production release: PR #99 merged (`ed713c1`) at 15:32 UTC, release
`v2.5.0` published on that commit at 15:37, then `ansible-playbook gurchon_hall.yml`.
The first pass backed up the database
(`vtes-avant-deploiement-20261228T154024Z.db`), ran R22 and restarted the API
in 2.5.0, then stopped on the front end, while reading the release
notes: the GitHub token of `ops/secrets/github/token.txt`, created on
2026-11-17, had expired, and the GitHub API returned 401. For a few
minutes, the v2.4 shell therefore spoke to the v2.5 server, which C16 foresees.
The user replaced the token; the second pass, without failure, took again
a copy (`vtes-avant-deploiement-20261228T154446Z.db`) and built the front end
at 15:46 UTC, with the v2.5.0 notes in `release-notes.json`. Staging
was redeployed on the `v2.5.0` tag straight after.

Read-only readings: `/health` returns `2.5.0`; `alembic current` returns
`d4b7e2a9c615`; `GET /prets` returns 401 without a cookie; the journal counts its
983 operations, and no loan exists yet. Still to be read at the
first real entry: the `sync.batch` line without refusal, the Account screen
(“Application 2.5.0 · Server 2.5.0” [« Application 2.5.0 · Serveur 2.5.0 »]) and the IndexedDB database at 110 on each
device, then a `loan.create` at the first loan. The rollback is described
in [deploiement.md](../../reference/deploiement.md).

A request arose while going live: that the update popup
show the notes of all the versions missed, from the most recent to the
oldest (#106).

## Known limits, at production release

Those of the closure (above) remain true. To them are added:

- a `loan.*` operation sent to a v2.4 server is refused there with a 422 and
  isolated by bisection: back end and front end are deployed together, and a
  rollback leaves those entries to be redone after upgrading again;
- the downgrade of R22 is refused from the first synchronised loan; beyond that, a
  return to v2.4.0 goes through restoring the pre-deployment
  copy;
- the playbook's GitHub token expires: a production release that fails at
  reading the release notes leaves the API up to date and the front end on the old
  version, until the next pass (`docs/reference/deploiement.md`).
