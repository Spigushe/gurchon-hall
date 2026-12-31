import { t } from "../../../i18n/translate";
import type { LocalDeck } from "../../../offline/vtes";
import { importNotes } from "../import";
import type { CardChange, CardChangeKind, DeckRefreshPlan, DecklistHeader, DecklistMatch, ImportReport } from "../import";

/** Libellés de la mise à jour depuis VDB (Lot 9, D3, écran 4), sans React. */

/** Message de l'action grisée hors connexion (P1) : la mise à jour lit le deck chez VDB. */
export const VDB_REFRESH_OFFLINE_MESSAGE = t("decks.refreshOffline");

/** Refus d'une mise à jour pour un deck archivé (P7), même texte que `DeckNotRefreshableError`. */
export const VDB_REFRESH_ARCHIVED_MESSAGE = t("decks.refreshArchived");

export const CHANGE_KIND_LABELS: Readonly<Record<CardChangeKind, string>> = {
  added: t("decks.changeAdded"),
  increased: t("decks.changeIncreased"),
  decreased: t("decks.changeDecreased"),
  remade: t("decks.changeRemade"),
  removed: t("decks.changeRemoved"),
};

/** Ce qui entre : en proxy, pris à la collection, emprunté, ou un mélange (formulaire de service). */
function incoming(count: number, taken: number, borrowed: number, proxyKey: ProxyKey): string {
  if (taken <= 0 && borrowed <= 0) return t(proxyKey, { count });
  if (borrowed <= 0 && taken >= count) return t("decks.fromCollectionCount", { count });
  const rest = count - taken - borrowed;
  return [
    taken > 0 ? t("decks.fromCollectionShort", { total: taken }) : null,
    borrowed > 0 ? t("decks.borrowedAdjective", { count: borrowed }) : null,
    rest > 0 ? t(proxyKey, { count: rest }) : null,
  ]
    .filter(Boolean)
    .join(", ");
}

type ProxyKey = "decks.proxyCount" | "decks.proxiesAdded";

/** « 3 exemplaires : … » devant une carte ajoutée dont une part seulement n'est plus en proxy. */
function addedDetail(after: number, taken: number, borrowed: number): string {
  const what = incoming(after, taken, borrowed, "decks.proxyCount");
  const real = taken + borrowed;
  return real > 0 && real < after ? t("decks.copiesDetail", { count: after, detail: what }) : what;
}

const DETAILS: Readonly<Record<CardChangeKind, (change: CardChange, taken: number, borrowed: number) => string>> = {
  added: (change, taken, borrowed) => addedDetail(change.after, taken, borrowed),
  increased: (change, taken, borrowed) =>
    `${change.before} → ${change.after}, ${incoming(change.after - change.before, taken, borrowed, "decks.proxiesAdded")}`,
  decreased: (change) => `${change.before} → ${change.after}`,
  // Le message du plan commence par le libellé de la carte, déjà affiché devant.
  remade: (change, taken) => {
    const prefix = t("decks.refreshLabelPrefix", { label: change.label });
    const base = (change.message ?? `${change.before} → ${change.after}`).replace(prefix, "");
    if (taken <= 0) return base;
    return base.endsWith(".")
      ? `${base} ${t("decks.takenBackSentence", { count: taken })}`
      : `${base}, ${t("decks.takenBackClause", { count: taken })}`;
  },
  removed: (change) => t("decks.removedCopies", { count: change.before }),
};

/**
 * Le détail d'un changement : « 2 → 3, 1 proxy ajouté », ou le message d'une
 * carte refaite. `taken` : exemplaires que le formulaire de service prend à la
 * collection pour cette carte (0 par défaut), pour que la liste ne dise pas
 * « 2 proxies » quand le formulaire en sert un. `borrowed` : de même pour les
 * cartes empruntées (D24).
 */
export function changeDetail(change: CardChange, taken = 0, borrowed = 0): string {
  return DETAILS[change.kind](change, taken, borrowed);
}

const noteLines = (text: string | null) => (text ?? "").replace(/\r\n?/g, "\n").trim();

/**
 * The description, alone or under the author line of an import. That line was written in the
 * interface language of the day of the import: only its end, the author's name, is compared.
 */
function holdsVdbNotes(current: string, description: string, author: string): boolean {
  if (current === description) return true;
  if (author === "" || !current.endsWith(`\n\n${description}`)) return false;
  const line = current.slice(0, -description.length).trim();
  return !line.includes("\n") && /:\s*$/.test(line.slice(0, -author.length)) && line.endsWith(author);
}

/**
 * The notes VDB offers for the deck (v2.7.1), as the import writes them (“Author: …”, then
 * the description), or `null` when there is nothing to offer: an empty description on VDB,
 * which never erases the deck's notes, or notes already identical, with or without the author
 * line, whatever its language.
 */
export function vdbNotesProposal(current: string | null, header: DecklistHeader): string | null {
  const description = noteLines(header.description);
  if (description === "") return null;
  if (holdsVdbNotes(noteLines(current), description, noteLines(header.author))) return null;
  return noteLines(importNotes(header, true, ""));
}

/** Without notes the deck has nothing to lose: replacing is preselected. Otherwise it has to be chosen. */
export const replacesNotesByDefault = (current: string | null) => noteLines(current) === "";

/** Notes identical (or nothing to offer), different but kept, or replaced with those from VDB. */
export type NotesOutcome = "same" | "kept" | "replaced";

const EMPTY_PLAN_TEXTS: Readonly<Record<NotesOutcome, string>> = {
  same: t("decks.nothingToUpdateSentence"),
  kept: t("decks.onlyNotesDiffer"),
  replaced: t("decks.onlyNotesReplaced"),
};

/**
 * Ce que la mise à jour fera, en clair, avant d'écrire : le nombre de cartes
 * qui changent, l'autorisation de proxy rendue, les notes remplacées, et ce
 * qui ne bouge pas (P7).
 */
export function refreshEffectText(plan: DeckRefreshPlan, notes: NotesOutcome = "same"): string {
  if (plan.empty) return EMPTY_PLAN_TEXTS[notes];
  const unchanged = t("decks.unchangedCount", { count: plan.unchanged });
  const parts = [t("decks.cardsChange", { count: plan.changes.length, unchanged })];
  if (plan.allowsProxies) parts.push(t("decks.allowsProxiesAgain"));
  parts.push(t("decks.completeIfLegal"));
  parts.push(notes === "replaced" ? t("decks.notesReplaced") : t("decks.unchangedFields"));
  return parts.join(" ");
}

/** Le rapport d'une liste lue chez VDB : seules des cartes inconnues du catalogue peuvent manquer. */
export function refreshReport(match: DecklistMatch): ImportReport {
  return { unreadable: [], unmatched: match.unmatched, deduced: [], assumed: [] };
}

/**
 * Pourquoi l'action « Mettre à jour depuis VDB » est grisée, ou `null` si elle
 * est permise. Elle n'existe que pour un deck lié.
 */
export function refreshBlockedReason(deck: Pick<LocalDeck, "archivedAt">, online: boolean): string | null {
  if (deck.archivedAt !== null) return VDB_REFRESH_ARCHIVED_MESSAGE;
  if (!online) return VDB_REFRESH_OFFLINE_MESSAGE;
  return null;
}
