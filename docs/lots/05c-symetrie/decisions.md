# Décisions : Lot 5c, Symétrie mobile / bureau

> Statut : clos, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 5c, Symétrie mobile / bureau
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 5c (2026-10-01 ; table d'écarts complète, avec un verdict par
ligne, dans `docs/lots/05c-symetrie/plan.md`) :

- **Portés vers le mobile** : un lien vers l'écran Synchronisation dans l'alerte de
  l'Atelier quel que soit le motif (avant, seulement en cas de refus : hors ligne ou
  serveur injoignable, l'écran était inatteignable) ; la liste des opérations en
  attente ; clan, capacité et « dans N decks » dans la méta d'une ligne de collection ;
  compteurs d'onglets et total d'exemplaires ; tri de la collection, dans la feuille de
  filtres, par la même fonction pure que le tableau bureau (`stockSort.ts`) ;
  « Dans le deck : N » dans le picker ; comptes crypte et bibliothèque dans les decks en
  cours de l'Atelier.
- **Portés vers le bureau** : le détail de la légalité dans le deckbuilder (motifs,
  noms des cartes bannies et pas encore légales, alerte « deck actif illégal », note
  brouillon, modifications non synchronisées), seul écart où le bureau perdait une
  information métier ; la date de saisie d'une opération refusée ; un bouton
  « Changer » pour vider la carte choisie du picker, seule action qui n'était
  atteignable qu'au clavier ; discriminant et statut dans le tableau de l'Atelier.
- **Correction d'une note du Lot 5** : la méta d'une ligne de collection mobile n'avait
  pas clan et capacité au motif que « le miroir n'a ni clan ni capacité ». C'était faux
  à la clôture du Lot 5bis (`CardRow.clanName` et `capacity` existent) ; l'écart est
  porté.
- **Hors périmètre, justifiés** (à ne pas rouvrir comme des oublis) : les raccourcis
  clavier, puisqu'un téléphone n'a pas de clavier à écouter et que chaque raccourci a
  un bouton équivalent ; la disposition maître/détail des Decks, sans place utile sous
  1024 px, l'ouverture d'un deck existant aux deux largeurs ; les steppers −/+ de la
  collection mobile contre l'édition en place du bureau, la même action restant
  atteignable des deux côtés ; le retour « +N à l'instant » du bureau, le mobile ayant
  le sien ; les raccourcis de l'Atelier bureau, que le mobile remplace par la tab bar
  et les boutons flottants ; le verdict de légalité dans l'Atelier mobile, qui coûterait
  un appel serveur par deck.
- **Renvoyés au lot Chercher** : l'image de carte (`CardImage`, aperçu au survol et
  image de la carte choisie), y compris sa forme statique dans le picker mobile ; le
  champ de recherche global de la barre haute, qui ne faisait rien (ni filtre ni focus
  par `/`) et qui est **masqué** jusqu'à ce que Chercher le rétablisse. *Soldés au
  lot Chercher* : image par impression dans le picker aux deux largeurs, image
  générique dans la fiche, champ global rétabli au bureau avec `/` (`docs/lots/05c-symetrie/decisions.md`, lot
  Chercher).
- **Reliquat du Lot 5bis** : la légende des raccourcis `?`, annoncée par le handoff
  bureau, n'a été livrée dans aucun mode. Pas de lot dédié. *Livrée au Lot 12 (P8).*
- **Défauts corrigés en passant** : `Entrée` sur la page Decks n'est plus écoutée qu'au
  bureau et jamais sur un contrôle interactif (option `ignoreTarget` de
  `useKeyboardShortcuts`, comportement par défaut inchangé) ; les raccourcis de
  l'Atelier ouvrent la feuille annoncée par une **intention dans la route à hash**
  (`#/collection?action=ajouter|verser`, `#/decks?action=nouveau`), consommée une seule
  fois par `history.replaceState` : elle reste côté client et ne touche pas le service
  worker ; la quantité du tableau de la collection s'édite au clavier, et l'aperçu
  d'image s'ouvre aussi au focus.
- **`data-testid`** : 193 identifiants statiques distincts à la clôture (176 avant le
  lot, au même mode de comptage ; 252 mentions sur 24 fichiers avant le lot en comptage
  brut). Aucun n'a disparu ; ce recensement sert de repère de non-régression.

Limites connues à la clôture du Lot 5c :

- **Un échec vitest isolé**, non reproduit en huit exécutions suivantes, n'a pas été
  attribué à un test. À identifier s'il revient (relancer avec la sortie complète).
- **Refus « Deck inconnu »** observé après la suppression d'un deck qui avait des lignes
  en attente : hors du Lot 5c, ouvert pour pwa-offline dans
  `docs/incidents/2026-10-01-deck-inconnu-apres-suppression.md`. *Soldé le 2026-10-01, cf.
  l'entrée « Tranchées en correction, hors lot (2026-10-01) » ci-dessous.*
