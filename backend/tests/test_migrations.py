"""Migrations Alembic : le schéma migré est celui des modèles, et réversible.

Chaque test travaille sur un fichier SQLite jetable (`tmp_path`), pas sur une
base en mémoire : Alembic s'y connecte comme en usage réel, par un second
processus qui lit `DATABASE_URL` via `migrations/env.py`. Les commandes sont
lancées en sous-processus (`python -m alembic`), comme `test_openapi_contract`
le fait pour l'export OpenAPI, ce qui évite aussi que `fileConfig` d'Alembic ne
reconfigure la journalisation du processus de test.

Ces tests ne touchent jamais `backend/vtes.db` (cf. `test_migrations_never_touch
_the_default_database`).

Note sur `alembic check` : il compare tables, colonnes, index et clés
étrangères, mais **pas** les contraintes `CHECK` (Alembic ne les autogénère
pas). Le test de comparaison de schéma ci-dessous comble ce trou, car ce sont
elles qui portent les énumérations fermées et les bornes.

Note sur les données : le mode batch recrée les tables qu'il modifie. Les tests
de la dernière section migrent donc des bases **peuplées** — composition de
deck, partie jouée, catalogue — parce qu'une migration qui ne casse rien sur une
base vide peut parfaitement vider une base réelle (cf. `migrations/env.py`, qui
coupe les clés étrangères puis vérifie).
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
ARCHIVE_REVISION = "de3b00e38c8d"  # archivage et suppression logique des decks
DECK_IDENTITY_REVISION = "5dc50e3c1701"  # discriminant, decklist figée, légalité
SYNC_REVISION = "8cc70f4bbbcc"  # journal d'idempotence de la file hors ligne (Lot 3)
PROXY_REVISION = "6c9a178b7a1d"  # proxy autorisé au niveau du deck (Lot 4, passe A)
EXTENSION_REVISION = "b7e41d0c9a52"  # extension dans l'identité du stock (Lot 4B)
LOT4B_REVISION = "f3a91c47b2de"  # deck_card sans entrée de collection (Lot 4b, A1)
ACCOUNTS_REVISION = "32d62f354d89"  # comptes et sessions (Lot 6, R8)
OWNER_REVISION = "89695b77ef45"  # propriétaire sur les données (Lot 6, R9)
PRACTICE_REVISION = "783b24f9e769"  # pratique de jeu (Lot 7, R10)
IDS_REVISION = "e2a7819dd4a2"  # identifiants jamais réattribués (Lot 7, R11)
REQUIREMENT_REVISION = "8ab23342a26f"  # exigence des cartes (lot Chercher, R12)
VERSIONS_REVISION = "ac6cda5ad252"  # versions jouées et deck adverse (Lot 8, R13)
VDB_LINK_REVISION = "5f2b8e9d0c41"  # lien VDB sur le deck (Lot 9, R14)
SESSION_DEVICE_REVISION = "c4e8a1f2d7b3"  # appareil, dernière utilisation (Lot 12, R15)
SHARES_REVISION = "dda2c510a2f2"  # liens publics vers une decklist (Lot 13, R16)
REPORTS_REVISION = "b3f1c7a9e2d4"  # comptes-rendus de tournoi (lot Compte-rendu, R17)
MY_NOTES_REVISION = "e6d2a4b8c1f5"  # mes notes de table au compte-rendu (v1.2.2, R18)
DISPLAY_NAME_REVISION = "f7a3c9e1b5d2"  # nom à afficher du compte (v1.2.2, R19)
INVENTORIES_REVISION = "af86e280b054"  # rangements de la collection (Lot 14, R20)
REPRINT_REVISION = "c18e5a7d3f20"  # changer l'impression d'une ligne (Lot 18, R21)
LOANS_REVISION = "d4b7e2a9c615"  # prêts de cartes (Lot 14b, R22)
TUTORIALS_REVISION = "e5c9a1f37b24"  # progression des tutoriels (Lot 19, R23)
LOCALE_REVISION = "a7d3c1e94b60"  # account language, error details (R24)
HEAD_REVISION = LOCALE_REVISION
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
]

# Compte historique créé par `ACCOUNTS_REVISION` (Lot 6, D6) : propriétaire de
# toute ligne insérée « à la tête » par les tests ci-dessous.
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
    "loan_line",
    "loan_return",
    "participation",
    "player",
    "sect",
    "sync_operation",
    "tournament",
    "tournament_deck_version",
    "tournament_report",
    "tournament_report_version",
    "tutorial_progress",
    "user_account",
    "venue",
}

# Les deux tables du Lot 13 (R16) : absentes de toute base montée à R15 ou
# avant.
LOT13_TABLES = {"deck_share", "deck_share_card"}
# Les deux tables du lot Compte-rendu (R17) : absentes de toute base montée à
# R16 ou avant.
REPORT_TABLES = {"tournament_report", "tournament_report_version"}
# La table du Lot 14 (R20) : absente de toute base montée à R19 ou avant.
# Les trois tables du Lot 14b (R22) : absentes de toute base montée à R21 ou
# avant.
LOT14B_TABLES = {"loan", "loan_line", "loan_return"}
TABLES_AT_R22 = EXPECTED_TABLES - {"tutorial_progress"}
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
    """Lance `alembic <args>` sur `db_path`, depuis `backend/`."""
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
    """Description comparable d'un schéma : tout ce que l'inspecteur expose."""
    inspector = inspect(engine)
    result = {}
    for table in sorted(inspector.get_table_names()):
        if table == "alembic_version":
            continue
        result[table] = {
            # Triées par nom : `ALTER TABLE ... ADD COLUMN` (révision de
            # `deck`) ajoute en fin de table, alors que `create_all` suit
            # l'ordre du modèle. L'ordre des colonnes n'a pas de sens métier.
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
    """Base migrée une fois pour le module, à copier pour les tests en lecture."""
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
    """Vingt-deux révisions à la suite, sans branche : une racine, une tête."""
    script = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))
    assert script.get_heads() == [HEAD_REVISION]
    assert script.get_bases() == [INITIAL_REVISION]
    assert [rev.revision for rev in script.walk_revisions()] == REVISIONS[::-1]


# --------------------------------------------------------------------------
# upgrade head
# --------------------------------------------------------------------------


def test_upgrade_head_creates_the_thirty_seven_tables(empty_db):
    assert not empty_db.exists()
    alembic(empty_db, "upgrade", "head")
    assert table_names(empty_db) == EXPECTED_TABLES
    assert len(table_names(empty_db) - {"alembic_version"}) == 37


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
    """Les quatre langues, le compte historique (Lot 6, D6), son « Moi »
    (Lot 7, A1) et son « Non rangé » (Lot 14, A1), rien d'autre."""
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
    """Les langues de départ satisfont la FK de `card_copy` sans autre insertion.

    L'entrée a aussi besoin d'une impression réelle (Lot 4, D2) : une carte et
    une extension, liées par `card_printing`.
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
# Pas de dérive entre les modèles et la migration
# --------------------------------------------------------------------------


def test_alembic_check_reports_no_drift(migrated):
    result = alembic(migrated, "check", check=False)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "No new upgrade operations detected" in result.stdout + result.stderr


def test_alembic_check_is_not_vacuous(migrated):
    """Contrôle négatif : une colonne hors modèle doit être détectée."""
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
    """Comparaison structurelle avec `create_all`, CHECK et index partiel inclus."""
    models_path = tmp_path / "models.db"
    engine = create_engine(url_for(models_path))
    try:
        Base.metadata.create_all(engine)
        from_models = snapshot(engine)
    finally:
        engine.dispose()

    from_migration = snapshot_of(migrated)

    assert len(from_models) == 37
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
    """`docs/lots/00-02-socle/decisions.md` (décision 2) : la liste des langues reste
    ouverte, y compris après migration."""
    engine = create_engine(url_for(migrated))
    try:
        assert inspect(engine).get_check_constraints("language") == []
    finally:
        engine.dispose()


# --------------------------------------------------------------------------
# La base migrée applique bien ses contraintes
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

            # Aucune impression pour cette carte -> refusée en deck. Depuis le
            # Lot 4b (piste A1), `deck_card` ne vise plus `card_copy` : la FK
            # qui bloque ici est celle vers `card_printing`, sur (card_id,
            # card_set_id) — aucune ligne de `card_set`/`card_printing` n'a été
            # insérée pour l'extension 1, donc l'impression n'existe pas.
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

            # Deux « Moi » dans le même compte -> refusés. Celui du compte
            # historique existe depuis R10 (Lot 7, A1).
            with pytest.raises(Exception) as two_me:
                connection.execute(
                    text("INSERT INTO player (user_id, name, is_me) VALUES (1, 'B', 1)")
                )
            assert "UNIQUE" in str(two_me.value)
            connection.rollback()

            # Valeur d'enum hors liste -> refusée par le CHECK.
            with pytest.raises(Exception) as bad_enum:
                connection.execute(
                    text(
                        "INSERT INTO deck (user_id, name, discriminator, status,"
                        " inventory_id) VALUES (1, 'E', '0001', 'bogus', 1)"
                    )
                )
            assert "ck_deck_deck_status" in str(bad_enum.value)
            connection.rollback()

            # Discriminant hors format -> refusé aussi.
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
    """Revenir à `base`, c'est revenir à une base vide (choix documenté)."""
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
# Aller-retour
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
    """`upgrade <initiale> --sql` produit le DDL et les 4 INSERT sans se connecter.

    Limité à la révision initiale, et c'est structurel : celles du Lot 2
    modifient des tables existantes, donc passent par `batch_alter_table`, qui a
    besoin d'une base vivante pour réfléchir la table avant de la recréer. La
    révision du discriminant va plus loin encore, avec un rattrapage de données
    écrit en Python (numérotation par nom) qu'aucun SQL statique ne peut rendre.
    Le mode hors ligne ne sert de toute façon qu'à relire du DDL, pas à migrer.

    La révision du journal de synchronisation (`SYNC_REVISION`), elle, ne crée
    qu'une table neuve : elle se rend bien hors ligne, prise isolément — cf.
    `test_the_sync_revision_renders_offline`. Les deux révisions du Lot 4
    (proxy au niveau du deck, puis extension dans l'identité du stock) ne le
    peuvent pas non plus, mais pour une autre raison que le mode batch : leur
    garde D3 lit la base (`SELECT COUNT(*)`) avant de modifier quoi que ce
    soit — cf. `test_the_proxy_revision_does_not_render_offline` et
    `test_the_extension_revision_does_not_render_offline`.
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
    """Le fichier visé est celui de `DATABASE_URL`, pas un chemin en dur."""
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
# Révisions du cycle de vie des decks : outillage commun
# --------------------------------------------------------------------------


def execute(db_path: Path, sql: str) -> None:
    """Exécute une écriture SQL brute (clés étrangères non appliquées)."""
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
    """Une carte au catalogue, possédée en deux exemplaires anglais."""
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
    """Le deck n° 2 a servi dans une partie : une `participation` le référence."""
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
    """Un deck composé (n° 2), dans le schéma d'avant `archived_at`/`deleted_at`."""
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
    """Quatre decks homonymes et un `retired`, dans le schéma sans discriminant.

    Les decks 1 et 3 sont supprimés, le 2 est vivant et composé, le 4 porte un
    autre nom. Le 5 est `retired` avec une date de modification connue : c'est
    lui qui doit devenir `active` et archivé.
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
    """Le même jeu de decks, au schéma de `SYNC_REVISION` (avec discriminants,
    avant le déplacement du proxy vers le deck : `card_copy.proxy_allowed`
    existe encore, `deck.proxy_allowed` n'existe pas encore).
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
    """Le même jeu de decks, au schéma de `PROXY_REVISION` (Lot 4, passe A) :
    `card_copy` n'a plus `proxy_allowed`, `deck` l'a gagné (`false` par défaut) ;
    pas encore de `card_set_id` dans la clé de `card_copy`/`deck_card`/
    `deleted_deck_card`.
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
    """Le même jeu de decks, au schéma de tête (Lot 4, passe B, puis Lot 6 :
    chaque ligne au compte historique) :
    `card_copy`/`deck_card`/`deleted_deck_card` portent `card_set_id` dans leur
    clé (D1), et `card_copy` exige une impression réelle du catalogue (D2) —
    d'où la carte, l'extension et l'impression insérées avant la collection.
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
# Révision « archivage et suppression logique des decks »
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
    """Ce que le mode batch cassait : recréer `deck` vidait `deck_card`."""
    alembic(empty_db, "upgrade", INITIAL_REVISION)
    seed_decks_before_the_archive_revision(empty_db)

    alembic(empty_db, "upgrade", ARCHIVE_REVISION)

    assert rows(empty_db, "SELECT deck_id, card_id, quantity FROM deck_card") == [
        (2, 1, 2)
    ]


def test_upgrade_to_the_archive_revision_succeeds_when_a_deck_has_been_played(empty_db):
    """Et ce qu'il faisait carrément échouer : un deck référencé par une partie."""
    alembic(empty_db, "upgrade", INITIAL_REVISION)
    execute(empty_db, "INSERT INTO deck (id, name, status) VALUES (2, 'G', 'draft')")
    seed_a_played_deck(empty_db)

    alembic(empty_db, "upgrade", ARCHIVE_REVISION)

    assert rows(empty_db, "SELECT deck_id FROM participation") == [(2,)]
    assert foreign_key_violations(empty_db) == []


def test_downgrade_to_the_initial_revision_suffixes_deleted_decks(empty_db):
    """La révision d'archivage rend le nom réutilisable ; son retour le reprend."""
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
# Révision « discriminant de deck, decklist figée et légalité »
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
    # Depuis le Lot 6 (D2) : unique par compte, plus une cible de clés composites.
    assert uniques == {
        ("user_id", "name", "discriminator"): "uq_deck_user_id_name_discriminator",
        ("id", "user_id"): "uq_deck_id_user_id",
    }


def test_head_keeps_the_name_and_discriminator_unique_even_for_deleted_decks(migrated):
    """L'identité d'affichage d'un deck supprimé n'est jamais réattribuée."""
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
    # Depuis Lot 4 passe B : `card_set_id` entre dans la clé, avec une FK vers
    # `card_set` (pas `card_printing` ni `card_copy`) — une decklist figée ne
    # réserve rien (D1).
    assert referred == {"deck", "card", "language", "card_set"}
    assert "card_copy" not in referred
    assert primary["constrained_columns"] == [
        "deck_id",
        "card_id",
        "language_code",
        "card_set_id",
    ]


def test_a_frozen_decklist_does_not_hold_a_collection_entry(migrated):
    """Tout l'intérêt de la table : le stock redevient supprimable."""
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

    # S'arrête à SYNC_REVISION, pas à « head » : au-delà, la garde D3 de la
    # révision du proxy (6c9a178b7a1d) exige card_copy/deck_card vides, ce que
    # ce jeu de données n'est pas (cf. test_upgrading_past_the_proxy_revision_
    # refuses_a_populated_collection).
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

    # Idem : s'arrête à SYNC_REVISION (cf. commentaire du test précédent).
    alembic(empty_db, "upgrade", SYNC_REVISION)

    assert rows(
        empty_db, "SELECT status, archived_at FROM deck WHERE id = 5"
    ) == [("active", "2026-08-05 09:00:00")]
    # Les autres ne sont pas archivés au passage.
    assert scalar(empty_db, "SELECT COUNT(*) FROM deck WHERE archived_at IS NULL") == 4


def test_upgrade_keeps_an_already_archived_date_on_a_retired_deck(empty_db):
    """Un deck à la fois `retired` et archivé garde sa date d'archivage."""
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

    # Idem : s'arrête à SYNC_REVISION (cf. commentaire plus haut).
    alembic(empty_db, "upgrade", SYNC_REVISION)

    assert rows(empty_db, "SELECT deck_id, card_id, quantity FROM deck_card") == [
        (2, 1, 2)
    ]
    assert rows(empty_db, "SELECT deck_id FROM participation") == [(2,)]
    assert foreign_key_violations(empty_db) == []


def test_upgrade_keeps_the_catalogue_tables(empty_db):
    """Le catalogue ne passe pas par le mode batch : rien ne doit y bouger."""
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
    # S'arrête à SYNC_REVISION avant de seeder : la révision du proxy
    # (6c9a178b7a1d, D3) refuserait de redescendre avec card_copy/deck_card
    # peuplées. Le comportement testé ici (fusion à la descente) se joue à la
    # révision du discriminant, bien en amont.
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
    """Le discriminant survit à la troncature : c'est lui qui distingue."""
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
    """Perte assumée : un deck supprimé redevient un deck sans composition."""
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
    """Aller-retour jusqu'à `SYNC_REVISION` : les noms homonymes se fusionnent
    à la descente, puis se redistribuent à la remontée, sans perdre la
    composition du deck.

    S'arrête à `SYNC_REVISION`, pas à « head » : au-delà, la garde D3 de la
    révision du proxy (6c9a178b7a1d) exige card_copy/deck_card vides, ce
    qu'elles ne sont plus après ce va-et-vient (cf. le test suivant, qui
    vérifie justement cet arrêt).
    """
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)
    alembic(empty_db, "downgrade", ARCHIVE_REVISION)

    alembic(empty_db, "upgrade", SYNC_REVISION)

    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == SYNC_REVISION
    # Les noms fusionnés au downgrade sont désormais distincts : chacun repart
    # avec le discriminant « 0001 ».
    assert rows(empty_db, "SELECT id, name, discriminator FROM deck ORDER BY id") == [
        (1, "Grinder#0001", "0001"),
        (2, "Grinder#0002", "0001"),
        (3, "Grinder#0003", "0001"),
        (4, "Autre", "0001"),
    ]
    assert rows(empty_db, "SELECT deck_id, quantity FROM deck_card") == [(2, 2)]


