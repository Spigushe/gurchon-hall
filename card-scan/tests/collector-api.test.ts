import { readdir, readFile, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigError, readConfig } from "../collector/config.ts";
import { card } from "./fixtures/sample.ts";
import { ADMIN, ALICE, ascii, BRUNO, exif, includes, jpeg, startCollector } from "./collector-helpers.ts";
import type { Harness } from "./collector-helpers.ts";

const ID = "3f1c2a54-9c1b-4e2a-8f3d-0a1b2c3d4e5f";
const OTHER = "11111111-2222-4333-8444-555555555555";
const conditioning = card("Conditioning");
const label = { cardId: conditioning.id, setCode: "NB", language: "fr", conditions: ["blur"], note: "éclairage à côté" };

let server: Harness;
beforeEach(async () => {
  server = await startCollector();
});
afterEach(async () => {
  await server.stop();
});

/** Requête brute : chemin non normalisé et en-têtes que fetch refuse de poser. */
function raw(method: string, path: string, headers: Record<string, string> = {}, chunks: Buffer[] = []): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(server.url, { method, path, headers: { cookie: server.cookie, ...headers } }, (res) => {
      res.resume();
      resolve(res.statusCode!);
    });
    req.on("error", reject);
    for (const chunk of chunks) req.write(chunk);
    req.end();
  });
}

