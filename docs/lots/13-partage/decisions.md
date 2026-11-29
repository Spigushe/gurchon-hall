# Décisions : Lot 13, Partage (v1.2.0)

> Statut : clos le 2026-11-23, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 13, Partage (v1.2.0)
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 13 (P1 à P10 tranchées par l'utilisateur le 2026-11-20 à
l'étape A0, décisions A1 à A12 de conception, retours sur le preview le 2026-11-21 ;
plan, livraisons par étape et écarts dans `docs/lots/13-partage/plan.md`, qui fait foi
pour le détail ; pas de handoff, écrans validés sur captures) :

- Deux genres de lien (P1). Un vivant suit le deck à chaque lecture ; un figé a sa
  propre copie (`deck_share_card`), de la liste courante ou d'une version jouée. Un
  partage ne crée jamais de version du Lot 8, dont le bilan ne voit pas les liens.
- Ce qui est public (P2). Nom du deck sans discriminant, archétype, nom
  d'utilisateur (toujours, lu à la consultation) et composition carte × quantité ;
  les notes seulement sur case cochée. Jamais langue, extension, proxies, versions,
  parties ni rien de la collection.
- Jeton court, en clair (P3). Huit caractères de `[A-Za-z0-9_]` (63⁸, 47,8 bits),
  tirés par `secrets.choice`, sans repli de casse : le lien se recopie à la main et
  se retrouve depuis l'écran Compte. C'est la **limite de débit par IP** qui rend
  l'énumération vaine, plus la longueur du jeton.
- **En ligne seulement (P4)**, exception au §10 du même ordre que l'écran Compte. Un
  figé attend que la file n'ait plus d'opération sur le deck (« 2 modifications à
  synchroniser avant de figer la liste ») ; un vivant n'attend pas, ni un figé pris
  sur une version jouée.
- **La purge est le seul moyen de révoquer (P5)** : une sélection, les liens des decks
  supprimés, ou tout. La sélection, d'abord limitée aux decks non supprimés, prend tous
  les liens depuis le 2026-11-22 (retour de l'utilisateur sur le staging). Modifié ou archivé, un
  deck garde ses deux genres de lien ; supprimé, ses vivants tombent dans la même
  transaction (aussi par `/sync`) et ses figés restent, ce que la confirmation de
  suppression annonce.
- Page publique hors `AuthGate` (P6). `src/app/Root.tsx` intercepte `#/liste/…` :
  ni session, ni base IndexedDB, ni moteur de sync, un `GET` sans cookie. Franchir la
  frontière entre page publique et application recharge la page, plutôt que de
  démonter un runtime que rien ne sait défaire à froid. Le jeton vit dans le hash,
  donc ne part jamais au serveur de la PWA ni dans un `Referer`.
- **Dupliquer et Comparer (P7)** passent dans l'application par une intention à hash
  (`#/decks?action=dupliquer|comparer&liste=<jeton>`), première à survivre à l'écran
  de connexion ; gardée en mémoire du module jusqu'à la fermeture de la feuille.
  Dupliquer est l'import du Lot 9 sans appariement (tout en proxy, brouillon, aucun
  lien gardé). Comparer va de la liste partagée (départ) à mon deck (arrivée), sur
  `versionChanges` du Lot 8, en lecture seule.
- **Réviser (P8)** sur la forme de la revue de VDB : écarts signés et relatifs dans
  l'adresse (`?revision=100845=1;102366=-1`), sans compte ni écriture serveur. Les
  écarts restent marqués, si bien qu'une révision ne peut pas passer pour la liste de
  l'auteur ; un écart illisible ou une carte inconnue est ignoré et signalé.
- **Exports `TWD`, `JOL`, `LACKEY` (P9)**, vérifiés à l'octet près sur les exports
  réels de VDB, choix mémorisé par appareil. Deux écarts voulus sur le `TWD` (crypte
  par capacité décroissante puis nom, ligne `[Format]` absente) ; en-tête
  d'événement rempli pour une version jouée en tournoi ; `(G6)` seulement en `TEXT`
  et `TWD`, aucune fixture ne l'établissant ailleurs.
- **Art de l'extension (P10)** dans l'aperçu au survol du tableau et dans la feuille
  d'entrée, en ligne seulement, pas dans la liste mobile.
- **Export du compte en forme 2 (A5)** : les liens y figurent, jamais leur jeton.
- **Cache d'une minute (A4)** : une purge prend effet en une minute au plus chez qui
  avait déjà ouvert la page ; une liste ouverte dans la minute se lit même hors ligne.
