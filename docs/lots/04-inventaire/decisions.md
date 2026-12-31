# Decisions: Lot 4, Inventory by printing

> Status: closed, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation retouched on 2026-11-29
> Lot: Lot 4, Inventory by printing
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

This text is frozen in substance: only its punctuation (em dashes, bold in
bullets) was retouched on 2026-11-29. A decision replaced since then stays here, with its “*Amended*” or
“*Settled*” note of the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during Lot 4 (plan and full justification in
`docs/lots/04-inventaire/plan.md`, decisions validated on 2026-09-24):

- The proxy is a property of the deck. `deck.proxy_allowed` replaces
  `card_copy.proxy_allowed`. The 409 refusals follow: adding or changing a line with
  proxies in a deck that does not allow them, withdrawing the permission from a deck that
  plays some. The refusal that bore on the stock entry has disappeared.
- The set widens the primary key (D1). No technical key: the offline
  client designates an entry by values it knows, and the paths stay readable.
- Every entry points to a real printing (D2). The composite FK to
  `card_printing` serves as the last safety net; before it, the service returns a 404 (or
  `not_found` through `/sync`), as for an unknown language. A copy whose
  set is unknown is stored under a plausible printing, corrected later.
- A card played as a proxy comes in under its latest version (D2a). The UI takes
  `latest_card_set_id`, calculated only once on the server side (`services/catalog.py`):
  most recent date of the printing's occurrences, failing that that of the set,
  then dated set before set without a date, then abbreviation in alphabetical
  order. The local mirror stores the value instead of recalculating it, so as not to
  open a gap between online and offline like that of `fold_text`. It is a
  default value, not a constraint. The original justification spoke of a
  collection entry with 0 copies: since `f3a91c47b2de`, an all-proxy line creates
  none, and it is the **deck line** that needs this default set —
  the set stays in its key, one has to be chosen.
- Placeholder set for a card without a printing (D2b, D2c). The import creates it as
  needed (`is_placeholder`), reports it in its report and as a warning without failing,
  and removes it on replay once krcg is corrected if no stock entry uses it. This is
  the only deletion the import allows itself. No card is concerned today.
- No data conversion (D3). The database contained neither stock nor deck: the
  migrations refuse to run on non-empty tables rather than carry conversion
  code that would never be run. A pilot choice, not to be reproduced on Barrin.
- No compatibility with the old queue (D4). `card_set_id` is mandatory in
  all writes. On the client side, the Dexie database goes up to versions 3 then 4: IndexedDB
  does not change the primary key of an existing store, it has to be deleted then
  recreated. The mirrors are emptied and reloaded, the queue and `settled` are not
  rewritten. The procedure to follow on a database in service (field optional first, for
  as long as it takes to empty the queues) is described for Barrin in `frontend/src/offline/README.md`.
- The source remains krcg, with its sets (D6). vtescsv was evaluated then set aside.
  Accepted limit: the 26 cards that have several distinct promos have only one
  `Promo` printing, and their promo copies merge in stock.

Known limits at the close of Lot 4:

- Catalogue identifiers have become references. The import keeps those of the
  sets and printings from one replay to the next (checked on the development
  database on 2026-09-25), but an abbreviation renamed at krcg would recreate
  the set and leave the stock entries of the old one orphaned.
- **Two more revisions cannot be replayed offline** (`upgrade head --sql`), because
  of batch mode; the existing `xfail` covers the range, since it targets the head.
- **The design handoff does not know about the set**: the Lot 4 UI makes do with a
  functional field, Lot 5 will have to integrate it (noted in `docs/lots/05-design-mobile/plan.md`).
- Under OneDrive, uv and Playwright require a precaution. uv's hard links
  fail in the synchronised folder (`UV_LINK_MODE=copy`). The files that OneDrive
  has not rewritten locally appear to Node as symbolic links, and
  Playwright ignores them without warning: an e2e run is only green with the right number of
  tests.
