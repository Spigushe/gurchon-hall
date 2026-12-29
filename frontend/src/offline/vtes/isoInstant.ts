/**
 * Un instant ISO en millisecondes. Le serveur rend ses horodatages en UTC **sans**
 * suffixe (`2026-12-27T17:42:11.123`), que `Date.parse` lirait en heure locale ; ceux
 * de l'appareil (`recorded_at`, `playedAt`) portent un `Z`. Sans fuseau, on lit de l'UTC.
 */
export function isoInstant(iso: string): number {
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso);
  return Date.parse(hasZone || !iso.includes("T") ? iso : `${iso}Z`);
}

/** Le plus récent de deux instants ISO ; `null` ne compte pas. */
export function laterIso(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return isoInstant(b) > isoInstant(a) ? b : a;
}
