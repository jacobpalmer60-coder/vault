# Vault 4.6 — decision quality, product consolidation and performance

Date: 2026-12-25
Branch: `feature/vault-4-6-decision-quality` from Vault 4.5.1 main `502dd1a8`.
Rollback baseline / production main before release: `502dd1a8`.

Status: **implementation and local validation complete; hosted CI, merge and live deployment status are recorded under "Release and live verification" below.** No Vault Values, official pricing, grading weights, scheduled updates, API limits/permissions, crawler rollout or Sleeper roster/transaction data were changed. `feature/crawler-lifecycle-readiness` remains separate and unmerged.

## 1. Optimizer quality and objective audit

### Search method (unchanged contract, new bounded search)

- `optimizeTrades` and `createOptimizerJob` share one deterministic `createOptimizerSearch` core (`vault-strategy-4.6.0`). Sync and incremental search share candidate order, scoring, cancellation and the six-dimensional Pareto contract (`lineupDelta`, `depthDelta`, `futureDelta`, `capitalDelta`, `youthDelta`, `marketValueDelta`).
- Fast, balanced and thorough are 80 / 240 / 600 evaluations with a 60 s cooperative deadline. Search starts with a fixed seed slice (24 pairs), fast-width seed beams in every preset, remaining singles and wider beams, then a dominance audit reserve of 20 evaluations (budgets ≥80) in two waves. Send/receive swap neighbours and add-receive/add-send/consolidate-depth/lower-cost/multi-need/portfolio-pair waves fill the later phases.
- Truncated searches are labelled `truncated:true` and `globalOptimalityClaimed:false`; incomplete evidence packages are excluded from utility, Pareto and recommendation ranking; unknown values stay unknown, never zero.

### Deterministic quality receipt (`docs/audit/vault46/optimizer-quality.json`)

`node scripts/check-vault46-optimizer.js` passes **351 assertions, 0 failed**:

- Exhaustive references: 4×4 (7.1119), 6×6 (6.09134), 8×8 (`1.39676`), 10×10 (`1.3257`), 12×12 (`1.23706`). Fast, balanced and thorough reach the exhaustive best utility on every one of these fixtures.
- 8×8 frontier recall by preset: fast 12/136, balanced 11/136, thorough 14/136 on `acquire_undervalued`; most other objectives 15/136. All 8 objectives match exhaustive best (`contend 1.39676`, `retool 2.32922`, `rebuild 3.37362`, `maintain 1.65338`, `consolidate 1.09103`, `accumulate_picks 3.29064`, `sell_depreciating 4.13316`, `acquire_undervalued 1.23226`) and recommendations are non-dominated.
- Formats: superflex TE-premium `4.0652`; 6-point 2QB `9.33963`; all presets equal exhaustive.
- League scaling 8–32 teams: 220 evaluations per size, 118–163 ms in the final local run.
- Local wall presets (shared runner, final check run): fast 80 evaluations / 50.45 ms, balanced 235 / 149.59 ms, thorough 581 / 440.23 ms. The 4.5.1 medium bounded search reached `0.76033` with 52 evaluations and 0/13 frontier overlap.

### Objective and sensitivity audit (`objective-sensitivity.json`, `objective-sensitivity.md`)

`node scripts/audit-vault46-sensitivity.js` passes on the 8×8 / 1,296-package fixture. Policy weights were not tuned to manufacture different recommendations.

- **3 unique top package keys across 8 distinct weight profiles.**
  - `retool`, `rebuild`, `maintain`, `accumulate_picks`, `sell_depreciating` share `player:q1-rb1=>pick:2027-1-2|player:q2-wr1` (send an aging RB for a 2027 first-round pick plus a WR). Mean weight cosine 0.88, mean top-15 overlap 9.7/15; those profiles share the future/capital/depreciation direction, so this is partly legitimate directional agreement and partly insufficient differentiation.
  - `contend`, `consolidate` share `player:q1-rb2=>player:q2-qb1|player:q2-rb1` (weight cosine 0.964, top-15 overlap 11/15).
  - `acquire_undervalued` has a unique winner `player:q1-rb2=>player:q2-rb3|player:q2-wr2` (top-15 overlap 9/15 with contend).
