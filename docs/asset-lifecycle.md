# Universal asset lifecycle and manager investment intelligence

Checkpoint date: 2026-12-24 UTC. Feature branch `feature/asset-lifecycle-intelligence`, started from verified Dynasty Intelligence 3.0 successor `8148bdc1`. Milestone commits: `1909095e` (foundation), `9953ae17` (lifecycle engine, draft-owner reconciliation, tests), plus the UI and validation/research commits listed in the handoff report. No merge to `main`, no deployment, no Vault Values change, no production grading-weight change and no scheduled collection change.

## Scope and integration

- `vault-core.js` normalizes the existing transaction, draft, roster, weekly-lineup, pricing and outcome evidence into one `lifecycle` input. It also reconciles reported draft-selection owners against observed custody before the lifecycle model consumes selections.
- `asset-lifecycle.js` builds one shared model: assets, ownership spells, a many-to-many event graph, valuations, ownership-only production, matched timing horizons, at-time vs eventual classifications, per-spell investments and per-franchise manager reports. It reuses `Vault.buildHistoricalPricer` (`playerQuote` / `pickQuote`), `Vault.tradeTimingIndex`, `Vault.ownershipProduction`, existing grades, portfolio allocations and `seasonMetricsByFranchise`. It does not duplicate grading weights or pricing formulas.
- UI integration is in existing pages only: `managers.html` (manager long-term investment report inside the existing manager record), `trade_grades.html` (asset lifecycle section in the trade popup for graded and unpriced trades), and `draft.html` / `draft-center.js` (on-demand rookie draft lifecycle filtered by the selected manager). Every asset has an inspector with ownership timeline, forward branches, backward provenance, 7/30/90/365/730-day horizons and Previous/Next navigation.

## Demonstrated foundation / data-integrity fixes

1. **Draft selection owner labels conflict with custody (League of Gold).** Raw startup `roster_id` / `slot_to_roster_id` labels disagree with observed custody for startup slots 1 and 7 (30/30 selections each; raw reported roster 3 vs actual 9, and raw 9 vs actual 3), and some rookie selections conflict with later current roster custody. `Vault.reconcileDraftSelectionOwners` uses a consistent observed pick-right transfer chain as primary evidence for rookie selections, so a proven pick owner is never overwritten by later roster custody. Otherwise it reconciles the drafted player's initial owner to the earliest observed drop `fromHandle`, else current roster custody. Raw reported fields are preserved; `ownerReconciliation`, `ls.draftOwnerReconciliations` and `ls.integrity.draftOwnerReconciliations` record the change. Rookie pick provenance (`originalHandle`) is preserved. Gold reconciles 69 selections (60 startup, 9 rookie), has 0 drop-owner-mismatch issues, and discloses 3 current-roster custody mismatches (Carson Beck, Nicholas Singleton, Oscar Delp) instead of rewriting proven draft ownership.
2. **Trade Grades deep-link crash.** `trade_grades.html` destructured the loaded league `history` into a local variable named `history`, shadowing `window.history`; opening a `#trade-...` link threw `history.replaceState is not a function`. Renamed to `leagueHistory`; deep-linked popup now opens with the lifecycle section.
3. **Unobserved production/RA presentation.** Spells with zero observed usage weeks expose `replacementAdjusted: null` instead of a misleading `0.0`; summaries treat them as unavailable, never as zero evidence.

## Method

### Graph and ownership spells

- Each ownership period of a player or pick right is a spell node with acquisition event/type/date/manager/team/cost, disposition event/type/date/destination, and current status.
- A trade creates **shared consideration edges** from every outgoing spell of an owner to every incoming spell of the same owner (`shared: true` when a package has more than one asset on either side). No outgoing asset is paired to a specific incoming asset. Multi-team trades create the same edges for every participating side.
- Draft conversion creates a pick-right spell → selected-player spell edge (`draft-conversion`, not shared). If the pick right was traded, the earlier spell and consideration chain remain attached.
- Waiver/free-agent/drop events create continuity links (`previousSpellId`, `continuity`) but no trade consideration edges and no false drop↔add pairing. A later reacquisition starts a new ownership spell linked to the prior one.
- Exact duplicate transactions are applied once and disclosed. Conflicting duplicates with the same ID are not applied; the ID is recorded as an error-level integrity issue. A trade add without an existing open spell creates no invented edge and is flagged. Current-roster players with no observed acquisition become `unobserved-origin` spells excluded from manager investment cost/change totals.
- Current/future pick rights come from the league pick ledger; snapshot-only rights use the latest pick value only as a display fallback (`snapshot-only`), never as a dated acquisition/sale quote. Unresolved rights are never assigned to a specific player unless a draft conversion is observed.

