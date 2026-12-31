# Étude de la saisie d'une carte par photo (gurchon-card-scan)

> Statut : étude en cours, hors lot ; piste de la réserve prévue pour une version majeure (décision de l'utilisateur du 2026-12-12)
> Lot : aucun, projet annexe
> Voir aussi : [roadmap.md](../../roadmap.md) (fiche « Saisir une carte par photo (OCR) »), [card-scan/README.md](../../../card-scan/README.md)

Journal des mesures de la librairie `card-scan/` (paquet `gurchon-card-scan`),
tenu par l'agent `card-scan` selon la skill `etude-ocr`. Chaque essai y entre
avec sa date, son jeu de photos, ses taux et la décision prise. Les photos et les
rapports complets restent hors du dépôt.

## Décisions de cadrage

| Date | Décision |
| --- | --- |
| 2026-12-12 | Version majeure : la piste ajoute une façon nouvelle de remplir la collection. |
| 2026-12-12 | Tout en local : lecture sur l'appareil, aucun service externe, aucune photo envoyée. |
| 2026-12-12 | Un formulaire par scan : scanner trois fois la même carte ouvre trois formulaires. |
| 2026-12-12 | Une librairie à part, `card-scan/`, du début de l'étude jusqu'à la mise en production. |
| 2026-12-12 | Une CI temporaire, `.github/workflows/card-scan.yml`, qui ne tourne que pour la branche `feat/card-scan`, au push et sur les PR qui la visent (types, tests, liens de la documentation). À la mise en production, ses jobs entrent dans `ci.yml` et le fichier est supprimé. |
| 2026-12-12 | Les itérations passent de préférence par une PR : une branche `card-scan/<sujet>` partie de `feat/card-scan`, une PR vers `feat/card-scan`, la CI temporaire comme contrôle. L'utilisateur pousse, ouvre et fusionne les PR. |
| 2026-12-12 | `ci.yml` ne tourne plus sur les PR qui visent `feat/card-scan` (`branches-ignore` sous `pull_request`), pour que les itérations ne relancent pas le backend et les e2e. Exclusion à retirer à la mise en production, avec la fusion de `card-scan.yml`. |
| 2026-12-12 | Symboles d'extension : les modèles se tirent des scans de krcg, faute de meilleure source, et se rangent en PNG (pas de SVG, qui ne serait qu'un tracé redessiné). |
| 2026-12-12 | Droits sur les images : une mention unique, sur la page d'accueil et en pied de page du compte, ajoutée par l'utilisateur sur une autre branche. |
| 2026-12-30 | Pour le jeu d'étude seulement, les photos sont envoyées sur le VPS de l'utilisateur (`ocr-staging.spigushe.com`), derrière un code d'accès, pour un seul utilisateur. Le scan de l'application reste entièrement local. |
| 2026-12-30 | Une photo se prend et s'étiquette une fois ; les bancs s'en déduisent : `all`, `all-en`, `all-fr`, `mixed` (langues mélangées, une carte par photo), `set-extract` (trouver l'extension sur une carte entière), `old-prints`, `hard`. Cible de 30 photos par banc, 60 pour `mixed`. |
| 2026-12-30 | L'outil de collecte est temporaire : il sera détruit une fois l'OCR publié, si l'étude est concluante (liste ci-dessous). |
| 2026-12-30 | La collecte s'ouvre à cinq autres personnes : un compte chacune (nom et mot de passe), qui ne donne accès qu'à ses propres photos ; seul l'administrateur voit et rapatrie tout. La page est en anglais, exception aux libellés en français, comme le nom de l'application. |
| 2026-12-30 | Cible portée à 100 photos par banc, `mixed` compris, banc `all-es` ajouté, et progression visible sans compte sur la page de connexion (effectifs seulement) pour encourager les envois. |
| 2026-12-30 | Déclenchement automatique dans la page de collecte (« Auto capture »). Chaque photo garde son mode de prise de vue (`auto`, `shutter`, `camera`, `gallery`, rien avant cette date) et le banc donne ses taux par mode : les photos automatiques, mieux cadrées, pourraient les flatter. |
| 2026-12-30 | Détecteur du déclenchement réglé sur les 21 premières photos (Xiaomi 15T Pro pour les trois prises dans la page) : contraste minimal 16, tolérance de 14 % autour du cadre, trois côtés à 55 % et le quatrième à 35 %. L'ancien réglage, fait sur des dessins, n'en reconnaissait aucune ; le nouveau les reconnaît toutes et refuse 18 contre-exemples tirés des mêmes photos. Mesure faite sur les images qui ont servi au réglage : à confirmer sur le téléphone. |
| 2026-12-30 | Rafale accélérée : détection des bords précalculée, 4 images au lieu de 5, et carte suivante posée sur la précédente sans vider le cadre (miniature recalée, seuil 18 réglé sur 55 photos). La visée devra suivre dans `src/` à l'intégration : elle vit aujourd'hui dans `collector/`, qui sera retiré. |
| 2026-12-30 | 2 des 11 premières photos de la rafale accélérée floues, plusieurs autres molles : la netteté se jugeait sur l'image réduite à 320 px. Elle se mesure désormais sur le texte en pleine résolution, et la photo attend qu'elle se pose. Effet à vérifier sur téléphone. |
| 2026-12-30 | La page de collecte redresse la photo avant l'envoi (carte couchée ou penchée d'au moins 1,5°), sans recadrer, et garde l'angle appliqué avec la photo (`straightened`). La photo redressée est réencodée et l'original n'est pas envoyé, sauf si la case est décochée. |

