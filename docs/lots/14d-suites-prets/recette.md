# v2.5.1 : recette sur le staging et mise en service

> Statut : proposée le 2026-12-28, jouée sur `gurchon-staging.spigushe.com` (branche `v2.5.1`) les 2026-12-28 et 2026-12-29 ; mise en service le 2026-12-29 (`98bc2d2`, tag `v2.5.1` déplacé ensuite sur le commit de clôture)
> Lot : suites du Lot 14b (v2.5.1), issues #100 à #106
> Voir aussi : [plan.md](plan.md) (C37 à C53), [decisions.md](decisions.md) (D24 à D36), [../14b-prets/recette.md](../14b-prets/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

La v2.5.1 n'apporte ni révision Alembic, ni version Dexie, ni type ou forme
`/sync` : le contrat garde ses 84 opérations, seules deux descriptions changent.
Ce qui change à l'usage :

- une carte empruntée qui ne sert aucun deck y entre en un geste, par le
  picker, le `+`, « + Une carte empruntée », « Prendre au stock », l'import et
  la mise à jour depuis VDB, et la feuille d'ajout de Chercher (D24, D30 à
  D35) ;
- les refus de championnat donnent le nombre de cartes prêtées, une phrase par
  ligne, les quantités en gras, et D12 et D20 sortent ensemble (D25) ;
- les boutons « Prêter » et « Emprunter » de la fiche d'une carte, le Carnet au
  téléphone, les compteurs des prêts (D26, D27, D32, D36) ;
- la popup de mise à jour montre les notes de toutes les versions manquées, et
  le Compte ouvre un « Journal des versions » (D29) ;
