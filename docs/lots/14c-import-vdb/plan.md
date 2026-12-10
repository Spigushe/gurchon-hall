# Lot Import VDB (v2.2.0) : plan d'implémentation

> Statut : proposé le 2026-12-09, P1 à P9 tranchés le même jour (A0), P2 contre la proposition ; P10 et P11 ajoutés et tranchés le 2026-12-10
> Lot : Import VDB (v2.2), décidé le 2026-12-09 (V11 de la feuille de route), décalé de la v2.1 à la v2.2 le même jour (V12)
> Voir aussi : [../a-venir/prendre-au-stock-plan.md](../a-venir/prendre-au-stock-plan.md), [../09-import-vdb/plan.md](../09-import-vdb/plan.md), [../14-inventaires/plan.md](../14-inventaires/plan.md), [../../roadmap.md](../../roadmap.md)

Statut : **proposé le 2026-12-09**, au lendemain de la v2.0.1 en production
(tag sur `1ec0318`, `main` à `4513b07`). **P1 à P9 tranchés par l'utilisateur
le même jour, avant tout code** : P1, P3 et P4 à P9 selon la proposition, P2
contre elle (rien n'est coché par défaut). Branche `lot-import-vdb`, ouverte
depuis `main` à `4513b07` le même jour. Le dossier s'appelle
`14c-import-vdb` parce que le lot vient après le Lot 14 et que `14b` est réservé
aux prêts (v2.6) ; le lot reste « lot Import VDB » dans le texte, comme
Chercher, pour que le Lot 15 garde l'issue #49.

## Portée

Trois sujets, fixés par V11 et précisés le même jour :

1. **À l'import d'un deck VDB**, un formulaire propose, carte par carte, les
   exemplaires libres de la collection avant de mettre le reste en proxy. C'est
   la piste du Lot 9 « Import VDB : stock, achat ou carte laissée ».
2. **À « Mettre à jour depuis VDB »**, le formulaire des changements (cartes
   ajoutées, retirées, quantités modifiées) laisse choisir comment servir ce qui
   entre dans le deck.
3. **« Prendre au stock »** sur un deck qui joue des proxies : remplacer en une
   action ses proxies par des exemplaires libres. Le plan de l'action est dans
   `docs/lots/a-venir/prendre-au-stock-plan.md`, tranché le 2026-11-23 sauf P6.

Les trois formulaires proposent aussi les exemplaires libres des autres
rangements que « Non rangé ». En choisir un range un transfert vers « Non rangé »
avant de les prendre, puisque tout deck puise dans « Non rangé » jusqu'au
Lot 15.

Ce que le lot ne fait pas : choisir ou changer le rangement d'un deck (Lot 15,
v2.5), la liste des manques et la checklist d'assemblage (Lot 17, v2.3), le
renommage des statuts de deck (Lot 17), l'import d'une collection VDB (Lot 16,
reporté).

## Ce que le code fait aujourd'hui

L'import (`planDeckImport`, `features/decks/import/deckImportPlan.ts`) écrit une
ligne par carte, toute en proxy, dans la langue choisie (EN par défaut) et sous
la dernière extension de la carte. Le deck naît en brouillon avec l'autorisation
de proxy. Le runtime (`importDeck`, `offline/vtes/runtime.ts`) range un
`deck.create` puis un `deck_card.upsert` par ligne dans une seule transaction de
la file. Le plan ne lit aucune disponibilité : un import ne peut pas être refusé
au rejeu.

La mise à jour (`planDeckRefresh`, `deckRefreshPlan.ts`) compare la liste du deck
à celle de VDB par une table de cas (ajoutée, augmentée, diminuée, refaite,
retirée). Ce qui entre est écrit en proxy ; le patch du deck (retour en
brouillon, autorisation de proxy rendue) passe en tête, puis les retraits, puis
les écritures.

Les disponibilités se lisent par `availableStock` sur `readProjection`, file en
attente comprise, et `useDeckStockAvailability` les filtre par rangement du
deck (« Non rangé » pour tous). Le transfert existe depuis le Lot 14
(`stock.transfer`, un delta refusé en `conflict` au-delà du disponible à la
source).

