import { describe, expect, it } from "vitest";
import { InvalidJpegError, stripJpegMetadata } from "../collector/jpeg.ts";
import { ascii, exif, FRAME, ICC, includes, JFIF, jpeg, SCAN, segment, TABLES } from "./collector-helpers.ts";

const dirty = [
  ...JFIF,
  ...exif(6),
  ...segment(0xe1, ascii("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>")),
  ...ICC,
  ...segment(0xe2, ascii("MPF\0secret-mpf")),
  ...segment(0xed, ascii("Photoshop 3.0\0secret-iptc")),
  ...segment(0xfe, ascii("secret-comment")),
];

const imageData = (data: Uint8Array): string => Buffer.from(data).toString("hex");
const hex = (bytes: number[]): string => Buffer.from(bytes).toString("hex");

describe("stripJpegMetadata", () => {
  const clean = stripJpegMetadata(jpeg({ before: dirty, trailing: ascii("secret-video") }));

  it("retire GPS, XMP, IPTC, commentaires, MPF et la traîne après la fin d'image", () => {
    for (const secret of ["GPS", "xmpmeta", "secret"]) expect(includes(clean, secret)).toBe(false);
    expect([...clean.slice(-2)]).toEqual([0xff, 0xd9]);
  });

  it("garde le profil ICC, l'en-tête JFIF et les données d'image à l'octet près", () => {
    expect(includes(clean, "ICC_PROFILE")).toBe(true);
    expect(includes(clean, "JFIF")).toBe(true);
    expect(imageData(clean)).toContain(hex([...TABLES, ...FRAME, ...SCAN, 0, 0xff, 0xd9]));
  });

  it("garde l'orientation seule, sous la forme que Tesseract.js lit", () => {
    for (const little of [false, true]) {
      const output = stripJpegMetadata(jpeg({ before: exif(6, little) }));
      expect([...output.slice(0, 500)].join(" ")).toContain("1 18 0 3 0 0 0 1 0 6");
      expect(includes(output, "GPS")).toBe(false);
    }
    expect(includes(stripJpegMetadata(jpeg({ before: exif(1) })), "Exif")).toBe(false);
    expect(includes(stripJpegMetadata(jpeg({ before: exif(42) })), "Exif")).toBe(false);
  });

  it("rend la même chose au second passage", () => {
    expect(stripJpegMetadata(clean)).toEqual(clean);
  });

  it("traverse un JPEG progressif à plusieurs balayages", () => {
    const scan = [...segment(0xda, [1, 1, 0, 0, 0, 0]), 0x77, 0xff, 0xff];
    const progressive = Uint8Array.from([
      0xff, 0xd8, ...TABLES, ...segment(0xc2, [8, 0, 8, 0, 8, 1, 1, 0x11, 0]),
      ...scan, ...segment(0xc4, [0x10]), ...segment(0xfe, ascii("secret")), ...scan, 0xd9,
    ]);
    const output = stripJpegMetadata(progressive);
    expect(includes(output, "secret")).toBe(false);
    expect(output.length).toBe(progressive.length - segment(0xfe, ascii("secret")).length);
  });

  it("retire la vignette d'un en-tête JFIF", () => {
    const thumbnail = segment(0xe0, [...ascii("JFIF\0"), 1, 1, 0, 0, 72, 0, 72, 1, 1, ...ascii("vig")]);
    expect(includes(stripJpegMetadata(jpeg({ before: thumbnail })), "vig")).toBe(false);
  });

  it.each([
    ["vide", []],
    ["PNG", [0x89, 0x50, 0x4e, 0x47]],
    ["SOI seul", [0xff, 0xd8]],
    ["sans image", [0xff, 0xd8, 0xff, 0xd9]],
    ["longueur nulle", [0xff, 0xd8, 0xff, 0xdb, 0, 0, 0xff, 0xd9]],
    ["longueur au-delà du fichier", [0xff, 0xd8, 0xff, 0xdb, 0xff, 0xff, 1]],
    ["sans fin d'image", [0xff, 0xd8, ...TABLES, ...FRAME, ...SCAN]],
    ["remplissage sans fin", [0xff, 0xd8, 0xff, 0xff, 0xff]],
    ["octets hors segment", [0xff, 0xd8, 0x00, 0x01]],
  ])("refuse un fichier %s", (_, bytes) => {
    expect(() => stripJpegMetadata(Uint8Array.from(bytes))).toThrow(InvalidJpegError);
  });

  it("ne lève que InvalidJpegError sur des troncatures et des octets abîmés", () => {
    const source = jpeg({ before: dirty });
    for (let at = 0; at < source.length; at += 1) {
      for (const input of [source.slice(0, at), source.map((b, i) => (i === at ? 0xff : b)), source.map((b, i) => (i === at ? 0 : b))]) {
        try {
          stripJpegMetadata(input);
        } catch (error) {
          expect(error).toBeInstanceOf(InvalidJpegError);
        }
      }
    }
  });
});
