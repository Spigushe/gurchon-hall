# Décisions : Lot 8, Analyse

> Statut : clos le 2026-11-13, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 8, Analyse
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 8 (P4 et P10 tranchées par l'utilisateur le 2026-11-07, les
autres le 2026-11-08 à l'étape A0, A9 le même jour après le handoff, précisions pour B1
le 2026-11-12 ; plan, livraisons par étape et écarts dans
`docs/lots/08-analyse/plan.md`, qui fait foi pour le détail, handoff dans
`docs/lots/08-analyse/handoff/LOT8.md`) :

- Versions coupées au jeu (P1, P2). Ni une copie par partie, qui aurait donné trois
  copies identiques pour trois rondes, ni une version à chaque modification du deck,
  inutilisable. Le serveur fige la liste quand il applique l'écriture d'une partie
  (`freeze_decklist`, `services/deck_versions.py`) : carte × quantité totale, sans
  langue, extension ni proxy, la dernière version reprise si la liste n'a pas changé.
  Un deck jamais joué n'a pas de version ; un deck supprimé se fige depuis
  `deleted_deck_card` ; un deck vide donne une version sans carte.
- Le serveur fige, pas le client (P3). Envoyer la liste dans l'opération aurait
  alourdi le contrat et fait valider une decklist par partie à partir d'un miroir
  peut-être en retard. Par `/sync`, l'ordre de la file fait l'ordre du gel : une partie
  saisie hors ligne puis le deck retouché arrivent dans cet ordre, et la partie garde la
  liste d'avant. Limite acceptée : sur deux appareils, c'est l'ordre d'arrivée au
  serveur qui décide. Le client ne fabrique jamais de version ; une partie en file
  affiche « liste figée à la synchronisation ».
- Une version par deck et par tournoi (P3, voulue par l'utilisateur, A9). La
  première partie figée qui joue un deck fixe sa version pour le tournoi entier, finale
  comprise, et une ronde 2 saisie avant la ronde 1 la fixe. La règle tient en base dans
  `tournament_deck_version`, qui dit aussi quelle partie a figé (« figée à la ronde 2 »
  du handoff, non déductible). Elle rend P12 (deux versions dans un tournoi mono-deck)
  sans objet. Une partie qui quitte un tournoi pour une amicale garde ses versions ; une
  partie qui entre dans un tournoi prend la version du tournoi, ou y fixe la sienne.
- **« Figer sur la liste actuelle » (P3)**, par `game.update` et le drapeau
  `refreeze_decklists` : seule correction possible, sur la liste courante uniquement,
  sans choix parmi les versions passées. En tournoi, elle refige toutes les parties qui
  jouent ce deck et touche leur `updated_at` pour que le miroir relise leurs tables,
  pas celui du tournoi. La confirmation annonce l'effet (« elle deviendra la v3 », « rien
  ne change ») en comparant la liste à la **dernière** version, comme le serveur, sur une
  table de cas commune aux deux (`backend/tests/fixtures/decklist_freeze_cases.json`) ;
  la première écriture comparait à la version jouée, écart trouvé et corrigé à l'étape E.
- Base de développement écrasée, pas migrée (P4, F0). L'application n'étant pas
  en ligne et la base ne contenant que de la recette, `backend/vtes.db` a été
  reconstruite à neuf à la tête le 2026-11-12 : aucune partie n'est antérieure au gel,
  et R13 n'a rien converti en réel.
- **Six archétypes fermés pour toute l'application (P5)**, contre la recommandation
  d'un texte libre : un texte se fragmente (« Ministry », « ministry bleed »), une liste
  fermée donne un axe d'analyse fiable. `deck.archetype` passe du texte libre à l'enum,
  formulaire à six puces. Libellés en anglais, vocabulaire des joueurs.
- **Adversaire non nommé (P6)** : une ligne sans joueur, montrée « Joueur non nommé »,
  pour noter « elle jouait Tremere » sans remplir le carnet de « Inconnu 1 ».
- **Positions de départ, jusqu'aux grandes proie et prédateur (P7, P8)**, déduites des
  sièges, sans rien stocker (§5). Proie et prédateur sont l'axe principal ; les deux
  positions éloignées viennent après, repliées (« Plus loin à la table »).
