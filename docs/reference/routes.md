# API routes

> Status: reference, to be updated at each change of `contracts/openapi.json`
> Lot: all, since Lot 0
> See also: [contrat-api.md](contrat-api.md), [sync.md](sync.md), `contracts/openapi.json`

Overall tracking of the routes, taken from `contracts/openapi.json` (contract 1.2.2)
on 2026-11-28, then completed at Lot 14 (contract 2.0.0), at Lot 18 (v2.4.0), at step A1 of Lot 14b (v2.5.0) and at Lot 19 (v2.6.0). The contract is authoritative; this file serves to see at a glance what
exists, who can access it and since when. The behaviour of each route (rules,
messages, headers) is described in [contrat-api.md](contrat-api.md) and, for
`POST /sync`, in [sync.md](sync.md).

**78 operations on 49 paths** in v2.4.0: 12 public, 1 with an optional
session (`POST /deconnexion`, which answers 204 even without a valid session) and
65 behind a session, including `POST /langues`, reserved for the `admin` role. Lot 14
added the six operations of `/inventaires`, `/inventaires/{inventory_id}` and
`POST /stock/transferts` (71 operations on 45 paths in v1.2.2, 77 on 48 in
v2.0.0); Lot 18, `reprintDeckCard` on a new path.

At Lot 14b (v2.5.0, in production since 2026-12-28), the contract
goes to **84 operations on 52 paths**, 71 behind a session: the six loan
operations, under the new `/prets` prefix (section “Loans”). Step A2
(2026-12-21, D19 and D20) adds neither route nor response code: it changes
descriptions.

At Lot 19 (v2.6.0, in production since 2026-12-30): **86 operations
on 54 paths**, 73 behind a session, with `listTutorialProgress` and
`recordTutorialProgress` on two new paths under `/moi`.

With the interface languages (Lot 21, v2.8.0, R24, in production since 2026-12-31): **88 operations on 56
paths**, 75 behind a session, with `setAccountLocale` and `setAccountCardLanguage`
on two new paths under `/moi`.

With the card scan (Lot 22, v2.9.0, R25 and R26, in production since 2027-01-01): **103 operations on 68
paths**, 88 behind a session, with `/scans`, `/etude`, `PUT /moi/partage-scans` and, public,
`GET /cartes/promos/{file_name}` and `GET /cartes/version`. There is no
scan without an account.

With the card scan for decks and loans (Lot 23, v2.10.0, R27, in preparation): **109 operations on 73
paths**, 94 behind a session, with three answers under `/scans/{scan_id}/validation` and
`/prets/preparations`.

Columns:

- **Access**: “public” is read without session or cookie; “session” gives 401
  without a valid session, and 404 (never 403) for another account's resource.
- **Codes**: response codes declared in the contract. A 403 on a write
  comes from the origin check (`Origin` outside `BACKEND_CORS_ORIGINS`), except
  for `POST /langues` and `/etude`, where it also means an insufficient role.
- **Since**: lot or version that created the route; changes of shape
  are noted under the table of the domain.

Every path prefix of the API is also listed in `API_ROUTE_PREFIXES`
(`frontend/src/offline/apiRoutes.ts`), so that the service worker does not serve the
shell in its place. A new route under a new prefix must add it there.

## Health

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| GET | `/health` | `getHealth` | public | 200 | Lot 0 |

