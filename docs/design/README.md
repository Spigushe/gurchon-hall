# Handoff design de Gurchon Hall (Nocturne)

Un seul handoff, deux dispositions, mêmes tokens Nocturne, même copie française, mêmes
hooks/données, aucun changement de comportement (mêmes routes, mêmes données, même
sémantique offline) :

- [`MOBILE.md`](../lots/05-design-mobile/handoff/MOBILE.md) : direction « 1b », phone-first (`< 1024px`), 10 écrans plus les
  états vides/chargement/introuvable. C'est l'implémentation de référence (Lot 5).
- [`DESKTOP.md`](../lots/05bis-design-bureau/handoff/DESKTOP.md) : direction « 3a », bureau (`≥ 1024px`), 9 écrans. Ne décrit que
  ce qui change à partir de ce seuil (barre haute, panneaux latéraux, dispositions
  maître/détail ou deux colonnes) ; `MOBILE.md` fait foi pour tout le reste (Lot 5bis).

- [`LOT7.md`](../lots/07-parties/handoff/LOT7.md) : parties et tournois (Lot 7), mobile écrans 12–25 et bureau d10–d16,
  produit à partir du brief [`../lots/07-parties/handoff/brief-claude-design.md`](../lots/07-parties/handoff/brief-claude-design.md).
  `docs/lots/07-parties/plan.md` fait foi pour les données et les règles, et liste les écarts
  au handoff retenus ou écartés (section « Handoff reçu »).

- [`CHERCHER.md`](../lots/07b-chercher/handoff/CHERCHER.md) : écran Chercher (lot Chercher), mobile écrans 26–42 et bureau
  d17–d21, produit à partir du brief [`../lots/07b-chercher/handoff/brief-claude-design.md`](../lots/07b-chercher/handoff/brief-claude-design.md).
  `docs/lots/07b-chercher/plan.md` fait foi pour les données et les règles, et liste les écarts au
  handoff (section « Handoff reçu », sous P6).

- [`LOT8.md`](../lots/08-analyse/handoff/LOT8.md) : analyse (Lot 8) : bilan `#/bilan`, deck des adversaires, version de
  deck jouée et « Figer sur la liste actuelle », liste d'une version, résultats d'un deck,
  versions et légalité datée d'un tournoi, archétype en six puces ; mobile 1b-46 à 1b-58,
  bureau d25 et d27 à d34. Produit à partir du brief
  [`../lots/08-analyse/handoff/brief-claude-design.md`](../lots/08-analyse/handoff/brief-claude-design.md), reçu le 2026-11-08 ; résumé du
  designer dans [`LOT8-README.md`](../lots/08-analyse/handoff/LOT8-README.md). `docs/lots/08-analyse/plan.md` fait foi pour
  les données et les règles, et liste les points relevés (section « Handoff reçu », sous P10).

- [`DECKS.md`](../lots/07c-affichage-decks/handoff/DECKS.md) : affichage des decks : tableaux crypte / bibliothèque à icônes, aperçu
  bureau de `#/decks` et deckbuilder `#/decks/{key}` à picker repliable, bureau d22–d24 et mobile
  1b-43, 1b-44. Reçu le 2026-11-06 hors brief ; sa section « Raccord au code » liste ce qu'il
  ignore du code actuel et les points à trancher avant implémentation.

- [`COMPTE-RENDU.md`](../lots/13b-compte-rendu/handoff/COMPTE-RENDU.md) : compte-rendu de tournoi, **page imprimée** seulement
  (A4, trame A « Fiche ») : prototype `Gurchon Hall Compte-rendu Impression.dc.html`, feuille
  `compte-rendu-print.css`, et l'icône Master en SVG pour tout le projet. Produit à partir du
  brief [`../lots/13b-compte-rendu/handoff/brief-claude-design.md`](../lots/13b-compte-rendu/handoff/brief-claude-design.md), le
  2026-11-23.

- [`LOT12.md`](../lots/12-consolidation/handoff/LOT12.md) : consolidation (Lot 12) : écran Compte `#/compte` (mot de passe,
  sessions, export, déconnexion, versions), menu du compte au bureau, légende des raccourcis
  `?`, bandeau « nouvelle version », catalogue en cours de chargement ; mobile 1b-59 à 1b-78,
  bureau d35 à d49. Produit à partir du brief
  [`../lots/12-consolidation/handoff/brief-claude-design.md`](../lots/12-consolidation/handoff/brief-claude-design.md), dont la section
  « Corrections demandées » porte deux défauts CSS antérieurs au lot (repris dans la section
  « Corrections » de `LOT12.md`). Reçu en deux envois le 2026-11-18 : d'abord le brief corrigé
  et le design system extrait du code, versé dans [`nocturne/README.md`](nocturne/README.md) (sa page
  [`lot12.md`](nocturne/lot12.md) dit quel composant existant sert à chaque écran), puis les
  maquettes. `docs/lots/12-consolidation/plan.md` fait foi pour les données et les règles, et
  liste les écarts à trancher et ceux décidés hors handoff (section « Handoff reçu », sous P9,
  et A11 : Synchronisation passe par l'écran Compte, contre les maquettes qui la gardent dans la
  barre haute).

