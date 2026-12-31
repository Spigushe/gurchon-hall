# Nocturne — Gurchon Hall

The design system of Gurchon Hall, the tracking PWA for *Vampire: The Eternal Struggle*
(collection, decks, games, tournaments). It is Nocturne, the original system, as
the application implements it on the branch `lot12-consolidation`: the tokens and the
classes are surveyed in `frontend/src/index.css`, not reinvented. It accompanies the
Lot 12 brief (`docs/lots/12-consolidation/handoff/brief-claude-design.md`), which asks to
draw the new screens **with no new token unless necessary** and by reusing
the components in place. The section "Lot 12" says which component serves what.

## The character

A dark, calm and compact interface. A nearly neutral blue-grey background, Inter in
medium weight, 8px radii, and a single accent, a violet (`color-accent`,
#9184d9) carried as a **line** and not as a fill: a button outline, a left rule
on an alert, the underline of an active tab, a focus ring. Contrast comes
from the tonal ramps, not from saturation.

Three constraints of the project, non-negotiable:

- **Dark only.** Light mode was removed in Lot 5: a single theme, no
  `prefers-color-scheme` block.
- **Inter, in 400 and 500 only** (`@fontsource/inter`, self-hosted and
  precached by the service worker). Hierarchy is made by size and space,
  never beyond 500.
- **Phosphor icons** (`@phosphor-icons/react`), regular style, at 20px in
  bar buttons and close buttons, 16 to 18px in text.

## The copy

Everything is in French, with the players' vocabulary for the game (crypt,
library, proxy, GW, VP, Bleed, Vote) and simple sentences for the rest.

- Complete sentences, with a full stop, for messages: « Mot de passe actuel
  incorrect. », « Une nouvelle version est disponible. »
- Infinitive verbs for actions: « Enregistrer », « Fermer »,
  « Exporter mes données », « Se déconnecter ».
- A word for an unavailable state, and its reason: « Déconnexion indisponible hors
  ligne ». Nothing is ever disabled without saying why.
- Numbers written out, never a percentage (Lot 8 decision): « 3 saisies en
  attente », « 6 GW sur 14 parties ».
- Dates in full words, without the year when it goes without saying: « Connecté le
  2 novembre », « Utilisé il y a 3 jours », « Expire le 2 décembre ».
- An alternative to a risky action names both outcomes: « Se déconnecter
  quand même » / « Rester connecté ».

## Colour

A single theme, `dark`. The value is always taken from a token, never a hex
written by hand.

| Role | Token | Contrast |
| --- | --- | --- |
| Page background | `color-bg` | — |
| Raised surface (tab bar, desktop panel) | `color-surface` | — |
| Body text | `color-text` | 14.5:1 on the background |
| Secondary text (page meta, labels, help) | `color-neutral-400` | 8.8:1 |
| Tertiary text (row meta, kicker, placeholder) | `color-neutral-500` | 6.1:1, 5.3:1 on surface |
| Accent as a line, or as short text | `color-accent` | 5.5:1, 4.7:1 on surface |
| Readable accent (links, text buttons, pending) | `color-accent-300` | 11.7:1 |
| Alert text (`.sync-alert` title, errors) | `color-accent-200` | 14.3:1 |
| Rules and borders | `color-divider` | — |

Rules:

- **The accent never fills a surface.** The only tinted backgrounds are dark:
  `color-accent-800` (“Legal” badge, switch on), `color-accent-900`
  (checked chip), with text in `color-accent-100` or `-200`.
- **Storage place tints** (Lot 14): eight tokens `color-inventory-<name>` (`blue`,
  `cyan`, `green`, `yellow`, `orange`, `red`, `pink`, `brown`), which the user
  chooses to recognise a binder or a box. They are only used as a pictogram
  line, never as a fill, and state nothing: a `red` storage place is not
  an error. Contrast of at least 4.7:1 on `color-bg` and `color-surface` (`violet`,
  the accent, 5.4:1 and 4.7:1; `neutral` renders `color-neutral-300`).
- **No red "danger" state.** An error, a refusal, a destructive action
  stay in the accent ramp (`color-accent-200` or `-300`); seriousness is said by
  the text. The logo's red is not an interface colour.
- **`color-neutral-600` is not a text colour** (4.1:1 on the background).
- Hovers: `hover-neutral` on a neutral control, `hover-accent` on an accent
  control; `pressed-accent` for the pressed pill. The code writes them with
  `color-mix()` (7 %, 12 %, 22 %), these tokens are their exact value.
- Keyboard focus: `outline: 2px solid var(--color-accent); outline-offset: 2px` on
  `:focus-visible`, everywhere, never the browser's ring.
- Disabled: opacity 0.45 and `cursor: not-allowed`.

## Typography

Inter for headings and text (`--font-heading`, `--font-body`), headings in 500
with a tracking of −0.02em. Sizes are fixed, in px, not a modular
scale: see the "Titres" and "Texte" styles. Markers: 30px for a screen
title, 26px for a sheet (24px in the desktop panel), 17px for the name of a
row, 15px for text, 12 to 13px for metadata, 11px in spaced
capitals (0.16em) for the kicker. Numbers that line up (steppers, counts) are
in `font-variant-numeric: tabular-nums`.

## Space and layout

