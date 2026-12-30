# Mise en service

> Statut : référence, tenu à jour à chaque mise en service
> Lot : 11, Playbook Ansible de déploiement, puis chaque version
> Voir aussi : [qa-crap.md](qa-crap.md), `ops/README.md`

gurchon-hall est hébergé sur le même VPS que barrins-project, mais son
déploiement ne dépend plus de ce dépôt depuis le 2026-11-17 (O1 de
`docs/roadmap.md`). Le playbook Ansible `ops/gurchon_hall.yml`
assemble des rôles rangés dans `ops/roles/` : `github_token`, `register_ssl`,
`fastapi_backend`, `backend_website` et `react_frontend`, copiés de
barrins-project (`ops/my-server/roles/`, commit `3c5b48cd`) sans modification
(depuis, `react_frontend` a reçu les notes de release et la conservation des
fragments des builds précédents, voir plus bas),
et `gurchon_sqlite_backup`, propre à gurchon, Barrin ne sauvegardant que du
PostgreSQL. Les rôles copiés vivent désormais leur vie ici : une évolution chez
Barrin ne se reporte pas d'elle-même, et une correction faite ici ne remonte
pas là-bas. L'inventaire (`ops/hosts.ini`) est le seul fichier partagé dans
les faits, puisqu'il décrit le même serveur.

## Ce qui tourne où

| | Production | Staging (`-e deploy_env=staging`) |
| --- | --- | --- |
| PWA | `https://gurchon.spigushe.com` | `https://gurchon-staging.spigushe.com` |
| API | `https://api-gurchon.spigushe.com` | `https://api-gurchon-staging.spigushe.com` |
| Port local d'uvicorn | 8031 | 8531 |
| Service systemd | `gurchon-api` | `gurchon-api-staging` |
| Code déployé | dernière release GitHub | branche `main` |
| Sauvegarde quotidienne | oui, 03:30 UTC | non |

Le même VPS porte aussi, hors de l'application, l'outil de collecte de photos
de cartes, mis en ligne par un playbook à part (voir « Outil de collecte de
photos » en fin de page).

Deux domaines parce que les rôles de Barrin écrivent chacun leur vhost nginx :
`react_frontend` sert le build de la PWA, `backend_website` relaie l'API vers
uvicorn. C'est la disposition du développement (front sur 5173, API sur 8000),
déjà couverte par les e2e : le front appelle l'API avec
`credentials: "include"`, et les deux hôtes étant du même site
(`spigushe.com`), le cookie `SameSite=Lax` part bien.

Sur le serveur, l'API vit dans `~/projects/api-gurchon.spigushe.com/backend`,
la base dans `backend/vtes.db` de ce clone (le chemin par défaut, celui que
vise la migration lancée par `fastapi_backend`), en mode `0600`. Le fichier est
ignoré par git, et le rôle met le clone à jour par `git reset` sans jamais le
nettoyer : la base survit aux déploiements. Le front est cloné à part, dans
`~/projects/gurchon.spigushe.com`, et construit sur place avec Node 22.

