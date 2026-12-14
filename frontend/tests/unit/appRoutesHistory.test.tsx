import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  consumeIntent,
  hrefFor,
  navigate,
  parseHash,
  replaceDecksFilter,
  replaceSearchQuery,
  replaceStockInventory,
  useRoute,
} from "../../src/app/routes";

/**
 * Les fonctions d'adresse qui touchent l'historique du navigateur : changer de
 * filtre ou consommer une intention ne crée jamais d'étape de retour arrière
 * (`replaceState`), alors qu'ouvrir une page en crée une (`navigate`).
 */

afterEach(() => {
  window.location.hash = "";
});

describe("adresse sans étape d'historique", () => {
  it("consommer une intention garde l'onglet des decks et le rangement de la Collection", () => {
    window.location.hash = "#/decks?action=importer&filtre=archives";
    consumeIntent(parseHash(window.location.hash));
    expect(window.location.hash).toBe(hrefFor({ name: "decks", filter: "archived" }));

    window.location.hash = "#/collection?action=ajouter&rangement=3";
    const stock = parseHash(window.location.hash);
    expect(stock).toMatchObject({ name: "stock", intent: "add" });
    consumeIntent(stock);
    expect(window.location.hash).toBe("#/collection?rangement=3");

    window.location.hash = "#/parties?action=nouvelle";
    consumeIntent(parseHash(window.location.hash));
    expect(window.location.hash).toBe("#/parties");
  });

  it("ne touche à rien pour une route sans intention ou qui n'en porte pas", () => {
    window.location.hash = "#/decks";
    const before = window.history.length;
    consumeIntent(parseHash("#/decks"));
    consumeIntent({ name: "home" });
    consumeIntent({ name: "tournaments" });
    expect(window.location.hash).toBe("#/decks");
    expect(window.history.length).toBe(before);
  });

  it("réécrit le rangement, l'onglet et le texte cherché sans hashchange", () => {
    let fired = 0;
    const count = () => (fired += 1);
    window.addEventListener("hashchange", count);
    replaceStockInventory("id:3");
    expect(window.location.hash).toBe("#/collection?rangement=3");
    replaceStockInventory(undefined);
    expect(window.location.hash).toBe("#/collection");
    replaceDecksFilter("draft");
    expect(window.location.hash).toBe(hrefFor({ name: "decks", filter: "draft" }));
    replaceSearchQuery("  anson ", "id:4");
    expect(window.location.hash).toBe("#/chercher?q=anson&deck=id:4");
    replaceSearchQuery("", undefined);
    expect(window.location.hash).toBe("#/chercher");
    window.removeEventListener("hashchange", count);
    expect(fired).toBe(0);
  });

  it("une route inconnue retombe sur l'accueil", () => {
    expect(hrefFor({ name: "not-found" })).toBe("#/");
  });
});

describe("useRoute", () => {
  it("suit le hash : navigate change la route rendue", async () => {
    window.location.hash = "#/decks";
    const { result } = renderHook(() => useRoute());
    expect(result.current.name).toBe("decks");
    await act(async () => {
      navigate({ name: "games" });
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(result.current.name).toBe("games");
  });
});
