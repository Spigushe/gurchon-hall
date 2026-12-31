# Décisions : Chercher

> Statut : clos le 2026-11-06, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Chercher
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le lot Chercher (P1 à P15 tranchées par l'utilisateur le
2026-11-03 à l'étape A0, neuf précisions le même jour après A1, décisions A1 à A10 de
conception ; plan, livraisons par étape et mesures dans `docs/lots/07b-chercher/plan.md`,
qui fait foi pour le détail, handoff dans `docs/lots/07b-chercher/handoff/CHERCHER.md`) :

- Hors ligne complet, filtres côté client (P5, A6). Tous les filtres tournent sur
  le miroir local, en fonctions pures (`frontend/src/offline/vtes/cardSearch.ts`,
  `filterCards`), sans `switch` : chaque mode est une table de petites fonctions.
  `GET /cartes` ne gagne aucun paramètre de filtre ; il rend tout ce qu'il faut pour
  filtrer (§7), et le texte se replie côté client par le même `foldText` que la
  recherche du Lot 3 (A4, mesuré à 1,7 ms pour 4149 cartes).
- Les filtres de VDB, avec le sens de krcg (P1). Le cœur de VDB : disciplines
  (niveaux, paires OU, vertus), clans, sectes, groupes (« Any » affiché avec tout groupe
  coché), capacité par lignes, titres et votes en crypte ; types, clans, sectes et
  titres requis, coûts, disciplines en bibliothèque ; extension, légalité du jour,
  « possédée » et « dans ce deck » à trois états (P4), lignes de texte ET et NON sur le
  nom, le texte ou les deux. Les modes ET et SEULEMENT des disciplines de bibliothèque
  suivent krcg et non VDB (SEULEMENT : « jouable avec les seules disciplines cochées ») ;
  l'aide de chaque mode le dit, et la table de cas de `filterCards` (80 cas) le fige.
  Le reste de VDB est versé dans la réserve d'idées de `docs/roadmap.md`.
- Champ principal sur le nom et le texte (précision 5). Comme VDB, contre la
  recommandation « nom seul » : nom anglais, noms FR et ES (P2, `translated_names`) et
  texte anglais (P3). Sous le tri par défaut (nom replié, P9), les cartes trouvées par
  leur nom passent devant celles trouvées par leur seul texte, et le compteur le dit ;
  un tri choisi efface ce regroupement.
- Un magasin de détails, sans vider le miroir (Dexie version 6). `cardDetails`
  (60 en IndexedDB brut) s'ajoute sans index ni `upgrade`, et `cards` ne grossit pas,
  pour ne pas alourdir toutes les lectures de l'application. `refreshCatalog` lit toutes
  les pages puis remplace les deux magasins dans une transaction. Un serveur d'avant le
  lot se reconnaît à l'absence des champs : `cardDetails` n'est alors ni écrit ni vidé,
  et le miroir est dit **incomplet** ; Chercher ne cherche plus que dans le nom et
  désactive ses filtres. Le catalogue se relit une fois, seul, quand les détails
  manquent (P11), hors du délai de 60 s des autres miroirs et sous le sien (180 s). Un
  code du Lot 7 ouvre sans erreur une base déjà montée en version 6. Patron du magasin
  de détails proposé à Barrin dans `frontend/src/offline/README.md`.
- **Stockage persistant demandé (P14)** par `requestPersistentStorage()`
  (`offline/core/storage.ts`, générique), au démarrage, sans jamais lever.
- Images en ligne seulement (P7, A8). L'image par impression ne passe pas par le
  contrat de liste : `useCardOnline` lit `GET /cartes/{id}` à la demande, une fois par
  carte et par session, et rien hors ligne. `CardImage` essaie l'image de l'impression,
  puis la générique, puis le pictogramme, et dit pourquoi (« Image indisponible hors
  ligne », « Pas d'image pour cette impression »). Le texte d'ambiance et l'artiste
  viennent de la même lecture.
- Feuille d'ajout à trois choix (P10). Deck, collection, ou les deux, avec l'effet
  dit avant l'envoi, par une fonction pure (`buildAddOperation`). « Les deux » est un
  achat déclaré : une seule `deck_card.upsert` avec `acquired_quantity`, les exemplaires
  achetés remplaçant d'abord les proxies de la ligne. Aucun type d'opération `/sync`
  nouveau (A9). Une carte ajoutée reste à sa place jusqu'au prochain changement de
  filtre, même si « pas dans ce deck » devrait l'écarter.
- Champ global et `/` (P8). Rétabli dans la barre haute bureau, il ouvre Chercher
  avec le texte saisi ; pas de sixième onglet. Un seul `/` à la fois, porté par `App` :
  il focalise le champ de Chercher sur Chercher, le champ global ailleurs, et reste au
  picker sur le deckbuilder.
- Depuis un deck (P12). `#/chercher?deck=<clé>` présélectionne le deck cible
  (bandeau, colonne Deck, filtre « pas dans ce deck ») ; le lien vit sous la composition
  du détail mobile et sous le champ du picker bureau, absent d'un deck archivé.
- Icônes de krcg auto-hébergées. `ankha2.otf` (disciplines, 185 Ko) et
  `vtes-clans.otf` (clans, 336 Ko) sont copiées dans `frontend/src/assets/fonts/` et
  précachées (`otf` dans les `globPatterns`), non converties en `woff2` faute d'outil.
  **Licences** : `ankha2.otf` déclare la SIL OFL avec la mention de Paradox
  Interactive ; `vtes-clans.otf` ne porte que la mention de Paradox, sans licence.
  Chaque glyphe porte un nom accessible (« Potence supérieure ») ; une icône suivie de
  son nom en texte est décorative, pour ne pas être lue deux fois. Hecata n'a pas de
  glyphe connu et s'affiche sans icône (un SVG depuis le 2026-12-31, voir
  [hors-lot](../hors-lot/decisions.md)).
