import type { ReleaseNotes } from "./core/appUpdate";

/**
 * Notes de la release servie, pour la popup « nouvelle version ».
 *
 * Au déploiement de production, le playbook (`ops/`, rôle `react_frontend`)
 * lit la release GitHub déployée et écrit son contenu dans
 * `release-notes.json`, à la racine du build. Le fichier n'entre pas dans le
 * precache (`globPatterns` de `vite.config.ts` ne prend pas le JSON) : lu par
 * l'ancienne coquille quand une nouvelle version attend, il vient du serveur,
 * donc décrit la version qui va s'installer.
 *
 * Tout échec rend `null` : réseau coupé, délai dépassé, fichier absent (en
 * développement, sur le staging qui déploie une branche, le serveur rend
 * `index.html` à la place), contenu inattendu, ou notes de la version qui
 * tourne déjà (retour arrière). La popup s'affiche alors sans les notes.
 *
 * Générique : ni domaine VtES, ni client d'API.
 */

export const RELEASE_NOTES_URL = "/release-notes.json";
export const RELEASE_NOTES_TIMEOUT_MS = 5_000;

export type FetchReleaseNotesOptions = {
  /** Version de la coquille qui tourne (`__APP_VERSION__`). */
  appVersion: string;
  url?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

/** Lit les notes de la release servie ; `null` si elles manquent ou ne valent rien. */
export async function fetchReleaseNotes(options: FetchReleaseNotesOptions): Promise<ReleaseNotes | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? RELEASE_NOTES_TIMEOUT_MS);
  try {
    const response = await fetchImpl(options.url ?? RELEASE_NOTES_URL, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return parseReleaseNotes(await response.json(), options.appVersion);
  } catch (error) {
    console.info("[pwa] notes de version indisponibles", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Valide le contenu de `release-notes.json` (fonction pure). `null` si un champ
 * obligatoire manque, si le corps est vide, ou si les notes décrivent la
 * version qui tourne déjà.
 */
export function parseReleaseNotes(value: unknown, appVersion: string): ReleaseNotes | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const { tag, body } = record;
  if (typeof tag !== "string" || typeof body !== "string") return null;
  if (tag.trim() === "" || body.trim() === "") return null;
  if (versionOfTag(tag) === versionOfTag(appVersion)) return null;
  return {
    tag: tag.trim(),
    name: optionalString(record.name),
    publishedAt: optionalString(record.published_at),
    body,
  };
}

/** `v2.1.0` → `2.1.0` ; une étiquette sans `v` reste telle quelle. */
export function versionOfTag(tag: string): string {
  return tag.trim().replace(/^v(?=\d)/i, "");
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
