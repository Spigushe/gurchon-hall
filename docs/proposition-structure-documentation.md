# Proposition : réorganiser la documentation

> Statut : proposition, principe adopté le 2026-11-28, étapes 1 à 5 faites
> Lot : aucun
> Voir aussi : [README.md](README.md)

Relevés faits le 2026-11-28 sur la branche `claude/amazing-noether-une0bx`.
Principe, nommage des dossiers (revu le même jour) et emplacement du changelog tranchés le même jour
(§8) ; étape 1 faite le même jour, étapes 2 à 5 non lancées.

## 1. Constat

Chiffres relevés dans le dépôt (`wc -l`, `du -sh`, `grep`) :

| Constat | Mesure |
| --- | --- |
| `CLAUDE.md` est à la fois brief, référence, journal et feuille de route | 3392 lignes |
| dont l'en-tête « État actuel » | lignes 1 à 275 |
| dont la section « Décisions » | lignes 1012 à 2917, soit environ 1900 lignes, 46 blocs « Tranchées / Limites / Appliqué » |
| `docs/` est à plat : plans, briefs, contrat de sync, guide de déploiement, pistes, roadmap | 24 fichiers `.md` à la racine de `docs/` |
| Les plans de lot sont longs | 5 dépassent 1400 lignes (`lot-chercher-plan.md` : 2245) |
| Les handoffs mélangent Markdown, prototypes `.dc.html`, briefs, CSS, JS et captures | `docs/design/` : 21 Mo |
| Captures de QA | `docs/qa-baselines/` : 13 Mo |
| Chemins `docs/…` cités dans le dépôt | 624 occurrences dans 189 fichiers |
| `AGENTS.md` est en retard | il annonce encore « Lots 0 to 6 are delivered; Lot 7 next » |

Conséquences :

- Lecture. Pour savoir quelle règle vaut aujourd'hui, il faut lire une décision
  puis ses « *Amendé au Lot N* » et « *Soldé au Lot N* » dispersés plus loin (ex. :
  durée de session, Lot 6 puis Lot 12 ; ordre des types de bibliothèque, lot
  Affichage des decks puis 2026-11-23). L'état courant et l'historique sont mêlés.
- Coût pour les assistants. `CLAUDE.md` est chargé en entier à chaque session :
  les 1900 lignes de la section « Décisions » et les 275 de l'en-tête pèsent sur chaque conversation,
  alors qu'elles ne servent qu'à une tâche sur un lot précis.
- Repérage. Rien dans un nom de fichier ne dit si un document est clos, en cours
  ou de référence ; un plan de lot et un guide toujours valable (`deploiement.md`,
  `lot3-sync-contrat.md`) sont rangés au même niveau. Le nom `lot3-sync-contrat.md`
  cache qu'il décrit le contrat de `/sync` jusqu'au Lot 13.
- Dispersion d'un lot. Le Lot 8 vit dans `docs/lots/08-analyse/plan.md`,
  `docs/lots/08-analyse/handoff/LOT8.md`, `LOT8-README.md`, `lot8-brief-claude-design.md`,
  `lot8-data.js`, deux `.dc.html` « Bilan » et la section « Décisions » de `CLAUDE.md`.

## 2. Principe

Séparer trois natures de texte, qui n'ont ni le même lecteur ni la même durée de vie :

1. Référence : ce qui est vrai aujourd'hui, réécrit en place quand ça change,
   sans « amendé au lot N ». C'est ce qu'on lit pour coder.
2. Historique : plans, décisions et limites d'un lot, figés à sa clôture. On ne
   les réécrit plus ; une décision remplacée y reste, avec un lien vers la référence.
