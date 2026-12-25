# Vault 4.5 — Dynasty strategy, simulation and optimization

Baseline: deployed Vault 4.4.1 `main` at `6a5b891b` (`6a5b891bce1000c867802083cdacb469da75a7e4`).
Branch: `feature/vault-4-5-strategy-simulation`.
Milestones: `8bfc250b` shared engine; `a561efbc` validation/benchmarks/browser artifacts; `2a40f9ba` page integration and asset stamps; `ade06883` CI wiring. Rollback baseline: `6a5b891b`.

This release adds a universal strategy layer and wires it into existing Vault pages. League of Gold and Skat Pack are validation cases only; no league ID, team name or manager is hardcoded in the engine. Vault Values, official pricing, grading weights, scheduled updates, API limits, permissions and crawler isolation are unchanged. No crawler, bulk collection, paid service, private database or new API-limit increase was used.

## Phase status (truthful delivery state)

| Phase | Status | What was delivered and what remains |
|---|---|---|
| 1 Shared strategy engine | Implemented | `strategy-engine.js` exposes eight objectives, league-relative team metrics and a separate franchise assessment. No win-loss-only classification and no invented probabilities. |
| 2 Trade optimization | Implemented, bounded | Proposed package comparison, do-nothing baseline, lower-cost/removal/substitution/consolidation/multi-need/pick-retention/veteran-conversion/undervalued/depth categories, Pareto frontier with dominated identification, complete enumeration for tiny pools, cooperative evaluation/deadline budgets. Acceptance is never assumed. Some category heuristics are bounded sampling, not proof of global optimality outside exhaustive mode. |
| 3 Partner intelligence | Implemented, bounded | Every eligible active franchise is scored for compatibility, mutual packages, expendable depth and capital/age direction. Willingness to trade is always reported unknown; package evaluation is bounded by reported max-partner-evaluations/deadline. |
| 4 Scenario simulator | Implemented | Integrated Trade Lab hypothetical workspace: sequential trades, undo/reset, save/load/switch localStorage scenarios, comparison with keep-roster, legal lineup/depth/needs/age/pick/market/concentration deltas, explicit limitations. Real roster and Sleeper state are never mutated. |
| 5 Probability research | Research complete; new probability models offline | Audited `Vault.simulateSeason`/`simulateBracket` mechanics and documented why no calibrated holdout evidence exists. No new percentages were published. Deterministic zero-variance outlook is available and explicitly not a probability. Calibrated playoff/seeding/championship/remaining-season/transaction-improvement/contention-window probabilities remain offline. |
| 6 Unified player intelligence | Implemented; shared across UI | `playerEvidence` contract covers market value/trend, actual production, starter-quality weeks, replacement-adjusted production, consistency, availability/injury, age/career history, positional scarcity, observed trade activity/liquidity, comparable players and production relative to acquisition price. Used by Player Rankings/card, Compare, Market, Calculator/Trade Lab, Coach and Team Analyzer. Missing evidence stays explicit. Legacy page-specific calculations were not all deleted (see Phase 11). |
| 7 Draft intelligence | Partial | Descriptive multi-class rookie production by round/class/format (selections, covered, coverage, PPG, useful weeks per covered selection), draft-capital concentration/HHI, unresolved future rights and explicit supported/unsupported questions. Current public cohort files lack position and exact slot; startup-draft performance, drafting-vs-veterans, trade-up/down, acquired-pick outcomes (without a supplied receipt) and championship-construction recommendations remain unsupported/offline. |
| 8 Manager effectiveness | Partial-to-implemented for requested remaining work | Managers adds decision-vs-outcome evidence (at-trade market edge, timing evidence, positive/negative trade counts), joint portfolio bridge (positive + negative offsets, observed-period), per-trade allocated contributions, direct-reversal vs joint measures, and `tradeInvestment` reuse. Complete-lifetime and observed-period returns stay separate; no composite grade; waiver churn is not automatically penalized. Deep draft effectiveness, FAAB efficiency, roster churn and franchise-development metrics remain with the existing scorecard rather than a new unified manager model. |
| 9 Gold/Skat Pack benchmark | Implemented from stored receipt, zero new API requests | Independent verification of chain, earlier Charbonnet spell, Taylor/Nico portfolio and offsets, market sacrifice vs realized production. Contemporaneous pre-trade roster-need evaluation remains `partial-unavailable-for-full-roster-needs` with `futureInfoExcluded:true` because the stored receipt has no dated pre-trade rosters/projections. No future information was fabricated. |
| 10 Transitions/dispersal | Implemented generically, hypothetical only | Vacant franchise rejection/exclusion, manager replacement/co-ownership identity fields, contraction/expansion, explicit dispersal assignments and snake/auction boards, budgets, dissolved-franchise pick rights, roster-ID changes, rookie draft before dispersal, continuity and conservation checks. Missing ownership/rules raise explicit errors instead of inference. No real league was changed. |
| 11 Product consolidation | Partial | Trade Lab lives inside existing Trade/Calculator/Coach flow; Coach work view links into the same optimizer; evidence is a single shared line/block; Today/Team Analyzer/Managers add compact conclusions with expandable detail; Draft intelligence lives in Draft Center. Deep links preserved. The 23-page audit and removal/merger of legacy duplicate report sections was not completed; old calculations still feed existing sections. |
| 12 Engineering protection | Implemented | Reuses `vault-contracts.js`, `vault-core.js` lineup/trade math, `DynastyIntelligence`, verified ownership and strict unknown handling; no value silently zeroed; new engines tested against independent reconstruction and property tests. |
| 13 Performance/reliability | Measured and bounded | Engine benchmark, 4.4.1 foundation before/after budgets, memory retention, payload/gzip and real-league Chromium responsiveness/accessibility recorded. Bounded search uses cooperative wall-clock checks (assembly overhead can exceed the deadline by a few milliseconds). Local static transfer counts are not production CDN measurements; field web-vitals were not remeasured. |
| 14 Validation/research | Implemented; limitations listed | 17/17 engine checks, 7 league-validation groups, Gold/Skat Pack stored receipt, synthetic Gold8/Montana/unusual-format fixtures, vacancies, contraction/dispersal, sequential scenarios, missing evidence and optimizer exhaustive reference. Selected leagues are not population evidence. |
| 15 Release protection | Released and deployed | Milestones committed separately; local full check-site list (71 steps), independent checks, foundation/security/performance budgets, Chromium UI/phase-two/long-session and real-league browser checks passed before release. PR #85 merged at `fd1cf9e6`; hosted PR Check site/Browser UI smoke/Live Sleeper acceptance and post-merge Check site/Browser UI smoke/Control receipts passed; hosted WebKit dispatch succeeded; Pages build `51719710806` succeeded on `99f24cb8`; live hashes and real-league functionality verified. Full record in `docs/ROADMAP.md` and handoff. |
| 16 Copyable handoff | Delivered | `docs/audit/vault45/VAULT45_HANDOFF.txt` is the durable plain-text report. |

