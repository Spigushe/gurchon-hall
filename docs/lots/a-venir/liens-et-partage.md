# Ouvrir un deck dans Gurchon Hall depuis un autre site : ce que le web permet

> Statut : proposition, rien n'est décidé ; note de compréhension rédigée le 2026-12-29
> Lot : aucun
> Voir aussi : [feuille de route](../../roadmap.md), [décisions de l'import VDB](../09-import-vdb/decisions.md), [contrat d'API](../../reference/contrat-api.md)

La question de départ : `registerProtocolHandler`, une fonction des navigateurs,
serait-elle utile à l'application ? La réponse est non. Elle ne fonctionne sur aucun
téléphone, et aucun site n'émet les liens qu'elle saurait ouvrir. Une autre fonction,
`share_target`, répond mieux au besoin sur Android.

Le document part de zéro et devient plus technique à chaque partie.

| Vous êtes | Lisez |
| --- | --- |
| Curieux, sans connaissance du projet ni du web | parties 1 à 4 |
| À l'aise avec le web, ou chargé de décider | parties 3 à 7 |
| Développeur du projet | parties 5 à 9 |

## 1. Le contexte, sans prérequis

*Vampire: The Eternal Struggle* (VtES) est un jeu de cartes. Chaque joueur construit
son paquet, le « deck », à partir des cartes qu'il possède.

- **VDB** (`vdb.im`) est un site où les joueurs composent et publient leurs decks.
- **Gurchon Hall** est notre application. Elle suit les cartes possédées, les decks,
  les parties et les tournois.

Un joueur voit un deck sur VDB et veut le retrouver dans Gurchon Hall. Aujourd'hui, il
copie l'adresse du deck, ouvre Gurchon Hall, va à l'écran d'import et colle l'adresse.
Cela marche, mais sur un téléphone il faut jongler entre deux applications.

```mermaid
sequenceDiagram
    actor J as Joueur
    participant V as Site VDB
    participant G as Gurchon Hall
    J->>V: Consulte un deck
    J->>V: Copie son adresse
    J->>G: Ouvre l'application, puis l'écran d'import
    J->>G: Colle l'adresse
    G-->>J: Montre le deck lu
    J->>G: Valide l'import
```

On voudrait remplacer la copie, le changement d'application et le collage par un seul
geste. Il faut pour cela que VDB, ou le téléphone, sache passer une information à
Gurchon Hall.

## 2. Comment un lien trouve son application

Une adresse web commence par un mot suivi de deux-points. Ce mot s'appelle le
**schéma**, ou protocole. Il indique quel type de programme doit s'en occuper.

| Adresse | Schéma | Qui s'en occupe |
| --- | --- | --- |
| `https://vdb.im/decks/abc123` | `https` | le navigateur |
| `mailto:lea@example.org` | `mailto` | la messagerie |
| `tel:+33100000000` | `tel` | le téléphone |

On peut comparer le schéma à la mention portée sur une enveloppe, qui dit à quel service
la remettre. Votre appareil tient un registre : « les enveloppes `mailto` vont à la
messagerie ». Si aucun service ne correspond, l'enveloppe n'est pas distribuée et le
lien ne mène nulle part.

`registerProtocolHandler` permet à un site de demander son inscription dans ce registre.
Une messagerie en ligne peut ainsi dire au navigateur : « envoyez-moi les liens
`mailto` ». Pour Gurchon Hall, on inventerait un schéma, par exemple `web+vtes`. Le
préfixe `web+` est imposé aux schémas inventés par les sites.

```mermaid
sequenceDiagram
    actor J as Joueur
    participant G as Gurchon Hall
    participant N as Navigateur
    participant S as Un autre site
    Note over J,N: Une fois, sur chaque navigateur
    J->>G: Active l'ouverture des liens VtES
    G->>N: Demande à recevoir les liens web+vtes
    N->>J: Peut demander une confirmation
    J-->>N: Accepte
    Note over J,S: Plus tard
    J->>S: Clique sur un lien web+vtes
    S->>N: Transmet le lien
    N->>N: Consulte son registre
    N->>G: Ouvre Gurchon Hall avec le lien
```