L'API reçoit quatre variables, écrites dans l'unité systemd :
`BACKEND_CORS_ORIGINS` (l'origine de la PWA), `FORWARDED_ALLOW_IPS`
(`127.0.0.1`), `LOG_LEVEL` (`INFO`, `-e gurchon_log_level=<niveau>` pour
changer) et `UVICORN_ACCESS_LOG=false` (cf. « Journaux »). Pas de fichier
`.env` : l'application lit son environnement par `os.getenv` et n'a aucun
secret à recevoir, les sessions étant des jetons tirés au hasard dont seule
l'empreinte est en base. Tout le reste garde sa valeur par défaut, en
particulier `SESSION_COOKIE_SECURE` (vrai), `LOG_FORMAT` (`json`) et les coûts
Argon2.

La limitation de débit n'a pas eu à être reconfigurée derrière nginx, contre
ce que prévoyait le Lot 6. uvicorn 0.53 lit `X-Forwarded-For` quand la requête
vient d'une adresse de `FORWARDED_ALLOW_IPS`, et garde l'adresse la plus à
droite qui n'en fait pas partie, c'est-à-dire celle que nginx ajoute. Vérifié
le 2026-11-17 sur une installation de production locale : six connexions
depuis une même IP donnent cinq 401 puis un 429, six IP distinctes passent, et
une IP glissée par le client dans l'en-tête est ignorée.

## Avant le premier déploiement

1. **DNS.** Deux enregistrements A vers le VPS (146.59.146.57) :
   `gurchon.spigushe.com` et `api-gurchon.spigushe.com`, plus les deux
   `-staging` si on veut un staging. certbot les vérifie par HTTP au premier
   passage.
2. **Ansible.** Celui de WSL suffit (ansible-core 2.20), avec la collection
   de `ops/requirements.yml` :
   `ansible-galaxy collection install -r requirements.yml`. Aucun coffre
   Ansible : aucun des rôles ne lit de variable chiffrée.
3. **Jeton GitHub**, dans `ops/secrets/github/token.txt` (ignoré par git, mode
   `600`), sur le modèle de `token.txt.example`. Un jeton à grain fin limité à
   `Spigushe/gurchon-hall`, en lecture du contenu, suffit ; on peut aussi
   recopier celui de Barrin
   (`barrins-project/ops/my-server/secrets/github/token.txt`). Le jeton
   expire : celui du 2026-11-17 a cessé de servir le 2026-12-28, en pleine
   mise en production de la v2.5.0. Ce jour-là, le rôle de l'API est passé
   jusqu'au bout ; celui du front s'est arrêté à la lecture des notes de la
   release (401, masqué par `no_log`), après la migration et le redémarrage
   de l'API, si bien que
   l'ancienne coquille parle au nouveau serveur jusqu'au passage suivant.
   Remplacer le jeton et relancer le même `ansible-playbook` suffit. Vérifier
   sa date d'expiration avant une mise en production.
   Depuis la v2.5.1, le rôle du front lit les releases sans jeton : il ne s'en
   sert plus que pour cloner. Le rôle de l'API l'envoie encore pour trouver la
   dernière release.
4. **Une release.** La production déploie la dernière release GitHub du dépôt,
   comme chez Barrin. Sans release, le rôle s'arrête avec un message. La
   première sera la v1 : la publier depuis le commit à mettre en ligne.

## Notes de release dans l'application

Les notes des releases s'affichent dans l'application à deux endroits. Quand une
nouvelle version attend sur un appareil, une popup montre les notes de toutes les
versions publiées depuis celle qui tourne, jusqu'à celle qui s'installe, puis
propose « Mettre à jour ». Et l'écran Compte, comme le menu du compte au bureau,
ouvre le « Journal des versions » (`#/compte/versions`), qui montre toutes les
releases connues et signale celle de l'appareil.

À chaque déploiement de production, `react_frontend` lance
`files/release_notes.py` sur la machine qui déploie. Le script lit les releases
publiques du dépôt par l'API GitHub, sans jeton, et le rôle écrit le résultat
dans `frontend/public/release-notes.json` avant le build. Vite le copie à la
racine de `dist/`. Le fichier n'entre pas dans le precache : l'ancienne coquille
le lit sur le serveur, donc il décrit la version qui va s'installer.

Format du fichier :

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

Les quatre premiers champs décrivent la release déployée. Les coquilles v2.5.0
ne lisent qu'eux. `releases` va de la plus récente à la plus ancienne et commence
par la release déployée. Elle ne garde que les releases publiées, sans brouillon
ni pré-release, au plus égales à la release déployée, et 50 au plus.

Si la lecture échoue (réseau, erreur 4xx ou 5xx, quota de l'API sans jeton, pas
de release publiée pour l'étiquette), le déploiement continue. Le rôle supprime le
fichier, un message de débogage le dit, et la popup s'ouvre sans notes.
Relancer `ansible-playbook gurchon_hall.yml --tags frontend` l'écrit de nouveau.

Conséquences :

- le corps de la release s'écrit pour l'utilisateur, en Markdown simple : titres,
  paragraphes, listes, `**gras**`, `` `code` `` et liens (le reste s'affiche tel
  quel, `frontend/src/features/sync/releaseNotesMarkdown.ts`) ;
- une release retouchée après le déploiement ne change rien dans l'application
  avant le déploiement suivant ;
- le staging déploie une branche, sans release : le fichier est supprimé, la
  popup s'ouvre sans notes et le journal dit « Aucune note de version
  disponible. » ;
- la popup compare les versions par leurs numéros. Au retour arrière, aucune
  version n'est plus récente que l'appareil et elle s'ouvre sans notes ;
- l'appareil garde la dernière copie lue (`localStorage`). Hors ligne, le journal
  la montre ; sans copie, il dit qu'il se lit avec le réseau.

Pour relire la popup en local : `scripts/run.ps1 dev -UpdateNote` (ou
`scripts/run.sh dev --update-note`). Le serveur de dev n'a pas de service worker :
le script copie `frontend/dev/release-notes.fixture.json`, qui porte trois
versions, dans `frontend/public/release-notes.json`, et l'application offre une
version factice une fois connecté (`frontend/src/dev/updateNotesFixture.ts`).
« Mettre à jour » recharge l'onglet sans popup ; un nouvel onglet la rouvre. Pour
l'état « en attente », couper le réseau dans DevTools, faire une saisie, puis
ouvrir un nouvel onglet. Sans l'option, et avant tout build, le script retire la
copie.

## Fragments des builds précédents

Depuis la v2.0.0, le code est découpé en fragments chargés à la demande
(`assets/*.js`). Quand une mise à jour s'applique, le nouveau service worker
retire de son cache les fragments de l'ancienne version ; si l'ancienne page en
demande encore un avant de se recharger, il doit venir du serveur. Le build
vidant `dist/`, il n'y était plus, et nginx répondait la page d'accueil à la
place du JavaScript : page blanche jusqu'au rechargement suivant, vue sur le
staging au passage de 2.0.0 à 2.0.1 (2026-12-09).

Deux parades dans `react_frontend`, réglées dans `gurchon_hall.yml` :

- chaque déploiement met de côté les fichiers de `dist/assets/` qu'il remplace,
  dans `~/projects/.kept-assets/<domaine>/` (hors du clone), oublie ceux
  qu'aucun build n'a produits depuis 90 jours (`react_frontend_keep_assets_days`),
  puis recopie dans le nouveau build ceux qui lui manquent. Ils arrivent après le
  build : le service worker ne les precache pas ;
- un fichier absent de `/assets/` rend une vraie 404, jamais la page d'accueil.

Le premier déploiement qui porte cette parade ne garde que ce que `dist/`
contient à ce moment-là : la version qu'il remplace, pas les précédentes.

## Commandes

Toujours depuis `ops/`, dans WSL :

```bash
cd /mnt/c/Users/Martin/Desktop/gurchon-hall/ops

# premier passage : certbot a besoin d'une adresse de contact
LETSENCRYPT_CONTACT=<adresse> ansible-playbook gurchon_hall.yml

# les suivants
ansible-playbook gurchon_hall.yml

# l'API seule, ou la PWA seule
ansible-playbook gurchon_hall.yml --tags backend
ansible-playbook gurchon_hall.yml --tags frontend

# sans relire le catalogue krcg
ansible-playbook gurchon_hall.yml -e gurchon_import_catalog=false

# staging, sur main ou sur une autre branche
ansible-playbook gurchon_hall.yml -e deploy_env=staging
ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=ma-branche

# revenir à une release précise (front et API ensemble)
ansible-playbook gurchon_hall.yml -e gurchon_release_tag=v1.0.0
```

L'adresse de contact n'est demandée que s'il manque un certificat ; le
playbook s'arrête avant certbot sinon. Elle ne figure dans aucun fichier du
dépôt.

`--tags deploy`, que les README des rôles proposent pour un redéploiement
rapide, ne marche pas ici : dans `fastapi_backend` et `react_frontend`, la
tâche qui choisit la release ou la branche n'a pas ce tag, si bien que le
clone partirait sans référence.
`--tags backend` et `--tags frontend` font le même travail sans ce piège.

## Ce que fait un passage

Dans l'ordre : sauvegarde de la base en place (s'il y en a une) sous
`~/backups/gurchon-hall/vtes-avant-deploiement-<date>.db`, certificat de l'API,
clone, `uv sync`, Python 3.14 par uv, `alembic upgrade head`, unité systemd et
redémarrage, vhost de l'API, minuteur de sauvegarde, certificat du front,
clone et build du front, vhost du front ; puis la base repassée en `0600` et
le catalogue krcg importé ou mis à jour (`scripts/import_catalog.py`, rejouable
sans effet quand rien n'a changé).

L'API refuse de démarrer contre une base qui n'est pas à la tête des
migrations (`app/db/schema_check.py`). Comme la migration précède le
redémarrage, ce garde-fou ne se déclenche qu'en cas d'échec de la migration :
c'est voulu.

## Premier compte

Sur une base neuve, la révision R8 a créé le compte historique (`id = 1`,
rôle `admin`) avec un mot de passe inutilisable. L'inscription étant ouverte,
le réclamer **avant** de donner l'adresse à qui que ce soit, en SSH :

```bash
cd ~/projects/api-gurchon.spigushe.com/backend
uv run python scripts/manage_accounts.py claim-legacy --email <adresse> --username <nom>
```

Le mot de passe se saisit au clavier (il faut un vrai terminal, pas une tâche
Ansible). C'est ce compte qui peut ajouter une langue (`POST /langues`).
Les autres commandes de `manage_accounts.py` (`set-password`, `set-role`,
`revoke-sessions`…) se lancent de la même façon.

## Journaux

Depuis la v1.1 (Lot 12), l'API écrit ses journaux en JSON sur la sortie
standard, une ligne par événement, que systemd range dans journald :

- `http.request`, une par requête : `method`, `route` (le gabarit,
  `/decks/{deck_id}`, jamais le chemin ni la requête), `status`,
  `duration_ms`, et `user_id` quand une session a été reconnue ; niveau
  `error` à partir de 500 ;
- `sync.batch`, une par lot `/sync`, écrite après le `COMMIT` : `size`,
  `applied`, `replayed`, `rejected`, refus par motif (`rejected_by_code`) et
  par type d'opération ; niveau `warning` s'il y a des refus.

Aucune ligne ne porte d'adresse, de mot de passe, de jeton, de corps de
requête, de texte de recherche ni de nom de deck. Le journal d'accès
d'uvicorn est coupé par `UVICORN_ACCESS_LOG=false` dans l'unité (uvicorn lit
ses options dans les variables `UVICORN_*`, c'est l'équivalent de
`--no-access-log`) : sans cela, chaque requête serait écrite deux fois. Le
réglage passe par l'environnement pour ne pas modifier le gabarit du rôle
`fastapi_backend`, copié de Barrin. uvicorn garde ses propres lignes de
démarrage et d'arrêt, en texte.

Ceux de nginx, eux, gardent le chemin complet : `access_log` part dans syslog
(vhosts de `backend_website` et `react_frontend`). Depuis la v1.2 (Lot 13), une
lecture de `/listes/<jeton>` y laisse donc le jeton d'un lien public, qui suffit
à lire la liste tant qu'il n'est pas purgé. Accepté : seul l'administrateur du
VPS lit ces journaux, et une liste partagée est déjà publique pour qui a le lien.
Ne pas les transmettre tels quels.

Les lire, en SSH :

```bash
journalctl -u gurchon-api -f                      # en continu
journalctl -u gurchon-api -o cat --since today    # le message seul, sans l'en-tête de journald

# les lots /sync (niveau warning : ceux qui ont eu des refus)
journalctl -u gurchon-api -o cat --since "7 days ago" | grep '"event":"sync.batch"'
journalctl -u gurchon-api -o cat --since "7 days ago" | grep '"event":"sync.batch"' | grep '"level":"warning"'

# les erreurs 500
journalctl -u gurchon-api -o cat --since "7 days ago" | grep '"level":"error"'
```

Les lignes sont compactes, sans espace après les deux-points : `grep` suffit,
sans rien installer sur le VPS. journald range toute la sortie standard en
priorité `info`, quel que soit le niveau écrit dans la ligne :
`journalctl -p err` ne trouve donc rien, le niveau se lit dans le champ
`level`.

Pour compter les refus `/sync` sur une période plus longue que ce que garde
journald, le journal d'idempotence fait foi : `scripts/sync_report.py` le lit
en lecture seule, par motif, type d'opération et jour.

```bash
cd ~/projects/api-gurchon.spigushe.com/backend
uv run python scripts/sync_report.py vtes.db --since 2026-11-01
```

Il marche aussi sur une sauvegarde rapatriée sur le poste (ci-dessous), depuis
`backend/` du dépôt :
`uv run python scripts/sync_report.py ../ops/sauvegardes/vtes-<date>.db`.

## Sauvegardes et restauration

Deux sources de copies, toutes deux faites par l'API de sauvegarde de SQLite
(`scripts/compare_db.py backup`), cohérentes même service en marche : une
avant chaque déploiement, une chaque nuit à 03:30 UTC
(`gurchon-hall-backup.timer`), dans `~/backups/gurchon-hall/`. Les copies de
plus de quatorze jours sont effacées sur le VPS
(`-e gurchon_backup_keep_days=<n>` pour changer). Depuis la v1.1, une copie
s'écrit sous un nom caché (`.vtes-<date>.db.part`), renommé une fois fini :
un fichier `vtes-*.db` est toujours complet.

### Seconde copie sur le poste

Sur le VPS seul, les copies partiraient avec le serveur. `ops/fetch_backups.sh`
(Lot 12, P6) les tire depuis le poste, dans WSL, avec la clé ssh du
playbook : il liste les copies du serveur par `ssh`, recopie par `scp` celles
qui manquent dans `ops/sauvegardes/`, vérifie la taille, puis renomme. Le
dossier est ignoré par git. Rien n'est jamais supprimé, ni sur le poste ni sur
le serveur : le poste garde tout ce qu'il a reçu, bien au-delà des quatorze
jours du VPS (environ 4,5 Mo par copie au 2026-11-19, de l'ordre de 1,6 Go par
an au rythme d'une copie par nuit). Une copie interrompue est retentée au
passage suivant. Hôte et utilisateur viennent de `ops/hosts.ini`.

```bash
bash ops/fetch_backups.sh --dry-run               # ce qui serait recopié, sans rien écrire
bash ops/fetch_backups.sh                         # dans ops/sauvegardes/
bash ops/fetch_backups.sh --environment staging   # copies d'avant déploiement du staging, dans ops/sauvegardes/staging/
bash ops/fetch_backups.sh --destination <dossier> # ailleurs
```

`ssh` tourne en `BatchMode` : sans clé acceptée par le serveur, le script
échoue tout de suite au lieu de demander un mot de passe.

Ces copies contiennent tout : adresses des comptes, empreintes des mots de
passe (Argon2id), collections, decks et parties, mais aucune session
utilisable (seule l'empreinte des jetons est en base). C'est pourquoi
`ops/sauvegardes/` est dans `.gitignore`, à ne jamais forcer dans un commit.

Pour lancer la recopie chaque jour, par le planificateur de tâches de Windows
qui appelle WSL, dans un PowerShell :

```powershell
$action = New-ScheduledTaskAction -Execute "wsl.exe" -Argument "-e bash /mnt/c/Users/Martin/Desktop/gurchon-hall/ops/fetch_backups.sh"
$trigger = New-ScheduledTaskTrigger -Daily -At 10:00
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName "gurchon-hall - sauvegardes" -Action $action -Trigger $trigger -Settings $settings
```

`-StartWhenAvailable` rattrape une exécution manquée, poste éteint à l'heure
dite. La tâche tourne quand la session est ouverte ; un échec (serveur
injoignable) se lit dans l'historique de la tâche et se rattrape au passage
suivant, tant que la copie a moins de quatorze jours sur le VPS.

Une copie rapatriée se vérifie sans rien installer de plus, depuis `backend/`
du dépôt :

```bash
uv run python scripts/compare_db.py snapshot ../ops/sauvegardes/vtes-<date>.db releve.json   # integrity_check et foreign_key_check en tête de la sortie
```

### Restaurer une copie

Sur le VPS :

```bash
sudo systemctl stop gurchon-api
cd ~/projects/api-gurchon.spigushe.com/backend
cp vtes.db vtes.db.avant-restauration
cp ~/backups/gurchon-hall/vtes-<date>.db vtes.db && chmod 600 vtes.db
sudo systemctl start gurchon-api
```

Une copie plus ancienne que la release déployée sera refusée au démarrage si
une migration les sépare : remonter la base (`uv run alembic upgrade head`)
ou revenir à la release de l'époque.

## Après chaque mise en production

Une fois la release en ligne et vérifiée, dans la PR de clôture : ajouter l'entrée
de la version en tête de `docs/CHANGELOG.md` (date de mise en production, tag,
révisions, contenu, lien vers le `decisions.md` du lot), mettre à jour l'état
actuel en tête de `CLAUDE.md` et le statut du lot dans `docs/roadmap.md` et
`docs/README.md`.

## Retour arrière

`-e gurchon_release_tag=<tag>` redéploie une release antérieure. Les
migrations, elles, ne redescendent pas toutes seules : si la release fautive
en apportait une, l'ancienne refusera de démarrer contre la base migrée.
Dans ce cas, restaurer la copie `vtes-avant-deploiement-…` prise juste avant
le déploiement fautif, puis redéployer l'ancienne release. Plusieurs descentes
refusent de tourner sur une base peuplée (`docs/reference/modele-donnees.md`), et la restauration
est de toute façon plus sûre.

## À vérifier à la main après la première mise en ligne

Ce que le réseau local en `http://` n'a jamais permis de relever (lots Chercher,
8 et 9) :

- le panneau Application de Chrome : manifeste, service worker *activated* ;
- l'installation sur téléphone, puis l'ouverture en mode avion ;
- la réponse de `navigator.storage.persist()` ;
- « Copier » à l'export VDB, qui doit écrire dans le presse-papiers au lieu de
  sélectionner le texte ;
- la montée de la base IndexedDB d'un appareil déjà utilisé, s'il y en a un.

Après le déploiement de la v1.1 (Lot 12, F) :

- `systemctl show gurchon-api -p Environment` cite `UVICORN_ACCESS_LOG=false`
  et `LOG_LEVEL=INFO` ;
- `journalctl -u gurchon-api -o cat -n 20` ne montre, pour une requête, que la
  ligne JSON `http.request`, sans la ligne `INFO: … "GET /moi HTTP/1.1" 200`
  d'uvicorn ;
- après une saisie synchronisée depuis le téléphone, une ligne `sync.batch` ;
- `bash ops/fetch_backups.sh` recopie la sauvegarde de la nuit suivante, et
  aucun `.vtes-*.db.part` ne traîne dans `~/backups/gurchon-hall/`.

Après celui de la v1.2 (Lot 13, F ; checklist complète dans
`docs/lots/13-partage/plan.md`, « Avancement de F ») :

- `curl -si https://api-gurchon.spigushe.com/listes/zzzzzzzz` rend 404, sans
  `Set-Cookie` ;
- un lien créé depuis l'application s'ouvre dans une fenêtre privée, et la ligne
  `http.request` correspondante porte `/listes/{token}`, jamais le jeton ;
- une purge le fait tomber, en une minute au plus.

Retour arrière depuis la v1.2 : R16 ne redescend pas dès qu'un lien existe.
Restaurer la copie d'avant déploiement (les liens créés depuis sont perdus),
puis redéployer `v1.1.1`.

Après celui de la v1.2.1 (lot Compte-rendu, F ; checklist complète dans
`docs/lots/13b-compte-rendu/plan.md`, « Avancement de F ») :

- `curl -si https://api-gurchon.spigushe.com/comptes-rendus/zzzzzzzz` rend 404,
  sans `Set-Cookie` ;
- sur le staging seulement : un compte-rendu partagé s'ouvre dans une fenêtre
  privée, et la ligne `http.request` porte `/comptes-rendus/{token}`, jamais le
  jeton ; l'impression de la page donne le PDF du handoff, sur Chrome Windows
  et Chrome Android.

À chaque mise en service, les scénarios qui écrivent des données (saisies,
liens, purges, comptes-rendus) se jouent sur le staging : la production ne
reçoit que des relevés en lecture seule ou des saisies réelles (consigne du
2026-11-26).

Retour arrière depuis la v1.2.1 : R17 ne redescend pas dès qu'un compte-rendu
existe. Restaurer la copie d'avant déploiement (les comptes-rendus créés depuis
sont perdus), puis redéployer `v1.2.0`.

Après celui de la v1.2.2 (checklist complète dans `docs/lots/13c-retours-usage/plan.md`,
« Avancement de F ») :

- `curl -s https://api-gurchon.spigushe.com/health` rend la version `1.2.2`, et
  le pied de l'écran Compte dit « Application 1.2.2 · Serveur 1.2.2 » ;
- après un réglage du nom à afficher dans l'écran Compte (sur le staging, ou une
  saisie réelle en production), une ligne `http.request` porte `"method":"PATCH"`,
  `"route":"/moi"` et `"status":200`, sans le nom ;
- un appareil déjà venu garde sa base IndexedDB en version 8 : la v1.2.2 n'ajoute
  ni version Dexie ni type d'opération `/sync`.

Retour arrière depuis la v1.2.2 : R19 ne redescend pas dès qu'un compte a un nom
à afficher, R18 dès qu'un compte-rendu a la case « Inclure mes notes de table »
décochée. Restaurer la copie d'avant déploiement (les saisies faites depuis sont
perdues, noms et réglages compris), puis redéployer `v1.2.1`. Un
`tournament.update` portant `include_my_notes`, resté en file sur un appareil
encore en v1.2.2, serait refusé par l'API v1.2.1 (422, champ inconnu) et isolé
par la bissection : le redemander une fois la coquille redescendue.

