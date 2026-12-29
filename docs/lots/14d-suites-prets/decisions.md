# Décisions : v2.5.1, suites des prêts et corrections

> Statut : ouvert le 2026-12-28 ; D24 à D29 décidés par l'utilisateur le même jour, avant tout code ; étape A (conception de D24 et D25) faite le même jour, C37 à C53 dans le plan, Q8 et Q9 tranchées le même jour selon la proposition (D30, D31) ; étape B (service) faite le même jour ; étape C faite le même jour, pour D24 puis pour la jumelle de D25 ; D26, D27, D28 et D29 faits le même jour ; étape D (interface de D24 et D25) faite le même jour, puis D32 à D36 sur les retours de l'utilisateur ; étape E (suite complète, recette du staging) à faire ; D37 décidée le 2026-12-29 après l'échec de T10, contrat posé le même jour, puis amendée le même jour (fusion ligne à ligne), service et client faits le même jour, T10 rejoué avec succès ; D38 (contrôle du style, débordements, vulnérabilités npm) décidée et faite le 2026-12-29 après T21, D39 (journal des versions depuis le menu du compte) le même jour ; recette jouée, T22 sur `4d135b5` ; livré en production le 2026-12-29 (PR #107 fusionnée en `98bc2d2`, tag `v2.5.1` sur le commit de clôture)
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
*Levée le 2026-12-29 par D37* : un `loan.update` qui porte `base_lines` ne
réécrit que les lignes qu'il a changées, et il est refusé si l'une d'elles a
changé ailleurs depuis le geste ; seule une opération sans `base_lines`,
rangée par une v2.5.0, garde ce comportement.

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

## D37, un `loan.update` ne défait plus un retour (2026-12-29)

**Constat (T10 sur le staging, 2026-12-28).** Le téléphone, hors ligne, fait
entrer dans V1 la carte empruntée à Marie (D24) : `deck_card.upsert`, puis
`loan.update` avec les lignes complètes de l'emprunt, retours compris, tirées
de sa projection. Pendant ce temps, le bureau, en ligne, rend cet emprunt en
entier (`loan.return`, appliqué). Au rejeu, le `loan.update` du téléphone est
appliqué : le retour est effacé et l'emprunt se rouvre, sans aucun refus.
C'était la limite héritée de C44, notée depuis la v2.5.0. L'utilisateur a
décidé le 2026-12-29 de la lever dans la v2.5.1.

**D37.** Un `loan.update` qui remplace les lignes d'un prêt peut dire de quel
état il est parti. Le serveur ne réécrit alors que les lignes que le client a
changées, et refuse tout si l'une d'elles a changé ailleurs depuis.

*Amendée le même jour, sur décision de l'utilisateur* : la comparaison se fait
ligne à ligne, et non sur le prêt entier. Un retour saisi ailleurs sur une
ligne que le geste ne touche pas est gardé, et le geste passe (ancien R31,
devenu N51).

### Forme

`LoanUpdate` gagne `base_lines`, facultatif et non nullable, de même forme que
`lines` (une liste de `LoanLineWrite`, retours compris) : les lignes du prêt
telles que le client les voyait quand il a calculé `lines`. Les deux champs
passent tels quels dans `loan.update` par `/sync`. Rien d'autre ne change : 84
opérations sur 52 chemins, 29 types `/sync`, aucun code de refus nouveau,
aucune colonne, aucune révision Alembic, aucune version Dexie.

Le schéma refuse, en 422 (le lot entier par `/sync`), ce qu'un client correct
n'envoie jamais : `base_lines` sans `lines`, `base_lines: null`, deux lignes de
la base de même impression et de même source. Les contrôles de
`LoanLineWrite` valent aussi dans la base (deux retours le même jour, plus de
retours que d'exemplaires). La base peut être vide : elle décrit un état, et un
lot entier refusé pour un état mal décrit coûterait plus qu'un `conflict`.

Une comparaison par valeur plutôt qu'un numéro de version : la v2.5.1 n'a pas
de révision Alembic, et plusieurs `loan.update` hors ligne du même prêt
peuvent se suivre dans la file, chacun portant la base que le précédent a
produite. Un numéro de version demanderait au client de prévoir celui que le
serveur attribuera, et il ne dirait pas quelle ligne a changé.

### La règle : une fusion ligne à ligne

**La clé d'une ligne** est son impression (carte, langue normalisée par
`catalog.normalize_language_code`, extension) et sa source résolue : rangement
ou deck par identifiant, « Non rangé » pour un rangement omis sur un prêt
sortant, aucune source pour un emprunt sans deck. **Sa valeur** est sa
quantité et ses retours, comparés par jour et par quantité, sans tenir compte
de leur ordre. Chaque clé se lit dans trois états : la base (`base_lines`), la
cible (`lines`) et le serveur (les lignes du prêt au moment d'appliquer
l'opération, après celles qui la précèdent dans le lot). Une clé absente d'un
état y vaut « pas de ligne ».

Pour chaque clé de la base ou de la cible :

- **même valeur dans la base et dans la cible** : le client n'a pas touché à la
  ligne. Le résultat prend la version du serveur, retours compris, sans
  contrôle ; si le serveur n'a plus la ligne, elle n'y est pas ;
- **valeurs différentes** (ligne changée, ajoutée ou retirée par le client) :
  la version du serveur doit égaler celle de la base, ou déjà celle de la
  cible. Le résultat prend la cible, ce qui retire la ligne si la cible ne l'a
  pas. Sinon, la clé est en conflit.

Une clé que le serveur a seul (ligne ajoutée ailleurs, que le client n'a ni
vue ni retirée) est gardée telle quelle.

Conséquences, sur les cas demandés :

- une ligne ajoutée par le client suppose la clé absente du serveur, ou déjà
  de même valeur ;
- une ligne retirée par le client suppose que le serveur a encore la valeur de
  la base, ou ne l'a plus ;
- une ligne changée par le client et changée aussi ailleurs est en conflit,
  sauf si les deux changements sont les mêmes.

**L'égalité avec la cible** n'était pas demandée ; je la retiens. Elle ne
change rien à ce qui s'écrit (le serveur a déjà la valeur voulue), et elle
évite trois refus sans objet : le même geste fait sur deux appareils, les
mêmes valeurs rejouées sous une autre clé, une ligne que le client retire et
qu'un autre appareil a déjà retirée. Le troisième point de C44 (« les mêmes
valeurs sous une autre clé ne changent rien ») reste donc vrai.

