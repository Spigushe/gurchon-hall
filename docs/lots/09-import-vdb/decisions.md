# Décisions : Lot 9, Import de decks depuis VDB

> Statut : clos le 2026-11-17, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 9, Import de decks depuis VDB
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 9 (P1 à P10 tranchées par l'utilisateur le 2026-11-13 à
l'étape A0, décisions A1 à A8 de conception ; plan, livraisons par étape et écarts dans
`docs/lots/09-import-vdb/plan.md`, qui fait foi pour le détail ; pas de handoff, écrans
validés sur captures dans `docs/qa-baselines/lot9-mobile-390x844/` et
`lot9-desktop-1440x900/`) :

- Une liste se lit dans le navigateur, un lien de deck par le serveur (P1, P3). Un
  texte collé, un fichier `.txt` ou une adresse qui porte la liste se lisent et
  s'apparient contre le miroir, hors ligne. L'adresse d'un deck VDB
  (`vdb.im/decks/<id>`) se lit par `GET /vdb/decks/{id}`, en ligne, alors que le
  navigateur aurait pu appeler VDB lui-même (CORS ouvert) : un seul endroit à adapter
  si l'API non documentée de VDB change, et le lien gardé est de toute façon une
  donnée du serveur. Hors ligne, un message remplace l'aperçu et invite à coller le
  texte exporté. Dans tous les cas, le deck s'écrit par la file, jamais par le
  serveur.
- **Formats (P2)** : `TEXT`, `TWD` (avec ou sans indications), `JOL`, `LACKEY`, et
  toute ligne « quantité, puis nom » ; l'adresse avec la liste et l'adresse d'un deck.
  Écartés : l'`XLSX` et l'adresse d'Amaranth. Les `tags` de VDB ne sont pas repris.
- **Appariement (P4, A2)**, en fonctions pures sur une table de cas commune
  (`frontend/tests/fixtures/vdb-import-cases.json`, prête pour un jumeau Python) :
  identifiant VEKN, puis `(ADV)`, puis groupe écrit (`(G6)` ou `Clan:6`), puis nom
  seul. La clé de nom reprend la minification de VDB sur `foldText`, plus ł, ø, œ et
  les tirets longs ; elle ne fait aucune collision sur le catalogue complet. Un nom
  seul de l'un des **quinze vampires réimprimés** prend la version que le reste de la
  crypte rend légale (« groupe déduit de la crypte »), tranchée nom par nom ; à défaut,
  la version d'origine, comme VDB (« version supposée : G2 ; écrire (G6) pour
  l'autre »). Énumération plafonnée à 4096 combinaisons. Écart volontaire à VDB : une
  ligne mal formée finit au rapport avec son numéro au lieu de lever une exception, et
  l'en-tête d'un export (« 13 players » de `TWD`) n'est jamais lu comme une carte.
