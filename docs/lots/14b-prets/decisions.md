# Décisions : Lot 14b, prêts de cartes (v2.5)

> Statut : ouvert le 2026-12-17 ; D1 à D14 décidés par l'utilisateur ce jour-là, avant tout code ; étape A1 (contrat, modèle, R22) faite le même jour, C1 à C18 dans le plan ; D17 à D20 décidés le 2026-12-21 à la relecture de D1 ; étape A2 faite le même jour, C19 à C29 dans le plan, Q3 et Q4 ouvertes puis tranchées le 2026-12-23 (D21, D22) ; étape B2 (service) faite le 2026-12-23 ; étape C2 (hors ligne) faite le 2026-12-23 ; étape D2 (interface) faite le 2026-12-23 ; étape E1 (validation QA) faite le 2026-12-23 ; clôture préparée le 2026-12-23, recette sur le staging à jouer, pas en production ; D23 décidée après la clôture, le 2026-12-23, étape A3 faite le même jour (C30 à C36 dans le plan, contrat inchangé, aucun code du serveur), Q5 à Q7 tranchées le même jour ; étapes C3 et D3 faites les 2026-12-23 et 24, E2 le 2026-12-27 ; recette passée sur le staging le 2026-12-28 ([recette.md](recette.md)), suites aux issues #100 à #103 ; complété à la clôture, v2.5.0 en production le 2026-12-28
> Lot : 14b (v2.5), point 22 de la feuille de route de la v2
> Voir aussi : [plan.md](plan.md), [recette.md](recette.md), [../../roadmap-v2.md](../../roadmap-v2.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md)

Le plan, qui fait foi pour le détail, est dans [plan.md](plan.md). Le lot passe
avant les Lots 15 et 15b sur décision de l'utilisateur du 2026-12-17.

## Tranché le 2026-12-17

**D1.** Le Lot 14b est la v2.5 ; les Lots 15 et 15b passent en v2.6.

**D2.** Une carte prêtée sort temporairement de la collection. Prêtée depuis un
deck, elle reste sur la ligne du deck, qui porte une icône « prêtée ».

**D3.** La personne d'un prêt vient du carnet, avec création à la volée.

**D4.** Une carte prêtée vient de n'importe où : un rangement ou un deck.

**D5.** Une carte empruntée entre dans la collection, dans le pseudo-rangement
« Mes prêts ». Elle ne sert aucun deck (D13), ce qui corrige une première
rédaction où elle en servait un, sous une icône « empruntée ».

**D6.** Le retour peut être partiel. Sa date vaut le jour même par défaut et
se change à la saisie comme à la modification.

**D7.** Tout se fait hors ligne : types `/sync` nouveaux, journal recréé.

**D8.** « Mes prêts » est un rangement fictif de la Collection, calculé à
partir des prêts en cours, sans `inventory_id`.

**D9.** Un prêt en retard (date de retour prévue passée) est signalé sur
l'accueil.

**D10.** Les prêts entrent dans l'export du compte, en forme 5.

**D11.** Un prêt peut se supprimer.

Puis, en réponse aux questions Q1 à Q3 du plan :

**D12.** Une carte prêtée depuis un deck reste dans le deck, comptée comme
possédée, pendant tout le prêt. Le deck porte la mention « avec au moins une
carte prêtée » et, tant qu'un de ses prêts court, la saisie refuse de le jouer
en championnat national, en Grand Prix ou en championnat continental, comme
elle y refuse le multi-deck (VEKN 3.1.5). La règle se rapproche de VEKN 4.5,
qui n'autorise pas les proxies à ces niveaux.

**D13.** Une carte en prêt ne se prend pas au stock : une carte prêtée n'est
plus libre, une carte empruntée n'est proposée à aucun deck (picker, `+`,
« Prendre au stock », import VDB).

**D14.** Une ligne de deck peut baisser sous le nombre de ses exemplaires
prêtés ; ceux qui en sortent restent prêtés et prennent « Non rangé » pour
source.

Puis, en réponse aux questions Q1 et Q2 de l'étape A1 :

**D15.** D12 se juge sur toute la durée du tournoi : un prêt qui court un seul
jour d'un tournoi de plusieurs jours fait refuser le deck pour tout le tournoi.

**D16.** D12 ne contrôle que le deck de ma ligne : un de mes decks joué par un
adversaire n'est ni contrôlé ni annoté, comme pour le mono-deck.

## Conception de l'étape A1 (2026-12-17)

Les décisions C1 à C18 de l'architecte sont dans [plan.md](plan.md),
« Décisions de conception (A1) », avec la table de cas. En bref : trois tables
(`loan`, `loan_line`, `loan_return`), un historique des retours plutôt qu'une
date de dernier retour (C4), un prêt depuis un rangement qui y prélève comme un
deck (C5), un prêt depuis un deck compté dans le deck (C6), le surplus de D14
déplacé sur une ligne tirée de « Non rangé » (C7), D12 jugée sur la période du
tournoi (C9) et contrôlée à toute écriture qui peut la rompre, y compris un
prêt saisi après la partie, en 409 (C10), quatre types `/sync` et six routes
sous `/prets` (C11), l'export en forme 5 (C14), la révision R22 `d4b7e2a9c615`
(C15). Q1 et Q2 sont tranchées par D15 et D16.

## Étape C1, hors ligne (2026-12-20)

Choix de l'agent pwa-offline, là où le plan laissait la main :

- La zone « Mes prêts » d'une ligne de collection réunit les exemplaires
  prêtés depuis un deck et les emprunts en cours. La somme des zones d'une ligne
  vaut donc possédés plus empruntés ; une carte seulement empruntée a une ligne
  à zéro possédé.
- Le déplacement de D14 se rejoue dans la projection après chaque opération
  sur une ligne de deck, et seulement pour les decks présents dans le miroir,
  pour ne pas déplacer à tort pendant un rafraîchissement partiel.
- Une modification de prêt qui ne touche ni les lignes ni la date du prêt
  (notes, personne, date prévue) n'est pas bloquée hors ligne par un libre que
  la file n'a pas encore tranché.
- Hors ligne, une date prévue ou un retour antérieur au prêt est refusé avant
  d'entrer dans la file, comme le serveur le refuserait (`invalid`).

## Étape D1, interface (2026-12-21)

Choix de l'agent frontend-react, là où le plan laissait la main :

- **Route de « Mes prêts ».** `#/collection?rangement=prets`, valeur interne `loans`
  (`StockInventoryParam`, `WhereFilter`). Elle suit la convention du Lot 14 : le filtre
  reste dans l'adresse, un lien et le retour arrière le gardent. L'adresse `rangement=loans`
  n'est pas reconnue (on écrit en français comme `rangement=decks`).
- **Une vue de prêts, pas une liste de lignes.** Sous « Mes prêts », la Collection montre
  des prêts (`features/loans/LoansView.tsx`) et non des lignes de stock : la recherche, les
  onglets, le tri et la suppression groupée de la Collection ne s'y appliquent pas, et les
  raccourcis N, V et F sont inactifs. On y entre par la feuille « Rangements » (une ligne
  « Mes prêts » en fin de liste, sans notes ni suppression), par le filtre « Rangement » de la
  feuille de filtres, par le nom de la zone des prêts dans le détail d'une ligne, et par le
  signalement de l'accueil.
- **Saisie.** Un prêt sortant prend ses lignes dans une source (un rangement, « Non rangé »
  compris, ou un deck) parmi ce qu'elle peut encore prêter (le libre de la projection) ; un
  emprunt les prend dans le catalogue (carte, langue, extension, quantité). La personne se
  tape : le carnet la propose, un nom inconnu la crée à l'enregistrement (`createLoan` avec
  `{ name }`, `ensurePlayer` en modification). Les refus de la couche hors ligne
  (`LoanRefusedError`, `LentDeckError`) s'affichent sous le formulaire, leurs raisons
  réunies dans une seule phrase ; les problèmes de brouillon (personne, dates, lignes) se
  listent avant toute écriture.
- **Retour.** Une quantité par ligne qui court, toutes les cartes restantes par défaut, le
  jour même par défaut (D6). Un retour se corrige dans la modification du prêt : chaque
  retour d'une ligne s'y édite (jour, quantité, retrait), et la liste complète des lignes
  part alors dans `loan.update`. Le sens ne se modifie pas.
