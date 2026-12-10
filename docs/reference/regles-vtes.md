# Règles VtES du produit

> Statut : référence, état en v2.2.0, plus les conventions du Lot 17 (v2.3) posées à l'étape A1 le 2026-12-10 ; à tenir à jour quand une règle change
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

La légalité d'un deck n'a pas de jumelle TypeScript : le client lit le verdict
du serveur (`GET /decks/{id}/legalite`), et c'est encore le serveur qui la
tranche après une mise à jour depuis VDB (partie 2, décision du 2026-12-10).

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
toute table.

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
foi. Le GW est refusé sous 2 VP ou sans VP (`game_win_issues`).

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
- Ces contrôles se rejouent à toute écriture qui peut les rompre.

### Proxies (Lot 4)

- L'autorisation de jouer des proxies est une propriété du **deck**
  (`proxy_allowed`), qui dépend du tournoi visé.
- Le nombre de proxies est porté par chaque ligne (`proxy_quantity`) ; une ligne
  consomme `quantity - proxy_quantity` exemplaires réels de la collection.
- Une ligne entièrement en proxy ne demande rien à la collection. Un deck
  intégralement joué en proxy est donc légal et peut être monté sans posséder
  une carte : conséquence assumée.

### Statut d'un deck (Lot 2, libellés du Lot 17)

