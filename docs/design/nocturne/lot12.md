# Lot 12

What the Lot 12 brief asks for, screen by screen, and the pieces of this system that
already answer it. The brief is authoritative for the copy and the states
(`docs/lots/12-consolidation/handoff/brief-claude-design.md`); this page draws nothing,
it avoids inventing a class or a token when what exists is enough.

## Account (`#/compte`)

- **Entry**: the name in `.account-menu__name`, in the top bar, becomes a link.
  “Sign out” stays a `.btn-text` next to it. On desktop only, a second
  `.btn-text` “Shortcuts”.
- **Header**: `.page-title` for the user name, `.page-meta` for the address,
  a `.legality-tag--legal` “Administrator” where applicable (tinted badge, not a
  new colour).
- **Password**: a `.row--interactive` “Change password” with
  `.row__arrow`, which opens a `Sheet`. Three `.field` + `.underline-field`, the
  rules as a list under the new password (`hint` text, ticked in
  `color-accent-300`), footer `.sheet__footer` (Cancel / Save `⌘↵`). Messages
  in `.error-text`; success in `.feedback-text`.
- **Open sessions**: one `.row` per session, `.row__name` for the device,
  `.row__meta` for “Signed in on… · Used…” and “Expires on…”. The current
  session carries “This device” as `.legality-tag--unknown` and no button; the
  others a `.chip-action--neutral` “Close”. The light confirmation follows the pattern
  of signing out: `.confirm-row` with `.hint`, then
  `.chip-action--accent` and `.chip-action--neutral`. In the footer, a `.btn-text`
  “Close all other sessions”.
- **My data**: `.btn-secondary` “Export my data”, `hint` text above;
  the warning about unsynced entries as `.hint`, or as `.sync-alert` if it
  must be seen.
- **Sign out**: the same `AccountMenu`, same warnings.
- **Footer**: “Application 1.1.0 · Server 1.1.0” in `meta` style,
  `color-neutral-500`. A version gap stays in this colour: no alert.
- **Offline**: controls at 0.45 opacity and the reason as `.hint`, on the model
  of “Sign out unavailable offline”.
- **Desktop**: the 1200px `.page` column; a centred column or two columns
  remain to be proposed. Sheets become the 460px side panel.

## "New version" banner

A `.sync-alert` under the shell, like `ReconnectBanner`: title as
`.sync-alert__title`, actions as `.btn-ghost` (“Update”, “Later”,
“Sync →”). The line about refused entries is a `.hint` in the same
block. Two banners displayed: the reconnection one first, then this one, stacked
with the page gap (26px on mobile).

## Shortcut legend (desktop)

A `Sheet` (hence the side panel): header with `.kicker` “Shortcuts” and the
`.kbd` “Esc”, then two lists, the current screen and the global ones, one
`.sync-pending-row` or one `.facts__row` per shortcut: the description on the left, the
keys as `.kbd` on the right (“G A”, “⌘↵”).

## Catalogue loading

In place of the “0 / 0” counts of a deck row: `.loading-caption` (13px,
`color-neutral-500`) “Catalogue loading”. In place of the tables
of a preview or a detail: `.loading-state` with a few `.skeleton-row` and the
same caption. The skeleton pulses and respects `prefers-reduced-motion`; nothing
blocks the screen.

## Requested corrections

The brief carries a section "Corrections demandées" for two defects of the code, which the mock-ups draw in their wanted state:

- `.underline-field` fields keep the browser's inset border on three sides (observed on a screenshot); the password sheet depends on it;
- `.btn-ghost` and `.chip-action--text` set on a `<button>` keep the browser's background and border (found by reading the CSS, to be confirmed on screen); the actions of the "new version" banner depend on it.

This system already shows both corrections (rules marked at the end of `components/bundle.css`).

## If a token is really missing

The brief allows a new token "out of necessity". The two cases where the temptation
will come, and the answer from what exists:

- a "danger" state for closing sessions: it does not exist, the accent and the text
  are enough (see Colour);
- a success green for “Password changed”: no either, `.feedback-text` in
  `color-accent-200`.
