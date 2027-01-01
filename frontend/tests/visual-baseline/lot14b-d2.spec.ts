import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../e2e-real/support/backend";
import { FRONTEND_DIR } from "../e2e-real/support/env";
import { CARDS, expectCatalogDownloaded, expectSynced } from "../e2e-real/support/app";
import { DESKTOP_LOT14, MOBILE_LOT14, type InventoryRead } from "../e2e-real/support/lot14";

/**
 * Captures de l'étape D2 du Lot 14b (`docs/lots/14b-prets/plan.md`) à 390 et 1440 px, contre un
 * vrai back : « Emprunter » et « Prêter » sur la fiche d'une carte, l'accueil dans ses deux états,
 * l'emprunt pour un deck, le deckbuilder (emprunter, icône, rendre), « Mes prêts » (colonnes
 * alignées, menu « Trier par », retour avec « le deck retrouve un proxy »), le journal et son tri,
 * la liste des rangements (« Mes prêts » sous « Non rangé »).
 *
 * Outil de capture : aucune assertion sur les images. Sortie : `docs/qa-baselines/lot14b-d2/<largeur>/`.
 *
 *     npm run build:e2e
 *     npx playwright test --config tests/visual-baseline/playwright.config.ts lot14b-d2
 */

// `LOT14B_D2_OUT` : un autre dossier de sortie, pour ne remplacer que quelques captures ; `LOT14B_D2_320=1` ajoute 320 px.
const ROOT = process.env.LOT14B_D2_OUT ?? path.join(FRONTEND_DIR, "..", "docs", "qa-baselines", "lot14b-d2");

interface CatalogCard {
  id: number;
  name: string;
  latest_card_set_id: number | null;
}