- **Retard.** Badge orange avec pictogramme et phrase (« En retard depuis le … »), jamais la
  couleur seule. L'accueil signale les retards par un bloc unique vers « Mes prêts » (trois
  prêts cités, puis « et N autres »), sans toucher au reste de l'accueil de la v2.4.
- **Decks.** `HandArrowUp` et le nombre sur le nom de la ligne dans les tableaux et dans le
  détail de la ligne ; « avec au moins une carte prêtée » à la suite du statut, dans la liste
  (mobile et bureau), l'aperçu du bureau, la page du deck et l'accueil. Dans la page du deck,
  l'identifiant `deck-status` passe de `<p>` à `<span>` au mobile (même texte), pour que la
  mention ne soit pas comptée dans le statut.
- **Carnet.** Le compteur d'usage ajoute les prêts (le plus grand du compteur serveur et de
  ce que montre la file) ; le refus dit combien de prêts et renvoie à « Mes prêts ».
- **D13 hors de la liste du plan : la checklist.** `readChecklistSource` ne retenait pas les
  exemplaires prêtés depuis un rangement : un proxy y aurait été annoncé couvert par une
  carte prêtée. Les lignes de prêt non rendues entrent désormais dans `reservedByEntry`.
- **Ligne seulement empruntée.** Elle a zéro possédé et se range sous « Toutes », avec le
  symbole des prêts. Elle n'entre pas sous « Proxy » : à la relecture de l'orchestrateur,
  l'onglet retient une ligne à zéro possédé seulement si elle a une autre zone que « Mes
  prêts » (une entrée à 0 gardée pour un proxy, ou un deck).
- **Captures** : `frontend/tests/visual-baseline/lot14b-d1.spec.ts`, sortie
  `docs/qa-baselines/lot14b-d1/`. Référence des `data-testid` :
  `docs/qa-baselines/testids-lot-14b.txt`.

## Ajout direct au Carnet (2026-12-21)

Sur demande de l'utilisateur, à la relecture de D1 : le Carnet ajoute directement une
personne ou un lieu, par un champ en tête de chaque liste (`player.create`,
`venue.create`, par la file, hors ligne). Il remplace la règle du Lot 7 selon laquelle
les noms ne se créaient que pendant la saisie d'une partie : avec les prêts, on veut
noter quelqu'un sans avoir encore joué contre lui. Même garde qu'au renommage (nom
vide, doublon casse et accents ignorés). Un lieu s'ajoute par son nom seul ; la ville
et les notes ne se saisissent pas encore depuis le Carnet.

## Tranché le 2026-12-21, à la relecture de D1

**D17.** On emprunte une carte depuis sa fiche dans la Collection, sans passer
par « Mes prêts ». Le même raccourci permet de la prêter (confirmé par
l'utilisateur le même jour).

**D18.** L'accueil porte un bouton « Suivre mes prêts », qui ouvre « Mes prêts ».

**D19.** Une carte empruntée peut appartenir temporairement à un deck, ce qui
revient en partie sur D13. Clore l'emprunt depuis « Mes prêts » remplace la
carte par un proxy dans le deck. On peut aussi rendre la carte depuis sa ligne
dans le deck. Le reste de D13 tient : une carte prêtée n'est pas libre, et une
carte empruntée sans deck n'est proposée à aucun deck.

**D20.** La saisie refuse un deck qui joue un proxy en championnat national, en
Grand Prix ou en championnat continental (VEKN 4.5 : « The organiser of an event
that is not National Championship, Grand Prix or a Continental Championship can
choose to allow proxy cards in their event », relu dans le règlement de tournoi
le 2026-12-21). Jusqu'ici, l'outil ne contrôlait pas les proxies à la saisie
d'une partie : ils ne passaient que par l'autorisation `proxy_allowed` du deck.
Une carte empruntée qui tient la place d'un proxy (D19) compte comme une vraie
carte.

## Conception de l'étape A2 (2026-12-21)

Les décisions C19 à C29 de l'architecte sont dans [plan.md](plan.md),
« Décisions de conception (A2) », avec la table de cas étendue (N14 à N27, R12
à R20). En bref : une ligne d'emprunt peut nommer le deck qu'elle sert, jamais
un rangement (CHECK `ck_loan_line_source_by_direction`, R22 reprise sur place),
la carte y remplaçant des proxies de la même impression (C19) ; la ligne du deck
la compte parmi ses réels sans la prendre à la collection, et ne la prête pas
(C20) ; un retour, une suppression ou une modification remet le proxy, jamais
refusé (C21) ; une ligne de deck qui baisse laisse partir ses empruntés avant
ses prêtés (C23) ; « Rendre » depuis la ligne du deck est un `loan.return`
(C24) ; D20 en fonctions pures, une carte empruntée ne comptant que si elle est
dans le deck du premier au dernier jour du tournoi (C25), contrôlée quand la
paire (deck de ma ligne, tournoi) est nouvelle, sur l'état courant du deck
(C26), D12 aligné sur ce déclencheur pour les parties (C27). Ni route, ni type
`/sync`, ni colonne nouvelle (C28) ; D17 et D18 ne touchent pas au contrat
(C29). Deux questions à l'utilisateur, appliquées en proposition : Q3,
l'autorisation de proxy d'un deck complet grâce à un emprunt (C22), et Q4, D20
et l'historique des parties (C26).

## Tranché le 2026-12-23, en réponse à Q3 et Q4

**D21 (Q3).** Un deck rendu « Complet » par une carte empruntée perd son
autorisation de proxy, selon la règle du Lot 17 (P12), où la carte empruntée
compte comme réelle. Le retour de la carte, qui y remet un proxy, rend
l'autorisation d'office. Cette réponse remplace la proposition C22.

**D22 (Q4).** Pas de contrôle rétroactif de D20 : la saisie ou la modification
d'une partie d'un tournoi déjà terminé ne contrôle pas les proxies, puisque
l'état actuel du deck ne dit rien de ce qu'il était ce jour-là. Un tournoi est
terminé quand son dernier jour (`end_date`, à défaut `start_date`) est passé, au
jour de l'appareil hors ligne et au jour UTC du serveur. D12 garde son contrôle,
qui se juge exactement sur l'historique des retours (C9). Cette réponse précise
C26.

## Étape B2, service (2026-12-23)

Choix de l'agent backend-fastapi, là où le plan laissait la main :

- **D21 appliqué sans règle propre.** Les empruntés ne sont ajoutés ni à
  `_proxy_total` ni au 409 de `update_deck` : l'entrée d'un emprunt dans un deck
  passe par la décision du Lot 17 comme une écriture de ligne, en ligne
  (`_drop_proxy_on_completion`) comme par `/sync` (`settle_proxy_watch`). Une
  sortie rend `proxy_allowed` d'office. Verdicts changés : N21 (les deux cas, et
  un cas en ligne ajouté) et R19. Enchaînement par `/sync` dans un même lot :
  l'entrée puis le retour laissent le deck comme avant ; le retour puis
  l'entrée sur un deck « Complet » grâce à l'emprunt le laissent « Complet »,
  autorisation rendue.
- **D22 dans le service de D20.** Le test « tournoi terminé » est dans
  `loans.proxy_deck_problems`, sur le jour UTC du serveur (`loans._today`). Les
  tests de ce fichier fixent ce jour au 10 décembre 2026 par une fixture, sans
  quoi la date réelle ferait passer leurs tournois pour terminés.
- **Un emprunt ne contrôle ni D12 ni D20** (C19, C26) : seules les lignes
  sortantes entrent dans les durées de D12, le contrôle de D12 à rebours ignore
  les emprunts, et `lent_from_deck` ne compte que les prêts sortants.
- **Deck supprimé ou archivé servi par un emprunt.** Le refus n'a lieu qu'à
  l'entrée d'exemplaires : modifier la date d'un retour d'un emprunt qui sert un
  deck archivé n'est pas refusé.
- **C27 appliqué** : D12 des parties ne se rejoue plus sur une correction qui
  garde la paire (deck de ma ligne, tournoi).

## Étape C2, hors ligne (2026-12-23)

