# Documentation de gurchon-hall

> Statut : référence, index, à tenir à jour à chaque document ajouté ou clos
> Lot : aucun
> Voir aussi : [proposition-structure-documentation.md](proposition-structure-documentation.md)

Point d'entrée de `docs/`. Le brief du projet reste [`CLAUDE.md`](../CLAUDE.md) ;
ce fichier dit quel document lire selon ce qu'on cherche. Chaque document commence
par trois lignes, `Statut`, `Lot` et `Voir aussi` :

- **référence** : vrai aujourd'hui, mis à jour quand ça change ;
- **clos** : document d'un lot terminé, figé sur le fond (sa ponctuation a été
  retouchée le 2026-11-29) ; une décision qu'il porte a pu être remplacée depuis
  (les fichiers de `reference/` font foi) ;
- **en cours**, **livré** : lot ouvert, ou livré mais pas encore clos ;
- **proposition** : rien n'est décidé, ou seulement en partie ;
- **pilotage** : feuille de route et réserve d'idées.

La réorganisation en cours (référence, historique, pilotage) est décrite dans
[`proposition-structure-documentation.md`](proposition-structure-documentation.md).
Les décisions de chaque lot sont dans `lots/` ; les plans n'y ont pas encore été
déplacés (étape 4).

## Référence

| Document | Contenu |
| --- | --- |
| [`reference/regles-vtes.md`](reference/regles-vtes.md) | règles VEKN appliquées, puis conventions de l'outil |
| [`reference/modele-donnees.md`](reference/modele-donnees.md) | tables, invariants, révisions Alembic en tableau |
| [`reference/contrat-api.md`](reference/contrat-api.md) | rôle des routes, authentification, erreurs, conventions de contrat |
| [`reference/routes.md`](reference/routes.md) | suivi global des routes : accès, codes, lot d'origine |
| [`reference/sync.md`](reference/sync.md) | suivi de `POST /sync` release par release : types, idempotence, conflits, verrou, références client, journal des évolutions |
| [`deploiement.md`](deploiement.md) | mise en service sur le VPS, staging, sauvegardes et restauration |
| [`qa-crap.md`](qa-crap.md) | score CRAP : barème, seuil, références dans `qa-baselines/crap/` |
| [`design-handoff/README.md`](design-handoff/README.md) | index des handoffs de design et du design system Nocturne |
| [`../frontend/src/offline/README.md`](../frontend/src/offline/README.md) | couche offline : Dexie, file, moteur de rejeu |

Les §5, §6 et §7 de CLAUDE.md ne gardent qu'un résumé et renvoient à ces fichiers.

## Pilotage

| Document | Contenu |
| --- | --- |
| [`roadmap.md`](roadmap.md) | feuille de route, fait foi |
| [`CHANGELOG.md`](CHANGELOG.md) | journal des versions, de la v1.0.0 à la v1.2.2 |
| [`roadmap-v2-proposition.md`](roadmap-v2-proposition.md) | analyse et décisions de la feuille de route de la v2 (clos le 2026-11-17) |
| [`pistes-evolution.md`](pistes-evolution.md) | idées non décidées |

## Lots, dans l'ordre de livraison

