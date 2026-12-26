# Phase 0 remediation handoff

Audit date: 2026-12-26 UTC. Scope: Phase 0 only (items 0.1–0.6 of `PRIORITIZED_CORRECTION_PLAN.md`). No merge, deploy, PR or workflow change was made. Official pricing, grading weights, Vault Values and crawler settings were not changed. Previous audit receipts and commits were preserved.

## Branches and commits

### PR #90 fix branch: `fix/phase0-pr90-readiness` (base `01e3824c7cb5633fae63fec98a3087e74e755a87`)

Tip: `c852d91c013ffd27cc49b0b5d9b098130f69a1cd`

| Commit | Correction |
|---|---|
| `1bd7249aa4dbc777b06dca9491ae63618711feb9` | Withhold trade price grades when prices are unknown (A03/M01). |
| `4670cead34286bdb25b36124094b17bc8427ec21` | Keep unknown transition values unknown; real 0 stays 0 (A14/M02). |
| `9447860b0b130fb98abafed082e8d95875d8ad49` | Open lifecycle details ancestors in browser acceptance; scope to `#lifecycleBenchmarkBody [data-lifecycle-branching]`; five assertions unchanged (A01/P-01). |
| `0cb2f3802901bc2ff0fe2099da4d12ae1e8244cc` | Focusable scroll regions and visible scroll cues; team-analyzer summaries ≥24 px; manager display names instead of raw owner IDs; rookie inputs preserve 0 (P-04/ACC-01/ACC-02/P-03/VIS-01). |
| `c852d91c013ffd27cc49b0b5d9b098130f69a1cd` | Add `scripts/check-phase0-corrections.js` regression checks. |

### Main fix branch: `fix/phase0-main-readiness` (base `986dec069c35aea61ae56ec7e0af5a2ae707fe1b`)

Tip: `b4353446b3e62a235ee065f1b0e52cc5d697c500`

| Commit | Correction |
|---|---|
| `106746c3a277feb61f381d50a4d29e08eb3d812f` | Withhold trade price grades when prices are unknown (A03/M01). |
| `309e7b212237b2cf335418a9a871d80a2bdaeecf` | Open lifecycle details ancestors in browser acceptance; scope to `#lifecycleBenchmarkBody [data-lifecycle-branching]`; five assertions unchanged (A01/P-01). |
| `3cdbfa8511e855694732eb78560cd92dc77a44b1` | Make the position value table a focusable, named scroll region with a visible cue; team-analyzer summaries ≥28 px (P-04/ACC-01/ACC-02 shared part). |
| `6701f03837fdb63d88764eab5cfd83dab49631e3` | Regenerate `data/market-history/dynasty-intelligence-audit.json` with `node scripts/dynasty-evidence-audit.js` so pick snapshots match 1202/1202 (S3-03/S4-14). |
| `b4353446b3e62a235ee065f1b0e52cc5d697c500` | Add `scripts/check-phase0-corrections.js` regression checks. |

## Corrections made

1. **Unpriced trades no longer receive Fair grades (A03/M01).** `Vault.fairnessBucket` returns `null` for non-finite/negative gaps or non-finite fits; `priceWord` maps unknown to `Unavailable` and adds an `Unavailable` bucket style. `Vault.gradeTrade` requires complete bilateral prices before grading. When prices are missing, `bucket`, `pctDiff`, `signedPctDiff`, `dValueAdjA`, `todaySignedPctDiff`, `dValueAdjAToday`, `bandPct` and `fairness` numeric fields are `null`, `anyMissingValue` is `true`, and the verdict label is "Price grade unavailable — needs evidence". `todayGrade` returns `null` when evidence is unknown. Trade Grades `priceRead`, list rows and the grade card/graph show "Price unavailable" / "Needs evidence" and never say Fair for unknown prices. Existing thresholds are unchanged. The Trade Calculator engine and grading weights are unchanged.
2. **Unknown transition values stay unknown (A14/M02).** The numeric parser in `commissioner-transition.js` and `transition.html` accepts only finite numbers or non-empty numeric strings. `null`, `undefined`, booleans, arrays, empty strings and non-numeric text become `null`; `0` and `'0'` stay `0`. Dissolved asset values use the same parser. Rookie inputs render unknown/omitted values as blank and real `0` as `0`. Save/load round trips preserve null, omitted and zero.
3. **Lifecycle browser acceptance repaired without weakening assertions (A01/P-01).** `scripts/check-vault46-browser.cjs` now opens every closed `<details>` ancestor of `#loadLifecycleBenchmark` (walking `closest('details')`), waits for and queries `#lifecycleBenchmarkBody [data-lifecycle-branching]`, and keeps the five existing lifecycle assertions and their text unchanged. Applied to PR #90 and main.
4. **Stale research receipt validated (S3-03/S4-14).** Regenerated `data/market-history/dynasty-intelligence-audit.json` in the main fix branch with the existing generator. Pick-value-history count is 1202, matching `data/pick-value-history.json`; `missingCalendarDays` is 4; duplicate dates are 0. `node scripts/check-dynasty-intelligence.js` exits 0. PR #90 already had a matching 1201-snapshot receipt, so its receipt was left untouched.
5. **Accessibility and ownership display (P-04/ACC-01/ACC-02/P-03/VIS-01).** The dynasty position-value table (`.vault-table-wrap`) is a named `role="region"` with `tabindex="0"`, a focus-visible outline, and a visible "Scroll sideways to see all columns →" cue only when it overflows. PR #90 `#ctBaselineTable`, dispersal/pick tables and result tables use the same pattern. PR #90 team-analyzer roster-plan `<summary>` targets are 28 px or taller (plus the direct team-analyzer summaries). `transition.html` now stores `ownerName` from the manager display name and shows "Primary owner" display names (with "Unassigned" or "Manager name unavailable" fallbacks) in both the baseline and after-transition tables. No raw 15+ digit numeric owner IDs are shown. Replacement and expansion inputs remain explicit owner-ID fields.

