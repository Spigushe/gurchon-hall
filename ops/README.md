# ops

Playbook Ansible de mise en ligne de gurchon-hall, autonome depuis le
2026-11-17 : rôles (`roles/`), inventaire (`hosts.ini`) et jeton GitHub
(`secrets/github/token.txt`, ignoré par git) sont dans ce dossier. Les rôles
`github_token`, `register_ssl`, `fastapi_backend`, `backend_website` et
`react_frontend` sont copiés de barrins-project (`ops/my-server/roles/`,
commit `3c5b48cd`) sans modification ; `gurchon_sqlite_backup` est propre à
gurchon. Les deux projets partagent le VPS, plus aucun fichier.

```bash
cd ops
ansible-galaxy collection install -r requirements.yml              # une fois
LETSENCRYPT_CONTACT=<adresse> ansible-playbook gurchon_hall.yml   # premier passage
ansible-playbook gurchon_hall.yml -e deploy_env=staging            # staging
```

`fetch_backups.sh` recopie sur le poste, dans `sauvegardes/` (ignoré par
git), les sauvegardes SQLite prises sur le VPS, sans jamais rien supprimer :

```bash
bash fetch_backups.sh --dry-run
bash fetch_backups.sh
```

Prérequis, domaines, journaux, sauvegardes, premier compte et retour arrière :
[`docs/reference/deploiement.md`](../docs/reference/deploiement.md).
