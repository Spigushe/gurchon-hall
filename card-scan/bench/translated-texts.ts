// Writes `data/translated-texts.json` from `scan-catalog.json`: the translated card texts
// (French, Spanish), by VEKN identifier.
//
//   npm run catalog && npm run texts
//
// The application only keeps the English text of each card. Without the translations, a French
// card can only be recognised by its title: 62% of cards first instead of 90% on the 78 photos
// of 2026-12-30.
import { readFile, writeFile } from "node:fs/promises";
import type { ScanCard } from "../src/types.ts";

const cards = JSON.parse(await readFile("scan-catalog.json", "utf8")) as ScanCard[];
const texts: Record<string, Record<string, string>> = {};
for (const card of [...cards].sort((a, b) => a.id - b.id)) {
  const translated = Object.entries(card.texts ?? {}).filter(([language]) => language !== "en");
  if (translated.length > 0) texts[card.id] = Object.fromEntries(translated);
}
const lines = Object.entries(texts).map(([id, text]) => `${JSON.stringify(id)}:${JSON.stringify(text)}`);
await writeFile(new URL("../data/translated-texts.json", import.meta.url), `{\n${lines.join(",\n")}\n}\n`);
console.log(`${lines.length} translated cards written`);
