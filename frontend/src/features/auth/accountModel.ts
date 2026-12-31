import { t } from "../../i18n";

/**
 * Petites règles de l'écran Compte (Lot 12, D1 et D5), en fonctions pures pour
 * être testées sans monter l'écran.
 */

/** Secondes restantes avant la fin d'un 429, arrondies au-dessus ; 0 une fois passé. */
export function secondsLeft(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/** Ce que la confirmation de « Fermer toutes les autres sessions » annonce, pour `count` sessions. */
export function closeOthersCopy(count: number): { short: string; warning: string; confirm: string } {
  return {
    short: t("auth.closeOthersShort", { count }),
    warning: t("auth.closeOthersWarning", { count }),
    confirm: t("auth.closeOthersConfirm", { count }),
  };
}

/** Pied de l'écran : « Application 1.1.0 · Serveur 1.1.0 », le serveur omis s'il n'a pas répondu. */
export function versionsLine(appVersion: string, serverVersion: string | null): string {
  return serverVersion
    ? t("auth.versions", { app: appVersion, server: serverVersion })
    : t("auth.versionsApp", { app: appVersion });
}

export interface QueueState {
  online: boolean;
  pending: number;
  rejected: number;
}

/**
 * Méta de la ligne « Synchronisation » du compte (A11) : l'état de la file,
 * lu par `useSyncStatus`. Les refus passent devant (ce sont eux qu'il faut
 * corriger), puis l'attente, puis « hors ligne » quand rien n'attend.
 */
export function syncRowMeta({ online, pending, rejected }: QueueState): string {
  const parts: string[] = [];
  if (rejected > 0) parts.push(t("common.rejectedCount", { count: rejected }));
  if (pending > 0) parts.push(t("auth.queuePending", { count: pending }));
  if (!online) parts.push(t("common.offlineLower"));
  return parts.length > 0 ? parts.join(" · ") : t("auth.queueUpToDate");
}

/** Avertissement de l'export quand des saisies n'ont pas encore atteint le serveur (P3). */
export function unsyncedExportWarning(pending: number): string | null {
  if (pending <= 0) return null;
  return t("auth.exportUnsynced", { count: pending });
}
