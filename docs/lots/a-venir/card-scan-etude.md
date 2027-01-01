# Study: entering a card from a photo (gurchon-card-scan)

> Status: in progress, measurement journal of the `card-scan/` library
> Lot: 22, which brings the scan into the application
> See also: [card-scan/README.md](../../../card-scan/README.md)

Kept by the `card-scan` agent with the `etude-ocr` skill. Each trial goes in with its date, its
photos, its rates and the decision taken. Photos and full reports stay out of this repository.

## Rules in force

- **Reading happens on the device**, online or offline, with no external service.
- **The scan proposes, a person confirms.** Cards are scanned in a row, then each reading is
  validated or corrected from a waiting list. There is no “validate all”.
- **Languages: English, French and Spanish.** When the language is not found, English. Tesseract
  loads its English and French models only; Spanish cards are recognised by their texts.
  Spanish has not been tested on real photos and ships anyway.
- **Set symbols are part of the scan.** Their templates come from the krcg scans, the best source
  found; the Dark Pack notice covers them.
- **Promos missing from krcg** are added by a local complement, which gives way to krcg as soon
  as it has them.
- **Photos waiting for validation** are kept on the user's server, tied to the account, for 7 days
  at most.
- **Study photos** are kept as long as the study is in research. The photos taken for the study
  are in the private repository `card-scan-corpus`. Photos shared by users never go into a git
  repository, whose history would keep them after a deletion.
- **A photo is labelled once** and the benches are derived from it: `all`, `all-en`, `all-fr`,
  `all-es`, `mixed`, `set-extract`, `old-prints` and `hard`. Target: 100 photos per bench.

What changed since the study opened on 2026-12-12: it first planned one entry form per scan, no
photo sent anywhere, and a major version. The waiting list, the storage on the server and the
release in v2.9.0 were decided on 2026-12-31. The study photos were gathered with a temporary
collection page on the user's server (several people, one account each), which never entered this
branch.

## Measurements

All times are on a PC. Nothing has been measured on a phone yet.

### 2026-12-12: starting point, two cards

Set: the user's first photo, two recent French cards (Conditionnement, New Blood; Fiorenza Savona,
Promo of 2021), cropped one by one. Engine: Tesseract.js 7, `eng` and `fra` models, no tuning.
Catalogue: krcg of the day, 4,212 cards, 5,955 names indexed.

| Rate | Value |
| --- | --- |
| `cardTop1` | 1 (2 of 2) |
| `cardTop3` | 1 |
| `setTop1` | 0.5 (1 of 2) |
| `copyrightRead` | 0 |
| `languageCorrect` | 1 |
| `ocrMsMean` | 2,455 ms, first call included |

Both titles are read exactly, including the small English title “Conditioning”. No copyright line
is legible, even cropped and enlarged by hand, so the set falls back on the default order, latest
first. That is right for Conditioning (New Blood is its latest printing) and wrong for Fiorenza
Savona (Promo Pack 3 comes before the 2021 promo). Matching takes 0.8 s against the 5,955 names.

Decision: two photos measure nothing, they only show that the chain works end to end. Next: a study
set of at least thirty photos, then a prefilter for the matching.

### 2026-12-18: matching prefilter

Trial: the matching first discards a name whose difference in length with the line puts the
threshold out of reach (the edit distance is at least that difference), then computes a bounded
distance that stops once the bound is passed. The score is the same as before when it passes the
threshold, so the rates cannot move. `tests/prefilter.test.ts` compares the new computation with a
copy of the old one, on the two real readings and on 500 distorted ones, with various thresholds
and limits.

Time was measured without access to static.krcg.org, on a synthetic catalogue of 6,016 names (the
nine cards of the sample and 6,000 random names of 1 to 3 words of 3 to 10 letters), with the lines
read on the two cards of the first photo, Node 22.

| Measure | Before | After |
| --- | --- | --- |
| Matching, per photo | 361 ms | 111 ms |
| Cards proposed | identical | identical |

The bench now gives `matchMsMean` and `matchMsMax`, the interpretation time apart from the engine's
reading.

Decision: keep. The gain (÷ 3.3) is to be confirmed on the real catalogue, then on a phone. A
trigram index is only justified if the time stays too long on a phone.

