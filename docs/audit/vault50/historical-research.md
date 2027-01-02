# Vault 5.0 historical research — Stage 6C

Generated: 2027-01-02T04:44:36.063Z

All numbers below were recomputed from checked-in public artifacts by `scripts/research-vault50-historical.cjs`. No network calls, raw trade archive, sealed archive or private database were used. Descriptive and retrospective findings are separated from counterfactual/predictive claims; **no causal or predictive claim is made**.

## 1. Evidence status by requested question

| Question | Status | Basis / limitation |
|---|---|---|
| Championship roster construction | not answerable from checked-in aggregates | No historical roster/lineup snapshots for champions; only 4 verified finalist records + 46 Gold team-seasons + one focus team case. |
| Playoff participation and roster composition | not answerable from checked-in aggregates | Receipt has only finalists and regular standings, not full playoff fields/rosters. |
| Successful rebuilding timelines | not answerable from checked-in aggregates | Only two 2024→2025 Gold turnover chains; no multi-season manager/roster/capital trajectories; older findings.json paths lack raw inputs. |
| Rookie draft efficiency | descriptive retrospective cohort analysis; partial rounds/format coverage | 2021–2025 cohort receipts; aggregated rows only, no position split; 2026 empty. |
| Player and positional aging curves | descriptive retrospective panel; selection caveats | 459-ranked-player history panel plus broader 2018–2025 weekly validation; no causal/predictive aging model. |
| Manager effectiveness | descriptive small-sample case study only; no causal skill estimate | 5 Gold league-seasons/46 team-seasons; 2 adjacent-season chains; older findings.json skill correlations unverifiable. |
| Trade timing and acquisition efficiency | descriptive retrospective bounded sample + aggregate receipt | Bottom-k comparables with KTC marks; full-study and team-outcome aggregates; no rejected-offer denominator/raw rows. |
| Market inefficiencies | descriptive calibration/association only | KTC prior-day gap vs later KTC gap in bounded sample; not team outcomes; selection and multiple comparisons caveats. |
| Long-term asset investment performance | retrospective accounting decomposition; verified subsets only | 3 lifecycle receipts (Gold/Gold8/Montana); approximate components excluded; lifetime incomplete; private raw/sealed archives absent. |

## 2. Sources and population context

- Checked-in sources loaded: 34 files (34 present). SHA-256 prefixes are in the JSON receipt.
- Crawl census context: 8,359,282 trades, 435,519 league-seasons, 524,630 leagues seen, 979,330 managers seen (updated 2026-12-30T23:01:15.898Z). This is a KTC-seeded discovery sample, not a census.
- Run history: 72 retained runs; documented gap 2026-12-26T12:22:40.435Z → 2026-12-30T22:48:30.921Z (106.4 h). Totals/season sums reconcile: true.
- Health summary research scope (trade-lab-current): crawled 8,256,056, priced 5,843,877; different dated scope from crawl-stats totals.

## 3. Player and positional aging curves

**Population.** `player-history.json` player-seasons from 2005–2025 for QB/RB/WR/TE, age on 1 September from `sleeper-players.json` birth date, included when games played ≥ 8. Seasons 2026+ excluded as in progress. The source contains 459 ranked-player records; eligibility leaves 361 players with usable seasons.

Counts: 1,548 skill player-season rows in 2005–2025; excluded: 0 missing birth date, 16 missing points/games, 183 with < 8 games; included 1,349 player-seasons across 361 players. Excluded 2026 in-progress rows: 433.

| Pos | Peak age | Peak mean PPR PPG | n at peak | Age 24 mean (n) | Age 27 mean (n) | Age 30 mean (n) | Age 33 mean (n) |
|---|---:|---:|---:|---|---|---|---|
| QB | 25 | 17.08 | 27 | 16.85 (31) | 16.31 (20) | — | — |
| RB | 26 | 11.96 | 33 | 9.54 (55) | 14.72 (17) | — | — |
| WR | 28 | 11.91 | 23 | 9.79 (80) | 10.40 (31) | 11.09 (10) | — |
| TE | 27 | 8.92 | 20 | 7.29 (47) | 8.92 (20) | — | — |

Peak age is the highest mean PPG among cells with at least 20 player-seasons; small-n cells (e.g. n<20) can exceed the peak estimate and are shown with their sample sizes. Detailed age cells (mean PPG, player-cluster bootstrap 95% CI, median, availability %, starter-quality % with Wilson CI) are in the JSON receipt. Example selected cells:

| Pos | Age | n | Mean PPG (95% CI) | Median | Availability % | Starter-quality % (95% CI) |
|---|---:|---:|---|---:|---:|---|
| QB | 23 | 33 | 16.76 (15.25–18.22) | 17.28 | 87.7 | 45.5% (29.8–62.0) |
| QB | 26 | 19 | 16.72 (14.08–18.93) | 16.08 | 80.1 | 36.8% (19.1–59.0) |
| QB | 29 | 10 | 18.07 (15.98–20.20) | 18.42 | 85.0 | 60.0% (31.3–83.2) |
| RB | 23 | 58 | 9.88 (8.39–11.65) | 8.50 | 86.3 | 27.6% (17.8–40.2) |
| RB | 26 | 33 | 11.96 (10.25–13.77) | 12.36 | 89.6 | 51.5% (35.2–67.5) |
| WR | 23 | 111 | 8.46 (7.52–9.59) | 8.22 | 86.2 | 35.1% (26.9–44.4) |
| WR | 26 | 44 | 9.78 (7.94–11.76) | 11.24 | 89.6 | 45.5% (31.7–59.9) |
| WR | 29 | 16 | 12.32 (8.94–14.95) | 11.74 | 85.7 | 56.3% (33.2–76.9) |
| TE | 23 | 43 | 5.91 (5.15–6.86) | 5.40 | 92.7 | 25.6% (14.9–40.2) |
| TE | 26 | 30 | 7.80 (6.27–9.57) | 7.48 | 89.3 | 36.7% (21.9–54.5) |
| TE | 29 | 13 | 9.78 (8.39–11.33) | 9.42 | 82.2 | 46.2% (23.2–70.9) |

**Paired within-player change.** Requiring the same player to have ≥ 8 games in consecutive seasons (selected survivors) and prior-season PPG ≥ 2 (to avoid exploding ratios from tiny denominators) gives these next-season PPG ratios:

| Pos | Age | Pairs | Median ratio | Mean ratio | Decline share |
|---|---:|---:|---:|---:|---:|
| QB | 24 | 22 | 0.976 | 0.982 | 59.1% |
| QB | 26 | 14 | 1.054 | 1.458 | 42.9% |
| QB | 28 | 9 | 0.973 | 1.104 | 55.6% |
| RB | 24 | 36 | 0.971 | 1.122 | 52.8% |
| RB | 26 | 17 | 0.994 | 1.005 | 52.9% |
| WR | 24 | 53 | 1.025 | 1.035 | 43.4% |
| WR | 26 | 26 | 0.979 | 1.153 | 53.8% |
| WR | 28 | 15 | 0.914 | 0.878 | 80.0% |
| TE | 24 | 32 | 1.061 | 1.086 | 40.6% |
| TE | 26 | 19 | 0.960 | 1.011 | 52.6% |
| TE | 28 | 13 | 0.866 | 0.925 | 69.2% |

**Comparison with KTC market-value age curve.** 1-year market-value retention multipliers in `age-curve.json` are a different construct (market value including future expectation) from observed production ratios. Pearson correlations across overlapping ages:

- QB: 7 overlapping age cells, r = 0.061.
- RB: 7 overlapping age cells, r = 0.876.
- WR: 9 overlapping age cells, r = 0.656.
- TE: 9 overlapping age cells, r = 0.239.

**Weekly validation panel (2018–2025).** Broader recorded-player population with a fixed core PPR formula (not site bonus scoring), ≥ 8 games:

| Season | Players in file | Included (≥8 games) | Excluded (<8 games) |
|---|---:|---:|---:|
| 2018 | 599 | 408 | 191 |
| 2019 | 595 | 411 | 184 |
| 2020 | 636 | 429 | 207 |
| 2021 | 678 | 440 | 238 |
| 2022 | 635 | 437 | 198 |
| 2023 | 619 | 435 | 184 |
| 2024 | 622 | 438 | 184 |
| 2025 | 635 | 436 | 199 |

Weekly panel: 3,434 player-seasons across 1130 players. Shape comparison with the ranked-player history panel (Pearson r of mean PPG by age): QB r=-0.07 (peak ages 25/26); RB r=0.67 (peak ages 26/27); WR r=0.39 (peak ages 28/31); TE r=0.27 (peak ages 27/28).
Matched player-seasons (1,257): core weekly PPR vs official player-history pts_ppr/GP had r=0.9993, mean difference -0.073 PPG, mean absolute difference 0.107 PPG (site bonuses included in official pts_ppr).

