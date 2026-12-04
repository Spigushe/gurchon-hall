# Lot 14 : plan de recette et checklist de mise en service (F)

> Statut : proposé le 2026-12-04, à cocher au fil de l'étape F
> Lot : 14, Inventaires et classeurs (v2.0.0), issue #48
> Voir aussi : [plan.md](plan.md) (« Mise en service (F) », « Livré à E »), [rapprochement-r20.sql](rapprochement-r20.sql), [../../reference/deploiement.md](../../reference/deploiement.md)

La v2.0.0 est la première version qui convertit les données de production
(R20, `af86e280b054`) et la première montée Dexie depuis la v1.2 (8 → 10,
affichée 80 → 100 dans le panneau Application). Ce document a deux parties :
le plan de recette (sections 1 à 4), qui dit quoi vérifier et où, puis la
checklist de mise en service (section 5), dans l'ordre où les choses se font.

**Règle de ce lot : toute recette se joue en local ou sur le staging, jamais
en production.** La production ne reçoit que le déploiement, des relevés en
lecture seule et les saisies réelles de l'utilisateur, comme le veut la
consigne du 2026-11-26 (`docs/reference/deploiement.md`). Les copies de la
base de production rapatriées sur le poste servent à des essais locaux, et
sont jetées ensuite.

Les commandes `ansible-playbook` se lancent depuis `ops/` (WSL), les commandes
`uv` depuis `backend/` (PowerShell), `npm` et `node` depuis `frontend/`.

## 1. Où se joue quoi

| Environnement | Ce qu'on y vérifie | Limite |
| --- | --- | --- |
| **Local, suites** | pytest, vitest, Playwright (122 tests), CRAP, recensement, contrat, liens | déjà verts à E, à relancer sur l'arbre final |
| **Local, poste** (`scripts\run.ps1 preview`, `http://localhost:4173`) | tous les écrans aux deux largeurs (fenêtre à 390 px et à 1440 px), hors ligne par DevTools, deux appareils simulés par deux profils Chrome | le service worker tourne sur `localhost` ; base `backend/vtes.db`, déjà à R20 |
| **Local, téléphone en Wi-Fi** (`http://<ip-lan>:4173`) | rendu et toucher (grille de pictogrammes, détail des symboles, feuilles) | en `http://`, pas de service worker : **aucun test hors ligne** sur ce chemin |
| **Local, copie de la production** | R20 sur les vraies données, rapprochement, écrans avec le vrai volume, suppression d'un gros classeur | copie jetée à la fin ; rien ne repart vers le VPS |
| **Staging** (`gurchon-staging.spigushe.com`) | montée réelle depuis la v1.2.2, file en attente rejouée, téléphone installé en HTTPS, mode avion, deux appareils, répétition du retour arrière | données de test seulement |
| **Production** | déploiement, `/health`, journaux, `check-me` sans `--fix`, rapprochement sur une copie rapatriée | aucun scénario, aucune écriture de recette |

## 2. Jeu de départ du staging, en v1.2.2

À mettre en place **avant** de déployer la branche, sur le staging encore en
v1.2.2, pour que R20 convertisse quelque chose de représentatif. Il a deux
parties : ce qui est en base (en ligne), injecté par un script, puis la file
en attente, saisie à la main sur le téléphone.

### 2.1 Partie en ligne : `jeu-de-depart-staging.sql`

[jeu-de-depart-staging.sql](jeu-de-depart-staging.sql) écrit, pour le compte
de recette, sept entrées (12 exemplaires) et trois decks, tous en brouillon :
un deck actif doit être légal, et un brouillon réserve ses exemplaires comme
un deck actif. Ce que le jeu couvre :

| Cas | Dans le jeu |
| --- | --- |
| une carte en deux langues | Govern the Unaligned, EN et FR (Jyhad) |
| une carte en deux extensions | Deflection, Jyhad et V5 |
| une entrée avec une note | Blood Doll V5, 3 exemplaires |
| un deck en cours, réels et proxy | « Recette R20 en cours » : Blood Doll 2, Majesty 1, Conditioning 1 en proxy, sans entrée |
| un deck archivé qui joue des réels | « Recette R20 archivé » : Majesty 1, Govern EN 1 et FR 1 |
| un deck supprimé | « Recette R20 supprimé » : liste figée, ne réserve rien |
| des entrées sans rien de libre | Majesty V5 (2 sur 2), Govern FR (1 sur 1) |
| une carte de crypte | Anson, Jyhad |

Le script s'arrête sans rien écrire, sur une contrainte au nom parlant, si la
base n'est pas en R19, si le pseudo est inconnu, si une carte manque au
catalogue, ou si le compte a déjà ces impressions ou un deck « Recette R20 ».
Il ne se rejoue donc pas sur le même compte : en cas de besoin, prendre un
autre compte de recette.

