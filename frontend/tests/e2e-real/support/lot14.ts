import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import {
  CARDS,
  addStock,
  cardInfo,
  expectCatalogDownloaded,
  expectPending,
  expectSynced,
  goToDecksList,
  goToRejectedOperations,
  readOutbox,
  recordSyncRequests,
  stockEntry,
  syncStatus,
  type DeckRead,
} from "./app";
import type { Api } from "./backend";
import { goToDecksDesktop, goToSyncDesktop } from "../../e2e-desktop-real/support/nav";
import { DESKTOP_NAV, MOBILE_NAV, type Lot12Nav } from "./lot12";

/**
 * Scénarios de bout en bout du Lot 14, étape E (`docs/lots/14-inventaires/plan.md`, « Tests
 * attendus »), écrits une fois pour les deux largeurs et appelés par
 * `tests/e2e-real/lot14-inventaires.spec.ts` (390 px) et
 * `tests/e2e-desktop-real/lot14-inventaires.spec.ts` (1440 px) :
 *
 * - `parcoursHorsLigne` : un classeur créé hors ligne avec son symbole, des cartes dedans, les
 *   symboles sur la ligne en vue « Tout », le filtre par rangement (et l'adresse), des transferts
 *   dont la feuille reste ouverte tant qu'il reste des exemplaires dans « Non rangé », un deck et
 *   son symbole, puis le rejeu complet contre le vrai back ;
 * - `fileCompleteRejouee` : création, écriture par `ref:`, transfert et suppression d'un
 *   rangement dans une même file, rejouée sans perte ;
 * - `suppressionDuClasseurPlein` : la double confirmation, le contenu qui retombe dans « Non
 *   rangé », et « Ranger des cartes ici » ;
 * - `operationAvantLeLot` : une opération sans rangement (celle d'un téléphone resté en file à la
 *   mise à jour) se rejoue sur « Non rangé » ;
 * - `correctionVersUnAutreRangement` : un rangement supprimé entre-temps, la correction de l'écran
 *   Synchronisation vers « Non rangé ».
 */

export interface Lot14Nav extends Lot12Nav {
  desktop: boolean;
  /** Ouvre la page du deck nommé (liste puis fiche au mobile, maître/détail puis deckbuilder au bureau). */
  openDeck(page: Page, name: string): Promise<void>;
  /** Va à l'écran Synchronisation. */
  goToSync(page: Page): Promise<void>;
}

export const MOBILE_LOT14: Lot14Nav = {
  ...MOBILE_NAV,
  desktop: false,
  async openDeck(page, name) {
    await goToDecksList(page);
    await page.getByTestId("deck-link").filter({ hasText: name }).click();
    await expect(page.getByTestId("deck-page")).toBeVisible();
  },
  goToSync: goToRejectedOperations,
};

export const DESKTOP_LOT14: Lot14Nav = {
  ...DESKTOP_NAV,
  desktop: true,
  async openDeck(page, name) {
    await goToDecksDesktop(page);
    await page.getByTestId("deck-select").filter({ hasText: name }).click();
    await page.getByTestId("decks-detail-open").click();
    await expect(page.getByTestId("deck-page")).toBeVisible();
  },
  goToSync: goToSyncDesktop,
};

// --- Lectures du serveur -----------------------------------------------------

export interface InventoryRead {
  id: number;
  name: string;
  kind: string;
  icon: string | null;
  color: string | null;
  entry_count: number;
  copy_count: number;
  deck_count: number;
}

export interface StockRow {
  card_id: number;
  language_code: string;
  card_set_id: number;
  quantity_owned: number;
  inventory_id: number;
  notes: string | null;
}

const inventoriesOf = (api: Api) => api.get<InventoryRead[]>("/inventaires");
const stockOf = (api: Api) => api.get<StockRow[]>("/stock");

async function unsortedId(api: Api): Promise<number> {
  const unsorted = (await inventoriesOf(api)).find((inventory) => inventory.kind === "unsorted");
  expect(unsorted, "« Non rangé » du compte de test").toBeDefined();
  return (unsorted as InventoryRead).id;
}

