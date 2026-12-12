import { foldText } from "../text/fold.ts";
import type { CopyrightInfo } from "../types.ts";

/**
 * Titulaires de droits tels que krcg les écrit (`expansions.json`, champ
 * `company`), avec les mots qui suffisent à les reconnaître dans une ligne lue.
 * L'ordre compte : le premier titulaire reconnu l'emporte.
 */
const HOLDERS: { company: string; keywords: string[] }[] = [
  { company: "Paradox Interactive AB", keywords: ["paradox"] },
  { company: "White Wolf Entertainment AB", keywords: ["entertainment"] },
  { company: "White Wolf", keywords: ["white wolf"] },
  { company: "Wizards of the Coast", keywords: ["wizards"] },
];

/** Une année plausible pour une carte de VtES, précédée d'un « © » ou d'un « (c) ». */
const COPYRIGHT_YEAR = /(?:©|\(c\))\s*((?:19|20)\d{2})/i;
const FIRST_YEAR = 1994;

function holderOf(line: string): string | null {
  const folded = foldText(line);
  const found = HOLDERS.find((holder) => holder.keywords.some((word) => folded.includes(word)));
  return found ? found.company : null;
}

/**
 * Cherche la ligne de copyright parmi les lignes lues. Rend nul si aucune année
 * plausible n'est lisible : une ligne déformée ne donne rien plutôt qu'une
 * année fausse.
 */
export function parseCopyright(lines: string[], currentYear = new Date().getFullYear()): CopyrightInfo | null {
  for (const line of lines) {
    const match = COPYRIGHT_YEAR.exec(line);
    if (!match?.[1]) continue;
    const year = Number(match[1]);
    if (year < FIRST_YEAR || year > currentYear) continue;
    return { year, holder: holderOf(line), line };
  }
  return null;
}
