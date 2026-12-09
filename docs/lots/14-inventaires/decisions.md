# Décisions : Lot 14, Inventaires et classeurs (v2.0.0)

> Statut : écrit le 2026-12-07 pendant l'étape F ; appliqué le 2026-12-08 (v2.0.0 en production, section « Appliqué le 2026-12-08 »)
> Lot : 14, Inventaires et classeurs (v2.0.0), issue #48
> Voir aussi : [plan.md](plan.md), [recette.md](recette.md), [../../reference/modele-donnees.md](../../reference/modele-donnees.md), [../../reference/sync.md](../../reference/sync.md)

Tranchées pendant le Lot 14 (P1 à P9 tranchées par l'utilisateur le 2026-11-29 à
l'étape A0, avec quatre questions de suivi ; décisions de conception A1 à A10,
précisées par l'architecte à A1 ; écarts et exigences ajoutées à chaque étape de B1
à E). Le plan, les livraisons par étape et le détail des écarts sont dans
[plan.md](plan.md), qui fait foi pour le détail. Ce qui vaut aujourd'hui est dans
`docs/reference/` : modèle, contrat, routes et `/sync`.

À l'écran on parle de **rangements** (classeur, boîte, tiroir) ; dans le code, le
contrat et la base, la ressource s'appelle `inventory`. « Non rangé » est le
rangement réservé de chaque compte, « Tout » la vue de la Collection qui réunit
rangements et decks.

## Tranché

- **Un rangement (P1)** est un ensemble physique de cartes, à un seul niveau.
  Chaque exemplaire possédé est dans exactement un rangement, « Non rangé »
  compris, et le stock d'un compte est la somme de ses rangements. Les decks ne
  sont pas des rangements en base.
- **Genres et symboles (P2, A1).** Quatre genres au choix, `binder`, `box`,
  `drawer` et `other` ; `unsorted` est réservé à « Non rangé ». Chaque rangement a
  un pictogramme et une couleur, pris dans des listes fermées pour un rendu
  identique partout, hors ligne compris. Trente-deux pictogrammes de
  `@phosphor-icons/react` 2.1.10, sans `Stack` ni `Cards`, déjà pris par la
  Collection et les decks ; le genre propose le sien (`notebook`, `package`,
  `dresser`, `cube`) tant que l'utilisateur n'en a pas choisi. Les glyphes de clan
  de krcg sont écartés : leur police ne déclare aucune licence. Les listes sont des
  CHECK nommés, donc un pictogramme de plus demandera une révision.
- **Dix couleurs, écart au plan validé le 2026-11-29.** Le thème Nocturne n'a
  qu'un accent et une rampe neutre, rien à choisir : `neutral`, `violet` (l'accent,
  couleur par défaut) et huit teintes nouvelles, devenues les tokens
  `--color-inventory-<nom>` du design system. Elles servent au trait du
  pictogramme, jamais en aplat, à 4,5:1 au moins sur le fond et la surface (4,7:1
  au plus bas, vérifié par un test). Un `red` choisi pour une boîte n'est pas un
  état d'interface.
- **« Non rangé » (A1)**, un par compte (index unique partiel), stocké sous ce nom.
  Il ne se renomme pas, ne change ni de genre ni de symbole et ne se supprime pas ;
  seules ses notes se modifient. Un nom qui se replie sur « non range » est refusé
  en 409. R20, l'inscription et `manage_accounts.py create` le créent ;
  `check-me` signale un compte sans « Moi » ou sans « Non rangé », et `--fix` crée
  ce qui manque.
- **La Collection en vue « Tout » (P3).** Elle s'ouvre toujours sur « Tout », sans
  sélecteur : le rangement est un filtre, porté par l'adresse
  (`#/collection?rangement=<id>|ref:<uuid>|decks`) pour qu'un lien et le bouton
  retour le gardent. Une ligne reste une carte × langue × extension et regroupe
  ses entrées de tous les rangements ; ce regroupement se fait dans le miroir, ce
  n'est pas une ressource de l'API (A2). La ligne porte le total, puis un symbole
  par rangement et un par deck qui joue des exemplaires réels ; « Non rangé » n'a
  pas de symbole. Le détail s'ouvre au survol et au focus clavier au bureau, à
  l'appui au téléphone. Le filtre par type de carte de bibliothèque lit
  `cardDetails`, se désactive tant que le catalogue local est incomplet et
  disparaît sur la Crypte.
