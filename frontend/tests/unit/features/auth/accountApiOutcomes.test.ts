import createClient from "openapi-fetch";
import { describe, expect, it } from "vitest";
import type { paths } from "../../../../src/api-client/schema.d.ts";
import {
  changePassword,
  exportAccount,
  failureOf,
  listSessions,
  readServerVersion,
  revokeOtherSessions,
  revokeSession,
  updateDisplayName,
} from "../../../../src/features/auth/accountApi";

/**
 * Les appels de l'écran Compte rendent un verdict à trois issues : réussi, refusé
 * (avec le champ visé d'un 422 et le délai d'un 429), ou réseau injoignable.
 */

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

const clientAnswering = (answer: () => Response | Promise<Response>) =>
  createClient<paths>({ baseUrl: "http://api.test", fetch: async () => answer() });

const unreachable = () =>
  clientAnswering(() => {
    throw new TypeError("Failed to fetch");
  });

describe("failureOf", () => {
  it("un 401 se lit comme une session perdue", () => {
    expect(failureOf(json(401, { detail: "Non authentifié" }), null)).toEqual({ kind: "unauthenticated" });
  });

  it("un 422 garde le champ visé, le dernier élément de loc", () => {
    const body = { detail: [{ loc: ["body", "new_password"], msg: "trop court", type: "value_error" }] };
    expect(failureOf(json(422, body), body)).toMatchObject({ kind: "error", status: 422, field: "new_password" });
  });

  it("un 422 sans détail exploitable ne désigne aucun champ", () => {
    for (const body of [null, "texte", { detail: [] }, { detail: "x" }, { detail: [{ loc: [] }] }, { detail: [{}] }]) {
      expect(failureOf(json(422, body), body)).not.toHaveProperty("field");
    }
  });

  it("un 429 garde le délai annoncé, et rien sans l'en-tête", () => {
    const body = { detail: "Trop de tentatives" };
    expect(failureOf(json(429, body, { "Retry-After": "30" }), body)).toMatchObject({ status: 429, retryAfterMs: 30_000 });
    expect(failureOf(json(429, body), body)).not.toHaveProperty("retryAfterMs");
  });
});

describe("appels du compte : refus et réseau", () => {
  const refused = () => clientAnswering(() => json(500, { detail: "Erreur serveur" }));

  it("chaque appel rend « refusé » sur un 500 et « réseau » quand le serveur ne répond pas", async () => {
    const calls: Array<(client: ReturnType<typeof refused>) => Promise<{ kind: string }>> = [
      (client) => changePassword(client, "a", "b"),
      (client) => updateDisplayName(client, "Zoé"),
      (client) => listSessions(client),
      (client) => revokeSession(client, 4),
      (client) => revokeOtherSessions(client),
      (client) => exportAccount(client, "zoe"),
    ];
    for (const call of calls) {
      expect((await call(refused())).kind).toBe("error");
      expect((await call(unreachable())).kind).toBe("network");
    }
  });

  it("l'export refusé garde le message du serveur", async () => {
    const outcome = await exportAccount(clientAnswering(() => json(503, { detail: "Maintenance" })), "zoe");
    expect(outcome).toMatchObject({ kind: "error", status: 503, message: "Maintenance" });
  });

  it("la version du serveur est lue, ou vaut null sans réponse ni version", async () => {
    expect(await readServerVersion(clientAnswering(() => json(200, { status: "ok", version: "2.4.0" })))).toBe("2.4.0");
    expect(await readServerVersion(clientAnswering(() => json(200, { status: "ok" })))).toBeNull();
    expect(await readServerVersion(unreachable())).toBeNull();
  });
});
