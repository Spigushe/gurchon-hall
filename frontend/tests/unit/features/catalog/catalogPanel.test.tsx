import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogPanel } from "../../../../src/features/catalog/CatalogPanel";
import { CatalogContext, type CatalogState } from "../../../../src/features/catalog/catalogContext";
import { VtesOfflineProvider } from "../../../../src/offline/vtes/VtesOfflineProvider";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../../src/offline/vtes/runtime";
import { createFakeServer } from "../../offline/fakeServer";
import { freshDbName, manualTimers } from "../../offline/helpers";

/**
 * Ce que dit le panneau du catalogue : combien de cartes, quoi faire s'il manque
 * hors ligne, pourquoi un téléchargement a échoué. Sans catalogue, on ne cherche
 * ni ne saisit de carte hors ligne : le panneau doit le dire.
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

const state = (over: Partial<CatalogState> = {}): CatalogState => ({
  count: 4000,
  detailsComplete: true,
  loading: false,
  status: "idle",
  error: null,
  authRequired: false,
  update: vi.fn(async () => {}),
  ...over,
});

function mount(ui: ReactNode, catalog: CatalogState, online = true) {
  const runtime = createVtesOffline({
    client: createFakeServer().client,
    dbName: freshDbName("catalog-panel"),
    autoRefresh: false,
    engine: { isOnline: () => online, lockName: null, timers: manualTimers().timers },
  });
  runtimes.push(runtime);
  return render(
    <VtesOfflineProvider runtime={runtime}>
      <CatalogContext.Provider value={catalog}>{ui}</CatalogContext.Provider>
    </VtesOfflineProvider>,
  );
}

describe("<CatalogPanel /> pleine", () => {
  it("dit le nombre de cartes et lance la mise à jour", () => {
    const catalog = state();
    mount(<CatalogPanel />, catalog);
    expect(screen.getByTestId("catalog-state")).toHaveTextContent(/Catalogue à jour — .*4.?000 cartes/);
    fireEvent.click(screen.getByTestId("catalog-update"));
    expect(catalog.update).toHaveBeenCalledTimes(1);
  });

  it("hors ligne : mise à jour grisée et explication", () => {
    mount(<CatalogPanel />, state(), false);
    expect(screen.getByTestId("catalog-update")).toBeDisabled();
    expect(screen.getByText("La mise à jour demande une connexion.")).toBeInTheDocument();
  });

  it("catalogue absent hors ligne : dit qu'on ne peut pas chercher de carte et comment y remédier", () => {
    mount(<CatalogPanel />, state({ count: 0 }), false);
    expect(screen.getByTestId("catalog-state")).toHaveTextContent("pas encore téléchargé");
    expect(screen.getByTestId("catalog-offline-hint")).toHaveTextContent("Connectez-vous une première fois");
  });

  it("une panne affiche son motif, un téléchargement en cours grise le bouton", () => {
    mount(<CatalogPanel />, state({ status: "error", error: "serveur 500" }));
    expect(screen.getByTestId("catalog-error")).toHaveTextContent("Téléchargement impossible : serveur 500");
    cleanup();
    mount(<CatalogPanel />, state({ status: "loading", loading: true }));
    expect(screen.getByTestId("catalog-update")).toBeDisabled();
    expect(screen.getByTestId("catalog-update")).toHaveTextContent("Téléchargement en cours…");
  });

  it("avant la première lecture : « Lecture du catalogue… »", () => {
    mount(<CatalogPanel />, state({ count: undefined }));
    expect(screen.getByTestId("catalog-state")).toHaveTextContent("Lecture du catalogue…");
  });

  it("un 401 propose de se reconnecter, sans l'afficher comme une panne", () => {
    mount(<CatalogPanel />, state({ authRequired: true }));
    expect(screen.getByTestId("catalog-auth-required")).toHaveTextContent("Reconnexion nécessaire");
    expect(screen.queryByTestId("catalog-error")).not.toBeInTheDocument();
  });
});

describe("<CatalogPanel compact />", () => {
  it("catalogue présent : lien « Mettre à jour » ; absent : « Télécharger le catalogue » et mention hors ligne", () => {
    const catalog = state();
    mount(<CatalogPanel compact />, catalog);
    fireEvent.click(screen.getByTestId("catalog-update"));
    expect(catalog.update).toHaveBeenCalledTimes(1);
    cleanup();

    mount(<CatalogPanel compact />, state({ count: 0 }), false);
    expect(screen.getByTestId("catalog-offline-hint")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-update")).toHaveTextContent("Télécharger le catalogue");
    expect(screen.getByTestId("catalog-update")).toBeDisabled();
  });
});
