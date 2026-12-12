# Décisions : Lot 17, manques et assemblage (v2.3.0)

> Statut : écrit le 2026-12-12 à la clôture, après la recette sur le staging (T1 à T12) ; mise en production de la v2.3.0 à faire
> Lot : 17, manques et assemblage (v2.3), placé avant le Lot 15 le 2026-12-09 (V11), en v2.3 depuis V12
> Voir aussi : [plan.md](plan.md), [recette.md](recette.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md), [../../reference/sync.md](../../reference/sync.md), [../14c-import-vdb/decisions.md](../14c-import-vdb/decisions.md)

Tranchées pendant le Lot 17 : P1 à P10 le 2026-12-10 à l'ouverture, la portée
revue le même jour après l'étape A2, P11 (statut calculé) le même jour avec la
conception de l'architecte (A1 bis), P12 le 2026-12-11, étendue et revue le
2026-12-12 pendant la recette. Le plan, qui fait foi pour le détail et garde la
trace de chaque revirement, est dans [plan.md](plan.md). Ce qui vaut aujourd'hui
est dans `docs/reference/` : le statut, l'autorisation de proxy, la checklist et
le POD dans `regles-vtes.md`, le comportement de `/sync` dans `sync.md` (section
« Lot 17 (v2.3) »), la colonne gardée sans usage dans `modele-donnees.md`.

Le lot ne change ni le contrat dans sa forme (77 opérations sur 48 chemins), ni le
modèle (33 tables, vingt révisions, aucune migration), ni les types `/sync`, ni la
version de la base IndexedDB (100). Le contrat ne change que par des descriptions
et deux champs marqués `deprecated`.

## Tranché

### La checklist d'assemblage

Une page par deck, `#/decks/<clé>/checklist`, ouverte depuis la page du deck. Elle
se calcule dans le front, sur la projection hors ligne et le miroir du catalogue,
sans route ni champ de contrat (P1, vérifié à A1) : elle s'ouvre sans réseau et
tient compte d'une saisie encore en file.

Chaque carte a sa ligne, « 3x Nom de la carte » à gauche, et à droite « POD » si
la carte existe en impression à la demande, puis une case par exemplaire. Une
case grise est un exemplaire réel déjà dans le deck ; une case colorée, un proxy
qu'un exemplaire libre de la collection pourrait remplacer ; une case vide, un
proxy à obtenir. Survoler ou toucher une case colorée ouvre une bulle, à gauche
des cases, qui dit dans quels rangements sont les exemplaires libres (« Non
rangé : 1 · Classeur bleu : 2 »). Une légende en bas de page explique les trois
sortes de cases et « POD ». Aucune autre mention à côté des cases, pas de
compteur ni de chapeau d'analyse (P6).

Les libres se comptent par carte, impressions et langues confondues, comme
« Prendre au stock » (P2). Une carte est en POD si une de ses impressions est
rangée sous l'extension d'abréviation `POD` de krcg (P4) ; un vampire advanced
ou d'un autre groupe est une carte distincte, avec son propre statut. Le nom
porte déjà « (G5, Adv) » : pas d'icône ADV dans la checklist.

Les notes du deck s'affichent sur cinq lignes environ. La page passe en deux
colonnes dès 1024 px de large. À l'impression, la feuille de style du navigateur
la rend sur une page A4, marges blanches et retrait latéral régulier ; les notes
sont facultatives et se coupent davantage, voire disparaissent, pour que la
checklist tienne sur une page.

### L'icône ADV

Un vampire advanced porte l'icône ADV à côté de son nom dans les tableaux de
deck (page du deck, version jouée, aperçu d'une liste partagée). C'est un
correctif livré avec le lot (commit `2138c2d`).

### Le statut d'un deck est calculé (P11)

Un deck est « Complet » s'il est légal le jour même (les cinq règles, au jour UTC
du serveur, proxies comptés dans les effectifs) et ne joue aucun proxy ; tout
autre deck est « En préparation ». Les codes `active` et `draft` ne changent pas,
ni l'adresse `filtre=actifs|brouillons`. L'onglet s'appelle « Complets » et
l'accueil dit « decks complets ».

