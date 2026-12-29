# Lot 14b : recette sur le staging et mise en service

> Statut : proposée le 2026-12-23, jouée le 2026-12-28 sur `gurchon-staging.spigushe.com` (branche `lot-14b-prets`, `622243e`, compte `recette-lot14b`, et `recette-lot18` pour T23) : T1 à T24, T12b et T21b conformes ; suites reportées aux issues #100 à #103. Mise en production le 2026-12-28 (v2.5.0, PR #99, tag sur `ed713c1`)
> Lot : 14b, prêts de cartes (v2.5)
> Voir aussi : [plan.md](plan.md) (table de cas, écritures du client), [decisions.md](decisions.md) (D1 à D23, C1 à C36), [../18-impression-proxy/recette.md](../18-impression-proxy/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

Une révision, R22 (`d4b7e2a9c615`), qui crée trois tables (`loan`, `loan_line`,
`loan_return`, 36 en tout) et recrée le journal `sync_operation` avec une
colonne `loan_id` ; aucune conversion de données. Quatre types `/sync`
nouveaux (`loan.create`, `loan.update`, `loan.return`, `loan.delete`) et six
routes sous `/prets` : 84 opérations sur 52 chemins. La base IndexedDB passe
de la version 10 à la version 11 (110 dans le panneau Application), avec un
magasin `loans`. L'export du compte passe en forme 5. Ce qui change à l'usage :

- « Mes prêts », rangement fictif de la Collection, qui montre les prêts en
  cours dans les deux sens, et son « Journal des prêts » pour les prêts clos ;
- prêter depuis un rangement ou depuis un deck, rendre en partie ou en totalité,
  modifier, supprimer ;
- emprunter, avec ou sans deck : une carte empruntée peut tenir la place d'un
  proxy dans un deck, et le proxy revient quand on la rend ;
- la saisie d'une partie ou d'un tournoi refuse, en championnat national, en
  Grand Prix et en championnat continental, un deck qui a une carte prêtée (D12)
  ou qui joue un proxy (D20, VEKN 4.5), sauf pour un tournoi déjà terminé (D22) ;
- « Emprunter » et « Prêter » depuis la fiche d'une carte, le bouton de
  l'accueil, les retards signalés sur l'accueil ;
- l'ajout direct d'une personne ou d'un lieu dans le Carnet.

Rien ne s'écrit en production : tout se joue sur le staging. La colonne
« Auto » de chaque test dit ce qu'un test automatique couvre déjà (e2e du lot :
`frontend/tests/e2e-real/lot14b-prets.spec.ts` et son jumeau au bureau, quinze
scénarios par largeur). L'attention va à ce qu'ils ne voient pas : le rendu
réel, le toucher, les vrais appareils, une vraie file d'attente, et les cas
que l'e2e ne joue pas (championnat national et continental, D15, D16, retards,
export, Carnet).

## Essai sur une copie de la production

Fait le 2026-12-28 (mise en service, étape 2), sur la sauvegarde de la nuit
même, `vtes-20261228T033001Z.db`, rapatriée par `ops/fetch_backups.sh` et
recopiée par `compare_db.py backup` dans un dossier temporaire ; la sauvegarde
d'origine et `backend/vtes.db` n'ont pas été ouvertes en écriture. Résultat,
conforme à l'attendu ci-dessous :

- `upgrade head` passe `c18e5a7d3f20 -> d4b7e2a9c615` ;
- `diff` avant et après : les 33 tables d'avant identiques ligne à ligne, dont
  `card_copy` (1051), `deck_card` (455) et `game` (2) ; le journal
  `sync_operation` garde ses 983 lignes, seule la colonne `loan_id` est
  signalée, nulle sur les 983 ; `loan`, `loan_line` et `loan_return` créées
  vides ; `integrity_check` ok, aucun écart de clé étrangère ;
- `downgrade c18e5a7d3f20` : identique à l'origine, table par table ; puis
  `upgrade head` : identique au premier passage.

Ce qu'on devait y lire :

- `alembic upgrade head` passe R22 ;
- `compare_db.py diff` avant et après : les 33 tables d'avant identiques,
  journal compris (même nombre de lignes, `loan_id` nul partout ; si l'outil
  signale la colonne nouvelle comme un écart de forme, c'est attendu), trois
  tables nouvelles vides, `integrity_check` ok, aucun écart de clé étrangère ;
- `alembic downgrade c18e5a7d3f20` puis `upgrade head` sur la même copie :
  identique à l'origine. La descente est permise tant qu'aucun prêt n'existe ni
  n'est au journal, ce qui est le cas d'une base qui n'a jamais servi la v2.5.

## Avant de commencer

L'ordre compte pour une seule chose : T23 (rejeu d'une file de la v2.4) se
prépare **pendant que le staging sert encore la v2.4.0**. Une fois la branche
déployée, R22 est passée et la v2.4 n'y redémarre plus. Contrairement à R21,
R22 redescend tant qu'aucun prêt n'existe ni n'est au journal, sur toute la
base du staging et pas seulement pour un compte : dès que les données de
recette ci-dessous sont créées, la descente est refusée (voir la variante de
T23).

