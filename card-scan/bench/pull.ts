// Brings the study set back from Gurchon Hall.
//
//   node bench/pull.ts --account <address or username> [--url https://api-gurchon.spigushe.com]
//                      [--out corpus]
//
// Requires an administrator account. The password is typed at the keyboard, without being shown,
// and is never an argument.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parseArgs } from "node:util";
import { gurchonHall } from "./gurchon-hall.ts";
import { pullCorpus } from "./pull-corpus.ts";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "https://api-gurchon.spigushe.com" },
    out: { type: "string", default: "corpus" },
    account: { type: "string" },
  },
});

async function askPassword(): Promise<string> {
  process.stdout.write("Password: ");
  // The terminal echoes what is typed to this output, which drops it.
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const terminal = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY });
  try {
    return await terminal.question("");
  } finally {
    terminal.close();
    process.stdout.write("\n");
  }
}

try {
  if (!values.account) throw new Error("--account is missing");
  const server = gurchonHall(values.account, await askPassword());
  const report = await pullCorpus({ url: values.url, out: values.out, server });
  console.log(`${report.downloaded} photo(s) downloaded, ${report.alreadyThere} already there.`);
  for (const [name, count] of Object.entries(report.benches)) console.log(`${values.out}/${name}: ${count}`);
} catch (error) {
  console.error(`Stopped: ${(error as Error).message}`);
  process.exitCode = 1;
}
