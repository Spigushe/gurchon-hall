# gurchon-card-scan

Reconnaissance d'une carte VtES sur une photo, entièrement sur l'appareil. On
photographie une carte ; la librairie propose la carte, ses impressions classées
et la langue devinée. L'utilisateur confirme dans le formulaire de stock.

Projet annexe de Gurchon Hall, développé à côté de l'application jusqu'à son
intégration dans la PWA, prévue pour une version majeure. Il n'est relié ni au
front, ni à la CI, ni à `scripts/run.ps1`. Le cadre et les décisions sont dans la
fiche « Saisir une carte par photo (OCR) » de [`docs/roadmap.md`](../docs/roadmap.md),
les mesures dans [`docs/lots/a-venir/card-scan-etude.md`](../docs/lots/a-venir/card-scan-etude.md).
L'agent `card-scan` en a la charge, avec les skills `card-scan` et `etude-ocr`.

## Commandes

Depuis `card-scan/`, avec Node 24 ou plus, qui exécute le TypeScript sans
compilation :

```sh
npm install
npm test              # vitest (sous Windows, depuis PowerShell en C:\…)
npm run typecheck
npm run catalog       # écrit scan-catalog.json depuis static.krcg.org
npm run catalog -- --from-dir <dossier>   # depuis vtes.json et expansions.json locaux
npm run bench -- --corpus <dossier> [--out <rapport.json>] [--baseline <rapport.json>]
```

Au premier lancement du banc, Tesseract.js télécharge ses modèles de langue
(`eng.traineddata`, `fra.traineddata`) dans le dossier courant. Ils sont ignorés
par git, comme `scan-catalog.json`, `corpus/` et `reports/`.

## Utilisation

```ts
import { createScanner } from "gurchon-card-scan";
import { createTesseractEngine } from "gurchon-card-scan/tesseract";

const engine = await createTesseractEngine({ languages: ["eng", "fra"] });
const scanner = createScanner(catalog, engine); // catalog : ScanCard[]
const result = await scanner.scan(photo);       // chemin, octets ou Blob
result.candidates[0]?.card.name;                // « Conditioning »
result.printings[0]?.printing.setCode;          // « NB », avec sa raison
result.languageHint;                            // « fr », ou null
await engine.terminate();
```

## Comment la carte est trouvée

1. Le moteur d'OCR rend des lignes de texte (`OcrEngine`, Tesseract.js pour
   l'instant).
2. Chaque ligne est repliée (minuscules, sans accents ni ponctuation), puis
   comparée par distance d'édition aux noms anglais du catalogue et à leurs
   traductions. Un préfiltre sans perte écarte d'abord les noms dont la longueur
   seule rend le seuil inatteignable, puis arrête le calcul dès qu'il est dépassé. Le début de la ligne est aussi comparé seul, parce que l'OCR
   colle souvent des débris après un titre. Sur une carte traduite, c'est en
   général le petit titre anglais imprimé sous le titre qui donne la carte.
3. Une ligne de copyright lisible (« © 2022 Paradox Interactive AB ») donne une
   année et un titulaire. Croisés avec les dates d'impression et les titulaires
   de krcg, ils classent les impressions : `only-printing`, `copyright-year`,
   `copyright-holder`, puis `fallback`, de la plus récente à la plus ancienne.
   Toutes les impressions restent proposées.
4. La langue se devine d'après les mots courts du texte de la carte ; sans
   indice net, elle reste nulle.

## Organisation

| Dossier | Contenu | Va dans la PWA |
| --- | --- | --- |
| `src/` | cœur pur (texte, rapprochement, impressions, langue, scan) et types | oui |
| `src/engines/` | adaptateurs de moteurs d'OCR | oui |
| `src/symbols/` | contrat de la reconnaissance du symbole d'extension, non implémenté | plus tard |
| `bench/` | conversion du catalogue krcg, banc, métriques | non |
| `tests/` | vitest, sur un échantillon réel de krcg et des lectures réelles de Tesseract | non |

## Le jeu d'étude

Un dossier hors du dépôt, une photo par carte et un `labels.json` :

```json
[
  { "file": "conditionnement-nb-fr.jpg", "cardId": 100401, "setCode": "NB", "language": "fr" },
  { "file": "fiorenza-promo-fr.jpg", "cardId": 201616, "setCode": "Promo", "language": "fr" }
]
```

`cardId` est l'identifiant VEKN de la carte, `setCode` le code krcg de
l'extension et `language` le code de langue ; les deux derniers peuvent être
nuls. Le banc rend `cardTop1`, `cardTop3`, `setTop1`, `copyrightRead`,
`languageCorrect`, les temps de lecture (`ocrMs…`) et ceux du rapprochement
(`matchMs…`). Avec `--baseline`, il échoue si un taux
baisse. Le protocole complet est dans la skill `etude-ocr`.
