# Vault 5.0 infrastructure, workflow, worker and atomic-publication workstream

Date: 2026-12-31 UTC. Scope: confirmed Step 4/5 infrastructure findings only. No deployment, schedule, API-ceiling, pricing, grading or Vault Values change was made. No hosted CI or live Worker run was available in this environment.

## Changes

| Finding | Change | Files |
|---|---|---|
| S4-10 / INF-01 missing job timeouts | `update-data.yml` update job `timeout-minutes: 20`; `provider-benchmark.yml` compare job `timeout-minutes: 10`. Schedules, concurrency, permissions and step order unchanged. | `.github/workflows/update-data.yml`, `.github/workflows/provider-benchmark.yml` |
| S4-05 / INF-07 dead archived-branch push trigger | Removed `push` trigger for `chatgpt/vault-market-pipeline-recovery-20261124` from the shadow workflow; manual dispatch remains. | `.github/workflows/market-reprice-shadow.yml` |
| INF-03 / S4-12 single-copy KTC release asset | `update-data.yml` now uploads a weekday copy `ktc-trades-<Day>.json.gz` before the primary, matching the seven-day value-history fallback. | `.github/workflows/update-data.yml` |
| S4-07 roster-audit Worker hardening | Production origin only by default; `http://localhost:5191` requires Worker variable `ALLOW_LOCAL_ORIGIN=1`. Added a 16 KiB body cap (declared `content-length` and streamed bodies), strict JSON/field/asset validation, duplicate-asset rejection within and across sides, boolean settings, bounded/expired memo cleanup, no-store headers, missing `RA_KEY` returns `{unavailable:true,status:503}` without an upstream call, upstream non-OK/non-JSON/network failures are not memoized. | `worker/roster-audit-verdict.js` |
| S4-07 / CP-08 public-data Worker boundaries | Explicit `405` for non-GET with `Allow: GET`, `OPTIONS` preflight handling, fixed-route and no-query validation, explicit cache-unavailable `503`, correct unknown-age handling (missing/empty `X-Vault-Fetched-At` is never treated as timestamp 0), `waitUntil` fallback, `nosniff`; fixed allow-list, 60 s backoff, 24 h stale fallback and 304 renewal semantics preserved. | `worker/public-data/index.mjs` |
| S4-14 / INF-10 atomic publication | `lib-atomic-write.cjs` best-effort fsyncs the parent directory after rename. `crawl-sleeper-trades.js` serializes/compresses season documents before touching disk and writes seasons, state and `crawl-stats.json` through temp file + fsync + rename with failure cleanup. Test paths are optional arguments; production call sites are unchanged. | `scripts/lib-atomic-write.cjs`, `scripts/crawl-sleeper-trades.js` |
| AR-04 critical CI coverage | `vault50-analysis` timeout raised 6 -> 10 minutes and steps added for `check-phase0-corrections.js`, `check-vault50-allocation-symmetry.js`, `check-vault50-math-reference.js`, `check-data-integrity.js`, `check-worker-validation.cjs`, `check-atomic-publication.cjs`. | `.github/workflows/check-site.yml`, `scripts/check-workflow-security-441.js` |
| Workflow integrity assertions | Security check now requires explicit job timeouts, the removed dead trigger, the single-copy weekday fallback context and the six new CI checks without weakening existing checks. | `scripts/check-workflow-security-441.js` |

## Verification run locally

- `node scripts/check-worker-validation.cjs` — 18 groups pass (roster Worker: valid sanitized forwarding, memoization, origin policy, env-gated localhost, OPTIONS/POST-only, malformed/duplicate/oversized fields, 16 KiB declared and streamed caps, missing key, 429/no-failure-cache, network failure, non-JSON upstream; public-data: fixed paths, foreign origin, fresh hit, method/query/key rejection, stale fallback/backoff, 304 renewal, non-JSON rejection).
- `node scripts/check-atomic-publication.cjs` — 4 groups pass (atomic replace and temp cleanup, failure preserves old file, season/state/stats atomic writes, run-history prepending and totals deltas).
- `node scripts/check-workflow-security-441.js` — 699 assertions pass (59 pinned action uses, 18 workflows).
- Existing checks: `check-production-resilience-441.js` 83 assertions, `check-crawl-guard.cjs`, `check-unified-sleeper.js`, `check-sleeper-paced-reader.cjs`, `check-archive-release.cjs`, `check-daily-history-recovery.cjs` all pass.
- Syntax checks pass for all changed JS/CJS files and ESM `worker/public-data/index.mjs`.
- Not run: hosted GitHub Actions/Pages, live Cloudflare Worker/Miniflare, real release upload/rollback, production RUM/CrUX.

