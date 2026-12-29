# Couche offline

Ce dossier contient tout ce qui permet à l'appli de s'utiliser sans réseau : une
base IndexedDB, une file d'attente d'écritures, le rejeu de cette file vers
`POST /sync`, une recherche locale et les hooks React qui exposent l'état. Il est
écrit pour être copié dans barrins-project ; seul le dossier `vtes/` est propre à
ce dépôt.

> Depuis le 2026-11-17, aucun portage n'est prévu : gurchon-hall et
> barrins-project sont décorrélés (CLAUDE.md §1) et le Lot 10 est retiré. La
> séparation entre `core/`, `react/` et `vtes/` reste comme organisation du code.
> Les sections « Pour Barrin » et les notes qui s'adressent à Barrin décrivent
> l'intention d'origine ; leur contenu technique (montée de version sur une base
> en service, magasin de détails) vaut toujours pour gurchon.

Le contrat côté serveur est décrit dans `docs/reference/sync.md`. Ce fichier
ne le répète pas : il dit comment la couche client le tient.

## Organisation

```text
offline/
├─ core/            générique : file, moteur de rejeu, repli de texte, base de base
├─ react/           générique : provider et hooks (état de la file, connectivité)
├─ vtes/            propre à VtES : schéma Dexie, opérations, lectures, transport
├─ tools/           générateurs des tables du repli de texte
├─ apiRoutes.ts     préfixes de l'API, exclus du service worker
└─ registerServiceWorker.ts   à importer directement, absent du barrel (voir plus bas)
```

Règle de dépendance : `core/` et `react/` n'importent rien de `vtes/` ni du client
d'API généré. `vtes/runtime.ts` est le seul fichier qui assemble le tout.

## Ce qui est générique (à copier tel quel)

- `core/db.ts` : `OfflineCoreDb`, une base Dexie avec quatre tables (`outbox`,
  `refs`, `meta`, et `settled` depuis la version 2). Une base d'application en
  hérite et ajoute ses tables.
- `core/outbox.ts` : la file. `enqueue`, `enqueueAll` (Lot 9), `list`, `counts`,
  `reissue`, `discard`.
  Option `retainSettled` : voir « Entre le verdict et le rafraîchissement ».
- `core/settled.ts` : les opérations tranchées en attente de rafraîchissement
  (`lastSettledSeq`, `readSettled`, `pruneSettled`).
- `core/references.ts` (Lot 7) : `collectClientRefs`, un marcheur de références client
  qui lit des chemins déclarés par l'adaptateur (`data.rows[].who`), et `groupCascades`,
  qui range sous la création refusée les refus qui la désignent. Le genre d'une
  référence y est une chaîne opaque.
