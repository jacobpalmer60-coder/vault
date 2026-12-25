# Vault 4.6 objective and sensitivity audit

Date: 2026-12-25. Engine `vault-strategy-4.6.0`. Fixture: 6 teams, 8 assets per side, max package size 2 (1,296 packages). Deterministic Node run, no network. Full receipt: `objective-sensitivity.json`.

## Result

- **Unique top package keys:** 3 across 8 distinct provisional weight profiles (8 unique profiles).
- **Sensitivity:** unstable in 15/24 bounded preset×objective runs; exhaustive top-two margin ranges 0.0024 to 0.18248 (median 0.0557).
- **Pareto frontier:** 136 non-dominated packages; identical across all objectives: true.
- **No weights were tuned to manufacture different recommendations.**

## Top-key groups

| Top package | Objectives | Mean weight cosine | Mean top-15 overlap |
| --- | --- | ---: | ---: |
| `player:q1-rb1=>pick:2027-1-2|player:q2-wr1` | retool, rebuild, maintain, accumulate_picks, sell_depreciating | 0.88 | 9.7/15 |
| `player:q1-rb2=>player:q2-qb1|player:q2-rb1` | contend, consolidate | 0.964 | 11/15 |
| `player:q1-rb2=>player:q2-rb3|player:q2-wr2` | acquire_undervalued | — | 15/15 |

## Component scales and effective leverage

| Component | Min | Max | Range | SD | Leverage vs lineup |
| --- | ---: | ---: | ---: | ---: | ---: |
| lineup | -1.5681 | 1.0729 | 2.641 | 0.7397 | 1x |
| depth | -0.3816 | 1.5648 | 1.9464 | 0.4569 | 0.74x |
| future | -0.2829 | 1.0459 | 1.3288 | 0.2531 | 0.5x |
| capital | -1.8571 | 1.8709 | 3.728 | 0.9714 | 1.41x |
| youth | -0.4213 | 0.5519 | 0.9732 | 0.2576 | 0.37x |
| depreciation | -2.8819 | 2.8583 | 5.7402 | 2.1904 | 2.17x |
| undervalued | -1.1811 | 1.1811 | 2.3622 | 0.5782 | 0.89x |

Effective leverage (declared weight × component range) reorders declared weights: lineup 3/8, depth 7/8, future 8/8, capital 6/8, youth 6/8, depreciation 8/8, undervalued 6/8. Component denominators differ (lineup/depth scale by 5% of lineup PPG; capital/depreciation/undervalued scale by 5% of known team value; future mixes lineup and value denominators; youth uses raw years plus share). This is a real normalisation asymmetry; it is disclosed and left unchanged in 4.6 because rescaling would change every validated utility and receipt.

## Per-objective summary

| Objective | Top utility | Margin | Stable | Top-15 overlap with contend | Top key |
| --- | ---: | ---: | --- | ---: | --- |
| contend | 1.39676 | 0.0557 | no | 15/15 | `player:q1-rb2=>player:q2-qb1|player:q2-rb1` |
| retool | 2.32922 | 0.18248 | yes | 2/15 | `player:q1-rb1=>pick:2027-1-2|player:q2-wr1` |
| rebuild | 3.37362 | 0.03585 | no | 2/15 | `player:q1-rb1=>pick:2027-1-2|player:q2-wr1` |
| maintain | 1.65338 | 0.02258 | no | 5/15 | `player:q1-rb1=>pick:2027-1-2|player:q2-wr1` |
| consolidate | 1.09103 | 0.01736 | no | 11/15 | `player:q1-rb2=>player:q2-qb1|player:q2-rb1` |
| accumulate_picks | 3.29064 | 0.09664 | yes | 2/15 | `player:q1-rb1=>pick:2027-1-2|player:q2-wr1` |
| sell_depreciating | 4.13316 | 0.06447 | yes | 0/15 | `player:q1-rb1=>pick:2027-1-2|player:q2-wr1` |
| acquire_undervalued | 1.23226 | 0.0024 | no | 9/15 | `player:q1-rb2=>player:q2-rb3|player:q2-wr2` |

