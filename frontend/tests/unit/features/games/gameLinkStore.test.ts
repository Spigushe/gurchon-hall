import { afterEach, describe, expect, it, vi } from "vitest";
import { installGameLinkCapture } from "../../../../src/features/games/gameLinkCapture";
import {
  getGameLinkQueue,
  receiveGameLink,
  releaseGameLink,
  resetGameLinks,
} from "../../../../src/features/games/gameLinkStore";

const LINK = "action=nouvelle&v=1&id=85e4d8d6ff1bb3d1";
const queries = () => getGameLinkQueue().map((item) => item.query);
/** Les `hashchange` sont différés : on attend celui qui vise `hash`. */
const goTo = (hash: string) =>
  new Promise<void>((resolve) => {
    const listener = (event: HashChangeEvent) => {
      if (new URL(event.newURL).hash !== hash) return;
      window.removeEventListener("hashchange", listener);
      resolve();
    };
    window.addEventListener("hashchange", listener);
    window.location.hash = hash;
  });

afterEach(() => {
  resetGameLinks();
  window.location.hash = "";
});

describe("file des liens de partie", () => {
  it("garde l'ordre, ignore un lien déjà en attente et ne libère que la tête", () => {
    receiveGameLink("a");
    receiveGameLink("b");
    receiveGameLink("a");
    expect(queries()).toEqual(["a", "b"]);
    const [first, second] = getGameLinkQueue();
    releaseGameLink(second.seq);
    expect(queries()).toEqual(["a", "b"]);
    releaseGameLink(first.seq);
    expect(queries()).toEqual(["b"]);
  });

  it("retrouve la file après un rechargement", async () => {
    receiveGameLink("a");
    receiveGameLink("b");
    vi.resetModules();
    const reloaded = await import("../../../../src/features/games/gameLinkStore");
    expect(reloaded.getGameLinkQueue().map((item) => item.query)).toEqual(["a", "b"]);
  });

  it("retire le lien de l'adresse, au démarrage comme ensuite", async () => {
    window.history.replaceState(null, "", `#/parties?${LINK}`);
    const uninstall = installGameLinkCapture();
    expect(window.location.hash).toBe("#/parties");
    expect(queries()).toEqual([LINK]);

    window.history.replaceState(null, "", "#/decks/id:1");
    await goTo("#/parties?action=nouvelle&v=2");
    expect(window.location.hash).toBe("#/decks/id:1");
    expect(queries()).toEqual([LINK, "action=nouvelle&v=2"]);

    await goTo("#/parties?action=nouvelle");
    expect(window.location.hash).toBe("#/parties?action=nouvelle");
    uninstall();
  });
});
