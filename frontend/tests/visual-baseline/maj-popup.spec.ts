import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { CARDS, addStock, cardInfo, expectPending, expectSynced, goToStock, openApp } from "../e2e-real/support/app";
import { expect, test } from "../e2e-real/support/backend";
import { FRONTEND_DIR } from "../e2e-real/support/env";
import { openAppDesktop } from "../e2e-desktop-real/support/nav";

/**
 * Captures de la popup « nouvelle version » et du journal des versions (D29) :
 * les notes de trois versions puis « Mettre à jour », la ligne des versions du
 * Compte et le journal, à 390 et 1440 px, contre un vrai back.
 *
 * La version vient d'une vraie mise à jour : `dist-real/sw.js` est réécrit
 * d'une ligne le temps que la page demande une vérification, et les notes sont
 * posées dans `dist-real/release-notes.json`, comme le playbook les écrit en
 * production. Une saisie retenue (`/sync` bloqué) montre d'abord l'état « en
 * attente », puis le rejeu l'état « prête ».
 *
 * Outil de capture, sans assertion sur les images. Sortie :
 * `docs/qa-baselines/v2.5.1/<largeur>/`, préfixes `popup-` et `journal-`.
 *
 *     npm run build:e2e
 *     npx playwright test --config tests/visual-baseline/playwright.config.ts maj-popup
 */

const ROOT = path.join(FRONTEND_DIR, "..", "docs", "qa-baselines", "v2.5.1");
const SW_PATH = path.join(FRONTEND_DIR, "dist-real", "sw.js");
const NOTES_PATH = path.join(FRONTEND_DIR, "dist-real", "release-notes.json");

const packageJson = JSON.parse(readFileSync(path.join(FRONTEND_DIR, "package.json"), "utf-8")) as { version: string };
const [major, minor, patch] = packageJson.version.split(".").map(Number);

const release = (tag: string, name: string, published: string, body: string[]) => ({
  tag,
  name,
  published_at: `${published}T12:00:00Z`,
  body: body.join("\n"),
});

/** Trois versions après celle de la coquille, puis la sienne, pour le journal. */
const RELEASES = [
  release(`v${major}.${minor + 1}.0`, "Accueil", "2027-01-20", [
    "Cette version refond l'accueil.",
    "",
    "## Accueil",
    "",
    "- Les raccourcis suivent votre pratique ;",
    "- le dernier deck joué revient en tête.",
    "",
    "**À faire** : rien.",
  ]),
  release(`v${major}.${minor}.${patch + 2}`, "Corrections", "2027-01-06", [
    "## Corrections",
    "",
    "- Un refus de championnat se lit ligne par ligne.",
    "- Le carnet garde ses boutons sur la ligne du nom au téléphone.",
  ]),
  release(`v${major}.${minor}.${patch + 1}`, "Suites des prêts", "2026-12-29", [
    "## Prêts",
    "",
    "Une carte empruntée entre dans un deck en un geste.",
    "",
    "- Depuis le sélecteur de cartes, ou le `+` d'un tableau.",
    "- À l'import depuis VDB.",
  ]),
];
const CURRENT = release(`v${packageJson.version}`, "Prêts de cartes", "2026-12-28", [
  "Prêter et emprunter des cartes, et contrôler les proxies en championnat.",
]);
const asFile = (releases: typeof RELEASES) => JSON.stringify({ ...releases[0], releases });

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
      writeFileSync(NOTES_PATH, asFile([...RELEASES, CURRENT]));
      writeFileSync(SW_PATH, `${original}\n// version suivante\n`);
      try {
        await page.evaluate(async () => {
          await (await navigator.serviceWorker.getRegistration())?.update();
        });
        const banner = page.getByTestId("app-update-banner");
        await expect(banner).toHaveAttribute("data-state", "waiting", { timeout: 20_000 });
        await shot("popup-01-maj-en-attente");

        await context.unroute("**/sync");
        await context.setOffline(true);
        await context.setOffline(false);
        await expectSynced(page);
        await expect(banner).toHaveAttribute("data-state", "ready");
        await shot("popup-02-maj-prete");

        // Bas des notes, pour voir le lien et les boutons restés en place.
        await page.getByTestId("app-update-notes").evaluate((notes) => {
          notes.parentElement?.scrollTo({ top: notes.parentElement.scrollHeight });
        });
        await shot("popup-03-maj-prete-bas-des-notes");

        await page.getByTestId("app-update-later").click();
        await go(page, "#/compte");
        await page.getByTestId("account-releases-link").scrollIntoViewIfNeeded();
        await shot("journal-01-compte");
        await page.getByTestId("account-releases-link").click();
        await expect(page.getByTestId("release-journal-entry")).toHaveCount(4);
        await shot("journal-02-liste");
        await page.getByTestId("release-journal-entry").last().scrollIntoViewIfNeeded();
        await shot("journal-03-version-de-cet-appareil");
      } finally {
        writeFileSync(SW_PATH, original);
        rmSync(NOTES_PATH, { force: true });
      }
    });
  });
}
