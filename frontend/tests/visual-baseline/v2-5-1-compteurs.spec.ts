import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../e2e-real/support/backend";
import { FRONTEND_DIR } from "../e2e-real/support/env";
import { CARDS, expectCatalogDownloaded, expectSynced } from "../e2e-real/support/app";
import { DESKTOP_LOT14, MOBILE_LOT14 } from "../e2e-real/support/lot14";

/**
 * Captures des compteurs revus en v2.5.1 (D32, D36 de `docs/lots/14d-suites-prets/decisions.md`)
 * à 390 et 1440 px, contre un vrai back : « Rendre les cartes » et « Remplacer par une carte
 * empruntée ». Outil de capture, sans assertion sur les images. Sortie :
 * `docs/qa-baselines/v2.5.1/<largeur>/`, suffixe donné par `V251_SUFFIX` (`apres` par défaut).
 *
 *     npm run build:e2e
 *     npx playwright test --config tests/visual-baseline/playwright.config.ts v2-5-1-compteurs
 */
const ROOT = process.env.V251_OUT ?? path.join(FRONTEND_DIR, "..", "docs", "qa-baselines", "v2.5.1");
const SUFFIX = process.env.V251_SUFFIX ?? "apres";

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

    test(`compteurs v2.5.1 à ${width.label}`, async ({ page, api }) => {
      const { nav } = width;
      await api.get("/moi");
      const out = path.join(ROOT, width.label);
      mkdirSync(out, { recursive: true });
      const shot = (name: string) => page.screenshot({ path: path.join(out, `${name}-${SUFFIX}.png`) });

      const catalog = (await api.get<CatalogCard[]>("/cartes?limit=50")).filter((card) => card.latest_card_set_id !== null);
      const awe = catalog.find((card) => card.name === CARDS.awe) as CatalogCard;
      const aura = catalog.find((card) => card.name === CARDS.aura) as CatalogCard;
      const line = (card: CatalogCard, quantity: number) => ({
        card_id: card.id,
        language_code: "EN",
        card_set_id: card.latest_card_set_id,
        quantity,
      });
      const deck = await api.post<{ id: number }>("/decks", { name: "Banu Princes", proxy_allowed: true }, 201);
      await api.post(`/decks/${deck.id}/cartes`, { ...line(awe, 3), proxy_quantity: 3 }, 201);
      const marc = await api.post<{ id: number }>("/joueurs", { name: "Marc" }, 201);
      const today = new Date().toISOString().slice(0, 10);
      await api.post("/prets", { direction: "in", player: { player_id: marc.id }, lent_on: today, lines: [line(awe, 2), line(aura, 3)] }, 201);

      await nav.open(page);
      await expectCatalogDownloaded(page);
      await expectSynced(page);

      await page.evaluate(() => {
        window.location.hash = "#/collection?rangement=prets";
      });
      await page.getByTestId("loan-return").first().click();
      await expect(page.getByTestId("loan-return-form")).toBeVisible();
      await page.waitForTimeout(400);
      await shot("compteur-01-rendre-les-cartes");
      await page.keyboard.press("Escape");

      await page.evaluate(() => {
        window.location.hash = "#/decks";
      });
      await nav.openDeck(page, "Banu Princes");
      await page.getByTestId("deck-card").first().getByTestId("deck-card-open").click();
      await page.getByTestId("deck-card-proxies-toggle").click();
      const borrow = page.getByTestId("deck-card-borrow");
      await expect(borrow).toBeVisible();
      await borrow.evaluate((element) => element.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(400);
      await shot("compteur-02-remplacer-par-une-carte-empruntee");
    });
  });
}
