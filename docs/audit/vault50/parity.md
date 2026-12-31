# Vault 5.0 cross-engine mathematical parity

Generated: 2026-12-31T06:31:22.625Z · status: **pass** · checks: 11/11 passed

## Checks

1. PASS — weekly median/quantile/sample-SD parity across player evidence and Compare catalog
2. PASS — lineup marginal and roster value/HHI parity across roster-plan, strategy-core and package-pricing
3. PASS — package mix, HHI and signed gap parity across package-pricing, trade-outcomes and trade-policy
4. PASS — proposed and completed trade price bases agree; research Lp curve stays a separate basis
5. PASS — three-horizon temporal separation parity and no-lookahead
6. PASS — draft starter-rate and points-per-start parity across manager and league engines
7. PASS — pooled lineup efficiency and luck aggregates match independent sums and avoid mean-of-percentages
8. PASS — draft capital flow counts, values and conflicts match independent ownership replay
9. PASS — lifecycle catalog/filter and unavailable semantics stay consistent
10. PASS — trade portfolio allocation matches independent small-population permutation reference
11. PASS — inherited roster decomposition identity matches independent double-entry reference

## Disclosures and normalization decisions

- Research Lp package curve (package-pricing.compare) and official Vault package curve (Vault marketSideValues / stored grade fields) are distinct models; they must not be asserted equal or blended.
- Direct trade reversals, summed standalone reversals and joint portfolio shares are separate counterfactuals. overlapInteraction reports their difference as an overlap diagnostic; it must not be added to either measure or interpreted causally.
- Individual marginal absence losses (team-impact) are stress cases and not additive; joint package losses are exported separately to avoid double counting overlapping lineup slots.
- Pooled multi-season lineup efficiency sums started/optimal points before dividing; averaging season percentages gives a different, unweighted figure and is not used.
- Draft starter rate uses covered player-weeks while points per start uses scored starts; the two denominators are intentionally separate and reported with missing-row counts.
- RosterPlan concentration HHI rounds to 4 decimals while package-pricing mix HHI is unrounded; values agree within rounding tolerance.
- Decision-time trade evidence is immutable under today mark mutation; today fields remain available when decision-time prices are missing. No post-trade data enters decision-time fields.
- Exact Shapley allocation applies only up to exactLimit (default 12, capped 14); larger portfolios use a labeled balanced-order approximation that reconciles totals but is not exact for arbitrary higher-order interactions.
- Synthetic parity fixtures only; no live league, network, private data, pricing formula, grading weight or Vault Value was changed. UI/browser behavior was not verified.

## Limitations

- Parity checks use small deterministic fixtures; they prove agreement on identical evidence for the tested concepts, not universal equivalence for every possible input.
- Lifecycle full-family replay is independently checked by scripts/check-vault50-lifecycle-universal.js (279 checks); this script covers catalog unavailable/filter consistency.
- No browser, live Sleeper league or production deployment was validated in this environment.
- Engine files were audited read-only for this milestone; no pricing, grading weight or official formula was modified.
