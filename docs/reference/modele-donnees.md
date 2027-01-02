# Data model

> Status: reference, state as of v2.6.0, in production since 2026-12-30 (37 tables, 23 revisions, head `e5c9a1f37b24`, Lot 19; 36 tables and head `d4b7e2a9c615` in v2.5.0, laid down at step A1 of Lot 14b on 2026-12-17, a CHECK of `loan_line` amended in place at step A2 on 2026-12-21; 33 tables and head `c18e5a7d3f20` in v2.4.0)
> Lot: model delivered in Lot 1, then one revision per lot that changes it
> See also: [regles-vtes.md](regles-vtes.md), [contrat-api.md](contrat-api.md), CLAUDE.md §6, `backend/app/models/`, `backend/migrations/versions/`

SQLAlchemy 2.0 relational model (`backend/app/models/`), migrated by Alembic
(`backend/migrations/versions/`), on SQLite. Names in technical English; the original
French names only serve as landmarks (`Stock` → `card_copy`,
`DeckCarte` → `deck_card`). The detail and history of each revision are in
the plan of the lot that wrote it and in `docs/lots/`.

**R24 (`a7d3c1e94b60`), interface languages, v2.8.0, in production since 2026-12-31.** The head of the
scripts is R24, with 37 tables still. `user_account.locale`, `user_account.card_language` and the three
error columns of `sync_operation` are described in their rows below.

**R25 (`c4e8b2f71a35`), card scan, Lot 22 (v2.9.0), in production since 2027-01-01.** `scan` and
`study_photo`, `user_account.scan_sharing`, the `tester` role. **R26 (`f1d6a93b7c28`)**, same lot, adds
`catalog_version`. In production, the head is R26, with 40 tables.

**R27 (`b6e2d84f0c19`), card scan for decks and loans, Lot 23 (v2.10.0), in preparation, not in
production.** `loan_draft`, `loan.draft_id`, the target of a `scan` and `scan.sure`. The head of the
scripts is R27, with 41 tables.

## Tables

