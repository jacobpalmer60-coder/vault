# Vault 4.1 — backend, analytical and functional audit

Date: 2026-12-24 UTC. Release branch `feature/vault-4-1-overhaul`, based on Vault 4.0 `main` (`0002383f` prior to scheduled data merges). Ledger: [docs/vault-4-1.md](../../vault-4-1.md). Machine-readable benchmarks: [benchmarks.json](benchmarks.json).

## 1. Branch reconciliation

- Vault 4.0 design/CSS/mobile work stays in place; HTML pages were stamped against the reconciled scripts.
- `feature/asset-lifecycle-intelligence` was reconciled into `feature/vault-4-1-overhaul` at merge `82ad2710`. Lifecycle correctness work is at `542897a5`; roadmap/design/backend completion at `592b5014`; benchmark harness at `55262a40`; browser/Activity/Coach regression fixes at `655da450`.
- Crawler readiness was located on `feature/crawler-lifecycle-readiness` at `f0abe645` (including four lifecycle commits) and is preserved **unmerged**. Crawler rollout remains separately controlled.
- Scheduled data commits on `main` are not overwritten; merge to `main` uses a fresh fetch and normal merge.

## 2. Independent mathematics and backend findings

The pre-existing regression suite was not treated as proof. Independent read-only audits of lifecycle mathematics and shared analytical paths ran against the code and raw evidence; every material issue found was corrected and covered:

1. **Pre-kickoff gap week:** `Vault.firstFullWeek` skipped a fully owned week between the prior Tuesday cutoff and the next kickoff; fixed; production/ownership windows and d03 reconciliation now include it.
2. **Partial replacement-adjusted accounting:** partial weeks and null replacement levels could be coerced into a known zero/partial number. Unknown replacement levels now stay null; partial RA never becomes a known total.
3. **Draft-owner reconciliation:** an adds-only draft record overwrote reported custody. Reconciliation now uses earliest departure evidence from drops or adds.
4. **Partial descendant totals:** `assetDescendantSummary` summed incomplete branches and mixed origin spells. Totals are now origin-spell specific and withheld unless complete; draft-capital descendants stay within the selected spell's branch.
5. **Relative sacrifice denominator:** now always the received package value, not the sent/unknown base.
6. **Trade timing and pick rights:** non-applied events were included in timing/pick counts; skipped events are excluded.
7. **Returning manager tenure:** usage windows included prior tenure; restricted to the current continuous tenure.
8. **Lifecycle cache accuracy:** count-only cache keys could return stale evidence after edits. Cache keys now include a structural content signature; a verified hit returns the same object (14.3 ms hash-aware) and an evidence edit rebuilds (141 ms build).
9. **Multi-season roster relabeling:** an absent franchise could borrow an unrelated local roster key. Per-season roster labels now resolve within the correct season; open-spell relabel caveats are disclosed.
10. **Error recovery:** season-chain and historical roster/draft/traded-pick failures are returned as `seasonErrors` and surfaced on Trade Grades, Managers and Activity instead of silently dropping seasons.
11. **Coach Discover coverage regression:** `Coach.aimRun.partners` had been dropped on main though audit scripts and coverage checks read it; restored (`run.partners = snapshot.peers.length`) and smoke check now accounts for orphaned rosters that are intentionally not screened.
12. **Activity startup crash:** the new Activity page-size helper was called before its `const` initialization, preventing Activity from rendering. Moved above the first call; verified in Chromium.
13. **Regression fixture drift:** `check-phase-three` mocks and `check-historical-strategy` week boundary were stale; `check-manager-trade-freshness` asserted an obsolete destructuring shape. Updated to the corrected contracts without weakening behavior checks.
14. **Live Calculator smoke race:** the smoke test compared the entire verdict panel including the asynchronous scenario-save label; it now compares a fingerprint excluding only save/archive status. The underlying official grading code was not changed.

No unresolved material calculation error is known. Vault Values, pricing formulas and grading weights are unchanged.

