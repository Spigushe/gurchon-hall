# Lien avec Master of the Night : ouvrir une partie déjà remplie

> Statut : ouvert le 2026-12-30 au commit `fe4119b` ; format du lien arrêté avec le partenaire, D1 à D6 décidées et P1 à P12 validées par l'utilisateur le même jour, P2, P3 et P6 précisées dans [decisions.md](decisions.md), qui prime ; livré en v2.7.0, en production depuis le 2026-12-31
> Lot : 20, version v2.7.0 (D3)
> Voir aussi : [../../roadmap.md](../../roadmap.md), [../07-parties/decisions.md](../07-parties/decisions.md), [../08-analyse/decisions.md](../08-analyse/decisions.md), [../13-partage/decisions.md](../13-partage/decisions.md), [../../reference/sync.md](../../reference/sync.md)

## But

Un joueur copie son deck depuis Gurchon Hall, le joue dans Master of the Night, puis
clique sur « Envoyer à Gurchon ». L'application s'ouvre sur une nouvelle partie déjà
remplie, avec le bon deck. Il vérifie et enregistre.

Demande de l'utilisateur : **le lien est capté à la volée dès que c'est possible**.
Aucune étape de collage quand la plateforme sait ouvrir l'application, et le moins de
gestes possible quand elle ne sait pas.

## Décisions de l'utilisateur (2026-12-30)

- **D1. La liste jouée est enregistrée.** Si elle diffère de la liste actuelle du
  deck, relire d'abord le deck chez VDB pour confirmer. Si l'écart demeure, la liste
  jouée devient la version qui précède la version actuelle.
- **D2. L'application capte le lien à la volée.**
- **D3. Livraison en v2.7.0** ; le Lot 16 est retardé.
- **D4. « Master of the Night »** peut apparaître dans l'interface.
- **D5. Au changement de domaine de la v3**, l'ancienne adresse redirige vers la
  nouvelle le temps que le partenaire et les joueurs suivent.
- **D6. Un numéro de version peut changer.** Quand la liste actuelle est déjà figée, la
  liste jouée prend son numéro et l'actuelle passe au suivant (P11, cas D).

D3 modifie V21, qui place le Lot 16 avant la coupure vers la v3. À l'ouverture, ajouter
une décision V27 et le point correspondant à la feuille de route.

## Portée

Front et back. Un champ facultatif de plus dans `GameCreate`, donc dans la route
`POST /parties` et dans l'opération `game.create` de `/sync`. Aucune route, aucune
table, aucune révision Alembic, aucun type `/sync` nouveau.

Hors du lot :

- enregistrer sans validation du joueur (n'importe quel lien ajouterait alors une
  partie au compte) ;
- créer un deck à partir de la liste reçue ;
- modifier après coup la liste jouée d'une partie ;
- recevoir les adversaires, que le jeu n'envoie pas ;
- le changement de domaine lui-même ;
- `share_target` et `protocol_handlers` dans le manifeste.

## Le format, arrêté avec le partenaire

### Gurchon vers le jeu

```
https://gurchon.spigushe.com/#/decks/id:42?vdb=7ba857a1c&nom=Guruhi%20Powerbleed&deck=100059=1;100131=3;100518=6;201478=2
```

| Paramètre | Présence | Contenu |
| --- | --- | --- |
| `id:42` (chemin) | obligatoire | identifiant serveur du deck (`LocalDeck.id`) |
| `vdb` | facultatif | `LocalDeck.vdbDeckId` |
| `nom` | facultatif | nom du deck, passé par `encodeURIComponent` |
| `deck` | obligatoire | `VEKN=quantité`, séparés par `;`, chaque carte une seule fois |

### Jeu vers Gurchon

```
https://gurchon.spigushe.com/#/parties?action=nouvelle&v=1&id=85e4d8d6ff1bb3d1&le=2026-12-29T20:15:00Z&joueurs=5&siege=3&pv=2.5&gw=1&ref=g-h:42&vdb=7ba857a1c&deck=100059=1;100131=3;100518=6;201478=2
```