- Tout entre en proxy (P5, P6). Le deck importé reçoit `proxy_allowed`, chaque
  carte une seule ligne tout en proxy, dans la langue choisie à l'aperçu (EN par
  défaut) et sous sa dernière extension (D2a du Lot 4). Rien n'est pris au stock ni
  acheté ; la conversion se fait ensuite dans le deckbuilder. Effet de bord voulu : un
  import ne peut pas être refusé au rejeu pour exemplaires insuffisants. Prendre au
  stock ou acheter attend les retours après la mise en ligne
  (réserve d'idées de `docs/roadmap.md`).
- Nom, notes, archétype, statut (P7 ; les notes amendées en v2.7.1, voir plus bas). Nom de la liste, modifiable, « Deck
  importé » à défaut ; archétype choisi parmi les six ; toujours en brouillon ; notes
  « Auteur : … », la description, puis « Importé de VDB le … » pour un deck non lié,
  **modifiables dans l'aperçu**, ce qui règle les descriptions longues sans règle de
  coupe. Le Markdown reste brut. En passant, le détail d'un deck garde les sauts de
  ligne des notes, et « Modifier le deck » les édite dans une zone de texte.
- Le lien gardé et la mise à jour depuis VDB (P7, P8, A6). Un deck importé par
  l'adresse d'un deck garde `deck.vdb_deck_id` (R14), et son détail montre le lien.
  « Mettre à jour depuis VDB », en ligne seulement, montre les changements avant
  d'écrire : le deck repasse en brouillon ; une carte nouvelle entre en proxy (EN,
  dernière extension) ; une hausse sur une seule ligne s'y ajoute en proxies ; une
  baisse sur une seule ligne suit le `−` du deckbuilder (`lowerLine`, exemplaires
  réels rendus d'abord) ; une carte dont la quantité change alors que le deck la joue
  sur **plusieurs lignes** est refaite en une ligne tout en proxy, avec un message ;
  une carte retirée chez VDB est retirée ; une carte inchangée n'est pas touchée ;
  nom, notes et archétype ne bougent pas. Refusée pour un deck archivé ; les versions
  jouées ne bougent pas. « Appliquer » recalcule le plan sur le deck relu dans la
  base. Écart à P7 : si le deck n'autorise plus les proxies et que la mise à jour en
  écrit, elle lui rend l'autorisation, et l'écran le dit, sans quoi le serveur
  refuserait les lignes. Coller l'adresse d'un deck VDB déjà lié propose de mettre ce
  deck à jour au lieu d'en créer un second ; un texte crée toujours un deck neuf, non
  lié.
- Une saisie, une transaction de la file (A4). Le cœur générique gagne
  `Outbox.enqueueAll`, qui range plusieurs opérations dans l'ordre en une transaction
  IndexedDB, avec les contrôles d'`enqueue` étendus au lot (clé ou référence réservée
  répétée) ; rien n'y nomme un deck, et `enqueue` n'en est plus qu'un cas. L'adaptateur
  gagne `actions.importDeck` et `actions.refreshDeck`, les retraits passant avant les
  écritures pour qu'une carte refaite reprenne la clé d'une ligne retirée. Le rejeu
  reste opération par opération : la transaction protège la saisie, pas l'application
  côté serveur. Écarté : un `deck.import` atomique côté serveur.
- **Export au format `TEXT` de VDB (P9, A5)**, depuis un deck (archivé compris) et
  depuis la liste d'une version jouée, lu dans le miroir, hors ligne : « Copier » et
  « Télécharger (.txt) » (`Banu Princes#1234.txt`, `… v2.txt`). Mise en page vérifiée
  à l'octet près contre un export réel de VDB, ordre des types de VDB (commun aux
  tableaux depuis le 2026-11-23 : `libraryTypeOrder.ts`), `(G6)` pour la version récente d'un
  vampire réimprimé, « X, The ». Pas de ligne `Author:` ; une version s'exporte sans
  les notes. Hors contexte sécurisé, « Copier » sélectionne le texte et le dit.
- **Pas de handoff (P10)** : composants existants, captures à 390 et 1440px.
- **Aucune version Dexie** : `DeckRow.vdbDeckId` n'est pas indexé ; une ligne lue
  avant le lot se lit « non lié » jusqu'au rafraîchissement suivant.
- **Exports réels en fixtures** : `frontend/tests/fixtures/vdb/` (decks de référence,
  des cas difficiles, mise à jour avant et après, TWDA, précon), avec nom d'auteur et
  description, commités par décision de l'utilisateur.
