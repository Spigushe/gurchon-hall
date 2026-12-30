/**
 * Rapatriement du jeu d'étude : les photos une fois dans `<out>/photos/`, un
 * `labels.json` par banc dans `<out>/<banc>/`. Rien n'est supprimé en local.
 * Tout ce que le serveur envoie est vérifié avant de devenir un chemin.
 */
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseAccounts } from "./accounts.ts";
import { CAPTURES } from "../bench/metrics.ts";
import type { CorpusLabel } from "../bench/metrics.ts";

const BENCH_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PHOTO_FILE = /^\.\.\/photos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg$/;

/** Le fichier des comptes sur le poste, depuis `card-scan/` (ignoré par git). */
export const ACCOUNTS_FILE = "../ops/secrets/card_scan/accounts.txt";

export interface Credentials {
  name: string;
  password: string;
}

export interface PullOptions extends Credentials {
  url: string;
  out: string;
}

/** Le premier administrateur du fichier des comptes : lui seul peut tout rapatrier. */
export async function adminFrom(path: string): Promise<Credentials> {
  const accounts = parseAccounts(await readFile(path, "utf8"));
  return accounts.find((account) => account.role === "admin")!;
}

export interface PullReport {
  downloaded: number;
  alreadyThere: number;
  benches: Record<string, number>;
}

function baseUrl(raw: string): URL {
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) throw new Error("Le mot de passe ne part qu'en https (ou vers ce poste).");
  return url;
}

const REFUSALS: Record<number, string> = {
  401: "nom ou mot de passe refusé",
  403: "réservé à un compte admin",
};

async function request(url: URL, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { ...init, redirect: "error" });
  if (!response.ok) {
    const reason = REFUSALS[response.status] ?? `HTTP ${response.status}`;
    throw new Error(`${url.pathname} : ${reason}`);
  }
  return response;
}

async function login(base: URL, { name, password }: Credentials): Promise<string> {
  const response = await request(new URL("/api/session", base), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, password }),
  });
  const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
  if (!cookie) throw new Error("Le serveur n'a pas rendu de session.");
  return cookie;
}

const isCode = (value: unknown, pattern: RegExp): boolean =>
  value === null || (typeof value === "string" && pattern.test(value));

/** Vérifie une ligne reçue et la reconstruit champ par champ. */
function checkedLabel(raw: unknown): { id: string; label: CorpusLabel } {
  const entry = (raw ?? {}) as Partial<CorpusLabel>;
  const id = typeof entry.file === "string" ? PHOTO_FILE.exec(entry.file)?.[1] : undefined;
  const valid =
    id !== undefined &&
    Number.isInteger(entry.cardId) &&
    isCode(entry.setCode, /^[A-Za-z0-9]{1,12}$/) &&
    isCode(entry.language, /^[a-z]{2}$/) &&
    (entry.note === undefined || typeof entry.note === "string") &&
    (entry.capture === undefined || CAPTURES.includes(entry.capture)) &&
    (entry.zoom === undefined || (typeof entry.zoom === "number" && entry.zoom > 0)) &&
    (entry.straightened === undefined || typeof entry.straightened === "number");
  if (!valid) throw new Error("Étiquette reçue invalide, rapatriement arrêté.");
  const label: CorpusLabel = {
    file: `../photos/${id}.jpg`,
    cardId: entry.cardId!,
    setCode: entry.setCode,
    language: entry.language,
    ...(entry.note === undefined ? {} : { note: entry.note }),
    ...(entry.capture === undefined ? {} : { capture: entry.capture }),
    ...(entry.zoom === undefined ? {} : { zoom: entry.zoom }),
    ...(entry.straightened === undefined ? {} : { straightened: entry.straightened }),
  };
  return { id, label };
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

async function arrayFrom(response: Response): Promise<unknown[]> {
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error("Réponse inattendue du serveur.");
  return value;
}

type Get = (path: string) => Promise<Response>;

/** Les étiquettes de chaque banc et les photos qu'elles citent. */
async function fetchBenches(get: Get): Promise<{ benches: Map<string, CorpusLabel[]>; ids: Set<string> }> {
  const benches = new Map<string, CorpusLabel[]>();
  const ids = new Set<string>();
  for (const bench of await arrayFrom(await get("/api/benches"))) {
    const name = (bench as { name?: unknown } | null)?.name;
    if (typeof name !== "string" || !BENCH_NAME.test(name) || name === "photos") {
      throw new Error("Nom de banc reçu invalide, rapatriement arrêté.");
    }
    const entries = (await arrayFrom(await get(`/api/benches/${name}/labels`))).map(checkedLabel);
    for (const { id } of entries) ids.add(id);
    benches.set(name, entries.map((entry) => entry.label));
  }
  return { benches, ids };
}

/** Télécharge une photo si elle manque ; dit si elle l'a été. */
async function download(get: Get, out: string, id: string): Promise<boolean> {
  const path = join(out, "photos", `${id}.jpg`);
  if (await present(path)) return false;
  const image = await get(`/api/photos/${id}/image`);
  await writeAtomic(path, new Uint8Array(await image.arrayBuffer()));
  return true;
}

export async function pullCorpus(options: PullOptions): Promise<PullReport> {
  const base = baseUrl(options.url);
  const cookie = await login(base, options);
  const get: Get = (path) => request(new URL(path, base), { headers: { Cookie: cookie } });
  const { benches, ids } = await fetchBenches(get);

  const report: PullReport = { downloaded: 0, alreadyThere: 0, benches: {} };
  await mkdir(join(options.out, "photos"), { recursive: true });
  for (const id of ids) {
    if (await download(get, options.out, id)) report.downloaded += 1;
    else report.alreadyThere += 1;
  }

  // Les étiquettes après les photos : un labels.json ne cite que des fichiers présents.
  for (const [name, labels] of benches) {
    await mkdir(join(options.out, name), { recursive: true });
    await writeAtomic(join(options.out, name, "labels.json"), `${JSON.stringify(labels, null, 2)}\n`);
    report.benches[name] = labels.length;
  }
  return report;
}
