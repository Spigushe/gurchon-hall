/** L'étiquette d'une photo du jeu d'étude : listes fermées et validation. Pur. */
import type { ScanCard } from "../src/types.ts";

/**
 * Les langues semées par la migration initiale du back (table `language` :
 * EN, FR, ES et XX), en minuscules comme dans `labels.json`.
 */
export const LANGUAGES = [
  { code: "en", label: "Anglais" },
  { code: "fr", label: "Français" },
  { code: "es", label: "Espagnol" },
  { code: "xx", label: "Autre" },
] as const;

/** Conditions de prise de vue ; aucune cochée veut dire « normale ». */
export const CONDITIONS = [
  { code: "angle", label: "De travers" },
  { code: "glare", label: "Reflet" },
  { code: "sleeve", label: "Sous pochette" },
  { code: "low-light", label: "Peu de lumière" },
  { code: "blur", label: "Floue" },
] as const;

export const NOTE_MAX = 200;

export interface PhotoLabel {
  cardId: number;
  setCode: string | null;
  language: string | null;
  conditions: string[];
  note: string;
}

export class LabelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LabelError";
  }
}

function conditionsOf(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new LabelError("Les conditions sont une liste.");
  const known = CONDITIONS.map((condition) => condition.code as string);
  const unknown = value.some((tag) => !known.includes(tag as string));
  if (unknown) throw new LabelError("Condition inconnue.");
  return known.filter((code) => value.includes(code));
}

function noteOf(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new LabelError("La note est un texte.");
  const note = value.trim();
  if (note.length > NOTE_MAX) throw new LabelError(`La note dépasse ${NOTE_MAX} caractères.`);
  return note;
}

function cardOf(value: unknown, cards: ReadonlyMap<number, ScanCard>): ScanCard {
  const card = typeof value === "number" ? cards.get(value) : undefined;
  if (!card) throw new LabelError("Carte absente du catalogue.");
  return card;
}

function setCodeOf(value: unknown, card: ScanCard): string | null {
  if (value === undefined || value === null) return null;
  const printing = card.printings.find((p) => p.setCode === value);
  if (!printing) throw new LabelError("Cette carte n'a pas d'impression dans cette extension.");
  return printing.setCode;
}

function languageOf(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const language = LANGUAGES.find((l) => l.code === value);
  if (!language) throw new LabelError("Langue inconnue.");
  return language.code;
}

/** Valide une étiquette reçue et la rend normalisée. */
export function parseLabel(input: unknown, cards: ReadonlyMap<number, ScanCard>): PhotoLabel {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new LabelError("Étiquette illisible.");
  }
  const raw = input as Record<string, unknown>;
  const card = cardOf(raw.cardId, cards);
  return {
    cardId: card.id,
    setCode: setCodeOf(raw.setCode, card),
    language: languageOf(raw.language),
    conditions: conditionsOf(raw.conditions),
    note: noteOf(raw.note),
  };
}
