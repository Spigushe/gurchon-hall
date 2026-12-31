# TopBar

The desktop top bar (≥ 1024px), 56px, sticky, on `color-bg` with a rule below: brand, five tabs underlined with accent, then the actions (sync alert, global field, account).

The active tab turns `color-text` with a 2px inner accent underline; the others are in `color-neutral-400`. `.account-menu` shows the name (500, `color-text`) and “Sign out”; in Lot 12, the name becomes the link to `#/compte`.

The preview forces `display: block` (the bar is hidden below 1024px) and omits the global field.

Source: `frontend/src/App.tsx`, `index.css` (`.topbar*`, `.account-menu`).