### Value and production

- Acquisition, disposition and current values come from dated quotes with a freshness window. Missing, stale, future, undated or snapshot-only values are disclosed and never turned into zero. For every spell, market change is acquisition value → disposition value (realized, closed) or → current value (unrealized, open). Overlapping counterfactuals and shared-package consideration are not added into another counterfactual.
- Production calls existing `Vault.ownershipProduction` with the league's replacement levels and player positions. Only fully observed weeks while the franchise owned the player count; mixed transfer weeks and incomplete scoring weeks are withheld. Starter and bench starts/weeks, reported starter/bench points and replacement-adjusted starter/bench/total are separate. Replacement-adjusted uses observed points minus the existing positional replacement level for every eligible observed starter/bench week.
- Horizons 7, 30, 90, 365 and 730 days are evaluated separately and never summed. Acquisition classifications use trade-date quotes/grade bucket/pre-trade strategy only; eventual outcomes and post-sale scoring are separate fields. Buying labels include bought-before-appreciation, bought-at-discount and productive-at-discount. Selling labels include sold-before-depreciation, sold-low-but-avoided-loss and sold-high-before-declining-production.
- At-time reasonableness excludes every later outcome. Eventual classifications use existing joint portfolio allocation (`allocatedOutcome`) and market returns; they are event-level and never allocated to one asset in a package.

### Manager career reports

Each franchise report keeps: manager tenure and changes; inherited vs current-manager vs origin-uncertain spells; market acquisition value, realized/unrealized/current value and preservation; best/worst long-term investments; production by acquisition type and category; buying/selling/timing evidence; draft selections, acquired-pick selections, pick rights in/out and current descendant union (deduplicated across converging branches); current holdings with custody verification; unresolved future investments; assets held from earlier transactions; season/renewal performance; schedule luck and lineup efficiency from existing metrics; competitive recognition and titles. Trading skill, lineup management and drafting skill are separate descriptive evidence blocks. A championship or value-sacrifice result is recognized competitively without automatically classifying the manager as a good market trader.

## League of Gold benchmark (`1313454100225990656`)

Reconstructed from live bounded pipeline evidence and independently checked against raw draft/transaction/roster/weekly records (`scripts/validate-asset-lifecycle.js`, receipt `data/market-history/asset-lifecycle-gold.json`, passed 13/13 checks, 0 failed independent checks).

### Required chain

| Step | Asset / pick | Acquisition | Value at acquisition | Disposition / current | Value at disposition/current | Owned production |
| --- | --- | --- | --- | --- | --- | --- |
| Startup 10.06 → Jared Goff (3163) | Pick 10.06, overall 96, owner 1 (Skat Pack) | 2026-02-06 startup-draft | 4,478 | Sent to team 4 in tx `1376499959444049920`, 2026-06-29 | 4,736 (+258, +5.8%) | none while owned by 1; team 4: 2 starts, 28.06 starter pts, RA +5.38 |
| Rookie 3.03 → Kaytron Allen (13405) | Pick 3.03, overall 23; original slot 6, selecting owner 1 (reconciled) | 2026-05-04 rookie-draft | 2,288 | Sent to team 4 in same tx, 2026-06-29 | 2,490 (+202, +8.8%) | none while owned by 1; team 4: 15 bench weeks, 0 starter pts, RA −128.50 (15 covered weeks) |
| Startup 18.06 → Kenny Gainwell (7567) | Pick 18.06, overall 176, owner 1 | 2026-02-06 startup-draft | 2,832 | Sent to team 8 in tx `1435045049179045888`, 2026-12-06 | 2,408 (−424, −15.0%) | team 1: 1 start, 10.6 starter pts, 11 bench, 69.2 bench pts, RA −40.2; team 8: 2 bench weeks, RA −20.0 |
| Rashee Rice (10229) | Startup-drafted by team 4 (overall 47); received by Skat Pack in tx `1376499959444049920`, 2026-06-29 | team 4 value 5,898 → Skat Pack at 4,840 | 4,840 | Sent to team 8 in tx `1435045049179045888`, 2026-12-06; team 8 dated current value 3,944 (2026-12-23) | 4,174 at sale | team 4: none; team 1: 9 starts, 94.6 starter pts, 3 bench, RA −22.98; team 8: 2 starts, 8.2 pts, RA −11.4 |
| Zach Charbonnet (9753) | Startup-drafted by team 1 (overall 125); traded to team 8 on 2026-04-13 in tx `1349238361511985152`; returned to team 1 in tx `1435045049179045888`, 2026-12-06 | 3,732 at startup; team 8 at 3,667 | — | held by team 1; dated current value 4,268 (2026-12-23) | 4,268 | team 1 first spell: none; team 8: 1 start, 11 bench, 9.4 starter pts, RA −85.1; team 1 second spell: 2 starts, 24.6 pts, RA +4.6 |

