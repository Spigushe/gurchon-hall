# v2.5.1 : suites des prêts et corrections : plan

> Statut : ouvert le 2026-12-28, après la mise en production de la v2.5.0 ; D24 à D29 décidés par l'utilisateur le même jour ; étape A (conception) faite le même jour, C37 à C53 plus bas, contrat inchangé dans sa forme (deux descriptions), Q8 et Q9 tranchées le même jour selon la proposition (D30, D31, [decisions.md](decisions.md)) ; étape B (service, #101 et cas de service) faite le même jour ; étape C faite le même jour, D24 puis jumelle de D25 ; étape D faite le même jour, avec D32 à D36 ([decisions.md](decisions.md)) ; étape E à faire ; D37 (garde de `loan.update`, un champ facultatif au contrat) décidée et posée au contrat le 2026-12-29, fusion ligne à ligne, table commune M1 à M12, cas N44 à N55 et R29 à R41 dans [decisions.md](decisions.md) ; D38 et D39 le 2026-12-29 ; livré en production le 2026-12-29 (PR #107 fusionnée en `98bc2d2`, tag `v2.5.1` sur le commit de clôture)
> Lot : suites du Lot 14b (v2.5.1), issues #100 à #106
> Voir aussi : [decisions.md](decisions.md), [../14b-prets/decisions.md](../14b-prets/decisions.md), [../14b-prets/plan.md](../14b-prets/plan.md), [../14b-prets/recette.md](../14b-prets/recette.md), [../../reference/deploiement.md](../../reference/deploiement.md)

