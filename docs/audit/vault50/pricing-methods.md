# Vault 5.0 offline pricing methodology investigation

Generated: 2026-12-31T08:25:31.536Z. Frozen checked-in public inputs only. No official pricing, grading weight or Vault Values change.

## Scope and definitions

- **Runtime engine:** market-data.js marketValue uses format tier ladder (12-team league context for these probes), threshold 10 for narrow tiers and 5 for broad QB fallback, marketQuantile(q=0.5) = sorted[Math.round(q*(n-1))] = upper-middle on even pools, MARKET_ADJ_CAP=Infinity, no risen filter, no 0.5pp suppression in the raw read.
- **Grade publisher:** scripts/build-grade-values.js uses same-TEP main pool when count>=10 else all main comps for QB format, sorted[Math.floor((n-1)/2)] = lower-middle, skips if current KTC >= 1.2*lower-middle trade-date KTC value, suppresses |premium|<0.5, rounds to 0.1pp.
- **Estimators:** lowerMiddle=sorted[floor((n-1)/2)]; upperMiddle=sorted[round((n-1)/2)]; midpointMedian=average of two middle for even n (same as linear q=.5); trimmed/winsor at 10%/20%; caps at 100/200/500pp; shrinkZeroK=(n*midpoint+k*0)/(n+k); shrinkPositionK=(n*midpoint+k*positionMedian)/(n+k).

## Aggregate coverage and estimator comparison

| Format | Valid reads | Fallback reads | Pool median | Mixed KTC/Sleeper | |premium|>200 |
|---|---:|---:|---:|---:|---:|
| sf | 338 | 123 | 24 | 314 | 0 |
| sf_tep | 338 | 87 | 41.5 | 320 | 0 |
| sf_tepp | 338 | 113 | 28 | 320 | 0 |
| oneQB | 310 | 82 | 33.5 | 246 | 3 |
| oneQB_tep | 310 | 218 | 14 | 236 | 3 |
| oneQB_tepp | 310 | 303 | 47 | 260 | 3 |

### Same-pool estimator differences versus runtime upper-middle

| Estimator | Assets | Changed >0.5pp | Median abs diff (pp) | Median among changed (pp) | Max abs diff (pp) | Sign flips >0.5pp | |v|>200 |
|---|---:|---:|---:|---:|---:|---:|---:|
| lowerMiddle | 1944 | 679 | 0 | 3.175 | 195.5 | 88 | 9 |
| midpointMedian | 1944 | 558 | 0 | 2.235 | 97.75 | 35 | 9 |
| upperMiddle | 1944 | 0 | 0 | — | 0 | 0 | 9 |
| trimmed10 | 1944 | 1807 | 3.851 | 4.206 | 133.556 | 222 | 12 |
| trimmed20 | 1944 | 1750 | 2.661 | 2.97 | 97.708 | 157 | 9 |
| winsor10 | 1944 | 1821 | 4.655 | 5.032 | 112.982 | 271 | 9 |
| winsor20 | 1944 | 1813 | 3.719 | 4.034 | 109.581 | 211 | 9 |
| cap100 | 1944 | 30 | 0 | 27.427 | 658 | 0 | 0 |
| cap200 | 1944 | 9 | 0 | 193.686 | 558 | 0 | 0 |
| cap500 | 1944 | 3 | 0 | 258 | 258 | 0 | 9 |
| shrinkZeroK5 | 1944 | 1257 | 1.03 | 2.241 | 291.941 | 33 | 6 |
| shrinkZeroK10 | 1944 | 1464 | 1.56 | 2.681 | 397.864 | 31 | 5 |
| shrinkZeroK20 | 1944 | 1637 | 2.37 | 3.136 | 510.406 | 27 | 3 |
| shrinkPositionK10 | 1944 | 1411 | 1.424 | 2.657 | 394.759 | 38 | 5 |
| shrinkPositionK20 | 1944 | 1575 | 2.18 | 3.162 | 506.137 | 67 | 3 |

### Median convention comparison (identical runtime pools)

| Format | Even pools | Even pools differing | Lower vs upper changed >0.5pp | Midpoint vs upper changed >0.5pp | Lower vs midpoint changed >0.5pp |
|---|---:|---:|---:|---:|---:|
| sf | 167 | 151 | 117 | 100 | 100 |
| sf_tep | 169 | 148 | 109 | 90 | 90 |
| sf_tepp | 172 | 161 | 120 | 104 | 104 |
| oneQB | 144 | 140 | 95 | 69 | 69 |
| oneQB_tep | 156 | 154 | 138 | 120 | 120 |
| oneQB_tepp | 161 | 152 | 100 | 75 | 75 |