- Transaction `1376499959444049920` (2026-06-29, week 1): Skat Pack sent Jared Goff + Kaytron Allen; received Rashee Rice. Four shared consideration edges (all shared); no per-asset pairing.
- Transaction `1435045049179045888` (2026-12-06, week 13): Skat Pack sent Rashee Rice + Kenny Gainwell; received Zach Charbonnet + 2027 third-round pick (original team 8) + 2028 second-round pick (original team 8). Twelve shared consideration edges; raw transaction endpoint matched.
- Current holders: Goff and Allen team 4; Rice and Gainwell team 8; Charbonnet team 1. All confirmed by model, pipeline teams and direct raw rosters.
- Tracked future picks `pick:2027-3-8` (value 2,429) and `pick:2028-2-8` (3,185) are unresolved, owned by team 1, original owner team 8; neither is assigned to a player. Skat Pack has 11 unresolved future investments in total (the other picks come from other trades/own capital). No initial draft pick is assigned to a specific final descendant; draft-capital descendants are reported only as a deduplicated union.
- The benchmark logic is generic reconstruction; no Gold player, pick, team or transaction ID is hardcoded in engine logic, pricing or grading.

### All Skat Pack trades (23)

The model reconstructs all 23 Skat Pack trades and all 32 league trades across 10 franchises. Skat Pack trade list (date, tx, partner, sent → received):

1. 2026-02-24 `1331823394726903808` vs 2: J.K. Dobbins, Quentin Johnston → Christian McCaffrey
2. 2026-03-01 `1333884259152171008` vs 8: Juwan Johnson → Jordan Mason
3. 2026-03-06 `1335552702263865344` vs 4: Tyjae Spears + 2026 R3 own pick → Kyler Murray
4. 2026-03-22 `1341274561504616448` vs 3: Trevor Lawrence, Harold Fannin Jr. → Joe Burrow, Jerry Jeudy
5. 2026-04-12 `1348855456918929408` vs 7: Blake Corum → 2026 R2 pick (original team 7)
6. 2026-04-13 `1349238361511985152` vs 8: Noah Gray, Zach Charbonnet, Adonai Mitchell → 2026 R3 (original 7), 2026 R2 & R3 (Salt Factory)
7. 2026-04-29 `1355017065781547008` vs 5: Travis Etienne Jr., George Pickens → Rome Odunze, TreVeyon Henderson
8. 2026-05-03 `1356783234234478592` vs 6: 2027 R2 & R3 own picks → 2026 R2 & R3 picks (Scrooge McDucks)
9. 2026-05-24 `1364384287255691264` vs 9: Jerry Jeudy, Emanuel Wilson, Eli Stowers → Mike Evans, David Njoku, Travis Hunter
10. 2026-06-29 `1376499959444049920` vs 4: Jared Goff, Kaytron Allen → Rashee Rice
11. 2026-07-03 `1378901354868649984` vs 5: Christian McCaffrey, Jordan Mason → Cam Skattebo + 2027 R2 (The Gambler)
12. 2026-08-03 `1389862669355347968` vs 9: Tory Horton → Cyrus Allen
13. 2026-08-12 `1393058867763507200` vs 5: Jakobi Meyers → Jordan Mason
14. 2026-08-17 `1394925696073072640` vs 9: TreVeyon Henderson + 2027 R1 own, 2028 R1 own, 2027 R2 (The Gambler) → Jonathan Taylor, Nico Collins
15. 2026-09-09 `1403547463830323200` vs 8: MarShawn Lloyd → 2027 R2 (Salt Factory)
16. 2026-09-27 `1409852097779838976` vs 8: Jameson Williams → 2027 R1 (Salt Factory)
17. 2026-10-09 `1414021663351140352` vs 9: Jonah Coleman → Kirk Cousins
18. 2026-10-09 `1414399992222801920` vs 5: Kirk Cousins → Deshaun Watson
19. 2026-11-12 `1425943777045921792` vs 9: Dohnte Meyers → Tyreek Hill
20. 2026-12-03 `1433271862678278144` vs 9: Darnell Washington → Brandon Aiyuk
21. 2026-12-05 `1434719867117785088` vs 8: Eli Raridon → Ollie Gordon II
22. 2026-12-06 `1435045049179045888` vs 8: Kenny Gainwell, Rashee Rice → Zach Charbonnet + 2027 R3 (Salt Factory) + 2028 R2 (Salt Factory)
23. 2026-12-10 `1436539727191769088` vs 6: 2027 R4 own pick → Darren Waller

