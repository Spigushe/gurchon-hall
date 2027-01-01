# Release to production

> Status: reference, updated at each release
> Lot: 11, Ansible deployment playbook, then each version
> See also: [qa-crap.md](qa-crap.md), `ops/README.md`

gurchon-hall is hosted on the same VPS as barrins-project, but its
deployment has no longer depended on that repository since 2026-11-17 (O1 of
`docs/roadmap.md`). The Ansible playbook `ops/gurchon_hall.yml`
assembles roles stored in `ops/roles/`: `github_token`, `register_ssl`,
`fastapi_backend`, `backend_website` and `react_frontend`, copied from
barrins-project (`ops/my-server/roles/`, commit `3c5b48cd`) without modification
(since then, `react_frontend` has received the release notes and the retention of
the chunks of previous builds, see below),
and `gurchon_sqlite_backup`, specific to gurchon, as Barrin only backs up
PostgreSQL. The copied roles now live their own life here: a change at
Barrin does not carry over by itself, and a fix made here does not go back
there. The inventory (`ops/hosts.ini`) is in practice the only shared
file, since it describes the same server.

## What runs where

| | Production | Staging (`-e deploy_env=staging`) |
| --- | --- | --- |
| PWA | `https://gurchon.spigushe.com` | `https://gurchon-staging.spigushe.com` |
| API | `https://api-gurchon.spigushe.com` | `https://api-gurchon-staging.spigushe.com` |
| Local uvicorn port | 8031 | 8531 |
| systemd service | `gurchon-api` | `gurchon-api-staging` |
| Deployed code | latest GitHub release | `main` branch |
| Daily backup | yes, 03:30 UTC | no |

Two domains because Barrin's roles each write their own nginx vhost:
`react_frontend` serves the PWA build, `backend_website` proxies the API to
uvicorn. This is the development layout (front end on 5173, API on 8000),
already covered by the e2e tests: the front end calls the API with
`credentials: "include"`, and since both hosts are on the same site
(`spigushe.com`), the `SameSite=Lax` cookie is sent.

On the server, the API lives in `~/projects/api-gurchon.spigushe.com/backend`,
the database in `backend/vtes.db` of that clone (the default path, the one
targeted by the migration that `fastapi_backend` runs), in mode `0600`. The file is
ignored by git, and the role updates the clone with `git reset` without ever
cleaning it: the database survives deployments. The front end is cloned separately, into
`~/projects/gurchon.spigushe.com`, and built on the spot with Node 22.

