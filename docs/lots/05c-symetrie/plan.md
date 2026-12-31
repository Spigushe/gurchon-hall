# Lot 5c, mobile / desktop symmetry: brief of intent and method

> Status: closed, Lot 5c delivered
> Lot: 5c, Mobile / desktop symmetry
> See also: [../05bis-design-bureau/plan.md](../05bis-design-bureau/plan.md)

This document opens a lot that does not yet have a precise object, and that is intended. Lot 5
delivered the mobile pass of the Nocturne system, Lot 5bis delivers the desktop pass; Lot 5c
comes after both to look at the overall result and answer a single
question: **can one do the same thing in both modes?**

It is therefore not a step plan like `docs/lots/05-design-mobile/plan.md` or
`docs/lots/05bis-design-bureau/plan.md`. The audit has not taken place, the list of gaps does not
exist yet, and inventing it now would amount to guessing what Lot 5bis will
produce. What is decided here is the objective, the method and the scope framing —
the breakdown into steps will be written when the lot opens, once the audit is done.

## Why this lot exists

Two visual passes run one after the other, on two handoffs written at
different times, do not mechanically produce two equivalent interfaces. The
desktop handoff introduces elements that mobile does not have (top bar, keyboard
shortcuts, global search field, image previews, master/detail layouts); the
mobile has elements that desktop does not necessarily take up as they are (full-screen
sheets, floating pill, Collection filter sheet). Part of these gaps
is legitimate: a keyboard shortcut makes no sense on a phone, a bottom tab
bar makes no sense on a wide screen. Another part is not: if
one can add a product to stock on desktop but not on mobile, it is a defect,
not a layout choice.

The risk, without this lot, is that nobody ever tells the two apart —
and that an unintentional gap settles in as if it had been decided.

## Scope framing: what Lot 5bis does not have to do

Decided with the user on 2026-09-29, and it is the most important point of this
document.

**Lot 5bis is not responsible for designing a mobile equivalent** for a screen, a
feature or an interaction that might appear during the desktop pass. If it delivers
a master/detail view of decks, a card preview or a global search field that
have no counterpart under 1024 px, it delivers and moves on to the next step. It does not have
to stop at each screen to ask “and what does that give on mobile?”, nor
to open a mobile design work site along the way.

It is precisely the role of Lot 5c to catch up on these gaps afterwards, **in both
directions**: what desktop has and mobile does not, and what mobile has and
desktop does not. The first direction is the one we anticipate, the second is the one we
forget: Lot 5bis starts from a handoff that only describes what changes beyond
1024 px, so it may perfectly well drop along the way, without seeing it, an action
that mobile offers today.

Practical consequence for Lot 5bis: it does **not** need to keep an
exhaustive journal of its gaps for Lot 5c to work. The audit is made on the delivered
code, not on the memory of what happened during the previous lot. If frontend-react
notes an obvious gap in passing, so much the better, but it is not a deliverable expected from
them and a forgotten note loses nobody the information: it is in the UI.

## Audit method

The audit is the real work of this lot; carrying over is only its consequence. It is
done on four sources, in this order.

**The two handoffs, screen by screen.** The mobile handoff (`README.md` of the handoff
folder, direction “1b”) describes ten screens plus the empty, loading and
not-found states. The desktop handoff (`DESKTOP.md`, direction “3a”) describes eight plus the
states (d01 to d09), and explicitly covers only what changes beyond 1024 px. The
two mobile screens “Add” and “Fix an operation” have no entry of their own
there: they are blended into the Deckbuilder (d01) and into Sync (d06). The
two documents therefore do not overlap term for term, and that is the first job: establish
the correspondence table between the screens of the two handoffs, and spot what has
an entry on one side only. If step 15 of Lot 5bis merged the two folders into one
(`docs/design/`), this table becomes a natural section of the single document.