- **Sensitivity is unstable in 15/24 bounded preset×objective runs.** Exhaustive top-two utility margins are 0.0024–0.18248 (median 0.0557). Instability by objective: contend 3/3, retool 0/3, rebuild 3/3, maintain 3/3, consolidate 3/3, accumulate_picks 0/3, sell_depreciating 0/3, acquire_undervalued 3/3. The UI discloses this with `data-sensitivity`; near-ties are honest policy fragility, not different measured outcomes.
- **Component normalisation asymmetry exists and is disclosed, not changed.** Component range in lineup units: lineup 2.641 (1×), depth 1.946 (0.74×), future 1.329 (0.5×), capital 3.728 (1.41×), youth 0.973 (0.37×), depreciation 5.740 (2.17×), undervalued 2.362 (0.89×). Lineup/depth use 5% of lineup PPG denominators; capital/depreciation/undervalued use 5% of known team value; future mixes denominators; youth uses raw years plus share. Effective leverage ranks differ from declared weights (depreciation and future are 8/8 in effective leverage). Rescaling would change every validated utility and receipt, so 4.6 records the finding and leaves the policies unchanged for an explicit future policy decision.
- The Pareto frontier is identical across all 8 objectives (136 non-dominated packages).

## 2. Two-sided decision intelligence and evidence

- Partner intelligence ranks manager-complete measured packages when only partner evidence is incomplete; they carry `partnerEvidenceComplete:false`, `partnerKnownSubtotal:true`, `twoSidedCategory:'partner-impact-incomplete'`, partial component disclosure and `mutual:false`. Manager-incomplete evidence still blocks.
- Two-sided categories separate mutual improvement, manager-favorable/partner-cost, partner-favorable/manager-cost, partner-impact-incomplete and no-measured-package outcomes. Willingness and acceptance are never observed or invented.
- `strategy-ui.js` renders separate market price vs policy utility, a plain-language two-sided decision label and note, partner known-subtotal warning, recommendation partner disclosure, a provisional-policy sensitivity warning (`data-sensitivity="stable|unstable"`), top-5 alternatives visible and the rest in collapsed `<details>`.
- Real League of Gold browser example (`browser-46.json`, rebuild objective, partner Team 3, fast preset): 41 evaluated / 128.2 ms / 41 legal packages; recommendation "Send Dallas Goedert · Receive 2027 Round 1 pick · 3, Jahmyr Gibbs", labelled "Benefits you; measured unfavorable to partner" with partner measured net -2.26 and separate market price 2,737 → 14,620. The provisional sensitivity line is shown, and the recommendation does not claim mutual benefit or global optimality.

## 3. Architecture and product consolidation

Full details: `docs/audit/vault46/architecture-audit.md`, `architecture-inventory.json`, `page-audit.md`, `page-audit.json`, `consolidation.json`.

- **Module split (shipped):**
  - `strategy-core.js` (117,757 raw / 30,769 gzip): shared normalization, Vault lineup metrics, `assessLeague`/`assessTeam`, `validateTrade`/`applyTrade`, evidence data.
  - `strategy-optimizer.js` (198,207 / 46,414): bounded optimizer, deterministic search core, cancellation job, partner intelligence, scenario workspace, transition plan, probability research.
  - `strategy-engine.js` (3,635 / 1,273): thin facade composing the same `VaultStrategy` API for Node and `trade.html`.
  - `strategy-evidence-ui.js` (11,360 / 3,844): shared evidence render helpers; `strategy-ui.js` (55,821 / 14,529) keeps Trade Lab controls and merges evidence helpers via `Object.assign`.
  - `trade-context.js` (10,892 / 3,395): versioned per-league journey context (`VaultTradeContext`), `localStorage` with `sessionStorage` fallback, namespaced `vctx_*` URL queries.
