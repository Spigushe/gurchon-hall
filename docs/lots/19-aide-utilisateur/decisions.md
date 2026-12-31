# Décisions : Lot 19, centre d'aide et tutoriels (livraison de l'accueil guidé)

> Statut : ouvert le 2026-12-19 à la reprise du lot (V24), D1 à D4 décidés par l'utilisateur, A1 à A10 posés par l'architecte le même jour pour la donnée de D4 ; livré en v2.6.0 (V25), en production le 2026-12-30 (PR #97)
> Lot : 19 (v3 selon V23), repris en parallèle du Lot 15 pour l'accueil et l'onboarding ; cette livraison ne traite que ce dont l'aide et les tutoriels ont besoin
> Voir aussi : [plan.md](plan.md), [../15-accueil/plan.md](../15-accueil/plan.md), [../../roadmap-v3.md](../../roadmap-v3.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/modele-donnees.md](../../reference/modele-donnees.md)

Le plan cadre tout le Lot 19 (PostgreSQL, identity, site documentaire, domaine,
Archon). Cette livraison n'en prend que le centre d'aide et les deux premiers
tutoriels ; le reste garde sa place dans la feuille de route (V19, V23). Ce qui
vaut aujourd'hui est dans `docs/reference/` : la table et la révision R23 dans
`modele-donnees.md`, les deux routes dans `contrat-api.md` et `routes.md`,
l'opération `tutorial.record` dans `sync.md`.

> Renuméroté le 2026-12-28 à la fusion du Lot 14b (V25) : la révision, écrite en
> R22 `d4b7e2a91c6f`, est devenue R23 `e5c9a1f37b24` ; la base IndexedDB passe en
> version 12 ; les comptes du contrat incluent ceux des prêts.

## Décidé par l'utilisateur (2026-12-19)

Ces quatre décisions répondent aux questions 8 à 10 du plan (§9) et à la place
du contenu, que le chiffrage de 6,5 à 10 jours supposait déjà.

**D1. Le contenu vit dans l'application.** Les articles d'aide sont des fichiers
Markdown versionnés dans le dépôt, embarqués dans la PWA et lisibles hors ligne.
Pas de site autonome ni de domaine dans cette livraison : l'objectif 2 du plan
(documentation consultable sur le web) et l'objectif 6 (domaine dédié) restent
à venir.

**D2. Une page dédiée.** Le centre d'aide s'ouvre sur la route `#/aide`, et un
article sur `#/aide/<article>`, ce qui permet les liens profonds depuis un écran
ou un tutoriel. Ni panneau latéral ni nouvel onglet.

**D3. Les tutoriels se lancent à la demande.** « Découvrir l'application » et
« Ajouter une carte à sa collection » se lancent depuis l'application ou depuis
l'article d'aide correspondant. Ils sont proposés au premier lancement de
l'accueil guidé, jamais lancés automatiquement.

**D4. La progression est mémorisée en base, par compte.** Pas seulement sur
l'appareil : un tutoriel terminé sur le téléphone ne se repropose pas sur
l'ordinateur. L'écriture suit la règle de l'outil (CLAUDE.md §10) : elle marche
hors ligne et se synchronise.

**D5 (2026-12-19). Pas de remise à zéro.** Aucune action « revoir l'accueil
guidé » ni aucun type `tutorial.reset` : la progression ne fait que monter
(A4). Un tutoriel terminé ou quitté se relance quand même à la demande, depuis
l'aide ou l'article correspondant, sans effacer la ligne.

**D6 (2026-12-19). La progression reste hors de l'export du compte.** L'export
(`GET /moi/export`, `format_version` 4) ne change pas : une progression de
tutoriels n'a pas de valeur de restauration.

## Posé par l'architecte (2026-12-19) : la donnée de D4

**A1. Aucune table existante ne convient.** Le modèle n'a pas de table de
préférences ni de réglages par compte. `user_account` ne porte que l'identité et
`display_name` ; une colonne par tutoriel y imposerait une révision à chaque
tutoriel ajouté, et un champ JSON y échapperait aux contraintes nommées et à la
fusion ligne à ligne. La progression prend donc une table à elle,
`tutorial_progress`, la trente-quatrième.

**A2. Une ligne par compte et par tutoriel, pour l'issue seulement.** Colonnes :
`user_id` (clé étrangère vers `user_account`, sans `ON DELETE`, comme toute donnée
privée), `tutorial_key`, `status`, `created_at`, `updated_at`. Clé primaire
(`user_id`, `tutorial_key`) : le client désigne la ligne par la clé qu'il connaît
déjà, sans identifiant serveur, sans `client_ref`, et donc sans
`AUTOINCREMENT`. Un tutoriel en cours n'a pas de ligne : l'étape courante reste
sur l'appareil, et un tutoriel interrompu par une fermeture d'onglet reprend au
début. Le plan ne demande que de relancer un tutoriel, pas de le reprendre à
l'étape quittée.

**A3. Deux statuts : `dismissed` puis `completed`.** `completed` (terminé) quand
l'utilisateur arrive au bout ; `dismissed` (quitté) quand il ferme le tutoriel
avant la fin ou refuse la proposition du premier lancement (D3). Un tutoriel sans
ligne n'a jamais eu d'issue : c'est ce qui le fait proposer. Liste fermée, sous le
CHECK nommé `ck_tutorial_progress_tutorial_status`.

**A4. Le plus avancé l'emporte.** Le serveur garde le statut de plus haut rang
(`completed` sur `dismissed`) : un `dismissed` reçu après un `completed` est
accepté sans rien écrire, et renvoyer le même statut ne change rien.
L'écriture est ainsi idempotente et indifférente à l'ordre : deux appareils qui
synchronisent dans n'importe quel ordre aboutissent au même état, sans arbitrage
d'horloge (`sync.md`, « Politique de conflit », point 1). `updated_at` ne bouge
qu'à une montée réelle de statut ; l'heure du téléphone reste au journal
(`recorded_at`).

**A5. La clé est ouverte, sa forme est fermée.** Le contenu des tutoriels vit dans
le client (D1), qui en tient la liste : la base n'énumère pas les tutoriels, et
un tutoriel ajouté par une version du client n'exige ni révision ni déploiement
du back. Le schéma exige `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 64 caractères au plus ;
la base garde l'alphabet et la longueur sous le CHECK
`ck_tutorial_progress_tutorial_key_format` (`GLOB`, propre à SQLite comme celui
du jeton de `deck_share`, à réécrire à la migration PostgreSQL). Clés proposées
pour les deux premiers tutoriels : `decouvrir-l-application` et
`ajouter-une-carte`. Une clé, une fois publiée, ne change plus : la renommer
ferait reproposer le tutoriel à tous les comptes.

**A6. Un plafond de 100 lignes par compte.** La clé étant libre, le plafond borne
ce qu'un client défaillant pourrait écrire. Il ne joue que pour une clé nouvelle :
409 en ligne, `conflict` par `/sync`. C'est le seul refus métier.

**A7. L'écriture passe par `/sync` : un type, `tutorial.record`.** Charge utile :
`tutorial_key` et `data: TutorialProgressWrite` (`{"status": …}`), reprise de la
route en ligne `PUT /moi/tutoriels/{tutorial_key}` (`recordTutorialProgress`),
qui rend l'état après fusion. Verdict : `resource.kind = "tutorial"`, sans
identifiant (aucune colonne nouvelle au journal : la clé est dans l'opération que
le client garde). Le type et le genre entrent dans les CHECK du journal par R23,
qui recrée `sync_operation` comme R21. Vingt-six types, dix genres. Refus : `conflict`
(plafond, A6) ; une clé mal formée rend le 422 du lot, comme toute charge utile
hors bornes.

**A8. La lecture est une route, `GET /moi/tutoriels`.** `listTutorialProgress`,
sous session, rend toutes les lignes du compte par clé croissante. Le préfixe
`/moi` est déjà dans `API_ROUTE_PREFIXES`. Il n'y a pas de 404 à rendre : le
propriétaire vient de la session, et aucune clé ne désigne la ligne d'un autre
compte. Le contrat passe à 86 opérations sur 54 chemins.

**A9. Le miroir côté client (à faire par `pwa-offline`).** Une table Dexie
`tutorialProgress`, clé `tutorialKey`, remplie par `GET /moi/tutoriels` au
rafraîchissement du compte et vidée avec le reste de la base locale à la
déconnexion. L'issue d'un tutoriel s'écrit dans une transaction qui met à jour le
miroir avec la même règle de fusion (A4) et met `tutorial.record` en file ; l'état
affiché est le miroir fusionné avec les opérations en attente, comme pour les
autres données. La décision « proposer au premier lancement » se lit dans le
miroir : aucune ligne pour `decouvrir-l-application`. Hors ligne et avant la
première synchronisation d'un appareil neuf, le miroir est vide et la proposition
peut s'afficher une fois de trop ; elle ne lance rien (D3).

**A9, réalisé (2026-12-19).** La couche locale suit A9 sans l'écarter : table Dexie
`tutorialProgress` (clé `tutorialKey`, statut, `createdAt`, `updatedAt`) en **version 12** de la
base, sans `upgrade`, si bien que la file, `settled`, les correspondances et les autres miroirs
passent la montée intacts ; `refreshTutorialProgress` en dernière étape de `refresh`, qui reprend
les `tutorial.record` tranchés ; `purge()` supprime la base entière, progression comprise ;
`actions.recordTutorial(clé, statut)` fusionne le miroir et met l'opération en file dans une seule
transaction, et rend `null` sans rien ranger quand l'issue n'apporte rien ; la lecture est
`useTutorialProgress()` (miroir plus file, plus avancé l'emporte) et `useShouldProposeDiscovery()`.
Deux précisions de mise en œuvre : une issue sans effet (déjà atteinte ou dépassée) ne met rien en
file, ce que le serveur aurait accepté sans rien écrire (A4) ; un refus de plafond reste en
« refusées » de l'écran Synchronisation, sans renvoi automatique, et le miroir local revient à
celui du serveur au rafraîchissement suivant. Signatures et tests : `frontend/src/offline/README.md`,
`frontend/tests/unit/offline/vtesLot19Tutorials.test.tsx`, et le rejeu contre un vrai back,
`frontend/tests/e2e-real/lot19-tutoriels-sync.spec.ts` (écrit, pas encore lancé).

**A10. La révision R23 (`e5c9a1f37b24`).** Crée `tutorial_progress` (vide) et
recrée le journal ; la montée n'a pas de garde et se rend hors ligne. La descente
est refusée, avant toute modification, dès qu'une progression existe ou qu'un
`tutorial.record` est au journal, sur le patron de R16, R17 et R21 ; sinon elle
rend le journal de R21 au caractère près et supprime la table. Essayée le
2026-12-19 sur une copie de base de recette par `scripts/compare_db.py` (montée,
descente, relevés identiques, `integrity_check` et `foreign_key_check` propres).
Essayée de nouveau le 2026-12-27 sur une copie de la sauvegarde de production de la nuit
(`vtes-20261227T033001Z.db`, rapatriée par `ops/fetch_backups.sh`, base en `c18e5a7d3f20`,
33 tables, 9 comptes, 13 decks, 1 051 exemplaires, 983 opérations au journal) : la montée
ne change aucune ligne des 33 tables (relevés identiques par `compare_db.py`) et ajoute
`tutorial_progress`, vide ; la descente rend un relevé identique à celui de départ, puis la
remontée repasse ; `integrity_check` et `foreign_key_check` propres à chaque étape. La copie
de travail et les relevés ont été supprimés. Restent à faire la mise en service sur le
staging (l'API contre la base migrée, les scénarios d'écriture) puis la production.

## Réalisé côté interface (2026-12-20)

Le centre d'aide, les deux tutoriels et la proposition du premier lancement. Choix
du frontend, dans la limite de D1 à D6 ; aucune décision plus haut n'est modifiée.
Code : `frontend/src/features/help/`, `frontend/src/features/tour/`.

**I1. Où l'on trouve l'aide.** Trois entrées, de la moins à la plus visible.
Une icône « ? » (`aria-label` et infobulle « Aide ») dans la coquille : dans
`.shell-bar` à côté du nom du compte au téléphone (`shell-help`), dans la barre
haute avant l'état du réseau au bureau (`topbar-help`). Elle n'a pas de libellé,
pour ne rien ajouter à une barre déjà serrée à 390 px, et pas d'entrée dans le menu
du compte : un menu fermé ne montrerait pas où est l'aide au tutoriel « Découvrir
l'application ». Puis des liens « Aide » discrets, du texte de 12 px sous le titre,
vers l'article de l'écran : l'accueil (Premiers pas), la Collection, les Decks et
Synchronisation (`help-link-*`, `features/help/helpTopics.ts`). Enfin la route
`#/aide` et `#/aide/<article>`, du front seulement : `API_ROUTE_PREFIXES` ne change
pas. L'écart au téléphone n'a pu être vérifié qu'à la lecture du CSS, pas à l'écran
(voir « Limites »).

**I2. Format des articles.** Un fichier Markdown par article dans
`features/help/articles/`, l'identifiant étant le nom du fichier (donc la fin de
l'adresse). En-tête `title`, `summary`, `category`, `order`, et `tutorial` (clé du
tutoriel que l'article lance) facultatif. Chargés par `import.meta.glob(…, { query:
"?raw", eager: true })` dans le chunk de la page d'aide (28,7 ko, 10,3 ko
compressés) : le service worker le précache comme les autres chunks (`globPatterns`
couvre les `.js`), sans changement de `vite.config.ts`, et les articles ne pèsent
pas sur les écrans qui ne montrent qu'un lien (`helpTopics.ts` ne porte que
l'identifiant et le titre, un test le recoupe avec les fichiers). Cinq catégories :
Démarrer, Collection, Decks, Parties et tournois, Compte et appareil. Neuf articles,
ceux du plan §3, écrits contre l'interface livrée : « Compte et connexion » décrit la
connexion et la session actuelles, rien sur le SSO ni sur Identity. Un test parcourt
tous les articles (titre, résumé, catégorie, corps, liens `#/…` qui mènent à une
route et à un article existants, aucun des mots SSO, Identity, Archon, PostgreSQL).

