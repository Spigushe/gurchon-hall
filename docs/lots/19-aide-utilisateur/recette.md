# Lots 15 et 19 : recette sur le staging et mise en service

> Statut : proposée le 2026-12-27, jouée sur `gurchon-staging.spigushe.com` le 2026-12-29 (T1 à T16) ; mise en service de la v2.6.0 le 2026-12-30 (`93e74bb`, PR #97)
> Lots : 15, refonte de l'accueil, et 19, centre d'aide et tutoriels
> Voir aussi : [plan.md](plan.md), [decisions.md](decisions.md) (D1 à D6, A1 à A10, I1 à I10), [../15-accueil/decisions.md](../15-accueil/decisions.md) (D1 à D9), [../18-impression-proxy/recette.md](../18-impression-proxy/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md), [captures à 390 et 1440 px](../../qa-baselines/lot15-19-accueil-aide/README.md)

Une révision, R23 (`e5c9a1f37b24`), qui crée `tutorial_progress` (vide) et recrée
le journal `sync_operation` pour élargir ses CHECK. Un type `/sync` nouveau,
`tutorial.record`, une route de lecture, `GET /moi/tutoriels`, et une route
d'écriture, `PUT /moi/tutoriels/{tutorial_key}` : 86 opérations sur 54 chemins,
37 tables. Côté client, un magasin Dexie de plus, `tutorialProgress` (version 12,
soit 120 côté IndexedDB, sans `upgrade`), et un champ `updatedAt` sur les decks du
miroir. Ce qui change à l'usage :

- l'accueil : quatre étapes de mise en route, concurrentes, « Faite » ou « À faire » ;
  des compteurs qui n'existent que non nuls (D8) ; deux listes de cinq decks au
  plus, « Derniers modifiés » et « Derniers joués » ; plus de bloc « À faire », la
  seule alerte de synchronisation restant ; une case « GW » sur trois mois (D9) ;
- le centre d'aide, `#/aide` et `#/aide/<article>`, dix articles lisibles hors
  ligne, avec recherche ; une icône « ? » dans la barre, des liens « Aide » dans
  la Collection, les Decks et la Synchronisation, et, au bureau, une entrée
  « Aide » dans le menu du compte, au-dessus de « Raccourcis » (I10) ;
- deux tutoriels, « Découvrir l'application » (huit étapes) et « Ajouter une carte
  à sa collection » (six étapes), proposés une fois au premier lancement, dont
  l'issue (terminé ou quitté) est gardée par compte, hors ligne comme en ligne.

Rien ne s'écrit en production : tout se joue sur le staging. La colonne « Auto »
de chaque test dit ce qu'un test automatique couvre déjà ; l'attention va à ce
qu'il ne voit pas : le rendu réel, le toucher, la carte du tutoriel posée sur la
vraie page, le service worker, un deuxième appareil, une vraie file d'attente.

> Renuméroté le 2026-12-28 à la fusion du Lot 14b (V25) : la révision, écrite en
> R22 `d4b7e2a91c6f`, est devenue R23 `e5c9a1f37b24` ; la base IndexedDB passe en
> version 12 ; les comptes du contrat incluent ceux des prêts.

## Ce que l'essai sur la copie de production annonce

Essai le 2026-12-27 sur une copie de la sauvegarde de 03:30 UTC
(`vtes-20261227T033001Z.db`, révision `c18e5a7d3f20`, 33 tables, 9 comptes,
13 decks, 1 051 exemplaires, 983 opérations au journal), rapatriée par
`ops/fetch_backups.sh` et travaillée sur une copie de la copie ; la sauvegarde et
la copie ont été supprimées après l'essai :

- `alembic upgrade head` passait la révision des tutoriels sous son ancienne forme
  (`d4b7e2a91c6f`, avant les prêts) ;
- `compare_db.py diff` avant et après : les 33 tables d'origine identiques,
  journal compris, `tutorial_progress` nouvelle et vide, `integrity_check` ok,
  aucun écart de clé étrangère ;
- `alembic downgrade -1` rend un relevé identique à l'origine, puis `upgrade head`
  repasse (la descente n'est permise que tant qu'aucune progression de tutoriel
  ni aucun `tutorial.record` n'existe).

Cet essai ne vaut plus pour R23 (`e5c9a1f37b24`), écrite par-dessus les prêts :
à refaire sur la copie de la veille de la mise en service (mise en service,
étape 2).

## Avant de commencer

L'ordre compte pour une seule chose : T14 (rejeu d'une file écrite par la v2.5)
se prépare **pendant que le staging sert encore la v2.5.1**. Si le staging sert
déjà la branche, R23 y est passée et la v2.5 n'y redémarre plus (l'API refuse une
base qui n'est pas à la tête de ses scripts).

### Comptes et données à préparer sur le staging

Trois comptes de recette, créés sur le staging seulement (mot de passe hors du
dépôt, aucune création sur la production) :

| Compte | Sert à | Contenu |
| --- | --- | --- |
| `recette-lot19-neuf` | T1, T2, T9 à T13 | compte neuf, rien dedans ; T2 y saisit des données, donc jouer T1 d'abord |
| `recette-lot19-neuf2` | T13 | second compte neuf, celui qui termine « Découvrir l'application » |
| `recette-lot19-garni` | T3 à T7, T15 | sept decks non archivés, dont un illégal et un en préparation, et un archivé ; une partie de 150 jours et six récentes ; la saisie refusée de T6 reste à provoquer à la main |

Le compte garni se remplit à la main ou par l'API, jamais par la base du serveur.

Pour T3, le serveur date un deck de sa dernière carte ajoutée, retirée, changée ou
réimprimée : « Derniers modifiés » suit donc l'ordre de saisie des decks, et tous
disent « Modifié aujourd'hui » le jour de la préparation.

## Tests

### L'accueil (Lot 15)

- [x] **T1. Un compte neuf** (auto : vitest `home.test.tsx`, « les compteurs
  n'existent que non nuls » et « Reprendre » ; e2e `lot5c-symetrie`, aux deux
  largeurs ; reste le rendu).
  *Gestes* : se connecter à `recette-lot19-neuf`, ouvrir l'accueil, à 390 puis à
  1440 px.
  *Attendu* : quatre étapes de mise en route (D10), chacune « À faire » avec son bouton,
  toutes visibles en même temps. Aucune case de compteur, aucune liste de decks,
  aucun bloc « À faire », aucun titre « Reprendre ». La carte « Faire le tour de
  l'application » est proposée sous l'en-tête. Pas de lien « Aide » sous le titre.

- [x] **T2. Les étapes se cochent et les compteurs apparaissent un par un** (auto :
  vitest ; pas d'e2e de bout en bout).
  *Gestes* : sur le compte neuf, ajouter une carte à la collection, puis créer un
  deck, puis saisir une partie, en revenant à l'accueil après chacune.
  *Attendu* : l'étape correspondante passe à « Faite » d'elle-même. La case
  « cartes en collection » apparaît après la première carte, « en préparation »
  après le premier deck, « N GW sur M parties » après la première
  partie ; aucune case à zéro. Le chiffre de la collection compte les exemplaires
  possédés, pas les lignes.

- [x] **T3. « Derniers modifiés » et « Derniers joués »** (auto : vitest
  `homeModel.test.ts` et `home.test.tsx`, e2e `lot5c-symetrie` n°17b et n°17c ;
  reste l'ordre vu sur de vraies données).
  *Gestes* : ouvrir l'accueil de `recette-lot19-garni`.
  *Attendu* : deux listes de cinq decks au plus, sans titre commun, côte à côte au
  bureau et l'une sous l'autre au téléphone. Dans chacune, le deck le plus récent
  en tête, avec « Modifié … » ou « Joué … » et le badge Légal ou Illégal. Aucun deck
  archivé. Une liste vide n'apparaît pas. Ajouter une carte à un deck qui n'est
  qu'au sixième rang de « Derniers modifiés » le fait monter en tête de la liste,
  sans recharger. Le badge de l'accueil est le même que celui de la page du deck.

- [x] **T4. La date de modification hors ligne** (auto : vitest `overlay` ;
  pas de vrai appareil).
  *Gestes* : sur le téléphone, mode avion ; ajouter une carte à un deck qui n'est
  pas en tête de « Derniers modifiés », revenir à l'accueil ; rétablir le réseau.
  *Attendu* : hors ligne, le deck passe en tête tout de suite. Au retour du
  réseau, il y reste, sans clignoter ni reculer (la date du serveur est lue en
  UTC, sans décalage d'heure d'été).

- [x] **T5. « GW » sur trois mois** (auto : vitest `homeModel.test.ts`, `winRecord`).
  *Gestes* : sur le compte garni, relever les parties : la plus ancienne date de
  plus de trois mois.
  *Attendu* : la case dit « N GW sur M parties » (sans « 3 mois » depuis D13), et M ne compte pas la
  partie ancienne. « Dernières parties » et le bilan, eux, la montrent encore.
  Sur un compte dont toutes les parties ont plus de trois mois, la case n'existe
  pas.
  *Coché sur tests automatiques (2026-12-29)* : fenêtre et borne dans
  `homeModel.test.ts` ; case, partie ancienne écartée et case absente dans
  `home.test.tsx`, où « Dernières parties » garde la partie de 200 jours ; période
  de douze mois du bilan dans `bilanModel.test.ts`.

- [x] **T6. L'alerte de synchronisation, seule** (auto : vitest « alerte de
  synchronisation » ; e2e `lot17.ts` pour la forme).
  *Gestes* : provoquer une saisie refusée (deux appareils, ou une carte retirée
  du stock sur l'autre) ; puis une saisie en attente, hors ligne.
  *Attendu* : l'accueil montre l'alerte, sans titre, avec son bouton de
  synchronisation, et aucun autre bloc d'à-faire. Elle disparaît quand la file est
  vide.
  *Coché sur tests automatiques (2026-12-29)* : refus dans `sync.test.tsx`
  (« les refus s'annoncent par une alerte sur l'Atelier »), attente hors ligne,
  serveur injoignable avec le bouton et absence d'alerte dans `home.test.tsx`,
  tous les états dans `homeModel.test.ts` (`syncTodo`). Le bouton n'existe qu'en
  ligne, avec des saisies à envoyer.

- [x] **T7. Au bureau** (auto : projet `desktop-real-backend`).
  *Gestes* : refaire T1 et T3 à 1440 px.
  *Attendu* : la proposition du tour, les étapes et les deux listes tiennent sans
  déborder ; les deux listes sont côte à côte.

### Le centre d'aide (Lot 19)

- [x] **T8. Où est l'aide** (auto : vitest `help.test.tsx` ; captures dans le
  dossier de QA ; reste le toucher).
  *Gestes* : au téléphone, repérer l'icône « ? » à côté du nom du compte ; au
  bureau, la repérer dans la barre haute, puis ouvrir le menu du compte ; ouvrir
  la Collection, les Decks et Synchronisation.
  *Attendu* : l'icône « ? » tient dans la barre à 390 px sans la faire déborder et
  mène à `#/aide`. Au bureau, le menu du compte porte « Aide » au-dessus de
  « Raccourcis », et le choisir ferme le menu et ouvre l'aide. Chacun des trois
  écrans a son lien « Aide » discret sous le titre, vers l'article de l'écran.
  L'accueil n'en a plus.

- [x] **T9. Lire, chercher, suivre un lien** (auto : vitest `help.test.tsx`, parcours
  de tous les articles ; e2e `aide-hors-ligne` ; reste le rendu).
  *Gestes* : ouvrir `#/aide`, taper une recherche avec une faute d'accent
  (« collecton », puis « Gerer »), ouvrir un article, suivre un lien interne,
  puis ouvrir `#/aide/inexistant`.
  *Attendu* : les dix articles sont classés en cinq catégories ; la recherche
  ignore la casse et les accents et ne ressort que les articles qui portent tous
  les mots ; un article montre son fil d'Ariane, son résumé et les articles de sa
  catégorie ; au bureau, un sommaire accompagne la page. Un lien interne mène à
  la bonne route. Un article inconnu dit « Article introuvable » avec un retour à
  l'aide. Aucun article ne cite SSO, Identity, Archon ni PostgreSQL.

- [x] **T10. L'aide hors ligne** (auto : e2e `aide-hors-ligne`, aux deux largeurs ;
  reste le service worker du staging).
  *Gestes* : sur le téléphone, ouvrir l'application en ligne, attendre la fin de
  l'installation, passer en mode avion, fermer l'application, la rouvrir, ouvrir
  `#/aide`.
  *Attendu* : la page, la recherche et un article s'affichent sans réseau, y
  compris un article ouvert par un lien profond depuis l'écran de verrouillage ou
  l'historique.

### Les tutoriels (Lot 19)

- [x] **T11. Découvrir l'application** (auto : vitest `help`/`tour`, huit étapes ;
  reste la carte sur la vraie page).
  *Gestes* : sur le compte neuf, « Faire le tour » depuis l'accueil (ou le bouton de
  l'article « Premiers pas »), puis avancer jusqu'au bout au toucher ; le refaire au clavier au bureau (→, ←, Entrée,
  Échap).
  *Attendu* : huit étapes, « 2 sur 8 » en tête, l'anneau posé sur la bonne cible
  (Collection, Decks, Parties, Chercher, compte, aide) et non sur une autre
  quand deux éléments portent le même ancrage au téléphone et au bureau. La carte
  se range en haut quand la cible est dans la moitié basse, en bas sinon, et ne
  recouvre pas la cible. La page reste utilisable et défile. Le focus va à la
  carte à chaque étape et revient où il était à la fermeture. Au bureau, « Échap »
  quitte ; devant une feuille ouverte, il la ferme d'abord. Sur la dernière étape
  de l'accueil, la carte peut cacher une partie des chiffres : acceptable, rien
  ne bloque. « Terminer » ferme la carte et la proposition ne revient pas.

