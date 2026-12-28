# Lot 18 : recette sur le staging et mise en service

> Statut : proposée le 2026-12-14, jouée le même jour sur `gurchon-staging.spigushe.com` (branche `lot-v24`, CI verte sur `c7d0dfe`, puis sur `c8c3cf0` après D17) ; **v2.4.0 en production le 2026-12-14** (PR #94, tag sur `d7f6ab7`), étapes 1 à 5 de la mise en service faites
> Lot : 18, changer l'impression d'une ligne de deck (v2.4)
> Voir aussi : [plan.md](plan.md) (table de cas, écritures du client), [decisions.md](decisions.md) (D1 à D16, C1 à C14), [../17-manques-assemblage/recette.md](../17-manques-assemblage/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

Une révision, R21 (`c18e5a7d3f20`), qui recrée le journal `sync_operation` pour
élargir son CHECK de type ; aucune table ni colonne nouvelle, aucune version
Dexie. Un type `/sync` nouveau, `deck_card.reprint`, et sa route : 78
opérations sur 49 chemins. Ce qui change à l'usage :

- le bouton « Impression » dans la ligne d'une carte d'un deck, qui déplie sous
  elle le contrôle : la part qui change (« Les proxies » ou « Les possédés »),
  l'impression visée, le nombre, et pour des possédés les rangements d'où
  prendre ce qui manque à « Non rangé » ;
- « Remplacer des proxies · N », pilule repliée dans le détail d'une carte, qui
  regroupe la conversion depuis la collection et les « Cartes nouvellement
  acquises », avec un seul « Confirmer · N » pour toutes les lignes en proxy ;
- « + Un proxy » sur la rangée des ajouts depuis le stock ;
- le pied de page Dark Pack en bas de l'écran, y compris sur les deux pages
  publiques.

Rien ne s'écrit en production : tout se joue sur le staging. La colonne « Auto »
de chaque test dit ce qu'un test automatique couvre déjà ; l'attention va à ce
qu'il ne voit pas : le rendu réel, le toucher, les vrais appareils, une vraie
file d'attente.

## Ce que l'essai sur la copie de production annonce

Essai le 2026-12-14 sur une copie de la sauvegarde du 2026-12-12 à 03:30 UTC
(`vtes-20261212T033001Z.db`, révision `af86e280b054`), prise par
`compare_db.py backup` dans un dossier temporaire, la sauvegarde d'origine et
`backend/vtes.db` jamais ouverts en écriture :

- `alembic upgrade head` passe R21 en 1,6 s ;
- `compare_db.py diff` avant et après : les 33 tables identiques, journal compris
  (712 lignes), `integrity_check` ok, aucun écart de clé étrangère ;
- `alembic downgrade af86e280b054` puis `upgrade head` sur la même copie : de
  nouveau identique à l'origine (le journal ne porte encore aucun
  `deck_card.reprint`, la descente est permise).

Sur cette copie, les 12 decks autorisent les proxies et leurs 420 lignes en
jouent (1140 proxies en tout) : chaque ligne de la production peut changer
d'impression dès la mise en service. La copie date d'avant la v2.3.0 ; refaire
l'essai sur celle de la veille avant la release (mise en service, étape 2).

## Avant de commencer

L'ordre compte pour une seule chose : T12 (rejeu d'une file de la v2.3) se
prépare **pendant que le staging sert encore la v2.3.0**. Si le staging sert
déjà `lot-v24`, R21 y est passée et la v2.3 n'y redémarre plus (l'API refuse une
base qui n'est pas à la tête de ses scripts) : voir la variante de T12.

### Données préparées sur le staging

Le 2026-12-14, un compte de recette, `recette-lot18` (staging seulement, mot
de passe hors du dépôt), a reçu par l'API de quoi jouer T1 à T11 sans rien
saisir. Toutes les lignes sont en anglais sauf mention ; chaque deck autorise
les proxies.

