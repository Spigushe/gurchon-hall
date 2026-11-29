# Décisions : Lot 7, Parties et tournois

> Statut : clos, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 7, Parties et tournois
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 7 (P1 à P9 tranchés par l'utilisateur les 2026-10-28 et
2026-10-29, décisions A1 à A14 de l'architecte ; plan, justifications et livrables par
étape dans `docs/lots/07-parties/plan.md`, qui fait foi pour le détail) :

- Règles VEKN relues et codées (P1). §5 corrigé avant le code (étape A0) ; le
  multi-deck et ses contrôles sont dans le lot, pas seulement notés.
- Le suivi se fait du seul point de vue du joueur, sans points de tournoi (P7).
  On saisit ses VP, son GW, son siège et son classement final ; ni place à la table, ni
  TP, ni score des adversaires. Un adversaire est un nom (A13), avec un siège facultatif
  et, le cas échéant, un de mes decks prêté (P4, accepté en amicale comme en tournoi ;
  les contrôles de mono-deck et de finale ne regardent que ma ligne). Une table peut ne
  contenir que ma participation.
- **Le « Moi » existe toujours (A1)**, une partie le contient toujours (A2). Le
  `username` du compte lui sert de nom de départ ; `claim-legacy` le renomme avec le
  compte s'il porte encore l'ancien nom, et `manage_accounts.py check-me` liste les
  comptes sans « Moi » (`--fix` le crée).
- **La table d'une partie se remplace d'un bloc (A3)**, par `PUT` ou dans
  `game.update` : « l'état complet voulu, pas un delta » (Lot 3), et la seule façon de
  vérifier les règles de table sans état intermédiaire faux.
- Le GW est vérifié, pas écrasé (A4). Refusé sous 2 VP ou sans VP ; posé par le
  serveur quand il est certain, et alors un `false` est refusé ; sinon la déclaration
  fait foi. Seuil corrigé le 2026-11-02 (§5) : 2,5 VP à cinq et non 3, règle déduite du
  barème et éprouvée contre l'énumération de toutes les fins de partie. Hors ligne, le
  client coche le GW certain et le verrouille (A14), seul endroit où il empêche une
  saisie que le serveur refuserait ; partout ailleurs il suggère, et le serveur tranche.
- **Ronde et tournoi se tiennent (A6)** par CHECK et index partiels ; pas de contrôle
  de la date d'une partie contre celles du tournoi (instant UTC contre date locale).
- **Un deck joué n'a pas à être actif ni légal (A8)** ; seul un deck supprimé est refusé,
  aussi en prêt. Une partie ne consomme ni ne réserve aucun exemplaire.
- Suppressions (A9). Partie physique, table comprise ; tournoi, lieu ou joueur
  encore référencé refusé (409) ; « Moi » jamais. Pas de suppression logique.
