import { Dexie, type Table } from "dexie";
import { newUuid } from "../core/ids";
import type { components } from "../../api-client/schema.d.ts";
import type { VtesOfflineDb } from "./db";
import type { ApiClient, VtesOperation } from "./types";

/**
 * Scanned cards waiting for validation (Lot 22): the photo and what the device read on it.
 *
 * A photo is read on the device, sent to the server (`PUT /scans/{id}`, outside the queue: a
 * failed photo never blocks the sync), and then waits on every device of the account. The answer
 * goes through the queue (`scan.confirm`, `scan.delete`); the scan is hidden as soon as it is
 * queued, and comes back if the server refuses it.
 *
 * An IndexedDB database of its own, next to the account's: signing out deletes the mirror, not
 * the photos that could not be sent yet.
 */

/** How long a scan waits for an answer, here as on the server. */
export const SCAN_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/** After this many starts without an end, a photo is given up: reading it stops the page. */
const MAX_ATTEMPTS = 3;

/** What the reading proposes; everything can be corrected before validation. */
export interface ScanReading {
  /** Proposed cards, the most likely first: one to three. */
  cardIds: number[];
  /** Set proposed for the first card. */
  cardSetId: number | null;
  /** False when nothing on the card tells the set: the most likely one is proposed. */
  setSure: boolean;
  /** Language code of the application (`FR`), null if the reading says nothing of it. */
  languageCode: string | null;
}

/** How the photo was taken; the server keeps it for the study of the reading. */
export interface ScanShot {
  capture: components["schemas"]["CaptureMode"];
  zoom?: number;
}

export interface ScanRow {
  id: string;
  /** When the photo was taken, in milliseconds: the scan goes 7 days later. */
  takenAt: number;
  /** Null for a scan sent by another device: its photo is on the server. */
  photo: Blob | null;
  /** Smaller copy, which replaces the photo once the server has it. */
  preview?: Blob | null;
  status: "queued" | "read";
  /** Null once read: no card recognised. */
  reading: ScanReading | null;
  /** Duration of the reading, in milliseconds. */
  readMs?: number;
  attempts?: number;
  shot: ScanShot;
  /** When the server received it; null as long as it is only here. */
  sentAt: number | null;
  /** The server will never take it: it stays here until an answer. */
  refused?: boolean;
  /** The server would keep the photo for the study if the reading is corrected; unknown until sent. */
  keptIfCorrected?: boolean;
}

/** A photo taken for the study, waiting for its label on this device only. */
export interface StudyDraft {
  id: string;
  takenAt: number;
  photo: Blob;
  shot: ScanShot;
}

export class ScansDb extends Dexie {
  declare scans: Table<ScanRow, string>;
  declare studyDrafts: Table<StudyDraft, string>;

  constructor(accountDbName: string) {
    super(`${accountDbName}-scans`);
    this.version(1).stores({ scans: "id, takenAt" });
    this.version(2).stores({ studyDrafts: "id, takenAt" });
  }
}

const opened = new Map<string, ScansDb>();

/** The scans of an account, opened once. */
export function scansDbOf(accountDbName: string): ScansDb {
  let db = opened.get(accountDbName);
  if (!db) {
    db = new ScansDb(accountDbName);
    opened.set(accountDbName, db);
  }
  return db;
}

export async function addScan(
  scans: ScansDb,
  photo: Blob,
  shot: ScanShot = { capture: "gallery" },
  takenAt = Date.now(),
): Promise<string> {
  const id = newUuid();
  await scans.scans.add({ id, takenAt, photo, status: "queued", reading: null, shot, sentAt: null });
  return id;
}

export async function addStudyDraft(scans: ScansDb, photo: Blob, shot: ScanShot): Promise<void> {
  await scans.studyDrafts.add({ id: newUuid(), takenAt: Date.now(), photo, shot });
}

const scanIdOf = ({ operation }: { operation: unknown }): string | undefined =>
  (operation as Partial<Extract<VtesOperation, { type: "scan.delete" }>>).scan_id;

const isScan = (entry: { type: string }) => entry.type.startsWith("scan.");

/** The scans with an answer that the server has not refused. */
async function answeredIds(db: VtesOfflineDb): Promise<Set<string | undefined>> {
  const [queued, settled] = await Promise.all([db.outbox.filter(isScan).toArray(), db.settled.filter(isScan).toArray()]);
  return new Set([...queued.filter((entry) => entry.state !== "rejected"), ...settled].map(scanIdOf));
}

/** The scans waiting for an answer, the oldest first. */
export async function listScans(db: VtesOfflineDb, scans: ScansDb): Promise<ScanRow[]> {
  const [rows, answered] = await Promise.all([scans.scans.orderBy("takenAt").toArray(), answeredIds(db)]);
  return rows.filter((row) => !answered.has(row.id));
}

/** True if a photo waits for the reading. */
export async function hasPhotoToRead(db: VtesOfflineDb, scans: ScansDb): Promise<boolean> {
  return (await listScans(db, scans)).some((row) => row.status === "queued" && row.photo !== null);
}

/**
 * The next photo to read, or `undefined`. Counted before the reading starts: a photo that kills
 * the page would otherwise kill it again at each opening.
 */
