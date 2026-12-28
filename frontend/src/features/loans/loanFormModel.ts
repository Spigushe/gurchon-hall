import { foldText } from "../../offline/core";
import type {
  DeckKey,
  InventoryKey,
  LoanDirection,
  LoanLineInput,
  LocalLoan,
  LocalPlayer,
  ResourceKey,
} from "../../offline/vtes";
import { isMyName, lineCardName } from "./loansModel";

/**
 * Le brouillon d'un prêt (Lot 14b, D1) : ce que la feuille de saisie tient avant
 * d'écrire, et sa traduction en lignes pour `createLoan` et `updateLoan`. Pures,
 * testées sans interface. Les refus qui dépendent du stock (libres, réels non
 * prêtés, D12) ne sont pas ici : la couche hors ligne les juge à l'écriture
 * (`LoanRefusedError`) et la feuille en affiche les raisons.
 */

/** D'où part une ligne d'un prêt sortant : un rangement (« Non rangé » compris) ou un deck (D4). */
export type LineSource = { kind: "inventory"; key: InventoryKey } | { kind: "deck"; key: DeckKey };

export interface DraftReturn {
  returnedOn: string;
  quantity: number;
}

export interface DraftLine {
  /** Identifiant local de la ligne, pour les clés React. */
  uid: string;
  cardId: number;
  cardName: string;
  languageCode: string;
  cardSetId: number;
  quantity: number;
  /** Nul pour un emprunt (aucune source, D5). */
  source: LineSource | null;
  /** Retours déjà saisis, que la modification d'un prêt conserve et laisse corriger. */
  returns: DraftReturn[];
}

export interface LoanDraft {
  direction: LoanDirection;
  /** La personne choisie dans le carnet, sinon `null` : le nom tapé la désigne ou la crée. */
  personKey: ResourceKey | null;
  personName: string;
  lentOn: string;
  dueOn: string;
  notes: string;
  lines: DraftLine[];
}

let counter = 0;
export const newLineUid = (): string => `line-${(counter += 1)}`;

/** Une carte avec laquelle ouvrir la saisie (D17, D19) : sa fiche dans la Collection, ou la ligne d'un deck. */
export interface LoanPrefill {
  cardId: number;
  cardName: string;
  languageCode: string;
  cardSetId: number;
  /** D'où part un prêt sortant, ou le deck qu'un emprunt sert ; rien pour un emprunt sans deck. */
  source?: LineSource | null;
  quantity?: number;
}

export function blankDraft(direction: LoanDirection, today: string, prefill?: LoanPrefill): LoanDraft {
  const lines: DraftLine[] = prefill
    ? [
        {
          uid: newLineUid(),
          cardId: prefill.cardId,
          cardName: prefill.cardName,
          languageCode: prefill.languageCode,
          cardSetId: prefill.cardSetId,
          quantity: prefill.quantity ?? 1,
          source: prefill.source ?? null,
          returns: [],
        },
      ]
    : [];
  return { direction, personKey: null, personName: "", lentOn: today, dueOn: "", notes: "", lines };
}

/** Le brouillon d'un prêt existant, pour le modifier : lignes, sources et retours compris. */
export function draftOf(loan: LocalLoan, personName: string): LoanDraft {
  return {
    direction: loan.direction,
    personKey: loan.playerKey,
    personName,
    lentOn: loan.lentOn,
    dueOn: loan.dueOn ?? "",
    notes: loan.notes ?? "",
    lines: loan.lines.map((line) => ({
      uid: newLineUid(),
      cardId: line.cardId,
      cardName: lineCardName(line),
      languageCode: line.languageCode,
      cardSetId: line.cardSetId,
      quantity: line.quantity,
      source:
        line.deckKey !== null
          ? { kind: "deck", key: line.deckKey }
          : line.inventoryKey !== null
            ? { kind: "inventory", key: line.inventoryKey }
            : null,
      returns: line.returns.map((item) => ({ returnedOn: item.returnedOn, quantity: item.quantity })),
    })),
  };
}

const sourceKey = (source: LineSource | null) => (source === null ? "-" : `${source.kind}:${source.key}`);

