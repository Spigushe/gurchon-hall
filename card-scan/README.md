# gurchon-card-scan

Reconnaissance d'une carte VtES sur une photo, entièrement sur l'appareil. On
photographie une carte ; la librairie propose la carte, ses impressions classées
et la langue devinée. L'utilisateur confirme dans le formulaire de stock.

Projet annexe de Gurchon Hall, développé à côté de l'application jusqu'à son
intégration dans la PWA, prévue pour une version majeure. Il n'est relié ni au
front, ni à `scripts/run.ps1`. Une CI temporaire (`.github/workflows/card-scan.yml`)
contrôle types, tests et liens de la documentation sur `feat/card-scan` et sur les
PR qui la visent. Le cadre et les décisions sont dans la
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
npm run symbols       # écrit symbols.json, les modèles des symboles, depuis les scans de krcg
npm run bench -- --corpus <dossier> [--symbols symbols.json] [--out <rapport.json>] [--baseline <rapport.json>]
```

Au premier lancement du banc, Tesseract.js télécharge ses modèles de langue
(`eng.traineddata`, `fra.traineddata`) dans le dossier courant. Ils sont ignorés
par git, comme `scan-catalog.json`, `symbols.json`, `corpus/` et `reports/`.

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

## Les promos que krcg ne connaît pas

`node bench/promos-from-blackchantry.ts` lit la page des promos de Black
Chantry et écrit `data/promos.json` : carte, précisions et date de chaque ligne.
La date est celle que la page affiche, sans dire ce qu'elle date. krcg reste la
source principale : `npm run catalog` ajoute aux cartes les promos qu'il ignore,
sous un code `BC` suivi de huit caractères, stable d'une lecture à l'autre. Le
scan les propose après les extensions de la même année. Les lignes dont la carte
n'est pas sûre, souvent un vampire présent dans plusieurs groupes, sont rangées
dans `unmatched`.

Le catalogue date par ailleurs de 2024 les réimpressions V5 des decks Lasombra
et Hecata, que krcg range sous la Fifth Edition de 2020.

## Le symbole d'extension

`npm run symbols` découpe les symboles dans les scans de krcg et écrit
`symbols.json`, hors du dépôt. Avec l'option `symbols` de `scanCard` (la carte à
plat en gris et ces modèles), la zone du symbole se compare par corrélation des
contours aux seules extensions de la carte trouvée. Pour une mesure, écarter les
cartes du jeu d'étude (`npm run symbols -- --exclude corpus/all/labels.json`), sans
quoi une photo se compare au scan de sa propre carte. Un symbole nettement
reconnu (0,55 au moins, et 0,06 d'avance sur le suivant) met ses extensions en
tête, sous le motif `set-symbol` ; le copyright les départage entre elles. Le
banc le fait avec `--symbols symbols.json`.

La comparaison se fait en gris : le pion gris de First Blood et le pion rouge de
New Blood sont deux modèles, sans aide de la couleur.

## Comment la carte est trouvée

Avec l’option `card` de `scanCard`, le moteur lit d'abord la carte
seule, découpée et remise à plat par `cardImage` : le titre d'une carte qui
dépasse dessous n'y est plus. La photo entière n'est lue ensuite que s'il manque
la carte ou l'année. La carte sort à 1000 px de large et `photoImage` réduit la
photo à 1200 px de petit côté : en pleine taille, la lecture dure deux fois plus
longtemps sans trouver davantage.

```ts
const image = { width, height, data: gray };              // pixels décodés par l'appelant
const flat = cardImage(image);
await scanCard(toBmp(photoImage(image)), engine, scanner.index, flat ? { card: toBmp(flat) } : {});
```

1. Le moteur d'OCR rend des lignes de texte (`OcrEngine`, Tesseract.js pour
   l'instant).
2. Les mots lus sont comparés aux textes des cartes (anglais, français,
   espagnol, ceux que krcg porte), les mots rares comptant davantage. C'est le
   premier indice : un texte long se lit mieux qu'un titre. Le titre, ci-dessous,
   vient le confirmer, et décide seul quand aucun texte ne ressort.
3. Chaque ligne est repliée (minuscules, sans accents ni ponctuation), puis
   comparée par distance d'édition aux noms anglais du catalogue et à leurs
   traductions. Un préfiltre sans perte écarte d'abord les noms dont la longueur
   seule rend le seuil inatteignable, puis arrête le calcul dès qu'il est dépassé. Le début de la ligne est aussi comparé seul, parce que l'OCR
   colle souvent des débris après un titre. Sur une carte traduite, c'est en
   général le petit titre anglais imprimé sous le titre qui donne la carte.
4. Une ligne de copyright lisible (« © 2022 Paradox Interactive AB ») donne une
   année et un titulaire. Croisés avec les dates d'impression et les titulaires
   de krcg, ils classent les impressions : `only-printing`, `copyright-year`,
   `copyright-holder`, puis `fallback`. À motif égal, l'impression sortie
   l'année même du copyright passe devant, puis la plus récente. « White Wolf »
   lu seul ne contredit pas « White Wolf Entertainment AB ». Toutes les
   impressions restent proposées.
5. La langue est celle du texte de la carte trouvée qui ressemble le plus à la
   lecture, sinon celle du titre traduit reconnu, sinon elle se devine d'après
   les mots courts. Sans indice net, elle reste nulle.

## Collecter les photos (outil temporaire)

`collector/` est une petite page web pour téléphone : on photographie une carte,
on dit laquelle c'est (extension, langue, conditions de prise de vue) et la photo
rejoint le jeu d'étude. Elle tourne sur le VPS, à l'adresse
`https://ocr-staging.spigushe.com`, en anglais, avec un compte par
personne : chacun gère ses photos, l'administrateur les gère toutes. Elle sera détruite une fois l'OCR publié, si l'étude est concluante
([journal](../docs/lots/a-venir/card-scan-etude.md), qui liste ce qu'il faudra
retirer). La mise en ligne est décrite dans
[`docs/reference/deploiement.md`](../docs/reference/deploiement.md).

