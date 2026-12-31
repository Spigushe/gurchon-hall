# Lot 14b: acceptance run on staging and going live

> Status: proposed on 2026-12-23, played on 2026-12-28 on `gurchon-staging.spigushe.com` (branch `lot-14b-prets`, `622243e`, account `recette-lot14b`, and `recette-lot18` for T23): T1 to T24, T12b and T21b compliant; follow-ups deferred to issues #100 to #103. Put into production on 2026-12-28 (v2.5.0, PR #99, tag on `ed713c1`)
> Lot: 14b, card loans (v2.5)
> See also: [plan.md](plan.md) (case table, client writes), [decisions.md](decisions.md) (D1 to D23, C1 to C36), [../18-impression-proxy/recette.md](../18-impression-proxy/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

One revision, R22 (`d4b7e2a9c615`), which creates three tables (`loan`, `loan_line`,
`loan_return`, 36 in all) and recreates the `sync_operation` journal with a
`loan_id` column; no data conversion. Four new `/sync` types
(`loan.create`, `loan.update`, `loan.return`, `loan.delete`) and six
routes under `/prets`: 84 operations on 52 paths. The IndexedDB database moves
from version 10 to version 11 (110 in the Application panel), with a
`loans` store. The account export moves to form 5. What changes in use:

- “My loans”, a fictitious storage place of the Collection, which shows the current
  loans in both directions, and its “Loan log” for closed loans;
- lending from a storage place or from a deck, returning in part or in full,
  modifying, deleting;
- borrowing, with or without a deck: a borrowed card can stand in for a
  proxy in a deck, and the proxy comes back when it is returned;
- entering a game or a tournament refuses, in a National Championship, a
  Grand Prix and a Continental Championship, a deck that has a lent card (D12)
  or plays a proxy (D20, VEKN 4.5), except for a tournament already over (D22);
- “Borrow” and “Lend” from a card's sheet, the home screen button,
  overdue loans flagged on the home screen;
- direct addition of a person or a venue in the Address book.

Nothing is written in production: everything is played on staging. The
“Auto” column of each test says what an automated test already covers (e2e of the lot:
`frontend/tests/e2e-real/lot14b-prets.spec.ts` and its desktop twin, fifteen
scenarios per width). Attention goes to what they do not see: the real
rendering, the touch, real devices, a real waiting queue, and the cases
the e2e does not play (National and Continental Championships, D15, D16, overdue loans,
export, Address book).

## Trial on a copy of production

Done on 2026-12-28 (going live, step 2), on the backup of that very
night, `vtes-20261228T033001Z.db`, fetched by `ops/fetch_backups.sh` and
copied by `compare_db.py backup` into a temporary folder; the original
backup and `backend/vtes.db` were not opened for writing. Result,
matching the expectation below:

- `upgrade head` runs `c18e5a7d3f20 -> d4b7e2a9c615`;
- `diff` before and after: the 33 previous tables identical line by line, including
  `card_copy` (1051), `deck_card` (455) and `game` (2); the
  `sync_operation` journal keeps its 983 lines, only the `loan_id` column is
  reported, null on all 983; `loan`, `loan_line` and `loan_return` created
  empty; `integrity_check` ok, no foreign key discrepancy;
- `downgrade c18e5a7d3f20`: identical to the original, table by table; then
  `upgrade head`: identical to the first pass.

What was to be read there:

- `alembic upgrade head` runs R22;
- `compare_db.py diff` before and after: the 33 previous tables identical,
  journal included (same number of lines, `loan_id` null everywhere; if the tool
  reports the new column as a difference of shape, that is expected), three
  new empty tables, `integrity_check` ok, no foreign key discrepancy;
- `alembic downgrade c18e5a7d3f20` then `upgrade head` on the same copy:
  identical to the original. The downgrade is allowed as long as no loan exists or is
  in the journal, which is the case of a database that has never served v2.5.

## Before starting

Order matters for one thing only: T23 (replay of a v2.4 queue) is
prepared **while staging still serves v2.4.0**. Once the branch is
deployed, R22 has run and v2.4 no longer restarts there. Unlike R21,
R22 downgrades as long as no loan exists or is in the journal, across the whole
staging database and not just for one account: as soon as the acceptance
data below is created, the downgrade is refused (see the variant of
T23).

### Data to prepare on staging

A dedicated acceptance account, `recette-lot14b` (staging only, password
outside the repository), to be filled through the API as for Lot 18, once the branch is
deployed. Nothing is created yet. All lines are in English unless
stated; dates are read relative to the day of the acceptance run.

| Data | Used by | Content |
| --- | --- | --- |
| Address book | T1, T6, T19 | “Alice” (outgoing loans), “Marc” (borrowings); no “Claire” (created on the fly in T1) |
| Blue binder [« Classeur bleu »] | T1, T2, T16 | storage place, 3 Deflection available |
| Unsorted | T6, T16 | 2 Dodge available, of another printing than those of deck P1 |
| P1 Prêteur | T3 to T5, T13, T14 | legal deck without proxy, which plays 2 real Dodge and 3 real Govern the Unaligned |
| P2 Presque complet | T10, T12b, T14, T15 | legal deck that allows proxies, a single proxy (Bum's Rush), the rest real |
| P3 Proxies | T7 to T9, T11, T14, T15, T22 | deck that allows proxies: Blood Doll, 2 EN proxies; Deflection, 2 FR proxies |
| P4 Archivé | T7 | archived deck, Blood Doll, 1 proxy |
| P5 Retirer | T12 | deck that allows proxies: Awe, 3 proxies |
| Tournaments | T13 to T15 | “GP du jour” (Grand Prix, today), “GP deux jours” (Grand Prix, yesterday and today), “National” and “Continental” (today), “Standard” (standard tournament, today), “GP terminé” (Grand Prix, a week ago) |

## Tests

### Lending

- [X] **T1. Lend from a storage place, to a new person** (auto: e2e
  “loan from a storage place, partial then full return…” [« prêt depuis un rangement, retour partiel puis complet… »], at both
  widths; vitest of the entry form).
  *Actions*: Collection, “Storage places” sheet, “My loans” (just below
  “Unsorted”); “Lend”; person “Claire” typed on the keyboard, source
  “Blue binder”, 2 Deflection, loan dated three days ago, expected return
  date in a week, a note.
  *Expected*: the address book suggests known names; “Claire” is created on
  save (D3). The loan appears under “Lent” with its columns
  (Card, Remaining “2 / 2”, Who, From, Due, Notes) and the
  `ArrowsLeftRight` icon of “My loans”. In “Blue binder”, Deflection has
  only 1 available; the detail of the collection line shows a “My
  loans” zone of 2 (D2, D8). The “My loans ×” chip goes back to the Collection.

- [X] **T2. Partial return, then full, then the log** (auto: same e2e).
  *Actions*: on the T1 loan, “Return” 1 copy at the suggested date;
  then “Return” the last one, changing the date: first four days ago,
  then yesterday. Open “Loan log”.
  *Expected*: the suggested date is today's (D6). After the first return,
  the loan stays in “My loans”, “1 / 2”, and the binder gets 1 available back.
  The date four days ago, earlier than the loan, is refused before sending. After the second, the loan leaves “My loans”
  and enters the log, one row per card (card, quantity, who and the direction,
  from, to, truncated notes), most recently closed first. The counter and the
  home button no longer count it. The log does not reopen a loan.

- [X] **T3. Lend from a deck** (auto: e2e “loan from a deck: icon and
  mention on the deck…” [« prêt depuis un deck : icône et mention sur le deck… »]).
  *Actions*: “Lend” to “Alice”, source “P1 Prêteur”, 2 Dodge; then
  try to lend a third from the same deck.
  *Expected*: the source only offers what the deck can still lend (its
  owned unlent real cards), the third is refused. The deck's Dodge line
  keeps its 2 copies, counted as owned, with the `HandArrowUp` icon
  and the number 2; the deck carries “with at least one card on loan” after
  its status, in the list, the deck page, the desktop preview and
  the home screen (D2, D12). The deck's status does not change.

- [X] **T4. Lower the line below its lent copies** (auto: same e2e; D14).
  *Actions*: in P1 Prêteur, move Dodge from 2 to 1, then to 0.
  *Expected*: no refusal. In “My loans”, Alice's loan keeps its
  2 Dodge, one then both on a line drawn from “Unsorted”; the deck
  icon follows (1, then nothing), and the mention disappears when the deck no longer
  has a lent card. Returning this loan (for what follows) frees the Dodge in
  “Unsorted”.

- [X] **T5. An overdue loan** (auto: vitest `loansModel.test.ts` and
  `loans.test.tsx`; no e2e; D9).
  *Actions*: lend 1 Govern the Unaligned from P1 Prêteur to “Alice”,
  dated ten days ago, return expected yesterday. Open the home screen, then the loan.
  *Expected*: the home screen flags the overdue loan with a single block leading to “My loans”
  (three loans named at most, then “and N more”), with pictogram and
  sentence, never colour alone. In “My loans”, the Due column
  shows the date alone, in orange, followed by the “Overdue” badge. The loan is
  placed first in the default sort. Keep it for T13.

### Borrowing

- [x] **T6. A borrowing without a deck is offered nowhere** (auto: e2e “a
  borrowing without a deck is neither lendable nor taken from stock (D7, D13)…” [« un emprunt sans deck n'est pas prêtable ni pris au stock (D7, D13)… »]).
  *Actions*: “Borrow” from “Marc”, 2 Raven Spy (card absent from the
  collection), without a deck. Then look for Raven Spy in a deck's picker,
  the `+` of a table, “Take from stock”, the source of a loan, and a VDB
  import of a list that contains it.
  *Expected*: the borrowing appears under “Borrowed”. The Collection has a Raven
  Spy line at zero owned, under “All” and not under “Proxy”, with the
  “My loans” zone of 2. None of the five paths offers it (D13): VDB import
  does not take it from the borrowing.
  *Result (2026-12-28)*: compliant. In use, the path to play a borrowed
  card in a deck (add it as a proxy, then assign it the borrowing) is not
  guessable from the picker: the simplification is deferred to issue
  [#100](https://github.com/Spigushe/gurchon-hall/issues/100) (D24 proposed).

- [X] **T7. Borrow for a deck, same printing** (auto: e2e “…then serves
  a deck” [« …puis sert un deck »]; D19, C19, C20).
  *Actions*: “Borrow” from “Marc”, 1 Blood Doll EN, “For a deck”.
  *Expected*: the menu offers P3 Proxies (served as is) and the decks that
  do not have the card but allow proxies; neither P4 Archivé, nor a deck
  without proxy or permission. After sending, P3's Blood Doll line moves from
  2 proxies to 1, keeps 2 copies, carries the “borrowed” icon and the number
  1; the deck carries “with at least one borrowed card”. “My loans” says the
  deck served. The Collection does not count the card in the deck zone, but
  in “My loans”. From P3, try to lend that Blood Doll: refused (a
  borrowed card is not lent).

- [X] **T8. Borrow for a deck whose proxies are of another printing**
  (auto: e2e “a borrowing for a deck whose proxies are of another
  printing changes their printing first (C19)” [« un emprunt pour un deck dont les proxies sont d'une autre impression change leur impression d'abord (C19) »]).
  *Actions*: “Borrow” from “Marc”, 1 Deflection EN, “For a deck”, P3
  Proxies (proxies in FR).
  *Expected*: the menu files P3 among the decks whose printing differs. After
  sending, the Synchronisation screen shows a change of printing of the
  proxies then the borrowing, in that order, without refusal; P3 has a
  Deflection EN line (1 copy, borrowed) and an FR line of 1 proxy.

- [X] **T9. From the deckbuilder: “Replace with a borrowed card”**
  (auto: vitest `loansD2.test.tsx`; the e2e “…then serves a deck” puts a current
  borrowing into a deck).
  *Actions*: “Borrow” from “Marc” 2 Blood Doll EN, without a deck. Then P3
  Proxies, detail of Blood Doll (1 proxy after T7), “Replace proxies”,
  “Replace with a borrowed card” block: put 1 copy of that
  borrowing into it. Reopen the block and choose to borrow a card, without saving.
  *Expected*: the block offers the current borrowing without a deck; after sending, the
  borrowing line splits in two in “My loans” (1 for P3, 1 without a deck)
  and the deck line has no more proxy. “Borrow a card” opens the
  prefilled entry form, P3 chosen. A line without a proxy does not have this block.

- [X] **T10. A deck made “Complete” by a borrowing, then “Return” from the
  line** (auto: e2e “a borrowing makes the deck “Complete”… (D21)” [« un emprunt rend le deck « Complet »… (D21) »]; D21, C24).
  *Actions*: “Borrow” from “Marc”, 1 Bum's Rush for P2 Presque complet.
  Open the deck's edit sheet. Then, on the Bum's Rush line,
  “Return”.
  *Expected*: after synchronisation, P2 is “Complete” and no longer allows
  proxies (D21, Lot 17 rule); the edit sheet says that the
  return will restore the permission, and the box can still be unticked. The
  “Return” panel says “The deck gets 1 proxy back in place of this card.” and
  “Borrowed from Marc”. After the return, the line takes its proxy back, the deck
  goes back to “In preparation”, the permission is restored automatically, and the borrowing
  leaves “My loans” for the log. To note: offline, the device keeps
  “In preparation” and the permission until synchronisation (known
  limit, see decisions.md).

- [X] **T11. Close or delete a borrowing that serves a deck** (auto: e2e “…“the
  deck gets N proxies back”” [« …« le deck retrouve N proxies » »]; C21).
  *Actions*: from “My loans”, “Return” the whole T7 borrowing; make a
  borrowing for P3 again, then delete it.
  *Expected*: the confirmation of the return as well as that of the deletion says “the
  deck “P3 Proxies” gets 1 proxy back” (plural above one); the
  deck line takes its proxies back, without refusal (a return is never refused,
  even for an archived deck, a case covered by pytest).

- [X] **T12. Lower then remove a line that holds borrowed cards**
  (auto: e2e of D23 and C23; D23, Q5 to Q7, line trash button).
  *Actions*: borrow 2 Awe for P5 Retirer, which take the place of 2 of
  its 3 proxies. On the Awe line, tap “−” once, then the trash button at the
  end of the row. Close the notice. Put back an Awe line of a single copy
  and borrow 1 Awe into it; tap “−” twice. Finally, put back 1 borrowed
  Awe, archive P5, then open the deletion confirmation without
  confirming.
  *Expected*:
  - at the first “−”, the button is called “Replace with a proxy a borrowed
    card of Awe (…)”; the line keeps its total, with one more proxy,
    and the warning aligned under the line says “1 borrowed card leaves the
    deck, replaced by a proxy: it stays in “My loans” until it is
    returned.”, without refusal; the part holding the borrowing is titled
    “real copy”;
  - the trash button (“Remove the whole line Awe (…) from the deck”) removes everything at
    once, without a proxy in place: the notice at the top of the composition (“The borrowed
    card Awe leaves the deck…”) closes through its button and disappears on
    navigation; an addition through “Add cards” does not clear it (known
    limit);
  - on the line with a single copy, the first “−” puts a proxy in place
    of the borrowed card (Q6), without a top notice; the second removes the line,
    without a notice;
  - each time, the borrowing still runs, without a deck, in “My loans”;
  - the deletion confirmation says that the deck has borrowed cards
    (D21);
  - on the phone, the trash button fits at the end of the row without cutting the name;
    to look at also on a crypt row loaded with disciplines (limit
    noted at step D3).

- [X] **T12b. A “−” on a deck made “Complete” by a borrowing** (auto:
  e2e of D23, D21 case; D23, C34).
  *Actions*: redo the T10 borrowing that makes P2 Presque complet “Complete”
  (the proxy permission is withdrawn from it), then tap “−” on the line of
  the borrowed card.
  *Expected*: a proxy takes back the place of the card; the line's
  warning ends with “The deck allows proxies again.”; the deck
  goes back to “In preparation”, “proxies allowed”; the borrowing still
  runs, without a deck. Offline, the status only changes after
  synchronisation (known limit), and the sentence about the permission is missing if
  the device has not re-read the deck since the borrowing.

### Championships (D12, D15, D16, D20, D22)

- [X] **T13. A deck that has a lent card** (auto: e2e “Grand Prix game
  refused while a card of the deck is lent (D12)…” [« partie de Grand Prix refusée tant qu'une carte du deck est prêtée (D12)… »], Grand Prix only;
  pytest and vitest on `lent_deck_cases.json`).
  *Actions*: with the T5 loan running, enter a game of P1 Prêteur in
  “GP du jour”, then “National”, “Continental”, “GP deux jours”,
  “Standard” (save it). Then move “Standard” to Grand Prix.
  Return the Govern dated today, and
  redo “GP du jour” then “GP deux jours”; finally correct the return
  date to the day before yesterday, in the loan's edit form, and redo “GP deux
  jours”. To finish, a “GP du jour” game where an opponent plays P1,
  with another deck for me, during a new loan from P1.
  *Expected*: refusal at the three championship levels, with the sentence “… has a
  card lent during the tournament: it cannot be played in a National Championship,
  a Grand Prix or a Continental Championship while the loan runs…” [« … a une carte prêtée pendant le tournoi : il ne se joue pas en championnat national, en Grand Prix ni en championnat continental tant que le prêt court… »];
  “Standard” accepts, and moving it to Grand Prix is refused (409). Returned the
  same day, the Govern came back in time for “GP du jour”, which passes; “GP
  deux jours” stays refused, the loan having run yesterday (D15), and passes once
  the return is dated the day before yesterday. The opponent playing P1 is not checked
  (D16).

- [x] **T14. A deck playing a proxy** (auto: e2e “Grand Prix game
  refused for a deck with proxies (D20)…” [« partie de Grand Prix refusée pour un deck à proxies (D20)… »], Grand Prix only; pytest and
  vitest on `proxy_deck_cases.json`).
  *Actions*: enter a game of P3 Proxies in “GP du jour”, “National”,
  “Continental”, then “Standard”. Enter P2 Presque complet (its proxy
  came back in T10) in “GP du jour”; borrow from “Marc” 1 Bum's Rush for
  P2, loan dated yesterday, and redo “GP du jour” (save it, for T15).
  Finally, with a current loan from P1 Prêteur, add a proxy line
  to it (ticking the permission if the screen asks) and enter P1 in
  “National”.
  *Expected*: refusal at the three levels, with the sentence “This deck plays N proxy(ies)
  during the tournament: proxies are not allowed in a National Championship,
  a Grand Prix or a Continental Championship (VEKN 4.5)…” [« Ce deck joue N proxy(s) pendant le tournoi : les proxies ne sont pas admis en championnat national, en Grand Prix ni en championnat continental (VEKN 4.5)… »]; “Standard”
  accepts. P2 is refused with its proxy, then accepted when the borrowed card
  replaces it since the day before (it counts as real, D20). When D12 and
  D20 refuse together, both sentences are displayed.
  *Result (2026-12-28)*: compliant, played with “GP T14” and “Standard T14”
  in place of “GP du jour” and “Standard”. T13 had saved P1 in those
  two tournaments, in mono-deck: another deck would have been refused there for
  mono-deck (acceptance data to be separated). When D12 and D20 refuse
  together, the two sentences follow each other in one paragraph: a line
  break and the quantities in bold (“x lent cards”, “x proxy cards”)
  are deferred to issue
  [#101](https://github.com/Spigushe/gurchon-hall/issues/101).

- [X] **T15. A tournament over, a correction that keeps the pair** (auto: e2e,
  same test, “tournament over not checked” [« tournoi terminé non contrôlé »]; D22, C26, C27).
  *Actions*: enter a game of P3 Proxies in “GP terminé”. Then return
  the Bum's Rush borrowed for P2 in T14 (the proxy comes back), and correct the note
  of the P2 game saved in “GP du jour”.
  *Expected*: the “GP terminé” game is accepted (no D20 check
  on a tournament whose last day has passed), whereas “GP du jour” is
  still checked on the day itself (T14). The note correction passes despite the
  proxy having come back: the pair (deck of my row, tournament) has not changed.

### Shortcuts and screens

- [x] **T16. A card's sheet** (auto: e2e “card sheet: “Borrow”
  and “Lend” prefilled (D17)…” [« fiche d'une carte : « Emprunter » et « Prêter » préremplis (D17)… »]).
  *Actions*: Collection, Deflection line, then a line without any available copy.
  *Expected*: the line's sheet always offers “Borrow”, “Lend”
  only if there are available copies. Each opens the prefilled entry form (card,
  language, set; for a loan, the source is the first block that has available copies).
  Closing the entry form returns to the sheet.
  *Result (2026-12-28)*: compliant. The sheet's buttons have neither the
  icons, nor the order, nor the style of those of “My loans”; their
  harmonisation is deferred to issue
  [#102](https://github.com/Spigushe/gurchon-hall/issues/102).

- [X] **T17. The home button** (auto: same e2e; D18).
  *Actions*: home screen of an account without a current loan (after returning or
  deleting all those of the acceptance account, or another account), then with a
  current loan; on phone and desktop.
  *Expected*: without a current loan, “Lend a card”, which opens the entry form;
  with a current loan in either direction, “Track my loans”, which leads
  to `#/collection?rangement=prets`. On desktop, the button is last in the
  right column, under “Add a product”, same style; on the phone, it
  follows “New game”.

- [X] **T18. Sort, keep the view, delete from the log** (auto: e2e ““Sort
  by” menu…” [« menu « Trier par »… »]; vitest `loansModel.test.ts`).
  *Actions*: in “My loans”, “Sort by” each option; reload;
  open the log, sort, reload; delete a log row.
  *Expected*: by default, the due date (overdue first, then the nearest,
  then without due date), in each of the two lists; the address carries `&tri=…`
  and `&vue=journal`, without an extra history entry, and reloading keeps
  them. The log sorts by closing date by default. Deletion
  asks for confirmation, as in “My loans”. The “Storage places” button
  does not appear in these two views.

- [x] **T19. The Address book** (auto: vitest of the Address book; no e2e of the lot on
  direct addition).
  *Actions*: add a person “Denis” and a venue “Club du jeudi” through the
  field at the top of each list; redo “denis”; delete “Alice”.
  *Expected*: both additions pass, offline too; “denis” is refused
  (duplicate, ignoring case and accents). Alice's usage counter counts her
  loans, and deleting her is refused with the number of loans and a pointer to
  “My loans” (C13).
  *Result (2026-12-28)*: compliant, offline replay included. On the phone,
  the “Rename” and “Delete” buttons of an opponent wrap onto a
  line under the name (Lot 7 layout, which the loan counter lengthens):
  deferred to issue [#103](https://github.com/Spigushe/gurchon-hall/issues/103).

- [x] **T20. The account export** (auto: pytest of the export; D10).
  *Actions*: Account screen, export.
  *Expected*: `format_version` is 5; `loans` lists each loan with its
  lines and their returns; a line lent from a storage place names it, a
  line linked to a deck carries its `deck_id`, borrowing included.
  *Result (2026-12-28)*: compliant. Export at 14:49 UTC: `format_version`
  5, `schema_revision` `d4b7e2a9c615`; `loans` counts 11 loans, the same as
  the staging database (no. 8, deleted from the log in T18, is no longer there), with
  their returns, partial ones included (Wake with Evening's Freshness, 1 returned out of
  3). Lines lent from a storage place name it (“Classeur bleu”,
  “Non rangé”); those linked to a deck carry its `deck_id`, outgoing loan
  (Govern, P1) as well as borrowings (Blood Doll, P3; Bum's Rush, P2).

- [x] **T21. On desktop** (auto: `desktop-real-backend` project, same scenarios
  as T1 to T18; screenshots `docs/qa-baselines/lot14b-d2/`).
  *Actions*: redo T1, T2, T10 and T18 on a 1440 px screen.
  *Expected*: columns of “My loans” and of the log aligned with their
  headers, Due on one line, “Sort by” aligned to the right of the title,
  same field as the other lists; “Return”, “Edit”, “Delete” at the
  end of the row; nothing overflows.

- [X] **T21b. Open a loaded deck without flicker** (auto: vitest
  `useDeckCardFacts.test.tsx`, e2e D21 at 390 px; step E2 fix).
  *Actions*: on the phone, open a full-size deck (P2), then as soon as
  it displays, open the detail of a proxy card and tap “Borrow”.
  Then open its assembly checklist, the statistics, a played version and
  “Take from stock”.
  *Expected*: the composition displays directly in its groups, without
  passing through “Not in the local catalogue” [« Hors catalogue local »]; the open detail stays open and
  “Borrow” responds at the first touch. The four other screens do not
  flicker.

### Offline and replay (offline-first criterion, CLAUDE.md §3)

- [X] **T22. Offline entry, then replay** (auto: e2e “offline: loan and
  borrowing for a deck, reload, replay without refusal…” [« hors ligne : prêt et emprunt pour un deck, rechargement, rejeu sans refus… »]; no real
  device).
  *Actions*: on the phone, airplane mode; lend from a storage place, borrow
  for a deck, return in part, add a person to the Address book; try a
  “GP du jour” game with P3 Proxies; close then reopen the application;
  restore the network.
  *Expected*: offline, each entry shows at once (zones of the
  Collection, lowered deck proxies, icons) and Synchronisation counts the
  operations, with labels that name the deck (“for the deck “P3
  Proxies””). The Grand Prix game is refused before entering the queue,
  with the VEKN 4.5 sentence. When the network returns, the queue empties without refusal,
  and decks as well as loans are up to date; a deck the borrowing makes
  “Complete” only becomes so at that moment.
  *Result (2026-12-28)*: compliant, in two queues. The first, replayed at
  14:54 UTC (`size 5, applied 5, rejected 0`), carries a loan from a
  storage place to a person created on the fly, a borrowing for a deck whose
  proxies change printing first (`deck_card.reprint` then
  `loan.create`, C19) and a person added to the Address book; the Grand
  Prix game with P3 does not enter it. The second, replayed at 14:56 UTC (`size 4,
  applied 4, rejected 0`), carries four returns: two partial (1 of 2 of one
  loan, 1 of 2 of the borrowing that serves P3) and two full, one in each
  direction.

- [x] **T23. A queue written by v2.4 replays without loss** (auto: vitest
  `vtesLot14bDb` and replay to `/sync` of the v2.4 shapes; no e2e on a
  real device).
  *Preparation, staging still on v2.4.0*: on the phone, open
  staging, check that the shell is v2.4 (no “My loans” in the
  storage places), airplane mode, then enter: a game; a card added to a
  deck; a change of printing of proxies; a transfer between two
  storage places. Do not restore the network, do not close the application.
  *Deployment*: from `ops/`, in WSL,
  `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot-14b-prets`
  (the role runs R22 through `alembic upgrade head`).
  *Actions*: restore the network, open Synchronisation, wait for the end,
  accept “Update”, reopen.
  *Expected*: the queue empties without refusal; the four entries are there; the
  `sync.batch` line of the journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  carries no refusal; after the update, the IndexedDB database moves from 100 to
  110 in the Application panel, without loss of the mirror or the queue, and
  “My loans” opens empty.
  *Variant, staging already on `lot-14b-prets`*: v2.4 only restarts there
  after `uv run alembic downgrade c18e5a7d3f20` on the VPS, from the code
  of the branch, refused as soon as a loan exists or a `loan.*` operation is
  in the journal, across the whole database. Rather than downgrading, fall back on a
  tab left open on the old shell if one remains (DevTools,
  Network, Offline), otherwise on the automated tests and on
  `scripts/sync_report.py` after the production release.
  *Result (2026-12-28)*: staging, which was still serving v2.3.0, was first
  redeployed on the `v2.4.0` tag (API started at 13:25 UTC). The queue was
  entered on the phone with the account `recette-lot18`, between 13:30 and
  13:32 UTC, then `lot-14b-prets` (`622243e`) was deployed (13:33 UTC, database at
  `d4b7e2a9c615`). When the network returned, a single `sync.batch` line (13:40 UTC):
  `size 7, applied 7, replayed 0, rejected 0`. The `sync_operation` journal, read
  in read-only mode, files there `game.create`, `deck.update` and `deck_card.upsert`,
  `deck_card.reprint` and three `stock.transfer`, all `applied`. On the
  phone, readings taken by the user: the four entries are there, “My
  loans” opens empty, the IndexedDB database is at 110.

### Suites

- [x] **T24. Full suites**, through the PR's CI. Figures after step E2
  (2026-12-27, locally): pytest 3838 tests collected, including 2 `xfail`;
  vitest 3170 in 197 files; Playwright 192 (9 `chromium`, 97
  `real-backend`, 4 `desktop`, 82 `desktop-real-backend`); ESLint, `tsc -p tsconfig.app.json`,
  `typecheck:tests`; CRAP of both layers without rise; `data-testid`
  census against `docs/qa-baselines/testids-lot-14b.txt`;
  `check-docs-links` and `check-pwa-installability`. The full Playwright run
  was not redone after the correction of the five outdated assertions: the PR's
  CI stands in for it. To be redone on the head of the branch if it moves
  again.
  *Result (2026-12-28)*: the CI of PR #99 on `622243e` is green
  (Documentation, Backend, Frontend: vitest 3170 in 197 files, Playwright
  192 out of 192). The first run, on `e23672a`, had two failures, the same Lot 17
  test at both widths: its selector `/^Retirer .* du deck$/`
  found both the “−” and the D3 line trash button. The selector
  now excludes the trash button (`frontend/tests/e2e-real/support/lot17.ts`);
  no application code changed.

## Going live

1. [X] Remaining commits (E1, this acceptance run, the closure documents), green CI,
   `chore(release): v2.5.0` (versions of `pyproject.toml`, `uv.lock`,
   `openapi.json`, `package.json`, `package-lock.json`), PR taken out of
   draft, merge.
2. [x] Before the release: `ops/fetch_backups.sh` for the previous day's copy,
   then the trial of R22 on it (`compare_db.py backup` into a temporary
   folder, `snapshot`, `upgrade head` with `DATABASE_URL` pointed at the
   copy, `snapshot`, `diff`, then `downgrade c18e5a7d3f20` and `upgrade head`):
   what “Trial on a copy of production” announces above. The
   original backup and `backend/vtes.db` are never opened for writing.
3. [X] Release `v2.5.0` on `main`, notes for the user (“My loans” and
   its log, borrowing for a deck, the refusal of decks with a lent card or a
   proxy in championships, the home button, direct addition to the Address book),
   then `ansible-playbook gurchon_hall.yml`. The role backs up the database before
   running R22; the server is deployed before the client, as with every lot
   (C16).
4. [X] Read-only readings: `/health` returns `2.5.0`; the Account screen says
   “Application 2.5.0 · Server 2.5.0” [« Application 2.5.0 · Serveur 2.5.0 »]; `alembic current` on the VPS returns
   `d4b7e2a9c615`;
   `curl -si https://api-gurchon.spigushe.com/prets` returns 401, without
   `Set-Cookie`; the first real entry after deployment passes without
   refusal (`sync.batch`), even coming from a v2.4 shell; on each device,
   once “Update” is accepted, the IndexedDB database is at 110; after a
   first real loan, a `sync.batch` line carries a `loan.create`.
   *Read on 2026-12-28, after the second pass of the playbook* (the first
   stopped on the front end, GitHub token expired, see
   [decisions.md](decisions.md)): `/health` returns `2.5.0`, `alembic current`
   returns `d4b7e2a9c615`, `/prets` returns 401 without `Set-Cookie`, front end built
   at 15:46 UTC with the v2.5.0 notes; copies
   `vtes-avant-deploiement-20261228T154024Z.db` and `…154446Z.db`. The journal
   counts 983 operations, no loan: the first real entry, the Account
   screen and the devices' IndexedDB database remain to be read.
5. [x] Closure: `docs/CHANGELOG.md`, current state of `CLAUDE.md`, lot status
   in `docs/roadmap-v2.md` and `docs/README.md`, the lot's `decisions.md`,
   `docs/reference/deploiement.md` (rollback below), headers of the
   files of `docs/reference/`.
6. [ ] Optional: `scripts/sync_report.py` on the following days, on the VPS or
   on a copy fetched by `ops/fetch_backups.sh` (no rise in
   refusals).

### Rollback from v2.5.0 (planned)

The role only upgrades: redeploying `-e gurchon_release_tag=v2.4.0` on a
database at `d4b7e2a9c615` fails, v2.4 does not know this revision. You
must first downgrade, on the VPS, from the v2.5 code:
`uv run alembic downgrade c18e5a7d3f20`. The downgrade is refused, before any
modification, as soon as a loan exists or a loan operation is in the journal
(type `loan.*`, kind `loan` or `loan_id` filled in), hence from the first
synchronised loan; it does not render offline either (`--sql`). In that case,
restore the pre-deployment copy (everything entered since is
lost), then redeploy v2.4.0. A `loan.*` operation left in the queue on a
device would be refused with a 422 by v2.4 and isolated by bisection: redo it
after upgrading again. The v2.4 shell, which declares version 10, opens
an IndexedDB database already upgraded to version 11 without `VersionError` and leaves the
`loans` store intact: this is the Dexie 4 behaviour verified in Lot 7
(`tests/unit/offline/vtesDbV6.test.ts`, see `frontend/src/offline/README.md`,
“Old code against a version 6 database” [« Ancien code face à une base 6 »]).