Le schéma suppose trois choses : un navigateur qui possède cette fonction, un joueur qui
l'a activée, et un site qui publie des liens `web+vtes`. Il suffit qu'une seule manque
pour que rien ne se passe.

## 3. Les limites de `registerProtocolHandler`

### 3.1 Aucun téléphone ne le prend en charge

État relevé le 2026-12-29 dans les données de compatibilité publiées par MDN, la
documentation de référence du web :

| Navigateur | `registerProtocolHandler` | `protocol_handlers` (variante pour application installée) |
| --- | --- | --- |
| Chrome, ordinateur | oui, depuis la version 13 | oui, depuis la 96 |
| Edge, ordinateur | oui, depuis la 79 | oui |
| Firefox, ordinateur | oui, depuis la 2 | non |
| Safari, Mac | non | non |
| Chrome, Android | **non** | **non** |
| Firefox, Android | **non** | **non** |
| Samsung Internet | **non** | **non** |
| Safari, iPhone et iPad | **non** | **non** |

Or Gurchon Hall a été conçue pour saisir une partie au club, téléphone en main. Le
gain n'existerait que sur ordinateur, où copier et coller une adresse coûte le moins.

Aucun code de notre côté ne contourne cette limite. L'inscription au registre est faite
par le navigateur : s'il n'offre pas la fonction, un site ne peut pas l'ajouter.

### 3.2 Personne n'émet ces liens

VDB publie des adresses `https://vdb.im/…`. Un gestionnaire inscrit pour `web+vtes` ne
les verra jamais passer.

On pourrait vouloir s'inscrire pour `https`. La norme l'interdit, avec raison : un
site qui recevrait tous les liens `https` verrait toute la navigation de la personne. Un
site ne peut pas non plus demander « seulement les liens de `vdb.im` », car
l'inscription porte sur un schéma entier, jamais sur un nom de site.

```mermaid
flowchart TD
    A["Clic sur un lien"] --> B{"Quel schéma ?"}
    B -->|"https, comme sur VDB"| C["Le navigateur ouvre le site d'origine"]
    C --> D["Gurchon Hall n'est pas appelée"]
    B -->|"web+vtes"| E{"Navigateur compatible ?"}
    E -->|"Non : téléphones, Safari"| F["Le lien ne mène à rien"]
    E -->|"Oui : certains ordinateurs"| G{"Gestionnaire inscrit ?"}
    G -->|"Non"| F
    G -->|"Oui"| H["Gurchon Hall s'ouvre"]
```

Il faudrait donc convaincre VDB d'ajouter un lien `web+vtes`. Si VDB acceptait
d'ajouter un lien pour nous, un simple lien `https` vers Gurchon Hall serait préférable :
il fonctionnerait partout, sans inscription.

### 3.3 Un lien inventé se partage mal

Un lien `https` reçu par message s'ouvre chez tout le monde. Un lien `web+vtes` reste
sans effet chez quiconque n'a pas inscrit Gurchon Hall, et le message reçu n'explique
pas pourquoi. Beaucoup de messageries ne reconnaîtraient sans doute pas l'adresse comme
un lien cliquable.

L'application a déjà des liens de partage en `https` : `#/liste/<jeton>` pour une liste
et `#/compte-rendu/<jeton>` pour un tournoi. Ils s'ouvrent sans compte ni installation.
Les doubler d'un schéma inventé ferait perdre cette qualité.

## 4. L'autre voie : recevoir un partage

Sur un téléphone, on connaît tous le bouton « Partager », qui affiche une liste
d'applications. `share_target` (« cible de partage ») permet à une application web
installée d'apparaître dans cette liste.

Le changement tient au point de départ. Avec un gestionnaire de protocole, le **lien**
doit désigner Gurchon Hall. Avec le partage, c'est le **joueur** qui la choisit : l'adresse
de VDB n'a pas à changer, et VDB n'a rien à faire.

