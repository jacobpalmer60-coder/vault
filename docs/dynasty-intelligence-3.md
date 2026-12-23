# Vault Dynasty Intelligence 3.0 — progress ledger

Checkpoint date: 2026-12-23 UTC. Branch `feature/dynasty-intelligence-3` from `f7f2c56b`. No merge to `main`, no deployment, no Vault Values change, no production grading-weight change and no experimental model promotion. Scheduled data updates remain untouched.

## Milestone status

| Milestone | Status | Where |
| --- | --- | --- |
| 1. Historical data and research | Complete for checked-in files; archive artifact unavailable | `scripts/dynasty-evidence-audit.js`, `data/market-history/dynasty-intelligence-audit.json` |
| 2. Historical roster reconstruction | Partial: shared engine and tested reconciliation exist; live site still uses existing loaders | `dynasty-intelligence.js` (`reconstructTimeline`, `rosterValue`) |
| 3. Long-term trade returns | Partial: side investment, chains and real-league evidence exist; visual chain timeline not added | `dynasty-intelligence.js` (`tradeInvestment`, `tradeChains`), Gold receipt |
| 4. Manager and franchise intelligence | Partial: 13-section report card in Managers; lineup, depth and schedule-luck measures require evidence the trade payload does not carry | `dynasty-intelligence.js` (`managerScorecard`, `renderScorecardHtml`), `managers.html` |
| 5. Strategy and predictive research | Complete descriptive receipt; no causal or promoted predictive model | `scripts/dynasty-strategy-research.js`, `data/market-history/dynasty-intelligence-research.json` |
| 6. Practical dynasty advisor | Unfinished | Shared engine only; Trade Calculator, Coach and Draft are not wired to new advice |
| 7. Site and engine integration | Partial: Managers report card and Trade Grades evidence tier; CI checks added; other tools unchanged | `managers.html`, `trade_grades.html`, `scripts/check-dynasty-intelligence.js`, `.github/workflows/check-site.yml` |

Commits: `ab91b865` (M1 audit), `e55af59b` (M2 shared engine), `b4cf2a9d` (M3 real-league case), `f8703a1e` (M4 Managers/Trade Grades), `98c9e581` (M5 research), `88d3776c` (M7 checks/CI), plus this ledger commit (also fixes an audit field label).

## Milestone 1 — evidence inventory

- `dynasty-evidence-audit.js` reads every checked-in public source without network calls: 35 sources validated, 1 issue: `pick-value-history.json` has 1,199 snapshots (0 duplicates, strictly ascending) with 4 missing calendar days inside the range: 2025-08-14, 2025-08-15, 2026-12-02, 2026-12-10.
- Archive lookup indexes 2024–2027: 6,154,962 source trades, 6,051,736 indexed, 103,226 omitted (1.68%). 424 pick-key occurrences, 4,763 resolved key occurrences and 4,433 unresolved player-key occurrences (counts summed across seasons); 0 malformed example rows. These are lookup examples, not full raw transactions.
- Bounded comparables 2024–2026: 36,000 rows; 30,895 mixed rows have no published future outcome; 5,105 player-only rows, 4,153 priced player-only; 3,480 observed 90-day and 2,598 observed 365-day player-only outcomes. 72,034 player-asset occurrences, 69,171 resolved to Sleeper names, 2,863 unresolved; 68,691 pick occurrences. 11 repeated package-date pairs are flagged as possible repeats, not proven duplicates because league IDs are omitted.
- Team outcomes: 511/511 rows pass validation, 12 `shape=all` rows, arithmetic consistency checked. Older `relative-timing-summary.json` remains explicitly player-only (835,831 packages, 249,692 qualified, built 2026-12-18 from `67dd74d1`); `findings.json` remains an older aggregate receipt dated 2026-11-05.
- Coverage tiers: A = dated market + roster replay + verified title result; B = dated market + roster replay; C = dated market only; D = unpriced/undated/missing identity, withheld. `rosterValue` returns `{status:'unknown',total:null}` for unknown membership and `{status:'partial',total:null}` when any price is missing; unknown is never zero.
- Raw Sleeper transactions, per-league matchups/rosters, private Vault Values databases and season gz archives are not in this workspace. Joins to weekly lineup/counterfactual wins are therefore supported only for a sourced single-league case. Full completed trade study run `51457011238` could not be inspected: GitHub API was unauthenticated rate-limited and no artifact auth was available. No claim is made about validating it.