describe("accès", () => {
  it("répond à /healthz sans session et sans autre donnée", async () => {
    const response = await fetch(`${server.url}/healthz`);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("sert la page avec ses en-têtes de protection", async () => {
    for (const path of ["/", "/style.css", "/app.js", "/api.js", "/dom.js", "/label-form.js", "/image.js", "/straighten.js", "/straighten-worker.js", "/locate-card.js", "/corners.js"]) {
      const response = await fetch(`${server.url}${path}`);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect(response.headers.get("content-security-policy")).not.toContain("unsafe");
    }
  });

  it("sert la localisation de la librairie en JavaScript", async () => {
    const source = await (await fetch(`${server.url}/locate-card.js`)).text();
    expect(source).toContain("export function locateCard(image");
    expect(source).not.toContain("interface GrayImage");
    expect(source).toContain('from "./corners.js"');
  });

  it("refuse tout le reste de l'API sans session", async () => {
    server.cookie = "collector_session=faux";
    for (const path of ["/api/photos", "/api/cards?q=con", "/api/benches/all/labels", "/api/options", `/api/photos/${ID}/image`, "/api/inconnu"]) {
      expect((await server.api(path)).status, path).toBe(401);
    }
    expect((await server.put(ID, jpeg(), label)).status).toBe(401);
    expect((await server.api("/api/session", { method: "DELETE" })).status).toBe(401);
  });

  it("montre la progression sans session, en effectifs seulement", async () => {
    await server.put(ID, jpeg(), label);
    server.cookie = "";
    const response = await server.api("/api/benches");
    expect(response.status).toBe(200);
    const benches = (await response.json()) as object[];
    expect(benches).toContainEqual(expect.objectContaining({ name: "all-fr", count: 1, target: 100 }));
    for (const bench of benches) {
      expect(Object.keys(bench).sort()).toEqual(["auto", "count", "description", "extensions", "label", "name", "target"]);
    }
    expect((await server.api("/api/benches", { method: "POST" })).status).toBe(401);
  });

  it("ouvre une session au bon nom et au bon mot de passe seulement", async () => {
    const login = (name: unknown, password: unknown) =>
      server.api("/api/session", { method: "POST", body: JSON.stringify({ name, password }) });
    expect((await login("alice", BRUNO.password)).status).toBe(401);
    expect((await login("inconnue", ALICE.password)).status).toBe(401);
    expect((await login(undefined, undefined)).status).toBe(401);
    const cookie = (await login(" Alice ", ALICE.password)).headers.getSetCookie()[0]!;
    for (const part of ["HttpOnly", "SameSite=Strict", "Path=/", "Max-Age=7776000"]) expect(cookie).toContain(part);
    expect(cookie).not.toContain("Secure");
    expect(cookie).not.toContain(ALICE.password);
  });

  it("n'accepte pas la session d'un compte sous le nom d'un autre", async () => {
    await server.as(ALICE);
    server.cookie = server.cookie.replace("alice", "martin");
    expect((await server.api("/api/options")).status).toBe(401);
  });

  it("ne ferme que les sessions du compte changé ou retiré, et marque le cookie Secure", async () => {
    const cookies: Record<string, string> = {};
    for (const account of [ADMIN, ALICE, BRUNO]) {
      await server.as(account);
      cookies[account.name] = server.cookie;
    }
    server.config.secureCookie = true;
    server.config.accounts = [ADMIN, { ...ALICE, password: "un-autre-mot-456" }];
    await server.restart();
    const status = async (name: string) => {
      server.cookie = cookies[name]!;
      return (await server.api("/api/photos")).status;
    };
    expect([await status("martin"), await status("alice"), await status("bruno")]).toEqual([200, 401, 401]);
    const response = await server.api("/api/session", { method: "POST", body: JSON.stringify(ADMIN) });
    expect(response.headers.getSetCookie()[0]).toContain("; Secure");
  });

  it("refuse une écriture venue d'un autre hôte", async () => {
    const host = new URL(server.url).host;
    expect(await raw("DELETE", `/api/photos/${ID}`, { origin: "https://evil.example" })).toBe(403);
    expect(await raw("DELETE", `/api/photos/${ID}`, { origin: "null" })).toBe(403);
    expect(await raw("POST", "/api/session", { origin: "https://evil.example" })).toBe(403);
    expect(await raw("DELETE", `/api/photos/${ID}`, { origin: `http://${host}` })).toBe(404);
  });

  it("ne sort pas de ses dossiers", async () => {
    for (const path of ["/../package.json", "/%2e%2e/config.ts", "/api/photos/..%2F..%2Fcatalog.json/image", "/api/photos/%2e%2e/image", "/api/benches/..%2Fall/labels"]) {
      expect(await raw("GET", path), path).toBe(404);
    }
    expect((await server.put("..%2F..%2Fx", jpeg(), label)).status).toBe(404);
  });
});

describe("cartes", () => {
  it("cherche par nom anglais ou traduit, sans accents, les préfixes d'abord", async () => {
    const search = async (q: string) =>
      ((await (await server.api(`/api/cards?q=${encodeURIComponent(q)}`)).json()) as { name: string }[]).map((c) => c.name);
    expect(await search("condi")).toContain("Conditioning");
    expect(await search("Conditionnément")).toEqual(["Conditioning"]);
    expect(await search("   ")).toEqual([]);
    const found = (await (await server.api("/api/cards?q=conditioning")).json()) as { printings: object[] }[];
    expect(Object.keys(found[0]!.printings[0]!)).toEqual(["setCode", "setName", "dates"]);
  });
});

describe("photos", () => {
  it("enregistre sans métadonnées, rejoue sans doublon et refuse une autre image sous le même id", async () => {
    const image = jpeg({ before: exif(6), trailing: ascii("video") });
    expect((await server.put(ID, image, label)).status).toBe(201);
    const again = await server.put(ID, image, { ...label, language: "en" });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ language: "en", note: "éclairage à côté", cardName: "Conditioning" });
    expect((await server.put(ID, jpeg({ body: 1 }), label)).status).toBe(409);

    const stored = new Uint8Array(await (await server.api(`/api/photos/${ID}/image`)).arrayBuffer());
    expect(includes(stored, "GPS")).toBe(false);
    expect(includes(stored, "video")).toBe(false);
    expect(await (await server.api("/api/photos")).json()).toHaveLength(1);
    expect((await readdir(join(server.config.dataDir, "photos"))).sort()).toEqual([`${ID}.jpg`, `${ID}.json`]);
  });

  it.each([
    ["carte hors catalogue", { cardId: 1 }],
    ["extension où la carte n'est pas imprimée", { setCode: "Inconnue" }],
    ["langue hors liste", { language: "de" }],
    ["condition inconnue", { conditions: ["sombre"] }],
    ["note trop longue", { note: "x".repeat(201) }],
  ])("refuse une étiquette : %s", async (_, change) => {
    expect((await server.put(ID, jpeg(), { ...label, ...change })).status).toBe(400);
    expect(await (await server.api("/api/photos")).json()).toEqual([]);
  });

  it("accepte une extension et une langue inconnues", async () => {
    expect((await server.put(ID, jpeg(), { cardId: conditioning.id })).status).toBe(201);
    const [entry] = (await (await server.api("/api/photos")).json()) as object[];
    expect(entry).toMatchObject({ setCode: null, language: null, conditions: [], note: "" });
    expect(entry).not.toHaveProperty("sha256");
  });

  it("répond 415 à ce qui n'est pas un JPEG", async () => {
    expect((await server.put(ID, jpeg(), label, "image/png")).status).toBe(415);
    expect((await server.put(ID, Uint8Array.from([0xff, 0xd8, 1, 2]), label)).status).toBe(415);
  });

  it("répond 413 au-delà de 10 Mo, avec ou sans Content-Length", async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1);
    expect((await server.put(ID, big, label)).status).toBe(413);
    const headers = { "content-type": "image/jpeg", "x-card-label": "%7B%7D", "transfer-encoding": "chunked" };
    expect(await raw("PUT", `/api/photos/${ID}`, headers, [big.subarray(0, 6_000_000), big.subarray(6_000_000)])).toBe(413);
  });

  it("répond 507 quand le quota est plein", async () => {
    server.config.maxTotalBytes = jpeg().length;
    await server.restart();
    expect((await server.put(ID, jpeg(), label)).status).toBe(201);
    expect((await server.put(OTHER, jpeg({ body: 1 }), label)).status).toBe(507);
    await server.api(`/api/photos/${ID}`, { method: "DELETE" });
    expect((await server.put(OTHER, jpeg({ body: 1 }), label)).status).toBe(201);
  });

  it("corrige puis supprime", async () => {
    await server.put(ID, jpeg(), label);
    const patch = (body: unknown) => server.api(`/api/photos/${ID}`, { method: "PATCH", body: JSON.stringify(body) });
    expect(await (await patch({ setCode: null, note: "" })).json()).toMatchObject({ setCode: null, language: "fr", note: "" });
    expect((await patch({ language: "zz" })).status).toBe(400);
    expect((await server.api(`/api/photos/${ID}`, { method: "DELETE" })).status).toBe(204);
    expect((await server.api(`/api/photos/${ID}/image`)).status).toBe(404);
    expect((await patch({})).status).toBe(404);
    expect(await readdir(join(server.config.dataDir, "photos"))).toEqual([]);
  });

  it("relit le disque au démarrage et ignore une image sans étiquette", async () => {
    await server.put(ID, jpeg(), label);
    await writeFile(join(server.config.dataDir, "photos", `${OTHER}.jpg`), jpeg());
    await server.restart();
    const photos = (await (await server.api("/api/photos")).json()) as { id: string }[];
    expect(photos.map((p) => p.id)).toEqual([ID]);
  });

  it("donne l'avancement et le labels.json de chaque banc", async () => {
    await server.put(ID, jpeg(), label);
    await server.put(OTHER, jpeg({ body: 1 }), { cardId: conditioning.id, language: "xx" });
    const benches = (await (await server.api("/api/benches")).json()) as { name: string; count: number }[];
    expect(Object.fromEntries(benches.map((b) => [b.name, b.count]))).toMatchObject({ all: 2, "all-fr": 1, "all-en": 0, hard: 1 });
    const labels = await (await server.api("/api/benches/all/labels")).json();
    expect(labels).toEqual([
      { file: `../photos/${ID}.jpg`, cardId: conditioning.id, setCode: "NB", language: "fr", note: "[blur] éclairage à côté" },
      { file: `../photos/${OTHER}.jpg`, cardId: conditioning.id, setCode: null, language: null },
    ]);
    expect((await server.api("/api/benches/nope/labels")).status).toBe(404);
  });
});

