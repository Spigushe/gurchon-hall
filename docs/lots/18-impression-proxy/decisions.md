# Décisions : Lot 18, changer l'impression d'une ligne de deck (v2.4.0)

> Statut : ouvert le 2026-12-12 à l'étape A1, D1 à D9 décidés par l'utilisateur, C1 à C14 posés par l'architecte le même jour ; Q1 à Q4 tranchées le 2026-12-13 (D10 à D13), D14 à D16 le même jour ; cœur du lot livré sur `lot-v24` (CI verte sur `c7d0dfe` le 2026-12-14), recette passée sur le staging le même jour ([recette.md](recette.md)), D17 issue de la recette ; complété à la clôture, v2.4.0 en production le 2026-12-14
> Lot : 18 (v2.4), point 27 de la feuille de route (V13, avancé en v2.4 par V15, précisé le 2026-12-12)
> Voir aussi : [plan.md](plan.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md), [../14c-import-vdb/decisions.md](../14c-import-vdb/decisions.md)

Le plan, qui fait foi pour le détail (forme de l'opération, table de cas,
découpage), est dans [plan.md](plan.md). Ce qui vaut aujourd'hui est dans
`docs/reference/` : l'opération dans `sync.md` (section « Lot 18 (v2.4) »), la
route dans `contrat-api.md` et `routes.md`, la révision R21 dans
`modele-donnees.md`, la convention d'usage dans `regles-vtes.md`.

## Décidé par l'utilisateur (2026-12-12)

**D1. Le lot.** Lot 18, dossier `docs/lots/18-impression-proxy/`, version
v2.4.0. Le cœur du lot est la fonction avec ses tests verts : contrat, `/sync`,
back, projection et file hors ligne, interface au téléphone et au bureau,
pytest, vitest, e2e, CRAP, docs de référence. La recette sur le staging, le
journal des versions et la release n'en font pas partie.

**D2. Ce qui change d'impression.** Dans un deck, on change l'impression
(extension × langue) d'une ligne sans la retirer. Les proxies changent
librement, vers n'importe quelle impression, en totalité ou en partie (un
stepper de 1 au nombre de proxies de la ligne). Les exemplaires possédés aussi,
en totalité ou en partie, mais seulement vers une impression dont la collection
a des exemplaires libres.

**D3. D'où viennent les possédés.** Les exemplaires possédés de la nouvelle
impression se prennent dans tous les rangements, comme « Prendre au stock » :
d'abord dans « Non rangé » (ou le rangement d'où puise le deck), puis dans un
autre rangement, par un `stock.transfer` vers ce rangement envoyé juste avant,
dans la même transaction de la file. Un transfert appliqué suivi d'un changement
refusé n'a fait que changer des cartes de rangement, ce qui est accepté, comme au
lot Import VDB.

**D4. Un type `/sync` atomique.** Un nouveau type d'opération, appliqué d'un bloc
par le serveur, pour les proxies comme pour les possédés : tout passe, ou
l'opération est refusée et la ligne d'origine reste intacte. Pas d'écriture en
deux temps dans ce lot. Une file v2.4 peut ne pas se rejouer sur un serveur v2.3
(back et front se déploient ensemble) ; une file écrite par la v2.3 doit se
rejouer telle quelle sur la v2.4.

**D5. Fusion.** Si l'impression choisie a déjà une ligne dans le deck, les deux
fusionnent, possédés et proxies gardés séparés. Une ligne d'origine qui tombe à
zéro disparaît.

**D6. Les possédés libérés.** Ils retournent dans « Non rangé » (ou là où va
toute carte retirée d'un deck), comme toute carte retirée d'un deck.

**D7. Le choix d'impression.** Il propose en tête les impressions présentes en
collection, avec leur nombre d'exemplaires libres tous rangements confondus,
puis, pour une part en proxy seulement, toutes les extensions où la carte a été
imprimée croisées avec toutes les langues de la table `language`.

**D8. L'interface.** Le contrôle « Changer d'impression » vit dans la ligne, dans
le détail de la carte, sous chaque ligne langue × extension, sans feuille
par-dessus, une part à la fois : choix de la part (proxies ou possédés) quand la
ligne a les deux, stepper, choix de l'impression, validation. Un seul contrôle,
sans bloc à part pour les possédés libérés. La checklist d'assemblage ne montre
pas l'impression. Au téléphone et au bureau.

**D9. Git.** Tout reste non commité sur `lot-v24` : ni commit, ni remisage, ni
branche, ni envoi.

## Conception de l'architecte (A1, 2026-12-12)

Justifiées dans [plan.md](plan.md), « Décisions de conception ».

- **C1.** Le type s'appelle `deck_card.reprint` ; sa route en ligne est
  `POST /decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression`
  (`reprintDeckCard`), comme chaque type `/sync` a la sienne. 78 opérations sur
  49 chemins, 25 types `/sync`.
- **C2.** L'opération est un delta (parts déplacées), pas l'état des deux lignes :
  c'est le refus d'une part que la ligne ne tient plus qui garantit D4.
- **C3.** Le contrat accepte proxies et réels ensemble ; l'interface en envoie
  une part à la fois.
- **C4.** La ligne d'origine est à plat (et dans le chemin), la nouvelle
  impression et les quantités dans `data` (`DeckCardReprint` : `language_code`,
  `card_set_id`, `proxy_quantity`, `real_quantity`).
- **C5.** Ordre des contrôles : deck, impression identique, ligne d'origine,
  nouvelle impression et sa langue, parts, quantité fusionnée, allocation.
- **C6.** Une part que la ligne ne tient plus est un `conflict`.
- **C7.** L'impression d'origine comme cible est `invalid`, décidé par le service
  après normalisation de la langue ; une opération qui ne déplace rien est un
  422 du schéma.
- **C8.** D3 et D6 vérifiés dans le code : le serveur alloue dans le rangement
  d'où puise le deck (`deck.inventory_id`, « Non rangé » jusqu'au Lot 15), et les
  réels libérés y redeviennent libres sans écriture. Le client transfère vers
  « Non rangé », comme « Prendre au stock ».
