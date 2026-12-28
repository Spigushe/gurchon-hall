import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import type { DeckKey } from "../../../src/offline/vtes";
import { CARD_SET_ID } from "../offline/fakeServer";
import { renderApp } from "./harness";

/**
 * Lot 14b, après la clôture : le panneau « Rendre » d'une ligne de deck survit aux relectures
 * (l'état d'ouverture vit dans la composition), et un carnet pas encore lu ne fait pas dire
 * « Personne inconnue » (D19, C24).
 */

const mocked = vi.hoisted(() => ({ catalogLoading: false, playersUnread: false }));

vi.mock("../../../src/features/catalog/catalogContext", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../src/features/catalog/catalogContext")>();
  return { ...original, useCatalogLoading: () => mocked.catalogLoading || original.useCatalogLoading() };
});

vi.mock("../../../src/offline/vtes", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../src/offline/vtes")>();
  return { ...original, useLocalPlayers: (...args: Parameters<typeof original.useLocalPlayers>) => {
    const players = original.useLocalPlayers(...args);
    return mocked.playersUnread ? undefined : players;
  } };
});

afterEach(() => {
  mocked.catalogLoading = false;
  mocked.playersUnread = false;
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1024 });
});

const FR = { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID };
const LOADED = { timeout: 10_000 };

async function openBorrowedLine() {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
  const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
  await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity: 2, proxyQuantity: 2 });
  await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 1, deck: deck.key }] });
  act(() => {
    window.location.hash = hrefFor({ name: "deck", key: deck.key as DeckKey });
  });
  await screen.findByTestId("deck-page");
  fireEvent.click(within(await screen.findByTestId("deck-card", {}, LOADED)).getByTestId("deck-card-open"));
  const toggle = await waitFor(() => within(screen.getByTestId("deck-card-detail")).getByTestId("deck-card-return-toggle"), LOADED);
  return { app, deck, toggle };
}

describe("« Rendre » depuis la ligne d'un deck", () => {
  it("reste ouvert quand une relecture remplace un instant la composition par le chargement", async () => {
    const { app, deck } = await openBorrowedLine();
    fireEvent.click(screen.getByTestId("deck-card-return-toggle"));
    expect(await screen.findByTestId("deck-card-return")).toBeInTheDocument();

    // Une relecture pendant laquelle le catalogue « charge » démonte les lignes ; un état porté par la ligne s'y perdrait.
    mocked.catalogLoading = true;
    await act(async () => {
      await app.runtime.actions.saveDeckCard(deck.key, { cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantity: 1, proxyQuantity: 1 });
    });
    await waitFor(() => expect(screen.queryByTestId("deck-card-detail")).not.toBeInTheDocument(), LOADED);
    mocked.catalogLoading = false;
    await act(async () => {
      await app.runtime.actions.saveDeckCard(deck.key, { cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantity: 2, proxyQuantity: 2 });
    });

    await waitFor(() => expect(screen.getByTestId("deck-card-detail")).toBeInTheDocument(), LOADED);
    // Le bouton dit « ouvert » dès le retour de la ligne ; le panneau se relit ensuite (emprunts) sans qu'on le rouvre.
    expect(screen.getByTestId("deck-card-return-toggle")).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByTestId("deck-card-return", {}, LOADED)).toBeInTheDocument();
  });

  it("ne dit pas « Personne inconnue » tant que le carnet n'est pas lu, et ne confirme pas avant", async () => {
    mocked.playersUnread = true;
    await openBorrowedLine();
    fireEvent.click(screen.getByTestId("deck-card-return-toggle"));
    const name = await screen.findByTestId("deck-card-return-loan-name", {}, LOADED);
    expect(name).not.toHaveTextContent("Personne inconnue");
    expect(name).toHaveTextContent("Emprunté à …");
    expect(screen.getByTestId("deck-card-return-confirm")).toBeDisabled();

    mocked.playersUnread = false;
    await act(async () => {
      fireEvent.change(screen.getByTestId("deck-card-return-day"), { target: { value: "2026-12-05" } });
    });
    await waitFor(() => expect(screen.getByTestId("deck-card-return-loan-name")).toHaveTextContent("Emprunté à Marc"), LOADED);
    expect(screen.getByTestId("deck-card-return-confirm")).toBeEnabled();
  });
});
