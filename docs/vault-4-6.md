# Vault 4.6 — decision quality, product consolidation and performance (checkpoint)

Date: 2026-12-25
Branch: `feature/vault-4-6-decision-quality` from Vault 4.5.1 main `502dd1a8`.
Status: **CHECKPOINT — VALIDATED IN NODE, DRAFT PR #89 OPEN, NOT MERGED, NOT DEPLOYED.**
Rollback baseline and current production main: `502dd1a8`.

This checkpoint records completed work and exact unfinished work. It does not claim completion of Vault 4.6.

## Completed and validated

### Shared optimizer core and search quality
- `optimizeTrades` and `createOptimizerJob` now both use one deterministic core, `createOptimizerSearch` (`vault-strategy-4.6.0`). Sync and incremental search share candidate order, scoring and cancellation. The previous duplicate implementations were removed.
- The existing six-dimensional Pareto contract is unchanged (`lineupDelta`, `depthDelta`, `futureDelta`, `capitalDelta`, `youthDelta`, `marketValueDelta`) because `scripts/check-strategy-engine.js` independently checks it.
- Bounded search uses a fixed seed slice (24 pairs), fixed fast-width seed beams in every preset, then remaining singles and wider beams. Fast, balanced and thorough are monotonic in evaluated work.
- Dominance audit uses a reserve of 20 evaluations (for budgets of at least 80) and two waves. It audits current-top swap neighbors, including send/receive swap neighbors that can dominate on the six-dimensional frontier yet have higher policy utility through `depreciation` or `undervalued` weights.
- Deterministic quality evidence (`docs/audit/vault46/optimizer-quality.json`, 351 assertions passed, 0 failed):
  - 8×8 fixture exhaustive best `1.39676`; fast, balanced and thorough all reach `1.39676`. The 4.5.1 balanced bounded search reached only `0.76033` with 0/13 frontier overlap.
  - 10×10 exhaustive best `1.3257`; all presets reach `1.3257`, top-15 overlap 10/11/12.
  - 12×12 exhaustive best `1.23706`; all presets reach `1.23706`, frontier recall 12/12/13.
  - All 8 objectives match exhaustive best on the 8×8 fixture: contend `1.39676`, retool `2.32922`, rebuild `3.37362`, maintain `1.65338`, consolidate `1.09103`, accumulate picks `3.29064`, sell depreciating `4.13316`, acquire undervalued `1.23226`. Recommendations are non-dominated.
  - Superflex TE-premium `4.0652`; 6-point 2QB `9.33963`; all presets match exhaustive on these formats.
  - League scaling 8–32 teams: 220 evaluations per size, about 150–360 ms in this run.
  - Wall presets in this run: fast 80 evaluations/88 ms, balanced 235/311 ms, thorough 576/966 ms. Wall-clock results vary with shared VM CPU.
- Sensitivity/objective audit: 8 distinct weight profiles, but only 3 unique top package keys across objectives (contend and consolidate agree; retool, rebuild, maintain, accumulate_picks and sell_depreciating agree; acquire_undervalued differs). Sensitivity is unstable in 15 of 24 preset×objective runs. Policy weights remain provisional and are not probabilities or calibrated preferences.

### Two-sided decision intelligence and evidence honesty
- Partner intelligence now ranks manager-complete measured packages when only the partner roster has incomplete evidence. Such packages carry `partnerEvidenceComplete:false`, `partnerKnownSubtotal:true`, `twoSidedCategory:'partner-impact-incomplete'`, partial component disclosure and `mutual:false`. Manager-incomplete packages are still withheld. `packageSearch.partnerEvidenceIncompletePackages` reports the count.
- Two-sided categories separate mutual improvement, manager-favorable/partner-cost, partner-favorable/manager-cost, partner-impact-incomplete and no-measured-package outcomes. Willingness and acceptance are never observed or invented.
- `strategy-ui.js` renders:
  - a separate market price and policy utility;
  - a two-sided decision label and note;
  - a partner known-subtotal/incomplete warning;
  - recommendation two-sided label and partner disclosure;
  - a provisional-policy sensitivity warning (`data-sensitivity="stable|unstable"`);
  - the top 5 alternatives visible, with remaining alternatives in a collapsed `<details>` element.
- Asset stamps were refreshed on the 8 pages that load the strategy scripts.