Après celui de la v2.0.0 (Lot 14 ; checklist complète dans
`docs/lots/14-inventaires/recette.md`, section 5) :

- `curl -s https://api-gurchon.spigushe.com/health` rend la version `2.0.0`, et
  le pied de l'écran Compte dit « Application 2.0.0 · Serveur 2.0.0 » ;
- `curl -si https://api-gurchon.spigushe.com/inventaires` rend 401, sans
  `Set-Cookie` ;
- sur le VPS, depuis `backend/`, `uv run python scripts/manage_accounts.py check-me`
  sans `--fix` : aucun compte sans « Moi » ni sans « Non rangé » ;
- après une première saisie réelle dans un rangement, une ligne `sync.batch`
  porte des types `inventory.*` ou `stock.transfer` ;
- sur chaque appareil, une fois le bandeau accepté, la base IndexedDB est à 100
  dans le panneau Application (Dexie 10), et la Collection s'ouvre en vue
  « Tout » avec le total d'avant. Aucun second rangement ne se crée tant qu'un
  appareil du compte est encore sur la coquille v1.2.2.

Retour arrière depuis la v2.0.0 : R20 ne redescend pas dès qu'un compte a un
second rangement, qu'une entrée ou un deck vise un autre rangement que « Non
rangé », qu'une opération de rangement est au journal ou qu'un « Non rangé »
porte une note. Restaurer la copie d'avant déploiement (tout ce qui a été saisi
depuis est perdu, rangements compris), puis redéployer avec
`-e gurchon_release_tag=v1.2.2`. Une opération `inventory.*` ou `stock.transfer`
restée en file serait refusée par l'API v1.2.2 et isolée par la bissection : la
ressaisir après la remontée. Répété sur le staging le 2026-12-08
(`docs/lots/14-inventaires/recette.md`, T13) : une création de rangement en
file est refusée en 422 et le reste de la file passe. Un appareil déjà monté
en Dexie 10 n'a rien à faire : la coquille v1.2.2, une fois le bandeau accepté,
s'ouvre sur cette base et synchronise ses saisies. Le bandeau paraît en
quelques minutes sur un appareil en v2.0.0, qui sonde la version du serveur.
Si la Collection d'un appareil semblait fausse, attendre que sa file soit vide,
puis effacer les données du site (panneau Application, « Clear site data ») :
le miroir se recharge à la connexion suivante.

