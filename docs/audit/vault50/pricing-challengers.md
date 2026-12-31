# Vault 5.0 market premium challengers (offline)

Generated: 2026-12-31T04:22:07.272Z. Inputs: KTC trades updated 2026-12-30T14:53:44.051Z; recent Sleeper file updated 2026-12-30T19:57:51.775Z; grade values updated 2026-12-30T14:54:13.341Z; KTC values updated 2026-12-30T14:53:40.002Z.

No production formula, grading weight or Vault Values value was changed. These are offline comparisons on the checked-in market dataset. The production engine uses `marketQuantile(sorted, 0.5)` = `sorted[Math.round(0.5*(n-1))]` (upper-middle on even pools), `MARKET_MIN_COMPS=5`, `MARKET_MIN_NARROW=10`, `MARKET_ADJ_CAP=Infinity`. The grade publisher (`scripts/build-grade-values.js`) uses its own lower-middle median and a TE-premium-only pool, so the two surfaces can disagree for even pools and non-TEP match tiers.

## Coverage and pool structure

| Format | Keys | With main comps | No read (below threshold) | Reads | Fallback reads | Pool n median (min–max) | Source mix (KTC only/mixed/Sleeper only) | Date span median days | abs premium >100%/>200%/>500% |
|---|---:|---:|---:|---:|---:|---|---|---|---:|
| sf | 453 | 410 | 72 | 338 | 124 | 25 (5–1308) | 6/315/17 | 41 | 2/0/0 |
| sf_tep | 453 | 410 | 72 | 338 | 88 | 41.5 (5–1963) | 6/320/12 | 42 | 2/0/0 |
| sf_tepp | 453 | 410 | 72 | 338 | 115 | 28.5 (5–949) | 6/320/12 | 40 | 2/0/0 |
| oneQB | 446 | 390 | 78 | 312 | 83 | 33 (5–2274) | 0/247/65 | 37.5 | 8/3/1 |
| oneQB_tep | 446 | 390 | 78 | 312 | 223 | 14 (5–248) | 0/238/74 | 33 | 8/3/1 |
| oneQB_tepp | 446 | 390 | 78 | 312 | 305 | 49 (5–562) | 0/261/51 | 40 | 8/3/1 |

## Estimator comparison (change against current upper-middle median)

### sf

| Estimator | Assets | Changed >0.5pp | Median abs diff all (pp) | Median diff among changed (pp) | Mean abs diff (pp) | Max abs diff (pp) | Sign flips >0.5pp | abs >200% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| lowerMiddle | 338 | 130 | 0 | 2.602 | 1.834 | 41.045 | 14 | 0 |
| averageTwo | 338 | 100 | 0 | 2.275 | 0.917 | 20.523 | 7 | 0 |
| trimmed10 | 338 | 311 | 3.584 | 3.918 | 6.225 | 141.285 | 32 | 0 |
| trimmed20 | 338 | 305 | 2.708 | 3.165 | 4.198 | 129.634 | 27 | 0 |
| winsor10 | 338 | 308 | 4.274 | 4.47 | 6.527 | 135.378 | 40 | 0 |
| winsor20 | 338 | 317 | 3.672 | 3.952 | 5.305 | 137.037 | 30 | 0 |
| cap100 | 338 | 2 | 0 | 40.574 | 0.24 | 58.543 | 0 | 0 |
| cap200 | 338 | 0 | 0 | null | 0 | 0 | 0 | 0 |
| cap500 | 338 | 0 | 0 | null | 0 | 0 | 0 | 0 |
| ktcOnlyMedian | 279 | 226 | 4.169 | 5.577 | 6.877 | 56.053 | 60 | 0 |
| sleeperOnlyMedian | 326 | 235 | 2.128 | 3.792 | 4.563 | 62.283 | 37 | 0 |
| sourceBalancedMedian | 338 | 278 | 2.075 | 2.877 | 5.249 | 212.605 | 41 | 1 |