def test_upgrading_past_the_proxy_revision_refuses_a_populated_collection(empty_db):
    """La garde D3 (6c9a178b7a1d) arrête la migration : ni conversion, ni
    perte silencieuse. `card_copy`/`deck_card` non vides -> rien n'est migré.
    """
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    assert "6c9a178b7a1d" in result.stdout + result.stderr
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == SYNC_REVISION




# --------------------------------------------------------------------------
# Révision « journal d'idempotence de la file hors ligne » (Lot 3)
# --------------------------------------------------------------------------


def insert_sync_row(db_path: Path, **columns) -> None:
    """Insère une ligne de journal, colonnes nommées, sans passer par l'ORM.

    À partir du Lot 6, la ligne appartient à un compte : sans `user_id` explicite,
    elle va au compte historique — mais seulement si la colonne existe, car le
    même outil sert aussi aux révisions antérieures.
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
    """Ligne minimale d'une opération appliquée."""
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
    """Un journal décrit ce qui s'est passé, pas ce qui existe (cf. modèle)."""
    engine = create_engine(url_for(migrated))
    try:
        assert inspect(engine).get_foreign_keys("sync_operation") == []
    finally:
        engine.dispose()

    # Conséquence directe : on journalise un deck qui n'existe pas (ou plus).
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
    """Tout l'intérêt de l'index *partiel* : un refus se corrige et se rejoue."""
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
    # Appliquée avec un motif d'erreur : incohérent.
    with pytest.raises(Exception) as applied_with_error:
        insert_sync_row(migrated, **applied_row(error_code="conflict"))
    assert "CHECK" in str(applied_with_error.value)

    # Refusée sans motif : incohérent aussi.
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
    """La révision ne touche à aucune table existante : rien ne doit bouger."""
    alembic(empty_db, "upgrade", DECK_IDENTITY_REVISION)
    seed_decks_at_sync_revision(empty_db)
    before = snapshot_of(empty_db)

    # S'arrête à SYNC_REVISION : au-delà, la garde D3 de 6c9a178b7a1d exige
    # card_copy/deck_card vides.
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
    """Prise isolément, elle se rejoue en `--sql` : elle ne crée qu'une table.

    Contre-exemple utile face aux deux révisions du Lot 2, qui ne le peuvent pas
    (mode batch, rattrapage en Python). Ce n'est pas une garantie de l'histoire
    complète — `upgrade head --sql` reste en échec, cf. le `xfail` plus haut.
    """
    result = alembic(
        empty_db, "upgrade", f"{DECK_IDENTITY_REVISION}:{SYNC_REVISION}", "--sql"
    )

    assert "CREATE TABLE sync_operation" in result.stdout
    assert "ux_sync_operation_client_ref" in result.stdout
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Révision « proxy autorisé au niveau du deck » (Lot 4, passe A)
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
    """La garde D3 porte sur les trois tables indépendamment : ici seule
    `deleted_deck_card` reste peuplée (`card_copy` référencée par `deck_card`
    via une FK, on vide donc les deux dans cet ordre).
    """
    alembic(empty_db, "upgrade", SYNC_REVISION)
    seed_decks_at_sync_revision(empty_db)
    execute(empty_db, "DELETE FROM deck_card")
    execute(empty_db, "DELETE FROM card_copy")

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == SYNC_REVISION


