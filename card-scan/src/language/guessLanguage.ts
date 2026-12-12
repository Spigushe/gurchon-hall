import { foldText } from "../text/fold.ts";

/**
 * Mots courts fréquents dans le texte des cartes, par langue. Un mot partagé
 * (« durante ») compte pour chaque langue qui le porte, les autres départagent ;
 * les mots qui existent aussi en français (« action », « il », « du ») sont
 * écartés des autres langues. Liste de départ, à revoir sur le jeu d'étude :
 * seul le français a été vu sur une vraie carte.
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
 * Devine la langue d'un texte de carte d'après ses mots courts. Rend nul si
 * rien ne se détache : la langue se confirme toujours dans le formulaire.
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
