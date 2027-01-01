---
name: etude-ocr
description: Run the study of card recognition by photo: gather and label the study set, run the gurchon-card-scan bench, compare with the reference measurement, record the result in the journal, and choose the next lead. Use before and after each change to the `card-scan/` library, and when the user provides new photos of cards.
---

# Study of recognition by photo

An idea is only worth what it measures on the full study set.

## The study set
- Out of this repository, which is public. The 180 photos of the study are in the
  private repository `card-scan-corpus`, cloned next to this one (Git LFS), and may
  also be in `card-scan/corpus/`, ignored by git.
- Gurchon Hall keeps the study set, with the photos given by users. From `card-scan/`,
  `npm run corpus:pull -- --account <address or username>` brings it back into `corpus/`
  (administrator account, password typed by the user: never ask for it).
- Photos shared by users never go into a git repository, not even the private one:
  its history would keep them after a deletion.
- `photos/` holds each photo once; each bench is a folder whose `labels.json` points
  to them: `all`, `all-en`, `all-fr`, `all-es` (empty so far), `mixed`,
  `set-extract`, `old-prints`, `hard`. Target: 100 photos each.
- Fields of `labels.json`: `CorpusLabel` in `card-scan/bench/metrics.ts`. `cardId` is
  the VEKN identifier, `setCode` the krcg code of the set, `language` the language
  code; the last two are null when unknown.
- Photos are taken with a phone in real conditions: table, ordinary light, rough
  framing. Most wanted: Spanish cards, old printings, English cards.
- Label with care: a wrong label distorts every later trial. When in doubt about a
  set, leave `setCode` null. A label is corrected in every bench that has the photo.

## Measuring
From `card-scan/`:

1. `npm run catalog` if the catalogue is over a month old.
2. `npm run symbols -- --exclude corpus/all/labels.json --out symbols.json`, again each time the set
   grows: a photo must not be measured against the scan of its own card.
3. `npm run bench -- --corpus corpus/all --symbols symbols.json --out reports/<date>-<trial>.json`.
4. For a trial, add `--baseline <reference report>`: the bench fails if a rate drops.

With the private repository, the folder is `../../card-scan-corpus/all`.

- A growing set makes the old reference incomparable: after adding photos, measure the
  reference again with the code unchanged, and only then compare a trial.
- Read the rates by source (`bySource`). Users' photos are labelled by their answer,
  without review, and corrections are over-represented: the reference of a trial is
  read on `bySource.study`. `onDevice` gives what the phones really read.
- `setTop1` only counts photos whose card is first and whose set is labelled: finding
  more cards can lower it without any set being lost. Compare the numbers too.
- Times on a PC are not those of a phone, and a loaded PC lengthens them: compare times
  only between runs made under the same conditions.

## Recording
Each measurement goes into `docs/lots/a-venir/card-scan-etude.md`: date, bench and number
of photos, trial, rates, conclusion in a sentence or two, and decision (keep, discard,
look further). Say when settings were chosen on the photos they are measured on. An
accepted drop is justified there.

## Order of the leads
Cheapest first, moving on only when the previous one levels off:

1. Matching prefilter: done on 2026-12-18. `matchMsMean` remains to be measured on a
   phone; a trigram index is only worth it if that time stays too long.
2. Vocabulary limited to the names of the catalogue (Tesseract word list).
3. Cropping: card straightened and flattened, done on 2026-12-30. Reading by zones
   (title, then copyright line) saved time in a trial the same day; the loss on the
   language must be fixed before writing it.
4. Set symbols, templates from the krcg scans: done on 2026-12-30. Remaining: the weight
   of the templates and the groups of sets that share a symbol.
5. Fingerprint of the illustration against the printing images of krcg.
6. Training Tesseract on the font of the titles, from degraded krcg images (blur, angle,
   light).
