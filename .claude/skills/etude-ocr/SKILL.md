---
name: etude-ocr
description: Mener l'étude de la reconnaissance de cartes par photo : constituer et étiqueter le jeu d'étude, lancer le banc de gurchon-card-scan, comparer à la mesure de référence, consigner le résultat dans le journal, et choisir la piste suivante. À utiliser avant et après chaque changement de la librairie `card-scan/`, et quand l'utilisateur fournit de nouvelles photos de cartes.
---

# Étude de la reconnaissance par photo

Une idée ne vaut que mesurée sur le jeu d'étude complet. Le banc transforme
« ça a l'air de marcher » en taux suivis dans le temps.

## Le jeu d'étude

- Hors du dépôt : un dossier local (`card-scan/corpus/`, ignoré par git),
  jamais commité. Les photos du jeu d'étude passent par le seul serveur de
  l'utilisateur (outil ci-dessous) et ne vont nulle part ailleurs.
- Une photo par carte, prise au téléphone dans les conditions réelles : table,
  lumière ordinaire, cadrage approximatif.
- Un `labels.json` à la racine du dossier :

  ```json
  [{ "file": "conditionnement-nb-fr.jpg", "cardId": 100401, "setCode": "NB", "language": "fr" }]
  ```

  `cardId` est l'identifiant VEKN, `setCode` le code krcg de l'extension (nul
  si inconnu), `language` le code de langue (nul si inconnu).
- Le mélange visé, au moins trente photos : anglais et autres langues, crypte et
  bibliothèque, impressions anciennes (White Wolf, Wizards of the Coast) et
  récentes (Paradox), titres sur fond clair, photos de travers, cartes
  réimprimées dont on connaît l'extension.
- Étiqueter avec soin : une étiquette fausse fausse tous les essais suivants.
  En cas de doute sur une extension, laisser `setCode` nul.

## Collecter et rapatrier

L'outil de collecte (`card-scan/collector/`, en ligne sur
`https://ocr-staging.spigushe.com`, temporaire) reçoit chaque photo avec son
étiquette, une seule fois. Les bancs s'en déduisent (`collector/benches.ts`) :
`all`, `all-en`, `all-fr`, `all-es`, `mixed`, `set-extract`, `old-prints` et
`hard`, cible 100 chacun.

`npm run corpus:pull`, connecté avec le compte admin de `ops/secrets/card_scan/accounts.txt`, écrit
`corpus/photos/` et un `corpus/<banc>/labels.json` par banc. Le banc se lance
ensuite par dossier : `--corpus corpus/<banc>`.

Un jeu qui grandit rend l'ancienne référence incomparable : après chaque
rapatriement qui apporte des photos, refaire la mesure de référence avec le code
inchangé, puis seulement comparer un essai. Noter dans le journal le banc et son
effectif.

## Mesurer

1. Depuis `card-scan/` : `npm run catalog` si le catalogue a plus d'un mois.
2. `npm run symbols -- --exclude corpus/all/labels.json`, à refaire quand le jeu
   grandit : une photo ne doit pas se mesurer contre le scan de sa propre carte.
3. `npm run bench -- --corpus <dossier> --symbols symbols.json --out reports/<date>-<essai>.json`.
4. Pour un essai : `--baseline <rapport de référence>`. Le banc échoue si un
   taux baisse.

Taux rendus : `cardTop1` et `cardTop3` (carte en tête, dans les trois
premières), `setTop1` (bonne extension en tête, mesurée seulement quand la carte
est en tête et l'extension étiquetée), `copyrightRead` (année lue),
`languageCorrect`, `ocrMsMean` et `ocrMsMax` (lecture par le moteur),
`matchMsMean` et `matchMsMax` (interprétation, rapprochement compris). Les temps sur PC ne valent pas
ceux d'un téléphone : mesurer aussi sur l'appareil avant d'ouvrir le lot.

## Consigner

Chaque mesure entre dans `docs/lots/a-venir/card-scan-etude.md` : date, jeu
(nombre de photos), essai, taux, conclusion en une ou deux phrases, et décision
(garder, écarter, approfondir). Une baisse acceptée s'y justifie.

## Ordre des pistes

De la moins chère à la plus chère, en passant à la suivante seulement si la
précédente plafonne :

1. Préfiltre du rapprochement : fait le 2026-12-18, sans perte (même résultat
   que le calcul complet, par construction et par test). Reste à mesurer
   `matchMsMean` sur un téléphone ; un index par trigrammes ne vaudrait que si
   ce temps reste trop long.
2. Vocabulaire limité aux noms du catalogue (liste de mots de Tesseract).
3. Recadrage : carte redressée et remise à plat, fait le 2026-12-30. La lecture
   par zones (titre, puis ligne de copyright) a été essayée le même jour et fait
   gagner du temps ; reste à corriger la langue avant de l'écrire.
4. Symboles d'extension, modèles tirés des scans de krcg : fait le 2026-12-30.
   Restent le poids des modèles, leurs droits et les groupes d'extensions au même
   symbole.
5. Empreinte de l'illustration contre les images d'impression de krcg.
6. Entraînement de Tesseract sur la police des titres, à partir des images de
   krcg dégradées (flou, angle, lumière).
