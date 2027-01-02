"""Alembic migrations: the migrated schema is that of the models, and reversible.

Each test works on a throwaway SQLite file (`tmp_path`), not on an in-memory
database: Alembic connects to it as in real use, through a second process that reads
`DATABASE_URL` via `migrations/env.py`. Commands are run as subprocesses (`python -m
alembic`), as `test_openapi_contract` does for the OpenAPI export, which also avoids
Alembic's `fileConfig` reconfiguring the logging of the test process.

These tests never touch `backend/vtes.db` (see
`test_migrations_never_touch_the_default_database`).

Note on `alembic check`: it compares tables, columns, indexes and foreign keys, but
**not** `CHECK` constraints (Alembic does not autogenerate them). The schema
comparison test below fills that gap, because they are what carry the closed
enumerations and the bounds.

Note on data: batch mode recreates the tables it modifies. The tests of the last
section therefore migrate **populated** databases (deck composition, played game,
catalogue), because a migration that breaks nothing on an empty database may
perfectly well empty a real one (see `migrations/env.py`, which cuts foreign keys
then checks).
"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text

from app.db.session import DEFAULT_DATABASE_URL, create_app_engine
from app.models import Base

BACKEND_DIR = Path(__file__).resolve().parent.parent
ALEMBIC_INI = BACKEND_DIR / "alembic.ini"
INITIAL_REVISION = "a59a3613de12"
ARCHIVE_REVISION = "de3b00e38c8d"  # archiving and soft deletion of decks
DECK_IDENTITY_REVISION = "5dc50e3c1701"  # discriminator, frozen decklist, legality
SYNC_REVISION = "8cc70f4bbbcc"  # idempotency journal of the offline queue (Lot 3)
PROXY_REVISION = "6c9a178b7a1d"  # proxy allowed at deck level (Lot 4, pass A)
EXTENSION_REVISION = "b7e41d0c9a52"  # set in the identity of the stock (Lot 4B)
LOT4B_REVISION = "f3a91c47b2de"  # deck_card without collection entry (Lot 4b, A1)
ACCOUNTS_REVISION = "32d62f354d89"  # accounts and sessions (Lot 6, R8)
OWNER_REVISION = "89695b77ef45"  # owner on the data (Lot 6, R9)
PRACTICE_REVISION = "783b24f9e769"  # practice of play (Lot 7, R10)
IDS_REVISION = "e2a7819dd4a2"  # identifiers never reassigned (Lot 7, R11)
REQUIREMENT_REVISION = "8ab23342a26f"  # requirement of cards (Chercher lot, R12)
VERSIONS_REVISION = "ac6cda5ad252"  # played versions and opponent deck (Lot 8, R13)
VDB_LINK_REVISION = "5f2b8e9d0c41"  # VDB link on the deck (Lot 9, R14)
SESSION_DEVICE_REVISION = "c4e8a1f2d7b3"  # device, last use (Lot 12, R15)
SHARES_REVISION = "dda2c510a2f2"  # public links to a decklist (Lot 13, R16)
REPORTS_REVISION = "b3f1c7a9e2d4"  # tournament reports (tournament report lot, R17)
MY_NOTES_REVISION = "e6d2a4b8c1f5"  # my table notes in the report (v1.2.2, R18)
DISPLAY_NAME_REVISION = "f7a3c9e1b5d2"  # display name of the account (v1.2.2, R19)
INVENTORIES_REVISION = "af86e280b054"  # collection storages (Lot 14, R20)
REPRINT_REVISION = "c18e5a7d3f20"  # changing the printing of a line (Lot 18, R21)
LOANS_REVISION = "d4b7e2a9c615"  # card loans (Lot 14b, R22)
TUTORIALS_REVISION = "e5c9a1f37b24"  # tutorial progress (Lot 19, R23)
LOCALE_REVISION = "a7d3c1e94b60"  # account language, error details (R24)
SCAN_REVISION = "c4e8b2f71a35"  # card scan, sharing choice, tester role (Lot 22, R25)
CATALOG_VERSION_REVISION = "f1d6a93b7c28"  # version of the catalogue (Lot 22, R26)
SCAN_TARGETS_REVISION = "b6e2d84f0c19"  # scan for decks and loans (Lot 23, R27)
HEAD_REVISION = SCAN_TARGETS_REVISION
REVISIONS = [
    INITIAL_REVISION,
    ARCHIVE_REVISION,
    DECK_IDENTITY_REVISION,
    SYNC_REVISION,
    PROXY_REVISION,
    EXTENSION_REVISION,
    LOT4B_REVISION,
    ACCOUNTS_REVISION,
    OWNER_REVISION,
    PRACTICE_REVISION,
    IDS_REVISION,
    REQUIREMENT_REVISION,
    VERSIONS_REVISION,
    VDB_LINK_REVISION,
    SESSION_DEVICE_REVISION,
    SHARES_REVISION,
    REPORTS_REVISION,
    MY_NOTES_REVISION,
    DISPLAY_NAME_REVISION,
    INVENTORIES_REVISION,
    REPRINT_REVISION,
    LOANS_REVISION,
    TUTORIALS_REVISION,
    LOCALE_REVISION,
    SCAN_REVISION,
    CATALOG_VERSION_REVISION,
    SCAN_TARGETS_REVISION,
]

# Legacy account created by `ACCOUNTS_REVISION` (Lot 6, D6): owner of every row inserted
# "at the head" by the tests below.
LEGACY = 1

EXPECTED_TABLES = {
    "alembic_version",
    "auth_session",
    "bundle",
    "card",
    "card_copy",
    "card_discipline_link",
    "card_printing",
    "card_printing_occurrence",
    "card_set",
    "card_translation",
    "card_type",
    "card_type_link",
    "catalog_version",
    "clan",
    "deck",
    "deck_card",
    "deck_share",
    "deck_share_card",
    "deck_version",
    "deck_version_card",
    "deleted_deck_card",
    "discipline",
    "game",
    "inventory",
    "language",
    "loan",
    "loan_draft",
    "loan_line",
    "loan_return",
    "participation",
    "player",
    "scan",
    "sect",
    "study_photo",
    "sync_operation",
    "tournament",
    "tournament_deck_version",
    "tournament_report",
    "tournament_report_version",
    "tutorial_progress",
    "user_account",
    "venue",
}

# The two Lot 13 tables (R16): absent from any database migrated to R15 or before.
LOT13_TABLES = {"deck_share", "deck_share_card"}
# The two tables of the tournament report lot (R17): absent from any database migrated
# to R16 or before.
REPORT_TABLES = {"tournament_report", "tournament_report_version"}
# The Lot 14 table (R20): absent from any database migrated to R19 or before. The three
# Lot 14b tables (R22): absent from any database migrated to R21 or before.
LOT14B_TABLES = {"loan", "loan_line", "loan_return"}
# The two Lot 22 tables (R25).
LOT22_TABLES = {"scan", "study_photo"}
TABLES_AT_R26 = EXPECTED_TABLES - {"loan_draft"}  # Lot 23 (R27)
TABLES_AT_R25 = TABLES_AT_R26 - {"catalog_version"}
TABLES_AT_R24 = TABLES_AT_R25 - LOT22_TABLES
TABLES_AT_R22 = TABLES_AT_R24 - {"tutorial_progress"}
TABLES_AT_R21 = TABLES_AT_R22 - LOT14B_TABLES
LOT14_TABLES = {"inventory"}
TABLES_AT_R19 = TABLES_AT_R21 - LOT14_TABLES
TABLES_AT_R16 = TABLES_AT_R19 - REPORT_TABLES
TABLES_BEFORE_LOT13 = TABLES_AT_R16 - LOT13_TABLES

SEEDED_LANGUAGES = [
    ("EN", "Anglais", 10),
    ("FR", "Français", 20),
    ("ES", "Espagnol", 30),
    ("XX", "Autre", 99),
]


def url_for(path: Path) -> str:
    return f"sqlite+pysqlite:///{path.as_posix()}"


def alembic(
    db_path: Path, *args: str, check: bool = True
) -> subprocess.CompletedProcess:
    """Runs `alembic <args>` on `db_path`, from `backend/`."""
    env = {
        **os.environ,
        "DATABASE_URL": url_for(db_path),
        "PYTHONIOENCODING": "utf-8",
    }
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if check:
        assert result.returncode == 0, (
            f"alembic {' '.join(args)} a échoué ({result.returncode})\n"
            f"stdout: {result.stdout}\nstderr: {result.stderr}"
        )
    return result


def table_names(db_path: Path) -> set[str]:
    engine = create_engine(url_for(db_path))
    try:
        return set(inspect(engine).get_table_names())
    finally:
        engine.dispose()


def scalar(db_path: Path, sql: str):
    engine = create_engine(url_for(db_path))
    try:
        with engine.connect() as connection:
            return connection.execute(text(sql)).scalar()
    finally:
        engine.dispose()


def rows(db_path: Path, sql: str) -> list[tuple]:
    engine = create_engine(url_for(db_path))
    try:
        with engine.connect() as connection:
            return [tuple(row) for row in connection.execute(text(sql))]
    finally:
        engine.dispose()


def snapshot(engine) -> dict:
    """Comparable description of a schema: everything the inspector exposes."""
    inspector = inspect(engine)
    result = {}
    for table in sorted(inspector.get_table_names()):
        if table == "alembic_version":
            continue
        result[table] = {
            # Sorted by name: `ALTER TABLE ... ADD COLUMN` (the `deck` revision) appends
            # at the end of the table, while `create_all` follows the model's order. The
            # order of columns has no business meaning.
            "columns": sorted(
                (
                    column["name"],
                    str(column["type"]),
                    column["nullable"],
                    str(column["default"]),
                )
                for column in inspector.get_columns(table)
            ),
            "pk": inspector.get_pk_constraint(table),
            "fks": sorted(
                (
                    fk["name"],
                    tuple(fk["constrained_columns"]),
                    fk["referred_table"],
                    tuple(fk["referred_columns"]),
                    str(fk.get("options")),
                )
                for fk in inspector.get_foreign_keys(table)
            ),
            "uniques": sorted(
                (uq["name"], tuple(uq["column_names"]))
                for uq in inspector.get_unique_constraints(table)
            ),
            "indexes": sorted(
                (ix["name"], tuple(ix["column_names"]), bool(ix["unique"]))
                for ix in inspector.get_indexes(table)
            ),
            "checks": sorted(
                (check["name"], " ".join(check["sqltext"].split()))
                for check in inspector.get_check_constraints(table)
            ),
        }
    return result


def snapshot_of(db_path: Path) -> dict:
    engine = create_engine(url_for(db_path))
    try:
        return snapshot(engine)
    finally:
        engine.dispose()


@pytest.fixture(scope="module")
def migrated_template(tmp_path_factory) -> Path:
    """Database migrated once for the module, to be copied for the read tests."""
    path = tmp_path_factory.mktemp("migrated") / "template.db"
    alembic(path, "upgrade", "head")
    return path


@pytest.fixture
def migrated(tmp_path, migrated_template) -> Path:
    path = tmp_path / "migrated.db"
    shutil.copyfile(migrated_template, path)
    return path


@pytest.fixture
def empty_db(tmp_path) -> Path:
    return tmp_path / "fresh.db"


# --------------------------------------------------------------------------
# Historique
# --------------------------------------------------------------------------


def test_history_has_a_single_head_and_a_single_root():
    """Twenty-two revisions in a row, without branch: one root, one head."""
    script = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))
    assert script.get_heads() == [HEAD_REVISION]
    assert script.get_bases() == [INITIAL_REVISION]
    assert [rev.revision for rev in script.walk_revisions()] == REVISIONS[::-1]


# --------------------------------------------------------------------------
# upgrade head
# --------------------------------------------------------------------------


def test_upgrade_head_creates_the_forty_one_tables(empty_db):
    assert not empty_db.exists()
    alembic(empty_db, "upgrade", "head")
    assert table_names(empty_db) == EXPECTED_TABLES
    assert len(table_names(empty_db) - {"alembic_version"}) == 41


def test_upgrade_head_stamps_the_revision(migrated):
    assert scalar(migrated, "SELECT version_num FROM alembic_version") == HEAD_REVISION
    current = alembic(migrated, "current")
    assert HEAD_REVISION in current.stdout + current.stderr


def test_upgrade_head_seeds_the_four_languages(migrated):
    assert (
        rows(
            migrated, "SELECT code, label, sort_order FROM language ORDER BY sort_order"
        )
        == SEEDED_LANGUAGES
    )


def test_upgrade_head_seeds_nothing_else(migrated):
    """The four languages, the legacy account (Lot 6, D6), its "Moi" (Lot 7, A1) and its
    "Non rangé" (Lot 14, A1), nothing else.
    """
    assert scalar(migrated, "SELECT COUNT(*) FROM user_account") == 1
    assert scalar(migrated, "SELECT COUNT(*) FROM player") == 1
    assert rows(migrated, "SELECT user_id, name, kind FROM inventory") == [
        (LEGACY, "Non rangé", "unsorted")
    ]
    seeded = {"alembic_version", "language", "user_account", "player", "inventory"}
    for table in EXPECTED_TABLES - seeded:
        assert scalar(migrated, f"SELECT COUNT(*) FROM {table}") == 0, table


def test_upgrade_head_twice_is_a_no_op(migrated):
    before = snapshot_of(migrated)
    alembic(migrated, "upgrade", "head")
    assert snapshot_of(migrated) == before
    assert scalar(migrated, "SELECT COUNT(*) FROM language") == 4
    assert scalar(migrated, "SELECT COUNT(*) FROM alembic_version") == 1


def test_seeded_language_is_usable_by_a_collection_entry(migrated):
    """The starting languages satisfy the FK of `card_copy` without further insertion.

    The entry also needs a real printing (Lot 4, D2): a card and a set, linked by
    `card_printing`.
    """
    engine = create_app_engine(url_for(migrated))
    try:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO card"
                    " (id, vekn_id, name, category, advanced, burn_option, trifle)"
                    " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)"
                )
            )
            connection.execute(
                text("INSERT INTO card_set (id, abbrev) VALUES (1, 'FN')")
            )
            connection.execute(
                text(
                    "INSERT INTO card_printing (id, card_id, card_set_id)"
                    " VALUES (1, 1, 1)"
                )
            )
            for code in ("EN", "FR", "ES", "XX"):
                connection.execute(
                    text(
                        "INSERT INTO card_copy (user_id, inventory_id, card_id,"
                        " language_code, card_set_id, quantity_owned)"
                        " VALUES (1, 1, 1, :code, 1, 1)"
                    ),
                    {"code": code},
                )
    finally:
        engine.dispose()


# --------------------------------------------------------------------------
# No drift between the models and the migration
# --------------------------------------------------------------------------


def test_alembic_check_reports_no_drift(migrated):
    result = alembic(migrated, "check", check=False)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "No new upgrade operations detected" in result.stdout + result.stderr


def test_alembic_check_is_not_vacuous(migrated):
    """Negative control: a column outside the model must be detected."""
    engine = create_engine(url_for(migrated))
    try:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE deck ADD COLUMN drift TEXT"))
    finally:
        engine.dispose()
    result = alembic(migrated, "check", check=False)
    assert result.returncode != 0
    assert "drift" in result.stdout + result.stderr


def test_migrated_schema_equals_the_models_schema(migrated, tmp_path):
    """Structural comparison with `create_all`, CHECKs and partial index included."""
    models_path = tmp_path / "models.db"
    engine = create_engine(url_for(models_path))
    try:
        Base.metadata.create_all(engine)
        from_models = snapshot(engine)
    finally:
        engine.dispose()

    from_migration = snapshot_of(migrated)

    # R24 adds `card_language` by `ADD COLUMN`, so its foreign key is written on the
    # column, and SQLAlchemy does not read back the name of such a constraint on
    # SQLite. The name is checked in the DDL instead; the rest is compared as usual.
    name = "fk_user_account_card_language_language"
    ddl = scalar(migrated, "SELECT sql FROM sqlite_master WHERE name = 'user_account'")
    assert f"CONSTRAINT {name} REFERENCES language (code)" in ddl
    accounts = from_migration["user_account"]
    assert [fk[0] for fk in accounts["fks"]] == [None]
    accounts["fks"] = [(name, *fk[1:]) for fk in accounts["fks"]]

    assert len(from_models) == 41
    assert set(from_migration) == set(from_models)
    for table in from_models:
        assert from_migration[table] == from_models[table], table


def test_migration_creates_the_named_enum_check_constraints(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        names = {
            check["name"]
            for table in inspector.get_table_names()
            for check in inspector.get_check_constraints(table)
        }
    finally:
        engine.dispose()
    assert {
        "ck_bundle_size_positive",
        "ck_card_card_category",
        "ck_card_cost_type",
        "ck_card_printing_occurrence_copies_positive",
        "ck_card_printing_occurrence_multiplier_positive",
        "ck_card_printing_occurrence_print_occurrence",
        "ck_card_discipline_requirement",
        "ck_deck_deck_status",
        "ck_tournament_deck_policy",
        "ck_tournament_tournament_format",
        "ck_tournament_event_tier",
        "ck_tournament_final_deck_rule",
        "ck_tournament_player_count_minimum",
        "ck_tournament_final_deck_rule_only_multi",
        "ck_tournament_multi_only_standard_tier",
        "ck_game_round_type",
        "ck_game_casual_iff_no_tournament",
        "ck_game_round_number_iff_preliminary",
        "ck_card_copy_quantity_owned_positive",
        "ck_deck_card_quantity_positive",
        "ck_deck_card_proxy_quantity_within_quantity",
        "ck_deck_discriminator_format",
        "ck_deleted_deck_card_quantity_positive",
        "ck_deleted_deck_card_proxy_quantity_within_quantity",
        "ck_game_player_count_minimum",
        "ck_participation_victory_points_positive",
        "ck_participation_seat_positive",
        "ck_sync_operation_sync_operation_type",
        "ck_sync_operation_sync_operation_status",
        "ck_sync_operation_sync_error_code",
        "ck_sync_operation_sync_resource_kind",
        "ck_sync_operation_error_code_iff_rejected",
        "ck_sync_operation_resource_kind_when_applied",
        "ck_inventory_inventory_kind",
        "ck_inventory_inventory_icon",
        "ck_inventory_inventory_color",
        "ck_inventory_icon_iff_not_unsorted",
        "ck_inventory_color_iff_not_unsorted",
        "ck_deck_inventory_iff_not_deleted",
    } <= names


def test_migration_creates_the_partial_unique_index_on_is_me(migrated):
    sql = scalar(
        migrated, "SELECT sql FROM sqlite_master WHERE name = 'ux_player_is_me'"
    )
    assert sql is not None
    assert "UNIQUE" in sql.upper()
    assert "WHERE is_me = 1" in sql


def test_migration_adds_no_check_on_language(migrated):
    """`docs/lots/00-02-socle/decisions.md` (decision 2): the list of languages stays
    open, including after migration.
    """
    engine = create_engine(url_for(migrated))
    try:
        assert inspect(engine).get_check_constraints("language") == []
    finally:
        engine.dispose()


# --------------------------------------------------------------------------
# The migrated database does apply its constraints
# --------------------------------------------------------------------------


def test_migrated_database_enforces_composite_foreign_key_and_partial_index(migrated):
    engine = create_app_engine(url_for(migrated))
    try:
        with engine.connect() as connection:
            connection.execute(
                text(
                    "INSERT INTO card"
                    " (id, vekn_id, name, category, advanced, burn_option, trifle)"
                    " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)"
                )
            )
            connection.execute(
                text(
                    "INSERT INTO deck (id, user_id, name, discriminator, status,"
                    " inventory_id) VALUES (1, 1, 'D', '0001', 'draft', 1)"
                )
            )
            connection.commit()

            # No printing for this card -> refused in a deck. Since Lot 4b (track A1),
            # `deck_card` no longer targets `card_copy`: the FK that blocks here is the
            # one to `card_printing`, on (card_id, card_set_id): no row of
            # `card_set`/`card_printing` was inserted for set 1, so the printing does
            # not exist.
            with pytest.raises(Exception) as no_printing:
                connection.execute(
                    text(
                        "INSERT INTO deck_card (deck_id, user_id, card_id,"
                        " language_code, card_set_id, quantity, proxy_quantity)"
                        " VALUES (1, 1, 1, 'EN', 1, 1, 0)"
                    )
                )
            assert "FOREIGN KEY" in str(no_printing.value)
            connection.rollback()

            # Two "Moi" in the same account -> refused. That of the legacy account
            # exists since R10 (Lot 7, A1).
            with pytest.raises(Exception) as two_me:
                connection.execute(
                    text("INSERT INTO player (user_id, name, is_me) VALUES (1, 'B', 1)")
                )
            assert "UNIQUE" in str(two_me.value)
            connection.rollback()

            # Enum value out of the list -> refused by the CHECK.
            with pytest.raises(Exception) as bad_enum:
                connection.execute(
                    text(
                        "INSERT INTO deck (user_id, name, discriminator, status,"
                        " inventory_id) VALUES (1, 'E', '0001', 'bogus', 1)"
                    )
                )
            assert "ck_deck_deck_status" in str(bad_enum.value)
            connection.rollback()

            # Discriminator out of format -> refused too.
            with pytest.raises(Exception) as bad_discriminator:
                connection.execute(
                    text(
                        "INSERT INTO deck (user_id, name, discriminator, status,"
                        " inventory_id) VALUES (1, 'F', '42', 'draft', 1)"
                    )
                )
            assert "ck_deck_discriminator_format" in str(bad_discriminator.value)
    finally:
        engine.dispose()


# --------------------------------------------------------------------------
# downgrade base
# --------------------------------------------------------------------------


def test_downgrade_base_leaves_only_alembic_version(migrated):
    alembic(migrated, "downgrade", "base")
    assert table_names(migrated) == {"alembic_version"}
    assert scalar(migrated, "SELECT COUNT(*) FROM alembic_version") == 0


def test_downgrade_base_leaves_no_index_or_view_behind(migrated):
    alembic(migrated, "downgrade", "base")
    leftovers = rows(
        migrated,
        "SELECT type, name FROM sqlite_master"
        " WHERE name NOT LIKE 'sqlite_%' AND name != 'alembic_version'",
    )
    assert leftovers == []


def test_downgrade_base_drops_data_too(migrated):
    """Going back to `base` is going back to an empty database (documented choice)."""
    engine = create_engine(url_for(migrated))
    try:
        with engine.begin() as connection:
            connection.execute(
                text("INSERT INTO venue (user_id, name) VALUES (1, 'Club')")
            )
    finally:
        engine.dispose()
    alembic(migrated, "downgrade", "base")
    assert "venue" not in table_names(migrated)


def test_downgrade_base_twice_is_a_no_op(migrated):
    alembic(migrated, "downgrade", "base")
    alembic(migrated, "downgrade", "base")
    assert table_names(migrated) == {"alembic_version"}


def test_downgrade_on_a_fresh_database_is_a_no_op(empty_db):
    alembic(empty_db, "downgrade", "base")
    assert "card" not in table_names(empty_db)


# --------------------------------------------------------------------------
# Round trip
# --------------------------------------------------------------------------


def test_upgrade_downgrade_upgrade_round_trip_is_identical(empty_db):
    alembic(empty_db, "upgrade", "head")
    first_schema = snapshot_of(empty_db)
    first_seed = rows(
        empty_db, "SELECT code, label, sort_order FROM language ORDER BY code"
    )
    first_sql = rows(
        empty_db,
        "SELECT type, name, sql FROM sqlite_master"
        " WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
    )

    alembic(empty_db, "downgrade", "base")
    assert table_names(empty_db) == {"alembic_version"}

    alembic(empty_db, "upgrade", "head")
    assert table_names(empty_db) == EXPECTED_TABLES
    assert snapshot_of(empty_db) == first_schema
    assert (
        rows(empty_db, "SELECT code, label, sort_order FROM language ORDER BY code")
        == first_seed
    )
    assert (
        rows(
            empty_db,
            "SELECT type, name, sql FROM sqlite_master"
            " WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
        )
        == first_sql
    )
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == HEAD_REVISION


def test_alembic_check_still_passes_after_a_round_trip(migrated):
    alembic(migrated, "downgrade", "base")
    alembic(migrated, "upgrade", "head")
    assert alembic(migrated, "check", check=False).returncode == 0


# --------------------------------------------------------------------------
# Environnement
# --------------------------------------------------------------------------


def test_offline_sql_generation_works_and_touches_no_database(empty_db):
    """`upgrade <initial> --sql` produces the DDL and the 4 INSERTs without connecting.

    Limited to the initial revision, and this is structural: those of Lot 2 modify
    existing tables, so go through `batch_alter_table`, which needs a live database
    to reflect the table before recreating it. The discriminator revision goes
    further still, with a data backfill written in Python (numbering by name) that no
    static SQL can render. Offline mode is only used to reread DDL anyway, not to
    migrate.

    The synchronisation journal revision (`SYNC_REVISION`), for its part, only
    creates a new table: it does render offline, taken alone (see
    `test_the_sync_revision_renders_offline`). The two Lot 4 revisions (proxy at deck
    level, then set in the identity of the stock) cannot either, but for another
    reason than batch mode: their D3 guard reads the database (`SELECT COUNT(*)`)
    before changing anything (see `test_the_proxy_revision_does_not_render_offline`
    and `test_the_extension_revision_does_not_render_offline`).
    """
    result = alembic(empty_db, "upgrade", INITIAL_REVISION, "--sql")
    assert "CREATE TABLE card_copy" in result.stdout
    assert "CREATE TABLE deck_card" in result.stdout
    assert result.stdout.count("INSERT INTO language") == 4
    assert not empty_db.exists()


@pytest.mark.xfail(
    strict=True,
    reason=(
        "LIMITE CONNUE (et non bug) : `upgrade head --sql` échoue, le mode batch "
        "de SQLite exige une base vivante pour réfléchir les tables modifiées. "
        "Documenté dans le test hors-ligne ci-dessus. Réexaminé au Lot 6 : les "
        "deux révisions du Lot 6 se rendent hors ligne, prises isolément "
        "(test_the_accounts_revision_renders_offline, test_the_owner_revision_"
        "renders_offline) ; l'échec vient toujours des révisions du Lot 2 et des "
        "gardes D3 du Lot 4, donc la limite reste."
    ),
)
def test_offline_sql_generation_works_up_to_head(empty_db):
    result = alembic(empty_db, "upgrade", "head", "--sql")
    assert "uq_deck_name_discriminator" in result.stdout
    assert not empty_db.exists()


def test_migrations_read_database_url_from_the_environment(empty_db):
    """The file targeted is that of `DATABASE_URL`, not a hard-coded path."""
    alembic(empty_db, "upgrade", "head")
    assert empty_db.exists()


def test_migrations_never_touch_the_default_database(empty_db):
    default_path = Path(DEFAULT_DATABASE_URL.removeprefix("sqlite+pysqlite:///"))
    existed = default_path.exists()
    mtime = default_path.stat().st_mtime_ns if existed else None

    alembic(empty_db, "upgrade", "head")
    alembic(empty_db, "downgrade", "base")

    assert default_path.exists() == existed
    if existed:
        assert default_path.stat().st_mtime_ns == mtime


# --------------------------------------------------------------------------
# Deck life cycle revisions: common tooling
# --------------------------------------------------------------------------


def execute(db_path: Path, sql: str) -> None:
    """Executes a raw SQL write (foreign keys not enforced)."""
    engine = create_engine(url_for(db_path))
    try:
        with engine.begin() as connection:
            connection.execute(text(sql))
    finally:
        engine.dispose()


def deck_columns(db_path: Path) -> set[str]:
    engine = create_engine(url_for(db_path))
    try:
        return {column["name"] for column in inspect(engine).get_columns("deck")}
    finally:
        engine.dispose()


def foreign_key_violations(db_path: Path) -> list[tuple]:
    return rows(db_path, "PRAGMA foreign_key_check")


def seed_a_card_in_collection(db_path: Path) -> None:
    """A card in the catalogue, owned in two English copies."""
    execute(
        db_path,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option, trifle)"
        " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)",
    )
    execute(
        db_path,
        "INSERT INTO card_copy (card_id, language_code, quantity_owned, proxy_allowed)"
        " VALUES (1, 'EN', 2, 0)",
    )


def seed_a_played_deck(db_path: Path) -> None:
    """Deck no. 2 was used in a game: a `participation` references it."""
    execute(db_path, "INSERT INTO player (id, name, is_me) VALUES (1, 'Moi', 1)")
    execute(
        db_path,
        "INSERT INTO game (id, played_at, player_count, round_type)"
        " VALUES (1, '2026-01-01 10:00:00', 5, 'casual')",
    )
    execute(
        db_path,
        "INSERT INTO participation (game_id, player_id, deck_id) VALUES (1, 1, 2)",
    )


def seed_decks_before_the_archive_revision(db_path: Path) -> None:
    """A composed deck (no. 2), in the schema from before `archived_at`/`deleted_at`."""
    execute(
        db_path,
        "INSERT INTO deck (id, name, status) VALUES (2, 'Grinder', 'active')",
    )
    seed_a_card_in_collection(db_path)
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, card_id, language_code, quantity,"
        " proxy_quantity) VALUES (2, 1, 'EN', 2, 0)",
    )


def seed_decks_before_the_head_revision(db_path: Path) -> None:
    """Four decks of the same name and one `retired`, in the schema without
    discriminator.

    Decks 1 and 3 are deleted, 2 is live and composed, 4 has another name. 5 is
    `retired` with a known modification date: it is the one that must become `active`
    and archived.
    """
    execute(
        db_path,
        "INSERT INTO deck (id, name, status, archived_at, deleted_at, updated_at)"
        " VALUES"
        " (1, 'Grinder', 'draft', NULL, '2026-09-01 10:00:00', '2026-08-01 09:00:00'),"
        " (2, 'Grinder', 'active', NULL, NULL, '2026-08-02 09:00:00'),"
        " (3, 'Grinder', 'draft', NULL, '2026-09-02 10:00:00', '2026-08-03 09:00:00'),"
        " (4, 'Autre', 'draft', NULL, NULL, '2026-08-04 09:00:00'),"
        " (5, 'Rangé', 'retired', NULL, NULL, '2026-08-05 09:00:00')",
    )
    seed_a_card_in_collection(db_path)
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, card_id, language_code, quantity,"
        " proxy_quantity) VALUES (2, 1, 'EN', 2, 0)",
    )


def seed_decks_at_sync_revision(db_path: Path) -> None:
    """The same set of decks, at the schema of `SYNC_REVISION` (with discriminators,
    before the proxy moved to the deck: `card_copy.proxy_allowed` still exists,
    `deck.proxy_allowed` does not yet).
    """
    execute(
        db_path,
        "INSERT INTO deck (id, name, discriminator, status, deleted_at) VALUES"
        " (1, 'Grinder', '0001', 'draft', '2026-09-01 10:00:00'),"
        " (2, 'Grinder', '0002', 'active', NULL),"
        " (3, 'Grinder', '0003', 'draft', '2026-09-02 10:00:00'),"
        " (4, 'Autre', '0001', 'draft', NULL)",
    )
    seed_a_card_in_collection(db_path)
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, card_id, language_code, quantity,"
        " proxy_quantity) VALUES (2, 1, 'EN', 2, 0)",
    )
    execute(
        db_path,
        "INSERT INTO deleted_deck_card (deck_id, card_id, language_code, quantity,"
        " proxy_quantity) VALUES (1, 1, 'EN', 3, 1)",
    )


def seed_decks_at_proxy_revision(db_path: Path) -> None:
    """The same set of decks, at the schema of `PROXY_REVISION` (Lot 4, pass A):
    `card_copy` no longer has `proxy_allowed`, `deck` gained it (`false` by default);
    no `card_set_id` yet in the key of `card_copy`/`deck_card`/`deleted_deck_card`.
    """
    execute(
        db_path,
        "INSERT INTO deck (id, name, discriminator, status, deleted_at) VALUES"
        " (1, 'Grinder', '0001', 'draft', '2026-09-01 10:00:00'),"
        " (2, 'Grinder', '0002', 'active', NULL),"
        " (3, 'Grinder', '0003', 'draft', '2026-09-02 10:00:00'),"
        " (4, 'Autre', '0001', 'draft', NULL)",
    )
    execute(
        db_path,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option, trifle)"
        " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)",
    )
    execute(
        db_path,
        "INSERT INTO card_copy (card_id, language_code, quantity_owned)"
        " VALUES (1, 'EN', 2)",
    )
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, card_id, language_code, quantity,"
        " proxy_quantity) VALUES (2, 1, 'EN', 2, 0)",
    )
    execute(
        db_path,
        "INSERT INTO deleted_deck_card (deck_id, card_id, language_code, quantity,"
        " proxy_quantity) VALUES (1, 1, 'EN', 3, 1)",
    )


def seed_decks_at_head(db_path: Path) -> None:
    """The same set of decks, at the head schema (Lot 4, pass B, then Lot 6: each row to
    the legacy account): `card_copy`/`deck_card`/`deleted_deck_card` carry
    `card_set_id` in their key (D1), and `card_copy` requires a real catalogue
    printing (D2), hence the card, set and printing inserted before the collection.
    """
    execute(
        db_path,
        "INSERT INTO deck (id, user_id, name, discriminator, status, deleted_at,"
        " inventory_id) VALUES"
        " (1, 1, 'Grinder', '0001', 'draft', '2026-09-01 10:00:00', NULL),"
        " (2, 1, 'Grinder', '0002', 'active', NULL, 1),"
        " (3, 1, 'Grinder', '0003', 'draft', '2026-09-02 10:00:00', NULL),"
        " (4, 1, 'Autre', '0001', 'draft', NULL, 1)",
    )
    execute(
        db_path,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option, trifle)"
        " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)",
    )
    execute(db_path, "INSERT INTO card_set (id, abbrev) VALUES (1, 'FN')")
    execute(
        db_path,
        "INSERT INTO card_printing (id, card_id, card_set_id) VALUES (1, 1, 1)",
    )
    execute(
        db_path,
        "INSERT INTO card_copy (user_id, inventory_id, card_id, language_code,"
        " card_set_id, quantity_owned) VALUES (1, 1, 1, 'EN', 1, 2)",
    )
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, user_id, card_id, language_code,"
        " card_set_id, quantity, proxy_quantity) VALUES (2, 1, 1, 'EN', 1, 2, 0)",
    )
    execute(
        db_path,
        "INSERT INTO deleted_deck_card (deck_id, card_id, language_code,"
        " card_set_id, quantity, proxy_quantity) VALUES (1, 1, 'EN', 1, 3, 1)",
    )


# --------------------------------------------------------------------------
# Revision "archiving and soft deletion of decks"
# --------------------------------------------------------------------------


def test_migration_adds_the_two_nullable_lifecycle_columns(migrated):
    assert {"archived_at", "deleted_at"} <= deck_columns(migrated)
    assert rows(migrated, "SELECT archived_at, deleted_at FROM deck") == []


def test_upgrade_from_the_initial_revision_keeps_existing_decks(empty_db):
    alembic(empty_db, "upgrade", INITIAL_REVISION)
    assert "deleted_at" not in deck_columns(empty_db)
    execute(
        empty_db,
        "INSERT INTO deck (id, name, status)"
        " VALUES (1, 'A', 'active'), (2, 'B', 'draft')",
    )

    alembic(empty_db, "upgrade", ARCHIVE_REVISION)

    assert rows(
        empty_db,
        "SELECT id, name, status, archived_at, deleted_at FROM deck ORDER BY id",
    ) == [(1, "A", "active", None, None), (2, "B", "draft", None, None)]


def test_upgrade_to_the_archive_revision_keeps_the_deck_composition(empty_db):
    """What batch mode broke: recreating `deck` emptied `deck_card`."""
    alembic(empty_db, "upgrade", INITIAL_REVISION)
    seed_decks_before_the_archive_revision(empty_db)

    alembic(empty_db, "upgrade", ARCHIVE_REVISION)

    assert rows(empty_db, "SELECT deck_id, card_id, quantity FROM deck_card") == [
        (2, 1, 2)
    ]


def test_upgrade_to_the_archive_revision_succeeds_when_a_deck_has_been_played(empty_db):
    """And what it made fail outright: a deck referenced by a game."""
    alembic(empty_db, "upgrade", INITIAL_REVISION)
    execute(empty_db, "INSERT INTO deck (id, name, status) VALUES (2, 'G', 'draft')")
    seed_a_played_deck(empty_db)

    alembic(empty_db, "upgrade", ARCHIVE_REVISION)

    assert rows(empty_db, "SELECT deck_id FROM participation") == [(2,)]
    assert foreign_key_violations(empty_db) == []


def test_downgrade_to_the_initial_revision_suffixes_deleted_decks(empty_db):
    """The archiving revision makes the name reusable; going back takes it back."""
    alembic(empty_db, "upgrade", ARCHIVE_REVISION)
    seed_decks_before_the_head_revision(empty_db)

    alembic(empty_db, "downgrade", INITIAL_REVISION)

    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == INITIAL_REVISION
    )
    assert deck_columns(empty_db).isdisjoint({"archived_at", "deleted_at"})
    assert rows(empty_db, "SELECT id, name FROM deck ORDER BY id") == [
        (1, "Grinder [supprimé 1]"),
        (2, "Grinder"),
        (3, "Grinder [supprimé 3]"),
        (4, "Autre"),
        (5, "Rangé"),
    ]
    assert rows(empty_db, "SELECT deck_id, card_id, quantity FROM deck_card") == [
        (2, 1, 2)
    ]


# --------------------------------------------------------------------------
# Revision "deck discriminator, frozen decklist and legality"
# --------------------------------------------------------------------------


def test_head_replaces_the_partial_index_with_a_unique_pair(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        indexes = {ix["name"] for ix in inspector.get_indexes("deck")}
        uniques = {
            tuple(uq["column_names"]): uq["name"]
            for uq in inspector.get_unique_constraints("deck")
        }
    finally:
        engine.dispose()
    assert "uq_deck_name_not_deleted" not in indexes
    # Since Lot 6 (D2): unique per account, plus a target of composite keys.
    assert uniques == {
        ("user_id", "name", "discriminator"): "uq_deck_user_id_name_discriminator",
        ("id", "user_id"): "uq_deck_id_user_id",
    }


def test_head_keeps_the_name_and_discriminator_unique_even_for_deleted_decks(migrated):
    """The display identity of a deleted deck is never reassigned."""
    execute(
        migrated,
        "INSERT INTO deck (user_id, name, discriminator, status, deleted_at)"
        " VALUES (1, 'Grinder', '0001', 'draft', '2026-09-01 10:00:00')",
    )
    with pytest.raises(Exception) as duplicate:
        execute(
            migrated,
            "INSERT INTO deck (user_id, name, discriminator, status, inventory_id)"
            " VALUES (1, 'Grinder', '0001', 'draft', 1)",
        )
    assert "UNIQUE" in str(duplicate.value)


def test_head_allows_the_same_name_with_another_discriminator(migrated):
    for discriminator in ("0001", "0002", "9999"):
        execute(
            migrated,
            "INSERT INTO deck (user_id, name, discriminator, status, inventory_id)"
            f" VALUES (1, 'Grinder', '{discriminator}', 'draft', 1)",
        )
    assert scalar(migrated, "SELECT COUNT(*) FROM deck WHERE name = 'Grinder'") == 3


@pytest.mark.parametrize("value", ["42", "00042", "abcd", "0000", "12 4", "", "004a"])
def test_head_refuses_a_discriminator_that_is_not_four_digits(migrated, value):
    with pytest.raises(Exception) as bad:
        execute(
            migrated,
            "INSERT INTO deck (user_id, name, discriminator, status, inventory_id)"
            f" VALUES (1, 'D', '{value}', 'draft', 1)",
        )
    assert "ck_deck_discriminator_format" in str(bad.value)


def test_head_drops_the_retired_status_from_the_check(migrated):
    with pytest.raises(Exception) as retired:
        execute(
            migrated,
            "INSERT INTO deck (user_id, name, discriminator, status, inventory_id)"
            " VALUES (1, 'D', '0001', 'retired', 1)",
        )
    assert "ck_deck_deck_status" in str(retired.value)


def test_head_adds_legal_from_and_the_identifying_index(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        columns = {c["name"]: c for c in inspector.get_columns("card")}
        indexes = {ix["name"]: ix for ix in inspector.get_indexes("card")}
    finally:
        engine.dispose()
    assert columns["legal_from"]["nullable"] is True
    index = indexes["ix_card_name_group_code_advanced"]
    assert index["column_names"] == ["name", "group_code", "advanced"]
    assert not index["unique"], "un doublon krcg ne doit pas casser l'import"


def test_head_creates_the_frozen_decklist_without_a_link_to_the_collection(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        keys = inspector.get_foreign_keys("deleted_deck_card")
        primary = inspector.get_pk_constraint("deleted_deck_card")
    finally:
        engine.dispose()
    referred = {fk["referred_table"] for fk in keys}
    # Since Lot 4 pass B: `card_set_id` enters the key, with an FK to `card_set` (not
    # `card_printing` nor `card_copy`): a frozen decklist reserves nothing (D1).
    assert referred == {"deck", "card", "language", "card_set"}
    assert "card_copy" not in referred
    assert primary["constrained_columns"] == [
        "deck_id",
        "card_id",
        "language_code",
        "card_set_id",
    ]


def test_a_frozen_decklist_does_not_hold_a_collection_entry(migrated):
    """The whole point of the table: the stock becomes deletable again."""
    seed_decks_at_head(migrated)

    engine = create_app_engine(url_for(migrated))
    try:
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM deck_card"))
            connection.execute(text("DELETE FROM card_copy"))
    finally:
        engine.dispose()

    assert scalar(migrated, "SELECT COUNT(*) FROM deleted_deck_card") == 1


def test_upgrade_numbers_existing_decks_by_name_in_id_order(empty_db):
    alembic(empty_db, "upgrade", ARCHIVE_REVISION)
    seed_decks_before_the_head_revision(empty_db)

    # Stops at SYNC_REVISION, not at "head": beyond, the D3 guard of the proxy revision
    # (6c9a178b7a1d) requires card_copy/deck_card empty, which this data set is not (see
    # test_upgrading_past_the_proxy_revision_refuses_a_populated_collection).
    alembic(empty_db, "upgrade", SYNC_REVISION)

    assert rows(empty_db, "SELECT id, name, discriminator FROM deck ORDER BY id") == [
        (1, "Grinder", "0001"),
        (2, "Grinder", "0002"),
        (3, "Grinder", "0003"),
        (4, "Autre", "0001"),
        (5, "Rangé", "0001"),
    ]


def test_upgrade_turns_retired_decks_into_archived_active_decks(empty_db):
    alembic(empty_db, "upgrade", ARCHIVE_REVISION)
    seed_decks_before_the_head_revision(empty_db)

    # Same: stops at SYNC_REVISION (see the comment of the previous test).
    alembic(empty_db, "upgrade", SYNC_REVISION)

    assert rows(
        empty_db, "SELECT status, archived_at FROM deck WHERE id = 5"
    ) == [("active", "2026-08-05 09:00:00")]
    # The others are not archived in passing.
    assert scalar(empty_db, "SELECT COUNT(*) FROM deck WHERE archived_at IS NULL") == 4


def test_upgrade_keeps_an_already_archived_date_on_a_retired_deck(empty_db):
    """A deck both `retired` and archived keeps its archiving date."""
    alembic(empty_db, "upgrade", ARCHIVE_REVISION)
    execute(
        empty_db,
        "INSERT INTO deck (id, name, status, archived_at, updated_at)"
        " VALUES (1, 'D', 'retired', '2026-01-01 08:00:00', '2026-08-05 09:00:00')",
    )

    alembic(empty_db, "upgrade", "head")

    assert rows(empty_db, "SELECT status, archived_at FROM deck") == [
        ("active", "2026-01-01 08:00:00")
    ]


def test_upgrade_keeps_the_deck_composition_and_the_played_deck(empty_db):
    alembic(empty_db, "upgrade", ARCHIVE_REVISION)
    seed_decks_before_the_head_revision(empty_db)
    seed_a_played_deck(empty_db)

    # Same: stops at SYNC_REVISION (see the comment above).
    alembic(empty_db, "upgrade", SYNC_REVISION)

    assert rows(empty_db, "SELECT deck_id, card_id, quantity FROM deck_card") == [
        (2, 1, 2)
    ]
    assert rows(empty_db, "SELECT deck_id FROM participation") == [(2,)]
    assert foreign_key_violations(empty_db) == []


def test_upgrade_keeps_the_catalogue_tables(empty_db):
    """The catalogue does not go through batch mode: nothing must move there."""
    alembic(empty_db, "upgrade", ARCHIVE_REVISION)
    execute(
        empty_db,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option, trifle)"
        " VALUES (1, 1, 'Theo Bell', 'crypt', 0, 0, 0)",
    )
    execute(empty_db, "INSERT INTO card_set (id, abbrev) VALUES (1, 'FN')")
    execute(
        empty_db,
        "INSERT INTO card_printing (id, card_id, card_set_id) VALUES (1, 1, 1)",
    )
    execute(
        empty_db,
        "INSERT INTO card_printing_occurrence (id, card_printing_id, occurrence_type)"
        " VALUES (1, 1, 'single')",
    )
    execute(empty_db, "INSERT INTO card_type (id, name) VALUES (1, 'Action')")
    execute(
        empty_db, "INSERT INTO card_type_link (card_id, card_type_id) VALUES (1, 1)"
    )
    execute(empty_db, "INSERT INTO discipline (id, name) VALUES (1, 'Dominate')")
    execute(
        empty_db,
        "INSERT INTO card_discipline_link (card_id, discipline_id, superior)"
        " VALUES (1, 1, 1)",
    )
    execute(
        empty_db,
        "INSERT INTO card_translation (card_id, language_code, name)"
        " VALUES (1, 'FR', 'Theo Bell')",
    )

    alembic(empty_db, "upgrade", "head")

    for table in (
        "card",
        "card_translation",
        "card_type_link",
        "card_discipline_link",
        "card_printing",
        "card_printing_occurrence",
    ):
        assert scalar(empty_db, f"SELECT COUNT(*) FROM {table}") == 1, table
    assert rows(empty_db, "SELECT name, legal_from FROM card") == [("Theo Bell", None)]
    assert foreign_key_violations(empty_db) == []


def test_downgrade_keeps_the_deck_composition(empty_db):
    # Stops at SYNC_REVISION before seeding: the proxy revision (6c9a178b7a1d, D3) would
    # refuse to go back down with card_copy/deck_card populated. The behaviour tested
    # here (merge on downgrade) plays out at the discriminator revision, well upstream.
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)

    alembic(empty_db, "downgrade", ARCHIVE_REVISION)

    assert rows(empty_db, "SELECT deck_id, card_id, quantity FROM deck_card") == [
        (2, 1, 2)
    ]
    assert foreign_key_violations(empty_db) == []


def test_downgrade_renames_only_the_decks_that_share_a_name(empty_db):
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)

    alembic(empty_db, "downgrade", ARCHIVE_REVISION)

    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == (
        ARCHIVE_REVISION
    )
    assert "discriminator" not in deck_columns(empty_db)
    assert rows(empty_db, "SELECT id, name FROM deck ORDER BY id") == [
        (1, "Grinder#0001"),
        (2, "Grinder#0002"),
        (3, "Grinder#0003"),
        (4, "Autre"),
    ]


def test_downgrade_truncates_the_merged_name_to_the_column_length(empty_db):
    """The discriminator survives the truncation: it is what tells them apart."""
    alembic(empty_db, "upgrade", "head")
    long_name = "N" * 120
    execute(
        empty_db,
        "INSERT INTO deck (id, user_id, name, discriminator, status, inventory_id)"
        f" VALUES (1, 1, '{long_name}', '0001', 'draft', 1),"
        f" (2, 1, '{long_name}', '0002', 'draft', 1)",
    )

    alembic(empty_db, "downgrade", ARCHIVE_REVISION)

    names = [name for (name,) in rows(empty_db, "SELECT name FROM deck ORDER BY id")]
    assert [len(name) for name in names] == [120, 120]
    assert names == ["N" * 115 + "#0001", "N" * 115 + "#0002"]


def test_downgrade_drops_the_frozen_decklists(empty_db):
    """Accepted loss: a deleted deck becomes a deck without composition again."""
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)
    assert scalar(empty_db, "SELECT COUNT(*) FROM deleted_deck_card") == 1

    alembic(empty_db, "downgrade", ARCHIVE_REVISION)

    assert "deleted_deck_card" not in table_names(empty_db)
    assert scalar(empty_db, "SELECT COUNT(*) FROM deck WHERE id = 1") == 1


def test_downgrade_to_the_archive_revision_gives_the_archive_schema(empty_db, tmp_path):
    alembic(empty_db, "upgrade", "head")
    alembic(empty_db, "downgrade", ARCHIVE_REVISION)

    reference = tmp_path / "archive.db"
    alembic(reference, "upgrade", ARCHIVE_REVISION)

    assert snapshot_of(empty_db) == snapshot_of(reference)


def test_downgrade_to_base_from_head_leaves_nothing(empty_db):
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)

    alembic(empty_db, "downgrade", "base")

    assert table_names(empty_db) == {"alembic_version"}


def test_upgrade_again_after_the_downgrade_keeps_discriminators(empty_db):
    """Round trip down to `SYNC_REVISION`: the homonymous names merge on the way down,
    then redistribute on the way up, without losing the deck's composition.

    Stops at `SYNC_REVISION`, not at "head": beyond, the D3 guard of the proxy
    revision (6c9a178b7a1d) requires card_copy/deck_card empty, which they no longer
    are after this back and forth (see the next test, which checks precisely that
    stop).
    """
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)
    alembic(empty_db, "downgrade", ARCHIVE_REVISION)

    alembic(empty_db, "upgrade", SYNC_REVISION)

    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == SYNC_REVISION
    # The names merged at downgrade are now distinct: each leaves with the discriminator
    # "0001".
    assert rows(empty_db, "SELECT id, name, discriminator FROM deck ORDER BY id") == [
        (1, "Grinder#0001", "0001"),
        (2, "Grinder#0002", "0001"),
        (3, "Grinder#0003", "0001"),
        (4, "Autre", "0001"),
    ]
    assert rows(empty_db, "SELECT deck_id, quantity FROM deck_card") == [(2, 2)]


def test_upgrading_past_the_proxy_revision_refuses_a_populated_collection(empty_db):
    """The D3 guard (6c9a178b7a1d) stops the migration: neither conversion nor silent
    loss. `card_copy`/`deck_card` not empty -> nothing is migrated.
    """
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    assert "6c9a178b7a1d" in result.stdout + result.stderr
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == SYNC_REVISION




# --------------------------------------------------------------------------
# Revision "idempotency journal of the offline queue" (Lot 3)
# --------------------------------------------------------------------------


def insert_sync_row(db_path: Path, **columns) -> None:
    """Inserts a journal row, columns named, without going through the ORM.

    From Lot 6 on, the row belongs to an account: without explicit `user_id`, it goes
    to the legacy account, but only if the column exists, because the same tool also
    serves the earlier revisions.
    """
    if "user_id" not in columns and "user_id" in {
        name for (_, name, *_) in rows(db_path, "PRAGMA table_info(sync_operation)")
    }:
        columns = {"user_id": LEGACY, **columns}
    names = ", ".join(columns)
    placeholders = ", ".join(f":{name}" for name in columns)
    engine = create_engine(url_for(db_path))
    try:
        with engine.begin() as connection:
            connection.execute(
                text(f"INSERT INTO sync_operation ({names}) VALUES ({placeholders})"),
                columns,
            )
    finally:
        engine.dispose()


def applied_row(**overrides) -> dict:
    """Minimal row of an applied operation."""
    return {
        "operation_id": "op-1",
        "batch_id": "batch-1",
        "operation_type": "deck.create",
        "request_hash": "h" * 64,
        "status": "applied",
        "resource_kind": "deck",
        "deck_id": 1,
        "recorded_at": "2026-09-20 18:00:00",
        "processed_at": "2026-09-20 18:00:05",
    } | overrides


def test_the_journal_holds_no_foreign_key(migrated):
    """A journal describes what happened, not what exists (see the model)."""
    engine = create_engine(url_for(migrated))
    try:
        assert inspect(engine).get_foreign_keys("sync_operation") == []
    finally:
        engine.dispose()

    # Direct consequence: we journal a deck that does not exist (or no longer does).
    insert_sync_row(migrated, **applied_row(deck_id=4242))
    assert foreign_key_violations(migrated) == []


def test_the_idempotency_key_is_unique(migrated):
    insert_sync_row(migrated, **applied_row())
    with pytest.raises(Exception) as duplicate:
        insert_sync_row(migrated, **applied_row(batch_id="batch-2", deck_id=2))
    assert "UNIQUE" in str(duplicate.value)


def test_a_client_reference_is_claimed_by_a_single_applied_creation(migrated):
    insert_sync_row(migrated, **applied_row(client_ref="ref-1"))

    with pytest.raises(Exception) as duplicate:
        insert_sync_row(
            migrated, **applied_row(operation_id="op-2", client_ref="ref-1", deck_id=2)
        )
    assert "UNIQUE" in str(duplicate.value)


def test_a_rejected_creation_does_not_lock_its_client_reference(migrated):
    """The whole point of the *partial* index: a refusal is corrected and replayed."""
    insert_sync_row(
        migrated,
        **applied_row(
            operation_id="op-refusee",
            client_ref="ref-1",
            status="rejected",
            error_code="conflict",
            error_message="Aucun discriminant libre.",
            resource_kind=None,
            deck_id=None,
        ),
    )

    insert_sync_row(
        migrated, **applied_row(operation_id="op-reprise", client_ref="ref-1")
    )

    assert rows(
        migrated,
        "SELECT status FROM sync_operation WHERE client_ref = 'ref-1' ORDER BY id",
    ) == [("rejected",), ("applied",)]


def test_a_verdict_carries_its_reason_only_when_it_is_a_refusal(migrated):
    # Applied with an error reason: inconsistent.
    with pytest.raises(Exception) as applied_with_error:
        insert_sync_row(migrated, **applied_row(error_code="conflict"))
    assert "CHECK" in str(applied_with_error.value)

    # Refused without a reason: inconsistent too.
    with pytest.raises(Exception) as rejected_without_error:
        insert_sync_row(
            migrated,
            **applied_row(
                operation_id="op-2", status="rejected", resource_kind=None, deck_id=None
            ),
        )
    assert "CHECK" in str(rejected_without_error.value)


def test_an_applied_operation_names_the_resource_it_touched(migrated):
    with pytest.raises(Exception) as headless:
        insert_sync_row(migrated, **applied_row(resource_kind=None))
    assert "CHECK" in str(headless.value)


@pytest.mark.parametrize(
    ("column", "value"),
    [
        ("operation_type", "match.create"),
        ("status", "pending"),
        ("error_code", "teapot"),
        ("resource_kind", "match"),
    ],
)
def test_the_journal_enumerations_are_closed(migrated, column, value):
    row = applied_row(operation_id=f"op-{column}")
    if column == "error_code":
        row |= {"status": "rejected", "resource_kind": None, "deck_id": None}
    row[column] = value
    with pytest.raises(Exception) as outside:
        insert_sync_row(migrated, **row)
    assert "CHECK" in str(outside.value)


def test_upgrading_an_existing_database_adds_only_the_journal(empty_db, tmp_path):
    """The revision touches no existing table: nothing must move."""
    alembic(empty_db, "upgrade", DECK_IDENTITY_REVISION)
    seed_decks_at_sync_revision(empty_db)
    before = snapshot_of(empty_db)

    # Stops at SYNC_REVISION: beyond, the D3 guard of 6c9a178b7a1d requires
    # card_copy/deck_card empty.
    alembic(empty_db, "upgrade", SYNC_REVISION)

    after = snapshot_of(empty_db)
    assert set(after) - set(before) == {"sync_operation"}
    for table in before:
        assert after[table] == before[table], table
    assert rows(empty_db, "SELECT deck_id, card_id, quantity FROM deck_card") == [
        (2, 1, 2)
    ]
    assert scalar(empty_db, "SELECT COUNT(*) FROM deleted_deck_card") == 1
    assert foreign_key_violations(empty_db) == []


def test_downgrading_the_sync_revision_drops_the_journal_and_nothing_else(
    empty_db, tmp_path
):
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)
    insert_sync_row(empty_db, **applied_row(client_ref="ref-1"))

    alembic(empty_db, "downgrade", DECK_IDENTITY_REVISION)

    reference = tmp_path / "deck-identity.db"
    alembic(reference, "upgrade", DECK_IDENTITY_REVISION)
    assert snapshot_of(empty_db) == snapshot_of(reference)
    assert rows(
        empty_db,
        "SELECT type, name FROM sqlite_master WHERE name LIKE '%sync_operation%'",
    ) == []
    assert rows(empty_db, "SELECT deck_id, card_id, quantity FROM deck_card") == [
        (2, 1, 2)
    ]
    assert foreign_key_violations(empty_db) == []


def test_the_sync_revision_renders_offline(empty_db):
    """Taken alone, it replays in `--sql`: it only creates one table.

    Useful counter-example against the two Lot 2 revisions, which cannot (batch mode,
    backfill in Python). This is no guarantee for the whole history: `upgrade head
    --sql` still fails, see the `xfail` above.
    """
    result = alembic(
        empty_db, "upgrade", f"{DECK_IDENTITY_REVISION}:{SYNC_REVISION}", "--sql"
    )

    assert "CREATE TABLE sync_operation" in result.stdout
    assert "ux_sync_operation_client_ref" in result.stdout
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Revision "proxy allowed at deck level" (Lot 4, pass A)
# --------------------------------------------------------------------------


def test_head_moves_proxy_allowed_from_the_collection_to_the_deck(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        deck_columns_ = {c["name"] for c in inspector.get_columns("deck")}
        copy_columns = {c["name"] for c in inspector.get_columns("card_copy")}
    finally:
        engine.dispose()
    assert "proxy_allowed" in deck_columns_
    assert "proxy_allowed" not in copy_columns


def test_deck_proxy_allowed_defaults_to_false_at_the_database_level(migrated):
    execute(
        migrated,
        "INSERT INTO deck (user_id, name, discriminator, status, inventory_id)"
        " VALUES (1, 'D', '0001', 'draft', 1)",
    )
    assert scalar(migrated, "SELECT proxy_allowed FROM deck WHERE name = 'D'") == 0


def test_upgrading_the_proxy_revision_refuses_a_populated_deleted_decklist(empty_db):
    """The D3 guard bears on the three tables independently: here only
    `deleted_deck_card` stays populated (`card_copy` referenced by `deck_card`
    through an FK, so both are emptied in that order).
    """
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)
    execute(empty_db, "DELETE FROM deck_card")
    execute(empty_db, "DELETE FROM card_copy")

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == SYNC_REVISION


def test_downgrading_the_proxy_revision_refuses_a_populated_collection(empty_db):
    """Symmetrical to the upgrade: the D3 guard also applies to the downgrade.

    Isolated on `PROXY_REVISION` (not `head`, which now goes through the set revision
    and its own D3 guard, tested further down).
    """
    alembic(empty_db, "upgrade", PROXY_REVISION)
    seed_decks_at_proxy_revision(empty_db)

    result = alembic(empty_db, "downgrade", SYNC_REVISION, check=False)

    assert result.returncode != 0
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == PROXY_REVISION


def test_downgrade_from_the_proxy_revision_to_the_sync_revision_gives_the_sync_schema(
    empty_db, tmp_path
):
    alembic(empty_db, "upgrade", PROXY_REVISION)
    alembic(empty_db, "downgrade", SYNC_REVISION)

    reference = tmp_path / "sync.db"
    alembic(reference, "upgrade", SYNC_REVISION)

    assert snapshot_of(empty_db) == snapshot_of(reference)


def test_the_proxy_revision_does_not_render_offline(empty_db):
    """Unlike the sync journal revision, this one does not replay offline, even taken
    alone: the D3 guard reads the database (`SELECT COUNT(*)`), which `--sql` mode
    cannot execute. Known limit of Lot 4, to be told apart from the two Lot 2
    revisions (batch mode): here it is the guard itself, not `batch_alter_table`,
    that prevents it.
    """
    result = alembic(
        empty_db, "upgrade", f"{SYNC_REVISION}:{PROXY_REVISION}", "--sql", check=False
    )
    assert result.returncode != 0


# --------------------------------------------------------------------------
# Revision "set in the identity of the stock" (Lot 4, pass B)
# --------------------------------------------------------------------------


def test_head_adds_the_card_set_id_columns_and_the_placeholder_marker(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        copy_pk = inspector.get_pk_constraint("card_copy")["constrained_columns"]
        deck_card_pk = inspector.get_pk_constraint("deck_card")["constrained_columns"]
        card_set_columns = {c["name"] for c in inspector.get_columns("card_set")}
        sync_columns = {c["name"] for c in inspector.get_columns("sync_operation")}
        copy_fks = inspector.get_foreign_keys("card_copy")
    finally:
        engine.dispose()
    # The account entered at the head of the key at Lot 6.
    assert copy_pk == [
        "user_id",
        "inventory_id",
        "card_id",
        "language_code",
        "card_set_id",
    ]
    assert deck_card_pk == ["deck_id", "card_id", "language_code", "card_set_id"]
    assert "is_placeholder" in card_set_columns
    assert "card_set_id" in sync_columns
    printing_fk = next(
        fk for fk in copy_fks if fk["referred_table"] == "card_printing"
    )
    assert set(printing_fk["constrained_columns"]) == {"card_id", "card_set_id"}


def test_card_set_is_placeholder_defaults_to_false_at_the_database_level(migrated):
    execute(migrated, "INSERT INTO card_set (id, abbrev) VALUES (10, 'ZZ')")
    assert scalar(migrated, "SELECT is_placeholder FROM card_set WHERE id = 10") == 0


def test_migrated_database_enforces_the_composite_foreign_key_to_card_printing(
    migrated,
):
    """`card_copy` refuses a set in which the card was not printed (D2)."""
    engine = create_app_engine(url_for(migrated))
    try:
        with engine.connect() as connection:
            connection.execute(
                text(
                    "INSERT INTO card"
                    " (id, vekn_id, name, category, advanced, burn_option, trifle)"
                    " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)"
                )
            )
            connection.execute(
                text("INSERT INTO card_set (id, abbrev) VALUES (1, 'FN')")
            )
            connection.commit()

            with pytest.raises(Exception) as not_printed:
                connection.execute(
                    text(
                        "INSERT INTO card_copy (user_id, inventory_id, card_id,"
                        " language_code, card_set_id, quantity_owned)"
                        " VALUES (1, 1, 1, 'EN', 1, 1)"
                    )
                )
            assert "FOREIGN KEY" in str(not_printed.value)
            connection.rollback()

            connection.execute(
                text(
                    "INSERT INTO card_printing (id, card_id, card_set_id)"
                    " VALUES (1, 1, 1)"
                )
            )
            connection.execute(
                text(
                    "INSERT INTO card_copy (user_id, inventory_id, card_id,"
                    " language_code, card_set_id, quantity_owned)"
                    " VALUES (1, 1, 1, 'EN', 1, 1)"
                )
            )
            connection.commit()
    finally:
        engine.dispose()


def test_upgrading_past_the_extension_revision_refuses_a_populated_collection(
    empty_db,
):
    """The D3 guard (`b7e41d0c9a52`) stops the migration like that of the proxy.

    It blocks before even reaching `f3a91c47b2de` (Lot 4b): the head stays out of
    reach, as for the proxy revision.
    """
    alembic(empty_db, "upgrade", PROXY_REVISION)
    seed_decks_at_proxy_revision(empty_db)

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    assert EXTENSION_REVISION in result.stdout + result.stderr
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == PROXY_REVISION


def test_downgrading_the_extension_revision_refuses_a_populated_collection(empty_db):
    """Symmetrical to the upgrade: the D3 guard also applies to the downgrade.

    The downgrade stops between the two Lot 4 revisions: that of `f3a91c47b2de` (Lot
    4b) succeeds first (no orphan line in this data set), then that of `b7e41d0c9a52`
    (Lot 4, pass B) fails on its own D3 guard, leaving the database at
    `EXTENSION_REVISION`.
    """
    alembic(empty_db, "upgrade", "head")
    seed_decks_at_head(empty_db)

    result = alembic(empty_db, "downgrade", PROXY_REVISION, check=False)

    assert result.returncode != 0
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == (
        EXTENSION_REVISION
    )


def test_downgrade_from_head_to_the_proxy_revision_gives_the_proxy_schema(
    empty_db, tmp_path
):
    alembic(empty_db, "upgrade", "head")
    alembic(empty_db, "downgrade", PROXY_REVISION)

    reference = tmp_path / "proxy.db"
    alembic(reference, "upgrade", PROXY_REVISION)

    assert snapshot_of(empty_db) == snapshot_of(reference)


def test_the_extension_revision_does_not_render_offline(empty_db):
    """Like the proxy revision: the D3 guard reads the database, `--sql` fails."""
    result = alembic(
        empty_db,
        "upgrade",
        f"{PROXY_REVISION}:{EXTENSION_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0


# --------------------------------------------------------------------------
# Revision "deck line without collection entry" (Lot 4b, track A1)
# --------------------------------------------------------------------------


def seed_a_fully_proxy_line_without_a_collection_entry(db_path: Path) -> None:
    """A card, a printing, a ``proxy_allowed`` deck and a 100 % proxy line (`quantity ==
    proxy_quantity`) that references no `card_copy`: exactly what revision
    `f3a91c47b2de` makes possible. At the head schema: each row belongs to the legacy
    account (Lot 6).
    """
    execute(
        db_path,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option, trifle)"
        " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)",
    )
    execute(db_path, "INSERT INTO card_set (id, abbrev) VALUES (1, 'FN')")
    execute(
        db_path,
        "INSERT INTO card_printing (id, card_id, card_set_id) VALUES (1, 1, 1)",
    )
    execute(
        db_path,
        "INSERT INTO deck (id, user_id, name, discriminator, status, proxy_allowed,"
        " inventory_id) VALUES (1, 1, 'Tout proxy', '0001', 'draft', 1, 1)",
    )
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, user_id, card_id, language_code,"
        " card_set_id, quantity, proxy_quantity) VALUES (1, 1, 1, 'EN', 1, 3, 3)",
    )


def test_head_no_longer_links_deck_card_to_the_collection(migrated):
    """The composite FK to `card_copy` gave way to `card_printing` + `language`."""
    engine = create_engine(url_for(migrated))
    try:
        keys = inspect(engine).get_foreign_keys("deck_card")
    finally:
        engine.dispose()
    referred = {fk["referred_table"] for fk in keys}
    assert referred == {"deck", "card_printing", "language"}
    assert "card_copy" not in referred
    printing_fk = next(fk for fk in keys if fk["referred_table"] == "card_printing")
    assert set(printing_fk["constrained_columns"]) == {"card_id", "card_set_id"}


def test_head_accepts_a_fully_proxied_line_without_any_collection_entry(migrated):
    """The exact case of the incident report: never again a wall for that case."""
    seed_a_fully_proxy_line_without_a_collection_entry(migrated)
    assert scalar(migrated, "SELECT COUNT(*) FROM deck_card") == 1
    assert scalar(migrated, "SELECT COUNT(*) FROM card_copy") == 0
    assert foreign_key_violations(migrated) == []


def test_downgrading_the_no_collection_revision_refuses_an_orphan_line(empty_db):
    """The downgrade guard: an all-proxy line without entry blocks the return to the
    composite FK to `card_copy`, which it could no longer satisfy.
    """
    alembic(empty_db, "upgrade", "head")
    seed_a_fully_proxy_line_without_a_collection_entry(empty_db)

    result = alembic(empty_db, "downgrade", EXTENSION_REVISION, check=False)

    # The two Lot 6 revisions go down first (everything is in the legacy account), then
    # the guard of `f3a91c47b2de` stops the downgrade.
    assert result.returncode != 0
    assert "f3a91c47b2de" in result.stdout + result.stderr
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == LOT4B_REVISION


def test_downgrading_the_no_collection_revision_succeeds_without_orphans(
    empty_db, tmp_path
):
    """Without orphan line, the downgrade restores the exact schema of the previous
    revision: every line in place already references a `card_copy`.
    """
    alembic(empty_db, "upgrade", "head")

    alembic(empty_db, "downgrade", EXTENSION_REVISION)

    reference = tmp_path / "extension.db"
    alembic(reference, "upgrade", EXTENSION_REVISION)
    assert snapshot_of(empty_db) == snapshot_of(reference)


def test_the_no_collection_revision_upgrade_renders_offline(empty_db):
    """Unlike its downgrade, the upgrade reads no data (see the revision docstring): it
    replays offline, taken alone.
    """
    result = alembic(
        empty_db,
        "upgrade",
        f"{EXTENSION_REVISION}:{LOT4B_REVISION}",
        "--sql",
    )
    assert "CREATE TABLE deck_card" in result.stdout
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 6: accounts and sessions (R8), owner on the data (R9)
# --------------------------------------------------------------------------

OWNED_TABLES = (
    "venue",
    "player",
    "deck",
    "tournament",
    "game",
    "participation",
    "deck_card",
    "card_copy",
    "sync_operation",
)


def seed_the_state_before_the_accounts(db_path: Path) -> None:
    """The starting state of Lot 6, in miniature, at the schema of `LOT4B_REVISION`.

    A collection of three entries, a live deck that consumes two (one real line, one
    half-proxy line), an all-proxy line without an entry facing it, a deleted deck
    with its frozen decklist, and a journal that contains the applied creation of a
    deck by `client_ref` and a refusal.
    """
    execute(
        db_path,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option, trifle)"
        " VALUES (1, 1, 'X', 'crypt', 0, 0, 0), (2, 2, 'Y', 'library', 0, 0, 0),"
        " (3, 3, 'Z', 'library', 0, 0, 0)",
    )
    execute(db_path, "INSERT INTO card_set (id, abbrev) VALUES (1, 'FN'), (2, 'V5')")
    execute(
        db_path,
        "INSERT INTO card_printing (id, card_id, card_set_id) VALUES"
        " (1, 1, 1), (2, 2, 1), (3, 2, 2), (4, 3, 2)",
    )
    execute(
        db_path,
        "INSERT INTO card_copy (card_id, language_code, card_set_id, quantity_owned)"
        " VALUES (1, 'EN', 1, 4), (2, 'FR', 1, 3), (2, 'EN', 2, 1)",
    )
    execute(
        db_path,
        "INSERT INTO deck (id, name, discriminator, status, proxy_allowed, deleted_at)"
        " VALUES (1, 'Banu Princes', '8105', 'draft', 1, NULL),"
        " (2, 'Ancien', '0001', 'draft', 0, '2026-09-01 10:00:00')",
    )
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, card_id, language_code, card_set_id,"
        " quantity, proxy_quantity) VALUES"
        " (1, 1, 'EN', 1, 3, 0), (1, 2, 'FR', 1, 3, 1), (1, 3, 'EN', 2, 2, 2)",
    )
    execute(
        db_path,
        "INSERT INTO deleted_deck_card (deck_id, card_id, language_code,"
        " card_set_id, quantity, proxy_quantity) VALUES (2, 1, 'EN', 1, 4, 0)",
    )
    insert_sync_row(
        db_path, **applied_row(operation_id="op-create", client_ref="ref-1")
    )
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-refus",
            status="rejected",
            error_code="conflict",
            error_message="Exemplaires insuffisants.",
            resource_kind=None,
            deck_id=None,
        ),
    )


def availabilities(db_path: Path, *, by_owner: bool) -> list[tuple]:
    """Availability of each entry: owned minus real allocated to live decks.

    The same rule as `services/stock.py`, written in SQL. `by_owner` adds the account
    condition that the Lot 6 rule imposes.
    """
    owner = " AND dc.user_id = cc.user_id" if by_owner else ""
    return rows(
        db_path,
        "SELECT cc.card_id, cc.language_code, cc.card_set_id,"
        " cc.quantity_owned - COALESCE((SELECT SUM(dc.quantity - dc.proxy_quantity)"
        "   FROM deck_card dc JOIN deck d ON d.id = dc.deck_id"
        "   WHERE d.deleted_at IS NULL AND dc.card_id = cc.card_id"
        "   AND dc.language_code = cc.language_code"
        f"   AND dc.card_set_id = cc.card_set_id{owner}), 0)"
        " FROM card_copy cc ORDER BY 1, 2, 3",
    )


def add_account(db_path: Path, account_id: int = 2) -> None:
    """One more account; from R20 on, with its "Non rangé" (Lot 14, A1), as sign-up
    creates it.
    """
    execute(
        db_path,
        "INSERT INTO user_account (id, email, username, password_hash) VALUES"
        f" ({account_id}, 'b{account_id}@exemple.fr', 'compte-{account_id}', 'x')",
    )
    if "inventory" in table_names(db_path):
        execute(
            db_path,
            "INSERT INTO inventory (user_id, name, kind)"
            f" VALUES ({account_id}, 'Non rangé', 'unsorted')",
        )


def test_head_creates_the_legacy_account(migrated):
    """D6: identifier 1, admin role, unusable password."""
    assert rows(
        migrated,
        "SELECT id, email, username, password_hash, role FROM user_account",
    ) == [
        (
            1,
            "compte-historique@gurchon-hall.invalid",
            "compte-historique",
            "!",
            "admin",
        )
    ]
    assert scalar(migrated, "SELECT created_at IS NOT NULL FROM user_account") == 1


def test_head_gives_the_user_role_by_default_at_the_database_level(migrated):
    add_account(migrated)
    assert scalar(migrated, "SELECT role FROM user_account WHERE id = 2") == "user"
    with pytest.raises(Exception) as bad_role:
        execute(
            migrated,
            "INSERT INTO user_account (email, username, password_hash, role)"
            " VALUES ('c@exemple.fr', 'compte-c', 'x', 'moderator')",
        )
    assert "CHECK" in str(bad_role.value)


def test_head_keeps_email_and_username_unique(migrated):
    add_account(migrated)
    for duplicate in (
        "('b2@exemple.fr', 'autre', 'x')",
        "('autre@exemple.fr', 'compte-2', 'x')",
    ):
        with pytest.raises(Exception) as refused:
            execute(
                migrated,
                "INSERT INTO user_account (email, username, password_hash)"
                f" VALUES {duplicate}",
            )
        assert "UNIQUE" in str(refused.value)


def test_a_session_stores_a_unique_token_hash_and_follows_its_account(migrated):
    add_account(migrated)
    execute(
        migrated,
        "INSERT INTO auth_session (user_id, token_hash, created_at, expires_at)"
        f" VALUES (2, '{'a' * 64}', '2026-10-01 10:00:00', '2026-10-15 10:00:00')",
    )
    with pytest.raises(Exception) as duplicate:
        execute(
            migrated,
            "INSERT INTO auth_session (user_id, token_hash, created_at, expires_at)"
            f" VALUES (1, '{'a' * 64}', '2026-10-01 10:00:00', '2026-10-15 10:00:00')",
        )
    assert "UNIQUE" in str(duplicate.value)

    engine = create_app_engine(url_for(migrated))
    try:
        with engine.begin() as connection:
            # The account's "Non rangé" (Lot 14) does not follow it, like all private
            # data: no cascade, it is removed first.
            connection.execute(text("DELETE FROM inventory WHERE user_id = 2"))
            connection.execute(text("DELETE FROM user_account WHERE id = 2"))
    finally:
        engine.dispose()
    assert scalar(migrated, "SELECT COUNT(*) FROM auth_session") == 0


def test_a_session_cannot_expire_before_it_starts(migrated):
    with pytest.raises(Exception) as backwards:
        execute(
            migrated,
            "INSERT INTO auth_session (user_id, token_hash, created_at, expires_at)"
            f" VALUES (1, '{'b' * 64}', '2026-10-15 10:00:00', '2026-10-01 10:00:00')",
        )
    assert "CHECK" in str(backwards.value)


def test_every_private_table_has_a_mandatory_owner(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        for table in OWNED_TABLES:
            columns = {c["name"]: c for c in inspector.get_columns(table)}
            assert columns["user_id"]["nullable"] is False, table
        assert "user_id" not in {
            c["name"] for c in inspector.get_columns("deleted_deck_card")
        }
        # The journal keeps its principle: no foreign key, `user_id` included.
        assert inspector.get_foreign_keys("sync_operation") == []
    finally:
        engine.dispose()


def test_two_accounts_can_hold_the_same_deck_identity_but_not_one(migrated):
    """D2: the (name, discriminator) pair is unique per account only."""
    add_account(migrated)
    execute(
        migrated,
        "INSERT INTO deck (user_id, name, discriminator, status, inventory_id)"
        " VALUES (1, 'Banu Princes', '1234', 'draft', 1),"
        " (2, 'Banu Princes', '1234', 'draft', 2)",
    )
    with pytest.raises(Exception) as duplicate:
        execute(
            migrated,
            "INSERT INTO deck (user_id, name, discriminator, status, inventory_id)"
            " VALUES (2, 'Banu Princes', '1234', 'draft', 2)",
        )
    assert "UNIQUE" in str(duplicate.value)


def test_two_accounts_can_own_the_same_collection_entry(migrated):
    add_account(migrated)
    seed_decks_at_head(migrated)
    execute(
        migrated,
        "INSERT INTO card_copy (user_id, inventory_id, card_id, language_code,"
        " card_set_id, quantity_owned) VALUES (2, 2, 1, 'EN', 1, 5)",
    )
    assert rows(
        migrated, "SELECT user_id, quantity_owned FROM card_copy ORDER BY user_id"
    ) == [(1, 2), (2, 5)]


def test_a_deck_line_cannot_belong_to_another_account_than_its_deck(migrated):
    """The composite key `(deck_id, user_id)` forbids the copy to diverge."""
    add_account(migrated)
    seed_decks_at_head(migrated)
    engine = create_app_engine(url_for(migrated))
    try:
        with engine.connect() as connection:
            with pytest.raises(Exception) as foreign:
                connection.execute(
                    text(
                        "INSERT INTO deck_card (deck_id, user_id, card_id,"
                        " language_code, card_set_id, quantity, proxy_quantity)"
                        " VALUES (4, 2, 1, 'EN', 1, 1, 1)"
                    )
                )
            assert "FOREIGN KEY" in str(foreign.value)
    finally:
        engine.dispose()


def test_a_participation_cannot_point_at_another_accounts_deck(migrated):
    """Lot 7 tables (D7): the database refuses the mixing of accounts."""
    add_account(migrated)
    engine = create_app_engine(url_for(migrated))
    try:
        with engine.connect() as connection:
            for statement in (
                "INSERT INTO deck (id, user_id, name, discriminator, status,"
                " inventory_id) VALUES (10, 1, 'De A', '0001', 'draft', 1)",
                "INSERT INTO player (id, user_id, name, is_me) VALUES (20, 2, 'B', 1)",
                "INSERT INTO game (id, user_id, played_at, player_count, round_type)"
                " VALUES (30, 2, '2026-10-01 20:00:00', 5, 'casual')",
            ):
                connection.execute(text(statement))
            connection.commit()

            for foreign in (
                # A's deck in a game of B.
                "INSERT INTO participation (user_id, game_id, player_id, deck_id)"
                " VALUES (2, 30, 20, 10)",
                # B's game from account A.
                "INSERT INTO participation (user_id, game_id, player_id)"
                " VALUES (1, 30, 20)",
            ):
                with pytest.raises(Exception) as refused:
                    connection.execute(text(foreign))
                assert "FOREIGN KEY" in str(refused.value)
                connection.rollback()

            # An opponent without a deck: `deck_id` null, check disabled.
            connection.execute(
                text(
                    "INSERT INTO participation (user_id, game_id, player_id)"
                    " VALUES (2, 30, 20)"
                )
            )
            connection.commit()
    finally:
        engine.dispose()


def test_one_me_per_account(migrated):
    """The legacy account already has its own (R10); a second account, added after the
    migration, may receive its own under the same name.
    """
    add_account(migrated)
    execute(
        migrated,
        "INSERT INTO player (user_id, name, is_me) VALUES (2, 'compte-historique', 1)",
    )
    with pytest.raises(Exception) as second_me:
        execute(
            migrated,
            "INSERT INTO player (user_id, name, is_me) VALUES (2, 'Moi bis', 1)",
        )
    assert "UNIQUE" in str(second_me.value)


def test_the_idempotency_key_and_the_client_reference_are_per_account(migrated):
    add_account(migrated)
    insert_sync_row(migrated, **applied_row(client_ref="ref-1"))
    insert_sync_row(migrated, **applied_row(user_id=2, client_ref="ref-1", deck_id=2))
    assert scalar(migrated, "SELECT COUNT(*) FROM sync_operation") == 2

    with pytest.raises(Exception) as duplicate:
        insert_sync_row(migrated, **applied_row(user_id=2, batch_id="batch-2"))
    assert "UNIQUE" in str(duplicate.value)


def test_upgrade_gives_every_existing_row_to_the_legacy_account(empty_db):
    """D5: conversion, not refusal; stock availability unchanged."""
    alembic(empty_db, "upgrade", LOT4B_REVISION)
    seed_the_state_before_the_accounts(empty_db)
    before = availabilities(empty_db, by_owner=False)
    journal = rows(
        empty_db,
        "SELECT operation_id, request_hash, status, client_ref, deck_id"
        " FROM sync_operation ORDER BY id",
    )

    alembic(empty_db, "upgrade", "head")

    for table in OWNED_TABLES:
        owners = {owner for (owner,) in rows(empty_db, f"SELECT user_id FROM {table}")}
        assert owners <= {LEGACY}, table
    assert scalar(empty_db, "SELECT COUNT(*) FROM card_copy") == 3
    assert scalar(empty_db, "SELECT COUNT(*) FROM deck_card") == 3
    assert scalar(empty_db, "SELECT COUNT(*) FROM deleted_deck_card") == 1
    assert availabilities(empty_db, by_owner=True) == before
    assert before == [(1, "EN", 1, 1), (2, "EN", 2, 1), (2, "FR", 1, 1)]
    # The journal keeps its verdicts under the legacy account: a replay stays a replay.
    assert rows(
        empty_db,
        "SELECT operation_id, request_hash, status, client_ref, deck_id"
        " FROM sync_operation WHERE user_id = 1 ORDER BY id",
    ) == journal
    assert foreign_key_violations(empty_db) == []


def test_upgrade_keeps_the_frozen_decklist_pointing_at_the_deck_table(empty_db):
    """`deleted_deck_card` is not recreated: renaming `deck` must not rewrite its
    foreign key (hence `legacy_alter_table`, see the revision).
    """
    alembic(empty_db, "upgrade", "head")
    sql = scalar(
        empty_db, "SELECT sql FROM sqlite_master WHERE name = 'deleted_deck_card'"
    )
    assert "REFERENCES deck (id)" in sql
    assert "_avant_" not in sql
    leftovers = rows(
        empty_db, "SELECT name FROM sqlite_master WHERE name LIKE '%_avant_%'"
    )
    assert leftovers == []


def test_downgrade_to_lot4b_restores_its_schema_and_its_data(empty_db, tmp_path):
    alembic(empty_db, "upgrade", LOT4B_REVISION)
    seed_the_state_before_the_accounts(empty_db)
    before = {
        table: rows(empty_db, f"SELECT * FROM {table} ORDER BY 1, 2")
        for table in ("card_copy", "deck_card", "deleted_deck_card")
    }
    available = availabilities(empty_db, by_owner=False)
    alembic(empty_db, "upgrade", "head")

    alembic(empty_db, "downgrade", LOT4B_REVISION)

    reference = tmp_path / "lot4b.db"
    alembic(reference, "upgrade", LOT4B_REVISION)
    assert snapshot_of(empty_db) == snapshot_of(reference)
    for table, content in before.items():
        assert rows(empty_db, f"SELECT * FROM {table} ORDER BY 1, 2") == content
    assert availabilities(empty_db, by_owner=False) == available
    assert foreign_key_violations(empty_db) == []


def test_downgrading_the_owner_revision_refuses_data_of_another_account(empty_db):
    # Stop at R9: at the head, the guard of R10 would first refuse this venue.
    alembic(empty_db, "upgrade", OWNER_REVISION)
    add_account(empty_db)
    execute(empty_db, "INSERT INTO venue (user_id, name) VALUES (2, 'Club de B')")

    result = alembic(empty_db, "downgrade", LOT4B_REVISION, check=False)

    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert OWNER_REVISION in output
    assert "venue: 1" in output
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == OWNER_REVISION
    assert scalar(empty_db, "SELECT user_id FROM venue") == 2


def test_downgrading_the_accounts_revision_refuses_another_account(empty_db):
    """A second account without any data does not block R9, but blocks R8."""
    alembic(empty_db, "upgrade", "head")
    add_account(empty_db)

    result = alembic(empty_db, "downgrade", LOT4B_REVISION, check=False)

    assert result.returncode != 0
    assert ACCOUNTS_REVISION in result.stdout + result.stderr
    assert "compte-2" in result.stdout + result.stderr
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == ACCOUNTS_REVISION
    )
    assert scalar(empty_db, "SELECT COUNT(*) FROM user_account") == 2


def test_upgrading_the_owner_revision_refuses_a_missing_legacy_account(empty_db):
    """The journal has no foreign key: without this guard, its rows would be silently
    attached to a non-existent account, which the final `foreign_key_check` would not
    notice.
    """
    alembic(empty_db, "upgrade", ACCOUNTS_REVISION)
    insert_sync_row(empty_db, **applied_row(client_ref="ref-1"))
    execute(empty_db, "DELETE FROM user_account WHERE id = 1")

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    assert OWNER_REVISION in result.stdout + result.stderr
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == ACCOUNTS_REVISION
    )
    assert scalar(empty_db, "SELECT COUNT(*) FROM sync_operation") == 1
    assert rows(
        empty_db, "SELECT name FROM sqlite_master WHERE name LIKE '%_avant_%'"
    ) == []


def test_the_accounts_revision_renders_offline(empty_db):
    result = alembic(
        empty_db, "upgrade", f"{LOT4B_REVISION}:{ACCOUNTS_REVISION}", "--sql"
    )
    assert "CREATE TABLE user_account" in result.stdout
    assert "CREATE TABLE auth_session" in result.stdout
    assert "'compte-historique@gurchon-hall.invalid'" in result.stdout
    assert not empty_db.exists()


def test_the_owner_revision_renders_offline(empty_db):
    result = alembic(
        empty_db, "upgrade", f"{ACCOUNTS_REVISION}:{OWNER_REVISION}", "--sql"
    )
    for table in OWNED_TABLES:
        assert f"CREATE TABLE {table}" in result.stdout, table
    assert "uq_deck_user_id_name_discriminator" in result.stdout
    assert "PRAGMA legacy_alter_table = ON" in result.stdout
    assert not empty_db.exists()


@pytest.mark.parametrize("revision", [ACCOUNTS_REVISION, OWNER_REVISION])
def test_the_lot6_downgrades_do_not_render_offline(empty_db, revision):
    """Their guards read the database: they say so instead of writing SQL."""
    previous = {ACCOUNTS_REVISION: LOT4B_REVISION, OWNER_REVISION: ACCOUNTS_REVISION}
    result = alembic(
        empty_db, "downgrade", f"{revision}:{previous[revision]}", "--sql", check=False
    )
    assert result.returncode != 0
    assert revision in result.stdout + result.stderr


# --------------------------------------------------------------------------
# Lot 7: practice of play (R10)
# --------------------------------------------------------------------------

LOT6_JOURNAL_COLUMNS = (
    "id, user_id, operation_id, batch_id, operation_type, request_hash, status,"
    " error_code, error_message, client_ref, resource_kind, deck_id, card_id,"
    " language_code, card_set_id, bundle_id, recorded_at, processed_at"
)


def seed_a_journal(db_path: Path) -> None:
    """A creation applied by `client_ref` and a refusal, on account 1."""
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-create",
            client_ref="ref-1",
            recorded_at="2026-10-01 20:00:00",
            processed_at="2026-10-01 20:05:00",
        ),
    )
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-refus",
            status="rejected",
            error_code="conflict",
            error_message="Exemplaires insuffisants.",
            resource_kind=None,
            deck_id=None,
            recorded_at="2026-10-01 20:01:00",
            processed_at="2026-10-01 20:05:00",
        ),
    )


def journal(db_path: Path) -> list[tuple]:
    return rows(
        db_path, f"SELECT {LOT6_JOURNAL_COLUMNS} FROM sync_operation ORDER BY id"
    )


def refusal(db_path: Path, statement: str) -> str:
    """Runs `statement` (foreign keys active) and returns the refusal message."""
    engine = create_app_engine(url_for(db_path))
    try:
        with engine.connect() as connection:
            with pytest.raises(Exception) as refused:
                connection.execute(text(statement))
            connection.rollback()
            return str(refused.value)
    finally:
        engine.dispose()


def test_head_gives_the_legacy_account_its_me(migrated):
    """A1: "Moi" bears the account's `username`."""
    assert rows(migrated, "SELECT user_id, name, is_me FROM player") == [
        (1, "compte-historique", 1)
    ]


