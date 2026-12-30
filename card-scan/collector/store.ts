/**
 * Les photos sur disque : `photos/<id>.jpg` et `photos/<id>.json`. Le JSON
 * s'écrit en dernier et s'efface en premier : c'est lui qui fait foi. Pas de
 * base de données.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdir, open, readFile, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Capture } from "../bench/metrics.ts";
import type { PhotoLabel } from "./labels.ts";

export const PHOTO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface PhotoRecord extends PhotoLabel {
  id: string;
  /** Compte qui a envoyé la photo ; absent sur celles d'avant les comptes. */
  author?: string;
  /** Mode de prise de vue ; absent sur les photos d'avant la marque. */
  capture?: Capture;
  zoom?: number;
  /** Angle appliqué par la page avant l'envoi ; absent sur une photo envoyée telle quelle. */
  straightened?: number;
  uploadedAt: string;
  /** Empreinte de l'image stockée, métadonnées déjà retirées. */
  sha256: string;
  bytes: number;
}

/** Les conditions de la prise, fixées à l'envoi et jamais corrigées. */
export type Shot = Pick<PhotoRecord, "capture" | "zoom" | "straightened">;

export type PutOutcome =
  | { status: "created" | "same"; record: PhotoRecord }
  | { status: "conflict" | "quota" };

export interface PhotoStore {
  /** Les photos dans l'ordre d'envoi. */
  list(): PhotoRecord[];
  get(id: string): PhotoRecord | undefined;
  put(id: string, image: Uint8Array, label: PhotoLabel, author: string, shot?: Shot): Promise<PutOutcome>;
  relabel(id: string, label: PhotoLabel): Promise<PhotoRecord | undefined>;
  remove(id: string): Promise<boolean>;
  image(id: string): Promise<Buffer | undefined>;
  /** Attend la fin des écritures en cours. */
  idle(): Promise<unknown>;
}

async function writeAtomic(dir: string, name: string, data: Uint8Array | string): Promise<void> {
  const temporary = join(dir, `.tmp-${randomBytes(8).toString("hex")}`);
  try {
    const file = await open(temporary, "wx", 0o600);
    try {
      await file.writeFile(data);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, join(dir, name));
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** La photo décrite par `<id>.json`, ou nulle si le JSON ou l'image manque ou ne colle pas. */
async function readRecord(dir: string, id: string): Promise<PhotoRecord | null> {
  try {
    const record = JSON.parse(await readFile(join(dir, `${id}.json`), "utf8")) as PhotoRecord;
    const image = await readFile(join(dir, `${id}.jpg`));
    if (record.id !== id || !Array.isArray(record.conditions)) return null;
    return { ...record, bytes: image.length };
  } catch {
    return null;
  }
}

async function loadRecords(dir: string): Promise<Map<string, PhotoRecord>> {
  const records = new Map<string, PhotoRecord>();
  for (const name of await readdir(dir)) {
    const id = name.slice(0, -".json".length);
    if (!name.endsWith(".json") || !PHOTO_ID.test(id)) continue;
    const record = await readRecord(dir, id);
    if (record) records.set(id, record);
    else console.warn(`Photo ignorée, étiquette ou image illisible : ${id}`);
  }
  return records;
}

export async function openStore(dataDir: string, maxTotalBytes: number): Promise<PhotoStore> {
  const dir = join(dataDir, "photos");
  await mkdir(dir, { recursive: true });
  const records = await loadRecords(dir);
  let total = [...records.values()].reduce((sum, record) => sum + record.bytes, 0);

  // Les écritures passent une à une : deux envois du même id ne se croisent pas.
  let queue: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task);
    queue = run.catch(() => undefined);
    return run;
  };

  const save = async (record: PhotoRecord): Promise<PhotoRecord> => {
    await writeAtomic(dir, `${record.id}.json`, JSON.stringify(record, null, 2));
    records.set(record.id, record);
    return record;
  };

  return {
    list: () =>
      [...records.values()].sort(
        (a, b) => a.uploadedAt.localeCompare(b.uploadedAt) || a.id.localeCompare(b.id),
      ),
    get: (id) => records.get(id),
    put: (id, image, label, author, shot) =>
      exclusive(async () => {
        const sha256 = createHash("sha256").update(image).digest("hex");
        const existing = records.get(id);
        if (existing) {
          if (existing.sha256 !== sha256 || existing.author !== author) return { status: "conflict" };
          return { status: "same", record: await save({ ...existing, ...label }) };
        }
        if (total + image.length > maxTotalBytes) return { status: "quota" };
        await writeAtomic(dir, `${id}.jpg`, image);
        const uploadedAt = new Date().toISOString();
        const record = await save({ id, author, ...shot, ...label, uploadedAt, sha256, bytes: image.length });
        total += record.bytes;
        return { status: "created", record };
      }),
    relabel: (id, label) =>
      exclusive(async () => {
        const existing = records.get(id);
        return existing ? save({ ...existing, ...label }) : undefined;
      }),
    remove: (id) =>
      exclusive(async () => {
        const existing = records.get(id);
        if (!existing) return false;
        await rm(join(dir, `${id}.json`), { force: true });
        records.delete(id);
        total -= existing.bytes;
        await rm(join(dir, `${id}.jpg`), { force: true });
        return true;
      }),
    image: async (id) => (records.has(id) ? readFile(join(dir, `${id}.jpg`)) : undefined),
    idle: () => queue,
  };
}
