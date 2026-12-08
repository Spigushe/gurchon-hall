import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFakeServer } from "../offline/fakeServer";
import { SEARCH_CATALOG } from "../offline/fixtures/searchCases";
import { renderApp, setOnline } from "./harness";

/**
 * Lot 14, D2 : le champ « Rangement » de l'ajout depuis Chercher. Masqué tant que
 * le compte n'a que « Non rangé » ; sinon « Non rangé » par défaut (omis de
 * l'opération), et la quantité de départ est celle de l'entrée du rangement choisi.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}
beforeEach(() => setViewportWidth(390));
afterEach(() => setViewportWidth(1024));

async function openAddSheet(withBinder: boolean) {
  const server = createFakeServer();
  server.state.catalog = SEARCH_CATALOG;
  server.state.stock.set("1|EN|9", { card_id: 1, language_code: "EN", card_set_id: 9, quantity_owned: 3, notes: null });
  server.state.decks.push({ id: 4, name: "Brujah Rush", discriminator: "0004", client_ref: null, proxy_allowed: true, archived_at: null });
  const app = await renderApp({ online: true, hash: "#/chercher?q=theo", catalog: true, server });
  await act(async () => {
    await app.runtime.refresh();
  });
  setOnline(false);
  const binder = withBinder
    ? await app.runtime.actions.createInventory({ name: "Échanges", kind: "binder", icon: "handshake", color: "blue" })
    : null;
  fireEvent.click(within(await screen.findByTestId("search-row")).getByRole("button"));
  fireEvent.click(within(await screen.findByTestId("search-detail-sheet")).getByTestId("search-detail-add"));
  const sheet = await screen.findByTestId("search-add-sheet");
  await waitFor(() => expect(within(sheet).getByTestId("search-add-effect")).toBeInTheDocument());
  return { app, sheet, binder };
}

const lastOp = async (app: Awaited<ReturnType<typeof openAddSheet>>["app"]) =>
  (await app.runtime.outbox.list()).at(-1)!.operation as unknown as { type: string; data: Record<string, unknown> };

describe("ajout depuis Chercher : rangement", () => {
  it("masque le champ tant que le compte n'a que « Non rangé »", async () => {
    const { sheet } = await openAddSheet(false);
    expect(within(sheet).queryByTestId("search-add-inventory")).not.toBeInTheDocument();
  });

  it("propose « Non rangé » par défaut, omis de l'opération", async () => {
    const { app, sheet } = await openAddSheet(true);
    const field = await within(sheet).findByTestId("search-add-inventory");
    expect(field).toHaveDisplayValue("Non rangé");
    expect(within(sheet).getByTestId("search-add-effect")).toHaveTextContent("Vous en aurez 4 en anglais (TEST)");
    fireEvent.click(within(sheet).getByTestId("search-add-submit"));
    await waitFor(() => expect(screen.queryByTestId("search-add-sheet")).not.toBeInTheDocument());
    const op = await lastOp(app);
    expect(op.type).toBe("stock.upsert");
    expect(op.data).toMatchObject({ card_id: 1, quantity_owned: 4 });
    expect(op.data).not.toHaveProperty("inventory");
  });

  it("écrit dans le rangement choisi, à partir de la quantité de son entrée", async () => {
    const { app, sheet, binder } = await openAddSheet(true);
    fireEvent.change(await within(sheet).findByTestId("search-add-inventory"), { target: { value: binder!.key } });
    await waitFor(() => expect(within(sheet).getByTestId("search-add-effect")).toHaveTextContent("Vous en aurez 1 en anglais (TEST) dans « Échanges »"));
    fireEvent.click(within(sheet).getByTestId("search-add-submit"));
    await waitFor(() => expect(screen.queryByTestId("search-add-sheet")).not.toBeInTheDocument());
    expect((await lastOp(app)).data).toMatchObject({
      card_id: 1,
      quantity_owned: 1,
      inventory: { client_ref: binder!.key.slice(4) },
    });
  });

  it("ne propose pas le rangement pour « Les deux » (l'acquisition entre dans celui du deck)", async () => {
    const { sheet } = await openAddSheet(true);
    await within(sheet).findByTestId("search-add-inventory");
    fireEvent.click(within(sheet).getByTestId("search-add-target-both"));
    expect(within(sheet).queryByTestId("search-add-inventory")).not.toBeInTheDocument();
  });
});
