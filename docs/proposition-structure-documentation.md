# Proposition : réorganiser la documentation

> Statut : proposition — principe adopté le 2026-11-28, étape 1 faite, étapes 2 à 5 en attente
> Lot : aucun
> Voir aussi : [README.md](README.md)

Relevés faits le 2026-11-28 sur la branche `claude/amazing-noether-une0bx`.
Principe, nommage des dossiers et emplacement du changelog tranchés le même jour
(§8) ; étape 1 faite le même jour, étapes 2 à 5 non lancées.

## 1. Constat

Chiffres relevés dans le dépôt (`wc -l`, `du -sh`, `grep`) :

| Constat | Mesure |
| --- | --- |
| `CLAUDE.md` est à la fois brief, référence, journal et feuille de route | 3392 lignes |
| dont l'en-tête « État actuel » | lignes 1 à 275 |
| dont le §11 « Décisions » | lignes 1012 à 2917, soit environ 1900 lignes, 46 blocs « Tranchées / Limites / Appliqué » |
| `docs/` est à plat : plans, briefs, contrat de sync, guide de déploiement, pistes, roadmap | 24 fichiers `.md` à la racine de `docs/` |
| Les plans de lot sont longs | 5 dépassent 1400 lignes (`lot-chercher-plan.md` : 2245) |
| Les handoffs mélangent Markdown, prototypes `.dc.html`, briefs, CSS, JS et captures | `docs/design-handoff/` : 21 Mo |
| Captures de QA | `docs/qa-baselines/` : 13 Mo |
| Chemins `docs/…` cités dans le dépôt | 624 occurrences dans 189 fichiers |
| `AGENTS.md` est en retard | il annonce encore « Lots 0 to 6 are delivered; Lot 7 next » |

Conséquences :

- **Lecture.** Pour savoir quelle règle vaut aujourd'hui, il faut lire une décision
  puis ses « *Amendé au Lot N* » et « *Soldé au Lot N* » dispersés plus loin (ex. :
  durée de session, Lot 6 puis Lot 12 ; ordre des types de bibliothèque, lot
  Affichage des decks puis 2026-11-23). L'état courant et l'historique sont mêlés.
- **Coût pour les assistants.** `CLAUDE.md` est chargé en entier à chaque session :
  les 1900 lignes du §11 et les 275 de l'en-tête pèsent sur chaque conversation,
  alors qu'elles ne servent qu'à une tâche sur un lot précis.
- **Repérage.** Rien dans un nom de fichier ne dit si un document est clos, en cours
  ou de référence ; un plan de lot et un guide toujours valable (`deploiement.md`,
  `lot3-sync-contrat.md`) sont rangés au même niveau. Le nom `lot3-sync-contrat.md`
  cache qu'il décrit le contrat de `/sync` jusqu'au Lot 13.
- **Dispersion d'un lot.** Le Lot 8 vit dans `docs/lot8-plan-analyse.md`,
  `docs/design-handoff/LOT8.md`, `LOT8-README.md`, `lot8-brief-claude-design.md`,
  `lot8-data.js`, deux `.dc.html` « Bilan » et le §11 de `CLAUDE.md`.

## 2. Principe

Séparer trois natures de texte, qui n'ont ni le même lecteur ni la même durée de vie :

1. **Référence** : ce qui est vrai aujourd'hui, réécrit en place quand ça change,
   sans « amendé au lot N ». C'est ce qu'on lit pour coder.
2. **Historique** : plans, décisions et limites d'un lot, figés à sa clôture. On ne
   les réécrit plus ; une décision remplacée y reste, avec un lien vers la référence.
3. **Pilotage** : feuille de route, pistes, journal des versions.

`CLAUDE.md` ne garde que ce qu'un assistant doit savoir avant toute tâche, et un
index vers le reste.

## 3. Arborescence cible