Le serveur calcule le statut à chaque lecture (liste, détail, réponse d'une
écriture, export du compte) et ne le stocke jamais : un bannissement ou l'entrée
en légalité d'une extension change le statut le jour dit, sans aucune écriture.
Une colonne recalculée à chaque écriture aurait demandé un recalcul à chaque import
du catalogue, une tâche quotidienne et une migration qui calcule la légalité.

Le bouton « Marquer monté / Repasser en préparation » est retiré, avec le refus
d'activer un deck illégal et son message. La légalité ne bloque plus aucune
écriture. Le champ `status` de `DeckCreate` et `DeckUpdate` reste dans le
contrat, marqué `deprecated`, accepté et sans effet : une file écrite par la
v2.2, dont le patch de tête d'une mise à jour depuis VDB
(`{proxy_allowed: true, status: "draft"}`), se rejoue sans refus, et une
opération déjà appliquée revient en `replayed`. Le retirer aurait fait refuser
ce patch en 422 et perdre des lignes en proxy.

La colonne `deck.status` reste en base, ni lue ni écrite ; l'attribut ORM
s'appelle `legacy_status`, pour qu'une lecture oubliée échoue au lieu de rendre
une valeur périmée. Aucune migration, aucun `downgrade` : un retour à la v2.2.0
retrouve les statuts manuels d'avant. La colonne se retirera avec une révision
qui recréera `deck` pour une autre raison.

Trois propositions du plan sont remplacées par P11. Le renommage de P7 ne garde
que « En préparation » : `active` s'affiche « Complet » et non « Monté ». La
légalité qui bloquait le passage à « Monté » (P8) n'a plus d'objet. Le mécanisme
de P9 (« Mettre à jour depuis VDB » qui repassait le deck en préparation, puis le
remontait en dernière opération) est retiré : la mise à jour rapproche les
changements de la collection, et le statut découle de la liste qui en sort. Une
prise refusée au rejeu laisse un proxy, donc un deck en préparation. P10 tient :
un deck en préparation réserve ses exemplaires réels comme un deck complet.

### Un deck complet n'a ni checklist ni autorisation de proxy (P12)

Le bouton « Checklist d'assemblage » n'apparaît que sur un deck qui joue au moins
un proxy, légal ou non : sans proxy il n'y a rien à assembler (étendu le
2026-12-12 pendant T11, un deck illégal sans proxy n'aurait eu que des cases
grises).

Sur un deck complet, la mention « proxies autorisés » disparaît du sous-titre et
de la liste des decks. La case « Proxies autorisés » du formulaire « Modifier »
reste, pour réautoriser les proxies.

L'autorisation de proxy tombe quand une écriture de cartes fait passer un deck de
« En préparation » à « Complet ». C'est le serveur qui décide, seul à calculer la
légalité : à la fin du lot pour `/sync`, une fois par deck sur le résultat du
lot, et à chaque appel pour les routes de cartes. Un deck illégal qui perd son
dernier proxy garde son autorisation, puisqu'on le construit encore ; un deck
neuf monté avec des cartes réelles la perd le jour où il devient complet ; un
deck déjà complet dont on recoche la case la garde. Revu le 2026-12-12 pendant
T9 : la première version retirait l'autorisation, côté appareil, dès que le
dernier proxy disparaissait.

L'appareil n'envoie plus de retrait. Il envoie `proxy_allowed: true` juste avant
chaque écriture de proxy (la première ligne en proxy d'une transaction, après ses
retraits, et toute ligne du deckbuilder qui ajoute des proxies), pour qu'une file
coupée entre deux lots ne trouve pas le deck désautorisé par le premier.

## Abandonnés en cours de lot

La page générale des manques (`#/manques`), la vue par deck et leurs deux exports
texte (liste de recherche et cartes disponibles en POD, P5) ont été écrits à
l'étape A2, puis retirés le 2026-12-10, avant toute mise en service (commit
`adaa570`). La checklist les remplace seule : ce qui manque à un deck se lit sur
ses cases vides, et « POD » dit ce qui se commande. L'invite « Prendre au stock »
de la checklist a suivi le même chemin : l'action reste sur la page du deck.

