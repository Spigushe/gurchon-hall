# Modèle de données

> Statut : référence, état en v2.6.0, en production depuis le 2026-12-30 (37 tables, 23 révisions, tête `e5c9a1f37b24`, Lot 19 ; 36 tables et tête `d4b7e2a9c615` en v2.5.0, posée à l'étape A1 du Lot 14b le 2026-12-17, un CHECK de `loan_line` repris sur place à l'étape A2 le 2026-12-21 ; 33 tables et tête `c18e5a7d3f20` en v2.4.0)
> Lot : modèle livré au Lot 1, puis une révision par lot qui le change
> Voir aussi : [regles-vtes.md](regles-vtes.md), [contrat-api.md](contrat-api.md), CLAUDE.md §6, `backend/app/models/`, `backend/migrations/versions/`

Modèle relationnel SQLAlchemy 2.0 (`backend/app/models/`), migré par Alembic
(`backend/migrations/versions/`), sur SQLite. Noms en anglais technique ; les noms
français d'origine ne servent plus que de repère (`Stock` → `card_copy`,
`DeckCarte` → `deck_card`). Le détail et l'histoire de chaque révision sont dans
le plan du lot qui l'a écrite et dans `docs/lots/`.

**R24 (`a7d3c1e94b60`), interface languages, not released yet.** The head of the
scripts moves to R24, with 37 tables still. `user_account.locale` and the three
error columns of `sync_operation` are described in their rows below.

## Tables