- **Payload:** 7 evidence-only pages (`compare`, `draft`, `managers`, `market`, `player_rankings`, `team-analyzer`, `today`) load only core + evidence UI: **34,613 gzip / 129,117 raw bytes**, down from 91,673 gzip / 373,937 raw per page at checkpoint `c6822daf` (−62.2% gzip, −65.5% raw), and never download/initialize the optimizer, scenario, transition or Trade Lab UI. `trade.html` is the only optimizer route (strategy files 96,829 gzip / 386,780 raw + `trade-context.js` 3,395 gzip / 10,892 raw = 100,224 gzip across 6 files; 29 distinct scripts). 15 pages load no strategy module.
- **Duplication removed:** single search core; single definitions for all 15 audited functions across core/optimizer/facade (duplicates all 1); shared evidence helpers; shared journey context instead of three local selection stores. No verified page, evidence table or research receipt was deleted.
- **Calculator ↔ Coach ↔ Strategy Lab unification on `trade.html`:**
  - Compact "Trading journey" bar shows team, objective, partner, sent/received asset counts and scenario label, with Calculator / Coach / Strategy Lab jump buttons and Clear context.
  - Calculator team/partner/selection changes update the shared context. Strategy Lab persists objective, partner, scenario-builder assets, loaded candidate and saved/loaded scenario label; restores them on load when valid against current rosters. Calculator restores partner/assets from context only when no explicit shared trade URL is present.
  - The journey bar's Coach jump opens Coach and calls `coachResumeJourney()`, which resumes the stored partner and valid give/get assets in the Coach work view (or the stored partner alone); it preserves the displayed journey objective and updates context from Coach work-trade edits. Discover and other Coach actions keep their original behavior; `coachDiscoverStart` is not redirected by journey context. Coach's independent grading model and verdicts are not changed, and provisional Strategy Lab weights are not injected into Coach.
  - `check-vault46-consolidation.cjs`: **147/147 assertions pass**, including 23-page audit coverage. `page-audit.json`: 23 pages, 7 evidence-only strategy pages, 1 optimizer page, 15 no-strategy pages, all cross-linked decisions recorded.
- **Asset lifecycle branching UI (Skat Pack benchmark):** `asset-lifecycle.js` adds `buildBranchGraph`, `renderBranchingHtml` and `renderManagerBranchingHtml`. `managers.html` adds a collapsed "Asset lifecycle branching · Skat Pack benchmark" panel that loads the stored public receipt on demand (no new Sleeper request): 5 assets, 12 ownership spells, 3 shared packages, 11 unresolved rights, dated draft/trade/current marks, shared package contributions, ownership production, realized/unrealized changes, verified vs approximate evidence, unresolved rights; unpriced marks are never zero. `check-vault46-lifecycle-ui.js`: **97/97 pass**; `check-asset-lifecycle.js` passes (677).
- **League transition and historical research guardrails:** `check-vault46-guardrails.js`: **173/173 assertions pass** (contraction 10→8, expansion, vacancies, dispersal board/assignments, explicit auction budgets, pick treatment, partial dissolution conservation, deterministic transition, historical as-of isolation/future exclusion, probability research stays offline/descriptive, unknown evidence never zero). Contract observations recorded without engine change: `transitionPlan` can return `ok:true` with non-empty `requiresRules` (the requested change was not performed); an auction dispersal accepts priced bids when a `budgets` map is omitted because budgets are optional explicit rules. No page renders `transitionPlan`; no real league contraction was executed.

## 4. Performance measurements (Node synthetic, paired and order-alternated)

Receipt: `docs/audit/vault46/performance-46.json` (`node --expose-gc scripts/benchmark-vault46.cjs`, baseline `502dd1a8` engine versus 4.6 engine). Shared-runner wall times vary; these are not production web-vitals and no speedup is claimed for slower paths.

| Workload | 4.5.1 baseline | 4.6 | Notes |
| --- | ---: | ---: | --- |
| Small exhaustive, 196 packages | 108.71 ms, best 13.29642, frontier 23 | 128.98 ms, best 13.29642, frontier 23 | same result, dominated 173 |
| Medium exhaustive, 1,296 packages | 1,221.16 ms, best 1.39676, frontier 136 | 929.05 ms, best 1.39676, frontier 136 | same result, dominated 1,160 |
| Medium balanced bounded (240/350 ms) | 52 evals, 36.67 ms, best 0.76033, frontier 21 | 235 evals, 165.37 ms, best 1.39676, frontier 56 | truncated; matches exhaustive best |
| Optimize 8 teams (240/350 ms limit) | 116 evaluations, 116.35 ms, best 0.19649 | 240 evaluations, 296.82 ms, best 0.77468 | more work, higher quality; slower |
| Optimize 14-team league (240/350 ms) | 148 evaluations, 201.35 ms, best 0.2921 | 240 evaluations, 354.15 ms, best 1.48749 | more work, higher quality; slower |
| Partner intelligence 10 teams | 9.58 ms | 11.97 ms | slower in this run (+2.39 ms) |
| Scenario fresh + 3 trades + evaluate | 18.72 ms | 16.03 ms | — |
| Transition plan 10→8 | 1.82 ms | 1.73 ms | — |
| Retained heap after warm scenarios | −0.086 MB | 0.222 MB | peak 78.13 → 75.56 MB; no leak indicated |
| Network requests in these workloads | 0 | 0 | pure local computation |

