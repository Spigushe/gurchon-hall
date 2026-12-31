# Contrat d'API

> Statut : référence, état en v2.6.0, en production depuis le 2026-12-30 (86 opérations sur 54 chemins, avec les deux routes des tutoriels du Lot 19 ; 84 sur 52 en v2.5.1, `base_lines` facultatif ajouté à `LoanUpdate` en v2.5.1 (D37) ; posées à l'étape A1 du Lot 14b le 2026-12-17, inchangées par l'étape A2 le 2026-12-21 ; 78 sur 49 en v2.4.0)
> Lot : contrat posé au Lot 1, conventions au Lot 2, puis chaque lot qui ajoute une route
> Voir aussi : [routes.md](routes.md) (suivi route par route), [sync.md](sync.md), [modele-donnees.md](modele-donnees.md), CLAUDE.md §7, `contracts/openapi.json`

Le **contrat OpenAPI est la source de vérité** partagée entre le front et le back :
schémas Pydantic v2 → `contracts/openapi.json` (généré par
`backend/scripts/export_openapi.py`, `--check` en CI) → client TypeScript typé
(`npm run generate:client`, `frontend/src/api-client/`). Aucun type d'API n'est
réécrit à la main côté front. Toute évolution passe par l'agent
**architecte-contrat** avant l'implémentation.

Chemins en français, sans préfixe `/api`, `operationId` en anglais camelCase. Tout
préfixe de chemin figure dans `API_ROUTE_PREFIXES` (`frontend/src/offline/apiRoutes.ts`),
hors precache et hors fallback de navigation du service worker.

**Interface languages, not released yet (R24).** The contract reaches 87 operations
on 55 paths, with `PUT /moi/langue`. Errors gain a machine-readable part (see
"Erreurs"). Every change is additive: a v2.7 client keeps working.

## Routes

Accès, codes déclarés et lot d'origine de chaque opération : [routes.md](routes.md).
Rôle de chacune :