Après celui de la v2.0.1 (tous relevés le 2026-12-09) :

- `curl -s https://api-gurchon.spigushe.com/health` rend la version `2.0.1`, et
  la page d'accueil porte le titre « Gurchon Hall: VTES collection, decks and
  results » ;
- `https://gurchon.spigushe.com/release-notes.json` contient le corps de la
  release `v2.0.1` (les deux tâches de notes de `react_frontend` en `ok` ou
  `changed` ; sur le staging, elles sont sautées et le fichier supprimé) ;
- le fragment d'entrée de la v2.0.0 (`/assets/index-BfJ86yEv.js`) rend encore
  `200 application/javascript`, et un fichier absent de `/assets/` rend 404 ;
- sur un appareil en v2.0.0, « Mettre à jour » passe à la v2.0.1 sans page
  blanche. La popup et ses notes ne paraissent qu'à la mise à jour suivante.

Retour arrière depuis la v2.0.1 : aucune révision, aucun type `/sync` ni version
Dexie nouveaux. `-e gurchon_release_tag=v2.0.0` suffit ; les fragments de la
v2.0.1 restent servis pour les pages encore ouvertes.

Après celui de la v2.1.0 (relevés le 2026-12-09) :

- `curl -s https://api-gurchon.spigushe.com/health` rend la version `2.1.0`,
  comme le staging ;
