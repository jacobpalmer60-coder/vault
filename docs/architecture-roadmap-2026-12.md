# Vault architecture and model integration audit — December 2026

## Production contract
The current release remains the recalibrated VBA market price and provisional contextual-v3 strategic judgment. No independent market model is promoted until the research gate is met and validation is complete. A completed trade is evidence of exchange, not proof of fairness. Historical price, contemporary roster evidence and present-day hindsight remain separate.

| Responsibility | Existing shared owner | Active surfaces |
|---|---|---|
| League snapshot, roster simulation and archetype | vault-core.js: buildLeagueTeams, strategicProfile, simulateTrade | Overview, Analyzer, Today, Trade Calculator, Timeline, Trade Lab |
| Primary package price | vault-core.js: marketSideValues | Calculator, Coach, Quick Grade, Trade Search, Market, Timeline |
| Contextual live decision | vault-core.js: liveTradeImprovement / provisionalTradeScore | Calculator; Coach consumes shared simulation and strategic profile |
| Historical grade and attribution | vault-core.js: fetchAndGradeAllTrades, gradeTrade, historicalDisplayGrade | Trade Grades, Managers, Trade Lab |
| Descriptive league/manager intelligence | league-intelligence.js | Today, Analyzer, Managers, Coach |
| Secondary package references | package-pricing.js | Calculator, Coach, Trade Search, Quick Grade |
| Offer policy and alternatives | trade-policy.js | Calculator and negotiation |

This inventory comes from source inspection and symbol references, not a proof of runtime reachability. The older tradeSideValues interface still has references from active modules and implements the underlying marketSideValues calculation; it must not be deleted wholesale. Research and diagnostic scripts are not automatically dead code.

## Vault 4.4 foundation update

The authoritative architecture, data-contract, temporal, research, testing, performance and release rules are consolidated in [Vault 4.4](vault-4-4.md). `vault-contracts.js` is the shared strict value/date/season/pick contract for `team-impact.js`, `league-intelligence.js`, `dynasty-intelligence.js` and `asset-lifecycle.js`; `vault-core.js` remains self-contained for VM/Node loading. Every page that loads those engines loads `vault-contracts.js` after `vault-core.js` and before the engine. Shared parity tests (`check-foundation-parity.js`, `check-foundation-property.js`) enforce roster value, pick value, age, lineup, replacement and trade-impact agreement. No pricing formula or official grading weight changed.

## Independent model integration boundary (design, not activation)
- Price provider: format, explicit as-of timestamp, asset identity and pick tier -> price, provider/model version, available evidence and confidence; unavailable is null. Package comparison belongs to the same price provider.
- Roster provider: immutable pre/post-trade membership, scoring, positions, projection availability and pick entitlement -> independent roster change and evidence coverage.
- Timeline provider: pre-trade standings, playoff status, historical as-of information and team strategy -> window-specific effect, uncertainty and provenance.
- Decision policy: consumes independent signals, not undocumented defaults or blended legacy scores. Keep present production policy as default until replacement is approved. Do not use the holdout repeatedly for selection.
- Shared response contract must carry model versions, effective date, evidence completeness and explicit reason for withheld measurements.
- Both sides use the same price provider, roster evidence timestamp and timeline rules. Historical evaluation cannot substitute current price, injury or roster inputs without labeling them as hindsight.

## Work completed in this pass
- Historical grading reuses the inputs used to build current league teams instead of fetching five of them again.
- Browser overlapping identical requests coalesce; unavailable browser cache falls back to network; explicit fresh reads remain separate.
- Data Status distinguishes fixed historical baseline, collector-reported additions and verified archive coverage; historical receipts persist separately.
- Default trade verdict hides the secondary package reference inside advanced pricing.
- Tests guard snapshot reuse and request isolation.

## Outstanding before broader rollout
- Trace all indirect call sites and experimental outputs before deleting any research or compatibility functions.
- Remove module-global mutable price/projection context only after isolating callers and testing cross-league concurrency.
- Consolidate historical season traversal and current trade-week loads without weakening freshness or missing-week disclosure.
- Test Coach recommendation quality and manager intent language; completed deals do not identify rejected offers or acceptance probability.
- Run live desktop/mobile browser smoke tests and verify deployed asset versions.
- Implement provider adapters only after versioned model outputs and validation contracts exist. No new weights were chosen here.