```text
CLAUDE.md                     ← ~300 lignes : objectif, stack, conventions, commandes,
                                pièges, index de docs/ (§4 ci-dessous)
AGENTS.md                     ← renvoi vers CLAUDE.md, sans état de lot à tenir à jour
README.md                     ← mentionne docs/CHANGELOG.md et docs/README.md
docs/
├─ README.md                  ← index : quoi lire selon ce qu'on cherche
├─ CHANGELOG.md               ← une section par version (v1.0.0 … v1.2.2), tirée de
│                               l'en-tête actuel de CLAUDE.md et des « Appliqué le … »
├─ reference/                 ← état courant, tenu à jour
│  ├─ regles-vtes.md          ← §5 de CLAUDE.md
│  ├─ modele-donnees.md       ← §6 (tables, révisions Alembic, invariants)
│  ├─ contrat-api.md          ← §7 (routes, auth, conventions de contrat)
│  ├─ sync.md                 ← lot3-sync-contrat.md, renommé
│  ├─ offline.md              ← lien vers frontend/src/offline/README.md (resté près du code)
│  ├─ deploiement.md          ← inchangé
│  ├─ qa-crap.md              ← inchangé
│  └─ limites-connues.md      ← les limites encore ouvertes, regroupées (aujourd'hui
│                               éparpillées dans 15 blocs « Limites connues »)
├─ roadmap.md                 ← §12 de CLAUDE.md, fusionné avec roadmap-v2-proposition.md
├─ pistes-evolution.md        ← inchangé
├─ lots/                      ← historique, un dossier par lot, dans l'ordre de livraison
│  ├─ lot3-sync/
│  ├─ lot4-inventaire/        ← plan.md + lot4b-acquisition-depuis-deck.md
│  ├─ lot5-design-mobile/      ← plan.md, decisions.md, handoff/ (MOBILE.md)
│  ├─ lot5bis-design-bureau/
│  ├─ lot5c-symetrie/
│  ├─ lot6-comptes/
│  ├─ lot7-parties/           ← plan.md, decisions.md, handoff/ (LOT7.md, brief, .dc.html)
│  ├─ chercher/               ← plan.md, brief.md, decisions.md, handoff/
│  ├─ affichage-decks/
│  ├─ lot8-analyse/
│  ├─ lot9-import-vdb/         ← plan.md, decisions.md, captures/ (ex-qa-baselines/lot9-*)
│  ├─ lot11-deploiement/
│  ├─ lot12-consolidation/
│  ├─ lot13-partage/
│  ├─ compte-rendu/
│  ├─ v1.2.2/
│  └─ a-venir/                ← inventaires, prendre-au-stock, brief-archon
├─ incidents/                 ← ex-issues/ (évite la confusion avec les issues GitHub)
├─ design/
│  ├─ README.md               ← index des handoffs, ex-design-handoff/README.md
│  ├─ nocturne/               ← design system, inchangé
│  └─ prototypes/             ← Gurchon Hall*.dc.html, support.js, partagés entre lots
└─ qa-baselines/              ← inchangé (chemins lus par crap_report.py, crap-report.mjs,
                                testid-census.mjs et la CI)
```

Dans chaque dossier de lot, les mêmes noms : `plan.md`, `decisions.md` (le bloc du
§11 qui le concerne, « Tranchées », « Appliqué » et « Limites » à la clôture),
`brief.md` s'il y en a un, `handoff/`, `captures/`. On sait où regarder sans
connaître le lot.

Les dossiers gardent le nom de l'objectif du lot, comme aujourd'hui (`chercher`,
`compte-rendu`, `lot8-analyse`), sans préfixe d'ordre (décision du 2026-11-28) ;
l'ordre de livraison se lit dans `docs/README.md` et `CHANGELOG.md`. Les lots 0 à 2 n'ont pas de document propre : leurs décisions vont dans
`lots/lot0-2-socle/decisions.md`.

## 4. En-tête commun

Chaque document de `docs/` commence par trois lignes :

```markdown
> Statut : référence | clos le 2026-11-23 | en cours | proposition
> Lot : 13 — Partage (v1.2.0)
> Voir aussi : ../../reference/contrat-api.md
```

Un document clos qui contient une décision remplacée depuis le dit à l'endroit voulu,
par un lien vers la référence plutôt que par une réécriture.

## 5. Ce que devient CLAUDE.md