- **C9.** Pas d'acquisition dans l'opération.
- **C10.** Ni statut ni autorisation de proxy ne changent ; aucune `deck.update`
  autour du changement. La veille du Lot 17 note quand même le deck.
- **C11.** La révision R21 (`c18e5a7d3f20`) recrée `sync_operation` à la main,
  comme R7 à R20, et non en mode batch ; seul le CHECK du type s'élargit. Sa
  descente est refusée tant qu'un `deck_card.reprint` est au journal.
- **C12.** Aucune forme existante ne change : une file v2.3 se rejoue telle
  quelle. Une file v2.4 envoyée à un serveur v2.3 reçoit un 422 du lot.
- **C13.** Aucune règle VtES nouvelle, ni jumelle TypeScript.
- **C14.** Pas de version Dexie a priori, à confirmer à l'étape C1.
  Confirmé à l'étape C1 (2026-12-13) : aucune version Dexie, la file range
  l'opération en JSON sous des index qui ne portent pas le type (`operationId`,
  `rank`, `state`, `clientRef`), et la projection lit les lignes de deck et les
  entrées du miroir déjà en base, donc une file v2.3 se projette et se rejoue
  telle quelle.

## Tranché par l'utilisateur (2026-12-13), réponses à Q1 à Q4 du plan

- **D10 (Q1).** Quand « Non rangé » n'a pas assez d'exemplaires libres de
  l'impression choisie pour une part possédée, c'est l'utilisateur qui choisit
  le ou les rangements d'où ils viennent. Aucun ordre automatique : le contrôle
  montre les rangements qui ont des libres de cette impression, avec leur
  nombre, et les transferts suivent ce choix.
- **D11 (Q2).** Aucune impression n'est grisée ni masquée parce qu'elle a moins
  de libres que le nombre réglé : l'utilisateur peut vouloir dépareiller ses
  exemplaires. Le stepper d'une part possédée se borne aux libres de
  l'impression choisie ; pour répartir la part entre plusieurs impressions, on
  refait le changement vers une autre.
- **D12 (Q3).** Le contrôle se replie derrière un bouton placé dans la ligne
  langue × extension, pour économiser la place : le bouton déplie le contrôle
  sous la ligne, avec le choix de la part quand la ligne a des possédés et des
  proxies (D8 tient).
- **D13 (Q4).** Pour une part en proxy, la tête de liste « En collection » ne
  montre que les impressions qui ont au moins un exemplaire libre (tous
  rangements), puis viennent toutes les extensions de la carte croisées avec
  toutes les langues (D7).