def test_upgrade_gives_a_me_to_every_account_that_has_none(empty_db):
    alembic(empty_db, "upgrade", OWNER_REVISION)
    add_account(empty_db, 2)
    add_account(empty_db, 3)
    execute(
        empty_db,
        "INSERT INTO player (user_id, name, is_me) VALUES"
        " (3, 'Déjà moi', 1), (3, 'Marc', 0)",
    )

    alembic(empty_db, "upgrade", "head")

    assert rows(
        empty_db, "SELECT user_id, name, is_me FROM player ORDER BY user_id, name"
    ) == [
        (1, "compte-historique", 1),
        (2, "compte-2", 1),
        (3, "Déjà moi", 1),
        (3, "Marc", 0),
    ]


def test_upgrade_copies_the_journal_as_it_was(empty_db):
    """The only populated table of the lot: a replay must stay a replay."""
    alembic(empty_db, "upgrade", OWNER_REVISION)
    seed_a_journal(empty_db)
    before = journal(empty_db)

    alembic(empty_db, "upgrade", "head")

    assert journal(empty_db) == before
    assert rows(
        empty_db,
        "SELECT player_id, venue_id, tournament_id, game_id FROM sync_operation",
    ) == [(None, None, None, None)] * 2
    assert foreign_key_violations(empty_db) == []
    assert rows(
        empty_db, "SELECT name FROM sqlite_master WHERE name LIKE '%_avant_%'"
    ) == []


