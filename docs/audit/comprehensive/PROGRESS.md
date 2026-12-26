# Audit progress

Last updated: 2026-12-26 UTC (audit-document work complete for Steps 3–5 available scope).
Branch: `audit/comprehensive-system-baseline` (pushed to `origin`).
Auditor: Freebuff. Baseline SHAs: main `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` (local `main` stale at `6a5b891b`, never used), PR #90 `01e3824c7cb5633fae63fec98a3087e74e755a87`, base27 `27bd9afde0f056b4d6715f3560763f44b4d65b55`, crawler branch `3d06c9f5`, Vault Values `dcaba1c4e2053238bb23485df8ac265b25505e18` (inaccessible). Read-only worktrees live under `.audit-tmp/` (untracked; never committed).

## Milestone status

| Step | Status | Commit | Artifacts |
|---|---|---|---|
| Prior Step 1–2 baseline (Codex, preserved) | complete | `f1779446` (branch base as received) | `AUDIT_REGISTER.md`, `AUDIT_PLAN.md`, `ANALYTICAL_FINDINGS.json`, `ANALYTICAL_REGISTRY.json`, `BASELINE.json`, `MATHEMATICAL_AUDIT.md`, `FORMULA_REGISTRY.json`, `SYSTEM_INVENTORY.md`, `DEPENDENCY_MAP.md`, `TEST_ORACLE_AUDIT.md`, `CROSS_ENGINE_PARITY.md`, `PRIORITIZED_CORRECTIONS.md`, `INDEPENDENT_VALIDATION.json` (`pins,node,results,historical`), `independent-math.cjs`, `HANDOFF.txt` (Step 1 text preserved below new handoff) |
| Step 3 — data integrity & historical research | complete for available scope; Vault Values/private archives deferred | `6d8602e8` (pushed) | 8 deliverables + 4 probes + 3 result JSONs; register rows S3-01..S3-19 |
| Step 4 — architecture, security & infrastructure | complete for available scope; production/Cloudflare parity deferred | `d41d13ad` (pushed) | 4 MD deliverables + `BRANCH_RECONCILIATION_REGISTER.json` + 2 probes + result JSON; register rows S4-01..S4-17 |
| Step 5 — product, functionality, visual, accessibility, performance | complete for available scope; deep forms/WebKit/field metrics deferred | `daa89ab3` (pushed) | 3 MD deliverables + 2 JSON deliverables + 36 screenshots + 3 probes + 10 result files/logs; register rows S5-01..S5-16 |
| Overall — validation, master register, plan, progress, handoff | complete (this commit) | see `git log` after commit | `MASTER_DEFECT_REGISTER.json` (77 rows), `INDEPENDENT_VALIDATION.json` extended (`auditSteps3to5` added; prior keys preserved), `PRIORITIZED_CORRECTION_PLAN.md`, `PROGRESS.md`, `HANDOFF.txt` |

## Deliverable checklist (required paths under `docs/audit/comprehensive/`)

- Step 3: `DATA_LINEAGE.md` ✓ · `DATA_SOURCE_REGISTRY.json` ✓ · `DATA_INTEGRITY_AUDIT.md` ✓ · `HISTORICAL_RESEARCH_AUDIT.md` ✓ · `RESEARCH_CLAIM_REGISTER.json` ✓ · `MARKET_PREMIUM_AUDIT.md` ✓ · `VAULT_VALUES_DATA_AUDIT.md` ✓ · `INGESTION_RELIABILITY_AUDIT.md` ✓
- Step 4: `ARCHITECTURE_AUDIT.md` ✓ · `SECURITY_AUDIT.md` ✓ · `INFRASTRUCTURE_AUDIT.md` ✓ · `CACHE_AND_PERFORMANCE_AUDIT.md` ✓ · `BRANCH_RECONCILIATION_REGISTER.json` ✓
- Step 5: `PRODUCT_AUDIT.md` ✓ · `PAGE_FUNCTIONALITY_MATRIX.json` ✓ · `VISUAL_AUDIT.md` ✓ · `ACCESSIBILITY_AUDIT.md` ✓ · `PERFORMANCE_BASELINE.json` ✓
- Overall: `INDEPENDENT_VALIDATION.json` ✓ (extended) · `MASTER_DEFECT_REGISTER.json` ✓ · `PRIORITIZED_CORRECTION_PLAN.md` ✓ · `PROGRESS.md` ✓ · `HANDOFF.txt` ✓ (updated)
- Existing: `AUDIT_REGISTER.md` appended (Step 3, 4, 5 sections; prior content untouched) ✓ · `AUDIT_PLAN.md` appended execution records ✓
- Supporting: `probes/*.cjs` (premium-probe, premium-impact-probe, step3-integrity-probe, lifecycle-probe, step4-architecture-probe, branch-reconciliation-probe, step5-browser-probe, step5-lifecycle-probe, step5-build-artifacts, step5-build-overall) · `probes/results/*` (step3/4/5 JSON + acceptance logs) · `screenshots/` (36 PNG, 2.6 MB)