## 3. Skat Pack independent results (League of Gold, 2026)

Validated with `node scripts/validate-asset-lifecycle.js` (passed 13/13 independent checks; bounded live read-only requests) and `node scripts/validate-dynasty-live.js` (passed 21/21 checks).

| Measure | Result |
|---|---|
| Skat Pack trades reconstructed | 23 of 23 (all 32 league trades reconstructed; 10 franchises) |
| Draft selections reconstructed | 340 (300 startup + 40 rookie); 39 Skat Pack selections |
| Market investment (priced spells) | Acquisition 280,236; total change +7,264; realized +8,469; unrealized −1,205; current priced holdings 156,355; preservation +2.59% |
| Priced/unpriced spells | 92 priced / 20 unpriced (unpriced never zero-filled) |
| Ownership production (observed) | 162 starts, 369 bench weeks; 2,549.98 starter points; 1,373.82 bench points; 531 covered weeks; partial completeness disclosed |
| Replacement-adjusted production | Starter +752.79; bench −2,587.83; total −1,835.04 (51 known player spells; zero-usage spells unavailable) |
| Competitive classifications | 5 value-sacrificed-outcome-unknown; 5 value-sacrificed-without-competitive-benefit; 11 no-market-value-sacrifice; 2 value-sacrificed-for-competitive-gain (total 23) |
| Joint regular portfolio | 14 weeks; total wins 0 (head −1, median +1); points −66.28; joint counterfactual only, never sum of standalone reversals |
| Buying | 3 bought before appreciation; 10 at discount; 4 productive assets at discount; 7d mean +2.15% (28 assets), 30d mean +5.38% (22), 90d mean +2.19% (18) |
| Selling | 31 sold spells; 15 at loss / 16 at gain; avoided depreciation 7d 821, 30d 2,896, 90d 6,094; missed appreciation 7d 513, 30d 2,110, 90d 1,074 |
| Unresolved rights | 11 future pick rights with no realized player production; 39 picks tracked in draft capital |
| Manager season context | 2026 record 21–7; expected wins 21.33; luck −0.33; lineup efficiency 85.76%; title null (season not complete at cutoff) |

Production spot checks (Goff, Allen, Rice, Gainwell, Charbonnet) matched independent raw-week recomputation with zero double counting. Gold integrity has 0 error-level issues and 0 conflicting transaction IDs; warnings are disclosed: 340 draft timestamps approximate, 9 unobserved pick-right transfers, 3 draft-pick custody mismatches, 2 transactions inside draft window, 1 unobserved prior pick transfer.

## 4. Historical evidence coverage

- **Gold8 2025–2024 chain** (8-team superflex, median games, TE premium 0.5, 9 starters): 2 seasons supported; 266 transactions, 23 trades, 2 drafts, 288 selections, 655 spells, 12 franchises, zero error-level issues. Trade Types/lineups and arithmetic independently matched. Caveats: 78 drop-owner mismatches from renewal relabeling, 52 open-spell/current-roster differences, 288 approximate draft timestamps, 2 unobserved pick-right transfers, 1 unobserved prior pick transfer, 1 pick missing from snapshot.
- **Montana 2025–2023 chain** (10-team 1QB, no median, K/DEF, 10 starters): 3 seasons supported; 710 transactions, 23 trades, 3 drafts, 290 selections, 1,032 spells, 14 franchises, zero error-level issues. Caveats: 61 drop-owner mismatches, 30 current-roster mismatches, 30 current picks not open, 290 approximate draft timestamps, 2 unobserved pick-right transfers, 1 sender mismatch, 29 open-spell owner labels not in final season.
- **Dynasty live historical engine:** four completed historical league-seasons (Gold8 2025 & 2024, Montana 2025 & 2024) supported with zero arithmetic mismatches (`independent.teams` compared 160 fields per 8-team season, all zero mismatches), turnover chains verified, diverse superflex/1QB and median/non-median formats.
- **Gold 2026 history:** 14/14 membership weeks verified, 9/14 valued weeks (5 lack dated prices), 0 disputed weeks, transaction replay partial due offset Sleeper buckets. Record 21–7, expected 21.33, H2H 10–4, median 11–3, all-play 93–33; lineup 85.76%, usable bench 399.72.
- **Limits:** transaction replay remains partial on end-of-week evidence; historical season relabeling makes cross-season custody approximate; 11 Gold picks remain unresolved; the full archive research study was not re-collected (existing compact study `data/market-history/dynasty-intelligence-full-study.json` remains descriptive only).

