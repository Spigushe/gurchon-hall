# Feuille de route

> Statut : pilotage, fait foi pour la portée et l'ordre des lots ; à tenir à jour à chaque ouverture et clôture de lot
> Lot : tous
> Voir aussi : [CHANGELOG.md](CHANGELOG.md), [roadmap-v2-proposition.md](roadmap-v2-proposition.md), [pistes-evolution.md](pistes-evolution.md)

Recopiée de la section « Roadmap » de CLAUDE.md le 2026-11-28 (commit `5376a8c`), qui ne garde plus
qu'un résumé, puis retouchée le 2026-11-29 pour la ponctuation des titres de lot. Les renvois « §5 » à « §7 » visent CLAUDE.md tel qu'il
était à ce commit ; les décisions de chaque lot sont dans `docs/lots/`.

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
O2 dans `docs/roadmap-v2-proposition.md`, qui fait foi pour le détail).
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
    inclut, dans les options du compte-rendu. Les **commentaires** sont **reportés en v2.x** (entrée 21 ci-dessous),
    avec leur extension aux listes partagées du Lot 13 ; une version verrouillera
    alors aussi les commentaires. Décisions prises par l'utilisateur le 2026-11-21
    (V7 de `docs/roadmap-v2-proposition.md`). Une version du compte-rendu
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
17. **Lot 14 : Inventaires et classeurs (v2.0.0).** Ferme l'issue #48. Le lot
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
18. **Lot 15 : Decks par inventaire.** Ferme l'issue #49. Choisir l'inventaire
    d'un deck et le changer (A5, `carry_copies`) ; picker, `+` des tableaux et
    disponibilités lus dans l'inventaire du deck ; l'import d'un deck VDB prend
    d'abord les exemplaires libres de cet inventaire au lieu de tout mettre en
    proxy (piste du Lot 9, à confirmer par les retours d'usage). « Prendre au
    stock » sur un deck, ajouté le 2026-11-23 : ses proxies remplacés en une
    action par les exemplaires libres de son inventaire sous la même impression,
    proposé aussi juste après un import (`docs/lots/a-venir/prendre-au-stock-plan.md`, P6
    ouvert).
19. **Lot 16 : Import d'une collection VDB.** Bloqué par un vrai export de
    collection fourni par l'utilisateur, à verser dans les fixtures avant toute
    ligne de code (les relevés du 2026-11-03 divergent : CSV à identifiant VEKN ou
    Excel par nom) ; appariement côté client comme au Lot 9, ou jumeau Python sur
    la même table de cas ; export de la collection en complément. Ne dépend que du
    Lot 14 et peut passer avant le Lot 15.
20. **Lot 17 : Manques et assemblage.** Liste des manques (ce que mes decks jouent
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
21. **Commentaires**, *v2.x, numéro et place attribués à l'ouverture.*
    Reportés du lot Compte-rendu le 2026-11-21 (V7). Discuter d'un compte-rendu
    partagé, puis d'une liste partagée du Lot 13 (dernier point de l'issue #68).
    Une version du compte-rendu verrouille aussi les commentaires qui la
    précèdent. Ce sera la première interaction entre comptes de l'outil. À
    trancher à l'ouverture : qui peut commenter (comptes seulement ou visiteurs),
    modération, suppression, avis à l'auteur.
22. **Suggestions de decklists**, *fin de v2 ou v3, numéro attribué à
    l'ouverture.* Import rejouable de la TWDA de krcg
    (`static.krcg.org/data/v5/twda.json`, 4708 decks au 2026-11-03), suggestions
    classées par cartes manquantes pour un ou plusieurs inventaires, à partir de la
    TWDA et des decks du compte, handoff de l'écran, construction d'un deck depuis
    une suggestion (P6, P8, P9, A11 du plan Inventaires). C'est la finalité donnée
    au lot Inventaires par l'utilisateur le 2026-11-03.
23. **Synchronisation Archon**, *conditionnelle, numéro attribué à l'ouverture.*
    Renvoyée le 2026-11-12 après la mise en production de la v1 ; souhait du
    2026-11-02, d'abord rangé au Lot 9. **Synchroniser un tournoi depuis Archon**
    (archon.vekn.net) : le numéro VEKN du compte se saisit dans l'Atelier ou
    ailleurs, la fiche d'un tournoi reçoit son lien Archon, et un bouton, grisé
    hors connexion, lance l'import. L'API publique d'Archon est en lecture seule et
    ne publie aucun nom, seulement des identifiants. Elle exige un client OAuth2,
    donc le rôle DEV accordé par un IC, dont la demande reste à confirmer par
    l'utilisateur (V6). Faisabilité à évaluer à l'ouverture ; l'import d'un deck
    joué réutilisera l'appariement des cartes du Lot 9. Relevé de l'API, limites
    et points à trancher dans `docs/lots/a-venir/brief-archon.md`.

Hors feuille de route, une réserve d'idées non décidées (filtres de VDB restants,
inventaire partagé, prêt de cartes, historique des versions, statistiques de deck,
garde optimiste et verrou par compte de `/sync`, cache des images) est tenue dans
`docs/pistes-evolution.md`. Une piste n'entre ici que par décision de
l'utilisateur.