Côté serveur, deux faits comptent pour la suite : `/sync` applique un lot dans
l'ordre reçu et un refus n'arrête pas les opérations suivantes
(`docs/reference/sync.md`, « Ordre d'application ») ; la légalité d'un deck
n'est vérifiée qu'au passage en `active` (`_ensure_can_activate`,
`services/decks.py`), jamais à l'écriture d'une ligne.

## L'idée centrale : le proxy d'abord, la prise ensuite

Le P5 de « Prendre au stock » limitait l'action à la même impression parce que
prendre une autre impression demandait deux opérations dont la première pouvait
être refusée pendant que la seconde passait, et le deck perdait des cartes.

Une autre façon d'ordonner les opérations évite ce trou sans nouveau type
`/sync`. Chaque ligne servie par la collection s'écrit en deux temps sur la même
clé : d'abord toute en proxy, ce qui ne peut pas être refusé sur un deck qui
autorise les proxies, puis un second upsert qui baisse `proxy_quantity` d'autant
d'exemplaires pris. Si ce second upsert est refusé au rejeu (exemplaires pris
entre-temps sur un autre appareil), la ligne reste en proxy : le deck garde le
bon nombre de cartes, seule la prise est perdue, et elle se refait par « Prendre
au stock ».

Pour un transfert depuis un autre rangement, le `stock.transfer` se range entre
les deux temps. S'il est refusé, la prise l'est aussi faute d'exemplaires libres
dans « Non rangé », et la ligne reste en proxy. S'il passe et que la prise est
refusée, les cartes ont seulement changé de rangement.

L'ordre d'une transaction devient donc, pour les trois formulaires :

1. le patch du deck qui rend l'autorisation de proxy si besoin (ou le
   `deck.create` à l'import) ;