## Publisher/runtime disagreement

Aggregate decomposition: `{"publishedNullReasons":{"publisherPoolBelowMin":0,"publisherRisen":50,"suppressedAbsLt0_5":38,"publisherRuleHasValueButPublishedNull":26},"snapshotConsistent":{"assets":930,"samePool":415,"differentPool":515,"runtimeUpperOver0_5":524,"runtimeLowerOver0_5":344,"publisherPoolUpperOver0_5":296,"medianConventionDiffersOver0_5":333},"readableAssets":1944,"publishedAssets":1830,"samePoolAmongPublished":733,"differentPoolAmongPublished":1097,"medianConventionDiffersOver0_5ppAmongPublished":645,"publishedNullWithRuntimeRead":114,"publishedNullRuntimeUpperAbsOver100":3,"publishedNullRuntimeUpperOver200":3}`.

Snapshot-consistent subset (published grade equals recomputed publisher rule within 0.1pp): 930/1830 published assets. Among them, 515 use a different pool than runtime, 524 differ from runtime upper-middle >0.5pp, and 333 have runtime upper vs lower differing >0.5pp. The remaining recomputation mismatches reflect frozen input drift between the grade file and newer market files (same-day updates), not a formula change.

| Format | Published | Same pool | Different pool | Upper vs published >0.5pp | Runtime lower on same pool >0.5pp | Publisher pool upper >0.5pp | Publisher rule match <=0.1pp | Published null (risen / suppressed / below min) |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| sf | 325 | 97 | 228 | 222 | 207 | 143 | 175 | 2 / 6 / 0 |
| sf_tep | 325 | 78 | 247 | 201 | 184 | 113 | 187 | 1 / 8 / 0 |
| sf_tepp | 326 | 101 | 225 | 203 | 184 | 134 | 193 | 3 / 6 / 0 |
| oneQB | 295 | 61 | 234 | 228 | 213 | 150 | 113 | 2 / 6 / 0 |
| oneQB_tep | 296 | 152 | 144 | 193 | 167 | 158 | 149 | 5 / 6 / 0 |
| oneQB_tepp | 263 | 244 | 19 | 139 | 120 | 133 | 113 | 37 / 6 / 0 |

The decomposition separates pool selection, median convention, risen/suppression filters and snapshot drift. Per-format absolute-difference medians and maxima are in the JSON receipt.

## Sample-size, league-size, scoring and TE-premium matching

| Config | Valid reads | Fallback reads | Changed >0.5pp vs production | Sign flips | |v|>200 |
|---|---:|---:|---:|---:|---:|
| production(min5,narrow10,ladder) | 1944 | 926 | 0 | 0 | 9 |
| min8 | 1800 | 782 | 0 | 0 | 9 |
| min10 | 1749 | 731 | 0 | 0 | 9 |
| narrow6 | 1944 | 773 | 274 | 68 | 9 |
| narrow15 | 1944 | 1088 | 266 | 72 | 9 |
| narrow20 | 1944 | 1167 | 373 | 93 | 9 |
| narrow40 | 1944 | 1396 | 579 | 131 | 9 |
| exactFormatOnlyMin5 | 1228 | 0 | 148 | 37 | 1 |
| exactFormatOnlyMin10 | 1018 | 0 | 0 | 0 | 0 |
| scoringFormatStrictMin5 | 1392 | 0 | 856 | 135 | 3 |
| scoringFormatStrictMin10 | 1152 | 0 | 664 | 92 | 1 |
| tepStrictMin5 | 1489 | 261 | 344 | 94 | 4 |
| tepStrictMin10 | 1254 | 236 | 0 | 0 | 2 |

TE matching totals: {"validReads":1944,"poolsAllSameTep":1281,"poolsMixedTep":663,"fallbackPoolsMixedTep":663,"fallbackPoolsSameTep":263,"sameTepCountBelowNarrow":690,"publisherFallbackCount":690,"publisherFallbackPoolMixedTep":663}

## DeVito and Mason Rudolph extremes

### n:tommy devito

