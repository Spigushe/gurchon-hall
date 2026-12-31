import { t } from "../../i18n";
import { compareCodeUnits } from "../core/foldText";
import { cardLegality } from "./cardLegality";
import type { CardDetailRow, CardRow } from "./db";

/**
 * Légalité d'un deck à une date (Lot 15, D2), jumelle de `_legality_fields`
 * (`backend/app/services/decks.py`) et de `deck_issues`
 * (`backend/app/services/vtes_rules.py`). Fonction pure, sans Dexie :
 *
 * ```ts
 * deckLegality(lines: Iterable<DeckLegalityLine>, catalog: DeckLegalityCatalog, on: string): DeckLegalityResult
 * ```
 *
 * Cinq règles : crypte d'au moins 12 cartes, bibliothèque de 60 à 90, au plus
 * deux groupes de crypte et consécutifs (« Any » neutre), aucune carte bannie
 * (à partir de `bannedOn`, jour compris), aucune carte pas encore légale
 * (`legalFrom` strictement postérieure à `on`). Les proxies comptent dans les
 * effectifs. Une carte présente sur plusieurs lignes (deux langues, deux
 * extensions) additionne ses quantités mais ne compte qu'une fois pour les
 * groupes et les dates, comme au serveur. Les raisons (`issues`) sont les
 * phrases de `deck_issues`, dans son ordre, libellés compris (`card_label`).
 *
 * Pas de verdict par défaut : si une carte du deck manque au catalogue local,
 * ou n'y a pas ses détails (dates de bannissement et de légalité), le résultat
 * est « indisponible » (`available: false`), jamais « légal », même quand les
 * effectifs suffiraient à condamner le deck.
 *
 * La date est un paramètre (`YYYY-MM-DD`, comparée comme une chaîne) : seul
 * l'appelant lit l'horloge, par `todayUtc()`. Table de cas commune avec le
 * serveur : `backend/tests/fixtures/deck_legality_cases.json` ; une évolution
 * de la règle se fait dans la table et des deux côtés.
 *
 * Le statut « Complet » ou « En préparation » reste celui du serveur (Lot 17) :
 * ce verdict ne sert qu'à l'affichage de l'accueil (Lot 15, D4 et D6).
 */

export const CRYPT_MINIMUM = 12;
export const LIBRARY_MINIMUM = 60;
export const LIBRARY_MAXIMUM = 90;

/** Ce que la règle lit d'une carte du magasin `cards`. */
export type DeckLegalityCard = Pick<CardRow, "id" | "name" | "category" | "groupCode" | "advanced">;
/** Ce qu'elle lit du magasin `cardDetails`. */
export type DeckLegalityDates = Pick<CardDetailRow, "bannedOn" | "legalFrom">;

/**
 * Une carte du catalogue local et ses dates, `null` tant que le miroir des
 * détails ne l'a pas. Même forme que `SearchableCard` (`cardSearch.ts`) : le
 * catalogue de Chercher se passe tel quel.
 */
export interface DeckLegalityCatalogEntry {
  card: DeckLegalityCard;
  details: DeckLegalityDates | null;
}

/** Catalogue local, par identifiant de carte. */
export type DeckLegalityCatalog = ReadonlyMap<number, DeckLegalityCatalogEntry>;

/** Une ligne du deck : carte et quantité (proxies compris), langue et extension ignorées. */
export interface DeckLegalityLine {
  cardId: number;
  quantity: number;
}

/** Verdict rendu, champ pour champ celui de `DeckLegality` côté serveur. */
export interface DeckLegalityVerdict {
  available: true;
  evaluatedOn: string;
  cryptCount: number;
  libraryCount: number;
  /** Groupes distincts de la crypte, croissants, au format « G2 » ; « Any » n'y est pas. */
  cryptGroups: string[];
  /** Cartes bannies à la date, triées par nom, groupe, advanced puis identifiant. */
  bannedCards: DeckLegalityCard[];
  /** Cartes pas encore légales à la date, même ordre. */
  notYetLegalCards: DeckLegalityCard[];
  isLegal: boolean;
  /** Raisons, dans les termes et l'ordre de `deck_issues` ; vide si le deck est légal. */
  issues: string[];
}

/** Verdict impossible : des cartes du deck manquent au catalogue local ou à ses détails. */
export interface DeckLegalityUnavailable {
  available: false;
  evaluatedOn: string;
  /** Identifiants en cause, croissants, sans doublon. */
  missingCardIds: number[];
}

export type DeckLegalityResult = DeckLegalityVerdict | DeckLegalityUnavailable;

/** Numéro de groupe (`"G3"` → 3), `null` si neutre (« Any », absent, inattendu), comme `crypt_group`. */
export function cryptGroupNumber(groupCode: string | null): number | null {
  const match = /^G([0-9]+)$/.exec(groupCode ?? "");
  return match ? Number(match[1]) : null;
}

/**
 * Libellé d'une carte dans les raisons, comme `card_label` du serveur :
 * « Theo Bell (G2, Adv) », « Nom (Adv) » pour un vampire « Any » avancé, le nom
 * seul sinon. Diffère volontairement de `cardLabel` (`labels.ts`), qui écrit
 * « (Any) » : ici, ce sont les mots du serveur.
 */
export function deckCardLabel(card: Pick<DeckLegalityCard, "name" | "groupCode" | "advanced">): string {
  const marks: string[] = [];
  if (card.groupCode && cryptGroupNumber(card.groupCode) !== null) marks.push(card.groupCode);
  if (card.advanced) marks.push("Adv");
  return marks.length > 0 ? `${card.name} (${marks.join(", ")})` : card.name;
}

