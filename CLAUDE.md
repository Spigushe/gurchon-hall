# CLAUDE.md — Suivi VtES (React + FastAPI + PWA)

> Fichier de contexte projet pour Claude Code. Décrit l'objectif, la stack, le
> modèle de données, le contrat d'API, les agents et les skills. À lire avant
> toute intervention.

**État actuel** : **Lots 0 à 5, 5bis, 5c, 6, 7, Chercher, Affichage des decks, 8, 9, 11, 12, 13 et
Compte-rendu livrés, v1.0.0 en ligne le 2026-11-17, v1.1.0 (Lot 12) le 2026-11-20, v1.1.1
(connexion par le nom) le 2026-11-21, v1.2.0 (Lot 13) le 2026-11-22, v1.2.1 (Compte-rendu
et issue #71) le 2026-11-26, v1.2.2 (issues #72 et #73, notes de table, écran du
compte-rendu) en production depuis le 2026-11-28**
(vérification manuelle de la PWA faite le 2026-10-28 ; Lot 6 livré par la PR #39, Lot 7
vérifié à la main sur téléphone le 2026-11-02 ; lot Chercher clos et vérifié sur
téléphone le 2026-11-06 ; lot Affichage des decks clos le 2026-11-07 ; Lot 8 clos et
vérifié sur téléphone le 2026-11-13 ; Lot 9 clos et vérifié sur téléphone le
2026-11-17 ; Lot 11 appliqué et PWA vérifiée sur téléphone en HTTPS le 2026-11-17 ;
Lot 12 mis en service le 2026-11-20 et clos le 2026-11-21, après le relevé du
renouvellement d'une session en production ; Lot 13 mis en service le 2026-11-22 et
clos le 2026-11-23, liens publics vérifiés sur téléphone sans compte, en HTTPS ; lot
Compte-rendu mis en service le 2026-11-26 et clos le 2026-11-27, scénarios d'écriture et
impression vérifiés sur le staging ; v1.2.2 mise en service le 2026-11-28, scénarios
d'écriture sur le staging, téléphone vérifié en lecture seule, issues #72 et #73 encore
à fermer par l'utilisateur, §11 et §12). Lot 0 : squelette
monorepo, FastAPI `/health`, React/Vite, PWA installable. Lot 1 : outillage (uv, ruff, ESLint), modèle relationnel
SQLAlchemy, migration Alembic initiale, schémas Pydantic, chaîne de génération du
client TS. Lot 2 (deux passes, back et contrat, sans UI) : import rejouable du
catalogue krcg, routes catalogue / stock / decks, légalité de deck (cinq règles),
cycle de vie des decks (discriminant tiré par le serveur, archivage puis suppression
logique), versement d'un bundle dans le stock. Lot 3 : `POST /sync` (file d'opérations
idempotentes, verrou d'écriture par lot, conflits arbitrés par des motifs métier plutôt
que par une bascule en bloc), couche offline `frontend/src/offline/` (Dexie, file
d'attente, moteur de rejeu, recherche locale repliée comme le back), et première UI
métier (collection, decks) sur routeur à hash. Détail des décisions au §11, point
d'entrée du contrat de sync dans `docs/reference/sync.md`, de la couche offline dans
`frontend/src/offline/README.md`. Lot 4 : l'autorisation de proxy passe de l'entrée de
stock au deck, et une entrée de collection est désormais identifiée par carte × langue ×
extension, de la base jusqu'à l'UI (plan dans `docs/lot4-plan-inventaire.md`). Lot 5 :
refonte mobile de l'UI sur le design system Nocturne, picker de cartes fusionné et
acquisition d'exemplaires depuis un deck, écran Synchronisation (plan dans
`docs/lot5-plan-design.md`, décisions au §11). Lot 5bis : passe bureau au-delà de
1024 px (handoff `docs/design-handoff/DESKTOP.md`, plan `docs/lot5bis-plan-design.md`).
Lot 5c : audit de symétrie fonctionnelle entre mobile et bureau, puis portage des écarts
(table d'écarts et verdicts dans `docs/lot5c-plan-design.md`). Une correction prise après le Lot 5
détache la ligne de deck de la collection : une carte entièrement jouée en proxy
n'exige plus d'entrée de stock (septième révision `f3a91c47b2de`, diagnostic et
conception dans `docs/issues/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). Lot 6 :
comptes (inscription ouverte, connexion, déconnexion, session serveur de 14 jours dans un
cookie `HttpOnly`), un propriétaire sur chaque donnée privée, cloisonnement de l'API
(404 pour la ressource d'un autre compte) et du client (une base IndexedDB par compte,
pause du moteur de sync sur 401, purge à la déconnexion) ; les données existantes sont
rattachées à un compte historique (plan dans `docs/lot6-plan-comptes.md`, décisions au
§11). Lot 7 : parties et tournois (`/joueurs`, `/lieux`, `/tournois`, `/parties`), un
joueur « Moi » par compte, règles VEKN de score et de tournoi en fonctions pures (VP,
GW certain, mono-deck, multi-deck interdit aux championnats, deck de finale, classement
saisi et contrôlé), douze types d'opérations `/sync` de plus avec des références client
de quatre genres qui se chaînent, onglet Parties, carnet et carte « Tournoi en cours »
de l'Atelier, en mobile et en bureau (plan dans `docs/lot7-plan-parties.md`, décisions
au §11). Lot Chercher : l'onglet Chercher parcourt tout le catalogue hors ligne, avec
les filtres de VDB (disciplines, clans, sectes, titres, types, coûts, texte, légalité,
statut en collection et dans un deck), une fiche de carte, et une feuille d'ajout au
deck, à la collection ou aux deux ; la secte des vampires est dérivée du texte à
l'import, l'exigence de secte et de titre des cartes de bibliothèque est lue dans
`vteslibmeta.csv` de vtescsv, seconde source du catalogue ; champ de recherche global
au bureau et images par impression en ligne (plan dans `docs/lot-chercher-plan.md`,
décisions au §11). Lot Affichage des decks, front seul : la composition d'un deck
s'affiche en deux tableaux à icônes, crypte et bibliothèque groupée par type, en
lecture seule dans l'aperçu bureau de `#/decks` et éditables dans le deckbuilder (une
ligne par carte, détail par impression, `+` qui prend au stock, `−` à 1 qui retire) ;
icônes de clan et comptes sur chaque ligne de la liste, picker bureau repliable avec
onglets Crypte / Bibliothèque, légalité du deckbuilder bureau en pastille à infobulle
(plan dans `docs/lot-affichage-decks-plan.md`, handoff `docs/design-handoff/DECKS.md`,
décisions au §11). Lot 8 : la liste d'un deck est figée quand une partie le joue,
en versions numérotées (carte × quantité, une version par deck et par tournoi),
avec « Figer sur la liste actuelle » pour corriger après coup ; le deck d'un
adversaire (clan principal, un des six archétypes fermés, nom), et une ligne
d'adversaire sans joueur ; l'archétype d'un deck devient lui aussi un de ces six ;
bilan hors ligne (`#/bilan`) par deck et version, lieu, mois, position à la table
(proie, prédateur, puis grande proie et grand prédateur) et adversaire, sans aucun
pourcentage ; liste d'une version, résultats d'un deck, légalité d'une version à la
date du tournoi (plan dans `docs/lot8-plan-analyse.md`, handoff
`docs/design-handoff/LOT8.md`, décisions au §11). Lot 9 : import d'un deck depuis
VDB, par un texte collé (`TEXT`, `TWD`, `JOL`, `LACKEY`), un fichier `.txt` ou une
adresse qui porte la liste, lus et appariés au catalogue dans le navigateur, hors
ligne, ou par l'adresse d'un deck VDB, lue en ligne par le serveur
(`GET /vdb/decks/{id}`) ; tout entre en proxy, en anglais et dernière extension, en
brouillon, avec un rapport des lignes non reconnues, des groupes déduits de la
crypte et des versions supposées ; un deck importé par son adresse garde le lien
(`deck.vdb_deck_id`) et se met à jour depuis VDB ; export d'un deck et d'une version
jouée au format `TEXT` de VDB, copié ou téléchargé en `.txt` ; la file range une
saisie de plusieurs opérations en une transaction (`Outbox.enqueueAll`) (plan dans
`docs/lot9-plan-import-vdb.md`, décisions au §11). Le Lot 10 (portage vers
barrins-project), devenu facultatif, a été retiré le 2026-11-17 : le produit est
décorrélé de Barrin (§1).
Lot 11, **appliqué le 2026-11-17** : playbook Ansible `ops/gurchon_hall.yml`, qui
met gurchon-hall en ligne sur le VPS qu'il partage avec barrins-project, avec des
rôles copiés de ce dépôt dans `ops/roles/` depuis le 2026-11-17 (`gurchon.spigushe.com`, API sur `api-gurchon.spigushe.com`), avec
sauvegarde avant chaque déploiement et chaque nuit ; la release v1.0.0 y tourne en
production (guide dans `docs/deploiement.md`, décisions au §11). **Feuille de route de
la v2 arrêtée le 2026-11-17** : Lots 12 à 17, puis les suggestions de decklists et
Archon (§12, décisions dans `docs/roadmap-v2-proposition.md`). Lot 12 (v1.1),
consolidation sans fonctionnalité métier nouvelle : écran Compte (`#/compte`) avec
changement de mot de passe, sessions ouvertes et fermeture, export complet du compte
(cinq routes sous `/moi`) ; sessions glissantes, 14 jours sans usage et 90 jours au
plus (R15, `auth_session.user_agent` et `last_used_at`) ; journaux JSON de l'API et
`scripts/sync_report.py` ; service worker en mode `prompt`, avec une mise à jour qui
attend la file ; tris repliés des deux côtés ; légende des raccourcis `?` ; état
« catalogue en cours de chargement » ; Synchronisation atteinte depuis l'écran Compte ;
sauvegardes recopiées sur le poste par `ops/fetch_backups.sh` ; onglets Joués, Actifs,
Brouillons, Archivés et Tous dans Decks (plan dans
`docs/lot12-plan-consolidation.md`, handoff `docs/design-handoff/LOT12.md`,
décisions au §11). Lot 13 (v1.2), partage : lien public vers une decklist, vivant ou
figé, derrière un jeton de huit caractères, lu sans compte sur `#/liste/<jeton>`
(`GET /listes/{token}`, première route publique sur une donnée privée) ; purge seule
façon de révoquer, depuis la feuille de partage d'un deck ou « Listes partagées » de
l'écran Compte ; depuis la page publique, export, « Réviser » (écarts dans l'adresse,
sans compte), « Dupliquer » et « Comparer » ; export d'un deck aux formats `TWD`,
`JOL` et `LACKEY` ; art de l'extension dans la Collection, en ligne (plan dans
`docs/lot13-plan-partage.md`, décisions au §11). Lot Compte-rendu (#68), et
l'issue #71 (v1.2.1, **en production depuis le 2026-11-26**, PR #74) : image d'une
carte au survol ou au toucher d'une ligne sur une liste partagée ; compte-rendu d'un
tournoi généré dans une
trame fixe (`#/tournois/<clé>/compte-rendu`), modifié par les notes du tournoi et des
parties, hors ligne ; versions figées par le serveur quand il applique « Mettre à
jour » (champ `report` de `tournament.update`) ; lien public toujours vivant
(`#/compte-rendu/<jeton>`) ; PDF par l'impression de la page, sur la mise en page du
handoff `docs/design-handoff/COMPTE-RENDU.md` (plan dans
`docs/lot-compte-rendu-plan.md`, décisions au §11). v1.2.2 (**en production depuis le
2026-11-28**, PR #78), retours d'usage : légalité d'un deck relue d'elle-même, sans
recalcul manuel, en pastille « Légal » / « Illégal » à motifs au survol ou au toucher
(#72) ; produit à verser choisi dans une liste groupée par extension (#73) ; une note
par ligne de la table d'une partie, la mienne comprise, et la case « Inclure mes notes
de table » du compte-rendu (R18) ; écran du compte-rendu refait sur le handoff
`docs/design-handoff/COMPTE-RENDU-ECRAN.md` ; nom à afficher dans les comptes-rendus,
réglé dans l'écran Compte (`PATCH /moi`, R19) (plan dans `docs/v1.2.2-plan.md`,
décisions au §11). Le modèle compte **32 tables** et
dix-neuf révisions Alembic, toutes appliquées en production. L'arborescence du §4 existe, avec en plus `scripts/` (commandes unifiées),
`.github/` (CI, Dependabot), `docs/` (briefs de lot) et `ops/` (playbook du Lot 11).

Commandes réelles : un seul script par plateforme, `scripts/run.ps1 <install|test|crap|build|dev|preview>`
(équivalent `scripts/run.sh`) ; `preview` refait le build puis lance le back et
`vite preview` (port 4173, service worker compris), avec le CORS et le cookie réglés
pour un téléphone sur le réseau local, comme `dev`. Back (depuis `backend/`, via uv) : `uv sync --extra dev`,
`uv run pytest` (3293 tests verts et 2 `xfail` attendus, cf. §11 « limites connues »),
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
types de `tests/` par `tsconfig.test.json`, depuis le Lot 12), `npm run test` (vitest, 2040 tests sur 120 fichiers, à lancer depuis PowerShell en
`C:\…` et non depuis Git Bash en `/c/…`, où chaque fichier échoue),
`npm run test:e2e` (Playwright, 112 tests sur quatre projets : à 390 × 844, 9 dans
`chromium` et 57 contre un vrai back sur base éphémère — projet `real-backend`, cf.
`frontend/tests/e2e-real/` ; à 1440 × 900, 4 dans `desktop` et 42 dans
`desktop-real-backend` ; si un back de développement tourne et que
`frontend/.env.local` pointe dessus, comme après `run.ps1 preview`, deux tests du
projet `desktop` tombent sur « Reconnexion nécessaire » sans que ce soit un défaut ; il reconstruit `dist/` et `dist-real/` avant de lancer
Playwright, alors qu'un `npx playwright test` seul tourne sur le dernier build, périmé
si le code a changé depuis),
`node scripts/testid-census.mjs --check ../docs/qa-baselines/testids-v1.2.2-cloture.txt`
(recensement des `data-testid`, échoue si un identifiant a disparu),
`npx tsc --noEmit -p tsconfig.app.json` (le `tsconfig.json` racine ne liste aucun
fichier : un `tsc --noEmit` sans `-p` ne vérifie rien),
`npm run generate:client` (régénère `src/api-client/schema.d.ts`).
Score CRAP (depuis le 2026-11-02, `docs/qa-crap.md`) : `scripts/run.ps1 crap` pour les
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
aux tests). Cette base n'est pas versionnée. **Depuis le 2026-11-12 (F0 du Lot 8),
elle est repartie de zéro** : supprimée, montée par `upgrade head` à `ac6cda5ad252`
(R13), catalogue réimporté (4212 cartes), puis migrée pendant le Lot 9 à
`5f2b8e9d0c41` (R14, un `ADD COLUMN` sans conversion), et pendant le Lot 12 à
`c4e8a1f2d7b3` (R15, deux `ADD COLUMN`), puis pendant le Lot 13 à `dda2c510a2f2`
(R16, la tête, deux tables neuves). Elle ne contient plus que des données de
recette et deux comptes, le compte historique (`id = 1`) laissé non réclamé et un
compte créé par `manage_accounts.py create` (`id = 2`). Ce qui suit, jusqu'à la
réclamation du 2026-10-02, décrit l'ancienne base, et les sauvegardes `.bak` qu'il
cite n'ont plus d'usage (P4 de `docs/lot8-plan-analyse.md`). Elle avait été reconstruite le 2026-09-29 à la révision `b7e41d0c9a52`,
avec le catalogue krcg importé (4149 cartes, 51 extensions, 113 produits), puis migrée
le même jour à `f3a91c47b2de`, puis le 2026-10-02 à `89695b77ef45` (Lot 6), puis le
2026-11-02 à `e2a7819dd4a2` (Lot 7 : R10 puis R11 en un seul `upgrade head`), puis
le 2026-11-05 à `8ab23342a26f` (la tête, lot Chercher, catalogue réimporté : 4212
cartes, 115 produits, une secte pour chacune des 1822 cartes de crypte, 382 exigences
de bibliothèque), chaque fois après un essai sur une copie ; les sauvegardes d'avant
migration sont conservées dans `backend/vtes.db.pre-lot6-20261002-201755.bak`,
`backend/vtes.db.lot-7-etape-e.bak` (à la révision du Lot 6) et
`backend/vtes.db.pre-lot-chercher-20261105.bak` (à la révision du Lot 7), le
rapport d'import du lot Chercher dans `backend/vtes.db.lot-chercher-import-20261105.json.bak`. Elle contient la vraie
collection de l'utilisateur : 28 entrées de stock, le deck « Banu Princes » et ses 20
lignes, toutes au compte historique (`user_account.id = 1`, rôle `admin`). Au Lot 6,
les disponibilités du stock ont été comparées ligne à ligne avant et après :
identiques. Au Lot 7, les 58 opérations du journal, le stock, les decks et le compte
ont été comparés ligne à ligne à la sauvegarde : identiques, avec un « Moi » pour
l'unique compte, `player`, `venue`, `tournament` et `game` en `AUTOINCREMENT`,
`foreign_key_check` vide et `integrity_check` à `ok`. S'y ajoutent depuis les saisies
de la vérification sur téléphone (deux lieux, un adversaire, un tournoi, deux parties,
soit 66 opérations au journal). Au lot Chercher, les treize tables privées ou de
référence non importées ont été comparées ligne à ligne avant et après migration et
réimport (`scripts/compare_db.py`) : identiques ; le second rejeu de l'import n'a
rien changé. Ce compte a été **réclamé par l'utilisateur le 2026-10-02**
(`manage_accounts.py claim-legacy`) : il porte désormais une vraie adresse, un nom et
un mot de passe, à la place de l'adresse provisoire
`compte-historique@gurchon-hall.invalid` et du mot de passe inutilisable posés par la
migration. Sur toute autre base migrée à la tête, la réclamation reste à faire avant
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
ligne (D3, `docs/lot4-plan-inventaire.md`). Une base locale restée en retard sur ces
deux révisions à cause d'une ligne de test oubliée bloque du même coup l'import du
catalogue : le code sur `main` lit `card_set.is_placeholder` (ajoutée par
`b7e41d0c9a52`), absente tant que la base n'est pas à la tête, d'où une
`OperationalError: no such column: card_set.is_placeholder` sur
`scripts/import_catalog.py`. Remède : vider les trois tables (ou repartir d'une base
neuve), puis `upgrade head` avant de relancer l'import.

**Routes existantes** : `/health`, `/cartes`, `/bundles`, `/langues`, `/stock`, `/decks`,
`/extensions`, `/sync`, depuis le Lot 6 `/inscription`, `/connexion`, `/deconnexion`,
`/moi`, et depuis le Lot 7 `/joueurs`, `/lieux`, `/tournois`, `/parties` (dont
`PUT /parties/{id}/participations`), et depuis le Lot 8 `GET /decks/{id}/versions`
et `GET /decks/{id}/versions/{number}/legalite`, et depuis le Lot 9
`GET /vdb/decks/{vdb_deck_id}`, et depuis le Lot 12 `POST /moi/mot-de-passe`,
`GET /moi/sessions`, `DELETE /moi/sessions`, `DELETE /moi/sessions/{session_id}` et
`GET /moi/export`, et depuis le Lot 13 `GET/POST /decks/{id}/partages`,
`GET/DELETE /moi/partages` et `GET /listes/{token}` (publique), et depuis le lot
Compte-rendu `GET/PATCH /tournois/{id}/compte-rendu`,
`GET /tournois/{id}/compte-rendu/versions/{number}`,
`POST/DELETE /tournois/{id}/compte-rendu/lien`, `GET /moi/comptes-rendus`,
`GET /comptes-rendus/{token}` et `GET /comptes-rendus/{token}/versions/{number}`
(publiques), et depuis la v1.2.2 `PATCH /moi` — 71 opérations sur 45 chemins au contrat, détail au §7. Hors catalogue,
lecture d'une liste partagée ou d'un compte-rendu, et authentification, toute route
exige une session. Une UI
métier de consultation et de saisie existe pour la collection, les decks, les parties,
les tournois, le carnet d'adversaires et de lieux, la recherche dans le catalogue
(`#/chercher`, depuis le lot Chercher), le bilan (`#/bilan`) et la liste d'une
version jouée (`#/decks/<clé>/versions/<n>`, depuis le Lot 8), l'import et l'export
VDB (`#/decks?action=importer`, depuis le Lot 9), l'onglet de la liste des decks
(`#/decks?filtre=actifs|brouillons|archives|tous`, depuis le Lot 12, Joués par
défaut), la comparaison d'une liste partagée à un deck
(`#/decks/<clé>/comparer/<jeton>`) et la page publique d'une liste
(`#/liste/<jeton>`, hors `AuthGate`, depuis le Lot 13) (`frontend/src/features/`, routeur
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
`docs/roadmap-v2-proposition.md`) : plus de portage prévu (le Lot 10 est retiré),
plus de critère « transfert vers Barrin ». Les mentions de Barrin au §11 décrivent
les décisions de leur époque. La séparation de la couche offline entre un cœur
générique (`core/`, `react/`) et l'adaptateur `vtes/` reste une organisation du
code, sans contrainte de portage à défendre. Les deux projets ne partagent plus
que le VPS (§11, Lot 11).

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

1. **App shell en cache** — l'appli s'ouvre et s'affiche sans réseau (precache Workbox).
2. **Saisie hors-ligne** — enregistrer une partie / un tournoi au club sans
   connexion fiable, stockée en **IndexedDB**.
3. **Synchronisation** — rejouer la file d'attente vers l'API au retour du
   réseau, avec gestion des conflits et de l'idempotence.
4. **Installabilité** — manifest valide, service worker enregistré, HTTPS,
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
├─ docs/                      ← briefs de lot (ex. lot3-sync-contrat.md), handoffs de
│                               design (design-handoff/, Lot 5 et 5bis), fiches
│                               d'incident (issues/), références QA (qa-baselines/,
│                               dont les références CRAP crap/, règles dans qa-crap.md)
│                               et note de mise en service (deploiement.md)
├─ scripts/                   ← commandes unifiées (install/test/build/dev, .ps1 + .sh)
│                               et check-pwa-installability.mjs
├─ ops/                       ← playbook Ansible de mise en ligne (Lot 11), autonome :
│                               rôles, inventaire, jeton GitHub (ignoré par git),
│                               fetch_backups.sh et sauvegardes/ (ignoré, Lot 12)
├─ .github/                   ← workflows (CI, ordre des types de VDB) + Dependabot
└─ .claude/
   ├─ agents/                 ← 1 fichier .md par agent (voir §8)
   └─ skills/                 ← 1 dossier SKILL.md par skill (voir §9)
```

---

## 5. Glossaire et règles VtES

> État courant, sans l'historique des lots : [`docs/reference/regles-vtes.md`](docs/reference/regles-vtes.md).

Règles du produit. Toutes celles de cette section sont tranchées : relues dans le
règlement VEKN quand elles en viennent, décidées par l'utilisateur quand ce sont des
conventions de l'outil. Une règle nouvelle encore incertaine se marque
**[à confirmer]** et se vérifie dans le règlement officiel avant d'être codée.

Le serveur MCP **Primogen** est disponible aux assistants du projet via
`.mcp.json` (`https://mcp.krcg.org/mcp`). Il peut aider à rechercher des cartes,
des rulings et des règles VtES. C'est une source de recherche complémentaire :
les règles officielles VEKN restent l'autorité, et les décisions déjà tranchées
dans ce fichier priment sur une réponse externe. Vérifier les règles incertaines
dans leur source officielle avant d'en faire une règle du produit. Le serveur
propose aussi `vtes_feedback`, qui publie un ticket public : ne l'utiliser que
sur demande explicite de l'utilisateur. Aucun appel au MCP ne fait partie de
l'application, de son API ou de son fonctionnement hors ligne.

Les règles de partie et de tournoi (de « Partie » à « Mono / multi-deck »
ci-dessous) ont été relues le 2026-10-28 dans les règles de tournoi de la VEKN
(vekn.net/tournament-rules, sections citées entre parenthèses) et adoptées par
l'utilisateur pour le Lot 7 (P1 de `docs/lot7-plan-parties.md`). Elles ne sont
plus des repères à confirmer. Elles corrigent l'ancienne version de cette section
sur quatre points : seuil du GW, taille de la finale, VP de retrait, limite du
multi-deck. Elles sont codées depuis le Lot 7 en fonctions pures dans
`backend/app/services/vtes_rules.py`, à côté de la légalité de deck, et le GW certain
l'est aussi côté client (`frontend/src/offline/vtes/playRules.ts`), sur une table de
cas commune (`backend/tests/fixtures/certain_game_win_cases.json`) : toute évolution
du seuil touche les deux.

- **Carte** : deux catégories — **Crypt** (vampires / *imbued* : capacité, groupe,
  clan, disciplines, sect) et **Library** (un ou plusieurs types : Master, Action,
  Action Modifier, Ally, Combat, Equipment, Event, Political Action, Power,
  Reaction, Retainer).
- **Secte d'une carte de crypte** (lot Chercher, P13) : krcg ne la publie pas ; elle
  est dérivée du texte à l'import, comme le fait VDB : premier mot du texte, ou
  second après « Advanced, », s'il nomme Camarilla, Sabbat, Laibon, Independent ou
  Anarch ; un *imbued* est « Imbued ». Un premier mot inconnu est signalé, jamais
  deviné. Un *advanced* fusionné qui change de secte garde celle de sa face (six
  cartes au 2026-11-03). Fonction pure `crypt_sect`.
- **Exigence d'une carte de bibliothèque** (lot Chercher, P15) : secte et titre que
  la carte demande au vampire qui la joue, lus dans la colonne `Requirement` de
  `vteslibmeta.csv` (vtescsv), que krcg n'expose pas. Un titre implique sa secte
  (un Prince est Camarilla) ; « bishop » est un titre du Sabbat, contre VDB qui le
  range dans la Camarilla. Une exclusion (« non-anarch ») exige toute autre secte de
  vampire : la carte ne répond ni à Anarch ni à « secte non requise ». Black Hand et
  Seraph, traits du Sabbat, restent des valeurs brutes sans impliquer le Sabbat, comme
  les valeurs non filtrables (`non-sterile`, `capacity 7 or …`). Fonction pure
  `library_requirement`. Écart volontaire à VDB sur les disciplines de bibliothèque :
  les modes ET et SEULEMENT suivent le sens de krcg (P1 de `docs/lot-chercher-plan.md`).
- **Deck** : cinq règles, toutes vérifiées par le code depuis le Lot 2 passe 2
  (`backend/app/services/vtes_rules.py`, fonctions pures) — **Crypt ≥ 12** cartes ;
  crypt limitée à deux groupes **adjacents** au plus (1+2, 2+3, …, 6+7 ; jamais 2+4 ;
  un seul groupe toujours permis, les cartes de groupe « Any » étant neutres) ;
  **Library entre 60 et 90** cartes ; aucune carte **bannie** (à partir de sa
  `banned_on`, jour inclus) ; aucune carte **pas encore légale** (jouable à partir de sa
  `legal_from`, jour inclus). Les deux dates se lisent à une date d'évaluation passée
  en paramètre, et une carte sans date est tenue pour jouable. Les proxies comptent
  dans les effectifs. La légalité d'une **carte seule** à une date (lot Chercher, A5)
  se lit en deux booléens qui ne s'excluent pas, bannie et pas encore légale
  (`card_legality`) : *Playing for Keeps*, bannie le 1995-11-01 et légale à partir
  du 1996-01-14, est les deux entre ces dates. Elle a une jumelle TypeScript pour le
  filtre hors ligne, sur une table de cas commune (`card_legality_cases.json`).
  L'autorisation de jouer des proxies est une propriété du deck
  (`proxy_allowed`), car elle dépend du tournoi auquel le deck est destiné et non de
  la carte ou de la collection ; le nombre de proxies reste porté par chaque ligne
  (`proxy_quantity`), avec `quantity - proxy_quantity` exemplaires réels consommés.
  Une ligne qui n'en consomme aucun (tout en proxy) ne demande rien à la collection :
  elle n'exige ni entrée de stock ni acquisition, seulement un deck qui autorise les
  proxies. Un deck intégralement joué en proxy est donc légal et activable sans
  posséder une seule carte — conséquence assumée, pas effet de bord (la légalité ne
  regarde que la composition et le catalogue).
- **Partie** : en tournoi, **4 ou 5 joueurs** par table (5 = table idéale). Table
  directionnelle (proie / prédateur) → siège enregistré, facultatif. L'outil accepte
  de 2 à 6 joueurs pour une partie, borne de saisie et non règle VEKN.
- **Victory Points (VP)** (3.7.2) : **1 VP** au prédateur chaque fois que **sa proie**
  est évincée ; **1 VP** au dernier survivant ; **0,5 VP** à chaque joueur encore en
  lice à la fin du temps ; **0,5 VP** à un joueur qui se retire. Tous les VP sont des
  multiples de 0,5, et une table de *n* joueurs distribue au plus *n* VP, si bien
  qu'un joueur seul n'en dépasse jamais *n*.
