# Tournament report handoff: owner's screen

> Filed here on 2026-11-29. The `.dc.html` prototypes, the screenshots (`screenshots/`) and the design system (`nocturne/`) it cites are in [`docs/design/`](../../../design/README.md).

This handoff complements [`COMPTE-RENDU.md`](../../13b-compte-rendu/handoff/COMPTE-RENDU.md), which only covers the printed page. This one deals
with the appearance of the **screen** `#/tournois/<clé>/compte-rendu` (`TournamentReportPage`), on
mobile and on desktop. The behaviour does not change: same routes, same data, same offline
queue, same sharing conditions and same `data-testid`. The plan
`docs/lots/13b-compte-rendu/plan.md` is authoritative for the rules (P1 to P12).

Produced on 2026-11-27 in Claude Design, with the design system “Nocturne — Gurchon Hall”.
Code surveyed at commit `681b844`.

## Files

- `Gurchon Hall Compte-rendu Bureau.dc.html`: desktop, ≥ 1024 px. Interactive: the version
  choice and the toggles respond.
- `Gurchon Hall Compte-rendu.dc.html`: mobile, < 1024 px. Interactive. “Settings” opens the
  next mock-up.
- `Gurchon Hall Compte-rendu Reglages.dc.html`: the Settings sheet on mobile.
- `Gurchon Hall Compte-rendu Avant.dc.html`: the current screen, reconstructed by reading
  `TournamentReportPage.tsx`, `ReportView.tsx` and `index.css`. It serves as the “before”
  reference and does not come from a screenshot of the application.
- `sources/compte-rendu-ecran/cap.py`: the screenshot script (Playwright, Chrome). React,
  Babel and Inter are served to it from local npm packages, as in `sources/lot12/cap.js`.

The mock-ups load `support.js` like the other `.dc.html` files. To open them, serve the
folder over HTTP.

**Fictitious data.** All the content is in square brackets: [Tournament name], [Player],
[N] VP… The played lists are represented by an empty frame, because `DeckTables` does not
change.

## Screenshots

Same format as the previous lots: 390 px wide at scale 2 on mobile, 1440 px at
scale 1 on desktop.

| Screenshot | Screen |
| --- | --- |
| `screenshots/desktop/d50-compte-rendu-apercu.png` | Desktop, preview selected, notes editable |
| `screenshots/desktop/d51-compte-rendu-version.png` | Desktop, version 2 selected, read-only |
| `screenshots/desktop/d52-compte-rendu-avant.png` | Current state (reference) |
| `screenshots/1b-79-compte-rendu-apercu.png` | Mobile, preview |
| `screenshots/1b-80-compte-rendu-version.png` | Mobile, version 2 |
| `screenshots/1b-81-compte-rendu-reglages.png` | Mobile, Settings sheet |

![Desktop, preview](../../../design/screenshots/desktop/d50-compte-rendu-apercu.png)

![Before](../../../design/screenshots/desktop/d52-compte-rendu-avant.png)

<p>
<img src="screenshots/1b-79-compte-rendu-apercu.png" width="300" alt="Mobile, preview">
<img src="screenshots/1b-81-compte-rendu-reglages.png" width="300" alt="Mobile, Settings">
</p>

## What motivates the redesign (noted in the code)

1. Badly rendered toggles. `ReportControls` and `ShareBlock` write
   `<label className="switch-row"><input type="checkbox" />Label</label>`, without the
   `.switch` class or the `switch-row__text` structure. The browser therefore draws its own checkbox, and
   `justify-content: space-between` places the box on the left and the label against the right edge
   (see `d52`). The component `components/Switch.tsx` already exists and fixes both defects.
   This defect was deduced from the CSS: it was not seen on a screenshot of the application.
2. Panel without hierarchy. The `.report-panel` frame stacks seven things in an order that
   does not follow use: actions, pending, difference, option, versions, link, deletion. Only
   “Public link” has a title.
3. Displayed version hardly visible. The version chips come after the notes option, and
   the report itself does not say whether it shows the preview or a frozen version: only the
   page footer says so.
4. Result and tables hard to read. The result is a `dt`/`dd` list. Each seat is
   a `2ch` + name + deck grid without separation, and the note on the opponent stays glued to
   the row.

## Layout

### Desktop (≥ 1024 px)

A `flex-wrap: wrap` row with a gap of 32 px:

- **Report**: `flex: 999 1 560px; min-width: 0; max-width: 760px`.
- **Settings panel**: `flex: 1 1 320px; max-width: 380px`. Background `color-surface`,
  `radius-md`, `shadow-sm`, padding 22 px, 22 px between groups. It is not sticky:
  to be settled (see below).

The back link (`ArrowLeftIcon` + tournament name) stays above the row.

### Mobile (< 1024 px)

A column of 560 px at most, margins of 26 px, 22 px between blocks:

1. Back link.
2. **Version bar**, closed by a `color-divider` rule:
   - the version chips, in a row that scrolls sideways and goes to the edges;
   - the status sentence;
   - the “Update” (primary, `flex: 1`) and “Settings” (secondary, icon
     `SlidersHorizontalIcon`) buttons;
   - the pending notice.
3. The report.

“Settings” opens a **sheet** (`Sheet` + `SheetHeader`, title “Settings”, closing
`XIcon`). It contains, in order: the notes option, “Print or save as PDF”,
the Public link group and the deletion.