def test_downgrading_the_proxy_revision_refuses_a_populated_collection(empty_db):
    """Symétrique à la montée : la garde D3 s'applique aussi à la descente.

    Isolée sur `PROXY_REVISION` (pas `head`, qui passe désormais par la
    révision de l'extension et sa propre garde D3, testée plus bas).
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
    """Contrairement à la révision du journal de sync, celle-ci ne se rejoue
    pas hors ligne, même prise isolément : la garde D3 lit la base (`SELECT
    COUNT(*)`), ce que le mode `--sql` ne peut pas exécuter. Limite connue du
    Lot 4, à distinguer des deux révisions du Lot 2 (mode batch) : ici c'est
    la garde elle-même, pas `batch_alter_table`, qui l'empêche.
    """
    result = alembic(
        empty_db, "upgrade", f"{SYNC_REVISION}:{PROXY_REVISION}", "--sql", check=False
    )
    assert result.returncode != 0


# --------------------------------------------------------------------------
# Révision « extension dans l'identité du stock » (Lot 4, passe B)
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
    # Le compte est entré en tête de la clé au Lot 6.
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
    """`card_copy` refuse une extension où la carte n'a pas été imprimée (D2)."""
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
    """La garde D3 (`b7e41d0c9a52`) arrête la migration comme celle du proxy.

    Elle bloque avant même d'atteindre `f3a91c47b2de` (Lot 4b) : la tête reste
    hors de portée, comme pour la révision du proxy.
    """
    alembic(empty_db, "upgrade", PROXY_REVISION)
    seed_decks_at_proxy_revision(empty_db)

    result = alembic(empty_db, "upgrade", "head", check=False)

    assert result.returncode != 0
    assert EXTENSION_REVISION in result.stdout + result.stderr
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == PROXY_REVISION


