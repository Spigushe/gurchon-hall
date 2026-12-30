import { foldText } from "../text/fold.ts";
import { similarity, similarityAtLeast } from "../text/similarity.ts";
import { buildTextIndex } from "./textMatcher.ts";
import type { TextIndex } from "./textMatcher.ts";
import type { CardCandidate, ScanCard } from "../types.ts";

/** Un nom cherchable : le nom anglais d'une carte ou l'une de ses traductions. */
interface IndexEntry {
  card: ScanCard;
  name: string;
  folded: string;
  words: number;
  language: string;
}

export interface CardIndex {
  entries: IndexEntry[];
  /** Les textes des cartes, quand le catalogue les porte. */
  texts: TextIndex;
}

export interface MatchOptions {
  /** Nombre de cartes rendues. */
  limit?: number;
  /** Similarité minimale pour qu'une carte soit proposée. */
  minScore?: number;
}

const DEFAULT_LIMIT = 3;
const DEFAULT_MIN_SCORE = 0.6;
/** Une ligne plus courte, repliée, n'est pas un titre. */
const MIN_LINE_LENGTH = 3;

function entry(card: ScanCard, name: string, language: string): IndexEntry {
  const folded = foldText(name);
  return { card, name, folded, words: folded.split(" ").length, language };
}

/** Prépare la recherche : un nom anglais par carte, plus chaque traduction distincte. */
export function buildCardIndex(cards: ScanCard[]): CardIndex {
  const entries: IndexEntry[] = [];
  for (const card of cards) {
    const english = entry(card, card.name, "en");
    entries.push(english);
    for (const [language, name] of Object.entries(card.translatedNames)) {
      const translated = entry(card, name, language);
      if (translated.folded !== english.folded) entries.push(translated);
    }
  }
  return { entries, texts: buildTextIndex(cards) };
}

/**
 * Score d'une ligne lue contre un nom. L'OCR colle souvent des débris après le
 * titre (« Conditioning A LEAT ES ») : on compare aussi le début de la ligne,
 * coupé au nombre de mots du nom, et on garde le meilleur des deux.
 */
export function lineScore(foldedLine: string, target: IndexEntry): number {
  const whole = similarity(foldedLine, target.folded);
  const head = foldedLine.split(" ").slice(0, target.words).join(" ");
  return Math.max(whole, similarity(head, target.folded));
}

/** Une ligne lue, repliée, avec ses débuts coupés par nombre de mots, calculés une fois. */
interface PreparedLine {
  raw: string;
  folded: string;
  words: string[];
  heads: Map<number, string>;
}

function prepareLine(raw: string): PreparedLine {
  const folded = foldText(raw);
  return { raw, folded, words: folded.split(" "), heads: new Map() };
}

function headOf(line: PreparedLine, words: number): string {
  let head = line.heads.get(words);
  if (head === undefined) {
    head = line.words.slice(0, words).join(" ");
    line.heads.set(words, head);
  }
  return head;
}

/**
 * Même score que `lineScore` quand il atteint `minScore`, -1 sinon. C'est le
 * préfiltre du rapprochement : la distance d'édition vaut au moins l'écart de
 * longueur, donc un nom trop court ou trop long est écarté sans calcul, et le
 * calcul s'arrête dès que la borne est dépassée. Sans perte : toute carte que
 * `lineScore` aurait retenue l'est encore, avec le même score.
 */
function lineScoreAtLeast(line: PreparedLine, target: IndexEntry, minScore: number): number {
  const whole = similarityAtLeast(line.folded, target.folded, minScore);
  if (whole === 1) return 1;
  const head = headOf(line, target.words);
  const headScore = head === line.folded ? whole : similarityAtLeast(head, target.folded, minScore);
  return Math.max(whole, headScore);
}

/** Rapproche les lignes lues du catalogue et rend les meilleures cartes, une fois chacune. */
export function findCardCandidates(
  lines: string[],
  index: CardIndex,
  options: MatchOptions = {},
): CardCandidate[] {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const minScore = options.minScore ?? DEFAULT_MIN_SCORE;
  const best = new Map<number, CardCandidate>();

  for (const raw of lines) {
    const line = prepareLine(raw);
    if (line.folded.length < MIN_LINE_LENGTH) continue;
    for (const target of index.entries) {
      const score = lineScoreAtLeast(line, target, minScore);
      if (score < minScore) continue;
      const known = best.get(target.card.id);
      if (known && known.score >= score) continue;
      best.set(target.card.id, {
        card: target.card,
        score,
        matchedLine: raw,
        matchedName: target.name,
        matchedLanguage: target.language,
      });
    }
  }

  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name))
    .slice(0, limit);
}
