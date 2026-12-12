# Lot 17 : manques et assemblage (v2.3) : plan d'implémentation

> Statut : proposé le 2026-12-10, P2, P5, P6 et P8 à P10 tranchés le même jour (P5 et P9 contre la proposition) ; P1, P3, P4 et P7 suivent la proposition ; portée revue le même jour (pages des manques retirées, POD dans la checklist, statut automatique P11) ; P12 revue et étendue pendant la recette ; **livré et mis en production le 2026-12-12** (v2.3.0, PR #93, tag sur `a362a1a`, recette du staging passée : [recette.md](recette.md), décisions : [decisions.md](decisions.md))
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

**Portée revue par l'utilisateur le 2026-12-10, après A2.** Le lot se recentre :

- la page générale des manques (`#/manques`) et la vue par deck
  (`#/manques?deck=<clé>`) sont retirées, avec leurs deux exports et les liens
  « Ce qui manque ». P2 à P5 ne valent plus que pour ce que la checklist en
  garde (exemplaires libres pour l'invite « Prendre au stock », statut POD) ;
- la checklist porte le statut POD : chaque ligne a, à gauche, « `<qté>x <nom>` »,
  et à droite « POD » si la carte existe en impression à la demande, une case
  grisée par exemplaire réel du deck, puis une case vide par proxy ; aucune autre
  mention (P6). *Précisé ensuite* : l'invite « Prendre au stock » est retirée de
  la checklist (l'action existe sur la page du deck) ; un proxy qu'un exemplaire
  libre de la collection pourrait remplacer a une case d'une couleur à part,
  entre les grisées et les vides, et une légende en bas de page explique les
  trois sortes de cases et « POD » ;
- le libellé « Monté » devient « Complet », et le statut devient automatique
  (P11) : un deck légal sans proxy est complet, tout autre deck est en
  préparation.

La checklist remplace donc seule les deux skills : ce qui manque à un deck se lit
sur ses cases vides, et la mention POD dit ce qui se commande.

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

*Tranché le 2026-12-10 : la proposition.* *Précisé le même jour après A2* : pas
d'icône ADV dans la checklist ; le libellé « (G5, Adv) » du nom suffit.
L'icône ADV des tableaux de deck est un correctif à part (commit `2138c2d`).
*Ajouté par l'utilisateur le même jour* : la checklist affiche les notes du deck,
sur environ cinq lignes, selon ce que l'impression permet. *Précisé ensuite* :
à l'impression, les notes sont facultatives ; si elles prennent trop de place,
elles sont coupées davantage, voire retirées, pour que la checklist tienne sur
une page. Les cases des
exemplaires déjà dans le deck (les réels de la ligne) sont grisées, à l'écran
et à l'impression ; celles des proxies restent à cocher. *Tranché ensuite* :
plus aucune mention à côté des cases (ni rangement, ni « proxy », ni « libre
dans … ») ; l'invite à « Prendre au stock » avant l'impression reste.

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

**P11. Un statut automatique.** *Décidé par l'utilisateur le 2026-12-10, après
A2.* Le bouton « Marquer monté / Repasser en préparation » de la page d'un deck
est retiré, avec la phrase « Seul un deck légal peut être marqué monté. ». Le
statut se déduit du deck : un deck légal qui ne joue aucun proxy est « Monté »,
tout autre deck est « En préparation ». Cette règle remplace le passage manuel,
et sans doute le mécanisme de P9 (passage en `draft` en tête, `activate` en
dernier) ainsi que le cas, accepté à A1, d'un deck monté qui garde un proxy
après une prise refusée. Restent à instruire par l'architecte (A1 bis) : où le
statut se calcule et quand (à chaque écriture ou à la lecture, le jour d'un
bannissement compris), ce que deviennent le champ `status` de `DeckUpdate` et les
`deck.update` déjà en file sur les appareils, et ce que l'écran affiche hors
ligne, la légalité n'ayant pas de jumelle côté client (P9).

*Tranché par l'utilisateur le même jour, sur quatre points :*

- le libellé « Monté » devient « Complet » (« Complets » pour l'onglet) ;
  `draft` reste « En préparation », les codes ne changent pas ;
- le mécanisme de P9 est remplacé par la règle : la mise à jour depuis VDB se
  contente de rapprocher les changements de la collection (formulaire de la
  v2.2), et le statut en découle ;
- la règle acceptée à A1, un deck monté qui garde un proxy après une prise
  refusée, est changée : ce deck est en préparation ;
- hors ligne, seuls des cas limites auraient besoin du statut juste après une
  écriture locale ; ils sont ignorés pour l'instant. L'appareil affiche le
  dernier statut connu du serveur jusqu'à la synchronisation (limite connue).

*Tranché ensuite* : le message de refus « Un deck illégal ne devrait pas être
monté » est supprimé ; aucun passage de statut n'est plus refusé pour
illégalité, le statut découlant de la règle.

*Conception de l'architecte (A1 bis, 2026-12-10).* À appliquer, sur les
décisions ci-dessus. Ses deux questions ont été tranchées le même jour : la
colonne est gardée sans usage (point 2), et la question de la liste des manques
est sans objet, ses pages ayant été retirées (commit `adaa570`).

**1. Dérivé à la lecture, pas stocké.** Le serveur calcule le statut chaque fois
qu'il rend un deck : `active` si le deck est légal aujourd'hui (jour UTC, mêmes
cinq règles que `GET /decks/{id}/legalite`, proxies comptés dans les effectifs)
et qu'aucune de ses lignes ne porte de proxy (somme des `proxy_quantity` nulle),
`draft` sinon. Un deck vide est illégal, donc en préparation. L'autorisation de
proxy (`proxy_allowed`) n'entre pas dans la règle : seules les lignes comptent.
La décision tient dans une fonction pure de `vtes_rules.py`
(`deck_is_complete(is_legal, proxy_count)`, nom indicatif), sans jumelle
TypeScript puisque le client lit la valeur du serveur.

Pourquoi pas une colonne recalculée à chaque écriture : le statut change aussi
sans aucune écriture. Une carte bannie à une date future (krcg porte la date
d'effet) ou une extension importée avant sa sortie (`legal_from`) fait basculer
un deck le jour dit, sans que rien ne soit écrit. Une colonne stockée demanderait
en plus un recalcul à chaque import du catalogue et une tâche quotidienne, soit
trois chemins à tenir pour obtenir ce que la lecture donne seule. Elle
demanderait aussi une migration de réalignement qui calcule la légalité, ce
qu'une révision Alembic ne doit pas faire en important le code de l'application.

Conséquences :

- Le jour d'un bannissement ou d'une entrée en légalité, le statut rendu par le
  serveur change au premier jour UTC concerné. L'appareil le voit au
  rafraîchissement suivant du miroir (`refreshDecks`, après une synchronisation
  ou à l'ouverture), pas avant.
- Lectures concernées : `GET /decks` (le filtre `status` s'applique après le
  calcul), `GET /decks/{id}`, les réponses de `POST /decks` et
  `PATCH /decks/{id}`, et l'export du compte (`ExportedDeck.status`). Le calcul
  d'une liste se fait en une requête (lignes et cartes de tous les decks listés),
  pas une par deck.
- Deck archivé : même règle, sans exception. Sa liste ne bouge plus, son statut ne
  change qu'à une date de bannissement ou de légalité. Les onglets « Complets » et
  « En préparation » ne listent pas les decks archivés (`state=active`), rien ne
  change donc dans la liste.
- Deck supprimé : même règle, calculée sur sa liste figée (`deleted_deck_card`) ;
  il n'est dans aucune liste, la valeur ne sert qu'à sa lecture par identifiant
  et à l'export.
- Plus aucun refus pour illégalité : `_ensure_can_activate` et son message
  disparaissent, avec le 409 de `POST` et `PATCH /decks` dans ce cas, et le
  `conflict` de `deck.create` et `deck.update` dans `/sync`. Les autres 409 de ces
  routes restent (archivé, proxies présents à l'interdiction, discriminants
  épuisés), donc `routes.md` ne change pas de codes.

**2. La colonne `deck.status` reste, ni lue ni écrite. Aucune révision.** Le
service n'écrit plus la colonne (les créations gardent la valeur par défaut,
`draft`) et ne la lit plus. Côté modèle, l'attribut ORM change de nom
(`legacy_status`, la colonne garde son nom en base) : un `model_validate` qui
lirait encore `deck.status` échoue au lieu de rendre une valeur périmée. Aucune
migration de réalignement : les decks de production prennent leur statut
calculé dès la mise en service. Aucun `downgrade` à écrire. Un retour du code à
la v2.2.0 retrouve dans la colonne les statuts manuels d'avant (valeurs que la
v2.2 sait lire), et `draft` pour les decks créés depuis.

Effet visible à la mise en service : un deck monté qui joue des proxies, ou devenu
illégal, passe « En préparation » ; un deck en préparation légal et sans proxy
passe « Complet ». A5 relève ces nombres sur une copie de la base de production
(`scripts/compare_db.py snapshot`, puis lecture de `GET /decks` sur la copie)
pour les annoncer avant la mise en service.

*Tranché le 2026-12-10 : la colonne est gardée sans usage, aucune migration
dans ce lot* (option a). Elle est documentée comme obsolète dans
`modele-donnees.md` et se retirera par une révision qui recréera `deck` pour une
autre raison. L'autre option, la retirer dès ce lot par une révision en mode
batch, demandait de recréer `deck` (cible de plusieurs FK composites) et un
`downgrade` qui remette `draft` partout.

**3. Contrat : `status` accepté et ignoré à l'écriture.** `DeckRead.status`
reste obligatoire, avec une description nouvelle (« calculé par le serveur à la
lecture : `active` (complet) si le deck est légal ce jour et ne joue aucun proxy,
`draft` (en préparation) sinon »). La description de `DeckStatus` (« brouillon ou
jouable ») change dans le même sens : P11 revient sur la réponse de A1 à P7.
`DeckCreate.status` et `DeckUpdate.status` restent dans les schémas, facultatifs,
marqués `deprecated` dans l'OpenAPI, et sans effet. Le filtre `status` de
`GET /decks` reste, sur la valeur calculée. `openapi.json` et `schema.d.ts` se
régénèrent ; les types TypeScript ne changent que par leurs commentaires.

Pourquoi ne pas retirer le champ (ce qui, avec `extra="forbid"`, rendrait un
422) ni le refuser (`conflict`) : des appareils peuvent avoir en file une
`deck.update` qui porte `status` à côté d'autres champs. La plus exposée est le
patch de tête d'une mise à jour depuis VDB de la v2.2
(`{proxy_allowed: true, status: "draft"}`). Un 422 la ferait isoler par la
bissection et refuser localement, l'autorisation de proxy serait perdue, et les
lignes en proxy de l'étape 3 seraient refusées après les retraits de l'étape 2 :
un deck amputé, contraire à l'acquis n° 3. Garder le champ dans le schéma garde
aussi l'empreinte (`exclude_unset`) : une opération appliquée avant la mise en
service, dont la réponse s'est perdue, revient en `replayed` et non en
`mismatched_replay`.

Le service retire `status` des changements **avant** tout autre contrôle. Une
`deck.update` qui ne porte que `status` est appliquée sans rien écrire, même sur
un deck archivé (aujourd'hui, elle y serait refusée en `conflict`) : rien ne se
perd, et l'écran Synchronisation n'a plus de refus à montrer pour elle. Une
ancienne demande de passage à `active` sur un deck illégal n'est plus refusée et
n'a plus d'effet. Le client cesse d'envoyer `status` dans les opérations neuves.
`sync.md` : une ligne v2.3.0 au journal (« aucune forme changée ; `status` de
`deck.create` et `deck.update` accepté et ignoré ; plus de refus pour
illégalité »), et la section « Lot Import VDB » revient à six étapes, sans
`status: "draft"` à l'étape 1. L'étape 7 n'est jamais sortie de cette branche :
aucune file de production n'en contient.

**4. Hors ligne.** Le miroir garde le statut rendu par le serveur au dernier
rafraîchissement, et la projection ne le modifie plus. `applyDeckUpdate`
n'applique plus `data.status` : une ancienne opération en file qui le porte
n'a plus d'effet sur le serveur, elle ne doit pas en avoir à l'écran. Un deck
créé hors ligne se lit « En préparation » jusqu'à son premier rafraîchissement.
La marque « en attente » du deck (`pending`) dit déjà que l'affichage peut
changer au retour du réseau. Limite connue : après une saisie hors ligne, le
statut affiché peut être faux jusqu'à la synchronisation, dans les deux sens (un
deck qui gagne son dernier exemplaire réel reste « En préparation », un deck rendu
illégal reste « Complet »). Une jumelle de légalité le corrigerait. Elle est
faisable (le miroir du catalogue porte catégorie, groupe, `bannedOn` et
`legalFrom`, et `cardLegality.ts` existe déjà), mais elle n'est pas faite :
c'est à l'utilisateur de rouvrir ce point s'il le souhaite.

**5. Ce qui change dans le travail déjà commité.**

Serveur :

- `backend/app/services/vtes_rules.py` : ajouter la fonction pure du statut.
- `backend/app/services/decks.py` : retirer `_ensure_can_activate` et ses deux
  appels ; retirer `status` des changements de `create_deck` et `update_deck`
  avant tout contrôle ; calculer le statut dans `list_decks` (filtre après
  calcul), `get_deck_detail` et les réponses de création et de modification.
  Mettre à jour le docstring du module (« Elle ne gate qu'une chose »).
- `backend/app/services/account_export.py` : statut calculé.
- `backend/app/models/collection.py` : attribut ORM renommé, colonne inchangée.
- `backend/app/models/enums.py`, `backend/app/schemas/collection.py`,
  `backend/app/routers/decks.py` : descriptions, `deprecated` sur les deux
  champs d'écriture.
- `contracts/openapi.json`, `frontend/src/api-client/schema.d.ts` : régénérés.

Tests serveur :

- `backend/tests/test_lot17_refresh_status_sync.py` : réécrit, pas supprimé.
  Les scénarios restent (mise à jour complète et légale, complète mais illégale,
  baisses seules, prise refusée, incomplète, proxies antérieurs), sans étape 7.
  Les attentes suivent la règle : la prise refusée donne un deck en préparation.
  S'y ajoutent l'ancienne forme en file (patch de tête avec `status: "draft"` et,
  pour mémoire, une étape 7), qui se rejoue sans refus, et le rejeu d'une
  opération déjà appliquée, qui revient en `replayed`.
- `backend/tests/test_deck_legality_audit.py` : les refus d'activation par règle
  de taille deviennent des statuts calculés, sans le message. Le jour
  d'un bannissement et celui d'une entrée en légalité s'y testent avec
  `frozen_today`, sans écriture.
- `backend/tests/test_sync_vtes_rules.py` : les bornes de taille par la file
  vérifient le statut calculé, plus aucun `conflict` ni message.
- À revoir pour les attentes de statut : `test_api_decks.py`,
  `test_sync_service.py`, `test_api_deck_lifecycle.py`,
  `test_deck_state_matrix.py`, `test_deck_acquisition.py`,
  `test_lot_import_vdb_sync.py`, `test_schemas_write.py`, `test_schemas_read.py`,
  `helpers.py`. `test_models_*` ne changent que par l'attribut renommé.
- Nouveaux : `GET /decks?status=` sur la valeur calculée ; deck archivé ; deck
  supprimé ; `deck.update` réduite à `status` sur un deck archivé, appliquée sans
  effet ; export du compte.

Client :

- `frontend/src/features/decks/import/deckRefreshStatus.ts`, son test
  `tests/unit/features/decks/import/deckRefreshStatus.test.ts` et la table de cas
  `frontend/tests/fixtures/deck-refresh-status-cases.json` : retirés.
- `frontend/src/features/decks/import/index.ts` : exports retirés.
- `frontend/src/features/decks/import/deckRefreshPlan.ts` : plus de `toDraft` ni
  de `status` dans le patch de tête. Le patch garde `proxy_allowed: true` quand
  des lignes écrites en portent (v2.2).
- `frontend/src/features/decks/vdb/DeckRefreshStep.tsx` : plus de
  `decideRefreshStatus` ni d'`activate`.
- `frontend/src/features/decks/vdb/deckRefreshModel.ts` (`refreshEffectText`) et
  `importSheetModel.ts` (`importEffectText`) : la phrase de statut devient la
  règle (« Le deck sera complet si sa liste est légale et sans proxy. »), au lieu
  de « repasse en préparation… » et « Il est créé en préparation ».
- `frontend/src/offline/vtes/deckWrites.ts` et `operations.ts` : `activate` et
  l'étape 7 retirés. L'étape 6 (retrait de l'autorisation de proxy) reste : c'est
  une décision de la v2.2, indépendante du statut.
- `frontend/src/offline/vtes/operations.ts` : plus de `status` dans les entrées
  de création et de modification d'un deck ;
  `features/decks/import/deckImportPlan.ts` et `features/share/duplicateModel.ts`
  ne l'envoient plus.
- `frontend/src/offline/vtes/overlay.ts` : `applyDeckUpdate` ignore
  `data.status` ; `applyDeckCreate` pose `draft`.
- `frontend/src/features/decks/DeckDetailPage.tsx` : bouton
  `deck-status-toggle` et phrase « Seul un deck légal peut être marqué monté »
  retirés ; le badge `deck-status` reste. *Fait (commit `630c04d`).*
- `frontend/src/features/decks/DeckLegalityDetails.tsx` : l'alerte
  `legality-active-illegal` et la note `legality-draft-note` ne correspondent
  plus à rien. À leur place, une explication du statut : pourquoi le deck est en
  préparation (liste illégale, avec les motifs déjà affichés, ou nombre de
  proxies). La phrase hors ligne cesse de parler d'un deck « monté ».
- `frontend/src/labels.ts`, `features/decks/DecksPage.tsx`,
  `features/home/HomePage.tsx` : « Complet » et « Complets ». Les compteurs de
  l'accueil restent, sur les mêmes `data-testid`.
- `frontend/src/features/games/GameForm.tsx` : le tri (complets d'abord) reste.
- `frontend/src/features/sync/describeOperation.ts` : « passage à monté » et
  « retour en préparation » deviennent une mention sans effet (« statut demandé,
  ignoré depuis la v2.3 »), pour une ancienne opération encore en file.
- `frontend/src/features/sync/correctable.ts`, `CorrectionForm.tsx`,
  `collectionCorrection.ts` : plus de correction du statut, plus rien à
  corriger sur ce champ.
- `frontend/src/features/missing/` et sa table de cas : sans objet, retirés avec
  les pages des manques (commit `adaa570`).
- Tests à revoir : `deckRefreshCombinations.test.ts`, `deckPlans.test.ts`,
  `vtesDeckServe.test.ts`, `ui/deckRefresh.test.tsx`, `ui/decks.test.tsx`, `ui/home.test.tsx`,
  `collectionCorrection.test.ts`, `lot14LabelsAndCorrections.test.ts`,
  `vtesReads.test.ts`, `vtesLot8.test.ts`, `deckLegalityVersion.test.ts`,
  `e2e-desktop-real/lot5c-symetrie.spec.ts`, `e2e-real/support/lot17.ts`, et les
  captures `visual-baseline/lot13-d2` et `lot13-d3` si le bouton y figure.
- Recensement des `data-testid` : `deck-status-toggle`, `legality-active-illegal`
  et `legality-draft-note` disparaissent. La référence se met à jour dans la PR,
  avec cette justification.

Documentation : `docs/reference/regles-vtes.md`, section « Statut d'un deck »
réécrite sur la règle (Complet / En préparation, calcul à la lecture, jour
d'un bannissement, limite hors ligne, plus aucun refus), section « Statut après
une mise à jour depuis VDB » retirée, et dans « Proxies » la phrase « un deck
intégralement joué en proxy […] peut être monté » corrigée (il reste légal, mais
en préparation) ; section « Manques » remplacée par « Checklist d'assemblage »
(parts réelles, libres, proxies ; libres de `freeCover`) et « POD » ajustée à la
checklist ; `sync.md`, comme dit au point 3, dans les sections « Lot 9 » et
« Lot Import VDB », et une section « Lot 17 » ; `contrat-api.md` (statut calculé,
`status` déprécié) ; `modele-donnees.md` (colonne gardée sans usage, attribut
`legacy_status`) ; `routes.md` inchangé (aucun code ne change). *Fait à l'étape
1, le 2026-12-10.* Restent P7, P8 et P9 de ce plan, renvoyés ici (clôture).

**6. Découpage, contract-first.**

1. **architecte-contrat** : la fonction pure `deck_status` et ses tests ; les
   schémas (descriptions, `deprecated`) ; `openapi.json` régénéré ; les docs de
   référence ci-dessus ; la réécriture de `test_lot17_refresh_status_sync.py`,
   de la partie « statut » de `test_deck_legality_audit.py` et de
   `test_sync_vtes_rules.py`, qui fondent le comportement attendu du service.
   *Fait le 2026-12-10.* 43 de ces tests sont rouges jusqu'à l'étape 2 ; ils
   passent tous contre une simulation jetable du service.
2. **backend-fastapi** : `decks.py` (calcul à la lecture en une requête par
   liste, `status` retiré avant tout contrôle, suppression de
   `_ensure_can_activate`), attribut ORM renommé `legacy_status`, export du
   compte, tests serveur listés au point 5.
3. **frontend-react** : `schema.d.ts` régénéré, mécanisme P9 retiré du
   formulaire de mise à jour, libellés « Complet » et « Complets »
   (`labels.ts`, `DecksPage.tsx`, accueil), explication du statut dans la
   légalité, écran Synchronisation, tests vitest. Le bouton est déjà retiré
   (`630c04d`).
4. **pwa-offline** : `overlay.ts`, `operations.ts`, `deckWrites.ts`, README de
   la couche offline. À vérifier par un test : une file écrite en v2.2 (création
   d'import avec `status: "draft"`, patch de tête de mise à jour, bascule
   manuelle) se rejoue sans perte et sans refus après la mise à jour, et
   l'affichage reste sur le dernier statut serveur jusqu'au rafraîchissement.
5. **qa-tests** : e2e aux deux largeurs (prise au stock du dernier proxy, deck qui
   passe « Complet » après synchronisation ; deck rendu illégal qui repasse « En
   préparation » ; mise à jour depuis VDB complète puis incomplète ; bascule de
   date figée côté serveur), recensement des `data-testid` avec les trois
   retraits justifiés, CRAP.
6. **devops-deploiement (A5)** : relevé, sur une copie de la production, des
   decks dont le statut change à la mise en service, avant la recette sur le
   staging.

*Question (2), sur la liste des manques : sans objet.* Les pages des manques et
leurs exports ont été retirés (commit `adaa570`) ; la checklist garde la lecture
des libres (`freeCover`) et le statut POD, sans ordre entre decks.

**P12. Un deck complet n'a ni checklist ni autorisation de proxy.** *Décidé par
l'utilisateur le 2026-12-11, après l'étape frontend de P11 (`ac7ffd0`).*

- Sur la page d'un deck complet, le bouton « Checklist d'assemblage » est
  masqué : le deck est déjà assemblé. *Étendu par l'utilisateur le 2026-12-12,
  pendant la recette (T11)* : le bouton est masqué dès que le deck ne joue
  aucun proxy, légal ou non, puisqu'il n'y a alors rien à assembler (un deck
  illégal sans proxy n'aurait que des cases grises).
- Dès qu'une écriture laisse un deck sans aucun proxy (deckbuilder, « Prendre au
  stock », mise à jour depuis VDB, import), l'autorisation de proxy est retirée
  en dernière opération de la même transaction, comme « Prendre au stock » le
  fait depuis la v2.2 (P4 du plan « Prendre au stock »). Le serveur ne change
  pas ; une prise refusée au rejeu laisse un proxy, et le retrait est alors
  refusé lui aussi. *Précisé le même jour* : le retrait n'a lieu que si
  l'écriture fait disparaître le dernier proxy d'un deck qui en jouait ; un deck
  neuf qui autorise les proxies et n'en a jamais eu garde son autorisation quand
  on y ajoute des cartes réelles.
- *Revu par l'utilisateur le 2026-12-12, pendant la recette (T9).* Un deck qui
  n'est pas légal garde son autorisation, même s'il perd son dernier proxy : on
  le construit encore. L'autorisation tombe quand une écriture de cartes rend le
  deck **complet** : il était « En préparation » avant l'écriture, et après il
  est légal le jour même et ne joue aucun proxy. Peu importe qu'il ait joué des
  proxies ou non : un deck neuf monté avec des cartes réelles perd aussi son
  autorisation le jour où il devient complet, ce qui remplace la précision
  ci-dessus. Recocher la case sur un deck déjà complet la garde : seul le
  passage de « En préparation » à « Complet » par une écriture de cartes la
  retire. Le retrait passe au **serveur**, seul à calculer la légalité : il
  l'applique à la même écriture, par `/sync` comme par les routes de cartes ;
  l'appareil n'envoie plus de retrait de lui-même. Hors ligne, la case reste
  cochée jusqu'à la synchronisation, comme le statut (limite de P11).
- Sur un deck complet, la mention « proxies autorisés » du sous-titre est
  masquée. La case « Proxies autorisés » du formulaire « Modifier » reste, pour
  pouvoir réautoriser les proxies (précisé par l'utilisateur le même jour).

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
- **A1 bis, P11 (statut automatique), le 2026-12-10.** Conception sous P11,
  point 6 : architecte-contrat (contrat, docs, tests ; fait), puis
  backend-fastapi, frontend-react, pwa-offline, qa-tests, et le relevé de A5.
  Remplace, pour le statut, ce que A1 et A2 avaient fait au titre de P9.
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