**Limitations.** Survivor/selection bias (459 currently ranked players in the primary panel), weekly-only players in validation, birth-date approximation, mixed eras/cohorts, paired ratios require consecutive healthy seasons, no causal aging or forecast claim.

## 4. Rookie draft efficiency (2021–2025 classes)

**Definitions.** Cohort rows = draft class × outcome season × format × size × round. Selection occurrences count picks in eligible verified-rookie drafts (repeated player appearances across leagues weighted by selection count, not unique players). `PPG` = core PPR points / player-games in weeks 1–14, weighted by selections. `Useful` = average count of weekly top-tier scoring finishes per covered selection (top size×position multiplier each week, pts>0), not a percentage. Coverage = covered selections / selections. 2026 has drafts 96,002 / eligible 89,145 but no outcome rows; 2024–2025 classes have shorter outcome windows.

**Year-1 (rookie season) by round, pooled 2021–2025 classes:**

| Round | Cohort rows | Selections | Covered | Coverage % | Weighted PPG | Weighted useful weeks | PPG range across cohorts | Useful range |
|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | 2152 | 2,240,181 | 2,189,199 | 97.7% | 11.65 | 4.61 | 3.38–1365.13 | 0.33–7.73 |
| 2 | 2148 | 2,246,937 | 2,191,421 | 97.5% | 6.82 | 2.02 | 2.44–2274.03 | 0.11–5.43 |
| 3 | 2139 | 2,051,303 | 1,954,914 | 95.3% | 4.95 | 1.28 | 0.85–2292.06 | 0.00–4.00 |
| 4 | 1924 | 1,345,789 | 1,220,778 | 90.7% | 4.49 | 1.21 | 0.24–715.23 | 0.00–4.00 |

**Year-1 by draft class (round 1 vs round 4):**

| Draft class | Eligible drafts | Selections (yr1) | Covered (yr1) | Coverage | R1 weighted PPG | R1 useful | R4 weighted PPG | R4 useful |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2021 | 8525 | 312,801 | 283,102 | 90.5% | 12.17 | 5.06 | 3.45 | 0.94 |
| 2022 | 16538 | 643,671 | 574,280 | 89.2% | 9.71 | 3.44 | 3.62 | 0.99 |
| 2023 | 28624 | 831,910 | 808,158 | 97.1% | 11.33 | 4.61 | 3.86 | 0.87 |
| 2024 | 63412 | 2,577,058 | 2,489,134 | 96.6% | 12.90 | 5.01 | 4.27 | 1.11 |
| 2025 | 88898 | 3,518,770 | 3,401,638 | 96.7% | 11.19 | 4.51 | 4.93 | 1.38 |

**Outcome-season trajectory (pooled across draft classes with available outcome seasons; weighted by covered selections):**

| Year offset | Round | Draft classes represented | Selections | Covered | Coverage | Weighted PPG | Weighted useful weeks |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1 | 2021, 2022, 2023, 2024, 2025 | 2,240,181 | 2,189,199 | 97.7% | 11.65 | 4.61 |
| 1 | 2 | 2021, 2022, 2023, 2024, 2025 | 2,246,937 | 2,191,421 | 97.5% | 6.82 | 2.02 |
| 1 | 3 | 2021, 2022, 2023, 2024, 2025 | 2,051,303 | 1,954,914 | 95.3% | 4.95 | 1.28 |
| 1 | 4 | 2021, 2022, 2023, 2024, 2025 | 1,345,789 | 1,220,778 | 90.7% | 4.49 | 1.21 |
| 2 | 1 | 2021, 2022, 2023, 2024 | 1,323,229 | 1,275,160 | 96.4% | 12.86 | 4.95 |
| 2 | 2 | 2021, 2022, 2023, 2024 | 1,256,904 | 1,147,498 | 91.3% | 8.26 | 2.61 |
| 2 | 3 | 2021, 2022, 2023, 2024 | 1,091,990 | 878,987 | 80.5% | 6.48 | 2.03 |
| 2 | 4 | 2021, 2022, 2023, 2024 | 693,317 | 539,962 | 77.9% | 5.33 | 1.61 |
| 3 | 1 | 2021, 2022, 2023 | 606,488 | 587,202 | 96.8% | 13.33 | 5.21 |
| 3 | 2 | 2021, 2022, 2023 | 549,828 | 504,125 | 91.7% | 8.34 | 2.49 |
| 3 | 3 | 2021, 2022, 2023 | 404,341 | 352,344 | 87.1% | 6.64 | 1.70 |
| 3 | 4 | 2021, 2022, 2023 | 227,725 | 180,621 | 79.3% | 6.11 | 1.58 |