## Retrait de l'outil de collecte

Préalable : un dernier `npm run corpus:pull`, vérifié (autant de fichiers dans
`corpus/photos/` que le banc `all` compte d'entrées, et un banc qui tourne sur
`corpus/all`), et une copie de `corpus/` en lieu sûr. La suppression des données
du serveur est définitive.

Dans le dépôt :

- `card-scan/collector/` et `card-scan/tests/collector-*` ;
- les scripts npm `collector` et `corpus:pull`, et `"collector"` dans
  `include` de `card-scan/tsconfig.json` ;
- la section « Collecter les photos » et la ligne `collector/` du README, les
  passages correspondants des skills `etude-ocr` et `card-scan` et de l'agent ;
- `ops/card_scan_collector.yml`, `ops/roles/card_scan_collector/`,
  `ops/secrets/card_scan/` et leurs mentions dans `ops/README.md` et
  `docs/reference/deploiement.md`.

Sur le VPS et chez le registraire : le service, le site nginx, le certificat, le
clone, les dossiers de données et l'enregistrement DNS, selon
[`deploiement.md`](../../reference/deploiement.md).

Le jeu rapatrié dans `corpus/` reste utilisable par le banc.

## Mesures

### 2026-12-12 : mesure de départ, deux cartes

Jeu : la première photo de l'utilisateur, deux cartes françaises récentes
(Conditionnement, New Blood ; Fiorenza Savona, Promo de 2021), recadrées une à
une. Moteur : Tesseract.js 7, modèles `eng` et `fra`, sans réglage. Catalogue :
krcg du jour, 4 212 cartes, 5 955 noms indexés.

| Taux | Valeur |
| --- | --- |
| `cardTop1` | 1 (2 sur 2) |
| `cardTop3` | 1 |
| `setTop1` | 0,5 (1 sur 2) |
| `copyrightRead` | 0 |
| `languageCorrect` | 1 |
| `ocrMsMean` | 2 455 ms sur PC, premier appel compris |

Les deux titres sont lus exactement, y compris le petit titre anglais
« Conditioning ». Aucune ligne de copyright n'est lisible, même recadrée et
agrandie à la main : l'extension tombe donc sur l'ordre par défaut, la plus
récente en tête. C'est juste pour Conditioning (New Blood est sa dernière
impression) et faux pour Fiorenza Savona (Promo Pack 3 passe devant la promo
de 2021). Le rapprochement prend 0,8 s sur PC contre les 5 955 noms.

Décision : deux photos ne mesurent rien, elles servent à vérifier que la chaîne
fonctionne de bout en bout. Prochaines étapes : constituer le jeu d'étude d'au
moins trente photos (skill `etude-ocr`), puis préfiltrer le rapprochement.

### 2026-12-18 : préfiltre du rapprochement (piste 1)

Essai : le rapprochement écarte d'abord un nom dont l'écart de longueur avec la
ligne rend le seuil inatteignable (la distance d'édition vaut au moins cet
écart), puis calcule une distance bornée qui s'arrête dès que la borne est
dépassée. Le score rendu est le même qu'avant quand il passe le seuil : les
taux ne peuvent pas bouger. `tests/prefilter.test.ts` compare le nouveau calcul
à une copie de l'ancien, sur les deux lectures réelles et sur 500 lectures
déformées, avec des seuils et des limites variés.

