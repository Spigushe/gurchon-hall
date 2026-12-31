import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "./index.css";
import { preloadGlyphFonts } from "./components/glyphs/preloadGlyphFonts";
import { Root } from "./app/Root";
import { installGameLinkCapture } from "./features/games/gameLinkCapture";
import { requestPersistentStorage } from "./offline/core/storage";
import { apiClient } from "./api-client/client";
import { readServerVersion } from "./features/auth/accountApi";
import { appUpdateStore } from "./offline/core/appUpdate";
import { fetchReleaseNotes } from "./offline/releaseNotes";
import { registerServiceWorker } from "./offline/registerServiceWorker";

// Lot 13 (C1) : `Root` aiguille `#/liste/<jeton>` vers la page publique, sans
// `AuthGate` (donc sans session, base ni moteur de sync) ; tout autre hash passe
// par `AuthGate`, comme avant.
//
// Couche offline (Lot 3) et comptes (Lot 6) : `AuthGate` décide, avant tout,
// s'il existe un compte connu sur cet appareil, ouvre le runtime offline (base
// IndexedDB, file d'écritures, rejeu vers `POST /sync`) du bon compte le cas
// échéant, et affiche le mur de connexion sinon. Rien ici n'attend le réseau :
// le premier rendu ne dépend ni de la file ni de l'API (`docs/lots/06-comptes/plan.md`,
// § P3).
// Lot 20 : avant le rendu, pour traiter l'adresse de démarrage et passer devant
// les abonnés de React à `hashchange`.
installGameLinkCapture();

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

// Enregistrement du service worker (PWA / offline). Volontairement effectué
// après le premier render : le rendu de l'app shell ne dépend jamais du SW
// ni du réseau (cf. CLAUDE.md §3). Voir `src/offline/registerServiceWorker.ts`
// pour la stratégie de mise à jour et `vite.config.ts` pour la config du
// plugin (manifest, precache, exclusion des routes API). La version du serveur
// (`/health`) est sondée pour proposer vite une coquille déployée depuis
// l'ouverture de l'onglet (`src/offline/versionProbe.ts`). Les notes de la
// release servie accompagnent la popup « nouvelle version »
// (`src/offline/releaseNotes.ts`).
registerServiceWorker(
  appUpdateStore,
  undefined,
  {
    appVersion: __APP_VERSION__,
    readServerVersion: () => readServerVersion(apiClient),
  },
  () => fetchReleaseNotes({ appVersion: __APP_VERSION__ }),
);

// Popup « nouvelle version » en développement, sans service worker :
// `scripts/run.ps1 dev -UpdateNote` (`src/dev/updateNotesFixture.ts`). Hors
// build : `import.meta.env.DEV` est faux en production, le bloc disparaît.
if (import.meta.env.DEV && import.meta.env.VITE_UPDATE_NOTES_FIXTURE === "1") {
  void import("./dev/updateNotesFixture").then(({ offerUpdateNotesFixture }) =>
    offerUpdateNotesFixture({
      store: appUpdateStore,
      loadNotes: () => fetchReleaseNotes({ appVersion: __APP_VERSION__ }),
    }),
  );
}

// Polices d'icônes chargées d'emblée, pour qu'un écran à icônes ouvert pour
// la première fois hors ligne les ait même sans service worker (`http://` sur
// le réseau local) ; cf. `src/components/glyphs/preloadGlyphFonts.ts`.
void preloadGlyphFonts();

// Stockage persistant (lot Chercher, P14) : sans écran ; le résultat se lit en
// console, et dans le panneau Application de Chrome DevTools (« Storage »).
void requestPersistentStorage().then((result) => {
  console.info(`[offline] stockage persistant : ${result}`);
});
