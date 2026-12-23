# Lot 14b : prêts de cartes (v2.5) : plan d'implémentation

> Statut : en préparation depuis le 2026-12-17 sur la branche `lot-14b-prets`, ouvert avant les Lots 15 et 15b sur décision de l'utilisateur ; D1 à D14 décidés le 2026-12-17 ; contrat, modèle et révision R22 posés à l'étape A1 (architecte-contrat) le même jour, C1 à C18 ; Q1 et Q2 tranchées le même jour (D15, D16) ; étape B1 (service des prêts) faite, commit `75d4d26` ; étape C1 (hors ligne) faite le 2026-12-20, commit `782fecf` ; étape D1 (interface) faite le 2026-12-21, commit `7ef644d` ; D17 à D20 décidés le même jour à sa relecture (emprunt pour un deck, contrôle des proxies en championnat, raccourcis), d'où une seconde passe A2, B2, C2, D2 avant E1 ; étape A2 (contrat, R22 reprise sur place, règle D20) faite le 2026-12-21, commit `c57b9fd`, C19 à C29, questions Q3 et Q4 tranchées le 2026-12-23 (D21, D22) ; étape B2 (service) faite le 2026-12-23, commit `1e7e7d6` ; étape C2 (hors ligne) faite le 2026-12-23, commit `c6cbdab` ; étape D2 (interface) faite le 2026-12-23, commit `f958aba` ; étape E1 (validation QA) faite le 2026-12-23 ; clôture préparée le 2026-12-23, recette sur le staging à jouer ([recette.md](recette.md)), pas en production
> Lot : 14b (v2.5), point 22 de la feuille de route de la v2 (ajouté le 2026-11-29, P2 du Lot 14)
> Voir aussi : [decisions.md](decisions.md), [recette.md](recette.md), [../../roadmap-v2.md](../../roadmap-v2.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/modele-donnees.md](../../reference/modele-donnees.md)

## Portée

Suivre ce qu'on prête et ce qu'on nous prête : à qui ou de qui, la date du
prêt, le détail, la date de retour effective et des notes. Les prêts vivent dans
la Collection, sous un rangement fictif, « Mes prêts » ; une carte prêtée sort
temporairement de la collection, une carte empruntée y entre jusqu'à son
retour, et peut tenir dans un deck la place d'un proxy (D19). Un deck qui a
prêté une de ses cartes le signale, et ne peut plus être joué en championnat
national, en Grand Prix ni en championnat continental tant que le prêt court ;
à ces trois niveaux, un deck qui joue un proxy est refusé (D20, VEKN 4.5). Le
lot remplace la piste « Prêt de cartes à un ami » de la réserve d'idées.

Le lot est la v2.5, avant les Lots 15 et 15b (v2.6) et le Lot 16, tous à livrer
avant la coupure vers la v3 (V21). Il touche toutes les couches : modèle et
migration, contrat, `/sync` et miroir hors ligne, Collection, decks et accueil,
au téléphone et au bureau.

## Ce que le code fait aujourd'hui

Une entrée de collection (`card_copy`) compte des exemplaires d'une impression
(carte × langue × extension) dans un rangement. Rien ne marque un exemplaire en
particulier : un deck ne déplace aucune carte, il **prélève** des exemplaires
réels dans le rangement d'où il puise (« Non rangé » pour tous les decks). Le
libre d'une entrée, c'est le possédé moins ce que les decks vivants y
prélèvent.

- Côté serveur, ce prélèvement est calculé par `allocated_real`
  (`backend/app/services/stock.py`), appelé par l'écriture d'une ligne de deck,
  par la baisse d'une entrée de collection, par « Prendre au stock », l'import
  VDB et le changement d'impression. Il ne compte que les decks.
- Côté hors ligne, la projection par ligne (`projectStockLines`,
  `frontend/src/offline/vtes/stockLines.ts`) répartit le possédé en zones :
  une par rangement (son libre) et une par deck (son prélèvement). Le Lot 14 a
  prévu le prêt : une `ComputedZoneSource` de plus et une variante de
  `ComputedZoneId`, sans toucher à la répartition.
- Le journal `/sync` (`sync_operation`) porte un CHECK sur les types
  d'opération : en ajouter recrée la table, comme R20 l'a fait au Lot 14.
- Le carnet (Lot 8, `player`) garde déjà des personnes par compte, avec
  création à la volée depuis la saisie d'une partie.
- L'accueil est encore celui de la v2.4 : la refonte du Lot 15 vient après ce
  lot.

## Décisions de l'utilisateur (2026-12-17)

Recopiées dans [decisions.md](decisions.md).

**D1. Version.** Le Lot 14b est la v2.5 ; les Lots 15 et 15b passent en v2.6.

**D2. Une carte prêtée sort temporairement de la collection.** Elle n'est plus
libre et n'apparaît plus dans son rangement, mais dans « Mes prêts », jusqu'à
son retour. Si elle est prêtée depuis un deck, la ligne du deck la garde et
porte une icône « prêtée ».

**D3. La personne vient du carnet** (Lot 8), avec création à la volée.

**D4. Une carte prêtée vient de n'importe où** : d'un rangement, y compris
« Non rangé », ou d'un deck. Prêtée depuis un deck, elle reste comptée dans le
deck (D2) ; c'est le deck qui ne l'a plus en main.

**D5. Une carte empruntée entre dans la collection**, dans le pseudo-rangement
« Mes prêts », jusqu'à son retour. Elle ne sert aucun deck (D13) : ce point
corrige une première rédaction de D5, qui lui faisait servir un deck avec une
icône « empruntée ».

**D6. Retour partiel possible.** On rend tout ou partie des cartes d'un prêt.
La date de retour vaut le jour même par défaut et se change à la saisie comme
à la modification.

**D7. Hors ligne.** Un prêt se saisit, se modifie, se rend et se supprime hors
ligne : types `/sync` nouveaux, journal recréé.

**D8. « Mes prêts » est un rangement fictif** de la Collection, à côté des
rangements et de la zone « Dans un deck » : il n'a pas d'`inventory_id`, il se
calcule à partir des prêts en cours.

**D9. Les retards se voient sur l'accueil.** Un prêt dont la date de retour
prévue (facultative) est passée porte un marqueur, et l'accueil le signale.

**D10. Les prêts entrent dans l'export du compte** (forme 5).

**D11. Un prêt peut se supprimer**, en cours ou rendu, en plus d'être rendu.

Puis, en réponse aux questions Q1 à Q3 de la première version de ce plan :

**D12. Une carte prêtée depuis un deck reste dans le deck pendant tout le
prêt** (Q1). Elle y reste comptée comme possédée, et non comme un proxy : la
carte déjà dans un deck a un cycle de vie à part pendant un prêt. Le deck porte
la mention « avec au moins une carte prêtée ». Tant qu'un de ses prêts court,
il ne peut pas être joué en championnat national, en Grand Prix ni en
championnat continental : la saisie le refuse, comme elle refuse déjà le
multi-deck à ces niveaux (VEKN 3.1.5). La règle se rapproche de VEKN 4.5, qui
n'y autorise pas les proxies : sans sa carte, le deck ne se joue qu'avec un
proxy.