/** Quantité d'une entrée du serveur (`undefined` : l'entrée n'existe pas). */
const quantityIn = (rows: StockRow[], cardId: number, inventoryId: number): number | undefined =>
  rows.find((row) => row.card_id === cardId && row.inventory_id === inventoryId)?.quantity_owned;

// --- Gestes ------------------------------------------------------------------

export interface InventoryInput {
  name: string;
  kind: "binder" | "box" | "drawer" | "other";
  icon: string;
  color: string;
}

/** Ouvre la feuille « Rangements » depuis la barre de la Collection. */
export async function openInventories(page: Page): Promise<Locator> {
  await page.getByTestId("stock-inventories-open").click();
  const sheet = page.getByTestId("inventories-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeInventories(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inventories-sheet")).toHaveCount(0);
}

/** La ligne d'un rangement dans la feuille, par son nom. */
export const inventoryRow = (page: Page, name: string): Locator =>
  page.getByTestId("inventory-row").filter({ has: page.getByTestId("inventory-row-name").getByText(name, { exact: true }) });

/** Crée un rangement par la feuille (genre, pictogramme, couleur) et rend sa clé locale. */
export async function createInventoryByForm(page: Page, input: InventoryInput): Promise<string> {
  await page.getByTestId("inventory-new").click();
  const form = page.getByTestId("inventory-form");
  await form.getByTestId("inventory-name-input").fill(input.name);
  await form.getByTestId(`inventory-kind-${input.kind}`).locator("xpath=ancestor::label").click();
  await form.getByTestId(`inventory-icon-${input.icon}`).locator("xpath=ancestor::label").click();
  await form.getByTestId(`inventory-color-${input.color}`).locator("xpath=ancestor::label").click();
  await form.getByTestId("inventory-save").click();
  const row = inventoryRow(page, input.name);
  await expect(row).toBeVisible();
  const key = await row.getAttribute("data-inventory");
  expect(key).toBeTruthy();
  return key as string;
}