## Shared engine architecture

`strategy-engine.js` is a UMD factory: Node `require('./strategy-engine.js')(Vault, VaultContracts, { DynastyIntelligence })`; browser `VaultStrategy = factory(Vault, VaultContracts)`. Browser loading reads the classic-script lexical `Vault` binding as well as the window property. The engine is pure: inputs are normalized copies; no input team, roster, pick or league object is mutated.

Main exports: `normalizeTeam(s)`, `computeTeamMetrics`, `assessLeague`, `assessTeam`, `validateTrade`, `applyTrade`, `optimizeTrades`, `partnerIntelligence`, `createScenario`/`replayScenario`/`applyScenarioTrade`/`undoScenario`/`resetScenario`/`evaluateScenario`/`compareScenarios`, `playerEvidence`/`renderPlayerEvidenceHtml`, `rookieProductionAnalysis`/`unresolvedFutureDraftRights`/`draftCapitalConcentration`/`draftIntelligence`, `managerEffectiveness`/`renderManagerEffectivenessHtml`, `dispersalBoard`/`transitionPlan`/`applyDispersal`, `probabilityResearch`, `deterministicOutlook`, `validateGoldReceipt`, `evaluateSkatPackPortfolio`.

Defaults: 240 candidate evaluations and 350 ms candidate deadline; 48 partner evaluations and 500 ms partner deadline; scenario step cap 24. These limits are returned in `search.limits`; truncation is returned as `search.truncated` with `truncationReason`. A tiny legal package space (≤400 combinations, package size up to 4) is additionally fully enumerated inside the same budget and flagged `smallPoolComplete` only if the complete pass finished.