- **sf**: pool n=35 (2 KTC/33 Sleeper, mixed), 12-team Superflex, 1 PPR, no TE premium, 2026-11-28..2026-12-29, current KTC 1646, runtime upper-middle 40.839% / lower-middle 40.839% / midpoint 40.839% / trimmed10 48.254% / winsor10 50.963% / cap200 40.839%; published grade null; publisher pool n=70 (same=false) lower-raw 40.839% rule=null risen=true; same-TEP comps runtime 35/35, publisher 70/70; range -27.912%..124.694%.
- **sf_tep**: pool n=87 (28 KTC/59 Sleeper, mixed), 12-team Superflex, 1 PPR, TE+, 2026-11-29..2026-12-28, current KTC 1646, runtime upper-middle 37.632% / lower-middle 37.632% / midpoint 37.632% / trimmed10 43.518% / winsor10 48.246% / cap200 37.632%; published grade 37.6; publisher pool n=120 (same=false) lower-raw 37.632% rule=37.6 risen=false; same-TEP comps runtime 87/87, publisher 120/120; range -25.273%..304.756%.
- **sf_tepp**: pool n=52 (8 KTC/44 Sleeper, mixed), 12-team Superflex, 1 PPR, TE++, 2026-11-28..2026-12-27, current KTC 1646, runtime upper-middle 47.514% / lower-middle 47.514% / midpoint 47.514% / trimmed10 59.085% / winsor10 62.547% / cap200 47.514%; published grade null; publisher pool n=69 (same=false) lower-raw 47.514% rule=null risen=true; same-TEP comps runtime 52/52, publisher 69/69; range -30.57%..385.068%.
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

