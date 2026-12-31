# Documentation de gurchon-hall

> Statut : référence, index, à tenir à jour à chaque document ajouté ou clos
> Lot : aucun
> Voir aussi : [roadmap.md](roadmap.md), [CHANGELOG.md](CHANGELOG.md)

Point d'entrée de `docs/`. Le brief du projet reste [`CLAUDE.md`](../CLAUDE.md) ;
ce fichier dit quel document lire selon ce qu'on cherche. Chaque document commence
par trois lignes, `Statut`, `Lot` et `Voir aussi` :

- **référence** : vrai aujourd'hui, mis à jour quand ça change ;
- **clos** : document d'un lot terminé, figé sur le fond (sa ponctuation a été
  retouchée le 2026-11-29) ; une décision qu'il porte a pu être remplacée depuis
  (les fichiers de `reference/` font foi) ;
- **en cours**, **livré** : lot ouvert, ou livré mais pas encore clos ;
- **proposition** : rien n'est décidé, ou seulement en partie ;
- **pilotage** : feuille de route et réserve d'idées non décidées.

Cette organisation (référence, historique, pilotage) date de la réorganisation du
2026-11-28 ; le document qui la proposait, périmé, a été retiré le 2026-12-12 (il
se lit au commit `931ffa9`).
Chaque lot a son dossier dans `lots/` : `plan.md`, `brief.md` s'il y en a un,
`decisions.md` et `handoff/` (spécification de Claude Design et son brief). Les
prototypes `.dc.html`, les captures et le design system Nocturne restent ensemble
dans `design/`, parce que les prototypes s'y chargent par des chemins relatifs.

Les liens relatifs de ces fichiers et les chemins `docs/…` cités dans le dépôt sont
vérifiés par `node scripts/check-docs-links.mjs`, en CI (job `docs`) et dans
`scripts/run.ps1 test`. Déplacer ou renommer un fichier ici demande donc de
réécrire ses renvois dans la même PR.

## Référence

| Document | Contenu |
| --- | --- |
| [`reference/regles-vtes.md`](reference/regles-vtes.md) | règles VEKN appliquées, puis conventions de l'outil |
| [`reference/modele-donnees.md`](reference/modele-donnees.md) | tables, invariants, révisions Alembic en tableau |
| [`reference/contrat-api.md`](reference/contrat-api.md) | rôle des routes, authentification, erreurs, conventions de contrat |
| [`reference/routes.md`](reference/routes.md) | suivi global des routes : accès, codes, lot d'origine |
| [`reference/sync.md`](reference/sync.md) | suivi de `POST /sync` release par release : types, idempotence, conflits, verrou, références client, journal des évolutions |
| [`reference/lien-jeu.md`](reference/lien-jeu.md) | format des liens échangés avec Master of the Night, qui engage un partenaire |
| [`reference/deploiement.md`](reference/deploiement.md) | mise en service sur le VPS, staging, sauvegardes et restauration |
| [`reference/qa-crap.md`](reference/qa-crap.md) | score CRAP : barème, seuil, références dans `qa-baselines/crap/` |
| [`reference/vision-architecturale-ecosysteme.md`](reference/vision-architecturale-ecosysteme.md) | proposition : vision cible de Gurchon Hall comme cœur technique et produits métier interconnectés (v3) |
| [`reference/proposition-decoupage-modulaire-et-microservices.md`](reference/proposition-decoupage-modulaire-et-microservices.md) | proposition : modularisation, ordre des modules et éventuelle extraction en microservices (v3) |
| [`design/README.md`](design/README.md) | prototypes, captures et design system Nocturne, avec l'index des handoffs |
| [`../frontend/src/offline/README.md`](../frontend/src/offline/README.md) | couche offline : Dexie, file, moteur de rejeu |

Les §5, §6 et §7 de CLAUDE.md ne gardent qu'un résumé et renvoient à ces fichiers.

Les renvois aux sections « Décisions » et « Roadmap » de CLAUDE.md ont été réécrits le 2026-11-29 vers le
`decisions.md` du lot ou [`roadmap.md`](roadmap.md). Un renvoi « CLAUDE.md §5 » à
« §7 » resté dans un document clos vise CLAUDE.md au commit `5376a8c`, dont ce texte
est aujourd'hui dans `reference/`.

## Pilotage

| Document | Contenu |
| --- | --- |
| [`roadmap.md`](roadmap.md) | sommaire des feuilles de route par version et réserve d'idées non décidées |
| [`roadmap-v1.md`](roadmap-v1.md) | feuille de route de la v1 (v1.0.0 à v1.2.2), close : Lots 0 à 13, points 1 à 16 |
| [`roadmap-v2.md`](roadmap-v2.md) | feuille de route de la v2, en cours, fait foi : points 17 à 28, Lot 16 à livrer avant la v3 ; décisions V1 à V22 |
| [`roadmap-v3.md`](roadmap-v3.md) | feuille de route de la v3, en préparation : Lot 19, i18n, PostgreSQL, domaine dédié, RGPD, commentaires, Archon conditionnel ; décisions à partir de V23 |
| [`CHANGELOG.md`](CHANGELOG.md) | journal des versions, de la v1.0.0 à la v2.7.1 |