## Fichiers du bundle

- `Gurchon Hall.dc.html` : prototype mobile (référence visuelle, pas du code à copier).
- `Gurchon Hall Bureau.dc.html` : prototype bureau, section « 3a » (ignorer « 3b », écartée).
- `TopBar.dc.html` : barre haute bureau (onglet Parties ajouté au Lot 7 ; champ global
  « Chercher une carte (catalogue) » et prop `field` `idle` / `typing` / `here` au lot Chercher).
- `Gurchon Hall Parties.dc.html`, `Gurchon Hall Parties Bureau.dc.html`, `TabBar.dc.html` : Lot 7
  (`TabBar` : onglet Chercher actif au lot Chercher).
- `Gurchon Hall Chercher.dc.html`, `Gurchon Hall Chercher Bureau.dc.html` : lot Chercher. Ils
  chargent les polices d'icônes `ankha2.otf` et `vtes-clans.otf` depuis static.krcg.org.
- `Gurchon Hall Decks.dc.html`, `DeckTables.dc.html`, `Gurchon Hall Deck Page.dc.html` : affichage
  des decks (`DECKS.md`) ; `Deck Page` est la première version du deckbuilder, gardée pour
  référence. Polices d'icônes chargées depuis static.krcg.org, comme ceux du lot Chercher.
- `Gurchon Hall Bilan.dc.html`, `Gurchon Hall Bilan Bureau.dc.html`, `lot8-data.js` : Lot 8
  (`LOT8.md`). `lot8-data.js` est chargé par `import()` : servir le dossier en HTTP
  (`npx serve .`), il ne se charge pas depuis `file://`.
- `Gurchon Hall Compte.dc.html`, `Gurchon Hall Compte Bureau.dc.html` : Lot 12 (`LOT12.md`),
  maquettes statiques ; elles chargent React et les icônes Phosphor depuis unpkg.com (servir
  le dossier en HTTP, avec un accès réseau).
- `sources/lot12/` : scripts du designer qui génèrent les deux prototypes du Lot 12
  (`mobile.py`, `desktop.py`, `common.py`, chemin de sortie en argument) et refont leurs
  captures (`cap.js`, Playwright, paquets npm servis depuis le dossier `PKGS`). Gardés pour
  pouvoir reprendre une maquette ; rien ne les lance dans le dépôt.
- `support.js` : runtime généré des prototypes `.dc.html` (tous le chargent ; à ne pas éditer).
- `nocturne/` : design system partagé, en deux couches :
  - livré au Lot 5 : `styles.css` (tokens et classes, chargé par tous les prototypes
    `.dc.html`) et `readme-lot5.md` (le guide d'origine, en anglais, nommé `readme.md`
    jusqu'au 2026-11-18) ;
  - relevé dans `frontend/src/index.css` le 2026-11-18 pour le Lot 12 (artefact Claude
    Design « Nocturne — Gurchon Hall », au commit `0ed427a`) : `tokens.json`, guide
    `README.md`, `lot12.md`, `design-system.json`, et un dossier par composant sous
    `components/` avec un aperçu statique (`preview.html`, que Claude Design rend avec
    `components/bundle.css` ; ouvert seul, il n'a pas de styles). Cette couche fait foi sur
    la première pour l'état actuel des classes. Les deux dernières règles de `bundle.css`
    sont les corrections demandées, absentes du code ; les logos ne sont pas inclus
    (`assets/Logos/README.md` renvoie à `frontend/public/`).
- `screenshots/1b-*.png` : captures mobiles ; `screenshots/desktop/d*.png` : captures bureau
  (`d0*` Lot 5bis, `d10`–`d16` Lot 7, `d17`–`d21` lot Chercher, `d25`–`d34` Lot 8, `d35`–`d49`
  Lot 12 ; `1b-26` à `1b-42` lot Chercher, `1b-46` à `1b-58` Lot 8, `1b-59` à `1b-78` Lot 12).
  Les captures du lot Chercher, du Lot 8 et du Lot 12 ont été tirées des prototypes (éléments
  `shot-*`) par Playwright, au même format que les précédentes : 390 de large à l'échelle 2 en
  mobile, 1440 à l'échelle 1 au bureau. Les captures de l'affichage des decks (`1b-43`, `1b-44`,
  `d22`–`d24`) sont des JPEG versés tels quels depuis l'archive, à 909–924px de large.

Historique : ce dossier s'appelait `design-handoff-mobile/` jusqu'à la clôture du Lot 5bis,
quand le handoff ne couvrait que le mobile. Renommé en `design-handoff/` à l'étape 15 du
Lot 5bis (`docs/lots/05bis-design-bureau/plan.md`) une fois la passe bureau livrée, avec le README
mobile scindé en `MOBILE.md` pour laisser la place à ce point d'entrée commun.
