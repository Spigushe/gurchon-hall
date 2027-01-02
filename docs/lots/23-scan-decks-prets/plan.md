# Plan: Lot 23, card scan for decks and loans

> Status: in progress; step A1 (contract, model, R27) done on 2 January 2027, step A2 (mock-up) approved by the user the same day
> Lot: 23 (v2.10.0), item 32 of the v2 roadmap
> See also: [decisions.md](decisions.md), which is authoritative for the rules, [../../reference/sync.md](../../reference/sync.md), “Card scan”

## What exists

| Need | Already in the code | Missing |
| --- | --- | --- |
| Photograph and read | `ScanCamera`, `ScanQueue`, `ScansProvider`: the reading goes on behind every screen | nothing |
| Keep a reading | `ScanRow` on the device, `scan` table on the server | the target (D4) |
| Answer a reading | `scan.confirm`: one copy joins the Collection, a scan is handled only once | the same guarantee for a deck, a loan and a return |
| Put a card in a deck | `deck_card.upsert`, the plan of “Take from collection” (`stockServe/`), proxies replaced in two writes | doing it from a reading (D8 to D11) |
| Lend, borrow, return | `loan.create`, `loan.update` (with `base_lines`), `loan.return` | a loan being prepared that other devices can see (D4, D15) |
| Tick a checklist | boxes on `#/decks/<key>/checklist`, kept nowhere | keeping them on the device (D13), updating the deck from what was read (D29 to D31) |

`deck_card.upsert` writes a full state, not an addition. Two devices answering readings of the same
deck could overwrite each other, which `scan.confirm` avoids for the Collection. Step A1 keeps
that protection (C2).

## Steps

| Step | Content | Agent | Depends on |
| --- | --- | --- | --- |
| A1 (done) | contract and model: target of a scan, loan being prepared, answer to a deck, a loan or a return; revision R27; `/sync` change; case table | architecte-contrat | |
| A2 (done) | mock-up, mobile and desktop: lists of a deck and of a loan, return, checklist; **approved by the user** (D23) | frontend-react | |
| A3 | the library says whether a reading is sure (D27); the rate is measured again on photos it was not tuned on | card-scan | |
| B1 | server: targets, answers, refusals with their codes, tests | backend-fastapi | A1 |
| C1 | offline: target in the scan database, projection of the answers, confirmation of the sure readings, ticks per deck | pwa-offline | A1, A3 |
| D1 | common base and decks: fill, create, replace proxies (D6 to D11) | frontend-react | A2, B1, C1 |
| D2 | checklist (D12, D13, D29 to D31) | frontend-react | D1 |
| D3 | loans: lend, borrow, add to a loan, return (D14 to D20) | frontend-react | D1 |
| D4 | texts and help article in the five languages (D24) | frontend-react | D1 to D3 |
| E1 | end-to-end tests, offline included; replay of a v2.9.0 queue; CRAP, overflow, `data-testid` census | qa-tests | D1 to D4 |
| E2 | acceptance on staging, with a phone and a computer | user | E1 |
| F1 | release v2.10.0: R27 tried on a copy of the production database, back end deployed before the front end or with it | devops-deploiement, user | E2 |

## Design decisions (A1)

Taken on 2 January 2027, on D1 to D34. They concern how the rules are stored and sent; the ones a
person can see are marked **visible**.

- **C1, the target is on the `scan` row**: `deck`, `checklist`, `loan` or `return`, with the identifier of a deck, of
  a loan or of a loan being prepared. Nothing means the Collection, which is the case of every scan
  sent by v2.9.0. It is emptied with the rest of the reading once the scan is handled.
- **C2, three new operations**, `scan.confirm_deck`, `scan.confirm_loan` and `scan.confirm_return`, each worth one
  copy. Confirming the sure readings together (D2) writes one operation per reading in the queue.
- **C3, the server applies D9 to D11, D16 and D17 again** when the operation arrives, unless it names the
  source. The pure functions are in `backend/app/services/scan_rules.py`, and the front end copies them
  in TypeScript on the same table, `backend/tests/fixtures/scan_source_cases.json`.
- **C4, which proxy goes first (D11)**: the line of the scanned printing, then a line of the same language,
  then the one with the most proxies.
- **C5, the copy ends where the deck draws from.** Taken from another storage place, it moves there, as
  “Take from collection” already does. **Visible** in the Collection.
- **C6, a loan being prepared is a table of its own, `loan_draft`**, because a loan always has a line. Its
  identifier is the client reference of the loan it becomes.
- **C7, a loan being prepared lasts 7 days, or until its last waiting reading expires** (D26): a photo never
  goes earlier than announced. **Visible.**
- **C8, a borrowed card that serves a deck without a proxy of this card** is added only if the deck allows
  proxies, as for a loan entered by hand: its return leaves a proxy. **Visible.**
- **C9, a return settled on a line that differs from the reading is a correction** for the study set (D5), labelled
  with the line. If the loan was recorded with the wrong printing, the label is wrong: an
  administrator can correct it, as for any photo given by a user.
- **C10, a locked target still receives readings** taken before it was archived or returned (D28): they would
  otherwise stay stuck on the phone. Only their confirmation is refused.
- **C11, the journal names neither the deck nor the loan**, as it already does not name the card (D5).
- **C12, a person with a loan being prepared cannot be deleted**, the refusal being the one of a loan.
  **Visible.**