| Domaine | Tables | Points clés |
| --- | --- | --- |
| Comptes | `user_account`, `auth_session` | Lot 6. `user_account` : `email` (identifiant de connexion, unique, rogné et mis en minuscules à l'écriture comme à la recherche), `username` (handle public unique, `^[A-Za-z0-9_-]{3,32}$`), `password_hash` (chaîne PHC Argon2id, `!` pour un mot de passe inutilisable), `role` (`user`/`admin`, CHECK nommé), [v1.2.2, R19] `display_name` (nom à afficher dans les comptes-rendus, 64 caractères au plus, une ligne, nullable). [R24] `locale`: interface language of the account, `en`, `fr`, `es`, `de` or `pt-BR` (named CHECK `ck_user_account_locale`), NULL until the user chooses one; the server never fills it on its own, and it is unrelated to the `language` table (printed language of a card). `auth_session` : `user_id` (FK, `ON DELETE CASCADE`), `token_hash` (SHA-256 du jeton, unique ; jamais le jeton en clair), `created_at`, Révoquer une session, c'est supprimer sa ligne. Depuis R15 : `user_agent` (en-tête de la connexion ou de l'inscription, débarrassé des caractères non imprimables, coupé à 256, nul s'il manque) et `last_used_at` (posé par le renouvellement, nul lu comme `created_at`) ; `expires_at` glisse, au plus une fois par jour, jusqu'à `min(maintenant + 14 jours, created_at + 90 jours)` |
| Référence | `language`, `clan`, `discipline`, `sect`, `card_type`, `card_set`, `venue`, `bundle` | tout est partagé entre comptes, sauf `venue`, privée à chaque compte depuis le Lot 6 (`user_id`, nom unique par compte) ; `language` est une table ouverte (seed EN/FR/ES/XX « autre »), pas un enum ; `bundle` = produit (précon) rattaché à une extension ; `card_set.is_placeholder` marque l'extension tampon créée par l'import pour une carte publiée sans impression (`docs/lots/04-inventaire/decisions.md`) |
| Catalogue | `card`, `card_type_link`, `card_discipline_link`, `card_printing`, `card_printing_occurrence`, `card_translation` | `card` = identité indépendante de la langue, clé naturelle `vekn_id` ; dates de légalité `banned_on` et `legal_from` ; `sect_id` rempli par l'import pour toute carte de crypte (secte dérivée du texte, lot Chercher), nul en bibliothèque ; `library_requirement`, exigence brute de `vteslibmeta.csv`, lue à la sortie par `library_requirement` (R12) ; index non unique `ix_card_name_group_code_advanced` (retrouver un vampire par son triplet nom + groupe + advanced) ; `card_translation` (nom, texte, flavor, image par langue) ; impressions = carte × extension, avec occurrences détaillées (rareté, précon + copies, date) |
| Rangements | `inventory` | Lot 14 (R20, v2.0.0). Un rangement de la collection d'un compte (classeur, boîte, tiroir), à un seul niveau, en `AUTOINCREMENT` : `user_id`, `name` (80 caractères, unique par compte, `uq_inventory_user_id_name`, le service comparant aussi sans casse ni accents), `kind` (`InventoryKind` : `unsorted`, `binder`, `box`, `drawer`, `other`), `icon` (`InventoryIcon`, trente-deux pictogrammes Phosphor) et `color` (`InventoryColor`, dix teintes), nuls pour `unsorted` et pour lui seul (`ck_inventory_icon_iff_not_unsorted`, `ck_inventory_color_iff_not_unsorted`), `notes`, horodatages ; unicité (`id`, `user_id`), cible des FK composites de `card_copy` et `deck`. « Non rangé » (`kind = 'unsorted'`) est le rangement réservé, un par compte (`ux_inventory_unsorted`, index unique partiel), créé par R20, par l'inscription et par `manage_accounts.py create` ; il reçoit toute carte sans rangement |
| Prêts | `loan`, `loan_line`, `loan_return` | Lot 14b (R22, v2.5.0). `loan` : un prêt d'un compte, en `AUTOINCREMENT` : `direction` (`LoanDirection` : `out`, je prête ; `in`, on me prête ; fixé à la création), `player_id` (clé composite (`player_id`, `user_id`) vers `player`), `lent_on`, `due_on` facultative et pas avant `lent_on` (`ck_loan_due_on_not_before_lent_on`), `notes`, horodatages ; unicité (`id`, `user_id`, `direction`), cible de `loan_line`. `loan_line` : une impression (FK composite vers `card_printing`, FK vers `language`) et sa `quantity` (≥ 1), `user_id` et `direction` recopiés du prêt par la clé composite (`loan_id`, `user_id`, `direction`) vers `loan` (`ON DELETE CASCADE`) ; pour un prêt sortant, exactement une source, `inventory_id` (clé composite vers `inventory`) ou `deck_id` (clé composite vers `deck`) ; pour un emprunt, jamais de rangement, et au plus le deck que la carte sert à la place d'un proxy (D19, étape A2) (`ck_loan_line_one_source`, `ck_loan_line_source_by_direction`, qui remplace `ck_loan_line_source_iff_out` depuis l'étape A2) ; index sur le prêt, sur le deck source et sur (`user_id`, `card_id`, `language_code`, `card_set_id`). `loan_return` : un retour d'une ligne, clé (`loan_line_id`, `returned_on`), `quantity` (≥ 1), supprimé avec sa ligne ; sans `user_id`, lu à travers sa ligne. Une carte empruntée n'est jamais une entrée de `card_copy` (D5) ; dans un deck, elle n'est qu'un `proxy_quantity` diminué, sans colonne propre (C20) |
| Collection | `card_copy`, `deck`, `deck_card`, `deleted_deck_card` | identité d'inventaire **carte × langue × extension** (Lot 4) : PK de `card_copy` (`card_id`, `language_code`, `card_set_id`), FK composite vers `card_printing`, si bien que la base refuse un exemplaire dans une extension où la carte n'a pas été imprimée ; `deck_card` reprend les trois colonnes dans sa PK, mais ses FK visent `card_printing` (carte + extension) et `language`, pas `card_copy` : une ligne entièrement jouée en proxy ne consomme rien et n'a donc pas d'entrée de collection en face (`f3a91c47b2de`) ; `deleted_deck_card` garde l'extension, avec une FK vers `card_set` seulement (une decklist figée ne réserve rien, pas même l'extension tampon) ; `deck.proxy_allowed` porte l'autorisation de proxy. [Lot 6] `user_id` en tête de la PK de `card_copy` (`user_id`, `card_id`, `language_code`, `card_set_id`), si bien que deux comptes ont chacun leur entrée pour la même impression et la même langue ; `deck.user_id`, avec l'unicité `uq_deck_user_id_name_discriminator` et une unicité (`id`, `user_id`) qui sert de cible aux FK composites ; `deck_card.user_id`, copie de celui du deck garantie par la FK composite (`deck_id`, `user_id`) → `deck`, qui rend la correspondance avec `card_copy` à nouveau une égalité de quatre colonnes depuis que `f3a91c47b2de` a retiré la FK entre elles ; `deleted_deck_card` sans `user_id` (elle se lit par son deck et ne compte dans aucune somme). [Lot 8] `deck.archetype` est l'enum `DeckArchetype` (six codes, CHECK `ck_deck_deck_archetype`, nullable). [Lot 9] `deck.vdb_deck_id`, identifiant du deck VDB dont le deck a été importé par son adresse (`^[A-Za-z0-9:_-]{1,64}$`, nullable, sans index ni unicité : deux decks liés au même deck VDB restent possibles), posé à la création seulement. [Lot 14, R20] `inventory_id` en deuxième position de la PK de `card_copy` (`user_id`, `inventory_id`, `card_id`, `language_code`, `card_set_id`), avec la FK composite (`inventory_id`, `user_id`) → `inventory` : une même carte × langue × extension a une entrée par rangement qui en contient ; `deck.inventory_id`, rangement d'où le deck puise, FK composite vers `inventory`, nul si et seulement si le deck est supprimé (`ck_deck_inventory_iff_not_deleted`), indexé avec le compte (`ix_deck_user_id_inventory_id`) ; la correspondance ligne de deck ↔ entrée passe par le deck : (`user_id`, `deck.inventory_id`, carte, langue, extension). Les relations ORM `CardCopy.deck_allocations` et `DeckCard.card_copy` sont retirées |
| Versions jouées | `deck_version`, `deck_version_card` | Lot 8. `deck_version` : `user_id`, `deck_id`, `number` (≥ 1, unique par deck), `created_at` seul (la liste d'une version ne change jamais ; son `number` peut avancer d'un depuis le Lot 20, quand une liste jouée reçue s'insère avant elle), en `AUTOINCREMENT` ; FK composite (`deck_id`, `user_id`) → `deck`, et unicité (`id`, `deck_id`, `user_id`) qui sert de cible à `participation`. `deck_version_card` : carte × quantité (≥ 1), PK (`deck_version_id`, `card_id`), FK vers `card` seulement, comme `deleted_deck_card` vers `card_set` : une liste figée ne réserve rien. Pas d'empreinte, la comparaison se fait en mémoire. Une version vide existe (deck joué sans carte) |
| Partage | `deck_share`, `deck_share_card` | Lot 13. `deck_share` : un lien public vers la liste d'un deck, en `AUTOINCREMENT` ; FK composite (`deck_id`, `user_id`) → `deck` (la ligne d'un deck supprimé reste, si bien que son figé garde sa FK) ; `token`, huit caractères de `[A-Za-z0-9_]` en clair, unique, sous CHECK (`GLOB`, propre à SQLite) ; `kind` (`live`, `frozen`), `show_notes`, `created_at` ; pour un figé seulement (CHECK `ck_deck_share_frozen_fields_match_kind`), `frozen_name` obligatoire, `frozen_archetype`, `frozen_notes` (copiées seulement si `show_notes`) et `deck_version_id` (FK composite vers `deck_version`, provenance). Pas d'`updated_at` : un lien se crée puis se purge. `deck_share_card` : carte × quantité (≥ 1) d'un figé, FK vers `card` seulement, supprimée avec son lien (`ON DELETE CASCADE`). Les versions du Lot 8 ne voient pas les liens |
| Comptes-rendus | `tournament_report`, `tournament_report_version` | Lot Compte-rendu. `tournament_report` : au plus un par tournoi (unicité de `tournament_id`), FK composite (`tournament_id`, `user_id`) → `tournament`, en `AUTOINCREMENT` ; `token` nul ou au format du Lot 13 (CHECK `ck_tournament_report_token_format`), unique ; `include_opponent_notes` et `show_previous_versions`, faux par défaut ; depuis la v1.2.2 (R18), `include_my_notes`, vrai par défaut ; `created_at`. `tournament_report_version` : `report_id` (`ON DELETE CASCADE`), `number` (≥ 1, unique par compte-rendu), `created_at`, `snapshot` (texte JSON canonique de `ReportSnapshot`, clés triées : deux versions sont égales si leurs textes le sont). Un tournoi ne se supprime pas tant qu'il a un compte-rendu (service) |
| Pratique | `player`, `tournament`, `game`, `participation`, `tournament_deck_version` | `user_id` posé dès le Lot 6 (D7), routes et données au Lot 7 ; exactement un « Moi » **par compte**, créé par R10, à l'inscription et par `manage_accounts.py create`, renommable mais jamais supprimable (index unique partiel `ux_player_is_me` en dernier filet) ; nom de joueur et de lieu unique par compte ; FK composites (`…_id`, `user_id`) entre partie, tournoi, lieu, participation et deck, si bien que la base refuse qu'une partie pointe le deck ou le tournoi d'un autre compte (une colonne nullable à NULL désactive le contrôle, `MATCH SIMPLE`) ; `tournament.event_tier` (`standard` par défaut, `national_championship`, `grand_prix`, `continental_championship`), `final_deck_rule` (`best_performing`, `free_choice` ou nul, nul imposé en mono), `player_count` saisi et nullable, `my_ranking` saisi et contrôlé ; une partie hors tournoi est `casual`, une préliminaire porte un numéro de ronde unique dans son tournoi, une seule finale par tournoi (CHECK et index partiels) ; VP et GW seulement sur la ligne du « Moi », `participation.game_win` déclaré, posé par le serveur quand il est certain ; une ligne d'adversaire peut pointer un de mes decks prêté ; `venue`, `player`, `tournament` et `game` en `AUTOINCREMENT` (R11) ; aucun point de tournoi ni place à la table. [Lot 8] `participation.player_id` nullable (adversaire non nommé, P6 ; l'unicité (`game_id`, `player_id`) tient, SQLite ne comparant pas les NULL), `deck_version_id` avec une FK composite (`deck_version_id`, `deck_id`, `user_id`) → `deck_version` et le CHECK `ck_participation_version_requires_deck`, et sur une ligne d'adversaire `opponent_deck_name` (120 caractères), `opponent_deck_archetype` (`DeckArchetype`) et `opponent_clan_id` (FK vers `clan`). `tournament_deck_version` (A9) : PK (`tournament_id`, `deck_id`), `deck_version_id` et `frozen_by_game_id`, non nul et sans cascade, si bien que la base refuse de supprimer la partie qui a figé tant que la ligne la désigne ; le service la fait passer à la partie restante au plus petit identifiant, ou la retire |
| Tutoriels | `tutorial_progress` | Lot 19 (R23, livraison de l'accueil guidé, `docs/lots/19-aide-utilisateur/decisions.md`, A1 à A10). L'issue d'un tutoriel pour un compte : clé primaire (`user_id`, `tutorial_key`), FK vers `user_account` sans `ON DELETE`, sans `AUTOINCREMENT` (aucun identifiant serveur) ; `tutorial_key` ouverte, tenue par le client, 64 caractères de `[a-z0-9-]` au plus (CHECK `ck_tutorial_progress_tutorial_key_format`, `GLOB` propre à SQLite) ; `status` (`TutorialStatus` : `dismissed`, `completed`, CHECK `ck_tutorial_progress_tutorial_status`) ; `created_at`, `updated_at` (dernière montée de statut). Un tutoriel sans ligne n'a jamais eu d'issue ; un tutoriel en cours n'a pas de ligne |
| Synchronisation | `sync_operation` | journal d'idempotence de `POST /sync` (Lot 3) : `operation_id` (clé, unique **par compte** depuis le Lot 6 : `uq_sync_operation_user_id_operation_id`), empreinte du corps reçu, verdict rendu (`applied`/`replayed`/`rejected`), `client_ref` et `deck_id` pour résoudre un deck créé hors ligne. Sans clé étrangère, en ajout seul : son `user_id` (Lot 6) est un identifiant, pas une relation, et l'index partiel des `client_ref` appliquées porte sur (`user_id`, `client_ref`). Reste portable pour Barrin et ne retient rien du cycle de vie des decks. Son `downgrade` supprime la table, donc le journal, à garder en tête avant tout retour arrière, comme pour `deleted_deck_card` (`docs/lots/00-02-socle/decisions.md`). [Lot 14, R20] `inventory_id` (identifiant, sans FK), et les CHECK de type et de genre élargis à `inventory.create`, `inventory.update`, `inventory.delete`, `stock.transfer` et au genre `inventory` (24 types, 9 genres). [Lot 18, R21] le CHECK de type gagne `deck_card.reprint` (25 types, 9 genres), sans colonne nouvelle. [Lot 14b, R22] `loan_id` (identifiant, sans FK), et les CHECK élargis à `loan.create`, `loan.update`, `loan.return`, `loan.delete` et au genre `loan` (29 types, 10 genres). [Lot 19, R23] le CHECK de type gagne `tutorial.record` et celui de genre `tutorial` (30 types, 11 genres), sans colonne nouvelle. [R24] The type CHECK gains `account.set_locale` and the kind CHECK `account` (31 types, 12 kinds). Three nullable columns keep what a client translates in a refusal, so that a replay returns it: `error_reason` (stable code, 64 characters, only on a refusal: `ck_sync_operation_error_reason_only_when_rejected`), `error_params` and `error_causes` (JSON, only with a reason: `ck_sync_operation_error_details_need_reason`). All three are NULL for a verdict recorded before R24 |

## Identité et cycle de vie d'un deck

**Identité et cycle de vie d'un deck** : `deck.name` n'est plus unique ; il
est accompagné d'un `discriminator` de quatre chiffres (« 0001 » à « 9999 », le format
est garanti par un CHECK), tiré par le serveur, et c'est le couple (nom, discriminant)
qui est unique parmi **tous les decks d'un même compte**, supprimés compris (Lot 6, D2 ;
au Lot 2, l'unicité valait sur toute la base). Le serveur tire le discriminant parmi
ceux que le compte n'a pas encore pris pour ce nom, et le 409 d'épuisement des 9999
discriminants ne compte que les decks du compte. Deux comptes peuvent donc avoir chacun
un « Banu Princes#1234 » : un deck ne se désigne plus de façon univoque sans son
propriétaire, à garder en tête pour l'import VDB (Lot 9). Deux horodatages UTC portent
le cycle de vie, indépendamment du statut : `archived_at` (rangé) et `deleted_at`
(supprimé logiquement). `DeckStatus` se réduit donc à `draft` et `active` : « rangé »
et « supprimé » sont des dates, pas des statuts, et désarchiver n'oblige pas à deviner
quel statut restaurer.

**Colonne `deck.status`, gardée sans usage (Lot 17, P11).** Depuis la v2.3, le statut
d'un deck se calcule à chaque lecture (légal au jour du serveur et sans proxy :
`active`, sinon `draft` ; [regles-vtes.md](regles-vtes.md), « Statut d'un deck »). La
colonne reste en base, avec son CHECK `ck_deck_deck_status` et sa valeur par défaut
`draft`, mais le service ne la lit ni ne l'écrit plus : une création y laisse `draft`,
et aucun deck n'est réaligné. L'attribut ORM porte le nom `legacy_status` (la colonne
garde le nom `status`), pour qu'un code qui lirait encore `deck.status` échoue au lieu
de rendre une valeur périmée. Aucune révision : la colonne se retirera le jour où une
révision recréera `deck` pour une autre raison. Un retour du code à la v2.2 retrouve
dans la colonne les statuts manuels d'avant la v2.3, et `draft` pour les decks créés
depuis, valeurs qu'il sait lire, sans migration. Une requête SQL directe ou un relevé
de `scripts/compare_db.py` qui lirait cette colonne ne dit donc rien du statut affiché.


## Choix transverses

Choix transverses : dates/heures stockées en **UTC** (les schémas d'entrée exigent un
fuseau et normalisent, les schémas de lecture ressortent un instant explicite suffixé
« Z ») ; enums fermés (catégorie de carte, statut de deck, archétype depuis le Lot 8,
mono/multi, format, type de ronde, type de coût, exigence de discipline, type d'occurrence) portés
par des CHECK nommés en base ; SQLite avec `PRAGMA foreign_keys = ON` sur chaque
connexion (`backend/app/db/session.py`), sauf pendant une migration, où
`migrations/env.py` les coupe le temps du mode batch (qui recrée les tables, et vidait
`deck_card` en cascade) puis passe un `PRAGMA foreign_key_check` avant de rendre la
main. Le contenu d'un bundle n'est pas une table :
c'est la projection des occurrences `precon` qui le désignent (`BundleContentRead`),
au format carte × exemplaires, entrée prévue pour verser un produit dans le stock.


## Règles portant sur plusieurs lignes

Non exprimables en contraintes de colonne, elles vivent dans les services et
leurs tests.

**Règles portant sur plusieurs lignes** (non exprimables en simples contraintes de
colonne) → en logique de service + tests :

- deck légal, les cinq règles de [regles-vtes.md](regles-vtes.md) ;
- comptabilité du stock : pour **chaque compte**, chaque rangement et chaque entrée
  de ce rangement (carte × langue × extension), la somme des exemplaires réels
  (`quantity - proxy_quantity`) alloués par les decks vivants **de ce compte**
  (archivés compris) **qui puisent dans ce rangement** ne dépasse pas
  `quantity_owned` (A4 du Lot 14 ; tant que tous les decks puisent dans « Non
  rangé », la somme sur tous les decks du compte est la même). Une ligne de deck qui consomme au
  moins un exemplaire réel exige une entrée du même compte ; les decks d'un autre
  compte n'entrent jamais dans la somme, ni dans le message d'un 409. Depuis le
  Lot 14b (C5 de `docs/lots/14b-prets/plan.md`, étape B1), la somme compte aussi
  les exemplaires non rendus des lignes prêtées **depuis ce rangement** ; une
  ligne prêtée depuis un deck n'y ajoute rien, ses exemplaires restant comptés
  dans le deck. Depuis l'étape B2 (C20), un deck ne prélève que ses réels
  possédés : la somme retire les exemplaires non rendus des emprunts qui servent
  ces decks ;
- prêts (Lot 14b, C6 et C7) : par deck et par impression, les exemplaires non
  rendus prêtés depuis le deck ne dépassent pas ses exemplaires réels ; une
  écriture qui baisse la ligne du deck sous ce nombre déplace le surplus sur une
  ligne du même prêt tirée du rangement d'où le deck puise (D14) ; les retours
  d'une ligne ne dépassent pas sa quantité, et aucun ne précède le jour du prêt ;
  un deck dont une ligne prêtée court pendant un tournoi ne s'y joue pas en
  championnat national, en Grand Prix ni en championnat continental (D12,
  [regles-vtes.md](regles-vtes.md)) ;
- emprunts dans un deck (Lot 14b, C19 à C23, étape B2) : par deck et par
  impression, les exemplaires non rendus des lignes d'emprunt qui servent la
  ligne ne dépassent pas ses réels (`quantity - proxy_quantity`), et les
  exemplaires prêtés depuis le deck ne dépassent pas ses réels possédés (réels
  moins empruntés) ; l'entrée d'un emprunt baisse `proxy_quantity` d'autant, sa
  sortie la remonte ; une ligne qui baisse sous ses empruntés les fait passer
  sur une ligne du même emprunt sans deck, avant le déplacement de D14, le
  serveur appliquant la ligne écrite (le proxy qui remplace la carte quand la
  ligne reste, D23, vient de l'écriture du client, sans colonne ni règle du
  serveur) ; un deck
  qui joue un proxy autorise les proxies, et la carte empruntée compte comme
  réelle pour le retrait de l'autorisation du Lot 17 (D21, qui remplace C22) ;
  le retour de la carte rend `proxy_allowed` d'office ; un deck qui joue un
  proxy ne se joue pas aux trois niveaux de championnat tant que le tournoi
  n'est pas terminé (D20, D22), une carte empruntée présente tout le tournoi
  comptant comme réelle ([regles-vtes.md](regles-vtes.md)) ;
- tournoi mono-deck → toutes mes participations pointent le même deck, « mes »
  désignant le joueur `is_me` du compte propriétaire du tournoi (Lot 6), les
  participations sans deck étant ignorées et un deck prêté à un adversaire n'entrant
  pas en compte ;
- cohérence VP/GW ([regles-vtes.md](regles-vtes.md) : VP en multiples de 0,5 et bornés par la table, GW à 2 VP au
  moins, GW certain au-delà de la moitié des VP que la table peut distribuer) ;
- multi-deck interdit aux trois niveaux de championnat, et deck de finale conforme à
  la règle annoncée ([regles-vtes.md](regles-vtes.md)), contrôle rejoué par toute écriture qui peut le rompre
  (préliminaire modifiée, déplacée ou supprimée, règle ou politique changée) ;
- classement final saisi, borné par le nombre de joueurs, de 1 à 5 si j'ai joué la
  finale, 1 si j'y ai le GW ;
- gel de la liste jouée ([regles-vtes.md](regles-vtes.md)) : dans une partie, un deck n'a qu'une version, quelle
  que soit la ligne qui le joue ; dans un tournoi, une ligne `tournament_deck_version`
  existe pour un deck si et seulement si une partie du tournoi le joue, et toutes ces
  parties portent sa version. Seules la création, le remplacement de la table, le
  changement de tournoi et le drapeau `refreeze_decklists` décident des versions ;
  toute autre écriture les garde. Une création qui porte `played_decklist` (Lot 20)
  fige cette liste au lieu de la liste actuelle ; si la dernière version avance d'un
  numéro, `updated_at` des parties et des tournois qui la portent est touché ;
- champs de deck adverse seulement sur une ligne d'adversaire qui ne joue pas un de
  mes decks ; une ligne sans joueur porte un siège, un deck prêté ou un champ adverse
  (des notes seules ne suffisent pas), jamais de VP ;
- un seul « Non rangé » par compte, jamais renommé, rechangé ni supprimé, seules
  ses notes se modifiant ; supprimer un autre rangement verse son contenu dans
  « Non rangé » (Lot 14, P6, `inventories.delete_inventory`, étape B1) ;
- progression d'un tutoriel monotone : le statut le plus avancé l'emporte
  (`completed` sur `dismissed`), une issue égale ou moins avancée ne réécrit rien ;
  au plus 100 lignes par compte (Lot 19, A4 et A6, `app.services.tutorials`) ;
- réconciliation stock ↔ decks (optionnelle ; aucun `decisions.md` ne la traite).

## Révisions

Colonnes `--sql` mesurées le 2026-11-28, révision par révision
(`alembic upgrade <précédente>:<révision> --sql` et `downgrade <révision>:<précédente> --sql`,
sur une base vide du scratchpad) : « oui » se rend hors ligne, « non » exige une
vraie base (mode batch, ou garde qui lit la base). « Garde » reprend ce que dit
CLAUDE.md §6 ; le nombre de `RuntimeError` de chaque fichier le corrobore, sans
qu'on ait rejoué chaque garde.

| R | Révision | Lot | Effet | Montée `--sql` | Descente `--sql` | Garde, perte | En production |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R1 | `a59a3613de12` | Lot 1 | schéma initial, 21 tables ; langues EN, FR, ES, XX semées | oui | — | — | à la création de la base (v1.0.0) |
| R2 | `de3b00e38c8d` | Lot 2 | archivage et suppression logique des decks (mode batch) | non | non | — | à la création de la base (v1.0.0) |
| R3 | `5dc50e3c1701` | Lot 2 | discriminant de deck, decklist figée (`deleted_deck_card`, 22 tables), `card.legal_from`, statuts réduits à `draft`/`active` (mode batch) | non | non | descente : supprime `deleted_deck_card` | à la création de la base (v1.0.0) |
| R4 | `8cc70f4bbbcc` | Lot 3 | journal `sync_operation` (23 tables) | oui | oui | descente : supprime le journal | à la création de la base (v1.0.0) |
| R5 | `6c9a178b7a1d` | Lot 4 | `proxy_allowed` passe de `card_copy` à `deck` (mode batch) | non | non | montée et descente refusées si `card_copy`, `deck_card` ou `deleted_deck_card` ont une ligne | à la création de la base (v1.0.0) |
| R6 | `b7e41d0c9a52` | Lot 4 | extension dans la clé du stock, `card_set.is_placeholder` (mode batch) | non | non | même garde que R5 | à la création de la base (v1.0.0) |
| R7 | `f3a91c47b2de` | hors lot (2026-09-29) | `deck_card` vise `card_printing` et `language`, plus `card_copy` | oui | non | descente refusée s'il existe une ligne tout-proxy sans entrée de collection | à la création de la base (v1.0.0) |
| R8 | `32d62f354d89` | Lot 6 | `user_account`, `auth_session`, compte historique `id = 1` (25 tables) | oui | non | descente refusée dès qu'un autre compte existe | à la création de la base (v1.0.0) |
| R9 | `89695b77ef45` | Lot 6 | `user_id` sur neuf tables, données rattachées au compte 1 (première conversion de données) | oui | non | descente refusée dès qu'une ligne appartient à un autre compte | à la création de la base (v1.0.0) |
| R10 | `783b24f9e769` | Lot 7 | champs de tournoi, CHECK des parties, colonnes du journal, un « Moi » par compte | oui | non | descente refusée dès qu'une partie, un tournoi, une participation ou une opération du Lot 7 existe | à la création de la base (v1.0.0) |
| R11 | `e2a7819dd4a2` | Lot 7 | `venue`, `player`, `tournament`, `game` en `AUTOINCREMENT` | oui | oui | — | à la création de la base (v1.0.0) |
| R12 | `8ab23342a26f` | Chercher | `card.library_requirement` (`ADD COLUMN`) | oui | oui | descente sans garde (rétablie par un réimport) | à la création de la base (v1.0.0) |
| R13 | `ac6cda5ad252` | Lot 8 | `deck_version`, `deck_version_card`, `tournament_deck_version` (28 tables) ; `participation` et `deck` recréées ; archétype en enum | oui (1) | non | montée refusée pour un archétype non convertible ; descente refusée dès qu'une version ou un champ adverse existe | à la création de la base (v1.0.0) |
| R14 | `5f2b8e9d0c41` | Lot 9 | `deck.vdb_deck_id` (`ADD COLUMN`) | oui | non | descente refusée dès qu'un deck est lié | à la création de la base (v1.0.0) |
| R15 | `c4e8a1f2d7b3` | Lot 12 | `auth_session.user_agent`, `last_used_at` (`ADD COLUMN`) | oui | oui | descente sans garde | 2026-11-20 (v1.1.0) |
| R16 | `dda2c510a2f2` | Lot 13 | `deck_share`, `deck_share_card` (30 tables) | oui | non | descente refusée dès qu'un lien existe | 2026-11-22 (v1.2.0) |
| R17 | `b3f1c7a9e2d4` | Compte-rendu | `tournament_report`, `tournament_report_version` (32 tables) | oui | non | descente refusée dès qu'un compte-rendu existe | 2026-11-26 (v1.2.1) |
| R18 | `e6d2a4b8c1f5` | v1.2.2 | `tournament_report.include_my_notes`, `NOT NULL DEFAULT 1` | oui | non | descente refusée dès qu'un compte-rendu a la case décochée | 2026-11-28 (v1.2.2) |
| R19 | `f7a3c9e1b5d2` | v1.2.2 | `user_account.display_name` (`ADD COLUMN`) | oui | non | descente refusée dès qu'un compte a un nom | 2026-11-28 (v1.2.2) |
| R20 | `af86e280b054` | Lot 14 | `inventory` (33 tables), un « Non rangé » par compte ; `card_copy` recréée avec le rangement dans sa clé, toutes ses entrées dans « Non rangé » ; `deck` recréée avec `inventory_id` (« Non rangé » pour un deck non supprimé) ; journal recréé, CHECK élargis | oui | non | descente refusée dès qu'un rangement autre que « Non rangé », une entrée ou un deck rangés ailleurs, une opération de rangement au journal ou une note sur « Non rangé » existent | 2026-12-08 (v2.0.0) |
| R21 | `c18e5a7d3f20` | Lot 18 | journal recréé, CHECK de type élargi à `deck_card.reprint` ; aucune table ni colonne | oui | non | descente refusée dès qu'un `deck_card.reprint` est au journal (le retirer ferait réappliquer son rejeu) | 2026-12-14 (v2.4.0) |
| R22 | `d4b7e2a9c615` | Lot 14b | `loan`, `loan_line`, `loan_return` (36 tables) ; journal recréé avec `loan_id`, CHECK élargis aux quatre types `loan.*` et au genre `loan` ; aucune conversion ; CHECK `ck_loan_line_source_by_direction` repris sur place à l'étape A2 (2026-12-21), la révision n'étant pas encore en production | oui | non | descente refusée dès qu'un prêt existe ou qu'une opération de prêt est au journal | oui, 2026-12-28 (v2.5.0) |
| R23 | `e5c9a1f37b24` | Lot 19 | `tutorial_progress` (37 tables) ; journal recréé, CHECK de type élargi à `tutorial.record` et de genre à `tutorial` | oui | non | descente refusée dès qu'une progression existe ou qu'un `tutorial.record` est au journal | oui, 2026-12-30 (v2.6.0) |
| R24 | `a7d3c1e94b60` | Interface languages | `user_account.locale` (`ADD COLUMN` with its CHECK); journal rebuilt with `error_reason`, `error_params`, `error_causes`, CHECKs widened to the `account.set_locale` type and the `account` kind | yes | no | downgrade refused once an account has a language, an `account.set_locale` is in the journal, or a refusal carries a reason (so, in practice, soon after going live) | not yet |

(1) La montée de R13 appelle `fold_text` : elle se joue sur une connexion ouverte
par l'application, pas dans le client `sqlite3` nu.

Formes à connaître :

- R2, R3, R5 et R6 passent par le **mode batch** ; `migrations/env.py` coupe
  `PRAGMA foreign_keys` le temps d'une migration puis passe un
  `foreign_key_check` (sans quoi le mode batch vidait `deck_card` en cascade).
- R7, R8, R9, R10, R11, R13, R20, R21 et R22 **renomment puis recréent** les tables à la main,
  hors mode batch, pour un ordre des contraintes stable. À la descente, R20 recrée
  `deck` sous sa forme de R13 puis lui rend `vdb_deck_id` par `ADD COLUMN`, si bien
  que le DDL de R19 ressort au caractère près.
- R12, R14, R15, R18 et R19 sont des `ADD COLUMN`, sans recréer de table.
- Seules R9, R10, R13 et R20 **convertissent des données** (rattachement au compte 1,
  « Moi » par compte, archétypes, « Non rangé » par compte avec la collection et les
  decks qui y sont rattachés). R20 est la première à convertir des données de
  production réelles : elle s'essaie sur une copie de la base servie (étape F).
- Une base qui n'est pas à la tête fait refuser le démarrage de l'API
  (`backend/app/db/schema_check.py`, `SCHEMA_REVISION_CHECK`).
