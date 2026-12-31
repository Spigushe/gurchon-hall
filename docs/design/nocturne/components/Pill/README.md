# Pill

Floating main action, full width, above the tab bar on mobile.

`.pill--floating` (50px, stretches), `.pill--round` (50px, icon only, `aria-label` mandatory), `.pill--compact` (40px, no shadow, outside the floating zone). Accent outline on `color-bg`, `shadow-md` shadow, hover `hover-accent`, pressed `pressed-accent`.

The consumer places it in `.floating-actions` and adds `.page--with-floating` to the page. Lot 12 does not need it: its screens have no permanent main action.

Source: `frontend/src/components/Pill.tsx`, `index.css` (`.pill`, `.floating-actions`).
