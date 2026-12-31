import type { LocalDeck } from "../../offline/vtes";
import type { LegalityOutcome } from "./useDeckLegality";
import { t } from "../../i18n/translate";

export type LegalityTagKind = "legal" | "illegal" | "unknown";

/**
 * Libellé de la pastille de légalité (v1.2.2, A2) : « Légal » ou « Illégal »,
 * sans motif — les motifs se lisent dans le détail, au survol ou au toucher.
 * Les états sans verdict gardent leur libellé : ce ne sont pas des verdicts.
 */
export function legalityTag(
  deck: Pick<LocalDeck, "id">,
  online: boolean,
  outcome: LegalityOutcome | null,
): { kind: LegalityTagKind; label: string } {
  if (deck.id === null) return { kind: "unknown", label: t("decks.tagPending") };
  if (!online) return { kind: "unknown", label: t("decks.tagOffline") };
  if (outcome === null) return { kind: "unknown", label: t("decks.tagLoading") };
  if (outcome.kind === "error") return { kind: "unknown", label: t("decks.tagUnavailable") };
  return outcome.legality.is_legal
    ? { kind: "legal", label: t("decks.tagLegal") }
    : { kind: "illegal", label: t("decks.tagIllegal") };
}