3. Pilotage : feuille de route, pistes, journal des versions.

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
│  ├─ sync.md                 ← suivi de `/sync`, tenu à chaque release (lot3-sync-contrat.md
│  │                            reste le document du Lot 3)
│  ├─ offline.md              ← lien vers frontend/src/offline/README.md (resté près du code)
│  ├─ deploiement.md          ← inchangé
│  ├─ qa-crap.md              ← inchangé
│  └─ limites-connues.md      ← les limites encore ouvertes, regroupées (aujourd'hui
│                               éparpillées dans 15 blocs « Limites connues »)
├─ roadmap.md                 ← section « Roadmap » de CLAUDE.md, fusionnée le 2026-11-29 avec
│                               roadmap-v2-proposition.md et pistes-evolution.md (§18)
├─ lots/                      ← historique, un dossier par lot, dans l'ordre de livraison
│  ├─ 03-sync/
│  ├─ 04-inventaire/          ← plan.md + 04b-acquisition-depuis-deck.md
│  ├─ 05-design-mobile/       ← plan.md, decisions.md, handoff/ (MOBILE.md)
│  ├─ 05bis-design-bureau/
│  ├─ 05c-symetrie/
│  ├─ 06-comptes/
│  ├─ 07-parties/             ← plan.md, decisions.md, handoff/ (LOT7.md, brief, .dc.html)
│  ├─ 07b-chercher/           ← plan.md, brief.md, decisions.md, handoff/
│  ├─ 07c-affichage-decks/
│  ├─ 08-analyse/
│  ├─ 09-import-vdb/          ← plan.md, decisions.md, captures/ (ex-qa-baselines/lot9-*)
│  ├─ 11-deploiement/
│  ├─ 12-consolidation/
│  ├─ 13-partage/
│  ├─ 13b-compte-rendu/
│  ├─ 13c-retours-usage/
│  ├─ hors-lot/               ← corrections hors lot (2026-09-29, 2026-10-01, score CRAP,
│  │                            v1.1.1), ajouté à l'étape 3
│  └─ a-venir/                ← inventaires, prendre-au-stock, brief-archon
├─ incidents/                 ← ex-issues/ (évite la confusion avec les issues GitHub)
├─ design/
│  ├─ README.md               ← index des handoffs, ex-design-handoff/README.md
│  ├─ nocturne/               ← design system, inchangé
│  └─ prototypes/             ← Gurchon Hall*.dc.html, support.js, partagés entre lots
└─ qa-baselines/              ← inchangé (chemins lus par crap_report.py, crap-report.mjs,
                                testid-census.mjs et la CI)
