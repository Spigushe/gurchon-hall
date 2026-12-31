# Handoff Lot 12: consolidation

> Filed here on 2026-11-29. The `.dc.html` prototypes, the screenshots (`screenshots/`) and the design system (`nocturne/`) it cites are in [`docs/design/`](../../../design/README.md).

Complements `MOBILE.md` (direction 1b), `DESKTOP.md` (direction 3a), `LOT7.md` and `LOT8.md`.
Same Nocturne tokens, **no new token**, same components (`Sheet`, `Pill`, `.row`
lines, `chip-action`, `btn-text`, `.sync-alert`, `Kbd`, `.tabs`, the skeletons of
`Loading`). The brief `lot12-brief-claude-design.md` is authoritative for the rules; this
document sets the form and the copy. The design system “Nocturne — Gurchon Hall”,
extracted from the code on 2026-11-18, gives the classes and values.

Files:

- `Gurchon Hall Compte.dc.html`: mobile, screens 1b-59 to 1b-78 (390 × 844).
- `Gurchon Hall Compte Bureau.dc.html`: desktop, screens d35 to d49 (1440 × 900).
- Screenshots: `screenshots/1b-59-…` to `1b-78-…`, `screenshots/desktop/d35-…` to `d49-…`
  (390 wide at scale 2 on mobile, 1440 at scale 1 on desktop), taken from the
  `shot-*` elements of the prototypes by Playwright, like those of the Search lot.

Both prototypes load `support.js`, `nocturne/` and `TabBar.dc.html`: they are dropped
into `docs/design/`, next to the others. They are static mock-ups, without
interactive state.

## Proposed choices

The brief left three points open:

- Closing a session: without confirmation. The gesture destroys nothing (the device
  keeps its entries and sends them after reconnecting); the row disappears and a
  feedback line says so: “Session closed: Firefox on Windows.” Only “Close all other
  sessions” asks for a confirmation, inline, on the pattern of sign out
  (`.confirm-row`).
- Account on desktop: two columns. On the left (400 px): the account, the
  password, the data, sign out, the versions. On the right: the sessions as a
  table, the “lost phone” gesture visible without scrolling.
- **Mobile: a session row holds in three short lines** (signed in on, used,
  expires on) rather than in one line that breaks in the middle of a date.

## Deviations from the brief, to be settled

1. On mobile, “Sign out” leaves the top bar. At 390 px, the name, the sign out
   link and “Offline” do not fit on one line (tried: they break). The bar keeps the
   brand, the name (entry to Account) and the network state; sign out lives in the
   Account screen. The brief said “the menu keeps sign out”: that is true on desktop,
   not on mobile.
2. On desktop, the account menu moves up into the top bar. Today,
   `AccountMenu` and the network state fall into a centred bar under the top bar
   (read on `docs/qa-baselines/lot9-desktop-1440x900/01-decks.png`). The proposal:
   on the right of the top bar, “Online”, then `lea-v ▾`, which opens a menu
   Account · Shortcuts `?` · Sign out (d36). The `.shell-bar` disappears on desktop.
3. On desktop, “this device” is the computer. The demonstration data
   put the current session on Chrome on Android; desktop puts it on Firefox on
   Windows, to illustrate “I lost my phone”. The expiry dates are
   recalculated by the rule (14 days after last use, 90 days after
   sign-in at most): Firefox 2 December, Chrome 29 November. Mobile keeps the
   data of the brief as is.

## Common display rules

- **Sessions**: the current session first, with the `.legality-tag--unknown` tag
  “This device” and no button; the others by last use, with
  `chip-action--neutral` “Close”. Dates without year: “Signed in on 2 November”,
  “Used today”, “Used 3 days ago”, “Not seen since”,
  “Expires on 2 December”.
- **Offline**: control at 0.45 and the reason in `.hint` below, “Unavailable
  offline.”; the session list replaced by a block with a neutral rule “List
  unavailable offline” + “Sessions are read on the server. They
  will be shown when the network comes back.”
- **Feedback**: success in `color-accent-200` with `ph-check-circle`, errors in
  `.error-text`. No green, no red.
- **Versions**: “Application 1.1.0 · Server 1.1.0”, 12 px `color-neutral-500`. A
  gap (“Application 1.0.0 · Server 1.1.0”, 1b-71) stays in the same colour.

## Mobile

### 1b-59, 1b-60 · Account (`#/compte`)
Top bar: “GURCHON HALL”, `lea-v` (`ph-user-circle`, 500, in accent on this screen),
“Online”. No active tab in the bottom bar. Kicker “Account”, title `lea-v`
(30 px), `lea@example.org`. An `admin` account adds the `.legality-tag--legal` tag
“Administrator” under the address (not drawn, ordinary account).

