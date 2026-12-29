import type { Page, TestInfo } from "@playwright/test";
import { appendFileSync, copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../e2e-real/support/backend";
import { CARDS, cardInfo } from "../e2e-real/support/app";
import { FRONTEND_DIR } from "../e2e-real/support/env";
import { seedScreens, walkScreens, type ScreenData } from "../e2e-real/support/overflowScreens";

/**
 * Comparaison d'images avant et après une modification du CSS, avec des données ordinaires : les
 * écrans du parcours d'`overflow.spec.ts` (`walkScreens`), à 390, 320 et 1440 px. Lancée deux fois
 * par `compare-css.mjs` (mode d'emploi en tête de ce fichier) : sur le build « avant » elle prend
 * les références, sur le build « après » elle les compare. Une image qui diffère ne fait pas
 * échouer le test : elle est relevée dans `VB_DIR`. Tout le reste (parcours cassé, référence
 * absente, écran qui ne se stabilise pas) le fait échouer.
 */

/**
 * Bruit de rendu toléré. Deux images à 1440 px varient d'un passage à l'autre de quelques pixels,
 * à 1/255 ou 4/255 : `threshold` (écart de couleur d'un pixel, de 0 à 1) est posé juste au-dessus
 * de ces 4/255, et `maxDiffPixels` absorbe les rares pixels qui le dépasseraient. Un changement
 * voulu reste bien au-delà, par exemple la croix d'une puce de filtre (quelques dizaines de pixels).
 */
const TOLERANCE = { threshold: 0.02, maxDiffPixels: 8 };

const WORK = process.env.VB_DIR ?? path.join(FRONTEND_DIR, "test-results", "visual-css");
const IMAGE_NAMES = { expected: "avant", actual: "apres", diff: "difference" };

/** Compare l'écran à sa référence ; un écart est relevé et ses trois images copiées dans `images/`. */
async function compare(page: Page, testInfo: TestInfo, screen: string, name: string, width: number) {
  let pixels = 0;
  try {
    await expect(page).toHaveScreenshot(`${name}.png`, TOLERANCE);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const count = /(\d+) pixels \(ratio/.exec(message);
    if (!count || message.includes("consecutive stable screenshots")) throw error;
    pixels = Number(count[1]);
    mkdirSync(path.join(WORK, "images"), { recursive: true });
    for (const [suffix, label] of Object.entries(IMAGE_NAMES)) {
      const image = testInfo.attachments.find((attachment) => attachment.name === `${name}-${suffix}.png`);
      if (!image?.path) throw new Error(`Image « ${suffix} » introuvable pour ${name}`, { cause: error });
      copyFileSync(image.path, path.join(WORK, "images", `${name}-${label}.png`));
    }
  }
  appendFileSync(path.join(WORK, "results.jsonl"), `${JSON.stringify({ screen, width, pixels })}\n`);
}

const ORDINARY: ScreenData = {
  card: (api) => cardInfo(api, CARDS.aura),
  cardSearch: "Aura",
  catalogSize: 10,
  vampires: async (api) => [await cardInfo(api, CARDS.tarbaby)],
  people: ["Marc Lefèvre", "Léa"],
  displayName: "Martin",
  inventory: "Classeur d'échanges",
  venues: [
    { name: "Le Repaire des Joueurs", city: "Lyon" },
    { name: "Club Ars Ludica", city: "Villeurbanne" },
  ],
  decks: ["Malkavien Bleed", "Gangrel Toolbox"],
  notes: "À rendre au prochain tournoi, avec les pochettes.",
};

/** Ce que le serveur ou l'heure font varier d'un essai à l'autre : discriminants et heures. */
function steady(): void {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    const fixed = text.replace(/#\d{4}/g, "#0000").replace(/\d{2}:\d{2}(:\d{2})?/g, "00:00");
    if (fixed !== text) node.textContent = fixed;
  }
}

for (const { widths, height } of [
  { widths: [390, 320], height: 2000 },
  { widths: [1440], height: 1600 },
]) {
  test.describe(`${widths.join(" et ")} px`, () => {
    test.use({ viewport: { width: widths[0], height } });

    test(`écrans avec des données ordinaires à ${widths.join(" et ")} px`, async ({ page, context, api }, testInfo) => {
      test.setTimeout(240_000);
      const seeded = await seedScreens(api, ORDINARY);
      const seen = new Map<string, number>();
      await walkScreens({ page, context, api }, ORDINARY, seeded, widths[0] >= 1024, async (screen) => {
        // Un écran visité deux fois (« Mes prêts ») garde deux images.
        const nth = (seen.get(screen) ?? 0) + 1;
        seen.set(screen, nth);
        const slug = `${screen.replace(/[^\p{L}\p{N}]+/gu, "-")}${nth > 1 ? `-${nth}` : ""}`;
        for (const width of widths) {
          await page.setViewportSize({ width, height });
          await page.evaluate(steady);
          await compare(page, testInfo, screen, `${slug}-${width}`, width);
        }
        await page.setViewportSize({ width: widths[0], height });
      });
    });
  });
}