Choix de l'agent pwa-offline, là où le plan laissait la main. Aucun changement du contrat ni du
serveur ; pas de version Dexie nouvelle (le magasin `loans` gardait `deckId` par ligne).

- **Projection d'un emprunt qui sert un deck (C19 à C21).** La ligne d'emprunt garde son
  `deck_id`. À l'entrée, `proxyQuantity` de la ligne du deck baisse des exemplaires non rendus,
  à la sortie (retour, suppression, `loan.update`) il remonte, `quantity` ne change pas, et le
  deck est marqué en attente (la jumelle de `updated_at`). La variation se calcule par
  opération, sur le prêt touché, avant et après ; elle se joue à la position de l'opération
  dans la file, de sorte qu'une ligne de deck réécrite plus bas (quantité de proxies absolue)
  l'emporte, comme au serveur. Le prêt que le miroir contient déjà ne rebaisse rien. Une ligne
  de deck absente ne bouge pas et ne rend pas l'autorisation, comme le serveur.
- **Zone d'un deck et libres (C20).** `LocalDeckCard.borrowedQuantity` et
  `LocalDeck.borrowedCount` (champ obligatoire, nul sans emprunt). La zone du deck, `availableStock`
  et le prêt depuis un deck ne comptent que les réels possédés ; `lentFromDeck` ne compte plus que
  les prêts sortants, `borrowedInDeck` les emprunts. Un correctif à la maquette de D1 :
  `lendableFromDeck` retire aussi les empruntés, sans quoi l'écran proposait un exemplaire
  que `checkLoanWrite` refuse.
- **C23 avant D14.** `releaseBeyondDeckLines` a deux passes, empruntés d'abord (plus récents
  d'abord, ligne du même emprunt sans deck, retours laissés sur la ligne d'origine, aucun proxy
  remis), puis prêtés contre les réels possédés. La suppression d'un deck fait partir tous ses
  empruntés.
- **D21 hors ligne.** Sortie : `proxyAllowed` passe à vrai d'office, si la ligne existe. Entrée :
  rien n'est retiré, le statut « Complet » étant calculé par le serveur (limite connue du Lot 17).
  Ce qui reste jusqu'à la synchronisation : un deck que l'emprunt rend complet garde son statut
  « En préparation » et son autorisation de proxy sur l'appareil ; `refreshDecks` les remplace par
  ceux du serveur. Aucune perte, aucun refus en plus.
- **Refus avant la file** (`LoanRefusedError`, mêmes messages que le serveur quand il y en a un) :
  emprunt pour un deck archivé, supprimé ou inconnu de l'appareil, ou avec moins de proxies de la
  même impression que d'exemplaires en plus (la différence avec ce que le prêt modifié y tenait,
  comme `_borrowing_changes`) ; un rangement sur un emprunt (R14). Les sorties ne sont jamais
  refusées. Le retour d'un emprunt désigne la ligne par son deck (C24).
- **D20 (`proxyRules.ts`, `ProxyDeckError`).** Jumelle sur `proxy_deck_cases.json`, message identique
  au serveur. Elle se nourrit de l'état projeté : les proxies d'aujourd'hui de chaque ligne du deck
  et les lignes d'emprunt, rendues ou non, qui le servent. Déclencheur de C26 : création d'une
  partie de tournoi, modification qui fait entrer la partie dans un tournoi, en change ou change le
  deck de ma ligne, tournoi dont le niveau **entre** dans les trois championnats (alors toutes mes
  parties du tournoi). D12 est aligné sur le même déclencheur pour les parties (C27) et ne juge plus,
  pour une partie, que le deck de ma ligne dans cette partie (le serveur ne jugeait déjà que lui ; la
  jumelle jugeait aussi les autres rondes) ; pour un tournoi il garde son déclencheur (niveau ou
  dates) sur tous mes decks du tournoi. Si D12 et D20 refusent ensemble, `LentDeckError` porte les
  deux séries de messages ; `ProxyDeckError` ne sert qu'à D20 seul.
- **D22.** Un tournoi dont le dernier jour (`end_date`, à défaut `start_date`) est strictement avant
  le jour de l'appareil n'est pas contrôlé par D20 ; le dernier jour lui-même, si. Le jour de
  l'appareil est la date locale de l'horloge de la couche (`clock.now()`, injectable par
  `options.clock`). D12 garde son contrôle exact. Un deck que l'appareil ne connaît plus (supprimé)
  n'est pas jugé hors ligne : ses lignes figées sont au serveur.
- **Rafraîchissement.** « Relire les decks touchés » : un rafraîchissement relit déjà tous les
  decks après un rejeu, mais deux transactions séparées pour les decks et les prêts auraient fait
  appliquer, un instant, une opération `loan.*` tranchée sur un instantané des decks qui la contient
  déjà (le proxy baissé deux fois). `refreshDecksAndLoans` remplace donc les deux miroirs dans une
  seule transaction et retire ensemble leurs opérations tranchées, comme `refreshStock` pour le
  stock et les rangements. Le rapport garde les deux pas, « decks » puis « loans », après les
  rangements, les joueurs et les lieux. Si `GET /prets` échoue, les decks sont remplacés quand même
  et l'erreur est rapportée sous « loans » ; si `GET /decks` échoue, rien n'est écrit.
- **Libellés de Synchronisation.** Un emprunt dit « pour le deck « X » », un prêt tiré d'un deck
  « depuis le deck « X » », un retour « depuis le deck « X » », une modification « cartes et retours
  (deck « X »)».
- **Une file d'avant la mise à jour se rejoue.** Un emprunt sans deck, avec ses retours, se projette
  et se rejoue comme avant (test de rejeu vers `/sync`) ; aucun type ni forme existants ne change.

Limites : le statut et l'autorisation d'un deck que l'emprunt rend « Complet » (ci-dessus) ; D20 hors
ligne ne juge pas un deck supprimé ; la liste figée d'un deck supprimé que le serveur compte comme
réelle pour D20 (C23) n'existe pas côté client. Aucun écart du serveur rencontré.

Pour D2 (interface) : `LocalDeckCard.borrowedQuantity` et `LocalDeck.borrowedCount` portent l'icône
« empruntée » et son nombre ; `LocalLoanLine.deckKey` d'un emprunt dit le deck servi ; `createLoan`
et `updateLoan` acceptent `deck` sur une ligne d'emprunt et refusent un rangement ;
`returnLoan` désigne la ligne par son deck ; `ProxyDeckError.problems` se lit comme
`LentDeckError.problems` (refus de la saisie d'une partie ou d'un tournoi) ; avant d'ouvrir le
choix d'un deck pour une carte empruntée, lire les proxies de la ligne
(`LocalDeckCard.proxyQuantity`), `checkLoanWrite` refuse sinon ; le changement d'impression des proxies
est `deck_card.reprint`, à mettre en file avant le `loan.create`.

## Étape D2, interface (2026-12-23)

Faite par l'agent frontend, sans toucher au back, au contrat ni à `frontend/src/offline/`. Toutes les
écritures passent par `useVtesOffline().actions` ; aucune ligne de production hors de
`frontend/src/features/`.

**D17, fiche d'une carte.** La feuille d'une ligne de la Collection propose « Emprunter » (toujours)
et « Prêter » (seulement si un bloc a des exemplaires libres), qui ouvrent la saisie préremplie sur la
carte, la langue et l'extension ; en prêt, la source est le premier bloc qui a des libres. Fermer la
saisie revient à la fiche.