- `core/assertNever.ts` : garde d'exhaustivité des `switch` sur le type d'opération.
- `core/syncEngine.ts` : le moteur. `start`, `stop`, `flush`, `getStatus`,
  `subscribe`, `whenIdle`, `whenDrained`, `resumeAfterAuthentication` (Lot 6,
  cf. « Pause d'authentification » plus bas).
- `core/foldText.ts` : `foldText` et `containsFolded`, le repli casse et accents ;
  `compareFolded` et `compareFoldedKeys` (Lot 12), le tri des noms.
- `core/appUpdate.ts` (Lot 12) : `AppUpdateStore`, la version de la coquille qui
  attend d'être prise (`offer`, `dismiss`, `apply`), sans rien savoir du service
  worker.
- `core/types.ts` : `SyncTransport`, `SyncVerdict`, `OutboxEntry`, `TransportResult`
  (dont l'état `unauthenticated`, Lot 6).
- `react/` : `OfflineProvider`, `useSyncStatus`, `useConnectivity`,
  `useRejectedOperations`, `useFlush`, `useLiveQuery`, et `useAppUpdate` (Lot 12),
  qui croise la version en attente avec l'état de la file.
- `apiRoutes.ts` : la liste des préfixes de l'API. À adapter, c'est le seul endroit.

Ce que le cœur suppose du serveur : chaque opération porte `operation_id`,
`recorded_at` et `type`, et le serveur répond par un verdict `applied`,
`replayed` ou `rejected` par opération, dans un lot ordonné. Si l'API de Barrin
suit le même protocole, rien d'autre n'est à écrire dans `core/`.

## Ce qui est propre à VtES

- `vtes/db.ts` : les tables miroirs (`stock`, `decks`, `deckCards`, `cards`,
  `cardSets`, `languages`, puis `players`, `venues`, `tournaments`, `games` au
  Lot 7) et les versions du schéma (1 à 5, cf. « Versionnage du schéma
  IndexedDB » plus bas).
- `vtes/references.ts` (Lot 7) : genres de références, table création -> genre
  (`CREATION_BINDINGS`) et champs de référence de chaque type d'opération
  (`REFERENCE_FIELDS`, `referencesOf`). Voir « Chaîner des références de plusieurs
  genres ».
- `vtes/families.ts` : famille d'une opération par préfixe de son type, pour que
  chaque miroir n'efface de `settled` que la sienne.
- `vtes/playRules.ts` : `certainGameWin`, bilan provisoire d'un tournoi et ronde
  suivante, les règles de partie que le client suggère sans les imposer.
- `vtes/operations.ts` : un constructeur par type d'opération du contrat (vingt
  depuis le Lot 7, dont les douze de la pratique de jeu).
- `vtes/overlayPlay.ts` (Lot 7) : projection des joueurs, lieux, tournois et parties
  (clés `ref:<uuid>`, alias, upsert par nom, bilan provisoire). `overlay.ts` l'appelle
  pour ces douze types.
- `vtes/transport.ts` : `POST /sync` par le client typé généré.
- `vtes/overlay.ts`, `vtes/reads.ts` : ce que l'UI lit.
- `vtes/refresh.ts` : rafraîchissement des miroirs depuis les `GET`.
- `vtes/languages.ts` : le repli sur `XX`.
- `vtes/runtime.ts` : `createVtesOffline()`, qui assemble base, file, moteur et
  actions, et expose `purge()` (Lot 6).
- `vtes/account.ts` : identité locale d'un compte : `dbNameForAccount`,
  `saveLocalAccount`/`readLocalAccount` (copie du dernier `GET /moi` dans la
  base du compte), `rememberActiveAccountId`/`readActiveAccountId`/
  `forgetActiveAccountId` (pointeur hors base, cf. « Multi-compte » plus bas).
- `vtes/legacy.ts` : adoption de la base d'avant les comptes —
  `hasPendingLegacyOperations`, `adoptLegacyDatabase`.

Pour porter la couche : recopier `core/`, `react/`, `apiRoutes.ts` et
`tools/`, puis écrire un `vtes/` équivalent (schéma Dexie, constructeurs
d'opérations, transport, lectures). `vtes/runtime.ts` sert de modèle.

## Utilisation

Au démarrage, une seule fois :

```tsx
const offline = createVtesOffline();

<VtesOfflineProvider runtime={offline}>
  <App />
</VtesOfflineProvider>
```

Le provider démarre le moteur : reprise de la file, écoute de `online` et du retour
au premier plan.

Écrire. Chaque appel range l'opération dans IndexedDB et rend la main ; le réseau
n'est jamais attendu.

```ts
const { actions } = useVtesOffline();
// Depuis le Lot 4, une entrée de collection se désigne par carte × langue ×
// extension (`cardSetId`, `GET /extensions` ou `CardRow.cardSetIds`) ;
// `proxyAllowed` est passé de l'entrée de stock au deck.
await actions.saveStock({ cardId: 12, languageCode: "FR", cardSetId: 3, quantityOwned: 2 });
const { key } = await actions.createDeck({ name: "Malkavien", proxyAllowed: true });
await actions.saveDeckCard(key, { cardId: 12, languageCode: "FR", cardSetId: 3, quantity: 2 });
```

**Acquisition depuis un deck (Lot 4b).** `acquiredQuantity` fait entrer des
exemplaires physiques dans la collection avec la ligne, sans passer par
`saveStock` :

```ts
// Deck déjà monté sur la table : la collection n'a pas encore la carte.
await actions.saveDeckCard(key, { cardId: 12, languageCode: "FR", cardSetId: 3, quantity: 4, acquiredQuantity: 4 });
// Un proxy devient une vraie carte : la ligne perd 2 proxies, la collection gagne 2 exemplaires.
await actions.convertProxies(key, { cardId: 12, languageCode: "FR", cardSetId: 3 }, 2);
```

- `saveDeckCard(deck, input)` : `input.acquiredQuantity` (entier >= 0, omis de la charge
  utile s'il vaut 0). `convertProxies(deck, { cardId, languageCode, cardSetId }, count)`
  est un `saveDeckCard` (même quantité, `proxyQuantity - count`, `acquiredQuantity: count`).
- **Borne côté client, avant la file** : l'acquisition ne peut pas dépasser les
  exemplaires réels que l'écriture ajoute à la ligne (`(quantity - proxyQuantity)` après
  moins avant, l'avant étant lu dans la projection, file comprise ; 0 pour une ligne neuve).
  Sinon `AcquisitionBoundError` est levée et **rien** n'est mis en file. Cela évite un
  `invalid` du serveur, qui reste le garde-fou. Cette borne rend aussi impossible de compter
  deux fois une même saisie sur une ligne déjà écrite.
- **Sans acquisition**, l'entrée de collection n'est exigée que si la ligne consomme des
  exemplaires réels (`quantity > proxyQuantity`) : une carte absente du stock n'est pas
  refusée localement dans ce cas non plus, la file part et le serveur rend `conflict`,
  comme avant (l'entrée peut avoir été créée par une opération précédente du même lot, ou
  par un autre appareil). Une ligne entièrement en proxy (`quantity == proxyQuantity`)
  s'écrit sans entrée : le serveur ne l'exige plus, et aucune n'est créée.
- **Miroir** : la projection crée l'entrée de stock (`quantityOwned = acquis`) ou
  l'incrémente, avec la marque « en attente », en même temps que la ligne.
- **`settled`** : une opération qui acquiert touche deux miroirs. Le rafraîchissement du
  stock retire `acquired_quantity` de l'opération retenue (son effet est repris par le
  miroir, dans la même transaction) ; celui des decks n'efface que les opérations qui ne
  l'ont plus. L'opération sort donc de `settled` après les deux, dans n'importe quel
  ordre, sans double comptage du stock ni ligne qui disparaît.

Lire. Les hooks rendent l'instantané du serveur plus ce qui est encore en file, et
se remettent à jour tout seuls.

```ts
const stock = useLocalStock({ q: "elan" });      // trouve « Élan vital »
const decks = useLocalDecks({ state: "active" });
const cards = useLocalCardSearch({ q: "theo" }); // catalogue mis en cache, avec cardSetIds/latestCardSetId
const cardSets = useLocalCardSets();             // extensions du catalogue (GET /extensions)
```

Suivre la file :

```ts
const { pending, sending, rejected, online, lastError, nextRetryAt } = useSyncStatus();
const refused = useRejectedOperations();
```

Un deck seul, avec trois états distincts :

```ts
const deck = useLocalDeck(key);
// undefined : pas encore lu (premier rendu, ou clé qui vient de changer)
// null      : lu, introuvable sur cet appareil
// LocalDeck : le deck, tous états confondus (actif, archivé)
if (deck === undefined) return <Chargement />;
if (deck === null) return <Introuvable />;
```

Les autres lectures (`useLocalStock`, `useLocalDecks`, `useLocalDeckCards`,
`useLocalCardSearch`) rendent `undefined` tant que la première lecture n'a pas
abouti, puis toujours une liste (vide si rien).

Le catalogue complet (environ 4 200 cartes) ne se charge que sur demande :
`runtime.refresh({ catalog: true })`. Sans lui, la saisie hors ligne ne peut pas
proposer de carte inconnue de l'instantané. Depuis le lot Chercher, il remplit deux
magasins (`cards` et `cardDetails`) : voir « Catalogue enrichi et Chercher ».

### Rafraîchir les miroirs

`runtime.refresh(options)` relit les miroirs depuis les `GET` et ne lève jamais : il
rend un `RefreshReport` (`complete`, `refreshed`, `errors`). Avec `autoRefresh` (défaut),
la couche le lance au démarrage, au retour du réseau et après chaque rejeu.

- **Un seul à la fois, plus un derrière.** Un appel qui arrive pendant une lecture ne
  s'y fond pas (elle a commencé avant lui et peut ne pas voir ce qui vient de se
  passer) : il attend la lecture suivante, que tous les appelants du moment se
  partagent. Leurs options s'additionnent : `refresh()` puis `refresh({ catalog: true })`
  pendant la lecture donnent une seconde lecture, avec catalogue.
- **Il attend la fin de l'envoi en cours** (`engine.whenDrained()`), pour ne pas lire un
  serveur à mi-chemin d'un lot.
- **Ordre des miroirs** : langues, extensions, stock, decks, puis (Lot 7) joueurs,
  lieux, tournois, parties. Les tournois passent avant les parties pour que leur bilan
  soit à jour quand une partie tranchée sort de `settled`. Si les tournois n'ont pas pu
  être lus (401 ou autre erreur), les parties ne sont pas rafraîchies dans ce passage :
  leurs opérations restent dans `settled`, donc projetées avec le bilan recalculé, et le
  rapport est `complete: false`.
- **Les parties se relisent de façon incrémentale** : `GET /parties` ne rend que mon
  résumé, la table vient de `GET /parties/{id}`, lu seulement pour une partie nouvelle
  ou dont `updated_at` a changé. Les tournois, eux, sont relus en détail à chaque fois
  (`GET /tournois/{id}` : bilan et decks admis en finale, qui changent avec une
  *partie* sans que `updated_at` du tournoi bouge). Un 404 sur un détail (ressource
  supprimée entre la liste et le détail) omet la ligne ; un 401 laisse tous les miroirs
  tels quels et se signale par `authRequired`.
- **Garde-fou** : `refreshTimeoutMs` (60 s par défaut). Une lecture qui ne répond jamais
  rend un rapport d'échec et libère la place, au lieu de rendre muets tous les appels
  suivants.
- **Le catalogue à part** (lot Chercher) : il se lit *après* les autres miroirs, hors de
  leur délai de 60 s, sous le sien (`catalogTimeoutMs`, 180 s par défaut : 22 pages de
  200 cartes, environ 500 Ko compressés, qu'une connexion de club lente ne lit pas en
  60 s). Il ne se relit pas quand un verdict de sync tombe pendant sa lecture : il ne
  dépend pas de la file. Hors ligne, rien n'est lu. Un échec du seul catalogue laisse
  le rapport `complete: false` avec une erreur `catalog : …` ou `catalogue sans
  réponse après … ms`, les autres miroirs restant à jour.

`engine.whenIdle()` attend le rejeu **et** son rappel `onFlushed` ; `engine.whenDrained()`
n'attend que l'envoi et les verdicts. Un rappel `onFlushed`, ou ce qu'il déclenche
(`refresh` en est), ne doit jamais attendre `whenIdle()` : le rejeu attend le rappel, qui
attendrait le rejeu. C'était l'interblocage de `refresh` au retour du réseau.

## Ce que la couche garantit

**La clé d'idempotence ne change pas.** `operation_id` est tiré quand l'utilisateur
saisit, puis stocké avec l'opération. Rien ne le régénère : ni un échec réseau, ni un
rechargement, ni une mise à jour du service worker (la file vit dans la page, pas
dans le worker). Une opération en file ne se modifie pas : le serveur refuserait un
rejeu de la même clé avec un autre corps (`mismatched_replay`).

**Un refus ne se rejoue pas tel quel.** Il reste dans la file avec son motif, et
`useRejectedOperations` le donne à l'UI. Pour le corriger, `outbox.reissue(id,
transform, { position })` crée une nouvelle opération, sous une nouvelle clé, à la même
place dans la file (`position: "same"`, défaut) ou en fin de file (`"end"`, pour une
correction qui exige une opération postérieure à ce qui est déjà saisi). `outbox.discard(id)` l'abandonne. Un refus n'a aucun effet local : la lecture
est recalculée depuis l'instantané, il n'y a rien à défaire.

**Une seule requête à la fois.** Un verrou par onglet et, quand le navigateur l'offre,
un verrou Web Locks entre onglets. Un `flush()` demandé pendant un rejeu en ajoute un
de plus à la fin, sans envoi parallèle.

**Rien ne se perd.** Réseau coupé, 503, autre 5xx, réponse incomplète : le lot repart
en attente sous les mêmes clés et le moteur réessaie avec un délai qui double (1 s,
2 s, 4 s, jusqu'à 60 s). Un 503 accompagné de `Retry-After` allonge ce délai s'il le
faut, sans jamais le raccourcir. L'événement `online` relance tout de suite.

**Un 422 ne bloque pas la file.** Le lot est coupé en deux, récursivement, jusqu'à
isoler l'opération mal formée. Elle est refusée localement (`invalid_request`), les
autres passent.

**Un 401 met le rejeu en pause, il ne le rend pas indisponible (Lot 6).** Voir
« Multi-compte et pause d'authentification » plus bas pour le détail : contrairement
au 422, aucune bissection (un 401 ne désigne aucune opération) ; contrairement à un
503, aucun backoff programmé. Le lot entier reste `pending`, intact, jusqu'à un appel
explicite de `resumeAfterAuthentication()`.

**L'ordre est celui de la saisie.** La file n'est jamais réordonnée ni compactée ; les
lots sont de 200 opérations au plus.

**Le deck créé hors ligne garde la même clé.** `LocalDeck.key` vaut `ref:<uuid>` pour
un deck créé sans réseau, avant comme après sa synchronisation. La correspondance
référence vers `deck_id` est dans la table `refs`, qui survit aux redémarrages.

## Multi-compte et pause d'authentification (Lot 6)

Le pilote sort du mono-utilisateur : une session côté serveur (cookie `HttpOnly`,
14 jours fixes, `docs/lots/06-comptes/plan.md`), un compte par donnée privée. Ce que la
couche offline en tient, dans l'ordre où l'étape D (écrans, hors de ce paquet) en a
besoin.

### Pause sur 401, pas indisponibilité

`TransportResult` (`core/types.ts`) porte un état `unauthenticated` à côté de `ok`,
`invalid` et `unavailable`. `vtes/transport.ts` le rend sur un 401 de `POST /sync`
(pas de session, expirée ou révoquée). Le moteur (`core/syncEngine.ts`) le traite comme
une **pause**, pas comme une panne transitoire :

- **aucune bissection** : un 401 ne désigne aucune opération en particulier,
  contrairement à un 422 ;
- **aucun backoff, aucune minuterie programmée** : contrairement à un 503, rien ne se
  reprogramme tout seul ;
- **aucun refus local, aucune purge** : tout le lot reste `pending`, sous ses clés,
  exactement comme avant l'envoi ;
- **aucun nouvel essai automatique** tant que la pause tient : ni l'événement `online`,
  ni le retour au premier plan, ni une nouvelle saisie ne relancent l'envoi (ils le
  feraient tourner en boucle contre le même 401, en silence). Un `flush()` **manuel**
  tente quand même, comme hors ligne. C'est un attribut d'appel explicite, pas d'un
  déclencheur automatique.

`engine.getStatus().authRequired` (donc `useSyncStatus().authRequired`, déjà généralisé)
dit à l'UI qu'une reconnexion est nécessaire. La reprise se fait par
`engine.resumeAfterAuthentication()` : lève la pause puis tente un envoi, exactement
comme `flush()` (c'est littéralement la même chose, sous un nom explicite pour l'appelant).
Si la session est encore invalide, le transport répond de nouveau `unauthenticated` et le
lot repart en pause, intact. **Point d'entrée pour l'étape D** : appeler cette méthode une
fois la reconnexion (`POST /connexion`) confirmée.

`vtes/refresh.ts` distingue le même cas sur un `GET` : `unwrap()` lève `RefreshAuthError`
(sous-classe de l'erreur de lecture ordinaire) sur un 401, et `runtime.ts` la convertit en
`RefreshReport.authRequired = true` plutôt que de l'ajouter à `errors` : le miroir
concerné n'a pas bougé (l'écriture n'a lieu qu'après avoir tout lu avec succès), ce n'est
donc ni une perte de données ni une erreur de lecture au sens où `CatalogProvider` et le
reste de l'UI l'affichent aujourd'hui (voir « Point ouvert pour l'étape D » ci-dessous).

**Le cœur ne sait rien de plus.** `core/syncEngine.ts` et `core/types.ts` ne connaissent
ni compte ni cookie : `unauthenticated`/`authRequired` signalent seulement qu'un envoi est
suspendu faute d'authentification. C'est ce qui rend le mécanisme réutilisable tel quel
pour Barrin, à condition que son API réponde aussi 401 pour signaler une session absente
ou expirée sur `/sync`.

**Consommé côté étape D.** `features/catalog/CatalogProvider.tsx` distingue désormais
`authRequired` de `errors` (un 401 pendant un rafraîchissement n'est plus affiché comme
une panne générique) ; `features/auth/AuthWatcher.tsx` et `ReconnectBanner.tsx` lisent
`useSyncStatus().authRequired` pour, respectivement, faire passer l'écran en mur de
connexion quand la file est vide et afficher un bandeau non bloquant sinon ;
`features/auth/AuthGate.tsx` appelle `engine.resumeAfterAuthentication()` après une
reconnexion réussie. Ces fichiers sont hors du périmètre de ce paquet (`offline/`) et de
l'étape C : vérifiés ici seulement pour s'assurer que l'API exposée (`authRequired`,
`resumeAfterAuthentication`, `RefreshReport.authRequired`) est bien celle qu'ils
consomment, pas relus pour leur propre compte.

### Une base IndexedDB par compte

`vtes/account.ts` :

- `dbNameForAccount(userId)` rend `gurchon-hall-offline-u<id>` ; `createVtesOffline({
  dbName })` l'utilise directement (l'option existait déjà, elle n'attendait que d'être
  branchée à un nom par compte).
- `saveLocalAccount(db, account)` / `readLocalAccount(db)` : copie non secrète du dernier
  `GET /moi` (`id`, `email`, `username`, `role`, jamais de jeton ni d'empreinte : le
  cookie `HttpOnly` n'est ni lisible ni nécessaire ici), écrite **dans la base du
  compte** (table `meta`). Permet d'afficher « connecté en tant que X » hors ligne, sans
  réseau.
- `rememberActiveAccountId(userId)` / `readActiveAccountId()` / `forgetActiveAccountId()` :
  un pointeur **hors de toute base IndexedDB** (en `localStorage`) vers le compte actif
  sur cet appareil. Nécessaire pour résoudre l'œuf et la poule : `dbName` doit être connu
  *avant* d'ouvrir une base, donc avant de pouvoir y lire quoi que ce soit. Un identifiant
  de compte n'est pas secret (`docs/lots/06-comptes/decisions.md` accepte déjà les identifiants
  séquentiels comme oracle mineur). **Décision non dictée mot pour mot par
  `docs/lots/06-comptes/plan.md`** (qui place la copie de `/moi` « dans la base locale »,
  sans trancher comment retrouver cette base avant de l'ouvrir) : à valider côté
  orchestrateur/architecte si un autre mécanisme est préféré pour Barrin (ex. lire la
  liste des bases IndexedDB existantes au démarrage plutôt qu'un pointeur `localStorage`).

Flux attendu côté étape D :

```ts
// Connexion réussie (POST /connexion -> UserRead) :
const dbName = dbNameForAccount(user.id);
rememberActiveAccountId(user.id);
const runtime = createVtesOffline({ dbName });
await saveLocalAccount(runtime.db, user);
// ... éventuelle adoption (ci-dessous), puis runtime.start().