**The two implementations, component by component.** A handoff says what was planned,
not what was delivered; both lots recorded accepted departures (`docs/lots/05-design-mobile/decisions.md` and Lot 5bis). The audit is therefore also done by reading `frontend/src/features/` and
`frontend/src/components/`: for each action possible in one mode, does it exist in
the other? The media queries of `index.css` and any reads of the window
width are the places where a gap hides best: a block rendered under only one
of the two branches is precisely what we are looking for.

**The two widths, at run time.** Step 0 of Lot 5bis fixes a mobile width
(390 × 844, the canvas of the mobile handoff) and a desktop width (1440 × 900, that of the
desktop handoff) for the Playwright suites. A functional
journey played at both widths is the least theoretical way of finding a gap:
what can be clicked on one side and not the other shows at once. The desktop scenarios
added at step 14 of Lot 5bis deliberately do not cover the whole mobile journey,
and this choice is sound for that lot; here, it is precisely the coverage gap that
is of interest.

**The `data-testid`.** The repository keeps count of them at each pass (108 occurrences over
17 files before Lot 5, 170 over 23 after). An identifier present in only one of the
two modes is a clue, not a proof: but it is a clue that is counted by a
command, not by eye.

## What the audit produces

A list of gaps, and for each a written verdict. Three possible verdicts, and
only three:

- **carried over**: the feature is missing in one mode and must be there. It is designed in
  the Nocturne language, implemented, tested;
- **out of scope, justified**: the gap is legitimate and the reason is written in black and
  white (a keyboard shortcut has no keyboard to listen to on a phone, a bottom
  tab bar has no useful room at 1440 px). This verdict closes the matter: nobody
  will reopen it believing they have found an oversight;
- **sent to another lot**: the gap exists but it belongs to an already identified
  work site, and Lot 5c does not deal with it. The typical case is the Search screen, absent from
  **both** modes: it is not an asymmetry, it is a screen that does not exist yet.

This distinction between “missing on one side” and “missing on both sides” is the
main scope safeguard of the lot. Lot 5c builds no new
feature: it equalises. An idea that would improve both modes at once is, by
definition, outside its scope.

Second safeguard: Lot 5c does not reopen the **data** gaps. The local mirror
exposes neither disciplines, nor library types, nor cost, nor image per printing; both
passes delivered reduced columns as a result, and filling this gap belongs
to the Search lot, which already plans to enrich `CardListItem`. As long as the shortfall is the
same on both sides, it is not an asymmetry. It only becomes one if one mode displays
a piece of data that the other has at hand and does not display.

## Leads visible before the audit

To be noted as points of attention, not as verdicts: none of this is settled,
and the list will probably be wrong in places once Lot 5bis is delivered.

The global search field of the top bar has no mobile equivalent, and its
desktop behaviour is already declared temporary (it delegates to the search of the current
screen, pending the Search screen). Keyboard shortcuts are a priori a case of
“out of scope, justified”, but their legend (`?`) and the affordances they
replace may not be: if an action is only reachable from the keyboard on
desktop, it is missing somewhere. The card image preview (`CardImage`) is introduced
by desktop and could have its place on mobile. In the other direction, the Collection
filter sheet, the floating “Add a card” pill and the round
“Add a product” button are Lot 5 additions beyond the handoff: nothing guarantees
they found a desktop form. Finally, the Sync tab exists in the
desktop top bar whereas mobile only reaches the screen from the Atelier
alert: a real gap, perhaps legitimate.

## Agents

The lot is split like the two previous ones, with the weight reversed at the start.

The **audit** is the first deliverable and is carried by two: **qa-tests** (journeys at
both widths, `data-testid` census, compared coverage) and **frontend-react**
(reading the components and media queries). The orchestrator settles the verdicts with
the user, because “out of scope, justified” is a product decision, not a
technical one.

The **carrying over** that follows falls to **frontend-react**, as in Lots 5 and 5bis, with
**pwa-offline** reviewing any write interaction (no blocking call in an
entry path, CLAUDE.md § 10) and **qa-tests** for non-regression at both
widths.