## Verification and test results

- **PR #90 browser acceptance:** `node scripts/check-vault46-browser.cjs chromium --only=acceptance` exited 0 with **89/89 checks**, including all five lifecycle assertions. Note: the first run on the shared VM exited 1 with 87/89 because two deadline-based trade-optimizer preset checks failed (balanced 155 vs thorough 151 evaluations; one alternative shown); a clean rerun passed 89/89. Those trade checks are outside Phase 0 scope and were not changed.
- **Main browser acceptance:** `node scripts/check-vault46-browser.cjs chromium --only=acceptance` exited 0 with **89/89 checks** (two runs not needed; one clean run).
- **Axe (`target-size`, `scrollable-region-focusable`):** 0 violations on PR #90 team-analyzer and transition at 390 and 1280; 0 violations on main team-analyzer at 390 and 1280. (Transition exists on PR #90 only.)
- **Browser probe (scratch, untracked):**
  - PR #90: 25/25 checks passed. Main: 12/12 checks passed.
  - Team-analyzer table at 390: focusable named region, hint visible when overflowing (410 vs 340 px), keyboard ArrowRight scrolls 0 → 70 px; hint hidden at 1280; visible summaries all ≥28 px high; no page overflow.
  - Transition baseline at 390: focusable named region, hint visible when overflowing (461 vs 336 px), keyboard ArrowRight scrolls 0 → 120 px; hint hidden at 1280; 10 rows loaded with display names (`Unassigned`, `GoldenScrub`, `Athanasios13`, `Nanocrab`, `Buffkipz`, `n8wice`, `Unassigned`, `aaronmurphree`, `Skolir`, `TURBONUTZ`) and no 12+ digit IDs in the baseline or after-transition tables; rookie UI shows blank for null/omitted and "0" for real zero.
  - Trade Grades row: unpriced row shows `Today · Unavailable` and `Needs evidence`, never Fair; priced row still shows `Fair` and `5% off`; `priceRead` matches both cases.
- **Screenshots reviewed:** `.audit-tmp/shots-phase0/pr90-team-analyzer-construction-390.png` and `pr90-transition-baseline-390.png` show the scroll cue and focus outline; tables clip horizontally as expected with the visible cue present.
- **Node regression checks (exit 0 on both branches unless noted):** `scripts/check-phase0-corrections.js` (PR #90: 10 groups; main: 8 groups), `check-core-loads.js`, `check-audit-regressions.js`, `check-math.js`, `check-phase-nine-grades.cjs`, `check-market-price-rollout.js`, `check-historical-price-panel.cjs`, `check-trade-evidence.js`, `check-dynasty-intelligence.js` (main passes with regenerated 1202 receipt; PR #90 passes with 1201), `check-vault46-guardrails.js`, `check-vault46-consolidation.cjs`, `check-vault46-lifecycle-ui.js`, `check-phase-three.cjs`, `check-package-tournament.js`, `check-trade-outcomes.js`, `check-decision-consistency.js`, `check-html-scripts.js`, `check-sitewide-quality.js`. PR #90 only: `check-vault50-transition-workspace.js`, `check-vault50-accessibility.js`.
- **Mocked Chromium UI suite:** `node scripts/check-browser-ui.cjs` exited 0 on both branches at 320/390/768/1280 (includes full axe run on its fixtures).
- **Historical receipts:** all tracked receipts modified by local check runs in the fix worktrees (`docs/audit/vault46/*.json`, `docs/audit/vault50/*.json`) were restored with `git checkout --` before commits. Only the main branch receipt regeneration in `data/market-history/` was committed.

## Remaining issues and follow-ups

- **CI not directly observed:** `check-site.yml` / GitHub Actions were not run from this VM. Local equivalents pass; confirm CI on the pushed branches. `scripts/dynasty-evidence-audit.js` is still not wired into a workflow, so the receipt can drift again when pick snapshots change; plan/allow a regeneration or gate change in release work.
- **Trade optimizer preset flake:** PR #90 acceptance had a one-off timing failure in the deadline-based `fast/balanced/thorough` preset checks; rerun passed 89/89. Monitor in CI or tune separately (not Phase 0).
- **Optional PR #90 lifecycle explorer assertions:** not added; the plan allowed them as optional. The five existing archived-receipt assertions are unchanged and pass.
- **Phase 1 and Phase 2 remain:** manifest/snapshot drift (A02/S3-07), premium method (+562.5% case), even-cohort conventions, research dedupe/claims, Vault Values validation, and the wider accessibility work (manual contrast, other pages' violations, 44 px touch targets, combobox keyboard checks, 200% zoom, WebKit/Firefox/device QA).
- **Owner display limits:** imported snapshots without `ownerName` show "Unassigned" or "Manager name unavailable" rather than a numeric account ID; explicit owner-ID inputs in replacement/expansion rows remain by design.
