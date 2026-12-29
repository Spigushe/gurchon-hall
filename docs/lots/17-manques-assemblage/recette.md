# Lot 17 : recette sur le staging et mise en service

> Statut : proposée le 2026-12-11, à jouer par l'utilisateur sur `gurchon-staging.spigushe.com` (branche `lot-17-manques`, `6f15767`, révision de P12 comprise, redéployée le 2026-12-12)
> Lot : 17, manques et assemblage (v2.3)
> Voir aussi : [plan.md](plan.md) (P11, P12), [../14c-import-vdb/recette.md](../14c-import-vdb/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

Ni révision, ni version Dexie, ni nouvelle opération : toujours 77 opérations sur
48 chemins. Ce qui change à l'usage : le statut d'un deck est calculé par le
serveur à la lecture (« Complet » si le deck est légal le jour même et ne joue
aucun proxy, « En préparation » sinon), la checklist d'assemblage, le retrait de
l'autorisation de proxy quand le dernier proxy disparaît, l'icône ADV. Le
champ `status` envoyé par l'API ou par une file de la v2.2 est ignoré.

Rien ne s'écrit en production : tout se joue sur le staging. La colonne
`deck.status` reste en base sans être lue, donc le retour arrière est un simple
redéploiement de `v2.2.0` (aucune base à restaurer).

La colonne « Auto » dit si un test automatique couvre déjà le scénario. Quand il
y en a un, l'attention va à ce qu'il ne voit pas : le rendu réel, le toucher, le
PDF du navigateur, les vrais appareils.

## Ce que le relevé sur la production annonce

Relevé en lecture seule, le 2026-12-11, sur la copie de 03:30 UTC (v2.2.0,
révision `af86e280b054`, la tête), calcul du jour. Huit decks non archivés
sont aujourd'hui « Montés » : tous sont légaux et tous jouent des proxies
(de 87 à 102 chacun). Les huit passeront donc « En préparation » à la mise en
service. Les quatre autres decks étaient déjà en préparation et le restent.
Aucun deck n'en devient « Complet », aucun archivé. Aucun cas « illégal » : le
cas d'un deck monté qui devient illégal n'existe pas dans ces données, le
tester sur le staging (T1).

## Avant de commencer

Le staging tourne déjà sur la branche : la file de la v2.2 de T11 ne peut plus
s'écrire qu'en redéployant `main` (voir T11). Le reste ne dépend pas de l'ordre.

Données à avoir sur le staging (les decks de la recette du 2026-12-10 suffisent,
sinon en créer) :

- un deck **légal sans proxy** (12 cartes de crypte minimum, 60 à 90 de
  bibliothèque, aucune carte interdite) ;
- un deck **légal qui joue des proxies** ;
- un deck **illégal** (crypte trop courte) ;
- des exemplaires libres dans « Non rangé » et dans un classeur, pour que la
  bulle des rangements ait de quoi dire ;
- un vampire advanced dans un deck, et une carte POD (impression Print on
  Demand) pour le « POD » de la checklist.

### Données préparées sur le staging

Le 2026-12-12, un compte de recette, `recette-lot17` (staging seulement, mot
de passe hors du dépôt), a reçu de quoi jouer T1 à T10 sans rien saisir :

| Deck | Sert à | État attendu |
| --- | --- | --- |
| T1 Légal sans proxy | T1, T2, T3 | Complet (légal, aucun proxy, autorisation cochée pour T3) |
| T1 Légal avec proxies | T1, T2, T3 | En préparation (légal, 9 proxies) |
| T1 Illégal | T1, T2, T3 | En préparation (crypte de 8) |
| T4 Checklist | T4, T5, T6, T10 | En préparation, 44 proxies : 28 cases colorées, 16 vides ; vampire advanced (Batsheva), 3 cartes POD, notes de 12 lignes |
| T7 Prendre au stock | T7 | En préparation, légal, 9 proxies tous couverts par des exemplaires libres de « Non rangé », autorisation cochée |
| T8a Retirer la ligne | T8 (a) | légal, un seul proxy (ligne `1x`, sans exemplaire libre), autorisation cochée |
| T8b Remplacer depuis le stock | T8 (b) | légal, un seul proxy, un exemplaire libre dans « Non rangé », autorisation cochée |
| T8c Mise à jour VDB | T8 (c) | légal, lié au deck VDB `12761` (TWDA, « Baby meeting »), plus une ligne en proxy absente de VDB (exemplaire libre dans « Non rangé ») : la mise à jour retire la ligne ; autorisation cochée |
| T8d Illégal un proxy | T8 (variante) | En préparation, **illégal** (crypte de 8), un seul proxy sur une ligne `1x` (sans exemplaire libre), autorisation cochée : retirer la ligne ne change ni le statut ni l'autorisation |
| T10 Vampire advanced joué | T10 | Complet, deux vampires advanced, une partie jouée (version 1) et un lien public en direct |

« Classeur bleu » (classeur) porte les exemplaires libres répartis avec « Non
rangé » pour la bulle de T5 : « Anachronism », « Body Bag », « Body of Sun »,
« Steadfastness » et « Stone Dog » du deck T4 disent « Non rangé : 1 · Classeur
bleu : 2 ». Pour T9, six cartes ont trois exemplaires libres dans « Non rangé »
et aucun deck : Far Fatuus, Alpha Glint, Seraph's Second, Infection, Follow the
Alpha, Gargoyle Slave (les deux premières ont aussi un exemplaire libre dans
« Classeur bleu »). Ces données ont été relues par l'API et à l'écran (checklist
de T4 à 1440 et 390 px) avant la recette.

Remise en état le 2026-12-12, après un premier passage de T7, T8 et T9 sous
l'ancienne règle de P12 : T7 et T8a à T8c ont retrouvé leurs proxies, leurs
exemplaires libres et leur autorisation cochée, T8d a été ajouté, et le deck
créé pendant T9 a été supprimé avec l'entrée de stock qu'il avait fait naître.
T9 repart d'un compte sans autre deck que ceux du tableau, avec ses six cartes
libres intactes.

## Tests

### Statut calculé

- [X] **T1. Statut calculé à la lecture** (auto : e2e `lot17-manques` « un deck
  légal sans proxy est Complet… », vitest, pytest ; reste à regarder la
  présentation et un deck réel).
  *Mise en place* : trois decks du staging, l'un légal sans proxy, l'autre
  légal avec des proxies, le dernier illégal.
  *Gestes* : ouvrir la liste des decks, puis chaque page de deck.
  *Attendu* : le premier est « Complet », les deux autres « En préparation ».
  Aucun bouton « Marquer monté » ni « Repasser en préparation », plus de phrase
  « Seul un deck légal peut être marqué monté ». Un deck qui était « Monté » avec
  un proxy ou illégal avant le déploiement s'affiche « En préparation ».

- [X] **T2. Onglet « Complets » et accueil** (auto : e2e « les statuts
  s'appellent « Complet » et « En préparation » »).
  *Gestes* : `#/decks`, onglets ; puis l'accueil.
  *Attendu* : l'onglet s'appelle « Complets » (plus « Montés »), il ne liste que
  les decks complets ; les « Brouillons » restent séparés. L'accueil dit
  « decks complets ». `#/decks?filtre=actifs` mène toujours à l'onglet
  « Complets ».

- [X] **T3. Le statut demandé à l'API est ignoré** (auto : pytest et e2e « le
  statut demandé à l'API est sans effet »).
  *Gestes* : sur un deck en préparation, renommer ou changer l'archétype par
  « Modifier ». Sur un deck complet, ajouter un proxy depuis le détail d'une
  carte.
  *Attendu* : le statut ne bouge que par la règle : le deck complet repasse « En
  préparation » après la synchronisation, le deck en préparation ne devient pas
  complet par une modification de formulaire. Hors ligne, l'appareil garde le
  dernier statut connu du serveur jusqu'à la synchronisation (limite décidée au
  plan, P11).

### Checklist d'assemblage

- [X] **T4. Checklist à l'écran, mobile et bureau** (auto : e2e « la checklist
  d'un deck : une case par exemplaire », aux deux largeurs ; vitest ; reste à
  voir à l'œil).
  *Mise en place* : un deck en préparation avec des cartes réelles, des
  proxies que des exemplaires libres pourraient remplacer, des proxies sans
  exemplaire libre, une carte POD.
  *Gestes* : page du deck, « Checklist d'assemblage » ; sur un téléphone, puis
  sur un écran de bureau de 1024 px et plus.
  *Attendu* : une ligne par carte « 3x Nom de la carte » ; à droite, « POD » le
  cas échéant, puis une case par exemplaire : **grise** (exemplaire réel dans le
  deck), **colorée** (proxy qu'un exemplaire libre pourrait remplacer),
  **vide** (proxy à obtenir). La légende dit les trois états. Les notes du deck
  tiennent sur environ cinq lignes. Deux colonnes dès 1024 px, une colonne en
  dessous. Aucune ligne ne déborde, aucune case ne change de taille d'une ligne
  à l'autre.

- [X] **T5. Bulle des rangements** (auto : vitest `checklistFreeWhere`,
  `bubblePlacement`, et le correctif `f057775` ; le toucher réel n'est pas
  couvert).
  *Gestes* : au bureau, survoler une case colorée ; sur téléphone, la toucher,
  puis toucher ailleurs.
  *Attendu* : une bulle à gauche des cases, du type « Non rangé : 1 · Classeur
  bleu : 2 », qui ne fait bouger aucune case ni ne sort de l'écran, y compris
  sur une ligne de la colonne de droite et sur une ligne tout en haut. Au
  toucher, elle s'ouvre, puis se ferme au toucher suivant ailleurs. Une case
  grise ou vide n'en montre pas.

- [X] **T6. Impression en PDF** (auto : e2e « la checklist rendue en PDF (média
  print) tient sur une page A4 » ; le PDF du navigateur lui-même n'est pas
  couvert, c'est le sens de ce test).
  *Gestes* : sur la checklist, « Imprimer » ou Ctrl+P dans Chrome, destination
  « Enregistrer au format PDF », A4, marges par défaut. Une fois **avec** et une
  fois **sans** « Graphiques d'arrière-plan ». Refaire avec un deck dont les
  notes sont longues.
  *Attendu* : une seule page A4, marges blanches, retrait latéral régulier,
  **rien de rogné à droite**. Avec les graphiques d'arrière-plan : cases grises
  et colorées en couleur. Sans : les trois états restent distinguables (la
  légende le dit aussi) et le texte reste lisible. Les notes longues ne
  poussent pas la checklist sur une seconde page. Sur Chrome Android, même
  rendu si possible.

### Autorisation de proxy (P12)

- [X] **T7. « Prendre au stock » qui retire le dernier proxy** (passé le
  2026-12-12, rejoué le même jour sur `6f15767` après la révision de P12, le
  retrait passant au serveur ; auto : e2e
  « « Prendre au stock » qui retire le dernier proxy fait passer le deck
  Complet »).
  *Mise en place* : un deck légal dont tous les proxies ont un exemplaire libre,
  `proxies autorisés` coché.
  *Gestes* : « Prendre au stock » sur le deck entier, attendre la
  synchronisation.
  *Attendu* : le deck passe « Complet » ; le bouton « Checklist d'assemblage » et
  la mention « proxies autorisés » du sous-titre disparaissent ; la case
  « Proxies autorisés » du formulaire « Modifier » reste et est décochée ; la
  cocher de nouveau la garde cochée, sans mention dans le sous-titre ni dans la
  liste des decks tant que le deck reste complet.

- [X] **T8. Les autres écritures qui retirent le dernier proxy** (passé le
  2026-12-12, rejoué le même jour sur `6f15767`, variante du deck illégal
  comprise ; auto :
  vitest sur les files ; e2e pour la mise à jour VDB seulement).
  *Gestes* : sur un deck légal qui joue un seul proxy, autorisé : (a) retirer la
  ligne en proxy depuis le deck ; (b) variante : remplacer le proxy depuis le
  détail d'une carte par un exemplaire du stock ; (c) une mise à jour depuis VDB
  qui supprime la ligne en proxy.
  *Attendu* : dans chaque cas, le deck est « Complet » et l'autorisation de
  proxy est retirée par la même écriture, après la synchronisation. Hors ligne,
  la case reste cochée jusqu'à la synchronisation.
  *Variante (P12 revue le 2026-12-12)* : sur un deck **illégal** qui joue un
  seul proxy, retirer la ligne en proxy : le deck reste « En préparation » et
  garde son autorisation.

- [X] **T9. Un deck en construction garde son autorisation** (passé le
  2026-12-12 sous l'ancienne règle ; règle revue le même jour par
  l'utilisateur, rejoué sur `6f15767` ; auto : pytest ; pas d'e2e).
  *Gestes* : créer un deck avec « Proxies autorisés » coché, y ajouter des
  cartes réelles du stock, sans jamais de proxy ; y mettre un proxy puis l'en
  retirer tant que le deck est illégal ; enfin le compléter avec des cartes
  réelles jusqu'à le rendre légal.
  *Attendu* : l'autorisation reste cochée tant que le deck est illégal, proxy
  ajouté puis retiré compris. Elle tombe à l'écriture qui le rend « Complet »
  (après la synchronisation). Recocher la case sur ce deck complet la garde,
  même après une écriture de cartes qui le laisse complet. Une mise à jour VDB qui
  ajoute des proxies à un deck complet le repasse « En préparation »
  (auto : e2e « une mise à jour VDB qui ajoute des proxies… »).

### Icône ADV

- [X] **T10. Icône ADV** (auto : e2e « une ligne de crypte advanced porte
  l'icône ADV dans un deck » ; reste à voir le rendu).
  *Gestes* : ouvrir un deck avec un vampire advanced, au téléphone et au bureau ;
  la version jouée (`#/decks/<clé>/versions/<n>`) ; l'aperçu d'un deck partagé.
  *Attendu* : l'icône ADV à côté du nom du vampire advanced dans les tableaux,
  sans casser la ligne ; rien à côté d'un vampire non advanced.

### Rejeu d'une file de la v2.2 (critère offline-first, CLAUDE.md §3)

- [X] **T11. Une file écrite par la v2.2 se rejoue sans perte** (auto : vitest
  et pytest sur un `deck.update` portant `status` ; pas d'e2e d'appareil réel).
  Le staging est déjà en v2.3 : il faut d'abord y remettre la v2.2.
  *Préparation* : depuis `ops/`, dans WSL, redéployer `main` (v2.2.0) sur le
  staging seulement :
  `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=main`.
  Sur le téléphone, ouvrir le staging, laisser le bandeau de mise à jour
  s'accepter, puis vérifier que l'ancienne coquille est bien chargée : la page
  d'un deck montre le bouton « Marquer monté » et pas « Checklist
  d'assemblage » (« Application 2.2.0 » dans l'écran Compte ne suffit pas, la
  branche porte encore ce numéro). Couper le
  réseau (mode avion) et saisir, **avec l'ancienne coquille** : une partie ; un
  « Marquer monté » sur un deck légal sans proxy ; un « Marquer monté » sur un
  deck illégal (la v2.2 le laisse faire hors ligne) ; une carte ajoutée à un
  deck. Ne **pas** rétablir le réseau et ne pas fermer l'application.
  *Déploiement* : redéployer la branche
  (`ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot-17-manques`).
  *Gestes* : rétablir le réseau sur le téléphone, ouvrir l'écran
  Synchronisation, attendre la fin, accepter « Mettre à jour », rouvrir.
  *Attendu* : la file se vide sans refus ; la partie et la carte sont là ; les
  deux `deck.update` portant `status` sont acceptés (le champ est ignoré), et
  les decks affichent leur statut calculé (le légal sans proxy « Complet », le
  illégal « En préparation ») ; la ligne `sync.batch` du journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  ne porte aucun refus ; la base IndexedDB reste à sa version (100). Une
  coquille v2.2 encore ouverte sur un autre appareil continue de synchroniser
  sans erreur.
  *Si le redéploiement de `main` n'est pas souhaité* : laisser un onglet du
  staging ouvert depuis avant le 2026-12-11 22:52 UTC, s'il en reste un, et y
  couper le réseau (DevTools, Network, Offline) : la page garde l'ancien code
  tant qu'on ne la recharge pas ; sa saisie hors ligne écrit la file de la
  v2.2. Sinon, pas d'appareil à préparer : se rabattre sur les tests
  automatiques et sur ce qu'a relevé le journal des refus de `/sync` après la
  mise en production (`scripts/sync_report.py`).
  *Résultat, le 2026-12-12* : la file v2.2 saisie hors ligne sur le téléphone
  (compte `recette-lot17`) s'est rejouée après le redéploiement de la branche en
  un lot de 4 opérations, 4 appliquées, aucun refus (`sync.batch` de 17:04 UTC) ;
  aucun autre lot du journal ne porte de refus. Relu par l'API : la partie est
  là, la carte ajoutée aussi (deck « t9 »), « T1 Légal sans proxy » est
  « Complet » et « T1 Illégal » « En préparation ». La version de la base
  IndexedDB n'a pas été relevée. Constat pendant le test : la checklist
  s'offrait sur « T1 Illégal », sans proxy ; P12 est étendue (bouton masqué dès
  qu'un deck ne joue aucun proxy).

### Suites

- [X] **T12. Suites complètes** (CI verte sur `6f15767`, puis sur `7902982`,
  le 2026-12-12 : pytest 3530 et 2 `xfail`, vitest 2529 sur 156 fichiers, CRAP
  des deux couches, Playwright 148 sur 148). À refaire sur la tête de la branche si elle bouge :
  `scripts\run.ps1 test`, `npm run test:e2e`, recensement des `data-testid`
  (`docs/qa-baselines/testids-lot-17-cloture.txt`, vert le 2026-12-12).

## Mise en service

1. [X] Commits restants (cette recette, les documents de clôture), CI verte,
   `chore(release): v2.3.0` (versions de `pyproject.toml`, `uv.lock`,
   `openapi.json`, `package.json`, `package-lock.json`), PR sortie du
   brouillon, fusion. Le staging répond aujourd'hui `2.2.0` sur `/health` : c'est
   la version de `pyproject.toml` de la branche, pas un défaut.
2. [X] Avant la release : refaire `ops/fetch_backups.sh` pour avoir la copie de la
   veille, et relancer le relevé du statut (huit « Montés » annoncés
   « En préparation »). *Fait le 2026-12-12* sur la copie de 03:30 UTC
   (`vtes-20261212T033001Z.db`), en lecture seule, empreinte identique avant et
   après : rien n'a bougé depuis le 2026-12-11, huit decks « Montés » passent
   « En préparation », aucun ne devient « Complet », quatre brouillons restent
   en l'état.
3. [X] Release `v2.3.0` sur `main`, notes pour l'utilisateur (le statut devient
   automatique, huit decks changent d'affichage, la checklist), puis
   `ansible-playbook gurchon_hall.yml`. Le déploiement ne fait ni migration ni
   écriture de données.
4. [X] Relevés en lecture seule : `/health` rend `2.3.0` ; l'écran Compte dit
   « Application 2.3.0 · Serveur 2.3.0 » ; la liste des decks affiche « En
   préparation » sur les huit decks relevés ; `scripts/sync_report.py` les
   jours suivants (pas de hausse des refus de `deck.update`).
   *Relu le 2026-12-28*, sur une copie de la sauvegarde de production de la
   nuit : aucune saisie entre la v2.3.0 et la v2.4.0 (12 et 13 décembre) ;
   depuis, 5 `deck.update` parmi 271 opérations, aucune refusée.
5. [X] Clôture : `docs/CHANGELOG.md`, état actuel de `CLAUDE.md`, statut du lot
   dans `docs/roadmap.md` et `docs/README.md`, `decisions.md` du lot,
   `docs/reference/deploiement.md` (retour arrière : `-e gurchon_release_tag=v2.2.0`
   suffit, aucune révision ; une file v2.3 qui porte un deck qui n'a plus
   l'autorisation de proxy se rejoue sans autre effet).