- [x] **T12. Ajouter une carte à sa collection** (auto : vitest ; e2e
  `lot19-tutoriels-sync` pour l'écriture ; reste le toucher sur la feuille).
  *Gestes* : depuis l'article « Ma collection », lancer le tour ; suivre
  les six étapes.
  *Attendu* : le tour va à la Collection, ouvre lui-même la feuille d'ajout, puis
  met en évidence la carte, la langue, les exemplaires et le bouton
  d'enregistrement. Il ne clique jamais à la place de l'utilisateur : à la
  dernière étape, rien n'est ajouté au stock tant qu'on n'enregistre pas. Si la
  feuille est refermée à la main, la carte dit que la cible est absente et
  propose « Passer ». Revenir en arrière depuis la feuille laisse la feuille
  ouverte (limite connue, sans conséquence).

- [x] **T13. « Plus tard » et l'issue gardée par compte** (auto : vitest
  `vtesLot19Tutorials` ; e2e `lot19-tutoriels-sync` ; pas de deuxième appareil
  réel).
  *Gestes* : sur le compte neuf, choisir « Plus tard » sur le téléphone ; sur un
  ordinateur connecté au même compte, après synchronisation, ouvrir l'accueil.
  Sur un autre compte neuf, terminer « Découvrir l'application » sur le
  téléphone, puis ouvrir l'accueil sur l'ordinateur.
  *Attendu* : dans les deux cas, la proposition ne revient pas sur l'ordinateur
  une fois synchronisé. L'aide montre l'état de chaque tour (terminé ou quitté)
  et permet de le relancer sans rien effacer. Sur un appareil neuf, avant la
  première synchronisation, la proposition peut s'afficher une fois de trop, et
  ne lance rien (A9).

