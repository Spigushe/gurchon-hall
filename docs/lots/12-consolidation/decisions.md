# Décisions : Lot 12, Consolidation (v1.1.0)

> Statut : clos le 2026-11-21, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 12, Consolidation (v1.1.0)
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 12 (P1 à P10 tranchées par l'utilisateur le 2026-11-18,
décisions A1 à A11 de conception, filtres des decks ajoutés le 2026-11-20 ; plan,
livraisons par étape et écarts dans `docs/lots/12-consolidation/plan.md`, qui fait foi
pour le détail, handoff dans `docs/lots/12-consolidation/handoff/LOT12.md`) :

- Pas de v1.0.1 (P7). La v1.1.0 réaligne tag et release ; elle cumule le premier
  passage du playbook sur une release ordinaire, la première migration en production
  (R15) et le passage du service worker en mode `prompt`. D'où, à F, le staging du
  lot complet sur `main` et l'essai de R15 sur une copie de la base servie.
- Sessions glissantes (P10, A10). 14 jours sans usage, 90 jours au plus après la
  connexion (`SESSION_IDLE_DAYS`, `SESSION_MAX_DAYS`), contre 14 jours fixes au
  Lot 6 ; le cookie reste le transport. `current_session` renouvelle une session dont
  la dernière utilisation date d'au moins 24 heures, dans une écriture courte à part,
  sous un `busy_timeout` abaissé à 250 ms : un verrou occupé fait sauter le
  renouvellement, jamais la requête, et l'écriture est commitée avant le
  `BEGIN IMMEDIATE` d'un lot `/sync`. Le jeton ne change pas (une rotation aurait
  compliqué deux onglets et une file rejouée au même moment). Un réglage où la durée
  sans usage dépasse le plafond fait refuser le démarrage. Une session de la v1.0 se
  renouvelle à sa première requête.
- Liste des sessions (P1, R15). Appareil noté à la connexion (`user_agent`, sans
  adresse IP) et dernière utilisation au jour près ; le client en tire un libellé
  (« Chrome sur Android », `deviceLabel.ts`), « Appareil inconnu » à défaut. Fermer
  une session se fait sans confirmation, « Fermer toutes les autres » confirme ; la
  session courante ne se ferme que par la déconnexion, seule à purger la base locale
  (409 sinon).
- Mot de passe (P2). Changer son mot de passe ferme les autres sessions et garde
  la courante ; l'actuel faux rend 422 et jamais 401, qu'un client lirait comme une
  session perdue. `manage_accounts.py set-password` ferme toujours tout.
- Export par le serveur (P3, A4). `GET /moi/export`, en ligne seulement : la base
  a les decks supprimés et toutes les versions jouées, que le miroir n'a pas. Une
  fonction par domaine, chacune avec `user_id` obligatoire ; un test échoue sur toute
  table à `user_id` qui n'est ni exportée ni exclue par décision (`auth_session`,
  `sync_operation`). Une saisie encore en file n'y est pas, et l'écran le dit. Pas
  d'import d'un export : c'est une sauvegarde lisible.
- Observabilité (P4, A5). Une ligne JSON par requête (`http.request` : méthode,
  gabarit de route, statut, durée, compte) et par lot `/sync` (`sync.batch` : issues,
  refus par code et par type), écrite par un middleware ASGI pur et par `apply_batch`
  après le `COMMIT` (`app/observability.py`). Jamais de chemin brut, de corps,
  d'adresse, de mot de passe, de jeton, de texte de recherche ni de nom de deck.
  `LOG_LEVEL`, `LOG_FORMAT` (`json`, `text` en développement). Journal d'accès
  d'uvicorn coupé dans l'unité par `UVICORN_ACCESS_LOG=false`, sans toucher au rôle
  copié. `scripts/sync_report.py` lit `sync_operation` en lecture seule. Ni route
  d'administration ni collecteur externe.
- Service worker en mode `prompt` (P5, A6). Le bandeau « nouvelle version »
  attend les opérations en attente (« Elle s'installera une fois vos 3 saisies
  synchronisées », sans bouton), et prévient seulement pour les refusées, qui peuvent
  rester des semaines ; « Plus tard » le masque jusqu'au prochain démarrage. Store
  générique `AppUpdateStore` et hook `useAppUpdate` dans `offline/`, sans logique
  dans le bandeau ; filet qui recharge d'office 10 s après l'installation si le
  service worker n'a pas pris la main. Transition : un appareil en v1.0 est en
  `autoUpdate` et installe la v1.1 seul, une dernière fois.
- Tris repliés (A7). Nom replié, puis nom brut, puis les clés d'avant, côté API
  (`folded_order`) et côté miroir (`compareFolded`, `offline/core/foldText.ts`), sur
  une table de cas commune (`backend/tests/fixtures/folded_sort_cases.json`). Coût
  mesuré : la page de 200 cartes passe de 65 à 126 ms ; accepté, un index sur
  `fold_text(name)` exigeant la fonction sur toute connexion qui écrit `card`.
- Catalogue en cours de chargement (A8, amendé). Suivi pendant la lecture du
  catalogue (`useCatalog().loading`, `isCatalogLoading`), et non pendant la
  transaction Dexie, qui ne laisse voir que l'avant ou l'après.
- Légende des raccourcis (P8). `?` au bureau, ou « Raccourcis » du menu du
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
- Sauvegardes tirées depuis le poste (P6). `ops/fetch_backups.sh`, dans WSL, sans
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
  Lot 17 (`docs/roadmap.md`).
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-lot12-cloture.txt`
  (674 littéraux statiques distincts, 611 à la clôture du Lot 9) ; disparus et
  justifiés, `topnav-sync` et `sync-alert-link` (A11).

Appliqué le 2026-11-20 (mise en service de la v1.1.0, étape F ; checklist et
relevés complets dans « Avancement de F » de `docs/lots/12-consolidation/plan.md`) :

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
