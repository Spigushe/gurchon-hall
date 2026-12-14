import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import { collectionCorrection } from "../../../src/features/sync/collectionCorrection";
import { isCorrectable } from "../../../src/features/sync/correctable";
import { inventoryFields, inventoryOptions } from "../../../src/features/sync/inventoryCorrection";
import { inventoryCreate, stockTransfer, stockUpsert, systemClock } from "../../../src/offline/vtes/operations";
import type { VtesOperation } from "../../../src/offline/vtes";
import { renderApp } from "./harness";

/**
 * Lot 14, D2 : l'écran Synchronisation corrige une opération de collection dont le
 * rangement est supprimé (`not_found`) ou dont la création a été refusée
 * (`unresolved_client_ref`), et renomme une création de rangement refusée.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}
beforeEach(() => setViewportWidth(390));
afterEach(() => setViewportWidth(1024));

type App = Awaited<ReturnType<typeof renderApp>>;

/** Marque une opération de la file comme refusée, sans réseau : l'état que le moteur écrirait à un verdict. */
async function refuse(app: App, operationId: string, code: "not_found" | "conflict" | "unresolved_client_ref", message: string) {
  await app.runtime.outbox.settle([{ operationId, outcome: "rejected", error: { code, message }, refs: [] }]);
}

async function openSync(count: number) {
  await waitFor(() => expect(screen.getByTestId("sync-status")).toHaveAttribute("data-rejected", String(count)));
  act(() => {
    window.location.hash = hrefFor({ name: "sync" });
  });
  return screen.findByTestId("rejected-operations");
}

describe("corrections pures", () => {
  const clock = systemClock;
  it("une création de rangement est corrigeable : on la renomme, jamais en « Non rangé »", () => {
    const op = inventoryCreate(clock, "r1", { name: "non range", kind: "binder" }) as VtesOperation;
    expect(isCorrectable(op)).toBe(true);
    const fields = { quantity: 0, proxyQuantity: 0, proxyAllowed: false, status: "draft" as const };
    expect(collectionCorrection(op, { ...fields, name: "  " })).toEqual({ error: "Le nom du rangement est obligatoire." });
    expect(collectionCorrection(op, { ...fields, name: "NON RANGÉ" })).toEqual({
      error: "« Non rangé » est le rangement réservé : choisissez un autre nom.",
    });
    const result = collectionCorrection(op, { ...fields, name: " Classeur 2 " });
    expect(result && "transform" in result && result.transform(op)).toMatchObject({ data: { name: "Classeur 2", kind: "binder" } });
  });

  it("le rangement d'une opération se garde, se remet sur « Non rangé » (désignation retirée) ou change", () => {
    const op = stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1, inventory: "ref:abc" }) as VtesOperation;
    expect(inventoryFields(op, "keep", "keep")).toEqual({ inventory: undefined });
    expect(inventoryFields(op, "unsorted", "keep")).toEqual({ inventory: null });
    expect(inventoryFields(op, "id:5", "keep")).toEqual({ inventory: "id:5" });
  });

  it("un transfert désigne « Non rangé » par sa clé, jamais par omission", () => {
    const op = stockTransfer(clock, { source: "id:2", destination: "ref:abc", cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 }) as VtesOperation;
    expect(inventoryFields(op, "id:1", "keep")).toEqual({ inventory: "id:1", destination: undefined });
    const inventories = [
      { key: "id:0", kind: "unsorted", name: "Non rangé" },
      { key: "id:2", kind: "binder", name: "Échanges" },
    ] as never;
    expect(inventoryOptions(op, inventories).map((option) => [option.label, option.disabled])).toEqual([
      ["Garder celui de la saisie", false],
      ["Non rangé (en cours de lecture)", true],
      ["Échanges", false],
    ]);
    const upsert = stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9 }) as VtesOperation;
    expect(inventoryOptions(upsert, inventories).map((option) => option.value)).toEqual(["keep", "unsorted", "id:2"]);
  });
});

