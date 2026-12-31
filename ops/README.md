# ops

Ansible go-live playbook for gurchon-hall, self-contained since
2026-11-17: roles (`roles/`), inventory (`hosts.ini`) and GitHub token
(`secrets/github/token.txt`, ignored by git) are in this directory. The roles
`github_token`, `register_ssl`, `fastapi_backend`, `backend_website` and
`react_frontend` are copied from barrins-project (`ops/my-server/roles/`,
commit `3c5b48cd`) without modification; `gurchon_sqlite_backup` is specific to
gurchon. The two projects share the VPS, no longer any file.

```bash
cd ops
ansible-galaxy collection install -r requirements.yml              # once
LETSENCRYPT_CONTACT=<address> ansible-playbook gurchon_hall.yml    # first run
ansible-playbook gurchon_hall.yml -e deploy_env=staging            # staging
```

`fetch_backups.sh` copies to the workstation, into `sauvegardes/` (ignored by
git), the SQLite backups taken on the VPS, without ever deleting anything:

```bash
bash fetch_backups.sh --dry-run
bash fetch_backups.sh
```

Prerequisites, domains, logs, backups, first account and rollback:
[`docs/reference/deploiement.md`](../docs/reference/deploiement.md).
