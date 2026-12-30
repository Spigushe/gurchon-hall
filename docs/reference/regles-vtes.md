# Règles VtES du produit

> Statut : référence, état en v2.6.0, en production depuis le 2026-12-30 (conventions du Lot 17 posées le 2026-12-10, celle du Lot 18, changer l'impression d'une ligne, le 2026-12-12 ; celles du Lot 14b, prêts de cartes, posées à l'étape A1 le 2026-12-17 et complétées à l'étape A2 le 2026-12-21 (D19, D20) puis le 2026-12-23 (D21, D22, interface de l'étape D2, puis D23 à l'étape A3), en production depuis la v2.5.0 ; D24 et D25, v2.5.1, en production depuis le 2026-12-29, conçues le 2026-12-28) ; jumelle TypeScript de la légalité d'un deck ajoutée au Lot 15 (v2.6.0) ; à tenir à jour quand une règle change
> Lot : règles VEKN relues au Lot 7, conventions décidées du Lot 2 au Lot 17
> Voir aussi : [modele-donnees.md](modele-donnees.md), CLAUDE.md §5, `backend/app/services/vtes_rules.py`

Ce fichier dit ce que l'outil applique aujourd'hui. Il sépare deux sources :

- partie 1, règles VEKN : tirées des règles de tournoi de la VEKN
  (vekn.net/tournament-rules, sections citées entre parenthèses), relues le
  2026-10-28 et adoptées par l'utilisateur pour le Lot 7 ;
- partie 2, conventions de l'outil : décisions de l'utilisateur, que le
  règlement ne dit pas. Elles peuvent changer sans que le règlement change.

Toutes les règles ci-dessous sont tranchées. Une règle nouvelle encore incertaine
se marque **[à confirmer]** et se vérifie dans le règlement officiel avant d'être
codée. Le serveur MCP Primogen (`.mcp.json`) aide à chercher cartes et rulings ;
le règlement VEKN fait foi, et ce fichier prime sur une réponse externe. Aucun
appel à Primogen ne fait partie de l'application.

Les règles sont codées en fonctions pures dans `backend/app/services/vtes_rules.py`.
Quand une règle est aussi appliquée hors ligne, sa jumelle TypeScript est dans
`frontend/src/offline/vtes/`, sur une table de cas commune dans
`backend/tests/fixtures/` : toute évolution touche les deux.

## Partie 1 : règles VEKN

### Cartes

