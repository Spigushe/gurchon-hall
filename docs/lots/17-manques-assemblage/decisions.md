# Decisions: Lot 17, missing cards and assembly (v2.3.0)

> Status: written on 12 December 2026 at close, after the acceptance tests on staging (T1 to T12); v2.3.0 still to be put into production
> Lot: 17, missing cards and assembly (v2.3), placed before Lot 15 on 9 December 2026 (V11), in v2.3 since V12
> See also: [plan.md](plan.md), [recette.md](recette.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md), [../../reference/sync.md](../../reference/sync.md), [../14c-import-vdb/decisions.md](../14c-import-vdb/decisions.md)

Settled during Lot 17: P1 to P10 on 10 December 2026 at opening, the scope revised
the same day after step A2, P11 (computed status) the same day with the
architect's design (A1 bis), P12 on 11 December 2026, extended and revised on
12 December 2026 during the acceptance tests. The plan, which is authoritative for
the detail and keeps the record of each reversal, is in [plan.md](plan.md). What
applies today is in `docs/reference/`: the status, the proxy permission, the
checklist and POD in `regles-vtes.md`, the behaviour of `/sync` in `sync.md`
(section “Lot 17 (v2.3)”), the column kept unused in `modele-donnees.md`.

The lot changes neither the shape of the contract (77 operations on 48 paths), nor
the model (33 tables, twenty revisions, no migration), nor the `/sync` types, nor
the version of the IndexedDB database (100). The contract only changes through
descriptions and two fields marked `deprecated`.

## Settled

### The assembly checklist

One page per deck, `#/decks/<clé>/checklist`, opened from the deck page. It is
computed in the front end, on the offline projection and the catalogue mirror,
without a route or contract field (P1, verified at A1): it opens without network
and takes into account an entry still in the queue.

Each card has its row, “3x Card name” on the left, and on the right “POD” if the
card exists in print on demand, then one box per copy. A grey box is a real copy
already in the deck; a coloured box, a proxy that an available copy of the
collection could replace; an empty box, a proxy to obtain. Hovering over or
touching a coloured box opens a bubble, to the left of the boxes, that says which
storage places the available copies are in (“Unsorted: 1 · Blue binder: 2”). A
legend at the bottom of the page explains the three kinds of boxes and “POD”. No
other mention next to the boxes, no counter and no analysis header (P6).

Available copies are counted per card, all printings and languages together, like
“Take from stock” (P2). A card is in POD if one of its printings is filed under the
krcg set with the abbreviation `POD` (P4); an advanced vampire or one of another
group is a distinct card, with its own status. The name already carries
“(G5, Adv)”: no ADV icon in the checklist.

The deck notes are displayed on about five lines. The page moves to two columns
from 1024 px wide. When printed, the browser's style sheet renders it on an A4
page, white margins and regular side inset; the notes are optional and are cut
further, or even disappear, so that the checklist fits on one page.

### The ADV icon

An advanced vampire carries the ADV icon next to its name in the deck tables (deck
page, played version, preview of a shared list). This is a fix delivered with the
lot (commit `2138c2d`).

### A deck's status is computed (P11)

A deck is “Complete” if it is legal that very day (the five rules, on the server's
UTC day, proxies counted in the totals) and plays no proxy; every other deck is “In
preparation”. The codes `active` and `draft` do not change, nor does the address
`filtre=actifs|brouillons`. The tab is called “Complete” and the home page says
“complete decks”.

The server computes the status on each read (list, detail, response to a write,
account export) and never stores it: a ban or a set becoming legal changes the
status on the day in question, without any write. A column recomputed on each write
would have required a recomputation on each catalogue import, a daily task and a
migration that computes legality.

The “Mark as assembled / Back to in preparation” button is removed, along with the
refusal to activate an illegal deck and its message. Legality no longer blocks any
write. The `status` field of `DeckCreate` and `DeckUpdate` stays in the contract,
marked `deprecated`, accepted and without effect: a queue written by v2.2,
including the leading patch of an update from VDB
(`{proxy_allowed: true, status: "draft"}`), is replayed without refusal, and an
operation already applied comes back as `replayed`. Removing it would have caused
that patch to be refused with 422 and proxy lines to be lost.

The `deck.status` column stays in the database, neither read nor written; the ORM
attribute is called `legacy_status`, so that a forgotten read fails instead of
returning a stale value. No migration, no `downgrade`: going back to v2.2.0 finds
the earlier manual statuses again. The column will be removed with a revision that
recreates `deck` for another reason.

Three proposals of the plan are replaced by P11. The renaming of P7 only keeps “In
preparation”: `active` is displayed as “Complete” and not “Assembled”. The legality
that blocked the move to “Assembled” (P8) no longer serves any purpose. The
mechanism of P9 (“Update from VDB”, which put the deck back in preparation, then
reassembled it as the last operation) is removed: the update reconciles the changes
with the collection, and the status follows from the resulting list. A take refused
at replay leaves a proxy, hence a deck in preparation. P10 holds: a deck in
preparation reserves its real copies like a complete deck.