- `https://gurchon.spigushe.com/release-notes.json` contient le corps de la
  release `v2.1.0` ;
- la suppression groupée a été essayée sur le staging avant la production ; le
  défaut des exemplaires libres d'une ligne jouée par un deck y a été trouvé, et
  sa correction reproduite puis vérifiée sur la base de développement avant de
  déplacer le tag (`docs/lots/hors-lot/decisions.md`).

Retour arrière depuis la v2.1.0 : aucune révision, aucun type `/sync` ni version
Dexie nouveaux (la suppression groupée écrit des `stock.delete` et des
`stock.upsert`). `-e gurchon_release_tag=v2.0.1` suffit ; une file en attente sur
un appareil se rejoue telle quelle sur la v2.0.1.

Retour arrière depuis la v2.3.0 : aucune révision Alembic, aucune donnée à
restaurer. `-e gurchon_release_tag=v2.2.0` suffit. La colonne `deck.status` est
restée en base sans être lue ni écrite par la v2.3 : la v2.2 la relit avec les
valeurs d'avant la v2.3 (« En préparation » pour un deck créé depuis, la valeur
par défaut). Les statuts « Monté » d'avant reparaissent donc tels quels, même
pour un deck que la v2.3 affichait « En préparation ». Une file écrite en v2.3 se
rejoue sur la v2.2 : la `deck.update` `proxy_allowed: true` que la v2.3 envoie avant
une ligne en proxy est acceptée, et une `deck.update` sans `status` laisse le
statut stocké où il est. En v2.2, le serveur ne retire pas l'autorisation de
proxy, et la v2.3 ne l'envoie plus : après un retour arrière, elle reste cochée
sur un deck devenu complet en v2.3, sans dommage.

