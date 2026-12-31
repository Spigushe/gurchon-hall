import type { ReleaseEntry, ReleaseNotes } from "../../offline/core/appUpdate";
import type { AppUpdateView } from "../../offline/react";
import { versionOfTag } from "../../offline/releaseNotes";
import { formatDate, t } from "../../i18n";

/** Textes de la popup « nouvelle version » (Lot 12, P5, A11), en fonctions pures. */

type VisibleView = Exclude<AppUpdateView, { kind: "hidden" }>;

/** Phrase affichée à la place des notes quand elles n'ont pas pu être lues. */
export const APP_UPDATE_FALLBACK = t("sync.updateFallback");

/** Titre de la popup : la version quand les notes la donnent. */
export function appUpdateHeading(notes: ReleaseNotes | null): string {
  return notes ? t("sync.updateHeadingVersion", { version: versionOfTag(notes.tag) }) : t("sync.updateHeading");
}

/** Titre du bloc d'une release : son étiquette et sa date de publication. */
export function releaseTitle(release: ReleaseEntry): string {
  const date = release.publishedAt ? new Date(release.publishedAt) : null;
  if (!date || Number.isNaN(date.getTime())) return release.tag;
  return `${release.tag} · ${formatDate(date, { day: "numeric", month: "long", year: "numeric" })}`;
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
  return t("sync.updateWaiting", { count: view.pending });
}

/** Lignes d'indication au-dessus des boutons (fonction pure). */
export function appUpdateHints(view: VisibleView): string[] {
  if (view.kind === "ready") {
    if (view.rejected === 0) return [];
    return [t("sync.updateRejected", { count: view.rejected })];
  }
  const hints: string[] = [];
  if (!view.online) hints.push(t("sync.updateOfflineHint"));
  // A11 : plus de lien vers Synchronisation, l'écran s'ouvre depuis Compte.
  hints.push(t("sync.updateFollowHint"));
  return hints;
}