Éprouvé le 2026-12-04 sur une copie R19 du scratchpad : les quatre refus
(pseudo laissé, second passage, base en R20), puis l'application ; la base
reste saine (`integrity_check`, `foreign_key_check`), les services du back
relisent les trois decks (le supprimé reste lisible), R20 passe, le
rapprochement est à 0 et le relevé ci-dessous ne change pas d'une ligne.

Depuis la racine du dépôt, dans WSL, `<pseudo>` étant le compte de recette
du staging (aucun fichier à copier sur le VPS : le script passe par l'entrée
standard, et le pseudo est remplacé à la volée) :

```bash
STAGING='cd ~/projects/api-gurchon-staging.spigushe.com/backend'

# 1. sauvegarde de la base du staging, avant injection
ssh spigushe@146.59.146.57 "$STAGING && .venv/bin/python scripts/compare_db.py backup vtes.db ~/backups/gurchon-hall-staging/vtes-avant-jeu-r20.db"

# 2. injection (aucune sortie si tout va bien)
sed "s/'A_REMPLACER'/'<pseudo>'/" docs/lots/14-inventaires/jeu-de-depart-staging.sql \
  | ssh spigushe@146.59.146.57 "$STAGING && .venv/bin/python -c 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.executescript(sys.stdin.buffer.read().decode())' vtes.db"

# 3. relevé, en lecture seule : à garder, c'est la référence d'après montée
mkdir -p ops/sauvegardes/staging
sed "s/'A_REMPLACER'/'<pseudo>'/" docs/lots/14-inventaires/releve-jeu-de-depart.sql \
  | ssh spigushe@146.59.146.57 "$STAGING && .venv/bin/python -c 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1],uri=True); [print(*r,sep=chr(9)) for r in c.execute(sys.stdin.buffer.read().decode())]' 'file:vtes.db?mode=ro'" \
  | tee ops/sauvegardes/staging/releve-jeu-r19.txt
```

Attendu au relevé, pour les lignes du jeu (carte, langue, extension, possédé,
joué, libre, proxies, note), plus les lignes que le compte aurait déjà sur
d'autres impressions de ces six cartes :

```text
Anson                 EN  Jyhad  1  0  1  0
Blood Doll            EN  V5     3  2  1  0  Recette R20 : note d'avant le lot
Conditioning          EN  V5     0  0  0  1
Deflection            EN  Jyhad  1  0  1  0
Deflection            EN  V5     2  0  2  0
Govern the Unaligned  EN  Jyhad  2  1  1  0
Govern the Unaligned  FR  Jyhad  1  1  0  0
Majesty               EN  V5     2  2  0  0
```

[releve-jeu-de-depart.sql](releve-jeu-de-depart.sql) vaut avant comme après
R20 : il additionne les rangements. Rejoué juste après la montée (5.3), avant
toute saisie, il doit rendre exactement le même texte (`diff` vide).

Reste à faire à la main, en ligne : un versement de produit depuis la
Collection, et une ouverture de l'application **en ligne** sur le téléphone
et sur le poste, pour que leurs miroirs reçoivent le jeu avant la file.

### 2.2 File en attente, à la main

- sur le téléphone (PWA du staging installée), en mode avion : +1 sur
  Deflection V5, une entrée nouvelle (n'importe quelle autre carte), Anson
  retiré, un exemplaire réel de Deflection V5 ajouté à « Recette R20 en
  cours », une partie saisie ; fermer l'application sans la rouvrir en
  ligne ;
- sur le poste, un onglet laissé ouvert sur la v1.2.2, sans file, pour voir
  le bandeau de mise à jour.

Ces cinq opérations se rejouent après la montée (R13) : relevé attendu alors,
celui de 2.1 avec Deflection V5 à 3 possédés, 1 joué, 2 libres, et sans la
ligne d'Anson ; l'entrée nouvelle n'y paraît pas (le relevé ne lit que les
six cartes du jeu), elle se vérifie dans la Collection.

## 3. Scénarios de recette

Chaque scénario se joue en local (L) et sur le staging (S) ; « Mob. » et
« Bur. » sont les deux largeurs. Un scénario hors ligne se joue en mode avion
sur le staging, en « Offline » de DevTools en local, puis on revient en ligne
et la file se rejoue **sans refus** (écran Synchronisation vide).