Engine parity sample: 43 checked, 0 mismatches; even pools in sample 21, where upper-middle differs from lower-middle: 19.
Grade publication: 325 readable assets have published grades; publisher-rule exact matches 188; engine vs published median abs diff 2.2pp (max 31.3pp, >1pp: 198).

Threshold sensitivity:

| min | narrow | Reads | Fallback | Changed >0.5pp vs default | Sign flips | Median abs change all (pp) | Median among changed (pp) | Max abs change (pp) | abs >200% |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 5 | 10 | 338 | 124 | 0 | 0 | 0 | null | 0 | 0 |
| 8 | 10 | 316 | 102 | 0 | 0 | 0 | null | 0 | 0 |
| 10 | 10 | 304 | 90 | 0 | 0 | 0 | null | 0 | 0 |
| 5 | 6 | 338 | 96 | 39 | 7 | 0 | 7.299 | 50.064 | 0 |
| 5 | 15 | 338 | 160 | 38 | 14 | 0 | 5.137 | 31.175 | 0 |
| 5 | 20 | 338 | 169 | 61 | 24 | 0 | 5.785 | 31.175 | 0 |
| 5 | 40 | 338 | 222 | 111 | 34 | 0 | 5.016 | 31.321 | 0 |

Source comparison: 267 assets have >=3 KTC and >=3 Sleeper comps; median abs KTC-vs-Sleeper median difference 8.536pp (max 84.563pp, sign flips 99); mixed pools 315; mean KTC share of pool 0.337. KTC feed rows use today's KTC values; Sleeper rows use their trade-date KTC values.

Top current positive premiums: Josh Williams 158.54% (n=18, 18K/0S, 2026-12-15..2026-12-27); Austin Ekeler 122.61% (n=8, 2K/6S, 2026-11-19..2026-12-15); Jack Endries 81.52% (n=6, 2K/4S, 2026-11-30..2026-12-28); Josh Cuevas 77.37% (n=9, 5K/4S, 2026-11-17..2026-12-26); Joe Flacco 73.76% (n=6, 0K/6S, 2026-11-29..2026-12-06).

Top current negative premiums: Cole Kmet -38.1% (n=7, 4K/3S); Darnell Washington -30.24% (n=31, 12K/19S); Ja'Kobi Lane -22.83% (n=24, 6K/18S); Evan Engram -19.78% (n=18, 1K/17S); De'Zhaun Stribling -17.3% (n=23, 6K/17S).

DeVito-like fixture (sf): pool "12-team Superflex, 1 PPR, no TE premium" n=35 (2 KTC + 33 Sleeper, 2026-11-28..2026-12-29), current upper-middle 40.839%, lower-middle 40.839%, average-of-two 40.839%, 10% trimmed 48.254%, KTC-only median null%, Sleeper-only median 40.839%, nowValue 1646, published grade null. Range -27.912%..124.694%.

### sf_tep

| Estimator | Assets | Changed >0.5pp | Median abs diff all (pp) | Median diff among changed (pp) | Mean abs diff (pp) | Max abs diff (pp) | Sign flips >0.5pp | abs >200% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| lowerMiddle | 338 | 123 | 0 | 2.624 | 2.006 | 41.045 | 10 | 0 |
| averageTwo | 338 | 96 | 0 | 2.296 | 1.003 | 20.523 | 7 | 0 |
| trimmed10 | 338 | 305 | 2.976 | 3.438 | 5.84 | 141.285 | 39 | 0 |
| trimmed20 | 338 | 300 | 2.043 | 2.408 | 3.925 | 129.634 | 25 | 0 |
| winsor10 | 338 | 303 | 3.496 | 4.029 | 6.132 | 135.378 | 44 | 0 |
| winsor20 | 338 | 306 | 2.831 | 3.244 | 4.919 | 137.037 | 36 | 0 |
| cap100 | 338 | 2 | 0 | 40.574 | 0.24 | 58.543 | 0 | 0 |
| cap200 | 338 | 0 | 0 | null | 0 | 0 | 0 | 0 |
| cap500 | 338 | 0 | 0 | null | 0 | 0 | 0 | 0 |
| ktcOnlyMedian | 297 | 231 | 2.77 | 3.783 | 5.051 | 48.231 | 42 | 0 |
| sleeperOnlyMedian | 320 | 257 | 2.55 | 3.643 | 4.84 | 62.283 | 42 | 0 |
| sourceBalancedMedian | 338 | 246 | 1.158 | 2.43 | 4.812 | 212.605 | 26 | 1 |

