"""Base de développement garnie de données fictives, pour manipuler l'app à la main.

    uv run python scripts/seed_dev.py          # backend/vtes-dev.db, 10 cartes
    uv run python scripts/seed_dev.py --catalog-from vtes.db   # catalogue complet local
    uv run python scripts/seed_dev.py --force              # refait une base existante

Le script crée une base **neuve**, jamais une base en place : il migre à la tête,
charge un catalogue, puis écrit les données par l'API du back (donc par les mêmes
règles que l'application : légalité, comptabilité du stock, statut calculé, version
figée des decks joués). Il refuse `backend/vtes.db` (la base de développement
habituelle) et toute base qui existe, sans `--force`.

Deux comptes, mot de passe `DEV_PASSWORD` ci-dessous (données fictives, base locale
uniquement) :

* `demo` : une collection, des rangements, des decks de tous les états, des parties
  et deux tournois, étalés sur cinq mois (de quoi voir « Derniers modifiés »,
  « Derniers joués », le compteur GW sur trois mois, un tournoi en cours) ;
* `novice` : un compte vide, pour l'accueil guidé, le tour et l'onboarding.

`--catalog-from <base>` ne copie que les tables du catalogue et des référentiels
(jamais une table qui porte un compte, un deck ou une partie) et exige la même
révision Alembic. Sans lui, le catalogue est l'échantillon de dix cartes de
`tests/fixtures` : trop court pour un deck légal avec des cartes distinctes, mais le
script s'en accommode en jouant plusieurs exemplaires.

Pour s'en servir : `DATABASE_URL=sqlite+pysqlite:///<chemin>/vtes-dev.db`, puis
`scripts/run.ps1 dev` ou `uv run uvicorn app.main:app`. `*.db` est ignoré par git.
"""

import argparse
import logging
import os
import random
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
DEFAULT_DB = BACKEND / "vtes-dev.db"
PROTECTED_DB = BACKEND / "vtes.db"
FIXTURES = BACKEND / "tests" / "fixtures"

# Données fictives d'une base locale : jamais un mot de passe réel.
DEV_PASSWORD = "Dev-Seed-2026!"
ACCOUNTS = {
    "demo": "demo@example.com",
    "novice": "novice@example.com",
}

# Tables du catalogue et des référentiels partagés. Aucune ne porte de compte
# ni de donnée privée
# (`venue`, qui en porte, est volontairement absente).
CATALOG_TABLES = (
    "language",
    "clan",
    "discipline",
    "sect",
    "card_type",
    "card_set",
    "bundle",
    "card",
    "card_type_link",
    "card_discipline_link",
    "card_printing",
    "card_printing_occurrence",
    "card_translation",
)

OPPONENTS = ("Alice", "Bastien", "Camille", "Dorian", "Élodie")
VENUES = (("Le Donjon", "Lyon"), ("Chez Camille", "Villeurbanne"))
INVENTORIES = (
    ("Classeur Camarilla", "binder"),
    ("Boîte Sabbat", "box"),
    ("Tiroir doublons", "drawer"),
)


def log(message: str) -> None:
    print(message, flush=True)


# ---------------------------------------------------------------------------
# Base : création, migration, catalogue
# ---------------------------------------------------------------------------


def prepare_database(db_path: Path, force: bool) -> None:
    if db_path.resolve() == PROTECTED_DB.resolve():
        sys.exit(
            "Refus : backend/vtes.db est la base de développement habituelle, "
            "pas une base à regarnir."
        )
    if db_path.exists():
        if not force:
            sys.exit(f"{db_path} existe déjà : relancer avec --force pour la refaire.")
        for suffix in ("", "-wal", "-shm", "-journal"):
            Path(str(db_path) + suffix).unlink(missing_ok=True)
    db_path.parent.mkdir(parents=True, exist_ok=True)


def migrate() -> None:
    from alembic import command
    from alembic.config import Config

    os.chdir(BACKEND)
    command.upgrade(Config(str(BACKEND / "alembic.ini")), "head")