### Hors ligne et rejeu (critère offline-first, CLAUDE.md §3)

- [x] **T14. Une file écrite par la v2.5 se rejoue sans perte** (auto : vitest sur
  la montée de la base locale ; pas d'e2e d'appareil réel).
  *Préparation, staging encore en v2.5.1* : sur le téléphone, ouvrir le staging,
  vérifier que la coquille est la v2.5 (pas d'icône « ? » dans la barre), mode
  avion, puis saisir : une partie ; une carte ajoutée à un deck ; un changement
  d'impression ; un transfert entre deux rangements. Ne pas rétablir le réseau, ne
  pas fermer l'application.
  *Déploiement* : depuis `ops/`, dans WSL,
  `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=feat/accueil-guide`
  (le rôle passe R23 par `alembic upgrade head`).
  *Gestes* : rétablir le réseau, ouvrir Synchronisation, attendre la fin,
  accepter « Mettre à jour », rouvrir.
  *Attendu* : la file se vide sans refus ; les quatre saisies sont là ; la ligne
  `sync.batch` du journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  ne porte aucun refus ; la base IndexedDB passe de la version 110 à 120 sans rien
  perdre de la file, des correspondances ni des autres miroirs.
  *Variante, staging déjà sur la branche* : la v2.5 n'y redémarre qu'après
  `uv run alembic downgrade d4b7e2a9c615`, refusé dès qu'une progression de
  tutoriel existe. Se rabattre sur un onglet resté ouvert sur l'ancienne coquille
  s'il en reste un, sinon sur les tests automatiques et sur
  `scripts/sync_report.py` après la mise en production.
  *Relevé du 2026-12-29* : huit opérations saisies hors ligne en v2.5.1
  (`game.create`, `game.update`, `deck_card.upsert`, `deck_card.reprint`, deux
  `inventory.create`, deux `stock.transfer`), rejouées à 16:45 UTC après R23,
  huit appliquées, aucun refus, saisies confirmées à l'écran.

- [x] **T15. Les issues de tutoriel saisies hors ligne** (auto : e2e
  `lot19-tutoriels-sync`, « issues de tutoriel saisies hors ligne… » et « un
  « quitté » saisi sur un appareil qui ne sait pas que le tutoriel est
  terminé… »).
  *Gestes* : sur le téléphone, mode avion ; terminer « Découvrir l'application »
  puis quitter « Ajouter une carte à sa collection » ; rétablir le réseau ;
  ouvrir Synchronisation.
  *Attendu* : au retour du réseau, la file se vide sans refus. Le journal montre
  les `tutorial.record` appliqués ; une issue « quitté » arrivée après un
  « terminé » est acceptée sans rien écrire. Sur le serveur, le compte n'a que
  deux lignes dans `tutorial_progress` (relevé en lecture seule sur le staging).
  *Coché sur tests automatiques (2026-12-29)* : les deux e2e contre un vrai back
  (file vidée, aucun refus, une ligne par tutoriel, « terminé » conservé), qui
  posent les issues dans IndexedDB ; la saisie hors ligne par l'interface est dans
  `tour.test.tsx`.

### Suites

- [x] **T16. Suites complètes** (CI verte de la PR #97 sur la tête de la branche :
  pytest et couverture du back, vitest et planchers du front, CRAP des deux
  couches, Playwright, recensement des `data-testid` contre
  `docs/qa-baselines/testids-v2.6.0.txt`, liens de la documentation). À refaire
  sur la tête de la branche si elle bouge encore.
  *Référence des `data-testid`, 2026-12-29* : `testids-v2.6.0.txt` (1366 lignes) remplace
  celles de la v2.5.1 et des Lots 15 et 19. Contre la première manquent huit
  `home-deck-*`, retirés par D9 du Lot 15 ; contre la seconde, trois `deck-card-*`
  toujours rendus, passés par `CountStepper` et comptés dans la famille `prop`.
  *CI verte sur `a91c3d0`, 2026-12-29*, les quatre jobs : pytest 4033 et 2 `xfail`,
  vitest 3541 sur 212 fichiers, Playwright 204, CRAP sans hausse (pire score du
  front 30), style et débordement.

## Mise en service

1. [x] Commits restants (cette recette, les documents de clôture), CI verte,
   numéro de livraison fixé (V24), `chore(release): vX.Y.Z` (versions de
   `pyproject.toml`, `uv.lock`, `openapi.json`, `package.json`,
   `package-lock.json`), PR sortie du brouillon, fusion.
2. [x] Avant la release : `ops/fetch_backups.sh` pour la copie de la veille, puis
   refaire l'essai de R23 dessus (`compare_db.py snapshot`, `upgrade head` avec
   `DATABASE_URL` pointé sur une copie de travail, `snapshot`, `diff`, descente
   puis remontée) : toutes les tables identiques, intégrité ok. Supprimer la
   copie ensuite.