def test_head_journal_accepts_the_lot7_types_and_kinds(migrated):
    insert_sync_row(
        migrated,
        **applied_row(
            operation_id="op-game",
            operation_type="game.create",
            client_ref="ref-game",
            resource_kind="game",
            deck_id=None,
            game_id=7,
        ),
    )
    assert rows(
        migrated, "SELECT operation_type, resource_kind, game_id FROM sync_operation"
    ) == [("game.create", "game", 7)]


@pytest.mark.parametrize(
    ("values", "constraint"),
    [
        ("'multi', 'national_championship', NULL, NULL", "multi_only_standard_tier"),
        ("'multi', 'grand_prix', NULL, NULL", "multi_only_standard_tier"),
        (
            "'multi', 'continental_championship', NULL, NULL",
            "multi_only_standard_tier",
        ),
        ("'mono', 'standard', 'free_choice', NULL", "final_deck_rule_only_multi"),
        ("'mono', 'standard', NULL, 1", "player_count_minimum"),
        ("'mono', 'regional', NULL, NULL", "event_tier"),
        ("'multi', 'standard', 'random', NULL", "final_deck_rule"),
    ],
)
def test_head_enforces_the_tournament_rules(migrated, values, constraint):
    """A11 and P6, carried by the row itself."""
    message = refusal(
        migrated,
        "INSERT INTO tournament (user_id, name, start_date, format, deck_policy,"
        " event_tier, final_deck_rule, player_count)"
        f" VALUES (1, 'T', '2026-10-24', 'constructed', {values})",
    )
    assert "CHECK" in message
    assert f"ck_tournament_{constraint}" in message


