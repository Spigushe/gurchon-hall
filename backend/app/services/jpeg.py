"""Removal of the metadata of a JPEG, without re-encoding (Lot 22). Pure functions.

The image data stays byte for byte that of the phone. So do the decoding tables, the
JFIF header without its thumbnail, the ICC colour profile (APP2) and the Adobe segment
(APP14). Everything else goes: EXIF and GPS position, XMP, APP13, comments, and what
follows the end of the image. The orientation, if it is not 1, comes back in an EXIF
reduced to that single field.
"""

from dataclasses import dataclass, field

_SOI = 0xD8
_EOI = 0xD9
_SOS = 0xDA
_APP0 = 0xE0
_APP1 = 0xE1
_APP2 = 0xE2
_APP14 = 0xEE

# Coding segments kept as they are: SOF, DHT, DAC, DQT, DNL, DRI.
_CODING = frozenset([*range(0xC0, 0xC8), *range(0xC9, 0xD0), 0xDB, 0xDC, 0xDD])
_FRAMES = _CODING & frozenset(range(0xC0, 0xD0)) - {0xC4, 0xCC}
_RESTARTS = range(0xD0, 0xD8)
_ORIENTATION_TAG = 0x0112


class InvalidJpegError(ValueError):
    """The file is not a readable JPEG."""


@dataclass
class _Parsed:
    jfif: bytes | None = None
    orientation: int | None = None
    parts: list[bytes] = field(default_factory=list)


def _exif_orientation(payload: bytes) -> int | None:
    """Orientation (1 to 8) of an EXIF segment, or `None`."""
    tiff = payload[6:]
    if not payload.startswith(b"Exif\0\0") or len(tiff) < 8:
        return None
    order = {b"II": "little", b"MM": "big"}.get(tiff[:2])
    if order is None:
        return None

    def read(at: int, size: int) -> int:
        return int.from_bytes(tiff[at : at + size], order)

    if read(2, 2) != 42:
        return None
    directory = read(4, 4)
    for index in range(read(directory, 2)):
        entry = directory + 2 + index * 12
        if entry + 12 > len(tiff):
            return None
        if read(entry, 2) == _ORIENTATION_TAG:
            value = read(entry + 8, 2)
            return value if read(entry + 2, 2) == 3 and 1 <= value <= 8 else None
    return None


def _orientation_segment(orientation: int) -> bytes:
    """APP1 reduced to the orientation, big-endian."""
    return (
        b"\xff\xe1\x00\x22Exif\0\0MM\x00\x2a\x00\x00\x00\x08\x00\x01"
        b"\x01\x12\x00\x03\x00\x00\x00\x01\x00"
        + bytes([orientation])
        + b"\x00\x00\x00\x00\x00\x00"
    )


def _is_kept(marker: int, payload: bytes) -> bool:
    if marker in _CODING or marker == _SOS:
        return True
    if marker == _APP2:
        return payload.startswith(b"ICC_PROFILE\0")
    return marker == _APP14 and payload.startswith(b"Adobe") and len(payload) == 12


def _collect(parsed: _Parsed, marker: int, segment: bytes) -> None:
    payload = segment[4:]
    if marker == _APP0 and payload.startswith(b"JFIF\0"):
        if len(payload) < 14:
            raise InvalidJpegError("Truncated JFIF header.")
        if parsed.jfif is None:
            # Thumbnail width and height set to zero: it is not copied.
            parsed.jfif = b"\xff\xe0\x00\x10" + payload[:12] + b"\0\0"
    elif marker == _APP1:
        if parsed.orientation is None:
            parsed.orientation = _exif_orientation(payload)
    elif _is_kept(marker, payload):
        parsed.parts.append(segment)


def _read_marker(data: bytes, at: int) -> tuple[int, int]:
    """The marker at this position, and the position that follows it."""
    if data[at] != 0xFF:
        raise InvalidJpegError("Marker expected.")
    while at < len(data) and data[at] == 0xFF:
        at += 1
    if at >= len(data) or data[at] in (0x00, _SOI):
        raise InvalidJpegError("Unexpected marker.")
    return data[at], at + 1


def _read_segment(data: bytes, marker: int, at: int) -> tuple[bytes, int]:
    """The whole segment whose length starts at this position."""
    length = int.from_bytes(data[at : at + 2])
    end = at + length
    if length < 2 or end > len(data):
        raise InvalidJpegError("Truncated segment.")
    return bytes([0xFF, marker]) + data[at:end], end


def _end_of_scan(data: bytes, at: int) -> int:
    """Position of the marker that follows the compressed data of a scan."""
    while (at := data.find(b"\xff", at)) >= 0 and at + 1 < len(data):
        following = data[at + 1]
        if following not in (0x00, 0xFF) and following not in _RESTARTS:
            return at
        # An FF fill byte can itself open the marker.
        at += 1 if following == 0xFF else 2
    raise InvalidJpegError("Truncated image.")


def _parse(data: bytes) -> _Parsed:
    if data[:2] != b"\xff\xd8":
        raise InvalidJpegError("Not a JPEG.")
    parsed = _Parsed()
    seen: set[int] = set()
    at = 2
    while at < len(data):
        marker, at = _read_marker(data, at)
        if marker == _EOI:
            if _SOS not in seen or not seen & _FRAMES:
                raise InvalidJpegError("JPEG without an image.")
            parsed.parts.append(b"\xff\xd9")
            return parsed
        if marker == 0x01 or marker in _RESTARTS:
            continue  # no length, and no purpose outside a scan
        segment, at = _read_segment(data, marker, at)
        seen.add(marker)
        _collect(parsed, marker, segment)
        if marker == _SOS:
            end = _end_of_scan(data, at)
            parsed.parts.append(data[at:end])
            at = end
    raise InvalidJpegError("Missing end of image.")


def strip_jpeg_metadata(data: bytes) -> bytes:
    """The JPEG without its metadata; `InvalidJpegError` if it is malformed."""
    parsed = _parse(data)
    head = [b"\xff\xd8"]
    if parsed.jfif:
        head.append(parsed.jfif)
    if parsed.orientation not in (None, 1):
        head.append(_orientation_segment(parsed.orientation))
    return b"".join([*head, *parsed.parts])
