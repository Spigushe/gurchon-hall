# Lot 8 handoff: analysis

> Filed here on 2026-11-29. The `.dc.html` prototypes, screenshots (`screenshots/`) and design system (`nocturne/`) it mentions are in [`docs/design/`](../../../design/README.md).

Complements `MOBILE.md` (direction 1b), `DESKTOP.md` (direction 3a) and `LOT7.md`. Same Nocturne
tokens, **no new token**, same components (`Sheet`, `BackRow`, `Pill`, chips, `.seg`,
`.row` rows, desktop table, master/detail, read-only `DeckTables`). The brief
`lot8-brief-claude-design.md` is authoritative for the rules; this document fixes the form and the copy.

Files:

- `Gurchon Hall Bilan.dc.html`: mobile, screens 1b-46 to 1b-58 (390 × 844).
- `Gurchon Hall Bilan Bureau.dc.html`: desktop, screens d25 and d27 to d34 (1440 × 900, taller for d30 and d31).
- `lot8-data.js`: demonstration data and statistics calculations (prototype only).
- Screenshots: `screenshots/1b-46-…` to `1b-58-…`, `screenshots/desktop/d25-…` and `d27-…` to `d34-…` (390 wide at scale 2 on mobile, 1440 at scale 1 on desktop).

Variants chosen: **1b** on mobile (one axis at a time), **1c** on desktop (filters in a bar,
axes in a grid). The discarded variants (anchor chips, master/detail per axis) were removed.

## Common display rules

- Never a percentage. We write “6 GW out of 14 games” («6 GW sur 14 parties») and “1.9 VP per game”
  («1,9 VP par partie»). The number
  of games stays visible behind every figure.
- **Bars.** Two 3px CSS bars (2px in desktop tables), on a
  `--color-neutral-800` track: GW over games in `--color-accent`, average VP in `--color-neutral-400`
  on a fixed scale from 0 to 5. One legend under the summary, never a value written on the bar.
- **Row order**: alphabetical, “unknown” group always last (in
  `--color-neutral-400`). Exception: by month, the most recent at the top.
- **Clan glyphs**: VTES Clans, `--color-neutral-200`, 18–22px depending on density, `title` = name.
- **Archetype**: `.tag.tag-neutral` label (11px) next to the deck name.
- **Positions**: “prey” («proie») and “predator” («prédateur») in 13px heading `--color-accent-300`; “grand
  prey” («grande proie») and “grand predator” («grand prédateur») in 12px `--color-neutral-500`.

## Mobile

### 1b-46 · Statistics (`#/bilan`), variant chosen
Games header unchanged (30px title, “Statistics · local reading” («Bilan · lecture locale»), Address book). Full-width
segmented control **Games | Tournaments | Statistics** («Parties | Tournois | Bilan»; pattern `.seg`, 42px). Filter line:
text summary “Last 12 months · All types · All decks” («12 derniers mois · Tous types · Tous les decks») + “Filters” («Filtres»)
(`ph-funnel-simple`), which opens 1b-47. Summary with an accent rule: “6 GW out of 14 games”
(22px heading), “26.5 VP, 1.9 VP per game”, “2 tournaments played · 1 final reached” («2 tournois joués · 1 finale atteinte»).
Scrollable underlined tabs: **Deck · Venue · Month · Position · Opponents** («Deck · Lieu · Mois · Position · Adversaires»). A single axis
shown.

Axis row (`padding:14px 0`, top rule): glyph, name 16px heading, archetype, on the right
“2.3” 16px + “VP / game” («VP / partie») 11px; 12px sub-line “5 GW out of 9 games · 20.5 VP”;
then the two bars side by side.

- **Deck**: the row expands (`ph-caret-down`) into versions, 28px indent, dotted rule:
  “v2 · since 10 October” («v2 · depuis le 10 octobre»), “3 GW out of 5 games · 14 VP · 2.8 VP / game”, link
  “View list” («Voir la liste», 1b-52). A pending game forms its own line “list frozen at
  synchronisation” («liste figée à la synchronisation») with `ph-clock-countdown`.