- **sf**: pool n=50 (15 KTC/35 Sleeper, mixed), 12-team Superflex, 1 PPR, no TE premium, 2026-11-27..2026-12-20, current KTC 1857, runtime upper-middle 16.425% / lower-middle 8.939% / midpoint 12.682% / trimmed10 17.026% / winsor10 23.346% / cap200 16.425%; published grade 17.1; publisher pool n=99 (same=false) lower-raw 17.071% rule=17.1 risen=false; same-TEP comps runtime 50/50, publisher 99/99; range -41.567%..189.905%.
- **sf_tep**: pool n=92 (30 KTC/62 Sleeper, mixed), 12-team Superflex, 1 PPR, TE+, 2026-11-26..2026-12-20, current KTC 1857, runtime upper-middle 11.016% / lower-middle 3.237% / midpoint 7.127% / trimmed10 18.538% / winsor10 25.622% / cap200 11.016%; published grade 8.9; publisher pool n=135 (same=false) lower-raw 11.016% rule=11 risen=false; same-TEP comps runtime 92/92, publisher 135/135; range -42.25%..147.173%.
- **sf_tepp**: pool n=63 (8 KTC/55 Sleeper, mixed), 12-team Superflex, 1 PPR, TE++, 2026-11-26..2026-12-19, current KTC 1857, runtime upper-middle 4.117% / lower-middle 4.117% / midpoint 4.117% / trimmed10 13.4% / winsor10 17.674% / cap200 4.117%; published grade 13.8; publisher pool n=85 (same=false) lower-raw 10.214% rule=10.2 risen=false; same-TEP comps runtime 63/63, publisher 85/85; range -45.414%..200.701%.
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
| 2026-11-30 | sf | 255 | 255 | 0 | unchangedKtc | 4.04 | 5.2 | — |
| 2026-11-30 | sf | 255 | 255 | 0 | lowerMiddle | 8.8 | 11.31 | 48.62 |
| 2026-11-30 | sf | 255 | 255 | 0 | upperMiddle | 8.36 | 11.39 | 46.25 |
| 2026-11-30 | sf | 255 | 255 | 0 | midpointMedian | 8.63 | 11.25 | 48.22 |
| 2026-11-30 | sf | 255 | 255 | 0 | trimmed10 | 9.32 | 12.64 | 45.45 |
| 2026-11-30 | sf | 255 | 255 | 0 | winsor10 | 9.55 | 12.9 | 43.48 |
| 2026-11-30 | sf | 255 | 255 | 0 | trimmed20 | 8.87 | 11.72 | 47.83 |
| 2026-11-30 | sf | 255 | 255 | 0 | winsor20 | 8.86 | 12.27 | 46.25 |
| 2026-11-30 | sf | 255 | 255 | 0 | cap100 | 8.36 | 11.38 | 46.25 |
| 2026-11-30 | sf | 255 | 255 | 0 | cap200 | 8.36 | 11.39 | 46.25 |
| 2026-11-30 | sf | 255 | 255 | 0 | cap500 | 8.36 | 11.39 | 46.25 |
| 2026-11-30 | sf | 255 | 255 | 0 | shrinkZeroK10 | 6.55 | 8 | 48.22 |
| 2026-11-30 | sf | 255 | 255 | 0 | shrinkPositionK10 | 6.86 | 8.42 | 47.83 |
| 2026-11-30 | sf | 255 | 255 | 0 | shrinkPositionK20 | 6.18 | 7.46 | 47.43 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | unchangedKtc | 2.27 | 3.24 | — |
| 2026-11-30 | oneQB | 269 | 269 | 0 | lowerMiddle | 7.97 | 15.61 | 53.53 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | upperMiddle | 8.14 | 16.39 | 51.67 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | midpointMedian | 8.79 | 15.9 | 51.67 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | trimmed10 | 10.99 | 19.32 | 46.1 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | winsor10 | 11.85 | 19.85 | 46.47 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | trimmed20 | 10.12 | 17.81 | 46.84 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | winsor20 | 11.18 | 18.89 | 47.21 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | cap100 | 8.14 | 13.35 | 51.67 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | cap200 | 8.14 | 14.42 | 51.67 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | cap500 | 8.14 | 16.39 | 51.67 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | shrinkZeroK10 | 5.75 | 9.23 | 51.67 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | shrinkPositionK10 | 6.18 | 9.59 | 50.19 |
| 2026-11-30 | oneQB | 269 | 269 | 0 | shrinkPositionK20 | 5.37 | 7.75 | 48.33 |
| 2026-12-08 | sf | 285 | 285 | 0 | unchangedKtc | 2.19 | 3.33 | — |
| 2026-12-08 | sf | 285 | 285 | 0 | lowerMiddle | 7.3 | 10.52 | 48.58 |
| 2026-12-08 | sf | 285 | 285 | 0 | upperMiddle | 7.5 | 10.99 | 46.1 |
| 2026-12-08 | sf | 285 | 285 | 0 | midpointMedian | 7.39 | 10.63 | 46.81 |
| 2026-12-08 | sf | 285 | 285 | 0 | trimmed10 | 8.9 | 12.51 | 45.39 |
| 2026-12-08 | sf | 285 | 285 | 0 | winsor10 | 9.28 | 12.84 | 45.04 |
| 2026-12-08 | sf | 285 | 285 | 0 | trimmed20 | 8.15 | 11.37 | 43.62 |
| 2026-12-08 | sf | 285 | 285 | 0 | winsor20 | 8.49 | 12.06 | 43.62 |
| 2026-12-08 | sf | 285 | 285 | 0 | cap100 | 7.5 | 10.96 | 46.1 |
| 2026-12-08 | sf | 285 | 285 | 0 | cap200 | 7.5 | 10.99 | 46.1 |
| 2026-12-08 | sf | 285 | 285 | 0 | cap500 | 7.5 | 10.99 | 46.1 |
| 2026-12-08 | sf | 285 | 285 | 0 | shrinkZeroK10 | 5 | 6.91 | 46.81 |
| 2026-12-08 | sf | 285 | 285 | 0 | shrinkPositionK10 | 5.31 | 7.29 | 45.39 |
| 2026-12-08 | sf | 285 | 285 | 0 | shrinkPositionK20 | 4.7 | 6.32 | 47.16 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | unchangedKtc | 1.41 | 2.22 | — |
| 2026-12-08 | oneQB | 282 | 282 | 0 | lowerMiddle | 8.16 | 16.05 | 50.53 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | upperMiddle | 8.08 | 17.45 | 50.53 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | midpointMedian | 7.92 | 16.53 | 49.47 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | trimmed10 | 9.73 | 19.08 | 45.91 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | winsor10 | 10.75 | 19.81 | 46.98 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | trimmed20 | 9.53 | 17.82 | 46.98 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | winsor20 | 10.46 | 18.73 | 47.69 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | cap100 | 8.08 | 14.15 | 50.53 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | cap200 | 8.08 | 15.46 | 50.53 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | cap500 | 8.08 | 17.24 | 50.53 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | shrinkZeroK10 | 5.95 | 9.9 | 49.47 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | shrinkPositionK10 | 6.24 | 10.23 | 49.11 |
| 2026-12-08 | oneQB | 282 | 282 | 0 | shrinkPositionK20 | 5.12 | 8.1 | 47.69 |

