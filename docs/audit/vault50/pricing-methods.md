# Vault 5.0 offline pricing methodology investigation

Generated: 2026-12-31T06:41:11.965Z. Frozen checked-in public inputs only. No official pricing, grading weight or Vault Values change.

## Scope and definitions

- **Runtime engine:** market-data.js marketValue uses format tier ladder (12-team league context for these probes), threshold 10 for narrow tiers and 5 for broad QB fallback, marketQuantile(q=0.5) = sorted[Math.round(q*(n-1))] = upper-middle on even pools, MARKET_ADJ_CAP=Infinity, no risen filter, no 0.5pp suppression in the raw read.
- **Grade publisher:** scripts/build-grade-values.js uses same-TEP main pool when count>=10 else all main comps for QB format, sorted[Math.floor((n-1)/2)] = lower-middle, skips if current KTC >= 1.2*lower-middle trade-date KTC value, suppresses |premium|<0.5, rounds to 0.1pp.
- **Estimators:** lowerMiddle=sorted[floor((n-1)/2)]; upperMiddle=sorted[round((n-1)/2)]; midpointMedian=average of two middle for even n (same as linear q=.5); trimmed/winsor at 10%/20%; caps at 100/200/500pp; shrinkZeroK=(n*midpoint+k*0)/(n+k); shrinkPositionK=(n*midpoint+k*positionMedian)/(n+k).

## Aggregate coverage and estimator comparison

| Format | Valid reads | Fallback reads | Pool median | Mixed KTC/Sleeper | |premium|>200 |
|---|---:|---:|---:|---:|---:|
| sf | 338 | 124 | 25 | 315 | 0 |
| sf_tep | 338 | 88 | 41.5 | 320 | 0 |
| sf_tepp | 338 | 115 | 28.5 | 320 | 0 |
| oneQB | 312 | 83 | 33 | 247 | 3 |
| oneQB_tep | 312 | 223 | 14 | 238 | 3 |
| oneQB_tepp | 312 | 305 | 49 | 261 | 3 |

### Same-pool estimator differences versus runtime upper-middle

| Estimator | Assets | Changed >0.5pp | Median abs diff (pp) | Median among changed (pp) | Max abs diff (pp) | Sign flips >0.5pp | |v|>200 |
|---|---:|---:|---:|---:|---:|---:|---:|
| lowerMiddle | 1950 | 723 | 0 | 3.113 | 195.5 | 84 | 9 |
| midpointMedian | 1950 | 583 | 0 | 2.306 | 97.75 | 41 | 9 |
| upperMiddle | 1950 | 0 | 0 | — | 0 | 0 | 9 |
| trimmed10 | 1950 | 1806 | 3.668 | 4.091 | 141.285 | 223 | 9 |
| trimmed20 | 1950 | 1748 | 2.64 | 3.041 | 129.634 | 155 | 9 |
| winsor10 | 1950 | 1811 | 4.568 | 4.888 | 135.378 | 261 | 9 |
| winsor20 | 1950 | 1826 | 3.738 | 3.952 | 137.037 | 213 | 9 |
| cap100 | 1950 | 30 | 0 | 30.941 | 658 | 0 | 0 |
| cap200 | 1950 | 9 | 0 | 193.686 | 558 | 0 | 0 |
| cap500 | 1950 | 3 | 0 | 258 | 258 | 0 | 9 |
| shrinkZeroK5 | 1950 | 1280 | 1.023 | 2.234 | 291.941 | 39 | 6 |
| shrinkZeroK10 | 1950 | 1504 | 1.573 | 2.62 | 397.864 | 36 | 5 |
| shrinkZeroK20 | 1950 | 1644 | 2.394 | 3.177 | 510.406 | 32 | 3 |
| shrinkPositionK10 | 1950 | 1435 | 1.424 | 2.65 | 394.759 | 37 | 5 |
| shrinkPositionK20 | 1950 | 1590 | 2.197 | 3.126 | 506.137 | 62 | 3 |

### Median convention comparison (identical runtime pools)

| Format | Even pools | Even pools differing | Lower vs upper changed >0.5pp | Midpoint vs upper changed >0.5pp | Lower vs midpoint changed >0.5pp |
|---|---:|---:|---:|---:|---:|
| sf | 175 | 160 | 130 | 100 | 100 |
| sf_tep | 182 | 162 | 123 | 96 | 96 |
| sf_tepp | 178 | 163 | 133 | 105 | 105 |
| oneQB | 164 | 158 | 119 | 88 | 88 |
| oneQB_tep | 168 | 160 | 136 | 123 | 123 |
| oneQB_tepp | 156 | 145 | 82 | 71 | 71 |