Retour arrière depuis la v2.4.0 : la v2.4 apporte R21 (`c18e5a7d3f20`), et le
rôle ne fait que monter. Redéployer `-e gurchon_release_tag=v2.3.0` sur une
base à `c18e5a7d3f20` échoue : la v2.3 ne connaît pas cette révision et l'API
refuse de démarrer. La descente, `uv run alembic downgrade af86e280b054` sur le
VPS depuis le code de la v2.4, est refusée avant toute modification dès qu'un
`deck_card.reprint` est au journal, car le retirer ferait réappliquer son
rejeu. C'est le cas en production depuis le premier changement d'impression,
le 2026-12-14 à 17:38 UTC. Il faut donc restaurer la copie
`vtes-avant-deploiement-20261214T173159Z.db` (tout ce qui a été saisi depuis
est perdu, voir « Restaurer une copie »), puis redéployer la v2.3.0. Un
`deck_card.reprint` resté en file sur un appareil est refusé en 422 par la v2.3
et isolé par la bissection : le refaire après la remontée.

Retour arrière depuis la v2.5.0 : la v2.5 apporte R22 (`d4b7e2a9c615`), et le
rôle ne fait que monter. Redéployer `-e gurchon_release_tag=v2.4.0` sur une
base à `d4b7e2a9c615` échoue : la v2.4 ne connaît pas cette révision et l'API
refuse de démarrer. Il faut d'abord redescendre, sur le VPS, depuis le code de
la v2.5 : `uv run alembic downgrade c18e5a7d3f20`. La descente est refusée,
avant toute modification, dès qu'un prêt existe ou qu'une opération de prêt
est au journal (type `loan.*`, genre `loan` ou `loan_id` renseigné), donc dès
le premier prêt synchronisé ; elle ne se rend pas non plus hors ligne
(`--sql`). Au 2026-12-28, jour de la mise en production, aucun prêt n'existait
encore. Passé le premier prêt, il faut restaurer la copie
`vtes-avant-deploiement-20261228T154446Z.db` (tout ce qui a été saisi depuis
est perdu, voir « Restaurer une copie »), puis redéployer la v2.4.0. Une
opération `loan.*` restée en file sur un appareil est refusée en 422 par la
v2.4 et isolée par la bissection : la refaire après la remontée. La coquille
v2.4, qui déclare la version 10, ouvre une base IndexedDB déjà montée en
version 11 sans `VersionError` et laisse le magasin `loans` intact (Dexie 4,
vérifié au Lot 7, `frontend/src/offline/README.md`).

