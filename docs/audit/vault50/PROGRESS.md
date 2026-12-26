# Vault 5.0 progress ledger

Status: **PARTIAL SCOPED CHECKPOINT — Vault 5.0 release not complete.**
Started: 2026-12-26. Plan source: `docs/VAULT_5_MASTER_PLAN.md` (commit `c23403b4`, fetched via `git fetch origin docs/vault-5-master-plan`).
Workspace branch: `freebuff/722f80bb0b06528553523aa6` (based on `88e4ef0d`, descendant of `origin/main` `27e6ab8e`). The plan's requested branch name `feature/vault-5-0-intelligence` was not created or pushed because this workspace must stay on its own branch; this deviation is preserved here and in the handoff.

## Baseline

- Pre-change HEAD: `88e4ef0d2f60512dbd77168f4305e0d493502f19` ("Refresh injury details").
- `origin/main`: `27e6ab8e5a645cb0302dfd9515eaec5ab1f4c709`.
- Baseline receipt with historical-receipt hashes: `docs/audit/vault50/baseline.json`.
- Pre-change checks: `check-core-loads.js` passed; `check-math.js` passed ("Math unchanged"); `check-vault46-optimizer.js` passed; `check-vault46-guardrails.js` passed.
- Graphite/gold design, deep links, official pricing, Vault Values and official grading weights were not changed. No Sleeper writes, paid services, crawlers or API limit changes.
- Environment limits: no `node_modules`/Chromium in sandbox, so browser/visual/mobile/accessibility/screenshot checks did not run. The workspace branch was pushed to origin on 2026-12-26 to preserve the checkpoint; no PR, hosted CI, merge or deployment ran.

## Milestones

- Milestone A (code, scripts, receipts, docs): `7576eec4fca912bf58dda6ac69646d95e2239e89` — engine/UI changes, new Vault 5.0 scripts and receipts, `docs/vault-5-0.md`, `docs/ROADMAP.md`, initial ledger and baseline.
- Milestone B (ledger/roadmap finalization): `f46b7e68` — commit that added the checkpoint handoff and updated this ledger. The workspace branch `freebuff/722f80bb0b06528553523aa6` was pushed to `origin` at this commit for preservation (no PR/CI/merge/deploy).
- Milestone C (continuation): `045f1445` — phase 4 objective fixtures and phase 5 robustness stress matrix, truncated no-suitable rationale fix, refreshed Vault 5.0 receipts and updated docs.
- Milestone D (analytical engine sprint, Milestone 1): the commit containing this line (see `git log -1`) — confirmed optimizer Pareto-ordering defect fixed: recommendation-mode eligibility is applied before the feasible recommendation frontier; unrestricted diagnostic frontier kept separately in `result.pareto` (`diagnosticParetoEfficient`/`diagnosticDominatedBy`) and `result.pareto.feasible` (`paretoEfficient`/`dominatedBy`); `partnerIntelligence` reports `packageSearch.diagnosticPareto` and `packageSearch.feasiblePareto`. Also fixed `two-for-one` generator ignoring `maxPackageSize`/`maxPerSide` (found while validating the frontier). New independent regression `scripts/check-vault50-pareto.js` 7/7 (`docs/audit/vault50/pareto-frontiers.json`) with exhaustive independent dominance reference, mode-ineligible dominator exclusion, partner frontier separation and sync/job parity. Legacy pinned 4.6 optimizer 351/351, 4.5.1 strategy 19/19 and 4.5 validation pass; robustness expectation updated to the corrected feasible frontier (3 eligible packages, rescued 1).
- No historical Vault 4.5/4.6 receipts were kept overwritten: scripts that rewrite them were restored to HEAD content after validation. New receipts live under `docs/audit/vault50/`.

## Phase status (all 33 phases)