## Publisher/runtime disagreement

Aggregate decomposition: `{"publishedNullReasons":{"publisherPoolBelowMin":0,"publisherRisen":49,"suppressedAbsLt0_5":48,"publisherRuleHasValueButPublishedNull":14},"snapshotConsistent":{"assets":1249,"samePool":565,"differentPool":684,"runtimeUpperOver0_5":703,"runtimeLowerOver0_5":472,"publisherPoolUpperOver0_5":406,"medianConventionDiffersOver0_5":484},"readableAssets":1950,"publishedAssets":1839,"samePoolAmongPublished":742,"differentPoolAmongPublished":1097,"medianConventionDiffersOver0_5ppAmongPublished":689,"publishedNullWithRuntimeRead":111,"publishedNullRuntimeUpperAbsOver100":3,"publishedNullRuntimeUpperOver200":3}`.

Snapshot-consistent subset (published grade equals recomputed publisher rule within 0.1pp): 1249/1839 published assets. Among them, 684 use a different pool than runtime, 703 differ from runtime upper-middle >0.5pp, and 484 have runtime upper vs lower differing >0.5pp. The remaining recomputation mismatches reflect frozen input drift between the grade file and newer market files (same-day updates), not a formula change.

| Format | Published | Same pool | Different pool | Upper vs published >0.5pp | Runtime lower on same pool >0.5pp | Publisher pool upper >0.5pp | Publisher rule match <=0.1pp | Published null (risen / suppressed / below min) |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| sf | 325 | 97 | 228 | 222 | 210 | 136 | 192 | 2 / 7 / 0 |
| sf_tep | 325 | 76 | 249 | 204 | 192 | 116 | 194 | 1 / 9 / 0 |
| sf_tepp | 326 | 103 | 223 | 200 | 185 | 125 | 201 | 3 / 5 / 0 |
| oneQB | 298 | 61 | 237 | 222 | 196 | 103 | 215 | 2 / 10 / 0 |
| oneQB_tep | 299 | 158 | 141 | 171 | 117 | 131 | 259 | 5 / 8 / 0 |
| oneQB_tepp | 266 | 247 | 19 | 100 | 46 | 91 | 188 | 36 / 9 / 0 |

The decomposition separates pool selection, median convention, risen/suppression filters and snapshot drift. Per-format absolute-difference medians and maxima are in the JSON receipt.

## Sample-size, league-size, scoring and TE-premium matching

| Config | Valid reads | Fallback reads | Changed >0.5pp vs production | Sign flips | |v|>200 |
|---|---:|---:|---:|---:|---:|
| production(min5,narrow10,ladder) | 1950 | 938 | 0 | 0 | 9 |
| min8 | 1821 | 809 | 0 | 0 | 9 |
| min10 | 1758 | 746 | 0 | 0 | 9 |
| narrow6 | 1950 | 779 | 282 | 75 | 9 |
| narrow15 | 1950 | 1095 | 252 | 64 | 9 |
| narrow20 | 1950 | 1173 | 360 | 96 | 9 |
| narrow40 | 1950 | 1403 | 579 | 142 | 9 |
| exactFormatOnlyMin5 | 1230 | 0 | 155 | 41 | 1 |
| exactFormatOnlyMin10 | 1012 | 0 | 0 | 0 | 0 |
| scoringFormatStrictMin5 | 1398 | 0 | 862 | 139 | 3 |
| scoringFormatStrictMin10 | 1151 | 0 | 663 | 96 | 1 |
| tepStrictMin5 | 1489 | 259 | 350 | 95 | 4 |
| tepStrictMin10 | 1255 | 243 | 0 | 0 | 2 |

TE matching totals: {"validReads":1950,"poolsAllSameTep":1282,"poolsMixedTep":668,"fallbackPoolsMixedTep":668,"fallbackPoolsSameTep":270,"sameTepCountBelowNarrow":695,"publisherFallbackCount":695,"publisherFallbackPoolMixedTep":668}

## DeVito and Mason Rudolph extremes

### n:tommy devito

