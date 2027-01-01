/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /**
   * URL de base de l'API FastAPI consommée par `src/api-client/client.ts`.
   * Optionnelle : par défaut `http://localhost:8000` (convention de dev,
   * cf. `scripts/dev.ps1` / `scripts/dev.sh`).
   */
  readonly VITE_API_BASE_URL?: string;
  /** `1` : popup « nouvelle version » factice en développement (`src/dev/updateNotesFixture.ts`). */
  readonly VITE_UPDATE_NOTES_FIXTURE?: string;
  /** `staging` on the staging build, set by the playbook (`stagingBuild.ts`). */
  readonly VITE_APP_ENV?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Version de la coquille, injectée au build depuis `package.json` (`vite.config.ts`, Lot 12). */
declare const __APP_VERSION__: string;

/** Folder serving the files that read cards, hash included (`ocrAssets.ts`, Lot 22). */
declare const __OCR_BASE__: string;
