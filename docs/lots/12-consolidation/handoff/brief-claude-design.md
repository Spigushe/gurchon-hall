# Claude Design brief: Lot 12, consolidation

> Filed here on 2026-11-29. The `.dc.html` prototypes, the screenshots (`screenshots/`) and the design system (`nocturne/`) it cites are in [`docs/design/`](../../../design/README.md).

To be passed to Claude Design with the `docs/design/` folder: the
`nocturne/` tokens, the prototypes of Lots 5 to 8, of the Search lot and of
the Deck display lot, and the screenshots in `screenshots/`. According to decision
P9 of the plan `docs/lots/12-consolidation/plan.md`, the Lot 12 screens wait for
this handoff before being implemented.

## The product, in two sentences

Gurchon Hall is a personal PWA to track one's practice of *Vampire: The
Eternal Struggle*: collection, decks, games and tournaments. It has been online
since v1.0.0, works offline and synchronises when the network comes back.

## What is expected

The same kind of deliverable as for Lots 7 and 8 is expected:

- a **mobile** section (390 × 844, direction “1b”) and a **desktop** section
  (1440 × 900, direction “3a”, above 1024 px), in the
  Nocturne design system, with no new token unless necessary;
- one `.dc.html` prototype per layout (`Gurchon Hall Compte.dc.html`,
  `Gurchon Hall Compte Bureau.dc.html`). The banner, the legend and the catalogue
  state may be pages added to these prototypes or to the existing
  prototypes;
- screenshots that follow on from the existing ones: on mobile from
  `1b-59-…`, on desktop from `d35-…`;
- a handoff text, `LOT12.md`, which describes each screen, its states and its
  French copy, on the model of `LOT7.md` and `LOT8.md`.

The existing constraints apply: dark-only application,
Inter font, Phosphor icons, copy in French. Reuse the components in
place: `Sheet`, `.row` lines, `Pill`, text buttons and
`chip-action`, `sync-alert` alert (the one of the “Sign in again”
banner), `Kbd` keys.

This lot adds **no game feature**. It gives the account what
it lacks in production and prepares application updates. The
screens must remain restrained: they are screens one rarely opens, but
which must be clear on the day they are needed, typically after having
lost a phone.

## Moments of use

**“I lost my phone”**, from the computer: find the phone's session
among two or three, close it, and if need be change the
password. This gesture must be found without searching.

**“A new version is out”**, on the phone, sometimes at the club
with games entered offline waiting for the network. The application no
longer updates itself: it offers to, and it waits until the
pending entries are sent before doing it.

**“I want to keep a copy of my data”**: a JSON file downloaded
from the Account screen.

**On desktop, at the keyboard**: the application has had shortcuts since Lot 5bis,
but nothing lists them. `?` must show them.

## Vocabulary and rules to know

- **Session**: a sign-in on a device. It expires after **14 days
  without use** and, at the latest, **90 days after sign-in**. As long
  as the device is used, it extends itself. At the end of the 90 days,
  the password is typed again.
- **Device**: a label derived from the browser, for example “Chrome on
  Android” or “Firefox on Windows”. It helps to recognise a session, but
  proves nothing. A session opened before this version is shown as
  “Unknown device”.
- **This device**: the current session. It is not closed from the list:
  closing it amounts to signing out, which empties the local data and goes
  through the “Sign out” button, with the warning that already exists.
- **Closing a session**: the device concerned is signed out at its next
  request. Its pending entries are not lost: it shows the banner
  “Sign in again to resume sending” and sends them after
  reconnecting.
- **Changing the password**: the current password must be typed. The
  change closes all the **other** sessions and keeps this one. The
  rules are those of registration: 12 to 128 characters, with a
  lowercase letter, an uppercase letter, a digit and a symbol.
- **Pending / refused entries**: the synchronisation queue
  (Synchronisation screen). “Pending”: not yet sent. “Refused”: the
  server refused it, and it waits to be corrected or discarded.
