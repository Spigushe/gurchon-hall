import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

/**
 * Nom et icônes de l'application, distincts sur le staging pour ne pas confondre
 * les deux PWA installées. Le playbook pose `VITE_APP_ENV=staging` au build du
 * staging (`ops/gurchon_hall.yml`) ; sans elle, tout reste celui de la production.
 */
const PRODUCTION = {
  name: "Gurchon Hall: VTES collection, decks and results",
  shortName: "Gurchon Hall",
  icon192: "pwa-192.png",
  icon512: "pwa-512.png",
  maskable: "pwa-maskable-512.png",
  apple: "apple-touch-icon.png",
};

const STAGING: typeof PRODUCTION = {
  name: "STAGING Gurchon Hall",
  shortName: "GH Staging",
  icon192: "pwa-staging-192.png",
  icon512: "pwa-staging-512.png",
  maskable: "pwa-staging-maskable-512.png",
  apple: "apple-touch-icon-staging.png",
};

export const appIdentity = (staging: boolean): typeof PRODUCTION => (staging ? STAGING : PRODUCTION);

/** Titre, icônes de la page et fichiers d'icônes du staging ; hors de `public/`, ils n'alourdissent pas la production. */
export function stagingIdentity(): Plugin {
  return {
    name: "gurchon-staging-identity",
    apply: "build",
    transformIndexHtml: (html) =>
      html
        .replace(`<title>${PRODUCTION.name}</title>`, `<title>${STAGING.name}</title>`)
        .replace(`/${PRODUCTION.icon192}`, `/${STAGING.icon192}`)
        .replace(`/${PRODUCTION.apple}`, `/${STAGING.apple}`),
    generateBundle() {
      for (const fileName of [STAGING.icon192, STAGING.icon512, STAGING.maskable, STAGING.apple]) {
        const source = readFileSync(new URL(`./src/assets/staging/${fileName}`, import.meta.url));
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}
