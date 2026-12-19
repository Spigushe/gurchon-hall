# Lot 15 : refonte de l'accueil (numéro de livraison à fixer, V23) : plan d'implémentation

> Statut : en préparation depuis le 2026-12-14 ; D1 à D6 décidés par l'utilisateur le 2026-12-15 ; branche `feat/accueil-guide` (commit `5585026`), à rebaser sur `main`
> Lot : 15 (numéro de livraison à fixer, V23), point 20 de la feuille de route, redéfini par V17 le 2026-12-14
> Voir aussi : [decisions.md](decisions.md), [../../roadmap.md](../../roadmap.md), [../17-manques-assemblage/decisions.md](../17-manques-assemblage/decisions.md), [../05bis-design-bureau/plan.md](../05bis-design-bureau/plan.md), [../07b-chercher/decisions.md](../07b-chercher/decisions.md)

## Portée

L'accueil suit le canevas « Gurchon Hall — Refonte de l'accueil »
(https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD, design system Nocturne),
qui dessine quatre écrans : l'accueil au bureau (1440 px) et au téléphone
(390 px), le premier lancement au bureau et au téléphone. Le lot ne change
aucune donnée : ni table, ni route, ni type `/sync`. Tout ce que l'accueil
affiche se lit dans le miroir local.

Le lot ajoute une règle côté front : la légalité d'un deck, jumelle de celle du
serveur (D2). C'est la seule partie qui touche aux règles VtES ; tout le reste
est de l'interface.

Hors du lot : l'en-tête et la barre de navigation de la maquette, qui existent
déjà (champ « Chercher une carte », état de connexion, onglet Chercher au
téléphone) ; les suggestions de decklists et le choix de l'inventaire d'un
deck, avec son changement (A5, `carry_copies`), le picker, le `+` des tableaux
et les disponibilités lus dans cet inventaire, tous au Lot 15b (V18,
2026-12-15). Pendant le Lot 15, tout deck puise encore dans « Non rangé ».

## Point de départ : le commit `7b19a34`

L'utilisateur a demandé le 2026-12-14 de reprendre ce commit. Il est sur la
branche distante `origin/feat/accueil-guide`, seul commit de cette branche,
écrit le 2026-12-13 sur `931ffa9` (clôture du Lot 17). `main` a 32 commits de
plus depuis, dont tout le Lot 18 et la refonte d'apparence V16.

Il touche six fichiers (708 lignes ajoutées, 10 retirées) : `HomePage.tsx`, un
nouveau `homeModel.ts` en fonctions pures, `index.css` (152 lignes), leurs tests
(`homeModel.test.ts`, `home.test.tsx`, `tournaments.test.tsx`). Sa reprise sur
`main`, simulée par `git merge-tree` sans rien écrire, ne bute que sur
`home.test.tsx` : `main` y a ajouté le bloc « mention du Dark Pack » et le
commit le bloc « Accueil guidé », tous deux en fin de fichier. On garde les
deux. `index.css` et `HomePage.tsx` fusionnent sans conflit, mais les styles du
commit datent d'avant V16 (511 lignes de `index.css` ont changé sur `main`
depuis) : ils se revérifient à l'écran, aux deux largeurs.

## Ce que le commit couvre déjà

| Élément de la maquette | Dans `7b19a34` | Suite |
| --- | --- | --- |
| Date en kicker, « Bonjour » ou « Bonsoir » et le nom du compte | oui (`greetingFor`, bascule à 18 h) | gardé |
| Phrase sous le titre : ronde à saisir, decks qui attendent des cartes | oui (`summaryLine`) | gardé |
| Carte « Maintenant · tournoi en cours », pastilles des rondes | oui (`roundTrack`, même borne que `nextRoundOf`) | gardé |
| « Voir le classement provisoire » sous le bouton (bureau) | non | pas fait (D3) |
| « À faire » : decks en préparation, nommés | oui, vers l'onglet En préparation | revu (D2) |
| « À faire » : deck illégal, « Corriger le deck » | non | ajouté (D2) |
| « À faire » : saisies en attente, « Synchroniser maintenant » | à part, `SyncAlert` inchangé | rangé dans « À faire » (D2) |
| Chiffres : entrées, decks complets, en préparation, « N GW sur M parties » | oui, la quatrième case ajoutée | gardé |
| « Decks joués » : date de la dernière partie par deck | non | ajouté (D4) |
| « Decks joués » au téléphone : badge Légal / Illégal | non | ajouté (D4) |
| Raccourcis du bureau | déjà sur `main` (Lot 5bis) | gardé |
| « Dernières parties » (trois), lien « Bilan → » | oui, sans le lien | lien ajouté, aux deux largeurs (D5) |
| Mise en route : trois étapes, la première non faite avec son bouton | oui, dans le tableau de bord | gardé (D1) |
| Mise en route au bureau | même liste qu'au téléphone | en tableau (D1) |

Aucun `data-testid` n'est retiré par le commit ; le recensement
(`testids-lot-18.txt`) le confirmera après la reprise.

## Décisions de l'utilisateur (2026-12-15)

Recopiées dans [decisions.md](decisions.md).

