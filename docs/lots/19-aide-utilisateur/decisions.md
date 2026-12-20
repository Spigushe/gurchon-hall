# Décisions : Lot 19, centre d'aide et tutoriels (livraison de l'accueil guidé)

> Statut : ouvert le 2026-12-19 à la reprise du lot (V23), D1 à D4 décidés par l'utilisateur, A1 à A10 posés par l'architecte le même jour pour la donnée de D4 ; numéro de livraison à fixer
> Lot : 19 (v3 selon V22), repris en parallèle du Lot 15 pour l'accueil et l'onboarding ; cette livraison ne traite que ce dont l'aide et les tutoriels ont besoin
> Voir aussi : [plan.md](plan.md), [../15-accueil/plan.md](../15-accueil/plan.md), [../../roadmap-v3.md](../../roadmap-v3.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/modele-donnees.md](../../reference/modele-donnees.md)

Le plan cadre tout le Lot 19 (PostgreSQL, identity, site documentaire, domaine,
Archon). Cette livraison n'en prend que le centre d'aide et les deux premiers
tutoriels ; le reste garde sa place dans la feuille de route (V19, V22). Ce qui
vaut aujourd'hui est dans `docs/reference/` : la table et la révision R22 dans
`modele-donnees.md`, les deux routes dans `contrat-api.md` et `routes.md`,
l'opération `tutorial.record` dans `sync.md`.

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
le client garde). Le type et le genre entrent dans les CHECK du journal par R22,
qui recrée `sync_operation` comme R21. Vingt-six types, dix genres. Refus : `conflict`
(plafond, A6) ; une clé mal formée rend le 422 du lot, comme toute charge utile
hors bornes.

**A8. La lecture est une route, `GET /moi/tutoriels`.** `listTutorialProgress`,
sous session, rend toutes les lignes du compte par clé croissante. Le préfixe
`/moi` est déjà dans `API_ROUTE_PREFIXES`. Il n'y a pas de 404 à rendre : le
propriétaire vient de la session, et aucune clé ne désigne la ligne d'un autre
compte. Le contrat passe à 80 opérations sur 51 chemins.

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
`tutorialProgress` (clé `tutorialKey`, statut, `createdAt`, `updatedAt`) en **version 11** de la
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

**A10. La révision R22 (`d4b7e2a91c6f`).** Crée `tutorial_progress` (vide) et
recrée le journal ; la montée n'a pas de garde et se rend hors ligne. La descente
est refusée, avant toute modification, dès qu'une progression existe ou qu'un
`tutorial.record` est au journal, sur le patron de R16, R17 et R21 ; sinon elle
rend le journal de R21 au caractère près et supprime la table. Essayée le
2026-12-19 sur une copie de base de recette par `scripts/compare_db.py` (montée,
descente, relevés identiques, `integrity_check` et `foreign_key_check` propres).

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

### Points laissés ouverts

- **Le compte de la livraison** : la version qui embarquera R22 n'est pas fixée
  (V23). Les fichiers de référence disent « Lot 19 » sans numéro de version.