Mesure du temps : faute d'accès à static.krcg.org depuis l'environnement de
travail, sur un catalogue synthétique de 6 016 noms (les neuf cartes de
l'échantillon et 6 000 noms tirés au hasard, de 1 à 3 mots de 3 à 10 lettres),
avec les lignes lues sur les deux cartes de la photo d'essai, Node 22, une
machine de développement et non un téléphone.

| Mesure | Avant | Après |
| --- | --- | --- |
| Rapprochement, par photo | 361 ms | 111 ms |
| Cartes proposées | identiques | identiques |

Le banc rend désormais `matchMsMean` et `matchMsMax`, le temps de
l'interprétation mesuré à part de la lecture par le moteur.

Décision : garder. Le gain (÷ 3,3) est à confirmer sur le vrai catalogue avec
`npm run bench`, puis sur un téléphone. Un index par trigrammes ne se justifie
que si le temps reste trop long sur téléphone.

### 2026-12-30 : première mesure sur le jeu collecté, 40 photos

Banc `all` (37 cartes françaises, 3 anglaises, 38 cartes distinctes, Xiaomi 15T
Pro pour les prises dans la page), code inchangé depuis le préfiltre. C'est la
référence : `reports/2026-12-30-all.json`, gardée hors du dépôt.

| Taux | Toutes (40) | `auto` (11) | `shutter` (11) | sans marque (18) |
| --- | --- | --- | --- | --- |
| Carte en tête | 55 % | 82 % | 27 % | 56 % |
| Carte dans les trois | 63 % | 82 % | 27 % | 72 % |
| Extension en tête | 45 % (22) | 67 % (9) | 33 % (3) | 30 % (10) |
| Année lue | 58 % | 100 % | 73 % | 22 % |
| Langue juste | 73 % | 91 % | 64 % | 67 % |

Lecture : 8,4 s en moyenne sur PC (36,6 s au pire), rapprochement : 0,7 s.

Les écarts entre modes ne disent pas que le déclenchement automatique lit
mieux. Les photos `shutter` datent d'avant le zoom, et la plupart sont marquées
floues ; les `auto` ont toutes été prises après sa mise en ligne. Le zoom est la
cause probable, sur des cartes et un effectif trop différents pour l'établir.

Zoom de ces 40 photos, d'après l'utilisateur et inscrit ensuite sur le serveur :
1× (prises de près) pour les 18 sans marque et les 11 `shutter`, 2× pour les 11
`auto`. Les photos suivantes de la visée enregistrent leur zoom.

Conclusion : la netteté de la prise de vue pèse plus que tout réglage fait
jusqu'ici. Décision : compléter le jeu avec le zoom avant de changer la lecture ;
la piste suivante reste le recadrage (titre et ligne de droits lus à part), qui
vise aussi le temps de lecture.

### 2026-12-30 : deuxième mesure, 78 photos

Banc `all` (71 françaises, 7 anglaises), même code de lecture : c'est la nouvelle
référence (`reports/2026-12-30-all-78.json`), l'ancienne ne portant que sur 40
photos.

| Taux | Toutes (78) | Non floues (62) | Floues (16) | Zoom 1× (29) | Zoom 2× et plus (49) |
| --- | --- | --- | --- | --- | --- |
| Carte en tête | 62 % | 71 % | 25 % | 45 % | 71 % |

Dans les trois premières : 68 %. Extension en tête : 30 sur 48. Année lue :
72 %. Langue juste : 69 %. Lecture : 8,3 s en moyenne sur PC.

Déclenchement automatique : 85 % de cartes en tête avant l'accélération de la
rafale (26 photos), 57 % après (23 photos). La rafale accélérée déclenchait avant
la fin de la mise au point. La netteté en pleine résolution, mise en ligne
ensuite, n'a encore aucune photo pour être jugée.

Conclusion : le flou reste le premier facteur d'échec. Décision : mesurer une
série prise avec la nouvelle netteté avant de toucher à la lecture.

### 2026-12-30 : langue et carte d'après le texte, 78 photos

Mêmes photos et mêmes lectures de Tesseract que la référence de 78 photos, seule
l'interprétation change (`reports/2026-12-30-all-78-texte.json`, nouvelle
référence).

| Taux | Avant | Après |
| --- | --- | --- |
| Carte en tête | 62 % | 90 % |
| Carte dans les trois | 68 % | 94 % |
| Extension en tête | 30 sur 48 | 44 sur 70 |
| Année lue | 72 % | 72 % |
| Langue juste | 69 % | 95 % |

Le texte seul donnait déjà 90 % de cartes en tête, sans réglage. La combinaison
avec le titre (poids 0,5) a été choisie sur ces mêmes photos : l'écart entre
réglages voisins, une à deux photos, n'est pas significatif. L'index de texte
répond en 2 ms par photo sur PC. Le catalogue du banc passe de 1,6 à 3,2 Mo.

Décision : garder. L'extension devient le point le plus faible (63 % des cartes
trouvées), puis le temps de lecture (8 s sur PC).

### 2026-12-30 : classement des extensions, 78 photos