/** Ouvre la feuille d'une ligne de la Collection (carte en anglais). */
export async function openLine(page: Page, cardId: number): Promise<Locator> {
  await stockEntry(page, cardId, "EN")
    .getByRole("button", { name: /^Modifier / })
    .click();
  const sheet = page.getByTestId("stock-form-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * Le bloc d'un rangement dans la feuille d'une ligne. Celui de « Non rangé » se
 * trouve par `data-unsorted` : en vue « Tout », dès que la ligne est rangée
 * ailleurs, il porte le total et s'intitule « Exemplaires possédés » (recette
 * du 2026-12-08).
 */
export const lineBlock = (page: Page, inventoryName: string): Locator =>
  inventoryName === "Non rangé"
    ? page.locator('[data-testid="stock-line-inventory"][data-unsorted="true"]')
    : page
        .getByTestId("stock-line-inventory")
        .filter({ has: page.getByTestId("stock-line-inventory-name").getByText(inventoryName, { exact: true }) });

/** « Ranger… » depuis un bloc, vers une destination : une seule opération `stock.transfer`. */
export async function moveFrom(
  page: Page,
  source: string,
  destination: string,
  quantity = 1,
): Promise<void> {
  await lineBlock(page, source).getByTestId("stock-line-move").click();
  const form = page.getByTestId("stock-transfer-form");
  await expect(form).toBeVisible();
  await form.getByTestId("stock-transfer-destination").selectOption({ label: destination });
  if (quantity !== 1) await form.getByRole("spinbutton", { name: "Exemplaires à ranger" }).fill(String(quantity));
  await form.getByTestId("stock-transfer-submit").click();
  await expect(page.getByTestId("stock-transfer-sheet")).toHaveCount(0);
}

/** Les symboles de la ligne (un par rangement et par deck, jamais « Non rangé »). */
export const zoneSymbols = (line: Locator): Locator => line.getByTestId("stock-entry-zone-symbol");

/**
 * Ouvre le détail des symboles : un appui au téléphone, le survol au bureau. Le détail reste
 * dans le DOM, replié par la CSS : on vérifie qu'il est devenu visible.
 */
export async function revealZones(line: Locator, desktop: boolean): Promise<Locator> {
  const toggle = line.getByTestId("stock-entry-zones-toggle");
  if (desktop) await toggle.hover();
  else await toggle.click();
  const detail = line.getByTestId("stock-entry-zones-detail");
  await expect(detail).toBeVisible();
  return detail;
}

/** Filtre la Collection sur un rangement par la feuille de filtres. */
export async function filterByInventory(page: Page, name: string): Promise<void> {
  await page.getByTestId("stock-filters-open").click();
  await expect(page.getByTestId("stock-filters-sheet")).toBeVisible();
  await page.getByTestId("stock-inventory-filter").selectOption({ label: name });
  await page.getByTestId("stock-filters-done").click();
  await expect(page.getByTestId("stock-filters-sheet")).toHaveCount(0);
}

/** Types des opérations de la file, dans l'ordre de saisie. */
const outboxTypes = async (page: Page): Promise<string[]> => (await readOutbox(page)).map((row) => row.type);

/** Ouvre la Collection à une adresse (rechargement compris) : le filtre par rangement se relit depuis le lien. */
async function reopenStockAt(page: Page, hash: string): Promise<void> {
  await page.evaluate((target) => {
    window.location.hash = target;
  }, hash);
  await page.reload();
  await expect(page.getByTestId("stock-page")).toBeVisible();
}

// --- Scénarios ---------------------------------------------------------------

export async function parcoursHorsLigne(
  { page, context, api }: { page: Page; context: BrowserContext; api: Api },
  nav: Lot14Nav,
): Promise<void> {
  const syncCalls = recordSyncRequests(page);
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  // Un deck qui joue Awe en proxy seulement : aucun exemplaire possédé n'est encore alloué.
  const deck = await api.post<{ id: number }>("/decks", { name: "Banu Princes", proxy_allowed: true }, 201);
  await api.post(
    `/decks/${deck.id}/cartes`,
    { card_id: awe.id, language_code: "EN", card_set_id: awe.latest_card_set_id, quantity: 1, proxy_quantity: 1 },
    201,
  );

  await nav.open(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);
  await context.setOffline(true);

  // 1. Un classeur hors ligne, avec son symbole.
  await nav.goToStock(page);
  await openInventories(page);
  const key = await createInventoryByForm(page, { name: "Échanges", kind: "binder", icon: "heart", color: "red" });
  expect(key).toMatch(/^ref:/);
  await expect(inventoryRow(page, "Échanges").getByTestId("inventory-row-pending")).toBeVisible();
  await closeInventories(page);

  // 2. Des cartes dedans (Awe), et une autre sans rangement (Aura).
  await nav.openStockSheet(page);
  await addStock(page, { search: "awe", card: CARDS.awe, quantity: 3, language: "EN", inventory: "Échanges" });
  await page.keyboard.press("Escape");
  await nav.openStockSheet(page);
  await addStock(page, { search: "aura", card: CARDS.aura, quantity: 3, language: "EN" });
  await page.keyboard.press("Escape");
  await expectPending(page, 3);

  // 3. Vue « Tout » : Awe porte le symbole du classeur, Aura (« Non rangé ») aucun.
  const aweLine = stockEntry(page, awe.id, "EN");
  const auraLine = stockEntry(page, aura.id, "EN");
  await expect(aweLine).toHaveAttribute("data-quantity", "3");
  await expect(auraLine).toHaveAttribute("data-quantity", "3");
  await expect(zoneSymbols(aweLine)).toHaveCount(1);
  await expect(zoneSymbols(aweLine)).toHaveAttribute("data-zone", `inventory:${key}`);
  await expect(zoneSymbols(auraLine)).toHaveCount(0);
  const detail = await revealZones(aweLine, nav.desktop);
  await expect(detail).toContainText("Échanges");

  // 4. Filtre par rangement : par la feuille, puis par l'adresse.
  await filterByInventory(page, "Échanges");
  expect(decodeURIComponent(page.url())).toContain(`rangement=${key}`);
  await expect(page.getByTestId("stock-entry")).toHaveCount(1);
  await expect(aweLine).toHaveAttribute("data-quantity", "3");
  await expect(page.getByTestId("stock-filter-chip")).toContainText("Échanges");
  await page.getByTestId("stock-filter-chip-remove").click();
  await expect(page.getByTestId("stock-entry")).toHaveCount(2);
  await page.evaluate((target) => {
    window.location.hash = target;
  }, `/collection?rangement=${key}`);
  await expect(page.getByTestId("stock-entry")).toHaveCount(1);
  await page.getByTestId("stock-filter-chip-remove").click();
  await expect(page.getByTestId("stock-entry")).toHaveCount(2);

  // 5. Déplacer une carte d'un rangement à l'autre depuis la feuille d'une ligne : il reste un
  // exemplaire dans « Non rangé », donc la feuille reste ouverte, sur la ligne à jour.
  const aweSheet = await openLine(page, awe.id);
  await expect(lineBlock(page, "Échanges")).toBeVisible();
  await moveFrom(page, "Échanges", "Non rangé");
  await expect(aweSheet).toBeVisible();
  await expect(lineBlock(page, "Non rangé").getByTestId("stock-line-inventory-free")).toContainText("1");
  await expect(lineBlock(page, "Échanges").getByTestId("stock-line-inventory-free")).toContainText("2");
  await page.keyboard.press("Escape");
  await expect(aweSheet).toHaveCount(0);

  // 6. Aura : trois exemplaires dans « Non rangé », rangés un à un dans le classeur. La feuille
  // reste ouverte tant qu'il en reste dans « Non rangé » et se ferme avec le dernier.
  const auraSheet = await openLine(page, aura.id);
  await moveFrom(page, "Non rangé", "Échanges");
  await expect(auraSheet).toBeVisible();
  await moveFrom(page, "Non rangé", "Échanges");
  await expect(auraSheet).toBeVisible();
  await expect(lineBlock(page, "Non rangé").getByTestId("stock-line-inventory-free")).toContainText("1");
  await moveFrom(page, "Non rangé", "Échanges");
  await expect(auraSheet).toHaveCount(0);
  await expect(zoneSymbols(auraLine)).toHaveCount(1);

  // 7. Le deck joue l'exemplaire d'Awe resté dans « Non rangé » : son symbole apparaît sur la ligne.
  await nav.openDeck(page, "Banu Princes");
  await page.getByRole("button", { name: /Ajouter un exemplaire de Awe/ }).click();
  await nav.goToStock(page);
  await expect(zoneSymbols(aweLine)).toHaveCount(2);
  const aweDetail = await revealZones(aweLine, nav.desktop);
  await expect(aweDetail).toContainText("Banu Princes");
  await expect(aweDetail).toContainText("Échanges");

  // 8. La file est complète : création, deux écritures, quatre transferts, la ligne de deck
  // en deux temps (P11 du lot Import VDB : l'exemplaire pris entre en proxy, puis la prise).
  expect(await outboxTypes(page)).toEqual([
    "inventory.create",
    "stock.upsert",
    "stock.upsert",
    "stock.transfer",
    "stock.transfer",
    "stock.transfer",
    "stock.transfer",
    "deck.update",
    "deck_card.upsert",
    "deck_card.upsert",
  ]);
  expect(syncCalls).toHaveLength(0);
  expect(await inventoriesOf(api)).toHaveLength(1); // rien n'a atteint le serveur

  // 9. Retour du réseau : tout se rejoue en un lot, sans refus.
  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((operation) => operation.type)).toEqual([
    "inventory.create",
    "stock.upsert",
    "stock.upsert",
    "stock.transfer",
    "stock.transfer",
    "stock.transfer",
    "stock.transfer",
    "deck.update",
    "deck_card.upsert",
    "deck_card.upsert",
  ]);
  expect(await readOutbox(page)).toEqual([]);

  const inventories = await inventoriesOf(api);
  expect(inventories.map((inventory) => inventory.name)).toEqual(["Non rangé", "Échanges"]);
  const binder = inventories[1];
  expect(binder).toMatchObject({ kind: "binder", icon: "heart", color: "red" });
  const unsorted = await unsortedId(api);
  const rows = await stockOf(api);
  expect(rows).toHaveLength(3);
  expect(quantityIn(rows, awe.id, binder.id)).toBe(2);
  expect(quantityIn(rows, awe.id, unsorted)).toBe(1);
  expect(quantityIn(rows, aura.id, binder.id)).toBe(3);
  expect(quantityIn(rows, aura.id, unsorted)).toBeUndefined(); // la source vidée est supprimée
  const played = await api.get<DeckRead>(`/decks/${deck.id}`);
  expect(played.cards[0]).toMatchObject({ card_id: awe.id, quantity: 2, proxy_quantity: 1 });

  // 10. Le symbole s'est conservé après le verdict (la clé `ref:` devient l'identifiant), et
  // l'adresse par identifiant filtre la Collection après rechargement.
  await expect(zoneSymbols(aweLine)).toHaveCount(2);
  await reopenStockAt(page, `/collection?rangement=${binder.id}`);
  await expect(page.getByTestId("stock-entry")).toHaveCount(2);
  await expect(aweLine).toHaveAttribute("data-quantity", "2");
  await expect(auraLine).toHaveAttribute("data-quantity", "3");
  await expect(page.getByTestId("stock-filter-chip")).toContainText("Échanges");
}