- **Password**: row “Change password” / “Closes your other sessions”,
  accent arrow, opens 1b-65.
- **Open sessions**: kicker and count on the right (“4”), the rows, then
  `btn-text` “Close all other sessions” and the 12 px note: “A device whose
  session is closed is signed out at its next request. Its pending entries
  are not lost: they will go out after reconnecting.”
- **My data**: “A JSON file with your collection, your decks (deleted ones
  included), their played versions, your games, tournaments, players and venues.” +
  `btn-secondary` “Export my data” (`ph-download-simple`).
- **Sign out**: “Empties the data on this device. It reloads at the
  next sign-in.” + `btn-secondary` “Sign out”, with the current warnings
  of `AccountMenu` (non-empty queue).
- Footer: versions.

### 1b-61 · Account offline
Top bar “Offline” (`ph-wifi-slash`, `color-accent-300`). Password, export
and sign out disabled with their reason; sessions replaced by the offline block.

### 1b-62 to 1b-64 · Sessions
- 1b-62, session closed: the row disappears, feedback “Session closed: Firefox on
  Windows.” under the section title, the count goes to 3.
- 1b-63, close the others: the footer becomes “3 devices will be signed out. Their
  pending entries will go out after reconnecting.” + `chip-action--accent` “Close
  the 3 sessions” and `chip-action--neutral` “Cancel”.
- 1b-64, a single session: no “Close all others”, but “No other session
  open.”

### 1b-65 to 1b-69 · Password (sheet)
Full-screen sheet, kicker “Account”, title “Change password”, close X.
Three underlined fields: “Current password”, “New password”,
“Confirmation”. Under the new one, the rules as a list, `ph-circle` then
`ph-check-circle` in `color-accent-300` as you type: “12 to 128
characters”, “One lowercase letter”, “One uppercase letter”, “One digit”, “One symbol”.
Footer: full-width “Save” pill, disabled while the rules or the
confirmation are not met, and “Your other devices will have to sign in again.”

- 1b-65 empty, 1b-66 while typing (rules ticked).
- 1b-67, wrong current one: bottom of the field in `color-accent-300`, “Current password
  incorrect.” below; the two other fields keep what was typed.
- 1b-68, too many attempts: `.sync-alert` block “Too many attempts.” / “Try again in 42
  seconds.”, the countdown goes down, “Save” disabled.
- Different confirmation (not drawn): “The two entries do not match.”
  under the confirmation. New password refused by the server: the failing rule
  goes back to `ph-circle`.
- 1b-69, success: the sheet closes; on Account, “Password changed. Your other
  devices will have to sign in again.” under the section, and the sessions come down to
  “This device”.

### 1b-70, 1b-71 · My data
- 1b-70: with 3 pending entries, “3 entries not yet synchronised will not be in
  it.” above the button, in `color-accent-200`; during preparation, the button
  becomes “Preparing the file…”, disabled.
- 1b-71: “File downloaded: gurchon-hall-lea-v-2026-11-18.json”; footer with a version
  gap.

### 1b-72 to 1b-76 · “New version” banner
`.sync-alert` between the top bar and the content, on all pages (drawn on
the Workshop (Atelier)), `btn-ghost` actions in 13 px.

- 1b-72, empty queue: “A new version is available.” · “Update”
  (reloads) · “Later” (until the next start).
- 1b-73, pending entries: “New version ready. It will be installed once your
  3 entries are synchronised.” · “Synchronisation →” · “Later”. No “Update”.
  When the queue empties, the banner switches to 1b-72 by itself.
- 1b-74, offline: adds “Offline: sending will resume when the network comes back.”
- 1b-75, refused only: like 1b-72, plus “2 refused entries remain to be settled;
  they will be kept.”
- 1b-76: under the banner “Sign in again to resume sending”, separated
  by the page gap (26 px).

### 1b-77, 1b-78 · Catalogue being loaded
- 1b-77, deck list: under the meta of each row, in place of the counts and the
  clan icons, “Catalogue loading” (13 px, `color-neutral-500`,
  13 px ring whose top quarter is in `color-accent-300`). The name and the status
  stay readable and the row opens.
- 1b-78, detail: “Composition” section as a skeleton (four rows), the same
  notice, then “The cards are being saved on this device. The composition
  will appear by itself in a few seconds.” Nothing blocks the screen, no
  button.

## Desktop (≥ 1024 px)

- **d35 · Account**: two columns (see Choices). On the left, each section has one sentence
  and one `btn-secondary` button: “Changing it closes your other sessions and keeps
  this one.” / “Change password”. On the right, “Open sessions” card on
  `color-surface`, table `Device · Signed in on · Used · Expires on · (action)`
  (1fr / 130 / 140 / 120 / 96), header 30 px, rows 52 px; footer “Close all
  other sessions (3)” and the note.
