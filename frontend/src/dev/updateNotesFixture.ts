import type { AppUpdateStore, ReleaseNotes } from "../offline/core/appUpdate";

/**
 * Fixture de la popup « nouvelle version », pour l'essayer en développement
 * (`scripts/run.ps1 dev -UpdateNote`, ou `scripts/run.sh dev --update-note`).
 *
 * Le serveur de dev n'a pas de service worker : aucune mise à jour ne s'y
 * présente jamais. Le script copie `frontend/dev/release-notes.fixture.json`
 * dans `public/release-notes.json` et pose `VITE_UPDATE_NOTES_FIXTURE=1` ;
 * `bootstrap.tsx` appelle alors ce module, qui lit les notes par le même chemin
 * qu'en production (`fetchReleaseNotes`) et offre une version factice.
 *
 * « Mettre à jour » recharge la page et marque l'onglet comme « à jour »
 * (`sessionStorage`) : la popup ne revient qu'à un nouvel onglet. Pour voir
 * l'état « en attente », couper le réseau (DevTools), faire une saisie, puis
 * ouvrir un nouvel onglet.
 *
 * Jamais dans un build : `bootstrap.tsx` ne l'importe que sous `import.meta.env.DEV`.
 */

export const UPDATE_FIXTURE_APPLIED_KEY = "gurchon:update-notes-fixture-applied";

export type UpdateNotesFixtureDeps = {
  store: AppUpdateStore;
  loadNotes: () => Promise<ReleaseNotes | null>;
  storage?: Pick<Storage, "getItem" | "setItem">;
  reload?: () => void;
};

/** Offre une version factice avec les notes de la fixture ; rien si l'onglet l'a déjà « installée ». */
export async function offerUpdateNotesFixture(deps: UpdateNotesFixtureDeps): Promise<void> {
  const storage = deps.storage ?? window.sessionStorage;
  const reload = deps.reload ?? (() => window.location.reload());
  if (storage.getItem(UPDATE_FIXTURE_APPLIED_KEY) !== null) return;
  const notes = await deps.loadNotes();
  if (!notes) console.warn("[dev] fixture des notes illisible : popup sans notes (public/release-notes.json absent ?)");
  deps.store.offer(async () => {
    storage.setItem(UPDATE_FIXTURE_APPLIED_KEY, "1");
    reload();
  }, notes);
}
