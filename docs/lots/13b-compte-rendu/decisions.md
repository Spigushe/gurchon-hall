# Décisions : Compte-rendu de tournoi (v1.2.1)

> Statut : clos le 2026-11-27, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Compte-rendu de tournoi (v1.2.1)
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le lot Compte-rendu (P1 à P12 tranchées par l'utilisateur le
2026-11-23 à l'étape A0, handoff d'impression reçu le même jour ; plan et écarts dans
`docs/lots/13b-compte-rendu/plan.md`, qui fait foi pour le détail, handoff dans
`docs/lots/13b-compte-rendu/handoff/COMPTE-RENDU.md`) :

- Une trame fixe, modifiée par les notes (P1, P2). Le compte-rendu n'a aucun
  texte propre : il met en forme le tournoi, ses parties et leurs notes, qu'on édite
  sur place depuis l'aperçu (`tournament.update`, `game.update`). Les notes restent du
  texte brut, sauts de ligne gardés.
- Le serveur fige (P5, P6). « Mettre à jour » met en file un `tournament.update`
  portant `report: {action: "update"}` ; le serveur construit l'instantané depuis la
  base à l'application, dans l'ordre de la file, et ne coupe une version que s'il
  diffère de la dernière. Amendement de A1 : pas de type `/sync` nouveau, qui aurait
  obligé R17 à recréer `sync_operation` en production. Une version coupée avance
  `tournament.updated_at` pour que le miroir relise le tournoi.
- Aperçu hors ligne. `buildPreview` construit le même instantané depuis le
  miroir ; une partie en file y prend la liste courante du deck. La comparaison avec
  la dernière version (`sameSnapshot`) n'est qu'une estimation hors ligne.
- **Notes sur les adversaires au choix (P4)**, dans les options du compte-rendu,
  faux par défaut ; l'option voyage avec la demande de mise à jour, donc se règle
  hors ligne. Lieu public sans ses notes ; noms des adversaires toujours publics.
- Lien (P8, P9). Un seul par compte-rendu, au jeton du Lot 13, créé en ligne
  après une première version, purgé depuis le compte-rendu ou « Comptes-rendus
  partagés » de l'écran Compte. Versions antérieures montrées seulement si
  l'auteur l'autorise, choisies dans la page : jamais de `?v=` dans une adresse.
- Suppression (P10). Un tournoi ne se supprime pas tant qu'il a un compte-rendu
  (409, `conflict` par `/sync`) ; `report: {action: "delete"}` le supprime.
- PDF par l'impression (P6, P11, P12). Deux blocs frères : la trame d'écran
  (`.cr-screen`, `ReportView`, celle qu'on lit et partage dans l'application) et la
  page imprimée (`.cr-print`, `ReportPrint`, trame A « Fiche » du handoff,
  `features/report/reportPrint.css`). Le pied (tournoi, version, date, site,
  « Page n / N ») et le bandeau d'un aperçu ou d'une version antérieure passent par
  une règle `@page` écrite par le composant. Libellés du handoff, aussi à l'écran :
  dates en capitale avec « 1er », scores sans « pas de GW ».
- **Dexie version 8** : magasin `reportVersions` (clé `<tournoi>:<numéro>`), ajouté
  sans changement de clé ; `TournamentRow.report` lu dans le détail du tournoi.
- **Export du compte en forme 3** : les comptes-rendus et leurs versions, sans jeton.
- **`data-testid`** : référence de clôture
  `docs/qa-baselines/testids-compte-rendu-cloture.txt` (825 littéraux statiques
  distincts, 768 à la clôture du Lot 13), aucun disparu.
- **Livraison** : décision de l'utilisateur du 2026-11-23, la v1.2.1 reprend tous les
  changements de la branche `issue71-compte-rendu` (image au survol, ordre des types
  de VDB, compte-rendu), au lieu d'une v1.2.1 corrective suivie d'une v1.3. La PR
  Dependabot #64 (`@types/node` 22 → 26) y est entrée aussi, sans effet à l'exécution
  (le VPS et la CI restent en Node 22).
- **Issue #71, retour du 2026-11-26** : au téléphone, toucher n'importe où sur la
  ligne d'une liste partagée ouvre l'image, sauf un contrôle et, en révision, la
  quantité (`wholeRow` de `CardNamePreview`, `cardRowTrigger.ts`) ; un clic de souris
  sur la ligne ne fait rien.
- **Scénarios d'écriture sur le staging seulement** (consigne de l'utilisateur du
  2026-11-26, pour toute mise en service à venir) : créer, couper, partager ou purger
  pour vérifier se fait sur `gurchon-staging.spigushe.com`. En production, la
  checklist s'en tient aux relevés en lecture seule (`/health`, jeton inconnu,
  journaux, pied de page) et aux saisies réelles de l'utilisateur, comme la saisie
  laissée en file pour le bandeau de mise à jour (`docs/reference/deploiement.md`).