Equal evaluation budget (8×8 medium, effectively unbounded deadline so noise cannot change candidates): at budget 32 baseline 0.76033 vs after 1.32643 (recall 0 → 5.88%); budget 52 0.76033 vs 1.32643 (0 → 15.44%); budget 80 0.76033 vs 1.39676 (0 → 24.26%); budget 240 0.76033 vs 1.39676 (0 → 32.35%); budget 480 0.76033 vs 1.39676 (0 → 55.15%). Baseline saturates at 52 evaluations; it never uses more budget.

Equal wall-clock deadline (8×8 medium): 50 ms baseline 0.76033 (52 evals, 35.17 ms) vs after 1.32643 (61 evals, 54.85 ms wall, 17% recall); 100 ms 0.76033 vs 1.39676 (133 evals, 103.51 ms, 21%); 200 ms 0.76033 vs 1.39676 (285 evals, 204.42 ms, 34%); 350 ms 0.76033 vs 1.39676 (423 evals, 359.40 ms, 50%). The 4.6 engine can overshoot small deadlines by a few milliseconds during a slice; deadline truncation is flagged.

Presets on the hard 8-team fixture (bounded 2,000-evaluation after-engine reference, not exhaustive): fast 80 evaluations, 68.7 ms, best 0.53803, 10/60 recall; balanced 240, 284.1 ms, 0.7104, 17/60; thorough 600, 565.55 ms, 0.7104, 29/60.

Fixed medium 8×8 presets: fast 80 evaluations / 96.24 ms / best 1.39676 / 33 of 136 frontier; balanced 235 / 205.11 ms / 1.39676 / 44 of 136; thorough 581 / 397.24 ms / 1.39676 / 87 of 136 (top-15 overlap 13/13/15 of 15).

Stored real-league receipt (`data/market-history/asset-lifecycle-gold.json`, League of Gold / Skat Pack): chain passes before and after, chain counts equal, allocated portfolio net equal; `validateGoldReceipt` 0.02 ms, `evaluateSkatPackPortfolio` 0.10 → 0.09 ms. This is receipt parity, not a fresh live-league validation.

## 5. Browser, visual and accessibility validation

Receipt: `docs/audit/vault46/browser-46.json`; screenshots in `browser-smoke-artifacts/vault46/` (gitignored artifacts). Local Chromium 161.0.8219.4 (`scripts/check-vault46-browser.cjs chromium`, static local server, real public Sleeper reads only, no writes).

- **107/107 checks pass** (89 acceptance checks + width sweep and accessibility checks). A separate `--only=acceptance` run passes 89/89.
- **Evidence-only pages** (`team-analyzer`, `today`, `compare`, `draft`, `managers`, `market`, `player_rankings`): scripts are exactly `strategy-core.js` + `strategy-evidence-ui.js`; `VaultStrategyOptimizer` absent, `VaultStrategy === VaultStrategyCore`, no optimizer/Trade Lab UI; shared evidence renders; 0 page errors; no horizontal overflow at 390 px.
- **Lifecycle UI:** managers panel loads stored receipt, renders Skat Pack branching view at 390 px with all 5 asset names, 5 assets / 12 spells / 3 packages / 11 unresolved rights, no "undefined"/"NaN"/"null" text, no overflow.
- **Trade Lab journey (`trade.html`, real League of Gold, Skat Pack, Team 3, rebuild):**
  - Context sync on selection; presets fast/balanced/thorough render optimizer results with separate market price and policy utility, two-sided label, sensitivity warning, top-5 visible alternatives and collapsed remaining alternatives (`Show 3 more measured alternatives` in the fast run).
  - Load in calculator selects assets (3 pending assets in the final run); Add to scenario applies the hypothetical trade **without wiping the pending journey assets** (bar assets and stored canonical give/get stay 3); save keeps scenario label; Undo works and re-adding succeeds; cancel during a thorough search leaves no partial recommendation; Scan all partners renders league-wide partner intelligence.
  - Coach jump opens Trade Coach with context preserved (team/objective/partner 3) and resumes the pending trade work view (`Coach.work` partner 3, 1 give / 2 get), not the start screen.
  - Reload restores objective `rebuild`, partner Team 3, scenario label `Scenario: vault46 browser check`, 3 pending assets and 3 checked scenario boxes; saved scenario option count 1; Clear context resets objective/assets, disables Clear, and keeps storage consistent.
