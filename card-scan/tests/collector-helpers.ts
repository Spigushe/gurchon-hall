// Fabrique de JPEG synthétiques et service monté sur un port libre, pour les tests de la collecte.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { createCollector } from "../collector/app.ts";
import type { CollectorConfig } from "../collector/config.ts";
import { sampleCatalog } from "./fixtures/sample.ts";

export const ADMIN = { name: "martin", role: "admin", password: "admin-de-test-0123" } as const;
export const ALICE = { name: "alice", role: "member", password: "alice-de-test-0123" } as const;
export const BRUNO = { name: "bruno", role: "member", password: "bruno-de-test-0123" } as const;

export const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

export const segment = (marker: number, payload: number[]): number[] => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];

/** APP1 EXIF avec l'orientation et un bloc qui figure les coordonnées GPS. */
export function exif(orientation: number, little = false): number[] {
  const u16 = (v: number): number[] => (little ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff]);
  const u32 = (v: number): number[] => (little ? [...u16(v), 0, 0] : [0, 0, ...u16(v)]);
  return segment(0xe1, [
    ...ascii("Exif\0\0"),
    ...ascii(little ? "II" : "MM"),
    ...u16(42),
    ...u32(8),
    ...u16(1),
    ...u16(0x0112),
    ...u16(3),
    ...u32(1),
    ...u16(orientation),
    0,
    0,
    ...u32(0),
    ...ascii("GPS-48.8566N-2.3522E"),
  ]);
}

export const JFIF = segment(0xe0, [...ascii("JFIF\0"), 1, 1, 0, 0, 72, 0, 72, 0, 0]);
export const ICC = segment(0xe2, [...ascii("ICC_PROFILE\0"), 1, 1, 9, 9, 9]);
export const TABLES = [...segment(0xdb, [0, ...Array<number>(64).fill(1)]), ...segment(0xc4, [0, ...Array<number>(16).fill(0)])];
export const FRAME = segment(0xc0, [8, 0, 8, 0, 8, 1, 1, 0x11, 0]);
/** Un balayage, avec un FF échappé et un marqueur de reprise dans les données. */
export const SCAN = [...segment(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];

export interface JpegOptions {
  before?: number[];
  body?: number;
  trailing?: number[];
}

/** `body` change les données d'image, donc l'empreinte. */
export function jpeg({ before = [], body = 0, trailing = [] }: JpegOptions = {}): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([0xff, 0xd8, ...before, ...TABLES, ...FRAME, ...SCAN, body, 0xff, 0xd9, ...trailing]);
}

export const includes = (data: Uint8Array, text: string): boolean => Buffer.from(data).includes(text, 0, "latin1");

export interface Harness {
  url: string;
  dir: string;
  config: CollectorConfig;
  cookie: string;
  /** Se connecte et garde la session pour les appels suivants. */
  as(account: { name: string; password: string }): Promise<void>;
  api(path: string, init?: RequestInit): Promise<Response>;
  put(id: string, image: Uint8Array<ArrayBuffer>, label: unknown, type?: string): Promise<Response>;
  restart(): Promise<void>;
  stop(): Promise<void>;
}

export async function startCollector(overrides: Partial<CollectorConfig> = {}): Promise<Harness> {
  const dir = await mkdtemp(join(tmpdir(), "collector-"));
  const catalogPath = join(dir, "catalog.json");
  await writeFile(catalogPath, JSON.stringify(sampleCatalog));
  const config: CollectorConfig = {
    port: 0,
    host: "127.0.0.1",
    dataDir: join(dir, "data"),
    catalogPath,
    accounts: [ADMIN, ALICE, BRUNO],
    secureCookie: false,
    maxTotalBytes: 100 * 1024 * 1024,
    ...overrides,
  };
  let collector = await createCollector(config);
  const listen = async (): Promise<string> => {
    await new Promise<void>((resolve) => collector.server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(collector.server.address() as AddressInfo).port}`;
  };
  const close = async (): Promise<void> => {
    collector.server.closeAllConnections();
    await collector.close();
  };
  const harness: Harness = {
    url: await listen(),
    dir,
    config,
    cookie: "",
    api: (path, init = {}) =>
      fetch(`${harness.url}${path}`, { ...init, headers: { Cookie: harness.cookie, ...init.headers } }),
    put: (id, image, label, type = "image/jpeg") =>
      harness.api(`/api/photos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": type, "X-Card-Label": encodeURIComponent(JSON.stringify(label)) },
        body: image,
      }),
    async as({ name, password }) {
      const login = await harness.api("/api/session", { method: "POST", body: JSON.stringify({ name, password }) });
      harness.cookie = login.headers.getSetCookie()[0]!.split(";")[0]!;
    },
    async restart() {
      await close();
      collector = await createCollector(config);
      harness.url = await listen();
    },
    async stop() {
      await close();
      await rm(dir, { recursive: true, force: true });
    },
  };
  await harness.as(ADMIN);
  return harness;
}