- **Position**: segmented “My prey | My predator” («Ma proie | Mon prédateur»), then “Group by Archetype | Clan” («Regrouper par Archétype | Clan»)
  (underlined tabs). Footer: “2 games without a seat are not counted here.” («2 parties sans siège ne sont pas comptées ici.») Below, a
  collapsed row “Further round the table · Grand prey, grand predator” («Plus loin à la table · Grande proie, grand prédateur»); expanded, left rule
  `--color-divider`, more discreet tabs (`--color-neutral-200`), 44px rows in 14px and
  without a bar, footer “1 three-player game: games with three players or fewer have no
  grand position.” («1 partie à trois joueurs : les parties à trois joueurs ou moins n'ont pas de grande position.») It reads as a complement.
- **Opponents**: subtitle “My results at the tables where they were” («Mes résultats aux tables où il était»). “Unnamed player” («Joueur non nommé»)
  does not appear there.

### 1b-47 · Filters (sheet)
Kicker “Statistics”, title “Filters”. Period: chips “This year”, “Last 12 months”
(default), “All” («Cette année», «12 derniers mois», «Tout»), then From / To («De / À») as underlined fields. Game type: multiple chips
“Casual”, “Preliminary”, “Final” («Amicale», «Préliminaire», «Finale»), help “Choose several; none ticked: all
types.” («Plusieurs au choix ; aucun coché : tous les types.») Deck: tick list (glyph + name), “All decks” («Tous les decks») at the top. Footer: pill
“View 14 games” («Voir 14 parties», live count; “No games” («Aucune partie») if empty) + “Clear filters” («Effacer les filtres»).

### 1b-48 · Entry, opponents' decks
The expanded Opponents block gains a 12px help line `ph-arrows-clockwise` “Your prey: seat 3 ·
Your predator: seat 1” («Votre proie : siège 3 · Votre prédateur : siège 1»), shown as soon as the seat and number of players are known. On
each row, the position relative to my seat follows the name. Under the row, 56px indent,
sub-block **“Their deck”** («Son deck»), collapsed (44px), which sums up “[glyph] Brujah · Rush”, or
“Optional” («Facultatif») if empty. Expanded:

1. **Main clan** («Clan principal»): underlined field, 22px glyph + name, `ph-caret-right`; opens 1b-49.
2. **Archetype**: six 44px chips (Bleed, Vote, Wall, Toolbox, Rush, Combo), only one ticked,
   a second tap unticks.
3. **Deck name (optional)** («Nom du deck (facultatif)»): underlined, example “e.g. Ministry stealth bleed”.

Lent deck (`ph-hand-arrow-up` “Plays my Nosferatu Rush · deck already known” («Joue mon Nosferatu Rush · deck déjà connu»)): no
sub-block. Actions under the list: “Add from the address book” («Ajouter du carnet», `ph-user-plus`) and **“Add an
unnamed seat”** («Ajouter un siège sans nom», `ph-plus`), which creates “Unnamed player” with a dotted
seat square. As long as this row has neither seat nor deck: “A row without a name must carry a
seat or a deck to be saved.” («Une ligne sans nom doit porter un siège ou un deck pour être enregistrée.») (13px `--color-accent-200`, `role="alert"`).

### 1b-49 · Main clan (sheet)
Kicker “Seat 3 · Mikael” («Siège 3 · Mikael»). Section “Recent” («Récents», three clans), then “All clans” («Tous les clans»),
alphabetical, 48px rows with the 22px glyph. The chosen clan turns `--color-accent-200`
with `ph-fill ph-check-circle`. Last row: “No main clan” («Pas de clan principal»). Clan and archetype
are therefore entered in two gestures.

### 1b-50 · Game detail
“My deck” («Mon deck»): “Banu Princes#1234 · v2”; below, 12px, “tournament list, frozen at this
round” («liste du tournoi, figée à cette ronde», or “frozen at round 2” («figée à la ronde 2»)); link “View list v2” («Voir la liste v2»). Table by seat: under each
name, glyph + “Ministry · Bleed · Ministry stealth bleed”; on the right, the position. Actions as
pills: Edit, Edit table, **Freeze on the current list** («Figer sur la liste actuelle», `ph-push-pin`, divider),
Delete.

### 1b-51 · Freeze, confirmation (tournament)
Bottom sheet: kicker “Banu Princes · v2”, title “Freeze on the current list?” («Figer sur la liste actuelle ?»), text
“The 3 games of the Open de Lyon played with Banu Princes (rounds 2 and 3, final) will be
attached to its current list.” («Les 3 parties de l'Open de Lyon jouées avec Banu Princes (rondes 2 et 3, finale) seront rattachées à sa liste actuelle.») Quotation: “The current list differs from v2: it
will become v3. Round 1, played with Toreador Mass Vote, does not change.” («La liste actuelle diffère de la v2 : elle deviendra la v3. La ronde 1, jouée avec Toreador Mass Vote, ne change pas.») Buttons
“Freeze all 3 games” («Figer les 3 parties», accent) and “Keep v2” («Garder la v2»).

### 1b-52 · List of a version
`BackRow` “Game” («Partie»). Kicker “Version played · read-only” («Version jouée · lecture seule»), title “Banu Princes · v2”,
meta “First game on 15 October · 5 games” («Première partie le 15 octobre · 5 parties»). Segmented “List | Changes since v1” («Liste | Changements depuis v1»).
List: `DeckTables` read-only, without proxy column or total. Changes: three
groups, “Added” («Entrées», +n in `--color-accent-200`), “Removed” («Sorties», −n in `--color-neutral-400`),
“Quantities changed” («Quantités modifiées», “4 → 6”), then the note “Card × quantity only: neither quantities
owned nor proxies.” («Carte × quantité seulement : ni quantités possédées, ni proxies.»)

### 1b-53 · Deck detail, “Results” panel
After the facts: kicker “Results” («Résultats») + “View in statistics” («Voir dans le bilan», opens `#/bilan` filtered on the
deck), “5 GW out of 9 games” 19px, “2.3 VP per game”, then one line per version, the most
recent at the top.

### 1b-54 · Tournament detail
New block “Decks played” («Decks joués»): glyph + “Banu Princes · v2”, pill **“Legal on
24 October”** («Légal le 24 octobre», `.tag.tag-accent`), sub-line “frozen at round 2 · rounds 2 and 3, final” («figée à la ronde 2 · rondes 2 et 3, finale»),
link “View list”. The pill is a separate element, which can be removed without touching the rest.

### 1b-55 · New deck
“Archetype (optional)” («Archétype (facultatif)») becomes the six chips; help “Only one; tap it again to
remove it.” («Un seul ; touchez-le de nouveau pour le retirer.»)

### 1b-56 to 1b-58 · States
- Empty statistics: “Nothing to analyse yet” («Rien à analyser pour l'instant»), “The statistics fill up from your first
  game: your deck and your VP are enough.” («Le bilan se remplit dès votre première partie : votre deck et vos VP suffisent.»), pill “New game” («Nouvelle partie»).
- Filters with no game: “No game matches these filters.” («Aucune partie ne correspond à ces filtres.») + “Clear filters”.
- Position without a seat: “None of these games carries your seat: note it on entry to
  know who your prey was.” («Aucune de ces parties ne porte votre siège : notez-le à la saisie pour savoir qui était votre proie.») + footnote.
- Further round the table, nothing with four players or more: “No game with four players or more
  with your seat.” («Aucune partie à quatre joueurs ou plus avec votre siège.»)
- Deck never played: a single line “Not played yet” («Pas encore joué»).
- Pending game: “list frozen at synchronisation” (`ph-clock-countdown`,
  `--color-accent-300`); no “Freeze” («Figer») button.
- Version never read, offline: block with an accent rule “List unavailable offline” («Liste indisponible hors ligne») +
  “v1 of Banu Princes has never been opened on this device. It will be displayed when the
  network returns.” («La v1 de Banu Princes n'a jamais été ouverte sur cet appareil. Elle s'affichera au retour du réseau.»)
- Legality offline: pill `.tag.tag-neutral` “Legality offline” («Légalité hors ligne»).
- Loading: skeleton.

## Desktop (≥ 1024px)

- **d25 · Statistics (1c, chosen)**: underlined tabs “Games · 14 / Tournaments · 2 / Statistics”.
  Inline filter bar: “Period” (three 32px chips + “from … to …”), “Type” (three
  chips), “Deck” (All, then each deck with its glyph). Summary on one line with an accent rule,
  bar legend on the right. Two-column grid: Deck, Venue, Month, Opponents; the
  position takes the full width, with its selectors in the section header. Table
  `Group · Games · GW · Total VP · Average VP` (`Groupe · Parties · GW · VP total · VP moyen`; 1fr / 52 / 52 / 60 / 76), 30px header, 40px
  rows, sort on header click (“unknown” stays last), 2px bars under GW and average VP.
  Versions expand under their deck. Click on a row: right-hand panel (360px,
  pattern d10) with the group, its statistics and its games (date, deck · version, context, result),
  then “Open these games in the list” («Ouvrir ces parties dans la liste»).
- **d27 · New game**: 460px panel; “Their deck” collapsed at 32px; expanded, one line
  Main clan (glyph drop-down menu, 36px) + Deck name, then the six 32px chips.
  Same help, alert and actions as on mobile.
- **d28 · Game detail**: panel of d10; My deck column in the table with the
  version at 12px; “Freeze on the current list” button among Edit `E` and Edit
  table `T`; table by seat with deck and position.
- **d29 · Freeze, casual game**: 500px dialog: “The game will be attached to the current list of
  Banu Princes. Useful if you entered the game after changing the deck.” («La partie sera rattachée à la liste actuelle de Banu Princes. Utile si vous avez saisi la partie après avoir modifié le deck.») + “The current
  list differs from v2: it will become v3.” («La liste actuelle diffère de la v2 : elle deviendra la v3.») Buttons “Keep v2” `Échap` and
  “Freeze the game” («Figer la partie») `↵`.
- **d30 · List of a version**: breadcrumb “← Game of 24/10, round 2 · Version played · read-only” («← Partie du 24/10, ronde 2 · Version jouée · lecture seule»),
  title, v1 / v2 tabs, “Changes since v1” card in three columns above
  `DeckTables`.
- **d31 · Decks, preview**: “Results” panel under the tables, in the template of the
  `DeckTables` sections (surface background, 16px title + accent-300 count): “5 GW out of 9 games ·
  2.3 VP per game · View in statistics →”, table `Version · Since · Games · GW · VP ·
  Average VP · View list` (`Version · Depuis · Parties · GW · VP · VP moyen · Voir la liste`).
- **d32 · Tournament detail**: “Decks played” table `Deck · version / Frozen list /
  Legality / View list` (`Deck · version / Liste figée / Légalité / Voir la liste`), pill `.tag.tag-accent` “Legal on 24 October”; the version
  is added in “My rounds” («Mes rondes»).
- **d33 · New deck**: side panel, archetype as six 34px chips.
- **d34 · States**: empty statistics, loading (table skeleton), version offline, legality
  offline; the rest reuses the mobile copy.

## Demonstration data

That of the brief, without deviation: 14 games (9 Banu Princes, of which 4 in v1 and 5 in v2;
5 Toreador Mass Vote, of which one pending synchronisation); 6 casual, 7 preliminaries,
1 final; 6 GW and 26.5 VP. Two tournaments: the Coupe du Rhône (19 September, Le Donjon, four
rounds with Banu Princes v1) and the Open de Lyon. The v1 and v2 lists of Banu Princes and the
final standings are invented for illustration.

## Repo

| Screen | Files |
| --- | --- |
| Statistics | new `features/games/StatsPage.tsx` (route `#/bilan`), `GamesPage.tsx` (third segment) |
| Opponents' decks | `features/games/GameForm.tsx` |
| Game detail, freeze | `features/games/GameDetailPage.tsx` |
| List of a version | new `features/decks/DeckVersionPage.tsx` + read-only `DeckTables` |
| Results of a deck | preview of `#/decks`, mobile detail of a deck |
| Tournament | `features/games/TournamentDetailPage.tsx` |
| Archetype | deck form (creation and editing) |