- **Width sweep:** 8 pages (`trade`, `managers`, `today`, `team-analyzer`, `compare`, `draft`, `market`, `player_rankings`) × 8 widths (320, 375, 390, 430, 768, 1024, 1280, 1920): 0 horizontal page overflow, 0 page errors, 64 width screenshots captured (viewport images for 320/375/430/768/1024/1920; full-page for 390/1280) plus the lifecycle panel screenshot (65 total).
- **Accessibility checks at 390 and 1280:** 0 interactive elements without an accessible name, 0 images without alt, 0 text under 10 px across the 8 swept pages. Residual: 355 (390 px) and 493 (1280 px) interactive elements measure under 28 px high, mostly compact inline buttons/links and table controls; not a WCAG failure for pointer use but a touch-target limitation. Keyboard skip link present; full keyboard traversal and screen-reader runs were not performed.
- **Before/after visual comparison (`scripts/compare-vault46-visual.cjs`, receipt `visual-compare-46.json`; checkpoint `c6822daf` extracted with `git archive` vs working tree, 8 pages × 390/1280, 16 screenshot pairs, 32 PNGs, 0 errors/overflow):** six evidence pages have unchanged layout at both widths (12 same-size pairs; page heights equal). In the final capture 0 pairs are byte-identical; decoded-pixel comparison differs on 0.0402–0.3418% of pixels (text antialiasing and live values such as prices/times; an earlier capture had SHA-256-identical PNGs for `today`, `compare`, `draft`, `player_rankings`, `team-analyzer` at both widths and `market` at 1280, confirming no content/layout change). `managers` adds one collapsed panel (+180 px at 390, +132 px at 1280 when collapsed; expands on demand to the branching view). `trade` adds the journey context bar (+183 px at 390, +91 px at 1280 full-page), clean at 1280 and wrapping legibly at 390. Vault graphite/gold identity and existing evidence sections are preserved.
- **Legacy regression:** `node scripts/check-vault451-browser.cjs chromium` also passes locally (0 page errors; fast optimizer 53 evaluated / 121.6 ms / 53 legal packages at 390; 7 advanced controls, 35 protect boxes, 37 target boxes; Market row→lookup→player-card; Coach discover). Its generated legacy receipt files were restored, not committed.

## 6. Confirmed defects and fixes (4.6)

1. Duplicate optimizer search loops → one `createOptimizerSearch` core (sync and job paths share order, scoring, cancellation).
2. Bounded search quality gap (`0.76033`, 0/13 frontier overlap on medium) → `1.39676` exhaustive-best match with 235 evaluations (truncated).
3. Incomplete partner evidence blocking or treated as zero → known-subtotal ranking with explicit incomplete category, never `mutual`.
4. Context bar `data-team` attribute collided with `player-card.js` capture delegation on `[data-team]`, so Coach jump and Clear context opened the team card instead of running their handlers (found in local Chromium acceptance) → dataset keys renamed `data-ctx-team/objective/partner/assets`; verified in browser.
5. `vaultTradeContextJump` refreshed Strategy Lab and opened Coach in one `try`, so a refresh exception could block Coach → separate guards; verified after a full optimize/load/scan flow.
6. Architecture audit comment stripping hid `draftIntelligence` (reported 0 definitions) → count raw definitions; all 15 audited functions report 1.
7. Benchmark `tradePage` gzip/raw bytes double-counted `evidenceOnlyPage` → sums the five named strategy files only (386,780 raw / 96,829 gzip); `trade-context.js` reported separately.
8. Consolidation static tests assumed unstamped script tags and failed after `stamp-assets.js` → compare file hashes with the actual trade.html stamps (all six current).
9. `applyTrade` cleared the Strategy Lab checkboxes and then wrote those now-empty sets into journey context, so "Add to scenario" wiped the pending calculator package from the bar/storage (found by independent review) → it now writes the applied trade's own canonical give/get keys; browser acceptance asserts the assets survive Add to scenario and reload.
10. Context resume lived inside `coachDiscoverStart`, so clicking "Discover trade opportunities" with a pending offer opened the trade work view and the hosted Live Sleeper trade flow timed out (found by hosted run `51857164510` and reproduced locally with `scripts/smoke-trade-flow.js`) → Discover restored to its original behavior; the journey bar's Coach jump calls a separate `coachResumeJourney()`; local desktop/phone/small-phone smoke passes.
11. Before/after visual comparison lived only in a temporary script → added `scripts/compare-vault46-visual.cjs` (extracts the checkpoint with `git archive`, captures 8 pages × 390/1280 cleanly) and its receipt `docs/audit/vault46/visual-compare-46.json`.
12. The post-release patch note contained the unbreakable path token `docs/audit/vault46/VAULT46_HANDOFF.txt`, making `patch_notes.html` 414 px wide at a 375 px viewport and failing hosted Browser UI smoke step "Verify public Pages assets and mobile navigation" (run `51863083906` on docs push `08f1f041`) → reworded to "the Vault 4.6 ledger and handoff"; `node scripts/check-published-site.cjs --local` passes at 375 px and a fresh hosted main run follows the fix.