### 2026-12-30: first measurement on the collected set, 40 photos

Bench `all` (37 French cards, 3 English, 38 distinct cards, Xiaomi 15T Pro for the pictures taken in
the page), code unchanged since the prefilter. Report: `reports/2026-12-30-all.json`.

| Rate | All (40) | `auto` (11) | `shutter` (11) | unmarked (18) |
| --- | --- | --- | --- | --- |
| Card first | 55% | 82% | 27% | 56% |
| Card in the first three | 63% | 82% | 27% | 72% |
| Set first | 45% (22) | 67% (9) | 33% (3) | 30% (10) |
| Year read | 58% | 100% | 73% | 22% |
| Language right | 73% | 91% | 64% | 67% |

Reading: 8.4 s on average (36.6 s at worst); matching: 0.7 s.

The gaps between modes do not say that automatic capture reads better. The `shutter` photos date
from before the zoom, and most are marked blurred; the `auto` ones were all taken after it went
online. Zoom is the likely cause, on cards and numbers too different to establish it.

Zoom of these 40 photos, according to the user: 1× (taken close) for the 18 unmarked and the 11
`shutter`, 2× for the 11 `auto`. Later photos record their zoom.

Conclusion: the sharpness of the picture weighs more than any tuning done so far. Decision:
complete the set with the zoom before changing the reading.

### 2026-12-30: second measurement, 78 photos

Bench `all` (71 French, 7 English), same reading code. New reference:
`reports/2026-12-30-all-78.json`.

| Rate | All (78) | Not blurred (62) | Blurred (16) | Zoom 1× (29) | Zoom 2× and more (49) |
| --- | --- | --- | --- | --- | --- |
| Card first | 62% | 71% | 25% | 45% | 71% |

In the first three: 68%. Set first: 30 of 48. Year read: 72%. Language right: 69%. Reading: 8.3 s on
average.

Automatic capture: 85% of cards first before the burst was made faster (26 photos), 57% after (23
photos). The faster burst fired before the focus had settled. Sharpness measured at full
resolution, put online afterwards, has no photo yet to be judged on.

Conclusion: blur remains the first cause of failure. Decision: measure a series taken with the new
sharpness before touching the reading.

### 2026-12-30: language and card from the text, 78 photos

Same photos and same Tesseract readings as the previous reference; only the interpretation changes
(`reports/2026-12-30-all-78-texte.json`, new reference).

| Rate | Before | After |
| --- | --- | --- |
| Card first | 62% | 90% |
| Card in the first three | 68% | 94% |
| Set first | 30 of 48 | 44 of 70 |
| Year read | 72% | 72% |
| Language right | 69% | 95% |

The text alone already gave 90% of cards first, with no tuning. Its combination with the title
(weight 0.5) was chosen on these same photos: the gap between neighbouring settings, one or two
photos, is not significant. The text index answers in 2 ms per photo. The bench catalogue goes from
1.6 to 3.2 MB.

Decision: keep. The set becomes the weakest point (63% of the cards found), then the reading time.

### 2026-12-30: ranking of sets, 78 photos

Same Tesseract readings, replayed (the full bench was not run again). Among the printings the year
allows, the one of the copyright year itself now comes before the one of the following year, and
“White Wolf” read alone no longer contradicts “White Wolf Entertainment AB”.

| Rate | Before | After |
| --- | --- | --- |
| Set first | 44 of 70 | 58 of 70 |

The old order gave the latest, hence V5A instead of V5 and V5C instead of NB2. Sorting by size of
set for an equal reason was tried then discarded (51 of 70 alone, 52 with the exact year). The
rules were chosen on these same photos.

Of the 12 errors left, 7 come from an illegible year. The other 5: two sets of the same year (SP and
FB in 2019, NB3 and SV5 in 2025), one year misread (2024 for a 2023 promo) and two legible
copyrights that point to another printing than the label (V5C read 2023, SP read 2020).

Decision: keep. Going further takes a better reading of the copyright line or the set symbol.

### 2026-12-30: set symbols, first trial on 78 photos