| Route | Rôle |
| --- | --- |
| `POST /inscription` (`signUp`) | Lot 6. Crée un compte (`email`, `username`, `password`), actif aussitôt, rôle `user` posé par le serveur (un `role` envoyé rend 422, comme tout champ inconnu), et ouvre la session : 201 `UserRead` + `Set-Cookie` ; 409 adresse ou nom déjà pris ; 429 + `Retry-After` |
| `POST /connexion` (`logIn`) | Lot 6. Ouvre une session : 200 `UserRead` + `Set-Cookie` ; 401 unique pour un identifiant inconnu et un mauvais mot de passe ; 429 + `Retry-After`. Depuis le correctif du 2026-11-21, `identifier` porte l'adresse ou le nom d'utilisateur (« @ » ou non) ; `email`, obsolète, reste accepté pour une coquille v1.1.0 ; exactement l'un des deux (422 sinon) |
| `POST /deconnexion` (`logOut`) | Lot 6. Supprime la session courante et efface le cookie ; 204 toujours, même sans session valide |
| `GET /moi` (`readCurrentUser`) | Lot 6. Compte de la session (`UserRead` : `id`, `email`, `username`, `role`, `created_at`, et `display_name` depuis la v1.2.2) ; 401 sans session |
| `PATCH /moi` (`updateCurrentUser`) | v1.2.2. Règle le nom à afficher dans les comptes-rendus (`UserUpdate` : `display_name`, rogné, 64 caractères au plus, une seule ligne, vide ou `null` l'efface, omis ne change rien) ; rend `UserRead` ; 422 pour un caractère de contrôle ou un champ inconnu ; en ligne seulement, hors `/sync` |
| `PUT /moi/langue` (`setAccountLocale`) | R24. Stores the interface language of the account (`LocaleWrite`: `locale`, one of `en`, `fr`, `es`, `de`, `pt-BR`; anything else, null included, is a 422) and returns `UserRead`. The last write wins; the current value changes nothing. `locale` is also in the `UserRead` of `GET /moi`, sign-up and login (null until chosen), in the account of `GET /moi/export` (`format_version` unchanged), and optional in the body of `POST /inscription`. Offline equivalent: `account.set_locale` ([sync.md](sync.md), "Account language") |
| `POST /moi/mot-de-passe` (`changePassword`) | Lot 12. `current_password`, `new_password` (règles de l'inscription) ; 204 ; rehache et ferme les autres sessions du compte, la courante gardée, en une transaction ; **422** « Mot de passe actuel incorrect. » sur `current_password`, jamais 401 ; 429 + `Retry-After` au-delà de `PASSWORD_CHANGE_RATE_LIMIT` (5 par minute). Ordre : 401, 422, 429 |
| `GET /moi/sessions` (`listSessions`) | Lot 12. Sessions non expirées du compte (`SessionRead` : `id`, `created_at`, `last_used_at`, `expires_at`, `user_agent`, `current`), la courante en tête puis par dernière utilisation décroissante |
| `DELETE /moi/sessions/{session_id}` (`revokeSession`) | Lot 12. 204 ; 404 « Session N introuvable. » pour une session inconnue, expirée ou d'un autre compte ; **409 pour la session courante**, qui se ferme par la déconnexion (seule à purger la base locale) |
| `DELETE /moi/sessions` (`revokeOtherSessions`) | Lot 12. 204 ; ferme toutes les sessions sauf la courante, idempotente |
| `GET /moi/export` (`exportAccount`) | Lot 12. `AccountExport` en JSON (`format_version` 5 : `shares` sans les jetons depuis la forme 2, `tournament_reports` depuis la forme 3 (v1.2.1), `inventories` et `collection[].inventory` (nom du rangement) depuis la forme 4 (Lot 14, une entrée par rangement) ; forme 5 depuis la v2.5.0 (Lot 14b), avec `loans` (prêts et emprunts, lignes et retours, D10), remplie depuis l'étape B1 ; `display_name` dans le compte depuis la v1.2.2 sans changer de forme ; `exported_at`, `schema_revision` lue dans `alembic_version`), `Content-Disposition: attachment; filename="gurchon-hall-<username>-<AAAA-MM-JJ>.json"`, exposé en CORS ; compte sans identifiant ni secret, collection, decks archivés et supprimés avec leurs lignes ou leur liste figée et leurs versions jouées, joueurs, lieux, tournois, parties et tables. Cartes par `vekn_id` et nom, extensions par abréviation ; ni `auth_session` ni `sync_operation` |
| `GET /moi/tutoriels` (`listTutorialProgress`) | Lot 19. Issues des tutoriels du compte (`TutorialProgressRead` : `tutorial_key`, `status` parmi `completed` et `dismissed`, `created_at`, `updated_at`), par clé croissante ; un tutoriel absent n'a jamais été terminé ni quitté, ce qui le fait proposer au premier lancement de l'accueil guidé. Sans 404 : aucune clé ne désigne la ligne d'un autre compte |
| `PUT /moi/tutoriels/{tutorial_key}` (`recordTutorialProgress`) | Lot 19. Enregistre l'issue d'un tutoriel (`TutorialProgressWrite` : `status`) en gardant la plus avancée (`completed` l'emporte sur `dismissed`, un statut égal ne change rien) et rend l'état après fusion, 200. Clé au motif `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 64 caractères au plus (422 sinon), ouverte : le serveur ne tient pas la liste des tutoriels. 409 pour une clé nouvelle au-delà de 100 tutoriels par compte. Équivalent hors ligne : `tutorial.record` ([sync.md](sync.md), « Lot 19 ») |
| `GET /cartes`, `GET /cartes/{id}` | recherche (`q`, `category`, `clan_id`, `limit`, `offset`) et fiche complète du catalogue, en lecture seule ; chaque carte porte `card_set_ids` (ses impressions) et `latest_card_set_id` (sa dernière version, `docs/lots/04-inventaire/decisions.md`). Depuis le lot Chercher, la liste rend `CardSearchItem` : tout ce que les filtres hors ligne demandent (secte, types et disciplines dans un ordre stable, texte, coûts, prérequis, dates de légalité, exigence lue en `required_sects`, `required_titles`, `requires_titled`, `requires_non_titled`, `other_requirements`) et les noms traduits (`translated_names`) ; la fiche gagne l'exigence |
| `GET /extensions` | liste des extensions du catalogue, marqueur `is_placeholder` compris (Lot 4) |
| `GET /bundles`, `GET /bundles/{id}` | produits et leur contenu (carte × exemplaires) |
| `POST /bundles/{id}/stock` | verse le contenu d'un produit dans le stock (`language_code`, `count`, et depuis le Lot 14 `inventory`, une `InventoryRef` facultative, « Non rangé » si elle est omise), chaque carte sous l'extension du produit ; 409 si un total dépasserait le plafond entier |
| `GET/POST /langues` | liste ouverte des langues ; lecture publique, ajout réservé au rôle `admin` (403 pour un compte `user`, Lot 6) |
| `GET/POST /stock`, `GET/PATCH/DELETE /stock/{card_id}/{language_code}/{card_set_id}` | collection, une entrée par carte, langue et extension ; filtre `card_set_id` sur la liste ; 404 pour une extension où la carte n'a pas été imprimée. Depuis le Lot 14, une entrée appartient aussi à un rangement : `CardCopyRead.inventory_id` ; paramètre de requête facultatif `inventory_id` sur les trois routes par clé (« Non rangé » s'il est omis) et filtre `inventory_id` sur la liste (tous les rangements sinon) ; `CardCopyCreate.inventory`, `InventoryRef` facultative. Les chemins ne changent pas : un appel d'avant le lot vise « Non rangé », où se trouvait toute la collection |
| `GET/POST /inventaires`, `GET/PATCH/DELETE /inventaires/{inventory_id}` (`listInventories`, `createInventory`, `getInventory`, `updateInventory`, `deleteInventory`) | Lot 14. Rangements du compte (`InventoryRead` : `id`, `name`, `kind`, `icon`, `color`, `notes`, compteurs `entry_count`, `copy_count`, `deck_count`, horodatages), « Non rangé » en tête ; création (`InventoryCreate` : `name`, `kind` parmi `binder`, `box`, `drawer`, `other`, `unsorted` refusé en 422, `icon` et `color` facultatifs, ceux du genre et `violet` sinon), 409 pour un nom pris, casse et accents ignorés ; `InventoryUpdate` partiel, 409 sur « Non rangé » pour tout autre champ que `notes` ; suppression qui verse le contenu dans « Non rangé » et rend `InventoryDeleteResult` (`unsorted_inventory_id`, `moved_entries`, `moved_copies`), 409 pour « Non rangé » ; « Non rangé » en tête puis par genre (classeur, boîte, tiroir, autre) et nom replié ; refus 409 du nom de « Non rangé » même replié (« non range »). Servies depuis l'étape B1 |
| `GET/POST /prets`, `GET/PATCH/DELETE /prets/{loan_id}`, `POST /prets/{loan_id}/retours` (`listLoans`, `createLoan`, `getLoan`, `updateLoan`, `deleteLoan`, `returnLoan`) | Lot 14b, v2.5.0 (contrat posé à l'étape A1, service livré aux étapes B1 et B2). Prêts du compte (`LoanRead` : `id`, `direction` `out` ou `in`, `player_id`, `lent_on`, `due_on`, `notes`, horodatages, `lines`, chaque ligne avec son impression, `quantity`, sa source `inventory_id` ou `deck_id`, `returned_quantity`, `returns` par date et `card`), sortants puis emprunts, en cours avant rendus, par date décroissante. Création (`LoanCreate`) d'un bloc, lignes et retours déjà faits compris : la personne du carnet (`PlayerRef`, pas « Moi », 422), une source par ligne d'un prêt sortant (`inventory` ou `deck`, « Non rangé » si les deux sont omis), jamais de rangement sur un emprunt (422), mais au plus le deck que la carte empruntée sert à la place de proxies de la même impression (D19, depuis l'étape A2, servi à l'étape B2 : `proxy_quantity` de la ligne du deck baisse d'autant, et remonte au retour, à la suppression ou à la sortie de la carte ; la carte empruntée compte comme réelle pour le retrait de `proxy_allowed` du Lot 17, et sa sortie le rend d'office, D21) ; 404 personne, impression, langue ou source inconnue ; 409 libres du rangement ou réels possédés non prêtés du deck insuffisants, deck source supprimé sur une ligne qui a encore des exemplaires dehors (v2.5.1), deck servi par un emprunt archivé, supprimé ou sans assez de proxies, ou partie de championnat déjà saisie que le prêt couvrirait (D12) ; 422 date prévue ou retour avant le prêt. `LoanUpdate` partiel, le sens fixe, `lines` remplace toutes les lignes et leurs retours ; depuis la v2.5.1 (D37), `base_lines`, facultatif et seulement avec `lines` (422 sinon), donne l'état des lignes d'où `lines` a été calculé : le serveur fusionne ligne à ligne, ne réécrit que les lignes changées par le client, et rend 409 sans rien écrire si l'une d'elles a changé ailleurs. `returnLoan` (`LoanReturnCreate` : `returned_on`, lignes désignées par impression et source, ou par le deck servi pour un emprunt, quantités) ajoute un retour, un delta, 409 au-delà de ce qui court ; c'est aussi le « Rendre » d'une ligne de deck (D19). Suppression 204, jamais refusée pour une règle (D11). Équivalents hors ligne : `loan.create`, `loan.update`, `loan.return`, `loan.delete` ([sync.md](sync.md), « Lot 14b ») |
| `POST /stock/transferts` (`transferStock`) | Lot 14. Transfert d'exemplaires d'un rangement à un autre (`StockTransfer` : `source`, `destination` en `InventoryRef`, carte, langue, extension, `quantity` ≥ 1), un delta ; rend `StockTransferResult` (`source`, nulle si vidée et supprimée, `destination`) ; 404, 409 au-delà du disponible à la source, 422 si source et destination sont le même rangement (y compris un identifiant et une référence qui désignent le même, côté service) ; la source vidée est supprimée et sa note rapprochée de la destination (ajoutée à la ligne si la destination en a déjà une, sauf si elle y est). Servie depuis l'étape B1 |
| `GET /decks` | liste filtrée par `state` (`active` par défaut, `archived`, `all`), `status` et `q` ; tri nom puis discriminant. Les decks supprimés n'y figurent jamais. Depuis le Lot 17, `status` filtre sur le statut calculé à la lecture (voir `GET /decks/{id}`) |
| `POST /decks` | crée un deck, avec son autorisation de proxy (`proxy_allowed`, faux par défaut) ; le discriminant est tiré par le serveur, jamais fourni par le client ; depuis le Lot 8, `archetype` est un des six codes de `DeckArchetype` ou nul (422 sinon, sans repli de casse), dans `DeckCreate`, `DeckUpdate` et `DeckRead` ; depuis le Lot 9, `vdb_deck_id` facultatif dans `DeckCreate` (même motif que la route VDB, 422 sinon), obligatoire et nullable dans `DeckRead`, absent de `DeckUpdate` (ni lien après coup, ni « délier ») ; depuis le Lot 17, `status` de `DeckCreate` est déprécié et sans effet, un deck neuf (vide, donc illégal) se lit `draft` et rien n'est plus refusé pour illégalité |
| `GET /decks/{id}` | deck et composition ; depuis le Lot 14, `DeckRead.inventory_id` dit d'où le deck puise (« Non rangé » pour tout deck non supprimé, nul pour un deck supprimé), en lecture seule : `DeckCreate` et `DeckUpdate` ne le portent pas, le choix de l'inventaire d'un deck, retiré du Lot 15 (V17, 2026-12-14), étant prévu au Lot 15b (V18, 2026-12-15) ; un deck supprimé se lit encore, en lecture seule, depuis sa decklist figée. Depuis le Lot 17 (P11), `DeckRead.status` est calculé par le serveur à chaque lecture, au jour UTC : `active` (complet) si le deck est légal et qu'aucune ligne ne porte de proxy, `draft` (en préparation) sinon, archivé compris, et pour un deck supprimé sur sa liste figée ; la colonne `deck.status` n'est plus lue ([modele-donnees.md](modele-donnees.md)) |
| `PATCH /decks/{id}` | modification partielle, `proxy_allowed` compris (409 s'il est retiré à un deck qui joue des proxies), et archivage ou désarchivage par le champ `archived` (`true` / `false`). Depuis le Lot 17, `status` est déprécié, accepté et sans effet, retiré avant tout contrôle : seul, il rend un 200 sans rien écrire, même sur un deck archivé ; le 409 « deck illégal » n'existe plus |
| `DELETE /decks/{id}` | suppression **logique**, réservée à un deck archivé |
| `GET /decks/{id}/legalite` | verdict daté (`evaluated_on`) : les cinq règles de [regles-vtes.md](regles-vtes.md), les seuils, les groupes de crypt, les cartes bannies et pas encore légales, et `issues` en clair |
| `POST /decks/{id}/cartes`, `PATCH/DELETE /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}` | composition du deck ; une ligne qui consomme au moins un exemplaire réel est allouée depuis l'entrée de stock du même triplet, une ligne entièrement en proxy n'en exige aucune (`f3a91c47b2de`). Depuis le Lot 17 (P12), une écriture de ligne qui fait passer un deck autorisant les proxies de « En préparation » à « Complet » retire aussi `proxy_allowed`, dans la même transaction (aucun champ ni route de plus : le client le lit au `DeckRead` suivant ; [regles-vtes.md](regles-vtes.md), « Autorisation de proxy et statut ») |
| `POST /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}/impression` (`reprintDeckCard`) | Lot 18. Fait passer sous une autre impression (langue × extension du corps `DeckCardReprint`) `proxy_quantity` proxies et `real_quantity` exemplaires réels de la ligne du chemin, d'un bloc : la ligne d'origine baisse d'autant et disparaît à zéro, la ligne cible est créée ou fusionnée, possédés et proxies gardés séparés ; les réels de la cible doivent être libres dans le rangement d'où le deck puise, ceux de l'origine y redeviennent libres. Rend 200 `DeckCardReprintResult` (`source`, nulle si la ligne d'origine a été retirée ; `target`). 404 ligne d'origine, impression ou langue inconnue ; 409 part que la ligne ne tient plus, libres insuffisants, proxy non autorisé, deck archivé ou supprimé ; 422 impression identique ou rien à déplacer. Ni statut ni `proxy_allowed` ne changent. Équivalent hors ligne : `deck_card.reprint` ([sync.md](sync.md), « Lot 18 ») |
| `GET /decks/{id}/versions` (`listDeckVersions`) | Lot 8. Versions jouées par numéro croissant, chacune avec sa date, ses cartes (carte × quantité, par identifiant croissant) et ses comptes crypte et bibliothèque ; liste vide pour un deck jamais joué, lisible pour un deck supprimé. La liste d'une version ne change jamais ; son numéro peut avancer d'un depuis le Lot 20, `id` reste stable |
| `GET /decks/{id}/versions/{number}/legalite` (`getDeckVersionLegality`) | Lot 8. Les cinq règles de [regles-vtes.md](regles-vtes.md) sur la liste figée de la version, à la date `on` (jour UTC par défaut) : `DeckVersionLegality`, soit `DeckLegality` plus `deck_version_id` et `number` ; 404 pour un numéro que le deck n'a pas |
| `GET /vdb/decks/{vdb_deck_id}` (`readVdbDeck`) | Lot 9. Lit `https://vdb.im/api/deck/<id>` et rend `VdbDeckRead` (`vdb_deck_id` rendu par VDB, `name`, `author`, `description`, `cards` en `{vekn_id, quantity}` par identifiant croissant, `fetched_at`, et depuis le Lot 20 `snapshot`, vrai pour la copie figée d'un deck d'utilisateur) ; ne stocke rien, n'apparie aucun nom. Identifiant au motif fermé `^[A-Za-z0-9:_-]{1,64}$` (422 sinon), hôte et chemin fixés dans le code, délai de 10 s, réponse bornée à 256 Ko, aucune redirection suivie. 404 « Deck VDB introuvable. » quand VDB répond 400 ou 404, 502 avec un motif pour toute autre panne ou forme inattendue, 429 + `Retry-After` au-delà de `VDB_RATE_LIMIT` (20 par minute et par IP). Ordre : 401, puis 422, puis la limite |
| `GET/POST /decks/{id}/partages` (`listDeckShares`, `createDeckShare`) | Lot 13. Liens publics du deck (`DeckShareRead` : `id`, `token`, `kind`, `show_notes`, `created_at`, `frozen_name`, `deck_version_number`, `deck`), lisibles pour un deck supprimé ; création d'un vivant (`live`) ou d'un figé (`frozen`, de la liste courante ou d'une version jouée par `deck_version_number`) : 201, 409 pour un deck supprimé, 422 pour `deck_version_number` sur un vivant |
| `GET/DELETE /moi/partages` (`listMyShares`, `purgeShares`) | Lot 13. Tous les liens du compte, decks supprimés compris ; purge, **seul moyen de révoquer** : `scope` `selected` (avec `share_id` répété, decks supprimés compris, refusée en entier pour un lien inconnu ou d'un autre compte, 404), `deleted_decks` ou `all` ; 200 `{"revoked": n}` |
| `GET /listes/{token}` (`readSharedDecklist`) | Lot 13. **Publique**, sans session ni cookie : `SharedDecklistRead` (`name`, `archetype`, `kind`, `frozen_at`, `author`, `notes`, `cards` en `{card: CardSearchItem, quantity}`, `reprinted_card_ids`). Jeton au motif `^[A-Za-z0-9_]{8}$` (422), puis 429 + `Retry-After` au-delà de `SHARED_LIST_RATE_LIMIT` (60 par minute et par IP), puis 404 « Liste introuvable. », le même pour tout jeton inconnu ou purgé ; `Cache-Control: public, max-age=60` et `X-Robots-Tag: noindex` |
| `GET/PATCH /tournois/{id}/compte-rendu` (`readTournamentReport`, `updateTournamentReportSettings`) | Lot Compte-rendu. `TournamentReportRead` (réglages, `token`, versions sans instantané) ; 404 sans compte-rendu ; le `PATCH` règle `show_previous_versions`, en ligne seulement. Couper une version, régler `include_opponent_notes` et, depuis la v1.2.2, `include_my_notes` (facultatif, vrai à la création), et supprimer le compte-rendu passent par `PATCH /tournois/{id}` et `tournament.update`, champ `report` (`update` ou `delete`) ; `TournamentDetailRead.report` porte le compte-rendu |
| `GET /tournois/{id}/compte-rendu/versions/{number}` (`readTournamentReportVersion`) | Lot Compte-rendu. Une version et son instantané (`ReportSnapshot`) |
| `POST/DELETE /tournois/{id}/compte-rendu/lien` (`shareTournamentReport`, `revokeTournamentReportLink`) | Lot Compte-rendu. Tire le jeton (rend l'existant s'il y en a un ; 409 sans version), ou le purge, seul moyen de révoquer |
| `GET /moi/comptes-rendus` (`listMyTournamentReports`) | Lot Compte-rendu. Les comptes-rendus du compte, avec leur lien et leur dernière version |
| `GET /comptes-rendus/{token}`, `GET /comptes-rendus/{token}/versions/{number}` (`readPublicTournamentReport`, `readPublicTournamentReportVersion`) | Lot Compte-rendu. **Publiques** : `PublicTournamentReportRead` (`author`, version, `latest_number`, versions visibles, instantané, `cards` en `CardSearchItem`). Même ordre que `GET /listes/{token}` : 422, 429 au-delà de `REPORT_RATE_LIMIT` (60 par minute et par IP), puis 404 « Compte-rendu introuvable. », le même pour une version antérieure que l'auteur ne montre pas ; mêmes en-têtes. Aucun paramètre de version : aucune adresse ne porte `?v=` |
| `GET/POST /joueurs`, `GET/PATCH/DELETE /joueurs/{id}` | Lot 7. Adversaires du compte, « Moi » en tête de liste (`q`) ; 409 nom déjà pris, et à la suppression du « Moi » ou d'un joueur présent à une table. Depuis le Lot 14b (étape A1), `PlayerRead.loan_count` compte ses prêts (en cours ou rendus), et la suppression d'une personne qui a un prêt rend 409 |
| `GET/POST /lieux`, `GET/PATCH/DELETE /lieux/{id}` | Lot 7. Lieux du compte (`name`, `city`, `notes`), avec leurs compteurs de parties et de tournois ; 409 nom déjà pris ou lieu référencé |
| `GET/POST /tournois`, `GET/PATCH/DELETE /tournois/{id}` | Lot 7. Liste (`q`, `from`, `to`) avec mon bilan (`my_summary` : GW et VP des préliminaires, rondes jouées, VP et GW de finale) ; détail avec mes parties et `admissible_final_decks` ; 422 multi-deck à un niveau de championnat ou classement contredit, 409 si le passage en mono ou un changement de règle de finale contredit les parties, et depuis le Lot 14b si un niveau ou des dates de championnat font jouer à ma ligne un deck à carte prêtée (D12), ou si le niveau passe à un championnat alors qu'un de mes decks joués porte un proxy (D20, étape B2), sauf si le tournoi est déjà terminé (D22) ; suppression refusée (409) tant qu'il contient des parties |
| `GET/POST /parties`, `GET/PATCH/DELETE /parties/{id}` | Lot 7. Liste filtrée (`tournament_id`, `casual`, `deck_id`, `venue_id`, `from`, `to`), avec ma ligne en résumé (`me`) et `tournament_name` ; création avec la table complète, qui contient exactement une ligne du « Moi » ; suppression physique. Depuis le Lot 14b, 409 en championnat national, en Grand Prix ou en championnat continental pour un deck de ma ligne à carte prêtée (D12) ou qui joue un proxy (D20, VEKN 4.5, étape B2 ; jugé quand la partie entre dans le tournoi ou que le deck de ma ligne change, jamais pour un tournoi déjà terminé, D22). Depuis le Lot 8 : chaque ligne rend `deck_version_id` et `deck_version_number` (jamais écrits par le client), une ligne d'adversaire peut omettre `player` et porter `opponent_deck_name`, `opponent_deck_archetype`, `opponent_clan_id` ; `GameUpdate.refreeze_decklists` refige la liste courante (sur tout le tournoi pour ce deck) ; `TournamentDetailRead.deck_versions` donne, par deck joué, sa version et la partie qui l'a figée. Depuis le Lot 20, `GameCreate.played_decklist` (facultatif, liste de `{card_id, quantity}`, chaque carte une fois) donne la liste jouée avec le deck de ma ligne, et la partie prend la version correspondante ([regles-vtes.md](regles-vtes.md)) ; 422 sans deck sur ma ligne, 404 pour une carte inconnue |
| `PUT /parties/{id}/participations` (`replaceGameParticipations`) | Lot 7. Remplace la table entière (`GameTableReplace`) : pas de verbe par participation |
| `POST /sync` | lot d'opérations idempotentes de la file offline (trente types depuis la v2.6.0 : `stock.upsert/delete`, `deck.create/update/delete`, `deck_card.upsert/delete`, `bundle.deposit`, et depuis le Lot 7 `player.*`, `venue.*`, `tournament.*`, `game.*` en `create/update/delete` ; depuis le Lot 14 `inventory.create/update/delete` et `stock.transfer` ; depuis le Lot 18 `deck_card.reprint` ; vingt-neuf depuis la v2.5.0 (Lot 14b), avec `loan.create`, `loan.update`, `loan.return` et `loan.delete` ; trente depuis la v2.6.0 (Lot 19), avec `tutorial.record` ; thirty-one with `account.set_locale` (R24)), avec `card_set_id` obligatoire partout où figure `language_code` depuis le Lot 4 ; un verdict par opération, jamais une bascule en bloc du lot. Détail dans [sync.md](sync.md) |

Les routes `/decks/{id}/archiver` et `/decks/{id}/restaurer` n'existent pas :
l'archivage passe par le `PATCH`, seul point d'entrée de la modification d'un deck.

## Authentification et cloisonnement

- Publiques, sans session ni cookie : `/health`, le catalogue en lecture
  (`GET /cartes…`, `/extensions`, `/bundles…`, `GET /langues`), `GET /listes/{token}`,
  `GET /comptes-rendus/{token}` et `GET /comptes-rendus/{token}/versions/{number}`,
  `POST /inscription` et `POST /connexion`. `POST /deconnexion` accepte une session
  sans l'exiger (204 toujours).
- Sous session : toutes les autres, soit 64 opérations depuis le Lot 14 (58 avant), 65 depuis le Lot 18 et 71 au Lot 14b (six sous `/prets`), 73 avec le Lot 19, 74 with `PUT /moi/langue`, toutes dans la matrice
  d'autorisation (`backend/tests/test_lot6_authorization_matrix.py`,
  `_PROTECTED_ROUTES`).
- Cookie `HttpOnly`, `Secure`, `SameSite=Lax` (`__Host-gurchon_session` ;
  `gurchon_session` si `SESSION_COOKIE_SECURE` est coupé), déclaré au contrat comme
  schéma `apiKey` en cookie ; le jeton n'apparaît jamais dans un corps de réponse,
  seule son empreinte SHA-256 est en base.
- Session glissante : une requête authentifiée la renouvelle au plus une fois
  par jour, échéance à 14 jours sans usage, plafonnée à 90 jours après la connexion
  (`SESSION_IDLE_DAYS`, `SESSION_MAX_DAYS`), et repose le cookie avec la durée
  restante, sans changer le jeton.

Ordre des contrôles et codes :

- 401 (`ErrorResponse`) sans session, ou pour une session inconnue, expirée ou
  supprimée. Il passe avant tout : sans session, `/decks/999999` rend 401, pas 404.
- 404, jamais 403, pour une ressource d'un autre compte, avec le même message que
  pour un identifiant inexistant (« Deck 12 introuvable. »). Les listes ne montrent que
  les données du compte. Aucun chemin n'a changé et aucun corps ne porte de `user_id` :
  le propriétaire vient de la session, et un `user_id` envoyé rend 422.
- 403 dans deux cas seulement, qui ne portent sur aucune ressource et ne révèlent
  donc rien : un compte `user` sur `POST /langues` (« Droits insuffisants. »), et une
  écriture (`POST`, `PUT`, `PATCH`, `DELETE`) dont l'en-tête `Origin` n'est pas dans
  `BACKEND_CORS_ORIGINS`.

Toute réponse authentifiée porte `Cache-Control: private, no-store`, pour que le cache
HTTP du navigateur ne resserve pas les données d'un compte à un autre. CORS passe en
`allow_credentials`, avec la liste fermée d'origines. Côté `POST /sync`, la session est
vérifiée une fois, avant le verrou ; un 401 signifie, comme le 503, que rien n'a été
appliqué. L'idempotence et les références client sont par compte : une `operation_id`
ou une `client_ref` déjà utilisée par un autre compte se comporte comme une clé neuve
ou une référence inconnue (`not_found`), jamais comme un `replayed` ou un
`mismatched_replay`. Détail dans [sync.md](sync.md), section « Lot 6 ».

## Références

Toute écriture de la pratique désigne une autre ressource par
une référence, jamais par un identifiant nu : `DeckRef`, `PlayerRef`, `VenueRef`,
`TournamentRef`, `GameRef`, depuis le Lot 14 `InventoryRef` et, au Lot 14b, `LoanRef` valent `{"x_id": n}` ou `{"client_ref": "…"}`, jamais les
deux, et la ligne du « Moi » s'écrit `{"me": true}` (`backend/app/schemas/refs.py`).
Les opérations `/sync` reprennent ainsi la charge utile de la route telle quelle. Une
`client_ref` envoyée à une route en ligne rend 422 : seule `/sync` connaît les
références client. Les schémas ne vérifient que la forme (bornes de champ) ; les règles
de table, de ronde, de score, de niveau et de classement sont au service, pour qu'un
refus par `/sync` soit le verdict d'une seule opération et non un 422 du lot entier.
Détail dans [sync.md](sync.md), section « Lot 7 ». `InventoryRef` est **facultative**
partout où elle apparaît (`CardCopyCreate`, `BundleDeposit`, `stock.delete`) : omise,
elle vaut « Non rangé », si bien qu'une écriture d'avant le Lot 14 garde son sens.

**Plus de garde provisoire au Lot 14.** Les six opérations et le rangement explicite des
routes de collection sont servis depuis l'étape B1 (404 pour un rangement inconnu ou d'un
autre compte, 422 avant tout chargement pour une `client_ref`), et `POST /sync` applique
les quatre types et les rangements facultatifs depuis l'étape B2.

## Erreurs

Erreurs : 404 et 409 portent `ErrorResponse` (`{"detail": "…"}`) ; les 422 gardent le
format standard de FastAPI, y compris ceux que le service produit lui-même. `POST /sync`
n'utilise jamais 404 ni 409 : un refus est un verdict dans le corps d'une 200, et un 503
(`ErrorResponse` + en-tête `Retry-After`, exposé en CORS) signale que rien n'a été
appliqué faute d'avoir obtenu le verrou d'écriture ; le lot se renvoie alors à l'identique.

Depuis la v2.5.1, en production le 2026-12-29 (D25, C49 et C53 de `docs/lots/14d-suites-prets/plan.md`),
un 409 qui a plusieurs motifs, comme les contrôles d'une partie ou d'un tournoi, sépare
ses motifs par un saut de ligne (`\n`) dans `detail`, un motif par ligne ; le `message`
d'un refus de `/sync` suit la même règle. Un motif peut compter plusieurs phrases. Le
client s'en sert pour afficher chaque motif sur sa ligne, sans champ structuré.

### Codes and params (R24, not released yet)

So that the client can translate a refusal, an error says it twice: an English
sentence, and a stable code with the values the sentence needs. All the fields
below are optional. An error raised without a code keeps its former body, and the
client then displays the sentence.

| Where | Sentence | Code | Values | Several reasons |
| --- | --- | --- | --- | --- |
| `ErrorResponse` (every status but 422) | `detail` | `code` | `params` | `causes` |
| 422 raised by a service (`detail[]`, `type` stays `value_error`) | `msg` | `ctx.code` | `ctx.params` | `ctx.causes` |
| rejected `/sync` operation (`error`) | `message` | `reason` (`code` keeps its five values) | `params` | `causes` |

- `code` is in snake_case and never changes once released: the sync journal and
  offline queues keep it.
- `params` is a flat object (string, number, boolean, null), empty for a code
  without values. An enumerated value is its API value, a date an ISO string.
- A refusal with several reasons has the code `several_reasons` and lists them in
  `causes`, each with `code`, `params` and `message`; `code` can be null there. A
  client that does not read `causes` still has them all in the sentence.
- [`contracts/error-codes.json`](../../contracts/error-codes.json) lists every code
  with the names of its params. It is generated by
  `backend/scripts/export_error_codes.py` (`--check` compares without writing) from
  `backend/app/services/error_codes.py`; the frontend checks its catalogues against
  it.
- How to raise an error and name a code: docstring of
  `backend/app/services/errors.py`. `backend/tests/test_error_codes.py` fails on a
  code that is not registered, registered twice, never raised, or raised with other
  params.

The 422s that Pydantic raises itself (field bounds, schema validators) are not
concerned: they keep FastAPI's `type` and `ctx`.

## Conventions de contrat

Valables pour toute ressource :

- Sorties complètes : un champ de lecture à valeur par défaut est déclaré
  *obligatoire* en réponse (option Pydantic `json_schema_serialization_defaults_required`
  sur `ReadModel`), puisque la sérialisation le produit toujours. Côté TypeScript, plus
  de `?:` ni de gardes inutiles sur des champs qui ne manquent jamais.
- Dates-heures sortantes : toujours un instant UTC explicite, suffixé « Z », quelle
  que soit la façon dont la valeur a été obtenue (posée en Python ou relue de SQLite,
  où le stockage reste du UTC naïf).
- Bornes plutôt que 500 : identifiants, quantités, `count`, `offset` sont plafonnés
  à `MAX_DB_INT` (2³¹ − 1) et les identifiants valent au moins 1 ; au-delà, le client
  reçoit un 422 au lieu d'une erreur du pilote de base. Les noms et les codes de langue
  obligatoires sont rognés de leurs espaces de bord puis refusés s'ils sont vides
  (`RequiredText`). L'adresse est validée (`EmailStr`, 320 caractères
  au plus) et le mot de passe, jamais rogné, fait de 12 à 128 caractères avec une
  minuscule, une majuscule, un chiffre et un symbole : la borne haute refuse une entrée
  démesurée avant qu'Argon2 ne la hache.
- Recherche `q` insensible à la casse et aux accents sur les quatre routes qui
  l'acceptent (`/cartes`, `/bundles`, `/stock`, `/decks`) : « elan », « ÉLAN » et
  « élan » trouvent « Élan vital ». Normalisation unique `fold_text` (`app.db.folding`), reproduite à l'identique côté client ; limite : les lettres qui ne se décomposent pas restent elles-mêmes (« oe » ne trouve pas « Œuvre »).

## Comportements transverses

- Compression : toute réponse de plus de 1000 octets est compressée en gzip
  (niveau 6) quand le client l'accepte (`GZipMiddleware`, `backend/app/main.py`),
  au plus près des routes, sous les couches `BaseHTTPMiddleware` (slowapi, contrôle
  d'origine) ; aucun corps ne porte de secret.
- 204 : toute réponse sans corps passe par la `Response` injectée
  (`no_content`, `backend/app/routers/common.py`), pour garder le cookie renouvelé
  et le `Cache-Control` posés par la dépendance de session.
- Tris : `GET /cartes`, `/stock` et `/decks` trient par nom replié
  (`fold_text`), puis par nom brut, puis par leurs clés (`folded_order`,
  `backend/app/services/text_search.py`), comme le miroir local.
- Routes publiques sur une donnée privée (`/listes`, `/comptes-rendus`) :
  limite de débit par IP, puis 404 identique pour tout jeton inconnu ou purgé ;
  `Cache-Control: public, max-age=60` et `X-Robots-Tag: noindex`.
- Appel sortant : seul `GET /vdb/decks/{vdb_deck_id}` en fait un, par
  `backend/app/services/vdb_client.py` (hôte et chemin fixés, 10 s, 256 Ko, aucune
  redirection) ; `VDB_STUB_DIR` le détourne vers un dossier pour les e2e.
