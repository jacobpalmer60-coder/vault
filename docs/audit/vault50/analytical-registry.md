# Vault 5.0 analytical registry

Generated: 2026-12-31T20:00:46.609Z · status: **pass**

Entries: 93 · existing: 93 · missing: 0 · live reference checks: 15/15 passed

## Entries

| ID | File:line | Type | Category | Status |
| --- | --- | --- | --- | --- |
| `vault.fairnessBucket` | `vault-core.js:3698` | descriptive | formula | active |
| `vault.gradeMarketPct` | `vault-core.js:1692` | descriptive | formula | active |
| `vault.gradeValue` | `vault-core.js:1693` | descriptive | formula | active |
| `vault.priceWord` | `vault-core.js:1684` | descriptive | formula | active |
| `vault.tradeImprovement` | `vault-core.js:3900` | descriptive | model | active |
| `vault.verdictPieceValue` | `vault-core.js:3927` | descriptive | formula | active |
| `vault.contentionWindow` | `vault-core.js:2945` | predictive | model | active |
| `vault.simulateSeason` | `vault-core.js:8564` | predictive | model | active |
| `strategy.normalizeTeam` | `strategy-core.js:270` | descriptive | aggregate | active |
| `strategy.computeTeamMetrics` | `strategy-core.js:397` | descriptive | aggregate | active |
| `strategy.assessTeam` | `strategy-core.js:602` | descriptive | model | active |
| `strategy.validateTrade` | `strategy-core.js:679` | descriptive | validation | active |
| `strategy.signedSaturate` | `strategy-optimizer.js:35` | descriptive | formula | active (provisional strategy policy) |
| `strategy.optimizeTrades` | `strategy-optimizer.js:1549` | descriptive | model | active |
| `strategy.partnerIntelligence` | `strategy-optimizer.js:1558` | descriptive | model | active |
| `strategy.evaluateScenario` | `strategy-optimizer.js:2002` | descriptive | descriptive | active |
| `strategy.transitionPlan` | `strategy-optimizer.js:2100` | descriptive | validation | active |
| `lifecycle.buildLifecycle` | `asset-lifecycle.js:217` | retrospective | ledger | active |
| `lifecycle.tradeTimingReport` | `asset-lifecycle.js:2432` | retrospective | ledger | active |
| `lifecycle.investmentLedgerFor` | `asset-lifecycle.js:2800` | retrospective | ledger | active |
| `lifecycle.buildBranchGraph` | `asset-lifecycle.js:3244` | retrospective | ledger | active |
| `dynasty.rosterValue` | `dynasty-intelligence.js:539` | retrospective | aggregate | active |
| `dynasty.managerScorecard` | `dynasty-intelligence.js:1363` | retrospective | aggregate | active |
| `dynasty.tradeInvestment` | `dynasty-intelligence.js:695` | retrospective | ledger | active |
| `teamimpact.assessment` | `team-impact.js:153` | descriptive | model | active |
| `teamimpact.priceNeedDuration` | `team-impact.js:91` | descriptive | model | active |
| `league.profileLeague` | `league-intelligence.js:19` | descriptive | aggregate | active |
| `league.managerEvidence` | `league-intelligence.js:86` | retrospective | aggregate | active |
| `outcomes.careerReports` | `trade-outcomes.js:912` | retrospective | aggregate | active |
| `outcomes.managerHistory` | `trade-outcomes.js:556` | retrospective | aggregate | active |
| `audit.managerAudit` | `manager-audit.js:80` | retrospective | aggregate | active |
| `pricing.packageCompare` | `package-pricing.js:29` | descriptive | model | research-only |
| `player.weeklyMedian` | `strategy-core.js:790` | descriptive | formula | active |
| `player.quantileSorted` | `strategy-core.js:796` | descriptive | formula | active |
| `player.sampleSd` | `strategy-core.js:802` | descriptive | formula | active |
| `player.weeklyDistribution` | `strategy-core.js:951` | descriptive | distribution | active |
| `player.starterQuality` | `strategy-core.js:955` | descriptive | distribution | active |
| `player.observedAvailability` | `strategy-core.js:957` | descriptive | formula | active |
| `player.replacementAdjusted` | `strategy-core.js:1101` | descriptive | formula | active |
| `player.priceRelativeProduction` | `strategy-core.js:990` | descriptive | rate | active |
| `player.positionalScarcity` | `strategy-core.js:1008` | descriptive | formula | active |
| `player.trajectory` | `strategy-core.js:1025` | descriptive | model | active |
| `player.marketWindows` | `strategy-core.js:820` | retrospective | formula | active |
| `player.observedVolatility` | `strategy-core.js:846` | retrospective | distribution | active |
| `player.rosterMarginal` | `strategy-core.js:862` | descriptive | formula | active |
| `player.qualityVsUsefulness` | `strategy-core.js:1032` | descriptive | formula | active |
| `player.statCatalogConsistency` | `stat-catalog.js:84` | descriptive | distribution | active |
| `roster.analyze` | `roster-plan.js:364` | descriptive | aggregate | active |
| `roster.lineupDistribution` | `roster-plan.js:268` | descriptive | distribution | active |
| `roster.valueAccounting` | `roster-plan.js:209` | descriptive | formula | active |
| `roster.marginalStarter` | `roster-plan.js:188` | descriptive | formula | active |
| `roster.replacementDepth` | `roster-plan.js:279` | descriptive | formula | active |
| `roster.flexOpportunity` | `roster-plan.js:237` | descriptive | formula | active |
| `roster.availabilityResilience` | `roster-plan.js:256` | descriptive | aggregate | active |
| `roster.concentration` | `roster-plan.js:290` | descriptive | aggregate | active |
| `roster.ageExposure` | `roster-plan.js:307` | descriptive | aggregate | active |
| `roster.capital` | `roster-plan.js:331` | descriptive | aggregate | active |
| `roster.flexibility` | `roster-plan.js:337` | descriptive | aggregate | active |
| `teamimpact.jointMarginalNeed` | `team-impact.js:144` | descriptive | formula | active |
| `pricing.packageMix` | `package-pricing.js:16` | descriptive | distribution | active |
| `pricing.signedGap` | `package-pricing.js:9` | descriptive | formula | active |
| `outcomes.packageMix` | `trade-outcomes.js:27` | descriptive | distribution | active |
| `outcomes.priceHorizons` | `trade-outcomes.js:63` | retrospective | formula | active |
| `outcomes.todayPackage` | `trade-outcomes.js:43` | descriptive | formula | active |
| `outcomes.riskHorizon` | `trade-outcomes.js:84` | descriptive | aggregate | active |
| `outcomes.tradeAudit` | `trade-outcomes.js:104` | retrospective | aggregate | active |
| `outcomes.overlapInteraction` | `trade-outcomes.js:496` | retrospective | aggregate | active |
| `outcomes.sideResult` | `trade-outcomes.js:422` | retrospective | aggregate | active |
| `policy.priceAudit` | `trade-policy.js:157` | descriptive | aggregate | active |
| `competitive.allocateTradeMarginals` | `vault-core.js:6646` | model | model | active |
| `competitive.managerTradePortfolio` | `vault-core.js:6772` | retrospective | aggregate | active |
| `lifecycle.modelPackageLinks` | `asset-lifecycle.js:3087` | retrospective | ledger | active |
| `lifecycle.modelBranchGraph` | `asset-lifecycle.js:3102` | retrospective | ledger | active |
| `lifecycle.catalog` | `asset-lifecycle.js:3477` | retrospective | aggregate | active |
| `lifecycle.filterCatalog` | `asset-lifecycle.js:3640` | retrospective | aggregate | active |
| `lifecycle.productionSummary` | `asset-lifecycle.js:3423` | retrospective | aggregate | active |
| `manager.tenureEvidence` | `dynasty-intelligence.js:1042` | retrospective | aggregate | active |
| `manager.inheritedDecomposition` | `dynasty-intelligence.js:1124` | retrospective | formula | active |
| `manager.tenureBaseline` | `dynasty-intelligence.js:1174` | retrospective | archive | active |
| `manager.lineupSeasonAggregate` | `dynasty-intelligence.js:1217` | retrospective | aggregate | active |
| `manager.luckSeasonAggregate` | `dynasty-intelligence.js:1232` | retrospective | aggregate | active |
| `manager.draftOutcomeSummary` | `dynasty-intelligence.js:1244` | retrospective | aggregate | active |
| `league.draftCapitalFlows` | `league-intelligence.js:234` | descriptive | aggregate | active |
| `league.rosterPositionSupply` | `league-intelligence.js:326` | descriptive | aggregate | active |
| `league.draftSelectionAnalysis` | `league-intelligence.js:388` | retrospective | aggregate | active |
| `audit.tenureSummary` | `manager-audit.js:49` | retrospective | aggregate | active |
| `pricing.provenance` | `pricing-provenance.js:11` | descriptive | formula | active |
| `league.lifecycleDraftSelections` | `league-intelligence.js:579` | retrospective | aggregate | active |
| `league.historicalPickTransfers` | `league-intelligence.js:514` | retrospective | aggregate | active |
| `roster.bestSlotAssignment` | `vault-core.js:1936` | formula | model | active |
| `player.lineupMarginal` | `strategy-core.js:862` | descriptive | formula | active |
| `optimizer.paretoFrontier` | `strategy-optimizer.js:253` | descriptive | model | active |
| `market.premiumMedian` | `market-data.js:349` | descriptive | model | active |