**Interpretation.** Within this selected cohort receipt, earlier rookie rounds show higher selection-weighted PPG and more useful weeks than later rounds in every represented draft class, and round-1 outcomes rise from year 1 to later years. This is a descriptive outcome pattern for selected eligible league drafts, not a draft-strategy recommendation or player-level predictive model. **Limitations:** aggregated cohort rows only (no player-level variance, position breakdown or Wilson intervals); selection occurrences overweight players drafted in many leagues; coverage is 90–97% of eligible selection occurrences in year 1; 2026 has no outcomes; 2024–2025 have shorter windows; useful-week definition depends on league size and positional cutoff; core PPR excludes site bonuses and weeks 15–18 by builder definition.

## 5. Trade timing, acquisition efficiency and market calibration

**Comparables population.** Deterministic bottom-k sample (max 12 pieces per side, max 2,000 per format per season) of completed Sleeper trades; player-only rows only have published later KTC marks. Initial gap = 200×(A−B)/(A+B) prior-day additive KTC price gap in percentage points; decisive = |initial| > 5 bp (0.05 pp); held/reversed/closed-to-near-even (|future| ≤ 0.05 pp) categories sum to decisive. Mixed player+pick rows have outcomes=null.

| Year | Rows | Player-only | Mixed (no outcomes) | Priced player-only | Observed 90d | Observed 365d |
|---|---:|---:|---:|---:|---:|---:|
| 2024 | 12,000 | 1,723 | 10,277 | 1,263 | 1263 | 1263 |
| 2025 | 12,000 | 1,631 | 10,369 | 1,378 | 1378 | 1361 |
| 2026 | 12,000 | 1,766 | 10,234 | 1,533 | 948 | 0 |
| 2027 | 39 | 2 | 37 | 2 | 0 | 0 |

**Price-gap persistence by season and horizon (Wilson 95% CI on decisive rows):**

| Year | Horizon | Observed | Initial near-even | Decisive | Held % (95% CI) | Reversed % (95% CI) | Closed to near-even % |
|---|---:|---:|---:|---:|---|---|---|
| 2024 | 90d | 1263 | 7 | 1256 | 77.6% [75.2–79.8] | 22.2% [20.0–24.6] | 0.2% |
| 2024 | 365d | 1263 | 7 | 1256 | 71.2% [68.6–73.6] | 28.6% [26.1–31.1] | 0.2% |
| 2025 | 90d | 1378 | 6 | 1372 | 82.0% [79.9–83.9] | 17.9% [16.0–20.1] | 0.1% |
| 2025 | 365d | 1361 | 6 | 1355 | 73.2% [70.8–75.5] | 26.8% [24.5–29.2] | 0.0% |
| 2026 | 90d | 948 | 3 | 945 | 81.4% [78.8–83.7] | 18.4% [16.1–21.0] | 0.2% |
| 2026 | 365d | 0 | 0 | 0 | — | — | — |
| 2027 | 90d | 0 | 0 | 0 | — | — | — |
| 2027 | 365d | 0 | 0 | 0 | — | — | — |

**Reversal / persistence by initial price-gap band (2024–2026 player-only priced rows):**

| Initial gap band | Horizon | Observed | Held % | Reversed % (95% CI) | Closed % |
|---|---|---:|---:|---|---:|---:|
| 0.05–10 pp | 90d | 1099 | 61.9% | 38.0% [35.2–40.9] | 0.1% |
| 0.05–10 pp | 365d | 766 | 55.2% | 44.5% [41.0–48.1] | 0.3% |
| 10–25 pp | 90d | 977 | 78.1% | 21.5% [19.0–24.2] | 0.4% |
| 10–25 pp | 365d | 720 | 68.8% | 31.1% [27.8–34.6] | 0.1% |
| 25–50 pp | 90d | 1007 | 94.0% | 6.0% [4.7–7.6] | 0.0% |
| 25–50 pp | 365d | 751 | 82.8% | 17.2% [14.7–20.0] | 0.0% |
| 50–100 pp | 90d | 441 | 97.7% | 2.3% [1.2–4.1] | 0.0% |
| 50–100 pp | 365d | 337 | 92.3% | 7.7% [5.3–11.1] | 0.0% |
| 100+ pp | 90d | 49 | 98.0% | 2.0% [0.4–10.7] | 0.0% |
| 100+ pp | 365d | 37 | 94.6% | 5.4% [1.5–17.7] | 0.0% |

