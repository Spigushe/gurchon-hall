# States

Loading and empty state.

- Loading: `.loading-state` with `.skeleton` (`color-neutral-900` background, `radius-sm`) that pulse in 1.4s, as rows (`.skeleton-row`) or as title + meta groups; `.loading-caption` caption (13px, `color-neutral-500`). Signalled by `aria-busy`, never by `role="status"` (the shell keeps only one).
- Empty: `.empty-state` with `.empty-state__title` (24px), `.empty-state__body` (14px, `color-neutral-400`) and actions as `.btn--pill`.

The first example composes the Lot 12 “Catalogue loading” state with the existing classes.

Source: `frontend/src/components/Loading.tsx`, `index.css` (`.loading-state`, `.skeleton*`, `.empty-state*`).
