# Decisions: Lot 5bis, Desktop design pass

> Status: closed, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation retouched on 2026-11-29
> Lot: Lot 5bis, Desktop design pass
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

This text is frozen in substance: only its punctuation (em dashes, bold in
bullets) was retouched on 2026-11-29. A decision replaced since then stays here, with its “*Amended*” or
“*Settled*” note of the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled at the opening of Lot 5bis (2026-09-29), before any implementation:

- Lot 5bis does not design a mobile equivalent for what it introduces. If it delivers
  a screen, an action or an interaction specific to desktop with no counterpart under
  1024 px, it delivers and carries on: it neither has to open a mobile design work site along
  the way, nor to ask itself at each screen whether mobile follows. Catching up on these gaps
  is the role of a dedicated lot, **Lot 5c** (`docs/lots/05c-symetrie/plan.md`), which audits
  functional symmetry once both passes are delivered, **in both directions**:
  desktop to mobile, and mobile to desktop, the desktop handoff only describing what
  changes beyond 1024 px, the pass may drop without seeing it an action that
  mobile offers today.
- **Three possible verdicts in Lot 5c, not four**: carried over, out of scope with a
  written justification, or sent to another lot. A shortfall present on **both** sides
  (the Search screen, the data absent from the mirror: disciplines, types, cost, image per
  printing) is not an asymmetry and does not belong to this lot.
- Proposed order: Lot 5bis, then Lot 5c, then Search. A symmetry gap is
  easier to fix while both passes are fresh, and Search, a new screen
  written after the breakpoint, can be born directly in both layouts instead
  of being carried over afterwards. Accepted corollary: the Search lot delivers both its layouts
  itself, Lot 5c being a one-off catch-up and not a habit.