- **Game Win (GW)** (3.7.1) : au joueur qui a **au moins 2 VP** et **strictement plus
  de VP** que chacun des autres ; pas de GW en cas d'égalité en tête. Le seuil vaut
  2 VP **à toute table** (l'ancien repère « 2,5 VP à 5 joueurs » était faux).
  Corollaire, seul contrôle possible sans les VP des autres : un joueur qui a plus de
  la moitié des VP que la table peut distribuer est seul en tête, donc a le GW dès
  qu'il a aussi 2 VP. Cette borne vaut *n*, mais *n* − 0,5 quand ses VP ne sont pas
  entières : une demi-VP suppose une fin au temps (au moins deux survivants à 0,5)
  ou un retrait (0,5 au joueur, rien à son prédateur), qui ôtent chacun au moins
  0,5 VP au total. Seuils : 2 VP à deux et à trois, 2,5 VP à quatre **et à cinq**,
  3,5 VP à six ; 2 VP à cinq restent à la déclaration. Règle **déduite** du barème,
  qui ne l'écrit pas, vérifiée par énumération de toutes les fins de partie
  (correction du 2026-11-02, décidée par l'utilisateur : elle posait 3 VP à cinq).
- **Points de tournoi (TP)** (3.7.3) : 60 / 48 / 36 / 24 / 12 selon le rang à la
  table (à 4 joueurs, la 3e place est vide : 60 / 48 / 24 / 12), ex aequo moyennés.
  **Non suivis par l'outil** : on ne saisit que ses propres VP et GW, ni sa place à la
  table ni le score des adversaires (P7 du plan du Lot 7).
- **Tournoi** (3.1) : au moins trois rondes préliminaires, puis une table finale des
  **cinq** mieux classés, facultative sous 8 joueurs (3.1.6). Classement des
  préliminaires par GW, puis VP, puis TP ; l'outil s'arrête aux VP. Le vainqueur est
  celui qui a le plus de VP **en finale seulement**, une égalité étant départagée par
  le classement des préliminaires ; les autres finalistes sont deuxièmes ex aequo
  (3.7.5), même si beaucoup d'organisateurs publient un ordre complet. Format
  **construit** ou **draft**, au choix de l'organisateur.
- **Mono / multi-deck** (3.1.5) : mono = même deck sur toutes mes parties du
  tournoi, finale comprise ; multi = deck variable d'une ronde à l'autre, annoncé à
  l'avance, **interdit en championnat national, en Grand Prix et en championnat
  continental**. Le règlement ne connaît pas de limite à 12 joueurs, que l'ancienne
  version de cette section donnait à tort. En multi, l'organisateur annonce avant la
  ronde 1 la règle du deck en finale (3.1.5a) : **meilleur deck** (celui de la
  meilleure ronde préliminaire, comparée par GW, puis VP, puis TP ; égalité parfaite :
  tirage au sort) ou **choix libre** (n'importe quel deck joué en préliminaires).
  Sans TP, l'outil admet en finale tous les decks à égalité sur GW et VP.
- **Version jouée d'un deck** (Lot 8, P1 à P3) : une partie ne pointe plus seulement
  le deck vivant, mais la liste jouée, figée par le serveur quand il applique
  l'écriture de la partie. Deux listes ne diffèrent que par carte × quantité totale :
  langue, extension et proxies ne coupent pas de version. Liste identique à la
  dernière version du deck : elle est reprise ; différente : une version suivante est
  numérotée (v1, v2…). **Dans un tournoi, une version par deck** : celle de la
  première partie figée qui le joue vaut pour toutes les autres, finale comprise (un
  deck ne change pas pendant un tournoi), et « Figer sur la liste actuelle » sur une
  partie de tournoi refige toutes celles qui jouent ce deck. Une amicale se fige
  partie par partie. Décision de l'utilisateur, pas règle VEKN codée.
- **Archétype** (Lot 8, P5) : liste fermée de six, pour mes decks comme pour ceux des
  adversaires, un seul choix, facultatif : Bleed, Vote, Wall, Toolbox, Rush, Combo
  (codes `bleed`, `vote`, `wall`, `toolbox`, `rush`, `combo`). Choix de l'utilisateur,
  aucun référentiel VEKN n'en publiant. Le **clan principal** d'un deck adverse se
  saisit dans les clans du catalogue ; celui de mes decks se déduit de la crypte de la
  version jouée (le clan qui y compte le plus d'exemplaires).
- **Positions à la table** (Lot 8, P7, P8) : le jeu tourne dans l'ordre des sièges.
  La proie du siège *n* est le siège *n* + 1 (le dernier a le premier pour proie), le
  prédateur le siège *n* − 1 ; la grande proie *n* + 2, le grand prédateur *n* − 2.
  Ce sont les positions **de départ**, les évictions ne sont pas saisies. À deux
  joueurs, l'adversaire est proie et prédateur ; à quatre, le siège d'en face est
  grande proie et grand prédateur ; à six, il n'a aucune position ; à trois ou moins,
  pas de grande position. Une partie sans mon siège sort de l'axe et se compte ; un
  siège sans ligne saisie est « inconnu ». Convention de l'outil, calculée côté client
  seulement (`frontend/src/features/analysis/analysisModel.ts`, `seatPositions`).
- **Langues** : stock compté séparément par langue. Langues en usage, arrêtées par
  l'utilisateur le 2026-11-28 : français, anglais, espagnol, allemand, portugais
  brésilien et latin, plus « autre » (`XX`). La base n'en sème que quatre (`EN`,
  `FR`, `ES`, `XX`, révision initiale) ; les trois autres restent à ajouter. La liste
  reste ouverte, puisque `language` est une table et non un enum : une langue
  s'ajoute par `POST /langues` (rôle `admin`), sans migration, et l'UI la propose
  dès que le miroir a relu `GET /langues`. Toute entrée de collection porte un code de langue, jamais vide.
  L'identité d'une carte (nom, règles, clan…) est indépendante de la langue. La table
  étant partagée entre comptes, l'ajout d'une langue est réservé au rôle `admin`
  depuis le Lot 6 (§7).

Le Lot 6 ne change aucune de ces règles : la légalité porte sur la composition et le
catalogue, qui est commun à tous les comptes. Seule la portée de la comptabilité du
stock et de l'identité d'un deck devient « par compte » (§6).

Le Lot 8 ne change pas non plus les règles de score ni de tournoi : le contrôle de
mono-deck regarde toujours le deck, pas sa version, et la légalité d'une version
jouée se lit par les mêmes cinq règles, à la date du tournoi.

Le Lot 9 n'ajoute aucune règle VEKN. La façon dont l'import choisit la version d'un
vampire réimprimé écrit sans groupe (déduite de la crypte, sinon la version
d'origine) est une **convention de l'import**, reprise de VDB et décrite au §11, pas
une règle de jeu ; elle réutilise la règle des groupes adjacents par une jumelle
TypeScript (`cryptGroupsLegal`).

Ces règles métier sont la responsabilité de l'agent **architecte-contrat** (skill
`regles-vtes`).

---

## 6. Modèle de données (relationnel)

> État courant, sans l'historique des lots : [`docs/reference/modele-donnees.md`](docs/reference/modele-donnees.md).

Modèle **livré au Lot 1** : `backend/app/models/` (SQLAlchemy 2.0), migration
initiale `backend/migrations/versions/*_schema_initial_du_suivi_vtes.py`, noms en
anglais technique. Les noms français de l'ancien tableau ne servent plus que de
repère de vocabulaire (`Stock` → `card_copy`, `DeckCarte` → `deck_card`, etc.).

Le Lot 2 passe 2 l'a étendu par deux révisions, à la suite de la révision initiale
`a59a3613de12` : `de3b00e38c8d` (archivage et suppression logique des decks) puis
`5dc50e3c1701` (discriminant de deck, decklist figée, `card.legal_from`, statuts).
Le Lot 3 ajoute une quatrième révision, `8cc70f4bbbcc` : la table `sync_operation`,
journal d'idempotence de `/sync` (§7, §11), ce qui porte le modèle à 23 tables.
Cette révision ne touche qu'une table neuve, sans mode batch, et se rejoue hors ligne
(`upgrade 5dc50e3c1701:8cc70f4bbbcc --sql`), contrairement aux deux précédentes.
Le Lot 4 en ajoute deux, sans table nouvelle : `6c9a178b7a1d` (`proxy_allowed` passe de
`card_copy` à `deck`) puis `b7e41d0c9a52` (l'extension entre dans la clé du stock, et
`card_set.is_placeholder` marque l'extension tampon de l'import). Toutes deux passent
par le mode batch et ne convertissent aucune donnée : montée comme descente refusent de
s'exécuter (`RuntimeError`, avant toute modification) si `card_copy`, `deck_card` ou
`deleted_deck_card` contiennent des lignes (§11, Lot 4).
Une septième révision, `f3a91c47b2de`, détache `deck_card` de la collection : ses clés
étrangères visent `card_printing` (carte + extension) et `language` au lieu de
`card_copy`. Elle ne convertit aucune donnée et n'a pas de garde de vacuité — toute
ligne en place satisfaisait déjà les nouvelles contraintes —, donc elle **s'applique sur
une base peuplée**, et sa montée se rend même hors ligne
(`upgrade b7e41d0c9a52:f3a91c47b2de --sql`). Sa descente, elle, refuse de tourner
(`RuntimeError`) s'il existe une ligne tout-proxy sans entrée de collection : c'est
exactement ce que la clé étrangère restaurée interdirait.
Le Lot 6 ajoute les huitième et neuvième révisions. `32d62f354d89` (R8, « comptes et
sessions ») crée `user_account` et `auth_session` et insère le compte historique
(`id = 1`, rôle `admin`, mot de passe inutilisable `!`), sans toucher aux tables
existantes. `89695b77ef45` (R9, « propriétaire sur les données ») pose `user_id` sur
neuf tables et **convertit les données** : chaque ligne existante est rattachée au
compte `1` par une valeur constante, tables vides comprises, sans garde de vacuité.
C'est la première révision du projet qui réécrit des données métier (D5 du plan, §11
Lot 6). Comme `f3a91c47b2de`, les tables sont renommées puis recréées à la main, hors
mode batch, et la montée des deux révisions se rend hors ligne (`--sql`). Les
descentes refusent de tourner (`RuntimeError`, avant toute modification) dès qu'il
existe un autre compte que le compte historique (R8) ou une ligne qui lui appartient
(R9) : en pratique, on ne redescend pas sous le Lot 6 avec un second compte.
Le Lot 7 ajoute les dixième et onzième révisions, sans table nouvelle.
`783b24f9e769` (R10, « pratique de jeu ») pose sur `tournament` `player_count`,
`event_tier` et `final_deck_rule` avec leurs CHECK, sur `game` les CHECK et index
partiels qui lient ronde et tournoi, sur `sync_operation` les colonnes `player_id`,
`venue_id`, `tournament_id` et `game_id`, élargit les CHECK d'enum du journal, et
**insère un « Moi » par compte** (deuxième conversion de données après R9). Recréer
`sync_operation` pour ses CHECK oblige à recopier le journal, seule table peuplée du
lot. Sa descente refuse de tourner dès qu'il existe une partie, un tournoi, une
participation ou une opération du Lot 7 au journal. `e2a7819dd4a2` (R11,
« identifiants jamais réattribués ») passe `venue`, `player`, `tournament` et `game` en
`AUTOINCREMENT` : ces tables se suppriment physiquement, et SQLite redonnait sinon
l'identifiant d'une ligne supprimée à la suivante, si bien qu'une `client_ref` du
journal visant la ressource supprimée désignait en silence la nouvelle. La séquence
est posée au plus grand identifiant que les lignes ou le journal citent encore. Les
deux révisions suivent la forme de R9 (renommage puis recréation à la main, hors mode
batch) et se rendent hors ligne (`--sql`).
Le lot Chercher ajoute la douzième révision, `8ab23342a26f` (R12, A3 du plan) : un
`ADD COLUMN` nullable, `card.library_requirement`, recopie brute de l'exigence de
`vteslibmeta.csv`, sans recréer `card` (visée par six clés étrangères) ni convertir de
données. Elle se rend hors ligne dans les deux sens et sa descente retire la colonne
sans garde, l'exigence étant la copie d'une source publique qu'un rejeu de l'import
rétablit. La secte, elle, n'a demandé aucune migration : `card.sect_id` existait depuis
le Lot 1 et l'import la remplit.
Le Lot 8 ajoute la treizième révision, `ac6cda5ad252` (R13, A1 et A8 du plan) : trois
tables neuves, `deck_version`, `deck_version_card` et `tournament_deck_version` ;
`participation` recréée (joueur nullable, `deck_version_id` et trois champs de deck
adverse) ; `deck` recréée pour le CHECK de son archétype, qui passe d'un texte libre à
l'enum `DeckArchetype`. Une seule conversion : un archétype égal à l'un des six codes
une fois replié (`fold_text`, « Toolbox » → `toolbox`) est converti, un archétype vide
ou fait d'espaces devient NULL, et toute autre valeur fait **refuser la montée**
(`RuntimeError` avant toute modification, valeurs fautives citées) : la migration ne
devine pas qu'un « stealth bleed » est un Bleed. Forme de R9 (renommage puis
recréation à la main) ; la montée se rend hors ligne mais appelle `fold_text`, donc se
joue sur une connexion ouverte par l'application, pas dans le client `sqlite3` nu. La
descente rend les archétypes en texte, refuse de tourner dès qu'il existe une version
ou un champ adverse, et ne se rend pas hors ligne (sa garde lit la base, comme celle
de R10). Elle n'a été appliquée sur aucune base peuplée réelle, la base de
développement ayant été reconstruite à neuf (F0) : les tests d'aller-retour sur une
base peuplée par les fixtures sont sa seule garantie avant la mise en production.
Le Lot 9 ajoute la quatorzième révision, `5f2b8e9d0c41` (R14, A6 du plan) : un
`ADD COLUMN` nullable, `deck.vdb_deck_id` (`VARCHAR(64)`), sur le patron de R12, sans
recréer `deck` ni convertir de données. Ni index, ni unicité, ni CHECK : le motif de
l'identifiant est tenu par le schéma, seul chemin d'entrée, un CHECK ayant obligé à
recréer une table visée par quatre clés étrangères. La montée se rend hors ligne ; la
descente refuse de tourner dès qu'un deck est lié (le lien est une saisie de
l'utilisateur, qu'aucun réimport ne rétablirait) et, comme celles de R10 et R13, ne se
rend pas hors ligne.
Le Lot 12 ajoute la quinzième révision, `c4e8a1f2d7b3` (R15, A2 du plan) : deux
`ADD COLUMN` nullables sur `auth_session`, `user_agent` (`VARCHAR(256)`) et
`last_used_at`, sur le patron de R12 et R14, sans index ni conversion ; un
`last_used_at` nul se lit comme `created_at`, si bien qu'une session ouverte avant le
lot n'a rien à convertir. Le CHECK `expires_after_creation` n'est pas touché. Montée
et descente se rendent hors ligne, la descente retire les colonnes sans garde (rien
n'y est une saisie). C'est la **première révision appliquée à la base de
production**, après un essai sur une copie de la base servie.
Le Lot 13 ajoute la seizième révision, `dda2c510a2f2` (R16, A2 du plan) : deux
tables neuves, `deck_share` et `deck_share_card`, sans toucher aux tables existantes
ni convertir de données. La montée se rend hors ligne ; la descente refuse de tourner
dès qu'un lien existe (une saisie déjà envoyée à des tiers) et, comme celles de R10,
R13 et R14, ne se rend pas hors ligne. Essayée le 2026-11-22 sur une copie de la base
de production (les 28 tables existantes identiques ligne à ligne).
Le lot Compte-rendu ajoute la dix-septième révision, `b3f1c7a9e2d4` (R17, A2 du plan) :
deux tables neuves, `tournament_report` et `tournament_report_version`, sans toucher
aux tables existantes ni convertir de données. Aucun type d'opération `/sync` nouveau,
donc le journal et ses CHECK ne bougent pas. La montée se rend hors ligne ; la descente
refuse de tourner dès qu'un compte-rendu existe et ne se rend pas hors ligne.
Appliquée en production le 2026-11-26, troisième révision à l'être, après un essai sur
une copie de la base servie (les 30 tables existantes identiques ligne à ligne).
La v1.2.2 ajoute la dix-huitième révision, `e6d2a4b8c1f5` (R18, A8 de
`docs/v1.2.2-plan.md`) : un `ADD COLUMN` non nullable, `tournament_report.include_my_notes`
(`BOOLEAN NOT NULL DEFAULT 1`), sur le patron de R12, R14 et R15, sans recréer la
table ni convertir de données ; un compte-rendu existant passe à vrai, ce qui ne change
pas son instantané. La montée se rend hors ligne ; la descente refuse de tourner dès
qu'un compte-rendu a la case décochée, seule valeur qu'elle perdrait, et ne se rend
pas hors ligne.
La v1.2.2 ajoute aussi la dix-neuvième révision, `f7a3c9e1b5d2` (R19, A9 du plan) :
`ADD COLUMN user_account.display_name VARCHAR(64)`, nullable, le nom à afficher dans
les comptes-rendus, sur le patron de R15. La montée se rend hors ligne ; la descente
refuse de tourner dès qu'un compte a un nom (une saisie, comme le lien VDB de R14) et
ne se rend pas hors ligne. R18 et R19 ont été appliquées ensemble en production le
2026-11-28, quatrième et cinquième révisions à l'être, après un essai sur une copie de
la base servie (sauvegarde de la nuit du 2026-11-27 : les 30 autres tables identiques
ligne à ligne, `display_name` nul sur les sept comptes, `tournament_report` encore vide
en production). Le modèle compte **32 tables** et dix-neuf révisions.

| Domaine | Tables | Points clés |
| --- | --- | --- |
| Comptes | `user_account`, `auth_session` | Lot 6. `user_account` : `email` (identifiant de connexion, unique, rogné et mis en minuscules à l'écriture comme à la recherche), `username` (handle public unique, `^[A-Za-z0-9_-]{3,32}$`), `password_hash` (chaîne PHC Argon2id, `!` pour un mot de passe inutilisable), `role` (`user`/`admin`, CHECK nommé), depuis la v1.2.2 (R19) `display_name` (nom à afficher dans les comptes-rendus, 64 caractères au plus, une ligne, nullable). `auth_session` : `user_id` (FK, `ON DELETE CASCADE`), `token_hash` (SHA-256 du jeton, unique ; jamais le jeton en clair), `created_at`, `expires_at` (connexion + 14 jours, jamais repoussé, jusqu'au Lot 12). Révoquer une session, c'est supprimer sa ligne. Depuis le Lot 12 (R15) : `user_agent` (en-tête de la connexion ou de l'inscription, débarrassé des caractères non imprimables, coupé à 256, nul s'il manque) et `last_used_at` (posé par le renouvellement, nul lu comme `created_at`) ; `expires_at` glisse, au plus une fois par jour, jusqu'à `min(maintenant + 14 jours, created_at + 90 jours)` |
| Référence | `language`, `clan`, `discipline`, `sect`, `card_type`, `card_set`, `venue`, `bundle` | tout est partagé entre comptes, sauf `venue`, privée à chaque compte depuis le Lot 6 (`user_id`, nom unique par compte) ; `language` est une table ouverte (seed EN/FR/ES/XX « autre »), pas un enum ; `bundle` = produit (précon) rattaché à une extension ; `card_set.is_placeholder` marque l'extension tampon créée par l'import pour une carte publiée sans impression (§11, Lot 4) |
| Catalogue | `card`, `card_type_link`, `card_discipline_link`, `card_printing`, `card_printing_occurrence`, `card_translation` | `card` = identité indépendante de la langue, clé naturelle `vekn_id` ; dates de légalité `banned_on` et `legal_from` ; `sect_id` rempli par l'import pour toute carte de crypte (secte dérivée du texte, lot Chercher), nul en bibliothèque ; `library_requirement`, exigence brute de `vteslibmeta.csv`, lue à la sortie par `library_requirement` (R12) ; index non unique `ix_card_name_group_code_advanced` (retrouver un vampire par son triplet nom + groupe + advanced) ; `card_translation` (nom, texte, flavor, image par langue) ; impressions = carte × extension, avec occurrences détaillées (rareté, précon + copies, date) |
| Collection | `card_copy`, `deck`, `deck_card`, `deleted_deck_card` | identité d'inventaire **carte × langue × extension** (Lot 4) : PK de `card_copy` (`card_id`, `language_code`, `card_set_id`), FK composite vers `card_printing`, si bien que la base refuse un exemplaire dans une extension où la carte n'a pas été imprimée ; `deck_card` reprend les trois colonnes dans sa PK, mais ses FK visent `card_printing` (carte + extension) et `language`, pas `card_copy` — une ligne entièrement jouée en proxy ne consomme rien et n'a donc pas d'entrée de collection en face (`f3a91c47b2de`) ; `deleted_deck_card` garde l'extension, avec une FK vers `card_set` seulement (une decklist figée ne réserve rien, pas même l'extension tampon) ; `deck.proxy_allowed` porte l'autorisation de proxy. Depuis le Lot 6 : `user_id` en tête de la PK de `card_copy` (`user_id`, `card_id`, `language_code`, `card_set_id`), si bien que deux comptes ont chacun leur entrée pour la même impression et la même langue ; `deck.user_id`, avec l'unicité `uq_deck_user_id_name_discriminator` et une unicité (`id`, `user_id`) qui sert de cible aux FK composites ; `deck_card.user_id`, copie de celui du deck garantie par la FK composite (`deck_id`, `user_id`) → `deck`, qui rend la correspondance avec `card_copy` à nouveau une égalité de quatre colonnes depuis que `f3a91c47b2de` a retiré la FK entre elles ; `deleted_deck_card` sans `user_id` (elle se lit par son deck et ne compte dans aucune somme). Depuis le Lot 8 : `deck.archetype` est l'enum `DeckArchetype` (six codes, CHECK `ck_deck_deck_archetype`, nullable). Depuis le Lot 9 : `deck.vdb_deck_id`, identifiant du deck VDB dont le deck a été importé par son adresse (`^[A-Za-z0-9:_-]{1,64}$`, nullable, sans index ni unicité : deux decks liés au même deck VDB restent possibles), posé à la création seulement |
| Versions jouées | `deck_version`, `deck_version_card` | Lot 8. `deck_version` : `user_id`, `deck_id`, `number` (≥ 1, unique par deck), `created_at` seul (une version ne se modifie jamais), en `AUTOINCREMENT` ; FK composite (`deck_id`, `user_id`) → `deck`, et unicité (`id`, `deck_id`, `user_id`) qui sert de cible à `participation`. `deck_version_card` : carte × quantité (≥ 1), PK (`deck_version_id`, `card_id`), FK vers `card` seulement, comme `deleted_deck_card` vers `card_set` : une liste figée ne réserve rien. Pas d'empreinte, la comparaison se fait en mémoire. Une version vide existe (deck joué sans carte) |
| Partage | `deck_share`, `deck_share_card` | Lot 13. `deck_share` : un lien public vers la liste d'un deck, en `AUTOINCREMENT` ; FK composite (`deck_id`, `user_id`) → `deck` (la ligne d'un deck supprimé reste, si bien que son figé garde sa FK) ; `token`, huit caractères de `[A-Za-z0-9_]` en clair, unique, sous CHECK (`GLOB`, propre à SQLite) ; `kind` (`live`, `frozen`), `show_notes`, `created_at` ; pour un figé seulement (CHECK `ck_deck_share_frozen_fields_match_kind`), `frozen_name` obligatoire, `frozen_archetype`, `frozen_notes` (copiées seulement si `show_notes`) et `deck_version_id` (FK composite vers `deck_version`, provenance). Pas d'`updated_at` : un lien se crée puis se purge. `deck_share_card` : carte × quantité (≥ 1) d'un figé, FK vers `card` seulement, supprimée avec son lien (`ON DELETE CASCADE`). Les versions du Lot 8 ne voient pas les liens |
| Comptes-rendus | `tournament_report`, `tournament_report_version` | Lot Compte-rendu. `tournament_report` : au plus un par tournoi (unicité de `tournament_id`), FK composite (`tournament_id`, `user_id`) → `tournament`, en `AUTOINCREMENT` ; `token` nul ou au format du Lot 13 (CHECK `ck_tournament_report_token_format`), unique ; `include_opponent_notes` et `show_previous_versions`, faux par défaut ; depuis la v1.2.2 (R18), `include_my_notes`, vrai par défaut ; `created_at`. `tournament_report_version` : `report_id` (`ON DELETE CASCADE`), `number` (≥ 1, unique par compte-rendu), `created_at`, `snapshot` (texte JSON canonique de `ReportSnapshot`, clés triées : deux versions sont égales si leurs textes le sont). Un tournoi ne se supprime pas tant qu'il a un compte-rendu (service) |
| Pratique | `player`, `tournament`, `game`, `participation`, `tournament_deck_version` | `user_id` posé dès le Lot 6 (D7), routes et données au Lot 7 ; exactement un « Moi » **par compte**, créé par R10, à l'inscription et par `manage_accounts.py create`, renommable mais jamais supprimable (index unique partiel `ux_player_is_me` en dernier filet) ; nom de joueur et de lieu unique par compte ; FK composites (`…_id`, `user_id`) entre partie, tournoi, lieu, participation et deck, si bien que la base refuse qu'une partie pointe le deck ou le tournoi d'un autre compte (une colonne nullable à NULL désactive le contrôle, `MATCH SIMPLE`) ; `tournament.event_tier` (`standard` par défaut, `national_championship`, `grand_prix`, `continental_championship`), `final_deck_rule` (`best_performing`, `free_choice` ou nul, nul imposé en mono), `player_count` saisi et nullable, `my_ranking` saisi et contrôlé ; une partie hors tournoi est `casual`, une préliminaire porte un numéro de ronde unique dans son tournoi, une seule finale par tournoi (CHECK et index partiels) ; VP et GW seulement sur la ligne du « Moi », `participation.game_win` déclaré, posé par le serveur quand il est certain ; une ligne d'adversaire peut pointer un de mes decks prêté ; `venue`, `player`, `tournament` et `game` en `AUTOINCREMENT` (R11) ; aucun point de tournoi ni place à la table. Depuis le Lot 8 : `participation.player_id` nullable (adversaire non nommé, P6 ; l'unicité (`game_id`, `player_id`) tient, SQLite ne comparant pas les NULL), `deck_version_id` avec une FK composite (`deck_version_id`, `deck_id`, `user_id`) → `deck_version` et le CHECK `ck_participation_version_requires_deck`, et sur une ligne d'adversaire `opponent_deck_name` (120 caractères), `opponent_deck_archetype` (`DeckArchetype`) et `opponent_clan_id` (FK vers `clan`). `tournament_deck_version` (A9) : PK (`tournament_id`, `deck_id`), `deck_version_id` et `frozen_by_game_id`, non nul et sans cascade, si bien que la base refuse de supprimer la partie qui a figé tant que la ligne la désigne ; le service la fait passer à la partie restante au plus petit identifiant, ou la retire |
| Synchronisation | `sync_operation` | journal d'idempotence de `POST /sync` (Lot 3) : `operation_id` (clé, unique **par compte** depuis le Lot 6 : `uq_sync_operation_user_id_operation_id`), empreinte du corps reçu, verdict rendu (`applied`/`replayed`/`rejected`), `client_ref` et `deck_id` pour résoudre un deck créé hors ligne. Sans clé étrangère, en ajout seul : son `user_id` (Lot 6) est un identifiant, pas une relation, et l'index partiel des `client_ref` appliquées porte sur (`user_id`, `client_ref`). Reste portable pour Barrin et ne retient rien du cycle de vie des decks. Son `downgrade` supprime la table, donc le journal — à garder en tête avant tout retour arrière, comme pour `deleted_deck_card` (§11) |

**Identité et cycle de vie d'un deck** (passe 2) : `deck.name` n'est plus unique ; il
est accompagné d'un `discriminator` de quatre chiffres (« 0001 » à « 9999 », le format
est garanti par un CHECK), tiré par le serveur, et c'est le couple (nom, discriminant)
qui est unique parmi **tous les decks d'un même compte**, supprimés compris (Lot 6, D2 ;
au Lot 2, l'unicité valait sur toute la base). Le serveur tire le discriminant parmi
ceux que le compte n'a pas encore pris pour ce nom, et le 409 d'épuisement des 9999
discriminants ne compte que les decks du compte. Deux comptes peuvent donc avoir chacun
un « Banu Princes#1234 » : un deck ne se désigne plus de façon univoque sans son
propriétaire, à garder en tête pour l'import VDB (Lot 9). Deux horodatages UTC portent
le cycle de vie, indépendamment du statut : `archived_at` (rangé) et `deleted_at`
(supprimé logiquement). `DeckStatus` se réduit donc à `draft` et `active` : « rangé »
et « supprimé » sont des dates, pas des statuts, et désarchiver n'oblige pas à deviner
quel statut restaurer.

