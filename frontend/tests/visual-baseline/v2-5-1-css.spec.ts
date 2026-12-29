import { expect, test } from "../e2e-real/support/backend";
import { CARDS, cardInfo } from "../e2e-real/support/app";
import { seedScreens, walkScreens, type ScreenData } from "../e2e-real/support/overflowScreens";

/**
 * Comparaison d'images avant et après les corrections de débordement de la v2.5.1, avec des données
 * ordinaires : les écrans du parcours d'`overflow.spec.ts`, à 390, 320 et 1440 px. Vérification
 * d'une fois, hors CI. Depuis `frontend/`, en PowerShell, `VB_DIR` étant un dossier de travail :
 *
 *     $env:VB_DIR = "<dossier>"
 *     npx vite build --mode e2e --config tests/visual-baseline/vite.head.config.ts   # CSS d'avant
 *     npm run build:e2e                                                             # arbre actuel
 *     $env:VB_DIST = "$env:VB_DIR/dist-head"
 *     npx playwright test --config tests/visual-baseline/playwright.css.config.ts --update-snapshots
 *     $env:VB_DIST = "dist-real"
 *     npx playwright test --config tests/visual-baseline/playwright.css.config.ts
 */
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

    test(`écrans avec des données ordinaires à ${widths.join(" et ")} px`, async ({ page, context, api }) => {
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
          await expect.soft(page).toHaveScreenshot(`${slug}-${width}.png`, { maxDiffPixels: 0, threshold: 0 });
        }
        await page.setViewportSize({ width: widths[0], height });
      });
    });
  });
}
