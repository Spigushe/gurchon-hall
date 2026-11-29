# Lot 13c, Retours d'usage (v1.2.2) : plan d'implémentation

> Statut : livré, v1.2.2 en production depuis le 2026-11-28 ; issues #72 et #73 fermées le même jour
> Lot : v1.2.2, Retours d'usage
> Voir aussi : [../13b-compte-rendu/plan.md](../13b-compte-rendu/plan.md), [handoff/COMPTE-RENDU-ECRAN.md](handoff/COMPTE-RENDU-ECRAN.md)

Statut : **ouvert le 2026-11-27** sur la branche `issues72-73-notes-adversaire`,
partie de `main` à `681b844` (v1.2.1 en production depuis le 2026-11-26, lot
Compte-rendu clos le 2026-11-27). Contenu arrêté par l'utilisateur le
2026-11-26 ; les PR Dependabot ouvertes y sont entrées d'abord (étape 0, faite le 2026-11-27), P1
à P3 tranchées par l'utilisateur le même jour (A0), **B livrée le 2026-11-27**
(cf. « Livré le 2026-11-27 ») ; ajout du même jour (écran du compte-rendu, nom
à afficher) livré en B4 à B6 ; **C verte le 2026-11-27** (cf. « Étape C,
passe complète »), D faite, F à venir. La forme suit
`docs/lots/13b-compte-rendu/plan.md`, en plus court : la version ne touche au modèle
et au contrat que par une case du compte-rendu (A8).

Après la v1.2.2 vient la v2.0.0 du Lot 14 (Inventaires), sans v1.3.0
(décision du 2026-11-26).

## Portée

Trois retours d'usage, front seul sauf une case du compte-rendu (A8) :

1. **Issue #72**, légalité d'un deck : plus aucun recalcul manuel, une étiquette
   réduite à « Légal » ou « Illégal », les motifs au survol (bureau) ou au
   toucher (téléphone).
2. **Issue #73**, verser un produit : une liste déroulante de tous les produits à
   la place de la recherche à deux caractères.
3. **Notes de table** : un champ « Note » par ligne de la table dans le
   formulaire de partie, la mienne comprise (P2). Sans lui, la case « Inclure les notes sur les
   adversaires » du compte-rendu (v1.2.1) n'a rien à publier (limite connue à la
   clôture du lot Compte-rendu).

Ni route, ni type d'opération `/sync`, ni version Dexie. Une seule révision,
R18, pour la case « Inclure mes notes de table » du compte-rendu (A8,
amendement du 2026-11-27) : une colonne sur `tournament_report` et un champ
facultatif dans le contrat. Sans elle, tout le reste serait front seul.

La branche embarque aussi les mises à jour de dépendances ouvertes par
Dependabot (étape 0), pour qu'une seule passe de tests, à l'étape C, valide
ensemble les bumps et les trois changements, et que la mise en service les
livre d'un coup au lieu de rouvrir F pour eux.

## Ce qui existe

### Légalité

`useDeckLegality(deckId, online, version, refreshToken)`
(`frontend/src/features/decks/useDeckLegality.ts`) lit
`GET /decks/{id}/legalite`. Les appelants passent tous
`version = deck.pending ? "pending" : "synced"` : la lecture se relance au
montage, au retour du réseau et à chaque passage de « en attente » à
« synchronisé ». `refreshToken` sert au recalcul manuel.

Quatre affichages s'en servent :

- `DeckLegalityTag`, aperçu bureau de `#/decks` : « Légal », ou « Illégal ·
  bibliothèque 56/60 » (`illegalReason`, premier motif) ;
- `DeckLegalityBadge`, en-tête du deckbuilder bureau : même libellé, dans un
  bouton qui recalcule au clic, raccourci `R`, infobulle au survol ou au focus
  (`DeckLegalityDetails` : motifs, cartes bannies, alertes, avertissement de
  version) ;
- `DeckLegalityPanel`, détail d'un deck au téléphone : bloc « Deck légal » /
  « Deck illégal », comptes, groupes, cartes bannies, motifs, lien
  « recalculer », et « Recalculer le verdict » sur une erreur ;
- `HomeDeckTableRow`, tableau « Joués » de l'Atelier bureau : déjà « Légal » /
  « Illégal », sans bouton.

À part, `versionLegalityTag` (`features/games/tournamentDecksModel.ts`) donne la
pastille d'une version jouée dans « Decks joués » d'un tournoi : « Légal le
24 octobre », « Illégal le 24 octobre · 1 carte bannie », motifs en infobulle.
Elle n'a jamais eu de recalcul.

Une limite de la relecture automatique, aujourd'hui masquée par le bouton : un
deck modifié depuis un autre appareil arrive par le rafraîchissement du miroir
sans jamais passer par « en attente », si bien que le verdict affiché reste
celui d'avant tant que l'écran n'est pas remonté.

### Produits

`BundleDeposit` (`features/stock/BundleDeposit.tsx`) cherche par
`GET /bundles?q=…` à partir de deux caractères, montre vingt résultats, puis une
ligne « Produit choisi » avec « Changer ». `GET /bundles` sans `q` rend tous les
produits d'un coup, sans pagination (115 sur la base de développement), et
`BundleRead` porte `card_set_id`, `code`, `name`, `size` et `release_date`. Les
extensions sont au miroir (`cardSets`, `useLocalCardSets`), donc lisibles hors
ligne. Le versement passe par la file, la liste des produits demande le réseau.

### Notes de participation

Le serveur accepte `participation.notes` sur chaque ligne depuis le Lot 7, sans
borne. `buildParticipations` (`features/games/gameFormModel.ts`) envoie déjà
`opponent.notes` et `meNotes`, et le formulaire reprend celles qui existent ;
mais `OpponentsSection` crée chaque ligne à `notes: null` et aucun champ ne les
saisit. Au compte-rendu, `build_snapshot` ne copie les notes d'un adversaire que
si `include_opponent_notes` est coché, et `ReportView` ne montre jamais la note
de ma propre ligne (`!seat.is_me`).

## Points tranchés (P)