**D1. Les étapes de mise en route restent dans l'accueil**, comme le fait le
commit, et non sur une page de bienvenue qui remplacerait le tableau de bord.
Au bureau, elles prennent la forme d'un tableau « si possible » : une ligne par
étape, avec son état (faite, à faire maintenant, à venir), son titre, sa
phrase et le bouton de l'étape courante, sur le modèle du tableau « Joués ».
*D7 (2026-12-19) : les étapes sont concurrentes, sans séquençage ; deux états,
faite ou à faire, et un bouton sur chaque étape non faite.*
Au téléphone, la liste du commit. C'est la lecture retenue de « format
tableau » ; à reprendre si l'utilisateur pensait aux trois cartes côte à côte
de la maquette.

**D2. Une règle de légalité d'un deck côté front, et la synchronisation dans
« À faire ».** « À faire » regroupe trois sortes de lignes, dans cet ordre :

- un deck illégal (un par ligne, la première raison en sous-titre, « Corriger
  le deck » vers sa page) ;
- les decks en préparation qui sont légaux et attendent des cartes, nommés,
  vers l'onglet En préparation. Un deck illégal est toujours « En
  préparation » (Lot 17, P11) : il n'apparaît qu'une fois, sur sa ligne à lui ;
- les saisies en attente ou refusées : l'alerte de synchronisation devient une
  ligne de « À faire », avec son comportement actuel (refus, hors ligne, échec,
  « Synchroniser maintenant ») et ses `data-testid` (`sync-alert`,
  `sync-alert-hint`, `sync-flush`).

« À faire » ne s'affiche pas quand il est vide.

**D3. Pas de lien « Voir le classement provisoire »** : l'outil n'a pas de
classement provisoire, et le nom du tournoi mène déjà à sa page.

**D4. « Decks joués » : la date de la dernière partie et le badge de légalité
aux deux largeurs**, le badge tiré de la règle de D2. La date (« Joué
aujourd'hui », « Il y a 3 jours », « Le 28 novembre », rien si le deck n'a
jamais été joué) se calcule dans le miroir local.

**D5. « Dernières parties » aux deux largeurs**, avec le lien « Bilan → ».

## La légalité d'un deck côté front (D2, D4)

Le serveur juge un deck par `_legality_fields` (`backend/app/services/decks.py`)
et `deck_issues` (`backend/app/services/vtes_rules.py`), cinq contrôles : crypte
d'au moins 12 cartes, bibliothèque de 60 à 90, au plus deux groupes de crypte et
consécutifs (« Any » neutre), aucune carte bannie, aucune carte pas encore
légale, à la date UTC du jour. Le front n'en a pas de jumelle :
`offline/vtes/cardLegality.ts` ne juge qu'une carte.

Le miroir local a déjà tout ce qu'il faut : la catégorie et le code de groupe
dans le magasin des cartes, `bannedOn` et `legalFrom` dans celui des détails
(lot Chercher). Aucune route ni aucun champ du contrat ne change. Le travail
relève de l'agent `architecte-contrat` (skill `regles-vtes`), sur le modèle de
`card_legality` :

- `offline/vtes/deckLegality.ts`, fonction pure : lignes du deck (carte,
  quantité), catalogue, date ISO en paramètre ; rend les comptes, les groupes,
  les cartes en faute, `isLegal` et les raisons dans les mêmes termes que
  `deck_issues` ; une carte présente sur deux lignes (deux langues) ne compte
  qu'une fois pour les groupes et les dates, comme au serveur ;
- une table de cas commune, `backend/tests/fixtures/deck_legality_cases.json`,
  lue par un test pytest de `deck_issues` et par un test vitest de la jumelle ;
- un hook qui lit les lignes du deck et le catalogue dans le miroir. Tant que
  les détails du catalogue ne sont pas chargés, le verdict est « indisponible »,
  jamais « légal » par défaut.

Le statut « Complet » ou « En préparation » reste celui que calcule le serveur
(Lot 17) : la jumelle ne sert qu'à l'affichage de l'accueil.

**D6 (2026-12-15).** Le tableau « Joués » du bureau, qui lisait le verdict en
ligne (`GET /decks/{id}/legalite`, « Indisponible hors ligne » sans réseau),
passe lui aussi à la jumelle : l'accueil ne fait plus aucun appel serveur et
dit la même chose aux deux largeurs, en ligne comme hors ligne. La page d'un
deck garde le verdict du serveur.

## Étapes

1. Rebaser `feat/accueil-guide` (`5585026`, refait par l'utilisateur le
   2026-12-15 depuis `7b19a34`, même contenu) sur `main` ; conflit de
   `home.test.tsx` résolu en gardant les deux blocs. Chaque écriture git sur
   accord de l'utilisateur.
2. Vérifier la reprise : `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`,
   vitest, recensement des `data-testid`, score CRAP ; relire les styles du
   commit contre ceux de V16, à 390 et 1440 px.
3. Jumelle de la légalité d'un deck et sa table de cas (`architecte-contrat`),
   avec la mise à jour de `docs/reference/regles-vtes.md`.
4. Interface (`frontend-react`) : tableau des étapes au bureau (D1), « À faire »
   (D2), retrait du lien (D3), date et badge des decks (D4), « Dernières
   parties » (D5), tableau « Joués » sur la jumelle (D6) ; logique nouvelle dans `homeModel.ts` avec ses tests.
5. e2e : les tests de l'accueil des projets `chromium` et `desktop`, puis les
   deux projets contre un vrai back, dont un passage hors ligne.
6. `CHANGELOG.md`, feuille de route, CLAUDE.md (compte des tests).
