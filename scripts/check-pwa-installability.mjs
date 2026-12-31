#!/usr/bin/env node
/**
 * Checks the real PWA installability criteria of a front end build
 * (`frontend/dist`), and optionally of a live deployment.
 *
 * Reminder (see CLAUDE.md §3, §8, skill ci-cd-deploiement): the "PWA" category
 * of Lighthouse was removed in v12, so there is no "PWA score" to aim for. This
 * script does not rely on Lighthouse: it checks the known installability criteria
 * directly (valid manifest, icons present at the right sizes, service worker
 * generated, HTTPS for a live deployment outside localhost).
 *
 * Usage:
 *   node scripts/check-pwa-installability.mjs
 *     Checks frontend/dist (local build, which must exist: run
 *     `npm run build` in frontend/ first).
 *
 *   node scripts/check-pwa-installability.mjs --dist <path>
 *     Checks another build directory.
 *
 *   node scripts/check-pwa-installability.mjs --url https://example.tld
 *     Also checks, on a reachable deployment, the protocol (HTTPS outside
 *     localhost) and that the page, the manifest and the service worker can be
 *     reached. Can be combined with --dist or used alone.
 *
 * Limits: this script checks files and, with --url, network access. It does not
 * replace a check in a real browser (Application panel of Chrome DevTools: actual
 * registration of the service worker, installation test on a phone). Those remain
 * manual.
 */

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const args = { dist: path.join(REPO_ROOT, "frontend", "dist"), url: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dist") {
      args.dist = path.resolve(argv[++i]);
    } else if (argv[i] === "--url") {
      args.url = argv[++i];
    } else if (argv[i] === "--help" || argv[i] === "-h") {
      args.help = true;
    }
  }
  return args;
}

const REQUIRED_MANIFEST_FIELDS = ["name", "short_name", "start_url", "display", "icons"];
const INSTALLABLE_DISPLAY_MODES = new Set(["standalone", "fullscreen", "minimal-ui"]);
// Sizes browsers (Chrome/Android) commonly require before offering the
// installation: at least one icon >= 192 and one >= 512.
const REQUIRED_MIN_ICON_SIZES = [192, 512];

let failed = false;
const ok = (msg) => console.log(`  [OK]      ${msg}`);
const fail = (msg) => {
  failed = true;
  console.error(`  [FAILED]  ${msg}`);
};
const warn = (msg) => console.warn(`  [NOTE]    ${msg}`);