Engine parity sample: 43 checked, 0 mismatches; even pools in sample 19, where upper-middle differs from lower-middle: 16.
Grade publication: 325 readable assets have published grades; publisher-rule exact matches 186; engine vs published median abs diff 1.3pp (max 27pp, >1pp: 171).

Threshold sensitivity:

| min | narrow | Reads | Fallback | Changed >0.5pp vs default | Sign flips | Median abs change all (pp) | Median among changed (pp) | Max abs change (pp) | abs >200% |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 5 | 10 | 338 | 88 | 0 | 0 | 0 | null | 0 | 0 |
| 8 | 10 | 316 | 66 | 0 | 0 | 0 | null | 0 | 0 |
| 10 | 10 | 304 | 54 | 0 | 0 | 0 | null | 0 | 0 |
| 5 | 6 | 338 | 64 | 25 | 7 | 0 | 11.046 | 46.583 | 0 |
| 5 | 15 | 338 | 107 | 31 | 5 | 0 | 8.211 | 28.902 | 0 |
| 5 | 20 | 338 | 122 | 42 | 6 | 0 | 7.826 | 28.902 | 0 |
| 5 | 40 | 338 | 166 | 77 | 12 | 0 | 5.683 | 28.902 | 0 |

Source comparison: 279 assets have >=3 KTC and >=3 Sleeper comps; median abs KTC-vs-Sleeper median difference 6.602pp (max 84.563pp, sign flips 84); mixed pools 320; mean KTC share of pool 0.458. KTC feed rows use today's KTC values; Sleeper rows use their trade-date KTC values.

Top current positive premiums: Josh Williams 158.54% (n=18, 18K/0S, 2026-12-15..2026-12-27); Austin Ekeler 122.61% (n=8, 2K/6S, 2026-11-19..2026-12-15); Jack Endries 81.52% (n=6, 2K/4S, 2026-11-30..2026-12-28); Josh Cuevas 77.37% (n=9, 5K/4S, 2026-11-17..2026-12-26); Joe Flacco 73.76% (n=6, 0K/6S, 2026-11-29..2026-12-06).

Top current negative premiums: Cole Kmet -38.1% (n=7, 4K/3S); Oronde Gadsden -32.49% (n=15, 10K/5S); Darnell Washington -30.33% (n=10, 4K/6S); Malik Washington -30.16% (n=23, 7K/16S); Demario Douglas -22.37% (n=17, 4K/13S).

DeVito-like fixture (sf_tep): pool "12-team Superflex, 1 PPR, TE+" n=84 (28 KTC + 56 Sleeper, 2026-11-29..2026-12-28), current upper-middle 37.632%, lower-middle 37.632%, average-of-two 37.632%, 10% trimmed 43.708%, KTC-only median 18.864%, Sleeper-only median 40.839%, nowValue 1646, published grade 37.6. Range -25.273%..304.756%.

### sf_tepp

