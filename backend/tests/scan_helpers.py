"""Made-up JPEG files for the tests of the card scan (Lot 22)."""

import base64

SCAN = b"\xff\xda\x00\x04\x01\x02" + b"\x12\xff\x00\x34\xff\xd0\x56"
FRAME = b"\xff\xc0\x00\x05\x08\x00\x01"
TABLE = b"\xff\xdb\x00\x04\x00\x01"


def segment(marker: int, payload: bytes) -> bytes:
    return bytes([0xFF, marker]) + (len(payload) + 2).to_bytes(2) + payload


def exif(orientation: int, order: str = "big") -> bytes:
    """EXIF with a fake GPS position next to the orientation."""

    def number(value: int, size: int) -> bytes:
        return value.to_bytes(size, order)

    head = (b"MM" if order == "big" else b"II") + number(42, 2) + number(8, 4)
    gps = number(0x8825, 2) + number(4, 2) + number(1, 4) + b"GPS!"
    turn = number(0x0112, 2) + number(3, 2) + number(1, 4)
    turn += number(orientation, 2) + b"\0\0"
    return segment(0xE1, b"Exif\0\0" + head + number(2, 2) + gps + turn)


def jpeg(*extra: bytes, tail: bytes = b"") -> bytes:
    return b"".join([b"\xff\xd8", *extra, TABLE, FRAME, SCAN, b"\xff\xd9", tail])


def encoded(data: bytes) -> str:
    return base64.b64encode(data).decode()
