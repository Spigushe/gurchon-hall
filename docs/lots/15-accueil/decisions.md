# Decisions: Lot 15, home page redesign (v2.6.0)

> Status: opened on 15 December 2026; D1 to D6 decided by the user that day, before any code; delivered in v2.6.0, in production on 30 December 2026 (PR #97)
> Lot: 15 (v2.6.0, V25), item 20 of the roadmap, redefined by V17 on 14 December 2026
> See also: [plan.md](plan.md), [../../roadmap.md](../../roadmap.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The plan, which is authoritative for the detail, is in [plan.md](plan.md). The lot starts
from commit `7b19a34` of the `feat/accueil-guide` branch, redone by the user on
15 December 2026 as `5585026`, with identical content.

## Settled on 15 December 2026

**D1.** The onboarding steps stay on the home page, above the dashboard, and do not
replace it. On desktop, a table (one row per step); on phone, a list.

**D2.** A TypeScript twin of a deck's legality, on a case table shared with
`deck_issues`, to judge decks offline and on phone. “To do” gathers the illegal
decks, the legal decks in preparation that are waiting for cards, and sync
(entries pending or refused).

**D3.** No “See provisional standings” link: the tool has none.

**D4.** “Decks played” shows the date of the last game and the legality badge at
both widths, the badge drawn from the twin of D2.

**D5.** “Latest games” at both widths, with the “Statistics →” link.

**Scope (V18 of the roadmap).** Choosing a deck's inventory, former content of
Lot 15 that V17 did not take up, comes back by decision of the user, but in Lot 15b,
with its server-side development. Lot 15 still changes no data.

**Help (V19 of the roadmap).** Step-by-step help, studied to accompany onboarding,
is not part of the lot: it was deferred to v3.0.0, with a help centre and a
dedicated domain. First thoughts:
[../a-venir/aide-plan.md](../a-venir/aide-plan.md). *Taken up again on
19 December 2026 (V24): the help centre and the tutorials are carried by Lot 19, in
parallel with this lot, decisions in
[../19-aide-utilisateur/decisions.md](../19-aide-utilisateur/decisions.md).
Lot 15 still contains no help: it keeps identifiable home page blocks
(`home-onboarding`, `home-todo`…) for Lot 19 to hook onto.*

**D6.** The desktop “Played” table also moves to the twin, instead of the verdict
read online: the home page no longer makes any server call. A deck's page keeps the
server's verdict.

## Settled on 19 December 2026

**D7.** The three onboarding steps are concurrent: the sequencing disappears. No
more “current” step or “upcoming” state: a step is “Done” or “To do”, and each step
not done shows its button at the same time as the others, on desktop as on phone.
They tick themselves off from the counts of the local mirror, as before. D7 replaces
what D1 said about “the current step” and the three states (done, to do now,
upcoming).

## Settled on 27 December 2026

**D8.** The home page counters (“cards in collection”, “complete decks”, “in
preparation”, “N GW out of M games”) exist only when non-zero: a box whose figure is
zero disappears, and the whole row disappears as long as there is nothing to count.
A new account therefore shows none, the onboarding already saying where you stand,
and each box appears by itself with the first card, the first deck or the first
game. The `data-testid`s (`home-stock`, `home-decks`, `home-drafts`, `home-games`)
are unchanged, the row carries `home-stats`. A test that looks for a box on an empty
account must first create the matching data. This decision clarifies D1: the
onboarding steps are no longer doubled by a row of zeros.

**D9.** Three changes to the home page, requested on 27 December 2026:

1. **“To do” is removed**, with its rows on illegal decks and on decks in
   preparation (D2). Only the sync alert remains, without a title, with its
   `data-testid`s (`sync-alert`, `sync-alert-hint`, `sync-flush`): it is the only
   alert on the home page for a refused or pending entry, and it must not disappear
   with the rest. Decks in preparation are still counted by the “in preparation”
   box (D8).
2. **The “Played” list is replaced** by two lists of at most five non-archived
   decks, with no shared title: “Recently modified” and “Recently played”, side by
   side on desktop and one under the other on phone, the same row at both widths
   (name, when, Legal or Illegal badge from the twin of D2). An empty list does not
   appear, and nothing is displayed on a new account. The desktop table, its crypt
   and library counts, the discriminator and the status are removed: they are on the
   deck's page. This replaces D4 and D6 for this list; the legality twin stays, for
   the badge. The modification date is the server's `updated_at` (card added,
   removed, changed or reprinted), moved forward by the queue's operations for a
   deck modified offline; no change to the contract or the data.
3. **The “GW” box counts the last three months**, “N GW out of M games · 3
   months”, and does not exist without a game in the window. “Latest games”, the
   statistics page and the onboarding step (one game, whatever its date) do not
   change.

`data-testid`s removed: `home-deck-table`, `home-deck-row` and its suffixes
(`-meta`, `-discriminator`, `-status`, `-counts`, `-played`, `-legality`),
`home-deck-counts`, `home-deck-played`, `home-deck-legality`, `home-todo`,
`home-todo-illegal`, `home-todo-drafts`. Added: `home-recent`,
`home-recent-modified`, `home-recent-played`, `home-recent-row`,
`home-recent-when`, `home-recent-legality`, `home-sync`.

The `data-testid` census has a new baseline, `docs/qa-baselines/testids-lot-15-19.txt`
(1214 lines), which replaces `testids-lot-18.txt` for `--check`: the identifiers
removed above would otherwise be wrongly reported.

## After the merge of Lot 14b (28 December 2026)

Decided by the user, on mock-ups, to place loans in the redesigned home page.

**D10.** Onboarding has a fourth step, “Lend or borrow a card”, done as soon as a
loan or a borrowing exists, ongoing or returned. It is mandatory: the block
reappears for players already set up as long as they have neither lent nor
borrowed. It completes D1 and D7.

**D11.** The loans button is a secondary action. On phone, “New game” is the main
button and loans sit beside it under a short label (“Lend” or “Loans”); on desktop,
it goes with the additions, after “Add a card”. Overdue loans appear above the
figures.

**D12.** A “Hide” button removes the onboarding block for the account, on all its
devices, offline included. It reuses the tutorials' progress (key `mise-en-route`,
status `dismissed`): no new table, migration or `/sync` type. Nothing allows it to
be brought back.

**D13.** The “GW” box no longer carries the “3 months” mention. The three-month
window of D9 still applies to the calculation.
