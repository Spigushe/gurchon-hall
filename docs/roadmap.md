# Feuille de route

> Statut : pilotage, fait foi pour la portée et l'ordre des lots ; à tenir à jour à chaque ouverture et clôture de lot
> Lot : tous
> Voir aussi : [CHANGELOG.md](CHANGELOG.md), [lots/a-venir/inventaires-plan.md](lots/a-venir/inventaires-plan.md)

Recopiée de la section « Roadmap » de CLAUDE.md le 2026-11-28 (commit `5376a8c`), qui ne garde plus
qu'un résumé, puis retouchée le 2026-11-29 pour la ponctuation des titres de lot. Les renvois « §5 » à « §7 » visent CLAUDE.md tel qu'il
était à ce commit ; les décisions de chaque lot sont dans `docs/lots/`.

Ce fichier réunit depuis le 2026-11-29 trois textes : la liste des lots, les
décisions de la feuille de route de la v2 (section « Décisions de la v2 », qui
formait jusque-là `roadmap-v2-proposition.md`) et la réserve des idées non
décidées (section « Réserve d'idées », jusque-là `pistes-evolution.md`). Les deux
dernières sont recopiées telles quelles, à leurs renvois mutuels près.

## Lots

1. **Lot 0 : Squelette + PWA minimale**, *livré.*
   Monorepo, FastAPI `/health`, React+Vite, manifest + service worker, tests
   automatisés (pytest, vitest, Playwright offline), CI. Vérifié à la main le
   2026-10-28 : panneau Application de Chrome DevTools (manifest sans avertissement,
   SW *activated*), coupure réseau réelle, invite d'installation sur mobile.
2. **Lot 1 : Contrat & modèle**, *livré.* Dettes de tooling soldées
   (uv + `uv.lock`, ruff, ESLint, scripts unifiés), modèle de 21 tables à l'époque (22
   depuis le Lot 2), migration initiale, schémas Pydantic, chaîne de génération du client
   TS. Aucune route ajoutée :
   le contrat reste limité à `/health`. CI (`astral-sh/setup-uv`, ruff, ESLint, tests)
   vérifiée verte au premier push. Dependabot en mode `uv` est confirmé : il ouvre des
   PR sur `backend/uv.lock` (branches `dependabot/uv/backend/…`).
3. **Lot 2 : CRUD**, *livré, passes 1 et 2 (back et contrat, sans UI).* Import du
   catalogue krcg (rejouable, cf. `docs/lots/00-02-socle/decisions.md` (décision 1)), stock par langue, decks + composition, versement
   d'un bundle dans le stock ; en passe 2, légalité de deck complète (les cinq règles du
   §5), discriminant de deck, archivage puis suppression logique, et les conventions de
   contrat du §7. Le contrat OpenAPI compte 22 opérations, le client TS est régénéré ;
   1358 tests backend et 21 tests vitest passent, avec un `xfail` assumé (`docs/lots/00-02-socle/decisions.md`). Les
   points laissés par la QA du Lot 1 sont traités : `proxy_quantity <= quantity` revérifié
   après fusion avec la ligne existante (422), objets ORM créés avec un `db.add` explicite.
   Deux limites relevées à la clôture ont été levées depuis : recherche insensible aux
   accents et codes de langue jamais vides (`docs/lots/00-02-socle/decisions.md`). Une UI de
   consultation (catalogue, collection, decks) peut venir avant le Lot 3, mais toute
   écriture côté front attend la couche offline.
