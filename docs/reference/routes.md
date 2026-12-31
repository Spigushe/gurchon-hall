# Routes de l'API

> Statut : référence, à mettre à jour à chaque changement de `contracts/openapi.json`
> Lot : tous, depuis le Lot 0
> Voir aussi : [contrat-api.md](contrat-api.md), [sync.md](sync.md), `contracts/openapi.json`

Suivi global des routes, tiré de `contracts/openapi.json` (contrat 1.2.2)
le 2026-11-28, puis complété au Lot 14 (contrat 2.0.0), au Lot 18 (v2.4.0), à l'étape A1 du Lot 14b (v2.5.0) et au Lot 19 (v2.6.0). Le contrat fait foi ; ce fichier sert à voir d'un coup d'œil ce qui
existe, qui y accède et depuis quand. Le comportement de chaque route (règles,
messages, en-têtes) est décrit dans [contrat-api.md](contrat-api.md) et, pour
`POST /sync`, dans [sync.md](sync.md).

**78 opérations sur 49 chemins** en v2.4.0 : 12 publiques, 1 à session
facultative (`POST /deconnexion`, qui répond 204 même sans session valide) et
65 sous session, dont `POST /langues`, réservée au rôle `admin`. Le Lot 14 a
ajouté les six opérations de `/inventaires`, `/inventaires/{inventory_id}` et
`POST /stock/transferts` (71 opérations sur 45 chemins en v1.2.2, 77 sur 48 en
v2.0.0) ; le Lot 18, `reprintDeckCard` sur un chemin neuf.

Au Lot 14b (v2.5.0, en production depuis le 2026-12-28), le contrat
passe à **84 opérations sur 52 chemins**, 71 sous session : les six opérations
des prêts, sous le préfixe neuf `/prets` (section « Prêts »). L'étape A2
(2026-12-21, D19 et D20) n'ajoute ni route ni code de réponse : elle change
des descriptions.

Au Lot 19 (v2.6.0, en production depuis le 2026-12-30) : **86 opérations
sur 54 chemins**, 73 sous session, avec `listTutorialProgress` et
`recordTutorialProgress` sur deux chemins neufs sous `/moi`.

With the interface languages (R24, not released yet): **87 operations on 55
paths**, 74 behind a session, with `setAccountLocale` on a new path under `/moi`.

Colonnes :

- **Accès** : « publique » se lit sans session ni cookie ; « session » rend 401
  sans session valide, et 404 (jamais 403) pour la ressource d'un autre compte.
- **Codes** : codes de réponse déclarés au contrat. Un 403 sur une écriture
  vient du contrôle d'origine (`Origin` hors de `BACKEND_CORS_ORIGINS`), sauf
  pour `POST /langues`, où il dit aussi un rôle insuffisant.
- **Depuis** : lot ou version qui a créé la route ; les évolutions de forme
  sont notées sous le tableau du domaine.

Tout préfixe de chemin de l'API figure aussi dans `API_ROUTE_PREFIXES`
(`frontend/src/offline/apiRoutes.ts`), pour que le service worker ne serve pas la
coquille à sa place. Une route nouvelle sous un préfixe nouveau doit l'y ajouter.

## Santé

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| GET | `/health` | `getHealth` | publique | 200 | Lot 0 |

## Compte et session

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| POST | `/inscription` | `signUp` | publique | 201, 403, 409, 422, 429 | Lot 6 |
| POST | `/connexion` | `logIn` | publique | 200, 401, 403, 422, 429 | Lot 6 |
| POST | `/deconnexion` | `logOut` | session facultative | 204, 403 | Lot 6 |
| GET | `/moi` | `readCurrentUser` | session | 200, 401 | Lot 6 |
| PATCH | `/moi` | `updateCurrentUser` | session | 200, 401, 403, 422 | v1.2.2 |
| PUT | `/moi/langue` | `setAccountLocale` | session | 200, 401, 403, 422 | R24 |
| POST | `/moi/mot-de-passe` | `changePassword` | session | 204, 401, 403, 422, 429 | Lot 12 |
| GET | `/moi/sessions` | `listSessions` | session | 200, 401 | Lot 12 |
| DELETE | `/moi/sessions` | `revokeOtherSessions` | session | 204, 401, 403 | Lot 12 |
| DELETE | `/moi/sessions/{session_id}` | `revokeSession` | session | 204, 401, 403, 404, 409, 422 | Lot 12 |
| GET | `/moi/export` | `exportAccount` | session | 200, 401 | Lot 12 |
| GET | `/moi/tutoriels` | `listTutorialProgress` | session | 200, 401 | Lot 19 |
| PUT | `/moi/tutoriels/{tutorial_key}` | `recordTutorialProgress` | session | 200, 401, 403, 409, 422 | Lot 19 |