3. [x] Release sur `main`, notes pour l'utilisateur (l'accueil refait, le centre
   d'aide et les deux tutoriels), puis `ansible-playbook gurchon_hall.yml`. Le
   rôle sauvegarde la base avant de passer R23.
4. [x] Relevés en lecture seule : `/health` rend la nouvelle version ; l'écran
   Compte dit « Application … · Serveur … » ; `alembic current` sur le VPS rend
   `e5c9a1f37b24` ; après la première issue de tutoriel réelle, une ligne
   `sync.batch` porte un `tutorial.record`.
5. [x] Clôture : `docs/CHANGELOG.md`, état actuel de `CLAUDE.md` (révisions,
   tables, opérations, nombre de tests), statut des lots dans `docs/roadmap.md`
   et `docs/README.md`, `decisions.md` des deux lots,
   `docs/reference/deploiement.md`.
6. [ ] Facultatif : `scripts/sync_report.py` les jours suivants, sur le VPS ou
   sur une copie rapatriée (pas de hausse des refus).

*Le 2026-12-30* : PR #97 fusionnée le 2026-12-29 en `93e74bb`, release `v2.6.0`
publiée le même jour à 17:50 UTC sur ce commit. Sa CI est tombée sur un test
instable (`vtesLot19Tutorials.test.tsx`, une lecture du miroir non attendue) ;
corrigé dans `9add8c1`, qui ne touche que ce test et dont les quatre jobs sont
verts. Essai de R23 refait sur la copie de production du 2026-12-29 à 15:03 UTC :
tables identiques, intégrité ok, descente et remontée sans écart.

