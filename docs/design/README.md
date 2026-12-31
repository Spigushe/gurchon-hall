# Gurchon Hall design handoff (Nocturne)

A single handoff, two layouts, same Nocturne tokens, same French copy, same
hooks/data, no change of behaviour (same routes, same data, same
offline semantics):

- [`MOBILE.md`](../lots/05-design-mobile/handoff/MOBILE.md): direction "1b", phone-first (`< 1024px`), 10 screens plus the
  empty/loading/not-found states. It is the reference implementation (Lot 5).
- [`DESKTOP.md`](../lots/05bis-design-bureau/handoff/DESKTOP.md): direction "3a", desktop (`≥ 1024px`), 9 screens. Only describes
  what changes from that threshold (top bar, side panels, master/detail or
  two-column layouts); `MOBILE.md` is authoritative for everything else (Lot 5bis).

- [`LOT7.md`](../lots/07-parties/handoff/LOT7.md): games and tournaments (Lot 7), mobile screens 12–25 and desktop d10–d16,
  produced from the brief [`../lots/07-parties/handoff/brief-claude-design.md`](../lots/07-parties/handoff/brief-claude-design.md).
  `docs/lots/07-parties/plan.md` is authoritative for data and rules, and lists the departures
  from the handoff kept or ruled out (section "Handoff reçu").

- [`CHERCHER.md`](../lots/07b-chercher/handoff/CHERCHER.md): Search screen (Search lot), mobile screens 26–42 and desktop
  d17–d21, produced from the brief [`../lots/07b-chercher/handoff/brief-claude-design.md`](../lots/07b-chercher/handoff/brief-claude-design.md).
  `docs/lots/07b-chercher/plan.md` is authoritative for data and rules, and lists the departures from the
  handoff (section "Handoff reçu", under P6).

- [`LOT8.md`](../lots/08-analyse/handoff/LOT8.md): analysis (Lot 8): statistics `#/bilan`, opponents' deck, played
  deck version and “Freeze on the current list”, list of a version, results of a deck,
  versions and dated legality of a tournament, archetype as six chips; mobile 1b-46 to 1b-58,
  desktop d25 and d27 to d34. Produced from the brief
  [`../lots/08-analyse/handoff/brief-claude-design.md`](../lots/08-analyse/handoff/brief-claude-design.md), received on 2026-11-08; the
  designer's summary in [`LOT8-README.md`](../lots/08-analyse/handoff/LOT8-README.md). `docs/lots/08-analyse/plan.md` is authoritative for
  data and rules, and lists the points raised (section "Handoff reçu", under P10).

- [`DECKS.md`](../lots/07c-affichage-decks/handoff/DECKS.md): deck display: crypt / library tables with icons, desktop
  preview of `#/decks` and deckbuilder `#/decks/{key}` with collapsible picker, desktop d22–d24 and mobile
  1b-43, 1b-44. Received on 2026-11-06 outside a brief; its section "Raccord au code" lists what it
  ignores of the current code and the points to settle before implementation.

- [`COMPTE-RENDU.md`](../lots/13b-compte-rendu/handoff/COMPTE-RENDU.md): tournament report, **printed page** only
  (A4, layout A "Fiche"): prototype `Gurchon Hall Compte-rendu Impression.dc.html`, stylesheet
  `compte-rendu-print.css`, and the Master icon in SVG for the whole project. Produced from the
  brief [`../lots/13b-compte-rendu/handoff/brief-claude-design.md`](../lots/13b-compte-rendu/handoff/brief-claude-design.md), on
  2026-11-23.

- [`LOT12.md`](../lots/12-consolidation/handoff/LOT12.md): consolidation (Lot 12): Account screen `#/compte` (password,
  sessions, export, sign out, versions), account menu on desktop, shortcut legend
  `?`, "new version" banner, catalogue loading in progress; mobile 1b-59 to 1b-78,
  desktop d35 to d49. Produced from the brief
  [`../lots/12-consolidation/handoff/brief-claude-design.md`](../lots/12-consolidation/handoff/brief-claude-design.md), whose section
  "Corrections demandées" carries two CSS defects predating the lot (taken up again in the section
  "Corrections" of `LOT12.md`). Received in two batches on 2026-11-18: first the corrected brief
  and the design system extracted from the code, poured into [`nocturne/README.md`](nocturne/README.md) (its page
  [`lot12.md`](nocturne/lot12.md) says which existing component serves each screen), then the
  mock-ups. `docs/lots/12-consolidation/plan.md` is authoritative for data and rules, and
  lists the departures to settle and those decided outside the handoff (section "Handoff reçu", under P9,
  and A11: Sync goes through the Account screen, against the mock-ups that keep it in the
  top bar).