## 5. Roadmap completion (Priority 4)

- **Competitive counterfactual:** retained and validated (joint portfolio with/without, standalone reversals not summed; 21 wins both with and without covered trades on approximate weeks in Gold validation).
- **Manager career analysis:** manager portfolio/career reports, tenure, franchise history, scorecards and ownership production retained and surfaced.
- **Roster construction analysis (new):** `DynastyIntelligence.rosterConstruction()` / `renderConstructionProfileHtml()` in Team Analyzer `#constructionProfile`: position value shares, top-3 concentration, starter/bench split, pick share and value-weighted age; missing prices excluded.
- **Trade Calculator:** existing engine retained; shared workspace tabs, Coach URL preservation, accessible deep links and calculator smoke verified.
- **Trade Coach:** existing goals/discover retained; Discover coverage property restored; live desktop/phone/small-phone flows pass.
- **Draft intelligence:** draft-capital concentration line (`#draftCapitalIntel`, top-holder share + HHI), modeled/MPF/capital boards, on-demand lifecycle panel moved full width, 12 desktop picks / 6 mobile picks, URL state.
- **League dashboard:** Today adds `#leagueIntel` "League construction" leaders via `VaultLeagueIntelligence.leagueSummary()` (projected lineup, modeled draft capital, oldest value-weighted roster) using already loaded evidence.
- **Historical research infrastructure:** existing loaders/receipts/validators retained; live validation rerun; full study intentionally not re-collected.

## 6. Design and functional fixes (Priority 5)

- Draft Center: modeled first-round order, MPF and capital boards collapse by default on phones and stay open on desktop; lifecycle panel full width outside two-column grid; desktop pick page 12 rows; `season/team/rules` URL state with pushState/popstate.
- Activity: 15 events first page on phones / 35 desktop; Show more increments; `season/team/kind/status/q` URL state with pushState/popstate; season selector uses pushState and clears cross-season team filter.
- Trade Grades: two-column grid at >=1200px and single column below; `team/q/bucket/sort/view` URL state with pushState/popstate; shared workspace nav; `seasonErrors` status warning.
- Managers: shared workspace nav; `seasonErrors` warning in coverage.
- Cross-tool navigation: shared workspace shortcut rows on Draft, Activity, Grades, Managers and Calculator/Coach; `vault-nav.js` rewrites `data-vault-coach` links with league context.
- Calculator/Coach usability: clearing Coach params on close, preserving them while open, `coach_for/with/player` deep links; focus management retained.
- Touch targets: dense `.vault-link` targets get 32px minimum height on phones/coarse pointers.
- Durable browser checks: `scripts/check-browser-ui.cjs` now runs axe-core (WCAG 2 A/AA, 2.1 A/AA, 2.2 AA + best-practice) on Draft, Activity, Managers and Trade Grades at 320/390/768/1280, plus deep-link/Back assertions, two-column grid checks, Draft disclosure checks, touch-target checks, overflow and JS errors. `browser-smoke.yml` installs `axe-core`; screenshots stay CI artifacts only.
- Screenshot privacy audit: sampled live audit screenshots (`docs/audit/vault4/after/live-today-390.png`, `live-managers-1280.png`) contain public Sleeper team names and usernames only; no tokens, emails or credentials observed. Existing Vault 4.0 screenshots were preserved; no new screenshot collection is committed.