Appliqué le 2026-11-26 (mise en service de la v1.2.1, étape F ; checklist et
relevés complets dans « Avancement de F » de `docs/lots/13b-compte-rendu/plan.md`) :

- **Préparation** : versions à 1.2.1, contrat réexporté (seule sa version change),
  sept e2e restés en retard sur le lot remis d'accord (Dexie version 8, export en
  forme 3, toucher de l'issue #71) ; vérification à l'œil des écrans et de
  l'impression faite par l'utilisateur sur `run.ps1 preview`, aux deux largeurs.
- **Staging d'abord** : R17 appliquée ; tournoi de test, v1 puis v2 après une note
  modifiée, pas de v3 sans changement ; lien ouvert sans compte, versions
  antérieures montrées selon le réglage, sans `?v=` ; deux purges ; suppression du
  tournoi refusée tant qu'il a un compte-rendu ; aperçu de carte de l'issue #71 aux
  deux largeurs ; puis, après la mise en production, notes modifiées et mise à jour
  demandée en mode avion, version coupée au retour du réseau avec les bonnes listes,
  et impression en PDF sur Chrome Android et Chrome Windows, depuis l'application et
  depuis la page publique.
- **R17 essayée sur une copie de la production** (sauvegarde de la nuit du
  2026-11-25, `compare_db.py`) : les 30 tables existantes identiques ligne à ligne
  (11 decks, 387 lignes, 2 comptes, 1 lien, 417 opérations au journal, aucun
  tournoi), `integrity_check` à `ok`, `foreign_key_check` vide ; sur une seconde
  copie, jetée ensuite, un compte jetable coupe une version, la lit sans cookie, et
  la descente est refusée.
- **Tag `v1.2.1` sur `a9573ea`** (fusion de la PR #74), release complète,
  `--tags backend` puis `--tags frontend` ; sauvegarde d'avant déploiement présente
  et recopiée sur le poste ; base de production intacte. R17 est la troisième
  révision appliquée en production.
- **Sur le téléphone**, depuis la v1.2.0 avec une saisie en file : le bandeau attend
  la file puis propose la mise à jour, saisie rejouée sans refus ni perte, base
  IndexedDB montée en version 8, ouverture en mode avion, pied « Application 1.2.1 ·
  Serveur 1.2.1 ».
- **Depuis le poste** : `/health` à `1.2.1`, `/comptes-rendus/zzzzzzzz` en 404
  « Compte-rendu introuvable. » sans `Set-Cookie`.

Limites connues à la clôture du lot Compte-rendu :

- **Les notes sur un adversaire ne se saisissent nulle part** (*soldée en v1.2.2*,
  champ « Note » par ligne de la table) : aucun écran n'écrit
  `participation.notes` depuis le Lot 7 (le formulaire de partie garde celles qui
  existent et crée chaque ligne sans note). L'option « Inclure les notes sur les
  adversaires » marche, mais n'a rien à publier. Un champ « Note » par ligne de la
  table est prévu en v1.2.2 (décision de l'utilisateur du 2026-11-26).
- **Jamais utilisé en production** : la production n'avait aucun tournoi au
  déploiement ; le parcours réel se vérifiera au premier tournoi saisi.
- **L'aperçu hors ligne est une estimation** : `buildPreview` et `build_snapshot`
  n'ont pas de table de cas commune, et « rien n'a changé » se juge sur le miroir ;
  le serveur seul décide qu'une version se coupe.
- **Une version désigne les versions de decklist du Lot 8** : après « Figer sur la
  liste actuelle », il faut « Mettre à jour » le compte-rendu pour voir la nouvelle
  liste.
- **Écarts de la trame** : « +F » au format dès qu'une finale figure au compte-rendu
  (l'outil ignore une finale que je n'ai pas jouée) ; nom libre d'un deck à la table
  entre guillemets, même pour un de mes decks prêté.
- **Impression vérifiée sur Chrome seulement** (Android et Windows) ; Safari sur iOS
  passe par le partage et n'a pas été essayé.
- **Journaux de nginx** : comme pour les listes du Lot 13, le chemin complet
  `/comptes-rendus/<jeton>` y figure ; ceux de l'API n'ont que le gabarit.
- **Instabilité vitest sous charge** (`decks.test.tsx`, un échec en un passage,
  vert seul), de même nature qu'aux lots précédents.
- **Tests de référence** : `backend/tests/test_tournament_reports.py`, section R17
  de `test_migrations.py`, matrice d'autorisation ; côté client
  `tests/unit/features/report/`, `CardNamePreview.test.tsx` ; e2e `compte-rendu`
  et `issue71-apercu-carte` aux deux largeurs contre le vrai back.