Choix transverses : dates/heures stockées en **UTC** (les schémas d'entrée exigent un
fuseau et normalisent, les schémas de lecture ressortent un instant explicite suffixé
« Z ») ; enums fermés (catégorie de carte, statut de deck, archétype depuis le Lot 8,
mono/multi, format, type de ronde, type de coût, exigence de discipline, type d'occurrence) portés
par des CHECK nommés en base ; SQLite avec `PRAGMA foreign_keys = ON` sur chaque
connexion (`backend/app/db/session.py`) — sauf pendant une migration, où
`migrations/env.py` les coupe le temps du mode batch (qui recrée les tables, et vidait
`deck_card` en cascade) puis passe un `PRAGMA foreign_key_check` avant de rendre la
main. Le contenu d'un bundle n'est pas une table :
c'est la projection des occurrences `precon` qui le désignent (`BundleContentRead`),
au format carte × exemplaires, entrée prévue pour verser un produit dans le stock.

Langues tranchées le 2026-11-28 (§5) : six en usage plus « autre », liste ouverte.
La secte est tranchée depuis le lot Chercher : dérivée du texte
à l'import (§5), elle remplit `card.sect_id` pour les 1822 cartes de crypte, toujours
nullable pour la bibliothèque. VP et GW sont tranchés depuis la relecture VEKN du
Lot 7 (§5) et codés au Lot 7. La sémantique du proxy est tranchée depuis le Lot 2, et
portée par le deck depuis le Lot 4 (§11).
Le prérequis de secte et de titre des cartes de bibliothèque est structuré depuis le
lot Chercher (`vteslibmeta.csv`, §5) ; les autres valeurs (capacité, Gehenna,
`non-sterile`…) restent brutes et non filtrables.

**Règles portant sur plusieurs lignes** (non exprimables en simples contraintes de
colonne) → en logique de service + tests :

- deck légal, les cinq règles du §5 — *fait au Lot 2* (`services/vtes_rules.py`) ;
- comptabilité du stock : pour **chaque compte** et chaque entrée de sa collection
  (carte × langue × extension), la somme des exemplaires réels
  (`quantity - proxy_quantity`) alloués par les decks vivants **de ce compte**
  (archivés compris) ne dépasse pas `quantity_owned`. Une ligne de deck qui consomme au
  moins un exemplaire réel exige une entrée du même compte ; les decks d'un autre
  compte n'entrent jamais dans la somme, ni dans le message d'un 409 — *fait au Lot 2,
  par impression au Lot 4, par compte au Lot 6* (`services/stock.py`, où toutes les
  fonctions de comptabilité prennent le compte en paramètre obligatoire, sans valeur par
  défaut, pour qu'un oubli échoue au typage au lieu de compter globalement) ;
- tournoi mono-deck → toutes mes participations pointent le même deck, « mes »
  désignant le joueur `is_me` du compte propriétaire du tournoi (Lot 6), les
  participations sans deck étant ignorées et un deck prêté à un adversaire n'entrant
  pas en compte — *fait au Lot 7* ;
- cohérence VP/GW (§5 : VP en multiples de 0,5 et bornés par la table, GW à 2 VP au
  moins, GW certain au-delà de la moitié des VP que la table peut distribuer) — *fait
  au Lot 7* ;
- multi-deck interdit aux trois niveaux de championnat, et deck de finale conforme à
  la règle annoncée (§5), contrôle rejoué par toute écriture qui peut le rompre
  (préliminaire modifiée, déplacée ou supprimée, règle ou politique changée) — *fait
  au Lot 7* ;
- classement final saisi, borné par le nombre de joueurs, de 1 à 5 si j'ai joué la
  finale, 1 si j'y ai le GW — *fait au Lot 7* ;
- gel de la liste jouée (§5) : dans une partie, un deck n'a qu'une version, quelle
  que soit la ligne qui le joue ; dans un tournoi, une ligne `tournament_deck_version`
  existe pour un deck si et seulement si une partie du tournoi le joue, et toutes ces
  parties portent sa version. Seules la création, le remplacement de la table, le
  changement de tournoi et le drapeau `refreeze_decklists` décident des versions ;
  toute autre écriture les garde — *fait au Lot 8* (`services/deck_versions.py`) ;
- champs de deck adverse seulement sur une ligne d'adversaire qui ne joue pas un de
  mes decks ; une ligne sans joueur porte un siège, un deck prêté ou un champ adverse
  (des notes seules ne suffisent pas), jamais de VP — *fait au Lot 8* ;
- réconciliation stock ↔ decks (optionnel, cf. §11).

---

## 7. Contrat d'API (contract-first)

> État courant, sans l'historique des lots : [`docs/reference/contrat-api.md`](docs/reference/contrat-api.md).

Le **contrat OpenAPI est la source de vérité** partagée front/back. Flux :
schémas Pydantic → OpenAPI (`contracts/openapi.json`) → client TS typé côté front.
Aucun type d'API réécrit à la main côté front.

Ressources principales (REST) : `/cartes`, `/stock`, `/decks`,
`/decks/{id}/cartes`, `/joueurs`, `/lieux`, `/tournois`, `/parties`,
`/parties/{id}/participations`. Endpoint de synchronisation pour la file offline :
`POST /sync` (opérations idempotentes, clé d'idempotence côté client) — livré au Lot 3.

Livré aux Lots 2 à 13 et au lot Compte-rendu (chemins en français, `operationId` en
anglais camelCase), 71 opérations sur 45 chemins depuis la v1.2.2 :

| Route | Rôle |
| --- | --- |
| `POST /inscription` (`signUp`) | Lot 6. Crée un compte (`email`, `username`, `password`), actif aussitôt, rôle `user` posé par le serveur (un `role` envoyé rend 422, comme tout champ inconnu), et ouvre la session : 201 `UserRead` + `Set-Cookie` ; 409 adresse ou nom déjà pris ; 429 + `Retry-After` |
| `POST /connexion` (`logIn`) | Lot 6. Ouvre une session : 200 `UserRead` + `Set-Cookie` ; 401 unique pour un identifiant inconnu et un mauvais mot de passe ; 429 + `Retry-After`. Depuis le correctif du 2026-11-21, `identifier` porte l'adresse ou le nom d'utilisateur (« @ » ou non) ; `email`, obsolète, reste accepté pour une coquille v1.1.0 ; exactement l'un des deux (422 sinon) |
| `POST /deconnexion` (`logOut`) | Lot 6. Supprime la session courante et efface le cookie ; 204 toujours, même sans session valide |
| `GET /moi` (`readCurrentUser`) | Lot 6. Compte de la session (`UserRead` : `id`, `email`, `username`, `role`, `created_at`, et `display_name` depuis la v1.2.2) ; 401 sans session |
| `PATCH /moi` (`updateCurrentUser`) | v1.2.2. Règle le nom à afficher dans les comptes-rendus (`UserUpdate` : `display_name`, rogné, 64 caractères au plus, une seule ligne, vide ou `null` l'efface, omis ne change rien) ; rend `UserRead` ; 422 pour un caractère de contrôle ou un champ inconnu ; en ligne seulement, hors `/sync` |
| `POST /moi/mot-de-passe` (`changePassword`) | Lot 12. `current_password`, `new_password` (règles de l'inscription) ; 204 ; rehache et ferme les autres sessions du compte, la courante gardée, en une transaction ; **422** « Mot de passe actuel incorrect. » sur `current_password`, jamais 401 ; 429 + `Retry-After` au-delà de `PASSWORD_CHANGE_RATE_LIMIT` (5 par minute). Ordre : 401, 422, 429 |
| `GET /moi/sessions` (`listSessions`) | Lot 12. Sessions non expirées du compte (`SessionRead` : `id`, `created_at`, `last_used_at`, `expires_at`, `user_agent`, `current`), la courante en tête puis par dernière utilisation décroissante |
| `DELETE /moi/sessions/{session_id}` (`revokeSession`) | Lot 12. 204 ; 404 « Session N introuvable. » pour une session inconnue, expirée ou d'un autre compte ; **409 pour la session courante**, qui se ferme par la déconnexion (seule à purger la base locale) |
| `DELETE /moi/sessions` (`revokeOtherSessions`) | Lot 12. 204 ; ferme toutes les sessions sauf la courante, idempotente |
| `GET /moi/export` (`exportAccount`) | Lot 12. `AccountExport` en JSON (`format_version` 3 depuis la v1.2.1, qui y ajoute `tournament_reports` après les `shares` sans jetons du Lot 13, forme 2 ; `display_name` depuis la v1.2.2, sans changer `format_version` ; `exported_at`, `schema_revision` lue dans `alembic_version`), `Content-Disposition: attachment; filename="gurchon-hall-<username>-<AAAA-MM-JJ>.json"`, exposé en CORS ; compte sans identifiant ni secret, collection, decks archivés et supprimés avec leurs lignes ou leur liste figée et leurs versions jouées, joueurs, lieux, tournois, parties et tables. Cartes par `vekn_id` et nom, extensions par abréviation ; ni `auth_session` ni `sync_operation` |
| `GET /cartes`, `GET /cartes/{id}` | recherche (`q`, `category`, `clan_id`, `limit`, `offset`) et fiche complète du catalogue, en lecture seule ; chaque carte porte `card_set_ids` (ses impressions) et `latest_card_set_id` (sa dernière version, §11 Lot 4). Depuis le lot Chercher, la liste rend `CardSearchItem` : tout ce que les filtres hors ligne demandent (secte, types et disciplines dans un ordre stable, texte, coûts, prérequis, dates de légalité, exigence lue en `required_sects`, `required_titles`, `requires_titled`, `requires_non_titled`, `other_requirements`) et les noms traduits (`translated_names`) ; la fiche gagne l'exigence |
| `GET /extensions` | liste des extensions du catalogue, marqueur `is_placeholder` compris (Lot 4) |
| `GET /bundles`, `GET /bundles/{id}` | produits et leur contenu (carte × exemplaires) |
| `POST /bundles/{id}/stock` | verse le contenu d'un produit dans le stock (`language_code`, `count`), chaque carte sous l'extension du produit ; 409 si un total dépasserait le plafond entier |
| `GET/POST /langues` | liste ouverte des langues ; lecture publique, ajout réservé au rôle `admin` (403 pour un compte `user`, Lot 6) |
| `GET/POST /stock`, `GET/PATCH/DELETE /stock/{card_id}/{language_code}/{card_set_id}` | collection, une entrée par carte, langue et extension ; filtre `card_set_id` sur la liste ; 404 pour une extension où la carte n'a pas été imprimée |
| `GET /decks` | liste filtrée par `state` (`active` par défaut, `archived`, `all`), `status` et `q` ; tri nom puis discriminant. Les decks supprimés n'y figurent jamais |
| `POST /decks` | crée un deck, avec son autorisation de proxy (`proxy_allowed`, faux par défaut) ; le discriminant est tiré par le serveur, jamais fourni par le client ; depuis le Lot 8, `archetype` est un des six codes de `DeckArchetype` ou nul (422 sinon, sans repli de casse), dans `DeckCreate`, `DeckUpdate` et `DeckRead` ; depuis le Lot 9, `vdb_deck_id` facultatif dans `DeckCreate` (même motif que la route VDB, 422 sinon), obligatoire et nullable dans `DeckRead`, absent de `DeckUpdate` (ni lien après coup, ni « délier ») |
| `GET /decks/{id}` | deck et composition ; un deck supprimé se lit encore, en lecture seule, depuis sa decklist figée |
| `PATCH /decks/{id}` | modification partielle, `proxy_allowed` compris (409 s'il est retiré à un deck qui joue des proxies), et archivage ou désarchivage par le champ `archived` (`true` / `false`) |
| `DELETE /decks/{id}` | suppression **logique**, réservée à un deck archivé |
| `GET /decks/{id}/legalite` | verdict daté (`evaluated_on`) : les cinq règles du §5, les seuils, les groupes de crypt, les cartes bannies et pas encore légales, et `issues` en clair |
| `POST /decks/{id}/cartes`, `PATCH/DELETE /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}` | composition du deck ; une ligne qui consomme au moins un exemplaire réel est allouée depuis l'entrée de stock du même triplet, une ligne entièrement en proxy n'en exige aucune (`f3a91c47b2de`) |
| `GET /decks/{id}/versions` (`listDeckVersions`) | Lot 8. Versions jouées par numéro croissant, chacune avec sa date, ses cartes (carte × quantité, par identifiant croissant) et ses comptes crypte et bibliothèque ; liste vide pour un deck jamais joué, lisible pour un deck supprimé |
| `GET /decks/{id}/versions/{number}/legalite` (`getDeckVersionLegality`) | Lot 8. Les cinq règles du §5 sur la liste figée de la version, à la date `on` (jour UTC par défaut) : `DeckVersionLegality`, soit `DeckLegality` plus `deck_version_id` et `number` ; 404 pour un numéro que le deck n'a pas |
| `GET /vdb/decks/{vdb_deck_id}` (`readVdbDeck`) | Lot 9. Lit `https://vdb.im/api/deck/<id>` et rend `VdbDeckRead` (`vdb_deck_id` rendu par VDB, `name`, `author`, `description`, `cards` en `{vekn_id, quantity}` par identifiant croissant, `fetched_at`) ; ne stocke rien, n'apparie aucun nom. Identifiant au motif fermé `^[A-Za-z0-9:_-]{1,64}$` (422 sinon), hôte et chemin fixés dans le code, délai de 10 s, réponse bornée à 256 Ko, aucune redirection suivie. 404 « Deck VDB introuvable. » quand VDB répond 400 ou 404, 502 avec un motif pour toute autre panne ou forme inattendue, 429 + `Retry-After` au-delà de `VDB_RATE_LIMIT` (20 par minute et par IP). Ordre : 401, puis 422, puis la limite |
| `GET/POST /decks/{id}/partages` (`listDeckShares`, `createDeckShare`) | Lot 13. Liens publics du deck (`DeckShareRead` : `id`, `token`, `kind`, `show_notes`, `created_at`, `frozen_name`, `deck_version_number`, `deck`), lisibles pour un deck supprimé ; création d'un vivant (`live`) ou d'un figé (`frozen`, de la liste courante ou d'une version jouée par `deck_version_number`) : 201, 409 pour un deck supprimé, 422 pour `deck_version_number` sur un vivant |
| `GET/DELETE /moi/partages` (`listMyShares`, `purgeShares`) | Lot 13. Tous les liens du compte, decks supprimés compris ; purge, **seul moyen de révoquer** : `scope` `selected` (avec `share_id` répété, decks supprimés compris, refusée en entier pour un lien inconnu ou d'un autre compte, 404), `deleted_decks` ou `all` ; 200 `{"revoked": n}` |
| `GET /listes/{token}` (`readSharedDecklist`) | Lot 13. **Publique**, sans session ni cookie : `SharedDecklistRead` (`name`, `archetype`, `kind`, `frozen_at`, `author`, `notes`, `cards` en `{card: CardSearchItem, quantity}`, `reprinted_card_ids`). Jeton au motif `^[A-Za-z0-9_]{8}$` (422), puis 429 + `Retry-After` au-delà de `SHARED_LIST_RATE_LIMIT` (60 par minute et par IP), puis 404 « Liste introuvable. », le même pour tout jeton inconnu ou purgé ; `Cache-Control: public, max-age=60` et `X-Robots-Tag: noindex` |
| `GET/PATCH /tournois/{id}/compte-rendu` (`readTournamentReport`, `updateTournamentReportSettings`) | Lot Compte-rendu. `TournamentReportRead` (réglages, `token`, versions sans instantané) ; 404 sans compte-rendu ; le `PATCH` règle `show_previous_versions`, en ligne seulement. Couper une version, régler `include_opponent_notes` et, depuis la v1.2.2, `include_my_notes` (facultatif, vrai à la création), et supprimer le compte-rendu passent par `PATCH /tournois/{id}` et `tournament.update`, champ `report` (`update` ou `delete`) ; `TournamentDetailRead.report` porte le compte-rendu |
| `GET /tournois/{id}/compte-rendu/versions/{number}` (`readTournamentReportVersion`) | Lot Compte-rendu. Une version et son instantané (`ReportSnapshot`) |
| `POST/DELETE /tournois/{id}/compte-rendu/lien` (`shareTournamentReport`, `revokeTournamentReportLink`) | Lot Compte-rendu. Tire le jeton (rend l'existant s'il y en a un ; 409 sans version), ou le purge, seul moyen de révoquer |
| `GET /moi/comptes-rendus` (`listMyTournamentReports`) | Lot Compte-rendu. Les comptes-rendus du compte, avec leur lien et leur dernière version |
| `GET /comptes-rendus/{token}`, `GET /comptes-rendus/{token}/versions/{number}` (`readPublicTournamentReport`, `readPublicTournamentReportVersion`) | Lot Compte-rendu. **Publiques** : `PublicTournamentReportRead` (`author`, version, `latest_number`, versions visibles, instantané, `cards` en `CardSearchItem`). Même ordre que `GET /listes/{token}` : 422, 429 au-delà de `REPORT_RATE_LIMIT` (60 par minute et par IP), puis 404 « Compte-rendu introuvable. », le même pour une version antérieure que l'auteur ne montre pas ; mêmes en-têtes. Aucun paramètre de version : aucune adresse ne porte `?v=` |
| `GET/POST /joueurs`, `GET/PATCH/DELETE /joueurs/{id}` | Lot 7. Adversaires du compte, « Moi » en tête de liste (`q`) ; 409 nom déjà pris, et à la suppression du « Moi » ou d'un joueur présent à une table |
| `GET/POST /lieux`, `GET/PATCH/DELETE /lieux/{id}` | Lot 7. Lieux du compte (`name`, `city`, `notes`), avec leurs compteurs de parties et de tournois ; 409 nom déjà pris ou lieu référencé |
| `GET/POST /tournois`, `GET/PATCH/DELETE /tournois/{id}` | Lot 7. Liste (`q`, `from`, `to`) avec mon bilan (`my_summary` : GW et VP des préliminaires, rondes jouées, VP et GW de finale) ; détail avec mes parties et `admissible_final_decks` ; 422 multi-deck à un niveau de championnat ou classement contredit, 409 si le passage en mono ou un changement de règle de finale contredit les parties ; suppression refusée (409) tant qu'il contient des parties |
| `GET/POST /parties`, `GET/PATCH/DELETE /parties/{id}` | Lot 7. Liste filtrée (`tournament_id`, `casual`, `deck_id`, `venue_id`, `from`, `to`), avec ma ligne en résumé (`me`) et `tournament_name` ; création avec la table complète, qui contient exactement une ligne du « Moi » ; suppression physique. Depuis le Lot 8 : chaque ligne rend `deck_version_id` et `deck_version_number` (jamais écrits par le client), une ligne d'adversaire peut omettre `player` et porter `opponent_deck_name`, `opponent_deck_archetype`, `opponent_clan_id` ; `GameUpdate.refreeze_decklists` refige la liste courante (sur tout le tournoi pour ce deck) ; `TournamentDetailRead.deck_versions` donne, par deck joué, sa version et la partie qui l'a figée |
| `PUT /parties/{id}/participations` (`replaceGameParticipations`) | Lot 7. Remplace la table entière (`GameTableReplace`) : pas de verbe par participation |
| `POST /sync` | lot d'opérations idempotentes de la file offline (vingt types : `stock.upsert/delete`, `deck.create/update/delete`, `deck_card.upsert/delete`, `bundle.deposit`, et depuis le Lot 7 `player.*`, `venue.*`, `tournament.*`, `game.*` en `create/update/delete`), avec `card_set_id` obligatoire partout où figure `language_code` depuis le Lot 4 ; un verdict par opération, jamais une bascule en bloc du lot. Détail complet au §11 et dans `docs/lot3-sync-contrat.md` |

Les routes `/decks/{id}/archiver` et `/decks/{id}/restaurer` n'existent pas :
l'archivage passe par le `PATCH`, seul point d'entrée de la modification d'un deck.

Le lot Chercher n'a ajouté ni route ni type d'opération `/sync` : le contrat reste à
49 opérations sur 29 chemins, et `API_ROUTE_PREFIXES` ne bouge pas. Toute réponse de
plus de 1000 octets est compressée en gzip (niveau 6) quand le client l'accepte :
une lecture complète du catalogue passe de 4,3 Mo de JSON à 501 Ko en 22 pages de
200. La compression est posée au plus près des routes, sous les couches
`BaseHTTPMiddleware` (slowapi, contrôle d'origine), qui relaient le corps en flux ;
au-dessus d'elles, elle perdait le `Content-Length` des réponses courtes. Aucun corps
ne portant de secret, il n'y a pas de risque de type BREACH.

Le Lot 8 ajoute deux routes sous `/decks` (51 opérations sur 31 chemins,
`API_ROUTE_PREFIXES` inchangé) et aucun type d'opération `/sync`. Les champs nouveaux
des parties sont **facultatifs** dans `game.create`, `game.update` et le remplacement de
table : une opération écrite avant le lot se rejoue telle quelle, avec la même
empreinte (`exclude_unset`), et un rejeu rend le verdict mémorisé sans rien refiger.
Une exception assumée : `deck.create` et `deck.update` n'acceptent plus qu'un des six
archétypes, et un archétype libre resté en file fait refuser le lot en 422 (aucune
file n'existait hors des postes de recette). Section « Lot 8 » dans
`docs/reference/sync.md`.

Le Lot 9 ajoute une route, `GET /vdb/decks/{vdb_deck_id}` (52 opérations sur 32
chemins), et `/vdb` rejoint `API_ROUTE_PREFIXES`, sans quoi le service worker
servirait la coquille à sa place. C'est le **premier appel sortant** du serveur
pendant une requête ; tout passe par `app/services/vdb_client.py`, dont la lecture
réseau est une dépendance (`get_vdb_fetcher`) que les tests remplacent, et que
`VDB_STUB_DIR` détourne vers un dossier de réponses pour les e2e : aucun test ne joint
vdb.im. Aucun type d'opération `/sync` : un import est un `deck.create` suivi de
`deck_card.upsert`, une mise à jour un `deck.update` puis des `deck_card.delete` et
`deck_card.upsert`. `vdb_deck_id` est facultatif dans `deck.create`, si bien qu'une
opération écrite avant le lot se rejoue avec la même empreinte (`exclude_unset`).
Section « Lot 9 » dans `docs/reference/sync.md`.

Le Lot 12 ajoute cinq routes sous `/moi` (57 opérations sur 36 chemins), toutes sous
session et en ligne seulement, `API_ROUTE_PREFIXES` inchangé (`/moi` y était déjà),
aucun type d'opération `/sync` ni changement de forme des opérations : une file écrite
par la v1.0 se rejoue telle quelle. Deux descriptions changent sans changer de forme
(`sessionCookie` et `logIn`, qui annonçaient une échéance fixe). Toute réponse de 204
passe désormais par la `Response` injectée (`no_content`, `routers/common.py`), sans
quoi le cookie renouvelé et le `Cache-Control` posés par la dépendance de session s'y
perdaient. Les listes `GET /cartes`, `/stock` et `/decks` trient par nom replié
(`fold_text`), puis par nom brut, puis par leurs clés d'avant (`folded_order`,
`app/services/text_search.py`).

Le Lot 13 ajoute cinq opérations (62 sur 39 chemins) et un filtre `ids` (1 à 200) sur
`GET /cartes`, pour les cartes qu'une révision ajoute ; `/listes` rejoint
`API_ROUTE_PREFIXES`. Aucun type d'opération `/sync` ni version Dexie : les liens se
créent et se purgent en ligne, hors miroir et hors file.

Erreurs : 404 et 409 portent `ErrorResponse` (`{"detail": "…"}`) ; les 422 gardent le
format standard de FastAPI, y compris ceux que le service produit lui-même. `POST /sync`
n'utilise jamais 404 ni 409 : un refus est un verdict dans le corps d'une 200, et un 503
(`ErrorResponse` + en-tête `Retry-After`, exposé en CORS) signale que rien n'a été
appliqué faute d'avoir obtenu le verrou d'écriture — le lot se renvoie alors à l'identique.

**Authentification et cloisonnement (Lot 6).** Le suivi route par route (accès,
codes, lot d'origine) est dans [`docs/reference/routes.md`](docs/reference/routes.md).
Sont publics `/health`, le catalogue en
lecture (`GET /cartes…`, `/extensions`, `/bundles…`, `GET /langues`), depuis le Lot 13
`GET /listes/{token}`, depuis le lot Compte-rendu `GET /comptes-rendus/{token}` et
`GET /comptes-rendus/{token}/versions/{number}`, et les routes `POST /inscription` et
`/connexion` ; `POST /deconnexion` accepte une session sans l'exiger. **Toute autre
route exige une session** : `/stock…`, `/decks…`, `POST /bundles/{id}/stock`, `POST /sync`, `GET /moi`,
`POST /langues`, et depuis le Lot 7 `/joueurs…`, `/lieux…`, `/tournois…`, `/parties…`
(21 opérations), le Lot 8 ses deux routes de
versions sous `/decks…`, le Lot 9 `GET /vdb/decks/{id}`, le Lot 12 ses cinq routes
sous `/moi`, le Lot 13 ses quatre routes de partage, le lot Compte-rendu ses cinq
routes sous `/tournois/{id}/compte-rendu…` plus `GET /moi/comptes-rendus`, et la v1.2.2
`PATCH /moi` : 58 opérations sous session, toutes dans la matrice d'autorisation
(`_PROTECTED_ROUTES`, 58 entrées). La session voyage dans un cookie `HttpOnly`, `Secure`, `SameSite=Lax`
(`__Host-gurchon_session` ; `gurchon_session` si `SESSION_COOKIE_SECURE` est coupé),
déclaré au contrat comme schéma de sécurité `apiKey` en cookie ; le jeton n'apparaît
jamais dans un corps de réponse. Depuis le Lot 12, la session glisse : une requête
authentifiée la renouvelle au plus une fois par jour (échéance à 14 jours sans usage,
plafonnée à 90 jours après la connexion, `SESSION_IDLE_DAYS` et `SESSION_MAX_DAYS`)
et repose le cookie avec la durée restante, sans changer le jeton (§11, Lot 12). Les contrôles se font dans cet ordre et rendent :

- **401** (`ErrorResponse`) sans session, ou pour une session inconnue, expirée ou
  supprimée. Il passe avant tout : sans session, `/decks/999999` rend 401, pas 404.
- **404, jamais 403**, pour une ressource d'un autre compte, avec le même message que
  pour un identifiant inexistant (« Deck 12 introuvable. »). Les listes ne montrent que
  les données du compte. Aucun chemin n'a changé et aucun corps ne porte de `user_id` :
  le propriétaire vient de la session, et un `user_id` envoyé rend 422.
- **403** dans deux cas seulement, qui ne portent sur aucune ressource et ne révèlent
  donc rien : un compte `user` sur `POST /langues` (« Droits insuffisants. »), et une
  écriture (`POST`, `PATCH`, `DELETE`) dont l'en-tête `Origin` n'est pas dans
  `BACKEND_CORS_ORIGINS`.

Toute réponse authentifiée porte `Cache-Control: private, no-store`, pour que le cache
HTTP du navigateur ne resserve pas les données d'un compte à un autre. CORS passe en
`allow_credentials`, avec la liste fermée d'origines. Côté `POST /sync`, la session est
vérifiée une fois, avant le verrou ; un 401 signifie, comme le 503, que rien n'a été
appliqué. L'idempotence et les références client sont par compte : une `operation_id`
ou une `client_ref` déjà utilisée par un autre compte se comporte comme une clé neuve
ou une référence inconnue (`not_found`), jamais comme un `replayed` ou un
`mismatched_replay`. Les huit types d'opérations ne changent pas ; section « Lot 6 »
dans `docs/reference/sync.md`.

**Références (Lot 7).** Toute écriture de la pratique désigne une autre ressource par
une référence, jamais par un identifiant nu : `DeckRef`, `PlayerRef`, `VenueRef`,
`TournamentRef`, `GameRef` valent `{"x_id": n}` ou `{"client_ref": "…"}`, jamais les
deux, et la ligne du « Moi » s'écrit `{"me": true}` (`backend/app/schemas/refs.py`).
Les opérations `/sync` reprennent ainsi la charge utile de la route telle quelle. Une
`client_ref` envoyée à une route en ligne rend 422 : seule `/sync` connaît les
références client. Les schémas ne vérifient que la forme (bornes de champ) ; les règles
de table, de ronde, de score, de niveau et de classement sont au service, pour qu'un
refus par `/sync` soit le verdict d'une seule opération et non un 422 du lot entier.
Section « Lot 7 » dans `docs/reference/sync.md`.

Conventions du contrat, posées en passe 2 et valables pour toute ressource à venir :

- **Sorties complètes** : un champ de lecture à valeur par défaut est déclaré
  *obligatoire* en réponse (option Pydantic `json_schema_serialization_defaults_required`
  sur `ReadModel`), puisque la sérialisation le produit toujours. Côté TypeScript, plus
  de `?:` ni de gardes inutiles sur des champs qui ne manquent jamais.
- **Dates-heures sortantes** : toujours un instant UTC explicite, suffixé « Z », quelle
  que soit la façon dont la valeur a été obtenue (posée en Python ou relue de SQLite,
  où le stockage reste du UTC naïf).
- **Bornes plutôt que 500** : identifiants, quantités, `count`, `offset` sont plafonnés
  à `MAX_DB_INT` (2³¹ − 1) et les identifiants valent au moins 1 ; au-delà, le client
  reçoit un 422 au lieu d'une erreur du pilote de base. Les noms et les codes de langue
  obligatoires sont rognés de leurs espaces de bord puis refusés s'ils sont vides
  (`RequiredText`). Depuis le Lot 6, l'adresse est validée (`EmailStr`, 320 caractères
  au plus) et le mot de passe, jamais rogné, fait de 12 à 128 caractères avec une
  minuscule, une majuscule, un chiffre et un symbole : la borne haute refuse une entrée
  démesurée avant qu'Argon2 ne la hache.
- **Recherche `q` insensible à la casse et aux accents** sur les quatre routes qui
  l'acceptent (`/cartes`, `/bundles`, `/stock`, `/decks`) : « elan », « ÉLAN » et
  « élan » trouvent « Élan vital ». Détail au §11.

Toute évolution du contrat passe par l'agent **architecte-contrat** avant
implémentation front/back.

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

Total : 1 chef d'orchestre + 6 agents spécialisés.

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
| `ecriture-naturelle` *(existant)* | docs / README lisibles, sans marqueurs IA | Orchestrateur | tous (docs) |

Vue par agent :

- **Orchestrateur** : `orchestration`, `ecriture-naturelle`.
- **Architecte contrat** : `modele-donnees`, `contrat-openapi`, `migrations-alembic`, `regles-vtes`.
- **Backend** : `fastapi-endpoint`, `contrat-openapi`, `migrations-alembic`, `regles-vtes`, `tests-backend`.
- **Frontend** : `react-feature`, `contrat-openapi`, `tests-frontend`.
- **PWA & Offline** : `pwa-offline`, `react-feature`.
- **QA & Tests** : `tests-backend`, `tests-frontend`, `pwa-offline`, `regles-vtes`.
- **DevOps** : `ci-cd-deploiement`, `pwa-offline`.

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
  rapport aux références `docs/qa-baselines/crap/` (`docs/qa-crap.md`, propriétaire
  `qa-tests`). On corrige par des tests ou en découpant la fonction ; ajouter une entrée
  à une référence est une décision justifiée dans la PR, pas un correctif.

---

## 11. Décisions

**Tranchées** : stack React + FastAPI + SQLite ; PWA offline-first comme objectif
pilote ; contract-first ; monorepo.

Tranchées pendant le Lot 0 :

- **Python 3.14** (`requires-python = ">=3.14"`) : seule version présente sur la
  machine. Corollaire : **ne plus écrire `from __future__ import annotations`** dans
  le code backend — l'évaluation différée des annotations est native en 3.14 (PEP 649).
- **Pas de préfixe `/api`** sur les routes (cohérent avec §7). Conséquence PWA : les
  routes API doivent rester hors precache et hors fallback de navigation du service
  worker (`navigateFallbackDenylist`), sans quoi le SW les intercepte.
- **Service worker en `autoUpdate`** (pas d'UI « nouvelle version » au Lot 0), avec un
  point d'extension documenté si Barrin a besoin du mode `prompt`. *Remplacé au
  Lot 12 (A6)* : mode `prompt`, avec un bandeau « nouvelle version » qui attend une
  file vide.
- **CORS** piloté par la variable d'environnement `BACKEND_CORS_ORIGINS` (défaut dev :
  `localhost:5173` + `127.0.0.1:5173`), non permissif en production.
- **Contrat** : `contracts/openapi.json` est généré par `backend/scripts/export_openapi.py`,
  jamais écrit à la main ; le mode `--check` sert de garde-fou en CI et en test.

Tranchées (contexte VtES, avant Lot 1) :

1. **Catalogue cartes complet**, importé (pas de saisie manuelle du catalogue) depuis
   **krcg**, source unique — décision prise pendant le Lot 1, en remplacement des
   quatre CSV GiottoVerducci (`vtescsv`) initialement prévus :

   ```python
   KRCG_SOURCES: dict[str, str] = {
       "vtes.json": "https://static.krcg.org/data/v5/vtes.json",
       "expansions.json": "https://static.krcg.org/data/v5/expansions.json",
   }
   ```

   Pourquoi : un seul jeu de fichiers, à jour plus souvent, avec traductions,
   impressions et produits déjà structurés (licence MIT). `id` krcg = id VEKN.
   Contrepartie : schéma tiers versionné (`v5`, mainteneur unique) → figer l'URL et
   tester l'import contre un fixture. krcg dérive lui-même de `vtescsv`.
   *Amendé au lot Chercher (P15, 2026-11-03)* : krcg n'est plus la source unique.
   `vteslibmeta.csv` du dépôt vtescsv
   (`raw.githubusercontent.com/GiottoVerducci/vtescsv/main/vteslibmeta.csv`) devient
   une seconde source, pour une seule donnée que krcg ne publie pas : l'exigence de
   secte et de titre des cartes de bibliothèque. Jointure par identifiant VEKN, en-tête
   `"Id","Name","Requirement"` vérifié avant toute écriture ; un identifiant inconnu,
   une carte de crypte, un nom divergent ou un doublon sont signalés au rapport sans
   faire échouer l'import. Le fichier est facultatif avec `--from-dir` : sans lui, les
   exigences en base ne bougent pas. L'URL vise la branche `main` et non une version,
   faute de version publiée. vtescsv ne déclare **aucune licence** (relevé à A1) :
   l'import n'en garde que la colonne d'exigence, et un extrait de quelques lignes
   sert de fixture de test (`backend/tests/fixtures/vteslibmeta_sample.csv`). Point à
   revoir si vtescsv publie une licence ou si l'usage du fichier change.
   Traductions (vérifié le 2026-09-18) : **fr et es uniquement**, sur ~428 cartes sur
   4149 — elles n'existent que pour les sets imprimés dans ces langues et la couverture
   grandira. L'import du Lot 2 doit donc être **rejouable** (upsert de
   `card_translation`, repli sur le nom EN) et normaliser les codes de langue
   (krcg `fr` → table `language` `FR`). Non importés par choix : `rulings`,
   `name_variants`, `variants`, `legal`, `formats`.

2. **Une carte doit être en collection pour qu'un deck en consomme un exemplaire
  réel** — la composition d'un deck s'appuie donc sur le stock possédé, pas sur
  une liste logique déconnectée. Formulation d'origine, plus stricte (« pour être
  ajoutée à un deck »), corrigée après le Lot 5 : un deck qui autorise les proxies
  peut jouer une carte qu'on ne possède pas, et l'exiger quand même rendait la
  ligne tout-proxy impossible à écrire
  (`docs/issues/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). Le deck porte
  `proxy_allowed`, une autorisation globale indiquant qu'il est compatible avec un
  tournoi acceptant les proxies ; cette propriété ne décrit ni la carte ni l'entrée
  de collection. Le nombre de proxies reste porté par chaque ligne
  (`proxy_quantity`).
   Langues possibles pour une carte : **FR, ES, EN, ou autre** — les traductions
   officielles disponibles (krcg / vekn.net) sont fr et es ; « autre » reste
   possible pour les exemplaires possédés, d'où une table `language` ouverte.
3. **Adversaires** : on suit uniquement **mes propres parties/résultats**, pas
   les decks ou résultats détaillés des autres joueurs.
   *Revu le 2026-11-02, pour le Lot 8* : le **deck** d'un adversaire nommé
   (nom et archétype) entrera dans le suivi, pour analyser les résultats d'un de
   mes decks selon le deck de ma proie et celui de mon prédateur. Ses
   **résultats** restent hors suivi (A13 et P7 de `docs/lot7-plan-parties.md`).
   Le Lot 7 applique encore la règle d'origine. *Appliqué au Lot 8* : clan
   principal, archétype (un des six) et nom de deck sur une ligne d'adversaire,
   nommé ou non (P5, P6 de `docs/lot8-plan-analyse.md`) ; ni VP ni GW pour lui.
4. **Langue au niveau de la carte** (pas seulement du stock ni du deck) : un
   deck peut donc contenir des cartes de langues différentes d'un exemplaire à
   l'autre.

*Résolu au Lot 1* : le modèle §6 a été révisé en conséquence — catalogue
(`card`, sans langue) distinct des exemplaires possédés (`card_copy`, par langue),
et composition de deck allouée depuis ces exemplaires. La clé étrangère de
`deck_card` vers `card_copy`, qui inscrivait l'allocation dans le schéma, a été
remplacée après le Lot 5 par une clé vers `card_printing` : c'est désormais le
service qui exige une entrée quand la ligne consomme du réel (`f3a91c47b2de`).

Tranchées pendant le Lot 1 :

- **Tooling backend** : migration vers **uv** (`backend/uv.lock`, `uv sync --extra dev`
  car `dev` est un extra et non un groupe de dépendances) ; Dependabot utilise
  l'écosystème natif `uv` (vérifié dans la doc GitHub, pas `pip`).
- **Lint** : **ruff** (`E`, `F`, `I`, `UP`, `target-version = "py314"`) côté back,
  **ESLint 10** flat config + typescript-eslint côté front, tous deux dans la CI.
  Limite connue : `ruff format` (ruff 0.16.8) corrompt `except (A, B):` sous cible
  py314 — ne pas l'appliquer tant que ce n'est pas corrigé ; seul `ruff check` est câblé.
- **Client TS** : `openapi-typescript` (types) + `openapi-fetch` (wrapper), versionnés
  dans `frontend/src/api-client/` ; un test vitest vérifie que `schema.d.ts` suit
  `contracts/openapi.json`.
- **Scripts** : un point d'entrée unique `scripts/run.ps1` / `run.sh` avec sous-commandes.
- **Alembic** : `render_as_batch=True` (SQLite). La révision initiale a été amendée en
  place pendant le lot car jamais committée ; à partir du premier commit, toute
  évolution passe par une **nouvelle révision**.

Tranchées pendant le Lot 2, passe 1 :

- **Sémantique du proxy** : `deck.proxy_allowed` est un booléen global au deck, choisi
  selon le tournoi visé : certains tournois refusent les proxies, d'autres les
  acceptent. Le nombre de proxies vit sur la ligne de deck
  (`deck_card.proxy_quantity`), un proxy n'est pas un exemplaire possédé. Une ligne de
  deck consomme donc `quantity - proxy_quantity` exemplaires réels, et la somme de ces
  consommations sur tous les decks ne peut pas dépasser `quantity_owned`. Refus en 409 :
  exemplaires insuffisants, proxy non autorisé par le deck, baisse du stock sous ce qui
  est alloué, désactivation du proxy sur un deck qui en utilise, suppression d'une
  entrée encore utilisée. Cette propriété de deck permettra aussi d'identifier plus
  facilement les decks jouables dans un tournoi donné.
- **Légalité et statut** : la légalité est calculée à la demande et ne bloque jamais la
  construction (un brouillon est incomplet par nature). Elle ne gate que le passage à
  `active`, en 409, que ce soit à la création ou par `PATCH` ; un deck déjà actif peut
  ensuite devenir illégal sans que rien ne le signale — c'est à l'UI de l'afficher. Les
  proxies comptent dans les effectifs. Règles dans
  `backend/app/services/vtes_rules.py`, en fonctions pures.
- **Catalogue en lecture seule côté API** : il ne bouge que par l'import
  (`scripts/import_catalog.py`, `app.services.catalog_import`). L'import est un upsert en
  une transaction ; il ne supprime jamais une carte ni une traduction absente de la source.
  Les noms complets des disciplines viennent d'une table du code (krcg ne publie que les
  codes trois lettres) ; un code inconnu retombe sur le code en majuscules. Le fixture de
  test (`backend/tests/fixtures/krcg_vtes.json`) est un échantillon figé de dix vraies
  cartes (« neuf » écrit ici jusqu'au lot Chercher était faux), complété depuis ce lot
  par un échantillon de `vteslibmeta.csv` (`vteslibmeta_sample.csv`) ; l'import
  complet a été vérifié à la main sur les 4149 cartes de krcg (rejeu sans doublon).
- **Client TS** : `openapi-typescript` est lancé avec `--default-non-nullable false`. Sans
  cela, un champ de requête qui a une valeur par défaut (`proxy_quantity`, `quantity_owned`…)
  devenait obligatoire dans le type TypeScript alors que le contrat le déclare optionnel.
- **`POST /bundles/{id}/stock` non idempotent** : il additionne le produit à chaque
  appel. L'idempotence des écritures rejouées relève de `/sync` (Lot 3).

Tranchées pendant le Lot 2, passe 2 :

- **Identité d'un deck : un discriminant, pas un nom unique**. Rien n'oblige un joueur à
  inventer un nom neuf à chaque itération d'un archétype : deux decks peuvent porter le
  même nom, et un discriminant de quatre chiffres les distingue (« Malkavien 2022#8561 »,
  comme un pseudo Discord). Il est tiré par le serveur, jamais fourni par le client ; le
  service réessaie si la base refuse le couple (course entre deux requêtes) et rend un 409
  après vingt essais, ou si les 9999 discriminants d'un nom sont pris. Renommer conserve le
  discriminant, sauf collision. L'unicité (nom, discriminant) vaut sur **tous** les decks,
  supprimés compris : rien ne réattribue l'identité d'affichage d'un deck disparu.
  *Remplacé au Lot 6 (D2)* : l'unicité vaut désormais parmi les decks d'un même compte,
  supprimés compris, et le tirage comme le 409 d'épuisement ne regardent que ce compte
  (§6, §11 Lot 6).
- **Archivage, puis suppression logique**. Un deck s'archive par
  `PATCH /decks/{id}` `{"archived": true}` — opération idempotente, qui garde la date
  d'origine si on la rejoue ; `false` le sort de l'archive et remet `archived_at` à NULL.
  Un deck archivé refuse toute autre modification (409), sauf dans une requête qui le
  désarchive au passage. `DELETE /decks/{id}` n'accepte qu'un deck archivé (409 sinon) et
  ne supprime rien physiquement : dans une transaction, la decklist est recopiée dans
  `deleted_deck_card`, les lignes vivantes de `deck_card` disparaissent et `deleted_at`
  est posé. Les participations restent : l'historique des parties garde son deck, et le
  cas « deck joué donc non supprimable » n'existe plus.
- **Ce qu'un deck retient du stock** : un deck archivé garde ses exemplaires alloués,
  proxies compris ; un deck supprimé les rend tous, puisque sa decklist figée ne référence
  plus `card_copy`. Corollaire voulu : supprimer une entrée de stock n'est jamais bloqué
  par un deck supprimé.
- **Un deck supprimé reste lisible**, par `GET /decks/{id}` seulement, en lecture seule :
  `deleted_at` est renseigné et `cards` vient de la decklist figée. Il n'apparaît dans
  aucune liste, quel que soit `state` ; toute écriture et `/legalite` répondent 409 ; un
  identifiant inconnu reste un 404. Il n'est ni modifiable ni réactivable.
- **Statuts réduits à `draft` et `active`** : `retired` a disparu, et « archivé » n'a
  jamais été un statut — ce sont des dates (`archived_at`, `deleted_at`). Les decks
  `retired` existants ont été convertis par la migration en `active` archivés à leur
  `updated_at`.
- **Légalité étendue aux cinq règles du §5**, avec une réponse `DeckLegality` enrichie :
  `evaluated_on` (la date du verdict), `crypt_groups` (`["G2", "G3"]`), `banned_cards` et
  `not_yet_legal_cards` en cartes entières (`CardSummary`) et non en noms — « Theo Bell »
  ne désigne rien sans son groupe, et le triplet nom + groupe + *advanced* est unique sur
  les 1785 cartes de crypt de krcg (vérifié). Les `issues` gardent des libellés lisibles
  (« Theo Bell (G2, Adv) »). Tous ces champs sont obligatoires en sortie.
- **`legal` de krcg importé dans `card.legal_from`** : une carte n'est jouable qu'à partir
  de cette date, jour inclus ; sans date, elle est tenue pour légale. La liste krcg paraît
  après la sortie commerciale d'un set, et on applique la règle telle quelle plutôt que
  d'inventer une tolérance. L'import crée au passage les extensions absentes de
  `expansions.json` et tolère les dates partielles (« 2020-01 » vaut « inconnue »).
- **Plages d'identifiants VEKN/krcg** — *repère, pas règle codée* : sur les données
  actuelles, 100000–199999 sont des cartes de library (2364) et 200000–299999 des cartes
  de crypt (1785) ; rien au-delà (chez krcg, 300000+ numérote les extensions). Les cartes
  de playtest, évoquées autour de 300000–399999, ne sont **pas** gérées : pas de catégorie
  playtest, et aucune validation de `vekn_id` à l'import.
- **Conventions de contrat** (champs de lecture obligatoires, dates-heures en UTC suffixé
  « Z », bornes entières rendues en 422) : décrites au §7, elles valent pour toutes les
  ressources à venir.
- **Migrations SQLite** : `migrations/env.py` coupe `PRAGMA foreign_keys` le temps d'une
  migration puis passe un `foreign_key_check`. Sans cela, le mode batch — qui recrée la
  table `deck` — vidait `deck_card` en cascade.

Tranchées après la clôture du Lot 2, en reprise des limites connues :

- **Recherche insensible à la casse et aux accents**. Les recherches `q` de `/cartes`,
  `/bundles`, `/stock` et `/decks` passent toutes par `app.services.text_search`
  (`contains_folded`, `like_pattern`), qui compare le texte cherché et la colonne après
  la même normalisation : décomposition NFKD, retrait des marques combinantes,
  `casefold()`. Elle est écrite une fois (`app.db.folding.fold_text`) et enregistrée
  comme fonction SQLite `fold_text` dans l'écouteur `connect` de `app.db.session`, donc
  disponible pour l'application, les tests et les migrations. « elan », « ÉLAN » et
  « élan » trouvent « Élan vital ». Limite assumée et figée par des tests : les lettres
  qui ne se décomposent pas restent elles-mêmes — « oe » ne trouve pas « Œuvre »,
  « lodz » ne trouve pas « Łódź ». Les jokers `%`, `_` et `\` saisis restent littéraux
  (échappement après normalisation). Deux suites à prévoir : côté base, l'équivalent
  Postgres serait l'extension `unaccent` si la migration du §2 a lieu ; côté front, la
  recherche locale du Lot 3 (IndexedDB) devra appliquer **la même** normalisation, sinon
  un même texte ne donnerait pas les mêmes résultats en ligne et hors ligne.
- **Un code de langue n'est jamais vide**. Une carte a toujours une langue d'impression :
  `LanguageCreate.code` et les `language_code` de `CardCopyCreate`, `DeckCardCreate` et
  `BundleDeposit` sont des `RequiredText` (rognage puis non vide, 8 caractères au plus
  une fois rogné). Une saisie faite d'espaces rend désormais un 422, là où elle créait
  une langue au code blanc ou finissait en 404. La normalisation en majuscules reste au
  service. Reste, mineur et volontaire : un code blanc passé par le chemin ou la query
  (`/stock/{card_id}/%20%20`, `GET /stock?language_code=`) rend un 404 ou une liste
  vide — c'est une recherche par clé, pas une saisie.

Limites connues et décisions en attente, à la clôture du Lot 2 :

1. **Comptabilité du stock non atomique** — *soldée pour les écritures par lot au Lot 3,
   cf. ci-dessous ; reste ouverte entre un lot et une écriture en ligne.*
2. **`POST /bundles/{id}/stock` reste non idempotent** en appel direct — *soldée pour les
   écritures qui passent par `/sync` au Lot 3, cf. ci-dessous.*
3. **Les migrations de la passe 2 ne se rejouent pas hors ligne** (`upgrade head --sql`) :
   le mode batch de SQLite exige une vraie base, et le rattrapage des discriminants est
   écrit en Python. Un test `xfail` documente la limite. La migration du Lot 3
   (`8cc70f4bbbcc`) n'a pas cette limite (§6) ; c'est la seule des deux `xfail` restants
   qui porte encore sur ce point (le second, apparu au Lot 3, est décrit ci-dessous).
4. **Le `downgrade` de `5dc50e3c1701` supprime `deleted_deck_card`** : les decks supprimés
   redeviendraient des decks vivants sans composition. À garder en tête avant tout retour
   arrière sur une base qui compte. Le `downgrade` de `8cc70f4bbbcc` a le même effet sur le
   journal de sync (§6, §11).
5. **Les tris restent sensibles à la casse et aux accents** : les `ORDER BY name` des
   listes (cartes, collection, decks) s'appuient sur la collation par défaut de SQLite,
   qui range les majuscules avant les minuscules et « Élan » après « Zoé ». Seule la
   recherche est normalisée, pas l'ordre d'affichage. Dette connue, non traitée.
   *Soldée au Lot 12 (A7)* : tri par nom replié, puis nom brut, côté API comme côté
   miroir, sur une table de cas commune.
6. **`banned_on` et `legal_from` ne sont évalués qu'à la date du jour** : les fonctions
   pures prennent une date d'évaluation, mais l'API n'expose pas ce paramètre. Un verdict
   rétrospectif (« ce deck était-il légal en mars ? ») demanderait de l'ouvrir.
   *Soldée en partie au Lot 8* : la date s'ouvre pour une version jouée
   (`GET /decks/{id}/versions/{number}/legalite?on=…`), pas pour le deck vivant.

Tranchées pendant le Lot 3 :

- **Contrat de `/sync`** : une saisie hors ligne part dans une file IndexedDB ; au retour
  du réseau, le client envoie cette file en un lot ordonné et reçoit un verdict par
  opération. Rien d'autre ne redescend : après une synchronisation, le client est en
  ligne par construction et rafraîchit ce qui l'intéresse par les `GET` existants. Chaque
  opération porte un `operation_id` tiré par le client **à la saisie**, jamais régénéré ;
  le serveur le journalise (`sync_operation`, §6) avec une empreinte du corps reçu. Une
  clé déjà tranchée n'est pas réappliquée : verdict mémorisé, issue `replayed`. Une clé
  déjà vue avec un corps différent est une collision, pas un rejeu (`mismatched_replay`).
  Brief complet, tenu à jour par l'architecte-contrat : `docs/reference/sync.md` (le brief du Lot 3 reste `docs/lot3-sync-contrat.md`).
- **Politique de conflit : la file fait foi, les invariants font loi.** Dernière écriture
  gagnante (les upserts portent l'état complet voulu, pas un delta), aucun arbitrage sur
  l'horloge ; les seuls refus sont ceux que le serveur aurait déjà opposés en ligne
  (proxy non autorisé, exemplaires insuffisants, deck archivé, discriminant en collision…).
  Un refus n'interrompt jamais le lot : les opérations suivantes s'appliquent. Trois
  issues (`applied` / `replayed` / `rejected`) ; un conflit est un **code d'erreur**, pas
  une quatrième issue — l'issue dit si l'écriture a eu lieu, le code dit pourquoi elle ne
  l'a pas eue. Pas de garde optimiste (comparaison d'une version connue par le client à
  la version serveur) : extension possible, non implémentée.
- **Désigner un deck créé hors ligne** : le client lui attribue une `client_ref` (UUID),
  que les opérations suivantes du même deck réemploient. La correspondance
  `client_ref` → `deck_id` est mémorisée au journal, pas seulement le temps d'une requête,
  et résolue en ignorant l'état courant du deck (renommé, archivé ou supprimé depuis) :
  le rejeu d'une création rend toujours la même identité qu'à l'origine. Une `client_ref`
  déjà prise par une création appliquée est refusée en conflit, sans écriture.
- **Verrou d'écriture par lot** (`backend/app/db/locking.py`, `serialized_writes`) :
  `BEGIN IMMEDIATE` tenu pour tout le lot, un point de sauvegarde par opération, un seul
  `COMMIT` final qui valide effets métier et journal ensemble — un versement de bundle
  n'est donc jamais appliqué sans être journalisé. Ferme la course entre deux lots
  concurrents (limite n°1 ci-dessus, *pour les lots*) ; mesuré à 4-5 ms par opération sur
  un lot de 200. Propre à SQLite : `NotImplementedError` sur un autre moteur (l'équivalent
  Postgres serait un verrou consultatif ou `SELECT … FOR UPDATE`). Si le verrou n'est pas
  obtenu sous 5 s, la route rend un 503 + `Retry-After` : rien n'a été appliqué, le lot se
  renvoie à l'identique sans risque (§7).
- **Limite non fermée, assumée** : la course entre un lot `/sync` et une écriture en
  ligne (`POST /decks/{id}/cartes`, `PATCH /stock/...`, qui n'utilisent pas le verrou)
  reste ouverte — la fermer sérialiserait toutes les écritures de l'application, jugé
  disproportionné pour ce lot. Documentée par un test `xfail(strict=True)`
  (`backend/tests/test_sync_online_race.py`), le second des deux `xfail` mentionnés au
  point 3 ci-dessus.
- **Couche offline** (`frontend/src/offline/`, packagée pour Barrin — cœur générique
  `core/`/`react/` sans dépendance au domaine VtES, adaptateur `vtes/`) : base Dexie,
  file d'attente (`Outbox`), moteur de rejeu par lots de 200 déclenché par le retour
  réseau, le premier plan, le démarrage ou une action manuelle, avec backoff (1 s à 60 s,
  jamais moins que le `Retry-After` reçu) et bissection sur un 422 pour n'isoler que
  l'opération fautive. Une table `settled` retient les opérations tranchées jusqu'à ce
  que le miroir local les reflète, pour éviter qu'un deck ou une quantité de stock ne
  disparaisse un instant après sa synchronisation. La recherche locale reproduit
  `fold_text` (§11, Lot 2) à l'identique, y compris ses deux écarts JS/Python
  (`casefold()` vs `toLowerCase()`, `\p{M}` vs `unicodedata.combining()`), comblés par des
  tables générées depuis le code Python (`frontend/src/offline/tools/`). Détail de l'API
  du paquet : `frontend/src/offline/README.md`.
- **Première UI métier** : collection et decks, sur un routeur à hash écrit à la main
  (`frontend/src/app/routes.ts`) — aucune route cliente ne porte le nom d'une ressource
  de l'API (`/decks`, `/stock`…), sans quoi elle ne s'ouvrirait plus hors ligne au
  rechargement (denylist du service worker, §11 Lot 0). Toute écriture passe par
  `useVtesOffline().actions`, jamais par un appel bloquant. La légalité d'un deck reste
  une lecture en ligne (calculée à la demande, §11 Lot 2) : indisponible hors ligne,
  affichée avec un avertissement quand le deck a des modifications non synchronisées.
- **Repli sur `XX` pour une langue inconnue** : décidé côté client uniquement, dans la
  file offline. Le serveur, lui, continue de répondre `not_found` pour une langue absente
  de la table `language` (comme en ligne, §11 Lot 2) — aucune règle nouvelle côté API.
- **`bundle.deposit` non idempotent en appel direct, sûr par `/sync`** : le rejeu d'un
  versement à travers la file ne double-compte plus (verdict mémorisé au journal), mais
  `POST /bundles/{id}/stock` appelé hors file reste tel quel (additionne à chaque appel).

Tranchées pendant le Lot 4 (plan et justification complète dans
`docs/lot4-plan-inventaire.md`, décisions validées le 2026-09-24) :

- **Le proxy est une propriété du deck.** `deck.proxy_allowed` remplace
  `card_copy.proxy_allowed`. Les refus 409 suivent : ajout ou modification d'une ligne à
  proxies dans un deck qui ne les autorise pas, retrait de l'autorisation à un deck qui en
  joue. Le refus qui portait sur l'entrée de stock a disparu.
- **L'extension élargit la clé primaire (D1).** Pas de clé technique : le client hors
  ligne désigne une entrée par des valeurs qu'il connaît, et les chemins restent lisibles.
- **Toute entrée pointe une impression réelle (D2).** La FK composite vers
  `card_printing` sert de dernier filet ; avant elle, le service rend un 404 (ou
  `not_found` par `/sync`), comme pour une langue inconnue. Un exemplaire dont on ignore
  l'extension se range sous une impression plausible, corrigée plus tard.
- **Une carte jouée en proxy entre sous sa dernière version (D2a).** L'UI prend
  `latest_card_set_id`, calculé une seule fois côté serveur (`services/catalog.py`) :
  date la plus récente des occurrences de l'impression, à défaut celle de l'extension,
  puis extension datée avant extension sans date, puis abréviation par ordre
  alphabétique. Le miroir local stocke la valeur au lieu de la recalculer, pour ne pas
  ouvrir d'écart entre en ligne et hors ligne comme celui de `fold_text`. C'est une
  valeur par défaut, pas une contrainte. La justification d'origine parlait d'une entrée
  de collection à 0 exemplaire : depuis `f3a91c47b2de`, une ligne tout-proxy n'en crée
  aucune, et c'est la **ligne de deck** qui a besoin de cette extension par défaut —
  l'extension reste dans sa clé, il faut bien en choisir une.
- **Extension tampon pour une carte sans impression (D2b, D2c).** L'import la crée au
  besoin (`is_placeholder`), la signale dans son rapport et en avertissement sans échouer,
  et la retire au rejeu une fois krcg corrigé si aucune entrée de stock ne l'utilise. C'est
  la seule suppression que l'import s'autorise. Aucune carte n'est concernée aujourd'hui.
- **Aucune conversion de données (D3).** La base ne contenait ni stock ni deck : les
  migrations refusent de tourner sur des tables non vides plutôt que de porter un code de
  conversion jamais exécuté. Choix de pilote, à ne pas reproduire sur Barrin.
- **Pas de compatibilité avec l'ancienne file (D4).** `card_set_id` est obligatoire dans
  toutes les écritures. Côté client, la base Dexie monte en versions 3 puis 4 : IndexedDB
  ne change pas la clé primaire d'un magasin existant, il faut le supprimer puis le
  recréer. Les miroirs sont vidés et rechargés, la file et `settled` ne sont pas
  réécrites. La marche à suivre sur une base en service (champ d'abord facultatif, le
  temps de vider les files) est décrite pour Barrin dans `frontend/src/offline/README.md`.
- **La source reste krcg, avec ses extensions (D6).** vtescsv a été évalué puis écarté.
  Limite acceptée : les 26 cartes qui ont plusieurs promos distinctes n'ont qu'une
  impression `Promo`, et leurs exemplaires promo se confondent dans le stock.

Limites connues à la clôture du Lot 4 :

- **Les identifiants du catalogue sont devenus des références.** L'import garde ceux des
  extensions et des impressions d'un rejeu à l'autre (vérifié sur la base de
  développement le 2026-09-25), mais un renommage d'abréviation chez krcg recréerait
  l'extension et laisserait orphelines les entrées de stock de l'ancienne.
- **Deux révisions de plus ne se rejouent pas hors ligne** (`upgrade head --sql`), à cause
  du mode batch ; le `xfail` existant couvre la plage, puisqu'il vise la tête.
- **Le handoff de design ne connaît pas l'extension** : l'UI du Lot 4 se contente d'un
  champ fonctionnel, le Lot 5 devra l'intégrer (noté dans `docs/lot5-plan-design.md`).
- **Sous OneDrive, uv et Playwright demandent une précaution.** Les liens physiques de uv
  échouent dans le dossier synchronisé (`UV_LINK_MODE=copy`). Les fichiers que OneDrive
  n'a pas réécrits localement apparaissent à Node comme des liens symboliques, et
  Playwright les ignore sans prévenir : un run e2e n'est vert qu'avec le bon nombre de
  tests.

Tranchées pendant le Lot 5 (plan dans `docs/lot5-plan-design.md`, handoff mobile
« 1b » dans `docs/design-handoff/MOBILE.md`, `docs/design-handoff-mobile/` avant le
renommage de l'étape 15 du Lot 5bis) :

- **Acquisition depuis un deck (Lot 4b, pris en cours de lot).** Une ligne de deck porte
  un nombre de copies et un compteur « déjà possédées » ; le reste est en proxy. À
  0 possédé, toute la ligne est en proxy, ce qui exige `proxy_allowed` sur le deck. Les
  exemplaires possédés se prennent d'abord dans le stock disponible
  (`useAvailableStock`, même comptabilité que le serveur), et seul le manque est acquis
  (`acquired_quantity`). Pas de composition dans `DeckCreate` : `deck.create` puis un
  `deck_card.upsert` par ligne dans le même lot, reliés par `client_ref`. Pas de nouveau
  type d'opération `/sync` ni de migration. Le client ne refuse pas une carte absente du
  stock sans acquisition : c'est le serveur qui tranche — `conflict` s'il manque des
  exemplaires réels, accepté si la ligne est tout en proxy (correction A1 ci-dessous).
  Brief dans `docs/lot4b-acquisition-depuis-deck.md`.
- **Picker fusionné, une carte à la fois.** `CardPicker` et l'ancien formulaire d'ajout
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
  enrichi (`docs/lot-chercher-brief.md`). Son onglet reste désactivé jusque-là.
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

Tranchées à l'ouverture du Lot 5bis (2026-09-29), avant toute implémentation :

- **Le Lot 5bis ne conçoit pas d'équivalent mobile pour ce qu'il introduit.** S'il livre
  un écran, une action ou une interaction propre au bureau sans contrepartie sous
  1024 px, il livre et continue : il n'a ni à ouvrir un chantier de design mobile en
  cours de route, ni à se demander à chaque écran si le mobile suit. Rattraper ces écarts
  est le rôle d'un lot dédié, le **Lot 5c** (`docs/lot5c-plan-design.md`), qui audite la
  symétrie fonctionnelle une fois les deux passes livrées, **dans les deux sens** :
  bureau vers mobile, et mobile vers bureau — le handoff bureau ne décrivant que ce qui
  change au-delà de 1024 px, la passe peut laisser tomber sans le voir une action que le
  mobile propose aujourd'hui.
- **Trois verdicts possibles au Lot 5c, pas quatre** : porté, hors périmètre avec
  justification écrite, ou renvoyé à un autre lot. Un manque présent des **deux** côtés
  (l'écran Chercher, les données absentes du miroir : disciplines, types, coût, image par
  impression) n'est pas une asymétrie et ne relève pas de ce lot.
- **Ordre proposé : Lot 5bis, puis Lot 5c, puis Chercher.** Un écart de symétrie se
  corrige plus facilement tant que les deux passes sont fraîches, et Chercher, écran neuf
  écrit après le breakpoint, peut naître directement dans les deux dispositions au lieu
  d'être porté ensuite. Corollaire assumé : le lot Chercher livre ses deux dispositions
  lui-même, le Lot 5c étant un rattrapage ponctuel et non une habitude.

Tranchées pendant le Lot 5c (2026-10-01 ; table d'écarts complète, avec un verdict par
ligne, dans `docs/lot5c-plan-design.md`) :

- **Portés vers le mobile** : un lien vers l'écran Synchronisation dans l'alerte de
  l'Atelier quel que soit le motif (avant, seulement en cas de refus : hors ligne ou
  serveur injoignable, l'écran était inatteignable) ; la liste des opérations en
  attente ; clan, capacité et « dans N decks » dans la méta d'une ligne de collection ;
  compteurs d'onglets et total d'exemplaires ; tri de la collection, dans la feuille de
  filtres, par la même fonction pure que le tableau bureau (`stockSort.ts`) ;
  « Dans le deck : N » dans le picker ; comptes crypte et bibliothèque dans les decks en
  cours de l'Atelier.
- **Portés vers le bureau** : le détail de la légalité dans le deckbuilder (motifs,
  noms des cartes bannies et pas encore légales, alerte « deck actif illégal », note
  brouillon, modifications non synchronisées), seul écart où le bureau perdait une
  information métier ; la date de saisie d'une opération refusée ; un bouton
  « Changer » pour vider la carte choisie du picker, seule action qui n'était
  atteignable qu'au clavier ; discriminant et statut dans le tableau de l'Atelier.
- **Correction d'une note du Lot 5** : la méta d'une ligne de collection mobile n'avait
  pas clan et capacité au motif que « le miroir n'a ni clan ni capacité ». C'était faux
  à la clôture du Lot 5bis (`CardRow.clanName` et `capacity` existent) ; l'écart est
  porté.
- **Hors périmètre, justifiés** (à ne pas rouvrir comme des oublis) : les raccourcis
  clavier, puisqu'un téléphone n'a pas de clavier à écouter et que chaque raccourci a
  un bouton équivalent ; la disposition maître/détail des Decks, sans place utile sous
  1024 px, l'ouverture d'un deck existant aux deux largeurs ; les steppers −/+ de la
  collection mobile contre l'édition en place du bureau, la même action restant
  atteignable des deux côtés ; le retour « +N à l'instant » du bureau, le mobile ayant
  le sien ; les raccourcis de l'Atelier bureau, que le mobile remplace par la tab bar
  et les boutons flottants ; le verdict de légalité dans l'Atelier mobile, qui coûterait
  un appel serveur par deck.
- **Renvoyés au lot Chercher** : l'image de carte (`CardImage`, aperçu au survol et
  image de la carte choisie), y compris sa forme statique dans le picker mobile ; le
  champ de recherche global de la barre haute, qui ne faisait rien (ni filtre ni focus
  par `/`) et qui est **masqué** jusqu'à ce que Chercher le rétablisse. *Soldés au
  lot Chercher* : image par impression dans le picker aux deux largeurs, image
  générique dans la fiche, champ global rétabli au bureau avec `/` (§11, lot
  Chercher).
- **Reliquat du Lot 5bis** : la légende des raccourcis `?`, annoncée par le handoff
  bureau, n'a été livrée dans aucun mode. Pas de lot dédié. *Livrée au Lot 12 (P8).*
- **Défauts corrigés en passant** : `Entrée` sur la page Decks n'est plus écoutée qu'au
  bureau et jamais sur un contrôle interactif (option `ignoreTarget` de
  `useKeyboardShortcuts`, comportement par défaut inchangé) ; les raccourcis de
  l'Atelier ouvrent la feuille annoncée par une **intention dans la route à hash**
  (`#/collection?action=ajouter|verser`, `#/decks?action=nouveau`), consommée une seule
  fois par `history.replaceState` — elle reste côté client et ne touche pas le service
  worker ; la quantité du tableau de la collection s'édite au clavier, et l'aperçu
  d'image s'ouvre aussi au focus.
- **`data-testid`** : 193 identifiants statiques distincts à la clôture (176 avant le
  lot, au même mode de comptage ; 252 mentions sur 24 fichiers avant le lot en comptage
  brut). Aucun n'a disparu ; ce recensement sert de repère de non-régression.

Limites connues à la clôture du Lot 5c :

- **Un échec vitest isolé**, non reproduit en huit exécutions suivantes, n'a pas été
  attribué à un test. À identifier s'il revient (relancer avec la sortie complète).
- **Refus « Deck inconnu »** observé après la suppression d'un deck qui avait des lignes
  en attente : hors du Lot 5c, ouvert pour pwa-offline dans
  `docs/issues/2026-10-01-deck-inconnu-apres-suppression.md`. *Soldé le 2026-10-01, cf.
  l'entrée « Tranchées en correction, hors lot (2026-10-01) » ci-dessous.*

Tranchées en correction, hors lot (2026-10-01) — **un refus visant un deck supprimé
depuis**. Diagnostic et scénario dans
`docs/issues/2026-10-01-deck-inconnu-apres-suppression.md` :

- **Le refus était légitime, le libellé fautif.** La ligne avait été refusée pour une
  raison sans lien avec la suppression (exemplaires insuffisants, un autre appareil
  ayant réservé l'exemplaire pendant la coupure). Le lot part dans l'ordre de saisie,
  sans réordonnancement ni fusion : les lignes valides passent avant la suppression. Un
  renvoi après la suppression est refusé en `conflict`, comme `POST /decks/{id}/cartes`
  sur un deck supprimé l'aurait été en ligne (409). Aucun changement de contrat ni de
  backend.
- **« Deck deck inconnu » était un défaut d'assemblage côté client**
  (`frontend/src/features/sync/useOperationLabels.ts`) : un deck créé hors ligne, puis
  supprimé, n'est plus dans le miroir et sa création, appliquée, n'est plus en file ; il
  ne reste qu'une `client_ref`, et le repli « deck inconnu » était préfixé par « Deck ».
  Le libellé devient « Deck introuvable localement (supprimé ?) : … ». Le miroir ne
  garde pas les decks supprimés, donc le nom exact n'est pas retrouvable.
- **Pas de purge de la file à la suppression d'un deck.** Retirer les lignes d'un deck
  qu'on supprime réécrirait la file et contredirait « la file fait foi » ; c'est inutile
  de surcroît, puisque l'ordre de saisie fait déjà passer les lignes valides. Une ligne
  refusée se règle par « Abandonner » sur l'écran Synchronisation.
- **Piste non retenue, possible plus tard** : masquer « Renvoyer tel quel » quand le deck
  visé est connu comme supprimé. Le renvoi est inoffensif (refus de même nature), donc
  pas prioritaire.

Tranchées en correction, hors lot (2026-09-29) — **la ligne de deck se détache de la
collection**. Diagnostic, pistes écartées et conception dans
`docs/issues/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md` (piste « A1 ») ; l'essentiel
tient en quelques points :

- **Le défaut.** Une ligne de deck entièrement jouée en proxy, pour une carte absente de
  la collection, était **impossible à écrire** : sans `acquired_quantity`, le serveur
  répondait « la carte n'est pas en collection » ; avec, la valeur dépassait la borne des
  exemplaires réels ajoutés, qui vaut zéro pour une telle ligne. Aucune valeur du champ ne
  passait. Constaté sur 19 opérations refusées du deck « Banu Princes ».
- **La correction.** `deck_card` ne pointe plus `card_copy` : ses clés étrangères visent
  `card_printing` (carte + extension, la même contrainte que porte `card_copy`, D2) et
  `language`. Une ligne qui ne consomme aucun exemplaire réel ne crée et n'exige donc
  aucune entrée de collection. `DeletedDeckCard` faisait déjà exactement cela depuis le
  Lot 2 ; le patron était écrit, il restait à l'appliquer aux lignes vivantes.
- **Piste écartée : l'entrée fantôme à `quantity_owned = 0`.** Elle aurait fait
  apparaître en collection une carte qu'on ne possède pas, du seul fait qu'un deck la
  joue en proxy. Écartée aussi l'idée de deux triggers SQLite reproduisant une clé
  étrangère conditionnelle : du DDL invisible à SQLAlchemy et à l'autogénération
  Alembic, donc une dette de portage vers Barrin pour un risque déjà couvert.
- **Ce que la comptabilité du stock y perd, et ce qu'elle n'y perd pas.** L'invariant du
  §6 tient sans modification : une ligne tout-proxy compte pour 0, et les sommes traitent
  déjà une clé absente comme une somme vide. En revanche la base ne garantit plus qu'une
  ligne de deck référence un exemplaire existant — ce sont les services qui le font. La
  course « suppression d'une entrée pendant l'ajout d'une ligne réelle » devient possible
  en écriture directe, ce qui élargit une brèche déjà documentée (§11 Lot 3, avec son
  `xfail`) plutôt que d'en ouvrir une nouvelle ; elle reste fermée pour les lots `/sync`
  par le verrou d'écriture.
- **Deux conséquences à connaître.** `deck_card` devient un second endroit où vivent des
  triplets carte × langue × extension sans entrée de collection, à côté de
  `deleted_deck_card`. Et il n'existe plus de vue transversale « les cartes que je joue en
  proxy » : plus aucune ligne de collection à filtrer pour ça, il faudrait une lecture
  dérivée si le besoin se confirme.
- **Migration.** Septième révision, `f3a91c47b2de`, sur `deck_card` seule : aucune
  conversion, aucune garde de vacuité, applicable sur une base peuplée (§6). La table est
  renommée puis recréée à la main plutôt que passée au mode batch d'Alembic : celui-ci
  recopie les contraintes dans un ordre qui change d'un processus à l'autre, ce qui
  rendrait un aller-retour comparé au texte près vert une fois sur deux (mesuré). Effet
  de bord bienvenu : la montée se rend hors ligne, ce qu'aucune révision depuis la
  première ne savait faire.

Tranchées pendant le Lot 6 (décisions prises le 2026-10-01 ; plan, justifications et
points d'interprétation dans `docs/lot6-plan-comptes.md`, qui fait foi pour le détail) :

- **Ordre des lots (D0).** Le Lot 6 a démarré juste après le Lot 5c, **avant** le lot
  Chercher, qui reste reporté. Écart assumé à l'ordre proposé à l'ouverture du Lot 5bis
  (5c, Chercher, Lot 6), noté comme un fait. Venu après le breakpoint bureau, le Lot 6 a
  livré ses écrans dans les deux dispositions et ne laisse rien à un lot de symétrie.
- **Une session serveur unique, pas de JWT (D1, P3).** Un jeton opaque de 32 octets dans
  un cookie `HttpOnly`, `Secure`, `SameSite=Lax`, dont seule l'empreinte SHA-256 est en
  base (`auth_session`) : une copie de `vtes.db` ne donne aucune session utilisable.
  Durée **14 jours fixes** à compter de la connexion, jamais repoussée ; une requête
  authentifiée n'écrit donc rien et n'attend pas le verrou d'écriture. Révoquer, c'est
  supprimer la ligne, avec effet immédiat. Pas de paire access/refresh : un JWT aurait
  porté la validité dans le jeton et demandé une liste noire pour révoquer, sans rien
  gagner sur une application à une seule API. *Amendé au Lot 12 (P10, A10)* : la
  session glisse, 14 jours sans usage et 90 jours au plus, et une requête
  authentifiée écrit au plus une fois par jour et par session, hors du verrou de
  `/sync` ; le jeton ne change toujours pas.
- **Hachage et protection de la connexion, alignés sur barrins-project (P1).** Argon2id
  par `argon2-cffi`, coûts de Barrin surchargeables (`ARGON2_MEMORY_COST_KIB`,
  `ARGON2_TIME_COST`, `ARGON2_PARALLELISM`), `needs_rehash` à chaque connexion réussie.
  Une vérification factice (`dummy_verify`) égalise le temps de réponse d'une adresse
  inconnue, et un seul message 401 couvre les deux cas. Limitation de débit `slowapi`
  par IP sur `POST /connexion` et `POST /inscription` (`LOGIN_RATE_LIMIT`,
  `SIGNUP_RATE_LIMIT`, 5 par minute par défaut). En CI, les coûts Argon2 sont abaissés
  pour la vitesse de la suite pytest, presque tous les tests passant désormais par un
  hachage.
- **Périmètre du compte (P2).** L'adresse e-mail est l'identifiant de connexion, un nom
  d'utilisateur séparé sert de handle public. *Amendé le 2026-11-21* : le nom
  d'utilisateur permet aussi de se connecter (§11, correction hors lot). Inscription ouverte, sans invitation ni
  vérification d'e-mail : le compte est actif et la session ouverte dès la réponse. Le
  serveur pose le rôle `user` lui-même. Oracle accepté : un 409 « adresse déjà
  utilisée » révèle qu'un compte existe, ce qui est inhérent à une inscription ouverte.
  Pas de changement de mot de passe par l'API, pas de suppression de compte :
  réinitialisation, rôles et sessions passent par `backend/scripts/manage_accounts.py`
  (`set-password` révoque toutes les sessions du compte).
- **Rôle à deux niveaux, `user` et `admin` (P4).** `StrEnum` avec une propriété
  `.level` et une dépendance fabriquée `require_role(min_role)`, comme chez Barrin, pour
  qu'un niveau intermédiaire puisse s'insérer plus tard. Il ne sert qu'à réserver
  `POST /langues`, la table `language` étant partagée. Aucune route ne modifie un rôle :
  un second administrateur se crée par `set-role`.
- **Partagé ou privé (P5).** Le catalogue, les extensions, les produits et les langues
  restent partagés et lisibles sans session. Collection, decks, journal de sync, et
  `venue`, sont privés à chaque compte : un lieu est une saisie de l'utilisateur, pas une
  référence publique.
- **Discriminant de deck unique par compte (D2)**, et non plus sur toute la base :
  reformulation de la règle du Lot 2 passe 2 ci-dessus, détail au §6. Avec une unicité
  globale, les decks d'un compte auraient pu épuiser les 9999 discriminants d'un nom
  chez un autre, et le 409 serait devenu un oracle.
- **Comptabilité du stock par compte** : nouvelle formulation au §6. Une somme restée
  globale aurait laissé les decks de B empêcher A de baisser sa quantité, et le message
  du 409 aurait révélé à A ce que B joue.
- **Les données existantes sont converties, pas refusées (D5).** Le Lot 4 refusait de
  migrer des tables non vides parce qu'il n'y avait rien à convertir et qu'un
  rattachement à une extension aurait exigé une heuristique ; ici la base contient la
  vraie collection et chaque ligne n'a qu'un seul propriétaire possible, si bien que la
  conversion se réduit à un `UPDATE` à valeur constante. C'est aussi le modèle que
  Barrin suivra pour son propre passage au multi-utilisateur sur une base en service.
  Le journal `sync_operation` est converti comme le reste, sans quoi une opération déjà
  tranchée qui attend encore dans une file (réponse perdue) serait réappliquée.
- **Un compte historique reçoit ces données (D6)** : `id = 1`, rôle `admin`, adresse
  `compte-historique@gurchon-hall.invalid` (domaine réservé), mot de passe inutilisable.
  Il se réclame par `manage_accounts.py claim-legacy`, jamais par la première
  inscription, qui aurait sinon hérité de la collection. La migration ne connaît aucun
  secret et se rejoue à l'identique partout.
- **Propriétaire posé dès maintenant sur les tables du Lot 7 (D7)** : `player`,
  `tournament`, `game`, `participation` et `venue`, encore vides, ont leur `user_id`.
  Le Lot 7 n'aura aucune migration de propriété à écrire et ses routes naîtront scopées.
- **Côté client, une base IndexedDB par compte** (`gurchon-hall-offline-u<id>`, par
  l'option `dbName` du runtime). Si la session de A expire et que B se connecte sur le
  même navigateur, la file de A dort dans la base de A et n'est jamais envoyée sous la
  session de B. La base d'avant le Lot 6 n'est adoptée par aucun compte d'office : à la
  première connexion, l'application propose de rattacher ses opérations en file, qui
  sont recopiées sans modification (mêmes clés, mêmes empreintes, un rejeu reste un
  rejeu). Le client garde une copie non secrète du dernier `GET /moi` pour savoir, hors
  ligne, qui est connecté.
- **401 = pause du moteur de sync.** Le transport gagne un état `unauthenticated`,
  générique et donc réutilisable par Barrin. Le moteur se met en pause (statut
  `auth_required`) : pas de backoff, **jamais de bissection**, **jamais de refus
  local**, aucune opération ne sort de la file ; le rejeu reprend après une connexion
  réussie. Les rafraîchissements de miroir qui reçoivent un 401 gardent les miroirs
  tels quels. Hors ligne, la session ne compte pas : l'application lit et saisit comme
  avant. Un 401 constaté avec une file non vide laisse l'application ouverte avec un
  bandeau de reconnexion ; avec une file vide, il affiche l'écran de connexion sans
  purger la base locale.
- **Déconnexion : avertir, puis purger sur confirmation (D3).** Si la file contient des
  opérations non tranchées, en attente ou refusées, la déconnexion en donne le nombre et
  prévient qu'elles seront perdues. Sur confirmation, `POST /deconnexion` part d'abord,
  puis la base IndexedDB du compte est supprimée en entier (miroirs, file, `settled`,
  correspondances `client_ref`) ; sans confirmation, rien ne bouge. La déconnexion est
  **refusée hors ligne** : le cookie étant `HttpOnly`, le client ne peut ni l'effacer ni
  faire supprimer la session, et purger la base en le laissant en place renverrait au
  retour du réseau des requêtes sous le compte précédent. Le precache du service worker
  ne contient que la coquille et n'est pas purgé. C'est la seule purge de la file que le
  projet s'autorise, et elle est demandée explicitement par l'utilisateur ; elle ne
  contredit pas la décision du 2026-10-01 de ne pas purger la file à la suppression
  d'un deck.
- **Ordre de mise en service** : migrer, puis réclamer le compte historique, **avant**
  d'ouvrir l'application. Migration et réclamation faites le 2026-10-02 sur
  `backend/vtes.db` (en-tête de ce fichier).

Limites connues à la clôture du Lot 6 :

- **Le verrou d'écriture de `/sync` reste global à la base SQLite**, limite acceptée :
  le lot d'un compte fait attendre celui d'un autre, au pire jusqu'au 503 +
  `Retry-After` après 5 s (environ une seconde pour un lot plein de 200). Les invariants
  étant tous par compte, un portage Postgres pourrait prendre un verrou consultatif par
  compte (`pg_advisory_xact_lock(user_id)`). La course entre un lot et une écriture en
  ligne (§11 Lot 3, `xfail` de `test_sync_online_race.py`) reste ouverte, sans
  s'élargir entre comptes puisque deux comptes ne partagent aucune ligne écrite.
- **Flakiness vitest résiduelle, même nature qu'au Lot 5c, pas une régression du
  Lot 6** : deux exécutions de la suite complète sur quatre ont vu échouer un test,
  chaque fois différent et sans rapport avec l'authentification, sans reproduction en
  isolation. Toujours à attribuer s'il revient.
- **Cookie `Secure` sur `http://localhost`** : Chrome et Firefox sont documentés comme
  l'acceptant ; *vérifié à la main le 2026-10-28* sur le navigateur en usage (connexion
  puis application utilisable, sans 401 sur `GET /moi`). Un autre navigateur ou une
  autre version pourrait se comporter autrement. Symptôme d'un refus : connexion
  réussie puis 401 immédiat sur `GET /moi`. Repli :
  `SESSION_COOKIE_SECURE=false` en développement local (`backend/.env.example`). Mélanger
  `localhost` et `127.0.0.1` casse aussi la session sans message (deux sites distincts).
- **Limitation de débit en mémoire du processus** : compteurs remis à zéro au
  redémarrage et non partagés entre processus, acceptable pour un uvicorn à un seul
  processus ; derrière le proxy de Barrin, l'IP viendra de `X-Forwarded-For`, à
  configurer au Lot 11.
- **Identifiants séquentiels sur toute la base** : un compte peut estimer le nombre total
  de decks créés en regardant croître les siens. Rien d'autre n'en découle, tout
  identifiant étranger rendant 404.
- **Les descentes de R8 et R9 sont bloquées dès qu'un second compte existe** (§6). Les
  formes de migration écrites à la main (renommage puis copie) et les FK composites
  sont propres à SQLite et seraient à réécrire pour Postgres.
- **Tests de référence** : la matrice d'autorisation complète, route par route, est dans
  `backend/tests/test_lot6_authorization_matrix.py` (401 sans session, 404 pour un autre
  compte, 403 de rôle sur `POST /langues`, isolation de `/sync`) ; les tests d'isolation
  ciblés de l'étape A3 restent dans `backend/tests/test_lot6_isolation.py`, de portée
  plus réduite ; les trois scénarios de bout en bout sont dans
  `frontend/tests/e2e-real/lot6-comptes.spec.ts`.

Tranchées pendant le Lot 7 (P1 à P9 tranchés par l'utilisateur les 2026-10-28 et
2026-10-29, décisions A1 à A14 de l'architecte ; plan, justifications et livrables par
étape dans `docs/lot7-plan-parties.md`, qui fait foi pour le détail) :

- **Règles VEKN relues et codées (P1).** §5 corrigé avant le code (étape A0) ; le
  multi-deck et ses contrôles sont dans le lot, pas seulement notés.
- **Le suivi se fait du seul point de vue du joueur, sans points de tournoi (P7).**
  On saisit ses VP, son GW, son siège et son classement final ; ni place à la table, ni
  TP, ni score des adversaires. Un adversaire est un nom (A13), avec un siège facultatif
  et, le cas échéant, un de mes decks prêté (P4, accepté en amicale comme en tournoi ;
  les contrôles de mono-deck et de finale ne regardent que ma ligne). Une table peut ne
  contenir que ma participation.
- **Le « Moi » existe toujours (A1)**, une partie le contient toujours (A2). Le
  `username` du compte lui sert de nom de départ ; `claim-legacy` le renomme avec le
  compte s'il porte encore l'ancien nom, et `manage_accounts.py check-me` liste les
  comptes sans « Moi » (`--fix` le crée).
- **La table d'une partie se remplace d'un bloc (A3)**, par `PUT` ou dans
  `game.update` : « l'état complet voulu, pas un delta » (Lot 3), et la seule façon de
  vérifier les règles de table sans état intermédiaire faux.
- **Le GW est vérifié, pas écrasé (A4).** Refusé sous 2 VP ou sans VP ; posé par le
  serveur quand il est certain, et alors un `false` est refusé ; sinon la déclaration
  fait foi. Seuil corrigé le 2026-11-02 (§5) : 2,5 VP à cinq et non 3, règle déduite du
  barème et éprouvée contre l'énumération de toutes les fins de partie. Hors ligne, le
  client coche le GW certain et le verrouille (A14), seul endroit où il empêche une
  saisie que le serveur refuserait ; partout ailleurs il suggère, et le serveur tranche.
- **Ronde et tournoi se tiennent (A6)** par CHECK et index partiels ; pas de contrôle
  de la date d'une partie contre celles du tournoi (instant UTC contre date locale).
- **Un deck joué n'a pas à être actif ni légal (A8)** ; seul un deck supprimé est refusé,
  aussi en prêt. Une partie ne consomme ni ne réserve aucun exemplaire.
- **Suppressions (A9).** Partie physique, table comprise ; tournoi, lieu ou joueur
  encore référencé refusé (409) ; « Moi » jamais. Pas de suppression logique.
- **Multi-deck (A11).** `event_tier` interdit le multi aux trois niveaux de championnat
  (422 sur l'état fusionné). `final_deck_rule` : en choix libre, le deck de finale est
  un deck des préliminaires ; en meilleur deck, celui de la meilleure ronde par GW puis
  VP, tous les decks à égalité étant admis faute de TP. Une saisie incomplète ne fait
  jamais refuser (ronde sans deck ou sans VP). Le contrôle est donc plus permissif que
  le règlement, jamais plus strict, et il se rejoue à chaque écriture qui peut le
  rompre ; un refus nomme le deck attendu.
- **Bilan et classement (A12).** Bilan des préliminaires en GW puis VP, rondes jouées,
  VP et GW de finale, calculé par le serveur et recalculé hors ligne, marqué provisoire.
  Classement saisi : au plus le nombre de joueurs, de 1 à 5 en finale (le règlement met
  les finalistes battus deuxièmes ex aequo, mais beaucoup d'organisateurs publient un
  ordre complet), 1 avec un GW en finale.
- **Nombre de joueurs d'un tournoi saisi et corrigeable (P6)**, facultatif à la
  création ; la finale facultative sous 8 joueurs reste une information.
- **Upsert par nom par `/sync` (P5).** `player.create` et `venue.create` lient leur
  `client_ref` à la ressource existante quand le nom (rogné, comparé par `fold_text`)
  existe déjà, sans rien modifier : deux saisies de « Marc » hors ligne ne laissent pas
  toutes les parties qui le désignent sans résolution. En ligne, `POST /joueurs` et
  `POST /lieux` gardent leur 409.
- **Le journal apprend quatre identifiants (A10)**, sur le patron de `deck_id` ; la
  résolution d'une `client_ref` vérifie le genre, et une référence du mauvais genre est
  `unresolved_client_ref`. Côté client, `RefBinding` du cœur générique reste
  `ref → id` et c'est l'adaptateur `vtes/` qui lit l'identifiant selon le genre :
  aucune ligne de `core/` ne nomme une partie ni un tournoi (portage Barrin, Lot 10).
- **Identifiants jamais réattribués (R11)**, décidé le 2026-10-29 après un défaut
  trouvé à la relecture de B3 (`player.update` par la référence d'un joueur supprimé
  renommait le suivant). Révision nouvelle plutôt qu'amendement de R10, déjà poussée.
- **Dexie version 5** : quatre magasins ajoutés (`players`, `venues`, `tournaments`,
  `games`, la table d'une partie rangée dans sa ligne), sans changement de clé, donc
  sans perte. Un objet créé hors ligne garde sa clé `ref:<uuid>` après
  synchronisation, `id:<n>` s'y ajoutant comme alias.
- **Écrans (P2, P3, P8).** Handoff Claude Design (`docs/design-handoff/LOT7.md`) ;
  cinquième onglet **Parties** entre Decks et Chercher, sélecteur « Parties |
  Tournois », carnet atteint depuis Parties, raccourci « Nouvelle partie » et carte
  « Tournoi en cours » dans l'Atelier, raccourcis bureau `N`, `E`, `T`, `R`, `F` et
  `G P`. Écarts au handoff : champ de recherche de la barre haute toujours masqué
  (lot Chercher) ; « Enregistrer » le classement actif dès que la place est saisie,
  et non « quand le tournoi est fini », notion définie nulle part.
- **Ordre des lots suivants (P9)** : Lot 7, puis Chercher, puis Lot 8, pour que les
  vraies parties s'accumulent avant l'analyse (§12).
- **Démarrage refusé contre une base en retard** (2026-11-02, après l'étape E) :
  l'API compare `alembic_version` à la tête des scripts et refuse de démarrer à
  l'écart, plutôt que de répondre puis d'échouer en 500 sur une colonne absente
  (`backend/app/db/schema_check.py`, réglage `SCHEMA_REVISION_CHECK`).

Limites connues à la clôture du Lot 7 :

- **Le GW se déclare.** Sans les VP des adversaires, le serveur ne le vérifie qu'aux
  extrêmes : un GW à 2 VP à cinq, ou son absence, se croit sur parole, et une erreur
  peut fausser le meilleur deck en finale sans que rien ne le signale. Contrepartie
  assumée de P7.
- **Départage incomplet du meilleur deck** : sans TP, deux rondes à égalité de GW et de
  VP admettent leurs deux decks, là où le règlement en imposerait peut-être un.
- **Mono-deck sur deux appareils** : deux rondes saisies hors ligne avec deux decks
  différents font refuser le second lot au rejeu (la file fait foi, les invariants font
  loi) ; la correction se fait depuis l'écran Synchronisation.
- **Lectures de la pratique** : les tables des parties se relisent une par partie
  nouvelle ou modifiée et les tournois un par un à chaque rafraîchissement, si bien
  qu'un premier chargement d'un long carnet est lent ; compteurs du carnet et decks
  admis en finale ne suivent pas la file (`frontend/src/offline/README.md`).
- **Carte « Tournoi en cours »** : la dernière ronde se désigne par `played_at`, arrondi
  à la minute ; deux rondes saisies la même minute peuvent mal se départager. Sans
  effet en usage réel.
- **Descente de R10 bloquée** dès qu'une partie, un tournoi ou une opération du Lot 7
  existe ; c'est le cas de `backend/vtes.db` depuis le 2026-11-02.
- **Verrou global de `/sync`** : limite du Lot 6 inchangée, mais une soirée de club à
  plusieurs comptes sera sa première vraie sollicitation.
- **Tests de référence** : règles dans `backend/tests/test_vtes_rules_play.py`, routes
  dans `test_play_routes.py`, `/sync` dans `test_sync_lot7.py`, trous comblés à l'étape
  E dans `test_lot7_qa_gaps.py`, matrice d'autorisation à 49 opérations dans
  `test_lot6_authorization_matrix.py` ; scénario « au club sans réseau » aux deux
  largeurs dans `frontend/tests/e2e-real/club-sans-reseau.spec.ts`.

Tranchées hors lot (2026-11-02, pendant le Lot 7) — **score CRAP**. Règles complètes dans
`docs/qa-crap.md` :

- **Métrique et seuil.** CRAP = comp² × (1 − cov)³ + comp, par fonction, seuil 30
  (strictement au-dessus = en défaut), celui de crap4j. Une fonction de complexité 31
  reste en défaut même couverte à 100 % : seul un découpage la corrige.
- **Deux analyseurs écrits dans le dépôt, pas d'outil tiers.** `backend/scripts/crap_report.py`
  (module `ast`) et `frontend/scripts/crap-report.mjs` (compilateur TypeScript déjà
  installé) appliquent le même barème McCabe, testé par deux suites miroirs
  (`backend/tests/test_crap_report.py`, `frontend/tests/unit/crapReport.test.ts`). radon,
  lizard ou la règle `complexity` d'ESLint auraient compté différemment d'une couche à
  l'autre (ESLint compte `?.` et les valeurs par défaut), et aucun ne croise la
  couverture. Ne comptent pas : `?.`, valeurs par défaut, décorateurs ; une fonction
  imbriquée est mesurée à part.
- **Couverture en lignes, vitest seul côté front.** Deux dépendances de développement
  ajoutées : `coverage` (7.17, `[tool.coverage.run] source = ["app"]`) et
  `@vitest/coverage-v8` (5.0.3, même version que vitest, qu'il exige). La ligne `def` est
  retirée de la couverture d'une fonction Python, coverage.py la marquant exécutée à
  l'import. Les e2e Playwright n'entrent pas dans la mesure.
- **Cliquet plutôt que seuil sec.** Les références `docs/qa-baselines/crap/backend.json`
  et `frontend.json` listent les fonctions déjà au-dessus de 30 : le contrôle échoue
  sur une fonction nouvelle ou un score en hausse, et signale une entrée qui a baissé
  pour qu'on resserre la référence. Désignation par fichier et nom qualifié, jamais par
  ligne. État de départ : back, 305 fonctions et aucune au-dessus de 30 (pire 21), donc
  une référence vide ; front, 1439 fonctions dont 13 au-dessus de 30 (pire 159,5,
  `describeOperation`), deux seulement corrigibles par des tests, les onze autres
  dépassant 30 en complexité seule. Les 13 ont été résorbées le même jour, par
  découpage (tables par type d'opération, sous-composants au DOM inchangé) et par des
  tests (`collectionCorrection.ts`) : les deux références sont vides.
- **Intégration.** pytest et vitest passent sous couverture dans `run.ps1 test` /
  `run.sh test` et dans les deux jobs de la CI, chacun suivi du contrôle ; une
  sous-commande `crap` ne fait que cela. L'agent `qa-tests` est propriétaire du score,
  des références et des deux analyseurs ; les découpages reviennent aux agents de
  couche.
- **Durée.** Surcoût mesuré sur le poste de développement le 2026-11-02, coûts Argon2
  abaissés comme en CI : pytest 712 s sans couverture contre 701 s avec (écart dans le
  bruit, coverage.py passant par `sys.monitoring` sous Python 3.14) ; vitest 179 s
  contre 191 s (+7 %). Deux passages successifs de vitest sous couverture donnent les
  mêmes scores, donc pas de contrôle instable à craindre de ce côté.

Tranchées pendant le lot Chercher (P1 à P15 tranchées par l'utilisateur le
2026-11-03 à l'étape A0, neuf précisions le même jour après A1, décisions A1 à A10 de
conception ; plan, livraisons par étape et mesures dans `docs/lot-chercher-plan.md`,
qui fait foi pour le détail, handoff dans `docs/design-handoff/CHERCHER.md`) :

- **Hors ligne complet, filtres côté client (P5, A6).** Tous les filtres tournent sur
  le miroir local, en fonctions pures (`frontend/src/offline/vtes/cardSearch.ts`,
  `filterCards`), sans `switch` : chaque mode est une table de petites fonctions.
  `GET /cartes` ne gagne aucun paramètre de filtre ; il rend tout ce qu'il faut pour
  filtrer (§7), et le texte se replie côté client par le même `foldText` que la
  recherche du Lot 3 (A4, mesuré à 1,7 ms pour 4149 cartes).
- **Les filtres de VDB, avec le sens de krcg (P1).** Le cœur de VDB : disciplines
  (niveaux, paires OU, vertus), clans, sectes, groupes (« Any » affiché avec tout groupe
  coché), capacité par lignes, titres et votes en crypte ; types, clans, sectes et
  titres requis, coûts, disciplines en bibliothèque ; extension, légalité du jour,
  « possédée » et « dans ce deck » à trois états (P4), lignes de texte ET et NON sur le
  nom, le texte ou les deux. Les modes ET et SEULEMENT des disciplines de bibliothèque
  suivent krcg et non VDB (SEULEMENT : « jouable avec les seules disciplines cochées ») ;
  l'aide de chaque mode le dit, et la table de cas de `filterCards` (80 cas) le fige.
  Le reste de VDB est versé dans `docs/pistes-evolution.md`.
- **Champ principal sur le nom et le texte (précision 5).** Comme VDB, contre la
  recommandation « nom seul » : nom anglais, noms FR et ES (P2, `translated_names`) et
  texte anglais (P3). Sous le tri par défaut (nom replié, P9), les cartes trouvées par
  leur nom passent devant celles trouvées par leur seul texte, et le compteur le dit ;
  un tri choisi efface ce regroupement.
- **Un magasin de détails, sans vider le miroir (Dexie version 6).** `cardDetails`
  (60 en IndexedDB brut) s'ajoute sans index ni `upgrade`, et `cards` ne grossit pas,
  pour ne pas alourdir toutes les lectures de l'application. `refreshCatalog` lit toutes
  les pages puis remplace les deux magasins dans une transaction. Un serveur d'avant le
  lot se reconnaît à l'absence des champs : `cardDetails` n'est alors ni écrit ni vidé,
  et le miroir est dit **incomplet** ; Chercher ne cherche plus que dans le nom et
  désactive ses filtres. Le catalogue se relit une fois, seul, quand les détails
  manquent (P11), hors du délai de 60 s des autres miroirs et sous le sien (180 s). Un
  code du Lot 7 ouvre sans erreur une base déjà montée en version 6. Patron du magasin
  de détails proposé à Barrin dans `frontend/src/offline/README.md`.
- **Stockage persistant demandé (P14)** par `requestPersistentStorage()`
  (`offline/core/storage.ts`, générique), au démarrage, sans jamais lever.
- **Images en ligne seulement (P7, A8).** L'image par impression ne passe pas par le
  contrat de liste : `useCardOnline` lit `GET /cartes/{id}` à la demande, une fois par
  carte et par session, et rien hors ligne. `CardImage` essaie l'image de l'impression,
  puis la générique, puis le pictogramme, et dit pourquoi (« Image indisponible hors
  ligne », « Pas d'image pour cette impression »). Le texte d'ambiance et l'artiste
  viennent de la même lecture.
- **Feuille d'ajout à trois choix (P10).** Deck, collection, ou les deux, avec l'effet
  dit avant l'envoi, par une fonction pure (`buildAddOperation`). « Les deux » est un
  achat déclaré : une seule `deck_card.upsert` avec `acquired_quantity`, les exemplaires
  achetés remplaçant d'abord les proxies de la ligne. Aucun type d'opération `/sync`
  nouveau (A9). Une carte ajoutée reste à sa place jusqu'au prochain changement de
  filtre, même si « pas dans ce deck » devrait l'écarter.
- **Champ global et `/` (P8).** Rétabli dans la barre haute bureau, il ouvre Chercher
  avec le texte saisi ; pas de sixième onglet. Un seul `/` à la fois, porté par `App` :
  il focalise le champ de Chercher sur Chercher, le champ global ailleurs, et reste au
  picker sur le deckbuilder.
- **Depuis un deck (P12).** `#/chercher?deck=<clé>` présélectionne le deck cible
  (bandeau, colonne Deck, filtre « pas dans ce deck ») ; le lien vit sous la composition
  du détail mobile et sous le champ du picker bureau, absent d'un deck archivé.
- **Icônes de krcg auto-hébergées.** `ankha2.otf` (disciplines, 185 Ko) et
  `vtes-clans.otf` (clans, 336 Ko) sont copiées dans `frontend/src/assets/fonts/` et
  précachées (`otf` dans les `globPatterns`), non converties en `woff2` faute d'outil.
  **Licences** : `ankha2.otf` déclare la SIL OFL avec la mention de Paradox
  Interactive ; `vtes-clans.otf` ne porte que la mention de Paradox, sans licence.
  Chaque glyphe porte un nom accessible (« Potence supérieure ») ; une icône suivie de
  son nom en texte est décorative, pour ne pas être lue deux fois. Hecata n'a pas de
  glyphe connu et s'affiche sans icône.
- **Correction de D1a : « Ajouter » additionne.** Le formulaire d'ajout du deckbuilder
  envoyait `quantity: copies`, si bien qu'ajouter une copie à une ligne à deux
  exemplaires la ramenait à un, au mobile comme au bureau. La logique est sortie dans
  `useAddDeckCard` et corrigée dans la fonction pure `computeAddedLine` : quantité,
  proxies et acquisition s'ajoutent à la ligne existante. Chercher et le deckbuilder
  partagent ce calcul.
- **Outil de mise en service.** `backend/scripts/compare_db.py` (`backup`,
  `snapshot`, `diff`) rend rejouable la procédure éprouvée sur copie puis appliquée à
  `backend/vtes.db` : sauvegarde, relevé, `upgrade head`, comparaison avec `--same` sur
  les treize tables privées ou de référence non importées, réimport, comparaison,
  second rejeu sans effet.
- **Recensement des `data-testid` versionné** (`frontend/scripts/testid-census.mjs`,
  référence d'ouverture `docs/qa-baselines/testids-lot-chercher-ouverture.txt`) : 464
  littéraux distincts à la clôture (403 à l'ouverture, 193 au Lot 5c au même mode de
  comptage), aucun disparu. Aucun script npm ajouté.

Limites connues à la clôture du lot Chercher :

- **Vérification sur téléphone faite le 2026-11-06, deux points non relevés.** Sur le
  build servi par `scripts\run.ps1 preview`, en Wifi : catalogue complet (4212 cartes)
  lu en une dizaine de secondes, puis en mode avion une recherche et un ajout au deck
  et à la collection, synchronisés à la sortie du mode avion. Non relevés : la réponse
  de `persist()`, et le service worker avec elle, parce qu'une page en `http://` sur
  une IP n'est pas un contexte sécurisé (`navigator.storage` absent, la fonction rend
  `unsupported`) ; il faudra HTTPS, au plus tard au Lot 11 (*relevé en HTTPS le
  2026-11-20 : `persisted`*, Lot 12). Et la montée en version 6
  d'une base déjà en service, l'origine `:4173` partant sans doute d'une base neuve ;
  elle reste couverte par `vtesDbV6.test.ts` et les e2e Dexie 5. Les mesures de
  l'étape E3, sur Chromium ralenti (150 ms, 1,6 Mbit/s, processeur divisé par
  quatre) : lecture complète du catalogue en 14 à 16 s pour 508 Ko, 6,9 Mo d'origine
  dont 5,4 Mo d'IndexedDB (plus que les 1,5 à 2,5 Mo estimés), Chercher à froid en
  1,3 à 4,3 s, 30 à 121 ms par frappe, `persist()` refusé sur un navigateur sans
  historique.
- **Le catalogue est copié dans la base de chaque compte**, puisqu'il y a une base
  IndexedDB par compte depuis le Lot 6 : deux comptes sur le même appareil le stockent
  deux fois.
- **`vteslibmeta.csv` sur la branche `main`**, sans version ni licence (§11.1) : un
  changement de forme du fichier fait échouer l'import au rejeu, visiblement.
- **Les sectes reposent sur la forme des textes krcg** : une carte nouvelle qui ne
  commence pas par une secte est signalée, pas devinée. Black Hand et Seraph
  n'impliquent pas le Sabbat ; « city title » et « inquisitor » restent bruts.
- **Écart à VDB sur les disciplines de bibliothèque** (ET, SEULEMENT) et sur les
  exclusions de secte : voulu, mais un habitué de VDB peut être surpris.
- **`readProjection` non mesuré** de l'extérieur ; aucune régression constatée dans les
  e2e existants.
- **Tests de référence** : `backend/tests/test_vtes_rules_catalog.py` (secte, exigence,
  légalité d'une carte, sur trois tables de cas), `test_catalog_import_chercher.py`,
  `test_compression.py`, `test_card_sheet_snapshot.py`, `test_compare_db_script.py` ;
  côté client `vtesCardSearch`, `vtesCardLegality`, `vtesDbV6`, `vtesCatalogRefresh`,
  `addOperation` et `tests/unit/ui/search.test.tsx` ; e2e `chercher-filtres`,
  `chercher-ajout` et `chercher-d1b` aux deux largeurs, `search-parity` étendu au texte,
  aux noms traduits, à la catégorie et aux clans.

Tranchées pendant le lot Affichage des decks (P1 à P10 et A3 tranchées par
l'utilisateur le 2026-11-06 à l'étape A0, captures validées et légalité du
deckbuilder choisie à la clôture le 2026-11-07 ; plan, livraisons par étape et
écarts dans `docs/lot-affichage-decks-plan.md`, qui fait foi pour le détail, handoff
et écarts retenus dans `docs/design-handoff/DECKS.md`) :

- **Front seul.** Ni route, ni champ de contrat, ni type d'opération `/sync`, ni
  migration, ni version Dexie : tout ce que les tableaux affichent est au miroir
  depuis le lot Chercher. Les écritures restent `saveDeckCard`, `removeDeckCard` et
  `convertProxies`. Une seule lecture s'ajoute à la couche offline,
  `readDeckCardsByDeck` (`useLocalDeckCardsByDeck`), pour les comptes de la liste en
  une passe et non un abonnement par deck.
- **Un composant, deux usages.** `DeckTables` remplace l'aperçu en colonnes de texte de
  `#/decks` (lecture seule) et la liste plate du deckbuilder (éditable, lecture seule
  pour un deck archivé). Le calcul est une fonction pure, `buildDeckTables`
  (`deckTablesModel.ts`, nommé ainsi parce qu'un `deckTables.ts` à côté de
  `DeckTables.tsx` se confond sur un disque insensible à la casse) : crypte par
  capacité décroissante, groupes et capacité moyenne ; bibliothèque groupée par type,
  ordre du handoff puis Reflex, Power, Conviction, une carte à plusieurs types formant
  son propre groupe au rang du premier (P6) ; totaux de sang et de pool, un coût X
  ajoutant « + X ». *Amendé le 2026-11-23 (décision de l'utilisateur)* : toutes les
  decklists, tableaux, exports et compte-rendu, suivent l'ordre de VDB, recopié de
  `smeea/vdb` dans `frontend/src/assets/data/cardtypeSortedFull.json` et lu par
  `features/decks/libraryTypeOrder.ts` ; une combinaison prend le libellé de VDB qui a
  ses types (`Combat/Reaction`), un libellé que VDB ne range pas (`Reflex`) vient après
  Event au lieu d'être omis comme chez VDB. Le workflow `vdb-cardtype-order.yml`
  compare la copie au fichier de VDB le 1er de chaque mois et ouvre une PR s'il a
  changé. Les faits de carte se lisent par `useDeckCardFacts` (`anyOf` sur
  `cards` puis `cardDetails`), pas dans le catalogue chargé en mémoire (A1).
- **Une ligne par carte (P2).** Les lignes carte × langue × extension d'une même carte
  se fusionnent ; un stepper si la carte n'a qu'une ligne, sinon une icône `ph-stack`
  qui ouvre et referme le détail. Le nom ouvre pour toute carte un détail sous la ligne : chaque
  impression avec son stepper, « Retirer du deck », la conversion de proxies, puis les
  exemplaires libres d'autres langues ou extensions et « Un proxy ».
- **Le `+` ne devine pas (P3).** Il prend au stock identique (même langue, même
  extension) ; s'il reste la carte au stock sous une autre langue ou extension, il
  ouvre le détail pour qu'on choisisse ; sans exemplaire, il ajoute un proxy si le deck
  l'autorise ; sinon il est désactivé, raison en infobulle. Fonction pure
  `plusDecision`, disponibilités par `useDeckStockAvailability`, même comptabilité que
  `useAvailableStock`. Un refus connu d'avance n'est plus envoyé au rejeu.
- **`−` à 1 retire la ligne (P4)**, sans confirmation ; « Retirer du deck » reste dans
  le détail, et le bouton « Retirer » de chaque ligne disparaît.
- **Icônes Ankha : une règle pour toute l'application (P1)**, celle du handoff (encre
  sombre, contour clair), Chercher compris. Les tables de glyphes montent dans
  `src/components/glyphs/` ; dans les tableaux, une icône inconnue laisse la cellule
  vide avec le nom en infobulle (A4). « trifle » compte les masters dont le texte porte
  le mot-clé, pas les masters sans coût (A3). Colonne et total des proxies affichés si
  le deck les autorise ou si une ligne en porte (P8). Les glyphes de clan, trop
  détaillés à 22px, passent partout en `--color-neutral-300` et en lissage gris
  (`filter: opacity(1)`, contre les franges du lissage sous-pixel de Windows), et en
  26px en crypte, 24px en bibliothèque, choix de l'utilisateur sur planche.
- **Téléphone (P5).** Crypte d'après une capture de VDB fournie par l'utilisateur :
  disciplines en colonnes alignées (`cryptDisciplineColumns`), sur la ligne jusqu'à
  cinq colonnes, sous le nom au-delà ; bibliothèque avec les disciplines sous le nom
  sous 440px de section. Validé sur captures à 390px, faute de maquette.
  *Amendé au Lot 13 (2026-11-21, retour de l'utilisateur)*, à toutes les largeurs :
  seules les quatre disciplines les plus répandues restent alignées
  (`ALIGNED_DISCIPLINE_COLUMNS`) ; au-delà, chaque vampire tasse les siennes à la
  suite (`disciplineSlots`, `packedDisciplineSlots`), un deck jouant rarement sur
  plus de trois disciplines. Sous le nom, au téléphone, les disciplines ne
  s'alignent plus : six au plus par vampire, puis « … » qui nomme les autres.
- **Liste des decks (P7).** Icônes de clan de la crypte et « crypte / bibliothèque »
  sur chaque ligne, aux deux largeurs ; au bureau, la ligne sélectionne et n'ouvre
  plus. L'aperçu perd le résumé à quatre chiffres au profit d'un badge de légalité et
  des en-têtes de tableau.
- **Deckbuilder bureau (P9, d23).** Corps en flex wrap, actions du deck à droite de
  l'en-tête, picker repliable mémorisé par appareil (`gurchon-hall:deck-picker-open`,
  sous `try/catch`), ouvert par défaut ; onglets Crypte / Bibliothèque, Bibliothèque par
  défaut, repris dans la feuille d'ajout mobile. La légalité devient une **pastille
  avec infobulle**, choix de l'utilisateur à la clôture : libellé du badge de
  l'aperçu, détail du Lot 5c (motifs, cartes bannies, alertes, avertissement de
  version) dans une infobulle au survol ou au focus (`aria-describedby`) ; clic ou `R`
  pour recalculer. Le résumé `DeckLegalitySummary` et le bouton « Recalculer »
  disparaissent ; le mobile garde `DeckLegalityPanel`.
- **`data-testid`** : disparus et justifiés, `deck-card-remove`, `deck-cards`,
  `deck-cards-total`, `decks-detail-columns`, `decks-detail-crypt`,
  `decks-detail-library` et les six `deck-summary*` ; `deck-card` désigne désormais la
  ligne fusionnée et `deck-card-line` une impression du détail. Référence de clôture
  `docs/qa-baselines/testids-affichage-decks-cloture.txt` (475 littéraux distincts,
  464 à l'ouverture), que vise la commande de contrôle.

Limites connues à la clôture du lot Affichage des decks :

- **La légalité détaillée du bureau ne se lit qu'au survol ou au focus** de la
  pastille : l'alerte « deck actif illégal » n'est plus affichée d'emblée, la pastille
  « Illégal » à côté de « Deck actif » en tient lieu.
- **Un `−` de trop retire la ligne** : sur une carte à une impression, `+` la rétablit
  tant que le stock le permet ; au-delà, il faut repasser par le picker.
- **Lecture des lignes de tous les decks** pour la liste : négligeable pour une
  dizaine de decks, à mesurer s'il y en a des centaines (archivés compris sous
  « Tous »).
- **Une discipline nouvelle chez krcg** sans glyphe connu laisse une cellule vide dans
  les tableaux ; Chercher garde son repli texte, écart antérieur au lot.
- **Tests de référence** : `deckTablesModel.test.ts` et `legalityTagModel.test.ts`
  (fonctions pures), `tests/unit/ui/decks.test.tsx` ; e2e `deck-tables` aux deux
  largeurs (steppers hors ligne puis rejeu, deux impressions éditées depuis le détail,
  picker replié après un rechargement au bureau), `printings` et l'e2e n°14 de
  `lot5c-symetrie` mis à jour.

Tranchées pendant le Lot 8 (P4 et P10 tranchées par l'utilisateur le 2026-11-07, les
autres le 2026-11-08 à l'étape A0, A9 le même jour après le handoff, précisions pour B1
le 2026-11-12 ; plan, livraisons par étape et écarts dans
`docs/lot8-plan-analyse.md`, qui fait foi pour le détail, handoff dans
`docs/design-handoff/LOT8.md`) :

- **Versions coupées au jeu (P1, P2).** Ni une copie par partie, qui aurait donné trois
  copies identiques pour trois rondes, ni une version à chaque modification du deck,
  inutilisable. Le serveur fige la liste quand il applique l'écriture d'une partie
  (`freeze_decklist`, `services/deck_versions.py`) : carte × quantité totale, sans
  langue, extension ni proxy, la dernière version reprise si la liste n'a pas changé.
  Un deck jamais joué n'a pas de version ; un deck supprimé se fige depuis
  `deleted_deck_card` ; un deck vide donne une version sans carte.
- **Le serveur fige, pas le client (P3).** Envoyer la liste dans l'opération aurait
  alourdi le contrat et fait valider une decklist par partie à partir d'un miroir
  peut-être en retard. Par `/sync`, l'ordre de la file fait l'ordre du gel : une partie
  saisie hors ligne puis le deck retouché arrivent dans cet ordre, et la partie garde la
  liste d'avant. Limite acceptée : sur deux appareils, c'est l'ordre d'arrivée au
  serveur qui décide. Le client ne fabrique jamais de version ; une partie en file
  affiche « liste figée à la synchronisation ».
- **Une version par deck et par tournoi (P3, voulue par l'utilisateur, A9).** La
  première partie figée qui joue un deck fixe sa version pour le tournoi entier, finale
  comprise, et une ronde 2 saisie avant la ronde 1 la fixe. La règle tient en base dans
  `tournament_deck_version`, qui dit aussi quelle partie a figé (« figée à la ronde 2 »
  du handoff, non déductible). Elle rend P12 (deux versions dans un tournoi mono-deck)
  sans objet. Une partie qui quitte un tournoi pour une amicale garde ses versions ; une
  partie qui entre dans un tournoi prend la version du tournoi, ou y fixe la sienne.
- **« Figer sur la liste actuelle » (P3)**, par `game.update` et le drapeau
  `refreeze_decklists` : seule correction possible, sur la liste courante uniquement,
  sans choix parmi les versions passées. En tournoi, elle refige toutes les parties qui
  jouent ce deck et touche leur `updated_at` pour que le miroir relise leurs tables,
  pas celui du tournoi. La confirmation annonce l'effet (« elle deviendra la v3 », « rien
  ne change ») en comparant la liste à la **dernière** version, comme le serveur, sur une
  table de cas commune aux deux (`backend/tests/fixtures/decklist_freeze_cases.json`) ;
  la première écriture comparait à la version jouée, écart trouvé et corrigé à l'étape E.
- **Base de développement écrasée, pas migrée (P4, F0).** L'application n'étant pas
  en ligne et la base ne contenant que de la recette, `backend/vtes.db` a été
  reconstruite à neuf à la tête le 2026-11-12 : aucune partie n'est antérieure au gel,
  et R13 n'a rien converti en réel.
- **Six archétypes fermés pour toute l'application (P5)**, contre la recommandation
  d'un texte libre : un texte se fragmente (« Ministry », « ministry bleed »), une liste
  fermée donne un axe d'analyse fiable. `deck.archetype` passe du texte libre à l'enum,
  formulaire à six puces. Libellés en anglais, vocabulaire des joueurs.
- **Adversaire non nommé (P6)** : une ligne sans joueur, montrée « Joueur non nommé »,
  pour noter « elle jouait Tremere » sans remplir le carnet de « Inconnu 1 ».
- **Positions de départ, jusqu'aux grandes proie et prédateur (P7, P8)**, déduites des
  sièges, sans rien stocker (§5). Proie et prédateur sont l'axe principal ; les deux
  positions éloignées viennent après, repliées (« Plus loin à la table »).
- **Jamais de pourcentage (P8)**, quel que soit le nombre de parties : « 6 GW sur 14
  parties ». Le modèle n'en produit aucun, même en interne, pour qu'un écran ne puisse
  pas en afficher ; les barres GW se dessinent en `flex-grow` à partir des comptes
  (confirmées par l'utilisateur le 2026-11-12). Pas de courbes dans le temps.
- **Analyse côté client, hors ligne (P9).** Fonctions pures sur le miroir
  (`features/analysis/analysisModel.ts` pour les positions, `bilanModel.ts` pour les
  filtres, axes et agrégats), en tables de petites fonctions sans `switch`. Pas de route
  `/analyse` : elle serait indisponible au club et ignorerait les parties en file.
- **Navigation (P10).** Troisième segment « Bilan » dans l'onglet Parties
  (`#/bilan`, `#/bilan?deck=<clé>`), sans sixième onglet ; encart « Résultats » d'un
  deck ; liste d'une version (`#/decks/<clé>/versions/<n>`, `DeckTables` en lecture
  seule, changements depuis la version précédente) ; bloc « Decks joués » du tournoi ;
  aucune dépendance de graphique.
- **Légalité d'une version à la date du tournoi (P11)**, en ligne seulement, en
  pastille dans « Decks joués » (« Légal le 24 octobre », « Illégal le 24 octobre ·
  bibliothèque 58/60 »). Le calcul est commun à `GET /decks/{id}/legalite`
  (`_legality_fields`).
- **Dexie version 7** : magasin `deckVersions` (`id, deckId`) ajouté sans changement de
  clé ; l'`upgrade` vide `cardDetails` pour y ajouter `clanId` (liste des clans du
  formulaire), ce qui rend le catalogue « incomplet » et déclenche sa relecture unique
  au retour du réseau, sans toucher `cards`. Les versions se relisent pour les seuls
  decks que désignent les parties ou les tournois du miroir, et une version déjà connue
  n'est jamais relue.
- **Polices d'icônes chargées au démarrage** (`components/glyphs/preloadGlyphFonts.ts`),
  défaut relevé à la vérification sur téléphone : en `http://` sur l'adresse du réseau
  local, sans service worker, un écran à icônes ouvert pour la première fois en mode
  avion montrait les lettres de la police de repli. Elles sont demandées tant que le
  réseau est là ; avec le service worker, le precache les sert.
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-lot8-cloture.txt`
  (563 littéraux statiques distincts, 475 à l'ouverture), aucun disparu.

Limites connues à la clôture du Lot 8 :

- **R13 jamais appliquée à une base réelle peuplée** : la base de développement a été
  reconstruite à neuf, si bien que la conversion des archétypes et la recréation de
  `participation` et `deck` ne sont éprouvées que par les tests d'aller-retour sur une
  base peuplée par les fixtures. À essayer sur copie avant la mise en production.
- **Deux appareils** : le gel suit l'ordre d'application sur le serveur, pas l'ordre
  de saisie entre appareils ; une partie saisie hors ligne sur le téléphone pendant que
  le deck change en ligne sur l'ordinateur prend la liste de l'ordinateur. Remède :
  « Figer sur la liste actuelle ».
- **Petits nombres** : le bilan ne pondère rien et n'affiche aucun pourcentage, mais
  quelques parties suffisent à faire un groupe ; le nombre de parties reste toujours
  écrit à côté.
- **Six archétypes seulement** : un deck à cheval se range sous un seul ; le nom de
  deck adverse, libre, garde la nuance sans entrer dans aucun axe.
- **Lectures du miroir** : le bilan relit toutes les parties et leurs tables, déjà
  lentes à charger sur un long carnet (limite du Lot 7) ; à mesurer au-delà de quelques
  centaines de parties.
- **Collision de numéro de version** entre deux écritures concurrentes en ligne : 409
  générique des parties (« La partie contredit des données existantes. »).
- **Vérification sur téléphone du 2026-11-13**, en `http://` sur le réseau local
  comme au lot Chercher : partie saisie en mode avion avec le deck de la proie, deck
  modifié ensuite, synchronisation, liste gardée et bilan correct. Le correctif des
  polices a été contrôlé dans Chromium sur la même adresse (polices chargées dès
  l'ouverture, sans service worker).
- **Écarts au handoff** gardés : pas de lien « Ouvrir ces parties dans la liste »
  (la liste des parties ne lit aucun filtre dans l'adresse) ; « Decks joués » au
  bureau en liste et non en tableau à quatre colonnes.
- **Tests de référence** : `backend/tests/test_lot8_freeze.py` (gel et règle du
  tournoi, table de cas commune), `test_sync_lot8.py`, `test_lot8_contract.py`,
  `test_lot8_version_legality.py`, section « Lot 8 » de `test_migrations.py` ; côté
  client `vtesLot8.test.ts`, `seatPositions.test.ts`, `bilanModel.test.ts`,
  `freezeModel.test.ts`, `deckVersionModel.test.ts`, `tests/unit/ui/gamesLot8.test.tsx`
  et `bilan.test.tsx` ; e2e `lot8-analyse` aux deux largeurs contre le vrai back (partie
  hors ligne puis deck retouché, liste figée ; bilan filtré sur un deck, avec sa proie et
  son prédateur).

Tranchées pendant le Lot 9 (P1 à P10 tranchées par l'utilisateur le 2026-11-13 à
l'étape A0, décisions A1 à A8 de conception ; plan, livraisons par étape et écarts dans
`docs/lot9-plan-import-vdb.md`, qui fait foi pour le détail ; pas de handoff, écrans
validés sur captures dans `docs/qa-baselines/lot9-mobile-390x844/` et
`lot9-desktop-1440x900/`) :

- **Une liste se lit dans le navigateur, un lien de deck par le serveur (P1, P3).** Un
  texte collé, un fichier `.txt` ou une adresse qui porte la liste se lisent et
  s'apparient contre le miroir, hors ligne. L'adresse d'un deck VDB
  (`vdb.im/decks/<id>`) se lit par `GET /vdb/decks/{id}`, en ligne, alors que le
  navigateur aurait pu appeler VDB lui-même (CORS ouvert) : un seul endroit à adapter
  si l'API non documentée de VDB change, et le lien gardé est de toute façon une
  donnée du serveur. Hors ligne, un message remplace l'aperçu et invite à coller le
  texte exporté. Dans tous les cas, le deck s'écrit par la file, jamais par le
  serveur.
- **Formats (P2)** : `TEXT`, `TWD` (avec ou sans indications), `JOL`, `LACKEY`, et
  toute ligne « quantité, puis nom » ; l'adresse avec la liste et l'adresse d'un deck.
  Écartés : l'`XLSX` et l'adresse d'Amaranth. Les `tags` de VDB ne sont pas repris.
- **Appariement (P4, A2)**, en fonctions pures sur une table de cas commune
  (`frontend/tests/fixtures/vdb-import-cases.json`, prête pour un jumeau Python) :
  identifiant VEKN, puis `(ADV)`, puis groupe écrit (`(G6)` ou `Clan:6`), puis nom
  seul. La clé de nom reprend la minification de VDB sur `foldText`, plus ł, ø, œ et
  les tirets longs ; elle ne fait aucune collision sur le catalogue complet. Un nom
  seul de l'un des **quinze vampires réimprimés** prend la version que le reste de la
  crypte rend légale (« groupe déduit de la crypte »), tranchée nom par nom ; à défaut,
  la version d'origine, comme VDB (« version supposée : G2 ; écrire (G6) pour
  l'autre »). Énumération plafonnée à 4096 combinaisons. Écart volontaire à VDB : une
  ligne mal formée finit au rapport avec son numéro au lieu de lever une exception, et
  l'en-tête d'un export (« 13 players » de `TWD`) n'est jamais lu comme une carte.
- **Tout entre en proxy (P5, P6).** Le deck importé reçoit `proxy_allowed`, chaque
  carte une seule ligne tout en proxy, dans la langue choisie à l'aperçu (EN par
  défaut) et sous sa dernière extension (D2a du Lot 4). Rien n'est pris au stock ni
  acheté ; la conversion se fait ensuite dans le deckbuilder. Effet de bord voulu : un
  import ne peut pas être refusé au rejeu pour exemplaires insuffisants. Prendre au
  stock ou acheter attend les retours après la mise en ligne
  (`docs/pistes-evolution.md`).
- **Nom, notes, archétype, statut (P7).** Nom de la liste, modifiable, « Deck
  importé » à défaut ; archétype choisi parmi les six ; toujours en brouillon ; notes
  « Auteur : … », la description, puis « Importé de VDB le … » pour un deck non lié,
  **modifiables dans l'aperçu**, ce qui règle les descriptions longues sans règle de
  coupe. Le Markdown reste brut. En passant, le détail d'un deck garde les sauts de
  ligne des notes, et « Modifier le deck » les édite dans une zone de texte.
- **Le lien gardé et la mise à jour depuis VDB (P7, P8, A6).** Un deck importé par
  l'adresse d'un deck garde `deck.vdb_deck_id` (R14), et son détail montre le lien.
  « Mettre à jour depuis VDB », en ligne seulement, montre les changements avant
  d'écrire : le deck repasse en brouillon ; une carte nouvelle entre en proxy (EN,
  dernière extension) ; une hausse sur une seule ligne s'y ajoute en proxies ; une
  baisse sur une seule ligne suit le `−` du deckbuilder (`lowerLine`, exemplaires
  réels rendus d'abord) ; une carte dont la quantité change alors que le deck la joue
  sur **plusieurs lignes** est refaite en une ligne tout en proxy, avec un message ;
  une carte retirée chez VDB est retirée ; une carte inchangée n'est pas touchée ;
  nom, notes et archétype ne bougent pas. Refusée pour un deck archivé ; les versions
  jouées ne bougent pas. « Appliquer » recalcule le plan sur le deck relu dans la
  base. Écart à P7 : si le deck n'autorise plus les proxies et que la mise à jour en
  écrit, elle lui rend l'autorisation, et l'écran le dit, sans quoi le serveur
  refuserait les lignes. Coller l'adresse d'un deck VDB déjà lié propose de mettre ce
  deck à jour au lieu d'en créer un second ; un texte crée toujours un deck neuf, non
  lié.
- **Une saisie, une transaction de la file (A4).** Le cœur générique gagne
  `Outbox.enqueueAll`, qui range plusieurs opérations dans l'ordre en une transaction
  IndexedDB, avec les contrôles d'`enqueue` étendus au lot (clé ou référence réservée
  répétée) ; rien n'y nomme un deck, et `enqueue` n'en est plus qu'un cas. L'adaptateur
  gagne `actions.importDeck` et `actions.refreshDeck`, les retraits passant avant les
  écritures pour qu'une carte refaite reprenne la clé d'une ligne retirée. Le rejeu
  reste opération par opération : la transaction protège la saisie, pas l'application
  côté serveur. Écarté : un `deck.import` atomique côté serveur.
- **Export au format `TEXT` de VDB (P9, A5)**, depuis un deck (archivé compris) et
  depuis la liste d'une version jouée, lu dans le miroir, hors ligne : « Copier » et
  « Télécharger (.txt) » (`Banu Princes#1234.txt`, `… v2.txt`). Mise en page vérifiée
  à l'octet près contre un export réel de VDB, ordre des types de VDB (commun aux
  tableaux depuis le 2026-11-23 : `libraryTypeOrder.ts`), `(G6)` pour la version récente d'un
  vampire réimprimé, « X, The ». Pas de ligne `Author:` ; une version s'exporte sans
  les notes. Hors contexte sécurisé, « Copier » sélectionne le texte et le dit.
- **Pas de handoff (P10)** : composants existants, captures à 390 et 1440px.
- **Aucune version Dexie** : `DeckRow.vdbDeckId` n'est pas indexé ; une ligne lue
  avant le lot se lit « non lié » jusqu'au rafraîchissement suivant.
- **Exports réels en fixtures** : `frontend/tests/fixtures/vdb/` (decks de référence,
  des cas difficiles, mise à jour avant et après, TWDA, précon), avec nom d'auteur et
  description, commités par décision de l'utilisateur.
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-lot9-cloture.txt`
  (611 littéraux statiques distincts, 563 à l'ouverture), aucun disparu.

Limites connues à la clôture du Lot 9 :

- **L'API de VDB n'est pas documentée** : elle peut changer ou fermer sans prévenir.
  Une forme inattendue rend un 502 lisible, et l'import par le texte reste possible.
  Un appel bloque un fil d'uvicorn au plus 10 s, acceptable pour un usage rare.
- **Decks tout en proxy** : un deck importé n'est jouable que dans un tournoi qui
  accepte les proxies tant qu'on n'a pas converti ses lignes à la main.
- **Le presse-papiers exige HTTPS** : en `http://` sur le réseau local, « Copier » se
  replie sur la sélection ; la copie réelle ne se vérifiera qu'après le Lot 11.
  *Vérifiée en HTTPS le 2026-11-20* (Lot 12, A0).
- **Lien seulement à l'import** : ni lier après coup un deck créé autrement, ni
  délier, ni mettre à jour depuis un texte (P8). Deux decks liés au même deck VDB
  restent possibles (deux appareils hors ligne) ; l'import propose le plus récent.
- **Vérification sur téléphone du 2026-11-17**, en `http://` sur le réseau local
  comme aux lots précédents : liste collée en mode avion, deck créé puis synchronisé
  à la sortie du mode avion ; lien VDB d'un vrai deck lu par le serveur, importé, puis
  mis à jour après une modification dans VDB ; liste exportée puis recollée dans VDB,
  qui retrouve la même liste. Conforme. La copie par le presse-papiers reste à
  vérifier en HTTPS (Lot 11).
- **Mise à jour sur deux appareils** : la file fait foi, le dernier arrivé gagne ligne
  par ligne ; une ligne refaite en proxy rend ses exemplaires réels à la collection,
  ce que l'écran annonce avant d'appliquer.
- **Quinze vampires tous ensemble** dépassent le plafond de l'énumération et sont tous
  supposés d'origine, ce que dit le rapport ; cas d'école.
- **Juste après la première connexion d'un appareil**, la liste et l'aperçu des decks
  montrent quelques secondes des comptes « 0 / 0 » et « Hors catalogue local », le
  temps que le catalogue s'écrive (relevé aux captures, antérieur au lot).
  *Soldé au Lot 12 (A8)* : « Catalogue en cours de chargement » à la place.
- **e2e de mise à jour** : le deck des cas difficiles est illégal (92 cartes de
  bibliothèque), si bien que le retour en brouillon n'y est pas visible ; il est
  couvert par les tests purs.
- **Tests de référence** : `backend/tests/test_lot9_contract.py`,
  `test_lot9_vdb_route.py`, `test_vdb_stub_script.py`, section « Lot 9 » de
  `test_migrations.py` ; côté client `outboxEnqueueAll.test.ts`,
  `vtesDeckImport.test.ts`, `tests/unit/features/decks/import/` (dont
  `matchDecklist`, `parseDecklist` sur les dix exports réels, `deckPlans`,
  `deckRefreshCombinations`, `reprintedVampires`), `export/exportVdbText.test.ts` et
  `exportRoundTripAllTypes.test.ts`, `tests/unit/ui/deckImport.test.tsx`,
  `deckRefresh.test.tsx`, `deckExport.test.tsx` ; e2e `lot9-import-vdb` aux deux
  largeurs contre le vrai back (liste collée hors ligne puis rejouée, lien hors ligne,
  mise à jour d'un deck lié sur la lecture simulée, export d'une version jouée
  identique à l'export réel de VDB).

Tranchées pendant le Lot 11 (2026-11-17 ; guide complet dans `docs/deploiement.md`) :

- **Le Lot 10 devient facultatif**, décision de l'utilisateur : le Lot 11 ne dépend
  plus du portage. *Retiré le même jour, après la mise en ligne*, avec la
  décorrélation de gurchon-hall et de barrins-project (§1).
- **Le playbook vit dans ce dépôt** (`ops/`), décision de l'utilisateur : son
  `ansible.cfg` pointe vers `../../barrins-project/ops/my-server` pour les rôles,
  l'inventaire et le coffre, et le jeton GitHub est celui de Barrin. Aucun fichier
  de barrins-project n'est modifié ; les deux dépôts doivent être côte à côte.
  *Remplacé le 2026-11-17, après la mise en ligne* (O1 de
  `docs/roadmap-v2-proposition.md`) : les cinq rôles utilisés sont copiés tels
  quels dans `ops/roles/` (commit `3c5b48cd` de barrins-project), avec
  l'inventaire (`ops/hosts.ini`), la collection requise (`ops/requirements.yml`)
  et un jeton propre (`ops/secrets/github/token.txt`, ignoré par git). Aucun
  coffre : aucun rôle n'en lit. Les deux projets ne partagent plus que le VPS.
- **Rôles de Barrin repris tels quels**, plus un rôle local,
  `gurchon_sqlite_backup` (script, service et minuteur systemd), Barrin ne
  sauvegardant que du PostgreSQL. Deux domaines, `gurchon.spigushe.com` et
  `api-gurchon.spigushe.com` (choix de l'utilisateur), parce que `react_frontend`
  et `backend_website` écrivent chacun leur vhost ; c'est la disposition du
  développement, cookie `SameSite=Lax` compris, les deux hôtes étant du même site.
  Ports 8031 et 8531 (staging), à la suite de ceux de Barrin.
- **Production sur release, staging sur branche**, comme chez Barrin ; une seule
  variable, `gurchon_release_tag`, fixe la release du front et de l'API ensemble.
- **Base SQLite au chemin par défaut** (`backend/vtes.db` du clone de l'API, en
  `0600`), celui que vise la migration lancée par `fastapi_backend` ; ignorée par
  git, elle survit aux mises à jour du clone. Pas de `.env` : deux variables dans
  l'unité systemd, `BACKEND_CORS_ORIGINS` et `FORWARDED_ALLOW_IPS`.
- **Rien à reconfigurer pour la limitation de débit** derrière nginx, contre ce que
  le Lot 6 prévoyait : uvicorn lit `X-Forwarded-For` depuis 127.0.0.1 et garde
  l'adresse ajoutée par nginx. Vérifié sur une installation de production locale.
- **Le catalogue krcg se réimporte à chaque passage**, l'import étant rejouable
  (`-e gurchon_import_catalog=false` pour s'en passer).
- **L'adresse de contact de Let's Encrypt n'est dans aucun fichier** : elle se passe
  par `LETSENCRYPT_CONTACT` et n'est exigée que s'il manque un certificat.
- **`ops/**` en LF** (`.gitattributes`), le poste ayant `core.autocrlf=true` : un
  gabarit de script en CRLF ne tournerait pas sur le serveur.

Appliqué le 2026-11-17 (première mise en ligne, v1.0.0) :

- **Le domaine est `spigushe.com`**, pas `spigushe.org` comme l'écrivait d'abord le
  playbook. `spigushe` est aussi le nom de l'hôte dans l'inventaire de Barrin et de
  l'utilisateur SSH, d'où la confusion ; `spigushe.org` n'est même pas enregistré, et
  certbot a échoué en NXDOMAIN au premier passage. Les quatre enregistrements A
  (`gurchon`, `api-gurchon` et leurs `-staging`) pointent vers 146.59.146.57.
- **Une pré-release ne compte pas** : le rôle `fastapi_backend` lit
  `GET /releases/latest`, que GitHub ne fait jamais pointer vers une pré-release, et
  s'arrête sur « has no GitHub release yet » alors qu'une release existe. La v1.0.0,
  publiée d'abord en pré-release, a été passée en release complète.
- **Vérifié sur téléphone** : application en ligne en HTTPS, PWA fonctionnelle.

Limites connues après la première mise en ligne :

- **Vérifications HTTPS encore à relever** : la copie par le presse-papiers à
  l'export VDB (Lot 9) et la réponse de `persist()` (lot Chercher). *Relevées le
  2026-11-20 sur la production v1.0 (Lot 12, A0) : copie conforme, `persist()` à
  `persisted` dans la PWA installée sur un poste Windows.*
- **Tag et release à réaligner** : la v1.0.0 a été coupée avant la correction du
  domaine dans `ops/` et la doc ; le code déployé n'en dépend pas (le playbook
  tourne depuis le poste), mais la release ne reflète pas l'état du dépôt. *Soldé
  par la v1.1.0 (Lot 12, P7)* : tag `v1.1.0` sur `ddb2cf3`, tête de `main` au
  déploiement.
- **`--tags deploy` ne marche pas** avec les rôles de Barrin (le choix de la
  release n'a pas ce tag) : utiliser `--tags backend` ou `--tags frontend`.
- **Sauvegardes sur le VPS seulement**, quatorze jours : à recopier ailleurs à la
  main. *Soldé au Lot 12 (P6)* : `ops/fetch_backups.sh`, lancé dans WSL, les recopie
  dans `ops/sauvegardes/`, ignoré par git.
- **Build du front sur le serveur**, par `npm install` et non `npm ci` (rôle de
  Barrin).

Tranchées pendant le Lot 12 (P1 à P10 tranchées par l'utilisateur le 2026-11-18,
décisions A1 à A11 de conception, filtres des decks ajoutés le 2026-11-20 ; plan,
livraisons par étape et écarts dans `docs/lot12-plan-consolidation.md`, qui fait foi
pour le détail, handoff dans `docs/design-handoff/LOT12.md`) :

- **Pas de v1.0.1 (P7).** La v1.1.0 réaligne tag et release ; elle cumule le premier
  passage du playbook sur une release ordinaire, la première migration en production
  (R15) et le passage du service worker en mode `prompt`. D'où, à F, le staging du
  lot complet sur `main` et l'essai de R15 sur une copie de la base servie.
- **Sessions glissantes (P10, A10).** 14 jours sans usage, 90 jours au plus après la
  connexion (`SESSION_IDLE_DAYS`, `SESSION_MAX_DAYS`), contre 14 jours fixes au
  Lot 6 ; le cookie reste le transport. `current_session` renouvelle une session dont
  la dernière utilisation date d'au moins 24 heures, dans une écriture courte à part,
  sous un `busy_timeout` abaissé à 250 ms : un verrou occupé fait sauter le
  renouvellement, jamais la requête, et l'écriture est commitée avant le
  `BEGIN IMMEDIATE` d'un lot `/sync`. Le jeton ne change pas (une rotation aurait
  compliqué deux onglets et une file rejouée au même moment). Un réglage où la durée
  sans usage dépasse le plafond fait refuser le démarrage. Une session de la v1.0 se
  renouvelle à sa première requête.
- **Liste des sessions (P1, R15).** Appareil noté à la connexion (`user_agent`, sans
  adresse IP) et dernière utilisation au jour près ; le client en tire un libellé
  (« Chrome sur Android », `deviceLabel.ts`), « Appareil inconnu » à défaut. Fermer
  une session se fait sans confirmation, « Fermer toutes les autres » confirme ; la
  session courante ne se ferme que par la déconnexion, seule à purger la base locale
  (409 sinon).
- **Mot de passe (P2).** Changer son mot de passe ferme les autres sessions et garde
  la courante ; l'actuel faux rend 422 et jamais 401, qu'un client lirait comme une
  session perdue. `manage_accounts.py set-password` ferme toujours tout.
- **Export par le serveur (P3, A4).** `GET /moi/export`, en ligne seulement : la base
  a les decks supprimés et toutes les versions jouées, que le miroir n'a pas. Une
  fonction par domaine, chacune avec `user_id` obligatoire ; un test échoue sur toute
  table à `user_id` qui n'est ni exportée ni exclue par décision (`auth_session`,
  `sync_operation`). Une saisie encore en file n'y est pas, et l'écran le dit. Pas
  d'import d'un export : c'est une sauvegarde lisible.
- **Observabilité (P4, A5).** Une ligne JSON par requête (`http.request` : méthode,
  gabarit de route, statut, durée, compte) et par lot `/sync` (`sync.batch` : issues,
  refus par code et par type), écrite par un middleware ASGI pur et par `apply_batch`
  après le `COMMIT` (`app/observability.py`). Jamais de chemin brut, de corps,
  d'adresse, de mot de passe, de jeton, de texte de recherche ni de nom de deck.
  `LOG_LEVEL`, `LOG_FORMAT` (`json`, `text` en développement). Journal d'accès
  d'uvicorn coupé dans l'unité par `UVICORN_ACCESS_LOG=false`, sans toucher au rôle
  copié. `scripts/sync_report.py` lit `sync_operation` en lecture seule. Ni route
  d'administration ni collecteur externe.
- **Service worker en mode `prompt` (P5, A6).** Le bandeau « nouvelle version »
  attend les opérations en attente (« Elle s'installera une fois vos 3 saisies
  synchronisées », sans bouton), et prévient seulement pour les refusées, qui peuvent
  rester des semaines ; « Plus tard » le masque jusqu'au prochain démarrage. Store
  générique `AppUpdateStore` et hook `useAppUpdate` dans `offline/`, sans logique
  dans le bandeau ; filet qui recharge d'office 10 s après l'installation si le
  service worker n'a pas pris la main. Transition : un appareil en v1.0 est en
  `autoUpdate` et installe la v1.1 seul, une dernière fois.
- **Tris repliés (A7).** Nom replié, puis nom brut, puis les clés d'avant, côté API
  (`folded_order`) et côté miroir (`compareFolded`, `offline/core/foldText.ts`), sur
  une table de cas commune (`backend/tests/fixtures/folded_sort_cases.json`). Coût
  mesuré : la page de 200 cartes passe de 65 à 126 ms ; accepté, un index sur
  `fold_text(name)` exigeant la fonction sur toute connexion qui écrit `card`.
- **Catalogue en cours de chargement (A8, amendé).** Suivi pendant la lecture du
  catalogue (`useCatalog().loading`, `isCatalogLoading`), et non pendant la
  transaction Dexie, qui ne laisse voir que l'avant ou l'après.
- **Légende des raccourcis (P8).** `?` au bureau, ou « Raccourcis » du menu du
  compte ; aucune liste écrite à la main : chaque `useKeyboardShortcuts` publie ses
  raccourcis libellés, montés et actifs, dans un registre, si bien que la légende ne
  montre que ce qui marche. Les autres raccourcis sont suspendus pendant qu'elle est
  ouverte.
- **Synchronisation depuis l'écran Compte (A11)**, demandé par l'utilisateur : plus
  d'onglet dans la barre haute ni de lien dans l'alerte de l'Atelier (revient sur le
  Lot 5c), une ligne « Synchronisation » dans Compte avec l'état de la file, un retour
  « ← Compte » ; `G S` et l'alerte de la barre haute restent.
- **Écran Compte (P9)**, sur un handoff Claude Design : deux colonnes au bureau ; au
  mobile, la déconnexion quitte la barre haute pour l'écran Compte, au bureau le menu
  du compte monte dans la barre haute (écarts 1 et 2 du handoff, retenus) ; version de
  la coquille (`__APP_VERSION__`, injectée au build) et de l'API en pied.
- **Sauvegardes tirées depuis le poste (P6).** `ops/fetch_backups.sh`, dans WSL, sans
  rien installer sur le VPS ; rien n'est jamais supprimé ; copie sous un nom caché
  puis renommée, des deux côtés (`compare_db.py backup` écrit aussi en `.part`).
- **Deux corrections CSS du brief (D4)** : `.underline-field` sans la bordure du
  navigateur, `.btn-ghost` et `.chip-action--text` sans son fond ni sa bordure.
- **Contrôle de types des tests** (`tsconfig.test.json`, `npm run typecheck:tests`,
  dans `run.ps1 test` et la CI) : 65 erreurs au premier passage, dont deux tests qui
  ne vérifiaient rien.
- **Onglets de la liste des decks** (ajoutés hors plan le 2026-11-20) : Joués (non
  archivés, l'ancien « En cours »), Actifs, Brouillons, Archivés, Tous ; l'onglet
  reste dans l'adresse (`#/decks?filtre=…`), réécrit sans entrée d'historique et non
  consommé comme une intention ; les compteurs de l'Atelier ouvrent l'onglet
  correspondant. « Joués » entre en collision avec le vocabulaire du Lot 8 (« deck
  jamais joué »), choix de l'utilisateur. Le renommage des statuts est reporté au
  Lot 17 (§12).
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-lot12-cloture.txt`
  (674 littéraux statiques distincts, 611 à la clôture du Lot 9) ; disparus et
  justifiés, `topnav-sync` et `sync-alert-link` (A11).

Appliqué le 2026-11-20 (mise en service de la v1.1.0, étape F ; checklist et
relevés complets dans « Avancement de F » de `docs/lot12-plan-consolidation.md`) :

- **Staging d'abord** : R15 appliquée sur `gurchon-staging.spigushe.com`, écran
  Compte, Synchronisation, légende `?` et onglets de Decks parcourus, bandeau du mode
  `prompt` vu après un second passage du playbook.
- **R15 essayée sur une copie de la base servie** (sauvegarde de la nuit,
  `compare_db.py`) : les 27 autres tables identiques ligne à ligne, seule
  `auth_session` gagne ses deux colonnes, `integrity_check` à `ok` et
  `foreign_key_check` vide. C'est la première révision appliquée en production.
- **Avant le tag**, les deux mises à jour Dependabot du jour, dont jsdom 31, avec un
  correctif (PR #66) : le champ « Ex. » du tableau de la collection passe de
  `disabled` à `readOnly` pendant l'enregistrement, faute de quoi le `blur` envoyé
  par jsdom 31 et les navigateurs récents rendait le focus à `<body>`.
- **Tag `v1.1.0` sur `ddb2cf3`**, release complète « On the Qui Vive v1.1.0 »,
  `--tags backend` puis `--tags frontend` ; sauvegarde d'avant déploiement présente
  et recopiée sur le poste.
- **Sur le téléphone** : la v1.1 s'installe sans bandeau (dernier passage en
  `autoUpdate`), la saisie laissée en file exprès se rejoue sans refus ni perte, la
  base IndexedDB en service monte sans perte, l'écran Compte liste « Chrome sur
  Windows » et « Chrome sur Android », pied « Application 1.1.0 · Serveur 1.1.0 ».
- **Renouvellement relevé le 2026-11-21** : la session ouverte le 2026-11-20 à 12:29
  UTC sur Chrome Windows, rouverte à 14:31 UTC, a `last_used_at` à 14:31 et
  `expires_at` au 2026-12-05 14:31, soit 14 jours plus tard ; aucune session de la
  v1.0 ne restait pour le relevé prévu (limite ci-dessous).
- **Sur le VPS** : unité avec `UVICORN_ACCESS_LOG=false` et `LOG_LEVEL=INFO`,
  `journalctl` en lignes JSON seulement (un `sync.batch` avant chaque `POST /sync`,
  gabarits de route, `user_id` sur les seules routes sous session) ;
  `sync_report.py` à 375 opérations, toutes appliquées, aucun refus ;
  `ops/fetch_backups.sh` recopie la sauvegarde de la nuit du 2026-11-21 sans laisser
  de `.part`.

Limites connues à la clôture du Lot 12 :

- **Le libellé d'appareil ment parfois** : un `User-Agent` se falsifie et certains
  navigateurs le réduisent ; il aide à reconnaître, il ne prouve rien.
- **Une session plus longue est un cookie volé plus longtemps utilisable**, borné par
  le plafond de 90 jours, l'expiration à 14 jours sans usage et la fermeture depuis
  l'écran Compte.
- **Le mode `prompt` ne se vérifie en production qu'à la mise à jour suivante** : la
  v1.0 a installé la v1.1 en `autoUpdate`, sans bandeau, comme prévu. Le bandeau a
  été vu sur le staging, après un second passage du playbook, et un e2e le couvre
  sur une vraie mise à jour du service worker. *Vérifié en production à la v1.2.0
  (2026-11-22)* : sur le téléphone, le bandeau a attendu la saisie en file, puis
  proposé la mise à jour une fois la saisie synchronisée.
- **Renouvellement d'une session de la v1.0 jamais observé en production** : il n'en
  restait aucune au déploiement. Celui d'une session de la v1.1 passe par le même
  code et a été relevé ; les tests couvrent le cas d'une session sans
  `last_used_at`.
- **`persist()` non lu sur le téléphone** (il faudrait le débogage USB) : `persisted`
  sur le poste Windows, en production comme sur le staging.
- **Tri replié plus lent** côté serveur (environ une seconde de plus pour une lecture
  complète du catalogue).
- **Instabilités e2e** relevées au dernier passage, sans lien avec le lot et non
  reproduites en trois passages : `chercher-ajout` (clic parti pendant un
  rechargement) et `lot9-import-vdb` (processus de Playwright tombé). La flakiness
  vitest des Lots 5c et 6 n'est pas revenue en cinq passages complets.
- **Tests de référence** : `backend/tests/test_lot12_contract.py`,
  `test_lot12_account_sessions.py`, `test_lot12_account_export.py`,
  `test_lot12_observability.py`, `test_lot12_folded_sort.py`, section « Lot 12 » de
  `test_migrations.py` ; côté client `accountPure.test.ts`, `foldedSort.test.ts`,
  `appUpdate.test.tsx`, `registerServiceWorker.test.ts`, `shortcutLegend.test.ts`,
  `tests/unit/ui/account.test.tsx` et `lot12Shell.test.tsx` ; e2e `lot12-compte` aux
  deux largeurs contre le vrai back (session fermée depuis un autre appareil, mot de
  passe changé ailleurs, export, mise à jour en mode `prompt` bloquée par une saisie
  hors ligne).

Tranchées en correction, hors lot (2026-11-21, branche `fix/mot-de-passe-saisie`,
partie de `main` après la v1.1.0) — **saisie du mot de passe et connexion par le
nom** :

- **Bouton « Afficher le mot de passe »** sur chaque champ de mot de passe
  (connexion, inscription, changement), un par champ (`PasswordInput`,
  `aria-pressed`, type `button`).
- **Règles cochées à l'inscription**, comme au changement de mot de passe
  (`PasswordRulesList`, sur `passwordRules.ts`) ; « Créer un compte » attend
  qu'elles soient toutes remplies, le serveur restant juge. Revient sur le
  Lot 6, qui affichait la règle en aide sans l'appliquer côté client.
- **Connexion par l'adresse ou le nom d'utilisateur**, dans un seul champ :
  `UserLogIn.identifier`, `email` gardé et marqué obsolète, si bien qu'une
  coquille v1.1.0 en cache se connecte encore. Une saisie avec « @ » est une
  adresse (même normalisation que l'inscription), sinon un nom : à la casse
  près, puis sans la casse s'il ne désigne qu'un compte (« Alice » et « alice »
  pouvant coexister, seule la forme exacte connecte alors). Une forme invalide
  rend le 401 commun, pas un 422, et passe par `dummy_verify`. Contrat toujours à
  57 opérations ; tests dans `backend/tests/test_login_identifier.py` et
  `frontend/tests/unit/features/auth/authForms.test.tsx`.
- **En production depuis le 2026-11-21**, release complète v1.1.1 sur `c954d51`.
  Les versions n'avaient pas été montées : `/health` et le pied de l'écran Compte
  disent encore 1.1.0. La v1.2.0 remet tag et version d'accord (*fait le
  2026-11-22* : « Application 1.2.0 · Serveur 1.2.0 » en production).

Tranchées pendant le Lot 13 (P1 à P10 tranchées par l'utilisateur le 2026-11-20 à
l'étape A0, décisions A1 à A12 de conception, retours sur le preview le 2026-11-21 ;
plan, livraisons par étape et écarts dans `docs/lot13-plan-partage.md`, qui fait foi
pour le détail ; pas de handoff, écrans validés sur captures) :

- **Deux genres de lien (P1).** Un vivant suit le deck à chaque lecture ; un figé a sa
  propre copie (`deck_share_card`), de la liste courante ou d'une version jouée. Un
  partage ne crée jamais de version du Lot 8, dont le bilan ne voit pas les liens.
- **Ce qui est public (P2).** Nom du deck sans discriminant, archétype, nom
  d'utilisateur (toujours, lu à la consultation) et composition carte × quantité ;
  les notes seulement sur case cochée. Jamais langue, extension, proxies, versions,
  parties ni rien de la collection.
- **Jeton court, en clair (P3).** Huit caractères de `[A-Za-z0-9_]` (63⁸, 47,8 bits),
  tirés par `secrets.choice`, sans repli de casse : le lien se recopie à la main et
  se retrouve depuis l'écran Compte. C'est la **limite de débit par IP** qui rend
  l'énumération vaine, plus la longueur du jeton.
- **En ligne seulement (P4)**, exception au §10 du même ordre que l'écran Compte. Un
  figé attend que la file n'ait plus d'opération sur le deck (« 2 modifications à
  synchroniser avant de figer la liste ») ; un vivant n'attend pas, ni un figé pris
  sur une version jouée.
- **La purge est le seul moyen de révoquer (P5)** : une sélection, les liens des decks
  supprimés, ou tout. La sélection, d'abord limitée aux decks non supprimés, prend tous
  les liens depuis le 2026-11-22 (retour de l'utilisateur sur le staging). Modifié ou archivé, un
  deck garde ses deux genres de lien ; supprimé, ses vivants tombent dans la même
  transaction (aussi par `/sync`) et ses figés restent, ce que la confirmation de
  suppression annonce.
- **Page publique hors `AuthGate` (P6).** `src/app/Root.tsx` intercepte `#/liste/…` :
  ni session, ni base IndexedDB, ni moteur de sync, un `GET` sans cookie. Franchir la
  frontière entre page publique et application recharge la page, plutôt que de
  démonter un runtime que rien ne sait défaire à froid. Le jeton vit dans le hash,
  donc ne part jamais au serveur de la PWA ni dans un `Referer`.
- **Dupliquer et Comparer (P7)** passent dans l'application par une intention à hash
  (`#/decks?action=dupliquer|comparer&liste=<jeton>`), première à survivre à l'écran
  de connexion ; gardée en mémoire du module jusqu'à la fermeture de la feuille.
  Dupliquer est l'import du Lot 9 sans appariement (tout en proxy, brouillon, aucun
  lien gardé). Comparer va de la liste partagée (départ) à mon deck (arrivée), sur
  `versionChanges` du Lot 8, en lecture seule.
- **Réviser (P8)** sur la forme de la revue de VDB : écarts signés et relatifs dans
  l'adresse (`?revision=100845=1;102366=-1`), sans compte ni écriture serveur. Les
  écarts restent marqués, si bien qu'une révision ne peut pas passer pour la liste de
  l'auteur ; un écart illisible ou une carte inconnue est ignoré et signalé.
- **Exports `TWD`, `JOL`, `LACKEY` (P9)**, vérifiés à l'octet près sur les exports
  réels de VDB, choix mémorisé par appareil. Deux écarts voulus sur le `TWD` (crypte
  par capacité décroissante puis nom, ligne `[Format]` absente) ; en-tête
  d'événement rempli pour une version jouée en tournoi ; `(G6)` seulement en `TEXT`
  et `TWD`, aucune fixture ne l'établissant ailleurs.
- **Art de l'extension (P10)** dans l'aperçu au survol du tableau et dans la feuille
  d'entrée, en ligne seulement, pas dans la liste mobile.
- **Export du compte en forme 2 (A5)** : les liens y figurent, jamais leur jeton.
- **Cache d'une minute (A4)** : une purge prend effet en une minute au plus chez qui
  avait déjà ouvert la page ; une liste ouverte dans la minute se lit même hors ligne.
- **Crypte, quatre colonnes alignées** (retour du 2026-11-21), dans tous les
  tableaux : cf. l'amendement à P5 du lot Affichage des decks.
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-lot13-cloture.txt`
  (768 littéraux statiques distincts, 674 à la clôture du Lot 12), aucun disparu.

Appliqué le 2026-11-22 (mise en service de la v1.2.0, étape F ; checklist et
relevés complets dans « Avancement de F » de `docs/lot13-plan-partage.md`) :

- **Staging d'abord** : R16 appliquée sur `gurchon-staging.spigushe.com`, liens
  vivant et figé ouverts dans une fenêtre privée, trois purges, Réviser, Dupliquer et
  Comparer, art de l'extension parcourus ; « Application 1.2.0 · Serveur 1.2.0 ».
- **Deux retours sur le staging.** La purge d'une sélection ne proposait aucune case
  pour les liens des decks supprimés, et « Purger la sélection » inactif avait l'air
  actif (`.btn-danger-text` sans style `:disabled`) : P5 amendée, une case sur tous
  les liens, correctif fusionné par la PR #70, sans route, migration ni type `/sync`,
  staging repassé. Un deck qui semblait dupliqué après « Annuler » n'a pas été
  reproduit contre un vrai back ni retrouvé dans la base du staging ; deux tests
  vitest le figent.
- **R16 essayée sur une copie de la production** (sauvegarde d'avant le déploiement
  de la v1.1.1, `compare_db.py`) : les 28 tables existantes identiques ligne à ligne
  (11 decks, 387 lignes, 2 comptes, 414 opérations au journal), `integrity_check` à
  `ok`, `foreign_key_check` vide ; sur une seconde copie, 22 liens créés et lus sans
  cookie, descente refusée.
- **Tag `v1.2.0` sur `2b26ab1`**, release complète « On the Qui Vive v1.2.0 »,
  `--tags backend` puis `--tags frontend` ; sauvegarde d'avant déploiement présente
  et recopiée sur le poste. R16 est la deuxième révision appliquée en production.
- **Sur le téléphone**, depuis la v1.1.1 avec une saisie en file : le bandeau du mode
  `prompt` attend la file puis propose la mise à jour, première vérification en
  production (limite du Lot 12) ; saisie rejouée sans refus ni perte, base IndexedDB
  en place, ouverture en mode avion, pied « Application 1.2.0 · Serveur 1.2.0 ».
- **Sans compte, en HTTPS** : un vivant et un figé s'ouvrent avec la bonne liste, le
  vivant suit le deck et le figé non ; « Copier le lien » écrit dans le
  presse-papiers ; une purge fait tomber le lien, la suppression du deck fait tomber
  le vivant et garde le figé ; une révision s'ouvre par son adresse sur un autre
  appareil ; un second compte duplique la liste et la compare à un de ses decks.
- **Le reste du critère de fin** : les quatre formats recollés dans VDB retrouvent la
  même liste ; art de l'extension en ligne, pictogramme hors ligne ; sur le VPS,
  `/listes/zzzzzzzz` en 404 sans `Set-Cookie`, et `journalctl` ne porte que le
  gabarit `/listes/{token}`, jamais le jeton.

Limites connues à la clôture du Lot 13 :

- **Journaux de nginx** : l'hôte de l'API y écrit le chemin complet, donc les jetons
  (`/listes/<jeton>`) ; ceux de l'API n'ont que le gabarit. Acceptable sur un VPS que
  seul l'utilisateur administre (`docs/deploiement.md`).
- **Une révision ne se purge pas** : elle tombe avec sa liste d'origine.
- **Un vampire réimprimé ajouté par une révision s'exporte sans groupe** :
  `reprinted_card_ids` vient de la liste d'origine.
- **Teardown e2e sous Windows** : la base éphémère peut rester verrouillée un instant
  après l'arrêt du back (`EPERM` sur `rmSync`), et un worker Playwright peut tomber
  (`0xC0000409`) ; relevés une fois chacun le 2026-11-21, verts à la relance.
- **Instabilités vitest sous charge** (`search`, `games`, `tournaments`, `gamesLot8`,
  `decks`), de même nature qu'aux Lots 5c et 6, jamais reproduites seules.
- **Tests de référence** : `backend/tests/test_lot13_shares.py`,
  `test_lot13_contract.py`, section « Lot 13 » de `test_migrations.py` ; côté client
  `tests/unit/features/share/`, `exportVdbFormats.test.ts`, `stockArt.test.tsx`,
  `tests/unit/ui/shares.test.tsx` et `listIntents.test.tsx` ; e2e `lot13-liste-publique`,
  `lot13-revision`, `lot13-dupliquer-comparer` et `lot13-cycle-de-vie` aux deux
  largeurs contre le vrai back.

Tranchées pendant le lot Compte-rendu (P1 à P12 tranchées par l'utilisateur le
2026-11-23 à l'étape A0, handoff d'impression reçu le même jour ; plan et écarts dans
`docs/lot-compte-rendu-plan.md`, qui fait foi pour le détail, handoff dans
`docs/design-handoff/COMPTE-RENDU.md`) :

- **Une trame fixe, modifiée par les notes (P1, P2).** Le compte-rendu n'a aucun
  texte propre : il met en forme le tournoi, ses parties et leurs notes, qu'on édite
  sur place depuis l'aperçu (`tournament.update`, `game.update`). Les notes restent du
  texte brut, sauts de ligne gardés.
- **Le serveur fige (P5, P6).** « Mettre à jour » met en file un `tournament.update`
  portant `report: {action: "update"}` ; le serveur construit l'instantané depuis la
  base à l'application, dans l'ordre de la file, et ne coupe une version que s'il
  diffère de la dernière. Amendement de A1 : pas de type `/sync` nouveau, qui aurait
  obligé R17 à recréer `sync_operation` en production. Une version coupée avance
  `tournament.updated_at` pour que le miroir relise le tournoi.
- **Aperçu hors ligne.** `buildPreview` construit le même instantané depuis le
  miroir ; une partie en file y prend la liste courante du deck. La comparaison avec
  la dernière version (`sameSnapshot`) n'est qu'une estimation hors ligne.
- **Notes sur les adversaires au choix (P4)**, dans les options du compte-rendu,
  faux par défaut ; l'option voyage avec la demande de mise à jour, donc se règle
  hors ligne. Lieu public sans ses notes ; noms des adversaires toujours publics.
- **Lien (P8, P9).** Un seul par compte-rendu, au jeton du Lot 13, créé en ligne
  après une première version, purgé depuis le compte-rendu ou « Comptes-rendus
  partagés » de l'écran Compte. Versions antérieures montrées seulement si
  l'auteur l'autorise, choisies dans la page : jamais de `?v=` dans une adresse.
- **Suppression (P10).** Un tournoi ne se supprime pas tant qu'il a un compte-rendu
  (409, `conflict` par `/sync`) ; `report: {action: "delete"}` le supprime.
- **PDF par l'impression (P6, P11, P12).** Deux blocs frères : la trame d'écran
  (`.cr-screen`, `ReportView`, celle qu'on lit et partage dans l'application) et la
  page imprimée (`.cr-print`, `ReportPrint`, trame A « Fiche » du handoff,
  `features/report/reportPrint.css`). Le pied (tournoi, version, date, site,
  « Page n / N ») et le bandeau d'un aperçu ou d'une version antérieure passent par
  une règle `@page` écrite par le composant. Libellés du handoff, aussi à l'écran :
  dates en capitale avec « 1er », scores sans « pas de GW ».
- **Dexie version 8** : magasin `reportVersions` (clé `<tournoi>:<numéro>`), ajouté
  sans changement de clé ; `TournamentRow.report` lu dans le détail du tournoi.
- **Export du compte en forme 3** : les comptes-rendus et leurs versions, sans jeton.
- **`data-testid`** : référence de clôture
  `docs/qa-baselines/testids-compte-rendu-cloture.txt` (825 littéraux statiques
  distincts, 768 à la clôture du Lot 13), aucun disparu.
- **Livraison** : décision de l'utilisateur du 2026-11-23, la v1.2.1 reprend tous les
  changements de la branche `issue71-compte-rendu` (image au survol, ordre des types
  de VDB, compte-rendu), au lieu d'une v1.2.1 corrective suivie d'une v1.3. La PR
  Dependabot #64 (`@types/node` 22 → 26) y est entrée aussi, sans effet à l'exécution
  (le VPS et la CI restent en Node 22).
- **Issue #71, retour du 2026-11-26** : au téléphone, toucher n'importe où sur la
  ligne d'une liste partagée ouvre l'image, sauf un contrôle et, en révision, la
  quantité (`wholeRow` de `CardNamePreview`, `cardRowTrigger.ts`) ; un clic de souris
  sur la ligne ne fait rien.
- **Scénarios d'écriture sur le staging seulement** (consigne de l'utilisateur du
  2026-11-26, pour toute mise en service à venir) : créer, couper, partager ou purger
  pour vérifier se fait sur `gurchon-staging.spigushe.com`. En production, la
  checklist s'en tient aux relevés en lecture seule (`/health`, jeton inconnu,
  journaux, pied de page) et aux saisies réelles de l'utilisateur, comme la saisie
  laissée en file pour le bandeau de mise à jour (`docs/deploiement.md`).

Appliqué le 2026-11-26 (mise en service de la v1.2.1, étape F ; checklist et
relevés complets dans « Avancement de F » de `docs/lot-compte-rendu-plan.md`) :

- **Préparation** : versions à 1.2.1, contrat réexporté (seule sa version change),
  sept e2e restés en retard sur le lot remis d'accord (Dexie version 8, export en
  forme 3, toucher de l'issue #71) ; vérification à l'œil des écrans et de
  l'impression faite par l'utilisateur sur `run.ps1 preview`, aux deux largeurs.
- **Staging d'abord** : R17 appliquée ; tournoi de test, v1 puis v2 après une note
  modifiée, pas de v3 sans changement ; lien ouvert sans compte, versions
  antérieures montrées selon le réglage, sans `?v=` ; deux purges ; suppression du
  tournoi refusée tant qu'il a un compte-rendu ; aperçu de carte de l'issue #71 aux
  deux largeurs ; puis, après la mise en production, notes modifiées et mise à jour
  demandée en mode avion, version coupée au retour du réseau avec les bonnes listes,
  et impression en PDF sur Chrome Android et Chrome Windows, depuis l'application et
  depuis la page publique.
- **R17 essayée sur une copie de la production** (sauvegarde de la nuit du
  2026-11-25, `compare_db.py`) : les 30 tables existantes identiques ligne à ligne
  (11 decks, 387 lignes, 2 comptes, 1 lien, 417 opérations au journal, aucun
  tournoi), `integrity_check` à `ok`, `foreign_key_check` vide ; sur une seconde
  copie, jetée ensuite, un compte jetable coupe une version, la lit sans cookie, et
  la descente est refusée.
- **Tag `v1.2.1` sur `a9573ea`** (fusion de la PR #74), release complète,
  `--tags backend` puis `--tags frontend` ; sauvegarde d'avant déploiement présente
  et recopiée sur le poste ; base de production intacte. R17 est la troisième
  révision appliquée en production.
- **Sur le téléphone**, depuis la v1.2.0 avec une saisie en file : le bandeau attend
  la file puis propose la mise à jour, saisie rejouée sans refus ni perte, base
  IndexedDB montée en version 8, ouverture en mode avion, pied « Application 1.2.1 ·
  Serveur 1.2.1 ».
- **Depuis le poste** : `/health` à `1.2.1`, `/comptes-rendus/zzzzzzzz` en 404
  « Compte-rendu introuvable. » sans `Set-Cookie`.

Limites connues à la clôture du lot Compte-rendu :

- **Les notes sur un adversaire ne se saisissent nulle part** (*soldée en v1.2.2*,
  champ « Note » par ligne de la table) : aucun écran n'écrit
  `participation.notes` depuis le Lot 7 (le formulaire de partie garde celles qui
  existent et crée chaque ligne sans note). L'option « Inclure les notes sur les
  adversaires » marche, mais n'a rien à publier. Un champ « Note » par ligne de la
  table est prévu en v1.2.2 (décision de l'utilisateur du 2026-11-26).
- **Jamais utilisé en production** : la production n'avait aucun tournoi au
  déploiement ; le parcours réel se vérifiera au premier tournoi saisi.
- **L'aperçu hors ligne est une estimation** : `buildPreview` et `build_snapshot`
  n'ont pas de table de cas commune, et « rien n'a changé » se juge sur le miroir ;
  le serveur seul décide qu'une version se coupe.
- **Une version désigne les versions de decklist du Lot 8** : après « Figer sur la
  liste actuelle », il faut « Mettre à jour » le compte-rendu pour voir la nouvelle
  liste.
- **Écarts de la trame** : « +F » au format dès qu'une finale figure au compte-rendu
  (l'outil ignore une finale que je n'ai pas jouée) ; nom libre d'un deck à la table
  entre guillemets, même pour un de mes decks prêté.
- **Impression vérifiée sur Chrome seulement** (Android et Windows) ; Safari sur iOS
  passe par le partage et n'a pas été essayé.
- **Journaux de nginx** : comme pour les listes du Lot 13, le chemin complet
  `/comptes-rendus/<jeton>` y figure ; ceux de l'API n'ont que le gabarit.
- **Instabilité vitest sous charge** (`decks.test.tsx`, un échec en un passage,
  vert seul), de même nature qu'aux lots précédents.
- **Tests de référence** : `backend/tests/test_tournament_reports.py`, section R17
  de `test_migrations.py`, matrice d'autorisation ; côté client
  `tests/unit/features/report/`, `CardNamePreview.test.tsx` ; e2e `compte-rendu`
  et `issue71-apercu-carte` aux deux largeurs contre le vrai back.

Tranchées pendant la v1.2.2 (contenu arrêté par l'utilisateur le 2026-11-26, P1 à P3
tranchées et A8 amendée le 2026-11-27 ; plan, décisions et écarts dans
`docs/v1.2.2-plan.md`, qui fait foi pour le détail) :

- **Mises à jour Dependabot embarquées (étape 0).** Les PR ouvertes (#75, #76, #77)
  entrent dans la branche par fusion de leur tête, avant le code, pour qu'une seule
  passe de tests les valide avec le reste et qu'une seule mise en service les livre.
- **Légalité sans recalcul manuel (issue #72).** Ni clic sur la pastille, ni `R`, ni
  « recalculer » au mobile : `useDeckLegality` se relance sur une empreinte de la
  composition lue dans le miroir (`deckLegalityVersion`, état en attente, statut,
  carte × quantité), si bien qu'un deck modifié sur un autre appareil se relit dès
  que le miroir le reflète. Étiquette « Légal » / « Illégal », motifs au survol au
  bureau et au toucher au téléphone, une seule pastille (`DeckLegalityBadge`) aux deux
  largeurs ; `DeckLegalityPanel` et `DeckLegalityTag` disparaissent. Une version jouée
  dit « Illégal le 24 octobre » (P1). Sur une erreur de lecture, on modifie le deck.
- **Produits en liste (issue #73).** Un `<select>` groupé par extension, plus récentes
  en tête, lu par un seul `GET /bundles` (`groupBundles`).
- **Notes de table (P2, A7, A8).** Un champ « Note » par ligne de la table, la mienne
  comprise : elle décrit ce qui ne concerne que moi (le tirage de départ), là où les
  notes de la partie racontent son déroulé. Au compte-rendu, ma note passe derrière une
  case « Inclure mes notes de table », cochée par défaut, réglage du serveur puisqu'il
  construit l'instantané (R18) ; l'instantané ne change pas de forme.
- **Écran du compte-rendu refait (handoff `COMPTE-RENDU-ECRAN.md`, ajouté le
  2026-11-27).** Au bureau, le compte-rendu et un panneau de réglages non collant
  (P5) ; au téléphone, une barre de version et une feuille Réglages, qui reçoit
  l'impression (P6) ; interrupteurs par `Switch`, badge de version à l'écran du
  propriétaire, résultat en grille, une ligne par siège. La page publique suit
  (`ReportView`), la page imprimée ne change pas de mise en page.
- **Nom à afficher (P4, A9 à A12).** Plutôt que de choisir entre « Moi (@pseudo) » et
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
complets dans « Avancement de F » de `docs/v1.2.2-plan.md`) :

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

---

## 12. Roadmap

1. **Lot 0 — Squelette + PWA minimale** — *livré.*
   Monorepo, FastAPI `/health`, React+Vite, manifest + service worker, tests
   automatisés (pytest, vitest, Playwright offline), CI. Vérifié à la main le
   2026-10-28 : panneau Application de Chrome DevTools (manifest sans avertissement,
   SW *activated*), coupure réseau réelle, invite d'installation sur mobile.
2. **Lot 1 — Contrat & modèle** — *livré.* Dettes de tooling soldées
   (uv + `uv.lock`, ruff, ESLint, scripts unifiés), modèle de 21 tables à l'époque (22
   depuis le Lot 2), migration initiale, schémas Pydantic, chaîne de génération du client
   TS. Aucune route ajoutée :
   le contrat reste limité à `/health`. CI (`astral-sh/setup-uv`, ruff, ESLint, tests)
   vérifiée verte au premier push. Dependabot en mode `uv` est confirmé : il ouvre des
   PR sur `backend/uv.lock` (branches `dependabot/uv/backend/…`).
3. **Lot 2 — CRUD** — *livré, passes 1 et 2 (back et contrat, sans UI).* Import du
   catalogue krcg (rejouable, cf. §11.1), stock par langue, decks + composition, versement
   d'un bundle dans le stock ; en passe 2, légalité de deck complète (les cinq règles du
   §5), discriminant de deck, archivage puis suppression logique, et les conventions de
   contrat du §7. Le contrat OpenAPI compte 22 opérations, le client TS est régénéré ;
   1358 tests backend et 21 tests vitest passent, avec un `xfail` assumé (§11). Les
   points laissés par la QA du Lot 1 sont traités : `proxy_quantity <= quantity` revérifié
   après fusion avec la ligne existante (422), objets ORM créés avec un `db.add` explicite.
   Deux limites relevées à la clôture ont été levées depuis : recherche insensible aux
   accents et codes de langue jamais vides (§11). Une UI de
   consultation (catalogue, collection, decks) peut venir avant le Lot 3, mais toute
   écriture côté front attend la couche offline.
4. **Lot 3 — Offline-first** — *livré.* `POST /sync` (23e opération du contrat, journal
   d'idempotence `sync_operation`, verrou d'écriture par lot), couche offline
   `frontend/src/offline/` (Dexie, file d'attente, moteur de rejeu, recherche repliée
   comme `fold_text`), première UI métier (collection, decks) sur routeur à hash. Détail
   complet des décisions au §11 ; brief de contrat dans `docs/lot3-sync-contrat.md`,
   documentation du paquet offline dans `frontend/src/offline/README.md`. 1488 tests
   backend (2 `xfail` assumés, §11) et 216 tests vitest passent ; 22 tests Playwright,
   dont 13 tournent contre un vrai back sur base éphémère (`frontend/tests/e2e-real/`) et
   couvrent le parcours complet (coupure, saisie, rechargement hors ligne, retour réseau,
   rejeu), l'idempotence de bout en bout (réponse perdue, 503 simulé), les refus/conflits
   et la synchronisation à deux onglets. Un défaut trouvé par la QA (l'en-tête
   `Retry-After` n'était pas exposé en CORS) a été corrigé avant la clôture du lot. Deux
   limites restent ouvertes par décision assumée, pas par oubli : la course entre un lot
   et une écriture en ligne (§11), et le `downgrade` de la migration qui supprime le
   journal (§6, §11).
5. **Lot 4 — Inventaire par impression** — *livré.* Autorisation de proxy portée par le
   deck, puis identité d'inventaire **carte × langue × extension** à travers le modèle
   (deux révisions, `6c9a178b7a1d` et `b7e41d0c9a52`), le contrat (24e opération,
   `GET /extensions` ; `card_set_id` dans les chemins, les écritures et `/sync`), l'import
   krcg (dernière version d'une carte, extension tampon, `--json`), le miroir Dexie
   (versions 3 et 4) et l'UI collection et decks. Plan dans
   `docs/lot4-plan-inventaire.md`, décisions et limites au §11. 1552 tests backend
   (2 `xfail` assumés), 228 tests vitest et 23 tests Playwright passent, dont un nouveau
   scénario contre le vrai back : deux impressions de la même carte et langue saisies hors
   ligne, placées dans un deck puis rejouées. Base de développement migrée à la tête et
   import rejoué sans doublon ni changement d'identifiant.
6. **Lot 5 — Passe design mobile** — *livré.* Refonte
   de l'UI sur le handoff « 1b » (design system Nocturne, `docs/design-handoff/MOBILE.md`) :
   10 écrans phone-first plus les états vides, de chargement et introuvable, sans
   changement de comportement (mêmes routes, mêmes données, même sémantique offline).
   S'y ajoute l'acquisition depuis un deck (Lot 4b, back `acquired_quantity` et couche
   offline), habillée dans le même langage. Plan dans `docs/lot5-plan-design.md`,
   décisions et limites au §11. 1597 tests backend (2 `xfail` assumés), 247 tests vitest
   et 25 tests Playwright passent (9 `chromium`, 16 `real-backend`, décompte vérifié par
   fichier, par `--list` et à l'exécution), dont un nouveau scénario contre le vrai back :
   un deck monté hors ligne avec acquisition totale puis partielle. Le contrôle
   automatisé d'installabilité passe, et la vérification à la main (panneau
   Application, SW *activated*, coupure réseau réelle, invite d'installation sur
   mobile) a été faite le 2026-10-28. Ce lot couvre l'affichage **mobile** uniquement (colonne unique) ; le
   desktop est hors de son périmètre et forme un lot séparé, **Lot 5bis** (handoff
   `docs/design-handoff/DESKTOP.md`, plan `docs/lot5bis-plan-design.md`), sans
   décaler la numérotation des lots suivants.
   Le Lot 5bis est *livré* (PR #17).
   Le **Lot 5c** est *livré* : audit fait, chaque écart tranché, les écarts portés
   implémentés et couverts chacun par un e2e à la largeur où il manquait ; 364 tests
   vitest et 47 tests Playwright passent (9 `chromium`, 21 `real-backend`, 3 `desktop`,
   14 `desktop-real-backend`). Verdicts au §11, table dans `docs/lot5c-plan-design.md`.
   Son objet, pour mémoire : il suit les deux passes et audite la
   **symétrie fonctionnelle** entre mobile et bureau écran par écran, sur les deux
   handoffs et les deux implémentations, puis rend pour chaque écart un verdict écrit —
   porté dans le mode qui le manque, hors périmètre avec justification, ou renvoyé à un
   autre lot. Il existe parce que le Lot 5bis n'a pas la charge de concevoir du mobile
   pour ce qu'il introduit en chemin (§11) ; il ne construit aucune fonctionnalité
   nouvelle et ne rouvre pas les manques présents des deux côtés.
   Un lot **Chercher** (écran de recherche dans le catalogue, hors ligne complet, brief
   dans `docs/lot-chercher-brief.md`) vient ensuite, et livre ses deux dispositions
   lui-même. L'ordre proposé était Lot 5bis, Lot 5c, Chercher, puis les Lots 6 à 11,
   dont la numérotation ne bouge pas. Dans les faits, le Lot 6 est passé avant Chercher
   (D0 de `docs/lot6-plan-comptes.md`, §11), puis le Lot 7 ; l'utilisateur a placé
   Chercher **juste après le Lot 7 et avant le Lot 8** (P9 de
   `docs/lot7-plan-parties.md`, 2026-10-29).
7. **Lot 6 — Comptes et multi-utilisateur** — *livré* (PR #39). Le pilote sort
   du mono-utilisateur : comptes (inscription ouverte, connexion, déconnexion, `GET /moi`), session serveur de 14 jours fixes dans
   un cookie `HttpOnly` (empreinte seule en base), hachage Argon2id et limitation de
   débit alignés sur Barrin, rôle `user`/`admin` réservant `POST /langues`. Deux
   révisions, `32d62f354d89` (comptes et sessions) et `89695b77ef45` (propriétaire sur
   neuf tables, données existantes converties vers le compte historique) : 25 tables,
   neuf révisions. Contrat à 28 opérations, toute route métier sous session, 404 pour
   la ressource d'un autre compte ; discriminant de deck et comptabilité du stock par
   compte ; propriétaire déjà posé sur les tables du Lot 7. Côté client : une base
   IndexedDB par compte, adoption sur confirmation de la base d'avant le lot, pause du
   moteur de sync sur 401, déconnexion en ligne seulement avec avertissement puis
   purge, écrans de compte en mobile et en bureau. Plan dans
   `docs/lot6-plan-comptes.md`, décisions et limites au §11. 1719 tests backend passent
   (2 `xfail` assumés, `ruff check` propre), dont les 28 de la matrice d'autorisation
   (`backend/tests/test_lot6_authorization_matrix.py`) ; 416 tests vitest sur 30
   fichiers (avec une flakiness résiduelle déjà connue au Lot 5c, §11), lint et
   `tsc` propres ; 51 tests Playwright (8 `chromium`, 26 `real-backend`, 3 `desktop`,
   14 `desktop-real-backend`, contre 47 à la clôture du Lot 5c), dont trois scénarios
   de comptes contre le vrai back : session révoquée pendant une coupure, deux comptes
   successifs dans le même navigateur, déconnexion avec file non vide. Migration
   appliquée le 2026-10-02 sur `backend/vtes.db` après un essai sur copie : 28 entrées
   de stock, 1 deck, 20 lignes de composition et 58 opérations de journal rattachées au
   compte `1`, disponibilités du stock identiques avant et après, sauvegarde dans
   `backend/vtes.db.pre-lot6-20261002-201755.bak`. Compte historique réclamé par
   l'utilisateur le même jour (`manage_accounts.py claim-legacy`).
8. **Lot 7 — Parties & tournois** — *livré.* Le cas d'usage du pilote : saisir une
   partie ou un tournoi au club, sans réseau fiable. Joueurs (un « Moi » par compte),
   lieux, tournois (niveau, mono ou multi, règle de deck en finale, nombre de joueurs,
   classement saisi) et parties avec leur table, du seul point de vue du joueur : mes
   VP, mon GW, mon siège, et des adversaires réduits à un nom, un siège et un deck prêté.
   Règles VEKN en fonctions pures (VP, GW certain, mono-deck, multi-deck interdit aux
   championnats, deck de finale, classement), contrôles rejoués à chaque écriture qui
   peut les rompre. Deux révisions, `783b24f9e769` (R10) et `e2a7819dd4a2` (R11) : 25
   tables, onze révisions. Contrat à 49 opérations sur 29 chemins, `/sync` à vingt types,
   références client de quatre genres qui se chaînent dans un lot et d'un lot à l'autre.
   Côté client : Dexie version 5, surcouche, bilan provisoire hors ligne, GW certain
   coché d'office, libellés et corrections des refus ; onglet Parties, carnet, carte
   « Tournoi en cours » de l'Atelier, en mobile et en bureau sur le handoff
   `docs/design-handoff/LOT7.md`. Plan et livrables par étape (A0 à F) dans
   `docs/lot7-plan-parties.md`, décisions et limites au §11. 2276 tests backend
   (2 `xfail` assumés, `ruff check` propre), dont 18 pour le contrôle de révision au
   démarrage ajouté après l'étape E ; 752 tests vitest sur 49 fichiers, lint
   et `tsc` propres ; 59 tests Playwright (8 `chromium`, 30 `real-backend`, 3
   `desktop`, 18 `desktop-real-backend`), dont le scénario « au club sans réseau »
   aux deux largeurs contre le vrai back ; références CRAP vides des deux côtés.
   Migration appliquée sur `backend/vtes.db` (R10 puis R11) : journal, stock, decks et
   compte identiques à la sauvegarde, un « Moi » pour l'unique compte. Vérifié à la
   main sur téléphone le 2026-11-02 (partie saisie en mode avion puis synchronisée).
9. **Lot Chercher** — *livré, clos et vérifié sur téléphone le 2026-11-06*
   (`persist()` non relevé faute de HTTPS, §11). Écran de recherche dans le catalogue, hors ligne complet, en mobile et en
   bureau sur le handoff `docs/design-handoff/CHERCHER.md` : filtres de VDB, tri, fiche
   de carte, feuille d'ajout au deck, à la collection ou aux deux, champ global et `/`
   au bureau, images par impression en ligne, entrée depuis un deck. Secte dérivée du
   texte à l'import, exigence de secte et de titre lue dans `vteslibmeta.csv`, seconde
   source du catalogue ; une révision, `8ab23342a26f` (R12) : 25 tables, douze
   révisions. Contrat toujours à 49 opérations, `CardSearchItem` enrichi, réponses
   compressées ; Dexie version 6 (magasin `cardDetails`, miroir incomplet sans
   vidage). Corrigé en chemin : « Ajouter » écrasait la ligne de deck au lieu
   d'additionner. Plan, livraisons par étape (A0 à F) et mesures dans
   `docs/lot-chercher-plan.md`, brief clos dans `docs/lot-chercher-brief.md`,
   décisions et limites au §11. 2491 tests backend (2 `xfail` assumés, `ruff check`
   propre) ; 983 tests vitest sur 61 fichiers, lint et `tsc` propres ; 73 tests
   Playwright (8 `chromium`, 39 `real-backend`, 3 `desktop`, 23
   `desktop-real-backend`) ; références CRAP vides des deux côtés ; aucun
   `data-testid` disparu. Migration et réimport appliqués le 2026-11-05 sur
   `backend/vtes.db`, données de l'utilisateur identiques ligne à ligne. Son ajout
   « à la collection » vise la collection unique d'aujourd'hui, qui deviendra
   l'inventaire principal au lot Inventaires. Le lot **Affichage des decks** vient
   ensuite, avant le Lot 8.
10. **Lot Affichage des decks** — *livré, clos le 2026-11-07.* Front seul, sur le
   handoff `docs/design-handoff/DECKS.md` reçu le 2026-11-06 : composition d'un deck en
   deux tableaux à icônes (`DeckTables`), en lecture seule dans l'aperçu bureau et
   éditables dans le deckbuilder, une ligne par carte avec un détail par impression,
   `+` qui prend au stock identique et ne devine pas, `−` à 1 qui retire ; icônes de
   clan et comptes sur la liste des decks aux deux largeurs ; picker bureau repliable
   avec onglets ; légalité du deckbuilder bureau en pastille à infobulle. Aucun
   changement de route, de contrat, de `/sync`, de modèle ni de version Dexie. Plan et
   livraisons dans `docs/lot-affichage-decks-plan.md`, décisions et limites au §11.
   1030 tests vitest sur 63 fichiers, lint et `tsc` propres ; 78 tests Playwright
   (8 `chromium`, 41 `real-backend`, 3 `desktop`, 26 `desktop-real-backend`) ;
   références CRAP vides des deux côtés ; 475 `data-testid` distincts, chaque
   disparition justifiée. Captures à 390 et 1440px validées par l'utilisateur. Le
   **Lot 8** vient ensuite.
11. **Lot 8 — Analyse** — *livré, clos et vérifié sur téléphone le 2026-11-13.*
   Sur le handoff `docs/design-handoff/LOT8.md` reçu le 2026-11-08 : liste d'un deck
   figée au jeu en versions numérotées, une par deck et par tournoi, avec « Figer sur
   la liste actuelle » ; six archétypes fermés pour toute l'application ; deck adverse
   (clan principal, archétype, nom) et adversaire non nommé ; positions à la table
   jusqu'aux grandes proie et prédateur ; bilan hors ligne par deck et version, lieu,
   mois, position et adversaire, jamais de pourcentage ; liste d'une version, résultats
   d'un deck, légalité d'une version à la date du tournoi ; en mobile et en bureau.
   Une révision, `ac6cda5ad252` (R13) : 28 tables, treize révisions. Contrat à 51
   opérations sur 31 chemins, aucun type `/sync` nouveau ; Dexie version 7. Base de
   développement reconstruite à neuf (F0, données de recette). Plan et livraisons par
   étape (A0 à F) dans `docs/lot8-plan-analyse.md`, décisions et limites au §11.
   2680 tests backend (2 `xfail` assumés, `ruff check` propre) ; 1163 tests vitest sur
   73 fichiers, lint et `tsc` propres ; 82 tests Playwright (8 `chromium`, 43
   `real-backend`, 3 `desktop`, 28 `desktop-real-backend`) ; références CRAP vides des
   deux côtés ; aucun `data-testid` disparu. Le **Lot 9** vient ensuite.
12. **Lot 9 — Import de decks depuis VDB** — *livré, clos et vérifié sur téléphone le
   2026-11-17.* Importer une decklist venue de VDB (`github.com/smeea/vdb`)
   et en faire un deck du compte, rattaché au modèle du Lot 4 (lignes carte × langue ×
   extension, discriminant) ; à ne pas confondre avec l'import du catalogue krcg
   (§11.1). Une liste (texte collé aux formats `TEXT`, `TWD`, `JOL`, `LACKEY`, fichier
   `.txt`, adresse qui porte la liste) se lit et s'apparie **dans le navigateur, hors
   ligne** ; l'adresse d'un deck VDB se lit **par le serveur**, en ligne
   (`GET /vdb/decks/{id}`, relais de l'API non documentée de VDB), avec un message
   hors connexion. Le deck s'écrit par les opérations `/sync` existantes, en une
   transaction de la file (`Outbox.enqueueAll`). **Tout entre en proxy**, en anglais
   et dernière extension par défaut, en brouillon, archétype choisi à l'import ; un
   vampire réimprimé sans groupe prend le groupe que la crypte rend légal, à défaut la
   version d'origine, et le rapport le dit. Un deck importé par son adresse garde
   l'identifiant VDB (`deck.vdb_deck_id`) et se **met à jour depuis VDB**. Export d'un
   deck et d'une version jouée au format `TEXT` de VDB, copié ou téléchargé en `.txt`.
   Une révision, `5f2b8e9d0c41` (R14) : 28 tables, quatorze révisions. Contrat à 52
   opérations sur 32 chemins, aucun type `/sync` nouveau, aucune version Dexie. Plan,
   livraisons par étape (A0 à F) et écarts dans `docs/lot9-plan-import-vdb.md`,
   décisions et limites au §11. 2848 tests backend (2 `xfail` assumés, `ruff check`
   propre) ; 1569 tests vitest sur 89 fichiers, lint et `tsc` propres ; 90 tests
   Playwright (8 `chromium`, 47 `real-backend`, 3 `desktop`, 32
   `desktop-real-backend`) ; références CRAP vides des deux côtés ; aucun
   `data-testid` disparu. L'appariement s'écrit sur une table de cas commune, que le
   lot Inventaires reprendra pour importer l'export de collection de VDB. La
   synchronisation d'un tournoi depuis Archon, ajoutée à ce lot le 2026-11-02, en est
   sortie le 2026-11-12 : elle attend la mise en production de la v1 (après le
   Lot 11, ci-dessous). Le **Lot 11** vient ensuite : le **Lot 10** (packager le
   socle offline pour barrins-project), devenu facultatif le 2026-11-17, a été
   **retiré** le même jour, le produit étant décorrélé de Barrin (§1). Son numéro
   n'est pas réattribué.
13. **Lot 11 — Playbook Ansible de déploiement** — *livré, appliqué le 2026-11-17 :
    v1.0.0 en ligne, PWA vérifiée sur téléphone en HTTPS.* `ops/gurchon_hall.yml` met gurchon-hall en ligne sur le VPS qu'il
    partage avec barrins-project (HTTPS obligatoire pour la PWA, §2), avec des rôles
    copiés de ce dépôt dans `ops/roles/` depuis le 2026-11-17 :
    PWA sur `gurchon.spigushe.com`, API sur `api-gurchon.spigushe.com`, staging en
    `-staging`, production sur la dernière release GitHub, migration et import du
    catalogue à chaque passage, sauvegarde SQLite avant chaque déploiement et chaque
    nuit. Guide dans `docs/deploiement.md`, décisions et limites au §11. C'est la
    **première mise en ligne** (v1) ; restaient à relever en HTTPS la copie par le
    presse-papiers et `persist()`, et à réaligner tag et release sur l'état du
    dépôt, faits tous deux le 2026-11-20 (Lot 12, v1.1.0).

**Feuille de route de la v2**, arrêtée par l'utilisateur le 2026-11-17 et
complétée le 2026-11-21 par le compte-rendu de tournoi (décisions V1 à V7, O1 et
O2 dans `docs/roadmap-v2-proposition.md`, qui fait foi pour le détail).
Versions : v1.1 à la fin du Lot 12, v1.2 à la fin du Lot 13, v1.2.1 pour
l'issue #71, l'ordre des types de VDB et le lot Compte-rendu ensemble (décision du
2026-11-23, qui remplace la v1.3 prévue), v1.2.2 pour les issues #72 et #73
et la note sur un adversaire (décision du 2026-11-26), v2.0.0 avec le Lot 14, l'identité d'une entrée de collection y
changeant ; les lots suivants donnent des v2.x.

14. **Lot 12 — Consolidation (v1.1)** — *livré, v1.1.0 en production depuis le
    2026-11-20, clos le 2026-11-21.* Ce qui manque à une application en production,
    sans fonctionnalité métier nouvelle, sur le handoff `docs/design-handoff/LOT12.md`.
    Écran Compte (`#/compte`) aux deux largeurs : changement de mot de passe (les
    autres sessions fermées), sessions ouvertes avec appareil et dernière
    utilisation, fermeture d'une session ou de toutes les autres, export complet du
    compte en JSON, accès à Synchronisation, versions de la coquille et de l'API.
    Sessions glissantes, 14 jours sans usage et 90 jours au plus. Journaux JSON de
    l'API, `scripts/sync_report.py`. Service worker en mode `prompt`, avec un
    bandeau qui attend la file. Tris repliés des deux côtés, légende des raccourcis
    `?`, état « catalogue en cours de chargement », corrections CSS du brief.
    Sauvegardes recopiées sur le poste (`ops/fetch_backups.sh`) ; relevés HTTPS
    faits le 2026-11-20. Ajoutés en cours de lot : contrôle de types des tests,
    onglets Joués, Actifs, Brouillons, Archivés et Tous dans Decks. Une révision,
    `c4e8a1f2d7b3` (R15) : 28 tables, quinze révisions. Contrat à 57 opérations sur
    36 chemins, aucun type `/sync` nouveau, aucune version Dexie. Plan, livraisons
    par étape (A0 à F) et écarts dans `docs/lot12-plan-consolidation.md`, décisions
    et limites au §11. 3026 tests backend (2 `xfail` assumés, `ruff check` propre,
    99 % des lignes de `app/` couvertes) ; 1720 tests vitest sur 97 fichiers, lint
    et `tsc` (application, config Vite, tests) propres ; 98 tests Playwright (8
    `chromium`, 51 `real-backend`, 3 `desktop`, 36 `desktop-real-backend`) ;
    références CRAP vides des deux côtés ; deux `data-testid` disparus, justifiés.
    Mise en service : staging, R15 essayée sur une copie de la base servie puis
    appliquée en production, première révision à l'être ; release complète v1.1.0
    sur `ddb2cf3`, qui réaligne tag et dépôt ; sur téléphone, base IndexedDB
    montée et file rejouée sans perte ; session renouvelée relevée en base le
    2026-11-21 (§11, « Appliqué le 2026-11-20 »).
15. **Lot 13 — Partage (v1.2)** — *livré, v1.2.0 en production depuis le
    2026-11-22, clos le 2026-11-23.* Lien public vers une decklist, vivant ou figé, lu sans compte sur
    `#/liste/<jeton>` (première route publique sur une donnée privée) ; feuille de
    partage d'un deck et d'une version jouée, « Listes partagées » et trois purges
    dans l'écran Compte ; depuis la page publique, exports, « Réviser » sans compte,
    « Dupliquer » et « Comparer ». Export aux formats `TWD`, `JOL` et `LACKEY` de
    VDB, à côté du `TEXT` du Lot 9 ; art de l'extension dans la Collection. Une
    révision, `dda2c510a2f2` (R16) : 30 tables, seize révisions. Contrat à 62
    opérations sur 39 chemins, aucun type `/sync` nouveau, aucune version Dexie.
    Plan, livraisons par étape (A0 à F) et écarts dans
    `docs/lot13-plan-partage.md`, décisions et limites au §11. 3161 tests backend
    (2 `xfail` assumés, `ruff check` propre, 99 % des lignes de `app/` couvertes) ;
    1942 tests vitest sur 111 fichiers, lint et `tsc` propres ; 108 tests Playwright
    (9 `chromium`, 55 `real-backend`, 4 `desktop`, 40 `desktop-real-backend`) ;
    références CRAP vides des deux côtés ; aucun `data-testid` disparu. Indépendant
    des inventaires, il passe avant eux (V4). Mise en service : staging, avec un
    correctif de la purge d'une sélection (PR #70) ; R16 essayée sur une copie de la
    production puis appliquée ; release complète v1.2.0 sur `2b26ab1`, qui remet tag
    et versions d'accord ; sur téléphone, le bandeau du mode `prompt` a attendu la
    file, première vérification en production, et les liens publics ont été ouverts
    sans compte en HTTPS (§11, « Appliqué le 2026-11-22 »).

    **Période de retours d'usage** (V5), après le Lot 12 et avant le Lot 14 : vivre
    avec la v1.1 en production avant la première conversion de données réelles,
    recueillir les retours qu'attendent plusieurs pistes du Lot 9, tenir une
    collection réelle dans l'outil. Elle se termine sur une décision de
    l'utilisateur, pas sur une date.

    **v1.2.1 — issue #71, ordre des types, compte-rendu** (« shared decklist > card image
    on hover »), ajoutée le 2026-11-23 (V8 de `docs/roadmap-v2-proposition.md`),
    avant le lot Compte-rendu et sans en dépendre. Sur la page publique d'une
    liste partagée (`#/liste/<jeton>`), l'image de la carte s'affiche au survol
    d'une ligne au bureau, comme l'aperçu du tableau de la Collection, et au
    toucher au téléphone (précisé le 2026-11-23). Front
    seul : `GET /listes/{token}` rend déjà `image_url` dans chaque
    `CardSearchItem` ; ni route, ni migration, ni type `/sync`. Image générique
    de la carte (la liste publique n'a pas d'extension), repli expliqué hors
    ligne. Seul le nom ouvre l'image : en révision, la quantité garde ses
    boutons (décidé le 2026-11-23). *Amendé le 2026-11-26* : au toucher, toute
    la ligne ouvre l'image, sauf ses contrôles et, en révision, la cellule de
    quantité (`wholeRow` de `CardNamePreview`) ; un clic de souris sur la ligne
    ne fait rien. Limité à la page publique ;
    `CardNamePreview` se branche par le `renderName` de `DeckTables`, si bien
    qu'un autre écran peut le reprendre. *Implémenté le 2026-11-23 sur la
    branche `issue71-compte-rendu`* : aperçu en `position: fixed`
    (`cardPreviewPosition`, `.deck-table` coupant ce qui déborde),
    `CardImageView` qui prend la connectivité du navigateur hors du runtime ;
    e2e `issue71-apercu-carte` au toucher à 390 px et au survol à 1440 px.
    *En production depuis le 2026-11-26*, avec le lot Compte-rendu (entrée 16).
16. **Lot Compte-rendu de tournoi (v1.2.1)** — *livré, v1.2.1 en production depuis
    le 2026-11-26, clos le 2026-11-27.* Ouvert le 2026-11-23 et implémenté le même
    jour sur la branche `issue71-compte-rendu`, fusionnée par la PR #74 ; tag
    `v1.2.1` sur `a9573ea`. 3212 tests backend (2 `xfail` assumés, `ruff check`
    propre) ; 2015 tests vitest sur 118 fichiers, lint et `tsc` propres ; 112 tests
    Playwright (9 `chromium`, 57 `real-backend`, 4 `desktop`, 42
    `desktop-real-backend`) ; références CRAP vides des deux côtés ; aucun
    `data-testid` disparu. Mise en service : R17 essayée sur une copie de la
    production puis appliquée ; scénarios d'écriture et impression en PDF vérifiés
    sur le staging, la production n'ayant reçu que des relevés en lecture seule et
    la saisie réelle laissée en file (§11, « Appliqué le 2026-11-26 »). Plan dans
    `docs/lot-compte-rendu-plan.md`, P1 à P12 tranchées le même jour (A0), qui
    amendent V7 sur le PDF et l'adresse des versions ; handoff d'impression dans
    `docs/design-handoff/COMPTE-RENDU.md`. Livré avec l'issue #71 et l'ordre des
    types de VDB en v1.2.1, décision du 2026-11-23 (la v1.3 prévue disparaît). Une
    révision, `b3f1c7a9e2d4` (R17) : 32 tables, dix-sept révisions. Contrat à 70
    opérations sur 45 chemins, aucun type `/sync` nouveau, Dexie version 8.
    Répond à l'issue #68, ajoutée à la
    feuille de route le 2026-11-21 (V7), sauf ses commentaires, qui la fermeront
    en v2.x ; nommé et non numéroté, comme Chercher,
    pour que les Lots 14 à 17 gardent leur numéro. Après le Lot 13, dont il
    reprend le lien public, et pendant la période de retours d'usage, puisqu'il
    ne convertit aucune donnée existante. Il part de ce que l'outil sait déjà
    d'un tournoi : ses notes et celles de ses parties (`tournament.notes`,
    `game.notes`, `participation.notes`, depuis le Lot 7), mes rondes, ma
    finale et mon classement, et la liste jouée de chaque deck (une, ou
    plusieurs en multi-deck, versions du Lot 8). Il livre :
    - un compte-rendu sur le tournoi (`#/tournois/<clé>/compte-rendu`),
      généré dans une **trame type** de l'application, les notes y entrant en
      texte, qui s'ouvre, se génère et se modifie **hors ligne** ; on le
      modifie par les notes du tournoi et des parties ;
    - des **versions**, coupées par une action manuelle, « Mettre à jour le
      compte-rendu », qui intègre les changements faits depuis la précédente :
      notes, parties, classement, listes jouées, tout ce qui sert à le générer.
      Il n'y a de version nouvelle que si l'un de ces éléments a changé. Une
      mise à jour peut tout modifier du texte, et chaque version **verrouille**
      ce qu'elle contient, notes saisies comprises ;
    - un **lien public toujours vivant** (pas de lien figé, contrairement aux
      listes du Lot 13), qui montre la dernière version ;
    - les versions antérieures lisibles par tout visiteur du lien, **si le
      propriétaire l'autorise** dans les paramètres du compte-rendu, choisies
      dans la page : aucune adresse ne porte `?v=<n>` (amendé le 2026-11-23) ;
    - un **PDF obtenu en imprimant la page** de l'application, sur une feuille
      de styles d'impression dédiée, mise en page par un handoff de Claude
      Design pour le papier blanc ; il marche donc aussi hors ligne (amendé le
      2026-11-23 : plus de PDF serveur ni de bibliothèque de rendu côté back).

    Les noms des adversaires et les decks joués à la table sont **publics** dans
    un compte-rendu partagé : c'est la première fois que l'outil publie le
    carnet. Les notes sur les adversaires ne le sont que si l'utilisateur les
    inclut, dans les options du compte-rendu. Les **commentaires** sont **reportés en v2.x** (entrée 21 ci-dessous),
    avec leur extension aux listes partagées du Lot 13 ; une version verrouillera
    alors aussi les commentaires. Décisions prises par l'utilisateur le 2026-11-21
    (V7 de `docs/roadmap-v2-proposition.md`). Une version du compte-rendu
    désigne les versions de decklist du Lot 8 qu'elle montre : après un « Figer
    sur la liste actuelle », il faut régénérer le compte-rendu pour afficher la
    nouvelle liste.

    **v1.2.2 — retours d'usage** — *livrée, en production depuis le
    2026-11-28* (issues #72 et #73 encore à fermer par l'utilisateur). Ouverte
    le 2026-11-27 sur la branche `issues72-73-notes-adversaire`, fusionnée par
    la PR #78 ; tag `v1.2.2` sur `e68a3a7`. 3293 tests backend (2 `xfail`
    assumés, `ruff check` propre) ; 2040 tests vitest sur 120 fichiers, lint et
    `tsc` propres ; 112 tests Playwright (9 `chromium`, 57 `real-backend`, 4
    `desktop`, 42 `desktop-real-backend`) ; références CRAP vides des deux
    côtés ; sept `data-testid` disparus, justifiés. Mise en service : scénarios
    d'écriture sur le staging, R18 et R19 essayées sur une copie de la
    production puis appliquées, téléphone vérifié en lecture seule et par la
    saisie laissée en file (§11, « Appliqué le 2026-11-28 »). Contenu arrêté par l'utilisateur le
    2026-11-26 et complété le 2026-11-27 (écran du compte-rendu, nom à afficher),
    deux révisions, R18 et R19, et une route, `PATCH /moi` (ni type `/sync`, ni
    version Dexie). Issue #72 : plus aucun recalcul manuel de la légalité (pastille,
    `R`, « recalculer » du mobile), la relecture automatique suffit ; étiquette
    « Légal » ou « Illégal », motifs au survol au bureau et au toucher au
    téléphone ; sur une erreur de lecture, on modifie le deck pour relancer.
    Issue #73 : « Verser un produit » choisit dans une liste déroulante de tous
    les produits, groupés par extension, plus récents en tête, au lieu de la
    recherche à deux caractères. Notes de table : un champ « Note » par ligne de
    la table dans le formulaire de partie, la mienne comprise (le tirage de
    départ, quand les notes de la partie racontent son déroulé), sans quoi la
    case « Inclure les notes sur les adversaires » du compte-rendu n'a rien à
    publier ; ma note paraît au compte-rendu derrière une case « Inclure mes
    notes de table », cochée par défaut (R18, `tournament_report.include_my_notes`). Plan, points tranchés
    (P1 à P6, le 2026-11-27) et étapes dans `docs/v1.2.2-plan.md`. L'écran
    du compte-rendu est refait sur le handoff `docs/design-handoff/COMPTE-RENDU-ECRAN.md`
    (panneau au bureau, feuille Réglages au téléphone), et ma ligne y porte le
    nom à afficher réglé dans l'écran Compte, avec un badge « Moi ». Elle
    embarque d'abord les PR Dependabot ouvertes (#75, #76, #77), validées par
    la même passe de tests.
17. **Lot 14 — Inventaires et classeurs (v2.0.0).** Ferme l'issue #48. Le lot
    Inventaires, proposé le 2026-11-03 et reporté après la mise en ligne le
    2026-11-13, est **découpé** en quatre lots et une suite (V3, classeurs avant
    suggestions) ; `docs/lot-inventaires-plan.md` reste la référence de conception
    (P1 à P9, A1 à A11, à trancher à l'ouverture). Ce lot-ci : ressource
    inventaire privée au compte, un principal toujours présent (patron du « Moi »),
    genres `collection`, `binder`, `box`, `other` ; l'inventaire dans la clé de
    `card_copy` et `deck.inventory_id` posé par la même révision, fixé au principal
    pour tous les decks ; comptabilité du stock par inventaire ; Collection avec
    sélecteur et vue « Tout », masqué tant qu'il n'y a qu'un inventaire ; gestion
    des inventaires et transfert d'exemplaires hors ligne. Première révision à
    **convertir des données de production** : essai sur une copie de la base
    servie, sauvegarde datée, comparaison par `scripts/compare_db.py`, références
    d'inventaire facultatives dans `/sync` pour les files en attente.
18. **Lot 15 — Decks par inventaire.** Ferme l'issue #49. Choisir l'inventaire
    d'un deck et le changer (A5, `carry_copies`) ; picker, `+` des tableaux et
    disponibilités lus dans l'inventaire du deck ; l'import d'un deck VDB prend
    d'abord les exemplaires libres de cet inventaire au lieu de tout mettre en
    proxy (piste du Lot 9, à confirmer par les retours d'usage). « Prendre au
    stock » sur un deck, ajouté le 2026-11-23 : ses proxies remplacés en une
    action par les exemplaires libres de son inventaire sous la même impression,
    proposé aussi juste après un import (`docs/prendre-au-stock-plan.md`, P6
    ouvert).
19. **Lot 16 — Import d'une collection VDB.** Bloqué par un vrai export de
    collection fourni par l'utilisateur, à verser dans les fixtures avant toute
    ligne de code (les relevés du 2026-11-03 divergent : CSV à identifiant VEKN ou
    Excel par nom) ; appariement côté client comme au Lot 9, ou jumeau Python sur
    la même table de cas ; export de la collection en complément. Ne dépend que du
    Lot 14 et peut passer avant le Lot 15.
20. **Lot 17 — Manques et assemblage.** Liste des manques (ce que mes decks jouent
    en proxy, moins ce qui dort dans mes inventaires), exportable pour une commande
    en impression à la demande ; checklist d'assemblage imprimable, une case par
    exemplaire, qui dit dans quel inventaire prendre chaque carte. Lectures
    dérivées, sans table prévue ; elles remplacent deux skills Claude que
    l'utilisateur emploie aujourd'hui hors de l'application. Renommage des
    statuts de deck reporté ici le 2026-11-20 (décision de l'utilisateur) :
    `active` devient « Monté » (« Montés » pour l'onglet), un deck prêt à
    jouer en physique, `draft` « En préparation » ; libellés seuls,
    codes inchangés. À trancher alors : la légalité qui bloque le passage à
    `active`, le retour en brouillon de « Mettre à jour depuis VDB », et un
    deck en préparation qui réserve quand même ses exemplaires réels (règles
    gardées telles quelles en attendant).
21. **Commentaires** — *v2.x, numéro et place attribués à l'ouverture.*
    Reportés du lot Compte-rendu le 2026-11-21 (V7). Discuter d'un compte-rendu
    partagé, puis d'une liste partagée du Lot 13 (dernier point de l'issue #68).
    Une version du compte-rendu verrouille aussi les commentaires qui la
    précèdent. Ce sera la première interaction entre comptes de l'outil. À
    trancher à l'ouverture : qui peut commenter (comptes seulement ou visiteurs),
    modération, suppression, avis à l'auteur.
22. **Suggestions de decklists** — *fin de v2 ou v3, numéro attribué à
    l'ouverture.* Import rejouable de la TWDA de krcg
    (`static.krcg.org/data/v5/twda.json`, 4708 decks au 2026-11-03), suggestions
    classées par cartes manquantes pour un ou plusieurs inventaires, à partir de la
    TWDA et des decks du compte, handoff de l'écran, construction d'un deck depuis
    une suggestion (P6, P8, P9, A11 du plan Inventaires). C'est la finalité donnée
    au lot Inventaires par l'utilisateur le 2026-11-03.
23. **Synchronisation Archon** — *conditionnelle, numéro attribué à l'ouverture.*
    Renvoyée le 2026-11-12 après la mise en production de la v1 ; souhait du
    2026-11-02, d'abord rangé au Lot 9. **Synchroniser un tournoi depuis Archon**
    (archon.vekn.net) : le numéro VEKN du compte se saisit dans l'Atelier ou
    ailleurs, la fiche d'un tournoi reçoit son lien Archon, et un bouton, grisé
    hors connexion, lance l'import. L'API publique d'Archon est en lecture seule et
    ne publie aucun nom, seulement des identifiants. Elle exige un client OAuth2,
    donc le rôle DEV accordé par un IC, dont la demande reste à confirmer par
    l'utilisateur (V6). Faisabilité à évaluer à l'ouverture ; l'import d'un deck
    joué réutilisera l'appariement des cartes du Lot 9. Relevé de l'API, limites
    et points à trancher dans `docs/brief-archon.md`.

Hors feuille de route, une réserve d'idées non décidées (filtres de VDB restants,
inventaire partagé, prêt de cartes, historique des versions, statistiques de deck,
garde optimiste et verrou par compte de `/sync`, cache des images) est tenue dans
`docs/pistes-evolution.md`. Une piste n'entre ici que par décision de
l'utilisateur.