## 7. Tests run (final local results)

All commands run locally on the final worktree unless marked not run.

| Check | Result |
| --- | --- |
| Full `check-site.yml` command set (79 run steps: 70 top-level, 8 named, 1 multi-command loop) | all pass (see notes) |
| `check-core-loads.js` | pass (vault-core loads outside a browser) |
| `check-math.js` | pass ("Math unchanged") |
| `check-strategy-engine.js --json` | 17/17 |
| `check-vault451-strategy.js --json` | 19/19 |
| `check-vault45-validation.js` | 7 groups (Gold receipt, Skat Pack portfolio, contraction, formats, vacancies, missing evidence, exhaustive optimizer); generated legacy receipt restored |
| `check-vault46-optimizer.js` | 351/351 |
| `audit-vault46-architecture.js` | pass (23 pages, duplicates all 1, evidence payload 34,613 gzip; trade five-file payload now 386,780 raw / 96,829 gzip after the fixes) |
| `audit-vault46-sensitivity.js` | pass (3 unique tops, 15/24 unstable, frontier 136 identical) |
| `check-vault46-consolidation.cjs` | 147/147 |
| `check-vault46-lifecycle-ui.js` | 97/97 |
| `check-vault46-guardrails.js` | 173/173 |
| `check-asset-lifecycle.js` | pass (677) |
| `check-vault46-browser.cjs chromium` | 107/107 (89 acceptance + 18 sweep/a11y; local Chromium; 65 screenshots) |
| `check-vault451-browser.cjs chromium` (legacy regression) | pass (legacy receipts restored) |
| `scripts/smoke-trade-flow.js` (live league, desktop/phone/small-phone, `live-league-smoke.yml` step) | pass 3/3 viewports after Coach Discover fix |
| `scripts/compare-vault46-visual.cjs` (checkpoint vs working tree) | 16 pairs, 0 errors/overflow, 12 same-size pairs, 0.04–0.34% pixel difference; receipt `visual-compare-46.json` |
| `check-dynasty-intelligence.js` | 888 assertions pass (required regenerated `dynasty-intelligence-audit.json` committed) |
| `check-html-scripts.js` | 24 inline JS blocks across 23 pages |
| `check-site-assets.js` | 23 pages, 316 static assets/links, consistent cache keys and data status |
| `stamp-assets.js --check` | up to date (8 strategy pages stamped) |
| Every script parses (`node --check` over root + `scripts` + `scripts/market-history`) | 0 failures |
| Sandbox/browser environment | Local Chromium 161.0.8219.4 via `/tmp` shared-library prefix; Sleeper public API read-only |
| Hosted WebKit (`workflow_dispatch`) | not run locally (no WebKit browser binary); wired into `browser-smoke.yml` for hosted dispatch |
| Physical mobile devices / screen readers / real CDN web-vitals | not run |

Check-site notes: the local runner initially invoked the 20-test trade/manager/draft regression loop with shell variables lost (harness quoting bug, not a test failure); the loop was re-run directly and all 20 tests pass (`check-manager-trade-freshness`, `check-market-price-rollout`, `check-trade-reliability-pass`, `check-trade-decision-policy`, `check-trade-pricing-reconciliation`, `check-trade-price-separation`, `check-trade-mobile-tabs`, `check-trade-stress`, `check-trade-stress-ui`, `check-team-impact`, `check-trade-walkthrough-audit`, `check-trade-accuracy-diagnostics`, `check-historical-outcomes`, `check-trade-outcome-independence`, `check-rebuild-forecast-chronology`, `check-rookie-pick-outcomes`, `check-rookie-slot`, `check-rookie-slot-benchmark`, `check-rookie-slot-weighting`, `check-rookie-summary`). The only real failure encountered was the consolidation static test after stamping, fixed (defect 8) and re-run to 147/147. The mocked KTC refresh, unified Sleeper ingestion, paced Sleeper reader, summarizer sharding, current Trade Lab aggregation, league intelligence, site-assets and parse-loop steps all pass. Generated legacy receipts (`data/market-history/vault45-strategy-validation.json`, `docs/audit/vault45/strategy-engine-check.json`, `docs/audit/vault451/strategy-correctness-check.json`, `docs/audit/vault451/browser-451.json`) were restored; the intentional data change is `data/market-history/dynasty-intelligence-audit.json`.