2. les retraits (mise à jour seulement) ;
3. les lignes écrites en proxy pour ce qui entre, y compris les lignes qui
   baissent (voir l'amendement de A1 plus bas) ;
4. les transferts vers « Non rangé » ;
5. les prises (même clé que l'étape 3, `proxy_quantity` baissé) ;
6. le retrait de l'autorisation de proxy, s'il ne reste plus aucun proxy (P4 de
   « Prendre au stock »).

Entre deux étapes, un deck peut compter plus de cartes que sa liste finale
(étape 3 d'une autre impression avant la baisse de la ligne d'origine). Le
serveur ne le refuse pas, puisque la légalité ne se vérifie qu'à l'activation,
et la transaction est rangée d'un bloc dans la file. A1 le vérifie par des tests.

**Amendé à A1, le 2026-12-09.** Les tests de l'architecte
(`backend/tests/test_lot_import_vdb_sync.py`) confirment l'idée à quatre
conditions, qui précisent les étapes 1 et 3 :

- « toute en proxy » vaut pour une ligne neuve. Une ligne qui tient déjà des
  exemplaires réels (hausse à la mise à jour, impression déjà jouée en partie)
  reçoit seulement la part qui entre, en proxy : quantité `q+n`, proxies `p+n`.
  Réécrite toute en proxy, elle rendrait ses réels au stock, et un refus de la
  prise la laisserait en proxy pour des cartes que le deck tenait en vrai ;
- la ligne d'origine baisse en retirant des proxies (`q-n`, `p-n`), sans passer
  par `lowerLine`, qui rend d'abord les réels ;
- une ligne d'origine remplacée en entier se retire par `deck_card.delete` à
  l'étape 3 : le schéma demande une quantité d'au moins 1, et un upsert à 0 fait
  refuser tout le lot en 422 ;
- l'étape 1 part dès que la transaction écrit un proxy, même si le miroir dit
  l'autorisation déjà donnée : il peut être en retard sur un autre appareil, et
  les lignes de l'étape 3 seraient alors refusées.

Limite connue : la file découpe ses envois à 200 opérations sans regarder les
transactions, si bien qu'un gros import peut partir en deux lots. La garantie
tient quand même, puisqu'une prise devancée est refusée et laisse la ligne en
proxy.

Ni route, ni champ de contrat, ni type d'opération, ni migration, ni version
Dexie n'en découlent. Le lot est un lot de front et de runtime ; le back n'a que
des tests à gagner.

## Le formulaire commun

Les trois entrées partagent un même formulaire de service des cartes, calculé
par une fonction pure (`planStockServe`, nom provisoire, dans
`features/decks/stockServe/`) sur une table de cas, comme les plans du Lot 9.
Elle prend les besoins (carte, nombre d'exemplaires à servir, ligne d'origine),
les disponibilités de tous les rangements et les choix de l'utilisateur, et rend
les opérations dans l'ordre ci-dessus, le libellé de chaque carte et le résumé
avant écriture.

Pour chaque carte qui a quelque chose de libre, une ligne montre ce qu'il faut
servir et les impressions libres, rangement par rangement (« 2 en FR · Third
Edition, Non rangé ; 1 en EN · Fifth Edition, Classeur Toreador »). Rien n'est
coché d'avance (P2) : chaque impression a un compteur à zéro, qu'on monte
jusqu'au libre ou jusqu'au besoin. Les cartes
sans rien de libre se résument en une ligne repliée (« 31 cartes restent en
proxy, rien de libre »). Avant « Appliquer », le résumé dit ce qui sera pris, ce
qui sera transféré et d'où, et ce qui reste en proxy. Le plan se recalcule à
« Appliquer » sur le stock à cet instant, comme la mise à jour du Lot 9.

Tout se calcule sur le miroir local : la saisie marche hors ligne. Seule la
lecture d'une adresse VDB demande le réseau, comme aujourd'hui.

## Décisions (A0, tranchées le 2026-12-09)

**P1. Lever la limite « même impression » de « Prendre au stock ».** Proposition :
oui. L'ordre « proxy d'abord » rend sûre la prise d'une autre impression, ce qui
était l'option (c) du P5 sans son type `/sync`. Une collection en français ou
sous d'anciennes extensions, cas courant après un import en EN dernière
extension, devient servie par l'action au lieu de renvoyer à des messages. Si
l'utilisateur garde P5, la section « Libres sous une autre impression » reste un
message, comme prévu le 2026-11-23. *Tranché : la proposition.* Le P5 du
2026-11-23 est remplacé ; l'ordre des impressions du P1 de ce jour-là sert de
nouveau, pour trier les impressions proposées.

**P2. Ce qui est coché par défaut.** Proposition : les exemplaires libres de
« Non rangé » sont pris d'office, dans l'ordre déjà retenu au P1 de « Prendre au
stock » (langue de la ligne, puis langue la plus fournie, puis extension la plus
récente) ; ceux des autres rangements sont montrés mais pas cochés, puisqu'ils
déplacent des cartes. Variante : rien de coché, tout se choisit. *Tranché :
la variante, rien n'est coché par défaut.* Le formulaire offre un raccourci
« Tout prendre dans Non rangé » pour ne pas monter chaque compteur à la main ;
le P3 du 2026-11-23 (cases cochées par défaut) est remplacé de même.

**P3. Le reste en proxy, à l'import et à la mise à jour.** Proposition : les
proxies restants gardent la ligne d'aujourd'hui (langue choisie, dernière
extension). Une carte servie sous deux impressions donne donc deux lignes, plus
celle des proxies s'il en reste. Variante : les proxies rejoignent la ligne de
l'impression prise, pour une ligne de moins. *Tranché : la proposition.*

**P4. L'autorisation de proxy à l'import.** Proposition : si tout est servi par
la collection, l'import retire l'autorisation en dernière opération, comme
« Prendre au stock » (P4 du 2026-11-23). Une mise à jour qui réécrit des proxies
la rend déjà (`allowsProxies`). *Tranché : la proposition.*

**P5. La mise à jour depuis VDB.** Proposition : le formulaire sert ce qui entre
(carte ajoutée, hausse, carte refaite par conflit) ; les baisses et les retraits
restent ceux du Lot 9 (`lowerLine` rend d'abord les exemplaires réels). Le deck
repasse en brouillon comme aujourd'hui ; ce point appartient au Lot 17. *Tranché : la
proposition.*

**P6. Le bouton « Plus un proxy » du détail d'une carte.** Proposition : la
nouvelle proposition du plan « Prendre au stock » (libellé « Ajouter à ma
collection », phrase de garde quand la carte a des libres, « Ajouter un
exemplaire du stock » placé au-dessus). Elle entre dans ce lot, puisque les trois
formulaires renvoient au détail pour les cas qu'ils ne couvrent pas. *Tranché :
la proposition.*

**P7. « Prendre au stock » depuis le détail d'une carte.** Proposition : non, le
deck entier seulement (P2 du 2026-11-23). La fonction pure le permettra plus
tard. *Tranché : la proposition.*

**P8. Place de « Prendre au stock » après l'import.** Proposition : pas de
seconde feuille après l'import, puisque l'import a désormais son propre
formulaire ; le bouton reste sur le deck pour plus tard. *Tranché : la
proposition.*

**P9. Version et mise en service.** Proposition : v2.1.0, sans migration ni
changement de contrat, déployée par le playbook comme la v2.0.1, après une
recette sur `gurchon-staging.spigushe.com` (import d'un deck dont une partie est
en collection, dans « Non rangé » et dans un classeur, hors ligne puis retour du
réseau). Les relevés de production restent en lecture seule. *Tranché : la
proposition.* *Devenue v2.2.0 le même jour : V12 donne la v2.1.0 à la
suppression groupée dans la Collection, livrée hors lot.*

**P10. « Prendre au stock » pour une seule carte, depuis son détail.** Ajouté le
2026-12-10, sur le point 24 de la feuille de route (V13) : prendre des cartes de
la collection pour une ligne en proxy, en remplacement de ses proxies, sans
supprimer la ligne. Les deux boutons du détail ne le font pas : « Ajouter un
exemplaire du stock » ajoute une carte au deck sans retirer de proxy, et
« Ajouter à ma collection » (P6) fait entrer des exemplaires nouveaux en
collection. Proposition : dans le détail d'une carte qui joue des proxies et a
des exemplaires libres, un bouton « Prendre au stock » ouvre la feuille de
« Prendre au stock » limitée à cette carte (`needsFromDeck` filtré, même
formulaire, mêmes écritures en deux temps). Toute impression se prend (P1),
rien n'est choisi d'avance (P2), l'autorisation de proxy part si le deck n'a
plus aucun proxy (P4). Ni route, ni type `/sync`. *Tranché le 2026-12-10 : la
proposition ; P7 est levé pour une seule carte, le bouton du deck entier reste.* *Le même jour, « Ajouter un exemplaire du stock » est
devenu « Remplacer un proxy par un exemplaire du stock » quand la carte joue
des proxies (voir decisions.md) : il remplace un proxy au lieu d'ajouter une
carte.*

**P11. Le proxy d'abord pour tout ajout pris au stock.** Ajouté le 2026-12-10,
issu du test T7 de la recette sur le staging : un ajout de cartes possédées
depuis le formulaire d'ajout du deck, refusé au rejeu parce qu'un autre appareil
avait pris les exemplaires entre-temps, faisait perdre la ligne au deck.
L'ajout de carte, le `+` du tableau, les steppers, les boutons « Ajouter un
exemplaire du stock » du détail et la feuille d'ajout de Chercher passent tous
par `saveDeckCard`, qui écrivait les réels en une seule opération. Décision :
`saveDeckCard` écrit en deux temps, comme l'import, toute écriture qui prend des
exemplaires réels au stock (`stockTakeWrites`) ; les exemplaires acquis
(`acquiredQuantity`, Lot 4b) restent sur la première écriture, car ils ne
peuvent pas manquer. Un deck sans proxy les autorise le temps de la transaction
et les interdit de nouveau en dernier, comme à l'import (P4). Ni route, ni type
`/sync`. *Décidé par l'utilisateur le 2026-12-10.*

## Découpage et délégation

Ordre contract-first, sur la branche `lot-import-vdb`. Aucun commit sans le
« oui » de l'utilisateur, aucune action git sortante.

- **A1, architecte-contrat.** Confirmer qu'aucun champ de contrat ni type `/sync`
  n'est nécessaire. Écrire les tests pytest de `/sync` qui fondent l'idée
  centrale : proxy puis prise sur la même clé, prise refusée qui laisse la ligne
  en proxy, transfert refusé puis prise refusée, transfert puis prise sur une
  autre impression, deck `active` qui compte un temps plus de cartes que sa
  liste, retrait de l'autorisation en dernier refusé si une prise l'a été.
  Mettre à jour `docs/reference/sync.md` (écritures de l'import et de la mise à
  jour) et les conventions d'import de `docs/reference/regles-vtes.md`.
- **A2, pwa-offline.** Le runtime : une action qui range les six étapes en une
  transaction (`Outbox.enqueueAll`), utilisée par `importDeck`, `refreshDeck` et
  « Prendre au stock » (`patchLast` ou action voisine, comme prévu au plan du
  2026-11-23). Tests vitest du rangement dans la file et du rejeu avec refus.
- **A3, frontend-react.** `planStockServe` et sa table de cas, le formulaire
  commun aux deux largeurs, ses trois entrées (aperçu de l'import, étape de la
  mise à jour, bouton « Prendre au stock » dans l'en-tête du deckbuilder au
  bureau et sous la composition au téléphone), P6. Tests vitest du plan et des
  composants. Captures à 390 et 1440 px.
- **A4, qa-tests.** e2e contre le vrai back aux deux largeurs : import hors ligne
  d'une liste collée avec des cartes libres dans « Non rangé », sous une autre
  impression et dans un classeur, rechargement, retour du réseau, rejeu sans
  refus, collection et deck vérifiés ; « Prendre au stock » qui retire
  l'autorisation ; un refus de prise simulé qui laisse la ligne en proxy. CRAP
  sans hausse, recensement des `data-testid` contre
  `docs/qa-baselines/testids-lot14-cloture.txt`, suites complètes.
- **A5, devops-deploiement.** Rien à changer au playbook a priori ; préparer la
  release v2.2.0 (versions, journal) et la recette staging.
- **Clôture, orchestrateur.** `decisions.md` du lot, `docs/roadmap.md`,
  `docs/README.md`, `docs/CHANGELOG.md`, état actuel de `CLAUDE.md`, plan
  « Prendre au stock » marqué soldé.
