# Vault 4.6 architecture audit

Date: 2026-12-25. Source: committed worktree on `feature/vault-4-6-decision-quality` (base `502dd1a8` plus milestone `bfebb4b0` and uncommitted 4.6 changes). Generated inventory: `architecture-inventory.json` (from `scripts/audit-vault46-architecture.js`). No live data or private database was accessed.

## Inventory

- 23 public HTML pages.
- `strategy-engine.js` and `strategy-ui.js` are loaded eagerly on 8 pages: `trade.html`, `today.html`, `team-analyzer.html`, `player_rankings.html`, `market.html`, `managers.html`, `draft.html`, `compare.html`.
- Engine + UI payload per engine page: 369,126 raw bytes, 90,204 gzip bytes. (Engine alone: 308,064 raw / 74,112 gzip; UI: 61,062 raw / 16,092 gzip.)
- `trade.html` loads 25 distinct scripts, including pricing, evidence, archive, strategy, market, coach and negotiation scripts. It is the heaviest route.
- `vault-core.js` remains the large shared core (official pricing/grading and generic UI helpers); it was not modified by 4.6.

## Consolidation already achieved

- `optimizeTrades` and `createOptimizerJob` are single-definition wrappers over one `createOptimizerSearch` core.
- Strategy rendering and evidence helpers are concentrated in `strategy-ui.js`; partner, optimizer, scenario and evidence UI use shared functions instead of route-local copies.
- Official pricing/grading/fit remains in the existing shared files; 4.6 does not change it.

## Confirmed gaps and risks

1. **Eager payload:** all 8 engine pages download both strategy scripts even when the user only views a table or card. There is no lazy loader or split build in this checkpoint.
2. **Heavy Trade route:** 25 scripts on `trade.html`; no bundling or route-level deferred loading was added.
3. **Repeated fetching:** player cards, market history and evidence sections make separate `fetch` calls in several modules. Cache/dedupe is partial. This was not measured in production web-vitals and was not refactored.
4. **Route overlap:** Calculator, Coach and Strategy Lab remain separate entry points and routes. No unified route or sitewide page-template consolidation shipped.
5. **Progressive disclosure:** only optimizer alternatives beyond the top 5 are collapsed. Other dense sections (evidence panels, controls, tables) were not audited or restructured in this checkpoint.
6. **Runtime:** bounded 8-team optimization and scenario workloads are slower than 4.5.1 (see `performance-46.json`), while partner intelligence and transition checks are faster and optimization quality is higher on the medium fixture. This trade-off is not hidden.
7. **Asset lifecycle:** lifecycle receipt accounting is unchanged and regression-checked; UI branching by asset lifecycle was not implemented.
8. **Browser/visual validation:** no local browser run (missing system shared libraries); no hosted WebKit run; no before/after screenshots or width-by-width visual review.

## Ownership boundaries kept

- Vault Values, official pricing and grading weights: untouched.
- Scheduled data workflows and public Sleeper reads: untouched.
- `feature/crawler-lifecycle-readiness`: separate, unmerged.
- No paid service, new crawler, bulk collection, API limit change, private DB access or roster/transaction mutation.
