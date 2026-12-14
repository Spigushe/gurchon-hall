import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import { renderApp } from "./harness";

// Lot 17, P6 : la checklist d'assemblage. Lecture locale seule, donc tout se joue hors ligne, sur la
// projection (file comprise).

const go = (route: Parameters<typeof hrefFor>[0]) =>
  act(() => {
    window.location.hash = hrefFor(route);
  });

async function deckWithProxies() {
  const app = await renderApp({ online: false, catalog: true, hash: "#/decks" });
  // Une saisie encore en file : un exemplaire possédé de la carte 1.
  await app.runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
  const { key } = await app.runtime.actions.importDeck({
    deck: { name: "Brujah", proxyAllowed: true },
    lines: [
      { cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 3, proxyQuantity: 3 },
      { cardId: 2, languageCode: "EN", cardSetId: 9, quantity: 2, proxyQuantity: 0 },
    ],
  });
  return { ...app, key };
}

describe("checklist d'assemblage", () => {
  it("une case par exemplaire sans mention de rangement ni invite à prendre au stock", async () => {
    const app = await deckWithProxies();
    await go({ name: "deckChecklist", key: app.key });
    const sheet = await screen.findByTestId("deck-checklist");
    expect(within(sheet).getByTestId("checklist-title")).toHaveTextContent("Brujah");
    const cards = within(sheet).getAllByTestId("checklist-card");
    const ledger = cards.find((card) => card.getAttribute("data-card-id") === "1") as HTMLElement;
    // Aucune mention de rangement ni de part à côté des cases : seules les cases parlent.
    const parts = within(ledger).getAllByTestId("checklist-part");
    expect(parts.map((part) => part.getAttribute("data-kind"))).toEqual(["free", "proxy"]);
    expect(parts.map((part) => part.textContent)).toEqual(["", ""]);
    expect(within(ledger).getAllByRole("checkbox")).toHaveLength(3);
    const lantern = cards.find((card) => card.getAttribute("data-card-id") === "2") as HTMLElement;
    expect(within(lantern).getAllByTestId("checklist-part").map((part) => part.getAttribute("data-kind"))).toEqual(["real"]);
    expect(lantern).not.toHaveTextContent("Non rangé");
    expect(screen.queryByTestId("checklist-take-stock")).not.toBeInTheDocument();
  });

  it("ligne : « <qté>x <nom> » à gauche, POD puis cases grisées puis cases vides à droite", async () => {
    const app = await deckWithProxies();
    const { db } = app.runtime;
    // 3 exemplaires possédés, 2 réservés par le deck : un reste libre.
    await app.runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 3 });
    const other = await app.runtime.actions.importDeck({
      deck: { name: "Mixte", proxyAllowed: true },
      lines: [{ cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 4, proxyQuantity: 2 }],
    });
    await go({ name: "deckChecklist", key: other.key });
    const sheet = await screen.findByTestId("deck-checklist");
    // Le miroir se complète une fois la page montée (comme à l'arrivée d'un import du catalogue).
    await db.cardSets.put({ id: 77, abbrev: "POD", fullName: "Print on Demand", releaseDate: null, company: null, isPlaceholder: false });
    const card = await db.cards.get(1);
    await db.cards.put({ ...(card as NonNullable<typeof card>), cardSetIds: [...(card?.cardSetIds ?? []), 77] });
    const row = within(sheet).getByTestId("checklist-card");
    expect(row.firstElementChild).toHaveTextContent(/^4x /);
    const right = row.lastElementChild as HTMLElement;
    await within(row).findByTestId("checklist-pod");
    expect(right.firstElementChild).toHaveAttribute("data-testid", "checklist-pod");
    expect(within(row).getAllByTestId("checklist-pod")).toHaveLength(1);
    expect(within(row).getByTestId("checklist-pod")).toHaveTextContent("POD");
    const boxes = within(row).getAllByRole("checkbox");
    // Deux réels (grisées), un proxy qu'un exemplaire libre remplace, un proxy à se procurer (vide, sans data-state).
    expect(boxes.map((box) => box.getAttribute("data-state"))).toEqual(["in-deck", "in-deck", "in-collection", null]);
    expect(boxes.every((box) => box.classList.contains("ck-box"))).toBe(true);
    // Rien d'autre sur la ligne que la quantité, le nom, POD et les cases.
    expect(row.textContent).not.toMatch(/proxy|rangé|libre/i);
  });

  it("POD absent d'une carte ou statut inconnu : aucune mention", async () => {
    const app = await deckWithProxies();
    await go({ name: "deckChecklist", key: app.key });
    const sheet = await screen.findByTestId("deck-checklist");
    await within(sheet).findAllByTestId("checklist-card");
    // Le miroir de test n'a pas d'extension POD : statut inconnu.
    expect(within(sheet).queryByTestId("checklist-pod")).not.toBeInTheDocument();
    // Extension POD présente, mais la carte 2 n'y est pas.
    await app.runtime.db.cardSets.put({ id: 77, abbrev: "POD", fullName: null, releaseDate: null, company: null, isPlaceholder: false });
    const card = await app.runtime.db.cards.get(1);
    await app.runtime.db.cards.put({ ...(card as NonNullable<typeof card>), cardSetIds: [9, 77] });
    const rows = await within(sheet).findAllByTestId("checklist-card");
    const pods = await within(sheet).findAllByTestId("checklist-pod");
    expect(pods).toHaveLength(1);
    const owner = rows.find((row) => row.contains(pods[0])) as HTMLElement;
    expect(owner).toHaveAttribute("data-card-id", "1");
  });

  it("légende : un exemple de chaque case et POD", async () => {
    const app = await deckWithProxies();
    await go({ name: "deckChecklist", key: app.key });
    const legend = await screen.findByTestId("checklist-legend");
    const items = within(legend).getAllByTestId("checklist-legend-item");
    expect(items.map((item) => item.getAttribute("data-legend"))).toEqual(["in-deck", "in-collection", "to-get", "pod"]);
    expect(legend).toHaveTextContent("POD");
    expect(legend.querySelectorAll('.ck-box[data-state="in-deck"]')).toHaveLength(1);
    expect(legend.querySelectorAll('.ck-box[data-state="in-collection"]')).toHaveLength(1);
    expect(legend.querySelectorAll(".ck-box:not([data-state])")).toHaveLength(1);
  });
});

describe("checklist d'assemblage : accès à la page", () => {
  it("un deck inconnu de l'appareil : « Deck introuvable » et un retour à la liste", async () => {
    await renderApp({ online: false, catalog: true, hash: "#/decks/id:424242/checklist" });
    const missing = await screen.findByTestId("deck-not-found");
    expect(missing).toHaveTextContent("Deck introuvable");
    fireEvent.click(within(missing).getByRole("link", { name: /Retour aux decks/ }));
    await screen.findByTestId("decks-page");
  });

  it("« Deck » ramène au détail du deck, et « Imprimer » lance l'impression du navigateur", async () => {
    const app = await deckWithProxies();
    await go({ name: "deckChecklist", key: app.key });
    await screen.findByTestId("deck-checklist");
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    fireEvent.click(screen.getByTestId("checklist-print"));
    expect(print).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("checklist-back"));
    await screen.findByTestId("deck-page");
  });
});