The **architecte-contrat** and the **backend-fastapi** have no expected role, for the
same reason as in Lot 5bis: equalising two layouts requires no route, no schema,
no migration. One possible exception, to be watched rather than ruled out: if the audit
concludes that one mode displays a piece of data that the other cannot obtain, the subject becomes
a contract subject and is sent to the Search lot rather than improvised here.

## Place in the roadmap

Lot 5c depends on the two visual passes: it cannot start before
Lot 5bis is delivered, since it audits its result.

There remains the question of its order relative to the **Search** lot, whose place “remains to
be set” (`docs/roadmap.md`). The proposed order is **5bis, then 5c, then Search**, for two
reasons. First, a symmetry gap is easier to fix while both passes
are fresh: the longer one waits, the further the code drifts from the decisions that produced it.
Second, Search is a new screen, written after the breakpoint: it can be born
directly in both layouts instead of being carried over afterwards. Conversely, doing
Search before 5c would widen the surface to audit by a whole screen, without simplifying anything.

This choice has an explicit consequence: **the Search lot delivers both its layouts**,
mobile and desktop, and is not allowed to rely on a future catch-up lot.
Lot 5c is a one-off catch-up between two passes run separately, not a habit
one inherits. It also takes with it the repointing of the global search field to the
Search screen, planned by Lot 5bis as a job for the Search lot itself.

As for Lot 5bis, inserting Lot 5c does not shift the numbering of Lots 6
to 11.

## Lot completion criterion

- A complete gap table, each line carrying a verdict among the three (carried over,
  out of scope justified, sent to another lot) and, for the last two, a
  justification readable by someone who did not follow the lot;
- each gap marked “carried over” is implemented, with a test that covers it at least at the
  width where it was missing;
- `npm run lint`, `npm run test` and `npm run test:e2e` green at both widths, without
  deleting or renaming a test to make the suite pass;
- no regression on what exists: what worked in a mode still works there, and
  the `data-testid` counted at the close of Lot 5bis remain present or their
  disappearance is recorded with qa-tests;
- the “out of scope” and “sent” verdicts have moved to `docs/lots/05c-symetrie/decisions.md`, so as not
  to die with this document.

## Follow-up

A lot entry brief, not a decision journal in the sense of `docs/lots/05c-symetrie/decisions.md`. The
scope framing above (Lot 5bis does not design mobile for what it
introduces) is already there, because it binds the current lot and not only this one.
The rest (gap table, verdicts, final order relative to the Search lot) will
move there at close.

## Audit result (2026-10-01)

The audit was run on the four planned sources: frontend-react read the components
and media queries, qa-tests played a Playwright journey at both widths and
compared the interactive elements and the visible `data-testid`. The verdicts were
validated by the user the same day. Several leads of the brief proved
wrong: the filter sheet, the “Add a card” pill and the “Add
a product” button all had a desktop form, and no action was reachable
only from the keyboard, with one exception (no. 12). The global search field, for its part,
delegated to nothing: it was entirely inert.

### Gap table