By format (pooled 2024–2026), highest observed 365-day reversal rate: oneQB_tep 28.8% (389), sf_tep 28.6% (426), oneQB 28.4% (454). Full format/month breakdowns are in JSON; month/format/gap-band comparisons are exploratory and unadjusted.

**Full completed-trade study aggregates (2024–2026 archive scan, not a sample; raw rows absent):**

- Census sums: entries 6,205,551, valid 6,079,976 (98.00%), invalid 125,575; priced 2,365,814 (38.90% of valid); missing price 3,714,162 (61.10%); player-only 859,815; contains picks 5,220,161 (85.90% of valid).
- Relative-timing funnel: packages 6,079,976 = missing base 3,725,447 + missing prior 173,117 + weak signal 1,564,760 + qualified 616,652 (10.14%; entry-level Wilson 10.12–10.17). Player-only qualified 29.63% vs mixed 6.93% (22.70 pp gap); clustering makes these intervals optimistic.

**League-holdout relative-laggard timing rates (descriptive, ties kept in dipWinPct):**

| Year | Horizon | Mature | Observed | Maturity % | Wins | Losses | Ties | Dip win % (95% CI) | Decisive win % |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 2024 | 7d | 24,049 | 24,049 | 100.0% | 9,945 | 13,956 | 148 | 41.35% [40.73–41.98] | 41.60% |
| 2024 | 30d | 24,049 | 24,049 | 100.0% | 11,326 | 12,620 | 103 | 47.10% [46.47–47.73] | 47.30% |
| 2024 | 90d | 24,049 | 24,049 | 100.0% | 12,020 | 11,982 | 47 | 49.98% [49.35–50.61] | 50.10% |
| 2025 | 7d | 50,512 | 50,412 | 99.8% | 15,920 | 34,004 | 488 | 31.58% [31.18–31.99] | 31.90% |
| 2025 | 30d | 50,512 | 50,480 | 99.9% | 19,329 | 30,960 | 191 | 38.29% [37.87–38.72] | 38.40% |
| 2025 | 90d | 50,512 | 50,384 | 99.7% | 23,789 | 26,464 | 131 | 47.22% [46.78–47.65] | 47.30% |
| 2026 | 7d | 48,142 | 47,535 | 98.7% | 14,383 | 32,734 | 418 | 30.26% [29.85–30.67] | 30.50% |
| 2026 | 30d | 42,839 | 41,650 | 97.2% | 15,784 | 25,712 | 154 | 37.90% [37.43–38.36] | 38.00% |
| 2026 | 90d | 8,766 | 8,333 | 95.1% | 3,106 | 5,197 | 30 | 37.27% [36.24–38.32] | 37.40% |

Asset-split holdout summary (weighted across reported years, league-holdout): 7d/30d/90d dip win % for sf playerOnly 7d 37.0% (16,251), 30d 43.1% (15,868), 90d 49.2% (12,707); sf mixed 7d 34.1% (38,599), 30d 41.0% (37,249), 90d 48.7% (27,328). Pooled sf/oneQB player-only and mixed rates are below 50% at 7 and 30 days in every reported year; 2026 90-day coverage is partly immature.

**Team outcome cohorts (aggregate only):**

| Horizon | Cohort rows | Sides | Leagues | Before PPG | After PPG | Δ PPG | Δ win rate (pp) | PPG improved % | Win-rate improved % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2w | 6 | 985,378 | 99,839 | 151.11 | 147.38 | -3.73 | 0.51 | 44.1% | 29.9% |
| 4w | 6 | 416,878 | 72,528 | 149.28 | 140.66 | -8.62 | 0.38 | 34.6% | 35.9% |

