# Decisions: Lot 11, Deployment (v1.0.0)

> Status: closed on 2026-11-17, text copied on 2026-11-28 from the “Decisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Lot 11, Deployment (v1.0.0)
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullets) was touched up on 2026-11-29. A decision replaced since then stays in it, with its
“*Amended*” or “*Settled*” note from the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
stood at commit `5376a8c`.

Settled during Lot 11 (2026-11-17; full guide in `docs/reference/deploiement.md`):

- **Lot 10 becomes optional**, the user's decision: Lot 11 no longer depends
  on the port. *Withdrawn the same day, after going live*, with the
  decoupling of gurchon-hall and barrins-project (§1).
- **The playbook lives in this repository** (`ops/`), the user's decision: its
  `ansible.cfg` points to `../../barrins-project/ops/my-server` for the roles,
  the inventory and the vault, and the GitHub token is Barrin's. No file
  of barrins-project is modified; the two repositories must sit side by side.
  *Replaced on 2026-11-17, after going live* (O1 of
  `docs/roadmap.md`): the five roles in use are copied as
  they are into `ops/roles/` (commit `3c5b48cd` of barrins-project), along with
  the inventory (`ops/hosts.ini`), the required collection (`ops/requirements.yml`)
  and a token of its own (`ops/secrets/github/token.txt`, ignored by git). No
  vault: no role reads one. The two projects now share only the VPS.
- **Barrin's roles taken over as they are**, plus one local role,
  `gurchon_sqlite_backup` (script, systemd service and timer), since Barrin only
  backs up PostgreSQL. Two domains, `gurchon.spigushe.com` and
  `api-gurchon.spigushe.com` (the user's choice), because `react_frontend`
  and `backend_website` each write their own vhost; it is the development
  layout, `SameSite=Lax` cookie included, the two hosts being of the same site.
  Ports 8031 and 8531 (staging), following on from Barrin's.
- **Production on release, staging on branch**, as at Barrin; a single
  variable, `gurchon_release_tag`, sets the release of the front end and the API together.
- **SQLite database at the default path** (`backend/vtes.db` of the API clone, in
  `0600`), the one targeted by the migration that `fastapi_backend` runs; ignored by
  git, it survives updates of the clone. No `.env`: two variables in
  the systemd unit, `BACKEND_CORS_ORIGINS` and `FORWARDED_ALLOW_IPS`.
- **Nothing to reconfigure for rate limiting** behind nginx, contrary to what
  Lot 6 expected: uvicorn reads `X-Forwarded-For` from 127.0.0.1 and keeps
  the address added by nginx. Checked on a local production installation.
- **The krcg catalogue is reimported on every run**, the import being replayable
  (`-e gurchon_import_catalog=false` to skip it).
- **The Let's Encrypt contact address is in no file**: it is passed
  through `LETSENCRYPT_CONTACT` and is only required if a certificate is missing.
- **`ops/**` in LF** (`.gitattributes`), since the workstation has `core.autocrlf=true`: a
  script template in CRLF would not run on the server.

Applied on 2026-11-17 (first go-live, v1.0.0):

- **The domain is `spigushe.com`**, not `spigushe.org` as the playbook first had
  it. `spigushe` is also the name of the host in Barrin's inventory and of
  the SSH user, hence the confusion; `spigushe.org` is not even registered, and
  certbot failed with NXDOMAIN on the first run. The four A records
  (`gurchon`, `api-gurchon` and their `-staging`) point to 146.59.146.57.
- **A pre-release does not count**: the `fastapi_backend` role reads
  `GET /releases/latest`, which GitHub never makes point to a pre-release, and
  stops on “has no GitHub release yet” even though a release exists. v1.0.0,
  first published as a pre-release, was turned into a full release.
- **Checked on a phone**: application online over HTTPS, PWA working.

Known limitations after the first go-live:

- **HTTPS checks still to be recorded**: the clipboard copy in the
  VDB export (Lot 9) and the answer of `persist()` (Search lot). *Recorded on
  2026-11-20 on the v1.0 production (Lot 12, A0): copy identical, `persist()` at
  `persisted` in the PWA installed on a Windows machine.*
- **Tag and release to realign**: v1.0.0 was cut before the domain fix
  in `ops/` and the docs; the deployed code does not depend on it (the playbook
  runs from the workstation), but the release does not reflect the state of the repository. *Settled
  by v1.1.0 (Lot 12, P7)*: tag `v1.1.0` on `ddb2cf3`, head of `main` at
  deployment.
- **`--tags deploy` does not work** with Barrin's roles (the choice of the
  release does not carry that tag): use `--tags backend` or `--tags frontend`.
- **Backups on the VPS only**, fourteen days: to be copied elsewhere by
  hand. *Settled in Lot 12 (P6)*: `ops/fetch_backups.sh`, run in WSL, copies them
  into `ops/sauvegardes/`, ignored by git.
- **Front end built on the server**, with `npm install` and not `npm ci` (Barrin's
  role).
