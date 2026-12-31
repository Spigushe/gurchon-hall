import { parseVdbUrl } from "../import";

/** Un lien de deck VDB trouvé dans le presse-papiers (Lot 20). */
export interface CopiedVdbLink {
  text: string;
  /** Ce qui reconnaît le lien déjà proposé, sans garder la liste ni son auteur. */
  key: string;
  /** Le deck à lire chez VDB ; nul quand l'adresse porte la liste. */
  vdbDeckId: string | null;
  /** Nom porté par l'adresse, s'il y en a un. */
  name: string | null;
}

/** Au-delà, ce n'est pas une adresse de deck : inutile de l'analyser. */
const MAX_LINK_LENGTH = 20_000;

function hashOf(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

/** Le lien de deck VDB que contient ce texte, ou `null` : tout autre contenu est ignoré. */
export function copiedVdbLinkOf(raw: string): CopiedVdbLink | null {
  const text = raw.trim();
  if (text === "" || text.length > MAX_LINK_LENGTH || /\s/.test(text)) return null;
  const url = parseVdbUrl(text);
  if (url?.kind === "deck") return { text, key: `deck:${url.vdbDeckId}`, vdbDeckId: url.vdbDeckId, name: null };
  if (url?.kind !== "list" || url.decklist.lines.length === 0) return null;
  return { text, key: `list:${hashOf(text)}`, vdbDeckId: null, name: url.decklist.header.name };
}

const SEEN_KEY = "gurchon-hall:vdb-link-seen";

/** Le dernier lien importé ou ignoré : il reste dans le presse-papiers, on ne le repropose pas. */
export function wasSeen(link: CopiedVdbLink): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === link.key;
  } catch {
    return false;
  }
}

export function markSeen(link: CopiedVdbLink): void {
  try {
    window.localStorage.setItem(SEEN_KEY, link.key);
  } catch {
    // Sans stockage, le lien pourra être proposé de nouveau.
  }
}

/** Demande d'ouvrir l'import sur ce texte, faite hors de `CopiedVdbLinkIntake`. */
export const VDB_IMPORT_EVENT = "gurchon-hall:vdb-import";

export function requestVdbImport(text: string): void {
  window.dispatchEvent(new CustomEvent<string>(VDB_IMPORT_EVENT, { detail: text }));
}

/** Une seule demande d'autorisation par ouverture de l'application. */
let asked = false;

/** Pour les tests : repart d'une application qui vient de s'ouvrir. */
export function resetClipboardAsk(): void {
  asked = false;
}

/**
 * Le lien copié ne peut pas être proposé de lui-même sur cet appareil : le navigateur ne
 * connaît pas l'autorisation de lire le presse-papiers (Safari, Firefox), ou le joueur l'a
 * refusée. Le bouton « Coller un lien VDB » n'est utile que là (v2.7.1).
 */
export async function clipboardNeedsGesture(): Promise<boolean> {
  try {
    const { state } = await navigator.permissions.query({ name: "clipboard-read" as PermissionName });
    return state === "denied";
  } catch {
    return true;
  }
}

/**
 * Lit le presse-papiers sans geste du joueur. Chrome et Edge le permettent, après
 * une demande d'autorisation ; les navigateurs qui ne connaissent pas cette
 * autorisation (Safari, Firefox) exigent un geste et ne sont pas sollicités.
 */
export async function readClipboardQuietly(): Promise<string | null> {
  try {
    if (!document.hasFocus()) return null;
    const { state } = await navigator.permissions.query({ name: "clipboard-read" as PermissionName });
    if (state === "denied" || (state === "prompt" && asked)) return null;
    asked = true;
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
