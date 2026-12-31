# Claude Design brief: Search lot, searching the catalogue

> Filed here on 2026-11-29. The `.dc.html` prototypes, the captures (`screenshots/`) and the design system (`nocturne/`) it cites are in [`docs/design/`](../../../design/README.md).

To be sent to Claude Design with the `docs/design/` folder (`nocturne/`
tokens, mobile and desktop `.dc.html` prototypes, `screenshots/` captures,
`MOBILE.md`, `DESKTOP.md` and `LOT7.md` handoffs). Step D0 of the plan
`docs/lots/07b-chercher/plan.md`, decision P6: a short handoff, limited to the
Search screen. The filters, the card view and the add sheet wait for this handoff
before being implemented (steps D1c and D2).

## The product, in two sentences

Gurchon Hall is a personal PWA to track one's play of *Vampire: The
Eternal Struggle*: card collection, decks, games and tournaments. It
works offline and synchronises when the network is back.

## What is expected

The same kind of deliverable as for Lot 7, but shorter:

- a **mobile** section (390 × 844, direction “1b”) and a **desktop**
  section (1440 × 900, direction “3a”, above 1024 px), in the
  Nocturne design system, with no new token unless necessary;
- one `.dc.html` prototype per layout (`Gurchon Hall Chercher.dc.html`,
  `Gurchon Hall Chercher Bureau.dc.html`), and `TopBar.dc.html` updated for
  the global field;
- captures continuing the existing series: `1b-26-…` and following for
  mobile, `d17…` and following for desktop;
- a `CHERCHER.md` handoff text that describes each screen, its states and its
  French copy.

Constraints carried over from what exists: dark-only application, Inter
font, Phosphor icons, copy in French, existing components reused as much as
possible (`Sheet`, `Stepper`, `OptionalStepper`, `Switch`, `Pill`,
`LanguageChips`, `CardImage`, `Kbd`, the “Parties |
Tournois” segmented selector of Lot 7, the Collection rows, the desktop table, the
master/detail layout of Decks, the `AddDeckCardForm` picker).

## What already exists

A first version of the page is in place (step D1b): Search tab
active in the mobile tab bar, `#/chercher` route, a field, a list of
results (name, category, clan, capacity, copies in collection), the
“catalogue absent” and “no result” states. On desktop, the page can
still only be opened by its address. It is a functional skeleton, not a
design: everything in it is to be redone.

## The moment of use

Two situations, both to be looked after.

On the sofa, on the phone: I am building a Banu Haqim deck and I am looking
for the library cards playable with Quietus and Obfuscate, without exceeding
two blood. I combine three or four filters, I browse a hundred or so
results with my thumb, I open a card view, I add it to the deck.

At the club, between two rounds, with no network: an opponent has just played a
card I do not know. I type three letters of its name, in French or
in English, and I read the text. The image, however, needs the network.

## Navigation

- Mobile: the **Search** tab, already present in the tab bar, to the right of
  Games.
- Desktop: **no sixth tab**. The global search field of the top
  bar comes back (hidden since Lot 5c), labelled “Search for a card
  (catalogue)”, 280 × 34 as in `DESKTOP.md`, with the kbd `/`. Submitting
  opens Search with the text entered; on Search, it writes into the page's
  field. `/` focuses it from every screen except the deckbuilder, where `/` stays
  with the picker.
- From the detail of a non-archived deck, a link “Search for a card for this
  deck” opens Search with this deck as target and the status filter on
  “not in this deck”. A place is needed for this link, and a way to
  show the targeted deck on Search (and to remove it).

## Screens

### 1. Results

At the top, the main field, which searches the name (French and
Spanish names included) and the English text of the cards, ignoring
accents and case. Then category chips “All | Crypt |
Library”, a “Filters” button with the number of active filters, the
result counter and the sort.

A result row, to be designed for both categories:

- crypt: name (with group and *Adv* to distinguish “Theo Bell (G2)” from
  “Theo Bell (G2, Adv)”), clan, sect, capacity, disciplines (inferior in
  lowercase, superior in uppercase, or icons);
- library: name, type(s), cost in blood or pool, clan or discipline
  requirement;
- in both cases: “3 in collection” where applicable, “in this deck” if
  a deck is targeted, and a legality mention when the card is banned or
  not yet legal (nothing when it is legal).

The image thumbnail is an open question: it only exists online
(4149 images, none is cached). Say whether the row carries one, and
what it shows offline.

The default sort is by name. When the main field matches both
by name and by text, cards found by their name come first:
“bleed” finds a few cards by name and hundreds by text.
The counter may distinguish the two groups (“4 by name · 312 by
text”), and a visual separation between them is welcome. Secondary
sorts: capacity and group for the crypt, cost for the library;
a chosen sort removes the grouping.

Results are displayed in batches (several hundred possible, 4149
at most): design the end of a batch and what loads the next one.

Desktop: filters in a column on the left, results in the centre as a sortable table,
card view on the right.

### 2. Filters

This is the dense part of the brief. The filters take up the core of those of VDB
(vdb.im). Between different filters, everything combines with AND. Several filters
have a **mode button** with two, three or four values (OR, AND, NOT,
ONLY): a single pattern is needed, compact and readable by thumb for this
button.

Common:

| Filter | Form | Modes |
| --- | --- | --- |
| Text | addable rows; each has a field (name and text, name only, text only) and a mode | AND, NOT |
| Set | multiple choice among 51 sets | OR |
| Legality | legal, banned, not yet legal, as of today's date | |
| Owned | owned, not owned, either | |
| Deck | a deck to choose, then in this deck, not in this deck, either | |