def test_head_accepts_a_multi_deck_standard_tournament_with_its_final_rule(migrated):
    execute(
        migrated,
        "INSERT INTO tournament (user_id, name, start_date, format, deck_policy,"
        " event_tier, final_deck_rule, player_count) VALUES"
        " (1, 'Open', '2026-10-24', 'constructed', 'multi', 'standard',"
        " 'best_performing', 27),"
        " (1, 'GP', '2026-10-25', 'constructed', 'mono', 'grand_prix', NULL, NULL)",
    )
    assert scalar(migrated, "SELECT COUNT(*) FROM tournament") == 2


def seed_two_tournaments(db_path: Path) -> None:
    execute(
        db_path,
        "INSERT INTO tournament (id, user_id, name, start_date, format, deck_policy,"
        " event_tier) VALUES"
        " (1, 1, 'Open', '2026-10-24', 'constructed', 'mono', 'standard'),"
        " (2, 1, 'Coupe', '2026-10-25', 'constructed', 'mono', 'standard')",
    )


def game_insert(values: str) -> str:
    return (
        "INSERT INTO game (user_id, played_at, player_count, tournament_id,"
        f" round_type, round_number) VALUES {values}"
    )


@pytest.mark.parametrize(
    ("values", "constraint"),
    [
        ("(1, '2026-10-24 14:00', 5, 1, 'casual', NULL)", "casual_iff_no_tournament"),
        (
            "(1, '2026-10-24 14:00', 5, NULL, 'preliminary', 1)",
            "casual_iff_no_tournament",
        ),
        ("(1, '2026-10-24 14:00', 5, NULL, 'final', NULL)", "casual_iff_no_tournament"),
        (
            "(1, '2026-10-24 14:00', 5, 1, 'preliminary', NULL)",
            "round_number_iff_preliminary",
        ),
        ("(1, '2026-10-24 14:00', 5, 1, 'final', 4)", "round_number_iff_preliminary"),
        (
            "(1, '2026-10-24 14:00', 5, NULL, 'casual', 1)",
            "round_number_iff_preliminary",
        ),
    ],
)
def test_head_enforces_the_round_rules(migrated, values, constraint):
    """A6: tournament and round go together."""
    seed_two_tournaments(migrated)
    message = refusal(migrated, game_insert(values))
    assert f"ck_game_{constraint}" in message


def test_head_allows_one_preliminary_per_round_and_one_final_per_tournament(migrated):
    seed_two_tournaments(migrated)
    execute(
        migrated,
        game_insert(
            "(1, '2026-10-24 14:00', 5, 1, 'preliminary', 1),"
            " (1, '2026-10-24 16:00', 5, 1, 'preliminary', 2),"
            " (1, '2026-10-24 21:00', 5, 1, 'final', NULL),"
            " (1, '2026-10-25 14:00', 4, 2, 'preliminary', 1),"
            " (1, '2026-10-25 21:00', 5, 2, 'final', NULL),"
            " (1, '2026-10-26 20:00', 4, NULL, 'casual', NULL),"
            " (1, '2026-10-27 20:00', 4, NULL, 'casual', NULL)"
        ),
    )
    assert scalar(migrated, "SELECT COUNT(*) FROM game") == 7

    second_round_one = refusal(
        migrated, game_insert("(1, '2026-10-24 18:00', 5, 1, 'preliminary', 1)")
    )
    assert "UNIQUE" in second_round_one
    second_final = refusal(
        migrated, game_insert("(1, '2026-10-24 23:00', 5, 1, 'final', NULL)")
    )
    assert "UNIQUE" in second_final


def test_upgrading_the_practice_revision_refuses_an_inconsistent_game(empty_db):
    alembic(empty_db, "upgrade", OWNER_REVISION)
    execute(
        empty_db,
        "INSERT INTO tournament (id, user_id, name, start_date, deck_policy, format)"
        " VALUES (1, 1, 'Open', '2026-10-24', 'mono', 'constructed')",
    )
    execute(
        empty_db,
        game_insert(
            "(1, '2026-10-24 14:00', 5, 1, 'casual', NULL),"
            " (1, '2026-10-24 21:00', 5, 1, 'final', NULL),"
            " (1, '2026-10-24 22:00', 5, 1, 'final', NULL)"
        ),
    )

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert PRACTICE_REVISION in output
    assert "casual game with a tournament" in output
    assert "several finals for one tournament: 1" in output
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == OWNER_REVISION
    assert scalar(empty_db, "SELECT COUNT(*) FROM game") == 3
    assert scalar(empty_db, "SELECT COUNT(*) FROM player") == 0


def test_upgrading_the_practice_revision_refuses_a_me_name_already_taken(empty_db):
    alembic(empty_db, "upgrade", OWNER_REVISION)
    execute(
        empty_db,
        "INSERT INTO player (user_id, name, is_me) VALUES (1, 'compte-historique', 0)",
    )

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    assert "compte-historique" in result.stdout + result.stderr
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == OWNER_REVISION


@pytest.mark.parametrize(
    ("statement", "label"),
    [
        (
            "INSERT INTO tournament (user_id, name, start_date, format, deck_policy,"
            " event_tier) VALUES (1, 'Open', '2026-10-24', 'constructed', 'mono',"
            " 'standard')",
            "tournament: 1",
        ),
        (
            "INSERT INTO game (user_id, played_at, player_count, round_type)"
            " VALUES (1, '2026-10-26 20:00', 4, 'casual')",
            "game: 1",
        ),
    ],
)
def test_downgrading_the_practice_revision_refuses_practice_data(
    empty_db, statement, label
):
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    execute(empty_db, statement)

    result = alembic(empty_db, "downgrade", OWNER_REVISION, check=False)

    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert PRACTICE_REVISION in output
    assert label in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == PRACTICE_REVISION
    )
    assert scalar(empty_db, "SELECT COUNT(*) FROM player WHERE is_me = 1") == 1


def test_downgrading_the_practice_revision_refuses_a_lot7_journal_entry(empty_db):
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    insert_sync_row(
        empty_db,
        **applied_row(
            operation_id="op-venue",
            operation_type="venue.create",
            resource_kind="venue",
            deck_id=None,
            venue_id=3,
        ),
    )

    result = alembic(empty_db, "downgrade", OWNER_REVISION, check=False)

    assert result.returncode != 0
    assert "sync_operation (Lot 7): 1" in result.stdout + result.stderr


def test_downgrade_to_the_owner_revision_restores_its_schema_and_its_data(
    empty_db, tmp_path
):
    """Venues and opponents survive; the "Moi" rows go; the journal stays."""
    alembic(empty_db, "upgrade", OWNER_REVISION)
    seed_a_journal(empty_db)
    before = journal(empty_db)
    alembic(empty_db, "upgrade", "head")
    execute(empty_db, "INSERT INTO venue (user_id, name) VALUES (1, 'Le Bar à Dés')")
    execute(empty_db, "INSERT INTO player (user_id, name, is_me) VALUES (1, 'Marc', 0)")

    alembic(empty_db, "downgrade", OWNER_REVISION)

    reference = tmp_path / "owner.db"
    alembic(reference, "upgrade", OWNER_REVISION)
    assert snapshot_of(empty_db) == snapshot_of(reference)
    assert journal(empty_db) == before
    assert rows(empty_db, "SELECT name, is_me FROM player") == [("Marc", 0)]
    assert rows(empty_db, "SELECT name FROM venue") == [("Le Bar à Dés",)]
    assert foreign_key_violations(empty_db) == []


def test_the_practice_revision_renders_offline(empty_db):
    result = alembic(
        empty_db, "upgrade", f"{OWNER_REVISION}:{PRACTICE_REVISION}", "--sql"
    )
    for table in ("tournament", "game", "sync_operation"):
        assert f"CREATE TABLE {table}" in result.stdout, table
    assert "ux_game_final" in result.stdout
    assert "INSERT INTO player (user_id, name, is_me)" in result.stdout
    assert "PRAGMA legacy_alter_table = ON" in result.stdout
    assert not empty_db.exists()


def test_the_practice_revision_downgrade_does_not_render_offline(empty_db):
    """Its guard reads the database: it says so instead of writing SQL."""
    result = alembic(
        empty_db,
        "downgrade",
        f"{PRACTICE_REVISION}:{OWNER_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert PRACTICE_REVISION in result.stdout + result.stderr


# --------------------------------------------------------------------------
# Lot 7: identifiers never reassigned (R11)
# --------------------------------------------------------------------------

# The four physically deleted tables that the client designates by their identifier or
# by a `client_ref` of the journal. `participation` is not one of them: nothing
# designates it by its identifier.
NEVER_REUSED = ("venue", "player", "tournament", "game")
IDS_SUFFIX = f"_avant_{IDS_REVISION}"

PRACTICE_SNAPSHOT = {
    "venue": "SELECT * FROM venue ORDER BY id",
    "player": "SELECT * FROM player ORDER BY id",
    "tournament": "SELECT * FROM tournament ORDER BY id",
    "game": "SELECT * FROM game ORDER BY id",
    "participation": "SELECT * FROM participation ORDER BY id",
    "sync_operation": "SELECT * FROM sync_operation ORDER BY id",
}


def autoincrement_tables(db_path: Path) -> set[str]:
    return {
        name
        for (name,) in rows(
            db_path,
            "SELECT name FROM sqlite_master"
            " WHERE type = 'table' AND sql LIKE '%AUTOINCREMENT%'",
        )
    }


def sequences(db_path: Path) -> dict[str, int]:
    return dict(rows(db_path, "SELECT name, seq FROM sqlite_sequence"))


def schema_text(db_path: Path) -> list[tuple]:
    """The DDL as SQLite keeps it, without internal objects (`sqlite_…`)."""
    return rows(
        db_path,
        "SELECT type, name, tbl_name, sql FROM sqlite_master"
        " WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
    )


def practice_rows(db_path: Path) -> dict[str, list[tuple]]:
    return {table: rows(db_path, sql) for table, sql in PRACTICE_SNAPSHOT.items()}


def seed_practice_at_r10(db_path: Path) -> None:
    """A complete practice, with holes left by deletions: each table lost its row with
    the largest identifier, and the journal keeps the trace of these vanished rows
    (the exact case of the defect).

    Account 1's "Moi" (id 1) comes from R10. A second account, to check that the
    sequence, common to the table, also covers its rows.
    """
    add_account(db_path, 2)
    execute(
        db_path,
        "INSERT INTO player (id, user_id, name, is_me) VALUES"
        " (2, 2, 'compte-2', 1), (3, 1, 'Marc', 0), (4, 1, 'Julie', 0),"
        " (6, 2, 'Eloise', 0)",
    )
    execute(
        db_path,
        "INSERT INTO venue (id, user_id, name, city) VALUES"
        " (1, 1, 'Bar a Des', 'Lyon'), (3, 2, 'Club', NULL)",
    )
    execute(
        db_path,
        "INSERT INTO deck (id, user_id, name, discriminator, status) VALUES"
        " (1, 1, 'Banu Princes', '0001', 'active')",
    )
    execute(
        db_path,
        "INSERT INTO tournament (id, user_id, name, start_date, venue_id,"
        " deck_policy, format, event_tier, final_deck_rule, round_count,"
        " player_count, my_ranking) VALUES"
        " (1, 1, 'Open de Lyon', '2026-10-24', 1, 'multi', 'constructed',"
        " 'standard', 'free_choice', 3, 27, 3),"
        " (2, 1, 'GP', '2026-10-25', NULL, 'mono', 'constructed', 'grand_prix',"
        " NULL, NULL, NULL, NULL)",
    )
    execute(
        db_path,
        "INSERT INTO game (id, user_id, played_at, venue_id, tournament_id,"
        " round_number, round_type, player_count, notes) VALUES"
        " (1, 1, '2026-10-24 14:00:00', 1, 1, 1, 'preliminary', 5, NULL),"
        " (2, 1, '2026-10-24 21:00:00', 1, 1, NULL, 'final', 5, 'table finale'),"
        " (4, 1, '2026-10-26 20:00:00', NULL, NULL, NULL, 'casual', 4, NULL)",
    )
    execute(
        db_path,
        "INSERT INTO participation (id, user_id, game_id, player_id, deck_id,"
        " seat, victory_points, game_win) VALUES"
        " (1, 1, 1, 1, 1, 1, 2.5, 1),"
        " (2, 1, 1, 3, 1, 2, NULL, NULL),"
        " (3, 1, 1, 4, NULL, 3, NULL, NULL),"
        " (4, 1, 2, 1, 1, NULL, 1.0, 0),"
        " (5, 1, 4, 1, NULL, NULL, 0.5, 0)",
    )
    # The journal remembers resources deleted since: player 7 (account 2), venue 5,
    # tournament 3, game 9.
    for operation_id, kind, column, ident in (
        ("op-player", "player", "player_id", 7),
        ("op-venue", "venue", "venue_id", 5),
        ("op-tournament", "tournament", "tournament_id", 3),
        ("op-game", "game", "game_id", 9),
        ("op-julie", "player", "player_id", 4),
    ):
        insert_sync_row(
            db_path,
            **applied_row(
                operation_id=operation_id,
                operation_type=f"{kind}.create",
                client_ref=f"ref-{operation_id}",
                resource_kind=kind,
                deck_id=None,
                **{column: ident},
            ),
        )


def test_head_gives_an_autoincrement_key_to_the_four_tables_and_the_versions(
    migrated, tmp_path
):
    """The migrated tables and those of the models are the same; nothing else. The four
    of R11, plus `deck_version` (Lot 8, R13): a client keeps the identifier of a
    version in its mirror; plus `deck_share` (Lot 13, R16): a purged link never gives
    its identifier to another; plus the two tables of the tournament report
    (tournament report lot, R17), which are physically deleted.
    """
    models_path = tmp_path / "models.db"
    engine = create_engine(url_for(models_path))
    try:
        Base.metadata.create_all(engine)
    finally:
        engine.dispose()

    expected = {
        *NEVER_REUSED,
        "deck_version",
        "deck_share",
        "tournament_report",
        "tournament_report_version",
        # Lot 14 (R20): a deleted storage never gives its identifier back.
        "inventory",
        # Lot 14b (R22): a deleted loan neither (the client keeps it).
        "loan",
    }
    assert autoincrement_tables(migrated) == expected
    assert autoincrement_tables(models_path) == expected


@pytest.mark.parametrize(
    ("table", "insert"),
    [
        ("venue", "INSERT INTO venue (user_id, name) VALUES (1, '{name}')"),
        ("player", "INSERT INTO player (user_id, name, is_me) VALUES (1, '{name}', 0)"),
        (
            "tournament",
            "INSERT INTO tournament (user_id, name, start_date, deck_policy, format)"
            " VALUES (1, '{name}', '2026-10-24', 'mono', 'constructed')",
        ),
        (
            "game",
            "INSERT INTO game (user_id, played_at, player_count, round_type, notes)"
            " VALUES (1, '2026-10-26 20:00:00', 4, 'casual', '{name}')",
        ),
    ],
)
def test_head_never_gives_a_deleted_identifier_again(migrated, table, insert):
    """The defect fixed by R11: deleting the last row then creating another does not
    give its identifier back.
    """
    execute(migrated, insert.format(name="Marc"))
    execute(migrated, insert.format(name="Paul"))
    deleted = scalar(migrated, f"SELECT MAX(id) FROM {table}")
    execute(migrated, f"DELETE FROM {table} WHERE id = {deleted}")

    execute(migrated, insert.format(name="Julie"))

    assert scalar(migrated, f"SELECT MAX(id) FROM {table}") == deleted + 1
    assert scalar(migrated, f"SELECT COUNT(*) FROM {table} WHERE id = {deleted}") == 0


def test_upgrade_keeps_every_practice_row_and_its_identifier(empty_db):
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    seed_practice_at_r10(empty_db)
    before = practice_rows(empty_db)
    assert foreign_key_violations(empty_db) == []

    alembic(empty_db, "upgrade", IDS_REVISION)

    assert practice_rows(empty_db) == before
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]
    assert (
        rows(
            empty_db,
            "SELECT name FROM sqlite_master"
            f" WHERE name LIKE '%{IDS_SUFFIX}%' OR sql LIKE '%{IDS_SUFFIX}%'",
        )
        == []
    )
    assert autoincrement_tables(empty_db) == set(NEVER_REUSED)


def test_upgrade_starts_each_sequence_above_every_known_identifier(empty_db):
    """Above the copied rows, and the vanished rows that the journal still quotes: the
    reference of a deleted player will designate nobody.
    """
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    seed_practice_at_r10(empty_db)

    alembic(empty_db, "upgrade", IDS_REVISION)

    assert sequences(empty_db) == {"venue": 5, "player": 7, "tournament": 3, "game": 9}
    execute(empty_db, "INSERT INTO player (user_id, name, is_me) VALUES (1, 'Zoe', 0)")
    assert scalar(empty_db, "SELECT id FROM player WHERE name = 'Zoe'") == 8


def test_upgrade_of_an_empty_practice_writes_only_the_me_sequence(empty_db):
    """An empty table, that the journal does not quote, has no sequence entry (as SQLite
    leaves it); the "Moi" of R10 gives one to `player`, and the "Non rangé" of R20
    one to `inventory`.
    """
    alembic(empty_db, "upgrade", "head")
    assert sequences(empty_db) == {"player": 1, "inventory": 1}


def test_head_still_enforces_the_practice_constraints_after_the_rebuild(empty_db):
    """Partial indexes, composite keys and cascade survive the recreation."""
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    seed_practice_at_r10(empty_db)
    alembic(empty_db, "upgrade", IDS_REVISION)

    assert "UNIQUE" in refusal(
        empty_db, "INSERT INTO player (user_id, name, is_me) VALUES (1, 'Moi 2', 1)"
    )
    assert "UNIQUE" in refusal(
        empty_db, game_insert("(1, '2026-10-24 23:00', 5, 1, 'final', NULL)")
    )
    # A game of account 1 cannot point at account 2's venue.
    assert "FOREIGN KEY" in refusal(
        empty_db,
        "INSERT INTO game (user_id, played_at, player_count, round_type, venue_id)"
        " VALUES (1, '2026-10-27 20:00', 4, 'casual', 3)",
    )
    # Deleting a game still takes its participations.
    engine = create_app_engine(url_for(empty_db))
    try:
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM game WHERE id = 4"))
    finally:
        engine.dispose()
    assert scalar(empty_db, "SELECT COUNT(*) FROM participation WHERE game_id = 4") == 0


def test_downgrade_to_the_practice_revision_restores_its_ddl_and_its_rows(empty_db):
    """Without row loss, to the character for the DDL; the `sqlite_sequence` table
    stays, empty (SQLite forbids dropping it).
    """
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    seed_practice_at_r10(empty_db)
    ddl_before = schema_text(empty_db)
    rows_before = practice_rows(empty_db)

    alembic(empty_db, "upgrade", IDS_REVISION)
    alembic(empty_db, "downgrade", PRACTICE_REVISION)

    assert schema_text(empty_db) == ddl_before
    assert practice_rows(empty_db) == rows_before
    assert autoincrement_tables(empty_db) == set()
    assert sequences(empty_db) == {}
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_the_ids_revision_round_trip_is_identical(empty_db):
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    seed_practice_at_r10(empty_db)
    alembic(empty_db, "upgrade", IDS_REVISION)
    ddl = schema_text(empty_db)
    data = practice_rows(empty_db)
    sequence = sequences(empty_db)

    alembic(empty_db, "downgrade", PRACTICE_REVISION)
    alembic(empty_db, "upgrade", IDS_REVISION)

    assert schema_text(empty_db) == ddl
    assert practice_rows(empty_db) == data
    assert sequences(empty_db) == sequence


def test_the_ids_revision_renders_offline_in_both_directions(empty_db):
    up = alembic(empty_db, "upgrade", f"{PRACTICE_REVISION}:{IDS_REVISION}", "--sql")
    for table in NEVER_REUSED:
        assert f"ALTER TABLE {table} RENAME TO {table}{IDS_SUFFIX}" in up.stdout
        assert f"DELETE FROM sqlite_sequence WHERE name = '{table}'" in up.stdout
    assert up.stdout.count("PRIMARY KEY AUTOINCREMENT") == 4
    assert "CREATE TABLE participation" not in up.stdout

    down = alembic(
        empty_db, "downgrade", f"{IDS_REVISION}:{PRACTICE_REVISION}", "--sql"
    )
    assert down.stdout.count("CREATE TABLE") == 4
    assert "AUTOINCREMENT" not in down.stdout
    assert not empty_db.exists()


def test_a_populated_lot6_database_crosses_r10_and_r11_without_loss(empty_db):
    """Lot 7, step E: a database at Lot 6 with a deck and a journal, upgraded in one go
    to the head (R10 then R11), then downgraded to Lot 6. Deck and journal are
    identical at the three steps; the legacy account's "Moi" appears on upgrade and
    leaves on downgrade.
    """
    alembic(empty_db, "upgrade", OWNER_REVISION)
    execute(
        empty_db,
        "INSERT INTO deck (id, user_id, name, discriminator, status)"
        " VALUES (1, 1, 'Banu Princes', '0001', 'active')",
    )
    seed_a_journal(empty_db)
    decks_before = rows(empty_db, "SELECT * FROM deck ORDER BY id")
    journal_before = journal(empty_db)

    alembic(empty_db, "upgrade", "head")

    # R14 (Lot 9) adds `vdb_deck_id` at the end of `deck`, empty; R20 (Lot 14) adds
    # `inventory_id` after it, "Non rangé" (1) for this live deck.
    decks_at_head = rows(empty_db, "SELECT * FROM deck ORDER BY id")
    assert [deck[:-2] for deck in decks_at_head] == decks_before
    assert [deck[-2:] for deck in decks_at_head] == [(None, 1)]
    assert journal(empty_db) == journal_before
    assert rows(empty_db, "SELECT user_id, is_me FROM player") == [(1, 1)]
    assert foreign_key_violations(empty_db) == []

    alembic(empty_db, "downgrade", OWNER_REVISION)

    assert rows(empty_db, "SELECT * FROM deck ORDER BY id") == decks_before
    assert journal(empty_db) == journal_before
    assert rows(empty_db, "SELECT COUNT(*) FROM player") == [(0,)]


# --------------------------------------------------------------------------
# Chercher lot: requirement of library cards (R12)
# --------------------------------------------------------------------------


def card_columns(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(card)")]


def seed_catalog_at_r11(db_path: Path) -> None:
    """A small catalogue, with a copy in collection and a deck line: the column is added
    to `card` without touching the tables that target it.
    """
    execute(db_path, "INSERT INTO sect (id, name) VALUES (1, 'Camarilla')")
    execute(
        db_path,
        "INSERT INTO card_set (id, abbrev, is_placeholder) VALUES (1, 'KoT', 0)",
    )
    execute(
        db_path,
        "INSERT INTO card (id, vekn_id, name, category, sect_id, advanced,"
        " burn_option, trifle, legal_from) VALUES"
        " (1, 200025, 'Aidan Lyle', 'crypt', 1, 0, 0, 0, '2008-01-01'),"
        " (2, 100002, '419 Operation', 'library', NULL, 0, 0, 0, NULL)",
    )
    execute(
        db_path,
        "INSERT INTO card_printing (id, card_id, card_set_id)"
        " VALUES (1, 1, 1), (2, 2, 1)",
    )
    execute(
        db_path,
        "INSERT INTO card_copy (user_id, card_id, language_code, card_set_id,"
        " quantity_owned) VALUES (1, 2, 'EN', 1, 3)",
    )
    execute(
        db_path,
        "INSERT INTO deck (id, user_id, name, discriminator, status, proxy_allowed)"
        " VALUES (1, 1, 'Banu Princes', '0001', 'draft', 0)",
    )
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, user_id, card_id, language_code,"
        " card_set_id, quantity, proxy_quantity) VALUES (1, 1, 2, 'EN', 1, 2, 0)",
    )


