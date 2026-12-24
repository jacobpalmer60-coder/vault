# Vault 4.2 audit — investment accounting and decision intelligence

Date: 2026-12-24 UTC. Branch: `feature/vault-4-2-investment-intelligence`, base `origin/main` `2f21565f`. Vault 4.1 behavior, design, Vault Values, scheduled updates, API limits, pricing and official grading weights are preserved. Full release record: [Vault 4.2](../vault-4-2.md); benchmarks: [benchmarks.json](benchmarks.json); receipt: [asset-lifecycle-gold.json](../../../data/market-history/asset-lifecycle-gold.json).

## 1. Completed milestones

1. Reconciled lifetime investment ledger with capital, holding appreciation, trade execution, draft conversion, release write-offs, additional capital, verified descendants and lifetime nominal return; releases carry zero proceeds.
2. Verified ownership filtering and explicit approximate segmentation for Gold8 and Montana renewal custody disagreements; manager renderers and market scope updated.
3. Universal investment inspector improved in existing pages, including full Goff/Allen/Rice/Gainwell/Charbonnet chain verification and all eligible Gold components.
4. Competitive trade intelligence with weekly lineup changes, changed outcomes and separated observed/direct/joint allocation evidence; every material allocated result audited.
5. Calculator and Coach action comparison against doing nothing using verified needs, legal lineups, opportunity cost, depth, market pricing and draft capital; weights unchanged.
6. Lazy loading, shared caches, graph-cache optimization, repeated-interaction and memory measurements; WebKit CI scheduled through the existing workflow.
7. Crawler branch and commit `f0abe645` made retrievable on the remote topic branch without force, without merging crawler changes into production and without bulk collection.
8. Tests, docs, roadmap, patch notes and release deployment (final status in §9).

## 2. Bugs and gaps corrected