- Deux catégories : **Crypt** (vampires et *imbued* : capacité, groupe, clan,
  disciplines, secte) et **Library** (un ou plusieurs types : Master, Action,
  Action Modifier, Ally, Combat, Equipment, Event, Political Action, Power,
  Reaction, Retainer ; liste lue dans krcg à l'import).

### Légalité d'un deck

Cinq règles (`deck_issues`, `deck_is_legal`), évaluées à une date passée en
paramètre :

| Règle | Seuil | Code |
| --- | --- | --- |
| Crypte | au moins 12 cartes | `CRYPT_MINIMUM` |
| Groupes de crypte | au plus deux groupes, adjacents (1+2 … 6+7, jamais 2+4) ; un seul groupe toujours permis ; « Any » neutre | `group_issues` |
| Bibliothèque | de 60 à 90 cartes | `LIBRARY_MINIMUM`, `LIBRARY_MAXIMUM` |
| Cartes bannies | aucune carte bannie à partir de sa `banned_on`, jour inclus | `_is_banned` |
| Cartes pas encore légales | aucune carte avant sa `legal_from`, jour inclus | `_is_not_yet_legal` |

Une carte sans date est tenue pour jouable. Les proxies comptent dans les
effectifs. La légalité d'une version jouée (partie 2) se lit par les mêmes cinq
règles, à la date du tournoi.

Le serveur juge un deck par `_legality_fields` (`backend/app/services/decks.py`),
qui réunit les lignes par carte puis appelle `deck_issues`. La page d'un deck lit
ce verdict (`GET /decks/{id}/legalite`), et le statut qui s'en déduit reste
calculé par le serveur (partie 2, « Statut d'un deck », décision du 2026-12-10).

Depuis le Lot 15 (D2, D6), la règle a une jumelle TypeScript pour l'accueil,
`deckLegality` (`frontend/src/offline/vtes/deckLegality.ts`), lue dans le miroir
local par `useDeckLegalities` (`useDeckLegality.ts`) : l'accueil ne fait plus
aucun appel serveur pour la légalité et dit la même chose en ligne et hors
ligne. Elle rend les comptes, les groupes, les cartes en faute et les raisons
dans les termes de `deck_issues`, libellés compris (« Theo Bell (G2, Adv) »).
Une carte sur deux lignes (deux langues) additionne ses quantités mais ne compte
qu'une fois pour les groupes et les dates, comme au serveur. Elle n'a pas de
verdict par défaut : si une carte du deck manque au catalogue local ou à ses
détails (`cardDetails`, qui portent `bannedOn` et `legalFrom`), le verdict est
« indisponible », jamais « légal ». Les deux écritures lisent la même table de
cas, `backend/tests/fixtures/deck_legality_cases.json`
(`backend/tests/test_vtes_rules_deck_legality.py`,
`frontend/tests/unit/offline/vtesDeckLegality.test.ts`) ; les cas
d'indisponibilité n'y concernent que le client. Le statut « Complet » ou « En
préparation » ne vient jamais de la jumelle.

### Partie

- En tournoi, **4 ou 5 joueurs** par table, 5 étant la table idéale. Table
  directionnelle : chaque joueur a une proie et un prédateur.

### Victory Points (3.7.2)

- 1 VP au prédateur chaque fois que sa proie est évincée ;
- 1 VP au dernier survivant ;
- 0,5 VP à chaque joueur encore en lice à la fin du temps ;
- 0,5 VP à un joueur qui se retire.

Tous les VP sont des multiples de 0,5 (`VP_STEP`). Une table de *n* joueurs
distribue au plus *n* VP ; un joueur seul n'en dépasse jamais *n* (`vp_issues`).

### Game Win (3.7.1)

Au joueur qui a **au moins 2 VP** (`GAME_WIN_MINIMUM_VP`) et **strictement plus**
que chacun des autres ; pas de GW en cas d'égalité en tête. Le seuil vaut 2 VP à
toute table, hors finale (partie 2, « GW en finale »).

### Points de tournoi (3.7.3)

60 / 48 / 36 / 24 / 12 selon le rang à la table (à 4 joueurs : 60 / 48 / 24 / 12),
ex aequo moyennés. **Non suivis par l'outil** (partie 2, « Point de vue du
joueur »).

### Tournoi (3.1)

- Au moins trois rondes préliminaires, puis une table finale des **cinq** mieux
  classés (`FINAL_TABLE_SIZE`), facultative sous 8 joueurs (3.1.6).
- Classement des préliminaires par GW, puis VP, puis TP.
- Le vainqueur a le plus de VP **en finale seulement** ; une égalité se départage
  par le classement des préliminaires ; les autres finalistes sont deuxièmes ex
  aequo (3.7.5).
- Format **construit** ou **draft**, au choix de l'organisateur.

### Mono-deck et multi-deck (3.1.5)

- Mono : le même deck sur toutes mes parties du tournoi, finale comprise.
- Multi : deck variable d'une ronde à l'autre, annoncé à l'avance,
  **interdit en championnat national, en Grand Prix et en championnat
  continental** (`MULTI_DECK_FORBIDDEN_TIERS`). Le règlement ne connaît pas de
  limite par nombre de joueurs.
- En multi, l'organisateur annonce avant la ronde 1 la règle du deck de finale
  (3.1.5a) : **meilleur deck** (celui de la meilleure ronde préliminaire, par GW,
  puis VP, puis TP ; égalité parfaite : tirage au sort) ou **choix libre**
  (n'importe quel deck joué en préliminaires).

### Proxies (4.5)

« The organiser of an event that is not National Championship, Grand Prix or a
Continental Championship can choose to allow proxy cards in their event »
(relu par l'utilisateur le 2026-12-21,
<https://archon.vekn.net/help/tournament-rules#45-proxy-cards>) : en
championnat national, en Grand Prix et en championnat continental, aucun proxy
(`PROXY_FORBIDDEN_TIERS`, constante à part de `MULTI_DECK_FORBIDDEN_TIERS`).
Ailleurs, l'organisateur décide ; l'outil ne suit pas sa décision. Appliqué à
la saisie d'une partie depuis le Lot 14b (D20, partie 2, « Prêts de cartes »),
sauf pour un tournoi déjà terminé : pas de contrôle rétroactif (D22, même
section).

## Partie 2 : conventions de l'outil

### Point de vue du joueur (Lot 7, P7)

- L'outil ne suit que **mes** résultats : mes VP, mon GW, mon siège, mon
  classement final. Ni TP, ni place à la table, ni score des adversaires.
- Un adversaire est un nom, ou une ligne sans joueur (« Joueur non nommé »),
  avec un siège facultatif et, le cas échéant, un de mes decks prêté. Depuis le
  Lot 8, sa ligne porte aussi le deck qu'il joue : clan principal, archétype, nom.
- Une partie accepte **de 2 à 6 joueurs** (`MAX_TABLE_SIZE`), borne de saisie et
  non règle VEKN.

### GW certain (règle déduite, 2026-11-02)

Sans les VP des autres, le seul contrôle possible : un joueur qui a plus de la
moitié des VP que la table peut distribuer est seul en tête, donc a le GW dès
qu'il a aussi 2 VP (`certain_game_win`). La borne vaut *n*, et *n* − 0,5 quand
ses VP ne sont pas entières (une demi-VP suppose une fin au temps ou un retrait,
qui ôtent chacun au moins 0,5 VP au total).

| Joueurs | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- |
| GW certain à partir de | 2 VP | 2 VP | 2,5 VP | 2,5 VP | 3,5 VP |

Règle déduite du barème, qui ne l'écrit pas, vérifiée par énumération de toutes
les fins de partie (`backend/tests/test_vtes_rules_play.py`) ; jumelle
TypeScript dans `frontend/src/offline/vtes/playRules.ts`, table de cas commune
`backend/tests/fixtures/certain_game_win_cases.json`. Le serveur pose le GW
quand il est certain et refuse alors un `false` ; ailleurs, la déclaration fait
foi. Le GW est refusé sous 2 VP ou sans VP (`game_win_issues`), sauf en finale.

### GW en finale (Lot 20, 2026-12-30)

Le GW d'une finale note la victoire du tournoi. Elle va à qui a le plus de VP de la
finale et, à égalité, au mieux classé des préliminaires (3.7.5), donc parfois avec
moins de 2 VP. Le calcul des points de classement compte de même un « GW or final
round victory » (annexe A.2). L'outil ne connaît ni les VP des autres ni le rang
d'entrée en finale : il accepte la déclaration dès 0,5 VP (`FINAL_WIN_MINIMUM_VP`),
le vainqueur ne pouvant pas en avoir 0. Une finale changée en ronde retrouve le
seuil de 2 VP.

### Contrôles de tournoi

- Mono-deck : toutes mes participations pointent le même deck ; les lignes
  sans deck sont ignorées, un deck prêté à un adversaire ne compte pas
  (`mono_deck_issues`). Le contrôle regarde le deck, pas sa version.
- Deck de finale : en choix libre, un deck des préliminaires ; en meilleur
  deck, faute de TP, tous les decks à égalité de GW et de VP sont admis
  (`admissible_final_decks`). Une saisie incomplète (ronde sans deck ou sans VP)
  ne fait jamais refuser : le contrôle est plus permissif que le règlement,
  jamais plus strict.
- Classement final saisi (`ranking_issues`) : au plus le nombre de joueurs ;
  de 1 à 5 si j'ai joué la finale ; 1 si j'y ai le GW.
- Deck à carte prêtée (Lot 14b, D12, depuis l'étape B1) : refusé en
  championnat national, en Grand Prix et en championnat continental tant qu'un
  de ses prêts court pendant le tournoi (section « Prêts de cartes »).
- Deck qui joue un proxy (Lot 14b, D20, VEKN 4.5, depuis l'étape B2) : refusé
  aux mêmes trois niveaux, tant que le tournoi n'est pas terminé (D22) ; une
  carte empruntée qui tient la place d'un proxy pendant tout le tournoi compte
  comme réelle (section « Prêts de cartes »).
- Ces contrôles se rejouent à toute écriture qui peut les rompre.

### Proxies (Lot 4)

- L'autorisation de jouer des proxies est une propriété du **deck**
  (`proxy_allowed`), qui dépend du tournoi visé.
- Le nombre de proxies est porté par chaque ligne (`proxy_quantity`) ; une ligne
  consomme `quantity - proxy_quantity` exemplaires réels de la collection.
- Une ligne entièrement en proxy ne demande rien à la collection. Un deck
  intégralement joué en proxy peut donc être légal sans posséder une carte ;
  depuis le Lot 17, il reste en préparation tant qu'il joue un proxy (section
  suivante).
- Depuis le Lot 14b (D19), une carte empruntée peut tenir dans un deck la place
  d'un proxy : `proxy_quantity` baisse tant qu'elle y est, et la ligne ne prend
  à la collection que ses réels possédés, `quantity - proxy_quantity` moins les
  empruntés (section « Prêts de cartes »).

### Statut d'un deck (Lot 2, automatique depuis le Lot 17)

Deux codes, inchangés depuis le Lot 2 : `active` s'affiche « Complet »
(« Complets » pour l'onglet), `draft` « En préparation » (même mot pour
l'onglet). Les codes, les `data-testid` et la valeur `filtre=actifs|brouillons`
de l'adresse ne changent pas.

Depuis le Lot 17 (P11, décidé le 2026-12-10), le statut ne se saisit plus, il se
déduit du deck :

- **Complet** (`active`) : le deck est légal (les cinq règles de la partie 1, au
  jour UTC du serveur, proxies comptés dans les effectifs) et aucune de ses
  lignes ne porte de proxy ;
- **En préparation** (`draft`) : tout autre deck. Un deck vide est illégal, donc
  en préparation.

L'autorisation de proxy du deck (`proxy_allowed`) n'entre pas dans la règle :
seules les lignes comptent (elle a sa propre règle de retrait, plus bas). Une
carte empruntée qui tient la place d'un proxy (Lot 14b, D19) compte comme
réelle : un deck légal dont elle remplace le dernier proxy est « Complet »
tant qu'elle y est. La
fonction est `deck_status`
(`backend/app/services/vtes_rules.py`), sans jumelle TypeScript.

Le serveur calcule le statut à chaque lecture d'un deck (liste, détail, réponse
d'une écriture, export du compte), jamais à l'écriture. Un bannissement ou une
entrée en légalité (`banned_on`, `legal_from`) change donc le statut le jour
dit, sans que rien ne soit écrit. Un deck archivé suit la même règle ; un deck
supprimé aussi, sur sa liste figée.

La légalité ne bloque aucune écriture : construire, modifier, archiver un deck
illégal est toujours permis, et rien n'est plus refusé pour illégalité, ni en
ligne ni par `/sync`. Le champ `status` des écritures de deck est accepté et sans
effet, pour que les opérations écrites avant la v2.3 se rejouent sans refus
([sync.md](sync.md), journal v2.3.0). Le bouton qui changeait le statut à la
main est retiré, et le message de refus « Un deck illégal ne devrait pas être
monté » avec lui.

« Mettre à jour depuis VDB » ne touche plus au statut : elle rapproche les
changements de la collection (lot Import VDB), et le statut découle de la liste
qui en sort. Une prise refusée au rejeu laisse un proxy : le deck est alors en
préparation, jusqu'à ce que « Prendre au stock » reprenne l'exemplaire.

### Autorisation de proxy et statut (Lot 17, P12)

Décidée par l'utilisateur le 2026-12-12. L'autorisation de proxy tombe quand une
écriture de cartes fait passer un deck de « En préparation » à « Complet ».
Précisément, après une écriture qui change la composition (ligne créée,
modifiée ou retirée), le serveur met `proxy_allowed` à faux, dans la même
transaction, si les trois conditions tiennent. Par une route de cartes, la
décision se prend à chaque appel ; par `/sync`, une fois par deck, sur le
résultat du lot (un deck rendu complet un instant par un retrait de proxy que
suit l'ajout d'un autre proxy garde son autorisation, [sync.md](sync.md)) :

- le deck autorisait les proxies ;
- il était « En préparation » avant l'écriture ;
- il est « Complet » après, c'est-à-dire légal le jour même et sans aucun proxy
  (`deck_status`, même date que la lecture).

Ce qui en découle :

- un deck illégal qui perd son dernier proxy garde son autorisation : on le
  construit encore ;
- un deck neuf monté avec des cartes réelles seulement la perd aussi, à
  l'écriture qui le rend complet, qu'il ait déjà joué des proxies ou non. Pour
  l'import d'une liste complète créé avec `proxy_allowed: true`, le deck est vide
  donc en préparation, et c'est la dernière ligne écrite qui la retire ;
- un deck déjà complet dont l'utilisateur a recoché la case la garde, même sur
  une écriture de cartes qui le laisse complet : seul le passage de « En
  préparation » à « Complet » la retire ;
- une `deck.update` qui retire `proxy_allowed` reste acceptée, comme avant
  (refusée seulement tant qu'une ligne joue un proxy). La file d'un appareil en
  v2.2 en envoie une en dernière opération : la règle serveur ayant déjà
  retiré l'autorisation, elle passe sans effet.

Lot 14b (D21, décidé par l'utilisateur le 2026-12-23, qui remplace la
proposition C22 du plan du lot) : une carte empruntée qui tient la place d'un
proxy compte comme **réelle** pour cette règle. Un deck rendu « Complet » par un
emprunt perd donc `proxy_allowed` comme n'importe quel deck complété : l'entrée
de l'emprunt dans le deck passe par la même décision qu'une écriture de ligne
(route de cartes ou `/sync`), et `proxy_allowed: false` reste refusé seulement
tant qu'une ligne joue un proxy, une carte empruntée n'y comptant pas. Le retour
de la carte, qui remet un proxy (retour, suppression de l'emprunt ou
modification qui la fait sortir du deck), **rend `proxy_allowed` d'office**,
sans jamais être refusé : un deck ne joue pas de proxy sans l'autoriser. Par
`/sync`, la veille juge le résultat du lot : l'entrée puis le retour d'un même
lot laissent le deck comme il était (« En préparation », autorisation gardée) ;
le retour puis l'entrée, sur un deck « Complet » grâce à l'emprunt, le laissent
« Complet » avec l'autorisation rendue par le retour, rien n'étant passé de « En
préparation » à « Complet » sur le lot.

Lot 14b (D23, décidé par l'utilisateur le 2026-12-23, après la clôture) : quand
une écriture de la composition fait sortir une carte empruntée d'une ligne qui
reste dans le deck, un proxy prend sa place, et l'autorisation revient avec
lui. Ce n'est pas une règle du serveur : le client écrit le proxy dans la ligne
et fait passer `proxy_allowed: true` juste devant, comme pour toute écriture de
ligne qui ajoute des proxies (section « Prêts de cartes »). Le deck repasse « En
préparation ». Une ligne retirée qui tenait des cartes empruntées ne rend pas
l'autorisation, aucun proxy n'entrant (réponse de l'utilisateur à Q7, le
2026-12-23).

Le client n'envoie plus de retrait de lui-même, la légalité n'étant calculée que
par le serveur. Hors ligne, la case reste cochée jusqu'à la synchronisation,
comme le statut (limite de P11). Le code est `_drop_proxy_on_completion`
(`backend/app/services/decks.py`) pour les routes de cartes, `settle_proxy_watch`
pour `/sync`, tous deux sur les écritures de `add_card`, `update_card` et
`remove_card`. Tests :
`backend/tests/test_lot17_proxy_drop.py`.

Hors ligne, l'appareil affiche le dernier statut rendu par le serveur, jusqu'au
rafraîchissement qui suit la synchronisation ; la marque « en attente » du deck
signale qu'il peut changer. Limite connue, acceptée le 2026-12-10 : après une
saisie hors ligne, le statut affiché peut être faux dans les deux sens jusqu'à
la synchronisation. Le statut n'a pas de jumelle côté client ; la jumelle de la
légalité (Lot 15, partie 1) ne sert qu'à l'accueil et n'écrit ni ne déduit
aucun statut.

Un deck en préparation réserve ses exemplaires réels comme un deck complet (P10
du Lot 17) : c'est en préparation qu'on rassemble les cartes, et deux decks ne
comptent jamais sur le même exemplaire.

Tests : `backend/tests/test_vtes_rules_deck_status.py` (la fonction),
`backend/tests/test_deck_legality_audit.py` (en ligne, jours de bannissement et
de légalité), `backend/tests/test_lot17_refresh_status_sync.py` et
`backend/tests/test_sync_vtes_rules.py` (par la file, formes anciennes
comprises).

### Légalité d'une carte seule (lot Chercher, A5)

Deux booléens qui ne s'excluent pas, bannie et pas encore légale
(`card_legality`) : *Playing for Keeps*, bannie le 1995-11-01 et légale à partir
du 1996-01-14, est les deux entre ces dates. Jumelle TypeScript sur
`card_legality_cases.json`.

### Secte d'une carte de crypte (lot Chercher, P13)

krcg ne la publie pas ; elle est dérivée du texte à l'import (`crypt_sect`) :
premier mot du texte, ou second après « Advanced, », s'il nomme Camarilla,
Sabbat, Laibon, Independent ou Anarch ; un *imbued* est « Imbued ». Un premier
mot inconnu est signalé, jamais deviné. Un *advanced* fusionné qui change de
secte garde celle de sa face.

### Exigence d'une carte de bibliothèque (lot Chercher, P15)

Secte et titre demandés au vampire qui joue la carte, lus dans la colonne
`Requirement` de `vteslibmeta.csv` (vtescsv) (`library_requirement`) :

- un titre implique sa secte (un Prince est Camarilla) ; « bishop » est un titre
  du Sabbat, contre VDB qui le range dans la Camarilla ;
- une exclusion (« non-anarch ») exige toute autre secte de vampire ;
- Black Hand et Seraph restent des valeurs brutes, sans impliquer le Sabbat, comme
  les valeurs non filtrables (`non-sterile`, `capacity 7 or …`).

Écart volontaire à VDB : dans Chercher, les modes ET et SEULEMENT des disciplines
de bibliothèque suivent le sens de krcg (P1 de `docs/lots/07b-chercher/plan.md`).

### Version jouée d'un deck (Lot 8, P1 à P3)

- Une partie pointe la liste jouée, figée par le serveur quand il applique
  l'écriture de la partie.
- Deux listes ne diffèrent que par carte × quantité totale : langue, extension et
  proxies ne coupent pas de version. Liste identique à la dernière version : elle
  est reprise ; différente : la version suivante est numérotée (v1, v2…).
- La liste d'une version ne change jamais. Son numéro peut avancer d'un, au cas D
  ci-dessous.
- Une partie créée avec la liste jouée (`played_decklist`, Lot 20, P11) prend sa
  version d'après cette liste, `N` étant la dernière version :

  | Cas | Effet |
  | --- | --- |
  | A. liste jouée identique à la liste actuelle du deck | gel ordinaire, comme ci-dessus |
  | B. identique à une version existante | la plus récente de ces versions |
  | C. nouvelle, liste actuelle pas encore figée | version `N + 1` (v1 sans aucune version) ; la liste actuelle prendra la suivante quand elle sera jouée |
  | D. nouvelle, liste actuelle déjà figée par `N` | elle prend le numéro `N`, la version actuelle passe à `N + 1` et ses parties la gardent |
- Dans un tournoi, une version par deck : celle de la première partie figée
  qui le joue vaut pour toutes les autres, finale comprise, même si une partie
  suivante apporte une autre liste jouée (Lot 20, P12). « Figer sur la liste
  actuelle » sur une partie de tournoi refige toutes celles qui jouent ce deck.
  Une amicale se fige partie par partie.

### Archétype (Lot 8, P5)

Liste fermée de six, pour mes decks comme pour ceux des adversaires, un seul
choix, facultatif : Bleed, Vote, Wall, Toolbox, Rush, Combo (codes `bleed`,
`vote`, `wall`, `toolbox`, `rush`, `combo`). Aucun référentiel VEKN n'en publie.
Le clan principal d'un deck adverse se saisit dans les clans du catalogue ; celui
de mes decks se déduit de la crypte de la version jouée (le clan qui y compte le
plus d'exemplaires).

### Positions à la table (Lot 8, P7, P8)

Le jeu tourne dans l'ordre des sièges. Pour le siège *n* : proie *n* + 1 (le
dernier a le premier pour proie), prédateur *n* − 1, grande proie *n* + 2, grand
prédateur *n* − 2. Ce sont les positions **de départ**, les évictions ne sont pas
saisies.

- À deux joueurs, l'adversaire est proie et prédateur.
- À quatre, le siège d'en face est grande proie et grand prédateur.
- À six, le siège d'en face n'a aucune position.
- À trois ou moins, pas de grande position.

Une partie sans mon siège sort de l'axe et se compte ; un siège sans ligne saisie
est « inconnu ». Calcul côté client seulement
(`frontend/src/features/analysis/analysisModel.ts`, `seatPositions`). Le bilan
n'affiche jamais de pourcentage.

### Langues (décision du 2026-11-28)

- Stock compté séparément par langue ; toute entrée de collection porte un code
  de langue, jamais vide. L'identité d'une carte est indépendante de la langue.
- Langues en usage : français, anglais, espagnol, allemand, portugais brésilien,
  latin, plus « autre » (`XX`). La base n'en sème que quatre (`EN`, `FR`, `ES`,
  `XX`, révision initiale) ; les trois autres restent à ajouter.
- Liste ouverte : `language` est une table, pas un enum. Une langue s'ajoute par
  `POST /langues` (rôle `admin`, la table étant partagée entre comptes), sans
  migration ; l'UI la propose dès que le miroir a relu `GET /langues`
  (`frontend/src/features/stock/useLanguageOptions.ts`). Un code fait au plus
  8 caractères.
- Une langue inconnue saisie hors ligne retombe sur `XX` côté client ; le serveur
  répond `not_found` pour une langue absente de la table.

### Import d'un deck VDB (Lot 9, lot Import VDB)

Un vampire réimprimé écrit sans groupe prend la version que le reste de la
crypte rend légale, à défaut la version d'origine, comme VDB ; le rapport
d'import le dit. Jumelle TypeScript de la règle des groupes adjacents
(`cryptGroupsLegal`).

Le deck importé naît avec l'autorisation de proxy ; son statut suit la règle de
la section « Statut d'un deck » (en préparation tant qu'il joue un proxy ou que
sa liste est illégale). Jusqu'à la v2.0.1, toutes ses lignes étaient en proxy, dans la langue choisie (anglais par
défaut) et sous la dernière extension de la carte.

Depuis le lot Import VDB (v2.2), l'import ne met plus tout en proxy. Un
formulaire montre, carte par carte, les exemplaires libres de la collection,
rangement par rangement, et l'import prend ceux qu'on y choisit. Rien n'est
choisi par défaut : chaque impression a un compteur à zéro, et un raccourci
prend tout ce qui est libre dans « Non rangé ». Un exemplaire choisi dans un
autre rangement est d'abord transféré vers « Non rangé », où tout deck puise
(le choix de l'inventaire d'un deck viendra au Lot 15b, V18). Les proxies restants gardent la langue choisie et la dernière
extension : une carte servie sous deux impressions donne deux lignes, plus celle
des proxies s'il en reste. Si tout est servi par la collection, l'import retire
l'autorisation de proxy. La mise à jour depuis VDB sert de la même façon ce qui
entre dans le deck ; les baisses et les retraits ne changent pas. L'ordre des
écritures, qui garantit qu'un refus au rejeu ne fait perdre aucune carte au
deck, est décrit dans [sync.md](sync.md), section « Lot Import VDB ». Ni
l'import ni la mise à jour n'écrivent le statut : il découle de la liste qui en
sort (section « Statut d'un deck »).

### Changer l'impression d'une ligne (Lot 18, D2 à D7)

Dans un deck, une part d'une ligne passe sous une autre impression (langue ×
extension) sans que la carte quitte le deck. Les proxies vont sous n'importe
quelle impression de la carte, dans n'importe quelle langue de la table
`language`. Les exemplaires possédés ne vont que sous une impression qui a assez
d'exemplaires libres dans la collection, tous rangements confondus : ce qui
manque dans « Non rangé » y est d'abord transféré, comme pour « Prendre au
stock ». Les possédés laissés par l'ancienne impression redeviennent libres dans
« Non rangé », comme toute carte retirée d'un deck. Si le deck joue déjà la
nouvelle impression, les deux lignes fusionnent, possédés et proxies comptés à
part ; une ligne vidée disparaît.

Ce n'est pas une règle VEKN et rien n'entre dans `vtes_rules.py` : la légalité
se compte par carte, impressions et langues confondues, et le nombre de proxies
du deck ne change pas, si bien que ni la légalité, ni le statut, ni
l'autorisation de proxy ne bougent. Le changement est tout ou rien : refusé, il
laisse la ligne d'origine telle qu'elle était ([sync.md](sync.md), « Lot 18 »).
La checklist d'assemblage ne montre pas l'impression.

### Prêts de cartes (Lot 14b, D2 à D23)

Conventions posées à l'étape A1 (C5 à C10 de `docs/lots/14b-prets/plan.md`),
appliquées par le service depuis l'étape B1 (`app.services.loans`), complétées
à l'étape A2 (C19 à C27, D19 et D20) et appliquées à l'étape B2, avec les
réponses de l'utilisateur du 2026-12-23 (D21, D22).

**Prélèvement.** Une carte prêtée depuis un rangement y est prélevée comme par
un deck : le libre d'une entrée est son possédé moins ce que prennent les decks
qui puisent dans le rangement et les exemplaires non rendus des lignes prêtées
depuis ce rangement. Une carte prêtée n'est donc plus libre et ne se prend pas
au stock (D13), et l'entrée ne descend pas sous ce qui est prêté. Une carte
prêtée depuis un deck reste dans le deck, comptée comme possédée et non comme
un proxy (D12) : la collection n'en voit rien, le statut du deck non plus. Par
deck et par impression, les exemplaires prêtés et non rendus ne dépassent pas
les exemplaires réels de la ligne. Une ligne de deck qui baisse sous ce nombre
passe le surplus sur une ligne du même prêt tirée du rangement d'où le deck
puise (« Non rangé »), les lignes de prêt les plus récentes d'abord (D14). Une
carte empruntée n'entre pas dans la collection (D5) ; elle apparaît dans « Mes
prêts » tant qu'elle n'est pas rendue, et ne sert un deck que si sa ligne
d'emprunt le nomme (D19, plus bas). En v2.5.0, une carte empruntée sans deck
n'était proposée à aucun deck (D13). **v2.5.1, en production depuis le 2026-12-29 (D24, qui amende
D13)** : elle reste hors des libres (elle ne se prête pas, ne compte pas dans
« Non rangé » et ne prélève rien), mais elle est proposée pour un deck, après
les libres (section « Une carte empruntée entre dans un deck en un geste »).

**Un deck à carte prêtée en championnat (D12).** Un deck dont une ligne prêtée
court pendant un tournoi ne s'y joue pas en championnat national, en Grand Prix
ni en championnat continental (`LENT_DECK_FORBIDDEN_TIERS`, les niveaux du
multi-deck, constante à part). Sans sa carte, le deck ne se jouerait qu'avec un
proxy, que ces niveaux n'admettent pas : c'est une convention de l'outil, voisine
de la règle VEKN sur les proxies, pas une règle du règlement. Dans le temps :

- le tournoi couvre ses dates calendaires, de `start_date` à `end_date`
  incluses, un seul jour sans `end_date` ;
- une ligne prêtée depuis le deck court du jour du prêt, inclus, au jour du
  retour qui la solde, exclu : une carte rendue un jour est revenue ce jour-là ;
- un retour partiel ne solde pas la ligne ;
- le deck est refusé si l'une de ses lignes court au moins un jour du tournoi.

**v2.5.1, en production depuis le 2026-12-29 (D25, C47 et C48 du plan de la v2.5.1).** Le refus dit
combien de cartes sont prêtées. Une ligne compte les exemplaires dehors au
moins un jour du tournoi : zéro si elle est prêtée après le dernier jour, sinon
sa quantité moins les retours faits au plus tard le premier jour où elle et le
tournoi se recouvrent, jamais sous zéro ; le deck compte la somme de ses lignes,
positive exactement quand l'une court pendant le tournoi. Un exemplaire rendu
puis reprêté pendant un même tournoi compte deux fois. Le message : « {deck} a
1 carte prêtée pendant le tournoi : il ne se joue pas en championnat national,
en Grand Prix ni en championnat continental tant qu'elle est prêtée (avec un
proxy à sa place, il ne serait pas admis). », et au pluriel « a N cartes
prêtées … tant qu'elles sont prêtées (avec des proxies à leur place, il ne
serait pas admis). ». Fonctions pures `lent_copies_during`,
`tournament_lent_count` et `lent_deck_issues` (sur des `LentCopies`), sections
« count » et « messages » de la table commune. Les motifs d'un même refus se
séparent par un saut de ligne, D12 avant D20, et l'écran met en gras « N cartes
prêtées » et « N cartes proxy ».

Seul le deck de ma ligne est contrôlé, comme pour le mono-deck. Le contrôle se
rejoue à toute écriture qui peut le rompre : partie de tournoi créée ou
modifiée, tournoi dont le niveau ou les dates changent, prêt depuis un deck
saisi ou allongé après une partie déjà enregistrée ; il ne se joue pas à un
retour, qui ne fait que raccourcir un prêt. Refus en 409, `conflict` par
`/sync`. Fonctions pures `loan_line_closed_on`, `loan_runs_during` et
`lent_deck_issues`, table de cas commune
`backend/tests/fixtures/lent_deck_cases.json`, jumelle TypeScript dans
`frontend/src/offline/vtes/loanRules.ts`. L'utilisateur a tranché le 2026-12-17
de juger sur la durée du tournoi plutôt que sur le jour de la partie (D15) et
d'ignorer un deck prêté à un adversaire (D16). Depuis l'étape B2 (C27), pour une
partie, D12 se juge avec D20, quand la paire (deck de ma ligne, tournoi) est
nouvelle : une correction de notes ou de VP qui garde le deck et le tournoi ne
la rejoue plus ; pour un tournoi et pour un prêt, rien ne change. D12 garde son
contrôle exact sur l'historique des retours, y compris pour un tournoi
terminé (D22 ne le touche pas).

**Une carte empruntée dans un deck (D19, servi à l'étape B2).** Une ligne d'emprunt peut
nommer un deck, jamais un rangement. La carte y tient la place de proxies de la
**même impression** : à l'entrée, `proxy_quantity` de la ligne du deck baisse
des exemplaires non rendus, et la ligne doit en avoir assez (409) ; le deck
n'est ni archivé ni supprimé (409). La ligne compte la carte parmi ses réels
sans la prendre à la collection : par deck et par impression, empruntés ≤
`quantity - proxy_quantity`, et ce que la ligne prélève ou peut prêter, ce sont
ses réels possédés, `quantity - proxy_quantity` moins les empruntés (une carte
empruntée ne se prête pas). Un retour, une suppression de l'emprunt ou une
modification qui la fait sortir remet autant de proxies, sans jamais être
refusé, même sur un deck archivé ; on rend la carte depuis « Mes prêts » ou
depuis sa ligne de deck, par le même `loan.return`. Une ligne de deck qui baisse
sous ses empruntés les laisse partir (l'emprunt court toujours, sur une ligne
sans deck, les emprunts les plus récents d'abord), avant de faire passer ses
prêtés sur « Non rangé » (D14) ; supprimer le deck les fait tous partir. Le
serveur ne remet pas de proxy : il applique la ligne écrite (C23).

**Le « − » d'une ligne qui tient des cartes empruntées (D23, 2026-12-23,
après la clôture, étape A3).** Dans la composition, une carte empruntée qui
quitte une ligne gardée dans le deck y laisse un proxy. Le « − » garde les
proxies et baisse les réels, les possédés d'abord, qui reviennent au stock : la
carte empruntée ne sort que si la ligne n'a plus de possédé. Le client ajoute
alors à son écriture un exemplaire et un proxy par carte empruntée qui sort :
un « − » sur (2, 0) toute empruntée écrit (2, 1), et la ligne garde son nombre
(Q5, confirmé par l'utilisateur). Le « − » à 1 suit la même règle (Q6, « échange
d'abord ») : une ligne (1, 0) empruntée passe à (1, 1), et seul le « − » suivant,
sur une ligne qui ne tient plus de carte empruntée, la retire. L'autorisation part devant, dans la même
transaction (`deck.update` `proxy_allowed: true`). Même règle pour le « − » et
le retrait de la part « possédés ». La carte sort sans proxy, comme avant (C23),
quand la ligne est retirée par son bouton (« Retirer … du deck »), à un changement
d'impression (les exemplaires de l'autre impression prennent la place), à la
suppression du deck, à l'import et à la mise à jour depuis VDB (la ligne a le
nombre de la liste), et pour toute écriture par l'API ou `/sync`, que le serveur
applique telle quelle. Après l'échange, le deck joue un proxy : « En
préparation », et refusé en championnat pour une nouvelle paire (D20), sauf
tournoi terminé (D22). Table de cas commune
`backend/tests/fixtures/borrowed_swap_cases.json`.

Pour l'autorisation de proxy, la carte empruntée compte comme réelle (D21) :
voir « Autorisation de proxy et statut ».

**Une carte empruntée entre dans un deck en un geste (D24, v2.5.1, en
préparation, C37 à C46 du plan de la v2.5.1).** Le picker, le `+` d'un tableau,
« Prendre au stock », l'import et la mise à jour depuis VDB proposent les
exemplaires empruntés qui ne servent aucun deck, après les libres de la
collection et jamais choisis d'avance. Le geste écrit une ligne en proxy de
l'impression de la carte empruntée, puis l'emprunt affecté au deck à la place
de ce proxy (C19), dans une même transaction de la file et dans cet ordre,
l'emprunt en dernier. Une ligne d'emprunt servie en partie est coupée, la part
qui reste sans deck gardant les retours. Un deck qui n'autorisait pas les
proxies les autorise le temps du geste, et les ferme ensuite si rien ne reste
en proxy (proposition, question Q8 du lot). Le `+` ne prend jamais une carte
empruntée d'office (proposition, Q9). Pour D21, D20 et D23, la carte se
comporte comme toute carte empruntée d'un deck. Limite : D20 date la carte par
le jour du prêt, pas par celui où elle entre dans le deck.

**Proxies en championnat (D20, VEKN 4.5, servi à l'étape B2).** Un deck qui joue un proxy
ne se joue pas en championnat national, en Grand Prix ni en championnat
continental (`PROXY_FORBIDDEN_TIERS`). Le nombre de proxies se lit par ligne :
ses proxies d'aujourd'hui, plus les empruntés qu'elle tient encore, moins ceux
qui sont dans le deck **du premier au dernier jour** du tournoi, empruntés au
plus tard le premier jour et pas rendus au plus tard le dernier (comme D15 :
le deck s'inscrit pour tout l'événement) ; jamais sous zéro. Seul le deck de
ma ligne est contrôlé (D16), et seulement quand la paire (deck de ma ligne,
tournoi) est nouvelle : partie de tournoi créée, partie qui entre dans un
tournoi, en change ou change le deck de ma ligne, tournoi dont le niveau entre
dans les trois championnats. Ni une correction qui garde la paire (notes, VP,
table avec le même deck), ni un tournoi dont seules les dates changent, ni une
écriture de prêt ou de deck ne rejugent rien. La règle lit l'état courant des
lignes du deck. **Pas de contrôle rétroactif (D22, décidé le 2026-12-23, qui
précise C26)** : l'état actuel d'un deck ne dit rien de ce qu'il était le jour
du tournoi, donc une partie d'un tournoi déjà terminé ne contrôle pas D20, ni à
la création, ni à la modification, ni au changement de niveau du tournoi. Un
tournoi est terminé quand son dernier jour (`end_date`, à défaut `start_date`)
est strictement avant le jour UTC du serveur, ou hors ligne avant le jour local
de l'appareil ; le jour même du dernier jour, il est encore contrôlé. Pour un tournoi en cours ou à venir, une partie saisie avec
un deck qui a gagné des proxies depuis reste refusée. Refus en 409, `conflict`
par `/sync`. Fonctions pures `borrowed_outstanding`, `borrowed_throughout`,
`tournament_proxy_count` et `proxy_deck_issues`, table de cas commune
`backend/tests/fixtures/proxy_deck_cases.json`, jumelle TypeScript dans
`frontend/src/offline/vtes/proxyRules.ts` depuis l'étape C2. **v2.5.1, en
préparation (D25, C48).** Le message dit « {deck} joue 1 carte proxy pendant le
tournoi », ou « joue N cartes proxy », au lieu de « joue N proxy(s) » ; la suite
ne change pas. Un tournoi qui entre dans les trois championnats dit D12 et D20
dans un même refus (C51). Hors ligne, la
jumelle ne juge pas un deck que l'appareil ne connaît plus (supprimé) : le
serveur le juge au rejeu.

**Dans l'interface (Lot 14b, étapes D1 et D2).** « Mes prêts » est un rangement fictif
de la Collection, `#/collection?rangement=prets` (valeur interne `loans`), qui montre
des prêts et non des lignes de stock, avec l'icône `ArrowsLeftRight` : les prêts en
cours, sortants puis emprunts, triés par défaut sur l'échéance (en retard d'abord,
puis la plus proche, ceux sans date à la fin). Un prêt dont toutes les lignes sont
rendues quitte « Mes prêts » pour le « Journal des prêts » (`&vue=journal`), une
ligne par ligne de prêt, le plus récemment clos d'abord ; le journal ne rouvre pas un
prêt mais peut le supprimer. Un menu « Trier par » commun aux deux vues garde son
choix dans l'adresse (`&tri=<clé>`) ; un prêt se trie sur sa première ligne. On y ouvre
la saisie d'un prêt ou d'un emprunt, le retour (partiel ou complet, au jour même par
défaut), la modification (dont la correction d'un retour) et la suppression,
confirmée. La fiche d'une carte de la Collection ouvre la même saisie, préremplie :
« Emprunter » toujours, « Prêter » s'il y a des libres (D17). L'accueil porte « Prêter
une carte » sans prêt en cours, « Suivre mes prêts » sinon (D18). Une ligne de deck
dont des exemplaires sont prêtés porte `HandArrowUp` et leur nombre, et le deck porte
« avec au moins une carte prêtée » à côté de son statut ; une ligne qui tient des
cartes empruntées porte l'icône « empruntée », son nombre et un panneau « Rendre », et
le deck « avec au moins une carte empruntée » (D19). La saisie d'un emprunt propose
« Pour un deck » : les decks dont la ligne a des proxies de l'impression, ceux dont les
proxies sont d'une autre impression (changée d'abord), ceux qui n'ont pas la carte et
autorisent les proxies (ajoutée en proxy d'abord), jamais un deck archivé. Une ligne
baissée ou retirée sous ses cartes empruntées est signalée, sans refus : sous la
ligne quand elle reste, la carte sortie étant remplacée par un proxy (D23, à
l'étape D3), en tête de la composition quand la ligne est retirée par son
bouton (C23).
L'accueil signale les prêts en retard (date prévue strictement passée à la date de
l'appareil, cartes encore dehors) ; le Carnet ajoute directement une personne ou un
lieu, et refuse la suppression d'une personne qui a des prêts en disant où les
supprimer. Le picker et le `+` des tableaux, « Prendre au stock », l'import VDB et la
checklist lisent le libre de la projection : une carte prêtée n'y est plus libre, une
carte empruntée n'y est jamais. En v2.5.1, en production depuis le 2026-12-29 (D24), les quatre premiers
proposent en plus, à part, les cartes empruntées sans deck, avec l'icône
d'« Emprunter » et « Empruntée à {personne} ».

### Checklist d'assemblage (Lot 17, P1 à P6)

La page des manques et ses deux exports, posés à l'étape A2, ont été retirés le
2026-12-10, avant toute mise en service : la checklist d'un deck en garde la
lecture des exemplaires libres et le statut POD. Ce qui manque à un deck se lit
sur ses cases vides, et la mention « POD » dit ce qui se commande.

La checklist se calcule dans le front, en fonctions pures sur la projection hors
ligne (instantané du serveur plus file en attente) et sur le miroir du
catalogue, sans route ni champ de contrat (`features/decks/checklist/`). Elle
s'ouvre sans réseau, et une saisie encore en file y compte.

Chaque ligne d'une carte porte une case par exemplaire du deck, en trois parts,
dans cet ordre :

- les exemplaires réels de la carte dans le deck (`quantity - proxy_quantity`) :
  cases grisées, déjà dans le deck ;
- les proxies qu'un exemplaire libre de la collection pourrait remplacer : cases
  d'une couleur à part ;
- les autres proxies, à se procurer : cases vides.

Les libres se comptent par carte, impressions et langues confondues, comme
« Prendre au stock » (`freeCover`) : dans chaque rangement, les possédés moins
les exemplaires réels que tous les decks vivants y jouent (archivés compris) et
les exemplaires non rendus qu'on en a prêtés (Lot 14b, D13), entrée par entrée, jamais sous zéro, puis additionnés et plafonnés au nombre de
proxies de la carte dans ce deck. Le calcul ne regarde qu'un deck à la fois : un
même libre peut être annoncé dans la checklist de deux decks. Un deck archivé
n'a pas de part « libre ». L'invite « Prendre au stock » n'est pas dans la
checklist : l'action est sur la page du deck.

Une légende en bas de page explique les trois sortes de cases et « POD ».

Le bouton « Checklist d'assemblage » de la page du deck n'apparaît que sur un
deck qui joue au moins un proxy et n'est pas archivé (Lot 17, P12 ; Lot 18,
D17). L'adresse de la checklist reste ouverte dans les deux cas.

### Impression à la demande, POD (Lot 17, P4)

Une carte est disponible en POD si une de ses impressions est rangée sous
l'extension d'abréviation `POD` (« Print on Demand » chez krcg). L'extension se
reconnaît à son abréviation, jamais à son identifiant, qui dépend de la base
(2 dans la base de développement, qui compte 1 059 cartes en POD sur 4 212 le
2026-12-10). Le miroir hors ligne porte ce qu'il faut : les impressions de chaque
carte (`cardSetIds` du magasin `cards`, lu par `GET /cartes`) et l'abréviation de
chaque extension (magasin `cardSets`, lu par `GET /extensions`).

La checklist écrit « POD » à droite de la ligne d'une carte disponible en POD,
et rien sinon. Sans extension `POD` dans le miroir des extensions, ou pour une
carte absente du miroir, le statut est inconnu et la ligne ne porte aucune
mention, comme une carte qui n'est pas en POD. Le statut ne vaut que pour le
dernier import du catalogue. Chaque groupe et chaque version avancée d'un
vampire est une carte distincte du catalogue, avec son propre statut.

### Ordre des types de bibliothèque (2026-11-23)

Toutes les decklists (tableaux, exports, compte-rendu) suivent l'ordre de VDB,
recopié de `smeea/vdb` dans `frontend/src/assets/data/cardtypeSortedFull.json` et
lu par `frontend/src/features/decks/libraryTypeOrder.ts`. Une combinaison prend le
libellé de VDB qui a ses types (`Combat/Reaction`) ; un libellé que VDB ne range
pas (`Reflex`) vient après Event. Le workflow `.github/workflows/vdb-cardtype-order.yml`
compare la copie au fichier de VDB le 1er de chaque mois.