// Démarrage à froid, sans repasser par le réseau :
const id = readActiveAccountId();
if (id !== null) {
  const runtime = createVtesOffline({ dbName: dbNameForAccount(id) });
  // runtime.db a déjà la dernière identité connue (readLocalAccount), utilisable
  // hors ligne ; une vérification GET /moi en ligne confirme ou corrige ensuite.
}
```

### Adoption de la base d'avant les comptes

`vtes/legacy.ts` :

- `hasPendingLegacyOperations()` : vérification seule, sans effet de bord. Y a-t-il, sur
  cet appareil, une base nommée `gurchon-hall-offline` (`LEGACY_DB_NAME`, l'ancien nom par
  défaut) avec des opérations en attente ? Sert à décider si l'étape D doit proposer la
  confirmation (« Des saisies faites avant les comptes attendent sur cet appareil. Les
  rattacher à `<nom>` ? »).
- `adoptLegacyDatabase(targetDbName)` : recopie la file, `settled` et les correspondances
  `client_ref` **sans modification** (mêmes `operation_id`, même corps, donc la même
  empreinte d'idempotence qu'avant : un rejeu reste un rejeu) dans la base du compte qui
  vient de se connecter, puis supprime l'ancienne base. Les miroirs ne sont **pas**
  recopiés : `runtime.refresh()` les recharge depuis le serveur. Seul le rang local
  (`rank`, jamais envoyé au serveur) est décalé pour s'ajouter à la suite de ce que la
  base cible contient déjà, sans jamais réordonner. Ne demande aucune confirmation
  elle-même : c'est le rôle de l'étape D, **avant** d'appeler cette fonction. Rend
  `{ adopted: false, operations: 0 }` sans rien changer si la base historique n'existe
  pas ou si sa file est vide.

### Déconnexion : en ligne seulement

Rien, dans ce paquet, ne purge une base locale de son propre chef : `createVtesOffline()`
ne fait jamais disparaître de données sans qu'on le lui demande explicitement.

- **Savoir si l'appareil est en ligne** pour désactiver le bouton de déconnexion hors
  ligne (le cookie étant `HttpOnly`, le client ne peut hors ligne ni l'effacer ni faire
  supprimer la session côté serveur) : `engine.getStatus().online` (donc
  `useConnectivity()`, déjà générique) suffit, aucun mécanisme nouveau n'a été ajouté ici.
- **`runtime.purge()`** (nouveau, `vtes/runtime.ts`) supprime la base IndexedDB du compte
  **en entier** : miroirs, file, `settled`, correspondances `client_ref`. Arrête le
  moteur et ferme la base au passage. Le precache du service worker (coquille de
  l'application) n'est pas concerné et n'est pas touché.
- **Ordre impératif, à respecter par l'étape D** : appeler `POST /deconnexion` **d'abord**,
  et n'appeler `purge()` qu'**après** sa réponse, succès ou 401 (qui dit que la session
  était déjà morte côté serveur). Jamais avant : purger la base locale en laissant le
  cookie en place donnerait, au retour du réseau, une application « déconnectée » dont une
  éventuelle requête encore en vol partirait sous le compte précédent. `purge()` ne parle
  jamais au serveur de son côté ; c'est à l'appelant de respecter cet ordre.
- **D3 du brief (file non vide → avertir puis purger sur confirmation)** : l'avertissement
  et la confirmation sont à l'écran (étape D) ; ce paquet fournit seulement la mécanique
  (compter la file via `outbox.counts()`/`useSyncStatus()`, puis `purge()` une fois
  confirmé).
- **`purge()` ne touche pas au pointeur `localStorage`** (`forgetActiveAccountId`) :
  volontairement séparé, pour rester symétrique avec la connexion
  (`rememberActiveAccountId`, non lié à `createVtesOffline`) et ne pas coupler
  `runtime.ts` à un mécanisme propre à ce dépôt. L'étape D appelle les deux :

  ```ts
  // await apiClient.POST("/deconnexion") d'abord, quel que soit son statut (204 ou 401) :
  await runtime.purge();
  forgetActiveAccountId();
  ```

### `credentials: "include"` et nouvelles routes

- `frontend/src/api-client/client.ts` configure `credentials: "include"` sur le client
  partagé (`apiClient`) : nécessaire pour que le cookie de session parte sur chaque
  requête, y compris cross-origin (front et back sont deux origines distinctes même en
  développement). `vtes/transport.ts` réutilise ce client sans rien reconfigurer ; toute
  route d'authentification appelée directement par l'étape D (hors de ce paquet, en
  ligne seulement) en bénéficie aussi du moment qu'elle passe par `apiClient`.
- `apiRoutes.ts` liste désormais `/inscription`, `/connexion`, `/deconnexion`, `/moi` :
  nécessairement en ligne (on ne vérifie pas un mot de passe hors ligne), donc jamais de
  route cliente portant ces noms, pour la même raison que `/decks` ou `/sync`.

### Pour Barrin

Ce qui doit en sortir réutilisable (voir aussi `docs/lots/06-comptes/decisions.md`, points
« Côté client, une base IndexedDB par compte », « 401 = pause du moteur de sync » et
« Déconnexion : avertir, puis purger sur confirmation ») : la pause sur 401 dans `core/syncEngine.ts` (générique, sans notion de
compte) ; `dbNameForAccount`/l'option `dbName` pour une base par compte ; la règle
« déconnexion en ligne seulement » (`purge()` après la réponse serveur, jamais avant) ;
`adoptLegacyDatabase` comme modèle pour migrer une file mono-utilisateur existante vers
un compte. Le pointeur `localStorage` du compte actif (`account.ts`) est, lui, une
décision locale à ce dépôt (cf. ci-dessus) : à revoir au cas par cas.

## Chaîner des références de plusieurs genres dans un même lot (Lot 7)

Un lot peut créer un deck, un lieu, un tournoi, deux joueurs puis une partie qui
les nomme tous, chacun désigné par la `client_ref` de sa création. Ce que cela
demande à l'adaptateur, et que le cœur ne sait pas faire seul :

- **Le genre voyage avec la correspondance.** Les identifiants serveur se recouvrent
  d'un genre à l'autre (le joueur 12 et le deck 12 coexistent) ; les `client_ref`, eux,
  sont des UUID et ne se recouvrent pas. `RefBinding.kind` (texte opaque pour le cœur,
  absent = le genre historique, ici un deck) est rangé au verdict, sans cran Dexie :
  c'est un champ non indexé. Tout code qui **retourne** la table `refs` (identifiant ->
  référence, comme `overlay.ts`) doit d'abord filtrer par genre (`bindingsOfKind`),
  sinon le deck 12 prend la référence du joueur 12.
- **Une table création -> genre -> champ d'identifiant.** `toVerdict` lit
  `CREATION_BINDINGS[type]` pour savoir quel champ de la ressource du verdict
  (`deck_id`, `player_id`, `venue_id`, `tournament_id`, `game_id`) porte l'identifiant
  de la création, et le range avec son genre. Un nouveau genre se déclare en une ligne.
- **Une table type d'opération -> champs de référence.** `REFERENCE_FIELDS` dit où
  chaque type désigne d'autres ressources (`deck`, `data.venue`,
  `data.participations[].player`…). `referencesOf(operation)` en tire ce que
  l'opération crée et ce qu'elle désigne par référence client ; une désignation par
  identifiant serveur, ou `{"me": true}`, n'est pas une dépendance. Le cœur fournit le
  marcheur (`collectClientRefs`) et le regroupement (`groupCascades`), pas la liste des
  champs.
- **Les refus en cascade.** Si la création d'un joueur est refusée, la partie qui le
  nomme l'est aussi (`unresolved_client_ref` ou `not_found`). `groupCascades(refusées,
  referencesOf)` les range sous leur racine : l'écran de synchronisation montre la
  cause une fois, et la correction de la racine (`reissue`, au besoin en fin de file)
  suffit souvent à rendre les autres rejouables telles quelles.
- **Les clés de surcouche** (`PlayerKey`, `VenueKey`, `TournamentKey`, `GameKey`,
  comme `DeckKey`) valent `ref:<uuid>` avant et après la synchronisation d'une création
  hors ligne, `id:<n>` pour ce qui vient du serveur. Les cinq types ont la même forme :
  TypeScript ne les distingue pas, c'est la table consultée qui les distingue.
- **Un miroir ne vide que sa famille de `settled`** (`vtes/families.ts`) : relire les
  joueurs n'efface pas une partie tranchée dont le miroir n'est pas encore à jour.

## Pratique de jeu : joueurs, lieux, tournois, parties (Lot 7)

**Écrire.** Une action par type d'opération, toutes par la file :

```ts
const { actions } = useVtesOffline();
const club = await actions.ensureVenue("Club de Lyon");     // { created, key, clientRef, entry }
const tournoi = await actions.createTournament({
  name: "Régionaux", startDate: "2026-10-24", venue: club.key,
  deckPolicy: "multi", finalDeckRule: "free_choice",
});
const marc = await actions.ensurePlayer("Marc");
const partie = await actions.createGame({
  tournament: tournoi.key, venue: club.key, roundType: "preliminary", roundNumber: 1,
  playerCount: 4,                                   // playedAt : maintenant par défaut
  participations: [
    { player: "me", deck: "ref:<uuid du deck>", seat: 2, victoryPoints: 2.5, gameWin: true },
    { player: marc.key, seat: 1 },
  ],
});
await actions.updateGame(partie.key, { table: [...] });   // table COMPLÈTE, table connue seulement
await actions.updateTournament(tournoi.key, { deckPolicy: "mono" }); // envoie final_deck_rule: null
```

- Les créations rendent `{ clientRef, key, entry }` ; la clé `ref:<uuid>` désigne la
  ressource aussitôt, avant et après le verdict. Toute désignation (`venue`, `tournament`,
  `player`, un deck…) accepte une clé `id:<n>` / `ref:<uuid>` ou un sélecteur
  (`{ id }`, `{ clientRef }`) ; `"me"` désigne ma ligne.
- Les champs non fournis sont omis, un `null` explicite part (remettre à zéro). `data`
  et `table` d'un `game.update` ne sont écrits que s'ils sont fournis : `data: {}` et
  `data` omis n'ont pas la même empreinte, la file garde le corps exact.
- `ensurePlayer` / `ensureVenue` ne mettent rien en file si le nom existe déjà
  (casse et accents ignorés, « Moi » exclu pour les joueurs). Le serveur fait de toute
  façon un **upsert par nom** : un `applied` ne veut pas dire « créé », et deux
  références peuvent désigner le même joueur.
- `updateGame` avec `table` lève `GameTableUnknownError` si la table de la partie est
  inconnue (`LocalGame.table === null`) : la remplacer d'un bloc effacerait les adversaires.

**Lire.** `useLocalPlayers`, `useLocalVenues`, `useLocalTournaments({ q, from, to })`,
`useLocalGames({ tournamentKey, casual, deckKey, venueKey, from, to })` rendent une liste
(`undefined` tant qu'elle n'est pas lue) ; `useLocalPlayer`, `useLocalVenue`,
`useLocalTournament`, `useLocalGame` prennent une clé et rendent `undefined` (pas lu),
`null` (introuvable ici) ou la ressource. Les versions sans hook sont les `read*` de
`reads.ts`. Les parties se trient de la plus récente à la plus ancienne, les tournois par
date de début décroissante, les joueurs avec le « Moi » en tête.

- **Clé canonique et alias.** Chaque ressource porte `key` et `aliases` (`id:<n>`,
  chaque `ref:<uuid>` liée) ; les hooks « par clé » et les filtres retrouvent par n'importe
  laquelle, donc une sélection tenue par l'UI survit au verdict. Dans le cas rare d'un
  upsert, la clé canonique d'un joueur peut passer d'une référence à l'autre entre la file
  et le miroir : toujours retrouver par `findByKey` / les hooks, ne pas comparer des clés
  à la main.
- **Table d'une partie.** `LocalGame.table` : `LocalTableLine[]` (`playerKey`, `isMe`,
  `deckKey`, `seat`, VP et GW sur ma seule ligne), ou `null` si inconnue. Une partie saisie
  hors ligne la porte d'emblée. Tant que le miroir des joueurs n'a jamais été lu, ma ligne
  porte la clé `id:0` : se fier à `isMe`, pas à la clé.
- **Bilan d'un tournoi.** `LocalTournament.summary` : celui du serveur, recalculé
  localement dès qu'une partie du tournoi a bougé ; `summaryProvisional` est vrai tant
  qu'une saisie du tournoi est encore en file. `admissibleFinalDecks` (`DeckKey[] | null`)
  vient du dernier rafraîchissement et n'est jamais recalculé hors ligne.
- **GW omis.** Comme le serveur (`resolved_game_win`), la projection prend pour GW d'une
  ligne le GW déclaré, sinon le GW certain que donnent ses VP (`certainGameWin`), sinon
  rien : le bilan provisoire compte donc le même GW que le serveur comptera.
- **Nom du tournoi d'une partie.** Recopié du tournoi projeté ; `null` dès que la partie
  n'a plus de tournoi.
- **Compteurs** (`gameCount`, `tournamentCount`) : ceux du serveur, qui ne suivent pas la file.
- Pour la ronde à proposer : `nextRoundNumber(parties du tournoi.map(roundNumber))` ;
  pour le GW : `certainGameWin` (`playRules.ts`).

**Libellés et corrections** (hors de ce dossier, `features/sync/`) : `describeOperation.ts`
(pur, un libellé par type), `playCorrection.ts` (pur, champs et brouillon de correction)
et `PlayCorrectionFields.tsx`. L'écran Synchronisation range les refus en cascade sous
leur racine (`groupCascades` + `referencesOf`).

## Plusieurs opérations pour une saisie (Lot 9)

Une saisie produit parfois plusieurs opérations : importer un deck de VDB, c'est un
`deck.create` puis 40 à 70 `deck_card.upsert`. Rangées une par une, une fermeture
d'onglet au milieu laisserait un deck à moitié monté dans la file, et le serveur
l'appliquerait tel quel. `Outbox.enqueueAll(items)` range le lot **en une seule
transaction IndexedDB** : tout ou rien.

```ts
await outbox.enqueueAll([
  { operation: creation, createsRef: clientRef },
  { operation: premiereLigne },
  { operation: secondeLigne },
]);
```

- L'ordre du tableau est l'ordre de la file, à la suite de ce qui y est déjà : le
  moteur enverra la création avant les lignes qui la désignent par sa référence.
- Mêmes contrôles qu'`enqueue`, opération par opération et **dans le lot** : une clé
  déjà en file ou répétée lève `DuplicateOperationError`, une référence réservée déjà
  prise ou réservée deux fois lève `DuplicateRefError`. Un seul refus annule le lot
  entier.
- Une seule annonce (`enqueued` dans l'onglet, `updated` dans les autres) après la
  transaction ; un lot vide ne fait rien. `enqueue` n'est plus qu'un lot d'une
  opération.
- Le **rejeu**, lui, reste opération par opération : la transaction protège la saisie,
  pas l'application côté serveur. Une ligne refusée au rejeu ne défait pas le deck,
  conformément à « la file fait foi, les invariants font loi » (Lot 3). Le lot n'est pas
  non plus un découpage pour le moteur : il peut partir en plusieurs envois de 200.

Rien n'y nomme un deck : c'est le geste à reprendre dans Barrin dès qu'une saisie
produit plusieurs opérations.

Côté VtES, deux actions s'en servent :

- `actions.importDeck({ deck, lines })` : un `deck.create` sous une `client_ref`
  neuve, puis un `deck_card.upsert` par ligne qui la désigne. Rend `{ clientRef, key,
  entries }` ; le deck se lit aussitôt sous `key`. `deck.vdbDeckId` (`vdb_deck_id`) lie
  le deck au deck VDB lu par son adresse, il n'est jamais modifié ensuite.
- `actions.refreshDeck(deck, { deck, removed, saved })` : `deck.update` si le patch a un
  champ défini (le passage en brouillon), puis un `deck_card.delete` par ligne retirée,
  puis un `deck_card.upsert` par ligne écrite. Les retraits passent avant les écritures,
  pour qu'une carte en conflit (plusieurs lignes refaites en une ligne de proxies) puisse
  reprendre la clé d'une ligne retirée. Lève `DeckNotRefreshableError`, sans rien
  ranger, pour un deck absent de l'appareil ou archivé ; ne range rien s'il n'y a rien
  à écrire.

- `actions.serveDeckFromStock(deck, input)` (lot Import VDB) : « Prendre au stock » sur un
  deck existant. Même entrée, même transaction et mêmes refus que `refreshDeck`.

**Puiser dans la collection (lot Import VDB).** `importDeck`, `refreshDeck` et
`serveDeckFromStock` acceptent deux champs facultatifs (`DeckStockServe`) : `transfers`
(transferts d'un autre rangement vers « Non rangé », la destination est lue dans le miroir
des rangements) et `takes` (état final des lignes servies, `proxyQuantity` baissé). Sans
eux, rien ne change. Le champ `dropProxyAllowed` de la v2.2 n'existe plus (voir P12). Les
opérations sont rangées dans l'ordre fixe de `orderDeckWrites` (`deckWrites.ts`, fonction
pure) : `deck.create` ou patch, retraits, lignes toutes en proxy, transferts, prises.
Un refus au rejeu d'un transfert ou d'une prise laisse la ligne
en proxy, jamais un deck amputé. La projection applique chaque opération dans l'ordre : le
deck, le stock transféré et `availableStock` se lisent à jour pendant l'attente.

Les trois reçoivent des écritures déjà calculées (les plans d'import et de mise à jour
vivent dans `features/decks/import/`, en fonctions pures) : la couche offline ne
décide ni des proxies ni des quantités, elle garantit que le lot est rangé d'un bloc
et, pour l'autorisation de proxy, qu'elle est posée juste avant les proxies quand le lot en écrit
(voir P12, plus bas).

Le miroir des decks porte `vdbDeckId` depuis ce lot (`DeckRow.vdbDeckId`, rempli par
`refreshDecks`). Le champ n'est pas indexé, donc **sans version Dexie** : une ligne lue
avant le lot ne l'a pas et se lit « non lié » (`LocalDeck.vdbDeckId === null`) jusqu'au
rafraîchissement suivant.

### Lot 17 : statut et autorisation de proxy calculés par le serveur

**Statut (P11).** Le statut d'un deck (« Complet » ou « En préparation ») est calculé par le
serveur à la lecture : légal et sans proxy, il est complet. L'appareil ne le pose jamais et
ne le déduit pas (la légalité n'a pas de jumelle côté client). La projection ignore le
`status` d'une opération `deck.create` ou `deck.update` : une file de la v2.2 qui en porte
se rejoue sans perte ni refus, et le statut affiché reste **le dernier statut connu du
serveur** jusqu'au prochain rafraîchissement (un deck créé hors ligne s'affiche en
préparation). Limite connue : juste après une écriture locale qui rend un deck complet,
l'appareil ne le dit pas complet avant la synchronisation.

**Autorisation de proxy (P12, révision du 2026-12-12).** L'appareil n'envoie plus jamais de
retrait de l'autorisation de proxy : il n'y a plus d'étape 6 dans `orderDeckWrites`, ni
`needsProxyDrop`, ni `dropProxyAllowed` dans les plans de « Prendre au stock », d'import et de
mise à jour depuis VDB. Le serveur, seul à calculer la légalité, la retire lui-même quand une
écriture de cartes fait passer un deck d'« En préparation » à « Complet » (légal le jour même,
sans proxy) ; un deck illégal qui perd son dernier proxy la garde.

Le serveur décide ce retrait à la fin de chaque lot `/sync`, par deck, et les lots (200
opérations) sont coupés sans égard aux transactions. L'autorisation doit donc passer juste
avant les proxies, pas en tête de transaction : si le lot s'arrêtait après les retraits, le
deck pourrait être rendu complet, l'autorisation retirée, et les lignes en proxy du lot suivant
refusées. Quand une transaction écrit un proxy, `orderDeckWrites` range un
`deck.update { proxyAllowed: true }` au début de l'étape 3, avant la première ligne écrite ;
l'import la met dans le `deck.create` (un deck neuf n'a pas de retrait). Un patch de tête
(mise à jour VDB) reste en tête, sans `proxyAllowed`. `saveDeckCard` fait de même : une
`deck.update { proxyAllowed: true }` précède l'upsert quand la ligne ajoute des proxies, même
si le miroir dit le deck déjà autorisé.

Exemple, mise à jour VDB d'un deck qui retire la carte 9 et ajoute un proxy de la carte 1 :
avant, `deck.update {proxyAllowed:true}`, `deck_card.delete 9`, `deck_card.upsert 1` ;
maintenant, `deck_card.delete 9`, `deck.update {proxyAllowed:true}`, `deck_card.upsert 1`.

Hors ligne, la case « Proxies autorisés » reste cochée jusqu'à la synchronisation, comme le
statut : c'est la limite admise. Après la synchronisation, `refreshDecks` remplace la valeur
locale par le `proxy_allowed` que le serveur rend, au même rafraîchissement que le statut
(`tests/unit/offline/vtesLot17ProxyDrop.test.ts`).

Une file déjà écrite par la v2.2 ou par la branche, qui contient un
`deck.update { proxy_allowed: false }` de fin de transaction, se projette et se rejoue
comme avant (`overlay.ts` applique l'opération) : le serveur l'accepte, ou la refuse en
`conflict` si une prise a été refusée, et le refus se lit dans Synchronisation.

### Lot 18 : changer l'impression d'une part d'une ligne

`actions.reprintDeckCard(deck, input)` (`vtes/reprint.ts`, `vtes/runtime.ts`) range en une
transaction de la file (`Outbox.enqueueAll`) un `stock.transfer` par rangement de
`input.transfers`, puis un `deck_card.reprint`, sans `deck.update`. `input` :
`{ line, target, part: "proxy" | "real", count, transfers? }` (`DeckReprintInput`) ; chaque
transfert est `{ source, quantity }` et va vers « Non rangé », d'où sont prises les cartes de
tout deck, pour la nouvelle impression. L'action ne choisit jamais les rangements : ce
sont ceux que l'utilisateur a choisis (D10). Elle lève `DeckReprintError`, sans rien ranger, si
le deck est inconnu ou archivé, si la ligne ne tient pas la part (`count` de 1 au nombre de
proxies, ou de possédés), si l'impression est celle de la ligne, ou, pour une part possédée, si
les libres du rangement du deck plus les transferts ne couvrent pas `count` (ou si un
transfert dépasse les libres de son rangement). La projection applique l'opération comme le
serveur, d'un bloc, sans écrire sur la collection : `availableStock` voit aussitôt les possédés
libérés de l'ancienne impression et pris de la nouvelle, file comprise.

`useReprintChoices(deckKey, line)` (`readReprintChoices` hors React) rend `{ owned, others }` :
`owned`, les impressions de la collection qui ont au moins un exemplaire libre, avec `free`
(tous rangements, la borne du stepper d'une part possédée), `freeInDeck` et `elsewhere` (les
autres rangements et leurs libres, dans l'ordre de la Collection : les sources possibles des
transferts) ; `others`, pour une part en proxy, les extensions de la carte (hors tampons) croisées
avec toutes les langues, sans les impressions de `owned` ni celle de la ligne.

Aucune version Dexie : la file range l'opération en JSON, et une file v2.3 se rejoue telle quelle
(`tests/unit/offline/vtesLot18Reprint.test.ts`).

### Lot 19 : progression des tutoriels

L'issue d'un tutoriel (`completed` ou `dismissed`, une ligne par compte et par tutoriel) se
lit et s'écrit hors ligne comme le reste, sans écran propre à cette couche.

```ts
actions.recordTutorial(tutorialKey: string, status: TutorialStatus): Promise<Entry | null>
useTutorialProgress(): Map<string, TutorialStatus> | undefined
useShouldProposeDiscovery(): boolean
readTutorialProgress(db): Promise<Map<string, TutorialStatus>>
DISCOVER_TUTORIAL_KEY = "decouvrir-l-application"   ADD_CARD_TUTORIAL_KEY = "ajouter-une-carte"
mergeTutorialStatus(current, incoming) · shouldProposeDiscovery(progress) · TUTORIAL_TITLES
```

`recordTutorial` fusionne le miroir `tutorialProgress` avec la règle du serveur (le plus avancé
l'emporte, jamais de régression) et met un `tutorial.record` en file, **en une seule
transaction** : rien de partiel, aucun appel réseau. Elle rend l'entrée mise en file, ou `null`
sans rien ranger quand l'issue n'apporte rien (déjà à ce statut ou plus avancé, miroir et file
compris). Le miroir se remplit par `GET /moi/tutoriels` (`refreshTutorialProgress`, dernière
étape de `refresh`, qui reprend aussi les `tutorial.record` tranchés) et part avec la base du
compte à la déconnexion confirmée (`purge`). La lecture est le miroir plus la file : un tutoriel
sans issue n'a pas d'entrée, c'est ce qui le fait proposer. Un refus du serveur (`conflict`, plafond
de 100 tutoriels par compte) reste en « refusées » de l'écran Synchronisation, sans renvoi
automatique ; le miroir local, lui, redevient celui du serveur au rafraîchissement suivant.
Tests : `tests/unit/offline/vtesLot19Tutorials.test.tsx`.

## Entre le verdict et le rafraîchissement

Une opération tranchée sort de la file, mais l'instantané du serveur n'est relu que
plus tard. Sans précaution, son effet disparaîtrait entre les deux : un deck créé hors
ligne s'évanouirait de la liste, sa page dirait « introuvable », une quantité de stock
reviendrait à l'ancienne valeur.

La file de VtES est donc créée avec `retainSettled: true`. Dans la **même transaction**
que la sortie de la file, l'opération est copiée dans la table `settled`, et la projection
(`project(snapshot, file, tranchées)`) l'applique avant les opérations en file, sans
marque « en attente ». Une création tranchée connaît son identifiant serveur (table
`refs`) ; son numéro de deck (discriminant) reste vide jusqu'au rafraîchissement. Quand
le miroir contient déjà le deck, il fait foi.

Un rafraîchissement relève le curseur `lastSettledSeq` **avant** de lire le serveur, puis
efface les opérations tranchées jusqu'à ce curseur dans la transaction qui remplace le
miroir (`pruneSettled`) : ce qui a été tranché pendant la lecture reste, la lecture ayant
pu passer avant. Un rafraîchissement qui échoue n'efface rien. Chaque miroir n'efface que
sa famille (stock, decks).

Pour Barrin : activer `retainSettled`, déclarer `CORE_STORES_V2` dans la base, et
appliquer le même protocole dans les fonctions de rafraîchissement. Si une opération
écrit dans **deux** miroirs (Lot 4b : une ligne de deck qui crée du stock), `pruneSettled`
accepte un filtre sur l'entrée entière : le premier miroir relu neutralise sa part de
l'opération retenue (ici, retirer `acquired_quantity`), le second l'efface. Effacer d'un
côté seulement ferait disparaître l'effet de l'autre, ne rien neutraliser le compterait
deux fois.

## Recherche locale

`foldText` reproduit `app.db.folding.fold_text` du back : NFKD, retrait des marques
combinantes, repli de casse. Trois points ne sont pas ceux de JavaScript et sont
compensés par des tables générées :

- `str.casefold()` n'est pas `toLowerCase()` (ß devient ss, ς devient σ) ;
- `unicodedata.combining()` n'est pas `\p{M}` : Python ne retire que les marques de
  classe de combinaison non nulle ;
- les lettres qui ne se décomposent pas restent elles-mêmes : « oe » ne trouve pas
  « Œuvre », « lodz » ne trouve pas « Łódź ».

Les tables sont dans `core/foldData.ts` (généré, ne pas modifier). Pour les
régénérer après un changement de version de Python côté back :

```bash
cd backend
uv run python ../frontend/src/offline/tools/dump_fold_reference.py \
  --source /tmp/fold-source.json \
  --fixture ../frontend/tests/unit/offline/fixtures/fold-parity.json