## 7. Performance validation (Priority 6)

Single-run lab measurements; network live runs vary. Full detail in `docs/audit/vault41/benchmarks.json`.

- Page payload (baseline `main` -> current, uncompressed bytes): Draft 776,034 -> 1,148,548 (+363.8 KiB); Activity 762,376 -> 813,240 (+49.7 KiB); Trade Grades 1,069,970 -> 1,448,766 (+369.9 KiB); Managers 1,016,678 -> 1,385,344 (+360.0 KiB); Calculator 1,495,423 -> 1,670,954 (+171.4 KiB); Today 897,236 -> 947,745 (+49.3 KiB); Team Analyzer 1,019,150 -> 1,192,638 (+169.4 KiB). Increase is new Dynasty/lifecycle scripts and audit additions; these are file bytes, not network transfer.
- Compile ms: vault-core 1.116 -> 1.134; draft-center 0.021 -> 0.015; activity 0.021 -> 0.025; dynasty-intelligence 0.112 (new); asset-lifecycle 0.203 (new). Parse: Gold lifecycle receipt 307,454 B / 0.802 ms; dynasty live receipt 29,791 B / 0.074 ms; rookie class 588,412 B / 2.345 ms.
- Synthetic 32-team league (4 future seasons, 24 players/team, 776 activity events): draft build 0.079 ms; apply picks 0.052 ms; activity build 1.237 ms; filter 0.015 ms; leagueSummary 0.011 ms; league profile 0.247 ms; rosterConstruction 0.020 ms; construction render 0.016 ms; advisor render 0.008 ms; RSS 103.6 -> 121.1 MB; heap 37.7 MB.
- Live Gold lifecycle: 62 requests (51 remote, 11 local), 9.06 MB, pipeline 6,277 ms, model build 118 ms, cache build 141 ms / hit 14.3 ms, RSS after model 384.8 MB; 5 independent verification requests; total validation 278 remote + 39 local, 9.25 MB. Other chains: Gold8 102 requests / 4,466 ms; Montana 148 requests / 4,198 ms.
- Dynasty live: Gold pipeline 7,048 ms / 62 requests; full run 135 remote + 11 local, 9.55 MB, peak RSS 391.1 MB; history cache benchmark 0.39 ms; zero derived requests after loaded evidence.
- Deployed page heights (full document, League of Gold, 390/1280 px): Draft 3,769/3,039 (baseline 390 8,586); Activity 5,149/4,346 (baseline 390 9,030); Trade Grades 3,784/3,688 (baseline 1280 6,273); Managers 7,512/4,162; Today 5,323/3,112; Team Analyzer 3,755/2,485. Every page had 0 px horizontal overflow.
- No speedup is claimed. Payload increased due to additional intelligence; live timings include network variance.

## 8. Tests and verification (Priority 7)

- Local Node checks: 45-script sweep 45/45 pass (includes core load, math unchanged, all phase scripts, sitewide quality, lifecycle/dynasty checks, archive/routing, crawl guard, published routing); 20-script trade regression loop 20/20 pass; `check-asset-lifecycle.js` 370 assertions; `check-dynasty-intelligence.js` 737 assertions; `check-intelligence-integration.cjs`; `stamp-assets.js --check`; `check-site-assets.js` (23 pages, 288 assets/links); `check-html-scripts.js`; `check-sitewide-quality.js`.
- Live validation: `validate-asset-lifecycle.js` 13/13; `validate-dynasty-live.js` 21/21; requests/memory/cache receipts refreshed.
- Local Chromium (extracted system libraries + fonts, Playwright): `check-browser-ui.cjs` pass at 320/390/768/1280 including axe 0 violations, deep links, Back, grid, disclosures and touch targets; `check-phase-two-browser.cjs` pass; `check-live-manager-browser.cjs` pass on League of Gold; `smoke-trade-flow.js` pass at desktop/phone/small-phone; Activity startup verified in Chromium.
- Hosted CI: PR #79 commit `655da450`: Check site code run `51535928275` success, Browser UI smoke run `51535928294` success, Live Sleeper league run `51535928127` success. Docs commit `5e62beea`: Check site code run `51536548097` success, Browser UI run `51536548082` success, Live Sleeper run `51536548076` success. Main merge `8da1bd6e`: Check site code run `51536831565` success, Browser UI run `51536831476` success, Live Sleeper run `51536831681` success.
- Not run: physical iOS/Android, Safari/Firefox (WebKit workflow optional), physical screen-reader pass, full historical research study collection, Vault Values research (intentionally untouched), full pixel review of all existing audit screenshots.