- **sf**: pool n=35 (2 KTC/33 Sleeper, mixed), 12-team Superflex, 1 PPR, no TE premium, 2026-11-28..2026-12-29, current KTC 1646, runtime upper-middle 40.839% / lower-middle 40.839% / midpoint 40.839% / trimmed10 48.254% / winsor10 50.963% / cap200 40.839%; published grade null; publisher pool n=70 (same=false) lower-raw 40.839% rule=null risen=true; same-TEP comps runtime 35/35, publisher 70/70; range -27.912%..124.694%.
- **sf_tep**: pool n=84 (28 KTC/56 Sleeper, mixed), 12-team Superflex, 1 PPR, TE+, 2026-11-29..2026-12-28, current KTC 1646, runtime upper-middle 37.632% / lower-middle 37.632% / midpoint 37.632% / trimmed10 43.708% / winsor10 48.913% / cap200 37.632%; published grade 37.6; publisher pool n=117 (same=false) lower-raw 40.839% rule=40.8 risen=false; same-TEP comps runtime 84/84, publisher 117/117; range -25.273%..304.756%.
- **sf_tepp**: pool n=50 (8 KTC/42 Sleeper, mixed), 12-team Superflex, 1 PPR, TE++, 2026-11-28..2026-12-27, current KTC 1646, runtime upper-middle 47.514% / lower-middle 47.514% / midpoint 47.514% / trimmed10 56.906% / winsor10 60.739% / cap200 47.514%; published grade null; publisher pool n=66 (same=false) lower-raw 47.514% rule=null risen=true; same-TEP comps runtime 50/50, publisher 66/66; range -30.57%..385.068%.
- **oneQB**: pool n=12 (1 KTC/11 Sleeper, mixed), 1QB, 2026-11-24..2026-12-24, current KTC 450, runtime upper-middle 758% / lower-middle 562.5% / midpoint 660.25% / trimmed10 695.285% / winsor10 708.302% / cap200 200%; published grade 562.5; publisher pool n=12 (same=true) lower-raw 562.5% rule=562.5 risen=false; same-TEP comps runtime 8/12, publisher 8/12; range 391.768%..1311.138%.
- **oneQB_tep**: pool n=12 (1 KTC/11 Sleeper, mixed), 1QB, 2026-11-24..2026-12-24, current KTC 450, runtime upper-middle 758% / lower-middle 562.5% / midpoint 660.25% / trimmed10 695.285% / winsor10 708.302% / cap200 200%; published grade 562.5; publisher pool n=12 (same=true) lower-raw 562.5% rule=562.5 risen=false; same-TEP comps runtime 2/12, publisher 2/12; range 391.768%..1311.138%.
- **oneQB_tepp**: pool n=12 (1 KTC/11 Sleeper, mixed), 1QB, 2026-11-24..2026-12-24, current KTC 450, runtime upper-middle 758% / lower-middle 562.5% / midpoint 660.25% / trimmed10 695.285% / winsor10 708.302% / cap200 200%; published grade 562.5; publisher pool n=12 (same=true) lower-raw 562.5% rule=562.5 risen=false; same-TEP comps runtime 2/12, publisher 2/12; range 391.768%..1311.138%.

**Actual `oneQB` pool used for the extreme:**

| Date | Source | Shape | Him KTC | Other side | Premium % |
|---|---|---|---:|---:|---:|
| 2026-11-24 | sleeper | 1-1 | 413 | 2031 | 391.768 |
| 2026-12-02 | sleeper | 1-1 | 421 | 2164 | 414.014 |
| 2026-12-03 | sleeper | 1-1 | 421 | 2232 | 430.166 |
| 2026-11-25 | sleeper | 1-1 | 413 | 2192 | 430.751 |
| 2026-11-26 | sleeper | 1-1 | 411 | 2448 | 495.62 |
| 2026-12-08 | sleeper | 1-1 | 432 | 2862 | 562.5 |
| 2026-12-24 | ktc | 1-1 | 450 | 3861 | 758 |
| 2026-12-04 | sleeper | 1-1 | 433 | 3901 | 800.924 |
| 2026-12-02 | sleeper | 1-1 | 421 | 3863 | 817.577 |
| 2026-12-09 | sleeper | 1-2 | 447 | 5402 | 1108.501 |
| 2026-11-26 | sleeper | 1-2 | 411 | 5075 | 1134.793 |
| 2026-11-25 | sleeper | 1-2 | 413 | 5828 | 1311.138 |

### n:mason rudolph