describe("comptes", () => {
  const ids = async () => ((await (await server.api("/api/photos")).json()) as { id: string }[]).map((p) => p.id);
  const patch = (id: string) => server.api(`/api/photos/${id}`, { method: "PATCH", body: JSON.stringify({ note: "autre", author: "bruno" }) });

  it("ne montre et ne laisse gérer à un membre que ses photos", async () => {
    await server.as(ALICE);
    await server.put(ID, jpeg(), label);
    await server.as(BRUNO);
    await server.put(OTHER, jpeg({ body: 1 }), label);
    expect(await ids()).toEqual([OTHER]);
    expect((await server.api(`/api/photos/${ID}/image`)).status).toBe(404);
    expect((await patch(ID)).status).toBe(404);
    expect((await server.api(`/api/photos/${ID}`, { method: "DELETE" })).status).toBe(404);
    // Même image, même id, autre compte : l'étiquette d'Alice ne bouge pas.
    expect((await server.put(ID, jpeg(), { ...label, language: "en" })).status).toBe(409);
    expect((await server.api("/api/benches/all/labels")).status).toBe(403);
    const benches = (await (await server.api("/api/benches")).json()) as { name: string; count: number }[];
    expect(benches.find((b) => b.name === "all")!.count).toBe(2);
  });

  it("laisse l'administrateur tout gérer, sans changer l'auteur", async () => {
    await server.as(ALICE);
    await server.put(ID, jpeg(), label);
    await server.as(ADMIN);
    expect(await ids()).toEqual([ID]);
    expect(await (await patch(ID)).json()).toMatchObject({ note: "autre", author: "alice", language: "fr" });
    expect((await server.api(`/api/photos/${ID}`, { method: "DELETE" })).status).toBe(204);
  });

  it("réserve à l'administrateur une photo d'avant les comptes", async () => {
    await server.put(ID, jpeg(), label);
    const file = join(server.config.dataDir, "photos", `${ID}.json`);
    const { author, ...before } = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
    expect(author).toBe("martin");
    await writeFile(file, JSON.stringify(before));
    await server.restart();
    expect(await ids()).toEqual([ID]);
    await server.as(ALICE);
    expect(await ids()).toEqual([]);
  });
});