**D18, bouton d'accueil (décision de l'utilisateur du 2026-12-23).** Le bouton quitte sa place et
descend en dernier de la colonne de droite (`home-shortcuts`, sous « Verser un produit », même style) ;
sur mobile il suit « Nouvelle partie ». Son libellé dépend des prêts en cours, lus dans la projection
hors ligne : aucun prêt en cours, « Prêter une carte » (ouvre la saisie d'un prêt) ; au moins un prêt
en cours, dans un sens ou l'autre, « Suivre mes prêts » (mène à `#/collection?rangement=prets`).
Identifiant stable `home-loans-follow`, avec `data-mode="lend"` ou `"follow"`.

**D19, une carte empruntée sert un deck.** La saisie d'un emprunt propose « Pour un deck » : les decks
dont la ligne a des proxies de cette impression (servis tels quels), ceux dont les proxies sont d'une
autre impression (`deck_card.reprint` d'abord), ceux qui n'ont pas la carte et autorisent les proxies
(ajout en proxy d'abord). Un deck archivé, ou sans proxy ni autorisation, n'est pas proposé. Dans le
deckbuilder, « Remplacer des proxies » porte un bloc « Remplacer par une carte empruntée » : mettre
dans le deck une part d'un emprunt en cours sans deck (`loan.update`, ligne coupée en deux) ou
emprunter une carte (saisie préremplie, deck choisi). La ligne du deck porte l'icône « empruntée » et
son nombre, un panneau « Rendre » (un `loan.return` qui désigne la ligne par son deck, un choix du prêt
quand deux servent la ligne), la mention « avec au moins une carte empruntée » sur le deck et dans la
liste. « Mes prêts » dit le deck servi, et le retour comme la suppression disent « le deck « X »
retrouve N proxy(s) ». Baisser une ligne sous ses cartes empruntées prévient, sans rien refuser (C23).

**D20, refus d'une partie ou d'un tournoi.** Aucun code : le message de `ProxyDeckError` (VEKN 4.5)
s'affiche par `action.error`, comme celui de `LentDeckError`. Quand D12 et D20 refusent ensemble,
l'erreur porte les deux séries. Couvert par des tests.

**D21.** Quand un deck est rendu « Complet » par l'emprunt, la feuille de modification dit que le
retour rendra l'autorisation de proxy ; décocher la case reste possible. La confirmation de
suppression d'un deck dit qu'il a des cartes empruntées.

**Décisions de l'utilisateur du 2026-12-23 sur « Mes prêts ».**

- *Journal des prêts.* Un prêt dont toutes les lignes sont rendues quitte « Mes prêts » (un prêt rendu
  en partie y reste) ; les compteurs et le bouton d'accueil ne comptent que les prêts en cours. Il va au
  « Journal des prêts », atteint par un bouton secondaire (un lien `<a>`, `loans-journal-open`,
  icône livres) : une ligne condensée par ligne de prêt, plus récemment clos d'abord (carte, quantité,
  qui avec le sens, du, au = dernier retour de la ligne, notes tronquées, le deck servi ou source
  discret sur la carte). **Confirmés par l'utilisateur** : une ligne de journal par carte ; pas de
  réouverture, la suppression reste (même confirmation) ; le deck servi montré discrètement. Mise en
  page : grille à colonnes régulières, en-tête discret au bureau (Carte, Qté, Qui, Du, Au, Notes), la
  colonne Notes existe même vide, « Supprimer » en icône au bout de la ligne ; au mobile, deux lignes
  visuelles, suppression à droite de la première.
- *Colonnes de « Mes prêts »* alignées sur le journal par le même composant de grille : Carte, Reste
  (« 2 / 3 »), Qui, Du, Échéance (date et badge de retard), Notes, puis Rendre, Modifier, Supprimer en
  fin de ligne, à droite.
- *Menu « Trier par ».* Un seul composant (`LoansSortSelect`) et une seule logique (`sortLoans`) pour
  les deux vues, aligné à droite de la ligne du titre (il passe sous le titre sur mobile), une option
  par colonne, chacune dans son sens naturel : textes en `fr` sans casse ni accents, dates et
  quantités du plus grand au plus petit, notes vides en dernier. Journal : date de clôture (défaut),
  date du prêt, carte, quantité, personne, sens, notes ; à égalité, la clôture puis le prêt le plus
  récents. Mes prêts : échéance, date du prêt, carte, quantité restante, personne, sens, notes ; à
  égalité, l'échéance puis le prêt le plus récent ; l'ordre s'applique dans chacune des deux listes
  (Prêtés, Empruntés), d'où l'option « Sens » sans effet visible dans une liste. **Confirmé par
  l'utilisateur : le tri par défaut de « Mes prêts » est l'échéance, prêts en retard d'abord, puis
  l'échéance la plus proche, puis ceux qui n'en ont pas.**
- *Le tri et la vue sont dans l'adresse* : `#/collection?rangement=prets[&vue=journal][&tri=<clé>]`.
  Le routeur (`routes.ts`) ignore ces paramètres et n'a pas changé ; `loansHash.ts` les lit et change
  `tri` par `history.replaceState` (sans entrée d'historique). Une valeur inconnue ou d'une autre vue
  retombe sur le défaut, et passer d'une vue à l'autre abandonne `tri`.
- *Bouton « Rangements »* retiré des vues Mes prêts et Journal (`loans-inventories-open` disparaît,
  voulu) ; il reste sur la Collection et les autres filtres ; la puce « Mes prêts × » est la sortie.
- *Liste des rangements* : la ligne « Mes prêts » vient juste sous « Non rangé ».

**Retouches validées par l'utilisateur le 2026-12-23, après la relecture des captures.**

- *Colonne Échéance de « Mes prêts »* : la date seule (« 15 déc. 2026 »), sans « retour prévu le » ;
  passée, elle prend la couleur de retard (orange) et un court badge « En retard » la suit, sans répéter
  la date ; la phrase entière (« En retard depuis le … ») reste lue par les lecteurs d'écran (texte
  `sr-only`). Une seule ligne visuelle au bureau (colonne de 190 px). Sans échéance, la cellule est
  vide. `loan-due` et `loan-overdue` sont gardés ; le compteur « N en retard » et `OverdueLoansAlert`
  (accueil) ne lisent pas ce texte, ils partent de `overdueLabel` et des dates. L'alerte de l'accueil
  garde sa propre phrase « retour prévu le … ».
- *Menu « Trier par »* : même champ que les autres `<select>` de l'application (`underline-field`),
  fond du thème, bordure et rayon, chevron, largeur ajustée au texte, identique dans les deux vues.
- *Colonne « Au » du journal* : le décalage de 7 px venait du pseudo-élément « au » vide, qui comptait
  comme un élément de la cellule flex ; il est retiré au bureau. Colonnes des deux vues vérifiées sur
  les captures : alignées sur leurs en-têtes.
- *Captures ajoutées* : refus D20 (Grand Prix, deck qui joue un proxy), aide D21 de la feuille du deck,
  avertissement C23.

**Retouches de la relecture des captures (2026-12-23).**

- *Avertissement de C23 sur une ligne baissée* : placé dans la composition, à l'aplomb du détail de la
  ligne (icône, orange discret, filet), et accordé : « 1 carte empruntée quitte le deck : elle reste
  dans « Mes prêts », et aucun proxy ne la remplace. » au singulier, « … elles restent …, aucun proxy
  ne les remplace » au pluriel.
- *Cellule Carte du journal* : les métadonnées (« EN · 30th · depuis Non rangé ») prennent la classe
  `ledger__meta` de « Mes prêts » (grises, petites), puisque la grille est partagée.

**Ligne retirée entièrement, tranché par l'utilisateur (2026-12-23).** Quand une ligne de deck qui
tient des cartes empruntées est retirée, l'avertissement s'affiche en tête de la composition, à la
place de la limite notée plus tôt (il disparaissait avec la ligne) : « La carte empruntée Awe quitte le
deck : elle reste dans « Mes prêts ». », ou « N cartes empruntées (Awe) quittent le deck : elles
restent dans « Mes prêts ». ». Même style d'avis que celui de la ligne, `role="status"`. Il reste
jusqu'à la prochaine écriture de ligne depuis la composition ou jusqu'à sa fermeture (bouton discret,
`aria-label` « Fermer l'avis »), et disparaît à la navigation : état local de l'interface, rien de
persistant. Une ligne baissée sans être retirée garde son avis sur la ligne, sans doublon en tête.
Identifiants `deck-removed-borrowed-notice` et `deck-removed-borrowed-close`. Limite : seules les
écritures de ligne de la composition effacent l'avis ; un ajout par le panneau « Ajouter des cartes »
ne l'efface pas.

**Identifiants de test retirés, à justifier à l'étape E1.** `loans-inventories-open` (bouton retiré
ci-dessus) et `loans-returned` (la section « Rendus » n'existe plus, ses prêts sont au journal) ;
`loan-returned` n'est plus rendu dans « Mes prêts » (un prêt clos n'y est plus). La référence
`docs/qa-baselines/testids-lot-14b.txt` est régénérée. `loan-dates` désigne maintenant la seule date
« du » (la ligne « retour prévu » est `loan-due`, l'« exemplaires à rendre » est
`loan-line-remaining` « 2 / 3 »).

**Choix à valider.** « Pour un deck » est un menu par ligne d'emprunt (un deck par ligne ; deux lignes
identiques sauf le deck ne se fusionnent pas) ; le bloc du deckbuilder s'ouvre dans « Remplacer des
proxies » ; sur mobile le bouton d'accueil est sous « Nouvelle partie » faute de colonne de
raccourcis ; l'avertissement C23 est une note, pas un refus.

**Limites.** Le tri d'un prêt se fait sur sa première ligne (carte) ; le journal ne rouvre pas un
prêt ; sans réseau, le tri et la vue ne dépendent que de l'adresse. Un test du deckbuilder
(« Emprunter une carte… ») a déjà échoué une fois sur la relecture locale qui remonte le détail ;
les aides de test redéplient jusqu'à voir la section.

**Pour E1 (e2e).** Parcours réels à couvrir : fiche carte, emprunt pour un deck avec changement
d'impression, « Rendre » depuis le deck, retour « le deck retrouve un proxy », refus D20 en Grand
Prix, journal (tri, suppression), bouton d'accueil dans ses deux états. Captures :
`docs/qa-baselines/lot14b-d2/` (spec `frontend/tests/visual-baseline/lot14b-d2.spec.ts`).

## Étape E1, validation (2026-12-23)

Faite par l'agent qa-tests. Aucun code de production touché.

**Couvert en e2e** (projets `real-backend` à 390 px et `desktop-real-backend` à 1440 px, contre un vrai back ;
scénarios dans `frontend/tests/e2e-real/support/lot14bPrets.ts`, specs `lot14b-prets.spec.ts` des deux
dossiers, 11 par largeur) :

- prêt depuis un rangement, retour partiel puis complet, le prêt clos quitte « Mes prêts » et entre au journal ;
- prêt depuis un deck (icône, mention), ligne baissée sous ses prêtés (D14, ligne coupée vers « Non rangé ») ;
- partie de Grand Prix refusée tant qu'une carte du deck est prêtée (D12), acceptée après un retour daté avant
  le tournoi ; refusée pour un deck à proxies (D20), acceptée quand des cartes empruntées les remplacent,
  tournoi terminé non contrôlé (D22) ;
- D21 : un emprunt rend un deck de taille réelle « Complet » et lui retire l'autorisation de proxy, « Rendre »
  depuis la ligne du deck la rend (message « Le deck retrouve 1 proxy ») ;
- emprunt sans deck, absent de ce qu'on peut prêter et de « Prendre au stock » (D7, D13), puis mis dans un deck,
  phrase « retrouve N proxy(s) » à la suppression et au retour ;
- ligne de deck baissée puis retirée sous ses empruntés : avertissement sur la ligne, avis en tête (C23) ;
- emprunt pour un deck dont les proxies sont d'une autre impression : `deck_card.reprint` puis `loan.create` (C19) ;
- fiche d'une carte, « Emprunter » et « Prêter » préremplis (D17), bouton d'accueil dans ses deux états (D18) ;
- menu « Trier par » de « Mes prêts » et du journal, gardé dans l'adresse et au rechargement, suppression
  d'un prêt du journal ;
- hors ligne : prêt et emprunt pour un deck, rechargement, retour du réseau, un seul lot rejoué sans refus,
  miroirs des decks et des prêts à jour ; un refus hors ligne (modifier un emprunt qui sert un deck archivé
  sur l'appareil) ne met rien en file.

**Identifiants retirés (point 8).** Aucun e2e ne visait `loans-returned`, `loans-inventories-open`, ni le texte
« retour prévu » de `loan-dates` : le seul usage est en vitest, qui affirme maintenant leur absence
(`loansD2.test.tsx`) et que `loan-due` ne dit plus « retour prévu » (`loans.test.tsx`). `loans-returned`
disparaît parce que la section « Rendus » n'existe plus : un prêt clos va au journal (`journal-*`).
`loans-inventories-open` disparaît parce que le bouton « Rangements » a été retiré des vues « Mes prêts » et
journal (la puce « Mes prêts × » est la sortie). `loan-dates` ne porte plus que la date « du » ; l'échéance
est `loan-due`, le reste à rendre `loan-line-remaining` (« 2 / 3 »). Le recensement contre
`testids-lot-14b.txt` n'en voit disparaître aucun de la référence (régénérée à D2).

**Assertions périmées corrigées** (elles échouaient depuis la version 11 de Dexie et le format d'export 5) :
version Dexie 110 et magasin `loans` (`offline-db-schema`, `chercher-filtres` aux deux largeurs, `support/search.ts`),
`format_version` 5 (`support/lot12.ts`). `support/lot17.ts` exporte `vdbCatalog` et `newFullDeck`.

**Chiffres.** pytest sous couverture : 3806 passés, 2 `xfail`. vitest : 193 fichiers, 3123 tests. Playwright :
184 tests (162 plus les 22 de ce lot), dont 11 de plus dans chacun de `real-backend` (93) et
`desktop-real-backend` (78) ; `chromium` 9 et `desktop` 4 inchangés. ESLint, `tsc -p tsconfig.app.json` et
`typecheck:tests` sans erreur. CRAP : back 656 fonctions, aucune au-dessus de 30, pire 21 ; front sans hausse ;
références non touchées. Recensement des identifiants, `check-docs-links` et `check-pwa-installability` verts.

**Limites.** Le refus hors ligne « emprunt pour un deck archivé » n'est pas atteignable à la saisie (un deck
archivé n'est pas proposé) : l'e2e le joue par la modification d'un emprunt qui servait un deck archivé sur
l'appareil ; les autres refus restent en vitest. L'e2e D21 attend le rechargement d'un deck de cent cartes, où
« Personne inconnue » est resté plus de 5 s au bureau une fois : il rouvre donc le panneau de retour tant qu'il
n'est pas complet. Sous charge, 17 anciens tests ont échoué dans un run complet (catalogue à 0, mur de connexion)
et sont repassés isolés. Le run complet final n'a pas été refait après la correction des 5 assertions périmées,
qui ont été rejouées seules.

## Clôture (2026-12-23)

**État du lot.** Les neuf étapes sont faites : A1, B1 (`75d4d26`), C1
(`782fecf`), D1 (`7ef644d`), puis A2 (`c57b9fd`), B2 (`1e7e7d6`), C2
(`c6cbdab`), D2 (`f958aba`) et E1, encore à commiter au moment où ces lignes
s'écrivent. La CI de la PR rejouera les e2e, dont le run complet n'a pas été
refait en local après les dernières corrections. La recette sur le staging
est écrite ([recette.md](recette.md), T1 à T24) et n'est pas jouée. Rien n'est
en production : la v2.4.0 reste la version servie, et R22 (`d4b7e2a9c615`)
n'a été essayée ni sur une copie de la production ni sur le staging.

Les décisions sont toutes là : D1 à D22 de l'utilisateur, dont les réponses
aux quatre questions du plan (Q1 par D15, Q2 par D16, Q3 par D21, Q4 par D22),
et C1 à C29 de l'architecte dans [plan.md](plan.md), C22 remplacée par D21 et
C26 précisée par D22.

**Limites connues**, regroupées depuis les étapes :

- *Tri de « Mes prêts » et du journal.* Un prêt de plusieurs lignes se trie
  sur sa première ligne (la carte). Le journal ne rouvre pas un prêt clos ; on
  peut seulement le supprimer. Sans réseau, le tri et la vue ne dépendent que
  de l'adresse.
- *Avis en tête de composition* (ligne retirée qui tenait des cartes
  empruntées). Seules les écritures de ligne de la composition l'effacent : un
  ajout par le panneau « Ajouter des cartes » le laisse affiché.
- *D20 hors ligne.* La jumelle ne juge pas un deck que l'appareil ne connaît
  plus (supprimé) : le serveur le juge au rejeu sur ses lignes figées. La liste
  figée d'un deck supprimé, que le serveur compte comme réelle, n'existe pas
  côté client.
- *Statut hors ligne.* Comme au Lot 17, le statut « Complet » n'est pas
  recalculé hors ligne : un deck qu'un emprunt rend complet garde « En
  préparation » et son autorisation de proxy sur l'appareil jusqu'à la
  synchronisation. La sortie de la carte, elle, rend l'autorisation tout de
  suite. Aucune perte, aucun refus en plus.
- *Emprunt pour un deck archivé.* Le refus hors ligne existe, mais n'est pas
  atteignable à la saisie, puisqu'un deck archivé n'est pas proposé : l'e2e le
  joue par la modification d'un emprunt qui servait un deck archivé sur
  l'appareil. Côté serveur, modifier la date d'un retour d'un tel emprunt n'est
  pas refusé : le refus ne vient qu'à l'entrée d'exemplaires.
- *D12 après un déplacement de D14* (C7). Les exemplaires passés sur « Non
  rangé » ne sont plus prêtés depuis le deck : pour une date passée, D12 ne les
  voit plus.
- *Liste figée d'un deck supprimé* (C23). Elle compte comme réels les
  exemplaires empruntés qui viennent de partir.
- *D20 sur l'état courant du deck* (C26, D22). Pour un tournoi en cours ou à
  venir, une partie saisie après coup avec un deck qui a gagné des proxies
  depuis est refusée, et une partie dont le deck en a perdu passe. Un tournoi
  terminé n'est plus contrôlé.
- *File d'une v2.4* (C28). Une partie de championnat d'un tournoi en cours,
  jouée avec un deck à proxies, saisie hors ligne en v2.4 et encore en file à
  la mise à jour, serait refusée au rejeu et resterait visible dans
  Synchronisation. Cas jugé improbable et accepté.
- *Carnet.* Un lieu s'ajoute par son nom seul ; la ville et les notes ne se
  saisissent pas depuis le Carnet.

**Instabilité vue en e2e, à trancher par l'utilisateur.** Au bureau, sur le
deck de cent cartes du test de D21, juste après un rechargement, le panneau
« Rendre » de la ligne s'est refermé une fois tout seul, et une autre fois il a
affiché « Personne inconnue » plus de cinq secondes au lieu du nom du prêteur.
À l'étape D2, un test du deckbuilder (« Emprunter une carte… ») avait déjà
échoué une fois sur la relecture locale qui remonte le détail. Le test e2e contourne le
défaut : il rouvre le panneau tant qu'il n'est pas complet
(`frontend/tests/e2e-real/support/lot14bPrets.ts`, vers la ligne 423, boucle
`toPass` de 45 s). La cause n'est pas établie ; les pistes sont la lecture des
personnes du carnet (`useLocalPlayers`) et la relecture locale qui remonte le
détail de la ligne après le rechargement. Rien n'est décidé : corriger avant la
release, ou noter la limite et la reprendre plus tard.

**Choix de l'étape D2 restés à valider** (« Choix à valider », plus haut) :
« Pour un deck » est un menu par ligne d'emprunt, et deux lignes identiques
sauf le deck ne se fusionnent pas ; le bloc du deckbuilder s'ouvre dans
« Remplacer des proxies » ; au téléphone, le bouton de l'accueil est sous
« Nouvelle partie » ; l'avertissement de C23 est une note, pas un refus. La
recette les montre (T9, T12, T17) ; l'utilisateur les confirme ou les reprend
à ce moment-là.

**Reste à faire**, dans l'ordre de [recette.md](recette.md) : commit de la
clôture (E1 l'est, `35f2c02`), PR et CI verte, recette sur le staging, `chore(release): v2.5.0`
par l'utilisateur, essai de R22 sur la copie de la veille, release et
déploiement, relevés, puis l'entrée de `docs/CHANGELOG.md`, l'état actuel de
`CLAUDE.md` et le retour arrière de `docs/reference/deploiement.md`.

## Après la clôture (2026-12-23)

L'utilisateur a relu la clôture et demandé trois retouches d'interface.

**Le panneau « Rendre » d'une ligne ne se referme plus tout seul.** La cause : son
état d'ouverture vivait dans la ligne du détail (`DetailLine`). Or la composition
remplace ses tableaux par un écran de chargement dès qu'une lecture repart (catalogue
en cours de lecture, lignes ou faits relus), et la ligne, démontée, perd son état.
L'état est désormais porté par `DeckComposition`, comme celui des détails ouverts
(`returningOf` et `toggleReturning`, une clé par ligne). Le panneau garde aussi
l'affichage d'avant pendant ses propres relectures (`useLastDefined` sur les emprunts
et le carnet). Le test e2e n'a plus sa boucle `toPass` : il ouvre le panneau une fois,
attend le nom, confirme.

**« Personne inconnue » ne s'affiche plus à tort.** `personName` rend « … » tant que
le carnet n'est pas lu, et « Personne inconnue » seulement pour une personne absente
du carnet lu. Le bouton « Rendre » du panneau reste grisé jusqu'à la lecture du carnet.
La règle vaut partout où le nom est rendu : « Mes prêts », cartes de prêt, journal,
alerte des retards de l'accueil, saisie d'un emprunt pour un deck.

**L'avertissement de C23 est mieux visible.** Le texte et la logique ne changent pas, et l'aspect servira encore sous D23. Toujours une note, sans refus : fond
teinté d'orange, bordure et filet gauche épais, icône pleine, texte en couleur de texte
pour le contraste, et ce qui quitte le deck en gras. L'avis de tête d'une ligne retirée
a le même aspect (`.deck-card-notice`, `loans.css`).

**Accueil au téléphone.** « Nouvelle partie » et le bouton des prêts se placent côte à
côte, une moitié chacun, sur la même forme de pilule (`.home-actions`, la classe
`home-new-game` est réutilisée). À 320 px ils passent l'un sous l'autre. Le bureau ne
change pas. Les captures 01 et 07 de `docs/qa-baselines/lot14b-d2/mobile-390x844/` sont refaites ; les
captures 16 et 17 (la note de C23, au nouvel aspect) le seront après D23, qui change cette règle.

## Tranché le 2026-12-23, après la clôture (D23)

**D23.** Quand on baisse une ligne de deck qui tient des cartes empruntées (le
« − » de la composition), la carte empruntée quitte le deck et reste dans
« Mes prêts », sur une ligne du même emprunt sans deck, **et un proxy prend sa
place**, comme au retour d'un prêt (D19). L'autorisation de proxy est rendue
au deck si elle lui avait été retirée, symétrique de D21. Décidée par
l'utilisateur à la relecture de la capture 16 de C23. Pour ce cas, D23
remplace C23, qui laissait sortir la carte sans la remplacer : la ligne baissait
d'un exemplaire.

## Conception de l'étape A3 (2026-12-23)

Les décisions C30 à C36 de l'architecte sont dans [plan.md](plan.md),
« Décisions de conception (A3) », avec les cas N28 à N36 et R21. En bref :

- **Le client décide de l'échange (C30).** Le geste calcule son écriture comme
  avant, puis y ajoute un exemplaire et un proxy par carte empruntée qu'elle
  ferait sortir : un « − » sur une ligne (2, 0) toute empruntée écrit (2, 1),
  et non (1, 0). Le serveur applique la ligne écrite, la sortie de la carte
  restant celle de C23 (ligne du même emprunt sans deck, emprunts les plus
  récents d'abord).
- **L'autorisation passe devant (C31)**, par la `deck.update`
  `proxy_allowed: true` que le client range déjà avant toute ligne qui ajoute
  des proxies, depuis le Lot 17. Rien de nouveau au serveur : la ligne seule,
  sur un deck sans autorisation, reste refusée (R21).
- **Ordre inchangé (C32).** Le « − » garde les proxies ; les possédés sortent
  avant les cartes empruntées, qui ne sortent qu'à zéro possédé. C23 ne faisait
  pas sortir les cartes empruntées en premier : « d'abord » y désignait l'ordre
  des passes (empruntées, puis prêtées de D14).
- **Portée (C33).** D23 vaut pour toute écriture de la composition sauf le
  retrait explicite de la ligne : le « − » d'une ligne, à 1 compris (Q6 : une
  ligne (1, 0) empruntée passe à (1, 1), et seul le « − » suivant, sur une
  ligne qui ne tient plus de carte empruntée, la retire), le « − » et le
  retrait de la part « possédés ». C23 tient, sans proxy, pour le retrait
  explicite de la ligne par son bouton (« Retirer … du deck »), le changement
  d'impression, la suppression du deck, l'import et la mise à jour depuis VDB,
  et toute écriture par l'API ou `/sync`. L'avis en tête de la composition ne
  s'affiche donc plus qu'au retrait explicite d'une ligne qui tient des cartes
  empruntées : le « − » qui retire une ligne déjà échangée ne fait sortir
  aucune carte empruntée.
- **Statut et championnats (C34).** Après l'échange, le deck joue un proxy :
  « En préparation », autorisation rendue, refusé en championnat pour une
  nouvelle paire (D20), sauf tournoi terminé (D22). D12 ne bouge pas.
- **Textes (C35).** « 1 carte empruntée quitte le deck, remplacée par un
  proxy : elle reste dans « Mes prêts » jusqu'à son retour. », « N cartes
  empruntées quittent le deck, remplacées par N proxies : elles restent dans
  « Mes prêts » jusqu'à leur retour. », puis « Le deck autorise de nouveau les
  proxies. » si le deck ne les autorisait plus. Le « − » qui échange dit
  « Remplacer par un proxy une carte empruntée de … », à 1 comme au-delà ; à 1
  sans carte empruntée, il garde « Retirer … du deck ». L'avis de tête d'une
  ligne retirée garde son texte.
- **Contrat inchangé (C36).** Ni route, ni type `/sync`, ni champ, ni colonne,
  ni révision ; aucun code du serveur. Table de cas commune
  `backend/tests/fixtures/borrowed_swap_cases.json`, lue par le serveur et, à
  l'étape D3, par la fonction pure du client. Les tests du serveur sont verts
  dès A3. Une file rangée avant D23 garde l'effet de C23.

**Limites ajoutées.** D20 ne voit plus dans le deck, pour les jours passés, la
carte sortie par l'échange (comme C7 pour D12), ce qui ne joue que pour un
tournoi en cours ou à venir et une paire nouvelle. Hors ligne, le statut ne
change qu'au rafraîchissement qui suit la synchronisation (Lot 17), et la
phrase « Le deck autorise de nouveau les proxies. » manque sur un appareil qui
croit encore le deck autorisé ; l'autorisation est rendue quand même.

## Tranché le 2026-12-23, en réponse à Q5 à Q7

**Q5.** Le « − » d'une ligne qui ne tient plus que des cartes empruntées (et des
proxies) échange une carte contre un proxy au lieu de baisser le total : une
ligne (2, 0) passe à (2, 1), puis (2, 2), puis (1, 1). Proposition retenue.

**Q6. Échange d'abord.** Sur une ligne d'un seul exemplaire, emprunté, le
premier « − » met un proxy à sa place, (1, 0) devenant (1, 1) ; seul un « − »
suivant retire la ligne. Variante retenue, contre la proposition de l'étape A3
(qui retirait la ligne sans proxy). Le retrait explicite par le bouton de la
ligne garde C23.

**Q7.** Une ligne retirée qui tenait des cartes empruntées ne rend pas
l'autorisation de proxy, aucun proxy n'entrant. Proposition retenue.

## Étapes C3 et D3, hors ligne et interface de D23 (2026-12-23 et 2026-12-24)

**C3, hors ligne (commit `0fc7332`).** Aucun écart : `saveDeckCard` range déjà
`deck.update { proxy_allowed: true }` devant une ligne dont les proxies montent,
dans la même transaction de la file (C31). L'échange de D23 en hérite, et
l'interface n'a qu'à écrire la ligne avec un proxy de plus par carte empruntée
qui sort. `removeDeckCard` ne range qu'un `deck_card.delete`, sans autorisation
(Q7). Une file d'avant D23 se rejoue sans refus. Tests dans
`frontend/tests/unit/offline/loansD23.test.ts`. Le serveur factice des tests
refusait toute baisse de ligne sans acquisition, défaut que le vrai serveur n'a
pas : corrigé. Il ne modélise toujours pas la sortie d'une carte empruntée,
vérifiée par la projection locale et par les tests du serveur.

**D3, interface.** La fonction pure `keepBorrowedPlaces(line, next)`
(`features/decks/deckTablesModel.ts`) ajoute un exemplaire et un proxy par carte
empruntée qui sortirait, et ne rend `null` que s'il ne reste aucun exemplaire.
Ses tests suivent la table commune et vérifient que le geste de la table est
bien celui que calculent `lowerLine` et `partWrite`. Elle s'applique au « − »
de la ligne, au « − » d'une part et au retrait de la part des exemplaires réels.
Le « − » qui échange s'appelle « Remplacer par un proxy une carte empruntée de
X (EN) ». L'avis sous la ligne dit « 1 carte empruntée quitte le deck,
remplacée par un proxy : elle reste dans « Mes prêts » jusqu'à son retour. »
(accordé au pluriel), suivi de « Le deck autorise de nouveau les proxies. »
quand l'appareil savait le deck sans autorisation. L'aide de la ligne dit
désormais « … : en dessous, chaque carte empruntée qui sort est remplacée par un
proxy. »

**Poubelle de ligne, décidée par l'utilisateur à la relecture de D3.** La
poubelle retire toute la ligne d'un coup ; les steppers passent par toutes les
étapes de D23. La poubelle (`deck-card-line-remove`, « Retirer toute la ligne X
(EN) du deck ») suit C23 : exemplaires réels, empruntés et proxies partent
ensemble, les cartes empruntées sans proxy à leur place, avec l'avis en tête de
composition, et sans rendre l'autorisation (Q7). Elle est la seule voie vers cet
avis. Une par ligne de deck, toujours visible : au bout de la rangée du tableau
pour une carte à une ligne, à côté du stepper de chaque ligne dans le détail
pour une carte à plusieurs lignes. Les retraits de part (`deck-card-detail-remove`)
gardent « Retirer du deck », en texte seul, pour ne pas se confondre avec elle.
Une part qui tient au moins une carte empruntée s'intitule « exemplaire réel »
(« exemplaires réels ») au lieu de « possédé » ; sans emprunt, rien ne change.
Recensement des `data-testid` : 1288, un identifiant ajouté.

**Limites.** La marge réservée à la poubelle prend 24 px au nom sur une rangée
au téléphone ; non vérifiée sur une rangée de crypte chargée de disciplines, à
regarder à la recette. Le panneau « Changer l'impression » d'une ligne
(`reprinting`, dans `DetailLine`) se referme encore quand la composition se
relit pendant qu'il est ouvert, comme le faisait le panneau « Rendre » avant sa
correction ; hors du lot, laissé tel quel. L'e2e de C23
(`frontend/tests/e2e-real/support/lot14bPrets.ts`) vise encore l'ancien
comportement : il est à reprendre à l'étape E2.

## Étape E2, validation de D23 (2026-12-27)

**e2e.** Contre le vrai back, aux deux largeurs, dans
`frontend/tests/e2e-real/support/lot14bPrets.ts` : le scénario de C23 suit D23
(le « − » d'une ligne toute empruntée donne (2, 1), autorisation gardée, emprunt
réparti entre le deck et une ligne sans deck ; le retrait d'un coup passe par la
poubelle, avec l'avis en tête). Quatre scénarios s'ajoutent : le « − » à 1 qui
échange puis retire (Q6, N35), un deck rendu « Complet » par l'emprunt dont le
« − » rend l'autorisation et le statut « En préparation » (D21, N32), la
poubelle sur ce même deck, qui ne rend pas l'autorisation (Q7, N36), et le
« − » hors ligne, rangé en `deck.update` puis `deck_card.upsert` et rejoué en
un lot sans refus (C31). Les étapes (2, 2) puis (1, 1) de Q5 restent aux tests
du client et du serveur. Les 30 tests du lot passent ; la suite e2e complète
est laissée à la CI de la PR.

**Défaut trouvé et corrigé : la composition rendue une fois avec des faits
périmés.** Le scénario D21 de l'étape E1 échouait 4 fois sur 5 à 390 px : le
bouton « Emprunter » d'un détail ouvert disparaissait sous le clic. Les traces
Playwright montrent qu'au chargement d'un deck la composition rendait d'abord
toutes ses cartes sous « Hors catalogue local », puis ses vrais groupes une
centaine de millisecondes plus tard, ce qui remontait les rangées et refermait
ce qu'on venait d'ouvrir. La cause : `useLiveQuery` garde l'ancien résultat
quand sa requête change, et `useDeckCardFacts` rendait la table vide de la liste
d'avant l'arrivée des lignes comme si c'était celle des vraies cartes. Le
résultat porte désormais sa clé, et le hook rend `undefined` tant que la
lecture de la liste courante n'a pas abouti
(`frontend/src/features/decks/useDeckCardFacts.ts`, test
`useDeckCardFacts.test.tsx`) ; la composition ne relaie plus les faits de la
liste vide. Le défaut datait d'avant le lot ; l'étape D3, en alourdissant le
rendu, avait élargi la fenêtre. Après la correction, le scénario passe 5 fois
sur 5 à 390 px (un rejeu compté en échec par un `EPERM` au nettoyage de la base
temporaire sous Windows, sans lien avec le test) et les 30 tests du lot passent.

**À surveiller.** Les autres lecteurs de `useDeckCardFacts` (checklist
d'assemblage, bilan, version jouée, « Prendre au stock », liste des decks)
voient maintenant `undefined` un instant quand la liste change, au lieu d'un
résultat périmé ; la suite vitest passe, et la recette regarde qu'ils ne
clignotent pas. `useDeckStockAvailability` repose sur le même mécanisme et n'a
pas été vérifié.

**Comptes.** pytest : 3838 tests collectés (3836 verts attendus, plus les 2
`xfail`) ; vitest : 3170 tests sur 197 fichiers, tous verts ; Playwright : 192
tests (9 `chromium`, 97 `real-backend`, 4 `desktop`, 82
`desktop-real-backend`) ; recensement : 1288 `data-testid`.

## Recette sur le staging (2026-12-28)

Recette ([recette.md](recette.md)) jouée le 2026-12-28 sur le staging, branche
`lot-14b-prets` à `622243e`, avec le compte `recette-lot14b`, rempli par un
script de préparation, et `recette-lot18` pour T23 : T1 à T24, T12b et T21b
conformes. Les tests automatiques couvraient le reste ; la recette a regardé le
rendu, le toucher, le téléphone et de vraies files. T22 a rejoué deux files
saisies hors ligne sur le téléphone (5 opérations, dont un
`deck_card.reprint` suivi d'un `loan.create`, C19, puis 4 retours), toutes
appliquées. T23 a rejoué une file écrite par la v2.4.0 après le passage de la
branche et de R22 (7 opérations, 7 appliquées), la base IndexedDB passée à 110
sans perte.

Les choix de l'étape D2 laissés à valider (« Pour un deck » en menu par ligne
d'emprunt, le bloc du deckbuilder dans « Remplacer des proxies », le bouton de
l'accueil, la note de C23) sont confirmés par T9, T12 et T17, sous la forme
que leur ont donnée les retouches d'après la clôture et D23.

Quatre suites, sans bloquer la release, sont reportées en issues :

- #100 (T6) : le picker d'un deck ne propose pas une carte empruntée sans deck
  (D13), et le chemin pour la jouer (l'ajouter en proxy, puis lui affecter
  l'emprunt) ne se devine pas. Le besoin : l'ajouter au deck en un geste
  (D24 proposée dans l'issue) ;
- #101 (T14) : quand D12 et D20 refusent ensemble une partie, les deux messages
  se suivent sans retour à la ligne ; les quantités (« x cartes prêtées »,
  « x cartes proxy ») sont à mettre en gras ;
- #102 (T16) : les boutons « Emprunter » et « Prêter » de la fiche d'une carte
  n'ont pas l'aspect de ceux de « Mes prêts » ;
- #103 (T19) : au téléphone, les boutons Renommer et Supprimer du Carnet
  passent sous le nom.

Le premier run de CI de la PR, sur `e23672a`, a échoué sur un test du Lot 17,
« deck illégal à un proxy », aux deux largeurs : son sélecteur
`/^Retirer .* du deck$/` trouvait à la fois le « − » et la poubelle de ligne
de D3. Le sélecteur écarte désormais la poubelle
(`frontend/tests/e2e-real/support/lot17.ts`), sans changer le code de
l'application ; CI verte sur `622243e`.

## Vérifié à la clôture (2026-12-28)

CI de la PR #99 verte sur `622243e`, puis sur `5a97bd1`
(`chore(release): v2.5.0`) : pytest 3836 verts et 2 `xfail` (3594 avant le
lot), avec 15 avertissements ; vitest 3170 tests sur 197 fichiers (2818 sur
180) ; Playwright 192 tests (162), soit 9 dans `chromium`, 97 dans
`real-backend`, 4 dans `desktop` et 82 dans `desktop-real-backend` ; CRAP sans
hausse aux deux couches ; recensement des `data-testid` contre
`docs/qa-baselines/testids-lot-14b.txt` (1288 identifiants, aucun disparu).

Le job Frontend de `5a97bd1` a d'abord échoué sur un rejet non géré,
« window is not defined », levé par `CatalogProvider.tsx` après la fin de
`tournamentReportVersions.test.tsx` : une course de fin de test, sans rapport
avec le lot. Relancé, il est passé. La course est suivie en #104, et les
15 avertissements de pytest en #105.

## Mise en service (2026-12-28)

Essai de R22 sur la sauvegarde de la nuit, `vtes-20261228T033001Z.db`, copiée
dans un dossier temporaire : la montée laisse les 33 tables d'avant
identiques, journal compris (983 lignes, `loan_id` nul partout), crée les
trois tables vides, `integrity_check` ok, aucun écart de clé étrangère ; la
descente puis la remontée redonnent le même état (détail dans
[recette.md](recette.md)).

Mise en production : PR #99 fusionnée (`ed713c1`) à 15:32 UTC, release
`v2.5.0` publiée sur ce commit à 15:37, puis `ansible-playbook gurchon_hall.yml`.
Le premier passage a sauvegardé la base
(`vtes-avant-deploiement-20261228T154024Z.db`), passé R22 et redémarré l'API
en 2.5.0, puis s'est arrêté sur le front, à la lecture des notes de la
release : le jeton GitHub de `ops/secrets/github/token.txt`, créé le
2026-11-17, avait expiré, et l'API de GitHub rendait 401. Pendant quelques
minutes, la coquille v2.4 a donc parlé au serveur v2.5, ce que C16 prévoit.
L'utilisateur a remplacé le jeton ; le second passage, sans échec, a repris
une copie (`vtes-avant-deploiement-20261228T154446Z.db`) et construit le front
à 15:46 UTC, avec les notes de la v2.5.0 dans `release-notes.json`. Le staging
a été redéployé sur le tag `v2.5.0` dans la foulée.

Relevés en lecture seule : `/health` rend `2.5.0` ; `alembic current` rend
`d4b7e2a9c615` ; `GET /prets` rend 401 sans cookie ; le journal compte ses
983 opérations, et aucun prêt n'existe encore. Restent à relever à la
première saisie réelle : la ligne `sync.batch` sans refus, l'écran Compte
(« Application 2.5.0 · Serveur 2.5.0 ») et la base IndexedDB à 110 sur chaque
appareil, puis un `loan.create` au premier prêt. Le retour arrière est décrit
dans [deploiement.md](../../reference/deploiement.md).

Une demande est née pendant la mise en service : que la popup de mise à jour
montre les notes de toutes les versions manquées, de la plus récente à la plus
ancienne (#106).

## Limites connues, à la mise en production

Celles de la clôture (plus haut) restent vraies. S'y ajoutent :

- une opération `loan.*` envoyée à un serveur v2.4 y est refusée en 422 et
  isolée par la bissection : back et front se déploient ensemble, et un retour
  arrière laisse ces saisies à refaire après la remontée ;
- la descente de R22 est refusée dès le premier prêt synchronisé ; au-delà, un
  retour vers la v2.4.0 passe par la restauration de la copie d'avant
  déploiement ;
- le jeton GitHub du playbook expire : une mise en production qui échoue à la
  lecture des notes de la release laisse l'API à jour et le front à l'ancienne
  version, jusqu'au passage suivant (`docs/reference/deploiement.md`).