| Domain | Tables | Key points |
| --- | --- | --- |
| Accounts | `user_account`, `auth_session` | Lot 6. `user_account`: `email` (sign-in identifier, unique, trimmed and lowercased on write as on lookup), `username` (unique public handle, `^[A-Za-z0-9_-]{3,32}$`), `password_hash` (Argon2id PHC string, `!` for an unusable password), `role` (`user`/`tester`/`admin`, named CHECK; `tester` since R25, gives access to the study set of the card scan), [v1.2.2, R19] `display_name` (name to display in reports, 64 characters at most, one line, nullable). [R24] `locale`: interface language of the account, `en`, `fr`, `es`, `de` or `pt-BR` (named CHECK `ck_user_account_locale`), NULL until the user chooses one; the server never fills it on its own, and it is unrelated to the `language` table (printed language of a card). [R24] `card_language`: card language proposed first when a card is entered, nullable FK to `language.code`, NULL until chosen (read as `EN` by the clients). [R25] `scan_sharing`: whether the scanned photos may join the study set, NULL until the account has answered, which shares nothing. `auth_session`: `user_id` (FK, `ON DELETE CASCADE`), `token_hash` (SHA-256 of the token, unique; never the token in clear), `created_at`, Revoking a session means deleting its row. Since R15: `user_agent` (header of the sign-in or sign-up, stripped of non-printable characters, cut at 256, null if missing) and `last_used_at` (set by renewal, null read as `created_at`); `expires_at` slides, at most once a day, up to `min(now + 14 days, created_at + 90 days)` |
| Reference data | `language`, `clan`, `discipline`, `sect`, `card_type`, `card_set`, `venue`, `bundle` | all shared between accounts, except `venue`, private to each account since Lot 6 (`user_id`, name unique per account); `language` is an open table (seed EN/FR/ES/XX “other”), not an enum; `bundle` = product (precon) attached to a set; `card_set.is_placeholder` marks the placeholder set created by the import for a card published without a printing (`docs/lots/04-inventaire/decisions.md`) |
| Catalogue | `card`, `card_type_link`, `card_discipline_link`, `card_printing`, `card_printing_occurrence`, `card_translation`, `catalog_version` | `catalog_version` (R26): a single row (CHECK `ck_catalog_version_single_row`), the SHA-256 of what `GET /cartes` returns, written by the import in its own transaction; `card` = identity independent of language, natural key `vekn_id`; legality dates `banned_on` and `legal_from`; `sect_id` filled by the import for every crypt card (sect derived from the text, Search lot), null in the library; `library_requirement`, raw requirement from `vteslibmeta.csv`, read on output by `library_requirement` (R12); non-unique index `ix_card_name_group_code_advanced` (find a vampire by its name + group + advanced triple); `card_translation` (name, text, flavor, image per language); printings = card × set, with detailed occurrences (rarity, precon + copies, date) |
| Storage places | `inventory` | Lot 14 (R20, v2.0.0). A storage place of an account's collection (binder, box, drawer), on a single level, in `AUTOINCREMENT`: `user_id`, `name` (80 characters, unique per account, `uq_inventory_user_id_name`, the service also comparing without case or accents), `kind` (`InventoryKind`: `unsorted`, `binder`, `box`, `drawer`, `other`), `icon` (`InventoryIcon`, thirty-two Phosphor icons) and `color` (`InventoryColor`, ten hues), null for `unsorted` and for it alone (`ck_inventory_icon_iff_not_unsorted`, `ck_inventory_color_iff_not_unsorted`), `notes`, timestamps; uniqueness (`id`, `user_id`), target of the composite FKs of `card_copy` and `deck`. “Unsorted” (`kind = 'unsorted'`) is the reserved storage place, one per account (`ux_inventory_unsorted`, partial unique index), created by R20, by sign-up and by `manage_accounts.py create`; it receives every card without a storage place |
| Loans | `loan`, `loan_line`, `loan_return` | Lot 14b (R22, v2.5.0). `loan`: a loan of an account, in `AUTOINCREMENT`: `direction` (`LoanDirection`: `out`, I lend; `in`, it is lent to me; fixed at creation), `player_id` (composite key (`player_id`, `user_id`) to `player`), `lent_on`, `due_on` optional and not before `lent_on` (`ck_loan_due_on_not_before_lent_on`), `notes`, timestamps; uniqueness (`id`, `user_id`, `direction`), target of `loan_line`. `loan_line`: a printing (composite FK to `card_printing`, FK to `language`) and its `quantity` (≥ 1), `user_id` and `direction` copied from the loan through the composite key (`loan_id`, `user_id`, `direction`) to `loan` (`ON DELETE CASCADE`); for an outgoing loan, exactly one source, `inventory_id` (composite key to `inventory`) or `deck_id` (composite key to `deck`); for a borrowing, never a storage place, and at most the deck that the card serves in place of a proxy (D19, step A2) (`ck_loan_line_one_source`, `ck_loan_line_source_by_direction`, which replaces `ck_loan_line_source_iff_out` since step A2); indexes on the loan, on the source deck and on (`user_id`, `card_id`, `language_code`, `card_set_id`). `loan_return`: a return of a line, key (`loan_line_id`, `returned_on`), `quantity` (≥ 1), deleted with its line; without `user_id`, read through its line. A borrowed card is never a `card_copy` entry (D5); in a deck, it is only a reduced `proxy_quantity`, without a column of its own (C20) |
| Collection | `card_copy`, `deck`, `deck_card`, `deleted_deck_card` | inventory identity **card × language × set** (Lot 4): PK of `card_copy` (`card_id`, `language_code`, `card_set_id`), composite FK to `card_printing`, so that the database refuses a copy in a set where the card was not printed; `deck_card` takes the three columns into its PK, but its FKs target `card_printing` (card + set) and `language`, not `card_copy`: a line played entirely in proxies consumes nothing and therefore has no matching collection entry (`f3a91c47b2de`); `deleted_deck_card` keeps the set, with an FK to `card_set` only (a frozen decklist reserves nothing, not even the placeholder set); `deck.proxy_allowed` carries the proxy permission. [Lot 6] `user_id` at the head of the PK of `card_copy` (`user_id`, `card_id`, `language_code`, `card_set_id`), so that two accounts each have their entry for the same printing and the same language; `deck.user_id`, with the uniqueness `uq_deck_user_id_name_discriminator` and a uniqueness (`id`, `user_id`) that serves as the target of the composite FKs; `deck_card.user_id`, a copy of the deck's one guaranteed by the composite FK (`deck_id`, `user_id`) → `deck`, which makes the match with `card_copy` an equality of four columns again since `f3a91c47b2de` removed the FK between them; `deleted_deck_card` without `user_id` (it is read through its deck and counts in no sum). [Lot 8] `deck.archetype` is the `DeckArchetype` enum (six codes, CHECK `ck_deck_deck_archetype`, nullable). [Lot 9] `deck.vdb_deck_id`, identifier of the VDB deck from which the deck was imported by its address (`^[A-Za-z0-9:_-]{1,64}$`, nullable, without index or uniqueness: two decks linked to the same VDB deck remain possible), set at creation only. [Lot 14, R20] `inventory_id` in second position of the PK of `card_copy` (`user_id`, `inventory_id`, `card_id`, `language_code`, `card_set_id`), with the composite FK (`inventory_id`, `user_id`) → `inventory`: a same card × language × set has one entry per storage place that holds some; `deck.inventory_id`, the storage place the deck draws from, composite FK to `inventory`, null if and only if the deck is deleted (`ck_deck_inventory_iff_not_deleted`), indexed with the account (`ix_deck_user_id_inventory_id`); the match between deck line and entry goes through the deck: (`user_id`, `deck.inventory_id`, card, language, set). The ORM relationships `CardCopy.deck_allocations` and `DeckCard.card_copy` are removed |
| Played versions | `deck_version`, `deck_version_card` | Lot 8. `deck_version`: `user_id`, `deck_id`, `number` (≥ 1, unique per deck), `created_at` only (a version's list never changes; its `number` can move up by one since Lot 20, when a received played list is inserted before it), in `AUTOINCREMENT`; composite FK (`deck_id`, `user_id`) → `deck`, and uniqueness (`id`, `deck_id`, `user_id`) that serves as the target of `participation`. `deck_version_card`: card × quantity (≥ 1), PK (`deck_version_id`, `card_id`), FK to `card` only, like `deleted_deck_card` to `card_set`: a frozen list reserves nothing. No fingerprint, comparison is done in memory. An empty version exists (deck played without a card) |
| Sharing | `deck_share`, `deck_share_card` | Lot 13. `deck_share`: a public link to a deck's list, in `AUTOINCREMENT`; composite FK (`deck_id`, `user_id`) → `deck` (the row of a deleted deck remains, so that its frozen link keeps its FK); `token`, eight characters of `[A-Za-z0-9_]` in clear, unique, under CHECK (`GLOB`, specific to SQLite); `kind` (`live`, `frozen`), `show_notes`, `created_at`; for a frozen link only (CHECK `ck_deck_share_frozen_fields_match_kind`), `frozen_name` required, `frozen_archetype`, `frozen_notes` (copied only if `show_notes`) and `deck_version_id` (composite FK to `deck_version`, provenance). No `updated_at`: a link is created then purged. `deck_share_card`: card × quantity (≥ 1) of a frozen link, FK to `card` only, deleted with its link (`ON DELETE CASCADE`). The versions of Lot 8 do not see the links |
| Reports | `tournament_report`, `tournament_report_version` | Report lot. `tournament_report`: at most one per tournament (uniqueness of `tournament_id`), composite FK (`tournament_id`, `user_id`) → `tournament`, in `AUTOINCREMENT`; `token` null or in the format of Lot 13 (CHECK `ck_tournament_report_token_format`), unique; `include_opponent_notes` and `show_previous_versions`, false by default; since v1.2.2 (R18), `include_my_notes`, true by default; `created_at`. `tournament_report_version`: `report_id` (`ON DELETE CASCADE`), `number` (≥ 1, unique per report), `created_at`, `snapshot` (canonical JSON text of `ReportSnapshot`, sorted keys: two versions are equal if their texts are). A tournament cannot be deleted while it has a report (service) |
| Play | `player`, `tournament`, `game`, `participation`, `tournament_deck_version` | `user_id` set from Lot 6 (D7), routes and data in Lot 7; exactly one “Me” **per account**, created by R10, at sign-up and by `manage_accounts.py create`, renamable but never deletable (partial unique index `ux_player_is_me` as the last safety net); player and venue names unique per account; composite FKs (`…_id`, `user_id`) between game, tournament, venue, participation and deck, so that the database refuses a game pointing to another account's deck or tournament (a nullable column set to NULL disables the check, `MATCH SIMPLE`); `tournament.event_tier` (`standard` by default, `national_championship`, `grand_prix`, `continental_championship`), `final_deck_rule` (`best_performing`, `free_choice` or null, null enforced in single-deck), `player_count` entered and nullable, `my_ranking` entered and checked; a game outside a tournament is `casual`, a preliminary carries a round number unique within its tournament, a single final per tournament (CHECK and partial indexes); VP and GW only on the “Me” row, `participation.game_win` declared, set by the server when it is certain; an opponent row can point to one of my lent decks; `venue`, `player`, `tournament` and `game` in `AUTOINCREMENT` (R11); no tournament points or seat at the table. [Lot 8] `participation.player_id` nullable (unnamed opponent, P6; the uniqueness (`game_id`, `player_id`) holds, since SQLite does not compare NULLs), `deck_version_id` with a composite FK (`deck_version_id`, `deck_id`, `user_id`) → `deck_version` and the CHECK `ck_participation_version_requires_deck`, and on an opponent row `opponent_deck_name` (120 characters), `opponent_deck_archetype` (`DeckArchetype`) and `opponent_clan_id` (FK to `clan`). `tournament_deck_version` (A9): PK (`tournament_id`, `deck_id`), `deck_version_id` and `frozen_by_game_id`, not null and without cascade, so that the database refuses to delete the game that froze the list as long as the row designates it; the service moves it to the remaining game with the smallest identifier, or removes it |
| Tutorials | `tutorial_progress` | Lot 19 (R23, delivery of the guided home page, `docs/lots/19-aide-utilisateur/decisions.md`, A1 to A10). The outcome of a tutorial for an account: primary key (`user_id`, `tutorial_key`), FK to `user_account` without `ON DELETE`, without `AUTOINCREMENT` (no server identifier); `tutorial_key` open, held by the client, 64 characters of `[a-z0-9-]` at most (CHECK `ck_tutorial_progress_tutorial_key_format`, `GLOB` specific to SQLite); `status` (`TutorialStatus`: `dismissed`, `completed`, CHECK `ck_tutorial_progress_tutorial_status`); `created_at`, `updated_at` (last status upgrade). A tutorial without a row has never had an outcome; a tutorial in progress has no row |
| Card scan | `scan` | Lot 22 (R25). A photo read by a device, waiting for its owner: PK (`user_id`, `id`), `id` a UUID drawn by the client; `taken_at`, what the device read (`card_ids` JSON, `card_set_id`, `set_sure`, `language_code`, `read_ms`), the conditions of the shot, `sha256` and `bytes` of the file; `draw`, drawn by the server on reception, decides whether the photo may join the study set. Once validated, corrected or discarded, the row stays, emptied, with `closed_at` (CHECK `ck_scan_bytes_iff_open`): the same scan answered on a second device adds nothing. An unanswered scan is deleted after 7 days. [Lot 23, R27] `sure` (name, set and language all sure, judged by the device) and the target: `target` (`deck`, `checklist`, `loan`, `return`, NULL for the Collection) with `deck_id`, `loan_id` or `loan_draft_id`, exactly the one it calls for (CHECKs `ck_scan_deck_iff_deck_target`, `ck_scan_loan_iff_loan_target`, `ck_scan_draft_only_for_a_loan`), emptied with the rest once the scan is handled (`ck_scan_target_only_when_open`). Composite FKs with `user_id`; `ON DELETE CASCADE` to `loan` and `loan_draft`, while a deck, only deleted logically, leaves it to its service |
| Loan being prepared | `loan_draft` | Lot 23 (R27). Who, which way and when, while the cards are scanned: PK (`user_id`, `id`), `id` a UUID drawn by the client, `direction`, `player_id` (composite FK), `lent_on`, `due_on`, `notes`. A `loan` always has a line, so it cannot wait there. The first confirmed scan creates the loan, which keeps the identifier in `loan.draft_id` (unique index `ux_loan_user_id_draft_id`), and deletes the draft; without one, it goes after 7 days, or with its last waiting scan if that is later |
| Study set | `study_photo` | Lot 22 (R25). A labelled photo of the study set: `source` (`study`, taken for it; `user-submitted`, given by a validated scan), the label (`card_id`, `card_set_id`, `language_code`, `conditions`, `note`), what the device had proposed (`read_*`) and the `outcome` (`validated` or `corrected`, for a `user-submitted` photo and for it alone), the conditions of the shot. `user_id` is the author of a `study` photo; on a `user-submitted` one it is NULL, unless the person corrected the reading and agreed to be contacted. `created_at` of a `user-submitted` photo is cut to the day |
| Sync | `sync_operation` | idempotence journal of `POST /sync` (Lot 3): `operation_id` (key, unique **per account** since Lot 6: `uq_sync_operation_user_id_operation_id`), fingerprint of the received body, verdict given (`applied`/`replayed`/`rejected`), `client_ref` and `deck_id` to resolve a deck created offline. Without a foreign key, append-only: its `user_id` (Lot 6) is an identifier, not a relationship, and the partial index of applied `client_ref` values covers (`user_id`, `client_ref`). Remains portable to Barrin and retains nothing of the life cycle of decks. Its `downgrade` drops the table, hence the journal, to keep in mind before any rollback, as for `deleted_deck_card` (`docs/lots/00-02-socle/decisions.md`). [Lot 14, R20] `inventory_id` (identifier, without FK), and the type and kind CHECKs widened to `inventory.create`, `inventory.update`, `inventory.delete`, `stock.transfer` and to the `inventory` kind (24 types, 9 kinds). [Lot 18, R21] the type CHECK gains `deck_card.reprint` (25 types, 9 kinds), without a new column. [Lot 14b, R22] `loan_id` (identifier, without FK), and the CHECKs widened to `loan.create`, `loan.update`, `loan.return`, `loan.delete` and to the `loan` kind (29 types, 10 kinds). [Lot 19, R23] the type CHECK gains `tutorial.record` and the kind CHECK `tutorial` (30 types, 11 kinds), without a new column. [R24] The type CHECK gains `account.set_locale` and the kind CHECK `account` (31 types, 12 kinds). Three nullable columns keep what a client translates in a refusal, so that a replay returns it: `error_reason` (stable code, 64 characters, only on a refusal: `ck_sync_operation_error_reason_only_when_rejected`), `error_params` and `error_causes` (JSON, only with a reason: `ck_sync_operation_error_details_need_reason`). All three are NULL for a verdict recorded before R24. [R25] The type CHECK gains `scan.confirm`, `scan.delete` and `account.set_scan_sharing`, and the kind CHECK `scan` (35 types, 13 kinds); the row of a scan operation names neither the scan nor the card. [R27] The type CHECK gains `scan.confirm_deck`, `scan.confirm_loan`, `scan.confirm_return`, `loan_draft.save` and `loan_draft.delete`, and the kind CHECK `loan_draft` (40 types, 14 kinds), without a new column: these rows name nothing either |

## Photos of the card scan

The images are files, not columns: `pending/<account>/<scan>.jpg` and `study/<photo>.jpg` in
`SCAN_PHOTO_DIR` ([deploiement.md](deploiement.md), "Photos of the card scan"). The server strips
their metadata, GPS position included, before writing them. 200 scans at most wait per account,
and all the photos together hold in 5 GiB (`SCAN_PHOTO_MAX_BYTES`).

Two limits of the study set are known. A given photo carries neither account nor time, but someone
with access to the database could still bring it close to an account that added a rare card on the
same day. And since nothing links it to its author, a photo given without agreeing to be contacted
cannot be withdrawn on request.

## Identity and life cycle of a deck

**Identity and life cycle of a deck**: `deck.name` is no longer unique; it
comes with a four-digit `discriminator` (“0001” to “9999”, the format
is guaranteed by a CHECK), drawn by the server, and it is the pair (name, discriminator)
that is unique among **all the decks of one account**, deleted ones included (Lot 6, D2;
in Lot 2, uniqueness applied to the whole database). The server draws the discriminator from
those the account has not yet taken for that name, and the 409 for exhausting the 9999
discriminators only counts the account's decks. Two accounts can therefore each have
a “Banu Princes#1234”: a deck can no longer be designated unambiguously without its
owner, to keep in mind for the VDB import (Lot 9). Two UTC timestamps carry
the life cycle, independently of the status: `archived_at` (put away) and `deleted_at`
(soft-deleted). `DeckStatus` is therefore reduced to `draft` and `active`: “put away”
and “deleted” are dates, not statuses, and unarchiving does not require guessing
which status to restore.

**`deck.status` column, kept unused (Lot 17, P11).** Since v2.3, a deck's status
is computed at each read (legal on the server's day and without proxy:
`active`, otherwise `draft`; [regles-vtes.md](regles-vtes.md), “Deck status”). The
column stays in the database, with its CHECK `ck_deck_deck_status` and its default value
`draft`, but the service no longer reads or writes it: a creation leaves `draft` in it,
and no deck is realigned. The ORM attribute is named `legacy_status` (the column
keeps the name `status`), so that code that still read `deck.status` fails instead
of returning a stale value. No revision: the column will be removed the day a
revision recreates `deck` for another reason. Taking the code back to v2.2 finds
in the column the manual statuses from before v2.3, and `draft` for the decks created
since, values it knows how to read, without a migration. A direct SQL query or a snapshot
from `scripts/compare_db.py` that read this column therefore says nothing about the status shown.


## Cross-cutting choices

Cross-cutting choices: dates and times stored in **UTC** (input schemas require a
time zone and normalise, read schemas output an explicit instant suffixed with
“Z”); closed enums (card category, deck status, archetype since Lot 8,
single/multi, format, round type, cost type, discipline requirement, occurrence type) carried
by named CHECKs in the database; SQLite with `PRAGMA foreign_keys = ON` on each
connection (`backend/app/db/session.py`), except during a migration, where
`migrations/env.py` turns them off for the duration of batch mode (which recreates tables, and emptied
`deck_card` by cascade) then runs a `PRAGMA foreign_key_check` before handing
back control. The contents of a bundle are not a table:
they are the projection of the `precon` occurrences that designate it (`BundleContentRead`),
in card × copies format, the intended input for adding a product to the stock.


## Rules spanning several rows

They cannot be expressed as column constraints, and live in the services and
their tests.

**Rules spanning several rows** (not expressible as simple column
constraints) → in service logic + tests:

- legal deck, the five rules of [regles-vtes.md](regles-vtes.md);
- stock accounting: for **each account**, each storage place and each entry
  of that storage place (card × language × set), the sum of real copies
  (`quantity - proxy_quantity`) allocated by the living decks **of that account**
  (archived ones included) **that draw from that storage place** does not exceed
  `quantity_owned` (A4 of Lot 14; as long as all decks draw from “Unsorted”,
  the sum over all the account's decks is the same). A deck line that consumes at
  least one real copy requires an entry of the same account; the decks of another
  account never enter the sum, nor the message of a 409. Since
  Lot 14b (C5 of `docs/lots/14b-prets/plan.md`, step B1), the sum also counts
  the unreturned copies of the lines lent **from that storage place**; a
  line lent from a deck adds nothing to it, its copies remaining counted
  in the deck. Since step B2 (C20), a deck only draws its owned
  real copies: the sum subtracts the unreturned copies of the borrowings that serve
  those decks;
- loans (Lot 14b, C6 and C7): per deck and per printing, the unreturned
  copies lent from the deck do not exceed its real copies; a
  write that lowers the deck line below that number moves the surplus to a
  line of the same loan drawn from the storage place the deck draws from (D14); the returns
  of a line do not exceed its quantity, and none precedes the day of the loan;
  a deck with a lent line outstanding during a tournament is not played there at a
  national championship, a Grand Prix or a continental championship (D12,
  [regles-vtes.md](regles-vtes.md));
- borrowed cards in a deck (Lot 14b, C19 to C23, step B2): per deck and per
  printing, the unreturned copies of the borrowing lines that serve the
  line do not exceed its real copies (`quantity - proxy_quantity`), and the
  copies lent from the deck do not exceed its owned real copies (real
  minus borrowed); the entry of a borrowing lowers `proxy_quantity` accordingly, its
  leaving raises it again; a line that drops below its borrowed copies moves them
  to a line of the same borrowing without a deck, before the move of D14, the
  server applying the line as written (the proxy that replaces the card when the
  line stays, D23, comes from the client's write, without a column or server
  rule); a deck
  that plays a proxy allows proxies, and the borrowed card counts as
  real for the removal of the permission of Lot 17 (D21, which replaces C22);
  the return of the card gives back `proxy_allowed` automatically; a deck that plays a
  proxy is not played at the three championship levels as long as the tournament
  is not over (D20, D22), a borrowed card present for the whole tournament
  counting as real ([regles-vtes.md](regles-vtes.md));
- single-deck tournament → all my participations point to the same deck, “mine”
  designating the `is_me` player of the account that owns the tournament (Lot 6),
  participations without a deck being ignored and a deck lent to an opponent not
  being taken into account;
- VP/GW consistency ([regles-vtes.md](regles-vtes.md): VP in multiples of 0.5 and bounded by the table, GW at 2 VP at
  least, GW certain beyond half of the VP the table can distribute);
- multi-deck forbidden at the three championship levels, and final deck in line with
  the announced rule ([regles-vtes.md](regles-vtes.md)), a check replayed by every write that can break it
  (preliminary changed, moved or deleted, rule or policy changed);
- entered final standing, bounded by the number of players, from 1 to 5 if I played the
  final, 1 if I have the GW there;
- freezing of the played list ([regles-vtes.md](regles-vtes.md)): within a game, a deck has only one version,
  whatever row plays it; within a tournament, a `tournament_deck_version` row
  exists for a deck if and only if a game of the tournament plays it, and all those
  games carry its version. Only creation, replacement of the table, change of
  tournament and the `refreeze_decklists` flag decide versions;
  every other write keeps them. A creation that carries `played_decklist` (Lot 20)
  freezes that list instead of the current list; if the latest version moves up by one
  number, `updated_at` of the games and tournaments that carry it is touched;
- opposing deck fields only on an opponent row that does not play one of
  my decks; a row without a player carries a seat, a lent deck or an opposing field
  (notes alone are not enough), never VP;
- a single “Unsorted” per account, never renamed, changed or deleted, only
  its notes being editable; deleting another storage place moves its contents into
  “Unsorted” (Lot 14, P6, `inventories.delete_inventory`, step B1);
- monotonic tutorial progress: the most advanced status wins
  (`completed` over `dismissed`), an equal or less advanced outcome rewrites nothing;
  at most 100 rows per account (Lot 19, A4 and A6, `app.services.tutorials`);
- stock ↔ decks reconciliation (optional; no `decisions.md` deals with it).

## Revisions

`--sql` columns measured on 2026-11-28, revision by revision
(`alembic upgrade <previous>:<revision> --sql` and `downgrade <revision>:<previous> --sql`,
on an empty database in the scratchpad): “yes” can be rendered offline, “no” requires a
real database (batch mode, or a guard that reads the database). “Guard” repeats what
CLAUDE.md §6 says; the number of `RuntimeError` in each file corroborates it, without
each guard having been replayed.

| R | Revision | Lot | Effect | Upgrade `--sql` | Downgrade `--sql` | Guard, loss | In production |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R1 | `a59a3613de12` | Lot 1 | initial schema, 21 tables; languages EN, FR, ES, XX seeded | yes | — | — | at database creation (v1.0.0) |
| R2 | `de3b00e38c8d` | Lot 2 | archiving and soft deletion of decks (batch mode) | no | no | — | at database creation (v1.0.0) |
| R3 | `5dc50e3c1701` | Lot 2 | deck discriminator, frozen decklist (`deleted_deck_card`, 22 tables), `card.legal_from`, statuses reduced to `draft`/`active` (batch mode) | no | no | downgrade: drops `deleted_deck_card` | at database creation (v1.0.0) |
| R4 | `8cc70f4bbbcc` | Lot 3 | `sync_operation` journal (23 tables) | yes | yes | downgrade: drops the journal | at database creation (v1.0.0) |
| R5 | `6c9a178b7a1d` | Lot 4 | `proxy_allowed` moves from `card_copy` to `deck` (batch mode) | no | no | upgrade and downgrade refused if `card_copy`, `deck_card` or `deleted_deck_card` have a row | at database creation (v1.0.0) |
| R6 | `b7e41d0c9a52` | Lot 4 | set in the stock key, `card_set.is_placeholder` (batch mode) | no | no | same guard as R5 | at database creation (v1.0.0) |
| R7 | `f3a91c47b2de` | outside lots (2026-09-29) | `deck_card` targets `card_printing` and `language`, no longer `card_copy` | yes | no | downgrade refused if there is an all-proxy line without a collection entry | at database creation (v1.0.0) |
| R8 | `32d62f354d89` | Lot 6 | `user_account`, `auth_session`, legacy account `id = 1` (25 tables) | yes | no | downgrade refused as soon as another account exists | at database creation (v1.0.0) |
| R9 | `89695b77ef45` | Lot 6 | `user_id` on nine tables, data attached to account 1 (first data conversion) | yes | no | downgrade refused as soon as a row belongs to another account | at database creation (v1.0.0) |
| R10 | `783b24f9e769` | Lot 7 | tournament fields, game CHECKs, journal columns, one “Me” per account | yes | no | downgrade refused as soon as a game, tournament, participation or Lot 7 operation exists | at database creation (v1.0.0) |
| R11 | `e2a7819dd4a2` | Lot 7 | `venue`, `player`, `tournament`, `game` in `AUTOINCREMENT` | yes | yes | — | at database creation (v1.0.0) |
| R12 | `8ab23342a26f` | Search | `card.library_requirement` (`ADD COLUMN`) | yes | yes | downgrade without guard (restored by a reimport) | at database creation (v1.0.0) |
| R13 | `ac6cda5ad252` | Lot 8 | `deck_version`, `deck_version_card`, `tournament_deck_version` (28 tables); `participation` and `deck` recreated; archetype as an enum | yes (1) | no | upgrade refused for a non-convertible archetype; downgrade refused as soon as a version or an opposing field exists | at database creation (v1.0.0) |
| R14 | `5f2b8e9d0c41` | Lot 9 | `deck.vdb_deck_id` (`ADD COLUMN`) | yes | no | downgrade refused as soon as a deck is linked | at database creation (v1.0.0) |
| R15 | `c4e8a1f2d7b3` | Lot 12 | `auth_session.user_agent`, `last_used_at` (`ADD COLUMN`) | yes | yes | downgrade without guard | 2026-11-20 (v1.1.0) |
| R16 | `dda2c510a2f2` | Lot 13 | `deck_share`, `deck_share_card` (30 tables) | yes | no | downgrade refused as soon as a link exists | 2026-11-22 (v1.2.0) |
| R17 | `b3f1c7a9e2d4` | Report | `tournament_report`, `tournament_report_version` (32 tables) | yes | no | downgrade refused as soon as a report exists | 2026-11-26 (v1.2.1) |
| R18 | `e6d2a4b8c1f5` | v1.2.2 | `tournament_report.include_my_notes`, `NOT NULL DEFAULT 1` | yes | no | downgrade refused as soon as a report has the box unticked | 2026-11-28 (v1.2.2) |
| R19 | `f7a3c9e1b5d2` | v1.2.2 | `user_account.display_name` (`ADD COLUMN`) | yes | no | downgrade refused as soon as an account has a name | 2026-11-28 (v1.2.2) |
| R20 | `af86e280b054` | Lot 14 | `inventory` (33 tables), one “Unsorted” per account; `card_copy` recreated with the storage place in its key, all its entries in “Unsorted”; `deck` recreated with `inventory_id` (“Unsorted” for a non-deleted deck); journal recreated, CHECKs widened | yes | no | downgrade refused as soon as a storage place other than “Unsorted”, an entry or a deck stored elsewhere, a storage-place operation in the journal or a note on “Unsorted” exist | 2026-12-08 (v2.0.0) |
| R21 | `c18e5a7d3f20` | Lot 18 | journal recreated, type CHECK widened to `deck_card.reprint`; no table or column | yes | no | downgrade refused as soon as a `deck_card.reprint` is in the journal (removing it would cause its replay to be applied again) | 2026-12-14 (v2.4.0) |
| R22 | `d4b7e2a9c615` | Lot 14b | `loan`, `loan_line`, `loan_return` (36 tables); journal recreated with `loan_id`, CHECKs widened to the four `loan.*` types and the `loan` kind; no conversion; CHECK `ck_loan_line_source_by_direction` amended in place at step A2 (2026-12-21), the revision not yet being in production | yes | no | downgrade refused as soon as a loan exists or a loan operation is in the journal | yes, 2026-12-28 (v2.5.0) |
| R23 | `e5c9a1f37b24` | Lot 19 | `tutorial_progress` (37 tables); journal recreated, type CHECK widened to `tutorial.record` and kind CHECK to `tutorial` | yes | no | downgrade refused as soon as a progress record exists or a `tutorial.record` is in the journal | yes, 2026-12-30 (v2.6.0) |
| R24 | `a7d3c1e94b60` | Interface languages | `user_account.locale` (`ADD COLUMN` with its CHECK) and `user_account.card_language` (`ADD COLUMN` with its FK, added in place on 2026-12-31, the revision not yet being in production); journal rebuilt with `error_reason`, `error_params`, `error_causes`, CHECKs widened to the `account.set_locale` and `account.set_card_language` types and the `account` kind | yes | no | downgrade refused once an account has a language (interface or cards), an `account.*` operation is in the journal, or a refusal carries a reason (so, in practice, soon after going live) | yes, 2026-12-31 (v2.8.0) |
| R25 | `c4e8b2f71a35` | Lot 22 | `scan`, `study_photo` (39 tables); `user_account` rebuilt (role CHECK widened to `tester`, `scan_sharing`); journal rebuilt, CHECKs widened to `scan.confirm`, `scan.delete`, `account.set_scan_sharing` and to the `scan` kind | yes | no | downgrade refused as soon as a scan, a study photo, a `tester` account, an answer about sharing or a scan operation in the journal exists | yes, 2027-01-01 (v2.9.0) |
| R26 | `f1d6a93b7c28` | Lot 22 | `catalog_version` (40 tables), empty until the next import | yes | yes | drops the table; the next import writes the version again | yes, 2027-01-01 (v2.9.0) |
| R27 | `b6e2d84f0c19` | Lot 23 | `loan_draft` (41 tables); `loan.draft_id` (`ADD COLUMN`) and two unique indexes on `loan`; `scan` rebuilt with its target and `sure`, rows kept; journal rebuilt, CHECKs widened to the five types of the lot and to the `loan_draft` kind | yes | no | downgrade refused as soon as a prepared loan, a loan that comes from one, a scan with a target or an operation of the lot in the journal exists; `sure` is dropped | no |

(1) The upgrade of R13 calls `fold_text`: it is run on a connection opened
by the application, not in the bare `sqlite3` client.

Shapes to know:

- R2, R3, R5 and R6 go through **batch mode**; `migrations/env.py` turns off
  `PRAGMA foreign_keys` for the duration of a migration then runs a
  `foreign_key_check` (without which batch mode emptied `deck_card` by cascade).
- R7, R8, R9, R10, R11, R13, R20, R21 and R22 **rename then recreate** the tables by hand,
  outside batch mode, for a stable order of constraints. On downgrade, R20 recreates
  `deck` in its R13 form then gives it back `vdb_deck_id` through `ADD COLUMN`, so that
  the DDL of R19 comes out identical to the character.
- R25 rebuilds `user_account`, to which the other tables point: it creates the new table, copies, drops
  the old one, then renames, in that order. `display_name`, `locale` and `card_language` go back in
  through the `ADD COLUMN`s of R19 and R24: the downgrade of R24 drops `card_language`, which SQLite
  refuses if its foreign key is declared at the level of the table.
- R12, R14, R15, R18 and R19 are `ADD COLUMN`s, without recreating a table.
- Only R9, R10, R13 and R20 **convert data** (attachment to account 1,
  “Me” per account, archetypes, “Unsorted” per account with the collection and the
  decks attached to it). R20 is the first to convert real production
  data: it is tried on a copy of the served database (step F).
- A database that is not at the head makes the API refuse to start
  (`backend/app/db/schema_check.py`, `SCHEMA_REVISION_CHECK`).
