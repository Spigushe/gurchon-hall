import { formatList } from "../../../i18n/format";
import { t } from "../../../i18n/translate";
import type { ImportReport } from "./deckImportPlan";
import type { DecklistMatch, ResolvedLine, UnmatchedReason } from "./matchDecklist";
import type { DecklistFormat } from "./parseDecklist";

/**
 * Libellés de l'écran d'import (Lot 9, D2), en fonctions pures : ce qui a été
 * reconnu (étape 1) et le rapport replié de l'aperçu (étape 2).
 */

export const FORMAT_LABELS: Readonly<Record<DecklistFormat, string>> = {
  text: t("decks.formatText"),
  twd: t("decks.formatTwd"),
  jol: t("decks.formatJol"),
  lackey: t("decks.formatLackey"),
  list: t("decks.formatList"),
  "vdb-url": t("decks.formatVdbUrl"),
  "vdb-api": t("decks.formatVdbApi"),
};

export const UNMATCHED_REASONS: Readonly<Record<UnmatchedReason, string>> = {
  unknown_vekn_id: t("decks.unknownVeknId"),
  unknown_name: t("decks.unknownName"),
  no_such_version: t("decks.noSuchVersion"),
};

/** Exemplaires de crypte et de bibliothèque d'une liste appariée. */
export function matchCounts(match: DecklistMatch): { crypt: number; library: number } {
  let crypt = 0;
  let library = 0;
  for (const { card, quantity } of match.cards) {
    if (card.category === "crypt") crypt += quantity;
    else library += quantity;
  }
  return { crypt, library };
}

/** « Format texte de VDB · 12 cartes de crypte, 90 de bibliothèque · 2 lignes non reconnues ». */
export function recognitionText(format: DecklistFormat, match: DecklistMatch, unreadable: number): string {
  const { crypt, library } = matchCounts(match);
  const missing = match.unmatched.length + unreadable;
  const parts = [
    FORMAT_LABELS[format],
    crypt + library === 0 ? t("decks.noCardRecognized") : t("decks.recognizedCounts", { count: crypt, library }),
  ];
  if (missing > 0) parts.push(t("decks.unrecognizedLines", { count: missing }));
  return parts.join(" · ");
}

export type ReportKind = "unreadable" | "unmatched" | "deduced" | "assumed";

export interface ReportEntry {
  kind: ReportKind;
  line: number;
  text: string;
  message: string;
}

const groupOf = (line: ResolvedLine) => line.card.groupCode ?? "?";
const alternativesOf = (line: ResolvedLine) =>
  formatList(
    line.alternatives.map((card) => `(${card.groupCode ?? "?"})`),
    "disjunction",
  );

/** Les lignes du rapport, toutes sortes confondues, dans l'ordre du texte. */
export function reportEntries(report: ImportReport): ReportEntry[] {
  const entries: ReportEntry[] = [
    ...report.unreadable.map((line) => ({ kind: "unreadable" as const, ...line, message: t("decks.unreadableLine") })),
    ...report.unmatched.map((line) => ({
      kind: "unmatched" as const,
      line: line.line,
      text: line.text,
      message: UNMATCHED_REASONS[line.reason],
    })),
    ...report.deduced.map((line) => ({
      kind: "deduced" as const,
      line: line.line,
      text: line.text,
      message: t("decks.groupDeduced", { group: groupOf(line) }),
    })),
    ...report.assumed.map((line) => ({
      kind: "assumed" as const,
      line: line.line,
      text: line.text,
      message: t("decks.versionAssumed", { group: groupOf(line), others: alternativesOf(line) }),
    })),
  ];
  return entries.sort((a, b) => a.line - b.line);
}

/** « 2 lignes non reconnues · 1 groupe déduit · 1 version supposée » ; `null` si le rapport est vide. */
export function reportSummary(report: ImportReport): string | null {
  const missing = report.unreadable.length + report.unmatched.length;
  const parts = [
    missing > 0 ? t("decks.unrecognizedLines", { count: missing }) : null,
    report.deduced.length > 0 ? t("decks.deducedGroups", { count: report.deduced.length }) : null,
    report.assumed.length > 0 ? t("decks.assumedVersions", { count: report.assumed.length }) : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** « Ligne 12 » d'un texte, « Entrée 3 » d'une adresse ou d'un deck lu chez VDB. */
export function lineWord(format: DecklistFormat): string {
  return format === "vdb-url" || format === "vdb-api" ? t("decks.entryWord") : t("decks.lineWord");
}

/** Le jour local `AAAA-MM-JJ` d'une date. */
export function localDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Message P1 : un lien VDB ne se lit qu'en ligne. */
export const VDB_OFFLINE_MESSAGE = t("decks.vdbOffline");

const VDB_READ_ERRORS: Readonly<Record<number, (detail: string | null, retryAfter: string | null) => string>> = {
  401: () => t("decks.vdbSignInAgain"),
  404: (detail) => detail ?? t("decks.vdbNotFound"),
  422: () => t("decks.vdbBadId"),
  429: (_detail, retryAfter) =>
    retryAfter ? t("decks.vdbTooManySeconds", { seconds: retryAfter }) : t("decks.vdbTooMany"),
  502: (detail) => (detail ? t("decks.vdbReadFailedDetail", { detail }) : t("decks.vdbReadFailed")),
};

/** Message d'un refus de `GET /vdb/decks/{id}` (A7), selon le statut ; `status` nul : serveur injoignable. */
export function vdbReadError(status: number | null, detail: string | null, retryAfter: string | null): string {
  if (status === null) {
    return t("decks.vdbUnreachable");
  }
  const message = VDB_READ_ERRORS[status];
  return message ? message(detail, retryAfter) : t("decks.vdbUnexpected", { status });
}
