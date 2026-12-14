import type { ReactElement } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import createClient from "openapi-fetch";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { paths } from "../../../../src/api-client/schema.d.ts";
import { ApiClientContext } from "../../../../src/app/apiClientContext";
import { logIn, logOut, signUp } from "../../../../src/features/auth/authApi";
import { AuthWatcher } from "../../../../src/features/auth/AuthWatcher";
import { LoginForm } from "../../../../src/features/auth/LoginForm";
import { SignUpForm } from "../../../../src/features/auth/SignUpForm";
import { VtesOfflineProvider } from "../../../../src/offline/vtes/VtesOfflineProvider";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../../src/offline/vtes/runtime";
import { createFakeServer } from "../../offline/fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine, setNavigatorOnLine } from "../../offline/helpers";

/**
 * Connexion et inscription hors ligne ou serveur injoignable : on ne vérifie
 * jamais un mot de passe hors ligne (Lot 6), et un échec réseau ne se confond
 * pas avec un refus du serveur. Plus la veille de session de l'écran ouvert.
 */

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  cleanup();
  restoreNavigatorOnLine();
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

const unreachable = () =>
  createClient<paths>({
    baseUrl: "http://down.test",
    fetch: async () => {
      throw new TypeError("Failed to fetch");
    },
  });

describe("authApi sans réseau", () => {
  it("connexion et inscription rendent « network » avec le message de l'échec", async () => {
    const client = unreachable();
    expect(await logIn(client, { identifier: "a@x.fr", password: "x" })).toEqual({ kind: "network", message: "Failed to fetch" });
    expect(await signUp(client, { email: "a@x.fr", username: "a", password: "x" })).toEqual({ kind: "network", message: "Failed to fetch" });
  });

  it("une cause qui n'est pas une erreur donne un message par défaut", async () => {
    const client = createClient<paths>({
      baseUrl: "http://down.test",
      fetch: async () => {
        throw "coupure";
      },
    });
    expect(await logIn(client, { identifier: "a", password: "b" })).toEqual({ kind: "network", message: "Réseau indisponible." });
  });

  it("la déconnexion ne lève jamais, même sans réseau", async () => {
    await expect(logOut(unreachable())).resolves.toBeUndefined();
  });
});

describe("formulaires hors ligne ou serveur injoignable", () => {
  const withClient = (ui: ReactElement, client = unreachable()) =>
    render(<ApiClientContext.Provider value={client}>{ui}</ApiClientContext.Provider>);

  it("la connexion refuse d'envoyer hors ligne, même par la touche Entrée", () => {
    setNavigatorOnLine(false);
    const onSuccess = vi.fn();
    withClient(<LoginForm onSuccess={onSuccess} prefillIdentifier="a@x.fr" />);
    fireEvent.change(screen.getByTestId("login-password"), { target: { value: "secret" } });
    fireEvent.submit(screen.getByTestId("login-form"));
    expect(screen.getByTestId("login-error")).toHaveTextContent("Connexion au compte impossible hors ligne");
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("la connexion dit que le serveur est injoignable", async () => {
    withClient(<LoginForm onSuccess={() => {}} prefillIdentifier="a@x.fr" />);
    fireEvent.change(screen.getByTestId("login-password"), { target: { value: "secret" } });
    fireEvent.submit(screen.getByTestId("login-form"));
    expect(await screen.findByTestId("login-error")).toHaveTextContent("Le serveur est injoignable.");
  });

  it("l'inscription refuse d'envoyer hors ligne", () => {
    setNavigatorOnLine(false);
    withClient(<SignUpForm onSuccess={() => {}} />);
    fireEvent.submit(screen.getByTestId("signup-form"));
    expect(screen.getByTestId("signup-error")).toHaveTextContent("Inscription impossible hors ligne");
  });

  it("l'inscription dit que le serveur est injoignable", async () => {
    withClient(<SignUpForm onSuccess={() => {}} />);
    fireEvent.change(screen.getByTestId("signup-email"), { target: { value: "a@x.fr" } });
    fireEvent.change(screen.getByTestId("signup-username"), { target: { value: "alice" } });
    fireEvent.change(screen.getByTestId("signup-password"), { target: { value: "Sup3r$ecret!" } });
    fireEvent.submit(screen.getByTestId("signup-form"));
    expect(await screen.findByTestId("signup-error")).toHaveTextContent("Le serveur est injoignable.");
  });
});

describe("<AuthWatcher />", () => {
  function mountWatcher(onSessionLost: () => void, refreshStatus: { authRequired: boolean }) {
    const server = createFakeServer();
    const runtime = createVtesOffline({
      client: server.client,
      dbName: freshDbName("watcher"),
      autoRefresh: false,
      engine: { isOnline: () => true, lockName: null, timers: manualTimers().timers },
    });
    runtimes.push(runtime);
    vi.spyOn(runtime, "refresh").mockImplementation(async () => ({ authRequired: refreshStatus.authRequired }) as never);
    render(
      <VtesOfflineProvider runtime={runtime}>
        <AuthWatcher locked={false} onSessionLost={onSessionLost} />
      </VtesOfflineProvider>,
    );
    return runtime;
  }

  it("verrouille l'écran quand un rafraîchissement dit 401 et que la file est vide, une seule fois", async () => {
    const lost = vi.fn();
    mountWatcher(lost, { authRequired: true });
    await waitFor(() => expect(lost).toHaveBeenCalledTimes(1));
  });

  it("laisse l'écran ouvert quand la session est valide", async () => {
    const lost = vi.fn();
    const runtime = mountWatcher(lost, { authRequired: false });
    await waitFor(() => expect(runtime.refresh).toHaveBeenCalled());
    await act(async () => {});
    expect(lost).not.toHaveBeenCalled();
  });
});
