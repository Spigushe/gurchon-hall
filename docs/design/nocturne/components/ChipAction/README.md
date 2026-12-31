# ChipAction

Short action as a 40px pill, mostly for a two-step inline confirmation.

- `--accent`: the outcome that acts (“Sign out anyway”).
- `--neutral`: the outcome that cancels (“Stay signed in”), or a row action (“Close” a session).
- `--text`: plain link in `color-accent-300`.

In `.confirm-row`, a `.hint` states the consequence, then come the two pills. It is the pattern of `AccountMenu` for signing out with a non-empty queue, to be reused to close a session.

Source: `frontend/src/index.css` (`.chip-action`, `.confirm-row`); used in `features/auth/AccountMenu.tsx`.
