# Vault 5.0 optimizer quality v2 (offline)

Generated: 2026-12-31T04:22:07.350Z. Pinned search-quality policy: recommendationMode=max-benefit, objectivePolicy=vault46-provisional unless a balanced case is named. No network, no pricing/grading changes.

## Grids (contend, max-benefit/provisional)

| Grid | Exhaustive evals | Exhaustive best | Preset | Evals | Best utility | Regret | Feasible frontier recall | Rec dominated? | Alternatives / distinct utilities / shapes | Runtime ms | Heap delta (MB, coarse) |
|---|---:|---:|---|---:|---:|---:|---:|---|---:|---:|---:|
| 4x4 | 100 | 7.1119 | fast | 62 | 7.1119 | 0 | 11/16 (68.75%) | false | 11/11/1 | 57.16 | -29.29 |
| 4x4 | 100 | 7.1119 | balanced | 100 | 7.1119 | 0 | 11/16 (68.75%) | false | 11/11/1 | 97.73 | 45.97 |
| 4x4 | 100 | 7.1119 | thorough | 100 | 7.1119 | 0 | 11/16 (68.75%) | false | 11/11/1 | 75.28 | -15.18 |
| 6x6 | 441 | 6.09134 | fast | 68 | 6.09134 | 0 | 14/39 (35.9%) | false | 15/15/2 | 55.25 | 36.94 |
| 6x6 | 441 | 6.09134 | balanced | 220 | 6.09134 | 0 | 15/39 (38.46%) | false | 15/15/1 | 181.78 | -0.44 |
| 6x6 | 441 | 6.09134 | thorough | 441 | 6.09134 | 0 | 15/39 (38.46%) | false | 15/15/1 | 354.69 | -5.49 |
| 8x8 | 1296 | 1.39676 | fast | 80 | 1.39676 | 0 | 15/83 (18.07%) | false | 15/15/1 | 114.8 | -6.21 |
| 8x8 | 1296 | 1.39676 | balanced | 235 | 1.39676 | 0 | 15/83 (18.07%) | false | 15/15/1 | 234.33 | 39.04 |
| 8x8 | 1296 | 1.39676 | thorough | 581 | 1.39676 | 0 | 15/83 (18.07%) | false | 15/15/1 | 937.37 | 11.43 |

Budget sweep on 8x8 contend: 32 evals -> best 1.32643, regret 0.07033, recall 9.64%; 52 evals -> best 1.32643, regret 0.07033, recall 18.07%; 80 evals -> best 1.39676, regret 0, recall 18.07%; 240 evals -> best 1.39676, regret 0, recall 18.07%; 480 evals -> best 1.39676, regret 0, recall 18.07%.

## Objectives (8x8)

| Objective | Exhaustive best | Preset | Evals | Best utility | Regret | Recall | Rec dominated? |
|---|---:|---|---:|---:|---:|---:|---|
| contend | 1.39676 | fast | 80 | 1.39676 | 0 | 15/83 (18.07%) | false |
| contend | 1.39676 | balanced | 235 | 1.39676 | 0 | 15/83 (18.07%) | false |
| contend | 1.39676 | thorough | 581 | 1.39676 | 0 | 15/83 (18.07%) | false |
| rebuild | 3.37362 | fast | 69 | 3.37362 | 0 | 15/83 (18.07%) | false |
| rebuild | 3.37362 | balanced | 220 | 3.37362 | 0 | 15/83 (18.07%) | false |
| rebuild | 3.37362 | thorough | 580 | 3.37362 | 0 | 15/83 (18.07%) | false |
| acquire_undervalued | 1.23226 | fast | 79 | 1.23226 | 0 | 12/83 (14.46%) | false |
| acquire_undervalued | 1.23226 | balanced | 233 | 1.23226 | 0 | 11/83 (13.25%) | false |
| acquire_undervalued | 1.23226 | thorough | 582 | 1.23226 | 0 | 14/83 (16.87%) | false |
| retool | 2.32922 | fast | 69 | 2.32922 | 0 | 15/83 (18.07%) | false |
| retool | 2.32922 | balanced | 220 | 2.32922 | 0 | 15/83 (18.07%) | false |
| retool | 2.32922 | thorough | 580 | 2.32922 | 0 | 15/83 (18.07%) | false |

## Alternate format (superflex + TE premium, 6x6)

Exhaustive best 12.60745; presets: fast evals 68, best 12.60745, regret 0, recall 34.88%; balanced evals 220, best 12.60745, regret 0, recall 34.88%; thorough evals 441, best 12.60745, regret 0, recall 34.88%.

## Missing partner evidence (6x6)

Exhaustive best 6.08975; presets: fast evals 67, best 6.08975, alternatives 12, complete-evidence alternatives 12; balanced evals 220, best 6.08975, alternatives 15, complete-evidence alternatives 15; thorough evals 315, best 6.08975, alternatives 15, complete-evidence alternatives 15. No NaN/Infinity utilities.

## Balanced-mode fair fixture (81 one-for-one packages)

Exhaustive best 0.3111 (feasible frontier 3); presets: fast evals 47, best 0.3111, regret 0, recall 100%, rec dominated false; balanced evals 81, best 0.3111, regret 0, recall 100%, rec dominated false; thorough evals 81, best 0.3111, regret 0, recall 100%, rec dominated false.

## Independent frontier validation

- 4x4: independent packages applied 100 (0 invalid skipped, combos 100); reference frontier 20, optimizer frontier 20; sameFrontier=true, sameDominatedSet=true.
- 6x6: independent packages applied 441 (0 invalid skipped, combos 441); reference frontier 58, optimizer frontier 58; sameFrontier=true, sameDominatedSet=true.

## Malformed candidate-vector probe

Source slice: strategy-optimizer.js lines 243–299 (dominates + computePareto), VM probe only.

- Lying dominated flag: recomputed -> paretoEfficient=false, dominatedBy=["a"].
- Non-finite outcome dimensions: NaN -> paretoEfficient=false, onFrontier=false; Infinity -> paretoEfficient=false, onFrontier=false.
- Missing outcome vector and incomplete evidence are excluded as expected.

## Allocation symmetry

| n | Default method | Scenario calls | Shares (first 3 + dummies omitted) | Symmetric | Exact-limit-14 calls | Exact-limit-14 ms |
|---:|---|---:|---|---:|---:|---:|
| 3 | exact | 8 | -4, -4, -4 | true | 8 | 0.07 |
| 8 | exact | 256 | -4, -4, -4 | true | 256 | 1.322 |
| 9 | exact | 512 | -4, -4, -4 | true | 512 | 2.621 |
| 10 | exact | 1024 | -4, -4, -4 | true | 1024 | 6.844 |
| 11 | exact | 2048 | -4, -4, -4 | true | 2048 | 13.278 |
| 12 | exact | 4096 | -4, -4, -4 | true | 4096 | 31.32 |

Confirmed defects:

Checks: 83 passed, 0 failed. No global optimality is claimed outside complete enumeration; recall is limited by the returned alternatives cap and is not a production performance or field-quality claim.
