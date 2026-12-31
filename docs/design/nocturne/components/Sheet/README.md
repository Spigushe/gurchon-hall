# Sheet

The sheet: full screen on `color-bg` on mobile, 460px side panel on `color-surface` on desktop (≥ 1024px), always `role="dialog"` and `aria-modal`.

`SheetHeader` header: optional `.kicker`, `.sheet__title` (26px, 24px on desktop), `.sheet__close` close button (Phosphor `XIcon`, 20px); on desktop, the `.kbd` “Esc” shows next to it. `SheetFooter` footer: `.btn-secondary` “Cancel” then `.btn-primary` with the `.kbd` “⌘↵”. `pushed` variant on mobile: the tab bar stays accessible.

Behaviours provided by the component: focus trapped and returned to the trigger, Esc closes, `⌘↵` / `Ctrl+↵` validates, background inert and faded to 35 % on desktop, animated entrance (16px upwards, 24px from the right on desktop). The consumer provides the title, its id and its ref, `onClose` and possibly `onPrimaryAction`.

The preview shows the two layouts side by side, at reduced scale.

Source: `frontend/src/components/Sheet.tsx`, `index.css` (`.sheet*`).
