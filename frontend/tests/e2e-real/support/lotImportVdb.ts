import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  CARDS,
  cardInfo,
  expectCatalogDownloaded,
  expectPending,
  expectSynced,
  openDeckCardDetail,
  readOutbox,
  recordSyncRequests,
  stockEntry,
  syncStatus,
  type DeckRead,
} from "./app";
import type { Api } from "./backend";
import { FRONTEND_DIR } from "./env";
import type { Lot14Nav } from "./lot14";
import { openImportSheet, pasteIntoImport } from "./lot9";
import { waitForServiceWorkerControlAt } from "./play";
import { deckAction } from "./deckMenu";

/**
 * Scénarios de bout en bout du lot Import VDB (A4, `docs/lots/14c-import-vdb/plan.md`), écrits une
 * fois pour les deux largeurs et appelés par `tests/e2e-real/lot-import-vdb.spec.ts` (390 px) et
 * `tests/e2e-desktop-real/lot-import-vdb.spec.ts` (1440 px), contre le VRAI back :
 *
 * - `importServedByCollection` : import hors ligne d'une liste collée, des cartes libres dans
 *   « Non rangé » (même impression, autre extension, autre langue) et dans un classeur ;
 * - `takeFromStockDropsProxyPermission` : « Prendre dans la collection » sur un deck tout en proxy ;
 * - `refusedTakeKeepsTheProxyLine` : une prise refusée au rejeu laisse la ligne en proxy ;
 * - `refreshServedByCollection` : la mise à jour depuis VDB sert une carte ajoutée ;
 * - `convertWording` : P6, « Ajouter à ma collection » et sa phrase de garde.
 *
 * Quand `E2E_CAPTURE_DIR` est posé, les scénarios y enregistrent des captures d'écran (sans
 * incidence sur les assertions) ; sans lui, `capture` ne fait rien.
 */

interface Fixtures {
  page: Page;
  context: BrowserContext;
  api: Api;
}

interface InventoryRead {
  id: number;
  name: string;
  kind: string;
}

interface StockRow {
  card_id: number;
  language_code: string;
  card_set_id: number;
  quantity_owned: number;
  inventory_id: number;
}

interface CardRef {
  id: number;
  latest_card_set_id: number;
  card_set_ids: number[];
}

const CATALOG_SIZE_WITH_EXPORTS = 75;

async function capture(page: Page, nav: Lot14Nav, name: string): Promise<void> {
  const dir = process.env.E2E_CAPTURE_DIR;
  if (!dir) return;
  await page.screenshot({ path: path.join(dir, `${nav.desktop ? "1440" : "390"}-${name}.png`) });
}

async function putStock(
  api: Api,
  card: CardRef,
  language: string,
  quantity: number,
  options: { cardSetId?: number; inventoryId?: number } = {},
): Promise<void> {
  await api.post(
    "/stock",
    {
      card_id: card.id,
      language_code: language,
      card_set_id: options.cardSetId ?? card.latest_card_set_id,
      quantity_owned: quantity,
      ...(options.inventoryId === undefined ? {} : { inventory: { inventory_id: options.inventoryId } }),
    },
    201,
  );
}

const stockRows = (api: Api) => api.get<StockRow[]>("/stock");
const unsortedOf = async (api: Api) =>
  (await api.get<InventoryRead[]>("/inventaires")).find((inventory) => inventory.kind === "unsorted") as InventoryRead;

const quantityIn = (rows: StockRow[], card: number, language: string, setId: number, inventoryId: number) =>
  rows.find(
    (row) =>
      row.card_id === card &&
      row.language_code === language &&
      row.card_set_id === setId &&
      row.inventory_id === inventoryId,
  )?.quantity_owned;

const lineOf = (deck: DeckRead, card: number, language: string, setId: number) =>
  deck.cards.find((line) => line.card_id === card && line.language_code === language && line.card_set_id === setId);

const totalOf = (deck: DeckRead) => deck.cards.reduce((sum, line) => sum + line.quantity, 0);

