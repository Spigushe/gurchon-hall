# Lot 14 : plan de recette et checklist de mise en service (F)

> Statut : proposé le 2026-12-04, allégé le 2026-12-08 (« Version allégée », 13 tests) ; joué et coché le 2026-12-08, v2.0.0 en production, reste le relevé du lendemain (5.6)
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

## Version allégée (décision du 2026-12-08)

L'utilisateur a réduit la recette à 13 tests, pour passer à la suite du
travail sur l'inventaire. Cette liste remplace la grille de la section 3 et
les parties « recette » de 5.1 à 5.3 ; ces sections restent la référence pour
le détail d'un scénario et les commandes. Les étapes de mise en service qui ne
sont pas des tests (5.4 à 5.6 : PR, release, déploiement, relevés en lecture
seule de la production, clôture) ne changent pas. La règle ne change pas non
plus : rien ne s'écrit en production.

**En local, sur le poste** (`scripts\run.ps1 preview`, `backend/vtes.db`)

- [X] **T1. Feuille d'une ligne, aux deux largeurs** (R4 et R5, après les
  corrections du 2026-12-08) : en vue « Tout », le bloc « Exemplaires
  possédés » porte le total ; le monter puis monter un rangement, en un seul
  « Enregistrer » ; deux « Ajouter dans un autre rangement » sur la même
  feuille ; « Ranger… » ; notes repliées derrière « Ajouter une note ».
- [X] **T2. Détail des symboles, aux deux largeurs** (R2) : le nom d'un
  rangement filtre la Collection ; le détail se replie sur un choix, un appui
  ailleurs ou Échap.
- [X] **T3. Rangements au téléphone** (R1, Wi-Fi local) : grilles 8 × 4 et
  5 × 2, cases de 44 px qui ne débordent pas, refus d'un nom pris.
- [X] **T4. Comptes et export** (R12) : compte jetable, « Non rangé » dès la
  première ouverture ; export du compte en `format_version` 4.
- [X] **T5. pytest complet, machine au repos** : 3470 verts et 2 `xfail`.
  Joué le 2026-12-08, après l'e2e complet (122 verts) : 3470 verts,
  2 `xfail`, en 32 min 36 s, alors que T6 à T8 et le build de `preview`
  tournaient en parallèle.

Relevé du 2026-12-08 : T2 et T4 bons ; T1 en erreur et T3 avec un message, à
détailler et corriger ; T5 à lancer.

Corrections du 2026-12-08, T1 et T3 à rejouer :

- T1 : la note saisie dans le bloc « Exemplaires possédés » appartient à
  « Non rangé ». Quand la ligne n'y avait aucun exemplaire (tout rangé ailleurs),
  elle se perdait sans message. Le bloc du total ne propose plus de note dans ce
  cas, et quand il en propose une, son bouton et son champ nomment « Non rangé »
  (« Ajouter une note à « Non rangé » »). Une note restée sur un « Non rangé »
  qu'on vide est refusée avec un message plutôt que perdue. La note d'un autre
  rangement se saisit dans son propre bloc ; elle part bien et la ligne l'affiche
  (tests aux deux largeurs).