- côté technique : `CatalogProvider` (#104), les avertissements de pytest et
  Starlette 1.11.2 (#105).

Rien ne s'écrit en production : tout se joue sur le staging. La colonne
« auto » dit ce qu'un test automatique couvre déjà (e2e du lot dans
`frontend/tests/e2e-real/support/lot14bPrets.ts` : `borrowedByPickerThenStock`,
`borrowedIntoCompleteDeck`, `borrowedAddButton`, aux deux largeurs). La recette
regarde ce qu'ils ne voient pas : le rendu, le toucher, le téléphone, les
vraies files, et les chemins sans e2e (import VDB, Chercher, refus au rejeu,
journal des versions).

## Avant de commencer

Le staging sert la v2.5.0 (tag, redéployé le 2026-12-28). T20 se prépare
**pendant qu'il la sert encore** : une file écrite hors ligne par la v2.5.0,
rejouée après le déploiement de la branche. Sans révision, la v2.5.0 se
redéploie à tout moment (`-e gurchon_git_branch=v2.5.0`) si T20 est à refaire.

Déploiement de la branche, depuis `ops/`, dans WSL :
`ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=v2.5.1`.

### Données à préparer sur le staging

Un compte de recette dédié, `recette-v251` (staging seulement, mot de passe
saisi au clavier, hors du dépôt), rempli par l'API une fois la branche
déployée. Les cartes sont en anglais sauf mention ; les dates se lisent par
rapport au jour de la recette.

| Donnée | Sert à | Contenu |
| --- | --- | --- |
| Carnet | T1 à T12 | « Paul » et « Marie » (prêteurs), « Alice » (prêts sortants) |
| Emprunts sans deck | T1 à T10 | à Paul : 6 Blood Doll (EN, Third Edition), 2 Deflection (EN) ; à Marie : 2 Blood Doll (FR, une autre extension), 2 Govern the Unaligned (EN). Les tests consomment ces emprunts dans l'ordre : les quantités laissent de la marge |
| Non rangé | T5 | 1 Govern the Unaligned libre, pour que « Prendre au stock » montre des libres avant les empruntées |
| V1 Proxies | T2 à T5, T10, T19 | deck qui autorise les proxies : Blood Doll, 2 proxies EN Third Edition ; Deflection, 1 proxy FR ; Govern the Unaligned, 2 proxies |
| V2 Complet | T8 | deck légal, sans proxy, « Complet » (sans autorisation de proxy), à moins de 90 cartes de bibliothèque ou avec une carte de crypte à ajouter |
| V3 Vide | T1, T9 | deck vide, qui autorise les proxies |
| V4 Championnat | T11 | deck légal qui joue 2 proxies (Bum's Rush) et 3 Dodge réels, dont 2 prêtés à Alice depuis le deck, prêt daté d'hier |
| V5 Sans proxy | T12 | deck légal sans proxy, 3 Dodge réels, aucun prêt |
| Tournois | T11, T12 | « GP du jour » (Grand Prix, aujourd'hui), « Standard du jour » (standard, aujourd'hui), « GP deux jours » (Grand Prix, hier et aujourd'hui, une partie d'hier déjà saisie avec V5) |

## Tests

### Une carte empruntée dans un deck (D24, D30 à D35)

- [x] **T1. Le picker propose une carte empruntée** (auto : e2e
  `borrowedByPickerThenStock`).
  *Gestes* : V3 Vide, picker, chercher Blood Doll ; choisir l'impression FR,
  puis « Prendre cette impression ».
  *Attendu* : « Dont empruntées » paraît après « Dont déjà possédées », avec
  « Empruntée à Paul : 2 en EN · Third Edition, sans deck. » et l'icône
  « emprunter ». La disponibilité dit « … · 2 empruntées · … ». « Prendre cette
  impression » sélectionne l'impression de l'emprunt. L'ajout fait entrer les
  cartes empruntées dans le deck : la ligne porte l'icône « empruntée » et son
  nombre, « Mes prêts » nomme V3 comme deck servi.
  *Couvert* : e2e `borrowedByPickerThenStock`, vert dans la CI de la PR #107
  (`e6deeb0`, 2026-12-28), à 390 et 1440 px.

- [x] **T2. Le `+` d'une ligne ne prend jamais d'office** (auto : vitest
  `lot14dBorrow`, D31).
  *Gestes* : V1, détail de Govern the Unaligned (2 proxies), `+` du compteur.
  *Attendu* : « Remplacer des proxies » se déplie ; rien n'est écrit tant
  qu'on n'a pas choisi. La carte empruntée de Marie y figure avec son nom.
  *Couvert* : vitest `lot14dBorrow` et `stockServeBorrowed` (D31), verts
  dans la CI de la PR #107 (`e6deeb0`, 2026-12-28).

- [x] **T3. « + Une carte empruntée » remplace un proxy** (auto : e2e
  `borrowedAddButton`, D33).
  *Gestes* : V1, détail de Blood Doll, « + Une carte empruntée » (à côté de
  « + Un proxy ») ; puis de même sur Deflection, dont le proxy est FR et
  l'emprunt EN.
  *Attendu* : sur Blood Doll, plusieurs emprunts possibles (Paul, Marie) : le
  choix se déplie. Sur Deflection, un seul : le remplacement est direct et le
  message nomme Paul. La quantité de la ligne ne change pas, un proxy de moins,
  y compris d'une impression à l'autre. Le bouton n'existe pas sur une carte
  sans proxy, où la rangée de puces « Cartes empruntées » suffit.
  *Couvert* : e2e `borrowedAddButton`, vert dans la CI de la PR #107
  (`e6deeb0`, 2026-12-28), à 390 et 1440 px.

- [x] **T4. « Remplacer par une carte empruntée » et son compteur** (auto :
  vitest, captures `compteur-02-*`, D32, D36).
  *Gestes* : V1, Blood Doll, « Remplacer des proxies », la section
  « Remplacer par une carte empruntée » ; régler 2 au compteur, confirmer.
  *Attendu* : le compteur a la forme de celui de « Cartes nouvellement
  acquises » (« − » cadré, le nombre sans cadre, « + » d'accent, 44 px au
  téléphone). Une seule entrée dans Synchronisation pour le geste. La ligne
  perd 2 proxies, sans « Impression » à refaire.
  *Couvert* : vitest `lot14dBorrow` (D32) et `stockServeBorrowed` (un proxy
  remplacé sans écrire la ligne), verts dans la CI de la PR #107 (`e6deeb0`,
  2026-12-28) ; captures `compteur-02-*` aux deux largeurs.

- [x] **T5. « Prendre au stock » et le résumé par prêteur** (auto : e2e
  `borrowedByPickerThenStock`, vitest `stockServeBorrowed`, D35).
  *Gestes* : V1, « Prendre au stock » ; regarder Govern the Unaligned, puis
  « Tout prendre dans Non rangé » ; ensuite prendre aussi les empruntées de
  Paul et de Marie sur Blood Doll et Deflection.
  *Attendu* : le groupe « Cartes empruntées » vient après les rangements, rien
  n'y est choisi d'avance ; « Tout prendre dans Non rangé » n'en prend aucune.
  Le résumé dit « N cartes empruntées (2 à Paul, 1 à Marie) entrent dans le
  deck à la place de proxies : elles restent dans « Mes prêts » jusqu'à leur
  retour. », le plus grand nombre d'abord.
  *Couvert* : e2e `borrowedByPickerThenStock` (un prêteur) et vitest
  `stockServeBorrowed` (plusieurs prêteurs, ordre), verts dans la CI de la
  PR #107 (`e6deeb0`, 2026-12-28), à 390 et 1440 px.

- [x] **T6. Import d'une liste VDB** (pas d'e2e du lot ; vitest de
  `importSheetModel`).
  *Gestes* : Decks, « Importer », coller une liste TEXT qui contient 2 Blood
  Doll et 1 Deflection ; à l'aperçu, prendre les cartes empruntées.
  *Attendu* : le groupe « Cartes empruntées » paraît dans l'aperçu ; l'effet
  d'import nomme les prêteurs. Le deck créé joue ces cartes comme empruntées,
  sans proxy pour elles. Si les emprunts servent déjà un deck (après T1 à T5),
  rendre d'abord l'un d'eux à « sans deck » par « Mes prêts », ou en saisir un
  nouveau.
  *Couvert* : vitest `lot14dBorrow` (l'import propose la carte empruntée),
  `vtesLot14dBorrow` (N40, N41, R24) et `stockServeBorrowed`, verts dans la
  CI de la PR #107 (`e6deeb0`, 2026-12-28). Pas joué contre une vraie liste
  VDB.

- [x] **T7. Mise à jour depuis VDB** (vitest de `deckRefreshModel` ; à jouer
  si le staging joint vdb.im).
  *Gestes* : un deck lié à VDB dont la nouvelle version ajoute une carte
  empruntée sans deck.
  *Attendu* : même groupe et même résumé qu'en T6. Une carte que la mise à jour
  fait sortir du deck n'est pas proposée (limite de l'étape A).
  *Couvert* : vitest `deckRefreshModel` et `vtesLot14dBorrow`
  (`refreshDeck`, carte sortie non reprise), verts dans la CI de la PR #107
  (`e6deeb0`, 2026-12-28). Pas joué contre vdb.im.

