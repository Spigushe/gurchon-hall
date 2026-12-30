/**
 * Le service de collecte : la page, son API et le stockage. `server.ts` le
 * lance ; les tests le montent sur un port libre.
 */
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import type { ScanCard } from "../src/types.ts";
import type { CorpusLabel } from "../bench/metrics.ts";
import { createAuth } from "./auth.ts";
import type { Auth, User } from "./auth.ts";
import { BENCHES, findBench } from "./benches.ts";
import type { BenchPhoto } from "./benches.ts";
import { createCardSearch, loadCatalog, publicCard } from "./cards.ts";
import type { CardSearch } from "./cards.ts";
import { ConfigError } from "./config.ts";
import type { CollectorConfig } from "./config.ts";
import { HttpError, parseJson, readBody, send, sendJson } from "./http.ts";
import { InvalidJpegError, stripJpegMetadata } from "./jpeg.ts";
import { CONDITIONS, LabelError, LANGUAGES, NOTE_MAX, parseCapture, parseLabel, parseStraightened, parseZoom } from "./labels.ts";
import { openStore, PHOTO_ID } from "./store.ts";
import type { PhotoRecord, PhotoStore } from "./store.ts";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_JSON_BYTES = 16 * 1024;

const STATIC_FILES: Record<string, [file: string, type: string]> = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/api.js": ["api.js", "text/javascript; charset=utf-8"],
  "/dom.js": ["dom.js", "text/javascript; charset=utf-8"],
  "/filter.js": ["filter.js", "text/javascript; charset=utf-8"],
  "/label-form.js": ["label-form.js", "text/javascript; charset=utf-8"],
  "/image.js": ["image.js", "text/javascript; charset=utf-8"],
  "/queue.js": ["queue.js", "text/javascript; charset=utf-8"],
  "/detect.js": ["detect.js", "text/javascript; charset=utf-8"],
  "/auto-camera.js": ["auto-camera.js", "text/javascript; charset=utf-8"],
  "/straighten.js": ["straighten.js", "text/javascript; charset=utf-8"],
  "/straighten-worker.js": ["straighten-worker.js", "text/javascript; charset=utf-8"],
};

interface Context {
  auth: Auth;
  store: PhotoStore;
  cards: ReadonlyMap<number, ScanCard>;
  search: CardSearch;
  assets: Map<string, { body: Buffer; type: string }>;
}

interface Request {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  /** La personne connectée. */
  user: User;
  /** Les groupes capturés par le motif de la route. */
  params: string[];
}

/** La demande de connexion, seule à arriver sans session. */
type LoginRequest = Omit<Request, "user">;

type Handler = (context: Context, request: Request) => Promise<void> | void;

interface Route {
  method: string;
  path: RegExp;
  /** Réservée aux administrateurs. */
  admin?: boolean;
  handler: Handler;
}

function benchPhotos({ store, cards }: Context): BenchPhoto[] {
  return store.list().map((record) => ({
    ...record,
    printings: cards.get(record.cardId)?.printings ?? [],
  }));
}

function photoView(context: Context, record: PhotoRecord) {
  const card = context.cards.get(record.cardId);
  const { sha256, ...shown } = record;
  return { ...shown, cardName: card?.name ?? "Unknown card", card: card ? publicCard(card) : null };
}

/** La ligne de `labels.json` d'une photo, au format du banc. */
function corpusLabel(record: PhotoRecord): CorpusLabel {
  const note = [record.conditions.length ? `[${record.conditions.join(", ")}]` : "", record.note]
    .filter(Boolean)
    .join(" ");
  return {
    file: `../photos/${record.id}.jpg`,
    cardId: record.cardId,
    setCode: record.setCode,
    // « Autre » n'est pas une langue que le banc pourrait deviner.
    language: record.language === "xx" ? null : record.language,
    ...(note ? { note } : {}),
    ...(record.capture ? { capture: record.capture } : {}),
    ...(record.zoom ? { zoom: record.zoom } : {}),
    ...(record.straightened ? { straightened: record.straightened } : {}),
  };
}

function photoId(request: Request): string {
  const id = request.params[0]!.toLowerCase();
  if (!PHOTO_ID.test(id)) throw new HttpError(404, "Not found.");
  return id;
}

/** Un membre gère ses photos ; un administrateur, toutes, y compris celles d'avant les comptes. */
const owns = (user: User, record: PhotoRecord): boolean => user.role === "admin" || record.author === user.name;

/** La photo demandée. Celle d'un autre répond comme une photo absente. */
function ownPhoto(context: Context, request: Request): PhotoRecord {
  const record = context.store.get(photoId(request));
  if (!record || !owns(request.user, record)) throw new HttpError(404, "Photo not found.");
  return record;
}

