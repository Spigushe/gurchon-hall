import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogProvider } from "../../../../src/features/catalog/CatalogProvider";
import { useCatalog } from "../../../../src/features/catalog/catalogContext";
import { VtesOfflineProvider } from "../../../../src/offline/vtes/VtesOfflineProvider";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../../src/offline/vtes/runtime";
import { createFakeServer } from "../../offline/fakeServer";
import { freshDbName, manualTimers } from "../../offline/helpers";

/**
 * Le téléchargement du catalogue : une panne affiche son motif sans boucler, un
 * 401 n'est pas une panne (il demande une reconnexion), et deux demandes en même
 * temps n'en font qu'une.
 */

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  cleanup();
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

function Probe() {
  const catalog = useCatalog();
  return (
    <div>
      <p data-testid="status">{catalog.status}</p>
      <p data-testid="error">{catalog.error ?? "—"}</p>
      <p data-testid="auth">{String(catalog.authRequired)}</p>
      <button type="button" onClick={() => void catalog.update()}>
        télécharger
      </button>
    </div>
  );
}

function mount(refresh: () => Promise<unknown>, child: ReactNode = <Probe />) {
  const runtime = createVtesOffline({
    client: createFakeServer().client,
    dbName: freshDbName("catalog"),
    autoRefresh: false,
    engine: { isOnline: () => false, lockName: null, timers: manualTimers().timers },
  });
  runtimes.push(runtime);
  vi.spyOn(runtime, "refresh").mockImplementation(refresh as never);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <VtesOfflineProvider runtime={runtime}>
      <CatalogProvider>{children}</CatalogProvider>
    </VtesOfflineProvider>
  );
  return render(<>{child}</>, { wrapper });
}

type Deferred = { resolve: (value: unknown) => void; reject: (reason: unknown) => void };

const click = async () => {
  await act(async () => {
    screen.getByRole("button", { name: "télécharger" }).click();
  });
};

describe("<CatalogProvider />", () => {
  it("une panne rend les motifs du rapport ; un autre essai les efface", async () => {
    const outcomes: unknown[] = [
      { refreshed: [], errors: ["serveur 500", "délai"], authRequired: false },
      { refreshed: ["catalog"], errors: [], authRequired: false },
    ];
    mount(async () => outcomes.shift());
    await click();
    expect(screen.getByTestId("status")).toHaveTextContent("error");
    expect(screen.getByTestId("error")).toHaveTextContent("serveur 500 ; délai");
    await click();
    expect(screen.getByTestId("status")).toHaveTextContent("idle");
    expect(screen.getByTestId("error")).toHaveTextContent("—");
  });

  it("une panne sans motif donne un message par défaut", async () => {
    mount(async () => ({ refreshed: [], errors: [], authRequired: false }));
    await click();
    expect(screen.getByTestId("error")).toHaveTextContent("Le catalogue n'a pas pu être téléchargé.");
  });

  it("un 401 n'est pas une erreur : la reconnexion est demandée, rien en rouge", async () => {
    mount(async () => ({ refreshed: [], errors: [], authRequired: true }));
    await click();
    expect(screen.getByTestId("status")).toHaveTextContent("idle");
    expect(screen.getByTestId("auth")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("—");
  });

  it("une exception, d'erreur ou non, est rendue comme motif", async () => {
    const failures = [new Error("coupure"), "texte brut"];
    mount(async () => {
      throw failures.shift();
    });
    await click();
    expect(screen.getByTestId("error")).toHaveTextContent("coupure");
    await click();
    expect(screen.getByTestId("error")).toHaveTextContent("texte brut");
  });

  it("deux demandes en même temps n'en font qu'une", async () => {
    let release: (value: unknown) => void = () => {};
    const refresh = vi.fn(() => new Promise((resolve) => (release = resolve)));
    mount(refresh);
    await click();
    await click();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("status")).toHaveTextContent("loading");
    await act(async () => release({ refreshed: ["catalog"], errors: [], authRequired: false }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("idle"));
  });

  it.each([
    ["réussie", (done: Deferred) => done.resolve({ refreshed: ["catalog"], errors: [], authRequired: false })],
    ["refusée en 401", (done: Deferred) => done.resolve({ refreshed: [], errors: [], authRequired: true })],
    ["en panne", (done: Deferred) => done.resolve({ refreshed: [], errors: ["serveur 500"], authRequired: false })],
    ["rompue", (done: Deferred) => done.reject(new Error("coupure"))],
  ])("démonté pendant une lecture %s : plus aucune mise à jour ni rejet (#104)", async (_, settle) => {
    const done = {} as Deferred;
    let update: () => Promise<void> = async () => {};
    function Capture() {
      update = useCatalog().update;
      return null;
    }
    const view = mount(() => new Promise((resolve, reject) => Object.assign(done, { resolve, reject })), <Capture />);
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = update();
    });
    view.unmount();
    // Comme après la fin d'un fichier de test : sans `window`, un `setState` de React lève.
    vi.stubGlobal("window", undefined);
    try {
      settle(done);
      await expect(pending).resolves.toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
