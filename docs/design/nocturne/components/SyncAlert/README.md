# SyncAlert

Information banner with an accent left rule: reconnection required, adoption of an old database, and in Lot 12 the new version.

A `.sync-alert` contains a `.sync-alert__title` (15px, 500, `color-accent-200`), possibly a `.hint` line, then `.btn-ghost`. It carries `role="alert"`. No background, no alert icon: the rule is enough. Combined with `.floating-banner`, it floats at the bottom of the screen on `color-surface`.

On a `<button>`, `.btn-ghost` keeps in the application the browser's background and border (nothing resets them); `bundle.css` fixes it with a marked rule. Elsewhere, the action link is often an `<a>` (`HomePage`), which does not have this defect.

The first example reproduces `ReconnectBanner` identically; the second is the copy of the Lot 12 brief, composed with the same classes.

Source: `frontend/src/index.css` (`.sync-alert`), `features/auth/ReconnectBanner.tsx`.