## Held-out actual completed-trade acquisition prices

Chronological holdout on frozen KTC public completed trades. One unique highest-KTC headliner per trade; observed acquisition premium = production marketPremium formula (other side adjusted KTC / headliner side adjusted KTC - 1). Predictors use only comps dated strictly before each cutoff, with production tier thresholds (10/10/10/5) and same trade format codes; missing pre-cutoff pool falls back to unchanged KTC (premium 0). Evaluated on actual completed-trade terms, not later KTC player values.

Primary chronological split: cutoff 2026-12-24 (train 2026-12-14..2026-12-23; holdout 2026-12-24..2026-12-30). Actual acquisition premium comes from completed trade terms, not later KTC player values. Missing pre-cutoff pools fall back to unchanged KTC (0% premium) in the all-holdout rows; production-readable rows use the identical pre-cutoff pool across estimators.

### sf — primary cutoff 2026-12-24

Feed window 2026-12-14..2026-12-30 (17d); decoded 20765/21561 trades, 20594 unique headliners (17286 players, 3308 picks); train 14729 / holdout 6036 trades; holdout headliners 5993; production-readable 5958 (99.42%); median pool n 32; fallback-tier reads 2233.

| Population | Estimator | n | Median abs premium error (pp) | Mean abs premium error (pp) | Median abs acquisition-cost error (%) | Direction hit % |
|---|---|---:|---:|---:|---:|---:|
| all holdout (KTC fallback when unreadable) | unchangedKtc | 5993 | 16.132 | 22.188 | 16.762 | 0 |
| all holdout (KTC fallback when unreadable) | runtimeUpperMiddle | 5993 | 17.626 | 22.552 | 18.142 | 54.23 |
| all holdout (KTC fallback when unreadable) | lowerMiddle | 5993 | 17.119 | 22.296 | 17.701 | 55.18 |
| all holdout (KTC fallback when unreadable) | midpointMedian | 5993 | 17.308 | 22.391 | 17.931 | 54.96 |
| all holdout (KTC fallback when unreadable) | trimmed10 | 5993 | 18.029 | 22.535 | 18.182 | 56.1 |
| all holdout (KTC fallback when unreadable) | winsor10 | 5993 | 18.238 | 22.668 | 18.638 | 55.83 |
| all holdout (KTC fallback when unreadable) | cap200 | 5993 | 17.626 | 22.552 | 18.142 | 54.23 |
| all holdout (KTC fallback when unreadable) | shrinkZeroK10 | 5993 | 16.867 | 22.119 | 17.572 | 54.96 |
| production-readable pre-cutoff pool | unchangedKtc | 5958 | 16.159 | 22.206 | 16.807 | 0 |
| production-readable pre-cutoff pool | runtimeUpperMiddle | 5958 | 17.679 | 22.573 | 18.175 | 54.56 |
| production-readable pre-cutoff pool | lowerMiddle | 5958 | 17.165 | 22.314 | 17.713 | 55.51 |
| production-readable pre-cutoff pool | midpointMedian | 5958 | 17.419 | 22.411 | 17.954 | 55.29 |
| production-readable pre-cutoff pool | trimmed10 | 5958 | 18.098 | 22.556 | 18.269 | 56.43 |
| production-readable pre-cutoff pool | winsor10 | 5958 | 18.252 | 22.689 | 18.669 | 56.16 |
| production-readable pre-cutoff pool | cap200 | 5958 | 17.679 | 22.573 | 18.175 | 54.56 |
| production-readable pre-cutoff pool | shrinkZeroK10 | 5958 | 16.9 | 22.136 | 17.603 | 55.29 |

Pre-cutoff pool empirical uncertainty: actual held-out premium inside p25..p75 47.16% (median width 31.78pp); inside p10..p90 73.11% (median width 62.39pp). Observed spread, not a confidence interval.

