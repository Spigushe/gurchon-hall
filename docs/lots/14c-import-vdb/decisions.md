# Décisions : lot Import VDB (v2.2.0)

> Statut : écrit le 2026-12-09 pendant l'étape A4, complété le 2026-12-10 (P10, P11, recette et mise en service) ; lot clos, v2.2.0 en production
> Lot : Import VDB (v2.2), décidé le 2026-12-09 (V11 de la feuille de route), décalé de la v2.1 à la v2.2 le même jour (V12)
> Voir aussi : [plan.md](plan.md), [../a-venir/prendre-au-stock-plan.md](../a-venir/prendre-au-stock-plan.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Tranchées pendant le lot Import VDB : P1 à P9 par l'utilisateur le 2026-12-09 à
l'étape A0, P10 et P11 le 2026-12-10, puis les précisions de l'architecte à A1 et de l'orchestrateur à A2.
Le plan, qui fait foi pour le détail, est dans [plan.md](plan.md). Ce qui vaut
aujourd'hui est dans `docs/reference/` : l'ordre des écritures dans `sync.md`
(section « Lot Import VDB (v2.2) »), les conventions d'import dans
`regles-vtes.md`.

## Tranché

- **Le proxy d'abord, la prise ensuite.** Une carte servie par la collection
  s'écrit en deux `deck_card.upsert` sur la même clé : la part qui entre, en
  proxy, puis la prise, qui baisse `proxy_quantity`. Un transfert d'un autre
  rangement vers « Non rangé » se range entre les deux. Une prise refusée au
  rejeu laisse la ligne en proxy, jamais un deck amputé. Ni route, ni champ de
  contrat, ni type `/sync`, ni migration, ni version Dexie.
- **Ordre fixe d'une transaction**, rangé par `orderDeckWrites`
  (`frontend/src/offline/vtes/deckWrites.ts`) : création ou patch du deck,
  retraits de la mise à jour, lignes écrites, lignes d'origine retirées en
  entier (`dropped`), transferts, prises, retrait de l'autorisation de proxy.
- **Quatre conditions posées à A1** (tests de
  `backend/tests/test_lot_import_vdb_sync.py`) : une ligne qui tient déjà des
  réels ne reçoit que la part qui entre (`q+n`, `p+n`) ; la ligne d'origine
  baisse en retirant des proxies (`q-n`, `p-n`), sans `lowerLine` ; une ligne
  d'origine vidée se retire par `deck_card.delete`, jamais par un upsert à 0
  (422 sur tout le lot) ; l'autorisation de proxy part en tête dès que la
  transaction écrit un proxy.
- **L'autorisation de proxy toujours rendue (A2, décision de l'orchestrateur).**
  Elle part en tête même quand le miroir la dit déjà donnée, et aussi pour une
  mise à jour depuis VDB sans prise : un miroir en retard sur un autre appareil
  ferait refuser les lignes refaites après leurs retraits. Deux tests du Lot 9
  attendent désormais ce `deck.update` de tête.
- **Toute impression se prend (P1).** Le P5 du plan « Prendre au stock » (même
  impression seulement) est remplacé : l'ordre ci-dessus rend sûre la prise
  d'une autre langue ou extension. Les impressions se trient par langue de la
  ligne, puis langue la plus fournie, puis extension la plus récente.
- **Rien n'est choisi par défaut (P2, contre la proposition).** Chaque
  impression a un compteur par rangement, à zéro. « Tout prendre dans Non rangé »
  remplit les compteurs de « Non rangé » jusqu'au besoin ; « Tout remettre à
  zéro » les vide. Le P3 du plan « Prendre au stock » (cases cochées) est
  remplacé.
- **Les proxies restants gardent la ligne du Lot 9 (P3)** : langue choisie,
  dernière extension.
- **L'import retire l'autorisation de proxy** si plus aucune carte n'est en
  proxy (P4).
- **La mise à jour sert ce qui entre (P5)** : cartes ajoutées, hausses, cartes
  refaites. Pour une carte refaite, les réels que le retrait rend à « Non rangé »
  sont proposés comme libres. Baisses et retraits restent ceux du Lot 9.
- **« Ajouter à ma collection » (P6)** remplace « Plus un proxy » dans le détail
  d'une carte, avec une phrase de garde quand la carte a des exemplaires libres,
  et « Ajouter un exemplaire du stock » placé au-dessus.
- **« Prendre au stock » porte sur le deck entier (P7)**, sans seconde feuille
  après l'import (P8). Le bouton est absent d'un deck sans proxy ou archivé ;
  sans rien de libre, la feuille explique et n'offre que « Fermer ».
- **« Prendre au stock » pour une seule carte (P10, 2026-12-10)**, depuis le
  détail d'une carte qui joue des proxies et a des exemplaires libres : la même
  feuille, limitée à cette carte. P7 est levé pour ce cas ; le bouton du deck
  entier reste. Reprend le point 24 de la feuille de route (V13).
- **Le proxy d'abord pour tout ajout pris au stock (P11, 2026-12-10)**, issu
  du test T7 de la recette : `saveDeckCard` écrit une ligne qui prend des
  exemplaires réels à la collection en deux temps, la ligne avec ces
  exemplaires en proxy, puis la prise (`stockTakeWrites`,
  `frontend/src/offline/vtes/deckWrites.ts`). Cela couvre l'ajout de carte, le `+`
  du tableau, les steppers, les boutons du détail et la feuille d'ajout de
  Chercher. Une écriture qui ne prend rien au stock (retrait, proxy ajouté,
  exemplaires acquis) part seule, comme avant. Un deck sans proxy reçoit
  l'autorisation en tête et la perd en dernier ; si la prise est refusée, ce
  retrait l'est aussi et le deck garde sa ligne en proxy.