**Le geste de D24.** `splitIntoDeck` coupe une ligne sans deck K (2) en K (1)
et K' (le deck, 1). K est changée et K' ajoutée : K doit avoir au serveur la
valeur de la base, K' y être absente (ou être déjà ce que le geste écrit).
Dans T10, K a reçu le retour du bureau : K est en conflit, le geste est
refusé, comme voulu. Une coupe vers une ligne K' qui sert déjà le deck
(`moveIntoDeck` y ajoute) change K', qui doit être intacte elle aussi.

**Un conflit refuse tout.** Une seule clé en conflit suffit : `ConflictError`,
409 en ligne, `conflict` par `/sync`, et rien n'est écrit (ni les lignes, ni la
personne, ni les dates, ni les notes du même patch). Les lignes d'un geste se
tiennent : appliquer K' sans K mettrait au deck une carte que le prêt ne
compte plus.

**L'état écrit est la fusion** : les lignes touchées prises dans la cible, les
autres prises au serveur, puis les lignes que le serveur a seul. L'ordre
d'écriture est celui de `lines`, puis celui du serveur pour ces dernières.
Tous les contrôles qui suivent portent sur cet état fusionné, pas sur
`lines` : dates (un retour avant le jour du prêt), prélèvement
(`_check_draw` : libres du rangement, réels du deck), proxies du deck servi
(`_borrowing_changes` entre les lignes du serveur et la fusion, puis
`_check_borrowing`), D12 à rebours. Une fusion qu'aucun des deux appareils n'a
vue peut donc être refusée par ces règles, avec leur propre motif (R41).

