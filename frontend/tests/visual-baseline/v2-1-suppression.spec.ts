import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../e2e-real/support/backend";
import { FRONTEND_DIR } from "../e2e-real/support/env";
import { CARDS, expectCatalogDownloaded, expectSynced, stockEntry } from "../e2e-real/support/app";
import { DESKTOP_LOT14, MOBILE_LOT14, type InventoryRead } from "../e2e-real/support/lot14";

/**
 * Captures de la suppression groupée (v2.1.0) et des filtres de la Collection, à 390 et
 * 1440 px, contre un vrai back : barre « Sélectionner », mode sélection avec le pas
 * « à supprimer », feuille « Supprimer de la collection », confirmation, suppression des
 * lignes affichées sous une recherche, feuille des filtres.
 *
 * Outil de capture : aucune assertion sur les images. Sortie :
 * `docs/qa-baselines/v2.1-suppression/<largeur>/`.
 *
 *     npm run build:e2e
 *     npx playwright test --config tests/visual-baseline/playwright.config.ts v2-1-suppression
 */

const ROOT = path.join(FRONTEND_DIR, "..", "docs", "qa-baselines", process.env.CAPTURE_DIR ?? "v2.1-suppression");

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

    test(`captures suppression à ${width.label}`, async ({ page, api }) => {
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
      const put = (card: CatalogCard, quantity: number) =>
        api.post(
          "/stock",
          { card_id: card.id, language_code: "EN", card_set_id: card.latest_card_set_id, quantity_owned: quantity, inventory: { inventory_id: unsorted.id } },
          201,
        );
      await put(awe, 2);
      await put(aura, 4);
      const others = catalog.filter((candidate) => candidate !== awe && candidate !== aura).slice(0, 4);
      for (const card of others) await put(card, 1);
      const deck = await api.post<{ id: number }>("/decks", { name: "Banu Princes", proxy_allowed: true }, 201);
      await api.post(`/decks/${deck.id}/cartes`, { card_id: awe.id, language_code: "EN", card_set_id: awe.latest_card_set_id, quantity: 2 }, 201);

      await nav.open(page);
      await expectCatalogDownloaded(page);
      await expectSynced(page);
      await nav.goToStock(page);
      await expect(stockEntry(page, aura.id, "EN")).toBeVisible();
      await page.waitForTimeout(600);

      await shot("01-collection", true);

      // Mode « Sélectionner » : deux lignes cochées, dont une à plusieurs exemplaires.
      await page.getByTestId("stock-select-start").click();
      await stockEntry(page, aura.id, "EN").getByTestId("stock-entry-select").check();
      await stockEntry(page, others[0].id, "EN").getByTestId("stock-entry-select").check();
      await page.waitForTimeout(300);
      await shot("02-mode-selection", true);
      await shot("02b-mode-selection-ecran");

      // Feuille de la sélection, puis la confirmation.
      await page.getByTestId("stock-select-remove").click();
      await expect(page.getByTestId("stock-bulk-remove")).toBeVisible();
      await page.waitForTimeout(400);
      await shot("03-feuille-selection");
      await page.getByTestId("stock-bulk-submit").click();
      await page.waitForTimeout(200);
      await shot("04-confirmation");
      await page.getByTestId("stock-bulk-cancel").click();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("stock-bulk-remove")).toHaveCount(0);
      await page.getByTestId("stock-select-stop").click();

      // Lignes affichées sous une recherche, avec une ligne jouée dans un deck.
      await page.getByTestId("stock-search").fill("A");
      await page.waitForTimeout(500);
      await shot("05-recherche-lignes-affichees", true);
      await page.getByTestId("stock-bulk-open").click();
      await expect(page.getByTestId("stock-bulk-remove")).toBeVisible();
      await page.waitForTimeout(400);
      await shot("06-feuille-lignes-affichees");
      await page.keyboard.press("Escape");
      await page.getByTestId("stock-search").fill("");

      // Feuille des filtres.
      await page.getByTestId("stock-filters-open").click();
      await page.waitForTimeout(400);
      await shot("07-feuille-filtres");
    });
  });
}