« Auto capture » ouvre la caméra dans la page : la photo part seule quand une
carte tient immobile dans le cadre de visée (`public/detect.js`, qui cherche un
bord sur chacun des quatre côtés). « Shoot now » déclenche à la main. L'image a
la résolution du flux vidéo, en général moindre que celle de l'appareil photo ;
pour une carte de travers, ou un fond trop proche de sa bordure, il reste « Take
a photo ».

De près, les bords de la carte sortent flous et bombés. La visée zoome donc à 2×
quand le téléphone le permet, pour qu'on se tienne plus loin ; un curseur va de
1× à 2,5× et une liste choisit l'objectif, tous deux gardés sur l'appareil.

En rafale (case « Burst »), la caméra reste ouverte et vise la carte suivante
dès qu'elle est posée sur la précédente, ou que le cadre s'est vidé. Les photos attendent leur étiquette sur
l'appareil (IndexedDB, une file par compte) et s'envoient une à une, la plus
ancienne d'abord ; « Choose from gallery » en prend aussi plusieurs à la fois.

Chaque photo garde son mode de prise de vue (`capture` dans `labels.json`) :
`auto`, `shutter` (« Shoot now »), `camera` (« Take a photo ») ou `gallery`, pour
une image dont on ignore l'origine. La correction d'une étiquette ne le change
pas, et les photos envoyées avant la marque n'en ont pas. Le banc donne ses taux
par mode (`byCapture` dans le rapport), pour voir si les photos automatiques,
mieux cadrées, les flattent. Une photo de la visée garde aussi son `zoom`, et
le banc donne ses taux par valeur (`byZoom`).

Avant l'envoi, la page redresse la photo quand la carte est couchée ou penchée
d'au moins 1,5° (`src/locate/`, servie à la page sans ses types, dans un worker).
Rien n'est recadré, l'aperçu montre ce qui partira, et décocher « Straightened »
envoie la photo telle qu'elle a été prise. L'angle appliqué est gardé avec la
photo (`straightened` dans `labels.json`, en degrés, sens horaire).