La v2.5.1 reprend les sept issues ouvertes pendant la recette et la mise en
service de la v2.5.0. Quatre viennent de la recette du Lot 14b (#100 à #103),
deux de la CI (#104, #105) et une du déploiement (#106). Les décisions gardent
la numérotation du Lot 14b, dont elles prennent la suite : D24 à D29, détaillées
dans [decisions.md](decisions.md).

Le contrat ne change pas de forme : D24 passe par des écritures qui existent
(`deck_card.upsert`, `loan.update`), et D25 ne change que le texte d'un refus.
L'étape A l'a vérifié (C46, C53) : deux descriptions seulement, aucune
révision Alembic, aucune version Dexie, aucun type `/sync`. Depuis le
2026-12-29, D37 ajoute un champ facultatif, `base_lines`, à `LoanUpdate`
(donc à `PATCH /prets/{id}` et à `loan.update`), toujours sans révision,
version Dexie ni type nouveau.

## Issues et décisions

| Issue | Sujet | Décision | Couches |
| --- | --- | --- | --- |
| #100 | une carte empruntée sans deck entre dans un deck en un geste | D24 : partout (picker, `+`, « Prendre au stock », import VDB) | règles, hors ligne, interface |
| #101 | refus D12 et D20 lisibles ensemble | D25 : texte mis en forme, D12 compte les cartes prêtées | règles (back et jumelle), interface |
| #102 | boutons « Prêter » et « Emprunter » de la fiche d'une carte | D26 : icônes, ordre et style de « Mes prêts », libellés courts | interface |
| #103 | Carnet au téléphone : boutons sous le nom | D27 : boutons sur la ligne du nom | interface |
| #104 | `CatalogProvider` après la fin d'un test | D28 : correction de la cause | interface, tests |
| #105 | 15 avertissements de pytest | D28 : corriger, sans filtre global | back, tests |
| #106 | notes de toutes les versions manquées dans la popup | D29 : liste de releases, lecture sans jeton ; page « Journal des versions » depuis le Compte | déploiement, hors ligne, interface |
| recette T10 | un `loan.update` rejoué efface un retour saisi sur un autre appareil | D37 : `base_lines`, fusion ligne à ligne, refus si une ligne changée par le geste a changé ailleurs | contrat, back, hors ligne |

## Étapes

Ordre contract-first, comme au Lot 14b. Chaque étape finit par ses tests et
une entrée dans [decisions.md](decisions.md).

1. **A (architecte-contrat).** Concevoir D24 : ordre des sources (libres d'abord
   ou emprunts d'abord), écritures et leur ordre dans un même lot `/sync`,
   impression du proxy créé, interaction avec D12, D20, D21 et C19, ce que
   l'import VDB et la mise à jour depuis VDB font d'un emprunt, refus et
   rejeu. Concevoir le compte de D12 (D25) et le texte des deux refus, côté
   serveur et dans la jumelle, avec les tables de cas
   (`backend/tests/fixtures/lent_deck_cases.json`, `proxy_deck_cases.json`).
   Vérifier que le contrat ne change que dans ses descriptions. Questions
   ouvertes à poser à l'utilisateur.
2. **B (backend-fastapi).** D25 côté serveur (`vtes_rules.lent_deck_issues`,
   `proxy_deck_issues`, `services/loans.py`), et ce que A prévoit pour D24 au
   rejeu. #105 : les cinq avertissements de `test_schemas_write.py`, puis les
   dépendances (Starlette et `httpx`, `anyio`, slowapi), sans filtre global.
3. **C (pwa-offline).** D24 hors ligne : écritures du client dans la même
   transaction de la file, overlay, jumelle de D12 et D20 (`loanRules.ts`,
   `proxyRules.ts`, `loanChecks.ts`). D29 côté client : `parseReleaseNotes`
   accepte la liste et l'ancien objet, filtre par version (semver) et trie.
4. **D (frontend-react).** D24 dans les quatre chemins ; D25 à l'écran (une
   phrase par ligne, quantités en gras, formulaire et Synchronisation) ; D26,
   D27 ; D29 dans la popup ; #104 dans `CatalogProvider`.
5. **DevOps (devops-deploiement).** D29 dans `ops/roles/react_frontend` :
   lecture des releases publiques sans jeton, liste écrite dans
   `release-notes.json` à côté de l'objet actuel, échec de lecture sans
   effet sur le build ; fixture de `run.ps1 dev -UpdateNote`.
6. **E (qa-tests).** Tests des trois couches, e2e de D24 aux deux largeurs,
   recensement des `data-testid` (aucun ne disparaît), CRAP sans hausse,
   captures refaites (`docs/qa-baselines/lot14b-d2/`, Carnet), recette du
   staging (`recette.md`, à écrire).

Puis la clôture : `chore(release): v2.5.1`, release, déploiement, relevés,
`docs/CHANGELOG.md`, `CLAUDE.md`, `docs/README.md`, feuille de route.

## Conception de l'étape A (2026-12-28)

Prise par l'architecte le 2026-12-28, sur D24 et D25. La numérotation suit
celle du Lot 14b, qui s'arrête à C36. Le contrat ne change pas de forme : 84
opérations sur 52 chemins, 29 types `/sync`, 10 genres, aucun champ, aucune
révision Alembic, aucune version Dexie. Deux descriptions changent, celles du
séparateur des motifs d'un refus (C53). Deux points touchent l'usage et sont
posés en questions, avec la proposition appliquée en attendant : Q8 (C42) et
Q9 (C45), dans [decisions.md](decisions.md).

### Ce que le code fait aujourd'hui (relevé)

- **Picker** (`useAddDeckCard.ts`, `AddDeckCardForm.tsx`). Copies, « Dont déjà
  possédées », le reste en proxy. Les possédées se comptent sur les libres du
  rangement du deck (`useAvailableStock`, donc `availableStock`), où une carte
  empruntée n'entre jamais (C20). `saveDeckCard` range la ligne en proxy puis la
  prise (P11, `stockTakeWrites`), l'autorisation devant quand la ligne ajoute
  des proxies.
- **`+` d'un tableau** (`plusDecision`, `useDeckStockAvailability`). Un libre
  identique : un réel. Des libres d'une autre impression : le choix dans le
  détail (`CardLinesDetail`, `addFrom`, ou `replaceFrom` et `planReplaceOne` si
  la carte joue des proxies). Sinon un proxy si le deck les autorise, sinon
  rien. Aucun emprunt n'est lu.
- **« Prendre au stock », import et mise à jour depuis VDB** (`stockServe/`,
  `vdb/`). Des besoins par carte (`needsFromImport`, `needsFromDeck`,
  `deckRefreshModel.ts`), des sources qui sont les entrées libres de tous les
  rangements (`readStockSnapshot`), rangées par `orderSources`, rien de choisi
  d'avance (P2), un plan pur (`planStockServe` : `saved`, `dropped`,
  `transfers`, `takes`) que `orderDeckWrites` range en une transaction de la
  file. `useFreeCopies` et `hasFreeCopies` décident si le bouton ou la section
  s'affiche.
- **Couche hors ligne.** `checkLoanWrite` et `checkBorrowing` refusent un
  emprunt pour un deck absent, archivé ou sans assez de proxies de l'impression,
  sur la projection du moment de l'appel ; `updateLoan` range un `loan.update`
  seul. L'overlay applique la variation de proxies d'un emprunt à la position de
  l'opération dans la file (étape C2 du Lot 14b). `splitIntoDeck` et
  `unservedLines` (`features/loans/borrowDeckModel.ts`) coupent une ligne
  d'emprunt sans deck et listent celles qu'on peut mettre dans un deck.
- **Serveur** (`services/loans.py`). `update_loan` résout le deck d'une ligne
  d'emprunt par compte, références client admises par `/sync`
  (`_resolve_served_deck`), calcule par deck et par impression la différence
  d'exemplaires servis sur tout le prêt (`_borrowing_changes`), refuse une
  entrée sur un deck supprimé, archivé ou sans assez de proxies
  (`_check_borrowing`, 409), puis baisse `proxy_quantity` en passant par la
  décision du Lot 17 et la veille de `/sync` (`_apply_borrowing`). Un emprunt ne
  contrôle ni D12 ni D20. Rien n'est à changer au serveur pour D24.
- **Jonction des refus.** Le serveur joint par une espace :
  `games._check_tournament`, `tournaments.update_tournament` (trois blocs, où
  D12 lève avant que D20 soit regardé) et `loans._check_recorded_games`. Le
  client aussi : `LoanRefusedError`, `LentDeckError` et `ProxyDeckError`
  (`loanChecks.ts`). Les écrans montrent `action.error` dans un paragraphe
  (`GameForm`, `TournamentForm`, `GameDetail`, `TournamentDetail`),
  `LoanForm` liste ses `problems`, et Synchronisation affiche
  `rejection.message` dans `rejection-reason` (`RejectedOperations.tsx`, trois
  endroits).

### D24 : une carte empruntée entre dans un deck en un geste

**C37. Les libres d'abord.** Une carte empruntée est proposée après les
exemplaires libres de la collection, jamais avant : elle doit être rendue, et
un exemplaire possédé reste dans le deck après le retour. Concrètement : dans
les listes de sources, les cartes empruntées forment un groupe après tous les
rangements ; les compteurs se bornent dans cet ordre (`clampedPicks`), les
libres d'abord ; « Tout prendre dans Non rangé » n'en prend aucune ; le `+`
prend un libre identique avant tout. Rien n'est choisi d'avance (P2). Entre
deux cartes empruntées, l'ordre des impressions de `orderSources` (langue de la
ligne, langue la plus fournie, extension la plus récente), puis l'emprunt le
plus ancien.