### Objective policies

Eight transparent provisional policies: championship contention, retooling, rebuilding, maintaining the current roster, consolidating depth, accumulating draft capital, selling depreciating assets, acquiring productive undervalued assets. Each is a published weight vector over measured deltas (lineup production, depth/reserve, future production/youth, known capital value, market value, need fill, concentration, pick retention, etc.). They are decision policies, not fitted predictions or probabilities, and do not alter official grading weights. The manager-selected objective is kept separate from `assessment.recommendedObjective` and its rationale/criteria.

### Team metrics and trade legality

Team strength is computed relative to the actual league: legal starting lineup using shared `Vault` lineup slot rules, lineup projected PPG, depth/reserve production, positional starter quality and need shares, age profile, known vs unpriced draft capital, concentration/HHI, standings context and available projections. Unknown values stay unknown (`valueKnown:false`, `ppgKnown:false`, etc.) and are never used as zero evidence.

`validateTrade` checks actual asset ownership, canonical player/pick keys, duplicate assets, roster size limits, pick ownership and movement legality, and inactive/vacant franchises. `applyTrade` revalidates and returns new normalized team snapshots. Shared lineup/trade math is reused rather than forked.

### Optimizer

The optimizer always evaluates the proposed trade (if valid), variants removing compensation, substitutions from the same side's assets, cheaper comparable players/picks, starter-vs-bench expendability, pick retention, veteran-to-future-capital conversions, undervalued acquisitions, two-for-one/three-for-one consolidations, multi-need packages and depth-protection packages. Generic single-piece and two-for-one coverage catches shallow/small pools. Exhaustive mode enumerates all non-empty packages up to `maxPackageSize` per side.

Each valid candidate is a full hypothetical trade producing a measured outcome and objective utility. The Pareto frontier compares valid candidates **plus doing nothing** on multi-objective dimensions; dominated candidates remain listed with their dominator keys. The recommended action is the best measured alternative or do-nothing with an explicit rationale and an `acceptanceAssumption:false` flag. No recommendation implies an opposing manager will accept.

### Partner intelligence

Every active franchise (vacant/archived excluded, never suggested as a partner) is assessed for positional surplus/need complementarity, age direction, future capital, expendable depth, and mutual improvement packages. The output separates measured roster compatibility from `willingness:'unknown'`. Partner packages are bounded hypotheticals; scan output reports eligibility, exclusions, mutual packages, evaluation count, runtime and truncation.

### Scenario workspace

A scenario is an isolated deep copy of normalized teams with a baseline snapshot and a trade log. Each applied trade is validated against the scenario's current ownership and roster state, preventing duplicates, illegal ownership, invalid pick movement and double counting. Steps are replayable; undo drops the last step and re-evaluates; reset returns to baseline; saved scenarios store trade steps (not league data) under `vault_strategy_scenarios_v1_<leagueId>_<myId>` in browser localStorage. Evaluation returns baseline/current/delta metrics, legal lineup changes, position needs before/after, unresolved future draft rights, all-team effects, trades and limitations. Actual rosters are never changed and no transaction endpoint is called.

### Unified player evidence

`playerEvidence(player, context)` returns explicit sections and unknown reasons: market value and trend (from supplied series), actual production, starter-quality weeks, replacement-adjusted/VORP production, scoring consistency, availability/injury, age and career progression, positional scarcity, observed trade activity/liquidity, comparable players and production relative to acquisition price. Historical descriptive evidence is not converted into an unsupported future projection. `renderPlayerEvidenceHtml` is the shared rendering helper used across pages.

### Draft intelligence

