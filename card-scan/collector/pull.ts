// Rapatrie le jeu d'étude depuis le service de collecte.
//
//   node collector/pull.ts [--url https://ocr-staging.spigushe.com] [--out corpus]
//                          [--accounts <accounts.txt>]
//
// Se connecte avec le premier compte admin du fichier des comptes, jamais avec
// un mot de passe en argument.
import { parseArgs } from "node:util";
import { ACCOUNTS_FILE, adminFrom, pullCorpus } from "./pull-corpus.ts";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "https://ocr-staging.spigushe.com" },
    out: { type: "string", default: "corpus" },
    accounts: { type: "string", default: ACCOUNTS_FILE },
  },
});

try {
  const report = await pullCorpus({ url: values.url, out: values.out, ...(await adminFrom(values.accounts)) });
  console.log(`${report.downloaded} photo(s) téléchargée(s), ${report.alreadyThere} déjà là.`);
  for (const [name, count] of Object.entries(report.benches)) console.log(`${values.out}/${name} : ${count}`);
} catch (error) {
  console.error(`Rapatriement interrompu : ${(error as Error).message}`);
  process.exit(1);
}