## Files of the bundle

- `Gurchon Hall.dc.html`: mobile prototype (visual reference, not code to copy).
- `Gurchon Hall Bureau.dc.html`: desktop prototype, section "3a" (ignore "3b", ruled out).
- `TopBar.dc.html`: desktop top bar (Games tab added in Lot 7; global field
  “Search a card (catalogue)” and prop `field` `idle` / `typing` / `here` in the Search lot).
- `Gurchon Hall Parties.dc.html`, `Gurchon Hall Parties Bureau.dc.html`, `TabBar.dc.html`: Lot 7
  (`TabBar`: Search tab active in the Search lot).
- `Gurchon Hall Chercher.dc.html`, `Gurchon Hall Chercher Bureau.dc.html`: Search lot. They
  load the icon fonts `ankha2.otf` and `vtes-clans.otf` from static.krcg.org.
- `Gurchon Hall Decks.dc.html`, `DeckTables.dc.html`, `Gurchon Hall Deck Page.dc.html`: deck
  display (`DECKS.md`); `Deck Page` is the first version of the deckbuilder, kept for
  reference. Icon fonts loaded from static.krcg.org, like those of the Search lot.
- `Gurchon Hall Bilan.dc.html`, `Gurchon Hall Bilan Bureau.dc.html`, `lot8-data.js`: Lot 8
  (`LOT8.md`). `lot8-data.js` is loaded by `import()`: serve the directory over HTTP
  (`npx serve .`), it does not load from `file://`.
- `Gurchon Hall Compte.dc.html`, `Gurchon Hall Compte Bureau.dc.html`: Lot 12 (`LOT12.md`),
  static mock-ups; they load React and the Phosphor icons from unpkg.com (serve
  the directory over HTTP, with network access).
- `sources/lot12/`: the designer's scripts that generate the two Lot 12 prototypes
  (`mobile.py`, `desktop.py`, `common.py`, output path as argument) and redo their
  screenshots (`cap.js`, Playwright, npm packages served from the `PKGS` directory). Kept so
  as to be able to rework a mock-up; nothing runs them in the repository.
- `support.js`: generated runtime of the `.dc.html` prototypes (all load it; not to be edited).
- `nocturne/`: shared design system, in two layers:
  - delivered in Lot 5: `styles.css` (tokens and classes, loaded by all the `.dc.html`
    prototypes) and `readme-lot5.md` (the original guide, in English, named `readme.md`
    until 2026-11-18);
  - surveyed in `frontend/src/index.css` on 2026-11-18 for Lot 12 (Claude
    Design artefact “Nocturne — Gurchon Hall”, at commit `0ed427a`): `tokens.json`, guide
    `README.md`, `lot12.md`, `design-system.json`, and one directory per component under
    `components/` with a static preview (`preview.html`, which Claude Design renders with
    `components/bundle.css`; opened on its own, it has no styles). This layer is authoritative over
    the first for the current state of the classes. The last two rules of `bundle.css`
    are the requested corrections, absent from the code; the logos are not included
    (`assets/Logos/README.md` refers to `frontend/public/`).
- `screenshots/1b-*.png`: mobile screenshots; `screenshots/desktop/d*.png`: desktop screenshots
  (`d0*` Lot 5bis, `d10`–`d16` Lot 7, `d17`–`d21` Search lot, `d25`–`d34` Lot 8, `d35`–`d49`
  Lot 12; `1b-26` to `1b-42` Search lot, `1b-46` to `1b-58` Lot 8, `1b-59` to `1b-78` Lot 12).
  The screenshots of the Search lot, Lot 8 and Lot 12 were drawn from the prototypes (`shot-*`
  elements) by Playwright, in the same format as the previous ones: 390 wide at scale 2 on
  mobile, 1440 at scale 1 on desktop. The deck display screenshots (`1b-43`, `1b-44`,
  `d22`–`d24`) are JPEGs poured in as they are from the archive, at 909–924px wide.

History: this directory was called `design-handoff-mobile/` until the closing of Lot 5bis,
when the handoff only covered mobile. Renamed to `design-handoff/` at step 15 of
Lot 5bis (`docs/lots/05bis-design-bureau/plan.md`) once the desktop pass was delivered, with the mobile
README split into `MOBILE.md` to make room for this common entry point.