- **d36 · Account menu**: `lea-v ▾` opens a 240 px menu on `color-surface`,
  `shadow-md`: “Account”, “Shortcuts” with `Kbd` `?`, rule, “Sign out” in
  `color-accent-300`.
- **d37 · Offline**: top bar “Offline”, same disabled states as on mobile.
- **d38 to d41 · Password**: 460 px side panel (`Sheet`), framed fields
  of the panel, rules, footer “Cancel” / “Save `⌘↵`”; d39 wrong current one,
  d40 too many attempts, d41 success on the page (sessions reduced to this device).
- **d42 · Session closed**: “Session closed: Chrome on Android. The phone will be
  signed out at its next request.” at the head of the card.
- **d43 · Close the others**: the card footer becomes “3 devices will be
  signed out.” + “Close the 3 sessions” / “Cancel”.
- **d44 to d46 · Shortcuts** (`?` or the menu): 460 px side panel, kicker
  “Keyboard”, title “Shortcuts”, `Esc`. First the current screen, then
  “Everywhere”, then “In a sheet” (“On Mac, ⌘; elsewhere, Ctrl.”). 40 px
  rows, description on the left, `Kbd` keys on the right, read by screen readers
  (`hidden={false}`). d44 on Decks (New deck `N`, Open the selected deck `↵`,
  Browse the list `↑` `↓`), d45 on Search (Filters `F`, Browse the results,
  Open the card sheet `↵`, Add the card `N`, Screen's search field `/`), d46 on
  a screen without shortcuts of its own: “This screen has no shortcuts of its own.” The
  other screens take up the list of the brief (Games, game detail, Tournaments,
  deck, picker, Workshop). Nothing on mobile.
- **d47, d48 · Banner**: under the top bar, in the 1200 px column; d48 shows
  it under the reconnect banner.
- **d49 · Catalogue being loaded**: the notice to the right of each row of
  the list, in place of the counts; the preview keeps the deck header, puts crypt and
  library as skeletons in their cards, and says the same sentence as on mobile.

## Fixes

The mock-ups show these two elements **in their intended state**; the application must
be fixed to render them so (section “Requested fixes” of the brief):

1. **Underlined fields**: `.underline-field` currently keeps the browser's inset
   border at the top, left and right (observed on
   `docs/qa-baselines/lot9-mobile-390x844/02-nouveau-deck.png`). Add `border: 0`
   before `border-bottom`, without touching the rules of the desktop panel, which frame
   the field deliberately. The password sheet (1b-65 to 1b-68) depends on it.
2. **Text buttons on a `<button>`**: `.btn-ghost` and `.chip-action--text` reset
   neither `background` nor `border`; placed on a `<button>`
   (`ReconnectBanner`, `BilanFilters`, “Discard” of `RejectedOperations`), they
   would keep the browser's background and border. Read from the CSS, to be
   confirmed on screen. Add `background: transparent; border: 0`. The banner
   actions (1b-72 to 1b-76, d47, d48) depend on it.

## Demonstration data

Those of the brief: account `lea-v`, `lea@example.org`, ordinary; four sessions as of
18 November; 3 pending entries, 2 refused; versions 1.1.0 and 1.0.0; decks Banu
Princes (#0007, Bleed) and Toreador Mass Vote (#0003, Vote). Invented for illustration:
the discriminators and card counts of the decks, the 42-second
countdown, the password “Nuit-de-Lyon7” in clear (1b-66, d38), the cards of
the Search background. Deviation on desktop: “this device” is Firefox on Windows
(see Deviations).

## Repo

| Screen | Files |
| --- | --- |
| Account | new `features/auth/AccountPage.tsx` (route `#/compte` in `app/routes.ts`), entry in `AccountMenu.tsx` |
| Password | new sheet `features/auth/ChangePasswordSheet.tsx`, rules shared with `SignUpForm.tsx` |
| Desktop top bar | `App.tsx` (account menu in `.topbar__actions`, `.shell-bar` hidden on desktop) |
| Shortcuts | new sheet, mounted in `App.tsx`, fed by the shortcuts of each screen (`useKeyboardShortcuts`) |
| Banner | new component next to `ReconnectBanner.tsx`, service worker in `prompt` mode (`vite.config.ts`, today `autoUpdate`) |
| Catalogue | `DecksPage.tsx`, `DeckDetailPage.tsx`, `DeckTables.tsx` (mirror state) |
| Fixes | `index.css` (`.underline-field`, `.btn-ghost`, `.chip-action--text`) |
