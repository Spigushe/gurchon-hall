# Une aide dans l'outil : première réflexion (pour la v3.0.0)

> Statut : écrit le 2026-12-15 pour le Lot 15, puis reporté le même jour à la v3.0.0 (V19 de la feuille de route) ; base de travail, pas un plan décidé
> Lot : à attribuer à l'ouverture de la v3, point 28 de la feuille de route
> Voir aussi : [../../roadmap.md](../../roadmap.md), plan du Lot 15 sur la branche `feat/accueil-guide` (en pause, V21), [../../reference/deploiement.md](../../reference/deploiement.md), [../12-consolidation/decisions.md](../12-consolidation/decisions.md)

## Décision du 2026-12-15 (V19)

L'utilisateur a lu ce qui suit et reporté l'aide à la mise en production de
la v3.0.0, sous forme d'un centre d'aide avec des pas à pas détaillés, en même
temps qu'un nom de domaine propre à l'outil :

- `gurchon-hall.org`, l'application ;
- `account.gurchon-hall.org`, les comptes, sur le modèle de l'identity de
  barrins-project ;
- `wiki.gurchon-hall.org`, le centre d'aide ;
- peut-être `share.gurchon-hall.org`, les pages publiques (listes partagées,
  comptes-rendus).

L'outil est servi aujourd'hui sous `spigushe.com` (`gurchon.spigushe.com`,
`api-gurchon.spigushe.com`, staging compris). Le reste de ce document est la
réflexion d'avant le report, écrite pour une aide intégrée au Lot 15. Elle
reste valable pour le contenu (modules, forme des pas à pas, tag « Nouveau »,
tenue à jour) ; la forme du centre d'aide se cadre à l'ouverture de la v3.

Points à cadrer à ce moment-là, en plus des questions H2 à H6 ci-dessous :

- **le centre d'aide hors ligne** : un wiki sur son propre domaine ne s'ouvre
  qu'en ligne, alors qu'on saisit au club sans réseau fiable. Garder dans
  l'application, en cache, au moins les pas à pas des gestes faits au club
  (noter une partie, saisir un tournoi), ou les mettre tous en cache par le
  service worker ;
- **où vit le contenu** : dans le dépôt et relu dans les PR qui changent un
  écran, ou dans un outil de wiki à part ;
- **`account.gurchon-hall.org`** : un service d'identité séparé change
  l'authentification par cookie de session décrite dans
  `docs/reference/contrat-api.md`, et touche le rejeu des files hors ligne
  (§3 de CLAUDE.md) ; à concevoir avec l'architecte ;
- **le changement de domaine** : une PWA installée reste liée à son origine.
  Les appareils installés sous `gurchon.spigushe.com` devront être réinstallés,
  après avoir rejoué leur file d'attente ; prévoir la redirection et la
  communication aux utilisateurs.

## La réflexion d'avant le report

## Le besoin

La mise en route du Lot 15 dit par quoi commencer (remplir la collection, créer
un deck, noter une partie) ; rien ne dit ensuite comment s'y prendre. Plusieurs
gestes de l'outil ne se devinent pas : verser un produit entier, importer une
liste VDB et servir ses cartes depuis la collection, jouer des proxies puis les
remplacer, saisir un tournoi au club sans réseau, partager une liste ou un
compte-rendu. Aujourd'hui, l'utilisateur les apprend en essayant, ou parce que
l'auteur de l'outil les lui montre.

Deux publics : la personne qui découvre l'outil, qui veut un pas à pas pour la
tâche qu'elle a devant elle, et l'habitué, qui veut savoir ce qui a changé
depuis sa dernière visite et où le trouver.

## Ce qui existe déjà

- La popup de mise à jour (v2.0.1, `features/sync/AppUpdateDialog.tsx`)
  affiche une fois les notes de la release GitHub, lues en ligne, au moment où
  la nouvelle version s'installe.
- `ReleaseNotesView` et `releaseNotesMarkdown.ts` rendent du Markdown (titres,
  listes, emphase, liens) en éléments React, sans HTML injecté.
- La touche `?` ouvre au bureau la légende des raccourcis (Lot 12, P8). Le
  téléphone n'a pas d'équivalent.
- L'application connaît sa version (`__APP_VERSION__`, affichée dans Compte).
- `docs/CHANGELOG.md` décrit chaque version pour le dépôt, pas pour
  l'utilisateur.

## Le format proposé : des pas à pas dans l'application

Un écran « Aide » (`#/aide`, `#/aide/<module>`), servi par la coquille comme le
reste. Il fait partie du build, donc du precache : il s'ouvre hors ligne, au
club, là où on en a besoin. C'est la raison principale d'écarter un wiki
GitHub, qui ne s'ouvre qu'en ligne, hors de l'application, et dont les pages ne
passent pas dans les PR qui changent les écrans.

Le contenu vit dans le dépôt, un fichier Markdown par module, importé tel quel
par Vite (`?raw`) et rendu par `ReleaseNotesView` :

```text
frontend/src/features/help/content/
├─ collection.md
├─ decks.md
├─ parties.md        ← parties et tournois
├─ bilan.md
├─ chercher.md
├─ partage.md        ← listes partagées et comptes-rendus
└─ compte.md         ← compte, synchronisation, hors ligne
```

