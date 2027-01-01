import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { gurchonHall } from "../bench/gurchon-hall.ts";
import { pullCorpus } from "../bench/pull-corpus.ts";

const STUDY = "3f1c2a54-9c1b-4e2a-8f3d-0a1b2c3d4e5f";
const GIVEN = "3f1c2a54-9c1b-4e2a-8f3d-0a1b2c3d4e60";

/** Two rows as `GET /etude/bancs/{name}/etiquettes` returns them. */
const LABELS: Record<string, unknown>[] = [
  {
    photo_id: STUDY,
    vekn_id: 100401,
    set_code: "NB",
    language: "fr",
    note: "",
    source: "study",
    beta: false,
    outcome: null,
    reading: null,
    read_ms: null,
    capture: null,
    zoom: null,
    straightened: -2.5,
    device: null,
    browser: null,
  },
  {
    photo_id: GIVEN,
    vekn_id: 100401,
    set_code: null,
    language: null,
    note: "Set BC014db9b6. glare",
    source: "user-submitted",
    beta: true,
    outcome: "corrected",
    reading: { vekn_id: 100402, set_code: "KoT", language: "en" },
    read_ms: 2400,
    capture: "auto",
    zoom: 2,
    straightened: null,
    device: "Pixel 8",
    browser: "Chrome 143",
  },
];

let http: Server;
let out: string;
let labels = LABELS;
let logins: unknown[] = [];
beforeEach(async () => {
  labels = LABELS;
  logins = [];
  out = await mkdtemp(join(tmpdir(), "corpus-"));
  http = createServer((req, res) => {
    if (req.url === "/connexion") {
      let body = "";
      req.on("data", (chunk) => (body += chunk)).on("end", () => {
        logins.push(JSON.parse(body));
        res.setHeader("Set-Cookie", "session=abc; HttpOnly").end("{}");
      });
      return;
    }
    if (req.headers.cookie !== "session=abc") return void res.writeHead(401).end();
    const answers: Record<string, unknown> = { "/etude/bancs": [{ name: "all" }], "/etude/bancs/all/etiquettes": labels };
    if (req.url! in answers) return void res.end(JSON.stringify(answers[req.url!]));
    const id = /^\/etude\/photos\/(.+)\/image$/.exec(req.url!)?.[1];
    if (id) return void res.end(`jpeg ${id}`);
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
});
afterEach(async () => {
  http.closeAllConnections();
  http.close();
  await rm(out, { recursive: true });
});

const pull = () =>
  pullCorpus({
    url: `http://127.0.0.1:${(http.address() as AddressInfo).port}`,
    out,
    server: gurchonHall("alice", "password-0123"),
  });

it("files the photos and their labels in the format of the bench", async () => {
  expect(await pull()).toEqual({ downloaded: 2, alreadyThere: 0, benches: { all: 2 } });
  expect(logins).toEqual([{ identifier: "alice", password: "password-0123" }]);
  expect(await readFile(join(out, "photos", `${GIVEN}.jpg`), "utf8")).toBe(`jpeg ${GIVEN}`);
  expect(JSON.parse(await readFile(join(out, "all", "labels.json"), "utf8"))).toEqual([
    { file: `../photos/${STUDY}.jpg`, cardId: 100401, setCode: "NB", language: "fr", straightened: -2.5, source: "study" },
    {
      file: `../photos/${GIVEN}.jpg`,
      cardId: 100401,
      setCode: "BC014db9b6",
      language: null,
      note: "Set BC014db9b6. glare",
      capture: "auto",
      zoom: 2,
      source: "user-submitted",
      device: "Pixel 8",
      browser: "Chrome 143",
      verdict: "corrected",
      readMs: 2400,
      reading: { cardId: 100402, setCode: "KoT", language: "en" },
    },
  ]);
  expect(await pull()).toMatchObject({ downloaded: 0, alreadyThere: 2 });
});

it.each([
  ["Promo", "BC014db9b6"],
  ["KoT", "KoT"],
])("reads the promo code of the note under the set %s as %s", async (set_code, setCode) => {
  labels = [{ ...LABELS[1], set_code }];
  await pull();
  expect(JSON.parse(await readFile(join(out, "all", "labels.json"), "utf8"))).toMatchObject([{ setCode }]);
});

it.each([
  ["identifier", { photo_id: "../../evil" }],
  ["origin", { source: "elsewhere" }],
  ["reading", { reading: { vekn_id: "x", set_code: null, language: null } }],
])("stops on an invalid %s", async (_, wrong) => {
  labels = [{ ...LABELS[1], ...wrong }];
  await expect(pull()).rejects.toThrow("Invalid");
});

it("never sends the password in clear to another computer", async () => {
  const server = gurchonHall("alice", "password-0123");
  await expect(pullCorpus({ url: "http://example.com", out, server })).rejects.toThrow("https");
  expect(logins).toEqual([]);
});