## Representative local baseline

Receipt: `docs/audit/vault50/performance-v50.json` (schema `vault50-performance-baseline-v1`). These are synthetic/local Node v24.22.1 measurements, not production field data. Rerun `node scripts/benchmark-vault50-performance.cjs` after refactors for equivalent workloads.

| Workload | Baseline |
|---|---:|
| `loadVault()` VM load (7 runs, median) | 3.53 ms (min 2.87, max 4.23); ~2.85 MiB retained heap delta (earlier run 4.58 ms) |
| `fairnessBucket` (200k iterations) | 2,888,432 ops/s |
| `gradeValue` empty table (200k iterations) | 1,238,156 ops/s |
| 11 core feed JSONs | 11,280,015 raw bytes / 1,699,355 gzip bytes; 139.9 ms sequential parse (earlier run 111.7 ms) |
| `vault-core.js` | 640,140 raw bytes / 206,168 gzip bytes |
| `trade.html` script payload | 29 scripts, 1,909,163 raw / 568,130 summed gzip bytes |
| `team-analyzer.html` / `managers.html` | 12 scripts each; 414,229 / 406,070 summed gzip bytes |
| Optimizer fixture (8 teams x 11 players + 2 picks, 120 evaluations / 250 ms) | 193.22 ms median; 120 evaluations; 15 alternatives; recommendation `trade`; no global-optimality claim (earlier run 180.06 ms) |
| Fetch/cache inventory (45 root JS files) | 28 direct `fetch(` calls in 12 files; 21 `Vault.sleeperJson`, 10 `Vault.publicDataResponse`, 6 `caches.open` |

## Local after-rerun comparison

`node scripts/benchmark-vault50-performance.cjs` was rerun after the Stage 6A/6D edits (2026-12-31, synthetic Node v24.22.1 only, not field performance):

| Workload | Before rerun | After rerun |
|---|---:|---:|
| Optimizer fixture median | 193.22 ms | 174.96 ms |
| 11 core feed sequential parse | 139.90 ms | 117.49 ms |
| `loadVault()` median | 3.53 ms | 5.78 ms (single-run variance; earlier 4.58 ms) |
| `trade.html` summed gzip | 568,130 B (29 scripts) | 568,699 B (29 scripts; +569 B) |
| `vault-core.js` gzip | 206,168 B | 206,511 B (+343 B) |

These are local synthetic timing runs with run-to-run noise, not a speedup claim. No payload or fetch-cache refactor was performed; the added bytes come from the correctness guards and UI metadata.

## Remaining issues

- Fetch/cache duplication (CP-01 / S4-03) is measured but not refactored in this workstream: direct fetch sites remain in `vault-core.js` (6), `vault-public-data.js` (4), `market-data.js` (3), `calculator-research.js` (2), `draft-center.js` (2), `market.js` (2), `player-card.js` (2), `vault-nav.js` (2), `vault-sw.js` (2), `coach.js`, `season-report.js`, `trade-archive-client.js` (1 each).
- `vault-core.js` remains a 640 KB raw monolith loaded by all pages; `trade.html` still loads 29 scripts. No module split was attempted here.
- Worker deployment parity, live D1/Cloudflare state, rollback, release-asset upload behavior and hosted CI are unverified without owner access or deployment.
- Runner heap headroom near the 6,144 MB reprice / 5,632 MB crawl limits was not tested live.
- `check-site.yml` references six new scripts from parallel workstreams; all exist locally and their checks pass, but hosted CI has not run.