async function deckNamed(api: Api, name: string): Promise<DeckRead> {
  const decks = await api.get<Array<{ id: number; name: string }>>("/decks?state=all&limit=200");
  const found = decks.filter((deck) => deck.name === name);
  expect(found, `deck « ${name} » au serveur`).toHaveLength(1);
  return api.get<DeckRead>(`/decks/${found[0].id}`);
}

/** Catalogue téléchargé, file vide, page contrôlée par le service worker (rechargement hors ligne possible). */
async function openReady(nav: Lot14Nav, { page }: Fixtures, catalogSize = 10): Promise<void> {
  await nav.open(page);
  await expectCatalogDownloaded(page, catalogSize);
  await expectSynced(page);
  await waitForServiceWorkerControlAt(page, nav.desktop);
  await expectCatalogDownloaded(page, catalogSize);
  await expectSynced(page);
}

/** Les compteurs d'une carte du formulaire de service, dans un rangement et pour une impression. */
const sourceOf = (scope: Locator, cardId: number, filter: { inventory?: string; cardSetId?: number; language?: string }) => {
  let sources = scope.locator(`[data-testid="stock-serve-source"][data-card-id="${cardId}"]`);
  if (filter.cardSetId !== undefined) sources = sources.and(scope.locator(`[data-card-set-id="${filter.cardSetId}"]`));
  if (filter.language) sources = sources.and(scope.locator(`[data-language="${filter.language}"]`));
  if (filter.inventory) sources = sources.filter({ hasText: filter.inventory });
  return sources;
};

/** Pour une capture lisible : le formulaire de service remonte en haut de la zone visible. */
async function showForm(form: Locator): Promise<void> {
  await form.scrollIntoViewIfNeeded();
}

// --- 1. L'import servi par la collection -----------------------------------------

