import type { CorpusServer } from "./pull-corpus.ts";

interface BenchReading {
  vekn_id: number | null;
  set_code: string | null;
  language: string | null;
}

/**
 * Gurchon Hall files the promos krcg lacks under its `Promo` set; the import of the study set keeps
 * the bench's own code (`BC…`) at the head of the note. A set corrected since on `#/etude` wins.
 */
const LOCAL_PROMO = /\bSet (BC[0-9a-f]{8})\./;

/** The study set held by Gurchon Hall (`/etude`), for an administrator account. */
export function gurchonHall(identifier: string, password: string): CorpusServer {
  return {
    session: { path: "/connexion", body: { identifier, password } },
    benches: "/etude/bancs",
    labels: (bench) => `/etude/bancs/${bench}/etiquettes`,
    image: (id) => `/etude/photos/${id}/image`,
    read: (raw) => {
      const reading = raw.reading as BenchReading | null | undefined;
      const unfiled = raw.set_code === null || raw.set_code === "Promo";
      const promo = unfiled && typeof raw.note === "string" ? LOCAL_PROMO.exec(raw.note)?.[1] : undefined;
      return {
        id: raw.photo_id,
        label: {
          cardId: raw.vekn_id,
          setCode: promo ?? raw.set_code,
          language: raw.language,
          note: raw.note || null,
          capture: raw.capture,
          zoom: raw.zoom,
          straightened: raw.straightened,
          source: raw.source,
          device: raw.device,
          browser: raw.browser,
          verdict: raw.outcome,
          readMs: raw.read_ms,
          reading: reading && { cardId: reading.vekn_id, setCode: reading.set_code, language: reading.language },
        },
      };
    },
  };
}
