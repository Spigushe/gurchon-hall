import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CorpusLabel } from "../bench/metrics.ts";
import { adminFrom, pullCorpus } from "../collector/pull-corpus.ts";
import { card } from "./fixtures/sample.ts";
import { ADMIN, ALICE, BRUNO, jpeg, startCollector } from "./collector-helpers.ts";
import type { Harness } from "./collector-helpers.ts";

const ID = "3f1c2a54-9c1b-4e2a-8f3d-0a1b2c3d4e5f";

let server: Harness;
beforeEach(async () => {
  server = await startCollector();
});
afterEach(async () => {
  await server.stop();
});

describe("corpus:pull", () => {
  it("rapatrie un jeu que le banc peut lire seul, et ne retélécharge rien", async () => {
    await server.put(ID, jpeg(), { cardId: card("Conditioning").id, setCode: "NB", language: "fr" });
    const out = join(server.dir, "corpus");
    const options = { url: server.url, out, ...ADMIN };

    expect(await pullCorpus(options)).toMatchObject({ downloaded: 1, alreadyThere: 0, benches: { all: 1, "all-en": 0 } });
    const [label] = JSON.parse(await readFile(join(out, "all", "labels.json"), "utf8")) as CorpusLabel[];
    // Comme bench/run.ts : join(corpus, file).
    expect((await readFile(join(out, "all", label!.file))).length).toBeGreaterThan(0);
    expect(await readdir(join(out, "photos"))).toEqual([`${ID}.jpg`]);

    await server.api(`/api/photos/${ID}`, { method: "DELETE" });
    expect(await pullCorpus(options)).toMatchObject({ downloaded: 0, benches: { all: 0 } });
    expect((await stat(join(out, "photos", `${ID}.jpg`))).size).toBeGreaterThan(0);
  });

  it("refuse un mauvais mot de passe, un compte membre et un http distant", async () => {
    const out = join(server.dir, "corpus");
    await expect(pullCorpus({ url: server.url, out, ...ADMIN, password: "mauvais-mot-000" })).rejects.toThrow("mot de passe refusé");
    await expect(pullCorpus({ url: server.url, out, ...ALICE })).rejects.toThrow("réservé à un compte admin");
    await expect(pullCorpus({ url: "http://example.org", out, ...ADMIN })).rejects.toThrow("https");
  });

  it("se connecte avec le premier admin du fichier des comptes", async () => {
    const file = join(server.dir, "accounts.txt");
    await writeFile(file, [BRUNO, ADMIN].map((a) => `${a.role} ${a.name} ${a.password}`).join("\n"));
    expect(await adminFrom(file)).toEqual(ADMIN);
  });

  it.each([
    ["un nom de banc", "../x", "../photos/x.jpg"],
    ["un fichier", "all", "../photos/../../evil.jpg"],
  ])("s'arrête sur %s qui sortirait du dossier", async (_, name, file) => {
    const hostile = createServer((req, res) => {
      res.setHeader("Set-Cookie", "s=1");
      res.end(JSON.stringify(req.url === "/api/benches" ? [{ name }] : [{ file, cardId: 1, setCode: null, language: null }]));
    });
    await new Promise<void>((resolve) => hostile.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(hostile.address() as AddressInfo).port}`;
    const out = join(server.dir, "hostile");
    await expect(pullCorpus({ url, out, ...ADMIN })).rejects.toThrow("invalide");
    await expect(stat(out)).rejects.toThrow();
    hostile.closeAllConnections();
    hostile.close();
  });
});
