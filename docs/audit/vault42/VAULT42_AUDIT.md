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

- Components: **532 total = 490 verified + 42 approximate**; 571 roots, 711 spells.
- Verified: original 1,431,037; additional 125,135; total capital 1,556,172; holding −24,193; execution +396; conversion −8,741; release write-offs −116,385; current descendants **1,407,249**; lifetime nominal **−148,923 (−9.5698%)**; residual **0**; production 1,618 starts / 3,244 bench / 22,276.68 starter points / 11,222.96 bench points.
- Approximate reported only: current descendants 58,262 (verified descendants inside approximate components 4,210); original 21,484 reported with 31 missing; additional 16,247; holding 2,907 reported; execution −396; conversion −3,773; release −1,593 reported; lifetime −9,106 reported (incomplete).
- Skat Pack verified: 48 components, 167,931 total capital (115,087 original + 52,844 additional), holding +3,258, trade −8,861, conversion +3,486, releases −20,860, terminal 144,954, lifetime −22,977 (−13.6824%), residual 0. Approximate: 6 components, reported terminal 11,401 (verified 4,210), reported residual 5,594. Holdings value 156,355 vs verified investment value 144,954.
- Gold8 2025–2024: 538 components = 331 verified + 207 approximate. Verified capital 980,013, terminal 805,673, lifetime −174,340 (−17.7896%), residual 0. Approximate reported terminal 430,470. Warnings: drop-owner 78, current-roster 52, open-spell-owner-not-in-current-league 52.
- Montana 2025–2023: 902 components = 456 verified + 446 approximate. Verified capital 1,424,782, terminal 895,338, lifetime −529,444 (−37.1596%), residual 0. Approximate reported terminal 474,979. Warnings: drop-owner 61, current-roster 30, open-spell-owner-not-in-current-league 29.
- Every component in both historical chains is classified (`allComponentsClassified: true`); approximate issues include missing marks, inferred transfers and custody mismatches and are excluded from verified totals.

### Five-player chain verification

| Component | Verified | Roots / capital | Holding | Trade | Conversion | Current | Lifetime | Residual | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Skat `inv:1:spell:player:7567:1:86` | yes | Gainwell 2,832 founding + Goff 4,478 + 2027 R2 3,704 + 2027 R3 2,444 = 2,832 original + 10,626 additional | −320 | −810 | −352 | 11,976 | −1,482 (−11.012%) | 0 | none |
| Allen `inv:4:spell:player:10229:4:243` | yes | Rice 5,898 original | −1,472 | +2,386 | 0 | 6,812 | +914 (+15.4968%) | 0 | none |
| Skat `inv:1:spell:player:9753:1:30` | no | Charbonnet 3,732 founding + Adonai Mitchell 2,814 + Noah Gray 2,113 = 3,732 + 4,927 | 2,319 | −447 | −4,035 | 4,210 | −4,449 (−51.3801%) | 2,286 | inferred-transfer, unmatched-draft-conversion, reconciliation-residual |
| Salt Factory `inv:8:spell:pick:2026-1-8:8:306` | no | pick roots 4,780 founding + 11,320 additional | −1,156 | −33 | 0 | 12,923 | −3,177 (−19.7329%) | issue | inferred-transfer, unmatched-draft-conversion, reconciliation-residual |

- Chain totals: 5 assets, 12 spells, 4 components (2 verified, 2 approximate), 14 events, 3 trades (`1349238361511985152`, `1376499959444049920`, `1435045049179045888`).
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

- Payload reduced on the three pages that had static lifecycle: draft 1,148,548 → 972,178 bytes (−172.2 KB); trade_grades 1,448,766 → 1,276,035 (−168.7 KB); managers 1,385,344 → 1,212,856 (−168.4 KB). Trade (+17.6 KB) and Team Analyzer (+16.2 KB) carry the new action comparison; Activity/Today +0.4 KB.
- Repeated interactions stable (final lab run in benchmarks.json): draft order 500/21.66 ms, activity filter 2,000/20.60 ms, construction+render 500/8.62 ms, advisor+render 1,000/77.39 ms, trade action+render 1,000/31.73 ms, weekly allocation render 1,000/2,155.49 ms, Gold cache hit 21.97 ms. Timings vary between runs; outputs are identical.
- Memory (final lab run): two 400-round batches of five helpers; heap 50.1 → 38.8 → 59.5 MB (total +9.4 MB; second batch +20.7 MB after an interim GC dip); RSS 191.7 → 193.3 → 194.6 MB (total +2.9 MB; second batch +1.3 MB). An earlier run ended with heap −6.5 MB and RSS +0.6 MB, showing GC/allocator variance; RSS growth is modest, not unbounded, and this is not a leak proof.
- Lifecycle cache: build 179.2 ms, hit 21.6 ms with same object; derived requests 0. Baseline deltas versus origin/main receipt are in `benchmarks.json` (`lifecycleCosts`); single-run lab numbers, not production web-vitals.

## 8. Validation and release status

- **Local:** 79/79 check-site workflow commands passed (55 core/phase/asset + 24 trade/model/syntax), including 540 asset-lifecycle assertions, 812 dynasty assertions, weekly trade-outcome tests, staged asset stamp check, site assets 23 pages/287 assets, independent Gold validator 17/17 with 1,146,624-byte receipt, Chromium UI/phase-two/live-manager/draft-lazy suites (0 px overflow, no page errors, axe 0 in UI suite) and public Pages smoke.
- **Hosted CI:** WebKit-only workflow dispatch run `51551328558` success on `bf04c95b`; Check site code run `51551639574`, Browser UI smoke run `51551639568` and Control source receipts run `51551639651` all success on `cf1940cd`.
- **Commits and deployment:** topic commit `bf04c95b`; merge of `origin/main` `0561be3c` at `cf1940cd`; pushed to `main`; scheduled descendants `76de07d2` and `c467a2eb`; Pages build `1499402215` on `c467a2eb` built successfully (earlier builds for `cf1940cd`/`76de07d2` transiently failed during rapid scheduled commits). Live production verified on `c467a2eb`: served `asset-lifecycle.js` stamp `028f9873`, Managers verified Skat ledger, 32 reliably graded Trade Grades, Draft lazy loading one `/vault/asset-lifecycle.js?v=028f9873` request and 40 selections, Patch Notes Vault 4.2 entries, docs HTTP 200, no page errors.
- **Rollback:** `2f21565f` (pre-Vault-4.2 main). No Vault Values, grading weight, pricing formula, scheduled update, API limit or paid service change.

## 9. Unresolved limits and exact next steps

1. Approximate ledger slices (42 Gold components, 207 Gold8, 446 Montana) stay excluded from verified lifetime totals; resolve provenance/custody or missing dated marks before promoting them.
2. Gold is a selected single-season case; do not generalize returns or trade outcomes to a population.
3. Allocated win equivalents and direct reversal scenarios are counterfactual estimates, not causal facts; keep observed results separate and do not claim a trade alone caused wins, losses or titles.
4. Future picks remain unresolved rights; no player assignment or production is invented.
5. Run physical iOS Safari/Android Chrome and screen-reader checks; inspect hosted WebKit CI logs for any demonstrated defect; local WebKit cannot launch here.
6. Private database verification and any targeted crawler recovery stay deferred until the research computer is available and explicit approval is given; do not start historical bulk collection.
7. Deploy validated branch through main, verify live asset stamps/routes and production smoke, then keep the rollback revision available.