## Milestone 2 — reconstruction engine

`reconstructTimeline({season, initialRosters, transactions, rosterSnapshots, weeks, draftResults})` performs event-sourced weekly membership from complete transactions, optional weekly snapshots and a pick-custody ledger. It reports `weeks[].rosters:null` plus `unknownWeeks` when membership is unknown; flags snapshot conflicts (`transaction-add-missing-from-snapshot`, `player-on-two-rosters`, `pick-custody-contradiction`); ignores pending/failed transactions with reasons; and attaches draft conversion where a recorded draft result matches season/round/original roster. Tests cover known vs unknown starts, pick custody surviving unknown rosters, conflicts, draft conversion and strict roster valuation.

## Milestone 3 — trade investment and real cases

`tradeInvestment(g, side)` keeps market marks, timing, outgoing packages, observed production, competition, picks and legacy roots in separate fields so direct reversal and allocated share are never summed. It consumes the existing `trade-outcomes.js` engine. `tradeChains(grades, rosterId)` links a held asset to its next exchange without double counting. Tests use hand-checked synthetic arithmetic for edge, gaps, momentum, swing, outgoing avoided/missed/net, allocated wins and pick direction.

Real-league receipt `data/market-history/dynasty-intelligence-gold.json` (bounded read: 189 public Sleeper requests, 5 league-seasons, no failures, 0 missing transaction weeks, 0 duplicate transaction IDs, 0 record mismatches, 0 point-sum mismatches):

- League of Gold 2026 (`1313454100225990656`): 10 teams, superflex, 11 starters, PPR with 0.5 TE premium, median games, 32 completed trades (14 mixed), 14 completed regular weeks. Skat Pack (roster 1): 23 trades (9 mixed), 10–4 head-to-head + 11–3 median = 21–7, 2,408.00 points, second in regular standings. Roster setting checks reproduce 21–7 independently. Two rosters have no primary owner (vacancies). Winners bracket has no completed placement result, so championship is unresolved.
- Benchmark `1435045049179045888` (created 2026-12-05 20:51 UTC, week 13): Skat Pack received Zach Charbonnet, Salt Factory's 2027 third and 2028 second; Salt Factory received Kenny Gainwell and Rashee Rice. Week 13 mixed-week Charbonnet start scored 26.50 (excluded from clean post-trade impact). Week 14: Skat Pack 181.86 vs 189.14, Charbonnet started for 16.90; Salt Factory's Rice started for 5.50, Gainwell benched. League median 158.64. Both picks remain listed under Skat Pack's current traded-pick rights (2027 R3 and 2028 R2 originally Salt Factory) and are treated as unresolved rights with zero realized production.
- Existing independent benchmark check still passes: base 9210 vs 6582; prior 30-day returns +3.2743% vs −3.6593%; initial gap 33.2827 pp; 2026-12-12 7-day packages 9748 vs 6462, gap 40.5429 pp, swing +7.2602 pp; outgoing A avoided 120/net −120; outgoing B avoided 13/missed 551/net +538; 30/90/365/730 pending.
- Eight-team superflex chain (`1181006214422151168` 2025, `1094711595344695296` 2024): 9 starters, PPR, median games, completed seasons. 2025: 18 trades (14 mixed), champion roster labeled “Vacant roster 4” (manager departed after 2024); 2024: 5 trades (2 mixed), champion “Two Girls One Corndawg”. Turnover: 7 of 8 managers retained, 1 departed, roster 4 vacant in 2025.
- Ten-team one-QB chain (`1214088500836564993` 2025, `1048334879261343744` 2024): half-PPR, no TE premium, no median games, K/DEF slots, 10 starters, completed seasons. 2025: 9 trades (all mixed), champion “Mean Machine”; 2024: 6 trades (4 mixed), champion “Big Nix Energy”. Turnover: 9 retained, 1 new, 1 departed; roster 5 changed manager.
- Selected cases cover league sizes 8 and 10, one-QB and superflex, TE premium 0 and 0.5, median and non-median, custom rosters, completed seasons and turnover. They are case studies, not a representative sample.

