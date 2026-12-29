import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adopt = vi.hoisted(() => vi.fn());
vi.mock("../../../../src/offline/vtes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../src/offline/vtes")>()),
  adoptLegacyDatabase: adopt,
}));

import { LegacyAdoptionBanner } from "../../../../src/features/auth/LegacyAdoptionBanner";

/**
 * Proposition de rattacher la base d'avant les comptes (Lot 6, P3) : rien n'est
 * recopié sans confirmation, et « Pas maintenant » laisse la base historique intacte.
 */

beforeEach(() => {
  adopt.mockReset();
});
afterEach(cleanup);

const mount = (onDone = vi.fn()) => {
  render(<LegacyAdoptionBanner targetDbName="vtes-42" accountLabel="Léa" onDone={onDone} />);
  return onDone;
};

describe("<LegacyAdoptionBanner />", () => {
  it("nomme le compte et ne touche à rien avant confirmation", () => {
    mount();
    expect(screen.getByRole("alert")).toHaveTextContent("Les rattacher à Léa ?");
    expect(adopt).not.toHaveBeenCalled();
  });

  it("rattache la base historique à la base du compte, puis prévient l'appelant", async () => {
    adopt.mockResolvedValue(undefined);
    const onDone = mount();
    fireEvent.click(screen.getByTestId("legacy-adoption-confirm"));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(adopt).toHaveBeenCalledWith("vtes-42");
  });

  it("garde la proposition et montre l'erreur quand le rattachement échoue", async () => {
    adopt.mockImplementation(async () => {
      throw new Error("Base verrouillée.");
    });
    const onDone = mount();
    fireEvent.click(screen.getByTestId("legacy-adoption-confirm"));
    expect(await screen.findByText("Base verrouillée.")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByTestId("legacy-adoption-confirm")).toBeEnabled();
  });

  it("« Pas maintenant » retire la bannière sans rien adopter", () => {
    const onDone = mount();
    fireEvent.click(screen.getByTestId("legacy-adoption-dismiss"));
    expect(screen.queryByTestId("legacy-adoption-banner")).not.toBeInTheDocument();
    expect(adopt).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});
