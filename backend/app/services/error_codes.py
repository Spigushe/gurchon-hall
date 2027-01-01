"""Registry of error codes: every `code` a service can raise, with its params.

The naming rules are in `app.services.errors`. One entry per code, grouped by
service, sorted within the group:

    _entry("venue_in_use", "name", "game_count", "tournament_count"),

`scripts/export_error_codes.py` writes the registry to
`contracts/error-codes.json`, against which the frontend checks that its
catalogues have a sentence for each code. `tests/test_error_codes.py` compares
the registry with what the source raises.
"""

from collections.abc import Iterable
from typing import NamedTuple

CODE_MAX_LENGTH = 64
"""Length of `sync_operation.error_reason`."""


class ErrorCode(NamedTuple):
    code: str
    params: tuple[str, ...]


def _entry(code: str, *params: str) -> ErrorCode:
    return ErrorCode(code, params)


def index(entries: Iterable[ErrorCode]) -> dict[str, tuple[str, ...]]:
    """Params by code; `ValueError` for a code registered twice."""
    codes: dict[str, tuple[str, ...]] = {}
    for code, params in entries:
        if code in codes:
            raise ValueError(f"Error code registered twice: {code}")
        codes[code] = params
    return codes


REGISTRY: tuple[ErrorCode, ...] = (
    # Any service (`DomainError.from_causes`): the reasons are in `causes`.
    _entry("several_reasons", "count"),
    # app.main
    _entry("origin_not_allowed"),
    _entry("rate_limited"),
    # app.services.auth
    _entry("account_email_taken", "email"),
    _entry("account_identity_taken"),
    _entry("account_username_taken", "username"),
    _entry("current_password_wrong"),
    _entry("session_current_not_revocable"),
    _entry("session_not_found", "session_id"),
    # app.services.catalog
    _entry("bundle_not_found", "bundle_id"),
    _entry("card_not_found", "card_id"),
    _entry("language_exists", "language_code"),
    _entry("language_not_found", "language_code"),
    _entry("printing_not_found", "card_id", "card_set_id"),
    # app.services.decks
    _entry("acquired_quantity_exceeds_added", "acquired_quantity", "added_quantity"),
    _entry("card_copy_acquisition_overflow", "total", "maximum"),
    _entry("card_not_in_collection", "card_id", "language_code"),
    _entry("deck_archived", "deck_id"),
    _entry("deck_card_exists", "card_id", "language_code"),
    _entry("deck_card_not_found", "deck_id", "card_id", "language_code", "card_set_id"),
    _entry("deck_composition_conflict"),
    _entry(
        "deck_copies_insufficient",
        "requested_count",
        "available_count",
        "owned_count",
    ),
    _entry("deck_deleted_read_only", "deck_id"),
    _entry("deck_discriminator_unavailable", "name", "attempts_count"),
    _entry("deck_discriminators_exhausted", "name", "discriminators_count"),
    _entry("deck_line_proxies_insufficient", "held_count", "requested_count"),
    _entry("deck_line_real_copies_insufficient", "held_count", "requested_count"),
    _entry("deck_not_archived", "deck_id"),
    _entry("deck_not_found", "deck_id"),
    _entry("deck_proxies_still_played", "deck_id", "lines_count"),
    _entry("deck_proxy_not_allowed", "deck_id"),
    _entry("deck_reprint_overflow", "total", "maximum"),
    _entry("deck_reprint_same_printing"),
    _entry("deck_version_not_found", "deck_id", "version_number"),
    _entry("deck_write_conflict"),
    _entry("proxy_quantity_above_quantity"),
    # app.services.games
    _entry("clan_not_found", "clan_id"),
    _entry("game_deck_deleted", "name"),
    _entry("game_final_taken"),
    _entry("game_not_found", "game_id"),
    _entry("game_round_taken", "round_number"),
    _entry("game_slot_taken"),
    _entry("game_write_conflict"),
    _entry("instant_out_of_range"),
    _entry("instant_without_timezone"),
    _entry("opponent_deck_not_allowed"),
    _entry("opponent_score_not_tracked", "name"),
    _entry("opponent_unnamed_empty"),
    _entry("played_decklist_without_deck"),
    _entry("round_removal_changes_final"),
    # app.services.inventories
    _entry("inventory_name_reserved"),
    _entry("inventory_name_taken", "name"),
    _entry("inventory_not_found", "inventory_id"),
    _entry("inventory_pour_overflow", "card_id", "language_code", "total", "maximum"),
    _entry("inventory_still_referenced"),
    _entry("inventory_unsorted_not_deletable"),
    _entry("inventory_unsorted_not_found"),
    _entry("inventory_unsorted_read_only", "fields"),
    # app.services.loans
    _entry("borrowed_line_with_inventory", "line_index"),
    _entry("borrowing_deck_archived", "name"),
    _entry("borrowing_deck_deleted", "name"),
    _entry(
        "borrowing_proxies_insufficient",
        "name",
        "proxies_count",
        "requested_count",
    ),
    _entry("loan_changed"),
    _entry("loan_deck_copies_insufficient", "available_count", "requested_count"),
    _entry("loan_deck_deleted", "name"),
    _entry("loan_due_before_lent"),
    _entry(
        "loan_inventory_copies_insufficient",
        "requested_count",
        "available_count",
        "owned_count",
    ),
    _entry(
        "loan_line_changed_deck",
        "card_name",
        "card_id",
        "language_code",
        "card_set_abbrev",
        "card_set_id",
        "deck_name",
    ),
    _entry(
        "loan_line_changed_inventory",
        "card_name",
        "card_id",
        "language_code",
        "card_set_abbrev",
        "card_set_id",
        "inventory_name",
    ),
    _entry(
        "loan_line_changed_no_deck",
        "card_name",
        "card_id",
        "language_code",
        "card_set_abbrev",
        "card_set_id",
    ),
    _entry(
        "loan_line_changed_source_lost",
        "card_name",
        "card_id",
        "language_code",
        "card_set_abbrev",
        "card_set_id",
    ),
    _entry(
        "loan_line_changed_unsorted",
        "card_name",
        "card_id",
        "language_code",
        "card_set_abbrev",
        "card_set_id",
    ),
    _entry("loan_line_duplicated", "line_index"),
    _entry("loan_line_not_found", "loan_id", "card_id", "language_code", "card_set_id"),
    _entry("loan_not_found", "loan_id"),
    _entry("loan_return_before_lent"),
    _entry(
        "loan_return_exceeds_outstanding",
        "loan_id",
        "outstanding_count",
        "requested_count",
    ),
    _entry("loan_to_me"),
    _entry("loan_write_conflict"),
    _entry("tournament_deck_has_lent_cards", "tournament_name", "name", "cards_count"),
    # app.services.players
    _entry("account_not_found", "user_id"),
    _entry("player_at_tables", "name", "tables_count"),
    _entry("player_has_loans", "name", "loans_count"),
    _entry("player_me_not_deletable"),
    _entry("player_name_taken", "name"),
    _entry("player_name_taken_by_me"),
    _entry("player_not_found", "player_id"),
    _entry("player_still_referenced", "name"),
    # app.services.refs
    _entry("client_ref_online_not_allowed", "kind"),
    _entry("client_ref_taken", "client_ref", "kind", "resource_id"),
    _entry("client_ref_unresolved", "kind", "client_ref"),
    _entry("tournament_not_found", "tournament_id"),
    _entry("venue_not_found", "venue_id"),
    # app.services.shares
    _entry("deck_deleted_not_shareable", "deck_id"),
    _entry("share_not_found", "share_id"),
    _entry("share_purge_write_conflict"),
    _entry("share_token_unavailable", "attempts_count"),
    _entry("share_write_conflict"),
    _entry("shared_list_not_found"),
    # app.services.stock
    _entry("bundle_deposit_overflow", "card_id", "language_code", "total", "maximum"),
    _entry("bundle_empty", "bundle_id"),
    _entry("card_copy_allocated", "allocated_count"),
    _entry("card_copy_below_allocated", "allocated_count", "requested_count"),
    _entry("card_copy_concurrent_creation"),
    _entry("card_copy_exists", "card_id", "language_code"),
    _entry("card_copy_not_found", "card_id", "language_code", "card_set_id"),
    _entry("card_copy_overflow", "total", "maximum"),
    _entry("card_copy_used_by_deck"),
    _entry(
        "transfer_copies_insufficient",
        "requested_count",
        "available_count",
        "owned_count",
    ),
    _entry("transfer_overflow", "card_id", "language_code", "total", "maximum"),
    _entry("transfer_same_inventory"),
    # app.services.sync
    _entry("operation_id_reused", "operation_id"),
    # app.services.tournament_reports
    _entry("report_link_write_conflict"),
    _entry("report_not_found", "tournament_id"),
    _entry("report_revocation_write_conflict"),
    _entry("report_settings_write_conflict"),
    _entry("report_version_not_found", "tournament_id", "version_number"),
    _entry("report_without_version"),
    _entry("shared_report_not_found"),
    # app.services.tournaments
    _entry("tournament_has_games", "games_count"),
    _entry("tournament_has_report"),
    _entry("tournament_round_count_too_low", "round_number"),
    _entry("tournament_write_conflict"),
    # app.services.scans
    _entry("scan_already_handled"),
    _entry("scan_expired", "days_count"),
    _entry("scan_id_taken"),
    _entry("scan_limit_reached", "maximum"),
    _entry("scan_not_found", "scan_id"),
    # app.services.study
    _entry("photo_invalid"),
    _entry("photo_storage_full"),
    _entry("study_bench_not_found", "name"),
    _entry("study_photo_id_taken"),
    _entry("study_photo_not_found", "photo_id"),
    # app.services.tutorials
    _entry("tutorials_limit_reached", "maximum"),
    # app.services.vdb_client
    _entry("vdb_response_too_large"),
    _entry("vdb_response_unexpected"),
    _entry("vdb_unreachable"),
    # app.services.venues
    _entry("venue_in_use", "name", "game_count", "tournament_count"),
    _entry("venue_name_taken", "name"),
    _entry("venue_still_referenced", "name"),
    # app.services.vtes_rules
    _entry("crypt_groups_incompatible", "groups"),
    _entry("crypt_too_small", "cards_count", "minimum"),
    _entry("deck_cards_banned", "cards_count", "cards"),
    _entry("deck_cards_not_yet_legal", "cards_count", "cards"),
    _entry("deck_has_lent_cards", "name", "cards_count"),
    _entry("deck_has_proxies", "name", "cards_count"),
    _entry("final_deck_not_best", "deck_name", "decks"),
    _entry("final_deck_not_played_before", "deck_name", "decks"),
    _entry("final_deck_rule_without_multi_deck"),
    _entry("game_win_certain", "victory_points", "players_count", "minimum"),
    _entry("game_win_too_few_victory_points", "victory_points", "minimum"),
    _entry("game_win_without_victory_points", "minimum"),
    _entry("library_too_large", "cards_count", "maximum"),
    _entry("library_too_small", "cards_count", "minimum"),
    _entry("multi_deck_tier_forbidden"),
    _entry("ranking_above_player_count", "ranking", "players_count"),
    _entry("ranking_final_winner_not_first", "ranking"),
    _entry("ranking_finalist_out_of_range", "ranking", "maximum"),
    _entry("round_casual_in_tournament"),
    _entry("round_number_above_count", "round_number", "rounds_count"),
    _entry("round_number_missing"),
    _entry("round_number_not_allowed"),
    _entry("round_without_tournament"),
    _entry("table_me_repeated"),
    _entry("table_player_repeated"),
    _entry("table_seat_out_of_range", "players_count"),
    _entry("table_seat_repeated"),
    _entry("table_too_many_lines", "lines_count", "players_count"),
    _entry("table_without_me"),
    _entry("tournament_ends_before_start", "starts_on", "ends_on"),
    _entry("tournament_single_deck_broken", "decks"),
    _entry("victory_points_above_table", "victory_points", "players_count"),
    _entry("victory_points_negative", "victory_points"),
    _entry("victory_points_not_half_step", "victory_points"),
    # app.routers.auth
    _entry("credentials_invalid"),
    # app.routers.common
    _entry("role_insufficient"),
    _entry("session_required"),
    # app.routers.shares
    _entry("share_ids_not_allowed", "scope"),
    _entry("share_ids_required"),
    # app.routers.sync
    _entry("write_in_progress"),
    # app.routers.vdb
    _entry("vdb_deck_not_found", "vdb_deck_id"),
)

ERROR_CODES: dict[str, tuple[str, ...]] = index(REGISTRY)