This is not just a change of style: the layout changes interaction
(in-place panel or sheet). So use `useIsDesktop()`, and not a media query alone.
The tab bar remains that of the shell; it is not drawn in the mock-ups.

## Settings panel (desktop) and sheet (mobile)

The groups come in this order. The group titles are kickers (11 px, capitals,
0.16 em, `color-neutral-500`).

1. **Displayed version** (kicker, desktop only; on mobile, the version bar replaces it).
   - Chips: `v1 · 12 Nov`, …, then `Preview` last, as today (`SelectionBar`,
     same `data-testid`). Height 40 px, `radius-full`, 13 px, tabular figures. At rest:
     border `color-divider`, text `color-neutral-300`. Pressed (`aria-pressed="true"`):
     border `color-accent`, background `color-accent-900`, text `color-accent-200`.
   - Status sentence, 13 px, `color-neutral-400`:
     - preview selected: the current text of `previewDiffText` followed by “Notes are
       edited in place.”;
     - version selected: “Frozen version, read-only. Switch to the preview to
       edit the notes.” (new copy).
2. **Actions**, stacked and full width on desktop:
   - `Update the report`: `.btn .btn-primary`, icon `ArrowClockwiseIcon`, 16 px.
     On mobile, the short label is “Update”.
   - `Print or save as PDF`: `.btn .btn-secondary`, `PrinterIcon` (unchanged). On
     mobile, this button moves into the sheet.
   - The `report-pending` notice is unchanged: `ClockCountdownIcon`, `color-accent-300`, 13 px.
3. **Include notes on opponents**: `<Switch>`, with the hint “Taken into account at the
   next update.” (new copy). The preview follows the toggle straight away, as
   today.
4. **Public link** (kicker):
   - the warning text is unchanged;
   - the link is in a field: height 44 px, background `color-bg` (`color-surface` in the
     sheet), `shadow-sm`, 13 px mono font, cut off with an ellipsis. The “Copy” button
     is a 36 px pill on the right, with `CopyIcon`. The label “Copy link” becomes
     “Copy” and gains `aria-label="Copy link"`;
   - without a link: “Create the link” and its blocking reason, as today;
   - toggle “Show earlier versions”: the words “through the link” are dropped, since
     the group title already says it;
   - “Purge the link”: `.btn-danger-text`, unchanged.
5. **Deletion**, separated by a rule:
   - “Delete the report…”: `.btn-danger-text`, `TrashIcon`;
   - hint in 12 px, `color-neutral-500`: “The tournament and game notes remain.”
     This is the second sentence of the current `confirm`, shown before the click. The `confirm` stays.

The errors (`error-text`) stay under the group that produces them.

## Report (`ReportView`)

`ReportView` also serves the public page (`PublicReportPage`). Points 2 to 5 therefore change it
too, which is intended. Printing does not change: it has its own component
(`ReportPrint.tsx`, `reportPrint.css`).

1. **Header.** Next to the kicker, a version badge (12 px, `radius-sm`, background
   `color-accent-900`, text `color-accent-200`) carrying the already computed `versionLabel`. This badge
   appears only on the owner's screen: add a prop, for example
   `showVersionBadge`. The title stays at 30 px (26 px on mobile), the decks move to 17 px
   500 `color-neutral-300`, and the date and facts are merged onto one line of 13 px
   `color-neutral-400`.
2. **Result.** The “Result” heading disappears. In its place, a three-column grid
   (Standing, Preliminaries, Final) between two rules, with a vertical rule between the
   cells. Each cell has its label in 12 px `color-neutral-500` and its value in 22 px,
   500, tabular figures. “out of [N]” and “in [N] rounds” are in 13 px
   `color-neutral-400`. On mobile, the grid goes to two columns: Standing and Final, then
   Preliminaries on a full-width row. A missing piece of data makes its cell disappear,
   as today.
3. Section headings. 18 px, 500, −0.02 em, followed by a `.rule--faded` rule (8 px below)
   instead of the solid bottom border. “Edit” (`report__edit`) moves up to the end of the
   heading line, with a 44 px target.
4. **Round.** Prey and predator move to the end of the heading line on desktop, and under the
   rule on mobile. Each seat becomes a row (`padding: 10px 0`), separated from the next
   by a `color-divider` rule at 50%. The grid has four columns on desktop:
   `28px minmax(9rem, max-content) 1fr auto`, that is the seat, the name, the deck and the badge. On
   mobile, it has three columns (`22px 1fr auto`): the deck and the note move under the name. The
   note on the opponent takes column 2 to the end, in 13 px `color-neutral-400`.
5. **Footer.** Unchanged.

## CSS

- The rules to rework are those of the « Compte-rendu de tournoi » block of `index.css`, around
  line 8080. The existing BEM classes stay; add `report-layout`,
  `report-panel__group`, `report__result-grid` and `report__badge` as needed.
- The mock-ups write hex values inline. In production, always go through a token.
- `.report-panel` loses its solid border in favour of `color-surface` + `shadow-sm` on desktop,
  and becomes the content of the sheet on mobile.

## To be settled

- “Me” badge. `seatName` already writes “Me” or “Me (@pseudo)”, so the badge repeats the
  name. Two choices: keep the badge alone to spot the row in a long table, or
  remove it and keep only the 500 weight.
- **Sticky panel on desktop** (`position: sticky; top: topbar + 16px`). It is useful on a
  long report, but Nocturne has no sticky panel outside sheets.
- Printing on mobile. It moves into the Settings sheet. If printing is used often
  on the phone, rather leave it in the version bar.