Tranchés par l'utilisateur le 2026-11-27 (A0) : P1 et P3 comme recommandé, P2
contre la recommandation. Le texte d'origine est gardé, la décision suit
chaque point.

**P1. La pastille d'une version jouée dans « Decks joués ».** L'issue #72 vise
la légalité d'un deck ; la pastille d'une version porte une date qui compte
(légalité au jour du tournoi). Recommandation : « Légal le 24 octobre » /
« Illégal le 24 octobre », le motif passant dans l'infobulle qui existe déjà,
pour une seule règle d'étiquette dans toute l'application. Autre choix : ne pas
y toucher.
*Tranché : comme recommandé.*

**P2. Une note sur ma propre ligne.** `meNotes` existe mais le compte-rendu ne
l'affiche pas, et la partie a déjà son champ « Notes ». Recommandation : pas de
champ pour ma ligne ; le formulaire continue de reprendre une note existante
telle quelle. Autre choix : un champ « Note » sur ma ligne aussi, et alors
décider si le compte-rendu la montre.
*Tranché : un champ sur ma ligne aussi.* Il sert à décrire ce qui me concerne
seul, comme le tirage de départ, là où les notes de la partie racontent son
déroulé, ses dynamiques, les erreurs. Le compte-rendu la montre (A8).

**P3. Éditer une note d'adversaire depuis l'aperçu du compte-rendu.** L'aperçu
édite sur place les notes du tournoi et des parties. Recommandation : non pour
cette version, le formulaire de partie suffit ; la case « Inclure les notes sur
les adversaires » reçoit une aide qui dit où elles se saisissent. Autre choix :
une édition sur place par siège, qui passerait par un `game.update` de la table
entière.
*Tranché : comme recommandé*, et valable aussi pour la note de ma ligne.

## Décisions de conception (A)

**A1. Relecture automatique, sans jeton de recalcul.** `useDeckLegality` perd
`refreshToken`. Sa `version` devient une empreinte du deck tel que le miroir le
connaît, calculée par une fonction pure (`deckLegalityVersion`) : état en
attente, statut, et la liste carte × quantité totale triée. Un deck modifié sur
un autre appareil relance donc la lecture dès que le miroir le reflète, ce qui
ferme la limite décrite plus haut. Les écrans ont déjà les lignes en main
(`useLocalDeckCards` dans le deckbuilder, `useLocalDeckCardsByDeck` dans la
liste et l'Atelier). Reste sans relecture un changement du catalogue seul (une
carte bannie entre deux imports) : il apparaît au prochain montage de l'écran,
limite acceptée.

**A2. Étiquette.** `legalityTag` rend « Légal » ou « Illégal », sans motif. Les
états sans verdict gardent leur libellé (« Verdict en attente », « Légalité hors
ligne », « Légalité… », « Légalité indisponible ») : ce ne sont pas des
verdicts. Après P1, `versionLegalityTag` rend « Légal le 24 octobre » /
« Illégal le 24 octobre » et garde son infobulle de motifs (`issues`) ;
`illegalReason` n'a plus d'appelant et disparaît avec ses cas de test.

**A3. Une seule pastille aux deux largeurs.** `DeckLegalityBadge` devient le
composant de la légalité d'un deck partout où le détail se lit : en-tête du
deckbuilder bureau, et en-tête du détail mobile à la place de
`DeckLegalityPanel`, qui disparaît. La pastille reste un `<button>` : au bureau,
le détail s'ouvre au survol et au focus comme aujourd'hui ; au toucher, un appui
l'ouvre et le referme (`aria-expanded`), déplié sous l'en-tête plutôt qu'en
infobulle flottante, que le téléphone n'a pas la place de tenir. Le clic ne
recalcule plus rien. Le détail est `DeckLegalityDetails` aux deux largeurs ; son
titre porte les effectifs (crypte, bibliothèque) et la date du verdict, les
groupes s'y ajoutent. La liste des faits du panneau mobile n'est pas reprise
ligne à ligne : les comptes sont aussi dans les en-têtes de `DeckTables`.
Dans l'aperçu bureau de `#/decks`, `DeckLegalityTag` n'est qu'un libellé, sans
détail : il cède la place à la même pastille, pour que les motifs s'y lisent
aussi au survol. `DeckLegalityTag` disparaît s'il n'a plus d'appelant.