cd ../frontend
node src/offline/tools/gen_fold_data.mjs /tmp/fold-source.json
```

Le test `tests/unit/offline/foldText.test.ts` compare `foldText` au vrai `fold_text`
Python sur tous les points de code Unicode. Seul écart toléré : un caractère que le
moteur JavaScript connaît et pas la version d'Unicode de Python.

**Tri des noms (Lot 12, A7).** Les lectures rangent les noms comme l'API
(`folded_order`) : nom replié d'abord, nom brut ensuite pour départager « Abbot » et
« abbot », puis les clés propres à chaque liste (langue, extension, discriminant…).
`compareFolded` replie à chaque comparaison ; `compareFoldedKeys` prend le nom replié
déjà calculé (`foldedName` des miroirs), pour les 4 000 cartes de `searchCards`. Les
clés qui ne sont pas des noms (langue, abréviation, date) restent comparées par unités
de code (`compareCodeUnits`). La table de cas est commune aux deux suites
(`backend/tests/fixtures/folded_sort_cases.json`, `tests/unit/offline/foldedSort.test.ts`) ;
une évolution de la règle se fait dans la table et dans les deux implémentations.

`searchCards` (le picker) reste un parcours de `db.cards`, nom anglais seulement. La
recherche de l'écran Chercher, plus riche, filtre un catalogue gardé en mémoire : voir
« Catalogue enrichi et Chercher ».

## Catalogue enrichi et Chercher (lot Chercher)

**Deux magasins à clé identique.** `cards` garde sa forme : c'est la ligne courte que
`readProjection` relit à chaque lecture de l'application, sur tous les écrans. Ce que
les filtres de Chercher demandent (secte, titre, voie, coût, prérequis de clan et de
voie découpés, exigence et disciplines avec leur niveau, types, sectes et titres exigés
lus par le serveur, texte et texte replié, dates de légalité, noms traduits repliés)
vit dans `cardDetails`, ajouté en version 6 sans `upgrade`. C'est le patron proposé à
Barrin : **un miroir qu'on enrichit se double d'un magasin de détails à clé identique,
ajouté sans migration** : aucune ligne n'est vidée, donc un téléphone qui exécute le
nouveau code pour la première fois hors ligne garde son catalogue, son picker et ses
libellés.

**Miroir incomplet, sans marqueur.** `readCatalogState(db)` rend `{ cards, details,
complete }` ; le miroir est complet quand `cardDetails` couvre `cards` (un catalogue
vide ne l'est pas). Il est incomplet après la montée de la version 5, et quand le
catalogue a été lu sur un serveur d'avant le lot Chercher : `refreshCatalog` reconnaît
ce dernier à l'absence des listes que le contrat rend toujours (`translated_names`,
`discipline_links`, `types`, `required_sects`), relit `cards` comme avant et laisse
`cardDetails` tel quel. Les deux magasins sont écrits dans **une** transaction, après
avoir tout lu : une lecture interrompue ne touche à aucun des deux.

**Relecture automatique (P11).** `features/catalog/CatalogProvider.tsx` relance la
lecture du catalogue une fois, en ligne, quand il est vide **ou incomplet**
(`CatalogState.detailsComplete`) ; elle ne se répète pas si le serveur ne rend toujours
pas les détails, le bouton « Mettre à jour » restant là. Un retour du réseau autorise un
nouvel essai.

**Lecture mémoire.** `runtime.catalog` (`CatalogMemory`) lit `cards` et `cardDetails` dans
une transaction, les joint et les indexe (`buildSearchCatalog` : nom sans ponctuation,
initiales, disciplines par code, types, votes du titre), une fois au premier abonné, puis
à chaque changement de l'un des deux magasins (`liveQuery` de Dexie, autres onglets
compris). Un par base de compte, jeté par `dispose()` et `purge()`. Le filtrage
(`filterCards`, `sortCards`, `cardSearch.ts`) est fait de fonctions pures sur ce tableau :
une frappe ne parcourt jamais la base. Hooks : `useSearchCatalog()`,
`useCardSearchStatus(deckKey)` (cartes possédées, cartes du deck choisi, file comprise),
et `useCardSearch(criteria, options)`, qui compose les trois ; les critères doivent être
mémoïsés par l'appelant. Mesure sur 4149 cartes synthétiques (vitest, jsdom) :
`foldText` sur tous les textes 1,7 ms, construction de l'index 10,9 ms. Le texte replié
reste stocké (A4), ce qui garde une seule écriture du repli, à la lecture du serveur.

**Légalité d'une carte.** `cardLegality(bannedOn, legalFrom, on)` rend deux booléens qui
ne s'excluent pas, sur des chaînes ISO, jamais des `Date` ; jumelle de `card_legality`
du back, sur la table de cas commune `backend/tests/fixtures/card_legality_cases.json`.
`todayUtc()` donne la date UTC, comme `_today()` côté serveur. Une carte sans détails
n'est jamais lue comme légale.

**Ancien code face à une base 6.** Vérifié en C1a sous Dexie 4.4
(`tests/unit/offline/vtesDbV6.test.ts`) : le code du Lot 7, qui déclare la version 5,
ouvre une base déjà montée en version 6 à la version installée, sans `VersionError`, et y
lit ses magasins ; `cardDetails` lui est inconnu et reste intact. Un onglet resté ouvert
sur l'ancien code, ou un retour arrière du déploiement, ne bloque donc rien. IndexedDB
seul lèverait `VersionError` en demandant une version plus basse que l'installée : le
constat tient à Dexie 4, à revérifier avant de porter le patron sur une autre version.

**Stockage persistant (P14).** `requestPersistentStorage()` (`core/storage.ts`, générique)
appelle `navigator.storage.persist()` au démarrage (`main.tsx`), sans écran, et ne lève
jamais : `persisted`, `denied`, `unsupported` ou `error`, écrit en console
(`[offline] stockage persistant : …`). Chrome accorde ou refuse sans demander, selon
l'usage de l'origine (une PWA installée est accordée) ; Firefox peut afficher une invite ;
le résultat sur le téléphone est à relever à la main à l'étape F du lot. Un refus
n'empêche rien : le stockage reste « au mieux », comme avant.

## Langue inconnue

`POST /langues` n'a pas d'équivalent dans la file. Une saisie dans une langue absente
de la liste connue (miroir de `GET /langues`, langues déjà en stock, `XX`) part avec
`XX`, à corriger en ligne ensuite. Tant que la liste n'a jamais été lue, les langues
semées par le serveur (`EN`, `FR`, `ES`, `XX`) font foi. Un code vide est refusé.

## Rangements et collection par ligne (Lot 14)

La collection est répartie en **rangements** (`inventory` côté contrat et base,
« rangements » à l'écran) : classeurs, boîtes, tiroirs, et « Non rangé », le rangement
réservé de chaque compte. Une carte × langue × extension a une entrée **par rangement**
qui en contient. Le cœur générique (`core/`, `react/`) ne nomme rien de tout cela : tout
vit dans `vtes/`.

**Miroirs.** `stock` a pour clé `[inventoryId+cardId+languageCode+cardSetId]` ;
`inventories` (`GET /inventaires`) est le miroir des rangements ; `decks` gagne
`inventoryId`. `refreshStock` lit `GET /inventaires` puis `GET /stock` (tous les
rangements, chaque entrée avec son `inventory_id`) avant d'écrire, remplace les deux
miroirs dans **une** transaction et retire de `settled` les opérations des familles
`stock.*`, `bundle.*` et `inventory.*` : un `inventory.delete` tranché verse le contenu
dans « Non rangé », et ne reprendre qu'un des deux miroirs laisserait un instant des
entrées dans un rangement disparu. Un serveur d'avant le lot (pas de `/inventaires`,
entrées sans `inventory_id`) fait échouer le rafraîchissement **avant** toute écriture :
le miroir reste ce qu'il était.

**Surcouche** (`overlayInventory.ts`, `overlayStock.ts`). Une opération sans rangement
vise « Non rangé », ce qui laisse se rejouer une file saisie avant le lot. Un rangement
créé hors ligne se lit sous `ref:<uuid>` avant comme après sa synchronisation (genre
`inventory` des correspondances) ; la création est un upsert par nom, comme les lieux.
Tant que le miroir n'a pas rendu « Non rangé » (base montée, pas encore rafraîchie), un
« Non rangé » provisoire de clé `id:0` tient sa place (`PROVISIONAL_UNSORTED_KEY`).
Transfert (delta, source vidée supprimée, note rapprochée), suppression d'un rangement
(contenu versé dans « Non rangé », quantités additionnées, notes rapprochées par
`mergeNotes`, comme `merge_notes` du serveur). Un rangement que seules des entrées
désignent (supprimé ailleurs) reçoit un rangement provisoire « Rangement n° N » : aucun
exemplaire ne sort du total.

**Lectures.**

| Lecture | Ce qu'elle rend |
| --- | --- |
| `readProjection` / `project` | `stock` (une entrée par rangement, `inventoryKey`), `inventories`, `unsortedKey`, `decks` (`inventoryKey`) |
| `readStock({ inventory })` | les entrées d'un rangement : **« Non rangé » par défaut**, `"all"` pour tous (plusieurs par carte × langue × extension) |
| `readStockLines` / `useLocalStockLines` | la Collection par **ligne** carte × langue × extension (`projectStockLines`, `stockLines.ts`) |
| `readInventories` / `useLocalInventories` | les rangements, « Non rangé » en tête, compteurs recalculés sur la file |
| `readInventory` / `useLocalInventory` | un rangement par clé canonique ou alias |
| `readCardUsage` | `copies` (tous rangements réunis) et `unsortedCopies` (la base d'un `stock.upsert` sans rangement) |
| `availableStock(projection, ligne, deck?, rangement?)` | le disponible d'une entrée dans un rangement : celui donné, celui du deck, sinon « Non rangé » |

**La ligne** (`LocalStockLine`) : `owned` (total possédé) et `zones`, dont la somme des
`count` égale `owned`. Une zone `inventory` porte le **disponible** du rangement
(`owned` de l'entrée moins ce que les zones calculées y prélèvent) ; une zone calculée
(aujourd'hui le deck, `{ kind: "deck", deckKey, takesFrom, count }`) porte son alloué
réel. Les zones calculées viennent de `ComputedZoneSource` : les prêts du Lot 14b s'y
sont ajoutés en déclarant une source de plus (`COMPUTED_ZONE_SOURCES`) et une variante de
`ComputedZoneId`, sans toucher à la répartition (zone `{ kind: "loans" }`, plus bas). Un prélèvement qui dépasserait le
rangement (saisie en file que le serveur refusera) est ramené à ce qui reste.

**Écritures.** `saveStock`, `removeStock` et `depositBundle` prennent un rangement
facultatif (omis : le champ n'est pas écrit, l'empreinte d'une opération d'avant le lot
ne change pas) ; `createInventory`, `updateInventory`, `deleteInventory` et
`transferStock` sont les quatre types nouveaux. `writeStockEntries` (suppression
groupée de la Collection, après la v2.0.1) met en file, en une seule transaction,
une suite de `stock.delete` et de `stock.upsert` : aucun type nouveau.

## Prêts de cartes (Lot 14b, étape C1)

**Schéma.** Version 11 de la base : un magasin `loans` (`VTES_STORES_V10`, clé `id`),
ajouté sans `upgrade` ni changement de clé. Rien n'est vidé : la file, les opérations
tranchées, les correspondances et les autres miroirs sont intacts, et une file saisie
avant la mise à jour (sans opération de prêt) se rejoue telle quelle après la montée
(`tests/unit/offline/vtesLot14bDb.test.ts`). Le miroir est rempli par une seule lecture
de `GET /prets` (`refreshLoans`, lu avec les decks depuis l'étape C2 : voir plus bas) ;
`PlayerRow.loanCount` vient de `PlayerRead.loan_count`. Une ancienne version du serveur
sans `/prets` fait échouer ce seul rafraîchissement : le serveur se déploie avant le client.

**Écritures** (`runtime.actions`, file seule, jamais d'appel réseau) : `createLoan`
(personne par clé ou `{ name }`, un `player.create` rangé dans la même transaction si le
nom est inconnu ; rend `{ clientRef, key, entry, entries }`), `updateLoan`,
`returnLoan` (un delta daté), `deleteLoan`. Leurs constructeurs sont `loanCreate`,
`loanUpdate`, `loanReturn`, `loanDelete` (`operations.ts`). La clé d'un prêt créé hors
ligne reste `ref:<uuid>` après le rejeu.

**Refus hors ligne** (`LoanRefusedError`, `LentDeckError`, rien n'est mis en file) :
« Moi » comme personne, dates incohérentes, prélèvement au-delà des libres d'un
rangement ou des réels non prêtés d'un deck, retour au-delà de ce qui court. D12 est
jugée par la jumelle `loanRules.ts` (cas communs `backend/tests/fixtures/lent_deck_cases.json`)
à `createGame`, `updateGame` (table ou tournoi changés), `updateTournament`
(palier ou dates) et à l'écriture d'un prêt depuis un deck (D15 : tout le tournoi ;
D16 : ma ligne seule). Le serveur reste l'autorité.

**Projection.** `Projection.loans` (`LocalLoan`, lignes, retours, `outstanding`,
`running`) ; `LocalDeck.lentCount` et `LocalDeckCard.lentQuantity` (exemplaires du deck
prêtés, toujours comptés dans le deck) ; un prélèvement depuis un rangement quitte son
libre ; D14 déplace le surplus d'une ligne de deck baissée sous ses prêtés sur « Non
rangé » ; la suppression d'un rangement y reporte ses lignes prêtées. Dans
`projectStockLines`, une zone `{ kind: "loans" }` (« Mes prêts », `lent` + `borrowed`) ;
`LocalStockLine.borrowed` compte les emprunts, jamais comptés dans les libres (proposés à un deck à part depuis D24, plus bas) ; la somme des
zones vaut possédés + empruntés.

**Lectures pour l'écran** : `useLocalLoans`, `useLocalLoan`, `useOverdueLoans`
(`readOverdueLoans`, `overdueLoans`, date locale par `todayLocal`, D9 : échéance strictement
passée et exemplaires encore dehors).

### Étape C2 : un emprunt qui sert un deck, D20 et D12 aux parties

Sans version Dexie nouvelle : le magasin `loans` gardait déjà `deckId` par ligne, et une
file d'avant la mise à jour (un emprunt sans deck) se rejoue telle quelle.

**Un emprunt peut nommer un deck** (D19, C19 à C21). Sa ligne garde son `deckKey` ; un
rangement sur une ligne d'emprunt rend l'opération inapplicable (R14). La projection des
prêts ne touche pas aux decks : elle rend à `overlay.ts` la variation des exemplaires
empruntés par ligne de deck (`LoanDeps.decks.borrow`), qui baisse `proxyQuantity` à l'entrée
et le remonte à la sortie (retour, suppression, modification), à la position de l'opération
dans la file, sans toucher à `quantity`. La sortie rend `proxyAllowed` d'office (D21), à
condition que la ligne existe encore ; le deck est marqué en attente, comme le serveur touche
son `updated_at`. Un prêt que le miroir contient déjà ne baisse pas les proxies une seconde
fois (« le miroir fait foi »). `LocalDeckCard.borrowedQuantity` et
`LocalDeck.borrowedCount` disent combien d'exemplaires sont empruntés ; la zone d'un deck
dans `projectStockLines`, `availableStock` et les prêts depuis un deck ne comptent que les
réels **possédés** (`quantity - proxyQuantity - borrowedQuantity`), les empruntés restant dans
« Mes prêts » (C20). `borrowedInDeck` et `lentFromDeck` (prêts sortants seulement) les
comptent.

**C23, avant D14.** `releaseBeyondDeckLines` fait d'abord sortir du deck les empruntés que la
ligne ne tient plus (sur une ligne du même emprunt sans deck, les plus récents d'abord, les
retours restant sur la ligne d'origine, aucun proxy remis), puis déplace les prêtés contre les
réels possédés qui restent.

**D23 (étape A3, 2026-12-23).** Une carte empruntée qui quitte une ligne gardée dans le deck y
laisse un proxy. La couche n'a pas de règle à elle pour cela : c'est l'écriture de l'interface
qui porte le proxy (le geste, plus un exemplaire et un proxy par carte empruntée qui sort, étape
D3, le « − » à 1 compris, qui écrit (1, 1) au lieu de retirer la ligne), et `saveDeckCard` range déjà `deck.update { proxyAllowed: true }` devant toute ligne qui
ajoute des proxies, dans la même transaction. La projection applique l'autorisation, puis la
ligne, puis la passe C23 ci-dessus, qui fait sortir la carte comme le serveur. Un
`deck_card.delete` (retrait explicite) d'une ligne qui tient des cartes empruntées garde l'effet
de C23, sans toucher à `proxyAllowed`. Table de cas commune `backend/tests/fixtures/borrowed_swap_cases.json`.

**Limite (Lot 17).** À l'entrée d'un emprunt, le serveur retire `proxy_allowed` d'un deck que
la carte rend « Complet » (D21). Le statut étant calculé par le serveur et pas recalculé
hors ligne, l'appareil garde le statut « En préparation » et l'autorisation jusqu'à la
synchronisation, comme pour toute écriture de ligne ; la sortie, elle, rend l'autorisation
tout de suite.

**Refus hors ligne** (`LoanRefusedError`, avant la file) : un emprunt pour un deck archivé,
supprimé ou absent de l'appareil, ou sans assez de proxies de l'impression (la différence
entre les exemplaires voulus et ceux que le prêt modifié y tenait) ; un rangement sur un
emprunt. Une sortie n'est jamais refusée. `checkLoanReturn` désigne la ligne d'un emprunt par
son deck.

**D20 et D12 à leur déclencheur** (`guardChampionship`, `ProxyDeckError` / `LentDeckError`).
La jumelle de D20 est `proxyRules.ts`, sur la table commune
`backend/tests/fixtures/proxy_deck_cases.json` ; `proxyDeckProblems` la nourrit de l'état
**projeté** du deck (ses proxies d'aujourd'hui, les lignes d'emprunt rendues ou non qui le
servent). Seul le deck de ma ligne (D16), à la création d'une partie de tournoi et à la
modification qui fait entrer la partie dans un tournoi, en change, ou change le deck de ma
ligne (C26) ; D12 suit le même déclencheur pour les parties (C27), et le sien pour les
tournois (niveau ou dates), tandis que D20 ne rejuge un tournoi que quand son niveau **entre**
dans les trois championnats. Si les deux refusent, `LentDeckError` porte les deux messages,
D12 d'abord (le texte et le compte : voir « Refus de championnat », plus bas).
D22 : D20 ne contrôle pas un tournoi dont le dernier jour est strictement avant le jour de
l'appareil (`clock.now()`, injectable par `options.clock`) ; D12 reste exact. Un deck inconnu de
l'appareil (supprimé) n'est pas jugé : le serveur le juge sur ses lignes figées au rejeu.

**Rafraîchissement.** Les decks et les prêts se lisent et se remplacent **dans une seule
transaction** (`refreshDecksAndLoans`, deux pas du rapport, « decks » puis « loans », après
les rangements, les joueurs et les lieux), avec le retrait des opérations `deck.*` et `loan.*`
tranchées : un emprunt qui sert un deck change `proxy_quantity`, et deux transactions
auraient fait appliquer deux fois, un instant, une opération tranchée sur un instantané qui la
contient. Si `GET /prets` échoue, les decks sont remplacés quand même et l'erreur est
rapportée sous « loans », le miroir des prêts gardant son état.

**Écran Synchronisation** : `describeOperation` nomme le deck d'un emprunt (« pour le deck
« Banu » »), d'un prêt tiré d'un deck (« depuis le deck … »), d'un retour depuis la ligne du
deck et des cartes et retours d'un `loan.update`.

## Cartes empruntées dans un deck en un geste (D24, v2.5.1)

Une carte empruntée qui ne sert aucun deck y entre par une ligne en proxy, que
l'emprunt remplace aussitôt (C19), dans **une seule transaction** de la file.
Aucune version Dexie, aucun type `/sync` nouveau.

**Lire ce qui se propose.** `borrowedSources(loans)` (pur, à nourrir de
`useLocalLoans`) rend un `BorrowedSource` par emprunt et impression : `loan`,
`cardId`, `languageCode`, `cardSetId`, `quantity` (sans deck), `playerKey`,
`lentOn`, l'emprunt le plus ancien d'abord. `unservedLines(loans, cardId)` rend
les mêmes exemplaires ligne par ligne, et `splitIntoDeck(loan, index, count,
deck)` la liste des lignes d'un emprunt une fois coupé.

**Écrire.** `borrows?: BorrowIntent[]` (`{ loan, cardId, languageCode,
cardSetId, quantity }`) sur `importDeck`, `refreshDeck`, `serveDeckFromStock` et
`saveDeckCard` (`DeckCardSaveInput`). La règle pour l'appelant : les lignes qu'il
écrit (`lines`, `saved`, `takes`, ou la ligne de `saveDeckCard`) comptent les
exemplaires empruntés **en proxy**. Un proxy déjà là se remplace sans écrire la
ligne : `serveDeckFromStock(deck, { borrows })`.

```ts
// Un exemplaire emprunté de plus, ligne neuve.
await actions.saveDeckCard(deck.key, {
  cardId, languageCode, cardSetId, quantity: 1, proxyQuantity: 1,
  borrows: [{ ...source, quantity: 1 }],
});
```

**Ordre** (`appendBorrows`, `vtes/loanDeck.ts`) : les écritures du deck
(autorisation, lignes en proxy, transferts, prises), puis un `loan.update` par
emprunt, toutes coupes réunies, puis `deck.update { proxyAllowed: false }` si le
deck n'autorisait pas les proxies avant le geste et n'en garde aucun. L'emprunt
passe après la prise, qui écrit une quantité de proxies absolue.

**Refus.** `LoanRefusedError`, rien en file : emprunt absent ou sortant, plus
d'exemplaires que l'emprunt n'en a sans deck (lu sur la projection d'**avant** le
geste), deck archivé ou absent, pas assez de proxies de l'impression (lu sur la
projection augmentée des écritures qui précèdent, `readProjection(db, after)`).

**Au rejeu**, chaque opération a son verdict : un emprunt refusé laisse la ligne
en proxy et l'emprunt sans deck, à refaire depuis « Prendre au stock ». La file
peut être coupée entre la ligne et l'emprunt sans changer le résultat.

## Refus de championnat (D25, v2.5.1)

Sans champ nouveau au contrat, ni version Dexie, ni forme `/sync`.

**Compte de D12** (C47, `vtes/loanRules.ts`) : `LentCopies { lentOn, quantity,
returns }`, `lentCopiesDuring`, `tournamentLentCount`, et `lentDeckIssues` qui
prend des `LentCopies`. Une ligne compte sa quantité moins les retours faits au
plus tard au premier jour commun à la ligne et au tournoi. À rebours (C52),
`checkRecordedGames` rend un motif par deck et par tournoi, sur les seules lignes
du prêt écrit.

**Messages** (C48, C49) : « N carte(s) prêtée(s) » et « N carte(s) proxy »,
identiques au serveur. Le `message` de `LoanRefusedError`, `LentDeckError` et
`ProxyDeckError` sépare les motifs par `\n`, D12 avant D20 ; `reasons` et
`problems` restent des listes.

**Affichage** (C50) : `refusalLines(message)` (`vtes/refusalLines.ts`) rend un
tableau de motifs (`RefusalLine`), chacun un tableau de `RefusalSegment
{ text, strong }`. Il sert aux refus locaux (`error.message`) comme à ceux du
serveur (`rejection-reason`). Les tests lisent la section « messages » des deux
tables de cas.

## Versionnage du schéma IndexedDB

Une base IndexedDB a un seul numéro de version pour toutes ses tables. Le schéma
actuel est la version 12 (les versions 7 à 12 sont décrites plus bas ; la 11, au Lot 14b,
ajoute `loans`) ; jusqu'à la 6 : la 1 (`CORE_STORES_V1` plus `VTES_STORES_V1`), la 2 qui
ajoute `settled` (`CORE_STORES_V2`), les 3 et 4 du Lot 4 (`VTES_STORES_V2`,
`VTES_STORES_V3`), la 5 du Lot 7 (`VTES_STORES_V4` : `players`, `venues`,
`tournaments`, `games`, un ajout de magasins sans changement de clé, donc un seul
cran et aucune donnée perdue), puis la 6 du lot Chercher (`VTES_STORES_V5` :
`cardDetails`, même forme d'ajout). Dexie multiplie le numéro par 10 : la version 6
est la version 60 d'IndexedDB. `OfflineCoreDb` ferme sa connexion quand un autre
onglet monte la version (événement `versionchange`) : sans cela, la mise à niveau
resterait bloquée tant qu'un ancien onglet est ouvert. Pour faire évoluer le schéma en temps normal, ajouter un
`this.version(n + 1).stores({...})` avec les seules tables modifiées, et un
`.upgrade()` si des données doivent migrer. Ne jamais réécrire une version déjà
livrée : des navigateurs ont déjà ouvert la base.

**Versions 7 à 10.** La 7 (Lot 8, `deckVersions`, `cardDetails` vidé), la 8 (lot
Compte-rendu, `reportVersions`), puis les deux crans du Lot 14 : la **9** ajoute
`inventories` et supprime `stock` (`VTES_STORES_V8`), la **10** recrée `stock` avec le
rangement en tête de sa clé (`VTES_STORES_V9`) et vide `decks`, qui gagne `inventoryId`.
Les magasins du cœur (file, opérations tranchées, correspondances) ne sont pas touchés :
une file en attente sur un téléphone survit à la montée et se rejoue sans perte, ses
`stock.*` sans rangement visant « Non rangé » comme sur le serveur
(`tests/unit/offline/vtesLot14Db.test.ts`). Les miroirs vidés se rechargent au premier
rafraîchissement ; en attendant, la file se lit sur un « Non rangé » provisoire.
**Ancienne coquille contre base montée :** un onglet resté sur le code d'avant le lot
rouvre la base à la version installée, lit sa file comme avant, mais ne peut plus
réécrire `stock` sous l'ancienne clé (l'écriture est refusée) : il ne peut pas écraser un
rangement par un autre.

**Version 12 (Lot 19).** `tutorialProgress` (`VTES_STORES_V11`, clé `tutorialKey`) : un ajout de
magasin, sans `upgrade`. Rien n'est vidé, ni miroir ni file : une file en attente sur un
téléphone se rejoue sans perte après la montée, et le miroir des tutoriels est vide jusqu'au
premier rafraîchissement (`tests/unit/offline/vtesLot19Tutorials.test.tsx`).

**Cas particulier : changer la clé primaire d'une table.** IndexedDB ne permet pas
de modifier le `keyPath` d'un magasin existant ; Dexie lève `Not yet support for
changing primary key` si on le tente dans un seul cran de version. Le Lot 4 en a eu
besoin pour `stock` et `deckCards` (l'extension s'ajoute à leur clé) : la seule voie
est de supprimer le magasin dans un cran (`{ stock: null }`) puis de le recréer avec
sa nouvelle clé dans le suivant (`db.ts`, `VTES_STORES_V2` puis `VTES_STORES_V3`,
déclarés en version 3 puis 4). Les deux crans se jouent dans la **même** transaction
de mise à niveau pour un navigateur qui ouvre la base pour la première fois, et à la
suite l'un de l'autre pour un navigateur qui a déjà une version antérieure. Pas
besoin de prévoir un cas particulier pour l'un ou l'autre. Un magasin dont seule la
*forme* des lignes change (un champ de plus, comme `cards.cardSetIds` ou
`decks.proxyAllowed` au Lot 4), sans changement de clé, n'a pas besoin d'être
supprimé : un `.upgrade()` qui vide la table suffit à écarter les lignes
incomplètes, le prochain rafraîchissement les recharge dans la forme du contrat.

**Note pour Barrin (D4, `docs/lots/04-inventaire/plan.md`).** Un changement de contrat
qui rend **obligatoire** un champ nouveau (ici `card_set_id`) casse toute opération
restée dans la file d'un client qui n'a pas encore mis à jour son application : le
serveur la refuse en 422 (champ manquant), et la bissection du moteur l'isole comme
n'importe quelle opération mal formée. gurchon-hall a pu se permettre cette rupture
sans période de transition (D4 : base de développement vide, aucun utilisateur réel).
Sur une base en service, l'ordre à respecter est l'inverse : déclarer le champ
nouveau **facultatif** côté contrat le temps que les clients déployés vident leur
file, puis seulement ensuite le rendre obligatoire. Ce que l'empreinte d'idempotence
(`schemas/sync.py`, `fingerprint`, `exclude_unset=True`) permet directement : elle ne
porte que sur les champs effectivement envoyés, donc une ancienne opération sans le
nouveau champ garde la même empreinte tant qu'elle n'est pas rejouée avec un corps
différent.

## Service worker

`registerServiceWorker.ts` importe `virtual:pwa-register`, fourni par le seul plugin PWA de
Vite : le barrel `offline/index.ts` ne le réexporte donc pas (il ne serait pas importable
sous vitest). L'appli l'importe directement : `import { registerServiceWorker } from
"./offline/registerServiceWorker"`.

Les routes de l'API n'ont pas de préfixe `/api`, donc rien ne les distingue d'une
route de l'app. `apiRoutes.ts` les liste, et `vite.config.ts` en fait la
`navigateFallbackDenylist` : une navigation vers `/sync` ne reçoit jamais la coquille
HTML. `/vdb` (Lot 9, lecture d'un deck VDB par le serveur) y est entré avec sa route. Les appels `fetch` de la file ne sont pas interceptés (pas de `runtimeCaching`),
et le precache ne porte que les fichiers du build. Un test compare la liste à
`contracts/openapi.json` : une nouvelle ressource au contrat sans entrée ici fait
échouer la suite.

**Mise à jour en mode `prompt` (Lot 12, A6).** Une nouvelle version installée attend
(`registerType: "prompt"`). `onNeedRefresh` l'offre au store `appUpdateStore`, avec la
fonction qui l'installe et, quand `loadReleaseNotes` est fourni, les notes de la
release servie (`releaseNotes.ts` : `GET /release-notes.json`, hors precache et hors
cache HTTP, 5 s au plus, `null` sur tout échec ; le playbook écrit ce fichier au
déploiement de production, `docs/reference/deploiement.md`). `ReleaseNotes` vaut
`{ tag, releases }` : les releases strictement plus récentes que la coquille et au
plus égales à `tag`, comparées par leurs numéros. `loadReleaseJournal()` rend toutes
les releases du fichier pour `#/compte/versions` ; la dernière copie lue reste en
`localStorage` (`gurchon:release-notes`), hors Dexie, et sert quand la lecture
échoue. À l'installation, `updateSW()` envoie `SKIP_WAITING` au service worker en
attente, qui ne prend la main qu'à ce message (pas de `clientsClaim`). Quand il la
prend, le plugin recharge **chaque onglet** qui l'avait vu attendre ; un filet recharge
la page d'office après `RELOAD_FALLBACK_MS` (10 s) si rien ne l'a fait, pour qu'un
appareil ne reste pas sur l'ancienne coquille sans le savoir.