**D13. Une carte en prêt ne se prend pas au stock** (Q2). Une carte prêtée
n'est plus libre ; une carte empruntée n'est jamais proposée à un deck, ni par
le picker et le `+` des tableaux, ni par « Prendre au stock », ni par l'import
VDB.

**D14. Une ligne de deck peut baisser sous le nombre de ses exemplaires
prêtés** (Q3). Ceux qui sortent du deck restent prêtés et prennent « Non
rangé », d'où le deck les prenait, pour source. Le deck perd la mention de D12
quand il n'a plus de carte prêtée.

Puis, en réponse aux questions Q1 et Q2 de l'étape A1 :

**D15. D12 se juge sur toute la durée du tournoi** (Q1, proposition C9
retenue). Un deck inscrit à un tournoi de plusieurs jours est refusé pour tout
le tournoi si un de ses prêts court un seul de ces jours.

**D16. D12 ne contrôle que le deck de ma ligne** (Q2, proposition C10
retenue). Un de mes decks joué par un adversaire n'est ni contrôlé ni annoté,
comme pour le mono-deck.

Puis, à la relecture de l'étape D1 (2026-12-21), recopiées dans
[decisions.md](decisions.md) :

**D17. On emprunte, ou on prête, une carte depuis sa fiche** dans la
Collection, sans passer par « Mes prêts ».

**D18. L'accueil porte un bouton « Suivre mes prêts »**, qui ouvre « Mes
prêts ».

**D19. Une carte empruntée peut appartenir temporairement à un deck**, ce qui
revient en partie sur D5 et D13. Clore l'emprunt depuis « Mes prêts » remplace
la carte par un proxy dans le deck ; on peut aussi la rendre depuis sa ligne
dans le deck. Une carte empruntée sans deck n'est toujours proposée à aucun
deck, et une carte prêtée n'est toujours pas libre.

**D20. La saisie refuse un deck qui joue un proxy en championnat national, en
Grand Prix ou en championnat continental** (VEKN 4.5, relu le 2026-12-21). Une
carte empruntée qui tient la place d'un proxy compte comme une vraie carte.
Jusqu'ici, la saisie d'une partie ne contrôlait pas les proxies.

## Décisions de conception (A1)

Prises par l'architecte à l'étape A1, le 2026-12-17, sur D1 à D14. Elles
reprennent l'esquisse de la première version de ce plan et tranchent les cinq
points qu'elle laissait « à préciser » : l'historique des retours (C4), D12
dans le temps (C9), D12 à rebours et au rejeu (C10), la vue de « Mes prêts »
(C17), les icônes et la mention du deck (C18). Q1 et Q2, plus bas, ont été
tranchées par l'utilisateur le même jour : C9 et C10 tiennent telles quelles
(D15, D16).

**C1. Un sens par prêt, fixé à la création.** `loan.direction` vaut `out` (je
prête) ou `in` (on me prête) et ne se modifie pas : passer de l'un à l'autre
changerait toutes les règles de prélèvement d'un coup. Chaque ligne recopie le
sens et le compte de son prêt, tenus par une clé étrangère composite
(`loan_id`, `user_id`, `direction`) vers une unicité de `loan` : la base refuse
une ligne d'emprunt sous un prêt sortant, et les CHECK de la ligne peuvent lire
le sens sans jointure.

**C2. Trois tables, toutes privées.** `loan` (le prêt : sens, personne, date,
date de retour prévue, notes), `loan_line` (une impression, sa quantité, sa
source) et `loan_return` (un retour d'une ligne : un jour, une quantité). Le
modèle passe de 33 à 36 tables. `loan` et `loan_line` portent `user_id` ;
`loan_return` le lit à travers sa ligne, comme `deck_version_card` à travers sa
version. La personne vient du carnet par la clé composite (`player_id`,
`user_id`), comme une participation (D3).

**C3. La source d'une ligne sortante, et elle seule.** Une ligne de prêt
sortant porte exactement l'une de `inventory_id` ou `deck_id`, chacune par clé
composite vers son compte ; une ligne d'emprunt n'en porte aucune
(`ck_loan_line_one_source`, `ck_loan_line_source_iff_out`). Dans le contrat,
`inventory` et `deck` sont deux désignations facultatives et exclusives ; les
deux omises sur un prêt sortant valent « Non rangé », comme partout où un
rangement est facultatif depuis le Lot 14, et le service l'écrit en clair. Une
même impression peut figurer sur plusieurs lignes d'un prêt, une par source.

**C4. Un historique des retours, une ligne par jour.** Plutôt qu'une quantité
rendue et la date du dernier retour, `loan_return` garde chaque retour (clé :
la ligne et le jour). Trois raisons. Un retour partiel suivi d'un autre garde
ses deux dates, chacune modifiable (D6) ; D12 se juge exactement à une date
passée, puisqu'on sait combien d'exemplaires restaient prêtés chaque jour ; un
retour se saisit comme un delta (`loan.return`, C11), qui devient une ligne
ajoutée ou augmentée, sans relire l'état. Le coût est une table de plus, sans
`user_id`, supprimée avec sa ligne. Deux retours du même jour sur une ligne
s'additionnent : le jour est ce qui compte pour D12, et l'interface n'en montre
pas plus.

**C5. Le prélèvement d'une carte prêtée depuis un rangement.** `allocated_real`
(`backend/app/services/stock.py`) devient « ce que prennent les decks qui
puisent dans le rangement, plus les exemplaires non rendus des lignes prêtées
depuis ce rangement ». Tout ce qui le lit en hérite sans autre changement :
écriture d'une ligne de deck, baisse d'une entrée de collection, « Prendre au
stock », import VDB, changement d'impression, transfert entre rangements.
L'invariant reste celui du Lot 14 : par entrée, prélèvement ≤ possédé. Une
carte prêtée n'est donc plus libre (D2), ne se prend pas au stock (D13), et
l'entrée ne descend pas sous ce qui est prêté.

**C6. Une carte prêtée depuis un deck reste comptée dans le deck.** Rien ne
change dans les comptes de la collection : les exemplaires restent prélevés par
le deck (D12), réels et non proxies, et le statut calculé du deck (Lot 17) ne
bouge pas. Un nouvel invariant, tenu par le service : par deck et par
impression, les exemplaires non rendus prêtés depuis le deck ne dépassent pas
ses exemplaires réels (`quantity − proxy_quantity`). Un prêt depuis un deck se
refuse donc (409) quand la ligne n'a plus assez de réels non prêtés. Un deck
archivé peut prêter ; un deck supprimé non (409).

**C7. Une ligne de deck qui baisse sous ses exemplaires prêtés (D14).** Toute
écriture qui baisse les réels d'une ligne de deck (modification, retrait,
changement d'impression, suppression du deck) passe le surplus sur une ligne du
même prêt tirée du rangement d'où le deck puise (« Non rangé » aujourd'hui),
créée ou augmentée ; la ligne d'origine baisse d'autant, ou disparaît si elle
ne garde rien. Les lignes les plus récentes cèdent d'abord (date du prêt
décroissante, puis identifiant), et seuls les exemplaires non rendus se
déplacent : les retours restent sur la ligne d'origine. Le déplacement ne crée
jamais de dépassement : ce que le deck cesse de prélever dans le rangement
couvre ce que la ligne de prêt y prend. L'autre lecture, un minimum calculé à
la volée sans rien écrire, est écartée : remonter la ligne du deck y
raccrocherait en silence des cartes prêtées entre-temps depuis le rangement.
Limite connue : après un déplacement, D12 ne voit plus, pour les dates passées,
les exemplaires déplacés (ils ne sont plus prêtés depuis le deck).