- T3 : le refus d'un nom prend le statut d'alerte de Nocturne, celui de
  `.sync-alert` (filet d'accent à gauche, texte `color-accent-200`, en gras). Le
  champ passe en invalide, le refus lui est lié et le focus y revient.

**Sur une copie de la production** (5.2, en local)

- [X] **T6. R20 sur la copie** : migration, temps noté, section 4 points 1
  et 2, tous les compteurs du rapprochement à 0.
  Joué le 2026-12-08 sur la sauvegarde de la nuit
  (`vtes-20261208T033005Z.db`) : `f7a3c9e1b5d2` → `af86e280b054` en 2,8 s,
  démarrage de `uv` compris. Point 1 conforme, code de sortie 1 attendu :
  29 tables identiques, `card_copy` 189 « disparues » et 189 « nouvelles »,
  `deck` (12) et `sync_operation` (476) modifiées sur la seule colonne
  `inventory_id`, `inventory` 0 → 7, `integrity_check` à `ok`,
  `foreign_key_check` à 0. Point 2 : 7 comptes, 189 entrées (432
  exemplaires), 12 decks, 476 opérations au journal, tous les autres
  compteurs à 0.
- [X] **T7. Le vrai volume** (`recette.db`) : Collection en vue « Tout »
  identique à la production (lignes, total, disponibilité de chaque deck) ;
  R11 (Atelier, bilan, picker d'un deck, Chercher, export VDB) ; un classeur
  rempli de quelques centaines de lignes puis supprimé (R8), temps noté.
  Partie scriptée, 2026-12-08 (services du back sur `recette.db`) : le
  compte le plus fourni a 126 lignes, pas quelques centaines ; un classeur
  rempli de toutes (126 transferts, 216 exemplaires, 3,4 s, 27 ms chacun),
  puis supprimé en 49 ms (126 entrées, 216 exemplaires revenus dans « Non
  rangé »). Le rapprochement de `recette.db` contre `avant.db`, rejoué
  ensuite, est de nouveau à 0 partout : la suppression n'a rien perdu.
  `preview` lancé sur `recette.db` (`/health` à `2.0.0`, `/inventaires` en
  401) ; comparaison à l'écran avec la production et R11 faites par
  l'utilisateur le 2026-12-08 : bonnes. Copies `apres.db` et `recette.db`
  supprimées ensuite, `avant.db` gardée.
- [X] **T8. Descente refusée** sur `recette.db`, base restée à
  `af86e280b054`. Joué le 2026-12-08, classeur de T7 encore plein : refus
  `RuntimeError` avant toute modification (« 1 » autre rangement, 126
  entrées hors de « Non rangé ») ; `alembic current` à `af86e280b054`,
  `integrity_check` à `ok`, `foreign_key_check` à 0.

**Sur le staging** (5.3)

- [X] **T9. Montée de la base** : jeu de départ et file en mode avion
  (section 2), déploiement de la branche, section 4 à 0, relevé du jeu
  rejoué avec un `diff` vide.
  État relevé le 2026-12-08, staging toujours en R19 : le jeu de 2.1 est en
  base (compte `spigushe`, versement de produit fait le 2026-12-07), mais la
  file de 2.2, saisie en mode avion le 2026-12-07 vers 17 h, s'est rejouée
  contre la v1.2.2 à 17 h 43, sans refus. Le relevé du jour
  (`releve-jeu-r19-20261208.txt`) est donc celui d'après rejeu : Deflection
  V5 à 3 possédés, 1 joué, 2 libres, sans Anson. Il devient la référence
  d'avant montée, et une nouvelle file est à saisir avant le déploiement
  (2.2 bis ci-dessous).
  Joué le 2026-12-08 : relevé d'avant déploiement identique à la référence
  (base en `f7a3c9e1b5d2`, clone sur `e68a3a7`) ; file de 2.2 bis saisie en
  mode avion sur le téléphone, onglet du poste laissé ouvert ; playbook sur
  la branche (`7585f5b`, `failed=0`), `/health` à `2.0.0`. Copie
  `vtes-apres-r20.db` prise avant toute saisie (`sync_operation` à 265 des
  deux côtés), rapatriée avec `vtes-avant-deploiement-20261208T151753Z.db`.
  Point 1 conforme, code de sortie 1 attendu : 29 tables identiques
  (`card_printing_occurrence` en `--by-content`, ses clés étant réécrites
  par l'import du catalogue), `card_copy` 45 « disparues » et 45
  « nouvelles », `deck` (9) et `sync_operation` (265) modifiées sur la
  seule colonne `inventory_id`, `inventory` 0 → 1, `integrity_check` à
  `ok`, `foreign_key_check` à 0. Point 2 : 1 compte, 45 entrées, tous les
  autres compteurs à 0. `releve-jeu-r20.txt` : `diff` vide avec
  `releve-jeu-r19-20261208.txt`.
- [X] **T10. Montée d'un appareil** (R13) : le téléphone rouvert en ligne
  rejoue sa file sans refus avant de recharger ; bandeau, base à 100,
  Collection aux nombres relevés.
  Joué le 2026-12-08. Téléphone bon : un lot `sync.batch` à 15:22 UTC,
  5 appliquées, 0 refusée, aucune ligne `"level":"error"` ; relevé
  (`releve-jeu-r20-apres-file.txt`) égal à l'attendu de 2.2 bis. Poste :
  l'onglet resté ouvert (« Application 1.2.2 · Serveur 2.0.0 ») n'a pas
  montré le bandeau en cinq minutes, la v1.2.2 ne revérifiant son service
  worker qu'au chargement et une fois par heure ; « Update » du panneau
  Application l'a fait paraître. Correction : sondage de version
  (`versionProbe.ts`, `decisions.md`), à vérifier au prochain déploiement du
  staging (bandeau en moins de 5 minutes sur un onglet en 2.0.0).
- [X] **T11. Passage court au téléphone installé, en mode avion** (R1, R5,
  R8 et R9 réunis) : créer un classeur, y ranger une carte depuis la feuille
  d'une ligne, supprimer un rangement plein, revenir en ligne ; écran
  Synchronisation vide.
  Joué le 2026-12-08, staging sur `7585f5b` : écran Synchronisation vide
  (relevé de l'utilisateur). Côté serveur, un lot `sync.batch` à 15:41 UTC,
  5 appliquées, 0 refusée : `inventory.create` (rangement 2), `stock.transfer`
  vers lui, `inventory.create` (rangement 3), `stock.transfer` vers lui,
  `inventory.delete` du 3, plein. Base ensuite : « Non rangé » à 45 entrées
  (105 exemplaires), « T11-classeur » (classeur) à 1 entrée, rangement 3
  supprimé, son contenu revenu dans « Non rangé ».
- [X] **T12. Hors ligne et journaux** (R14) : ouverture en mode avion,
  `check-pwa-installability.mjs`, stockage persistant ; `journalctl` sans
  `"level":"error"`, des `sync.batch` avec `inventory.*` et `stock.transfer`.
  Joué le 2026-12-08, staging redéployé sur `fd815b2` (sondage de version
  servi, base restée en `af86e280b054`). Poste : service worker #3
  (`fd815b2`) *activated* après « Mettre à jour » ; « Offline » de DevTools,
  page rechargée : Collection (46 lignes, 106 exemplaires, égal à la base) et
  Decks (« Légalité hors ligne ») s'affichent, « Légal » revenu en ligne ;
  console `[offline] stockage persistant : persisted`.
  `check-pwa-installability.mjs --url https://gurchon-staging.spigushe.com` :
  OK sur les critères automatisables. `journalctl` du jour : aucune ligne
  `"level":"error"`, deux `sync.batch` (T10 et T11) sans refus ; les types
  `inventory.create`, `inventory.delete` et `stock.transfer` se lisent dans
  `sync_operation` (le journal ne nomme les types que des refus).
- [X] **T13. Répétition du retour arrière** : restauration de la copie
  d'avant déploiement, v1.2.2 redéployée, comportement d'un appareil en Dexie
  10 noté dans `deploiement.md`, une `inventory.*` en file refusée et isolée,
  puis la branche redéployée et la section 4 de nouveau à 0.
  Joué le 2026-12-08. API arrêtée, base R20 gardée en
  `vtes.db.avant-restauration`, `vtes-avant-deploiement-20261208T151753Z.db`
  remise (R19, journal SQLite en `delete`, aucun `-wal` à mêler) ; playbook
  sur `main` (`2e22287`) : `/health` à `1.2.2`. Les saisies de T10 et T11
  sont perdues, comme prévu.
  File : le mode avion n'étant pas disponible, la création d'un rangement
  « T13-retour » et un +1 (Gurchon Hall EN Third) ont été saisis au téléphone
  pendant l'arrêt de l'API, puis rejoués contre la v1.2.2 : un `POST /sync`
  en 422 à 16:05:15 UTC (type `inventory.create` inconnu, refusé avant toute
  écriture, absent de `sync_operation`), puis le `stock.upsert` seul en 200
  à 16:05:26, appliqué ; l'écran Synchronisation montre la création refusée.
  Poste (onglet en `fd815b2`) : bandeau de la v1.2.2 en un peu moins de
  2 minutes, grâce au sondage de version ; coquille v1.2.2 acceptée sur une
  base Dexie 10 : elle s'ouvre, un +1 (.44 Magnum EN Jyhad, 16:10 UTC) part
  et s'applique ; Collection non relue carte par carte.
  Branche redéployée (`fd815b2`) : R20 repasse, copie `vtes-apres-r20-t13.db`
  prise avant toute saisie (267 opérations des deux côtés). Section 4 sur
  `vtes-avant-deploiement-20261208T161230Z.db` et cette copie : point 1
  conforme (29 tables identiques, `card_copy` 46 « disparues » et 46
  « nouvelles », `deck` 9 et `sync_operation` 267 sur `inventory_id` seul,
  `inventory` 0 → 1, `integrity_check` à `ok`, `foreign_key_check` à 0) ;
  point 2 : 1 compte, 46 entrées, tous les autres compteurs à 0 ;
  `releve-jeu-r20-t13.txt` : `diff` vide avec `releve-jeu-r19-20261208.txt`.

Sorti de la recette, et pourquoi :

- R3, R6 et R7 sur le staging, et R1 à R8 en dehors de T1, T2, T3, T7 et T11 :
  même code qu'en local, où ils sont bons aux deux largeurs (relevé de 5.1) ;
- R9 en local : couvert contre le vrai back par les e2e `parcoursHorsLigne` et
  `fileCompleteRejouee` ; le vrai mode avion est dans T11 ;
- R10 : le rangement supprimé ailleurs est couvert par l'e2e
  `correctionVersUnAutreRangement`, le même nom créé des deux côtés par
  `test_inventory_create_binds_its_reference_to_the_same_name` (pytest).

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

**2.2 bis (2026-12-08)** : la première file s'étant rejouée avant la montée,
une seconde, sur des cartes du jeu qu'elle n'a pas touchées : +1 sur
Deflection Jyhad, une entrée nouvelle (une carte que le compte n'a pas), −1
sur Govern the Unaligned EN Jyhad, un exemplaire réel de Deflection Jyhad
ajouté à « Recette R20 en cours », une partie saisie. Relevé attendu après
la montée et le rejeu : celui du 2026-12-08 avec Deflection Jyhad à 2
possédés, 1 joué, 1 libre, et Govern the Unaligned EN Jyhad à 1 possédé,
1 joué, 0 libre.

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
| R1 | Rangements : créer, modifier, refus | [ ] | [X] | [ ] | [ ] |
| R2 | Collection en vue « Tout » et symboles | [X] | [X] | [ ] | [ ] |
| R3 | Filtres par rangement et par type | [X] | [X] | [ ] | [ ] |
| R4 | Feuille d'une ligne | [X] | [X] | [ ] | [ ] |
| R5 | Transfert | [X] | [X] | [ ] | [ ] |
| R6 | Le deck comme zone calculée | [X] | [X] | [ ] | [ ] |
| R7 | Champ « Rangement » des trois chemins de création | [X] | [X] | [ ] | [ ] |
| R8 | Supprimer un rangement plein | [X] | [X] | [ ] | [ ] |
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
  notes, libres, « Ranger… », « Retirer ») et les decks qui jouent la carte,
  en lecture, avec un lien qui ouvre le deck ;
- une modification par bloc donne une opération par bloc changé, aucune sans
  changement ;
- baisser sous ce que jouent les decks : refusé avant la file, avec un
  message ; « Retirer » désactivé tant qu'un deck puise dans le rangement ;
- « Ajouter dans un autre rangement », plusieurs fois sur la même feuille, un
  rangement différent par ajout ; l'aide « Pour une autre langue ou une
  autre extension, ajoutez une nouvelle ligne. » ;
- en vue « Tout », le bloc du haut « Exemplaires possédés » porte le total :
  le monter, puis monter un rangement ou en ajouter un, en un seul
  « Enregistrer » ;
- `+` et `−` de la ligne : visent le rangement filtré, sinon « Non rangé ».

### R5. Transfert

- « Ranger… » depuis un bloc : destination parmi tous les autres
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
  carte » (rangement prérempli), « Ranger des cartes ici » (bandeau, rangement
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

- [X] `lot14-inventaires` poussée, à jour avec `origin/main` (`2e22287`), sans
  PR. Relevé le 2026-12-07 : sept commits devant, le dernier poussé étant
  `46495f0` (ce plan de recette) ; les deux fusions Dependabot et
  `chore(release): v2.0.0` (`2f517a1`) sont venus ensuite, en local.
- [X] Production et staging : `/health` à `1.2.2` sur les deux (relevé le
  2026-12-07), release v1.2.2 « Latest ». Le tag `v1.2.2` est sur `f4194a5`,
  deux commits de documentation après `e68a3a7` (fusion de la PR #78) : même
  code. Staging sur `main` (clone du VPS, relevé le 2026-12-07).
- [X] PR Dependabot ouvertes depuis la v1.2.2 : fusionnées dans la branche
  (décision du 2026-12-07), une fusion par PR pour qu'elles se ferment à la
  fusion du lot dans `main` : #80 (back, httpx 0.29.0 et coverage 7.18.0,
  `1d5e3a4`) et #81 (front, sept mises à jour dont vite 8.4.0 et vitest 5.1.2,
  `f90a11a`).
- [X] Appareils du compte en production : lesquels, sur quelle coquille, avec
  quelle file. Ils serviront à tenir la consigne de R13 en 5.6.

### 5.1 Préparation sur le poste

- [X] Versions à `2.0.0` : `frontend/package.json`, `backend/pyproject.toml`,
  `frontend/package-lock.json`, `backend/uv.lock`, contrat réexporté
  (`uv run python scripts/export_openapi.py`, puis `--check`) et client
  régénéré (`npm run generate:client`, rien d'autre ne doit changer).
  Commit `2f517a1` du 2026-12-07, cinq fichiers, une ligne chacun ; le client
  régénéré ne change pas.
- [X] `docs/reference/deploiement.md` : « Après celui de la v2.0.0 »
  (`/health`, `GET /inventaires` en 401 sans session, `check-me` sans
  `--fix`, ligne `sync.batch` portant des `inventory.*` après une première
  saisie réelle, base IndexedDB à 100) et le retour arrière (5.7). Écrit le
  2026-12-07 ; ce que devient un appareil en Dexie 10 au retour arrière y est
  écrit le 2026-12-08, après la répétition (T13).
- [X] [decisions.md](decisions.md) du lot créé le 2026-12-07 (décisions A0 à E, écarts,
  limites connues : coquille ancienne contre API nouvelle, nom d'un rangement
  supprimé ailleurs inconnu du client, cases de 44 px). La partie « Appliqué »
  s'y ajoute en 5.6.
- [X] Suites sur l'arbre final, chacune au bon nombre (T5, puis CI de la PR #82 :
  pytest 3470 et 2 `xfail`, vitest 2300 sur 136, Playwright 122) :
  - [X] `uv run ruff check .` ; `uv run pytest` : **3470 verts et 2 `xfail`** ;
    passage du 2026-12-07 sous couverture, machine chargée (37 min) : `ruff`
    propre, 3469 verts, 2 `xfail` et un échec,
    `test_sync_concurrency.py::test_concurrent_replays_of_one_batch_apply_it_once`
    (503 au bout de 5,7 s), vert au rejeu de son fichier seul (8 sur 8).
    Second passage complet le même jour (35 min, machine encore chargée) :
    3468 verts, 2 `xfail`, deux échecs dans `test_migrations.py`
    (`MemoryError` du sous-processus Alembic, mémoire du poste épuisée au même
    moment), verts au rejeu du fichier seul (279 verts, 1 `xfail`) ; l'échec
    de concurrence ne s'est pas reproduit. À rejouer en entier sur une machine
    au repos ;
  - [X] `uv run alembic check` sur une base du scratchpad montée à la tête :
    `af86e280b054`, « No new upgrade operations detected » (2026-12-07) ;
  - [X] `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`,
    `npm run typecheck:tests` : propres le 2026-12-07, après les corrections
    R5 et R2 ;
  - [X] `npm run test` (PowerShell, `C:\…`) : **2300 sur 136 fichiers**
    (2249 sur 134 avant les corrections R5 et R2, qui ajoutent
    `stockLineSheetModel.test.ts` et six tests de feuille, 2273 avant les
    retouches du 2026-12-08) ; 2275 vert le 2026-12-08 sous couverture, avec
    lint, types, CRAP front et recensement ; 2288 vert le même jour sur
    l'arbre d'après les corrections T1 et T3 ; 2300 sur 136 vert le même
    jour sous couverture, CRAP sans régression, après le sondage de version
    (T10) ;
  - [X] `npm run test:e2e` : **122 tests** (9 `chromium`, 62 `real-backend`,
    4 `desktop`, 47 `desktop-real-backend`) ; un `EPERM` au nettoyage ou un
    worker Chromium planté se rejoue, un total différent de 122 ne vaut pas
    vert ; si un back de développement tourne, les deux échecs « Reconnexion
    nécessaire » du projet `desktop` sont connus. Passage du 2026-12-07 sur
    l'arbre final : 120 verts et deux workers plantés (`0xC0000409`,
    `offline-db-schema.spec.ts` et `lot13-dupliquer-comparer.spec.ts`), verts
    au rejeu. Il a fallu d'abord corriger `playwright.config.ts` : depuis
    Vite 8.4.0 (#81), un second `vite preview` du même projet refuse de
    démarrer (« Found another Vite preview process »), et la config en lance
    deux (`dist/` et `dist-real/`) ; les deux reçoivent `--bypass-lock`. La
    CI aurait échoué de même ;
  - [X] `scripts\run.ps1 crap` sans régression ; back fait le 2026-12-07
    (560 fonctions, pire 21, aucune régression, `export_openapi --check` à
    jour) ; front le même jour sur l'arbre final (4292 fonctions, aucune
    au-dessus de 30, aucune régression) ;
  - [X] `node scripts/testid-census.mjs --check ../docs/qa-baselines/testids-lot14-cloture.txt`
    (1051 identifiants) : aucun disparu (2026-12-07) ;
  - [X] `node scripts/check-docs-links.mjs` (racine) : propre le 2026-12-07,
    après correction du renvoi à `decisions.md`, alors pas encore créé.
- [X] **Recette locale sur le poste** (section 3, colonnes L ; remplacée le
  2026-12-08 par T1 à T4 de la version allégée), avec
  `scripts\run.ps1 preview` contre `backend/vtes.db` (déjà à R20, trois
  rangements de recette). Défauts corrigés sur la branche, suites relancées
  sur ce qui a changé.

  Relevé du 2026-12-07 (largeur précisée quand l'utilisateur l'a donnée) :

  - R1 : bon au bureau ;
  - R2 : bon au téléphone et au bureau ;
  - R3, R4, R6 : bons aux deux largeurs ;
  - R5 : bon aux deux largeurs, avec une demande (ci-dessous) ;
  - R7 : bon depuis la Collection, depuis un deck (acquisition du Lot 4b
    vérifiée sur Masika : l'exemplaire entre dans « Non rangé », réservé par
    le deck) et depuis Chercher, après un premier passage noté KO (ci-dessous) ;
  - R8 : bon aux deux largeurs ; classeur de 188 lignes supprimé, réponse
    immédiate à l'œil.

  À corriger ou à trancher en fin de recette locale :

  - [X] R5, ajout dans un rangement depuis la feuille d'une ligne, en vue
    « Tout » : la quantité peut dépasser le total que la Collection annonce pour
    la ligne, ce qui crée des exemplaires sans le dire. Exemple relevé :
    Ariete, versé par 4 préconstruits, est arrivé à 30 exemplaires. En vue
    filtrée sur un rangement, l'ajout reste normal. Décision de l'utilisateur
    (2026-12-07) : en vue « Tout », la quantité est bornée par le total de la
    ligne. Avec 4 au total dont 2 dans GTEST, Échanges ne passe pas 2 ; pour
    aller au-delà, on monte « Non rangé » ou on baisse GTEST.
    Corrigé le 2026-12-07 (`stockLineSheetModel.ts`, `pooledPlan`) : en vue
    « Tout », « Non rangé » est la réserve de la ligne et le seul bloc dont la
    quantité ajoute ou retire des exemplaires (montré à 0 s'il n'a pas
    d'entrée). Monter un autre rangement, ou « Ajouter dans un autre
    rangement », part en `stock.transfer` depuis « Non rangé », borné à ce
    qu'il a de libre, decks déduits ; baisser un rangement lui rend ses
    exemplaires. La vue filtrée garde l'écriture directe. Tests :
    `stockLineSheetModel.test.ts` et `stockLineSheet.test.tsx`. À revoir au
    poste ;
  - [X] amélioration (R2) : dans le détail des symboles, cliquer sur le nom d'un
    rangement ouvre la Collection filtrée sur ce rangement. Fait le 2026-12-07
    (`ZoneSymbols.tsx`, `stock-entry-zone-link`) ; un deck reste du texte. À
    revoir au poste, aux deux largeurs ;
  - [X] retouches du 2026-12-08 : le détail des symboles se replie sur un
    choix, un appui ailleurs ou Échap, et au bureau le survol ne le rouvre
    qu'une fois la souris sortie de la zone (`data-dismissed`) ; les notes
    d'une entrée, dans la feuille d'une ligne et à la création, sont repliées
    derrière « Ajouter une note » (`NotesField.tsx`, `stock-notes-toggle`),
    une note déjà écrite reste visible. À revoir au poste, aux deux largeurs ;
  - [X] R5, demande du 2026-12-08 : dans la feuille d'une ligne en vue
    « Tout », on doit pouvoir ajouter un exemplaire puis le ranger sans
    enregistrer entre deux. Le bloc du haut s'intitule « Exemplaires
    possédés » et porte le total de la ligne (champ « Total, tous rangements
    réunis »), avec ce qui reste dans « Non rangé » et ce que les
    decks y jouent ; monter le total ouvre aussitôt la place dans les autres
    rangements, un seul « Enregistrer » envoie l'entrée de « Non rangé » puis
    le transfert. Le total ne descend pas sous ce qui est rangé ailleurs et
    joué. Sous le total, « Retirer » disparaît ; une ligne qui n'est dans
    aucun autre rangement garde le bloc « Non rangé » d'avant. Corrigé le
    2026-12-08 (`pooledTotal`, `pooledTotalFloor`, `StockLineSheet.tsx`) ;
    e2e `lot14-inventaires` vert (10). À revoir au poste, aux deux largeurs ;
  - [X] demandes du 2026-12-08, même feuille : « Déplacer » devient
    « Ranger » partout (bouton « Ranger… » de chaque bloc, feuille de
    transfert « Ranger des exemplaires », bouton « Ranger », « Exemplaires à
    ranger », « Ranger des cartes ici » de l'état vide et son bandeau) ; et
    « Ajouter dans un autre rangement » s'ouvre plusieurs fois sur la même
    feuille, un rangement différent par ajout, les ajouts bornés ensemble par
    ce que « Non rangé » a de libre, un transfert chacun au même
    « Enregistrer ». À revoir au poste, aux deux largeurs.

### 5.2 Essai de R20 sur une copie de la production (local)

Joué le 2026-12-08 sous la forme de T6 à T8 (version allégée, relevés en tête
de ce document) ; les cases ci-dessous sont cochées à ce titre.

Dossier de travail : `ops\sauvegardes\essai-r20\`, ignoré par git avec le
reste de `ops/sauvegardes/`.

- [X] `bash ops/fetch_backups.sh` (WSL), puis, depuis `backend/` :
  `uv run python scripts/compare_db.py backup ..\ops\sauvegardes\vtes-<date>.db ..\ops\sauvegardes\essai-r20\avant.db`,
  et la même commande vers `apres.db`. `avant.db` ne sera jamais migrée.
- [X] `$env:DATABASE_URL = "sqlite:///C:/Users/Martin/Desktop/gurchon-hall/ops/sauvegardes/essai-r20/apres.db"`,
  **vérifié par `$env:DATABASE_URL` avant de lancer**, puis
  `uv run alembic upgrade head` : `f7a3c9e1b5d2` → `af86e280b054`, temps
  noté.
- [X] Section 4, points 1 et 2. Relevé : comptes …, entrées …, decks …,
  opérations au journal … ; tous les compteurs du rapprochement à 0.
- [X] Troisième copie `recette.db` (`backup` depuis `apres.db`), pour la
  recette locale sur les vraies données : `$env:DATABASE_URL` pointé dessus,
  `scripts\run.ps1 preview` dans la même console (le back lancé hérite de la
  variable), connexion à son propre compte dans un profil Chrome à part.
  - [X] l'API démarre (`/health` à `2.0.0`, `/inventaires` en 401 sans
    session) ;
  - [X] Collection en vue « Tout » : même nombre de lignes et même total
    d'exemplaires que la production lue dans une autre fenêtre ; aucun
    symbole ; chaque deck montre la même disponibilité ;
  - [X] R1 à R8 et R11 sur le vrai volume, dont la suppression d'un gros
    classeur (R8) ;
  - [X] descente refusée avant toute modification (`uv run alembic downgrade f7a3c9e1b5d2`
    sur `recette.db`, qui a maintenant des rangements), base restée à
    `af86e280b054`.
- [X] `Remove-Item Env:DATABASE_URL`, puis suppression de `apres.db` et de
  `recette.db` (`avant.db` peut rester, comme toute sauvegarde rapatriée).

### 5.3 Staging, sur la branche

Comme pour la v1.2.2 : le staging sur la branche avant la PR, pour qu'un
correctif trouvé là entre dans la même PR.

- [X] Jeu de départ de la section 2 sur le staging encore en v1.2.2 :
  sauvegarde, `jeu-de-depart-staging.sql`, relevé gardé dans
  `ops/sauvegardes/staging/releve-jeu-r19.txt`, versement de produit, miroirs
  rafraîchis en ligne, puis file en attente (2.2).
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot14-inventaires` :
  R20 s'applique, l'API redémarre, `/health` à `2.0.0`.
- [X] `bash ops/fetch_backups.sh --environment staging` rapatrie
  `vtes-avant-deploiement-<date>.db` ; une copie d'après déploiement, prise
  **avant toute saisie** sur le VPS
  (`cd ~/projects/api-gurchon-staging.spigushe.com/backend && uv run python scripts/compare_db.py backup vtes.db ~/backups/gurchon-hall-staging/vtes-apres-r20.db`),
  rapatriée par le même script ; section 4 sur la paire, tout à 0 ; relevé de
  2.1 rejoué (vers `releve-jeu-r20.txt`), `diff` vide avec
  `releve-jeu-r19.txt` (référence prise le 2026-12-08 :
  `releve-jeu-r19-20261208.txt`, voir T9).
- [X] R13 (montée des appareils), puis la section 3, colonnes S, téléphone et
  poste.
- [X] R14.
- [X] `journalctl -u gurchon-api-staging -o cat --since today` : aucune ligne
  `"level":"error"` ; des lignes `sync.batch` avec les types `inventory.*` et
  `stock.transfer`.
- [X] **Répétition du retour arrière**, sur le staging seulement :
  - [X] restaurer la copie d'avant déploiement (commandes de
    `deploiement.md`, « Restaurer une copie », avec `gurchon-api-staging` et
    le clone `api-gurchon-staging.spigushe.com`), puis
    `ansible-playbook gurchon_hall.yml -e deploy_env=staging` (sur `main`,
    v1.2.2) : `/health` à `1.2.2` ;
  - [X] sur un appareil monté en Dexie 10 avec une file vide : ce que fait la
    coquille v1.2.2 (s'ouvre-t-elle, la Collection est-elle juste, faut-il
    effacer les données du site ?). Le noter dans `deploiement.md`, retour
    arrière depuis la v2.0.0 ;
  - [X] une opération `inventory.*` restée en file face à l'API v1.2.2 :
    refus attendu et isolé par la bissection, sans bloquer le reste ;
  - [X] redéployer la branche : R20 repasse sur la base restaurée, section 4
    à nouveau à 0.
- [X] Relevé par l'utilisateur ; correctifs sur la branche, staging repassé,
  scénarios touchés rejoués.

### 5.4 Fusion et release

- [X] PR `lot14-inventaires` → `main`, CI verte, **fusion par commit de
  fusion**, pas en squash.
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging` (sur `main`) :
  `/health` à `2.0.0`, rien à migrer, un scénario court (créer un rangement,
  y transférer une carte, le supprimer).
  Joué le 2026-12-08 : staging sur `fad8743` (fusion de la PR #82), base
  restée en `af86e280b054`, `integrity_check` à `ok`. Scénario : trois lots
  `sync.batch` à 17:08 UTC, `inventory.create`, `stock.transfer` puis
  `inventory.delete`, chacun appliqué, aucun refus ; il ne reste que « Non
  rangé ».
- [X] Tag `v2.0.0` sur la tête de `main`, **release complète, pas en
  pré-release** (`fastapi_backend` lit `GET /releases/latest`).

### 5.5 Production

Rien de ce qui suit n'écrit de données de recette.

- [X] Juste avant : la sauvegarde de la nuit présente et rapatriée
  (`bash ops/fetch_backups.sh`) ; aucune saisie réelle en cours.
- [X] `ansible-playbook gurchon_hall.yml --tags backend` puis
  `--tags frontend` ; `vtes-avant-deploiement-<date>.db` présente sur le VPS.
- [X] Copie d'après déploiement, **avant toute saisie réelle**, sur le VPS :
  `cd ~/projects/api-gurchon.spigushe.com/backend && uv run python scripts/compare_db.py backup vtes.db ~/backups/gurchon-hall/vtes-apres-r20.db`
  (lecture seule de la base servie) ; les deux copies rapatriées par
  `bash ops/fetch_backups.sh`, puis section 4 en local : tout à 0, mêmes
  `comptes` et `entrees` qu'en 5.2 à la marge des saisies réelles faites
  entre les deux copies.
- [X] Depuis le poste, en lecture seule : `/health` à `2.0.0` ;
  `curl -si https://api-gurchon.spigushe.com/inventaires` en 401 sans
  `Set-Cookie` ; `/listes/zzzzzzzz` et `/comptes-rendus/zzzzzzzz` toujours
  en 404 ; `journalctl -u gurchon-api -o cat --since today` sans
  `"level":"error"`.
- [X] Sur le VPS : `uv run python scripts/manage_accounts.py check-me`, sans
  `--fix` : aucun compte sans « Moi » ni sans « Non rangé ».
- [X] Release v2.0.0 « Latest ».

Relevé de 5.5, le 2026-12-08 : release v2.0.0 « Latest », tag sur `fad8743`
(publiée à 17:15 UTC). Avant : production en `1.2.2` (`e68a3a7`), sauvegarde
de la nuit `vtes-20261208T033005Z.db` rapatriée, aucune écriture depuis
30 minutes (lectures d'un appareil du compte vers 17:08 UTC). Playbooks
`--tags backend` puis `--tags frontend` passés ;
`vtes-avant-deploiement-20261208T171844Z.db` sur le VPS. `/health` à `2.0.0`
sur `fad8743`, base en `af86e280b054`. Copie `vtes-apres-r20.db` prise à
17:23 UTC, aucune synchronisation entre les deux copies (479 opérations au
journal, dont 3 saisies réelles du jour faites avant le déploiement). Section
4 : point 1 conforme, code de sortie 1 attendu (29 tables identiques,
`card_printing_occurrence` en `--by-content` après la relecture du catalogue,
`card_copy` 189 « disparues » et 189 « nouvelles », `deck` 12 et
`sync_operation` 479 modifiées sur `inventory_id` seul, `inventory` 0 → 7,
`integrity_check` à `ok`, `foreign_key_check` à 0) ; point 2 : 7 comptes,
189 entrées, tous les autres compteurs à 0, comme en T6. `/inventaires` en
401 sans `Set-Cookie`, `/listes/zzzzzzzz` et `/comptes-rendus/zzzzzzzz` en
404, aucune ligne `"level":"error"` du jour, `check-me` : « Tous les comptes
ont un joueur Moi et un rangement Non rangé. »

### 5.6 Appareils et clôture

- [X] Chaque appareil du compte (relevé en 5.0) : bandeau accepté, base à
  100, pied « Application 2.0.0 · Serveur 2.0.0 », Collection en vue
  « Tout » avec le total d'avant, aucun symbole. Lecture seule ; si une
  saisie réelle attendait, elle s'est rejouée (écran Synchronisation vide),
  mais on n'en provoque pas.
  Relevé de l'utilisateur, le 2026-12-08 : tous les appareils passés en
  2.0.0, Collection bonne.
- [X] **Consigne** : premier rangement réel créé seulement une fois tous les
  appareils passés en 2.0.0. Levée le 2026-12-08, tous les appareils étant en
  2.0.0.
- [X] Le lendemain : sauvegarde de la nuit rapatriée, `.vtes-*.db.part`
  absent du VPS.
  Relevé du 2026-12-09 : `bash ops/fetch_backups.sh` recopie
  `vtes-20261209T033011Z.db` (19 copies sur le serveur, 18 déjà sur le
  poste) ; aucun `.vtes-*.db.part` dans `~/backups/gurchon-hall/`. La copie
  rapatriée, ouverte en lecture seule : `integrity_check` à `ok`, base en
  `af86e280b054`, 7 lignes dans `inventory`.
- [X] Issue #48 fermée par l'utilisateur.
- [X] Clôture : `docs/CHANGELOG.md` (v2.0.0, date, tag, R20, contenu, lien
  vers `decisions.md`) ; CLAUDE.md (en-tête : v2.0.0, 33 tables, vingt
  révisions appliquées, 77 opérations sur 48 chemins ; chiffres des suites :
  pytest 3470 et 2 `xfail`, vitest 2300 sur 136, e2e 122 (9, 62, 4, 47) ;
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
- Sur chaque appareil monté en Dexie 10 : rien à faire d'après la répétition
  (T13) ; la coquille v1.2.2 s'ouvre sur la base et synchronise. Si la
  Collection semblait fausse, vider la file puis effacer les données du site.
- Une opération `inventory.*` ou `stock.transfer` restée en file serait
  refusée par l'API v1.2.2 et isolée par la bissection : la ressaisir après
  la remontée.

## 6. Critère de fin

Repris du plan : un compte crée ses rangements avec leur symbole, les remplit
à la main ou par transfert, lit sa Collection en vue « Tout » avec les
symboles de ses rangements et de ses decks, la filtre par rangement et par
type, supprime un rangement plein sans perdre de carte, le tout hors ligne,
en mobile et en bureau (T1 à T13 de la version allégée du 2026-12-08, qui
remplace ici la section 3) ; la production est
migrée sans écart (5.2 et 5.5, tout à 0) ; une file en attente s'est rejouée
sur un téléphone (R13, staging) ; suites vertes au bon nombre ; v2.0.0
publiée, issue #48 fermée, décisions consignées.
