import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../e2e-real/support/backend";
import { FRONTEND_DIR } from "../e2e-real/support/env";
import { CARDS, addStock, expectCatalogDownloaded, expectSynced, stockEntry, syncStatus } from "../e2e-real/support/app";
import {
  DESKTOP_LOT14,
  MOBILE_LOT14,
  closeInventories,
  createInventoryByForm,
  filterByInventory,
  inventoryRow,
  lineBlock,
  openInventories,
  openLine,
  revealZones,
  type InventoryRead,
} from "../e2e-real/support/lot14";

/**
 * Captures de l'étape E du Lot 14 (`docs/lots/14-inventaires/plan.md`) à 390 et 1440 px, contre
 * un vrai back : Collection en vue « Tout » avec symboles, détail d'un symbole, feuille d'une
 * ligne, transfert, feuille « Rangements » (grilles de 32 pictogrammes et de 10 couleurs), double
 * confirmation, état vide d'un rangement filtré, bandeau « Déplacer des cartes ici », écran
 * Synchronisation avec le sélecteur de rangement.
 *
 * Outil de capture : aucune assertion sur les images. Sortie : `docs/qa-baselines/lot14-e/<largeur>/`,
 * plus `mesures.json` (cases des grilles).
 *
 *     npm run build:e2e
 *     npx playwright test --config tests/visual-baseline/playwright.config.ts lot14-e
 */

const ROOT = path.join(FRONTEND_DIR, "..", "docs", "qa-baselines", "lot14-e");

interface CatalogCard {
  id: number;
  name: string;
  latest_card_set_id: number | null;
}

