"""OpenAPI contract tests (Lot 0).

Two distinct angles, see CLAUDE.md §7 and §10 (contract-first):

- the *shape* of the OpenAPI schema produced by the running application (what the
  front end can expect from `/health`);
- the *non-divergence* between `contracts/openapi.json` (versioned) and this same
  live schema: the safeguard that stops the contract from drifting from the code
  without anyone noticing.
"""

import os
import subprocess
import sys
from pathlib import Path

from app.main import app

BACKEND_DIR = Path(__file__).resolve().parent.parent
EXPORT_SCRIPT = BACKEND_DIR / "scripts" / "export_openapi.py"


def test_openapi_exposes_health_with_expected_operation_id():
    schema = app.openapi()

    health_get = schema["paths"]["/health"]["get"]
    assert health_get["operationId"] == "getHealth"


def test_openapi_health_response_schema_matches_contract():
    schema = app.openapi()
    health_get = schema["paths"]["/health"]["get"]

    response_schema = health_get["responses"]["200"]["content"]["application/json"][
        "schema"
    ]
    assert response_schema == {"$ref": "#/components/schemas/HealthResponse"}

    health_response = schema["components"]["schemas"]["HealthResponse"]
    assert health_response["required"] == ["status", "version"]
    assert health_response["properties"]["version"]["type"] == "string"
    assert (
        health_response["properties"]["status"]["$ref"]
        == "#/components/schemas/HealthStatus"
    )

    health_status = schema["components"]["schemas"]["HealthStatus"]
    assert health_status["enum"] == ["ok"]


def test_committed_contract_matches_app_openapi():
    """`contracts/openapi.json` must never diverge from the app's schema.

    Reuses the `--check` mode of `scripts/export_openapi.py` (single source of the
    comparison logic, see contracts/README.md) rather than reimplementing it here.
    Must fail explicitly if a Pydantic schema or a route changes without the
    versioned contract being regenerated.

    The versioned contract is generated with `SESSION_COOKIE_SECURE` at its default
    value (true, see `app.routers.common`): the subprocess receives an environment
    that forces it, so as not to depend on the test fallback set by
    `tests/conftest.py` (Lot 6), which only holds for `TestClient` and would change
    the name of the session cookie declared in the schema.
    """
    env = {**os.environ, "SESSION_COOKIE_SECURE": "true"}
    result = subprocess.run(
        [sys.executable, str(EXPORT_SCRIPT), "--check"],
        cwd=BACKEND_DIR,
        capture_output=True,
        text=True,
        check=False,
        env=env,
    )

    assert result.returncode == 0, (
        "contracts/openapi.json est désynchronisé de l'application. "
        "Lancer `python scripts/export_openapi.py` pour le régénérer.\n"
        f"stdout: {result.stdout}\nstderr: {result.stderr}"
    )


# --- Business resources (Lot 2) ----------------------------------------------