## Preset sensitivity

| Preset | Runs | Unstable | Matches exhaustive top | Median evaluations |
| --- | ---: | ---: | ---: | ---: |
| fast | 8 | 5 | 8/8 | 74 |
| balanced | 8 | 5 | 8/8 | 224 |
| thorough | 8 | 5 | 8/8 | 580 |

## Findings

### Is agreement between objectives legitimate?

3 unique top package key(s) across 8 distinct provisional weight profiles. Groups: [retool, rebuild, maintain, accumulate_picks, sell_depreciating] (weight cosine 0.88, top-15 overlap mean 9.7/15); [contend, consolidate] (weight cosine 0.964, top-15 overlap mean 11/15); [acquire_undervalued] (weight cosine null, top-15 overlap mean 15/15).

**Conclusion:** PARTLY LEGITIMATE AGREEMENT, PARTLY INSUFFICIENT DIFFERENTIATION: the five objectives sharing the top package have correlated weights (mean cosine 0.88, mean within-group top-15 overlap 9.7/15) and share the same future/capital/depreciation direction, so one dominant package (send an aging RB for a 2027 first-round pick plus a WR) is genuinely best for all five. Those same profiles differ sharply from contend (top-15 overlap 0-5/15), so the agreement is not a scoring bug; it reflects that several provisional profiles were written with the same direction rather than orthogonal preferences. contend/consolidate also share a top key (weight cosine 0.964, top-15 overlap 11/15). acquire_undervalued is the most distinct profile (unique winner, top-15 overlap 9/15 with contend).

### Do objectives differ enough?

top-15 overlap with contend ranges 0/15 to 15/15; declared weights differ for all 8 profiles (8 unique profiles).

**Conclusion:** Weight profiles are distinct and change the ranked alternative lists, but on this fixture one package (send an aging RB for a 2027 first-round pick plus a WR) leads five future-oriented objectives. Objective differentiation is real in the alternative ordering, limited at the very top.

### Is there a normalisation issue?

Component ranges across the top-15 union differ by 2.17x relative to lineup (lineup 2.64, depth 1.95, future 1.33, capital 3.73, youth 0.97, depreciation 5.74, undervalued 2.36). Effective leverage ranks differ from declared weights for: lineup 3/8 objectives, depth 7/8 objectives, future 8/8 objectives, capital 6/8 objectives, youth 6/8 objectives, depreciation 8/8 objectives, undervalued 6/8 objectives.

**Conclusion:** YES, a measurable normalisation asymmetry exists: components are scaled by different denominators (lineup/depth by 5% of lineup PPG, capital/depreciation/undervalued by 5% of known team value, future by a mixed denominator, youth in raw years/share). Declared weights are therefore not equal units of influence. This was NOT tuned in 4.6 because changing component scaling would alter every measured recommendation, break the validated 4.6 receipts, and requires an explicit policy decision; it is disclosed here and in docs/vault-4-6.md.

### Are utility policies fragile?

Sensitivity is unstable in 15/24 bounded preset×objective runs. Exhaustive top-two utility margins are 0.0024 to 0.18248 (median 0.0557). Unstable runs by objective: contend 3/3, retool 0/3, rebuild 3/3, maintain 3/3, consolidate 3/3, accumulate_picks 0/3, sell_depreciating 0/3, acquire_undervalued 3/3.

**Conclusion:** YES: top-two margins are small (as low as 0.0024 on acquire_undervalued) so a ±25% single-weight change often swaps near-tied non-dominated packages. That is honest policy fragility around near-ties, not evidence that the measurements are wrong or that another package is clearly better. The UI discloses this with data-sensitivity.

## Recommendation

Do not tune the weight profiles merely to manufacture different recommendations. Keep the provisional-policy warning and sensitivity disclosure. If policy weights are to become comparable units of influence, schedule an explicit, versioned normalisation/policy review (not part of 4.6) that re-derives receipts and UI evidence.