for (const width of [
  { label: "mobile-390x844", viewport: { width: 390, height: 844 }, nav: MOBILE_LOT14 },
  { label: "desktop-1440x900", viewport: { width: 1440, height: 900 }, nav: DESKTOP_LOT14 },
]) {
  test.describe(width.label, () => {
    test.use({ viewport: width.viewport });
    test.setTimeout(300_000);

    test(`captures E à ${width.label}`, async ({ page, api }) => {
      const { nav } = width;
      await api.get("/moi");
      const out = path.join(ROOT, width.label);
      mkdirSync(out, { recursive: true });
      const shot = (name: string, fullPage = false) =>
        page.screenshot({ path: path.join(out, `${name}.png`), fullPage });

      const catalog = (await api.get<CatalogCard[]>("/cartes?limit=50")).filter((card) => card.latest_card_set_id !== null);
      const awe = catalog.find((card) => card.name === CARDS.awe) as CatalogCard;
      const aura = catalog.find((card) => card.name === CARDS.aura) as CatalogCard;
      const unsorted = (await api.get<InventoryRead[]>("/inventaires")).find((inventory) => inventory.kind === "unsorted") as InventoryRead;
      const binder = await api.post<InventoryRead>("/inventaires", { name: "Échanges", kind: "binder", icon: "notebook", color: "violet" }, 201);
      const box = await api.post<InventoryRead>("/inventaires", { name: "Doubles", kind: "box", icon: "package", color: "orange" }, 201);
      const drawer = await api.post<InventoryRead>("/inventaires", { name: "Tiroir des Anciens", kind: "drawer", icon: "dresser", color: "blue" }, 201);
      await api.post<InventoryRead>("/inventaires", { name: "Vide", kind: "other", icon: "star", color: "pink" }, 201);
      const put = (card: CatalogCard, quantity: number, inventoryId: number, notes?: string) =>
        api.post(
          "/stock",
          {
            card_id: card.id,
            language_code: "EN",
            card_set_id: card.latest_card_set_id,
            quantity_owned: quantity,
            inventory: { inventory_id: inventoryId },
            ...(notes ? { notes } : {}),
          },
          201,
        );
      await put(awe, 2, binder.id, "Pour l'échange du vendredi");
      await put(awe, 1, box.id);
      await put(awe, 3, unsorted.id);
      await put(aura, 3, binder.id);
      await put(aura, 1, drawer.id);
      for (const card of catalog.filter((candidate) => candidate !== awe && candidate !== aura).slice(0, 4)) {
        await put(card, 2, unsorted.id);
      }
      const deck = await api.post<{ id: number }>("/decks", { name: "Banu Princes", proxy_allowed: true }, 201);
      await api.post(
        `/decks/${deck.id}/cartes`,
        { card_id: awe.id, language_code: "EN", card_set_id: awe.latest_card_set_id, quantity: 2 },
        201,
      );

      await nav.open(page);
      await expectCatalogDownloaded(page);
      await expectSynced(page);
      await nav.goToStock(page);
      await expect(stockEntry(page, awe.id, "EN")).toBeVisible();
      await page.waitForTimeout(600);

      // 1. Collection en vue « Tout », symboles sur chaque ligne.
      await shot("01-collection-tout", true);

      // 2. Détail d'un symbole : appui au téléphone, survol au bureau.
      await revealZones(stockEntry(page, awe.id, "EN"), nav.desktop);
      await shot("02-detail-d-un-symbole");
      await page.mouse.move(0, 0);

      // 3. Feuille d'une ligne : un bloc par rangement, les decks en lecture.
      await openLine(page, awe.id);
      await page.waitForTimeout(500);
      await shot("03-feuille-d-une-ligne");
      await page.getByTestId("stock-form-sheet").evaluate((element) => {
        const scroller = element.querySelector(".sheet__body") ?? element;
        scroller.scrollTop = scroller.scrollHeight;
        element.scrollTop = element.scrollHeight;
      });
      await page.waitForTimeout(200);
      await shot("03b-feuille-d-une-ligne-bas");

      // 4. Formulaire de transfert.
      await lineBlock(page, "Non rangé").getByTestId("stock-line-move").click();
      await expect(page.getByTestId("stock-transfer-form")).toBeVisible();
      await page.getByTestId("stock-transfer-destination").selectOption({ label: "Doubles" });
      await page.waitForTimeout(300);
      await shot("04-transfert");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("stock-form-sheet")).toHaveCount(0);
      await expect(page.getByTestId("stock-transfer-sheet")).toHaveCount(0);

      // 5. Feuille « Rangements » : la liste, puis la création avec les deux grilles.
      await openInventories(page);
      await page.waitForTimeout(300);
      await shot("05-rangements-liste");
      await page.getByTestId("inventory-new").click();
      await expect(page.getByTestId("inventory-icon-grid")).toBeVisible();
      await page.getByTestId("inventory-name-input").fill("Classeur du club");
      await page.waitForTimeout(300);
      await shot("06-rangement-nouveau-haut");
      const iconGrid = page.getByTestId("inventory-icon-grid");
      await iconGrid.scrollIntoViewIfNeeded();
      await shot("07-rangement-pictogrammes");
      await page.getByTestId("inventory-color-grid").scrollIntoViewIfNeeded();
      await shot("08-rangement-couleurs");
      await iconGrid.screenshot({ path: path.join(out, "09-grille-pictogrammes.png") });
      await page.getByTestId("inventory-color-grid").screenshot({ path: path.join(out, "10-grille-couleurs.png") });

      // Mesure des cases : colonnes et taille réelle.
      const measure = async (testId: string) => {
        const boxes = await page
          .getByTestId(testId)
          .locator("label.symbol-choice")
          .evaluateAll((labels) =>
            labels.map((label) => {
              const rect = label.getBoundingClientRect();
              return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 };
            }),
          );
        const columns = new Set(boxes.map((cell) => cell.x)).size;
        const rows = new Set(boxes.map((cell) => cell.y)).size;
        return { count: boxes.length, columns, rows, width: boxes[0]?.w, height: boxes[0]?.h, minWidth: Math.min(...boxes.map((c) => c.w)), minHeight: Math.min(...boxes.map((c) => c.h)) };
      };
      const measures = { icons: await measure("inventory-icon-grid"), colors: await measure("inventory-color-grid") };
      writeFileSync(path.join(out, "mesures.json"), JSON.stringify(measures, null, 2));

      // 5b. Un rangement existant en édition (symbole choisi coché).
      await page.getByTestId("inventories-back").click();
      await inventoryRow(page, "Doubles").getByTestId("inventory-edit").click();
      await expect(page.getByTestId("inventory-form")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("11-rangement-modifier");

      // 6. Double confirmation de suppression.
      await page.getByTestId("inventories-back").click();
      await inventoryRow(page, "Échanges").getByTestId("inventory-delete").click();
      await expect(page.getByTestId("inventory-delete-warning")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("12-suppression-premiere-confirmation");
      await page.getByTestId("inventory-delete-continue").click();
      await expect(page.getByTestId("inventory-delete-confirmation")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("13-suppression-seconde-confirmation");
      await page.getByTestId("inventory-delete-cancel").click();
      await closeInventories(page);

      // 7. État vide d'un rangement filtré, puis le bandeau « Déplacer des cartes ici ».
      await filterByInventory(page, "Vide");
      await expect(page.getByTestId("stock-empty-inventory")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("14-rangement-filtre-vide", true);
      await page.getByTestId("stock-empty-move").click();
      await expect(page.getByTestId("stock-move-hint")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("15-bandeau-deplacer-ici", true);
      await page.getByTestId("stock-move-cancel").click();

      // 7b. Une Collection filtrée sur un classeur (nombre mis en avant, puce).
      await filterByInventory(page, "Échanges");
      await page.waitForTimeout(300);
      await shot("16-collection-filtree", true);
      await page.getByTestId("stock-filter-chip-remove").click();

      // 7c. Feuille de filtres avec le rangement.
      await page.getByTestId("stock-filters-open").click();
      await expect(page.getByTestId("stock-filters-sheet")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("17-feuille-de-filtres");
      await page.keyboard.press("Escape");
    });

    test(`capture de la correction de Synchronisation à ${width.label}`, async ({ page, context, api }) => {
      const { nav } = width;
      await api.get("/moi");
      const out = path.join(ROOT, width.label);
      mkdirSync(out, { recursive: true });
      const shot = (name: string, fullPage = false) =>
        page.screenshot({ path: path.join(out, `${name}.png`), fullPage });
      await api.post<InventoryRead>("/inventaires", { name: "Échanges", kind: "binder", icon: "notebook", color: "violet" }, 201);
      const ephemeral = await api.post<InventoryRead>("/inventaires", { name: "Éphémère", kind: "binder", icon: "tag", color: "green" }, 201);
      await nav.open(page);
      await expectCatalogDownloaded(page);
      await expectSynced(page);
      await nav.goToStock(page);
      // Le miroir des rangements est lu : « Éphémère » est proposé hors ligne.
      await openInventories(page);
      await expect(inventoryRow(page, "Éphémère")).toBeVisible();
      await closeInventories(page);
      await context.setOffline(true);
      await openInventories(page);
      const created = await createInventoryByForm(page, { name: "Hors ligne", kind: "box", icon: "vault", color: "cyan" });
      expect(created).toMatch(/^ref:/);
      await closeInventories(page);
      await nav.openStockSheet(page);
      await addStock(page, { search: "aura", card: CARDS.aura, quantity: 1, language: "EN", inventory: "Éphémère" });
      await page.keyboard.press("Escape");
      await api.delete(`/inventaires/${ephemeral.id}`);
      await context.setOffline(false);
      await expect(syncStatus(page)).toHaveAttribute("data-rejected", "1");
      await nav.goToSync(page);
      if (nav.desktop) await page.getByTestId("rejected-operation").first().click();
      else await page.getByTestId("correct-button").click();
      await expect(page.getByTestId("correction-inventory")).toBeVisible();
      await page.waitForTimeout(500);
      await shot("18-synchronisation-correction", true);
    });
  });
}