| Deck | Sert à | Contenu |
| --- | --- | --- |
| T1 Proxies | T1, T2, T10 | Govern the Unaligned, 3 proxies ; liste partagée en direct (`#/liste/_7ORi51P`) |
| T3 Fusion | T3 | Deflection, 2 proxies, et Deflection FR de la même extension, 1 possédé |
| T4 Possédés | T4 à T7 | Dodge, 2 possédés ; Forced Awakening, 1 possédé ; Conditioning, 1 possédé et 1 proxy |
| T8 Remplacer | T8 | Bum's Rush, 2 proxies ; Blood Doll, 3 proxies ; Wake with Evening's Freshness, 1 proxy |
| T10 Archivé | T10 | Govern the Unaligned, 2 proxies, deck archivé |

Collection : pour Dodge, outre les 2 exemplaires joués, 2 libres d'une autre
extension dans « Non rangé » (T4), 2 d'une troisième extension dans « Classeur
bleu » seulement (T5) et 1 libre en FR (T6) ; 2 Bum's Rush libres dans « Non
rangé », de la même impression que la ligne (T8). Forced Awakening et
Conditioning n'ont rien d'autre en collection (T7). Le compte-rendu public de
T10 n'a pas pu naître d'un tournoi vide : prendre un compte-rendu déjà publié
sur le staging lors d'une recette antérieure.

## Tests

### Changer l'impression des proxies

- [x] **T1. Une partie des proxies change d'extension et de langue**, au
  téléphone (auto : e2e `lot18-reprint` « des proxies changent d'extension et de
  langue en partie… », aux deux largeurs ; vitest `deckReprint`).
  *Gestes* : page du deck T1 Proxies, ligne de 3 proxies, « Impression » ;
  choisir une extension puis une langue dans « Autres impressions (en proxy) »,
  régler 1, « Changer l'impression ».
  *Attendu* : le bouton tient au bout de la première rangée de la ligne, sans
  la faire passer à la ligne. Le contrôle se déplie sous la ligne, sans feuille
  ni débordement à 390 px. Le stepper s'arrête à 3. Après l'envoi, la ligne
  d'origine porte 2 proxies et une nouvelle ligne 1 proxy dans l'impression
  choisie ; après la synchronisation et un rechargement, même état.
  Recommencer avec les 2 proxies restants : la ligne d'origine disparaît.
  *Validé le 2026-12-14 par l'e2e (CI verte sur `c7d0dfe`), sans geste sur le
  staging.*