Throwaway trial, outside the library: correlation of the gradient between the upper right quarter of
the photo (reduced to 540 px wide) and templates cut from two krcg scans per set (arch, pawn, ankh,
inverted ankh, “25”, “30”), at ten sizes. Colour then separates the grey pawn from the red one.
Details in `reports/2026-12-30-symboles-78.json`.

| Family | Symbol first |
| --- | --- |
| Pawn (FB, NB, NB2, NB3) | 26 of 29; red or grey: no error on the pawns found |
| Ankh (V5, V5A, V5C) | 17 of 26 |
| Arch (SP) | 3 of 7 |

Nearly all errors are a “30” seen wrongly, with a low score; promos without a symbol get one too.
Added to the ranking, keeping only the symbols of the printings of the card found:

| Threshold (score, gap) | Set first |
| --- | --- |
| without symbol | 58 of 70 |
| 0.65 and no gap | 61 of 70 (4 won, 1 lost) |
| 0.6 and 0.05 | 60 of 70 (2 won, none lost) |

Decision: look further. The templates are distinct and the search is crude. Locating the card, which
fixes the place and size of the symbol, comes first. Thresholds chosen on these same photos.

### 2026-12-30: locating the card, 78 photos

`src/locate/locateCard.ts` looks, in the grey photo reduced to 360 px wide, for the coloured frame
and the line of the symbol column: the black border is hard to see on a dark background. A fine pass
refines the size, then a vertical pass sets the height, with the lines specific to library cards. A
card lying down is searched for too, and kept only if it is not smaller than the card seen upright.

Measure: the place of the set symbol, where it is recognised with the same family as the label and a
score of at least 0.6 (45 photos), compared with its place on the scans (x 0.909; y 0.065 on a
library card, 0.124 on a vampire).

| Criterion | Photos of 45 |
| --- | --- |
| Horizontal gap under 4% of the width | 34 |
| And vertical gap under 3.5% of the height | 26 |

The only card lying down in the set is straightened, with no false rotation. About 120 ms per photo,
the three orientations included. Rectangles in `reports/2026-12-30-cadres-78.json`.

Limits: upright rectangle, no perspective correction; upside-down card not searched; settings chosen
on these same photos. The symbol survey of the previous trial only covered vampire scans, because of
a faulty filter: on a library card, the symbol is clearly higher (0.065).

Decision: keep, and look further (tilt), then crop to read the copyright line and look for the
symbol in its place.

### 2026-12-30: tilt of the card, 78 photos

The angle is measured in the rectangle found: the one under which the edge points gather best into
columns and rows, to the degree then to the quarter degree, over ±8°. From 1.5°, the photo is
straightened and the card located again. `CardBox.tilt` keeps the angle, `straighten` returns the
image the rectangle is given on.

On drawn cards, the angle is right within 0.5°. Of the 78 photos, 5 are straightened (2 at 2° or
more, 2.75° at most), and the two most tilted are better framed by eye. The symbol marker hardly
moves: 25 well placed of 45 against 26, most tilted photos not being among them. Straightening from
0.5° touched 25 photos, with no gain (25 of 45). About 130 ms per photo against 120.

Tilt therefore does not explain the remaining gaps. They are mostly vertical (low-contrast top edge,
piles of cards) or probably come from perspective, which is not corrected.

Decision: keep, at little cost, for photos taken askew, which this set represents badly.

### 2026-12-30: edges of the illustration and four corners, 78 photos

Two defects seen on the contact sheets. Rectangles placed too low, the top of the illustration taken
for the top of the frame: the vertical pass now requires the side edges of the illustration to start
at their height. Rectangles too large on cards seen at an angle: each side of the frame is now
adjusted separately, with its slope (`src/locate/corners.ts`), and `CardBox.corners` gives the four
corners. On a library card, the top is set on the top of the illustration when it can be seen.
`flatten` lays the card flat.

Same marker as the previous trials (45 photos).

| Criterion | Rectangle | Four corners |
| --- | --- | --- |
| Horizontal gap under 4% | 33 | 40 |
| And vertical gap under 3.5% | 25 | 34 |