- **sf**: pool n=48 (15 KTC/33 Sleeper, mixed), 12-team Superflex, 1 PPR, no TE premium, 2026-11-27..2026-12-20, current KTC 1857, runtime upper-middle 8.939% / lower-middle 8.177% / midpoint 8.558% / trimmed10 18.014% / winsor10 23.133% / cap200 8.939%; published grade 17.1; publisher pool n=96 (same=false) lower-raw 17.071% rule=17.1 risen=false; same-TEP comps runtime 48/48, publisher 96/96; range -41.567%..189.905%.
- **sf_tep**: pool n=91 (30 KTC/61 Sleeper, mixed), 12-team Superflex, 1 PPR, TE+, 2026-11-26..2026-12-20, current KTC 1857, runtime upper-middle 3.237% / lower-middle 3.237% / midpoint 3.237% / trimmed10 18.455% / winsor10 25.766% / cap200 3.237%; published grade 8.9; publisher pool n=132 (same=false) lower-raw 7.609% rule=7.6 risen=false; same-TEP comps runtime 91/91, publisher 132/132; range -42.25%..147.173%.
- **sf_tepp**: pool n=60 (8 KTC/52 Sleeper, mixed), 12-team Superflex, 1 PPR, TE++, 2026-11-26..2026-12-19, current KTC 1857, runtime upper-middle 4.117% / lower-middle 4.117% / midpoint 4.117% / trimmed10 13.397% / winsor10 17.949% / cap200 4.117%; published grade 13.8; publisher pool n=82 (same=false) lower-raw 9.931% rule=9.9 risen=false; same-TEP comps runtime 60/60, publisher 82/82; range -45.414%..200.701%.
- **oneQB**: pool n=10 (0 KTC/10 Sleeper, sleeperOnly), 1QB, no TE premium, 2026-11-25..2026-12-07, current KTC 659, runtime upper-middle 393.686% / lower-middle 362.48% / midpoint 378.083% / trimmed10 417.982% / winsor10 426.812% / cap200 200%; published grade 362.5; publisher pool n=10 (same=true) lower-raw 362.48% rule=362.5 risen=false; same-TEP comps runtime 10/10, publisher 10/10; range 228.651%..655.138%.
- **oneQB_tep**: pool n=15 (2 KTC/13 Sleeper, mixed), 1QB, 2026-11-25..2026-12-18, current KTC 659, runtime upper-middle 393.686% / lower-middle 393.686% / midpoint 393.686% / trimmed10 417.627% / winsor10 420.184% / cap200 200%; published grade 393.7; publisher pool n=15 (same=true) lower-raw 393.686% rule=393.7 risen=false; same-TEP comps runtime 4/15, publisher 4/15; range 228.651%..655.138%.
- **oneQB_tepp**: pool n=15 (2 KTC/13 Sleeper, mixed), 1QB, 2026-11-25..2026-12-18, current KTC 659, runtime upper-middle 393.686% / lower-middle 393.686% / midpoint 393.686% / trimmed10 417.627% / winsor10 420.184% / cap200 200%; published grade 393.7; publisher pool n=15 (same=true) lower-raw 393.686% rule=393.7 risen=false; same-TEP comps runtime 1/15, publisher 1/15; range 228.651%..655.138%.

**Actual `oneQB` pool used for the extreme:**

| Date | Source | Shape | Him KTC | Other side | Premium % |
|---|---|---|---:|---:|---:|
| 2026-11-27 | sleeper | 1-1 | 541 | 1778 | 228.651 |
| 2026-11-28 | sleeper | 1-1 | 553 | 2193 | 296.564 |
| 2026-11-25 | sleeper | 1-1 | 506 | 2262 | 347.036 |
| 2026-12-02 | sleeper | 1-1 | 563 | 2518 | 347.247 |
| 2026-12-07 | sleeper | 1-1 | 629 | 2909 | 362.48 |
| 2026-12-04 | sleeper | 1-1 | 586 | 2893 | 393.686 |
| 2026-12-02 | sleeper | 1-1 | 563 | 2913 | 417.407 |
| 2026-11-25 | sleeper | 1-1 | 506 | 3275 | 547.233 |
| 2026-12-01 | sleeper | 1-2 | 563 | 4223 | 632.199 |
| 2026-11-25 | sleeper | 1-1 | 506 | 3821 | 655.138 |