/** L'étiquette d'un envoi voyage dans l'en-tête `X-Card-Label` : JSON encodé par `encodeURIComponent`. */
function headerLabel(req: IncomingMessage): unknown {
  const header = req.headers["x-card-label"];
  if (typeof header !== "string") throw new HttpError(400, "Missing X-Card-Label header.");
  let text: string;
  try {
    text = decodeURIComponent(header);
  } catch {
    throw new HttpError(400, "Badly encoded X-Card-Label header.");
  }
  return parseJson(text);
}

async function jsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const value = parseJson((await readBody(req, MAX_JSON_BYTES)).toString("utf8"));
  if (typeof value !== "object" || value === null) throw new HttpError(400, "JSON object expected.");
  return value as Record<string, unknown>;
}

const PUT_REFUSALS = {
  conflict: [409, "This identifier already holds another image."],
  quota: [507, "Storage is full."],
} as const;

const putPhoto: Handler = async (context, request) => {
  const { req, res } = request;
  const id = photoId(request);
  if (req.headers["content-type"] !== "image/jpeg") throw new HttpError(415, "Only JPEG is accepted.");
  const body = await readBody(req, MAX_UPLOAD_BYTES);
  const label = parseLabel(headerLabel(req), context.cards);
  const shot = {
    capture: parseCapture(req.headers["x-capture"]),
    zoom: parseZoom(req.headers["x-zoom"]),
    straightened: parseStraightened(req.headers["x-straightened"]),
  };
  const outcome = await context.store.put(id, stripJpegMetadata(body), label, request.user.name, shot);
  if (!("record" in outcome)) {
    const [status, message] = PUT_REFUSALS[outcome.status];
    throw new HttpError(status, message);
  }
  sendJson(res, outcome.status === "created" ? 201 : 200, photoView(context, outcome.record));
};

const patchPhoto: Handler = async (context, request) => {
  const changes = await jsonBody(request.req);
  const existing = ownPhoto(context, request);
  const label = parseLabel({ ...existing, ...changes }, context.cards);
  const record = await context.store.relabel(existing.id, label);
  if (!record) throw new HttpError(404, "Photo not found.");
  sendJson(request.res, 200, photoView(context, record));
};

const deletePhoto: Handler = async (context, request) => {
  if (!(await context.store.remove(ownPhoto(context, request).id))) throw new HttpError(404, "Photo not found.");
  send(request.res, 204, "text/plain", "");
};

const getImage: Handler = async (context, request) => {
  const image = await context.store.image(ownPhoto(context, request).id);
  if (!image) throw new HttpError(404, "Photo not found.");
  send(request.res, 200, "image/jpeg", image);
};

/** Ouvert sans session : des effectifs seulement, pour la page de connexion. */
function listBenches(context: Context, res: ServerResponse): void {
  const photos = benchPhotos(context);
  const benches = BENCHES.map((bench) => {
    const selected = bench.select(photos);
    const extensions = new Set(selected.map((photo) => photo.setCode).filter(Boolean)).size;
    const { name, label, description, target } = bench;
    return { name, label, description, target, count: selected.length, auto: selected.filter((photo) => photo.capture === "auto").length, extensions };
  });
  sendJson(res, 200, benches);
}

const benchLabels: Handler = (context, { res, params }) => {
  const bench = findBench(params[0]!);
  if (!bench) throw new HttpError(404, "Unknown test set.");
  const labels = bench.select(benchPhotos(context)).map((photo) => corpusLabel(context.store.get(photo.id)!));
  sendJson(res, 200, labels);
};

async function openSession({ auth }: Context, { req, res }: LoginRequest): Promise<void> {
  const { name, password } = await jsonBody(req);
  const user = auth.login(name, password);
  if (!user) throw new HttpError(401, "Wrong name or password.");
  sendJson(res, 200, { status: "ok" }, { "Set-Cookie": auth.sessionCookie(user) });
}

/** Les deux routes de l'API ouvertes sans session. */
const PROGRESS = { method: "GET", path: /^\/api\/benches$/ };
const LOGIN = { method: "POST", path: /^\/api\/session$/ };

const ROUTES: Route[] = [
  {
    method: "DELETE",
    path: /^\/api\/session$/,
    handler: ({ auth }, { res }) => sendJson(res, 200, { status: "ok" }, { "Set-Cookie": auth.clearedCookie() }),
  },
  {
    method: "GET",
    path: /^\/api\/options$/,
    handler: (_, { res, user }) =>
      sendJson(res, 200, { user, languages: LANGUAGES, conditions: CONDITIONS, noteMax: NOTE_MAX }),
  },
  {
    method: "GET",
    path: /^\/api\/cards$/,
    handler: ({ search }, { res, url }) =>
      sendJson(res, 200, search((url.searchParams.get("q") ?? "").slice(0, 80)).map(publicCard)),
  },
  {
    method: "GET",
    path: /^\/api\/photos$/,
    handler: (context, { res, user }) => {
      const photos = context.store.list().filter((record) => owns(user, record));
      sendJson(res, 200, photos.reverse().map((record) => photoView(context, record)));
    },
  },
  { method: "PUT", path: /^\/api\/photos\/([^/]+)$/, handler: putPhoto },
  { method: "PATCH", path: /^\/api\/photos\/([^/]+)$/, handler: patchPhoto },
  { method: "DELETE", path: /^\/api\/photos\/([^/]+)$/, handler: deletePhoto },
  { method: "GET", path: /^\/api\/photos\/([^/]+)\/image$/, handler: getImage },
  { method: "GET", path: /^\/api\/benches\/([a-z0-9-]+)\/labels$/, handler: benchLabels, admin: true },
];