Deux codes, inchangés depuis le Lot 2. Depuis le Lot 17 (P7), `active` s'affiche
« Monté » (« Montés » pour l'onglet) et `draft` « En préparation » (même mot
pour l'onglet). Les codes, le contrat, les `data-testid` et la valeur
`filtre=actifs|brouillons` de l'adresse ne changent pas. Un deck monté est prêt à
jouer en physique, donc en tournoi.

La légalité ne bloque jamais la construction : elle ne gate que le passage à
`active`, en 409 en ligne et en refus `conflict` par `/sync`, avec le message
« Un deck illégal ne devrait pas être monté : » suivi des motifs. Le Lot 17 garde
cette règle (P8). Le serveur ne revérifie pas la légalité d'un deck déjà monté :
une écriture de ligne ou un bannissement peut le rendre illégal, et l'UI
l'affiche (P8 gardé tel quel, tranché le 2026-12-10). Une mise à jour depuis
VDB, elle, repasse le deck en préparation et le serveur rejuge la légalité au
passage final (section suivante).

Un deck en préparation réserve ses exemplaires réels comme un deck monté (P10 du
Lot 17) : c'est en préparation qu'on rassemble les cartes, et deux decks ne
comptent jamais sur le même exemplaire.

### Statut après une mise à jour depuis VDB (Lot 17, P9)

Jusqu'à la v2.2, « Mettre à jour depuis VDB » repassait en préparation tout deck
dont la liste changeait, et il y restait. Depuis le Lot 17 (tranché le
2026-12-10), un deck monté repasse toujours en préparation en tête de
transaction, puis, si l'import est complet, la transaction finit par un passage
en `active` que le serveur tranche.

L'import est complet quand aucune carte n'a plus de proxies après la mise à jour
qu'avant, impressions et langues confondues : tout ce qui entre est servi par la
collection, transferts compris. La comparaison se fait carte par carte et non
sur le total du deck, puisque les proxies d'une carte retirée ne remplacent pas
ceux d'une carte qui entre, qu'il faudrait fabriquer. Une mise à jour qui ne
fait que baisser ou retirer des cartes est complète.

Le client ne calcule pas la légalité. Le serveur accepte le passage en `active`
si la liste qui sort de la mise à jour est légale (P8). Sinon il le refuse en
`conflict`, avec les motifs : le refus reste visible dans l'écran
Synchronisation, le reste de la transaction est appliqué et le deck reste en
préparation. L'utilisateur accepte ce refus visible.

Si l'import n'est pas complet, il n'y a pas de passage final : le deck reste en
préparation, comme avant. Une mise à jour sans changement n'écrit rien. Un deck
en préparation avant la mise à jour n'est jamais monté par elle. Un deck qui
jouait déjà des proxies est monté de nouveau si la mise à jour n'en ajoute pas.

Une prise refusée au rejeu laisse un proxy là où le formulaire prévoyait un
exemplaire réel. La liste, carte par quantité, ne change pas : elle reste
légale, le passage final passe et le deck est monté avec ce proxy. La liste des
manques le compte, et « Prendre au stock » peut le reprendre.

L'ordre des opérations est dans [sync.md](sync.md), section « Lot Import VDB ».
Table de cas de ce que le client range :
`frontend/tests/fixtures/deck-refresh-status-cases.json`. Tests `/sync` :
`backend/tests/test_lot17_refresh_status_sync.py`.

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
- Dans un tournoi, une version par deck : celle de la première partie figée
  qui le joue vaut pour toutes les autres, finale comprise. « Figer sur la liste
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

Le deck importé naît en préparation (`draft`), avec l'autorisation de proxy. Jusqu'à la
v2.0.1, toutes ses lignes étaient en proxy, dans la langue choisie (anglais par
défaut) et sous la dernière extension de la carte.

Depuis le lot Import VDB (v2.2), l'import ne met plus tout en proxy. Un
formulaire montre, carte par carte, les exemplaires libres de la collection,
rangement par rangement, et l'import prend ceux qu'on y choisit. Rien n'est
choisi par défaut : chaque impression a un compteur à zéro, et un raccourci
prend tout ce qui est libre dans « Non rangé ». Un exemplaire choisi dans un
autre rangement est d'abord transféré vers « Non rangé », où tout deck puise
jusqu'au Lot 15. Les proxies restants gardent la langue choisie et la dernière
extension : une carte servie sous deux impressions donne deux lignes, plus celle
des proxies s'il en reste. Si tout est servi par la collection, l'import retire
l'autorisation de proxy. La mise à jour depuis VDB sert de la même façon ce qui
entre dans le deck ; les baisses et les retraits ne changent pas. L'ordre des
écritures, qui garantit qu'un refus au rejeu ne fait perdre aucune carte au
deck, est décrit dans [sync.md](sync.md), section « Lot Import VDB ». Le statut
du deck après une mise à jour suit la section « Statut après une mise à jour
depuis VDB » ci-dessus.

### Manques (Lot 17, P1 à P5)

La liste des manques se calcule dans le front, en fonction pure sur la projection
hors ligne (instantané du serveur plus file en attente) et sur le miroir du
catalogue, sans route ni champ de contrat. Elle s'ouvre et s'exporte sans réseau,
et une saisie encore en file y compte. Table de cas :
`frontend/tests/fixtures/missing-cards-cases.json`.

On raisonne par carte, impressions et langues confondues, comme « Prendre au
stock » :

- decks retenus : non archivés, montés ou en préparation, avec au moins une ligne
  en proxy ; l'utilisateur peut en décocher. La vue d'un deck (« Ce qui manque »)
  fait le même calcul avec ce seul deck, et n'existe pas pour un deck archivé ;
- besoin d'une carte : la somme des proxies de ses lignes dans les decks retenus ;
- libres d'une carte : dans chaque rangement, les possédés moins les exemplaires
  réels que les decks y jouent, entrée par entrée, jamais sous zéro. Tous les
  decks vivants réservent leurs réels, archivés, décochés et sans proxy compris :
  la comptabilité du stock ne change pas ;
- couvert : le plus petit du besoin et des libres. Un libre ne sert qu'une fois,
  même si plusieurs decks jouent la carte. Le reste est à commander.

La page a deux parties. « À prendre dans la collection » donne le couvert et le
rangement où le prendre : « Non rangé » d'abord, où tout deck puise jusqu'au
Lot 15, puis les autres rangements par genre et par nom ; seul ce qui est pris
est cité. « À commander » donne le reste, en trois groupes : disponible en POD,
pas en POD (avec les extensions où la carte existe, par date de sortie, les
extensions sans date à la fin, l'extension tampon exclue) et statut POD inconnu
(section suivante). Dans chaque partie, la crypte vient avant la bibliothèque,
puis l'ordre du libellé (« Theo Bell (G2) » pour un vampire).

Répartition entre decks, pour l'affichage par deck (tranché le 2026-12-10) : le
couvert d'une carte va d'abord aux decks montés, puis aux decks en préparation,
chacun par nom. Un deck
monté est celui qu'on joue, c'est lui qu'on sert en premier. Les totaux ne
dépendent pas de cette répartition. La vue d'un seul deck, elle, lui donne tous
les libres : elle peut annoncer « à prendre » ce que la vue de tous les decks
donne à un deck monté.

Deux exports (P5), au même format, une ligne « 3x Nom » par carte, nom anglais du
catalogue, avec le groupe pour un vampire (« Dusk Warden (G2) », tranché le
2026-12-10) : la liste de
recherche, avec toutes les cartes à commander, POD d'abord ; et les cartes
disponibles en POD seules. Les cartes à prendre dans la collection n'entrent dans
aucun des deux. Chacun se copie ou se télécharge en `.txt`.

### Impression à la demande, POD (Lot 17, P4)

Une carte est disponible en POD si une de ses impressions est rangée sous
l'extension d'abréviation `POD` (« Print on Demand » chez krcg). L'extension se
reconnaît à son abréviation, jamais à son identifiant, qui dépend de la base
(2 dans la base de développement, qui compte 1 059 cartes en POD sur 4 212 le
2026-12-10). Le miroir hors ligne porte ce qu'il faut : les impressions de chaque
carte (`cardSetIds` du magasin `cards`, lu par `GET /cartes`) et l'abréviation de
chaque extension (magasin `cardSets`, lu par `GET /extensions`). Sans extension
`POD` dans le miroir des extensions, ou pour une carte absente du miroir, le
statut est inconnu, jamais « pas en POD ».

Le statut ne vaut que pour le dernier import du catalogue : la page rappelle de
vérifier la carte sur DriveThruCards au moment de commander. Chaque groupe et
chaque version avancée d'un vampire est une carte distincte du catalogue, avec
son propre statut.

### Ordre des types de bibliothèque (2026-11-23)

Toutes les decklists (tableaux, exports, compte-rendu) suivent l'ordre de VDB,
recopié de `smeea/vdb` dans `frontend/src/assets/data/cardtypeSortedFull.json` et
lu par `frontend/src/features/decks/libraryTypeOrder.ts`. Une combinaison prend le
libellé de VDB qui a ses types (`Combat/Reaction`) ; un libellé que VDB ne range
pas (`Reflex`) vient après Event. Le workflow `.github/workflows/vdb-cardtype-order.yml`
compare la copie au fichier de VDB le 1er de chaque mois.