- **Offline**: account actions need the network (changing the
  password, listing or closing sessions, exporting). Offline, they are
  disabled and the reason is stated, like “Sign out unavailable
  offline” today.

## Screens

### 1. Account (new screen, `#/compte`)

Today, the top bar shows the account name and “Sign out”
(`AccountMenu`, at both widths). The name becomes the entry to the
Account screen. The menu keeps sign out and gains, on desktop only, a
“Shortcuts” link (screen 3). On mobile, the screen opens from the top bar,
not from a sixth tab.

Content, from top to bottom:

- **Header**: username, e-mail address, role if it is
  “Administrator” (nothing for an ordinary account).
- **Password**: a “Change password” row that opens a
  sheet with three fields (current, new, confirmation), the rules
  displayed under the new one and ticked as you type, and
  “Save”. Messages: “Current password incorrect.”; new
  password not compliant; different confirmation; too many attempts (“Try again
  in N seconds”); success: “Password changed. Your other devices
  will have to sign in again.”
- **Open sessions**: one row per session, with the device
  label, “Signed in on 3 November”, “Used today” or
  “Used 5 days ago”, and “Expires on 17 November” as secondary
  text. The current session comes first, marked “This device”,
  without a button. Each other row has “Close”, without confirmation or with a
  light confirmation (to be proposed). At the foot: “Close all other
  sessions”, with confirmation (“2 devices will be signed out”). The list
  can only be read online: offline, a message replaces it.
- **My data**: “Export my data” downloads a JSON file
  (`gurchon-hall-<nom>-<date>.json`). The text says what it contains:
  collection, decks (deleted ones included), played versions, games, tournaments,
  players, venues. If entries are still waiting to be sent, it warns
  that they are not in the file (“3 entries not yet synchronised
  will not be in it”).
- **Sign out**: the same button and the same warnings as in the
  menu (non-empty queue: “N pending or refused operations will be
  lost”, “Sign out anyway” / “Stay signed in”; offline:
  disabled).
- **Footer**: “Application 1.1.0 · Server 1.1.0”, in small type. If the two
  differ, the gap shows without alarming: that is the normal case for
  a few minutes after a server update.

On desktop, the screen may hold in one centred column, or in two columns
(account and password on the left, sessions and data on the right): to be proposed.

### 2. “New version” banner (in the shell)

It is displayed above the content, on the pattern of the “Sign in again”
banner (`sync-alert`), at both widths. Three states:

- **Empty queue**: “A new version is available.” with “Update”
  (reloads the application) and “Later” (hides the banner until the
  next start).
- **Pending entries**: “New version ready. It will be installed once
  your 3 entries are synchronised.” No “Update” button, a link
  to Synchronisation and “Later”. Offline, add that sending
  will resume when the network comes back. When the queue empties, the banner switches
  by itself to the “Empty queue” state.
- **Refused entries, nothing pending**: like “Empty queue”, with one more
  line: “2 refused entries remain to be settled; they will be kept.”
  They do not block the update.

If it is displayed at the same time as the reconnect banner, the
reconnect one comes first.

### 3. Shortcut legend (desktop only)

`?`, or the “Shortcuts” link of the account menu, opens a sheet that
lists first the shortcuts of **the current screen**, then the global
shortcuts. It closes with `Esc`. Nothing on mobile: a phone has no
keyboard (Lot 5c decision).

Existing shortcuts, to fill the mock-up:

- global: `G A` Workshop (Atelier), `G C` Collection, `G D` Decks, `G P` Games,
  `G S` Synchronisation; `/` search (top bar field, or field of
  the screen that has one); `?` this legend;
- sheets: `Esc` close, `Ctrl+Enter` (`⌘+Enter` on Mac) confirm;
- Decks: `N` new deck, `Enter` open the selected deck; in a
  deck: `R` recalculate legality; picker: `/` search, `↑` `↓` navigate,
  `+` `−` copies, `Esc` change card;
- Games: `N` new game; game detail: `E` edit, `T` the
  table; Tournaments: `N` new tournament; detail: `R` add a round,
  `F` the final;