- [x] **T8. Un deck « Complet »** (auto : e2e `borrowedIntoCompleteDeck`,
  D30).
  *Gestes* : V2 Complet, picker ou détail, ajouter une carte empruntée sans
  deck ; synchroniser.
  *Attendu* : la carte entre, Synchronisation ne compte aucun refus ; après
  synchronisation, V2 reste « Complet » et n'autorise toujours pas les proxies.
  Si V2 est à 90 cartes de bibliothèque, prendre une carte de crypte : une
  91e carte de bibliothèque le rendrait illégal, donc « En préparation ».
  *Couvert* : e2e `borrowedIntoCompleteDeck`, vert dans la CI de la PR #107
  (`e6deeb0`, 2026-12-28), à 390 et 1440 px.

- [x] **T9. La feuille d'ajout de Chercher** (vitest, D34).
  *Gestes* : Chercher, une carte empruntée sans deck, « Ajouter », choix
  « Deck », V3.
  *Attendu* : les cartes empruntées sont proposées avec le nom du prêteur,
  comme au picker ; pour les choix « Collection » ou « Rangement », elles ne le
  sont pas.

- [x] **T10. Un emprunt refusé au rejeu** (vitest de rejeu, C44 ; pas d'e2e).
  *Gestes* : deux appareils. Sur le téléphone, mode avion ; dans V1, faire
  entrer la carte empruntée de Marie à la place d'un proxy. Sur le bureau, en
  ligne, rendre cet emprunt en entier. Rétablir le réseau du téléphone.
  *Attendu* : Synchronisation montre le refus de l'emprunt, avec son motif ; la
  ligne de V1 garde son proxy et l'emprunt clos reste au journal des prêts.
  Rien d'autre n'est perdu.
  *Joué le 2026-12-28, en échec* : le `loan.update` du téléphone (saisi à
  23:42:56 UTC) est appliqué à 23:43:39, après le retour complet du bureau
  (23:43:26) ; aucun refus, le retour est effacé et l'emprunt de Marie se
  rouvre. C'est la limite héritée de C44 (dernière écriture gagnante), que
  ce test contredisait. Décision du 2026-12-29 : la lever en v2.5.1 (D37),
  puis rejouer T10.
  *Rejoué le 2026-12-29, après D37*, branche déployée sur `91968e3`, compte
  neuf `recette-v251b` : le `loan.update` du téléphone (saisi à 11:43:03
  UTC) est refusé à 11:43:36 (`conflict`), après le retour complet du bureau
  (11:43:27), avec « … Ligne qui a changé : Govern the Unaligned (EN · SV5),
  sans deck. Rien n'est écrit : … ». L'emprunt de Marie reste clos, ses
  retours intacts ; la ligne de V1 garde ses 2 proxies ; rien d'autre ne
  bouge.

### Refus de championnat (D25)

- [x] **T11. D12 et D20 ensemble, au formulaire et au tournoi** (auto :
  pytest N37 à N43 et R22 à R28, vitest `refusalMessage`, tables
  « messages » ; C49, C51).
  *Gestes* : saisir une partie de « GP du jour » avec V4. Puis saisir une
  partie de « Standard du jour » avec V4 (acceptée), et passer ce tournoi en
  Grand Prix.
  *Attendu* : la saisie est refusée avant la file ; deux phrases, chacune sur
  sa ligne, D12 d'abord : « V4 Championnat a **2 cartes prêtées** pendant le
  tournoi : … tant qu'elles sont prêtées (…) » puis « V4 Championnat joue
  **2 cartes proxy** pendant le tournoi : … ». Au passage en Grand Prix, le
  refus donne les deux phrases d'un coup, et plus seulement D12. Avec un seul
  exemplaire prêté ou un seul proxy, le singulier : « 1 carte prêtée »,
  « 1 carte proxy ».
  *Couvert* : pytest N37 à N43 et R22 à R28, vitest `refusalMessage` et
  `loansD2` (D12 et D20 ensemble), verts dans la CI de la PR #107
  (`e6deeb0`, 2026-12-28).

- [x] **T12. D12 à rebours et Synchronisation** (C52).
  *Gestes* : prêter à Alice, depuis V5, 2 Dodge datés d'hier, ce qui couvre la
  partie déjà saisie de « GP deux jours » ; puis le même geste saisi hors ligne
  sur le téléphone, rejoué au retour du réseau.
  *Attendu* : en ligne, le prêt est refusé, avec le nombre de cartes en gras.
  Hors ligne, s'il passe la jumelle, le refus du serveur s'affiche dans
  Synchronisation sous la même forme ; le premier motif suit « Conflit : » sur
  la même ligne.
  *Joué le 2026-12-29*, compte `recette-v251b` : le prêt est refusé en ligne
  et hors ligne, chaque fois sur l'appareil, avant la file (jumelle de
  C52) ; le journal du staging ne porte aucune opération ni aucun prêt nouveau.
  Le refus du serveur au rejeu, et son affichage dans Synchronisation, ne se
  sont donc pas présentés : couverts par pytest R28 et vitest
  `refusalMessage`.