`rookieProductionAnalysis` aggregates existing checked-in cohort books (2021–2025 classes for Gold in the UI) filtered by league size/QB/PPR/TEP, computing weighted descriptive PPG and useful weeks per **covered** selection, coverage rates, uncovered counts and class rows. Totals are selections/covered/coverage/cohort count, never independent-sample confidence claims. Concentration uses known pick market values only (top share, top-two share, HHI) and excludes unpriced rights from the price denominator while reporting them separately. `unresolvedFutureDraftRights` reports unpriced/unknown-season/round/original picks as unresolved rights, never zero value. Unsupported questions are listed explicitly in `draftIntelligence.unsupported`.

### Manager effectiveness

`managerEffectiveness(state, rosterId)` wraps `DynastyIntelligence.managerScorecard` and `tradeInvestment`. It reports at-trade decision evidence separately from eventual outcomes, counts market-verified vs unverified trades and positive/negative/neutral edges, summarizes timing evidence, builds per-trade allocated regular-season win contributions, and reconciles positive + negative sums to the joint portfolio reported net (bridge residual). Direct standalone reversal and joint portfolio allocation are kept separate. Complete-lifetime and observed-period scopes are labelled; no composite grade is produced. UI adds this to the existing Managers detail before the existing scorecard.

### Transitions and dispersal

`transitionPlan` handles vacant franchises, manager replacement/co-ownership metadata, expansion/contraction, roster-ID changes, dissolved-franchise future picks and optional explicit dispersal. Dispersal boards allocate snake or auction slots with explicit budgets; asset keys must be canonical members of the dissolved pool. Unresolved assets/rights are listed top-level and never silently dropped. Conservation checks verify player/pick counts before and after, and `applyDispersal` produces a hypothetical plan/snapshot rather than modifying a league. Missing transition rules or ownership raise explicit error codes.

### Probability research and deterministic outlook

Existing `Vault.simulateSeason`/`simulateBracket` mechanisms were audited: single fixed relative dispersion parameter (`sigmaPct` default 0.22), blended team-week strength, shared draws for head-to-head/median dependence, seeded bracket draws and aggregate odds calibration. No repository artifact establishes chronological league-separated holdout calibration, separate schedule vs player-performance variance, or empirical calibration for new championship/seeding/playoff claims. Therefore new probability publication is offline (`publishedNewPercentages:false`), unresolved items are listed, and `deterministicOutlook` provides only a zero-variance mean-score scenario explicitly labelled not a probability.

### Gold/Skat Pack benchmark

`validateGoldReceipt` independently checks the stored validated receipt (no Sleeper calls): startup 10.06 Jared Goff, rookie 3.03 Kaytron Allen, Goff+Allen→Rashee Rice, startup 18.06 Kenny Gainwell, Rice+Gainwell→Zach Charbonnet + 2027 R3 + 2028 R2; 5 assets, 12 spells, 4 components, 3 trades; earlier Charbonnet ownership spell (2026-04-13) and later reacquisition spell (2026-12-06) remain distinct. `evaluateSkatPackPortfolio` recomputes Taylor/Nico joint allocated +5.3928 regular-season win equivalents, non-JT net −5.3928, 7 offsetting negative trades, direct reversal 14 weeks observed / 4 changed weeks / 3 head-to-head / 2 median / 5 total changed games, 12 positive-sacrifice trades totaling 15,887 (JT/Nico 6,014), classifications and at-time buckets. Direct reversal and joint portfolio remain separate counterfactual measures, not causal facts. Contemporaneous roster-need fit stays explicitly partial-unavailable with future information excluded.

## Page integration and consolidation

- **Trade / Calculator / Coach:** dynamic `#strategyLab` after the calculator (`gridColumn:1 / -1`, hidden until data ready) with assessment, objective selection, partner selection, optimize, league-wide scan, alternatives/proposed rows, Load in calculator, Add to scenario, partner intelligence and scenario workspace. Existing calculator refresh hooks re-render the lab. Coach adds "Optimize in Strategy Lab" in the work view; it closes Coach and runs the optimizer for the same partner in Trade Lab. Main actions use compiled `btn-gold-solid`; no uncompiled arbitrary button classes.
- **Player card / Player Rankings:** `#pcEvidence` renders the shared evidence contract after the card's weekly data loads; rankings opens the same card.
- **Compare:** one shared evidence line per card, no additional long report card.
- **Market:** lookup panel renders the same evidence block when a player is selected, reusing the existing trend series and observed-trade sample.
- **Team Analyzer / Today:** compact strategy assessment/glance with expandable criteria; links to full detail; no new long report.
- **Draft:** Draft Center's rookie evidence section loads existing cohort classes on open and renders class/round/rights/concentration summaries plus supported/unsupported questions.
- **Managers:** decision-vs-outcome effectiveness block before the existing scorecard.