The API receives six variables, written into the systemd unit:
`BACKEND_CORS_ORIGINS` (the PWA's origin), `FORWARDED_ALLOW_IPS`
(`127.0.0.1`), `LOG_LEVEL` (`INFO`, `-e gurchon_log_level=<level>` to
change it), `UVICORN_ACCESS_LOG=false` (see “Logs”) and, from v2.9.0, `SCAN_PHOTO_DIR`
(see "Photos of the card scan") and `PROMO_IMAGE_DIR` (see "Images of the promos"). No `.env`
file: the application reads its environment with `os.getenv` and has no
secret to receive, sessions being randomly drawn tokens of which only
the digest is in the database. Everything else keeps its default value, in
particular `SESSION_COOKIE_SECURE` (true), `LOG_FORMAT` (`json`) and the Argon2
costs.

Rate limiting did not have to be reconfigured behind nginx, contrary to
what Lot 6 expected. uvicorn 0.53 reads `X-Forwarded-For` when the request
comes from an address in `FORWARDED_ALLOW_IPS`, and keeps the rightmost
address that is not among them, that is, the one nginx adds. Checked
on 2026-11-17 on a local production install: six sign-ins
from the same IP give five 401s then a 429, six distinct IPs get through, and
an IP slipped into the header by the client is ignored.

## Before the first deployment

1. **DNS.** Two A records to the VPS (146.59.146.57):
   `gurchon.spigushe.com` and `api-gurchon.spigushe.com`, plus the two
   `-staging` ones if a staging is wanted. certbot checks them over HTTP on the first
   run.
2. **Ansible.** The WSL one is enough (ansible-core 2.20), with the collection
   from `ops/requirements.yml`:
   `ansible-galaxy collection install -r requirements.yml`. No Ansible
   vault: none of the roles reads an encrypted variable.
3. **GitHub token**, in `ops/secrets/github/token.txt` (ignored by git, mode
   `600`), modelled on `token.txt.example`. A fine-grained token limited to
   `Spigushe/gurchon-hall`, with read access to contents, is enough; Barrin's can also be
   copied over
   (`barrins-project/ops/my-server/secrets/github/token.txt`). The token
   expires: the one of 2026-11-17 stopped working on 2026-12-28, in the middle of
   the release of v2.5.0 to production. That day, the API role ran
   to the end; the front-end role stopped while reading the release
   notes (401, hidden by `no_log`), after the migration and the restart
   of the API, so that
   the old shell was talking to the new server until the next run.
   Replacing the token and running the same `ansible-playbook` again is enough. Check
   its expiry date before a release to production.
   Since v2.5.1, the front-end role reads the releases without a token: it only
   uses it to clone. The API role still sends it to find the
   latest release.
4. **A release.** Production deploys the repository's latest GitHub release,
   as at Barrin. Without a release, the role stops with a message. The
   first one will be v1: publish it from the commit to put online.

## Release notes in the application

The release notes are shown in the application in two places. When a
new version is waiting on a device, a popup shows the notes of all the
versions published since the one that is running, up to the one being installed, then
offers “Update”. And the Account screen, like the account menu on desktop,
opens the “Release notes” journal (`#/compte/versions`), which shows all the
known releases and marks the device's one.

At each production deployment, `react_frontend` runs
`files/release_notes.py` on the machine that deploys. The script reads the repository's
public releases through the GitHub API, without a token, and the role writes the result
into `frontend/public/release-notes.json` before the build. Vite copies it to the
root of `dist/`. The file is not part of the precache: the old shell
reads it from the server, so it describes the version about to be installed.

File format:

```json
{
  "tag": "v2.5.1",
  "name": "…",
  "published_at": "…",
  "body": "…",
  "releases": [
    { "tag": "v2.5.1", "name": "…", "published_at": "…", "body": "…" },
    { "tag": "v2.5.0", "name": "…", "published_at": "…", "body": "…" }
  ]
}
```

The first four fields describe the deployed release. v2.5.0 shells
read only those. `releases` goes from the most recent to the oldest and starts
with the deployed release. It keeps only published releases, with no draft
and no pre-release, at most equal to the deployed release, and 50 at most.

If reading fails (network, 4xx or 5xx error, API quota without a token, no
published release for the tag), the deployment continues. The role deletes the
file, a debug message says so, and the popup opens without notes.
Running `ansible-playbook gurchon_hall.yml --tags frontend` again writes it anew.

Consequences:

- the body of the release is written for the user, in simple Markdown: headings,
  paragraphs, lists, `**bold**`, `` `code` `` and links (the rest is shown as
  is, `frontend/src/features/sync/releaseNotesMarkdown.ts`);
- its sections take their title and their emoji from the table below, in this order,
  and a section with nothing to say is left out;
- a release edited after the deployment changes nothing in the application
  before the next deployment;
- staging deploys a branch, without a release: the file is deleted, the
  popup opens without notes and the journal says “No release notes
  available.”;
- the popup compares versions by their numbers. On a rollback, no
  version is more recent than the device and it opens without notes;
- the device keeps the last copy read (`localStorage`). Offline, the journal
  shows it; without a copy, it says that it needs the network to be read.

| Section | What goes there |
| --- | --- |
| `## ⚠️ Before you update` | something to do or to know first; rare |
| `## ✨ New` | what the application could not do before |
| `## 🚀 Improvements` | what existed and works better |
| `## 🐛 Fixes` | what was broken |
| `## 🔒 Security and privacy` | a security or privacy problem corrected, or a rule on personal data that changes |
| `## 🖥️ On the server` | what only matters to whoever hosts the application |

One emoji per section title, none in the sentences. Another section is added to this table first.
In a long note, topics go below as `###` titles, without emoji.

To see the popup again locally: `scripts/run.ps1 dev -UpdateNote` (or
`scripts/run.sh dev --update-note`). The dev server has no service worker:
the script copies `frontend/dev/release-notes.fixture.json`, which carries three
versions, into `frontend/public/release-notes.json`, and the application offers a
fake version once you are signed in (`frontend/src/dev/updateNotesFixture.ts`).
“Update” reloads the tab without a popup; a new tab reopens it. For
the “waiting” state, cut the network in DevTools, make an entry, then
open a new tab. Without the option, and before any build, the script removes the
copy.

## Chunks of previous builds

Since v2.0.0, the code is split into chunks loaded on demand
(`assets/*.js`). When an update is applied, the new service worker
removes the old version's chunks from its cache; if the old page asks
for one again before reloading, it must come from the server. Since the build
empties `dist/`, it was no longer there, and nginx answered with the home page
instead of the JavaScript: a blank page until the next reload, seen on
staging when moving from 2.0.0 to 2.0.1 (2026-12-09).

Two safeguards in `react_frontend`, configured in `gurchon_hall.yml`:

- each deployment sets aside the files of `dist/assets/` that it replaces,
  in `~/projects/.kept-assets/<domain>/` (outside the clone), forgets those
  that no build has produced for 90 days (`react_frontend_keep_assets_days`),
  then copies back into the new build those it lacks. They arrive after the
  build: the service worker does not precache them;
- a file missing from `/assets/` gives a real 404, never the home page.

The first deployment carrying this safeguard only keeps what `dist/`
contains at that moment: the version it replaces, not the earlier ones.

## Commands

Always from `ops/`, in WSL:

```bash
cd /mnt/c/Users/Martin/Desktop/gurchon-hall/ops

# first run: certbot needs a contact address
LETSENCRYPT_CONTACT=<address> ansible-playbook gurchon_hall.yml

# the following ones
ansible-playbook gurchon_hall.yml

# the API alone, or the PWA alone
ansible-playbook gurchon_hall.yml --tags backend
ansible-playbook gurchon_hall.yml --tags frontend

# without re-reading the krcg catalogue
ansible-playbook gurchon_hall.yml -e gurchon_import_catalog=false

# staging, on main or on another branch
ansible-playbook gurchon_hall.yml -e deploy_env=staging
ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=my-branch

# go back to a specific release (front end and API together)
ansible-playbook gurchon_hall.yml -e gurchon_release_tag=v1.0.0
```

The contact address is only asked for if a certificate is missing; otherwise the
playbook stops before certbot. It does not appear in any file of the
repository.

`--tags deploy`, which the roles' READMEs suggest for a quick
redeployment, does not work here: in `fastapi_backend` and `react_frontend`, the
task that chooses the release or the branch does not have this tag, so that the
clone would start without a reference.
`--tags backend` and `--tags frontend` do the same work without this trap.

On staging, the playbook builds the front end with `VITE_APP_ENV=staging`: the PWA is named
“STAGING Gurchon Hall” (“GH Staging” under the icon) and its icon is turquoise instead
of red, so as not to confuse it with the production one when both are
installed. An already installed PWA can keep its old name for a long time: uninstall it
and reinstall it.

## What a run does

In order: backup of the database in place (if there is one) as
`~/backups/gurchon-hall/vtes-avant-deploiement-<date>.db`, API certificate,
clone, `uv sync`, Python 3.14 via uv, `alembic upgrade head`, systemd unit and
restart, API vhost, backup timer, front-end certificate,
front-end clone and build, front-end vhost; then the database is set back to `0600` and
the krcg catalogue is imported or updated (`scripts/import_catalog.py`, can be replayed
with no effect when nothing has changed). Since v2.9.0, the import writes the version of the
catalogue: each device compares it with its own when it opens online, and downloads the new catalogue
by itself if they differ (about 500 KB).

The API refuses to start against a database that is not at the head of the
migrations (`app/db/schema_check.py`). As the migration precedes the
restart, this guard only triggers if the migration fails:
that is intended.

## First account

On a new database, revision R8 created the legacy account (`id = 1`,
role `admin`) with an unusable password. Since sign-up is open,
claim it **before** giving the address to anyone, over SSH:

```bash
cd ~/projects/api-gurchon.spigushe.com/backend
uv run python scripts/manage_accounts.py claim-legacy --email <address> --username <name>
```

The password is typed at the keyboard (a real terminal is needed, not an Ansible
task). This is the account that can add a language (`POST /langues`).
The other `manage_accounts.py` commands (`set-password`, `set-role`,
`revoke-sessions`…) are run the same way.

## Logs

Since v1.1 (Lot 12), the API writes its logs as JSON to standard
output, one line per event, which systemd stores in journald:

- `http.request`, one per request: `method`, `route` (the template,
  `/decks/{deck_id}`, never the path or the query), `status`,
  `duration_ms`, and `user_id` when a session was recognised; level
  `error` from 500 upwards;
- `sync.batch`, one per `/sync` batch, written after the `COMMIT`: `size`,
  `applied`, `replayed`, `rejected`, refusals by reason (`rejected_by_code`) and
  by operation type; level `warning` if there are refusals.

No line carries an email address, password, token, request body,
search text or deck name. uvicorn's access log
is turned off by `UVICORN_ACCESS_LOG=false` in the unit (uvicorn reads
its options from the `UVICORN_*` variables, this is the equivalent of
`--no-access-log`): without it, every request would be written twice. The
setting goes through the environment so as not to modify the template of the
`fastapi_backend` role, copied from Barrin. uvicorn keeps its own startup
and shutdown lines, as text.

nginx's logs, however, keep the full path: `access_log` goes to syslog
(vhosts of `backend_website` and `react_frontend`). Since v1.2 (Lot 13), a
read of `/listes/<jeton>` therefore leaves in them the token of a public link, which is enough
to read the list as long as it has not been purged. Accepted: only the VPS
administrator reads these logs, and a shared list is already public to whoever has the link.
Do not pass them on as is.

Reading them, over SSH:

```bash
journalctl -u gurchon-api -f                      # continuously
journalctl -u gurchon-api -o cat --since today    # the message only, without the journald header

# the /sync batches (level warning: those that had refusals)
journalctl -u gurchon-api -o cat --since "7 days ago" | grep '"event":"sync.batch"'
journalctl -u gurchon-api -o cat --since "7 days ago" | grep '"event":"sync.batch"' | grep '"level":"warning"'

# the 500 errors
journalctl -u gurchon-api -o cat --since "7 days ago" | grep '"level":"error"'
```

The lines are compact, with no space after the colons: `grep` is enough,
with nothing to install on the VPS. journald stores all standard output at
priority `info`, whatever level is written in the line:
`journalctl -p err` therefore finds nothing, the level is read in the
`level` field.

To count `/sync` refusals over a longer period than journald keeps,
the idempotence journal is authoritative: `scripts/sync_report.py` reads it
read-only, by reason, operation type and day.

```bash
cd ~/projects/api-gurchon.spigushe.com/backend
uv run python scripts/sync_report.py vtes.db --since 2026-11-01
```

It also works on a backup brought back to the workstation (below), from
the repository's `backend/`:
`uv run python scripts/sync_report.py ../ops/sauvegardes/vtes-<date>.db`.

## Photos of the card scan

From v2.9.0, the photos live in `~/data/gurchon-scans` (`~/data/gurchon-scans-staging` on staging),
in mode `0700`: `pending/` holds the scans waiting for validation, `study/` the study set. The
playbook creates the folder, outside the clone. Every hour, the API deletes the scans more than 7
days old and the files its database does not know. **Two databases must therefore never share a
folder**, and a script run by hand must receive the one of the service.

**They are not backed up**: waiting scans last 7 days at most, and a copy would keep a photo its
owner has discarded. `npm run corpus:pull`, in `card-scan/`, brings the study set back to the
workstation, for an administrator account.

To import the 180 photos of the study, once per environment: copy the `card-scan-corpus` folder to
the VPS, then, from the `backend/` of the environment (here, production):

```bash
SCAN_PHOTO_DIR=~/data/gurchon-scans uv run python scripts/study_photos.py import ~/card-scan-corpus
```

Running it again only adds what is missing. It writes to no collection. `study_photos.py purge
--before <date>` counts the photos received before a date, and deletes them with `--yes`.

## Images of the promos

krcg has no image for some Black Chantry promos. `card-scan/data/promo-images.json` gives, for 71 of
them, the address of an image on Black Chantry's promo page. Before importing the catalogue, the
playbook downloads the ones that are missing into `~/data/gurchon-promos` (`-staging` on staging) and
crops them to the edge of the card; the API serves them. The site refuses quick requests: one image
every 4 seconds, so about five minutes the first time. A refusal stops the downloads, not the
deployment: the next one goes on, and until then the usual image of the card is shown.

The folder is not backed up: it can be downloaded again. These images are copies, where those of krcg
are only linked. Black Chantry publishes them itself: no separate agreement is asked for
(`docs/lots/22-card-scan/decisions.md`).

## Backups and restore

Two sources of copies, both made through SQLite's backup API
(`scripts/compare_db.py backup`), consistent even while the service is running: one
before each deployment, one every night at 03:30 UTC
(`gurchon-hall-backup.timer`), in `~/backups/gurchon-hall/`. Copies older
than fourteen days are deleted on the VPS
(`-e gurchon_backup_keep_days=<n>` to change this). Since v1.1, a copy
is written under a hidden name (`.vtes-<date>.db.part`), renamed once finished:
a `vtes-*.db` file is always complete.

### Second copy on the workstation

On the VPS alone, the copies would be lost along with the server. `ops/fetch_backups.sh`
(Lot 12, P6) pulls them from the workstation, in WSL, with the playbook's
ssh key: it lists the server's copies through `ssh`, copies with `scp` those
that are missing from `ops/sauvegardes/`, checks the size, then renames. The
folder is ignored by git. Nothing is ever deleted, neither on the workstation nor on
the server: the workstation keeps everything it has received, well beyond the VPS's
fourteen days (about 4.5 MB per copy as of 2026-11-19, of the order of 1.6 GB a
year at one copy a night). An interrupted copy is retried on the
next run. Host and user come from `ops/hosts.ini`.

```bash
bash ops/fetch_backups.sh --dry-run               # what would be copied, without writing anything
bash ops/fetch_backups.sh                         # into ops/sauvegardes/
bash ops/fetch_backups.sh --environment staging   # staging pre-deployment copies, into ops/sauvegardes/staging/
bash ops/fetch_backups.sh --destination <folder>  # elsewhere
```

`ssh` runs in `BatchMode`: without a key accepted by the server, the script
fails at once instead of asking for a password.

These copies contain everything: account email addresses, password
hashes (Argon2id), collections, decks and games, but no usable
session (only the token digests are in the database). This is why
`ops/sauvegardes/` is in `.gitignore`, and must never be forced into a commit.

To run the copy every day, through the Windows task scheduler
calling WSL, in PowerShell:

```powershell
$action = New-ScheduledTaskAction -Execute "wsl.exe" -Argument "-e bash /mnt/c/Users/Martin/Desktop/gurchon-hall/ops/fetch_backups.sh"
$trigger = New-ScheduledTaskTrigger -Daily -At 10:00
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName "gurchon-hall - sauvegardes" -Action $action -Trigger $trigger -Settings $settings
```

`-StartWhenAvailable` catches up on a missed run, when the workstation was off at the
set time. The task runs when the session is open; a failure (server
unreachable) can be read in the task history and is caught up on the
next run, as long as the copy is less than fourteen days old on the VPS.

A copy brought back can be checked without installing anything more, from the
repository's `backend/`:

```bash
uv run python scripts/compare_db.py snapshot ../ops/sauvegardes/vtes-<date>.db releve.json   # integrity_check and foreign_key_check at the top of the output
```

### Restoring a copy

On the VPS:

```bash
sudo systemctl stop gurchon-api
cd ~/projects/api-gurchon.spigushe.com/backend
cp vtes.db vtes.db.avant-restauration
cp ~/backups/gurchon-hall/vtes-<date>.db vtes.db && chmod 600 vtes.db
sudo systemctl start gurchon-api
```

A copy older than the deployed release will be refused at startup if
a migration separates them: upgrade the database (`uv run alembic upgrade head`)
or go back to the release of that time.

The photos of the card scan do not come back with the database: within an hour, the API deletes
the ones the restored copy does not know. To keep those of the study set, copy
`~/data/gurchon-scans/study` elsewhere before starting the service. A scan whose photo is gone can
still be validated.

## After each release to production

Once the release is online and checked, in the closing PR: add the version's
entry at the top of `docs/CHANGELOG.md` (date of release to production, tag,
revisions, contents, link to the lot's `decisions.md`), update the current
state at the top of `CLAUDE.md` and the lot's status in `docs/roadmap.md` and
`docs/README.md`.

## Rollback

`-e gurchon_release_tag=<tag>` redeploys an earlier release. The
migrations, however, do not all downgrade by themselves: if the faulty release
brought one, the old one will refuse to start against the migrated database.
In that case, restore the `vtes-avant-deploiement-…` copy taken just before
the faulty deployment, then redeploy the old release. Several downgrades
refuse to run on a populated database (`docs/reference/modele-donnees.md`), and restoring
is safer in any case.

## To check by hand after the first go-live

What the local network over `http://` never allowed us to observe (Search lot,
Lots 8 and 9):

- Chrome's Application panel: manifest, service worker *activated*;
- installation on a phone, then opening in aeroplane mode;
- the answer of `navigator.storage.persist()`;
- “Copy” on the VDB export, which must write to the clipboard instead of
  selecting the text;
- the upgrade of the IndexedDB database of an already used device, if there is one.

After the deployment of v1.1 (Lot 12, F):

- `systemctl show gurchon-api -p Environment` lists `UVICORN_ACCESS_LOG=false`
  and `LOG_LEVEL=INFO`;
- `journalctl -u gurchon-api -o cat -n 20` shows, for a request, only the
  `http.request` JSON line, without uvicorn's `INFO: … "GET /moi HTTP/1.1" 200`
  line;
- after an entry synced from the phone, a `sync.batch` line;
- `bash ops/fetch_backups.sh` copies the following night's backup, and
  no `.vtes-*.db.part` is left lying in `~/backups/gurchon-hall/`.

After that of v1.2 (Lot 13, F; full checklist in
`docs/lots/13-partage/plan.md`, “Progress on F”):

- `curl -si https://api-gurchon.spigushe.com/listes/zzzzzzzz` gives 404, without
  `Set-Cookie`;
- a link created from the application opens in a private window, and the
  corresponding `http.request` line carries `/listes/{token}`, never the token;
- a purge takes it down, within a minute at most.

Rollback from v1.2: R16 cannot be downgraded as soon as a link exists.
Restore the pre-deployment copy (links created since are lost),
then redeploy `v1.1.1`.

After that of v1.2.1 (Report lot, F; full checklist in
`docs/lots/13b-compte-rendu/plan.md`, “Progress on F”):

- `curl -si https://api-gurchon.spigushe.com/comptes-rendus/zzzzzzzz` gives 404,
  without `Set-Cookie`;
- on staging only: a shared report opens in a private
  window, and the `http.request` line carries `/comptes-rendus/{token}`, never the
  token; printing the page gives the PDF of the handoff, on Chrome for Windows
  and Chrome for Android.

At each release, the scenarios that write data (entries,
links, purges, reports) are played on staging: production only
receives read-only observations or real entries (instruction of
2026-11-26).

Rollback from v1.2.1: R17 cannot be downgraded as soon as a report
exists. Restore the pre-deployment copy (reports created since
are lost), then redeploy `v1.2.0`.

After that of v1.2.2 (full checklist in `docs/lots/13c-retours-usage/plan.md`,
“Progress of F”):

- `curl -s https://api-gurchon.spigushe.com/health` returns version `1.2.2`, and
  the footer of the Account screen says “Application 1.2.2 · Server 1.2.2”;
- after setting the name to display in the Account screen (on staging, or a
  real entry in production), an `http.request` line carries `"method":"PATCH"`,
  `"route":"/moi"` and `"status":200`, without the name;
- a device that has visited before keeps its IndexedDB database at version 8: v1.2.2
  adds neither a Dexie version nor a `/sync` operation type.

Rollback from v1.2.2: R19 cannot be downgraded as soon as an account has a name
to display, R18 as soon as a report has the “Include my table notes” box
unticked. Restore the pre-deployment copy (entries made since are
lost, names and settings included), then redeploy `v1.2.1`. A
`tournament.update` carrying `include_my_notes`, still queued on a device
still on v1.2.2, would be refused by the v1.2.1 API (422, unknown field) and isolated
by the bisection: request it again once the shell has come back down.

After that of v2.0.0 (Lot 14; full checklist in
`docs/lots/14-inventaires/recette.md`, section 5):

- `curl -s https://api-gurchon.spigushe.com/health` returns version `2.0.0`, and
  the footer of the Account screen says “Application 2.0.0 · Server 2.0.0”;
- `curl -si https://api-gurchon.spigushe.com/inventaires` gives 401, without
  `Set-Cookie`;
- on the VPS, from `backend/`, `uv run python scripts/manage_accounts.py check-me`
  without `--fix`: no account without “Me” or without “Unsorted”;
- after a first real entry in a storage place, a `sync.batch` line
  carries `inventory.*` or `stock.transfer` types;
- on each device, once the banner is accepted, the IndexedDB database is at 100
  in the Application panel (Dexie 10), and the Collection opens in the
  “All” view with the previous total. No second storage place should be created as long as a
  device of the account is still on the v1.2.2 shell.

Rollback from v2.0.0: R20 cannot be downgraded as soon as an account has a
second storage place, an entry or a deck targets a storage place other than
“Unsorted”, a storage-place operation is in the journal or an “Unsorted”
carries a note. Restore the pre-deployment copy (everything entered
since is lost, storage places included), then redeploy with
`-e gurchon_release_tag=v1.2.2`. An `inventory.*` or `stock.transfer` operation
still queued would be refused by the v1.2.2 API and isolated by the bisection:
enter it again after upgrading again. Rehearsed on staging on 2026-12-08
(`docs/lots/14-inventaires/recette.md`, T13): a queued storage-place creation
is refused with 422 and the rest of the queue goes through. A device already upgraded
to Dexie 10 has nothing to do: the v1.2.2 shell, once the banner is accepted,
opens on that database and syncs its entries. The banner appears within a
few minutes on a device on v2.0.0, which polls the server's version.
If a device's Collection seemed wrong, wait until its queue is empty,
then clear the site data (Application panel, “Clear site data”):
the mirror is reloaded at the next sign-in.

After that of v2.0.1 (all observed on 2026-12-09):

- `curl -s https://api-gurchon.spigushe.com/health` returns version `2.0.1`, and
  the home page carries the title “Gurchon Hall: VTES collection, decks and
  results”;
- `https://gurchon.spigushe.com/release-notes.json` contains the body of
  release `v2.0.1` (the two notes tasks of `react_frontend` in `ok` or
  `changed`; on staging, they are skipped and the file is deleted);
- the v2.0.0 entry chunk (`/assets/index-BfJ86yEv.js`) still gives
  `200 application/javascript`, and a file missing from `/assets/` gives 404;
- on a device on v2.0.0, “Update” moves to v2.0.1 without a blank
  page. The popup and its notes only appear at the following update.

Rollback from v2.0.1: no new revision, `/sync` type or Dexie
version. `-e gurchon_release_tag=v2.0.0` is enough; the v2.0.1
chunks keep being served for pages still open.

After that of v2.1.0 (observed on 2026-12-09):

- `curl -s https://api-gurchon.spigushe.com/health` returns version `2.1.0`,
  as does staging;
- `https://gurchon.spigushe.com/release-notes.json` contains the body of
  release `v2.1.0`;
- bulk deletion was tried on staging before production; the
  defect in the available copies of a line played by a deck was found there, and
  its fix reproduced then checked on the development database before
  moving the tag (`docs/lots/hors-lot/decisions.md`).

Rollback from v2.1.0: no new revision, `/sync` type or Dexie
version (bulk deletion writes `stock.delete` and
`stock.upsert` operations). `-e gurchon_release_tag=v2.0.1` is enough; a queue waiting on
a device replays as is on v2.0.1.

Rollback from v2.3.0: no Alembic revision, no data to
restore. `-e gurchon_release_tag=v2.2.0` is enough. The `deck.status` column
stayed in the database without being read or written by v2.3: v2.2 reads it back with the
values from before v2.3 (“In preparation” for a deck created since, the default
value). The former “Assembled” (“Monté”) statuses therefore reappear as they were, even
for a deck that v2.3 showed as “In preparation”. A queue written in v2.3
replays on v2.2: the `deck.update` `proxy_allowed: true` that v2.3 sends before
a proxy line is accepted, and a `deck.update` without `status` leaves the
stored status where it is. In v2.2, the server does not remove the proxy
permission, and v2.3 no longer sends it: after a rollback, it stays ticked
on a deck that became complete in v2.3, with no harm.

Rollback from v2.4.0: v2.4 brings R21 (`c18e5a7d3f20`), and the
role only upgrades. Redeploying `-e gurchon_release_tag=v2.3.0` on a
database at `c18e5a7d3f20` fails: v2.3 does not know this revision and the API
refuses to start. The downgrade, `uv run alembic downgrade af86e280b054` on the
VPS from the v2.4 code, is refused before any change as soon as a
`deck_card.reprint` is in the journal, because removing it would cause its
replay to be applied again. That has been the case in production since the first change of printing,
on 2026-12-14 at 17:38 UTC. It is therefore necessary to restore the copy
`vtes-avant-deploiement-20261214T173159Z.db` (everything entered since is
lost, see “Restoring a copy”), then redeploy v2.3.0. A
`deck_card.reprint` still queued on a device is refused with 422 by v2.3
and isolated by the bisection: redo it after upgrading again.

Rollback from v2.5.0: v2.5 brings R22 (`d4b7e2a9c615`), and the
role only upgrades. Redeploying `-e gurchon_release_tag=v2.4.0` on a
database at `d4b7e2a9c615` fails: v2.4 does not know this revision and the API
refuses to start. It is first necessary to downgrade, on the VPS, from the
v2.5 code: `uv run alembic downgrade c18e5a7d3f20`. The downgrade is refused,
before any change, as soon as a loan exists or a loan operation
is in the journal (type `loan.*`, kind `loan` or `loan_id` filled in), hence as soon as
the first synced loan; nor can it be rendered offline
(`--sql`). As of 2026-12-28, the day of the release to production, no loan
existed yet. Past the first loan, it is necessary to restore the copy
`vtes-avant-deploiement-20261228T154446Z.db` (everything entered since
is lost, see “Restoring a copy”), then redeploy v2.4.0. A
`loan.*` operation still queued on a device is refused with 422 by
v2.4 and isolated by the bisection: redo it after upgrading again. The v2.4
shell, which declares version 10, opens an IndexedDB database already upgraded to
version 11 without a `VersionError` and leaves the `loans` store intact (Dexie 4,
checked at Lot 7, `frontend/src/offline/README.md`).

Rollback from v2.5.1: no revision or Dexie version, the database
stays at `d4b7e2a9c615`. Redeploying `-e gurchon_release_tag=v2.5.0` is enough, without
restoring a copy (that of the deployment is
`vtes-avant-deploiement-20261229T150337Z.db`). A queue written in v2.5.1
replays on v2.5.0, except a `loan.update` carrying `base_lines` (D37):
v2.5.0 refuses it with 422, the bisection isolates it, the refusal shows in
Sync and the action is done again. Starlette goes back down to 1.6.0 with the
v2.5.0 `uv.lock`. As of 2026-12-29, production still had no
loan: downgrading R22, to return to v2.4, was still possible.

Rollback from v2.6.0: v2.6 brings R23 (`e5c9a1f37b24`), and the
role only upgrades. Redeploying `-e gurchon_release_tag=v2.5.1` on a
database at `e5c9a1f37b24` fails: v2.5 does not know this revision and the API
refuses to start. It is first necessary to downgrade, on the VPS, from the
v2.6 code: `uv run alembic downgrade d4b7e2a9c615`. The downgrade is refused,
before any change, as soon as a tutorial progress record exists or a
`tutorial.record` is in the journal, hence as soon as the first tutorial finished or
left, “Later” and “Hide” included. That has been the case in production since
2026-12-29 at 23:39 UTC. It is therefore necessary to restore
the copy `vtes-avant-deploiement-20261229T233535Z.db` (everything entered since is
lost, see “Restoring a copy”), then redeploy v2.5.1. A
`tutorial.record` still queued on a device is refused with 422 by v2.5 and
isolated by the bisection: redo it after upgrading again. The nginx compression
of the front-end files comes from the role and not from the code: a rollback launched
from the up-to-date repository keeps it.

Rollback from v2.7.0: no revision or Dexie version, the database stays
at `e5c9a1f37b24`. Redeploying `-e gurchon_release_tag=v2.6.0` is enough, without
restoring a copy (that of the deployment is
`vtes-avant-deploiement-20261230T231448Z.db`). A game received from Master of the Night and still queued carries
`played_decklist`: v2.6.0 refuses it with 422, the bisection isolates it, and it is
entered again by hand. A final recorded with a Game Win under 2 VP stays readable, but
v2.6.0 refuses to modify it as long as the Game Win is ticked. Game links
no longer open a pre-filled game.

Rollback from v2.7.1: no revision or Dexie version, the database stays at
`e5c9a1f37b24` and only the version number of the back end changes. Redeploying
`-e gurchon_release_tag=v2.7.0` is enough, without restoring a copy (that of the
deployment is `vtes-avant-deploiement-20261231T184116Z.db`). A queue written in v2.7.1
replays as is on v2.7.0: the notes taken from VDB go through the existing `deck.update`.

Rollback from v2.8.0: v2.8 brings R24 (`a7d3c1e94b60`), and v2.7 refuses to start on a
database it does not know. First downgrade, on the VPS, from the v2.8 code:
`uv run alembic downgrade e5c9a1f37b24`. The downgrade is refused, before any change, as
soon as an account has chosen an interface or card language, an `account.*` operation is
in the journal or a refusal has been recorded with its code. After that, restore the
copy `vtes-avant-deploiement-20261231T212745Z.db` (everything entered since
is lost, see “Restoring a copy”), then redeploy `-e gurchon_release_tag=v2.7.1`. An
`account.*` operation still queued on a device is refused with 422 by v2.7 and isolated by
the bisection: choose the language again after upgrading.

Rollback from v2.9.0: v2.9 brings R25 (`c4e8b2f71a35`) and R26 (`f1d6a93b7c28`), which v2.8 does not know. First downgrade, on
the VPS, from the v2.9 code: `uv run alembic downgrade a7d3c1e94b60`. R26 comes off
without loss of user data: only the version of the catalogue goes.
That of R25 is refused, as soon as a scan, a study photo, a `tester` account, an answer about sharing or a
scan operation in the journal exists: in practice, from the first scan, and from the import of the
study set. The database then stays at R25: run `uv run alembic upgrade head` to start v2.9 again, then
`uv run python scripts/import_catalog.py`, which writes the version of the catalogue back. To go
back to v2.8 all the same, restore the copy `vtes-avant-deploiement-20270101T210257Z.db`, then redeploy
`-e gurchon_release_tag=v2.8.0`. v2.8 does not know the photo folder and deletes nothing there: empty
`~/data/gurchon-scans/pending` by hand.
