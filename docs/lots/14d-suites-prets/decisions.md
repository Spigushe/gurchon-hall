# Décisions : v2.5.1, suites des prêts et corrections

> Statut : ouvert le 2026-12-28 ; D24 à D29 décidés par l'utilisateur le même jour, avant tout code ; étape A (conception de D24 et D25) faite le même jour, C37 à C53 dans le plan, Q8 et Q9 tranchées le même jour selon la proposition (D30, D31) ; étape B (service) faite le même jour ; étape C faite le même jour, pour D24 puis pour la jumelle de D25 ; D26, D27, D28 et D29 faits le même jour ; étape D (interface de D24 et D25) faite le même jour, puis D32 à D36 sur les retours de l'utilisateur ; étape E (suite complète, recette du staging) à faire
> Lot : suites du Lot 14b (v2.5.1), issues #100 à #106
> Voir aussi : [plan.md](plan.md), [../14b-prets/decisions.md](../14b-prets/decisions.md)

La numérotation suit celle du Lot 14b, qui s'arrête à D23. D13, D19, D21 et
C19, cités plus bas, sont dans [../14b-prets/decisions.md](../14b-prets/decisions.md)
et [../14b-prets/plan.md](../14b-prets/plan.md).

## Tranché le 2026-12-28

**D24 (#100).** Une carte empruntée qui ne sert aucun deck peut entrer dans un
deck en un geste, par tous les chemins d'entrée dans un deck : le picker, le
`+` d'un tableau, « Prendre au stock » et l'import ou la mise à jour depuis
VDB. Le geste fait deux écritures : une ligne en proxy, puis l'emprunt affecté
au deck à la place de ce proxy (C19), dans le même lot `/sync` et dans cet
ordre. D13 est amendée en conséquence : une carte empruntée reste hors des
libres (elle ne se prête pas et ne compte pas dans « Non rangé »), mais elle
est proposée pour un deck. La conception (ordre entre libres et emprunts,
impression, D21) est à l'étape A.

**D25 (#101).** Les refus de championnat restent des phrases, sans champ
nouveau au contrat. Quand D12 et D20 s'appliquent ensemble, chaque phrase
s'affiche sur sa ligne, séparée de l'autre par un espace. Les quantités sont
en gras : « N cartes prêtées » pour D12, « N cartes proxy » pour D20, au
singulier pour une carte. D12 compte donc les exemplaires prêtés depuis le
deck pendant le tournoi, dans la règle du serveur, dans sa jumelle TypeScript
et dans la table de cas commune. La mise en forme vaut au formulaire de saisie
et dans l'écran Synchronisation.

**D26 (#102).** Les boutons de la fiche d'une carte prennent l'ordre, les
icônes et le style de « Mes prêts » : « Prêter » d'abord, en bouton primaire,
avec `HandArrowUpIcon`, puis « Emprunter », en secondaire, avec
`HandArrowDownIcon`. Les libellés restent courts, la fiche visant une carte. Le
bouton de l'accueil prend l'icône de « Prêter ». Les `data-testid` ne changent
pas. *Précisé le même jour* : « Prêter une carte », sur l'accueil, avait déjà
cette icône ; « Suivre mes prêts » garde la sienne, `ArrowsLeftRightIcon`, sur
décision de l'utilisateur.

**D27 (#103).** Au téléphone, les boutons « Renommer » et « Supprimer » du
Carnet restent sur la ligne du nom, à droite, le compteur d'usage sous le nom,
comme pour la rangée « Moi ». La rangée des lieux, le mode renommage, les refus
affichés sous la rangée et les rangements de la Collection, qui réutilisent
`.notebook-row__actions`, suivent ; cibles de 44 px gardées.

**D28 (#104, #105).** Les deux défauts de tests se corrigent à la cause.
`CatalogProvider` ne met plus son état à jour après son démontage, sans
hausse du score CRAP de `update`. Les 15 avertissements de pytest
disparaissent sans filtre global dans la configuration ; un filtre ciblé, par
module, n'est admis que pour une dépendance qui n'a pas de version corrigée,
avec sa raison écrite.

**D29 (#106).** La popup de mise à jour montre les notes de toutes les versions
publiées après celle de l'appareil, jusqu'à celle qui s'installe, de la plus
récente à la plus ancienne, chacune sous son titre (étiquette et date).
`release-notes.json` garde les champs de l'objet actuel pour la release
déployée, ce que lisent les coquilles v2.5.0, et y ajoute une liste
`releases`. Le rôle `react_frontend` lit les releases publiques du dépôt sans
jeton ; une lecture ratée laisse la popup sans notes et ne fait plus échouer
le déploiement. Le client compare les versions par leurs numéros, pas par
leur texte.

*Complété le même jour* : l'écran Compte ouvre une page « Journal des
versions », depuis sa ligne des versions. La page montre toutes les releases
de la liste `releases`, de la plus récente à la plus ancienne, chacune sous son
titre, et signale celle qui tourne sur l'appareil. La liste va donc jusqu'à 50
releases, ce qui couvre toutes celles publiées depuis la v1.0.0. Hors ligne, la
page montre la dernière copie lue sur l'appareil, ou, à défaut, dit que le
journal se lit avec le réseau.

## Conception de l'étape A (2026-12-28)

Les décisions C37 à C53 de l'architecte sont dans [plan.md](plan.md),
« Conception de l'étape A », avec le relevé du code, les cas N37 à N43 et R22
à R28, et ce que les étapes B à D ont à faire. En bref :

- **D24.** Les libres d'abord, une carte empruntée ensuite, jamais choisie
  d'avance (C37). Le proxy créé a l'impression de la carte empruntée, si bien
  qu'aucun changement d'impression n'est nécessaire (C38). Une transaction de
  la file : les écritures d'aujourd'hui (autorisation, lignes en proxy,
  transferts, prises), puis un `loan.update` par emprunt touché, en dernier sur
  sa ligne (C39). Une ligne d'emprunt servie en partie est coupée, ses retours
  sur la part qui reste ; un seul `loan.update` par emprunt, toutes coupes
  réunies (C40). La couche hors ligne calcule et contrôle ces lignes sur la
  projection augmentée des écritures qui les précèdent, et refuse tout le geste
  avant la file en cas de refus (C41). D21, D12, D20, D23 et C19 ne changent
  pas (C43) ; un refus au rejeu laisse la ligne en proxy et l'emprunt sans deck
  (C44). À l'écran, une carte empruntée proposée porte l'icône d'« Emprunter »
  et « Empruntée à {personne} » (C45). D13 est amendée sans forme nouvelle
  (C46).
- **D25.** D12 compte les exemplaires dehors au moins un jour du tournoi, ligne
  par ligne (C47, `LentCopies` et sa jumelle). Le texte des deux phrases, au
  singulier et au pluriel, est fixé en C48. Les motifs d'un refus se séparent
  par un saut de ligne, au serveur comme au client (C49), et l'écran met en
  gras « N cartes prêtées » et « N cartes proxy » par une expression ancrée sur
  « pendant le tournoi », sans champ nouveau (C50). Un tournoi qui entre en
  championnat dit D12 et D20 dans un même refus (C51). D12 à rebours compte les
  lignes du prêt écrit, par deck (C52).
- **Contrat (C53).** Forme inchangée. Les descriptions de
  `ErrorResponse.detail` et de `SyncOperationError.message` disent le
  séparateur ; `contracts/openapi.json` et `frontend/src/api-client/schema.d.ts`
  sont régénérés, seuls ces commentaires changent.

**Limites ajoutées.** D20 date une carte empruntée par le jour du prêt, pas par
celui où elle entre dans le deck : une carte affectée pendant un tournoi de
plusieurs jours compte comme présente dès le premier (déjà vrai de « Remplacer
par une carte empruntée » en v2.5.0). Une mise à jour depuis VDB ne propose pas
une carte empruntée qu'elle fait elle-même sortir du deck. Le compte de D12
additionne les lignes : un exemplaire rendu puis reprêté pendant un même
tournoi compte deux fois. Un `loan.update` rejoué écrase un retour saisi
entre-temps sur un autre appareil, comme toute modification d'un prêt.

## Étape B, service (2026-12-28)

`vtes_rules.py` compte les cartes prêtées (`LentCopies`, `lent_copies_during`,
`tournament_lent_count`) et `lent_deck_issues` prend des `LentCopies` (C47). Les
phrases de D12 et de D20 sont celles de C48. `services/loans.py` passe les
retours de chaque ligne (`_spans_by_deck` devient `_lent_copies_by_deck`), D12 à
rebours compte les lignes du prêt écrit (C52), et les motifs d'un 409 se
séparent par un saut de ligne (C49). Un tournoi qui entre en championnat rend
D12 et D20 dans le même refus (C51). Aucun code du serveur ne change pour D24.

Les tables communes ont leurs sections « count » (douze cas) et « messages »
(deux cas chacune), dont la forme est dans [plan.md](plan.md). Les cas N37 à N43
et R22 à R28 sont dans `backend/tests/test_lot14d_suites.py`.

Précisions sur le plan :

- les cas « messages » portent aussi `start` et `end` ;
- les deux blocs de `update_tournament` qui jugent D12 puis D20 n'en font plus
  qu'un (C51) : le séparateur s'écrit à deux endroits de ce service au lieu de
  trois ;
- R22 se joue avec un proxy retiré sur deux, pour que la fermeture de C42 soit
  refusée elle aussi ;
- R24 simule le refus de `deck.create`, qu'aucune donnée ordinaire ne provoque ;
- `_Line.closed_on` ne servait plus et part. `LoanSpan`, `loan_line_closed_on`
  et `loan_runs_during` restent dans les règles, lus par les tests seulement
  côté serveur.

Comptes : les quatre fichiers touchés ou ajoutés passent (220 tests),
`ruff check` et la vérification du contrat aussi. La suite complète et le score
CRAP ne sont pas vérifiés à cette étape : ils se lancent une fois tous les
travaux de la version finis.

## Étape C, hors ligne de D24 (2026-12-28)

Les intentions d'emprunt (`BorrowIntent` : emprunt, impression, nombre) entrent
par `borrows` sur `importDeck`, `refreshDeck`, `serveDeckFromStock` et
`saveDeckCard`. La transaction se compose dans
`frontend/src/offline/vtes/loanDeck.ts` (`appendBorrows`) : écritures du deck,
un `loan.update` par emprunt, fermeture de l'autorisation (C39, C40, C42).
Chaque `loan.update` se calcule sur la projection augmentée de ce qui le précède,
les autres `loan.update` compris, si bien que deux emprunts ne remplacent pas
deux fois le même proxy (C41). `unservedLines` et `splitIntoDeck` y sont
descendus, et `borrowedSources` liste les cartes proposables. Aucune version
Dexie, aucun type ni forme `/sync` nouveaux.

Trois choix pris à l'implémentation :

- la fermeture de C42 ne vaut pas à l'import, le deck n'existant pas avant le
  geste : le serveur retire l'autorisation d'un deck devenu « Complet » (D21) ;
- `saveDeckCard` avec `borrows` n'écrit pas une ligne inchangée (un proxy déjà
  là, remplacé par une carte empruntée) ;
- `saveDeckCard` avec `borrows` range la prise au stock après la ligne en proxy
  (P11) même dans un deck sans autorisation, puisque le geste l'ouvre.

## Jumelle de D25 (2026-12-28)

`loanRules.ts` compte les cartes prêtées (`LentCopies`, `lentCopiesDuring`,
`tournamentLentCount`) et `lentDeckIssues` prend des `LentCopies` (C47) ;
`proxyRules.ts` reprend la phrase de C48. Dans `loanChecks.ts`, les trois classes
d'erreur séparent les motifs par un saut de ligne (C49) et D12 à rebours se
regroupe par deck (C52). L'ordre D12 puis D20 (C51) était déjà celui du client.
La fonction de C50 est `refusalLines(message)` (`offline/vtes/refusalLines.ts`),
qui rend des motifs faits de morceaux `{ text, strong }`. Les sections « count »
et « messages » des deux tables sont lues par les tests vitest. Aucune version
Dexie, aucune forme `/sync` nouvelle.

## Questions de l'étape A, tranchées le 2026-12-28

**D30 (Q8).** Une carte empruntée est proposée aussi à un deck qui n'autorise
pas les proxies, selon la proposition : le geste ouvre l'autorisation devant la
ligne en proxy et la referme après l'emprunt si rien ne reste en proxy (C42).

**D31 (Q9).** Le `+` ne prend jamais une carte empruntée d'office : il ouvre
le choix, où elle figure avec le nom du prêteur, selon la proposition.

Les questions, telles que l'étape A les a posées :

**Q8. Une carte empruntée pour un deck qui n'autorise pas les proxies (C42).**
C'est le cas de tout deck « Complet », qui perd son autorisation en le
devenant (Lot 17). Proposition appliquée : la lui proposer quand même. Le
geste pose l'autorisation devant la ligne en proxy et la referme après
l'emprunt, si rien ne reste en proxy ; on peut ainsi glisser une carte
empruntée dans un deck complet en un geste. Si l'emprunt est refusé au rejeu,
le deck garde un proxy et son autorisation, et Synchronisation montre deux
refus. Variante : ne pas proposer de carte empruntée à ces decks, comme « Pour
un deck » ne propose d'ajouter un proxy qu'à un deck qui les autorise ; il
faudrait alors autoriser les proxies dans la modification du deck avant le
geste.

**Q9. Le `+` d'une ligne quand aucun libre identique ne reste (C45).**
Proposition appliquée : le `+` ne prend jamais une carte empruntée d'office.
S'il en existe une sans deck, il ouvre le choix dans le détail de la carte, où
elle figure avec le nom du prêteur, à côté des libres d'autres impressions et
d'« Un proxy ». Variante : quand la carte empruntée a l'impression de la ligne,
le `+` la prend directement (ligne en proxy puis emprunt) et le retour du geste
nomme le prêteur ; un clic de moins, mais la carte d'un autre entre sans qu'on
l'ait vue proposée.

## D29, popup et journal des versions (2026-12-28)

Livré sans suite complète, que la fin du lot rejouera.

- `release-notes.json` garde les champs de la release déployée, pour les
  coquilles v2.5.0, et y ajoute `releases`. La liste va de la plus récente à la
  plus ancienne, la release déployée en tête, sans brouillon ni pré-release, et
  compte au plus 50 releases. Un ancien objet seul se lit comme une liste d'un
  élément.
- Le rôle `react_frontend` lit les releases sans jeton
  (`files/release_notes.py`, `tasks/release_notes.yml`). Une lecture ratée
  supprime le fichier et le déploiement continue. Le jeton ne sert plus, côté
  front, qu'au clonage ; `fastapi_backend` l'envoie encore.
- Le client garde les versions plus récentes que la coquille et au plus égales
  à celle qui s'installe, comparées par leurs numéros.
- La page « Journal des versions » est à `#/compte/versions` et s'ouvre par un
  lien du Compte. Sa copie hors ligne est en `localStorage`
  (`gurchon:release-notes`), sans version Dexie nouvelle.

Trois choix de l'agent, validés par l'utilisateur le même jour :

1. une lecture ratée montre la copie de l'appareil s'il en a une ; « Aucune
   note de version disponible. » ne s'affiche qu'à défaut ;
2. la tâche « Resolve the latest release tag » du front n'envoie plus le
   jeton ;
3. les styles nouveaux sont dans `releaseNotes.css` ; les règles
   `.app-update-dialog__subtitle` d'`index.css` ne servent plus et seront
   retirées.

Reste à vérifier dans la suite complète : `tests/e2e-real/release-journal.spec.ts`,
qui n'est jamais passé sur une machine saturée.

## D28, avertissements de pytest (2026-12-28)

Les 15 avertissements de #105 sont corrigés à la cause :

- les cinq de `test_schemas_write.py` : le champ déprécié `status` se lit sous
  `pytest.warns` et a son propre test, avec les mêmes cas ;
- `httpx` est remplacé par `httpx2` en dépendance de développement, comme le
  demande le `TestClient` de Starlette ;
- l'alias `anyio.abc.BlockingPortal` disparaît avec la montée de Starlette de
  1.6.0 à 1.11.2, par `uv.lock` ;
- slowapi 0.1.10, sa dernière version publiée, appelle encore
  `asyncio.iscoroutinefunction`. Un filtre `ignore` limité au module
  `slowapi.extension` et à ce message le couvre, avec un commentaire : ce sera
  une erreur sous Python 3.16.

L'utilisateur a choisi le même jour de garder Starlette 1.11.2 plutôt que la
1.7.0, première version corrigée. C'est une dépendance d'exécution : elle part
en production avec la v2.5.1.

Reste à vérifier dans la suite complète : aucun avertissement sur toute la
suite, et `TestClient` avec `httpx2` sur toute la suite. Une configuration
`filterwarnings` qui ferait échouer pytest sur toute dépréciation nouvelle est
proposée, pas encore activée.

## Étape D, interface de D24 et D25 (2026-12-28)

D24 est à l'écran dans les quatre chemins, avec les libellés de C45. Une carte
empruntée proposée passe par `borrows` : compteur « Dont empruntées » du picker,
puces « Cartes empruntées » du détail d'une carte, groupe « Cartes empruntées »
de « Prendre au stock », de l'import et de la mise à jour depuis VDB. « Tout
prendre dans Non rangé » n'en prend aucune et le `+` fait choisir (D31).
« Remplacer par une carte empruntée » part en une seule transaction, sans
`deck_card.reprint`. « Prendre au stock » s'affiche aussi pour une carte
empruntée seule. D25 passe par un seul composant, `RefusalMessage`, qui consomme
`refusalLines`.

Retours D32 à D35, faits :

- D32 : le compteur est devenu `components/CountStepper.tsx`, commun aux deux
  blocs du panneau ;
- D33 : « + Une carte empruntée » est sur la rangée de « + Un proxy » quand la
  carte joue des proxies, et en remplace un (`planBorrowOne`, puis
  `serveDeckFromStock`), d'une autre impression comprise, sans
  `deck_card.reprint`. Sans proxy, la rangée de puces « Cartes empruntées »
  reste seule, pour ne pas proposer deux fois la même chose. Le `+` d'une ligne
  déplie toujours « Remplacer des proxies » (D31) ;
- D34 : la feuille d'ajout de Chercher propose les empruntées pour le choix
  « Deck » seulement, avec le même champ que le picker
  (`features/loans/BorrowedField.tsx`) ;
- D35 : le résumé du geste compte les exemplaires par prêteur
  (`borrowedSentence`) ;
- D36 : `Stepper` en `row` masque son intitulé et `index.css` retire le cadre du
  champ. Captures avant et après : `docs/qa-baselines/v2.5.1/<largeur>/compteur-*`
  (`tests/visual-baseline/v2-5-1-compteurs.spec.ts`).

Les e2e `borrowedByPickerThenStock`, `borrowedIntoCompleteDeck` et
`borrowedAddButton` (`support/lot14bPrets.ts`, deux largeurs) passent avec le
reste de `lot14b-prets` (36 sur 36), les tests vitest des fichiers touchés aussi.

## Retours de l'utilisateur sur l'étape D (2026-12-28)

Relus sur l'application en développement, dans le détail d'une carte d'un deck.

**D32.** Le compteur de « Remplacer par une carte empruntée » prend le format
des autres compteurs du même panneau, celui de « Cartes nouvellement
acquises » : « − », le nombre, « + », sans champ de saisie.

**D33.** Le détail d'une carte gagne un bouton « + » qui ajoute au deck une
carte empruntée, comme « + Un proxy » ajoute un proxy, à côté de lui. Il ne
paraît que si une carte empruntée sans deck existe pour cette carte, et passe
par le même geste que D24 (une ligne en proxy, puis l'emprunt affecté au deck).
C'est la rangée de puces que l'étape D n'avait pas mise quand la carte joue
déjà des proxies. *Précisé le même jour* : le bouton ne paraît que sur une carte
qui joue des proxies ; sans proxy, la rangée de puces « Cartes empruntées »,
qui nomme le prêteur, suffit, sur décision de l'utilisateur.
*Précisé encore le même jour* : comme les boutons du stock depuis le lot
Import VDB, « + Une carte empruntée » remplace d'abord un proxy de la carte
(`serveDeckFromStock` avec `borrows`), sans changer la quantité de la ligne ;
il n'ajoute un exemplaire que s'il ne reste aucun proxy à remplacer.

**D34.** La feuille d'ajout de Chercher (`AddSheet`) propose aussi les cartes
empruntées sans deck, comme le picker du deck : D24 couvre ce chemin.

**D35.** Le résumé du geste compte les cartes par prêteur dès qu'il y a
plusieurs prêteurs : « 3 cartes empruntées (2 à Paul, 1 à Marie) entrent dans
le deck à la place de proxies : elles restent dans « Mes prêts » jusqu'à leur
retour. ». Avec un seul prêteur, la phrase reste « 2 cartes empruntées à Paul
entrent… », et « 1 carte empruntée à Paul entre… » pour une seule carte.

**D36.** D32 s'étend à tous les compteurs `Stepper` en variante `row`, ceux des
prêts depuis le Lot 14b : « Rendre les cartes » (`LoanReturnSheet`), les lignes
d'un prêt (`LoanLinesField`), le rendu depuis un deck (`ReturnFromDeck`) et
« Remplacer par une carte empruntée ». Leur champ gardait le style par défaut
d'un champ de saisie (fond et cadre), que seule la variante `form` retire. La
variante `row` prend le format de `CountStepper` : « − » cadré, le nombre sans
cadre ni fond, « + » d'accent ; l'intitulé, déjà dit par le nom de la carte à
côté, ne se lit plus qu'au lecteur d'écran. La correction se fait dans
`Stepper` et sa feuille de style, une fois pour toutes.

## Recensement des `data-testid` (2026-12-28)

Le contrôle contre `docs/qa-baselines/testids-lot-14b.txt` signalait trois
disparitions : `deck-card-convert-count`, `deck-card-proxies-minus` et
`deck-card-proxies-plus`. Aucune n'en est une. D32 a passé le compteur de
« Remplacer par une carte empruntée » à `CountStepper`, qui reçoit ses trois
identifiants dans une prop objet (`testIds={{ minus, plus, count }}`) au lieu
de trois attributs `data-testid`. Les tests qui les visent passent toujours.

Le recensement ne lisait pas cette forme : il manquait ces trois identifiants
et les trois nouveaux de `BorrowForDeck` (`deck-card-borrow-*`). Il compte
désormais chaque littéral d'une prop qui finit par `testIds`, dans la famille
`prop` (`frontend/scripts/testid-census.mjs`, cas ajouté à
`testidCensus.test.ts`). Les trois identifiants passent ainsi de `static` à
`prop`, ce qu'une comparaison par famille lit comme une disparition. La
référence de la v2.5.1, `docs/qa-baselines/testids-v2.5.1.txt` (1309
identifiants), ne diffère de celle du Lot 14b que par ce changement de famille
et par des ajouts.