| Lot | Version | Documents | Statut |
| --- | --- | --- | --- |
| 3 : Offline-first | | [`lot3-sync-contrat.md`](lot3-sync-contrat.md), [décisions](lots/03-sync/decisions.md) | clos (état de la fin du Lot 3) |
| 4 : Inventaire par impression | | [`lot4-plan-inventaire.md`](lot4-plan-inventaire.md), [décisions](lots/04-inventaire/decisions.md) | clos |
| 4b : Acquisition depuis un deck | | [`lot4b-acquisition-depuis-deck.md`](lot4b-acquisition-depuis-deck.md), [décisions](lots/04-inventaire/decisions.md) | clos |
| 5 : Design mobile | | [`lot5-plan-design.md`](lot5-plan-design.md), [`design-handoff/MOBILE.md`](design-handoff/MOBILE.md), [décisions](lots/05-design-mobile/decisions.md) | clos |
| 5bis : Design bureau | | [`lot5bis-plan-design.md`](lot5bis-plan-design.md), [`design-handoff/DESKTOP.md`](design-handoff/DESKTOP.md), [décisions](lots/05bis-design-bureau/decisions.md) | clos |
| 5c : Symétrie mobile / bureau | | [`lot5c-plan-design.md`](lot5c-plan-design.md), [décisions](lots/05c-symetrie/decisions.md) | clos |
| 6 : Comptes | | [`lot6-plan-comptes.md`](lot6-plan-comptes.md), [décisions](lots/06-comptes/decisions.md) | clos |
| 7 : Parties et tournois | | [`lot7-plan-parties.md`](lot7-plan-parties.md), [`design-handoff/LOT7.md`](design-handoff/LOT7.md), [décisions](lots/07-parties/decisions.md) | clos |
| Chercher | | [`lot-chercher-plan.md`](lot-chercher-plan.md), [`lot-chercher-brief.md`](lot-chercher-brief.md), [`design-handoff/CHERCHER.md`](design-handoff/CHERCHER.md), [décisions](lots/07b-chercher/decisions.md) | clos le 2026-11-06 |
| Affichage des decks | | [`lot-affichage-decks-plan.md`](lot-affichage-decks-plan.md), [`design-handoff/DECKS.md`](design-handoff/DECKS.md), [décisions](lots/07c-affichage-decks/decisions.md) | clos le 2026-11-07 |
| 8 : Analyse | | [`lot8-plan-analyse.md`](lot8-plan-analyse.md), [`design-handoff/LOT8.md`](design-handoff/LOT8.md), [décisions](lots/08-analyse/decisions.md) | clos le 2026-11-13 |
| 9 : Import VDB | | [`lot9-plan-import-vdb.md`](lot9-plan-import-vdb.md), [décisions](lots/09-import-vdb/decisions.md) | clos le 2026-11-17 |
| 11 : Déploiement | v1.0.0 | [`deploiement.md`](deploiement.md), [décisions](lots/11-deploiement/decisions.md) | référence |
| 12 : Consolidation | v1.1.0 | [`lot12-plan-consolidation.md`](lot12-plan-consolidation.md), [`design-handoff/LOT12.md`](design-handoff/LOT12.md), [décisions](lots/12-consolidation/decisions.md) | clos le 2026-11-21 |
| 13 : Partage | v1.2.0 | [`lot13-plan-partage.md`](lot13-plan-partage.md), [décisions](lots/13-partage/decisions.md) | clos le 2026-11-23 |
| 13b : Compte-rendu | v1.2.1 | [`lot-compte-rendu-plan.md`](lot-compte-rendu-plan.md), [`design-handoff/COMPTE-RENDU.md`](design-handoff/COMPTE-RENDU.md), [décisions](lots/13b-compte-rendu/decisions.md) | clos le 2026-11-27 |
| 13c : Retours d'usage | v1.2.2 | [`lot13c-retours-usage.md`](lot13c-retours-usage.md), [`design-handoff/COMPTE-RENDU-ECRAN.md`](design-handoff/COMPTE-RENDU-ECRAN.md), [décisions](lots/13c-retours-usage/decisions.md) | livré le 2026-11-28 |

Les Lots 0 à 2 n'ont pas de plan propre ; leurs décisions sont dans
[`lots/00-02-socle/decisions.md`](lots/00-02-socle/decisions.md). Le Lot 10 a été
retiré le 2026-11-17 ; la v1.1.1 (connexion par le nom) est une correction hors lot
([`lots/hors-lot/decisions.md`](lots/hors-lot/decisions.md), avec les autres
corrections hors lot).

## À venir

| Sujet | Document | Statut |
| --- | --- | --- |
| Inventaires (Lots 14 à 17) | [`lot-inventaires-plan.md`](lot-inventaires-plan.md) | proposition |
| Prendre au stock (Lot 15) | [`prendre-au-stock-plan.md`](prendre-au-stock-plan.md) | proposition, P6 ouvert |
| Synchronisation Archon | [`brief-archon.md`](brief-archon.md) | proposition, non commencé |

## Incidents

| Date | Document |
| --- | --- |
| 2026-09-29 | [Ligne de deck 100 % proxy refusée](issues/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md) |
| 2026-10-01 | [« Deck inconnu » après la suppression d'un deck](issues/2026-10-01-deck-inconnu-apres-suppression.md) |

## Références de QA

`qa-baselines/` : références CRAP (`crap/`, lues par les scripts et la CI),
recensements des `data-testid` (`testids-*.txt`) et captures d'écran par lot. Ses
chemins sont lus par du code : ne pas les déplacer sans mettre à jour
`backend/scripts/crap_report.py`, `frontend/scripts/crap-report.mjs`,
`scripts/run.ps1`, `scripts/run.sh` et la CI.
