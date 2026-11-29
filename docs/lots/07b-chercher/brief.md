# Brief : page « Chercher » (lot à numéroter après le Lot 5)

> Statut : clos le 2026-11-06, n'est plus tenu à jour, le plan fait foi
> Lot : Chercher
> Voir aussi : [plan.md](plan.md)

Décisions du 2026-09-25. Le Lot 5 laisse l'onglet Chercher désactivé, sans écran ; ce
lot le remplace par une page qui parcourt le catalogue et permet d'ajouter les cartes
au deck, à la collection, ou aux deux.

> **État au 2026-11-06 : brief clos, lot livré.** Toutes les étapes du plan
> (`docs/lots/07b-chercher/plan.md`) sont faites, vérification sur téléphone comprise.
> Décisions et limites reportées dans `docs/lots/07b-chercher/decisions.md`
> de CLAUDE.md, état final dans `docs/roadmap.md`. Ce brief n'est plus tenu à jour : le plan et
> CLAUDE.md font foi.
>
> **État au 2026-11-03 : lot ouvert.** Plan dans `docs/lots/07b-chercher/plan.md`,
> relu par les agents ; propositions tranchées par l'utilisateur le
> 2026-11-03 (étape A0), étapes E0 et D1a livrées. Le plan fait foi là où il
> s'écarte des décisions ci-dessous, qui restent celles du 2026-09-25 : les
> filtres suivent le cœur de VDB, la secte entre dans le lot (dérivée du
> texte), et `vteslibmeta.csv` de vtescsv devient une seconde source d'import.
>
> **État au 2026-10-28 : non commencé.** Le Lot 6 est passé avant lui (D0 de
> `docs/lots/06-comptes/plan.md`) ; sa place par rapport aux Lots 7 à 11 reste à
> confirmer avec l'utilisateur (`docs/roadmap.md`). Venu après le breakpoint bureau, il
> livre lui-même ses deux dispositions, mobile et bureau. Le Lot 5c lui a renvoyé
> deux points : l'image de carte (`CardImage` : aperçu au survol, image de la carte
> choisie, y compris sa forme statique dans le picker mobile) et le champ de
> recherche global de la barre haute bureau, masqué jusqu'à ce que ce lot le
> rétablisse (`docs/lots/05c-symetrie/plan.md`). Les routes qu'il ajoute passent par une
> session, comme toute route hors catalogue depuis le Lot 6 ; `GET /cartes`, elle,
> reste publique.

## Décisions

- Hors ligne complet. Tous les filtres tournent sur le miroir local, comme la
  recherche par nom. Il faut donc enrichir `CardListItem` (types, disciplines, secte,
  texte de carte, coût, dates de légalité), ce qui touche le contrat, l'import, le
  miroir Dexie (montée de version, tables vidées puis rechargées comme aux versions 3
  et 4) et les tests.
- **Même normalisation que le back** pour le texte (`fold_text`, `docs/lots/00-02-socle/decisions.md`), sinon les
  résultats diffèrent en ligne et hors ligne.
- **Nouveau lot**, après le Lot 5 : le Lot 5 reste une refonte visuelle.

## Filtres proposés (à valider à l'ouverture du lot)

- Communs : nom, catégorie (Crypte / Bibliothèque), extension, légalité (bannie, pas
  encore légale).
- Crypte : clan, groupe (multiple), capacité (min-max), disciplines (inférieure /
  supérieure), *advanced*.
- Bibliothèque : type (multiple), disciplines requises, clan requis, coût, texte.
- Statut : possédée en collection, présente dans un deck donné.

## Ajout depuis un résultat

Une feuille à trois choix cumulables : **deck**, **collection**, **les deux**. Elle
réutilise l'ajout de ligne de l'étape 10 du Lot 5 (copies, compteur « possédés »,
proxies pour le reste, `acquired_quantity` pour le manque, cf.
`docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`). Choix « collection » : langue, extension,
quantité ; « les deux » : entrée de stock puis ligne de deck.

## Agents

architecte-contrat (enrichissement de `CardListItem`, filtres de `GET /cartes` s'ils
restent utiles en ligne), backend-fastapi (import et service), pwa-offline (miroir,
recherche locale), frontend-react (page, feuille d'ajout), qa-tests (e2e, parité
en ligne / hors ligne des filtres).