Retour arrière depuis la v2.5.1 : aucune révision ni version Dexie, la base
reste à `d4b7e2a9c615`. Redéployer `-e gurchon_release_tag=v2.5.0` suffit, sans
restaurer de copie (celle du déploiement est
`vtes-avant-deploiement-20261229T150337Z.db`). Une file écrite en v2.5.1 se
rejoue sur la v2.5.0, sauf un `loan.update` qui porte `base_lines` (D37) : la
v2.5.0 le refuse en 422, la bissection l'isole, le refus se voit dans
Synchronisation et le geste se refait. Starlette redescend en 1.6.0 avec le
`uv.lock` de la v2.5.0. Au 2026-12-29, la production n'avait encore aucun
prêt : la descente de R22, pour revenir en v2.4, restait possible.

Retour arrière depuis la v2.6.0 : la v2.6 apporte R23 (`e5c9a1f37b24`), et le
rôle ne fait que monter. Redéployer `-e gurchon_release_tag=v2.5.1` sur une
base à `e5c9a1f37b24` échoue : la v2.5 ne connaît pas cette révision et l'API
refuse de démarrer. Il faut d'abord redescendre, sur le VPS, depuis le code de
la v2.6 : `uv run alembic downgrade d4b7e2a9c615`. La descente est refusée,
avant toute modification, dès qu'une progression de tutoriel existe ou qu'un
`tutorial.record` est au journal, donc dès le premier tutoriel terminé ou
quitté, « Plus tard » et « Masquer » compris. C'est le cas en production depuis
le 2026-12-29 à 23:39 UTC. Il faut donc restaurer
la copie `vtes-avant-deploiement-20261229T233535Z.db` (tout ce qui a été saisi depuis est
perdu, voir « Restaurer une copie »), puis redéployer la v2.5.1. Un
`tutorial.record` resté en file sur un appareil est refusé en 422 par la v2.5 et
isolé par la bissection : le refaire après la remontée. La compression nginx
des fichiers du front vient du rôle et non du code : un retour arrière lancé
depuis le dépôt à jour la garde.

## Outil de collecte de photos (card-scan)

Outil temporaire, à détruire une fois l'OCR publié (voir « Détruire l'outil »).
`https://ocr-staging.spigushe.com` sert à envoyer des photos de cartes
étiquetées pour le banc de reconnaissance de `card-scan/`. Malgré son nom, ce
n'est pas le staging de l'application. Il a son playbook,
`ops/card_scan_collector.yml`, qui ne rejoue rien de `gurchon_hall.yml`.

| Quoi | Où, sur le VPS |
| --- | --- |
| Service systemd | `card-scan-collector`, Node 24, `127.0.0.1:8541` |
| Code (branche `feat/card-scan`) | `~/projects/ocr-staging.spigushe.com` |
| Photos | `~/data/ocr-staging`, seul dossier où le service écrit |
| Comptes et catalogue | `~/data/ocr-staging-config` |
| nginx | les deux vhosts du domaine et la limite de débit sur `/api/session` |