- Search: `F` the filters, `↑` `↓` browse, `Enter` the card sheet, `N`
  add the card;
- Workshop: `Enter` new game.

Keys are displayed with the `Kbd` component of the top bar.

### 4. Catalogue being loaded

Just after a device's first sign-in, the catalogue (about
4200 cards) takes a few seconds to be written. Meanwhile, the deck
list shows “0 / 0” and the preview “Outside local catalogue”, which
is worrying. A “Catalogue loading” state is needed: on each
row of the deck list, in place of the counts, and in the preview or the
detail of a deck, in place of the tables. It must be discreet, without blocking
the screen, and disappear by itself.

## Demonstration data

To be reused as is so that the screenshots can be compared.

- Account: **lea-v**, `lea@example.org`, ordinary account.
- Sessions, as of 18 November:
  - Chrome on Android, this device, signed in on 2 November, used
    today, expires on 2 December;
  - Firefox on Windows, signed in on 20 September, used 3 days ago,
    expires on 29 November;
  - Safari on iPhone, signed in on 28 October, used 12 days ago,
    expires on 20 November;
  - Unknown device, signed in on 10 November, not seen since, expires on
    24 November.
- Queue: 3 pending entries for the “pending” state, 2 refused for
  the “refused” state.
- Versions: application 1.1.0, server 1.1.0; for the gap state,
  application 1.0.0 and server 1.1.0.
- Decks for the catalogue state: **Banu Princes** and **Toreador Mass
  Vote**, as in Lot 8.

## States to draw

- Account offline: sessions unavailable, password and export
  disabled with the reason.
- A single session (no “Close all others”).
- Password sheet: empty, while typing with the rules ticked,
  “current one incorrect” error, too many attempts, success.
- Session closed: the row disappears, with brief feedback.
- Export in progress, then done; warning about unsynchronised entries.
- Banner: the three states, offline, and stacked under the reconnect
  banner.
- Legend: on Decks, on Search, on a screen without shortcuts of its own (the
  global ones only).
- Catalogue being loaded: deck list and desktop preview, mobile
  detail.

## Requested fixes

Two defects noted in `frontend/src/index.css` when the
“Nocturne — Gurchon Hall” design system was extracted (2026-11-18). They require no new
screen: the mock-ups of the lot draw them **in their intended state**, and
the `LOT12.md` handoff takes them up in a “Fixes” section for the
implementation.

1. Underlined fields keep the browser's border.
   `.underline-field` only sets `border-bottom`, and nothing resets the
   border of the `input` elements: the browser keeps its inset border at the top, left
   and right. Observed on a screenshot of the application
   (`docs/qa-baselines/lot9-mobile-390x844/02-nouveau-deck.png`, “Deck name”
   field). The mobile handoff wants a simple underline. Expected fix:
   `border: 0` before `border-bottom` on `.underline-field`, without touching the
   rules of the desktop panel (`.sheet .underline-field`), which frame the field
   deliberately. The Lot 12 sheets (password) depend on it.
2. Text buttons placed on a `<button>` keep the browser's background and
   border. `.btn-ghost` and `.chip-action--text` reset neither
   `background` nor `border`. On an `<a>`, the most common use, nothing
   shows; on a `<button>`, the browser keeps its light background and its border.
   Concerned: “Sign in again →” of the reconnect banner
   (`ReconnectBanner`), the button of `BilanFilters`, “Discard” on the
   Synchronisation screen (`RejectedOperations`). Read from the CSS, **not seen
   on a screenshot**: to be confirmed on screen before fixing. Expected
   fix: `background: transparent; border: 0` on these two classes. The
   actions of the “new version” banner (“Update”, “Later”)
   will be `.btn-ghost` on `<button>` elements and depend on it.

The design system already shows both fixes, through two rules flagged
at the end of `components/bundle.css`.

## Outside the brief

Password reset by e-mail, account deletion,
change of address or name, import of an export, two-factor authentication,
“Stay signed in” checkbox, IP address or location of sessions, usage
statistics, light mode, anything touching the collection, the decks and the
games.
