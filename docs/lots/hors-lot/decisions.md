# Décisions : Corrections et décisions hors lot

> Statut : clos, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Corrections et décisions hors lot
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées en correction, hors lot (2026-09-29) : **la ligne de deck se détache de la
collection**. Diagnostic, pistes écartées et conception dans
`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md` (piste « A1 ») ; l'essentiel
tient en quelques points :

- **Le défaut.** Une ligne de deck entièrement jouée en proxy, pour une carte absente de
  la collection, était **impossible à écrire** : sans `acquired_quantity`, le serveur
  répondait « la carte n'est pas en collection » ; avec, la valeur dépassait la borne des
  exemplaires réels ajoutés, qui vaut zéro pour une telle ligne. Aucune valeur du champ ne
  passait. Constaté sur 19 opérations refusées du deck « Banu Princes ».
- La correction. `deck_card` ne pointe plus `card_copy` : ses clés étrangères visent
  `card_printing` (carte + extension, la même contrainte que porte `card_copy`, D2) et
  `language`. Une ligne qui ne consomme aucun exemplaire réel ne crée et n'exige donc
  aucune entrée de collection. `DeletedDeckCard` faisait déjà exactement cela depuis le
  Lot 2 ; le patron était écrit, il restait à l'appliquer aux lignes vivantes.
- Piste écartée : l'entrée fantôme à `quantity_owned = 0`. Elle aurait fait
  apparaître en collection une carte qu'on ne possède pas, du seul fait qu'un deck la
  joue en proxy. Écartée aussi l'idée de deux triggers SQLite reproduisant une clé
  étrangère conditionnelle : du DDL invisible à SQLAlchemy et à l'autogénération
  Alembic, donc une dette de portage vers Barrin pour un risque déjà couvert.
- Ce que la comptabilité du stock y perd, et ce qu'elle n'y perd pas. L'invariant du
  §6 tient sans modification : une ligne tout-proxy compte pour 0, et les sommes traitent
  déjà une clé absente comme une somme vide. En revanche la base ne garantit plus qu'une
  ligne de deck référence un exemplaire existant : ce sont les services qui le font. La
  course « suppression d'une entrée pendant l'ajout d'une ligne réelle » devient possible
  en écriture directe, ce qui élargit une brèche déjà documentée (`docs/lots/03-sync/decisions.md`, avec son
  `xfail`) plutôt que d'en ouvrir une nouvelle ; elle reste fermée pour les lots `/sync`
  par le verrou d'écriture.
- Deux conséquences à connaître. `deck_card` devient un second endroit où vivent des
  triplets carte × langue × extension sans entrée de collection, à côté de
  `deleted_deck_card`. Et il n'existe plus de vue transversale « les cartes que je joue en
  proxy » : plus aucune ligne de collection à filtrer pour ça, il faudrait une lecture
  dérivée si le besoin se confirme.
- **Migration.** Septième révision, `f3a91c47b2de`, sur `deck_card` seule : aucune
  conversion, aucune garde de vacuité, applicable sur une base peuplée (§6). La table est
  renommée puis recréée à la main plutôt que passée au mode batch d'Alembic : celui-ci
  recopie les contraintes dans un ordre qui change d'un processus à l'autre, ce qui
  rendrait un aller-retour comparé au texte près vert une fois sur deux (mesuré). Effet
  de bord bienvenu : la montée se rend hors ligne, ce qu'aucune révision depuis la
  première ne savait faire.

Tranchées en correction, hors lot (2026-10-01) : **un refus visant un deck supprimé
depuis**. Diagnostic et scénario dans
`docs/incidents/2026-10-01-deck-inconnu-apres-suppression.md` :