| Phase | Title | Status | Evidence / gaps |
| ---: | --- | --- | --- |
| 1 | Recommendation realism | Completed | Three versioned modes (`balanced` default, `strategic`, `max-benefit`) in `strategy-optimizer.js`; Goedert/Gibbs+first fixture (2,737 for 11,620+3,000; net 11,883; 136.92% apart = Unfair) never recommended in balanced/strategic; max-benefit discloses partner downside; UI mode selector; `scripts/check-vault50-recommendations.js` 9/9. Fairness thresholds reuse `Vault.fairnessBucket` (14/41) as a separate policy-side band, no grading change. |
| 2 | Two-sided trade optimization | Partial | Existing two-sided categories, partner benefit/cost disclosure, incomplete-partner subtotal, protected constraints and do-nothing retained; mode eligibility adds balanced mutual/competing requirement, strategic cost disclosure, max-benefit disclosure. Separated unrestricted diagnostic and feasible recommendation frontiers now compute mode eligibility before feasible Pareto dominance; constrained Pareto/mutual-frontier/min-side/lexicographic method comparison not yet implemented. |
| 3 | Objective normalization | Partial | New default `vault50-bounded-v1` (`c/(1+|c|)`, weights unchanged), legacy `vault46-provisional` pinned for 4.5/4.6 receipts; audit compares linear vs bounded vs log1p on 17 candidates: depreciation leverage 0.184→0.117 relative to lineup, other components rise relative; bounded top differs from legacy; ±25% stress instability legacy 1/14, bounded 0/14; parity error 1.4e-5. Percentile/league-relative/replacement-relative transforms not implemented. Receipts: `docs/audit/vault50/objective-normalization.{json,md}`. |
| 4 | Eight meaningful strategy objectives | Partial | New `scripts/check-vault50-objectives.js` passes 7/7 and writes `docs/audit/vault50/objectives.json`: all eight objectives expose distinct provisional weight vectors, rank non-dominated measured outcomes in max-benefit exploration mode with sensitivity and no acceptance probability, keep engine assessment separate from manager selection, explain legitimate agreement groups versus contend/rebuild conflict, respond to aging input (all eight utilities change; six change top package), and block all eight when manager evidence is incomplete. Each objective is exercised on the shared fair fixture plus changed/incomplete variants; dedicated isolated edge-case fixtures per objective (retain-only flexibility, surplus-to-starters, capital-accounting, depreciation opportunity cost, undervalued comparables) are still missing. |
| 5 | Decision robustness | Partial | New `scripts/audit-vault50-robustness.js` passes 8/8 and writes `docs/audit/vault50/robustness.{json,md}`: deterministic fixed-budget stress matrix on the synthetic fair fixture. Base balanced `player:t1-wr2=>player:t2-wr2` (8.4656% apart, Fair, top-two margin 0.28046) is robust to symmetric ±10% price/projection shifts, +25% pick marks and explicit legacy linear policy; changes under single-asset ±10% mark shocks (incoming +10%, outgoing −10%) and mode changes; blocked by incomplete partner evidence (null utility, known subtotal); tight 8-evaluation budget returns do-nothing with explicit truncation/non-proof disclosure. Overall classification: assumption-dependent. Fixed a missing disclosure: truncated do-nothing rationale now states the search was truncated and does not prove no suitable package exists in the full pool. Replacement, availability, depth and timeline stresses plus near-tie plain-language UI examples remain untested. |
| 6 | Optimizer quality and performance | Partial | 4.6 optimizer search/benchmark assertions pass under explicit legacy policy/mode pinning; bounded default mode filters candidates before ranking; feasible frontier ordering fixed (mode eligibility before dominance) and two-for-one package-size bound fixed. No new equal-evaluation/equal-time mode benchmark, frontier recall table or memory measurement yet. |
| 7 | Universal asset lifecycle visualization | Not started | Existing 4.6 selected lifecycle benchmark untouched; no Vault 5.0 lifecycle integration. |
| 8 | Hypothetical commissioner transition and dispersal | Partial | `transitionPlan` schema `vault-league-transition-v2` adds `structurallyValid`, `readyForHypotheticalExecution`, `status`, `completeness`; `ok` is no longer true with requiresRules/unresolved assets; future pick rights explicitly assigned in dispersal excluded from unresolved future rights; explicit unresolved future right rule required; conservation-failure/invalid-plan distinct. No transition UI changes; auction/readiness flows rely on existing checks (`check-vault46-guardrails.js` 173/173). |
| 9 | Trading workspace and architecture consolidation | Partial | Recommendation mode persisted in `trade-context.js` (optional field + `vctx_mode` query support) and restored in Strategy Lab; no full 23-page responsibility matrix, lifecycle extraction or trade_lab/trade_database consolidation. |
| 10 | Shared data loading and cache | Not started | No Vault 5.0 changes. |
| 11 | Mobile experience and accessibility | Not started | Mode selector has an explicit `aria-label`; no visual, mobile, keyboard, screen-reader or target-size audit performed (no browser). |
| 12 | Real-league validation | Not started | Goedert/Gibbs fixture is synthetic and not a price update; no Gold live-league validation ran (no network/browser authorization in this session). |
| 13 | Performance in production and equivalent workloads | Not started | No new timing/browser/field measurements. |
| 14 | Independent validation gates | Partial | Focused Node checks pass (see Tests); full check-site set, browser widths, hosted WebKit, axe/keyboard and hosted CI did not run. |
| 15 | Release workflow | Blocked | No remote push, PR, hosted CI, merge or Pages deployment; release gates not satisfied. Workspace branch isolation also prevented creating/pushing `feature/vault-5-0-intelligence`. |
| 16 | Durable documentation | Partial | Added this ledger, `docs/vault-5-0.md`, baseline/recommendations/policy/registry receipts, handoff and ROADMAP entry. Missing architecture/performance/screenshots/research-readiness/rollback docs; Patch Notes not updated because no release. |
| 17 | Full analytical registry (begin at outset) | Partial | `scripts/build-vault50-registry.js` builds machine-readable `docs/audit/vault50/analytical-registry.{json,md}` with 32 major functions across Vault core, strategy core/optimizer, lifecycle, dynasty intelligence, team impact, league intelligence, trade outcomes, manager audit and package pricing; all 32 exist, 6/6 live independent checks pass. Not every helper/page function is inventoried; confirmed defects listed. |
| 18 | Player intelligence | Not started | No Vault 5.0 audit/implementation. |
| 19 | Roster construction | Not started | No Vault 5.0 audit/implementation. |
| 20 | Competitive window | Not started | No Vault 5.0 audit/implementation. |
| 21 | Actual trade analysis (not just recommendations) | Not started | No Vault 5.0 audit/implementation. |
| 22 | Actual competitive outcome attribution | Not started | No Vault 5.0 audit/implementation; existing Gold/Taylor-Nico receipts unchanged. |
| 23 | Investment and capital | Not started | No Vault 5.0 audit/implementation. |
| 24 | Manager effectiveness (no composite grade) | Not started | No Vault 5.0 audit/implementation. |
| 25 | Draft intelligence | Not started | No Vault 5.0 audit/implementation. |
| 26 | League economy and competition | Not started | No Vault 5.0 audit/implementation. |
| 27 | Probability/simulation audit | Not started | Existing probability/offline research checks pass in `check-strategy-engine.js`; no new simulation/probability validation. |
| 28 | Historical research and evidence guardrails | Not started | No new research receipts; existing historical check scripts were used as part of guardrails validation only. |
| 29 | Cross-engine mathematical parity | Partial | Added bounded-policy raw/normalized parity, sync/job balanced parity, mode defaults and transition v2 status parity in `check-vault50-recommendations.js`; `check-vault50-pareto.js` adds independent exhaustive dominance parity, diagnostic/feasible frontier parity and sync/job frontier parity. Full cross-engine matrix (team impact, outcomes, lifecycle, Calculator/Coach/Managers/Draft) not yet complete. |
| 30 | Explainable analytics and IA | Partial | Trade optimizer UI shows mode selection, mode/policy labels, data attributes for mode/policy/no-suitable, no-suitable rationale and partner disclosure; four-level disclosure and full IA review not done. |
| 31 | Full product and visual overhaul | Not started | No visual review or before/after screenshots; graphite/gold preserved by minimal inline controls/classes. |
| 32 | Complete independent analytical validation | Partial | New recommendations, policy and registry checks pass; no independent reviewer pass, browser validation or full prior-release gates. |
| 33 | Vault 5.0 release and final handoff | Blocked | Release withheld. Consolidated checkpoint handoff saved to `docs/audit/vault50/VAULT50_HANDOFF.txt`; no production release or deployment claim. |

