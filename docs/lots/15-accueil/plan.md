# Lot 15: home page redesign (v2.6.0): implementation plan

> Status: closed, delivered in v2.6.0, in production on 30 December 2026 (PR #97); opened on 14 December 2026, D1 to D6 decided by the user on 15 December 2026, the rest in [decisions.md](decisions.md)
> Lot: 15 (v2.6.0, V25), item 20 of the roadmap, redefined by V17 on 14 December 2026
> See also: [decisions.md](decisions.md), [../../roadmap.md](../../roadmap.md), [../17-manques-assemblage/decisions.md](../17-manques-assemblage/decisions.md), [../05bis-design-bureau/plan.md](../05bis-design-bureau/plan.md), [../07b-chercher/decisions.md](../07b-chercher/decisions.md)

## Scope

The home page follows the canvas “Gurchon Hall — Refonte de l'accueil”
(https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD, design system Nocturne),
which draws four screens: the home page on desktop (1440 px) and on phone
(390 px), the first launch on desktop and on phone. The lot changes no data: no
table, route or `/sync` type. Everything the home page displays is read from the
local mirror.

The lot adds one front-end rule: the legality of a deck, twin of the server's (D2).
It is the only part that touches the VtES rules; everything else is interface.

Outside the lot: the header and navigation bar of the mock-up, which already exist
(“Search for a card” field, connection state, Search tab on phone); decklist
suggestions and the choice of a deck's inventory, with its change (A5,
`carry_copies`), the picker, the `+` of the tables and the availabilities read in
that inventory, all in Lot 15b (V18, 15 December 2026). During Lot 15, every deck
still draws from “Unsorted”.

## Starting point: commit `7b19a34`

On 14 December 2026 the user asked to take up this commit. It is on the remote
branch `origin/feat/accueil-guide`, the only commit of that branch, written on
13 December 2026 on `931ffa9` (close of Lot 17). `main` has 32 more commits since,
including all of Lot 18 and the V16 appearance redesign.

It touches six files (708 lines added, 10 removed): `HomePage.tsx`, a new
`homeModel.ts` made of pure functions, `index.css` (152 lines), and their tests
(`homeModel.test.ts`, `home.test.tsx`, `tournaments.test.tsx`). Taking it up on
`main`, simulated by `git merge-tree` without writing anything, only stumbles on
`home.test.tsx`: `main` added the “Dark Pack notice” block there and the commit the
“Guided home page” block, both at the end of the file. Both are kept. `index.css`
and `HomePage.tsx` merge without conflict, but the commit's styles date from before
V16 (511 lines of `index.css` have changed on `main` since): they are to be checked
again on screen, at both widths.

## What the commit already covers

| Mock-up element | In `7b19a34` | Next |
| --- | --- | --- |
| Date as kicker, “Good morning” or “Good evening” and the account name | yes (`greetingFor`, switches at 6 pm) | kept |
| Sentence under the title: round to enter, decks waiting for cards | yes (`summaryLine`) | kept |
| “Now · tournament in progress” card, round pills | yes (`roundTrack`, same bound as `nextRoundOf`) | kept |
| “See provisional standings” under the button (desktop) | no | not done (D3) |
| “To do”: decks in preparation, named | yes, to the In preparation tab | revised (D2) |
| “To do”: illegal deck, “Fix the deck” | no | added (D2) |
| “To do”: pending entries, “Sync now” | separate, `SyncAlert` unchanged | filed under “To do” (D2) |
| Figures: entries, complete decks, in preparation, “N GW out of M games” | yes, fourth box added | kept |
| “Decks played”: date of the last game per deck | no | added (D4) |
| “Decks played” on phone: Legal / Illegal badge | no | added (D4) |
| Desktop shortcuts | already on `main` (Lot 5bis) | kept |
| “Latest games” (three), “Statistics →” link | yes, without the link | link added, at both widths (D5) |
| Onboarding: three steps, the first not done with its button | yes, in the dashboard | kept (D1) |
| Onboarding on desktop | same list as on phone | as a table (D1) |

No `data-testid` is removed by the commit; the census (`testids-lot-18.txt`) will
confirm it after taking it up.

## User's decisions (15 December 2026)

Copied into [decisions.md](decisions.md).