- [x] **T2. Ne changer que la langue** (auto : vitest « ne changer que la
  langue… » ; pas d'e2e).
  *Gestes* : sur une ligne en proxy, « Impression », sans toucher à l'extension,
  choisir une autre langue.
  *Attendu* : le choix de la langue est offert d'emblée, avec « Choisir une
  langue » tant que rien n'est choisi ; l'extension reste celle de la ligne. La
  nouvelle ligne garde l'extension, change de langue.
  *Validé le 2026-12-14 sur le staging.*

- [x] **T3. Fusion avec une ligne existante** (auto : e2e « des proxies
  fusionnent dans une ligne qui a des possédés… »).
  *Gestes* : deck T3 Fusion, ligne EN de 2 proxies, vers l'impression FR qui a
  déjà 1 possédé.
  *Attendu* : une seule ligne FR, 3 exemplaires dont 2 proxies ; le possédé
  reste un possédé ; la ligne EN disparaît. Le statut et l'autorisation de proxy
  du deck ne bougent pas.
  *Validé le 2026-12-14 par l'e2e (CI verte sur `c7d0dfe`), sans geste sur le
  staging.*

### Changer l'impression des possédés

- [x] **T4. Des possédés vers une impression de « Non rangé »** (auto : e2e
  « tous les possédés passent à une impression de « Non rangé »… »).
  *Gestes* : deck T4 Possédés, « Impression », « Les possédés », choisir
  l'impression qui a 2 libres dans « Non rangé », 2.
  *Attendu* : la tête de liste « En collection » ne montre que les impressions
  qui ont des libres, avec leur nombre (D13) ; rien n'est grisé ni masqué (D11).
  Aucun choix de rangement n'est demandé. Après l'envoi, la ligne d'origine
  disparaît ; dans la Collection, ses 2 exemplaires sont redevenus libres et
  les 2 de la nouvelle impression sont dans le deck.
  *Validé le 2026-12-14 par l'e2e (CI verte sur `c7d0dfe`), sans geste sur le
  staging.*

- [x] **T5. Des possédés avec transfert depuis un classeur** (auto : e2e « des
  possédés avec transfert depuis un classeur choisi… »).
  *Gestes* : même deck, vers l'impression qui n'a de libres que dans « Classeur
  bleu ».
  *Attendu* : la phrase « « Non rangé » couvre 0 exemplaire : 2 à prendre dans
  d'autres rangements. » nomme « Non rangé », jamais « le rangement du deck »
  (D14). « Changer l'impression » reste inactif tant que les rangements choisis
  ne couvrent pas le besoin (D10). Le récapitulatif dit « (2 de Classeur bleu
  transférés dans « Non rangé ») ». Après la synchronisation, le classeur a 2
  exemplaires de moins, le deck les joue.
  *Validé le 2026-12-14 par l'e2e (CI verte sur `c7d0dfe`), sans geste sur le
  staging.*

- [x] **T6. Le stepper suit les libres** (auto : vitest « ramène le nombre réglé
  quand l'impression choisie a moins de libres… » ; pas d'e2e).
  *Gestes* : régler 2, puis choisir une impression qui n'a qu'un libre.
  *Attendu* : « Ramené à 1 : … n'a que 1 exemplaire libre. » ; le stepper
  s'arrête à 1.
  *Validé le 2026-12-14 sur le staging.*

- [x] **T7. Rien à proposer** (auto : vitest « sur une ligne possédée, le
  panneau n'a que l'explication… » ; D16).
  *Gestes* : deck T4 Possédés, « Impression » sur Forced Awakening (possédé
  seul), puis sur Conditioning (un possédé et un proxy), « Les possédés ».
  *Attendu* : le panneau ne montre que l'explication et « Annuler » : « Aucune
  autre impression de cette carte n'a d'exemplaire libre dans votre
  collection… » ; sur Conditioning, la phrase ajoute « Les proxies, eux,
  changent librement d'impression. », et « Les proxies » propose bien des
  impressions. Le cas « Cette carte n'a aucune autre impression à proposer. »,
  pour des proxies, ne se produit que pour une carte sans extension réelle
  (toute langue de la table est proposée pour chaque extension) : couvert par
  vitest seulement.
  *Validé le 2026-12-14 sur le staging.*

### Remplacer des proxies (D15)

- [x] **T8. La pilule et sa confirmation unique** (auto : e2e `lot-import-vdb`
  « le détail d'une carte replie « Remplacer des proxies »… » ; vitest
  `stockServe` ; reste le rendu et le toucher).
  *Gestes* : deck T8 Remplacer, détail de Bum's Rush, puis de Blood Doll.
  *Attendu* : sur la rangée des ajouts, dans l'ordre, les puces du stock,
  « Remplacer des proxies · N », « + Un proxy ». Déplié : « Depuis votre
  collection » seulement s'il y a des libres, puis « Cartes nouvellement
  acquises », un stepper par ligne en proxy, à 0 au départ. « Confirmer · 0 »
  est grisé ; régler 1 sur deux lignes donne « Confirmer · 2 », qui part en une
  seule écriture : l'écran Synchronisation montre les deux lignes dans le même
  envoi. Une carte sans proxy n'a pas la pilule, et « + Un proxy » reste sur la
  rangée des ajouts.
  *Validé le 2026-12-14 par l'e2e (CI verte sur `c7d0dfe`), sans geste sur le
  staging.*

### Écrans

- [x] **T9. Au bureau** (auto : projet `desktop-real-backend`, mêmes scénarios
  que T1 à T5).
  *Gestes* : refaire T1 et T5 sur un écran de 1440 px.
  *Attendu* : le contrôle se déplie dans la ligne du tableau sans le décaler
  ailleurs ; les listes d'impressions restent lisibles ; rien ne déborde.
  *Validé le 2026-12-14 par l'e2e (CI verte sur `c7d0dfe`), sans geste sur le
  staging.*

- [x] **T10. Deck archivé et pages publiques** (auto : e2e « un deck archivé n'a
  pas le bouton « Impression » » ; captures à 390 et 1440 px pour le pied de
  page).
  *Gestes* : ouvrir T10 Archivé ; puis une page courte (Accueil d'un compte
  vide), une liste partagée (`#/liste/<jeton>`) et un compte-rendu public
  (`#/compte-rendu/<jeton>`), au téléphone et au bureau ; imprimer le
  compte-rendu.
  *Attendu* : aucun bouton « Impression » sur un deck archivé. Le pied de page
  Dark Pack est collé en bas de l'écran quand la page est courte, après le
  contenu quand elle est longue ; les deux pages publiques ont la marque
  « Gurchon Hall » en tête et le même pied. Le compte-rendu imprimé n'a ni la
  marque, ni le pied, ni la mention Dark Pack.
  *Validé le 2026-12-14 sur le staging.* Constat hors de cet attendu : le deck
  archivé offre encore « Checklist d'assemblage », et la checklist s'imprime.
  C'était voulu par le code du Lot 17, sans décision écrite. Corrigé le jour
  même (D17) : le bouton disparaît d'un deck archivé ; vitest et l'e2e
  « un deck archivé n'a pas le bouton « Impression » », aux deux largeurs, le
  vérifient. Revu sur le staging le 2026-12-14 (`c8c3cf0`) : le deck archivé
  « T1 Légal avec proxies » du compte `recette-lot17`, qui joue 7 proxies, n'a
  plus le bouton.

### Hors ligne et rejeu (critère offline-first, CLAUDE.md §3)

- [x] **T11. Saisie hors ligne, puis rejeu** (auto : e2e « un changement saisi
  hors ligne se voit dans la projection… » et « un rejeu refusé (libres pris
  ailleurs)… » ; pas de vrai appareil).
  *Gestes* : sur le téléphone, mode avion ; changer l'impression de proxies,
  puis de possédés avec un transfert depuis un classeur ; rétablir le réseau.
  Variante à deux appareils : hors ligne sur le premier, prendre sur le second,
  en ligne, les libres visés par le premier, puis rétablir le réseau du premier.
  *Attendu* : hors ligne, la ligne change tout de suite à l'écran et
  Synchronisation compte les opérations en attente (un `stock.transfer` puis le
  changement). Au retour du réseau, la file se vide sans refus. Dans la
  variante, le changement est refusé et se lit dans Synchronisation ; la ligne
  d'origine réapparaît intacte, le transfert passé n'a fait que déplacer les
  cartes de rangement (D3).
  *Validé le 2026-12-14*. Journal du staging, compte 3 : un envoi `sync.batch`
  à 11:06:06 (14 opérations, 14 appliquées), aucun rejeu, aucun refus. La
  variante à deux appareils n'a pas été jouée : le refus reste couvert par l'e2e
  « un rejeu refusé (libres pris ailleurs)… ».

- [x] **T12. Une file écrite par la v2.3 se rejoue sans perte** (auto : pytest
  et vitest sur les formes de la v2.3 ; pas d'e2e d'appareil réel).
  *Préparation, staging encore en v2.3.0* : sur le téléphone, ouvrir le staging,
  vérifier que la coquille est la v2.3 (pas de bouton « Impression » dans une
  ligne de deck), mode avion, puis saisir : une partie ; une carte ajoutée à un
  deck ; un proxy remplacé par un exemplaire du stock ; un transfert entre deux
  rangements. Ne pas rétablir le réseau, ne pas fermer l'application.
  *Déploiement* : depuis `ops/`, dans WSL,
  `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot-v24`
  (le rôle passe R21 par `alembic upgrade head`).
  *Gestes* : rétablir le réseau, ouvrir Synchronisation, attendre la fin,
  accepter « Mettre à jour », rouvrir.
  *Attendu* : la file se vide sans refus ; les quatre saisies sont là ; la
  ligne `sync.batch` du journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  ne porte aucun refus ; la base IndexedDB reste à sa version (100).
  *Variante, staging déjà sur `lot-v24`* : la v2.3 n'y redémarre qu'après
  `uv run alembic downgrade af86e280b054` sur le VPS, depuis le code de la
  branche, refusé dès qu'un `deck_card.reprint` est au journal. Plutôt que de
  redescendre, se rabattre sur un onglet resté ouvert sur l'ancienne coquille
  s'il en reste un (DevTools, Network, Offline), sinon sur les tests
  automatiques et sur `scripts/sync_report.py` après la mise en production.
  *Validé le 2026-12-14*, variante principale (préparation sur la v2.3.0, puis
  déploiement de `lot-v24`). Journal du staging, compte 3 : deux envois
  `sync.batch`, à 10:54:12 (8 opérations, 8 appliquées) et à 11:03:22
  (13 opérations, 13 appliquées), aucun rejeu, aucun refus.

### Suites

- [x] **T13. Suites complètes** (CI verte sur `c8c3cf0` le 2026-12-14, après
  D17 : pytest 3594 et 2 `xfail`, couverture du back au-dessus de son plancher
  de 98 % ; vitest 2818 sur 180 fichiers, au-dessus des planchers 97/98/97/90 ;
  CRAP des deux couches ; Playwright 162 sur 162 ; recensement des
  `data-testid` contre `docs/qa-baselines/testids-lot-18.txt`). À refaire sur
  la tête de la branche si elle bouge encore.

## Mise en service

1. [X] Commits restants (cette recette, les documents de clôture), CI verte,
   `chore(release): v2.4.0` (versions de `pyproject.toml`, `uv.lock`,
   `openapi.json`, `package.json`, `package-lock.json`), PR sortie du
   brouillon, fusion. Les PR Dependabot #90, #91 et #92, intégrées à la branche,
   se ferment avec la fusion ou à la main.
2. [x] Avant la release : `ops/fetch_backups.sh` pour la copie de la veille, puis
   refaire l'essai de R21 dessus (`compare_db.py backup`, `snapshot`, `upgrade
   head` avec `DATABASE_URL` pointé sur la copie, `snapshot`, `diff`) : toutes
   les tables identiques, intégrité ok.
   *Fait le 2026-12-14* sur la copie de 03:30 UTC (`vtes-20261214T033008Z.db`,
   révision `af86e280b054`), recopiée par `compare_db.py backup` dans un dossier
   temporaire, empreinte SHA-256 de la sauvegarde identique avant et après.
   `upgrade head` passe R21 ; `diff` : les 33 tables identiques, journal compris
   (712 lignes), `integrity_check` ok, aucun écart de clé étrangère. La descente
   vers `af86e280b054` rend une base de nouveau identique à l'origine. Rien n'a
   bougé depuis la copie du 2026-12-12 : dernière opération synchronisée le
   2026-12-09, 12 decks qui autorisent tous les proxies, 420 lignes et
   1140 proxies.
3. [X] Release `v2.4.0` sur `main`, notes pour l'utilisateur (changer
   l'impression d'une ligne, « Remplacer des proxies » replié, « + Un proxy »
   sur la rangée des ajouts), puis `ansible-playbook gurchon_hall.yml`. Le
   rôle sauvegarde la base avant de passer R21.
   *Fait le 2026-12-14* : PR #94 fusionnée à 17:27 UTC (`d7f6ab7`), release
   publiée à 17:29, copie d'avant déploiement
   `vtes-avant-deploiement-20261214T173159Z.db`, API redémarrée à 17:32:34.
4. [x] Relevés en lecture seule : `/health` rend `2.4.0` ; l'écran Compte dit
   « Application 2.4.0 · Serveur 2.4.0 » ; `alembic current` sur le VPS rend
   `c18e5a7d3f20` ; après une première saisie réelle, une ligne `sync.batch`
   porte un `deck_card.reprint`.
   *Relevé le 2026-12-14 à 17:34 UTC* : `/health` rend `2.4.0` (le staging,
   déployé depuis `lot-v24` avant le passage de version, rend encore `2.3.0`) ;
   le clone du VPS est sur `v2.4.0` ; `alembic current` rend `c18e5a7d3f20
   (head)`. Première saisie réelle après le déploiement de l'API : un envoi
   `sync.batch` à 17:33:52 (63 `stock.delete`, 63 appliquées, aucun refus),
   parti d'une coquille v2.3, le front n'étant construit qu'à 17:34:36 : une
   saisie de la v2.3 passe sur le serveur v2.4. Le front de production est sur
   `v2.4.0` (`d7f6ab7`), `dist/` construit à 17:34:36, `sw.js` servi depuis
   17:34:40, nouveau point d'entrée `index-ByCdXQZH.js`. Premier changement
   d'impression réel : un envoi `sync.batch` à 17:38:25 (1 opération, 1
   appliquée, aucun refus), un `deck_card.reprint` au journal `sync_operation`
   à l'état `applied`. Dès lors, la descente de R21 est refusée : un retour
   arrière passe par la restauration de la copie d'avant déploiement (voir
   plus bas). L'écran Compte dit « Application 2.4.0 · Serveur 2.4.0 » à
   17:39 UTC, le pied de page Dark Pack en bas.
5. [x] Clôture : `docs/CHANGELOG.md`, état actuel de `CLAUDE.md`, statut du lot
   dans `docs/roadmap.md` et `docs/README.md`, `decisions.md` du lot,
   `docs/reference/deploiement.md` (retour arrière ci-dessous).
   *Rédigée le 2026-12-14.*
6. [x] Facultatif : `scripts/sync_report.py` les jours suivants, sur le VPS ou
   sur une copie rapatriée par `ops/fetch_backups.sh` (pas de hausse des
   refus).
   *Fait le 2026-12-28*, sur une copie de la sauvegarde de production de la
   nuit (`vtes-20261228T033001Z.db`) : depuis le 2026-12-14, 271 opérations
   appliquées sur quatre jours (14, 16, 17 et 18 décembre), aucune refusée,
   dont 58 `deck_card.reprint` et 116 `deck_card.upsert`. Avant la v2.4.0,
   712 opérations, aucune refusée non plus : pas de hausse.

### Retour arrière depuis la v2.4.0

Le rôle ne fait que monter (`alembic upgrade head`) : redéployer
`-e gurchon_release_tag=v2.3.0` sur une base à `c18e5a7d3f20` échoue, la v2.3
ne connaît pas cette révision. Il faut d'abord redescendre, sur le VPS, depuis
le code de la v2.4 : `uv run alembic downgrade af86e280b054`. La descente est
refusée, avant toute modification, dès qu'un `deck_card.reprint` est au journal,
c'est-à-dire dès le premier changement d'impression synchronisé : le retirer
ferait réappliquer son rejeu. Dans ce cas, restaurer la copie d'avant
déploiement (tout ce qui a été saisi depuis est perdu), puis redéployer la
v2.3.0. Un `deck_card.reprint` resté en file sur un appareil serait refusé en
422 par la v2.3 et isolé par la bissection : le refaire après la remontée.