| Estimator | Assets | Changed >0.5pp | Median abs diff all (pp) | Median diff among changed (pp) | Mean abs diff (pp) | Max abs diff (pp) | Sign flips >0.5pp | abs >200% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| lowerMiddle | 338 | 133 | 0 | 3.168 | 2.104 | 41.045 | 15 | 0 |
| averageTwo | 338 | 105 | 0 | 2.441 | 1.052 | 20.523 | 8 | 0 |
| trimmed10 | 338 | 312 | 3.348 | 3.74 | 6.107 | 141.285 | 34 | 0 |
| trimmed20 | 338 | 305 | 2.401 | 2.703 | 4.232 | 129.634 | 27 | 0 |
| winsor10 | 338 | 312 | 4.158 | 4.592 | 6.411 | 135.378 | 41 | 0 |
| winsor20 | 338 | 319 | 3.561 | 3.706 | 5.351 | 137.037 | 39 | 0 |
| cap100 | 338 | 2 | 0 | 40.574 | 0.24 | 58.543 | 0 | 0 |
| cap200 | 338 | 0 | 0 | null | 0 | 0 | 0 | 0 |
| cap500 | 338 | 0 | 0 | null | 0 | 0 | 0 | 0 |
| ktcOnlyMedian | 287 | 225 | 4.573 | 6.313 | 7.008 | 74.533 | 57 | 0 |
| sleeperOnlyMedian | 325 | 267 | 2.789 | 3.581 | 5.644 | 116.105 | 41 | 0 |
| sourceBalancedMedian | 338 | 274 | 2.294 | 3.289 | 5.393 | 212.605 | 45 | 1 |

Engine parity sample: 43 checked, 0 mismatches; even pools in sample 21, where upper-middle differs from lower-middle: 19.
Grade publication: 326 readable assets have published grades; publisher-rule exact matches 198; engine vs published median abs diff 1.1pp (max 24.1pp, >1pp: 166).

Threshold sensitivity:

| min | narrow | Reads | Fallback | Changed >0.5pp vs default | Sign flips | Median abs change all (pp) | Median among changed (pp) | Max abs change (pp) | abs >200% |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 5 | 10 | 338 | 115 | 0 | 0 | 0 | null | 0 | 0 |
| 8 | 10 | 316 | 93 | 0 | 0 | 0 | null | 0 | 0 |
| 10 | 10 | 304 | 81 | 0 | 0 | 0 | null | 0 | 0 |
| 5 | 6 | 338 | 87 | 33 | 7 | 0 | 9.86 | 67.187 | 0 |
| 5 | 15 | 338 | 143 | 36 | 7 | 0 | 6.414 | 42.132 | 0 |
| 5 | 20 | 338 | 159 | 50 | 9 | 0 | 6.513 | 42.132 | 0 |
| 5 | 40 | 338 | 228 | 106 | 20 | 0 | 4.483 | 42.132 | 0 |

Source comparison: 274 assets have >=3 KTC and >=3 Sleeper comps; median abs KTC-vs-Sleeper median difference 9.381pp (max 125.852pp, sign flips 100); mixed pools 320; mean KTC share of pool 0.358. KTC feed rows use today's KTC values; Sleeper rows use their trade-date KTC values.

Top current positive premiums: Josh Williams 158.54% (n=18, 18K/0S, 2026-12-15..2026-12-27); Austin Ekeler 122.61% (n=8, 2K/6S, 2026-11-19..2026-12-15); Jack Endries 81.52% (n=6, 2K/4S, 2026-11-30..2026-12-28); Josh Cuevas 77.37% (n=9, 5K/4S, 2026-11-17..2026-12-26); Joe Flacco 73.76% (n=6, 0K/6S, 2026-11-29..2026-12-06).

Top current negative premiums: Cole Kmet -38.1% (n=7, 4K/3S); Mason Taylor -30.59% (n=13, 6K/7S); Darnell Washington -30.24% (n=31, 12K/19S); Dalton Schultz -29.23% (n=12, 5K/7S); Terrance Ferguson -24.82% (n=33, 15K/18S).