4. **Lot 3 : Offline-first**, *livré.* `POST /sync` (23e opération du contrat, journal
   d'idempotence `sync_operation`, verrou d'écriture par lot), couche offline
   `frontend/src/offline/` (Dexie, file d'attente, moteur de rejeu, recherche repliée
   comme `fold_text`), première UI métier (collection, decks) sur routeur à hash. Détail
   complet des décisions dans `docs/lots/03-sync/decisions.md` ; brief de contrat dans `docs/lots/03-sync/brief.md`,
   documentation du paquet offline dans `frontend/src/offline/README.md`. 1488 tests
   backend (2 `xfail` assumés, `docs/lots/03-sync/decisions.md`) et 216 tests vitest passent ; 22 tests Playwright,
   dont 13 tournent contre un vrai back sur base éphémère (`frontend/tests/e2e-real/`) et
   couvrent le parcours complet (coupure, saisie, rechargement hors ligne, retour réseau,
   rejeu), l'idempotence de bout en bout (réponse perdue, 503 simulé), les refus/conflits
   et la synchronisation à deux onglets. Un défaut trouvé par la QA (l'en-tête
   `Retry-After` n'était pas exposé en CORS) a été corrigé avant la clôture du lot. Deux
   limites restent ouvertes par décision assumée, pas par oubli : la course entre un lot
   et une écriture en ligne (`docs/lots/03-sync/decisions.md`), et le `downgrade` de la migration qui supprime le
   journal (§6, `docs/lots/03-sync/decisions.md`).
5. **Lot 4 : Inventaire par impression**, *livré.* Autorisation de proxy portée par le
   deck, puis identité d'inventaire **carte × langue × extension** à travers le modèle
   (deux révisions, `6c9a178b7a1d` et `b7e41d0c9a52`), le contrat (24e opération,
   `GET /extensions` ; `card_set_id` dans les chemins, les écritures et `/sync`), l'import
   krcg (dernière version d'une carte, extension tampon, `--json`), le miroir Dexie
   (versions 3 et 4) et l'UI collection et decks. Plan dans
   `docs/lots/04-inventaire/plan.md`, décisions et limites dans `docs/lots/04-inventaire/decisions.md`. 1552 tests backend
   (2 `xfail` assumés), 228 tests vitest et 23 tests Playwright passent, dont un nouveau
   scénario contre le vrai back : deux impressions de la même carte et langue saisies hors
   ligne, placées dans un deck puis rejouées. Base de développement migrée à la tête et
   import rejoué sans doublon ni changement d'identifiant.
6. **Lot 5 : Passe design mobile**, *livré.* Refonte
   de l'UI sur le handoff « 1b » (design system Nocturne, `docs/lots/05-design-mobile/handoff/MOBILE.md`) :
   10 écrans phone-first plus les états vides, de chargement et introuvable, sans
   changement de comportement (mêmes routes, mêmes données, même sémantique offline).
   S'y ajoute l'acquisition depuis un deck (Lot 4b, back `acquired_quantity` et couche
   offline), habillée dans le même langage. Plan dans `docs/lots/05-design-mobile/plan.md`,
   décisions et limites dans `docs/lots/05-design-mobile/decisions.md`. 1597 tests backend (2 `xfail` assumés), 247 tests vitest
   et 25 tests Playwright passent (9 `chromium`, 16 `real-backend`, décompte vérifié par
   fichier, par `--list` et à l'exécution), dont un nouveau scénario contre le vrai back :
   un deck monté hors ligne avec acquisition totale puis partielle. Le contrôle
   automatisé d'installabilité passe, et la vérification à la main (panneau
   Application, SW *activated*, coupure réseau réelle, invite d'installation sur
   mobile) a été faite le 2026-10-28. Ce lot couvre l'affichage **mobile** uniquement (colonne unique) ; le
   desktop est hors de son périmètre et forme un lot séparé, **Lot 5bis** (handoff
   `docs/lots/05bis-design-bureau/handoff/DESKTOP.md`, plan `docs/lots/05bis-design-bureau/plan.md`), sans
   décaler la numérotation des lots suivants.
   Le Lot 5bis est *livré* (PR #17).
   Le **Lot 5c** est *livré* : audit fait, chaque écart tranché, les écarts portés
   implémentés et couverts chacun par un e2e à la largeur où il manquait ; 364 tests
   vitest et 47 tests Playwright passent (9 `chromium`, 21 `real-backend`, 3 `desktop`,
   14 `desktop-real-backend`). Verdicts dans `docs/lots/05-design-mobile/decisions.md`, table dans `docs/lots/05c-symetrie/plan.md`.
   Son objet, pour mémoire : il suit les deux passes et audite la
   **symétrie fonctionnelle** entre mobile et bureau écran par écran, sur les deux
   handoffs et les deux implémentations, puis rend pour chaque écart un verdict écrit —
   porté dans le mode qui le manque, hors périmètre avec justification, ou renvoyé à un
   autre lot. Il existe parce que le Lot 5bis n'a pas la charge de concevoir du mobile
   pour ce qu'il introduit en chemin (`docs/lots/05-design-mobile/decisions.md`) ; il ne construit aucune fonctionnalité
   nouvelle et ne rouvre pas les manques présents des deux côtés.
   Un lot **Chercher** (écran de recherche dans le catalogue, hors ligne complet, brief
   dans `docs/lots/07b-chercher/brief.md`) vient ensuite, et livre ses deux dispositions
   lui-même. L'ordre proposé était Lot 5bis, Lot 5c, Chercher, puis les Lots 6 à 11,
   dont la numérotation ne bouge pas. Dans les faits, le Lot 6 est passé avant Chercher
   (D0 de `docs/lots/06-comptes/plan.md`, `docs/lots/06-comptes/decisions.md`), puis le Lot 7 ; l'utilisateur a placé
   Chercher **juste après le Lot 7 et avant le Lot 8** (P9 de
   `docs/lots/07-parties/plan.md`, 2026-10-29).
7. **Lot 6 : Comptes et multi-utilisateur**, *livré* (PR #39). Le pilote sort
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
   `docs/lots/06-comptes/plan.md`, décisions et limites dans `docs/lots/06-comptes/decisions.md`. 1719 tests backend passent
   (2 `xfail` assumés, `ruff check` propre), dont les 28 de la matrice d'autorisation
   (`backend/tests/test_lot6_authorization_matrix.py`) ; 416 tests vitest sur 30
   fichiers (avec une flakiness résiduelle déjà connue au Lot 5c, `docs/lots/05c-symetrie/decisions.md`), lint et
   `tsc` propres ; 51 tests Playwright (8 `chromium`, 26 `real-backend`, 3 `desktop`,
   14 `desktop-real-backend`, contre 47 à la clôture du Lot 5c), dont trois scénarios
   de comptes contre le vrai back : session révoquée pendant une coupure, deux comptes
   successifs dans le même navigateur, déconnexion avec file non vide. Migration
   appliquée le 2026-10-02 sur `backend/vtes.db` après un essai sur copie : 28 entrées
   de stock, 1 deck, 20 lignes de composition et 58 opérations de journal rattachées au
   compte `1`, disponibilités du stock identiques avant et après, sauvegarde dans
   `backend/vtes.db.pre-lot6-20261002-201755.bak`. Compte historique réclamé par
   l'utilisateur le même jour (`manage_accounts.py claim-legacy`).
8. **Lot 7 : Parties & tournois**, *livré.* Le cas d'usage du pilote : saisir une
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
   `docs/lots/07-parties/handoff/LOT7.md`. Plan et livrables par étape (A0 à F) dans
   `docs/lots/07-parties/plan.md`, décisions et limites dans `docs/lots/07-parties/decisions.md`. 2276 tests backend
   (2 `xfail` assumés, `ruff check` propre), dont 18 pour le contrôle de révision au
   démarrage ajouté après l'étape E ; 752 tests vitest sur 49 fichiers, lint
   et `tsc` propres ; 59 tests Playwright (8 `chromium`, 30 `real-backend`, 3
   `desktop`, 18 `desktop-real-backend`), dont le scénario « au club sans réseau »
   aux deux largeurs contre le vrai back ; références CRAP vides des deux côtés.
   Migration appliquée sur `backend/vtes.db` (R10 puis R11) : journal, stock, decks et
   compte identiques à la sauvegarde, un « Moi » pour l'unique compte. Vérifié à la
   main sur téléphone le 2026-11-02 (partie saisie en mode avion puis synchronisée).
9. **Lot Chercher**, *livré, clos et vérifié sur téléphone le 2026-11-06*
   (`persist()` non relevé faute de HTTPS, `docs/lots/07b-chercher/decisions.md`). Écran de recherche dans le catalogue, hors ligne complet, en mobile et en
   bureau sur le handoff `docs/lots/07b-chercher/handoff/CHERCHER.md` : filtres de VDB, tri, fiche
   de carte, feuille d'ajout au deck, à la collection ou aux deux, champ global et `/`
   au bureau, images par impression en ligne, entrée depuis un deck. Secte dérivée du
   texte à l'import, exigence de secte et de titre lue dans `vteslibmeta.csv`, seconde
   source du catalogue ; une révision, `8ab23342a26f` (R12) : 25 tables, douze
   révisions. Contrat toujours à 49 opérations, `CardSearchItem` enrichi, réponses
   compressées ; Dexie version 6 (magasin `cardDetails`, miroir incomplet sans
   vidage). Corrigé en chemin : « Ajouter » écrasait la ligne de deck au lieu
   d'additionner. Plan, livraisons par étape (A0 à F) et mesures dans
   `docs/lots/07b-chercher/plan.md`, brief clos dans `docs/lots/07b-chercher/brief.md`,
   décisions et limites dans `docs/lots/07b-chercher/decisions.md`. 2491 tests backend (2 `xfail` assumés, `ruff check`
   propre) ; 983 tests vitest sur 61 fichiers, lint et `tsc` propres ; 73 tests
   Playwright (8 `chromium`, 39 `real-backend`, 3 `desktop`, 23
   `desktop-real-backend`) ; références CRAP vides des deux côtés ; aucun
   `data-testid` disparu. Migration et réimport appliqués le 2026-11-05 sur
   `backend/vtes.db`, données de l'utilisateur identiques ligne à ligne. Son ajout
   « à la collection » vise la collection unique d'aujourd'hui, qui deviendra
   l'inventaire principal au lot Inventaires. Le lot **Affichage des decks** vient
   ensuite, avant le Lot 8.
10. **Lot Affichage des decks**, *livré, clos le 2026-11-07.* Front seul, sur le
   handoff `docs/lots/07c-affichage-decks/handoff/DECKS.md` reçu le 2026-11-06 : composition d'un deck en
   deux tableaux à icônes (`DeckTables`), en lecture seule dans l'aperçu bureau et
   éditables dans le deckbuilder, une ligne par carte avec un détail par impression,
   `+` qui prend au stock identique et ne devine pas, `−` à 1 qui retire ; icônes de
   clan et comptes sur la liste des decks aux deux largeurs ; picker bureau repliable
   avec onglets ; légalité du deckbuilder bureau en pastille à infobulle. Aucun
   changement de route, de contrat, de `/sync`, de modèle ni de version Dexie. Plan et
   livraisons dans `docs/lots/07c-affichage-decks/plan.md`, décisions et limites dans `docs/lots/07c-affichage-decks/decisions.md`.
   1030 tests vitest sur 63 fichiers, lint et `tsc` propres ; 78 tests Playwright
   (8 `chromium`, 41 `real-backend`, 3 `desktop`, 26 `desktop-real-backend`) ;
   références CRAP vides des deux côtés ; 475 `data-testid` distincts, chaque
   disparition justifiée. Captures à 390 et 1440px validées par l'utilisateur. Le
   **Lot 8** vient ensuite.
11. **Lot 8 : Analyse**, *livré, clos et vérifié sur téléphone le 2026-11-13.*
   Sur le handoff `docs/lots/08-analyse/handoff/LOT8.md` reçu le 2026-11-08 : liste d'un deck
   figée au jeu en versions numérotées, une par deck et par tournoi, avec « Figer sur
   la liste actuelle » ; six archétypes fermés pour toute l'application ; deck adverse
   (clan principal, archétype, nom) et adversaire non nommé ; positions à la table
   jusqu'aux grandes proie et prédateur ; bilan hors ligne par deck et version, lieu,
   mois, position et adversaire, jamais de pourcentage ; liste d'une version, résultats
   d'un deck, légalité d'une version à la date du tournoi ; en mobile et en bureau.
   Une révision, `ac6cda5ad252` (R13) : 28 tables, treize révisions. Contrat à 51
   opérations sur 31 chemins, aucun type `/sync` nouveau ; Dexie version 7. Base de
   développement reconstruite à neuf (F0, données de recette). Plan et livraisons par
   étape (A0 à F) dans `docs/lots/08-analyse/plan.md`, décisions et limites dans `docs/lots/08-analyse/decisions.md`.
   2680 tests backend (2 `xfail` assumés, `ruff check` propre) ; 1163 tests vitest sur
   73 fichiers, lint et `tsc` propres ; 82 tests Playwright (8 `chromium`, 43
   `real-backend`, 3 `desktop`, 28 `desktop-real-backend`) ; références CRAP vides des
   deux côtés ; aucun `data-testid` disparu. Le **Lot 9** vient ensuite.
12. **Lot 9 : Import de decks depuis VDB**, *livré, clos et vérifié sur téléphone le
   2026-11-17.* Importer une decklist venue de VDB (`github.com/smeea/vdb`)
   et en faire un deck du compte, rattaché au modèle du Lot 4 (lignes carte × langue ×
   extension, discriminant) ; à ne pas confondre avec l'import du catalogue krcg
   (`docs/lots/00-02-socle/decisions.md` (décision 1)). Une liste (texte collé aux formats `TEXT`, `TWD`, `JOL`, `LACKEY`, fichier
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
   livraisons par étape (A0 à F) et écarts dans `docs/lots/09-import-vdb/plan.md`,
   décisions et limites dans `docs/lots/09-import-vdb/decisions.md`. 2848 tests backend (2 `xfail` assumés, `ruff check`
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
13. **Lot 11 : Playbook Ansible de déploiement**, *livré, appliqué le 2026-11-17 :
    v1.0.0 en ligne, PWA vérifiée sur téléphone en HTTPS.* `ops/gurchon_hall.yml` met gurchon-hall en ligne sur le VPS qu'il
    partage avec barrins-project (HTTPS obligatoire pour la PWA, §2), avec des rôles
    copiés de ce dépôt dans `ops/roles/` depuis le 2026-11-17 :
    PWA sur `gurchon.spigushe.com`, API sur `api-gurchon.spigushe.com`, staging en
    `-staging`, production sur la dernière release GitHub, migration et import du
    catalogue à chaque passage, sauvegarde SQLite avant chaque déploiement et chaque
    nuit. Guide dans `docs/reference/deploiement.md`, décisions et limites dans `docs/lots/11-deploiement/decisions.md`. C'est la
    **première mise en ligne** (v1) ; restaient à relever en HTTPS la copie par le
    presse-papiers et `persist()`, et à réaligner tag et release sur l'état du
    dépôt, faits tous deux le 2026-11-20 (Lot 12, v1.1.0).

**Feuille de route de la v2**, arrêtée par l'utilisateur le 2026-11-17 et
complétée le 2026-11-21 par le compte-rendu de tournoi (décisions V1 à V7, O1 et
O2 dans la section « Décisions de la v2 », plus bas, qui fait foi pour le détail).
Versions : v1.1 à la fin du Lot 12, v1.2 à la fin du Lot 13, v1.2.1 pour
l'issue #71, l'ordre des types de VDB et le lot Compte-rendu ensemble (décision du
2026-11-23, qui remplace la v1.3 prévue), v1.2.2 pour les issues #72 et #73
et la note sur un adversaire (décision du 2026-11-26), v2.0.0 avec le Lot 14, l'identité d'une entrée de collection y
changeant ; les lots suivants donnent des v2.x.

14. **Lot 12 : Consolidation (v1.1)**, *livré, v1.1.0 en production depuis le
    2026-11-20, clos le 2026-11-21.* Ce qui manque à une application en production,
    sans fonctionnalité métier nouvelle, sur le handoff `docs/lots/12-consolidation/handoff/LOT12.md`.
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
    par étape (A0 à F) et écarts dans `docs/lots/12-consolidation/plan.md`, décisions
    et limites dans `docs/lots/12-consolidation/decisions.md`. 3026 tests backend (2 `xfail` assumés, `ruff check` propre,
    99 % des lignes de `app/` couvertes) ; 1720 tests vitest sur 97 fichiers, lint
    et `tsc` (application, config Vite, tests) propres ; 98 tests Playwright (8
    `chromium`, 51 `real-backend`, 3 `desktop`, 36 `desktop-real-backend`) ;
    références CRAP vides des deux côtés ; deux `data-testid` disparus, justifiés.
    Mise en service : staging, R15 essayée sur une copie de la base servie puis
    appliquée en production, première révision à l'être ; release complète v1.1.0
    sur `ddb2cf3`, qui réaligne tag et dépôt ; sur téléphone, base IndexedDB
    montée et file rejouée sans perte ; session renouvelée relevée en base le
    2026-11-21 (`docs/lots/12-consolidation/decisions.md`, « Appliqué le 2026-11-20 »).
15. **Lot 13 : Partage (v1.2)**, *livré, v1.2.0 en production depuis le
    2026-11-22, clos le 2026-11-23.* Lien public vers une decklist, vivant ou figé, lu sans compte sur
    `#/liste/<jeton>` (première route publique sur une donnée privée) ; feuille de
    partage d'un deck et d'une version jouée, « Listes partagées » et trois purges
    dans l'écran Compte ; depuis la page publique, exports, « Réviser » sans compte,
    « Dupliquer » et « Comparer ». Export aux formats `TWD`, `JOL` et `LACKEY` de
    VDB, à côté du `TEXT` du Lot 9 ; art de l'extension dans la Collection. Une
    révision, `dda2c510a2f2` (R16) : 30 tables, seize révisions. Contrat à 62
    opérations sur 39 chemins, aucun type `/sync` nouveau, aucune version Dexie.
    Plan, livraisons par étape (A0 à F) et écarts dans
    `docs/lots/13-partage/plan.md`, décisions et limites dans `docs/lots/13-partage/decisions.md`. 3161 tests backend
    (2 `xfail` assumés, `ruff check` propre, 99 % des lignes de `app/` couvertes) ;
    1942 tests vitest sur 111 fichiers, lint et `tsc` propres ; 108 tests Playwright
    (9 `chromium`, 55 `real-backend`, 4 `desktop`, 40 `desktop-real-backend`) ;
    références CRAP vides des deux côtés ; aucun `data-testid` disparu. Indépendant
    des inventaires, il passe avant eux (V4). Mise en service : staging, avec un
    correctif de la purge d'une sélection (PR #70) ; R16 essayée sur une copie de la
    production puis appliquée ; release complète v1.2.0 sur `2b26ab1`, qui remet tag
    et versions d'accord ; sur téléphone, le bandeau du mode `prompt` a attendu la
    file, première vérification en production, et les liens publics ont été ouverts
    sans compte en HTTPS (`docs/lots/13-partage/decisions.md`, « Appliqué le 2026-11-22 »).

    **Période de retours d'usage** (V5), après le Lot 12 et avant le Lot 14 : vivre
    avec la v1.1 en production avant la première conversion de données réelles,
    recueillir les retours qu'attendent plusieurs pistes du Lot 9, tenir une
    collection réelle dans l'outil. Elle se termine sur une décision de
    l'utilisateur, pas sur une date.

    **v1.2.1 : issue #71, ordre des types, compte-rendu** (« shared decklist > card image
    on hover »), ajoutée le 2026-11-23 (V8, plus bas),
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
16. **Lot Compte-rendu de tournoi (v1.2.1)**, *livré, v1.2.1 en production depuis
    le 2026-11-26, clos le 2026-11-27.* Ouvert le 2026-11-23 et implémenté le même
    jour sur la branche `issue71-compte-rendu`, fusionnée par la PR #74 ; tag
    `v1.2.1` sur `a9573ea`. 3212 tests backend (2 `xfail` assumés, `ruff check`
    propre) ; 2015 tests vitest sur 118 fichiers, lint et `tsc` propres ; 112 tests
    Playwright (9 `chromium`, 57 `real-backend`, 4 `desktop`, 42
    `desktop-real-backend`) ; références CRAP vides des deux côtés ; aucun
    `data-testid` disparu. Mise en service : R17 essayée sur une copie de la
    production puis appliquée ; scénarios d'écriture et impression en PDF vérifiés
    sur le staging, la production n'ayant reçu que des relevés en lecture seule et
    la saisie réelle laissée en file (`docs/lots/13b-compte-rendu/decisions.md`, « Appliqué le 2026-11-26 »). Plan dans
    `docs/lots/13b-compte-rendu/plan.md`, P1 à P12 tranchées le même jour (A0), qui
    amendent V7 sur le PDF et l'adresse des versions ; handoff d'impression dans
    `docs/lots/13b-compte-rendu/handoff/COMPTE-RENDU.md`. Livré avec l'issue #71 et l'ordre des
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
    inclut, dans les options du compte-rendu. Les **commentaires** sont **reportés en v2.x**, puis en v3 ou après (V14 ; entrée 23 ci-dessous),
    avec leur extension aux listes partagées du Lot 13 ; une version verrouillera
    alors aussi les commentaires. Décisions prises par l'utilisateur le 2026-11-21
    (V7, plus bas). Une version du compte-rendu
    désigne les versions de decklist du Lot 8 qu'elle montre : après un « Figer
    sur la liste actuelle », il faut régénérer le compte-rendu pour afficher la
    nouvelle liste.

    **v1.2.2 : retours d'usage**, *livrée, en production depuis le
    2026-11-28* (issues #72 et #73 fermées à la mise en production). Ouverte
    le 2026-11-27 sur la branche `issues72-73-notes-adversaire`, fusionnée par
    la PR #78 ; tag `v1.2.2` sur `e68a3a7`. 3293 tests backend (2 `xfail`
    assumés, `ruff check` propre) ; 2040 tests vitest sur 120 fichiers, lint et
    `tsc` propres ; 112 tests Playwright (9 `chromium`, 57 `real-backend`, 4
    `desktop`, 42 `desktop-real-backend`) ; références CRAP vides des deux
    côtés ; sept `data-testid` disparus, justifiés. Mise en service : scénarios
    d'écriture sur le staging, R18 et R19 essayées sur une copie de la
    production puis appliquées, téléphone vérifié en lecture seule et par la
    saisie laissée en file (`docs/lots/13c-retours-usage/decisions.md`, « Appliqué le 2026-11-28 »). Contenu arrêté par l'utilisateur le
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
    (P1 à P6, le 2026-11-27) et étapes dans `docs/lots/13c-retours-usage/plan.md`. L'écran
    du compte-rendu est refait sur le handoff `docs/lots/13c-retours-usage/handoff/COMPTE-RENDU-ECRAN.md`
    (panneau au bureau, feuille Réglages au téléphone), et ma ligne y porte le
    nom à afficher réglé dans l'écran Compte, avec un badge « Moi ». Elle
    embarque d'abord les PR Dependabot ouvertes (#75, #76, #77), validées par
    la même passe de tests.
17. **Lot 14 : Inventaires et classeurs (v2.0.0)**, *livré, en production depuis
    le 2026-12-08* (issue #48 fermée). Branche
    `lot14-inventaires`, fusionnée par la PR #82 ; tag `v2.0.0` sur `fad8743`.
    R20 (`af86e280b054`) a converti les données de production : 7 comptes,
    189 entrées, toutes dans « Non rangé », rapprochement ligne à ligne à 0 avant
    et après le déploiement. 33 tables, vingt révisions ; contrat à 77 opérations
    sur 48 chemins, 24 types `/sync`, Dexie 10. 3470 tests backend (2 `xfail`) ;
    2300 tests vitest sur 136 fichiers ; 122 tests Playwright (9 `chromium`, 62
    `real-backend`, 4 `desktop`, 47 `desktop-real-backend`) ; 1051 `data-testid`,
    aucun disparu. Recette allégée à treize tests, en local, sur une copie de la
    production et sur le staging, retour arrière compris
    (`docs/lots/14-inventaires/recette.md`, décisions et « Appliqué le
    2026-12-08 » dans `docs/lots/14-inventaires/decisions.md`). Ferme l'issue #48. Le lot
    Inventaires, proposé le 2026-11-03 et reporté après la mise en ligne le
    2026-11-13, est **découpé** en quatre lots et une suite (V3, classeurs avant
    suggestions) ; `docs/lots/a-venir/inventaires-plan.md` reste la référence de conception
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
    *Précisé à l'ouverture, le 2026-11-29* (P1 à P9 tranchés,
    `docs/lots/14-inventaires/plan.md`) : à l'écran, des **rangements** (genres
    `binder`, `box`, `drawer`, `other`, chacun avec un pictogramme et une
    couleur choisis) et un rangement réservé « Non rangé » qui remplace le
    principal ; plus de sélecteur, la Collection s'ouvre sur « Tout », chaque
    ligne portant les symboles des rangements et des decks où sont ses
    exemplaires, avec des filtres par rangement et par type de carte ; un deck
    s'y affiche comme une zone calculée, sans rien déplacer en base ; supprimer
    un rangement verse son contenu dans « Non rangé », après double
    confirmation.

    **v2.0.1, hors lot**, *en production depuis le 2026-12-09* (tag sur
    `1ec0318`) : popup « nouvelle version » avec les notes de la release (#87),
    nom complet de l'application et « Atelier » renommé « Accueil » (#85), un
    test instable stabilisé (#84) ; au déploiement, les fragments JS des builds
    précédents restent servis (`docs/lots/hors-lot/decisions.md`).

    **v2.1.0, hors lot**, *décidée le 2026-12-09 (V12), en production depuis le
    même jour* (PR #88, tag sur `bae18e4`) : suppression groupée dans
    la Collection, sur un retour d'usage (un précon versé dans la mauvaise
    langue ne se retirait que ligne par ligne). Mode « Sélectionner » avec un
    pas « − 1/3 + à supprimer » par ligne, et « Supprimer les N lignes affichées »
    sous un filtre, une recherche ou un rangement ; hors ligne, sans type
    `/sync` nouveau (`docs/lots/hors-lot/decisions.md`).

18. **Lot Import VDB (v2.2.0)**, *décidé le 2026-12-09 (V11), décalé en v2.2
    (V12), livré, en production depuis le 2026-12-10*. Branche
    `lot-import-vdb`, fusionnée par la PR #89 ; tag `v2.2.0` sur `a71a86e`. Nommé
    et non numéroté, comme Chercher, pour que le Lot 15 garde l'issue #49. Il
    reprend la partie « import » de l'ancien Lot 15. À l'import d'un deck VDB, un
    formulaire propose, carte par carte, les exemplaires libres de la collection
    avant de mettre le reste en proxy (piste du Lot 9 « Import VDB : stock, achat
    ou carte laissée »). À « Mettre à jour depuis VDB », un formulaire montre les
    changements de la liste (cartes ajoutées, retirées, quantités modifiées) et
    laisse choisir comment servir les ajouts. « Prendre au stock » sur un deck,
    ajouté le 2026-11-23 (`docs/lots/a-venir/prendre-au-stock-plan.md`), remplace
    en une action ses proxies par les exemplaires libres ; le lot prend toute
    impression (P1, à la place de la même impression seulement) et tranche le
    libellé du détail d'une carte (P6, « Ajouter à ma collection »). Tant que le
    Lot 15 n'est pas fait, tout deck puise dans « Non rangé » ; les formulaires
    proposent aussi les exemplaires libres des autres rangements, et en choisir
    un demande leur transfert vers « Non rangé » (décidé le 2026-12-09). Ajoutés
    en cours de lot le 2026-12-10 : « Prendre au stock » pour une seule carte et
    le remplacement d'un proxy depuis le détail d'une carte (P10, point 24
    ci-dessous), puis l'écriture en deux temps, la ligne en proxy d'abord, pour
    tout ajout de cartes possédées pris au stock dans un deck qui autorise les
    proxies (P11, issu de la recette sur le staging). Plan, recette et
    décisions : `docs/lots/14c-import-vdb/`.
19. **Lot 17 : Manques et assemblage (v2.3.0, V12)**, *livré le 2026-12-12,
    recette passée sur le staging et mise en production le même jour (PR #93,
    tag `v2.3.0` sur `a362a1a`).* Branche `lot-17-manques`.
    Livré : la checklist d'assemblage d'un deck qui joue des proxies
    (`#/decks/<clé>/checklist`), une case par exemplaire, grise pour un
    exemplaire réel, colorée pour un proxy qu'un exemplaire libre pourrait
    remplacer (bulle des rangements au survol), vide pour un proxy à obtenir,
    avec « POD », légende, notes du deck et impression sur une page A4 ; l'icône
    ADV dans les tableaux de deck ; un statut de deck calculé par le serveur à
    la lecture, « Complet » (légal ce jour et sans proxy) ou « En préparation »,
    qui remplace le passage manuel (P11) ; l'autorisation de proxy retirée par le
    serveur quand une écriture de cartes rend un deck complet (P12). La liste
    des manques et ses exports, écrits puis retirés en cours de lot, ne sont pas
    livrés : les cases vides de la checklist en tiennent lieu. Plan, recette et
    décisions : `docs/lots/17-manques-assemblage/`. Le texte qui suit est celui
    d'avant le lot ; le libellé « Monté » qu'il annonce est devenu « Complet »
    pendant le lot (P11).

    Liste des manques (ce que mes decks jouent
    en proxy, moins ce qui dort dans mes inventaires), exportable pour une commande
    en impression à la demande ; checklist d'assemblage imprimable, une case par
    exemplaire, qui dit dans quel inventaire prendre chaque carte. Lectures
    dérivées, sans table prévue ; elles remplacent deux skills Claude que
    l'utilisateur emploie aujourd'hui hors de l'application. Placé avant le
    Lot 15 le 2026-12-09 (V11) : chaque deck puise alors dans « Non rangé », et la
    checklist dit dans quel rangement prendre les cartes à y transférer. Renommage des
    statuts de deck reporté ici le 2026-11-20 (décision de l'utilisateur) :
    `active` devient « Monté » (« Montés » pour l'onglet), un deck prêt à
    jouer en physique, `draft` « En préparation » ; libellés seuls,
    codes inchangés. À trancher alors : la légalité qui bloque le passage à
    `active`, le retour en brouillon de « Mettre à jour depuis VDB », et un
    deck en préparation qui réserve quand même ses exemplaires réels (règles
    gardées telles quelles en attendant).
20. **Lot 15 : Refonte de l'accueil (v2.5, V15)**, prochain lot, *redéfini le
    2026-12-14 (V17), contenu à raffiner à l'ouverture.* Aucun changement de
    données. L'accueil suit le canevas « Gurchon Hall — Refonte de l'accueil »
    (https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD, design system
    Nocturne) : accueil au bureau et au téléphone, premier lancement au bureau
    et au téléphone. Un deck reste dans « Non rangé » : ses cartes y sont
    prises, et la Collection les montre dans une zone à part, « Dans un deck »,
    qui n'est pas un rangement (aucun `inventory_id`) et porte le nom du deck à
    la place du rangement, comme depuis le Lot 14. Le lot ne ferme plus #49,
    qui revient au point 21. Le choix de l'inventaire d'un deck, son ancien
    contenu, passe au Lot 15b (V18, 2026-12-15). Plan et décisions :
    `docs/lots/15-accueil/`.
21. **Lot 15b : Suggestions de decklists et inventaire d'un deck (v2.5,
    V15)**, *contenu à raffiner (V11), nommé Lot 15b le 2026-12-14 (V17),
    augmenté du choix de l'inventaire d'un deck le 2026-12-15 (V18).* Choisir
    l'inventaire d'un deck et le changer (A5, `carry_copies`) ; picker, `+`
    des tableaux et disponibilités lus dans l'inventaire du deck. Le Lot 14 a
    posé `deck.inventory_id` ; le changement passera par `deck.update`, sans
    type `/sync` nouveau. L'import VDB et « Prendre au stock » (v2.2) liront
    alors les libres dans l'inventaire du deck et non plus dans « Non rangé ».
    Ferme aussi l'issue #49,
    « utiliser un inventaire spécifique pour builder un deck » : chercher les
    decks qu'on peut monter avec les cartes d'un inventaire. Import rejouable de la TWDA de krcg
    (`static.krcg.org/data/v5/twda.json`, 4708 decks au 2026-11-03), suggestions
    classées par cartes manquantes pour un ou plusieurs inventaires, à partir de la
    TWDA et des decks du compte, handoff de l'écran, construction d'un deck depuis
    une suggestion (P6, P8, P9, A11 du plan Inventaires). C'est la finalité donnée
    au lot Inventaires par l'utilisateur le 2026-11-03.
22. **Lot 14b : Prêts (v2.6, V15)**, *ajouté le 2026-11-29 (P2 du Lot 14), placé en
    v2.4 le 2026-12-09 (V11), puis en v2.5 (V12), puis en v2.6 (V15).* Il ne
    clôt plus la v2 : la v2 dure jusqu'à la v3.0.0 (V20). Suivre ce qu'on
    prête et ce qu'on nous prête : à qui ou de
    qui, date du prêt, détail, date de retour effective, commentaires, en
    version simple (un texte) ou détaillée (des cartes). Proposé sur le patron
    des decks du Lot 14 : un prêt sortant est une zone calculée à symbole propre
    dans la Collection, dont les exemplaires ne sont plus libres. Remplace la
    piste « Prêt de cartes à un ami » de la réserve d'idées. Plan à écrire à
    l'ouverture.
23. **Commentaires**, *v3 ou après (V14, 2026-12-10), hors de la v2 comme le centre d'aide et la synchronisation Archon (V20), numéro et place attribués à l'ouverture.*
    Reportés du lot Compte-rendu le 2026-11-21 (V7). Discuter d'un compte-rendu
    partagé, puis d'une liste partagée du Lot 13 (dernier point de l'issue #68).
    Une version du compte-rendu verrouille aussi les commentaires qui la
    précèdent. Ce sera la première interaction entre comptes de l'outil. À
    trancher à l'ouverture : qui peut commenter (comptes seulement ou visiteurs),
    modération, suppression, avis à l'auteur.
24. **Servir une ligne en proxy depuis la collection**, *ajouté le 2026-12-09
    (V13), entré dans le lot Import VDB (v2.2) le 2026-12-10 comme P10.* Dans la composition
    d'un deck, prendre des exemplaires libres de la collection pour une ligne
    qui joue des proxies, en remplacement de tout ou partie de ces proxies, sans
    supprimer la ligne pour la recréer. « Prendre au stock » (lot Import VDB)
    le fait pour tout le deck en une action ; ici, la prise se fait ligne par
    ligne. Elle reprend l'écriture en deux temps du lot Import VDB (ligne en
    proxy, puis `proxy_quantity` baissé sur la même clé), sans type `/sync`
    nouveau. Tranché dans le lot : un bouton « Prendre au stock » dans le détail
    de la carte, qui propose toutes les impressions comme le formulaire du lot,
    et des boutons d'exemplaires du stock qui remplacent un proxy au lieu
    d'ajouter une carte quand la carte en joue.
25. **Lot 16 : Import d'une collection VDB**, *reporté le 2026-12-09 (V11), sans
    date ; en v2.x s'il est rouvert (V20).* VDB n'exporte une collection que par nom de carte, sans extension
    ni langue, alors que l'outil compte le stock par impression et par langue :
    chaque entrée importée resterait à compléter à la main. Le reste tient
    toujours : un vrai export versé dans les fixtures avant toute ligne de code,
    appariement côté client comme au Lot 9 ou jumeau Python sur la même table de
    cas, export de la collection en complément. Ne dépend que du Lot 14 ; rouvert
    sur décision de l'utilisateur.
26. **Synchronisation Archon**, *conditionnelle, en v3 avec le futur support des comptes (V20), numéro attribué à l'ouverture.*
    Renvoyée le 2026-11-12 après la mise en production de la v1 ; souhait du
    2026-11-02, d'abord rangé au Lot 9. **Synchroniser un tournoi depuis Archon**
    (archon.vekn.net) : le numéro VEKN du compte se saisit dans l'Accueil ou
    ailleurs, la fiche d'un tournoi reçoit son lien Archon, et un bouton, grisé
    hors connexion, lance l'import. L'API publique d'Archon est en lecture seule et
    ne publie aucun nom, seulement des identifiants. Elle exige un client OAuth2,
    donc le rôle DEV accordé par un IC, dont la demande reste à confirmer par
    l'utilisateur (V6). Faisabilité à évaluer à l'ouverture ; l'import d'un deck
    joué réutilisera l'appariement des cartes du Lot 9. Relevé de l'API, limites
    et points à trancher dans `docs/lots/a-venir/brief-archon.md`.
27. **Lot 18 : Changer l'impression d'une ligne de deck (v2.4.0)**, *ajouté le
    2026-12-09 (V13) en v3, avancé en v2.4 le 2026-12-10 (V15), ouvert comme
    Lot 18 le 2026-12-12 ; livré le 2026-12-14, recette passée sur le staging et
    mise en production le même jour (PR #94, tag `v2.4.0` sur `d7f6ab7`).*
    Branche `lot-v24`, qui porte aussi la relecture de la refonte d'apparence
    (V16). Livré : un bouton « Impression » sur chaque ligne d'un deck, qui
    change l'impression d'une part de la ligne d'un bloc, par un type `/sync`
    nouveau, `deck_card.reprint` (R21 élargit le journal) ; les proxies
    librement, les possédés vers une impression qui a des libres, pris dans
    « Non rangé » ou dans les rangements que l'utilisateur choisit (D10) ;
    fusion avec une ligne existante ; « Remplacer des proxies » replié en une
    pilule, avec un seul « Confirmer » pour toutes les lignes (D15) ; plus
    d'« Impression » ni de « Checklist d'assemblage » sur un deck archivé (D17).
    Plan, recette et décisions : `docs/lots/18-impression-proxy/`. Le texte qui
    suit est celui d'avant le lot.

    Précédé de la relecture de la branche de refonte d'apparence (V16), qui
    touche aussi l'affichage des lignes en proxy d'un deck. Dans un deck, changer l'extension et
    la langue d'une carte jouée en proxy, sans retirer la ligne. L'idée est liée
    au point 24 : on passe la ligne sous une impression que l'on
    possède, puis ses proxies deviennent des cartes physiques. L'extension et la
    langue font partie de la clé de `deck_card` : le changement s'écrit comme
    une nouvelle ligne et le retrait de l'ancienne, dans une même transaction de
    la file.
    Précisé le 2026-12-12 par l'utilisateur, à la relecture V16 :
    - les proxies changent librement d'extension et de langue, en totalité ou en
      partie (un stepper de 1 au nombre de proxies de la ligne, comme pour la
      conversion) ; les exemplaires possédés de la ligne aussi, mais seulement
      vers une autre impression présente dans la collection ;
    - si l'impression choisie a déjà une ligne dans le deck, on fusionne en
      gardant la séparation entre possédés et proxies ;
    - le choix propose en tête les impressions présentes en collection ;
    - la checklist d'assemblage ne montre pas l'impression choisie.
    Les exemplaires possédés libérés par un changement retournent dans « Non
    rangé », comme toute carte retirée d'un deck : pas de bloc à part dans le
    détail d'une carte, le changement d'impression reste un seul contrôle.
28. **Centre d'aide et nom de domaine dédié (v3.0.0)**, *ajouté le 2026-12-15
    (V19), numéro attribué à l'ouverture.* Mis en production avec la v3.0.0 :
    un centre d'aide, des pas à pas détaillés par module, et un domaine propre
    à l'outil, `gurchon-hall.org`, avec des sous-domaines
    `account.gurchon-hall.org` (sur le modèle de l'identity de barrins-project),
    `wiki.gurchon-hall.org` et peut-être `share.gurchon-hall.org`. Première
    réflexion, écrite pour le Lot 15 avant le report :
    `docs/lots/a-venir/aide-plan.md`.

Hors feuille de route, une réserve d'idées non décidées (filtres de VDB restants,
inventaire partagé, historique des versions, statistiques de deck,
garde optimiste et verrou par compte de `/sync`, cache des images) est tenue dans
la section « Réserve d'idées », plus bas. Une piste n'entre dans la liste des lots
que par décision de l'utilisateur.

## Décisions de la v2

Proposition rédigée le 2026-11-17, le jour où la v1.0.0 est passée en
production sur `gurchon.spigushe.com` (Lot 11), puis tranchée par
l'utilisateur le même jour (sections « Décisions du 2026-11-17 » et « Points
ouverts, puis tranchés »), puis **intégrée au dépôt le même jour** (section
« Report dans le dépôt »). Seule la demande du rôle DEV sur Archon reste en
attente (V6), sans rien bloquer. Close le 2026-11-17 : la liste des lots, plus
haut, porte la feuille de route et fait foi ; cette section garde l'analyse et
les décisions qui la justifient.

Sources relues : la réserve d'idées (plus bas), `docs/lots/a-venir/inventaires-plan.md`,
`docs/lots/a-venir/brief-archon.md`, les limites connues de `docs/lots/11-deploiement/decisions.md` après la
première mise en ligne, et les deux issues ouvertes (#48 « Multiples
inventaires », #49 « utiliser un inventaire spécifique pour builder un deck »).

### Décisions du 2026-11-17

**V1. Barrin est décorrélé de ce produit.** La décision va plus loin que la
recommandation, qui gardait Barrin en second objectif. gurchon-hall n'est plus
le pilote d'un autre projet : l'outil VtES devient son seul objectif, et le
critère d'arbitrage du §1 (« privilégier ce qui rend le transfert vers Barrin
plus fiable ») disparaît. Les conséquences sont listées plus bas.

**V2. Le Lot 10 est retiré totalement**, de la v2 comme de la feuille de route.
Le mode `prompt` du service worker, qui y était rangé, passe au Lot 12 pour
une raison propre à gurchon.

**V3. Inventaires est découpé en autant de lots que nécessaire, les classeurs
avant les suggestions.** Les suggestions de decklists (TWDA) pourront venir en
fin de v2 ou en v3. Découpage proposé ci-dessous, en quatre lots plus les
suggestions.

**V4. Partage avant Inventaires.** Accepté.

**V5. Une période de retours d'usage** après le Lot 12, avant d'ouvrir les
inventaires. Acceptée.

**V6. Le rôle DEV sur Archon** : à confirmer plus tard. Le lot Archon reste
conditionnel et sans numéro.

### Décision du 2026-11-21

**V7. Le compte-rendu de tournoi (issue #68) entre dans la v2, juste après le
Lot 13.** Il devient le lot Compte-rendu de tournoi (v1.3). D'abord prise en
entier, l'issue a été précisée le même jour par cinq réponses de l'utilisateur :

1. Hors ligne et versionné. La page du compte-rendu marche hors ligne.
   Chaque changement donne une nouvelle version. Tout visiteur du lien peut lire
   les versions antérieures (`…/compte-rendu?v=1`) si le propriétaire l'autorise
   dans les paramètres du compte-rendu. *Amendé le 2026-11-23 (V9)* : aucune
   adresse ne porte `?v=<n>`, la version se choisit dans la page.
2. **PDF côté serveur**, pour une mise en page propre, à demander à Claude
   Design. *Remplacé le 2026-11-23 (V9)* : le PDF est l'impression de la page
   de l'application, sur une feuille de styles d'impression dédiée.
3. Noms et decks publics. Les noms des adversaires et les decks joués
   figurent dans un compte-rendu partagé.
4. **Commentaires reportés en v2.x**, avec leur extension aux listes partagées
   du Lot 13.
5. **Une version verrouille** les notes saisies, et plus tard les commentaires.
   Le lien de partage est toujours vivant et montre la dernière version.

Cinq précisions ont suivi, le même jour :

6. **La coupure d'une version est une action manuelle**, « Mettre à jour le
   compte-rendu », qui intègre les changements de notes. Ce n'est pas un
   enregistrement automatique (précise le point 1).
7. **Un changement est une différence dans n'importe quel élément nécessaire à
   la génération** du compte-rendu : notes du tournoi et des parties, parties,
   classement, listes jouées. Sans différence, la mise à jour ne coupe pas de
   version.
8. **Tout peut être modifié lors de la régénération** : rien du texte d'une
   version n'est figé pour les suivantes.
9. **La bibliothèque PDF côté serveur** se choisit pendant le lot. *Sans
   objet depuis le 2026-11-23 (V9).*
10. Il faut régénérer le compte-rendu pour afficher une nouvelle liste.
    Une version du compte-rendu désigne les versions de decklist du Lot 8
    qu'elle montre, et celles-ci ne se modifient jamais. Un « Figer sur la
    liste actuelle » fait après coup sur le tournoi crée une version de liste
    nouvelle, que le compte-rendu ne montre qu'après « Mettre à jour le
    compte-rendu ». Une version déjà publiée garde la liste qu'elle montrait.

Il passe avant les inventaires pour la même raison que le partage (V4) : il
n'en dépend pas, et il reprend le lien public du Lot 13 tant que celui-ci est
frais. Il ne convertit aucune donnée existante, si bien qu'il peut se faire
pendant la période de retours d'usage (V5). Il est nommé et non numéroté, comme
Chercher, pour que les Lots 14 à 17 et les issues #48 et #49 gardent leur
numéro.

### Décision du 2026-11-23

**V8. L'issue #71 sort en version corrective v1.2.1, et le lot Compte-rendu
s'ouvre.** L'issue (« shared decklist > card image on hover », ouverte le
2026-11-23, sans description) demande l'image de la carte au survol sur la
page publique d'une liste partagée. C'est une correction du front seul, le
contrat rendant déjà `image_url` : elle passe en v1.2.1, avant la v1.3, sans
attendre le lot Compte-rendu ni en dépendre. Le lot Compte-rendu est ouvert
le même jour, plan dans `docs/lots/13b-compte-rendu/plan.md`.

**V9. A0 du lot Compte-rendu amende V7**, le même jour (P1 à P12 du plan).
Le PDF n'est plus rendu par le serveur : c'est l'impression de la page de
l'application, sur une feuille de styles d'impression dédiée, dont Claude
Design fait la mise en page pour le papier blanc (remplace les points 2 et 9).
Aucune adresse ne porte plus `?v=<n>` : une version antérieure, quand le
propriétaire l'autorise, se choisit dans la page (amende le point 1). Le
compte-rendu est généré dans une trame type de l'application et se modifie
par les notes ; les notes sur les adversaires ne sont publiques que si
l'utilisateur les inclut dans les options du compte-rendu (précise le
point 3).

**V10. La v1.2.1 reprend toute la branche `issue71-compte-rendu`**, le même
jour : l'issue #71, l'ordre des types de bibliothèque repris de VDB et le lot
Compte-rendu sortent ensemble en v1.2.1. La v1.3 prévue par V7 disparaît ; V8,
qui faisait de #71 une corrective à part, est remplacée sur ce point.

### Décision du 2026-12-09

**V11. La suite de la v2 est réordonnée**, au lendemain de la v2.0.0 :

1. **v2.1 : lot Import VDB.** Un formulaire pour prendre des cartes de la
   collection au moment de l'import d'un deck, un formulaire des changements à la
   mise à jour d'une decklist depuis VDB, et « Prendre au stock ». C'est la
   partie « import » du Lot 15, qui en sort.
2. **v2.2 : Lot 17**, manques et assemblage, avec le renommage des statuts de
   deck.
3. **v2.3 : issue #49 (Lot 15, decks par inventaire) et suggestions de
   decklists**, à raffiner.
4. **v2.4 : Lot 14b**, prêts, prévu en v2.1 depuis le 2026-11-29. La v2.4
   pourrait être la dernière version de la v2, sauf si d'autres livraisons liées
   à l'amélioration de la collection s'ajoutent.

Le **Lot 16** est reporté sans date : VDB n'exporte une collection que par nom
de carte, sans extension ni langue.

Précisé le même jour : les formulaires du lot Import VDB proposent aussi les
exemplaires libres des autres rangements que « Non rangé », et en choisir un
demande leur transfert vers « Non rangé ».

Le lot Import VDB est nommé et non numéroté, comme Chercher (V7), pour que le
Lot 15 garde l'issue #49 et les renvois qui l'annoncent (`docs/reference/sync.md`,
`docs/reference/contrat-api.md`). Le Lot 17 passe avant le Lot 15 : tant que
celui-ci n'est pas fait, chaque deck puise dans « Non rangé ».

**V12. La v2.1.0 est la suppression groupée dans la Collection**, le même jour,
sur un retour d'usage : un précon versé dans la mauvaise langue ne se retirait
que ligne par ligne. Livrée hors lot, elle prend la v2.1 et repousse d'une
version mineure tout ce que V11 avait placé :

1. **v2.1 : suppression groupée** (mode « Sélectionner », retrait partiel par
   ligne, « Supprimer les N lignes affichées » sous un filtre) ;
2. **v2.2 : lot Import VDB** ;
3. **v2.3 : Lot 17**, manques et assemblage, avec le renommage des statuts ;
4. **v2.4 : Lot 15 (#49) et suggestions de decklists** ;
5. **v2.5 : Lot 14b**, prêts, qui pourrait clore la v2.

L'ordre et le contenu des lots ne changent pas.

**V13. Deux idées sur les lignes en proxy d'un deck**, ajoutées le même jour par
l'utilisateur :

- en **v2**, prendre des cartes de la collection pour une ligne en proxy, en
  remplacement de ses proxies, sans supprimer la ligne (point 24 de la liste des
  lots, place attribuée à l'ouverture ; entré dans le lot Import VDB comme P10
  le 2026-12-10) ;
- en **v3** (avancé en v2.4 par V15), changer l'extension et la langue d'une carte jouée en proxy dans
  un deck (point 27), idée liée à la précédente : la ligne passe sous
  l'impression possédée, puis ses proxies deviennent des cartes physiques.

### Décision du 2026-12-10

**V14. Les commentaires passent en v3 ou après**, sur décision de l'utilisateur.
Ils étaient en v2.x depuis V7 ; leur contenu ne change pas (point 23 de la
liste des lots). L'issue #68, d'où ils viennent, est déjà fermée sur GitHub.

**V15. Le changement d'extension et de langue d'une ligne en proxy passe en
v2.4**, le même jour, sur décision de l'utilisateur (point 27, en v3 depuis V13).
Il prend la v2.4 et repousse d'une mineure ce qui y était placé :

1. **v2.2 : lot Import VDB**, P10 compris ;
2. **v2.3 : Lot 17**, manques et assemblage ;
3. **v2.4 : changer l'extension et la langue d'une ligne en proxy** ;
4. **v2.5 : Lot 15 (#49) et suggestions de decklists** ;
5. **v2.6 : Lot 14b**, prêts, qui pourrait clore la v2.

**V16. Relecture de la branche de refonte d'apparence entre la v2.3 et la
v2.4**, le même jour, sur décision de l'utilisateur. La branche refond
l'apparence de l'application, y compris l'affichage des lignes en proxy d'un
deck : la relire avant de travailler de nouveau sur les proxies (v2.4) évite de
refaire deux fois le même écran. Le numéro de version de ce qu'elle livrera se
fixe à la relecture. *Faite sur la branche `lot-v24` et livrée avec le Lot 18
dans la v2.4.0, le 2026-12-14.*

### Décision du 2026-12-15

**V18. Le choix de l'inventaire d'un deck revient, dans le Lot 15b**, sur
décision de l'utilisateur, à l'ouverture du Lot 15. Il revient sur le point 1
de V17, qui ne reprenait pas ce choix : choisir l'inventaire d'un deck et le
changer (A5, `carry_copies`), avec le picker, le `+` des tableaux et les
disponibilités lus dans cet inventaire. Il rejoint le Lot 15b, qui demande déjà
beaucoup de développement côté serveur, et non le Lot 15, qui reste une
refonte de l'accueil sans changement de données. Jusqu'au Lot 15b, tout deck
puise dans « Non rangé », comme depuis le Lot 14.

**V19. Une aide dans l'outil, reportée à la v3.0.0 avec un domaine dédié**, le
même jour, sur décision de l'utilisateur. Pendant la préparation de la mise en
route du Lot 15, une aide par pas à pas a été étudiée pour ce lot
(`docs/lots/a-venir/aide-plan.md`). Elle n'y entre pas : elle sortira avec la
v3.0.0, sous forme d'un centre d'aide avec des pas à pas détaillés, en même
temps que le passage à un nom de domaine propre, `gurchon-hall.org`. Les
sous-domaines envisagés : `account.gurchon-hall.org`, sur le modèle de
l'identity de barrins-project ; `wiki.gurchon-hall.org` pour l'aide ; peut-être
`share.gurchon-hall.org`. L'outil est servi aujourd'hui sous `spigushe.com`
(`docs/reference/deploiement.md`). Le contenu de la v3 se cadre à son
ouverture (point 28).

**V20. Tout projet en cours se fait en v2.x, sauf les commentaires et la
synchronisation Archon**, le même jour, sur décision de l'utilisateur. La
v3.0.0 porte le centre d'aide et le domaine dédié (V19) ; les commentaires
restent en v3 ou après (V14). La synchronisation Archon passe en v3 elle
aussi : elle lie un compte de l'outil à un numéro VEKN et passe par un client
OAuth2, ce qui la rattache au futur support des comptes
(`account.gurchon-hall.org`). Tout le reste se livre en v2.x : le Lot 15 et le
Lot 15b (v2.5), le Lot 14b (v2.6), qui ne clôt donc plus la v2, et le Lot 16
s'il est rouvert. La v2 dure jusqu'à la v3.0.0.

### Décision du 2026-12-14

**V17. Le Lot 15 devient la refonte de l'accueil, et l'issue #49 revient aux
suggestions de decklists**, sur décision de l'utilisateur, le jour de la mise
en production de la v2.4.0. Le « Lot 15 : decks par inventaire » (choisir et
changer l'inventaire d'un deck, A5, `carry_copies`) venait d'une mauvaise
lecture de l'issue, « utiliser un inventaire spécifique pour builder un
deck » : l'utilisateur veut que l'outil dise quels decks il peut monter avec
les cartes d'un inventaire, ce que décrivaient déjà le plan Inventaires
(« l'idée de prendre un inventaire ou un binder serait de permettre à l'outil
de suggérer des decklists viables ») et le point 21. Donc :

1. le Lot 15 (point 20) reste le prochain lot, en v2.5, sans changement de
   données. Il ne choisit pas l'inventaire d'un deck : un deck fait partie de
   « Non rangé », ses cartes y sont prises, et la Collection les montre dans
   une zone à part, « Dans un deck », qui n'est pas un rangement (aucun
   `inventory_id`) et porte le nom du deck à la place du rangement. C'est le
   cas depuis le Lot 14, sans évolution. `deck.inventory_id` reste en base,
   toujours « Non rangé », fixé par le serveur. Le lot intègre la refonte de
   l'accueil du canevas « Gurchon Hall — Refonte de l'accueil »
   (https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD) ;
2. les suggestions de decklists (point 21) deviennent le **Lot 15b**, en
   v2.5, et ferment #49 ;
3. les documents clos qui annoncent l'ancien contenu du Lot 15 (« jusqu'au
   Lot 15 », `DeckUpdate.inventory`) restent tels quels ; les références de
   `docs/reference/` sont corrigées.

### Ce que V1 change

Le §1 de CLAUDE.md est à réécrire : un seul objectif, suivre sa pratique de
VtES (collection, decks, parties, tournois), avec l'offline-first comme
exigence de l'outil (saisir au club sans réseau) et non plus comme objet
d'expérience. Le §3 (« ce qui doit être dérisqué ») devient un acquis de la
v1, à garder comme critères de non-régression : coquille en cache, saisie hors
ligne, synchronisation, installabilité.

Ailleurs dans le dépôt, Barrin apparaît comme destinataire d'un portage :

- `frontend/src/offline/README.md` et la séparation `core/` / `react/` /
  `vtes/` de la couche offline, « packagée pour Barrin ». Proposition : garder
  la séparation, qui reste une bonne organisation du code, sans plus la
  défendre au prix d'un détour. Une évolution n'a plus à se demander si
  `core/` reste générique ;
- la description de l'agent `devops-deploiement` et la skill
  `ci-cd-deploiement` (« préparation du portage vers barrins-project »),
  l'agent `pwa-offline` (« cœur du pilote réutilisable ») ;
- la section « Socle hors ligne (valeur pour Barrin) » de
  la réserve d'idées, dont les pistes restent mais se jugent désormais
  sur ce qu'elles apportent à gurchon ;
- les nombreuses mentions historiques des `decisions.md` de `docs/lots/` (« choix de pilote, à ne pas
  reproduire sur Barrin », « patron proposé à Barrin »), qui décrivent le
  passé et peuvent rester telles quelles.

Reste un lien qui n'est pas du produit mais de l'infrastructure : le
déploiement (point ouvert O1).

### Ce que la relecture avait fait ressortir

#### Des pistes promises « avant le Lot 11 » ne sont pas faites

Quatre lignes de la réserve d'idées (section « Comptes et mise en
service ») étaient rangées avant la mise en ligne : changement de mot de passe
dans l'application, liste des sessions et révocation par l'utilisateur, export
complet du compte, observabilité minimale. Aucune n'a été livrée, et
l'inscription est ouverte en production. Concrètement, quelqu'un qui perd son
téléphone ne peut aujourd'hui fermer sa session que si l'administrateur lance
`manage_accounts.py revoke-sessions` sur le VPS.

S'y ajoutent les limites relevées après la mise en ligne (`docs/lots/11-deploiement/decisions.md`, « Limites
connues après la première mise en ligne ») : la release v1.0.0 ne reflète pas
l'état du dépôt (coupée avant la correction du domaine), la copie par le
presse-papiers et la réponse de `persist()` restent à relever en HTTPS, et les
sauvegardes ne vivent que quatorze jours, sur le VPS seulement.

#### Trois pistes changent de statut avec la mise en ligne

Le **lien public vers une decklist** attendait HTTPS et une application
joignable depuis Internet. C'est fait : la piste devient réalisable.

Le **mode `prompt` du service worker** était rangé au Lot 10, « si Barrin en a
besoin ». C'est gurchon qui en a besoin maintenant. Les inventaires apporteront
la première montée de version Dexie et le premier changement de forme des
opérations `/sync` en production, avec peut-être des files en attente sur des
téléphones. En `autoUpdate`, la nouvelle version s'installe quand elle veut ;
en `prompt`, l'utilisateur la prend quand sa file est vide, et on peut le lui
dire.

Le **verrou `/sync` par compte** était daté « si la migration Postgres a lieu
(Lot 11 ou après) ». Le Lot 11 est resté sur SQLite : la piste reste en
réserve, sans date.

#### Le lot Inventaires était trop gros pour un seul lot

Son plan compte treize étapes (A0 à F), deux révisions de base, l'import de la
TWDA (environ 30 Mo, 4708 decks au 2026-11-03), un écran neuf qui demande un
handoff, et la conversion de la collection réelle, qui portera désormais sur
des données de production.

#### Deux besoins sont déjà couverts hors de l'application

L'utilisateur se sert aujourd'hui de deux skills Claude, l'une pour produire
une checklist d'assemblage d'un deck en PDF, l'autre pour lire une checklist
cochée et en tirer la liste des cartes manquantes à commander en impression à
la demande. Ce sont les pistes « liste des manques » et « checklist
d'assemblage » de la réserve d'idées. Elles ne dépendent pas des
suggestions, seulement des inventaires : elles restent dans la v2.

### Feuille de route proposée

La numérotation continue à partir du Lot 11 ; le numéro 10 n'est pas
réattribué.

#### Lot 12 : consolidation (v1.1)

Ce qui manque à une application en production, sans fonctionnalité métier
nouvelle.

- Mise en service : réaligner tag et release (v1.0.1), relever en HTTPS la
  copie par le presse-papiers (Lot 9) et `persist()` (lot Chercher), recopier
  les sauvegardes hors du VPS, documenter `--tags backend` / `--tags frontend`
  à la place de `--tags deploy` dans `docs/reference/deploiement.md`.
- Comptes : changement de mot de passe dans l'application (avec révocation des
  autres sessions, comme `set-password`), liste de ses sessions et révocation
  d'une session, export complet du compte en JSON lisible.
- Observabilité minimale : journaux structurés côté API, compte des refus
  `/sync` par motif.
- Service worker en mode `prompt`, avec un bandeau « nouvelle version » qui
  attend une file vide, ou le dit.
- Dettes : tris sur `fold_text` (cartes, collection et decks côté API, listes
  du miroir dans `reads.ts`), état « catalogue en cours de chargement » à la
  place des « 0 / 0 » de la première connexion, légende des raccourcis `?`
  (reliquat du Lot 5bis), attribution de la flakiness vitest si elle revient.

Les sessions et le mot de passe touchent le contrat (deux ou trois routes).
`auth_session` ne garde que la date de création et celle d'expiration : une
liste des sessions qui montre l'appareil ou la dernière utilisation demande
des colonnes de plus, donc une révision, à décider à l'ouverture.

#### Lot 13 : partage

- **Lien public vers une decklist**, vivant ou figé, sur la conception déjà
  écrite dans la réserve d'idées (cinq points à trancher, dont le
  rapport entre le lien figé et les versions du Lot 8). Première route publique
  sur une donnée privée : jeton opaque, même 404 pour tout jeton invalide,
  limitation de débit.
- **Export aux autres formats de VDB** : `TWD`, `JOL`, `LACKEY`, à côté du
  `TEXT` livré au Lot 9.
- **Art de l'extension dans la Collection**, front seul : brancher
  `ChosenCardImage` sur l'aperçu bureau, la feuille d'entrée et une image à
  toucher au mobile.

#### Période de retours d'usage (V5)

Après le Lot 12 et, si elle tombe ainsi, pendant le Lot 13. Son but : vivre
avec la v1.1 en production avant la première conversion de données réelles,
recueillir les premiers retours qu'attendent plusieurs pistes du Lot 9 (import
VDB qui prend au stock, lier un deck après coup), et tenir une collection
réelle dans l'outil avant de concevoir les classeurs. Elle se termine sur une
décision de l'utilisateur, pas sur une date. Les retours sont consignés dans
la réserve d'idées ou dans des issues.

#### Lot Compte-rendu de tournoi (v1.3)

Ajouté le 2026-11-21 (V7). Il répond à #68, sauf les commentaires, et part de
ce que l'outil sait déjà d'un tournoi :

- ses notes et celles de ses parties (`tournament.notes`, `game.notes`,
  `participation.notes`, depuis le Lot 7) ;
- mes rondes, ma finale et mon classement ;
- la liste jouée de chaque deck : une seule, ou plusieurs en multi-deck
  (versions du Lot 8, `tournament_deck_version`).

Le lot livre :

- **un compte-rendu au format texte** sur le tournoi, qui s'ouvre, se génère
  et se modifie hors ligne (`#/tournois/<clé>/compte-rendu`, en français comme
  les autres routes, là où l'issue écrit `/report`) ;
- **des versions**, coupées par une action manuelle, « Mettre à jour le
  compte-rendu » (point 6). Elle intègre tout ce qui a changé depuis la
  version précédente parmi les éléments de la génération (point 7), et peut
  modifier tout le texte (point 8). Chaque version verrouille ce qu'elle
  contient, notes saisies comprises ;
- **un lien public toujours vivant**, sur le patron des listes du Lot 13
  (jeton opaque, même 404 pour tout jeton invalide, limitation de débit, page
  hors `AuthGate`), mais sans lien figé. Il montre la dernière version ;
- **les versions antérieures**, lisibles par tout visiteur si le
  propriétaire l'autorise dans les paramètres du compte-rendu, choisies dans
  la page et jamais par l'adresse (V9) ;
- **un PDF obtenu en imprimant la page**, sur une feuille de styles
  d'impression mise en page par un handoff de Claude Design pour le papier
  blanc (V9). Il marche donc aussi hors ligne.

Les noms des adversaires et les decks joués sont publics dans un compte-rendu
partagé : l'outil publie pour la première fois des noms tirés du carnet.

Une version du compte-rendu désigne les versions de decklist du Lot 8 qu'elle
montre ; une nouvelle liste n'apparaît qu'à la régénération (point 10). Le
back ne gagne aucune dépendance de rendu (V9).

Les versions et les paramètres de partage demandent des tables neuves, donc une
révision, mais ne convertissent aucune donnée.

#### Commentaires (v3 ou après, V14)

Reportés du lot Compte-rendu le 2026-11-21 (V7, point 4). Ils ferment #68 :

- discuter d'un compte-rendu partagé, puis d'une liste partagée du Lot 13 ;
- une version du compte-rendu verrouille les commentaires qui la précèdent.

Ce sera la première interaction entre comptes de l'outil. À trancher à
l'ouverture : qui peut commenter (comptes seulement ou visiteurs), modération,
suppression, avis à l'auteur. Numéro et place attribués à l'ouverture.

#### Lot 14 : inventaires et classeurs

Le socle, qui ferme #48. Repris des étapes A1, B1, C1 et D1 du plan existant :

- la ressource inventaire, privée au compte, avec un inventaire principal
  toujours présent (sur le patron du « Moi » du Lot 7), et un genre
  (`collection`, `binder`, `box`, `other` ; P1, P2) ;
- l'inventaire dans la clé de `card_copy` (A2), et `deck.inventory_id` posé
  par la même révision, fixé à l'inventaire principal pour tous les decks : la
  comptabilité du stock se lit déjà par inventaire (A4), mais aucun deck ne
  change encore d'inventaire ;
- la Collection avec son sélecteur d'inventaire et sa vue « Tout » (P4),
  masqué tant qu'un compte n'a qu'un inventaire ;
- la gestion des inventaires (créer, renommer, supprimer) et le **transfert**
  d'exemplaires d'un inventaire à l'autre, hors ligne (A6) ;
- la migration de données de production : essai sur une copie de la base
  servie, sauvegarde datée, comparaison par `scripts/compare_db.py`, références
  d'inventaire facultatives dans `/sync` pour les files en attente (A8, A9).

Le transfert couvre déjà l'usage d'un classeur pour un deck : on déplace dans
la collection principale les cartes qu'on veut jouer.

#### Lot 15 : refonte de l'accueil (ancien « decks par inventaire »)

*Redéfini le 2026-12-14 (V17)* : le Lot 15 intègre la refonte de l'accueil du
canevas « Gurchon Hall — Refonte de l'accueil »
(https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD), sans changement de
données ; un deck reste dans « Non rangé », montré dans la zone « Dans un
deck » de la Collection. Le contenu qui suit venait d'une mauvaise lecture de
#49, que ferment les suggestions de decklists (Lot 15b). *Le 2026-12-15
(V18)*, le choix de l'inventaire d'un deck et ce qui en dépend (les deux
premiers points ci-dessous) passent au Lot 15b.

Ce qui ferme #49. Repris de A3, A5 et D2 :

- choisir l'inventaire d'un deck à sa création, et le changer ensuite, refusé
  puis accepté avec `carry_copies` (A5) ;
- le picker, le `+` des tableaux (`plusDecision`) et les disponibilités
  (`useDeckStockAvailability`) lus dans l'inventaire du deck ;
- la piste du Lot 9 « Import VDB : stock, achat ou carte laissée » : l'import
  d'un deck prend d'abord les exemplaires libres de l'inventaire choisi au lieu
  de tout mettre en proxy. À confirmer par les retours d'usage (V5).

Sans nouvelle révision si le Lot 14 a bien posé `deck.inventory_id` ; le
changement d'inventaire demande en revanche un type d'opération `/sync`.

*Découpé le 2026-12-09 (V11)* : la piste de l'import VDB et « Prendre au
stock » forment le lot Import VDB (v2.1) ; le reste du Lot 15, qui ferme #49,
passe en v2.3 avec les suggestions. Le Lot 14 a posé `deck.inventory_id`, et le
changement d'inventaire passera par `deck.update`, sans type `/sync` nouveau.

*Décalé le 2026-12-09 (V12)* : lot Import VDB en v2.2, reste du Lot 15 en v2.4.
*Décalé en v2.5 le 2026-12-10 (V15).*

#### Lot 16 : import d'une collection VDB

L'étape B3 du plan, moins la TWDA (A10, P7). Un lot à part parce qu'il est
bloqué par une donnée que seul l'utilisateur peut fournir : un vrai export de
collection tiré de VDB, à verser tel quel dans les fixtures avant toute ligne
de code. Les deux relevés du 2026-11-03 ne disent pas la même chose (CSV à
identifiant VEKN, ou Excel par nom). Il faudra aussi choisir où vit
l'appariement : côté client, comme au Lot 9, ou dans un jumeau Python sur la
même table de cas. L'export de la collection (vers VDB, ou en sauvegarde)
peut l'accompagner.

Il peut passer avant le Lot 15 si le fichier est disponible plus tôt : il ne
dépend que du Lot 14.

*Reporté le 2026-12-09 (V11)* : VDB n'exporte une collection que par nom de
carte, sans extension ni langue.

#### Lot 17 : manques et assemblage

Les deux besoins que les skills couvrent aujourd'hui, ramenés dans l'outil :

- la **liste des manques** : ce que mes decks jouent en proxy, moins ce qui
  dort dans mes inventaires, avec un export texte pour une commande en
  impression à la demande ;
- la **checklist d'assemblage** imprimable, une case par exemplaire, qui dit
  dans quel inventaire prendre chaque carte, rendue par la feuille de style
  d'impression du navigateur.

Lectures dérivées, sans table nouvelle prévue. Dépend du Lot 15 pour savoir
dans quel inventaire puise chaque deck.

*Amendé le 2026-12-09 (V11)* : v2.2, avant le Lot 15 ; chaque deck puise alors
dans « Non rangé ». *Décalé en v2.3 le même jour (V12).* *Livré le 2026-12-12
(v2.3.0)* : la checklist seule, sans la liste des manques ni la mention du
rangement à côté des cases (une bulle le dit au survol des cases colorées), avec
le statut de deck calculé (`docs/lots/17-manques-assemblage/decisions.md`).

#### Lot 15b : suggestions de decklists

L'étape B3 pour la TWDA, puis B4, D0 et D3 du plan existant : import rejouable
de la TWDA de krcg, suggestions classées par cartes manquantes (P8, P9, A11),
handoff de l'écran (P6), construction d'un deck depuis une suggestion. Le plan
Inventaires reste la référence pour sa
conception ; le Lot 17 lui aura préparé la lecture « ce qui manque à un deck
pour cet inventaire ».

*Amendé le 2026-12-09 (V11)* : v2.3, avec le Lot 15 (#49), contenu à raffiner.
*Décalé en v2.4 le même jour (V12), puis en v2.5 le 2026-12-10 (V15).* *Le
2026-12-14 (V17)* : nommé Lot 15b, c'est lui qui ferme #49, le Lot 15 devenant
la refonte de l'accueil. *Le 2026-12-15 (V18)* : il reprend aussi le choix de
l'inventaire d'un deck et son changement (A5, `carry_copies`), avec le picker,
le `+` des tableaux et les disponibilités lus dans cet inventaire (voir « Lot
15 : refonte de l'accueil » ci-dessus).

#### Lot Archon (conditionnel)

Sur `docs/lots/a-venir/brief-archon.md`, inchangé. Bloqué par le rôle DEV sur Archon,
accordé par un IC, dont la demande est à confirmer plus tard (V6). Numéro
attribué à l'ouverture, à la place que l'utilisateur choisira à ce moment-là.

#### Résumé

| Lot | Contenu | Dépend de | Ferme |
| --- | --- | --- | --- |
| 12 | consolidation v1.1 : comptes, observabilité, `prompt`, §1 réécrit, dettes | rien | |
| 13 | partage : lien public, exports, art de l'extension | rien | |
| | retours d'usage | Lot 12 | |
| v1.2.1 | image de la carte au survol sur la page d'une liste partagée | Lot 13 | #71 |
| Compte-rendu | compte-rendu de tournoi v1.2.1 : trame hors ligne, versions, lien vivant, PDF par l'impression | Lot 13 | #68 en partie |
| 14 | inventaires et classeurs, transfert, migration de production | Lot 12, retours | #48 |
| v2.1.0 | suppression groupée dans la Collection, hors lot (V12) | Lot 14 | |
| Import VDB | v2.2 : prise au stock à l'import, changements à la mise à jour, « Prendre au stock » ; proxy d'abord pour tout ajout pris au stock (V11, V12, P11 du lot) | Lot 14 | |
| 17 | v2.3 : checklist d'assemblage, statut de deck calculé (« Complet », « En préparation »), autorisation de proxy retirée au passage à « Complet » (V12, P11 et P12 du lot) ; liste des manques abandonnée en cours de lot | Lot Import VDB | |
| 15 | v2.5 : refonte de l'accueil, sans changement de données ; un deck reste dans « Non rangé » (V11, V12, V15, V17) | Lot 14 | |
| 15b | v2.5 : suggestions de decklists (TWDA), choix et changement de l'inventaire d'un deck (V11, V12, V15, V17, V18) | Lot 17 | #49 |
| 14b | v2.6 : prêts, ajouté le 2026-11-29 (V11, V12, V15, V20) | Lot 14 | |
| … | v3+ : commentaires sur un compte-rendu, puis sur une liste partagée (V14, V20) | lot Compte-rendu | suite de #68, fermée |
| … | v3.0.0 : centre d'aide, pas à pas détaillés, domaine `gurchon-hall.org` et sous-domaines (V19) | rien | |
| Import VDB | v2.2 : servir une ligne en proxy depuis la collection, sans la supprimer (V13, P10 du lot) | Lot 14 | |
| … | entre v2.3 et v2.4 : relecture de la branche de refonte d'apparence (V16), livrée avec le Lot 18 | Lot 17 | |
| 18 | v2.4 : changer l'impression d'une ligne de deck, proxies et possédés, d'un bloc (`deck_card.reprint`, R21) ; « Remplacer des proxies » replié (V13, V15, D15 du lot) | relecture de la refonte d'apparence (V16) | |
| 16 | import d'une collection VDB, reporté (V11) ; v2.x s'il est rouvert (V20) | Lot 14, un export avec extension et langue | |
| … | Archon, en v3 (V20) | rôle DEV (V6), support des comptes de la v3 (V19) | conditionnel |

### Points ouverts, puis tranchés

**O1. Le déploiement dépendait de barrins-project.** Le playbook
`ops/gurchon_hall.yml` prenait dans `../../barrins-project/ops/my-server` les
rôles, l'inventaire, le fichier de mot de passe du coffre et le jeton GitHub
(`docs/lots/11-deploiement/decisions.md`). Le produit étant décorrélé (V1), une modification des rôles de
Barrin pouvait casser un déploiement de gurchon sans que rien n'ait changé
dans ce dépôt.

*Tranché le 2026-11-17 : réintégrer les fichiers nécessaires, fait le même
jour, sans attendre le Lot 12.* Copiés tels quels dans `ops/` depuis le commit
`3c5b48cd` de barrins-project : les cinq rôles utilisés (`github_token`,
`register_ssl`, `fastapi_backend`, `backend_website`, `react_frontend`) et
l'inventaire (`hosts.ini`). Ajoutés : `requirements.yml` (la collection
`community.general`, appelée par `react_frontend`) et le modèle
`secrets/github/token.txt.example`, le jeton lui-même restant hors de git
(`.gitignore`). Le coffre n'est pas repris : aucun des rôles ne lit de
variable chiffrée. `ops/ansible.cfg` ne vise plus que ce dossier ; la syntaxe
du playbook et la configuration effective ont été vérifiées dans WSL
(`--syntax-check`, `ansible-config dump`), puis par un premier passage complet
sur le staging le même jour, sans échec (certificats émis, API et PWA servies,
catalogue importé, `/health` et `/cartes` à 200). La production a suivi le
même jour, elle aussi sans échec : sauvegarde de la base avant le
déploiement, migration, catalogue réimporté, v1.0.0 servie.
Guide à jour dans `docs/reference/deploiement.md`.

**O2. Quand couper la v2.0.0.** *Tranché le 2026-11-17, comme proposé* :
v1.1 à la fin du Lot 12, v1.2 à la fin du Lot 13, puis v2.0.0 quand les
inventaires sont en production (Lot 14), parce que l'identité d'une entrée de
collection change. Les lots suivants donnent des v2.x. Les suggestions sont
alors une v2.x ou la v3, selon leur ampleur.

### Ce qui reste en réserve

Ces pistes restent dans la réserve d'idées, hors v2, sans date :

- les filtres de VDB non repris par le lot Chercher (traits, regex, précon,
  options d'extension, alias) ;
- Background Sync, garde optimiste, verrou `/sync` par compte et la course
  entre `/sync` et une écriture en ligne (dernier `xfail` du Lot 3), jugés
  désormais sur leur valeur pour gurchon seul ;
- l'inventaire partagé entre comptes, à reconsidérer quand plusieurs vrais
  comptes existeront ; le prêt de cartes, le classeur d'échange, l'emplacement
  fin dans un classeur ;
- l'historique et la comparaison de versions, la légalité d'un deck vivant à
  une date choisie, les statistiques de deck ;
- lier ou délier un deck VDB après coup, la mise à jour depuis un texte ;
- l'`ETag` sur le catalogue, le cache des images et les images par impression
  dans le miroir, à rouvrir si l'image manque au club.

### Report dans le dépôt

Fait le 2026-11-17 :

- CLAUDE.md : en-tête, §1 (un seul objectif, l'outil VtES, avec un paragraphe
  d'historique sur le pilote), §3 (les quatre acquis de la v1 comme critères de
  non-régression), §4 et `docs/lots/11-deploiement/decisions.md` (playbook autonome, O1), §8 (périmètre de
  l'agent DevOps), la liste des lots (Lot 10 retiré, Lots 12 à 17, suggestions et Archon) ;
- la réserve d'idées : table des pistes entrées dans la v2, lignes
  retirées ou reclassées, sections « À regarder en premier » et « Comptes et
  mise en service » supprimées, « Socle hors ligne » sans Barrin ;
- `docs/lots/a-venir/inventaires-plan.md` : révision de P0 qui répartit ses étapes entre
  les Lots 14 à 17 et les suggestions ;
- agents `devops-deploiement` et `pwa-offline`, skills `ci-cd-deploiement` et
  `pwa-offline` : plus de portage vers Barrin ; note en tête de
  `frontend/src/offline/README.md` ;
- `ops/` et `docs/reference/deploiement.md` : rôles, inventaire et jeton réintégrés (O1).

## Réserve d'idées

Réserve d'idées relevée le 2026-11-03, en même temps que le plan du lot
Inventaires (`docs/lots/a-venir/inventaires-plan.md`). Rien ici n'est décidé ni planifié :
une piste n'entre dans la liste des lots que par une décision
de l'utilisateur. Chaque piste dit d'où elle vient, ce qu'elle apporterait, et
où elle trouverait sa place.

Le tri suivait d'abord deux critères, dans l'ordre de l'ancien §1 de CLAUDE.md :
ce qui rend le socle hors ligne plus fiable pour Barrin, puis ce qui sert la
pratique de VtES. Depuis le 2026-11-17, gurchon-hall est décorrélé de
barrins-project : il ne reste que le second critère.

### Pistes entrées dans la feuille de route de la v2 (2026-11-17)

La feuille de route de la v2 (liste des lots et décisions de la v2, plus haut) a
repris les pistes suivantes. Celles qui portaient une conception écrite la gardent
plus bas, marquée du lot qui la reprend ; les autres ont quitté ce fichier.

| Piste | Lot |
| --- | --- |
| Changement de mot de passe, liste des sessions et révocation, export complet du compte, observabilité minimale | Lot 12 |
| Mode `prompt` du service worker | Lot 12 |
| Tris sur `fold_text`, légende des raccourcis `?`, état « catalogue en cours de chargement », flakiness vitest | Lot 12 |
| Lien public vers une decklist, vivant ou figé | Lot 13 (conception plus bas) |
| Export d'un deck aux formats `TWD`, `JOL`, `LACKEY` | Lot 13 |
| L'art de l'extension dans la Collection | Lot 13 (conception plus bas) |
| Import VDB : prendre au stock avant de mettre en proxy | lot Import VDB, v2.2 (V11, V12) |
| Prendre au stock dans un deck (remplacer ses proxies par les exemplaires libres, décidé le 2026-11-23) | lot Import VDB, v2.2 (V11, V12 ; plan dans `docs/lots/a-venir/prendre-au-stock-plan.md`) |
| Export de la collection | Lot 16, avec l'import d'une collection VDB, reporté (V11) |
| La liste des manques, la checklist d'assemblage | Lot 17, v2.3 (V11, V12) : checklist livrée ; la liste des manques, retirée en cours de lot, se lit sur les cases vides de la checklist |
| Not in TWD (filtre de Chercher), suggestions à partir des decks des adversaires | avec les suggestions de decklists, v2.5 (V11, V12, V15) |

### Collection et decks

| Piste | Ce qu'elle apporterait | Place proposée |
| --- | --- | --- |
| Inventaire partagé entre comptes | la boîte du club, utilisée par plusieurs membres (P5 du lot Inventaires) | après les Lots 14 et 15, quand plusieurs comptes réels existent ; priorité basse tant que les retours d'usage ne le demandent pas (P9 du Lot 14, 2026-11-29) |
| Classeur d'échange et liste de souhaits | marquer des exemplaires proposés à l'échange, noter des cartes voulues sans les posséder | après le Lot 14, si P2 ne les absorbe pas |
| Emplacement fin dans un classeur | page et pochette d'un exemplaire | seulement si le besoin apparaît à l'usage |
| Lier ou délier un deck VDB | lier après coup à un deck VDB un deck créé autrement, ou couper le lien ; le Lot 9 ne lie qu'à l'import par l'URL d'un deck (P7, P8) | quand le besoin apparaît |
| Mettre à jour un deck depuis une liste texte | appliquer les règles de mise à jour de P7 à un texte collé, pour un deck que VDB ne connaît pas par son identifiant ; le Lot 9 ne met à jour que par le lien gardé (P8) | quand le besoin apparaît, le plan de mise à jour (`planDeckRefresh`) prend déjà une liste quelconque |
| Statistiques de deck | répartition des disciplines de la bibliothèque et courbe des coûts ; le compte par type, les totaux de sang et de pool, les groupes et la capacité moyenne de la crypte sont livrés par le lot Affichage des decks | quand le besoin apparaît, le miroir a déjà tout |
| Historique des versions d'un deck | comparer deux versions quelconques, revenir à une version passée ; le Lot 8 livre les versions figées au jeu et les changements depuis la version précédente | quand le besoin apparaît, les versions sont au miroir |
| Légalité d'un deck vivant à une date choisie | `GET /decks/{id}/legalite` reste évalué au jour ; le Lot 8 n'a ouvert la date que pour une version jouée | si un verdict rétrospectif sur un deck non joué se demande |

#### Lien public vers une decklist, vivant ou figé (livré au Lot 13)

*Livrée au Lot 13 (`docs/lots/13-partage/plan.md`, P1 à P8, qui fait foi) ; le texte
ci-dessous est la conception de départ, gardée pour mémoire.*

Demandée par l'utilisateur le 2026-11-08, entrée au Lot 13 le 2026-11-17 ; les
points à trancher ci-dessous se tranchent à l'ouverture du lot. Il s'agit de partager un deck avec
quelqu'un qui n'a pas de compte : un lien qu'on colle dans un message, qui
s'ouvre sans session et affiche la decklist en lecture seule. On choisit
l'option à la création du lien.

Le lien **vivant** suit le deck : chaque consultation montre la composition du
moment. C'est celui qu'on envoie pendant la construction, pour demander un
avis. Le lien **figé** (snapshot) montre la liste telle qu'elle était à sa
création, même si le deck change ensuite ; c'est celui qu'on donne à un
organisateur de tournoi, ou qu'on garde pour une liste publiée.

La page montrerait le nom du deck, son archétype et sa composition par carte,
dans les tableaux à icônes du lot Affichage des decks (`DeckTables` en lecture
seule). Rien de la collection : ni langue, ni extension, ni proxies, ni
disponibilités. Le handle du compte (`username`) seulement si l'utilisateur le
choisit.

Points à trancher, relevés en écrivant la piste :

1. Le figé et les versions du Lot 8. `deck_version` (A1 de
   `docs/lots/08-analyse/plan.md`) garde déjà carte × quantité, sans langue ni
   extension, soit exactement ce qu'un lien figé doit montrer. On peut couper
   une version au moment du partage, mais une version naîtrait alors sans
   partie et l'analyse par version en verrait une de plus. Ou bien une copie
   propre au lien, sur le patron de `deleted_deck_card`, qui laisse les
   versions du Lot 8 liées au seul jeu au prix d'une troisième table de liste
   figée.
2. Première route publique sur une donnée privée. Hors catalogue et
   authentification, toute route exige aujourd'hui une session (CLAUDE.md §7).
   Une route du genre `GET /listes/{jeton}` ferait exception : jeton opaque
   impossible à deviner (32 octets, comme la session ; jamais l'identifiant du
   deck, qui est séquentiel), même 404 pour un jeton inconnu, révoqué ou visant
   un deck supprimé, limitation de débit contre l'énumération, `Cache-Control`
   court pour le vivant et long pour le figé. Garder le jeton en clair permet
   de recopier le lien plus tard ; n'en garder que l'empreinte, comme
   `auth_session`, oblige à ne le montrer qu'une fois. Une decklist n'étant pas
   un secret, le clair se défend.
3. Révocation et cycle de vie. Plusieurs liens par deck, chacun
   révocable. Reste à dire ce que deviennent les liens d'un deck archivé, et
   d'un deck supprimé : le vivant tomberait en 404, le figé pourrait survivre
   puisqu'il ne dépend plus du deck.
4. Hors ligne. Créer un lien suppose de l'envoyer, donc du réseau : un
   geste en ligne, comme la légalité, plutôt qu'un type d'opération `/sync` de
   plus. Un jeton tiré par le client (UUID v4) permettrait de le créer hors
   ligne, mais le lien ne marcherait qu'après synchronisation.
5. Page publique côté client. Sans session, la coquille affiche l'écran de
   connexion. Une route à hash `#/liste/<jeton>` devrait s'afficher sans compte
   et sans ouvrir de base IndexedDB.

Le lien ne servait qu'une fois l'application joignable depuis Internet, ce qui
est le cas depuis le Lot 11 (HTTPS, 2026-11-17).

### Recherche dans le catalogue (après le lot Chercher)

#### Filtres de VDB non repris par le lot Chercher

Versée le 2026-11-03, à l'étape A0 du lot Chercher (`docs/lots/07b-chercher/plan.md`,
P1). L'utilisateur a décidé que les filtres de Chercher suivent ceux de VDB,
dans leur cœur ; ce qui suit est le reste. Relevé fait dans le code source de
VDB (`smeea/vdb`, branche `master`, commit
`99520ec991fac52c57cb629b0585d796aecb27ee`, 2026-11-01) :
`frontend/src/utils/cardFilters.js` (`filterCrypt`, `filterLibrary`),
`frontend/src/components/search_forms/` pour les formulaires,
`frontend/src/utils/traitsRegexMaps.js` pour les traits. VDB filtre côté client
sur des fichiers générés depuis les CSV de vtescsv
(`update/generate_crypt.py`, `update/generate_library.py`).

| Filtre de VDB | Ce qu'il fait chez VDB | Pourquoi il attend |
| --- | --- | --- |
| Traits de crypte | +1 intercept, +1 stealth, +1/+2 bleed, +1/+2 strength, Maneuver, Additional Strike, Aggravated, Prevent, Press, Enter combat, Unlock, Black Hand, Seraph, Infernal, Red List, Flight, Hand Size, Advancement, Banned, Not in TWD, Playtest ; en ET, par expressions régulières sur le texte (`CryptTraitsRegexMap`) | une table d'expressions à écrire, tenir et tester ; la recherche dans le texte en couvre une partie |
| Traits de bibliothèque | une trentaine (+Intercept/−Stealth, +Bleed, Dodge, Burn Option, Multi-Type, Multi-Discipline, No Requirement…), en ET, par expressions régulières | même raison |
| Regex libre | une ligne de texte peut être une expression régulière (`RegExp(saisie, "i")`) ; une expression invalide fait tout correspondre | utile aux joueurs avancés ; si elle entre, une expression invalide ne correspondra à rien et le dira |
| Capacité exigée (bibliothèque) | `≤` ou `≥` suivi de 1 à 11, par expression régulière sur le texte | à faire avec les exigences brutes de `vteslibmeta.csv` (« capacity 7 or … »), mieux qu'en lisant le texte |
| Artiste | égalité exacte | une seule colonne `card.artist`, artistes joints par une virgule |
| Précon | OU entre produits, avec Only In, First Print, Reprint | les occurrences `precon` sont en base ; demande une lecture par produit dans le miroir |
| Not in TWD | cartes jamais jouées dans un deck de la TWDA (nombre `twd` calculé depuis l'archive) | dépend de l'import de la TWDA, prévu avec les suggestions de decklists (v2.5, V11, V12, V15) |
| Options d'extension | pour une extension seule : Or Newer, Or Older, Not Newer, Not Older ; Only In, First Print, Reprint ; « ANY BCP (incl. Promo) », extensions datées du 2018-01-01 ou après | Or Newer serait bon marché (dates d'extension dans le miroir) ; First Print et Reprint demandent une chronologie des impressions par carte |
| Alias de nom | `aka` chez VDB | krcg publie `name_variants`, non importé (décision 1 de `docs/lots/00-02-socle/decisions.md`) |
| Titre fusionné | un *advanced* répond aussi par un titre nommé après `[MERGED]` | le lot Chercher prend le titre de la face ; 52 textes `[MERGED]` |
| Exigences de bibliothèque autres que secte et titre | `non-sterile`, `Gehenna`, `capacity …`, `black hand`, `red list`, lues dans `vteslibmeta.csv` | stockées brutes par le lot Chercher, non filtrées |
| Format limité, playtest | modes globaux de VDB | sans usage aujourd'hui |

Barème des votes de VDB, repris tel quel par le lot Chercher pour mémoire :
primogen 1, prince 2, justicar 3, imperator 3, inner circle 4, bishop 1,
archbishop 2, priscus 3, cardinal 3, regent 4, 1 vote 1, 2 votes 2, magaji 2,
kholo 2, baron 2.

Comportements de VDB que le lot Chercher ne reprend pas, par choix : la
recherche dans le texte sensible aux accents (Chercher replie par
`fold_text`), une expression invalide qui fait tout correspondre, l'exclusion
des cartes de groupe « Any » dès qu'un groupe est coché, et le sens par
sous-chaîne des modes ET et SEULEMENT des disciplines de bibliothèque (Chercher
lit l'exigence `mono` / `choice` / `combo` de krcg).

#### Autres pistes de la recherche

| Piste | Ce qu'elle apporterait | Place proposée |
| --- | --- | --- |
| `ETag` sur le catalogue | une relecture du catalogue sans changement coûterait un 304 au lieu de 440 Ko ; dérivé de la date du dernier import (revue backend du lot Chercher) | quand le catalogue se relira plus souvent |
| Cache des images de cartes | garder les images déjà vues hors ligne (Workbox, expiration bornée) ; exige `crossOrigin="anonymous"` sur `CardImage`, sinon la réponse est opaque et pèse très lourd dans le quota | si l'image manque à l'usage au club |
| Images par impression dans le miroir | environ 0,8 Mo par base de compte | si la lecture à la demande se révèle trop lente |
| Black Hand et Seraph exigés par une carte de bibliothèque | ce sont des traits du Sabbat : une carte qui exige un vampire Black Hand ou Seraph exige de fait un vampire Sabbat. Le lot Chercher les laisse dans les autres valeurs de l'exigence (`other_requirements`), sans impliquer le Sabbat ni les rendre filtrables (décision de l'utilisateur du 2026-11-03, après A1). Les traiter demanderait de décider s'ils impliquent le Sabbat, comme un titre implique sa secte, et d'en faire une valeur de filtre, côté bibliothèque comme côté crypte (où VDB les range parmi les traits) | avec les traits de VDB ci-dessus, ou dès qu'un deck Black Hand le demande |

#### L'art de l'extension dans la Collection (→ Lot 13)

Demandée par l'utilisateur le 2026-11-12, entrée au Lot 13 le 2026-11-17. Une entrée de collection désigne un
exemplaire précis (carte × langue × extension), mais la Collection montre
encore l'image générique de la carte : l'aperçu au survol du tableau bureau
lit `CardRow.imageUrl` du miroir (`StockList.tsx`), et le mobile n'affiche
aucune image, ni dans la liste ni dans la feuille d'entrée (`StockForm.tsx`).
On veut voir l'art de l'extension de l'exemplaire.

**L'extension.** Le patron existe depuis le lot Chercher : `ChosenCardImage`
lit la fiche `GET /cartes/{id}` à la demande (`useCardOnline`), prend l'image
de l'impression (`printingImage`), puis l'image générique, puis le
pictogramme. Il suffit de le brancher sur l'aperçu bureau, sur la feuille
d'entrée (l'image suit le sélecteur d'extension pendant une création) et, au
mobile, sur une image à toucher comme dans le picker. Couverture relevée dans
la base de développement : 9397 impressions sur 10 131 ont une image.

**La langue, plus tard.** Écartée par l'utilisateur le 2026-11-12 : krcg ne
publie pas de scan par extension et par langue. Ses impressions n'ont que le
scan anglais (`card/set/<extension>/<nom>.jpg`), ses traductions un seul scan
par langue sans extension (`card/fr/<nom>.jpg`, 370 cartes en français et 297
en espagnol sur 428 traductions), et `card/set/<extension>/fr/<nom>.jpg`
répond 404 (vérifié le même jour). Montrer le scan français reviendrait à
perdre l'art de l'extension, puisque ce scan peut venir d'une autre extension.
La piste revient si une source publie l'image par extension et par langue.

En ligne seulement, comme toutes les images (P7 du lot Chercher) : hors ligne,
la Collection garde son pictogramme. Front seul, sans route, champ de contrat,
type d'opération `/sync`, migration ni version Dexie.

### Socle hors ligne

| Piste | Ce qu'elle apporterait | Place proposée |
| --- | --- | --- |
| Garde optimiste par version | refuser une écriture faite sur un état périmé, au lieu de « dernière écriture gagnante » ; extension notée au Lot 3, plus utile depuis que plusieurs appareils saisissent des parties | si des conflits entre appareils apparaissent à l'usage |
| Verrou `/sync` par compte | limite connue du Lot 6 ; sous Postgres, `pg_advisory_xact_lock(user_id)` | si la migration Postgres a lieu (le Lot 11 est resté sur SQLite) |
| Background Sync du service worker | rejouer la file même application fermée ; Chromium seulement, le moteur actuel couvre déjà retour réseau et premier plan | faible priorité |
| Fermer la course entre `/sync` et une écriture en ligne | dernier `xfail` lié au Lot 3 | si une écriture en ligne gagne en usage |
