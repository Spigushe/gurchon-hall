#!/usr/bin/env node
/**
 * Replaces the body of the GitHub releases with the notes kept in `docs/releases/`.
 *
 * Usage, from the repository root:
 *   node scripts/publish-release-notes.mjs            shows what would change, writes nothing
 *   node scripts/publish-release-notes.mjs --apply    backs up the current bodies, then publishes
 *   … v2.7.0 v2.6.0                                   limits either form to these tags
 *
 * Only the body changes: title, tag, date and "latest" mark stay. The bodies being
 * replaced are saved first in `release-notes-backup-<date>/` (ignored by git).
 * The app reads the notes when it is deployed: users see them at the next deploy.
 * Needs the `gh` CLI, signed in with write access.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const notesDir = path.join(root, "docs", "releases");
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const unknown = args.filter((arg) => arg.startsWith("--") && arg !== "--apply");
const wanted = args.filter((arg) => !arg.startsWith("--"));
const available = readdirSync(notesDir)
  .filter((name) => /^v\d+\.\d+\.\d+\.md$/.test(name))
  .map((name) => name.slice(0, -3));
const missing = wanted.filter((tag) => !available.includes(tag));
if (unknown.length > 0 || missing.length > 0) {
  console.error(`Unknown option or tag without notes: ${[...unknown, ...missing].join(", ")}`);
  process.exit(2);
}

const gh = (...params) => execFileSync("gh", params, { cwd: root, encoding: "utf8" });
const normalize = (text) => text.replace(/\r\n/g, "\n").trim();

// One call for every release, rather than one per tag.
const releases = JSON.parse(gh("api", "repos/{owner}/{repo}/releases?per_page=100"));
const bodies = new Map(releases.map((release) => [release.tag_name, release.body ?? ""]));

const changes = (wanted.length > 0 ? wanted : available).flatMap((tag) => {
  const file = path.join(notesDir, `${tag}.md`);
  const current = bodies.get(tag);
  if (current === undefined) {
    console.log(`${tag}  no such release`);
    return [];
  }
  const same = normalize(current) === normalize(readFileSync(file, "utf8"));
  console.log(`${tag}  ${same ? "up to date" : "to replace"}`);
  return same ? [] : [{ tag, file, current }];
});

if (!apply) {
  console.log(`${changes.length} release(s) to replace. Nothing written: add --apply to publish.`);
} else if (changes.length > 0) {
  const backup = path.join(root, `release-notes-backup-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  mkdirSync(backup);
  for (const { tag, current } of changes) writeFileSync(path.join(backup, `${tag}.md`), current);
  console.log(`Current bodies saved in ${backup}`);
  for (const { tag, file } of changes) {
    gh("release", "edit", tag, "--notes-file", file);
    console.log(`${tag}  replaced`);
  }
}
