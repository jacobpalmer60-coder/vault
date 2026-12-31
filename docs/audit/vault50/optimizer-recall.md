# Vault 5.0 optimizer frontier recall investigation

Generated: 2026-12-31T08:14:53.218Z · Node v24.22.1

## Findings

- **The earlier low 8x8 recall was mostly a reporting cap, not only missed candidates.** The exhaustive feasible frontier has 83 trade packages; the returned alternatives list is capped at 15. Visible recall therefore cannot exceed 15/83 (18.07%) even when every returned package is on the frontier. Internal evaluated feasible-frontier coverage is higher and is now reported separately.
- **Actual search-coverage gap and correction.** On 8x8 the unevaluated slice was dominated by 2v2 packages while 1v2/2v1 packages held most frontier endpoints. Weighted 2:2:1 interleaving of asymmetric pair shapes raises internal feasible-frontier coverage on every 8x8 objective at thorough budget and most at balanced, while preserving best utility and non-dominated recommendations.
- **Recommendation quality was already sound on these fixtures.** All presets reach exhaustive best utility with zero regret and a non-dominated recommendation; the improvement is coverage/diversity, not a new recommendation claim.

## Grids (contend, max-benefit/provisional)

| Grid | Exhaustive frontier | Preset | Evals | Best utility | Regret | Internal frontier recall | Visible recall (cap 15) | Rec dominated | Internal frontier shapes | Distinct utilities / returned shapes | Runtime ms | Heap delta MB (coarse) |
|---|---:|---|---:|---:|---:|---|---|---|---:|---|---:|---:|
| 4x4 | 16 | fast | 62 | 7.1119 | 0 | 12/16 (75%) | 11/16 (68.75%) | false | {"1v2":12} | 11/1 | 62.57 | 1.55 |
| 4x4 | 16 | balanced | 100 | 7.1119 | 0 | 16/16 (100%) | 11/16 (68.75%) | false | {"1v2":14,"2v2":2} | 11/1 | 105.32 | 0.98 |
| 4x4 | 16 | thorough | 100 | 7.1119 | 0 | 16/16 (100%) | 11/16 (68.75%) | false | {"1v2":14,"2v2":2} | 11/1 | 79.52 | 15.88 |
| 6x6 | 39 | fast | 68 | 6.09134 | 0 | 15/39 (38.46%) | 14/39 (35.9%) | false | {"1v2":15} | 15/2 | 65.91 | 8.27 |
| 6x6 | 39 | balanced | 220 | 6.09134 | 0 | 29/39 (74.36%) | 15/39 (38.46%) | false | {"1v2":29} | 15/1 | 360.84 | 1.74 |
| 6x6 | 39 | thorough | 441 | 6.09134 | 0 | 39/39 (100%) | 15/39 (38.46%) | false | {"1v2":32,"2v2":7} | 15/1 | 590.84 | 27.67 |
| 8x8 | 83 | fast | 80 | 1.39676 | 0 | 32/83 (38.55%) | 15/83 (18.07%) | false | {"1v2":32} | 15/1 | 106.07 | -6.00 |
| 8x8 | 83 | balanced | 235 | 1.39676 | 0 | 42/83 (50.6%) | 15/83 (18.07%) | false | {"1v2":42} | 15/1 | 281.61 | -18.23 |
| 8x8 | 83 | thorough | 581 | 1.39676 | 0 | 74/83 (89.16%) | 15/83 (18.07%) | false | {"1v2":74} | 15/1 | 728.28 | 16.22 |

## Before/after (same script, baseline HEAD 424290b8)