- Correction de D1a : « Ajouter » additionne. Le formulaire d'ajout du deckbuilder
  envoyait `quantity: copies`, si bien qu'ajouter une copie à une ligne à deux
  exemplaires la ramenait à un, au mobile comme au bureau. La logique est sortie dans
  `useAddDeckCard` et corrigée dans la fonction pure `computeAddedLine` : quantité,
  proxies et acquisition s'ajoutent à la ligne existante. Chercher et le deckbuilder
  partagent ce calcul.
- Outil de mise en service. `backend/scripts/compare_db.py` (`backup`,
  `snapshot`, `diff`) rend rejouable la procédure éprouvée sur copie puis appliquée à
  `backend/vtes.db` : sauvegarde, relevé, `upgrade head`, comparaison avec `--same` sur
  les treize tables privées ou de référence non importées, réimport, comparaison,
  second rejeu sans effet.
- **Recensement des `data-testid` versionné** (`frontend/scripts/testid-census.mjs`,
  référence d'ouverture `docs/qa-baselines/testids-lot-chercher-ouverture.txt`) : 464
  littéraux distincts à la clôture (403 à l'ouverture, 193 au Lot 5c au même mode de
  comptage), aucun disparu. Aucun script npm ajouté.

Limites connues à la clôture du lot Chercher :

- Vérification sur téléphone faite le 2026-11-06, deux points non relevés. Sur le
  build servi par `scripts\run.ps1 preview`, en Wifi : catalogue complet (4212 cartes)
  lu en une dizaine de secondes, puis en mode avion une recherche et un ajout au deck
  et à la collection, synchronisés à la sortie du mode avion. Non relevés : la réponse
  de `persist()`, et le service worker avec elle, parce qu'une page en `http://` sur
  une IP n'est pas un contexte sécurisé (`navigator.storage` absent, la fonction rend
  `unsupported`) ; il faudra HTTPS, au plus tard au Lot 11 (*relevé en HTTPS le
  2026-11-20 : `persisted`*, Lot 12). Et la montée en version 6
  d'une base déjà en service, l'origine `:4173` partant sans doute d'une base neuve ;
  elle reste couverte par `vtesDbV6.test.ts` et les e2e Dexie 5. Les mesures de
  l'étape E3, sur Chromium ralenti (150 ms, 1,6 Mbit/s, processeur divisé par
  quatre) : lecture complète du catalogue en 14 à 16 s pour 508 Ko, 6,9 Mo d'origine
  dont 5,4 Mo d'IndexedDB (plus que les 1,5 à 2,5 Mo estimés), Chercher à froid en
  1,3 à 4,3 s, 30 à 121 ms par frappe, `persist()` refusé sur un navigateur sans
  historique.
- **Le catalogue est copié dans la base de chaque compte**, puisqu'il y a une base
  IndexedDB par compte depuis le Lot 6 : deux comptes sur le même appareil le stockent
  deux fois.
- **`vteslibmeta.csv` sur la branche `main`**, sans version ni licence (`docs/lots/00-02-socle/decisions.md` (décision 1)) : un
  changement de forme du fichier fait échouer l'import au rejeu, visiblement.
- **Les sectes reposent sur la forme des textes krcg** : une carte nouvelle qui ne
  commence pas par une secte est signalée, pas devinée. Black Hand et Seraph
  n'impliquent pas le Sabbat ; « city title » et « inquisitor » restent bruts.
- **Écart à VDB sur les disciplines de bibliothèque** (ET, SEULEMENT) et sur les
  exclusions de secte : voulu, mais un habitué de VDB peut être surpris.
- **`readProjection` non mesuré** de l'extérieur ; aucune régression constatée dans les
  e2e existants.
- **Tests de référence** : `backend/tests/test_vtes_rules_catalog.py` (secte, exigence,
  légalité d'une carte, sur trois tables de cas), `test_catalog_import_chercher.py`,
  `test_compression.py`, `test_card_sheet_snapshot.py`, `test_compare_db_script.py` ;
  côté client `vtesCardSearch`, `vtesCardLegality`, `vtesDbV6`, `vtesCatalogRefresh`,
  `addOperation` et `tests/unit/ui/search.test.tsx` ; e2e `chercher-filtres`,
  `chercher-ajout` et `chercher-d1b` aux deux largeurs, `search-parity` étendu au texte,
  aux noms traduits, à la catégorie et aux clans.