- **C13, `GET /scans` keeps to the Collection without `scope=all`**: a device still on v2.9.0 would show the
  cards of a deck in “Scans to review” and add them to the Collection.
- **C14, two lines of one loan with the same printing** and different sources make a return wait for a choice,
  in the spirit of D16. **Visible.**
- **C15, a card checked against a deck has its own target, `checklist`.** In the list of a deck, a reading adds a card; on
  the checklist, it usually finds one that is already there. Another device must not take one for the
  other.
- **C16, which box a reading ticks**, in this order: a real copy of the same printing, a proxy (C4), a real copy of
  another printing. Each box serves once; without any left, the card is in excess (D31).
- **C17, one answer, `scan.confirm_deck`, with `in_place_of`** for a real copy. With the printing of the card itself,
  nothing changes but the scan, which is closed. With another one, a real copy leaves that line, the owned
  ones first, and the card comes in by D9 and D10. A proxy or an addition is answered as for a deck.
- **C18, deleting a reading unticks its box; unticking a box leaves the reading waiting**, “Untick all”
  included (D34). **Visible.**

Three refusals are new, registered with the code that raises them (B1), with their sentence in the five
languages: `scan_source_ambiguous`, `loan_returned_locked`, `loan_draft_confirmed`.

## Cases

Written in `backend/tests/test_lot23_scan_targets.py`, expected to fail until B1, which removes the mark
without changing a verdict. The choice of the source and of the proxy has its own table, in
`scan_source_cases.json`, which passes from A1.

| Case | Situation | Verdict |
| --- | --- | --- |
| T1 | scan for a deck or its checklist | listed with `scope=all`, absent from the Collection |
| T2 | target created offline, by reference | resolved |
| T3 | unknown target, or of another account | 404, nothing kept |
| T4 | deleted deck | 409 `deck_deleted_read_only` |
| T5 | archived deck | the photo is received |
| T7 | deck, loan or prepared loan deleted | its waiting scans and photos too |
| T8 | prepared loan that becomes a loan | its waiting scans, and those that arrive later, are for the loan |
| K1 | free copy in “Unsorted” and elsewhere | the one of “Unsorted” |
| K2 | free copy in one storage place | taken, moved where the deck draws from |
| K3, K4 | two storage places | `scan_source_ambiguous`, the scan waits; then the one chosen |
| K5 | chosen storage place without a free copy | refused |
| K6, K7 | no free copy, or “new cards” | one joins the Collection and the deck |
| K8, K9 | proxy of this printing, then of another, then none | replaced, replaced, added |
| K10 | archived deck | `deck_archived`; unarchived, it goes through |
| K11, K12 | answered twice, or never sent | handled once, the card counts |
| V1 | checklist, printing already in the deck | the scan is closed, nothing else changes |
| V2 | checklist, real copy of another printing | replaced, and free again in “Unsorted”; the proxies of the line stay |
| V3, V4 | replaced line absent, or only proxies | `deck_card_not_found`, `deck_line_real_copies_insufficient` |
| L1, L2 | first then second card of a prepared loan | the loan is created, then the line goes to 2 |
| L3 | two sources | `scan_source_ambiguous`, the loan is still being prepared |
| L4 | only a deck has it | lent from the deck |
| L5 | no free copy | joins “Unsorted”, then is lent |
| L6, L7 | borrowed card, without then with a deck | outside the Collection; takes the place of a proxy |
| L8 | loan whose cards are all back | `loan_returned_locked` |
| L9 | unknown prepared loan | `unresolved_client_ref` |
| L10 | `loan.update` by the identifier of the prepared loan | applied |
| R1 | return | one copy back |
| R2 | more than what is still out | `loan_return_exceeds_outstanding` |
| R3 | printing absent from the loan | `loan_line_not_found` |
| R4 | reading that matches the line, or differs | returned; validation or correction for the study set |
| P1, P2 | prepared loan rewritten | the last state, whole |
| P3, P4 | “Me”, unknown person, expected date too early | refusals of a loan |
| P5, P6 | saved or deleted once it is a loan | `loan_draft_confirmed`; without effect |
| P7 | person with a prepared loan deleted | 409 `player_has_loans` |
| P8 | prepared loan older than 7 days | kept while a reading waits |
| J1 | journal | kind `scan`, no identifier |

## Open points

None. The user settled the points submitted with the mock-up, then approved its screens, on 2 January 2027
(D29 to D34).

## To watch

- **Reading time.** On the phone used for staging, a card took 4.4 to 6.7 seconds, 9.5 once. A deck of
  90 cards therefore needs 7 to 10 minutes of reading, which goes on while the person scans.
- **Sure readings can carry a wrong set.** With D27, about 55 cards of a deck of 90 would be confirmed
  together, one or two of them with the wrong set, and 35 answered one by one. No wrong name or language was
  seen among the sure readings. The list must show the set of each line before the button is pressed.
- **The limit of 200 waiting scans per account** (D10 of Lot 22) leaves room for about two decks.
- **Rules of the loans.** A card lent from a deck bars that deck from championships (D12 of Lot 14b):
  the refusal must stay readable when several readings are confirmed together.
- **Queues written by v2.9.0** must replay without loss: `scan.confirm` keeps its current form.
