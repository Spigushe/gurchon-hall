"""Downloads and crops the images of the promos that krcg does not illustrate (Lot 22).

Usage, from `backend/`, before `scripts/import_catalog.py`:

    uv run --extra images python scripts/promo_images.py

Reads `card-scan/data/promo-images.json` and writes into `PROMO_IMAGE_DIR` (default:
`backend/promo-images/`). An image already there is not downloaded again; one that the
list no longer names is deleted.

Black Chantry's site refuses quick requests (429): one image every `PAUSE_SECONDS`, and
the first refusal stops the run. The next one goes on from there. Until then, the
application shows the usual image of the card. Exit code: 0 if every image is there, 1
otherwise.
"""

import io
import os
import re
import sys
import time
import urllib.request
from collections.abc import Callable
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent

# Allows running the script directly, without having installed the `app` package.
sys.path.insert(0, str(BACKEND_DIR))

from PIL import Image  # noqa: E402

from app.services.promo_images import (  # noqa: E402
    FILE_NAME_PATTERN,
    crop_box,
    file_name,
    promo_image_dir,
    read_entries,
)

PAUSE_SECONDS = 4
TIMEOUT_SECONDS = 40
MAX_BYTES = 10 * 1024 * 1024
JPEG_QUALITY = 90


def download(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=TIMEOUT_SECONDS) as response:
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise OSError(f"{url}: image too large")
    return data


def cropped(data: bytes, *, bleed: bool) -> bytes:
    """The card alone, re-encoded as JPEG without the metadata of the source."""
    image = Image.open(io.BytesIO(data)).convert("RGB")
    if bleed:
        image = image.crop(crop_box(*image.size))
    out = io.BytesIO()
    image.save(out, "JPEG", quality=JPEG_QUALITY, optimize=True)
    return out.getvalue()


def _write(path: Path, data: bytes) -> None:
    """In one piece: the file is served as soon as it has its name."""
    temporary = path.with_suffix(".part")
    temporary.write_bytes(data)
    os.replace(temporary, path)


def _delete_unlisted(directory: Path, names: set[str]) -> int:
    old = [
        path
        for path in directory.iterdir()
        if re.match(FILE_NAME_PATTERN, path.name) and path.name not in names
    ]
    for path in old:
        path.unlink()
    return len(old)


def update(
    entries: list[dict],
    directory: Path,
    fetch: Callable[[str], bytes] = download,
    pause: float = PAUSE_SECONDS,
) -> bool:
    """Completes the folder; true if every image is there."""
    directory.mkdir(parents=True, exist_ok=True)
    missing = [e for e in entries if not (directory / file_name(e)).is_file()]
    added = 0
    for entry in missing:
        if added:
            time.sleep(pause)
        try:
            image = cropped(fetch(entry["url"]), bleed=entry.get("bleed", True))
        except OSError as error:  # network, HTTP status, unreadable image
            print(f"Stopped at {entry['name']}: {error}", file=sys.stderr)
            break
        _write(directory / file_name(entry), image)
        added += 1
    deleted = _delete_unlisted(directory, {file_name(entry) for entry in entries})
    print(
        f"{added} image(s) added, {len(entries) - len(missing)} already there, "
        f"{len(missing) - added} missing, {deleted} deleted."
    )
    return added == len(missing)


def main() -> int:
    return 0 if update(read_entries(), promo_image_dir()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
