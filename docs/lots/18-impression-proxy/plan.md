# Lot 18 : changer l'impression d'une ligne de deck (v2.4) : plan d'implémentation

> Statut : ouvert le 2026-12-12 sur la branche `lot-v24`, après la relecture V16 ; D1 à D9 décidés par l'utilisateur le même jour, contrat et migration posés à l'étape A1 (architecte-contrat) le même jour ; Q1 à Q4 tranchées le 2026-12-13 (D10 à D13) ; **livré et mis en production le 2026-12-14** (v2.4.0, PR #94, tag sur `d7f6ab7`, recette du staging passée : [recette.md](recette.md), décisions : [decisions.md](decisions.md))
> Lot : 18 (v2.4), point 27 de la feuille de route (V13, avancé en v2.4 par V15, précisé le 2026-12-12)
> Voir aussi : [decisions.md](decisions.md), [../../roadmap.md](../../roadmap.md), [../14c-import-vdb/plan.md](../14c-import-vdb/plan.md), [../17-manques-assemblage/decisions.md](../17-manques-assemblage/decisions.md), [../../reference/sync.md](../../reference/sync.md)

Statut : **ouvert le 2026-12-12**, sur la branche `lot-v24`, où la relecture de
la refonte d'apparence (V16) est terminée. Les décisions D1 à D9 sont celles de
l'utilisateur, prises le même jour avant tout code ; elles sont recopiées dans
[decisions.md](decisions.md). Les décisions C1 à C14 sont celles de
l'architecte à l'étape A1, qui a posé le contrat, la migration et les tests de la
table de cas. Q1 à Q4 touchent ce que l'utilisateur voit et restent à trancher.
Rien n'est commité (D9).

## Portée

Dans un deck, changer l'impression (extension × langue) d'une ligne sans la
retirer, pour une part de ses proxies ou de ses exemplaires possédés, d'un seul
geste, en ligne comme hors ligne. Le cœur du lot (D1) : le contrat, `/sync`, le
service, la projection et la file hors ligne, l'interface au téléphone et au
bureau, les tests (pytest, vitest, e2e), le score CRAP et les docs de référence.
La recette sur le staging, le journal des versions et la release n'en font pas
partie.

Ce que le lot ne fait pas : choisir le rangement d'où puise un deck (Lot 15),
afficher l'impression dans la checklist d'assemblage (D8), acheter des cartes
(l'acquisition reste celle de « Ajouter à ma collection » et de la conversion).

## Ce que le code fait aujourd'hui

L'extension et la langue font partie de la clé d'une ligne de deck
(`deck_card` : deck, carte, langue, extension). Changer d'impression revient
donc à baisser ou retirer une ligne et à en écrire une autre. Aucun écran ne le
propose : il faut retirer la carte puis l'ajouter de nouveau, en deux saisies.
« Prendre au stock » (lot Import VDB, P1 et P10) sait déjà servir une ligne en
proxy par des exemplaires d'une autre impression, en deux temps sur la clé de
la nouvelle impression (la part en proxy, puis la prise), parce qu'à l'époque
aucun type `/sync` ne savait écrire deux lignes d'un bloc.

Le serveur applique chaque opération d'un lot `/sync` sous son propre point de
sauvegarde : une opération refusée n'écrit rien. C'est ce qui rend atomique une
opération unique qui touche deux lignes, et c'est ce que D4 demande.

Côté collection, un deck puise dans un rangement (`deck.inventory_id`), « Non
rangé » pour tous les decks jusqu'au Lot 15. Une ligne n'écrit jamais dans
`card_copy` : elle alloue des exemplaires réels de l'entrée carte × langue ×
extension de ce rangement. Baisser ou retirer une ligne ne déplace donc aucune
carte ; les exemplaires cessent d'être alloués et redeviennent libres là où ils
étaient. « Prendre au stock » transfère d'abord vers « Non rangé » les
exemplaires choisis dans un autre rangement (`stock.transfer`), puis les prend.

## L'opération `deck_card.reprint`

Un type `/sync` nouveau, le vingt-cinquième, et sa route en ligne :

```json
{
  "type": "deck_card.reprint",
  "operation_id": "…",
  "recorded_at": "2026-12-12T20:00:00+01:00",
  "deck": { "deck_id": 12 },
  "card_id": 100,
  "language_code": "EN",
  "card_set_id": 7,
  "data": {
    "language_code": "FR",
    "card_set_id": 3,
    "proxy_quantity": 2,
    "real_quantity": 0
  }
}
```

- `deck` (`DeckRef`), `card_id`, `language_code`, `card_set_id` à plat : la ligne
  d'origine, comme `deck_card.delete` ;
- `data` (`DeckCardReprint`) : la nouvelle impression (`language_code`,
  `card_set_id`) et ce qui y passe, `proxy_quantity` proxies et `real_quantity`
  exemplaires réels, chacun de 0 à 2³¹ − 1, au moins un des deux non nul ;
- route en ligne : `POST /decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression`
  (`reprintDeckCard`), corps `DeckCardReprint`, réponse 200
  `DeckCardReprintResult` (`source`, la ligne d'origine après le changement,
  nulle si elle a été retirée ; `target`, la ligne de la nouvelle impression),
  codes 401, 403, 404, 409, 422.

Effet, d'un bloc : la ligne d'origine passe de (`q`, `p`) à
(`q − proxy − réel`, `p − proxy`) et disparaît si elle tombe à zéro ; la ligne
de la nouvelle impression passe de (`q'`, `p'`), ou de rien, à
(`q' + proxy + réel`, `p' + proxy`). Les exemplaires réels de la nouvelle
impression sont alloués dans le rangement d'où le deck puise, ceux de
l'ancienne y redeviennent libres. Aucune écriture dans `card_copy`, aucun
changement de `proxy_allowed` ni du statut.

Verdict appliqué : `resource.kind = "deck_card"`, `deck_id`, `card_id`, et la
langue et l'extension de la **nouvelle** impression, la ligne qui existe après
le changement. Le journal n'a besoin d'aucune colonne nouvelle.

Service : `decks.reprint_card(db, user_id, deck_id, card_id, language_code,
card_set_id, payload) -> (DeckCard | None, DeckCard)`, stub posé à A1 avec
l'ordre de ses contrôles en docstring ; `services/sync.py` et la route l'appellent
déjà.

## Décisions de conception (A1)

**C1. Un nom, une route.** `deck_card.reprint`, sur le patron
`<ressource>.<verbe>` des vingt-quatre autres types : le verbe dit qu'une ligne
est « réimprimée » sous une autre impression. Il a sa route en ligne, comme
chaque type `/sync` : `/sync` traverse le service de la route équivalente et
reprend sa charge utile telle quelle (`docs/reference/sync.md`, « Ce que `/sync`
fait »). Le front n'utilise pas la route (toute saisie passe par la file), mais
elle garde la règle « une opération n'est refusée par `/sync` que si la route
l'aurait refusée en ligne », et elle sert aux tests. Le contrat passe à 78
opérations sur 49 chemins.

**C2. Un delta, pas l'état des deux lignes.** L'opération dit « fais passer
`n` proxies et `m` réels de telle ligne vers telle impression », comme
`stock.transfer` dit « fais passer `n` exemplaires de tel rangement vers tel
autre ». Un état complet des deux lignes (deux upserts déguisés) écraserait au
rejeu ce qu'un autre appareil aurait changé entre-temps, et ne permettrait pas
de refuser quand la ligne d'origine ne tient plus la part : c'est ce refus qui
garantit « tout ou rien, la ligne d'origine intacte » (D4). La clé
d'idempotence empêche d'appliquer deux fois le même changement.

**C3. Les deux parts dans le contrat.** L'interface envoie une part à la fois
(D8), mais le contrat accepte les deux ensemble : un seul chemin de code, aucun
coût, et un plan futur (« tout passer sous l'impression X ») n'aura pas à
découper.

**C4. La ligne d'origine à plat, la cible dans `data`.** Le chemin de la route
désigne la ligne sur laquelle on agit, comme `PATCH` et `DELETE` sur ce même
chemin ; `data` est le corps. Les champs ont les noms de `DeckCardCreate`
(`language_code`, `card_set_id`, `proxy_quantity`) ; `real_quantity` reprend le
vocabulaire du service (`allocated_real`, « exemplaires réels »).

**C5. L'ordre des contrôles et leurs codes.** Ressource introuvable avant règle
contredite, comme `add_card` (« une entrée qui ne peut pas exister est un 404 ») :
deck (`not_found`, `unresolved_client_ref`, puis `conflict` s'il est archivé ou
supprimé), impression identique (`invalid`), ligne d'origine (`not_found`),
nouvelle impression puis sa langue (`not_found`), parts de la ligne d'origine
(`conflict`), quantité fusionnée (`invalid`), puis le contrôle commun
`_check_allocation` sur l'état final de la ligne cible (`conflict`).

**C6. Une part que la ligne ne tient plus est un `conflict`.** C'est un état qui
a changé (un autre appareil a retiré ou converti des proxies), pas une charge
mal formée : même code que `stock.transfer` au-delà du disponible.

**C7. L'impression d'origine comme cible est `invalid`, par le service.** Le
contrôle se fait après normalisation de la langue (« en » et « EN » désignent la
même), donc dans le service, pas dans le schéma : un verdict sur une opération,
pas un 422 qui ferait refuser tout le lot. Le schéma, lui, refuse une opération
qui ne déplace rien (les deux quantités à 0) : un bogue du client, 422 avant
toute écriture, comme `proxy_quantity > quantity` dans `DeckCardWrite`.

**C8. Le rangement d'où puise le deck (D3, D6 vérifiés).** Le serveur alloue les
réels de la nouvelle impression dans `deck.inventory_id`, comme toute ligne, et
les réels libérés y redeviennent libres sans écriture. Jusqu'au Lot 15, c'est
« Non rangé » pour tous les decks, et c'est là que « Prendre au stock »
transfère. Le client range donc, avant le changement et dans la même transaction,
un `stock.transfer` d'un autre rangement vers « Non rangé » pour ce qui manque à
« Non rangé ». D6 demande que les libérés aillent « dans Non rangé, comme toute
carte retirée d'un deck » : c'est exactement ce qui se passe, sans opération de
plus.

**C9. Pas d'acquisition.** `DeckCardReprint` n'a pas d'`acquired_quantity` :
faire entrer des cartes en collection reste l'affaire de « Ajouter à ma
collection » et de la conversion d'un proxy.

**C10. Ni autorisation de proxy, ni statut.** La légalité se compte par carte,
impressions confondues, et le total des proxies du deck ne bouge pas : le statut
est le même avant et après, et le retrait de `proxy_allowed` du Lot 17 (P12) ne
se déclenche jamais. Le service passe quand même par `_status_before_write` et
`_drop_proxy_on_completion`, comme les trois autres écritures de ligne, pour que
la veille de fin de lot note le deck. Le client n'envoie pas de `deck.update
proxy_allowed: true` autour du changement : une ligne qui joue un proxy implique
l'autorisation, et déplacer des proxies n'en ajoute aucun. Le cas « proxy vers un
deck sans autorisation » ne se produit donc pas tant que les invariants tiennent ;
`_check_allocation` le refuserait quand même (`conflict`, R13).

**C11. La migration R21 recrée le journal à la main.** Le brief demandait le mode
batch ; la révision suit plutôt la forme de R7 à R20 (renommer, recréer avec un
DDL fixe, recopier), parce que le mode batch recopie les contraintes dans un
ordre qui varie d'un processus à l'autre (mesuré à `f3a91c47b2de`) et que
l'aller-retour est comparé au texte près. Seul le CHECK du type change ; aucun
genre nouveau. La descente est refusée tant qu'un `deck_card.reprint` est au
journal : le supprimer ferait d'un rejeu une seconde application d'un delta.

**C12. Compatibilité des files.** Aucune forme existante ne change : une file
écrite par la v2.3 se rejoue telle quelle sur la v2.4, empreintes comprises. Une
file v2.4 qui porte un `deck_card.reprint`, envoyée à un serveur v2.3, reçoit un
422 du lot (type inconnu), que la bissection du client isole : accepté par D4,
back et front se déploient ensemble.

**C13. Pas de règle VtES nouvelle.** Rien n'entre dans `vtes_rules.py` ni dans sa
jumelle TypeScript : les libres se comptent par `availableStock` sur la
projection, comme pour « Prendre au stock ». La convention d'usage est décrite
dans `docs/reference/regles-vtes.md`, « Changer l'impression d'une ligne ».

**C14. Pas de version Dexie a priori.** La file range des opérations JSON sans
index par type ; un type de plus ne change pas le schéma IndexedDB. L'étape C1 le
confirme.

## Table de cas

Chaque cas a son test dans `backend/tests/test_lot18_reprint.py`, du même numéro.
Les cas marqués B1 sont en échec attendu strict (`PENDING_B1`) jusqu'à
l'implémentation du service. « Intacte » : la ligne d'origine et la collection
sont exactement celles d'avant.

| N° | Situation | Verdict | Effet |
| --- | --- | --- | --- |
| N1 | ligne (3, 3), 1 proxy vers une impression sans entrée de collection | `applied` | (2, 2) et (1, 1) |
| N2 | ligne (3, 3), les 3 proxies | `applied` | origine retirée, (3, 3) |
| N3 | ligne mixte (3, 1), son proxy | `applied` | (2, 0) et (1, 1), les possédés restent |
| N4 | même extension, autre langue | `applied` | ligne FR, sans entrée de collection |
| N5 | ligne (2, 0), 1 possédé, 2 libres de la cible | `applied` | (1, 0) et (1, 0), un libre de l'origine en plus |
| N6 | ligne (2, 0), les 2 possédés | `applied` | origine retirée, (2, 0), deux libres de l'origine |
| N7 | ligne (3, 1), 1 proxy et 2 possédés ensemble | `applied` | (3, 1) sous la cible |
| N8 | fusion : 2 proxies vers une ligne (1, 0) | `applied` | (3, 2), origine retirée |
| N9 | fusion : 1 possédé vers une ligne (2, 1) | `applied` | (3, 1), un libre de plus pris |
| N10 | `stock.transfer` d'un classeur puis le changement, même transaction | `applied`, `applied` | possédés sous la cible, classeur vidé |
| N11 | deck créé plus haut dans le lot, désigné par `client_ref` | `applied` | ligne sous la cible |
| N12 | deck complet (possédés) ou en préparation (proxies) | `applied` | statut et `proxy_allowed` inchangés |
| N13 | même clé, même corps ; puis même clé, autre corps | `replayed` ; `mismatched_replay` | appliqué une fois |
| N14 | la route en ligne, en partie puis en totalité | 200 | `source` puis `source: null` |
| R1 | possédés : aucune entrée de la cible, un seul libre, ou libres pris par un autre deck | `conflict` | intacte |
| R2 | transfert refusé (classeur vidé ailleurs), puis changement | `not_found`, `conflict` | intacte |
| R3 | transfert appliqué, changement refusé (libres pris entre-temps) | `applied`, `conflict` | intacte ; les cartes ont seulement changé de rangement |
| R4 | deck archivé | `conflict` | intacte |
| R5 | deck supprimé | `conflict` | rien |
| R6 | deck d'un autre compte, ou identifiant inconnu | `not_found` (même message) | intacte |
| R7 | `client_ref` du deck jamais créée | `unresolved_client_ref` | rien |
| R8 | ligne d'origine absente | `not_found` | rien |
| R9 | plus de proxies, ou de possédés, que la ligne n'en tient | `conflict` | intacte |
| R10 | cible identique à l'origine, langue en minuscules comprise | `invalid` (422 en ligne) | intacte |
| R11 | la carte n'a pas été imprimée dans l'extension cible | `not_found` | intacte |
| R12 | langue cible absente de la table | `not_found` | intacte |
| R13 | proxies vers un deck sans autorisation (état posé en base, impossible par l'API) | `conflict` | intacte |
| R14 | rien à déplacer, quantité négative, extension 0, langue vide, champ inconnu | 422 du lot | rien |
| R15 | quantité fusionnée au-delà de 2³¹ − 1 | `invalid` | intacte (non testé, inatteignable en pratique) |

## Les écritures du client

Une seule transaction de la file (`Outbox.enqueueAll`), dans cet ordre :

1. pour la part possédée seulement, un `stock.transfer` par autre rangement
   (source) vers « Non rangé » (destination), pour ce qui manque aux libres de
   « Non rangé » dans la nouvelle impression (D3, C8 ; l'ordre des rangements est
   la question Q1) ;
2. le `deck_card.reprint`.

Aucune `deck.update`, aucune autre ligne. Si un transfert est refusé au rejeu, le
changement l'est aussi faute de libres, et la ligne reste intacte ; si un
transfert passe et que le changement est refusé, les cartes ont seulement changé
de rangement. La file coupe ses envois à 200 opérations sans regarder les
transactions : un transfert et le changement peuvent partir dans deux lots, sans
autre conséquence que ce délai.

La projection hors ligne applique le changement comme le serveur : origine
baissée ou retirée, cible créée ou fusionnée, rien sur la collection ; les
libres de `availableStock` suivent d'eux-mêmes, puisqu'ils se calculent sur les
lignes des decks. Un refus retire l'opération de la projection et la ligne
d'origine réapparaît telle quelle.

## Découpage et délégation

Ordre contract-first, sur la branche `lot-v24`. Rien n'est commité, aucune
écriture git, aucune action sortante (D9).

- **A1, architecte-contrat (fait le 2026-12-12).** Schémas `DeckCardReprint`,
  `DeckCardReprintResult` et `DeckCardReprintOperation`, joints à l'union ;
  `SyncOperationType.DECK_CARD_REPRINT` ; route `reprintDeckCard` ; câblage de
  `services/sync.py` ; stub `decks.reprint_card` ; révision R21 `c18e5a7d3f20`,
  essayée montée, descente refusée puis permise, et hors ligne, sur une base du
  scratchpad ; `contracts/openapi.json` et `frontend/src/api-client/schema.d.ts`
  régénérés ; tests de contrat et de migration verts, tests de la table de cas en
  échec attendu ; comptes des anciens tests de contrat mis à jour (78 opérations,
  49 chemins, 25 types) ; docs de référence.
- **B1, backend-fastapi.** Écrire `decks.reprint_card` selon sa docstring et
  C5 : contrôles avant toute écriture, puis baisse ou retrait de la ligne
  d'origine, création ou fusion de la cible, `deck.updated_at`, la veille du
  Lot 17, `_commit`, et rendre les deux lignes relues (`_load_line`, avec la
  carte, pour `DeckCardReprintResult`). Retirer `PENDING_B1` de
  `tests/test_lot18_reprint.py` ; tous les cas passent sans changer leur
  verdict. Ajouter les tests de la route en ligne qui manquent (404 d'un autre
  compte, 409 archivé, 422 identique, `Origin` refusé en 403 comme les autres
  écritures). `uv run ruff check .`, `uv run pytest` complet, CRAP du back sans
  fonction au-dessus de 30 (découper si besoin).
- **C1, pwa-offline.** Dans `frontend/src/offline/` : le constructeur
  `deckCardReprint` (`vtes/operations.ts`), l'application du type dans
  `vtes/overlay.ts` (sortie de l'`assertNever`), `REFERENCE_FIELDS` (`[DECK]`),
  une action du runtime (`reprintDeckCard(deck, line, target, part, count,
  transfers)`) qui range les transferts puis le changement en une transaction, et
  qui lève sans rien ranger si la ligne d'origine ne tient pas la part dans la
  projection ; le faux serveur des tests vitest, s'il doit connaître le type ; les
  libellés minimaux de l'écran Synchronisation (`features/sync/describeOperation.ts`,
  `useOperationLabels.ts`, qui ne compilent plus sans) et `features/share/shareModel.ts`
  si le compilateur le demande. Tests vitest : opération, projection (partie,
  totalité, fusion, refus qui rend la ligne), transaction rangée d'un bloc, rejeu.
  Confirmer C14 (pas de version Dexie).
- **D1, frontend-react.** La fonction pure du choix d'impression
  (`features/decks/reprint/`, nom libre) et sa table de cas : impressions de la
  collection en tête avec leurs libres tous rangements, puis, pour une part en
  proxy, chaque extension de la carte croisée avec chaque langue de `language`,
  l'impression de la ligne exclue (D7, Q2, Q4) ; le calcul des transferts (D3,
  Q1). Le contrôle « Changer d'impression » sous chaque rangée langue ×
  extension du détail d'une carte (`DeckComposition.tsx` et voisins), dans la
  ligne et sans feuille par-dessus : choix de la part si la ligne a des proxies
  et des possédés, stepper de 1 au nombre de la part, choix de l'impression,
  validation (D8) ; absent d'un deck archivé. Libellés de l'écran
  Synchronisation repris de C1. Tests vitest du plan et des composants, captures
  à 390 et 1440 px.
- **E1, qa-tests.** e2e contre le vrai back aux deux largeurs : proxies changés
  en partie puis en totalité, possédés changés vers une impression de « Non
  rangé » puis d'un classeur (transfert), fusion avec une ligne existante ; hors
  ligne, rechargement, retour du réseau, rejeu sans refus, deck et collection
  vérifiés ; un refus au rejeu (libres pris sur un autre appareil) qui laisse la
  ligne intacte. CRAP sans hausse aux deux couches, recensement des `data-testid`
  contre `docs/qa-baselines/testids-lot-17-cloture.txt`, suites complètes.
- **Clôture, orchestrateur.** `decisions.md` complété, `docs/roadmap.md`,
  `docs/README.md`, comptes de `CLAUDE.md` (vingt et une révisions, 78
  opérations sur 49 chemins), puis recette, journal et release hors de ce
  périmètre (D1).

## Questions pour l'utilisateur

Tranchées le 2026-12-13 : voir D10 à D13 dans [decisions.md](decisions.md), qui priment sur les propositions ci-dessous.

**Q1. D'où viennent les possédés qui manquent à « Non rangé ».** D3 dit « d'abord
Non rangé, puis un autre rangement ». Quand il en faut plusieurs, proposition : le
rangement qui a le plus d'exemplaires libres de cette impression d'abord (le
moins de transferts possible), à égalité dans l'ordre de la Collection. Variante :
l'ordre de la Collection seul, plus prévisible.

**Q2. Une impression qui n'a pas assez de libres pour le stepper.** D8 fait choisir
le nombre avant l'impression. Proposition : pour une part possédée, l'impression
reste dans la liste, grisée, avec « 2 libres », tant que le stepper demande plus ;
baisser le stepper la rend choisissable. Variante : la liste ne montre que les
impressions qui suffisent.

**Q3. Ce que montre le contrôle sur la ligne.** Proposition : un lien « Changer
d'impression » sous chaque rangée (possédés et proxies, depuis la relecture du
lot Import VDB, sont déjà deux rangées), qui déplie le contrôle dans la ligne ;
le choix de la part disparaît alors, la rangée disant déjà laquelle. D8 prévoyait
un choix de la part « quand la ligne a les deux » : à confirmer selon que le
contrôle vit sous la ligne ou sous chaque rangée.

**Q4. Quelles impressions « présentes en collection » pour une part en proxy.**
Proposition : toute impression dont la collection a au moins un exemplaire, même
s'ils sont tous joués ailleurs (le compteur dit alors « 0 libre »), pour pouvoir
aligner des proxies sur les cartes qu'on possède. Pour une part possédée, seules
celles qui ont au moins un libre.