| N° | Scénario | L Mob. | L Bur. | S Mob. | S Bur. |
| --- | --- | --- | --- | --- | --- |
| R1 | Rangements : créer, modifier, refus | [ ] | [ ] | [ ] | [ ] |
| R2 | Collection en vue « Tout » et symboles | [ ] | [ ] | [ ] | [ ] |
| R3 | Filtres par rangement et par type | [ ] | [ ] | [ ] | [ ] |
| R4 | Feuille d'une ligne | [ ] | [ ] | [ ] | [ ] |
| R5 | Transfert | [ ] | [ ] | [ ] | [ ] |
| R6 | Le deck comme zone calculée | [ ] | [ ] | [ ] | [ ] |
| R7 | Champ « Rangement » des trois chemins de création | [ ] | [ ] | [ ] | [ ] |
| R8 | Supprimer un rangement plein | [ ] | [ ] | [ ] | [ ] |
| R9 | Tout hors ligne, puis rejeu | [ ] | [ ] | [ ] | [ ] |
| R10 | Deux appareils et corrections de Synchronisation | [ ] | | [ ] | |
| R11 | Lectures inchangées ailleurs | [ ] | [ ] | [ ] | [ ] |
| R12 | Comptes et export | [ ] | | [ ] | |
| R13 | Montée d'un appareil venu en v1.2.2 | | | [ ] | [ ] |
| R14 | Non-régression offline (CLAUDE.md §3) | | | [ ] | [ ] |

R10 et R12 se jouent une fois par environnement. En local, R10 prend deux
profils Chrome sur le même compte. R13 et R14 demandent le HTTPS et une
vraie montée de version : staging seulement.

### R1. Rangements : créer, modifier, refus

Depuis le bouton « Rangements » de la barre de la Collection, puis depuis la
feuille de filtres.

- « Non rangé » en tête, avec ses compteurs, sans pictogramme ; seules ses
  notes se modifient ;
- créer un classeur, une boîte, un tiroir et un « autre » : le pictogramme
  proposé suit le genre (`notebook`, `package`, `dresser`, `cube`) tant qu'on
  n'en a pas choisi un, couleur violette par défaut ;
- grille de 32 pictogrammes en 8 × 4 et 10 couleurs en 5 × 2, rangées
  pleines ; au téléphone, cases de 44 px qui ne débordent pas de la feuille ;
  chaque teinte lisible sur le fond ;
- renommer, changer de genre, de pictogramme, de couleur, de notes ;
- refusés : un nom déjà pris à la casse et aux accents près
  (« classeur echanges » face à « Classeur Échanges »), « non range » et ses
  variantes, un nom vide, un nom de plus de 80 caractères (message « Le nom
  tient en 80 caractères au plus. »).

### R2. Collection en vue « Tout » et symboles

- la Collection s'ouvre sur « Tout », sans sélecteur en tête ; une ligne par
  carte × langue × extension, quel que soit le nombre de rangements ;
- sur chaque ligne : total possédé, puis un symbole par rangement et un par
  deck qui joue des exemplaires réels ; rien pour « Non rangé » ;
- détail : survol et focus clavier au bureau, appui au téléphone ; il nomme
  chaque zone avec son nombre (« Classeur Échanges : 2 libres »,
  « Deck … : 2 joués ») ; la somme des nombres vaut le total ;
- au téléphone, la pilule flottante se masque pendant que le détail est
  ouvert, et le détail reste dans la vue ;
- colonne « Rangements » triable au bureau ; compteurs des onglets de
  catégorie d'accord avec les lignes affichées.

### R3. Filtres par rangement et par type

- filtre par rangement dans la feuille : « Tous », chaque rangement, « Dans un
  deck » ; puce du filtre actif, retirable ; nombre du rangement mis en avant
  sur chaque ligne ;
- l'adresse porte le filtre (`#/collection?rangement=<id>`, `ref:<uuid>` pour
  un rangement créé hors ligne, `decks`) : un lien collé dans un nouvel onglet
  et le bouton retour le gardent ; un rangement créé hors ligne passe de
  `ref:` à son identifiant après synchronisation sans perdre le filtre ;
- type de carte de bibliothèque : désactivé tant que le catalogue local est
  incomplet, masqué sur la Crypte, combinable avec le rangement et la
  recherche ;
