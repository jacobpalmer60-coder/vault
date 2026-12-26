# Architecture audit

Audit step: 4 · Production `main` `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` · Candidate PR #90 `01e3824c7cb5633fae63fec98a3087e74e755a87` · Machine evidence: `probes/results/step4-architecture-main.json` (probe `probes/step4-architecture-probe.cjs`, run 2026-12-26, Node v24.22.1); existing inventory regenerated read-only from `scripts/audit-vault46-architecture.js` (`docs/audit/vault46/architecture-inventory.json`, restored in the worktree afterwards); `docs/audit/vault46/architecture-audit.md`; Step 1–2 `AUDIT_REGISTER.md`.

## 1. System shape

| Layer | Components | Size / notes |
|---|---|---|
| Static site (GitHub Pages, plain scripts, no build step) | 23 HTML pages on main (PR #90 adds `transition.html` → 24); 45 root JS files; `vault.css`; 2 Web Workers (`vault-calculation-worker.js`, `vault-archive-search-worker.js`); service worker `vault-sw.js`; manifest, robots, sitemap | No bundler, no npm runtime dependencies (`package.json` only pins browser-test tooling: Playwright, Puppeteer-core, axe-core). Script cache-busting via `?v=<hash>` verified by `check-site-assets.js`. |
| Shared browser core | `vault-core.js` | **9,118 lines, 638,689 raw bytes / 206,079 gzip bytes, ~305 object method definitions**, 799 internal `Vault.` references. Owns pricing/grading, league loading, Sleeper fetch/cache, formatting, glossary, popups, state persistence, rendering helpers. |
| Domain engines | `strategy-core.js` (1,294 lines), `strategy-optimizer.js` (2,292), `strategy-engine.js` (thin facade, 1.27 KB gzip), `strategy-evidence-ui.js`, `strategy-ui.js`, `dynasty-intelligence.js` (1,972), `asset-lifecycle.js` (3,296), `coach.js` (2,080), `market-data.js`, `market.js`, `player-card.js`, `trade-outcomes.js`, `trade-policy.js`, `trade-evidence.js`, `trade-context.js`, `team-impact.js`, `league-intelligence.js`, `package-pricing.js`, `draft-center.js`, `draft-rules.js`, `activity.js`, `activity-model.js`, `timeline.js`, `season-report.js`, `roster-plan.js`, `manager-audit.js`, `negotiation.js`, `share-image.js`, `vault-nav.js`, `vault-public-data.js`, analytics/performance helpers | Vault 4.6 split strategy code: 7 evidence-only pages load `strategy-core.js + strategy-evidence-ui.js` (34.6 KB gzip); only `trade.html` loads optimizer + `strategy-ui.js` (96.8 KB gzip across 5 strategy files). |
| Cloudflare Workers + D1 | 7 workers: `control-audit`, `public-data`, `calculator-research`, `research-matcher`, `roster-audit-verdict` + private OIDC coordinators `historical-registry` (Vault repo) and `calculator-archive` (Vault Values repo); SQL schemas in `worker/*/` | Deployed manually/separately; no worker deploy workflow or `wrangler.toml` in repo (only `wrangler.example.toml` for calculator-research). |
| Ingestion / publication | 18 GitHub Actions workflows (see `INFRASTRUCTURE_AUDIT.md`); 197 scripts in `scripts/`, 25 in `scripts/market-history/`; release assets `sleeper-trades`, `sleeper-trades-backup`, `data-history`, weekly sealed `league-pull-*`, `league-repair-plan-sealed` | Crawler single-flight, 795 calls/min ceiling; heavy repricing 6-hourly; daily update; weekly market history; research/benchmark workflows. |
| Data / research artifacts | 113 JSON data files (+ history/weekly/market dirs), checked-in receipts; raw trades and sealed league pulls only on releases | Detailed in `DATA_LINEAGE.md`; 3.6 MB grade-values-history, 32 MB history, 27 MB market-history, 12 MB weekly in git. |

## 2. Page load matrix (static payload)

Summed per-script gzip bytes (equivalent to separate-file transfer with gzip, before headers; each page also
loads data JSON at runtime). Source: `step4-architecture-main.json.pageMatrix`.

| Page | `<script src>` count | JS gzip (sum, KB) | Raw JS (KB) | Inline blocks | Notes |
|---|---:|---:|---:|---:|---|
| index.html | 2 | 202 | 625 | 2 | core + nav only |
| trade.html | **29** | **512** | 1,691 | 2 | heaviest; strategy optimizer/UI, context, worker, lifecycle, market, coach, research, archive, stress, evidence, package |
| team-analyzer.html | 12 | 372 | 1,204 | 1 | lifecycle/strategy evidence/roster plan |
| managers.html | 12 | 364 | 1,182 | 1 | lifecycle loaded dynamically (async) |
| trade_grades.html | 11 | 341 | 1,088 | 1 | lifecycle dynamic |
| today.html | 9 | 294 | 927 | 1 | |
| compare.html / draft.html / market.html | 8 | 291 / 305 / 290 | 925 / 1,000 / 913 | 1 | strategy evidence modules |
| player_rankings.html | 7 | 286 | 904 | 1 | |
| trade_database.html / trade_lab.html / weekly_recap.html | 6 | 256 / 259 / 268 | 787 / 795 / 826 | 1 | trade_database starts archive worker |
| activity/app/grade/league_history/playoffs/status | 4 | 220–251 | 680–774 | 0–1 | |
| how_we_grade/patch_notes/proof | 2 | 216 | 669 | 1 | core + nav only |
| offline.html | 0 | 0 | 0 | 1 | static fallback page |

Every page except `offline.html` loads `vault-core.js` (206 KB gzip) and `vault-nav.js`; base cost is ~202–216 KB
gzip of JS. Ten pages exceed 280 KB gzip; `trade.html` exceeds 500 KB gzip. Dynamic loaders
(`asset-lifecycle.js` in managers/trade_grades/draft-center; Web Workers; analytics/Turnstile scripts) are
not in the static count.

## 3. Duplication, coupling and ownership

- **Vault 4.6 reduced optimizer duplication:** `optimizeTrades` and `createOptimizerJob` are thin wrappers
  over one `createOptimizerSearch` core; `strategy-engine.js` is a 3.6 KB facade with two helpers; the
  evidence path is shared by 7 pages. This confirms the positive part of the Vault 4.6 inventory.
- **Monolithic core remains the main coupling hub:** `vault-core.js` is 9,118 lines / 639 KB with ~305
  method definitions spanning unrelated concerns (trade math, grade buckets, glossary, popup DOM, fetch
  caching, storage, schedule grids, etc.). Other root files reference `Vault.` 117× (`player-card.js`),
  111× (`coach.js`), 66× (`negotiation.js`), and every page loads it before anything else. Any change to
  core can affect all 23 pages; unit boundaries are absent (one VM/global object).
- **Duplicate fetch/caching implementations (unresolved):** `market-data.js` (2–3 fetch sites),
  `player-card.js` (4), `vault-public-data.js` (4 + Cache API helpers), `market.js` (2), `vault-core.js`
  (6), `coach.js`, `draft-center.js`, `vault-nav.js`, `vault-sw.js`, `trade-archive-client.js`,
  `calculator-research.js`, `season-report.js` each implement their own fetch/catch/cache logic. The Vault
  4.6 inventory lists this as unresolved; Step 5 measures actual request counts and payloads.
- **Two separate research surfaces remain:** `trade_lab.html` (market/strategy research) and
  `trade_database.html` (archive search) are deliberately not merged (owner decision in 4.6 docs). Both
  load shared worker/core code; no duplicate math proven there, but users get two overlapping "research"
  destinations (product finding to verify in Step 5).
- **Independent verdict models coexist:** `coach.js` keeps its own verdict model and does not consume
  Strategy Lab provisional weights (`docs/ROADMAP.md`); `trade-policy.js` receiver decision and
  `vault-core.js` grading/`market-data.js` premium are distinct layers. Label conflicts (e.g., "market
  value" vs "grade value", "paid" vs "premium") are recorded in `MARKET_PREMIUM_AUDIT.md` §5 and Step 2
  register A04/A06/M08.
- **Top-level function-name duplicates across root JS are minimal** (only `render` in
  activity/draft-center/timeline and `build` in activity-model/draft-rules — separate IIFE scopes, not a
  collision). Method/IIFE duplication is better captured by the Step 1–2 ownership table and the Vault 4.6
  inventory; this probe did not find new duplicate engine functions.
- **No real CommonJS require cycles:** stripped-of-comments graph has 125 nodes, 250 `require()` edges,
  **0 cycles**. (Initial regex flagged `strategy-core.js`/`strategy-optimizer.js` self-loops because of
  usage comments; corrected in probe, rerun confirms 0.)
- **Data/build single-source where it matters:** `scripts/lib-market.js` loads `vault-core.js` in a VM and
  both `snapshot-market.js` and `summarize-sleeper-trades.js` share one `summarize()` implementation;
  `market-data.js` low-level math is shared with `scripts/build-grade-values.js` via VM, avoiding a
  second premium implementation (the premium defect is in the shared methodology, not a divergent copy).

## 4. Dead, obsolete and unreferenced code

- **No root JS file is unreferenced:** all 45 root JS files are referenced by at least one HTML page or
  by a JS dynamic loader/worker/service worker (`asset-lifecycle.js` loaded dynamically in managers,
  trade_grades, draft-center; `vault-calculation-worker.js` and `vault-archive-search-worker.js` loaded
  via `new Worker`; `vault-sw.js` registered from `vault-nav.js`/`index.html`; `tailwind.config.js` for
  the CSS pipeline config).
- **20 scripts are not referenced by any workflow, package script, other script or page** (probe
  `unreferenced.scriptsNotReferencedInWorkflowsOtherScriptsOrHtml`): `audit-local-roster-timeline.cjs`,
  `audit-price-need-duration.cjs`, `audit-season-sensitivity.cjs`, `benchmark-441-compare.cjs`,
  `benchmark-rebuild-horizon.js`, `check-asof-pick-pricing.cjs`, `check-price-need-duration.js`,
  `check-roster-evidence.js`, `check-value-research-summary.js`, `collect-web-vitals-441.cjs`,
  `diagnose-value-aggregates.js`, `dynasty-evidence-audit.js`, `dynasty-strategy-research.js`,
  `fetch-nfl-draft-years.js`, `lib-strategy-production.js`, `research-asset-lifecycle.js`,
  `review-historical-prices.cjs`, `strategic-prices.cjs`, `trade-archive-bridge.cjs`,
  `validate-dynasty-live.js`. Some are manual one-off research/benchmark generators (evidence of
  un-reproducible manual receipts, e.g., `dynasty-evidence-audit.js` writes the audit receipt that now
  fails its check — see S3-03); others may be genuinely obsolete or superseded. None is wired to CI or a
  package script.
- **44 of 136 `check-*`/`audit-*`/`validate-*`/`benchmark-*` scripts are not referenced in any workflow.**
  `check-site.yml` itself runs 70 run steps / 76 `node scripts/...` invocations (Vault 4.6 + foundation
  checks). Several valuable checks are manual-only (`check-trade-decision-policy.js`,
  `check-trade-stress.js`, `check-rookie-summary.js`, `validate-asset-lifecycle.js`, etc.), so CI is
  narrower than the test inventory.
- **Stale/obsolete artifacts:** `data/market-history/trade-lab.json` (2,153,861 trades, 2026-10-27)
  superseded in practice by `trade-lab-current.json` (8.25M, hourlyish) but still present and used by a
  health flag; `docs/asset-lifecycle.md` stale numbers; `dynasty-intelligence-audit.json` stale
  (S3-03). A `market-reprice-shadow.yml` workflow has `push` trigger on
  `chatgpt/vault-market-pipeline-recovery-20261124`, an old experimental branch (no main trigger).
- **Unmerged fixes:** see `BRANCH_RECONCILIATION_REGISTER.json` (66 unmerged + 17 patch-equivalent of 109
  remote branches). Only two unmerged branches have a small, current, potentially useful delta:
  `feature/crawler-lifecycle-readiness` (3 commits, 8 files, synthetic checker passes, needs private DB
  tests) and `fix/reader-dispatch-clock` (1 commit, 2 files, 1,150 behind main; compare before reuse).
  `docs/vault-5-master-plan` is a single docs-only commit superseded by PR #90. PR #90 (`01e3824c`, also
  `freebuff/722f...`) is the Vault 5 candidate (18 commits ahead of merge base, 111 changed files, 163
  differing files vs main) and is not merged. 102 other branches are merged (26), patch-equivalent (17,
  obsolete copies), or old snapshots behind main (59); details per branch in the register.

## 5. Oversized modules

Files over 1,000 lines (`inventory.oversizedOver1000Lines`): `vault-core.js` 9,118; `trade.html` 4,014;
`asset-lifecycle.js` 3,296; `strategy-optimizer.js` 2,292; `coach.js` 2,080; `dynasty-intelligence.js`
1,972; `scripts/validate-asset-lifecycle.js` 1,476; `strategy-core.js` 1,294; `trade_database.html` 1,084;
plus >1,000-line `trade_grades.html`, `app.html`, `managers.html`, `trade_lab.html`, `compare.html`,
`scripts/check-dynasty-intelligence.js` (925), `scripts/check-asset-lifecycle.js` (911),
`scripts/check-vault46-browser.cjs` (371) etc. Five files exceed 2,000 lines (`vault-core.js`,
`trade.html`, `asset-lifecycle.js`, `strategy-optimizer.js`, `coach.js`). `vault-core.js` gzip is 206 KB
of the ~216 KB base payload; `asset-lifecycle.js` 72 KB gzip, `strategy-optimizer.js` 46 KB,
`dynasty-intelligence.js` 44 KB, `coach.js` 49 KB.

## 6. Error handling and asynchronous state

- **Fetch/cache helpers:** `Vault.publicDataResponse` uses `cache:'no-cache'` + 20 s `AbortSignal.timeout`;
  `Vault.sleeperJson` coalesces in-flight requests by `url + keepMinutes`, validates Cache API entries by
  `x-saved` age and JSON parse, stores in `vault-sleeper-v1`, deletes in-flight entry in `finally`, and
  parses separately per caller so one consumer cannot mutate another's data (a deliberate anti-race fix).
  `vault-public-data.js` has timeout fallback for browsers without `AbortSignal.timeout`, pauses the Worker
  for 60 s after an edge failure, checks public-manifest hashes for cached content, and validates shapes
  of cached files. These are sound patterns.
- **Swallowed errors are common:** 21 empty/`catch{}` sites in `vault-core.js`, 12 in `strategy-ui.js`, 12
  in `strategy-core.js`, 10 each in `vault-public-data.js` and `vault-nav.js`, 7 in
  `calculator-research.js`, 5 in `trade-archive-client.js`/`draft-center.js`, 4 in `vault-performance.js`.
  Many are intentional cache/degrade paths, but they make missing data indistinguishable from valid empty
  states unless the UI checks explicitly (Step 5 tests populated/empty/error states).
- **Market load race handling:** `marketLoadKey` = `league_id / sheet / _tradeEpoch`; `current()` closure
  ensures stale promise completions do not overwrite a newer league/sheet read. `Market.data` is memory
  only; a refresh increments `_tradeEpoch` (and pages re-fetch). `marketAdjCache`/peer cache are memory
  maps keyed by name; no eviction, bounded by player count.
- **Global state:** `localStorage` keys for league id/user/team, scenarios (capped at 200), watchlist,
  trade-context, public offline keys, plus a device public-data fallback. Schema version suffixes exist
  (`vault_trade_scenarios_v1_<league>`, `vault_public_last_good_v2`, `vault-research-content-v1`), but old
  keys are not cleaned on upgrade; no quota handling beyond try/catch. Step 5 checks saved-state behavior.

## 7. Architecture findings (this step)

| ID | Severity | Class | Finding | Acceptance / follow-up |
|---|---|---|---|---|
| AR-01 | P2 | confirmed | `vault-core.js` is a 9,118-line / 305-method monolith loaded by 22/23 pages (206 KB gzip); high coupling (all pages depend on it; 799 internal `Vault.` refs, up to 117 external refs per module) and no module boundary inside it. | Track ownership; split only with parity tests; not changed in audit. |
| AR-02 | P2 | confirmed | Heavy/duplicated page payload and script graph: `trade.html` loads 29 scripts (512 KB gzip summed, 1.69 MB raw); team-analyzer/managers 12 scripts (~370 KB gzip). 10 pages >280 KB gzip JS before data. | Keep optimizer/UI on trade.html only (already true); batch/trim optional modules; measure real transfer in Step 5. |
| AR-03 | P2 | confirmed | Repeated fetch/cache implementations across `market-data.js`, `player-card.js`, `vault-public-data.js`, `market.js`, `vault-core.js`, `coach.js`, etc. remain; Vault 4.6 inventory lists dedupe as unresolved. | Consolidate or document per-layer cache; measure duplicate requests (Step 5). |
| AR-04 | P3 | confirmed | Dead/unwired verification: 44 of 136 check/audit scripts not referenced by any workflow; 20 scripts unreferenced by workflows/scripts/pages; some are manual receipt producers (`research-asset-lifecycle.js`, `dynasty-evidence-audit.js`, `dynasty-strategy-research.js`). | Wire critical checks into `check-site.yml`; archive/remove obsolete scripts with owner; make receipt generators runnable/dated. |
| AR-05 | P3 | confirmed | Unmerged small fixes and stale triggers: `fix/reader-dispatch-clock` (1 commit, 2 files, 1,150 behind), `feature/crawler-lifecycle-readiness` (3 commits, synthetic pass), `market-reprice-shadow.yml` push trigger on obsolete `chatgpt/...` branch. | Review crawler branch with private tests; decide reader-clock fix; repoint/remove dead trigger. |
| AR-06 | P3 | confirmed | Boundary conflicts remain between independent models (Coach vs Strategy Lab weights; current grade table vs historical `market:false`; `marketPaid` vs `marketPremium` labels; median conventions). | Keep documented ownership matrix; add label tests; see `MARKET_PREMIUM_AUDIT.md` and Step 2 register. |
| AR-07 | P3 | pass | No CommonJS require cycles (0 in 125-node/250-edge graph); all root JS referenced; Vault 4.6 strategy split removed duplicate optimizer implementation; single shared `summarize`/market math via VM. | Preserve; recheck on Vault 5 candidate in Step 5. |

## 8. Deferred

- Runtime architecture of PR #90's 24th page (`transition.html`, `commissioner-transition.js`) is audited
  in Step 5; this document reports main plus branch register.
- Cloudflare deployment source/config parity, D1 live schemas and scheduled trigger definitions are not
  in the repository (see `SECURITY_AUDIT.md`/`INFRASTRUCTURE_AUDIT.md`); cannot verify live worker code.
- Production field performance (LCP/INP/CLS, CDN cache hit, real device) is not measurable here; Step 5
  provides local lab measurements only (`PERFORMANCE_BASELINE.json`).
