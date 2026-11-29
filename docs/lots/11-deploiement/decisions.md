# Décisions : Lot 11, Déploiement (v1.0.0)

> Statut : clos le 2026-11-17, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 11, Déploiement (v1.0.0)
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 11 (2026-11-17 ; guide complet dans `docs/reference/deploiement.md`) :

- **Le Lot 10 devient facultatif**, décision de l'utilisateur : le Lot 11 ne dépend
  plus du portage. *Retiré le même jour, après la mise en ligne*, avec la
  décorrélation de gurchon-hall et de barrins-project (§1).
- **Le playbook vit dans ce dépôt** (`ops/`), décision de l'utilisateur : son
  `ansible.cfg` pointe vers `../../barrins-project/ops/my-server` pour les rôles,
  l'inventaire et le coffre, et le jeton GitHub est celui de Barrin. Aucun fichier
  de barrins-project n'est modifié ; les deux dépôts doivent être côte à côte.
  *Remplacé le 2026-11-17, après la mise en ligne* (O1 de
  `docs/roadmap-v2-proposition.md`) : les cinq rôles utilisés sont copiés tels
  quels dans `ops/roles/` (commit `3c5b48cd` de barrins-project), avec
  l'inventaire (`ops/hosts.ini`), la collection requise (`ops/requirements.yml`)
  et un jeton propre (`ops/secrets/github/token.txt`, ignoré par git). Aucun
  coffre : aucun rôle n'en lit. Les deux projets ne partagent plus que le VPS.
- **Rôles de Barrin repris tels quels**, plus un rôle local,
  `gurchon_sqlite_backup` (script, service et minuteur systemd), Barrin ne
  sauvegardant que du PostgreSQL. Deux domaines, `gurchon.spigushe.com` et
  `api-gurchon.spigushe.com` (choix de l'utilisateur), parce que `react_frontend`
  et `backend_website` écrivent chacun leur vhost ; c'est la disposition du
  développement, cookie `SameSite=Lax` compris, les deux hôtes étant du même site.
  Ports 8031 et 8531 (staging), à la suite de ceux de Barrin.
- **Production sur release, staging sur branche**, comme chez Barrin ; une seule
  variable, `gurchon_release_tag`, fixe la release du front et de l'API ensemble.
- **Base SQLite au chemin par défaut** (`backend/vtes.db` du clone de l'API, en
  `0600`), celui que vise la migration lancée par `fastapi_backend` ; ignorée par
  git, elle survit aux mises à jour du clone. Pas de `.env` : deux variables dans
  l'unité systemd, `BACKEND_CORS_ORIGINS` et `FORWARDED_ALLOW_IPS`.
- **Rien à reconfigurer pour la limitation de débit** derrière nginx, contre ce que
  le Lot 6 prévoyait : uvicorn lit `X-Forwarded-For` depuis 127.0.0.1 et garde
  l'adresse ajoutée par nginx. Vérifié sur une installation de production locale.
- **Le catalogue krcg se réimporte à chaque passage**, l'import étant rejouable
  (`-e gurchon_import_catalog=false` pour s'en passer).
- **L'adresse de contact de Let's Encrypt n'est dans aucun fichier** : elle se passe
  par `LETSENCRYPT_CONTACT` et n'est exigée que s'il manque un certificat.
- **`ops/**` en LF** (`.gitattributes`), le poste ayant `core.autocrlf=true` : un
  gabarit de script en CRLF ne tournerait pas sur le serveur.

Appliqué le 2026-11-17 (première mise en ligne, v1.0.0) :

- **Le domaine est `spigushe.com`**, pas `spigushe.org` comme l'écrivait d'abord le
  playbook. `spigushe` est aussi le nom de l'hôte dans l'inventaire de Barrin et de
  l'utilisateur SSH, d'où la confusion ; `spigushe.org` n'est même pas enregistré, et
  certbot a échoué en NXDOMAIN au premier passage. Les quatre enregistrements A
  (`gurchon`, `api-gurchon` et leurs `-staging`) pointent vers 146.59.146.57.
- **Une pré-release ne compte pas** : le rôle `fastapi_backend` lit
  `GET /releases/latest`, que GitHub ne fait jamais pointer vers une pré-release, et
  s'arrête sur « has no GitHub release yet » alors qu'une release existe. La v1.0.0,
  publiée d'abord en pré-release, a été passée en release complète.
- **Vérifié sur téléphone** : application en ligne en HTTPS, PWA fonctionnelle.

Limites connues après la première mise en ligne :

- **Vérifications HTTPS encore à relever** : la copie par le presse-papiers à
  l'export VDB (Lot 9) et la réponse de `persist()` (lot Chercher). *Relevées le
  2026-11-20 sur la production v1.0 (Lot 12, A0) : copie conforme, `persist()` à
  `persisted` dans la PWA installée sur un poste Windows.*
- **Tag et release à réaligner** : la v1.0.0 a été coupée avant la correction du
  domaine dans `ops/` et la doc ; le code déployé n'en dépend pas (le playbook
  tourne depuis le poste), mais la release ne reflète pas l'état du dépôt. *Soldé
  par la v1.1.0 (Lot 12, P7)* : tag `v1.1.0` sur `ddb2cf3`, tête de `main` au
  déploiement.
- **`--tags deploy` ne marche pas** avec les rôles de Barrin (le choix de la
  release n'a pas ce tag) : utiliser `--tags backend` ou `--tags frontend`.
- **Sauvegardes sur le VPS seulement**, quatorze jours : à recopier ailleurs à la
  main. *Soldé au Lot 12 (P6)* : `ops/fetch_backups.sh`, lancé dans WSL, les recopie
  dans `ops/sauvegardes/`, ignoré par git.
- **Build du front sur le serveur**, par `npm install` et non `npm ci` (rôle de
  Barrin).
