# Decisions: Lot 5, Mobile design pass

> Status: closed, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation retouched on 2026-11-29
> Lot: Lot 5, Mobile design pass
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

This text is frozen in substance: only its punctuation (em dashes, bold in
bullets) was retouched on 2026-11-29. A decision replaced since then stays here, with its “*Amended*” or
“*Settled*” note of the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during Lot 5 (plan in `docs/lots/05-design-mobile/plan.md`, mobile handoff
“1b” in `docs/lots/05-design-mobile/handoff/MOBILE.md`, `docs/design-handoff-mobile/` before the
renaming at step 15 of Lot 5bis):

- Acquisition from a deck (Lot 4b, taken during the lot). A deck line carries
  a number of copies and an “already owned” counter; the rest is proxies. At
  0 owned, the whole line is proxies, which requires `proxy_allowed` on the deck. The
  owned copies are taken first from available stock
  (`useAvailableStock`, same accounting as the server), and only the shortfall is acquired
  (`acquired_quantity`). No composition in `DeckCreate`: `deck.create` then one
  `deck_card.upsert` per line in the same batch, linked by `client_ref`. No new
  `/sync` operation type and no migration. The client does not refuse a card absent from
  stock without acquisition: the server decides, `conflict` if real copies
  are missing, accepted if the line is all proxies (correction A1 below).
  Brief in `docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`.
- Merged picker, one card at a time. `CardPicker` and the old add form
  limited to stock now make a single screen (`AddDeckCardForm`), which searches the
  whole catalogue. The multi-card “basket” of the handoff is not taken up.
- **No overflow menu in the deck detail**: the actions remain explicit
  buttons under the composition, as in Lot 3.
- **`Loading` signals loading with `aria-busy`, never with `role="status"`**: the
  shell keeps only one `role="status"`, on which the e2e tests rely.
- **Collection**: floating “Add a card” pill and round “Add a
  product” button; language + set filter sheet + owned / at 0 tri-state
  (`StockFilterSheet`), beyond what the handoff draws.
- **Decks**: the “N decks” subtitle counts the filtered list, not the total; the
  “Proxies allowed” switch stays in the “New deck” sheet.
- **Catalogue**: `CatalogPanel` stays reachable in compact form at the foot of the Atelier
  (removing the update action would have been a change of behaviour), and on the
  Collection when the local catalogue is empty. *Corrected in Lot 5c*: this text said
  “in full form” on the Collection; both uses are compact today, and the
  full form is no longer rendered anywhere.
- **Theme and shell**: dark-only app (light mode was removed), Inter font
  self-hosted (`@fontsource/inter`) and precached (`woff2` added to the `globPatterns`),
  manifest colours aligned with the Nocturne background (`#161826`), icons
  `@phosphor-icons/react`.
- **Recorded departures from the mobile handoff**: no proxy per stock entry (property of
  the deck since Lot 4); set integrated into the entry sheet (selector, disabled
  when editing), which settles the Lot 4 limit “the handoff does not know about the
  set”; collection line meta “Category · language · set”; language not editable on an existing entry (it is part of
  the key); EN/FR/ES/Other language chips shared; “proxies allowed” and
  “archived” rendered as text in the meta of a deck line, without a badge.
- **“Search” screen postponed** to a separate lot, fully offline on an enriched
  mirror (`docs/lots/07b-chercher/brief.md`). Its tab stays disabled until then.
  *Delivered by the Search lot (2026-11-06).*
- **`data-testid`**: 170 occurrences over 23 files at close (108 over 17 before the
  lot); this census serves as a non-regression landmark in Lot 5bis.

Known limits at the close of Lot 5:

- **Manual PWA check not done**: the automated check
  (`scripts/check-pwa-installability.mjs`) passes, but the Chrome
  DevTools Application panel, a real network cut and the install prompt on mobile remain to be
  checked by hand, as in Lot 0. *Settled on 2026-10-28*: all three points were
  checked by hand.
- **The Playwright suite runs as `Desktop Chrome` (1280 × 720)**, whereas the delivered UI
  is mobile. Of no consequence as long as there is no breakpoint; step 0 of Lot 5bis
  sets an explicit mobile width before setting one. *Settled in Lot 5bis*: the
  mobile projects run at 390 × 844, the desktop projects at 1440 × 900
  (`frontend/playwright.config.ts`).