**I3. Rendu Markdown, sans dépendance.** Un lecteur maison de 150 lignes
(`markdownParser.ts`, sur le modèle de `releaseNotesMarkdown.ts`, qui reste tel
quel) : titres, paragraphes, listes, citations, gras, italique, code, liens. Le
texte devient des éléments React, que React échappe : aucun HTML injecté, pas de
`dangerouslySetInnerHTML`, et une balise écrite dans un article reste du texte. Un
lien n'est suivi que s'il est interne (`#/…`) ou en `https://` (ouvert dans un autre
onglet, `rel="noopener noreferrer"`) ; `javascript:`, `data:`, `http:` et le reste
ne laissent que le texte du lien. Aucune dépendance ajoutée.

**I4. Recherche et page.** Recherche locale dans le titre, le résumé et le contenu,
par `foldText` (casse et accents ignorés, comme le reste de l'application), tous les
mots saisis exigés, le titre classé avant le résumé et le contenu. La saisie n'est
pas dans l'adresse. L'accueil de l'aide liste les thèmes puis les tours guidés (avec
leur état : terminé ou quitté, lu dans la progression locale) ; un article montre son
fil d'Ariane, son résumé, le bouton de son tour guidé s'il en a un et les articles de
sa catégorie. Au bureau (≥ 1024 px), un sommaire sticky accompagne la page. Un article
inconnu reste une route valide et affiche « Article introuvable » avec un retour à
l'aide. Aucun appel serveur : la page se lit hors ligne.

