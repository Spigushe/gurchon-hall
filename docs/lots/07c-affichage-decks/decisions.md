# Décisions : Affichage des decks

> Statut : clos le 2026-11-07, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Affichage des decks
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le lot Affichage des decks (P1 à P10 et A3 tranchées par
l'utilisateur le 2026-11-06 à l'étape A0, captures validées et légalité du
deckbuilder choisie à la clôture le 2026-11-07 ; plan, livraisons par étape et
écarts dans `docs/lots/07c-affichage-decks/plan.md`, qui fait foi pour le détail, handoff
et écarts retenus dans `docs/lots/07c-affichage-decks/handoff/DECKS.md`) :

- **Front seul.** Ni route, ni champ de contrat, ni type d'opération `/sync`, ni
  migration, ni version Dexie : tout ce que les tableaux affichent est au miroir
  depuis le lot Chercher. Les écritures restent `saveDeckCard`, `removeDeckCard` et
  `convertProxies`. Une seule lecture s'ajoute à la couche offline,
  `readDeckCardsByDeck` (`useLocalDeckCardsByDeck`), pour les comptes de la liste en
  une passe et non un abonnement par deck.
- Un composant, deux usages. `DeckTables` remplace l'aperçu en colonnes de texte de
  `#/decks` (lecture seule) et la liste plate du deckbuilder (éditable, lecture seule
  pour un deck archivé). Le calcul est une fonction pure, `buildDeckTables`
  (`deckTablesModel.ts`, nommé ainsi parce qu'un `deckTables.ts` à côté de
  `DeckTables.tsx` se confond sur un disque insensible à la casse) : crypte par
  capacité décroissante, groupes et capacité moyenne ; bibliothèque groupée par type,
  ordre du handoff puis Reflex, Power, Conviction, une carte à plusieurs types formant
  son propre groupe au rang du premier (P6) ; totaux de sang et de pool, un coût X
  ajoutant « + X ». *Amendé le 2026-11-23 (décision de l'utilisateur)* : toutes les
  decklists, tableaux, exports et compte-rendu, suivent l'ordre de VDB, recopié de
  `smeea/vdb` dans `frontend/src/assets/data/cardtypeSortedFull.json` et lu par
  `features/decks/libraryTypeOrder.ts` ; une combinaison prend le libellé de VDB qui a
  ses types (`Combat/Reaction`), un libellé que VDB ne range pas (`Reflex`) vient après
  Event au lieu d'être omis comme chez VDB. Le workflow `vdb-cardtype-order.yml`
  compare la copie au fichier de VDB le 1er de chaque mois et ouvre une PR s'il a
  changé. Les faits de carte se lisent par `useDeckCardFacts` (`anyOf` sur
  `cards` puis `cardDetails`), pas dans le catalogue chargé en mémoire (A1).
- Une ligne par carte (P2). Les lignes carte × langue × extension d'une même carte
  se fusionnent ; un stepper si la carte n'a qu'une ligne, sinon une icône `ph-stack`
  qui ouvre et referme le détail. Le nom ouvre pour toute carte un détail sous la ligne : chaque
  impression avec son stepper, « Retirer du deck », la conversion de proxies, puis les
  exemplaires libres d'autres langues ou extensions et « Un proxy ».
- Le `+` ne devine pas (P3). Il prend au stock identique (même langue, même
  extension) ; s'il reste la carte au stock sous une autre langue ou extension, il
  ouvre le détail pour qu'on choisisse ; sans exemplaire, il ajoute un proxy si le deck
  l'autorise ; sinon il est désactivé, raison en infobulle. Fonction pure
  `plusDecision`, disponibilités par `useDeckStockAvailability`, même comptabilité que
  `useAvailableStock`. Un refus connu d'avance n'est plus envoyé au rejeu.
- **`−` à 1 retire la ligne (P4)**, sans confirmation ; « Retirer du deck » reste dans
  le détail, et le bouton « Retirer » de chaque ligne disparaît.
- **Icônes Ankha : une règle pour toute l'application (P1)**, celle du handoff (encre
  sombre, contour clair), Chercher compris. Les tables de glyphes montent dans
  `src/components/glyphs/` ; dans les tableaux, une icône inconnue laisse la cellule
  vide avec le nom en infobulle (A4). « trifle » compte les masters dont le texte porte
  le mot-clé, pas les masters sans coût (A3). Colonne et total des proxies affichés si
  le deck les autorise ou si une ligne en porte (P8). Les glyphes de clan, trop
  détaillés à 22px, passent partout en `--color-neutral-300` et en lissage gris
  (`filter: opacity(1)`, contre les franges du lissage sous-pixel de Windows), et en
  26px en crypte, 24px en bibliothèque, choix de l'utilisateur sur planche.