**D1. The onboarding steps stay on the home page**, as the commit does, and not on
a welcome page that would replace the dashboard. On desktop, they take the form of a
table “if possible”: one row per step, with its state (done, to do now, upcoming),
its title, its sentence and the button of the current step, on the model of the
“Played” table. *D7 (19 December 2026): the steps are concurrent, without
sequencing; two states, done or to do, and a button on each step not done.* On
phone, the commit's list. This is the reading retained for “table format”; to be
revisited if the user had in mind the three side-by-side cards of the mock-up.

**D2. A front-end deck legality rule, and sync in “To do”.** “To do” gathers three
kinds of rows, in this order:

- an illegal deck (one per row, the first reason as subtitle, “Fix the deck” to its
  page);
- the decks in preparation that are legal and waiting for cards, named, to the In
  preparation tab. An illegal deck is always “In preparation” (Lot 17, P11): it
  appears only once, on its own row;
- pending or refused entries: the sync alert becomes a “To do” row, with its current
  behaviour (refusals, offline, failure, “Sync now”) and its `data-testid`s
  (`sync-alert`, `sync-alert-hint`, `sync-flush`).

“To do” is not displayed when it is empty.

**D3. No “See provisional standings” link**: the tool has no provisional standings,
and the tournament name already leads to its page.

**D4. “Decks played”: the date of the last game and the legality badge at both
widths**, the badge drawn from the rule of D2. The date (“Played today”, “3 days
ago”, “On 28 November”, nothing if the deck has never been played) is computed in
the local mirror.

**D5. “Latest games” at both widths**, with the “Statistics →” link.

## Front-end deck legality (D2, D4)

The server judges a deck through `_legality_fields`
(`backend/app/services/decks.py`) and `deck_issues`
(`backend/app/services/vtes_rules.py`), five checks: crypt of at least 12 cards,
library of 60 to 90, at most two crypt groups and consecutive ones (“Any” neutral),
no banned card, no card not yet legal, at today's UTC date. The front end has no
twin: `offline/vtes/cardLegality.ts` only judges one card.

The local mirror already has everything needed: the category and group code in the
card store, `bannedOn` and `legalFrom` in the details store (Search lot). No route
or contract field changes. The work falls to the `architecte-contrat` agent (skill
`regles-vtes`), on the model of `card_legality`:

- `offline/vtes/deckLegality.ts`, pure function: deck lines (card, quantity),
  catalogue, ISO date as a parameter; returns the counts, the groups, the offending
  cards, `isLegal` and the reasons in the same terms as `deck_issues`; a card
  present on two lines (two languages) counts only once for groups and dates, as on
  the server;
- a shared case table, `backend/tests/fixtures/deck_legality_cases.json`, read by a
  pytest test of `deck_issues` and by a vitest test of the twin;
- a hook that reads the deck lines and the catalogue in the mirror. As long as the
  catalogue details are not loaded, the verdict is “unavailable”, never “legal” by
  default.

The “Complete” or “In preparation” status remains the one computed by the server
(Lot 17): the twin only serves the home page display.

**D6 (15 December 2026).** The desktop “Played” table, which read the verdict online
(`GET /decks/{id}/legalite`, “Unavailable offline” without network), also moves to
the twin: the home page no longer makes any server call and says the same thing at
both widths, online as offline. A deck's page keeps the server's verdict.

## Steps

1. Rebase `feat/accueil-guide` (`5585026`, redone by the user on 15 December 2026
   from `7b19a34`, same content) onto `main`; the `home.test.tsx` conflict resolved
   by keeping both blocks. Each git write with the user's agreement.
2. Check the result: `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`,
   vitest, `data-testid` census, CRAP score; review the commit's styles against
   those of V16, at 390 and 1440 px.
3. Deck legality twin and its case table (`architecte-contrat`), with the update of
   `docs/reference/regles-vtes.md`.
4. Interface (`frontend-react`): steps table on desktop (D1), “To do” (D2), removal
   of the link (D3), date and badge of the decks (D4), “Latest games” (D5), “Played”
   table on the twin (D6); new logic in `homeModel.ts` with its tests.
5. e2e: the home page tests of the `chromium` and `desktop` projects, then both
   projects against a real back end, including one offline pass.
6. `CHANGELOG.md`, roadmap, CLAUDE.md (test count).