function readPngDimensions(filePath) {
  const buf = readFileSync(filePath);
  const isPng =
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  if (!isPng) return null;
  // PNG signature (8 bytes) + length of the IHDR chunk (4 bytes) + "IHDR" type
  // (4 bytes) = offset 16. Width and height: two consecutive big-endian 32-bit
  // integers. No external dependency needed.
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function findManifestPath(distDir) {
  for (const name of ["manifest.webmanifest", "manifest.json"]) {
    const p = path.join(distDir, name);
    if (existsSync(p)) return p;
  }
  return null;
}

function findServiceWorkerPath(distDir) {
  // The file name depends on the vite-plugin-pwa configuration (registerType,
  // injectManifest vs generateSW…); both usual outputs are covered.
  for (const name of ["sw.js", "registerSW.js"]) {
    const p = path.join(distDir, name);
    if (existsSync(p)) return p;
  }
  return null;
}

function checkBuildOutput(distDir) {
  console.log(`Checking the build: ${distDir}`);

  if (!existsSync(distDir)) {
    fail(`Build directory not found (${distDir}): run 'npm run build' in frontend/ before this check.`);
    return;
  }

  const indexPath = path.join(distDir, "index.html");
  if (!existsSync(indexPath)) {
    fail("index.html missing from the build.");
  } else {
    ok("index.html present.");
    const html = readFileSync(indexPath, "utf-8");
    if (!/<link[^>]+rel=["']manifest["']/.test(html)) {
      fail('index.html has no <link rel="manifest">.');
    } else {
      ok("index.html links to the manifest.");
    }
  }

  const manifestPath = findManifestPath(distDir);
  if (!manifestPath) {
    fail("No manifest.webmanifest (or manifest.json) found in the build.");
    return;
  }
  ok(`Manifest found: ${path.relative(distDir, manifestPath)}`);

  let manifest = null;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
  } catch (e) {
    fail(`Manifest unreadable (invalid JSON): ${e.message}`);
  }

  if (manifest) {
    for (const field of REQUIRED_MANIFEST_FIELDS) {
      if (manifest[field] === undefined || manifest[field] === null) {
        fail(`Required manifest field missing: "${field}".`);
      } else {
        ok(`Manifest field present: "${field}".`);
      }
    }

    if (manifest.display && !INSTALLABLE_DISPLAY_MODES.has(manifest.display)) {
      warn(
        `display="${manifest.display}" is not a mode that allows installation ` +
          "(expected: standalone, fullscreen or minimal-ui).",
      );
    }

    const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
    if (icons.length === 0) {
      fail("The manifest declares no icon.");
    }

    const validSizes = new Set();
    for (const icon of icons) {
      if (!icon.src) {
        fail('Manifest icon without a "src" field.');
        continue;
      }
      const iconPath = path.join(distDir, icon.src);
      if (!existsSync(iconPath)) {
        fail(`Declared icon not found in the build: ${icon.src}`);
        continue;
      }
      const dims = readPngDimensions(iconPath);
      if (!dims) {
        warn(`Icon ${icon.src}: not recognised as PNG (dimensions not checked).`);
        continue;
      }
      const [declW, declH] = (icon.sizes || "").split("x").map(Number);
      if (declW && declH && (declW !== dims.width || declH !== dims.height)) {
        fail(
          `Icon ${icon.src}: declared size ${icon.sizes} but the file is ${dims.width}x${dims.height}.`,
        );
      } else {
        ok(`Icon ${icon.src}: ${dims.width}x${dims.height}, as the manifest says.`);
        validSizes.add(dims.width);
      }
    }

    for (const required of REQUIRED_MIN_ICON_SIZES) {
      if (!validSizes.has(required)) {
        fail(
          `No valid icon of size ${required}x${required} ` +
            "(Chrome/Android requires it before offering the installation).",
        );
      } else {
        ok(`Icon of size ${required}x${required} present and valid.`);
      }
    }

    const hasMaskable = icons.some((i) => (i.purpose || "").includes("maskable"));
    if (!hasMaskable) {
      warn(
        'No "maskable" icon declared (recommended to look right on Android, not strictly blocking).',
      );
    } else {
      ok("Maskable icon present.");
    }
  }

  const swPath = findServiceWorkerPath(distDir);
  if (!swPath) {
    fail("No service worker generated in the build (sw.js missing).");
  } else {
    ok(`Service worker generated: ${path.relative(distDir, swPath)}`);
  }
}

async function checkLiveDeployment(url) {
  console.log(`\nChecking online: ${url}`);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    fail(`Invalid URL: ${url}`);
    return;
  }

  const isLocalhost = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !isLocalhost) {
    fail(
      `Non-HTTPS URL (${parsed.protocol}) on a non-local host: PWA installation is blocked outside localhost.`,
    );
  } else {
    ok(`Protocol ${parsed.protocol} accepted (${isLocalhost ? "localhost" : "HTTPS"}).`);
  }

  const targets = [
    ["Main page", url],
    ["Manifest", new URL("/manifest.webmanifest", url).toString()],
    ["Service worker", new URL("/sw.js", url).toString()],
  ];
  for (const [label, target] of targets) {
    try {
      const res = await fetch(target);
      if (!res.ok) {
        fail(`${label} cannot be reached online (${target}, status ${res.status}).`);
      } else {
        ok(`${label} reachable online (${target}).`);
      }
    } catch (e) {
      fail(`${label} cannot be reached online (${target}): ${e.message}`);
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      "Usage: node scripts/check-pwa-installability.mjs [--dist <path>] [--url <https://...>]",
    );
    return;
  }

  checkBuildOutput(args.dist);
  if (args.url) {
    await checkLiveDeployment(args.url);
  }

  console.log("");
  if (failed) {
    console.error("Installability check: FAILED (see details above).");
    process.exitCode = 1;
  } else {
    console.log("Installability check: OK on the criteria that can be automated.");
    console.log(
      "Left to check by hand (Application panel of Chrome DevTools, and an installation\n" +
        "test on a phone): actual registration of the service worker in a real browser,\n" +
        "offline behaviour after the first load, installation prompt.",
    );
  }
}

main();