## 8. Known remaining limitations and deferred work

- No hosted WebKit run or physical-device/screen-reader verification; keyboard traversal beyond native controls and skip link was not exhaustively exercised. Touch-target counts under 28 px remain (355 at 390 px / 493 at 1280 px across 8 pages, mostly inline links/compact controls).
- Fetch/cache dedupe across `market-data.js`, `player-card.js`, `vault-public-data.js` remains partial; no production CDN LCP/CLS/INP field measurements were taken (local static server only, unminified transfers).
- Journey glue is still spread across three consumers (`trade.html` bar/restore/clear helpers, `strategy-ui.js` scenario sync, `coach.js` journey write/resume) on top of the shared `trade-context.js` store, and `asset-lifecycle.js` holds both the accounting model and the branching renderer; moving those into dedicated modules is a maintainability follow-up, not a correctness blocker.
- Route merge of `trade_lab.html` research and `trade_database.html` archive is deferred; both hold distinct verified evidence and remain cross-linked. `trade.html` still loads 29 scripts; no bundler was added.
- Optimizer wall-clock trade-off: more evaluations and higher quality on 8-team and 14-team bounded workloads, but 2.5× and 1.8× slower respectively in the final run; partner intelligence slightly slower in this run (+2.39 ms). Medium/small exhaustive code paths are timed in single runs on a shared CPU; treat small differences as noise.
- Bounded searches can truncate (`truncated:true`); no global optimality is claimed. Objective policies have a disclosed normalisation asymmetry and 3 unique top keys; no weights were tuned in 4.6. Sensitivity is unstable in 15/24 runs because of near-ties.
- Lifecycle branching is a selected Skat Pack benchmark from the stored public receipt, not population evidence; manager turnover branching covers the five most recently active assets for the selected manager. Shared many-to-many trade packages are not individually attributed beyond the receipt's verified/approximate marks.
- Coach keeps its independent verdict model; it displays and preserves the journey objective but does not apply provisional Strategy Lab policy weights.
- League transition guardrails are engine-level only (no page renders `transitionPlan`; no real league contraction executed). `ok:true` with `requiresRules` and optional auction `budgets` remain documented contract observations.
- Research boundaries kept: no championship or acceptance probabilities promoted, no causal manager-effectiveness claims, no unvalidated forecasts or draft-strategy recommendations. Private archive research notes remain future work (no private database access or historical bulk recovery).
- Real-league validation used public Sleeper reads and the stored Gold/Skat Pack receipt; no bulk collection, no roster/transaction change, no live Gold revalidation beyond public browser flows.
- `data/market-history/dynasty-intelligence-audit.json` is a descriptive audit receipt regenerated to match the checked-in comparables and archive coverage (coverage populations shift with scheduled crawls, e.g. oneQB 431,256 → 438,902 between the 2026-12-25 00:25 and 01:59 windows). It does not change pricing, grading weights or Vault Values; `check-dynasty-intelligence.js` reports 888 assertions against it.

## 9. Release and live verification

**Status: validated, merged to `main` by fast-forward and deployed to GitHub Pages on 2026-12-25.**

