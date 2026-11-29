# Transitscope

When a planet crosses in front of its star, the star dims for a few hours, again and again. Transitscope runs a box-least-squares transit search in your browser on 60 real Kepler light curves, then runs vetting tests that try to tell planets from the commonest false alarm, an eclipsing binary star. Thirty of the stars host confirmed planets and thirty are listed as false positives.

**Live:** https://aditya2375.github.io/transitscope/

![status](https://github.com/Aditya2375/transitscope/actions/workflows/ci.yml/badge.svg)

## Data and credit

Kepler data from the [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/) (the cumulative KOI table) and the [Mikulski Archive for Space Telescopes (MAST)](https://archive.stsci.edu/missions/kepler/lightcurves/) (long-cadence light curves of the Kepler mission). NASA data is in the public domain; this project is not endorsed by NASA.

- **Selection.** Stars with exactly one KOI that passes the cuts, period 2 to 30 days, model SNR above 25, dip depth above 400 ppm, Kepler magnitude below 14.5. 30 CONFIRMED and 30 FALSE POSITIVE stars, drawn at random from those stars. This is not the same as single-planet systems: 9 of the 30 planet stars (K00282.01, K00612.01, K00159.01, K00289.01, K00179.01, K00241.01, K01515.02, K00304.01, K02675.01) have 2 or 3 KOIs, other KOIs that fail the cuts, and 8 of those 9 have other confirmed planets. All 30 false-positive stars have exactly one KOI. That is a class difference: a planet star's light curve can contain other planets' dips, and a false-positive star's cannot. The drawn list is `tools/selected.json`; the draw itself is not scripted, so the list is the record. A third of each class (10 stars) is held out, so there are 40 dev and 20 held-out stars.
- **What is stored.** One small file per star in `docs/data/` (4.3 MB for 60): the PDCSAP flux with bad-quality points removed, divided by the per-quarter median, averaged onto a 1-hour grid and stored as integer parts per million (`tools/prep.py`). The raw FITS files (399 MB) are **not** in this repository. `tools/download.sh` fetched them from MAST and `tools/prep.py` reduced them (`python3 tools/prep.py RAW_DIR tools/selected.json docs/data`). Re-running it on the downloaded files reproduced every data file byte for byte.
- **Clip.** Stored values are clipped at plus or minus 32,000 ppm, so dips deeper than about 3.2% are cut off. Many false positives are that deep.

## What this is

- **Search.** `docs/lc.js` flattens each light curve (running median, 72 hours) and rebins it to 2 hours. `docs/bls.js` is a box least squares search written from the published idea (Kovacs, Zucker and Mazeh, 2002): fold at each of 23,887 trial periods between 2 and 30 days and find the box-shaped dip with the highest SNR, for widths of 2, 4, 6 and 8 hours. It uses none of another project's code.
- **Vetting.** `docs/vet.js`: depth of the dip, difference between odd and even dips, and a dip at phase 0.5 (a second eclipse).
- **Evaluation.** `docs/eval.js`: period recovery, vetting numbers by class, and single-test and combined false-positive flags, with thresholds chosen on the dev stars only.

What is not here: a real vetting pipeline, centroid or pixel-level tests, stellar parameters, faint stars, or any claim to find new planets. Box depths are biased low by up to about a third because the box phase snaps to 2-hour bins.

## Run it

Needs Node 20 or newer.

```bash
git clone https://github.com/Aditya2375/transitscope && cd transitscope
make test            # unit, parity locks, static checks (about 30 s)
make full            # recompute all 60 stars and compare to the stored results (about 90 s)
make serve           # http://localhost:8000
npm ci --ignore-scripts && npx playwright install chromium && make browser-test   # optional browser E2E
```

```js
import * as E from "./docs/eval.js";
import { readFileSync } from "node:fs";
console.log(E.analyze(readFileSync("docs/data/7778437.bin")));   // period, SNR, depth and vetting numbers for one star
```

## Results

Computed by `docs/eval.js` from `docs/data/catalog.json` and `docs/data/results.json`, locked in `tests/parity.mjs`, and recomputed live on the Results tab (a browser test compares every table to the Node numbers). The parity test also recomputes four stars from scratch; `make full` recomputes all 60.

### Read this first: small samples and what is by construction

There are 60 stars, 40 dev and 20 held out. One held-out star moves a rate by 10 points, so none of the differences below is a finding about Kepler in general. Eclipsing binaries are deep, so a depth cut separates them from small planets by construction. The stars have high model SNR, so the search is never tested on faint planets. By the author's account the star list and the 2 to 30 day range were fixed before any test was run (the repository cannot show this). Thresholds were not tuned on the held-out stars. Still, the author chose the star selection, the 2 to 30 day range, the dev and held-out split (seed 7) and the threshold grids. The depth grid starts at 2000 ppm and the chosen depth threshold is its lowest value, so a lower cut was not tried.

### 1. Did the search find the archive's period?

| Class | Split | Stars | Exact (1%) | Half or double | Missed |
|---|---|---|---|---|---|
| planet | dev | 20 | 17 | 0 | 3 |
| planet | held | 10 | 9 | 0 | 1 |
| false positive | dev | 20 | 18 | 2 | 0 |
| false positive | held | 10 | 9 | 0 | 1 |

26 of 30 planets and 27 of 30 false positives are recovered at the archive period. Two dev false positives lock onto half the period, as equal-depth eclipsing binaries do. The five other stars (four planets, one false positive) land at 0.36 to 1.13 times the archive period, and all five have a search SNR of 17 to 67. Two of the five (K01515.02 and K02675.01) are planet stars in multi-KOI systems; the other three have a search SNR of 28 to 67. I did not investigate further.

### 2. What the vetting numbers look like (medians, all 60 stars)

| Class | Stars | Dip depth (ppm) | Odd-even (sigma) | Secondary dip (sigma) | Search SNR |
|---|---|---|---|---|---|
| planet | 30 | 485 | 1.3 | 0.6 | 70 |
| false positive | 30 | 16680 | 3.9 | -2.3 | 522 |

False positives are far deeper (median 16,680 ppm against 485). Odd-even and secondary medians differ much less, and a median hides that many binaries show neither.

### 3. Single tests as false-positive flags

A star is flagged when its number is above a threshold. The threshold is the first value on a fixed grid that maximises balanced accuracy on the 40 dev stars; the held-out columns are then counted once.

| Test | Threshold from dev | Dev balanced accuracy % | Held: false positives flagged | Held: planets wrongly flagged | Held balanced accuracy % |
|---|---|---|---|---|---|
| dip depth (ppm) | 2000 | 82.5 | 7 of 10 | 1 of 10 | 80 |
| odd-even difference (sigma) | 2 | 65 | 7 of 10 | 4 of 10 | 65 |
| secondary dip (sigma) | 8 | 65 | 1 of 10 | 1 of 10 | 50 |
| search SNR | 200 | 77.5 | 6 of 10 | 1 of 10 | 75 |
| any of the first three | 2000 / 2 / 8 | 72.5 | 9 of 10 | 5 of 10 | 70 |

The depth rule flags 7 of 10 held-out false positives and wrongly flags 1 of 10 planets. No other test beats it on the held-out stars. Odd-even flags 7 of 10 held-out false positives but also 4 of 10 planets, and the secondary-dip test flags 1 of 10 and 1 of 10. The "any of the first three" rule catches 9 of 10 false positives but wrongly flags 5 of 10 planets, so its held-out balanced accuracy (70) is below depth alone (80).

## Checks

- `tests/unit.mjs`: hand-made data with known answers, injected planets and noise-only controls for the search, flattening, vetting and tables.
- `tests/parity.mjs`: the three tables cell by cell, data file sizes and counts, four stars recomputed.
- `tests/browser.mjs`: the page in a real browser, every Results table against Node, cold deep links, no overflow at 390 and 320 px, same-origin requests only.
- Mutation testing: 35 hand-made mutants of the search, vetting and evaluation code were each caught by the unit or parity tests.
- CI: Node 20, 22 and 24, the browser test, gitleaks on the full history, and rules against innerHTML, eval and any network call other than the page's own `data/` files.

## Licence

MIT. See LICENSE. Data credit above; NASA data is public domain.