Stamped pages include the direct edits and pages whose player-card/engine hash changed (`app`, `league_history`, `playoffs`, `trade_database`, `trade_grades`, `trade_lab`, `weekly_recap`, etc.).

## Validation results

- `node scripts/check-strategy-engine.js --json`: **17/17 passed**, artifact `docs/audit/vault45/strategy-engine-check.json` (objectives, league-relative assessment separated from selected objective, legality/duplication, optimizer categories/do-nothing/Pareto/budgets/exhaustive, partner mutual/exclusion, scenario sequential/undo/reset/real-roster-unchanged, player evidence unknown preservation, draft concentration/unresolved rights, manager bridge/no composite grade, transitions conservation/dispersal budgets, probability offline/deterministic no odds, Gold receipt/Skat Pack).
- `node scripts/check-vault45-validation.js`: **7/7 groups passed**, artifact `data/market-history/vault45-strategy-validation.json`:
  - `goldSkatPack`: chain 12 checks passed; portfolio +5.3928 / −5.3928 / 0 allocated total; 7 offsetting trades; direct reversal 4 changed weeks (3 head, 2 median, 5 changed games); 12 positive-sacrifice trades 15,887 (JT 6,014); preceding bounds verified.
  - `formats`: synthetic Gold8 (8-team SF 0.5 TEP), Montana (10-team 1QB K/DEF) and unusual 14-team 2QB/6pt pass TD/0.25 PPR/1.5 TEP/K/DEF/IDP fixtures; assessment + optimizer + partner scan each.
  - `vacantFranchise`: 5 eligible of 7, 2 vacant excluded, vacant partner rejected `vacant-franchise`.
  - `missingEvidence`: unknown value/age/projection stay unknown; unresolved picks reported, not zeroed.
  - `contractionDispersal`: 10→8 with partial explicit dispersal; 160 before → 134 active + 32 inactive snapshot players, conserved; 26 unresolved dissolved players + 1 unresolved future right listed; roster-ID change; 36-slot snake board; auction over-budget rejected; void picks handled.
  - `scenarioSequential`: sequential trade, duplicate/illegal rejection, undo/reset, double-count prevention, real roster unchanged.
  - `optimizerReference`: exhaustive 49 evaluations equals independent reconstruction 49 valid candidates, 11 frontier, 38 dominated, runtime ~47 ms on the unusual-format fixture.
- Independent engine property checks confirm source non-mutation, bounded search metadata, deterministic seeds and Pareto/do-nothing invariants.

## Performance

### Foundation before/after (baseline `6a5b891b`, 3 pairs × 5 rounds median-of-pair-medians)

`docs/audit/vault45/performance-foundation-45.json`, all 11 regression budgets pass. Examples (before → after ms): optimalLineupDetail 3.332→3.138; simulateTrade 35.108→35.098; weekPpgs cache hit 0.255→0.280; missedGameCost cache hit 0.452→0.422; rosterConstruction 2.385→1.861; liveEvidence+leagueSummary 7.791→8.323; teamImpact.pieces 0.205→0.101; lifecycle build 12 teams 0.818→1.000; lifecycle populated 34.966→33.567; tradeActionBrief 2.632→2.540; rebuild brief 2.794→2.388. Caches preserved (one build/199 hits; varying inputs 200 builds). Memory after warm 9.92 MB, peak 17.94 MB, retained 0.

### Strategy engine (`docs/audit/vault45/strategy-performance-45.json`)

Public fixtures (not league data); single-run averages on the test VM (node v24.22.1, warm-up then fixed iterations). Values vary with host load:

- assessLeague 10 teams: ~14.1 ms/op (range across runs 9.2–14.1).
- optimizeTrades 8 teams, 240/350 ms budget: ~241 ms/op; 14-team large league: ~364 ms/op (last run; 310–364 across runs). Cooperative deadline checks plus post-search Pareto/report assembly explain small overshoot; browser optimizer reported 353.6–354.3 ms engine runtime and `truncated:'deadline'` on the real 10-team league.
- partnerIntelligence 10 teams, 48/500 ms budget: ~12.2 ms/op.
- scenario fresh + 3 sequential trades + evaluate: ~29.1 ms/op.
- playerEvidence 6 players: ~0.039 ms/op.
- transitionPlan 10→8 partial explicit dispersal: ~1.07 ms/op.
- Search quality small 4×4 pool: exhaustive 225 evaluations (~168 ms), 7 frontier / 218 dominated, best utility 10.04538; bounded `maxPackageSize:4` equal 225 evaluations (~160 ms), same frontier/dominated/best utility, 15/15 top candidates overlapped, `truncated:false`.
- Repeated scenario 40 cycles: 40 applied, 0 rejected, p50 ~14.4 ms, p95 ~16.2 ms, max ~16.6 ms, steps 0 after undo, baseline unchanged.
- Memory: after warm 9.41 MB heap, peak 68.05 MB during stress, after GC 9.43 MB, retained after warm 0.023 MB (no evidence of growth across cycles).
- Payload: `strategy-engine.js` 186,797 bytes raw / 46,476 gzip; `strategy-ui.js` 46,796 raw / 12,508 gzip. Page raw/gzip sizes are recorded in the artifact (e.g. trade.html 306,038/91,975; team-analyzer 49,315/16,635; today 34,360/11,434; compare 67,054/21,306; market 81,588/25,632; player_rankings 36,361/11,268; draft 10,758/3,725; managers 75,882/21,954).

### Real-league Chromium acceptance (`docs/audit/vault45/browser-45.json`)

Real League of Gold (`1313454100225990656`, my roster 1) on a local static server with Chromium headless: 0 page errors, 0 axe violations in Trade Lab at 390 and 1280 px (WCAG A/AA + best-practice), no horizontal overflow (`scrollWidth == innerWidth`) on Trade Lab, Team Analyzer, Today, Compare, Player Rankings, Market, Draft and Managers at 390 px. Optimizer found 5 candidate cards, reported 103 evaluations / 354.3 ms at 390 and 112 / 353.6 ms at 1280 with deadline truncation; partner scan found 9 eligible, 0 excluded, 2 mutual-package franchises, 23 evaluations (~69–77 ms). Trade page loaded 70 requests / 11.38 MB (1280) and 92 / 11.66 MB (390) local unminified bytes (includes public data and third-party assets); this is not a production transfer measurement. Repeated add/undo through real DOM buttons completed 20 cycles with baseline preserved and empty-form rejection. New sections were present and error-free on all modified pages. Existing console CORS noise from `vault-roster-audit...workers.dev` was filtered as pre-existing.

## Testing and checks run

- Local full `check-site.yml` step list (71 extracted steps incl. 20-test raw loop, syntax loop, stamps, site assets, foundation/security/performance budgets, workflow security, HTML inline scripts): exit 0. `check-html-scripts.js`: 24 blocks/23 pages. `stamp-assets.js --check`: up to date. `check-core-loads.js`: pass. `check-math.js`: "Math unchanged".
- `check-browser-ui.cjs` (12/12 at 320/390/768/1280), `check-phase-two-browser.cjs`, `check-long-session-441.cjs chromium` (118 interactions, p95 99 ms, max 115 ms, DOM max 1,482, heap 8.05→15.64 MB, 0 errors): pass locally.
- `check-vault45-browser.cjs`: pass, artifact above.
- Hosted CI, hosted WebKit, PR merge and deployment verification: PR #85 merged at `fd1cf9e6`; PR checks Check site `51719300145`, Chromium `51719300138`, Live Sleeper `51719300127` passed; post-merge Check site `51719522718`, Browser UI smoke `51719522745`, Control receipts `51719522817` passed; WebKit dispatch `51719530773` succeeded; Pages build `51719710806` succeeded on `99f24cb8`. Live `strategy-engine.js`/`strategy-ui.js` hashes and trade stamps match local; live Chromium Gold Trade Lab optimizer/add/undo and evidence/strategy sections on Team Analyzer, Today, Managers, Draft, Market, Compare showed no errors or overflow. Details in roadmap/handoff.