### Écrans (D26, D27, D36)

- [x] **T13. La fiche d'une carte** (auto : vitest `loansD2`, captures
  `01-fiche-*`, D26).
  *Gestes* : Collection, une carte qui a des libres, puis une carte sans libre.
  *Attendu* : « Prêter » d'abord, en bouton primaire, icône main vers le haut,
  puis « Emprunter », en secondaire, icône main vers le bas, 44 px. Sans libre,
  seul « Emprunter ». Sur l'accueil, « Suivre mes prêts » garde son icône
  double flèche.
  *Couvert* : vitest `loansD2` (D26), verts dans la CI de la PR #107
  (`e6deeb0`, 2026-12-28) ; captures `01-fiche-*` aux deux largeurs.

- [x] **T14. Le Carnet au téléphone** (auto : e2e `carnet-mise-en-page`,
  captures `02-` à `07-carnet-*`, D27).
  *Gestes* : Carnet à 390 px puis, si possible, à 320 px : un adversaire avec
  et sans prêt, « Renommer », un refus de suppression (« Paul » a un prêt), les
  lieux.
  *Attendu* : les boutons restent sur la ligne du nom, à droite, le compteur
  d'usage dessous ; rien ne déborde. La Collection et ses rangements ne
  changent pas.
  *Couvert* : e2e `carnet-mise-en-page`, vert dans la CI de la PR #107
  (`e6deeb0`, 2026-12-28), à 390 et 320 px.

