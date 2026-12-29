import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "./harness";

describe("coquille : lien d'évitement", () => {
  it("« Aller au contenu » donne le focus à la zone principale sans changer d'adresse", async () => {
    await renderApp({ online: false, hash: "#/collection", catalog: true });
    await screen.findByTestId("stock-page");
    const hashBefore = window.location.hash;
    fireEvent.click(screen.getByRole("link", { name: "Aller au contenu" }));
    await waitFor(() => expect(screen.getByRole("main")).toHaveFocus());
    expect(window.location.hash).toBe(hashBefore);
  });
});