- **Ownership-period market total was presented as lifetime manager investment.** `sumMarketSpells` and the manager market block now explicitly say `ownership-period market change (not complete lifetime investment return)`; the reconciled `investmentLedger` is the lifetime measure. Verified current investment value is separated from total holdings value.
- **Released assets could be treated as if their final market mark were proceeds.** Release events now always have `proceeds: 0`; the dated market mark is a negative write-off. Waiver releases and other releases are separated.
- **Merged-owner packages, pick conversions and reacquisitions could double-count capital.** Components are built from same-owner consideration/conversion edges; only roots with no incoming edge supply capital. A received asset (for example Rice in Skat's component) is not a root; its original 5,898 remains only in its own prior component. Reacquisition continuity does not create a consideration edge and is checked to stay in a separate component from prior roots.
- **Unverified provenance could be mixed into verified totals.** Components with custody/inferred-transfer/unresolved-provenance/missing-mark/residual issues are classified approximate and excluded. Manager verified and approximate totals must equal their component sums; checks fail on mismatch.
- **Observed pick-right custody could be overwritten by later roster custody.** `Vault.reconcileDraftSelectionOwners` now treats a consistent observed pick-right transfer chain as primary evidence for rookie selections and never rewrites a proven pick owner from later current-roster custody. Three players (Nicholas Singleton, Carson Beck, Oscar Delp) keep their proven draft owner; their pick conversions now match, removing 3 unmatched conversions, 3 inferred transfers and 3 nonzero residuals (2,286; 3,308; 1,988). The affected components stay approximate because those players are on another current roster with no observed transfer (custody mismatch/unverified). Gold reconciliations are now 69 = 60 startup + 9 rookie; no nonzero finite residual remains.
- **Allocated weekly results were not visible as weekly lineup changes.** `vault-core.js` now preserves per-trade weekly rows; `trade-outcomes.js` exposes weekly marginal joint allocations and a dedicated weekly table with observed, direct reversal and joint allocation columns plus non-causal guardrails.
- **Doing nothing was not shown beside a proposed action.** `advisorBrief` now records a do-nothing baseline and targets; `tradeActionBrief` compares proposed trade vs do-nothing using existing legal lineup, depth, picks, market pricing and verdict level. No grading weight changes.
- **The 251 KB lifecycle engine loaded on three heavy pages.** It is lazy-loaded after first paint or on demand on Draft Center, Managers and Trade Grades; payloads fell about 168–172 KB on those pages.
- **Long weekly allocation tables re-rendered from scratch.** HTML is built incrementally and reused across repeated interactions; memory is stable after warm-up.
- **Crawler branch was not retrievable with `f0abe645`.** Remote branch previously pointed at a Vault 4.1 main commit. It was rebuilt as merge `f99602c8` (parents `2f21565f`, `f0abe645`), validated with mocked crawler checks and pushed fast-forward; `f0abe645` is now an ancestor of the remote branch.

## 3. Mathematical methodology and independent checks

### Ledger construction

- **Spells:** each player or pick ownership period is one spell with acquisition type/date/value and disposition type/date/value or open current value.
- **Edges:** for each owner side of a trade, every sent spell connects to every received spell (`shared` when package sides are shared). Draft conversion connects the pick-right spell to the drafted-player spell. Waiver/free-agent continuity does not connect consideration; exact duplicate transactions are applied once; conflicting duplicate IDs are rejected and disclosed as an integrity issue.
- **Component roots:** roots are spells with no incoming edge. Founding (earliest) root = `originalCapitalIntroduced`; all other roots = `additionalCapitalIntroduced`. Waiver acquisitions and opening-own-pick capital are disclosed subsets of those roots, not extra additions.
- **Flow lines:**
  - `holdingPeriodAppreciation = Σ(end mark − opening mark)` over spells;
  - `tradeExecutionGainsLosses = Σ(incoming package opening value − outgoing package disposition value)` at each owner trade side;
  - `draftConversionImpact = Σ(player opening value − pick disposition value)` over conversion edges;
  - `releaseWriteOffs = Σ(−dated market mark)` with zero proceeds; waiver releases separated.
- **Identity:** `totalCapitalIntroduced + holdingPeriodAppreciation + tradeExecutionGainsLosses + draftConversionImpact + releaseWriteOffs = currentDescendantValue`; residual tolerance 0.01. `lifetimeNominalReturn = currentDescendantValue − totalCapitalIntroduced`; `lifetimeFlowReturn = holding + execution + conversion + releases`.
- **Verification:** component is verified only if `issues.length === 0`, all lines finite, all roots verified, all open terminals dated/verified, residual `|r| <= 0.01`, and reconciliation complete. Approximate components keep reported values but never enter verified totals.

### Independent checks in `scripts/validate-asset-lifecycle.js`

The independent verifier does not reuse aggregate functions for its conclusions:

- components unique and coverage counts match; every spell belongs to exactly one component; every root belongs to exactly one component;
- per component: one founding root, root-sum equals additional capital, identity recomputes ending value, lifetime return equals terminal minus capital, flow return equals sum of flows, trade/conversion/release event sums equal component flows, release proceeds all zero with negative write-offs, verified components have zero issues and verified terminals, approximate components have an issue or incomplete reconciliation;
- aggregate verified segment reconciles exactly and excludes every approximate component;
- reacquisition spells never remain in the same component as their prior spell;
- every manager's verified/approximate ledger totals equal that manager's component sums, current holdings and current-investment verified value agree, and market scope is ownership-period only;
- chain checks (five assets, all chain trades, unique spells, verified components reconcile, approximate issues exposed), JT/Nico weekly checks, and the 32-trade/64-side material allocation audit (weekly sums match allocated totals, changed games have observed scores, material positive/negative results explained).

Gold receipt result: **all 17 checks pass** (`investmentLedgerIndependentChecks`, `investmentChainVerified`, `jtNicoWeeklyDecompositionVerified`, `allocatedOutcomeAuditComplete`, `otherLeaguesLedgerSegmented`, etc.); `noNaNOrUndefinedInReceiptCore` passes.

## 4. League of Gold ledger and chain

### Verified and approximate totals

- Components: **529 total = 490 verified + 39 approximate**; 568 roots, 711 spells.
- Verified: original 1,431,037; additional 125,135; total capital 1,556,172; holding −24,193; execution +396; conversion −8,741; release write-offs −116,385; current descendants **1,407,249**; lifetime nominal **−148,923 (−9.5698%)**; residual **0**; production 1,618 starts / 3,244 bench / 22,276.68 starter points / 11,222.96 bench points.
- Approximate reported only: current descendants 58,262 (verified descendants inside approximate components 4,210); original 16,339 reported with 31 missing; additional 16,247; holding 2,907 reported; execution −396; conversion −6,210; release −1,593 reported; lifetime −3,961 reported (incomplete); no approximate component has a nonzero finite residual. Issue counts: custody-mismatch 3, custody-unverified 3, current-custody-unverified 3, missing-opening 31, missing-disposition 20, missing-release 20, missing-current 6, draft-custody-mismatch 9, unresolved-origin 10, provenance-incomplete 10.
- Skat Pack verified: 48 components, 167,931 total capital (115,087 original + 52,844 additional), holding +3,258, trade −8,861, conversion +3,486, releases −20,860, terminal 144,954, lifetime −22,977 (−13.6824%), residual 0. Approximate: 6 components, reported terminal 16,264 (verified 4,210), reported residual 0 (incomplete). Holdings value 156,355 vs verified investment value 144,954.
- Gold8 2025–2024: 538 components = 331 verified + 207 approximate. Verified capital 980,013, terminal 805,673, lifetime −174,340 (−17.7896%), residual 0. Approximate reported terminal 430,470. Warnings: drop-owner 78, current-roster 52, open-spell-owner-not-in-current-league 52.
- Montana 2025–2023: 902 components = 456 verified + 446 approximate. Verified capital 1,424,782, terminal 895,338, lifetime −529,444 (−37.1596%), residual 0. Approximate reported terminal 474,979. Warnings: drop-owner 61, current-roster 30, open-spell-owner-not-in-current-league 29.
- Every component in both historical chains is classified (`allComponentsClassified: true`); approximate issues include missing marks, inferred transfers and custody mismatches and are excluded from verified totals.

### Five-player chain verification

| Component | Verified | Roots / capital | Holding | Trade | Conversion | Current | Lifetime | Residual | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Skat `inv:1:spell:player:7567:1:86` | yes | Gainwell 2,832 founding + Goff 4,478 + 2027 R2 3,704 + 2027 R3 2,444 = 2,832 original + 10,626 additional | −320 | −810 | −352 | 11,976 | −1,482 (−11.012%) | 0 | none |
| Allen `inv:4:spell:player:10229:4:243` | yes | Rice 5,898 original | −1,472 | +2,386 | 0 | 6,812 | +914 (+15.4968%) | 0 | none |
| Skat `inv:1:spell:player:9753:1:30` | no | Charbonnet 3,732 founding + Adonai Mitchell 2,814 + Noah Gray 2,113 = 3,732 + 4,927 | 3,829 | −447 | −5,274 | 6,767 | −1,892 (−21.8501%) | 0 | custody-mismatch, custody-unverified, current-custody-unverified |
| Salt Factory `inv:8:spell:pick:2026-1-8:8:306` | no | pick roots 4,780 founding + 11,320 additional | −146 | −33 | −795 | 15,126 | −974 (−6.0497%) | 0 | custody-mismatch, custody-unverified, current-custody-unverified |

- Chain totals: 5 assets, 12 spells, 4 components (2 verified, 2 approximate), 16 events, 3 trades (`1349238361511985152`, `1376499959444049920`, `1435045049179045888`). Conversions inside the two approximate components add Carson Beck (pick 3.07, Skat), Nicholas Singleton (pick 2.07, Skat) and Oscar Delp (pick 4.07, Salt Factory). All three now sit on Bye Week’s roster with no observed transfer, which keeps those components approximate.
- Goff and Allen move Skat → Allen’s Creamy Surprise on 2026-06-29; Rice moves Allen’s Creamy Surprise → Skat on the same trade; Rice and Gainwell move Skat → Salt Factory on 2026-12-06 with Charbonnet and two unresolved future picks returning. Current holders verified: Goff/Allen team 4, Rice/Gainwell team 8, Charbonnet team 1.
- Double-count checks: Rice’s original 5,898 appears only in Allen’s verified component; Skat’s verified component carries the Goff/Allen package roots and the two own-pick roots but not Rice’s original. Charbonnet’s return creates a new spell/approximate component and does not merge prior roots into the verified Skat component. The two received future picks stay unresolved rights.

## 5. Competitive findings and material allocated outcomes

### JT/Nico (`1394925696073072640`)

- Observed covered weeks: 14; with all covered trades active 21 wins (10 H2H + 11 median), 2,408 points; without covered trades active 21 wins (11 H2H + 10 median), 2,474.28 points. Season portfolio summary: 10/11 H2H/median both ways (head −1, median +1), 14 approximate weeks, 0 exact.
- Direct reversal of only this trade: **+5 scenario wins** (H2H +3, median +2) across 4 changed weeks / 5 changed games; game ledger 28 games, 21 actual wins vs 16 without, gained 5, lost 0, net +5. Changed games: W1 H2H, W4 H2H + median, W7 median, W10 H2H.
- Joint portfolio allocation: **+5.3928 win equivalents** (H2H +3.3336, median +2.0591), 170.10 allocated points, all 14 weeks approximate due 9–13 overlapping active trades per week. Weekly rows and delta points are in [Vault 4.2 §3](../vault-4-2.md) and receipt `jtNicoTrade.weekly`.
- Guardrail: counterfactual estimates are not causal facts and do not show this trade alone caused wins, losses or titles.

### All material allocated results

Threshold: `|regular allocated wins| >= 0.5` OR `|playoff/title allocated wins| >= 0.5` OR `|direct game-ledger net| >= 1.0`. Audit covers all 32 league trades and 64 sides; **20 sides are material** (8 positive, 12 negative by regular allocation). Each has complete weekly rows, observed scores for changed games and separate observed/direct/joint fields in `allocatedOutcomeAudit.materialSides`. All 20 rows are listed in [Vault 4.2 §3](../vault-4-2.md); summary by team: Skat Pack 6, The Gambler 4, Bye Week 3, Salt Factory 3, Allen’s Creamy Surprise 2, Team 7 1, Team 3 1.

Skat Pack's material sides:

- **+5.3928** JT/Nico (above; direct +5, changed games 5 across 4 weeks).
- **−2.7614** Jameson Williams → 2027 R1 (Salt Factory), 11 weeks, direct −5, changed games 5: W7 H2H (−0.5909 H allocation), W11 median (−0.5 M), W12 H2H + median (−0.375 H / −0.25 M), W14 H2H (−0.9615 H / −0.0385 M).
- **−1.1705** Blake Corum → 2026 R2 (Team 7), 14 weeks, direct −3, changed games W7 H2H (−0.2273 H), W12 H2H + median (−0.375 H / −0.25 M); W10 allocation −0.3182 H even though direct outcome unchanged in W10.
- **−0.6364** Jakobi Meyers → Jordan Mason (The Gambler), 14 weeks, direct −1 (W14 H2H), allocation −0.3916 H / −0.2448 M; small W6/W10 allocation offsets.
- **−0.4161** Jerry Jeudy/Emanuel Wilson/Eli Stowers → Mike Evans/David Njoku/Travis Hunter (Bye Week), 14 weeks, direct −3 (W7 H2H, W12 H2H + median), allocation −0.7078 H / +0.2917 M; median allocation is positive while head-to-head and direct are negative.
- **−0.3409** Noah Gray/Charbonnet/Adonai Mitchell → picks (Salt Factory), 12 weeks, direct −2 (W12 H2H + median), allocation −0.2576 H / −0.0833 M.
- Non-material Skat sides (all `|allocated| < 0.5` and `|direct| < 1`): Corum-like small/no-change trades, including Tyjae Spears + 2026 R3 → Kyler Murray (0), Tory Horton → Cyrus Allen (+0.1364), Goff/Allen → Rice (−0.2121), Kirk Cousins → Deshaun Watson (+0.0606), Gainwell/Rice → Charbonnet + picks (+0.0385), and unresolved/unknown outcome trades. All 23 Skat trades are in receipt `allocatedOutcomeAudit.trades`.

Positive material sides for other teams (7): Team 7 +1 (`1401331720761933824`), The Gambler +1.5833 (`1393058867763507200`), Salt Factory +2.5 (`1349238361511985152`), Allen’s Creamy Surprise +1 (`1376499959444049920`), Salt Factory +2 (`1409852097779838976`), The Gambler +0.0833 (`1414399992222801920`, material on direct −1), The Gambler +1.4167 (`1427820274018971648`). Negative material sides for other teams (7): Bye Week −0.5 (`1401331720761933824`), Team 3 −2 (`1397445395025522688`), The Gambler −0.0833 (`1397445395025522688`, material on direct +1), Bye Week −4.8333 (`1394925696073072640`), Bye Week −1.8333 (`1364384287255691264`), Allen’s Creamy Surprise −1 (`1335552702263865344`), Salt Factory −0.5 (`1435045049179045888`). Exact weekly breakdowns for each are in the receipt.

## 6. Evidence coverage

- Gold 2026 receipt: 1 bounded pipeline (51 remote + 11 local requests, 9.08 MB) + 5 direct raw verification requests (0.18 MB); model-derived requests 0. Gold8 chain 102 requests (10.43 MB) and Montana chain 148 requests; no historical bulk collection.
- Gold coverage: 1 season, 198 normalized transactions (32 trades, 40 waiver, 124 free agent, 2 commissioner), 2 drafts, 340 selections, 538 applied events, 711 spells, 415 players, 160 picks, 120 open pick spells, 40 converted picks, 10 franchises. All 23 Skat Pack trades and all 32 league trades reconstructed.
- Production only from fully observed weeks inside ownership; 5 Gold weeks lack dated prices (preserved limitation); mixed transfer weeks withheld; replacement-adjusted production is partial where positional replacement evidence is partial.
- WebKit CI is run on pushed branch via `.github/workflows/browser-smoke.yml`; local browser suites use Chromium. Local WebKit cannot launch due absent system libraries/no sudo. No physical iOS/Android/Safari/screen-reader pass.
- Private database verification and historical bulk collection remain deferred; crawler branch merged with main only to keep `f0abe645` retrievable, with mocks passing.

## 7. Performance and reliability

See [benchmarks.json](benchmarks.json) for full local lab measurements. Headline results:

- Payload reduced on the three pages that had static lifecycle (vs Vault 4.1 baseline `2f21565f`): draft 1,148,548 → 973,813 bytes (−170.6 KB); trade_grades 1,448,766 → 1,277,670 (−167.1 KB); managers 1,385,344 → 1,214,491 (−166.8 KB). Trade (+19.2 KB) and Team Analyzer (+17.8 KB) carry the new action comparison; Activity/Today +2.0 KB; the draft-reconciliation fix adds about 1.6 KB of shared `vault-core.js` to every page.
- Repeated interactions stable (refreshed lab run in benchmarks.json): draft order 500/22.34 ms, activity filter 2,000/35.84 ms, construction+render 500/12.54 ms, advisor+render 1,000/49.09 ms, trade action+render 1,000/30.40 ms, weekly allocation render 1,000/2,527.87 ms, Gold cache hit 43.63 ms. Timings vary between runs; outputs are identical.
- Memory (refreshed lab run): two 400-round batches of five helpers; heap 29.5 → 34.4 → 39.2 MB (total +9.6 MB; second batch +4.8 MB); RSS 145.9 → 145.9 → 146.3 MB (total +0.4 MB; second batch +0.4 MB). Earlier runs showed different GC timing, showing allocator variance; RSS growth is modest, not unbounded, and this is not a leak proof.
- Lifecycle cache: build 155.4 ms, hit 43.63 ms with same object; derived requests 0. Baseline deltas versus the Vault 4.1 baseline receipt are in `benchmarks.json` (`lifecycleCosts`: pipeline +1,933 ms, model build +87 ms, cache build +14.5 ms, hit +29.3 ms, RSS after model −20.7 MB; requests identical). Single-run lab numbers, not production web-vitals.

## 8. Validation and release status

- **Local (post-release fix tree):** all 80 local check-site workflow commands passed, including `check-asset-lifecycle.js` 546 assertions, `check-dynasty-intelligence.js` 812 assertions, `check-trade-outcomes.js`, staged asset stamp check, `check-site-assets.js` 23 pages/287 assets, independent Gold validator 17/17 with 1,148,642-byte receipt, and refreshed benchmark/research receipts; every script parses. Earlier local Chromium evidence for the initial release passed UI/phase-two/live-manager/draft-lazy suites (0 px overflow, no page errors, axe 0 in UI suite) and public Pages smoke; those local browser suites were not rerun for this incremental fix.
- **Hosted CI:** WebKit-only workflow dispatch run `51551328558` success on `bf04c95b`; Check site code run `51551639574`, Browser UI smoke run `51551639568` and Control source receipts run `51551639651` all success on `cf1940cd`. On post-release fix `c3d2fec7`: Check site code `51660465489` success, Browser UI smoke `51660465487` success, Control source receipts `51660465414` success.
- **Commits and deployment:** topic commit `bf04c95b`; merge of `origin/main` `0561be3c` at `cf1940cd`; pushed to `main`; scheduled descendants `76de07d2` and `c467a2eb`; Pages build `1499402215` on `c467a2eb` built successfully (earlier builds for `cf1940cd`/`76de07d2` transiently failed during rapid scheduled commits). Post-release fix `764c135b` merged scheduled `debfb947` at `c3d2fec7`, pushed to `main`; remote advanced with data-only `1fd86c37` and `0407c426`; Pages build `1501171561` on `0407c426` completed `built` (62,631 ms; build `1501168971` on `c3d2fec7` failed while scheduled commits followed). Live production verified on `0407c426`: served `vault-core.js?v=8b0c56b1` HTTP 200 and byte-identical to local (628,150 bytes, blob SHA-1 prefix `8b0c56b1`); Managers Gold coverage 529 = 490 verified + 39 approximate, 568 roots, matching issue counts, Skat verified 48 components/terminal 144,954/lifetime −22,977/residual 0, Skat approximate 6 components/reported current 16,264/verified inside 4,210/residual 0 incomplete, Charbonnet component 6,767 residual 0, Salt Factory component 15,126 residual 0, Corum component 2,306 residual 0; Patch Notes fixed entry; docs and benchmarks HTTP 200 with updated values; no overflow (1009 vs 1024) and no uncaught page JS errors (optional `injuries-2025.jsonl` 404).
- **Rollback:** `2f21565f` (pre-Vault-4.2 main). No Vault Values, grading weight, pricing formula, scheduled update, API limit or paid service change.

## 9. Unresolved limits and exact next steps

1. Approximate ledger slices (39 Gold components, 207 Gold8, 446 Montana) stay excluded from verified lifetime totals; resolve provenance/custody or missing dated marks before promoting them. Gold has no nonzero finite residual; remaining gaps are missing KTC marks for untracked/low-value players plus 3 current-custody disputes, 9 unobserved rookie pick transfers and 1 unobserved future-pick transfer.
2. Gold is a selected single-season case; do not generalize returns or trade outcomes to a population.
3. Allocated win equivalents and direct reversal scenarios are counterfactual estimates, not causal facts; keep observed results separate and do not claim a trade alone caused wins, losses or titles.
4. Future picks remain unresolved rights; no player assignment or production is invented.
5. Run physical iOS Safari/Android Chrome and screen-reader checks; inspect hosted WebKit CI logs for any demonstrated defect; local WebKit cannot launch here.
6. Private database verification and any targeted crawler recovery stay deferred until the research computer is available and explicit approval is given; do not start historical bulk collection.
7. Deployment is complete on `0407c426` (fix `764c135b` at merge `c3d2fec7`); keep rollback revision `2f21565f` available and continue with the remaining approximate-slice, device/screen-reader and web-vitals work above.