Cet envoi ne concerne que le jeu d'étude. La reconnaissance, elle, reste sur
l'appareil.

Une photo se prend et s'étiquette une fois ; les bancs s'en déduisent, selon les
règles de `collector/benches.ts` :

| Banc | Contient | Cible |
| --- | --- | --- |
| `all` | toutes les photos | 100 |
| `all-en`, `all-fr`, `all-es` | les cartes en anglais, en français, en espagnol | 100 |
| `mixed` | autant d'anglaises que de françaises, plus au plus autant d'autres langues, dans l'ordre d'envoi | 100 |
| `set-extract` | extension connue, carte imprimée dans au moins deux extensions | 100 |
| `old-prints` | extension d'un titulaire autre que Paradox d'après krcg ; Promo et POD, sans titulaire, n'y entrent pas | 100 |
| `hard` | au moins une condition cochée | 100 |

La cible est un objectif, pas une limite. La progression s'affiche aussi sur la
page de connexion, sans compte : des effectifs, jamais une photo ni un nom.

Rapatrier le jeu d'étude, depuis `card-scan/`. La commande se connecte avec le
premier compte `admin` de `ops/secrets/card_scan/accounts.txt` (`--accounts` pour
un autre fichier) :

```powershell
npm run corpus:pull                                  # --url et --out au besoin
npm run bench -- --corpus corpus/all-fr --out reports/<date>-all-fr.json
```

Les photos vont dans `corpus/photos/`, une seule fois chacune, et chaque banc a
son `corpus/<banc>/labels.json`. Rien n'est supprimé en local, et le banc lit ces
dossiers sans l'outil. Une carte étiquetée « Autre » langue y figure avec
`language` à nul, que le banc ne sait pas deviner.

Lancer l'outil sur son poste (`npm run collector`) demande trois variables,
`COLLECTOR_DATA_DIR` (dossier des photos), `COLLECTOR_CATALOG`
(`scan-catalog.json`) et `COLLECTOR_ACCOUNTS_FILE` (les comptes, sur le
modèle de `ops/secrets/card_scan/accounts.txt.example`), plus `COLLECTOR_SECURE_COOKIE=false` en http. Les autres ont une
valeur par défaut : `COLLECTOR_PORT` (8541), `COLLECTOR_HOST` (127.0.0.1) et
`COLLECTOR_MAX_TOTAL_BYTES` (5 Gio d'images).

L'API sert la page et `corpus:pull`. `PUT /api/photos/<id>` reçoit le JPEG en
corps et l'étiquette dans l'en-tête `X-Card-Label`, du JSON passé par
`encodeURIComponent` : un en-tête n'accepte pas les accents, et une adresse
finirait dans les journaux de nginx. L'identifiant est un UUID choisi par le
client, si bien qu'un envoi rejoué ne fait pas de doublon. À la réception, les
métadonnées de l'image (position GPS comprise) sont retirées sans réencodage ;
seule l'orientation reste.

## Organisation

| Dossier | Contenu | Va dans la PWA |
| --- | --- | --- |
| `src/` | cœur pur (texte, rapprochement, impressions, langue, scan) et types | oui |
| `src/engines/` | adaptateurs de moteurs d'OCR | oui |
| `src/locate/` | place de la carte dans la photo (rectangle, quart de tour, inclinaison, quatre coins), remise à plat et image de la carte à lire | oui |
| `src/symbols/` | reconnaissance du symbole d'extension sur la carte à plat ; les modèles, tirés de scans, restent hors du dépôt | oui, une fois les modèles allégés et leurs droits vérifiés |
| `bench/` | conversion du catalogue krcg, banc, métriques | non |
| `collector/` | outil temporaire de collecte des photos ; rien d'autre n'en dépend | non |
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
baisse. Le banc lit la carte découpée (`--photo-only` pour la photo seule), en
décodant les JPEG avec `jpeg-js`. Le protocole complet est dans la skill `etude-ocr`.
