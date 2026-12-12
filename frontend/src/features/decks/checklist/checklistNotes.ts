/** Au plus cinq lignes de notes, 400 caractères : de quoi garder la feuille sur une page A4. */
const NOTES_MAX_LINES = 5;
const NOTES_MAX_CHARS = 400;

/**
 * Notes du deck bornées en JS, indépendamment de la mise en page : les sauts de ligne
 * comptent, une ellipse marque la coupe. Le `line-clamp` du CSS n'est qu'un filet
 * pour les lignes qui reviennent à la ligne d'elles-mêmes.
 */
export function clampNotes(raw: string | null | undefined): { text: string; truncated: boolean } | null {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") return null;
  const lines = trimmed.split(/\r?\n/);
  let text = lines.slice(0, NOTES_MAX_LINES).join("\n");
  let truncated = lines.length > NOTES_MAX_LINES;
  if (text.length > NOTES_MAX_CHARS) {
    text = text.slice(0, NOTES_MAX_CHARS).trimEnd();
    truncated = true;
  }
  return { text: truncated ? `${text}…` : text, truncated };
}

/**
 * Lignes distinctes au-delà desquelles les notes ne s'impriment pas : la feuille
 * (lignes, cases, légende) prime et doit tenir sur une A4. Un deck normal
 * (une douzaine de vampires, une soixantaine de cartes) en reste loin.
 */
const NOTES_PRINT_MAX_ROWS = 90;
export const notesPrintable = (rows: number) => rows <= NOTES_PRINT_MAX_ROWS;
