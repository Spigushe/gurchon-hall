import {
  hasPhotoToRead,
  releasePhoto,
  saveReading,
  takeNextPhoto,
  type ScansDb,
  type VtesOfflineDb,
} from "../../offline/vtes";
import type { CardReader } from "./scanClient";

/** `unavailable`: the engine did not load; the photos wait, nothing is lost. */
export type QueueState = "idle" | "loading" | "reading" | "unavailable";

/** Without a photo for that long, the reader and its memory go. */
const IDLE_MS = 60_000;

/**
 * Reads the waiting photos, one at a time, the oldest first, whatever the screen open. The engine
 * loads at the first photo and serves the next ones.
 */
export class ScanQueue {
  private state: QueueState = "idle";
  private reader: CardReader | null = null;
  private running = false;
  private open = false;
  private idleTimer: number | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly db: VtesOfflineDb,
    private readonly scans: ScansDb,
    private readonly openReader: () => Promise<CardReader>,
    private readonly idleMs = IDLE_MS,
  ) {}

  readonly snapshot = (): QueueState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** A closed queue can open again. */
  start(): void {
    this.open = true;
    void this.wake();
  }

  /** To call when a photo arrives, or to try again after a failed loading. */
  async wake(): Promise<void> {
    if (this.running || !this.open) return;
    this.running = true;
    window.clearTimeout(this.idleTimer);
    try {
      while (this.open && (await this.readNext()));
    } catch (error) {
      // Database closed or full: the next photo, or the next start, tries again.
      console.error("[scan] reading queue stopped", error);
      this.set("idle");
    } finally {
      this.running = false;
      if (this.reader) this.idleTimer = window.setTimeout(() => this.closeReader(), this.idleMs);
    }
  }

  close(): void {
    this.open = false;
    window.clearTimeout(this.idleTimer);
    this.closeReader();
  }

  private closeReader(): void {
    this.reader?.close();
    this.reader = null;
  }

  private set(state: QueueState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  /** True if there is more to do. */
  private async readNext(): Promise<boolean> {
    if (!(await hasPhotoToRead(this.db, this.scans))) {
      this.set("idle");
      return false;
    }
    // Before taking the photo: an engine that does not load is not the photo's fault.
    const reader = await this.ensureReader();
    const next = reader && (await takeNextPhoto(this.db, this.scans));
    if (!next) return reader !== null;
    this.set("reading");
    try {
      await saveReading(this.scans, next.id, await reader.read(next.photo));
    } catch {
      // Reader closed during the reading: the photo is still to read. Otherwise it cannot be
      // read, and the card is chosen by hand.
      if (this.reader === reader) await saveReading(this.scans, next.id, null);
      else await releasePhoto(this.scans, next);
    }
    return true;
  }

  private async ensureReader(): Promise<CardReader | null> {
    if (this.reader) return this.reader;
    this.set("loading");
    try {
      const reader = await this.openReader();
      if (!this.open) {
        reader.close();
        return null;
      }
      this.reader = reader;
      return reader;
    } catch {
      this.set("unavailable");
      return null;
    }
  }
}