By eye, the outlines follow the card on the great majority of the 78 photos; a few remain off (piles
of cards, very dark top, reflections). About 135 ms per photo. Outlines in
`reports/2026-12-30-coins-78.json`. Settings chosen on these same photos.

Decision: keep. The flattened card makes it possible to read the copyright and look for the symbol
at a known place.

### 2026-12-30: reading the flattened card, 78 photos

Locating enters the reading. `cardImage` cuts the card out (corners widened by 4%), flattens it to
1,400 px wide, and `scanCard` reads it instead of the photo. The whole photo is then read only if
the card or the year is missing, or 1.33 readings per card on average. The bench decodes JPEGs with
`jpeg-js`, a development dependency.

Full bench (`reports/2026-12-30-all-78-carte.json`, new reference), compared with the same bench on
the photo alone.

| Rate | Whole photo | Flattened card |
| --- | --- | --- |
| Card first | 70 of 78 | 74 of 78 |
| Card in the first three | 73 | 76 |
| Year read | 56 | 62 |
| Language right | 74 | 75 |
| Set first | 58 of 70 | 58 of 74 |

`setTop1` drops (83% to 78%) because it is measured on the cards recognised, four more of them; the
number of right sets does not change. The drop is accepted.

Also tried: the flattened card alone (74 cards, but 52 years), and a second reading of the copyright
strip only, enlarged (41 years of 78 on its own, one more as a complement). The strip is discarded:
the blur of the picture dominates there, and flattening changes nothing.

Mean reading of 7.7 s, of the same order as before (8.3 s), not counting decoding and locating (about
1.3 s in pure JavaScript on a 12-megapixel photo).

Decision: keep. What remains is the illegible year (16 photos) and the set symbol, to be looked for
in its place on the flattened card.

### 2026-12-30: reading speed, 78 photos

Sorting trials on 26 photos (one in three), flattened card read alone. Mean reading time per card:

| Trial | Card | Year | Mean |
| --- | --- | --- | --- |
| card at 1400 px, `eng+fra` (before) | 25/26 | 18 | 4.6 s |
| 1000 px | 25/26 | 20 | 2.8 s |
| 800 px | 25/26 | 17 | 2.2 s |
| 1400 px, illustration masked | 25/26 | 19 | 4.1 s |
| 1400 px, sparse text (`psm 11`) | 25/26 | 18 | 3.2 s |
| 1400 px, English only | 25/26 | 20 | 3.6 s |
| 1000 px, English, “fast” models, `psm 11` | 24/26 | 17 | 1.4 s |

The second reading, of the whole photo, serves one photo in three and costs the most. Full scan on
the 78 photos:

| Card, fallback photo | Card | Year | Set | Language | Mean | 9th decile |
| --- | --- | --- | --- | --- | --- | --- |
| 1400 px, full size (before) | 74 | 62 | 58/74 | 75 | 7.7 s | 14.4 s |
| 1000 px, full size | 74 | 62 | 60/74 | 74 | 5.1 s | 10.8 s |
| 1000 px, 1200 px | 74 | 65 | 62/74 | 74 | 4.1 s | 7.1 s |
| 800 px, 1200 px | 75 | 59 | 59/75 | 75 | 3.7 s | 7.6 s |
| 1000 px, 900 px | 74 | 61 | 61/74 | 74 | 3.7 s | 5.6 s |
| 1000 px, 1200 px, English only | 74 | 61 | 61/74 | 74 | 3.3 s | 5.7 s |
| 1000 px, 1200 px, `psm 11` | 74 | 56 | 61/74 | 74 | 2.7 s | 4.5 s |

Chosen: card at 1000 px and photo at 1200 px (short side), `eng+fra` models. Bench after the change,
which flattens the card directly to 1000 px: card 75/78 (77 in the first three), year 62, language
75, set 66/75, mean reading 4.6 s and 11 s at worst. No rate drops. The tables above reduced the card
from 1400 to 1000 px after flattening, hence the difference.

Discarded for now: English only, sparse text and the “fast” models, which save time but lose years.

### 2026-12-30: cards clearly askew