CATALOG_SNAPSHOT = {
    "card": "SELECT id, vekn_id, name, category, sect_id, legal_from"
    " FROM card ORDER BY id",
    "card_printing": "SELECT * FROM card_printing ORDER BY id",
    "card_copy": "SELECT * FROM card_copy",
    "deck_card": "SELECT * FROM deck_card",
}


def catalog_rows(db_path: Path) -> dict[str, list[tuple]]:
    return {table: rows(db_path, sql) for table, sql in CATALOG_SNAPSHOT.items()}


def test_head_adds_a_nullable_text_column_for_the_library_requirement(migrated):
    column = next(
        row for row in rows(migrated, "PRAGMA table_info(card)")
        if row[1] == "library_requirement"
    )
    # (cid, name, type, notnull, dflt_value, pk)
    assert column[2:] == ("TEXT", 0, None, 0)


def test_the_requirement_revision_adds_no_table(empty_db):
    alembic(empty_db, "upgrade", IDS_REVISION)
    before = table_names(empty_db)
    alembic(empty_db, "upgrade", REQUIREMENT_REVISION)
    # The three Lot 8 tables (R13) come after.
    assert table_names(empty_db) == before == TABLES_BEFORE_LOT13 - {
        "deck_version",
        "deck_version_card",
        "tournament_deck_version",
    }


def test_upgrade_keeps_a_populated_catalogue_and_starts_empty(empty_db):
    alembic(empty_db, "upgrade", IDS_REVISION)
    seed_catalog_at_r11(empty_db)
    before = catalog_rows(empty_db)

    alembic(empty_db, "upgrade", REQUIREMENT_REVISION)

    assert catalog_rows(empty_db) == before
    assert rows(empty_db, "SELECT library_requirement FROM card") == [(None,), (None,)]
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_downgrade_drops_the_column_and_keeps_every_row(empty_db):
    """Without guard: the requirement is a copy of a public source, which a replay of
    the import restores. The other columns and the tables that target `card` do not
    move.
    """
    alembic(empty_db, "upgrade", IDS_REVISION)
    seed_catalog_at_r11(empty_db)
    columns_before = card_columns(empty_db)
    alembic(empty_db, "upgrade", REQUIREMENT_REVISION)
    before = catalog_rows(empty_db)
    execute(
        empty_db,
        "UPDATE card SET library_requirement = 'prince,justicar' WHERE id = 2",
    )

    alembic(empty_db, "downgrade", IDS_REVISION)

    assert card_columns(empty_db) == columns_before
    assert catalog_rows(empty_db) == before
    assert foreign_key_violations(empty_db) == []
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == IDS_REVISION


def test_the_requirement_revision_round_trip_keeps_the_ddl(empty_db):
    alembic(empty_db, "upgrade", REQUIREMENT_REVISION)
    ddl = schema_text(empty_db)

    alembic(empty_db, "downgrade", IDS_REVISION)
    alembic(empty_db, "upgrade", REQUIREMENT_REVISION)

    assert schema_text(empty_db) == ddl


def test_the_requirement_revision_renders_offline_in_both_directions(empty_db):
    up = alembic(
        empty_db, "upgrade", f"{IDS_REVISION}:{REQUIREMENT_REVISION}", "--sql"
    )
    assert "ALTER TABLE card ADD COLUMN library_requirement TEXT" in up.stdout
    assert "CREATE TABLE" not in up.stdout

    down = alembic(
        empty_db, "downgrade", f"{REQUIREMENT_REVISION}:{IDS_REVISION}", "--sql"
    )
    assert "ALTER TABLE card DROP COLUMN library_requirement" in down.stdout
    assert "CREATE TABLE" not in down.stdout
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 8: played versions and opponent deck (R13)
# --------------------------------------------------------------------------

VERSIONS_SUFFIX = f"_avant_{VERSIONS_REVISION}"
LOT8_TABLES = ("deck_version", "deck_version_card", "tournament_deck_version")

# All of `deck` except the archetype, the only column R13 converts.
DECK_WITHOUT_ARCHETYPE = (
    "SELECT id, user_id, name, discriminator, created_on, status, notes,"
    " proxy_allowed, archived_at, deleted_at, created_at, updated_at"
    " FROM deck ORDER BY id"
)
ARCHETYPES_BY_DECK = "SELECT id, archetype FROM deck ORDER BY id"
CONVERTED_ARCHETYPES = [
    (1, None),
    (2, "toolbox"),
    (3, "vote"),
    (4, None),
    (5, "bleed"),
]
# The `participation` columns from before Lot 8, in the order of both DDLs.
PARTICIPATION_BEFORE_LOT8 = (
    "SELECT id, user_id, game_id, player_id, deck_id, seat, victory_points,"
    " game_win, notes FROM participation ORDER BY id"
)
LOT8_PARTICIPATION_COLUMNS = (
    "SELECT deck_version_id, opponent_deck_name, opponent_deck_archetype,"
    " opponent_clan_id FROM participation ORDER BY id"
)


def seed_practice_at_r12(db_path: Path) -> None:
    """The practice of R10 (games, tables, lent deck, two accounts) and decks whose
    free-text archetype converts: case, edge spaces, value made of spaces, NULL.
    """
    seed_practice_at_r10(db_path)
    execute(db_path, "INSERT INTO clan (id, name) VALUES (1, 'Banu Haqim')")
    execute(
        db_path,
        "INSERT INTO deck (id, user_id, name, discriminator, status, archetype)"
        " VALUES (2, 1, 'Wall Ventrue', '0001', 'draft', 'Toolbox'),"
        " (3, 1, 'Vote Tremere', '0001', 'active', '  vote '),"
        " (4, 1, 'Sans genre', '0001', 'draft', '   '),"
        " (5, 2, 'Compte deux', '0001', 'draft', 'BLEED')",
    )


def lot8_rows(db_path: Path) -> dict[str, list[tuple]]:
    """The practice of R11, `participation` reduced to its columns from before Lot 8,
    and `deck` without its archetype.
    """
    return {
        **practice_rows(db_path),
        "participation": rows(db_path, PARTICIPATION_BEFORE_LOT8),
        "deck": rows(db_path, DECK_WITHOUT_ARCHETYPE),
    }


def migrated_r12_with_practice(db_path: Path) -> None:
    alembic(db_path, "upgrade", REQUIREMENT_REVISION)
    seed_practice_at_r12(db_path)
    assert foreign_key_violations(db_path) == []


def test_upgrade_converts_the_archetypes_and_keeps_every_row(empty_db):
    """Database populated by the fixtures: nothing is lost, participations come out
    identical, Lot 8 columns NULL, and no list is frozen (P4).
    """
    migrated_r12_with_practice(empty_db)
    before = lot8_rows(empty_db)

    alembic(empty_db, "upgrade", VERSIONS_REVISION)

    assert lot8_rows(empty_db) == before
    assert rows(empty_db, ARCHETYPES_BY_DECK) == CONVERTED_ARCHETYPES
    assert set(rows(empty_db, LOT8_PARTICIPATION_COLUMNS)) == {
        (None, None, None, None)
    }
    for table in LOT8_TABLES:
        assert scalar(empty_db, f"SELECT COUNT(*) FROM {table}") == 0
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]
    assert (
        rows(
            empty_db,
            "SELECT name FROM sqlite_master"
            f" WHERE name LIKE '%{VERSIONS_SUFFIX}%'"
            f" OR sql LIKE '%{VERSIONS_SUFFIX}%'",
        )
        == []
    )


def test_upgrade_refuses_an_archetype_outside_the_six(empty_db):
    """The revision does not guess: the upgrade stops before any change and names the
    offending values, and them alone.
    """
    migrated_r12_with_practice(empty_db)
    execute(
        empty_db,
        "INSERT INTO deck (id, user_id, name, discriminator, status, archetype)"
        " VALUES (6, 1, 'Stealth', '0001', 'draft', 'Stealth bleed'),"
        " (7, 1, 'Ministry', '0001', 'draft', 'Ministère')",
    )
    ddl_before = schema_text(empty_db)
    archetypes_before = rows(empty_db, ARCHETYPES_BY_DECK)

    result = alembic(empty_db, "upgrade", VERSIONS_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert "'Stealth bleed'" in output
    assert "'Ministère'" in output
    assert "'Toolbox'" not in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == REQUIREMENT_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert rows(empty_db, ARCHETYPES_BY_DECK) == archetypes_before


# --- Constraints at the head --------------------------------------------------


@pytest.fixture
def versioned(migrated) -> Path:
    """Head with a deck played in two rounds of a tournament, its version and the row
    that fixes it for the tournament; a second versioned deck, and the versioned deck
    of a second account.
    """
    add_account(migrated, 2)
    execute(migrated, "INSERT INTO clan (id, name) VALUES (1, 'Banu Haqim')")
    execute(
        migrated,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option,"
        " trifle) VALUES (1, 200025, 'Aidan Lyle', 'crypt', 0, 0, 0),"
        " (2, 100002, '419 Operation', 'library', 0, 0, 0)",
    )
    execute(
        migrated,
        "INSERT INTO deck (id, user_id, name, discriminator, status, archetype,"
        " inventory_id) VALUES (1, 1, 'Banu Princes', '0001', 'active', 'vote', 1),"
        " (2, 1, 'Wall', '0001', 'draft', NULL, 1),"
        " (3, 2, 'Autre', '0001', 'draft', NULL, 2)",
    )
    execute(
        migrated,
        "INSERT INTO deck_version (id, user_id, deck_id, number)"
        " VALUES (1, 1, 1, 1), (2, 1, 2, 1), (3, 2, 3, 1)",
    )
    execute(
        migrated,
        "INSERT INTO deck_version_card (deck_version_id, card_id, quantity)"
        " VALUES (1, 1, 12), (1, 2, 60), (2, 1, 4)",
    )
    execute(
        migrated,
        "INSERT INTO tournament (id, user_id, name, start_date, deck_policy,"
        " format) VALUES (1, 1, 'Open', '2026-11-01', 'mono', 'constructed')",
    )
    execute(
        migrated,
        "INSERT INTO game (id, user_id, played_at, tournament_id, round_number,"
        " round_type, player_count) VALUES"
        " (1, 1, '2026-11-01 14:00:00', 1, 1, 'preliminary', 5),"
        " (2, 1, '2026-11-01 16:00:00', 1, 2, 'preliminary', 5)",
    )
    execute(
        migrated,
        "INSERT INTO participation (id, user_id, game_id, player_id, deck_id,"
        " deck_version_id, seat, victory_points, game_win) VALUES"
        " (1, 1, 1, 1, 1, 1, 1, 2.0, 1), (2, 1, 2, 1, 1, 1, 1, 1.0, 0)",
    )
    execute(
        migrated,
        "INSERT INTO tournament_deck_version (tournament_id, deck_id, user_id,"
        " deck_version_id, frozen_by_game_id) VALUES (1, 1, 1, 1, 1)",
    )
    assert foreign_key_violations(migrated) == []
    return migrated


def participation_insert(columns: str, values: str) -> str:
    """One more line in round 2, without player unless mentioned."""
    return (
        f"INSERT INTO participation (user_id, game_id, {columns})"
        f" VALUES (1, 2, {values})"
    )


def tournament_version_insert(values: str) -> str:
    return (
        "INSERT INTO tournament_deck_version (tournament_id, deck_id, user_id,"
        f" deck_version_id, frozen_by_game_id) VALUES ({values})"
    )


@pytest.mark.parametrize(
    ("statement", "refused_by"),
    [
        pytest.param(
            "UPDATE deck SET archetype = 'Stealth bleed' WHERE id = 2",
            "CHECK",
            id="archétype de deck hors des six",
        ),
        pytest.param(
            participation_insert("seat, opponent_deck_archetype", "3, 'aggro'"),
            "CHECK",
            id="archétype adverse hors des six",
        ),
        pytest.param(
            participation_insert("seat, deck_version_id", "3, 1"),
            "CHECK",
            id="version sans deck",
        ),
        pytest.param(
            participation_insert("seat, deck_id, deck_version_id", "3, 2, 1"),
            "FOREIGN KEY",
            id="version d'un autre deck",
        ),
        pytest.param(
            participation_insert("seat, deck_id, deck_version_id", "3, 1, 3"),
            "FOREIGN KEY",
            id="version d'un autre compte",
        ),
        pytest.param(
            participation_insert("seat, opponent_clan_id", "3, 99"),
            "FOREIGN KEY",
            id="clan inconnu",
        ),
        pytest.param(
            "INSERT INTO deck_version (user_id, deck_id, number) VALUES (1, 1, 1)",
            "UNIQUE",
            id="numéro de version déjà pris",
        ),
        pytest.param(
            "INSERT INTO deck_version (user_id, deck_id, number) VALUES (1, 1, 0)",
            "CHECK",
            id="numéro de version nul",
        ),
        pytest.param(
            "INSERT INTO deck_version (user_id, deck_id, number) VALUES (2, 1, 2)",
            "FOREIGN KEY",
            id="version du deck d'un autre compte",
        ),
        pytest.param(
            "INSERT INTO deck_version_card (deck_version_id, card_id, quantity)"
            " VALUES (2, 2, 0)",
            "CHECK",
            id="quantité nulle dans une version",
        ),
        pytest.param(
            tournament_version_insert("1, 1, 1, 1, 2"),
            "UNIQUE",
            id="deux versions d'un deck dans un tournoi",
        ),
        pytest.param(
            tournament_version_insert("1, 2, 1, 1, 2"),
            "FOREIGN KEY",
            id="version de tournoi qui n'est pas celle du deck",
        ),
        pytest.param(
            "DELETE FROM game WHERE id = 1",
            "FOREIGN KEY",
            id="suppression de la partie qui a figé",
        ),
    ],
)
def test_head_enforces_the_version_and_opponent_rules(
    versioned, statement, refused_by
):
    assert refused_by in refusal(versioned, statement)


def test_head_accepts_unnamed_opponents_with_their_deck(versioned):
    """P6: several lines without player at the same table, with an opponent deck; the
    uniqueness (`game_id`, `player_id`) does not compare NULLs.
    """
    engine = create_app_engine(url_for(versioned))
    try:
        with engine.begin() as connection:
            connection.execute(
                text(
                    participation_insert(
                        "seat, opponent_deck_name, opponent_deck_archetype,"
                        " opponent_clan_id",
                        "2, 'Banu bleed', 'bleed', 1",
                    )
                )
            )
            connection.execute(
                text(
                    participation_insert("seat, opponent_deck_archetype", "5, 'wall'")
                )
            )
    finally:
        engine.dispose()
    assert (
        scalar(versioned, "SELECT COUNT(*) FROM participation WHERE player_id IS NULL")
        == 2
    )


def test_head_drops_the_cards_of_a_deleted_version(versioned):
    """A version is not erased in practice; if it is, its cards go with it."""
    engine = create_app_engine(url_for(versioned))
    try:
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM deck_version WHERE id = 2"))
    finally:
        engine.dispose()
    assert (
        scalar(
            versioned,
            "SELECT COUNT(*) FROM deck_version_card WHERE deck_version_id = 2",
        )
        == 0
    )


def test_head_never_gives_a_deleted_version_identifier_again(versioned):
    execute(versioned, "DELETE FROM deck_version WHERE id = 3")
    execute(
        versioned,
        "INSERT INTO deck_version (user_id, deck_id, number) VALUES (2, 3, 1)",
    )
    assert scalar(versioned, "SELECT MAX(id) FROM deck_version") == 4


# --- Downgrade, round trip, offline ----------------------------------------


def test_downgrade_restores_the_r12_ddl_and_every_row(empty_db):
    """To the character for the DDL; the archetype goes back to text in its converted
    form, without loss.
    """
    migrated_r12_with_practice(empty_db)
    ddl_before = schema_text(empty_db)
    rows_before = lot8_rows(empty_db)

    alembic(empty_db, "upgrade", VERSIONS_REVISION)
    alembic(empty_db, "downgrade", REQUIREMENT_REVISION)

    assert schema_text(empty_db) == ddl_before
    assert lot8_rows(empty_db) == rows_before
    assert rows(empty_db, ARCHETYPES_BY_DECK) == CONVERTED_ARCHETYPES
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


@pytest.mark.parametrize(
    ("statement", "label"),
    [
        pytest.param(
            "INSERT INTO deck_version (user_id, deck_id, number) VALUES (1, 1, 1)",
            "deck_version: 1",
            id="une version",
        ),
        pytest.param(
            "UPDATE participation SET opponent_deck_name = 'Ministry' WHERE id = 2",
            "participation with an opponent deck: 1",
            id="un nom de deck adverse",
        ),
        pytest.param(
            "UPDATE participation SET opponent_clan_id = 1 WHERE id = 3",
            "participation with an opponent deck: 1",
            id="un clan adverse",
        ),
        pytest.param(
            "UPDATE participation SET player_id = NULL WHERE id = 3",
            "participation without a player: 1",
            id="une ligne sans joueur",
        ),
    ],
)
def test_downgrading_the_versions_revision_refuses_lot8_data(
    empty_db, statement, label
):
    migrated_r12_with_practice(empty_db)
    alembic(empty_db, "upgrade", VERSIONS_REVISION)
    execute(empty_db, statement)
    ddl_before = schema_text(empty_db)

    result = alembic(empty_db, "downgrade", REQUIREMENT_REVISION, check=False)

    assert result.returncode != 0
    assert label in result.stdout + result.stderr
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == VERSIONS_REVISION
    )
    assert schema_text(empty_db) == ddl_before


def test_the_versions_revision_round_trip_is_identical(empty_db):
    migrated_r12_with_practice(empty_db)
    alembic(empty_db, "upgrade", VERSIONS_REVISION)
    ddl = schema_text(empty_db)
    data = {**lot8_rows(empty_db), "archetype": rows(empty_db, ARCHETYPES_BY_DECK)}

    alembic(empty_db, "downgrade", REQUIREMENT_REVISION)
    alembic(empty_db, "upgrade", VERSIONS_REVISION)

    assert schema_text(empty_db) == ddl
    assert {
        **lot8_rows(empty_db),
        "archetype": rows(empty_db, ARCHETYPES_BY_DECK),
    } == data


def test_the_versions_revision_upgrade_renders_offline(empty_db):
    """The guard is skipped; the script calls `fold_text`, which the application
    registers on each SQLite connection.
    """
    up = alembic(
        empty_db, "upgrade", f"{REQUIREMENT_REVISION}:{VERSIONS_REVISION}", "--sql"
    )
    for table in ("deck", "participation"):
        assert f"ALTER TABLE {table} RENAME TO {table}{VERSIONS_SUFFIX}" in up.stdout
    for table in LOT8_TABLES:
        assert f"CREATE TABLE {table} " in up.stdout
    assert up.stdout.count("PRIMARY KEY AUTOINCREMENT") == 1
    assert "NULLIF(fold_text(trim(archetype)), '')" in up.stdout
    assert not empty_db.exists()