## Milestone 4 — report cards

Managers now renders `DynastyIntelligence.renderScorecardHtml(DynastyIntelligence.managerScorecard(state, rosterId))`. The card has separate sections: trading, timing, asset preservation, production, draft, roster construction, starting-lineup decisions, bench/depth, competitive improvement, playoffs, championship, schedule luck and evidence coverage. No composite score is produced. Direct reversal, allocated share and counterfactual portfolio are labeled as separate measures. Lineup efficiency, bench/depth and schedule luck show “—” with an explicit unavailable note unless their evidence is supplied; they are not inferred from trade outcomes. Titles are credited to the franchise only; current-owner attribution is not assumed. 155 assertions cover engine math, section values, HTML escaping and absence of `NaN`/`undefined`.

## Milestone 5 — descriptive research findings

- Team-outcome cohorts (all 511 validated; 6 formats, `shape=all`): 2-week horizon 985,378 sides, weighted ΔPPG −3.73, Δwin-rate +0.51 percentage points; 4-week horizon 416,878 sides, ΔPPG −8.62, Δwin-rate +0.38 pp. Against the no-change baseline, scoring is below baseline and win-rate change is slightly above it; cohorts share trades and are not independent.
- Player-only comparables (all 4,153 priced rows; 3,480 observed 90-day, 3,460 decisive): favorite held lead 80.29%, relative laggard improved 19.71%; initial-gap persistence baseline MAE 15.70 vs zero-gap baseline 29.83. At 365 days (2,598 observed, 2,582 decisive): favorite held 72.08%, laggard improved 27.92%; MAE 28.61 vs 38.54. These are continuation associations, not evidence that buying low causes wins.
- Older strategic-path receipt (2026-11-05, aggregate): Push now vs Stay playoff-rate difference +4 pp for Losing, +7 pp for Middle, +7 pp for Winning; title-rate differences +1, +3, +3 pp. Paid 10%+ over vs kept value: playoff rate 4.7% vs 6.4%, title 3.4% vs 5.0%, later return −14.1% vs +3.4%. Record groups can reflect roster quality and schedule; no causal claim.
- Older player-only holdout (2026-12-18): dip-win rate 34.73% at 7 days (49,759 observed), 41.25% at 30 days (47,700), 47.61% at 90 days (38,236); labeled player-only and not recomputed.
- No fitted or promoted predictive model. Mixed-package outcomes remain unpublished in the public comparables.

## Checks and failures

Local checks passed after integration: `check-core-loads.js`, `check-math.js` (Math unchanged), `check-html-scripts.js`, `check-site-assets.js`, `check-dynasty-intelligence.js` (155 assertions), `check-trade-outcomes.js`, `check-mixed-package-timing.js`, `check-gold-benchmark-timing.js`, `check-manager-record-parity.js`, `check-franchise-identity.cjs`. `check-dynasty-intelligence.js` was wired into `.github/workflows/check-site.yml`, and `dynasty-intelligence.js` was added to the workflow path filters and syntax-check loop.

Browser viewport verification was not run: the preview browser tool was unavailable in this session, and this VM has no local Playwright/Puppeteer or Chromium binary. Managers and Trade Grades were syntax-checked, asset-stamped and verified by static/parity tests, but their actual rendering at 320/390/768/1280 px and DOM behavior are unverified. Do not treat the UI as browser-tested.

## Remaining gaps and next steps

1. Review the full completed trade study artifact (run `51457011238`) in an authenticated or local environment; reconcile its methodology and coverage before publishing mixed-package numbers.
2. Wire `reconstructTimeline` into a reusable league snapshot cache and pass verified weekly rosters into Managers/Trade Grades; feed lineup, depth and schedule-luck evidence into report cards where available.
3. Add a visual trade-chain timeline using the existing design language; test it with real multi-trade chains.
4. Integrate validated advisor explanations into Trade Calculator, Coach and Draft without a new page or a single hidden grade; require prospective validation against baseline recommendations before promoting predictive advice.
5. Run browser checks at mobile, tablet and desktop widths with populated and missing evidence once the browser tool is available.
6. Independent review and release gates are still required. Do not merge or deploy automatically. No next-step work is started by this checkpoint.