export async function fileCompleteRejouee(
  { page, context, api }: { page: Page; context: BrowserContext; api: Api },
  nav: Lot14Nav,
): Promise<void> {
  const syncCalls = recordSyncRequests(page);
  const awe = await cardInfo(api, CARDS.awe);
  await nav.open(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);
  await context.setOffline(true);

  await nav.goToStock(page);
  await openInventories(page);
  const key = await createInventoryByForm(page, { name: "Temporaire", kind: "box", icon: "vault", color: "blue" });
  await closeInventories(page);
  await nav.openStockSheet(page);
  await addStock(page, { search: "awe", card: CARDS.awe, quantity: 2, language: "EN", inventory: "Temporaire" });
  await page.keyboard.press("Escape");
  const line = stockEntry(page, awe.id, "EN");
  await expect(zoneSymbols(line)).toHaveCount(1);

  // Un exemplaire revient dans « Non rangé » ; la feuille reste ouverte, on la ferme.
  await openLine(page, awe.id);
  await moveFrom(page, "Temporaire", "Non rangé");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("stock-form-sheet")).toHaveCount(0);

  // Suppression du rangement : une seule opération, qui verse ce qui reste dans « Non rangé ».
  await openInventories(page);
  await inventoryRow(page, "Temporaire").getByTestId("inventory-delete").click();
  await expect(page.getByTestId("inventory-delete-warning")).toContainText("1 exemplaire sur 1 ligne");
  await page.getByTestId("inventory-delete-continue").click();
  await page.getByTestId("inventory-delete-confirm").click();
  await expect(page.getByTestId("inventory-delete-confirmation")).toHaveCount(0);
  await expect(page.getByTestId("inventory-row")).toHaveCount(1);
  await closeInventories(page);
  await expect(line).toHaveAttribute("data-quantity", "2");
  await expect(zoneSymbols(line)).toHaveCount(0);
  expect(key).toMatch(/^ref:/);

  expect(await outboxTypes(page)).toEqual(["inventory.create", "stock.upsert", "stock.transfer", "inventory.delete"]);
  expect(await inventoriesOf(api)).toHaveLength(1);

  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((operation) => operation.type)).toEqual([
    "inventory.create",
    "stock.upsert",
    "stock.transfer",
    "inventory.delete",
  ]);
  const inventories = await inventoriesOf(api);
  expect(inventories.map((inventory) => inventory.kind)).toEqual(["unsorted"]);
  const rows = await stockOf(api);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ card_id: awe.id, quantity_owned: 2, inventory_id: inventories[0].id });
  expect(inventories[0]).toMatchObject({ entry_count: 1, copy_count: 2 });
  await expect(line).toHaveAttribute("data-quantity", "2");
}