- **Crypte, quatre colonnes alignées** (retour du 2026-11-21), dans tous les
  tableaux : cf. l'amendement à P5 du lot Affichage des decks.
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-lot13-cloture.txt`
  (768 littéraux statiques distincts, 674 à la clôture du Lot 12), aucun disparu.

Appliqué le 2026-11-22 (mise en service de la v1.2.0, étape F ; checklist et
relevés complets dans « Avancement de F » de `docs/lots/13-partage/plan.md`) :

- **Staging d'abord** : R16 appliquée sur `gurchon-staging.spigushe.com`, liens
  vivant et figé ouverts dans une fenêtre privée, trois purges, Réviser, Dupliquer et
  Comparer, art de l'extension parcourus ; « Application 1.2.0 · Serveur 1.2.0 ».
- Deux retours sur le staging. La purge d'une sélection ne proposait aucune case
  pour les liens des decks supprimés, et « Purger la sélection » inactif avait l'air
  actif (`.btn-danger-text` sans style `:disabled`) : P5 amendée, une case sur tous
  les liens, correctif fusionné par la PR #70, sans route, migration ni type `/sync`,
  staging repassé. Un deck qui semblait dupliqué après « Annuler » n'a pas été
  reproduit contre un vrai back ni retrouvé dans la base du staging ; deux tests
  vitest le figent.
- **R16 essayée sur une copie de la production** (sauvegarde d'avant le déploiement
  de la v1.1.1, `compare_db.py`) : les 28 tables existantes identiques ligne à ligne
  (11 decks, 387 lignes, 2 comptes, 414 opérations au journal), `integrity_check` à
  `ok`, `foreign_key_check` vide ; sur une seconde copie, 22 liens créés et lus sans
  cookie, descente refusée.
- **Tag `v1.2.0` sur `2b26ab1`**, release complète « On the Qui Vive v1.2.0 »,
  `--tags backend` puis `--tags frontend` ; sauvegarde d'avant déploiement présente
  et recopiée sur le poste. R16 est la deuxième révision appliquée en production.
- **Sur le téléphone**, depuis la v1.1.1 avec une saisie en file : le bandeau du mode
  `prompt` attend la file puis propose la mise à jour, première vérification en
  production (limite du Lot 12) ; saisie rejouée sans refus ni perte, base IndexedDB
  en place, ouverture en mode avion, pied « Application 1.2.0 · Serveur 1.2.0 ».
- **Sans compte, en HTTPS** : un vivant et un figé s'ouvrent avec la bonne liste, le
  vivant suit le deck et le figé non ; « Copier le lien » écrit dans le
  presse-papiers ; une purge fait tomber le lien, la suppression du deck fait tomber
  le vivant et garde le figé ; une révision s'ouvre par son adresse sur un autre
  appareil ; un second compte duplique la liste et la compare à un de ses decks.
- **Le reste du critère de fin** : les quatre formats recollés dans VDB retrouvent la
  même liste ; art de l'extension en ligne, pictogramme hors ligne ; sur le VPS,
  `/listes/zzzzzzzz` en 404 sans `Set-Cookie`, et `journalctl` ne porte que le
  gabarit `/listes/{token}`, jamais le jeton.

Limites connues à la clôture du Lot 13 :

- **Journaux de nginx** : l'hôte de l'API y écrit le chemin complet, donc les jetons
  (`/listes/<jeton>`) ; ceux de l'API n'ont que le gabarit. Acceptable sur un VPS que
  seul l'utilisateur administre (`docs/reference/deploiement.md`).
- **Une révision ne se purge pas** : elle tombe avec sa liste d'origine.
- **Un vampire réimprimé ajouté par une révision s'exporte sans groupe** :
  `reprinted_card_ids` vient de la liste d'origine.
- **Teardown e2e sous Windows** : la base éphémère peut rester verrouillée un instant
  après l'arrêt du back (`EPERM` sur `rmSync`), et un worker Playwright peut tomber
  (`0xC0000409`) ; relevés une fois chacun le 2026-11-21, verts à la relance.
- **Instabilités vitest sous charge** (`search`, `games`, `tournaments`, `gamesLot8`,
  `decks`), de même nature qu'aux Lots 5c et 6, jamais reproduites seules.
- **Tests de référence** : `backend/tests/test_lot13_shares.py`,
  `test_lot13_contract.py`, section « Lot 13 » de `test_migrations.py` ; côté client
  `tests/unit/features/share/`, `exportVdbFormats.test.ts`, `stockArt.test.tsx`,
  `tests/unit/ui/shares.test.tsx` et `listIntents.test.tsx` ; e2e `lot13-liste-publique`,
  `lot13-revision`, `lot13-dupliquer-comparer` et `lot13-cycle-de-vie` aux deux
  largeurs contre le vrai back.
