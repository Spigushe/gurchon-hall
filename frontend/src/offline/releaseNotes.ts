import type { ReleaseEntry, ReleaseNotes } from "./core/appUpdate";

/**
 * Notes des releases servies, pour la popup « nouvelle version » et le journal
 * des versions.
 *
 * Au déploiement de production, le playbook (`ops/`, rôle `react_frontend`)
 * lit les releases GitHub publiées jusqu'à celle qu'il déploie et les écrit
 * dans `release-notes.json`, à la racine du build. Le fichier n'entre pas dans
 * le precache (`globPatterns` de `vite.config.ts` ne prend pas le JSON) : lu
 * par l'ancienne coquille quand une nouvelle version attend, il vient du
 * serveur, donc décrit la version qui va s'installer.
 *
 * Format : les champs `tag`, `name`, `published_at`, `body` de la release
 * déployée (seuls lus par les coquilles v2.5.0), et `releases`, la liste des
 * mêmes objets, la release déployée en tête. Un fichier sans `releases` se lit
 * comme une liste d'une release.
 *
 * Il peut manquer : réseau coupé, délai dépassé, en développement ou sur le
 * staging qui déploie une branche (le serveur rend `index.html` à la place),
 * ou lecture de GitHub ratée au déploiement. La popup s'affiche alors sans
 * notes. La dernière copie lue reste sur l'appareil (`localStorage`, contenu
 * public, sans lien avec un compte) pour le journal hors ligne.
 *
 * Générique : ni domaine VtES, ni client d'API.
 */

export const RELEASE_NOTES_URL = "/release-notes.json";
export const RELEASE_NOTES_TIMEOUT_MS = 5_000;
export const RELEASE_NOTES_COPY_KEY = "gurchon:release-notes";

export type ReadReleaseNotesOptions = {
  url?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export type FetchReleaseNotesOptions = ReadReleaseNotesOptions & {
  /** Version de la coquille qui tourne (`__APP_VERSION__`). */
  appVersion: string;
};

/** `network` : rien n'est revenu du serveur ; `missing` : il n'a pas rendu de notes. */
export type ReleaseReadFailure = "network" | "missing";

export type ReleaseJournal = {
  /** De la plus récente à la plus ancienne ; la dernière copie lue si la lecture échoue. */
  releases: ReleaseEntry[];
  failure: ReleaseReadFailure | null;
};

type ReadResult = { value: unknown; failure: null } | { value: null; failure: ReleaseReadFailure };

/** Lit `release-notes.json` sur le serveur et en garde une copie s'il contient des releases. */
async function readDocument(options: ReadReleaseNotesOptions): Promise<ReadResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? RELEASE_NOTES_TIMEOUT_MS);
  let response: Response | null = null;
  try {
    response = await fetchImpl(options.url ?? RELEASE_NOTES_URL, { cache: "no-store", signal: controller.signal });
    if (!response.ok) return { value: null, failure: "missing" };
    const value: unknown = await response.json();
    if (parseReleaseEntries(value).length === 0) return { value: null, failure: "missing" };
    saveCopy(value);
    return { value, failure: null };
  } catch (error) {
    console.info("[pwa] notes de version indisponibles", error);
    return { value: null, failure: response ? "missing" : "network" };
  } finally {
    clearTimeout(timer);
  }
}

/** Les notes de la version qui attend ; `null` si elles manquent ou n'apportent rien. */
export async function fetchReleaseNotes(options: FetchReleaseNotesOptions): Promise<ReleaseNotes | null> {
  const { value } = await readDocument(options);
  return parseReleaseNotes(value, options.appVersion);
}

/** Toutes les releases, lues sur le serveur ou, à défaut, dans la copie de l'appareil. */
export async function loadReleaseJournal(options: ReadReleaseNotesOptions = {}): Promise<ReleaseJournal> {
  const { value, failure } = await readDocument(options);
  return { releases: failure ? readCopy() : parseReleaseEntries(value), failure };
}

function saveCopy(value: unknown): void {
  try {
    window.localStorage.setItem(RELEASE_NOTES_COPY_KEY, JSON.stringify(value));
  } catch (error) {
    // Stockage refusé ou plein : le journal se lira avec le réseau.
    console.info("[pwa] copie des notes de version non gardée", error);
  }
}

function readCopy(): ReleaseEntry[] {
  try {
    return parseReleaseEntries(JSON.parse(window.localStorage.getItem(RELEASE_NOTES_COPY_KEY) ?? "null"));
  } catch {
    return [];
  }
}

/**
 * Les releases d'un contenu de `release-notes.json` (fonction pure), de la plus
 * récente à la plus ancienne. Une entrée sans étiquette `vX.Y.Z` ou sans corps
 * textuel est ignorée.
 */
export function parseReleaseEntries(value: unknown): ReleaseEntry[] {
  if (!isRecord(value)) return [];
  const list: unknown[] = Array.isArray(value.releases) ? value.releases : [value];
  return list
    .map(releaseEntryOf)
    .filter((entry) => entry !== null)
    .sort((left, right) => compareVersions(right.tag, left.tag));
}

/**
 * Ce que la version qui s'installe apporte à la coquille `appVersion` (fonction
 * pure) : les releases strictement plus récentes que la coquille et au plus
 * égales à celle du fichier, celles au corps vide mises à part. `null` s'il n'y
 * en a aucune, par exemple au retour arrière.
 */
export function parseReleaseNotes(value: unknown, appVersion: string): ReleaseNotes | null {
  if (!isRecord(value) || typeof value.tag !== "string" || !numbersOf(value.tag)) return null;
  const tag = value.tag.trim();
  const releases = parseReleaseEntries(value).filter(
    (release) =>
      compareVersions(release.tag, appVersion) > 0 &&
      compareVersions(release.tag, tag) <= 0 &&
      release.body.trim() !== "",
  );
  return releases.length > 0 ? { tag, releases } : null;
}

/** `v2.1.0` → `2.1.0` ; une étiquette sans `v` reste telle quelle. */
export function versionOfTag(tag: string): string {
  return tag.trim().replace(/^v(?=\d)/i, "");
}

/**
 * Compare deux versions `X.Y.Z` (`v` facultatif) par leurs numéros : négatif si
 * `left` précède `right`, nul à égalité. Un suffixe (`-test`) est ignoré ; un
 * texte qui n'est pas une version vaut `0.0.0`.
 */
export function compareVersions(left: string, right: string): number {
  const a = numbersOf(left) ?? [0, 0, 0];
  const b = numbersOf(right) ?? [0, 0, 0];
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function numbersOf(tag: string): number[] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/i.exec(tag.trim());
  return match ? match.slice(1, 4).map(Number) : null;
}

function releaseEntryOf(value: unknown): ReleaseEntry | null {
  if (!isRecord(value)) return null;
  const { tag, body } = value;
  if (typeof tag !== "string" || typeof body !== "string" || !numbersOf(tag)) return null;
  return {
    tag: tag.trim(),
    name: optionalString(value.name),
    publishedAt: optionalString(value.published_at),
    body,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