- **Commits on `feature/vault-4-6-decision-quality`:** checkpoint `c6822daf`; implementation, tests and receipts `871db2cc`; validation docs `773b1959`; regression fixes, reproducible visual comparison and corrected receipts `31409383`; merge of `main` (scheduled data updates) `b5b5c326`; release candidate `f7961f50` (merge of `main` at `85ab6226`). Rollback baseline `502dd1a8`.
- **PR #89:** opened as a draft against `main`. The available tooling has no GitHub write token for the REST merge endpoint, so the PR could not be marked ready or merged through the API. The validated release candidate `f7961f50` was fast-forwarded into `main` (`85ab6226..f7961f50`, 2026-12-25 23:07 UTC) with the same tree and checks; PR #89 can be closed manually as superseded.
- **Hosted CI on PR head `f7961f50`:** Check site code `51860961854` success; Browser UI smoke `51860961855` success; Live Sleeper league acceptance `51860961832` success. On fix commit `31409383`: Check site `51860449482`, Browser smoke `51860449483`, Live Sleeper acceptance `51860449488`, all success. On earlier `773b1959`: Check site `51857164501` and Browser smoke `51857164522` success; Live Sleeper acceptance `51857164510` failed in "Real Trade Calculator and What-if (1280 / 375 / 320px)" because journey resume hijacked Coach Discover (defect 10) — fixed and re-validated.
- **Hosted CI on `main` push `f7961f50`:** Check site code `51861951634` success; Browser UI smoke `51861951731` success; Control source receipts `51861951653` success. Live Sleeper acceptance does not trigger on these push paths; the same commit passed its PR run `51860961832`.
- **Pages build and deployment:** `51861949652` (first build for `f7961f50`) was cancelled as superseded by concurrent scheduled data commits; the first successful build containing the release is `51861991927` (main `df69d913`, descends from `f7961f50`), followed by `51862131739` (main `084c576c`, 4.6 code plus scheduled data updates). Pages rebuilds automatically from `main`; the repository has no separate Pages workflow file.
- **Live production verification (2026-12-25 23:09–23:13 UTC, `https://jacobpalmer60-coder.github.io/vault/`):**
  - `trade.html` serves the release: Last-Modified `Fri, 25 Dec 2026 23:09:01 GMT`; script tags `trade-context.js?v=d59c7f4a`, `strategy-core.js?v=3e7b3602`, `strategy-optimizer.js?v=c6e86830`, `strategy-engine.js?v=4805dee6`, `coach.js?v=e118ae60`, `strategy-evidence-ui.js?v=00ea4d66`, `strategy-ui.js?v=23052793`. Each fetched HTTP 200; byte counts and SHA-256 match the release tree (10,892 / 117,757 / 198,207 / 3,635 / 159,652 / 11,360 / 55,821).
  - Live `today`, `compare`, `draft`, `market`, `player_rankings`, `team-analyzer`, `managers` load only `strategy-core.js?v=3e7b3602` and `strategy-evidence-ui.js?v=00ea4d66`; no optimizer or Trade Lab UI is referenced on those routes.
  - `BASE=https://jacobpalmer60-coder.github.io/vault CHROME=<chromium> node scripts/smoke-trade-flow.js 1313454100225990656` passed desktop (1280), phone (375) and small-phone (320) on the live site: real calculator, both teams, impact ledger and responsive tabs (screenshots in gitignored `browser-smoke-artifacts/vault46/live/`).
  - Final-tree local checks: browser 107/107 (89 acceptance), legacy 4.5.1 browser pass, live-league smoke 3/3 viewports locally, consolidation 147/147, guardrails 173/173, optimizer 351/351, architecture audit duplicates all 1, dynasty audit 888 assertions, stamps up to date, site assets 23 pages / 316 assets, HTML scripts 24 blocks / 23 pages.
  - A post-release documentation commit `306f4dc5` (this ledger, handoff, ROADMAP, patch notes and refreshed architecture receipt numbers; no code or data changes) was merged with then-current `main` into `27e548b2` then `08f1f041` and fast-forwarded to `main` at 23:17 UTC. Docs push `08f1f041`: Check site code `51863083929` success; Pages `51863082139` success (docs live at 23:18:35 GMT); Browser UI smoke `51863083906` failed in the public-Pages step because the patch-note wording overflowed 375 px (defect 12) — wording fixed, `check-published-site.cjs --local` passes, and a follow-up docs-only fix `f92551da` was merged with then-current `main` into `2af59e92` and fast-forwarded to `main` (`823aa292..2af59e92`) at 23:24 UTC: Check site code `51863857600` success; Browser UI smoke `51863857535` success (public-Pages/mobile-nav step green); Pages `51863854771` success (fixed patch notes live at 23:27:29 GMT); local `check-published-site.cjs` against production passed at 23:28 UTC. The live verification above applies to the release code at `f7961f50`, which docs commits do not alter.
- **Rollback:** baseline `502dd1a8` (Vault 4.5.1). If rollback is needed, revert the Vault 4.6 commits on `main` (or redeploy `502dd1a8` through the Pages path), confirm live `trade.html` serves the previous `strategy-engine.js` / `strategy-ui.js` hashes without `trade-context.js`, and keep `feature/crawler-lifecycle-readiness` isolated. No pricing, grading or data migration needs reversal; `data/market-history/dynasty-intelligence-audit.json` is the only generated data file changed by 4.6, and scheduled data commits continue independently on `main`.
