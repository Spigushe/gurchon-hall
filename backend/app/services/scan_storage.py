"""Photo files of the card scan (Lot 22).

    <SCAN_PHOTO_DIR>/pending/<account>/<scan>.jpg   scans waiting for validation
    <SCAN_PHOTO_DIR>/study/<photo>.jpg              study set

Outside the database, and outside the clone in production
(`docs/reference/deploiement.md`). Without `SCAN_PHOTO_DIR`, the folder sits next to the
SQLite file and carries its name: a throwaway database never shares the photos of
another one, which `app.services.scans.sweep` would take for orphans. File names come
from UUIDs: they cannot leave the folder.
"""

import os
import tempfile
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from uuid import UUID

from sqlalchemy.engine import make_url

from app.db.session import database_url

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_DEFAULT_MAX_BYTES = 5 * 1024**3


def photo_dir() -> Path:
    configured = os.getenv("SCAN_PHOTO_DIR")
    if configured:
        return Path(configured)
    database = Path(make_url(database_url()).database or _BACKEND_DIR / "vtes.db")
    return database.with_name(f"{database.stem}-photos")


def max_total_bytes() -> int:
    """Room for all photos (`SCAN_PHOTO_MAX_BYTES`, 5 GiB by default)."""
    return int(os.getenv("SCAN_PHOTO_MAX_BYTES") or _DEFAULT_MAX_BYTES)


def pending_path(user_id: int, scan_id: str) -> Path:
    return photo_dir() / "pending" / str(user_id) / f"{UUID(scan_id)}.jpg"


def study_path(photo_id: str) -> Path:
    return photo_dir() / "study" / f"{UUID(photo_id)}.jpg"


def write(path: Path, image: bytes, taken: datetime) -> None:
    """Writes the photo in one piece: a stop on the way never leaves half of one. The
    file carries the date of its row, not the time of the upload."""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(handle, "wb") as file:
            file.write(image)
            file.flush()
            os.fsync(file.fileno())
        os.utime(temporary, (taken.timestamp(), taken.timestamp()))
        os.replace(temporary, path)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise


def read(path: Path) -> bytes | None:
    try:
        return path.read_bytes()
    except FileNotFoundError:
        return None


def pending_files(user_id: int | None = None) -> Iterator[tuple[int, str, Path]]:
    """(account, scan, file) of the scans on disk, for one account or for all."""
    folder = photo_dir() / "pending"
    for path in folder.glob(f"{'*' if user_id is None else user_id}/*.jpg"):
        yield int(path.parent.name), path.stem, path


def study_files() -> Iterator[tuple[str, Path]]:
    for path in (photo_dir() / "study").glob("*.jpg"):
        yield path.stem, path