## Lots, dans l'ordre de livraison

| Lot | Version | Documents | Statut |
| --- | --- | --- | --- |
| 3 : Offline-first | | [brief](lots/03-sync/brief.md), [décisions](lots/03-sync/decisions.md) | clos (état de la fin du Lot 3) |
| 4 : Inventaire par impression | | [plan](lots/04-inventaire/plan.md), [décisions](lots/04-inventaire/decisions.md) | clos |
| 4b : Acquisition depuis un deck | | [plan 4b](lots/04-inventaire/04b-acquisition-depuis-deck.md), [décisions](lots/04-inventaire/decisions.md) | clos |
| 5 : Design mobile | | [plan](lots/05-design-mobile/plan.md), [handoff](lots/05-design-mobile/handoff/MOBILE.md), [décisions](lots/05-design-mobile/decisions.md) | clos |
| 5bis : Design bureau | | [plan](lots/05bis-design-bureau/plan.md), [handoff](lots/05bis-design-bureau/handoff/DESKTOP.md), [décisions](lots/05bis-design-bureau/decisions.md) | clos |
| 5c : Symétrie mobile / bureau | | [plan](lots/05c-symetrie/plan.md), [décisions](lots/05c-symetrie/decisions.md) | clos |
| 6 : Comptes | | [plan](lots/06-comptes/plan.md), [décisions](lots/06-comptes/decisions.md) | clos |
| 7 : Parties et tournois | | [plan](lots/07-parties/plan.md), [handoff](lots/07-parties/handoff/LOT7.md), [décisions](lots/07-parties/decisions.md) | clos |
| Chercher | | [plan](lots/07b-chercher/plan.md), [brief](lots/07b-chercher/brief.md), [handoff](lots/07b-chercher/handoff/CHERCHER.md), [décisions](lots/07b-chercher/decisions.md) | clos le 2026-11-06 |
| Affichage des decks | | [plan](lots/07c-affichage-decks/plan.md), [handoff](lots/07c-affichage-decks/handoff/DECKS.md), [décisions](lots/07c-affichage-decks/decisions.md) | clos le 2026-11-07 |
| 8 : Analyse | | [plan](lots/08-analyse/plan.md), [handoff](lots/08-analyse/handoff/LOT8.md), [décisions](lots/08-analyse/decisions.md) | clos le 2026-11-13 |
| 9 : Import VDB | | [plan](lots/09-import-vdb/plan.md), [décisions](lots/09-import-vdb/decisions.md) | clos le 2026-11-17 |
| 11 : Déploiement | v1.0.0 | [référence](reference/deploiement.md), [décisions](lots/11-deploiement/decisions.md) | référence |
| 12 : Consolidation | v1.1.0 | [plan](lots/12-consolidation/plan.md), [handoff](lots/12-consolidation/handoff/LOT12.md), [décisions](lots/12-consolidation/decisions.md) | clos le 2026-11-21 |
| 13 : Partage | v1.2.0 | [plan](lots/13-partage/plan.md), [décisions](lots/13-partage/decisions.md) | clos le 2026-11-23 |
| 13b : Compte-rendu | v1.2.1 | [plan](lots/13b-compte-rendu/plan.md), [handoff](lots/13b-compte-rendu/handoff/COMPTE-RENDU.md), [décisions](lots/13b-compte-rendu/decisions.md) | clos le 2026-11-27 |
| 13c : Retours d'usage | v1.2.2 | [plan](lots/13c-retours-usage/plan.md), [handoff](lots/13c-retours-usage/handoff/COMPTE-RENDU-ECRAN.md), [décisions](lots/13c-retours-usage/decisions.md) | livré le 2026-11-28 |
| 14 : Inventaires et classeurs | v2.0.0 | [plan](lots/14-inventaires/plan.md), [recette](lots/14-inventaires/recette.md), [décisions](lots/14-inventaires/decisions.md) | livré le 2026-12-08 |
| Import VDB | v2.2.0 | [plan](lots/14c-import-vdb/plan.md), [recette](lots/14c-import-vdb/recette.md), [décisions](lots/14c-import-vdb/decisions.md) | livré le 2026-12-10 |
| 17 : Manques et assemblage | v2.3.0 | [plan](lots/17-manques-assemblage/plan.md), [recette](lots/17-manques-assemblage/recette.md), [décisions](lots/17-manques-assemblage/decisions.md) | livré le 2026-12-12 (en production, PR #93) |
| 18 : Changer l'impression d'une ligne de deck | v2.4.0 | [plan](lots/18-impression-proxy/plan.md), [recette](lots/18-impression-proxy/recette.md), [décisions](lots/18-impression-proxy/decisions.md) | livré le 2026-12-14 (en production, PR #94) |
| 14b : Prêts | v2.5 | [plan](lots/14b-prets/plan.md), [recette](lots/14b-prets/recette.md), [décisions](lots/14b-prets/decisions.md) | livré le 2026-12-28 (en production, PR #99) |
| Suites des prêts et corrections | v2.5.1 | [plan](lots/14d-suites-prets/plan.md), [recette](lots/14d-suites-prets/recette.md), [décisions](lots/14d-suites-prets/decisions.md) | livré le 2026-12-29 (en production, PR #107), issues #100 à #106 |
| 15 : Refonte de l'accueil | v2.6.0 | [plan](lots/15-accueil/plan.md), [recette](lots/19-aide-utilisateur/recette.md) (commune avec le Lot 19), [décisions](lots/15-accueil/decisions.md) | livré le 2026-12-30 (en production, PR #97) |
| 19 : Centre d'aide et tutoriels (première livraison) | v2.6.0 | [plan](lots/19-aide-utilisateur/plan.md), [recette](lots/19-aide-utilisateur/recette.md), [décisions](lots/19-aide-utilisateur/decisions.md) | livré le 2026-12-30 (en production, PR #97) ; le reste du lot est en v3 |
| 20 : Lien avec Master of the Night | v2.7.0 | [plan](lots/20-lien-jeu/plan.md), [décisions](lots/20-lien-jeu/decisions.md), [format](reference/lien-jeu.md) | livré le 2026-12-31 (en production, PR #110) ; recette du lien sur appareils à faire |

Les Lots 0 à 2 n'ont pas de plan propre ; leurs décisions sont dans
[`lots/00-02-socle/decisions.md`](lots/00-02-socle/decisions.md). Le Lot 10 a été
retiré le 2026-11-17 ; la v1.1.1 (connexion par le nom), la v2.0.1 (popup de
mise à jour, nom complet de l'application), la v2.1.0 (suppression groupée dans
la Collection) et la v2.7.1 (corrections et retours d'usage) sont hors lot
([`lots/hors-lot/decisions.md`](lots/hors-lot/decisions.md), avec les autres
corrections hors lot).

## À venir

| Sujet | Document | Statut |
| --- | --- | --- |
| Inventaires (Lots 14 à 17) | [`inventaires-plan.md`](lots/a-venir/inventaires-plan.md) | référence de conception ; Lot 14 livré ([décisions](lots/14-inventaires/decisions.md)), v2.1.0 (suppression groupée), lot Import VDB livré (v2.2.0), Lot 17 livré (v2.3.0, [décisions](lots/17-manques-assemblage/decisions.md)), Lot 14b livré (v2.5.0, [décisions](lots/14b-prets/decisions.md)), puis Lot 15b en v3, après PostgreSQL (V26) |
| Prendre au stock (lot Import VDB, v2.2) | [`prendre-au-stock-plan.md`](lots/a-venir/prendre-au-stock-plan.md) | soldé par le lot Import VDB (v2.2.0) : P5 remplacé par P1 du lot, P6 tranché par P6 du lot |
| Synchronisation Archon (v3) | [`brief-archon.md`](lots/a-venir/brief-archon.md) | proposition, non commencé |
| Centre d'aide et domaine dédié (v3.0.0) | [`aide-plan.md`](lots/a-venir/aide-plan.md) | première réflexion, reprise par le Lot 19 (V23) |
| Lot 19, suite : domaine dédié et PostgreSQL (v3) | [`plan.md`](lots/19-aide-utilisateur/plan.md) | cadrage proposé, à valider ; centre d'aide et deux tutoriels livrés en v2.6.0 (V24, V25) ; Identity et SSO retardés (V23) |
| Ouvrir un deck depuis un autre site | [`liens-et-partage.md`](lots/a-venir/liens-et-partage.md) | proposition : `registerProtocolHandler` à écarter, `share_target` comme piste |

## Incidents

| Date | Document |
| --- | --- |
| 2026-09-29 | [Ligne de deck 100 % proxy refusée](incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md) |
| 2026-10-01 | [« Deck inconnu » après la suppression d'un deck](incidents/2026-10-01-deck-inconnu-apres-suppression.md) |

## Références de QA

`qa-baselines/` : références CRAP (`crap/`, lues par les scripts et la CI),
recensements des `data-testid` (`testids-*.txt`) et captures d'écran par lot. Ses
chemins sont lus par du code : ne pas les déplacer sans mettre à jour
`backend/scripts/crap_report.py`, `frontend/scripts/crap-report.mjs`,
`scripts/run.ps1`, `scripts/run.sh` et la CI.