EXPECTED_OPERATIONS = {
    ("get", "/health"): "getHealth",
    ("post", "/inscription"): "signUp",
    ("post", "/connexion"): "logIn",
    ("post", "/deconnexion"): "logOut",
    ("get", "/moi"): "readCurrentUser",
    # v1.2.2 (A10): display name in the reports.
    ("patch", "/moi"): "updateCurrentUser",
    ("get", "/cartes"): "listCards",
    ("get", "/cartes/version"): "getCatalogVersion",
    ("get", "/cartes/{card_id}"): "getCard",
    ("get", "/cartes/promos/{file_name}"): "getPromoImage",
    ("get", "/bundles"): "listBundles",
    ("get", "/bundles/{bundle_id}"): "getBundle",
    ("post", "/bundles/{bundle_id}/stock"): "depositBundle",
    ("get", "/langues"): "listLanguages",
    ("post", "/langues"): "createLanguage",
    ("get", "/extensions"): "listCardSets",
    ("get", "/stock"): "listStock",
    ("post", "/stock"): "createStockEntry",
    ("get", "/stock/{card_id}/{language_code}/{card_set_id}"): "getStockEntry",
    ("patch", "/stock/{card_id}/{language_code}/{card_set_id}"): "updateStockEntry",
    ("delete", "/stock/{card_id}/{language_code}/{card_set_id}"): "deleteStockEntry",
    ("get", "/decks"): "listDecks",
    ("post", "/decks"): "createDeck",
    ("get", "/decks/{deck_id}"): "getDeck",
    ("patch", "/decks/{deck_id}"): "updateDeck",
    ("delete", "/decks/{deck_id}"): "deleteDeck",
    ("get", "/decks/{deck_id}/legalite"): "getDeckLegality",
    ("get", "/decks/{deck_id}/versions"): "listDeckVersions",
    ("get", "/decks/{deck_id}/versions/{number}/legalite"): "getDeckVersionLegality",
    ("post", "/decks/{deck_id}/cartes"): "addDeckCard",
    (
        "patch",
        "/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}",
    ): "updateDeckCard",
    (
        "delete",
        "/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}",
    ): "removeDeckCard",
    # Lot 18 (A1): change the printing of a share of a line.
    (
        "post",
        "/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression",
    ): "reprintDeckCard",
    ("post", "/sync"): "syncOperations",
    # Lot 7, step B1: the address book.
    ("get", "/joueurs"): "listPlayers",
    ("post", "/joueurs"): "createPlayer",
    ("get", "/joueurs/{player_id}"): "getPlayer",
    ("patch", "/joueurs/{player_id}"): "updatePlayer",
    ("delete", "/joueurs/{player_id}"): "deletePlayer",
    ("get", "/lieux"): "listVenues",
    ("post", "/lieux"): "createVenue",
    ("get", "/lieux/{venue_id}"): "getVenue",
    ("patch", "/lieux/{venue_id}"): "updateVenue",
    ("delete", "/lieux/{venue_id}"): "deleteVenue",
    # Lot 7, step B2: tournaments and games.
    ("get", "/tournois"): "listTournaments",
    ("post", "/tournois"): "createTournament",
    ("get", "/tournois/{tournament_id}"): "getTournament",
    ("patch", "/tournois/{tournament_id}"): "updateTournament",
    ("delete", "/tournois/{tournament_id}"): "deleteTournament",
    ("get", "/parties"): "listGames",
    ("post", "/parties"): "createGame",
    ("get", "/parties/{game_id}"): "getGame",
    ("patch", "/parties/{game_id}"): "updateGame",
    ("put", "/parties/{game_id}/participations"): "replaceGameParticipations",
    ("delete", "/parties/{game_id}"): "deleteGame",
    # Lot 9: reading a VDB deck through the server (A7).
    ("get", "/vdb/decks/{vdb_deck_id}"): "readVdbDeck",
    # Lot 12, step A1: password, sessions and account export (A1).
    ("post", "/moi/mot-de-passe"): "changePassword",
    ("get", "/moi/sessions"): "listSessions",
    ("delete", "/moi/sessions"): "revokeOtherSessions",
    ("delete", "/moi/sessions/{session_id}"): "revokeSession",
    ("get", "/moi/export"): "exportAccount",
    # Lot 13, step A1: public links to a decklist (A1).
    ("get", "/decks/{deck_id}/partages"): "listDeckShares",
    ("post", "/decks/{deck_id}/partages"): "createDeckShare",
    ("get", "/moi/partages"): "listMyShares",
    ("delete", "/moi/partages"): "purgeShares",
    ("get", "/listes/{token}"): "readSharedDecklist",
    # Tournament report lot (A1).
    ("get", "/tournois/{tournament_id}/compte-rendu"): "readTournamentReport",
    ("patch", "/tournois/{tournament_id}/compte-rendu"): (
        "updateTournamentReportSettings"
    ),
    ("get", "/tournois/{tournament_id}/compte-rendu/versions/{number}"): (
        "readTournamentReportVersion"
    ),
    ("post", "/tournois/{tournament_id}/compte-rendu/lien"): "shareTournamentReport",
    ("delete", "/tournois/{tournament_id}/compte-rendu/lien"): (
        "revokeTournamentReportLink"
    ),
    ("get", "/moi/comptes-rendus"): "listMyTournamentReports",
    # Lot 14, step A1: storages and transfer (A6).
    ("get", "/inventaires"): "listInventories",
    ("post", "/inventaires"): "createInventory",
    ("get", "/inventaires/{inventory_id}"): "getInventory",
    ("patch", "/inventaires/{inventory_id}"): "updateInventory",
    ("delete", "/inventaires/{inventory_id}"): "deleteInventory",
    ("post", "/stock/transferts"): "transferStock",
    # Lot 14b, step A1: card loans (C11).
    ("get", "/prets"): "listLoans",
    ("post", "/prets"): "createLoan",
    ("get", "/prets/{loan_id}"): "getLoan",
    ("patch", "/prets/{loan_id}"): "updateLoan",
    ("delete", "/prets/{loan_id}"): "deleteLoan",
    ("post", "/prets/{loan_id}/retours"): "returnLoan",
    # Lot 19 (A7, A8): tutorial progress.
    ("get", "/moi/tutoriels"): "listTutorialProgress",
    ("put", "/moi/tutoriels/{tutorial_key}"): "recordTutorialProgress",
    ("put", "/moi/langue"): "setAccountLocale",
    ("put", "/moi/langue-cartes"): "setAccountCardLanguage",
    # Lot 22: card scan.
    ("put", "/moi/partage-scans"): "setAccountScanSharing",
    ("get", "/scans"): "listScans",
    ("put", "/scans/{scan_id}"): "sendScan",
    ("delete", "/scans/{scan_id}"): "deleteScan",
    ("get", "/scans/{scan_id}/image"): "readScanImage",
    ("post", "/scans/{scan_id}/validation"): "confirmScan",
    # Lot 23, step A1: scan for decks and loans.
    ("post", "/scans/{scan_id}/validation/deck"): "confirmScanForDeck",
    ("post", "/scans/{scan_id}/validation/pret"): "confirmScanForLoan",
    ("post", "/scans/{scan_id}/validation/retour"): "confirmScanReturn",
    ("get", "/prets/preparations"): "listLoanDrafts",
    ("put", "/prets/preparations/{draft_id}"): "saveLoanDraft",
    ("delete", "/prets/preparations/{draft_id}"): "deleteLoanDraft",
    ("get", "/etude/photos"): "listStudyPhotos",
    ("put", "/etude/photos/{photo_id}"): "addStudyPhoto",
    ("patch", "/etude/photos/{photo_id}"): "updateStudyPhoto",
    ("delete", "/etude/photos/{photo_id}"): "deleteStudyPhoto",
    ("get", "/etude/photos/{photo_id}/image"): "readStudyPhotoImage",
    ("get", "/etude/bancs"): "listStudyBenches",
    ("get", "/etude/bancs/{name}/etiquettes"): "listStudyBenchLabels",
    ("get", "/comptes-rendus/{token}"): "readPublicTournamentReport",
    ("get", "/comptes-rendus/{token}/versions/{number}"): (
        "readPublicTournamentReportVersion"
    ),
}


