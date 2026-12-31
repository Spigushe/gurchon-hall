---
name: card-scan
description: Développer la librairie gurchon-card-scan (`card-scan/`), qui reconnaît une carte VtES sur une photo, entièrement sur l'appareil : structure, contrat des moteurs d'OCR, format du catalogue, conventions, pièges, puis intégration dans la PWA. À utiliser pour toute modification de `card-scan/` et pour préparer le lot qui branchera le scan.
---

# Librairie gurchon-card-scan

Projet annexe, développé à côté de l'application jusqu'à son intégration (fiche
« Saisir une carte par photo (OCR) », `docs/roadmap.md`). Il n'est relié ni au
front, ni à `run.ps1` : on lance ses commandes depuis `card-scan/`. Sa CI est
temporaire et à part (`.github/workflows/card-scan.yml`).

## Structure

- `src/` : le code qui ira dans la PWA. Cœur pur (`text/`, `match/`,
  `printing/`, `language/`, `scan.ts`), sans réseau, sans Dexie, sans fichier.
- `src/engines/` : un adaptateur par moteur d'OCR, derrière `OcrEngine`
  (`recognize`, `terminate`). Tesseract.js aujourd'hui ; un autre moteur ou un
  modèle entraîné s'ajoute ici sans toucher au cœur.
- `src/locate/` : place de la carte dans la photo, remise à plat, image à lire.
  La page de collecte s'en sert aussi, servie sans ses types.
- `src/symbols/` : reconnaissance du symbole d'extension sur la carte à plat, par
  corrélation des contours avec des modèles tirés des scans de krcg
  (`symbols.json`, hors du dépôt). `printing/preferSymbol.ts` en tire l'ordre des
  impressions.
- `bench/` : ce qui ne sert qu'à l'étude (conversion du catalogue krcg, banc,
  métriques). N'ira pas dans la PWA.
- `collector/` : outil web temporaire qui collecte les photos du jeu d'étude
  (serveur Node sans dépendance, page dans `public/`, rapatriement). Rien dans
  `src/` ni `bench/` n'en dépend ; ses tests sont les `tests/collector-*`. Il sera
  retiré une fois l'OCR publié (liste dans le journal).
- `tests/` : vitest, sur un échantillon réel de krcg
  (`tests/fixtures/krcg-sample.json`) et des lectures réelles de Tesseract.

## Commandes (depuis `card-scan/`)

- `npm test`, `npm run typecheck` : à garder verts à chaque changement.
- `npm run catalog` (ou `-- --from-dir <dossier>`) : écrit `scan-catalog.json`
  depuis krcg.
- `npm run symbols -- --exclude corpus/all/labels.json` : écrit `symbols.json`,
  sans les cartes du jeu d'étude.
- `npm run bench -- --corpus <dossier> [--symbols symbols.json] [--baseline <rapport>]` :
  skill `etude-ocr`.
- `npm run collector` : lance la collecte en local (variables dans le README).
- `npm run corpus:pull` : rapatrie le jeu d'étude (skill `etude-ocr`).

## Itérer

Méthode à privilégier (décision de l'utilisateur du 2026-12-12) : une itération,
une PR vers la branche du projet.

1. Partir de `feat/card-scan` à jour : `git switch -c card-scan/<sujet>`
   (par exemple `card-scan/prefiltre`).
2. Faire le changement, garder `npm run typecheck` et `npm test` verts, relancer
   le banc si la lecture ou le rapprochement change (skill `etude-ocr`), et
   noter la mesure dans le journal dans la même branche.
3. Proposer à l'utilisateur un découpage en commits, chacun avec sa commande
   `git add` et son message (style de l'historique : une ligne en français,
   `feat(card-scan): …`, `docs(card-scan): …`). L'utilisateur commite, pousse
   et ouvre la PR vers `feat/card-scan` ; l'agent ne commite pas, ne pousse
   pas et n'ouvre pas de PR.
4. La CI temporaire (`.github/workflows/card-scan.yml`) tourne sur la PR : liens
   de la documentation, types et tests. La description de la PR reprend les
   taux du banc avant et après.

## Conventions

- Le scan **propose**, il ne décide pas : cartes classées, impressions classées
  avec leur raison (`set-symbol`, `only-printing`, `copyright-year`,
  `copyright-holder`, `fallback`), langue devinée ou nulle. Toutes les impressions restent dans la
  liste.
- Une lecture douteuse rend nul plutôt qu'une valeur fausse (année hors bornes,
  langue sur une égalité).
- Toute règle nouvelle a un test, sur une lecture réelle quand c'est possible :
  ajouter la lecture brute du moteur aux fixtures plutôt qu'un texte inventé.
- Impressions, dates et titulaires viennent de krcg : `prints[].set.code`,
  `expansions.json` (`company`, `release_date`) et les dates d'occurrence
  (promos, POD). Vérifier dans les données ou par Primogen, jamais de mémoire.
- Code et identifiants en anglais, commentaires et docs en français.

## Pièges

- Node ≥ 24 exécute le TypeScript directement : syntaxe effaçable seulement
  (`erasableSyntaxOnly` : ni `enum`, ni `namespace`, ni propriétés de paramètre),
  imports avec l'extension `.ts`, `import type` pour les types.
- Lancer vitest depuis PowerShell en `C:\…`, comme pour le front.
- En Node, Tesseract.js télécharge `eng.traineddata` et `fra.traineddata` au
  premier lancement et les garde dans le dossier courant (ignorés par git) : le
  premier banc demande du réseau.
- Les avertissements « Image too small to scale » de Tesseract viennent de zones
  minuscules de l'image et sont sans effet sur le résultat.
- Le rapprochement compare chaque ligne lue aux 5 955 noms de l'index (noms
  anglais et traductions distinctes). Depuis le 2026-12-18, il passe par un
  préfiltre sans perte (`similarityAtLeast` : écart de longueur, puis distance
  bornée au seuil), qui rend exactement les mêmes cartes que le calcul complet ;
  `tests/prefilter.test.ts` le vérifie contre une copie du calcul d'avant. Tout
  changement du score (`lineScore`) doit garder les deux chemins d'accord.
- Le banc rend `matchMsMean` et `matchMsMax` à côté des temps de lecture : le
  temps du rapprochement se suit à part de celui de l'OCR.

## Intégration (au lot qui branchera le scan)

- Dépendance locale du front (`"gurchon-card-scan": "file:../card-scan"`), ou
  déplacement du dossier dans le dépôt du front : à trancher au plan du lot.
- Un adaptateur côté front construit les `ScanCard` depuis le miroir Dexie
  (carte, traductions, impressions et leurs dates) ; la librairie ne lit pas Dexie.
- Les modèles de langue se servent depuis l'application (`langPath`), dans un
  cache rempli à la première utilisation, **hors du precache** (pwa-offline).
- Le moteur tourne dans un worker, créé une fois par séance de scan.
- La validation du formulaire passe par les opérations `/sync` existantes
  (`stock.upsert` avec rangement facultatif) : ni type d'opération, ni
  migration, ni route.
- Fusionner la CI temporaire `.github/workflows/card-scan.yml` (branche
  `feat/card-scan` seulement) dans `ci.yml`, puis supprimer le fichier et
  retirer de `ci.yml` l'exclusion `branches-ignore: [feat/card-scan]`. Garder
  Node 24 pour le job card-scan tant que la librairie s'exécute sans compilation.
- Revérifier les quatre acquis de la v1 (CLAUDE.md §3) : le scan ajoute un
  chemin de saisie, il ne doit rien casser au hors-ligne.
