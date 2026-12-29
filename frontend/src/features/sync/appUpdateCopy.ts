import type { ReleaseEntry, ReleaseNotes } from "../../offline/core/appUpdate";
import type { AppUpdateView } from "../../offline/react";
import { versionOfTag } from "../../offline/releaseNotes";

/** Textes de la popup « nouvelle version » (Lot 12, P5, A11), en fonctions pures. */

type VisibleView = Exclude<AppUpdateView, { kind: "hidden" }>;

/** Phrase affichée à la place des notes quand elles n'ont pas pu être lues. */
export const APP_UPDATE_FALLBACK = "Une nouvelle version est disponible.";

/** Titre de la popup : la version quand les notes la donnent. */
export function appUpdateHeading(notes: ReleaseNotes | null): string {
  return notes ? `Nouvelle version ${versionOfTag(notes.tag)}` : "Nouvelle version";
}

/** Titre du bloc d'une release : son étiquette et sa date de publication. */
export function releaseTitle(release: ReleaseEntry): string {
  const date = release.publishedAt ? new Date(release.publishedAt) : null;
  if (!date || Number.isNaN(date.getTime())) return release.tag;
  return `${release.tag} · ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`;
}

/** Sous-titre du bloc : le titre de la release, s'il dit autre chose que l'étiquette. */
export function releaseSubtitle(release: ReleaseEntry): string | null {
  if (!release.name) return null;
  return versionOfTag(release.name) === versionOfTag(release.tag) ? null : release.name;
}

/**
 * Phrase qui explique pourquoi « Mettre à jour » attend (état `waiting`) ;
 * rien quand la mise à jour est prête.
 */
export function appUpdateStatus(view: VisibleView): string | null {
  if (view.kind === "ready") return null;
  return view.pending > 1
    ? `Elle s'installera une fois vos ${view.pending} saisies synchronisées.`
    : "Elle s'installera une fois votre saisie synchronisée.";
}

/** Lignes d'indication au-dessus des boutons (fonction pure). */
export function appUpdateHints(view: VisibleView): string[] {
  if (view.kind === "ready") {
    if (view.rejected === 0) return [];
    return [
      view.rejected > 1
        ? `${view.rejected} saisies refusées restent à régler ; elles seront conservées.`
        : "1 saisie refusée reste à régler ; elle sera conservée.",
    ];
  }
  const hints: string[] = [];
  if (!view.online) hints.push("Hors ligne : l'envoi reprendra au retour du réseau.");
  // A11 : plus de lien vers Synchronisation, l'écran s'ouvre depuis Compte.
  hints.push("L'envoi se suit dans Compte › Synchronisation.");
  return hints;
}
