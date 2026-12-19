# Season replay and overlap validation

Saved 2026 ten-roster reference league, regular weeks 1–14, 2026-12-18 market close. Aggregate audit only. No raw records, manager IDs or private model estimates published. The owner workbook includes the chronological deal log and exact-versus-fast shares.

## What is observed

Across 19 saved transaction buckets, 32 league trades, 23 involving the reference roster. Match participants, additions, departures, pick origin, transferor and recipient against every reconstructed trade. Separately check starts and weekly points and reject duplicate period × roster × player use. All 818 usage rows reconciled. All 72 package entries matched both marks under the application keys. Decode the slim prior-close price path by summing deltas after the initial value and skipping gaps. For picks use the historical slot estimate at execution, then the later tier or draft conversion at follow-up. A quote match validates the arithmetic conditional on that mapping. It cannot prove custody or validate the estimate of the original pick position.

Two vacant rosters remain distinct with records 18–10 and 19–9. The reference roster finished 21–7, second with a bye. The saved bracket has no championship winner. No complete owner-tenure evidence for every deal. No inferred replacement-manager credit. Three draft slots conflict with first observed possession. Seven traded pick occurrences have player marks. Keep draft evidence separate from possession and withhold ambiguous downstream credit.

## What is modeled

For each full eligible week, reverse the still-supported player transfers and optimize assignment on both player pools, in integer cents via independent linear assignment. Add the difference of attainable lineups to each observed score. Recompute opponent outcomes and the median of all changed scores. This holds management residuals fixed and assumes optimal use of the changed player pool. It is not an observation of who would have started. Mixed weeks, unsupported rosters and departed acquisitions cannot be treated as a full week of uninterrupted benefit. Draft surplus and future picks are separate.

Fifteen deals contribute to at least one direct window. All 14 weekly joint reversals agree with the site. Observed minus modeled alternate is −66.28 points, −1 matchup and +1 median win, 21–7 in both records. Adding isolated effects would give −2.48 points, −6 matchups and −3 median decisions. These are incompatible interventions. Only the joint result counts each decision once.

| Week | Opposing seat | Observed vs alternate | Opponent observed vs alternate | Median observed vs alternate | Change from alternate |
|---|---|---|---|---|---|
| 1 | 3 | 205.82 / 179.00 | 198.06 / 198.06 | 161.21 / 166.67 | +1 matchup |
| 4 | 9 | 151.40 / 148.98 | 140.80 / 165.70 | 146.10 / 157.34 | +1 matchup, +1 median |
| 7 | 2 | 173.08 / 195.36 | 179.30 / 179.30 | 164.07 / 162.01 | −1 matchup |
| 12 | 6 | 149.24 / 150.66 | 150.22 / 150.22 | 149.73 / 152.61 | −1 matchup |
| 14 | 7 | 181.86 / 191.06 | 189.14 / 188.24 | 158.64 / 151.47 | −1 matchup |

Exhaustive reference uses 31,232 subset states summed across weeks. For n eligible trades and an excluded subset of size k, weight each added trade's marginal change by 1 / [n × choose(n−1,k)]. The app balances forward and reverse rotations above six trades instead of exponential enumeration on phones. All weeks here exceeded six. Absolute season errors per deal reached 0.943 points, 0.442 matchup wins and 0.178 median wins. The totals still reconcile. Avoid ranking near-equal individual trades on these shares.

## December 6 exchange

At 01:57 UTC, the package received was Charbonnet 3,557 plus a 2027 third 2,453 and 2028 second 3,200 against Gainwell 2,408 and Rice 4,174. The later ledger confirms both picks from seat 8 at seat 1. The 2028 ordinal is a midpoint estimate. Prior range positions of the three players were 100%, 19.23% and 0%. This describes recent prices and cannot establish timing skill.

* Additive marks were 9,210 vs 6,582 then 9,917 vs 6,301. The lead grew by 988. Package returns were +7.68% and −4.27%, a spread of +11.95 percentage points. The grade uses package values 9,210 vs 6,849 with historical leader 9,636. The absolute symmetric gap is 29.404%, Lopsided. All 32 buckets and signed differences matched recomputation on the corrected reference inputs. No observed bucket changes from the baseline.
* An earlier Charbonnet exit and December repurchase form distinct periods. A May pick became Allen, subsequently part of the Goff package for Rice. The onward Rice deal added Gainwell, so the entire return cannot be attributed to Allen. Do not count both the outgoing pick and the converted player as retained.
* Mixed W13 showed 26.50 starting points from Charbonnet. Exclude it from reversal. In W14 Charbonnet started for 16.90, Rice for 5.50. Gainwell game participation is unknown. In isolation the reference side gained 4.00 modeled points and no decision. Its opponent scored 189.14 against 181.86 or 177.86. The partner scored 153.52 vs 164.62 with median 158.64 vs 164.19, a modeled lost median win. This differs from the joint W14 scenario above.
* Exact shared attribution for the reference roster is +3.935 points, +0.043 matchup and +0.083 median. Fast estimates are +4.004, 0 and +0.038. Neither share is a literal game won. Both teams were in contention by the prior 12 weeks, 18–6 and 15–9. The selling side could be targeting receivers. No observed intent or evidence that the short-term sacrifice paid off.
* Seven deals had usable reconstructed postseason inputs. Independently checked prior standings, injury cutoffs and schedule-only future fields. Reran the existing model, rather than treating its probabilities as independently calibrated. For this deal, 2,000 paired draws gave 100→100% playoff, 68.85→69.35% bye and 20.65→20.70% title. At 20,000 draws the last two were 67.805→68.340% and 21.170→21.255%. A tiny modeled shift cannot establish championship benefit. Simulated 100% is finite-sample output.
