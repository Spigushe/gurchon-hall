# Lot 17 : manques et assemblage (v2.3) : plan d'implémentation

> Statut : proposé le 2026-12-10, P2, P5, P6 et P8 à P10 tranchés le même jour (P5 et P9 contre la proposition) ; P1, P3, P4 et P7 suivent la proposition
> Lot : 17 (v2.3), placé avant le Lot 15 le 2026-12-09 (V11), en v2.3 depuis V12
> Voir aussi : [../../roadmap.md](../../roadmap.md), [../14c-import-vdb/plan.md](../14c-import-vdb/plan.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md), [../a-venir/inventaires-plan.md](../a-venir/inventaires-plan.md)

Statut : **proposé le 2026-12-10**, le jour de la mise en production de la
v2.2.0 (`main` à `6ff57e4`). **Tranché par l'utilisateur le même jour** : P2,
P6, P8 et P10 selon la proposition, P5 et P9 contre elle (voir chaque point).
P1, P3, P4 et P7 n'ont pas été posés et suivent la proposition, sauf objection.
Branche `lot-17-manques`, ouverte depuis `main` à `6ff57e4` le même jour.

## Portée

Trois sujets, fixés par la feuille de route (point 19) :

1. **La liste des manques** : ce que mes decks jouent en proxy, moins ce qui dort
   dans mes rangements, exportable en texte pour une commande en impression à la
   demande (POD).
2. **La checklist d'assemblage** imprimable : une case par exemplaire, et pour
   chaque carte le rangement où la prendre.
3. **Le renommage des statuts de deck** : `active` devient « Monté » (« Montés »
   pour l'onglet), `draft` devient « En préparation ». Libellés seuls, codes
   inchangés. Trois règles sont à trancher à cette occasion (P8 à P10).

Les deux premiers sujets remplacent deux skills Claude que l'utilisateur emploie
hors de l'application, `checklist-assemblage-vtes` et `manquantes-pod-vtes`. La
seconde lit une checklist cochée à la main pour en déduire ce qui manque ; dans
l'outil, le deck sait déjà ce qu'il joue en proxy, et la collection ce qui est
libre, donc rien n'est à cocher pour calculer les manques.

Ce que le lot ne fait pas : choisir le rangement d'un deck (Lot 15, v2.5 ; tout
deck puise encore dans « Non rangé »), les suggestions de decklists (v2.5), le
changement d'extension ou de langue d'une ligne en proxy (v2.4), le chapeau
d'analyse mécanique que la skill imprime en tête de checklist (il demanderait
d'écrire un texte sur les cartes ; voir P6).

## Ce que le code fait aujourd'hui

Un deck porte ses lignes par carte × langue × extension, chacune avec une
`quantity` et une `proxy_quantity` ; les exemplaires réels
(`quantity - proxy_quantity`) sont réservés dans le rangement du deck,
`deck.inventory_id`, « Non rangé » pour tous jusqu'au Lot 15. Un exemplaire
libre est une entrée de `card_copy` qu'aucun deck vivant du compte ne réserve.

Côté front, `availableStock` (`offline/vtes/stockLines.ts`) lit les
disponibilités sur la projection, file en attente comprise, et
`useDeckStockAvailability` les filtre par rangement. « Prendre au stock » (lot
Import VDB) accepte toute impression et toute langue de la carte, et range un
`stock.transfer` vers « Non rangé » quand les libres sont ailleurs.

Le catalogue connaît l'impression à la demande : krcg range ces impressions sous
l'extension `POD` (« Print on Demand »), qui couvre 1 059 cartes sur 4 212 dans
la base de développement. Une carte est donc disponible en POD si elle a une
`card_printing` sous cette extension. Reste à vérifier (A1) que le miroir hors
ligne du catalogue porte bien les impressions de chaque carte.

L'impression d'une page existe depuis la v1.2.1 : le compte-rendu de tournoi a sa
feuille de style `@media print` (`features/report/reportPrint.css`). L'export
d'un fichier texte existe pour les decks (`features/decks/export/exportFile.ts`).