Crypt:

| Filter | Form | Modes |
| --- | --- | --- |
| Disciplines | discipline grid with three states per tap: nothing, inferior, superior | AND between disciplines |
| “OR” pairs | groups of exactly two disciplines, each at its level | OR within the group, AND between groups |
| Virtues | seven virtues of the *imbued*, same grid | AND |
| Clan | multiple choice (clans, *imbued* creeds, four paths) | OR, AND, NOT |
| Sect | Camarilla, Sabbat, Laibon, Independent, Anarch, Imbued | OR, NOT |
| Group | 1 to 7, multiple choice | OR |
| Capacity | `≤`, `=` or `≥` rows followed by a value from 1 to 11 | OR, NOT |
| Title | thirteen titles (Primogen, Prince, Justicar, Inner Circle, Baron, 1 vote, 2 votes, Bishop, Archbishop, Priscus, Cardinal, Regent, Magaji), plus “Untitled” | OR |
| Votes | either, none, 1+, 2+, 3+, 4+ | |

Library:

| Filter | Form | Modes |
| --- | --- | --- |
| Type | multiple choice (13 types, plus “Reflex”) | OR, AND, NOT |
| Disciplines | discipline rows, plus a “not required” value | OR, AND, NOT, ONLY |
| Required clan | multiple choice, plus “not required” | OR, NOT |
| Required sect | the six sects, plus “not required” | OR, NOT |
| Required title | any title, untitled, or a specific title | OR, NOT |
| Blood cost | a `≤`, `=`, `≥` row and a value from 0 to 4 | |
| Pool cost | a `≤`, `=`, `≥` row and a value from 0 to 6 | |

The ONLY mode of library disciplines reads “playable with only
the ticked disciplines”: it is the question of someone building a
library for their crypt. It deserves a help sentence under the button.
Three other help sentences are to be placed: capacity covers the life of the
*imbued*; legality is read as of today's date (UTC); a short word searched
in the text also finds the discipline icons (“pre” finds all the
cards with a Presence icon).

Mobile: a filter sheet, opened by the “Filters” button. It will be
long. We expect a proposed organisation (collapsible sections,
Common / Crypt / Library tabs, or other), the place of “Reset” and
of “Show N results”, and a reminder of the active filters on the results
screen (chips removed with one tap, for example). The crypt and library
filters only make sense with the corresponding category: say
what becomes of them under “All”.

Desktop: the same thing in a column on the left, always visible. `F` focuses the
column.

### 3. Card view

Mobile: a sheet opened by a tap on a row. Desktop: the right-hand
column. Content, in an order to be proposed:

- the image, online only, with a fallback offline or when there is no
  image (676 printings have none);
- the name, and for the crypt group, capacity, clan, sect, title, disciplines;
  for the library type, cost, clan, path and discipline requirements,
  sect and title requirements;
- the card text, which contains discipline icons (`[pot]`, `[POT]`)
  and sometimes `[MERGED]` for an *advanced*;
- legality (banned on…, legal from…);
- the printings: sets in which the card was printed;
- my copies by language and set, and the decks that play it;
- the “Add…” action, which opens the add sheet.

The flavour text and the artist are available if the card view has room.

### 4. Add sheet

A segmented control with three exclusive choices: **Deck**, **Collection**,
**Both**. Nothing waits for the network: the addition goes into the queue and is
synchronised later, as everywhere in the application.

| Choice | Fields | Effect |
| --- | --- | --- |
| Deck | deck (preselected if targeted; an archived deck is not offered), language, set, copies, of which owned | like the deckbuilder picker: owned copies are taken from the available stock, the rest is a proxy if the deck allows it |
| Collection | language, set, quantity | added to the copies already owned |
| Both | deck, language, set, quantity | a declared purchase: the copies enter the collection and the deck; if the deck already plays the card as a proxy, they replace proxies first |

For “Both”, the screen states before sending what is going to happen
(“2 copies replace 2 proxies”). Confirmation after the
addition is also needed, without closing Search, and a local error message (proxy not
allowed by the deck, impossible quantity). Desktop: `N` opens the sheet.

On a phone, the open keyboard covers half the screen: where is
“Add” when entering a quantity?

### 5. Mobile picker image

The mobile deckbuilder picker (`1b-05-ajouter-picker.png`) gains the image of
the chosen card, online only. What size, and where? On desktop, the
picker already has its image (112 × 156) and the Collection hover preview
exists (180 × 251).

## States to design

- catalogue absent (first launch offline): field disabled, the
  existing catalogue panel (`CatalogPanel`);
- catalogue to update: the names are there but not yet the texts and
  details; the field then only searches the name, and the screen must
  say so. An update starts on its own once online; otherwise a
  button;
- loading, no result (with a way to remove the filters), offline
  (existing banner or pill, image unavailable in the card view);
- targeted deck not found: the link is ignored without a message, no need for
  a design.

## Desktop shortcuts

`/` focuses the field, `F` the filter column, `↑` `↓` browse the
results, `↵` opens the card view, `N` opens the add sheet. The `A`,
`C`, `D`, `P` and `S` keys are taken by navigation and are not used here.

## Outside the brief

Deck statistics, decklist suggestion, multiple inventories and
binders (Inventories lot), import from VDB, search in translated
texts, regular expressions, VDB filters left aside (traits,
artist, precon, “or newer” set options), shortcut legend
`?`, light mode.
