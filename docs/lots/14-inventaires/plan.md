# Lot 14, Inventaires et classeurs (v2.0.0) : plan d'implémentation

> Statut : proposé le 2026-11-29, P1 à P9 tranchés le même jour (A0)
> Lot : 14, Inventaires et classeurs (v2.0.0), issue #48
> Voir aussi : [../a-venir/inventaires-plan.md](../a-venir/inventaires-plan.md), [../04-inventaire/plan.md](../04-inventaire/plan.md), [../../roadmap.md](../../roadmap.md)

Statut : **proposé le 2026-11-29, P1 à P9 tranchés par l'utilisateur le même
jour, avant tout code.** Rédigé sur la branche `lot14-inventaires`, ouverte
depuis `main` à `2e22287` (réorganisation de la documentation, PR #79), après
la v1.2.2 en production depuis le 2026-11-28 sur `e68a3a7`. La période de
retours d'usage (V5) est close par la demande de l'utilisateur, le
2026-11-29, d'ouvrir le Lot 14. **A1 confiée à l'architecte-contrat le même
jour et livrée le même jour** (cf. « Livré à A1 »).

La conception de départ est celle de `docs/lots/a-venir/inventaires-plan.md`
(P1 à P9, A1 à A11), écrite le 2026-11-03 pour un lot unique puis répartie le
2026-11-17 entre les Lots 14 à 17 et les suggestions. Les réponses de A0 s'en
écartent sur trois points, qui changent l'écran plus que la base : la
Collection s'ouvre sur « Tout » et montre sur chaque ligne où sont les cartes,
un deck s'y affiche comme un rangement de plus, et supprimer un rangement
rend ses cartes à « Non rangé » au lieu d'être refusé. Les décisions A1 à A10
sont des décisions de conception que l'architecte-contrat et les agents de
couche reprendront ou amenderont dans ce fichier. La forme suit
`docs/lots/13-partage/plan.md`.

## Vocabulaire

À l'écran, on parle de **rangements** (classeur, boîte, tiroir…) ; dans le
code, le contrat et la base, la ressource s'appelle `inventory`, comme le
prévoyaient la feuille de route et l'issue #48. « Non rangé » est le rangement
réservé qui reçoit toute carte sans rangement ; « Tout » est la vue de la
Collection qui réunit tous les rangements et les decks.

## Portée

La feuille de route (`docs/roadmap.md`, point 17) donne au lot cinq sujets,
précisés par A0 :

1. une ressource **rangement**, privée au compte, avec un rangement réservé
   « Non rangé » toujours présent (patron du « Moi » du Lot 7), un genre, un
   symbole et une couleur choisis par l'utilisateur ;
2. le rangement **dans la clé de `card_copy`**, de la base jusqu'au miroir
   Dexie, et `deck.inventory_id` posé par la même révision, fixé à
   « Non rangé » pour tous les decks ;
3. la **comptabilité du stock par rangement** ;
4. la **Collection en vue « Tout »**, chaque ligne portant les symboles des
   rangements et des decks où sont ses exemplaires, des filtres par rangement
   et par type de carte, la gestion des rangements et le **transfert**
   d'exemplaires de l'un à l'autre, hors ligne ;
5. la **migration de données de production**, la première du projet qui
   convertit les données réelles d'un compte.

Ce que le lot ne fait pas :

- aucun deck ne puise ailleurs que dans « Non rangé » : choisir ou changer le
  rangement d'un deck, le picker lu dans ce rangement et « Prendre au stock »
  sont au Lot 15 (#49). D'ici là, jouer une carte d'un classeur, c'est la
  transférer vers « Non rangé » puis l'ajouter au deck ;
- pas de suivi des prêts : décidé à A0, il fait un lot à lui, le **Lot 14b**
  (v2.1), juste après celui-ci (P2) ;
- pas d'import ni d'export d'une collection VDB (Lot 16), pas de liste des
  manques ni de checklist d'assemblage (Lot 17), pas de suggestions ;
- pas de rangement partagé entre comptes (P9), pas d'emplacement fin dans un
  classeur (page, pochette), pas de liste de souhaits ;
- la légalité d'un deck ne change pas : elle porte sur la composition et le
  catalogue, jamais sur la provenance des exemplaires.

### État de départ relevé le 2026-11-29

Production : v1.2.2 servie sur `gurchon.spigushe.com`, base à la tête
`f7a3c9e1b5d2` (R19). Le contenu réel de la collection de production n'est
pas relevé ici : il le sera en lecture seule à A1, sur une copie tirée par
`scripts/compare_db.py backup`, pour dimensionner l'essai de migration.

Base de données (`docs/reference/modele-donnees.md`) : 32 tables, dix-neuf
révisions. Ce que le lot touche :

- `card_copy` a pour clé (`user_id`, `card_id`, `language_code`,
  `card_set_id`), sans clé technique (D1 du Lot 4), une clé étrangère
  composite vers `card_printing` et le CHECK `quantity_owned_positive`
  (`backend/app/models/collection.py`) ;
- `deck` porte l'unicité `uq_deck_id_user_id`, cible des clés composites ;
  `deck_card` et `deleted_deck_card` ne dépendent pas de `card_copy` depuis
  `f3a91c47b2de` (ligne de deck sans entrée de collection), à revérifier à A1
  puisque `card_copy` sera recréée ;
- `sync_operation` journalise `deck_id` et les quatre identifiants du Lot 7 ;
  son CHECK sur le type énumère vingt valeurs (`SyncOperationType`,
  `backend/app/models/enums.py`). L'élargir oblige à recréer le journal,
  comme à R10.

Services : `backend/app/services/stock.py` expose `allocated_real`,
`proxies_allocated`, `list_stock`, `get_copy`, `create_copy`, `update_copy`,
`delete_copy` et `deposit_bundle`, tous par compte ; `services/decks.py`
appelle `allocated_real` pour la comptabilité et l'acquisition depuis un deck
(Lot 4b).

Contrat : 71 opérations sur 45 chemins. La collection tient en cinq
opérations sur `/stock` et `/stock/{card_id}/{language_code}/{card_set_id}`,
plus `POST /bundles/{bundle_id}/stock` (`docs/reference/routes.md`).

Côté client :

- Dexie en est à la version 8 (`frontend/src/offline/vtes/db.ts`) ; `stock`
  a pour clé `[cardId+languageCode+cardSetId]`. IndexedDB ne change pas la
  clé d'un magasin existant : le Lot 4 l'a fait en deux crans (versions 3
  et 4), ce lot fera de même ;
- la Collection (`features/stock/StockPage.tsx`, `StockList.tsx`) a une
  ligne par entrée carte × langue × extension, une recherche, un filtre de
  catégorie en onglets, et une feuille de filtres (langue, extension, possédé
  ou à 0, tri) ;
- trois chemins écrivent dans la collection : la Collection (`StockForm.tsx`,
  `BundleDeposit.tsx`), l'ajout depuis Chercher
  (`features/search/addOperation.ts`) et les corrections de l'écran
  Synchronisation (`features/sync/collectionCorrection.ts`,
  `CorrectionForm.tsx`) ;
- la disponibilité se lit dans `offline/vtes/overlay.ts` et dans deux hooks
  de deck, `features/decks/useAvailableStock.ts` et
  `useDeckStockAvailability.ts`. Au Lot 14 ils restent sur « Non rangé »,
  mais ils doivent le nommer ;
- les références client des créations hors ligne passent par
  `offline/vtes/references.ts` (decks, puis joueurs, lieux, tournois et
  parties au Lot 7).

Chiffres de départ (CLAUDE.md, clôture de la v1.2.2) : 3293 tests backend
(2 `xfail`), 2040 tests vitest sur 120 fichiers, 112 e2e Playwright (9
`chromium`, 57 `real-backend`, 4 `desktop`, 42 `desktop-real-backend`),
recensement des `data-testid` dans
`docs/qa-baselines/testids-v1.2.2-cloture.txt`, références CRAP de
`docs/qa-baselines/crap/`.

## Propositions tranchées par l'utilisateur (A0)

Proposées le 2026-11-29 et tranchées le même jour, en deux temps : les
réponses de l'utilisateur à P1 à P9, puis quatre questions de suivi sur ce
que ces réponses changeaient au modèle (deck comme rangement, prêts, nom du
rangement réservé, forme des symboles), où la recommandation a été retenue
chaque fois. Chaque point garde la réponse, puis ce que le plan en fait.

| Point | Sujet | Décision |
| --- | --- | --- |
| P1 | ce qu'est un rangement | une collection = un stock réparti en rangements, plus les decks ; autant de classeurs, boîtes, tiroirs qu'on veut |
| P2 | genres, symboles, prêts | `binder`, `box`, `drawer`, `other` ; un pictogramme et une couleur choisis pour chaque rangement ; les prêts au **Lot 14b** |
| P3 | Collection | « Tout » par défaut, symboles des rangements sur chaque ligne, détail au survol, filtres par rangement et par type de carte |
| P4 | deck et carte jouée | le deck s'affiche comme un rangement à symbole propre, **calculé** à partir de ses lignes, sans rien déplacer en base |
| P5 | source vidée par un transfert | supprimée de l'origine |
| P6 | supprimer un rangement | permis après double confirmation, son contenu va dans « Non rangé » |
| P7 | gestion des rangements | une feuille « Rangements » ouverte depuis la Collection |
| P8 | handoff de design | non |
| P9 | partage entre comptes | non ; reste dans la réserve, priorité basse tant que les retours d'usage ne le demandent pas |

### P1. Qu'est-ce qu'un rangement ?

Réponse : « une collection comporte un stock (suivi via un inventaire) et des
decks (proxy ou pas, total ou partiel). Il peut y avoir un ou plusieurs
classeurs, une ou plusieurs boîtes, un ou plusieurs tiroirs selon les
préférences de chacun. »

Le plan en fait : un rangement est un ensemble physique de cartes, à un seul
niveau. Chaque exemplaire possédé est dans exactement un rangement, « Non
rangé » compris ; le stock d'un compte est la somme de ses rangements. Les
decks ne sont pas des rangements en base : ils consomment des exemplaires
d'un rangement (P4).

### P2. Genres, symboles et prêts

Réponse : les quatre genres proposés, avec la possibilité de choisir le
symbole de chaque rangement créé, pour personnaliser son organisation et
s'y retrouver plus vite. Ajouter un suivi de ce qu'on prête et de ce qu'on
nous prête (à qui ou de qui, date du prêt, détail, date de retour effective,
commentaires), simple ou détaillé selon les besoins.

Suivi du 2026-11-29 : le symbole est un **pictogramme et une couleur**, pris
dans des listes fermées (une trentaine de pictogrammes de l'application, les
couleurs du thème), pour un rendu identique sur tous les appareils, hors
ligne compris, en clair comme en sombre. Les prêts vont au **Lot 14b**
(v2.1), juste après ce lot.

Le plan en fait : les genres des rangements créés par l'utilisateur sont
`binder` (classeur), `box` (boîte), `drawer` (tiroir, cité en P1) et
`other` ; le rangement réservé porte le genre `unsorted`, qui ne se choisit
pas. Le genre donne le pictogramme proposé par défaut et l'ordre d'affichage ;
l'utilisateur change ensuite pictogramme et couleur à sa guise. Le Lot 14 ne
crée rien pour les prêts, mais le Lot 14b est attendu sur le même patron que
les decks (P4) : un prêt sortant serait une zone calculée à symbole propre,
dont les exemplaires ne sont plus libres.

### P3. Que montre la Collection ?

Réponse : « Tout » par défaut, avec sur chaque ligne les symboles des
rangements de la carte ; au survol d'un symbole, le détail. Des filtres par
rangement, par type de carte, etc., pour chercher et s'organiser.

Le plan en fait :

- la Collection s'ouvre toujours sur « Tout » ; aucun sélecteur en tête, le
  rangement devient un **filtre**, dans la feuille de filtres et dans
  l'adresse (`#/collection?rangement=<id>`), pour qu'un lien et le bouton
  retour le gardent ;
- une ligne reste une carte × langue × extension, comme aujourd'hui, et
  réunit tous ses rangements. Elle porte le total possédé et, à la suite, un
  symbole par rangement qui en contient et un symbole par deck qui en joue
  des exemplaires réels (P4). Les cartes de « Non rangé » n'ont pas de
  symbole ;
- au bureau, le survol d'un symbole montre son nom et son nombre
  (« Classeur Échanges : 2 libres ») ; au téléphone, où le survol n'existe
  pas, un appui sur la zone des symboles ouvre le même détail ;
- filtres nouveaux : rangement (« Non rangé », chaque rangement, « Dans un
  deck »), et type de carte de bibliothèque à côté de l'onglet de catégorie
  existant. Filtré sur un rangement, l'écran montre les lignes qui y ont des
  exemplaires et met en avant leur nombre dans ce rangement.

### P4. Une carte jouée, et le deck comme rangement

Réponse : une carte jouée va dans le deck correspondant, qui devient une zone
de rangement comme une autre, avec un symbole spécifique, sans changer la vue
« Tout ».

Suivi du 2026-11-29 : le deck est une **zone calculée**. Rien ne bouge en
base : une carte mise dans un deck reste comptée dans son rangement et réduit
seulement le nombre d'exemplaires libres, comme aujourd'hui. À l'écran, le
deck montre ses exemplaires réels, et le rangement d'où il puise ne montre que
ce qui reste libre ; la somme des nombres d'une ligne reste le total possédé.

Le plan en fait : un même pictogramme pour tous les decks, le détail nommant
chacun (« Deck Banu Princes : 2 joués »). Les proxies ne sont pas des
exemplaires possédés et n'apparaissent pas dans la Collection. Au Lot 14 tous
les decks puisent dans « Non rangé », donc c'est lui qui affiche les
exemplaires libres moins ceux des decks. Ajouter une carte à un deck ne
demande aucun transfert.

### P5. Une source vidée par un transfert

Réponse : une ligne du stock d'origine qui tombe à zéro est supprimée de
l'origine.

Le plan en fait : suppression sans exception, note comprise. Une note n'est
pas perdue pour autant : si l'entrée de destination n'en a pas, elle la
reprend ; si elle en a une, la note de la source s'y ajoute à la ligne. Le
même rapprochement vaut pour la suppression d'un rangement (P6).

### P6. Supprimer un rangement

Réponse : possible après double confirmation que le contenu sera déplacé
dans « Tout » sans être supprimé, pour réorganiser la collection sans perdre
de cartes.

Suivi du 2026-11-29 : « Tout » est une vue, pas un endroit ; les cartes vont
dans le rangement réservé **« Non rangé »**, sans symbole, ni renommable ni
supprimable, où entre toute la collection actuelle à la migration.

Le plan en fait : la suppression n'est plus refusée pour un rangement plein.
Le serveur verse chaque entrée dans « Non rangé » (quantités additionnées sous
la même clé, notes rapprochées comme en P5), puis supprime le rangement, dans
une seule transaction et une seule opération `inventory.delete`, hors ligne
comme en ligne. La double confirmation est à l'écran : une première feuille
annonce ce qui part (« 143 exemplaires sur 58 lignes iront dans Non rangé »),
une seconde demande « Supprimer le classeur Échanges ». Au Lot 15, un deck qui
puisait dans ce rangement passera à « Non rangé » dans la même transaction ;
au Lot 14 le cas n'existe pas.

### P7. Où se gèrent les rangements ?

Réponse : suivre la recommandation, adaptée aux réponses précédentes.

Le plan en fait : une feuille « Rangements » ouverte depuis un bouton de la
barre de la Collection et depuis le filtre par rangement : liste avec
symboles et compteurs, création, renommage, genre, pictogramme, couleur,
notes, suppression en deux temps (P6). Feuille au téléphone, panneau au
bureau, sur le patron du carnet du Lot 7. « Non rangé » y figure en tête, avec
ses compteurs, sans action.

### P8. Faut-il un handoff de design ?

Réponse : non. Les écrans s'appuient sur les composants existants (puces,
feuilles, carnet, tableau de la Collection) ; le choix du pictogramme et de la
couleur est une grille dans la feuille du rangement.

### P9. Un rangement peut-il être partagé entre comptes ?

Réponse : non, l'idée reste dans la réserve d'idées de `docs/roadmap.md`, à
priorité basse tant que les retours d'usage ne la demandent pas.

## Décisions de conception proposées

### A1. La table `inventory`

`id` (`AUTOINCREMENT`, comme les tables du Lot 7), `user_id`, `name` (unique
par compte après rognage), `kind` (enum fermé `InventoryKind` : `unsorted`,
`binder`, `box`, `drawer`, `other`), `icon` et `color` (enums fermés
`InventoryIcon` et `InventoryColor`, listes arrêtées à A1 avec les
pictogrammes et les couleurs du design system, nuls pour `unsorted`), `notes`,
`created_at`, `updated_at`. Une unicité (`id`, `user_id`) sert de cible aux
clés étrangères composites, sur le patron de `uq_deck_id_user_id`. Un index
unique partiel sur `user_id` quand `kind = 'unsorted'` garantit un seul
« Non rangé » par compte, comme `ux_player_is_me`. Les enums suivent la
convention des CHECK nommés : ajouter un pictogramme plus tard demandera une
révision, ce qui est le prix d'une liste fermée.

« Non rangé » ne se renomme pas, ne change ni de genre ni de symbole et ne se
supprime pas ; seules ses notes se modifient. Il est créé par la migration
pour chaque compte existant, par `POST /inscription` et par
`manage_accounts.py create` ; `check-me` vérifie aussi sa présence et le
recrée au besoin, ou une sous-commande voisine fait ce travail (choix de
l'architecte).

### A2. Le rangement dans la clé de `card_copy`

La clé devient (`user_id`, `inventory_id`, `card_id`, `language_code`,
`card_set_id`), avec une clé étrangère composite (`inventory_id`, `user_id`)
vers `inventory`. Toujours pas de clé technique (D1 du Lot 4) : le client hors
ligne désigne une entrée par des valeurs qu'il connaît. `user_id` reste en
tête, la clé primaire sert d'index aux lectures par compte.

La ligne de la Collection (P3) réunit plusieurs entrées : c'est un
regroupement côté client, dans le miroir, et non une ressource de l'API.

### A3. `deck.inventory_id`, fixé à « Non rangé »

`deck.inventory_id`, clé étrangère composite (`inventory_id`, `user_id`) vers
`inventory`, obligatoire pour un deck non supprimé (archivé compris), NULL
pour un deck supprimé : un deck supprimé ne réserve rien (Lot 2). Un CHECK lie
les deux colonnes (`inventory_id` nul si et seulement si `deleted_at` est
posé). Index sur `deck (user_id, inventory_id)`.

Au Lot 14, le service pose toujours « Non rangé » : à la création d'un deck, à
la duplication, à l'import VDB, depuis une page publique. `DeckRead` expose
`inventory_id` en lecture ; `DeckCreate` et `DeckUpdate` ne l'acceptent pas
encore. `deck_card` ne change pas : la somme des allocations passe par une
jointure sur `deck`.

Le Lot 15 changera le rangement d'un deck par `PATCH /decks/{id}` et
`deck.update` (A5 du plan Inventaires), sans type `/sync` nouveau. Si
l'architecte juge qu'il lui en faut un, sa valeur entre dans le CHECK de R20
dès ce lot, pour ne recréer le journal qu'une fois (précédent de R10). P4
pose aussi une question au Lot 15, à trancher à son ouverture : un deck qui
puise dans un rangement précis, ou un deck qui prend ses cartes « dans Tout »
en retenant pour chaque exemplaire le rangement d'où il vient.

### A4. La comptabilité du stock par rangement

> Pour chaque compte, chaque rangement et chaque entrée de ce rangement
> (carte × langue × extension), la somme des exemplaires réels
> (`quantity - proxy_quantity`) alloués par les decks non supprimés qui
> puisent dans ce rangement, archivés compris, ne dépasse pas
> `quantity_owned`.

Toutes les fonctions de `services/stock.py` prennent le rangement en
paramètre obligatoire, sans valeur par défaut, comme le compte au Lot 6 : un
oubli doit échouer au typage. `acquired_quantity` (Lot 4b) crée ou incrémente
l'entrée dans le rangement du deck, donc « Non rangé » au Lot 14. Une ligne
tout-proxy n'exige toujours aucune entrée.

Le nombre affiché pour un rangement (P3, P4) est son disponible, possédé moins
alloué ; celui d'un deck est son alloué réel. Les deux viennent de la même
projection, côté serveur comme dans le miroir.

Conséquence utile pour la mise en service : puisque tous les decks puisent
dans « Non rangé » et que toutes les entrées y sont rattachées, la
disponibilité de chaque entrée est la même avant et après R20. C'est ce que
compare l'étape F.

### A5. Le transfert

`POST /stock/transferts` et un type `/sync` `stock.transfer` : source,
destination, carte, langue, extension, quantité. C'est un **delta**, comme
`bundle.deposit`, et non un état complet : deux `stock.upsert` successifs
laisseraient la collection fausse si le second était refusé. L'idempotence
vient du journal (`operation_id`), comme pour le versement.

Refus en 409 (`conflict` par `/sync`) si la quantité dépasse le disponible à
la source : on ne transfère pas une carte jouée dans un deck. Refus en 422 si
source et destination sont le même rangement. La destination est créée au
besoin ; la source vidée est supprimée et sa note rapprochée (P5).

### A6. Contrat d'API

- `/inventaires` (`GET`, `POST`) et `/inventaires/{id}` (`GET`, `PATCH`,
  `DELETE`), sur le patron de `/lieux`, avec des compteurs en lecture
  (entrées, exemplaires, decks qui y puisent) ;
- `DELETE /inventaires/{id}` verse le contenu dans « Non rangé » (P6) et rend
  ce qu'il a versé (lignes, exemplaires) ; seul « Non rangé » est refusé
  (409) ;
- `/stock` garde ses chemins. Les routes par clé prennent `inventory_id` en
  paramètre de requête **facultatif**, « Non rangé » par défaut ;
  `GET /stock` sans filtre rend tous les rangements, chaque ligne portant son
  `inventory_id`, et accepte un filtre `inventory_id` ;
- `CardCopyCreate` et `BundleDeposit` gagnent une `InventoryRef`
  facultative, `{"inventory_id": n}` ou `{"client_ref": "…"}`, comme les
  références du Lot 7 (`backend/app/schemas/refs.py`) ; une `client_ref`
  envoyée à une route en ligne rend 422 ;
- `POST /stock/transferts` (A5) ;
- `/inventaires` entre dans `API_ROUTE_PREFIXES`
  (`frontend/src/offline/apiRoutes.ts`) ; un rangement d'un autre compte rend
  404 ; la matrice d'autorisation (`test_lot6_authorization_matrix.py`)
  s'étend aux six opérations nouvelles.

Le contrat passerait de 71 opérations sur 45 chemins à 77 sur 48, à recompter
à A1. Un paramètre facultatif plutôt que des chemins neufs garde un appel
ancien sur « Non rangé », là où toute la collection se trouve avant le lot.

### A7. `/sync` et le journal

Quatre types de plus : `inventory.create`, `inventory.update`,
`inventory.delete`, `stock.transfer`. Les types qui touchent la collection
(`stock.upsert`, `stock.delete`, `bundle.deposit`) gagnent une référence de
rangement **facultative**, « Non rangé » par défaut. C'est l'écart voulu avec
le Lot 4 (D4, « pas de compatibilité avec l'ancienne file ») : la base
contient de vraies données, et un téléphone peut avoir une file en attente au
moment de la mise en service. Une opération saisie avant le lot se rejoue sur
« Non rangé », là où elle aurait porté.

`sync_operation` gagne `inventory_id`, sur le patron de `deck_id` ; la
référence client de rangement devient un genre de plus dans
`services/refs.py` et `offline/vtes/references.ts`. `inventory.create` lie sa
`client_ref` au rangement existant quand le nom existe déjà, comme
`player.create` et `venue.create` (P5 du Lot 7). `SyncResourceRef` porte
`inventory_id` pour les opérations `stock.*` et `inventory.*`.

Une opération qui vise un rangement supprimé entre-temps (par un autre
appareil) est refusée en `not_found`, et l'écran Synchronisation propose de la
corriger vers un autre rangement, comme une opération de collection refusée
aujourd'hui.

`docs/reference/sync.md` reçoit une section « Lot 14 » dans la même PR
(CLAUDE.md §11).

### A8. La migration R20, « inventaires »

Sur la forme de R9 à R11 (renommage puis recréation à la main, hors mode
batch, montée rendue hors ligne par `--sql`) :

1. crée `inventory` et insère « Non rangé » pour chaque compte de
   `user_account` ;
2. recrée `card_copy` avec `inventory_id` dans sa clé, chaque ligne rattachée
   au « Non rangé » de son compte ;
3. ajoute `deck.inventory_id`, renseigné à « Non rangé » pour tout deck non
   supprimé, NULL pour les autres, puis pose le CHECK ;
4. recrée `sync_operation` avec `inventory_id` et le CHECK élargi aux quatre
   types, le journal recopié ligne à ligne comme à R10.

Descente refusée (`RuntimeError`, avant toute modification) dès qu'un compte
a un second rangement, qu'une entrée est hors de « Non rangé » ou qu'une
opération de rangement figure au journal. Sinon la descente retire les
colonnes et la table. Le modèle passe à 33 tables et vingt révisions.

La révision s'essaie sur une copie de la base servie avant la production
(CLAUDE.md §6). Les deux migrations du Lot 4 qui refusent de tourner sur des
tables pleines (piège du 2026-09-29) ne sont pas en cause : la production est
déjà au-delà.

### A9. Comptes, export et lectures transverses

- `POST /inscription` et `manage_accounts.py create` créent « Non rangé »
  dans la même transaction que le compte ;
- l'export complet du compte (Lot 12, `services/account_export.py`) exporte
  `inventory` et le rangement de chaque entrée ; le test qui échoue sur toute
  table à `user_id` non exportée le rappellera ;
- `scripts/compare_db.py` apprend à rapprocher deux relevés dont la clé de
  `card_copy` diffère (avant et après R20), ou l'étape F écrit la requête de
  rapprochement à part (choix de l'agent devops) ;
- toute lecture qui somme les exemplaires d'un compte est recensée à B1
  (Atelier, compteurs d'onglets, « dans N decks », bilan) : le rangement en
  paramètre obligatoire les fait échouer au typage côté back.

### A10. Couche hors ligne

- Dexie en deux crans. Version 9 : ajoute `inventories` (clé `id`) et
  supprime `stock`. Version 10 : recrée `stock` avec la clé
  `[inventoryId+cardId+languageCode+cardSetId]` et vide `decks`, qui gagne
  `inventoryId`. Les magasins du cœur (file, opérations tranchées) ne
  bougent pas : la file en attente survit à la montée, et les miroirs vidés se
  rechargent au prochain rafraîchissement ;
- une opération de la file sans référence de rangement vise « Non rangé »,
  dans la surcouche comme sur le serveur ;
- une projection unique donne, pour chaque ligne carte × langue × extension,
  le total possédé, le disponible par rangement et l'alloué réel par deck
  (P3, P4) ; les hooks de deck en lisent le disponible du rangement du deck ;
- surcouche du transfert, de la création, de la modification et de la
  suppression d'un rangement (versement dans « Non rangé » compris) ; un
  rangement créé hors ligne porte une référence client jusqu'à sa
  synchronisation ;
- le filtre par type de carte lit le type dans le miroir du catalogue, à
  vérifier à C1 (`cards` ou `cardDetails`) ;
- libellés de l'écran Synchronisation pour les quatre types, et corrections
  d'une opération de collection refusée (`collectionCorrection.ts`) qui
  gardent ou changent son rangement ;
- le cœur générique (`core/`, `react/`) ne nomme aucun rangement.

### Précisé et amendé à A1 (2026-11-29)

Ce que l'architecte a tranché en écrivant le modèle et le contrat, et les trois
points où il s'écarte des décisions ci-dessus.

**Pictogrammes (A1, P2).** Trente-deux valeurs de `InventoryIcon`, prises dans
la bibliothèque d'icônes de l'application, `@phosphor-icons/react` 2.1.10 (nom
du composant en `snake_case`, chaque nom vérifié dans le paquet installé), en
quatre groupes, dans l'ordre de la grille : seize contenants (`notebook`,
`books`, `book_open`, `folder`, `archive`, `package`, `cube`, `tray`,
`dresser`, `lockers`, `toolbox`, `treasure_chest`, `vault`, `briefcase`,
`suitcase`, `backpack`), trois lieux (`house`, `desk`, `storefront`), trois
échanges (`handshake`, `tag`, `gift`) et dix marques (`star`, `heart`,
`crown`, `trophy`, `sword`, `shield`, `skull`, `drop`, `moon`, `flame`).
`Stack` (la Collection dans la barre d'onglets) et `Cards` (les decks, donc le
symbole du deck vu comme zone calculée, P4) sont exclus exprès. Les glyphes de
clan des polices krcg ont été écartés : `vtes-clans.otf` ne déclare aucune
licence (`docs/design/nocturne/README.md`), et une liste fermée de pictogrammes
de l'application suffit au besoin de P2. Pictogramme par défaut du genre :
`notebook` (classeur), `package` (boîte), `dresser` (tiroir), `cube` (autre).

**Couleurs (A1, P2) : écart au plan.** Le plan parlait des « couleurs du
thème » ; le thème Nocturne n'en a pas à choisir : un seul accent, une rampe
neutre, et la règle « pas d'état danger rouge ». `InventoryColor` arrête donc
dix noms de teinte : `neutral` (`color-neutral-300`), `violet` (rampe de
l'accent, couleur par défaut), et huit teintes nouvelles, `blue`, `cyan`,
`green`, `yellow`, `orange`, `red`, `pink`, `brown`. Le contrat ne porte que le
nom. **Validé par l'utilisateur le 2026-11-29, avec la liste des
pictogrammes ci-dessus** : ces huit teintes deviennent à D1 des tokens du
design system (`--color-inventory-<nom>`), en trait de pictogramme lisible sur
`color-bg` et `color-surface` (4,5:1 au moins), jamais en aplat ; un `red`
choisi par l'utilisateur pour une boîte n'est pas un état d'interface, et
c'est la première couleur hors de l'accent, acceptée comme telle.
« En clair comme en sombre » ne se pose pas : l'application n'a qu'un thème
sombre.

**Contraintes de `inventory` (A1).** Un pictogramme et une couleur sont
obligatoires pour tout rangement autre que « Non rangé » et interdits pour lui
(deux CHECK) ; le serveur pose ceux du genre et `violet` quand la création les
omet, si bien que la Collection n'a jamais de rangement sans symbole. Le nom
(80 caractères, rogné par le schéma) est unique par compte en base ; le service
compare en plus sans casse ni accents (`fold_text`), comme pour les lieux et
les adversaires. « Non rangé » est stocké sous ce nom, qu'aucun autre rangement
ne peut donc prendre.

**`check-me` (A1).** C'est la même commande qui vérifiera aussi « Non rangé »
(et le créera avec `--fix`), plutôt qu'une sous-commande voisine : un compte
sans l'un ou sans l'autre relève du même contrôle d'après mise en service. À
écrire à B1. En attendant, `inventories.get_or_create_unsorted` le recrée au
besoin lors d'une écriture, sur le patron de `get_or_create_me`.

**Relations ORM (A2, A3) : écart.** `CardCopy.deck_allocations` et
`DeckCard.card_copy` sont retirées : depuis R20, la correspondance passe par
`deck.inventory_id`, et aucun service ne les lisait.

**Contrat (A6).** `DELETE /inventaires/{id}` rend 200 et
`InventoryDeleteResult` (`unsorted_inventory_id`, `moved_entries`,
`moved_copies`), pas 204. `POST /stock/transferts` rend `StockTransferResult`
(`source`, nulle si le transfert l'a vidée, et `destination`). Le 422 « même
rangement » de `StockTransfer` ne compare que les deux désignations reçues ; un
identifiant et une référence client qui désignent le même rangement sont à
refuser par le service (B1, B2). Comptes : 77 opérations sur 48 chemins, comme
prévu.

**`/sync` (A7) : écart.** Les quatre types sont joints à l'union dès A1 (au
Lot 7, ils ne l'avaient été qu'à B3), pour que le client généré les porte quand
C1 commencera ; en contrepartie, `POST /sync` refuse en 501 tout lot qui en
contient un ou qui désigne un rangement, sans rien journaliser, jusqu'à B2, et
le client les exclut de `VtesOperation` jusqu'à C1. `stock.transfer` touche une
entrée : son genre est `card_copy` et son `inventory_id` celui de la
destination. `inventory.create` refusera en `conflict` le nom de « Non rangé »
plutôt que de lier la référence au rangement réservé (patron du « Moi »).
**Lot 15 : aucun type `/sync` n'entre dans le CHECK** ; changer le rangement
d'un deck passera par `deck.update`, comme le recommandait A3. Le Lot 14b
(prêts) recréera le journal s'il met des prêts en file : leur forme n'étant pas
arrêtée, l'architecte n'y a pas réservé de valeurs.

**R20 (A8) : un refus de plus.** La descente est aussi refusée quand un « Non
rangé » porte une note, saisie que rien ne reconstruirait (précédent de R19), et
quand le journal garde un `inventory_id` qui ne désigne pas un « Non rangé »
(trace d'un rangement supprimé depuis).

## Écrans (frontend-react)

Mobile et bureau dans le même lot :

- **Collection** : vue « Tout » par défaut ; sur chaque ligne, total puis
  symboles des rangements et des decks (P3, P4), détail au survol au bureau
  et à l'appui au téléphone ; filtres par rangement et par type de carte dans
  la feuille de filtres, puces des filtres actifs en tête ; état vide d'un
  rangement filtré qui propose d'ajouter ou de déplacer des cartes ;
- **Feuille « Rangements »** (P7) : liste avec symboles et compteurs,
  création, renommage, genre, grille de pictogrammes et de couleurs, notes,
  suppression en deux confirmations (P6) ;
- **Feuille d'une ligne** : la feuille d'entrée actuelle devient celle d'une
  ligne carte × langue × extension. Elle détaille chaque rangement (quantité
  modifiable, note) et chaque deck qui joue la carte (lecture, lien vers le
  deck), et propose « Déplacer… » (transfert) et « Ajouter dans un autre
  rangement » ;
- **Création d'une entrée**, **versement d'un produit** et **ajout depuis
  Chercher** : champ « Rangement », « Non rangé » par défaut, ou le rangement
  filtré si la Collection l'est sur un seul ; masqué dans Chercher tant que le
  compte n'a que « Non rangé » ;
- **Transfert** : destination, quantité bornée par le disponible, rappel de ce
  que les decks jouent ;
- **Deck** : rien ne change à l'écran ; la disponibilité reste celle de
  « Non rangé ».

## Découpage en étapes ordonnées

| Étape | Agent | Contenu | Skills |
| --- | --- | --- | --- |
| A0 | orchestrateur | P1 à P9 tranchés et retours d'usage clos par la demande d'ouvrir le lot : **fait le 2026-11-29** | `orchestration` |
| A1 | architecte-contrat | relevé de la copie de production (reporté à F), listes de pictogrammes et de couleurs, modèle, R20, schémas, contrat régénéré, `docs/reference/` (modèle, contrat, routes, sync) : **fait le 2026-11-29** (cf. « Livré à A1 ») | `modele-donnees`, `migrations-alembic`, `contrat-openapi` |
| B1 | backend-fastapi | `/inventaires` et suppression par versement, stock par rangement (A4), versement, transfert (A5), comptes et export (A9) : **fait le 2026-11-30** (cf. « Livré à B1 ») | `fastapi-endpoint`, `tests-backend` |
| B2 | backend-fastapi | `/sync` : quatre types, références facultatives, journal, rejeu d'une opération d'avant le lot (A7) : **fait le 2026-12-03** (cf. « Livré à B2 ») | `fastapi-endpoint`, `tests-backend` |
| C1 | pwa-offline | Dexie 9 et 10, rafraîchissement, surcouche, références, projection par ligne, libellés (A10) : **fait le 2026-11-30** (cf. « Livré à C1 ») | `pwa-offline` |
| D1 | frontend-react | Collection en vue « Tout », symboles et détail, filtres, feuille Rangements : **fait le 2026-12-03** (cf. « Livré à D1 ») | `react-feature`, `tests-frontend` |
| D2 | frontend-react | feuille d'une ligne, transfert, création, versement, Chercher, corrections de Synchronisation : **fait le 2026-12-03** (cf. « Livré à D2 ») | `react-feature`, `tests-frontend` |
| E | qa-tests | trous de couverture, e2e aux deux largeurs, CRAP, matrice, recensement des `data-testid` : **fait le 2026-12-03** (cf. « Livré à E ») | `tests-backend`, `tests-frontend` |
| F | orchestrateur, devops | staging, essai de R20 sur une copie de production, mise en production, release v2.0.0, CLAUDE.md | `ci-cd-deploiement` |

B1 et B2 attendent A1. C1 peut commencer dès que le contrat est régénéré ; D1
et D2 attendent C1. E court sur la fin de B et de D.

### Livré à A1 (2026-11-29)

- **Chiffres de départ recomptés** avant toute modification, sur la branche à
  `a80ebac` : 3295 tests backend collectés (3293 verts et 2 `xfail`), 71
  opérations sur 45 chemins au contrat, 32 tables, dix-neuf révisions (tête
  `f7a3c9e1b5d2`). Ceux de la clôture de la v1.2.2 tiennent.
- **Relevé de la copie de production : pas fait.** L'architecte n'a pas accès
  au VPS, et la règle des mises en service réserve à l'utilisateur et à l'agent
  devops la copie par `scripts/compare_db.py backup`. Le dimensionnement de
  l'essai de R20 passe donc à l'étape F, où il se fait de toute façon.
- **Modèle** (`app/models/inventory.py`, `enums.py`, `collection.py`,
  `sync.py`) : table `inventory` sur A1, `InventoryKind`, `InventoryIcon`
  (32 valeurs) et `InventoryColor` (10 valeurs), constantes
  `UNSORTED_INVENTORY_NAME`, `INVENTORY_NAME_MAX_LENGTH` (80),
  `DEFAULT_ICON_BY_KIND` et `DEFAULT_INVENTORY_COLOR` ; `card_copy.inventory_id`
  dans la clé ; `deck.inventory_id` avec `ck_deck_inventory_iff_not_deleted` et
  `ix_deck_user_id_inventory_id` ; `sync_operation.inventory_id` ;
  `SyncOperationType` élargi aux quatre types et `SyncResourceKind` au genre
  `inventory`. Les relations `viewonly` `CardCopy.deck_allocations` et
  `DeckCard.card_copy` sont **retirées** : la correspondance ligne ↔ entrée
  passe désormais par `deck.inventory_id`, ce qu'une jointure de colonnes ne
  sait plus dire, et aucun service ne les lisait (le test qui les comparait
  vérifie maintenant la correspondance par le rangement du deck). **33 tables.**
- **R20** `af86e280b054`
  (`migrations/versions/20261129_af86e280b054_inventaires.py`) : crée
  `inventory` et un « Non rangé » par compte, recrée `card_copy` (toutes les
  entrées dans le « Non rangé » de leur compte), `deck` (« Non rangé » pour un
  deck non supprimé, archivé compris, NULL pour un supprimé) et
  `sync_operation` (journal recopié, `inventory_id` à NULL, CHECK élargis).
  Montée sans garde, rendue hors ligne. Descente refusée avant toute
  modification, chiffres à l'appui, et non rendue hors ligne. **Vingt
  révisions.** Aucun `upgrade` lancé sur `backend/vtes.db` : seulement des
  bases du scratchpad et celles des tests.
- **Schémas** : `app/schemas/inventory.py` (`InventoryCreate`,
  `InventoryUpdate`, `InventoryRead` avec `entry_count`, `copy_count`,
  `deck_count`, `InventoryDeleteResult` avec `unsorted_inventory_id`,
  `moved_entries`, `moved_copies`) ; `InventoryRef` dans `app/schemas/refs.py` ;
  dans `app/schemas/collection.py`, `inventory_id` en lecture sur
  `CardCopyRead` et `DeckRead` (pas dans `DeckCreate` ni `DeckUpdate`),
  `inventory` facultative sur `CardCopyCreate` et `BundleDeposit`,
  `StockTransfer` et `StockTransferResult` ; dans `app/schemas/sync.py`, les
  quatre opérations (`LOT14_SYNC_OPERATIONS`), `StockDeleteOperation.inventory`
  et `SyncResourceRef.inventory_id`.
- **Routes** (`app/routers/inventories.py`, tag `inventaires` ;
  `app/routers/stock.py`) : `/inventaires`, `/inventaires/{inventory_id}`,
  `POST /stock/transferts`, paramètre `inventory_id` sur `GET /stock` et les
  trois routes par clé. Contrat à **77 opérations sur 48 chemins**,
  `contracts/openapi.json` exporté, `schema.d.ts` régénéré, `/inventaires`
  ajouté à `API_ROUTE_PREFIXES`.
- **Gardes provisoires** : 501 « Rangements pas encore livrés (Lot 14, étape
  B1). » sur les six opérations et sur tout rangement explicite des routes
  existantes (`refuse_inventory_until_b1`, `not_yet_delivered`), après la
  session, la validation et le refus en 422 d'une `client_ref` en ligne
  (`services/refs.inventory_id_of`). `POST /sync` rend 501 (étape B2) pour un
  lot qui contient un type du Lot 14 ou désigne un rangement
  (`refuse_inventories_until_b2`), avant le verrou, sans rien appliquer ni
  journaliser. **À retirer à B1 et B2**, avec
  `test_each_inventory_route_or_parameter_is_not_delivered_yet` et
  `test_sync_is_not_delivered_yet_for_inventories_and_writes_nothing`.
- **Adaptation minimale des services**, tout ce qui existait visant « Non
  rangé » : `app/services/inventories.py` (`get_unsorted`,
  `get_or_create_unsorted`, `unsorted_id`) ; `auth.create_account` crée « Non
  rangé » dans la transaction du compte (inscription et
  `manage_accounts.py create`) ; `stock.get_copy` lit l'entrée de « Non rangé »
  par sous-requête (une lecture ne crée rien), `create_copy` et
  `deposit_bundle` y rangent ; `decks.create_deck` pose « Non rangé » (tous les
  chemins de création passent par lui : création, duplication, import VDB,
  page publique), `delete_deck` efface `inventory_id` ; l'entrée qu'une ligne
  consomme ou acquiert est celle du rangement du deck (`_deck_copy`,
  `_acquire`) ; `/sync` vise « Non rangé » pour `stock.upsert`.
  `allocated_real` et `proxies_allocated` sont inchangés : ils somment tous les
  decks du compte, ce qui vaut la somme par rangement tant que tous puisent
  dans « Non rangé ».
- **Export du compte** : `inventory` figure dans `PENDING_EXPORT_TABLES` de
  `test_lot12_account_export.py` ; B1 la verse dans `EXPORTED_TABLES`.
- **Front, hors `apiRoutes.ts` et du client** : `VtesOperation`
  (`src/offline/vtes/types.ts`) exclut les quatre types jusqu'à C1, ce qui
  garde intacts les contrôles d'exhaustivité de `describeOperation.ts`,
  `overlay.ts` et `references.ts`, qui faisaient échouer `tsc` dès la
  régénération ; `CREATION_BINDINGS` s'indexe par tout type du contrat, pour
  que `transport.ts` lise un verdict de n'importe quel type. Aucun écran
  touché.
- **Tests** : `backend/tests/test_lot14_contract.py` (60) ; section « Lot 14 »
  de `test_migrations.py` (28 : règles de la tête, deux comptes et deux
  rangements pour la même entrée, identifiant jamais réattribué, journal,
  montée sur base peuplée sans perte et disponibilités identiques, descente
  qui rend le DDL de R19 au caractère près, cinq refus de descente et celui
  d'un deck rangé ailleurs, aller-retour, rendu hors ligne de la montée, refus
  hors ligne de la descente) ; six routes de plus dans la matrice
  d'autorisation ; compteurs de tables, d'opérations, de types `/sync` et de
  révisions mis à jour ; fabriques `make_copy` et `make_deck` et nouvelle
  `unsorted_inventory_id` dans `tests/helpers.py` ; lignes `card_copy` et
  `deck` écrites à la main dans une dizaine de tests et une trentaine
  d'insertions SQL à la tête de `test_migrations.py` complétées de leur
  rangement (`add_account` crée le « Non rangé » du compte dès que la table
  existe), deux tests de CHECK resserrés sur le nom de leur contrainte, que
  le nouveau CHECK du deck aurait sinon fait passer pour une autre raison ;
  `test_schemas_write.py` couvre les nouveaux schémas d'écriture (17 cas de
  plus par son paramétrage).
- **Vérifications à la fin d'A1** : `ruff check` propre ; pytest complet,
  **3404 verts et 2 `xfail`** (3406 collectés, 111 de plus qu'au départ : 60
  du contrat, 28 de migration, 6 de la matrice, 17 du paramétrage de
  `test_schemas_write.py`) ; pytest sous couverture puis CRAP back sur 538
  fonctions, aucune au-dessus de 30 (pire 21), aucune régression par rapport
  à la référence ; `export_openapi.py --check` à jour ; `alembic check` sans
  dérive sur une base du scratchpad montée à la tête, descente vers R19 au DDL
  identique, montée rendue hors ligne ; côté front, `npm run lint`,
  `tsc -p tsconfig.app.json` et `npm run typecheck:tests` propres, tests
  vitest du contrat, des routes et des références (`apiRoutes`, `routes`,
  `api-client`, `barrel`, `vtesReferences`, `vtesTransport`,
  `coreReferences`) verts, 77 sur 8 fichiers ; la suite vitest complète n'a
  pas été relancée (seuls des types ont changé côté client) ;
  `check-docs-links.mjs` propre.
- **Ce qui reste à B1** : `services/inventories.py` complet (liste avec
  compteurs, création avec pictogramme et couleur par défaut, unicité par
  `fold_text`, modification avec les règles de « Non rangé », suppression par
  versement en une transaction, notes rapprochées) ; le rangement en paramètre
  **obligatoire** de chaque fonction de `services/stock.py` (A4), résolu et
  vérifié par compte (404) depuis le paramètre de requête ou l'`InventoryRef`
  ; `allocated_real` et `proxies_allocated` bornés aux decks qui puisent dans
  le rangement (jointure sur `deck`) ; `list_stock` filtré par `inventory_id` ;
  le transfert (A5) ; retrait des gardes 501 de B1 ; `check-me` étendu à « Non
  rangé » (choix d'A1 : la même commande, plutôt qu'une sous-commande voisine)
  ; export du compte (`inventory` et le rangement de chaque entrée,
  `format_version` à relever) ; recensement des lectures qui somment le stock
  (A9).
- **À B2** : les quatre types dans `services/sync.py`, résolution des
  `InventoryRef` par `/sync` (`inventory_id_of` avec `allow_client_ref=True`,
  puis chargement par compte), `inventory_id` posé au journal et dans
  `SyncResourceRef` pour `stock.*`, `bundle.deposit`, `inventory.*` et
  `stock.transfer`, upsert par nom d'`inventory.create` (refus du nom de « Non
  rangé »), `not_found` pour un rangement supprimé, retrait de
  `refuse_inventories_until_b2`.
- **À C1** : retirer l'exclusion de `VtesOperation`, puis tout ce que `tsc`
  désigne alors (surcouche, références, libellés), Dexie 9 et 10, projection
  par ligne (A10).

### Livré à B1 (2026-11-30)

Confiée à l'agent backend-fastapi le 2026-11-30, en parallèle de C1.

- **Rangements** (`services/inventories.py`) : liste avec ses trois
  compteurs, triée « Non rangé », puis par genre, puis par nom replié ;
  création, modification et suppression selon A1, P5 et P6. Un nom qui se
  replie sur « non range » est refusé en 409, même si « Non rangé » manque ;
  sur « Non rangé », tout champ autre que `notes` rend 409. La suppression
  (`delete_inventory`, appuyée sur `pour_into_unsorted`) verse tout dans « Non
  rangé » en un seul commit, et passe à « Non rangé » les decks qui puisaient
  dans le rangement (aucun au Lot 14, utile au Lot 15). Les résolveurs
  `load`, `resolve_id`, `resolve_read_id` et `resolve_ref` (avec
  `allow_client_ref`) servent aux routes et serviront à B2.
- **Stock par rangement** (`services/stock.py`) : le rangement est un
  paramètre obligatoire, sans défaut, de `allocated_real`, `proxies_allocated`,
  `get_copy`, `create_copy`, `update_copy`, `delete_copy` et `deposit_bundle`,
  vérifié par compte (404 au même message qu'un identifiant inconnu) ;
  `list_stock` le prend en mot-clé obligatoire, `None` pour tous les
  rangements. Les allocations joignent `deck` sur `deck.inventory_id`.
  « Non rangé » par défaut ne se résout que dans les routes.
- **Transfert** : `stock.transfer` rend la source (nulle si vidée) et la
  destination, en un commit ; 409 au-delà du disponible à la source ou du
  plafond de la destination, 422 pour le même rangement comparé après
  résolution. B2 l'appellera tel quel.
- **Gardes** : celles de B1 sont retirées avec leur test ;
  `refuse_inventories_until_b2` et `not_yet_delivered` restent pour `/sync`.
- **`check-me`** signale les comptes sans « Moi » ou sans « Non rangé », sort
  en code 1 s'il en reste, et `--fix` crée ce qui manque.
- **Export du compte** : `format_version` passe à 4, avec `inventories` (sans
  identifiant) et le nom du rangement sur chaque entrée ; `inventory` passe
  dans `EXPORTED_TABLES`. Le contrat change pour l'export et quelques
  descriptions, toujours 77 opérations sur 48 chemins ; `openapi.json` et
  `schema.d.ts` sont régénérés.
- **Recensement A9** : outre les fonctions de stock ci-dessus,
  `decks._check_allocation` passe le rangement du deck ; `_deck_copy` et
  `_acquire` y étaient depuis A1 ; l'export lit le rangement de chaque
  entrée ; l'impression tampon de `catalog_import` compte les entrées de tous
  les rangements, ce qui est voulu. L'Atelier, les compteurs d'onglets,
  « dans N decks » et le bilan se calculent côté client : rien au back.
- **Grosse suppression mesurée** sur une base fichier, moitié des lignes
  avec homologue : 300 lignes en 129 ms, 1000 en 216 ms, 3000 en 724 ms. Le
  risque du plan est levé.
- **Docs** : `routes.md`, `contrat-api.md` (export en forme 4) et
  `modele-donnees.md` décrivent les six opérations comme servies.
- **Vérifications** : `ruff check` propre ; pytest complet relancé par
  l'orchestrateur après les deux étapes, **3443 verts et 2 `xfail`** (51 de
  `test_lot14_inventaires.py`, 12 tests de garde retirés de
  `test_lot14_contract.py`) ; CRAP back sur 558 fonctions, pire 21
  (`admissible_final_decks`, inchangé), aucune régression ;
  `export_openapi.py --check` à jour ; liens de la documentation propres.

Écarts au plan :

- `services/sync.py` est touché a minima : les quatre appels de `_execute`
  passent `inventories.unsorted_id(...)`, faute de quoi ils ne compilaient
  plus. B2 les remplace par la référence de l'opération ;
- le plafond de quantité vaut aussi pour la suppression d'un rangement : un
  dépassement rend 409 et rien ne bouge ;
- au rapprochement, une note identique à celle de la destination n'est pas
  recopiée ;
- **l'export passe en forme 4**, parce qu'une même carte peut désormais y
  figurer plusieurs fois. **Accepté par l'utilisateur le 2026-11-30.**

Restent ouverts après B1 :

- `frontend/tests/e2e-real/support/lot12.ts` attendait `format_version` à
  3 : passé à 4 par l'orchestrateur le 2026-11-30, avec le rangement de
  l'entrée et la liste `inventories` ; vert dans `real-backend` ;
- B2, tel que « Livré à A1 » le décrit, avec en plus le remplacement des
  `unsorted_id` provisoires de `_execute` ; les fabriques de test créent
  « Non rangé » à la demande, et un test qui écrit par l'API doit valider
  cette création avant, sinon SQLite rend « database is locked ».

### Livré à C1 (2026-11-30)

Confiée à l'agent pwa-offline le 2026-11-30, en parallèle de B1, sur la couche
hors ligne seule : aucun écran, ni `backend/`, ni contrat.

- **Types** : l'exclusion des quatre types est retirée de `VtesOperation` ;
  `describeOperation`, la surcouche et les références les traitent, avec un
  genre de référence `inventory` et une famille d'opérations `inventory`.
- **Dexie** (`offline/vtes/db.ts`) : la version 9 ajoute `inventories` et
  supprime `stock`, la version 10 recrée `stock` sous la clé
  `[inventoryId+cardId+languageCode+cardSetId]` et vide `decks`. `outbox`,
  `settled` et `refs` ne bougent pas. Le test de montée de 8 à 10 vérifie
  qu'une file en attente garde ses opérations, leurs `operation_id` et leur
  ordre, puis qu'elle se rejoue sans perte.
- **Rafraîchissement** : `refreshStock` lit `GET /inventaires` puis
  `GET /stock` avant toute écriture, et remplace `inventories` et `stock` dans
  une seule transaction. Il n'y a pas de rafraîchissement séparé des
  rangements : un `inventory.delete` tranché déplace du stock, et deux
  transactions laisseraient un instant des entrées dans un rangement disparu.
  Contre une API d'avant le lot (404 sur `/inventaires`, entrée sans
  `inventory_id`), il échoue sans toucher au miroir.
- **Surcouche** (`overlayInventory.ts`, `overlayStock.ts`) : une opération sans
  rangement vise « Non rangé » ; un rangement créé hors ligne se lit sous
  `ref:<uuid>` avant comme après son verdict ; la création est un upsert par
  nom qui refuse « Non rangé » ; le transfert est un delta, la source vidée
  supprimée et sa note rapprochée ; la suppression verse le contenu dans
  « Non rangé » comme le serveur ; une opération qui vise un rangement
  supprimé plus haut dans la file est ignorée ; l'acquisition d'une ligne de
  deck entre dans le rangement du deck. Une écriture sans rangement n'écrit pas
  le champ, si bien que l'empreinte d'une opération d'avant le lot ne change
  pas.
- **Projection par ligne** (`stockLines.ts`) : `projectStockLines`, lue par
  `readStockLines` et `useLocalStockLines`. Une ligne porte le total possédé et
  ses zones : une par rangement (disponible, possédé, notes, en attente), une
  par deck qui joue des exemplaires réels (alloué). La somme des zones vaut le
  total. Les zones calculées passent par `COMPUTED_ZONE_SOURCES` : les prêts du
  Lot 14b y ajouteront une source. `availableStock` lit le disponible du
  rangement donné, sinon de celui du deck, sinon de « Non rangé ».
- **Lectures recensées** : l'Atelier compte les lignes et non plus les
  entrées ; `CardPicker` totalise tous les rangements ; l'ajout depuis
  Chercher part des exemplaires de « Non rangé » ; `useDeckStockAvailability`
  ne propose que le rangement du deck. `languages.ts` lisait la langue à
  l'ancien index de la clé de `stock`, corrigé. La Collection reste sur
  « Non rangé » jusqu'à D1.
- **Corrections de Synchronisation** : `CollectionFields` gagne `inventory`
  (garder, remettre sur « Non rangé » ou changer) et `destination` ;
  `stock.delete` et `stock.transfer` deviennent corrigeables, donc un refus
  `not_found` sur un rangement supprimé se corrige vers un autre.
- **Type de carte** : il est dans `cardDetails` (`types`, triés comme le
  serveur), pas dans `cards`, qui ne porte que la catégorie. Le filtre de D1 en
  dépend, et la complétude du catalogue local le conditionne
  (`readCatalogState().complete`).
- **Vérifications** : lint, `tsc -p tsconfig.app.json` et
  `typecheck:tests` propres ; vitest **2125 tests sur 126 fichiers**, tous
  verts ; CRAP front sur 4043 fonctions, pire 30,0 (trois fonctions de
  `useOperationLabels.ts`, dont la nouvelle `inventory`, couverte depuis par
  un test de `sync.test.tsx`), aucune régression ; pas d'e2e.

Restent ouverts après C1 :

- **Coquille ancienne contre API nouvelle.** Un appareil encore sur la
  coquille d'avant, base en version 8, rafraîchit `GET /stock` sous l'ancienne
  clé : deux entrées de la même ligne dans deux rangements s'écrasent, et un
  appui sur le stepper écrirait dans « Non rangé » la quantité d'un autre
  rangement. Aucune garde serveur simple ne reconnaît l'ancien client, et
  l'utilisateur n'en voit pas d'autre (2026-11-30) : **risque accepté**, tenu
  par la consigne de F, mettre à jour tous les appareils avant de créer un
  second rangement.
- **« Non rangé » provisoire** : tant que le miroir ne l'a pas reçu, sa clé
  est `id:0` (`PROVISIONAL_UNSORTED_KEY`) ; D2 désactive le transfert depuis
  ou vers lui dans ce cas.
- **`CorrectionForm`** n'a pas encore de sélecteur de rangement : D2 l'ajoute.
- **Vider `decks` à la version 10** n'était pas nécessaire (`inventoryId`
  facultatif, lu comme « Non rangé ») ; l'utilisateur garde le vidage prévu
  par A10 (2026-11-30).
- `docs/reference/sync.md` dit encore que le client exclut les quatre types
  « jusqu'à C1 » : corrigé à B2.

### Livré à B2 (2026-12-03)

Confiée à l'agent backend-fastapi le 2026-12-03, en parallèle de D1.

- **Les quatre types** (`services/sync.py`) appellent les services de B1 tels
  quels. Pour le score CRAP, `_execute` reste un `match`, `_stock_upsert` en
  est extrait et les types du lot passent par `_execute_inventory`.
- **Rangement d'une opération** : résolu par `inventories.resolve_ref` avec
  `allow_client_ref=True`, chargé par compte ; absent, il vise « Non rangé »,
  si bien qu'une opération d'avant le lot se rejoue sans changement. Les
  `unsorted_id` provisoires de `_execute` sont remplacés.
- **`inventory.create`** est un upsert par nom replié (patron de
  `venue.create`) : la `client_ref` se lie au rangement existant, dont le
  genre, le pictogramme et la couleur reçus sont ignorés ; le nom de « Non
  rangé » est refusé en `conflict`. Deux aides partagées avec la route,
  `find_by_name` et `reserved_name_error`, dans `services/inventories.py`.
- **Journal et verdict** : `inventory_id` pour `stock.*`, `bundle.deposit` et
  `inventory.*` ; pour `stock.transfer`, genre `card_copy` et rangement de
  destination.
- **Refus** : `not_found` pour un rangement supprimé, inconnu ou d'un autre
  compte, et pour une source de transfert absente ; `conflict` au-delà du
  disponible ou du plafond ; `invalid` pour le même rangement après
  résolution ; `unresolved_client_ref` pour une référence dont la création n'a
  pas été appliquée.
- **Gardes retirées** : `refuse_inventories_until_b2`, `not_yet_delivered` et
  leur test.
- **Contrat** : seule la description de `POST /sync` change ; toujours 77
  opérations sur 48 chemins, `openapi.json` et `schema.d.ts` régénérés.
- **Docs** : section « Lot 14 » de `docs/reference/sync.md` réécrite, plus
  aucune mention du 501 dans `contrat-api.md` et `routes.md`.
- **Tests** : `test_lot14_sync.py` (31) ; `test_sync_service.py` attend
  désormais l'identifiant de « Non rangé » au verdict d'un `stock.upsert`, et
  non plus `null` (écart voulu).
- **Vérifications** : `ruff check` propre ; pytest complet relancé par
  l'orchestrateur sur l'état combiné de B2 et D1, **3467 verts et 2
  `xfail`** ; CRAP back sur 560 fonctions, pire
  21 (`admissible_final_decks`, inchangé), aucune régression ;
  `export_openapi.py --check` à jour ; liens de la documentation propres.

Restent ouverts après B2 :

- **D2** : une création de rangement refusée (nom réservé) ne réserve pas sa
  `client_ref`, et les opérations suivantes qui s'y réfèrent sont refusées en
  `unresolved_client_ref` ; l'écran Synchronisation doit pouvoir les corriger,
  avec le sélecteur de rangement de `CorrectionForm` ;
- **E** : un e2e contre le vrai back qui rejoue création, écriture, transfert
  puis suppression d'un rangement dans une même file.

### Livré à D1 (2026-12-03)

Confiée à l'agent frontend-react le 2026-12-03, en parallèle de B2. Ni
`backend/`, ni le contrat, ni `src/offline/` ne sont touchés.

- **Teintes** : huit tokens `--color-inventory-<nom>` dans `index.css`,
  `docs/design/nocturne/tokens.json` et le README Nocturne (règle « Teintes de
  rangement ») ; `neutral` rend `color-neutral-300` et `violet` l'accent, sans
  token propre. Contraste vérifié par un test vitest qui lit `index.css` :
  minimum 4,7:1 (violet sur `color-surface`), tous au-dessus de 4,5:1.
- **Symboles** : `InventorySymbol` (pictogramme Phosphor et teinte, `Record`
  exhaustif sur les enums du client, si bien qu'un oubli échoue au typage),
  `DeckSymbol` (`Cards`), noms français dans `components/inventoryLabels.ts`.
- **Collection en vue « Tout »** : la page lit `useLocalStockLines` et
  `useLocalInventories`, sans logique de stock propre. Chaque ligne porte le
  total, puis un symbole par rangement et par deck ; « Non rangé » n'en a pas.
  Le détail (`ZoneSymbols`) s'ouvre à l'appui au téléphone, au survol et au
  focus clavier au bureau. Colonne « Rangements » triable au bureau.
- **Écriture depuis une ligne** : le `+`, le `−` et l'édition en place visent
  le rangement filtré, sinon « Non rangé », omis de l'opération (l'empreinte
  reste celle d'avant le lot, la clé provisoire `id:0` n'est jamais envoyée).
  Le `−` ne se désactive que sans exemplaire dans ce rangement : le serveur
  refuse la baisse sous les allocations, comme avant le lot.
- **Filtres** : rangement (« Tous », chaque rangement, « Dans un deck ») dans la
  feuille et dans l'adresse (`#/collection?rangement=<id>|ref:<uuid>|decks`) ;
  type de carte de bibliothèque lu dans `cardDetails.types`, désactivé tant
  que le catalogue local est incomplet, masqué sur la Crypte ; puces des
  filtres actifs retirables ; nombre du rangement filtré mis en avant ; état
  vide ; un rangement supprimé pendant qu'il est filtré ramène à « Tout ».
- **Feuille « Rangements »** (`InventoriesSheet.tsx`, `inventoriesModel.ts`),
  depuis la barre de la Collection et la feuille de filtres : « Non rangé » en
  tête (notes seules), création et modification (nom contrôlé comme au
  serveur, genre, grille de 32 pictogrammes en quatre groupes, dix couleurs,
  notes ; le pictogramme suit le genre tant que l'utilisateur n'en a pas
  choisi), suppression en deux confirmations. Tout passe par la file.
- **Découpe pour le CRAP** : `StockPage` (42) et `StockForm` (34) dépassaient
  le seuil ; découpés en `useStockFilters`, `useStockCollection`,
  `useStockSheets`, `StockFilterRow`, `StockFilterSheet`, `ActiveFilterChips`
  et `stockChips.ts`.
- **Vérifications** : lint, `tsc -p tsconfig.app.json` et `typecheck:tests`
  propres, relancés par l'orchestrateur sur l'état combiné de B2 et D1 ;
  vitest **2202 tests sur 130 fichiers** ; CRAP front sur 4184 fonctions, pire
  30,0 (les trois mêmes qu'à C1), aucune régression ; recensement des
  `data-testid` sans disparition (975 en référence). Aucun e2e joué, aucun
  rendu visuel : la CSS neuve (`:has`, popover, grilles) n'est exercée que par
  jsdom. Relancé par l'orchestrateur sur l'état combiné, pendant que pytest
  chargeait la machine, vitest a eu un échec : `decks.test.tsx`, « borne le
  nombre de proxies à convertir », vert quand on rejoue son fichier seul
  (53 sur 53). C'est un écran que D1 ne touche pas, avec des assertions
  synchrones juste après des clics : un test instable sous charge, à durcir
  à E.

Écarts au plan :

- la double confirmation tient en deux écrans successifs de la même feuille ;
- l'état vide d'un rangement propose « Voir toute la collection », l'ajout et
  le transfert venant à D2 ;
- `StockForm` modifie l'entrée du rangement visé et l'annonce
  (`stock-form-scope`, « … sur 5 au total ») quand la ligne a des exemplaires
  ailleurs ; au bureau, sans filtre, le double-clic sur une telle ligne ouvre
  la feuille au lieu d'éditer sur place un total qui n'est pas une entrée ;
- `stock-language-active` porte désormais toutes les puces de filtres actifs ;
  `stock-total-copies` garde son texte exact, le libellé de portée est hors du
  span.

Restent ouverts après D1 :

- **D2** : feuille d'une ligne (quantité et note par rangement, decks en
  lecture), transfert, champ « Rangement » de la création, du versement et de
  Chercher, sélecteur de `CorrectionForm` ; l'indice `stock-form-scope`
  disparaît alors ;
- **E** : e2e aux deux largeurs, contrôle visuel de la CSS neuve, nouvelle
  référence du recensement des `data-testid`.

### Livré à D2 (2026-12-03)

Confiée à l'agent frontend-react le 2026-12-03, après le commit `32e4956` (B2
et D1). Ni `backend/`, ni le contrat, ni `src/offline/` ne sont touchés. Deux
exigences de l'utilisateur ont été ajoutées en cours d'étape.

- **Feuille d'une ligne** (`StockLineSheet.tsx`, `StockFormParts.tsx`,
  `stockLineSheetModel.ts`) : un bloc par rangement qui contient la carte
  (symbole, quantité, notes, libres, « Déplacer… », « Retirer » confirmé), les
  decks qui la jouent en lecture avec un lien, et « Ajouter dans un autre
  rangement ». Un `stock.upsert` par bloc modifié, rien sans changement. Une
  baisse sous ce que jouent les decks est refusée avant la file, et
  « Retirer » est désactivé tant qu'un deck puise dans le rangement.
  `StockForm` ne fait plus que créer ; `stock-form-scope` disparaît. Le
  double-clic du bureau sur une ligne répartie ouvre la feuille de la ligne ;
  le `+` et le `−` gardent la règle de D1.