Évolutions : `POST /connexion` accepte `identifier` (adresse ou nom d'utilisateur) depuis la v1.1.1, `email` restant accepté et marqué obsolète ; `GET /moi/export` est en `format_version` 3 depuis la v1.2.1 (comptes-rendus), et contient `display_name` depuis la v1.2.2 sans changement de `format_version`. R24: `POST /inscription` accepts an optional `locale`, and `locale` is in `UserRead` and in the export, again without changing `format_version`.

## Catalogue

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| GET | `/cartes` | `listCards` | publique | 200, 422 | Lot 2 |
| GET | `/cartes/{card_id}` | `getCard` | publique | 200, 404, 422 | Lot 2 |
| GET | `/extensions` | `listCardSets` | publique | 200 | Lot 4 |
| GET | `/bundles` | `listBundles` | publique | 200, 422 | Lot 2 |
| GET | `/bundles/{bundle_id}` | `getBundle` | publique | 200, 404, 422 | Lot 2 |
| POST | `/bundles/{bundle_id}/stock` | `depositBundle` | session | 200, 401, 403, 404, 409, 422 | Lot 2 |
| GET | `/langues` | `listLanguages` | publique | 200 | Lot 2 |
| POST | `/langues` | `createLanguage` | session, rôle `admin` | 201, 401, 403, 409, 422 | Lot 2 |


Évolutions : `GET /cartes` rend `CardSearchItem` depuis le lot Chercher et accepte le filtre `ids` depuis le Lot 13.

## Collection

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| GET | `/stock` | `listStock` | session | 200, 401, 422 | Lot 2 |
| POST | `/stock` | `createStockEntry` | session | 201, 401, 403, 404, 409, 422 | Lot 2 |
| GET | `/stock/{card_id}/{language_code}/{card_set_id}` | `getStockEntry` | session | 200, 401, 404, 422 | Lot 2 |
| PATCH | `/stock/{card_id}/{language_code}/{card_set_id}` | `updateStockEntry` | session | 200, 401, 403, 404, 409, 422 | Lot 2 |
| DELETE | `/stock/{card_id}/{language_code}/{card_set_id}` | `deleteStockEntry` | session | 204, 401, 403, 404, 409, 422 | Lot 2 |
| POST | `/stock/transferts` | `transferStock` | session | 200, 401, 403, 404, 409, 422 | Lot 14 |
| GET | `/inventaires` | `listInventories` | session | 200, 401 | Lot 14 |
| POST | `/inventaires` | `createInventory` | session | 201, 401, 403, 409, 422 | Lot 14 |
| GET | `/inventaires/{inventory_id}` | `getInventory` | session | 200, 401, 404, 422 | Lot 14 |
| PATCH | `/inventaires/{inventory_id}` | `updateInventory` | session | 200, 401, 403, 404, 409, 422 | Lot 14 |
| DELETE | `/inventaires/{inventory_id}` | `deleteInventory` | session | 200, 401, 403, 404, 409, 422 | Lot 14 |

Évolutions (Lot 14, étapes A1 et B1) : les entrées portent `inventory_id` en lecture ;
`GET /stock` accepte un filtre `inventory_id` et les trois routes par clé un
paramètre de requête `inventory_id` facultatif, « Non rangé » par défaut ;
`POST /stock` et `POST /bundles/{bundle_id}/stock` acceptent une `inventory`
facultative. Un rangement inconnu ou d'un autre compte rend 404 ; une
référence client en ligne rend 422 avant tout chargement. `DELETE /inventaires/{inventory_id}`
rend 200 avec ce qu'il a versé dans « Non rangé », pas 204.

## Prêts

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| GET | `/prets` | `listLoans` | session | 200, 401 | Lot 14b |
| POST | `/prets` | `createLoan` | session | 201, 401, 403, 404, 409, 422 | Lot 14b |
| GET | `/prets/{loan_id}` | `getLoan` | session | 200, 401, 404, 422 | Lot 14b |
| PATCH | `/prets/{loan_id}` | `updateLoan` | session | 200, 401, 403, 404, 409, 422 | Lot 14b |
| DELETE | `/prets/{loan_id}` | `deleteLoan` | session | 204, 401, 403, 404, 422 | Lot 14b |
| POST | `/prets/{loan_id}/retours` | `returnLoan` | session | 200, 401, 403, 404, 409, 422 | Lot 14b |

Contrat posé à l'étape A1 du Lot 14b (2026-12-17), service livré à l'étape B1
(`backend/app/services/loans.py`). `DELETE` ne déclare pas de 409 :
un prêt se supprime toujours (D11). `/prets` est dans `API_ROUTE_PREFIXES`.
Depuis l'étape A2 (D19, servie à l'étape B2), une ligne d'emprunt de
`createLoan` ou `updateLoan` peut nommer le deck qu'elle sert (409 si le deck
est archivé, supprimé ou sans assez de proxies de l'impression), et
`returnLoan` désigne une telle ligne par ce deck.