### Données à préparer sur le staging

Un compte de recette dédié, `recette-lot14b` (staging seulement, mot de passe
hors du dépôt), à remplir par l'API comme pour le Lot 18, une fois la branche
déployée. Rien n'est encore créé. Toutes les lignes sont en anglais sauf
mention ; les dates se lisent par rapport au jour de la recette.

| Donnée | Sert à | Contenu |
| --- | --- | --- |
| Carnet | T1, T6, T19 | « Alice » (prêts sortants), « Marc » (emprunts) ; aucune « Claire » (créée à la volée en T1) |
| Classeur bleu | T1, T2, T16 | rangement, 3 Deflection libres |
| Non rangé | T6, T16 | 2 Dodge libres, d'une autre impression que ceux du deck P1 |
| P1 Prêteur | T3 à T5, T13, T14 | deck légal sans proxy, qui joue 2 Dodge réels et 3 Govern the Unaligned réels |
| P2 Presque complet | T10, T12b, T14, T15 | deck légal qui autorise les proxies, un seul proxy (Bum's Rush), le reste réel |
| P3 Proxies | T7 à T9, T11, T14, T15, T22 | deck qui autorise les proxies : Blood Doll, 2 proxies EN ; Deflection, 2 proxies FR |
| P4 Archivé | T7 | deck archivé, Blood Doll, 1 proxy |
| P5 Retirer | T12 | deck qui autorise les proxies : Awe, 3 proxies |
| Tournois | T13 à T15 | « GP du jour » (Grand Prix, aujourd'hui), « GP deux jours » (Grand Prix, hier et aujourd'hui), « National » et « Continental » (aujourd'hui), « Standard » (tournoi standard, aujourd'hui), « GP terminé » (Grand Prix, il y a une semaine) |

## Tests

### Prêter

- [X] **T1. Prêter depuis un rangement, à une personne nouvelle** (auto : e2e
  « prêt depuis un rangement, retour partiel puis complet… », aux deux
  largeurs ; vitest de la saisie).
  *Gestes* : Collection, feuille « Rangements », « Mes prêts » (juste sous
  « Non rangé ») ; « Prêter » ; personne « Claire » tapée au clavier, source
  « Classeur bleu », 2 Deflection, prêt daté d'il y a trois jours, date de
  retour prévue dans une semaine, une note.
  *Attendu* : le carnet propose les noms connus ; « Claire » est créée à
  l'enregistrement (D3). Le prêt paraît sous « Prêtés » avec ses colonnes
  (Carte, Reste « 2 / 2 », Qui, Du, Échéance, Notes) et l'icône
  `ArrowsLeftRight` de « Mes prêts ». Dans « Classeur bleu », Deflection n'a
  plus qu'1 libre ; le détail de la ligne de collection montre une zone « Mes
  prêts » de 2 (D2, D8). La puce « Mes prêts × » ramène à la Collection.

- [X] **T2. Retour partiel, puis complet, puis le journal** (auto : même e2e).
  *Gestes* : sur le prêt de T1, « Rendre » 1 exemplaire à la date proposée ;
  puis « Rendre » le dernier en changeant la date : d'abord il y a quatre jours,
  puis hier. Ouvrir « Journal des prêts ».
  *Attendu* : la date proposée est celle du jour (D6). Après le premier retour,
  le prêt reste dans « Mes prêts », « 1 / 2 », et le classeur retrouve 1 libre.
  La date d'il y a quatre jours, antérieure au prêt, est refusée avant l'envoi. Après le second, le prêt quitte « Mes prêts »
  et entre au journal, une ligne par carte (carte, quantité, qui et le sens,
  du, au, notes tronquées), le plus récemment clos d'abord. Le compteur et le
  bouton de l'accueil ne le comptent plus. Le journal ne rouvre pas un prêt.

- [X] **T3. Prêter depuis un deck** (auto : e2e « prêt depuis un deck : icône et
  mention sur le deck… »).
  *Gestes* : « Prêter » à « Alice », source « P1 Prêteur », 2 Dodge ; puis
  essayer d'en prêter un troisième depuis le même deck.
  *Attendu* : la source ne propose que ce que le deck peut encore prêter (ses
  réels possédés non prêtés), le troisième est refusé. La ligne Dodge du deck
  garde ses 2 exemplaires, comptés comme possédés, avec l'icône `HandArrowUp`
  et le nombre 2 ; le deck porte « avec au moins une carte prêtée » à la suite
  de son statut, dans la liste, la page du deck, l'aperçu du bureau et
  l'accueil (D2, D12). Le statut du deck ne change pas.

- [X] **T4. Baisser la ligne sous ses prêtés** (auto : même e2e ; D14).
  *Gestes* : dans P1 Prêteur, passer Dodge de 2 à 1, puis à 0.
  *Attendu* : aucun refus. Dans « Mes prêts », le prêt d'Alice garde ses
  2 Dodge, l'un puis les deux sur une ligne tirée de « Non rangé » ; l'icône
  du deck suit (1, puis rien), et la mention disparaît quand le deck n'a plus
  de carte prêtée. Rendre ce prêt (pour la suite) libère les Dodge dans « Non
  rangé ».

- [X] **T5. Un prêt en retard** (auto : vitest `loansModel.test.ts` et
  `loans.test.tsx` ; pas d'e2e ; D9).
  *Gestes* : prêter 1 Govern the Unaligned depuis P1 Prêteur à « Alice »,
  daté d'il y a dix jours, retour prévu hier. Ouvrir l'accueil, puis le prêt.
  *Attendu* : l'accueil signale le retard par un bloc unique vers « Mes prêts »
  (trois prêts cités au plus, puis « et N autres »), avec pictogramme et
  phrase, jamais la couleur seule. Dans « Mes prêts », la colonne Échéance
  montre la date seule, en orange, suivie du badge « En retard ». Le prêt se
  range en tête au tri par défaut. Le garder pour T13.

### Emprunter

- [x] **T6. Un emprunt sans deck n'est proposé nulle part** (auto : e2e « un
  emprunt sans deck n'est pas prêtable ni pris au stock (D7, D13)… »).
  *Gestes* : « Emprunter » à « Marc », 2 Raven Spy (carte absente de la
  collection), sans deck. Puis chercher Raven Spy dans le picker d'un deck,
  le `+` d'un tableau, « Prendre au stock », la source d'un prêt, et un import
  VDB d'une liste qui la contient.
  *Attendu* : l'emprunt paraît sous « Empruntés ». La Collection a une ligne
  Raven Spy à zéro possédé, sous « Toutes » et pas sous « Proxy », avec la zone
  « Mes prêts » de 2. Aucun des cinq chemins ne la propose (D13) : l'import VDB
  ne la prend pas sur l'emprunt.
  *Résultat (2026-12-28)* : conforme. À l'usage, le chemin pour jouer une carte
  empruntée dans un deck (l'ajouter en proxy, puis lui affecter l'emprunt) ne
  se devine pas depuis le picker : la simplification est reportée à l'issue
  [#100](https://github.com/Spigushe/gurchon-hall/issues/100) (D24 proposée).

- [X] **T7. Emprunter pour un deck, même impression** (auto : e2e « …puis sert
  un deck » ; D19, C19, C20).
  *Gestes* : « Emprunter » à « Marc », 1 Blood Doll EN, « Pour un deck ».
  *Attendu* : le menu propose P3 Proxies (servi tel quel) et les decks qui
  n'ont pas la carte mais autorisent les proxies ; ni P4 Archivé, ni un deck
  sans proxy ni autorisation. Après l'envoi, la ligne Blood Doll de P3 passe de
  2 proxies à 1, garde 2 exemplaires, porte l'icône « empruntée » et le nombre
  1 ; le deck porte « avec au moins une carte empruntée ». « Mes prêts » dit le
  deck servi. La Collection ne compte pas la carte dans la zone du deck, mais
  dans « Mes prêts ». Depuis P3, essayer de prêter ce Blood Doll : refusé (une
  carte empruntée ne se prête pas).

- [X] **T8. Emprunter pour un deck dont les proxies sont d'une autre impression**
  (auto : e2e « un emprunt pour un deck dont les proxies sont d'une autre
  impression change leur impression d'abord (C19) »).
  *Gestes* : « Emprunter » à « Marc », 1 Deflection EN, « Pour un deck », P3
  Proxies (proxies en FR).
  *Attendu* : le menu range P3 parmi les decks dont l'impression diffère. Après
  l'envoi, l'écran Synchronisation montre un changement d'impression des
  proxies puis l'emprunt, dans cet ordre, sans refus ; P3 a une ligne
  Deflection EN (1 exemplaire, emprunté) et une ligne FR d'1 proxy.

- [X] **T9. Depuis le deckbuilder : « Remplacer par une carte empruntée »**
  (auto : vitest `loansD2.test.tsx` ; l'e2e « …puis sert un deck » met un
  emprunt en cours dans un deck).
  *Gestes* : « Emprunter » à « Marc » 2 Blood Doll EN, sans deck. Puis P3
  Proxies, détail de Blood Doll (1 proxy après T7), « Remplacer des proxies »,
  bloc « Remplacer par une carte empruntée » : y mettre 1 exemplaire de cet
  emprunt. Rouvrir le bloc et choisir d'emprunter une carte, sans enregistrer.
  *Attendu* : le bloc propose l'emprunt en cours sans deck ; après l'envoi, la
  ligne d'emprunt se coupe en deux dans « Mes prêts » (1 pour P3, 1 sans deck)
  et la ligne du deck n'a plus de proxy. « Emprunter une carte » ouvre la
  saisie préremplie, P3 choisi. Une ligne sans proxy n'a pas ce bloc.

- [X] **T10. Un deck rendu « Complet » par un emprunt, puis « Rendre » depuis la
  ligne** (auto : e2e « un emprunt rend le deck « Complet »… (D21) » ; D21, C24).
  *Gestes* : « Emprunter » à « Marc », 1 Bum's Rush pour P2 Presque complet.
  Ouvrir la feuille de modification du deck. Puis, dans la ligne Bum's Rush,
  « Rendre ».
  *Attendu* : après la synchronisation, P2 est « Complet » et n'autorise plus
  les proxies (D21, règle du Lot 17) ; la feuille de modification dit que le
  retour rendra l'autorisation, et la case reste décochable. Le panneau
  « Rendre » dit « Le deck retrouve 1 proxy à la place de cette carte. » et
  « Emprunté à Marc ». Après le retour, la ligne reprend son proxy, le deck
  repasse « En préparation », l'autorisation est rendue d'office, et l'emprunt
  quitte « Mes prêts » pour le journal. À noter : hors ligne, l'appareil garde
  « En préparation » et l'autorisation jusqu'à la synchronisation (limite
  connue, voir decisions.md).

- [X] **T11. Clore ou supprimer un emprunt qui sert un deck** (auto : e2e « …« le
  deck retrouve N proxies » » ; C21).
  *Gestes* : depuis « Mes prêts », « Rendre » tout l'emprunt de T7 ; refaire un
  emprunt pour P3, puis le supprimer.
  *Attendu* : la confirmation du retour comme celle de la suppression dit « le
  deck « P3 Proxies » retrouve 1 proxy » (accordé au pluriel au-delà) ; la
  ligne du deck reprend ses proxies, sans refus (un retour n'est jamais refusé,
  même pour un deck archivé, cas couvert par pytest).

- [X] **T12. Baisser puis retirer une ligne qui tient des cartes empruntées**
  (auto : e2e de D23 et de C23 ; D23, Q5 à Q7, poubelle de ligne).
  *Gestes* : emprunter 2 Awe pour P5 Retirer, qui prennent la place de 2 de
  ses 3 proxies. Sur la ligne Awe, toucher « − » une fois, puis la poubelle au
  bout de la rangée. Fermer l'avis. Remettre une ligne Awe d'un seul exemplaire
  et y emprunter 1 Awe ; toucher « − » deux fois. Enfin, remettre 1 Awe
  emprunté, archiver P5, puis ouvrir la confirmation de suppression sans
  confirmer.
  *Attendu* :
  - au premier « − », le bouton s'appelle « Remplacer par un proxy une carte
    empruntée de Awe (…) » ; la ligne garde son total, avec un proxy de plus,
    et l'avertissement à l'aplomb de la ligne dit « 1 carte empruntée quitte le
    deck, remplacée par un proxy : elle reste dans « Mes prêts » jusqu'à son
    retour. », sans refus ; la part qui tient l'emprunt s'intitule
    « exemplaire réel » ;
  - la poubelle (« Retirer toute la ligne Awe (…) du deck ») retire tout d'un
    coup, sans proxy à la place : l'avis en tête de la composition (« La carte
    empruntée Awe quitte le deck… ») se ferme par son bouton et disparaît à la
    navigation ; un ajout par « Ajouter des cartes » ne l'efface pas (limite
    connue) ;
  - sur la ligne d'un seul exemplaire, le premier « − » met un proxy à la place
    de la carte empruntée (Q6), sans avis en tête ; le second retire la ligne,
    sans avis ;
  - chaque fois, l'emprunt court toujours, sans deck, dans « Mes prêts » ;
  - la confirmation de suppression dit que le deck a des cartes empruntées
    (D21) ;
  - au téléphone, la poubelle tient au bout de la rangée sans couper le nom ;
    à regarder aussi sur une rangée de crypte chargée de disciplines (limite
    notée à l'étape D3).

- [X] **T12b. Un « − » sur un deck rendu « Complet » par un emprunt** (auto :
  e2e de D23, cas D21 ; D23, C34).
  *Gestes* : refaire l'emprunt de T10 qui rend P2 Presque complet « Complet »
  (l'autorisation de proxy lui est retirée), puis toucher « − » sur la ligne de
  la carte empruntée.
  *Attendu* : un proxy reprend la place de la carte ; l'avertissement de la
  ligne finit par « Le deck autorise de nouveau les proxies. » ; le deck
  redevient « En préparation », « proxies autorisés » ; l'emprunt court
  toujours, sans deck. Hors ligne, le statut ne change qu'après la
  synchronisation (limite connue), et la phrase sur l'autorisation manque si
  l'appareil n'a pas relu le deck depuis l'emprunt.

### Championnats (D12, D15, D16, D20, D22)

- [X] **T13. Un deck qui a une carte prêtée** (auto : e2e « partie de Grand Prix
  refusée tant qu'une carte du deck est prêtée (D12)… », Grand Prix seulement ;
  pytest et vitest sur `lent_deck_cases.json`).
  *Gestes* : avec le prêt de T5 en cours, saisir une partie de P1 Prêteur dans
  « GP du jour », puis « National », « Continental », « GP deux jours »,
  « Standard » (l'enregistrer). Passer ensuite « Standard » en Grand Prix.
  Rendre le Govern à la date du jour, et
  refaire « GP du jour » puis « GP deux jours » ; corriger enfin la date du
  retour à avant-hier, dans la modification du prêt, et refaire « GP deux
  jours ». Pour finir, une partie de « GP du jour » où un adversaire joue P1,
  avec un autre deck pour moi, pendant un nouveau prêt depuis P1.
  *Attendu* : refus aux trois niveaux de championnat, avec la phrase « … a une
  carte prêtée pendant le tournoi : il ne se joue pas en championnat national,
  en Grand Prix ni en championnat continental tant que le prêt court… » ;
  « Standard » accepte, et son passage en Grand Prix est refusé (409). Rendu le
  jour même, le Govern est revenu à temps pour « GP du jour », qui passe ; « GP
  deux jours » reste refusé, le prêt ayant couru hier (D15), et passe une fois
  le retour daté d'avant-hier. L'adversaire qui joue P1 n'est pas contrôlé
  (D16).

- [x] **T14. Un deck qui joue un proxy** (auto : e2e « partie de Grand Prix
  refusée pour un deck à proxies (D20)… », Grand Prix seulement ; pytest et
  vitest sur `proxy_deck_cases.json`).
  *Gestes* : saisir une partie de P3 Proxies dans « GP du jour », « National »,
  « Continental », puis « Standard ». Saisir P2 Presque complet (son proxy
  revenu en T10) dans « GP du jour » ; emprunter à « Marc » 1 Bum's Rush pour
  P2, prêt daté d'hier, et refaire « GP du jour » (l'enregistrer, pour T15).
  Enfin, avec un prêt en cours depuis P1 Prêteur, lui ajouter une ligne en
  proxy (en cochant l'autorisation si l'écran la demande) et saisir P1 dans
  « National ».
  *Attendu* : refus aux trois niveaux, avec la phrase « Ce deck joue N proxy(s)
  pendant le tournoi : les proxies ne sont pas admis en championnat national,
  en Grand Prix ni en championnat continental (VEKN 4.5)… » ; « Standard »
  accepte. P2 est refusé avec son proxy, puis accepté quand la carte empruntée
  le remplace depuis la veille (elle compte comme réelle, D20). Quand D12 et
  D20 refusent ensemble, les deux phrases s'affichent.
  *Résultat (2026-12-28)* : conforme, joué avec « GP T14 » et « Standard T14 »
  à la place de « GP du jour » et « Standard ». T13 avait enregistré P1 dans ces
  deux tournois, en mono-deck : un autre deck y aurait été refusé pour le
  mono-deck (données de recette à séparer). Quand D12 et D20 refusent
  ensemble, les deux phrases se suivent dans un même paragraphe : un retour à
  la ligne et les quantités en gras (« x cartes prêtées », « x cartes proxy »)
  sont reportés à l'issue
  [#101](https://github.com/Spigushe/gurchon-hall/issues/101).

- [X] **T15. Un tournoi terminé, une correction qui garde la paire** (auto : e2e,
  même test, « tournoi terminé non contrôlé » ; D22, C26, C27).
  *Gestes* : saisir une partie de P3 Proxies dans « GP terminé ». Puis rendre
  le Bum's Rush emprunté pour P2 en T14 (le proxy revient), et corriger la note
  de la partie de P2 enregistrée dans « GP du jour ».
  *Attendu* : la partie de « GP terminé » est acceptée (aucun contrôle de D20
  sur un tournoi dont le dernier jour est passé), alors que « GP du jour » est
  encore contrôlé le jour même (T14). La correction de note passe malgré le
  proxy revenu : la paire (deck de ma ligne, tournoi) n'a pas changé.

### Raccourcis et écrans

- [x] **T16. La fiche d'une carte** (auto : e2e « fiche d'une carte : « Emprunter »
  et « Prêter » préremplis (D17)… »).
  *Gestes* : Collection, ligne Deflection, puis une ligne sans aucun libre.
  *Attendu* : la feuille de la ligne propose « Emprunter » toujours, « Prêter »
  seulement s'il y a des libres. Chacun ouvre la saisie préremplie (carte,
  langue, extension ; en prêt, la source est le premier bloc qui a des libres).
  Fermer la saisie revient à la fiche.
  *Résultat (2026-12-28)* : conforme. Les boutons de la fiche n'ont ni les
  icônes, ni l'ordre, ni le style de ceux de « Mes prêts » ; leur
  harmonisation est reportée à l'issue
  [#102](https://github.com/Spigushe/gurchon-hall/issues/102).

- [X] **T17. Le bouton de l'accueil** (auto : même e2e ; D18).
  *Gestes* : accueil d'un compte sans prêt en cours (après avoir rendu ou
  supprimé tous ceux du compte de recette, ou un autre compte), puis avec un
  prêt en cours ; au téléphone et au bureau.
  *Attendu* : sans prêt en cours, « Prêter une carte », qui ouvre la saisie ;
  avec un prêt en cours dans un sens ou l'autre, « Suivre mes prêts », qui mène
  à `#/collection?rangement=prets`. Au bureau, le bouton est en dernier de la
  colonne de droite, sous « Verser un produit », même style ; au téléphone, il
  suit « Nouvelle partie ».

- [X] **T18. Trier, garder la vue, supprimer depuis le journal** (auto : e2e « menu
  « Trier par »… » ; vitest `loansModel.test.ts`).
  *Gestes* : dans « Mes prêts », « Trier par » chaque option ; recharger ;
  ouvrir le journal, trier, recharger ; supprimer une ligne du journal.
  *Attendu* : par défaut, l'échéance (retards d'abord, puis la plus proche,
  puis sans échéance), dans chacune des deux listes ; l'adresse porte `&tri=…`
  et `&vue=journal`, sans entrée d'historique en plus, et le rechargement les
  garde. Le journal trie par défaut sur la date de clôture. La suppression
  demande confirmation, comme dans « Mes prêts ». Le bouton « Rangements »
  n'apparaît pas dans ces deux vues.

- [x] **T19. Le Carnet** (auto : vitest du Carnet ; pas d'e2e du lot sur
  l'ajout direct).
  *Gestes* : ajouter une personne « Denis » et un lieu « Club du jeudi » par le
  champ en tête de chaque liste ; refaire « denis » ; supprimer « Alice ».
  *Attendu* : les deux ajouts passent, hors ligne aussi ; « denis » est refusé
  (doublon, casse et accents ignorés). Le compteur d'usage d'Alice compte ses
  prêts, et sa suppression est refusée avec le nombre de prêts et un renvoi à
  « Mes prêts » (C13).
  *Résultat (2026-12-28)* : conforme, rejeu hors ligne compris. Au téléphone,
  les boutons « Renommer » et « Supprimer » d'un adversaire passent sur une
  ligne sous le nom (mise en page du Lot 7, que le compteur de prêts allonge) :
  reporté à l'issue [#103](https://github.com/Spigushe/gurchon-hall/issues/103).

- [x] **T20. L'export du compte** (auto : pytest de l'export ; D10).
  *Gestes* : écran Compte, export.
  *Attendu* : `format_version` vaut 5 ; `loans` liste chaque prêt avec ses
  lignes et leurs retours ; une ligne prêtée depuis un rangement le nomme, une
  ligne liée à un deck porte son `deck_id`, emprunt compris.
  *Résultat (2026-12-28)* : conforme. Export de 14:49 UTC : `format_version`
  5, `schema_revision` `d4b7e2a9c615` ; `loans` compte 11 prêts, les mêmes que
  la base du staging (le n°8, supprimé du journal en T18, n'y est plus), avec
  leurs retours, partiels compris (Wake with Evening's Freshness, 1 rendu sur
  3). Les lignes prêtées depuis un rangement le nomment (« Classeur bleu »,
  « Non rangé ») ; celles liées à un deck portent son `deck_id`, prêt sortant
  (Govern, P1) comme emprunts (Blood Doll, P3 ; Bum's Rush, P2).

- [x] **T21. Au bureau** (auto : projet `desktop-real-backend`, mêmes scénarios
  que T1 à T18 ; captures `docs/qa-baselines/lot14b-d2/`).
  *Gestes* : refaire T1, T2, T10 et T18 sur un écran de 1440 px.
  *Attendu* : colonnes de « Mes prêts » et du journal alignées sur leurs
  en-têtes, Échéance sur une ligne, « Trier par » aligné à droite du titre,
  même champ que les autres listes ; « Rendre », « Modifier », « Supprimer » au
  bout de la ligne ; rien ne déborde.

- [X] **T21b. Ouvrir un deck chargé sans clignotement** (auto : vitest
  `useDeckCardFacts.test.tsx`, e2e D21 à 390 px ; correction de l'étape E2).
  *Gestes* : au téléphone, ouvrir un deck de taille réelle (P2), puis dès
  l'affichage ouvrir le détail d'une carte en proxy et toucher « Emprunter ».
  Ouvrir ensuite sa checklist d'assemblage, le bilan, une version jouée et
  « Prendre au stock ».
  *Attendu* : la composition s'affiche directement dans ses groupes, sans
  passage par « Hors catalogue local » ; le détail ouvert reste ouvert et
  « Emprunter » répond au premier toucher. Les quatre autres écrans ne
  clignotent pas.

### Hors ligne et rejeu (critère offline-first, CLAUDE.md §3)

- [X] **T22. Saisie hors ligne, puis rejeu** (auto : e2e « hors ligne : prêt et
  emprunt pour un deck, rechargement, rejeu sans refus… » ; pas de vrai
  appareil).
  *Gestes* : sur le téléphone, mode avion ; prêter depuis un rangement, emprunter
  pour un deck, rendre en partie, ajouter une personne au Carnet ; essayer une
  partie de « GP du jour » avec P3 Proxies ; fermer puis rouvrir l'application ;
  rétablir le réseau.
  *Attendu* : hors ligne, chaque saisie se voit tout de suite (zones de la
  Collection, proxies du deck baissés, icônes) et Synchronisation compte les
  opérations, avec des libellés qui nomment le deck (« pour le deck « P3
  Proxies » »). La partie de Grand Prix est refusée avant d'entrer dans la file,
  avec la phrase de VEKN 4.5. Au retour du réseau, la file se vide sans refus,
  et les decks comme les prêts sont à jour ; un deck que l'emprunt rend
  « Complet » ne le devient qu'à ce moment.
  *Résultat (2026-12-28)* : conforme, en deux files. La première, rejouée à
  14:54 UTC (`size 5, applied 5, rejected 0`), porte un prêt depuis un
  rangement à une personne créée à la volée, un emprunt pour un deck dont les
  proxies changent d'impression d'abord (`deck_card.reprint` puis
  `loan.create`, C19) et une personne ajoutée au Carnet ; la partie de Grand
  Prix avec P3 n'y entre pas. La seconde, rejouée à 14:56 UTC (`size 4,
  applied 4, rejected 0`), porte quatre retours : deux partiels (1 sur 2 d'un
  prêt, 1 sur 2 de l'emprunt qui sert P3) et deux complets, un dans chaque
  sens.

- [x] **T23. Une file écrite par la v2.4 se rejoue sans perte** (auto : vitest
  `vtesLot14bDb` et rejeu vers `/sync` des formes de la v2.4 ; pas d'e2e
  d'appareil réel).
  *Préparation, staging encore en v2.4.0* : sur le téléphone, ouvrir le
  staging, vérifier que la coquille est la v2.4 (pas de « Mes prêts » dans les
  rangements), mode avion, puis saisir : une partie ; une carte ajoutée à un
  deck ; un changement d'impression de proxies ; un transfert entre deux
  rangements. Ne pas rétablir le réseau, ne pas fermer l'application.
  *Déploiement* : depuis `ops/`, dans WSL,
  `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot-14b-prets`
  (le rôle passe R22 par `alembic upgrade head`).
  *Gestes* : rétablir le réseau, ouvrir Synchronisation, attendre la fin,
  accepter « Mettre à jour », rouvrir.
  *Attendu* : la file se vide sans refus ; les quatre saisies sont là ; la
  ligne `sync.batch` du journal
  (`journalctl -u gurchon-api-staging -o cat --since "10 min ago" | grep sync.batch`)
  ne porte aucun refus ; après la mise à jour, la base IndexedDB passe de 100 à
  110 dans le panneau Application, sans perte du miroir ni de la file, et
  « Mes prêts » s'ouvre vide.
  *Variante, staging déjà sur `lot-14b-prets`* : la v2.4 n'y redémarre
  qu'après `uv run alembic downgrade c18e5a7d3f20` sur le VPS, depuis le code
  de la branche, refusé dès qu'un prêt existe ou qu'une opération `loan.*` est
  au journal, sur toute la base. Plutôt que de redescendre, se rabattre sur un
  onglet resté ouvert sur l'ancienne coquille s'il en reste un (DevTools,
  Network, Offline), sinon sur les tests automatiques et sur
  `scripts/sync_report.py` après la mise en production.
  *Résultat (2026-12-28)* : le staging, qui servait encore la v2.3.0, a d'abord
  été redéployé sur le tag `v2.4.0` (API démarrée à 13:25 UTC). La file a été
  saisie sur le téléphone avec le compte `recette-lot18`, entre 13:30 et
  13:32 UTC, puis `lot-14b-prets` (`622243e`) a été déployée (13:33 UTC, base à
  `d4b7e2a9c615`). Au retour du réseau, une seule ligne `sync.batch` (13:40 UTC) :
  `size 7, applied 7, replayed 0, rejected 0`. Le journal `sync_operation`, lu
  en lecture seule, y range `game.create`, `deck.update` et `deck_card.upsert`,
  `deck_card.reprint` et trois `stock.transfer`, tous `applied`. Sur le
  téléphone, relevés par l'utilisateur : les quatre saisies sont là, « Mes
  prêts » s'ouvre vide, la base IndexedDB est à 110.

### Suites

- [x] **T24. Suites complètes**, par la CI de la PR. Chiffres après l'étape E2
  (2026-12-27, en local) : pytest 3838 tests collectés, dont 2 `xfail` ;
  vitest 3170 sur 197 fichiers ; Playwright 192 (9 `chromium`, 97
  `real-backend`, 4 `desktop`, 82 `desktop-real-backend`) ; ESLint, `tsc -p tsconfig.app.json`,
  `typecheck:tests` ; CRAP des deux couches sans hausse ; recensement des
  `data-testid` contre `docs/qa-baselines/testids-lot-14b.txt` ;
  `check-docs-links` et `check-pwa-installability`. Le run Playwright complet
  n'a pas été refait après la correction des cinq assertions périmées : la CI
  de la PR en tient lieu. À refaire sur la tête de la branche si elle bouge
  encore.
  *Résultat (2026-12-28)* : la CI de la PR #99 sur `622243e` est verte
  (Documentation, Backend, Frontend : vitest 3170 sur 197 fichiers, Playwright
  192 sur 192). Le premier run, sur `e23672a`, avait deux échecs, le même test
  du Lot 17 aux deux largeurs : son sélecteur `/^Retirer .* du deck$/`
  trouvait à la fois le « − » et la poubelle de ligne de D3. Le sélecteur
  écarte désormais la poubelle (`frontend/tests/e2e-real/support/lot17.ts`) ;
  aucun code de l'application n'a changé.

## Mise en service

1. [X] Commits restants (E1, cette recette, les documents de clôture), CI verte,
   `chore(release): v2.5.0` (versions de `pyproject.toml`, `uv.lock`,
   `openapi.json`, `package.json`, `package-lock.json`), PR sortie du
   brouillon, fusion.
2. [x] Avant la release : `ops/fetch_backups.sh` pour la copie de la veille,
   puis l'essai de R22 dessus (`compare_db.py backup` dans un dossier
   temporaire, `snapshot`, `upgrade head` avec `DATABASE_URL` pointé sur la
   copie, `snapshot`, `diff`, puis `downgrade c18e5a7d3f20` et `upgrade head`)
   : ce qu'annonce « Essai sur une copie de la production » plus haut. La
   sauvegarde d'origine et `backend/vtes.db` ne s'ouvrent jamais en écriture.
3. [X] Release `v2.5.0` sur `main`, notes pour l'utilisateur (« Mes prêts » et
   son journal, emprunter pour un deck, le refus des decks à carte prêtée ou à
   proxy en championnat, le bouton de l'accueil, l'ajout direct au Carnet),
   puis `ansible-playbook gurchon_hall.yml`. Le rôle sauvegarde la base avant
   de passer R22 ; le serveur se déploie avant le client, comme à chaque lot
   (C16).
4. [X] Relevés en lecture seule : `/health` rend `2.5.0` ; l'écran Compte dit
   « Application 2.5.0 · Serveur 2.5.0 » ; `alembic current` sur le VPS rend
   `d4b7e2a9c615` ;
   `curl -si https://api-gurchon.spigushe.com/prets` rend 401, sans
   `Set-Cookie` ; la première saisie réelle après le déploiement passe sans
   refus (`sync.batch`), même partie d'une coquille v2.4 ; sur chaque appareil,
   une fois « Mettre à jour » accepté, la base IndexedDB est à 110 ; après un
   premier prêt réel, une ligne `sync.batch` porte un `loan.create`.
   *Relevé le 2026-12-28, après le second passage du playbook* (le premier
   s'est arrêté sur le front, jeton GitHub expiré, voir
   [decisions.md](decisions.md)) : `/health` rend `2.5.0`, `alembic current`
   rend `d4b7e2a9c615`, `/prets` rend 401 sans `Set-Cookie`, front construit
   à 15:46 UTC avec les notes de la v2.5.0 ; copies
   `vtes-avant-deploiement-20261228T154024Z.db` et `…154446Z.db`. Le journal
   compte 983 opérations, aucun prêt : la première saisie réelle, l'écran
   Compte et la base IndexedDB des appareils restent à relever.
5. [x] Clôture : `docs/CHANGELOG.md`, état actuel de `CLAUDE.md`, statut du lot
   dans `docs/roadmap-v2.md` et `docs/README.md`, `decisions.md` du lot,
   `docs/reference/deploiement.md` (retour arrière ci-dessous), en-têtes des
   fichiers de `docs/reference/`.
6. [ ] Facultatif : `scripts/sync_report.py` les jours suivants, sur le VPS ou
   sur une copie rapatriée par `ops/fetch_backups.sh` (pas de hausse des
   refus).

### Retour arrière depuis la v2.5.0 (prévu)

Le rôle ne fait que monter : redéployer `-e gurchon_release_tag=v2.4.0` sur une
base à `d4b7e2a9c615` échoue, la v2.4 ne connaît pas cette révision. Il faut
d'abord redescendre, sur le VPS, depuis le code de la v2.5 :
`uv run alembic downgrade c18e5a7d3f20`. La descente est refusée, avant toute
modification, dès qu'un prêt existe ou qu'une opération de prêt est au journal
(type `loan.*`, genre `loan` ou `loan_id` renseigné), donc dès le premier prêt
synchronisé ; elle ne se rend pas non plus hors ligne (`--sql`). Dans ce cas,
restaurer la copie d'avant déploiement (tout ce qui a été saisi depuis est
perdu), puis redéployer la v2.4.0. Une opération `loan.*` restée en file sur un
appareil serait refusée en 422 par la v2.4 et isolée par la bissection : la
refaire après la remontée. La coquille v2.4, qui déclare la version 10, ouvre
une base IndexedDB déjà montée en version 11 sans `VersionError` et laisse le
magasin `loans` intact : c'est le comportement de Dexie 4 vérifié au Lot 7
(`tests/unit/offline/vtesDbV6.test.ts`, cf. `frontend/src/offline/README.md`,
« Ancien code face à une base 6 »).
