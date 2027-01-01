"""Lot 22: removal of the metadata of a photo."""

import pytest

from app.services.jpeg import InvalidJpegError, strip_jpeg_metadata
from tests.scan_helpers import FRAME, SCAN, TABLE, exif, jpeg, segment


def test_strip_keeps_a_clean_image_byte_for_byte():
    assert strip_jpeg_metadata(jpeg()) == jpeg()


@pytest.mark.parametrize("order", ["big", "little"])
def test_strip_removes_everything_but_the_orientation(order):
    dirty = jpeg(
        exif(6, order),
        segment(0xE1, b"http://ns.adobe.com/xap/1.0/\0SECRET"),
        segment(0xED, b"SECRET"),
        segment(0xFE, b"SECRET"),
        segment(0xE2, b"MPF\0SECRET"),
        tail=b"SECRET",
    )
    clean = strip_jpeg_metadata(dirty)
    assert b"SECRET" not in clean and b"GPS!" not in clean
    assert clean.count(b"Exif") == 1
    assert strip_jpeg_metadata(clean) == clean


def test_strip_keeps_colours_and_drops_the_thumbnail():
    jfif = b"JFIF\0\x01\x01\0\0\x01\0\x01"
    icc = segment(0xE2, b"ICC_PROFILE\0data")
    adobe = segment(0xEE, b"Adobe" + bytes(7))
    dirty = jpeg(segment(0xE0, jfif + b"\x02\x01THUMB!"), icc, adobe, exif(1))
    assert strip_jpeg_metadata(dirty) == jpeg(segment(0xE0, jfif + b"\0\0"), icc, adobe)


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"GIF89a",
        b"\xff\xd8",
        b"\xff\xd8\xff",
        b"\xff\xd8\x00\x00",
        b"\xff\xd8\xff\xd9",
        b"\xff\xd8\xff\xdb\xff\xff\x00",
        b"\xff\xd8\xff\xdb\x00\x01",
        b"\xff\xd8" + segment(0xE0, b"JFIF\0"),
        b"\xff\xd8" + TABLE + FRAME + SCAN,
        b"\xff\xd8" + TABLE + SCAN + b"\xff\xd9",
        jpeg()[:-2] + b"\xff",
    ],
)
def test_strip_refuses_a_malformed_file(data):
    with pytest.raises(InvalidJpegError):
        strip_jpeg_metadata(data)


@pytest.mark.parametrize(
    "tiff",
    [
        b"MM",
        b"XX\0\x2a\0\0\0\x08\0\x01",
        b"MM\0\x2b\0\0\0\x08\0\x01",
        b"MM\0\x2a\0\0\0\x08\0\x01\x01\x12",
        b"MM\0\x2a\xff\xff\xff\xff\0\x01",
        b"MM\0\x2a\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x09\0\0",
    ],
)
def test_strip_ignores_an_unreadable_exif(tiff):
    assert strip_jpeg_metadata(jpeg(segment(0xE1, b"Exif\0\0" + tiff))) == jpeg()