def copy_catalog(db_path: Path, source: Path) -> None:
    if not source.exists():
        sys.exit(f"Catalogue source introuvable : {source}")
    connection = sqlite3.connect(f"file:{db_path.resolve().as_posix()}", uri=True)
    connection.execute("PRAGMA foreign_keys = OFF")
    connection.execute(
        "ATTACH DATABASE ? AS src", (f"file:{source.resolve().as_posix()}?mode=ro",)
    )
    try:
        mine = connection.execute(
            "SELECT version_num FROM main.alembic_version"
        ).fetchone()
        theirs = connection.execute(
            "SELECT version_num FROM src.alembic_version"
        ).fetchone()
        if mine != theirs:
            sys.exit(
                f"Révisions différentes (cette base {mine}, la source {theirs}) : "
                "migrer la source d'abord."
            )
        for table in CATALOG_TABLES:
            connection.execute(f"DELETE FROM main.{table}")
            connection.execute(f"INSERT INTO main.{table} SELECT * FROM src.{table}")
        connection.commit()
        broken = connection.execute("PRAGMA foreign_key_check").fetchall()
        if broken:
            sys.exit(f"Catalogue copié incohérent : {broken[:3]}")
    finally:
        connection.close()


def import_fixture_catalog(db_url: str) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / "krcg"
        folder.mkdir()
        shutil.copy(FIXTURES / "krcg_vtes.json", folder / "vtes.json")
        shutil.copy(FIXTURES / "krcg_expansions.json", folder / "expansions.json")
        subprocess.run(
            [
                sys.executable,
                str(BACKEND / "scripts" / "import_catalog.py"),
                "--from-dir",
                str(folder),
            ],
            cwd=BACKEND,
            env={**os.environ, "DATABASE_URL": db_url, "PYTHONIOENCODING": "utf-8"},
            check=True,
            stdout=subprocess.DEVNULL,
        )


# ---------------------------------------------------------------------------
# Données : tout passe par l'API
# ---------------------------------------------------------------------------


