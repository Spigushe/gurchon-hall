# Décisions : Lot 5bis, Passe design bureau

> Statut : clos, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 5bis, Passe design bureau
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées à l'ouverture du Lot 5bis (2026-09-29), avant toute implémentation :

- Le Lot 5bis ne conçoit pas d'équivalent mobile pour ce qu'il introduit. S'il livre
  un écran, une action ou une interaction propre au bureau sans contrepartie sous
  1024 px, il livre et continue : il n'a ni à ouvrir un chantier de design mobile en
  cours de route, ni à se demander à chaque écran si le mobile suit. Rattraper ces écarts
  est le rôle d'un lot dédié, le **Lot 5c** (`docs/lots/05c-symetrie/plan.md`), qui audite la
  symétrie fonctionnelle une fois les deux passes livrées, **dans les deux sens** :
  bureau vers mobile, et mobile vers bureau, le handoff bureau ne décrivant que ce qui
  change au-delà de 1024 px, la passe peut laisser tomber sans le voir une action que le
  mobile propose aujourd'hui.
- **Trois verdicts possibles au Lot 5c, pas quatre** : porté, hors périmètre avec
  justification écrite, ou renvoyé à un autre lot. Un manque présent des **deux** côtés
  (l'écran Chercher, les données absentes du miroir : disciplines, types, coût, image par
  impression) n'est pas une asymétrie et ne relève pas de ce lot.
- Ordre proposé : Lot 5bis, puis Lot 5c, puis Chercher. Un écart de symétrie se
  corrige plus facilement tant que les deux passes sont fraîches, et Chercher, écran neuf
  écrit après le breakpoint, peut naître directement dans les deux dispositions au lieu
  d'être porté ensuite. Corollaire assumé : le lot Chercher livre ses deux dispositions
  lui-même, le Lot 5c étant un rattrapage ponctuel et non une habitude.