- rangement filtré puis supprimé (ici ou depuis l'autre appareil) : retour à
  « Tout ».

### R4. Feuille d'une ligne

Appui sur une ligne au téléphone, double-clic au bureau sur une ligne
répartie dans plusieurs rangements.

- surtitre « Dans ma collection », un bloc par rangement (symbole, quantité,
  notes, libres, « Déplacer… », « Retirer ») et les decks qui jouent la carte,
  en lecture, avec un lien qui ouvre le deck ;
- une modification par bloc donne une opération par bloc changé, aucune sans
  changement ;
- baisser sous ce que jouent les decks : refusé avant la file, avec un
  message ; « Retirer » désactivé tant qu'un deck puise dans le rangement ;
- « Ajouter dans un autre rangement » ; l'aide « Pour une autre langue ou une
  autre extension, ajoutez une nouvelle ligne. » ;
- `+` et `−` de la ligne : visent le rangement filtré, sinon « Non rangé ».

### R5. Transfert

- « Déplacer… » depuis un bloc : destination parmi tous les autres
  rangements (y compris un rangement créé hors ligne), quantité bornée par le
  libre à la source, rappel de ce que gardent les decks ;
- source vidée : la ligne disparaît de ce rangement ; sa note passe à la
  destination (reprise si la destination n'en a pas, ajoutée à la ligne
  sinon, pas recopiée si identique) ;
- **feuille qui reste ouverte** : après un transfert ou un « Ajouter dans un
  autre rangement », tant que « Non rangé » garde au moins un exemplaire de la
  ligne, la feuille reste ouverte et à jour ; elle se ferme quand il est vide.
  Un simple « Enregistrer » la ferme toujours ;
- ranger trois exemplaires un par un dans trois rangements : trois
  transferts, la feuille se ferme au troisième.

### R6. Le deck comme zone calculée

- une carte en « Non rangé » ajoutée en exemplaire réel à un deck : symbole
  du deck sur la ligne, « Non rangé » baisse d'autant, total inchangé ;
- un proxy n'apparaît nulle part dans la Collection ;
- une carte présente seulement dans un classeur : le deck la voit
  indisponible (picker, pastille de disponibilité) ; la transférer vers
  « Non rangé », puis l'ajouter au deck ;
- un deck archivé garde ses exemplaires réservés ; un deck supprimé n'en
  garde aucun ;
- légalité d'un deck inchangée quelle que soit la provenance des cartes.

### R7. Champ « Rangement » des trois chemins de création

- création d'une entrée dans la Collection, versement d'un produit, ajout
  depuis Chercher : « Non rangé » par défaut, ou le rangement filtré si la
  Collection l'est sur un seul ;
- dans Chercher, champ masqué tant que le compte n'a que « Non rangé », et
  seulement pour « Collection » : « Les deux » acquiert dans le rangement du
  deck, donc « Non rangé » ;
- l'acquisition depuis un deck (Lot 4b) arrive dans « Non rangé ».

### R8. Supprimer un rangement plein

- première feuille : ce qui part (« N exemplaires sur M lignes iront dans Non
  rangé ») ; seconde : « Supprimer le classeur … » ;
- après : les cartes sont dans « Non rangé », quantités additionnées sur la
  même carte × langue × extension, notes rapprochées ; total de la Collection
  inchangé ;
- état vide d'un rangement filtré : « Ce rangement est vide. », « Ajouter une
  carte » (rangement prérempli), « Déplacer des cartes ici » (bandeau, rangement
  présélectionné en destination), « Verser un produit », « Voir toute la
  collection » ; pas de pilule flottante ;
- en local, sur la copie de la production (5.2) : remplir un classeur de
  quelques centaines de lignes par transferts, puis le supprimer, et noter le
  temps de réponse (B1 mesurait 216 ms pour 1000 lignes).

### R9. Tout hors ligne, puis rejeu

En mode avion (staging) ou « Offline » (local), enchaîner : créer un classeur,
y verser des cartes, transférer, renommer, filtrer par `ref:`, ajouter une
carte à un deck, supprimer un autre rangement plein. Puis revenir en ligne :

- la file se rejoue sans refus, dans l'ordre ;
- après rafraîchissement, la Collection est identique à ce qu'elle montrait
  hors ligne (mêmes lignes, mêmes symboles, mêmes nombres) ;
- l'autre appareil voit le même état après son rafraîchissement.

### R10. Deux appareils et corrections de Synchronisation

- **rangement supprimé ailleurs** : A, hors ligne, range une carte dans le
  classeur X ; B, en ligne, supprime X ; A revient en ligne. Refus
  `not_found`, libellé qui nomme X (ou « dans le rangement supprimé ») ;
  corriger vers « Non rangé » ou un autre rangement, la correction s'applique ;
- **même nom des deux côtés** : A et B, hors ligne, créent « Boîte rouge » et
  y rangent chacun une carte ; au rejeu, un seul rangement, qui contient les
  deux cartes.

Le refus d'une création au nom réservé et sa correction par renommage ne se
jouent pas à la main : la feuille refuse ce nom avant la file, comme le
serveur. Ils sont couverts par vitest (D2) et par `test_lot14_sync.py`.

### R11. Lectures inchangées ailleurs

Contre les nombres relevés avant la montée (staging) ou contre la production
lue dans une autre fenêtre (copie locale, 5.2) :

- Atelier, « dans N decks », bilan, disponibilité dans le picker d'un deck,
  pastilles de disponibilité, Chercher (« possédé ») ;
- export VDB d'un deck, comparaison d'une liste partagée, compte-rendu :
  inchangés.

### R12. Comptes et export

- inscription d'un compte jetable : « Non rangé » présent dès la première
  ouverture de la Collection, en ligne comme après un premier hors-ligne ;
- export complet du compte (écran Compte) : `format_version` à 4, liste
  `inventories`, nom du rangement sur chaque entrée ;
- `uv run python scripts/manage_accounts.py check-me` : aucun compte signalé
  (sans `--fix`).

### R13. Montée d'un appareil venu en v1.2.2 (staging)

Avec le jeu et la file de la section 2.

- l'onglet du poste resté ouvert montre le bandeau de nouvelle version ;
- le téléphone, rouvert en ligne : la file laissée en mode avion se rejoue
  **avant** le rechargement, sans refus, opérations d'avant le lot posées sur
  « Non rangé » ; puis le bandeau propose la mise à jour ;
- tant que la file n'est pas vide, le bandeau ne recharge pas (à forcer sur
  le poste en bloquant `api-gurchon-staging.spigushe.com` dans « Request
  blocking » de DevTools, une saisie en file) ;
