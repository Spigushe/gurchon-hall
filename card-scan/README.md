# gurchon-card-scan

Recognises a VtES card in a photo, entirely on the device. From one photo, the library
proposes the card, its printings in order of likelihood, and the language. It proposes, the
user confirms.

`src/` is the part meant for the application. `bench/` measures it and prepares its data.
`scripts/run.ps1` does not know this folder: run its commands from here.

## Commands

From `card-scan/`, with Node 24 or later, which runs TypeScript without compiling:

```sh
npm install
npm test              # vitest (on Windows, from PowerShell in C:\…)
npm run typecheck
npm run catalog       # writes scan-catalog.json from static.krcg.org
npm run catalog -- --from-dir <folder>    # from local vtes.json and expansions.json
npm run promos        # writes data/promos.json from Black Chantry's page
npm run texts         # writes data/translated-texts.json from scan-catalog.json
npm run symbols       # writes data/symbols.json, the set symbols, from the krcg scans
npm run bench -- --corpus <folder> [--symbols symbols.json] [--out <report.json>] [--baseline <report.json>]
npm run corpus:pull -- --account <address or username> [--url <API>] [--out <folder>]
```

Spanish has not been tested on real photos: it ships anyway, with a higher risk of misreading.
Spanish cards are read with the English and French models, then compared with their Spanish
texts. Adding the `spa` model made readings about 30% slower and no more accurate on 60 real
English and French photos.

On its first run, the bench downloads Tesseract.js's language models (`eng`, `fra`)
into the current folder. Git ignores them, like `scan-catalog.json`, `/symbols.json`, `corpus/`
and `reports/`.

## Usage

```ts
import { createScanner } from "gurchon-card-scan";
import { createTesseractEngine } from "gurchon-card-scan/tesseract";

const engine = await createTesseractEngine();   // English and French models
const scanner = createScanner(catalog, engine); // catalog: ScanCard[]
const result = await scanner.scan(photo);       // path, bytes or Blob
result.candidates[0]?.card.name;                // "Conditioning"
result.printings[0]?.printing.setCode;          // "NB", with its reason
result.languageHint;                            // "fr", or null
await engine.terminate();
```

To read the card alone rather than the whole photo, which is faster and more accurate:

```ts
const image = { width, height, data: gray };    // pixels decoded by the caller
const flat = cardImage(image);
await scanCard(toBmp(photoImage(image)), engine, scanner.index, flat ? { card: toBmp(flat) } : {});
```

## How a card is found

1. **Location.** `cardImage` looks for the card in the photo, lying down or up to 45° askew,
   cuts it out and flattens it to a width of 1000 px. The title of a card sticking out
   underneath is gone.
2. **Reading.** The engine (`OcrEngine`, Tesseract.js for now) reads the flattened card. The
   whole photo, reduced to a short side of 1200 px, is read only if the card or the year is
   missing.
3. **Card.** The words read are compared with the card texts in English, French and Spanish,
   the languages krcg has; rare words count more. A long text reads better than a title, so it
   leads. The title confirms it, and decides alone when no text stands out: each line is
   folded (lower case, no accents or punctuation), then compared by edit distance with the
   English names and their translations. When no card stands out, the band of the title is cut
   out at two sizes, its contrast raised, and read again (`titleBands`).
4. **Set.** A legible copyright line (“© 2022 Paradox Interactive AB”) gives a year and a
   holder, checked against krcg's printing dates. Each printing gets a reason:
   `only-printing`, `copyright-year`, `copyright-holder` or `fallback`. The set symbol, when
   clearly recognised, puts its sets first (`set-symbol`). All printings stay in the list.
5. **Language.** That of the card text closest to the reading, otherwise that of the
   translated title recognised, otherwise a guess from short words. Without a clear sign, it
   is null.

## Set symbols

`npm run symbols` cuts the symbols out of the krcg scans. With the `symbols` option of
`scanCard` (the flattened card in grey, and these templates), the area of the symbol is
compared with the sets of the card found, and no others. A symbol counts from a similarity of
0.55, with a lead of 0.06 over the next one. Several sets share one symbol: the copyright then
decides between them.

For a measurement, leave out the cards of the study set, otherwise a photo is compared with
the scan of its own card: `npm run symbols -- --exclude corpus/all/labels.json --out symbols.json`.
`data/symbols.json`, which the application serves, keeps every card; `symbolTemplates` turns
either file into templates.

The comparison is done in grey: the grey pawn of First Blood and the red pawn of New Blood are
two templates, with no help from colour.

## Promos missing from krcg

`npm run promos` reads Black Chantry's promo page and writes `data/promos.json`: card, details
and date of each line. The date is the one shown on the page, which does not say what it
dates. krcg remains the main source: `npm run catalog` only adds the promos it does not have,
under a `BC` code followed by eight characters, stable from one reading to the next. Lines
whose card is uncertain, often a vampire present in several groups, go to `unmatched`.

`data/promo-images.json` is written by hand: for a promo that krcg does not illustrate, the image of
Black Chantry's page that shows it, one per card, the most recent promo if there are several. Each
pair was checked by eye. `"bleed": false` marks an image that must not be cropped. Gurchon Hall
downloads these images when it is deployed (`backend/scripts/promo_images.py`); none is in the
repository.

The catalogue also dates to 2024 the V5 reprints of the Lasombra and Hecata decks, which krcg
files under the Fifth Edition of 2020.

## The bench

The study set is a folder kept out of the repository, with one card per photo and a
`labels.json`:

```json
[
  { "file": "conditionnement-nb-fr.jpg", "cardId": 100401, "setCode": "NB", "language": "fr" },
  { "file": "fiorenza-promo-fr.jpg", "cardId": 201616, "setCode": "Promo", "language": "fr" }
]
```

`cardId` is the card's VEKN identifier, `setCode` the krcg code of the set and `language` the
language code; the last two may be null. The optional fields are described in
`bench/metrics.ts` (`CorpusLabel`).

The study set is kept by Gurchon Hall. `npm run corpus:pull` brings its photos and labels back
into `corpus/`, for an administrator account; the password is typed at the keyboard. Running it
again only downloads the new photos, and rewrites the labels. It includes photos given by users,
which must never enter a git repository, even a private one.

The report gives the rates `cardTop1`, `cardTop3`, `setTop1`, `copyrightRead` and
`languageCorrect`, the reading times (`ocrMs…`) and the matching times (`matchMs…`), then the
same rates by capture mode, zoom, source and device. With `--baseline`, the bench fails if a
rate drops. `--photo-only` reads the photo without locating the card, `--no-titles` without the second
reading of the title.

Users' scans join the study through a draw that favours corrections, so a set that receives
some becomes harder without the reading having changed: **to compare with an earlier
measurement, read `bySource.study`**. `onDevice` sums up what the phones really read; there, a
correction weighs 2 and a validation 3, to make up for the draw.

## Layout

| Folder | Contents | In the PWA |
| --- | --- | --- |
| `src/` | pure core (text, matching, printings, language, scan) and types | yes |
| `src/engines/` | OCR engine adapters | yes |
| `src/locate/` | place of the card in the photo, flattening, image to read | yes |
| `src/aim/` | aiming: card in the frame, still, sharp, not taken yet | yes |
| `src/symbols/` | set symbol recognition | yes |
| `bench/` | krcg catalogue conversion, promos, templates, measurement | no |
| `data/` | promos missing from krcg, translated card texts | texts only |
| `tests/` | vitest, on a real krcg sample and real Tesseract readings | no |
