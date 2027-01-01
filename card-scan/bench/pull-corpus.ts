/**
 * Brings the study set back from a server: the photos once in `<out>/photos/`, one
 * `labels.json` per bench in `<out>/<bench>/`. Nothing is deleted locally. Everything the
 * server sends is checked before it becomes a path.
 */
import { mkdir, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CAPTURES, SOURCES, VERDICTS } from "./metrics.ts";
import type { CorpusLabel } from "./metrics.ts";

const BENCH_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PHOTO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Where a server keeps what we come for. */
export interface CorpusServer {
  /** Signing in: its path and its body, credentials included. */
  session: { path: string; body: Record<string, string> };
  benches: string;
  labels: (bench: string) => string;
  image: (id: string) => string;
  /** Puts a received row in the format of `labels.json`, without checking anything. */
  read: (raw: Record<string, unknown>) => { id: unknown; label: Record<string, unknown> };
}

export interface PullReport {
  downloaded: number;
  alreadyThere: number;
  benches: Record<string, number>;
}

function baseUrl(raw: string): URL {
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) throw new Error("The password only leaves over https (or to this computer).");
  return url;
}

const REFUSALS: Record<number, string> = {
  401: "wrong name or password",
  403: "reserved for an admin account",
};

async function request(url: URL, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { ...init, redirect: "error" });
  if (!response.ok) {
    const reason = REFUSALS[response.status] ?? `HTTP ${response.status}`;
    throw new Error(`${url.pathname}: ${reason}`);
  }
  return response;
}

async function login(base: URL, { path, body }: CorpusServer["session"]): Promise<string> {
  const response = await request(new URL(path, base), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
  if (!cookie) throw new Error("The server returned no session.");
  return cookie;
}

type Check = (value: unknown) => boolean;
const code =
  (pattern: RegExp): Check =>
  (value) =>
    value === null || (typeof value === "string" && pattern.test(value));
const text: Check = (value) => typeof value === "string";
const number: Check = (value) => typeof value === "number" && Number.isFinite(value);
const positive: Check = (value) => number(value) && (value as number) > 0;
const oneOf =
  (values: readonly unknown[]): Check =>
  (value) =>
    values.includes(value);

const SET_CODE = code(/^[\w .:-]{1,30}$/);
const LANGUAGE = code(/^[a-z]{2}$/);

const REQUIRED: Record<string, Check> = { cardId: Number.isInteger, setCode: SET_CODE, language: LANGUAGE };
const OPTIONAL: Record<string, Check> = {
  note: text,
  capture: oneOf(CAPTURES),
  zoom: positive,
  straightened: number,
  source: oneOf(SOURCES),
  device: text,
  browser: text,
  verdict: oneOf(VERDICTS),
  readMs: number,
  reading: (value) => {
    const reading = (value ?? {}) as Record<string, unknown>;
    return (
      (reading.cardId === null || Number.isInteger(reading.cardId)) &&
      SET_CODE(reading.setCode) &&
      LANGUAGE(reading.language)
    );
  },
};

/** Checks a row and rebuilds it field by field; an optional null field is left out. */
function checkedLabel(id: unknown, raw: Record<string, unknown>): CorpusLabel {
  const optional = Object.keys(OPTIONAL).filter((key) => raw[key] !== undefined && raw[key] !== null);
  const valid =
    typeof id === "string" &&
    PHOTO_ID.test(id) &&
    Object.entries(REQUIRED).every(([key, check]) => check(raw[key])) &&
    optional.every((key) => OPTIONAL[key]!(raw[key]));
  if (!valid) throw new Error("Invalid label received, stopped.");
  const kept = [...Object.keys(REQUIRED), ...optional].map((key) => [key, raw[key]]);
  return { file: `../photos/${id}.jpg`, ...Object.fromEntries(kept) } as CorpusLabel;
}

async function writeAtomic(path: string, data: Uint8Array | string): Promise<void> {
  await writeFile(`${path}.part`, data);
  await rename(`${path}.part`, path);
}

const present = (path: string): Promise<boolean> =>
  stat(path).then(
    (info) => info.size > 0,
    () => false,
  );

async function arrayFrom(response: Response): Promise<Record<string, unknown>[]> {
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error("Unexpected answer from the server.");
  return value.map((entry: unknown) => (entry ?? {}) as Record<string, unknown>);
}

type Get = (path: string) => Promise<Response>;

/** The labels of each bench and the photos they name. */
async function fetchBenches(get: Get, server: CorpusServer): Promise<{ benches: Map<string, CorpusLabel[]>; ids: Set<string> }> {
  const benches = new Map<string, CorpusLabel[]>();
  const ids = new Set<string>();
  for (const { name } of await arrayFrom(await get(server.benches))) {
    if (typeof name !== "string" || !BENCH_NAME.test(name) || name === "photos") {
      throw new Error("Invalid bench name received, stopped.");
    }
    const labels = (await arrayFrom(await get(server.labels(name)))).map((raw) => {
      const { id, label } = server.read(raw);
      const checked = checkedLabel(id, label);
      ids.add(id as string);
      return checked;
    });
    benches.set(name, labels);
  }
  return { benches, ids };
}

/** Downloads a photo if it is missing; says whether it did. */
async function download(get: Get, out: string, id: string, path: string): Promise<boolean> {
  const file = join(out, "photos", `${id}.jpg`);
  if (await present(file)) return false;
  const image = await get(path);
  await writeAtomic(file, new Uint8Array(await image.arrayBuffer()));
  return true;
}

export async function pullCorpus({ url, out, server }: { url: string; out: string; server: CorpusServer }): Promise<PullReport> {
  const base = baseUrl(url);
  const cookie = await login(base, server.session);
  const get: Get = (path) => request(new URL(path, base), { headers: { Cookie: cookie } });
  const { benches, ids } = await fetchBenches(get, server);

  const report: PullReport = { downloaded: 0, alreadyThere: 0, benches: {} };
  await mkdir(join(out, "photos"), { recursive: true });
  for (const id of ids) {
    if (await download(get, out, id, server.image(id))) report.downloaded += 1;
    else report.alreadyThere += 1;
  }

  // The labels after the photos: a labels.json only names files that are there.
  for (const [name, labels] of benches) {
    await mkdir(join(out, name), { recursive: true });
    await writeAtomic(join(out, name, "labels.json"), `${JSON.stringify(labels, null, 2)}\n`);
    report.benches[name] = labels.length;
  }
  return report;
}