Coverage funnel (routed trades 2,197,132 → contexts 1,355,770 → insufficient roster corroboration 749,800 → eligible 2-week 492,689 / 4-week 208,439); 273 suppressed cohorts; only season 2026 (built 2026-12-09). **These are observed before/after changes around trades, not causal effects; cohorts overlap and no valid uncertainty interval can be computed from the aggregate receipt.**

**Limitations.** Bottom-k non-random sample; KTC marks not realized returns; mixed rows lack outcomes; 2026/2027 immature; no rejection/offer denominator; multiple exploratory slices; team-outcome rows overlap and lack raw trade/league identifiers; no causal claim.

## 6. Competitive construction, management and rebuilding (Gold sample)

**Population.** 46 team-seasons across 5 selected Gold/Montana league-seasons (Gold 2026, Gold8 2025/2024, Montana 2025/2024). Verified title seasons: 4. Not a representative sample.

**Verified champions and runners-up:**

| Season | Role | Team | Teams | Regular points rank | Regular points | Combined record |
|---|---|---|---:|---:|---:|---|
| gold8_2025 | champion | Vacant roster 4 | 8 | 2 | 2053.40 | 20-8 |
| gold8_2025 | runnerUp | Geezer (first loser) | 8 | 4 | 1781.02 | 14-14 |
| gold8_2024 | champion | Two Girls One Corndawg | 8 | 3 | 1967.58 | 18-10 |
| gold8_2024 | runnerUp | Salt Factory | 8 | 5 | 2028.34 | 17-11 |
| montana2025 | champion | Mean Machine | 10 | 1 | 1916.72 | 11-3 |
| montana2025 | runnerUp | RumblnBumblnStumbln | 10 | 3 | 1826.82 | 8-6 |
| montana2024 | champion | Big Nix Energy | 10 | 2 | 1756.80 | 9-5 |
| montana2024 | runnerUp | Mean Machine | 10 | 1 | 1763.64 | 9-5 |

Champions were top-2 in regular-season points in 3/4 completed seasons and top-3 in 4/4. n=4: descriptive only.

**Gold 2026 trade activity vs standings (10 teams, 32 reconstructed trades):**

| Points rank | Team | Regular points | Combined wins | Trades |
|---:|---|---:|---:|---:|
| 1 | Allen’s Creamy Surprise | 2411.16 | 25 | 3 |
| 2 | Skat Pack | 2408.00 | 21 | 23 |
| 3 | The Gambler | 2387.20 | 21 | 7 |
| 4 | Vacant roster 7 | 2284.10 | 19 | 5 |
| 5 | Vacant roster 3 | 2435.44 | 18 | 2 |
| 6 | Salt Factory | 2174.80 | 16 | 9 |
| 7 | Scrooge McDucks | 1812.30 | 8 | 2 |
| 8 | Super bo or bust | 1881.26 | 5 | 1 |
| 9 | TURBONUTZ | 1624.14 | 4 | 2 |
| 10 | Bye Week | 1650.34 | 3 | 10 |

Spearman trade count vs regular points: ρ=0.141 (approximate two-sided permutation p=0.707, n=10); vs combined wins ρ=0.271. One league-season only; trade count is not quality and confounding is unadjusted.

**Lifecycle franchise aggregates vs regular points (Gold 2026; join handle→rosterId verified for focus team):**

| Points rank | Team | Regular points | Trades | Acquisition value | Current holdings value | Preservation % | Draft selections | Starter starts |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 2 | Skat Pack | 2408.00 | 23 | 278,861 | 149,069 | 2.22 | 39 | 158 |
| 8 | Super bo or bust | 1881.26 | 1 | 111,382 | 135,597 | -9.54 | 34 | 165 |
| 5 | Vacant roster 3 | 2435.44 | 2 | 145,716 | 146,599 | 5.13 | 34 | 165 |
| 1 | Allen’s Creamy Surprise | 2411.16 | 3 | 138,710 | 153,983 | 4.59 | 35 | 165 |
| 3 | The Gambler | 2387.20 | 7 | 188,355 | 152,572 | -2.45 | 34 | 162 |
| 7 | Scrooge McDucks | 1812.30 | 2 | 136,553 | 150,102 | -3.18 | 32 | 163 |
| 4 | Vacant roster 7 | 2284.10 | 5 | 141,062 | 132,672 | -0.32 | 32 | 157 |
| 6 | Salt Factory | 2174.80 | 9 | 141,371 | 128,309 | -4.97 | 32 | 164 |
| 10 | Bye Week | 1650.34 | 10 | 177,022 | 144,831 | -1.81 | 34 | 164 |
| 9 | TURBONUTZ | 1624.14 | 2 | 122,795 | 130,429 | -6.79 | 34 | 162 |