Mêmes lectures de Tesseract, rejouées (le banc complet n'a pas été relancé).
Parmi les impressions que l'année lue permet, celle de l'année même du copyright
passe désormais devant celle de l'année suivante, et « White Wolf » lu seul ne
contredit plus « White Wolf Entertainment AB ».

| Taux | Avant | Après |
| --- | --- | --- |
| Extension en tête | 44 sur 70 | 58 sur 70 |

L'ancien ordre donnait la plus récente, d'où V5A à la place de V5 et V5C à la
place de NB2. Trier à motif égal par la taille de l'extension a été essayé puis
écarté (51 sur 70 seul, 52 avec l'année exacte). Les règles ont été choisies sur
ces mêmes photos.

Des 12 erreurs restantes, 7 viennent d'une année illisible. Les 5 autres :
deux extensions de la même année (SP et FB en 2019, NB3 et SV5 en 2025), une
année mal lue (2024 pour une promo de 2023) et deux copyrights lisibles qui
désignent une autre impression que l'étiquette (V5C lue 2023, SP lue 2020).

Décision : garder. Pour aller plus loin, il faut mieux lire la ligne de
copyright (recadrage du bas de la carte) ou le symbole d'extension.

### 2026-12-30 : symboles d'extension, premier essai sur 78 photos

Essai jetable, hors de la librairie : corrélation du gradient entre le quart
haut droit de la photo (ramenée à 540 px de large) et des modèles découpés dans
deux scans de krcg par extension (arche, pion, ankh, ankh inversé, « 25 »,
« 30 »), à dix tailles. La couleur sépare ensuite le pion gris du pion rouge.
Détail dans `reports/2026-12-30-symboles-78.json`, hors du dépôt.

| Famille | Symbole en tête |
| --- | --- |
| Pion (FB, NB, NB2, NB3) | 26 sur 29 ; rouge ou gris : aucune erreur sur les pions trouvés |
| Ankh (V5, V5A, V5C) | 17 sur 26 |
| Arche (SP) | 3 sur 7 |

Les erreurs sont presque toutes un « 30 » vu à tort, avec un score faible ; les
promos sans symbole en reçoivent un aussi. Ajouté au classement, en ne gardant
que les symboles des impressions de la carte trouvée :

| Seuil retenu (score, écart) | Extension en tête |
| --- | --- |
| sans symbole | 58 sur 70 |
| 0,65 et aucun écart | 61 sur 70 (4 gagnées, 1 perdue) |
| 0,6 et 0,05 | 60 sur 70 (2 gagnées, aucune perdue) |

Décision : approfondir. Les modèles sont distincts et la recherche est
rudimentaire. La suite est de localiser la carte, ce qui fixe la position et la
taille du symbole, puis de mesurer à nouveau avant d'écrire `src/symbols/`.
Seuils choisis sur ces mêmes photos.

### 2026-12-30 : localisation de la carte, 78 photos

`src/locate/locateCard.ts` cherche, sur la photo en gris ramenée à 360 px de
large, le cadre coloré et la ligne de la colonne des symboles : la bordure noire
se voit mal sur un fond sombre. Une passe fine reprend la taille, puis une passe
verticale cale la hauteur, avec les lignes propres à la bibliothèque. La carte
couchée est cherchée aussi, et retenue seulement si elle n'est pas plus petite
que la carte vue debout.

Mesure : la place du symbole d'extension, là où il est reconnu avec la même
famille que l'étiquette et un score d'au moins 0,6 (45 photos), comparée à sa
place sur les scans (x 0,909 ; y 0,065 en bibliothèque, 0,124 sur un vampire).

| Critère | Photos sur 45 |
| --- | --- |
| Écart horizontal sous 4 % de la largeur | 34 |
| Et écart vertical sous 3,5 % de la hauteur | 26 |

La seule carte couchée du jeu est redressée, sans fausse rotation. Environ 120 ms
par photo sur PC, les trois orientations comprises. Rectangles dans
`reports/2026-12-30-cadres-78.json`, hors du dépôt.

Limites : rectangle droit, sans correction de la perspective ; carte à
l'envers non cherchée ; réglages choisis sur ces mêmes photos.

Le relevé des symboles de l'essai précédent portait sur des scans de vampires
seulement, à cause d'un filtre fautif : sur une carte de bibliothèque, le
symbole est nettement plus haut (0,065).

Décision : garder et approfondir (inclinaison), puis recadrer pour lire la ligne
de copyright et chercher le symbole à sa place.

### 2026-12-30 : inclinaison de la carte, 78 photos

L'angle se mesure dans le rectangle trouvé : celui sous lequel les points de
bord se rassemblent le mieux en colonnes et en rangées, au degré puis au quart
de degré, sur ±8°. À partir de 1,5°, la photo est redressée et la carte
relocalisée. `CardBox.tilt` garde l'angle, `straighten` rend l'image sur
laquelle le rectangle est donné.

Sur des cartes dessinées, l'angle est juste à 0,5° près. Sur les 78 photos, 5
sont redressées (2 à 2° ou plus, 2,75° au plus), et les deux plus penchées sont
mieux cadrées à l'œil. Le repère du symbole ne bouge pas vraiment : 25 bien
placées sur 45 contre 26, les photos penchées n'en faisant pas partie pour la
plupart. Redresser dès 0,5° touchait 25 photos, sans gain (25 sur 45). Environ
130 ms par photo sur PC contre 120.

L'inclinaison n'explique donc pas les écarts restants. Ils sont surtout
verticaux (bord haut peu contrasté, piles de cartes) ou viennent sans doute de
la perspective, qui n'est pas corrigée.

Décision : garder, à peu de frais, pour les photos prises de travers, que ce jeu
représente mal.

### 2026-12-30 : bords de l'illustration et quatre coins, 78 photos

Deux défauts relevés sur les planches. Des rectangles posés trop bas, le haut de
l'illustration pris pour le haut du cadre : la passe verticale demande
maintenant que les bords latéraux de l'illustration commencent à leur hauteur.
Des rectangles trop grands sur les cartes vues de biais : chaque côté du cadre
s'ajuste désormais séparément, avec sa pente (`src/locate/corners.ts`), et
`CardBox.corners` rend les quatre coins. En bibliothèque, le haut se cale sur le
haut de l'illustration quand on le voit. `flatten` remet la carte à plat.

Même repère que les essais précédents (45 photos).

| Critère | Rectangle | Quatre coins |
| --- | --- | --- |
| Écart horizontal sous 4 % | 33 | 40 |
| Et écart vertical sous 3,5 % | 25 | 34 |

À l'œil, les contours suivent la carte sur la grande majorité des 78 photos ;
quelques-unes restent décalées (piles de cartes, haut très sombre, reflets).
Environ 135 ms par photo sur PC. Contours dans `reports/2026-12-30-coins-78.json`.
Réglages choisis sur ces mêmes photos.

Décision : garder. La carte remise à plat permet de lire le copyright et de
chercher le symbole à une place connue : prochain essai.

### 2026-12-30 : lecture de la carte remise à plat, 78 photos

La localisation entre dans la lecture. `cardImage` découpe la carte (coins
élargis de 4 %), la remet à plat sur 1 400 px de large, et `scanCard` la lit à
la place de la photo. La photo entière n'est lue ensuite que s'il manque la carte
ou l'année, soit 1,33 lecture par carte en moyenne. Le banc décode les JPEG avec
`jpeg-js`, ajouté en dépendance de développement.

Banc complet (`reports/2026-12-30-all-78-carte.json`, nouvelle référence),
comparé au même banc sur la photo seule.

| Taux | Photo entière | Carte à plat |
| --- | --- | --- |
| Carte en tête | 70 sur 78 | 74 sur 78 |
| Carte dans les trois | 73 | 76 |
| Année lue | 56 | 62 |
| Langue juste | 74 | 75 |
| Extension en tête | 58 sur 70 | 58 sur 74 |

Le taux `setTop1` baisse (83 % à 78 %) parce qu'il se mesure sur les cartes
reconnues, quatre de plus ; le nombre d'extensions justes ne change pas. La
baisse est acceptée.

Essayé aussi : la carte à plat seule (74 cartes, mais 52 années), et une relecture
de la seule bande du copyright, agrandie (41 années sur 78 à elle seule, une de
plus en appoint). La bande est écartée : le flou de la prise de vue y domine, la
remise à plat n'y change rien.

Lecture moyenne de 7,7 s sur PC, du même ordre qu'avant (8,3 s), hors décodage
et localisation (environ 1,3 s en JavaScript pur sur une photo de 12 millions de
pixels).

Décision : garder. Restent l'année illisible (16 photos) et le symbole
d'extension, à chercher à sa place sur la carte à plat.

### 2026-12-30 : vitesse de lecture, 78 photos

Essais de tri sur 26 photos (une sur trois), la carte remise à plat lue seule,
sur PC. Temps de lecture moyen par carte :

| Essai | Carte | Année | Moyenne |
| --- | --- | --- | --- |
| carte à 1400 px, `eng+fra` (avant) | 25/26 | 18 | 4,6 s |
| 1000 px | 25/26 | 20 | 2,8 s |
| 800 px | 25/26 | 17 | 2,2 s |
| 1400 px, illustration masquée | 25/26 | 19 | 4,1 s |
| 1400 px, texte épars (`psm 11`) | 25/26 | 18 | 3,2 s |
| 1400 px, anglais seul | 25/26 | 20 | 3,6 s |
| 1000 px, anglais, modèles « fast », `psm 11` | 24/26 | 17 | 1,4 s |

La seconde lecture, celle de la photo entière, sert à une photo sur trois et
coûte le plus. Scan complet sur les 78 photos :

| Carte, photo de secours | Carte | Année | Extension | Langue | Moyenne | 9e décile |
| --- | --- | --- | --- | --- | --- | --- |
| 1400 px, pleine taille (avant) | 74 | 62 | 58/74 | 75 | 7,7 s | 14,4 s |
| 1000 px, pleine taille | 74 | 62 | 60/74 | 74 | 5,1 s | 10,8 s |
| 1000 px, 1200 px | 74 | 65 | 62/74 | 74 | 4,1 s | 7,1 s |
| 800 px, 1200 px | 75 | 59 | 59/75 | 75 | 3,7 s | 7,6 s |
| 1000 px, 900 px | 74 | 61 | 61/74 | 74 | 3,7 s | 5,6 s |
| 1000 px, 1200 px, anglais seul | 74 | 61 | 61/74 | 74 | 3,3 s | 5,7 s |
| 1000 px, 1200 px, `psm 11` | 74 | 56 | 61/74 | 74 | 2,7 s | 4,5 s |

Retenu : carte à 1000 px et photo à 1200 px (petit côté), modèles `eng+fra`.
Banc après application, qui met la carte à plat directement à 1000 px : carte
75/78 (77 dans les trois premières), année 62, langue 75, extension 66/75,
lecture moyenne 4,6 s et au pire 11 s. Aucun taux ne baisse. Les tableaux
ci-dessus réduisaient la carte de 1400 à 1000 px après la mise à plat, d'où
l'écart.

Écartés pour l'instant : anglais seul, texte épars et modèles « fast », qui
gagnent du temps en perdant des années. Les temps sur téléphone ne sont pas
mesurés.

### 2026-12-30 : cartes nettement de travers

Une photo prise à environ 18° sur la page de collecte n'était pas redressée :
l'inclinaison ne se cherche que jusqu'à 8°, et la carte n'était pas reconnue
(note 0,40, seuil 0,6). Quand la note reste sous le seuil, la recherche reprend
sur la photo tournée de ±16° et ±24°. Cette photo est retrouvée (18,25°, note
0,80). Les 78 photos du jeu, toutes au-dessus du seuil, gardent le même
résultat. Sur ce PC, la localisation d'une photo sous le seuil passe d'environ
0,25 à 1,3 s. Non mesuré : au-delà de 30°, et sur téléphone.

Le même jour, une photo à 45° prise avec l'appareil du téléphone n'était pas
retrouvée : au-delà de 32°, et la carte plus petite que 45 % du petit côté. La
reprise va maintenant à ±16°, ±32° et ±45°, et accepte une carte de 38 %. Les
deux photos sont remises à plat proprement, en 1,3 à 1,4 s sur PC pour la
localisation. La page de collecte dit désormais ce qu'elle a fait de la photo.

Ensuite, une carte à 45° était annoncée « déjà droite » : un cadre intérieur,
noté 0,64, passait le seuil et empêchait la reprise. Sous 0,72, la reprise a
maintenant lieu aussi, et ne remplace le premier rectangle que s'il est battu de
0,08 sans être nettement plus petit. Les 78 photos sont inchangées ; la
localisation passe de 146 à 180 ms en moyenne sur PC. La photo de ce cas est un
découpage d'une capture d'écran, faute d'avoir été envoyée.

### 2026-12-30 : réimpressions et promos absentes de krcg

L'utilisateur a relevé trois cartes dont l'édition ne lui semblait pas proposée.
Deux viennent du deck Fifth Edition Lasombra, « © 2024 », que krcg classe en V5
(2020) : le catalogue ajoute maintenant 2024 aux impressions V5 des decks
Lasombra et Hecata. Banc sur les 78 photos avec le catalogue reconstruit : taux
inchangés.

La troisième est une promo d'avril 2025 absente de krcg. La page des promos de
Black Chantry donne 202 lignes identifiées et 20 non identifiées ; 91 cartes y
ont une promo alors que krcg ne leur en connaît aucune (comptage par nom, non
relu ligne à ligne).

Ces promos sont ensuite ajoutées au catalogue (121, les autres étant déjà chez
krcg) et proposées après les extensions de la même année. Banc sur les 78
photos : taux inchangés.

### 2026-12-30 : 124 photos

Nouvelle référence, code et catalogue inchangés depuis la mesure précédente
(`reports/2026-12-30-all-124.json`).

| Photos | Carte en tête | Année lue | Langue | Extension en tête |
| --- | --- | --- | --- | --- |
| les 78 déjà mesurées | 75 | 62 | 75 | 66/75 |
| les 46 nouvelles | 44 | 34 | 43 | 31/44 |
| les 124 | 119 (96 %) | 96 | 118 | 97/119 (82 %) |

Lecture : 4,4 s en moyenne, 10,8 s au pire, sur PC. Treize des nouvelles photos
ont la bonne carte et la mauvaise extension, dont huit avec l'année lue : deux
extensions sortent la même année (V5 et 30th, NB3 et SV5), et seul le symbole
les départage. Les deux nouvelles cartes manquées sont des essais de biais sur
« Information Highway » : sur l'une la carte est bien remise à plat mais le
moteur ne lit pas le titre, sur l'autre la localisation échoue.

### 2026-12-30 : symbole d'extension sur la carte à plat, 124 photos

Modèles tirés des scans de krcg (741, trois cartes par extension et par type,
les cartes du jeu d'étude écartées), corrélation des contours à la place fixe du
symbole, parmi les seules extensions de la carte trouvée.

| | Extension en tête | Rapprochement, moyenne |
| --- | --- | --- |
| sans symbole | 97/119 | 0,37 s |
| avec symbole | 103/119 (8 gagnées, 2 perdues) | 0,56 s |

Carte, année et langue inchangées. Les deux pertes sont deux photos d'une même
promo (Jake Washington). Restent faux notamment des DM, HttB, SP, BL et deux
réimpressions de 2024 et 2025. Les seuils (0,55 et 0,06) ont été choisis sur
ces mêmes photos, dans un essai jetable qui donnait 105/119 : le gain sur des
photos nouvelles reste à vérifier. Poids des modèles en JSON : 6,5 Mo, à réduire
avant la PWA. Droits sur ces découpes à vérifier.

Décision : garder.

### 2026-12-30 : l'absence de symbole comme indice de promo, 124 photos

Les promos portent rarement un symbole (remarque de l'utilisateur). Une promo
descend déjà quand le symbole d'une autre extension est reconnu. L'inverse,
proposer la promo quand aucun symbole ne se voit, a été essayé de deux façons,
sur 16 photos sans symbole et 105 avec :

- la note de ressemblance : 0,30 à 0,60 sans symbole, mais sous 0,55 pour 37
  photos avec symbole ;
- le contraste du coin : un coin vide est fréquent sans symbole, mais un quart
  des photos avec symbole en montrent aussi peu (symboles blancs, flou).

Aucun des deux ne sépare les cas. Une règle ferait passer à tort des promos
devant des extensions à symbole pâle. Décision : écarter, à reprendre avec la
couleur ou des photos plus nettes.

Contrôle des seuils, sur les résultats de l'essai jetable : choisis sur 60
photos tirées au hasard et jugés sur les 59 autres, 500 tirages. Gain moyen de
3 photos sur 59 (5e à 95e centile : 1 à 5), aucun tirage avec une perte. Le
gain ne tient donc pas au choix des seuils. Reste à voir des photos prises
après l'écriture du code, sans tri par extension.

### 2026-12-30 : lecture par zones, essai sur 124 photos

Essai jetable sur les cartes à plat (piste 1 ci-dessous). Bandes lues en mode
bloc (`psm 6`), `eng+fra`.

**Titre** (haut de la carte, y de 0,02 à 0,14). Telle quelle, la bande donne la
bonne carte 54 fois sur 121. En ne gardant que l'encre claire (les 12 % de
pixels les plus clairs deviennent noirs, le reste blanc) : 83. Cascade retenue,
12 % puis 6 % : **88 cartes acceptées sur 121** (ressemblance d'au moins 0,75 et
0,1 d'avance), **toutes justes**, 0,36 s en moyenne.

**Copyright** (bas droit). Trois passes (contraste étiré, puis seuils à 15 % et
8 %) donnent l'année 64 fois sur 121, contre 96 sur 124 par la lecture entière.

**Scan complet simulé** : raccourci quand le titre est accepté et que l'année est
lue (ou que la carte n'a qu'une impression), sinon lecture actuelle.

| Sur 124 photos | Lecture actuelle | Avec raccourci |
| --- | --- | --- |
| Carte | 119 | 120 |
| Extension en tête (cartes trouvées) | 103/119 | 105/120 |
| Année lue | 96 | 95 |
| Langue | 118 | 114 |
| Temps moyen, médian (PC) | 4,8 s, 4,0 s | 3,7 s, 2,4 s |

Le raccourci sert 59 photos, en 0,8 s. La langue baisse : sur une carte
française, la bande du titre rend parfois le seul sous-titre anglais (7 cas).
À corriger avant d'écrire le code. Seuils choisis sur ces mêmes photos.

### 2026-12-31 : 54 photos neuves, contrôle du symbole

Première mesure sur des photos prises après l'écriture de la reconnaissance du
symbole, dont une rafale avec des pièges voulus (pile en désordre, vampires
présents dans deux groupes). Modèles reconstruits sans les cartes du jeu.

| | Carte | Extension en tête | Année | Langue |
| --- | --- | --- | --- | --- |
| les 54 neuves | 47 | 38/47 | 38 | 47 |
| les 124 d'avant | 119 | 104/119 | 96 | 118 |
| les 178 | 166 | 142/166 | 134 | 165 |

Sans le symbole, les mêmes lectures des photos neuves donnaient environ 29/47 :
le gain tient hors des photos de mise au point. Prises normales seules (sans la
photo forcée de biais ni la pile en désordre, à la demande de l'utilisateur) :
carte 164/175, extension 140/164. Les deux photos mises à part ont d'ailleurs la
bonne carte et la bonne extension (Target Vitals) ; la troisième écartée est un
essai de biais sur « Information Highway », manqué.

Échecs relevés sur les photos neuves :

- des cartes au même texte (« Hunting Ground ») dont trois seulement étaient
  retenues : corrigé, 168/178 sur les mêmes lectures, sans perte ;
- la localisation prend le cadre de l'illustration pour la carte et coupe le
  titre (Gurchon Hall, Palla Grande) ;
- un titre non lu sur une carte ancienne (Trap) ou floue (Mister Schwartz) ;
- François Villon G2 proposé pour le G6 sur une photo floue : rien ne compare
  le symbole entre deux cartes de même nom ;
- Alamut POD : l'utilisateur pense que le copyright d'un tirage POD suit
  l'année d'impression. À vérifier avant d'en tenir compte.

### 2026-12-31 : banc complet sur 180 photos

Banc `all` relu en entier au commit `c456ce0`, catalogue et modèles de symboles
reconstruits le jour même, sans les cartes du jeu. Deux photos s'ajoutent aux 178
de la mesure précédente. C'est la nouvelle référence
(`reports/2026-12-31-all-180.json`, hors du dépôt).

| | Carte en tête | Dans les trois | Extension en tête | Année | Langue |
| --- | --- | --- | --- | --- | --- |
| les 178 déjà mesurées | 168 | 171 | 144/168 | 134 | 165 |
| les 2 nouvelles | 1 | 1 | 1/1 | 0 | 2 |
| les 180 | 169 (94 %) | 172 | 145/169 (86 %) | 134 (74 %) | 167 (93 %) |

Le départage des cartes au même texte se confirme sur une lecture réelle : 168
cartes contre 166, 144 extensions justes contre 142, aucun taux en baisse.

Les photos automatiques donnent 140 cartes sur 147, avec 121 extensions justes
sur 140. Les autres modes ont trop peu de photos (13, 2 et 18 sans marque) pour
être comparés.

Onze cartes ne sont pas en tête, dont trois au deuxième rang. Quatre de ces
onze photos sont marquées floues et une de travers. Sur les 24 extensions fausses, 12
n'ont pas d'année lue, et 13 ont la bonne extension au deuxième rang.

Lecture : 5,3 s en moyenne, 19 s au pire, avec deux bancs en parallèle sur un PC
portable chargé. Ces temps ne se comparent pas à ceux des mesures précédentes.

Décision : garder. La moitié des extensions fausses vient d'une année illisible.

## Pistes pour le temps de scan

Notées le 2026-12-30. Aujourd'hui les étapes se suivent : décodage,
localisation et remise à plat, lecture de la carte (environ 2,8 s sur PC à
1000 px), seconde lecture de la photo entière une fois sur trois, puis
rapprochement (0,4 s). Aucun des gains ci-dessous n'est mesuré, et rien ne
l'est sur téléphone.

1. **Lire par zones, en cascade** : le titre pour trouver la carte, la ligne de
   copyright pour l'année, le symbole pour l'extension, et la lecture complète
   seulement si le titre ne suffit pas ou si la carte est traduite. Réduit le
   travail au lieu de le répartir : à mesurer en premier. Risque : une zone
   floue lue seule se lit mal (la ligne de copyright relue seule n'apportait
   qu'une année de plus).
2. **Lire les zones en parallèle** : le temps de la plus longue au lieu de la
   somme, au prix d'un moteur chargé par zone. Deux au plus, les cœurs d'un
   téléphone étant inégaux et la mémoire comptée.
3. **Lancer la seconde lecture sans attendre la première** : environ une seconde
   gagnée en moyenne (estimation), du calcul perdu deux fois sur trois.
4. **Lire en arrière-plan en rafale**, pendant que l'utilisateur photographie la
   carte suivante : l'attente ressentie disparaît presque. Se fait à
   l'intégration dans la PWA.

## Relevés

### 2026-12-12 : symboles d'extension sur les scans de krcg

Méthode : pour chacune des 51 extensions du catalogue krcg
(`data/v5/expansions.json`), une carte de crypte et une carte de bibliothèque
tirées au hasard parmi ses impressions, trois de chaque pour Promo et POD, soit
104 scans pris dans `card/set/<extension>/`. Lecture à l'œil du coin supérieur
droit, agrandi. Shadows of Berlin et Echoes of Gehenna n'ont aucune image
(adresse vide dans le catalogue). Une seule paire par extension ne suffit pas
à généraliser : ce relevé dit ce qui a été vu, pas ce qui est garanti.

Le symbole est en haut à droite quand il existe. Sur les cartes de crypte des
extensions de 2002 à 2008 (Camarilla Edition, Anarchs, Legacies of Blood,
Sword of Caine, Blood Shadowed Court…), il est bien plus grand que sur les
cartes de bibliothèque et descend le long du cadre ; la zone à découper dépend
donc du type de carte et de l'époque, pas seulement de l'extension.

| Extensions | Ce qu'on voit |
| --- | --- |
| Jyhad, VTES | aucun symbole |
| Promo (6 images, 2005 à 2021), PP1, PP3 | aucun symbole ; l'utilisateur confirme que des promos n'en ont pas |
| DS, AH, Sabbat, SW, FN, BL, BH, Gehenna, KMW, LoB, NoR, Third, SoC, LotN, TR, KoT, EK, HttB, DM, TU, AU, Anthology, LK, FoL | un symbole propre à l'extension, sans confusion possible avec un autre dans l'échantillon |
| Tenth, 25th, 30th, Ant1 | un nombre ou un chiffre romain (« 10 », « 25 », « 30 », « I ») |
| CE, BSC | ankh, plein et foncé (CE) ou bleu clair (BSC) |
| V5, V5A, V5C | même ankh au contour blanc, indiscernable entre ces trois extensions à cette résolution |
| SV5 | ankh renversé sur un engrenage, distinct des précédents |
| FB | pion gris |
| NB, NB2, NB3 | même pion rouge, indiscernable entre les trois |
| SP, HttBR, KoTR, POD | même arche gothique à barreaux, indiscernable entre les quatre |
| PP2 | l'image de Murmur of the False Will porte le « 25 » du 25th ; celle de Benedito n'a aucun symbole |

Ce que cela donne pour la reconnaissance :

- un symbole désigne souvent un groupe d'extensions, pas une seule : il
  restreint la liste des impressions possibles, il ne la tranche pas toujours.
  Le copyright et la date restent nécessaires pour V5 contre V5A ou V5C, NB
  contre NB2 ou NB3, et entre SP, HttBR, KoTR et POD ;
- sans symbole (Jyhad, VTES, beaucoup de promos), l'absence même est un indice,
  à combiner avec le reste ;
- les scans font au plus 393 × 538 px (358 × 500 pour les récents) ; le symbole
  d'une carte de bibliothèque y occupe environ 15 × 30 px. Assez pour
  séparer un pion d'un ankh, juste pour deux ankhs proches ;
- les images POD de krcg sont bien des scans d'impressions POD, pas des copies
  d'une autre extension : sur huit cartes réimprimées, aucun fichier n'est
  identique octet pour octet à celui d'une autre extension, et les textes
  diffèrent quand la carte a été révisée. L'image PP2 de Murmur of the False
  Will reste une exception à expliquer (impression réelle ou image reprise).

Autres sources de krcg, vérifiées le même jour sur .44 Magnum : `card/<nom>.jpg`
(image par défaut, 358 × 500, moins compressée), `card/fr/` et `card/es/`
(358 × 500), `card/<nom>.webp` (358 × 500) et l'archive `card/_all_cards.zip`
(267 898 042 octets, 4 218 fichiers `card/*.webp`, une image par carte, sans
extension). Aucune ne dépasse la résolution de `card/set/`. Il n'y a donc pas
de meilleure source chez krcg.

Les filigranes « vtes.pl » et « ccgamez.com » sur une partie des scans
montrent qu'ils viennent de plusieurs sites.

## Questions ouvertes

- Symboles d'extension : reconnus sur de vraies photos depuis le 2026-12-30.
  Restent le poids des modèles (6,5 Mo en JSON), les droits sur ces découpes de
  scans et le cas de PP2.
- Cartes anciennes : leur ligne de droits (White Wolf, Wizards of the Coast) et
  la présence du titre anglais sous un titre traduit restent à observer.
- Temps de lecture sur un vrai téléphone, et poids des modèles à télécharger.
- Images de krcg (relevé du 2026-12-12) : image anglaise par impression
  (`card/set/<extension>/`), images par langue sans extension (`card/fr/`,
  `card/es/`, `card/pt/`), archive `_all_cards.zip` de 255 Mo (une image
  `.webp` par carte, 358 × 500), aucune image par extension et par langue. Matière possible pour l'empreinte de l'illustration,
  pour l'entraînement et pour un jeu de cartes traduites ; droits à vérifier
  avant tout usage dans l'application.
