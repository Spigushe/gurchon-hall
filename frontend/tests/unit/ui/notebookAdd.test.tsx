import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderApp } from "./harness";

/**
 * Lot 14b : le Carnet ajoute directement une personne ou un lieu, hors ligne, par la file
 * (`player.create`, `venue.create`), sans passer par la saisie d'une partie ou d'un prêt.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => setViewportWidth(1024));

async function openNotebook(width: number) {
  setViewportWidth(width);
  const app = await renderApp({ online: false, hash: "#/carnet" });
  await screen.findByTestId("notebook-page");
  // La page s'affiche avant la lecture du carnet : on attend ses listes.
  await screen.findByTestId("notebook-player-add-input");
  return app;
}

const names = (prefix: "player" | "venue") =>
  within(screen.getByTestId(`notebook-${prefix}-list`))
    .queryAllByTestId(`notebook-${prefix}-name`)
    .map((node) => node.textContent);

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("Carnet : ajout direct (%s)", (_label, width) => {
  it("ajoute une personne par la file, vide le champ, et la liste la montre", async () => {
    const app = await openNotebook(width);
    fireEvent.change(screen.getByTestId("notebook-player-add-input"), { target: { value: "  Léa  " } });
    fireEvent.click(screen.getByTestId("notebook-player-add-submit"));
    await waitFor(() => expect(names("player")).toContain("Léa"));
    expect(screen.getByTestId("notebook-player-add-input")).toHaveValue("");
    const queued = await app.runtime.outbox.list();
    expect(queued.map((entry) => entry.operation.type)).toEqual(["player.create"]);
  });

  it("ajoute un lieu par la file", async () => {
    const app = await openNotebook(width);
    if (width < 1024) fireEvent.click(screen.getByTestId("notebook-tab-venues"));
    fireEvent.change(await screen.findByTestId("notebook-venue-add-input"), { target: { value: "Le Bar à Dés" } });
    fireEvent.click(screen.getByTestId("notebook-venue-add-submit"));
    await waitFor(() => expect(names("venue")).toContain("Le Bar à Dés"));
    const queued = await app.runtime.outbox.list();
    expect(queued.map((entry) => entry.operation.type)).toEqual(["venue.create"]);
  });

  it("refuse un nom vide ou déjà présent (casse et accents ignorés), sans rien écrire", async () => {
    const app = await openNotebook(width);
    fireEvent.click(screen.getByTestId("notebook-player-add-submit"));
    expect(await screen.findByTestId("notebook-player-add-error")).toHaveTextContent("Le nom ne peut pas être vide.");
    fireEvent.change(screen.getByTestId("notebook-player-add-input"), { target: { value: "Léa" } });
    expect(screen.queryByTestId("notebook-player-add-error")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("notebook-player-add-submit"));
    await waitFor(() => expect(names("player")).toContain("Léa"));
    fireEvent.change(screen.getByTestId("notebook-player-add-input"), { target: { value: "LEA" } });
    fireEvent.click(screen.getByTestId("notebook-player-add-submit"));
    expect(await screen.findByTestId("notebook-player-add-error")).toHaveTextContent("Un adversaire porte déjà ce nom.");
    expect(await app.runtime.outbox.list()).toHaveLength(1);
  });
});
