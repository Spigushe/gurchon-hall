# TabBar

The mobile bottom tab bar: five tabs, fixed, `tabbar-height` (84px), on `color-surface` with a rule above.

22px Phosphor icon above an 11px label, `color-neutral-500`; the current tab in accent, its icon in `fill` weight. Icons: `HouseIcon`, `StackIcon`, `CardsIcon`, `TrophyIcon`, `MagnifyingGlassIcon`. `.tabbar__badge`, an 8px accent dot, signals a pending queue. No sixth tab: the Lot 12 Account screen opens from the top bar.

The preview renders it in place (`position: static`), with the Phosphor SVGs (`@phosphor-icons/core` 2.1.1) instead of the React components.

Source: `frontend/src/App.tsx`, `index.css` (`.tabbar*`).
