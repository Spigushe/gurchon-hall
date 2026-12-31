import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copiedVdbLinkOf, resetClipboardAsk } from "../../../src/features/decks/vdb/copiedVdbLink";
import { createFakeServer } from "../offline/fakeServer";
import { crypt, library } from "../offline/fixtures/syntheticCatalog";
import { renderApp, setOnline } from "./harness";

/** Lien de deck VDB copié (Lot 20) : proposé sur toute page, importé après validation. */

const LIVING = "https://vdb.im/decks/e63cf2a03";
const SNAPSHOT = "https://vdb.im/decks/5f014f27c";
const LONG = "https://vdb.im/decks/deck?name=Trophy%20Hunter&author=G#200015=3;100020=2";

const vdbDeck = (id: string, snapshot: boolean) => ({
  vdb_deck_id: id,
  name: "Chez VDB",
  author: null,
  description: null,
  cards: [{ vekn_id: 100020, quantity: 3 }],
  fetched_at: "2026-12-30T10:00:00Z",
  snapshot,
});

const readText = vi.fn<() => Promise<string>>();
let permission: PermissionState;

beforeEach(() => {
  permission = "granted";
  resetClipboardAsk();
  window.localStorage.removeItem("gurchon-hall:vdb-link-seen");
  readText.mockReset();
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText } });
  Object.defineProperty(navigator, "permissions", {
    configurable: true,
    value: { query: () => Promise.resolve({ state: permission }) },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  Object.defineProperty(navigator, "permissions", { configurable: true, value: undefined });
});

function open(hash: string, online = false) {
  const server = createFakeServer();
  server.state.catalog = [
    crypt({ id: 15, name: "Dmitra Ilyanova", group: "G5", capacity: 9, clan: "Brujah" }),
    library({ id: 20, name: "Blur", types: ["Combat"], cardSetIds: [9, 31] }),
  ];
  return renderApp({ server, catalog: true, online, hash });
}

const comeBack = () => act(async () => void window.dispatchEvent(new Event("focus")));

const pasteOnPage = (text: string) =>
  fireEvent.paste(document.body, { clipboardData: { getData: () => text } });

describe("lien VDB copié", () => {
  it("reconnaît les adresses de deck, et rien d'autre", () => {
    expect(copiedVdbLinkOf(LIVING)).toMatchObject({ key: "deck:e63cf2a03", vdbDeckId: "e63cf2a03" });
    expect(copiedVdbLinkOf(LONG)).toMatchObject({ vdbDeckId: null, name: "Trophy Hunter" });
    for (const text of ["", "3x Blur", "https://vdb.im/cards/100020", "https://vdb.im/decks/deck", "https://example.org/decks/e63cf2a03"]) {
      expect(copiedVdbLinkOf(text)).toBeNull();
    }
  });

  it("hors de Decks : une liste portée par l'adresse s'importe hors ligne, sans se reproposer", async () => {
    readText.mockResolvedValue(LONG);
    const { runtime } = await open("#/parties");
    expect(await screen.findByTestId("copied-vdb-link")).toHaveTextContent("Trophy Hunter");
    expect(await runtime.outbox.list()).toEqual([]);

    fireEvent.click(screen.getByTestId("copied-vdb-link-import"));
    expect(await screen.findByTestId("deck-import-name")).toHaveValue("Trophy Hunter");
    expect(window.location.hash).toBe("#/parties");
    fireEvent.click(screen.getByTestId("deck-import-create"));
    await screen.findByTestId("deck-page");
    await waitFor(() => expect(screen.queryByTestId("deck-import-sheet")).toBeNull());

    await comeBack();
    expect(screen.queryByTestId("copied-vdb-link")).toBeNull();
  });

  it.each([
    [LIVING, "e63cf2a03", false, "lié à VDB (e63cf2a03)"],
    [SNAPSHOT, "5f014f27c", true, "copie figée"],
  ])("collé hors d'un champ, %s s'ouvre dans l'aperçu", async (link, id, snapshot, source) => {
    readText.mockResolvedValue("");
    const { ui, runtime } = await open("#/parties", true);
    ui.vdbDecks.set(id, vdbDeck(id, snapshot));
    await screen.findByTestId("games-paste-link");
    pasteOnPage(link);
    expect(await screen.findByTestId("deck-import-source")).toHaveTextContent(source);
    setOnline(false);
    fireEvent.click(screen.getByTestId("deck-import-create"));
    await screen.findByTestId("deck-page");
    const [create] = (await runtime.outbox.list()).map((entry) => entry.operation);
    expect(create).toMatchObject({ type: "deck.create", data: snapshot ? { name: "Chez VDB" } : { vdb_deck_id: id } });
    expect(JSON.stringify(create).includes("vdb_deck_id")).toBe(!snapshot);
  });

  it("un deck déjà lié se met à jour, et le bandeau attend la fin d'une saisie", async () => {
    readText.mockResolvedValue("");
    const { runtime } = await open("#/parties?action=nouvelle");
    await act(async () => {
      await runtime.actions.importDeck({ deck: { name: "Déjà là", proxyAllowed: true, vdbDeckId: "e63cf2a03" }, lines: [] });
    });
    await screen.findByTestId("game-form-notes");
    readText.mockResolvedValue(LIVING);
    await comeBack();
    expect(screen.queryByTestId("copied-vdb-link")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(await screen.findByTestId("copied-vdb-link")).toHaveTextContent("Déjà lié à « Déjà là »");
    expect(screen.getByTestId("copied-vdb-link-import")).toHaveTextContent("Mettre à jour");
    fireEvent.click(screen.getByTestId("copied-vdb-link-dismiss"));
    await comeBack();
    expect(screen.queryByTestId("copied-vdb-link")).toBeNull();
  });

  it("accueil mobile : le bouton ouvre l'aperçu du lien, ou le champ vide sans lien", async () => {
    const width = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    permission = "denied";
    await open("#/");
    readText.mockResolvedValue("autre chose");
    fireEvent.click(await screen.findByTestId("home-paste-vdb"));
    expect(await screen.findByTestId("deck-import-text")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));

    readText.mockResolvedValue(LONG);
    fireEvent.click(screen.getByTestId("home-paste-vdb"));
    expect(await screen.findByTestId("deck-import-name")).toHaveValue("Trophy Hunter");
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
  });

  it("accueil mobile : pas de bouton là où le lien copié se propose de lui-même", async () => {
    const width = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    const query = vi.spyOn(navigator.permissions, "query");
    readText.mockResolvedValue("");
    await open("#/");
    await screen.findByTestId("home-shortcut-game");
    await waitFor(() => expect(query).toHaveBeenCalledTimes(2)); // le bandeau, puis le bouton
    await act(async () => {});
    expect(screen.queryByTestId("home-paste-vdb")).toBeNull();
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
  });

  it("ne demande l'autorisation qu'une fois, et jamais après un refus", async () => {
    permission = "prompt";
    readText.mockRejectedValue(new DOMException("refusé", "NotAllowedError"));
    await open("#/parties");
    await waitFor(() => expect(readText).toHaveBeenCalledTimes(1));
    await comeBack();
    permission = "denied";
    await comeBack();
    expect(readText).toHaveBeenCalledTimes(1);
  });
});
