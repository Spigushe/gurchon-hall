import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Config vitest dédiée, séparée de `vite.config.ts` (qui porte la
// configuration PWA/Workbox, propriété de l'agent pwa-offline).
// Le plugin React seul suffit ici : pas de VitePWA en environnement de test
// unitaire (jsdom n'a pas de service worker, et ce n'est pas ce qui est
// couvert par ces tests — voir tests/e2e pour le service worker réel).
export default defineConfig({
  plugins: [react()],
  // Même constante que `vite.config.ts` (Lot 12, D1), figée pour les tests.
  define: { __APP_VERSION__: JSON.stringify("0.0.0-test"), __OCR_BASE__: JSON.stringify("/assets/ocr/test") },
  // `virtual:pwa-register` n'existe que sous le plugin PWA : sans ce
  // remplaçant, `src/offline/registerServiceWorker.ts` ne se transforme pas, et
  // la couverture v8 l'écartait (« Failed to parse … Excluding it from
  // coverage »), hors du score CRAP.
  resolve: {
    alias: {
      "gurchon-card-scan": fileURLToPath(new URL("../card-scan/src/index.ts", import.meta.url)),
      "virtual:pwa-register": fileURLToPath(new URL("./tests/stubs/virtualPwaRegister.ts", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    css: false,
    // `frontend/.env.local` (propre à chaque poste) peut poser une IP du réseau
    // local ; la chaîne vide retombe sur l'URL par défaut de `client.ts`
    // (`|| DEFAULT_BASE_URL`), si bien que les tests ne dépendent pas du poste.
    env: { VITE_API_BASE_URL: "" },
    restoreMocks: true,
    // Marge de délai, pas un `retry` : un test qui échoue échoue toujours, il a
    // seulement le temps de finir quand la machine est chargée (deux lancements
    // en parallèle, premier lancement à froid, CI partagée). Mesuré : les tests
    // UI les plus lents durent 0,3 s à vide et ~2 s sous une charge 6 fois
    // supérieure au nombre de coeurs ; le défaut de vitest (5 s) laissait moins
    // de 2,5 fois de marge, et le parcours exhaustif de `foldText` (voir son
    // fichier) le dépassait. 15 s = trois fois le défaut ; un vrai blocage se
    // signale toujours, seulement plus tard. Les détecteurs d'interblocage des
    // tests (`within(..., 2000)`) restent plus courts que ce délai et parlent
    // les premiers.
    testTimeout: 15_000,
    hookTimeout: 15_000,
    // Couverture pour le score CRAP (`npm run test:coverage`, puis
    // `npm run crap`, docs/reference/qa-crap.md). Désactivée par défaut : `npm run test`
    // n'instrumente rien. `include` fait apparaître à 0 % les fichiers
    // qu'aucun test n'importe, au lieu de les omettre.
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.d.ts"],
      reporter: ["json", "text-summary"],
      reportsDirectory: "./coverage",
      // Planchers (2026-12-14, docs/reference/qa-crap.md) : `npm run test:coverage`
      // échoue en dessous. Atteint ce jour-là : 98,1 / 98,8 / 97,8 / 91,8.
      thresholds: { statements: 97, lines: 98, functions: 97, branches: 90 },
    },
  },
});