## Live independent reference checks

- PASS — fairnessBucket threshold reference
- PASS — priceWord mapping
- PASS — bounded saturation parity on measured fixture candidate
- PASS — package pricing Lp reference
- PASS — rosterValue unknown/partial/known semantics
- PASS — transitionPlan readiness status reference
- PASS — player weekly distribution independent median/quantile/SD reference
- PASS — package mix HHI parity across three engines
- PASS — inherited roster decomposition identity reference
- PASS — draft capital flows reference and conflict exclusion
- PASS — allocateTradeMarginals exact Shapley additive reference
- PASS — bestSlotAssignment duplicate identity cannot fill two slots
- PASS — default exactLimit covers nine active trades symmetrically
- PASS — draft matched coverage reference
- PASS — pricing provenance five-concept separation and metadata reference

## Confirmed defects

- `registry-legacy-schema-gap` (fixed-in-vault50-milestone-9, low): The original 32-entry registry documented formula/coverage/unknownSemantics but omitted observationPeriod and an explicit missingDataHandling field, and did not cover the Milestone 2-8 engines. Fix: All 86 entries now carry observationPeriod and missingDataHandling; 54 entries cover player, roster, trade/competitive, universal lifecycle, manager, draft/league analytical functions with source existence and independent reference script checks. Evidence: scripts/build-vault50-registry.js, docs/audit/vault50/analytical-registry.json, scripts/check-vault50-parity.js, docs/audit/vault50/parity.json
- `stat-catalog-population-sd` (fixed-in-vault50-milestone-2, medium): Compare weekly swing used a population standard deviation denominator (n) while shared player evidence used sample SD (n-1) on the identical weekly game set, so the same concept disagreed across engines. Fix: Compare swing now uses sample SD (n-1) matching playerEvidence; cross-engine parity is asserted in check-vault50-parity.js alongside median/floor/ceiling agreement. Evidence: scripts/check-vault50-player-analytics.js, docs/audit/vault50/player-analytics.json, scripts/check-vault50-parity.js
- `trade-horizon-suppression-and-basis` (fixed-in-vault50-milestone-4, medium): Completed-trade outcome reporting suppressed today package marks/edge and received changes when trade-date valuation was incomplete, and reported a single additive price basis without separating the official package curve or flagging direction disagreement. Fix: sideResult/todayPackage/priceHorizons/tradeAudit now compute today additive/package marks independently of trade-date completeness, expose decision-time vs observed vs today separately, and report additive vs official package agreement/divergence with shared package mix concentration. Evidence: scripts/check-vault50-trade-analytics.js, docs/audit/vault50/trade-analytics.json, scripts/check-vault50-parity.js
- `draft-zero-start-point-rows` (fixed-in-vault50-milestone-7-8, low): A verified draft row with zero starts but finite points was excluded from point-row coverage, mixing point totals with a start denominator that did not include it. Fix: Point rows and start rows are counted separately: starter rate uses covered weeks with complete starts, while points per start uses scored starts only and missing-row counts are disclosed. Cross-engine parity with league draftSelectionAnalysis is asserted. Evidence: scripts/check-vault50-manager-effectiveness.js, docs/audit/vault50/manager-effectiveness.json, scripts/check-vault50-draft-league.js, scripts/check-vault50-parity.js
- `transition-ok-incomplete` (fixed-in-vault50, medium): Vault 4.6 returned ok:true for plans with non-empty requiresRules or unresolved assignments/expansion. Fix: Vault 5.0 adds structurallyValid, readyForHypotheticalExecution, status and completeness; ok is true only when ready (or structurally valid with no requested change). Evidence: scripts/check-vault50-recommendations.js, scripts/check-strategy-engine.js, scripts/check-vault46-guardrails.js
- `future-pick-rights-assigned-pick` (fixed-in-vault50, low): A dissolved-franchise pick explicitly assigned in dispersal could still appear in unresolvedFuturePickRights and trigger future-pick-right-treatment. Fix: dispersal-assigned pick keys are excluded from unresolvedFuturePickRights; unresolved rights owned by other teams remain listed unless treated. Evidence: scripts/check-strategy-engine.js, scripts/check-vault50-recommendations.js
- `objective-depreciation-leverage` (policy-risk-addressed-provisional, medium): Under the Vault 4.6 linear objective score, depreciation component magnitude had high leverage relative to lineup (4.6 audit measured 2.17x on its fixture). Fix: Vault 5.0 default vault50-bounded-v1 applies signed saturation c/(1+|c|) to every component with unchanged weights; leverage falls but is redistributed, so policy version is reported. Evidence: docs/audit/vault50/objective-normalization.json, scripts/audit-vault50-policy.js
- `pareto-before-mode-eligibility` (fixed-in-vault50-milestone-1, high): Pareto dominance was computed over all measured packages before recommendation-mode eligibility filtering, so a package excluded by the selected mode (Unfair market, partner-negative, incomplete partner evidence) could dominate and remove a feasible recommendation and its alternatives. Fix: Eligibility is computed before the feasible recommendation frontier; the unrestricted diagnostic frontier remains separately reported at result.pareto (frontier/dominated/frontierKeys/dominatedKeys) with candidate diagnosticParetoEfficient/diagnosticDominatedBy fields, while result.pareto.feasible and candidate paretoEfficient/dominatedBy represent the feasible frontier. partnerIntelligence reports packageSearch.diagnosticPareto and packageSearch.feasiblePareto. Regression checks plus legacy pinned scripts validate the change. Evidence: scripts/check-vault50-pareto.js, docs/audit/vault50/pareto-frontiers.json, scripts/check-vault50-recommendations.js, scripts/check-vault46-optimizer.js, scripts/check-vault451-strategy.js
- `generated-package-size-bound` (fixed-in-vault50-milestone-1, medium): The category two-for-one generator emitted a two-asset outgoing package even when maxPackageSize/maxPerSide were set to 1; the out-of-bounds package could become feasible-recommendable once mode eligibility was applied before Pareto. Fix: The two-for-one generator now requires wantMax >= 2; generated packages in bounded mode respect the requested package-size bound, verified by check-vault50-pareto.js. Evidence: scripts/check-vault50-pareto.js, docs/audit/vault50/pareto-frontiers.json
- `duplicate-player-identity-slots` (fixed-in-vault50-stage-6a, high): Duplicate roster rows with the same player identity could fill two starting slots; lineupMarginal also left duplicate same-id rows on the roster when computing the without-player lineup. Fix: bestSlotAssignment retains one occurrence per explicit id/pid (highest finite score, earliest tie); lineupMarginal removes all rows matching the target identity. Math-reference regression fixture passes. Evidence: scripts/check-vault50-math-reference.js, docs/audit/vault50/math-reference.json, scripts/check-vault50-allocation-symmetry.js
- `draft-outcome-unmatched-denominators` (fixed-in-vault50-stage-6a, medium): Starter rate summed starts across all start rows while dividing by covered weeks, and points per start summed all finite points while dividing by starts on positive-start rows; rows lacking coverage or starts leaked into rates. Fix: Starter rate numerator and denominator now use the same covered rows; points per start uses only point rows with starts > 0; missing row counts stay disclosed and existing zero-start parity is preserved. Evidence: scripts/check-vault50-math-reference.js, docs/audit/vault50/math-reference.json, scripts/check-dynasty-intelligence.js
- `pareto-nonfinite-efficiency` (fixed-in-vault50-stage-6a, medium): Candidates with non-finite or missing outcome dimensions were marked Pareto-efficient because an empty usable dominator list was treated as frontier membership. Fix: Non-finite/missing candidates are explicitly set paretoEfficient=false with a paretoExcluded reason and added to dominated; malformed-vector probe in optimizer audit now asserts exclusion. Evidence: scripts/audit-vault50-pricing-optimizer.js, docs/audit/vault50/optimizer-quality-v2.json
- `allocation-nine-trade-asymmetry` (fixed-in-vault50-stage-6a, medium): The default 8-trade exact limit sent 9-12 active trade weeks to the order-dependent balanced approximation, producing asymmetric shares for symmetric contributors. Fix: Default exactLimit raised to 12 in both allocator and manager portfolio (4,096 subsets at n=12, measured ~36 ms synthetic); labelled approximation remains above 12 and explicit exactLimit overrides still work. UI disclosure and historical receipts note the prior limit. Evidence: scripts/check-vault50-allocation-symmetry.js, scripts/check-vault50-competitive-impact.js, docs/audit/vault50/optimizer-quality-v2.json
- `probability-audit-nan-close` (fixed-in-vault50-stage-6a, low): The audit close helper used Math.abs(a-b)>eps, which is false for NaN, so NaN outputs could pass tolerance assertions. Fix: close now requires both arguments to be finite numbers before comparing distance; math-reference executes the helper with NaN inputs to verify throws. Evidence: scripts/check-vault50-probability-audit.js, scripts/check-vault50-math-reference.js
- `fairnessbucket-timeline-strict-contract` (fixed-in-vault50-stage-6a, high): After Phase 0 made fairnessBucket return null for missing fit inputs, timeline.js still called it with only the price gap; every Push now offer failed the Fair check and the path reported no moves. Fix: Timeline passes explicit 0,0 fit values for the even-price filter, preserving its price-only intent under the strict numeric contract; check-phase-nine.cjs succeeds through the two-sided path fixture. Evidence: timeline.js, scripts/check-phase-nine.cjs, scripts/check-phase0-corrections.js
- `market-premium-publisher-disagreement` (reported-awaiting-policy-decision, medium): Offline challengers confirm the engine upper-middle median/format-tier ladder differs from the publisher lower-middle/TE-only convention (198/325 sf assets differ >1pp; DeVito oneQB reads 758% vs published 562.5%; 3 oneQB_tepp assets exceed 300% uncapped). Fix: Not changed: official pricing formula and grading weights require explicit approval. Receipts expose estimator, pool size, tier/fallback, source mix, date span and outlier counts for a future policy decision. Evidence: scripts/audit-vault50-pricing-optimizer.js, docs/audit/vault50/pricing-challengers.json, docs/audit/vault50/pricing-challengers.md, docs/audit/vault50/pricing-methods.json
- `draft-round-outcome-denominators` (fixed-in-vault50-final-review, medium): Round-level starterRatePct divided by all matched covered rows while the numerator used only rows with complete starts, allowing missing or negative-start rows to leak into round rates. Fix: Round rates now use the same matched non-negative covered/complete-start rows as the top level and expose rowsMissingCoverage/rowsMissingStarts. Stage 6 review and draft checks pass. Evidence: scripts/audit-vault50-stage6-review.cjs, scripts/check-vault50-draft-league.js, docs/audit/vault50/stage6-review.json
- `historical-research-digest-gate` (fixed-in-vault50-final-review, medium): Historical-research receipt source digests were recorded but not gated, so stale source digests could pass validation. Fix: check-data-integrity verifies all 34 source file digests against current checked-in files; historical-research receipt regenerated. Stage 6 review reports the gate present and passing. Evidence: scripts/check-data-integrity.js, docs/audit/vault50/historical-research.json, docs/audit/vault50/stage6-review.json
- `price-audit-unknown-coercion` (fixed-in-vault50-final-review, high): Policy.priceAudit coerced missing or unknown asset values to zero and returned a signed percentage (-200%) without a priced flag when inputs were unknown. Fix: priceAudit exposes priced/pricedA/pricedB/additivePriced/missing counts, returns null signed/value fields when any asset lacks a positive finite value, avoids zero coercion, and withholds materialDisagreement/ktc when unknown. Trade analytics and competitive benchmark confirm priced:false. Evidence: scripts/check-vault50-trade-analytics.js, docs/audit/vault50/stage6-review.json, docs/audit/vault50/competitive-benchmark.json
- `playoff-race-week-possibilities-pf` (fixed-in-vault50-final-review, high): Week-by-week playoff possibilities referenced an undefined pf array, throwing ReferenceError and replacing the populated Playoff Race with a Sleeper load error at every width. Fix: Uses teams[j].pf/teams[i].pf with points-against tie-break; populated 24-page Chromium audit reports zero page errors and Playoff Race renders at all eight widths. Evidence: scripts/audit-vault50-product-mobile.cjs, docs/audit/vault50/product-mobile-audit.json
- `managers-duplicate-lifecycle-ids` (fixed-in-vault50-final-review, medium): Multiple rendered lifecycle branch instances reused ids such as lc-branch-player-1 and lc-branch-player-34, creating duplicate DOM IDs on populated Managers pages. Fix: Each rendered branch set gets a unique branchRenderSeq token; populated Chromium audit reports no duplicate IDs on any audited page. Evidence: scripts/check-vault50-lifecycle-universal.js, docs/audit/vault50/product-mobile-audit.json
- `missing-league-progress-overwrite` (fixed-in-vault50-final-review, medium): Late progress callbacks could overwrite a missing-league error status with loading text, and transition errors were not announced. Fix: Load handlers stop progress updates after failure and use role=alert; the missing-league probe now shows an error on all 16 league-error pages (2 non-league pages correctly show their own interface). Evidence: scripts/audit-vault50-product-mobile.cjs, docs/audit/vault50/product-mobile-audit.json
- `index-skip-link-and-mobile-touch-targets` (fixed-in-vault50-final-review, low): The home page lacked a skip-to-content link and several phone-width primary controls (summaries, selects, buttons) were 38–42px tall. Fix: Added shared skip link/main-content target on index and mobile CSS raising primary summaries/buttons/selects/inputs/tabs to 44px; remaining compact inline links and dense checker rows are disclosed as candidates, not claimed fully eliminated. Evidence: scripts/check-vault50-accessibility.js, docs/audit/vault50/product-mobile-audit.json
- `optimizer-frontier-recall-display-cap` (addressed-diagnostic-in-final-review, medium): Low displayed optimizer frontier recall (15/83 on 8x8) was mostly the 15-alternative display cap, while internal thorough recall was high; candidate ordering under-covered 2v2/2v1 package shapes. Fix: Balanced 2:2:1 shape interleaving and coverage diagnostics added without changing objective weights; thorough internal recall rose to 70–75/83 on the eight objectives, exhaustive best retained with zero regret, and small balanced regressions are documented. Display cap unchanged at 15. Evidence: scripts/check-vault50-optimizer-recall.js, docs/audit/vault50/optimizer-recall.json
- `public-json-duplicate-fetch` (fixed-in-vault50-final-review, medium): Pages loading market data fetched the same KTC trades and peer-baseline JSON repeatedly, and a failed KTC trade feed could appear as an empty list. Fix: Shared public-JSON cache wired into all 15 market-data pages; duplicate URL kinds across four audited pages dropped 8→0, requests 114→106, encoded bytes 24.79M→21.43M, probe requests 21→9; unavailable KTC trades now throw/report explicitly. Mathematical output parity checks pass. Evidence: scripts/audit-vault50-arch-perf-v2.cjs, docs/audit/vault50/arch-perf-v2.json, scripts/check-vault50-cache-resilience.js, scripts/check-vault50-parity.js

## Notes

- Existence checks search the named source file for the actual function pattern and record its line.
- Independent reference checks are small live recomputations/semantic fixtures; they are not a claim that every analytical function is validated.
- No official pricing, grading weight, crawler, paid service or Sleeper write is changed by this registry.
