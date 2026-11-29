# Décisions : Lot 5, Passe design mobile

> Statut : clos, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 5, Passe design mobile
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 5 (plan dans `docs/lots/05-design-mobile/plan.md`, handoff mobile
« 1b » dans `docs/lots/05-design-mobile/handoff/MOBILE.md`, `docs/design-handoff-mobile/` avant le
renommage de l'étape 15 du Lot 5bis) :

- Acquisition depuis un deck (Lot 4b, pris en cours de lot). Une ligne de deck porte
  un nombre de copies et un compteur « déjà possédées » ; le reste est en proxy. À
  0 possédé, toute la ligne est en proxy, ce qui exige `proxy_allowed` sur le deck. Les
  exemplaires possédés se prennent d'abord dans le stock disponible
  (`useAvailableStock`, même comptabilité que le serveur), et seul le manque est acquis
  (`acquired_quantity`). Pas de composition dans `DeckCreate` : `deck.create` puis un
  `deck_card.upsert` par ligne dans le même lot, reliés par `client_ref`. Pas de nouveau
  type d'opération `/sync` ni de migration. Le client ne refuse pas une carte absente du
  stock sans acquisition : c'est le serveur qui tranche, `conflict` s'il manque des
  exemplaires réels, accepté si la ligne est tout en proxy (correction A1 ci-dessous).
  Brief dans `docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`.
- Picker fusionné, une carte à la fois. `CardPicker` et l'ancien formulaire d'ajout
  limité au stock ne forment plus qu'un écran (`AddDeckCardForm`), qui cherche dans le
  catalogue entier. Le « panier » multi-cartes du handoff n'est pas repris.
- **Pas de menu overflow dans le détail de deck** : les actions restent des boutons
  explicites sous la composition, comme au Lot 3.
- **`Loading` signale le chargement par `aria-busy`, jamais par `role="status"`** : la
  coquille ne garde qu'un seul `role="status"`, sur lequel les e2e s'appuient.
- **Collection** : pilule flottante « Ajouter une carte » et bouton rond « Verser un
  produit » ; feuille de filtres langue + extension + tri-état possédé / à 0
  (`StockFilterSheet`), au-delà de ce que dessine le handoff.
- **Decks** : le sous-titre « N decks » compte la liste filtrée, pas le total ; le
  switch « Proxies autorisés » reste dans la feuille « Nouveau deck ».
- **Catalogue** : `CatalogPanel` reste accessible en forme compacte au pied de l'Atelier
  (retirer l'action de mise à jour aurait été un changement de comportement), et sur la
  Collection quand le catalogue local est vide. *Corrigé au Lot 5c* : ce texte disait
  « en forme pleine » sur la Collection ; les deux usages sont aujourd'hui compacts, et la
  forme pleine n'est plus rendue nulle part.
- **Thème et shell** : app uniquement sombre (le mode clair a été retiré), police Inter
  auto-hébergée (`@fontsource/inter`) et précachée (`woff2` ajouté aux `globPatterns`),
  couleurs du manifeste alignées sur le fond Nocturne (`#161826`), icônes
  `@phosphor-icons/react`.
- **Écarts au handoff mobile, actés** : pas de proxy par entrée de stock (propriété du
  deck depuis le Lot 4) ; extension intégrée à la feuille d'entrée (sélecteur, désactivé
  en modification), ce qui solde la limite « le handoff ne connaît pas l'extension » du
  Lot 4 ; méta de ligne de collection « Catégorie · langue · extension » ; langue non modifiable sur une entrée existante (elle fait partie de
  la clé) ; puces de langue EN/FR/ES/Autre partagées ; « proxies autorisés » et
  « archivé » rendus en texte dans la méta d'une ligne de deck, sans badge.
- **Écran « Chercher » reporté** à un lot à part, hors ligne complet sur un miroir
  enrichi (`docs/lots/07b-chercher/brief.md`). Son onglet reste désactivé jusque-là.
  *Livré par le lot Chercher (2026-11-06).*
- **`data-testid`** : 170 occurrences sur 23 fichiers à la clôture (108 sur 17 avant le
  lot) ; ce recensement sert de repère de non-régression au Lot 5bis.

Limites connues à la clôture du Lot 5 :

- **Vérification PWA manuelle non faite** : le contrôle automatisé
  (`scripts/check-pwa-installability.mjs`) passe, mais le panneau Application de Chrome
  DevTools, la coupure réseau réelle et l'invite d'installation sur mobile restent à
  vérifier à la main, comme au Lot 0. *Soldé le 2026-10-28* : les trois points ont été
  vérifiés à la main.
- **La suite Playwright tourne en `Desktop Chrome` (1280 × 720)**, alors que l'UI livrée
  est mobile. Sans conséquence tant qu'il n'y a pas de breakpoint ; l'étape 0 du Lot 5bis
  fixe une largeur mobile explicite avant d'en poser un. *Soldé au Lot 5bis* : les
  projets mobiles tournent à 390 × 844, les projets bureau à 1440 × 900
  (`frontend/playwright.config.ts`).