- **Le deck, zone calculée (P4, A3).** Rien ne bouge en base : une carte jouée
  reste comptée dans son rangement et réduit son nombre de libres. À l'écran, le
  deck montre ses exemplaires réels sous un même pictogramme pour tous les decks,
  le rangement d'où il puise montre ce qui reste libre, et la somme vaut le total.
  Les proxies n'apparaissent pas dans la Collection. `deck.inventory_id` est
  obligatoire pour un deck non supprimé, archivé compris, et nul pour un deck
  supprimé, qui ne réserve rien. Au Lot 14 le service pose toujours « Non rangé »,
  et `DeckCreate` comme `DeckUpdate` refusent le champ : jouer une carte d'un
  classeur, c'est la transférer vers « Non rangé » puis l'ajouter au deck.
- **Comptabilité par rangement (A4).** Pour chaque rangement et chaque entrée, les
  exemplaires réels alloués par les decks non supprimés qui y puisent ne dépassent
  pas `quantity_owned`. Le rangement est un paramètre obligatoire, sans défaut, de
  chaque fonction de `services/stock.py`, si bien qu'un oubli échoue au typage ;
  « Non rangé » par défaut ne se résout que dans les routes. L'acquisition depuis
  un deck (Lot 4b) entre dans le rangement du deck. Comme toutes les entrées et
  tous les decks sont sur « Non rangé » après R20, la disponibilité de chaque entrée
  y est la même qu'avant : c'est ce que compare le rapprochement.
- **Le transfert (A5, P5)** est un delta, `POST /stock/transferts` et
  `stock.transfer`, idempotent par le journal comme le versement. Deux
  `stock.upsert` laisseraient la collection fausse si le second était refusé. 409
  au-delà du libre à la source ou du plafond de la destination, 422 pour un même
  rangement comparé après résolution. La destination est créée au besoin ; la
  source vidée est supprimée, et sa note passe à la destination : reprise si la
  destination n'en a pas, ajoutée à la ligne sinon, pas recopiée si identique.
- **Supprimer un rangement plein (P6)** est permis. Le serveur verse chaque entrée
  dans « Non rangé », quantités additionnées sous la même clé et notes rapprochées
  comme au transfert, puis supprime le rangement, en une transaction et une seule
  opération `inventory.delete`. Un dépassement du plafond rend 409 sans rien
  déplacer. La route rend 200 et ce qu'elle a versé (`InventoryDeleteResult`), pas
  204. À l'écran, deux confirmations dans la même feuille, la première annonçant
  ce qui part. Mesuré à B1 : 1000 lignes en 216 ms, 3000 en 724 ms.
- **Gestion (P7, P8)** dans une feuille « Rangements », ouverte depuis la barre de
  la Collection et depuis le filtre, sans handoff de design. Grilles en rangées
  pleines (exigence du 2026-12-03) : 32 pictogrammes en 8 × 4, 10 couleurs en
  5 × 2 ; les libellés des quatre groupes de pictogrammes ne sont donc plus
  rendus, l'ordre de la grille les garde.
- **Feuille d'une ligne et champ « Rangement » (D2).** Un bloc par rangement
  (quantité, notes, libres, « Déplacer… », « Retirer »), les decks qui jouent la
  carte en lecture, « Ajouter dans un autre rangement ». Un `stock.upsert` par bloc
  modifié, aucun sans changement ; une baisse sous ce que jouent les decks est
  refusée avant la file. Après un transfert, la feuille reste ouverte tant que
  « Non rangé » garde un exemplaire de la ligne (exigence du 2026-12-03). Le `+` et
  le `−` d'une ligne visent le rangement filtré, sinon « Non rangé ». La création,
  le versement et Chercher ont un champ « Rangement », « Non rangé » par défaut ou
  le rangement filtré ; dans Chercher il reste masqué tant que le compte n'a que
  « Non rangé », et « Les deux » acquiert dans le rangement du deck.