**C8. Une carte empruntée n'est pas un `card_copy`.** Elle n'existe que par une
ligne d'emprunt en cours. L'allocation ne la voit pas, aucun deck ne la prend
(D13), et la projection de la Collection l'ajoute dans la zone « Mes prêts »,
hors du libre. Proposition pour C1 et D1 : la zone « Mes prêts » compte les
exemplaires non rendus de toutes les lignes en cours, sortantes (toutes
sources) et entrantes ; la zone d'un rangement garde son libre (déjà diminué
des prêts qui en sortent, C5) ; la zone d'un deck compte ses réels moins ses
exemplaires prêtés, ces derniers marqués « prêtée » sur la ligne du deck (D2).

**C9. D12 dans le temps.** Un tournoi se joue avec un deck inscrit pour toute
sa durée : la règle se juge sur la période du tournoi, de `start_date` à
`end_date` incluses (un seul jour sans `end_date`), en dates calendaires, sans
question de fuseau. Une ligne prêtée depuis un deck court du jour du prêt,
inclus, au jour du retour qui la solde, exclu : une carte rendue un jour est
revenue ce jour-là, à temps pour un tournoi du même jour. Un retour partiel ne
solde rien, un seul exemplaire encore prêté suffit. Le deck est refusé si l'une
de ses lignes court au moins un jour du tournoi, en championnat national, en
Grand Prix ou en championnat continental. Fonctions pures dans
`vtes_rules.py` (`LENT_DECK_FORBIDDEN_TIERS`, `LoanSpan`,
`loan_line_closed_on`, `loan_runs_during`, `lent_deck_issues`), table de cas
commune `backend/tests/fixtures/lent_deck_cases.json`, jumelle TypeScript à
l'étape C1. Les niveaux sont ceux du multi-deck, mais la constante est à part :
l'une peut changer sans l'autre. Variante de Q1 : juger sur le jour de la
partie.

**C10. Où D12 se contrôle, et son verdict.** À toute écriture qui peut la
rompre, comme le mono-deck : la création et la modification d'une partie de
tournoi, pour le deck de ma ligne, y compris quand la partie entre dans un
tournoi ; la modification d'un tournoi qui change son
niveau ou ses dates ; et à rebours, toute
écriture de prêt qui allonge un prêt depuis un deck sur une partie déjà
enregistrée (création, `lent_on` avancé, ligne ajoutée, retour retiré ou
retardé). Le refus est un 409, verdict `conflict` par `/sync`, comme ce que les
parties déjà saisies contredisent : aucun code d'erreur nouveau. Un retour,
qui ne fait que raccourcir un prêt, ne contrôle rien. Seul le deck de ma ligne
compte, comme pour le mono-deck : un deck que je prête à un adversaire pour la
partie n'est pas contrôlé (Q2).

**C11. Quatre types `/sync` et six routes.** `loan.create` (une `client_ref`,
le corps de `POST /prets`, sans upsert), `loan.update` (`loan` désigné par
`loan_id` ou `client_ref`, corps de `PATCH`), `loan.return` (même désignation,
corps de `POST /prets/{id}/retours`) et `loan.delete`. Genre de ressource
`loan`, colonne `loan_id` au journal. `loan.update` avec `lines` remplace
toutes les lignes et leurs retours (un état voulu) ; c'est la seule façon de
corriger un retour. `loan.return` est un delta, comme `stock.transfer` : « ces
exemplaires reviennent ce jour-là », ce qui garde deux retours saisis sur deux
appareils, là où deux états complets s'écraseraient. Une ligne s'y désigne par
son impression et sa source, comme à la saisie ; il n'y a pas d'identifiant de
ligne dans le contrat, parce qu'une ligne créée hors ligne n'en a pas. Routes,
sous le préfixe neuf `/prets` (dans `API_ROUTE_PREFIXES`) : `listLoans`,
`createLoan`, `getLoan`, `updateLoan`, `deleteLoan` (204, jamais refusé pour
une règle, D11) et `returnLoan` (200, le prêt relu). Le contrat passe à 84
opérations sur 52 chemins, 29 types `/sync` et 10 genres.

**C12. La lecture d'un prêt.** `LoanRead` donne les lignes, chacune avec sa
source, ses retours (par date croissante), `returned_quantity` et la carte
(`CardSummary`). La liste range les prêts sortants puis les emprunts, et dans
chaque sens ceux qui courent avant ceux qui sont rendus, par date du prêt
décroissante puis identifiant. Aucun champ dépendant du jour : le retard (D9)
se calcule chez le client, à sa date locale, comme toute la projection hors
ligne. Aucun champ ajouté à la lecture d'un deck non plus : le client compte
les exemplaires prêtés d'un deck à partir de son miroir des prêts.