| Predicted premium bucket (runtime upper-middle) | n | Mean predicted (pp) | Median actual (pp) | Median abs error (pp) | Median abs cost error (%) |
|---|---:|---:|---:|---:|---:|
| < -50% | 0 | — | — | — | — |
| -50..-10% | 480 | -14.56 | -11.13 | 13.176 | 16.031 |
| -10..0% | 2454 | -4.83 | -6.33 | 13.731 | 15.238 |
| 0..10% | 2198 | 4.59 | -4.44 | 19.104 | 19.106 |
| 10..25% | 774 | 15.7 | -1.57 | 23.028 | 22.176 |
| 25..100% | 52 | 32.52 | -5.78 | 36.575 | 39.425 |
| >= 100% | 0 | — | — | — | — |

### oneQB — primary cutoff 2026-12-24

Feed window 2026-12-14..2026-12-30 (17d); decoded 3261/3437 trades, 3210 unique headliners (2593 players, 617 picks); train 2517 / holdout 744 trades; holdout headliners 731; production-readable 699 (95.62%); median pool n 17; fallback-tier reads 490.

| Population | Estimator | n | Median abs premium error (pp) | Mean abs premium error (pp) | Median abs acquisition-cost error (%) | Direction hit % |
|---|---|---:|---:|---:|---:|---:|
| all holdout (KTC fallback when unreadable) | unchangedKtc | 731 | 18.919 | 25.364 | 20.933 | 0 |
| all holdout (KTC fallback when unreadable) | runtimeUpperMiddle | 731 | 21.562 | 26.558 | 22.7 | 50.7 |
| all holdout (KTC fallback when unreadable) | lowerMiddle | 731 | 20.116 | 25.827 | 21.442 | 52.51 |
| all holdout (KTC fallback when unreadable) | midpointMedian | 731 | 20.824 | 26.055 | 21.984 | 50.84 |
| all holdout (KTC fallback when unreadable) | trimmed10 | 731 | 22.194 | 26.646 | 22.565 | 51.11 |
| all holdout (KTC fallback when unreadable) | winsor10 | 731 | 22.527 | 26.729 | 22.811 | 50.84 |
| all holdout (KTC fallback when unreadable) | cap200 | 731 | 21.562 | 26.558 | 22.7 | 50.7 |
| all holdout (KTC fallback when unreadable) | shrinkZeroK10 | 731 | 20.24 | 25.225 | 20.336 | 50.84 |
| production-readable pre-cutoff pool | unchangedKtc | 699 | 18.679 | 25.212 | 20.882 | 0 |
| production-readable pre-cutoff pool | runtimeUpperMiddle | 699 | 21.562 | 26.459 | 22.465 | 53.06 |
| production-readable pre-cutoff pool | lowerMiddle | 699 | 20.116 | 25.695 | 21.251 | 54.96 |
| production-readable pre-cutoff pool | midpointMedian | 699 | 20.824 | 25.934 | 21.624 | 53.21 |
| production-readable pre-cutoff pool | trimmed10 | 699 | 22.194 | 26.552 | 22.207 | 53.5 |
| production-readable pre-cutoff pool | winsor10 | 699 | 22.6 | 26.638 | 22.529 | 53.21 |
| production-readable pre-cutoff pool | cap200 | 699 | 21.562 | 26.459 | 22.465 | 53.06 |
| production-readable pre-cutoff pool | shrinkZeroK10 | 699 | 20.24 | 25.065 | 20.202 | 53.21 |

Pre-cutoff pool empirical uncertainty: actual held-out premium inside p25..p75 49.21% (median width 39.98pp); inside p10..p90 72.25% (median width 75.01pp). Observed spread, not a confidence interval.

| Predicted premium bucket (runtime upper-middle) | n | Mean predicted (pp) | Median actual (pp) | Median abs error (pp) | Median abs cost error (%) |
|---|---:|---:|---:|---:|---:|
| < -50% | 0 | — | — | — | — |
| -50..-10% | 91 | -16.71 | -8.8 | 15.688 | 16.253 |
| -10..0% | 218 | -4.46 | -11 | 19.146 | 21.561 |
| 0..10% | 182 | 5.4 | -7.48 | 19.304 | 21.204 |
| 10..25% | 136 | 16.54 | -1.45 | 24.514 | 24.927 |
| 25..100% | 72 | 32.81 | 1.09 | 36.27 | 29.267 |
| >= 100% | 0 | — | — | — | — |

### Chronological cutoff sensitivity (actual trade prices)