def test_downgrading_the_extension_revision_refuses_a_populated_collection(empty_db):
    """Symétrique à la montée : la garde D3 s'applique aussi à la descente.

    La descente s'arrête entre les deux révisions du Lot 4 : celle de
    `f3a91c47b2de` (Lot 4b) réussit d'abord — aucune ligne orpheline dans ce
    jeu de données — puis celle de `b7e41d0c9a52` (Lot 4, passe B) échoue sur
    sa propre garde D3, laissant la base à `EXTENSION_REVISION`.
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
    """Comme la révision du proxy : la garde D3 lit la base, `--sql` échoue."""
    result = alembic(
        empty_db,
        "upgrade",
        f"{PROXY_REVISION}:{EXTENSION_REVISION}",
        "--sql",
        check=False,
    )
    assert result.returncode != 0


# --------------------------------------------------------------------------
# Révision « ligne de deck sans entrée de collection » (Lot 4b, piste A1)
# --------------------------------------------------------------------------


def seed_a_fully_proxy_line_without_a_collection_entry(db_path: Path) -> None:
    """Une carte, une impression, un deck ``proxy_allowed`` et une ligne
    100 % proxy (`quantity == proxy_quantity`) qui ne référence aucune
    `card_copy` — exactement ce que la révision `f3a91c47b2de` rend possible.
    Au schéma de tête : chaque ligne appartient au compte historique (Lot 6).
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
    """La FK composite vers `card_copy` a cédé la place à `card_printing` +
    `language`."""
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
    """Le cas exact du rapport d'incident : plus jamais un mur pour ce cas-là."""
    seed_a_fully_proxy_line_without_a_collection_entry(migrated)
    assert scalar(migrated, "SELECT COUNT(*) FROM deck_card") == 1
    assert scalar(migrated, "SELECT COUNT(*) FROM card_copy") == 0
    assert foreign_key_violations(migrated) == []


def test_downgrading_the_no_collection_revision_refuses_an_orphan_line(empty_db):
    """La garde de descente : une ligne tout-proxy sans entrée bloque le retour
    à la FK composite vers `card_copy`, qu'elle ne pourrait plus satisfaire."""
    alembic(empty_db, "upgrade", "head")
    seed_a_fully_proxy_line_without_a_collection_entry(empty_db)

    result = alembic(empty_db, "downgrade", EXTENSION_REVISION, check=False)

    # Les deux révisions du Lot 6 redescendent d'abord (tout est au compte
    # historique), puis la garde de `f3a91c47b2de` arrête la descente.
    assert result.returncode != 0
    assert "f3a91c47b2de" in result.stdout + result.stderr
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == LOT4B_REVISION


def test_downgrading_the_no_collection_revision_succeeds_without_orphans(
    empty_db, tmp_path
):
    """Sans ligne orpheline, la descente rend le schéma exact de la révision
    précédente : toute ligne en place référence déjà une `card_copy`."""
    alembic(empty_db, "upgrade", "head")

    alembic(empty_db, "downgrade", EXTENSION_REVISION)

    reference = tmp_path / "extension.db"
    alembic(reference, "upgrade", EXTENSION_REVISION)
    assert snapshot_of(empty_db) == snapshot_of(reference)


def test_the_no_collection_revision_upgrade_renders_offline(empty_db):
    """Contrairement à sa descente, la montée ne lit aucune donnée (§ docstring
    de la révision) : elle se rejoue hors ligne, prise isolément."""
    result = alembic(
        empty_db,
        "upgrade",
        f"{EXTENSION_REVISION}:{LOT4B_REVISION}",
        "--sql",
    )
    assert "CREATE TABLE deck_card" in result.stdout
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 6 : comptes et sessions (R8), propriétaire sur les données (R9)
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
    """L'état de départ du Lot 6, en réduit, au schéma de `LOT4B_REVISION`.

    Une collection de trois entrées, un deck vivant qui en consomme deux (une
    ligne réelle, une ligne mi-proxy), une ligne tout-proxy sans entrée en face,
    un deck supprimé avec sa decklist figée, et un journal qui contient la
    création appliquée d'un deck par `client_ref` et un refus.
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
    """Disponibilité de chaque entrée : possédé moins réel alloué aux decks vivants.

    La même règle que `services/stock.py`, écrite en SQL. `by_owner` ajoute la
    condition de compte que la règle du Lot 6 impose.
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
    """Un compte de plus ; à partir de R20, avec son « Non rangé » (Lot 14, A1),
    comme le crée l'inscription."""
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
    """D6 : identifiant 1, rôle admin, mot de passe inutilisable."""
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
            # Le « Non rangé » du compte (Lot 14) ne le suit pas, comme toute
            # donnée privée : aucune cascade, on le retire d'abord.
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
        # Le journal garde son principe : aucune clé étrangère, `user_id` compris.
        assert inspector.get_foreign_keys("sync_operation") == []
    finally:
        engine.dispose()


