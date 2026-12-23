# Décisions : Lot 14b, prêts de cartes (v2.5)

> Statut : ouvert le 2026-12-17 ; D1 à D14 décidés par l'utilisateur ce jour-là, avant tout code ; étape A1 (contrat, modèle, R22) faite le même jour, C1 à C18 dans le plan ; D17 à D20 décidés le 2026-12-21 à la relecture de D1 ; étape A2 faite le même jour, C19 à C29 dans le plan, Q3 et Q4 ouvertes puis tranchées le 2026-12-23 (D21, D22) ; étape B2 (service) faite le 2026-12-23 ; étape C2 (hors ligne) faite le 2026-12-23
> Lot : 14b (v2.5), point 22 de la feuille de route de la v2
> Voir aussi : [plan.md](plan.md), [../../roadmap-v2.md](../../roadmap-v2.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md)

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