export async function importServedByCollection(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  const operation = await cardInfo(api, CARDS.operation419);
  const aweOlder = awe.card_set_ids.find((id) => id !== awe.latest_card_set_id);
  expect(aweOlder, "Awe doit avoir au moins deux impressions dans l'échantillon").toBeDefined();
  const binder = await api.post<InventoryRead>(
    "/inventaires",
    { name: "Classeur Toreador", kind: "binder", icon: "books", color: "green" },
    201,
  );
  const unsorted = await unsortedOf(api);
  // Awe : 2 sous la même impression que la ligne d'import, 1 sous une autre extension (« Non rangé »).
  await putStock(api, awe, "EN", 2);
  await putStock(api, awe, "EN", 1, { cardSetId: aweOlder });
  // Aura Absorption : 2 en français seulement. 419 Operation : 2 dans un classeur, rien dans « Non rangé ».
  await putStock(api, aura, "FR", 2);
  await putStock(api, operation, "EN", 2, { inventoryId: binder.id });

  await openReady(nav, f);
  await context.setOffline(true);

  const sheet = await openImportSheet(page, nav.desktop);
  await pasteIntoImport(sheet, "3x Awe\n2x Aura Absorption\n2x 419 Operation");
  await expect(sheet.getByTestId("deck-import-recognized")).toBeVisible();
  await sheet.getByTestId("deck-import-continue").click();
  const preview = page.getByTestId("deck-import-preview");
  await expect(preview).toBeVisible();
  await preview.getByTestId("deck-import-name").fill("Servi par la collection");

  // Rien n'est pris par défaut : les compteurs sont à zéro et le texte le dit.
  const form = preview.getByTestId("stock-serve");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("stock-serve-card")).toHaveCount(3);
  await expect(form.getByTestId("stock-serve-source")).toHaveCount(4);
  for (const count of await form.getByTestId("stock-serve-count").all()) await expect(count).toHaveText("0");
  await expect(preview.getByTestId("deck-import-effect")).toContainText("7 cartes en proxy");
  await expect(preview.getByTestId("deck-import-effect")).toContainText("sans rien prendre à la collection");
  await expect(form.getByTestId("stock-serve-summary")).toContainText("Rien n'est choisi");
  // Le classeur est proposé avec son nom, à côté de « Non rangé ».
  await expect(sourceOf(form, operation.id, {})).toContainText("Classeur Toreador");

  // « Tout prendre dans Non rangé » : Awe (2 + 1), Aura FR (2) ; rien du classeur.
  await form.getByTestId("stock-serve-take-all").click();
  await expect(sourceOf(form, awe.id, { cardSetId: awe.latest_card_set_id }).getByTestId("stock-serve-count")).toHaveText("2");
  await expect(sourceOf(form, awe.id, { cardSetId: aweOlder }).getByTestId("stock-serve-count")).toHaveText("1");
  await expect(sourceOf(form, aura.id, { language: "FR" }).getByTestId("stock-serve-count")).toHaveText("2");
  await expect(sourceOf(form, operation.id, {}).getByTestId("stock-serve-count")).toHaveText("0");
  // On en reprend un à Aura (un proxy restera) et on prend un exemplaire du classeur (transfert).
  await sourceOf(form, aura.id, { language: "FR" }).getByTestId("stock-serve-minus").click();
  await expect(sourceOf(form, aura.id, { language: "FR" }).getByTestId("stock-serve-count")).toHaveText("1");
  await sourceOf(form, operation.id, { inventory: "Classeur Toreador" }).getByTestId("stock-serve-plus").click();
  await expect(sourceOf(form, operation.id, {}).getByTestId("stock-serve-count")).toHaveText("1");

  const summary = form.getByTestId("stock-serve-summary");
  await expect(summary).toContainText("5 exemplaires pris à la collection");
  await expect(summary).toContainText("1 exemplaire déplacé de Classeur Toreador vers Non rangé");
  await expect(summary).toContainText("2 exemplaires restent en proxy");
  await expect(preview.getByTestId("deck-import-effect")).toContainText("5 prises à la collection, 2 en proxy");
  await showForm(form);
  await capture(page, nav, "import-formulaire");

  await preview.getByTestId("deck-import-create").click();
  await expect(page.getByTestId("deck-page")).toBeVisible();

  // La file : le deck, les lignes en proxy, le transfert, puis les prises sur les mêmes clés.
  const upsert = "deck_card.upsert";
  const expectedTypes = ["deck.create", upsert, upsert, upsert, upsert, upsert, "stock.transfer", upsert, upsert, upsert, upsert];
  await expectPending(page, expectedTypes.length);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(expectedTypes);

  // Le rechargement hors ligne garde le deck et sa file, effectif exact par carte.
  await page.reload();
  await expect(syncStatus(page)).toHaveAttribute("data-state", "offline");
  await expectPending(page, expectedTypes.length);
  await nav.openDeck(page, "Servi par la collection");
  const countOf = (cardId: number) => page.locator(`[data-testid="deck-card"][data-card-id="${cardId}"]`);
  await expect(countOf(awe.id)).toHaveAttribute("data-quantity", "3");
  await expect(countOf(aura.id)).toHaveAttribute("data-quantity", "2");
  await expect(countOf(operation.id)).toHaveAttribute("data-quantity", "2");
  await expect(page.getByTestId("deck-tables-library-total")).toHaveText("7");

  // Le retour du réseau : un seul lot, dans l'ordre, rien de refusé.
  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  await expect(page.getByTestId("rejected-operations")).toHaveCount(0);
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((entry) => entry.type)).toEqual(expectedTypes);

  const deck = await deckNamed(api, "Servi par la collection");
  expect(deck.proxy_allowed).toBe(true); // il reste deux proxies
  expect(deck.cards).toHaveLength(5);
  expect(totalOf(deck)).toBe(7);
  expect(lineOf(deck, awe.id, "EN", awe.latest_card_set_id)).toMatchObject({ quantity: 2, proxy_quantity: 0 });
  expect(lineOf(deck, awe.id, "EN", aweOlder as number)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
  expect(lineOf(deck, aura.id, "FR", aura.latest_card_set_id)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
  expect(lineOf(deck, aura.id, "EN", aura.latest_card_set_id)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
  expect(lineOf(deck, operation.id, "EN", operation.latest_card_set_id)).toMatchObject({ quantity: 2, proxy_quantity: 1 });

  // La collection : le stock n'a pas changé de total ; une carte du classeur est passée dans « Non rangé ».
  const rows = await stockRows(api);
  expect(rows).toHaveLength(5);
  expect(quantityIn(rows, awe.id, "EN", awe.latest_card_set_id, unsorted.id)).toBe(2);
  expect(quantityIn(rows, awe.id, "EN", aweOlder as number, unsorted.id)).toBe(1);
  expect(quantityIn(rows, aura.id, "FR", aura.latest_card_set_id, unsorted.id)).toBe(2);
  expect(quantityIn(rows, operation.id, "EN", operation.latest_card_set_id, binder.id)).toBe(1);
  expect(quantityIn(rows, operation.id, "EN", operation.latest_card_set_id, unsorted.id)).toBe(1);

  // L'écran de la collection dit la même chose, rangements compris.
  await nav.goToStock(page);
  await expect(page.getByTestId("stock-entry")).toHaveCount(4);
  await expect(stockEntry(page, awe.id, "EN")).toHaveCount(2);
  await expect(stockEntry(page, aura.id, "FR")).toHaveAttribute("data-quantity", "2");
  await expect(stockEntry(page, operation.id, "EN")).toHaveAttribute("data-quantity", "2");
  await page.evaluate((target) => {
    window.location.hash = target;
  }, `/collection?rangement=${binder.id}`);
  await expect(page.getByTestId("stock-entry")).toHaveCount(1);
  await expect(stockEntry(page, operation.id, "EN")).toHaveAttribute("data-quantity", "1");
}

// --- 2. « Prendre dans la collection » -----------------------------------------------------

export async function takeFromStockDropsProxyPermission(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  const deck = await api.post<{ id: number }>("/decks", { name: "Tout en proxy", proxy_allowed: true }, 201);
  const addLine = (card: CardRef, quantity: number) =>
    api.post(
      `/decks/${deck.id}/cartes`,
      { card_id: card.id, language_code: "EN", card_set_id: card.latest_card_set_id, quantity, proxy_quantity: quantity },
      201,
    );
  await addLine(awe, 2);
  await addLine(aura, 1);
  const unsorted = await unsortedOf(api);
  await putStock(api, awe, "EN", 2);
  await putStock(api, aura, "FR", 1); // une autre langue : une autre ligne de deck

  await openReady(nav, f);
  await context.setOffline(true);
  await nav.openDeck(page, "Tout en proxy");
  await expect(page.getByTestId("deck-menu-collection")).toBeVisible();
  await (await deckAction(page, "deck-take-stock")).click();
  const sheet = page.getByTestId("deck-take-stock-sheet");
  await expect(sheet).toBeVisible();
  const form = sheet.getByTestId("stock-serve");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("stock-serve-card")).toHaveCount(2);
  // Rien n'est pris sans choix : « Appliquer » attend un compteur.
  await expect(sheet.getByTestId("deck-take-stock-apply")).toBeDisabled();
  await form.getByTestId("stock-serve-take-all").click();
  await expect(form.getByTestId("stock-serve-summary")).toContainText("3 exemplaires pris à la collection");
  await expect(form.getByTestId("stock-serve-summary")).toContainText("Plus aucun proxy à remplacer");
  await expect(form.getByTestId("stock-serve-summary")).not.toContainText("l'autorisation sera retirée");
  await showForm(form);
  await capture(page, nav, "prendre-au-stock");
  await sheet.getByTestId("deck-take-stock-apply").click();
  await expect(sheet).toHaveCount(0);

  // Écrit sur place : l'autorisation et les lignes de proxy disparaissent de l'écran, avant tout réseau.
  await expect(page.getByTestId("deck-menu-collection")).toHaveCount(0);
  const upsert = "deck_card.upsert";
  // P12 (revu le 2026-12-12) : plus de retrait envoyé par le client (le serveur s'en charge) ; la pose de l'autorisation précède la première ligne en proxy.
  const expectedTypes = ["deck.update", upsert, "deck_card.delete", upsert, upsert];
  await expectPending(page, expectedTypes.length);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(expectedTypes);
  expect(syncCalls).toHaveLength(0);

  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((entry) => entry.type)).toEqual(expectedTypes);

  const after = await api.get<DeckRead>(`/decks/${deck.id}`);
  // Le deck de trois cartes est illégal : le serveur ne le fait pas passer Complet, l'autorisation reste.
  expect(after.proxy_allowed).toBe(true);
  expect(after.cards).toHaveLength(2); // la ligne EN d'Aura, vidée, est retirée
  expect(lineOf(after, awe.id, "EN", awe.latest_card_set_id)).toMatchObject({ quantity: 2, proxy_quantity: 0 });
  expect(lineOf(after, aura.id, "FR", aura.latest_card_set_id)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
  expect(totalOf(after)).toBe(3);
  const rows = await stockRows(api);
  expect(rows).toHaveLength(2);
  expect(quantityIn(rows, awe.id, "EN", awe.latest_card_set_id, unsorted.id)).toBe(2);
  expect(quantityIn(rows, aura.id, "FR", aura.latest_card_set_id, unsorted.id)).toBe(1);
  await expect(page.getByTestId("deck-menu-collection")).toHaveCount(0);
  await expect(page.locator(`[data-testid="deck-card"][data-card-id="${awe.id}"]`)).toHaveAttribute("data-quantity", "2");
  await expect(page.locator(`[data-testid="deck-card"][data-card-id="${aura.id}"]`)).toHaveAttribute("data-quantity", "1");
}

// --- 3. Une prise refusée au rejeu -----------------------------------------------

export async function refusedTakeKeepsTheProxyLine(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const awe = await cardInfo(api, CARDS.awe);
  const deck = await api.post<{ id: number }>("/decks", { name: "Prise refusée", proxy_allowed: true }, 201);
  await api.post(
    `/decks/${deck.id}/cartes`,
    { card_id: awe.id, language_code: "EN", card_set_id: awe.latest_card_set_id, quantity: 2, proxy_quantity: 2 },
    201,
  );
  const unsorted = await unsortedOf(api);
  await putStock(api, awe, "EN", 2);

  await openReady(nav, f);
  await context.setOffline(true);
  await nav.openDeck(page, "Prise refusée");
  await (await deckAction(page, "deck-take-stock")).click();
  const sheet = page.getByTestId("deck-take-stock-sheet");
  await sheet.getByTestId("stock-serve-take-all").click();
  await sheet.getByTestId("deck-take-stock-apply").click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("deck-menu-collection")).toHaveCount(0); // le miroir croit les proxies remplacés
  await expectPending(page, 1);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(["deck_card.upsert"]);

  // Pendant ce temps, une autre saisie (l'API, comme un autre appareil) joue les deux exemplaires dans un autre deck.
  const other = await api.post<{ id: number }>("/decks", { name: "Concurrent" }, 201);
  await api.post(
    `/decks/${other.id}/cartes`,
    { card_id: awe.id, language_code: "EN", card_set_id: awe.latest_card_set_id, quantity: 2, proxy_quantity: 0 },
    201,
  );

  await context.setOffline(false);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "1");
  await expect(syncStatus(page)).toHaveAttribute("data-pending", "0");
  expect(syncCalls).toHaveLength(1);

  // Le deck garde son effectif : la ligne reste en proxy, l'autorisation aussi (le client n'envoie plus de retrait).
  const after = await api.get<DeckRead>(`/decks/${deck.id}`);
  expect(after.proxy_allowed).toBe(true);
  expect(after.cards).toHaveLength(1);
  expect(after.cards[0]).toMatchObject({ card_id: awe.id, quantity: 2, proxy_quantity: 2 });
  const concurrent = await api.get<DeckRead>(`/decks/${other.id}`);
  expect(concurrent.cards[0]).toMatchObject({ quantity: 2, proxy_quantity: 0 });
  const rows = await stockRows(api);
  expect(rows).toHaveLength(1);
  expect(quantityIn(rows, awe.id, "EN", awe.latest_card_set_id, unsorted.id)).toBe(2);

  // L'écran suit le serveur : une opération refusée, la ligne de deck à son effectif, de nouveau en proxy.
  await nav.goToSync(page);
  await expect(page.getByTestId("rejected-operation")).toHaveCount(1);
  await nav.openDeck(page, "Prise refusée");
  await expect(page.locator(`[data-testid="deck-card"][data-card-id="${awe.id}"]`)).toHaveAttribute("data-quantity", "2");
  await expect(page.getByTestId("deck-menu-collection")).toBeVisible();
}

