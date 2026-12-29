# CLAUDE.md : suivi VtES (React + FastAPI + PWA)

> Fichier de contexte projet pour Claude Code. Décrit l'objectif, la stack, le
> modèle de données, le contrat d'API, les agents et les skills. À lire avant
> toute intervention.

**État actuel** : v2.6.0 en production depuis le 2026-12-30 (Lots 15 et 19 :
accueil guidé, centre d'aide `#/aide` et ses deux tutoriels, PR #97 fusionnée en
`93e74bb`), qui succède à la v2.5.1 du 2026-12-29 (suites du
Lot 14b, issues #100 à #106 : carte empruntée dans un deck en un geste, refus
de championnat lisibles, notes de toutes les versions et journal des versions,
fusion ligne à ligne d'un `loan.update` rejoué, débordements corrigés et job CI
« Style et débordement », PR #107 fusionnée en `98bc2d2`, tag sur le commit de clôture), à la v2.5.0
du 2026-12-28 (Lot 14b : prêts de cartes, « Mes prêts » et son journal,
emprunts qui tiennent la place d'un proxy dans un deck, refus d'un deck à carte
prêtée ou à proxy en championnat, PR #99, tag sur `ed713c1`) et à la v2.4.0 du
2026-12-14 (Lot 18 : changer l'impression d'une ligne de deck, PR #94, tag sur
`d7f6ab7`). La v2 se termine avant la coupure
vers la v3 (V21 et V22 de [`docs/roadmap-v2.md`](docs/roadmap-v2.md)) : reste
à livrer le Lot 16, le Lot 15b passant en v3 (V26 de
[`docs/roadmap-v3.md`](docs/roadmap-v3.md)). Le modèle compte
37 tables et vingt-trois révisions Alembic, toutes appliquées en production (la
dernière, R23 `e5c9a1f37b24`, porte la progression des tutoriels) ; le contrat,
86 opérations sur 54 chemins.

Où lire le reste : [`docs/README.md`](docs/README.md) indexe toute la
documentation ; [`docs/CHANGELOG.md`](docs/CHANGELOG.md) dit ce que contient
chaque version ; [`docs/reference/regles-vtes.md`](docs/reference/regles-vtes.md) décrit l'état
courant (règles, modèle, contrat, routes, `/sync`) ; `docs/lots/<lot>/decisions.md`
garde les décisions et limites de chaque lot. La version complète de ce fichier,
avant ce découpage, est au commit `5376a8c`.

Commandes réelles : un seul script par plateforme, `scripts/run.ps1 <install|test|crap|build|dev|preview>`
(équivalent `scripts/run.sh`) ; `preview` refait le build puis lance le back et
`vite preview` (port 4173, service worker compris), avec le CORS et le cookie réglés
pour un téléphone sur le réseau local, comme `dev`. Back (depuis `backend/`, via uv) : `uv sync --extra dev`,
`uv run pytest` (4033 tests verts et 2 `xfail` attendus, décrits dans `docs/lots/00-02-socle/decisions.md` et `docs/lots/03-sync/decisions.md`),
`uv run ruff check .`, `uv run alembic upgrade head`,
`uv run python scripts/import_catalog.py` (importe ou met à jour le catalogue krcg et
les exigences de `vteslibmeta.csv` ;
`--from-dir` pour des fichiers locaux, le CSV y étant facultatif, `--json` pour un
rapport lisible par un script ; à lancer une fois la base migrée),
`uv run python scripts/compare_db.py <backup|snapshot|diff>` (copie d'une base par
l'API de sauvegarde de SQLite, relevé en lecture seule, comparaison ligne à ligne de
deux relevés : l'outil des mises en service, depuis le lot Chercher),
`uv run python scripts/manage_accounts.py <claim-legacy|create|set-password|set-role|revoke-sessions|purge-sessions|check-me>`
(comptes, Lot 6, `check-me` au Lot 7 ; le mot de passe se saisit au clavier par `getpass`, jamais en argument),
`uv run python scripts/vdb_stub.py <dossier> [--etat avant|apres]` (Lot 9 : remplit
un dossier de réponses de VDB tirées des fixtures ; avec `VDB_STUB_DIR` pointé dessus,
le back lit ce dossier au lieu de joindre vdb.im, ce que font les e2e),
`uv run python scripts/sync_report.py <base> [--since AAAA-MM-JJ] [--until …] [--user N] [--json]`
(Lot 12 : refus `/sync` comptés par motif, par type et par jour, base ouverte en
lecture seule, sur le VPS ou sur une copie).
Front (depuis `frontend/`) : `npm run lint`, `npm run typecheck:tests` (contrôle de
types de `tests/` par `tsconfig.test.json`, depuis le Lot 12), `npm run test` (vitest, 3541 tests sur 212 fichiers, à lancer depuis PowerShell en
`C:\…` et non depuis Git Bash en `/c/…`, où chaque fichier échoue),
`npm run test:e2e` (Playwright, 204 tests sur quatre projets : à 390 × 844, 10 dans
`chromium` et 104 contre un vrai back sur base éphémère (projet `real-backend`, cf.
`frontend/tests/e2e-real/`) ; à 1440 × 900, 5 dans `desktop` et 85 dans
`desktop-real-backend` ; si un back de développement tourne et que
`frontend/.env.local` pointe dessus, comme après `run.ps1 preview`, trois tests du
projet `desktop` (les deux de `navigation.spec.ts` et celui de `side-panel.spec.ts`)
tombent sur « Reconnexion nécessaire » sans que ce soit un défaut, et passent sur un
`dist/` reconstruit avec `VITE_API_BASE_URL=http://127.0.0.1:9`, une adresse où rien
ne répond (même `localhost:8000`, la valeur par défaut, joint ce back) ; il reconstruit `dist/` et `dist-real/` avant de lancer
Playwright, alors qu'un `npx playwright test` seul tourne sur le dernier build, périmé
si le code a changé depuis),
`npm run lint:css` (Stylelint, `stylelint.config.mjs`) et `npm run format:css:check`
(Prettier sur le CSS seul ; `npm run format:css` reformate), `npm run test:overflow`
(contrôle de débordement, 4 tests dans les projets Playwright `overflow` et
`desktop-overflow`, hors de `test:e2e`, à 390, 320 et 1440 px), `npm run test:visual` (comparaison d'images du
CSS du commit `VB_REF`, obligatoire, contre celui de l'arbre ; hors `run.ps1`), tous
depuis la v2.5.1 et dans le job « Style et débordement » de la CI (D38,
`docs/lots/14d-suites-prets/decisions.md`),
`node scripts/testid-census.mjs --check ../docs/qa-baselines/testids-v2.6.0.txt`
(recensement des `data-testid`, échoue si un identifiant a disparu),
`npx tsc --noEmit -p tsconfig.app.json` (le `tsconfig.json` racine ne liste aucun
fichier : un `tsc --noEmit` sans `-p` ne vérifie rien),
`npm run generate:client` (régénère `src/api-client/schema.d.ts`).
Documentation (depuis la racine) : `node scripts/check-docs-links.mjs` échoue sur un
lien relatif cassé dans un fichier Markdown ou un chemin `docs/…` qui ne mène à rien,
n'importe où dans le dépôt ; il tourne dans `run.ps1 test` et dans le job `docs` de la
CI. Un fichier déplacé ou renommé sous `docs/` demande donc de réécrire ses renvois
dans la même PR.
Score CRAP (depuis le 2026-11-02, `docs/reference/qa-crap.md`) : `scripts/run.ps1 crap` pour les
deux couches ; côté back `uv run coverage run -m pytest`, `uv run coverage json -q` puis
`uv run python scripts/crap_report.py` ; côté front `npm run test:coverage` puis
`npm run crap`. Les deux rapports échouent sur une fonction nouvelle au-dessus de 30 ou
sur un score en hausse par rapport à `docs/qa-baselines/crap/` ; `--update-baseline`
resserre la référence. `run.ps1 test` et la CI font tourner pytest et vitest sous
couverture et passent ce contrôle.

**Avant de lancer Alembic** : sans `DATABASE_URL`, la commande vise `backend/vtes.db`,
la base de développement. Vérifier la variable avant toute migration. Depuis le
2026-11-02, l'API refuse de démarrer contre une base qui n'est pas à la tête des
scripts (`backend/app/db/schema_check.py`, lecture seule, aucune migration
automatique ; `SCHEMA_REVISION_CHECK=false` ramène l'arrêt à un avertissement, réservé
aux tests). Cette base n'est pas versionnée et ne contient que des données de recette ; son
historique est en annexe de [`docs/lots/08-analyse/decisions.md`](docs/lots/08-analyse/decisions.md).
Sur une base neuve migrée à la tête, la réclamation reste à faire avant
d'ouvrir l'application, depuis `backend/` :
`uv run python scripts/manage_accounts.py claim-legacy --email <adresse> --username <nom>`
(les deux options sont obligatoires ; saisie interactive du mot de passe), sans quoi
personne ne peut se connecter pour accéder à ces données ni rejouer les files des
appareils existants (elles attendent sans dommage). Une base plus ancienne
se remet à niveau par ce même `upgrade head` ; une base repartie de zéro se reconstruit
par `upgrade head` suivi de `uv run python scripts/import_catalog.py`.

**Piège vécu (2026-09-29)** : les deux migrations du Lot 4 (`6c9a178b7a1d`,
`b7e41d0c9a52`) ne convertissent aucune donnée et refusent de s'exécuter
(`RuntimeError`) si `card_copy`, `deck_card` ou `deleted_deck_card` contiennent une
ligne (D3, `docs/lots/04-inventaire/plan.md`). Une base locale restée en retard sur ces
deux révisions à cause d'une ligne de test oubliée bloque du même coup l'import du
catalogue : le code sur `main` lit `card_set.is_placeholder` (ajoutée par
`b7e41d0c9a52`), absente tant que la base n'est pas à la tête, d'où une
`OperationalError: no such column: card_set.is_placeholder` sur
`scripts/import_catalog.py`. Remède : vider les trois tables (ou repartir d'une base
neuve), puis `upgrade head` avant de relancer l'import.

**Routes de l'API** : 86 opérations sur 54 chemins depuis le Lot 19 (v2.6.0),
suivies une à une dans
[`docs/reference/routes.md`](docs/reference/routes.md). Une UI
métier de consultation et de saisie existe pour la collection et ses rangements
(`#/collection?rangement=<id>|ref:<uuid>|decks`, depuis le Lot 14), les prêts de
cartes, sous le rangement fictif « Mes prêts »
(`#/collection?rangement=prets`, avec `&vue=journal` pour le journal des prêts
clos et `&tri=<clé>` pour le tri, lus par `features/loans/loansHash.ts` et
ignorés par le routeur, depuis le Lot 14b, qui ajoute aussi « Emprunter » et
« Prêter » sur la fiche d'une carte et le bouton « Prêter une carte » ou
« Suivre mes prêts » de l'accueil), les decks, les parties,
les tournois, le carnet d'adversaires et de lieux, la recherche dans le catalogue
(`#/chercher`, depuis le lot Chercher), le bilan (`#/bilan`) et la liste d'une
version jouée (`#/decks/<clé>/versions/<n>`, depuis le Lot 8), l'import et l'export
VDB (`#/decks?action=importer`, depuis le Lot 9), l'onglet de la liste des decks
(`#/decks?filtre=actifs|brouillons|archives|tous`, depuis le Lot 12, Joués par
défaut), la comparaison d'une liste partagée à un deck
(`#/decks/<clé>/comparer/<jeton>`) et la page publique d'une liste
(`#/liste/<jeton>`, hors `AuthGate`, depuis le Lot 13), le compte-rendu d'un tournoi
(`#/tournois/<clé>/compte-rendu`) et sa page publique (`#/compte-rendu/<jeton>`,
depuis la v1.2.1), le journal des versions (`#/compte/versions`, depuis la v2.5.1),
le centre d'aide (`#/aide` et `#/aide/<article>`, depuis la v2.6.0),
la checklist d'assemblage d'un deck
(`#/decks/<clé>/checklist`, depuis le Lot 17) (`frontend/src/features/`, routeur
à hash `/#/...`), ainsi que les écrans de compte du Lot 6 (connexion, inscription,
compte, déconnexion) et l'écran Compte du Lot 12 (`#/compte` : mot de passe,
sessions, export, accès à Synchronisation, versions, et « Listes partagées » depuis
le Lot 13), mobile et bureau.

---

## 1. Objectif du projet

**Outil VtES** : suivre la pratique de *Vampire: The Eternal Struggle*, soit la
collection (stock **compté séparément par langue**), les decks et leur composition,
les parties (quand / où / quel deck / quel résultat) et les **tournois** qui
regroupent des parties consécutives (mono-deck ou multi-deck). L'outil est en
production depuis la v1.0.0 (2026-11-17), et c'est son seul objectif : à chaque
arbitrage, privilégier ce qui sert cette pratique et la sûreté des données de ses
utilisateurs.

L'**offline-first** est une exigence de l'outil, pas un objet d'expérience : on
saisit une partie au club, sans réseau fiable. Ses quatre garanties sont des
acquis de la v1, à ne pas faire régresser (§3, §10).

Historique : jusqu'à la v1, le projet avait un objectif premier, servir de pilote
à faible enjeu pour dérisquer une PWA offline-first avant de porter l'approche sur
**barrins-project**, le domaine VtES n'étant qu'un support. Ce pilote est validé
(§3), et l'utilisateur a **décorrélé les deux projets le 2026-11-17** (V1 de
`docs/roadmap.md`) : plus de portage prévu (le Lot 10 est retiré),
plus de critère « transfert vers Barrin ». Les mentions de Barrin dans `docs/lots/` décrivent
les décisions de leur époque. La séparation de la couche offline entre un cœur
générique (`core/`, `react/`) et l'adaptateur `vtes/` reste une organisation du
code, sans contrainte de portage à défendre. Les deux projets ne partagent plus
que le VPS (`docs/lots/11-deploiement/decisions.md`).

---

## 2. Stack technique

| Couche | Choix | Notes |
| --- | --- | --- |
| Front | **React + TypeScript (Vite)** | même socle que barrins-project |
| PWA | **vite-plugin-pwa** (Workbox) | manifest + service worker |
| Stockage client | **IndexedDB** (via Dexie) | données locales + file d'attente offline |
| Back | **FastAPI + Pydantic v2** | contrat OpenAPI généré |
| ORM / DB | **SQLAlchemy 2.0 + Alembic + SQLite** | multi-utilisateur depuis le Lot 6 (un propriétaire sur chaque donnée privée) ; migration Postgres possible plus tard |
| Client API | **client TS typé généré** depuis l'OpenAPI | contract-first, pas de types réécrits à la main |

> Versions précises à figer au démarrage (lockfiles). Ne pas épingler ici des
> numéros de version de mémoire : les fixer via `package.json` / `pyproject.toml`
> au moment de l'init.

**Rappel factuel PWA** : une PWA relève du **front-end** (manifest + service
worker + HTTPS). Elle n'impose rien au back-end ; FastAPI sert l'API, le service
worker gère cache et hors-ligne côté navigateur. **HTTPS est requis** (sauf
`localhost` en dev).

---

## 3. Offline-first : les acquis de la v1

Ces quatre points étaient l'objet du pilote (§1, historique). Ils sont tenus en
production depuis la v1.0.0 et servent désormais de **critères de
non-régression** :

1. **App shell en cache** : l'appli s'ouvre et s'affiche sans réseau (precache Workbox).
2. **Saisie hors-ligne** : enregistrer une partie / un tournoi au club sans
   connexion fiable, stockée en **IndexedDB**.
3. **Synchronisation** : rejouer la file d'attente vers l'API au retour du
   réseau, avec gestion des conflits et de l'idempotence.
4. **Installabilité** : manifest valide, service worker enregistré, HTTPS,
   installable sur téléphone. Vérification via le panneau Application de Chrome
   DevTools : la catégorie PWA de Lighthouse a été retirée en v12, donc pas de
   « score PWA » à viser.

Ils passent des tests automatisés (vitest, e2e Playwright hors ligne contre un
vrai back) et la validation d'installabilité (`scripts/check-pwa-installability.mjs`),
et ont été vérifiés à la main sur téléphone en HTTPS le 2026-11-17. Toute évolution
qui touche le service worker, le miroir Dexie ou la forme des opérations `/sync`
les revérifie, en particulier qu'une file en attente sur un appareil se rejoue
sans perte après une mise à jour.

---

## 4. Architecture du dépôt (monorepo)

```text
/
├─ CLAUDE.md                  ← ce fichier
├─ backend/                   ← FastAPI, SQLAlchemy, Alembic, tests pytest
│  ├─ app/ (routers, models, schemas, services, db)
│  └─ tests/
├─ frontend/                  ← React + Vite + TS, PWA, tests vitest/playwright
│  ├─ src/ (features, components, api-client généré, offline/)
│  └─ tests/
├─ contracts/openapi.json     ← source du contrat (généré depuis le back)
├─ docs/                      ← index (README.md), état courant (reference/, dont
│                               deploiement.md et qa-crap.md), un dossier par lot (lots/ :
│                               plan, décisions, handoff ; a-venir/ pour la suite), feuille
│                               de route (roadmap.md), journal des versions (CHANGELOG.md),
│                               prototypes et design system (design/), incidents
│                               (incidents/) et références QA (qa-baselines/)
├─ scripts/                   ← commandes unifiées (install/test/build/dev, .ps1 + .sh)
│                               et check-pwa-installability.mjs
├─ card-scan/                 ← projet annexe gurchon-card-scan : reconnaissance d'une
│                               carte par photo, sur l'appareil (étude, hors front et CI)
├─ ops/                       ← playbook Ansible de mise en ligne (Lot 11), autonome :
│                               rôles, inventaire, jeton GitHub (ignoré par git),
│                               fetch_backups.sh et sauvegardes/ (ignoré, Lot 12)
├─ .github/                   ← workflows (CI, ordre des types de VDB, CI temporaire de
│                               card-scan sur feat/card-scan) + Dependabot
└─ .claude/
   ├─ agents/                 ← 1 fichier .md par agent (voir §8)
   └─ skills/                 ← 1 dossier SKILL.md par skill (voir §9)
```

---

## 5. Glossaire et règles VtES

Les règles appliquées par l'outil sont dans
[`docs/reference/regles-vtes.md`](docs/reference/regles-vtes.md), en deux parties :
les règles VEKN (légalité d'un deck, VP, Game Win, tournoi, mono et multi-deck),
relues dans le règlement de tournoi de la VEKN le 2026-10-28, puis les conventions
propres à l'outil (point de vue du joueur, GW certain, proxies, versions jouées,
archétypes, positions à la table, langues, import VDB, ordre des types). Elles sont
codées en fonctions pures dans `backend/app/services/vtes_rules.py`, avec une jumelle
TypeScript dans `frontend/src/offline/vtes/` quand elles servent hors ligne, sur une
table de cas commune : toute évolution touche les deux.

Une règle nouvelle encore incertaine se marque **[à confirmer]** et se vérifie dans
le règlement officiel avant d'être codée.

Le serveur MCP **Primogen** (`.mcp.json`, `https://mcp.krcg.org/mcp`) aide les
assistants à chercher cartes, rulings et règles. Le règlement VEKN reste l'autorité,
et ce qui est tranché ici prime sur une réponse externe. Son outil `vtes_feedback`
publie un ticket public : ne l'utiliser que sur demande explicite de l'utilisateur.
Aucun appel au MCP ne fait partie de l'application.

Ces règles relèvent de l'agent **architecte-contrat** (skill `regles-vtes`).

---

## 6. Modèle de données (relationnel)

Tables, invariants et révisions : [`docs/reference/modele-donnees.md`](docs/reference/modele-donnees.md).
En bref : SQLAlchemy 2.0 (`backend/app/models/`), 37 tables, vingt-trois
révisions Alembic de `a59a3613de12` à `e5c9a1f37b24` (R23, Lot 19, en production
depuis le 2026-12-30), SQLite avec `PRAGMA foreign_keys = ON`
sur chaque connexion. Chaque donnée privée porte un `user_id` ; le catalogue et les
référentiels (sauf `venue`) sont partagés. Dates en UTC, enums fermés en CHECK
nommés. Les règles qui portent sur plusieurs lignes (comptabilité du stock par
compte, mono-deck, gel des listes jouées…) vivent dans les services et leurs tests.
Toute révision s'essaie sur une copie de la base servie avant la production
(`scripts/compare_db.py`).

---

## 7. Contrat d'API (contract-first)

Le **contrat OpenAPI est la source de vérité** partagée entre le front et le back :
schémas Pydantic → `contracts/openapi.json` (généré, jamais écrit à la main) →
client TS typé. Aucun type d'API n'est réécrit côté front. Toute évolution passe
par l'agent **architecte-contrat** avant l'implémentation.

- [`docs/reference/contrat-api.md`](docs/reference/contrat-api.md) : rôle de chaque
  route, authentification, erreurs, conventions de contrat ;
- [`docs/reference/routes.md`](docs/reference/routes.md) : accès, codes et lot
  d'origine de chacune des 86 opérations ;
- [`docs/reference/sync.md`](docs/reference/sync.md) : `POST /sync`, tenu à chaque
  release.

À retenir avant d'écrire une route : toute route hors catalogue, authentification
et lecture d'un jeton public exige une session ; la ressource d'un autre compte rend
404, jamais 403 ; le propriétaire vient de la session, jamais du corps ; un nouveau
préfixe de chemin entre dans `API_ROUTE_PREFIXES` (`frontend/src/offline/apiRoutes.ts`).

---

## 8. Agents

Modèle d'orchestration : le **chef d'orchestre** planifie, découpe et **délègue**
via l'outil `Task`, puis revoit l'intégration. Il n'écrit pas de code métier. Les
agents spécialisés travaillent chacun dans leur couche, derrière le contrat d'API.

Chaque agent est défini dans `.claude/agents/<nom>.md` (frontmatter YAML
`name` / `description` / `tools` / `model`, puis system prompt).

| Agent | Fichier | Périmètre | Modèle |
| --- | --- | --- | --- |
| **Orchestrateur** (chef d'orchestre) | `orchestrateur.md` | plan, découpage, délégation, revue d'intégration, maintien de CLAUDE.md | opus |
| **Architecte contrat & données** | `architecte-contrat.md` | modèle SQLAlchemy, Alembic, schémas Pydantic, OpenAPI, **règles VtES** | opus |
| **Backend FastAPI** | `backend-fastapi.md` | routers, services, persistance, validation | sonnet |
| **Frontend React** | `frontend-react.md` | UI, composants, formulaires, vues, client typé | sonnet |
| **PWA & Offline** | `pwa-offline.md` | manifest, service worker, IndexedDB, sync, installabilité | sonnet |
| **QA & Tests** | `qa-tests.md` | stratégie de test, pytest, vitest, e2e Playwright (offline) | sonnet |
| **DevOps & Déploiement** | `devops-deploiement.md` | monorepo, CI/CD, HTTPS, installabilité, playbook de déploiement (`ops/`) | sonnet |
| **Card-scan** (projet annexe) | `card-scan.md` | librairie `card-scan/`, jeu d'étude, banc et journal de la saisie par photo, jusqu'au lot d'intégration | sonnet |

Total : 1 chef d'orchestre + 7 agents spécialisés, dont un pour le projet annexe
gurchon-card-scan, qui n'écrit ni dans `frontend/` ni dans `backend/` avant
l'ouverture de son lot.

---

## 9. Skills fondamentales

Skills = modules `SKILL.md` réutilisables dans `.claude/skills/`, tous créés dans le
dépôt (sauf `ecriture-naturelle`, qui existe côté utilisateur et non dans le dépôt). Chaque
skill a un **agent propriétaire** (owner) et des **agents consommateurs**.

| Skill | Rôle | Owner | Consommateurs |
| --- | --- | --- | --- |
| `orchestration` | découpage, backlog, handoffs, revue d'intégration | Orchestrateur | — |
| `modele-donnees` | schéma relationnel, SQLAlchemy 2.0, conventions de nommage | Architecte | Backend |
| `contrat-openapi` | contract-first : Pydantic ↔ OpenAPI ↔ client TS typé | Architecte | Backend, Frontend |
| `migrations-alembic` | créer / appliquer / relire des migrations sûres | Architecte | Backend |
| `regles-vtes` | règles métier (légalité deck, VP/GW, tournoi mono/multi) et recherche sourcée par Primogen | Architecte | Backend, QA |
| `fastapi-endpoint` | pattern endpoint (router + schema + service + test) | Backend | — |
| `react-feature` | pattern composant / état / formulaire / consommation client | Frontend | PWA |
| `pwa-offline` | service worker Workbox, IndexedDB/Dexie, sync, installabilité | PWA | QA, DevOps |
| `tests-backend` | pytest : unités, services, contrat | QA | Backend |
| `tests-frontend` | vitest + Testing Library ; Playwright e2e (dont offline) | QA | Frontend |
| `ci-cd-deploiement` | build, HTTPS, gate Lighthouse PWA, déploiement | DevOps | — |
| `card-scan` | librairie gurchon-card-scan : structure, moteurs d'OCR, conventions, intégration dans la PWA | Card-scan | Frontend, PWA (au lot d'intégration) |
| `etude-ocr` | jeu d'étude, banc de mesure, journal, ordre des pistes | Card-scan | QA |
| `ecriture-naturelle` *(existant)* | docs / README lisibles, sans marqueurs IA | Orchestrateur | tous (docs) |

Vue par agent :

- **Orchestrateur** : `orchestration`, `ecriture-naturelle`.
- **Architecte contrat** : `modele-donnees`, `contrat-openapi`, `migrations-alembic`, `regles-vtes`.
- **Backend** : `fastapi-endpoint`, `contrat-openapi`, `migrations-alembic`, `regles-vtes`, `tests-backend`.
- **Frontend** : `react-feature`, `contrat-openapi`, `tests-frontend`.
- **PWA & Offline** : `pwa-offline`, `react-feature`.
- **QA & Tests** : `tests-backend`, `tests-frontend`, `pwa-offline`, `regles-vtes`.
- **DevOps** : `ci-cd-deploiement`, `pwa-offline`.
- **Card-scan** : `card-scan`, `etude-ocr`, `regles-vtes`, `ecriture-naturelle`.

---

## 10. Conventions

- **Contract-first** : toute évolution d'API commence par le contrat OpenAPI.
- **Nommage** : code et schéma en anglais technique côté implémentation ;
  libellés UI et docs en français.
- **Tests** : toute règle métier VtES a un test dédié (côté back et, si visible, e2e).
- **Migrations** : jamais de modif de schéma sans migration Alembic.
- **Offline** : toute écriture front doit fonctionner hors-ligne puis se
  synchroniser (pas d'appel API bloquant dans le chemin de saisie).
- **Docs** rédigées avec la skill `ecriture-naturelle`.
- **Score CRAP** : aucune fonction nouvelle au-dessus de 30, aucun score en hausse par
  rapport aux références `docs/qa-baselines/crap/` (`docs/reference/qa-crap.md`, propriétaire
  `qa-tests`). On corrige par des tests ou en découpant la fonction ; ajouter une entrée
  à une référence est une décision justifiée dans la PR, pas un correctif.

---

## 11. Décisions

Les décisions, limites connues et mises en service de chaque lot sont dans
`docs/lots/<lot>/decisions.md`, recopiées de cette section le 2026-11-28, leur
ponctuation retouchée le 2026-11-29 ; les corrections hors lot dans
[`docs/lots/hors-lot/decisions.md`](docs/lots/hors-lot/decisions.md). Ce qui vaut
aujourd'hui est dans `docs/reference/`.

Les renvois à cette section et à la section « Roadmap » écrits avant le découpage ont été réécrits le
2026-11-29 vers le `decisions.md` du lot cité, ou `docs/roadmap.md`. Un renvoi
« CLAUDE.md §5 », « §6 » ou « §7 » resté dans un document clos ou un commentaire de
code vise ce fichier au commit `5376a8c` ; ce texte se lit aujourd'hui dans
`docs/reference/`.

Pendant un lot, une décision s'écrit dans le `decisions.md` du lot. Si elle change
une règle, le modèle, une route ou `/sync`, le fichier de `docs/reference/`
correspondant est mis à jour dans la même PR. Ce fichier-ci ne change que pour une
convention du §10 ou un piège à connaître avant de coder, comme ceux-ci :

- Python 3.14 : ne pas écrire `from __future__ import annotations` (PEP 649).
- `ruff format` (0.16.8) corrompt `except (A, B):` sous cible py314 : seul
  `ruff check` est câblé.
- Pas de préfixe `/api` : les routes restent hors precache et hors fallback de
  navigation du service worker, d'où `API_ROUTE_PREFIXES`.
- `openapi-typescript` tourne avec `--default-non-nullable false`, sans quoi un champ
  de requête à valeur par défaut devient obligatoire côté TypeScript.
- Le dépôt n'est plus sous OneDrive : le Bureau est hors du dossier synchronisé
  (vérifié le 2026-12-28). Les précautions du Lot 4 ne valent que s'il y revient :
  `UV_LINK_MODE=copy`, et un run Playwright n'y est vert qu'avec le bon nombre de
  tests, des fichiers non réécrits localement étant ignorés sans prévenir
  (`docs/lots/04-inventaire/decisions.md`).
- Mise en service : les scénarios d'écriture (créer, couper, partager, purger) se
  jouent sur `gurchon-staging.spigushe.com` ; en production, seulement des relevés
  en lecture seule et les saisies réelles de l'utilisateur (`docs/reference/deploiement.md`).
- Le `downgrade` de `5dc50e3c1701` supprime `deleted_deck_card`, celui de
  `8cc70f4bbbcc` le journal `sync_operation`, et celui de `c18e5a7d3f20` (R21)
  refuse de tourner dès qu'un `deck_card.reprint` est au journal, ce qui est le
  cas en production depuis le 2026-12-14 : à garder en tête avant tout retour
  arrière. Celui de `d4b7e2a9c615` (R22, Lot 14b) refuse de tourner, avant
  toute modification, dès qu'un prêt existe ou qu'une opération de prêt est au
  journal (type `loan.*`, genre `loan` ou `loan_id` renseigné), sur toute la
  base ; il ne se rend pas hors ligne (`--sql`), alors que la montée le peut.
  En production, R22 est passée le 2026-12-28 et aucun prêt n'y existait
  encore le 2026-12-29, au déploiement de la v2.5.1 : la descente redevient
  impossible au premier prêt synchronisé.
  Celui de `e5c9a1f37b24` (R23) refuse de même dès qu'une progression de
  tutoriel ou un `tutorial.record` existe, « Masquer » et « Plus tard » compris.
  En production, R23 est passée le 2026-12-30 et la descente n'est plus possible :
  deux `tutorial.record` y existent depuis ce jour-là.

---

## 12. Roadmap

La feuille de route est découpée par version majeure depuis le 2026-12-16 :
[`docs/roadmap.md`](docs/roadmap.md) en est le sommaire et garde la réserve
d'idées, [`docs/roadmap-v1.md`](docs/roadmap-v1.md) et
[`docs/roadmap-v2.md`](docs/roadmap-v2.md) les lots et les décisions de chaque
version ; celle de la version en cours fait foi pour la portée et l'ordre des
lots. Livrés : Lots 0 à 9, Chercher, Affichage des
decks, Lot 11 (v1.0.0), Lot 12 (v1.1.0), correction de connexion (v1.1.1), Lot 13
(v1.2.0), Compte-rendu et issue #71 (v1.2.1), retours d'usage (v1.2.2), Lot 14,
inventaires et classeurs (v2.0.0, première conversion de données de production),
popup de mise à jour et nom complet de l'application (v2.0.1), suppression groupée
dans la Collection (v2.1.0), lot Import VDB (v2.2.0 : prise de cartes de la
collection à l'import et à la mise à jour depuis VDB, « Prendre au stock » pour le
deck ou une carte, la ligne en proxy d'abord pour tout ajout pris au stock),
Lot 17, manques et assemblage (v2.3.0 : checklist d'assemblage, statut de deck
calculé « Complet » ou « En préparation », autorisation de proxy retirée par le
serveur au passage à « Complet », icône ADV), Lot 18 (v2.4.0 : changer
l'impression d'une ligne de deck, proxies librement, possédés vers une
impression qui a des libres, « Remplacer des proxies » replié, après la
relecture de la refonte d'apparence V16), Lot 14b (v2.5.0 : prêts de cartes,
« Mes prêts » et son journal, emprunts qui tiennent la place d'un proxy dans un
deck, refus d'un deck à carte prêtée ou à proxy en championnat national, Grand
Prix et championnat continental, ajout direct au Carnet), suites du Lot 14b
(v2.5.1 : issues #100 à #106, carte empruntée dans un deck en un geste, notes
de toutes les versions, fusion ligne à ligne de `loan.update`, débordements et
job CI « Style et débordement »), Lots 15 et 19 (v2.6.0 : accueil guidé, centre
d'aide lisible hors ligne, tutoriels « Découvrir l'application » et « Ajouter une
carte à sa collection »). Le Lot 10 a été
retiré le 2026-11-17.

La v2 se termine avant la coupure vers la v3 (V21). Reste à livrer en v2.x le
Lot 16, import d'une collection VDB, reporté jusque-là faute d'un export VDB
avec extension et langue.

Hors de la v2, en v3 ([`docs/roadmap-v3.md`](docs/roadmap-v3.md), en
préparation) : le reste du Lot 19, domaine dédié `gurchon-hall.org`
avec un sous-domaine par service, et PostgreSQL (V19, V23) ; le Lot 15b, suggestions de
decklists et inventaire d'un deck (issue #49), après PostgreSQL (V26) ; les commentaires
(V14) ; la synchronisation Archon (conditionnelle, V20). Le service Identity et le
SSO sont retardés (V23).

Une idée non décidée va dans la réserve d'idées de [`docs/roadmap.md`](docs/roadmap.md) ;
elle n'entre dans la liste des lots que par décision de l'utilisateur.