## Account and session

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| POST | `/inscription` | `signUp` | public | 201, 403, 409, 422, 429 | Lot 6 |
| POST | `/connexion` | `logIn` | public | 200, 401, 403, 422, 429 | Lot 6 |
| POST | `/deconnexion` | `logOut` | optional session | 204, 403 | Lot 6 |
| GET | `/moi` | `readCurrentUser` | session | 200, 401 | Lot 6 |
| PATCH | `/moi` | `updateCurrentUser` | session | 200, 401, 403, 422 | v1.2.2 |
| PUT | `/moi/langue` | `setAccountLocale` | session | 200, 401, 403, 422 | R24 |
| PUT | `/moi/langue-cartes` | `setAccountCardLanguage` | session | 200, 401, 403, 404, 422 | R24 |
| PUT | `/moi/partage-scans` | `setAccountScanSharing` | session | 200, 401, 403, 422 | Lot 22 |
| POST | `/moi/mot-de-passe` | `changePassword` | session | 204, 401, 403, 422, 429 | Lot 12 |
| GET | `/moi/sessions` | `listSessions` | session | 200, 401 | Lot 12 |
| DELETE | `/moi/sessions` | `revokeOtherSessions` | session | 204, 401, 403 | Lot 12 |
| DELETE | `/moi/sessions/{session_id}` | `revokeSession` | session | 204, 401, 403, 404, 409, 422 | Lot 12 |
| GET | `/moi/export` | `exportAccount` | session | 200, 401 | Lot 12 |
| GET | `/moi/tutoriels` | `listTutorialProgress` | session | 200, 401 | Lot 19 |
| PUT | `/moi/tutoriels/{tutorial_key}` | `recordTutorialProgress` | session | 200, 401, 403, 409, 422 | Lot 19 |


Changes: `POST /connexion` accepts `identifier` (email address or username) since v1.1.1, `email` still being accepted and marked obsolete; `GET /moi/export` has been at `format_version` 3 since v1.2.1 (reports), and has contained `display_name` since v1.2.2 without a change of `format_version`. R24: `POST /inscription` accepts an optional `locale`, and `locale` and `card_language` are in `UserRead` and in the export, again without changing `format_version`.

## Catalogue

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| GET | `/cartes` | `listCards` | public | 200, 422 | Lot 2 |
| GET | `/cartes/version` | `getCatalogVersion` | public | 200 | Lot 22 |
| GET | `/cartes/{card_id}` | `getCard` | public | 200, 404, 422 | Lot 2 |
| GET | `/cartes/promos/{file_name}` | `getPromoImage` | public | 200, 404, 422 | Lot 22 |
| GET | `/extensions` | `listCardSets` | public | 200 | Lot 4 |
| GET | `/bundles` | `listBundles` | public | 200, 422 | Lot 2 |
| GET | `/bundles/{bundle_id}` | `getBundle` | public | 200, 404, 422 | Lot 2 |
| POST | `/bundles/{bundle_id}/stock` | `depositBundle` | session | 200, 401, 403, 404, 409, 422 | Lot 2 |
| GET | `/langues` | `listLanguages` | public | 200 | Lot 2 |
| POST | `/langues` | `createLanguage` | session, `admin` role | 201, 401, 403, 409, 422 | Lot 2 |


Changes: `GET /cartes` returns `CardSearchItem` since the Search lot and has accepted the `ids` filter since Lot 13.

## Collection

| Method | Path | `operationId` | Access | Codes | Since |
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

Changes (Lot 14, steps A1 and B1): entries carry `inventory_id` on read;
`GET /stock` accepts an `inventory_id` filter and the three keyed routes an
optional `inventory_id` query parameter, “Unsorted” by default;
`POST /stock` and `POST /bundles/{bundle_id}/stock` accept an optional
`inventory`. An unknown storage place or one of another account gives 404; a
client reference online gives 422 before any loading. `DELETE /inventaires/{inventory_id}`
returns 200 with what it moved into “Unsorted”, not 204.

## Loans

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| GET | `/prets` | `listLoans` | session | 200, 401 | Lot 14b |
| POST | `/prets` | `createLoan` | session | 201, 401, 403, 404, 409, 422 | Lot 14b |
| GET | `/prets/{loan_id}` | `getLoan` | session | 200, 401, 404, 422 | Lot 14b |
| PATCH | `/prets/{loan_id}` | `updateLoan` | session | 200, 401, 403, 404, 409, 422 | Lot 14b |
| DELETE | `/prets/{loan_id}` | `deleteLoan` | session | 204, 401, 403, 404, 422 | Lot 14b |
| POST | `/prets/{loan_id}/retours` | `returnLoan` | session | 200, 401, 403, 404, 409, 422 | Lot 14b |
| GET | `/prets/preparations` | `listLoanDrafts` | session | 200, 401 | Lot 23 |
| PUT | `/prets/preparations/{draft_id}` | `saveLoanDraft` | session | 200, 401, 403, 404, 409, 422 | Lot 23 |
| DELETE | `/prets/preparations/{draft_id}` | `deleteLoanDraft` | session | 204, 401, 403, 422 | Lot 23 |