**C38. Le proxy prend l'impression de la carte empruntée.** C19 veut la même
impression (carte, langue, extension) : la ligne écrite en proxy a donc celle
de la ligne d'emprunt, et aucun `deck_card.reprint` n'est nécessaire. Au
picker, choisir des cartes empruntées fixe la langue et l'extension à celles
de l'emprunt. Au `+` et dans le détail, une carte empruntée de l'impression de
la ligne y ajoute (q+1, p+1) ; d'une autre impression, elle écrit ou augmente
la ligne de son impression, comme `addFrom`. Dans le formulaire de service, le
plan la traite comme une prise : la ligne de même impression donne d'abord ses
proxies (`takeOnOwnLine`), sinon des proxies d'une autre impression passent à
la ligne de l'impression empruntée (`takeOnOtherLines`, q−n et p−n d'un côté,
q+n et p+n de l'autre). Seule l'exécution change : un `loan.update` au lieu
d'un second `deck_card.upsert`.

**C39. Les écritures et leur ordre.** Une seule transaction de la file
(`Outbox.enqueueAll`), dans cet ordre :

- d'abord les écritures d'aujourd'hui (`orderDeckWrites`, ou P11 pour le
  picker et le `+`) : l'autorisation devant la première ligne en proxy, les
  lignes, où la carte empruntée compte comme un proxy, les transferts, les
  prises ;
- puis un `loan.update` par emprunt touché, dont `lines` donne la liste
  complète des lignes du prêt, coupées (C40) ;
- enfin, si le deck n'autorisait pas les proxies avant le geste et que le plan
  n'en laisse aucun, `deck.update` `proxy_allowed: false` (C42, Q8).

Le `loan.update` est la dernière écriture de sa ligne de deck dans la
transaction. Une prise est un `deck_card.upsert` à quantité de proxies
absolue : rangée après l'emprunt, elle garderait la carte empruntée parmi les
réels et remettrait le proxy, si bien que c'est un exemplaire possédé qui
retournerait au stock à la place du proxy.

« Dans le même lot `/sync` » se lit donc « dans la même transaction de la
file, dans cet ordre ». La transaction part d'ordinaire en un lot, mais le
moteur coupe la file à 200 opérations sans regarder les transactions, et la
bissection d'un 422 la coupe aussi (`docs/reference/sync.md`, section « Lot
Import VDB », « Limite connue »). L'ordre se garde d'un lot à l'autre, et la
garantie tient (C44).

**C40. Une part, plusieurs emprunts, un emprunt de plusieurs lignes.** Un
emprunt qui ne couvre qu'une part laisse le reste en proxy, ou aux libres que
l'utilisateur a choisis. Une ligne d'emprunt dont une part seulement entre est
coupée en deux, comme `splitIntoDeck` : le reste sans deck garde les retours,
la part qui entre n'en a aucun. Chaque emprunt est une source à part, et chaque
emprunt touché reçoit un seul `loan.update` dans la transaction, avec toutes
les coupes du geste : deux `loan.update` calculés sur le même état
s'écraseraient, `lines` étant un état complet. Une coupe vers un deck que la
même impression du même emprunt sert déjà s'ajoute à cette ligne (`addLine`) :
deux lignes de même impression et de même deck feraient refuser le lot en 422.
Les lignes non touchées sont réécrites telles quelles, retours compris.

