import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig, type UserConfig } from "vite";
import base from "../../vite.config";

/**
 * Build « avant » de la comparaison d'images (`compare-css.mjs`) : l'arbre actuel, avec chaque
 * feuille `src/**\/*.css` telle qu'au commit `VB_REF` (lue par `git show`, sans toucher aux
 * fichiers). Une feuille absente de ce commit se lit vide.
 */
const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const git = (...args: string[]) => execFileSync("git", args, { cwd: FRONTEND, encoding: "utf-8" });

export default defineConfig(() => {
  const ref = process.env.VB_REF;
  if (!ref) throw new Error("VB_REF est obligatoire : le commit dont le CSS sert d'« avant ».");
  // Relevé une fois : une référence inconnue échoue ici au lieu de donner des feuilles vides.
  const inRef = new Set(git("ls-tree", "-r", "--name-only", ref, "--", "src").split("\n"));

  return mergeConfig(base as UserConfig, {
    plugins: [
      {
        name: "css-from-ref",
        enforce: "pre" as const,
        load(id: string) {
          const sheet = path.relative(FRONTEND, path.resolve(id.split("?")[0])).replaceAll("\\", "/");
          if (!sheet.startsWith("src/") || !sheet.endsWith(".css")) return null;
          const found = inRef.has(sheet);
          console.log(`\n${sheet} : ${found ? `lue à ${ref}` : `absente de ${ref}, lue vide`}`);
          return found ? git("show", `${ref}:./${sheet}`) : "";
        },
      },
    ],
  });
});
