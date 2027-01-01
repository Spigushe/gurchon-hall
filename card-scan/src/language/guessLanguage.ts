import { foldText } from "../text/fold.ts";

/**
 * Short words frequent in card texts, by language. A shared word (“durante”) counts for every
 * language that has it, the others decide; words that also exist in French (“action”, “il”, “du”)
 * are left out of the other languages. A starting list, to be reviewed on the study set.
 */
const MARKERS: Record<string, string[]> = {
  en: ["the", "you", "your", "this", "with", "only", "during", "vote", "get"],
  fr: ["vous", "votre", "une", "durant", "seulement", "voix", "est", "cette", "pour"],
  es: ["usted", "una", "durante", "solo", "sangrado", "voto", "esta", "para", "consigues"],
  it: ["questa", "durante", "solo", "azione", "voto", "della", "puoi", "sangue", "ottieni"],
  de: ["der", "die", "das", "und", "nur", "eine", "aktion", "stimme", "erhaltst"],
  pt: ["voce", "uma", "durante", "apenas", "acao", "voto", "esta", "para", "sangue"],
};

const MIN_HITS = 2;

/**
 * Guesses the language of a card text from its short words. Returns null if nothing stands out: the
 * user always confirms the language.
 */
export function guessLanguage(lines: string[]): string | null {
  const words = foldText(lines.join(" ")).split(" ");
  let best: { language: string; hits: number } | null = null;
  let tie = false;
  for (const [language, markers] of Object.entries(MARKERS)) {
    const hits = words.filter((word) => markers.includes(word)).length;
    if (!best || hits > best.hits) {
      best = { language, hits };
      tie = false;
    } else if (hits === best.hits) {
      tie = true;
    }
  }
  if (!best || tie || best.hits < MIN_HITS) return null;
  return best.language;
}