- Multi-deck (A11). `event_tier` interdit le multi aux trois niveaux de championnat
  (422 sur l'état fusionné). `final_deck_rule` : en choix libre, le deck de finale est
  un deck des préliminaires ; en meilleur deck, celui de la meilleure ronde par GW puis
  VP, tous les decks à égalité étant admis faute de TP. Une saisie incomplète ne fait
  jamais refuser (ronde sans deck ou sans VP). Le contrôle est donc plus permissif que
  le règlement, jamais plus strict, et il se rejoue à chaque écriture qui peut le
  rompre ; un refus nomme le deck attendu.
- Bilan et classement (A12). Bilan des préliminaires en GW puis VP, rondes jouées,
  VP et GW de finale, calculé par le serveur et recalculé hors ligne, marqué provisoire.
  Classement saisi : au plus le nombre de joueurs, de 1 à 5 en finale (le règlement met
  les finalistes battus deuxièmes ex aequo, mais beaucoup d'organisateurs publient un
  ordre complet), 1 avec un GW en finale.
- **Nombre de joueurs d'un tournoi saisi et corrigeable (P6)**, facultatif à la
  création ; la finale facultative sous 8 joueurs reste une information.
- Upsert par nom par `/sync` (P5). `player.create` et `venue.create` lient leur
  `client_ref` à la ressource existante quand le nom (rogné, comparé par `fold_text`)
  existe déjà, sans rien modifier : deux saisies de « Marc » hors ligne ne laissent pas
  toutes les parties qui le désignent sans résolution. En ligne, `POST /joueurs` et
  `POST /lieux` gardent leur 409.
- **Le journal apprend quatre identifiants (A10)**, sur le patron de `deck_id` ; la
  résolution d'une `client_ref` vérifie le genre, et une référence du mauvais genre est
  `unresolved_client_ref`. Côté client, `RefBinding` du cœur générique reste
  `ref → id` et c'est l'adaptateur `vtes/` qui lit l'identifiant selon le genre :
  aucune ligne de `core/` ne nomme une partie ni un tournoi (portage Barrin, Lot 10).
- **Identifiants jamais réattribués (R11)**, décidé le 2026-10-29 après un défaut
  trouvé à la relecture de B3 (`player.update` par la référence d'un joueur supprimé
  renommait le suivant). Révision nouvelle plutôt qu'amendement de R10, déjà poussée.
- **Dexie version 5** : quatre magasins ajoutés (`players`, `venues`, `tournaments`,
  `games`, la table d'une partie rangée dans sa ligne), sans changement de clé, donc
  sans perte. Un objet créé hors ligne garde sa clé `ref:<uuid>` après
  synchronisation, `id:<n>` s'y ajoutant comme alias.
- Écrans (P2, P3, P8). Handoff Claude Design (`docs/lots/07-parties/handoff/LOT7.md`) ;
  cinquième onglet **Parties** entre Decks et Chercher, sélecteur « Parties |
  Tournois », carnet atteint depuis Parties, raccourci « Nouvelle partie » et carte
  « Tournoi en cours » dans l'Atelier, raccourcis bureau `N`, `E`, `T`, `R`, `F` et
  `G P`. Écarts au handoff : champ de recherche de la barre haute toujours masqué
  (lot Chercher) ; « Enregistrer » le classement actif dès que la place est saisie,
  et non « quand le tournoi est fini », notion définie nulle part.
- **Ordre des lots suivants (P9)** : Lot 7, puis Chercher, puis Lot 8, pour que les
  vraies parties s'accumulent avant l'analyse (`docs/roadmap.md`).
- **Démarrage refusé contre une base en retard** (2026-11-02, après l'étape E) :
  l'API compare `alembic_version` à la tête des scripts et refuse de démarrer à
  l'écart, plutôt que de répondre puis d'échouer en 500 sur une colonne absente
  (`backend/app/db/schema_check.py`, réglage `SCHEMA_REVISION_CHECK`).

Limites connues à la clôture du Lot 7 :

- Le GW se déclare. Sans les VP des adversaires, le serveur ne le vérifie qu'aux
  extrêmes : un GW à 2 VP à cinq, ou son absence, se croit sur parole, et une erreur
  peut fausser le meilleur deck en finale sans que rien ne le signale. Contrepartie
  assumée de P7.
- **Départage incomplet du meilleur deck** : sans TP, deux rondes à égalité de GW et de
  VP admettent leurs deux decks, là où le règlement en imposerait peut-être un.
- **Mono-deck sur deux appareils** : deux rondes saisies hors ligne avec deux decks
  différents font refuser le second lot au rejeu (la file fait foi, les invariants font
  loi) ; la correction se fait depuis l'écran Synchronisation.
- **Lectures de la pratique** : les tables des parties se relisent une par partie
  nouvelle ou modifiée et les tournois un par un à chaque rafraîchissement, si bien
  qu'un premier chargement d'un long carnet est lent ; compteurs du carnet et decks
  admis en finale ne suivent pas la file (`frontend/src/offline/README.md`).
- **Carte « Tournoi en cours »** : la dernière ronde se désigne par `played_at`, arrondi
  à la minute ; deux rondes saisies la même minute peuvent mal se départager. Sans
  effet en usage réel.
- **Descente de R10 bloquée** dès qu'une partie, un tournoi ou une opération du Lot 7
  existe ; c'est le cas de `backend/vtes.db` depuis le 2026-11-02.
- **Verrou global de `/sync`** : limite du Lot 6 inchangée, mais une soirée de club à
  plusieurs comptes sera sa première vraie sollicitation.
- **Tests de référence** : règles dans `backend/tests/test_vtes_rules_play.py`, routes
  dans `test_play_routes.py`, `/sync` dans `test_sync_lot7.py`, trous comblés à l'étape
  E dans `test_lot7_qa_gaps.py`, matrice d'autorisation à 49 opérations dans
  `test_lot6_authorization_matrix.py` ; scénario « au club sans réseau » aux deux
  largeurs dans `frontend/tests/e2e-real/club-sans-reseau.spec.ts`.
