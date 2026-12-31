// Lists interface text still hard-coded in `src/` instead of coming from `src/i18n/messages`.
// Usage: node scripts/i18n-hardcoded.mjs [path prefix…]   (exit code 1 when something is left)
//
// Reports every JSX text, and every string or template holding French. A string that must
// stay (parsed file format, log line, developer error) carries `// i18n-ignore: <reason>`
// on its line or on the line above.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const FRENCH =
  /[éèàêçùôîûœ«»’]|(?:^|[^\p{L}-])(le|la|les|un|une|des|du|de|et|est|pas|ce|cette|aucun|aucune|votre|vos|sur|dans|pour|par|avec|sans|carte|cartes|partie|parties|tournoi|lieu|joueur|prêt|annuler|fermer|ajouter|supprimer|retirer|modifier|enregistrer|chercher|langue|ligne|nom)(?=$|[^\p{L}-])/iu;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = /^src\/(i18n\/|api-client\/schema\.d\.ts|dev\/)/;

export function hardcodedIn(file, source) {
  const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
  const lines = source.split(/\r?\n/);
  const found = [];
  const visit = (node) => {
    let text = null;
    if (ts.isJsxText(node)) text = /\p{L}/u.test(node.text) ? node.text.trim() : null;
    else if (ts.isStringLiteral(node) && !ts.isImportDeclaration(node.parent)) text = french(node.text);
    else if (ts.isNoSubstitutionTemplateLiteral(node)) text = french(node.text);
    else if (ts.isTemplateExpression(node))
      text = french([node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" … "));
    if (text) {
      const line = tree.getLineAndCharacterOfPosition(node.getStart()).line;
      if (![lines[line], lines[line - 1]].some((value) => value?.includes("i18n-ignore:")))
        found.push({ file, line: line + 1, text: text.replace(/\s+/g, " ") });
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

const french = (text) => (FRENCH.test(text) ? text : null);

export function scan(prefixes = []) {
  return fs
    .readdirSync(path.join(ROOT, "src"), { recursive: true })
    .map((name) => `src/${String(name).replaceAll("\\", "/")}`)
    .filter((name) => /\.tsx?$/.test(name) && !SKIP.test(name))
    .filter((name) => prefixes.length === 0 || prefixes.some((prefix) => name.startsWith(prefix)))
    .flatMap((name) => hardcodedIn(name, fs.readFileSync(path.join(ROOT, name), "utf8")));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const found = scan(process.argv.slice(2));
  for (const { file, line, text } of found) console.log(`${file}:${line}  ${text}`);
  console.log(`${found.length} hard-coded text(s)`);
  process.exitCode = found.length > 0 ? 1 : 0;
}
