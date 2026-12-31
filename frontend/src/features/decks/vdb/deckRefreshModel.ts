import { plural } from "../../../labels";
import type { LocalDeck } from "../../../offline/vtes";
import { importNotes } from "../import";
import type { CardChange, CardChangeKind, DeckRefreshPlan, DecklistHeader, DecklistMatch, ImportReport } from "../import";

/** Libellés de la mise à jour depuis VDB (Lot 9, D3, écran 4), sans React. */

/** Message de l'action grisée hors connexion (P1) : la mise à jour lit le deck chez VDB. */
export const VDB_REFRESH_OFFLINE_MESSAGE =
  "La mise à jour depuis VDB demande le réseau. Hors connexion, le deck reste tel quel.";

/** Refus d'une mise à jour pour un deck archivé (P7), même texte que `DeckNotRefreshableError`. */
export const VDB_REFRESH_ARCHIVED_MESSAGE = "Désarchivez le deck pour le mettre à jour.";

export const CHANGE_KIND_LABELS: Readonly<Record<CardChangeKind, string>> = {
  added: "Ajoutée",
  increased: "Augmentée",
  decreased: "Diminuée",
  remade: "Refaite en proxy",
  removed: "Retirée",
};

/** Ce qui entre : en proxy, pris à la collection, emprunté, ou un mélange (formulaire de service). */
function incoming(count: number, taken: number, borrowed: number, proxyWords: [string, string]): string {
  if (taken <= 0 && borrowed <= 0) return plural(count, ...proxyWords);
  if (borrowed <= 0 && taken >= count) return `${plural(count, "exemplaire")} de la collection`;
  const rest = count - taken - borrowed;
  return [
    taken > 0 ? `${taken} de la collection` : null,
    borrowed > 0 ? plural(borrowed, "empruntée", "empruntées") : null,
    rest > 0 ? plural(rest, ...proxyWords) : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** « 3 exemplaires : … » devant une carte ajoutée dont une part seulement n'est plus en proxy. */
function addedDetail(after: number, taken: number, borrowed: number): string {
  const what = incoming(after, taken, borrowed, ["proxy", "proxies"]);
  const real = taken + borrowed;
  return real > 0 && real < after ? `${plural(after, "exemplaire")} : ${what}` : what;
}

const DETAILS: Readonly<Record<CardChangeKind, (change: CardChange, taken: number, borrowed: number) => string>> = {
  added: (change, taken, borrowed) => addedDetail(change.after, taken, borrowed),
  increased: (change, taken, borrowed) =>
    `${change.before} → ${change.after}, ${incoming(change.after - change.before, taken, borrowed, ["proxy ajouté", "proxies ajoutés"])}`,
  decreased: (change) => `${change.before} → ${change.after}`,
  // Le message du plan commence par le libellé de la carte, déjà affiché devant.
  remade: (change, taken) => {
    const base = (change.message ?? `${change.before} → ${change.after}`).replace(`${change.label} : `, "");
    if (taken <= 0) return base;
    const back = `${plural(taken, "exemplaire repris", "exemplaires repris")} à la collection`;
    return base.endsWith(".") ? `${base} ${back[0].toUpperCase()}${back.slice(1)}.` : `${base}, ${back}`;
  },
  removed: (change) => `${plural(change.before, "exemplaire retiré", "exemplaires retirés")}`,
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
 * Les notes que VDB propose pour le deck (v2.7.1), telles que l'import les écrit
 * (« Auteur : … » puis la description), ou `null` s'il n'y a rien à proposer :
 * description vide chez VDB, qui n'efface jamais les notes du deck, ou notes déjà
 * identiques, avec ou sans la ligne d'auteur.
 */
export function vdbNotesProposal(current: string | null, header: DecklistHeader): string | null {
  const description = noteLines(header.description);
  if (description === "") return null;
  const proposed = noteLines(importNotes(header, true, ""));
  return [proposed, description].includes(noteLines(current)) ? null : proposed;
}

/** Sans notes, le deck n'a rien à perdre : le remplacement est présélectionné. Sinon, il se choisit. */
export const replacesNotesByDefault = (current: string | null) => noteLines(current) === "";

/** Notes identiques (ou rien à proposer), différentes mais gardées, ou remplacées par celles de VDB. */
export type NotesOutcome = "same" | "kept" | "replaced";

const EMPTY_PLAN_TEXTS: Readonly<Record<NotesOutcome, string>> = {
  same: "Rien à mettre à jour : le deck a déjà la liste de VDB.",
  kept: "Le deck a déjà la liste de VDB. Seules les notes diffèrent.",
  replaced:
    "Le deck a déjà la liste de VDB. Ses notes seront remplacées par celles de VDB. Nom, archétype et versions jouées ne changent pas.",
};

/**
 * Ce que la mise à jour fera, en clair, avant d'écrire : le nombre de cartes
 * qui changent, l'autorisation de proxy rendue, les notes remplacées, et ce
 * qui ne bouge pas (P7).
 */
export function refreshEffectText(plan: DeckRefreshPlan, notes: NotesOutcome = "same"): string {
  if (plan.empty) return EMPTY_PLAN_TEXTS[notes];
  const parts = [
    `${plural(plan.changes.length, "carte change", "cartes changent")}, ${plural(plan.unchanged, "inchangée", "inchangées")}.`,
  ];
  if (plan.allowsProxies) parts.push("Il autorisera de nouveau les proxies, que la mise à jour ajoute.");
  parts.push("Le deck sera complet si sa liste est légale et sans proxy.");
  parts.push(
    notes === "replaced"
      ? "Les notes seront remplacées par celles de VDB. Nom, archétype et versions jouées ne changent pas."
      : "Nom, notes, archétype et versions jouées ne changent pas.",
  );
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
