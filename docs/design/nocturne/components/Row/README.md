# Row

List row separated by a `color-divider` rule, 16px of vertical padding, no background.

- `.row`: vertical block, `.row__name` (17px, 500) then `.row__meta` (12px, `color-neutral-500`).
- `.row--interactive`: text on the left, control on the right (`.chip-action`, `.legality-tag`, `Stepper`).
- `.row__link`: the whole row clickable, `.row__arrow` arrow in accent.
- `.row__pending`: “pending” mention in `color-accent-300`.

Rows go in a `ul.list`. The consumer provides the name, the meta (items separated by “·”) and at most one control.

Source: `frontend/src/index.css` (`.list`, `.row*`).