| Section actuelle | Devient |
| --- | --- |
| En-tête « État actuel » (275 lignes) | 10 lignes : version en production, lot en cours, lien vers `docs/CHANGELOG.md` |
| Commandes, « Avant de lancer Alembic », piège du 2026-09-29 | restent, raccourcis (l'historique de la base de développement part dans `lots/lot8-analyse/decisions.md`) |
| §1 à §4, §8 à §10 | restent |
| §5, §6, §7 | un paragraphe chacun + lien vers `docs/reference/` |
| §11 | une règle : « les décisions d'un lot sont dans `docs/lots/<lot>/decisions.md` ; ce qui vaut aujourd'hui est dans `docs/reference/` » |
| §12 | 15 lignes : lots à venir, lien vers `docs/roadmap.md` |

Les skills (`.claude/skills/*/SKILL.md`) et agents qui citent le §5, §6 ou §7
pointent alors vers le fichier de référence correspondant, qu'ils ne chargent que
quand ils en ont besoin.

## 6. Migration proposée, par étapes indépendantes

Chaque étape est une PR à part, revue seule, et laisse le dépôt cohérent.

1. **Index et en-têtes, sans rien déplacer** (*fait le 2026-11-28*). `docs/README.md`, en-tête de statut
   sur les 24 fichiers, `AGENTS.md` réduit à un renvoi. Aucun risque.
2. **Références.** Écrire `docs/reference/` à partir des §5, §6, §7 et des
   amendements dispersés au §11, en version « état courant ». C'est l'étape qui
   demande du soin : chaque règle doit être relue contre le code (par exemple
   `vtes_rules.py`, `schemas/`, `migrations/versions/`), pas seulement recopiée.
3. **Découpage du §11** en `lots/*/decisions.md`, texte recopié tel quel, puis
   `CLAUDE.md` allégé (§5) ; création de `docs/CHANGELOG.md`, mentionné dans le
   `README.md` racine, et ajout d'une ligne au changelog dans la checklist de
   `deploiement.md`.
4. **Déplacements** par `git mv` (l'historique Git des fichiers suit avec
   `git log --follow`), puis réécriture des chemins par un script : 624 occurrences
   dans 189 fichiers, dont des commentaires dans le code, les scripts, la CI et
   `ops/fetch_backups.sh`. `docs/qa-baselines/` ne bouge pas, ce qui évite de
   toucher `DEFAULT_BASELINE` de `backend/scripts/crap_report.py` et ses jumeaux.
5. **Garde-fou en CI** : un petit script qui vérifie que tout lien relatif et tout
   chemin `docs/…` cité existe, pour que la structure ne se dégrade pas.

## 7. Risques et coûts

- **Liens cassés** dans les PR, issues et commentaires GitHub déjà publiés : ils
  visent l'ancien chemin sur `main`. Un lien vers un commit précis reste bon ; un
  lien vers `main` tombera. Je ne sais pas combien il y en a ; à relever avant
  l'étape 4 (`search/issues` de l'API GitHub).
- **Étape 2 coûteuse** : réécrire en état courant demande de résoudre chaque
  « amendé / soldé », et une erreur y serait pire qu'aujourd'hui, puisque la
  référence ferait foi. Elle mérite une relecture par l'agent architecte-contrat.
- **Poids binaire** (34 Mo de captures et prototypes) : déplacer ne réduit rien ;
  sortir les captures du dépôt (Git LFS, release) est une question à part, non
  incluse ici.

## 8. Points tranchés

Par l'utilisateur, le 2026-11-28 :

1. Principe référence / historique / pilotage : **adopté**.
2. Dossiers de lots : **noms d'objectif** (`chercher`, `compte-rendu`…), sans
   numéro d'ordre.
3. Changelog : **`docs/CHANGELOG.md`**, avec une mention dans le `README.md`
   racine. Aucun outil du dépôt ne lit ce fichier (relevé du 2026-11-28).
4. Étapes : **l'étape 1 seule**, faite le 2026-11-28 ; les suivantes attendent une
   décision.

## 9. Étape 1, faite le 2026-11-28

- `docs/README.md` : index par nature (référence, pilotage, lots, à venir,
  incidents, QA).
- En-tête `Statut` / `Lot` / `Voir aussi` sur les 24 documents de `docs/`, les deux
  incidents et cette proposition. Les statuts reprennent les dates de clôture de
  CLAUDE.md ; un lot sans date de clôture écrite est dit « clos » sans date.
- `AGENTS.md` : renvoi vers CLAUDE.md et `docs/README.md`, conventions durables
  seulement ; l'état des lots (« Lot 7 next ») et l'objectif de portage vers Barrin,
  abandonné le 2026-11-17, en sont retirés.
- `README.md` racine : lien vers `docs/README.md`. La mention du changelog viendra
  avec sa création, à l'étape 3, pour ne pas pointer vers un fichier absent.
- Écart relevé, non corrigé : `lot-affichage-decks-plan.md` dit le lot clos le
  2026-11-06, CLAUDE.md §11 et §12 le 2026-11-07. L'en-tête cite les deux.