/** Identité d'une ligne : l'impression et sa source (une même impression peut figurer par source, C3). */
export const lineIdentity = (line: Pick<DraftLine, "cardId" | "languageCode" | "cardSetId" | "source">): string =>
  `${line.cardId}|${line.languageCode}|${line.cardSetId}|${sourceKey(line.source)}`;

/** Ajoute une ligne ; la même impression de la même source s'additionne à celle qui existe. */
export function addLine(lines: readonly DraftLine[], added: DraftLine): DraftLine[] {
  const existing = lines.find((line) => lineIdentity(line) === lineIdentity(added));
  if (!existing) return [...lines, added];
  return lines.map((line) => (line === existing ? { ...line, quantity: line.quantity + added.quantity } : line));
}

/** Les lignes d'un brouillon, au format de `createLoan` et `updateLoan` (retours compris). */
export function toLineInputs(lines: readonly DraftLine[]): LoanLineInput[] {
  return lines.map((line) => {
    const returns = line.returns.filter((item) => item.quantity > 0);
    return {
      cardId: line.cardId,
      languageCode: line.languageCode,
      cardSetId: line.cardSetId,
      quantity: line.quantity,
      ...(line.source?.kind === "inventory" ? { inventory: line.source.key } : {}),
      ...(line.source?.kind === "deck" ? { deck: line.source.key } : {}),
      ...(returns.length > 0 ? { returns } : {}),
    };
  });
}

const returnedSum = (line: DraftLine) => line.returns.reduce((total, item) => total + item.quantity, 0);

function lineProblems(lines: readonly DraftLine[], lentOn: string): string[] {
  const problems: string[] = [];
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      problems.push(`${line.cardName} : le nombre d'exemplaires est un entier, 1 ou plus.`);
    } else if (returnedSum(line) > line.quantity) {
      problems.push(`${line.cardName} : plus d'exemplaires rendus que prêtés.`);
    }
    const days = line.returns.map((item) => item.returnedOn);
    if (new Set(days).size < days.length) {
      problems.push(`${line.cardName} : deux retours le même jour, regroupez-les.`);
    }
    if (days.some((day) => day === "" || day < lentOn)) {
      problems.push(`${line.cardName} : un retour est daté avant le jour du prêt.`);
    }
  }
  return problems;
}

/**
 * Ce qui empêche d'enregistrer, en phrases françaises (vide : le brouillon est
 * prêt). La personne, les dates, les lignes : les refus de stock viennent de la
 * couche hors ligne.
 */
export function draftProblems(draft: LoanDraft, players: readonly LocalPlayer[]): string[] {
  const problems: string[] = [];
  if (draft.personKey === null && draft.personName.trim() === "") {
    problems.push("Choisissez la personne, ou saisissez son nom.");
  }
  if (draft.personKey === null && isMyName(players, draft.personName)) {
    problems.push("Un prêt se fait avec une autre personne que vous.");
  }
  if (draft.lentOn === "") problems.push("Indiquez le jour du prêt.");
  if (draft.dueOn !== "" && draft.lentOn !== "" && draft.dueOn < draft.lentOn) {
    problems.push("Le retour prévu précède le jour du prêt.");
  }
  if (draft.lines.length === 0) problems.push("Ajoutez au moins une carte.");
  return [...problems, ...lineProblems(draft.lines, draft.lentOn)];
}

/** Deux listes de lignes disent-elles la même chose ? Décide si la modification renvoie les lignes ou seulement les champs. */
export function sameLines(a: readonly DraftLine[], b: readonly DraftLine[]): boolean {
  return JSON.stringify(toLineInputs(a)) === JSON.stringify(toLineInputs(b));
}

/** Le nom d'une personne du carnet qui correspond au texte tapé, hors « Moi » ; `undefined` si c'est une nouvelle personne. */
export function knownPlayer(players: readonly LocalPlayer[], typed: string): LocalPlayer | undefined {
  const wanted = foldText(typed.trim());
  return wanted === "" ? undefined : players.find((player) => !player.isMe && foldText(player.name.trim()) === wanted);
}
