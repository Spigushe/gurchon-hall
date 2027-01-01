"""Images of the Black Chantry promos that krcg does not illustrate (Lot 22).

`card-scan/data/promo-images.json` says which image of Black Chantry's promo page shows
which card: one per card, checked by eye. `scripts/promo_images.py` downloads and crops
them into `promo_image_dir()`, and `GET /cartes/promos/{file_name}` serves them. No
image enters the repository.

krcg comes first: `with_promo_images` only completes a `Promo` printing without an
image, and only if the file is there. The path written in the catalogue is relative to
the API, so that a database copied from production to staging stays right.
"""

import hashlib
import json
import os
from pathlib import Path

from app.services.catalog_promos import PROMO_SET_CODE

_BACKEND_DIR = Path(__file__).resolve().parents[2]
PROMO_IMAGES_FILE = _BACKEND_DIR.parent / "card-scan" / "data" / "promo-images.json"
PROMO_IMAGE_PATH = "/cartes/promos"
FILE_NAME_PATTERN = r"^[0-9]{6}-[0-9a-f]{8}\.jpg$"

CARD_WIDTH_MM = 63
CARD_HEIGHT_MM = 88


def promo_image_dir() -> Path:
    return Path(os.getenv("PROMO_IMAGE_DIR") or _BACKEND_DIR / "promo-images")


def read_entries(path: Path = PROMO_IMAGES_FILE) -> list[dict]:
    if not path.is_file():
        return []
    return json.loads(path.read_text(encoding="utf-8"))["images"]


def file_name(entry: dict) -> str:
    """Changes with the source image or its crop: a file is never rewritten, and
    browsers can keep it."""
    source = json.dumps([entry["url"], entry.get("bleed", True)])
    return f"{entry['cardId']}-{hashlib.sha256(source.encode()).hexdigest()[:8]}.jpg"


def crop_box(width: int, height: int) -> tuple[int, int, int, int]:
    """The card inside an image that also shows the bleed, the strip around the card
    that the printer cuts off: (left, top, right, bottom).

    The bleed has the same width on all four sides, so the proportions of the image give
    it away: 63 × 88 mm without bleed, 69 × 94 mm with 3 mm.
    """
    ratio = width / height
    if ratio <= CARD_WIDTH_MM / CARD_HEIGHT_MM or ratio >= 1:
        return 0, 0, width, height
    bleed = (CARD_HEIGHT_MM * ratio - CARD_WIDTH_MM) / (2 * (1 - ratio))
    left = round(width * bleed / (CARD_WIDTH_MM + 2 * bleed))
    top = round(height * bleed / (CARD_HEIGHT_MM + 2 * bleed))
    return left, top, width - left, height - top


def with_promo_images(
    vtes: list[dict], entries: list[dict], directory: Path
) -> list[dict]:
    """krcg's cards, their `Promo` printing illustrated when it has no image; the input
    is not modified. To call after `with_promos`, which adds the missing printings."""
    names = {entry["cardId"]: file_name(entry) for entry in entries}
    paths = {
        card_id: f"{PROMO_IMAGE_PATH}/{name}"
        for card_id, name in names.items()
        if (directory / name).is_file()
    }
    return [
        {
            **raw,
            "prints": [
                {**one, "url": paths[raw["id"]]}
                if one["set"]["code"] == PROMO_SET_CODE and not one.get("url")
                else one
                for one in raw["prints"]
            ],
        }
        if raw["id"] in paths
        else raw
        for raw in vtes
    ]