Spearman correlations with regular points (n=10, exploratory): currentHoldingsValue ρ=0.50 (p≈0.131); acquisitionValue ρ=0.45 (p≈0.180); preservationPct ρ=0.78 (p≈0.011); trades ρ=0.14 (p≈0.696); draftSelections ρ=0.40 (p≈0.259); starterStarts ρ=0.19 (p≈0.615).

**Manager/team persistence across the two adjacent-season chains:**

| Chain | Matched teams by name | Points rank ρ | Rank ρ | Note |
|---|---:|---:|---:|---|
| Gold 8-team chain (gold8_2024→gold8_2025) | 3/8→8 | 1.000 | -0.500 | Tiny sample; team names may persist across manager changes/vacancies. |
| Montana chain (montana2024→montana2025) | 7/10→10 | 0.643 | 0.750 | Tiny sample; team names may persist across manager changes/vacancies. |

Turnover chains: 2024→2025: retained 7, new 0, departed 1; 2024→2025: retained 9, new 1, departed 1.
Win-rank vs points-rank gap across 46 team-seasons: mean 0.00, median 0.00, SD 5.38, range -9 to 9. Largest gaps: gold2026 Allen’s Creamy Surprise (points rank 1 vs win rank 10); gold2026 Bye Week (points rank 10 vs win rank 1); montana2024 I lost custody (points rank 10 vs win rank 1); montana2025 Mean Machine (points rank 1 vs win rank 9.5); montana2025 Purdy in motion (points rank 10 vs win rank 1.5); montana2024 Mean Machine (points rank 1 vs win rank 9).

**Explicitly not answerable from checked-in data:** championship roster composition (no historical roster/lineup snapshots beyond one focus-team lifecycle case), full playoff participation/roster composition (only finalists/standings), and successful rebuilding timelines (only two adjacent-season turnover chains; older aggregate path rows lack raw inputs). Do not infer causal manager skill from this small sample.

## 7. Long-term asset investment performance

**Population.** Lifecycle accounting ledgers in `asset-lifecycle-gold.json`: Gold 2026 (one 10-team league), Gold 8-team chain 2024–2025, Montana chain 2023–2025. Verified components only; approximate components (missing dated marks/provenance) excluded from verified totals; lifetime returns are incomplete where opening evidence is missing. Values are dated KTC-based additive marks, not realized profits.

| Ledger | Components | Verified | Approx | Verified complete-lifetime / observed-only | Capital introduced | Holding change | Execution | Draft conversion | Release write-offs | Current descendants | Conservation residual | Observed-period return (verified) | Lifetime status |
|---|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| Gold 2026 (The League of Gold) | 529 | 491 | 38 | 351 / 140 | 1,555,893 | -24,118 | 396 | -8,741 | -116,385 | 1,407,045 | 0 | -148848 (-9.57%) | incomplete: do not quote as complete lifetime return |
| The League of Gold 2025-2024 chain | 538 | 331 | 207 | 239 / 92 | 980,013 | -22,815 | 12,088 | 0 | -163,613 | 805,673 | 0 | -174340 (-17.79%) | incomplete: do not quote as complete lifetime return |
| Montana Dynasty 2025-2023 chain | 902 | 456 | 446 | 339 / 117 | 1,424,782 | -3,242 | 4,467 | 0 | -530,669 | 895,338 | 0 | -529444 (-37.16%) | incomplete: do not quote as complete lifetime return |

Gold component distribution (verified 491; approx 38 excluded): observed-period component return % median 0.00 (n=491; positive 142, zero 104, negative 245; IQR -25.43 to 3.71). Complete-lifetime verified components: n=351, median -9.13%, positive 129.

Gold franchise market preservation % across 10 franchises: median -2.13%, range -9.54% to 5.13%, positive 3/10; priced spells 526, unpriced spells 185 (market change is priced-spell only, not complete roster return).

Accounting identity verified for all three ledgers: original + additional + holding + execution + draft conversion + releases = current descendant value (residual 0 within rounding). Observed-period returns: Gold -9.57%, Gold8 -17.79%, Montana -37.16%. Lifetime returns are **withheld/flagged incomplete** in all three receipt totals (reported lifetime subset values exist only for complete components and must not be quoted as complete portfolio returns).

