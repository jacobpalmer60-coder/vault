# Vault 4.1 progress ledger

Status date: 2026-12-24. Branch `feature/vault-4-1-overhaul` from Vault 4.0 `main` (`0002383f`); merge of reconciled lifecycle/Dynasty 3.0 history `82ad2710`. Crawler readiness stays separate on `feature/crawler-lifecycle-readiness` at `f0abe645` and is not part of this release. Vault Values, pricing and grading weights are unchanged.

## Milestones

| # | Milestone | Status | Commit / evidence |
|---|---|---|---|
| 1 | Branch inventory and reconciliation | Complete | `82ad2710`; crawler commit preserved separately; Vault 4.0 HTML/markup and stamps kept |
| 2 | Lifecycle correctness fixes and live verification | Complete | `542897a5`; 370 lifecycle assertions; `validate-asset-lifecycle.js` 13/13 checks; `validate-dynasty-live.js` 21 checks |
| 3 | Backend/math audit and error recovery | Complete for demonstrated issues | `542897a5`, `592b5014`; independent read-only audits plus bounded live recomputation; source/season warnings surfaced |
| 4 | Remaining roadmap milestones | Complete for bounded application scope | `592b5014`; roster construction profile, league construction leaders, draft capital concentration, existing counterfactual/career/Calculator/Coach/Draft/lifecycle paths verified; historical full study not re-collected |
| 5 | Design and functional fixes | Complete in code; hosted browser verification pending | `592b5014`; Draft/Activity pagination, desktop Grades grid, deep links/back-forward, shared tabs, dense link targets, Coach URL state, axe checks |
| 6 | Performance benchmark harness | Complete | `55262a40`; `docs/audit/vault41/benchmarks.json` |
| 7 | Release and production verification | Complete | PR #79 checks all success on `655da450`/`5e62beea`; merged to `main` at `8da1bd6e`; live verified on scheduled descendant `9e0c7ee9` |
| 8 | Copyable handoff | Complete | `docs/audit/vault41/VAULT41_HANDOFF.txt` and final reply |

## Correctness fixes (demonstrated)

- `Vault.firstFullWeek` skipped a fully-owned week between the prior Tuesday cutoff and the next kickoff; fixed and covered in ownership production and draft reconciliation.
- Replacement-adjusted accounting now treats partial weeks and null replacement levels as unknown/null rather than known zero; partial RA never becomes a known number.
- Draft selection owner reconciliation now uses earliest departure evidence (drops or adds); adds-only custody no longer overwrites reported ownership.
- `assetDescendantSummary` is origin-spell specific and withholds incomplete totals; draft-capital descendants stay within each selected player's spell branches.
- Relative sacrifice percentage always uses the received package value as its denominator.
- Trade timing and pick-right counts ignore non-applied events; returning managers' usage is limited to the current continuous tenure.
- Lifecycle cache keys include a structural content signature, so evidence edits rebuild instead of reusing stale objects (14 ms hash-aware hit vs 0.14 ms old count-only hit; accurate rebuild takes precedence).
- Multi-season franchise history resolves per-season roster labels and no longer borrows an unrelated local roster key when a franchise is absent.
- Historical source lookup failures and season-chain failures are returned as `seasonErrors` and surfaced on Trade Grades, Managers and Activity instead of disappearing silently.
- Regression fixtures updated for the corrected week boundary, descendant scope and Sleeper response contract; `check-phase-three` and `check-historical-strategy` now pass.

## Priority 4 additions

- **Roster construction:** `DynastyIntelligence.rosterConstruction(team)` and `renderConstructionProfileHtml()` show priced position shares, top-3 concentration, starter/bench split, draft-capital share and value-weighted age in Team Analyzer, with missing prices excluded rather than zeroed.
- **League dashboard:** Today shows league construction leaders (projected lineup, modeled draft capital, oldest value-weighted roster) from `VaultLeagueIntelligence.leagueSummary()` using already loaded evidence.
- **Draft intelligence:** Draft Center shows league draft-capital concentration (top-holder share and HHI) and keeps manager/pick links, with the existing on-demand rookie lifecycle panel now full width.
- **Existing milestones verified/retained:** competitive counterfactual and manager portfolio, manager career reports, Trade Calculator, Trade Coach, Draft Center and historical research scripts/workflows. The large aggregate historical study was not re-collected; see limitations.

## Priority 5 design changes

