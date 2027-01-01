# Plan: Lot 23, card scan for decks and loans

> Status: in progress, steps proposed on 1 January 2027; the contract and the mock-up come first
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
| Tick a checklist | boxes on `#/decks/<key>/checklist`, kept nowhere | keeping them on the device (D13) |

`deck_card.upsert` writes a full state, not an addition. Two devices answering readings of the same
deck could overwrite each other, which `scan.confirm` avoids for the Collection. Step A1 has to keep
that protection.

## Steps

| Step | Content | Agent | Depends on |
| --- | --- | --- | --- |
| A1 | contract and model: target of a scan, loan being prepared, answer to a deck, a loan or a return; revision R27; `/sync` change; case table | architecte-contrat | |
| A2 | mock-up, mobile and desktop: lists of a deck and of a loan, return, checklist; **approved by the user** (D23) | frontend-react | |
| A3 | the library says whether a reading is sure (D27); the rate is measured again on photos it was not tuned on | card-scan | |
| B1 | server: targets, answers, refusals with their codes, tests | backend-fastapi | A1 |
| C1 | offline: target in the scan database, projection of the answers, confirmation of the sure readings, ticks per deck | pwa-offline | A1, A3 |
| D1 | common base and decks: fill, create, replace proxies (D6 to D11) | frontend-react | A2, B1, C1 |
| D2 | checklist (D12, D13) | frontend-react | A2, C1 |
| D3 | loans: lend, borrow, add to a loan, return (D14 to D20) | frontend-react | D1 |
| D4 | texts and help article in the five languages (D24) | frontend-react | D1 to D3 |
| E1 | end-to-end tests, offline included; replay of a v2.9.0 queue; CRAP, overflow, `data-testid` census | qa-tests | D1 to D4 |
| E2 | acceptance on staging, with a phone and a computer | user | E1 |
| F1 | release v2.10.0: R27 tried on a copy of the production database, back end deployed before the front end or with it | devops-deploiement, user | E2 |

## Open points

None left on the rules. What the mock-up raises is settled with the user before the code (D23).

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