- **`data-testid`** : référence de clôture `docs/qa-baselines/testids-lot9-cloture.txt`
  (611 littéraux statiques distincts, 563 à l'ouverture), aucun disparu.

Limites connues à la clôture du Lot 9 :

- **L'API de VDB n'est pas documentée** : elle peut changer ou fermer sans prévenir.
  Une forme inattendue rend un 502 lisible, et l'import par le texte reste possible.
  Un appel bloque un fil d'uvicorn au plus 10 s, acceptable pour un usage rare.
- **Decks tout en proxy** : un deck importé n'est jouable que dans un tournoi qui
  accepte les proxies tant qu'on n'a pas converti ses lignes à la main.
- **Le presse-papiers exige HTTPS** : en `http://` sur le réseau local, « Copier » se
  replie sur la sélection ; la copie réelle ne se vérifiera qu'après le Lot 11.
  *Vérifiée en HTTPS le 2026-11-20* (Lot 12, A0).
- **Lien seulement à l'import** : ni lier après coup un deck créé autrement, ni
  délier, ni mettre à jour depuis un texte (P8). Deux decks liés au même deck VDB
  restent possibles (deux appareils hors ligne) ; l'import propose le plus récent.
- **Vérification sur téléphone du 2026-11-17**, en `http://` sur le réseau local
  comme aux lots précédents : liste collée en mode avion, deck créé puis synchronisé
  à la sortie du mode avion ; lien VDB d'un vrai deck lu par le serveur, importé, puis
  mis à jour après une modification dans VDB ; liste exportée puis recollée dans VDB,
  qui retrouve la même liste. Conforme. La copie par le presse-papiers reste à
  vérifier en HTTPS (Lot 11).
- **Mise à jour sur deux appareils** : la file fait foi, le dernier arrivé gagne ligne
  par ligne ; une ligne refaite en proxy rend ses exemplaires réels à la collection,
  ce que l'écran annonce avant d'appliquer.
- **Quinze vampires tous ensemble** dépassent le plafond de l'énumération et sont tous
  supposés d'origine, ce que dit le rapport ; cas d'école.
- **Juste après la première connexion d'un appareil**, la liste et l'aperçu des decks
  montrent quelques secondes des comptes « 0 / 0 » et « Hors catalogue local », le
  temps que le catalogue s'écrive (relevé aux captures, antérieur au lot).
  *Soldé au Lot 12 (A8)* : « Catalogue en cours de chargement » à la place.
- **e2e de mise à jour** : le deck des cas difficiles est illégal (92 cartes de
  bibliothèque), si bien que le retour en brouillon n'y est pas visible ; il est
  couvert par les tests purs.
- **Tests de référence** : `backend/tests/test_lot9_contract.py`,
  `test_lot9_vdb_route.py`, `test_vdb_stub_script.py`, section « Lot 9 » de
  `test_migrations.py` ; côté client `outboxEnqueueAll.test.ts`,
  `vtesDeckImport.test.ts`, `tests/unit/features/decks/import/` (dont
  `matchDecklist`, `parseDecklist` sur les dix exports réels, `deckPlans`,
  `deckRefreshCombinations`, `reprintedVampires`), `export/exportVdbText.test.ts` et
  `exportRoundTripAllTypes.test.ts`, `tests/unit/ui/deckImport.test.tsx`,
  `deckRefresh.test.tsx`, `deckExport.test.tsx` ; e2e `lot9-import-vdb` aux deux
  largeurs contre le vrai back (liste collée hors ligne puis rejouée, lien hors ligne,
  mise à jour d'un deck lié sur la lecture simulée, export d'une version jouée
  identique à l'export réel de VDB).

Amendement (2026-12-31, v2.7.1) : **« Mettre à jour depuis VDB » propose aussi les notes**.

- Quand la description de VDB diffère des notes du deck, la feuille montre les deux textes
  et « Remplacer les notes par celles de VDB ». Le texte écrit est celui d'un import :
  « Auteur : … », puis la description.
- Le choix est décoché quand le deck a des notes, pour ne pas perdre celles saisies dans
  l'application, et coché quand il n'en a pas.
- La mise à jour s'applique même si seules les notes changent. Une description vide chez
  VDB n'efface jamais rien.
- Front seul : les notes partent dans le `deck.update` existant.