| Fixture | Preset | Internal recall before → after | Δ pp | Visible recall before → after | Evals before → after | Best utility before → after | Runtime ms before → after | Dominated before → after |
|---|---|---|---:|---|---|---|---|---|
| grid 4x4 | fast | 12→12 (75%→75%) | 0 | 11→11 (68.75%→68.75%) | 62→62 | 7.1119→7.1119 | 305.26→62.57 | false→false |
| grid 4x4 | balanced | 16→16 (100%→100%) | 0 | 11→11 (68.75%→68.75%) | 100→100 | 7.1119→7.1119 | 192.52→105.32 | false→false |
| grid 4x4 | thorough | 16→16 (100%→100%) | 0 | 11→11 (68.75%→68.75%) | 100→100 | 7.1119→7.1119 | 417.64→79.52 | false→false |
| grid 6x6 | fast | 15→15 (38.46%→38.46%) | 0 | 14→14 (35.9%→35.9%) | 68→68 | 6.09134→6.09134 | 147.14→65.91 | false→false |
| grid 6x6 | balanced | 27→29 (69.23%→74.36%) | 5.13 | 15→15 (38.46%→38.46%) | 220→220 | 6.09134→6.09134 | 239.08→360.84 | false→false |
| grid 6x6 | thorough | 39→39 (100%→100%) | 0 | 15→15 (38.46%→38.46%) | 441→441 | 6.09134→6.09134 | 1497.56→590.84 | false→false |
| grid 8x8 | fast | 32→32 (38.55%→38.55%) | 0 | 15→15 (18.07%→18.07%) | 80→80 | 1.39676→1.39676 | 136.74→106.07 | false→false |
| grid 8x8 | balanced | 40→42 (48.19%→50.6%) | 2.41 | 15→15 (18.07%→18.07%) | 235→235 | 1.39676→1.39676 | 390.83→281.61 | false→false |
| grid 8x8 | thorough | 70→74 (84.34%→89.16%) | 4.82 | 15→15 (18.07%→18.07%) | 581→581 | 1.39676→1.39676 | 908.05→728.28 | false→false |
| objective contend | balanced | 40→42 (48.19%→50.6%) | 2.41 | 15→15 (18.07%→18.07%) | 235→235 | 1.39676→1.39676 | 391.13→312.22 | false→false |
| objective contend | thorough | 70→74 (84.34%→89.16%) | 4.82 | 15→15 (18.07%→18.07%) | 581→581 | 1.39676→1.39676 | 1265.13→771 | false→false |
| objective rebuild | balanced | 31→30 (37.35%→36.14%) | -1.21 | 15→15 (18.07%→18.07%) | 220→220 | 3.37362→3.37362 | 899.46→325.21 | false→false |
| objective rebuild | thorough | 58→71 (69.88%→85.54%) | 15.66 | 15→15 (18.07%→18.07%) | 580→580 | 3.37362→3.37362 | 1476.87→744.09 | false→false |
| objective acquire_undervalued | balanced | 28→31 (33.73%→37.35%) | 3.62 | 11→11 (13.25%→13.25%) | 233→233 | 1.23226→1.23226 | 220.33→260.81 | false→false |
| objective acquire_undervalued | thorough | 67→73 (80.72%→87.95%) | 7.23 | 14→15 (16.87%→18.07%) | 582→582 | 1.23226→1.23226 | 1070.66→522.36 | false→false |
| objective retool | balanced | 31→34 (37.35%→40.96%) | 3.61 | 15→15 (18.07%→18.07%) | 220→220 | 2.32922→2.32922 | 381.98→250.52 | false→false |
| objective retool | thorough | 62→73 (74.7%→87.95%) | 13.25 | 15→15 (18.07%→18.07%) | 580→580 | 2.32922→2.32922 | 914.34→745.83 | false→false |
| objective consolidate | balanced | 36→38 (43.37%→45.78%) | 2.41 | 15→15 (18.07%→18.07%) | 230→230 | 1.09103→1.09103 | 340.71→275.96 | false→false |
| objective consolidate | thorough | 72→75 (86.75%→90.36%) | 3.61 | 15→15 (18.07%→18.07%) | 583→580 | 1.09103→1.09103 | 825.69→814.71 | false→false |
| objective maintain | balanced | 35→35 (42.17%→42.17%) | 0 | 15→15 (18.07%→18.07%) | 223→221 | 1.65338→1.65338 | 266.49→289.78 | false→false |
| objective maintain | thorough | 65→73 (78.31%→87.95%) | 9.64 | 15→15 (18.07%→18.07%) | 580→580 | 1.65338→1.65338 | 731.32→832.57 | false→false |
| objective accumulate_picks | balanced | 30→29 (36.14%→34.94%) | -1.2 | 15→15 (18.07%→18.07%) | 224→224 | 3.29064→3.29064 | 264→270.21 | false→false |
| objective accumulate_picks | thorough | 56→69 (67.47%→83.13%) | 15.66 | 15→15 (18.07%→18.07%) | 580→580 | 3.29064→3.29064 | 741.28→671.52 | false→false |
| objective sell_depreciating | balanced | 32→31 (38.55%→37.35%) | -1.2 | 15→15 (18.07%→18.07%) | 220→220 | 4.13316→4.13316 | 298.8→266.28 | false→false |
| objective sell_depreciating | thorough | 62→75 (74.7%→90.36%) | 15.66 | 15→15 (18.07%→18.07%) | 580→580 | 4.13316→4.13316 | 806.5→734.31 | false→false |
| format superflex_tep_6x6 | fast | 16→16 (37.21%→37.21%) | 0 | 15→15 (34.88%→34.88%) | 68→68 | 12.60745→12.60745 | 77.95→48.59 | false→false |
| format superflex_tep_6x6 | balanced | 33→35 (76.74%→81.4%) | 4.66 | 15→15 (34.88%→34.88%) | 220→220 | 12.60745→12.60745 | 179.84→201.03 | false→false |
| format superflex_tep_6x6 | thorough | 43→43 (100%→100%) | 0 | 15→15 (34.88%→34.88%) | 441→441 | 12.60745→12.60745 | 496.84→346.47 | false→false |