Contract laid down at step A1 of Lot 14b (2026-12-17), service delivered at step B1
(`backend/app/services/loans.py`). `DELETE` declares no 409:
a loan can always be deleted (D11). `/prets` is in `API_ROUTE_PREFIXES`.
Since step A2 (D19, served at step B2), a borrowing line of
`createLoan` or `updateLoan` can name the deck it serves (409 if the deck
is archived, deleted or has not enough proxies of the printing), and
`returnLoan` designates such a line by that deck.

## Decks

| Method | Path | `operationId` | Access | Codes | Since |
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

## Play

| Method | Path | `operationId` | Access | Codes | Since |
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


Changes: opposing deck fields, played versions and `refreeze_decklists` since Lot 8; `report` field of `PATCH /tournois/{tournament_id}` since v1.2.1, `include_my_notes` since v1.2.2. At Lot 14b (A1), `PlayerRead.loan_count`, and deleting a person who has a loan gives 409 (step B1); a championship game or tournament that plays a deck with a lent card gives 409 (D12, step B1). At step A2 (served at step B2), a championship game in which the deck of my row plays a proxy, or a tournament that moves to a championship level with such a deck already played, also gives 409 (D20, VEKN 4.5), with no new code, except for a tournament already over (D22: last day strictly before the server's UTC day). At Lot 20, optional `played_decklist` field of `POST /parties`.

## Scans waiting for validation

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| GET | `/scans` | `listScans` | session | 200, 401, 422 | Lot 22 (`scope`: Lot 23) |
| PUT | `/scans/{scan_id}` | `sendScan` | session | 200, 401, 403, 404, 409, 422, 507 | Lot 22 (`target`, `sure`, 404: Lot 23) |
| DELETE | `/scans/{scan_id}` | `deleteScan` | session | 204, 401, 403, 422 | Lot 22 |
| GET | `/scans/{scan_id}/image` | `readScanImage` | session | 200, 401, 404, 422 | Lot 22 |
| POST | `/scans/{scan_id}/validation` | `confirmScan` | session | 200, 401, 403, 404, 409, 422 | Lot 22 |
| POST | `/scans/{scan_id}/validation/deck` | `confirmScanForDeck` | session | 200, 401, 403, 404, 409, 422 | Lot 23 |
| POST | `/scans/{scan_id}/validation/pret` | `confirmScanForLoan` | session | 200, 401, 403, 404, 409, 422 | Lot 23 |
| POST | `/scans/{scan_id}/validation/retour` | `confirmScanReturn` | session | 200, 401, 403, 404, 409, 422 | Lot 23 |

Offline, a scan is validated or discarded by `scan.confirm` and `scan.delete` ([sync.md](sync.md), "Card scan"). The photo itself is sent by `PUT /scans/{scan_id}`, outside the queue.

## Study set of the card scan

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| GET | `/etude/photos` | `listStudyPhotos` | `tester` or `admin` | 200, 401, 403, 422 | Lot 22 |
| PUT | `/etude/photos/{photo_id}` | `addStudyPhoto` | `tester` or `admin` | 200, 401, 403, 404, 409, 422, 507 | Lot 22 |
| PATCH | `/etude/photos/{photo_id}` | `updateStudyPhoto` | `tester` or `admin` | 200, 401, 403, 404, 422 | Lot 22 |
| DELETE | `/etude/photos/{photo_id}` | `deleteStudyPhoto` | `tester` or `admin` | 204, 401, 403, 404, 422 | Lot 22 |
| GET | `/etude/photos/{photo_id}/image` | `readStudyPhotoImage` | `tester` or `admin` | 200, 401, 403, 404, 422 | Lot 22 |
| GET | `/etude/bancs` | `listStudyBenches` | `tester` or `admin` | 200, 401, 403 | Lot 22 |
| GET | `/etude/bancs/{name}/etiquettes` | `listStudyBenchLabels` | `admin` | 200, 401, 403, 404, 422 | Lot 22 |

A tester sees and changes their own photos only; another one's gives 404. An administrator sees them all.

## Sync

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| POST | `/sync` | `syncOperations` | session | 200, 401, 403, 422, 503 | Lot 3 |

Changes (Lot 14): four more types in the contract
(`inventory.create`, `inventory.update`, `inventory.delete`, `stock.transfer`),
24 in all, applied since step B2 ([sync.md](sync.md), “Lot 14”).
Lot 18: `deck_card.reprint`, 25 in all ([sync.md](sync.md), “Lot 18”).
Lot 14b (A1, v2.5.0): `loan.create`, `loan.update`, `loan.return`,
`loan.delete`, 29 in all ([sync.md](sync.md), “Lot 14b”); none more at
step A2.

Lot 19: `tutorial.record`, 30 in all ([sync.md](sync.md), “Lot 19”).
R24: `account.set_locale` and `account.set_card_language`, 32 in all ([sync.md](sync.md), "Account language").
Lot 22: `scan.confirm`, `scan.delete` and `account.set_scan_sharing`, 35 in all ([sync.md](sync.md), "Card scan").
Lot 23 (A1, in preparation): `scan.confirm_deck`, `scan.confirm_loan`, `scan.confirm_return`, `loan_draft.save` and
`loan_draft.delete`, 40 in all ([sync.md](sync.md), "Card scan for decks and loans").

## VDB

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| GET | `/vdb/decks/{vdb_deck_id}` | `readVdbDeck` | session | 200, 401, 404, 422, 429, 502 | Lot 9 |


`VDB_RATE_LIMIT` limit, 20 per minute per IP by default. First outbound call of the server (`https://vdb.im/api/deck/<id>`).

## Sharing

| Method | Path | `operationId` | Access | Codes | Since |
| --- | --- | --- | --- | --- | --- |
| GET | `/decks/{deck_id}/partages` | `listDeckShares` | session | 200, 401, 404, 422 | Lot 13 |
| POST | `/decks/{deck_id}/partages` | `createDeckShare` | session | 201, 401, 403, 404, 409, 422 | Lot 13 |
| GET | `/moi/partages` | `listMyShares` | session | 200, 401 | Lot 13 |
| DELETE | `/moi/partages` | `purgeShares` | session | 200, 401, 403, 404, 409, 422 | Lot 13 |
| GET | `/listes/{token}` | `readSharedDecklist` | public | 200, 404, 422, 429 | Lot 13 |
| GET | `/tournois/{tournament_id}/compte-rendu` | `readTournamentReport` | session | 200, 401, 404, 422 | Report (v1.2.1) |
| PATCH | `/tournois/{tournament_id}/compte-rendu` | `updateTournamentReportSettings` | session | 200, 401, 403, 404, 409, 422 | Report (v1.2.1) |
| GET | `/tournois/{tournament_id}/compte-rendu/versions/{number}` | `readTournamentReportVersion` | session | 200, 401, 404, 422 | Report (v1.2.1) |
| POST | `/tournois/{tournament_id}/compte-rendu/lien` | `shareTournamentReport` | session | 200, 401, 403, 404, 409, 422 | Report (v1.2.1) |
| DELETE | `/tournois/{tournament_id}/compte-rendu/lien` | `revokeTournamentReportLink` | session | 200, 401, 403, 404, 409, 422 | Report (v1.2.1) |
| GET | `/moi/comptes-rendus` | `listMyTournamentReports` | session | 200, 401 | Report (v1.2.1) |
| GET | `/comptes-rendus/{token}` | `readPublicTournamentReport` | public | 200, 404, 422, 429 | Report (v1.2.1) |
| GET | `/comptes-rendus/{token}/versions/{number}` | `readPublicTournamentReportVersion` | public | 200, 404, 422, 429 | Report (v1.2.1) |

Per-IP rate limits on the public routes: `SHARED_LIST_RATE_LIMIT` (`/listes`) and `REPORT_RATE_LIMIT` (`/comptes-rendus`), 60 per minute by default. Public responses with `Cache-Control: public, max-age=60` and `X-Robots-Tag: noindex`.