### Skat Pack franchise summary

- Coverage: 1 season (2026), 198 normalized transactions (32 trades, 40 waiver, 124 free agent, 2 commissioner), 2 drafts, 340 selections (300 startup, 40 rookie), 538 applied events, 711 spells, 415 players tracked, 160 picks tracked, 120 open pick spells, 40 converted picks, 10 franchises.
- Market (all 112 Skat Pack spells): acquisition value 280,236 across 92 priced spells (20 unpriced); total change +7,264; realized +8,469; unrealized −1,205; current verified holdings value 156,355; market preservation +2.59%.
- Production (83 player spells; 50 known, 33 unavailable/no observed weeks): 162 starts, 365 bench weeks, 2,549.98 reported starter points, 1,339.3 reported bench points; replacement-adjusted total −1,816.32 (starter +752.79, bench −2,569.11). Totals contain incomplete observed weeks (`*`), disclosed and never filled with zero.
- Draft capital: 39 selections (30 startup, 9 rookie), 4 rookie selections using acquired picks, 11 pick rights acquired in trades, 7 traded away, 1 first-round pick in, 2 first-round picks out; current descendant union from selections value 218,288 (deduplicated across owners/branches).
- Competitive: 21–7 record, 21.33 expected wins, schedule luck −0.33, lineup efficiency 85.76%, no verified title; 23 trades classified from at-time value and eventual competitive evidence: 11 no market-value sacrifice, 2 value sacrificed for competitive gain, 5 value sacrificed without competitive benefit, 5 value sacrificed with outcome unknown. Championship/competitive recognition is kept separate from market-trading skill.
- Integrity: `warnings-or-notes`, no error-level issues: 2 transactions inside draft windows (info), 340 approximate draft-pick timestamps, 9 draft-pick-right-transfer-unobserved, 3 draft-pick-custody-mismatch, 1 unobserved-prior-pick-transfer (`pick:2027-3-7`), plus 72 draft owner reconciliations disclosed. No pick provenance is invented to clear warnings.

## Other real leagues and formats

Both chains were reconstructed with the same bounded loader and a period cutoff; cross-season roster relabeling makes multi-season custody approximate, so these validate format handling and feasibility rather than clean longitudinal custody.

- **Gold 8-team superflex/median, 2024→2025** (`1181006214422151168` → `1094711595344695296`): supported, 2 seasons, 266 transactions, 23 trades, 288 selections (256 startup, 32 rookie), 655 spells, 12 franchise rows. Warnings: 78 drop-owner mismatches, 52 current-roster mismatches, 52 open owners not in final league, 1 open pick missing from snapshot, plus disclosed draft/approximate issues; 0 error issues. 102 pipeline requests (89 remote, 13 local).
- **Montana 10-team 1QB, non-median, K + D/ST, 2023→2025** (`915741380545290240` → `1048334879261343744` → `1214088500836564993`): supported, 3 seasons, 710 transactions, 23 trades, 290 selections (230 startup, 60 rookie), 1,032 spells, 14 franchise rows. Warnings: 61 drop-owner mismatches, 30 current-roster mismatches, 30 current-pick-not-open, 29 open owners not in final league, 1 pick sender mismatch, plus disclosed draft/approximate issues; 0 error issues. 148 pipeline requests (133 remote, 15 local).

## Historical research

`scripts/research-asset-lifecycle.js` inventories 54 files in `data/market-history` (9 eligible population sources, 27.4 MB), makes zero network requests and changes no Vault Values. Receipt: `data/market-history/asset-lifecycle-research.json` (`vault-asset-lifecycle-research-v1`). Every question is marked as descriptive association with `claim: false`; no causal or predictive claim is promoted.