## Confirmed source defects and fixes

1. **`transitionPlan` reported `ok:true` with non-empty `requiresRules` or unresolved assignments/expansion.** Fixed: v2 status model and `readyForHypotheticalExecution`; `ok` only true when ready or structurally valid with no requested change. Evidence: `check-vault50-recommendations.js`, `check-strategy-engine.js`, `check-vault46-guardrails.js`.
2. **Dispersal-assigned dissolved pick still counted as unresolved future pick right.** Fixed: assigned pick keys excluded from `unresolvedFuturePickRights`; other teams' picks with dissolved originals still require explicit treatment. Evidence: `check-strategy-engine.js`, `check-vault50-recommendations.js`.
3. **Objective policy leverage asymmetry (policy risk, not official pricing defect).** Legacy linear component leverage measured high (4.6 receipt: depreciation 2.17× lineup). Bounded policy reduces depreciation relative leverage in the 5.0 audit but redistributes leverage to other components; documented, versioned and not described as a uniform calibration. Evidence: `docs/audit/vault50/objective-normalization.json`.
4. **Truncated do-nothing rationale did not say the search was incomplete.** A bounded search returning do-nothing could read as proof that no suitable package exists. Fixed in `strategy-optimizer.js`: when a do-nothing result comes from an incomplete/truncated search, the rationale now states the truncation/cause and that it does not prove no suitable or better package exists in the full pool. Evidence: `scripts/audit-vault50-robustness.js` (8-evaluation budget check).
5. **Pareto dominance was computed before recommendation-mode eligibility filtering.** In the synchronous optimizer and in `partnerIntelligence`, a mode-ineligible package (Unfair market, partner-negative, partner evidence incomplete, etc.) could dominate and remove a feasible recommendation and alternatives. Fixed: eligibility is applied first; the feasible recommendation frontier competes only mode-eligible, safety-passing packages with do-nothing; the unrestricted diagnostic frontier remains separately reported (`result.pareto` vs `result.pareto.feasible`; candidates carry `diagnosticParetoEfficient`/`diagnosticDominatedBy` separately from `paretoEfficient`/`dominatedBy`). On the one-for-one FAIR fixture the feasible frontier contains 3 packages, 1 rescued from diagnostic domination; partnerIntelligence rescues `player:cm5=>player:cp7` from an Unfair dominator. Evidence: `scripts/check-vault50-pareto.js`, `docs/audit/vault50/pareto-frontiers.json`; legacy pinned checks pass unchanged (4.6 optimizer 351/351, 4.5.1 strategy 19/19, 4.5 validation).
6. **Two-for-one category generator ignored the package-size bound.** With `maxPerSide:1`/`maxPackageSize:1`, the bounded category generator still produced a two-asset outgoing package; once mode eligibility was applied before Pareto this out-of-bounds package surfaced as a balanced recommendation. Fixed in `strategy-optimizer.js`: the two-for-one generator requires `wantMax >= 2`; regression verifies every feasible/alternative package respects the bound. Evidence: `scripts/check-vault50-pareto.js`.