## Limites connues

- Hors ligne, le statut d'un deck et la case d'autorisation de proxy restent sur
  la dernière valeur rendue par le serveur jusqu'à la synchronisation. Après une
  saisie hors ligne, le statut affiché peut donc être faux dans les deux sens. Une
  jumelle de légalité côté client le corrigerait ; elle n'est pas faite, et c'est
  à l'utilisateur de rouvrir ce point.
- Une écriture de proxy réautorise les proxies du deck, même si un autre appareil
  venait de les retirer.
- Chaque deck touché par un lot `/sync` coûte un calcul de statut avant sa
  première écriture, puis, à la fin du lot, une légalité s'il autorisait les
  proxies, était en préparation et n'a plus de proxy.
- La route directe de la checklist reste ouverte sur un deck sans proxy : seul le
  bouton est masqué.
- La checklist regarde un deck à la fois : un même exemplaire libre peut colorer
  une case dans la checklist de deux decks.
- Le statut POD ne vaut que pour le dernier import du catalogue.

## Vérifié à la clôture (2026-12-12)

pytest 3530 verts et 2 `xfail` (3488 avant le lot) ; vitest 2529 tests sur 156
fichiers (2475 sur 147) ; Playwright 148 tests (132), soit 9 dans `chromium`,
75 dans `real-backend`, 4 dans `desktop` et 60 dans `desktop-real-backend`, dont
8 scénarios du Lot 17 à chaque largeur contre le vrai back ; CRAP sans hausse aux
deux couches.

Recensement des `data-testid`. Trois identifiants disparaissent par décision du
lot (P11) : `deck-status-toggle`, `legality-active-illegal` et
`legality-draft-note`. Le statut d'un deck est maintenant calculé, il n'y a donc
plus de bouton pour le monter ou le repasser en préparation, plus de refus
d'activation d'un deck illégal et plus de note de brouillon. L'explication du
statut est portée par `deck-status-explain`. Les e2e vérifient que
`deck-status-toggle` est absent. Aucun autre identifiant n'a disparu ; les
invites « Prendre au stock » de la checklist et les pages des manques,
abandonnées en cours de lot, n'avaient jamais été livrées. Le Lot 17 ajoute 21
identifiants (la checklist, son bouton, la légende, les notes, l'icône ADV,
l'explication du statut). La référence de clôture est
`docs/qa-baselines/testids-lot-17-cloture.txt`.

## Mise en service

Recette ([recette.md](recette.md)) : T1 à T12 passés sur le staging le
2026-12-12, sur un compte de recette du staging. T7 à T9 ont été rejoués sur
`6f15767` après la révision de P12. T11 a rejoué sans refus une file écrite hors
ligne par la v2.2 sur un téléphone (4 opérations, 4 appliquées) ; il a aussi
montré la checklist offerte sur un deck illégal sans proxy, d'où l'extension de
P12 (`1a3c152`). CI verte sur `6f15767`, puis sur `7902982`.

Relevé en lecture seule du 2026-12-11 sur une copie de la production : huit decks
non archivés sont « Montés » et jouent tous des proxies. Ils passeront « En
préparation » à la mise à jour ; les quatre autres decks l'étaient déjà, et aucun
ne devient « Complet ». Refait le 2026-12-12 sur la copie de 03:30 UTC, avant la
release : mêmes chiffres.

Mise en production le 2026-12-12 : PR #93 fusionnée (`a362a1a`), release
`v2.3.0` sur ce commit, puis `ansible-playbook gurchon_hall.yml`. Un premier
passage lancé avec `--tag=backend` avant la création de la release a redéployé
la v2.2.0, la dernière release publiée à ce moment : sans effet, `/health`
rendait toujours `2.2.0`. Après la release, `/health` rend `2.3.0`. Le
déploiement ne fait ni migration ni écriture de données. Le retour arrière est
décrit dans [deploiement.md](../../reference/deploiement.md). Relevés qui
suivent : étape 4 de la section « Mise en service » de [recette.md](recette.md).
