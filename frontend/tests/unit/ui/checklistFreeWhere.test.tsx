import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import { freeCoverByInventory, freeCover, type ChecklistSource } from "../../../src/features/decks/checklist/checklistSource";
import { renderApp } from "./harness";

// Lot 17, P6 : où sont les exemplaires libres qui couvrent les cases colorées (bulle, hors impression).

const go = (route: Parameters<typeof hrefFor>[0]) =>
  act(() => {
    window.location.hash = hrefFor(route);
  });

async function setup(withBinder: boolean) {
  const app = await renderApp({ online: false, catalog: true, hash: "#/decks" });
  const { actions } = app.runtime;
  const binder = await actions.createInventory({ name: "Classeur bleu", kind: "binder" });
  await actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
  if (withBinder) await actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 2, inventory: binder.key });
  const { key } = await actions.importDeck({
    deck: { name: "Brujah", proxyAllowed: true },
    lines: [
      { cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 4, proxyQuantity: 4 },
      { cardId: 2, languageCode: "EN", cardSetId: 9, quantity: 2, proxyQuantity: 0 },
    ],
  });
  await go({ name: "deckChecklist", key });
  await screen.findByTestId("deck-checklist");
  return app;
}

const group = (cardId = "1") => screen.getAllByTestId("checklist-card").find((row) => row.getAttribute("data-card-id") === cardId)?.querySelector<HTMLElement>('[data-testid="checklist-free"]') ?? null;
const bubble = () => screen.queryByTestId("checklist-free-where");

/** La page se remonte pendant que la lecture vivante se complète : on rejoue le geste sur l'élément courant jusqu'à ce qu'il tienne. */
const until = (gesture: () => void, check: () => void) =>
  waitFor(() => {
    gesture();
    check();
  });

describe("checklist : où sont les libres", () => {
  it("un seul rangement couvre la ligne", async () => {
    await setup(false);
    await waitFor(() => expect(group()).toHaveAccessibleName(/Non rangé : 1/));
    expect(bubble()).not.toBeInTheDocument();
    await until(() => act(() => group()?.focus()), () => expect(bubble()).toHaveTextContent(/^Non rangé : 1$/));
  });

  it("deux rangements : « Non rangé » d'abord, puis le classeur, un seul arrêt de tabulation", async () => {
    await setup(true);
    await waitFor(() => expect(group()).toHaveAccessibleName(/Non rangé : 1 · Classeur bleu : 2/));
    await until(() => act(() => group()?.focus()), () => expect(bubble()).toHaveTextContent("Non rangé : 1 · Classeur bleu : 2"));
    const colored = (group() as HTMLElement).querySelectorAll('.ck-box[data-state="in-collection"]');
    expect(colored).toHaveLength(3);
    colored.forEach((box) => expect(box).toHaveAttribute("tabindex", "-1"));
    act(() => group()?.blur());
    await waitFor(() => expect(bubble()).not.toBeInTheDocument());
  });

  it("s'ouvre au survol et au clic, et se ferme d'un toucher ailleurs", async () => {
    await setup(true);
    await waitFor(() => expect(group()).toHaveAccessibleName(/Classeur bleu : 2/));
    await until(() => group() && fireEvent.mouseEnter(group() as HTMLElement), () => expect(bubble()).toBeInTheDocument());
    fireEvent.mouseLeave(group() as HTMLElement);
    await waitFor(() => expect(bubble()).not.toBeInTheDocument());
    await until(() => group() && fireEvent.click(group() as HTMLElement), () => expect(bubble()).toBeInTheDocument());
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(bubble()).not.toBeInTheDocument());
  });

  it("aucune bulle ni groupe pour une ligne sans case colorée", async () => {
    await setup(true);
    await waitFor(() => expect(group()).not.toBeNull());
    expect(group("2")).toBeNull();
    expect(bubble()).not.toBeInTheDocument();
  });
});

describe("checklist : clavier sur le groupe des libres", () => {
  const boxes = () => Array.from((group() as HTMLElement).querySelectorAll<HTMLInputElement>("input.ck-box"));
  const checkedStates = () => boxes().map((box) => box.checked);

  async function ready() {
    await setup(true);
    await waitFor(() => expect(group()).toHaveAccessibleName(/Classeur bleu : 2/));
  }

  it.each(["Enter", " "])("la touche %j coche la prochaine case libre non cochée, puis décoche la dernière quand toutes le sont", async (key) => {
    await ready();
    // La page se remonte (et vide les cases) tant que la lecture vivante se complète : on attend qu'elle se tienne.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    // Le geste et la lecture partent ensuite dans le même tour.
    const target = group() as HTMLElement;
    fireEvent.keyDown(target, { key });
    expect(checkedStates()).toEqual([true, false, false]);
    fireEvent.keyDown(target, { key });
    fireEvent.keyDown(target, { key });
    expect(checkedStates()).toEqual([true, true, true]);
    fireEvent.keyDown(target, { key });
    expect(checkedStates()).toEqual([true, true, false]);
  });

  it("une autre touche ne coche rien, et Entrée sur une case ne déclenche pas le geste du groupe", async () => {
    await ready();
    fireEvent.keyDown(group() as HTMLElement, { key: "a" });
    expect(checkedStates()).toEqual([false, false, false]);
    fireEvent.keyDown(boxes()[0] as HTMLElement, { key: "Enter" });
    expect(checkedStates()).toEqual([false, false, false]);
  });

  it("Échap ferme la bulle ouverte au clic", async () => {
    await ready();
    await until(() => group() && fireEvent.click(group() as HTMLElement), () => expect(bubble()).toBeInTheDocument());
    fireEvent.keyDown(group() as HTMLElement, { key: "Escape" });
    await waitFor(() => expect(bubble()).not.toBeInTheDocument());
  });
});

describe("freeCoverByInventory", () => {
  const key = (value: string) => value as never;
  const source = (stock: Array<[string, number]>): ChecklistSource => ({
    inventories: [
      { key: key("b"), name: "Boîte", kind: "box" },
      { key: key("c2"), name: "Zèbre", kind: "binder" },
      { key: key("c1"), name: "Alpha", kind: "binder" },
      { key: key("u"), name: "Non rangé", kind: "unsorted" },
    ],
    decks: [{ key: key("d"), archivedAt: null, inventoryKey: key("u") }],
    deckCards: new Map([[key("d"), [{ cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 3, proxyQuantity: 3 }]]]),
    stock: stock.map(([inventoryKey, quantityOwned]) => ({ inventoryKey: key(inventoryKey), cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned })),
    unsortedKey: key("u"),
    cardSets: [],
  });

  it("ordre Non rangé, genre, nom ; un libre ne sert qu'une fois (plafond aux proxies)", () => {
    const input = source([["c2", 1], ["b", 1], ["u", 1], ["c1", 1]]);
    const where = freeCoverByInventory(input, key("d")).get(1);
    expect(where?.map((share) => [share.name, share.count])).toEqual([["Non rangé", 1], ["Alpha", 1], ["Zèbre", 1]]);
    expect(freeCover(input, key("d")).get(1)).toBe(3);
  });

  it("ne cite pas un rangement que le plafond laisse de côté, et garde les totaux", () => {
    const input = source([["u", 2], ["c1", 5]]);
    const where = freeCoverByInventory(input, key("d")).get(1);
    expect(where?.map((share) => [share.name, share.count])).toEqual([["Non rangé", 2], ["Alpha", 1]]);
    expect(freeCover(input, key("d")).get(1)).toBe(3);
  });
});