export async function suppressionDuClasseurPlein(
  { page, api }: { page: Page; api: Api },
  nav: Lot14Nav,
): Promise<void> {
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  const unsorted = await unsortedId(api);
  const full = await api.post<InventoryRead>("/inventaires", { name: "Doubles", kind: "binder", icon: "books", color: "green" }, 201);
  const empty = await api.post<InventoryRead>("/inventaires", { name: "Vide", kind: "drawer" }, 201);
  const put = (card: typeof awe, quantity: number, inventoryId: number) =>
    api.post(
      "/stock",
      {
        card_id: card.id,
        language_code: "EN",
        card_set_id: card.latest_card_set_id,
        quantity_owned: quantity,
        inventory: { inventory_id: inventoryId },
      },
      201,
    );
  await put(awe, 2, full.id);
  await put(aura, 1, full.id);
  await put(awe, 1, unsorted);
  await put(aura, 2, unsorted);

  await nav.open(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);
  await nav.goToStock(page);
  const aweLine = stockEntry(page, awe.id, "EN");
  const auraLine = stockEntry(page, aura.id, "EN");
  await expect(aweLine).toHaveAttribute("data-quantity", "3");
  await expect(zoneSymbols(aweLine)).toHaveCount(1);

  // Un rangement vide filtré : « Ranger des cartes ici » lève le filtre et pose le bandeau.
  await filterByInventory(page, "Vide");
  await expect(page.getByTestId("stock-empty-inventory")).toBeVisible();
  await page.getByTestId("stock-empty-move").click();
  await expect(page.getByTestId("stock-move-hint")).toContainText("Vide");
  await expect(page.getByTestId("stock-entry")).toHaveCount(2);
  await openLine(page, aura.id);
  await lineBlock(page, "Non rangé").getByTestId("stock-line-move").click();
  await expect(page.getByTestId("stock-transfer-destination")).toHaveValue(`id:${empty.id}`);
  await page.getByTestId("stock-transfer-submit").click();
  await expect(page.getByTestId("stock-transfer-sheet")).toHaveCount(0);
  await page.keyboard.press("Escape"); // il reste un exemplaire dans « Non rangé » : la feuille reste ouverte
  await expect(page.getByTestId("stock-form-sheet")).toHaveCount(0);
  await expect(page.getByTestId("stock-move-hint")).toHaveCount(0);
  await expectSynced(page);

  // Supprimer le classeur plein : deux confirmations, rien ne part avant la seconde.
  await openInventories(page);
  await inventoryRow(page, "Doubles").getByTestId("inventory-delete").click();
  await expect(page.getByTestId("inventory-delete-warning")).toContainText(
    "3 exemplaires sur 2 lignes iront dans Non rangé",
  );
  await page.getByTestId("inventory-delete-continue").click();
  await expect(page.getByTestId("inventory-delete-confirm")).toHaveText("Supprimer le classeur Doubles");
  expect(await inventoriesOf(api)).toHaveLength(3); // Non rangé, Doubles, Vide : encore là
  await page.getByTestId("inventory-delete-confirm").click();
  await expect(page.getByTestId("inventory-row")).toHaveCount(2);
  await expect(inventoryRow(page, "Doubles")).toHaveCount(0);
  await closeInventories(page);

  // Les cartes sont dans « Non rangé » : Awe 1 + 2, Aura 1 + 1 ; le seul symbole restant est « Vide ».
  await expect(aweLine).toHaveAttribute("data-quantity", "3");
  await expect(zoneSymbols(aweLine)).toHaveCount(0);
  await expect(auraLine).toHaveAttribute("data-quantity", "3");
  await expect(zoneSymbols(auraLine)).toHaveCount(1);
  await expectSynced(page);

  const inventories = await inventoriesOf(api);
  expect(inventories.map((inventory) => inventory.name)).toEqual(["Non rangé", "Vide"]);
  const rows = await stockOf(api);
  expect(quantityIn(rows, awe.id, unsorted)).toBe(3);
  expect(quantityIn(rows, aura.id, unsorted)).toBe(2);
  expect(quantityIn(rows, aura.id, empty.id)).toBe(1);
  expect(rows).toHaveLength(3);
}