- [x] **T15. Les compteurs des prêts** (captures `compteur-01-*`, D36).
  *Gestes* : « Rendre les cartes » sur un prêt de plusieurs lignes ; la saisie
  d'un prêt (lignes) ; « Rendre » depuis une ligne de deck.
  *Attendu* : chaque compteur a la forme de T4, sans champ grisé ni intitulé
  au-dessus ; le nom de la carte suffit. Le nombre reste saisissable au
  clavier, au bureau.
  *Joué le 2026-12-29* : conforme.

### Notes de version (D29)

- [x] **T16. Le journal des versions sur le staging** (auto : e2e
  `release-journal`, vitest `releaseNotesViews`).
  *Gestes* : Compte, lien « Journal des versions », retour ; puis mode avion,
  rouvrir l'application et la page.
  *Attendu* : `#/compte/versions` s'ouvre aux deux largeurs. Le staging n'a pas
  de `release-notes.json` : « Aucune note de version disponible. » En mode avion,
  sans copie gardée, « Le journal des versions se lit avec le réseau. » Le
  retour ramène au Compte.
  *Couvert* : e2e `release-journal` (390 px) et vitest `releaseNotesViews`
  (fichier absent, hors ligne sans copie, retour), verts dans la CI de la
  PR #107 (`e6deeb0`, 2026-12-28) ; captures `journal-*` aux deux largeurs.

- [x] **T17. La popup à plusieurs versions, en local** (vitest, captures
  `popup-*`).
  *Gestes* : `scripts/run.ps1 dev -UpdateNote`, se connecter.
  *Attendu* : la popup montre trois blocs (v9.9.9, v9.9.8, v9.9.0), du plus
  récent au plus ancien, chacun sous son étiquette et sa date ; la hauteur est
  bornée et défile, au téléphone comme au bureau.
  *Joué le 2026-12-28* : conforme.

- [x] **T18. La popup sur le staging** (e2e `lot12-compte`).
  *Gestes* : un appareil resté sur la coquille v2.5.0 au déploiement de la
  branche.
  *Attendu* : la popup s'ouvre sans notes (pas de fichier sur le staging), et
  « Mettre à jour » installe la branche. L'écran Compte dit « Application 2.5.0
  · Serveur 2.5.0 » : les numéros ne passent à 2.5.1 qu'au commit de release,
  et c'est le contenu (page « Journal des versions ») qui dit que la branche
  est servie.
  *Joué le 2026-12-28*, avec T20 : popup sans notes, « Mettre à jour »
  installe la branche, Compte en 2.5.0 aux deux couches.

### Hors ligne et rejeu (critère offline-first, CLAUDE.md §3)

- [x] **T19. Les gestes de D24 hors ligne** (auto : vitest
  `vtesLot14dBorrow`, 18 cas, et e2e hors ligne de `lot14b-prets`).
  *Gestes* : téléphone en mode avion ; dans V1, une carte empruntée par le
  picker, une par « Prendre au stock » ; fermer et rouvrir l'application ;
  rétablir le réseau.
  *Attendu* : chaque geste se voit tout de suite (icône « empruntée », proxies
  baissés). Au retour du réseau, la file se vide sans refus ; le journal
  `sync_operation`, lu en lecture seule, range pour chaque geste les écritures
  de ligne avant un seul `loan.update` par emprunt (C39, C40).
  *Couvert* : vitest `vtesLot14dBorrow` (C39, C40 : lignes avant un seul
  `loan.update` ; rejeu C44) et e2e hors ligne de `lot14b-prets`, verts dans
  la CI de la PR #107 (`e6deeb0`, 2026-12-28). Le journal `sync_operation`
  du staging n'a pas été relu.

