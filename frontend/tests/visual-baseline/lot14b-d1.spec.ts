import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../e2e-real/support/backend";
import { FRONTEND_DIR } from "../e2e-real/support/env";
import { CARDS, expectCatalogDownloaded, expectSynced } from "../e2e-real/support/app";
import { DESKTOP_LOT14, MOBILE_LOT14, type InventoryRead } from "../e2e-real/support/lot14";

/**
 * Captures de l'étape D1 du Lot 14b (`docs/lots/14b-prets/plan.md`) à 390 et 1440 px, contre un
 * vrai back : « Mes prêts » (liste, saisie d'un prêt et d'un emprunt, retour, correction d'un
 * retour, suppression), la ligne « Mes prêts » de la feuille Rangements, le symbole des prêts dans
 * la Collection, l'icône « prêtée » et la mention d'un deck, le retard sur l'accueil et le refus
 * du Carnet.
 *
 * Outil de capture : aucune assertion sur les images. Sortie : `docs/qa-baselines/lot14b-d1/<largeur>/`.
 *
 *     npm run build:e2e
 *     npx playwright test --config tests/visual-baseline/playwright.config.ts lot14b-d1
 */

const ROOT = path.join(FRONTEND_DIR, "..", "docs", "qa-baselines", "lot14b-d1");

interface CatalogCard {
  id: number;
  name: string;
  latest_card_set_id: number | null;
}