```mermaid
sequenceDiagram
    actor J as Joueur
    participant C as Chrome sur Android
    participant A as Menu de partage Android
    participant G as Gurchon Hall installée
    J->>C: Consulte un deck sur VDB
    J->>C: Appuie sur Partager
    C->>A: Transmet l'adresse du deck
    A-->>J: Montre les applications
    J->>A: Choisit Gurchon Hall
    A->>G: Ouvre l'application avec l'adresse
    G-->>J: Montre l'import prérempli
    J->>G: Vérifie, puis valide
```

Cette voie a aussi ses limites :

| Navigateur | `share_target` |
| --- | --- |
| Chrome, Android | oui, depuis la version 76 |
| Samsung Internet | oui |
| Chrome et Edge, ordinateur | oui, depuis la 89 |
| Firefox, Android et ordinateur | non |
| Safari, iPhone, iPad et Mac | **non** |

L'application doit être **installée** : un simple onglet n'apparaît pas dans le menu de
partage. Sur iPhone, le copier-coller reste donc le parcours normal.

## 5. Les solutions côte à côte

| Solution | Android | iPhone | Ordinateur | Dépend de VDB | Avis |
| --- | --- | --- | --- | --- | --- |
| Copier-coller (existant) | oui | oui | oui | non | à garder, c'est le repli commun |
| `registerProtocolHandler` | non | non | Chrome, Edge, Firefox | oui | écarter |
| `protocol_handlers` | non | non | Chrome, Edge | oui | écarter |
| `share_target` | oui, si installée | non | Chrome, Edge, si installée | non | à retenir si le besoin se confirme |
| Lien `https` vers l'import prérempli, posé par VDB | oui | oui, dans le navigateur | oui | oui | bon complément, à proposer à VDB |
| `scope_extensions` | expérimental | non | expérimental | oui | à écarter pour l'instant |

`scope_extensions` permet à une application installée de prendre en charge les adresses
d'un autre site, à condition que ce site l'autorise. VDB devrait donc nous confier
l'ouverture de ses propres liens, ce qu'il n'a guère de raison de faire.

`share_target` et le lien posé par VDB aboutissent au même écran prérempli. Le travail
côté Gurchon Hall serait en grande partie commun.

## 6. Ce qui se passe après l'ouverture

Ouvrir l'application ne suffit pas à obtenir le deck. VDB a deux formes d'adresses, que
[`parseDecklist.ts`](../../../frontend/src/features/decks/import/parseDecklist.ts)
sait déjà distinguer :

- `https://vdb.im/decks/deck?…#…` porte toute la liste des cartes. Elle se lit sur
  l'appareil, même sans réseau.
- `https://vdb.im/decks/<id>` ne porte qu'un identifiant. Il faut demander la liste à
  VDB, donc avoir du réseau et une session ouverte.

```mermaid
sequenceDiagram
    participant G as Application
    participant B as Serveur Gurchon Hall
    participant V as API de VDB
    G->>G: Analyse le texte reçu
    alt L'adresse porte la liste
        G->>G: Lit les cartes sur l'appareil
    else L'adresse porte un identifiant, en ligne
        G->>B: GET /vdb/decks/abc123
        B->>V: GET /api/deck/abc123
        V-->>B: Contenu du deck
        B-->>G: Nom, auteur et cartes
    else L'adresse porte un identifiant, hors ligne
        G-->>G: Explique que ce lien se lit en ligne
    end
    G->>G: Montre l'aperçu, attend la validation
```

Aucun mécanisme d'ouverture ne lève cette contrainte. Hors ligne, un partage devrait
garder l'adresse dans le champ d'import, pour que le joueur continue une fois le réseau
revenu.

## 7. Sécurité et vie privée

Une information qui arrive de l'extérieur n'est pas fiable. N'importe quelle page peut
fabriquer un lien, et n'importe quelle application peut partager n'importe quel texte.

