"""Lot 22: images of the promos that krcg does not illustrate."""

import io
import re
from urllib.error import HTTPError

import pytest
from PIL import Image

from app.services.promo_images import (
    FILE_NAME_PATTERN,
    crop_box,
    file_name,
    read_entries,
    with_promo_images,
)
from scripts.promo_images import update

ENTRY = {"cardId": 100194, "name": "Blood Bond", "url": "https://example.com/a.jpg"}


def jpeg(width: int = 690, height: int = 940) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (width, height), "red").save(out, "JPEG")
    return out.getvalue()


@pytest.mark.parametrize(
    ("size", "box"),
    [
        ((690, 940), (30, 30, 660, 910)),  # 3 mm of bleed
        ((630, 880), (0, 0, 630, 880)),
        ((600, 880), (0, 0, 600, 880)),  # narrower than a card: nothing to remove
        ((900, 600), (0, 0, 900, 600)),
    ],
)
def test_the_bleed_around_the_card_is_removed(size, box):
    assert crop_box(*size) == box


def test_the_list_names_each_card_once_over_https():
    entries = read_entries()
    assert len({entry["cardId"] for entry in entries}) == len(entries) > 0
    for entry in entries:
        assert entry["url"].startswith("https://www-static.blackchantry.com/")
        assert re.match(FILE_NAME_PATTERN, file_name(entry))


def test_the_images_are_downloaded_once_and_cropped(tmp_path):
    whole = {**ENTRY, "cardId": 100195, "bleed": False}
    old = tmp_path / "100001-00000000.jpg"
    old.write_bytes(b"x")
    (tmp_path / "notes.txt").write_text("kept")
    fetched = []

    def fetch(url):
        fetched.append(url)
        return jpeg()

    assert update([ENTRY, whole], tmp_path, fetch, pause=0)
    assert update([ENTRY, whole], tmp_path, fetch, pause=0)

    assert len(fetched) == 2
    sizes = [Image.open(tmp_path / file_name(e)).size for e in (ENTRY, whole)]
    assert sizes == [(630, 880), (690, 940)]
    assert not old.exists()
    assert len(list(tmp_path.iterdir())) == 3


@pytest.mark.parametrize("answer", ["refusal", "not an image"])
def test_the_first_failure_stops_the_run_and_the_next_one_goes_on(tmp_path, answer):
    other = {**ENTRY, "cardId": 100195}

    def fetch(url):
        if answer == "refusal":
            raise HTTPError(url, 429, "Too Many Requests", {}, None)
        return b"<html>"

    assert not update([ENTRY, other], tmp_path, fetch, pause=0)
    assert list(tmp_path.iterdir()) == []
    assert update([ENTRY, other], tmp_path, lambda _: jpeg(), pause=0)


def _prints(*prints: tuple[str, str | None]) -> dict:
    return {
        "id": ENTRY["cardId"],
        "prints": [{"set": {"code": code}, "url": url} for code, url in prints],
    }


def test_only_a_promo_without_an_image_receives_ours(tmp_path):
    def urls(card):
        [read] = with_promo_images([card], [ENTRY], tmp_path)
        return [one["url"] for one in read["prints"]]

    bare = _prints(("Jyhad", None), ("Promo", ""))
    assert urls(bare) == [None, ""]  # not downloaded yet
    (tmp_path / file_name(ENTRY)).write_bytes(jpeg())
    assert urls(bare) == [None, f"/cartes/promos/{file_name(ENTRY)}"]
    assert urls(_prints(("Promo", "https://krcg/x.jpg"))) == ["https://krcg/x.jpg"]


def test_the_route_serves_the_image_to_anyone(client, tmp_path, monkeypatch):
    monkeypatch.setenv("PROMO_IMAGE_DIR", str(tmp_path))
    (tmp_path / file_name(ENTRY)).write_bytes(jpeg())

    response = client.get(f"/cartes/promos/{file_name(ENTRY)}")

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/jpeg"
    assert "immutable" in response.headers["cache-control"]
    missing = client.get("/cartes/promos/100001-00000000.jpg")
    assert missing.status_code == 404
    assert client.get("/cartes/promos/..%2Fsecret.jpg").status_code in (404, 422)