**C41. Les lignes de l'emprunt se calculent sur l'état d'après les lignes du
deck.** L'écran passe des intentions (l'emprunt, l'impression, le nombre). La
couche hors ligne calcule les lignes du `loan.update` et les contrôle
(`checkLoanWrite`) sur la projection augmentée des opérations qui le précèdent
dans la transaction (`project` est pur) : sur la projection d'avant,
`checkBorrowing` refuserait, les proxies n'existant pas encore. Un refus avant
la file refuse tout le geste, rien n'est rangé (`LoanRefusedError`, avec ses
raisons). Les fonctions pures `unservedLines` et `splitIntoDeck` descendent dans
`frontend/src/offline/vtes/`, et « Remplacer par une carte empruntée » (D2 du
Lot 14b) les y reprend. Les sources se lisent sur la projection d'avant le
geste : une carte empruntée qu'une mise à jour depuis VDB fait sortir du deck
dans la même transaction (C23) n'est pas proposée par ce geste-là. Elle reste
dans « Mes prêts », et « Prendre au stock » la propose ensuite.

**C42. Un deck qui n'autorise pas les proxies (Q8).** C'est le cas de tout
deck « Complet » depuis le Lot 17, qui perd son autorisation en le devenant.
Proposition appliquée : la carte empruntée lui est proposée quand même. La
transaction pose l'autorisation devant la ligne, comme aujourd'hui pour toute
ligne qui ajoute des proxies, puis la referme après l'emprunt (dernière écriture de C39)
si le plan ne laisse aucun proxy dans le deck. Au picker, sans autorisation,
les copies se partagent entre possédées et empruntées, sans proxy. La
fermeture n'a lieu que pour un deck qui n'autorisait pas les proxies avant le
geste. Elle ne fait pas double emploi avec D21 : la veille de `/sync` ne retire
l'autorisation qu'à un deck passé d'« En préparation » à « Complet » sur le lot,
pas à un deck déjà « Complet » au début du lot, ni à un deck qui reste « En
préparation ». Variante : ne pas proposer de carte empruntée à ces decks,
comme « Pour un deck » (D19) ne propose d'ajouter un proxy qu'à un deck qui les
autorise.

**C43. D21, D12, D20, D23 et C19.** Rien ne change dans ces règles :

- D21 : la carte empruntée compte comme réelle. Un deck qui autorisait les
  proxies, « En préparation » à sa première écriture du lot, et que le geste
  rend « Complet », perd son autorisation en fin de lot (`settle_proxy_watch`).
  Hors ligne, le statut n'est pas recalculé (limite du Lot 17). Les phrases qui
  annoncent la chute de l'autorisation (`importSheetModel.ts`) comptent la carte
  empruntée comme réelle : le `remaining` du plan le fait déjà, puisqu'elle
  consomme un proxy remplaçable.
- D12 : une carte empruntée ne se prête pas (C20) et n'entre pas dans D12.
- D20 : la carte compte comme réelle si elle est dans le deck du premier au
  dernier jour. Le jour retenu est le `lent_on` du prêt, pas le jour où la carte
  entre dans le deck : rien ne date l'affectation, sans colonne nouvelle. Une
  carte affectée pendant un tournoi de plusieurs jours est donc comptée présente
  dès le premier. C'est déjà vrai de « Remplacer par une carte empruntée »
  depuis la v2.5.0, ne joue que pour un tournoi en cours, et reste une limite.
- D23 et C23 : une fois dans le deck, la carte suit le « − » et les retraits
  comme toute carte empruntée.
- C19 : la carte n'entre toujours qu'à la place d'un proxy ; le geste écrit
  lui-même ce proxy.

**C44. Refus au rejeu et bissection.** Rien de nouveau au serveur, chaque
opération reçoit son verdict :

- ligne appliquée, emprunt refusé (`conflict` : plus assez de proxies parce
  qu'une autre écriture a changé la ligne, deck archivé ou supprimé entre-temps ;
  `not_found` : emprunt supprimé sur un autre appareil ; `unresolved_client_ref`
  : deck d'un import refusé) : la ligne reste en proxy, l'emprunt sans deck, le
  deck garde son nombre de cartes. Le refus se voit dans Synchronisation, et le
  geste se refait par « Prendre au stock » ou « Remplacer par une carte
  empruntée ». Avec C42, la fermeture de l'autorisation est alors refusée elle
  aussi (`conflict`, un proxy reste) : le deck garde le proxy et l'autorisation ;
- ligne refusée (deck archivé) : l'emprunt est refusé à son tour, faute de
  proxies, et rien ne bouge ;
- la même opération rejouée rend `replayed` ; les mêmes valeurs sous une autre
  clé ne changent rien, `loan.update` étant un état ;
- un lot coupé entre la ligne et l'emprunt (200 opérations, ou bissection d'un
  422) donne le même résultat : le premier lot finit avec un proxy, le deck est
  donc « En préparation » à sa première écriture du second, que la veille juge
  comme si tout était dans un lot ;