A photo taken at about 18° was not straightened: tilt is only searched up to 8°, and the card was not
recognised (score 0.40, threshold 0.6). When the score stays under the threshold, the search starts
again on the photo turned by ±16° and ±24°. That photo is found again (18.25°, score 0.80). The 78
photos of the set, all above the threshold, keep the same result. Locating a photo under the
threshold goes from about 0.25 to 1.3 s.

The same day, a photo at 45° taken with the phone's camera was not found: beyond 32°, and the card
smaller than 45% of the short side. The second search now goes to ±16°, ±32° and ±45°, and accepts a
card of 38%. Both photos are flattened cleanly, in 1.3 to 1.4 s for the locating.

Then a card at 45° was reported as already straight: an inner frame, scored 0.64, passed the
threshold and prevented the second search. Under 0.72, the second search now takes place too, and
only replaces the first rectangle if it beats it by 0.08 without being clearly smaller. The 78 photos
are unchanged; locating goes from 146 to 180 ms on average. The photo of this case is a crop of a
screenshot, the original not having been sent.

### 2026-12-30: reprints and promos missing from krcg

The user noted three cards whose edition did not seem to be proposed. Two come from the Fifth Edition
Lasombra deck, “© 2024”, which krcg files under V5 (2020): the catalogue now adds 2024 to the V5
printings of the Lasombra and Hecata decks. Bench on the 78 photos with the rebuilt catalogue: rates
unchanged.

The third is a promo of April 2025 missing from krcg. Black Chantry's promo page gives 202 lines
identified and 20 not identified; 91 cards have a promo there while krcg knows none for them (counted
by name, not reread line by line).

These promos are then added to the catalogue (121, the others already being in krcg) and proposed
after the sets of the same year. Bench on the 78 photos: rates unchanged.

### 2026-12-30: 124 photos

New reference, code and catalogue unchanged since the previous measurement
(`reports/2026-12-30-all-124.json`).

| Photos | Card first | Year read | Language | Set first |
| --- | --- | --- | --- | --- |
| the 78 already measured | 75 | 62 | 75 | 66/75 |
| the 46 new ones | 44 | 34 | 43 | 31/44 |
| the 124 | 119 (96%) | 96 | 118 | 97/119 (82%) |

Reading: 4.4 s on average, 10.8 s at worst. Thirteen of the new photos have the right card and the
wrong set, eight of them with the year read: two sets come out the same year (V5 and 30th, NB3 and
SV5), and only the symbol tells them apart. The two new cards missed are trials at an angle on
“Information Highway”: on one the card is well flattened but the engine does not read the title, on
the other the locating fails.

### 2026-12-30: set symbol on the flattened card, 124 photos

Templates cut from the krcg scans (741, three cards per set and per type, the cards of the study set
left out), correlation of outlines at the fixed place of the symbol, among the sets of the card found
only.

| | Set first | Matching, mean |
| --- | --- | --- |
| without symbol | 97/119 | 0.37 s |
| with symbol | 103/119 (8 won, 2 lost) | 0.56 s |

Card, year and language unchanged. The two losses are two photos of the same promo (Jake Washington).
Still wrong, among others: DM, HttB, SP, BL and two reprints of 2024 and 2025. The thresholds (0.55
and 0.06) were chosen on these same photos, in a throwaway trial that gave 105/119. Weight of the
templates in JSON: 6.5 MB, to be reduced before the PWA.

Decision: keep.

### 2026-12-30: absence of a symbol as a sign of a promo, 124 photos