- **Un exemplaire du stock remplace un proxy (2026-12-10)**, décidé par
  l'utilisateur à la relecture de P10 : dans le détail d'une carte qui joue des
  proxies, les boutons « + EN · NB · 4 disponibles » remplacent un proxy au lieu
  d'ajouter une carte au deck, sous le titre « Remplacer un proxy par un
  exemplaire du stock » (la phrase de garde de P6 le reprend). Même plan que
  « Prendre au stock » avec un seul exemplaire choisi (`planReplaceOne`), donc
  mêmes écritures en deux temps. Sans proxy, le bouton ajoute comme avant, sous
  « Ajouter un exemplaire du stock » ; le `+` du tableau ne change pas.
- **Possédés et proxies d'une même impression sur deux rangées (2026-12-10)**,
  dans le détail d'une carte : « 1 × EN · KMW · exemplaire possédé » puis
  « 1 × EN · KMW · proxy », chacune avec son retrait (la part seule, jamais la
  ligne entière) et, quand la carte a plusieurs lignes, son stepper ; la
  conversion reste sur la rangée des proxies. Affichage seul : la ligne de deck
  et ses opérations ne changent pas. Décidé par l'utilisateur après une
  mise à jour depuis VDB où « 2 × EN · KMW · 1 proxy » se lisait comme une ligne
  toute en proxy.
- **La liste des changements de la mise à jour suit les compteurs (2026-12-10)** :
  « 2 exemplaires : 1 de la collection, 1 proxy » au lieu de « 2 proxies » quand
  le formulaire en prend un. Même relecture.
- **v2.2.0, recette sur le staging (P9).** P9 disait v2.1.0 ; V12 a donné cette version à la suppression groupée dans la Collection.

## Vérifié à A4 (2026-12-09)

Sur la branche `lot-import-vdb`, avant tout commit : pytest 3488 passés et
2 `xfail` (3470 avant le lot, plus 18 de A1) ; vitest 2395 tests sur 144
fichiers ; Playwright 132 tests (122 avant le lot, plus cinq scénarios à 390 et
à 1440 px contre le vrai back : import hors ligne avec prise, transfert et autre
impression, « Prendre au stock » qui retire l'autorisation, prise refusée au
rejeu, mise à jour depuis VDB servie par la collection, P6) ; CRAP sans
régression aux deux couches, aucun `data-testid` disparu. Après lecture des
captures, le formulaire passe en deux colonnes par une requête de conteneur à
640 px et non plus par la largeur de l'écran : dans la feuille latérale du
bureau, il reste empilé comme au téléphone. Les `+` désactivés gardent un cadre.

## Mise en service (2026-12-10)

Recette ([recette.md](recette.md)) : T1 à T4 en local, T5 à T7 sur le staging,
avec un téléphone en HTTPS. T6 (prise refusée au rejeu) a laissé la ligne en
proxy. Le premier passage de T7 (ajout depuis le formulaire du deck, refusé au
rejeu) a fait perdre la ligne au deck : il a donné P11, puis il est passé une
fois P11 déployé sur le staging. La CI de la PR a d'abord échoué deux fois : sur
le score CRAP de `PartStepper`, puis sur les comptes d'opérations de trois
scénarios e2e, que P11 change ; elle est passée verte sur `a8c15cc`.

PR #89 fusionnée le 2026-12-10, tag `v2.2.0` sur `a71a86e`, production déployée le
même jour par le playbook : `/health` répond `2.2.0`. Aucune révision, aucune
version Dexie, contrat inchangé (77 opérations sur 48 chemins). Au relevé du
même jour, le journal `/sync` de la production n'a aucun refus depuis le
2026-12-01 et aucune saisie faite sous la v2.2.0 ; il est à relire les jours
suivants (refus de `deck_card.upsert`). Comptes à la clôture : pytest 3488 et
2 `xfail`, vitest 2475 sur 147 fichiers, Playwright 132, CRAP sans hausse ;
`data-testid` sans disparition, référence
`docs/qa-baselines/testids-lot-import-vdb-cloture.txt` (1112 identifiants).

## Limites connues

- La file découpe ses envois à 200 opérations sans regarder les transactions :
  un gros import peut partir en deux lots, entre lesquels un autre appareil peut
  écrire. Une prise devancée est refusée et la ligne reste en proxy.
- Tant que le Lot 15 n'est pas fait, tout deck puise dans « Non rangé » : prendre
  une carte d'un classeur la transfère.
- Si un autre appareil retire l'autorisation de proxy d'un deck pendant qu'un
  appareil hors ligne y ajoute des cartes prises au stock, la ligne en proxy de
  P11 est refusée au rejeu et la prise passe seule : le deck a bien sa ligne,
  mais l'écran Synchronisation montre un refus de plus, à abandonner.
- Le faux serveur des tests vitest ne gère pas `stock.transfer` : le refus d'un
  transfert au rejeu est couvert par pytest et par les e2e contre le vrai back.