## Known limitations and remaining work

1. **Phase 5 probabilities remain offline.** No chronological league-separated calibration study was run; no new playoff/seeding/championship/remaining-season probabilities are published. Do not promote existing Monte Carlo odds as calibrated.
2. **Phase 7 draft data gaps.** Published cohort aggregates lack position and exact slot; startup-draft outcomes, veteran-vs-rookie draft strategy, trade-up/down, acquired-pick outcomes (without supplied receipt) and championship-construction recommendations are not established. No bulk collection was started.
3. **Phase 8 scope.** Deep waiver/FAAB/roster-churn/franchise-development metrics were not merged into a new manager model; existing scorecard fields remain the source. No composite grade was added.
4. **Phase 9 contemporaneous Skat Pack fit.** Stored receipt lacks dated pre-trade rosters/projections; full roster-need fit stays partial-unavailable, and end-of-season data is not used to judge earlier moves.
5. **Phase 11 consolidation is partial.** Redundant legacy sections/calculations across the 23 pages were not fully removed. New blocks are compact and progressive, but a full deletion/merge pass with deep-link preservation remains.
6. **Optimizer coverage.** Bounded category search is heuristic; outside tiny complete pools and exhaustive mode it does not guarantee the global optimum. Deadlines are cooperative; post-search assembly can overshoot slightly. Default policy weights are transparent provisional utility weights, not empirically calibrated acceptance or prediction models.
7. **Probability/prediction framing.** All projections depend on available inputs and can be missing; deterministic outlook is not odds. No official pricing/grading change was made.
8. **Environment coverage.** Local Chromium plus hosted WebKit only; physical devices, screen readers, local Safari/Firefox and repeat production web-vitals are not verified. Network payload numbers are local unminified counts.
9. **Selected leagues are not population evidence.** Gold/Skat Pack validate scenarios and arithmetic only. Gold8/Montana/unusual formats in validation are synthetic fixtures, not historical simulations of those real leagues.
10. **Transition dispersal** supports explicit assignments and budgets; automated optimal dispersal allocation is not implemented and must not be inferred from missing rules.

## Recommended next steps

1. Run and verify hosted CI, WebKit dispatch, real-league acceptance, then merge and deploy; confirm live stamps/hashes and scheduled updates.
2. Build a chronological, league-clustered calibration study with realistic correlated scoring before promoting any probability model; keep probabilities offline until then.
3. Add position/slot-level draft evidence and verified acquired-pick lifecycle receipts if those questions are needed; otherwise keep unsupported draft strategy questions offline.
4. Complete the Phase 11 page consolidation audit: remove duplicated legacy player/team calculations, merge overlapping report sections, and preserve deep links with browser regressions.
5. Extend manager effectiveness with draft/FAAB/churn attribution only where dated verified evidence supports it; never add a composite grade.
6. If Skat Pack contemporaneous fit is required, supply dated pre-trade roster snapshots and projections as an explicit input; do not backfill with end-of-season data.
7. Keep `feature/crawler-lifecycle-readiness` separate and unmerged; no crawler/API/private-DB work was done here.

## Key files

- `strategy-engine.js`, `strategy-ui.js`
- `scripts/check-strategy-engine.js`, `scripts/check-vault45-validation.js`, `scripts/benchmark-45-strategy.cjs`, `scripts/check-vault45-browser.cjs`
- `docs/audit/vault45/strategy-engine-check.json`, `strategy-performance-45.json`, `performance-foundation-45.json`, `browser-45.json`, `VAULT45_HANDOFF.txt`
- `data/market-history/vault45-strategy-validation.json`
- Modified pages: `trade.html`, `coach.js`, `player-card.js`, `compare.html`, `team-analyzer.html`, `today.html`, `draft.html`, `draft-center.js`, `managers.html`, `market.html`, `player_rankings.html`, plus re-stamped pages.
- CI: `.github/workflows/check-site.yml`, `.github/workflows/browser-smoke.yml`.