Pour les statuts, les libellés vivent dans `frontend/src/labels.ts` et dans les
onglets de `DecksPage.tsx` (« Actifs », « Brouillons »). Le serveur refuse le
passage en `active` d'un deck illégal (`_ensure_can_activate`,
`services/decks.py`), « Mettre à jour depuis VDB » repasse le deck en brouillon,
et un brouillon réserve ses exemplaires réels comme un deck actif.

## Propositions à trancher

**P1. Où se calcule la liste.** Proposition : dans le front, en fonction pure
sur la projection hors ligne, comme `availableStock`. Ni route, ni champ de
contrat, ni type `/sync`, ni migration. La liste s'ouvre et s'exporte sans
réseau, et elle tient compte d'une saisie encore en file. Si A1 montre que le
miroir n'a pas les impressions des cartes, le statut POD s'affiche « inconnu »
hors ligne plutôt que d'ajouter une version Dexie pour ce seul besoin.

*Vérifié à A1 (2026-12-10).* Ni route, ni champ, ni type `/sync`, ni migration,
ni version Dexie. Le miroir porte les impressions : `cards.cardSetIds` (toutes
les extensions de la carte, POD compris, `GET /cartes`) et `cardSets.abbrev`
(`GET /extensions`). L'extension POD se reconnaît à son abréviation, pas à son
identifiant. Le statut n'est inconnu que sans miroir des extensions ou pour une
carte absente du miroir. Table de cas : `frontend/tests/fixtures/missing-cards-cases.json` ;
règles dans `docs/reference/regles-vtes.md`, sections « Manques » et
« Impression à la demande ».

**P2. Ce qui compte comme manque.** Proposition : on raisonne par carte, toutes
impressions et langues confondues, comme « Prendre au stock ». Pour chaque carte,
la somme des proxies des decks retenus, moins les exemplaires libres de la carte
dans tous les rangements. Les libres ne servent qu'une fois, même si plusieurs
decks jouent la carte. La page sépare deux parties :

- « À prendre dans la collection » : les proxies que des libres couvrent déjà,
  avec le rangement où ils sont et un lien vers « Prendre au stock » du deck ;
- « À commander » : le reste, ce qui manque vraiment.

*Tranché le 2026-12-10 : la proposition.* *Question de A1, tranchée le même
jour :* dans l'affichage par deck, les libres vont d'abord aux decks montés,
puis aux decks en préparation, chacun par nom.

**P3. Quels decks.** Proposition : par défaut, tous les decks non archivés qui
jouent au moins un proxy, montés ou en préparation, avec une case par deck pour
en retirer. La même lecture, limitée à un deck, s'ouvre depuis la page du deck
(« Ce qui manque »).

**P4. Le statut POD.** Proposition : « À commander » se découpe en « Disponible
en POD » d'abord, puis « Pas en POD », avec pour ces dernières les extensions où
la carte existe. Le statut vient du catalogue importé (extension `POD` de krcg) ;
la page rappelle de vérifier la carte sur DriveThruCards au moment de commander,
puisque le catalogue n'est à jour que de son dernier import. Le cas « selon
version » de la skill disparaît : chaque groupe et chaque version avancée d'un
vampire est une carte distincte du catalogue.

**P5. L'export.** Proposition : un texte « 3x Nom de la carte » en anglais (noms
du catalogue), une ligne par carte, la partie POD en tête, avec deux actions :
copier, et télécharger un `.txt` (comme l'export d'un deck). Pas de format propre
à DriveThruCards, qui n'en publie pas pour une commande groupée à notre
connaissance ; à confirmer par l'utilisateur.

*Tranché le 2026-12-10, contre la proposition : deux exports.* Une « liste de
recherche » avec toutes les cartes à commander, en POD ou non, et un export
« cartes disponibles en POD » avec les seules cartes POD. Même format de ligne
(« 3x Nom », noms anglais du catalogue) ; chacun se copie et se télécharge en
`.txt`. Les cartes « À prendre dans la collection » n'entrent dans aucun des
deux. *Question de A1, tranchée le 2026-12-10 :* un vampire s'exporte avec son
groupe (« 2x Dusk Warden (G2) »).