1. **Aucune écriture sans validation.** Un partage préremplit l'import, il ne crée
   jamais de deck. Sans cette règle, un lien piégé modifierait les données d'un joueur.
2. **Le serveur ne reçoit que l'identifiant.** C'est déjà le cas : le motif
   `^[A-Za-z0-9:_-]{1,64}$` est contrôlé des deux côtés, et l'hôte VDB est fixé dans le
   code. Relayer une adresse entière permettrait de faire appeler n'importe quelle
   machine par notre serveur (faille dite SSRF).
3. **Le texte partagé peut être privé.** Un joueur peut se tromper et partager un
   message personnel. Placé dans l'adresse de la page, ce texte peut entrer dans
   l'historique et dans les journaux du serveur web si la requête l'atteint. Il faut le
   retirer de l'adresse dès sa lecture.

La norme HTML demande aussi aux navigateurs de résister aux sites qui s'inscriraient pour
de nombreux schémas, et de ne jamais changer un choix par défaut sans l'accord de la
personne.

## 8. Détails pour les experts

### 8.1 Contraintes de `registerProtocolHandler(scheme, url)`

- `scheme` appartient à une liste fermée (`mailto`, `tel`, `magnet`, `matrix`…) ou vérifie
  `web+` suivi d'une ou plusieurs lettres ASCII minuscules. `web+vtes` est valide ;
  `web+vtes-deck` et `web+vtes2` ne le sont pas. Un refus lève `SecurityError`.
- `url` contient `%s`, sinon `SyntaxError`. Elle est en HTTP(S) et de même origine que la
  page, sinon `SecurityError`. La fonction demande un contexte sécurisé.
- La première occurrence de `%s` est remplacée par l'URL **entière**, schéma compris,
  encodée comme un composant.
- La norme laisse au navigateur le choix du moment et de la forme du consentement.
  L'appel ne rend rien : la page ne sait pas si l'inscription a abouti.
- `unregisterProtocolHandler` existe dans la norme, mais pas dans Firefox.

Notre routeur à hash ne s'y oppose pas : la norme n'exclut `%s` que de l'hôte et du port.

```js
navigator.registerProtocolHandler("web+vtes", "/#/decks?action=importer&lien=%s");
// web+vtes:deck/abc123 ouvrirait
// /#/decks?action=importer&lien=web%2Bvtes%3Adeck%2Fabc123
```

Le paramètre `lien` est imaginé pour l'exemple, l'application ne le lit pas aujourd'hui.

`protocol_handlers` déclare la même chose dans le manifest. L'inscription se fait à
l'installation, le système d'exploitation peut alors transmettre des liens venus d'autres
programmes, et Chrome demande confirmation au premier lancement par ce biais.

### 8.2 Esquisse pour `share_target`

Le manifest de `frontend/vite.config.ts` ne déclare aujourd'hui aucune cible. L'ajout
ressemblerait à ceci :

```ts
share_target: {
  action: "/",
  method: "GET",
  params: { title: "partage_titre", text: "partage_texte", url: "partage_url" },
},
```

Les points à traiter :

1. **Le champ `url` arrive vide sur Android.** Le système de partage n'a pas ce champ :
   l'adresse se trouve le plus souvent dans `text`, parfois dans `title`. Il faut lire les
   trois.
2. **L'adresse peut être entourée de texte.** `parseImportInput` ne reconnaît une adresse
   que si le texte n'a aucun espace. « Mon deck https://vdb.im/decks/abc123 » serait lu
   comme une liste de cartes. Il faut extraire l'adresse avant de l'appeler.
3. **Les paramètres arrivent dans `location.search`,** alors que le routeur ne lit que
   `location.hash`. Il faut les convertir au démarrage, puis nettoyer l'adresse par
   `history.replaceState`, ce qui évite aussi de rejouer le partage à un rechargement.
4. **`GET` convient mieux que `POST`.** Un `POST` doit être intercepté par du code propre
   dans le service worker, dont la configuration actuelle est générée par Workbox. Il
   n'est nécessaire que pour recevoir des fichiers.