/** Une écriture venue d'une page d'un autre hôte est refusée. */
function checkOrigin(req: IncomingMessage): void {
  const origin = req.headers.origin;
  if (req.method === "GET" || req.method === "HEAD" || origin === undefined) return;
  let host: string | null = null;
  try {
    host = new URL(origin).host;
  } catch {
    // « null » et autres valeurs illisibles : refusées.
  }
  if (host !== req.headers.host) throw new HttpError(403, "Origin refused.");
}

function servePublic(context: Context, req: IncomingMessage, res: ServerResponse, path: string): void {
  if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "Method not allowed.");
  if (path === "/healthz") return sendJson(res, 200, { status: "ok" });
  const asset = context.assets.get(path);
  if (!asset) throw new HttpError(404, "Not found.");
  send(res, 200, asset.type, asset.body, { "Cache-Control": "no-cache" });
}

async function dispatch(context: Context, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://collector.invalid");
  if (!url.pathname.startsWith("/api/")) return servePublic(context, req, res, url.pathname);
  checkOrigin(req);
  const login = req.method === LOGIN.method && LOGIN.path.test(url.pathname);
  if (login) return openSession(context, { req, res, url, params: [] });
  if (req.method === PROGRESS.method && PROGRESS.path.test(url.pathname)) return listBenches(context, res);
  const user = context.auth.user(req.headers.cookie);
  if (!user) throw new HttpError(401, "Not signed in.");
  const matching = ROUTES.filter((route) => route.path.test(url.pathname));
  if (matching.length === 0) throw new HttpError(404, "Not found.");
  const route = matching.find((candidate) => candidate.method === req.method);
  if (!route) throw new HttpError(405, "Method not allowed.");
  if (route.admin && user.role !== "admin") throw new HttpError(403, "Administrators only.");
  await route.handler(context, { req, res, url, user, params: route.path.exec(url.pathname)!.slice(1) });
}

function statusOf(error: unknown): number {
  if (error instanceof HttpError) return error.status;
  if (error instanceof LabelError) return 400;
  if (error instanceof InvalidJpegError) return 415;
  return (error as NodeJS.ErrnoException)?.code === "ENOSPC" ? 507 : 500;
}

function fail(res: ServerResponse, error: unknown): void {
  const status = statusOf(error);
  if (status === 500) console.error(error);
  if (res.headersSent || res.destroyed) return void res.destroy();
  const message = status < 500 || error instanceof HttpError ? (error as Error).message : "Server error.";
  sendJson(res, status, { error: message });
}

async function loadAssets(): Promise<Context["assets"]> {
  const entries = Object.entries(STATIC_FILES).map(async ([path, [file, type]]) => {
    const body = await readFile(new URL(`./public/${file}`, import.meta.url));
    return [path, { body, type }] as const;
  });
  return new Map([...(await Promise.all(entries)), ...(await Promise.all(LIBRARY_FILES.map(libraryAsset)))]);
}

/** La localisation de la librairie, servie à la page : les types retirés, sans copie à tenir. */
const LIBRARY_FILES: [path: string, file: string][] = [
  ["/locate-card.js", "locateCard.ts"],
  ["/corners.js", "corners.ts"],
];

async function libraryAsset([path, file]: [string, string]) {
  const source = await readFile(new URL(`../src/locate/${file}`, import.meta.url), "utf8");
  // Les imports entre ces fichiers visent les noms servis.
  const served = stripTypeScriptTypes(source).replaceAll('"./corners.ts"', '"./corners.js"');
  return [path, { body: Buffer.from(served), type: "text/javascript; charset=utf-8" }] as const;
}

export interface Collector {
  server: Server;
  /** Arrête d'accepter, puis attend les écritures en cours. */
  close(): Promise<void>;
}

export async function createCollector(config: CollectorConfig): Promise<Collector> {
  const catalog = await loadCatalog(config.catalogPath).catch((error: Error) => {
    throw new ConfigError(`Catalogue illisible (${config.catalogPath}) : ${error.message}`);
  });
  const context: Context = {
    auth: createAuth(config.accounts, config.secureCookie),
    store: await openStore(config.dataDir, config.maxTotalBytes),
    cards: new Map(catalog.map((card) => [card.id, card])),
    search: createCardSearch(catalog),
    assets: await loadAssets(),
  };
  const server = createServer((req, res) => {
    dispatch(context, req, res).catch((error: unknown) => fail(res, error));
  });
  return {
    server,
    async close() {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections();
      });
      await context.store.idle();
    },
  };
}
