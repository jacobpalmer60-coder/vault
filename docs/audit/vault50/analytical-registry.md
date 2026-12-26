# Vault 5.0 analytical registry

Generated: 2026-12-26T04:10:45.476Z · status: **pass**

Entries: 32 · existing: 32 · missing: 0 · live reference checks: 6/6 passed

## Entries

| ID | File:line | Type | Category | Status |
| --- | --- | --- | --- | --- |
| `vault.fairnessBucket` | `vault-core.js:3682` | descriptive | formula | active |
| `vault.gradeMarketPct` | `vault-core.js:1692` | descriptive | formula | active |
| `vault.gradeValue` | `vault-core.js:1693` | descriptive | formula | active |
| `vault.priceWord` | `vault-core.js:1684` | descriptive | formula | active |
| `vault.tradeImprovement` | `vault-core.js:3883` | descriptive | model | active |
| `vault.verdictPieceValue` | `vault-core.js:3910` | descriptive | formula | active |
| `vault.contentionWindow` | `vault-core.js:2932` | predictive | model | active |
| `vault.simulateSeason` | `vault-core.js:8540` | predictive | model | active |
| `strategy.normalizeTeam` | `strategy-core.js:270` | descriptive | aggregate | active |
| `strategy.computeTeamMetrics` | `strategy-core.js:397` | descriptive | aggregate | active |
| `strategy.assessTeam` | `strategy-core.js:602` | descriptive | model | active |
| `strategy.validateTrade` | `strategy-core.js:679` | descriptive | validation | active |
| `strategy.signedSaturate` | `strategy-optimizer.js:35` | descriptive | formula | active (provisional strategy policy) |
| `strategy.optimizeTrades` | `strategy-optimizer.js:1500` | descriptive | model | active |
| `strategy.partnerIntelligence` | `strategy-optimizer.js:1509` | descriptive | model | active |
| `strategy.evaluateScenario` | `strategy-optimizer.js:1953` | descriptive | descriptive | active |
| `strategy.transitionPlan` | `strategy-optimizer.js:2051` | descriptive | validation | active |
| `lifecycle.buildLifecycle` | `asset-lifecycle.js:216` | retrospective | ledger | active |
| `lifecycle.tradeTimingReport` | `asset-lifecycle.js:2431` | retrospective | ledger | active |
| `lifecycle.investmentLedgerFor` | `asset-lifecycle.js:2799` | retrospective | ledger | active |
| `lifecycle.buildBranchGraph` | `asset-lifecycle.js:3168` | retrospective | ledger | active |
| `dynasty.rosterValue` | `dynasty-intelligence.js:539` | retrospective | aggregate | active |
| `dynasty.managerScorecard` | `dynasty-intelligence.js:1077` | retrospective | aggregate | active |
| `dynasty.tradeInvestment` | `dynasty-intelligence.js:695` | retrospective | ledger | active |
| `teamimpact.assessment` | `team-impact.js:134` | descriptive | model | active |
| `teamimpact.priceNeedDuration` | `team-impact.js:91` | descriptive | model | active |
| `league.profileLeague` | `league-intelligence.js:19` | descriptive | aggregate | active |
| `league.managerEvidence` | `league-intelligence.js:86` | retrospective | aggregate | active |
| `outcomes.careerReports` | `trade-outcomes.js:674` | retrospective | aggregate | active |
| `outcomes.managerHistory` | `trade-outcomes.js:352` | retrospective | aggregate | active |
| `audit.managerAudit` | `manager-audit.js:48` | retrospective | aggregate | active |
| `pricing.packageCompare` | `package-pricing.js:7` | descriptive | model | research-only |

## Live independent reference checks

- PASS — fairnessBucket threshold reference
- PASS — priceWord mapping
- PASS — bounded saturation parity on measured fixture candidate
- PASS — package pricing Lp reference
- PASS — rosterValue unknown/partial/known semantics
- PASS — transitionPlan readiness status reference

## Confirmed defects

- `transition-ok-incomplete` (fixed-in-vault50, medium): Vault 4.6 returned ok:true for plans with non-empty requiresRules or unresolved assignments/expansion. Fix: Vault 5.0 adds structurallyValid, readyForHypotheticalExecution, status and completeness; ok is true only when ready (or structurally valid with no requested change). Evidence: scripts/check-vault50-recommendations.js, scripts/check-strategy-engine.js, scripts/check-vault46-guardrails.js
- `future-pick-rights-assigned-pick` (fixed-in-vault50, low): A dissolved-franchise pick explicitly assigned in dispersal could still appear in unresolvedFuturePickRights and trigger future-pick-right-treatment. Fix: dispersal-assigned pick keys are excluded from unresolvedFuturePickRights; unresolved rights owned by other teams remain listed unless treated. Evidence: scripts/check-strategy-engine.js, scripts/check-vault50-recommendations.js
- `objective-depreciation-leverage` (policy-risk-addressed-provisional, medium): Under the Vault 4.6 linear objective score, depreciation component magnitude had high leverage relative to lineup (4.6 audit measured 2.17x on its fixture). Fix: Vault 5.0 default vault50-bounded-v1 applies signed saturation c/(1+|c|) to every component with unchanged weights; leverage falls but is redistributed, so policy version is reported. Evidence: docs/audit/vault50/objective-normalization.json, scripts/audit-vault50-policy.js
- `pareto-before-mode-eligibility` (fixed-in-vault50-milestone-1, high): Pareto dominance was computed over all measured packages before recommendation-mode eligibility filtering, so a package excluded by the selected mode (Unfair market, partner-negative, incomplete partner evidence) could dominate and remove a feasible recommendation and its alternatives. Fix: Eligibility is computed before the feasible recommendation frontier; the unrestricted diagnostic frontier remains separately reported at result.pareto (frontier/dominated/frontierKeys/dominatedKeys) with candidate diagnosticParetoEfficient/diagnosticDominatedBy fields, while result.pareto.feasible and candidate paretoEfficient/dominatedBy represent the feasible frontier. partnerIntelligence reports packageSearch.diagnosticPareto and packageSearch.feasiblePareto. Regression checks plus legacy pinned scripts validate the change. Evidence: scripts/check-vault50-pareto.js, docs/audit/vault50/pareto-frontiers.json, scripts/check-vault50-recommendations.js, scripts/check-vault46-optimizer.js, scripts/check-vault451-strategy.js
- `generated-package-size-bound` (fixed-in-vault50-milestone-1, medium): The category two-for-one generator emitted a two-asset outgoing package even when maxPackageSize/maxPerSide were set to 1; the out-of-bounds package could become feasible-recommendable once mode eligibility was applied before Pareto. Fix: The two-for-one generator now requires wantMax >= 2; generated packages in bounded mode respect the requested package-size bound, verified by check-vault50-pareto.js. Evidence: scripts/check-vault50-pareto.js, docs/audit/vault50/pareto-frontiers.json

## Notes

- Existence checks search the named source file for the actual function pattern and record its line.
- Independent reference checks are small live recomputations/semantic fixtures; they are not a claim that every analytical function is validated.
- No official pricing, grading weight, crawler, paid service or Sleeper write is changed by this registry.