DeVito-like fixture (sf_tepp): pool "12-team Superflex, 1 PPR, TE++" n=50 (8 KTC + 42 Sleeper, 2026-11-28..2026-12-27), current upper-middle 47.514%, lower-middle 47.514%, average-of-two 47.514%, 10% trimmed 56.906%, KTC-only median 32.078%, Sleeper-only median 57.169%, nowValue 1646, published grade null. Range -30.57%..385.068%.

### oneQB

| Estimator | Assets | Changed >0.5pp | Median abs diff all (pp) | Median diff among changed (pp) | Mean abs diff (pp) | Max abs diff (pp) | Sign flips >0.5pp | abs >200% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| lowerMiddle | 312 | 119 | 0.033 | 2.424 | 2.925 | 195.5 | 14 | 3 |
| averageTwo | 312 | 88 | 0.017 | 2.096 | 1.462 | 97.75 | 7 | 3 |
| trimmed10 | 312 | 289 | 4.333 | 4.706 | 6.375 | 62.715 | 47 | 3 |
| trimmed20 | 312 | 278 | 3.137 | 3.539 | 4.708 | 82.495 | 31 | 3 |
| winsor10 | 312 | 299 | 5.035 | 5.21 | 7.094 | 52.272 | 50 | 3 |
| winsor20 | 312 | 299 | 4.341 | 4.494 | 6.188 | 65.736 | 41 | 3 |
| cap100 | 312 | 8 | 0 | 31.723 | 3.793 | 658 | 0 | 0 |
| cap200 | 312 | 3 | 0 | 193.686 | 2.504 | 558 | 0 | 0 |
| cap500 | 312 | 1 | 0 | 258 | 0.827 | 258 | 0 | 3 |
| ktcOnlyMedian | 166 | 157 | 8.356 | 8.61 | 11.506 | 84.49 | 52 | 0 |
| sleeperOnlyMedian | 310 | 180 | 0.823 | 2.17 | 3.177 | 195.5 | 13 | 3 |
| sourceBalancedMedian | 312 | 260 | 4.163 | 5.025 | 8.587 | 188.464 | 47 | 4 |

Engine parity sample: 45 checked, 0 mismatches; even pools in sample 26, where upper-middle differs from lower-middle: 24.
Grade publication: 298 readable assets have published grades; publisher-rule exact matches 207; engine vs published median abs diff 2.25pp (max 195.5pp, >1pp: 187).

Threshold sensitivity:

| min | narrow | Reads | Fallback | Changed >0.5pp vs default | Sign flips | Median abs change all (pp) | Median among changed (pp) | Max abs change (pp) | abs >200% |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 5 | 10 | 312 | 83 | 0 | 0 | 0 | null | 0 | 3 |
| 8 | 10 | 291 | 62 | 0 | 0 | 0 | null | 0 | 3 |
| 10 | 10 | 282 | 53 | 0 | 0 | 0 | null | 0 | 3 |
| 5 | 6 | 312 | 62 | 31 | 7 | 0 | 9.572 | 195.5 | 3 |
| 5 | 15 | 312 | 112 | 32 | 4 | 0 | 5.528 | 52.533 | 3 |
| 5 | 20 | 312 | 125 | 48 | 5 | 0 | 5.297 | 52.533 | 3 |
| 5 | 40 | 312 | 171 | 96 | 16 | 0 | 4.562 | 52.533 | 3 |

Source comparison: 164 assets have >=3 KTC and >=3 Sleeper comps; median abs KTC-vs-Sleeper median difference 10.111pp (max 122.474pp, sign flips 59); mixed pools 247; mean KTC share of pool 0.102. KTC feed rows use today's KTC values; Sleeper rows use their trade-date KTC values.

Top current positive premiums: Tommy DeVito 758% (n=12, 1K/11S, 2026-11-24..2026-12-24); Mason Rudolph 393.69% (n=10, 0K/10S, 2026-11-25..2026-12-07); Kyle McCord 229.54% (n=13, 0K/13S, 2026-11-17..2026-11-29); Drew Lock 136.02% (n=10, 0K/10S, 2026-11-15..2026-12-02); 2026 4th 127.43% (n=6, 0K/6S, 2026-11-17..2026-12-08).