**I5. Moteur de tutoriels.** Un tutoriel est une donnée (`tours.ts`) : une clé (celle
de la couche locale), un titre, un résumé, l'article qui le lance, et des étapes
`{ id, title, text, target?, targetLabel?, route?, missing? }`. `target` est le
nom d'un ancrage `data-tour`, jamais une classe CSS ; le même nom peut être posé au
téléphone et au bureau, l'étape prend le premier élément **visible**
(`getClientRects`). `route` est l'écran de l'étape : le tutoriel y va (par le hash)
quand on n'y est pas, et toujours quand elle porte une intention d'ouverture (la
feuille d'ajout de la Collection) ; c'est la seule chose qu'un tutoriel « fait ».
L'état de l'étape courante est un `useState` du fournisseur (`TourProvider`, monté
autour de la coquille) : en mémoire seulement (A2), un rechargement ferme le tour.
« Terminer » écrit `recordTutorial(clé, "completed")`, Quitter, Échap ou lancer un
autre tour écrit `"dismissed"`, par la couche locale (miroir et file dans une
transaction, sans appel serveur) ; l'écriture ne bloque jamais le tour. Relancer
depuis l'aide ou l'article un tutoriel terminé ou quitté ne défait rien (A4, D5).

**I6. La carte du tutoriel et son accessibilité.** Une carte flottante
(`role="region"` nommée « Tutoriel : … »), sans fond qui bloque : la cible reçoit un
anneau posé par l'attribut `data-tour-active`, la page reste utilisable et défile. La
carte se range en haut quand la cible est dans la moitié basse de l'écran (barre
d'onglets, pied de feuille), en bas sinon, et au bureau du côté opposé à la cible. Elle
porte « 2 sur 7 », Précédent, Suivant (ou Passer, ou Terminer) et Quitter. Elle est
rendue par un portail marqué comme une feuille (`components/sheetPortal.ts`) : sous
une feuille du bureau, le reste de l'application est `inert`, pas la carte. Le focus
va à la carte à chaque étape et revient où il était à la fermeture, et la coquille ne
le reprend pas à un changement d'écran tant qu'un tour est en cours. Une région
`aria-live="polite"` annonce « Étape 2 sur 7 : titre ». Clavier : Échap quitte (devant
une feuille ouverte, Échap la ferme et le tour continue), → et Entrée (sur la carte)
avancent, ← recule ; les boutons gardent leur sens natif. Alternative à la seule mise
en évidence visuelle : « Repère : … », le nom de l'élément en toutes lettres.

**I7. Cible absente ou masquée.** La carte cherche la cible à l'arrivée, puis à chaque
changement du document, redimensionnement ou défilement (page qui se charge, feuille
qui s'ouvre). Absente au bout de 600 ms, ou masquée par CSS à cette largeur, elle
affiche le message de l'étape (« La feuille … n'est pas ouverte… ») ou un message
commun, l'étape est annoncée avec lui, et « Suivant » devient « Passer ». Rien ne
bloque : Précédent, Passer et Quitter restent actifs.

**I8. Les deux parcours.** « Découvrir l'application » : sept étapes (bienvenue,
Collection, Decks, Parties, Chercher, compte et synchronisation, aide), sans changer
d'écran. « Ajouter une carte à sa collection » : six étapes (la Collection, le bouton
d'ajout, puis, après l'ouverture de la feuille par le tutoriel, la carte, la langue,
les exemplaires et l'extension, le bouton d'enregistrement). Il ne clique jamais à la
place de l'utilisateur : la dernière étape dit que l'enregistrement reste le sien, et
le tour se termine sans rien écrire dans le stock (vérifié par un test). Ancrages
posés : `nav-stock`, `nav-decks`, `nav-games`, `nav-search`, `account-menu`,
`help-link`, `stock-header`, `stock-add`, `stock-form-card`, `stock-form-language`,
`stock-form-quantity`, `stock-form-submit`.

