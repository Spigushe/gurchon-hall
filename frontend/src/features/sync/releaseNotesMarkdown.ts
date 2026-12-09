/**
 * Lecture du Markdown d'une release GitHub, pour la popup « nouvelle version »
 * (fonctions pures). Pas de bibliothèque ni de HTML injecté : le texte devient
 * des blocs et des morceaux typés, que `ReleaseNotesView` rend en éléments
 * React. Seul le sous-ensemble qu'écrivent nos releases est reconnu :
 * titres (`#` à `######`), listes (`-`, `*`, `+`, `1.`), paragraphes, ligne
 * de séparation (ignorée), et en ligne `**gras**`, `` `code` ``,
 * `[texte](https://…)` et les adresses nues. Le reste passe en texte brut.
 */

export type InlinePart =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string };

export type NotesBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] };

const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET_RE = /^\s*[-*+]\s+(.*)$/;
const ORDERED_RE = /^\s*\d+[.)]\s+(.*)$/;
const RULE_RE = /^\s*([-*_])(\s*\1){2,}\s*$/;

type ListItem = { ordered: boolean; text: string };

/** Découpe le corps d'une release en blocs. */
export function parseNotesBlocks(markdown: string): NotesBlock[] {
  const blocks: NotesBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
    if (list) blocks.push({ kind: "list", ...list });
    paragraph = [];
    list = null;
  };

  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    const heading = HEADING_RE.exec(line);
    const item = listItemOf(line);
    if (line.trim() === "" || RULE_RE.test(line)) {
      flush();
    } else if (heading) {
      flush();
      blocks.push({
        kind: "heading",
        level: heading[1].length,
        text: heading[2],
      });
    } else if (item) {
      if (paragraph.length > 0 || (list && list.ordered !== item.ordered)) flush();
      list ??= { ordered: item.ordered, items: [] };
      list.items.push(item.text);
    } else if (list) {
      // Ligne de suite d'un élément de liste.
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else {
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks;
}

function listItemOf(line: string): ListItem | null {
  if (RULE_RE.test(line)) return null;
  const bullet = BULLET_RE.exec(line);
  if (bullet) return { ordered: false, text: bullet[1].trim() };
  const ordered = ORDERED_RE.exec(line);
  return ordered ? { ordered: true, text: ordered[1].trim() } : null;
}

// Un seul motif, essayé de gauche à droite : code, lien Markdown, gras, adresse nue.
const INLINE_RE =
  /`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*(.+?)\*\*|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?])/g;

/** Découpe une ligne en morceaux de texte, gras, code et liens. */
export function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_RE)) {
    if (match.index > last) parts.push({ kind: "text", text: text.slice(last, match.index) });
    parts.push(inlinePartOf(match));
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}

function inlinePartOf(match: RegExpMatchArray): InlinePart {
  const [, code, label, href, strong, url] = match;
  if (code !== undefined) return { kind: "code", text: code };
  if (label !== undefined) return { kind: "link", text: label, href };
  if (strong !== undefined) return { kind: "strong", text: strong };
  return { kind: "link", text: url, href: url };
}