export async function takeNextPhoto(db: VtesOfflineDb, scans: ScansDb): Promise<(ScanRow & { photo: Blob }) | undefined> {
  for (const row of await listScans(db, scans)) {
    const { id, photo, status, attempts = 0 } = row;
    if (status !== "queued" || !photo) continue;
    if (attempts < MAX_ATTEMPTS) {
      await scans.scans.update(id, { attempts: attempts + 1 });
      return { ...row, photo };
    }
    await saveReading(scans, id, null);
  }
  return undefined;
}

export interface ReadResult {
  reading: ScanReading | null;
  preview?: Blob | null;
  ms?: number;
}

/** Files what was read; no effect if the scan left meanwhile. */
export async function saveReading(scans: ScansDb, id: string, result: ReadResult | null): Promise<void> {
  const { reading = null, preview = null, ms } = result ?? {};
  await scans.scans.update(id, { status: "read", reading, preview, readMs: ms });
}

/** Gives back a photo whose reading was stopped on purpose: it was not at fault. */
export async function releasePhoto(scans: ScansDb, { id, attempts = 0 }: ScanRow): Promise<void> {
  await scans.scans.update(id, { attempts });
}

/** Deletes the scans older than 7 days, sent or not. */
export async function deleteExpiredScans(scans: ScansDb, now = Date.now()): Promise<void> {
  await scans.scans.where("takenAt").belowOrEqual(now - SCAN_RETENTION_MS).delete();
}

// --- Server ----------------------------------------------------------------

export interface DeviceInfo {
  device: string | null;
  browser: string | null;
}

export async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  // By pieces: one argument per byte would overflow the stack.
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

/** The scan is over for the server: answered elsewhere, or too old. */
const OVER = new Set(["scan_already_handled", "scan_expired"]);

/**
 * Sends the photos already read, one at a time. Stops at the first failure that may pass
 * (network, session, server full): the next call starts again there.
 */
export async function sendScans(client: ApiClient, db: VtesOfflineDb, scans: ScansDb, info: DeviceInfo): Promise<void> {
  const next = async () =>
    (await listScans(db, scans)).find((row) => row.status === "read" && row.sentAt === null && !row.refused && row.photo);
  for (let row = await next(); row?.photo; row = await next()) {
    const { reading } = row;
    const { data, error, response } = await client.PUT("/scans/{scan_id}", {
      params: { path: { scan_id: row.id } },
      body: {
        photo: await toBase64(row.photo),
        taken_at: new Date(row.takenAt).toISOString(),
        capture: row.shot.capture,
        zoom: row.shot.zoom,
        ...info,
        card_ids: reading?.cardIds,
        card_set_id: reading?.cardSetId,
        set_sure: reading?.setSure,
        language_code: reading?.languageCode,
        read_ms: row.readMs,
      },
    });
    if (data) {
      await scans.scans.update(row.id, {
        sentAt: Date.now(),
        photo: row.preview ?? row.photo,
        preview: null,
        keptIfCorrected: data.kept_if_corrected,
      });
    } else if (OVER.has((error as { code?: string } | undefined)?.code ?? "")) {
      await scans.scans.delete(row.id);
    } else if ([409, 413, 422].includes(response.status)) {
      await scans.scans.update(row.id, { refused: true });
    } else {
      return;
    }
  }
}

/** Deletes the scans whose answer the server took. To call before `settled` is pruned. */
export async function forgetAnsweredScans(db: VtesOfflineDb, scans: ScansDb): Promise<void> {
  const ids = (await db.settled.filter(isScan).toArray()).map(scanIdOf);
  await scans.scans.bulkDelete(ids.filter((id) => id !== undefined));
}

type ServerScan = components["schemas"]["ScanRead"];

function fromServer(scan: ServerScan, known: ScanRow | undefined, now: number): ScanRow {
  return {
    shot: { capture: "gallery" },
    ...known,
    photo: known?.preview ?? known?.photo ?? null,
    preview: null,
    id: scan.id,
    takenAt: Date.parse(scan.taken_at),
    status: "read",
    reading:
      scan.card_ids.length === 0
        ? null
        : {
            cardIds: scan.card_ids,
            cardSetId: scan.card_set_id,
            setSure: scan.set_sure,
            languageCode: scan.language_code,
          },
    sentAt: known?.sentAt ?? now,
    keptIfCorrected: scan.kept_if_corrected,
  };
}

/**
 * Brings the scans here in line with the server's list, read at `since`: those of the other
 * devices come in, those answered elsewhere go. A scan sent after `since` is left alone, the list
 * may not have it yet.
 */
export async function mirrorScans(scans: ScansDb, list: readonly ServerScan[], since: number): Promise<void> {
  const waiting = new Set(list.map((scan) => scan.id));
  await scans.transaction("rw", scans.scans, async () => {
    const known = new Map((await scans.scans.toArray()).map((row) => [row.id, row]));
    const gone = [...known.values()].filter((row) => row.sentAt !== null && row.sentAt < since && !waiting.has(row.id));
    await scans.scans.bulkDelete(gone.map((row) => row.id));
    await scans.scans.bulkPut(list.map((scan) => fromServer(scan, known.get(scan.id), since)));
  });
}