## Tests actually run in this checkpoint

Passing:
- `node scripts/check-core-loads.js`
- `node scripts/check-math.js` ("Math unchanged")
- `node scripts/check-strategy-engine.js` (17/17 after v2 status assertion updates)
- `node scripts/check-vault451-strategy.js` (19/19, legacy policy/mode pinned for historical receipt semantics)
- `node scripts/check-vault45-validation.js` (pass, legacy pinned)
- `node scripts/check-vault46-optimizer.js` (pass, legacy pinned; historical receipt restored after run)
- `node scripts/check-vault46-guardrails.js` (173/173, updated status assertions; historical receipt restored after run)
- `node scripts/check-vault46-consolidation.cjs` (147/147; historical receipt restored after run)
- `node scripts/check-vault46-lifecycle-ui.js` (97/97)
- `node scripts/check-site-assets.js`, `node scripts/check-html-scripts.js`, `node scripts/stamp-assets.js --check`
- `node scripts/check-vault50-recommendations.js` (9/9, writes `docs/audit/vault50/recommendations.json`)
- `node scripts/audit-vault50-policy.js` (writes `docs/audit/vault50/objective-normalization.{json,md}`)
- `node scripts/build-vault50-registry.js` (32/32 entries exist, 6/6 live checks, writes registry files)
- `node scripts/check-vault50-objectives.js` (7/7, writes `docs/audit/vault50/objectives.json`)
- `node scripts/audit-vault50-robustness.js` (8/8, overall classification assumption-dependent; writes `docs/audit/vault50/robustness.{json,md}`; base balanced feasible frontier now 3 eligible packages, top two margin 0.06285 after mode-eligibility ordering fix)
- Milestone D (Milestone 1) validation: `node scripts/check-vault50-pareto.js` (7/7, writes `docs/audit/vault50/pareto-frontiers.json`); `node --check strategy-optimizer.js`; `node scripts/check-core-loads.js`; `node scripts/check-math.js` ("Math unchanged"); `node scripts/check-vault50-recommendations.js` 9/9; `check-vault50-objectives.js` 7/7; `audit-vault50-robustness.js` 8/8; `audit-vault50-policy.js`; `build-vault50-registry.js` 32/32 + 6/6; `check-strategy-engine.js` 17/17; `check-vault451-strategy.js` 19/19; `check-vault45-validation.js` pass; `check-vault46-optimizer.js` 351/351 (receipt regenerated then restored; quality fields identical apart from runtime and Vault 5.0 disclosure metadata); `stamp-assets.js --check`, `check-html-scripts.js`, `check-site-assets.js`.
- Continuation rerun after the truncated-rationale fix: core loads, math unchanged, strategy engine 17/17, vault451 strategy 19/19, vault45 validation pass, vault46 optimizer pass (legacy pinned), vault46 guardrails exit 0, consolidation 147/147, lifecycle UI 97/97, site assets, html scripts, stamp check, recommendations 9/9, objectives 7/7, robustness 8/8, policy audit and registry 32/32 + 6/6. Historical receipt files regenerated by scripts were restored to HEAD content again.

