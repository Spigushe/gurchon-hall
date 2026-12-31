# Brief: “Search” page (lot to be numbered after Lot 5)

> Status: closed on 2026-11-06, no longer kept up to date, the plan is authoritative
> Lot: Search
> See also: [plan.md](plan.md)

Decisions of 2026-09-25. Lot 5 leaves the Search tab disabled, with no screen; this lot
replaces it with a page that browses the catalogue and lets you add cards to the deck,
to the collection, or to both.

> **Status at 2026-11-06: brief closed, lot delivered.** All the steps of the plan
> (`docs/lots/07b-chercher/plan.md`) are done, the phone check included.
> Decisions and limits carried over to `docs/lots/07b-chercher/decisions.md`
> from CLAUDE.md, final state in `docs/roadmap.md`. This brief is no longer kept up to date: the
> plan and CLAUDE.md are authoritative.
>
> **Status at 2026-11-03: lot opened.** Plan in `docs/lots/07b-chercher/plan.md`,
> reviewed by the agents; proposals decided by the user on
> 2026-11-03 (step A0), steps E0 and D1a delivered. The plan is authoritative where it
> departs from the decisions below, which remain those of 2026-09-25: the
> filters follow the core of VDB, sect enters the lot (derived from the
> text), and `vteslibmeta.csv` from vtescsv becomes a second import source.
>
> **Status at 2026-10-28: not started.** Lot 6 went first (D0 of
> `docs/lots/06-comptes/plan.md`); its place relative to Lots 7 to 11 is still to be
> confirmed with the user (`docs/roadmap.md`). Coming after the desktop breakpoint, it
> delivers its two layouts itself, mobile and desktop. Lot 5c deferred two points
> to it: the card image (`CardImage`: preview on hover, image of the chosen
> card, including its static form in the mobile picker) and the global search
> field of the desktop top bar, hidden until this lot
> restores it (`docs/lots/05c-symetrie/plan.md`). The routes it adds go through a
> session, like every non-catalogue route since Lot 6; `GET /cartes`, for its part,
> stays public.

## Decisions

- Fully offline. All filters run on the local mirror, like the search by name.
  `CardListItem` therefore has to be enriched (types, disciplines, sect,
  card text, cost, legality dates), which affects the contract, the import, the
  Dexie mirror (version upgrade, tables emptied then reloaded as for versions 3
  and 4) and the tests.
- **Same normalisation as the back end** for text (`fold_text`, `docs/lots/00-02-socle/decisions.md`),
  otherwise the results differ online and offline.
- **New lot**, after Lot 5: Lot 5 remains a visual redesign.

## Proposed filters (to be validated when the lot opens)

- Common: name, category (Crypt / Library), set, legality (banned, not yet
  legal).
- Crypt: clan, group (multiple), capacity (min-max), disciplines (inferior /
  superior), *advanced*.
- Library: type (multiple), required disciplines, required clan, cost, text.
- Status: owned in the collection, present in a given deck.

## Adding from a result

A sheet with three cumulative choices: **deck**, **collection**, **both**. It
reuses the line adding of step 10 of Lot 5 (copies, “owned” counter,
proxies for the rest, `acquired_quantity` for the shortfall, cf.
`docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`). “Collection” choice: language, set,
quantity; “both”: stock entry then deck line.

## Agents

architecte-contrat (enrichment of `CardListItem`, filters of `GET /cartes` if they
remain useful online), backend-fastapi (import and service), pwa-offline (mirror,
local search), frontend-react (page, add sheet), qa-tests (e2e, online / offline
parity of the filters).