- après rechargement : base IndexedDB à 100 (Dexie 10), magasins
  `inventories` et `stock` remplis, Collection en vue « Tout » avec les
  nombres relevés, plus les saisies de la file ; pied « Application 2.0.0 ·
  Serveur 2.0.0 » ;
- **consigne à tenir** : aucun second rangement n'est créé tant qu'un appareil
  du compte est encore sur l'ancienne coquille (risque accepté à C1).

### R14. Non-régression offline (staging)

- l'application s'ouvre en mode avion, Collection et decks compris ;
- `node scripts/check-pwa-installability.mjs --url https://gurchon-staging.spigushe.com`
  (racine du dépôt) ; panneau Application : manifeste, service worker
  *activated* ;
- `navigator.storage.persist()` toujours accordé (console
  `[offline] stockage persistant : persisted`).

## 4. Rapprocher avant et après R20

Trois passages de la même procédure : la base de recette locale n'en a pas
besoin (déjà à R20), mais la **copie de la production** (5.2), la base du
**staging** (5.3) et la **production** elle-même, sur une copie rapatriée
(5.5), en ont chacun un.

1. Deux relevés et le diff, la liste des 29 tables inchangées en argument :

   ```powershell
   uv run python scripts/compare_db.py snapshot <avant.db> avant.json
   uv run python scripts/compare_db.py snapshot <apres.db> apres.json
   uv run python scripts/compare_db.py diff avant.json apres.json --same auth_session bundle card card_discipline_link card_printing card_printing_occurrence card_set card_translation card_type card_type_link clan deck_card deck_share deck_share_card deck_version deck_version_card deleted_deck_card discipline game language participation player sect tournament tournament_deck_version tournament_report tournament_report_version user_account venue
   ```

   Attendu, et **code de sortie 1 attendu** : la clé de `card_copy` change,
   `diff` y voit toutes les lignes « disparues » puis « nouvelles », ce qu'il
   compte comme une perte. C'est le rapprochement du point 2 qui juge
   `card_copy`. Le reste : les 29 tables identiques ; `deck` modifiée sur la
   seule colonne `inventory_id` ; `sync_operation` modifiée sur la seule
   colonne `inventory_id` (absente avant, nulle après) ; `inventory` gagne
   autant de lignes que de comptes ; `integrity_check` à `ok`,
   `foreign_key_check` à 0 ; révision `f7a3c9e1b5d2` → `af86e280b054`.

   Sur le staging, la mise à jour du catalogue que fait le playbook peut
   toucher les tables du catalogue si krcg a changé : lire leur écart comme
   une information, et passer `card_printing_occurrence` en `--by-content`.

2. Le rapprochement ligne à ligne, base migrée d'abord, copie d'avant
   ensuite, les deux ouvertes en lecture seule :

   ```powershell
   uv run python -c "import sqlite3,sys; from pathlib import Path; ro=lambda p: 'file:'+Path(p).resolve().as_posix()+'?mode=ro'; c=sqlite3.connect(ro(sys.argv[1]),uri=True); c.execute('ATTACH ? AS avant',(ro(sys.argv[2]),)); q=c.execute(Path(sys.argv[3]).read_text(encoding='utf-8')); print(dict(zip([d[0] for d in q.description],q.fetchone())))" <apres.db> <avant.db> ..\docs\lots\14-inventaires\rapprochement-r20.sql
   ```

   Attendu : `entrees` et `comptes` à recopier dans la checklist, **0 sur
   tous les autres compteurs** (entrées perdues, changées ou en trop, entrées
   hors du « Non rangé » de leur compte, comptes sans un « Non rangé »,
   autres rangements, decks mal rattachés, disponibilités changées, journal
   avec un rangement). Aucun écart admis (plan, F.2).

   Éprouvé le 2026-12-04 sur une copie de la base de développement ramenée à
   R19 dans le scratchpad : 68 entrées, tout à 0 ; puis sur une copie abîmée
   exprès (une quantité changée, un classeur ajouté), où la requête relève
   les quatre écarts attendus.

