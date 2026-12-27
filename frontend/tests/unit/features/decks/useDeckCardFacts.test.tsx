import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useDeckCardFacts } from "../../../../src/features/decks/useDeckCardFacts";
import { VtesOfflineProvider } from "../../../../src/offline/vtes/VtesOfflineProvider";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../../src/offline/vtes/runtime";
import { createFakeServer } from "../../offline/fakeServer";
import { freshDbName, manualTimers } from "../../offline/helpers";

/**
 * Les faits d'un deck ne se rendent que pour la liste de cartes lue : quand la liste change (les lignes
 * arrivent après un premier rendu sans carte), l'ancien résultat, ici la liste vide, ne tient pas lieu de
 * réponse. Sans cela, toutes les cartes passaient un instant « Hors catalogue local » et les détails
 * ouverts étaient remontés.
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

describe("useDeckCardFacts", () => {
  it("ne rend pas le résultat d'une autre liste pendant la nouvelle lecture", async () => {
    const runtime = createVtesOffline({
      client: createFakeServer().client,
      dbName: freshDbName("deck-facts"),
      autoRefresh: false,
      engine: { isOnline: () => false, lockName: null, timers: manualTimers().timers },
    });
    runtimes.push(runtime);
    const wrapper = ({ children }: { children: ReactNode }) => <VtesOfflineProvider runtime={runtime}>{children}</VtesOfflineProvider>;
    const { result, rerender } = renderHook(({ ids }: { ids: number[] }) => useDeckCardFacts(ids), { wrapper, initialProps: { ids: [] as number[] } });

    await waitFor(() => expect(result.current).toBeInstanceOf(Map));
    const seen: Array<boolean> = [];
    rerender({ ids: [1, 2] });
    // Le rendu qui suit le changement de liste n'a pas encore de lecture pour elle : `undefined`, pas la Map vide d'avant.
    seen.push(result.current === undefined);
    await act(async () => {});
    await waitFor(() => expect(result.current).toBeInstanceOf(Map));
    expect(seen).toEqual([true]);
  });
});