## What was accomplished (high-signal results)

- **Step 3:** traced +562.5% DeVito premium to an 11-comp lower-median pool with broad-fallback after same-TEP 7/2/2 <10 and a single KTC comp moving the median index; downstream grade 2,981.25 makes Fair vs 2027 3rd (vs KTC Unfair 144.27%); reproduced comparables (36,038 rows; 80.3%/72.2% agreement; MAE 15.73/28.63 pp), full-study census (616,652/6,079,976 qualified = 10.14%, non-random; 61.09% valid unpriced; player-only 29.63% vs mixed 6.93%), team outcomes (511/273; −3.727/−8.612 PPG), Gold lifecycle identities (529=491+38; residual 0; 38 approximate excluded), crawl totals and manifest/identifier drift; found stale dynasty receipt breaking main check; 34/54 asset-lifecycle hash mismatches; KTC/recent duplicates; 31-day capped recent files; Vault Values deferred VV-01..11; crawler synthetic checks passed and unmerged branch checker PASS.
- **Step 4:** 23 pages/45 root JS/197 scripts/18 workflows; `vault-core.js` 9,118 lines/206 KB gzip loaded by 22/23 pages; trade.html 29 scripts/512 KB gzip; 0 require cycles; 44/136 checks unwired; branch register 109 remote branches (26 merged/66 unmerged/17 patch-equivalent; PR90 review-only); workflow security check 639 assertions/57 SHA-pinned actions; missing timeouts on `update-data`/`provider-benchmark`; 1,242 scheduled runs/month, worst-case 113,730 min/month; 7 workers reviewed (prepared SQL, strict OIDC; roster-audit localhost origin/no body cap; no worker deploy config/tests); cache layers mapped (content-hash public cache, Worker/device 24 h stale, SW shell-only); Node lab core load 2.79 ms, 11 feeds 8.64 MB/1.38 MB gzip in 123 ms.
- **Step 5:** Playwright Chromium 161 lab (local VM sysroot libraries/fonts) on main (23 pages) and PR #90 (24 pages): 0 horizontal overflow at 320–1920 (132/137 loads); populated League of Gold at 390/1280: 0 page errors, 0 loading leftovers, 0 broken internal `.html` links; request/transfer/DCL/load/heap baseline (main 23-page crawl 905–906 req, 24.0–24.8 MB summed gzip; median load 114–139 ms; max heap 166 MB; compare 3,078 KB; trade_grades 102 req); states (unavailable/incomplete/invalid league → silent onboarding, no errors); **A01 resolved as test-harness defect** (main 89/89; PR #90 times out because harness opens removed `#lifecycleBranchingBenchmark` and then would read the new live explorer via unscoped selector; archived Skat Pack receipt passes all 4 assertions unchanged when correctly opened on PR #90: 9,641 chars, 5/5 names, 3 packages, 23 evidence, 11 unresolved); axe-core (main 1 serious `scrollable-region-focusable` on team-analyzer; PR #90 adds transition `#ctBaselineTable` + 4 `target-size` nodes on team-analyzer; contrast incomplete 259 nodes/18 pages main, 284/19 PR #90); keyboard 22-stop probes (skip link first, no traps/offscreen, team-switcher focus indicator heuristic missing on 8/8 league pages); 2,189 text leaves <12 px; 579 controls <24 px and 1,474 <44 px across viewports; transition page shows raw numeric owner IDs; 36 screenshots captured, 15 inspected manually.

## Failed checks (observed)