export async function operationAvantLeLot(
  { page, context, api }: { page: Page; context: BrowserContext; api: Api },
  nav: Lot14Nav,
): Promise<void> {
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  const syncCalls = recordSyncRequests(page);
  await nav.open(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);
  await context.setOffline(true);

  // Une écriture dans « Non rangé » garde la forme d'avant le lot : aucune désignation de rangement.
  await nav.goToStock(page);
  await nav.openStockSheet(page);
  await addStock(page, { search: "awe", card: CARDS.awe, quantity: 2, language: "EN" });
  await page.keyboard.press("Escape");
  await expectPending(page, 1);
  await context.setOffline(false);
  await expectSynced(page);
  const sent = syncCalls[0].operations[0] as unknown as { type: string; data: Record<string, unknown> };
  expect(sent.type).toBe("stock.upsert");
  expect(sent.data).not.toHaveProperty("inventory");

  const unsorted = await unsortedId(api);
  expect(quantityIn(await stockOf(api), awe.id, unsorted)).toBe(2);

  // Les trois types de collection d'avant le lot, tels qu'un téléphone resté en file les enverrait.
  const bundles = await api.get<Array<{ id: number; name: string }>>("/bundles");
  const bundle = bundles.find((candidate) => candidate.name.includes("Kiasyd"));
  expect(bundle).toBeDefined();
  const now = new Date().toISOString();
  const operation = (type: string, fields: Record<string, unknown>) => ({
    type,
    operation_id: crypto.randomUUID(),
    recorded_at: now,
    ...fields,
  });
  const reply = await api.post<{ results: Array<{ outcome: string; resource: { inventory_id: number } }> }>("/sync", {
    operations: [
      operation("stock.upsert", {
        data: { card_id: aura.id, language_code: "EN", card_set_id: aura.latest_card_set_id, quantity_owned: 1 },
      }),
      operation("bundle.deposit", { bundle_id: (bundle as { id: number }).id, data: { language_code: "EN", count: 1 } }),
      operation("stock.delete", { card_id: awe.id, language_code: "EN", card_set_id: awe.latest_card_set_id }),
    ],
  });
  expect(reply.results.map((result) => result.outcome)).toEqual(["applied", "applied", "applied"]);
  for (const result of reply.results) expect(result.resource.inventory_id).toBe(unsorted);
  const rows = await stockOf(api);
  expect(quantityIn(rows, aura.id, unsorted)).toBe(5); // 1 posé, plus les 4 du produit
  expect(quantityIn(rows, awe.id, unsorted)).toBeUndefined();
  expect(new Set(rows.map((row) => row.inventory_id))).toEqual(new Set([unsorted]));
}

