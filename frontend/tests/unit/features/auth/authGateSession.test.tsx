import Dexie from "dexie";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Le client d'API de la couche offline est un singleton créé à l'import : sa
// réponse se règle donc ici, avant tout import de l'application. 401 : la
// session a expiré côté serveur ; 503 : le serveur répond sans refuser la session.
const net = vi.hoisted(() => {
  const state = { status: 401 };
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ detail: "non" }), {
      status: state.status,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  return state;
});

import { ApiClientContext } from "../../../../src/app/apiClientContext";
import { AuthGate } from "../../../../src/features/auth/AuthGate";
import {
  dbNameForAccount,
  forgetActiveAccountId,
  readActiveAccountId,
  rememberActiveAccountId,
} from "../../../../src/offline/vtes/account";
import { createAuthFakeServer } from "./authFakeServer";

/**
 * La coquille quand un compte est déjà connu sur l'appareil (Lot 6, P3) : elle
 * s'ouvre sans réseau, se verrouille quand le serveur dit que la session a
 * expiré alors que la file est vide, se rouvre sous le même compte sans toucher
 * à la base, bascule vers un autre compte, et se déconnecte en purgeant.
 */

const opened: number[] = [];
afterEach(async () => {
  cleanup();
  window.location.hash = "";
  forgetActiveAccountId();
  for (const id of opened.splice(0)) await Dexie.delete(dbNameForAccount(id));
  net.status = 401;
});

const user = (id: number, name: string) => ({
  id,
  email: `${name}@x.fr`,
  username: name,
  password: "Sup3r$ecret!",
  role: "user" as const,
});

function mount(accountId: number, seed = [user(accountId, "alice"), user(accountId + 1, "bob")]) {
  opened.push(accountId, accountId + 1);
  rememberActiveAccountId(accountId);
  const server = createAuthFakeServer(seed);
  render(
    <ApiClientContext.Provider value={server.client}>
      <AuthGate />
    </ApiClientContext.Provider>,
  );
  return server;
}

async function logInAs(email: string) {
  fireEvent.change(await screen.findByTestId("login-email"), { target: { value: email } });
  fireEvent.change(screen.getByTestId("login-password"), { target: { value: "Sup3r$ecret!" } });
  fireEvent.click(screen.getByTestId("login-submit"));
}

describe("<AuthGate /> avec un compte déjà connu", () => {
  it("ouvre l'application sans attendre le réseau", async () => {
    net.status = 503;
    mount(810);
    expect(await screen.findByRole("navigation", { name: "Navigation principale" }, { timeout: 10_000 })).toBeInTheDocument();
    expect(screen.queryByTestId("auth-screen")).not.toBeInTheDocument();
  });

  it("verrouille l'écran quand la session a expiré, puis le rouvre sous le même compte", async () => {
    mount(820);
    const locked = await screen.findByTestId("auth-screen", undefined, { timeout: 10_000 });
    expect(locked).toHaveAttribute("data-mode", "locked");
    net.status = 503;
    await logInAs("alice@x.fr");
    expect(await screen.findByRole("navigation", { name: "Navigation principale" }, { timeout: 10_000 })).toBeInTheDocument();
    expect(readActiveAccountId()).toBe(820);
  });

  it("bascule vers un autre compte quand c'est lui qui se connecte", async () => {
    mount(830);
    expect(await screen.findByTestId("auth-screen", undefined, { timeout: 10_000 })).toHaveAttribute("data-mode", "locked");
    net.status = 503;
    await logInAs("bob@x.fr");
    expect(await screen.findByRole("navigation", { name: "Navigation principale" }, { timeout: 10_000 })).toBeInTheDocument();
    expect(readActiveAccountId()).toBe(831);
  });

  it("se déconnecte : le compte est oublié et le mur de connexion revient", async () => {
    net.status = 503;
    window.location.hash = "#/compte";
    const server = mount(840);
    fireEvent.click(await screen.findByTestId("account-page-logout", undefined, { timeout: 10_000 }));
    expect(await screen.findByTestId("auth-screen", undefined, { timeout: 10_000 })).toHaveAttribute("data-mode", "gate");
    expect(readActiveAccountId()).toBeNull();
    expect(server.requests.some((request) => request.path === "/deconnexion")).toBe(true);
  });
});

