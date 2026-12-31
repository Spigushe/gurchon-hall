# Button

The actions of a screen or a sheet: the primary is an accent outline, never a fill.

- `.btn.btn-primary`: the action that validates (“Save”, “Update”). Only one per block.
- `.btn.btn-secondary`: `color-divider` border, `color-text` text (“Cancel”, “Export my data”).
- `.btn-ghost`: `color-accent-300` text, without border or minimum height; actions in a `.sync-alert`.
- `.btn-text`: 13px in `color-accent-300`, underlined on hover; discreet actions (“Sign out”, “Change”).

Minimum height 44px for `.btn`. Hover `hover-accent` or `hover-neutral`, disabled at 0.45. The consumer provides the label (infinitive verb) and, on desktop, the `.kbd` “⌘↵” of a sheet's primary action.

Source: `frontend/src/index.css` (`.btn`, `.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-text`).
