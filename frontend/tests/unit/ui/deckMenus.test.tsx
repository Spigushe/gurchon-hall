import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import { deckAction, renderApp, setOnline } from "./harness";

/** Les trois menus du détail d'un deck : contenu selon l'état, ordre au téléphone, feuilles. */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => {
  setViewportWidth(1024);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  vi.restoreAllMocks();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

async function openDeck({ width = 390, proxies = 1 } = {}) {
  setViewportWidth(width);
  const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
  const { key } = await app.runtime.actions.createDeck({ name: "Brujah", proxyAllowed: true });
  await app.runtime.actions.saveDeckCard(key, {
    cardId: 1,
    languageCode: "EN",
    cardSetId: 9,
    quantity: 2,
    proxyQuantity: proxies,
    acquiredQuantity: 2 - proxies,
  });
  await act(async () => {
    window.location.hash = hrefFor({ name: "deck", key });
  });
  await screen.findByTestId("deck-card");
  return app;
}

/** Les actions que liste un menu, dans l'ordre. */
function itemsOf(menu: "collection" | "share" | "edit"): string[] {
  const toggle = screen.getByTestId(`deck-menu-${menu}`);
  fireEvent.click(toggle);
  const items = Array.from(document.querySelectorAll(".action-menu__item"), (item) => item.getAttribute("data-testid")!);
  fireEvent.click(toggle);
  return items;
}

/** Les boutons de menu, dans l'ordre du DOM (donc de la tabulation). */
const menus = () => Array.from(document.querySelectorAll(".action-menu__toggle"), (toggle) => toggle.textContent);

describe("menus du détail d'un deck", () => {
  it("rangent les actions selon l'état du deck", async () => {
    await openDeck();
    expect(menus()).toEqual(["Éditer", "Collection", "Partager"]);
    expect(itemsOf("collection")).toEqual(["deck-take-stock", "deck-checklist-link"]);
    expect(itemsOf("share")).toEqual(["deck-share", "deck-export-game-link", "deck-export"]);
    expect(itemsOf("edit")).toEqual(["deck-edit", "deck-archive"]);
    // Hors ligne et jamais synchronisé : grisées, la raison dessous.
    expect(deckAction("deck-share")).toBeDisabled();
    expect(screen.getByTestId("deck-share-offline")).toHaveTextContent("Partager demande le réseau");
    expect(await screen.findByTestId("deck-export-game-link-reason")).toHaveTextContent("Disponible après synchronisation.");
    fireEvent.click(screen.getByTestId("deck-menu-share"));

    fireEvent.click(deckAction("deck-archive"));
    await screen.findByTestId("deck-archived-note");
    expect(menus()).toEqual(["Éditer", "Partager"]);
    expect(itemsOf("edit")).toEqual(["deck-edit", "deck-unarchive", "deck-delete"]);
    expect(deckAction("deck-edit")).toBeDisabled();
    expect(deckAction("deck-edit")).toHaveAccessibleDescription(/désarchivez-le pour le modifier/);
  });

  it("au téléphone, précèdent la composition, et se ferment avant la feuille d'une action", async () => {
    await openDeck({ proxies: 0 });
    expect(screen.queryByTestId("deck-menu-collection")).not.toBeInTheDocument();
    const toggle = screen.getByTestId("deck-menu-edit");
    const composition = screen.getByText("Composition");
    expect(toggle.compareDocumentPosition(composition) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle).toHaveAttribute("aria-haspopup", "dialog");

    fireEvent.click(deckAction("deck-edit"));
    expect(await screen.findByTestId("deck-edit-sheet")).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("au bureau, se ferment à Échap (focus rendu au bouton) et quand le focus en sort", async () => {
    await openDeck({ width: 1440 });
    const toggle = screen.getByTestId("deck-menu-share");
    fireEvent.click(toggle);
    // Le partage est grisé (hors ligne) : le focus va à la première action possible.
    expect(screen.getByTestId("deck-export")).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
    fireEvent.click(toggle);
    act(() => screen.getByTestId("deck-menu-edit").focus());
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it.each([390, 1440])("confirment la suppression sous « Supprimer », menu ouvert (%i px)", async (width) => {
    await openDeck({ width });
    // Chrome rend une promesse, jsdom n'a pas la méthode : l'effet ne doit rien en retourner.
    Element.prototype.scrollIntoView = () => Promise.resolve() as unknown as void;
    fireEvent.click(deckAction("deck-archive"));
    await screen.findByTestId("deck-archived-note");
    const remove = deckAction("deck-delete");
    fireEvent.click(remove);
    expect(remove).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("deck-delete-confirm")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Garder" }));
    expect(screen.queryByTestId("deck-delete-confirm")).not.toBeInTheDocument();
    expect(remove).toHaveFocus();
    // Fermer le menu annule la confirmation.
    fireEvent.click(remove);
    fireEvent.click(screen.getByTestId("deck-menu-edit"));
    fireEvent.click(screen.getByTestId("deck-menu-edit"));
    expect(screen.queryByTestId("deck-delete-confirm")).not.toBeInTheDocument();
  });

  it("garde le résultat de la copie après la fermeture du menu, avec le champ de repli", async () => {
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: false });
    const app = await openDeck();
    setOnline(true);
    await act(async () => {
      await app.runtime.engine.flush();
      await app.runtime.refresh();
    });
    await waitFor(() => expect(deckAction("deck-export-game-link")).toBeEnabled());
    fireEvent.click(deckAction("deck-export-game-link"));

    const field = await screen.findByTestId("deck-export-game-link-text");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(screen.getByTestId("deck-export-game-link-outcome")).toHaveTextContent("Copie automatique impossible");
  });
});