## 9. Release and production verification

- Feature branch `feature/vault-4-1-overhaul` pushed at `5e62beea`; merged with latest scheduled `main` (`725f403a`) at merge commit `8da1bd6e` on 2026-12-24 and pushed to `main`. No merge conflicts; Vault 4.0 markup/CSS preserved and scheduled data commits kept. Crawler readiness remains on `feature/crawler-lifecycle-readiness` at `f0abe645`, unmerged.
- Pages run 4623 (`51536827524`) on `8da1bd6e` was cancelled by newer scheduled commits `5dae2a33` and `9e0c7ee9`; Pages run `51536985982` on scheduled descendant `9e0c7ee9` built successfully (deployment `8814741480`). Live site verified on `9e0c7ee9`.
- Live stamp checks: `trade.html` serves `vault-core.js?v=a5daf5cb`, `vault.css?v=98b63720`, `coach.js?v=03e4206b`; `activity.html` serves `activity.js?v=3ed6ae7e`; `docs/audit/vault41/VAULT41_AUDIT.md` returns HTTP 200; `patch_notes.html` contains Vault 4.1 notes.
- Live Chromium verification on League of Gold (`1313454100225990656`) at 390 and 1280 px, with 0 page errors and 0 horizontal overflow on every page:
  - Draft: 390 height 3,769 px (baseline 8,586), 1280 height 3,039 px; 6 picks on phone / 12 desktop; order/MPF/capital boards closed on phone and open on desktop; `team` filter pushState and Back restore; draft-capital concentration line present.
  - Activity: 390 height 5,149 px (baseline 9,030), 1280 height 4,346 px; 15 cards first on phone / 35 desktop; 19/19 weeks complete; team filter URL pushState and Back restore.
  - Trade Grades: 390 height 3,784 px (single column, 12 initial cards), 1280 height 3,688 px (baseline 6,273; two columns, 30 initial cards); sort URL pushState and Back restore; 32 of 32 reliably graded.
  - Managers: 390 height 7,512 px, 1280 height 4,162 px. Today: 390 5,323 px, 1280 3,112 px, League construction leaders present. Team Analyzer: 390 3,755 px, 1280 2,485 px, roster construction profile present.
  - axe-core (WCAG 2 A/AA, 2.1 A/AA, 2.2 AA + best-practice) on live Draft and Activity at 390 and 1280: 0 violations.
- Known material calculation errors: none open. No paid services, no increased API limits, Vault Values untouched.

## 10. Release status and remaining actions

Release complete for the validated application milestone. Remaining follow-ups are non-blocking: physical iOS/Android/Safari/WebKit/screen-reader verification, production Lighthouse/WebPageTest vitals, multi-season custody cleanup, full historical research study when the research computer is available, and separate crawler review.

## 11. Next steps

1. Physical iOS Safari / Android Chrome and VoiceOver/TalkBack/NVDA checks; optionally run the WebKit dispatch.
2. Collect production Lighthouse/WebPageTest LCP/INP/CLS for Draft, Activity, Trade Grades and Managers; re-measure live page heights at 320/390/1280.
3. Review multi-season draft custody gaps and run the full research study when the research computer is available; keep Vault Values untouched until then.
4. Controlled crawler review for `feature/crawler-lifecycle-readiness` before any rollout.