- **Jamais de pourcentage (P8)**, quel que soit le nombre de parties : « 6 GW sur 14
  parties ». Le modèle n'en produit aucun, même en interne, pour qu'un écran ne puisse
  pas en afficher ; les barres GW se dessinent en `flex-grow` à partir des comptes
  (confirmées par l'utilisateur le 2026-11-12). Pas de courbes dans le temps.
- Analyse côté client, hors ligne (P9). Fonctions pures sur le miroir
  (`features/analysis/analysisModel.ts` pour les positions, `bilanModel.ts` pour les
  filtres, axes et agrégats), en tables de petites fonctions sans `switch`. Pas de route
  `/analyse` : elle serait indisponible au club et ignorerait les parties en file.
- Navigation (P10). Troisième segment « Bilan » dans l'onglet Parties
  (`#/bilan`, `#/bilan?deck=<clé>`), sans sixième onglet ; encart « Résultats » d'un
  deck ; liste d'une version (`#/decks/<clé>/versions/<n>`, `DeckTables` en lecture
  seule, changements depuis la version précédente) ; bloc « Decks joués » du tournoi ;
  aucune dépendance de graphique.
- **Légalité d'une version à la date du tournoi (P11)**, en ligne seulement, en
  pastille dans « Decks joués » (« Légal le 24 octobre », « Illégal le 24 octobre ·
  bibliothèque 58/60 »). Le calcul est commun à `GET /decks/{id}/legalite`
  (`_legality_fields`).
- **Dexie version 7** : magasin `deckVersions` (`id, deckId`) ajouté sans changement de
  clé ; l'`upgrade` vide `cardDetails` pour y ajouter `clanId` (liste des clans du
  formulaire), ce qui rend le catalogue « incomplet » et déclenche sa relecture unique
  au retour du réseau, sans toucher `cards`. Les versions se relisent pour les seuls
  decks que désignent les parties ou les tournois du miroir, et une version déjà connue
  n'est jamais relue.