**P6. La checklist.** Proposition : une page par deck
(`#/decks/<clé>/checklist`), imprimée par la feuille de style du navigateur sur
une page A4 quand le deck tient dedans. En tête, le nom du deck et les effectifs
de crypte et de bibliothèque ; puis les sections du deck dans l'ordre des types
(convention de l'outil), en deux colonnes, chaque ligne avec quantité, nom et
une case par exemplaire, comme la skill. Ni compteur, ni pied de page, ni chapeau
d'analyse (les notes du deck peuvent tenir ce rôle si l'utilisateur le veut).

Pour le rangement : à côté des cases, une mention par part de la ligne. Les
exemplaires réels se prennent dans le rangement du deck (« Non rangé » jusqu'au
Lot 15). Les proxies portent « proxy » ; s'il existe des libres ailleurs, la
mention donne le rangement (« libre dans Classeur bleu : 2 ») et la page
propose, avant l'impression, de faire « Prendre au stock » pour que la
collection suive ce qui sortira du classeur.

*Tranché le 2026-12-10 : la proposition.*

**P7. Le renommage.** Proposition : « Monté » / « Montés » pour `active`, « En
préparation » pour `draft` (pluriel de l'onglet : « En préparation »), partout
où l'interface dit aujourd'hui « Actif », « Actifs », « Brouillon »,
« Brouillons » : onglets, badges, accueil (`home-drafts`), filtres du bilan si
le mot y paraît, messages d'erreur du serveur (« Un deck illégal ne peut pas
être actif »). Les codes, le contrat, les `data-testid` et la valeur
`filtre=actifs|brouillons` de l'adresse ne changent pas, pour ne casser ni un
lien enregistré ni un test. *Question de A1, tranchée le 2026-12-10 :* la
description de `DeckStatus` dans le contrat (« brouillon ou jouable ») reste
telle quelle, P7 ne change pas le contrat.

*Précisé par l'utilisateur le 2026-12-10* : le message de refus du serveur dit
« Un deck illégal ne devrait pas être monté : » suivi des motifs. La tournure est
voulue ; le passage en `active` reste refusé (409).

**P8. La légalité qui bloque le passage à « Monté ».** Proposition : la garder.
Un deck monté est prêt à jouer en physique, donc en tournoi : il doit être légal.
*Tranché le 2026-12-10 : la proposition.* *Question de A1, tranchée le même
jour :* rien de plus. Un deck monté peut devenir illégal par le deckbuilder ou un
bannissement ; la légalité ne bloque que le passage en `active`.

**P9. « Mettre à jour depuis VDB » qui repasse en préparation.** Proposition :
garder le retour en préparation quand la liste change. Après la mise à jour, le
paquet physique ne correspond plus à la liste, ce que dit justement « En
préparation ». Une mise à jour sans changement ne touche pas au statut.

*Tranché le 2026-12-10, contre la proposition.* La mise à jour garde le
formulaire de la v2.2, qui propose de prendre au stock ce qui entre ; elle ne
repasse plus le deck en préparation quand l'import est complet. Lecture retenue,
à confirmer par l'architecte en A1 : l'import est complet quand tout ce qui entre
est servi par la collection, sans nouveau proxy, et que la liste qui en sort est
légale (P8 : un deck monté illégal ne doit pas pouvoir exister). Sinon le deck
repasse en préparation comme aujourd'hui. Un deck qui jouait déjà des proxies
avant la mise à jour reste monté si la mise à jour n'en ajoute pas. Le serveur ne
change pas : c'est le patch de tête du runtime (`planDeckRefresh`) qui omet le
passage en `draft`.