| Format | Cutoff | Holdout headliners | Readable % | Estimator | All-holdout median abs error (pp) | Readable-pool median abs error (pp) | All-holdout median abs cost error (%) |
|---|---|---:|---:|---|---:|---:|---:|
| sf | 2026-12-22 | 8733 | 99.1 | unchangedKtc | 16.031 | 16.038 | 16.6 |
| sf | 2026-12-22 | 8733 | 99.1 | runtimeUpperMiddle | 17.36 | 17.409 | 17.696 |
| sf | 2026-12-22 | 8733 | 99.1 | lowerMiddle | 16.914 | 16.991 | 17.269 |
| sf | 2026-12-22 | 8733 | 99.1 | midpointMedian | 17.107 | 17.151 | 17.512 |
| sf | 2026-12-22 | 8733 | 99.1 | shrinkZeroK10 | 16.746 | 16.795 | 17.056 |
| sf | 2026-12-24 | 5993 | 99.42 | unchangedKtc | 16.132 | 16.159 | 16.762 |
| sf | 2026-12-24 | 5993 | 99.42 | runtimeUpperMiddle | 17.626 | 17.679 | 18.142 |
| sf | 2026-12-24 | 5993 | 99.42 | lowerMiddle | 17.119 | 17.165 | 17.701 |
| sf | 2026-12-24 | 5993 | 99.42 | midpointMedian | 17.308 | 17.419 | 17.931 |
| sf | 2026-12-24 | 5993 | 99.42 | shrinkZeroK10 | 16.867 | 16.9 | 17.572 |
| sf | 2026-12-26 | 2632 | 99.39 | unchangedKtc | 16.242 | 16.282 | 16.827 |
| sf | 2026-12-26 | 2632 | 99.39 | runtimeUpperMiddle | 17.797 | 17.917 | 18.78 |
| sf | 2026-12-26 | 2632 | 99.39 | lowerMiddle | 17.034 | 17.086 | 18.185 |
| sf | 2026-12-26 | 2632 | 99.39 | midpointMedian | 17.36 | 17.475 | 18.49 |
| sf | 2026-12-26 | 2632 | 99.39 | shrinkZeroK10 | 17.259 | 17.336 | 18.15 |
| oneQB | 2026-12-22 | 1090 | 93.12 | unchangedKtc | 19.769 | 20.362 | 21.512 |
| oneQB | 2026-12-22 | 1090 | 93.12 | runtimeUpperMiddle | 22.978 | 23.426 | 23.065 |
| oneQB | 2026-12-22 | 1090 | 93.12 | lowerMiddle | 22.076 | 22.381 | 22.474 |
| oneQB | 2026-12-22 | 1090 | 93.12 | midpointMedian | 22.29 | 22.463 | 22.474 |
| oneQB | 2026-12-22 | 1090 | 93.12 | shrinkZeroK10 | 21.199 | 21.592 | 21.726 |
| oneQB | 2026-12-24 | 731 | 95.62 | unchangedKtc | 18.919 | 18.679 | 20.933 |
| oneQB | 2026-12-24 | 731 | 95.62 | runtimeUpperMiddle | 21.562 | 21.562 | 22.7 |
| oneQB | 2026-12-24 | 731 | 95.62 | lowerMiddle | 20.116 | 20.116 | 21.442 |
| oneQB | 2026-12-24 | 731 | 95.62 | midpointMedian | 20.824 | 20.824 | 21.984 |
| oneQB | 2026-12-24 | 731 | 95.62 | shrinkZeroK10 | 20.24 | 20.24 | 20.336 |
| oneQB | 2026-12-26 | 346 | 97.11 | unchangedKtc | 20.715 | 20.715 | 22.985 |
| oneQB | 2026-12-26 | 346 | 97.11 | runtimeUpperMiddle | 23.789 | 23.866 | 24.493 |
| oneQB | 2026-12-26 | 346 | 97.11 | lowerMiddle | 22.397 | 22.431 | 22.855 |
| oneQB | 2026-12-26 | 346 | 97.11 | midpointMedian | 22.71 | 22.73 | 24.259 |
| oneQB | 2026-12-26 | 346 | 97.11 | shrinkZeroK10 | 21.736 | 21.736 | 22.905 |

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