// --- 4. La mise à jour depuis VDB servie par la collection -----------------------

const fixture = (name: string): string =>
  readFileSync(path.join(FRONTEND_DIR, "tests", "fixtures", "vdb", name), "utf-8").replace(/\r\n/g, "\n");

export async function refreshServedByCollection(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const deckName = "Brujah Trophy Hunter (29-08-2009) [by Guillermo Gutierrez]";
  await api.importVdbCatalog();
  const catalog = await api.get<Array<CardRef & { vekn_id: number }>>("/cartes?limit=200");
  const byVekn = (vekn: number) => {
    const found = catalog.find((card) => card.vekn_id === vekn);
    if (!found) throw new Error(`carte ${vekn} absente du catalogue du test`);
    return found;
  };
  const addedFree = byVekn(201613); // libre dans « Non rangé »
  const addedBinder = byVekn(101670); // libre seulement dans un classeur
  const binder = await api.post<InventoryRead>(
    "/inventaires",
    { name: "Classeur Brujah", kind: "binder", icon: "books", color: "red" },
    201,
  );
  const unsorted = await unsortedOf(api);
  await putStock(api, addedFree, "EN", 1);
  await putStock(api, addedBinder, "EN", 1, { inventoryId: binder.id });

  await openReady(nav, f, CATALOG_SIZE_WITH_EXPORTS);
  const sheet = await openImportSheet(page, nav.desktop);
  await pasteIntoImport(sheet, fixture("maj-url.txt").trim());
  await sheet.getByTestId("deck-import-continue").click();
  const preview = page.getByTestId("deck-import-preview");
  await expect(preview.getByTestId("deck-import-name")).toHaveValue(deckName);
  await preview.getByTestId("deck-import-create").click();
  await expect(page.getByTestId("deck-page")).toBeVisible();
  await expectSynced(page);
  const imported = await deckNamed(api, deckName);
  expect(totalOf(imported)).toBe(103);
  expect(imported.cards.every((line) => line.proxy_quantity === line.quantity)).toBe(true);

  await api.setVdbState("apres");
  await page.reload();
  await expectSynced(page);
  await nav.openDeck(page, deckName);
  await (await deckAction(page, "deck-vdb-refresh")).click();
  const refresh = page.getByTestId("deck-refresh-sheet");
  await expect(refresh.getByTestId("deck-refresh-changes")).toBeVisible();
  const change = (id: number) => refresh.locator(`[data-testid="deck-refresh-change"][data-card-id="${id}"]`);
  await expect(change(addedFree.id)).toHaveAttribute("data-kind", "added");
  await expect(change(addedBinder.id)).toHaveAttribute("data-kind", "added");

  // Les deux cartes qui entrent ont des exemplaires libres ; rien n'est pris tant qu'on ne choisit pas.
  const form = refresh.getByTestId("stock-serve");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("stock-serve-card")).toHaveCount(2);
  for (const count of await form.getByTestId("stock-serve-count").all()) await expect(count).toHaveText("0");
  await form.getByTestId("stock-serve-take-all").click();
  await expect(sourceOf(form, addedFree.id, {}).getByTestId("stock-serve-count")).toHaveText("1");
  await expect(sourceOf(form, addedBinder.id, {}).getByTestId("stock-serve-count")).toHaveText("0");
  await sourceOf(form, addedBinder.id, { inventory: "Classeur Brujah" }).getByTestId("stock-serve-plus").click();
  const summary = form.getByTestId("stock-serve-summary");
  await expect(summary).toContainText("2 exemplaires pris à la collection");
  await expect(summary).toContainText("1 exemplaire déplacé de Classeur Brujah vers Non rangé");
  await showForm(form);
  await capture(page, nav, "mise-a-jour-formulaire");

  await refresh.getByTestId("deck-refresh-apply").click();
  await expect(refresh).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  await expect(page.getByTestId("rejected-operations")).toHaveCount(0);

  const updated = await api.get<DeckRead>(`/decks/${imported.id}`);
  expect(updated.status).toBe("draft");
  expect(updated.proxy_allowed).toBe(true); // Blur et les autres lignes jouent toujours des proxies
  expect(totalOf(updated)).toBe(103); // l'effectif de la liste de VDB, prises comprises
  expect(lineOf(updated, addedFree.id, "EN", addedFree.latest_card_set_id)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
  expect(lineOf(updated, addedBinder.id, "EN", addedBinder.latest_card_set_id)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
  const rows = await stockRows(api);
  expect(rows).toHaveLength(2);
  expect(quantityIn(rows, addedFree.id, "EN", addedFree.latest_card_set_id, unsorted.id)).toBe(1);
  expect(quantityIn(rows, addedBinder.id, "EN", addedBinder.latest_card_set_id, unsorted.id)).toBe(1);
  expect(quantityIn(rows, addedBinder.id, "EN", addedBinder.latest_card_set_id, binder.id)).toBeUndefined();
}

// --- 5. P6 : « Remplacer des proxies » et sa phrase de garde -------------------

export async function convertWording(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  const deck = await api.post<{ id: number }>("/decks", { name: "Détail d'une carte", proxy_allowed: true }, 201);
  for (const [card, quantity] of [
    [awe, 2],
    [aura, 1],
  ] as const) {
    await api.post(
      `/decks/${deck.id}/cartes`,
      { card_id: card.id, language_code: "EN", card_set_id: card.latest_card_set_id, quantity, proxy_quantity: quantity },
      201,
    );
  }
  await putStock(api, awe, "EN", 1); // Awe a un exemplaire libre, Aura rien

  await openReady(nav, f);
  await nav.openDeck(page, "Détail d'une carte");
  const cardOf = (id: number) => page.locator(`[data-testid="deck-card"][data-card-id="${id}"]`);

  // Awe : un exemplaire libre, donc la phrase de garde, et son ajout passe avant la conversion.
  await openDeckCardDetail(page, awe.id);
  // D15 : la section est repliée derrière la pilule « Remplacer des proxies · N », avec « + Un proxy » sur sa rangée.
  await expect(page.getByTestId("deck-card-proxies-toggle")).toHaveText("Remplacer des proxies · 2");
  await expect(page.getByTestId("deck-card-proxies-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("deck-card-convert")).toHaveCount(0);
  await page.getByTestId("deck-card-proxies-toggle").click();
  await expect(page.getByTestId("deck-card-convert-submit")).toHaveText("Confirmer · 0");
  await expect(page.getByTestId("deck-card-convert-submit")).toBeDisabled();
  await expect(page.getByTestId("deck-card-convert-guard")).toHaveText(
    "Vous avez 1 exemplaire disponible dans la collection : prenez-le directement",
  );
  await page.getByRole("button", { name: /Ajouter un proxy à acquérir/ }).click();
  await expect(page.getByTestId("deck-card-convert-submit")).toHaveText("Confirmer · 1");
  await expect(page.getByTestId("deck-card-convert-help")).toHaveText(
    "1 proxy devient une carte possédée, ajoutée à votre collection",
  );
  await expect(page.getByTestId("deck-card-stock-option")).toHaveCount(1);
  const stockBox = await page.getByTestId("deck-card-stock-option").boundingBox();
  const convertBox = await page.getByTestId("deck-card-convert-submit").boundingBox();
  expect(stockBox && convertBox && stockBox.y < convertBox.y, "« Remplacer un proxy par un exemplaire de la collection » est au-dessus").toBe(true);
  await page.getByTestId("deck-card-convert-help").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await capture(page, nav, "detail-carte");
  await expect(page.getByText("Plus un proxy")).toHaveCount(0);

  // Aura : rien de libre, pas de phrase de garde, le bouton garde son libellé.
  await cardOf(awe.id).getByTestId("deck-card-open").click();
  await expect(page.getByTestId("deck-card-detail")).toHaveCount(0);
  await openDeckCardDetail(page, aura.id);
  await page.getByTestId("deck-card-proxies-toggle").click();
  await expect(page.getByTestId("deck-card-convert-submit")).toHaveText("Confirmer · 0");
  await expect(page.getByTestId("deck-card-convert-guard")).toHaveCount(0);
  await expect(page.getByTestId("deck-card-stock-option")).toHaveCount(0);
}