## Eight objectives on 8x8

| Objective | Exhaustive frontier | Preset | Evals | Best utility | Regret | Internal frontier recall | Visible recall | Rec dominated |
|---|---:|---|---:|---:|---:|---|---|---|
| contend | 83 | fast | 80 | 1.39676 | 0 | 32/83 (38.55%) | 15/83 (18.07%) | false |
| contend | 83 | balanced | 235 | 1.39676 | 0 | 42/83 (50.6%) | 15/83 (18.07%) | false |
| contend | 83 | thorough | 581 | 1.39676 | 0 | 74/83 (89.16%) | 15/83 (18.07%) | false |
| rebuild | 83 | fast | 69 | 3.37362 | 0 | 22/83 (26.51%) | 15/83 (18.07%) | false |
| rebuild | 83 | balanced | 220 | 3.37362 | 0 | 30/83 (36.14%) | 15/83 (18.07%) | false |
| rebuild | 83 | thorough | 580 | 3.37362 | 0 | 71/83 (85.54%) | 15/83 (18.07%) | false |
| acquire_undervalued | 83 | fast | 79 | 1.23226 | 0 | 19/83 (22.89%) | 12/83 (14.46%) | false |
| acquire_undervalued | 83 | balanced | 233 | 1.23226 | 0 | 31/83 (37.35%) | 11/83 (13.25%) | false |
| acquire_undervalued | 83 | thorough | 582 | 1.23226 | 0 | 73/83 (87.95%) | 15/83 (18.07%) | false |
| retool | 83 | fast | 69 | 2.32922 | 0 | 24/83 (28.92%) | 15/83 (18.07%) | false |
| retool | 83 | balanced | 220 | 2.32922 | 0 | 34/83 (40.96%) | 15/83 (18.07%) | false |
| retool | 83 | thorough | 580 | 2.32922 | 0 | 73/83 (87.95%) | 15/83 (18.07%) | false |
| consolidate | 83 | fast | 76 | 1.09103 | 0 | 23/83 (27.71%) | 15/83 (18.07%) | false |
| consolidate | 83 | balanced | 230 | 1.09103 | 0 | 38/83 (45.78%) | 15/83 (18.07%) | false |
| consolidate | 83 | thorough | 580 | 1.09103 | 0 | 75/83 (90.36%) | 15/83 (18.07%) | false |
| maintain | 83 | fast | 74 | 1.65338 | 0 | 28/83 (33.73%) | 15/83 (18.07%) | false |
| maintain | 83 | balanced | 221 | 1.65338 | 0 | 35/83 (42.17%) | 15/83 (18.07%) | false |
| maintain | 83 | thorough | 580 | 1.65338 | 0 | 73/83 (87.95%) | 15/83 (18.07%) | false |
| accumulate_picks | 83 | fast | 74 | 3.29064 | 0 | 26/83 (31.33%) | 15/83 (18.07%) | false |
| accumulate_picks | 83 | balanced | 224 | 3.29064 | 0 | 29/83 (34.94%) | 15/83 (18.07%) | false |
| accumulate_picks | 83 | thorough | 580 | 3.29064 | 0 | 69/83 (83.13%) | 15/83 (18.07%) | false |
| sell_depreciating | 83 | fast | 69 | 4.13316 | 0 | 24/83 (28.92%) | 15/83 (18.07%) | false |
| sell_depreciating | 83 | balanced | 220 | 4.13316 | 0 | 31/83 (37.35%) | 15/83 (18.07%) | false |
| sell_depreciating | 83 | thorough | 580 | 4.13316 | 0 | 75/83 (90.36%) | 15/83 (18.07%) | false |