def test_every_route_has_its_documented_operation_id():
    paths = app.openapi()["paths"]

    declared = {
        (method, path): operation["operationId"]
        for path, methods in paths.items()
        for method, operation in methods.items()
    }

    assert declared == EXPECTED_OPERATIONS


def test_business_errors_are_declared_with_the_error_schema():
    schema = app.openapi()
    error = schema["components"]["schemas"]["ErrorResponse"]
    assert error["required"] == ["detail"]

    add_card = schema["paths"]["/decks/{deck_id}/cartes"]["post"]["responses"]
    for status in ("404", "409"):
        assert add_card[status]["content"]["application/json"]["schema"] == {
            "$ref": "#/components/schemas/ErrorResponse"
        }
    assert add_card["201"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/DeckCardRead"
    }


def test_deletions_answer_204_without_body():
    paths = app.openapi()["paths"]

    for path in ("/stock/{card_id}/{language_code}/{card_set_id}", "/decks/{deck_id}"):
        responses = paths[path]["delete"]["responses"]
        assert "204" in responses
        assert "content" not in responses["204"]


# --- Archiving decks (Lot 2, pass 2) -----------------------------------------

ERROR_REF = {"$ref": "#/components/schemas/ErrorResponse"}
DECK_READ_REF = {"$ref": "#/components/schemas/DeckRead"}