## Decks

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| GET | `/decks` | `listDecks` | session | 200, 401, 422 | Lot 2 |
| POST | `/decks` | `createDeck` | session | 201, 401, 403, 409, 422 | Lot 2 |
| GET | `/decks/{deck_id}` | `getDeck` | session | 200, 401, 404, 422 | Lot 2 |
| PATCH | `/decks/{deck_id}` | `updateDeck` | session | 200, 401, 403, 404, 409, 422 | Lot 2 |
| DELETE | `/decks/{deck_id}` | `deleteDeck` | session | 204, 401, 403, 404, 409, 422 | Lot 2 |
| GET | `/decks/{deck_id}/legalite` | `getDeckLegality` | session | 200, 401, 404, 409, 422 | Lot 2 |
| GET | `/decks/{deck_id}/versions` | `listDeckVersions` | session | 200, 401, 404, 422 | Lot 8 |
| GET | `/decks/{deck_id}/versions/{number}/legalite` | `getDeckVersionLegality` | session | 200, 401, 404, 422 | Lot 8 |
| POST | `/decks/{deck_id}/cartes` | `addDeckCard` | session | 201, 401, 403, 404, 409, 422 | Lot 2 |
| PATCH | `/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}` | `updateDeckCard` | session | 200, 401, 403, 404, 409, 422 | Lot 2 |
| DELETE | `/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}` | `removeDeckCard` | session | 204, 401, 403, 404, 409, 422 | Lot 2 |
| POST | `/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression` | `reprintDeckCard` | session | 200, 401, 403, 404, 409, 422 | Lot 18 |

## Pratique

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| GET | `/joueurs` | `listPlayers` | session | 200, 401, 422 | Lot 7 |
| POST | `/joueurs` | `createPlayer` | session | 201, 401, 403, 409, 422 | Lot 7 |
| GET | `/joueurs/{player_id}` | `getPlayer` | session | 200, 401, 404, 422 | Lot 7 |
| PATCH | `/joueurs/{player_id}` | `updatePlayer` | session | 200, 401, 403, 404, 409, 422 | Lot 7 |
| DELETE | `/joueurs/{player_id}` | `deletePlayer` | session | 204, 401, 403, 404, 409, 422 | Lot 7 |
| GET | `/lieux` | `listVenues` | session | 200, 401, 422 | Lot 7 |
| POST | `/lieux` | `createVenue` | session | 201, 401, 403, 409, 422 | Lot 7 |
| GET | `/lieux/{venue_id}` | `getVenue` | session | 200, 401, 404, 422 | Lot 7 |
| PATCH | `/lieux/{venue_id}` | `updateVenue` | session | 200, 401, 403, 404, 409, 422 | Lot 7 |
| DELETE | `/lieux/{venue_id}` | `deleteVenue` | session | 204, 401, 403, 404, 409, 422 | Lot 7 |
| GET | `/tournois` | `listTournaments` | session | 200, 401, 422 | Lot 7 |
| POST | `/tournois` | `createTournament` | session | 201, 401, 403, 404, 409, 422 | Lot 7 |
| GET | `/tournois/{tournament_id}` | `getTournament` | session | 200, 401, 404, 422 | Lot 7 |
| PATCH | `/tournois/{tournament_id}` | `updateTournament` | session | 200, 401, 403, 404, 409, 422 | Lot 7 |
| DELETE | `/tournois/{tournament_id}` | `deleteTournament` | session | 204, 401, 403, 404, 409, 422 | Lot 7 |
| GET | `/parties` | `listGames` | session | 200, 401, 422 | Lot 7 |
| POST | `/parties` | `createGame` | session | 201, 401, 403, 404, 409, 422 | Lot 7 |
| GET | `/parties/{game_id}` | `getGame` | session | 200, 401, 404, 422 | Lot 7 |
| PATCH | `/parties/{game_id}` | `updateGame` | session | 200, 401, 403, 404, 409, 422 | Lot 7 |
| DELETE | `/parties/{game_id}` | `deleteGame` | session | 204, 401, 403, 404, 409, 422 | Lot 7 |
| PUT | `/parties/{game_id}/participations` | `replaceGameParticipations` | session | 200, 401, 403, 404, 409, 422 | Lot 7 |