- **Indexed vs longitudinal:** older aggregate index has 3,813,020 trades across 155,481 league-seasons; the full study census has 6,205,551 entries, 6,079,976 valid packages and 616,652 qualified (10.14%), with 3,725,447 lacking a base price. Only 3 reconstructed league chains (6 league-seasons, 78 trades, 1,174 transactions, 918 selections, 36 franchise rows — not 36 unique managers) support league-specific longitudinal reconstruction. Selected chains are not a representative population sample.
- **Active vs passive (older aggregate associations):** passive 50.78% playoff / 6.45% title; active 54.56% / 9.54%; heavy 55.18% / 11.10%. Within record groups active rates are modestly higher, but winning passive teams already reach 65% playoff and no causal claim follows.
- **Long-term market compounding:** descriptive aggregate receipts only; selected longitudinal case; no compounding forecast.
- **Timing/preservation:** pooled league-holdout dip win rate is below 50% at 7d (32.99%), 30d (39.97%) and 90d (47.02%); complete two-sided price coverage is a minority subset; no actionable edge. Team-outcome cohorts show weighted delta PPG −3.73 (2-week) and −8.61 (4-week) against a no-change baseline, with small positive win-rate deltas (+0.51pp, +0.39pp).
- **Value sacrifice vs playoff probability:** older aggregate "paid 10%+ over" cohorts had 4.7% playoff / 3.4% title vs "kept value" 6.4% / 5.0%, and later drift −14.1% vs +3.4%; no causal evidence.
- **Rebuild patterns:** older aggregate rates by record group (rebuild-labeled vs stay-the-course) do not show a reliable uniform advantage; selected league turnovers are descriptive. No predictive rebuild classifier is promoted.
- **Profitable chains → competitive success:** insufficient linked data for a cross-league population estimate; owner skill persistence correlations are 0.01–0.14 across 155,062 owners; no model promoted.

## Validation, tests and performance

- `node scripts/check-asset-lifecycle.js` passes 336 checks: synthetic fixtures for split/merge packages, convergence dedupe, multi-team trades, exact/conflicting duplicates, missing origin/transactions, draft conversion/unresolved picks, waiver/release/reacquisition continuity, production ownership boundaries and RA, acquisition/sale timing/classifications, manager turnover/inherited categories, draft capital/descendants, cache isolation, escaping, rendering, plus Gold receipt checks.
- Existing regressions pass after the loader reconciliation: `check-core-loads.js`, `check-math.js`, `check-dynasty-intelligence.js` (709 assertions), `check-historical-strategy.cjs`, `check-manager-record-parity.js`, `validate-dynasty-live.js` (21 checks), HTML script/site asset/stamp checks.
- Latest live Gold validation (`scripts/validate-asset-lifecycle.js`, passed 13/13): Gold pipeline 62 requests (51 remote, 11 local), 9.01 MB, 10,866 ms; model build 514 ms; 0 model-derived requests; independent raw verification 5 additional remote requests; cache build 158 ms, hit 0.14 ms, `{builds:1, hits:1, size:1}`, identical object on hit; RSS after pipeline 361.8 MB, after model 363.9 MB. Other chains: Gold8 102 requests/7,929 ms; Montana 148 requests/4,654 ms. Full validation run 278 remote + 39 local requests, 9.19 MB. Process wall varies with network (24.3 s in the final run); no speedup is claimed.
- Browser checks in the full cloud browser on League of Gold at 320, 390, 768 and 1280 px: Managers lifecycle report renders 31 inspect buttons in the manager view and opens the inspector at 390 px with Previous/Next working; Trade Grades deep-linked popup for tx `1376499959444049920` shows both sides and lifecycle section, no document/panel overflow at any width, inspector fits 320 px; Draft Center loads 40 rookie selections on demand and filters to 9 Skat Pack selections, inspector opens/closes at 1024 and 320 px; all checked widths had no horizontal overflow. Screens were verified by layout metrics and rendered text, not pixel-by-pixel visual review.

## Limitations and next steps

1. Multi-season cross-league custody is approximate because Sleeper renewals relabel rosters and some drops/draft-custody labels disagree; warnings are disclosed, no provenance is invented. Clean custody would need dated transfer evidence.
2. Gold draft timestamps are approximate for 340 selections; 12 Gold picks have custody/provenance gaps; 11 unresolved rights have no production yet.
3. Replacement-adjusted production and reported points include incomplete observed weeks in totals only where disclosed; missing points are never zero. Zero-usage spells expose null RA.
4. Historical research is descriptive and cannot support causal or predictive claims; the longitudinal sample is 3 selected chains, and the older millions-of-trades census is aggregate/indexed rather than league-specific lifecycle evidence.
5. Inspector/screens were tested in Chromium at four widths; no physical mobile devices or screen-reader pass was run.
6. Independent review is required before any merge to `main` or deployment. No merge, push to main or deploy was done from this branch.