Chaque fichier commence par deux lignes sur ce que fait le module, puis
quelques pas à pas, un par tâche, de trois à six étapes. Les étapes citent les
libellés exacts des boutons, sans captures d'écran : une capture vieillit à
chaque retouche visuelle (la refonte V16 en a changé beaucoup), un libellé
change rarement et se retrouve par une recherche dans le code.

Exemple de forme, à relire sur l'application avant d'être écrit pour de bon :

```markdown
## Importer une liste VDB
<!-- depuis: 2.2 -->

1. Ouvre Decks, puis « Importer depuis VDB ».
2. Colle l'adresse de la liste ou son texte.
3. Pour chaque carte, choisis les exemplaires de ta collection à prendre ;
   le reste est mis en proxy.
4. Plus tard, « Mettre à jour depuis VDB » montre ce qui a changé dans la liste.
```

## Le tag « Nouveau »

Posé à la main, un tag « Nouveau » ne serait jamais retiré. Chaque pas à pas
porte plutôt la version mineure qui l'a ajouté ou changé (`depuis: 2.5`, dans
un commentaire HTML que le rendu ignore). L'écran Aide affiche « Nouveau » sur
un pas à pas dont la version est la mineure courante ou la précédente, et sur
le module qui le contient. La règle est une fonction pure, testée à part, qui
compare `depuis` à `__APP_VERSION__`.

Variante à trancher (H3) : « Nouveau » tant que l'utilisateur n'a pas ouvert le
pas à pas, mémorisé dans le miroir local. Plus juste pour l'habitué, mais c'est
un état de plus à garder par appareil.

La popup de mise à jour reste le lieu où l'on apprend qu'une version est
arrivée. Elle pourrait finir par un lien « Voir dans l'aide » vers les pas à
pas marqués « Nouveau » (H4).

## Les points d'entrée

- Dans la mise en route du Lot 15 : un lien « Comment faire ? » sous chaque
  étape, vers le pas à pas correspondant (collection, premier deck, première
  partie). C'est là que l'aide et la mise en route se renforcent.
- Dans le menu du compte, aux deux largeurs : « Aide ».
- Au bureau, la légende de `?` gagne un lien « Ouvrir l'aide ».
- Plus tard, sur un écran, un lien discret vers le pas à pas de ce qu'il fait
  (par exemple sur la checklist d'assemblage). Pas dans ce lot.

## La tenue à jour

Une convention de plus au §10 de CLAUDE.md : une PR qui change un parcours
utilisateur (un bouton renommé, une étape ajoutée ou retirée) met à jour son
pas à pas et sa version `depuis`, comme elle met à jour `docs/reference/`
quand elle change une règle. La revue d'intégration de l'orchestrateur le
vérifie.

Un contrôle automatique est possible : un test qui vérifie que chaque libellé
cité entre « » dans l'aide existe encore dans `frontend/src`. Il attraperait
les renommages, pas les parcours devenus faux. À voir à l'usage (H5).

## Ce que ça coûte

Aucune donnée : ni table, ni route, ni type `/sync`, ni version de la base
IndexedDB. Le contenu est statique, ce qui reste compatible avec un Lot 15 sans
changement de données.

- Code : l'écran Aide (liste des modules, un module, le rendu), la règle du
  tag, les trois points d'entrée, une route nouvelle dans `app/routes.ts`.
- Tests : vitest pour la règle du tag et l'écran ; un e2e qui ouvre l'aide hors
  ligne au téléphone et au bureau.
- Contenu : le gros du travail. Il revient à l'utilisateur de dire quelles
  tâches méritent un pas à pas ; un premier jet peut être proposé à partir des
  écrans et des notes de version, puis relu sur l'application.

## Découpage proposé

Dans le Lot 15, si l'utilisateur le retient (H1) : l'écran Aide, la règle du
tag, les points d'entrée, et les trois modules de la mise en route
(Collection, Decks, Parties et tournois), tous marqués `depuis: 2.5`.

Ensuite, lot par lot : Chercher, Bilan, Partage, Compte et synchronisation ;
chaque lot qui touche un module écrit ou met à jour son pas à pas.

## Questions pour l'utilisateur

**H1.** L'aide entre-t-elle dans le Lot 15 (D7), réduite aux trois modules de
la mise en route, ou dans un petit lot à part juste après, ou dans la réserve
d'idées ?

**H2.** Quelles tâches méritent un pas à pas dans les trois premiers modules ?
Proposition de départ : Collection (ajouter une carte, verser un produit,
ranger et transférer des cartes) ; Decks (créer un deck, importer depuis VDB,
jouer des proxies puis « Prendre au stock », imprimer la checklist
d'assemblage) ; Parties et tournois (noter une partie, saisir un tournoi ronde
par ronde, saisir hors ligne au club).

**H3.** « Nouveau » selon la version (deux mineures), ou tant que le pas à pas
n'a pas été ouvert sur l'appareil ?

**H4.** La popup de mise à jour renvoie-t-elle vers l'aide ?

**H5.** Le test des libellés cités : tout de suite, ou après quelques
livraisons ?

**H6.** Le ton : tutoiement, comme la maquette de l'accueil (« Remplis ta
collection »), ou vouvoiement ?