5. **Le chemin de `action` ne doit pas être celui d'une route de l'API.** Les préfixes
   d'`API_ROUTE_PREFIXES`, dont `/decks`, échappent au repli de navigation du service
   worker et ne s'ouvriraient pas hors ligne. La racine `/` ne pose pas ce problème.
6. **La session peut avoir expiré.** Le partage doit survivre au passage par l'écran de
   connexion.
7. **L'application peut être déjà ouverte,** avec une saisie en cours. Il faut vérifier que
   le partage ne la fait pas perdre. `launch_handler` règle en partie ce comportement,
   sur Chromium seulement.

```mermaid
flowchart TD
    A["Partage reçu dans location.search"] --> B["Lire text, title et url"]
    B --> C["Extraire une adresse VDB"]
    C --> D["Nettoyer l'adresse de la page"]
    D --> E{"Session ouverte ?"}
    E -->|"Non"| F["Garder le partage, demander la connexion"]
    F --> G
    E -->|"Oui"| G{"Adresse VDB trouvée ?"}
    G -->|"Non"| H["Montrer le texte reçu dans le champ d'import"]
    G -->|"Oui"| I["Préremplir l'import"]
    H --> J["Le joueur vérifie et valide"]
    I --> J
```

Cette évolution ne demande ni nouvelle table, ni nouvelle route, ni nouveau type
d'opération `/sync`. Elle touche le manifest et le démarrage de l'application : les quatre
garanties hors ligne sont donc à revérifier.

### 8.3 Ce qui reste à essayer sur appareil

Ces points n'ont pas été testés pour cette note :

- le contenu exact transmis par Chrome sur Android quand on partage une page de deck VDB ;
- le délai avant qu'une application déjà installée apparaisse dans le menu de partage après
  la mise à jour de son manifest ;
- le sort d'une saisie en cours quand un partage arrive ;
- le comportement sur iPhone d'un lien `https` vers Gurchon Hall quand l'application est
  installée : s'il s'ouvre dans Safari, le joueur peut devoir s'y reconnecter.

## 9. Recommandation

Écarter `registerProtocolHandler` et `protocol_handlers`. Réexaminer ce choix si Chrome
sur Android les prend en charge **et** si un site VtES publie des liens dans un schéma
commun ; l'une des deux conditions sans l'autre ne suffit pas.

Garder `share_target` comme piste, hors de la v2.5.1. Elle toucherait à l'import des
decks et trouverait sa place près du Lot 15b. Avant de l'engager, un essai d'une page
minimale sur un téléphone Android répondrait aux trois premières questions de la partie 8.3.

Dans tous les cas, garder le copier-coller, seul parcours commun à tous les appareils.

## Lexique

| Terme | Sens |
| --- | --- |
| API | ensemble des demandes qu'un programme accepte d'un autre |
| Chromium | base commune à Chrome, Edge, Opera et Samsung Internet |
| Hash | partie d'une adresse après `#`, que le navigateur n'envoie pas au serveur |
| Manifest | fichier qui décrit une application web : nom, icônes, capacités |
| Origine | schéma, nom de site et port d'une adresse, par exemple `https://vdb.im` |
| PWA | site que l'on peut installer et utiliser comme une application |
| Service worker | programme gardé par le navigateur, qui permet d'ouvrir l'application sans réseau |

## Sources

Consultées le 2026-12-29.

- [Norme HTML, gestionnaires de schémas](https://html.spec.whatwg.org/multipage/system-state.html#custom-handlers)
- [MDN, `registerProtocolHandler`](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/registerProtocolHandler)
- [Données de compatibilité de MDN](https://github.com/mdn/browser-compat-data), pour les tableaux des parties 3 et 4 et la ligne `scope_extensions`
- [Chrome, gestionnaires de protocole d'une PWA](https://developer.chrome.com/docs/web-platform/best-practices/url-protocol-handler)
- [Chrome, Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)