- **Polices d'icônes chargées au démarrage** (`components/glyphs/preloadGlyphFonts.ts`),
  défaut relevé à la vérification sur téléphone : en `http://` sur l'adresse du réseau
  local, sans service worker, un écran à icônes ouvert pour la première fois en mode
  avion montrait les lettres de la police de repli. Elles sont demandées tant que le
  réseau est là ; avec le service worker, le precache les sert.
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-lot8-cloture.txt`
  (563 littéraux statiques distincts, 475 à l'ouverture), aucun disparu.

Limites connues à la clôture du Lot 8 :

- **R13 jamais appliquée à une base réelle peuplée** : la base de développement a été
  reconstruite à neuf, si bien que la conversion des archétypes et la recréation de
  `participation` et `deck` ne sont éprouvées que par les tests d'aller-retour sur une
  base peuplée par les fixtures. À essayer sur copie avant la mise en production.
- **Deux appareils** : le gel suit l'ordre d'application sur le serveur, pas l'ordre
  de saisie entre appareils ; une partie saisie hors ligne sur le téléphone pendant que
  le deck change en ligne sur l'ordinateur prend la liste de l'ordinateur. Remède :
  « Figer sur la liste actuelle ».
- **Petits nombres** : le bilan ne pondère rien et n'affiche aucun pourcentage, mais
  quelques parties suffisent à faire un groupe ; le nombre de parties reste toujours
  écrit à côté.
- **Six archétypes seulement** : un deck à cheval se range sous un seul ; le nom de
  deck adverse, libre, garde la nuance sans entrer dans aucun axe.
- **Lectures du miroir** : le bilan relit toutes les parties et leurs tables, déjà
  lentes à charger sur un long carnet (limite du Lot 7) ; à mesurer au-delà de quelques
  centaines de parties.
- **Collision de numéro de version** entre deux écritures concurrentes en ligne : 409
  générique des parties (« La partie contredit des données existantes. »).
- **Vérification sur téléphone du 2026-11-13**, en `http://` sur le réseau local
  comme au lot Chercher : partie saisie en mode avion avec le deck de la proie, deck
  modifié ensuite, synchronisation, liste gardée et bilan correct. Le correctif des
  polices a été contrôlé dans Chromium sur la même adresse (polices chargées dès
  l'ouverture, sans service worker).
- **Écarts au handoff** gardés : pas de lien « Ouvrir ces parties dans la liste »
  (la liste des parties ne lit aucun filtre dans l'adresse) ; « Decks joués » au
  bureau en liste et non en tableau à quatre colonnes.
- **Tests de référence** : `backend/tests/test_lot8_freeze.py` (gel et règle du
  tournoi, table de cas commune), `test_sync_lot8.py`, `test_lot8_contract.py`,
  `test_lot8_version_legality.py`, section « Lot 8 » de `test_migrations.py` ; côté
  client `vtesLot8.test.ts`, `seatPositions.test.ts`, `bilanModel.test.ts`,
  `freezeModel.test.ts`, `deckVersionModel.test.ts`, `tests/unit/ui/gamesLot8.test.tsx`
  et `bilan.test.tsx` ; e2e `lot8-analyse` aux deux largeurs contre le vrai back (partie
  hors ligne puis deck retouché, liste figée ; bilan filtré sur un deck, avec sa proie et
  son prédateur).

## Annexe : historique de la base de développement

Recopié tel quel de l'en-tête de CLAUDE.md (« Avant de lancer Alembic ») le
2026-11-28. La révision qui y est dite « la tête » est celle du Lot 13 ; la base de
développement n'a pas été relevée depuis.

Cette base n'est pas versionnée. **Depuis le 2026-11-12 (F0 du Lot 8),
elle est repartie de zéro** : supprimée, montée par `upgrade head` à `ac6cda5ad252`
(R13), catalogue réimporté (4212 cartes), puis migrée pendant le Lot 9 à
`5f2b8e9d0c41` (R14, un `ADD COLUMN` sans conversion), et pendant le Lot 12 à
`c4e8a1f2d7b3` (R15, deux `ADD COLUMN`), puis pendant le Lot 13 à `dda2c510a2f2`
(R16, la tête, deux tables neuves). Elle ne contient plus que des données de
recette et deux comptes, le compte historique (`id = 1`) laissé non réclamé et un
compte créé par `manage_accounts.py create` (`id = 2`). Ce qui suit, jusqu'à la
réclamation du 2026-10-02, décrit l'ancienne base, et les sauvegardes `.bak` qu'il
cite n'ont plus d'usage (P4 de `docs/lots/08-analyse/plan.md`). Elle avait été reconstruite le 2026-09-29 à la révision `b7e41d0c9a52`,
avec le catalogue krcg importé (4149 cartes, 51 extensions, 113 produits), puis migrée
le même jour à `f3a91c47b2de`, puis le 2026-10-02 à `89695b77ef45` (Lot 6), puis le
2026-11-02 à `e2a7819dd4a2` (Lot 7 : R10 puis R11 en un seul `upgrade head`), puis
le 2026-11-05 à `8ab23342a26f` (la tête, lot Chercher, catalogue réimporté : 4212
cartes, 115 produits, une secte pour chacune des 1822 cartes de crypte, 382 exigences
de bibliothèque), chaque fois après un essai sur une copie ; les sauvegardes d'avant
migration sont conservées dans `backend/vtes.db.pre-lot6-20261002-201755.bak`,
`backend/vtes.db.lot-7-etape-e.bak` (à la révision du Lot 6) et
`backend/vtes.db.pre-lot-chercher-20261105.bak` (à la révision du Lot 7), le
rapport d'import du lot Chercher dans `backend/vtes.db.lot-chercher-import-20261105.json.bak`. Elle contient la vraie
collection de l'utilisateur : 28 entrées de stock, le deck « Banu Princes » et ses 20
lignes, toutes au compte historique (`user_account.id = 1`, rôle `admin`). Au Lot 6,
les disponibilités du stock ont été comparées ligne à ligne avant et après :
identiques. Au Lot 7, les 58 opérations du journal, le stock, les decks et le compte
ont été comparés ligne à ligne à la sauvegarde : identiques, avec un « Moi » pour
l'unique compte, `player`, `venue`, `tournament` et `game` en `AUTOINCREMENT`,
`foreign_key_check` vide et `integrity_check` à `ok`. S'y ajoutent depuis les saisies
de la vérification sur téléphone (deux lieux, un adversaire, un tournoi, deux parties,
soit 66 opérations au journal). Au lot Chercher, les treize tables privées ou de
référence non importées ont été comparées ligne à ligne avant et après migration et
réimport (`scripts/compare_db.py`) : identiques ; le second rejeu de l'import n'a
rien changé. Ce compte a été **réclamé par l'utilisateur le 2026-10-02**
(`manage_accounts.py claim-legacy`) : il porte désormais une vraie adresse, un nom et
un mot de passe, à la place de l'adresse provisoire
`compte-historique@gurchon-hall.invalid` et du mot de passe inutilisable posés par la
migration.