/** Erreurs sur les groupes de la crypte, comme `group_issues` : au plus deux, consécutifs. */
export function groupIssues(groups: Iterable<number>): string[] {
  const distinct = [...new Set(groups)].sort((a, b) => a - b);
  if (distinct.length <= 1) return [];
  if (distinct.length === 2 && distinct[1] - distinct[0] === 1) return [];
  const names = distinct.map((group) => `G${group}`).join(", ");
  return [t("offline.cryptGroupsIncompatible", { groups: names })];
}

const sortedLabels = (labels: Iterable<string>): string[] => [...new Set(labels)].sort(compareCodeUnits);

function libraryIssue(libraryCount: number): string | null {
  if (libraryCount < LIBRARY_MINIMUM) {
    return t("offline.libraryTooSmall", { count: libraryCount, limit: LIBRARY_MINIMUM });
  }
  if (libraryCount > LIBRARY_MAXIMUM) {
    return t("offline.libraryTooLarge", { count: libraryCount, limit: LIBRARY_MAXIMUM });
  }
  return null;
}

/** Jumelle de `deck_issues` : les raisons pour lesquelles un deck n'est pas légal, vide s'il l'est. */
export function deckIssues(
  cryptCount: number,
  libraryCount: number,
  faults: { cryptGroups?: Iterable<number>; banned?: Iterable<string>; notYetLegal?: Iterable<string> } = {},
): string[] {
  const issues: string[] = [];
  if (cryptCount < CRYPT_MINIMUM) {
    issues.push(t("offline.cryptTooSmall", { count: cryptCount, limit: CRYPT_MINIMUM }));
  }
  issues.push(...groupIssues(faults.cryptGroups ?? []));
  const library = libraryIssue(libraryCount);
  if (library !== null) issues.push(library);
  const banned = sortedLabels(faults.banned ?? []);
  if (banned.length > 0) issues.push(t("offline.bannedCards", { count: banned.length, cards: banned.join(", ") }));
  const early = sortedLabels(faults.notYetLegal ?? []);
  if (early.length > 0) issues.push(t("offline.notYetLegalCards", { count: early.length, cards: early.join(", ") }));
  return issues;
}

/** Ordre des cartes en faute au serveur : nom, groupe (vide en tête), advanced, identifiant. */
function compareFaulty(a: DeckLegalityCard, b: DeckLegalityCard): number {
  return (
    compareCodeUnits(a.name, b.name) ||
    compareCodeUnits(a.groupCode ?? "", b.groupCode ?? "") ||
    Number(a.advanced) - Number(b.advanced) ||
    a.id - b.id
  );
}

interface DatedCard {
  card: DeckLegalityCard;
  details: DeckLegalityDates;
}

/** Les cartes distinctes du deck avec leurs dates, ou les identifiants qui manquent. */
function resolveCards(
  cardIds: Iterable<number>,
  catalog: DeckLegalityCatalog,
): { cards: DatedCard[]; missing: number[] } {
  const cards: DatedCard[] = [];
  const missing: number[] = [];
  for (const id of new Set(cardIds)) {
    const entry = catalog.get(id);
    if (entry?.details) cards.push({ card: entry.card, details: entry.details });
    else missing.push(id);
  }
  return { cards, missing: missing.sort((a, b) => a - b) };
}

function countByCategory(lines: DeckLegalityLine[], cards: DatedCard[]): { crypt: number; library: number } {
  const category = new Map(cards.map(({ card }) => [card.id, card.category]));
  let crypt = 0;
  let library = 0;
  for (const line of lines) {
    if (category.get(line.cardId) === "crypt") crypt += line.quantity;
    else library += line.quantity;
  }
  return { crypt, library };
}

function cryptGroupsOf(cards: DatedCard[]): number[] {
  const numbers = new Set<number>();
  for (const { card } of cards) {
    const number = card.category === "crypt" ? cryptGroupNumber(card.groupCode) : null;
    if (number !== null) numbers.add(number);
  }
  return [...numbers].sort((a, b) => a - b);
}

export function deckLegality(
  lines: Iterable<DeckLegalityLine>,
  catalog: DeckLegalityCatalog,
  on: string,
): DeckLegalityResult {
  const all = [...lines];
  const { cards, missing } = resolveCards(
    all.map((line) => line.cardId),
    catalog,
  );
  if (missing.length > 0) return { available: false, evaluatedOn: on, missingCardIds: missing };

  const { crypt, library } = countByCategory(all, cards);
  const groups = cryptGroupsOf(cards);
  const verdicts = cards.map(({ card, details }) => ({ card, ...cardLegality(details.bannedOn, details.legalFrom, on) }));
  const banned = verdicts.filter((v) => v.banned).map((v) => v.card).sort(compareFaulty);
  const early = verdicts.filter((v) => v.notYetLegal).map((v) => v.card).sort(compareFaulty);
  const issues = deckIssues(crypt, library, {
    cryptGroups: groups,
    banned: banned.map(deckCardLabel),
    notYetLegal: early.map(deckCardLabel),
  });
  return {
    available: true,
    evaluatedOn: on,
    cryptCount: crypt,
    libraryCount: library,
    cryptGroups: groups.map((group) => `G${group}`),
    bannedCards: banned,
    notYetLegalCards: early,
    isLegal: issues.length === 0,
    issues,
  };
}
