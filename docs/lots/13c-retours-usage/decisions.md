# Décisions : Lot 13c, Retours d'usage (v1.2.2)

> Statut : livré, en production depuis le 2026-11-28, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : v1.2.2, Retours d'usage
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Les issues #72 et #73, dites ouvertes plus bas, ont été fermées le 2026-11-28 à la
mise en production (21:12 UTC sur GitHub).

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant la v1.2.2 (contenu arrêté par l'utilisateur le 2026-11-26, P1 à P3
tranchées et A8 amendée le 2026-11-27 ; plan, décisions et écarts dans
`docs/lots/13c-retours-usage/plan.md`, qui fait foi pour le détail) :

- Mises à jour Dependabot embarquées (étape 0). Les PR ouvertes (#75, #76, #77)
  entrent dans la branche par fusion de leur tête, avant le code, pour qu'une seule
  passe de tests les valide avec le reste et qu'une seule mise en service les livre.
- Légalité sans recalcul manuel (issue #72). Ni clic sur la pastille, ni `R`, ni
  « recalculer » au mobile : `useDeckLegality` se relance sur une empreinte de la
  composition lue dans le miroir (`deckLegalityVersion`, état en attente, statut,
  carte × quantité), si bien qu'un deck modifié sur un autre appareil se relit dès
  que le miroir le reflète. Étiquette « Légal » / « Illégal », motifs au survol au
  bureau et au toucher au téléphone, une seule pastille (`DeckLegalityBadge`) aux deux
  largeurs ; `DeckLegalityPanel` et `DeckLegalityTag` disparaissent. Une version jouée
  dit « Illégal le 24 octobre » (P1). Sur une erreur de lecture, on modifie le deck.
- Produits en liste (issue #73). Un `<select>` groupé par extension, plus récentes
  en tête, lu par un seul `GET /bundles` (`groupBundles`).
- Notes de table (P2, A7, A8). Un champ « Note » par ligne de la table, la mienne
  comprise : elle décrit ce qui ne concerne que moi (le tirage de départ), là où les
  notes de la partie racontent son déroulé. Au compte-rendu, ma note passe derrière une
  case « Inclure mes notes de table », cochée par défaut, réglage du serveur puisqu'il
  construit l'instantané (R18) ; l'instantané ne change pas de forme.
- Écran du compte-rendu refait (handoff `COMPTE-RENDU-ECRAN.md`, ajouté le
  2026-11-27). Au bureau, le compte-rendu et un panneau de réglages non collant
  (P5) ; au téléphone, une barre de version et une feuille Réglages, qui reçoit
  l'impression (P6) ; interrupteurs par `Switch`, badge de version à l'écran du
  propriétaire, résultat en grille, une ligne par siège. La page publique suit
  (`ReportView`), la page imprimée ne change pas de mise en page.
- Nom à afficher (P4, A9 à A12). Plutôt que de choisir entre « Moi (@pseudo) » et
  un badge qui le redit, l'écran Compte règle un nom à afficher (R19, `PATCH /moi`).
  Il entre dans l'instantané (`my_display_name`, omis du texte canonique quand il est
  nul, pour qu'une version d'avant la v1.2.2 ne paraisse pas changée) : une version
  garde le nom de son époque. Ma ligne porte ce nom, à défaut `@pseudo`, à défaut
  « Moi », avec le badge « Moi » sauf dans ce dernier cas. Le nom est sur une seule
  ligne : un caractère de contrôle rend 422.
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-v1.2.2-cloture.txt`
  (834 littéraux statiques distincts, 825 à la clôture du lot Compte-rendu) ;
  disparus et justifiés, les six du panneau de légalité mobile (`legality-panel`,
  `legality-verdict`, `legality-badge`, `legality-crypt`, `legality-library`,
  `legality-refresh`) et `deck-legality-refresh`, devenu `deck-legality-toggle`.

Appliqué le 2026-11-28 (mise en service de la v1.2.2, étape F ; checklist et relevés
complets dans « Avancement de F » de `docs/lots/13c-retours-usage/plan.md`) :

- **Dependabot remis en ascendance** : le commit qui reprenait les PR #75, #76 et #77
  n'avait qu'un parent, si bien que GitHub ne les aurait pas marquées fusionnées. Une
  fusion `-s ours` de leurs trois têtes (`301cd95`, sans changer le contenu) les a
  rendues ancêtres de la branche.
- **Staging sur la branche, avant la PR**, pour qu'un correctif y trouvé entre dans la
  même PR : R18 puis R19 appliquées, compte-rendu de la v1.2.1 remis à jour sans
  couper de version, puis les scénarios d'écriture (#72, #73, notes de table saisies
  en mode avion, deux cases du compte-rendu, nom à afficher, page publique et
  impression sur Chrome Windows et Chrome Android).
- **Trois retours, corrigés sur la branche** : au téléphone, la pastille « Légal »
  portait la bordure par défaut du `<button>` (CSS seul) ; l'image d'une carte au
  survol ou au toucher manquait sur la liste jouée du compte-rendu (`CardNamePreview`
  branché dans `ReportView`, comme sur une liste partagée) ; au bureau, le bouton
  « Compte-rendu » du détail d'un tournoi passe à côté de « Modifier ».
- **R18 et R19 essayées sur une copie de la production** (sauvegarde de la nuit du
  2026-11-27, `compare_db.py`) : les 30 autres tables identiques ligne à ligne
  (12 decks, 421 lignes, 7 comptes, 464 opérations au journal, aucun tournoi),
  `display_name` nul partout, `integrity_check` à `ok`, `foreign_key_check` vide ; sur
  une seconde copie, jetée ensuite, un compte jetable règle son nom et coupe deux
  versions, et la descente est refusée avant toute modification.
- **PR #78 fusionnée par commit de fusion, tag `v1.2.2` sur `e68a3a7`**, release
  complète, `--tags backend` puis `--tags frontend` ; sauvegarde d'avant déploiement
  présente et recopiée sur le poste. R18 et R19 sont les quatrième et cinquième
  révisions appliquées en production ; les PR #75, #76 et #77 sont marquées
  fusionnées.
- **Sur le téléphone**, depuis la v1.2.1 avec une saisie en file : le bandeau attend
  la file puis propose la mise à jour, saisie rejouée sans refus ni perte, base
  IndexedDB toujours en version 8, ouverture en mode avion, pied « Application 1.2.2 ·
  Serveur 1.2.2 » ; en lecture seule, un deck montre son verdict sans clic et
  « Verser un produit » sa liste.
- **Depuis le poste**, en lecture seule : `/health` à `1.2.2`, `/comptes-rendus/zzzzzzzz`
  et `/listes/zzzzzzzz` en 404 sans `Set-Cookie`, aucune erreur dans `journalctl`.

Limites connues à la clôture de la v1.2.2 :

- **Issues #72 et #73 encore ouvertes** au 2026-11-28 : leur fermeture revient à
  l'utilisateur.
- **Ma note de table est publique par défaut** sur un compte-rendu partagé, tant que la
  case « Inclure mes notes de table » reste cochée (P2, A8) ; la note d'un adversaire,
  elle, reste privée par défaut.
- **La légalité demande toujours le réseau**, comme la liste des produits et le réglage
  du nom à afficher ; un deck modifié sur un autre appareil ne se relit qu'une fois le
  miroir rafraîchi.
- **R18 n'a converti aucune ligne réelle** : `tournament_report` était vide en
  production. Sa valeur par défaut n'est éprouvée sur des comptes-rendus existants que
  par le staging et les tests d'aller-retour.
- **Le compte-rendu n'a toujours servi à aucun tournoi réel** en production.
- **Instabilité Playwright sous Windows** : un worker tombé (`0xC0000409`) sur
  `carnet.spec.ts` au bureau, vert relancé seul, de même nature qu'au Lot 13.
- **Tests de référence** : `backend/tests/test_v122_display_name.py`,
  `test_tournament_reports.py`, sections R18 et R19 de `test_migrations.py`, matrice
  d'autorisation ; côté client `deckLegalityVersion.test.ts`, `bundleOptions.test.ts`,
  `tests/unit/features/report/` (`ReportView`, `printModel`, `reportModel`),
  `tests/unit/ui/account.test.tsx` et `tournamentReport.test.tsx` ; e2e `compte-rendu`
  étendu, aux deux largeurs contre le vrai back.