def test_the_versions_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{VERSIONS_REVISION}:{REQUIREMENT_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 9: VDB link on the deck (R14)
# --------------------------------------------------------------------------


def every_row(db_path: Path) -> dict[str, list[tuple]]:
    """All the rows of all the tables, sorted by their representation (NULLs sit next to
    integers, and some tables have no `rowid`).
    """
    return {
        table: sorted(rows(db_path, f"SELECT * FROM {table}"), key=repr)
        for table in sorted(table_names(db_path) - {"alembic_version"})
    }


def deck_column_names(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(deck)")]


def populated_at_r13(db_path: Path) -> None:
    """The populated database of the R13 tests (practice, decks of two accounts),
    upgraded to R13.
    """
    migrated_r12_with_practice(db_path)
    alembic(db_path, "upgrade", VERSIONS_REVISION)


def test_head_adds_a_nullable_vdb_deck_id_to_the_deck(migrated):
    column = next(
        row for row in rows(migrated, "PRAGMA table_info(deck)")
        if row[1] == "vdb_deck_id"
    )
    # (cid, name, type, notnull, dflt_value, pk)
    assert column[2:] == ("VARCHAR(64)", 0, None, 0)


def test_the_vdb_link_revision_adds_no_table_and_no_index(empty_db):
    """Neither index nor uniqueness (A6): the server never looks a deck up by this
    field, and two decks linked to the same VDB deck remain possible.
    """
    alembic(empty_db, "upgrade", VERSIONS_REVISION)
    tables = table_names(empty_db)
    indexes = rows(empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'")

    alembic(empty_db, "upgrade", VDB_LINK_REVISION)

    assert table_names(empty_db) == tables == TABLES_BEFORE_LOT13
    assert rows(
        empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'"
    ) == indexes
    execute(
        empty_db,
        "INSERT INTO deck (id, user_id, name, discriminator, status, vdb_deck_id)"
        " VALUES (1, 1, 'A', '0001', 'draft', '4fc0ee5e9'),"
        " (2, 1, 'B', '0001', 'draft', '4fc0ee5e9')",
    )
    linked = "SELECT COUNT(*) FROM deck WHERE vdb_deck_id IS NOT NULL"
    assert scalar(empty_db, linked) == 2


def test_upgrade_keeps_every_row_of_a_populated_base(empty_db):
    """No conversion: all the tables come out identical, and the column is born empty on
    each deck.
    """
    populated_at_r13(empty_db)
    before = every_row(empty_db)
    columns_before = deck_column_names(empty_db)

    alembic(empty_db, "upgrade", VDB_LINK_REVISION)

    assert deck_column_names(empty_db) == [*columns_before, "vdb_deck_id"]
    after = every_row(empty_db)
    assert {table: lines for table, lines in after.items() if table != "deck"} == {
        table: lines for table, lines in before.items() if table != "deck"
    }
    assert sorted((line[:-1] for line in after["deck"]), key=repr) == before["deck"]
    assert {line[-1] for line in after["deck"]} == {None}
    assert len(before["deck"]) >= 4
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_downgrade_without_a_linked_deck_drops_the_column_and_keeps_every_row(
    empty_db,
):
    populated_at_r13(empty_db)
    before = every_row(empty_db)
    columns_before = deck_column_names(empty_db)
    alembic(empty_db, "upgrade", VDB_LINK_REVISION)

    alembic(empty_db, "downgrade", VERSIONS_REVISION)

    assert deck_column_names(empty_db) == columns_before
    assert every_row(empty_db) == before
    assert foreign_key_violations(empty_db) == []
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == VERSIONS_REVISION
    )


def test_downgrade_refuses_a_linked_deck_before_any_change(empty_db):
    """The link is user data: nothing would rebuild it after a new upgrade. The
    downgrade stops and names the linked decks, and them alone.
    """
    populated_at_r13(empty_db)
    alembic(empty_db, "upgrade", VDB_LINK_REVISION)
    execute(empty_db, "UPDATE deck SET vdb_deck_id = 'SV5:PCaine' WHERE id = 3")
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", VERSIONS_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert "1 deck(s) linked to VDB" in output
    assert "Vote Tremere#0001 (deck 3, VDB SV5:PCaine)" in output
    assert "Wall Ventrue" not in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == VDB_LINK_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_the_vdb_link_refusal_lists_ten_decks_then_counts_the_rest(empty_db):
    alembic(empty_db, "upgrade", VDB_LINK_REVISION)
    values = ", ".join(
        f"({n}, 1, 'Deck {n:02d}', '0001', 'draft', 'id{n:02d}')" for n in range(1, 13)
    )
    execute(
        empty_db,
        "INSERT INTO deck (id, user_id, name, discriminator, status, vdb_deck_id)"
        f" VALUES {values}",
    )

    result = alembic(empty_db, "downgrade", VERSIONS_REVISION, check=False)

    output = result.stdout + result.stderr
    assert "12 deck(s) linked to VDB" in output
    assert "Deck 10#0001 (deck 10, VDB id10)" in output
    assert "Deck 11#0001" not in output
    assert "and 2 more" in output


def test_the_vdb_link_revision_round_trip_keeps_the_ddl_and_the_rows(empty_db):
    populated_at_r13(empty_db)
    alembic(empty_db, "upgrade", VDB_LINK_REVISION)
    ddl = schema_text(empty_db)
    data = every_row(empty_db)

    alembic(empty_db, "downgrade", VERSIONS_REVISION)
    alembic(empty_db, "upgrade", VDB_LINK_REVISION)

    assert schema_text(empty_db) == ddl
    assert every_row(empty_db) == data


def test_the_vdb_link_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db, "upgrade", f"{VERSIONS_REVISION}:{VDB_LINK_REVISION}", "--sql"
    )
    assert "ALTER TABLE deck ADD COLUMN vdb_deck_id VARCHAR(64)" in up.stdout
    assert "CREATE TABLE" not in up.stdout
    assert not empty_db.exists()


def test_the_vdb_link_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{VDB_LINK_REVISION}:{VERSIONS_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 12: device and last use of sessions (R15)
# --------------------------------------------------------------------------


def session_column_names(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(auth_session)")]


def populated_at_r14_with_sessions(db_path: Path) -> None:
    """The populated database of the R13 and R14 tests, upgraded to R14, with a session
    opened for each of its two accounts.
    """
    populated_at_r13(db_path)
    alembic(db_path, "upgrade", VDB_LINK_REVISION)
    accounts = [
        row[0] for row in rows(db_path, "SELECT id FROM user_account ORDER BY id")
    ]
    assert len(accounts) >= 2
    values = ", ".join(
        f"({n}, {account}, '{n:064x}', '2026-11-17 20:00:00', '2026-12-01 20:00:00')"
        for n, account in enumerate(accounts, start=1)
    )
    execute(
        db_path,
        "INSERT INTO auth_session (id, user_id, token_hash, created_at, expires_at)"
        f" VALUES {values}",
    )


def test_head_adds_the_device_and_the_last_use_to_the_sessions(migrated):
    columns = {
        row[1]: row[2:] for row in rows(migrated, "PRAGMA table_info(auth_session)")
    }
    # (type, notnull, dflt_value, pk)
    assert columns["user_agent"] == ("VARCHAR(256)", 0, None, 0)
    assert columns["last_used_at"] == ("DATETIME", 0, None, 0)
    assert session_column_names(migrated)[-2:] == ["user_agent", "last_used_at"]


def test_the_session_device_revision_adds_no_table_and_no_index(empty_db):
    """The server never looks a session up by device nor by last use: no index."""
    alembic(empty_db, "upgrade", VDB_LINK_REVISION)
    tables = table_names(empty_db)
    indexes = rows(empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'")

    alembic(empty_db, "upgrade", SESSION_DEVICE_REVISION)

    assert table_names(empty_db) == tables == TABLES_BEFORE_LOT13
    assert rows(
        empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'"
    ) == indexes


def test_upgrade_keeps_every_row_and_open_sessions_start_empty(empty_db):
    """No conversion: the sessions already open keep their expiry and receive two empty
    columns ("unknown device", last use read as the creation).
    """
    populated_at_r14_with_sessions(empty_db)
    before = every_row(empty_db)
    columns_before = session_column_names(empty_db)

    alembic(empty_db, "upgrade", SESSION_DEVICE_REVISION)

    assert session_column_names(empty_db) == [
        *columns_before,
        "user_agent",
        "last_used_at",
    ]
    after = every_row(empty_db)
    others = {table for table in after if table != "auth_session"}
    assert {table: after[table] for table in others} == {
        table: before[table] for table in others
    }
    assert sorted((line[:-2] for line in after["auth_session"]), key=repr) == before[
        "auth_session"
    ]
    assert {line[-2:] for line in after["auth_session"]} == {(None, None)}
    assert len(before["auth_session"]) >= 2
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_head_still_refuses_a_session_that_expires_before_it_starts(migrated):
    execute(
        migrated,
        "INSERT INTO auth_session (user_id, token_hash, created_at, expires_at,"
        " user_agent, last_used_at) VALUES (1, 'a', '2026-11-18 10:00:00',"
        " '2026-12-02 10:00:00', 'Mozilla/5.0', '2026-11-19 10:00:00')",
    )
    with pytest.raises(Exception, match="CHECK constraint failed"):
        execute(
            migrated,
            "INSERT INTO auth_session (user_id, token_hash, created_at, expires_at)"
            " VALUES (1, 'b', '2026-11-18 10:00:00', '2026-11-18 10:00:00')",
        )


def test_downgrade_drops_both_columns_without_guard_and_keeps_every_row(empty_db):
    """Without guard: neither the device nor the last use are user entries. The sessions
    stay valid, until their current expiry.
    """
    populated_at_r14_with_sessions(empty_db)
    before = every_row(empty_db)
    columns_before = session_column_names(empty_db)
    alembic(empty_db, "upgrade", SESSION_DEVICE_REVISION)
    execute(
        empty_db,
        "UPDATE auth_session SET user_agent = 'Mozilla/5.0 (Linux; Android 15)',"
        " last_used_at = '2026-11-18 08:00:00'",
    )

    alembic(empty_db, "downgrade", VDB_LINK_REVISION)

    assert session_column_names(empty_db) == columns_before
    assert every_row(empty_db) == before
    assert foreign_key_violations(empty_db) == []
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == VDB_LINK_REVISION
    )


def test_the_session_device_revision_round_trip_keeps_the_ddl_and_the_rows(
    empty_db,
):
    populated_at_r14_with_sessions(empty_db)
    alembic(empty_db, "upgrade", SESSION_DEVICE_REVISION)
    ddl = schema_text(empty_db)
    data = every_row(empty_db)

    alembic(empty_db, "downgrade", VDB_LINK_REVISION)
    alembic(empty_db, "upgrade", SESSION_DEVICE_REVISION)

    assert schema_text(empty_db) == ddl
    assert every_row(empty_db) == data


def test_the_session_device_revision_renders_offline_in_both_directions(empty_db):
    up = alembic(
        empty_db,
        "upgrade",
        f"{VDB_LINK_REVISION}:{SESSION_DEVICE_REVISION}",
        "--sql",
    )
    assert "ALTER TABLE auth_session ADD COLUMN user_agent VARCHAR(256)" in up.stdout
    assert "ALTER TABLE auth_session ADD COLUMN last_used_at DATETIME" in up.stdout
    assert "CREATE TABLE" not in up.stdout

    down = alembic(
        empty_db,
        "downgrade",
        f"{SESSION_DEVICE_REVISION}:{VDB_LINK_REVISION}",
        "--sql",
    )
    assert "ALTER TABLE auth_session DROP COLUMN last_used_at" in down.stdout
    assert "ALTER TABLE auth_session DROP COLUMN user_agent" in down.stdout
    assert "CREATE TABLE" not in down.stdout
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 13: public links to a decklist (R16)
# --------------------------------------------------------------------------

SHARE_INSERT = (
    "INSERT INTO deck_share (id, user_id, deck_id, token, kind, show_notes,"
    " frozen_name, frozen_archetype, frozen_notes, deck_version_id) VALUES {}"
)


def share_insert(values: str) -> str:
    return SHARE_INSERT.format(f"({values})")


@pytest.fixture
def shared(versioned) -> Path:
    """The head of `versioned`, with three links of account 1: a live one of deck 1, a
    frozen one of the current list of deck 2, a frozen one of version 1 of deck 1,
    and the copied list of the two frozen ones.
    """
    execute(
        versioned,
        SHARE_INSERT.format(
            "(1, 1, 1, 'aB3x_9pQ', 'live', 0, NULL, NULL, NULL, NULL),"
            " (2, 1, 2, 'Zz_00000', 'frozen', 1, 'Wall', 'wall', 'Notes', NULL),"
            " (3, 1, 1, '________', 'frozen', 0, 'Banu Princes', 'vote', NULL, 1)"
        ),
    )
    execute(
        versioned,
        "INSERT INTO deck_share_card (deck_share_id, card_id, quantity)"
        " VALUES (2, 1, 4), (3, 1, 12), (3, 2, 60)",
    )
    assert foreign_key_violations(versioned) == []
    return versioned


def test_head_creates_the_two_share_tables_with_their_named_checks(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        checks = {
            table: {check["name"] for check in inspector.get_check_constraints(table)}
            for table in LOT13_TABLES
        }
        uniques = inspector.get_unique_constraints("deck_share")
        indexes = inspector.get_indexes("deck_share")
    finally:
        engine.dispose()
    assert checks == {
        "deck_share": {
            "ck_deck_share_token_format",
            "ck_deck_share_frozen_fields_match_kind",
            "ck_deck_share_deck_share_kind",
            "ck_deck_share_deck_archetype",
        },
        "deck_share_card": {"ck_deck_share_card_quantity_positive"},
    }
    assert [(u["name"], u["column_names"]) for u in uniques] == [
        ("uq_deck_share_token", ["token"])
    ]
    assert [(i["name"], i["column_names"]) for i in indexes] == [
        ("ix_deck_share_user_id_deck_id", ["user_id", "deck_id"])
    ]


def _bad_share(values: str, refused_by: str, label: str):
    return pytest.param(share_insert(values), refused_by, id=label)


@pytest.mark.parametrize(
    ("statement", "refused_by"),
    [
        _bad_share(
            "9, 1, 1, 'aB3x_9p', 'live', 0, NULL, NULL, NULL, NULL",
            "ck_deck_share_token_format",
            "jeton de sept caractères",
        ),
        _bad_share(
            "9, 1, 1, 'aB3x_9pQQ', 'live', 0, NULL, NULL, NULL, NULL",
            "ck_deck_share_token_format",
            "jeton de neuf caractères",
        ),
        _bad_share(
            "9, 1, 1, 'aB3x-9pQ', 'live', 0, NULL, NULL, NULL, NULL",
            "ck_deck_share_token_format",
            "tiret dans le jeton",
        ),
        _bad_share(
            "9, 1, 1, 'aB3x_9pé', 'live', 0, NULL, NULL, NULL, NULL",
            "ck_deck_share_token_format",
            "lettre accentuée dans le jeton",
        ),
        _bad_share(
            "9, 1, 1, 'aB3x_9pQ', 'live', 0, NULL, NULL, NULL, NULL",
            "UNIQUE",
            "jeton déjà pris",
        ),
        _bad_share(
            "9, 1, 1, 'Nouveau1', 'shared', 0, NULL, NULL, NULL, NULL",
            # The CHECK of kinds, or that of frozen fields, declared before it.
            "CHECK constraint failed: ck_deck_share_",
            "genre inconnu",
        ),
        _bad_share(
            "9, 1, 1, 'Nouveau1', 'live', 0, 'Nom', NULL, NULL, NULL",
            "ck_deck_share_frozen_fields_match_kind",
            "vivant avec un nom copié",
        ),
        _bad_share(
            "9, 1, 1, 'Nouveau1', 'live', 0, NULL, NULL, NULL, 1",
            "ck_deck_share_frozen_fields_match_kind",
            "vivant avec une version",
        ),
        _bad_share(
            "9, 1, 1, 'Nouveau1', 'frozen', 0, NULL, NULL, NULL, NULL",
            "ck_deck_share_frozen_fields_match_kind",
            "figé sans nom copié",
        ),
        _bad_share(
            "9, 1, 1, 'Nouveau1', 'frozen', 0, 'Nom', 'stealth', NULL, NULL",
            "ck_deck_share_deck_archetype",
            "archétype hors des six",
        ),
        _bad_share(
            "9, 1, 3, 'Nouveau1', 'live', 0, NULL, NULL, NULL, NULL",
            "FOREIGN KEY",
            "deck d'un autre compte",
        ),
        _bad_share(
            "9, 1, 1, 'Nouveau1', 'frozen', 0, 'Nom', NULL, NULL, 2",
            "FOREIGN KEY",
            "version d'un autre deck",
        ),
        pytest.param(
            "INSERT INTO deck_share_card (deck_share_id, card_id, quantity)"
            " VALUES (2, 2, 0)",
            "ck_deck_share_card_quantity_positive",
            id="quantité nulle",
        ),
        pytest.param(
            "INSERT INTO deck_share_card (deck_share_id, card_id, quantity)"
            " VALUES (2, 999, 1)",
            "FOREIGN KEY",
            id="carte inconnue",
        ),
    ],
)
def test_head_enforces_the_share_rules(shared, statement, refused_by):
    assert refused_by in refusal(shared, statement)


def test_head_drops_the_cards_of_a_purged_share(shared):
    engine = create_app_engine(url_for(shared))
    try:
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM deck_share WHERE id = 3"))
    finally:
        engine.dispose()
    assert rows(
        shared, "SELECT deck_share_id, card_id FROM deck_share_card ORDER BY 1, 2"
    ) == [(2, 1)]


def test_head_never_gives_a_purged_share_identifier_again(shared):
    execute(shared, "DELETE FROM deck_share WHERE id = 3")
    execute(
        shared,
        share_insert("NULL, 1, 1, 'Nouveau1', 'live', 0, NULL, NULL, NULL, NULL"),
    )
    assert scalar(shared, "SELECT MAX(id) FROM deck_share") == 4


def test_head_keeps_the_frozen_share_of_a_deleted_deck(shared):
    """A deck is only deleted softly: the frozen one keeps its key (P5)."""
    execute(
        shared,
        "UPDATE deck SET deleted_at = '2026-11-20 10:00:00', inventory_id = NULL"
        " WHERE id = 2",
    )
    assert foreign_key_violations(shared) == []
    assert scalar(shared, "SELECT COUNT(*) FROM deck_share WHERE deck_id = 2") == 1


def populated_at_r15(db_path: Path) -> None:
    """The populated database of the R13 to R15 tests, upgraded to R15."""
    populated_at_r14_with_sessions(db_path)
    alembic(db_path, "upgrade", SESSION_DEVICE_REVISION)


def test_upgrade_keeps_every_row_and_adds_two_empty_tables(empty_db):
    """No conversion: all the tables come out identical, DDL included, and the two
    tables of the lot are born empty.
    """
    populated_at_r15(empty_db)
    before = every_row(empty_db)
    ddl_before = schema_text(empty_db)

    alembic(empty_db, "upgrade", SHARES_REVISION)

    after = every_row(empty_db)
    assert table_names(empty_db) == TABLES_AT_R16
    assert {t: lines for t, lines in after.items() if t not in LOT13_TABLES} == before
    assert after["deck_share"] == after["deck_share_card"] == []
    assert [
        row
        for row in schema_text(empty_db)
        if row[2] not in LOT13_TABLES and row[1] != "sqlite_sequence"
    ] == ddl_before
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_downgrade_without_a_share_drops_both_tables_and_keeps_every_row(empty_db):
    populated_at_r15(empty_db)
    before = every_row(empty_db)
    ddl_before = schema_text(empty_db)
    alembic(empty_db, "upgrade", SHARES_REVISION)

    alembic(empty_db, "downgrade", SESSION_DEVICE_REVISION)

    assert table_names(empty_db) == TABLES_BEFORE_LOT13
    assert every_row(empty_db) == before
    assert schema_text(empty_db) == ddl_before
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == SESSION_DEVICE_REVISION
    )


def test_downgrade_refuses_a_share_before_any_change(empty_db):
    """A link is a user entry, perhaps already sent: the downgrade stops and counts the
    links, before any change.
    """
    populated_at_r15(empty_db)
    alembic(empty_db, "upgrade", SHARES_REVISION)
    execute(
        empty_db,
        SHARE_INSERT.format(
            "(1, 1, 3, 'aB3x_9pQ', 'live', 0, NULL, NULL, NULL, NULL),"
            " (2, 1, 3, 'Zz_00000', 'frozen', 0, 'Figé', NULL, NULL, NULL)"
        ),
    )
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", SESSION_DEVICE_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert "2 public link(s)" in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == SHARES_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_the_shares_revision_round_trip_keeps_the_ddl_and_the_rows(empty_db):
    populated_at_r15(empty_db)
    alembic(empty_db, "upgrade", SHARES_REVISION)
    ddl = schema_text(empty_db)
    data = every_row(empty_db)

    alembic(empty_db, "downgrade", SESSION_DEVICE_REVISION)
    alembic(empty_db, "upgrade", SHARES_REVISION)

    assert schema_text(empty_db) == ddl
    assert every_row(empty_db) == data


def test_the_shares_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db, "upgrade", f"{SESSION_DEVICE_REVISION}:{SHARES_REVISION}", "--sql"
    )
    assert "CREATE TABLE deck_share (" in up.stdout
    assert "id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT" in up.stdout
    assert "CREATE TABLE deck_share_card (" in up.stdout
    assert "CREATE INDEX ix_deck_share_user_id_deck_id" in up.stdout
    assert "ALTER TABLE" not in up.stdout
    assert not empty_db.exists()


def test_the_shares_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{SHARES_REVISION}:{SESSION_DEVICE_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Tournament report lot: tournament reports (R17)
# --------------------------------------------------------------------------

REPORT_INSERT = (
    "INSERT INTO tournament_report (id, user_id, tournament_id, token,"
    " include_opponent_notes, show_previous_versions) VALUES {}"
)


def populated_at_r16(db_path: Path) -> None:
    """The populated database of the R13 to R16 tests, upgraded to R16, with a
    tournament of account 1 (id 9001).
    """
    populated_at_r15(db_path)
    alembic(db_path, "upgrade", SHARES_REVISION)
    execute(
        db_path,
        "INSERT INTO tournament (id, user_id, name, start_date, format, deck_policy,"
        " event_tier, created_at, updated_at) VALUES (9001, 1, 'Coupe', '2026-11-14',"
        " 'constructed', 'mono', 'standard', '2026-11-14 10:00:00',"
        " '2026-11-14 10:00:00')",
    )


def test_head_creates_the_two_report_tables_with_their_named_checks(migrated):
    engine = create_engine(url_for(migrated))
    try:
        inspector = inspect(engine)
        checks = {
            table: {check["name"] for check in inspector.get_check_constraints(table)}
            for table in REPORT_TABLES
        }
    finally:
        engine.dispose()
    assert checks == {
        "tournament_report": {"ck_tournament_report_token_format"},
        "tournament_report_version": {"ck_tournament_report_version_number_positive"},
    }


@pytest.fixture
def reported(empty_db) -> Path:
    """The populated database, upgraded to R17, with tournament 9001 of account 1."""
    populated_at_r16(empty_db)
    alembic(empty_db, "upgrade", REPORTS_REVISION)
    return empty_db


@pytest.mark.parametrize("token", ["NULL", "'aB3x_9pQ'"])
def test_head_accepts_a_report_without_or_with_a_token(reported, token):
    execute(reported, REPORT_INSERT.format(f"(1, 1, 9001, {token}, 0, 0)"))
    assert foreign_key_violations(reported) == []


@pytest.mark.parametrize("token", ["'court'", "'aB3x-9pQ'"])
def test_head_refuses_a_malformed_report_token(reported, token):
    message = refusal(reported, REPORT_INSERT.format(f"(1, 1, 9001, {token}, 0, 0)"))
    assert "ck_tournament_report_token_format" in message


def test_head_allows_one_report_per_tournament_and_cascades_its_versions(reported):
    execute(reported, REPORT_INSERT.format("(1, 1, 9001, NULL, 0, 0)"))
    assert "UNIQUE" in refusal(
        reported, REPORT_INSERT.format("(2, 1, 9001, NULL, 0, 0)")
    )
    execute(
        reported,
        "INSERT INTO tournament_report_version (report_id, number, snapshot)"
        " VALUES (1, 1, '{}'), (1, 2, '{}')",
    )
    assert "ck_tournament_report_version_number_positive" in refusal(
        reported,
        "INSERT INTO tournament_report_version (report_id, number, snapshot)"
        " VALUES (1, 0, '{}')",
    )
    engine = create_app_engine(url_for(reported))
    try:
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM tournament_report WHERE id = 1"))
    finally:
        engine.dispose()
    assert scalar(reported, "SELECT COUNT(*) FROM tournament_report_version") == 0


def test_head_refuses_a_report_on_the_tournament_of_another_account(reported):
    message = refusal(reported, REPORT_INSERT.format("(1, 999, 9001, NULL, 0, 0)"))
    assert "FOREIGN KEY" in message


def test_upgrade_to_reports_keeps_every_row_and_adds_two_empty_tables(empty_db):
    populated_at_r16(empty_db)
    before = every_row(empty_db)
    ddl_before = schema_text(empty_db)

    alembic(empty_db, "upgrade", REPORTS_REVISION)

    after = every_row(empty_db)
    assert table_names(empty_db) == TABLES_AT_R19
    assert {t: lines for t, lines in after.items() if t not in REPORT_TABLES} == before
    assert after["tournament_report"] == after["tournament_report_version"] == []
    assert [
        row
        for row in schema_text(empty_db)
        if row[2] not in REPORT_TABLES and row[1] != "sqlite_sequence"
    ] == ddl_before
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_downgrade_without_a_report_drops_both_tables_and_keeps_every_row(empty_db):
    populated_at_r16(empty_db)
    before = every_row(empty_db)
    ddl_before = schema_text(empty_db)
    alembic(empty_db, "upgrade", REPORTS_REVISION)

    alembic(empty_db, "downgrade", SHARES_REVISION)

    assert table_names(empty_db) == TABLES_AT_R16
    assert every_row(empty_db) == before
    assert schema_text(empty_db) == ddl_before


def test_downgrade_refuses_a_report_before_any_change(reported):
    execute(reported, REPORT_INSERT.format("(1, 1, 9001, NULL, 0, 0)"))
    ddl_before = schema_text(reported)
    data_before = every_row(reported)

    result = alembic(reported, "downgrade", SHARES_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert "1 tournament report(s)" in output
    assert schema_text(reported) == ddl_before
    assert every_row(reported) == data_before


def test_the_reports_revision_round_trip_keeps_the_ddl_and_the_rows(reported):
    ddl = schema_text(reported)
    data = every_row(reported)

    alembic(reported, "downgrade", SHARES_REVISION)
    alembic(reported, "upgrade", REPORTS_REVISION)

    assert schema_text(reported) == ddl
    assert every_row(reported) == data


def test_the_reports_revision_upgrade_renders_offline(empty_db):
    up = alembic(empty_db, "upgrade", f"{SHARES_REVISION}:{REPORTS_REVISION}", "--sql")
    assert "CREATE TABLE tournament_report (" in up.stdout
    assert "CREATE TABLE tournament_report_version (" in up.stdout
    assert "CREATE INDEX ix_tournament_report_user_id" in up.stdout
    assert "ALTER TABLE" not in up.stdout
    assert not empty_db.exists()


def test_the_reports_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{REPORTS_REVISION}:{SHARES_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# v1.2.2: my table notes in the report (R18)
# --------------------------------------------------------------------------


def report_column_names(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(tournament_report)")]


def populated_at_r17(db_path: Path) -> None:
    """The populated database of the R13 to R17 tests, upgraded to R17, with two reports
    on two tournaments of account 1 (one shared, the other with the notes on
    opponents) and one version each.
    """
    populated_at_r16(db_path)
    alembic(db_path, "upgrade", REPORTS_REVISION)
    execute(
        db_path,
        "INSERT INTO tournament (id, user_id, name, start_date, format, deck_policy,"
        " event_tier, created_at, updated_at) VALUES (9002, 1, 'Ligue', '2026-11-21',"
        " 'constructed', 'mono', 'standard', '2026-11-21 10:00:00',"
        " '2026-11-21 10:00:00')",
    )
    execute(
        db_path,
        REPORT_INSERT.format(
            "(1, 1, 9001, 'aB3x_9pQ', 0, 1), (2, 1, 9002, NULL, 1, 0)"
        ),
    )
    execute(
        db_path,
        "INSERT INTO tournament_report_version (report_id, number, snapshot)"
        " VALUES (1, 1, '{}'), (2, 1, '[]')",
    )


def test_head_adds_include_my_notes_true_by_default(migrated):
    column = next(
        row
        for row in rows(migrated, "PRAGMA table_info(tournament_report)")
        if row[1] == "include_my_notes"
    )
    # (cid, name, type, notnull, dflt_value, pk)
    assert column[2:] == ("BOOLEAN", 1, "1", 0)


def test_the_my_notes_revision_adds_no_table_and_no_index(empty_db):
    alembic(empty_db, "upgrade", REPORTS_REVISION)
    tables = table_names(empty_db)
    indexes = rows(empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'")

    alembic(empty_db, "upgrade", MY_NOTES_REVISION)

    assert table_names(empty_db) == tables == TABLES_AT_R19
    assert rows(
        empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'"
    ) == indexes


def test_upgrade_to_my_notes_keeps_every_row_and_checks_the_box_everywhere(empty_db):
    """No conversion: all the tables come out identical, and each existing report has
    the box ticked, which it already showed.
    """
    populated_at_r17(empty_db)
    before = every_row(empty_db)
    columns_before = report_column_names(empty_db)

    alembic(empty_db, "upgrade", MY_NOTES_REVISION)

    assert report_column_names(empty_db) == [*columns_before, "include_my_notes"]
    after = every_row(empty_db)
    assert {t: lines for t, lines in after.items() if t != "tournament_report"} == {
        t: lines for t, lines in before.items() if t != "tournament_report"
    }
    reports = after["tournament_report"]
    assert sorted((line[:-1] for line in reports), key=repr) == before[
        "tournament_report"
    ]
    assert len(reports) == 2
    assert {line[-1] for line in reports} == {1}
    assert len(before["deck"]) >= 4
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_head_takes_the_default_and_refuses_a_null_setting(empty_db):
    populated_at_r16(empty_db)
    alembic(empty_db, "upgrade", MY_NOTES_REVISION)
    execute(empty_db, REPORT_INSERT.format("(1, 1, 9001, NULL, 0, 0)"))
    assert scalar(empty_db, "SELECT include_my_notes FROM tournament_report") == 1
    assert "NOT NULL" in refusal(
        empty_db, "UPDATE tournament_report SET include_my_notes = NULL"
    )


def test_downgrade_with_every_box_checked_drops_the_column_and_keeps_every_row(
    empty_db,
):
    populated_at_r17(empty_db)
    before = every_row(empty_db)
    ddl_before = schema_text(empty_db)
    alembic(empty_db, "upgrade", MY_NOTES_REVISION)

    alembic(empty_db, "downgrade", REPORTS_REVISION)

    assert every_row(empty_db) == before
    assert schema_text(empty_db) == ddl_before
    assert foreign_key_violations(empty_db) == []
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == REPORTS_REVISION
    )


def test_downgrade_refuses_an_unchecked_box_before_any_change(empty_db):
    """The unticked box is a user choice: a new upgrade would render it ticked. The
    downgrade stops and counts the reports.
    """
    populated_at_r17(empty_db)
    alembic(empty_db, "upgrade", MY_NOTES_REVISION)
    execute(empty_db, "UPDATE tournament_report SET include_my_notes = 0 WHERE id = 2")
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", REPORTS_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert "1 report(s) exclude the table notes" in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == MY_NOTES_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_the_my_notes_revision_round_trip_keeps_the_ddl_and_the_rows(empty_db):
    populated_at_r17(empty_db)
    alembic(empty_db, "upgrade", MY_NOTES_REVISION)
    ddl = schema_text(empty_db)
    data = every_row(empty_db)

    alembic(empty_db, "downgrade", REPORTS_REVISION)
    alembic(empty_db, "upgrade", MY_NOTES_REVISION)

    assert schema_text(empty_db) == ddl
    assert every_row(empty_db) == data


def test_the_my_notes_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db, "upgrade", f"{REPORTS_REVISION}:{MY_NOTES_REVISION}", "--sql"
    )
    assert (
        "ALTER TABLE tournament_report ADD COLUMN include_my_notes BOOLEAN"
        " DEFAULT 1 NOT NULL" in up.stdout
    )
    assert "CREATE TABLE" not in up.stdout
    assert not empty_db.exists()


def test_the_my_notes_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{MY_NOTES_REVISION}:{REPORTS_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# v1.2.2: display name of the account (R19)
# --------------------------------------------------------------------------


def account_column_names(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(user_account)")]


def populated_at_r18(db_path: Path) -> None:
    """The populated database of the R13 to R18 tests, upgraded to R18: two accounts,
    their sessions, decks, games, links and two reports.
    """
    populated_at_r17(db_path)
    alembic(db_path, "upgrade", MY_NOTES_REVISION)


def test_head_adds_a_nullable_display_name_to_the_account(migrated):
    columns = {
        row[1]: row[2:] for row in rows(migrated, "PRAGMA table_info(user_account)")
    }
    # (type, notnull, dflt_value, pk)
    assert columns["display_name"] == ("VARCHAR(64)", 0, None, 0)
    # `locale` and `card_language` (R24), then `scan_sharing` (R25) come after it.
    assert account_column_names(migrated)[-4:] == [
        "display_name",
        "locale",
        "card_language",
        "scan_sharing",
    ]
    assert scalar(migrated, "SELECT display_name FROM user_account") is None


def test_the_display_name_revision_adds_no_table_and_no_index(empty_db):
    alembic(empty_db, "upgrade", MY_NOTES_REVISION)
    tables = table_names(empty_db)
    indexes = rows(empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'")

    alembic(empty_db, "upgrade", DISPLAY_NAME_REVISION)

    assert table_names(empty_db) == tables == TABLES_AT_R19
    assert rows(
        empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'"
    ) == indexes


def test_upgrade_to_display_name_keeps_every_row_and_names_nobody(empty_db):
    """No conversion: all the tables come out identical, and each existing account stays
    without a display name.
    """
    populated_at_r18(empty_db)
    before = every_row(empty_db)
    columns_before = account_column_names(empty_db)

    alembic(empty_db, "upgrade", DISPLAY_NAME_REVISION)

    assert account_column_names(empty_db) == [*columns_before, "display_name"]
    after = every_row(empty_db)
    assert {t: lines for t, lines in after.items() if t != "user_account"} == {
        t: lines for t, lines in before.items() if t != "user_account"
    }
    accounts = after["user_account"]
    assert sorted((line[:-1] for line in accounts), key=repr) == before[
        "user_account"
    ]
    assert len(accounts) >= 2
    assert {line[-1] for line in accounts} == {None}
    assert len(before["tournament_report"]) == 2
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_downgrade_without_any_name_drops_the_column_and_keeps_every_row(empty_db):
    populated_at_r18(empty_db)
    before = every_row(empty_db)
    ddl_before = schema_text(empty_db)
    alembic(empty_db, "upgrade", DISPLAY_NAME_REVISION)

    alembic(empty_db, "downgrade", MY_NOTES_REVISION)

    assert every_row(empty_db) == before
    assert schema_text(empty_db) == ddl_before
    assert foreign_key_violations(empty_db) == []
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == MY_NOTES_REVISION
    )


def test_downgrade_refuses_a_display_name_before_any_change(empty_db):
    """The name is a user entry: a new upgrade would not give it back. The downgrade
    stops and counts the named accounts.
    """
    populated_at_r18(empty_db)
    alembic(empty_db, "upgrade", DISPLAY_NAME_REVISION)
    execute(empty_db, "UPDATE user_account SET display_name = 'Martin' WHERE id = 1")
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", MY_NOTES_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert "1 account(s) have a display name" in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == DISPLAY_NAME_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_the_display_name_revision_round_trip_keeps_the_ddl_and_the_rows(empty_db):
    populated_at_r18(empty_db)
    alembic(empty_db, "upgrade", DISPLAY_NAME_REVISION)
    ddl = schema_text(empty_db)
    data = every_row(empty_db)

    alembic(empty_db, "downgrade", MY_NOTES_REVISION)
    alembic(empty_db, "upgrade", DISPLAY_NAME_REVISION)

    assert schema_text(empty_db) == ddl
    assert every_row(empty_db) == data


def test_the_display_name_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db, "upgrade", f"{MY_NOTES_REVISION}:{DISPLAY_NAME_REVISION}", "--sql"
    )
    assert (
        "ALTER TABLE user_account ADD COLUMN display_name VARCHAR(64)" in up.stdout
    )
    assert "CREATE TABLE" not in up.stdout
    assert not empty_db.exists()


def test_the_display_name_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{DISPLAY_NAME_REVISION}:{MY_NOTES_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 14: collection storages (R20)
# --------------------------------------------------------------------------

INVENTORY_INSERT = (
    "INSERT INTO inventory (id, user_id, name, kind, icon, color, notes) VALUES {}"
)
# `inventory` without its timestamps, set by `CURRENT_TIMESTAMP` on upgrade.
INVENTORY_ROWS = "SELECT id, user_id, name, kind, icon, color, notes FROM inventory"


def populated_at_r19(db_path: Path) -> None:
    """A collection and decks of two accounts, and a journal, upgraded to R19.

    The starting state of Lot 6 (three entries, a live deck consuming them, an
    all-proxy line, a deleted deck and its frozen list, an applied creation and a
    refusal in the journal) goes through R9 to R19; added to it are an archived deck
    of account 1, a second account with its entry, deck and line, and a Lot 7
    operation in the journal.
    """
    alembic(db_path, "upgrade", LOT4B_REVISION)
    seed_the_state_before_the_accounts(db_path)
    alembic(db_path, "upgrade", DISPLAY_NAME_REVISION)
    add_account(db_path)
    execute(
        db_path,
        "INSERT INTO card_copy (user_id, card_id, language_code, card_set_id,"
        " quantity_owned, notes) VALUES (2, 1, 'EN', 1, 2, 'Classeur bleu')",
    )
    execute(
        db_path,
        "INSERT INTO deck (id, user_id, name, discriminator, status, archived_at)"
        " VALUES (3, 1, 'Rangé', '0002', 'draft', '2026-11-01 10:00:00'),"
        " (10, 2, 'Compte deux', '0001', 'active', NULL)",
    )
    execute(
        db_path,
        "INSERT INTO deck_card (deck_id, user_id, card_id, language_code,"
        " card_set_id, quantity, proxy_quantity) VALUES"
        " (3, 1, 2, 'EN', 2, 1, 0), (10, 2, 1, 'EN', 1, 2, 0)",
    )
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-lot7",
            operation_type="player.create",
            client_ref="ref-joueur",
            resource_kind="player",
            deck_id=None,
            player_id=42,
        ),
    )
    assert foreign_key_violations(db_path) == []


def availabilities_by_inventory(db_path: Path) -> list[tuple]:
    """The availability of each entry at R20 (A4): owned minus real allocated by the
    live decks of the account that draw from its storage.
    """
    return rows(
        db_path,
        "SELECT cc.user_id, cc.card_id, cc.language_code, cc.card_set_id,"
        " cc.quantity_owned - COALESCE((SELECT SUM(dc.quantity - dc.proxy_quantity)"
        "   FROM deck_card dc JOIN deck d ON d.id = dc.deck_id"
        "   WHERE d.inventory_id = cc.inventory_id AND d.user_id = cc.user_id"
        "   AND dc.card_id = cc.card_id AND dc.language_code = cc.language_code"
        "   AND dc.card_set_id = cc.card_set_id), 0)"
        " FROM card_copy cc ORDER BY 1, 2, 3, 4",
    )


def availabilities_by_account(db_path: Path) -> list[tuple]:
    """The same at R19: per account only."""
    return rows(
        db_path,
        "SELECT cc.user_id, cc.card_id, cc.language_code, cc.card_set_id,"
        " cc.quantity_owned - COALESCE((SELECT SUM(dc.quantity - dc.proxy_quantity)"
        "   FROM deck_card dc JOIN deck d ON d.id = dc.deck_id"
        "   WHERE d.deleted_at IS NULL AND d.user_id = cc.user_id"
        "   AND dc.card_id = cc.card_id AND dc.language_code = cc.language_code"
        "   AND dc.card_set_id = cc.card_set_id), 0)"
        " FROM card_copy cc ORDER BY 1, 2, 3, 4",
    )


def unsorted_of(db_path: Path) -> dict[int, int]:
    return dict(
        rows(db_path, "SELECT user_id, id FROM inventory WHERE kind = 'unsorted'")
    )


@pytest.fixture
def ranged(migrated) -> Path:
    """The head, with a second account and its "Non rangé" (id 2), a binder of account 1
    (id 5) and a printing to file entries under.
    """
    add_account(migrated)
    execute(
        migrated,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option, trifle)"
        " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)",
    )
    execute(migrated, "INSERT INTO card_set (id, abbrev) VALUES (1, 'FN')")
    execute(
        migrated,
        "INSERT INTO card_printing (id, card_id, card_set_id) VALUES (1, 1, 1)",
    )
    execute(
        migrated,
        INVENTORY_INSERT.format(
            "(5, 1, 'Échanges', 'binder', 'notebook', 'violet', NULL)"
        ),
    )
    return migrated


def test_head_creates_the_inventory_table_with_its_rules(migrated):
    sql = scalar(migrated, "SELECT sql FROM sqlite_master WHERE name = 'inventory'")
    assert "PRIMARY KEY AUTOINCREMENT" in sql
    for name in (
        "uq_inventory_user_id_name",
        "uq_inventory_id_user_id",
        "ck_inventory_inventory_kind",
        "ck_inventory_inventory_icon",
        "ck_inventory_inventory_color",
        "ck_inventory_icon_iff_not_unsorted",
        "ck_inventory_color_iff_not_unsorted",
        "fk_inventory_user_id_user_account",
    ):
        assert name in sql, name
    index = scalar(
        migrated, "SELECT sql FROM sqlite_master WHERE name = 'ux_inventory_unsorted'"
    )
    assert "UNIQUE" in index.upper()
    assert "WHERE kind = 'unsorted'" in index


def test_head_puts_the_inventory_in_the_key_of_the_stock_and_on_the_deck(migrated):
    card_copy = scalar(
        migrated, "SELECT sql FROM sqlite_master WHERE name = 'card_copy'"
    )
    assert (
        "PRIMARY KEY (user_id, inventory_id, card_id, language_code, card_set_id)"
        in card_copy
    )
    assert "fk_card_copy_inventory_id_user_id_inventory" in card_copy
    deck = scalar(migrated, "SELECT sql FROM sqlite_master WHERE name = 'deck'")
    assert "ck_deck_inventory_iff_not_deleted" in deck
    assert "fk_deck_inventory_id_user_id_inventory" in deck
    index = scalar(
        migrated,
        "SELECT sql FROM sqlite_master WHERE name = 'ix_deck_user_id_inventory_id'",
    )
    assert "(user_id, inventory_id)" in index
    journal_columns = [
        row[1] for row in rows(migrated, "PRAGMA table_info(sync_operation)")
    ]
    # Lot 14b (R22): `loan_id` after `inventory_id`.
    assert journal_columns[-4:] == [
        "inventory_id",
        "loan_id",
        "recorded_at",
        "processed_at",
    ]


def _bad_inventory(values: str, refused_by: str, label: str):
    return pytest.param(INVENTORY_INSERT.format(values), refused_by, id=label)


@pytest.mark.parametrize(
    "statement,refused_by",
    [
        _bad_inventory(
            "(9, 1, 'Second', 'unsorted', NULL, NULL, NULL)",
            "UNIQUE",
            "deux-non-ranges",
        ),
        _bad_inventory(
            "(9, 1, 'Échanges', 'box', 'package', 'red', NULL)", "UNIQUE", "nom-pris"
        ),
        _bad_inventory(
            "(9, 1, 'Sous le lit', 'unsorted', 'cube', NULL, NULL)",
            "ck_inventory_icon_iff_not_unsorted",
            "non-range-avec-pictogramme",
        ),
        _bad_inventory(
            "(9, 1, 'Boîte', 'box', NULL, 'red', NULL)",
            "ck_inventory_icon_iff_not_unsorted",
            "boite-sans-pictogramme",
        ),
        _bad_inventory(
            "(9, 1, 'Boîte', 'box', 'package', NULL, NULL)",
            "ck_inventory_color_iff_not_unsorted",
            "boite-sans-couleur",
        ),
        _bad_inventory(
            "(9, 1, 'Boîte', 'box', 'bat', 'red', NULL)",
            "ck_inventory_inventory_icon",
            "pictogramme-inconnu",
        ),
        _bad_inventory(
            "(9, 1, 'Boîte', 'box', 'package', '#ff0000', NULL)",
            "ck_inventory_inventory_color",
            "couleur-inconnue",
        ),
        _bad_inventory(
            "(9, 1, 'Pochette', 'sleeve', 'package', 'red', NULL)",
            "ck_inventory_inventory_kind",
            "genre-inconnu",
        ),
        pytest.param(
            "INSERT INTO card_copy (user_id, inventory_id, card_id, language_code,"
            " card_set_id, quantity_owned) VALUES (2, 5, 1, 'EN', 1, 1)",
            "FOREIGN KEY",
            id="entree-dans-le-rangement-d-un-autre-compte",
        ),
        pytest.param(
            "INSERT INTO deck (id, user_id, name, discriminator, status, inventory_id)"
            " VALUES (9, 2, 'Emprunt', '0001', 'draft', 5)",
            "FOREIGN KEY",
            id="deck-dans-le-rangement-d-un-autre-compte",
        ),
        pytest.param(
            "INSERT INTO deck (id, user_id, name, discriminator, status)"
            " VALUES (9, 1, 'Sans rangement', '0001', 'draft')",
            "ck_deck_inventory_iff_not_deleted",
            id="deck-vivant-sans-rangement",
        ),
        pytest.param(
            "INSERT INTO deck (id, user_id, name, discriminator, status, deleted_at,"
            " inventory_id) VALUES (9, 1, 'Supprimé', '0001', 'draft',"
            " '2026-11-01 10:00:00', 1)",
            "ck_deck_inventory_iff_not_deleted",
            id="deck-supprime-avec-rangement",
        ),
    ],
)
def test_head_enforces_the_inventory_rules(ranged, statement, refused_by):
    assert refused_by in refusal(ranged, statement)


def test_head_lets_two_accounts_and_two_inventories_hold_the_same_entry(ranged):
    execute(
        ranged,
        "INSERT INTO card_copy (user_id, inventory_id, card_id, language_code,"
        " card_set_id, quantity_owned) VALUES"
        " (1, 1, 1, 'EN', 1, 1), (1, 5, 1, 'EN', 1, 2), (2, 2, 1, 'EN', 1, 3)",
    )
    assert scalar(ranged, "SELECT SUM(quantity_owned) FROM card_copy") == 6
    assert "UNIQUE" in refusal(
        ranged,
        "INSERT INTO card_copy (user_id, inventory_id, card_id, language_code,"
        " card_set_id, quantity_owned) VALUES (1, 5, 1, 'EN', 1, 9)",
    )


def test_head_never_gives_a_deleted_inventory_identifier_again(ranged):
    execute(ranged, "DELETE FROM inventory WHERE id = 5")
    execute(
        ranged,
        "INSERT INTO inventory (user_id, name, kind, icon, color)"
        " VALUES (1, 'Boîte', 'box', 'package', 'red')",
    )
    assert scalar(ranged, "SELECT MAX(id) FROM inventory") == 6


def test_head_journal_accepts_the_lot14_types_and_kind(migrated):
    lot14_types = (
        "inventory.create",
        "inventory.update",
        "inventory.delete",
        "stock.transfer",
    )
    for index, operation_type in enumerate(lot14_types):
        kind = "card_copy" if operation_type == "stock.transfer" else "inventory"
        insert_sync_row(
            migrated,
            **applied_row(
                operation_id=f"op-{index}",
                operation_type=operation_type,
                resource_kind=kind,
                deck_id=None,
                inventory_id=7,
            ),
        )
    assert scalar(migrated, "SELECT COUNT(*) FROM sync_operation") == 4
    assert "ck_sync_operation_sync_operation_type" in refusal(
        migrated,
        "INSERT INTO sync_operation (user_id, operation_id, batch_id, operation_type,"
        " request_hash, status, resource_kind, recorded_at, processed_at) VALUES"
        " (1, 'x', 'b', 'inventory.move', 'h', 'applied', 'inventory',"
        " '2026-11-29', '2026-11-29')",
    )


def test_upgrade_puts_everything_in_unsorted_without_loss(empty_db):
    """The conversion of R20 (A8): one "Non rangé" per account, each entry filed in that
    of its account, each live deck (archived included) drawing from it, each deleted
    deck without storage, the journal copied, and the availability of each entry
    unchanged.
    """
    populated_at_r19(empty_db)
    before = every_row(empty_db)
    available = availabilities_by_account(empty_db)
    stock_before = rows(
        empty_db,
        "SELECT user_id, card_id, language_code, card_set_id, quantity_owned, notes"
        " FROM card_copy ORDER BY 1, 2, 3, 4",
    )

    alembic(empty_db, "upgrade", INVENTORIES_REVISION)

    unsorted = unsorted_of(empty_db)
    assert sorted(unsorted) == [1, 2]
    assert rows(empty_db, INVENTORY_ROWS + " ORDER BY id") == [
        (unsorted[1], 1, "Non rangé", "unsorted", None, None, None),
        (unsorted[2], 2, "Non rangé", "unsorted", None, None, None),
    ]
    stock_after = rows(
        empty_db,
        "SELECT user_id, inventory_id, card_id, language_code, card_set_id,"
        " quantity_owned, notes FROM card_copy ORDER BY 1, 3, 4, 5",
    )
    assert [(user, *rest) for user, _, *rest in stock_after] == stock_before
    assert {(user, inventory) for user, inventory, *_ in stock_after} == {
        (1, unsorted[1]),
        (2, unsorted[2]),
    }
    assert len(stock_before) == 4

    decks = rows(
        empty_db, "SELECT id, user_id, deleted_at, inventory_id FROM deck ORDER BY id"
    )
    assert decks == [
        (1, 1, None, unsorted[1]),
        (2, 1, "2026-09-01 10:00:00", None),
        (3, 1, None, unsorted[1]),
        (10, 2, None, unsorted[2]),
    ]
    after = every_row(empty_db)
    deck_without_inventory = sorted(
        rows(
            empty_db,
            "SELECT id, user_id, name, discriminator, created_on, status, archetype,"
            " notes, proxy_allowed, archived_at, deleted_at, created_at, updated_at,"
            " vdb_deck_id FROM deck",
        ),
        key=repr,
    )
    assert deck_without_inventory == before["deck"]
    journal_without_inventory = sorted(
        (line[:-3] + line[-2:] for line in after["sync_operation"]), key=repr
    )
    assert journal_without_inventory == before["sync_operation"]
    assert {line[-3] for line in after["sync_operation"]} == {None}
    unchanged = set(before) - {"card_copy", "deck", "sync_operation"}
    assert {table: after[table] for table in unchanged} == {
        table: before[table] for table in unchanged
    }
    assert availabilities_by_inventory(empty_db) == available
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_downgrade_with_nothing_but_unsorted_restores_r19(empty_db):
    populated_at_r19(empty_db)
    before = every_row(empty_db)
    ddl_before = schema_text(empty_db)
    alembic(empty_db, "upgrade", INVENTORIES_REVISION)

    alembic(empty_db, "downgrade", DISPLAY_NAME_REVISION)

    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == before
    assert foreign_key_violations(empty_db) == []
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == DISPLAY_NAME_REVISION
    )


def _use_a_binder(db_path: Path) -> None:
    execute(
        db_path,
        INVENTORY_INSERT.format(
            "(50, 1, 'Échanges', 'binder', 'notebook', 'red', NULL)"
        ),
    )


def _range_an_entry_in_the_binder(db_path: Path) -> None:
    _use_a_binder(db_path)
    execute(
        db_path,
        "INSERT INTO card_copy (user_id, inventory_id, card_id, language_code,"
        " card_set_id, quantity_owned) VALUES (1, 50, 1, 'EN', 1, 1)",
    )


def _journal_an_inventory_creation(db_path: Path) -> None:
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-classeur",
            operation_type="inventory.create",
            client_ref="ref-classeur",
            resource_kind="inventory",
            deck_id=None,
            inventory_id=50,
        ),
    )


def _journal_a_deleted_binder(db_path: Path) -> None:
    """An entry transferred into a binder deleted since: only the trace in the journal
    remains.
    """
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-versement",
            operation_type="stock.upsert",
            resource_kind="card_copy",
            deck_id=None,
            card_id=1,
            language_code="EN",
            card_set_id=1,
            inventory_id=999,
        ),
    )


