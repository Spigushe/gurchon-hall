"""Photos of the study set of the card scan, on the command line (Lot 22).

Usage, from `backend/`:

    uv run python scripts/study_photos.py import <folder>
    uv run python scripts/study_photos.py purge --before YYYY-MM-DD [--source S] [--yes]

**`import`** takes the photos of a study set in the format of the `card-scan` bench:
`<folder>/all/labels.json`, whose `file` fields lead to the photos. Each photo keeps its
identifier: running the command again only adds what is missing. It fills the study set
only, never a collection, and the photos have no author: only administrators see them.

The bench writes the promos that krcg lacks under codes of its own (`BC…`): they enter
under the `Promo` set if the card was printed there, otherwise without a set, and the
original code joins the note.

**`purge`** deletes the photos received before a date. Without `--yes`, it counts them
and deletes nothing.

The database is that of `DATABASE_URL`, the images go into `SCAN_PHOTO_DIR`: on a
server, both must be those of the service.
"""

import argparse
import json
import re
import sys
from collections import Counter
from datetime import UTC, date, datetime, time
from pathlib import Path
from uuid import UUID

BACKEND_DIR = Path(__file__).resolve().parent.parent

# Allows running the script directly, without having installed the `app` package.
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db.session import SessionLocal  # noqa: E402
from app.models import (  # noqa: E402
    Card,
    CardPrinting,
    CardSet,
    StudyPhoto,
    StudyPhotoSource,
)
from app.models.base import utcnow  # noqa: E402
from app.models.enums import CaptureMode  # noqa: E402
from app.models.scan import STUDY_NOTE_MAX_LENGTH  # noqa: E402
from app.schemas.scan import StudyCondition  # noqa: E402
from app.services import scan_storage, study  # noqa: E402
from app.services.catalog_promos import PROMO_SET_CODE  # noqa: E402
from app.services.errors import DomainError  # noqa: E402

LOCAL_PROMO = re.compile(r"BC[0-9a-f]{8}")
NOTE = re.compile(r"(?:\[([^\]]*)\])? *(.*)", re.DOTALL)


def _printed_set(db: Session, card_id: int, code: str | None) -> int | None:
    if code is None:
        return None
    abbrev = PROMO_SET_CODE if LOCAL_PROMO.fullmatch(code) else code
    return db.scalar(
        select(CardSet.id)
        .join(CardPrinting, CardPrinting.card_set_id == CardSet.id)
        .where(CardSet.abbrev == abbrev, CardPrinting.card_id == card_id)
    )


def _row(db: Session, label: dict) -> StudyPhoto:
    """The row of a labelled photo. `ValueError` if the catalogue ignores the card."""
    card_id = db.scalar(select(Card.id).where(Card.vekn_id == label["cardId"]))
    if card_id is None:
        raise ValueError(f"card {label['cardId']} missing from the catalogue")
    code = label.get("setCode")
    card_set_id = _printed_set(db, card_id, code)
    conditions, note = NOTE.fullmatch(label.get("note") or "").groups()
    if code is not None and (card_set_id is None or LOCAL_PROMO.fullmatch(code)):
        note = f"Set {code}. {note}".strip()[:STUDY_NOTE_MAX_LENGTH]
    language = label.get("language")
    capture = label.get("capture")
    now = utcnow()
    return StudyPhoto(
        id=str(UUID(Path(label["file"]).stem)),
        source=StudyPhotoSource.STUDY,
        beta=False,
        user_id=None,
        card_id=card_id,
        card_set_id=card_set_id,
        language_code=language.upper() if language else None,
        conditions=[StudyCondition(c) for c in re.findall(r"[\w-]+", conditions or "")],
        note=note,
        capture=CaptureMode(capture) if capture else None,
        zoom=label.get("zoom"),
        straightened=label.get("straightened"),
        created_at=now,
        updated_at=now,
    )


def import_photos(db: Session, folder: Path) -> Counter[str]:
    """Imports the photos of the folder and counts each outcome."""
    bench = folder / "all"
    counts: Counter[str] = Counter()
    for label in json.loads((bench / "labels.json").read_text(encoding="utf-8")):
        try:
            row = _row(db, label)
            if db.get(StudyPhoto, row.id) is not None:
                counts["already there"] += 1
                continue
            study.store(db, row, (bench / label["file"]).read_bytes())
        except (DomainError, ValueError, KeyError, OSError) as error:
            counts["refused"] += 1
            print(f"{label.get('file')}: {error}", file=sys.stderr)
            continue
        counts["imported"] += 1
        if label.get("setCode") and row.card_set_id is None:
            counts["without their set"] += 1
    return counts


def cmd_import(args: argparse.Namespace) -> int:
    if not (args.folder / "all" / "labels.json").is_file():
        print(f"No all/labels.json in {args.folder}", file=sys.stderr)
        return 1
    with SessionLocal() as db:
        counts = import_photos(db, args.folder)
    for name in ("imported", "already there", "without their set", "refused"):
        print(f"{name}: {counts[name]}")
    return 1 if counts["refused"] else 0


def purge(
    db: Session, before: date, source: StudyPhotoSource | None, *, apply: bool
) -> int:
    limit = datetime.combine(before, time(), UTC)
    query = select(StudyPhoto).where(StudyPhoto.created_at < limit)
    if source is not None:
        query = query.where(StudyPhoto.source == source)
    rows = list(db.scalars(query))
    if apply:
        ids = [row.id for row in rows]
        for row in rows:
            db.delete(row)
        db.commit()
        for photo_id in ids:
            scan_storage.study_path(photo_id).unlink(missing_ok=True)
    return len(rows)


def cmd_purge(args: argparse.Namespace) -> int:
    source = StudyPhotoSource(args.source) if args.source else None
    with SessionLocal() as db:
        count = purge(db, args.before, source, apply=args.yes)
    done = "deleted." if args.yes else "to delete; run again with --yes."
    print(f"{count} photo(s) {done}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Photos of the scan study set.")
    commands = parser.add_subparsers(dest="command", required=True)

    importer = commands.add_parser("import", help="Imports a card-scan study set.")
    importer.add_argument("folder", type=Path)
    importer.set_defaults(func=cmd_import)

    purger = commands.add_parser("purge", help="Deletes the photos before a date.")
    purger.add_argument("--before", type=date.fromisoformat, required=True)
    purger.add_argument("--source", choices=[item.value for item in StudyPhotoSource])
    purger.add_argument("--yes", action="store_true")
    purger.set_defaults(func=cmd_purge)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