- Téléphone (P5). Crypte d'après une capture de VDB fournie par l'utilisateur :
  disciplines en colonnes alignées (`cryptDisciplineColumns`), sur la ligne jusqu'à
  cinq colonnes, sous le nom au-delà ; bibliothèque avec les disciplines sous le nom
  sous 440px de section. Validé sur captures à 390px, faute de maquette.
  *Amendé au Lot 13 (2026-11-21, retour de l'utilisateur)*, à toutes les largeurs :
  seules les quatre disciplines les plus répandues restent alignées
  (`ALIGNED_DISCIPLINE_COLUMNS`) ; au-delà, chaque vampire tasse les siennes à la
  suite (`disciplineSlots`, `packedDisciplineSlots`), un deck jouant rarement sur
  plus de trois disciplines. Sous le nom, au téléphone, les disciplines ne
  s'alignent plus : six au plus par vampire, puis « … » qui nomme les autres.
- Liste des decks (P7). Icônes de clan de la crypte et « crypte / bibliothèque »
  sur chaque ligne, aux deux largeurs ; au bureau, la ligne sélectionne et n'ouvre
  plus. L'aperçu perd le résumé à quatre chiffres au profit d'un badge de légalité et
  des en-têtes de tableau.
- Deckbuilder bureau (P9, d23). Corps en flex wrap, actions du deck à droite de
  l'en-tête, picker repliable mémorisé par appareil (`gurchon-hall:deck-picker-open`,
  sous `try/catch`), ouvert par défaut ; onglets Crypte / Bibliothèque, Bibliothèque par
  défaut, repris dans la feuille d'ajout mobile. La légalité devient une **pastille
  avec infobulle**, choix de l'utilisateur à la clôture : libellé du badge de
  l'aperçu, détail du Lot 5c (motifs, cartes bannies, alertes, avertissement de
  version) dans une infobulle au survol ou au focus (`aria-describedby`) ; clic ou `R`
  pour recalculer. Le résumé `DeckLegalitySummary` et le bouton « Recalculer »
  disparaissent ; le mobile garde `DeckLegalityPanel`.
- **`data-testid`** : disparus et justifiés, `deck-card-remove`, `deck-cards`,
  `deck-cards-total`, `decks-detail-columns`, `decks-detail-crypt`,
  `decks-detail-library` et les six `deck-summary*` ; `deck-card` désigne désormais la
  ligne fusionnée et `deck-card-line` une impression du détail. Référence de clôture
  `docs/qa-baselines/testids-affichage-decks-cloture.txt` (475 littéraux distincts,
  464 à l'ouverture), que vise la commande de contrôle.

Limites connues à la clôture du lot Affichage des decks :

- **La légalité détaillée du bureau ne se lit qu'au survol ou au focus** de la
  pastille : l'alerte « deck actif illégal » n'est plus affichée d'emblée, la pastille
  « Illégal » à côté de « Deck actif » en tient lieu.
- **Un `−` de trop retire la ligne** : sur une carte à une impression, `+` la rétablit
  tant que le stock le permet ; au-delà, il faut repasser par le picker.
- **Lecture des lignes de tous les decks** pour la liste : négligeable pour une
  dizaine de decks, à mesurer s'il y en a des centaines (archivés compris sous
  « Tous »).
- **Une discipline nouvelle chez krcg** sans glyphe connu laisse une cellule vide dans
  les tableaux ; Chercher garde son repli texte, écart antérieur au lot.
- **Tests de référence** : `deckTablesModel.test.ts` et `legalityTagModel.test.ts`
  (fonctions pures), `tests/unit/ui/decks.test.tsx` ; e2e `deck-tables` aux deux
  largeurs (steppers hors ligne puis rejeu, deux impressions éditées depuis le détail,
  picker replié après un rechargement au bureau), `printings` et l'e2e n°14 de
  `lot5c-symetrie` mis à jour.
