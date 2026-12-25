# Vault 4.2 — Investment accounting and decision intelligence

Status: **deployed and production-verified** on 2026-12-24 UTC. Topic branch `feature/vault-4-2-investment-intelligence` commit `bf04c95b` (based on `origin/main` `2f21565f`) merged with `origin/main` `0561be3c` at `cf1940cd`, pushed to `main`, and deployed on scheduled descendant `c467a2eb` (Pages build `1499402215`). This release preserves Vault 4.1, Vault Values, design, scheduled updates, API limits, pricing and official grading weights.

Related records: [Vault 4.2 audit](audit/vault42/VAULT42_AUDIT.md), [benchmarks](audit/vault42/benchmarks.json), [asset lifecycle](asset-lifecycle.md), [Gold validation receipt](../data/market-history/asset-lifecycle-gold.json).

## 1. Reconciled lifetime investment ledger

`asset-lifecycle.js` now builds closed investment components over ownership spells.

- **Graph.** Edges are same-owner trade-consideration edges (every outgoing spell on one owner's side connects to every incoming spell on that side; packages are shared, not paired asset-to-asset) and pick-right → drafted-player conversion edges. Waiver/free-agent/drop continuity does not create consideration edges. Exact duplicate transactions apply once; conflicting duplicates are withheld and disclosed. A later reacquisition starts a new spell and is a new component unless a later trade or conversion connects it.
- **Roots and capital.** A component root is a spell with no incoming consideration/conversion edge. The first root (earliest acquisition) is **original capital introduced**; every other root is **additional capital introduced** (connected packages, waiver acquisitions, or opening pick rights). Waiver acquisitions and opening-inventory pick capital are separately disclosed subsets of capital and are not added again.
- **Flows.** Each spell's **holding-period appreciation** is its dated end mark minus its opening mark. **Trade execution gain/loss** is the dated opening value of the incoming package minus the dated disposition value of the outgoing package for that owner's trade side. **Draft conversion impact** is dated drafted-player opening value minus pick-right disposition value. **Release write-offs** use zero proceeds and the negative dated market mark; waiver releases are separated from other releases.
- **Identity.** For every component: `original + additional + holding appreciation + trade execution + draft conversion + release write-offs = current descendants value`, with residual tolerance `<= 0.01`. The aggregate closes exactly when every line is complete.
- **Verified vs approximate.** A component is verified only when it has no recorded issue, every line is finite, the residual reconciles within tolerance, and every open terminal has a dated verified quote. Disputed custody, inferred transfers, unresolved origin/provenance, unmatched sides/conversions, missing marks, snapshot-only quotes, custody mismatches and residuals put the component in **approximate**, which is excluded from verified totals. Approximate reported values are shown separately and are never added to verified totals.
- **Legacy scope.** `sumMarketSpells` and the manager market block are retained and explicitly labeled `ownership-period market change (not complete lifetime investment return)`. Manager and inspector surfaces use the reconciled ledger.

### League of Gold (`1313454100225990656`) — verified ledger

| Line | Verified components (490) | Approximate components (39), reported only |
| --- | ---: | ---: |
| Components / roots / spells | 490 / 523 / 640 | 39 / 45 / 71 (529 total) |
| Original capital introduced | 1,431,037 | 46,585 reported (22 missing) |
| Additional capital introduced | 125,135 | 16,247 |
| Total capital introduced | 1,556,172 | 62,832 reported (incomplete) |
| Holding-period appreciation | −24,193 | 5,626 reported (incomplete; 27 missing) |
| Trade execution gains/losses | +396 | −396 |
| Draft conversion impact | −8,741 | −6,210 |
| Release write-offs (zero proceeds) | −116,385 | −1,593 reported (incomplete) |
| — waiver acquisitions (subset of capital) | 110,361 | 2,751 reported |
| — waiver releases (subset of write-offs) | −116,385 | −1,593 reported |
| — opening-inventory pick capital (subset) | 457,286 | 46,346 |
| Current verified descendant value | 1,407,249 | 58,262 reported (6 missing) |
| Residual | 0 | 0 reported (27 missing); no nonzero residual |
| Lifetime nominal return | **−148,923 (−9.5698%)** | −2,573 reported (incomplete) |
| Production (starts / bench / starter pts / bench pts) | 1,618 / 3,244 / 22,276.68 / 11,222.96 | 7 / 185 / 21.7 / 279.8 |

Approximate issue counts: `custody-mismatch 11`, `custody-unverified 11`, `current-custody-unverified 11`, `missing-opening-value 22`, `missing-disposition-value 20`, `missing-release-value 20`, `missing-current-value 6`, `inferred-transfer 1`, `unresolved-origin 1`, `provenance-incomplete 1`. No approximate component has a nonzero finite residual.

The 39 approximate components split into 12 containing a post-draft player-custody case, one unobserved prior pick transfer (`pick:2027-3-7`, original Team 7, now owned by Team 3), and 26 with missing dated marks only. Sleeper's league traded-picks ledger (25 rows) and rookie-draft traded-picks ledger (9 rows) match all 24 observed traded picks and 26 transfer hops; all 40 rookie selections match those ledgers and the raw draft picks. All 31 untraded rookie picks stay with their original owner, all 9 traded 2026 rookie picks match their observed chains, and no `draft-pick-right-transfer-unobserved` warning remains. The 12 unresolved custody cases are 11 players on a non-drafting roster in every observed week 1–15 (2026-09-10 to 2026-12-17) and at the cutoff, plus Garrett Nussmeier (dropped 2026-08-24 from roster 3 in free-agent transaction `1397446165854748672`, not on any weekly or current roster). None has an observed acquisition by the observed holder, so all 12 components stay approximate; weekly roster membership is dated evidence of custody, not evidence of an acquisition transaction, date or consideration. The 26 mark-only components have no usable dated KTC quote at the event/cutoff (for example deep startup/waiver/free-agent players and the six missing-current cases: Darius Slayton, Jeff Caldwell, Odell Beckham Jr., Brandin Cooks, Travis Homer and DeeJay Dallas). Undated current values are never substituted.

### Skat Pack franchise ledger (handle `1`)

- Verified: 48 components, 61 roots, 96 spells; original capital 115,087; additional capital 52,844; total capital 167,931; holding appreciation +3,258; trade execution −8,861; draft conversion +3,486; release write-offs −20,860 (waiver releases −20,860; waiver acquisitions 21,529; opening-inventory pick capital 45,597); current verified descendants **144,954**; lifetime nominal return **−22,977 (−13.6824%)**; residual 0.
- Approximate: 4 components, 6 roots, 14 spells; reported current descendants 9,073 (verified descendants inside those components 4,210); reported original capital 8,502 (incomplete); additional 4,927; holding 3,053 reported; trade −363; conversion −5,677; releases 0; residual 0 reported (incomplete); lifetime −2,987 reported (incomplete); production 0 starts / 33 bench / 0.0 starter points / 18.7 bench points (partial); issues are two custody mismatch/unverified components (Carson Beck inside the Charbonnet component; Nicholas Singleton inside the Corum component) and two missing-mark components (Bruce Miller; Carson Wentz). The reported total includes Carson Beck 2,557 and Nicholas Singleton 2,306, drafted by Skat but now on another roster with no observed transfer, so their custody is disputed and excluded from verified value. Denzel Boston and Ted Hurst moved out of Skat's approximate segment after the pick-ledger correction: their untraded picks stayed with Team 3 (combined current reported value 7,191 for those two components).
- Existing holdings value remains 156,355; **current investment verified value** is 144,954. The 11,401 difference is not a verified gain.

### Gold8 and Montana renewal custody segmentation

Both completed-season chains are reconstructed with explicit verified/approximate segmentation. Renewal relabeling means a drop owner or open-spell owner may not exist in the current roster mapping; those components are approximate and excluded from verified totals.

| Chain | Components verified / approximate | Verified capital | Verified terminal | Verified lifetime | Approx reported terminal | Renewal custody warnings |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gold8 2025–2024 | 331 / 207 | 980,013 | 805,673 | −174,340 (−17.7896%) | 430,470 | drop-owner 78, current-roster 52, open-spell-owner-not-in-current-league 52 |
| Montana 2025–2023 | 456 / 446 | 1,424,782 | 895,338 | −529,444 (−37.1596%) | 474,955 | drop-owner 61, current-roster 29, open-spell-owner-not-in-current-league 29 |

Gold8 approximate issues also include inferred transfer 78, custody mismatch 52, missing opening 97, missing disposition 86, missing release 34, missing draft conversion 32, missing current 7. Montana approximate issues include custody mismatch 29, inferred transfer 62, missing opening 389, missing disposition 350, missing release 270, missing draft conversion 60, missing current 29, snapshot-only current 10, draft-custody-mismatch 2, provenance-incomplete 2, unresolved-origin 1. Under the corrected rookie rule Montana also drops one false `draft-pick-right-transfer-unobserved` warning (2 → 1) and one current-roster mismatch (30 → 29); its verified totals are unchanged. Every component in both chains is classified; approximate totals are reported only for disclosure and never included in verified totals.

## 2. Universal investment inspector

The existing asset inspector was improved; no independent page was added. Each component summary shows original draft-day/acquisition value, additional capital, holding-period appreciation, trade execution, draft conversion, release write-offs, current verified descendants, net lifetime investment return and percentage, reconciliation residual, capital roots, intermediate transactions, production, and visible verification issues. Approximate components state which issues exclude them.

### Required chain: Goff / Allen / Rice / Gainwell / Charbonnet (Gold 2026)

Receipt counts: 5 assets, 12 spells, 4 components (2 verified, 2 approximate), 16 events, 3 trades, all checked by `scripts/validate-asset-lifecycle.js`.

| Component | Owner | Verified | Original / additional capital | Holding | Trade | Conversion | Current descendants | Lifetime | Residual | Issues |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `inv:1:spell:player:7567:1:86` (Gainwell founding; Goff, 2027 R2, 2027 R3 roots) | Skat Pack | yes | 2,832 / 10,626 | −320 | −810 | −352 | 11,976 | −1,482 (−11.012%) | 0 | none |
| `inv:4:spell:player:10229:4:243` (Rice founding) | Allen’s Creamy Surprise | yes | 5,898 / 0 | −1,472 | +2,386 | 0 | 6,812 | +914 (+15.4968%) | 0 | none |
| `inv:1:spell:player:9753:1:30` (Charbonnet, Adonai Mitchell, Noah Gray roots) | Skat Pack | no | 3,732 / 4,927 | 3,829 | −447 | −5,274 | 6,767 | −1,892 (−21.8501%) | 0 | custody-mismatch, custody-unverified, current-custody-unverified |
| `inv:8:spell:pick:2026-1-8:8:306` (Salt Factory pick package roots) | Salt Factory | no | 4,780 / 11,320 | −146 | −33 | −795 | 15,126 | −974 (−6.0497%) | 0 | custody-mismatch, custody-unverified, current-custody-unverified |

- Roots in the verified Skat component: Gainwell 2,832 (founding/original), Goff 4,478, 2027 R2 3,704, 2027 R3 2,444 (additional 10,626). Rice's original 5,898 stays only in the Allen component; it is not double counted in Skat's component because Rice's Skat spell has an incoming consideration edge from the Goff/Allen package.
- The verified Allen component closes: Rice 5,898 original − 1,472 holding + 2,386 trade execution (received Goff 4,736 + Allen 2,490 − sent Rice 4,840) = 6,812 current descendants (Goff 4,968 + Allen 1,844).
- Chain spells: Goff and Allen drafted by Skat, traded to Allen’s Creamy Surprise on 2026-06-29 for Rice; Rice and Gainwell traded to Salt Factory on 2026-12-06 for Charbonnet, 2027 R3 (Salt Factory) and 2028 R2 (Salt Factory). Salt Factory holds Rice and Gainwell; Allen holds Goff and Allen; Skat holds Charbonnet. Current 2026-12-23 dated values: Goff 4,968, Allen 1,844, Rice 3,944, Gainwell 2,320, Charbonnet 4,268.
- Chain trades: `1349238361511985152` (2026-04-13, with Salt Factory, Charbonnet out), `1376499959444049920` (2026-06-29, with Allen, Goff + Allen out / Rice in), `1435045049179045888` (2026-12-06, with Salt Factory, Rice + Gainwell out / Charbonnet + two picks in). The two received future picks remain unresolved rights, never assigned to a player.
- Pick 3.07 was proven held by Skat through observed trades, so its conversion to Carson Beck matches and closes Charbonnet’s component at residual 0 (conversion impact −1,239; Beck opening 1,047, current 2,557). Pick 2.07 similarly converts to Nicholas Singleton in the Blake Corum component (opening 2,905, current 2,306; conversion impact −403, component residual 0). Pick 4.07 was proven held by Salt Factory and converts to Oscar Delp inside the Salt Factory component (opening 1,193, current 2,203; conversion impact −795). All three players are on Bye Week’s current roster with no observed transfer, so those components stay approximate with custody mismatch/unverified issues and never enter verified totals.
- Charbonnet’s approximate component shows the reacquisition/return path separately from the verified components; its custody issues keep it out of verified totals. Every eligible investment is covered by the same component rules and validated in the receipt (490 verified / 39 approximate Gold components; 60 draft-owner reconciliations, all startup, and 0 rookie selections rewritten; the 9 untraded rookie picks whose players moved later keep their original pick owner and no false pick-transfer warning remains).

## 3. Competitive trade intelligence and every material allocated result

`trade-outcomes.js` now exposes weekly marginal joint-allocation rows and separates **observed results**, **direct reversal scenarios** and **joint portfolio allocation estimates**; UI guardrails state that counterfactual estimates are not causal facts and do not show that one trade alone caused wins, losses or titles.

### Skat Pack — Jonathan Taylor / Nico Collins trade `1394925696073072640` (2026-08-17)

Skat Pack sent TreVeyon Henderson, 2027 R1 (own), 2028 R1 (own) and 2027 R2 (The Gambler) for Jonathan Taylor and Nico Collins.

- **Observed covered-week record.** 14 weeks: with covered trades active 10 H2H + 11 median = 21 wins; without all covered trades active 11 H2H + 10 median = 21 wins; points 2,408 with vs 2,474.28 without. These are observed/counterfactual totals, not causal attribution. Full season portfolio was 10 H2H + 11 median = 21 wins in both scenarios (−1 H2H, +1 median, 14 approximate weeks).
- **Direct reversal (this trade removed alone while held).** 4 weeks changed, 5 changed games: +3 head-to-head, +2 median, +5 total scenario wins. Game ledger: 28 games, 21 actual wins vs 16 without, gained 5, lost 0, net **+5**. Changed games: W1 H2H (205.82 vs 185.82), W4 H2H and median (151.40 vs 117.06), W7 median (173.08 vs 162.88), W10 H2H (193.14 vs 168.34).
- **Joint allocation (this trade's marginal Shapley-style share across 9–13 overlapping active trades per week).** **+5.3928 win equivalents** = +3.3336 H2H + 2.0591 median; allocated points 170.10. All 14 weeks are approximate due shared-week trades; exact weeks 0.

| Wk | Opp | Points actual → without | H2H actual → without | Median actual → without | Direct reversal H / M | Joint allocation H / M |
| ---: | ---: | --- | --- | --- | --- | --- |
| 1 | 3 | 205.82 → 185.82 | 1 → 0 | 1 → 1 | +1 / 0 | +1 / 0 |
| 2 | 10 | 172.66 → 157.06 | 1 → 1 | 1 → 1 | 0 / 0 | 0 / 0 |
| 3 | 6 | 196.72 → 196.72 | 1 → 1 | 1 → 1 | 0 / 0 | 0 / 0 |
| 4 | 9 | 151.40 → 117.06 | 1 → 0 | 1 → 0 | +1 / +1 | +1 / +1 |
| 5 | 7 | 193.46 → 192.06 | 1 → 1 | 1 → 1 | 0 / 0 | 0 / 0 |
| 6 | 8 | 120.72 → 99.62 | 0 → 0 | 0 → 0 | 0 / 0 | 0 / +0.1364 |
| 7 | 2 | 173.08 → 162.88 | 0 → 0 | 1 → 0 | 0 / +1 | +0.1818 / +0.2273 |
| 8 | 5 | 183.68 → 183.68 | 1 → 1 | 1 → 1 | 0 / 0 | 0 / 0 |
| 9 | 4 | 184.48 → 180.40 | 1 → 1 | 1 → 1 | 0 / 0 | 0 / 0 |
| 10 | 3 | 193.14 → 168.34 | 1 → 0 | 1 → 1 | +1 / 0 | +0.5909 / 0 |
| 11 | 10 | 141.34 → 135.04 | 1 → 1 | 0 → 0 | 0 / 0 | 0 / 0 |
| 12 | 6 | 149.24 → 115.04 | 0 → 0 | 0 → 0 | 0 / 0 | +0.2917 / +0.5417 |
| 13 | 9 | 160.40 → 160.40 | 1 → 1 | 1 → 1 | 0 / 0 | 0 / 0 |
| 14 | 7 | 181.86 → 166.96 | 0 → 0 | 1 → 1 | 0 / 0 | +0.2692 / +0.1538 |

Weekly joint-allocation delta points (covered-trade actual minus removing all covered trades) are W1 +26.82, W2 +15.60, W3 0, W4 +2.42, W5 +0.49, W6 −4.76, W7 −22.28, W8 0, W9 +3.53, W10 +11.36, W11 +6.15, W12 −1.42, W13 0, W14 −9.20. Some weeks with positive allocation have negative covered-trade points delta because the marginal share is versus the joint portfolio, not versus this trade alone; this is why direct reversal and joint allocation are shown separately.

### All materially positive/negative allocated results

`allocatedOutcomeAudit` audits all 32 league trades and 64 sides. Material means `|regular allocated win equivalents| >= 0.5`, or `|playoff/title allocated| >= 0.5`, or `|direct game-ledger net| >= 1.0`. There are **20 material sides (8 positive, 12 negative by regular allocated total)**. Every material side has its complete covered weekly rows, direct changed games with observed scores, and guardrails in the receipt (`allocatedOutcomeAudit.materialSides`); all 64 sides are listed in `allocatedOutcomeAudit.trades`.

| Date | Trade | Team (vs opponent) | Allocated regular (H + M) | Direct net | Changed games | Weeks |
| --- | --- | --- | --- | ---: | ---: | --- |
| 2026-09-06 | `1401331720761933824` | Team 7 vs Bye Week | +1 (0, +1) | +1 | 1 | 14 exact |
| 2026-09-06 | `1401331720761933824` | Bye Week vs Team 7 | −0.5 (−0.25, −0.25) | 0 | 0 | 14 exact |
| 2026-08-24 | `1397445395025522688` | Team 3 vs The Gambler | −2 (0, −2) | −2 | 2 | 14 exact |
| 2026-08-24 | `1397445395025522688` | The Gambler vs Team 3 | −0.0833 (−0.25, +0.1667) | +1 | 1 | 14 exact |
| 2026-08-17 | `1394925696073072640` | Skat Pack vs Bye Week | +5.3928 (+3.3336, +2.0591) | +5 | 5 | 14 approx |
| 2026-08-17 | `1394925696073072640` | Bye Week vs Skat Pack | −4.8333 (−2.5833, −2.25) | −3 | 3 | 14 exact |
| 2026-08-12 | `1393058867763507200` | Skat Pack vs The Gambler | −0.6364 (−0.3916, −0.2448) | −1 | 1 | 14 approx |
| 2026-08-12 | `1393058867763507200` | The Gambler vs Skat Pack | +1.5833 (−0.0833, +1.6667) | +1 | 3 | 14 exact |
| 2026-06-29 | `1376499959444049920` | Allen’s Creamy Surprise vs Skat Pack | +1 (0, +1) | +1 | 1 | 12 exact |
| 2026-05-24 | `1364384287255691264` | Skat Pack vs Bye Week | −0.4161 (−0.7078, +0.2917) | −3 | 3 | 14 approx |
| 2026-05-24 | `1364384287255691264` | Bye Week vs Skat Pack | −1.8333 (−1.25, −0.5833) | +1 | 1 | 14 exact |
| 2026-04-13 | `1349238361511985152` | Skat Pack vs Salt Factory | −0.3409 (−0.2576, −0.0833) | −2 | 2 | 12 approx |
| 2026-04-13 | `1349238361511985152` | Salt Factory vs Skat Pack | +2.5 (+1.5, +1) | +3 | 3 | 12 exact |
| 2026-04-12 | `1348855456918929408` | Skat Pack vs Team 7 | −1.1705 (−0.9205, −0.25) | −3 | 3 | 14 approx |
| 2026-03-06 | `1335552702263865344` | Allen’s Creamy Surprise vs Skat Pack | −1 (0, −1) | −1 | 1 | 14 exact |
| 2026-09-27 | `1409852097779838976` | Skat Pack vs Salt Factory | −2.7614 (−1.9729, −0.7885) | −5 | 5 | 11 approx |
| 2026-09-27 | `1409852097779838976` | Salt Factory vs Skat Pack | +2 (+0.5, +1.5) | +2 | 2 | 11 exact |
| 2026-10-09 | `1414399992222801920` | The Gambler vs Skat Pack | +0.0833 (−0.5833, +0.6667) | −1 | 3 | 9 exact |
| 2026-11-21 | `1427820274018971648` | The Gambler vs TURBONUTZ | +1.4167 (+0.9167, +0.5) | 0 | 0 | 3 exact |
| 2026-12-06 | `1435045049179045888` | Salt Factory vs Skat Pack | −0.5 (0, −0.5) | −1 | 1 | 1 exact |

Key negative material Skat results investigated: **−2.7614** on Jameson Williams → 2027 R1 (Salt Factory), 11 weeks, direct −5 (changed games W7 H2H, W11 median, W12 H2H+median, W14 H2H; joint allocation weeks W7 −0.5909 H, W11 −0.5 M, W12 −0.375 H / −0.25 M, W14 −0.9615 H / −0.0385 M); **−1.1705** on Blake Corum → 2026 R2 (Team 7), 14 weeks, direct −3 (changed W7 H2H, W12 H2H+median); **−0.6364** on Jakobi Meyers → Jordan Mason (The Gambler), 14 weeks, direct −1 (W14 H2H). Skat’s other material negative sides are −0.4161 on Jerry Jeudy/Emanuel Wilson/Eli Stowers → Mike Evans/David Njoku/Travis Hunter (direct −3; allocation mixes +0.2917 median), −0.3409 on Gray/Charbonnet/Mitchell → picks (direct −2), and the JT/Nico positive side above. Non-material Skat sides are all within the 0.5 allocated and 1.0 direct thresholds; all 23 Skat trades and 32 league trades are reconstructed.

## 4. Calculator and Coach advancement

`dynasty-intelligence.js` adds `advisorBrief` do-nothing baselines, `tradeTargets`, action items and `tradeActionBrief`; `trade.html` and `coach.js` render action comparison cards with `renderTradeActionComparisonHtml`. The comparison uses verified roster needs, legal lineup slots, opportunity cost, depth, market pricing and draft capital already in shared Vault core, and compares the proposed action against doing nothing using existing verdict levels. No grading weight, pricing formula or Vault Values value changed.

## 5. Performance and reliability

- Removed static `asset-lifecycle.js` from `draft.html`, `managers.html` and `trade_grades.html`; each page loads it on first paint or on demand through a versioned lazy loader (`ensureAssetLifecycle` / `loadAssetLifecycle`). Draft Center loads it only when the user opens the rookie lifecycle panel; Managers loads after first paint and Trade Grades loads when a trade popup opens.
- Shared graph caches in the ledger (`invConvEdgesByGroup`, `invEventById`, `invRawIssueCache`), cached lifecycle model keyed by input identity, and incremental DOM rendering for the long weekly allocation table.
- Lab payload (uncompressed local bytes vs Vault 4.1 baseline `2f21565f`, before → after): draft 1,148,548 → **974,770** (−169.7 KB); trade_grades 1,448,766 → **1,278,627** (−166.2 KB); managers 1,385,344 → **1,215,448** (−165.9 KB); trade 1,670,996 → 1,691,567 (+20.1 KB); team-analyzer 1,192,638 → 1,211,866 (+18.8 KB); activity +3.0 KB; today +3.0 KB. Trade/analyzer increases come from the new action-comparison code; the 251 KB lifecycle engine is no longer in the initial payload of the three heaviest pages. The draft-reconciliation and pick-ledger corrections add about 3.0 KB to the shared `vault-core.js` on every page (626,086 → 629,107 bytes).
- Repeated interactions (same process, 1,000 iterations unless noted, stable outputs; refreshed lab run in benchmarks.json): draft order 500/19.58 ms, activity filter 2,000/22.92 ms, construction+render 500/13.91 ms, advisor+render 1,000/43.92 ms, trade action+render 1,000/20.94 ms, weekly allocated render 1,000/2,069.36 ms, Gold lifecycle cache hit 38.53 ms. Lab timings vary between runs; outputs are identical.
- Memory test (refreshed lab run): two batches × 400 rounds of advisor, construction, trade-action, weekly-allocation render and activity filter helpers. Heap 53.0 → 41.8 → 62.5 MB (total +9.4 MB; second batch +20.7 MB); RSS 190.3 → 192.7 → 193.6 MB (total +3.3 MB; second batch +0.9 MB). Heap varied with GC timing across runs, while RSS rose only modestly; no unbounded RSS growth was shown, but allocator/GC noise remains and this is not a leak proof.
- Gold lifecycle run: pipeline 8,870 ms / 62 requests / 9.04 MB, model build 197 ms, ledger verification 43 ms, 0 derived requests; cache build 378.8 ms, hit 38.53 ms with same object. Deltas versus the Vault 4.1 baseline receipt are in [benchmarks.json](audit/vault42/benchmarks.json) (model build +79 ms, cache build +237.8 ms, hit +24.2 ms, RSS after model −21.1 MB); single-run lab numbers vary with machine and network.
- WebKit CI is run on the pushed topic branch via `.github/workflows/browser-smoke.yml` `workflow_dispatch` (`webkit_only=true`); results are recorded in the audit. Local browser suites use Chromium; local WebKit cannot launch because required system libraries are absent and sudo is unavailable.

## 6. Crawler protection

`feature/crawler-lifecycle-readiness` is retained as a separate branch. Commit `f0abe645` ("Harden crawler lifecycle audit and recovery plan") is reachable on the branch; the branch was merged with latest main into `f99602c8` and pushed without force, preserving both histories and all prior f0abe645 changes. Mocked checks pass on that merge: `check-crawler-lifecycle.cjs`, `check-unified-sleeper.js`, `check-sleeper-paced-reader.cjs`, `check-crawl-guard.cjs`. No historical bulk collection was triggered. Private database verification stays deferred until the research computer is available. Crawler changes are not merged into Vault 4.2 production.

## 7. Validation, release and limits

Local validation: `check-asset-lifecycle.js` (565 assertions), `check-dynasty-intelligence.js` (812 assertions), `check-trade-outcomes.js`, `validate-asset-lifecycle.js` (20/20 checks; independent ledger, pick-ledger, custody-evidence, chain and material-audit checks; receipt 1,216,554 bytes), core load, math, site checks and Chromium browser suites. Exact results, commit SHAs, push/deploy status and production verification are added in the release section below and in the audit.

Unresolved limits: approximate components are excluded from verified lifetime totals; historical completed-season chains have renewal custody disagreements segmented as approximate; Gold is a selected single-season case, not a population estimate; allocated win equivalents and direct reversals are counterfactual estimates, not causal facts; 2027 future picks remain unresolved rights; browser checks are Chromium plus hosted WebKit, with no physical iOS/Android/Safari/screen-reader pass; private DB and historical bulk collection are deferred. Next action: deploy validated build through the existing Pages path, verify live assets/stamps and live pages, then review approximate slices and collect device/WebKit evidence.

## Release record

- **Commits and push.** Topic commit `bf04c95b` pushed to `feature/vault-4-2-investment-intelligence`. Merged `origin/main` `0561be3c` at `cf1940cd` (2026-12-24), fast-forwarded `main` and pushed. Remote `main` advanced with scheduled data commits `76de07d2` and `c467a2eb` (Vault 4.2 files unchanged). Rollback revision: `2f21565f` (pre-Vault-4.2 main).
- **Local validation.** 79/79 local check-site workflow commands passed, including `check-core-loads.js`, `check-math.js`, `check-asset-lifecycle.js` (546 assertions), `check-dynasty-intelligence.js` (812 assertions), `check-trade-outcomes.js` weekly allocation tests, and independent `validate-asset-lifecycle.js` (17/17 checks; receipt 1,148,642 bytes; every script parses). Staged `stamp-assets.js --check` passed. Chromium suites passed: `check-browser-ui.cjs` (320/390/768/1280, axe 0, no overflow), `check-phase-two-browser.cjs`, `check-live-manager-browser.cjs` (Gold TURBONUTZ, 32 graded, FULL LEAGUE STRATEGY AUDIT violations 0), local draft lazy-load test (one `/asset-lifecycle.js?v=028f9873` request, 40 rookie selections, 0 px overflow), and `check-published-site.cjs`.
- **Hosted CI.** WebKit-only dispatch run `51551328558` (job `159323864229`) **success** on `bf04c95b`: step Run the same interactions in WebKit completed successfully; Chromium steps skipped by input. On `cf1940cd`: Check site code run `51551639574` success, Browser UI smoke run `51551639568` success, Control source receipts run `51551639651` success.
- **Deployment.** Pages build `1499402215` on `c467a2eb` completed `built` after 65,016 ms. The earlier builds for `cf1940cd` (`1499399385`) and `76de07d2` (`1499400518`) reported transient Page build failed during rapid scheduled commits; the scheduled descendant build succeeded and serves Vault 4.2.
- **Production verification (live `https://jacobpalmer60-coder.github.io/vault/`, deployment `c467a2eb`).** Served `asset-lifecycle.js?v=028f9873` returns HTTP 200 and its normalized blob SHA-1 prefix matches `028f9873` (251,061 bytes). Live Chromium at 390 px with League of Gold: Managers shows 10 managers, 32 completed trades, deferred verified Skat ledger (48 components, 61 roots, 96 spells, reconciled and complete, 0 px overflow); Trade Grades shows 32 reliably graded of 32 and loads the lifecycle model with 0 px overflow; Draft Center has no `AssetLifecycle` engine or model before click, then makes exactly one request `/vault/asset-lifecycle.js?v=028f9873` and renders 40 rookie selections with 0 px overflow; Patch Notes shows the Vault 4.2 reconciled ledger and doing-nothing entries with 0 px overflow; `docs/vault-4-2.html`, `docs/audit/vault42/VAULT42_AUDIT.html`, `docs/audit/vault42/benchmarks.json` and `docs/ROADMAP.html` return HTTP 200; no page errors. `check-published-site.cjs` passed against production with `vault-core.js?v=d51e9d7a` and `vault-nav.js?v=66a6fc31`.
- **Crawler protection.** Remote branch `feature/crawler-lifecycle-readiness` is at merge `f99602c8` (parents `2f21565f`, `f0abe645`), pushed fast-forward; `f0abe645` is an ancestor and retrievable on GitHub. Mocked checks passed on the merge commit (`check-crawler-lifecycle.cjs`, `check-unified-sleeper.js`, `check-sleeper-paced-reader.cjs`, `check-crawl-guard.cjs`). No historical bulk collection was triggered; crawler changes are not in production; private DB verification remains deferred.
- **Post-release fix (draft-reconciliation correction).** Commit `764c135b` fixes `Vault.reconcileDraftSelectionOwners` so a consistent observed pick-right transfer chain is primary evidence for rookie selections and later roster custody never overwrites a proven pick owner. It closes 3 Gold residual mismatches (Nicholas Singleton, Carson Beck, Oscar Delp), adds 2 regression assertions (546 total), and refreshes the receipt, research synthesis, benchmarks, docs, patch notes and asset stamps. Merged scheduled `debfb947` at `c3d2fec7` and pushed to `main`; remote `main` then advanced with data-only scheduled commits `1fd86c37` and `0407c426`. Hosted CI on `c3d2fec7`: Check site code run `51660465489` success, Browser UI smoke run `51660465487` success, Control source receipts run `51660465414` success. Pages build `1501168971` on `c3d2fec7` failed while scheduled commits landed immediately after; build `1501171561` on `0407c426` completed `built` (62,631 ms).
- **Post-release production verification (live `0407c426`).** Served `vault-core.js?v=8b0c56b1` returns HTTP 200, is byte-identical to local (628,150 bytes, git blob SHA-1 prefix `8b0c56b1`). Live Managers with League of Gold (1024 px viewport) shows 10 managers, 32 completed trades, Gold coverage **529 components = 490 verified + 39 approximate**, 568 roots, issue counts matching the receipt, integrity 3 current-roster-mismatch / 3 open-spell-not-on-current-roster / 9 draft-pick-right-transfer-unobserved / 1 unobserved-prior-pick-transfer; Skat verified ledger 48 components, 61 roots, 96 spells, terminal 144,954, lifetime −22,977 (−13.6824%), residual 0; Skat approximate segment 6 components, reported current value 16,264, verified descendants inside 4,210, reported residual 0 (incomplete), matching issue counts; Charbonnet component current 6,767 residual 0, Salt Factory component current 15,126 residual 0, Corum component current 2,306 residual 0; no horizontal overflow (scrollWidth 1009 vs innerWidth 1024) and no uncaught page JS errors (optional `data/history/injuries-2025.jsonl` remains a 404). Live Patch Notes includes the draft-reconciliation fix; `docs/vault-4-2.html`, `docs/audit/vault42/VAULT42_AUDIT.html`, `docs/audit/vault42/benchmarks.json` and `docs/ROADMAP.html` return 200 with the updated numbers. Local Chromium suites and hosted WebKit were not rerun for this incremental fix; hosted Browser UI smoke passed on `c3d2fec7`.
- **Pick-ledger and custody audit correction.** Commit `f056e68d` fixes rookie pick reconciliation (rookie picks follow observed pick-right chains only; 60 startup reconciliations, 0 rookie), adds official traded-picks ledger checks and dated custody evidence to the receipt (20/20 checks; 1,216,554 bytes; 565 assertions), and refreshes benchmarks, docs and patch notes. Pushed to `main`; scheduled data-only commits `1a19e4e2` and `f052e6b8` followed. Hosted CI on `f056e68d`: Check site code run `51671264094` success, Browser UI smoke run `51671264133` success, Control source receipts run `51671264075` success. Pages build `4714` on `f056e68d` was cancelled by the incoming scheduled commits; build `4716` on `f052e6b8` completed `built` (`success`) at 2026-12-24T21:38:50Z. Live production on `f052e6b8` serves `vault-core.js?v=a9e042f0` (HTTP 200, blob SHA-1 `a9e042f0`, byte-identical to local); live Gold receipt is 1,216,554 bytes with `passed=true`, 20/20 checks, 60 startup / 0 rookie reconciliations, 0 `draft-pick-right-transfer-unobserved` warnings, 12 custody cases (11 weekly + 1 dated drop), 26 missing-mark components, 490 verified / 39 approximate components and current verified descendants 1,407,249; live Patch Notes, `docs/vault-4-2.html`, audit, `benchmarks.json` and `ROADMAP.html` return 200 with updated values.
- **Not completed / limits.** No physical iOS/Android/Safari/screen-reader pass; no production web-vitals collection; approximate ledger slices remain excluded (39 Gold, 207 Gold8, 446 Montana); Gold is a selected single-season case; counterfactual allocations are not causal facts; 2027 future picks remain unresolved rights. Next steps are in the audit.