- `check-dynasty-intelligence.js` on main → exit 1 (`1201 !== 1202`, stale receipt; S3-03).
- `check-vault46-browser.cjs chromium --only=acceptance` on PR #90 → exit 1 at `#loadLifecycleBenchmark` click timeout (A01/P-01 harness defect; product receipt passes manually; full PR #90 suite not completed).
- Axe serious violations (main team-analyzer scroll region; PR #90 adds transition scroll region + team-analyzer target-size ×4); manual a11y findings as above.
- `checkpoint-inputs.cjs` with empty state exits 1 by design (negative fixture).

## Blocked / deferred (with inputs)

- **Vault Values** (`VV-01..VV-11`): needs read-only checkout at `dcaba1c4`/`fad80a33`, fixtures, private DB on authorized research computer; none accessible.
- **Private raw archives / sealed data:** `sleeper-trades` release assets for full-study re-run; sealed league-pull shards + private key + private DB for Gold8/Montana dollar re-derivation and 38 approximate Gold components; raw producers for `findings.json` claims.
- **Production access:** Cloudflare account/D1/cron/logs, GitHub Pages headers/logs, Actions billing/visibility, live worker deploy revision; production RUM/CrUX metrics.
- **PR #90 branch checks:** full 89-check acceptance after harness patch; 21 `check-vault50-*`/`audit-vault50-*` scripts; deep transition/dispersal flows.
- **Browser/a11y depth:** WebKit/Firefox, real touch devices, screen readers, 200–400% zoom, hover/focus/disabled states and modals, stale 24 h fallback UI, service-worker runtime.
- **Deep forms:** grade.html inputs, trade_grades filters, trade_database pagination, draft planner, league_history season switching, playoffs simulation, activity filters, transition workflows, research Turnstile/Roster Audit calls.

## Environment notes for resuming / re-running probes

- Node v24.22.1 in workspace; `npm ci` installed Playwright + axe-core 4.14.1; Playwright Chromium headless shell at `~/.cache/ms-playwright/chromium_headless_shell-1260/` needs Ubuntu 24.04 shared libraries and fonts. In this VM they were extracted (without root) to `/tmp/sysroot` (79 + font debs via `apt-get -o Dir::State=/tmp/aptsql download-only`) and `/tmp/fonts/fonts.conf`, then exported:
  `LD_LIBRARY_PATH=/tmp/sysroot/usr/lib/x86_64-linux-gnu:/tmp/sysroot/lib/x86_64-linux-gnu FONTCONFIG_FILE=/tmp/fonts/fonts.conf FONTCONFIG_PATH=/tmp/fonts`
  `/tmp` is not checkpointed; recreate these (or install `playwright install-deps chromium` with root) before rerunning Step 5 probes.
- Worktrees: `.audit-tmp/main` (`986dec06`), `.audit-tmp/pr90` (`01e3824c`), `.audit-tmp/base27` (`27bd9afd`), `.audit-tmp/crawler` (`3d06c9f5`). `.audit-tmp/` is untracked scratch; never stage it. Earlier audit script runs modified `docs/audit/vault46/browser-46*.json` in worktrees; restored via `git checkout --`.
- Step 5 probe invocations (from repo root, after `. /tmp/pwenv.sh`):
  `node docs/audit/comprehensive/probes/step5-browser-probe.cjs --phase=sweep --root=.audit-tmp/main --label=main`
  `... --phase=populated --root=.audit-tmp/main --label=main --shots=docs/audit/comprehensive/screenshots`
  `... --phase=states --root=.audit-tmp/main --label=main` (and same with `pr90`)
  `node docs/audit/comprehensive/probes/step5-lifecycle-probe.cjs --root=.audit-tmp/pr90 --label=pr90`
  `node scripts/check-vault46-browser.cjs chromium --only=acceptance` inside worktree (with `VAULT46_SHOT_DIR` outside repo).
- Git: root repo on `audit/comprehensive-system-baseline`; push via Freebuff `cloud_git` works; root local `main` stale — compare against `origin/main` (`986dec06`).

## Phase 0 remediation (2026-12-26 UTC)

All six Phase 0 items were corrected on two fix branches and pushed; see `PHASE0_REMEDIATION.md` for the full handoff, commit SHAs, test results and remaining issues. Branch tips: `fix/phase0-pr90-readiness` `c852d91c013ffd27cc49b0b5d9b098130f69a1cd`; `fix/phase0-main-readiness` `b4353446b3e62a235ee065f1b0e52cc5d697c500`. No merge, deploy, workflow, pricing, weights, Vault Values or crawler settings changed. Tracked historical receipts were restored in the fix worktrees.

- PR #90 acceptance: 89/89 including five lifecycle assertions (one earlier run had a timing-only trade-preset flake, 87/89, then a clean rerun passed).
- Main acceptance: 89/89. Axe `scrollable-region-focusable` and `target-size`: 0 on team-analyzer/transition at 390 and 1280.
- Focused regression script added on both branches (`scripts/check-phase0-corrections.js`); all listed node checks and `check-browser-ui.cjs` exited 0.

## Release blockers (summary; see `MASTER_DEFECT_REGISTER.json`)

Remaining release blockers after Phase 0 are Phase 1/2 items: A02/S3-07, A06/M08/S3-01/02, A08/S3-17, broader accessibility work and CI confirmation on the pushed branches.

A14/M02 (PR #90 null→0), A01/P-01 (harness red, full PR #90 acceptance not run), ACC-01/ACC-02 (axe serious scroll regions + PR #90 target-size), A02/S3-07 (manifest/snapshot drift), A03/M01 (unpriced grade Fair), A06/M08/S3-01/02 (+562.5% premium mechanism), S3-03/S4-14 (failing check in CI path), A08/S3-17 (Vault Values unvalidated), P-03/VIS-01 (transition raw owner IDs).