def test_two_accounts_can_hold_the_same_deck_identity_but_not_one(migrated):
    """D2 : le couple (nom, discriminant) est unique par compte seulement."""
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
    """La clé composite `(deck_id, user_id)` interdit que la copie diverge."""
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
    """Tables du Lot 7 (D7) : la base refuse le mélange de comptes."""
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
                # Le deck de A dans une partie de B.
                "INSERT INTO participation (user_id, game_id, player_id, deck_id)"
                " VALUES (2, 30, 20, 10)",
                # La partie de B depuis le compte A.
                "INSERT INTO participation (user_id, game_id, player_id)"
                " VALUES (1, 30, 20)",
            ):
                with pytest.raises(Exception) as refused:
                    connection.execute(text(foreign))
                assert "FOREIGN KEY" in str(refused.value)
                connection.rollback()

            # Un adversaire sans deck : `deck_id` nul, contrôle désactivé.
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
    """Le compte historique a déjà le sien (R10) ; un second compte, ajouté
    après la migration, peut recevoir le sien sous le même nom."""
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
    """D5 : conversion, pas refus ; disponibilités du stock inchangées."""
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
    # Le journal garde ses verdicts sous le compte historique : un rejeu reste
    # un rejeu.
    assert rows(
        empty_db,
        "SELECT operation_id, request_hash, status, client_ref, deck_id"
        " FROM sync_operation WHERE user_id = 1 ORDER BY id",
    ) == journal
    assert foreign_key_violations(empty_db) == []


def test_upgrade_keeps_the_frozen_decklist_pointing_at_the_deck_table(empty_db):
    """`deleted_deck_card` n'est pas recréée : renommer `deck` ne doit pas
    réécrire sa clé étrangère (d'où `legacy_alter_table`, cf. la révision)."""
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
    # Arrêt à R9 : à la tête, la garde de R10 refuserait d'abord ce lieu.
    alembic(empty_db, "upgrade", OWNER_REVISION)
    add_account(empty_db)
    execute(empty_db, "INSERT INTO venue (user_id, name) VALUES (2, 'Club de B')")

    result = alembic(empty_db, "downgrade", LOT4B_REVISION, check=False)

    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert OWNER_REVISION in output
    assert "venue : 1" in output
    assert scalar(empty_db, "SELECT version_num FROM alembic_version") == OWNER_REVISION
    assert scalar(empty_db, "SELECT user_id FROM venue") == 2


def test_downgrading_the_accounts_revision_refuses_another_account(empty_db):
    """Un second compte sans aucune donnée ne bloque pas R9, mais bloque R8."""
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
    """Le journal n'a pas de clé étrangère : sans cette garde, ses lignes
    seraient rattachées en silence à un compte inexistant, ce que le
    `foreign_key_check` final ne relèverait pas."""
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
    """Leurs gardes lisent la base : elles le disent au lieu d'écrire du SQL."""
    previous = {ACCOUNTS_REVISION: LOT4B_REVISION, OWNER_REVISION: ACCOUNTS_REVISION}
    result = alembic(
        empty_db, "downgrade", f"{revision}:{previous[revision]}", "--sql", check=False
    )
    assert result.returncode != 0
    assert revision in result.stdout + result.stderr


# --------------------------------------------------------------------------
# Lot 7 : pratique de jeu (R10)
# --------------------------------------------------------------------------

LOT6_JOURNAL_COLUMNS = (
    "id, user_id, operation_id, batch_id, operation_type, request_hash, status,"
    " error_code, error_message, client_ref, resource_kind, deck_id, card_id,"
    " language_code, card_set_id, bundle_id, recorded_at, processed_at"
)