def test_deck_legality_exposes_crypt_groups_and_banned_cards():
    """The legality verdict carries the detail of the added rules.

    Groups come out in the card format ("G2"), and faulty cards are whole cards: a
    vampire is not designated by its name alone. All these fields are **required** in
    the response (the response always contains them, even empty, and the generated
    TypeScript client must see them so, see `ReadModel`).
    """
    legality = app.openapi()["components"]["schemas"]["DeckLegality"]
    properties = legality["properties"]

    assert properties["crypt_groups"]["type"] == "array"
    assert properties["crypt_groups"]["items"] == {"type": "string"}
    assert properties["banned_cards"]["type"] == "array"
    assert properties["banned_cards"]["items"] == {
        "$ref": "#/components/schemas/CardSummary"
    }
    assert properties["not_yet_legal_cards"]["items"] == {
        "$ref": "#/components/schemas/CardSummary"
    }
    assert properties["evaluated_on"]["format"] == "date"

    assert {
        "crypt_groups",
        "banned_cards",
        "not_yet_legal_cards",
        "issues",
        "evaluated_on",
    } <= set(legality["required"])


def test_deck_read_exposes_a_nullable_archived_at():
    """`archived_at` is null as long as the deck is not archived.

    Nullable, but **present**: the response always carries the field, so it is
    required in the contract and reads as `string | null` on the TypeScript side, not
    `string | null | undefined`.
    """
    deck_read = app.openapi()["components"]["schemas"]["DeckRead"]

    archived_at = deck_read["properties"]["archived_at"]
    assert archived_at["anyOf"] == [
        {"type": "string", "format": "date-time"},
        {"type": "null"},
    ]
    assert "archived_at" in deck_read["required"]
    assert set(deck_read["required"]) == set(deck_read["properties"])


def test_deck_read_carries_the_discriminator():
    """The name is no longer enough: the name + discriminator pair identifies a deck."""
    deck_read = app.openapi()["components"]["schemas"]["DeckRead"]

    assert deck_read["properties"]["discriminator"]["type"] == "string"
    assert "discriminator" in deck_read["required"]
    # The client never provides it: it is neither in creation nor in update.
    for name in ("DeckCreate", "DeckUpdate"):
        schema = app.openapi()["components"]["schemas"][name]
        assert "discriminator" not in schema["properties"], name


def test_list_decks_takes_a_three_valued_state_filter():
    parameters = app.openapi()["paths"]["/decks"]["get"]["parameters"]
    state = next(p for p in parameters if p["name"] == "state")

    assert state["in"] == "query"
    assert state["required"] is False
    assert state["schema"]["$ref"] == "#/components/schemas/DeckListState"
    assert state["schema"]["default"] == "active"
    enum = app.openapi()["components"]["schemas"]["DeckListState"]
    assert enum["enum"] == ["active", "archived", "all"]
    # The boolean `archived` has disappeared from the request.
    assert "archived" not in {p["name"] for p in parameters}


