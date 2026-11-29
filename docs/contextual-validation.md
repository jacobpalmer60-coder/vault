# Contextual trade judgment validation (read-only)

The active development model is an ordinal, conservative decision rubric, not a statistically validated forecast. Compare it to frozen objective-v2 (45% price, fixed archetype weights) without modifying production.

## Input contract
Export one JSONL record per team-side of a completed trade from the private local historical dataset. Required fields: leagueId, tradeId, rosterId, season (integer), asOf (ISO timestamp), price (signed VBA % in recipient direction), context (the exact provisionalTradeScore input, including baseline, current, rosterNow, remaining, season, profile, assetFit, hasPicks, future and any partial-data flags), outcomeAsOf (ISO timestamp after asOf), outcomes. Numeric outcomes may be omitted when unknown: laterValuePct, laterRosterPct, playoffResidual, titleResidual. Residuals need a documented matched comparison baseline; do not invent them. The same trade-date context feeds both models. Export features using only information available before the trade; do not use later pick slots, injuries, rosters or realized rookies.

Run on Windows: `node scripts/validate-contextual-decisions.js path-to-team-sides.jsonl 2025`. The holdout year must not be used to select thresholds. Keep entire leagues together when tuning or splitting; do not treat both sides or repeat trades as independent observations. Compare results by archetype, price band, asset mix, and sample coverage. Report each endpoint separately, including missing outcomes, and estimate league-clustered uncertainty before making changes. Evaluate contemporaneous playoff and multi-year value outcomes separately; no arbitrary composite endpoint.

The existing private raw archive has not been converted to this context format here. This is a runner and input specification, not completed historical validation or a claim that the required historical data are already available.
