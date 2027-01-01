import { foldText } from "../text/fold.ts";
import type { CopyrightInfo } from "../types.ts";

/**
 * Copyright holders as krcg writes them (`expansions.json`, field `company`), with the words that
 * are enough to recognise them in a line read. Order matters: the first holder recognised wins.
 */
const HOLDERS: { company: string; keywords: string[] }[] = [
  { company: "Paradox Interactive AB", keywords: ["paradox"] },
  { company: "White Wolf Entertainment AB", keywords: ["entertainment"] },
  { company: "White Wolf", keywords: ["white wolf"] },
  { company: "Wizards of the Coast", keywords: ["wizards"] },
];

/** A plausible year for a VtES card, preceded by “©” or “(c)”. */
const COPYRIGHT_YEAR = /(?:©|\(c\))\s*((?:19|20)\d{2})/i;
const FIRST_YEAR = 1994;

function holderOf(line: string): string | null {
  const folded = foldText(line);
  const found = HOLDERS.find((holder) => holder.keywords.some((word) => folded.includes(word)));
  return found ? found.company : null;
}

/**
 * Looks for the copyright line among the lines read. Returns null if no plausible year is legible:
 * a garbled line gives nothing rather than a wrong year.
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
