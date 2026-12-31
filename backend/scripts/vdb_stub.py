"""Prepares the folder of the simulated VDB read (`VDB_STUB_DIR`, Lot 9).

Under `VDB_STUB_DIR`, the route `GET /vdb/decks/{id}` does not reach vdb.im: it reads
`<folder>/<id>.json` (`app.services.vdb_client`). This script fills this folder from
the real responses of the VDB API recorded on 2026-11-13
(`frontend/tests/fixtures/vdb/*-api.json`), each filed under the identifier it
carries (`deckid`). It serves to run the back end **without network**: development
offline, manual testing, e2e against the real back end.

Usage, from `backend/`:

    uv run python scripts/vdb_stub.py FOLDER [--etat avant|apres]

The folder is created as needed. It then contains four decks:

- `4fc0ee5e9`: the reference deck (`ref-api.json`);
- `31203cb9e`: the deck of difficult cases, in the chosen state: `avant` (before,
  `maj-avant-api.json`, same cards as `difficile-api.json`, default) or `apres`
  (after, `maj-apres-api.json`, after its change in VDB);
- `12761`: a TWDA deck (`twda-api.json`);
- `SV5:PCaine`: a precon (`precon-api.json`, file `SV5_PCaine.json`).

Any other identifier returns "VDB deck not found." (404), as at VDB.

To try **updating from VDB** (P7): import `31203cb9e` in the `avant` state, rerun the
script with `--etat apres`, then "Update from VDB". The back end does not need to
restart: the route rereads the file on each call, and the script writes each file in
one go (temporary file then rename), so that a read never hits a half-written file.

Each response is reread by `parse_vdb_deck` before being written: a fixture that
would not pass the route makes the script fail.

Then launch the back end with the variable set, for example under PowerShell:

    $env:VDB_STUB_DIR = "$PWD\\.vdb-stub"; ..\\scripts\\run.ps1 dev

`backend/.vdb-stub/` is ignored by git and serves as the advised default folder. A
test setting, never set in production.
"""

import argparse
import os
import sys
from datetime import UTC, datetime
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.services.vdb_client import parse_vdb_deck, stub_file_name  # noqa: E402

FIXTURES_DIR = BACKEND_DIR.parent / "frontend" / "tests" / "fixtures" / "vdb"

COMMON_FIXTURES = ("ref-api.json", "twda-api.json", "precon-api.json")
STATE_FIXTURES = {"avant": "maj-avant-api.json", "apres": "maj-apres-api.json"}


def _write_atomically(path: Path, body: bytes) -> None:
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_bytes(body)
    os.replace(temporary, path)


def prepare_stub(
    directory: Path, state: str = "avant", fixtures_dir: Path = FIXTURES_DIR
) -> list[tuple[str, Path]]:
    """Writes the simulated responses into `directory`; returns, in writing order, the
    identifier of each deck and the file that serves it.
    """
    if state not in STATE_FIXTURES:
        raise ValueError(f"Unknown state: {state!r} (avant or apres).")
    directory.mkdir(parents=True, exist_ok=True)
    written = []
    for name in (*COMMON_FIXTURES, STATE_FIXTURES[state]):
        body = (fixtures_dir / name).read_bytes()
        deck = parse_vdb_deck(body, fetched_at=datetime.now(UTC))
        target = directory / stub_file_name(deck.vdb_deck_id)
        _write_atomically(target, body)
        written.append((deck.vdb_deck_id, target))
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("directory", type=Path, help="VDB_STUB_DIR folder")
    parser.add_argument(
        "--etat",
        choices=sorted(STATE_FIXTURES),
        default="avant",
        help="state of deck 31203cb9e (before or after its change at VDB)",
    )
    args = parser.parse_args(argv)
    for vdb_deck_id, target in prepare_stub(args.directory, args.etat):
        print(f"{vdb_deck_id} -> {target}")
    print(f"VDB_STUB_DIR={args.directory.resolve()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