The Nocturne scale (`space-1` to `space-8`, density 0.7×) exists, but the application
most often writes its gaps in px: 4, 6, 10, 12, 14, 16, 22 and 26px. The
markers that count:

- **Mobile** (< 1024px): one column of `page-max-width` (560px), margins of
  `page-padding` (26px), 26px between the blocks of a page, 22px in a sheet. Bottom
  tab bar of `tabbar-height` (84px), five tabs; the main actions
  float above it as `.pill`.
- **Desktop** (≥ 1024px, the only breakpoint): top bar of `topbar-height`
  (56px), column of `page-max-width-desktop` (1200px), margins of 32px. A sheet
  becomes a 460px side panel on the right, on `color-surface`, and the rest of
  the application fades to 35 %.
- Touch targets at least 44px high (`.btn`, `.chip`, `.stepper__btn`,
  `.underline-field`), 40px for `.chip-action`.
- A list row (`.row`) has 16px of vertical padding and is separated from the
  previous one by a `color-divider` rule. No solid-background cards for a list.

## Shape and depth

`radius-md` (8px) by default, `radius-sm` (4px) for small badges and the
`.kbd` key, `radius-full` for everything that is a pill. Elevation, on a dark background,
is an edge plus ambient shadow: `shadow-md` for what floats (pill,
round button), `shadow-lg` for the desktop panel. No stacked shadows, no
decorative gradients. Only exception: standalone rules fade at their
ends over 48px (`.rule--faded`), a Nocturne signature.

## Motion

Transitions of 140ms `ease-out` on colour and background. A sheet rises by 16px
in 200ms on mobile, slides 24px from the right on desktop
(`cubic-bezier(0.2, 0.8, 0.2, 1)`), and settles for a 160ms fade under
`prefers-reduced-motion: reduce`. The loading skeleton pulses in 1.4s.

## Iconography

Phosphor, regular. Examples in place: `XIcon` to close a sheet,
`ArrowLeftIcon` to go back, `→` arrows as text in alert links
(« Se reconnecter → »). The game icons are not Phosphor: disciplines and
clans come from krcg's `ankha2.otf` and `vtes-clans.otf` fonts, loaded by
the application. They are not used in Lot 12 and are not reproduced here (the second
declares no licence).

## The logo

A red moon with two fangs on a nearly black background: see the Logos group. It is
an image, not a set of colours: its red and its background are not tokens and
are not reused in the interface. In the application, the brand is written as
text, “GURCHON HALL” as a kicker (`.shell-bar__brand`, `.topbar__brand-kicker`).

## Components

Component stylesheet: `components/bundle.css`, copied from `index.css`, plus two rules added at the end of the file and marked as such, which fix defects found in the code:

- the underline of `.underline-field` fields, which keep in the application the browser's inset border on three sides (observed on a screenshot, see Field);
- the background and border of `.btn-ghost` and `.chip-action--text` set on a `<button>` (`ReconnectBanner`, `BilanFilters`, “Abandon” on the Sync screen), which nothing resets (found by reading the CSS, not seen on a screenshot).

The two fixes on the application side take a few lines and belong in the Lot 12 debts. The
previews are static HTML renderings; the React components live in
`frontend/src/components/` and `frontend/src/features/`.

| Component | Classes | Role |
| --- | --- | --- |
| Button | `.btn` + `.btn-primary` / `-secondary` / `-ghost`, `.btn-text` | Actions; the primary is an accent outline |
| ChipAction | `.chip-action` + `--accent` / `--neutral` / `--text` | Short pill actions, inline confirmations |
| Pill | `.pill` + `--floating` / `--compact` / `--round` | Main action floating above the tabs |
| Row | `.row`, `.row--interactive`, `.row__name`, `.row__meta` | Ruled list row |
| SyncAlert | `.sync-alert`, `.sync-alert__title` | Banner with left rule (reconnection, new version) |
| Sheet | `.sheet`, `.sheet__header-row`, `.sheet__footer` | Full-screen sheet on mobile, side panel on desktop |
| Kbd | `.kbd` | Shortcut key |
| Field | `.field`, `.underline-field`, `.search-field` | Underlined fields |
| Seg | `.seg`, `.seg__option` | Two-option choice |
| Switch | `.switch-row`, `.switch` | Switch with label |
| Stepper | `.stepper`, `.stepper__btn` | Quantity −/+ |
| LegalityTag | `.legality-tag--legal` / `--illegal` / `--unknown` | State badge |
| Tabs | `.tabs`, `.tab-option` | Underlined tabs |
| States | `.empty-state`, `.skeleton`, `.loading-caption` | Empty and loading |
| TopBar, TabBar | `.topbar`, `.tabbar`, `.account-menu` | The shell, desktop and mobile |

## Not taken over

- The Nocturne tokens the application does not use: the `accent-2` ramp
  (machine duplicate of the accent), the presentation separator backgrounds
  (`--color-section*`), the `.card`, `.table`, `.dialog`, `.nav`, `.tag` components
  of the original Nocturne.
- The Inter font files: `node_modules` is not installed in this copy
  of the repository. The family is declared without a file, and the previews load it from
  Google Fonts.
- The React components themselves: the previews are static (same classes, same
  CSS), no JavaScript bundle was built.
- The business screens (Collection, Decks, Search, Games, Statistics) and their own
  classes: they are in the `.dc.html` prototypes and the screenshots of
  `docs/design/`, and outside the scope of Lot 12.