- **Transfert** (`StockTransferForm.tsx`) : une seule opération
  `stock.transfer`, destination parmi tous les autres rangements (`ref:`
  compris), quantité bornée par le libre à la source avec le rappel de ce que
  gardent les decks. Transfert depuis ou vers « Non rangé » désactivé tant que
  sa clé est `PROVISIONAL_UNSORTED_KEY`.
- **La feuille reste ouverte (exigence de l'utilisateur, 2026-12-03)** : après
  un transfert ou un « Ajouter dans un autre rangement », tant que la ligne
  garde au moins un exemplaire dans « Non rangé », la feuille reste ouverte
  sur la ligne à jour pour ranger la suite ; elle se ferme quand « Non rangé »
  est vide. Quelle que soit la source du transfert. Un simple « Enregistrer »
  ferme toujours la feuille.
- **Champ « Rangement »** (`InventoryField.tsx`, `useInventoryChoice.ts`) dans
  la création, le versement et l'ajout depuis Chercher : « Non rangé » par
  défaut (omis de l'opération), ou le rangement filtré. Dans Chercher, masqué
  tant que le compte n'a que « Non rangé », et seulement pour « Collection » :
  « Les deux » acquiert dans le rangement du deck.
- **État vide d'un rangement filtré** : « Ajouter une carte » (rangement
  prérempli), « Déplacer des cartes ici » (lève le filtre, bandeau
  `stock-move-hint`, rangement présélectionné comme destination) et « Voir
  toute la collection ».
- **Écran Synchronisation** (`InventoryCorrectionFields.tsx`,
  `inventoryCorrection.ts`) : sélecteur de rangement (garder, « Non rangé » ou
  un autre ; origine et destination pour un transfert), qui corrige un
  `not_found` sur un rangement supprimé et un `unresolved_client_ref`. Un
  `inventory.create` refusé pour nom réservé se corrige en le renommant.
  `NameField` est extrait de `CorrectionForm`.
- **Grilles en lignes complètes (exigence de l'utilisateur, 2026-12-03)** :
  les 32 pictogrammes forment une seule grille de 8 colonnes, 4 rangées
  pleines aux deux largeurs, cases étirées et carrées ; les 10 couleurs, 5
  colonnes sur 2 rangées. Un test vérifie que chaque liste fermée est un
  multiple de son nombre de colonnes.
- **Test instable** : `decks.test.tsx` (« borne le nombre de proxies à
  convertir ») relit ses boutons et passe ses assertions par `waitFor`, sans
  changer ce qu'il vérifie.
- **Vérifications** : lint, `tsc -p tsconfig.app.json` et `typecheck:tests`
  propres, relancés par l'orchestrateur ; vitest **2236 tests sur 133
  fichiers** ; CRAP front sur 4261 fonctions, pire 30,0 (les trois mêmes),
  aucune régression, `StockForm` sorti des points chauds ; recensement sans
  disparition (975 en référence), une trentaine d'identifiants nouveaux.
  Sélecteurs des e2e de la Collection, de Chercher, du versement et de la
  Synchronisation relus, aucun rompu ; aucun e2e joué, aucun rendu visuel.

Écarts au plan :

- les libellés des quatre groupes de pictogrammes ne sont plus rendus : ils
  laisseraient des rangées incomplètes. L'ordre d'A1 est gardé, et
  `ICON_GROUPS` reste dans le modèle ;
- au téléphone, une case de pictogramme fait environ 42 px, pas 44 : aucun
  diviseur de 32 ne tient 44 px sur 350 px utiles (4 colonnes donneraient
  83 px). À juger à l'œil à E.

Restent ouverts après D2, pour E :

- e2e aux deux largeurs : feuille d'une ligne, transfert, symbole du deck,
  feuille qui reste ouverte, suppression d'un classeur plein ; e2e de rejeu
  d'une file complète (création, écriture, transfert, suppression) contre le
  vrai back ;
- contrôle visuel de la CSS neuve : grille de 8 colonnes au téléphone, blocs
  de rangement, bandeau de déplacement, popover du détail ;
- nouvelle référence du recensement des `data-testid`.

### Livré à E (2026-12-03)

Confiée à l'agent qa-tests le 2026-12-03, sur l'arbre de D2 non commité. Ni
le contrat, ni le modèle, ni le staging ne sont touchés.

- **Matrice d'autorisation** (`test_lot6_authorization_matrix.py`, 3 tests) :
  le rangement d'un autre compte rend 404 au message d'un identifiant
  inconnu, sur les six opérations, en paramètre `inventory_id`, en
  `InventoryRef` et en source ou destination d'un transfert ; la liste et le
  stock d'un compte ne montrent jamais les rangements d'un autre ; cinq
  opérations `/sync` vers le rangement d'un autre compte rendent `not_found`
  sans effet. Pour le reste, « Tests attendus » est couvert, côté back comme
  côté vitest, sans test à ajouter.
- **e2e contre le vrai back, aux deux largeurs** (`e2e-real/support/lot14.ts`,
  `lot14-inventaires.spec.ts` dans `e2e-real/` et `e2e-desktop-real/`, cinq
  scénarios par largeur) : parcours hors ligne (classeur créé avec son
  symbole, rangement par la feuille, symboles et détail, filtre par la
  feuille et par l'adresse, `ref:` puis identifiant, trois transferts où la
  feuille reste ouverte puis se ferme quand « Non rangé » est vide, symbole du
  deck, file de huit opérations rejouée sans refus) ; file complète création,
  écriture par `ref:`, transfert, suppression ; suppression d'un classeur plein
  en deux confirmations, état vide et bandeau « Déplacer des cartes ici » ;
  opérations d'avant le lot (`stock.upsert`, `bundle.deposit`, `stock.delete`
  sans rangement) posées sur « Non rangé » ; correction vers un autre
  rangement d'une opération refusée en `not_found`.
- **e2e existants réparés** : `offline-db-schema.spec.ts`, `support/search.ts`
  et `chercher-filtres.spec.ts` aux deux largeurs attendaient encore la
  version Dexie d'avant C1 (80 au lieu de 100) et l'ancienne clé de `stock`.
- **Captures** (`frontend/tests/visual-baseline/lot14-e.spec.ts`) : 18 par
  largeur dans `docs/qa-baselines/lot14-e/`, avec `mesures.json`. Grilles
  mesurées : 32 pictogrammes en 8 × 4 et 10 couleurs en 5 × 2 aux deux
  largeurs, cases de pictogramme de 40,5 px au téléphone.
- **CSS corrigée** (`index.css`) : au téléphone, la pilule flottante
  « Ajouter une carte » passait devant toute feuille de la Collection (défaut
  déjà présent en v1.2.2, mais qui bloquait « Nouveau rangement »), masquée
  quand une feuille est ouverte ; espacements de la correction de
  Synchronisation en feuille, des boutons « Modifier » et « Supprimer » des
  rangements au bureau, et alignement du bandeau de déplacement.
- **Vérifications** : pytest **3470 verts et 2 `xfail`**, `ruff check`
  propre ; vitest **2236 sur 133 fichiers** ; lint et les deux contrôles de
  types propres (relancés par l'orchestrateur) ; `npm run test:e2e`, **122
  tests** (9 `chromium`, 62 `real-backend`, 4 `desktop`, 47
  `desktop-real-backend`) : premier passage à 116 verts, les 3 échecs de
  version Dexie corrigés, les 3 autres dus à Windows (`EPERM` au nettoyage de
  la base jetable, plantage d'un worker Chromium), puis verts au rejeu ; CRAP
  back 560 fonctions, pire 21, front 4261 fonctions, pire 30,0 (trois
  fonctions antérieures au lot), aucune régression, références inchangées ;
  recensement sans disparition, nouvelle référence
  `docs/qa-baselines/testids-lot14-cloture.txt` (1050 identifiants, 75 de
  plus) ; liens de la documentation propres.

Défauts relevés à E, corrigés le 2026-12-04 à la demande de l'utilisateur
(agent frontend-react, captures de `docs/qa-baselines/lot14-e/` régénérées) :

- **état vide d'un rangement filtré** : la pilule flottante est masquée quand
  un rangement filtré n'a aucune ligne, comme pour une Collection vide ;
  « Verser un produit », qu'elle portait, passe dans l'état vide
  (`stock-empty-deposit`). Le texte dit « Ce rangement est vide. » sans
  recherche ni filtre de contenu, sinon il parle de la recherche ou des
  filtres (`isContentFiltered` de `useStockCollection`) ;
- **détail des symboles** : au téléphone, la pilule se masque tant qu'un
  détail est ouvert et le détail défile dans la vue ; au bureau, la ligne
  « Non rangé » réserve la place du symbole ;
- **refus sur un rangement supprimé** : « dans le rangement supprimé », ou son
  nom quand la file le garde (création ou dernier renommage,
  `features/sync/inventoryNames.ts`, lecture seule de `db.refs`). Supprimé
  depuis un autre appareil, le nom n'est connu nulle part côté client ;
- **feuille d'une ligne** : surtitre « Dans ma collection », aide « Pour une
  autre langue ou une autre extension, ajoutez une nouvelle ligne. » ;
- **cases de pictogramme** : au téléphone, la grille déborde de 14 px dans la
  marge de la feuille de chaque côté ; cases de **44 × 44 px**, toujours en
  8 × 4.

Vérifications après correction : lint, deux contrôles de types, recensement
(1051 identifiants, `stock-empty-deposit` ajouté, aucune disparition) et liens
de la documentation propres, relancés par l'orchestrateur sur l'état final ;
vitest **2249 sur 134 fichiers** ; CRAP front sans régression ; `npm run
test:e2e` à 122 tests (deux aléas Windows rejoués), puis les deux specs lot14
rejouées sur le build final, 10 verts.

Restent ouverts pour F :

- rejouer les cinq scénarios sur le staging, surtout la file saisie hors
  ligne avant la mise à jour du service worker, puis l'essai de R20 sur une
  copie de production ;
- un run e2e n'est vert qu'avec 122 tests ; `EPERM` au nettoyage et plantage
  d'un worker Chromium sont des aléas de Windows, à rejouer ;
- chiffres de clôture pour CLAUDE.md : pytest 3470 et 2 `xfail`, vitest 2249
  sur 134, e2e 122 (9, 62, 4, 47), recensement 1051
  (`testids-lot14-cloture.txt`).

## Tests attendus

- **Back** : création de « Non rangé » à l'inscription et par
  `manage_accounts.py` ; unicité du nom, un seul « Non rangé », ni renommable
  ni supprimable ; pictogramme et couleur hors liste refusés ; comptabilité
  par rangement (une entrée d'un classeur ne sert pas un deck, une baisse sous
  les allocations refusée dans « Non rangé » seulement) ; transfert borné par
  le disponible, source vidée supprimée et note rapprochée, destination
  créée ; suppression d'un rangement plein, contenu additionné dans « Non
  rangé » sous la même clé ; `deck` posé à « Non rangé » par tous les chemins
  de création ; rejeu d'une opération `stock.upsert`, `stock.delete` et
  `bundle.deposit` d'avant le lot, sans rangement ; opération vers un
  rangement supprimé refusée en `not_found` ; `inventory.create` lié par le
  nom ; `client_ref` refusée en ligne ; matrice d'autorisation étendue ;
  export du compte ; R20 en montée, conversion d'une base peuplée, descente
  acceptée puis refusée.
- **Front** : montée Dexie de 8 à 10 avec une file en attente, sans perte ;
  opération ancienne de la file lue sur « Non rangé » par la surcouche ;
  projection par ligne (total, disponible par rangement, alloué par deck, la
  somme égale au total) ; surcouche du transfert et de la suppression d'un
  rangement ; filtres par rangement et par type ; double confirmation avant
  suppression ; rangement par défaut des trois chemins de création.
- **e2e contre le vrai back**, aux deux largeurs : créer un classeur hors
  ligne avec son symbole, y ajouter des cartes, lire les symboles sur la
  ligne en vue « Tout », déplacer une carte vers « Non rangé », l'ajouter à un
  deck et voir le symbole du deck, revenir en ligne et rejouer ; supprimer un
  classeur plein et retrouver ses cartes dans « Non rangé ».

## Mise en service (F)

C'est la première révision qui convertit des données de production. Le plan
de recette et la checklist détaillée sont dans [recette.md](recette.md)
(2026-12-04 : toute recette en local ou sur le staging, jamais en
production). Dans l'ordre :

1. **Staging** (`gurchon-staging.spigushe.com`) : déploiement, R20, puis le
   scénario d'écriture complet (créer un classeur, transférer, supprimer un
   rangement plein), et une file saisie hors ligne avant la mise à jour du
   service worker, rejouée après ;
2. **Essai sur une copie de production** : `compare_db.py backup`, puis
   `snapshot` avant et après `upgrade head` sur la copie, et rapprochement des
   entrées (même compte, même carte, même langue, même extension, même
   quantité, rangement « Non rangé »), des decks, de leurs lignes et des
   disponibilités. Aucun écart admis ;
3. **Production** : sauvegarde datée, déploiement, `upgrade head`, relevés en
   lecture seule seulement, comme le veut la règle des mises en service
   (CLAUDE.md §11) ; les saisies réelles sont celles de l'utilisateur ;
4. **Téléphone** : base IndexedDB montée en version 10, file en attente
   rejouée sans perte (critère de non-régression du §3 de CLAUDE.md) ;
5. **Release v2.0.0**, tag et versions d'accord, CHANGELOG, fermeture de
   l'issue #48, `decisions.md` du lot et en-tête de CLAUDE.md.

## Risques et points d'attention

- **La conversion de données réelles.** Essai sur une copie, sauvegarde
  datée, rapprochement ligne à ligne. La descente refusée dès qu'un second
  rangement existe rend le retour arrière impossible une fois l'usage
  commencé : la sauvegarde d'avant la mise en service est le seul chemin
  arrière.
- **Une file en attente sur un téléphone.** Couverte par les références
  facultatives (A7). À vérifier sur staging puis sur le téléphone de
  l'utilisateur, avec une opération saisie hors ligne avant la mise à jour.
- **Un appareil resté sur l'ancienne coquille** après la mise à jour du
  serveur : ses `stock.*` sans rangement passent sur « Non rangé », mais son
  miroir ne connaît pas `inventory_id`. Le mode `prompt` du service worker
  (Lot 12) attend la file avant de recharger ; à vérifier que le
  rafraîchissement d'une coquille ancienne contre une API nouvelle échoue
  proprement plutôt que d'écrire un miroir faux.
- **La ligne regroupée de la Collection** (P3) déplace la granularité de
  l'écran : la ligne n'est plus une entrée de stock. Le tri, les compteurs
  d'onglets, la recherche, le `+` du tableau et les `data-testid` de
  `StockList.tsx` sont à reprendre en conséquence ; le recensement des
  `data-testid` dira ce qui disparaît, à justifier.
- **Lectures du stock disséminées.** Recensement à B1 côté back, à C1 côté
  front (projection de disponibilité, hooks de deck, Atelier).
- **Une suppression qui verse beaucoup.** Supprimer un classeur de plusieurs
  centaines de lignes est une seule opération, mais une transaction de
  plusieurs centaines d'écritures ; à mesurer à B1 sur un jeu de cette
  taille.
- **Score CRAP.** `services/stock.py`, la surcouche, la projection par ligne et
  la feuille d'une ligne grossissent ; découper plutôt que d'ajouter une
  entrée aux références (CLAUDE.md §10).
- **Les Lots 14b et 15 en vue.** Rien dans ce lot ne doit fermer la porte au
  prêt affiché comme zone calculée (14b) ni au changement de rangement d'un
  deck (15) : `deck.inventory_id` existe, les fonctions de stock prennent le
  rangement, la projection par ligne accepte d'autres zones calculées que les
  decks.

## Critère de fin de lot

L'issue #48 se ferme quand un compte peut créer un classeur, une boîte ou un
tiroir avec son symbole, le remplir à la main ou par transfert, lire sa
Collection en vue « Tout » avec les symboles de ses rangements et de ses
decks, la filtrer par rangement et par type, supprimer un rangement plein sans
perdre de carte, le tout hors ligne, en mobile et en bureau ; quand la
production est migrée sans écart sur ses données et qu'une file en attente
s'est rejouée sur téléphone ; quand back, front, e2e et CRAP sont verts, le
recensement des `data-testid` sans disparition injustifiée ; et quand la
v2.0.0 est publiée, avec les décisions consignées dans le `decisions.md` du
lot, à créer à côté de ce plan.