```

Dans chaque dossier de lot, les mêmes noms : `plan.md`, `decisions.md` (le bloc de la
section « Décisions » qui le concerne, « Tranchées », « Appliqué » et « Limites » à la clôture),
`brief.md` s'il y en a un, `handoff/`, `captures/`. On sait où regarder sans
connaître le lot.

Les numéros suivent l'ordre réel de livraison (Chercher et Affichage des decks sont
passés entre les Lots 7 et 8, Compte-rendu après le Lot 13), pour que `ls` donne la
chronologie ; le nom de l'objectif suit le numéro (`07b-chercher`). Les lots 0 à 2
n'ont pas de document propre : leurs décisions vont dans
`lots/00-02-socle/decisions.md`.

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
| Commandes, « Avant de lancer Alembic », piège du 2026-09-29 | restent, raccourcis (l'historique de la base de développement part dans `lots/08-analyse/decisions.md`) |
| §1 à §4, §8 à §10 | restent |
| §5, §6, §7 | un paragraphe chacun + lien vers `docs/reference/` |
| « Décisions » | une règle : « les décisions d'un lot sont dans `docs/lots/<lot>/decisions.md` ; ce qui vaut aujourd'hui est dans `docs/reference/` » |
| « Roadmap » | 15 lignes : lots à venir, lien vers `docs/roadmap.md` |

Les skills (`.claude/skills/*/SKILL.md`) et agents qui citent le §5, §6 ou §7
pointent alors vers le fichier de référence correspondant, qu'ils ne chargent que
quand ils en ont besoin.

## 6. Migration proposée, par étapes indépendantes

Chaque étape est une PR à part, revue seule, et laisse le dépôt cohérent.

1. Index et en-têtes, sans rien déplacer (*fait le 2026-11-28*). `docs/README.md`, en-tête de statut
   sur les 24 fichiers, `AGENTS.md` réduit à un renvoi. Aucun risque.
2. Références (*faite le 2026-11-28*, §12). Écrire `docs/reference/` à partir des §5, §6, §7 et des
   amendements dispersés dans la section « Décisions », en version « état courant ». C'est l'étape qui
   demande du soin : chaque règle doit être relue contre le code (par exemple
   `vtes_rules.py`, `schemas/`, `migrations/versions/`), pas seulement recopiée.
3. Découpage de la section « Décisions » (*fait le 2026-11-28*, §13) en `lots/*/decisions.md`, texte recopié tel quel, puis
   `CLAUDE.md` allégé (§5) ; création de `docs/CHANGELOG.md`, mentionné dans le
   `README.md` racine, et ajout d'une ligne au changelog dans la checklist de
   `deploiement.md`.
4. Déplacements (*faits le 2026-11-29*, §15) par `git mv` (l'historique Git des fichiers suit avec
   `git log --follow`), puis réécriture des chemins par un script : 624 occurrences
   dans 189 fichiers, dont des commentaires dans le code, les scripts, la CI et
   `ops/fetch_backups.sh`. `docs/qa-baselines/` ne bouge pas, ce qui évite de
   toucher `DEFAULT_BASELINE` de `backend/scripts/crap_report.py` et ses jumeaux.
5. Garde-fou en CI (*fait le 2026-11-29*, §17) : un petit script qui vérifie que tout lien relatif et tout
   chemin `docs/…` cité existe, pour que la structure ne se dégrade pas.

## 7. Risques et coûts

- Liens cassés dans les PR, issues et commentaires GitHub déjà publiés : ils
  visent l'ancien chemin sur `main`. Un lien vers un commit précis reste bon ; un
  lien vers `main` tombera. Je ne sais pas combien il y en a ; à relever avant
  l'étape 4 (`search/issues` de l'API GitHub).
- Étape 2 coûteuse : réécrire en état courant demande de résoudre chaque
  « amendé / soldé », et une erreur y serait pire qu'aujourd'hui, puisque la
  référence ferait foi. Elle mérite une relecture par l'agent architecte-contrat.
- Poids binaire (34 Mo de captures et prototypes) : déplacer ne réduit rien ;
  sortir les captures du dépôt (Git LFS, release) est une question à part, non
  incluse ici.

## 8. Points tranchés

Par l'utilisateur, le 2026-11-28 :

1. Principe référence / historique / pilotage : **adopté**.
2. Dossiers de lots : **numérotés dans l'ordre de livraison, suivis du nom de
   l'objectif** (`07b-chercher`, `13b-compte-rendu`). L'utilisateur avait d'abord
   choisi les noms d'objectif seuls, puis est revenu le même jour à cette version.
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
- Écart relevé : `lot-affichage-decks-plan.md` disait le lot clos le 2026-11-06,
  les sections « Décisions » et « Roadmap » de CLAUDE.md le 2026-11-07. L'utilisateur a retenu le 2026-11-07, corrigé
  dans le plan le 2026-11-28.

## 10. Analyse de l'étape 2, avant toute modification (2026-11-28)

But : relever, avant d'écrire `docs/reference/`, ce que les §5, §6 et §7 de
CLAUDE.md et `lot3-sync-contrat.md` disent de faux, d'incomplet ou de daté par
rapport au code. Rien n'a été modifié. Chaque constat cite la source qui le
fonde.

### 10.1 Vérifié, conforme

| Affirmation de CLAUDE.md | Source vérifiée |
| --- | --- |
| 71 opérations sur 45 chemins, contrat en 1.2.2 | `contracts/openapi.json` (`paths`, `info.version`) |
| 19 révisions, tête `f7a3c9e1b5d2` | `backend/migrations/versions/` : 19 fichiers, chaîne linéaire de `a59a3613de12` à `f7a3c9e1b5d2` |
| 32 tables, toutes décrites au tableau du §6 | 32 `__tablename__` dans `backend/app/models/`, chacune nommée dans le tableau |
| 20 types d'opérations `/sync` | enum `SyncOperationType` du contrat, mêmes 20 valeurs |
| `UserRead` porte `display_name` | schéma `UserRead` du contrat |
| Débits par défaut : 5/min (connexion, inscription, mot de passe), 20/min (VDB), 60/min (listes, comptes-rendus) | `backend/app/services/rate_limit.py` |
| Sessions : 14 jours sans usage, 90 jours au plus | `DEFAULT_SESSION_IDLE_DAYS`, `DEFAULT_SESSION_MAX_DAYS = 90` |
| Crypte ≥ 12, bibliothèque 60 à 90, GW à 2 VP, finale à 5, multi interdit aux trois championnats | constantes de `backend/app/services/vtes_rules.py` (l. 44-46, 228-244) |
| Seuils du GW certain (2 / 2,5 / 2,5 / 3,5) | docstring de `certain_game_win`, identique au §5 |
| `/vdb`, `/listes`, `/comptes-rendus` hors du service worker | `API_ROUTE_PREFIXES`, `frontend/src/offline/apiRoutes.ts` |
| Matrice d'autorisation : toute route sous session y figure | `_PROTECTED_ROUTES` (58 entrées) = les 59 opérations à session du contrat, moins `POST /deconnexion`, à session facultative |
| `report` dans `tournament.update` (`update`, `delete`, deux cases) | schémas `TournamentUpdate` et `TournamentReportRequest` |

### 10.2 Écarts factuels

1. Format de l'export : la ligne `GET /moi/export` du §7 dit
   « `format_version` 2 depuis le Lot 13 ». Le code est à 3
   (`ACCOUNT_EXPORT_FORMAT_VERSION = 3`, `backend/app/schemas/account_export.py:52`)
   et le schéma porte `tournament_reports`. La section « Décisions » (lot Compte-rendu) dit bien
   « forme 3 » : seule la ligne du §7 n'a pas suivi.
2. Routes publiques : le paragraphe « Authentification et cloisonnement » du
   §7 cite comme publiques `/health`, le catalogue, `GET /listes/{token}` et les
   trois routes d'authentification. Il omet `GET /comptes-rendus/{token}` et
   `GET /comptes-rendus/{token}/versions/{number}`, publiques au contrat (aucun
   schéma de sécurité) et décrites comme telles dans le tableau du même §7.
3. Routes sous session : le même paragraphe énumère les routes protégées lot
   par lot jusqu'au Lot 13 et s'arrête à « matrice à 62 opérations ». Il manque
   les six opérations du compte-rendu sous session et `PATCH /moi` ; le contrat
   compte aujourd'hui 59 opérations sous session, la matrice 58 entrées.
4. Contrat de `/sync` (`lot3-sync-contrat.md`) : ses sections s'arrêtent au
   Lot 9. Il n'y est rien dit de ce que `/sync` a gagné depuis, que décrit la
   section « Décisions » : la suppression d'un deck qui fait tomber ses liens vivants dans la même
   transaction (Lot 13, P5) ; le champ `report` de `tournament.update`, la version
   coupée dans l'ordre de la file, le refus de `tournament.delete` tant qu'un
   compte-rendu existe (lot Compte-rendu) ; la case `include_my_notes` (v1.2.2).
   Le mot `report` n'apparaît pas dans le fichier.
5. Avertissement du §5 périmé : l'introduction demande de vérifier « les
   points **[à confirmer]** » ; le §5 n'en porte plus aucun. Le seul encore marqué
   est au §6 (énumération réelle des langues).

### 10.3 Écarts de forme (vrais, mais écrits comme un historique)

- §6, révisions : les 19 révisions sont racontées en un seul texte d'environ
  120 lignes, où se mêlent des propriétés durables (montée hors ligne ou non,
  garde de la descente) et de l'histoire (dates d'application en production). Une
  référence les donnerait en tableau : identifiant, R*n*, lot, effet, `--sql` en
  montée, garde en descente, date d'application en production.
- §6, tableau des tables : ses cellules portent « Depuis le Lot 6 : »,
  « Depuis le Lot 8 : », « jamais repoussé, jusqu'au Lot 12 ». Une référence dit
  l'état actuel et renvoie au lot pour l'histoire.
- §7, paragraphes par lot : « Le lot Chercher… reste à 49 opérations »,
  « Le Lot 8… 51 », « Le Lot 9… 52 », « Le Lot 12… 57 », « Le Lot 13… 62 »,
  « Les huit types d'opérations ne changent pas » (Lot 6). Chacun était juste à sa
  date ; mis bout à bout, ils donnent l'impression d'un compte qui s'arrête au
  Lot 13, et rien n'est écrit pour le compte-rendu (dont l'ajout de
  `/comptes-rendus` à `API_ROUTE_PREFIXES`) ni pour la v1.2.2.
- §5 mêle règles VEKN et conventions de l'outil : score, GW, tournoi et
  mono/multi viennent du règlement ; versions jouées, archétypes, positions à la
  table, secte dérivée du texte et choix de version à l'import sont des décisions
  de l'utilisateur. Le §5 le dit au cas par cas ; une référence les séparerait en
  deux parties.
- Conventions hors §5 à §7, à rapatrier : l'ordre des types de bibliothèque
  de VDB (amendement du 2026-11-23, rangé dans la section « Décisions » sous le lot Affichage des decks)
  vaut pour toutes les decklists, exports et comptes-rendus, et n'apparaît que
  là.

### 10.4 Non vérifié par cette analyse

Je ne sais pas encore si ces points sont exacts ; ils demandent une lecture du
code au moment d'écrire la référence, pas seulement des constantes :

- le détail des cinq règles de légalité, du contrôle de mono-deck et du deck de
  finale (fonctions de `vtes_rules.py` au-delà des constantes) ;
- pour chaque révision, les affirmations « se rend hors ligne » et « refuse de
  descendre si… » (lecture de chaque fichier de migration) ;
- route par route, les codes d'erreur du tableau du §7 (contrat, `responses`) ;
- les nombres de tests de l'en-tête de CLAUDE.md (hors §5 à §7).

### 10.5 À trancher avant d'écrire

1. Corriger d'abord les écarts 1 à 3 et 5 dans CLAUDE.md tel qu'il est, par une
   petite PR, pour que la référence parte d'un texte juste ? Ou les corriger
   seulement dans `docs/reference/` ?
2. `reference/sync.md` : récrire en état courant (Lots 3 à v1.2.2), en laissant
   `lot3-sync-contrat.md` comme document clos du Lot 3 ; ou compléter
   `lot3-sync-contrat.md` par trois sections (Lot 13, Compte-rendu, v1.2.2) et le
   renommer plus tard ?
3. `regles-vtes.md` en deux parties, « Règles VEKN » et « Conventions de l'outil » ?
4. Révisions en tableau, comme proposé en 10.3 ?

## 11. Décisions sur l'analyse de l'étape 2 (2026-11-28)

Écarts :

1. Export : `format_version` vaut 3 depuis la v1.2.1 (commit `3f9d1e0`) ; la v1.2.2
   y a ajouté `display_name` (release notes : « L'export complet du compte contient
   le nom à afficher ») sans changer le numéro (commit `7d71829`, descriptif du
   champ). Ligne du §7 corrigée en ce sens.
2. et 3. Listes des routes publiques et sous session corrigées au §7 ; suivi global
   dans `docs/reference/routes.md`, tiré du contrat.
4. Suivi de `/sync` dans un fichier dédié, `docs/reference/sync.md`, tenu à chaque
   release ; `lot3-sync-contrat.md` remis à son état de la fin du Lot 3.
5. Introduction du §5 close. Langues en usage : français, anglais, espagnol,
   allemand, portugais brésilien, latin, plus « autre » ; liste ouverte.

Points tranchés : corrections commitées d'abord sur la branche, puis suite de
l'étape 2 ; `regles-vtes.md` en deux parties ; révisions en tableau.

## 12. Étape 2, faite le 2026-11-28

Commits sur la branche, dans l'ordre :

1. Corrections de CLAUDE.md (export, routes publiques et sous session,
   introduction du §5, langues) et `docs/reference/routes.md`, tiré du contrat.
2. `docs/reference/sync.md` (texte accumulé de `lot3-sync-contrat.md` du Lot 3 au
   Lot 9, plus un état en v1.2.2, un journal des évolutions par version et les
   sections Lot 12, Lot 13, Compte-rendu et v1.2.2, vérifiées dans le code) ;
   `lot3-sync-contrat.md` remis à son contenu du commit `d98f6c6`, sa seule
   version d'avant le Lot 4 ; renvois du code, des tests et de CLAUDE.md vers
   `sync.md`, sauf ceux qui parlent du brief du Lot 3.
3. `regles-vtes.md` (règles VEKN, puis conventions de l'outil),
   `modele-donnees.md` (révisions en tableau, colonnes `--sql` mesurées) et
   `contrat-api.md` ; renvoi en tête des §5, §6 et §7 de CLAUDE.md, dont le texte
   reste en place jusqu'à l'étape 3.

Vérifié contre le code en écrivant : constantes et fonctions de
`vtes_rules.py`, borne de 2 à 6 joueurs (`MAX_TABLE_SIZE`), longueur des codes de
langue, `revoke_live_shares`, `apply_request` et `delete_tournament` du
compte-rendu, recette d'empreinte (`exclude_unset`), compression (1000 octets,
niveau 6), montée et descente hors ligne de chaque révision. Non vérifié :
chaque garde de descente rejouée sur une base peuplée, et le détail des codes
d'erreur ligne par ligne du tableau du §7, repris tel quel (les codes déclarés
sont dans `routes.md`, tirés du contrat).

## 13. Étape 3, faite le 2026-11-28

- La section « Décisions » de CLAUDE.md est découpée en 18 fichiers `docs/lots/<lot>/decisions.md`,
  texte recopié tel quel, ligne à ligne (un contrôle du script vérifie que chaque
  ligne de la section est allée dans un fichier et un seul). Les quatre corrections hors
  lot (2026-09-29, 2026-10-01, score CRAP du 2026-11-02, connexion par le nom de la
  v1.1.1) vont dans `lots/hors-lot/`, dossier que l'arborescence ne prévoyait pas.
- L'historique de la base de développement, tiré de l'en-tête, va en annexe de
  `lots/08-analyse/decisions.md`.
- La section « Roadmap » est recopiée telle quelle dans `docs/roadmap.md`.
- `docs/CHANGELOG.md` est créé (v1.0.0 à v1.2.2), mentionné dans le `README.md`
  racine ; `docs/reference/deploiement.md` gagne une section « Après chaque mise en
  production », qui demande l'entrée du changelog.
- CLAUDE.md passe de 3410 à environ 400 lignes. Il garde l'état actuel, les
  commandes, l'avertissement Alembic, le piège du 2026-09-29, les routes clientes,
  les §1 à §4 et §8 à §10 ; les §5 à §7 sont résumés avec un renvoi à
  `docs/reference/` ; la section « Décisions » dit où sont les décisions et garde sept pièges à
  connaître avant de coder ; la section « Roadmap » résume la suite.
- Agents, skills, `AGENTS.md`, `README.md` et `docs/README.md` pointent vers les
  nouveaux fichiers.

Laissé pour l'étape 4 : environ 90 fichiers (code, tests, docs) citent encore
« CLAUDE.md §11 » ou « §12 ». Ces renvois mènent à la section « Décisions » actuelle, qui dit où
chercher, et la version complète reste au commit `5376a8c`. `contracts/openapi.json`
et `schema.d.ts` en contiennent aussi, tirés des docstrings : les changer demande
de régénérer le contrat.

## 14. Relecture des documents clos (2026-11-29)

À la demande de l'utilisateur, les documents clos (plans et briefs de lot,
`decisions.md`, brief du Lot 3, incidents, handoffs de design) passent aussi par la
skill `ecriture-naturelle`, sur la forme seulement : exception voulue au principe
« un document clos est figé », qui vaut désormais pour le fond. 357 tirets
cadratins remplacés (deux-points, virgule, parenthèses, selon le cas ; ponctuation
anglaise dans `MOBILE.md`), et le gras retiré de 284 puces dont l'intitulé était une
phrase entière. Restent volontairement les tirets des libellés d'interface entre
« », des noms de cartes (« Bang Nakh — Tiger's Claws ») et du nom « Nocturne —
Gurchon Hall », ainsi que les cases vides de tableau. Les mots de la liste à éviter
relevés dans ces documents sont au sens propre (« soulignement », « l'essentiel »)
et n'ont pas été changés.

## 15. Étape 4, faite le 2026-11-29

Avant de déplacer : aucun corps de PR ne pointe vers un fichier de `docs/` par une
adresse GitHub absolue (relevé sur les 30 PR que la recherche rend pour « docs »).
Les commentaires d'issues et de PR n'ont pas été relevés.

Déplacements, tous par `git mv` (l'historique suit avec `git log --follow`) :

- `deploiement.md` et `qa-crap.md` vont dans `reference/` ;
- chaque plan devient `lots/<lot>/plan.md`, chaque brief `lots/<lot>/brief.md`
  (le brief du Lot 3 devient `lots/03-sync/brief.md`, celui du lot Chercher
  `lots/07b-chercher/brief.md`), le plan du Lot 4b reste à côté de celui du Lot 4 ;
- les spécifications de Claude Design et leurs briefs vont dans
  `lots/<lot>/handoff/` (`COMPTE-RENDU-ECRAN.md` avec la v1.2.2, dont il est le
  handoff), avec une ligne qui dit où sont les prototypes ;
- `design-handoff/` devient `design/`, avec ce qui reste : prototypes, captures,
  `nocturne/`, `sources/`, `support.js` ;
- `issues/` devient `incidents/` ;
- les plans des Lots 14 et suivants, de « Prendre au stock » et le brief Archon
  vont dans `lots/a-venir/`.

Écarts à l'arborescence du §3 : pas de `design/prototypes/` (les prototypes
chargent `./support.js` et `nocturne/styles.css` par des chemins relatifs, et
`../../frontend/…` pour une icône, qui tiennent dans `design/`) ; les captures
restent dans `qa-baselines/` (les scripts de capture y écrivent) ;
`reference/offline.md` n'est pas créé (l'index pointe directement sur
`frontend/src/offline/README.md`) ; `reference/limites-connues.md` n'est pas écrit,
il demanderait de trier une à une les limites encore ouvertes.

Réécriture : les liens Markdown relatifs ont été recalculés depuis la nouvelle place
de chaque fichier, et les chemins `docs/…` cités dans le code, les tests, les
scripts, la CI et la documentation ont été remplacés (194 fichiers), sauf dans les
migrations Alembic. Une docstring de schéma (`DeckCardCreate`) citait le plan du
Lot 4b : `contracts/openapi.json` et `schema.d.ts` ont été régénérés pour cette seule
description (`export_openapi.py`, `npm run generate:client`), et quatre lignes
Python recoupées pour `ruff`. Vérifié : `ruff check`, `export_openapi.py --check`,
les tests du contrat et du client, `npm run lint`, `tsc`. Restent volontairement
l'ancien nom `docs/design-handoff-mobile/`, d'avant le Lot 5bis, que les plans des
Lots 5 et 5bis expliquent déjà, et le chemin `docs/issues/…` du message d'erreur de
la migration `f3a91c47b2de`, qu'on ne modifie pas.

Les renvois « CLAUDE.md §11 » et « §12 » (environ 250, surtout dans des documents
clos) ne sont pas réécrits : une règle de lecture, dans la section « Décisions » de CLAUDE.md et dans
l'index, dit qu'ils visent CLAUDE.md au commit `5376a8c`.

## 16. Les trois points laissés à l'étape 4, corrigés le 2026-11-29

1. L'ancien nom `docs/design-handoff-mobile/` est remplacé par la place actuelle des
   fichiers dans les plans des Lots 4, 5 et 5bis. La section « Étape 15 » du plan du
   Lot 5bis garde les noms de l'époque, qu'elle décrit ; le passage du script de
   l'étape 4 y avait écrit `docs/design/` à la place de `docs/design-handoff/`, ce
   qui faussait le récit du renommage, et c'est rétabli.
2. La migration `f3a91c47b2de` cite `docs/incidents/…` dans sa docstring et dans le
   message de refus de sa descente. Seul du texte change, rien du schéma.
3. 282 renvois aux sections « Décisions » ou « Roadmap » de CLAUDE.md sont réécrits vers le `decisions.md`
   du lot qu'ils citent (« §11 Lot 4 », « § 11, Lot 6 »), la décision numérotée du
   Lot 0 à 2 qu'ils désignent (« §11.2 », « §11 point 2 »), le lot du document ou de
   l'entrée de feuille de route où ils figurent, ou, faute de mieux, le lot que
   désigne le sujet (Argon2 pour le Lot 6, `/api` pour le Lot 0…) ; `docs/roadmap.md`
   pour la section « Roadmap ». Quatre renvois sans lot déterminable pointent vers `docs/lots/` ou le
   `decisions.md` du lot. Laissés : les renvois de CLAUDE.md et de ce document à leurs
   propres sections, ceux d'un plan à ses propres sections (« §7 et §11 du plan »),
   et les phrases qui décrivent l'ancien CLAUDE.md. Les renvois aux §5 à §7, moins
   nombreux, gardent la règle de lecture.
4. Les en-têtes des `decisions.md` et de `docs/roadmap.md` nomment leur source par
   le titre de sa section (« Décisions », « Roadmap ») et non plus par son numéro,
   et leur règle de lecture ne vise plus que les §5 à §7 : les renvois à ces deux
   sections qu'elle couvrait ont été réécrits au point 3.

## 17. Étape 5, faite le 2026-11-29

`scripts/check-docs-links.mjs`, sans dépendance (Node et `git ls-files`), lit les
fichiers suivis par git et échoue (code 1) dans deux cas :

- un lien relatif ou une image d'un fichier Markdown mène à un fichier ou un dossier
  absent (les adresses et les ancres seules ne sont pas vérifiées, le texte des blocs
  de code clôturés non plus) ;
- un chemin `docs/…` écrit dans un fichier texte (Markdown, code, tests, scripts,
  CI) ne désigne rien.

Il ignore les gabarits (`docs/lots/<lot>/…`, `lot9-*`), les chemins coupés par
`…`, et les trois anciens noms de dossier que les récits d'époque citent exprès
(`docs/design-handoff-mobile/`, `docs/design-handoff/`, `docs/issues/`). Il ne lit
ni les migrations Alembic, ni `contracts/openapi.json`, ni `schema.d.ts`.

Branché dans un job `docs` de la CI, à côté de `backend` et `frontend`, et dans
`scripts/run.sh test` et `scripts/run.ps1 test`, juste après le contrôle du contrat.
Au premier passage, il a trouvé un renvoi cassé : un chemin coupé en fin de ligne
dans un commentaire de `backend/tests/test_deck_acquisition.py`, remis sur une
ligne. Essayé à rebours : un lien et un chemin cassés exprès dans `docs/README.md`
font échouer le contrôle, un gabarit non.

Limite : les ancres (`fichier.md#section`) ne sont pas vérifiées, et un chemin écrit
sans le préfixe `docs/` (« `lots/07-parties/plan.md` » en prose) n'est vu que s'il
est un lien Markdown.

## 18. Feuille de route, décisions de la v2 et pistes réunies (2026-11-29)

Sur demande de l'utilisateur, `roadmap-v2-proposition.md` et
`pistes-evolution.md` sont versés dans `docs/roadmap.md`, qui a désormais trois
sections : « Lots » (la liste d'avant), « Décisions de la v2 » et « Réserve
d'idées ». Les deux textes sont recopiés tels quels, leurs titres descendus d'un
niveau. Seuls changent leurs renvois l'un à l'autre et à `docs/roadmap.md`,
devenus internes (« plus haut », « plus bas »), et le titre « Feuille de route »
de la proposition, devenu « Feuille de route proposée » pour ne pas se confondre
avec celui du fichier. Les renvois du reste du dépôt visent `docs/roadmap.md`,
et sa réserve d'idées pour les anciennes pistes.
