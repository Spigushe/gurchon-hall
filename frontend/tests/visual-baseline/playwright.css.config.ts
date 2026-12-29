import path from "node:path";
import { defineConfig } from "@playwright/test";
import { FRONTEND_DIR, WEB_PORT } from "../e2e-real/support/env";

/**
 * Comparaison d'images de `css-compare.spec.ts`, lancée par `compare-css.mjs` : sert le build
 * désigné par `VB_DIST` et écrit références et différences sous `VB_DIR`.
 */
const BASE_URL = `http://localhost:${WEB_PORT}`;
const WORK = process.env.VB_DIR ?? path.join(FRONTEND_DIR, "test-results", "visual-css");

export default defineConfig({
  testDir: ".",
  testMatch: "css-compare.spec.ts",
  outputDir: path.join(WORK, "diff"),
  snapshotPathTemplate: path.join(WORK, "reference", "{arg}{ext}"),
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  webServer: {
    command: `npm run preview -- --outDir "${process.env.VB_DIST ?? "dist-real"}" --port ${WEB_PORT} --strictPort`,
    cwd: FRONTEND_DIR,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