## Evaluation-budget sweep (8x8 contend)

| Budget | Evals | Best utility | Regret | Internal frontier matched | Internal recall % | Visible matched | Visible recall % | Rec dominated |
|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 32 | 32 | 1.32643 | 0.07033 | 8 | 9.64 | 8 | 9.64 | false |
| 52 | 52 | 1.32643 | 0.07033 | 21 | 25.3 | 15 | 18.07 | false |
| 80 | 80 | 1.39676 | 0 | 32 | 38.55 | 15 | 18.07 | false |
| 120 | 119 | 1.39676 | 0 | 33 | 39.76 | 15 | 18.07 | false |
| 160 | 156 | 1.39676 | 0 | 32 | 38.55 | 15 | 18.07 | false |
| 240 | 235 | 1.39676 | 0 | 42 | 50.6 | 15 | 18.07 | false |
| 360 | 348 | 1.39676 | 0 | 55 | 66.27 | 15 | 18.07 | false |
| 480 | 463 | 1.39676 | 0 | 68 | 81.93 | 15 | 18.07 | false |
| 600 | 581 | 1.39676 | 0 | 74 | 89.16 | 15 | 18.07 | false |
| 800 | 780 | 1.39676 | 0 | 78 | 93.98 | 15 | 18.07 | false |

## Independent exhaustive frontier references

| Grid | Packages applied | Skipped invalid | Independent frontier | Optimizer frontier | Same frontier | Same dominated set |
|---|---:|---:|---:|---:|---|---|
| 4x4 | 100 | 0 | 20 | 20 | true | true |
| 6x6 | 441 | 0 | 58 | 58 | true | true |
| 8x8 | 1296 | 0 | 136 | 136 | true | true |

## Determinism and reporting

- Sync/incremental parity: identical=true (235 evaluations, 34 incremental steps).
- Visibility audit: alternatives display cap 15; 8x8 exhaustive feasible frontier 83. The previous recall denominator was the exhaustive feasible frontier, while the numerator was the display alternatives list capped at 15. On 8x8 that caps visible recall at 15/83 (18.07%) even when every returned alternative is on the frontier. Internal feasible frontier coverage is higher and is now reported in search.coverage.

## Checks

- Passed 119/119; failed 0.

## Limitations

- Synthetic six-team fixtures only; these are not live-league or field-quality claims and do not prove optimality on other formats, constraints, weekly availability or larger pools.
- Runtime and heap deltas are single local run measurements without forced GC; compare only the same script/fixtures and treat them as coarse.
- Visible recall remains capped by the 15-alternative display list by design; internal recall measures evaluated search coverage.
- Recommendation mode and objective policy are pinned for comparability. No official pricing, grading weights or Vault Values changed.