- [x] **T20. Une file écrite par la v2.5.0 se rejoue sans perte** (pas d'e2e
  d'appareil réel).
  *Préparation, staging encore en v2.5.0* : sur le téléphone, mode avion :
  un prêt depuis un rangement, un emprunt « Pour un deck », une partie, un
  retour partiel. Ne pas rétablir le réseau.
  *Déploiement* : la branche, comme plus haut.
  *Gestes* : rétablir le réseau, attendre la fin, accepter « Mettre à jour ».
  *Attendu* : la ligne `sync.batch` du journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  ne porte aucun refus ; les saisies sont là ; la base IndexedDB reste à 110
  dans le panneau Application.
  *Joué le 2026-12-28* : file préparée hors ligne sur la v2.5.0, rejouée après
  le déploiement de la branche (`13bea79`) : `sync.batch` de 22:04:31 UTC,
  8 opérations, 8 appliquées, 0 rejouée, 0 refusée. Les saisies sont là,
  « Mettre à jour » acceptée, la base IndexedDB reste à 110.

- [x] **T21. Au bureau** (auto : projet `desktop-real-backend`).
  *Gestes* : T1, T3, T5 et T11 à 1440 px.
  *Attendu* : mêmes résultats ; le détail d'une carte et « Prendre au stock »
  ne débordent pas avec des noms de prêteur et d'extension longs.
  *Joué le 2026-12-29*, compte `recette-v251b`. Premier passage : dans « Mes
  prêts », un prêteur au nom long sans espace débordait de la colonne « Qui
  » (`white-space: nowrap` sur `.ledger__who`) ; au téléphone, la grille de
  la ligne dépassait l'écran et sa quantité et ses boutons en sortaient.
  Corrigé au commit `e4251bb` (`min-width: 0`, `overflow-wrap: anywhere`),
  redéployé sur le staging, revu aux deux largeurs : conforme, comme T1, T3,
  T5, T11, le détail d'une carte et « Prendre au stock ». Suite : un
  contrôle de débordement e2e et Stylelint en CI (D38).

### Suites

- [x] **T22. Suites complètes**, par la CI de la PR #107 sur `e6deeb0`, le
  2026-12-28, verte : pytest 3867 verts et 2 `xfail`, sans section
  « warnings summary » (#105, `TestClient` avec `httpx2` et Starlette 1.11.2) ;
  vitest 3266 sur 202 fichiers, sans rejet non géré (#104) ; Playwright 200 ;
  CRAP sans hausse (back 657 fonctions, pire 21 ; front 5547, pire 29). Le
  recensement des `data-testid`, hors CI, passe contre
  `docs/qa-baselines/testids-v2.5.1.txt` (contre celle du Lot 14b, trois
  identifiants changent seulement de famille, voir `decisions.md`). La suite
  locale, plus lente, a été arrêtée après le back, vert lui aussi.
  *Le 2026-12-29* : CI verte sur `91968e3`, après D37 (pytest 3929 et 2
  `xfail`, vitest 3305 sur 203 fichiers, Playwright 200, CRAP sans hausse,
  back 664 fonctions, pire 21 ; front 5590, pire 29). *Rejoué le 2026-12-29*
  sur la tête, `4d135b5`, après T21, D38 et D39 : CI verte sur ses quatre
  jobs. pytest 3929 et 2 `xfail`, sans section « warnings summary » ; vitest
  3307 sur 203 fichiers, sans rejet non géré ; Playwright 200 dans `test:e2e`,
  plus les 4 tests de débordement du job « Style et débordement » (204 en
  tout) ; Stylelint et Prettier verts ; `npm audit` à 0 ; CRAP sans hausse,
  back 664 fonctions, pire 21 ; front 5591, pire 29. La comparaison d'images
  contre `main` signale 27 images sur 56, sans bloquer : les écrans dont la
  v2.5.1 change le style (prêts, composition d'un deck, Carnet, Compte).

## Mise en service

1. [x] CI verte sur la PR, recette jouée, `chore(release): v2.5.1` (versions
   de `pyproject.toml`, `uv.lock`, `openapi.json`, `package.json`,
   `package-lock.json`), PR sortie du brouillon, fusion.
2. [x] Aucun essai de migration : la v2.5.1 n'en a pas. Vérifier que
   `alembic heads` rend toujours `d4b7e2a9c615`.
3. [x] Release `v2.5.1` sur `main`, notes pour l'utilisateur, puis
   `ansible-playbook gurchon_hall.yml`. Le rôle sauvegarde la base avant de
   déployer. La lecture des notes ne demande plus le jeton ; vérifier quand
   même sa date d'expiration, qui sert encore au clonage.
4. [x] Relevés en lecture seule :
   - `/health` rend `2.5.1` ; `alembic current` rend `d4b7e2a9c615` ;
   - `https://gurchon.spigushe.com/release-notes.json` porte en tête les champs
     de la v2.5.1 et une liste `releases` qui va jusqu'à la v1.0.0 ;
   - le journal du déploiement ne dit pas que les notes n'ont pas été lues ;
   - un appareil resté en v2.5.0 voit les seules notes de la v2.5.1 (sa
     coquille lit l'objet de tête) ; la liste de plusieurs versions ne se
     verra qu'à la mise à jour suivante, depuis une v2.5.1 ;
   - après la mise à jour, le « Journal des versions » en ligne montre
     « Version de cet appareil » sur la v2.5.1, puis s'ouvre en mode avion sur
     la copie gardée ;
   - la première saisie réelle passe sans refus (`sync.batch`).
5. [x] Clôture : `docs/CHANGELOG.md`, état actuel de `CLAUDE.md` (comptes de
   tests, routes), `docs/README.md`, `docs/roadmap-v2.md`, `decisions.md`,
   retour arrière de `docs/reference/deploiement.md`, fermeture des issues
   #100 à #106.
6. [ ] Facultatif : `scripts/sync_report.py` les jours suivants (pas de hausse
   des refus).

*Le 2026-12-29* : CI verte sur `4d135b5` (T22), PR #107 fusionnée, release
`v2.5.1` publiée à 15:02 UTC sur `98bc2d2`, déployée en production sur ce
commit
(`failed=0`, copie `vtes-avant-deploiement-20261229T150337Z.db`). `alembic
heads` et la base rendent `d4b7e2a9c615` ; `/health` rend `2.5.1` ;
`release-notes.json` porte la v2.5.1 en tête et 14 versions dans `releases`,
jusqu'à la v1.0.0 ; le journal du déploiement n'a pas signalé de notes
manquantes. Sur les appareils de l'utilisateur : notes de la v2.5.1 dans la
popup, « Version de cet appareil » dans le Journal des versions, qui s'ouvre en
mode avion ; premières saisies réelles à 15:44 et 15:45 UTC, appliquées sans
refus. Le jeton GitHub, qui sert au clonage, expire le 2027-01-15. Les issues
#100 à #106 sont fermées par la PR. Le tag `v2.5.1` a ensuite été déplacé sur le commit
de clôture, qui ne touche que la documentation : la production sert le code de
`98bc2d2`, identique.

### Retour arrière depuis la v2.5.1

Aucune révision ni version Dexie : `-e gurchon_release_tag=v2.5.0` suffit.
Une file écrite en v2.5.1 se rejoue sur la v2.5.0 sans perte, à une exception
près : un `loan.update` qui porte `base_lines` (D37) reçoit un 422, que la
bissection isole. Le geste de D24 laisse alors la ligne en proxy et l'emprunt
sans deck (chemin de C44), une modification par le formulaire n'est pas
écrite ; le refus se voit dans Synchronisation et le geste se refait. Les refus de championnat
reprennent leur texte de la v2.5.0. La copie du journal des versions reste dans
le `localStorage` sans être lue. Starlette redescend en 1.6.0 avec le
`uv.lock` de la v2.5.0.