**I9. Proposition du premier lancement (D3).** Sur l'accueil, sous l'en-tête, quand
`useShouldProposeDiscovery()` est vrai : une carte « Faire le tour de l'application »
avec « Faire le tour » et « Plus tard ». Rien tant que la lecture n'a pas abouti
(le hook rend faux), rien pendant le tour, rien après une issue. « Plus tard » écrit
« quitté » et la proposition ne revient pas ; le tutoriel reste dans l'aide. Pas de
démarrage automatique, pas de fenêtre modale.

**I10 (2026-12-27). L'aide dans le menu du compte.** Le lien « Aide » de l'accueil, sous le
titre, passe dans le menu déroulant du compte (bureau), en entrée « Aide » au-dessus de
« Raccourcis » (`account-menu-help`, vers `#/aide`). Cela revient sur ce qu'I1 disait du menu
(« pas d'entrée dans le menu du compte ») : l'icône « ? » de la barre reste l'accès que montre le
tutoriel, le menu en est un second. `help-link-home` est retiré ; les liens des autres écrans
(Collection, Decks, Synchronisation) restent. Au téléphone, le nom du compte est un lien vers
l'écran Compte et non un menu : l'accès à l'aide y est l'icône « ? » de `.shell-bar`.

### Limites de cette livraison

- Revenir d'une étape de la feuille d'ajout à l'étape du bouton laisse la feuille
  ouverte : l'anneau est alors sur un bouton qu'elle recouvre. Le message de l'étape
  suffit, rien ne bloque ; fermer la feuille au passage demanderait de la piloter
  depuis le tutoriel.
- Le rendu à 390 et 1440 px (position de la carte, de l'icône d'aide dans la barre
  du téléphone, anneau de mise en évidence) a été vu dans Chromium le 2026-12-27,
  sur un compte neuf : l'accueil, la page et un article d'aide, les sept étapes de
  « Découvrir l'application » et les six de « Ajouter une carte à sa collection », sans
  erreur de console. La carte se range en haut ou en bas selon la cible, l'anneau
  est posé sur la bonne cible et l'icône « ? » tient dans la barre du téléphone.
  Captures : [lot15-19-accueil-aide](../../qa-baselines/lot15-19-accueil-aide/README.md).
  Au bureau, la carte de la dernière étape recouvre une partie des chiffres de
  l'accueil, sans rien bloquer. Restent à voir la recette sur un vrai téléphone et
  le service worker (relevé fait sans). Les deux e2e Playwright de la page d'aide
  hors ligne (`tests/e2e/aide-hors-ligne.spec.ts`,
  `tests/e2e-desktop/aide-hors-ligne.spec.ts`) sont écrits ; leur exécution est celle
  de la CI.
- La carte de proposition s'ajoute à l'accueil d'un compte sans issue : un e2e qui
  suppose un accueil à une hauteur ou à un nombre d'éléments précis peut avoir bougé.

### Écarté

- **Mémoire locale seulement** (`localStorage` ou Dexie sans serveur) : contraire à
  D4, et perdu à la déconnexion, qui purge la base locale.
- **Une colonne ou un champ JSON sur `user_account`** : voir A1.
- **Une énumération fermée des tutoriels en base** : une révision par tutoriel
  ajouté, et un client plus récent que le serveur verrait ses opérations refusées
  par le lot entier.
- **Le dernier horodatage gagne** : l'horloge d'un téléphone n'est pas une
  autorité (`sync.md`), et un « quitté » tardif ferait reproposer un tutoriel
  terminé. La fusion monotone d'A4 n'a pas besoin d'horloge.
- **La dernière écriture de la file gagne**, règle générale de `/sync` : elle ne
  vaut que pour une file, pas entre deux appareils, ce qui est le cas visé ici.
- **Un statut « en cours » ou l'étape atteinte en base** : sans usage dans le plan
  (A2), et chaque étape franchie aurait fait une opération en file.
- **Lire la progression dans `GET /moi`** : `UserRead` sert partout, et chaque
  lecture du compte aurait porté la liste ; une route à part se rafraîchit seule.
- **Pas de route en ligne, `/sync` seulement** : plus petit d'une opération, mais
  toutes les opérations de `/sync` reprennent le corps d'une route existante
  (`sync.md`), convention gardée.
- **Une remise à zéro (« revoir l'accueil guidé »)** : écartée par l'utilisateur
  (D5). Avec la fusion d'A4, elle aurait demandé un type de plus
  (`tutorial.reset`, suppression des lignes).

### Point resté ouvert, puis soldé

- **Le compte de la livraison** : R23 est livrée en v2.6.0 (V25), en production le
  2026-12-30. Les fichiers de référence portent ce numéro depuis la clôture.

## Les prêts dans l'aide (2026-12-28)

Demandé par l'utilisateur après la fusion du Lot 14b : un dixième article,
« Prêts et emprunts », lié depuis « Mes prêts », et une huitième étape au tour
« Découvrir l'application », sur le bouton « Rangements » de la Collection. Qui a
déjà terminé ou quitté le tour ne le revoit pas.

## Master of the Night dans l'aide (2026-12-31, v2.7.1)

Demandé par l'utilisateur : un onzième article, « Jouer sur Master of the Night », explique
comment copier un deck vers le jeu et récupérer le résultat. « Enregistrer une partie » n'en
garde qu'un renvoi. L'article montre le menu « Partager » d'un deck et le menu du jeu,
premières images de l'aide : des PNG de `features/help/images/`, embarqués et précachés,
donc lisibles hors ligne. Le Markdown de l'aide n'accepte qu'un fichier de ce dossier,
jamais une adresse.