These extremes are small low-KTC-denominator QB pools where traded returns include draft picks or higher-valued pieces. The raw ratio `(other/him - 1)*100` is unbounded; the median of a dozen mixed-source comps moves with one comp and with even/odd parity. DeVito `oneQB` has 12 comps (1 KTC + 11 Sleeper, 2026-11-24..2026-12-24) and moves from 562.5% (lower-middle) to 758% (upper-middle) to 660.25% (midpoint); the `oneQB_tep`/`oneQB_tepp` sheets reuse the same broad 12-comp pool because same-TEP comps are below the narrow threshold (published 562.5%). Mason Rudolph `oneQB` has 10 Sleeper comps (2026-11-25..2026-12-07); its lower-middle is 362.5% and upper-middle 393.69%. Full per-comp evidence for every format is in the JSON receipt.

## Held-out completed trades (frozen comparables)

| Year | Player-only priced rows | Horizon | Observed | Mean abs initial-gap error (pp) | Mean abs zero-gap error (pp) | Favorite held % | Reversed % |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2024 | 1263 | 90d | 1263 | 18.04 | 30.924 | 77.63 | 22.21 |
| 2024 | 1263 | 365d | 1263 | 31.1 | 40.162 | 71.18 | 28.58 |
| 2025 | 1378 | 90d | 1378 | 16.004 | 31.382 | 82 | 17.93 |
| 2025 | 1378 | 365d | 1361 | 26.333 | 36.917 | 73.21 | 26.79 |
| 2026 | 1533 | 90d | 948 | 12.338 | 26.429 | 81.38 | 18.41 |
| 2026 | 1533 | 365d | 0 | — | — | — | — |

Chronological gap-shrinkage fit: {"90d":{"train2024":{"n":1263,"lambda":0.95,"mae":18.015,"maeAt1":18.04,"maeAt0":30.924},"test2025":{"n":1378,"lambda":1,"mae":16.004,"maeAt1":16.004,"maeAt0":31.382},"test2025Using2024Lambda":{"n":1378,"mae":16.034},"method":"Grid search lambda in [0,1] on 2024 player-only rows; evaluate on 2025. Exponential down-weighting of trade-date KTC gap; descriptive holdout, not a pricing promotion."},"365d":{"train2024":{"n":1263,"lambda":0.95,"mae":31.058,"maeAt1":31.1,"maeAt0":40.162},"test2025":{"n":1361,"lambda":0.95,"mae":26.312,"maeAt1":26.333,"maeAt0":36.917},"test2025Using2024Lambda":{"n":1361,"mae":26.312},"method":"Grid search lambda in [0,1] on 2024 player-only rows; evaluate on 2025. Exponential down-weighting of trade-date KTC gap; descriptive holdout, not a pricing promotion."}}

## Short-horizon player-price holdout