Top current negative premiums: Efton Chism III -40.54% (n=5, 0K/5S); Chris Bell -29.85% (n=11, 3K/8S); Jake Ferguson -29.57% (n=11, 0K/11S); Xavier Worthy -29.09% (n=27, 2K/25S); Terry McLaurin -28.64% (n=13, 1K/12S).

DeVito-like fixture (oneQB): pool "1QB" n=12 (1 KTC + 11 Sleeper, 2026-11-24..2026-12-24), current upper-middle 758%, lower-middle 562.5%, average-of-two 660.25%, 10% trimmed 695.285%, KTC-only median null%, Sleeper-only median 562.5%, nowValue 450, published grade 562.5. Range 391.768%..1311.138%.

### oneQB_tep

| Estimator | Assets | Changed >0.5pp | Median abs diff all (pp) | Median diff among changed (pp) | Mean abs diff (pp) | Max abs diff (pp) | Sign flips >0.5pp | abs >200% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| lowerMiddle | 312 | 136 | 0.078 | 3.929 | 3.364 | 195.5 | 20 | 3 |
| averageTwo | 312 | 123 | 0.039 | 2.266 | 1.682 | 97.75 | 6 | 3 |
| trimmed10 | 312 | 293 | 4.333 | 4.61 | 6.316 | 62.715 | 33 | 3 |
| trimmed20 | 312 | 282 | 3.173 | 3.484 | 4.859 | 82.495 | 24 | 3 |
| winsor10 | 312 | 294 | 4.888 | 5.417 | 6.906 | 52.272 | 40 | 3 |
| winsor20 | 312 | 294 | 3.971 | 4.275 | 5.965 | 65.736 | 33 | 3 |
| cap100 | 312 | 8 | 0 | 30.941 | 3.795 | 658 | 0 | 0 |
| cap200 | 312 | 3 | 0 | 193.686 | 2.504 | 558 | 0 | 0 |
| cap500 | 312 | 1 | 0 | 258 | 0.827 | 258 | 0 | 3 |
| ktcOnlyMedian | 107 | 95 | 9.714 | 11.476 | 12.855 | 76.465 | 34 | 0 |
| sleeperOnlyMedian | 309 | 175 | 0.86 | 3.572 | 3.692 | 195.5 | 18 | 3 |
| sourceBalancedMedian | 312 | 251 | 4.503 | 6.07 | 8.203 | 97.75 | 53 | 3 |

Engine parity sample: 45 checked, 0 mismatches; even pools in sample 24, where upper-middle differs from lower-middle: 22.
Grade publication: 299 readable assets have published grades; publisher-rule exact matches 256; engine vs published median abs diff 1.5pp (max 195.5pp, >1pp: 159).

Threshold sensitivity:

| min | narrow | Reads | Fallback | Changed >0.5pp vs default | Sign flips | Median abs change all (pp) | Median among changed (pp) | Max abs change (pp) | abs >200% |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 5 | 10 | 312 | 223 | 0 | 0 | 0 | null | 0 | 3 |
| 8 | 10 | 291 | 202 | 0 | 0 | 0 | null | 0 | 3 |
| 10 | 10 | 282 | 193 | 0 | 0 | 0 | null | 0 | 3 |
| 5 | 6 | 312 | 174 | 83 | 27 | 0 | 8.74 | 56.989 | 3 |
| 5 | 15 | 312 | 265 | 84 | 20 | 0 | 4.76 | 38.532 | 3 |
| 5 | 20 | 312 | 288 | 121 | 33 | 0 | 4.95 | 38.532 | 3 |
| 5 | 40 | 312 | 305 | 148 | 41 | 0.24 | 5.459 | 58.168 | 3 |