Promos rarely carry a symbol (user's remark). A promo already goes down when the symbol of another
set is recognised. The reverse, proposing the promo when no symbol is seen, was tried in two ways, on
16 photos without a symbol and 105 with one:

- the similarity score: 0.30 to 0.60 without a symbol, but under 0.55 for 37 photos with one;
- the contrast of the corner: an empty corner is frequent without a symbol, but a quarter of the
  photos with one show as little (white symbols, blur).

Neither separates the cases. A rule would wrongly put promos before sets with a pale symbol.
Decision: discard, to be taken up again with colour or sharper photos.

Check of the thresholds, on the results of the throwaway trial: chosen on 60 photos drawn at random
and judged on the other 59, 500 draws. Mean gain of 3 photos of 59 (5th to 95th percentile: 1 to 5),
no draw with a loss. The gain therefore does not depend on the choice of thresholds.

### 2026-12-30: reading by zones, trial on 124 photos

Throwaway trial on the flattened cards. Strips read in block mode (`psm 6`), `eng+fra`.

**Title** (top of the card, y from 0.02 to 0.14). As it is, the strip gives the right card 54 times of
121. Keeping only the light ink (the lightest 12% of pixels turn black, the rest white): 83. Cascade
chosen, 12% then 6%: **88 cards accepted of 121** (similarity of at least 0.75 and a lead of 0.1),
**all right**, 0.36 s on average.

**Copyright** (bottom right). Three passes (stretched contrast, then thresholds at 15% and 8%) give
the year 64 times of 121, against 96 of 124 with the full reading.

**Full scan simulated**: shortcut when the title is accepted and the year is read (or the card has a
single printing), otherwise the current reading.

| On 124 photos | Current reading | With shortcut |
| --- | --- | --- |
| Card | 119 | 120 |
| Set first (cards found) | 103/119 | 105/120 |
| Year read | 96 | 95 |
| Language | 118 | 114 |
| Mean time, median | 4.8 s, 4.0 s | 3.7 s, 2.4 s |

The shortcut serves 59 photos, in 0.8 s. Language drops: on a French card, the title strip sometimes
returns only the English subtitle (7 cases). To be fixed before writing the code. Thresholds chosen on
these same photos.

### 2026-12-31: 54 fresh photos, check of the symbol

First measurement on photos taken after the symbol recognition was written, including a burst with
deliberate traps (untidy pile, vampires present in two groups). Templates rebuilt without the cards of
the set.

| | Card | Set first | Year | Language |
| --- | --- | --- | --- | --- |
| the 54 fresh | 47 | 38/47 | 38 | 47 |
| the 124 before | 119 | 104/119 | 96 | 118 |
| the 178 | 166 | 142/166 | 134 | 165 |

Without the symbol, the same readings of the fresh photos gave about 29/47: the gain holds outside the
tuning photos. Normal pictures only (without the photo forced askew nor the untidy pile, at the user's
request): card 164/175, set 140/164. Both photos set aside do have the right card and set (Target
Vitals); the third one left out is a trial at an angle on “Information Highway”, missed.

Failures seen on the fresh photos:

- cards with the same text (“Hunting Ground”), of which only three were kept: fixed, 168/178 on the
  same readings, with no loss;
- the locating takes the frame of the illustration for the card and cuts the title (Gurchon Hall,
  Palla Grande);
- a title not read on an old card (Trap) or a blurred one (Mister Schwartz);
- François Villon G2 proposed for the G6 on a blurred photo: nothing compares the symbol between two
  cards of the same name;
- Alamut POD: the user thinks that the copyright of a POD print follows the year it was printed. To be
  checked before taking it into account.

### 2026-12-31: full bench on 180 photos

Bench `all` read again in full, catalogue and symbol templates rebuilt the same day without the cards
of the set. Two photos join the 178 of the previous measurement. **This is the current reference**
(`reports/2026-12-31-all-180.json`).

| | Card first | In the first three | Set first | Year | Language |
| --- | --- | --- | --- | --- | --- |
| the 178 already measured | 168 | 171 | 144/168 | 134 | 165 |
| the 2 new ones | 1 | 1 | 1/1 | 0 | 2 |
| the 180 | 169 (94%) | 172 | 145/169 (86%) | 134 (74%) | 167 (93%) |

Telling apart cards with the same text is confirmed on a real reading: 168 cards against 166, 144 right
sets against 142, no rate down.

Automatic photos give 140 cards of 147, with 121 right sets of 140. The other modes have too few photos
(13, 2 and 18 unmarked) to be compared.

Eleven cards are not first, three of them in second place. Four of these eleven photos are marked
blurred and one askew. Of the 24 wrong sets, 12 have no year read, and 13 have the right set in second
place.

Reading: 5.3 s on average, 19 s at worst, with two benches in parallel on a loaded laptop. These times
do not compare with those of the previous measurements.

Decision: keep. Half of the wrong sets come from an illegible year.

### 2026-12-31: should the Spanish model be loaded?

**On 45 public krcg scans** (15 cards, each in English, French and Spanish), with and without the `spa`
model:

| | `eng+fra` | `eng+fra+spa` |
| --- | --- | --- |
| Card first | 45/45 | 45/45 |
| Language right | 44/45 | 44/45 |
| Year read | 17/45 | 20/45 |
| Mean time, on 9 of them, PC at rest | 6.5 s | 8.1 s |

The 15 Spanish cards are recognised without the model, thanks to their translated texts. Scans are
clean images: this says nothing of a Spanish card photographed on a table.

**On 60 photos of the study set** (one in three, English and French, no symbols, three benches in
parallel):

| | `eng+fra` | `eng+fra+spa` |
| --- | --- | --- |
| Card first | 58/60 | 58/60 |
| Set first | 42/58 | 41/58 |
| Year read | 42/60 | 39/60 |
| Language right | 57/60 | 57/60 |
| Mean time | 7.7 s | 10.0 s |

Three years are lost, another is misread (2004 for 2024) and one right set is lost. On 60 photos these
gaps are too small to be certain; the extra time, 25 to 30%, shows in both trials.

Decision (user, 2027-01-01): do not load the Spanish model. Spanish stays among the languages
recognised, by the texts. To be measured again once the set holds Spanish photos.

### 2027-01-01: reading the title again when no card stands out

Starting point: Mister Schwartz, missed on a sharp, well-framed photo. His text is one word
(“Camarilla.”), and his white title on a yellow background is lost in grey levels. The band of the title is
cut out of the flattened card at two sizes (1 and 1.5), each point compared with its surroundings, and read
as a single line. Raising the contrast is what makes it legible; the blue channel gives nothing usable.

It is read again only when the first card scores below 0.5: 25 photos of the 180.

| | Card first | In the first three |
| --- | --- | --- |
| before | 169 | 172 |
| after | 171 | 174 |

The two cards gained are Mister Schwartz and Obfuscate, both with the right set, and none is lost. The
thresholds 0.35 and 0.6 were tried: 170 and 171. The threshold was chosen on these same photos, so the gain is
to be confirmed on new ones. On the photo of the day, outside the set, Mister Schwartz goes from missing to
second. Each reading takes about 0.3 s on the PC, hence 0.7 s on one photo in seven.

Decision (user, 2027-01-01): keep.

### 2027-01-01: which readings are sure

Question of Lot 23: which readings of a deck or a loan can be confirmed together. Bench on the 180
photos with the code of v2.9.0, the catalogue of 2026-12-31 and the symbol templates built without the
cards of the set. Card first: 171, set first: 147 of 171, language: 167.

- **Name.** 160 photos have a first card that leads the second by 0.10 or more, and all 160 are right.
  The largest lead of a wrong card is 0.047. The score alone separates less well: a wrong card reaches 0.68.
- **Language.** Right 167 times out of the 167 where one is read; the other 13 have none.
- **Set.** This is the weak point. By what led to it: single printing 19/19, symbol 88/92, copyright
  year 37/44, nothing 3/14.

With a lead of 0.10 and a language read, by rule for the set:

| Set considered sure when | Sure readings | Entirely right |
| --- | --- | --- |
| something on the card tells it (`setSure` of v2.9.0) | 141 | 129 (91.5%) |
| a single printing fits the symbol or the year | 110 | 107 (97.3%) |
| a single printing, or the symbol, and a single printing fits both it and the year | 92 | 91 (98.9%) |

The three errors of the second rule are two photos of Show of Force (V5A for DM) and a Parity Shift (NB2
for NB3), the only one left with the third. The rules were compared on these same photos, and the counts are
small: the real rates can be lower. To be measured again on new photos.

Decision (user, 2027-01-02): the second rule, for Lot 23 (D27).

## Leads for the scanning time

The steps follow one another: decoding, locating and flattening, reading the card (about 2.8 s at
1000 px), second reading of the whole photo one time in three, then matching (0.4 s).

1. **Read by zones, in cascade**: tried on 2026-12-30, with a gain in time and a loss on the language
   to be fixed first.
2. **Read the zones in parallel**: the time of the longest instead of the sum, at the price of one
   engine loaded per zone. Two at most, the cores of a phone being uneven and memory limited. Not
   measured.
3. **Start the second reading without waiting for the first**: about one second saved on average
   (estimate), computation wasted two times in three. Not measured.
4. **Read in the background during a burst**, while the next card is being photographed: the wait felt
   nearly disappears. Belongs to the application.

## Surveys

### 2026-12-12: set symbols on the krcg scans

Method: for each of the 51 sets of the krcg catalogue (`data/v5/expansions.json`), one crypt card and
one library card drawn at random among its printings, three of each for Promo and POD, or 104 scans
taken from `card/set/<set>/`. The upper right corner, enlarged, was read by eye. Shadows of Berlin and
Echoes of Gehenna have no image (empty address in the catalogue). One pair per set is not enough to
generalise: this survey says what was seen, not what is guaranteed.

The symbol is at the top right when there is one. On the crypt cards of the sets of 2002 to 2008
(Camarilla Edition, Anarchs, Legacies of Blood, Sword of Caine, Blood Shadowed Court…), it is much
larger than on library cards and runs down the frame; the area to cut out therefore depends on the type
of card and the period, not only on the set.

| Sets | What is seen |
| --- | --- |
| Jyhad, VTES | no symbol |
| Promo (6 images, 2005 to 2021), PP1, PP3 | no symbol; the user confirms that some promos have none |
| DS, AH, Sabbat, SW, FN, BL, BH, Gehenna, KMW, LoB, NoR, Third, SoC, LotN, TR, KoT, EK, HttB, DM, TU, AU, Anthology, LK, FoL | a symbol of their own, with no possible confusion in the sample |
| Tenth, 25th, 30th, Ant1 | a number or a Roman numeral (“10”, “25”, “30”, “I”) |
| CE, BSC | ankh, solid and dark (CE) or light blue (BSC) |
| V5, V5A, V5C | same ankh with a white outline, not distinguishable between these three sets at this resolution |
| SV5 | inverted ankh on a cogwheel, distinct from the others |
| FB | grey pawn |
| NB, NB2, NB3 | same red pawn, not distinguishable between the three |
| SP, HttBR, KoTR, POD | same barred gothic arch, not distinguishable between the four |
| PP2 | the image of Murmur of the False Will carries the “25” of 25th; that of Benedito has no symbol |

What it means for the recognition:

- a symbol often points to a group of sets, not a single one: it narrows the list of possible
  printings, it does not always settle it. Copyright and date remain necessary for V5 against V5A or
  V5C, NB against NB2 or NB3, and between SP, HttBR, KoTR and POD;
- without a symbol (Jyhad, VTES, many promos), the absence itself is a sign, to be combined with the
  rest;
- the scans are 393 × 538 px at most (358 × 500 for recent ones); the symbol of a library card takes
  about 15 × 30 px there. Enough to tell a pawn from an ankh, barely enough for two close ankhs;
- the POD images of krcg are real scans of POD prints, not copies of another set: on eight reprinted
  cards, no file is byte for byte identical to that of another set, and the texts differ when the card
  was revised. The PP2 image of Murmur of the False Will remains an exception to explain (real print or
  reused image).

Other krcg sources, checked the same day on .44 Magnum: `card/<name>.jpg` (default image, 358 × 500,
less compressed), `card/fr/` and `card/es/` (358 × 500), `card/<name>.webp` (358 × 500) and the archive
`card/_all_cards.zip` (267,898,042 bytes, 4,218 `card/*.webp` files, one image per card, without set).
None exceeds the resolution of `card/set/`, so krcg has no better source. No image crosses set and
language.

The “vtes.pl” and “ccgamez.com” watermarks on some of the scans show that they come from several sites.

## Open questions

- Reading time and memory on a real phone, and weight of the files to download.
- Symbol templates: 6.5 MB in JSON, to be reduced; the case of PP2.
- Old cards: their rights line (White Wolf, Wizards of the Coast) and the presence of the English title
  under a translated title remain to be observed.
- Spanish on real photos: the `all-es` bench is empty.
- POD prints: does the copyright follow the year of printing?