| # | Screen, feature | Present on | Was missing on | Verdict |
| --- | --- | --- | --- | --- |
| 1 | Access to the Sync screen apart from refusals (offline with a queue, server unreachable) | desktop | mobile | carried over: the Atelier alert always carries a link |
| 2 | List of pending operations | desktop | mobile | carried over |
| 3 | Clan and capacity in a collection line | desktop | mobile | carried over; the Lot 5 justification (“the mirror has neither clan nor capacity”) was false |
| 4 | Sorting the collection | desktop | mobile | carried over, in the filter sheet, same sorting function as on desktop |
| 5 | Number of decks using the card | desktop | mobile | carried over |
| 6 | Tab counters and total number of copies | desktop | mobile | carried over |
| 7 | “In the deck: N” in the picker | desktop | mobile | carried over |
| 8 | Card image (`CardImage`): hover preview, image of the chosen card | desktop | mobile | sent to the Search lot, which handles the image per printing; nothing is carried over here, not even the static image of the picker |
| 9 | Atelier shortcuts (“New deck”, “Add a card”, “Add a product”) | desktop | mobile | out of scope: mobile reaches the same sheets through the tab bar and the floating buttons |
| 10 | Preview pane of the deck list (master/detail) | desktop | mobile | out of scope: a master/detail layout has no room under 1024 px, and “open the deck” exists at both widths |
| 11 | Keyboard shortcuts | desktop | mobile | out of scope: a phone has no keyboard to listen to, and each shortcut has an equivalent button |
| 12 | Clearing the card chosen in the picker (only by `Esc`) | mobile (“Change”) | desktop | carried over: “Change” button on desktop |
| 13 | “+N just now” feedback on a deck line | desktop | mobile | out of scope: mobile has its own feedback (“added to the deck”) |
| 14 | Legality detail (reasons, names of banned and not-yet-legal cards, “active deck illegal” alert, draft note, unsynchronised changes) | mobile | desktop | carried over; it was the only gap where desktop lost a piece of business information |
| 15 | Entry date of a rejected operation | mobile | desktop | carried over |
| 16 | −/+ steppers on a collection line | mobile | desktop | out of scope: the action remains reachable through the edit sheet and through in-place editing (double-click, and keyboard since this lot) |
| 17 | Atelier, decks in progress: counts (b); discriminator and status (c); legality verdict (a) | both, in part | both, in part | (b) carried over to mobile; (c) carried over to desktop; (a) out of scope on mobile, because it would cost one server call per deck |
| — | Global search field of the top bar, inert | desktop | mobile | sent to the Search lot; hidden until then rather than left visible with no effect |
| — | `?` shortcut legend | neither | neither | common shortfall, recorded as left over from Lot 5bis; no dedicated lot |

Shortfalls common to both modes, outside this lot: the Search screen; the data
absent from the mirror (disciplines, types, cost, image per printing); the overflow menu
of the deck detail and the picker basket, never delivered; the “Used in” block
of the entry sheet; the empty state of the Atelier when no deck is in progress.

### Defects fixed in passing

- **D1**: `Enter` on the Decks page intercepted the key on all buttons and
  opened the selected deck. It is now only listened to on desktop, and never on an
  interactive control (`ignoreTarget` option of `useKeyboardShortcuts`, default
  behaviour unchanged).
- **D2**: the Atelier shortcuts only navigated. They now open
  the announced sheet, through an intent carried in the hash route
  (`#/collection?action=ajouter`, `?action=verser`, `#/decks?action=nouveau`),
  consumed only once by `history.replaceState`: neither a reload nor a
  step back reopens the sheet.
- **D3**: the quantity in the collection table is editable from the keyboard, and the image
  preview also opens on focus.
- **D4**, not dealt with: an “Unknown deck” refusal observed after deleting a deck
  that had lines pending. Open for pwa-offline in
  `docs/incidents/2026-10-01-deck-inconnu-apres-suppression.md`.

### Close

The carrying over followed the validated breakdown: reference state (qa-tests), seven steps of
code (frontend-react), offline review without defects (pwa-offline), tests at the
missing width and non-regression (qa-tests).

- vitest: 364 tests (321 before the lot);
- Playwright: 47 tests (32 before the lot): `chromium` 9, `real-backend` 21,
  `desktop` 3, `desktop-real-backend` 14. The fifteen new ones are in
  `frontend/tests/e2e-real/lot5c-symetrie.spec.ts` (390 px) and
  `frontend/tests/e2e-desktop-real/lot5c-symetrie.spec.ts` (1440 px): one per gap
  carried over, at the width where it was missing;
- `data-testid`: 193 distinct static identifiers, against 176 before the lot;
  none disappeared;
- no existing test deleted or renamed; three vitest tests adapted because the
  intended behaviour changed (tab counters visible on mobile, links of the
  Atelier shortcuts, search field removed).
