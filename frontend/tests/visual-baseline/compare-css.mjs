/**
 * Comparaison d'images avant et après une modification du CSS. Construit deux fois le même arbre,
 * avec les feuilles `src/**\/*.css` du commit `VB_REF` (« avant ») puis celles de l'arbre
 * (« après »), capture les écrans de `css-compare.spec.ts` sur le premier build et les compare sur
 * le second. La CI la lance sur chaque pull request (job « Style et débordement ») ; à la main,
 * depuis `frontend/`, en PowerShell (le back doit être installé, et Chromium de Playwright) :
 *
 *     $env:VB_REF = "main"                  # obligatoire : le commit du CSS « avant »
 *     $env:VB_DIR = "<dossier de travail>"  # facultatif : test-results/visual-css
 *     npm run test:visual
 *
 * Les images qui diffèrent sont dans `VB_DIR/images` (`-avant`, `-apres`, `-difference`) et le
 * tableau s'affiche à la fin (en CI, dans le résumé du job). Le script rend 0 même avec des
 * différences, sauf si `VB_BLOCKING=true` ; il échoue si un build ou le parcours casse.
 *
 * Hors de portée : seul le CSS change d'un côté à l'autre, le TSX et le back sont ceux de l'arbre.
 * Un changement de mise en page venu du TSX ne se voit donc pas, et un écran qui n'existe
 * qu'« après » (ou un parcours que le CSS d'« avant » rend impraticable) fait échouer le côté
 * « avant ». Une feuille renommée se lit vide « avant » : ses écrans ressortent tous.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "../..");
const WORK = path.resolve(FRONTEND, process.env.VB_DIR || "test-results/visual-css");
const REF = process.env.VB_REF;
if (!REF) {
  console.error("VB_REF est obligatoire : le commit dont le CSS sert d'« avant ».");
  process.exit(2);
}

/** Écrit dans la sortie et, en CI, dans le résumé du job. */
function report(text) {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

/** Lance un outil de `node_modules` avec ce node, sans passer par un shell. */
function run(step, tool, args, env = {}) {
  console.log(`\n== ${step}`);
  const { status } = spawnSync(process.execPath, [path.join(FRONTEND, "node_modules", tool), ...args], {
    cwd: FRONTEND,
    stdio: "inherit",
    env: { ...process.env, VB_DIR: WORK, ...env },
  });
  if (status !== 0) {
    report(`## Comparaison d'images du CSS\n\nÉchec de l'étape « ${step} » : aucune comparaison.`);
    process.exit(status ?? 1);
  }
}

const build = (side, config) =>
  run(`build « ${side} »`, "vite/bin/vite.js", ["build", "--mode", "e2e", ...config, "--outDir", path.join(WORK, `dist-${side}`), "--emptyOutDir"]);
const capture = (side, step, update) =>
  run(step, "@playwright/test/cli.js", ["test", "--config", path.join(HERE, "playwright.css.config.ts"), `--update-snapshots=${update}`], {
    VB_DIST: path.join(WORK, `dist-${side}`),
  });

const RESULTS = path.join(WORK, "results.jsonl");
for (const leftover of ["reference", "images", "diff", "results.jsonl"]) {
  rmSync(path.join(WORK, leftover), { recursive: true, force: true });
}
build("avant", ["--config", path.join(HERE, "vite.before.config.ts")]);
build("apres", []);
capture("avant", "captures « avant »", "all");
rmSync(RESULTS, { force: true });
capture("apres", "comparaison « après »", "none");

const images = readFileSync(RESULTS, "utf-8").trim().split("\n").map((line) => JSON.parse(line));
const different = images.filter((image) => image.pixels > 0);
const lines = [
  "## Comparaison d'images du CSS",
  "",
  `CSS de \`${REF}\` contre celui de l'arbre : ${different.length} image(s) sur ${images.length} diffèrent.`,
];
if (different.length > 0) {
  lines.push("", "| Écran | Largeur | Pixels différents |", "| --- | ---: | ---: |");
  lines.push(...different.map(({ screen, width, pixels }) => `| ${screen} | ${width} px | ${pixels} |`));
  lines.push("", "Images avant, après et de différence : artefact `comparaison-css`.");
}
report(lines.join("\n"));
if (different.length > 0 && process.env.GITHUB_ACTIONS) {
  console.log(`::warning title=Comparaison d'images du CSS::${different.length} image(s) sur ${images.length} diffèrent (résumé du job et artefact comparaison-css).`);
}
process.exit(different.length > 0 && process.env.VB_BLOCKING === "true" ? 1 : 0);