| Paramètre | Contenu | Absent ou illisible |
| --- | --- | --- |
| `v` | version du format, `1` | absent : lien ordinaire « Nouvelle partie » ; autre valeur : message, aucun champ rempli |
| `id` | 16 caractères hexadécimaux, stable pour une partie et un joueur | pas de contrôle de doublon exact |
| `le` | début de la partie, UTC, suffixe `Z` | maintenant |
| `joueurs` | 2 à 5 | 5, le défaut actuel |
| `siege` | 1 = premier à jouer | siège non choisi |
| `pv` | demi-points, avec un point | VP non saisis (`null`), pas 0 |
| `gw` | `1` ou `0`, jamais `1` sous 2 VP | GW non saisi (`null`) |
| `ref` | `g-h:42` (deck de Gurchon) ou `vdb:7ba857a1c` (deck venu de VDB) | rapprochement par la liste |
| `vdb` | identifiant VDB, en plus de `ref=g-h:…` | ignoré |
| `deck` | liste jouée, crypte et bibliothèque, triée par numéro | liste non comparée |

Un champ illisible reste vide et n'annule pas les autres. Une liste abîmée est ignorée
**en entier** : une liste tronquée désignerait le mauvais deck.

Trois confusions à éviter :

- `ref=g-h:42` n'est pas la clé interne `id:42`. Et `ref:<uuid>` existe déjà chez nous
  pour un deck créé hors ligne : ne jamais passer `ref` tel quel à une fonction qui
  attend une `DeckKey` ;
- `deck` donne des quantités totales, `revision` (Lot 13) des écarts signés :
  `parseRevision` ne convient pas ;
- `deck` porte des identifiants VEKN, les lignes de deck des `cardId` du catalogue. Il
  faut convertir.

## Ce que le code fait aujourd'hui

- `parseHash` reconnaît `#/parties?action=nouvelle` et ignore les autres paramètres.
  Un lien du jeu ouvert avant ce lot donne donc une partie vide, sans erreur.
- `#/decks/id:42?…` ouvre déjà le deck : le routeur coupe le chemin au `?`. Rien à
  changer dans les routes pour l'aller.
- `GamesPage` ouvre le formulaire quand `intent !== seenIntent`, puis `consumeIntent`
  nettoie l'adresse par `replaceState`, qui n'émet pas `hashchange`. Deux liens de
  suite portent tous deux `"new"` : le second peut être ignoré.
- `GameFormInitial` ne porte que `tournamentKey` et `roundType`. `GameFormBody` calcule
  son brouillon une seule fois, au montage.
- `initialDraft` propose par défaut le dernier deck joué et le dernier lieu. Pour une
  partie venue du jeu, les deux seraient faux sans que rien ne le montre.
- `createGame` tire toujours un `clientRef` neuf.
- Le client n'envoie jamais de version ni de liste : à la création d'une partie,
  `assign_versions` puis `freeze_decklist` figent **la liste actuelle** du deck. Elles
  reprennent la dernière version si elle est identique, sinon créent la suivante.
- `deck_version` porte l'unicité (`deck_id`, `number`). Les parties et les tournois
  désignent une version par son `id`, pas par son numéro.
- La mise à jour depuis VDB existe (`DeckRefreshStep`, `useReadVdbDeck`,
  `planDeckRefresh`, `actions.refreshDeck`), pour un deck qui a un `vdbDeckId`, en ligne
  et non archivé.
- `AuthGate` démonte l'application quand la session expire. `features/share/listIntent.ts`
  garde déjà une intention en mémoire de module pour ce cas : c'est le patron à suivre.

## Capter le lien à la volée

