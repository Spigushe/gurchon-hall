/**
 * Lecture du Markdown des articles d'aide (Lot 19, I3), en fonctions pures. Pas de
 * bibliothèque, pas de HTML injecté : le texte devient des blocs et des morceaux
 * typés, que `HelpMarkdown` rend en éléments React, dont le texte est échappé par
 * React lui-même. Seul le sous-ensemble qu'écrivent nos articles est reconnu :
 * titres (`#` à `######`), paragraphes, listes (`-`, `*`, `+`, `1.`), citations (`>`),
 * ligne de séparation (ignorée), image seule sur sa ligne (`![description](../../images/fichier.png)`,
 * un fichier du dépôt, jamais une adresse), et en ligne `**gras**`, `*italique*`, `` `code` `` et
 * `[texte](adresse)`. Une adresse n'est suivie que si elle est interne (`#/…`, une
 * route de l'application) ou en `https://` ; sinon seul le texte du lien reste. Le
 * reste, balises HTML comprises, passe en texte brut.
 */

export type InlinePart =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "em"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string; external: boolean };

export type HelpBlock =
  | { kind: "heading"; level: 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "quote"; text: string }
  /** `text` est la description de l'image. */
  | { kind: "image"; text: string; file: string }
  | { kind: "list"; ordered: boolean; items: string[] };

const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET_RE = /^\s*[-*+]\s+(.*)$/;
const ORDERED_RE = /^\s*\d+[.)]\s+(.*)$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;
const IMAGE_RE = /^\s*!\[([^\]]+)\]\(\.\.\/\.\.\/images\/([a-z0-9-]+\.png)\)\s*$/;
const RULE_RE = /^\s*([-*_])(\s*\1){2,}\s*$/;

/** Le contenu d'un article : titre et métadonnées en tête, entre deux lignes `---`, puis le corps. */
export function splitFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  const text = raw.replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!match) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) meta[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return { meta, body: match[2] };
}

type ListItem = { ordered: boolean; text: string };

function listItemOf(line: string): ListItem | null {
  if (RULE_RE.test(line)) return null;
  const bullet = BULLET_RE.exec(line);
  if (bullet) return { ordered: false, text: bullet[1].trim() };
  const ordered = ORDERED_RE.exec(line);
  return ordered ? { ordered: true, text: ordered[1].trim() } : null;
}

/** Découpe le corps d'un article en blocs. Les titres de niveau 1 et 2 sont des `h2`, les autres des `h3` : le `h1` de la page est le titre de l'article. */
export function parseHelpBlocks(markdown: string): HelpBlock[] {
  const blocks: HelpBlock[] = [];
  let paragraph: string[] = [];
  let quote: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
    if (quote.length > 0) blocks.push({ kind: "quote", text: quote.join(" ") });
    if (list) blocks.push({ kind: "list", ...list });
    paragraph = [];
    quote = [];
    list = null;
  };

  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    const heading = HEADING_RE.exec(line);
    const quoted = QUOTE_RE.exec(line);
    const item = listItemOf(line);
    const image = IMAGE_RE.exec(line);
    if (line.trim() === "" || RULE_RE.test(line)) {
      flush();
    } else if (heading) {
      flush();
      blocks.push({ kind: "heading", level: heading[1].length <= 2 ? 2 : 3, text: heading[2] });
    } else if (image) {
      flush();
      blocks.push({ kind: "image", text: image[1], file: image[2] });
    } else if (quoted) {
      if (paragraph.length > 0 || list) flush();
      quote.push(quoted[1].trim());
    } else if (item) {
      if (paragraph.length > 0 || quote.length > 0 || (list && list.ordered !== item.ordered)) flush();
      list ??= { ordered: item.ordered, items: [] };
      list.items.push(item.text);
    } else if (list) {
      // Ligne de suite d'un élément de liste.
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else if (quote.length > 0) {
      quote.push(line.trim());
    } else {
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks;
}

// Un seul motif, essayé de gauche à droite : code, lien, gras, italique.
const INLINE_RE = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]*)\)|\*\*(.+?)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*/g;

/** Une adresse suivie par un lien : une route de l'application (`#/…`) ou une adresse `https://`. */
export function isSafeHref(href: string): boolean {
  return /^#\/[^\s]*$/.test(href) || /^https:\/\/[^\s]+$/.test(href);
}

/** Découpe une ligne en morceaux de texte, gras, italique, code et liens. */
export function parseHelpInline(text: string): InlinePart[] {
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
  const [, code, label, href, strong, em] = match;
  if (code !== undefined) return { kind: "code", text: code };
  if (label !== undefined) {
    return isSafeHref(href)
      ? { kind: "link", text: label, href, external: !href.startsWith("#/") }
      : { kind: "text", text: label };
  }
  if (strong !== undefined) return { kind: "strong", text: strong };
  return { kind: "em", text: em };
}

/** Le texte brut d'un morceau de Markdown, sans sa mise en forme : pour la recherche et les résumés. */
export function plainText(markdown: string): string {
  return parseHelpBlocks(markdown)
    .flatMap((block) => (block.kind === "list" ? block.items : [block.text]))
    .map((text) =>
      parseHelpInline(text)
        .map((part) => part.text)
        .join(""),
    )
    .join("\n");
}