**C13. La personne.** `PlayerRead` gagne `loan_count` (prêts qui la désignent,
en cours ou rendus, 0 jusqu'à B1). Une personne qui a un prêt ne se supprime
pas (409), comme un lieu qui a des parties ; on supprime d'abord ses prêts.
« Moi » ne prête pas à « Moi » : 422, verdict `invalid`.

**C14. L'export du compte, forme 5 (D10).** `AccountExport.loans`, chaque prêt
avec ses lignes et leurs retours ; une ligne nomme sa source comme le reste du
fichier (un rangement par son nom, un deck par son identifiant dans le
fichier). `ACCOUNT_EXPORT_FORMAT_VERSION` passe à 5 dès A1 : aucun prêt ne peut
exister avant B1, et la liste vide est la bonne réponse jusque-là.

**C15. R22 sans conversion.** La révision `d4b7e2a9c615` crée les trois tables
et recrée le journal à la main, comme R21 : `loan_id` en plus, quatre types et
un genre de plus dans les CHECK, lignes recopiées à l'identique. La montée se
rend hors ligne. La descente refuse, avant toute modification, dès qu'un prêt
existe ou qu'une opération de prêt est journalisée ; sinon elle redonne le
journal de R21 au caractère près. Elle ne se rend pas hors ligne.

**C16. Compatibilité.** Aucune forme existante ne change : une file en attente
sur un appareil en v2.4 se rejoue telle quelle. Une file v2.5 qui atteindrait
un serveur v2.4 verrait ses opérations `loan.*` refusées en 422 pour le lot
entier, isolées par la bissection du client ; la mise en service déploie le
serveur avant le client, comme à chaque lot.

**C17. La vue de « Mes prêts » (proposition pour D1).** Prêts sortants, puis
emprunts ; dans chaque sens, en cours puis rendus ; parmi les prêts en cours,
ceux en retard d'abord, puis par date de retour prévue, ceux sans date à la
fin. Un prêt montre sa personne, sa date, sa date de retour prévue et ses
lignes ; rendre, modifier et supprimer partent de lui.

**C18. Icônes et mention (proposition pour D1).** « Mes prêts » prend une icône
qui n'est ni l'une des 32 d'un rangement (`handshake` en fait partie) ni celles
des zones existantes : `ArrowsLeftRight` de Phosphor. Une ligne de deck dont des
exemplaires sont prêtés porte `HandArrowUp` et leur nombre. La mention « avec au
moins une carte prêtée » se place sous le nom du deck, à côté de son statut,
dans la liste comme dans le détail.

**Règles à l'étape B1, sans contrat.** Une date de retour prévue ou un retour
avant le jour du prêt est un 422 (`invalid`) du service, pas du schéma : par
`/sync`, un refus du schéma ferait échouer tout le lot (décision du 2026-10-29).
La suppression d'un rangement fait passer ses lignes prêtées sur « Non rangé »,
avec ses entrées (P6 du Lot 14). Changer le rangement d'un deck ne touche pas à
ses lignes prêtées, comptées dans le deck où qu'il puise.

## Décisions de conception (A2)

Prises par l'architecte à l'étape A2, le 2026-12-21, sur D17 à D20. D17 et D18
ne demandent rien au contrat (C29). D19 et D20 n'ajoutent ni route, ni type
`/sync`, ni colonne : un CHECK change dans R22, reprise sur place puisqu'elle
n'est pas en production, et D20 a ses fonctions pures. Deux points touchent une
décision de l'utilisateur et sont posés en questions, avec la proposition
appliquée en attendant : Q3 (C22) et Q4 (C26).

**C19. Une carte empruntée entre dans un deck par sa ligne d'emprunt, à la
place d'un proxy.** Une ligne d'emprunt désigne au plus un deck (`deck`, comme
une ligne sortante), jamais un rangement : le CHECK
`ck_loan_line_source_by_direction` remplace `ck_loan_line_source_iff_out`
(sortant : exactement une source, avec `ck_loan_line_one_source` ; emprunt :
pas de rangement, un deck ou rien). La carte sert la ligne du deck de **même
impression** (carte, langue, extension) et y remplace des proxies : la ligne
doit en avoir au moins autant que l'emprunt a d'exemplaires non rendus, toutes
lignes du prêt confondues (409 sinon). Elle n'ajoute pas d'exemplaire au deck :
D20 parle d'une carte qui tient la place d'un proxy, et le retour la remplace
par un proxy (D19). Pour jouer une carte qu'on n'a pas du tout, on l'ajoute en
proxy puis on l'emprunte ; pour une autre impression que celle des proxies, le
client change d'abord l'impression des proxies (`deck_card.reprint`, librement
depuis le Lot 18), dans le même lot. Le deck est du compte (404), ni supprimé
ni archivé (409) : un deck archivé ne change plus de composition. Deux gestes,
sans type nouveau : un emprunt neuf pour le deck (`loan.create`, depuis la
saisie d'un emprunt ou depuis la ligne du deck) ; un emprunt en cours qui passe
dans le deck (`loan.update`, la ligne sans deck coupée en deux). L'entrée ne
contrôle ni D12 ni D20.

**C20. La ligne du deck compte la carte empruntée parmi ses réels.** À
l'entrée, `proxy_quantity` baisse des exemplaires non rendus ; `quantity` ne
change pas. Deux autres représentations sont écartées : une colonne
`borrowed_quantity` sur `deck_card` (une migration de plus, et une donnée à
tenir en double), et un `proxy_quantity` inchangé dont le statut se calculerait
en lisant les prêts (le statut du Lot 17, la checklist et D20 devraient tous
lire les prêts). Ici, le statut, la légalité, la checklist et D20 lisent
`proxy_quantity` comme avant, et aucun champ de lecture ne s'ajoute (C12 tient :
le client compte les empruntés d'un deck sur son miroir des prêts). En
contrepartie, trois invariants du service, par deck et par impression :

- empruntés non rendus ≤ réels de la ligne (`quantity - proxy_quantity`) ;
- prêtés depuis le deck ≤ réels **possédés**, `quantity - proxy_quantity -
  empruntés` : une carte empruntée ne se prête pas (C6 amendé) ;
- la ligne prélève dans le rangement du deck ses réels possédés, pas ses
  empruntés : `stock.allocated_real` retire `loans.borrowed_in_inventory_decks`,
  et l'écriture d'une ligne de deck (`_check_allocation`, `_check_acquisition`)
  compte les réels possédés.

Le deck est « Complet » pendant l'emprunt s'il est légal et sans autre proxy :
la carte empruntée compte comme réelle (D20). Les versions jouées (Lot 8) ne
gardent que la quantité par carte, sans proxy ni impression : un emprunt n'en
crée pas et ne les change pas.

**C21. Quand la carte sort du deck, un proxy revient.** Un retour
(`loan.return`), une suppression (`loan.delete`) ou une modification
(`loan.update`) qui fait sortir des exemplaires empruntés d'un deck remonte
`proxy_quantity` d'autant ; la ligne garde sa quantité. Jamais refusé pour une
règle (comme D11) : ni sur un deck archivé, ni pour l'autorisation de proxy
(C22). Toute écriture qui change `proxy_quantity` touche `deck.updated_at`, pour
que le client relise le deck après la synchronisation.

**C22. Un deck qui tient une carte empruntée garde son autorisation de proxy
(Q3).** Sans règle, un deck rendu « Complet » par un emprunt perdrait
`proxy_allowed` à la prochaine écriture de cartes (Lot 17, P12), et le retour
remettrait un proxy dans un deck qui ne les autorise plus. Proposition
appliquée : pour le retrait de l'autorisation, et pour le refus de
`proxy_allowed: false`, les exemplaires empruntés d'un deck comptent comme des
proxies (`_proxy_total` augmenté des empruntés, à l'étape B2). L'invariant
devient « un deck qui joue un proxy ou tient une carte empruntée autorise les
proxies ». Entrée et sortie d'un emprunt laissent la somme proxies plus
empruntés inchangée : elles ne décident jamais du retrait et n'entrent pas dans
la veille de `/sync` (`begin_proxy_watch`). Par sûreté, une sortie qui remet
des proxies rétablit `proxy_allowed` s'il manquait (filet, sans cas connu qui y
mène). Variante écartée : retirer l'autorisation pendant l'emprunt et la
rendre au retour, sans que l'utilisateur l'ait demandé.

> **Remplacé par D21 (2026-12-23).** L'utilisateur retient la variante : la
> carte empruntée compte comme réelle pour le retrait de l'autorisation (Lot 17,
> P12), et le retour qui remet un proxy rend l'autorisation d'office.
>
> *Note de l'étape B2 (2026-12-23).* Appliqué ainsi : ni `_proxy_total` ni le
> 409 de `update_deck` ne comptent les empruntés ; l'entrée d'un emprunt dans un
> deck passe par `_status_before_write` et `_drop_proxy_on_completion` comme une
> écriture de ligne, donc par la veille de `/sync` (`begin_proxy_watch`,
> `settle_proxy_watch`) ; une sortie (retour, suppression, modification) rend
> `proxy_allowed` d'office. Par `/sync`, l'enchaînement se juge sur le résultat
> du lot : entrée puis retour de la même carte dans un lot laisse un deck « En
> préparation » avec son autorisation ; retour puis entrée sur un deck « Complet »
> grâce à l'emprunt le laisse « Complet » avec l'autorisation rendue par le
> retour (aucun passage de « En préparation » à « Complet » sur le lot). Les cas
> N21 (trois cas, dont deux par `/sync` et un en ligne) et R19 ont changé de
> verdict en conséquence.

**C23. Une ligne de deck qui baisse sous ses empruntés (symétrique de D14),
et la suppression du deck.** Toute écriture qui baisse les réels d'une ligne
(modification, retrait, changement d'impression, suppression du deck) passe
par `release_beyond_deck_line`, en deux temps. D'abord les empruntés : ceux
que la ligne ne tient plus quittent le deck, sur une ligne du même emprunt sans
deck, créée ou augmentée, les emprunts les plus récents d'abord ; l'emprunt
court toujours, la carte est dans « Mes prêts », et aucun proxy n'est remis,
puisque c'est la ligne elle-même qui a baissé. Ses retours restent sur la ligne
d'origine, comme en C7. Ensuite D14, comme avant, contre les réels possédés qui
restent. Les empruntés gardent leur place avant les prêtés : ils sont dans le
deck, les prêtés n'y sont pas, et un prêté qui passe sur « Non rangé » ne change
rien au deck. À la suppression, la liste figée (`deleted_deck_card`) garde la
ligne telle qu'elle était ; limite connue : elle compte comme réels les
exemplaires empruntés qui viennent de partir.

**C24. Rendre depuis la ligne du deck, c'est `loan.return`.** La ligne
d'emprunt se désigne par son impression et le deck qu'elle sert (`deck`), comme
une ligne prêtée depuis un deck (C11) : ni route ni type nouveau. Une ligne de
deck servie par plusieurs emprunts en appelle autant (un par prêt), le client
proposant le choix. « Clore l'emprunt » depuis « Mes prêts » est la même
opération sur toutes les lignes qui courent.

**C25. D20, une règle VEKN en fonctions pures.** Dans `vtes_rules.py` :
`PROXY_FORBIDDEN_TIERS` (les trois championnats, constante à part de celles du
multi-deck et de D12), `BorrowedCopies` (une ligne d'emprunt : jour, quantité,
retours), `DeckProxyLine` (une ligne de deck : proxies d'aujourd'hui et ses
emprunts), `borrowed_outstanding`, `borrowed_throughout`,
`tournament_proxy_count` et `proxy_deck_issues`. Comme D15 pour D12, la règle
regarde le tournoi entier : une carte empruntée ne compte comme réelle que si
elle est dans le deck du premier au dernier jour, empruntée au plus tard le
premier jour et pas rendue au plus tard le dernier (rendue le dernier jour, elle
est partie ce jour-là). Par ligne : proxies d'aujourd'hui, plus empruntés
encore tenus, moins empruntés présents tout le tournoi, jamais sous zéro. Table
de cas commune `backend/tests/fixtures/proxy_deck_cases.json`, verte dès A2
(`tests/test_vtes_rules_proxies.py`), jumelle TypeScript à l'étape C2. Le
message nomme le deck, le nombre de proxies et VEKN 4.5. Refus en 409,
`conflict` par `/sync`, sans code d'erreur nouveau.

**C26. Où et quand D20 se contrôle, et sur quel état (Q4).** Seul le deck de
ma ligne, comme D12 (D16). Le contrôle se fait quand la paire (deck de ma
ligne, tournoi) est nouvelle :

- création d'une partie de tournoi ;
- modification qui fait entrer la partie dans un tournoi, la fait changer de
  tournoi, ou change le deck de ma ligne ;
- modification d'un tournoi dont le niveau **entre** dans les trois
  championnats : toutes mes parties du tournoi.

Ne contrôlent rien : une modification qui garde la paire (notes, date, ronde,
mes VP par la table avec le même deck), un tournoi dont seules les dates
changent ou qui passe d'un championnat à un autre, une écriture de prêt (un
retour n'est jamais refusé, et D20 n'a pas de contrôle à rebours, contrairement
à D12), une écriture de deck (pas de contrôle rétroactif). D20 se juge sur
**l'état courant** des lignes du deck (figées pour un deck supprimé) et sur
l'historique de ses emprunts : les versions jouées ne gardent pas les proxies.
Limite connue : une partie de championnat saisie après coup avec un deck qui a
gagné des proxies depuis est refusée, et une partie dont le deck a perdu ses
proxies depuis passe. Les parties déjà en production, peut-être jouées avec un
deck à proxies, restent telles quelles et restent modifiables tant que la paire
ne change pas.

> **Précisé par D22 (2026-12-23).** Pas de contrôle rétroactif : une partie
> d'un tournoi déjà terminé (dernier jour passé) ne contrôle pas D20. La limite
> ci-dessus ne joue donc plus que pour un tournoi en cours ou à venir.
>
> *Note de l'étape B2 (2026-12-23).* Appliqué dans `loans.proxy_deck_problems`,
> donc pour les trois déclencheurs (création, modification de partie, niveau du
> tournoi) : un tournoi est terminé quand `end_date` (à défaut `start_date`) est
> strictement avant le jour UTC du serveur (`loans._today`, remplaçable dans un
> test). Le dernier jour lui-même, le tournoi est contrôlé. D12 n'est pas
> concerné. C27 est appliqué : `games._is_new_pair` décide, pour les parties, du
> contrôle conjoint de D12 et de D20.

**C27. D12 sous le même déclencheur que D20, pour les parties.** B1 juge D12 à
toute modification d'une partie de tournoi (`games._check_tournament` reçoit ma
ronde à chaque fois), alors que la couche hors ligne (C1) ne le juge que si la
table ou le tournoi changent. Proposition pour B2 et C2 : D12 et D20 se jugent
ensemble, pour les parties, quand la paire est nouvelle (C26). Rien ne change
pour un utilisateur, puisqu'un prêt se contrôle déjà à rebours (C10), sauf
qu'une correction de notes n'est plus refusée après un déplacement de D14
(limite de C7). Les tournois gardent leur déclencheur de D12 (niveau ou dates).

