import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import { renderApp } from "./harness";

// Lot 17 : la page des manques, la checklist d'assemblage et leurs entrées. Lecture locale seule,
// donc tout se joue hors ligne, sur la projection (file comprise).

const go = (route: Parameters<typeof hrefFor>[0]) =>
  act(() => {
    window.location.hash = hrefFor(route);
  });

async function deckWithProxies() {
  const app = await renderApp({ online: false, catalog: true, hash: "#/decks" });
  // Une saisie encore en file : un exemplaire possédé de la carte 1.
  await app.runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
  const { key } = await app.runtime.actions.importDeck({
    deck: { name: "Brujah", status: "active", proxyAllowed: true },
    lines: [
      { cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 3, proxyQuantity: 3 },
      { cardId: 2, languageCode: "EN", cardSetId: 9, quantity: 2, proxyQuantity: 0 },
    ],
  });
  return { ...app, key };
}

describe("page des manques", () => {
  it("sépare ce qui est à prendre de ce qui est à commander, compte la file, et exporte", async () => {
    const app = await deckWithProxies();
    await go({ name: "missing" });
    const page = await screen.findByTestId("missing-page");

    const take = await within(page).findByTestId("missing-take-row");
    expect(take).toHaveTextContent("1×Élan vitalNon rangé : 1");
    const order = within(page).getByTestId("missing-order-row");
    expect(order).toHaveTextContent("2×Élan vital");
    // Le miroir de test n'a pas d'extension POD : statut inconnu, jamais « pas en POD ».
    expect(within(page).getByTestId("missing-order-unknown")).toBeInTheDocument();
    expect(within(page).getByTestId("missing-export-search-text")).toHaveValue("2x Élan vital");
    expect(within(page).getByTestId("missing-export-pod-copy")).toBeDisabled();
    expect(within(page).getByTestId("missing-reminder")).toHaveTextContent("DriveThruCards");
    expect(within(page).getByTestId("missing-take-stock")).toHaveAttribute("href", `#/decks/${app.key}?action=prendre`);

    // Décocher le deck le sort du calcul.
    fireEvent.click(within(page).getByTestId("missing-deck-toggle"));
    expect(within(page).queryByTestId("missing-take")).not.toBeInTheDocument();
    expect(within(page).getByTestId("missing-none")).toBeInTheDocument();
  });

  it("limitée à un deck, et accessible depuis la liste et la page du deck", async () => {
    const app = await deckWithProxies();
    await screen.findByTestId("decks-missing-link");
    await go({ name: "deck", key: app.key });
    const link = await screen.findByTestId("deck-missing-link");
    expect(link).toHaveAttribute("href", `#/manques?deck=${app.key}`);
    expect(screen.getByTestId("deck-checklist-link")).toHaveAttribute("href", `#/decks/${app.key}/checklist`);
    await go({ name: "missing", deck: app.key });
    const page = await screen.findByTestId("missing-page");
    expect(page).toHaveAttribute("data-scope", "deck");
    expect(within(page).queryByTestId("missing-deck-toggle")).not.toBeInTheDocument();
    expect(within(page).getByTestId("missing-take-row")).toBeInTheDocument();
  });
});

describe("checklist d'assemblage", () => {
  it("une case par exemplaire, le rangement par part, et l'invite à prendre au stock", async () => {
    const app = await deckWithProxies();
    await go({ name: "deckChecklist", key: app.key });
    const sheet = await screen.findByTestId("deck-checklist");
    expect(within(sheet).getByTestId("checklist-title")).toHaveTextContent("Brujah");
    const cards = within(sheet).getAllByTestId("checklist-card");
    const ledger = cards.find((card) => card.getAttribute("data-card-id") === "1") as HTMLElement;
    const parts = within(ledger).getAllByTestId("checklist-part").map((part) => part.textContent);
    expect(parts).toEqual(["libre dans Non rangé : 1", "proxy"]);
    expect(within(ledger).getAllByRole("checkbox")).toHaveLength(3);
    const lantern = cards.find((card) => card.getAttribute("data-card-id") === "2") as HTMLElement;
    expect(within(lantern).getAllByTestId("checklist-part").map((part) => part.textContent)).toEqual(["Non rangé"]);
    expect(screen.getByTestId("checklist-take-stock-link")).toHaveAttribute("href", `#/decks/${app.key}?action=prendre`);
  });
});