## Vault 4.1 reconciliation addendum · 2026-12-24

Reconciled with Vault 4.0 `main` and Dynasty Intelligence 3.0 in `feature/vault-4-1-overhaul` at merge `82ad2710`. Correctness milestone `542897a5` and roadmap/design milestone `592b5014` address the independent review findings: pre-kickoff gap week, partial/null replacement-adjusted accounting, adds-only draft-owner overwrite, origin-specific complete descendant totals, relative-sacrifice denominator, skipped-event/pick-right counts, returning-manager tenure filter, structural content-hash cache keys, per-season roster relabel mapping and surfaced `seasonErrors`. Latest bounded live validation (`scripts/validate-asset-lifecycle.js`, 13/13 checks): Gold pipeline 62 requests (51 remote, 11 local), 9.06 MB, 6,277 ms; model build 118 ms; model-derived requests 0; cache build 141 ms / hash-aware hit 14.3 ms (`builds:1, hits:1, size:1`, same object); RSS after model 384.8 MB; 5 independent raw-verification requests; other chains Gold8 102 requests/4,466 ms and Montana 148 requests/4,198 ms; full validation 278 remote + 39 local, 9.25 MB. Skat Pack remains 23 trades / 32 league trades reconstructed, market acq 280,236 / change 7,264 / realized 8,469 / unrealized −1,205 / current 156,355, production 162 starts / 369 bench / 2,549.98 starter points / RA −1,835.04, classifications 5 unknown-outcome + 5 without-competitive-benefit + 11 no-sacrifice + 2 competitive-gain; 11 unresolved rights. Full release and residual limitations: [Vault 4.1 audit](audit/vault41/VAULT41_AUDIT.md). Crawler rollout remains separate on `feature/crawler-lifecycle-readiness` (`f0abe645`), unmerged.

## Vault 4.2 reconciled investment ledger addendum · 2026-12-24

Vault 4.2 adds `investmentLedgerFor` and `investmentComponentForSpell` on top of the same spells and graph. Closed components use same-owner trade-consideration edges and pick-right → drafted-player conversion edges; roots with no incoming edge are capital (founding root = original capital, other roots = additional capital; waiver acquisitions and opening pick capital are disclosed subsets). Holding appreciation is end mark minus opening mark per spell; trade execution is incoming package opening value minus outgoing package disposition value; draft conversion is player opening value minus pick disposition value; releases use zero proceeds and a negative market write-off. Identity closes at residual `<= 0.01`. Verified components require no issue, finite lines, verified dated terminals and reconciled residual; disputed custody, inferred transfers, unresolved provenance, missing marks, snapshot-only quotes, custody mismatches and residuals are approximate and excluded from verified totals. `sumMarketSpells` remains as explicit ownership-period market change, not lifetime return.

Latest independent Gold validation (`scripts/validate-asset-lifecycle.js`, all 17 checks pass, receipt 1,148,642 bytes; see [Vault 4.2](vault-4-2.md) and [audit](audit/vault42/VAULT42_AUDIT.md)): 529 components = 490 verified + 39 approximate; verified original 1,431,037 + additional 125,135 = 1,556,172; holding −24,193; execution +396; conversion −8,741; releases −116,385; current verified descendants 1,407,249; lifetime nominal −148,923 (−9.5698%); residual 0. Approximate reported descendants 58,262 (excluded); no approximate component has a nonzero finite residual. Gold8 is 331 verified / 207 approximate (verified terminal 805,673, lifetime −174,340); Montana is 456 / 446 (verified terminal 895,338, lifetime −529,444); renewal custody disagreements are segmented as approximate. Required chain: 5 assets / 12 spells / 4 components (2 verified, 2 approximate) / 16 events / 3 trades. All 32 league trades and 64 sides are audited for material allocated results (20 material sides with full weekly evidence in `allocatedOutcomeAudit`). `check-asset-lifecycle.js` now passes 546 assertions. Crawler branch remains separate; `f0abe645` is now an ancestor of pushed `f99602c8`.
