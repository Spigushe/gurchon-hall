import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { CARDS, addStock, cardInfo, expectPending, expectSynced, goToStock, openApp } from "../e2e-real/support/app";
import { expect, test } from "../e2e-real/support/backend";
import { FRONTEND_DIR } from "../e2e-real/support/env";
import { openAppDesktop } from "../e2e-desktop-real/support/nav";

/**
 * Captures de la popup « nouvelle version » (2026-12-09, à la place du bandeau
 * du Lot 12) : le contenu de la release, puis « Mettre à jour », à 390 et
 * 1440 px, contre un vrai back.
 *
 * La version vient d'une vraie mise à jour : `dist-real/sw.js` est réécrit
 * d'une ligne le temps que la page demande une vérification, et les notes sont
 * posées dans `dist-real/release-notes.json`, comme le playbook les écrit en
 * production. Une saisie retenue (`/sync` bloqué) montre d'abord l'état « en
 * attente », puis le rejeu l'état « prête ».
 *
 * Outil de capture, sans assertion sur les images. Sortie :
 * `docs/qa-baselines/maj-popup/<largeur>/`.
 *
 *     npm run build:e2e
 *     npx playwright test --config tests/visual-baseline/playwright.config.ts maj-popup
 */

const ROOT = path.join(FRONTEND_DIR, "..", "docs", "qa-baselines", "maj-popup");
const SW_PATH = path.join(FRONTEND_DIR, "dist-real", "sw.js");
const NOTES_PATH = path.join(FRONTEND_DIR, "dist-real", "release-notes.json");

/** Notes de la v2.0.0, abrégées et renumérotées (la coquille est en 2.0.0) : la longueur d'une vraie release. */
const NOTES = {
  tag: "v2.1.0",
  name: "Inventaires et classeurs",
  published_at: "2026-12-08T17:15:37Z",
  body: [
    "Cette version range la collection. Chaque carte possédée est désormais dans un rangement (classeur, boîte, tiroir, ou « Non rangé »), et la Collection montre d'un coup d'œil où se trouvent vos exemplaires.",
    "",
    "## Rangements",
    "",
    "Le bouton « Rangements » de la Collection ouvre une feuille qui permet de créer, modifier et supprimer vos rangements. Chacun a :",
    "",
    "- un nom ;",
    "- un genre : classeur, boîte, tiroir ou autre ;",
    "- un pictogramme, choisi parmi trente-deux ;",
    "- une couleur, choisie parmi dix.",
    "",
    "## Hors ligne",
    "",
    "Tout se fait hors ligne : créer, modifier et supprimer un rangement, ranger une carte. La synchronisation suit au retour du réseau.",
    "",
    "## Petits changements",
    "",
    "- Un onglet resté ouvert voit une nouvelle version en quelques minutes, au lieu d'une heure.",
    "- L'application se charge plus vite : le fichier chargé au démarrage passe de 633 à 140 kB.",
    "",
    "**À faire** : tant qu'un de vos appareils n'a pas pris la mise à jour, ne créez pas de second rangement.",
    "",
    "**Historique complet** : https://github.com/Spigushe/gurchon-hall/compare/v1.2.2...v2.0.0",
  ].join("\n"),
};

const go = (page: Page, hash: string) =>
  page.evaluate((target) => {
    window.location.hash = target;
  }, hash);

/** La page est contrôlée par son service worker (sans dépendre du titre, masqué au bureau). */
async function waitForControl(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await expect(page.getByTestId("home-page")).toBeVisible();
}

for (const width of [
  { desktop: false, label: "mobile-390x844", viewport: { width: 390, height: 844 } },
  { desktop: true, label: "desktop-1440x900", viewport: { width: 1440, height: 900 } },
]) {
  test.describe(width.label, () => {
    test.use({ viewport: width.viewport });

    test(`captures de la popup à ${width.label}`, async ({ page, context, api }) => {
      const out = path.join(ROOT, width.label);
      mkdirSync(out, { recursive: true });
      const shot = (name: string) =>
        page.screenshot({ path: path.join(out, `${name}.png`), animations: "disabled" });

      await cardInfo(api, CARDS.awe); // démarre le vrai back et son catalogue
      if (width.desktop) await openAppDesktop(page);
      else await openApp(page);
      await waitForControl(page);
      await expectSynced(page);

      // Une saisie retenue : la version sera proposée « en attente ».
      await context.route("**/sync", (route) => route.abort());
      if (width.desktop) {
        await go(page, "#/collection");
        await page.getByTestId("stock-add-desktop").click();
      } else {
        await goToStock(page);
      }
      await addStock(page, { search: "awe", card: CARDS.awe, quantity: 1, language: "EN" });
      await page.keyboard.press("Escape");
      await expectPending(page, 1);
      await go(page, "#/");

      const original = readFileSync(SW_PATH, "utf-8");
      writeFileSync(NOTES_PATH, JSON.stringify(NOTES));
      writeFileSync(SW_PATH, `${original}\n// version suivante\n`);
      try {
        await page.evaluate(async () => {
          await (await navigator.serviceWorker.getRegistration())?.update();
        });
        const banner = page.getByTestId("app-update-banner");
        await expect(banner).toHaveAttribute("data-state", "waiting", { timeout: 20_000 });
        await shot("01-maj-en-attente");

        await context.unroute("**/sync");
        await context.setOffline(true);
        await context.setOffline(false);
        await expectSynced(page);
        await expect(banner).toHaveAttribute("data-state", "ready");
        await shot("02-maj-prete");

        // Bas des notes, pour voir le lien et les boutons restés en place.
        await page.getByTestId("app-update-notes").evaluate((notes) => {
          notes.parentElement?.scrollTo({ top: notes.parentElement.scrollHeight });
        });
        await shot("03-maj-prete-bas-des-notes");
      } finally {
        writeFileSync(SW_PATH, original);
        rmSync(NOTES_PATH, { force: true });
      }
    });
  });
}