- Le refus était légitime, le libellé fautif. La ligne avait été refusée pour une
  raison sans lien avec la suppression (exemplaires insuffisants, un autre appareil
  ayant réservé l'exemplaire pendant la coupure). Le lot part dans l'ordre de saisie,
  sans réordonnancement ni fusion : les lignes valides passent avant la suppression. Un
  renvoi après la suppression est refusé en `conflict`, comme `POST /decks/{id}/cartes`
  sur un deck supprimé l'aurait été en ligne (409). Aucun changement de contrat ni de
  backend.
- **« Deck deck inconnu » était un défaut d'assemblage côté client**
  (`frontend/src/features/sync/useOperationLabels.ts`) : un deck créé hors ligne, puis
  supprimé, n'est plus dans le miroir et sa création, appliquée, n'est plus en file ; il
  ne reste qu'une `client_ref`, et le repli « deck inconnu » était préfixé par « Deck ».
  Le libellé devient « Deck introuvable localement (supprimé ?) : … ». Le miroir ne
  garde pas les decks supprimés, donc le nom exact n'est pas retrouvable.
- Pas de purge de la file à la suppression d'un deck. Retirer les lignes d'un deck
  qu'on supprime réécrirait la file et contredirait « la file fait foi » ; c'est inutile
  de surcroît, puisque l'ordre de saisie fait déjà passer les lignes valides. Une ligne
  refusée se règle par « Abandonner » sur l'écran Synchronisation.
- **Piste non retenue, possible plus tard** : masquer « Renvoyer tel quel » quand le deck
  visé est connu comme supprimé. Le renvoi est inoffensif (refus de même nature), donc
  pas prioritaire.

Tranchées hors lot (2026-11-02, pendant le Lot 7) : **score CRAP**. Règles complètes dans
`docs/reference/qa-crap.md` :

- Métrique et seuil. CRAP = comp² × (1 − cov)³ + comp, par fonction, seuil 30
  (strictement au-dessus = en défaut), celui de crap4j. Une fonction de complexité 31
  reste en défaut même couverte à 100 % : seul un découpage la corrige.
- Deux analyseurs écrits dans le dépôt, pas d'outil tiers. `backend/scripts/crap_report.py`
  (module `ast`) et `frontend/scripts/crap-report.mjs` (compilateur TypeScript déjà
  installé) appliquent le même barème McCabe, testé par deux suites miroirs
  (`backend/tests/test_crap_report.py`, `frontend/tests/unit/crapReport.test.ts`). radon,
  lizard ou la règle `complexity` d'ESLint auraient compté différemment d'une couche à
  l'autre (ESLint compte `?.` et les valeurs par défaut), et aucun ne croise la
  couverture. Ne comptent pas : `?.`, valeurs par défaut, décorateurs ; une fonction
  imbriquée est mesurée à part.
- Couverture en lignes, vitest seul côté front. Deux dépendances de développement
  ajoutées : `coverage` (7.17, `[tool.coverage.run] source = ["app"]`) et
  `@vitest/coverage-v8` (5.0.3, même version que vitest, qu'il exige). La ligne `def` est
  retirée de la couverture d'une fonction Python, coverage.py la marquant exécutée à
  l'import. Les e2e Playwright n'entrent pas dans la mesure.
- Cliquet plutôt que seuil sec. Les références `docs/qa-baselines/crap/backend.json`
  et `frontend.json` listent les fonctions déjà au-dessus de 30 : le contrôle échoue
  sur une fonction nouvelle ou un score en hausse, et signale une entrée qui a baissé
  pour qu'on resserre la référence. Désignation par fichier et nom qualifié, jamais par
  ligne. État de départ : back, 305 fonctions et aucune au-dessus de 30 (pire 21), donc
  une référence vide ; front, 1439 fonctions dont 13 au-dessus de 30 (pire 159,5,
  `describeOperation`), deux seulement corrigibles par des tests, les onze autres
  dépassant 30 en complexité seule. Les 13 ont été résorbées le même jour, par
  découpage (tables par type d'opération, sous-composants au DOM inchangé) et par des
  tests (`collectionCorrection.ts`) : les deux références sont vides.
- **Intégration.** pytest et vitest passent sous couverture dans `run.ps1 test` /
  `run.sh test` et dans les deux jobs de la CI, chacun suivi du contrôle ; une
  sous-commande `crap` ne fait que cela. L'agent `qa-tests` est propriétaire du score,
  des références et des deux analyseurs ; les découpages reviennent aux agents de
  couche.
- **Durée.** Surcoût mesuré sur le poste de développement le 2026-11-02, coûts Argon2
  abaissés comme en CI : pytest 712 s sans couverture contre 701 s avec (écart dans le
  bruit, coverage.py passant par `sys.monitoring` sous Python 3.14) ; vitest 179 s
  contre 191 s (+7 %). Deux passages successifs de vitest sous couverture donnent les
  mêmes scores, donc pas de contrôle instable à craindre de ce côté.

Tranchées en correction, hors lot (2026-11-21, branche `fix/mot-de-passe-saisie`,
partie de `main` après la v1.1.0), **saisie du mot de passe et connexion par le
nom** :

- **Bouton « Afficher le mot de passe »** sur chaque champ de mot de passe
  (connexion, inscription, changement), un par champ (`PasswordInput`,
  `aria-pressed`, type `button`).
- **Règles cochées à l'inscription**, comme au changement de mot de passe
  (`PasswordRulesList`, sur `passwordRules.ts`) ; « Créer un compte » attend
  qu'elles soient toutes remplies, le serveur restant juge. Revient sur le
  Lot 6, qui affichait la règle en aide sans l'appliquer côté client.
- **Connexion par l'adresse ou le nom d'utilisateur**, dans un seul champ :
  `UserLogIn.identifier`, `email` gardé et marqué obsolète, si bien qu'une
  coquille v1.1.0 en cache se connecte encore. Une saisie avec « @ » est une
  adresse (même normalisation que l'inscription), sinon un nom : à la casse
  près, puis sans la casse s'il ne désigne qu'un compte (« Alice » et « alice »
  pouvant coexister, seule la forme exacte connecte alors). Une forme invalide
  rend le 401 commun, pas un 422, et passe par `dummy_verify`. Contrat toujours à
  57 opérations ; tests dans `backend/tests/test_login_identifier.py` et
  `frontend/tests/unit/features/auth/authForms.test.tsx`.
- **En production depuis le 2026-11-21**, release complète v1.1.1 sur `c954d51`.
  Les versions n'avaient pas été montées : `/health` et le pied de l'écran Compte
  disent encore 1.1.0. La v1.2.0 remet tag et version d'accord (*fait le
  2026-11-22* : « Application 1.2.0 · Serveur 1.2.0 » en production).

Tranchées hors lot (2026-12-08 et 2026-12-09, PR #85 et #87, puis la mise en
service), **v2.0.1 : nom de l'application, popup de mise à jour et fragments
gardés** :

- **Nom complet** : « Gurchon Hall: VTES collection, decks and results », dans
  le `name` du manifeste et le `<title>` de la page. En anglais, exception voulue
  à la convention des libellés en français, qui ne vaut que pour ce nom. Restent
  « Gurchon Hall » : le `short_name`, la marque de l'en-tête et les pages
  publiques. La `description` du manifeste n'a pas été tranchée.
- **« Atelier » devient « Accueil »** : titre de la page, onglet du bas, entrée
  de la barre du haut et légende des raccourcis (`g a` inchangé). Les documents
  de lots clos qui disent « Atelier » décrivent leur époque.
- **Popup « nouvelle version »** à la place du bandeau du Lot 12 : elle montre
  le corps de la release GitHub déployée, écrit dans `release-notes.json` par
  `react_frontend` au déploiement de production, hors precache, et garde la
  règle P5 (« Mettre à jour » attend la file vide). Fonctionnement et limites
  dans `docs/reference/deploiement.md`, « Notes de release dans l'application ».
- **Fragments des builds précédents gardés** (2026-12-09, commit `36e9a85`) :
  page blanche vue sur le staging après « Mettre à jour » de 2.0.0 à 2.0.1,
  l'ancienne page ayant demandé un fragment que le build avait effacé et nginx
  ayant répondu la page d'accueil. `react_frontend` garde 90 jours les fichiers
  de `assets/` des builds précédents et rend une 404 pour un fichier absent.
  Corrigé côté déploiement seulement, donc valable aussi pour les appareils
  encore en v2.0.0 ; vérifié sur le staging par un aller-retour 2.0.0 → 2.0.1,
  puis en production, où le fragment d'entrée de la v2.0.0 reste servi et où un
  appareil en v2.0.0 est passé à la v2.0.1 sans page blanche.
- **En production depuis le 2026-12-09**, release v2.0.1 sur `1ec0318`.

Tranchée hors lot (2026-12-09, après la v2.0.1, branche `multi-delete-collection`),
**v2.1.0 : suppression groupée dans la Collection** (V12 de `docs/roadmap.md`, qui
repousse d'une mineure les lots prévus), sur un retour d'usage : un précon versé
dans la mauvaise langue ne se retirait que ligne par ligne.

- **Deux entrées.** « Sélectionner » met une case devant chaque ligne (mobile et
  bureau) ; toucher le nom coche la ligne au lieu d'ouvrir sa feuille, et la
  sélection survit à un changement de recherche ou de filtre. « Supprimer les N
  lignes affichées… » prend d'un coup ce qu'affichent la recherche, les filtres
  ou le rangement filtré ; il n'est proposé que sous l'un d'eux, pour qu'un seul
  geste ne puisse pas vider toute la collection.
- **Combien retirer se choisit dans la ligne** : en mode « Sélectionner », une
  ligne cochée qui a au moins un exemplaire montre « − 1/3 + à supprimer » (de 1
  à tout, tous par défaut), à la place de son pas d'exemplaires au mobile, dans
  la colonne « Ex. », élargie le temps de la sélection, au bureau ; décochée,
  elle repart sur « tous ». Depuis les lignes
  affichées, tout est retiré.
- **Une feuille commune** récapitule les lignes, toutes cochées et décochables,
  puis confirme en deux temps. Tout retirer supprime les
  entrées (`stock.delete`) ; en retirer une partie les baisse (`stock.upsert`,
  notes gardées), dans l'ordre des rangements de la ligne, une entrée vidée en
  chemin étant supprimée. Sous un rangement filtré, seule son entrée est touchée.
- **Seuls les exemplaires libres partent.** Le serveur refuse de descendre une
  entrée sous ce que les decks en jouent (409), et de supprimer une entrée jouée :
  une entrée en partie jouée descend donc jusqu'au nombre joué (`stock.upsert`),
  et une ligne dont tous les exemplaires sont joués ne peut pas être cochée. La
  feuille dit combien d'exemplaires restent et dans quel deck (« 1 exemplaire
  joué dans « Recette R20 » reste en collection »). Les proxies ne retiennent
  rien. *Corrigé à la recette sur le staging, le 2026-12-09* : la première
  version gardait toute entrée qu'un deck jouait, même en partie, si bien que
  l'exemplaire libre d'une .44 Magnum (2 possédés, 1 joué) ne pouvait pas partir.
- **Hors ligne et d'un bloc** : les écritures partent en file dans une seule
  transaction (`actions.writeStockEntries`, `Outbox.enqueueAll`). Aucun type
  d'opération nouveau, `/sync` et le contrat sont inchangés.
- **Tag déplacé avant la production.** La recette sur le staging a trouvé le
  défaut des exemplaires libres (ci-dessus) après la publication de la release
  sur `8b1cb5b` (`chore(release): v2.1.0`). La v2.1.0 n'étant pas encore en
  production, son tag a été déplacé sur le correctif `bae18e4` plutôt que de
  sortir une v2.1.1 ; la correction a été reproduite puis vérifiée sur la base
  de développement avant.
- **En production depuis le 2026-12-09**, release v2.1.0 sur `bae18e4`.

Tranchée hors lot (2026-12-12) : **mention du Dark Pack**.

- En pied de l'Accueil et du Compte, aux deux largeurs, sous les colonnes du
  bureau, ainsi que des deux pages publiques (liste partagée, compte-rendu), sous
  leur lien « Ouvrir l'application » : le logo du Dark Pack et le texte de
  l'accord, laissé en anglais et tel quel. La version imprimée du compte-rendu ne
  le porte pas. C'est la seconde exception aux libellés en français, après le nom de
  l'application. Le lien ouvre www.worldofdarkness.com dans un nouvel onglet.
- Le logo est une copie de `https://static.krcg.org/dark-pack.png` (182 × 118,
  affiché en 91 × 59), rangée dans `frontend/src/assets/images/`. Le precache le
  garde hors ligne, et la page ne demande rien à un autre domaine.
- Rouge sombre sur fond transparent, il se perdait sur le fond de l'application :
  il est posé sur une pastille claire et garde ses couleurs d'origine.

Tranchée hors lot (2026-12-30) : **les actions d'un deck regroupées en trois menus**.

- **Éditer** : « Modifier » (nom, archétype, notes, proxies), « Mettre à jour depuis
  VDB » pour un deck lié, « Archiver » ou « Désarchiver », et « Supprimer » pour un deck
  archivé. Sa confirmation se déplie sur place, sous le bouton, sans autre feuille.
- **Collection** : « Prendre au stock » et « Checklist d'assemblage ». Le menu est
  absent sans proxy ou sur un deck archivé, comme ses deux actions jusque-là.
- **Partager** : le lien de partage, « Copier pour Master of the Night » (Lot 20), qui
  sort de la feuille d'export, et l'export aux formats existants.
- L'ordre des boutons est Éditer, Collection, Partager, aux deux largeurs.
- Sur téléphone, les trois menus passent en haut de la page, sous le titre et la
  légalité, au lieu de suivre la composition. « Ajouter des cartes » ne bouge pas.
- Une action indisponible reste visible, grisée, avec sa raison.

Tranchée hors lot (2026-12-31) : **la barre haute du bureau tient sur une ligne quand la
synchronisation échoue**.

- Sur Chercher, « sur cette page » s'efface quand l'alerte (« serveur injoignable »,
  « hors ligne ») rétrécit le champ, au lieu de passer sur trois lignes.
- Sous 1200 px de large, les puces `G A`, `G C`, `G D` et `G P` ne s'affichent plus et les
  espaces se resserrent : l'alerte poussait le menu du compte hors de l'écran. Les
  raccourcis marchent toujours.
- Le contrôle de débordement du bureau le vérifie à 1440, 1280 et 1024 px.

Tranchée hors lot (2026-12-31) : **le symbole du clan Hecata**, que `vtes-clans.otf`
n'a pas.

- `src/assets/icons/hecata.svg` reprend le dessin de VDB (`smeea/vdb`, commit
  `3a7f13b`), passé en une seule couleur : ses aplats noirs sont percés par un masque.
- L'application l'emploie en masque CSS coloré par `currentColor`, aux tailles et aux
  couleurs des autres clans, impression comprise. Une lettre ajoutée à la police a été
  écartée : binaire sans licence déclarée, écrasé à la prochaine reprise de krcg.
- C'est une icône du jeu (Paradox Interactive, Dark Pack), que la licence MIT de VDB ne
  couvre pas. Même correction sur l'en-tête de `master.svg`.