describe("configuration", () => {
  it("exige le dossier, le catalogue et des comptes valides", async () => {
    const file = join(server.dir, "accounts.txt");
    const env = { COLLECTOR_DATA_DIR: server.dir, COLLECTOR_CATALOG: server.config.catalogPath, COLLECTOR_ACCOUNTS_FILE: file };
    await expect(readConfig(env)).rejects.toThrow(ConfigError);
    await writeFile(file, "admin martin trop-court\n");
    await expect(readConfig(env)).rejects.toThrow("12 caractères");
    await writeFile(file, `admin martin ${ADMIN.password}\n`);
    await expect(readConfig(env)).resolves.toMatchObject({ port: 8541, host: "127.0.0.1", secureCookie: true, maxTotalBytes: 5 * 1024 ** 3, accounts: [ADMIN] });
    await expect(readConfig({ ...env, COLLECTOR_DATA_DIR: "" })).rejects.toThrow("COLLECTOR_DATA_DIR");
    await expect(readConfig({ ...env, COLLECTOR_PORT: "abc" })).rejects.toThrow("COLLECTOR_PORT");
    await expect(readConfig({ ...env, COLLECTOR_SECURE_COOKIE: "non" })).rejects.toThrow(ConfigError);
  });
});

describe("mode de prise de vue", () => {
  const id = "0a0a0a0a-1111-4222-8333-444444444444";
  const label = { cardId: conditioning.id };
  const send = (server: Harness, capture: string) =>
    server.api(`/api/photos/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "image/jpeg",
        "X-Card-Label": encodeURIComponent(JSON.stringify(label)),
        "X-Capture": capture,
        "X-Zoom": "2.00",
      },
      body: jpeg(),
    });

  it("garde l'angle appliqué avant l'envoi et refuse un angle illisible", async () => {
    const server = await startCollector();
    const put = (angle: string) =>
      server.api(`/api/photos/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "image/jpeg",
          "X-Card-Label": encodeURIComponent(JSON.stringify(label)),
          "X-Straightened": angle,
        },
        body: jpeg(),
      });
    try {
      for (const angle of ["0", "400", "droit"]) expect((await put(angle)).status, angle).toBe(400);
      expect((await put("-2.25")).status).toBe(201);
      const labels = await (await server.api("/api/benches/all/labels")).json();
      expect(labels).toMatchObject([{ straightened: -2.25 }]);
    } finally {
      await server.stop();
    }
  });

  it("se garde à l'envoi, se retrouve dans le banc et survit à une correction", async () => {
    const server = await startCollector();
    try {
      expect((await send(server, "magie")).status).toBe(400);
      expect((await send(server, "auto")).status).toBe(201);
      const patched = await server.api(`/api/photos/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ note: "corrigée", capture: "gallery" }),
      });
      expect(await patched.json()).toMatchObject({ capture: "auto", note: "corrigée" });
      const labels = await (await server.api("/api/benches/all/labels")).json();
      expect(labels).toMatchObject([{ capture: "auto", zoom: 2 }]);
      const benches = await (await server.api("/api/benches")).json();
      expect(benches[0]).toMatchObject({ name: "all", count: 1, auto: 1 });
    } finally {
      await server.stop();
    }
  });
});