**A4. Erreur de lecture.** Pas de bouton : le détail dit « Verdict
indisponible : (motif de l'échec). Modifiez le deck pour relancer le calcul. » La lecture
se relance aussi d'elle-même au retour du réseau.

**A5. Raccourci `R` retiré** du deckbuilder bureau, et donc de la légende `?`,
qui lit le registre des raccourcis montés.

**A6. Liste des produits.** À l'ouverture de la feuille, en ligne, un seul
`GET /bundles` sans `q`, relancé au retour du réseau tant qu'il n'a pas abouti.
Une fonction pure, `groupBundles(bundles, cardSets)`
(`features/stock/bundleOptions.ts`), range les produits par extension : un
`<optgroup>` par extension, au nom complet (`full_name`, à défaut
l'abréviation), les extensions de la plus récente à la plus ancienne (sans date
en dernier, puis par abréviation), et dans chacune les produits par date
décroissante puis par nom replié. L'option affiche le libellé actuel
(`bundleLabel`) suivi du nombre de cartes. Un `<select>` natif, première option
« Choisir un produit… » ; la ligne « Produit choisi » et « Changer »
disparaissent, le `<select>` montrant le choix. Hors ligne, le `<select>` est
désactivé avec l'aide qui existe (`bundle-offline-hint`) ; une erreur de lecture
garde « Les produits n'ont pas pu être chargés. » Après un versement, le
`<select>` revient à « Choisir un produit… », comme aujourd'hui.

**A7. Note par ligne de la table.** Dans `OpponentRow`, sous le bloc du deck
adverse, un champ « Note » (zone de texte de deux lignes, facultatif), aux deux
largeurs. Ma ligne reçoit le même champ dans le bloc de ma participation (deck,
siège, VP), lié à `meNotes`, avec une aide qui le distingue des notes de la
partie : « Ce qui ne concerne que vous, comme votre tirage de départ. Le
déroulé de la partie va dans ses notes. » Le brouillon garde le texte tel quel ; à l'envoi, une note vide une
fois rognée part en `null`, comme les notes de la partie. Une note seule ne rend
pas valide une ligne sans joueur (`isEmptyUnnamed` inchangé, le serveur la
refuserait) ; le message d'erreur existant le dit déjà. Aucun changement de
`buildParticipations` ni de `participationsOf`, qui portent déjà les notes ;
seule la normalisation au rognage s'ajoute, avec ses cas de test. Au
compte-rendu, l'aide de la case « Inclure les notes sur les adversaires » dit
qu'elles se saisissent dans le formulaire de partie (P3).

**A8. Ma note au compte-rendu, derrière une case pré-cochée.** Amendée le
2026-11-27 par l'utilisateur : d'abord publiée sans condition, elle passe
derrière une case « Inclure mes notes de table », cochée par défaut, à côté de
« Inclure les notes sur les adversaires » dans les options du compte-rendu.

Aujourd'hui, l'instantané porte déjà ma note sans condition, des deux côtés
(`_seat` côté serveur, `buildPreview` côté client : `is_me or
include_opponent_notes`) ; seuls les deux rendus la cachent. Le serveur
construisant l'instantané, le réglage doit vivre chez lui, comme
`include_opponent_notes` :

- **R18**, dix-huitième révision : `ADD COLUMN include_my_notes BOOLEAN NOT
  NULL DEFAULT 1` sur `tournament_report`, sur le patron de R12, R14 et R15,
  sans recréer la table ni convertir de données ; montée hors ligne. La
  descente refuse de tourner dès qu'un compte-rendu a la case décochée, seule
  valeur qu'elle perdrait, et ne se rend donc pas hors ligne (comme R14).
  Modèle : `default=True, server_default=true()`.
- **Contrat** : `include_my_notes: bool | None` dans
  `TournamentReportRequest` (avec `update` seulement, omis = inchangé, vrai à
  la création), obligatoire dans `TournamentReportRead` et dans le
  compte-rendu de l'export du compte (champ ajouté : `format_version` reste à
  3, selon la règle de `account_export.py`). Toujours 70 opérations sur 45
  chemins.
- **`/sync`** : aucun type nouveau ; le champ, facultatif dans
  `tournament.update`, laisse une opération écrite avant la v1.2.2 se rejouer
  avec la même empreinte (`exclude_unset`), comme au Lot 8.
- **Serveur** : `build_snapshot` reçoit les deux réglages, et `_seat` garde ma
  note si `include_my_notes`, celle d'un adversaire si
  `include_opponent_notes`. La forme de l'instantané ne change pas
  (`REPORT_FORMAT_VERSION` reste à 1) : case cochée, il est identique à
  aujourd'hui, si bien que la v1.2.2 ne fait couper aucune version d'elle-même.
- **Client** : `TournamentRow.report.includeMyNotes`, non indexé donc sans
  version Dexie, lu comme vrai s'il manque (ligne lue avant la mise à jour) ;
  `buildPreview` suit la même règle que le serveur. La case voyage avec la
  demande de mise à jour, comme l'autre, et se règle donc hors ligne.
- **Rendus** : `ReportView` affiche ma note sous ma ligne (retrait de
  `!seat.is_me`), `printModel` lui donne un libellé dans la page imprimée,
  comme celle d'un adversaire. Ils montrent ce que l'instantané contient, sans
  relire le réglage.

Une version figée avant un changement de la case garde ce qu'elle contenait :
décocher puis « Mettre à jour » coupe une version sans ma note, la précédente
la garde.

## Étapes

**Étape 0. Mises à jour Dependabot**, avant toute ligne de code. Les PR
ouvertes au 2026-11-27 entrent dans la branche par un `git merge --no-ff` de
leur tête (`origin/<branche>`), sans cherry-pick, pour que GitHub marque chaque
PR comme fusionnée quand la branche arrivera sur `main`. Toutes trois partent de
`a9573ea`, portent un commit chacune et touchent des fichiers distincts : aucun
conflit attendu (vérifié par `git merge-tree` pour la plus lourde).

| PR | Branche | Contenu | CI de la PR |
| --- | --- | --- | --- |
| #75 | `dependabot/github_actions/github-actions-ab053d56de` | `astral-sh/setup-uv` 10.3.3 → 10.4.0 (`.github/workflows/ci.yml`) | verte |
| #76 | `dependabot/npm_and_yarn/frontend/frontend-929f08b76d` | `@testing-library/jest-dom` 7.0.1 → **8.0.0** (majeure), `@vitest/coverage-v8` et `vitest` 5.1.0 → 5.1.1, `typescript-eslint` 8.73.0 → 8.74.0 | verte |
| #77 | `dependabot/uv/backend/backend-f691e3fcab` | `fastapi` 0.163.1 → 0.165.0, `pydantic` 2.14.3 → 2.14.4, `ruff` 0.17.5 → 0.17.6, `coverage` 7.17.3 → 7.17.5 (`backend/uv.lock`) | backend verte ; job frontend rouge sur un seul test de `decks.test.tsx` (« borne le nombre de proxies à convertir… »), instabilité sous charge déjà connue, sans lien avec un `uv.lock` |