| Situation | Comportement visé |
| --- | --- |
| Navigateur, application fermée ou onglet neuf | capté au démarrage |
| Navigateur ou PWA, application déjà ouverte | capté sur `hashchange`, sans rechargement |
| Ordinateur, PWA installée depuis Chrome | capté par la PWA (`launch_handler`) |
| Android, PWA installée depuis Chrome | capté par la PWA |
| Android, PWA installée autrement | pas garanti : navigateur, ou collage |
| iPhone, PWA installée | impossible : iOS ouvre Safari, dont le stockage est séparé ; collage dans la PWA |
| Session absente ou expirée | gardé pendant la connexion, repris ensuite |
| Hors ligne, application déjà chargée une fois | capté : l'application vient du precache |

Sources : [notes PWA iOS de firt.dev](https://firt.dev/notes/pwa-ios/) (capture et
stockage), [Chrome, navigation vers une PWA installée](https://developer.chrome.com/docs/capabilities/pwa-navigation-management)
(ordinateur, Chrome 139 et suivants),
[état de la capture des liens](https://levelup.gitconnected.com/the-state-of-link-capturing-in-pwas-ba915a9fbb17)
(Android). À revérifier sur appareils à la recette.

### P1. Un seul point d'entrée

Toutes les sources écrivent dans un petit magasin en mémoire de module,
`features/games/gameLinkStore.ts`, lu par `useSyncExternalStore` :

```ts
receiveGameLink(query: string): void  // incrémente un numéro de réception
releaseGameLink(): void               // partie enregistrée, ou lien abandonné
useReceivedGameLink(): { seq: number; query: string } | null
```

Le numéro `seq` distingue deux réceptions du même lien. Rien n'est stocké sur
l'appareil, comme `listIntent`. Une fermeture de l'onglet perd le lien ; le joueur le
renvoie depuis le jeu.

Les sources :

1. **L'adresse.** `parseHash` rend `{ name: "games", link: <query brute> }`, sans
   `intent`, quand `action=nouvelle` et `v` sont présents. Un effet dans `App`, sur
   toutes les pages, passe la query au magasin puis nettoie l'adresse. Il relit
   `window.location.hash` au moment d'agir : sous `StrictMode`, le second passage ne
   trouve plus rien et ne compte pas deux réceptions. `consumeIntent` sort tôt sans
   `intent` : l'étendre à `link`.
2. **Le collage n'importe où.** Un écouteur `paste` sur `document`, dans `App`. Si le
   texte est un lien de partie, il le reçoit et ouvre Parties. Il ne fait rien si la
   cible est un champ de saisie ou un élément éditable, ni si le texte est autre chose.
3. **Le bouton « Coller un lien »** sur Parties. Secours pour les cas où la plateforme
   n'ouvre pas l'application, l'iPhone d'abord : iOS n'y laisse pas d'autre voie. Au
   clic, `navigator.clipboard.readText()` ; en cas de refus ou d'absence, un champ où
   coller.

`GamesPage` lit le magasin. Elle ouvre `GameForm` avec `key={seq}`.

### P2. Le manifeste

Dans `vite.config.ts` :

```ts
launch_handler: { client_mode: "navigate-existing" },
```

Le type de `vite-plugin-pwa` 2.0.0 l'accepte (vérifié). Rien à changer dans le service
worker : il ne reçoit pas ce qui suit le `#`.

À observer à la recette : sur une PWA déjà ouverte, la navigation doit se réduire à un
`hashchange`. Si le navigateur recharge la page, le chemin « au démarrage » prend le
relais, mais une saisie en cours est perdue.

### P3. Une saisie déjà ouverte

Si un formulaire est ouvert sur Parties, un lien reçu ne le remplace pas. Un encart en
haut du formulaire propose « Ouvrir la partie reçue » (remplace la saisie) et « Garder
ma saisie » (abandonne le lien). Pas de seconde feuille par-dessus la première : deux
`Sheet` empilées se ferment ensemble (`ChoicePanel.tsx`).

Limite : un lien ouvert par l'adresse change de page. Un formulaire ouvert ailleurs
(accueil, tournoi, détail d'une partie) est donc démonté, comme pour tout lien
aujourd'hui.

## Lire le lien

`features/games/gameLink.ts`, fonctions pures. Ce code a été exécuté sur le lien
d'exemple, sa variante encodée (`%3D`, `%3B`) et des liens abîmés :

```ts
import { VDB_DECK_ID_PATTERN } from "../decks/import";

export interface DeckOrigin {
  gurchonId: number | null;
  vdbDeckId: string | null;
}

export interface GameLink {
  id: string | null;
  playedAt: string | null;
  playerCount: number | null;
  seat: number | null;
  vp: number | null;
  gameWin: boolean | null;
  origin: DeckOrigin;
  /** Identifiant VEKN → quantité ; `null` si absente ou abîmée. */
  deck: Map<number, number> | null;
}

export type GameLinkRead =
  | { kind: "none" }
  | { kind: "unsupported"; version: string }
  | { kind: "link"; link: GameLink };

const intIn = (raw: string | null, min: number, max: number): number | null =>
  raw !== null && /^\d{1,3}$/.test(raw) && Number(raw) >= min && Number(raw) <= max ? Number(raw) : null;

function parseDeck(raw: string | null): Map<number, number> | null {
  if (!raw) return null;
  const deck = new Map<number, number>();
  for (const part of raw.split(";").filter(Boolean)) {
    const match = /^(\d{1,10})=(\d{1,3})$/.exec(part);
    if (!match || Number(match[2]) === 0) return null;
    const veknId = Number(match[1]);
    deck.set(veknId, (deck.get(veknId) ?? 0) + Number(match[2]));
  }
  return deck.size > 0 ? deck : null;
}

function parseOrigin(ref: string | null, vdb: string | null): DeckOrigin {
  const own = /^g-h:(\d{1,10})$/.exec(ref ?? "");
  const candidate = ref?.startsWith("vdb:") ? ref.slice(4) : vdb;
  return {
    gurchonId: own ? Number(own[1]) : null,
    vdbDeckId: candidate && VDB_DECK_ID_PATTERN.test(candidate) ? candidate : null,
  };
}

const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

export function parseGameLink(query: string): GameLinkRead {
  const params = new URLSearchParams(query);
  const version = params.get("v");
  if (params.get("action") !== "nouvelle" || version === null) return { kind: "none" };
  if (version !== "1") return { kind: "unsupported", version };
  const id = params.get("id");
  const playedAt = params.get("le");
  const rawVp = params.get("pv");
  const gw = params.get("gw");
  const playerCount = intIn(params.get("joueurs"), 2, 5);
  const vp = rawVp !== null && /^\d(\.[05])?$/.test(rawVp) ? Number(rawVp) : null;
  return {
    kind: "link",
    link: {
      id: id !== null && /^[0-9a-f]{16}$/.test(id) ? id : null,
      playedAt:
        playedAt !== null && UTC_INSTANT.test(playedAt) && !Number.isNaN(Date.parse(playedAt)) ? playedAt : null,
      playerCount,
      seat: intIn(params.get("siege"), 1, playerCount ?? 5),
      vp: vp !== null && vp <= (playerCount ?? 5) ? vp : null,
      gameWin: gw === "1" ? true : gw === "0" ? false : null,
      origin: parseOrigin(params.get("ref"), params.get("vdb")),
      deck: parseDeck(params.get("deck")),
    },
  };
}

/** Query d'un lien de partie dans un texte collé, sinon `null`. */
export function gameLinkQueryOf(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const [path, query] = url.hash.slice(1).split("?");
  return path === "/parties" && query && parseGameLink(query).kind !== "none" ? query : null;
}
```

Le domaine d'un lien collé n'est pas contrôlé : rien n'est chargé depuis cette adresse,
seuls des champs bornés sont lus. Cela permet aussi de coller un lien de production sur
le staging. Si `parseGameLink` dépasse le seuil CRAP, le découper.

## Retrouver le deck

`features/games/gameLinkDeck.ts`, pur, sur les données locales : `useLocalDecks({ state:
"all" })`, `useLocalDeckCardsByDeck`, `readAllDeckVersions`, `useImportCardIndex`.

Réutiliser `decklistOf` et `sameDecklist` (`freezeModel.ts`) ainsi que `versionChanges`
(`deckVersionModel.ts`). À écrire : la distance entre deux listes, somme des valeurs
absolues des écarts de quantité (0 = identique, 2 = une carte remplacée). Une carte
absente du catalogue local compte dans la distance.

### P4. L'ordre

1. `gurchonId` : le deck dont `LocalDeck.id` est cet identifiant.
2. `vdbDeckId` : **tous** les decks qui le portent. L'unicité n'est pas garantie
   (`backend/app/models/collection.py`). S'il y en a plusieurs, prendre le plus proche
   par la liste, ou laisser choisir en cas d'égalité. Ne pas utiliser `linkedDeckOf`,
   qui prend le plus récent.
3. La liste, comparée à la liste actuelle et aux versions jouées de chaque deck, en
   gardant la plus petite distance :
   - 0, un seul deck : deck prérempli ;
   - 1 à 10, et le deck suivant au moins 10 plus loin : deck prérempli, avec la mention
     « Liste proche » ;
   - sinon : aucun deck, « Deck non reconnu », et les plus proches en tête du choix.

Un deck archivé reste un candidat. Une étape sans résultat passe à la suivante :
`g-h:42` ne trouve rien sur un autre compte, ou si le deck a été supprimé.

Si `ref` trouve un deck mais que la liste est à plus de 10, le deck est prérempli **avec
un avertissement visible** : le joueur a pu en faire un autre deck.

Les deux seuils de 10 sont des estimations. Les mettre en constantes et les régler à
l'étape 3, en mesurant les distances entre les vrais decks de l'utilisateur.

### P5. Attendre les données

Ne pas monter `GameFormBody` tant que decks, lignes, versions et catalogue ne sont pas
lus. Afficher l'état de chargement existant. Avec un catalogue vide (`catalogEmpty`),
`ref` suffit à choisir le deck, et le formulaire dit que la liste n'a pas pu être
comparée.

## Remplir le formulaire

### P6. `GameFormInitial`

Ajouter un champ `received` (date, joueurs, siège, VP, GW, deck trouvé, écarts, `id`)
et une fonction `receivedDraft` séparée d'`initialDraft`, pour ne pas alourdir celle-ci.

- Amicale par défaut. Le joueur peut choisir un tournoi : les règles existantes
  s'appliquent.
- **Aucun lieu et aucun deck par défaut** : `null`, jamais le dernier utilisé.
- Date par `toLocalInput`, à l'heure locale.
- Brouillon passé par `applyDraftChanges`, pour garder la règle du GW certain.
- `null` et « absent » restent distincts : un VP non reçu s'affiche « VP non saisis ».
- Le formulaire dit d'où vient la saisie : « Partie reçue de Master of the Night ».

Le formulaire affiche les écarts entre la liste jouée et la liste actuelle (entrées,
sorties, quantités) et ce qui sera enregistré.

## Enregistrer la liste jouée (D1)

### P10. Relire VDB avant de conclure à un écart

L'étape a lieu dans le formulaire, seulement si les listes diffèrent, que le deck a un
`vdbDeckId`, n'est pas archivé et que l'appareil est en ligne.

| Liste lue chez VDB | Suite |
| --- | --- |
| Identique à la liste jouée | Gurchon était en retard : proposer la mise à jour du deck, avec le plan et le bouton « Appliquer » existants |
| Différente de la liste jouée | Le deck ne change pas ; la liste jouée sera la version précédente |
| Illisible (hors ligne, VDB muet, deck non lié) | Idem, avec la raison affichée |

La mise à jour n'est jamais appliquée sans accord : elle touche les proxies et les
exemplaires pris à la collection. Si le joueur la refuse, la liste jouée devient la
version précédente. L'attente de VDB ne bloque pas le bouton « Enregistrer ».

Un identifiant `vdb` reçu pour un deck **non lié** ne sert pas ici : `vdb_deck_id` n'est
posé qu'à la création du deck (Lot 9).

### P11. La liste part toujours, le serveur décide

`GameCreate` gagne un champ facultatif, par exemple `played_decklist`, liste de
`{card_id, quantity}` : la liste jouée avec le deck de **ma** ligne. Le nom et la forme
reviennent à l'architecte. Refus : sans deck sur ma ligne, liste vide, carte répétée,
quantité nulle, carte inconnue.

Le front l'envoie pour toute partie reçue avec une liste lisible, écart ou non. Le
serveur compare au moment d'appliquer : une mise à jour VDB placée avant dans la file
est alors déjà prise en compte, et si elle a été refusée la partie garde la bonne liste.

Avec `N` la dernière version, `C` la liste actuelle et `L` la liste jouée :

| Cas | Effet |
| --- | --- |
| A. `L` = `C` | Comportement actuel (`freeze_decklist`) |
| B. `L` = une version existante | La partie prend la plus récente de ces versions |
| C. `L` nouvelle, `C` pas encore figée | `L` devient `N + 1` ; `C` prendra `N + 2` quand elle sera jouée |
| D. `L` nouvelle, `C` = version `N` | `L` prend le numéro `N`, la version actuelle passe à `N + 1` |

Sans aucune version, le cas C donne la v1 à `L`. Le cas B s'écarte de la règle du Lot 8,
qui ne reprend que la dernière version. C'est voulu : la liste vient de la partie, pas
de l'état du deck.

Le cas D ne décale **qu'une** version, la dernière. Renuméroter d'abord `N` en `N + 1`,
`flush`, puis insérer, pour respecter l'unicité. Les parties déjà rattachées gardent
leur version, désignée par `id` ; seul le numéro affiché change. Conséquences :

- toucher `updated_at` des parties et tournois qui portent la version décalée, sinon le
  miroir garde l'ancien numéro ;
- `refreshDeckVersions` suppose qu'une version ne change jamais. La nouvelle version,
  désignée par la partie, fait relire tout le deck : le vérifier par un test à deux
  appareils, et corriger le commentaire ;
- un compte-rendu déjà coupé garde l'ancien numéro dans son instantané, et sa prochaine
  coupe créera une version ;
- une adresse `#/decks/<clé>/versions/<N>` notée avant montrera l'autre liste ;
- `docs/reference/modele-donnees.md` et `regles-vtes.md` disent qu'une version ne se
  modifie jamais : préciser que sa **liste** ne change jamais.

Écarté (D6) : donner `N + 1` à `L` sans rien renuméroter. La partie suivante avec `C`
créerait une version `N + 2` identique à `N`, et le bilan couperait la même liste en
deux.

Compatibilité : l'empreinte d'une opération ne compte que les champs fournis
(`fingerprint`, `exclude_unset`). Une `game.create` en attente depuis l'ancienne version
se rejoue donc sans changement.

### P12. En tournoi

Un deck n'a qu'une version par tournoi. Si le tournoi choisi en a déjà une pour ce deck,
elle prime, comme aujourd'hui : le formulaire dit que la liste reçue ne sera pas
retenue. Sinon, `L` devient la version du tournoi.

Une carte du lien absente du catalogue local rend la liste impossible à envoyer. Le
formulaire le dit et propose d'enregistrer sur la liste actuelle.

## Les doublons

### P7. `id` devient la référence client

`createGame` accepte un `clientRef` facultatif. Une partie reçue prend `jeu-<id>`, ce
qui donne la clé locale `ref:jeu-<id>`, conforme au motif des routes. Le serveur accepte
toute référence de 1 à 64 caractères, unique par compte.

- **Même appareil** : avant d'ouvrir le formulaire, chercher `ref:jeu-<id>` par
  `findByKey`. Trouvée : « Cette partie est déjà enregistrée », avec un lien vers elle.
- **Autre appareil** : la référence n'est pas dans le miroir. Prévenir si une partie
  locale a la même minute de début et le même deck. Si le joueur enregistre quand même,
  `/sync` refuse (`conflict`), et le refus apparaît dans Synchronisation.
- **Partie supprimée** : sa référence reste au journal du serveur, une nouvelle création
  avec elle serait refusée. Proposer « Enregistrer quand même », qui tire un UUID neuf.
- **`id` absent** : UUID neuf, et seulement l'avertissement « même minute, même deck ».

`DuplicateRefError` ne doit pas s'afficher brute.

## Copier le lien vers le jeu

### P8. Un bouton, pas un format

Dans `LiveDeckExport`, un bouton « Copier pour Master of the Night », par `copyText` et
son repli. Pas un cinquième `ExportFormat` : le format choisi est mémorisé et la même
feuille sert aux versions jouées, où ce lien n'a pas de sens.

- Quantités additionnées par identifiant VEKN, toutes impressions et langues confondues,
  proxies compris, triées par numéro, sans ligne à 0.
- Origine et chemin de la page courante, comme `revisionLink`.
- Désactivé si `deck.id` est `null` (« Disponible après synchronisation ») ou si le deck
  est vide.
- `nom` par `encodeURIComponent`, jamais `encodeURI`, qui laisse passer `&` et `#`.

## P9. Déploiement

`registerType: "prompt"` laisse un appareil sur l'ancienne version jusqu'à l'accord du
joueur, et l'ancienne version ouvre une partie vide sans prévenir. La production doit
donc précéder l'arrivée du bouton dans le jeu.

Le back se déploie avant le front, ou avec lui : `WriteModel` est en `extra="forbid"`,
donc un ancien serveur refuserait la partie à cause du champ inconnu.

**Changement de domaine (D5), à reprendre dans le lot du domaine.** Deux points :

- une redirection HTTP garde ce qui suit le `#` si l'adresse cible n'en a pas
  ([RFC 7231, 7.1.2](https://www.rfc-editor.org/rfc/rfc7231#section-7.1.2), reprise par
  la RFC 9110). Le lien du jeu survit donc, à condition de ne pas mettre de `#` dans la
  cible ;
- un appareil qui a déjà ouvert l'ancienne adresse **ne verra pas** la redirection : son
  service worker sert la page depuis le cache, et un script de service worker redirigé
  est refusé, donc jamais mis à jour
  ([discussion de la spécification](https://lists.w3.org/Archives/Public/public-webapps-github/2018Oct/1082.html)).
  Il faut garder `sw.js` servi en direct sur l'ancien domaine, avec une dernière version
  qui vide la file puis envoie vers la nouvelle adresse en gardant le `#`.

## Étapes

Chaque étape laisse la suite de tests verte.

1. **Contrat** (`architecte-contrat`). Champ de la liste jouée, table de cas A à D
   commune au serveur et au client, `openapi.json`, client TypeScript.
2. **Service** (`backend-fastapi`). `deck_versions.py`, `create_game`, `/sync`.
3. **Lecture et rapprochement** (`frontend-react`). `gameLink.ts`, `gameLinkDeck.ts`.
   Mesure des distances entre les decks réels, seuils arrêtés avec l'utilisateur.
4. **Formulaire** (`frontend-react`). `received`, `receivedDraft`, écarts, relecture
   VDB, liste jouée, `clientRef` facultatif, doublons.
5. **Capture** (`pwa-offline`, puis `frontend-react`). Magasin, route, écouteur de
   collage, bouton de secours, saisie déjà ouverte, reprise après connexion, manifeste.
6. **Aller** (`frontend-react`). Bouton de copie du deck.
7. **Tests de bout en bout et recette** (`qa-tests`).
8. **Documentation** (orchestrateur). `docs/reference/lien-jeu.md` pour le format, qui
   engage un partenaire ; `sync.md`, `contrat-api.md`, `modele-donnees.md`,
   `regles-vtes.md` ; article d'aide `enregistrer-une-partie.md` ; feuille de route,
   index, journal des versions, `decisions.md`.

## Tests

**Pytest** : cas A à D, sans version, avec une puis plusieurs ; deux parties de suite
avec la même liste ; parties anciennes toujours rattachées à leur liste après un
décalage ; `updated_at` touché ; tournoi avec et sans version ; refus de P11 ; autre
compte ; rejeu de l'opération ; opération sans le champ, empreinte inchangée ; mise à
jour du deck puis partie dans le même lot.

**Vitest, lecture** : lien complet ; `=` et `;` encodés ; `v` absent, `v=2` ; chaque
champ absent puis illisible ; `pv=2,5` ; siège au-delà de la table ; quantité 0 ; carte
répétée ; liste tronquée ; `ref=g-h:42` avec et sans `vdb` ; `ref=vdb:` ; `ref` inconnu ;
texte collé qui n'est pas un lien, lien de deck, lien « Nouvelle partie » ordinaire.

**Vitest, rapprochement** : chaque étape de P4 ; deux decks au même `vdb_deck_id` ; même
carte sur deux lignes (langues, extensions, proxies) ; ancienne version identique ; deux
variantes proches ; deck archivé ; carte inconnue du catalogue ; catalogue vide.

**Vitest, relecture VDB** : identique, différente, hors ligne, erreur, deck archivé,
deck non lié, mise à jour refusée, enregistrement pendant l'attente.

**Vitest, interface** : aucun deck ni lieu par défaut ; GW certain ; second lien ; même
lien deux fois ; lien reçu pendant une saisie ; collage dans un champ de saisie laissé
intact ; presse-papiers refusé ; adresse nettoyée ; `StrictMode` ; `#/parties` et
`#/parties?action=nouvelle` inchangés.

**Playwright, vrai back** : lien ouvert à froid, à chaud, hors ligne, sans session puis
après connexion ; partie enregistrée puis relue sur le serveur ; même lien rouvert ;
aller-retour lien de deck vers lien de partie ; décalage de version vu par un second
appareil.

**Commandes** : `scripts/run.ps1 test` (ou `run.sh`), `npm run test:e2e`,
`npm run lint:css`, `npm run test:overflow` (390, 320 et 1440 px), recensement des
`data-testid`, score CRAP, `node scripts/check-docs-links.mjs`.

**Recette sur appareils**, impossible à automatiser ici :

- [ ] Android, PWA installée depuis Chrome, fermée puis ouverte
- [ ] iPhone, PWA installée : le lien ouvre Safari, « Coller un lien » marche dans la PWA
- [ ] Ordinateur, PWA Chrome fermée puis ouverte : `hashchange` ou rechargement ?
- [ ] Lien cliqué depuis Master of the Night, pas seulement tapé dans l'adresse
- [ ] Appareil resté sur la version précédente

## Critères d'acceptation

1. Là où la plateforme ouvre l'application, un clic dans le jeu mène au formulaire
   rempli, sans collage.
2. Sur iPhone, deux gestes au plus dans la PWA, une fois sur Parties : « Coller un
   lien », puis la confirmation du système si elle apparaît.
3. Rien n'est enregistré sans validation.
4. Un deck n'est jamais choisi en silence quand la liste diffère, et la partie porte la
   liste réellement jouée (hors tournoi déjà figé, P12).
5. Tout fonctionne hors ligne, une fois l'application et le miroir chargés.
6. Une même partie ouverte deux fois sur le même appareil ne crée pas de doublon sans
   demande explicite.