| Cutoff | Format | Pools | Full outcomes | Missing future | Estimator | Median abs % error | Mean abs % error | Directional hit % |
|---|---|---:|---:|---:|---|---:|---:|---:|
| 2026-11-30 | sf | 256 | 256 | 0 | unchangedKtc | 4.01 | 5.18 | — |
| 2026-11-30 | sf | 256 | 256 | 0 | lowerMiddle | 8.51 | 11.09 | 48.03 |
| 2026-11-30 | sf | 256 | 256 | 0 | upperMiddle | 8.46 | 11.16 | 46.06 |
| 2026-11-30 | sf | 256 | 256 | 0 | midpointMedian | 8.55 | 11.03 | 46.06 |
| 2026-11-30 | sf | 256 | 256 | 0 | trimmed10 | 9.62 | 12.07 | 42.91 |
| 2026-11-30 | sf | 256 | 256 | 0 | winsor10 | 10 | 12.36 | 42.52 |
| 2026-11-30 | sf | 256 | 256 | 0 | trimmed20 | 9.11 | 11.26 | 45.28 |
| 2026-11-30 | sf | 256 | 256 | 0 | winsor20 | 9.26 | 11.77 | 45.28 |
| 2026-11-30 | sf | 256 | 256 | 0 | cap100 | 8.46 | 11.15 | 46.06 |
| 2026-11-30 | sf | 256 | 256 | 0 | cap200 | 8.46 | 11.16 | 46.06 |
| 2026-11-30 | sf | 256 | 256 | 0 | cap500 | 8.46 | 11.16 | 46.06 |
| 2026-11-30 | sf | 256 | 256 | 0 | shrinkZeroK10 | 6.68 | 7.97 | 46.06 |
| 2026-11-30 | sf | 256 | 256 | 0 | shrinkPositionK10 | 6.93 | 8.53 | 45.67 |
| 2026-11-30 | sf | 256 | 256 | 0 | shrinkPositionK20 | 6.38 | 7.68 | 48.03 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | unchangedKtc | 2.28 | 3.2 | — |
| 2026-11-30 | oneQB | 269 | 269 | 0 | lowerMiddle | 8.03 | 15.73 | 53.16 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | upperMiddle | 8.17 | 17.09 | 52.61 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | midpointMedian | 8.12 | 16.29 | 53.53 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | trimmed10 | 11.13 | 20.01 | 47.96 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | winsor10 | 12.44 | 20.47 | 47.21 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | trimmed20 | 10.31 | 18.42 | 46.84 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | winsor20 | 11.76 | 19.49 | 48.7 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | cap100 | 8.17 | 13.95 | 52.61 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | cap200 | 8.17 | 15.11 | 52.61 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | cap500 | 8.17 | 17.09 | 52.61 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | shrinkZeroK10 | 5.87 | 9.43 | 53.53 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | shrinkPositionK10 | 6.08 | 9.81 | 50.56 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | shrinkPositionK20 | 5.21 | 7.92 | 49.44 |
| 2026-12-08 | sf | 287 | 287 | 0 | unchangedKtc | 2.19 | 3.32 | — |
| 2026-12-08 | sf | 287 | 287 | 0 | lowerMiddle | 7.06 | 10.23 | 51.06 |
| 2026-12-08 | sf | 287 | 287 | 0 | upperMiddle | 7.6 | 10.87 | 46.13 |
| 2026-12-08 | sf | 287 | 287 | 0 | midpointMedian | 7.12 | 10.32 | 48.59 |
| 2026-12-08 | sf | 287 | 287 | 0 | trimmed10 | 8.51 | 12.08 | 45.07 |
| 2026-12-08 | sf | 287 | 287 | 0 | winsor10 | 8.59 | 12.45 | 46.13 |
| 2026-12-08 | sf | 287 | 287 | 0 | trimmed20 | 7.72 | 11.07 | 46.48 |
| 2026-12-08 | sf | 287 | 287 | 0 | winsor20 | 8.08 | 11.7 | 44.01 |
| 2026-12-08 | sf | 287 | 287 | 0 | cap100 | 7.6 | 10.84 | 46.13 |
| 2026-12-08 | sf | 287 | 287 | 0 | cap200 | 7.6 | 10.87 | 46.13 |
| 2026-12-08 | sf | 287 | 287 | 0 | cap500 | 7.6 | 10.87 | 46.13 |
| 2026-12-08 | sf | 287 | 287 | 0 | shrinkZeroK10 | 4.71 | 6.77 | 48.59 |
| 2026-12-08 | sf | 287 | 287 | 0 | shrinkPositionK10 | 5.62 | 7.22 | 48.24 |
| 2026-12-08 | sf | 287 | 287 | 0 | shrinkPositionK20 | 4.86 | 6.35 | 47.89 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | unchangedKtc | 1.42 | 2.22 | — |
| 2026-12-08 | oneQB | 284 | 284 | 0 | lowerMiddle | 8.48 | 16.62 | 50.18 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | upperMiddle | 8.16 | 17.54 | 51.24 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | midpointMedian | 8.48 | 16.96 | 50.53 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | trimmed10 | 10.03 | 19.68 | 46.64 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | winsor10 | 10.99 | 20.28 | 48.06 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | trimmed20 | 9.6 | 18.28 | 46.29 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | winsor20 | 10.07 | 19.23 | 46.64 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | cap100 | 8.16 | 14.09 | 51.24 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | cap200 | 8.16 | 15.56 | 51.24 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | cap500 | 8.16 | 17.33 | 51.24 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | shrinkZeroK10 | 5.78 | 10.11 | 50.53 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | shrinkPositionK10 | 5.95 | 10.49 | 50.53 |
| 2026-12-08 | oneQB | 284 | 284 | 0 | shrinkPositionK20 | 5.08 | 8.31 | 48.76 |

## Market pricing versus acquisition utility