**C28. Compatibilité.** Aucun type, aucune route, aucun champ nouveau : le
contrat reste à 84 opérations sur 52 chemins, 29 types `/sync` et 10 genres, le
journal ne change pas. La seule forme élargie est `deck` sur une ligne
d'emprunt, jusqu'ici refusée par le schéma ; aucun client publié ne l'envoie.
R22 n'est pas en production : son CHECK est repris sur place, sans révision
nouvelle (montée, descente et remontée essayées sur une base neuve ; la base de
développement, sans prêt, redescendue en R21 puis remontée à l'identique).
L'export reste en forme 5 : une ligne d'emprunt nomme son deck par `deck_id`,
champ déjà présent. D20 ajoute un motif de `conflict` à `game.create`,
`game.update` et `tournament.update` : une partie de championnat jouée avec un
deck à proxies, saisie hors ligne en v2.4 et encore en file à la mise à jour,
serait refusée au rejeu et resterait visible dans Synchronisation. Le cas est
improbable (la file se vide à chaque connexion) et accepté.

**C29. D17 et D18 ne demandent rien au contrat.** Emprunter ou prêter depuis
la fiche d'une carte range le même `loan.create`, prérempli ; « Suivre mes
prêts » ouvre `#/collection?rangement=prets`.

## Table de cas

Chaque cas a son test dans `backend/tests/test_lot14b_loans.py`, du même
numéro, en échec attendu strict (`PENDING_B1`) jusqu'au service de l'étape B1,
qui a retiré la marque.
Départ commun : une carte, trois exemplaires dans « Non rangé », un deck qui en
joue deux en réel, d'où un libre ; une amie au carnet.

| N° | Situation | Verdict | Effet |
| --- | --- | --- | --- |
| N1 | prêt d'un exemplaire, source omise | `applied` | ligne tirée de « Non rangé », plus aucun libre |
| N2 | prêt d'un exemplaire depuis le deck | `applied` | ligne du deck intacte (2, 0), libre inchangé |
| N3 | emprunt de quatre exemplaires | `applied` | aucune entrée de collection, libre inchangé ; le deck ne peut pas les prendre (`conflict`) |
| N4 | prêt à une personne créée plus haut dans le lot | `applied`, `applied` | personne désignée par `client_ref` |
| N5 | retour partiel, puis le dernier | `applied`, `applied` | la ligne court après le premier ; le libre revient après le second |
| N6 | deux retours le même jour sur une ligne | `applied`, `applied` | un seul retour de deux exemplaires |
| N7 | `loan.update` qui corrige la date d'un retour | `applied` | retour à la nouvelle date |
| N8 | suppression d'un prêt en cours | `applied` | libre rendu |
| N9 | même retour rejoué | `applied`, `replayed` | compté une fois |
| N10 | ligne du deck baissée de 2 à 1 avec 2 prêtés (D14) | `applied` | 1 prêté reste au deck, 1 passe sur une ligne tirée de « Non rangé » |
| N11 | deck supprimé avec 2 prêtés (D14) | 204 | 2 prêtés sur une ligne tirée de « Non rangé » |
| N12 | deck avec prêt en cours, tournoi standard | 201 | partie enregistrée |
| N13 | carte rendue le jour même d'un Grand Prix | 201 | partie enregistrée |
| R1 | prêt au-delà des libres du rangement | `conflict` | rien |
| R2 | prêt depuis le deck au-delà de ses réels non prêtés | `conflict` | rien |
| R3 | prêt à « Moi » | `invalid` | rien |
| R4 | date de retour prévue avant le prêt | `invalid` | rien |
| R5 | retour au-delà de ce qui court ; ligne absente du prêt | `conflict` ; `not_found` | rien |
| R6 | entrée de collection baissée sous decks et prêts | `conflict` | intacte |
| R7 | deck avec prêt en cours en championnat national, Grand Prix ou championnat continental ; tournoi standard passé en Grand Prix | 409 | rien |
| R8 | prêt depuis un deck qui couvre une partie de Grand Prix déjà saisie ; puis le même prêt daté du lendemain | `conflict` ; `applied` | rien ; prêt écrit |
| R9 | deux sources, source sur un emprunt, deux lignes identiques, deux retours le même jour, plus de retours que d'exemplaires, aucune ligne | 422 du lot | rien |
| R10 | suppression d'une personne qui a un prêt | 409 | intacte |
| R11 | prêt d'un autre compte, lu, supprimé ou désigné par `/sync` ; identifiant inconnu par `/sync` | 404, `not_found` | intact |

Les cas R9 passent dès A1 (le schéma). La règle D12 elle-même a sa table dans
`lent_deck_cases.json` : rendu la veille, le jour même ou le lendemain, prêté
pendant le tournoi, tournoi de plusieurs jours, plusieurs lignes, chaque
niveau.

Cas de l'étape A2 (D19, D20), dans le même fichier, en échec attendu strict
(`PENDING_B2`) jusqu'à l'étape B2, sauf N22, N24 et N25, qui disent ce qui ne
doit pas changer et passent dès A2. Départ commun, sauf mention : celui de
B1, le deck autorisant les proxies et jouant un troisième exemplaire en proxy,
ligne (3, 1), d'où toujours un libre dans « Non rangé ».

| N° | Situation | Verdict | Effet |
| --- | --- | --- | --- |
| N14 | emprunt d'un exemplaire pour le deck | `applied` | ligne du deck (3, 0) ; ligne d'emprunt qui nomme le deck ; libre inchangé |
| N15 | retour depuis la ligne du deck | `applied` | ligne du deck (3, 1), autorisation de proxy gardée |
| N16 | suppression de l'emprunt | `applied` | ligne du deck (3, 1) |
| N17 | `loan.update` qui fait entrer dans le deck un emprunt en cours, puis l'en sort | `applied`, `applied` | (3, 0), puis (3, 1) |
| N18 | ligne du deck passée à (3, 3) sous son emprunté | `applied` | l'emprunt court, sans deck ; aucun proxy remis |
| N19 | ligne (3, 0) avec un emprunté et un prêté, baissée à (1, 0) | `applied` | l'emprunté reste, le prêté passe sur « Non rangé » |
| N20 | deck supprimé avec un emprunté | 204 | l'emprunt court, sans deck ; liste figée (3, 0) |
| N21 | écriture de cartes pendant l'emprunt, puis `proxy_allowed: false` | `applied` ; `conflict` | autorisation gardée (Q3) |
| N22 | deck à proxy, tournoi standard | 201 | partie enregistrée (vert dès A2) |
| N23 | proxy remplacé par une carte empruntée avant un Grand Prix de deux jours | 201 | partie enregistrée |
| N24 | partie de Grand Prix saisie sans proxy, le deck en gagne un ; notes, VP par la table, dates du tournoi | 200, `applied`, 200 | rien n'est rejugé (vert dès A2) |
| N25 | mon deck à proxy joué par un adversaire en Grand Prix | 201 | partie enregistrée (vert dès A2) |
| N26 | retour d'une carte empruntée dans un deck archivé | `applied` | ligne du deck (3, 1) |
| N27 | export du compte | 200 | la ligne d'emprunt nomme son deck (`deck_id`) |
| R12 | emprunt pour un deck sans proxy de l'impression ; impression absente du deck | `conflict` | rien |
| R13 | emprunt pour un deck archivé ; supprimé | `conflict` | rien |
| R14 | `loan.update` qui met un rangement sur une ligne d'emprunt | `invalid` | rien |
| R15 | deck à proxy en championnat national, Grand Prix ou championnat continental | 409 | rien |
| R16 | carte empruntée le second jour d'un Grand Prix de deux jours ; Grand Prix d'un jour ce second jour | 409 ; 201 | partie refusée, puis enregistrée |
| R17 | tournoi standard joué avec un deck à proxy, passé en Grand Prix | 409 | rien |
| R18 | même partie que R15 par `/sync` | `conflict` | rien |
| R19 | `proxy_allowed: false` en ligne sur un deck qui tient une carte empruntée | 409 | autorisation gardée |
| R20 | prêt depuis le deck de trois exemplaires, dont un emprunté ; puis de deux | `conflict` ; `applied` | une carte empruntée ne se prête pas |

Le schéma accepte `deck` sur une ligne d'emprunt et refuse un rangement (R9,
vert dès A2). La règle D20 a sa table dans `proxy_deck_cases.json` : emprunt
avant, le premier ou le second jour, rendu le dernier jour ou le lendemain,
retour partiel, tournoi passé, partie saisie après coup, plusieurs lignes et
plusieurs emprunts, ligne modifiée depuis, chaque niveau.