- limite héritée : `loan.update` réécrit les lignes et leurs retours, dernière
  écriture gagnante. Un retour saisi sur un autre appareil entre le geste et son
  rejeu est écrasé, comme pour toute modification d'un prêt depuis la v2.5.0.
  S'en garder demanderait une version du prêt dans la forme, hors de portée.

*Amendé le 2026-12-29 par D37* ([decisions.md](decisions.md)), après l'échec
de T10 sur le staging : `loan.update` gagne `base_lines`, l'état des lignes
d'où `lines` a été calculé. Le serveur fusionne ligne à ligne : il ne réécrit
que les lignes que le geste a changées, garde les autres telles qu'il les a,
et refuse tout (`conflict`, rien d'écrit) si une ligne changée par le geste a
changé ailleurs depuis. La limite héritée ne vaut plus que pour une opération
sans `base_lines`, rangée par une v2.5.0. Le troisième point reste vrai : les
mêmes valeurs sous une autre clé trouvent le serveur déjà dans l'état voulu,
et sont appliquées sans rien changer. Un refus de D37 suit le chemin du
premier point : ligne en proxy, emprunt tel que le serveur l'a, fermeture de
C42 refusée.

**C45. À l'écran.** Une carte empruntée proposée se montre toujours avec
`HandArrowDownIcon`, l'icône d'« Emprunter » (D26), le texte « Empruntée à
{personne} » (`personName`, « … » tant que le carnet n'est pas lu), son
impression (langue · extension) et son nombre. Par chemin :

- picker : un compteur « Dont empruntées » après « Dont déjà possédées »,
  affiché seulement si la carte a des exemplaires empruntés sans deck, avec
  l'indication « Empruntée à Paul : 1 en EN · Third Edition, sans deck. ». Si
  l'emprunt est d'une autre impression que celle choisie, l'indication reste et
  un bouton « Prendre cette impression » la sélectionne. La disponibilité
  devient « Disponible en collection : 2 exemplaires · 1 empruntée · 1 proxy » ;
- `+` et détail d'une carte : un groupe « Cartes empruntées » après les
  exemplaires du stock, une puce par emprunt et impression, « Empruntée à
  Paul · EN · TR · 1 ». Quand la carte joue des proxies (`replacesProxy`), la
  puce remplace un proxy au lieu d'ajouter une carte, comme « Remplacer par une
  carte empruntée ». Le `+` ne prend jamais une carte empruntée d'office : sans
  libre identique, s'il y a une carte empruntée sans deck, il ouvre le choix
  (`plusDecision` rend `choose`), où elle est proposée à côté des libres et
  d'« Un proxy » (Q9) ;
- « Prendre au stock », import et mise à jour depuis VDB : un groupe « Cartes
  empruntées » après les rangements, une rangée par emprunt et impression,
  « Empruntée à Paul · EN · Third Edition », un compteur comme les autres. Le
  bouton « Prendre au stock » s'affiche aussi quand seule une carte empruntée
  est proposée (`useFreeCopies`, `hasFreeCopies`) ;
- le résumé et le retour du geste : « 1 carte empruntée à Paul entre dans le
  deck à la place d'un proxy : elle reste dans « Mes prêts » jusqu'à son
  retour. », ou « 2 cartes empruntées (à Paul, à Marie) entrent dans le deck à
  la place de proxies : elles restent dans « Mes prêts » jusqu'à leur
  retour. » ;
- ensuite, la ligne du deck porte l'icône « empruntée » et son nombre, et « Mes
  prêts » dit le deck servi, comme depuis la v2.5.0.

**C46. D13 amendée, sans forme nouvelle.** Une carte empruntée reste hors des
libres : elle ne se prête pas, ne compte pas dans « Non rangé » ni dans
`availableStock`, et ne prélève rien dans la collection. Elle est proposée pour
un deck par les quatre chemins, à part des libres. Les opérations sont celles
d'aujourd'hui (`deck.update`, `deck_card.upsert`, `deck_card.delete`,
`stock.transfer`, `loan.update`) ; une ligne d'emprunt de `loan.update` qui
nomme un deck par sa référence client (import) est admise depuis C28. Les
champs nouveaux de la couche hors ligne (les emprunts à mettre dans le deck,
pour `importDeck`, `refreshDeck`, `serveDeckFromStock` et `saveDeckCard`) ne
sont pas dans le contrat. Une file de la v2.5.0 se rejoue telle quelle.

### D25 : D12 compte ses cartes, les deux refus se lisent

**C47. Le compte de D12.** Pour un tournoi de `start` à `end` (un seul jour
sans `end`, ou si `end` précède `start`), une ligne prêtée depuis le deck
compte les exemplaires dehors au moins un jour du tournoi. Comme une carte ne
revient jamais d'elle-même sur une ligne, c'est le nombre dehors au premier
jour où la ligne et le tournoi se recouvrent : zéro si la ligne est prêtée
après le dernier jour, sinon sa quantité moins les retours faits au plus tard
ce premier jour (`first = max(start, lent_on)` ; une carte rendue un jour est
revenue ce jour-là), jamais sous zéro. Le deck compte la somme de ses lignes ;
D12 refuse dès qu'elle est positive, exactement quand une ligne court pendant
le tournoi au sens de `loan_runs_during` (propriété testée). La somme compte
deux fois un exemplaire rendu puis reprêté pendant un tournoi de plusieurs
jours, sur deux lignes : on ne sait pas que c'est le même, et le cas est rare.
Les exemplaires passés sur « Non rangé » par D14 ne comptent pas (C7, comme
aujourd'hui).

Dans `vtes_rules.py` : `LentCopies` (jour du prêt, quantité, retours), comme
`BorrowedCopies` ; `lent_copies_during(copies, start, end) -> int` ;
`tournament_lent_count(lines, start, end) -> int` ; `lent_deck_issues(event_tier,
start, end, lines: Iterable[LentCopies], label="Ce deck")`, qui prend des
`LentCopies` au lieu des `LoanSpan`. `LoanSpan`, `loan_line_closed_on` et
`loan_runs_during` restent, pour la table « blocked » et la propriété. Jumelle
dans `loanRules.ts` : `LentCopies { lentOn, quantity, returns }`,
`lentCopiesDuring`, `tournamentLentCount`, `lentDeckIssues`. Les appelants
passent les retours de chaque ligne : `loans._spans_by_deck` (à renommer) et
`lentDeckProblems` lisent déjà les lignes et leurs retours.

**C48. Le texte des deux phrases.** Singulier pour une carte, pluriel au-delà ;
le nom du deck reste `nom#discriminant` :

- D12, une carte : « Grinder#0002 a 1 carte prêtée pendant le tournoi : il ne se
  joue pas en championnat national, en Grand Prix ni en championnat
  continental tant qu'elle est prêtée (avec un proxy à sa place, il ne serait
  pas admis). »
- D12, plusieurs : « Grinder#0002 a 3 cartes prêtées pendant le tournoi : il ne
  se joue pas en championnat national, en Grand Prix ni en championnat
  continental tant qu'elles sont prêtées (avec des proxies à leur place, il ne
  serait pas admis). »
- D20, une carte : « Grinder#0002 joue 1 carte proxy pendant le tournoi : les
  proxies ne sont pas admis en championnat national, en Grand Prix ni en
  championnat continental (VEKN 4.5). Une carte empruntée ne compte comme
  réelle que si elle est dans le deck du premier au dernier jour du tournoi. »
- D20, plusieurs : la même phrase avec « joue 2 cartes proxy ».

Les quantités en gras sont « 1 carte prêtée », « 3 cartes prêtées », « 1 carte
proxy », « 2 cartes proxy ». « Proxy » reste invariable dans « cartes proxy »,
comme le demande D25. D12 à rebours garde son préfixe : « Tournoi « Grand Prix
de Paris » : Grinder#0002 a 1 carte prêtée pendant le tournoi : … ».

**C49. Un motif par ligne.** Les motifs d'un même refus se séparent par un
saut de ligne (`\n`), au serveur comme au client, D12 avant D20. Au serveur :
`games._check_tournament`, les trois blocs de `tournaments.update_tournament`
et `loans._check_recorded_games`, donc toutes les listes de motifs d'un 409
(mono-deck, deck de finale et classement compris). Au client : le message de
`LoanRefusedError`, `LentDeckError` et `ProxyDeckError` (`reasons` et
`problems` ne changent pas). Une phrase de D20 compte deux phrases sur une même
ligne : la ligne, c'est le motif. Un refus déjà enregistré par une v2.5.0, joint
par une espace, s'affiche sur une ligne, sans conversion. Une coquille v2.5.0
affiche le saut de ligne comme une espace, comme aujourd'hui.

**C50. Le gras sans champ nouveau.** L'écran coupe le message sur `\n` : chaque
ligne est un bloc, séparé du suivant par un espace vertical. Dans chaque ligne,
il met en gras (`<strong>`) ce que trouve l'expression
`/\d+ cartes? (?:prêtées?|proxy)(?= pendant le tournoi)/g`, ancrée sur
« pendant le tournoi » : un nombre ailleurs (le discriminant, « VEKN 4.5 », le
nom d'un tournoi) ne l'est pas. Une seule fonction pure, par exemple
`refusalLines(message)`, rend les lignes et leurs morceaux, et un composant les
affiche : formulaire de partie, formulaire et détail de tournoi, détail de
partie (`action.error`), problèmes de `LoanForm`, et les trois
`rejection-reason` de `RejectedOperations.tsx`. Les `data-testid` restent sur
les mêmes éléments ; le contenu d'un `<p>` devient des `<span>` en bloc, ou le
`<p>` un `<div>`. Sa table de test est la section « messages » des deux tables
communes (champ `strong`), si bien que l'expression suit le texte du serveur.

**C51. Un tournoi qui entre en championnat dit D12 et D20 ensemble.**
`tournaments.update_tournament` lève aujourd'hui D12 seul quand les deux
s'appliquent, D20 n'étant pas regardé. Il réunit désormais les deux listes
dans un seul 409, D12 d'abord, quand le niveau entre dans les trois
championnats. La jumelle le fait déjà (`guardChampionship`, `LentDeckError`
avec les deux séries). Un changement de dates seul ne juge que D12, comme
avant.

**C52. D12 à rebours compte les lignes du prêt écrit.** Au serveur, un motif
par deck et par tournoi, sur les lignes du prêt saisi ou modifié tirées de ce
deck ; au client, `checkRecordedGames` donne aujourd'hui un motif par ligne et
se regroupe par deck comme le serveur. Les autres prêts du deck ne comptent
pas : une partie de championnat enregistrée garantit qu'aucun ne courait
pendant ce tournoi (D12 l'aurait refusée), sauf après un déplacement de D14
(C7).

**C53. Contrat.** Deux descriptions changent, à l'étape A :
`ErrorResponse.detail` et `SyncOperationError.message` disent que les motifs
se séparent par un saut de ligne. `contracts/openapi.json` est régénéré
(`scripts/export_openapi.py`), puis `frontend/src/api-client/schema.d.ts`
(`npm run generate:client`) ; seuls ces commentaires changent. Les
descriptions des 409 des routes de parties et de tournois ne citent pas le
texte des refus et ne changent pas.

### Table de cas

Règles, tables communes (`backend/tests/fixtures/`), lues par les deux
jumelles :

- `lent_deck_cases.json`, section « count » nouvelle (`start`, `end`, `lines` en
  `{lent_on, quantity, returns}`, `expected` le compte) : ligne de 2 sans retour,
  2 ; ligne de 3 dont 1 rendu la veille, 2 ; ligne de 2 dont 1 rendu le premier
  jour, 1 ; Grand Prix de deux jours, ligne de 2 dont 1 rendu le second jour, 2 ;
  ligne de 1 prêtée le second jour d'un Grand Prix de deux jours, 1 ; ligne
  prêtée le lendemain, 0 ; ligne soldée la veille, 0 ; ligne soldée le premier
  jour, 0 ; deux prêts du deck de 1 et 2, 3 ; tournoi de trois jours, un
  exemplaire rendu le deuxième jour et reprêté le même jour sur une autre ligne,
  2 (la somme, C47) ; trop rendu, 0 ; fin avant le début lue comme un seul jour.
  La section « blocked » garde sa forme : chaque durée s'y lit comme une ligne
  d'un exemplaire, rendue le jour de `closed_on`, et `bool(issues)` doit valoir
  `expected`.
- `lent_deck_cases.json` et `proxy_deck_cases.json`, section « messages »
  nouvelle (`tier`, `label`, `lines`, `expected` le texte exact, `strong` la
  quantité à mettre en gras) : D12 à 1 et à 3 cartes, D20 à 1 et à 2 cartes.

Forme des sections ajoutées à l'étape B, que la jumelle reprend telle quelle
(dates en AAAA-MM-JJ, `end` nul pour un seul jour, `returns` en
`[[jour, exemplaires], …]`) :

- `count` : `{ name, start, end, lines: [{ lent_on, quantity, returns }],
  expected }`, `expected` étant le résultat de `tournament_lent_count` ;
- `messages` des deux tables : `{ name, tier, start, end, label, lines,
  expected, strong }`. `lines` sont des `LentCopies`
  (`{ lent_on, quantity, returns }`) dans `lent_deck_cases.json`, et des lignes
  de deck (`{ proxy_quantity, borrowed: [{ lent_on, quantity, returns }] }`)
  dans `proxy_deck_cases.json`. Le refus rend un seul message, égal à
  `expected` ; l'expression de C50 n'y trouve que `strong`. `start` et `end`
  s'ajoutent aux champs prévus, les deux fonctions les demandant.

Service, dans un fichier de tests du lot (`backend/tests/test_lot14d_suites.py`
par exemple). Les cas de D24 sont verts dès qu'ils sont écrits, aucun code du
serveur ne changeant ; ceux de D25 le deviennent à l'étape B.

| Cas | Ce qui est fait | Verdict | Ce qui doit tenir |
| --- | --- | --- | --- |
| N37 | ligne neuve (1, 1) puis `loan.update` qui met l'emprunt dans le deck, même lot | `applied`, `applied` | ligne (1, 0), emprunt qui nomme le deck, libres inchangés |
| N38 | emprunt de 3, dont 1 entre | `applied` | ligne d'emprunt coupée (2 sans deck avec les retours, 1 pour le deck) |
| N39 | même carte, un libre et une carte empruntée : ligne (2, 2), prise d'un exemplaire, emprunt d'un | `applied` × 3 | ligne (2, 0), un possédé prélevé, un emprunté |
| N40 | import d'un deck légal dont toutes les cartes sont prises au stock sauf une, empruntée : `deck.create` par référence client, lignes en proxy, prises, `loan.update` qui nomme le deck par sa référence | `applied` pour chacune | deck « Complet », autorisation retirée en fin de lot (D21) |
| N41 | emprunt de deux lignes (deux cartes) mis dans le deck par un seul `loan.update` | `applied` | les deux lignes du deck baissent de leurs proxies |
| N42 | deck « Complet » sans autorisation : autorisation, ligne (1, 1), emprunt, fermeture (C42) | `applied` × 4 | deck sans autorisation, ligne (1, 0) empruntée |
| N43 | N40 coupé en deux lots avant l'emprunt | `applied` pour chacune | même état qu'en N40, autorisation retirée à la fin du second lot |
| R22 | proxies retirés par une écriture plus haut, puis l'emprunt ; avec C42, la fermeture | `conflict` ; `conflict` | ligne en proxy, emprunt sans deck, autorisation gardée |
| R23 | emprunt supprimé avant le rejeu | `not_found` | ligne en proxy |
| R24 | import dont la `deck.create` est refusée | `unresolved_client_ref` pour la ligne et l'emprunt | rien n'est écrit |
| R25 | partie de Grand Prix avec un deck à 2 cartes prêtées et 1 proxy | 409 | `detail` : la phrase de D12 (2 cartes), `\n`, celle de D20 (1 carte) |
| R26 | R25 par `/sync` | `conflict` | même message |
| R27 | tournoi passé en Grand Prix, D12 et D20 | 409 | un seul refus, les deux motifs, D12 d'abord (C51) |
| R28 | prêt saisi après une partie de Grand Prix, deux lignes du même deck (1 et 2) | 409 | « Tournoi « … » : … a 3 cartes prêtées … », un motif par tournoi, séparés par `\n` |

### Ce que les étapes suivantes ont à faire

**B (backend-fastapi).** `LentCopies`, `lent_copies_during`,
`tournament_lent_count` et le nouveau `lent_deck_issues` (C47), les phrases de
C48 dans `lent_deck_issues` et `proxy_deck_issues`, les sections « count » et
« messages » des deux tables et leurs tests (`test_vtes_rules_loans.py`,
`test_vtes_rules_proxies.py`, dont les deux tests qui lisent le début du
message). `loans._spans_by_deck` et `_check_recorded_games` passent des
`LentCopies` (C52). Le séparateur `\n` aux quatre endroits de C49, et C51 dans
`tournaments.update_tournament`. Les cas N37 à N43 et R22 à R28. Les tests qui
lisent les anciennes phrases (« a une carte prêtée », « proxy(s) ») dans
`test_lot14b_loans.py` et ailleurs. Puis #105.

**C (pwa-offline).** La jumelle de C47 et C48 dans `loanRules.ts` et
`proxyRules.ts`, sur les deux tables ; `lentDeckProblems` passe des
`LentCopies` ; `checkRecordedGames` regroupé par deck (C52) ; le séparateur dans
les trois classes d'erreur (C49). Pour D24 : les intentions d'emprunt sur
`importDeck`, `refreshDeck`, `serveDeckFromStock` et `saveDeckCard` ; le calcul
des lignes de `loan.update` (un par emprunt, coupes réunies, C40) et leur
contrôle sur la projection augmentée des opérations qui précèdent (C41) ; la
transaction dans l'ordre de C39, fermeture de C42 comprise ; une lecture des
exemplaires empruntés sans deck par carte et impression (`unservedLines`
descendu de `features/`, avec `splitIntoDeck`) ; les tests de rejeu (file
coupée, emprunt refusé) contre le serveur factice, qui doit modéliser
`loan.update` sur un deck. Aucune version Dexie.

**D (frontend-react).** D24 dans les quatre chemins (C38, C45) : compteur
« Dont empruntées » du picker, puces du détail et `plusDecision`, groupe
« Cartes empruntées » des formulaires de service et du plan
(`stockServeSources.ts`, `stockServePlan.ts`, où une carte empruntée se
consomme comme une prise et s'exécute en emprunt), résumés et retours, bouton
« Prendre au stock » ; D25 à l'écran (C50) par une seule fonction et un seul
composant, testés sur la section « messages » des tables. Puis D26, D27, D29
et #104 selon le plan. Aucun `data-testid` ne disparaît ; ceux qui s'ajoutent
entrent au recensement.