describe("écran Synchronisation : rangements", () => {
  it("corrige un refus not_found sur un rangement supprimé : retour sur « Non rangé », désignation retirée", async () => {
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    const binder = await app.runtime.actions.createInventory({ name: "Échanges", kind: "binder" });
    const entry = await app.runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: binder.key });
    await refuse(app, entry.operationId, "not_found", "rangement introuvable");
    await openSync(1);
    await waitFor(() => expect(screen.getByTestId("rejected-description")).toHaveTextContent("dans le rangement « Échanges »"));

    fireEvent.click(screen.getByTestId("correct-button"));
    const form = await screen.findByTestId("correction-form");
    const select = (await within(form).findByTestId("correction-inventory")) as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(["Garder celui de la saisie", "Non rangé", "Échanges"]);
    fireEvent.change(select, { target: { value: "unsorted" } });
    fireEvent.click(within(form).getByTestId("correction-submit"));

    await waitFor(async () => expect(await app.runtime.outbox.list("rejected")).toHaveLength(0));
    const corrected = (await app.runtime.outbox.list("pending")).at(-1)!;
    expect(corrected.operationId).not.toBe(entry.operationId);
    expect((corrected.operation as unknown as { data: Record<string, unknown> }).data).toMatchObject({ quantity_owned: 2 });
    expect((corrected.operation as unknown as { data: Record<string, unknown> }).data).not.toHaveProperty("inventory");
    expect(app.server.state.requests).toEqual([]);
  });

  it("une opération refusée en unresolved_client_ref se révise vers un rangement existant ; la création refusée se renomme", async () => {
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    const reserved = await app.runtime.actions.createInventory({ name: "Non rangé", kind: "binder" });
    const other = await app.runtime.actions.createInventory({ name: "Boîte", kind: "box" });
    const write = await app.runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1, inventory: reserved.key });
    const create = (await app.runtime.outbox.list()).find((entry) => entry.type === "inventory.create")!;
    await refuse(app, create.operationId, "conflict", "Nom réservé à « Non rangé ».");
    await refuse(app, write.operationId, "unresolved_client_ref", "Aucun rangement n'a été créé sous cette référence client.");
    await openSync(2);

    // Le libellé de la création refusée, et sa suite sous elle.
    const descriptions = screen.getAllByTestId("rejected-description").map((node) => node.textContent);
    expect(descriptions[0]).toBe("Création du rangement « Non rangé »");
    expect(screen.getByTestId("rejected-cascade")).toHaveTextContent("Suite du refus de : Création du rangement « Non rangé »");

    // La suite : vers un rangement qui existe.
    const items = screen.getAllByTestId("rejected-operation");
    fireEvent.click(within(items[1]).getByTestId("correct-button"));
    const form = await screen.findByTestId("correction-form");
    fireEvent.change(await within(form).findByTestId("correction-inventory"), { target: { value: other.key } });
    fireEvent.click(within(form).getByTestId("correction-submit"));
    await waitFor(async () => expect(await app.runtime.outbox.list("rejected")).toHaveLength(1));
    const pending = (await app.runtime.outbox.list("pending")).find((entry) => entry.type === "stock.upsert")!;
    expect((pending.operation as unknown as { data: Record<string, unknown> }).data).toMatchObject({
      inventory: { client_ref: other.key.slice(4) },
    });

    // La création : on la renomme, « Non rangé » est refusé avant la file.
    await waitFor(() => expect(screen.getAllByTestId("rejected-operation")).toHaveLength(1));
    fireEvent.click(within(screen.getByTestId("rejected-operation")).getByTestId("correct-button"));
    const rename = await screen.findByTestId("correction-form");
    const name = within(rename).getByLabelText("Nom du rangement");
    expect(name).toHaveValue("Non rangé");
    fireEvent.click(within(rename).getByTestId("correction-submit"));
    expect(await within(rename).findByRole("alert")).toHaveTextContent("réservé");
    fireEvent.change(name, { target: { value: "Classeur noir" } });
    fireEvent.click(within(rename).getByTestId("correction-submit"));
    await waitFor(async () => expect(await app.runtime.outbox.list("rejected")).toHaveLength(0));
    const created = (await app.runtime.outbox.list("pending")).find((entry) => entry.type === "inventory.create")!;
    expect((created.operation as unknown as { data: Record<string, unknown> }).data).toMatchObject({ name: "Classeur noir" });
  });

  it("un transfert refusé propose l'origine et la destination", async () => {
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    const a = await app.runtime.actions.createInventory({ name: "A", kind: "binder" });
    const b = await app.runtime.actions.createInventory({ name: "B", kind: "box" });
    const entry = await app.runtime.actions.transferStock({ source: a.key, destination: b.key, cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2 });
    await refuse(app, entry.operationId, "conflict", "au-delà du disponible");
    await openSync(1);
    fireEvent.click(screen.getByTestId("correct-button"));
    const form = await screen.findByTestId("correction-form");
    const destination = (await within(form).findByTestId("correction-destination")) as HTMLSelectElement;
    expect(Array.from(destination.options).find((option) => option.textContent?.startsWith("Non rangé"))?.disabled).toBe(true);
    fireEvent.change(destination, { target: { value: a.key } });
    fireEvent.change(within(form).getByTestId("correction-inventory"), { target: { value: b.key } });
    fireEvent.click(within(form).getByTestId("correction-submit"));
    await waitFor(async () => expect(await app.runtime.outbox.list("rejected")).toHaveLength(0));
    const pending = (await app.runtime.outbox.list("pending")).find((e) => e.type === "stock.transfer")!;
    expect((pending.operation as unknown as { data: Record<string, unknown> }).data).toMatchObject({
      source: { client_ref: b.key.slice(4) },
      destination: { client_ref: a.key.slice(4) },
    });
  });
});

describe("écran Synchronisation : valeurs de départ d'une correction", () => {
  it("un versement de produit refusé repart avec son nombre de produits", async () => {
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    const deposit = await app.runtime.actions.depositBundle(7, "FR", 3);
    await refuse(app, deposit.operationId, "conflict", "Produit inconnu.");
    await openSync(1);
    fireEvent.click(screen.getByTestId("correct-button"));
    const form = await screen.findByTestId("correction-form");
    expect(within(form).getByLabelText("Nombre de produits")).toHaveValue(3);
  });

  it("le renommage d'un deck refusé repart avec son nom et son autorisation de proxy", async () => {
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Brujah", proxyAllowed: false });
    const update = await app.runtime.actions.updateDeck(deck.key, { name: "Brujah v2", proxyAllowed: true });
    await refuse(app, update.operationId, "conflict", "Nom déjà pris.");
    await openSync(1);
    fireEvent.click(screen.getByTestId("correct-button"));
    const form = await screen.findByTestId("correction-form");
    expect(within(form).getByLabelText("Nom du deck")).toHaveValue("Brujah v2");
    expect(within(form).getByRole("switch", { name: /Proxies autorisés/ })).toBeChecked();
  });
});