**Receipt provenance:** asset-lifecycle-research.json hash manifest matches 55/55 current inventory files (0 mismatches, 0 missing). Its dated summary is not re-promoted as new evidence; approximate components (38 Gold; gold8_2025_2024 207/538, montana_2025_2023 446/902) remain excluded from verified totals without private dated evidence.

**Limitations.** Mark-to-market accounting is not realized profit; acquisition/disposition dates differ; private sealed archives/raw transaction and lineup records/Vault Values are unavailable; custody/issue counts indicate approximate chains; three selected chains are not representative; no causal or forecast claim.

## 8. Dated published aggregates, receipt drift and data-quality observations

- `findings.json` (updated 2026-11-05) is an older aggregate receipt without raw inputs or producer script in the checked-in data (overpay cohorts, skill correlations across 155,062 owners, strategic path rates, slot-level rookie PPG, timing, longView, predictive accuracy). It is retained as dated published background only and was not independently reproduced or promoted.
- Strategy research receipt built 2026-12-25T02:15:52.947Z: comparable digests match current files = false; rows 2024–2026 receipt 36000 vs current 36000; mixed rows 30897 vs 30880; player-only rows 5103 vs 5120; 90d observed 3531 vs 3589. Digest-gated consumers must not mix the dated receipt with newer rows.
- `relative-timing-summary.json` is an older player-only receipt with a different scope (6052030 archive entries); it is not interchangeable with the full mixed-package study.
- Crawl stats: 8,359,282 trades across 435,519 league-seasons; retained runs 72; gap 106.4 h; discovery sample from KTC-linked seeds/managers. Raw archive is outside Git.
- Health summary research fields (8256056 crawled / 5843877 priced) are a different dated scope from crawl-stats totals; do not combine them into one coverage rate.
- DR-01 (medium): Strategy research receipt comparable digests do not match current scheduled comparables; row/outcome counts drifted (see datedPublishedAggregates.strategyResearchReceipt.drift). Receipts are dated and must stay separate from current rows.
- DR-02 (low): asset-lifecycle-research.json hash manifest has 0/55 mismatched file hashes against current data (0 missing); hashes match at this run, but the receipt remains a dated summary whose private raw inputs are unavailable.
- DR-03 (medium): Crawl run history has a 106.4-hour gap and retains only 72 runs; totals and season sums still reconcile, but short-term run history is not complete.
- DR-04 (low): Comparables 2026 have zero 365-day outcomes and partial 90-day outcomes; 2027 file has 39 rows and no outcomes; mixed player-pick rows have no published outcomes (by design).
- DR-05 (low): findings.json contains older aggregate claims (overpay cohorts, skill correlations, strategic paths, rookie slot PPG) without raw inputs or producer script in checked-in data; these cannot be independently reproduced here.
- DR-06 (low): Player-history aging panel covers 459 currently ranked skill players (survivor-selected); weekly validation covers 2018–2026 recorded players and uses core PPR rather than site bonus scoring.
- DR-07 (low): Team-outcomes receipt was built 2026-12-09 for season 2026 only and contains overlapping aggregate cohorts without raw trade rows; no valid sampling interval can be computed.

## 9. Validation and limitations

Internal validation checks: 9/9 passed.
- PASS — source files exist and parse
- PASS — aging panel counts reconcile
- PASS — rookie cohort denominators valid
- PASS — comparables summaries reconcile
- PASS — team outcomes weighted arithmetic matches stored row deltas
- PASS — full-study census and funnel arithmetic holds
- PASS — gold standings, trade counts and persistence scan
- PASS — lifecycle ledgers conserve value and flag lifetime completeness
- PASS — crawl totals match season sums and run history has documented gap

**Blocked evidence (not available in this environment):** raw 8.36M-trade archive and release assets, raw comparable source archive, sealed league-pull shards/private keys, Cloudflare/D1 logs, Vault Values repository. Questions requiring those inputs remain explicit gaps rather than fabricated findings.

**Epistemic classification.** All computed results in this report are descriptive or retrospective observations from selected/checked-in artifacts. No counterfactual causal effect and no validated predictive model is claimed. Where the report mentions older published claims, they are dated aggregates without raw inputs and are not treated as validated evidence.