function day(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

for (const width of [
  { label: "mobile-390x844", viewport: { width: 390, height: 844 }, nav: MOBILE_LOT14 },
  { label: "desktop-1440x900", viewport: { width: 1440, height: 900 }, nav: DESKTOP_LOT14 },
  ...(process.env.LOT14B_D2_320 ? [{ label: "mobile-320x640", viewport: { width: 320, height: 640 }, nav: MOBILE_LOT14 }] : []),
]) {
  test.describe(width.label, () => {
    test.use({ viewport: width.viewport });
    test.setTimeout(300_000);

    test(`captures D2 à ${width.label}`, async ({ page, api }) => {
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
          { card_id: card.id, language_code: "EN", card_set_id: card.latest_card_set_id, quantity_owned: quantity, inventory: { inventory_id: inventoryId } },
          201,
        );
      await put(awe, 4, unsorted.id);
      await put(aura, 3, binder.id);
      await put(other, 2, unsorted.id);
      const deck = await api.post<{ id: number }>("/decks", { name: "Banu Princes", proxy_allowed: true }, 201);
      await api.post(`/decks/${deck.id}/cartes`, { card_id: other.id, language_code: "EN", card_set_id: other.latest_card_set_id, quantity: 2, proxy_quantity: 2 }, 201);
      const lea = await api.post<{ id: number }>("/joueurs", { name: "Léa" }, 201);
      const marc = await api.post<{ id: number }>("/joueurs", { name: "Marc" }, 201);
      const line = (card: CatalogCard, quantity: number, extra: object = {}) => ({
        card_id: card.id,
        language_code: "EN",
        card_set_id: card.latest_card_set_id,
        quantity,
        ...extra,
      });

      await nav.open(page);
      await expectCatalogDownloaded(page);
      await expectSynced(page);
      await page.waitForTimeout(600);

      // 1. L'accueil sans prêt en cours : « Prêter une carte ».
      await go("#/");
      await expect(page.getByTestId("home-loans-follow")).toHaveAttribute("data-mode", "lend");
      await shot("01-accueil-preter", true);

      // 2. La fiche d'une carte : Emprunter et Prêter.
      await go("#/collection");
      await expect(page.getByTestId("stock-entry-zones").first()).toBeVisible();
      await page
        .getByTestId("stock-entry")
        .filter({ hasText: awe.name })
        .first()
        .getByRole("button", { name: /^Modifier / })
        .click();
      await expect(page.getByTestId("stock-line-lend")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("02-fiche-emprunter-preter");
      await page.getByTestId("stock-line-borrow").click();
      await expect(page.getByTestId("loan-form")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("03-saisie-prefaite-depuis-la-fiche");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");

      // 3. Le deckbuilder : emprunter une carte à la place d'un proxy.
      await nav.openDeck(page, "Banu Princes");
      await page.getByTestId("deck-card").first().getByTestId("deck-card-open").click();
      await page.getByTestId("deck-card-proxies-toggle").click();
      await expect(page.getByTestId("deck-card-borrow")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("04-deck-remplacer-par-une-carte-empruntee", true);
      await page.getByTestId("deck-card-borrow-new").first().click();
      await expect(page.getByTestId("loan-form")).toBeVisible();
      await page.getByTestId("loan-form-person-input").fill("Marc");
      await page.waitForTimeout(300);
      await shot("05-saisie-emprunt-pour-le-deck");
      await page.getByTestId("loan-form-submit").click();
      await expect(page.getByTestId("deck-card-borrowed").first()).toBeVisible();
      await page.waitForTimeout(400);
      await shot("06-deck-ligne-empruntee", true);

      // 4. Des prêts de toutes sortes, pour « Mes prêts », le journal, l'accueil.
      await api.post("/prets", { direction: "out", player: { player_id: lea.id }, lent_on: day(-30), due_on: day(-8), notes: "Pour son deck Brujah", lines: [line(aura, 2, { inventory: { inventory_id: binder.id } })] }, 201);
      await api.post("/prets", { direction: "out", player: { player_id: marc.id }, lent_on: day(-5), due_on: day(10), lines: [line(awe, 1), line(other, 1)] }, 201);
      const closed = await api.post<{ id: number }>("/prets", { direction: "out", player: { player_id: marc.id }, lent_on: day(-40), notes: "rendu en main propre à la boutique", lines: [line(awe, 1)] }, 201);
      await api.post(`/prets/${closed.id}/retours`, { returned_on: day(-35), lines: [line(awe, 1)] }, 200);
      const closedLea = await api.post<{ id: number }>("/prets", { direction: "out", player: { player_id: lea.id }, lent_on: day(-20), lines: [line(awe, 2)] }, 201);
      await api.post(`/prets/${closedLea.id}/retours`, { returned_on: day(-12), lines: [line(awe, 2)] }, 200);
      await page.reload();
      await expectSynced(page);

      await go("#/");
      await expect(page.getByTestId("home-loans-follow")).toHaveAttribute("data-mode", "follow");
      await shot("07-accueil-suivre", true);

      // 5. « Mes prêts » : colonnes alignées, menu « Trier par », bouton du journal.
      await go("#/collection?rangement=prets");
      await expect(page.getByTestId("loans-view")).toBeVisible();
      await expect(page.getByTestId("loan").first()).toBeVisible();
      await shot("08-mes-prets", true);
      await page.getByTestId("loans-sort").selectOption("person");
      await page.waitForTimeout(300);
      await shot("09-mes-prets-tri-par-personne", true);
      await page.getByTestId("loans-sort").selectOption("due");

      // 6. Le retour d'une ligne qui sert un deck : « le deck retrouve N proxy ».
      const served = page.getByTestId("loan").filter({ hasText: "Emprunté à Marc" });
      if ((await served.count()) > 0) {
        await served.first().getByTestId("loan-return").click();
        await expect(page.getByTestId("loan-return-form")).toBeVisible();
        await page.waitForTimeout(300);
        await shot("10-retour-le-deck-retrouve-un-proxy");
        await page.keyboard.press("Escape");
      }

      // 7. Le journal et son tri.
      await page.getByTestId("loans-journal-open").click();
      await expect(page.getByTestId("loans-journal")).toBeVisible();
      await expect(page.getByTestId("journal-row").first()).toBeVisible();
      await page.waitForTimeout(300);
      await shot("11-journal", true);
      await page.getByTestId("loans-sort").selectOption("person");
      await page.waitForTimeout(300);
      await shot("12-journal-tri-par-personne", true);

      // 8. La liste des rangements : « Mes prêts » juste sous « Non rangé ».
      await go("#/collection");
      await page.getByTestId("stock-inventories-open").click();
      await expect(page.getByTestId("inventory-loans-row")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("13-rangements-mes-prets-sous-non-range");
      await page.keyboard.press("Escape");
    });

    test(`captures D2 complémentaires (D20, C23, D21) à ${width.label}`, async ({ page, api }) => {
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
      const card = catalog.find((entry) => entry.name === CARDS.awe) as CatalogCard;
      const deck = await api.post<{ id: number }>("/decks", { name: "Banu Princes", proxy_allowed: true }, 201);
      const cardLine = { card_id: card.id, language_code: "EN", card_set_id: card.latest_card_set_id };
      await api.post(`/decks/${deck.id}/cartes`, { ...cardLine, quantity: 2, proxy_quantity: 2 }, 201);
      // Le deck du refus D20 garde un proxy (celui de « Banu Princes » est remplacé par l'emprunt).
      const proxyDeck = await api.post<{ id: number }>("/decks", { name: "Gangrel Proxies", proxy_allowed: true }, 201);
      const unsorted = (await api.get<InventoryRead[]>("/inventaires")).find((inventory) => inventory.kind === "unsorted") as InventoryRead;
      await api.post("/stock", { ...cardLine, quantity_owned: 1, inventory: { inventory_id: unsorted.id } }, 201);
      await api.post(`/decks/${proxyDeck.id}/cartes`, { ...cardLine, quantity: 2, proxy_quantity: 1 }, 201);
      await api.post("/tournois", { name: "Grand Prix de Lyon", start_date: day(0), deck_policy: "mono", format: "constructed", event_tier: "grand_prix", round_count: 3 }, 201);
      const marc = await api.post<{ id: number }>("/joueurs", { name: "Marc" }, 201);
      await api.post("/prets", { direction: "in", player: { player_id: marc.id }, lent_on: day(-1), lines: [{ ...cardLine, quantity: 2, deck: { deck_id: deck.id } }] }, 201);

      await nav.open(page);
      await expectCatalogDownloaded(page);
      await expectSynced(page);
      await page.waitForTimeout(600);

      // D20 : la partie d'un Grand Prix avec un deck qui joue un proxy est refusée, message à l'appui.
      await go("#/parties");
      await page.getByTestId(/^(game-add|games-new-desktop)$/).first().click();
      await expect(page.getByTestId("game-form")).toBeVisible();
      await page.getByTestId("game-form-tournament").click();
      await page.getByTestId("game-tournament-picker-options").getByText("Grand Prix de Lyon").click();
      await page.getByTestId("game-form-deck-change").click();
      await page.getByTestId("game-deck-picker-options").getByText("Gangrel Proxies").click();
      await page.getByTestId("game-form-submit").click();
      await expect(page.getByTestId("game-form-error")).toBeVisible();
      await page.getByTestId("game-form-error").scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await shot("14-d20-refus-grand-prix-proxy");
      await page.keyboard.press("Escape");

      // D21 : l'aide de la feuille du deck quand on décoche les proxies.
      await go("#/decks");
      await nav.openDeck(page, "Banu Princes");
      await page.getByTestId("deck-edit").click();
      await expect(page.getByTestId("deck-edit-form")).toBeVisible();
      await page.getByRole("switch", { name: /Proxies autorisés/ }).click();
      await expect(page.getByTestId("deck-edit-borrowed-hint")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("15-d21-aide-feuille-du-deck");
      await page.keyboard.press("Escape");

      // D23 : le « − » d'une ligne qui tient des cartes empruntées en remplace une par un proxy, avis à l'appui.
      await go("#/decks");
      await nav.openDeck(page, "Banu Princes");
      await page.getByTestId("deck-card").first().getByTestId("deck-card-open").click();
      await page.getByRole("button", { name: /^Remplacer par un proxy un exemplaire emprunté de/ }).first().click();
      await expect(page.getByTestId("deck-card-borrowed-leaving")).toBeVisible();
      await page.waitForTimeout(300);
      // Capture du viewport, la ligne en haut : en pleine page, la barre fixe du téléphone masquerait ses rangées.
      await page.getByTestId("deck-card").first().evaluate((element) => element.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(300);
      await shot("16-c23-avertissement-carte-empruntee-quitte-le-deck");

      // C23 : la ligne mixte (une empruntée, un proxy) retirée d'un coup par sa poubelle ; l'avis passe en tête de la composition.
      await page.getByTestId("deck-card-line-remove").first().click();
      await expect(page.getByTestId("deck-removed-borrowed-notice")).toBeVisible();
      await page.waitForTimeout(300);
      await shot("17-c23-ligne-retiree-avis-en-tete", true);
    });
  });
}