class Seeder:
    def __init__(self, api, session, rng: random.Random, today: date) -> None:
        self.api = api
        self.db = session
        self.rng = rng
        self.today = today
        self.printing_cache: dict[int, int] = {}

    # -- appels ------------------------------------------------------------

    def call(
        self,
        method: str,
        path: str,
        expected: int | tuple[int, ...] = (200, 201, 204),
        **kwargs,
    ):
        response = getattr(self.api, method)(path, **kwargs)
        codes = (expected,) if isinstance(expected, int) else expected
        if response.status_code not in codes:
            raise RuntimeError(
                f"{method.upper()} {path} -> {response.status_code} : "
                f"{response.text[:300]}"
            )
        return response.json() if response.content else None

    # -- choix des cartes (lecture directe du catalogue, ordre et tirage
    # déterministes) --------

    def first_printing(self, card_id: int) -> int | None:
        if card_id not in self.printing_cache:
            from sqlalchemy import select

            from app.models import CardPrinting, CardSet

            row = self.db.execute(
                select(CardPrinting.card_set_id)
                .join(CardSet, CardSet.id == CardPrinting.card_set_id)
                .where(
                    CardPrinting.card_id == card_id, CardSet.is_placeholder.is_(False)
                )
                .order_by(CardPrinting.card_set_id)
                .limit(1)
            ).first()
            self.printing_cache[card_id] = row[0] if row else 0
        return self.printing_cache[card_id] or None

    def legal_cards(self, category: str):
        from sqlalchemy import or_, select

        from app.models import Card

        cards = self.db.scalars(
            select(Card)
            .where(
                Card.category == category,
                Card.banned_on.is_(None),
                or_(Card.legal_from.is_(None), Card.legal_from <= self.today),
            )
            .order_by(Card.id)
        ).all()
        return [card for card in cards if self.first_printing(card.id) is not None]

    def crypt_for(self, clan_name: str | None, size: int = 12) -> list[tuple[int, int]]:
        """Des lignes (carte, quantité) de crypte légales : deux groupes consécutifs
        au plus."""
        pool = self.legal_cards("crypt")
        wanted = [
            card
            for card in pool
            if clan_name and card.clan and card.clan.name == clan_name
        ] or pool
        by_group: dict[int, list] = {}
        for card in wanted:
            if card.group_code and card.group_code[1:].isdigit():
                by_group.setdefault(int(card.group_code[1:]), []).append(card)
        best: list = []
        for group in sorted(by_group):
            window = by_group[group] + by_group.get(group + 1, [])
            if len(window) > len(best):
                best = window
        chosen = best or wanted
        lines: list[tuple[int, int]] = []
        total = 0
        for card in sorted(chosen, key=lambda c: (-(c.capacity or 0), c.id)):
            if total >= size:
                break
            copies = min(2, size - total) if len(chosen) < size else 1
            lines.append((card.id, copies))
            total += copies
        # catalogue très court : on rejoue les mêmes cartes
        if total < size and lines:
            lines[0] = (lines[0][0], lines[0][1] + size - total)
        return lines

    def library_for(self, size: int = 60) -> list[tuple[int, int]]:
        pool = self.legal_cards("library")
        picked = self.rng.sample(pool, min(len(pool), max(size // 3, 1)))
        lines: list[tuple[int, int]] = []
        total = 0
        for card in picked:
            copies = min(3, size - total)
            if copies <= 0:
                break
            lines.append((card.id, copies))
            total += copies
        if total < size and lines:
            lines[0] = (lines[0][0], lines[0][1] + size - total)
        return lines

    # -- decks ---------------------------------------------------------------

    def deck(
        self,
        name: str,
        crypt: list[tuple[int, int]],
        library: list[tuple[int, int]],
        *,
        owned: float = 1.0,
        proxy_allowed: bool = False,
        archetype: str | None = None,
        language: str = "EN",
    ) -> int:
        """Un deck dont la part `owned` des lignes est de vrais exemplaires (acquis
        avec la ligne), le reste en proxies."""
        body = {"name": name, "proxy_allowed": proxy_allowed or owned < 1.0}
        if archetype:
            body["archetype"] = archetype
        deck_id = self.call("post", "/decks", 201, json=body)["id"]
        lines = crypt + library
        owned_count = round(len(lines) * owned)
        for index, (card_id, quantity) in enumerate(lines):
            real = index < owned_count
            self.call(
                "post",
                f"/decks/{deck_id}/cartes",
                201,
                json={
                    "card_id": card_id,
                    "language_code": language,
                    "card_set_id": self.first_printing(card_id),
                    "quantity": quantity,
                    "proxy_quantity": 0 if real else quantity,
                    "acquired_quantity": quantity if real else 0,
                },
            )
        return deck_id

    # -- collection ----------------------------------------------------------

    def collection(self, inventories: dict[str, int]) -> None:
        pool = self.legal_cards("library") + self.legal_cards("crypt")
        pool = self.rng.sample(pool, min(len(pool), 70))
        homes = [None] * 14 + [name for name in inventories for _ in range(18)]
        for card in pool:
            home = self.rng.choice(homes)
            body = {
                "card_id": card.id,
                "language_code": self.rng.choice(["EN", "EN", "FR"]),
                "card_set_id": self.first_printing(card.id),
                "quantity_owned": self.rng.choice([1, 1, 2, 3]),
            }
            if home:
                body["inventory"] = {"inventory_id": inventories[home]}
            self.call("post", "/stock", (201, 409), json=body)

    # -- parties ---------------------------------------------------------------

    def game(
        self,
        deck_id: int | None,
        when: datetime,
        players: dict[str, int],
        *,
        vp: float,
        win: bool,
        venue_id: int | None = None,
        tournament: dict | None = None,
        seats: int = 5,
        **extra,
    ) -> dict:
        names = self.rng.sample(sorted(players), seats - 1)
        mine = {
            "player": {"me": True},
            "seat": self.rng.randint(1, seats),
            "victory_points": vp,
            "game_win": win,
        }
        if deck_id is not None:
            mine["deck"] = {"deck_id": deck_id}
        taken = {mine["seat"]}
        table = [mine]
        for name in names:
            seat = next(s for s in range(1, seats + 1) if s not in taken)
            taken.add(seat)
            table.append({"player": {"player_id": players[name]}, "seat": seat})
        body = {
            "played_at": when.isoformat(),
            "player_count": seats,
            "participations": table,
            **extra,
        }
        if venue_id is not None:
            body["venue"] = {"venue_id": venue_id}
        if tournament is not None:
            body.update(tournament)
        return self.call("post", "/parties", 201, json=body)


def now_utc() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def seed_demo(client, session, rng: random.Random) -> None:
    from sqlalchemy import text

    today = date.today()
    seeder = Seeder(client, session, rng, today)
    call = seeder.call

    log("  rangements, lieux, joueurs")
    inventories = {
        name: call("post", "/inventaires", 201, json={"name": name, "kind": kind})["id"]
        for name, kind in INVENTORIES
    }
    venues = {
        name: call("post", "/lieux", 201, json={"name": name, "city": city})["id"]
        for name, city in VENUES
    }
    players = {
        name: call("post", "/joueurs", 201, json={"name": name})["id"]
        for name in OPPONENTS
    }

    log("  decks")
    ventrue = seeder.deck(
        "Ventrue, vote",
        seeder.crypt_for("Ventrue"),
        seeder.library_for(),
        archetype="vote",
    )
    toreador = seeder.deck(
        "Toreador, rush",
        seeder.crypt_for("Toreador"),
        seeder.library_for(),
        archetype="rush",
    )
    malkavian = seeder.deck(
        "Malkavien, démence",
        seeder.crypt_for("Malkavian"),
        seeder.library_for(),
        owned=0.5,
        proxy_allowed=True,
        archetype="bleed",
    )
    nosferatu = seeder.deck(
        "Nosferatu, brouillon",
        seeder.crypt_for("Nosferatu", 8),
        seeder.library_for(20),
        proxy_allowed=True,
    )
    ideas = [
        seeder.deck(
            f"Idée {clan}",
            seeder.crypt_for(clan, 12),
            seeder.library_for(60),
            owned=0.0,
            proxy_allowed=True,
        )
        for clan in ("Brujah", "Tremere", "Lasombra")
    ]
    old = seeder.deck(
        "Ancien Assamite",
        seeder.crypt_for("Assamite", 12),
        seeder.library_for(60),
        proxy_allowed=True,
    )
    call("patch", f"/decks/{old}", 200, json={"archived": True})

    log("  collection")
    seeder.collection(inventories)

    log("  parties et tournois")
    now = now_utc()
    # Cinq mois de parties amicales : les plus anciennes sortent de la fenêtre
    # « 3 mois » du compteur GW.
    for days_ago, deck_id, vp, win, venue in (
        (150, ventrue, 3.0, True, "Le Donjon"),
        (128, toreador, 1.0, False, "Le Donjon"),
        (104, ventrue, 2.5, True, "Chez Camille"),
        (76, toreador, 0.0, False, "Le Donjon"),
        (61, ventrue, 2.0, True, "Chez Camille"),
        (47, malkavian, 1.0, False, "Le Donjon"),
        (33, ventrue, 3.0, True, "Le Donjon"),
        (19, toreador, 2.0, True, "Chez Camille"),
        (12, ventrue, 0.5, False, "Le Donjon"),
        (6, malkavian, 1.0, False, "Chez Camille"),
        (2, toreador, 2.0, True, "Le Donjon"),
    ):
        seeder.game(
            deck_id,
            now - timedelta(days=days_ago, hours=3),
            players,
            vp=vp,
            win=win,
            venue_id=venues[venue],
            seats=5 if days_ago % 2 else 4,
        )

    # Un tournoi terminé le mois dernier (trois rondes et une finale), avec un
    # seul deck (mono-deck).
    finished = call(
        "post",
        "/tournois",
        201,
        json={
            "name": "Tournoi du Donjon",
            "start_date": str(today - timedelta(days=29)),
            "end_date": str(today - timedelta(days=29)),
            "venue": {"venue_id": venues["Le Donjon"]},
            "round_count": 3,
            "player_count": 15,
            "my_ranking": 2,
        },
    )
    for number, (vp, win) in enumerate(
        ((2.0, True), (1.0, False), (3.0, True)), start=1
    ):
        seeder.game(
            ventrue,
            now - timedelta(days=29, hours=8 - number),
            players,
            vp=vp,
            win=win,
            venue_id=venues["Le Donjon"],
            round_type="preliminary",
            round_number=number,
            tournament={
                "tournament": {"tournament_id": finished["id"]},
                "round_type": "preliminary",
                "round_number": number,
            },
        )
    seeder.game(
        ventrue,
        now - timedelta(days=29, hours=2),
        players,
        vp=2.0,
        win=False,
        venue_id=venues["Le Donjon"],
        tournament={
            "tournament": {"tournament_id": finished["id"]},
            "round_type": "final",
        },
    )

    # Un tournoi en cours aujourd'hui : deux rondes jouées sur trois, la
    # troisième à saisir.
    running = call(
        "post",
        "/tournois",
        201,
        json={
            "name": "Open de Lyon",
            "start_date": str(today),
            "venue": {"venue_id": venues["Chez Camille"]},
            "round_count": 3,
            "player_count": 20,
        },
    )
    for number, (vp, win) in enumerate(((3.0, True), (2.0, True)), start=1):
        seeder.game(
            toreador,
            now - timedelta(hours=5 - number),
            players,
            vp=vp,
            win=win,
            venue_id=venues["Chez Camille"],
            tournament={
                "tournament": {"tournament_id": running["id"]},
                "round_type": "preliminary",
                "round_number": number,
            },
        )

    # Dates de modification étalées : « Derniers modifiés » montre des écarts
    # réels. Posées après
    # coup, en base, parce que le serveur date toute écriture de l'instant présent.
    spread = {
        ventrue: 21,
        toreador: 3,
        malkavian: 9,
        nosferatu: 1,
        old: 160,
        **{d: 5 + 4 * i for i, d in enumerate(ideas)},
    }
    for deck_id, days in spread.items():
        stamp = (now - timedelta(days=days)).replace(tzinfo=None)
        session.execute(
            text("UPDATE deck SET updated_at = :s WHERE id = :i"),
            {"s": stamp, "i": deck_id},
        )
    session.commit()


def seed(db_path: Path, catalog_from: Path | None, rng_seed: int) -> None:
    db_url = f"sqlite+pysqlite:///{db_path.resolve().as_posix()}"
    os.environ["DATABASE_URL"] = db_url
    os.environ.setdefault("SESSION_COOKIE_SECURE", "false")
    os.environ.setdefault("SCHEMA_REVISION_CHECK", "false")
    os.environ.setdefault("LOG_FORMAT", "text")

    logging.disable(
        logging.CRITICAL
    )  # journaux d'accès et d'Alembic : le script a les siens
    log(f"Base : {db_path}")
    log("  migration à la tête")
    migrate()
    if catalog_from is not None:
        log(f"  catalogue copié depuis {catalog_from}")
        copy_catalog(db_path, catalog_from)
    else:
        log("  catalogue : échantillon de dix cartes (tests/fixtures)")
        import_fixture_catalog(db_url)

    from fastapi.testclient import TestClient

    from app.db.session import SessionLocal
    from app.main import app
    from app.models.enums import UserRole
    from app.services import auth

    with SessionLocal() as session:
        for username, email in ACCOUNTS.items():
            auth.create_account(
                session,
                email=email,
                username=username,
                password=DEV_PASSWORD,
                role=UserRole.USER,
            )
        log(f"  comptes créés : {', '.join(ACCOUNTS)}")

    with TestClient(app) as client:
        client.post(
            "/connexion",
            json={"identifier": ACCOUNTS["demo"], "password": DEV_PASSWORD},
        ).raise_for_status()
        with SessionLocal() as session:
            seed_demo(client, session, random.Random(rng_seed))

    log("Terminé.")
    log(
        f"Comptes : {', '.join(ACCOUNTS)} "
        "(mot de passe : DEV_PASSWORD de scripts/seed_dev.py)."
    )
    log(
        f'Servir : DATABASE_URL="{db_url}" puis scripts/run.ps1 dev, '
        "ou uvicorn app.main:app."
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Crée une base de développement avec des données fictives."
    )
    parser.add_argument(
        "--db",
        type=Path,
        default=DEFAULT_DB,
        help=f"base à créer (défaut : {DEFAULT_DB.name})",
    )
    parser.add_argument(
        "--catalog-from",
        type=Path,
        help="base locale d'où copier le catalogue (tables partagées seulement)",
    )
    parser.add_argument(
        "--force", action="store_true", help="refaire une base qui existe déjà"
    )
    parser.add_argument(
        "--seed", type=int, default=2026, help="graine du tirage des cartes"
    )
    args = parser.parse_args()

    prepare_database(args.db, args.force)
    seed(args.db, args.catalog_from, args.seed)


if __name__ == "__main__":
    main()
