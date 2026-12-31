# Decisions: Lot 5c, Mobile / desktop symmetry

> Status: closed, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation retouched on 2026-11-29
> Lot: Lot 5c, Mobile / desktop symmetry
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

This text is frozen in substance: only its punctuation (em dashes, bold in
bullets) was retouched on 2026-11-29. A decision replaced since then stays here, with its “*Amended*” or
“*Settled*” note of the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during Lot 5c (2026-10-01; full gap table, with one verdict per
line, in `docs/lots/05c-symetrie/plan.md`):

- **Carried over to mobile**: a link to the Sync screen in the Atelier
  alert whatever the reason (before, only on refusal: offline or
  server unreachable, the screen could not be reached); the list of pending
  operations; clan, capacity and “in N decks” in the meta of a collection line;
  tab counters and total number of copies; sorting of the collection, in the filter
  sheet, by the same pure function as the desktop table (`stockSort.ts`);
  “In the deck: N” in the picker; crypt and library counts in the decks in
  progress on the Atelier.
- **Carried over to desktop**: the legality detail in the deckbuilder (reasons,
  names of banned and not-yet-legal cards, “active deck illegal” alert, draft
  note, unsynchronised changes), the only gap where desktop lost a piece of
  business information; the entry date of a rejected operation; a
  “Change” button to clear the card chosen in the picker, the only action that was
  reachable only from the keyboard; discriminator and status in the Atelier table.
- **Correction of a Lot 5 note**: the meta of a mobile collection line had no
  clan and capacity on the grounds that “the mirror has neither clan nor capacity”. That was false
  at the close of Lot 5bis (`CardRow.clanName` and `capacity` exist); the gap is
  filled.
- **Out of scope, justified** (not to be reopened as oversights): keyboard
  shortcuts, since a phone has no keyboard to listen to and each shortcut has
  an equivalent button; the master/detail layout of Decks, without useful room under
  1024 px, opening a deck existing at both widths; the −/+ steppers of the
  mobile collection versus the desktop's in-place editing, the same action remaining
  reachable on both sides; the desktop's “+N just now” feedback, mobile having
  its own; the shortcuts of the desktop Atelier, which mobile replaces with the tab bar
  and the floating buttons; the legality verdict in the mobile Atelier, which would cost
  one server call per deck.
- **Sent to the Search lot**: the card image (`CardImage`, hover preview and
  image of the chosen card), including its static form in the mobile picker; the
  global search field of the top bar, which did nothing (neither filter nor focus
  by `/`) and which is **hidden** until Search restores it. *Settled in the
  Search lot*: image per printing in the picker at both widths, generic
  image in the card sheet, global field restored on desktop with `/` (`docs/lots/05c-symetrie/decisions.md`, Search
  lot).
- **Left over from Lot 5bis**: the `?` shortcut legend, announced by the desktop
  handoff, was delivered in neither mode. No dedicated lot. *Delivered in Lot 12 (P8).*
- **Defects fixed in passing**: `Enter` on the Decks page is now only listened to on
  desktop and never on an interactive control (`ignoreTarget` option of
  `useKeyboardShortcuts`, default behaviour unchanged); the Atelier
  shortcuts open the announced sheet through an **intent in the hash route**
  (`#/collection?action=ajouter|verser`, `#/decks?action=nouveau`), consumed only
  once by `history.replaceState`: it stays on the client side and does not touch the service
  worker; the quantity in the collection table is editable from the keyboard, and the image
  preview also opens on focus.
- **`data-testid`**: 193 distinct static identifiers at close (176 before the
  lot, with the same counting method; 252 mentions over 24 files before the lot in raw
  count). None disappeared; this census serves as a non-regression landmark.

Known limits at the close of Lot 5c:

- **One isolated vitest failure**, not reproduced in eight following runs, was not
  attributed to a test. To be identified if it comes back (rerun with the full output).
- **“Unknown deck” refusal** observed after deleting a deck that had lines
  pending: outside Lot 5c, open for pwa-offline in
  `docs/incidents/2026-10-01-deck-inconnu-apres-suppression.md`. *Settled on 2026-10-01, see
  the entry “Settled in correction, outside a lot (2026-10-01)” below.*
