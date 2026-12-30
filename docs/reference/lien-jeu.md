# Lien avec Master of the Night

> Statut : état courant à partir de la v2.7.0
> Lot : 20
> Voir aussi : [../lots/20-lien-jeu/plan.md](../lots/20-lien-jeu/plan.md), [../lots/20-lien-jeu/decisions.md](../lots/20-lien-jeu/decisions.md), [sync.md](sync.md)

Ce format engage un partenaire : Master of the Night lit le premier lien et produit le
second. Tout changement se décide avec lui ; un changement incompatible demande une
nouvelle valeur de `v`.

## Gurchon Hall vers le jeu

Copié par « Copier pour Master of the Night » sur un deck.

```text
https://gurchon.spigushe.com/#/decks/id:42?vdb=7ba857a1c&nom=Guruhi%20Powerbleed&deck=100059=1;100131=3
```

| Paramètre | Présence | Contenu |
| --- | --- | --- |
| `id:42` (chemin) | obligatoire | identifiant serveur du deck |
| `vdb` | facultatif | identifiant du deck chez VDB |
| `nom` | facultatif | nom du deck, encodé par `encodeURIComponent` |
| `deck` | obligatoire | `VEKN=quantité`, séparés par `;`, chaque carte une seule fois, triées par numéro |

## Le jeu vers Gurchon Hall

```text
https://gurchon.spigushe.com/#/parties?action=nouvelle&v=1&id=85e4d8d6ff1bb3d1&le=2026-12-29T20:15:00Z&joueurs=5&siege=3&pv=2.5&gw=1&ref=g-h:42&vdb=7ba857a1c&deck=100059=1;100131=3
```

| Paramètre | Contenu | Absent ou illisible |
| --- | --- | --- |
| `v` | version du format, `1` | absent : lien « Nouvelle partie » ordinaire ; autre valeur : message, aucun champ rempli |
| `id` | 16 caractères hexadécimaux, stable pour une partie et un joueur | pas de contrôle de doublon exact |
| `le` | début de la partie, UTC, suffixe `Z` | maintenant |
| `joueurs` | 2 à 5 | 5 |
| `siege` | 1 = premier à jouer | siège non choisi |
| `pv` | demi-points, avec un point | VP non saisis |
| `gw` | `1` ou `0`, jamais `1` sous 2 VP | GW non saisi |
| `ref` | `g-h:42` (deck de Gurchon Hall) ou `vdb:7ba857a1c` (deck venu de VDB) | rapprochement par la liste |
| `vdb` | identifiant VDB, en plus de `ref=g-h:…` | ignoré |
| `deck` | liste jouée, crypte et bibliothèque | liste non comparée |

Un champ illisible reste vide sans annuler les autres. Une liste abîmée est ignorée en
entier : tronquée, elle désignerait le mauvais deck. Le domaine d'un lien collé n'est pas
contrôlé, car rien n'est chargé depuis cette adresse.

## Ouverture

Sur le web, le jeu ouvre le lien dans un nouvel onglet avec `noopener`, condition pour
que Chrome le confie à la PWA installée. Ses versions Windows et Android passent par le
navigateur par défaut du système. Quand l'application n'est pas ouverte par le lien, le
joueur le colle sur la page Parties.