Staging déployé sur `93e74bb`, puis production déployée sur la release
(`failed=0`, copie `vtes-avant-deploiement-20261229T233535Z.db`, API redémarrée
le 2026-12-29 à 23:36 UTC, soit le 2026-12-30 à 00:36 à Paris). Relevés en
lecture seule : `/health` rend `2.6.0`, la base est à `e5c9a1f37b24`, intégrité
ok et aucune clé étrangère en défaut ; comptes, decks, exemplaires, parties et
journal gardent leur nombre de lignes d'avant (9, 13, 1 051, 3 et 991) ; `GET
/moi/tutoriels` sans session rend 401 ; `release-notes.json` porte la v2.6.0 en
tête et 15 versions, jusqu'à la v1.0.0 ; le script principal passe de 179 à
53 Ko compressé. Étape 4 confirmée par l'utilisateur
le même jour. Premières issues réelles le 2026-12-29 à 23:39 UTC : « Masquer » et
le tour de découverte écarté, deux `tutorial.record` appliqués sans refus. La
descente de R23 n'est donc plus possible en production.

### Retour arrière

Le rôle ne fait que monter (`alembic upgrade head`) : redéployer la v2.5.1 sur
une base à `e5c9a1f37b24` échoue, la v2.5 ne connaît pas cette révision. Il
faut d'abord redescendre, sur le VPS, depuis le code de la nouvelle version :
`uv run alembic downgrade d4b7e2a9c615`. La descente est refusée, avant toute
modification, dès qu'une progression de tutoriel existe ou qu'un
`tutorial.record` est au journal, c'est-à-dire dès la première issue de tutoriel
synchronisée (« Plus tard » compris). Dans ce cas, restaurer la copie d'avant
déploiement (tout ce qui a été saisi depuis est perdu), puis redéployer la
v2.5.1. Un `tutorial.record` resté en file sur un appareil serait refusé en 422
par la v2.5 et isolé par la bissection : le refaire après la remontée.