Source comparison: 104 assets have >=3 KTC and >=3 Sleeper comps; median abs KTC-vs-Sleeper median difference 14.105pp (max 122.474pp, sign flips 43); mixed pools 238; mean KTC share of pool 0.128. KTC feed rows use today's KTC values; Sleeper rows use their trade-date KTC values.

Top current positive premiums: Tommy DeVito 758% (n=12, 1K/11S, 2026-11-24..2026-12-24); Mason Rudolph 393.69% (n=15, 2K/13S, 2026-11-25..2026-12-18); Kyle McCord 229.54% (n=27, 0K/27S, 2026-11-17..2026-12-07); Austin Ekeler 134.46% (n=18, 0K/18S, 2026-11-16..2026-12-10); 2026 4th 127.43% (n=6, 0K/6S, 2026-11-17..2026-12-08).

Top current negative premiums: Efton Chism III -40.54% (n=5, 0K/5S); Kyle Monangai -31.28% (n=11, 1K/10S); Jake Ferguson -29.57% (n=40, 2K/38S); Malik Willis -24.79% (n=29, 2K/27S); Zachariah Branch -20.2% (n=9, 2K/7S).

DeVito-like fixture (oneQB_tep): pool "1QB" n=12 (1 KTC + 11 Sleeper, 2026-11-24..2026-12-24), current upper-middle 758%, lower-middle 562.5%, average-of-two 660.25%, 10% trimmed 695.285%, KTC-only median null%, Sleeper-only median 562.5%, nowValue 450, published grade 562.5. Range 391.768%..1311.138%.

### oneQB_tepp

| Estimator | Assets | Changed >0.5pp | Median abs diff all (pp) | Median diff among changed (pp) | Mean abs diff (pp) | Max abs diff (pp) | Sign flips >0.5pp | abs >200% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| lowerMiddle | 312 | 82 | 0 | 3.866 | 2.471 | 195.5 | 11 | 3 |
| averageTwo | 312 | 71 | 0 | 2.82 | 1.235 | 97.75 | 6 | 3 |
| trimmed10 | 312 | 296 | 4.066 | 4.153 | 5.828 | 62.715 | 38 | 3 |
| trimmed20 | 312 | 278 | 2.533 | 2.862 | 4.165 | 82.495 | 21 | 3 |
| winsor10 | 312 | 295 | 5.393 | 5.559 | 6.793 | 52.272 | 46 | 3 |
| winsor20 | 312 | 291 | 3.882 | 4.034 | 5.523 | 65.736 | 34 | 3 |
| cap100 | 312 | 8 | 0 | 30.941 | 3.795 | 658 | 0 | 0 |
| cap200 | 312 | 3 | 0 | 193.686 | 2.504 | 558 | 0 | 0 |
| cap500 | 312 | 1 | 0 | 258 | 0.827 | 258 | 0 | 3 |
| ktcOnlyMedian | 185 | 171 | 8.081 | 9.015 | 10.665 | 76.465 | 58 | 0 |
| sleeperOnlyMedian | 310 | 157 | 0.51 | 1.915 | 2.784 | 195.5 | 11 | 3 |
| sourceBalancedMedian | 312 | 256 | 4.008 | 5.387 | 7.11 | 97.75 | 50 | 3 |

Engine parity sample: 45 checked, 0 mismatches; even pools in sample 25, where upper-middle differs from lower-middle: 23.
Grade publication: 266 readable assets have published grades; publisher-rule exact matches 181; engine vs published median abs diff 0.2pp (max 195.5pp, >1pp: 81).

Threshold sensitivity:

| min | narrow | Reads | Fallback | Changed >0.5pp vs default | Sign flips | Median abs change all (pp) | Median among changed (pp) | Max abs change (pp) | abs >200% |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 5 | 10 | 312 | 305 | 0 | 0 | 0 | null | 0 | 3 |
| 8 | 10 | 291 | 284 | 0 | 0 | 0 | null | 0 | 3 |
| 10 | 10 | 282 | 275 | 0 | 0 | 0 | null | 0 | 3 |
| 5 | 6 | 312 | 296 | 71 | 20 | 0 | 12.032 | 49.973 | 3 |
| 5 | 15 | 312 | 308 | 31 | 14 | 0 | 9.937 | 33.378 | 3 |
| 5 | 20 | 312 | 310 | 38 | 19 | 0 | 10.87 | 33.378 | 3 |
| 5 | 40 | 312 | 311 | 41 | 19 | 0 | 10.888 | 33.378 | 3 |

Source comparison: 183 assets have >=3 KTC and >=3 Sleeper comps; median abs KTC-vs-Sleeper median difference 9.555pp (max 122.474pp, sign flips 66); mixed pools 261; mean KTC share of pool 0.109. KTC feed rows use today's KTC values; Sleeper rows use their trade-date KTC values.

Top current positive premiums: Tommy DeVito 758% (n=12, 1K/11S, 2026-11-24..2026-12-24); Mason Rudolph 393.69% (n=15, 2K/13S, 2026-11-25..2026-12-18); Kyle McCord 229.54% (n=27, 0K/27S, 2026-11-17..2026-12-07); Austin Ekeler 134.46% (n=18, 0K/18S, 2026-11-16..2026-12-10); 2026 4th 127.43% (n=6, 0K/6S, 2026-11-17..2026-12-08).

Top current negative premiums: Efton Chism III -40.54% (n=5, 0K/5S); Jake Ferguson -29.57% (n=40, 2K/38S); Malik Willis -24.79% (n=29, 2K/27S); Breece Hall -23.41% (n=11, 0K/11S); 2028 Mid 1st -21.23% (n=16, 1K/15S).

DeVito-like fixture (oneQB_tepp): pool "1QB" n=12 (1 KTC + 11 Sleeper, 2026-11-24..2026-12-24), current upper-middle 758%, lower-middle 562.5%, average-of-two 660.25%, 10% trimmed 695.285%, KTC-only median null%, Sleeper-only median 562.5%, nowValue 450, published grade 562.5. Range 391.768%..1311.138%.

## Findings and proposed disclosure changes

- Premium reads mix KTC feed rows (priced at current KTC values) with Sleeper rows (priced at each trade date with KTC values from that day), and compare statistics across different formats when the narrow tier has fewer than 10 comps. Pools include both sources in one median.
- Proposed disclosure contract (no production change here): publish estimator name, pool n, format tier and fallback flag, KTC/Sleeper counts, trade date range, minimum-pool thresholds, current as-of date, and an outlier flag when |premium| exceeds a documented threshold or pool n is near the minimum.
- The production engine selector and grade publisher selector differ (format tier ladder vs TE-premium-only; upper-middle quantile vs lower-middle; publisher also skips assets whose current KTC value rose 20% over the pool median and suppresses premiums below 0.5pp).
- The uncapped current estimate has a heavy tail: `absOver100/200/500` counts above show assets whose headline premium exceeds +100%/+200%/+500%. Capped or trimmed alternatives change a subset of assets; recommended offline practice is to keep the production number unchanged unless approved, but publish pool n, tier/fallback label, KTC/Sleeper mix, date range, estimator name, and an explicit outlier flag when |premium| is extreme or pool n is near the minimum.
- Recurrence of the audit's DeVito premium case: oneQB now reads 758% on pool n=12 (1 KTC + 11 Sleeper, 2026-11-24..2026-12-24, fallback=true), while the dated published grade still carries 562.5. The pool combines sources/dates and is not capped; changing estimator, cap or threshold materially changes the headline.
- Threshold sensitivity table quantifies fallback instability: raising the narrow threshold moves more assets onto a broader pool and can change premiums materially or flip signs. A lower minimum increases coverage for low-liquidity assets at the cost of noisier medians.
- No official formula or grade weight changed; challenger comparisons are offline only.