### A complete deck has neither checklist nor proxy permission (P12)

The “Assembly checklist” button only appears on a deck that plays at least one
proxy, legal or not: without a proxy there is nothing to assemble (extended on
12 December 2026 during T11, an illegal deck without proxies would only have had
grey boxes).

On a complete deck, the “proxies allowed” mention disappears from the subtitle and
from the deck list. The “Proxies allowed” checkbox of the “Edit” form stays, to
allow proxies again.

The proxy permission lapses when a card write moves a deck from “In preparation” to
“Complete”. The server decides, being the only one to compute legality: at the end
of the batch for `/sync`, once per deck on the result of the batch, and on each
call for the card routes. An illegal deck that loses its last proxy keeps its
permission, since it is still being built; a new deck assembled with real cards
loses it on the day it becomes complete; an already complete deck whose box is
ticked again keeps it. Revised on 12 December 2026 during T9: the first version
removed the permission, on the device side, as soon as the last proxy disappeared.

The device no longer sends a removal. It sends `proxy_allowed: true` just before
each proxy write (the first proxy line of a transaction, after its removals, and
every deckbuilder line that adds proxies), so that a queue cut between two batches
does not find the deck stripped of its permission by the first.

## Abandoned during the lot

The general missing cards page (`#/manques`), the per-deck view and their two text
exports (search list and cards available in POD, P5) were written at step A2, then
removed on 10 December 2026, before any release (commit `adaa570`). The checklist
replaces them on its own: what a deck is missing is read on its empty boxes, and
“POD” says what can be ordered. The “Take from stock” prompt of the checklist went
the same way: the action stays on the deck page.

## Known limits

- Offline, a deck's status and the proxy permission checkbox stay at the last value
  returned by the server until sync. After an offline entry, the displayed status
  can therefore be wrong in both directions. A client-side legality twin would
  correct it; it has not been done, and it is up to the user to reopen this point.
- A proxy write allows the deck's proxies again, even if another device had just
  removed them.
- Each deck touched by a `/sync` batch costs a status computation before its first
  write, then, at the end of the batch, a legality check if it allowed proxies, was
  in preparation and no longer has a proxy.
- The checklist's direct route remains open on a deck without proxies: only the
  button is hidden.
- The checklist looks at one deck at a time: the same available copy can colour a
  box in the checklists of two decks.
- The POD status only holds as of the last catalogue import.

## Verified at close (12 December 2026)

pytest 3530 green and 2 `xfail` (3488 before the lot); vitest 2529 tests over 156
files (2475 over 147); Playwright 148 tests (132), namely 9 in `chromium`, 75 in
`real-backend`, 4 in `desktop` and 60 in `desktop-real-backend`, including 8 Lot 17
scenarios at each width against the real back end; CRAP with no increase on both
layers.

`data-testid` census. Three identifiers disappear by decision of the lot (P11):
`deck-status-toggle`, `legality-active-illegal` and `legality-draft-note`. A deck's
status is now computed, so there is no longer a button to assemble it or put it
back in preparation, no longer a refusal to activate an illegal deck and no longer
a draft note. The explanation of the status is carried by `deck-status-explain`.
The e2e tests check that `deck-status-toggle` is absent. No other identifier has
disappeared; the “Take from stock” prompts of the checklist and the missing cards
pages, abandoned during the lot, had never been delivered. Lot 17 adds 21
identifiers (the checklist, its button, the legend, the notes, the ADV icon, the
status explanation). The closing baseline is
`docs/qa-baselines/testids-lot-17-cloture.txt`.

## Release

Acceptance tests ([recette.md](recette.md)): T1 to T12 passed on staging on
12 December 2026, on a staging test account. T7 to T9 were replayed on `6f15767`
after the revision of P12. T11 replayed without refusal a queue written offline by
v2.2 on a phone (4 operations, 4 applied); it also showed the checklist offered on
an illegal deck without proxies, hence the extension of P12 (`1a3c152`). CI green
on `6f15767`, then on `7902982`.

Read-only report of 11 December 2026 on a copy of production: eight non-archived
decks are “Assembled” and all play proxies. They will move to “In preparation” on
the update; the other four decks already were, and none becomes “Complete”. Redone
on 12 December 2026 on the 03:30 UTC copy, before the release: same figures.

Put into production on 12 December 2026: PR #93 merged (`a362a1a`), release
`v2.3.0` on that commit, then `ansible-playbook gurchon_hall.yml`. A first run
launched with `--tag=backend` before the release was created redeployed v2.2.0, the
last release published at that time: without effect, `/health` still returned
`2.2.0`. After the release, `/health` returns `2.3.0`. The deployment performs
neither migration nor data write. Rollback is described in
[deploiement.md](../../reference/deploiement.md). Follow-up reports: step 4 of the
“Release” section of [recette.md](recette.md).