/** Jour `AAAA-MM-JJ` décalé de `days` jours depuis aujourd'hui (date locale). */
function day(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

for (const width of [
  { label: "mobile-390x844", viewport: { width: 390, height: 844 }, nav: MOBILE_LOT14 },
  { label: "desktop-1440x900", viewport: { width: 1440, height: 900 }, nav: DESKTOP_LOT14 },
]) {
  test.describe(width.label, () => {
    test.use({ viewport: width.viewport });
    test.setTimeout(300_000);

    test(`captures D1 à ${width.label}`, async ({ page, api }) => {
      const { nav } = width;
      await api.get("/moi");
      const out = path.join(ROOT, width.label);
      mkdirSync(out, { recursive: true });
      const shot = (name: string, fullPage = false) => page.screenshot({ path: path.join(out, `${name}.png`), fullPage });
      const go = async (hash: string) => {
        await page.evaluate((next) => {
          window.location.hash = next;
        }, hash);
        await page.waitForTimeout(500);
      };

      const catalog = (await api.get<CatalogCard[]>("/cartes?limit=50")).filter((card) => card.latest_card_set_id !== null);
      const awe = catalog.find((card) => card.name === CARDS.awe) as CatalogCard;
      const aura = catalog.find((card) => card.name === CARDS.aura) as CatalogCard;
      const other = catalog.find((card) => card !== awe && card !== aura) as CatalogCard;
      const unsorted = (await api.get<InventoryRead[]>("/inventaires")).find((inventory) => inventory.kind === "unsorted") as InventoryRead;
      const binder = await api.post<InventoryRead>("/inventaires", { name: "Échanges", kind: "binder", icon: "notebook", color: "violet" }, 201);
      const put = (card: CatalogCard, quantity: number, inventoryId: number) =>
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
      await put(awe, 4, unsorted.id);
      await put(aura, 3, binder.id);
      await put(other, 2, unsorted.id);
      const deck = await api.post<{ id: number }>("/decks", { name: "Banu Princes", proxy_allowed: false }, 201);
      await api.post(`/decks/${deck.id}/cartes`, { card_id: awe.id, language_code: "EN", card_set_id: awe.latest_card_set_id, quantity: 2 }, 201);
      const lea = await api.post<{ id: number }>("/joueurs", { name: "Léa" }, 201);
      const marc = await api.post<{ id: number }>("/joueurs", { name: "Marc" }, 201);
      await api.post("/joueurs", { name: "Sophie" }, 201);
      const line = (card: CatalogCard, quantity: number, extra: object = {}) => ({
        card_id: card.id,
        language_code: "EN",
        card_set_id: card.latest_card_set_id,
        quantity,
        ...extra,
      });
      // Un prêt en retard depuis un classeur, un prêt depuis un deck, un emprunt, un prêt rendu.
      await api.post(
        "/prets",
        {
          direction: "out",
          player: { player_id: lea.id },
          lent_on: day(-30),
          due_on: day(-8),
          notes: "Pour son deck Brujah",
          lines: [line(aura, 2, { inventory: { inventory_id: binder.id } })],
        },
        201,
      );
      await api.post(
        "/prets",
        {
          direction: "out",
          player: { player_id: marc.id },
          lent_on: day(-5),
          due_on: day(10),
          lines: [line(awe, 1, { deck: { deck_id: deck.id } }), line(other, 1)],
        },
        201,
      );
      const returned = await api.post<{ id: number }>(
        "/prets",
        { direction: "out", player: { player_id: marc.id }, lent_on: day(-40), lines: [line(awe, 1)] },
        201,
      );
      await api.post(`/prets/${returned.id}/retours`, { returned_on: day(-35), lines: [line(awe, 1)] }, 200);
      await api.post(
        "/prets",
        { direction: "in", player: { player_id: lea.id }, lent_on: day(-2), due_on: day(14), lines: [line(other, 2)] },
        201,
      );

      await nav.open(page);
      await expectCatalogDownloaded(page);
      await expectSynced(page);
      await page.waitForTimeout(600);

      // 1. L'accueil : le prêt en retard est signalé.
      await go("#/");
      await expect(page.getByTestId("home-loans-overdue")).toBeVisible();
      await shot("01-accueil-retard", true);

      // 2. « Mes prêts » : sortants puis emprunts, en cours puis rendus, le retard en tête.
      await go("#/collection?rangement=prets");
      await expect(page.getByTestId("loans-view")).toBeVisible();
      await expect(page.getByTestId("loan")).toHaveCount(4);
      await shot("02-mes-prets", true);

      // 3. La feuille Rangements : la ligne « Mes prêts ».
      await go("#/collection");
      await page.getByTestId("stock-inventories-open").click();
      await expect(page.getByTestId("inventory-loans-row")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("03-rangements-ligne-mes-prets");
      await page.keyboard.press("Escape");

      // 4. La Collection : la ligne empruntée et son symbole.
      await go("#/collection");
      await expect(page.getByTestId("stock-entry-zones").first()).toBeVisible();
      await shot("04-collection-symboles", true);

      // 5. Un prêt neuf : personne, lignes depuis un rangement.
      await go("#/collection?rangement=prets");
      await page.getByTestId("loan-new-out").click();
      await expect(page.getByTestId("loan-form")).toBeVisible();
      await page.getByTestId("loan-form-person-input").fill("Sop");
      await page.getByTestId("loan-form-person-option").first().click();
      await page.getByTestId("loan-form-due-on").fill(day(14));
      await page.getByTestId("loan-form-lendable-option").first().click();
      await page.waitForTimeout(300);
      await shot("05-saisie-pret");
      await page.keyboard.press("Escape");

      // 6. Un emprunt neuf : une personne inconnue (création à la volée).
      await page.getByTestId("loan-new-in").click();
      await expect(page.getByTestId("loan-form")).toBeVisible();
      await page.getByTestId("loan-form-person-input").fill("Camille");
      await page.waitForTimeout(300);
      await shot("06-saisie-emprunt");
      await page.keyboard.press("Escape");

      // 7. Le retour partiel : un exemplaire sur deux, au jour même.
      await page.getByTestId("loan").filter({ hasText: "Prêté à Léa" }).getByTestId("loan-return").click();
      await expect(page.getByTestId("loan-return-form")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("07-retour");
      await page.keyboard.press("Escape");

      // 8. La correction d'un retour dans la modification d'un prêt rendu.
      await page.getByTestId("loan").filter({ hasText: "Rendu le" }).getByTestId("loan-edit").click();
      await expect(page.getByTestId("loan-form-return")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("08-modifier-retour");
      await page.keyboard.press("Escape");

      // 9. La suppression, avec sa confirmation.
      await page.getByTestId("loan").filter({ hasText: "Prêté à Léa" }).getByTestId("loan-delete").click();
      await expect(page.getByTestId("loan-delete-confirmation")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("09-suppression-confirmation", true);
      await page.getByTestId("loan-delete-keep").click();

      // 10. Les decks : la mention, puis l'icône « prêtée » sur la ligne.
      await go("#/decks");
      await expect(page.getByTestId("deck-lent-note").first()).toBeVisible();
      await shot("10-decks-mention");
      await nav.openDeck(page, "Banu Princes");
      await expect(page.getByTestId("deck-card-lent").first()).toBeVisible();
      await page.waitForTimeout(300);
      await shot("11-deck-icone-pretee", true);

      // 11. Le Carnet : une personne qui a des prêts ne se supprime pas.
      await go("#/carnet");
      await expect(page.getByTestId("notebook-page")).toBeVisible();
      await page.getByTestId("notebook-player").filter({ hasText: "Léa" }).getByTestId("notebook-player-delete").click();
      await expect(page.getByTestId("notebook-player-refused")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("12-carnet-refus", true);
    });
  });
}
