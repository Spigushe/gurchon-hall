import { cardLegality, type SearchableCard } from "../../offline/vtes";
import { formatDate } from "../../i18n/format";
import { t } from "../../i18n/translate";

/** Libellés de la fiche et des lignes de Chercher (D1c), hors composants. */

export { costLabel } from "../../components/glyphs/glyphs";

const legalDate = (iso: string) =>
  formatDate(new Date(`${iso}T00:00:00Z`), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

export type LegalityKind = "legal" | "banned" | "soon" | "unknown";

/** Légalité du jour d'une carte, en clair ; « inconnue » sans détails (miroir incomplet). */
export function legalityText(item: SearchableCard, on: string): { label: string; kind: LegalityKind } {
  if (!item.details) return { label: t("search.cardLegalityUnknown"), kind: "unknown" };
  const legality = cardLegality(item.details.bannedOn, item.details.legalFrom, on);
  if (legality.banned) return { label: t("search.cardBanned"), kind: "banned" };
  if (legality.notYetLegal) return { label: t("search.cardLegalFrom", { date: legalDate(item.details.legalFrom!) }), kind: "soon" };
  return { label: t("search.cardLegal"), kind: "legal" };
}
