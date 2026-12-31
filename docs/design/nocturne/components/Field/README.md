# Field

Underlined fields: a `color-divider` rule below, which turns `color-accent` on focus, 44px high, 15px text.

`.field` stacks a `label` (12px, `color-neutral-400`) and an `.underline-field`. `.search-field` adds a Phosphor icon that takes the accent on focus. `textarea.underline-field` is framed on `color-surface`. In a desktop panel, fields become 40px boxes on `color-bg`, bordered, `radius-md`.

The consumer provides the label (always visible, never replaced by the placeholder) and the error message as `.error-text` under the field.

**Defect found in the code.** `.underline-field` only sets `border-bottom` and nothing resets the `input` border: in the application, the browser adds its inset border at the top, left and right (screenshot `docs/qa-baselines/lot9-mobile-390x844/02-nouveau-deck.png`). This system shows the intent of the handoff, a simple underline, through a rule added at the end of `bundle.css` and marked as such. The fix on the application side takes one line (`border: 0;` before `border-bottom`), to be taken in the Lot 12 debts.

Source: `frontend/src/index.css` (`.field`, `.underline-field`, `.search-field`).