def _annotate_unsorted(db_path: Path) -> None:
    execute(
        db_path, "UPDATE inventory SET notes = 'Boîte à chaussures' WHERE user_id = 1"
    )


@pytest.mark.parametrize(
    "use,label",
    [
        (_use_a_binder, 'storage(s) other than "Non rangé": 1'),
        (
            _range_an_entry_in_the_binder,
            'collection entry(ies) outside "Non rangé": 1',
        ),
        (_journal_an_inventory_creation, "storage operation(s) in the journal: 1"),
        (_journal_a_deleted_binder, "storage operation(s) in the journal: 1"),
        (_annotate_unsorted, 'annotated "Non rangé": 1'),
    ],
    ids=[
        "classeur",
        "entree-rangee",
        "creation-au-journal",
        "classeur-supprime",
        "note",
    ],
)
def test_downgrade_refuses_inventory_use_before_any_change(empty_db, use, label):
    populated_at_r19(empty_db)
    alembic(empty_db, "upgrade", INVENTORIES_REVISION)
    use(empty_db)
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", DISPLAY_NAME_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert label in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == INVENTORIES_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_downgrade_refuses_a_deck_drawing_from_another_inventory(empty_db):
    populated_at_r19(empty_db)
    alembic(empty_db, "upgrade", INVENTORIES_REVISION)
    _use_a_binder(empty_db)
    execute(empty_db, "UPDATE deck SET inventory_id = 50 WHERE id = 1")

    result = alembic(empty_db, "downgrade", DISPLAY_NAME_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert 'deck(s) drawing from elsewhere than "Non rangé": 1' in output


def test_the_inventories_revision_round_trip_keeps_the_ddl_and_the_rows(empty_db):
    populated_at_r19(empty_db)
    alembic(empty_db, "upgrade", INVENTORIES_REVISION)
    ddl = schema_text(empty_db)
    data = every_row(empty_db)
    inventories = rows(empty_db, INVENTORY_ROWS + " ORDER BY id")

    alembic(empty_db, "downgrade", DISPLAY_NAME_REVISION)
    alembic(empty_db, "upgrade", INVENTORIES_REVISION)

    assert schema_text(empty_db) == ddl
    assert rows(empty_db, INVENTORY_ROWS + " ORDER BY id") == inventories
    assert {
        table: lines for table, lines in every_row(empty_db).items()
        if table != "inventory"
    } == {table: lines for table, lines in data.items() if table != "inventory"}


def test_the_inventories_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db,
        "upgrade",
        f"{DISPLAY_NAME_REVISION}:{INVENTORIES_REVISION}",
        "--sql",
    )
    assert "CREATE TABLE inventory" in up.stdout
    assert "INSERT INTO inventory (user_id, name, kind)" in up.stdout
    assert "card_copy_avant_af86e280b054" in up.stdout
    assert "deck_avant_af86e280b054" in up.stdout
    assert "sync_operation_avant_af86e280b054" in up.stdout
    assert not empty_db.exists()


def test_the_inventories_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{INVENTORIES_REVISION}:{DISPLAY_NAME_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R21: changing the printing of a deck line (Lot 18, A1)
# --------------------------------------------------------------------------


def _journal_a_reprint(db_path: Path) -> None:
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-impression",
            operation_type="deck_card.reprint",
            resource_kind="deck_card",
            deck_id=1,
            card_id=1,
            language_code="FR",
            card_set_id=1,
        ),
    )


def test_head_journal_accepts_the_reprint_type(migrated):
    _journal_a_reprint(migrated)
    assert (
        scalar(migrated, "SELECT operation_type FROM sync_operation")
        == "deck_card.reprint"
    )
    assert "ck_sync_operation_sync_operation_type" in refusal(
        migrated,
        "INSERT INTO sync_operation (user_id, operation_id, batch_id, operation_type,"
        " request_hash, status, resource_kind, recorded_at, processed_at) VALUES"
        " (1, 'x', 'b', 'deck_card.move', 'h', 'applied', 'deck_card',"
        " '2026-12-12', '2026-12-12')",
    )


def test_the_reprint_revision_copies_the_journal_and_restores_r20_exactly(empty_db):
    """Upgrade then downgrade without journalled printing change: the R20 journal comes
    back to the character, its rows identical, and the next upgrade gives the head
    DDL again.
    """
    alembic(empty_db, "upgrade", INVENTORIES_REVISION)
    insert_sync_row(
        empty_db,
        **applied_row(
            operation_id="op-transfert",
            operation_type="stock.transfer",
            resource_kind="card_copy",
            deck_id=None,
            inventory_id=7,
        ),
    )
    ddl_r20 = schema_text(empty_db)
    rows_r20 = every_row(empty_db)

    alembic(empty_db, "upgrade", REPRINT_REVISION)
    ddl_head = schema_text(empty_db)
    assert every_row(empty_db) == rows_r20
    assert ddl_head != ddl_r20

    alembic(empty_db, "downgrade", INVENTORIES_REVISION)
    assert schema_text(empty_db) == ddl_r20
    assert every_row(empty_db) == rows_r20

    alembic(empty_db, "upgrade", REPRINT_REVISION)
    assert schema_text(empty_db) == ddl_head
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


def test_the_reprint_revision_downgrade_refuses_a_journaled_reprint(empty_db):
    alembic(empty_db, "upgrade", REPRINT_REVISION)
    _journal_a_reprint(empty_db)
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", INVENTORIES_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert "printing change(s) in the journal: 1" in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == REPRINT_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_the_reprint_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db,
        "upgrade",
        f"{INVENTORIES_REVISION}:{REPRINT_REVISION}",
        "--sql",
    )
    assert "sync_operation_avant_c18e5a7d3f20" in up.stdout
    assert "'deck_card.reprint'" in up.stdout
    assert not empty_db.exists()


def test_the_reprint_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{REPRINT_REVISION}:{INVENTORIES_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R22: card loans (Lot 14b, A1)
# --------------------------------------------------------------------------

LOAN_INSERT = (
    "INSERT INTO loan (id, user_id, direction, player_id, lent_on, due_on)"
    " VALUES ({id}, 1, '{direction}', 2, '2026-12-01', {due_on})"
)
LOAN_LINE_INSERT = (
    "INSERT INTO loan_line (id, loan_id, user_id, direction, card_id,"
    " language_code, card_set_id, quantity, inventory_id, deck_id)"
    " VALUES ({id}, {loan_id}, 1, '{direction}', 1, 'EN', 1, {quantity},"
    " {inventory_id}, {deck_id})"
)


def write_with_foreign_keys(db_path: Path, *statements: str) -> None:
    """Writes with foreign keys active, like the application."""
    engine = create_app_engine(url_for(db_path))
    try:
        with engine.begin() as connection:
            for statement in statements:
                connection.execute(text(statement))
    finally:
        engine.dispose()


def seed_a_loan_at_head(db_path: Path) -> None:
    """An outgoing loan from the legacy account to a friend: a line taken from storage
    1, one taken from deck 2, a partial return on the first.
    """
    seed_decks_at_head(db_path)
    write_with_foreign_keys(
        db_path,
        "INSERT INTO player (id, user_id, name, is_me) VALUES (2, 1, 'Ami', 0)",
        LOAN_INSERT.format(id=1, direction="out", due_on="'2026-12-20'"),
        LOAN_LINE_INSERT.format(
            id=1, loan_id=1, direction="out", quantity=2, inventory_id=1,
            deck_id="NULL",
        ),
        LOAN_LINE_INSERT.format(
            id=2, loan_id=1, direction="out", quantity=1, inventory_id="NULL",
            deck_id=2,
        ),
        "INSERT INTO loan_return (loan_line_id, returned_on, quantity)"
        " VALUES (1, '2026-12-05', 1)",
    )


def test_head_stores_a_loan_its_lines_and_its_returns(migrated):
    seed_a_loan_at_head(migrated)
    assert rows(
        migrated,
        "SELECT id, direction, player_id, lent_on, due_on FROM loan",
    ) == [(1, "out", 2, "2026-12-01", "2026-12-20")]
    assert rows(
        migrated,
        "SELECT id, direction, quantity, inventory_id, deck_id FROM loan_line"
        " ORDER BY id",
    ) == [(1, "out", 2, 1, None), (2, "out", 1, None, 2)]
    assert rows(migrated, "SELECT * FROM loan_return") == [(1, "2026-12-05", 1)]
    assert foreign_key_violations(migrated) == []


@pytest.mark.parametrize(
    ("statement", "constraint"),
    [
        (
            LOAN_INSERT.format(id=9, direction="out", due_on="'2026-11-30'"),
            "ck_loan_due_on_not_before_lent_on",
        ),
        (
            LOAN_INSERT.format(id=9, direction="lent", due_on="NULL"),
            "ck_loan_loan_direction",
        ),
        (
            LOAN_LINE_INSERT.format(
                id=9, loan_id=1, direction="out", quantity=0, inventory_id=1,
                deck_id="NULL",
            ),
            "ck_loan_line_quantity_positive",
        ),
        (
            LOAN_LINE_INSERT.format(
                id=9, loan_id=1, direction="out", quantity=1, inventory_id=1,
                deck_id=2,
            ),
            "ck_loan_line_one_source",
        ),
        (
            LOAN_LINE_INSERT.format(
                id=9, loan_id=1, direction="out", quantity=1, inventory_id="NULL",
                deck_id="NULL",
            ),
            "ck_loan_line_source_by_direction",
        ),
        (
            "INSERT INTO loan_return (loan_line_id, returned_on, quantity)"
            " VALUES (2, '2026-12-05', 0)",
            "ck_loan_return_quantity_positive",
        ),
    ],
)
def test_head_enforces_the_loan_checks(migrated, statement, constraint):
    seed_a_loan_at_head(migrated)
    assert constraint in refusal(migrated, statement)


def test_a_line_shares_the_direction_and_the_account_of_its_loan(migrated):
    """The composite key (`loan_id`, `user_id`, `direction`) to `loan`: a borrowing line
    does not attach to an outgoing loan (C1).
    """
    seed_a_loan_at_head(migrated)
    assert "FOREIGN KEY" in refusal(
        migrated,
        LOAN_LINE_INSERT.format(
            id=9, loan_id=1, direction="in", quantity=1, inventory_id="NULL",
            deck_id="NULL",
        ),
    )


def test_a_borrowed_line_never_has_an_inventory_but_may_serve_a_deck(migrated):
    """D19 (step A2): a borrowing line never has a storage, and at most the deck it
    serves in place of a proxy.
    """
    seed_a_loan_at_head(migrated)
    write_with_foreign_keys(
        migrated,
        LOAN_INSERT.format(id=2, direction="in", due_on="NULL"),
        LOAN_LINE_INSERT.format(
            id=3, loan_id=2, direction="in", quantity=1, inventory_id="NULL",
            deck_id="NULL",
        ),
        LOAN_LINE_INSERT.format(
            id=4, loan_id=2, direction="in", quantity=1, inventory_id="NULL",
            deck_id=2,
        ),
    )
    assert rows(
        migrated, "SELECT id, inventory_id, deck_id FROM loan_line WHERE loan_id = 2"
    ) == [(3, None, None), (4, None, 2)]
    assert "ck_loan_line_source_by_direction" in refusal(
        migrated,
        LOAN_LINE_INSERT.format(
            id=5, loan_id=2, direction="in", quantity=1, inventory_id=1,
            deck_id="NULL",
        ),
    )


def test_deleting_a_loan_deletes_its_lines_and_their_returns(migrated):
    seed_a_loan_at_head(migrated)
    write_with_foreign_keys(migrated, "DELETE FROM loan WHERE id = 1")
    assert scalar(migrated, "SELECT COUNT(*) FROM loan_line") == 0
    assert scalar(migrated, "SELECT COUNT(*) FROM loan_return") == 0


def test_a_loan_never_reuses_an_identifier(migrated):
    seed_a_loan_at_head(migrated)
    write_with_foreign_keys(migrated, "DELETE FROM loan WHERE id = 1")
    write_with_foreign_keys(
        migrated,
        "INSERT INTO loan (user_id, direction, player_id, lent_on)"
        " VALUES (1, 'in', 2, '2026-12-02')",
    )
    assert scalar(migrated, "SELECT id FROM loan") == 2


def _journal_a_loan(db_path: Path, operation_type: str = "loan.return") -> None:
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id=f"op-{operation_type}",
            operation_type=operation_type,
            resource_kind="loan",
            deck_id=None,
            loan_id=1,
        ),
    )


def test_head_journal_accepts_the_loan_types_and_kind(migrated):
    for operation_type in ("loan.create", "loan.update", "loan.return", "loan.delete"):
        _journal_a_loan(migrated, operation_type)
    assert rows(
        migrated,
        "SELECT DISTINCT resource_kind, loan_id FROM sync_operation",
    ) == [("loan", 1)]
    assert "ck_sync_operation_sync_operation_type" in refusal(
        migrated,
        "INSERT INTO sync_operation (user_id, operation_id, batch_id, operation_type,"
        " request_hash, status, resource_kind, recorded_at, processed_at) VALUES"
        " (1, 'x', 'b', 'loan.extend', 'h', 'applied', 'loan',"
        " '2026-12-17', '2026-12-17')",
    )


def test_the_loans_revision_copies_the_journal_and_restores_r21_exactly(empty_db):
    """Upgrade then downgrade without loan: the R21 journal comes back to the character,
    its rows identical, and the next upgrade gives the head DDL again.
    """
    alembic(empty_db, "upgrade", REPRINT_REVISION)
    _journal_a_reprint(empty_db)
    ddl_r21 = schema_text(empty_db)
    rows_r21 = every_row(empty_db)
    assert table_names(empty_db) == TABLES_AT_R21

    alembic(empty_db, "upgrade", LOANS_REVISION)
    ddl_head = schema_text(empty_db)
    assert table_names(empty_db) == TABLES_AT_R22
    assert rows(empty_db, "SELECT loan_id FROM sync_operation") == [(None,)]
    assert {
        table: lines for table, lines in every_row(empty_db).items()
        if table not in LOT14B_TABLES | {"sync_operation"}
    } == {
        table: lines for table, lines in rows_r21.items() if table != "sync_operation"
    }

    alembic(empty_db, "downgrade", REPRINT_REVISION)
    assert table_names(empty_db) == TABLES_AT_R21
    assert schema_text(empty_db) == ddl_r21
    assert every_row(empty_db) == rows_r21

    alembic(empty_db, "upgrade", LOANS_REVISION)
    assert schema_text(empty_db) == ddl_head
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


