# Full completed trade study

Run the public GitHub Actions workflow once (no schedule). It scans every existing season release archive entry, prices 2024+ using prior-day KTC with exact-year midpoint picks, and measures player-only package retention at 90 and 365 days. No Sleeper calls, no calculator tracking, no private keys, no raw rows in reports. Outputs by season, format, package shape, magnitude, price gap, and player-for-pick position/round/year delay. Coverage/exclusions and a separate league-hash holdout are recorded. No automatic promotion.

For roster and actual PPG/win outcomes, reuse the matching frozen private league-history.sqlite + integrated index via vaultvalues/scripts/vault-trade-team-outcomes.cjs. Do not treat compact archive pick tokens as exact traded picks or team scoring changes as causal. Exact rookie lineage, temporal injury/bye evidence, roster size-normalized opportunity cost and current contextual-v3 replay require verified local source joins. The cloud market scan is the first full-population phase, not a claim that all 8 million trades have complete historical strategic inputs.

## Trade timing and competitive impact (schema 2)

Market census: every valid player leg in every archived 2024–2026 completed trade is counted, including deals with picks. Compare the last eligible price before the trade day with the price 30 days earlier, and measure 7-, 30- and 90-day subsequent returns. Report maturity and actual observation counts separately; a missing price is not a zero. Cohorts use the archive's scoring format, season, position and league-hash split. This is market evidence for Vault Values, not a performance grade or an independent replacement for KTC.

Local league-history census: the existing frozen standings runner now additionally visits each eligible completed regular-season week after each corroborated in-season deal (all offsets, not only 2/4/6/8-week windows). Report observed wins/losses/ties and points, with rejected and unavailable exposures counted. Overlapping trades must not be counted as separate causal wins.

A full competitive replay requires verified original roster IDs and owner mappings, timestamped complete transactions and pick/draft identity, weekly player placements and league-scored points, actual matchup totals/opponents, roster slots and contemporaneous settings, and completed playoff bracket results when relevant. The public compact archive alone cannot supply these joins. Audit the frozen local source against these requirements before scheduling recovery; reuse existing records first. Do not infer the missing rows or launch extra collection automatically.

The league-facing site uses modeled within-week counterfactuals: reverse direct transferred players for both sides, recalculate league scores and median, and compare W/L/T outcomes holding observed lineup inefficiency constant. Only verified eligible full-ownership weeks are used; mixed weeks show actual starter usage separately. Manager-level joint reversal counts each game once, and marginal credit is a different measure. Downstream package proceeds are followed only when ownership is supported; shared packages with unrelated inputs are linked but not fully assigned to the earlier trade.

No automatic grading-model promotion or paid infrastructure.
