# Vault 4.4.1 Performance Audit and Regression Budgets

Date: 2026-12-25. Baseline: deployed Vault 4.4 `main` @ `c9e6c4f40a999ef000c44f35905e4a176e2c00d3`.
Artifacts: `docs/audit/vault441/performance-441.json`, `docs/audit/vault441/browser-441.json`; production web vitals are recorded in `docs/audit/vault441/web-vitals.json` after live deployment.
Automated guard: `node scripts/check-performance-budget-441.js` (127 assertions; runs in `check-site.yml`).

## Equivalent before/after method

`scripts/benchmark-441-compare.cjs` extracts the frozen Vault 4.4 engine files (`vault-contracts.js`, `asset-lifecycle.js`, `dynasty-intelligence.js`, `league-intelligence.js`, `team-impact.js`, `trade-outcomes.js`) from commit `c9e6c4f4` into a temporary engine root, then runs the identical `node --expose-gc scripts/benchmark-foundation.cjs` harness against baseline engines and current engines. `VAULT_ENGINE_ROOT` swaps only the engine modules; fixtures, iterations, Vault core engine, Node version (v24.22.1) and harness are identical.

To reduce shared-VM load noise, the harness alternated baseline and current runs three times (`pairs = 3`, each 5 measured rounds), and each workload reports the median of the three pair medians. Workloads added for 4.4.1: a populated two-team lifecycle fixture (draft selections, timed trade, player/pick quotes), `dynastyIntelligence.tradeActionBrief` legacy package, and `tradeActionBrief` rebuild with typed gross pick values. Vault 4.4 cache and memory workloads are unchanged.

## Results (median ms; baseline → 4.4.1; negative is faster)

| Workload | 4.4 ms | 4.4.1 ms | Change | Budget allowance |
| --- | ---: | ---: | ---: | ---: |
| optimalLineupDetail: 12 rosters | 3.745 | 3.731 | -0.4% | 6.056 |
| simulateTrade: league pool rebuild | 51.110 | 44.890 | -12.2% | 70.999 |
| weekPpgs: cache hit | 0.486 | 0.538 | +10.7% | 1.272 |
| missedGameCost: cache hit | 0.824 | 0.806 | -2.2% | 1.948 |
| rosterConstruction | 3.645 | 3.896 | +6.9% | 7.832 |
| liveEvidence+leagueSummary | 11.272 | 10.742 | -4.7% | 17.908 |
| teamImpact.pieces | 0.290 | 0.318 | +9.7% | 0.607 |
| asset-lifecycle build (12 teams) | 0.920 | 0.823 | -10.5% | 2.840 |
| asset-lifecycle build (populated fixture) | 41.793 | 40.557 | -3.0% | 85.586 |
| dynastyIntelligence.tradeActionBrief | 3.273 | 3.580 | +9.4% | 7.546 |
| dynastyIntelligence.tradeActionBrief rebuild | 2.904 | 2.235 | -23.0% | 6.808 |

All 11 workloads are within their regression caps. Budgets are `after <= before * maxRatio + slackMs`; core Vault 4.4 gains keep a `1.35x` cap (plus a small absolute floor for VM timer jitter), other engines `1.5x–1.6x`, and 4.4.1 engine enrichment `2.0x`. Microbenchmark slack is 0.1–0.3ms; larger workloads get 1–2ms of jitter slack. Sub-millisecond results are total time for 200–300 cached iterations, so absolute differences are timer noise; the O(1) cache behavior is separately asserted.

## Verified 4.4 improvements preserved

- Fixed-`asOf` lifecycle cache over 200 calls: 1 build, 199 hits, cache size 1 (unchanged from 4.4); varying `asOf`: 200 builds, 200 entries (isolation preserved). Fixed-asOf total time 4.16ms vs 4.92ms for varying in this run.
- Post-warm-up heap: retained growth 0.00MB (peak 17.97MB, post-GC 9.90MB); baseline peak 17.7–17.8MB. Budget checker enforces retained ≤ 8MB and post-GC/peak within 12MB of baseline.
- Lineup/trade simulation caches are exercised by `optimalLineupDetail` and `simulateTrade` workloads and remain within `1.35x` of the frozen 4.4 baseline.

## Long-running browser session

`node scripts/check-long-session-441.cjs chromium --out docs/audit/vault441/browser-441.json` uses deterministic local routes (no real league or external API) on `trade_database.html` and `status.html`:

- 118 sustained interactions across 12 filter/archive cycles and 4 cross-page navigation cycles (repeated filters, archive searches, team-size toggles, diagnostics panels, reload/navigation).
- p95 115ms, max 195ms; DOM max 1,478 nodes; rendered text bounded; zero page errors; 0 unbounded request growth.
- Chromium heap (with `--js-flags=--expose-gc` and `--enable-precise-memory-info`): 8.05MB start → 16.38MB end, growth 8.33MB from minimum (budget ≤ 24MB). WebKit lacks `performance.memory`; the harness records `heapSupported:false` and enforces DOM/latency/error budgets there.
- Hosted `browser-smoke.yml` now runs the same harness in Chromium and (on workflow dispatch) WebKit. Local WebKit and hosted WebKit are recorded in the release handoff.

## Production web vitals

`scripts/collect-web-vitals-441.cjs` collects TTFB, FCP, LCP, CLS, event-timing INP proxy, long tasks, DOM load timing and transfer size from `https://jacobpalmer60-coder.github.io/vault/` in Chromium where the PerformanceObserver entry type is supported. The saved artifact (`docs/audit/vault441/web-vitals.json`) is collected from live production Pages on 2026-12-25T02:00:13Z in Chromium 161.0.8219.4 at 1365×900 and budget-checked by `check-performance-budget-441.js` (TTFB ≤ 2000ms, FCP ≤ 3000ms, LCP ≤ 4000ms, CLS ≤ 0.25, INP ≤ 500ms):

| Production metric | Measured | Budget |
| --- | ---: | ---: |
| TTFB | 90.6 ms | 2000 ms |
| FCP | 372 ms | 3000 ms |
| LCP | 372 ms | 4000 ms |
| CLS | 0.018 (1 shift) | 0.25 |
| INP proxy (p98 event duration) | none ≥16ms observed (event supported, 0 qualifying events) | 500 ms |
| Long tasks | 0 (0 ms) | — |
| DOMContentLoaded / load | 357.4 / 431.9 ms | — |
| Resources / transfer | 8 requests / 266.1 KB | — |

The production page carried the deployed 4.4.1 asset stamps (`vault-core.js?v=96f11828`, `vault-contracts.js?v=41e0aafe`, `dynasty-intelligence.js?v=a0f81d06`, `asset-lifecycle.js?v=028f9873`).
