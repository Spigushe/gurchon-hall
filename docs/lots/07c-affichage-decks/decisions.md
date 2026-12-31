# Decisions: Deck display

> Status: closed on 2026-11-07, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Deck display
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullets) was touched up on 2026-11-29. A decision replaced since then stays in it, with its “*Amended*” or
“*Settled*” note from the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during the Deck display lot (P1 to P10 and A3 settled by
the user on 2026-11-06 at step A0, screenshots approved and deckbuilder
legality chosen at closing on 2026-11-07; plan, deliveries per step and
deviations in `docs/lots/07c-affichage-decks/plan.md`, which is authoritative for the detail, handoff
and retained deviations in `docs/lots/07c-affichage-decks/handoff/DECKS.md`):

- **Front end only.** No route, no contract field, no `/sync` operation type, no
  migration, no Dexie version: everything the tables display has been in the mirror
  since the Search lot. Writes are still `saveDeckCard`, `removeDeckCard` and
  `convertProxies`. A single read is added to the offline layer,
  `readDeckCardsByDeck` (`useLocalDeckCardsByDeck`), for the list's counts in
  one pass rather than one subscription per deck.
- One component, two uses. `DeckTables` replaces the text-column preview of
  `#/decks` (read-only) and the flat list of the deckbuilder (editable, read-only
  for an archived deck). The calculation is a pure function, `buildDeckTables`
  (`deckTablesModel.ts`, so named because a `deckTables.ts` next to
  `DeckTables.tsx` gets confused on a case-insensitive disk): crypt by
  decreasing capacity, groups and average capacity; library grouped by type,
  in the handoff's order then Reflex, Power, Conviction, a multi-type card forming
  its own group at the rank of its first type (P6); blood and pool totals, an X cost
  adding “+ X”. *Amended on 2026-11-23 (user's decision)*: all
  decklists, tables, exports and reports, follow VDB's order, copied from
  `smeea/vdb` into `frontend/src/assets/data/cardtypeSortedFull.json` and read by
  `features/decks/libraryTypeOrder.ts`; a combination takes the VDB label that has
  its types (`Combat/Reaction`), and a label VDB does not rank (`Reflex`) comes after
  Event instead of being omitted as VDB does. The `vdb-cardtype-order.yml` workflow
  compares the copy with VDB's file on the 1st of each month and opens a PR if it has
  changed. Card facts are read through `useDeckCardFacts` (`anyOf` on
  `cards` then `cardDetails`), not in the catalogue loaded in memory (A1).
- One row per card (P2). The card × language × set rows of a same card
  are merged; a stepper if the card has only one row, otherwise a `ph-stack` icon
  that opens and closes the detail. For every card, the name opens a detail under the row: each
  printing with its stepper, “Remove from deck” («Retirer du deck»), proxy conversion, then the
  free copies of other languages or sets and “A proxy” («Un proxy»).
- `+` does not guess (P3). It takes from identical stock (same language, same
  set); if the card remains in stock under another language or set, it
  opens the detail so one can choose; with no copy, it adds a proxy if the deck
  allows it; otherwise it is disabled, with the reason in a tooltip. Pure function
  `plusDecision`, availability through `useDeckStockAvailability`, same accounting as
  `useAvailableStock`. A refusal known in advance is no longer sent for replay.
- **`−` at 1 removes the row (P4)**, without confirmation; “Remove from deck” stays in
  the detail, and each row's “Remove” button disappears.
- **Ankha icons: one rule for the whole application (P1)**, the handoff's (dark
  ink, light outline), Search included. The glyph tables move up into
  `src/components/glyphs/`; in the tables, an unknown icon leaves the cell
  empty with the name in a tooltip (A4). “trifle” counts the masters whose text carries
  the keyword, not the masters without a cost (A3). Proxy column and total shown if
  the deck allows them or if a row carries some (P8). Clan glyphs, too
  detailed at 22px, are everywhere in `--color-neutral-300` and grey anti-aliasing
  (`filter: opacity(1)`, against the fringes of Windows subpixel anti-aliasing), and in
  26px in the crypt, 24px in the library, the user's choice from a sample board.
- Phone (P5). Crypt following a VDB screenshot provided by the user:
  disciplines in aligned columns (`cryptDisciplineColumns`), on the row up to
  five columns, under the name beyond that; library with disciplines under the name
  below a 440px section width. Approved on screenshots at 390px, for lack of a mock-up.
  *Amended in Lot 13 (2026-11-21, user feedback)*, at all widths:
  only the four most widespread disciplines stay aligned
  (`ALIGNED_DISCIPLINE_COLUMNS`); beyond that, each vampire packs its own one
  after the other (`disciplineSlots`, `packedDisciplineSlots`), since a deck rarely plays
  more than three disciplines. Under the name, on phones, disciplines are no
  longer aligned: six at most per vampire, then “…” which names the others.
- Deck list (P7). Clan icons of the crypt and “crypt / library”
  on each row, at both widths; on desktop, the row selects and no longer
  opens. The preview loses the four-figure summary in favour of a legality badge and
  the table headers.
- Desktop deckbuilder (P9, d23). Body in flex wrap, deck actions to the right of
  the header, collapsible picker remembered per device (`gurchon-hall:deck-picker-open`,
  under `try/catch`), open by default; Crypt / Library tabs, Library by
  default, carried over to the mobile add sheet. Legality becomes a **pill
  with a tooltip**, the user's choice at closing: label of the preview's
  badge, Lot 5c detail (reasons, banned cards, alerts, version
  warning) in a tooltip on hover or focus (`aria-describedby`); click or `R`
  to recalculate. The `DeckLegalitySummary` summary and the “Recalculate” («Recalculer») button
  disappear; mobile keeps `DeckLegalityPanel`.
- **`data-testid`**: gone and justified, `deck-card-remove`, `deck-cards`,
  `deck-cards-total`, `decks-detail-columns`, `decks-detail-crypt`,
  `decks-detail-library` and the six `deck-summary*`; `deck-card` now designates the
  merged row and `deck-card-line` a printing in the detail. Closing baseline
  `docs/qa-baselines/testids-affichage-decks-cloture.txt` (475 distinct literals,
  464 at opening), which the check command targets.

Known limits at the closing of the Deck display lot:

- **Detailed legality on desktop can only be read on hover or focus** of the
  pill: the “illegal active deck” alert is no longer displayed up front, the
  “Illegal” («Illégal») pill next to “Active deck” («Deck actif») stands in for it.
- **One `−` too many removes the row**: on a card with one printing, `+` restores it
  as long as stock allows; beyond that, you have to go back through the picker.
- **Reading the rows of all decks** for the list: negligible for about
  ten decks, to be measured if there are hundreds (archived ones included under
  “All” («Tous»)).
- **A new discipline at krcg** without a known glyph leaves an empty cell in
  the tables; Search keeps its text fallback, a deviation predating the lot.
- **Reference tests**: `deckTablesModel.test.ts` and `legalityTagModel.test.ts`
  (pure functions), `tests/unit/ui/decks.test.tsx`; e2e `deck-tables` at both
  widths (steppers offline then replay, two printings edited from the detail,
  picker collapsed after a reload on desktop), `printings` and e2e no. 14 of
  `lot5c-symetrie` updated.
