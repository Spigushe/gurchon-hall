// Rapatrie le jeu d'étude depuis le service de collecte.
//
//   node collector/pull.ts [--url https://ocr-staging.spigushe.com] [--out corpus]
//
// Le code d'accès se lit dans la variable CARD_SCAN_CODE, jamais en argument.
import { parseArgs } from "node:util";
import { pullCorpus } from "./pull-corpus.ts";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "https://ocr-staging.spigushe.com" },
    out: { type: "string", default: "corpus" },
  },
});

const code = process.env.CARD_SCAN_CODE?.trim();
if (!code) {
  console.error("Renseigner le code d'accès dans la variable CARD_SCAN_CODE.");
  process.exit(2);
}

try {
  const report = await pullCorpus({ url: values.url, out: values.out, code });
  console.log(`${report.downloaded} photo(s) téléchargée(s), ${report.alreadyThere} déjà là.`);
  for (const [name, count] of Object.entries(report.benches)) console.log(`${values.out}/${name} : ${count}`);
} catch (error) {
  console.error(`Rapatriement interrompu : ${(error as Error).message}`);
  process.exit(1);
}