**Voir vite une nouvelle version (Lot 14).** Le navigateur ne cherche un nouveau
service worker qu'au chargement complet d'une page, et le routeur à hash n'en fait
aucun : un onglet resté ouvert ne le voyait qu'au contrôle horaire. `versionProbe.ts`
lit `GET /health` toutes les 5 minutes (onglet visible, appareil en ligne), au retour
sur l'onglet et au retour du réseau (au plus une fois par 30 s). Dès que la version du
serveur diffère de `__APP_VERSION__`, il appelle `registration.update()`, puis chaque
minute tant que l'écart dure et qu'aucune version n'est proposée. Le contrôle horaire
reste en filet. Cela ne vaut qu'à partir d'une coquille qui porte le sondage : un
appareil en v1.2.2 voit la v2.0.0 au plus tard une heure après l'ouverture de l'onglet.

`useAppUpdate()` rend une vue (`appUpdateViewOf`, fonction pure) :

| Vue | Quand | La popup (bandeau jusqu'au 2026-12-09) |
| --- | --- | --- |
| `hidden` | aucune version, ou « Plus tard » | rien |
| `waiting` | une version attend et `pending > 0` | les notes, « s'installera une fois vos N saisies synchronisées », « Mettre à jour » inactif ; `online` et `authRequired` pour dire pourquoi l'envoi n'avance pas |
| `ready` | une version attend, file vidée de ses saisies en attente | les notes, puis « Mettre à jour » ; `rejected` compté, non bloquant |

Les deux vues visibles portent `notes` (`ReleaseNotes` ou `null`). La popup est
modale : « Plus tard », la croix ou Échap la ferment.

`apply()` ne fait rien hors de `ready` : une saisie arrivée entre l'affichage et le clic
n'est pas suivie d'une installation. « Plus tard » vit en mémoire et ne dure que
jusqu'au prochain démarrage. Pourquoi attendre la file : les lots qui changeront Dexie
ou la forme des opérations `/sync` savent rejouer l'ancienne forme, mais une mise à
jour n'a pas de raison d'en dépendre. Transition : un appareil resté en v1.0 a un
service worker en `autoUpdate`, qui installe la v1.1 tout seul une dernière fois.

Fragments chargés à la demande (depuis la v2.0.0) : quand la nouvelle version prend la
main, son service worker retire de son cache les fragments de l'ancienne. Une page
encore ouverte sur l'ancienne version peut en demander un avant de se recharger ; il
vient alors du serveur, qui garde les fichiers `assets/` des builds précédents
pendant 90 jours et rend 404 pour un fichier absent (rôle `react_frontend`,
`docs/reference/deploiement.md`). Sans ce relais, la page restait blanche jusqu'au
rechargement suivant (staging, 2026-12-09).

Conséquence pour l'UI : ne pas nommer une route cliente comme une ressource de l'API
(`/decks`), elle ne s'ouvrirait plus hors ligne à un rechargement. Préférer un préfixe
dédié ou un routeur à hash.

## Limites connues

- `bundle.deposit` n'est pas projeté dans les lectures : le contenu du produit n'est
  pas mis en cache. Le stock correspondant apparaît au rafraîchissement qui suit la
  synchronisation.
- Les miroirs se rafraîchissent en entier, pas en delta, à une exception près : les
  tables des parties (Lot 7), qu'on ne relit que si `updated_at` a changé. Pour la taille
  de ce projet c'est sans conséquence ; à revoir si Barrin a des volumes plus grands.
- Lot 7 : la liste des parties se lit en une requête, mais les tables en une par partie
  nouvelle ou modifiée (sérielles), et les tournois en une par tournoi à chaque
  rafraîchissement. Un premier chargement d'un long carnet est donc lent ; la suite ne
  coûte que ce qui a changé.
- Lot 7 : les compteurs des joueurs et des lieux, et les decks admis en finale, ne suivent
  pas la file ; ils redeviennent exacts au rafraîchissement.
- Le tri local des noms suit la règle repliée de l'API depuis le Lot 12 ; comme elle,
  il laisse œ, ł ou ø, qui ne se décomposent pas, après z. Au-delà du plan multilingue
  de base, JavaScript compare des unités UTF-16 et SQLite des octets UTF-8 : un nom
  hors de ce plan pourrait se ranger différemment des deux côtés (aucun au catalogue).
- Lot 6 : la mécanique (pause, base par compte, adoption, purge) est testée ici au
  niveau du paquet. `features/auth/`, hors de ce paquet, consomme
  `SyncStatus.authRequired` et `RefreshReport.authRequired` pour le mur et le bandeau de
  reconnexion (« Multi-compte et pause d'authentification ») ; il a ses propres tests
  (`frontend/tests/unit/features/auth/`) et trois scénarios de bout en bout contre le
  vrai back (`frontend/tests/e2e-real/lot6-comptes.spec.ts`).