Not run / blockers:
- Local browser, Playwright, Chromium/WebKit, visual comparison, mobile widths, keyboard/axe, screenshots: no browser dependencies.
- Hosted CI, PR, merge, Pages deployment, live production smoke: workspace branch was pushed to origin to preserve the checkpoint, but no PR/CI/merge/deploy was performed in this environment.
- Full sitewide `check-site.yml` command set and full historical research suites: out of scope for this scoped checkpoint (not claimed).

## Evidence limitations and remaining mathematical risks

- New mode thresholds reuse validated 14/41 fairness boundaries as a policy-side band; they are not newly fitted recommendation thresholds.
- Bounded normalization is a provisional strategy policy, not calibrated; objective weights are unchanged and provisional. Utility values across policy versions are not comparable; policy version is reported.
- Balanced mode can legitimately return no suitable opportunity; the measured fair-fixture check proves a positive path exists. Mode-filtered search remains bounded and makes no global optimality claim.
- Goedert/Gibbs values and the fair fixture are synthetic test inputs; no market price or official grade weight changed.
- No real-league/browser/performance validation was performed for this checkpoint.

## Exact next actions

1. Review and validate the recommendation mode/normalization changes in a real browser (trade.html, mobile widths, keyboard/axe, mode selector and persisted context).
2. Run the full `check-site.yml` suite and hosted CI on a proper feature branch; open PR only after review.
3. Continue phases 2/4/5/6/7/8/9/10: finish isolated edge-case fixtures per objective and replacement/availability/depth/timeline/near-tie robustness cases; add the phase 6 equal-evaluation/equal-time mode benchmark; then method comparison, lifecycle integration, transition UI and cache/data audit.
4. Complete registry coverage beyond the 32 major functions and add cross-engine parity fixtures for team impact, outcomes, lifecycle and pages.
5. Re-run Gold real-league read-only validation where evidence/network is authorized; do not overwrite historical receipts.
6. Only after phases 14–16 and independent review pass, perform release workflow (phase 15) and then mark phase 33 complete.
