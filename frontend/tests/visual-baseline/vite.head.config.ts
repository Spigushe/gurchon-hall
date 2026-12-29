import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig, type UserConfig } from "vite";
import base from "../../vite.config";

/**
 * Build « avant » de la comparaison d'images : l'arbre actuel, avec `index.css` et `loans.css` tels
 * qu'au commit `VB_REF` (lus par `git show`, sans toucher aux fichiers). Sortie : `VB_DIR/dist-head`.
 */
const REF = process.env.VB_REF ?? "e5619a1";
const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SHEETS = ["src/index.css", "src/features/loans/loans.css"];

export default defineConfig(() => {
  const config = base as UserConfig;
  return mergeConfig(config, {
    build: { outDir: path.join(process.env.VB_DIR ?? "test-results/visual-css", "dist-head"), emptyOutDir: true },
    plugins: [
      {
        name: "css-from-ref",
        enforce: "pre" as const,
        load(id: string) {
          const sheet = SHEETS.find((candidate) => path.resolve(id) === path.join(FRONTEND, candidate));
          if (!sheet) return null;
          return execFileSync("git", ["show", `${REF}:frontend/${sheet}`], { cwd: FRONTEND, encoding: "utf-8" });
        },
      },
    ],
  });
});
