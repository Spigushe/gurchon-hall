/** L'étiquette d'une photo du jeu d'étude : listes fermées et validation. Pur. */
import { CAPTURES } from "../bench/metrics.ts";
import type { Capture } from "../bench/metrics.ts";
import type { ScanCard } from "../src/types.ts";

/**
 * Les langues semées par la migration initiale du back (table `language` :
 * EN, FR, ES et XX), en minuscules comme dans `labels.json`.
 */
export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "xx", label: "Other" },
] as const;

/** Ce qui rend la photo difficile ; aucune case cochée veut dire « normale ». */
export const CONDITIONS = [
  { code: "angle", label: "At an angle" },
  { code: "glare", label: "Glare" },
  { code: "sleeve", label: "In a sleeve" },
  { code: "low-light", label: "Low light" },
  { code: "blur", label: "Blurry" },
  // L'extension de la carte n'est pas proposée, à ne pas confondre avec un doute.
  { code: "set-not-listed", label: "Set not in the list" },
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
  if (!Array.isArray(value)) throw new LabelError("Conditions must be a list.");
  const known = CONDITIONS.map((condition) => condition.code as string);
  const unknown = value.some((tag) => !known.includes(tag as string));
  if (unknown) throw new LabelError("Unknown condition.");
  return known.filter((code) => value.includes(code));
}

function noteOf(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new LabelError("The note must be text.");
  const note = value.trim();
  if (note.length > NOTE_MAX) throw new LabelError(`The note is longer than ${NOTE_MAX} characters.`);
  return note;
}

function cardOf(value: unknown, cards: ReadonlyMap<number, ScanCard>): ScanCard {
  const card = typeof value === "number" ? cards.get(value) : undefined;
  if (!card) throw new LabelError("Card not in the catalogue.");
  return card;
}

function setCodeOf(value: unknown, card: ScanCard): string | null {
  if (value === undefined || value === null) return null;
  const printing = card.printings.find((p) => p.setCode === value);
  if (!printing) throw new LabelError("This card was not printed in this set.");
  return printing.setCode;
}

function languageOf(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const language = LANGUAGES.find((l) => l.code === value);
  if (!language) throw new LabelError("Unknown language.");
  return language.code;
}

/**
 * Le mode de prise de vue, fixé à l'envoi et jamais corrigé ensuite : il ne fait
 * pas partie de l'étiquette. Absent d'une page restée en cache.
 */
export function parseCapture(value: unknown): Capture | undefined {
  if (value === undefined) return undefined;
  const capture = CAPTURES.find((code) => code === value);
  if (!capture) throw new LabelError("Unknown capture mode.");
  return capture;
}

/** Le zoom de la prise, fixé à l'envoi comme le mode ; absent hors de la visée. */
export function parseZoom(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const zoom = typeof value === "string" && /^\d{1,2}(\.\d{1,2})?$/.test(value) ? Number(value) : 0;
  if (zoom <= 0 || zoom > 20) throw new LabelError("Unreadable zoom.");
  return zoom;
}

/**
 * L'angle dont la page a tourné la photo avant l'envoi, en degrés dans le sens
 * horaire ; absent si elle est partie telle qu'elle a été prise.
 */
export function parseStraightened(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const angle = typeof value === "string" && /^-?\d{1,3}(\.\d{1,2})?$/.test(value) ? Number(value) : 0;
  if (angle === 0 || Math.abs(angle) > 180) throw new LabelError("Unreadable angle.");
  return angle;
}

/** Valide une étiquette reçue et la rend normalisée. */
export function parseLabel(input: unknown, cards: ReadonlyMap<number, ScanCard>): PhotoLabel {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new LabelError("Unreadable label.");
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