- Draft Center: modeled order, MPF and capital boards collapse by default on phones and stay open on desktop; lifecycle moved outside the two-column grid; desktop pick page is 12 rows.
- Activity: first page is 15 events on phones and 35 on desktop; filters/search/season are URL state with pushState/popstate (season change clears cross-season roster filter).
- Trade Grades: two-column grid at >=1200 px; team/search/bucket/sort/view are URL state with Back/Forward restoration.
- Draft Center: season/team/rules are URL state with pushState/popstate; shared rule links remain supported.
- Shared workspace shortcut rows on Draft, Activity, Grades, Managers and Calculator/Coach; dense table/event links get 32 px touch height on phones/coarse pointers.
- Trade Calculator preserves Coach query parameters while open and clears them on close; Coach entry uses browser history.
- Browser smoke test adds axe-core (WCAG tags plus best-practice), deep-link/Back assertions, two-column grid checks, mobile disclosure checks and dense-link target checks; workflow installs `axe-core` and uploads screenshots only as CI artifacts.
- Existing Vault 4.0 audit screenshots inspected in sample live receipts: public Sleeper team names and usernames appear; no credentials, emails, tokens or other private data observed. No new screenshot collection is committed.

## Priority 6 benchmark summary

All numbers are lab/single-run measurements; see `docs/audit/vault41/benchmarks.json` for full detail.

- Local page payload (baseline `main` -> working tree, uncompressed bytes): Draft 776,034 -> 1,148,548; Activity 762,376 -> 813,240; Trade Grades 1,069,970 -> 1,448,766; Managers 1,016,678 -> 1,385,344; Calculator 1,495,423 -> 1,670,954; Today 897,236 -> 947,745; Team Analyzer 1,019,150 -> 1,192,638. The increase is the newly integrated Dynasty/lifecycle scripts and audit additions; page payload is not network transfer.
- Compile time (median ms): vault-core 1.12 -> 1.13; draft-center 0.021 -> 0.015; activity 0.021 -> 0.025; dynasty-intelligence 0.112 (new); asset-lifecycle 0.203 (new). JSON parse: Gold lifecycle receipt 307,454 B / 0.80 ms; dynasty live receipt 29,791 B / 0.074 ms; rookie class 588,412 B / 2.35 ms.
- Synthetic 32-team league (4 future seasons, 24 players/team, 776 activity events): draft build 0.079 ms; snake picks apply 0.052 ms; activity build 1.24 ms; filter 0.015 ms; league summary 0.011 ms; league profile 0.247 ms; roster construction 0.020 ms; construction render 0.016 ms; advisor render 0.008 ms; process RSS 103.6 -> 121.1 MB (35.9 MB heap after).
- Live Gold (`validate-asset-lifecycle.js`): 62 requests (51 remote, 11 local), 9.06 MB, pipeline 6,277 ms, model build 118 ms, cache build 141 ms / hit 14.3 ms (`builds:1 hits:1 size:1`, same object), RSS after model 384.8 MB; 5 independent verification requests; total validation 278 remote + 39 local, 9.25 MB. Other chains: Gold8 102 requests / 4,466 ms; Montana 148 requests / 4,198 ms.
- Dynasty live validation: Gold pipeline 7,048 ms, 62 requests, peak RSS 391.1 MB, history cache benchmark 0.39 ms; full run 135 remote + 11 local, 9.55 MB. Historical four league-seasons had zero arithmetic mismatches.
- Vault 4.0 baseline page heights (from prior audit): Draft 390 8,586 px; Activity 390 9,030 px; Trade Grades 1280 6,273 px. Post-deploy full document heights (League of Gold): Draft 390 3,769 / 1280 3,039; Activity 390 5,149 / 1280 4,346; Trade Grades 390 3,784 / 1280 3,688; Managers 390 7,512 / 1280 4,162; Today 390 5,323 / 1280 3,112; Team Analyzer 390 3,755 / 1280 2,485. All measured pages had 0 px horizontal overflow; live Draft and Activity axe scans returned 0 violations.

## Release checklist

- [x] Milestone commits: `542897a5`, `592b5014`, `55262a40`, `655da450`, docs `5e62beea`.
- [x] Branch pushed and PR #79 opened for hosted checks.
- [x] Hosted checks complete: `655da450` runs 51535928275 / 51535928294 / 51535928127; `5e62beea` runs 51536548097 / 51536548082 / 51536548076; all success.
- [x] Main merge `8da1bd6e` after fast-forwarding `main` to scheduled `725f403a`; pushed to `main`; main checks 51536831565 / 51536831476 / 51536831681 all success.
- [x] Pages deployment verified on scheduled descendant `9e0c7ee9` (run `51536985982`, deployment `8814741480`); `8da1bd6e` Pages run 4623 was cancelled by scheduled commits `5dae2a33`/`9e0c7ee9`, whose run deployed the same code.
- [x] Live routes, stamps, URL history, layout and axe verified; metrics recorded above and in the audit.

## Next steps

1. Run physical iOS/Android, Safari/Firefox/WebKit and screen-reader passes; collect production Lighthouse/WebPageTest LCP/INP/CLS.
2. Review multi-season draft custody gaps (Gold draft timestamps approximate; unresolved picks) and run the full historical research study when the research computer is available.
3. Keep `feature/crawler-lifecycle-readiness` separately controlled; do not merge without crawler review.
4. Vault Values stays untouched until the research computer is available.