## Les écritures du client

Chaque geste de l'interface range une opération, hors ligne comme en ligne :

- saisir un prêt : `loan.create`, précédé d'un `player.create` dans la même
  transaction si la personne est nouvelle (D3) ;
- rendre tout ou partie : `loan.return`, à la date du jour par défaut (D6) ;
- modifier un prêt, ses lignes ou un retour déjà saisi : `loan.update` ;
- supprimer un prêt : `loan.delete` ;
- depuis l'étape A2, faire servir un deck à une carte empruntée (D19) :
  `loan.create` dont la ligne nomme le deck, ou `loan.update` d'un emprunt en
  cours, précédé d'un `deck_card.reprint` des proxies quand leur impression
  diffère de celle de la carte (C19) ;
- rendre une carte empruntée depuis sa ligne de deck : `loan.return`, la
  ligne désignée par son deck (C24).

Un prêt depuis un deck se range sans autre opération : la ligne du deck ne
change pas (D12). Un emprunt qui sert un deck non plus : c'est le serveur, et la
projection, qui baissent puis remontent ses proxies (C20, C21). Un refus au rejeu retire l'opération de la projection, comme
pour toute autre écriture. La projection hors ligne applique C5 à C8 ; la
saisie d'une partie de tournoi applique la jumelle de D12 avant de ranger
l'opération, comme elle le fait du multi-deck.