def seed_a_journal(db_path: Path) -> None:
    """Une création appliquée par `client_ref` et un refus, au compte 1."""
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
    """Exécute `statement` (clés étrangères actives) et rend le message du refus."""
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
    """A1 : le « Moi » porte le `username` du compte."""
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
    """La seule table peuplée du lot : un rejeu doit rester un rejeu."""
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
    """A11 et P6, portés par la ligne elle-même."""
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
    """A6 : tournoi et ronde se tiennent."""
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
    assert "amicale avec tournoi" in output
    assert "plusieurs finales pour un tournoi : 1" in output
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
            "tournament : 1",
        ),
        (
            "INSERT INTO game (user_id, played_at, player_count, round_type)"
            " VALUES (1, '2026-10-26 20:00', 4, 'casual')",
            "game : 1",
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
    assert "sync_operation (Lot 7) : 1" in result.stdout + result.stderr


def test_downgrade_to_the_owner_revision_restores_its_schema_and_its_data(
    empty_db, tmp_path
):
    """Lieux et adversaires survivent ; les « Moi » partent ; le journal reste."""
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
    """Sa garde lit la base : elle le dit au lieu d'écrire du SQL."""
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
# Lot 7 : identifiants jamais réattribués (R11)
# --------------------------------------------------------------------------

# Les quatre tables à suppression physique que le client désigne par leur
# identifiant ou par une `client_ref` du journal. `participation` n'en fait
# pas partie : rien ne la désigne par son identifiant.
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
    """Le DDL tel que SQLite le garde, hors objets internes (`sqlite_…`)."""
    return rows(
        db_path,
        "SELECT type, name, tbl_name, sql FROM sqlite_master"
        " WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
    )


def practice_rows(db_path: Path) -> dict[str, list[tuple]]:
    return {table: rows(db_path, sql) for table, sql in PRACTICE_SNAPSHOT.items()}


def seed_practice_at_r10(db_path: Path) -> None:
    """Une pratique complète, avec des trous laissés par des suppressions :
    chaque table a perdu sa ligne de plus grand identifiant, et le journal
    garde la trace de ces lignes disparues (le cas exact du défaut).

    Le « Moi » du compte 1 (id 1) vient de R10. Un second compte, pour
    vérifier que la séquence, commune à la table, couvre aussi ses lignes.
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
    # Le journal se souvient de ressources supprimées depuis : le joueur 7
    # (compte 2), le lieu 5, le tournoi 3, la partie 9.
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
    """Les tables migrées et celles des modèles sont les mêmes ; rien d'autre.
    Les quatre de R11, plus `deck_version` (Lot 8, R13) : un client garde
    l'identifiant d'une version dans son miroir ; plus `deck_share` (Lot 13,
    R16) : un lien purgé ne rend jamais son identifiant à un autre ; plus les
    deux tables du compte-rendu (lot Compte-rendu, R17), qui se suppriment
    physiquement."""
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
        # Lot 14 (R20) : un rangement supprimé ne rend jamais son identifiant.
        "inventory",
        # Lot 14b (R22) : un prêt supprimé non plus (le client le garde).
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
    """Le défaut corrigé par R11 : supprimer la dernière ligne puis en créer une
    autre ne redonne pas son identifiant."""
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
    """Au-dessus des lignes recopiées, et des lignes disparues que le journal
    cite encore : la référence d'un joueur supprimé ne désignera personne."""
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    seed_practice_at_r10(empty_db)

    alembic(empty_db, "upgrade", IDS_REVISION)

    assert sequences(empty_db) == {"venue": 5, "player": 7, "tournament": 3, "game": 9}
    execute(empty_db, "INSERT INTO player (user_id, name, is_me) VALUES (1, 'Zoe', 0)")
    assert scalar(empty_db, "SELECT id FROM player WHERE name = 'Zoe'") == 8


def test_upgrade_of_an_empty_practice_writes_only_the_me_sequence(empty_db):
    """Une table vide, que le journal ne cite pas, n'a pas d'entrée de séquence
    (comme SQLite la laisse) ; le « Moi » de R10 en donne une à `player`, et le
    « Non rangé » de R20 une à `inventory`."""
    alembic(empty_db, "upgrade", "head")
    assert sequences(empty_db) == {"player": 1, "inventory": 1}


def test_head_still_enforces_the_practice_constraints_after_the_rebuild(empty_db):
    """Index partiels, clés composites et cascade survivent à la recréation."""
    alembic(empty_db, "upgrade", PRACTICE_REVISION)
    seed_practice_at_r10(empty_db)
    alembic(empty_db, "upgrade", IDS_REVISION)

    assert "UNIQUE" in refusal(
        empty_db, "INSERT INTO player (user_id, name, is_me) VALUES (1, 'Moi 2', 1)"
    )
    assert "UNIQUE" in refusal(
        empty_db, game_insert("(1, '2026-10-24 23:00', 5, 1, 'final', NULL)")
    )
    # Une partie du compte 1 ne peut pas pointer le lieu du compte 2.
    assert "FOREIGN KEY" in refusal(
        empty_db,
        "INSERT INTO game (user_id, played_at, player_count, round_type, venue_id)"
        " VALUES (1, '2026-10-27 20:00', 4, 'casual', 3)",
    )
    # Supprimer une partie emporte toujours ses participations.
    engine = create_app_engine(url_for(empty_db))
    try:
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM game WHERE id = 4"))
    finally:
        engine.dispose()
    assert scalar(empty_db, "SELECT COUNT(*) FROM participation WHERE game_id = 4") == 0


def test_downgrade_to_the_practice_revision_restores_its_ddl_and_its_rows(empty_db):
    """Sans perte de ligne, au caractère près pour le DDL ; la table
    `sqlite_sequence` reste, vide (SQLite interdit de la supprimer)."""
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
    """Lot 7, étape E : base au Lot 6 avec un deck et un journal, montée d'une
    traite jusqu'à la tête (R10 puis R11), puis redescendue au Lot 6. Deck et
    journal sont identiques aux trois étapes ; le « Moi » du compte historique
    apparaît à la montée et repart à la descente."""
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

    # R14 (Lot 9) ajoute `vdb_deck_id` en fin de `deck`, vide ; R20 (Lot 14)
    # ajoute `inventory_id` après lui, « Non rangé » (1) pour ce deck vivant.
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
# Lot Chercher : exigence des cartes de bibliothèque (R12)
# --------------------------------------------------------------------------


def card_columns(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(card)")]


def seed_catalog_at_r11(db_path: Path) -> None:
    """Un petit catalogue, avec un exemplaire en collection et une ligne de
    deck : la colonne s'ajoute à `card` sans toucher aux tables qui la
    visent."""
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
    # Les trois tables du Lot 8 (R13) viennent après.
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
    """Sans garde : l'exigence est la copie d'une source publique, qu'un rejeu
    de l'import rétablit. Les autres colonnes et les tables qui visent `card`
    ne bougent pas."""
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
# Lot 8 : versions jouées et deck adverse (R13)
# --------------------------------------------------------------------------

VERSIONS_SUFFIX = f"_avant_{VERSIONS_REVISION}"
LOT8_TABLES = ("deck_version", "deck_version_card", "tournament_deck_version")

# Tout `deck` sauf l'archétype, seule colonne que R13 convertit.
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
# Les colonnes de `participation` d'avant le Lot 8, dans l'ordre des deux DDL.
PARTICIPATION_BEFORE_LOT8 = (
    "SELECT id, user_id, game_id, player_id, deck_id, seat, victory_points,"
    " game_win, notes FROM participation ORDER BY id"
)
LOT8_PARTICIPATION_COLUMNS = (
    "SELECT deck_version_id, opponent_deck_name, opponent_deck_archetype,"
    " opponent_clan_id FROM participation ORDER BY id"
)


def seed_practice_at_r12(db_path: Path) -> None:
    """La pratique de R10 (parties, tables, deck prêté, deux comptes) et des
    decks dont l'archétype, en texte libre, se convertit : casse, espaces de
    bord, valeur faite d'espaces, NULL."""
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
    """La pratique de R11, `participation` réduite à ses colonnes d'avant le
    Lot 8, et `deck` sans son archétype."""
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
    """Base peuplée par les fixtures : rien ne se perd, les participations
    ressortent identiques, colonnes du Lot 8 à NULL, et aucune liste n'est
    figée (P4)."""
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
    """La révision ne devine pas : la montée s'arrête avant toute
    modification et nomme les valeurs fautives, et elles seules."""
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
    assert "avant toute modification" in output
    assert "'Stealth bleed'" in output
    assert "'Ministère'" in output
    assert "'Toolbox'" not in output
    assert (
        scalar(empty_db, "SELECT version_num FROM alembic_version")
        == REQUIREMENT_REVISION
    )
    assert schema_text(empty_db) == ddl_before
    assert rows(empty_db, ARCHETYPES_BY_DECK) == archetypes_before


# --- Contraintes à la tête --------------------------------------------------


@pytest.fixture
def versioned(migrated) -> Path:
    """Tête avec un deck joué à deux rondes d'un tournoi, sa version et la
    ligne qui la fixe pour le tournoi ; un second deck versionné, et le deck
    versionné d'un second compte."""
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
    """Une ligne de plus à la ronde 2, sans joueur sauf mention."""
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
    """P6 : plusieurs lignes sans joueur à la même table, avec un deck
    adverse ; l'unicité (`game_id`, `player_id`) ne compare pas les NULL."""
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
    """Une version ne s'efface pas en pratique ; si elle s'efface, ses cartes
    partent avec elle."""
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


# --- Descente, aller-retour, hors ligne ------------------------------------


def test_downgrade_restores_the_r12_ddl_and_every_row(empty_db):
    """Au caractère près pour le DDL ; l'archétype redescend en texte sous sa
    forme convertie, sans perte."""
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
            "deck_version : 1",
            id="une version",
        ),
        pytest.param(
            "UPDATE participation SET opponent_deck_name = 'Ministry' WHERE id = 2",
            "participation avec un deck adverse : 1",
            id="un nom de deck adverse",
        ),
        pytest.param(
            "UPDATE participation SET opponent_clan_id = 1 WHERE id = 3",
            "participation avec un deck adverse : 1",
            id="un clan adverse",
        ),
        pytest.param(
            "UPDATE participation SET player_id = NULL WHERE id = 3",
            "participation sans joueur : 1",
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
    """La garde est sautée ; le script appelle `fold_text`, que l'application
    enregistre sur chaque connexion SQLite."""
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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 9 : lien VDB sur le deck (R14)
# --------------------------------------------------------------------------


def every_row(db_path: Path) -> dict[str, list[tuple]]:
    """Toutes les lignes de toutes les tables, triées par leur représentation
    (des NULL voisinent avec des entiers, et certaines tables n'ont pas de
    `rowid`)."""
    return {
        table: sorted(rows(db_path, f"SELECT * FROM {table}"), key=repr)
        for table in sorted(table_names(db_path) - {"alembic_version"})
    }


def deck_column_names(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(deck)")]


def populated_at_r13(db_path: Path) -> None:
    """La base peuplée des tests de R13 (pratique, decks de deux comptes),
    montée à R13."""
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
    """Ni index ni unicité (A6) : le serveur ne cherche jamais un deck par ce
    champ, et deux decks liés au même deck VDB restent possibles."""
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
    """Aucune conversion : toutes les tables ressortent identiques, et la
    colonne naît vide sur chaque deck."""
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
    """Le lien est une donnée de l'utilisateur : rien ne le reconstruirait
    après une nouvelle montée. La descente s'arrête et nomme les decks liés,
    et eux seuls."""
    populated_at_r13(empty_db)
    alembic(empty_db, "upgrade", VDB_LINK_REVISION)
    execute(empty_db, "UPDATE deck SET vdb_deck_id = 'SV5:PCaine' WHERE id = 3")
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", VERSIONS_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "avant toute modification" in output
    assert "1 deck(s) lié(s) à VDB" in output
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
    assert "12 deck(s) lié(s) à VDB" in output
    assert "Deck 10#0001 (deck 10, VDB id10)" in output
    assert "Deck 11#0001" not in output
    assert "et 2 de plus" in output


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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 12 : appareil et dernière utilisation des sessions (R15)
# --------------------------------------------------------------------------


def session_column_names(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(auth_session)")]


def populated_at_r14_with_sessions(db_path: Path) -> None:
    """La base peuplée des tests de R13 et R14, montée à R14, avec une session
    ouverte pour chacun de ses deux comptes."""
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
    """Le serveur ne cherche jamais une session par l'appareil ni par la
    dernière utilisation : pas d'index."""
    alembic(empty_db, "upgrade", VDB_LINK_REVISION)
    tables = table_names(empty_db)
    indexes = rows(empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'")

    alembic(empty_db, "upgrade", SESSION_DEVICE_REVISION)

    assert table_names(empty_db) == tables == TABLES_BEFORE_LOT13
    assert rows(
        empty_db, "SELECT name, sql FROM sqlite_master WHERE type = 'index'"
    ) == indexes


def test_upgrade_keeps_every_row_and_open_sessions_start_empty(empty_db):
    """Aucune conversion : les sessions déjà ouvertes gardent leur échéance et
    reçoivent deux colonnes vides (« appareil inconnu », dernière utilisation
    lue comme la création)."""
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
    """Sans garde : ni l'appareil ni la dernière utilisation ne sont des
    saisies. Les sessions restent valides, à leur échéance du moment."""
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
# Lot 13 : liens publics vers une decklist (R16)
# --------------------------------------------------------------------------

SHARE_INSERT = (
    "INSERT INTO deck_share (id, user_id, deck_id, token, kind, show_notes,"
    " frozen_name, frozen_archetype, frozen_notes, deck_version_id) VALUES {}"
)


def share_insert(values: str) -> str:
    return SHARE_INSERT.format(f"({values})")


@pytest.fixture
def shared(versioned) -> Path:
    """La tête de `versioned`, avec trois liens du compte 1 : un vivant du
    deck 1, un figé de la liste courante du deck 2, un figé de la version 1
    du deck 1, et la liste copiée des deux figés."""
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
            # Le CHECK des genres, ou celui des champs figés, déclaré avant lui.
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
    """Un deck ne se supprime que logiquement : le figé garde sa clé (P5)."""
    execute(
        shared,
        "UPDATE deck SET deleted_at = '2026-11-20 10:00:00', inventory_id = NULL"
        " WHERE id = 2",
    )
    assert foreign_key_violations(shared) == []
    assert scalar(shared, "SELECT COUNT(*) FROM deck_share WHERE deck_id = 2") == 1


def populated_at_r15(db_path: Path) -> None:
    """La base peuplée des tests de R13 à R15, montée à R15."""
    populated_at_r14_with_sessions(db_path)
    alembic(db_path, "upgrade", SESSION_DEVICE_REVISION)


def test_upgrade_keeps_every_row_and_adds_two_empty_tables(empty_db):
    """Aucune conversion : toutes les tables ressortent identiques, DDL
    compris, et les deux tables du lot naissent vides."""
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
    """Un lien est une saisie de l'utilisateur, peut-être déjà envoyé : la
    descente s'arrête et compte les liens, avant toute modification."""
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
    assert "avant toute modification" in output
    assert "2 lien(s) public(s)" in output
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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot Compte-rendu : comptes-rendus de tournoi (R17)
# --------------------------------------------------------------------------

REPORT_INSERT = (
    "INSERT INTO tournament_report (id, user_id, tournament_id, token,"
    " include_opponent_notes, show_previous_versions) VALUES {}"
)


def populated_at_r16(db_path: Path) -> None:
    """La base peuplée des tests de R13 à R16, montée à R16, avec un tournoi
    du compte 1 (id 9001)."""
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
    """La base peuplée, montée à R17, avec le tournoi 9001 du compte 1."""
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
    assert "avant toute modification" in output
    assert "1 compte(s)-rendu(s)" in output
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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# v1.2.2 : mes notes de table au compte-rendu (R18)
# --------------------------------------------------------------------------


def report_column_names(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(tournament_report)")]


def populated_at_r17(db_path: Path) -> None:
    """La base peuplée des tests de R13 à R17, montée à R17, avec deux
    comptes-rendus sur deux tournois du compte 1 (l'un partagé, l'autre avec
    les notes sur les adversaires) et une version chacun."""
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
    """Aucune conversion : toutes les tables ressortent identiques, et chaque
    compte-rendu existant a la case cochée, ce qu'il montrait déjà."""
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
    """La case décochée est un choix de l'utilisateur : une nouvelle montée la
    rendrait cochée. La descente s'arrête et compte les comptes-rendus."""
    populated_at_r17(empty_db)
    alembic(empty_db, "upgrade", MY_NOTES_REVISION)
    execute(empty_db, "UPDATE tournament_report SET include_my_notes = 0 WHERE id = 2")
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", REPORTS_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "avant toute modification" in output
    assert "1 compte(s)-rendu(s) excluent les notes de table" in output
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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# v1.2.2 : nom à afficher du compte (R19)
# --------------------------------------------------------------------------


def account_column_names(db_path: Path) -> list[str]:
    return [row[1] for row in rows(db_path, "PRAGMA table_info(user_account)")]


def populated_at_r18(db_path: Path) -> None:
    """La base peuplée des tests de R13 à R18, montée à R18 : deux comptes,
    leurs sessions, decks, parties, liens et deux comptes-rendus."""
    populated_at_r17(db_path)
    alembic(db_path, "upgrade", MY_NOTES_REVISION)


def test_head_adds_a_nullable_display_name_to_the_account(migrated):
    columns = {
        row[1]: row[2:] for row in rows(migrated, "PRAGMA table_info(user_account)")
    }
    # (type, notnull, dflt_value, pk)
    assert columns["display_name"] == ("VARCHAR(64)", 0, None, 0)
    # `locale` (R24) comes after it.
    assert account_column_names(migrated)[-2:] == ["display_name", "locale"]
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
    """Aucune conversion : toutes les tables ressortent identiques, et chaque
    compte existant reste sans nom à afficher."""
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
    """Le nom est une saisie de l'utilisateur : une nouvelle montée ne le
    rendrait pas. La descente s'arrête et compte les comptes nommés."""
    populated_at_r18(empty_db)
    alembic(empty_db, "upgrade", DISPLAY_NAME_REVISION)
    execute(empty_db, "UPDATE user_account SET display_name = 'Martin' WHERE id = 1")
    ddl_before = schema_text(empty_db)
    data_before = every_row(empty_db)

    result = alembic(empty_db, "downgrade", MY_NOTES_REVISION, check=False)

    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "avant toute modification" in output
    assert "1 compte(s) ont un nom à afficher" in output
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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# Lot 14 : rangements de la collection (R20)
# --------------------------------------------------------------------------

INVENTORY_INSERT = (
    "INSERT INTO inventory (id, user_id, name, kind, icon, color, notes) VALUES {}"
)
# `inventory` sans ses horodatages, posés par `CURRENT_TIMESTAMP` à la montée.
INVENTORY_ROWS = "SELECT id, user_id, name, kind, icon, color, notes FROM inventory"


def populated_at_r19(db_path: Path) -> None:
    """Une collection et des decks de deux comptes, et un journal, montés à R19.

    L'état de départ du Lot 6 (trois entrées, un deck vivant qui en consomme,
    une ligne tout-proxy, un deck supprimé et sa liste figée, une création
    appliquée et un refus au journal) traverse R9 à R19 ; on y ajoute un deck
    archivé du compte 1, un second compte avec son entrée, son deck et sa
    ligne, et une opération du Lot 7 au journal.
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
    """La disponibilité de chaque entrée à R20 (A4) : possédé moins réel alloué
    par les decks vivants du compte qui puisent dans son rangement."""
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
    """La même chose à R19 : par compte seulement."""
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
    """La tête, avec un second compte et son « Non rangé » (id 2), un classeur
    du compte 1 (id 5) et une impression où ranger des entrées."""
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
    # Lot 14b (R22) : `loan_id` après `inventory_id`.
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
    """La conversion de R20 (A8) : un « Non rangé » par compte, chaque entrée
    rangée dans celui de son compte, chaque deck vivant (archivé compris) qui y
    puise, chaque deck supprimé sans rangement, le journal recopié, et la
    disponibilité de chaque entrée inchangée."""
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
    """Une entrée versée dans un classeur supprimé depuis : seule la trace au
    journal en reste."""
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
        (_use_a_binder, "rangement(s) autre(s) que « Non rangé » : 1"),
        (
            _range_an_entry_in_the_binder,
            "entrée(s) de collection hors de « Non rangé » : 1",
        ),
        (_journal_an_inventory_creation, "opération(s) de rangement au journal : 1"),
        (_journal_a_deleted_binder, "opération(s) de rangement au journal : 1"),
        (_annotate_unsorted, "« Non rangé » annoté(s) : 1"),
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
    assert "avant toute modification" in output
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
    assert "deck(s) qui puisent ailleurs que dans « Non rangé » : 1" in output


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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R21 : changer l'impression d'une ligne de deck (Lot 18, A1)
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
    """Montée puis descente sans changement d'impression journalisé : le journal
    de R20 revient au caractère près, ses lignes à l'identique, et la montée
    suivante redonne le DDL de la tête."""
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
    assert "avant toute modification" in output
    assert "changement(s) d'impression au journal : 1" in output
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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R22 : prêts de cartes (Lot 14b, A1)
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
    """Écritures avec les clés étrangères actives, comme l'application."""
    engine = create_app_engine(url_for(db_path))
    try:
        with engine.begin() as connection:
            for statement in statements:
                connection.execute(text(statement))
    finally:
        engine.dispose()


def seed_a_loan_at_head(db_path: Path) -> None:
    """Un prêt sortant du compte historique à un ami : une ligne tirée du
    rangement 1, une tirée du deck 2, un retour partiel sur la première."""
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
    """La clé composite (`loan_id`, `user_id`, `direction`) vers `loan` : une
    ligne d'emprunt ne s'accroche pas à un prêt sortant (C1)."""
    seed_a_loan_at_head(migrated)
    assert "FOREIGN KEY" in refusal(
        migrated,
        LOAN_LINE_INSERT.format(
            id=9, loan_id=1, direction="in", quantity=1, inventory_id="NULL",
            deck_id="NULL",
        ),
    )


def test_a_borrowed_line_never_has_an_inventory_but_may_serve_a_deck(migrated):
    """D19 (étape A2) : une ligne d'emprunt n'a jamais de rangement, et au plus
    le deck qu'elle sert à la place d'un proxy."""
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
    """Montée puis descente sans prêt : le journal de R21 revient au caractère
    près, ses lignes à l'identique, et la montée suivante redonne le DDL de la
    tête."""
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
        (seed_a_loan_at_head, "prêt(s) : 1"),
        (_journal_a_loan, "opération(s) de prêt au journal : 1"),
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
    assert "avant toute modification" in output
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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R23 : progression des tutoriels (Lot 19, D4, A10)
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
    """Montée puis descente sans donnée du lot : le schéma de R22 revient au
    caractère près, ses lignes à l'identique, et la montée suivante redonne le
    DDL de la tête."""
    alembic(empty_db, "upgrade", LOANS_REVISION)
    _journal_a_loan(empty_db)
    ddl_r22 = schema_text(empty_db)
    rows_r22 = every_row(empty_db)

    alembic(empty_db, "upgrade", TUTORIALS_REVISION)
    ddl_head = schema_text(empty_db)
    assert table_names(empty_db) == EXPECTED_TABLES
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
        (_record_a_tutorial, "progression(s) de tutoriel : 1"),
        (_journal_a_tutorial, "opération(s) de tutoriel au journal : 1"),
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
    assert "avant toute modification" in output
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
    assert "ne se rend pas hors ligne" in result.stdout + result.stderr
    assert not empty_db.exists()


# --------------------------------------------------------------------------
# R24: account language and error details
# --------------------------------------------------------------------------


def _choose_a_language(db_path: Path) -> None:
    execute(db_path, f"UPDATE user_account SET locale = 'pt-BR' WHERE id = {LEGACY}")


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
    assert sorted((r[:-1] for r in rows_r24["user_account"]), key=repr) == (
        rows_r23["user_account"]
    )
    assert {r[-1] for r in rows_r24["user_account"]} == {None}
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