### Architecture audit and performance
- `scripts/audit-vault46-architecture.js` generated `docs/audit/vault46/architecture-inventory.json`; findings are summarized in `docs/audit/vault46/architecture-audit.md`.
- `scripts/benchmark-vault46.cjs` generated `docs/audit/vault46/performance-46.json` against baseline `502dd1a8`:
  - Small exhaustive (196 packages): same best `13.29642`, frontier 23/dominated 173, 15/15 top-key overlap; 175→172 ms.
  - Medium exhaustive (1,296 packages): same best `1.39676`, frontier 136/dominated 1,160; 1,655→1,700 ms.
  - Medium balanced (240/350 ms): 52 evaluations/96.7 ms/best `0.76033` baseline → 235 evaluations/328 ms/best `1.39676` after; the top package matches exhaustive best.
  - **Runtime regression on some paths:** 8-team optimizer 117→371 ms (more work, higher quality); 14-team optimizer 370→370 ms; assessLeague 10 teams 14.4→19.9 ms; scenario fresh + 3 trades 25.5→68.9 ms; partnerIntelligence 27.7→12.6 ms; transition plan 5.5→2.1 ms. These are Node synthetic measurements, not production web-vitals.
  - Payload: engine 299,288 raw/68,854 gzip → 308,064 raw/74,112 gzip; UI 58,315/15,343 → 61,062/16,092. The 8 eager pages pay this larger payload.
  - Stored League of Gold/Skat Pack receipt: chain passes before and after, chain counts equal, allocated net regular wins equal.
- No Vault Values, official pricing, grading weights, scheduled updates, API limits, crawler rollout, paid services, private databases or Sleeper roster/transaction data were changed. `feature/crawler-lifecycle-readiness` remains separate and unmerged.

## Not done in this checkpoint (Vault 4.6 is incomplete)

1. Checkpoint commits `bfebb4b0` and `908b48d8` are pushed on draft PR #89. No completed hosted CI run, merge, production deployment or live verification. Pull request stays draft.
2. No local browser run: Playwright Chromium downloaded, but system shared libraries (`libglib-2.0.so.0` etc.) are absent and package installation is not permitted in this sandbox. The 4.5.1 browser script and hosted CI browser checks were not re-run against 4.6 UI changes. New markup (two-sided label, incomplete-partner warning, sensitivity warning, collapsed alternatives) is syntax-checked and unit/data-contract tested only.
3. No hosted WebKit run. No visual before/after screenshot audit at 320/375/390/430/768/1024/1280/1920. No reviewed screenshots exist.
4. No Calculator/Coach/Strategy Lab route unification, sitewide consolidation, or progressive-disclosure information-architecture change beyond the collapsed alternatives list.
5. No lazy loading or split of `strategy-engine.js`; the 8 eager pages remain (inventory: 23 pages total; trade.html still loads 25 scripts).
6. No asset-lifecycle branching UI/work; existing lifecycle receipt was only regression-checked.
7. No Gold/Skat Pack revalidation on live data; only the stored receipt parity check ran.
8. No league-transition or historical-research guardrail changes; existing validation suites were to be used only as regression checks.
9. No full test suite, hosted browser widths, or live asset/content verification.
10. `docs/vault-4-6.md`, ROADMAP and patch notes describe this checkpoint honestly; they are not a release record.

## Exact next steps

1. Check hosted CI on draft PR #89; the branch is pushed at checkpoint commit `908b48d8`.
2. In hosted CI, verify `check-vault46-optimizer.js`, architecture audit and existing regression checks; run Chromium and WebKit browser acceptance against the 4.6 UI and fix any selector/markup failures.
3. Add browser assertions for two-sided labels, incomplete-partner known subtotal, sensitivity warning and collapsed alternatives; capture and visually review before/after screenshots at the required widths.
4. Address the runtime regression (8-team optimizer and scenario paths) and lazy-load/split the strategy payload before claiming performance improvement.
5. Complete the remaining Vault 4.6 phases (route unification, sitewide consolidation, progressive-disclosure IA, asset-lifecycle branching, Gold/Skat Pack live validation, league transition and historical-research guardrails) or move them explicitly to a later release after review.
6. Re-run release validation, merge, deploy, and verify live Pages assets and routes. Keep `feature/crawler-lifecycle-readiness` isolated.
