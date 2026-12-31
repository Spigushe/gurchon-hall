/**
 * Dates d'une session, telles que l'écran Compte les écrit (handoff Lot 12,
 * « Règles d'affichage communes ») : sans année (une session dure 90 jours au
 * plus), en jours du calendrier local, jamais en heures.
 *
 * « Utilisé » se lit dans `last_used_at`, que le serveur écrit au plus une fois
 * par jour et rend égal à `created_at` pour une session jamais renouvelée :
 * celle-là n'a « jamais été revue depuis », sauf si elle a été ouverte le jour
 * même. La session courante est utilisée à l'instant, quelle que soit la date
 * notée.
 */

import { formatDate, t } from "../../i18n";

/** « 2 novembre ». */
export function dayMonth(iso: string): string {
  return formatDate(new Date(iso), { day: "numeric", month: "long" });
}

/** Nombre de jours du calendrier local entre deux instants (positif si `to` est après `from`). */
export function calendarDaysBetween(from: Date, to: Date): number {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((end - start) / 86_400_000);
}

export interface SessionDates {
  created_at: string;
  last_used_at: string;
  expires_at: string;
  current: boolean;
}

type LastUse = { kind: "today" } | { kind: "yesterday" } | { kind: "daysAgo"; days: number };

/** `null` for a session never seen again since it was opened. */
function lastUse(session: SessionDates, now: Date): LastUse | null {
  if (session.current) return { kind: "today" };
  const lastUsed = new Date(session.last_used_at);
  const days = Math.max(0, calendarDaysBetween(lastUsed, now));
  if (session.last_used_at === session.created_at && days > 0) return null;
  if (days === 0) return { kind: "today" };
  if (days === 1) return { kind: "yesterday" };
  return { kind: "daysAgo", days };
}

/**
 * Dernière utilisation, sans verbe : « aujourd'hui », « hier », « il y a 3 jours »,
 * ou `null` pour une session jamais revue depuis son ouverture.
 */
export function lastUsedPhrase(session: SessionDates, now: Date): string | null {
  const use = lastUse(session, now);
  if (use === null) return null;
  if (use.kind === "daysAgo") return t("auth.phraseDaysAgo", { count: use.days });
  return t(use.kind === "today" ? "auth.phraseToday" : "auth.phraseYesterday");
}

/** Mobile : « Utilisé aujourd'hui », « Jamais revu depuis ». */
export function usedLine(session: SessionDates, now: Date): string {
  const use = lastUse(session, now);
  if (use === null) return t("auth.neverSeen");
  if (use.kind === "daysAgo") return t("auth.usedDaysAgo", { count: use.days });
  return t(use.kind === "today" ? "auth.usedToday" : "auth.usedYesterday");
}

/** Bureau, colonne « Utilisé » : « Aujourd'hui », « Il y a 3 jours », « Jamais revu depuis ». */
export function usedCell(session: SessionDates, now: Date): string {
  const use = lastUse(session, now);
  if (use === null) return t("auth.neverSeen");
  if (use.kind === "daysAgo") return t("auth.cellDaysAgo", { count: use.days });
  return t(use.kind === "today" ? "auth.cellToday" : "auth.cellYesterday");
}