- Production runtime and publisher use different selectors and medians. On 1,950 identical pools, lower-middle changes 679 assets (>0.5pp, 88 sign flips) and midpoint changes 558 (35 sign flips) versus runtime upper-middle. Publisher/runtime: 1830 published assets, 733 same pool and 1097 different pool; median convention differs >0.5pp on 645 published assets; 114 published-null assets still have a runtime read. The publisher also applies a risen filter and a 0.5pp suppression.
- The DeVito/Rudolph extremes are reproducible small-pool ratio artefacts, not data errors. They are sensitive to comp mix, parity, cap/shrinkage and pool thresholds. DeVito oneQB: lower-middle 562.5%, upper-middle 758%, midpoint 660.25%, cap200 200%; Rudolph oneQB: lower-middle 362.5%, upper-middle 393.69%, midpoint 378.08%, cap200 200%.
- Robust estimators reduce tail extremes but change many ordinary assets: trimmed10 changes 1807/1,950 assets, winsor10 1821, shrinkZeroK10 1464, while cap200 changes only 9 and removes all >200% tails. None is promoted here. Shrinking toward zero or position reduces small-sample uncertainty but biases genuine premiums, and cap200 leaves the bulk of the distribution unchanged while limiting the tail.
- Held-out completed trades show initial KTC gap is informative but not perfectly persistent (2024→2025 90d fit lambda 0.95; 365d lambda 0.95). In the short-horizon player-price holdout (2026-12-08 cutoff, 22d), unchanged KTC has median absolute error 2.19% (sf) / 1.41% (oneQB), while runtime upper-middle is 7.5% / 8.08% and shrinkZeroK10 is 5% / 5.95%. This is a diagnostic only: KTC marks are not team outcomes, the horizon is short, and every premium-adjusted estimator is worse than unchanged KTC at predicting later KTC in this sample.
- Market price answers "what did managers pay relative to KTC?" Acquisition utility answers "what does this asset add to this roster and format?". A high market premium can coexist with zero legal-lineup marginal (DeVito behind Josh Allen in 1QB) and positive marginal in Superflex.
- Held-out actual completed-trade prices (primary cutoff 2026-12-24, frozen KTC feed): on the production-readable pre-cutoff pool, runtime upper-middle median absolute premium error is 17.679pp (sf, n=5958) and 21.562pp (oneQB, n=699); unchanged KTC is 16.159pp / 18.679pp on the identical pools and 16.132pp / 18.919pp across all held-out headliners. Actual-trade terms are noisy and this feed window is only 17 days; no estimator is promoted.

## Implemented additive disclosure contract

- Implemented in `pricing-provenance.js` and attached to `trade-policy.js` `priceAudit.provenance`, Trade Calculator pricing disclosure (`trade.html` + `trade-price-audit-ui.js`) and player-card market disclosure (`player-card.js`). Runtime read metadata is additive in `market-data.js`; official formulas, grading weights and Vault Values are unchanged.
- Disclosed: five separated pricing concepts, estimator/version, comparable population description, sample n, format tier/fallback, source mix, date window/as-of, thresholds, empirical uncertainty spread, published-vs-runtime difference and reasons, and unavailable reason when below threshold or runtime feed is not loaded.
- Do not change official pricing, grading weights or Vault Values without explicit approval. A future revision should be evaluated on a longer chronological actual-trade and later-value holdout and disclosed as a separate version.

## Limitations

- Comparable pools combine KTC feed rows priced at current KTC values with Sleeper rows priced at each trade date; this is a source/date mix, not a single-date panel.
- The comparables 2024/2025 files are bounded deterministic bottom-k samples, not the full archive; 2026 365-day outcomes are mostly immature; mixed rows have no published outcomes. No per-asset premium is stored there, so they test trade-date KTC gap persistence, not estimator variants.
- Player-price holdout horizons are only 22 or 30 days and cover only players still present in the frozen history; 2026-12-08 cutoff pools use trades before that date only. It is a short-horizon diagnostic, not a production promotion or predictive claim.
- Actual-trade-price holdout uses the frozen KTC trade feed window 2026-12-14..2026-12-30; all rows are priced on the 2026-12-30 KTC sheet, so chronological cutoffs separate trade-term dates but not historical KTC snapshots. It evaluates one unique highest-KTC headliner per trade against actual completed-trade terms, with production tier thresholds; it is descriptive, not a pricing promotion or predictive claim.
- Estimator comparisons use a 12-team, 1PPR league context for all six format sheets; other league sizes/PPR settings can select different pools.
- Acquisition-utility illustration uses checked-in 2026 weekly projections and a synthetic two-player roster; it is not a real team or recommendation.
- No network, raw archive, private archive, official formula, grade weight or Vault Values value was changed.