Évolutions : champs de deck adverse, versions jouées et `refreeze_decklists` depuis le Lot 8 ; champ `report` de `PATCH /tournois/{tournament_id}` depuis la v1.2.1, `include_my_notes` depuis la v1.2.2. Au Lot 14b (A1), `PlayerRead.loan_count`, et la suppression d'une personne qui a un prêt rend 409 (étape B1) ; une partie ou un tournoi de championnat qui joue un deck à carte prêtée rend 409 (D12, étape B1). À l'étape A2 (servi à l'étape B2), une partie de championnat dont le deck de ma ligne joue un proxy, ou un tournoi qui passe à un niveau de championnat avec un tel deck déjà joué, rend 409 aussi (D20, VEKN 4.5), sans code nouveau, sauf pour un tournoi déjà terminé (D22 : dernier jour strictement avant le jour UTC du serveur). Au Lot 20, champ facultatif `played_decklist` de `POST /parties`.

## Synchronisation

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| POST | `/sync` | `syncOperations` | session | 200, 401, 403, 422, 503 | Lot 3 |

Évolutions (Lot 14) : quatre types de plus au contrat
(`inventory.create`, `inventory.update`, `inventory.delete`, `stock.transfer`),
24 en tout, appliqués depuis l'étape B2 ([sync.md](sync.md), « Lot 14 »).
Lot 18 : `deck_card.reprint`, 25 en tout ([sync.md](sync.md), « Lot 18 »).
Lot 14b (A1, v2.5.0) : `loan.create`, `loan.update`, `loan.return`,
`loan.delete`, 29 en tout ([sync.md](sync.md), « Lot 14b ») ; aucun de plus à
l'étape A2.

Lot 19 : `tutorial.record`, 30 en tout ([sync.md](sync.md), « Lot 19 »).
R24: `account.set_locale`, 31 in all ([sync.md](sync.md), "Account language").

## VDB

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| GET | `/vdb/decks/{vdb_deck_id}` | `readVdbDeck` | session | 200, 401, 404, 422, 429, 502 | Lot 9 |


Limite `VDB_RATE_LIMIT`, 20 par minute et par IP par défaut. Premier appel sortant du serveur (`https://vdb.im/api/deck/<id>`).

## Partage

| Méthode | Chemin | `operationId` | Accès | Codes | Depuis |
| --- | --- | --- | --- | --- | --- |
| GET | `/decks/{deck_id}/partages` | `listDeckShares` | session | 200, 401, 404, 422 | Lot 13 |
| POST | `/decks/{deck_id}/partages` | `createDeckShare` | session | 201, 401, 403, 404, 409, 422 | Lot 13 |
| GET | `/moi/partages` | `listMyShares` | session | 200, 401 | Lot 13 |
| DELETE | `/moi/partages` | `purgeShares` | session | 200, 401, 403, 404, 409, 422 | Lot 13 |
| GET | `/listes/{token}` | `readSharedDecklist` | publique | 200, 404, 422, 429 | Lot 13 |
| GET | `/tournois/{tournament_id}/compte-rendu` | `readTournamentReport` | session | 200, 401, 404, 422 | Compte-rendu (v1.2.1) |
| PATCH | `/tournois/{tournament_id}/compte-rendu` | `updateTournamentReportSettings` | session | 200, 401, 403, 404, 409, 422 | Compte-rendu (v1.2.1) |
| GET | `/tournois/{tournament_id}/compte-rendu/versions/{number}` | `readTournamentReportVersion` | session | 200, 401, 404, 422 | Compte-rendu (v1.2.1) |
| POST | `/tournois/{tournament_id}/compte-rendu/lien` | `shareTournamentReport` | session | 200, 401, 403, 404, 409, 422 | Compte-rendu (v1.2.1) |
| DELETE | `/tournois/{tournament_id}/compte-rendu/lien` | `revokeTournamentReportLink` | session | 200, 401, 403, 404, 409, 422 | Compte-rendu (v1.2.1) |
| GET | `/moi/comptes-rendus` | `listMyTournamentReports` | session | 200, 401 | Compte-rendu (v1.2.1) |
| GET | `/comptes-rendus/{token}` | `readPublicTournamentReport` | publique | 200, 404, 422, 429 | Compte-rendu (v1.2.1) |
| GET | `/comptes-rendus/{token}/versions/{number}` | `readPublicTournamentReportVersion` | publique | 200, 404, 422, 429 | Compte-rendu (v1.2.1) |

Limites de débit par IP sur les routes publiques : `SHARED_LIST_RATE_LIMIT` (`/listes`) et `REPORT_RATE_LIMIT` (`/comptes-rendus`), 60 par minute par défaut. Réponses publiques en `Cache-Control: public, max-age=60` et `X-Robots-Tag: noindex`.