## Découpage et délégation

Ordre contract-first, sur la branche `lot-14b-prets`. Aucune écriture git,
aucune action sortante sans l'accord de l'utilisateur.

**A1, architecte-contrat (fait le 2026-12-17).** Modèle (`app/models/loan.py`,
`LoanDirection`, `sync_operation.loan_id`), révision R22 `d4b7e2a9c615`
essayée en montée, descente et remontée sur une base neuve et sur une copie de
la base de développement, descente refusée avec un prêt ou une opération de
prêt au journal, montée rendue hors ligne et descente refusée hors ligne ;
schémas (`app/schemas/loan.py`, `LoanRef`, `PlayerRead.loan_count`, forme 5 de
l'export) ; routes `/prets` et stubs `app/services/loans.py` ; câblage de
`/sync` ; fonctions pures de D12 et leur table de cas ; `contracts/openapi.json`
et `frontend/src/api-client/schema.d.ts` régénérés, `/prets` dans
`API_ROUTE_PREFIXES`, les quatre types retirés de `VtesOperation` jusqu'à C1
(`NotYetQueuedOperationType`, comme à l'étape A1 du Lot 14) ; tests de contrat
et de migration verts, table de cas en échec attendu ; docs de référence.

**B1, backend-fastapi.** Écrire `app/services/loans.py` selon ses docstrings et
C3 à C13 : les six fonctions, `lent_from_inventory`, `lent_from_deck`,
`release_beyond_deck_line` et `lent_deck_problems`. Étendre
`stock.allocated_real` (C5) ; appeler `release_beyond_deck_line` depuis
`decks.update_card`, `remove_card`, `reprint_card` et `delete_deck` (C7) ;
brancher D12 dans `play_checks` pour les parties et dans `tournaments` pour le
niveau et les dates (C10) ; `loan_count` et le 409 de `players.delete_player`
(C13) ; les lignes d'un rangement supprimé vers « Non rangé » ; `loans` dans
l'export (C14), et sortir `loan` et `loan_line` de `PENDING_EXPORT_TABLES`
(`tests/test_lot12_account_export.py`). Retirer `PENDING_B1` de
`tests/test_lot14b_loans.py` : tous les cas passent sans changer de verdict.
Ajouter les tests qui manquent à la route en ligne (`Origin` refusé en 403,
404 d'un autre compte sur chaque route, 422 « Moi » en ligne), au déplacement de
D14 depuis `reprint_card`, et à la suppression d'un rangement. `uv run ruff
check .`, `uv run pytest` complet, CRAP du back sans hausse.

**C1, pwa-offline.** Dans `frontend/src/offline/` : supprimer
`NotYetQueuedOperationType` (`vtes/types.ts`) et compléter ce que `tsc` désigne
alors (constructeurs d'opérations, surcouche, `REFERENCE_FIELDS` pour `player`,
`inventory`, `deck` et `loan`, `CREATION_BINDINGS` pour `loan.create`,
libellés de l'écran Synchronisation) ; un magasin Dexie des prêts (nouvelle
version de la base locale), rempli à la lecture de `GET /prets` ; la jumelle
TypeScript de D12 sur `lent_deck_cases.json` ; la projection (C5, C6, C8) :
une `ComputedZoneSource` et une variante de `ComputedZoneId` pour « Mes prêts »,
le libre d'un rangement diminué de ses prêts, les exemplaires prêtés d'une
ligne de deck ; le refus hors ligne d'une partie de championnat (D12) et d'un
prêt au-delà des libres. Tests vitest : opérations, projection, rejeu, refus.
Vérifier qu'une file en attente d'avant la mise à jour se rejoue (§3 de
`CLAUDE.md`).

**D1, frontend-react.** « Mes prêts » dans la Collection (D8, C17, C18), au
téléphone et au bureau ; saisie d'un prêt (sens, personne du carnet avec
création à la volée, date, date prévue, notes, lignes prises dans un rangement
ou un deck pour un prêt sortant, dans le catalogue pour un emprunt) ; retour
partiel ou complet, date du jour par défaut (D6) ; modification, dont la
correction d'un retour ; suppression (D11) ; icône « prêtée » et mention du deck
(D2, D12) ; marqueur de retard sur l'accueil (D9) ; `loan_count` dans le carnet
et le message de la suppression refusée. Tests vitest, captures à 390 et
1440 px.

**A2, architecte-contrat (fait le 2026-12-21).** C19 à C29 ci-dessus. Modèle :
CHECK `ck_loan_line_source_by_direction` à la place de
`ck_loan_line_source_iff_out`, dans R22 `d4b7e2a9c615` reprise sur place
(montée, descente et remontée sur une base neuve ; base de développement
sauvegardée dans `backend/vtes.db.pre-lot14b-a2-20261221.bak`, puis
redescendue en R21 et remontée, relevés identiques table par table). Schémas :
`deck` admis sur une ligne d'emprunt, rangement refusé (422 du lot) ;
descriptions du contrat (`/prets`, `/parties`, `/tournois`, `/sync`, export).
Fonctions pures de D20 et leur table de cas, vertes. Stubs
`loans.borrowed_in_deck`, `borrowed_in_inventory_decks`, `proxy_deck_problems`
et `play_checks.proxy_problems`, non branchés ; un emprunt qui nomme un deck
lève `NotImplementedError` jusqu'à B2, plutôt que d'être écrit sans son deck.
Table de cas N14 à N27 et R12 à R20 en échec attendu strict (`PENDING_B2`),
sauf N22, N24, N25. `contracts/openapi.json` et
`frontend/src/api-client/schema.d.ts` régénérés : descriptions seulement,
toujours 84 opérations sur 52 chemins. Docs de référence.

**B2, backend-fastapi.** Selon les docstrings de `app/services/loans.py` et
C19 à C27 :

- `loans` : les trois stubs ; une ligne d'emprunt qui nomme un deck dans
  `_resolve_lines` (retirer le `NotImplementedError`), un rangement sur une
  ligne d'emprunt en 422 à la modification ; dans `_check_draw`, les proxies de
  la ligne du deck pour un emprunt (C19), et les prêtés depuis un deck bornés
  par les réels possédés (C20) ; `proxy_quantity` baissé à l'entrée, remonté à
  la sortie dans `create_loan`, `update_loan`, `return_loan` et `delete_loan`,
  avec `deck.updated_at` et le filet de `proxy_allowed` (C21, C22) ;
  `release_beyond_deck_line` en deux passes (C23) ;
- `stock.allocated_real` moins `borrowed_in_inventory_decks` ; dans `decks`,
  `_check_allocation` et `_check_acquisition` sur les réels possédés, les
  empruntés ajoutés à `_proxy_total` pour le retrait de l'autorisation
  (`_status_before_write`, `_drop_if_completed`, donc `settle_proxy_watch`),
  et le 409 de `update_deck` sur `proxy_allowed: false` étendu aux empruntés
  (C22) ;
- `games._check_tournament` : D12 et D20 (`play_checks.proxy_problems`) quand
  la paire (deck de ma ligne, tournoi) est nouvelle (C26, C27) ;
  `tournaments.update_tournament` : D20 quand le niveau entre dans les trois
  championnats, D12 inchangé ;
- retirer `PENDING_B2` : tous les cas passent sans changer de verdict. Ajouter
  les tests des routes en ligne (`createLoan` et `returnLoan` avec un deck
  servi, 409 de `updateDeck`), du changement d'impression d'une ligne qui tient
  un emprunté, et de D12 qui ne juge plus une modification de notes. Vérifier
  qu'aucun test existant ne joue un championnat avec un deck à proxies sans le
  vouloir (D20 le refuserait désormais) ; `uv run ruff check .`,
  `uv run pytest` complet, CRAP du back sans hausse.

**C2, pwa-offline.** La jumelle TypeScript de D20 sur `proxy_deck_cases.json`
(`proxyRules.ts`, à côté de `loanRules.ts`). Dans la projection : une ligne
d'emprunt garde son deck (`vtesLot14bOverlay.test.ts` décrit aujourd'hui
l'inverse, « un emprunt n'a pas de source : celles qu'on lui donnerait sont
ignorées »), `proxy_quantity` de la ligne du deck baissé et remonté comme au
serveur (C19 à C21), la zone d'un deck ne compte que ses réels possédés, les
empruntés restant dans la zone « Mes prêts », la passe de C23 avant celle de
D14. Refus hors ligne : emprunt pour un deck archivé, supprimé ou sans assez de
proxies de l'impression ; D20 avec le déclencheur de C26, et D12 aligné sur lui
(C27). Rafraîchir les decks touchés par une opération `loan.*`. Libellés de
l'écran Synchronisation pour un emprunt qui sert un deck. Pas de version Dexie
nouvelle a priori : le magasin des prêts garde déjà `deck_id` par ligne. Une
file d'avant la mise à jour se rejoue.

**D2, frontend-react.** D17 : « Emprunter » et « Prêter » sur la fiche d'une
carte de la Collection, qui ouvrent la saisie d'un prêt préremplie (carte,
langue, extension). D18 : un bouton « Suivre mes prêts » sur l'accueil, vers
`#/collection?rangement=prets`. D19 : dans la saisie d'un emprunt, le choix
d'un deck parmi ceux dont la ligne de cette carte a des proxies (avec le
changement d'impression des proxies si l'impression diffère, C19) ; sur une
ligne de deck en proxy, « Remplacer par une carte empruntée » (emprunt neuf, ou
emprunt en cours sans deck) ; une icône « empruntée » et son nombre sur la
ligne du deck (proposition : `HandArrowDown` de Phosphor, pendant de
`HandArrowUp`), « Rendre » depuis cette ligne (choix du prêt s'il y en a
plusieurs, C24) ; « avec au moins une carte empruntée » à côté du statut,
comme la mention de D12 ; dans « Mes prêts », le deck servi par une ligne
d'emprunt, et au retour la phrase « le deck … retrouve N proxy(s) » ; un
avertissement quand une écriture de ligne fait sortir un emprunté du deck
(C23). D20 : le refus de la saisie d'une partie ou d'un tournoi, comme celui de
D12. Tests vitest, captures à 390 et 1440 px, référence des `data-testid`.

**E1, qa-tests.** e2e contre le vrai back aux deux largeurs : prêt depuis un
rangement puis depuis un deck, retour partiel puis complet, emprunt visible
dans « Mes prêts » mais absent du picker, ligne de deck baissée sous ses
prêtés (D14), partie de Grand Prix refusée puis acceptée après le retour ; hors
ligne, rechargement, retour du réseau, rejeu sans refus. CRAP sans hausse aux
deux couches, recensement des `data-testid` contre la dernière référence,
suites complètes.

**Clôture, orchestrateur.** `decisions.md` complété (C1 à C29 et les réponses à
Q1 à Q4), `docs/roadmap-v2.md`, `docs/README.md`, comptes de `CLAUDE.md`
(36 tables, vingt-deux révisions, 84 opérations sur 52 chemins, inchangés par
A2), recette sur le staging, journal et release.

## Questions pour l'utilisateur

Q1 et Q2, tranchées le 2026-12-17 : voir D15 et D16, qui priment sur les
propositions ci-dessous. Q3 et Q4, posées à l'étape A2, tranchées le
2026-12-23 : voir D21 (variante de Q3 retenue) et D22 (pas de contrôle
rétroactif de D20), que l'étape B2 applique sans toucher au contrat.

**Q1. D12 sur la durée du tournoi ou sur le jour de la partie.** Un tournoi de
deux jours dont la carte revient le soir du premier jour : proposition (C9),
le deck est refusé pour tout le tournoi, puisqu'il y est inscrit tel quel du
début à la fin. Variante : juger chaque partie à son jour, ce qui accepterait
les parties du second jour. La différence ne joue que pour les tournois de
plusieurs jours.

**Q2. D12 pour un deck que je prête à un adversaire.** Le carnet du Lot 8 note
qu'un adversaire a joué un de mes decks. Proposition (C10) : D12 ne contrôle
que le deck de ma ligne, comme le mono-deck, et ignore un deck prêté à un
adversaire. Variante : le contrôler aussi, puisqu'il manque la même carte.

**Q3. L'autorisation de proxy d'un deck complet grâce à un emprunt (C22).**
Le Lot 17 retire l'autorisation de proxy quand un deck passe de « En
préparation » à « Complet ». Un deck dont le dernier proxy est remplacé par une
carte empruntée devient « Complet », mais le retour y remettra le proxy.
Proposition : la carte empruntée compte comme un proxy pour cette règle,
l'autorisation reste, et on ne peut pas la décocher tant que le deck tient une
carte empruntée. Variante : la retirer pendant l'emprunt et la rendre d'office
au retour.

**Q4. D20 et l'historique des parties (C26).** D20 se juge sur l'état actuel
du deck, seulement quand la paire (deck de ma ligne, tournoi) est nouvelle, et
pas quand seules les dates d'un tournoi changent. Conséquences : les parties
déjà saisies, même avec un deck à proxies, se corrigent librement ; une partie
de championnat saisie après coup avec un deck qui a gagné des proxies depuis est
refusée. Proposition : tenir tel quel. Variantes : ne pas contrôler une partie
d'un tournoi déjà terminé à la saisie, ou rejuger aussi au changement de dates.
