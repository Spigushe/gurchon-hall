---
name: react-feature
description: Pattern of a React/TypeScript feature: component, state, form, consumption of the typed API client and offline compatibility. Use to build screens (collection, decks, games, tournaments) and entry components.
---

# React feature

## Organisation
One directory per feature (`src/features/<feature>/`: `auth`, `catalog`, `decks`,
`home`, `stock`, `sync`): components, hooks, local types. Shared components
in `src/components/`. Interface text in five languages through `frontend/src/i18n`
(English is the reference and default).

## Routes
Hand-written hash router (`src/app/routes.ts`, `/#/...`), pages loaded on
demand. A client route **never** takes the name of an API resource
(`/decks`, `/stock`…): it would no longer open offline on reload. A one-off
intent goes through the route's query (`#/decks?action=nouveau`).

## Data
- API types: **only those of the generated TS client** (`contrat-openapi`
  skill). Do not rewrite them.
- **Reads**: from the local mirrors through the hooks of the offline layer,
  which refresh when online. Only reads computed on demand
  (deck legality) remain online calls, with an "unavailable
  offline" state.
- **Offline-compatible writes**: `useVtesOffline().actions` (layer of the
  `pwa-offline` skill), never a blocking API call in the entry path.

## Layout
Nocturne design system (`docs/design/`), dark app only,
`@phosphor-icons/react` icons. Two layouts: mobile (< 1024 px, `MOBILE.md` is
authoritative) and desktop (≥ 1024 px, `DESKTOP.md` only describes what changes). A new
screen ships both.

## Form
- Controlled components, validation on the UI side for comfort, the
  **authoritative** validation stays on the back end side (VtES rules).
- Explicit states: loading, success, error, offline (queued).

## Test
One test per component/feature (`tests-frontend` skill): rendering, interaction,
offline behaviour if relevant. The existing `data-testid` serve as a
non-regression marker for the e2e tests: do not remove any without reason.
`Loading` signals loading through `aria-busy`, never through `role="status"`
(the shell keeps only one, on which the e2e tests rely).

## Do not
Write the service worker / the IndexedDB logic / the sync (→ pwa-offline);
duplicate the business rules.