- **D14 (2026-12-13).** Le contrôle nomme « Non rangé » là où il disait « le
  rangement du deck » : c'est de là que viennent les exemplaires de la nouvelle
  impression, et c'est là qu'arrivent ceux transférés d'un autre rangement
  (jusqu'au Lot 15, tous les decks puisent dans « Non rangé » ; *depuis le
  2026-12-14, V17 de la feuille de route, le Lot 15 ne change plus le rangement
  d'un deck : tous les decks y puisent toujours*). Les exemplaires
  libérés y retournent aussi, sans rien de plus à l'écran (D6).
- **D15 (2026-12-13).** La section « Remplacer les proxies » du détail d'une carte
  se replie derrière une pilule « Remplacer des proxies · N », placée après les
  ajouts de cartes possédées et avant « + Un proxy ». Dépliée, elle montre deux
  blocs : « Depuis votre collection » (seulement s'il y a des exemplaires libres :
  « Prendre au stock » et les boutons d'impressions qui remplacent un proxy), puis
  « Cartes nouvellement acquises » (un stepper par ligne en proxy, à 0 par défaut,
  une seule phrase de récapitulatif, un seul « Confirmer · N » en pilule, grisé à 0).
  Les conversions de toutes les lignes partent dans une seule transaction de la
  file, sans type `/sync` nouveau. Le changement d'impression reste sur la ligne.
- **D16 (2026-12-13).** Quand le contrôle d'impression n'a rien à proposer, il ne
  montre que l'explication et « Annuler » ; sur une ligne sans proxy, l'explication
  ajoute que les proxies, eux, changent librement d'impression.
- **D17 (2026-12-14, recette T10).** Un deck archivé n'a plus le bouton
  « Checklist d'assemblage » : il ne s'assemble plus. Le Lot 17 le laissait
  exprès, sans décision écrite. Comme sur un deck sans proxy (Lot 17, P12),
  l'adresse `#/decks/<clé>/checklist` reste ouverte.

## Limites connues

- Les possédés ne passent que vers une impression qui a des exemplaires libres,
  et le nombre se borne aux libres de l'impression choisie (D11). Pour répartir
  une part entre plusieurs impressions, on refait le changement vers une autre.
- Un changement de possédés qui prend des exemplaires dans un autre rangement
  s'écrit en deux temps dans la file : les `stock.transfer` vers « Non rangé »,
  puis le `deck_card.reprint`. Si le changement est refusé (un autre appareil a
  pris les libres entre-temps), les transferts appliqués restent : les cartes
  ont changé de rangement, rien de plus (D3).
- Une file qui porte un `deck_card.reprint`, envoyée à un serveur v2.3, reçoit
  un 422 que la bissection isole. Back et front se déploient donc ensemble, et
  un retour arrière laisse ces changements à refaire après la remontée.
- La descente de R21 est refusée dès qu'un `deck_card.reprint` est au journal,
  ce qui est le cas en production depuis le premier changement d'impression,
  le 2026-12-14 à 17:38 UTC. Un retour vers la v2.3.0 passe par la
  restauration de la copie d'avant déploiement
  (`docs/reference/deploiement.md`).
- La checklist d'assemblage ne montre pas l'impression choisie : elle compte
  les exemplaires par carte, comme au Lot 17.
- Sur un deck archivé, seuls les boutons disparaissent (D17) : l'adresse de la
  checklist reste ouverte, et le serveur refuse un changement d'impression
  (`conflict`).
- « Cette carte n'a aucune autre impression à proposer. » ne s'affiche que
  pour une carte sans extension réelle : toute langue de la table est proposée
  pour chaque extension, même là où la carte n'a jamais été imprimée dans
  cette langue.

## Vérifié à la clôture (2026-12-14)

CI verte sur `c8c3cf0`, après D17 : pytest 3594 verts et 2 `xfail` (3530 avant
le lot), couverture du back au-dessus de son plancher de 98 % des lignes ;
vitest 2818 tests sur 180 fichiers (2529 sur 156), au-dessus des planchers de
97 % des instructions, 98 % des lignes, 97 % des fonctions et 90 % des
branches ; Playwright 162 tests (148), soit 9 dans `chromium`, 82 dans
`real-backend`, 4 dans `desktop` et 67 dans `desktop-real-backend`, dont les
scénarios du Lot 18 à chaque largeur contre le vrai back ; CRAP sans hausse aux
deux couches.

Recensement des `data-testid` : aucun identifiant ne disparaît par rapport à la
clôture du Lot 17. Le Lot 18 et la relecture V16 en ajoutent 30. La référence
est `docs/qa-baselines/testids-lot-18.txt` (1160 lignes).

## Mise en service

Recette ([recette.md](recette.md)) : T1 à T13 passés le 2026-12-14, sur le
staging pour ce que les tests ne voient pas (rendu, toucher, téléphone, file
réelle), par l'e2e pour le reste. T11 a rejoué une saisie faite hors ligne sur
un téléphone (14 opérations, 14 appliquées). T12 a rejoué une file écrite hors
ligne par la v2.3.0 après le déploiement de la branche (deux envois, 8 et 13
opérations, toutes appliquées). T10 a fait naître D17, corrigée le même jour
(`c8c3cf0`) et revue sur le staging.

Essai de R21 sur la copie de la production du 2026-12-14 à 03:30 UTC : les 33
tables identiques après la montée, journal compris, `integrity_check` ok ; la
descente rend une base identique à l'origine. Le même essai sur la copie du
2026-12-12 avait donné le même résultat.

Mise en production le 2026-12-14 : PR #94 fusionnée (`d7f6ab7`) à 17:27 UTC,
release `v2.4.0` sur ce commit, puis `ansible-playbook gurchon_hall.yml`, l'API
d'abord (copie `vtes-avant-deploiement-20261214T173159Z.db`, R21 passée,
redémarrage à 17:32:34), le front ensuite (`dist/` construit à 17:34:36).
Relevés en lecture seule : `/health` rend `2.4.0`, `alembic current` rend
`c18e5a7d3f20`, l'écran Compte dit « Application 2.4.0 · Serveur 2.4.0 ».
Entre les deux déploiements, une suppression groupée faite depuis la coquille
v2.3 (63 `stock.delete`) est passée sans refus sur le serveur v2.4. Le premier
changement d'impression réel, à 17:38:25, a été appliqué. Le retour arrière est
décrit dans [deploiement.md](../../reference/deploiement.md).