*Précisé à A1, puis tranché le 2026-12-10 : le serveur tranche.* L'import est
complet quand aucune carte n'a plus de proxies après qu'avant, carte par carte,
impressions et langues confondues (le total du deck ne suffit pas). Le client ne
calcule pas la légalité. Une mise à jour d'un deck monté range toujours
`status: "draft"` en tête, comme aujourd'hui ; si l'import est complet, elle finit
par un `deck.update` vers `active`, en toute dernière opération, après le retrait
éventuel de l'autorisation de proxy et jamais fusionné avec lui. Le serveur
l'accepte si la liste est légale ; sinon le refus (`conflict`) reste visible dans
Synchronisation et le deck reste en préparation, ce que l'utilisateur accepte. Si
l'import n'est pas complet, pas de passage final. Un deck en préparation avant la
mise à jour n'est jamais monté par elle. Une prise refusée au rejeu laisse un
proxy : la liste reste légale, le passage final passe, le deck est monté avec ce
proxy. Table de cas de ce que le client range :
`frontend/tests/fixtures/deck-refresh-status-cases.json` ; tests `/sync` :
`backend/tests/test_lot17_refresh_status_sync.py` ; ordre des opérations dans
`docs/reference/sync.md`, section « Lot Import VDB ».

**P10. Un deck en préparation qui réserve ses exemplaires réels.** Proposition :
garder la réservation. La lever changerait la comptabilité du stock dans le
service et sa jumelle hors ligne, et deux decks en préparation pourraient alors
compter sur le même exemplaire ; or c'est justement en préparation qu'on
rassemble les cartes. *Tranché le 2026-12-10 : la proposition.*

## Découpage et délégation

Ordre contract-first, sur la branche `lot-17-manques`. Aucun commit sans le
« oui » de l'utilisateur, aucune action git sortante.

- **A0, orchestrateur.** P1 à P10 tranchés, branche ouverte, ce plan mis à jour.
- **A1, architecte-contrat.** Confirmer qu'aucun champ de contrat, route, type
  `/sync` ni migration n'est nécessaire (P1). Vérifier ce que le miroir hors
  ligne du catalogue porte des impressions (statut POD hors ligne). Écrire la
  table de cas du calcul des manques (P2, P3 : libres répartis une seule fois,
  impressions et langues confondues, file en attente comprise, deck archivé
  exclu). Mettre à jour les conventions de `docs/reference/regles-vtes.md`
  (manques, POD, libellés des statuts, statut après une mise à jour VDB) et le
  message d'erreur de `_ensure_can_activate` (P7). Pour P9, fixer la condition
  « import complet » en table de cas et écrire les tests pytest de `/sync` qui
  la fondent : mise à jour d'un deck `active` sans patch de statut, lignes
  servies en deux temps, prise refusée au rejeu (le deck reste alors monté avec
  un proxy : dire si c'est acceptable ou s'il faut un dernier patch).
- **A2, frontend-react.** La fonction pure des manques et ses tests sur la table
  de cas ; la page des manques (entrée depuis la liste des decks et depuis un
  deck), les deux exports (P5) ; la page de checklist et sa feuille d'impression
  (P6) ; le renommage (P7) ; le statut gardé par `planDeckRefresh` quand l'import
  est complet (P9). Tests vitest, captures à 390 et 1440 px, aperçu
  d'impression.
- **A3, pwa-offline.** Seulement si A1 montre un manque dans le miroir : sinon,
  vérifier que les deux pages s'ouvrent hors ligne sur l'app shell en cache.
- **A4, qa-tests.** e2e contre le vrai back aux deux largeurs : decks avec
  proxies, libres dans « Non rangé » et dans un classeur, liste des manques hors
  ligne, export copié, checklist ouverte et imprimée en PDF par Playwright ;
  renommage vérifié sur les onglets et l'accueil. CRAP sans hausse, recensement
  des `data-testid` contre
  `docs/qa-baselines/testids-lot-import-vdb-cloture.txt`, suites complètes.
- **A5, devops-deploiement.** Release v2.3.0 (versions, journal) et recette sur
  le staging.
- **Clôture, orchestrateur.** `decisions.md` du lot, `docs/roadmap.md`,
  `docs/README.md`, `docs/CHANGELOG.md`, état actuel de `CLAUDE.md`.