{
  "playerProjectedPpg": {
    "JoshAllen": 22.87,
    "TommyDeVito": 13.05,
    "MasonRudolph": 11.93
  },
  "source": "data/projections.json (2026; mean of positive weekly projected points wp; checked-in frozen file)",
  "syntheticRoster": "QB Josh Allen and QB Tommy DeVito only. This is a controlled roster illustration, not a real league or recommendation.",
  "legalLineupMarginal": {
    "oneQB": {
      "slots": [
        "QB"
      ],
      "withBoth": 22.87,
      "withoutDevito": 22.87,
      "marginalDevito": 0
    },
    "superflex": {
      "slots": [
        "QB",
        "SUPER_FLEX"
      ],
      "withBoth": 35.92,
      "withoutDevito": 22.87,
      "marginalDevito": 13.05
    }
  },
  "interpretation": "Market premium is a ratio of what managers paid to KTC value. Acquisition utility is the legal-lineup or roster benefit of adding/holding an asset in a specific league format and roster. In a 1QB lineup, DeVito has zero marginal lineup production behind Allen while his raw premium is extreme; in Superflex the same player fills a second QB slot. Price and utility answer different questions and should not be substituted for each other."
}

## Findings

- Production runtime and publisher use different selectors and medians. On 1,950 identical pools, lower-middle changes 723 assets (>0.5pp, 84 sign flips) and midpoint changes 583 (41 sign flips) versus runtime upper-middle. Publisher/runtime: 1839 published assets, 742 same pool and 1097 different pool; median convention differs >0.5pp on 689 published assets; 111 published-null assets still have a runtime read. The publisher also applies a risen filter and a 0.5pp suppression.
- The DeVito/Rudolph extremes are reproducible small-pool ratio artefacts, not data errors. They are sensitive to comp mix, parity, cap/shrinkage and pool thresholds. DeVito oneQB: lower-middle 562.5%, upper-middle 758%, midpoint 660.25%, cap200 200%; Rudolph oneQB: lower-middle 362.5%, upper-middle 393.69%, midpoint 378.08%, cap200 200%.
- Robust estimators reduce tail extremes but change many ordinary assets: trimmed10 changes 1806/1,950 assets, winsor10 1811, shrinkZeroK10 1504, while cap200 changes only 9 and removes all >200% tails. None is promoted here. Shrinking toward zero or position reduces small-sample uncertainty but biases genuine premiums, and cap200 leaves the bulk of the distribution unchanged while limiting the tail.
- Held-out completed trades show initial KTC gap is informative but not perfectly persistent (2024→2025 90d fit lambda 0.95; 365d lambda 0.95). In the short-horizon player-price holdout (2026-12-08 cutoff, 22d), unchanged KTC has median absolute error 2.19% (sf) / 1.42% (oneQB), while runtime upper-middle is 7.6% / 8.16% and shrinkZeroK10 is 4.71% / 5.78%. This is a diagnostic only: KTC marks are not team outcomes, the horizon is short, and every premium-adjusted estimator is worse than unchanged KTC at predicting later KTC in this sample.
- Market price answers "what did managers pay relative to KTC?" Acquisition utility answers "what does this asset add to this roster and format?". A high market premium can coexist with zero legal-lineup marginal (DeVito behind Josh Allen in 1QB) and positive marginal in Superflex.

## Proposed disclosure contract (offline only)

- Publish estimator/version, pool n, tier/fallback flag, same-TEP count, KTC/Sleeper mix, date range/as-of, thresholds, outlier flag and unavailable reason.
- Do not change official pricing, grading weights or Vault Values without explicit approval. A future revision should be evaluated on a longer chronological holdout and disclosed as a separate version.

## Limitations

- Comparable pools combine KTC feed rows priced at current KTC values with Sleeper rows priced at each trade date; this is a source/date mix, not a single-date panel.
- The comparables 2024/2025 files are bounded deterministic bottom-k samples, not the full archive; 2026 365-day outcomes are mostly immature; mixed rows have no published outcomes. No per-asset premium is stored there, so they test trade-date KTC gap persistence, not estimator variants.
- Player-price holdout horizons are only 22 or 30 days and cover only players still present in the frozen history; 2026-12-08 cutoff pools use trades before that date only. It is a short-horizon diagnostic, not a production promotion or predictive claim.
- Estimator comparisons use a 12-team, 1PPR league context for all six format sheets; other league sizes/PPR settings can select different pools.
- Acquisition-utility illustration uses checked-in 2026 weekly projections and a synthetic two-player roster; it is not a real team or recommendation.
- No network, raw archive, private archive, official formula, grade weight or Vault Values value was changed.