## 5. Checklist de mise en service

Deux étapes ne se sautent pas : l'essai sur la copie de la production (5.2)
avant le staging, et la répétition du retour arrière sur le staging (5.3)
avant la production. R20 ne redescend plus dès qu'un second rangement existe :
la sauvegarde d'avant le déploiement est le seul chemin arrière.

### 5.0 Relevé de départ

- [ ] `lot14-inventaires` poussée, à jour avec `origin/main` (`2e22287`), six
  commits devant au 2026-12-04, sans PR.
- [ ] Production et staging : `/health` à `1.2.2`, tag `v1.2.2` sur
  `e68a3a7`, release « Latest ». Staging sur `main`.
- [ ] PR Dependabot ouvertes depuis la v1.2.2 : à fusionner dans la branche,
  à écarter, ou à laisser pour la suite (décision de l'utilisateur).
- [ ] Appareils du compte en production : lesquels, sur quelle coquille, avec
  quelle file. Ils serviront à tenir la consigne de R13 en 5.6.

### 5.1 Préparation sur le poste

- [ ] Versions à `2.0.0` : `frontend/package.json`, `backend/pyproject.toml`,
  `frontend/package-lock.json`, `backend/uv.lock`, contrat réexporté
  (`uv run python scripts/export_openapi.py`, puis `--check`) et client
  régénéré (`npm run generate:client`, rien d'autre ne doit changer).
- [ ] `docs/reference/deploiement.md` : « Après celui de la v2.0.0 »
  (`/health`, `GET /inventaires` en 401 sans session, `check-me` sans
  `--fix`, ligne `sync.batch` portant des `inventory.*` après une première
  saisie réelle, base IndexedDB à 100) et le retour arrière (5.7).
- [ ] `docs/lots/14-inventaires/decisions.md` créé (décisions A0 à E, écarts,
  limites connues : coquille ancienne contre API nouvelle, nom d'un rangement
  supprimé ailleurs inconnu du client, cases de 44 px).
- [ ] Suites sur l'arbre final, chacune au bon nombre :
  - [ ] `uv run ruff check .` ; `uv run pytest` : **3470 verts et 2 `xfail`** ;
  - [ ] `uv run alembic check` sur une base du scratchpad montée à la tête ;
  - [ ] `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`,
    `npm run typecheck:tests` ;
  - [ ] `npm run test` (PowerShell, `C:\…`) : **2249 sur 134 fichiers** ;
  - [ ] `npm run test:e2e` : **122 tests** (9 `chromium`, 62 `real-backend`,
    4 `desktop`, 47 `desktop-real-backend`) ; un `EPERM` au nettoyage ou un
    worker Chromium planté se rejoue, un total différent de 122 ne vaut pas
    vert ; si un back de développement tourne, les deux échecs « Reconnexion
    nécessaire » du projet `desktop` sont connus ;
  - [ ] `scripts\run.ps1 crap` sans régression ;
  - [ ] `node scripts/testid-census.mjs --check ../docs/qa-baselines/testids-lot14-cloture.txt`
    (1051 identifiants) ;
  - [ ] `node scripts/check-docs-links.mjs` (racine).
- [ ] **Recette locale sur le poste** (section 3, colonnes L), avec
  `scripts\run.ps1 preview` contre `backend/vtes.db` (déjà à R20, trois
  rangements de recette). Défauts corrigés sur la branche, suites relancées
  sur ce qui a changé.

### 5.2 Essai de R20 sur une copie de la production (local)

Dossier de travail : `ops\sauvegardes\essai-r20\`, ignoré par git avec le
reste de `ops/sauvegardes/`.

- [ ] `bash ops/fetch_backups.sh` (WSL), puis, depuis `backend/` :
  `uv run python scripts/compare_db.py backup ..\ops\sauvegardes\vtes-<date>.db ..\ops\sauvegardes\essai-r20\avant.db`,
  et la même commande vers `apres.db`. `avant.db` ne sera jamais migrée.
- [ ] `$env:DATABASE_URL = "sqlite:///C:/Users/Martin/Desktop/gurchon-hall/ops/sauvegardes/essai-r20/apres.db"`,
  **vérifié par `$env:DATABASE_URL` avant de lancer**, puis
  `uv run alembic upgrade head` : `f7a3c9e1b5d2` → `af86e280b054`, temps
  noté.
- [ ] Section 4, points 1 et 2. Relevé : comptes …, entrées …, decks …,
  opérations au journal … ; tous les compteurs du rapprochement à 0.
- [ ] Troisième copie `recette.db` (`backup` depuis `apres.db`), pour la
  recette locale sur les vraies données : `$env:DATABASE_URL` pointé dessus,
  `scripts\run.ps1 preview` dans la même console (le back lancé hérite de la
  variable), connexion à son propre compte dans un profil Chrome à part.
  - [ ] l'API démarre (`/health` à `2.0.0`, `/inventaires` en 401 sans
    session) ;
  - [ ] Collection en vue « Tout » : même nombre de lignes et même total
    d'exemplaires que la production lue dans une autre fenêtre ; aucun
    symbole ; chaque deck montre la même disponibilité ;
  - [ ] R1 à R8 et R11 sur le vrai volume, dont la suppression d'un gros
    classeur (R8) ;
  - [ ] descente refusée avant toute modification (`uv run alembic downgrade f7a3c9e1b5d2`
    sur `recette.db`, qui a maintenant des rangements), base restée à
    `af86e280b054`.
- [ ] `Remove-Item Env:DATABASE_URL`, puis suppression de `apres.db` et de
  `recette.db` (`avant.db` peut rester, comme toute sauvegarde rapatriée).

### 5.3 Staging, sur la branche

Comme pour la v1.2.2 : le staging sur la branche avant la PR, pour qu'un
correctif trouvé là entre dans la même PR.

- [ ] Jeu de départ de la section 2 sur le staging encore en v1.2.2 :
  sauvegarde, `jeu-de-depart-staging.sql`, relevé gardé dans
  `ops/sauvegardes/staging/releve-jeu-r19.txt`, versement de produit, miroirs
  rafraîchis en ligne, puis file en attente (2.2).
- [ ] `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot14-inventaires` :
  R20 s'applique, l'API redémarre, `/health` à `2.0.0`.
- [ ] `bash ops/fetch_backups.sh --environment staging` rapatrie
  `vtes-avant-deploiement-<date>.db` ; une copie d'après déploiement, prise
  **avant toute saisie** sur le VPS
  (`cd ~/projects/api-gurchon-staging.spigushe.com/backend && uv run python scripts/compare_db.py backup vtes.db ~/backups/gurchon-hall-staging/vtes-apres-r20.db`),
  rapatriée par le même script ; section 4 sur la paire, tout à 0 ; relevé de
  2.1 rejoué (vers `releve-jeu-r20.txt`), `diff` vide avec
  `releve-jeu-r19.txt`.
- [ ] R13 (montée des appareils), puis la section 3, colonnes S, téléphone et
  poste.
- [ ] R14.
- [ ] `journalctl -u gurchon-api-staging -o cat --since today` : aucune ligne
  `"level":"error"` ; des lignes `sync.batch` avec les types `inventory.*` et
  `stock.transfer`.
- [ ] **Répétition du retour arrière**, sur le staging seulement :
  - [ ] restaurer la copie d'avant déploiement (commandes de
    `deploiement.md`, « Restaurer une copie », avec `gurchon-api-staging` et
    le clone `api-gurchon-staging.spigushe.com`), puis
    `ansible-playbook gurchon_hall.yml -e deploy_env=staging` (sur `main`,
    v1.2.2) : `/health` à `1.2.2` ;
  - [ ] sur un appareil monté en Dexie 10 avec une file vide : ce que fait la
    coquille v1.2.2 (s'ouvre-t-elle, la Collection est-elle juste, faut-il
    effacer les données du site ?). Le noter dans `deploiement.md`, retour
    arrière depuis la v2.0.0 ;
  - [ ] une opération `inventory.*` restée en file face à l'API v1.2.2 :
    refus attendu et isolé par la bissection, sans bloquer le reste ;
  - [ ] redéployer la branche : R20 repasse sur la base restaurée, section 4
    à nouveau à 0.
- [ ] Relevé par l'utilisateur ; correctifs sur la branche, staging repassé,
  scénarios touchés rejoués.

### 5.4 Fusion et release

- [ ] PR `lot14-inventaires` → `main`, CI verte, **fusion par commit de
  fusion**, pas en squash.
- [ ] `ansible-playbook gurchon_hall.yml -e deploy_env=staging` (sur `main`) :
  `/health` à `2.0.0`, rien à migrer, un scénario court (créer un rangement,
  y transférer une carte, le supprimer).
- [ ] Tag `v2.0.0` sur la tête de `main`, **release complète, pas en
  pré-release** (`fastapi_backend` lit `GET /releases/latest`).

### 5.5 Production

Rien de ce qui suit n'écrit de données de recette.

- [ ] Juste avant : la sauvegarde de la nuit présente et rapatriée
  (`bash ops/fetch_backups.sh`) ; aucune saisie réelle en cours.
- [ ] `ansible-playbook gurchon_hall.yml --tags backend` puis
  `--tags frontend` ; `vtes-avant-deploiement-<date>.db` présente sur le VPS.
- [ ] Copie d'après déploiement, **avant toute saisie réelle**, sur le VPS :
  `cd ~/projects/api-gurchon.spigushe.com/backend && uv run python scripts/compare_db.py backup vtes.db ~/backups/gurchon-hall/vtes-apres-r20.db`
  (lecture seule de la base servie) ; les deux copies rapatriées par
  `bash ops/fetch_backups.sh`, puis section 4 en local : tout à 0, mêmes
  `comptes` et `entrees` qu'en 5.2 à la marge des saisies réelles faites
  entre les deux copies.
- [ ] Depuis le poste, en lecture seule : `/health` à `2.0.0` ;
  `curl -si https://api-gurchon.spigushe.com/inventaires` en 401 sans
  `Set-Cookie` ; `/listes/zzzzzzzz` et `/comptes-rendus/zzzzzzzz` toujours
  en 404 ; `journalctl -u gurchon-api -o cat --since today` sans
  `"level":"error"`.
- [ ] Sur le VPS : `uv run python scripts/manage_accounts.py check-me`, sans
  `--fix` : aucun compte sans « Moi » ni sans « Non rangé ».
- [ ] Release v2.0.0 « Latest ».

### 5.6 Appareils et clôture

- [ ] Chaque appareil du compte (relevé en 5.0) : bandeau accepté, base à
  100, pied « Application 2.0.0 · Serveur 2.0.0 », Collection en vue
  « Tout » avec le total d'avant, aucun symbole. Lecture seule ; si une
  saisie réelle attendait, elle s'est rejouée (écran Synchronisation vide),
  mais on n'en provoque pas.
- [ ] **Consigne** : premier rangement réel créé seulement une fois tous les
  appareils passés en 2.0.0.
- [ ] Le lendemain : sauvegarde de la nuit rapatriée, `.vtes-*.db.part`
  absent du VPS.
- [ ] Issue #48 fermée par l'utilisateur.
- [ ] Clôture : `docs/CHANGELOG.md` (v2.0.0, date, tag, R20, contenu, lien
  vers `decisions.md`) ; CLAUDE.md (en-tête : v2.0.0, 33 tables, vingt
  révisions appliquées, 77 opérations sur 48 chemins ; chiffres des suites :
  pytest 3470 et 2 `xfail`, vitest 2249 sur 134, e2e 122 (9, 62, 4, 47) ;
  recensement `testids-lot14-cloture.txt`) ; `docs/roadmap.md` et
  `docs/README.md` (Lot 14 livré, Lot 14b suivant) ; `decisions.md`
  « Appliqué le … » ; cette checklist cochée.

### 5.7 Retour arrière depuis la v2.0.0

À recopier dans `deploiement.md` en 5.1, complété par la répétition de 5.3.

- R20 ne redescend pas dès qu'un compte a un second rangement, qu'une entrée
  ou un deck vise un autre rangement que « Non rangé », qu'une opération de
  rangement est au journal ou qu'un « Non rangé » porte une note. En pratique,
  le retour arrière est la restauration de `vtes-avant-deploiement-<date>.db`,
  puis `ansible-playbook gurchon_hall.yml -e gurchon_release_tag=v1.2.2`. Tout
  ce qui a été saisi depuis est perdu, rangements compris.
- Sur chaque appareil monté en Dexie 10 : ce que la répétition de 5.3 aura
  établi (rien à faire, ou synchroniser puis effacer les données du site).
- Une opération `inventory.*` ou `stock.transfer` restée en file serait
  refusée par l'API v1.2.2 et isolée par la bissection : la ressaisir après
  la remontée.

## 6. Critère de fin

Repris du plan : un compte crée ses rangements avec leur symbole, les remplit
à la main ou par transfert, lit sa Collection en vue « Tout » avec les
symboles de ses rangements et de ses decks, la filtre par rangement et par
type, supprime un rangement plein sans perdre de carte, le tout hors ligne,
en mobile et en bureau (section 3, local et staging) ; la production est
migrée sans écart (5.2 et 5.5, tout à 0) ; une file en attente s'est rejouée
sur un téléphone (R13, staging) ; suites vertes au bon nombre ; v2.0.0
publiée, issue #48 fermée, décisions consignées.
