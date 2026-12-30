/**
 * Retrait des métadonnées d'un JPEG, sans réencoder : les données d'image
 * restent octet pour octet celles du téléphone. Fonctions pures.
 *
 * Gardés : les tables et les segments nécessaires au décodage (JPEG progressif
 * compris), l'en-tête JFIF sans sa vignette, le profil ICC (APP2) et le segment
 * Adobe (APP14), qui règlent les couleurs. Tout le reste part (EXIF et GPS,
 * XMP, APP13, commentaires, MPF, ce qui suit la fin d'image). L'orientation,
 * si elle diffère de 1, revient dans un EXIF réduit à ce seul champ.
 */

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;

/** Segments de codage gardés tels quels : SOF, DHT, DAC, DQT, DNL, DRI. */
const CODING = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcc, 0xcd, 0xce, 0xcf,
  0xdb, 0xdc, 0xdd,
]);

const isFrame = (marker: number): boolean =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

export class InvalidJpegError extends Error {
  constructor(message = "JPEG illisible") {
    super(message);
    this.name = "InvalidJpegError";
  }
}

function startsWith(data: Uint8Array, text: string): boolean {
  if (data.length < text.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (data[i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/** Orientation (1 à 8) d'un segment APP1 EXIF, ou nulle. Toutes les lectures sont bornées. */
function exifOrientation(payload: Uint8Array): number | null {
  if (!startsWith(payload, "Exif\0\0")) return null;
  const tiff = payload.subarray(6);
  if (tiff.length < 8) return null;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = startsWith(tiff, "II");
  if (!little && !startsWith(tiff, "MM")) return null;
  if (view.getUint16(2, little) !== 42) return null;
  const ifd = view.getUint32(4, little);
  if (ifd + 2 > tiff.length) return null;
  const count = view.getUint16(ifd, little);
  for (let i = 0; i < count; i += 1) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) return null;
    if (view.getUint16(entry, little) !== 0x0112) continue;
    if (view.getUint16(entry + 2, little) !== 3) return null;
    const value = view.getUint16(entry + 8, little);
    return value >= 1 && value <= 8 ? value : null;
  }
  return null;
}

/**
 * APP1 réduit à l'orientation, en gros-boutiste : c'est la suite d'octets que
 * Tesseract.js cherche dans les 500 premiers pour redresser l'image.
 */
function orientationSegment(orientation: number): Uint8Array {
  return Uint8Array.from([
    0xff, APP1, 0x00, 0x22,
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
}

/** JFIF sans la vignette qu'il peut embarquer. */
function jfifWithoutThumbnail(payload: Uint8Array): Uint8Array {
  if (payload.length < 14) throw new InvalidJpegError("En-tête JFIF tronqué");
  const segment = new Uint8Array(18);
  segment.set([0xff, APP0, 0x00, 0x10]);
  segment.set(payload.subarray(0, 12), 4);
  return segment;
}

/** Le segment à recopier, ou nul s'il faut le jeter. */
function keptSegment(marker: number, segment: Uint8Array): Uint8Array | null {
  const payload = segment.subarray(4);
  if (CODING.has(marker) || marker === SOS) return segment;
  if (marker === APP2) return startsWith(payload, "ICC_PROFILE\0") ? segment : null;
  if (marker === APP14) return startsWith(payload, "Adobe") && payload.length === 12 ? segment : null;
  return null;
}

/** Position du prochain marqueur après les données compressées d'un balayage. */
function endOfScan(data: Uint8Array, from: number): number {
  let at = from;
  while (at + 1 < data.length) {
    const next = data[at + 1]!;
    const isMarker = data[at] === 0xff && next !== 0x00 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7);
    if (isMarker) return at;
    at += 1;
  }
  throw new InvalidJpegError("Image tronquée");
}

interface Parsed {
  jfif: Uint8Array | null;
  orientation: number | null;
  parts: Uint8Array[];
}

/** Lit le marqueur à la position donnée et rend aussi la position qui le suit. */
function readMarker(data: Uint8Array, at: number): { marker: number; next: number } {
  if (data[at] !== 0xff) throw new InvalidJpegError("Marqueur attendu");
  let pos = at + 1;
  while (data[pos] === 0xff) pos += 1;
  const marker = data[pos];
  if (marker === undefined || marker === 0x00 || marker === SOI) throw new InvalidJpegError("Marqueur inattendu");
  return { marker, next: pos + 1 };
}

/** Le segment complet (FF, marqueur, longueur, contenu) dont la longueur commence à `at`. */
function readSegment(data: Uint8Array, marker: number, at: number): { segment: Uint8Array; next: number } {
  if (at + 2 > data.length) throw new InvalidJpegError("Segment tronqué");
  const length = (data[at]! << 8) | data[at + 1]!;
  if (length < 2 || at + length > data.length) throw new InvalidJpegError("Longueur de segment fausse");
  const segment = new Uint8Array(length + 2);
  segment.set([0xff, marker]);
  segment.set(data.subarray(at, at + length), 2);
  return { segment, next: at + length };
}

function collect(parsed: Parsed, marker: number, segment: Uint8Array): void {
  const payload = segment.subarray(4);
  if (marker === APP0 && startsWith(payload, "JFIF\0")) parsed.jfif ??= jfifWithoutThumbnail(payload);
  else if (marker === APP1) parsed.orientation ??= exifOrientation(payload);
  else {
    const kept = keptSegment(marker, segment);
    if (kept) parsed.parts.push(kept);
  }
}

function parse(data: Uint8Array): Parsed {
  if (data[0] !== 0xff || data[1] !== SOI) throw new InvalidJpegError("Ce n'est pas un JPEG");
  const parsed: Parsed = { jfif: null, orientation: null, parts: [] };
  let frame = false;
  let scan = false;
  let at = 2;
  while (at < data.length) {
    const { marker, next } = readMarker(data, at);
    at = next;
    if (marker === EOI) {
      if (!frame || !scan) throw new InvalidJpegError("JPEG sans image");
      parsed.parts.push(Uint8Array.from([0xff, EOI]));
      return parsed;
    }
    // Marqueurs sans longueur, qui n'ont rien à faire hors d'un balayage.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const read = readSegment(data, marker, at);
    at = read.next;
    frame ||= isFrame(marker);
    collect(parsed, marker, read.segment);
    if (marker === SOS) {
      scan = true;
      const end = endOfScan(data, at);
      parsed.parts.push(data.subarray(at, end));
      at = end;
    }
  }
  throw new InvalidJpegError("Fin d'image absente");
}

/** Rend le JPEG sans ses métadonnées. Lève `InvalidJpegError` s'il est malformé. */
export function stripJpegMetadata(data: Uint8Array): Uint8Array {
  const { jfif, orientation, parts } = parse(data);
  const head: Uint8Array[] = [Uint8Array.from([0xff, SOI])];
  if (jfif) head.push(jfif);
  if (orientation !== null && orientation !== 1) head.push(orientationSegment(orientation));
  const all = [...head, ...parts];
  const output = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of all) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