- **Feuille d'une ligne en vue « Tout », corrigée en recette (F, décisions des
  2026-12-07 et 2026-12-08).** La feuille ne crée plus d'exemplaires sans le
  dire. Dès que la ligne est rangée ailleurs que dans « Non rangé », le bloc du
  haut s'intitule « Exemplaires possédés » et porte le total : c'est le seul
  endroit où l'on en ajoute ou en retire, et ce qu'aucun rangement ne prend reste
  dans « Non rangé ». Monter un autre rangement y prend des exemplaires libres,
  le baisser les y rend, par `stock.transfer` ; on peut donc monter le total puis
  ranger sans enregistrer entre deux, un seul « Enregistrer » envoyant l'entrée de
  « Non rangé » puis les transferts. Le total ne descend pas sous ce qui est rangé
  ailleurs et joué par des decks. En vue filtrée sur un rangement, chaque bloc
  garde son écriture directe. « Ajouter dans un autre rangement » s'ouvre
  plusieurs fois sur la même feuille, un rangement différent par ajout. Le
  transfert s'appelle « Ranger » partout (« Ranger… », « Ranger des cartes
  ici »), à la place de « Déplacer ». Autres retouches de la recette : le nom d'un
  rangement, dans le détail des symboles, filtre la Collection sur lui ; ce
  détail se replie sur un choix, un appui ailleurs ou Échap ; les notes d'une
  entrée sont repliées derrière « Ajouter une note » tant qu'elles sont vides.
- **Contrat (A6) : 77 opérations sur 48 chemins.** `/inventaires` et
  `/inventaires/{id}` sur le patron de `/lieux`, avec trois compteurs en lecture.
  Les routes de `/stock` gardent leurs chemins et prennent `inventory_id` en
  paramètre facultatif, « Non rangé » par défaut : un appel ancien vise l'endroit
  où toute la collection se trouvait avant le lot. `CardCopyCreate` et
  `BundleDeposit` prennent une `InventoryRef` facultative ; une `client_ref`
  envoyée en ligne rend 422, le rangement d'un autre compte 404.
- **`/sync` (A7).** Quatre types, `inventory.create`, `inventory.update`,
  `inventory.delete` et `stock.transfer`. `stock.upsert`, `stock.delete` et
  `bundle.deposit` gagnent une référence de rangement facultative : c'est un écart
  voulu à D4 du Lot 4, pour qu'une opération saisie avant le lot se rejoue sur
  « Non rangé », là où elle aurait porté. `inventory.create` lie sa `client_ref`
  au rangement de même nom replié, sans reprendre le genre ni le symbole reçus, et
  refuse le nom de « Non rangé » en `conflict`. Un rangement supprimé, inconnu ou
  d'un autre compte rend `not_found`. Le journal porte `inventory_id`, celui de la
  destination pour un transfert. Le verdict d'un `stock.upsert` donne désormais
  l'identifiant de « Non rangé » au lieu de `null`. Le Lot 15 changera le rangement
  d'un deck par `deck.update`, sans type nouveau ; le Lot 14b recréera le journal
  s'il met des prêts en file.
- **R20, `af86e280b054` (A8).** Crée `inventory` et un « Non rangé » par compte,
  puis recrée `card_copy` (rangement dans la clé, toutes les entrées dans le « Non
  rangé » de leur compte), `deck` et `sync_operation`, journal recopié ligne à
  ligne. Montée sans garde, rendue hors ligne par `--sql`. La descente est refusée
  avant toute modification dès qu'un compte a un second rangement, qu'une entrée
  ou un deck vise un autre rangement, qu'une opération de rangement est au journal
  ou y a laissé un `inventory_id` hors de « Non rangé », ou qu'un « Non rangé »
  porte une note. Les relations ORM `CardCopy.deck_allocations` et
  `DeckCard.card_copy` sont retirées, puisque la correspondance passe désormais
  par `deck.inventory_id`. 33 tables, vingt révisions.
- **Export du compte en forme 4 (A9)**, accepté le 2026-11-30 : liste
  `inventories` sans identifiant et nom du rangement sur chaque entrée, une même
  carte pouvant y figurer plusieurs fois.