@pytest.mark.parametrize(
    ("seed", "detail"),
    [
        (seed_a_loan_at_head, "loan(s): 1"),
        (_journal_a_loan, "loan operation(s) in the journal: 1"),
    ],
)
def test_the_loans_revision_downgrade_refuses_once_loans_were_used(
    empty_db, seed, detail
):
    alembic(empty_db, "upgrade", LOANS_REVISION)
    seed(empty_db)
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", REPRINT_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert detail in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == LOANS_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_the_loans_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db,
        "upgrade",
        f"{REPRINT_REVISION}:{LOANS_REVISION}",
        "--sql",
    )
    assert "CREATE TABLE loan (" in up.stdout
    assert "CREATE TABLE loan_line (" in up.stdout
    assert "CREATE TABLE loan_return (" in up.stdout
    assert "sync_operation_avant_d4b7e2a9c615" in up.stdout
    assert "'loan.return'" in up.stdout
    assert not empty_db.exists()


def test_the_loans_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{LOANS_REVISION}:{REPRINT_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R23: tutorial progress (Lot 19, D4, A10)
# --------------------------------------------------------------------------


def _record_a_tutorial(db_path: Path) -> None:
    execute(
        db_path,
        "INSERT INTO tutorial_progress (user_id, tutorial_key, status)"
        f" VALUES ({LEGACY}, 'decouvrir-l-application', 'completed')",
    )


def _journal_a_tutorial(db_path: Path) -> None:
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-tutoriel",
            operation_type="tutorial.record",
            resource_kind="tutorial",
            deck_id=None,
        ),
    )


def test_head_creates_the_tutorial_progress_table(migrated):
    _record_a_tutorial(migrated)
    assert rows(
        migrated, "SELECT user_id, tutorial_key, status FROM tutorial_progress"
    ) == [(LEGACY, "decouvrir-l-application", "completed")]
    assert scalar(
        migrated, "SELECT created_at = updated_at FROM tutorial_progress"
    ) == 1


_KEY_FORMAT = "ck_tutorial_progress_tutorial_key_format"


@pytest.mark.parametrize(
    ("key", "status", "constraint"),
    [
        ("Majuscule", "completed", _KEY_FORMAT),
        ("", "completed", _KEY_FORMAT),
        ("x" * 65, "completed", _KEY_FORMAT),
        ("a-b", "started", "ck_tutorial_progress_tutorial_status"),
    ],
)
def test_head_tutorial_progress_checks_are_named(migrated, key, status, constraint):
    assert constraint in refusal(
        migrated,
        "INSERT INTO tutorial_progress (user_id, tutorial_key, status)"
        f" VALUES ({LEGACY}, '{key}', '{status}')",
    )


def test_head_tutorial_progress_has_one_row_per_account_and_key(migrated):
    _record_a_tutorial(migrated)
    assert "UNIQUE" in refusal(
        migrated,
        "INSERT INTO tutorial_progress (user_id, tutorial_key, status)"
        f" VALUES ({LEGACY}, 'decouvrir-l-application', 'dismissed')",
    )


def test_head_tutorial_progress_requires_an_account(migrated):
    assert "FOREIGN KEY" in refusal(
        migrated,
        "INSERT INTO tutorial_progress (user_id, tutorial_key, status)"
        " VALUES (999, 'decouvrir-l-application', 'completed')",
    )


def test_head_journal_accepts_the_tutorial_type_and_kind(migrated):
    _journal_a_tutorial(migrated)
    assert rows(
        migrated, "SELECT operation_type, resource_kind FROM sync_operation"
    ) == [("tutorial.record", "tutorial")]


def test_the_tutorials_revision_copies_the_journal_and_restores_r22_exactly(empty_db):
    """Upgrade then downgrade without data of the lot: the R22 schema comes back to the
    character, its rows identical, and the next upgrade gives the head DDL again.
    """
    alembic(empty_db, "upgrade", LOANS_REVISION)
    _journal_a_loan(empty_db)
    ddl_r22 = schema_text(empty_db)
    rows_r22 = every_row(empty_db)

    alembic(empty_db, "upgrade", TUTORIALS_REVISION)
    ddl_head = schema_text(empty_db)
    assert table_names(empty_db) == TABLES_AT_R24
    assert every_row(empty_db) == rows_r22 | {"tutorial_progress": []}
    assert ddl_head != ddl_r22

    alembic(empty_db, "downgrade", LOANS_REVISION)
    assert table_names(empty_db) == TABLES_AT_R22
    assert schema_text(empty_db) == ddl_r22
    assert every_row(empty_db) == rows_r22

    alembic(empty_db, "upgrade", TUTORIALS_REVISION)
    assert schema_text(empty_db) == ddl_head
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


@pytest.mark.parametrize(
    ("seed", "label"),
    [
        (_record_a_tutorial, "tutorial progress row(s): 1"),
        (_journal_a_tutorial, "tutorial operation(s) in the journal: 1"),
    ],
)
def test_the_tutorials_revision_downgrade_refuses_lot19_data(empty_db, seed, label):
    alembic(empty_db, "upgrade", TUTORIALS_REVISION)
    seed(empty_db)
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", LOANS_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "before any change" in output
    assert label in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == TUTORIALS_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_the_tutorials_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db,
        "upgrade",
        f"{LOANS_REVISION}:{TUTORIALS_REVISION}",
        "--sql",
    )
    assert "CREATE TABLE tutorial_progress" in up.stdout
    assert "sync_operation_avant_e5c9a1f37b24" in up.stdout
    assert "'tutorial.record'" in up.stdout
    assert not empty_db.exists()


def test_the_tutorials_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{TUTORIALS_REVISION}:{LOANS_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R24: account language and error details
# --------------------------------------------------------------------------


def _choose_a_language(db_path: Path) -> None:
    execute(db_path, f"UPDATE user_account SET locale = 'pt-BR' WHERE id = {LEGACY}")


def _choose_a_card_language(db_path: Path) -> None:
    execute(
        db_path, f"UPDATE user_account SET card_language = 'FR' WHERE id = {LEGACY}"
    )


def _journal_a_language(db_path: Path) -> None:
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-locale",
            operation_type="account.set_locale",
            resource_kind="account",
            deck_id=None,
        ),
    )


def _refused_row(**overrides) -> dict:
    return (
        applied_row(
            operation_id="op-refused",
            operation_type="venue.delete",
            status="rejected",
            resource_kind=None,
            deck_id=None,
            error_code="conflict",
            error_message="Club est encore utilisé.",
        )
        | overrides
    )


def _journal_a_reason(db_path: Path) -> None:
    insert_sync_row(
        db_path,
        **_refused_row(error_reason="venue_not_found", error_params='{"venue_id": 3}'),
    )


def populated_at_r23(db_path: Path) -> None:
    """Two accounts with their decks, games, sessions and reports, a tutorial and
    a journal holding an applied and a refused operation, at R23."""
    populated_at_r18(db_path)
    alembic(db_path, "upgrade", TUTORIALS_REVISION)
    _record_a_tutorial(db_path)
    _journal_a_tutorial(db_path)
    insert_sync_row(db_path, **_refused_row())


def test_head_adds_a_nullable_locale_to_the_account(migrated):
    columns = {
        row[1]: row[2:] for row in rows(migrated, "PRAGMA table_info(user_account)")
    }
    # (type, notnull, dflt_value, pk)
    assert columns["locale"] == ("VARCHAR(5)", 0, None, 0)
    assert scalar(migrated, "SELECT locale FROM user_account") is None
    _choose_a_language(migrated)
    assert "ck_user_account_locale" in refusal(
        migrated, "UPDATE user_account SET locale = 'it'"
    )


def test_head_adds_a_nullable_card_language_to_the_account(migrated):
    columns = {
        row[1]: row[2:] for row in rows(migrated, "PRAGMA table_info(user_account)")
    }
    assert columns["card_language"] == ("VARCHAR(8)", 0, None, 0)
    assert scalar(migrated, "SELECT card_language FROM user_account") is None
    _choose_a_card_language(migrated)
    assert foreign_key_violations(migrated) == []
    foreign_keys = rows(migrated, "PRAGMA foreign_key_list(user_account)")
    assert [row[2:5] for row in foreign_keys] == [("language", "card_language", "code")]


def test_head_journal_accepts_the_language_type_and_kind(migrated):
    _journal_a_language(migrated)
    assert rows(
        migrated, "SELECT operation_type, resource_kind FROM sync_operation"
    ) == [("account.set_locale", "account")]


@pytest.mark.parametrize(
    ("row", "constraint"),
    [
        (
            applied_row(error_reason="venue_not_found"),
            "ck_sync_operation_error_reason_only_when_rejected",
        ),
        (
            _refused_row(error_params="{}"),
            "ck_sync_operation_error_details_need_reason",
        ),
        (
            _refused_row(error_causes="[]"),
            "ck_sync_operation_error_details_need_reason",
        ),
    ],
)
def test_head_journal_keeps_error_details_on_explained_refusals(
    migrated, row, constraint
):
    with pytest.raises(Exception) as refused:
        insert_sync_row(migrated, **row)
    assert constraint in str(refused.value)


def test_the_locale_revision_keeps_every_row_and_restores_r23_exactly(empty_db):
    populated_at_r23(empty_db)
    ddl_r23 = schema_text(empty_db)
    rows_r23 = every_row(empty_db)
    assert len(rows_r23["user_account"]) >= 2
    assert len(rows_r23["sync_operation"]) >= 2

    alembic(empty_db, "upgrade", LOCALE_REVISION)

    ddl_r24 = schema_text(empty_db)
    rows_r24 = every_row(empty_db)
    changed = {"user_account", "sync_operation"}
    assert {t: r for t, r in rows_r24.items() if t not in changed} == {
        t: r for t, r in rows_r23.items() if t not in changed
    }
    assert sorted((r[:-2] for r in rows_r24["user_account"]), key=repr) == (
        rows_r23["user_account"]
    )
    assert {r[-2:] for r in rows_r24["user_account"]} == {(None, None)}
    # The three columns follow `error_message`, the ninth.
    assert sorted((r[:9] + r[12:] for r in rows_r24["sync_operation"]), key=repr) == (
        rows_r23["sync_operation"]
    )
    assert {r[9:12] for r in rows_r24["sync_operation"]} == {(None, None, None)}
    assert foreign_key_violations(empty_db) == []
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]

    alembic(empty_db, "downgrade", TUTORIALS_REVISION)
    assert schema_text(empty_db) == ddl_r23
    assert every_row(empty_db) == rows_r23

    alembic(empty_db, "upgrade", LOCALE_REVISION)
    assert schema_text(empty_db) == ddl_r24
    assert every_row(empty_db) == rows_r24


@pytest.mark.parametrize(
    ("seed", "label"),
    [
        (_choose_a_language, "account(s) with a chosen language: 1"),
        (_choose_a_card_language, "account(s) with a chosen language: 1"),
        (_journal_a_language, "language operation(s) in the journal: 1"),
        (_journal_a_reason, "refusal(s) with a reason in the journal: 1"),
    ],
)
def test_the_locale_revision_downgrade_refuses_to_lose_data(empty_db, seed, label):
    alembic(empty_db, "upgrade", LOCALE_REVISION)
    seed(empty_db)
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", TUTORIALS_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "stopped before any change" in output
    assert label in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version") == LOCALE_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert every_row(empty_db) == data_before


def test_the_locale_revision_upgrade_renders_offline(empty_db):
    up = alembic(
        empty_db, "upgrade", f"{TUTORIALS_REVISION}:{LOCALE_REVISION}", "--sql"
    )
    assert "ADD COLUMN locale VARCHAR(5) CONSTRAINT ck_user_account_locale" in up.stdout
    assert "ADD COLUMN card_language VARCHAR(8)" in up.stdout
    assert "sync_operation_before_a7d3c1e94b60" in up.stdout
    assert not empty_db.exists()


def test_the_locale_revision_downgrade_does_not_render_offline(empty_db):
    result = alembic(
        empty_db,
        "downgrade",
        f"{LOCALE_REVISION}:{TUTORIALS_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0
    assert "does not render offline" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R25: card scan, sharing choice and `tester` role (Lot 22)
# --------------------------------------------------------------------------

SCAN_INSERT = (
    "INSERT INTO scan (user_id, id, taken_at, closed_at, draw, card_ids, set_sure,"
    " bytes) VALUES (1, 's1', '2027-01-01', {closed}, {draw}, '[]', 0, {size})"
)
STUDY_PHOTO_INSERT = (
    "INSERT INTO study_photo (id, source, beta, card_id, conditions, note, outcome,"
    " sha256, bytes) VALUES ('p1', '{source}', 0, 1, '[]', '', {outcome}, 'x', {size})"
)


def _add_a_card(db_path: Path) -> None:
    execute(
        db_path,
        "INSERT INTO card (id, vekn_id, name, category, advanced, burn_option, trifle)"
        " VALUES (1, 1, 'X', 'crypt', 0, 0, 0)",
    )


def _add_a_study_photo(db_path: Path) -> None:
    _add_a_card(db_path)
    execute(
        db_path, STUDY_PHOTO_INSERT.format(source="study", outcome="NULL", size=10)
    )


def _handle_a_scan(db_path: Path) -> None:
    """Emptied or not, a handled scan keeps its card from being added twice."""
    execute(db_path, SCAN_INSERT.format(closed="'2027-01-02'", draw=0, size=0))


def _name_a_tester(db_path: Path) -> None:
    execute(db_path, f"UPDATE user_account SET role = 'tester' WHERE id = {LEGACY}")


def _refuse_sharing(db_path: Path) -> None:
    execute(db_path, f"UPDATE user_account SET scan_sharing = 0 WHERE id = {LEGACY}")


def _journal_a_scan(db_path: Path) -> None:
    insert_sync_row(
        db_path,
        **applied_row(
            operation_id="op-scan",
            operation_type="scan.confirm",
            resource_kind="scan",
            deck_id=None,
        ),
    )


def test_head_journal_accepts_the_scan_types_and_kind(migrated):
    _journal_a_scan(migrated)
    for index, name in enumerate(("scan.delete", "account.set_scan_sharing")):
        insert_sync_row(
            migrated,
            **applied_row(
                operation_id=f"op-{index}",
                operation_type=name,
                resource_kind="scan",
                deck_id=None,
            ),
        )
    assert scalar(migrated, "SELECT COUNT(*) FROM sync_operation") == 3


def test_head_keeps_the_rules_of_the_rebuilt_account(migrated):
    _name_a_tester(migrated)
    for assignment, constraint in (
        ("role = 'owner'", "ck_user_account_user_role"),
        ("locale = 'it'", "ck_user_account_locale"),
        ("card_language = 'ZZ'", "FOREIGN KEY"),
    ):
        statement = f"UPDATE user_account SET {assignment}"
        assert constraint in refusal(migrated, statement)


@pytest.mark.parametrize(
    ("closed", "draw", "size", "constraint"),
    [
        ("NULL", 0.5, 0, "ck_scan_bytes_iff_open"),
        ("'2027-01-02'", 0.5, 10, "ck_scan_bytes_iff_open"),
        ("NULL", 1, 10, "ck_scan_draw_range"),
    ],
)
def test_head_scan_checks_are_named(migrated, closed, draw, size, constraint):
    # R27 makes `sure` mandatory, and the insert dates from R25.
    statement = SCAN_INSERT.format(closed=closed, draw=draw, size=size)
    statement = statement.replace("set_sure,", "set_sure, sure,")
    statement = statement.replace("'[]', 0,", "'[]', 0, 0,")
    assert constraint in refusal(migrated, statement)


@pytest.mark.parametrize(
    ("source", "outcome", "size", "constraint"),
    [
        ("other", "NULL", 10, "ck_study_photo_study_photo_source"),
        ("study", "'validated'", 10, "ck_study_photo_outcome_iff_user_submitted"),
        ("user-submitted", "NULL", 10, "ck_study_photo_outcome_iff_user_submitted"),
        ("user-submitted", "'other'", 10, "ck_study_photo_scan_outcome"),
        ("study", "NULL", 0, "ck_study_photo_bytes_positive"),
    ],
)
def test_head_study_photo_checks_are_named(migrated, source, outcome, size, constraint):
    _add_a_card(migrated)
    statement = STUDY_PHOTO_INSERT.format(source=source, outcome=outcome, size=size)
    assert constraint in refusal(migrated, statement)


def _unquoted(schema: list[tuple]) -> list[tuple]:
    return [(*row[:-1], (row[-1] or "").replace('"', "")) for row in schema]


def test_the_scan_revision_keeps_every_row_and_restores_r24(empty_db):
    """`user_account` and the journal are rebuilt: their rows, and those that point at
    them, stay.

    On the way down, the DDL comes back to the character, but for the quotes SQLite puts
    around a renamed table. The downgrade of R24 depends on it: it drops
    `card_language`, which needs its foreign key on the column itself.
    """
    populated_at_r23(empty_db)
    alembic(empty_db, "upgrade", LOCALE_REVISION)
    _choose_a_language(empty_db)
    _choose_a_card_language(empty_db)
    insert_sync_row(
        empty_db,
        **_refused_row(operation_id="op-reason", error_reason="venue_not_found"),
    )
    ddl_r24 = _unquoted(schema_text(empty_db))
    rows_r24 = every_row(empty_db)

    alembic(empty_db, "upgrade", SCAN_REVISION)
    ddl_r25 = schema_text(empty_db)
    rows_r25 = every_row(empty_db)
    assert table_names(empty_db) == TABLES_AT_R25
    accounts = rows_r25.pop("user_account")
    assert sorted((row[:-1] for row in accounts), key=repr) == rows_r24["user_account"]
    assert {row[-1] for row in accounts} == {None}
    expected = {t: r for t, r in rows_r24.items() if t != "user_account"}
    assert rows_r25 == expected | {"scan": [], "study_photo": []}
    assert foreign_key_violations(empty_db) == []

    alembic(empty_db, "downgrade", LOCALE_REVISION)
    assert table_names(empty_db) == TABLES_AT_R24
    assert _unquoted(schema_text(empty_db)) == ddl_r24
    assert every_row(empty_db) == rows_r24

    alembic(empty_db, "upgrade", SCAN_REVISION)
    assert schema_text(empty_db) == ddl_r25
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


@pytest.mark.parametrize(
    ("seed", "label"),
    [
        (_handle_a_scan, "scan(s): 1"),
        (_add_a_study_photo, "study photo(s): 1"),
        (_name_a_tester, "tester account(s): 1"),
        (_refuse_sharing, "answer(s) about sharing: 1"),
        (_journal_a_scan, "scan operation(s) in the journal: 1"),
    ],
)
def test_the_scan_revision_downgrade_refuses_to_lose_data(migrated, seed, label):
    alembic(migrated, "downgrade", SCAN_REVISION)
    seed(migrated)
    ddl_before = schema_text(migrated)
    data_before = every_row(migrated)

    result = alembic(migrated, "downgrade", LOCALE_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "stopped before any change" in output
    assert label in output
    assert schema_text(migrated) == ddl_before
    assert every_row(migrated) == data_before


def test_the_scan_revision_renders_offline_upwards_only(empty_db):
    up = alembic(empty_db, "upgrade", f"{LOCALE_REVISION}:{SCAN_REVISION}", "--sql")
    assert "CREATE TABLE study_photo" in up.stdout
    down = alembic(
        empty_db,
        "downgrade",
        f"{SCAN_REVISION}:{LOCALE_REVISION}",
        "--sql",
        check=False,
    )
    assert "does not render offline" in down.stdout + down.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R26: version of the catalogue (Lot 22)
# --------------------------------------------------------------------------


def test_the_catalogue_version_is_a_single_row(migrated):
    assert rows(migrated, "SELECT * FROM catalog_version") == []
    execute(migrated, "INSERT INTO catalog_version (id, version) VALUES (1, 'a')")
    statement = "INSERT INTO catalog_version (id, version) VALUES (2, 'b')"
    assert "ck_catalog_version_single_row" in refusal(migrated, statement)


def test_the_catalogue_version_revision_changes_nothing_else(empty_db):
    alembic(empty_db, "upgrade", SCAN_REVISION)
    execute(empty_db, SCAN_INSERT.format(closed="NULL", draw=0.5, size=10))
    ddl_r25 = schema_text(empty_db)
    rows_r25 = every_row(empty_db)

    alembic(empty_db, "upgrade", CATALOG_VERSION_REVISION)
    assert every_row(empty_db) == rows_r25 | {"catalog_version": []}
    execute(empty_db, "INSERT INTO catalog_version (id, version) VALUES (1, 'a')")

    # The downgrade loses nothing that the next import does not write again.
    alembic(empty_db, "downgrade", SCAN_REVISION)
    assert schema_text(empty_db) == ddl_r25
    assert every_row(empty_db) == rows_r25


def test_the_catalogue_version_revision_renders_offline_both_ways(empty_db):
    span = (SCAN_REVISION, CATALOG_VERSION_REVISION)
    up = alembic(empty_db, "upgrade", ":".join(span), "--sql")
    assert "CREATE TABLE catalog_version" in up.stdout
    down = alembic(empty_db, "downgrade", ":".join(span[::-1]), "--sql")
    assert "DROP TABLE catalog_version" in down.stdout
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R27: scan for decks and loans (Lot 23)
# --------------------------------------------------------------------------

TARGET_SCAN_INSERT = (
    "INSERT INTO scan (user_id, id, taken_at, closed_at, draw, card_ids, set_sure,"
    " sure, bytes, target, deck_id, loan_id, loan_draft_id)"
    " VALUES (1, 's2', '2027-01-02', {closed}, 0, '[]', 0, 1, {size}, {target})"
)
R27_TYPES = (
    "scan.confirm_deck",
    "scan.confirm_loan",
    "scan.confirm_return",
    "loan_draft.save",
    "loan_draft.delete",
)


def _target_scan(target: str, closed: str = "NULL", size: int = 10) -> str:
    return TARGET_SCAN_INSERT.format(target=target, closed=closed, size=size)


def _add_a_friend(db_path: Path) -> None:
    execute(
        db_path,
        "INSERT INTO player (id, user_id, name, is_me)"
        " VALUES (90, 1, 'Lea', 0)",
    )


def _prepare_a_loan(db_path: Path) -> None:
    _add_a_friend(db_path)
    execute(
        db_path,
        "INSERT INTO loan_draft (user_id, id, direction, player_id, lent_on)"
        " VALUES (1, 'd1', 'out', 90, '2027-01-02')",
    )


def _lend_from_a_prepared_loan(db_path: Path, draft_id: str = "'d1'") -> None:
    _add_a_friend(db_path)
    execute(
        db_path,
        "INSERT INTO loan (id, user_id, direction, player_id, lent_on, draft_id)"
        f" VALUES (80, 1, 'out', 90, '2027-01-02', {draft_id})",
    )


def _scan_for_a_loan(db_path: Path) -> None:
    _lend_from_a_prepared_loan(db_path, "NULL")
    execute(db_path, _target_scan("'return', NULL, 80, NULL"))


def _journal_a_deck_scan(db_path: Path) -> None:
    for index, name in enumerate(R27_TYPES):
        insert_sync_row(
            db_path,
            **applied_row(
                operation_id=f"op-r27-{index}",
                operation_type=name,
                resource_kind="loan_draft",
                deck_id=None,
            ),
        )


def test_head_journal_accepts_the_types_of_lot_23(migrated):
    _journal_a_deck_scan(migrated)
    assert scalar(migrated, "SELECT COUNT(*) FROM sync_operation") == 5


@pytest.mark.parametrize(
    ("target", "constraint"),
    [
        ("'binder', NULL, NULL, NULL", "ck_scan_"),
        ("'deck', NULL, NULL, NULL", "ck_scan_deck_iff_deck_target"),
        ("'checklist', NULL, NULL, NULL", "ck_scan_deck_iff_deck_target"),
        ("'checklist', 999, 80, NULL", "ck_scan_loan_iff_loan_target"),
        ("NULL, 1, NULL, NULL", "ck_scan_deck_iff_deck_target"),
        ("'loan', NULL, NULL, NULL", "ck_scan_loan_iff_loan_target"),
        ("NULL, NULL, 80, NULL", "ck_scan_loan_iff_loan_target"),
        ("'return', NULL, NULL, 'd1'", "ck_scan_draft_only_for_a_loan"),
        ("'loan', NULL, 80, 'd1'", "ck_scan_draft_only_for_a_loan"),
        ("'deck', 999, NULL, NULL", "FOREIGN KEY"),
        ("'checklist', 999, NULL, NULL", "FOREIGN KEY"),
        ("'loan', NULL, 999, NULL", "FOREIGN KEY"),
        ("'loan', NULL, NULL, 'x'", "FOREIGN KEY"),
    ],
)
def test_head_scan_target_checks_are_named(migrated, target, constraint):
    assert constraint in refusal(migrated, _target_scan(target))


def test_head_handled_scan_has_no_target(migrated):
    _prepare_a_loan(migrated)
    statement = _target_scan("'loan', NULL, NULL, 'd1'", "'2027-01-03'", 0)
    assert "ck_scan_target_only_when_open" in refusal(migrated, statement)


@pytest.mark.parametrize(
    ("seed", "target", "deletion"),
    [
        (_prepare_a_loan, "'loan', NULL, NULL, 'd1'", "DELETE FROM loan_draft"),
        (_lend_from_a_prepared_loan, "'loan', NULL, 80, NULL", "DELETE FROM loan"),
    ],
)
def test_head_deletes_the_waiting_scans_of_a_loan(migrated, seed, target, deletion):
    seed(migrated)
    execute(migrated, _target_scan(target))
    execute(migrated, deletion)
    assert scalar(migrated, "SELECT COUNT(*) FROM scan") == 0


def test_the_scan_targets_revision_keeps_every_row_and_restores_r26(empty_db):
    populated_at_r23(empty_db)
    alembic(empty_db, "upgrade", CATALOG_VERSION_REVISION)
    execute(empty_db, SCAN_INSERT.format(closed="NULL", draw=0.5, size=10))
    _journal_a_scan(empty_db)
    ddl_r26 = _unquoted(schema_text(empty_db))
    rows_r26 = every_row(empty_db)

    alembic(empty_db, "upgrade", SCAN_TARGETS_REVISION)
    ddl_r27 = schema_text(empty_db)
    assert table_names(empty_db) == EXPECTED_TABLES
    rows_r27 = every_row(empty_db)
    assert rows_r27.pop("loan_draft") == []
    changed = {"scan", "loan"}
    assert {t: r for t, r in rows_r27.items() if t not in changed} == {
        t: r for t, r in rows_r26.items() if t not in changed
    }
    # `draft_id`, last column of `loan`, is null on the loans that were there.
    assert [row[:-1] for row in rows_r27["loan"]] == rows_r26["loan"]
    assert {row[-1] for row in rows_r27["loan"]} <= {None}
    kept = rows(empty_db, "SELECT id, draw, bytes, sure, target FROM scan")
    assert kept == [("s1", 0.5, 10, 0, None)]
    assert foreign_key_violations(empty_db) == []

    alembic(empty_db, "downgrade", CATALOG_VERSION_REVISION)
    assert table_names(empty_db) == TABLES_AT_R26
    assert _unquoted(schema_text(empty_db)) == ddl_r26
    assert every_row(empty_db) == rows_r26

    alembic(empty_db, "upgrade", SCAN_TARGETS_REVISION)
    assert schema_text(empty_db) == ddl_r27
    assert rows(empty_db, "PRAGMA integrity_check") == [("ok",)]


@pytest.mark.parametrize(
    ("seed", "label"),
    [
        (_prepare_a_loan, "prepared loan(s): 1"),
        (_lend_from_a_prepared_loan, "loan(s) that come from a prepared one: 1"),
        (_scan_for_a_loan, "scan(s) for a deck or a loan: 1"),
        (_journal_a_deck_scan, "operation(s) of Lot 23 in the journal: 5"),
    ],
)
def test_the_scan_targets_downgrade_refuses_to_lose_data(migrated, seed, label):
    seed(migrated)
    ddl_before = schema_text(migrated)
    data_before = every_row(migrated)

    result = alembic(migrated, "downgrade", CATALOG_VERSION_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "stopped before any change" in output
    assert label in output
    assert schema_text(migrated) == ddl_before
    assert every_row(migrated) == data_before


def test_the_scan_targets_revision_renders_offline_upwards_only(empty_db):
    span = (CATALOG_VERSION_REVISION, SCAN_TARGETS_REVISION)
    up = alembic(empty_db, "upgrade", ":".join(span), "--sql")
    assert "CREATE TABLE loan_draft" in up.stdout
    down = alembic(empty_db, "downgrade", ":".join(span[::-1]), "--sql", check=False)
    assert "does not render offline" in down.stdout + down.stderr
    assert not empty_db.exists()