def test_delete_deck_declares_the_archived_only_conflict():
    """Deletion is soft and reserved to archived decks.

    An active deck refused is a 409; an unknown (or already deleted) identifier, a
    404. Both carry `ErrorResponse`.
    """
    responses = app.openapi()["paths"]["/decks/{deck_id}"]["delete"]["responses"]

    assert "204" in responses
    for status in ("404", "409"):
        assert responses[status]["content"]["application/json"]["schema"] == (
            ERROR_REF
        )


def test_archive_and_restore_routes_are_gone():
    """Archiving goes through `PATCH /decks/{id}` (`archived: bool`)."""
    paths = app.openapi()["paths"]

    assert "/decks/{deck_id}/archiver" not in paths
    assert "/decks/{deck_id}/restaurer" not in paths
    patch = paths["/decks/{deck_id}"]["patch"]["responses"]
    assert patch["200"]["content"]["application/json"]["schema"] == DECK_READ_REF


def test_updating_a_deck_is_how_one_archives_it():
    """`archived` is a boolean of the payload, not a separate route."""
    deck_update = app.openapi()["components"]["schemas"]["DeckUpdate"]

    assert deck_update["properties"]["archived"]["type"] == "boolean"
    # Optional: not providing it leaves the archiving state as is.
    assert "archived" not in deck_update.get("required", [])
    # And it is not read that way: the read exposes the instant, not the boolean.
    assert "archived" not in app.openapi()["components"]["schemas"]["DeckRead"][
        "properties"
    ]


def test_every_datetime_of_the_contract_is_declared_as_an_instant():
    """An outgoing date-time is a `date-time` string, and nothing else.

    Safeguard of the serialisation fix (see `ReadModel`): normalising to *aware* UTC
    must not change the contract: the TypeScript client keeps seeing a `string`. What
    changes is the value, always suffixed with "Z".
    """
    schemas = app.openapi()["components"]["schemas"]
    dated = {
        (name, prop)
        for name, schema in schemas.items()
        for prop, definition in schema.get("properties", {}).items()
        for branch in definition.get("anyOf", [definition])
        if branch.get("format") == "date-time"
    }

    assert {
        ("DeckRead", "created_at"),
        ("DeckRead", "updated_at"),
        ("DeckRead", "archived_at"),
        ("DeckRead", "deleted_at"),
    } <= dated

    for name, prop in dated:
        definition = schemas[name]["properties"][prop]
        for branch in definition.get("anyOf", [definition]):
            if branch.get("format") == "date-time":
                assert branch["type"] == "string", f"{name}.{prop}"


def test_identifier_path_parameters_are_bounded():
    """An identifier out of a column's bounds is a 422, not a 500.

    Without bounds, the value goes down to the SQLite driver, which refuses it with
    an execution error.
    """
    paths = app.openapi()["paths"]
    checked = 0

    for path, operations in paths.items():
        for operation in operations.values():
            for parameter in operation.get("parameters", []):
                schema = parameter["schema"]
                if parameter["in"] != "path" or schema.get("type") != "integer":
                    continue
                assert schema["minimum"] == 1, (path, parameter["name"])
                assert schema["maximum"] == 2147483647, (path, parameter["name"])
                checked += 1

    assert checked >= 6


def test_error_codes_declared_per_deck_route_are_exactly_the_reachable_ones():
    paths = app.openapi()["paths"]

    def errors(path, method):
        return {
            status
            for status in paths[path][method]["responses"]
            if status in ("404", "409")
        }

    assert errors("/decks", "get") == set()
    assert errors("/decks", "post") == {"409"}
    assert errors("/decks/{deck_id}", "get") == {"404"}
    assert errors("/decks/{deck_id}", "patch") == {"404", "409"}
    assert errors("/decks/{deck_id}", "delete") == {"404", "409"}
    assert errors("/decks/{deck_id}/legalite", "get") == {"404", "409"}
    assert errors("/decks/{deck_id}/cartes", "post") == {"404", "409"}