- **Couche hors ligne (A10).** Dexie en deux crans, comme au Lot 4 : la version 9
  ajoute `inventories` et supprime `stock`, la version 10 recrée `stock` sous la
  clé `[inventoryId+cardId+languageCode+cardSetId]` et vide `decks` (pas
  nécessaire, gardé par l'utilisateur le 2026-11-30). La file, les opérations
  tranchées et les références ne bougent pas. `refreshStock` lit `/inventaires`
  puis `/stock` et remplace les deux magasins dans une seule transaction ; contre
  une API d'avant le lot, il échoue sans toucher au miroir. Une opération sans
  rangement vise « Non rangé » et n'écrit pas le champ, si bien que l'empreinte
  d'une opération d'avant le lot ne change pas. Un rangement créé hors ligne se
  lit sous `ref:<uuid>`. Une seule projection (`projectStockLines`) donne pour
  chaque ligne le total, le libre par rangement et l'alloué par deck ; ses zones
  calculées passent par `COMPUTED_ZONE_SOURCES`, où les prêts du Lot 14b
  s'ajouteront. Le cœur générique ne nomme aucun rangement.
- **Écran Synchronisation.** Un sélecteur de rangement (garder, « Non rangé » ou
  un autre, origine et destination pour un transfert) corrige un `not_found` sur
  un rangement supprimé et un `unresolved_client_ref`. Un `inventory.create`
  refusé pour nom réservé se corrige en le renommant. Le libellé d'un refus nomme
  le rangement quand la file garde son nom, sinon il dit « dans le rangement
  supprimé ».
- **Ce que le lot ne fait pas** : aucun deck ne puise ailleurs que dans « Non
  rangé » (Lot 15, #49) ; pas de prêts (Lot 14b, v2.1) ; pas d'import ni d'export
  d'une collection VDB (Lot 16) ; pas de rangement partagé entre comptes (P9,
  réserve d'idées) ni d'emplacement fin dans un classeur. La légalité d'un deck ne
  dépend pas de la provenance des exemplaires.
- **Mises à jour Dependabot embarquées** (5.0, décision du 2026-12-07) : #80
  (back) et #81 (front) entrent dans la branche par une fusion chacune, avant
  `chore(release): v2.0.0`, pour qu'elles se ferment à la fusion du lot dans
  `main` et qu'une seule passe de tests les valide avec le reste.
- **Sondage de version (recette T10, 2026-12-08).** Un onglet du poste resté
  ouvert sur la v1.2.2 n'a pas montré le bandeau de la v2.0.0 en cinq minutes :
  la coquille ne revérifie son service worker qu'au chargement d'une page et une
  fois par heure. À la demande de l'utilisateur, la coquille sonde désormais
  `GET /health` toutes les 5 minutes et revérifie aussitôt, puis chaque minute,
  quand la version du serveur diffère de la sienne (`versionProbe.ts`). Rien
  côté API ni contrat. Le gain ne vaut qu'à la mise à jour suivante : les
  appareils de production en v1.2.2 gardent le délai d'une heure pour passer en
  v2.0.0.
- **`data-testid`** : référence de clôture
  `docs/qa-baselines/testids-lot14-cloture.txt`, 1051 identifiants, aucun disparu.

## Mise en service

C'est la première version qui convertit des données de production, et la première
montée Dexie depuis la v1.2 (8 → 10, affichée 80 → 100 dans le panneau
Application). Le plan de recette et la checklist sont dans [recette.md](recette.md) :

- toute recette se joue en local ou sur le staging, jamais en production ;
- le staging, encore en v1.2.2, reçoit un jeu de départ par script
  (`jeu-de-depart-staging.sql`, relevé par `releve-jeu-de-depart.sql`) et une file
  saisie en mode avion, pour que R20 et la montée d'un appareil aient quelque chose
  à convertir ;
- R20 s'essaie d'abord sur une copie de la production, puis sur le staging, puis
  sur la production ; chaque passage se rapproche ligne à ligne
  (`rapprochement-r20.sql`), sans écart admis ;
- le retour arrière se répète sur le staging avant la production ;
- consigne : aucun second rangement tant qu'un appareil du compte est encore sur
  l'ancienne coquille.

## Limites connues

- **Coquille ancienne contre API nouvelle.** Un appareil resté en Dexie 8
  rafraîchit `GET /stock` sous l'ancienne clé : deux entrées de la même ligne dans
  deux rangements s'y écrasent, et un appui sur le stepper écrirait dans « Non
  rangé » la quantité d'un autre rangement. Aucune garde serveur simple ne
  reconnaît l'ancien client : risque accepté le 2026-11-30, tenu par la consigne
  ci-dessus.
- **Pas de retour arrière par la migration** une fois l'usage commencé : la
  descente de R20 est refusée, et seule la sauvegarde d'avant déploiement ramène
  la v1.2.2, avec la perte de tout ce qui a été saisi depuis.
- **Bandeau de la v2.0.0 sur un onglet en v1.2.2** : jusqu'à une heure après
  l'ouverture de l'onglet, sauf rechargement ; le sondage de version n'existe
  qu'à partir de la v2.0.0.
- **Nom d'un rangement supprimé depuis un autre appareil** : le client ne le
  connaît pas, et le refus dit « dans le rangement supprimé ».
- **« Non rangé » provisoire** : tant que le miroir ne l'a pas reçu, sa clé est
  `id:0` et le transfert depuis ou vers lui est désactivé.
- **Cases de pictogramme au téléphone** : 44 × 44 px en 8 × 4, obtenus en laissant
  la grille empiéter de 14 px de chaque côté sur la marge de la feuille ; aucun
  diviseur de 32 ne tient 44 px dans la largeur utile.
- **Création au nom réservé** : la feuille refuse ce nom avant la file, comme le
  serveur, si bien que son refus par `/sync` et la correction par renommage ne se
  jouent pas à la main ; vitest et `test_lot14_sync.py` les couvrent.
- **e2e sous Windows** : `EPERM` au nettoyage de la base jetable et plantage d'un
  worker Chromium, rejoués verts ; un run ne vaut que s'il compte 122 tests.
- **Tests de référence** : `backend/tests/test_lot14_contract.py`,
  `test_lot14_inventories.py`, `test_lot14_sync.py`, section « Lot 14 » de
  `test_migrations.py` et la matrice `test_lot6_authorization_matrix.py` ; côté
  client `vtesLot14Db`, `vtesLot14Lines`, `vtesLot14Operations`,
  `vtesLot14Overlay`, `stockLinesModel`, `inventoriesModel`, `inventorySymbol`,
  `stockInventories`, `stockLineSheet`, `searchInventory`,
  `syncInventoryCorrection` et `lot14LabelsAndCorrections` ; e2e
  `lot14-inventaires` aux deux largeurs contre le vrai back ; captures de
  `docs/qa-baselines/lot14-e/`.

## Appliqué le 2026-12-08

Mise en service de la v2.0.0, étape F ; checklist et relevés complets dans
[recette.md](recette.md), recette allégée à treize tests le 2026-12-08.

- **En local (T1 à T5)** : feuille d'une ligne et rangements au téléphone corrigés
  pendant la recette (note de « Non rangé » jamais perdue, refus d'un nom au statut
  d'alerte), puis rejoués ; pytest complet, 3470 verts et 2 `xfail`.
- **Sur une copie de la production (T6 à T8)** : R20 en 2,8 s, 7 comptes, 189 entrées,
  rapprochement à 0 ; Collection et lectures identiques à la production ; un
  classeur de 126 lignes rempli puis supprimé sans perte ; descente refusée.
- **Sur le staging (T9 à T13)** : montée depuis la v1.2.2 avec jeu de départ et
  file en attente, rapprochement à 0 et relevé identique ; file du téléphone
  rejouée sans refus ; parcours hors ligne d'un classeur ; retour arrière répété
  (copie restaurée, v1.2.2 redéployée, `inventory.create` en file refusé en 422
  sans bloquer le reste, coquille v1.2.2 ouverte sur une base Dexie 10), puis R20
  rejouée, rapprochement à 0.
- **Sondage de version** ajouté pendant la recette (T10, `fd815b2`) : bandeau en
  moins de 2 minutes au retour arrière du staging, contre une heure au plus avant.
- **PR #82 fusionnée par commit de fusion, tag `v2.0.0` sur `fad8743`**, release
  « Latest » ; staging sur `main`, scénario court sans refus.
- **Production** : `--tags backend` puis `--tags frontend` ; R20 appliquée,
  rapprochement de la copie d'avant déploiement et de la copie prise avant toute
  saisie à 0 (7 comptes, 189 entrées), `check-me` sans `--fix` sans écart, journal
  sans erreur. Tous les appareils de l'utilisateur passés en 2.0.0, Collection
  bonne ; la consigne sur le second rangement est levée.
- **Suites à la fusion** (CI de la PR #82) : pytest 3470 et 2 `xfail`, vitest 2300
  sur 136 fichiers, Playwright 122 ; recensement de 1051 `data-testid`, aucun
  disparu.