export async function correctionVersUnAutreRangement(
  { page, context, api }: { page: Page; context: BrowserContext; api: Api },
  nav: Lot14Nav,
): Promise<void> {
  const awe = await cardInfo(api, CARDS.awe);
  const ephemeral = await api.post<InventoryRead>(
    "/inventaires",
    { name: "Éphémère", kind: "binder", icon: "tag", color: "orange" },
    201,
  );
  await nav.open(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);
  await nav.goToStock(page);
  await context.setOffline(true);

  // Hors ligne, on range Awe dans « Éphémère » ; pendant ce temps, un autre appareil le supprime.
  await nav.openStockSheet(page);
  await addStock(page, { search: "awe", card: CARDS.awe, quantity: 2, language: "EN", inventory: "Éphémère" });
  await page.keyboard.press("Escape");
  await expectPending(page, 1);
  await api.delete(`/inventaires/${ephemeral.id}`);

  await context.setOffline(false);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "1");
  await nav.goToSync(page);
  const refused = page.getByTestId("rejected-operation");
  await expect(refused).toHaveCount(1);
  await expect(refused).toHaveAttribute("data-operation-type", "stock.upsert");
  await expect(refused).toHaveAttribute("data-rejection-code", "not_found");
  if (nav.desktop) await refused.click();
  else await page.getByTestId("correct-button").click();
  const form = page.getByTestId("correction-form");
  await expect(form).toBeVisible();

  // Le sélecteur propose les rangements qui existent encore : on remplace par « Non rangé ».
  const select = form.getByTestId("correction-inventory");
  await expect(select).toBeVisible();
  await select.selectOption({ label: "Non rangé" });
  await form.getByTestId("correction-submit").click();

  await expect(page.getByTestId("rejected-operation")).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  const unsorted = await unsortedId(api);
  const rows = await stockOf(api);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ card_id: awe.id, quantity_owned: 2, inventory_id: unsorted });
  expect((await inventoriesOf(api)).map((inventory) => inventory.kind)).toEqual(["unsorted"]);
  await nav.goToStock(page);
  await expect(stockEntry(page, awe.id, "EN")).toHaveAttribute("data-quantity", "2");
}