Les deux dossiers de données sont en `0700`. Le service ne voit rien d'autre
sous `/home` : ni l'API, ni ses sauvegardes, ni le jeton GitHub du clone. Node 24
est installé dans `/opt/nvm` à côté du Node 22 du front, qui reste la version
par défaut. Le partage avec la production tient au serveur lui-même : nginx est
rechargé, et les photos prennent jusqu'à 5 Gio sur le même disque.

### Premier passage

1. Pousser la branche : le playbook clone depuis GitHub, pas depuis le poste.
2. Écrire les comptes dans `ops/secrets/card_scan/accounts.txt` (ignoré par git,
   modèle à côté), avec au moins un `admin` ; voir « Comptes » plus bas.
3. Vérifier que `ops/secrets/github/token.txt` n'est pas expiré et que
   `ocr-staging.spigushe.com` pointe sur le VPS.
4. Lancer, depuis `ops/`, dans WSL :

```bash
LETSENCRYPT_CONTACT=<adresse> ansible-playbook card_scan_collector.yml
```

Le playbook s'arrête avant de toucher au serveur si le code manque ou est trop
court, ou si le port 8541 est pris par un autre service. Il termine en appelant
`/healthz`, sur le serveur puis en HTTPS depuis le poste.

### Passages suivants

```bash
ansible-playbook card_scan_collector.yml                                     # met à jour et redémarre
ansible-playbook card_scan_collector.yml -e card_scan_git_branch=ma-branche  # une autre branche
```

Chaque passage régénère le catalogue des cartes depuis krcg. Si krcg ne répond
pas, le précédent reste en service ; au premier passage, le playbook échoue.

### Comptes

Une ligne par personne dans `accounts.txt`, « rôle nom mot-de-passe ». Un
`member` ajoute des photos, et ne voit et ne gère que les siennes ; un `admin`
les voit toutes, avec leur auteur, et lui seul peut les rapatrier. Depuis
`card-scan/`, cette commande ajoute des comptes `member`, tire leurs mots de
passe et les affiche :

```bash
npm run collector:accounts -- alice bruno
```

Rien ne change en ligne avant le passage suivant du playbook. Modifier un mot de
passe ou retirer une ligne ferme les sessions de ce compte et d'aucun autre ; ses
photos restent. Donner à chacun son mot de passe en privé. Le fichier les garde en
clair, sur le poste comme sur le serveur (`0600`) : ne pas y mettre un mot de
passe qui sert ailleurs.

### Journaux et photos

```bash
journalctl -u card-scan-collector -f
journalctl -u card-scan-collector --since today
```

Les photos se rapatrient depuis le poste par `npm run corpus:pull`, dans
`card-scan/`. Cette copie tient lieu de sauvegarde : il n'y en a pas d'autre,
et `fetch_backups.sh` ne les prend pas. La lancer après chaque collecte.

### Détruire l'outil

À faire une fois l'OCR publié, si l'étude est concluante. Tout se fait à la
main, dans cet ordre : aucun playbook ne détruit quoi que ce soit, et la
suppression des photos est définitive.

1. **Dernier rapatriement.** `npm run corpus:pull` depuis `card-scan/`, puis
   comparer le nombre de photos reçues sur le poste à celui du serveur. Ne pas
   continuer si les deux diffèrent. Sur le VPS :

   ```bash
   find ~/data/ocr-staging -type f \( -iname '*.jpg' -o -iname '*.jpeg' \
        -o -iname '*.png' -o -iname '*.webp' -o -iname '*.heic' \) | wc -l
   ```

2. **Service, nginx et certificat**, sur le VPS :

   ```bash
   sudo systemctl disable --now card-scan-collector
   sudo rm /etc/systemd/system/card-scan-collector.service
   sudo systemctl daemon-reload
   sudo rm /etc/nginx/sites-enabled/ocr-staging.spigushe.com.http.conf \
           /etc/nginx/sites-enabled/ocr-staging.spigushe.com.https.conf \
           /etc/nginx/conf.d/ocr-staging.spigushe.com-ratelimit.conf
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot delete --cert-name ocr-staging.spigushe.com
   ```

3. **Clone et données**, sur le VPS :

   ```bash
   rm -rf ~/projects/ocr-staging.spigushe.com
   rm -rf ~/data/ocr-staging ~/data/ocr-staging-config
   ```

4. **DNS.** Supprimer l'enregistrement A `ocr-staging.spigushe.com` chez le
   registraire.
5. **Dépôt.** Supprimer `ops/card_scan_collector.yml`,
   `ops/roles/card_scan_collector/`, `ops/secrets/card_scan/` (avec
   `accounts.txt`, qui n'est que sur le poste), cette section et son renvoi en tête de
   page, le paragraphe de `ops/README.md`, et le code du collecteur dans
   `card-scan/`.

Ne pas retirer ce que la production utilise aussi : `/opt/nvm` et son Node 22,
nginx, `/etc/nginx/snippets/ssl-params.conf` et le jeton GitHub
(`ops/secrets/github/token.txt`). Node 24 peut rester dans `/opt/nvm`.