Pas de passe de tests dédiée : chaque PR a déjà sa CI, et la passe complète de
l'étape C couvre les bumps avec le reste. On se contente, après les trois
fusions, de `scripts/run.ps1 install`, puis de `uv run ruff check .`,
`npm run lint` et `npx tsc --noEmit -p tsconfig.app.json`, qui disent en une
minute si un bump casse la compilation. Deux points à surveiller à l'étape C :
la majeure de `jest-dom` (matchers renommés ou retirés) et `fastapi` 0.165, dont
l'export du contrat doit rester identique (`export_openapi.py --check`). Une PR
Dependabot ouverte d'ici l'étape D suit le même chemin ; après D, elle attend la
version suivante. Les deux branches distantes restées sans PR ouverte
(`backend-4165b9db5d`, PR #61 fermée ; `frontend-ad441a7b4e`, PR #64 fusionnée)
ne sont pas reprises.

**A0.** Trancher P1 à P3, amender A2, A3 et A7 en conséquence. *Fait le
2026-11-27 : A2 et A7 amendées, A8 ajoutée.*

**B1. Légalité (#72)**, agent `frontend-react` : A1 à A5 ;
`useDeckLegality`, `legalityTagModel`, `DeckLegalityBadge`, `DeckLegalityTag`,
`DeckLegalityDetails`, `DeckDetailPage`, `HomePage`, et
`tournamentDecksModel` selon P1 ; suppression de `DeckLegalityPanel`.

**B2. Produits (#73)**, agent `frontend-react` : A6, `BundleDeposit` et
`bundleOptions.ts`.

**B3. Notes de table**, en trois temps :

- agent `architecte-contrat` : R18, modèle, `TournamentReportRequest`,
  `TournamentReportRead`, export du compte, contrat réexporté et client TS
  régénéré (A8) ;
- agent `backend-fastapi` : `build_snapshot`, `_seat`, application du réglage
  dans `tournament.update`, lecture et export ;
- agent `frontend-react` : A7 (`OpponentsSection`, `GameForm` pour ma ligne,
  `gameFormModel`) et la partie client de A8 (`operations.ts`, `refresh.ts`,
  `overlayPlay.ts`, `reportModel`, case et aide dans `TournamentReportPage`,
  `ReportView`, `printModel`).

B1, B2 et B3 sont indépendantes ; l'ordre B1, B2, B3 n'est qu'une proposition.
Dans B3, le contrat passe avant le back et le front.

**C. Tests**, agent `qa-tests`, seule passe complète de la version, bumps de
l'étape 0 compris :

- vitest : `deckLegalityVersion` et `legalityTag` (fonctions pures),
  `groupBundles` (tri des extensions, extension sans date, produit sans nom ni
  date), normalisation des notes ; `decks.test.tsx` réécrit sur les recalculs
  (plus de `legality-refresh` ni de `deck-legality-refresh`, relecture après une
  modification du deck, détail ouvert au toucher), tests de `BundleDeposit` et
  du formulaire de partie (note de ma ligne et des adversaires reprises à la
  modification) ; `ReportView` et `printModel` montrent ma note, et celle d'un
  adversaire seulement si la case est cochée ;
- pytest : `_seat` sur les quatre combinaisons des deux cases, réglage appliqué
  par `tournament.update` en ligne et par `/sync`, rejeu d'une opération sans
  le champ (même empreinte, case inchangée), lecture et export du compte, R18
  dans `test_migrations.py` (montée sur une base peuplée, valeur par défaut,
  descente refusée avec une case décochée), matrice d'autorisation inchangée ;
- e2e : `idempotence.spec.ts` choisit le produit dans le `<select>`
  (`BUNDLE_KIASYD`) ; `lot9.ts` lit toujours `deck-legality-tag` ; un scénario
  « note de ma ligne et note d'adversaire saisies hors ligne, case cochée,
  version coupée au retour du réseau qui les contient » s'ajoute à `compte-rendu`, aux deux largeurs contre le
  vrai back ;
- score CRAP sans fonction nouvelle au-dessus de 30 ni hausse ;
- recensement des `data-testid` : nouvelle référence
  `docs/qa-baselines/testids-v1.2.2-cloture.txt`. Disparitions attendues, à
  justifier : `legality-refresh`, `legality-panel`, `legality-verdict`,
  `legality-badge`, `legality-crypt`, `legality-library` (panneau mobile), et
  `deck-legality-refresh`, renommé `deck-legality-toggle` puisqu'il ne recalcule
  plus.

**D. Docs et version**, orchestrateur : versions à `1.2.2`
(`backend/pyproject.toml`, `frontend/package.json`, `backend/uv.lock` et
`frontend/package-lock.json` pour le paquet lui-même), contrat réexporté ;
CLAUDE.md (état actuel, une entrée « Tranchées pendant la v1.2.2 » dans `docs/lots/13c-retours-usage/decisions.md`, `docs/roadmap.md`,
dix-huit révisions au §6, champ du compte-rendu au §7) ;
README.

**F. Mise en service**, agent `devops-deploiement`, sur la checklist de
`docs/reference/deploiement.md` :

- staging d'abord, où se jouent tous les scénarios qui écrivent : deck modifié
  puis verdict relu sans clic, détail au toucher au téléphone, produit versé par
  la liste, notes de ma ligne et d'un adversaire saisies et publiées dans un
  compte-rendu, à l'écran et à l'impression ;
- R18 essayée d'abord sur une copie de la base servie (sauvegarde de la nuit,
  `compare_db.py`) : les 32 tables identiques ligne à ligne hors la colonne
  neuve, `integrity_check` à `ok`, `foreign_key_check` vide ; R18 sera la
  quatrième révision appliquée en production. La sauvegarde d'avant
  déploiement reste faite par le playbook et se recopie sur le poste
  (`ops/fetch_backups.sh`) ;
- au staging, ajouter : case décochée, version coupée sans ma note, la
  précédente qui la garde ;
- release complète v1.2.2, `--tags backend` puis `--tags frontend` (la version
  de l'API change aussi, pour que le pied de l'écran Compte dise
  « Application 1.2.2 · Serveur 1.2.2 ») ;
- en production, lecture seule et saisies réelles de l'utilisateur : `/health`
  à `1.2.2`, bandeau du mode `prompt` qui attend une saisie laissée en file,
  saisie rejouée sans refus ni perte, pied de page.

## Livré le 2026-11-27

B1, B2 et la partie A7 de B3 ont tourné en parallèle, puis le contrat de A8, puis sa
partie client. Versions passées à 1.2.2 et contrat réexporté avant C. Écarts et
précisions par rapport aux décisions :

- **A1** : `deckLegalityVersion` rend `null` tant que les lignes du deck ne sont pas
  lues, et `useDeckLegality` ne lit rien tant que la version est nulle : sans cela, le
  verdict se lisait deux fois au montage. Dans l'Atelier, `HomeDeckTableRow` lit les
  lignes par `useLocalDeckCards`, un abonnement par ligne comme `HomeDeckListItem`,
  plutôt que par `useLocalDeckCardsByDeck`.
- **A3** : au téléphone, le détail déplié reste un `role="tooltip"` (classe
  `legality-badge__tooltip--open`) ; dans l'aperçu de `#/decks`, le `<p>` qui
  entourait l'étiquette devient un `<div>`. `deck-legality-tag` est sur le libellé de
  la pastille aux deux largeurs, `data-legal` sur le bouton.
- **A6** : une extension absente du miroir se range en dernier, sous « Extension N » ;
  le `<select>` reste désactivé tant que la liste n'est pas lue ; l'aide hors ligne
  devient « La liste des produits demande une connexion. ».
- **A7** : une note vide une fois rognée n'est pas envoyée du tout (le serveur
  remplace la table entière, l'effet est celui d'un `null`) ; ma note est un
  sous-composant, `MyNoteField`, placé entre les VP et le GW ; chaque note d'adversaire
  porte un nom accessible « Note sur `<nom>` ».
- **A8, serveur** : R18 est `e6d2a4b8c1f5`. Les réglages passent par une petite
  fonction, `_apply_settings`, plutôt que par un `if` de plus dans `apply_request`.
  Un compte-rendu neuf reçoit ses deux réglages en clair : la valeur par défaut de la
  colonne n'arrivant qu'au flush, la première version aurait perdu ma note.
- **A8, client** : ma note s'affiche avec le testid `report-seat-notes` et, à
  l'impression, le libellé « Ma note · » ; « Mettre à jour » n'envoie que les
  réglages qui ont changé (`updateRequest`). Dans l'e2e `compte-rendu`, les deux
  notes sont semées par l'API et non saisies dans le formulaire, que vitest couvre
  (`gamesLot8`) ; la case et la mise à jour s'y font bien hors ligne.

## Ajout du 2026-11-27 : écran du compte-rendu

Ajouté à la v1.2.2 par l'utilisateur le 2026-11-27, sur le handoff
`docs/lots/13c-retours-usage/handoff/COMPTE-RENDU-ECRAN.md` (Claude Design, code relevé à
`681b844`), qui refait l'écran `#/tournois/<clé>/compte-rendu` en mobile et au
bureau sans changer son comportement : mêmes routes, données, file hors ligne et
`data-testid`. `ReportView` servant aussi la page publique, celle-ci suit ; la
page imprimée ne change pas (`ReportPrint.tsx`, `reportPrint.css`).

### Points tranchés (P4 à P6), le 2026-11-27

**P4. Badge « Moi ».** Le handoff demandait de garder le badge ou de l'enlever,
« Moi (@pseudo) » redisant déjà le nom. *Tranché autrement : l'écran Compte gagne
un nom à afficher dans le compte-rendu ; ma ligne porte ce nom et le badge
« Moi ».* Cela ajoute une donnée au compte (A9 à A11).

**P5. Panneau collant au bureau.** *Tranché : non collant*, comme le reste de
Nocturne hors des feuilles.

**P6. Impression au téléphone.** *Tranché : dans la feuille Réglages*, comme le
dessine le handoff.

### Décisions de conception (A9 à A13)

**A9. Nom à afficher, une donnée du compte.** R19, dix-neuvième révision :
`ADD COLUMN user_account.display_name VARCHAR(64)`, nullable, sur le patron de
R15 ; montée hors ligne ; la descente refuse de tourner dès qu'un compte en a un
(une saisie, comme le lien VDB de R14) et ne se rend donc pas hors ligne. R18 est
déjà commitée : la règle de `docs/lots/00-02-socle/decisions.md` (Lot 1) veut une révision nouvelle plutôt qu'un
amendement. Le nom se rogne ; vide, il redevient nul. Ce n'est pas le « Moi » du
carnet, qui reste un joueur renommable du Lot 7.

**A10. Route.** `PATCH /moi` (`updateCurrentUser`), corps `{display_name}`
(`null` l'efface), rend `UserRead`, qui gagne `display_name` ; en ligne
seulement, comme le reste de l'écran Compte (Lot 12). Contrat à 71 opérations
sur 45 chemins ; la matrice d'autorisation gagne la route. L'export du compte
gagne le champ (`format_version` inchangée). Pas de type `/sync`.

**A11. Le nom entre dans l'instantané.** `ReportSnapshot` gagne
`my_display_name` (nul sans nom), lu par `build_snapshot` à l'application de
« Mettre à jour » ; `buildPreview` le lit dans la copie de `GET /moi` que le
client garde déjà, donc hors ligne. Un nom changé fait couper une version à la
mise à jour suivante ; une version figée garde le nom de son époque. Champ
facultatif à la lecture : une version d'avant la v1.2.2 se lit sans lui, et
`REPORT_FORMAT_VERSION` reste à 1.

**A12. Ma ligne.** Nom affiché : `my_display_name`, à défaut `@pseudo`, à défaut
« Moi » (sans badge dans ce dernier cas, qui le redirait). Badge « Moi » sur ma
ligne à l'écran du propriétaire comme sur la page publique ; la page imprimée
prend le même nom, sans badge.

**A13. Mise en page du handoff**, telle qu'écrite dans
`COMPTE-RENDU-ECRAN.md` (disposition, panneau et feuille, en-tête, résultat en
grille, titres, rondes, CSS) : `useIsDesktop()` choisit entre panneau en place et
feuille Réglages ; interrupteurs par `components/Switch.tsx` ; badge de version
par une prop (`showVersionBadge`) de `ReportView`, à l'écran du propriétaire
seulement ; copies nouvelles du handoff (« Version figée, en lecture seule… »,
« Prises en compte à la prochaine mise à jour. », « Copier » avec
`aria-label="Copier le lien"`, « Les notes du tournoi et des parties
restent. »). La seconde case, « Inclure mes notes de table » (A8), venue après
le relevé du handoff, se range à côté de celle des adversaires, sous le même
modèle. Mêmes `data-testid` ; un identifiant ajouté s'écrit, aucun ne disparaît.

### Étapes de l'ajout

- **B4**, agent `frontend-react` : A13, sans attendre le contrat ; le nom de ma
  ligne reste celui d'aujourd'hui jusqu'à B6.
- **B5**, agent `architecte-contrat` : A9 à A11 côté serveur (R19, `PATCH /moi`,
  `UserRead`, export, instantané), contrat et client régénérés, pytest. Après la
  partie back de C, pour ne pas changer les migrations sous une passe en cours.
- **B6**, agent `frontend-react` : champ « Nom à afficher dans les comptes-rendus »
  de l'écran Compte (en ligne), copie de `GET /moi`, `buildPreview`, A12 dans
  `ReportView` et `printModel`.
- **C** se rejoue ensuite en entier côté front (vitest, Playwright, recensement des
  `data-testid`), et côté back pour B5 ; F ajoute au staging : nom saisi dans
  Compte, version coupée qui le porte, page publique et impression ; et R19 à
  l'essai sur une copie de la base servie, avec R18.

### Livré le 2026-11-27 (B4 à B6)

- **B4** : deux fichiers neufs, `ReportSettings.tsx` (panneau, barre de version,
  feuille Réglages, groupes) et `ReportShare.tsx` (lien public) ; `ReportView`
  prend `showVersionBadge`. Écarts : « Modifier » des notes d'une ronde reste sous
  les notes, comme sur la capture bureau ; le style pressé des puces
  (`.chip[aria-pressed]`) est ajouté ; au téléphone, « Imprimer » ferme la feuille
  (`flushSync`) avant `window.print()`, la feuille étant un portail hors de la zone
  imprimée. L'aide de la case des adversaires garde les deux phrases, « Prises en
  compte à la prochaine mise à jour. Elles se saisissent dans le formulaire de
  partie. » (décision de l'utilisateur). Testids ajoutés : `report-version-badge`,
  `report-version-bar`, `report-version-group`, `report-status`,
  `report-notes-options`, `report-settings-open`, `report-settings-sheet`,
  `report-seat-me-badge`.
- **B5** : R19 est `f7a3c9e1b5d2`. `my_display_name` est omis du texte canonique
  quand il est nul, sans quoi la première mise à jour d'un compte sans nom aurait
  coupé une version. `PATCH /moi` suit la convention des `*Update` : un champ omis ne
  change rien. Ajouté sur décision de l'orchestrateur : un caractère de contrôle
  (catégorie `Cc`) resté après le rognage rend 422, le nom tenant sur une ligne.
- **B6** : section « Comptes-rendus » de l'écran Compte, avant le mot de passe ; la
  copie locale du compte (`LocalAccount`, magasin `meta`) est réécrite après un
  `PATCH /moi` réussi. L'écran du propriétaire passe désormais le pseudo à
  `ReportView` : sans nom à afficher, ma ligne y dit « @pseudo » avec le badge, et la
  page publique remplace « Moi (@auteur) » par « @auteur » avec le badge (A12).
  Testids ajoutés : `account-display-name`, `account-display-name-save`,
  `account-display-name-error`, `account-display-name-done`.

## Étape C, passe complète (2026-11-27)

Une seule passe sur l'état final, bumps de l'étape 0 compris, après un premier
passage arrêté au lint du front pendant B4.

- **pytest** sous couverture : 3293 réussis, 2 `xfail` attendus ; `ruff` propre ;
  contrat à jour (`fastapi` 0.165 ne change pas l'export).
- **vitest** sous couverture : 2040 tests sur 120 fichiers ; lint et typecheck des
  tests propres.
- **Playwright** : 112 tests (9 `chromium`, 57 `real-backend`, 4 `desktop`, 42
  `desktop-real-backend`), aucun test nouveau, les scénarios existants étendus.
  Un crash de worker (`0xC0000409`, instabilité connue sous Windows) sur
  `carnet.spec.ts` au bureau, vert relancé seul : les 112 sont verts, pas dans le
  même run.
- **CRAP** : back, 516 fonctions, aucune au-dessus de 30 (pire 21,0) ; front, 3943
  fonctions, aucune au-dessus de 30 (pire 30,0, `AddDeckCardForm.moveNav` et deux
  entrées de `useOperationLabels.ts`, inchangées). L'alerte sur `ShareBlock` venait
  d'une couverture périmée : la fonction n'existe plus depuis B4.
- **`data-testid`** : contre `testids-compte-rendu-cloture.txt`, exactement les
  sept disparitions attendues ; référence de clôture
  `docs/qa-baselines/testids-v1.2.2-cloture.txt`, 834 littéraux statiques
  distincts (825 avant, −7 et +16).
- **Corrigés en route** (tests seulement, aucun défaut du produit) :
  `bilan.test.tsx` attendait encore le motif dans le libellé d'une version jouée
  (P1) ; `account.test.tsx` saisissait le nom avant que le champ soit activé,
  échec visible seulement sous couverture dans la suite complète.
- Les bumps (jest-dom 8, vitest 5.1.1, typescript-eslint 8.74, fastapi 0.165,
  pydantic 2.14.4, ruff 0.17.6, coverage 7.17.5, setup-uv 10.4) n'ont rien cassé.

## Avancement de F

Checklist ouverte le 2026-11-27, sur le modèle de celle du lot Compte-rendu. Les
étapes sont dans l'ordre où elles se font. Les commandes `ansible-playbook` se
lancent depuis `ops/` (WSL), les commandes `uv` depuis `backend/`. Deux révisions
montent ensemble : `b3f1c7a9e2d4` (R17) → `e6d2a4b8c1f5` (R18) → `f7a3c9e1b5d2`
(R19), quatrième et cinquième appliquées en production. Aucune version Dexie,
aucun type `/sync` : la base IndexedDB d'un appareil reste en version 8.

### 0. Relevé de départ

- [X] `origin/main` à `681b844` ; `issues72-73-notes-adversaire` 13 commits
  devant, rien derrière, poussée jusqu'à `091fade`, sans PR (relevé du
  2026-11-27).
- [X] **Dependabot, ascendance manquante** (relevé du 2026-11-27) : `b1e9998`
  (« Merge PRs #75 #76 #77 ») n'a qu'un parent. Le contenu des trois PR est dans
  la branche (setup-uv 10.4.0, jest-dom 8, typescript-eslint 8.74, fastapi 0.165,
  pydantic 2.14.4, ruff 0.17.6, coverage 7.17.5), mais leurs têtes (`76a904d`,
  `639e88d`, `ea40706`) n'en sont pas des ancêtres : GitHub ne les marquera pas
  fusionnées, contre le critère de fin. Remède proposé, sans rien changer au
  contenu : `git merge -s ours --no-ff origin/dependabot/github_actions/github-actions-ab053d56de origin/dependabot/npm_and_yarn/frontend/frontend-929f08b76d origin/dependabot/uv/backend/backend-f691e3fcab`,
  puis `git diff HEAD~1 HEAD` vide et `git merge-base --is-ancestor` à 0 pour
  chacune. À défaut, fermer les trois PR à la main après la fusion sur `main`,
  en citant `b1e9998`. *Fait par `301cd95`* : `git diff 091fade 301cd95` vide,
  les trois têtes ancêtres de la branche (vérifié le 2026-11-27).
- [X] Production et staging : `/health` à `1.2.1`, tag `v1.2.1` sur `a9573ea`,
  release « Latest ».
- [X] Aucune PR Dependabot ouverte depuis l'étape D : une nouvelle attend la
  version suivante.
- [X] **Avant de toucher à la production**, sur le téléphone encore en v1.2.1 :
  laisser une saisie hors ligne en file (mode avion, fermer l'application), pour
  vérifier au 5 que le bandeau attend et qu'elle se rejoue sans perte.

### 1. Préparation sur le poste

- [X] Versions à `1.2.2` (`41147b3`), contrat réexporté.
- [X] `docs/reference/deploiement.md` : vérifications après le déploiement de la v1.2.2
  (`/health`, pied de page, `PATCH /moi` au gabarit `/moi` dans `journalctl`
  après un vrai réglage du nom) et retour arrière : R19 ne redescend pas dès
  qu'un compte a un nom, R18 dès qu'un compte-rendu a la case décochée ;
  restaurer la copie d'avant déploiement (noms et réglages saisis depuis perdus),
  puis redéployer `v1.2.1`. Une coquille v1.2.2 en cache qui enverrait
  `include_my_notes` à une API v1.2.1 se ferait refuser en 422 : en cas de
  retour arrière, la coquille redescend avec l'API.
- [X] README : rien à changer avant la clôture (« la v1.2.2 est en
  préparation »). `backend/.env.example` : aucune variable nouvelle.
- [X] Suites : la passe complète de C tourne sur `e450f6e`. De là à `301cd95`,
  seuls des documents changent (README, plan, handoff `COMPTE-RENDU-ECRAN.md`
  avec ses captures et son script de capture), et la fusion `-s ours` ne change
  rien : pas de nouvelle passe. À relancer si du code change d'ici le tag. La CI
  de la #78 tourne sur `301cd95`.
- [X] **Vérification à l'œil** par l'utilisateur le 2026-11-27, `scripts\run.ps1 preview`,
  aux deux largeurs : pastille de légalité sans recalcul (survol au bureau,
  toucher au téléphone, plus de `R` dans la légende `?`) ; « Verser un produit »
  en liste groupée ; « Note » sur chaque ligne de la table ; écran du
  compte-rendu contre `COMPTE-RENDU-ECRAN.md` (panneau non collant au bureau,
  barre de version et feuille Réglages au téléphone, « Imprimer » dans la
  feuille) ; nom à afficher dans Compte ; page publique ; impression inchangée
  hormis « Ma note · » et le nom de ma ligne.
- [X] **Retour du 2026-11-27, corrigé** : au téléphone, la pastille « Légal »
  portait la bordure claire par défaut du `<button>`, que seule la règle du
  bureau retirait. Remise à zéro sortie du `@media` (`index.css`, CSS seul) ;
  « Illégal » et « Inconnu » perdent au passage le fond du bouton.
- [X] Relecture et commit de cette checklist et de `docs/reference/deploiement.md`.

### 2. Staging

Proposé : le staging **sur la branche, avant la PR**
(`-e deploy_env=staging -e gurchon_git_branch=issues72-73-notes-adversaire`),
pour qu'un correctif trouvé là entre dans la même PR au lieu d'une PR de plus
(cas de la #70 au Lot 13) ; puis un dernier passage sur `main` après la fusion.

- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=issues72-73-notes-adversaire` :
  R18 puis R19 s'appliquent ; `/health` et pied de Compte à `1.2.2`.
- [X] Bandeau « nouvelle version » sur un appareil déjà venu.
- [X] **Neutralité des révisions** : le compte-rendu de test laissé par la
  v1.2.1, « Mettre à jour » sans rien changer et sans nom à afficher, ne coupe
  pas de version (`include_my_notes` vrai par défaut, `my_display_name` omis
  quand il est nul).
- [X] **#72** : retirer une carte de crypte d'un deck légal → « Illégal » sans
  clic, motif au survol au bureau, au toucher au téléphone ; la remettre →
  « Légal » ; deck modifié depuis l'autre appareil → la pastille suit au
  rafraîchissement du miroir ; aucune pastille ni touche ne recalcule ; version
  jouée dans « Decks joués » : « Illégal le … ».
- [X] **#73** : « Verser un produit » liste tous les produits groupés par
  extension, plus récentes en tête ; un versement appliqué ; hors ligne, la
  liste désactivée avec « La liste des produits demande une connexion. ».
- [X] **Notes de table** : sur une partie de tournoi, une note sur ma ligne et
  une sur un adversaire, saisies en mode avion, synchronisées au retour du
  réseau, reprises à la modification de la partie.
- [X] **Compte-rendu** : « Mettre à jour » → version qui montre ma note, pas
  celle de l'adversaire ; case des adversaires cochée → version suivante qui la
  montre ; case « Inclure mes notes de table » décochée → version sans ma note,
  la précédente la garde ; à l'écran, sur la page publique (fenêtre privée) et
  à l'impression, sur Chrome Windows et Chrome Android.
- [X] **Nom à afficher** : saisi dans Compte (champ désactivé hors ligne),
  « Mettre à jour » → version qui le porte avec le badge « Moi », la précédente
  garde « @pseudo » ; page publique avec le badge, impression sans badge ; nom
  effacé → retour à « @pseudo » à la version suivante.
- [X] Relevé par l'utilisateur ; correctifs éventuels sur la branche, puis
  staging repassé.

### 3. Essai de R18 et R19 sur une copie de la production

- [X] `bash ops/fetch_backups.sh`, puis la sauvegarde de la nuit la plus
  récente copiée par
  `uv run python scripts/compare_db.py backup ..\ops\sauvegardes\vtes-<date>.db ..\ops\sauvegardes\essai-r18-r19\copie.db`.
  *Fait le 2026-11-27* : une copie recopiée, `vtes-20261127T033011Z.db`.
- [X] `compare_db.py snapshot` avant ; `$env:DATABASE_URL` pointé sur la copie
  (vérifié avant de lancer), `uv run alembic upgrade head` :
  `b3f1c7a9e2d4` → `e6d2a4b8c1f5` → `f7a3c9e1b5d2` ; `snapshot` après ;
  `compare_db.py diff avant.json apres.json --same <les 30 autres tables>`.
- [X] Attendu : les 30 autres tables identiques ligne à ligne ;
  `tournament_report` et `user_account` ne gagnent qu'une colonne,
  `include_my_notes` à 1 partout, `display_name` nul partout, autres valeurs
  inchangées ; `integrity_check` à `ok`, `foreign_key_check` vide.
  *Relevé* : les 30 tables identiques (12 decks, 421 lignes, 7 comptes,
  464 opérations au journal, aucun tournoi ni compte-rendu) ;
  `user_account` ne diffère que par `display_name`, nul sur les 7 comptes ;
  `include_my_notes` en `BOOLEAN NOT NULL DEFAULT 1`, sur une table encore
  vide en production ; `integrity_check` à `ok`, `foreign_key_check` vide.
- [X] Contrôle sur une seconde copie, jetée ensuite : l'API démarre (`/health`
  à `1.2.2`, `/decks` en 401 sans session) ; un compte jetable règle son nom
  (`PATCH /moi`), saisit un tournoi et une partie avec deux notes de table ;
  « Mettre à jour » coupe la v1 avec ma note et le nom ; case décochée, la v2
  sans ma note ; descente refusée avant toute modification (R19 cite le compte
  nommé). *Conforme* : nom rogné, saut de ligne refusé en 422, note de
  l'adversaire absente de la v1, pas de version sur une mise à jour sans
  changement, la v1 garde ma note après la v2 ; descente refusée (« 1
  compte(s) ont un nom à afficher »), base restée à `f7a3c9e1b5d2` ; aucune
  erreur dans les journaux de l'API.
- [X] `Remove-Item Env:DATABASE_URL` à la fin.

### 4. Fusion, release et production

- [X] PR `issues72-73-notes-adversaire` → `main`, CI verte, **fusion par commit
  de fusion** (comme la #74), pas en squash, sans quoi ni les commits de la
  branche ni les têtes Dependabot n'arrivent sur `main`.
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging` (sur `main`) :
  `/health` à `1.2.2`, rien à migrer.
- [X] Tag `v1.2.2` sur la tête de `main`, **release complète, pas en
  pré-release** (`fastapi_backend` lit `GET /releases/latest`).
- [X] `ansible-playbook gurchon_hall.yml --tags backend` puis
  `--tags frontend` ; sauvegarde `vtes-avant-deploiement-<date>.db` présente
  sur le VPS et recopiée par `bash ops/fetch_backups.sh`.
- [X] Depuis le poste, en lecture seule : `/health` à `1.2.2`,
  `/comptes-rendus/zzzzzzzz` et `/listes/zzzzzzzz` toujours en 404 sans
  `Set-Cookie` ; `journalctl -u gurchon-api -o cat --since today` sans ligne
  `"level":"error"`. Release v1.2.2 « Latest ».
- [X] PR #75, #76 et #77 marquées fusionnées par GitHub (sinon, fermées à la
  main, cf. 0).

### 5. Sur le téléphone et clôture

- [X] Le bandeau du mode `prompt` attend la saisie laissée en file au 0, puis
  propose la mise à jour ; saisie rejouée sans refus ni perte ; base IndexedDB
  toujours en version 8 ; ouverture en mode avion ; pied « Application 1.2.2 ·
  Serveur 1.2.2 ».
- [X] En lecture seule : un deck ouvert montre son verdict sans clic ; la
  feuille « Verser un produit » ouverte montre la liste, sans verser.
  Facultatif, saisie réelle : le nom à afficher, s'il est voulu.
- [X] Issues #72 et #73 fermées par l'utilisateur.
- [X] Clôture : CLAUDE.md (en-tête, §6 pour R18 et R19 appliquées, `docs/lots/13c-retours-usage/decisions.md`
  « Appliqué le … » et limites connues, `docs/roadmap.md`), README, ce plan.

## Critère de fin

- Aucun bouton, clic ni raccourci ne recalcule la légalité ; le verdict suit le
  deck, y compris modifié depuis un autre appareil, et ses motifs se lisent au
  survol au bureau, au toucher au téléphone.
- Un produit se choisit dans une liste groupée par extension, sans rien taper.
- Une note se saisit sur chaque ligne de la table, la mienne comprise, hors
  ligne ; au compte-rendu, chacune paraît quand sa case est cochée, la mienne
  l'étant par défaut.
- Les PR Dependabot #75, #76 et #77 fusionnées dans la branche, et marquées
  fusionnées par GitHub à l'arrivée sur `main`.
- Suites vertes (pytest, vitest, Playwright au bon nombre de tests), lint et
  `tsc` propres, CRAP sans hausse, `data-testid` disparus justifiés.
- L'écran du compte-rendu suit le handoff `COMPTE-RENDU-ECRAN.md` aux deux
  largeurs ; ma ligne porte mon nom à afficher et le badge « Moi ».
- v1.2.2 en production, issues #72 et #73 fermées par l'utilisateur.