**Les désignations de la base** se résolvent comme celles de `lines` : par
compte, références client admises par `/sync` seulement (une `client_ref` en
ligne reste un 422, comme partout). Un deck se résout par `refs.resolve_deck`,
qu'il soit supprimé ou archivé, sans les refus de `_resolve_source` ni de
`_check_borrowing` : la base décrit un état, elle ne demande rien. Aucun
contrôle du catalogue sur la base. Une ligne de base dont la désignation ne
mène à rien (identifiant inconnu ou d'un autre compte, référence client jamais
créée ou refusée, rangement sur une ligne d'emprunt), ou deux lignes de base
qui se résolvent sur la même clé, sont en conflit : le refus est celui de D37,
pas `not_found`, `unresolved_client_ref` ni `invalid`.

**La fonction.** La fusion est une fonction pure sur des lignes déjà résolues,
`merge_loan_lines(base, target, current)` dans `services/loans.py`, qui rend la
fusion ou la liste des clés en conflit, dans l'ordre de leur première
apparition dans `base_lines`, puis dans `lines`. Elle se teste sur une table
commune au client (plus bas).

### Le message

Un seul motif, sans saut de ligne (C49), qui nomme chaque ligne en conflit :

> Ce prêt a changé depuis que cette modification a été préparée, par exemple
> par un retour saisi sur un autre appareil. Ligne qui a changé : Govern the
> Unaligned (EN · Third), sans deck. Rien n'est écrit : relire le prêt dans
> « Mes prêts » et refaire la modification.

Au pluriel : « Lignes qui ont changé : {ligne} ; {ligne}. » Une ligne s'écrit
« {nom de la carte} ({langue} · {abréviation de l'extension}), {source} », la
source valant « deck {nom}#{discriminant} » (comme `_deck_labels`), « rangement
{nom} », « Non rangé », « sans deck » pour un emprunt qui ne sert aucun deck,
ou « source introuvable » pour une désignation de base qui ne mène à rien. Les
lignes suivent l'ordre des clés en conflit. Le texte ne dit pas ce qui a
changé dans la ligne : le prêt relu après la synchronisation le montre.

### Ordre des contrôles

Le prêt (404), la personne, puis la résolution des lignes de `lines` (404,
`unresolved_client_ref`, 409 d'un deck source supprimé, 422 d'un rangement sur
un emprunt), inchangés ; puis la résolution de la base et la fusion (D37) ;
puis, sur la fusion, les dates, le prélèvement, les proxies du deck servi (D19)
et D12 à rebours. Sur un prêt qui n'a pas bougé, les verdicts de R22 à R24 ne
changent pas. Un geste calculé sur une ligne périmée est refusé pour cette
raison d'abord, plutôt que jugé par des règles sur un état qu'il n'a pas vu :
une ligne en conflit dont la cible manquerait aussi de proxies, ou
contredirait D12, rend le seul motif de D37.

**Sans `base_lines`.** Rien ne change : `lines` est l'état complet et remplace
toutes les lignes sans ce contrôle, dernière écriture gagnante. C'est le cas
d'une file rangée par une v2.5.0, qui se rejoue telle quelle, empreintes
comprises (N44). C'est aussi celui de tout `loan.update` sans `lines`.

### Points tranchés

- **Une fusion sans aucune ligne** (le client retire une ligne, les autres ont
  été retirées ailleurs) est refusée par le service, avec le message de D37
  qui nomme les lignes de la base absentes du serveur : un prêt a au moins une
  ligne. La fonction pure rend alors une fusion vide, sans conflit.
- **Un deck supprimé sur une ligne rendue (2026-12-29).** Depuis la v2.5.0, le
  serveur refusait (409, « Le deck … est supprimé : il ne peut plus prêter de
  cartes. ») toute ligne d'un prêt sortant nommant un deck supprimé, même
  entièrement rendue : les lignes de ce prêt ne se modifiaient plus, pas même
  pour corriger la date d'un retour. Corrigé dans la v2.5.1 sur décision de
  l'utilisateur, comme pour l'emprunt (N49) : un deck supprimé n'est refusé que
  sur une ligne qui a encore des exemplaires dehors (quantité au-delà de la
  somme des retours), à la création comme à la modification. Un prêt saisi
  après coup, ligne entièrement rendue sur un deck supprimé, est donc accepté.
  D12 s'applique toujours sur la période où la ligne a couru (N56, N57, R42 à
  R44).
- **Une source créée hors ligne.** La base la désigne comme `lines`, par sa
  référence client (un deck importé dans la même file, un rangement créé hors
  ligne), résolue par le journal au moment de l'application.
- **Un deck supprimé ou archivé.** Archiver un deck ne change aucune ligne de
  prêt : rien de particulier. Une suppression fait passer les exemplaires non
  rendus hors du deck (D14, C23), ce qui change deux lignes au serveur : celle
  du deck et celle qui les reçoit. Un geste qui touche l'une d'elles est
  refusé. Un geste qui n'en touche aucune ne passe pas non plus s'il a été
  préparé avant que l'appareil voie la suppression : `lines` porte encore
  l'ancienne ligne du deck avec des exemplaires dehors, et la résolution de
  `lines`, qui vient avant la fusion (« Ordre des contrôles »), rend « Le deck
  … est supprimé ». Rien n'est écrit ni perdu : le geste se refait après
  relecture du prêt. Juger le deck supprimé après la fusion le ferait passer ;
  l'utilisateur a choisi le 2026-12-29 de garder ce refus. Une ligne
  entièrement rendue reste sur le deck supprimé ; une base qui la nomme se
  résout.
- **Changer la source d'une ligne** (de rangement, ou de deck) au formulaire
  retire une clé et en ajoute une autre : les deux sont jugées.
- **D12, D19, D21, C19 et C42.** Inchangés, jugés sur la fusion. D37 ne porte
  que sur les lignes et leurs retours ; la personne, les dates et les notes
  restent en dernière écriture gagnante, champ par champ, le formulaire
  n'envoyant que les champs qu'il change (`patchOf`).
- **Un retour du même appareil plus haut dans la file.** C'est au client de
  construire la base sur sa projection à jour, opérations en attente
  comprises : un `loan.return` rangé avant le `loan.update` est dans la base,
  et le serveur l'a appliqué juste avant. Il en va de même des effets que le
  serveur écrit sur les lignes d'un prêt et que la projection reproduit déjà :
  suppression d'un rangement (`moveInventory`), ligne de deck qui baisse sous
  ses exemplaires prêtés ou empruntés (`releaseBeyondDeckLines`, D14, C23).
- **Plusieurs `loan.update` à la suite.** La base du second est l'état que le
  premier a écrit. Si le premier est refusé et que le second touche une ligne
  que le premier changeait, le second est refusé aussi, par D37 ; s'il touche
  d'autres lignes, il passe.
- **Le rejeu.** La même opération, sous la même clé, rend `replayed`, le
  journal passant avant le service. Ses valeurs sous une autre clé sont
  appliquées sans rien changer (égalité avec la cible).
- **Ce que le client fait du refus.** Rien de nouveau : le verdict retire
  l'opération de la file, Synchronisation montre le motif, et le
  rafraîchissement relit le prêt tel que l'autre appareil l'a laissé. Pour D24,
  c'est le chemin de C44 : la ligne du deck reste en proxy, l'emprunt garde
  l'état du serveur (sans deck, ou rendu comme en T10), et la fermeture de
  l'autorisation de C42 est refusée elle aussi, un proxy restant. Pour le
  formulaire, rien n'est écrit ; on relit le prêt et on refait la
  modification.
- **Un serveur plus ancien.** Un `loan.update` avec `base_lines` envoyé à une
  v2.5.0 reçoit un 422 du lot (champ inconnu), que la bissection isole. Cela
  ne se produit qu'après un retour arrière du serveur.

### Limites

- La limite « prêt entier » de la première version de D37 est retirée : seule
  une ligne que le geste touche peut le faire refuser.
- Les lignes ne sont pas jugées ensemble : la fusion peut former un état
  qu'aucun appareil n'a vu. Les règles du serveur le jugent, avec leur motif
  propre et non celui de D37. En pratique, seules les dates peuvent alors
  refuser (un `lent_on` changé dans le même patch contre un retour saisi
  ailleurs, R41), les autres contrôles se faisant par ligne.
- Un effet du serveur sur une ligne touchée que la projection ne reproduit pas
  (un deck que les lectures de l'appareil n'ont pas encore, pour lequel
  `DeckFloor.handles` rend faux) fait refuser un geste qui aurait pu passer. Un
  refus à tort se refait ; un retour effacé ne se voyait pas.
- La réserve d'idées garde « Garde optimiste par version » pour les autres
  écritures : D37 ne vaut que pour les lignes d'un prêt.

### Côté client (pour l'agent pwa-offline)

Tout `loan.update` à `lines` rangé par la v2.5.1 porte `base_lines`. Deux
producteurs :

1. `loanWrite` (`frontend/src/offline/vtes/loanDeck.ts`), appelé par
   `appendBorrows`, pour tous les chemins de D24 (picker par `saveDeckCard`,
   `+` et détail d'une carte, « Prendre au stock » par `serveDeckFromStock`,
   import par `importDeck`, mise à jour depuis VDB par `refreshDeck`),
   « Remplacer par une carte empruntée » (`BorrowForDeck`, D19, par
   `serveDeckFromStock`), la feuille d'ajout de Chercher (D34) et « + Une
   carte empruntée » (D33). La base est `loan.lines.map(writeLineOf)` de la
   projection augmentée, le point de départ du calcul des lignes. Base et
   serveur projeté sont le même état : la fusion vaut `lines`, aucun refus
   avant la file n'est possible pour D37, et `checkLoanWrite` reste sur
   `lines`.
2. `updateLoan` (`frontend/src/offline/vtes/runtime.ts`), seul appelant
   `useLoanSubmit` (`features/loans/useLoanSubmit.ts`), le formulaire de
   modification d'un prêt (`LoanForm`), D19 par le formulaire compris. Le
   brouillon s'initialise une fois (`useState`) alors que le prêt reçu peut
   changer pendant la saisie : la base est le prêt d'où le brouillon est parti,
   gardé par le formulaire (`patchOf` compare aussi à celui-là), et `lines` le
   brouillon. `updateLoan` fusionne base, brouillon et prêt projeté : une clé en
   conflit refuse avant la file (`LoanRefusedError`, même texte que le serveur,
   noms tirés de la projection) ; sinon `checkLoanWrite` juge la **fusion**, et
   l'opération part avec la base et le brouillon tels quels, le serveur
   refaisant la fusion sur son propre état. Sans base fournie, la base est le
   prêt projeté et la fusion vaut `lines`.

*Précision à la mise en code* : le formulaire écrit parfois avant le prêt (le
deck servi de D19, une personne nouvelle au carnet). Pour qu'un refus de D37 ne
laisse rien de ces écritures, `useLoanSubmit` appelle d'abord
`checkLoanBase(prêt, patch)`, qui ne fait que la fusion et le même refus, sans
rien ranger.

*Ajout du 2026-12-29 : ligne rendue d'un deck supprimé.* Depuis la v2.5.0,
l'appareil refusait toute modification des lignes d'un emprunt, geste D24
compris, dès qu'une ligne entièrement rendue nommait un deck supprimé depuis,
alors que le serveur l'accepte (N49). Corrigé dans la v2.5.1 par décision de
l'utilisateur : `checkBorrowing` ne juge que les lignes en cours, la projection
garde le deck d'une ligne rendue, et le formulaire ne prépare un deck que pour
les exemplaires non rendus. Une ligne en cours dont le deck manque reste
refusée.

*Ajout du 2026-12-29 : la même ligne sur un prêt sortant.* La projection garde
aussi le deck supprimé d'une ligne entièrement rendue d'un prêt sortant, à la
création comme à la modification, sans quoi l'écran ignorait la correction d'un
retour. Les contrôles avant la file ne prélevaient déjà rien pour une telle
ligne ; une ligne en cours sur un deck supprimé reste refusée (décision de
l'utilisateur).

Le « − » de D23 n'écrit aucun `loan.update` (`deck_card.upsert` seul), pas
plus que `returnLoan` ni `deleteLoan`.

À faire aussi :

- `LoanPatch` et `loanUpdate` (`operations.ts`) gagnent la base ;
- `REFERENCE_FIELDS["loan.update"]` (`references.ts`) lit
  `data.base_lines[].inventory` et `data.base_lines[].deck`, pour que les refus
  en cascade d'une référence client se regroupent ;
- la projection (`overlayLoan.ts`, `update`) applique un `loan.update` à base
  comme le serveur : base et cible lues par `linesOf`, fusion avec les lignes
  projetées à sa place dans la file. Une clé en conflit, ou une désignation de
  base qui ne mène à rien, et l'opération est ignorée (le serveur la refusera) ;
  sinon les lignes deviennent la fusion, et non `data.lines`. Sans base,
  `data.lines` comme aujourd'hui. Un emprunt rendu ailleurs et relu par le
  miroir ne se montre ainsi pas rouvert en attendant le rejeu, et un retour
  relu sur une ligne non touchée n'est pas effacé de l'écran ;
- `describeOperation.ts` n'a pas à lire la base.

**Une jumelle, sur une table commune.** D37 n'est pas une règle du jeu, mais
la projection doit fusionner exactement comme le serveur, sans quoi l'écran
montrerait un état que le serveur n'écrira pas. `sameLoanLines`, prévue par la
première version de D37, devient `mergeLoanLines(base, target, current)` (dans
`loanDeck.ts`, à côté de `writeLineOf`), jumelle de `merge_loan_lines`. Elle
prend des lignes dont la clé est déjà canonique (côté client : impression,
langue en majuscules, clé de rangement ou de deck, « Non rangé » omis ou nommé
confondus) et rend la fusion ou les clés en conflit, dans le même ordre que le
serveur. Les deux lisent `backend/tests/fixtures/loan_merge_cases.json` : des
cas `{ name, base, target, current, expected }`, une ligne valant
`{ key, quantity, returns: [[jour, quantité], …] }` avec une clé abstraite
(`"K"`, `"K'"`), `expected` valant `{ merged: [...] }` (comparé sans ordre) ou
`{ conflicts: [clé, …] }` (dans l'ordre). Le texte du message n'est pas dans la
table : les noms viennent du catalogue au serveur et de la projection au
client ; un test de chaque côté vérifie le gabarit, au singulier et au
pluriel. La table reprend au moins M1 à M12 ci-dessous.

### Table de la fusion (pure, commune)

| Cas | Base | Cible | Serveur | Attendu |
| --- | --- | --- | --- | --- |
| M1 | K 2 | K 2 | K 2 | fusion K 2 |
| M2 | K 2 | K 2 | K 2, retour 1 | fusion K 2 avec le retour (non touchée, le serveur gagne) |
| M3 | K 2 | K 1, K' 1 | K 2 | fusion K 1, K' 1 (D24) |
| M4 | K 2 | K 1, K' 1 | K 2, retour 2 | conflit K (T10) |
| M5 | K 2, L 1 | K 1, K' 1, L 1 | K 2, L 1, retour 1 | fusion K 1, K' 1, L 1 avec son retour |
| M6 | K 2 | K 2 | K 2, M 1 | fusion K 2, M 1 (ligne ajoutée ailleurs gardée) |
| M7 | K 2, L 1 | K 2 | K 2, L 1, retour 1 | conflit L (retirée par le client, changée ailleurs) |
| M8 | K 2, L 1 | K 2 | K 2 | fusion K 2 (déjà retirée ailleurs) |
| M9 | K 2 | K 2, K' 1 | K 2, K' 2 | conflit K' (ajoutée des deux côtés, autrement) |
| M10 | K 2 | K 1, K' 1 | K 1, K' 1 | fusion K 1, K' 1 (même geste déjà appliqué) |
| M11 | K 2, L 1 | K 2, L 1 | K 2 | fusion K 2 (non touchée, retirée ailleurs) |
| M12 | K 2, L 1 | K 1, K' 1 (L retirée) | K 2, retour 1 ; L 1, retour 1 | conflits K puis L (ordre de la base) |

Retours comparés par jour : `K 2, retour 1` vaut deux exemplaires dont un
rendu un jour donné ; deux retours du même nombre à des jours différents
diffèrent.

### Table de cas (service)

À coder dans `backend/tests/test_lot14d_suites.py`, à la suite de R28. Les cas
acceptés prennent la suite de N43, les refus celle de R28. « Ailleurs » se joue
par un lot `/sync` ou une route en ligne d'avant le geste, sous une autre clé.

| Cas | Situation | Verdict | État attendu |
| --- | --- | --- | --- |
| N44 | T10 sans `base_lines` (file d'une v2.5.0) : retour complet ailleurs, puis ligne (1, 1) et `loan.update` qui met l'emprunt dans le deck | `applied`, `applied` | retour effacé, emprunt dans le deck, ligne (1, 0) : le comportement de la v2.5.0, gardé |
| N45 | N37 avec une base égale à l'état du prêt | `applied`, `applied` | celui de N37 |
| N46 | même lot : `loan.return` d'un exemplaire sur 3, puis ligne (1, 1) et `loan.update` dont la base porte ce retour | `applied` × 3 | ligne d'emprunt coupée, le retour sur la part sans deck |
| N47 | N40 suivi, dans le même lot, d'un second `loan.update` du même emprunt dont la base est les `lines` du premier, deck nommé par sa référence client | `applied` pour chacune | les deux affectations faites |
| N48 | base équivalente écrite autrement : lignes et retours dans un autre ordre, langue en minuscules, ligne « Non rangé » d'un prêt sortant sans rangement alors que le serveur porte son identifiant, et l'inverse | `applied` | la fusion vaut `lines` |
| N49 | emprunt dont une ligne entièrement rendue nomme un deck supprimé, non touchée ; `lines` met une autre ligne dans un deck | `applied` | la ligne rendue garde son deck |
| N50 | `PATCH /prets/{id}` avec une base à jour | 200 | les lignes de `lines` |
| N51 | (ancien R31) emprunt de deux cartes ; retour ailleurs sur la ligne B ; le geste met A dans un deck, base d'avant le retour | `applied`, `applied` | A dans le deck, B garde le retour saisi ailleurs |
| N52 | ligne ajoutée ailleurs au prêt (`loan.update` sans base, une impression de plus), puis geste sur une autre ligne, base d'avant | `applied` | la ligne ajoutée ailleurs est gardée |
| N53 | le même geste fait sur deux appareils (mêmes valeurs, autre clé), le second rejoué après le premier | `applied`, `applied` | une seule affectation, `proxy_quantity` baissée une fois, ligne du deck (1, 0) |
| N54 | ligne non touchée retirée ailleurs, ou sa quantité changée ailleurs | `applied` | la version du serveur gardée (absente, ou à sa nouvelle quantité) |
| N55 | l'opération de N45 renvoyée sous la même clé | `replayed` | état de N45 |
| R29 | T10 : retour complet ailleurs, puis ligne (1, 1) et `loan.update` dont la base est d'avant le retour | `applied`, `conflict` | message de D37 qui nomme la ligne sans deck ; ligne (1, 1), emprunt clos avec son retour, `proxy_quantity` inchangée |
| R30 | R29 sur un deck « Complet » sans autorisation (C42) : autorisation, ligne, emprunt, fermeture | `applied` × 2, `conflict` × 2 | deck autorisé, un proxy, emprunt clos |
| R31 | formulaire : quantité d'une ligne changée par le client, retour saisi ailleurs sur cette même ligne | `conflict` | message qui nomme la ligne ; le retour gardé |
| R32 | ligne retirée par le client (formulaire), changée ailleurs (retour ou quantité) | `conflict` | la ligne du serveur gardée |
| R33 | ligne de deck ajoutée par le client (2 exemplaires) alors qu'un autre appareil a mis 1 exemplaire du même emprunt dans le même deck | `conflict` | message qui nomme la ligne du deck (« deck {nom}#{discriminant} ») |
| R34 | même lot : `loan.return`, puis `loan.update` qui touche la ligne rendue, base sans ce retour | `applied`, `conflict` | le retour gardé |
| R35 | deux `loan.update` à la suite sur la même ligne, le premier refusé faute de proxies (R22), le second de base égale aux `lines` du premier | `conflict`, `conflict` | le second avec le message de D37 |
| R36 | ligne touchée en conflit, et cible qui manquerait aussi de proxies ; puis ligne touchée en conflit sur un prêt sortant que D12 refuserait | `conflict` | le seul message de D37, chaque fois |
| R37 | base qui nomme un deck inconnu, un deck d'un autre compte, une référence client jamais créée ou un rangement sur une ligne d'emprunt ; deux lignes de base qui se résolvent sur la même clé | `conflict` | message de D37, la ligne dite « source introuvable » pour les premières ; ni `not_found`, ni `unresolved_client_ref`, ni `invalid` |
| R38 | R24 (deck d'un import refusé dans `lines`), base à jour puis base périmée | `unresolved_client_ref` | la résolution de `lines` passe avant D37 |
| R39 | `base_lines` sans `lines`, `base_lines: null`, deux lignes de base identiques | 422 du lot ; 422 en ligne | rien d'écrit |
| R40 | `PATCH /prets/{id}` avec deux lignes en conflit et un `notes` | 409 | `detail` : « Lignes qui ont changé : … ; … », dans l'ordre de la base ; ni lignes ni notes écrites, `updated_at` inchangé |
| R41 | formulaire : `lent_on` repoussé au 10 et une ligne changée ; ailleurs, un retour du 5 saisi sur une autre ligne, non touchée | `invalid` (422 en ligne) | « Un retour précède le jour du prêt. » : la fusion est jugée, et D37 ne masque pas ce motif ; rien d'écrit |

R41 est le seul refus propre à la fusion qu'on sache provoquer. Le
prélèvement, les proxies du deck servi et le rangement se jugent par ligne,
donc par clé : une ligne gardée du serveur ne change pas ce qu'une ligne de la
cible peut prendre. D12 se juge par deck source, mais une ligne seule suffit
à le déclencher, sur le serveur comme dans la cible.

## D38, contrôle du style et débordements (2026-12-29)

T21 a montré un défaut que rien ne pouvait attraper : un nom de 60 caractères
sans espace sortait de la colonne « Qui » de « Mes prêts ». La CI contrôlait le
TypeScript et le rendu par les tests, mais pas les feuilles de style, et aucun
test ne mesurait une largeur. L'utilisateur a décidé le 2026-12-29 de faire
entrer dans la v2.5.1 trois contrôles : Stylelint sur le CSS, Prettier sur le
CSS seul, et un contrôle de débordement en e2e. Il a aussi décidé de corriger
tous les débordements trouvés, et d'ajouter la détection du chevauchement de
deux colonnes voisines.

### Stylelint et Prettier

- `npm run lint:css` lance Stylelint 18 avec `stylelint-config-standard`
  (`frontend/stylelint.config.mjs`). Chaque règle qui s'écarte de la
  configuration standard porte sa raison dans le fichier. La règle ajoutée
  refuse une valeur inconnue (`display: flexx`). Les règles retirées sont des
  préférences d'écriture (notation des couleurs, lignes vides, guillemets),
  plus `no-descending-specificity`, que l'ordre des feuilles par écran
  déclenche sans effet sur le rendu, et `media-feature-range-notation`, parce
  que `(width <= 439px)` n'est pas compris par Safari avant 16.4.
- `npm run format:css:check` lance Prettier 3 sur `src/**/*.css`, et sur rien
  d'autre (`.prettierignore`). Le TypeScript reste en dehors : le formater
  aurait réécrit tout le front pour un gain nul.
- Les deux contrôles tournent dans le job « Style et débordement » de la CI et
  dans `run.ps1 test` et `run.sh test`.
- Le premier passage a trouvé neuf sélecteurs ou propriétés en double, fusionnés
  dans `e5619a1` (par exemple `.filter-chips`, `.seat-list__sub` et
  `.topbar__actions`, chacun écrit deux fois dans `index.css`). Les feuilles ont
  été formatées dans le même commit.

### Contrôle de débordement

Le contrôle a ses deux projets Playwright, `overflow` et `desktop-overflow`,
hors de `npm run test:e2e` : `npm run test:overflow` les lance, dans le job
« Style et débordement » et dans `run.ps1 test` et `run.sh test`.

`tests/e2e-real/overflow.spec.ts` (390 et 320 px) et
`tests/e2e-desktop-real/overflow.spec.ts` (1440 px) remplissent un compte de
données longues (`seedScreens`) : un nom de 60 caractères sans espace, une
phrase longue, une carte et une extension aux noms longs, un deck à vampires.
Ils parcourent ensuite la Collection et ses rangements, « Mes prêts » et son
journal, les feuilles de prêt et d'emprunt, le détail d'un deck et de ses
lignes, « Prendre au stock », le Carnet, le Compte et la Synchronisation
(`walkScreens`). Chaque écran passe par `expectNoHorizontalOverflow`
(`tests/e2e-real/support/overflow.ts`), qui refuse trois choses :

- une page qui défile de côté ;
- une boîte ou une ligne de texte qui dépasse le bord de l'écran, ou d'un
  ancêtre qui coupe son contenu ;
- deux cellules voisines d'une même rangée qui se chevauchent
  (`measureOverlap`), le défaut de T21 au bureau.

Le contrôle ignore ce qui défile de côté par une règle CSS, le texte tronqué
exprès (`text-overflow: ellipsis`), ce qui est masqué pour les lecteurs
d'écran et le contenu des champs de saisie. Il a été éprouvé à l'envers : un
`white-space: nowrap` remis sur les noms le fait échouer au bureau comme au
téléphone. Les règles de la composition retirées le font échouer à 320 et
390 px. Le contrôle compte aussi la poubelle d'une ligne, posée en absolu, les
icônes et les boutons, et signale une cellule de texte écrasée à une largeur
nulle : sans cela, un nom disparu passait inaperçu.

### Corrections

Les écrans parcourus débordaient en plusieurs endroits, tous avant la v2.5.1 :

- « Mes prêts », le journal et la feuille de prêt (`loans.css`) : les
  suggestions de personnes, le nom d'un emprunt dans un deck, la colonne
  « Quoi » et l'en-tête d'une ligne de prêt ;
- les rangées de liste, les titres de page, l'en-tête des feuilles, les puces
  de filtre, les notes du stock et le Carnet (`index.css`) ;
- la composition d'un deck en mode modifiable, à 320 et 390 px. La colonne du
  nom tombait à une largeur nulle : les noms de cartes disparaissaient et les
  disciplines passaient sur le bouton `+`. Sous 440 px de section, le nom prend
  désormais une rangée à lui, au-dessus du stepper et des icônes. Sous 320 px,
  les disciplines d'un vampire passent sur deux rangs. Les rangées sont plus
  hautes qu'avant, et les disciplines ne s'alignent plus d'une carte à l'autre.
  La place réservée à la poubelle se calcule d'après la taille du bouton
  (`--row-end-size`), qui mordait de 2 px sur le nom ;
- « Mes prêts » et le journal à 320 px : la correction de T21 laissait la
  colonne « Qui » s'écraser à une largeur nulle, et le nom s'écrivait une
  lettre par ligne. Sous 440 px, « Prêté à … » ou « Emprunté à … » prend
  désormais une ligne à lui sous la carte, avec la date et l'échéance
  dessous. À 390 px, la colonne restait sinon à 65 px : « Marc Lefèvre » y
  tenait sur trois lignes. Deux autres formes ont été écartées par
  l'utilisateur après un essai sur captures : un défilement horizontal, qui
  cache le nom sans le signaler, et un nom coupé par « … » après son premier
  mot, qui laissait les noms ordinaires sur trois lignes.

Partout, un mot trop long revient à la ligne (`overflow-wrap: anywhere`) au
lieu de déborder, et les boutons et icônes qui le suivent gardent leur taille
(`flex: none`).

### Comparaison avant et après

Pour vérifier que ces corrections ne changent rien avec des données ordinaires,
`tests/visual-baseline/css-compare.spec.ts` parcourt les mêmes écrans avec des
noms courants et compare les images du CSS d'avant à celles de l'arbre, aux
trois largeurs (`npm run test:visual`, mode d'emploi en tête de
`compare-css.mjs`). Les images ne sont pas versionnées.

L'utilisateur a demandé le même jour d'en faire une étape de la CI, et de
réunir les contrôles de style dans un quatrième job, « Style et débordement ».
Sur une PR dont une feuille `src/**/*.css` diffère de la base commune, la CI
prend les captures « avant » (le CSS de la base) puis « après » (la tête de la
PR), avec le même code TSX, le même back et les mêmes données. Elle signale sans
bloquer : tableau dans le résumé du job, avertissement et images en artefact.
Elle n'échoue que si un build ou le parcours casse. Un pixel compte au-delà d'un
écart de couleur de 0,02 (`threshold`), une image au-delà de 8 pixels
(`maxDiffPixels`), pour laisser passer le bruit de rendu.

Résultat sur 56 images, contre le CSS de `e5619a1` : 18 diffèrent, dont deux
à 1440 px par le seul bruit de rendu (quelques pixels à 1/255 ou 4/255, qui
changent d'un passage à l'autre). Les 16 autres sont voulues, toutes à 320 et
390 px :

- 8 pour la composition d'un deck (détail, ligne avec carte empruntée,
  « Rendre », « Remplacer des proxies »), aux deux largeurs ;
- 4 pour « Mes prêts » et le journal, où « Qui » passe sur sa ligne ;
- 3 feuilles à 320 px (suggestions, prêt rempli, emprunt), pour la même
  cause : la feuille est identique, mais le texte de « Mes prêts » qui
  dépassait derrière elle a changé ;
- 1 pour la croix d'une puce de filtre, qui ne se tasse plus à 320 px.

Au bureau, rien ne change. Aucun mot ordinaire n'est coupé.

### Vulnérabilités npm

`npm audit` signalait sept vulnérabilités dans les dépendances de build et de
test (`cross-spawn`, `semver`, `terser`, `minimatch`, `glob`). Aucun de ces
paquets n'entre dans le bundle servi. Le verrou (`package-lock.json`) monte
leurs versions, et l'override de `glob` passe de `^13.0.6` à `glob` 14.0.9
avec `minimatch` 11.0.12, figés pour `workbox-build`. L'utilisateur a préféré
ces versions, publiées depuis un moment, aux dernières (`glob` 15.0.19,
`minimatch` 11.0.30), trop récentes.
`npm audit` rend 0. Le build, refait en Node 22.24.0 (celui du VPS) et en
Node 24, est identique octet pour octet à celui d'avant, `sw.js` et ses
97 entrées de precache compris.

### Limites de D38

- Le contrôle ne voit que les écrans de `walkScreens` et les données de
  `seedScreens`. Un écran qui n'y est pas, comme les parties, les tournois ou
  le bilan, n'est pas contrôlé. Pour l'étendre, ajouter une visite au parcours.
- Prettier ne formate pas le TypeScript, et Stylelint ne lit que les fichiers
  `.css` : un attribut `style` écrit dans un composant lui échappe.
- La comparaison d'images ne voit que ce que le CSS change : un changement de
  mise en page venu du TSX est le même des deux côtés. Un écran qui n'existe
  qu'après la modification est hors de portée, le parcours échouant côté
  « avant ».

## D39, le journal des versions depuis le menu du compte (2026-12-29)

L'utilisateur a demandé le 2026-12-29, après le déploiement de la branche sur le
staging, une entrée « Journal des versions » dans le menu déroulant du compte,
sous « Raccourcis ». Jusque-là, la page de D29 (`#/compte/versions`) ne
s'ouvrait que par un lien de l'écran Compte.

- Le menu du bureau (`AccountMenu.tsx`, variante `menu`) se lit désormais :
  Compte, Raccourcis `?`, Journal des versions, puis Se déconnecter sous le
  filet. Sans « Raccourcis », l'entrée suit « Compte ».
- L'entrée mène à la même page que le lien de l'écran Compte, qui ne change
  pas. Son icône, `ClockCounterClockwiseIcon`, n'est employée par aucune autre
  entrée du menu. `NotebookIcon` a été écartée : elle sert déjà au
  compte-rendu d'un tournoi et aux rangements.
- Au téléphone, le nom en haut de l'écran mène directement à l'écran Compte,
  sans menu déroulant. Rien n'y change.
- L'identifiant `account-menu-releases` s'ajoute au recensement des
  `data-testid`. Une addition ne fait pas échouer le contrôle, et la référence
  `testids-v2.5.1.txt` reste à 1309.
