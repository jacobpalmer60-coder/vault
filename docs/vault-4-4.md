# Vault 4.4 — Foundation overhaul: architecture, mathematics, data integrity and research reliability

Date: 2026-12-24/25 UTC. Baseline: `main` `464b997c` (Vault 4.3 release tree). Topic branch: `feature/vault-foundation-overhaul`.
Scope constraints held: no Vault Values changes, no official pricing or grading-weight changes, no crawler rollout, no bulk collection, no API limit increase, no paid services, no private database access.
Companion records: [roadmap](ROADMAP.md), [Vault 4.4 handoff](audit/vault44/VAULT44_HANDOFF.txt), [benchmarks](audit/vault44/benchmarks.json), [Vault 4.3 ledger](vault-4-3.md), [architecture audit](architecture-roadmap-2026-12.md), [research archive recovery](RESEARCH_ARCHIVE.md).

## 1. Authoritative architecture and ownership

| Responsibility | Authoritative owner | Consumers | Notes |
|---|---|---|---|
| Strict value/date/season/pick contracts | `vault-contracts.js` (`VaultContracts`) | `team-impact.js`, `league-intelligence.js`, `dynasty-intelligence.js`, `asset-lifecycle.js`, pages | No dependency on Vault; strict conversions reject empty strings, booleans, objects, arrays, non-finite numbers. `vault-core.js` keeps equivalent local helpers for VM load safety. |
| League snapshot, roster simulation, lineups, pricing, market/contextual judgment, trade history | `vault-core.js` (`Vault`) | Calculator, Coach, Today, Analyzer, Trade Grades, Managers, Draft, research scripts | Deliberately self-contained and Node/VM-loadable; it does not require `vault-contracts.js` so the existing VM loader stays valid. |
| Pure trade-side impact arithmetic and presentation helpers | `team-impact.js` (`VaultTradeImpact`) | Calculator (`trade.html`), Coach, shared action briefs | Side-neutral; uses `VaultContracts`. |
| Descriptive league/manager evidence and ranking | `league-intelligence.js` (`LeagueIntelligence`) | Today, Managers, Team Analyzer, Coach | Uses `VaultContracts`; leaders/balance/rankings require complete pricing. |
| Dynasty/manager/draft/reconstruction evidence and roster construction | `dynasty-intelligence.js` (`DynastyIntelligence`) | Managers, Draft, Today, Team Analyzer, Calculator, Coach, Trade Grades | Uses `VaultContracts`; roster construction now matches live league evidence. |
| Ownership spells, draft custody, investment ledger, lifecycle evidence | `asset-lifecycle.js` (`AssetLifecycle`) | Draft Center, Trade Grades, Managers, research scripts | Uses `VaultContracts`; invalid keys never create assets. |
| Rendering/UI | page HTML + small inline glue | users | Pages load `vault-core.js` then `vault-contracts.js` before engines. Engines own math; pages own DOM, fetch orchestration and presentation. |
| Research receipts and offline analysis | `scripts/market-history/*`, `scripts/dynasty-*`, `scripts/research-asset-lifecycle.js`, `scripts/publish-control-research.js` | published receipts under `data/market-history/` | Read-only over checked-in data unless an explicit generator command is run; no automatic model promotion. |

Dependency direction: `vault-contracts.js` → pure engines → pages; `vault-core.js` is standalone; no circular dependency was found in the shared analytical path. `vault-core.js` retains local strict finite/date helpers so it stays VM-safe; this small helper duplication is documented as intentional and should only be consolidated after the VM loader can load `vault-contracts.js`.

Architecture audit findings:
- Duplicate roster value/age/pick aggregation existed in `league-intelligence.js` live evidence, `dynasty-intelligence.js` `rosterConstruction` and `vault-core.js` team building. They differed on skill-only vs all-position roster value, missing ages, partial prices and pick inventory. Shared definitions and parity tests now enforce the same result.
- `team-impact.js` treated missing package components and missing before/after totals as zero in places. Package player/pick value is now null when the category is nonempty and any asset is unpriced; missing snapshot totals/deltas stay null; counts disclose unpriced components.
- `dynasty-intelligence.js` `rosterConstruction` could report 0 total when picks were absent or all picks were unpriced, and could report 0 player value for an unpriced roster. It now returns null for unavailable values, keeps a priced subset only with explicit completeness flags where previously supported, and aligns player/pick/age totals with live evidence.
- `asset-lifecycle.js` accepted malformed pick keys as player assets and coerced missing/empty quote timestamps to epoch 0. Strict key/timestamp/value guards now emit `invalid-pick-key`/`invalid-asset-key`/timestamp issues and withhold unverifiable values.
- `vault-core.js` value history summed partially priced rosters as if complete, pick pricing could treat missing prices as zero/incomplete totals, missing projections produced negative VORP, lineup VORP was reported without completeness, `weekPpgs`/`missedGameCost`/`contentionWindow` caches could return stale results after input mutation, and expected H2H wins could be computed without a paired opponent. All were corrected and covered by independent checks.
- `scripts/full-completed-trade-study` census and summary wording conflated same-date two-sided price coverage with relative-timing qualification. `616,652 of 6,079,976` was the filtered relative-timing qualified count, not complete two-sided price coverage. The embedded census shows `2,365,814 of 6,079,976` valid packages have same-date positive prices (`38.91%`). The summary now reports both denominators separately and the checked-in receipt was corrected from embedded counts (no raw rerun).
- `publish-control-research.js` accepted zero-row reports. It now rejects zero-row/empty coverage and zero-row package reports, invalid coverage sums and reversed date ranges.
- `dynasty-full-study-summary.js` hardcoded workflow/artifact provenance. Provenance now comes only from explicit flags/environment and is validated before writing; writes are atomic. `dynasty-evidence-audit.js` derives run text/checks/denominators from the receipt instead of hardcoding them.
- `validate-contextual-decisions.js` claimed comparison to non-trading teams although it computes no matched non-trading baseline. That claim was removed and row denominators are explicit.
- Obsolete code removed: unused local `pickKey` in `dynasty-intelligence.js`; waiver FAAB empty/missing values no longer coerce to a recorded 0 bid.
- Deliberately not removed: legacy `tradeSideValues` wrapper (active callers), independent research/diagnostic scripts, and verified Managers evidence sections. Wholesale rewrites and feature additions were avoided.

## 2. Mathematical definitions and validation

No official pricing formula or grading weight changed (`check-math.js` reports "Math unchanged"). The validated definitions are:
- Legal lineup optimization: `Vault.bestSlotAssignment` fills restricted slots and optimizes overlapping flex slots exactly; unprojected players are excluded unless an explicit score function supplies a value. Missing projections are counted (`missingProjections`, `unfilledSlots`); VORP totals are null unless every selected player has finite VORP (`vorpComplete`).
- Positional replacement: the existing Vault replacement-level calculation was left unchanged and checked against an independent fill reference in the parity test (dedicated slots consume top players per position, then flex slots consume the next eligible players).
- Package valuation/conservation: `team-impact.js` values the priced portion of each category, reports unpriced counts, and returns null when any component in a nonempty category is unpriced. Swapping sides swaps incoming/outgoing; reverse trades negate deltas; multi-team market totals remain conserved across a simulated pool; no-op trades produce zero deltas.
- Roster totals: player value is the sum of positive priced players across all positions (not only skill positions); pick value is 0 for an explicitly empty pick inventory, null for unknown inventory or a nonempty all-unpriced inventory, and otherwise the sum of priced picks with completeness flags; weighted age uses priced players with valid ages in both numerator and denominator; leaders/rankings/balance/insights require complete pricing for all compared categories; roster value and construction totals now agree.
- Historical team value: `buildTeamValueHistory` publishes roster player value, total and optimal PPG only when every held player has a price/projection; incomplete components are null with `pricingComplete`/`picksComplete`/`projectionsComplete` flags; snapshot mutation during asynchronous history loading is rejected.
- Expected wins and luck: `Vault.seasonMetrics` expected H2H wins is computed only against the paired opponent's result per week, not against an implicit zero. Independent fixture checks confirm all-play/expected-win conservation and exact luck arithmetic for every team.
- Trade timing and historical returns: existing timing studies were reviewed, not repriced. Their coverage denominators and wording were corrected; all results remain descriptive.
- Direct vs joint counterfactuals: existing direct-reversal and joint-allocation receipts are preserved and never added together; joint shares are event-level; verified vs approximate components remain separated.
- Playoff/championship verification: existing strict title verification retained (both sides, integer season, matching context season, recognized title).
- Rounding/units: market values are nominal Vault units; roster aggregate values are sums of priced assets; percentages are computed only with positive finite denominators; zero-probability denominators return null rather than fabricated 0%.

Independent checks are evidence of consistency on the tested inputs, not proof of universal correctness. Existing regression assertions were not treated as independent proof; the new parity/property/reference scripts contain independent brute-force or separately derived calculations.

## 3. Data contracts and evidence classifications

`vault-contracts.js` provides: `numberOrNull` (finite number or nonempty finite numeric string only), `positiveNumber`, `nonNegativeNumber`, `integerOrNull`, `positiveInteger`, `validIsoDate` (strict calendar date, rejects rollover dates), `seasonOrNull` (1900–2200 integer), `timestampOrNull` (positive finite epoch), and `parsePickKey` (`pick:YYYY-R-<original>`).
Contract rules:
- External data entering analytical paths is validated before use; null, undefined, empty string, whitespace, booleans, arrays, objects, NaN and ±Infinity never become valid numbers, dates or pick identities.
- Numeric strings are accepted only where existing normalized feeds legitimately carry them (for example roster/season IDs); nonnumeric or empty strings are rejected.
- Pick keys must have a valid season, positive integer round and nonempty original handle.
- Each engine exposes completeness/availability flags rather than inventing values.

| Classification | Meaning | Examples in code |
|---|---|---|
| Zero | A measured count/value is genuinely 0 | empty pick inventory `pickValue: 0`; zero priced players in an empty roster; zero wins/losses; zero-length counts |
| Unknown | Evidence was not observed or is missing | missing projection (`projected:false`, `ppg:null`), unpriced player, missing age excluded with `agedPlayers` count, manager coverage `unknown`, undated/no quote timestamp `null` |
| Unavailable | A calculation is withheld because evidence is insufficient | nonempty all-unpriced category → `null`; lineup VORP null when `vorpComplete:false`; lifecycle quote missing/stale/future; missing snapshot total/delta; `status:'unavailable'` |
| Incomplete | Partial evidence is explicitly disclosed | `pricingComplete:false`, `picksComplete:false`, `projectionsComplete:false`, `pricedPlayers`/`pricedPicks` vs totals, `unpricedPlayers`/`unpricedPicks`; partial priced-subset sums are never ranked as complete |
| Approximate | Inferred or bounded evidence, disclosed as approximate | lifecycle `originUnobserved`, inferred exits, draft-window fallback timestamps, stale/future quote status, season-boundary manager ownership, approximate investment components; derived summary correction from embedded census only |
| Disputed | Conflicting or irreconcilable evidence | `conflicting-duplicate-transaction` error (excluded, no graph edges), custody/provenance mismatch, malformed keys, invalid coverage sums, conflicting pick origin |
| Verified | Reconciled to dated evidence | lifecycle `snapshotVerified`, verified inventory/component totals, `verifiedTitleResult`, research `validation.passed`, exact duplicate transaction disclosed and applied once |
| Not applicable | The measure does not apply to the asset/context | pick-right production `not-applicable`; replacement not applicable when no eligible player/position; pick share when total value is not finite; projected PPG when projection evidence is absent |

## 4. Historical date semantics and temporal integrity

Distinct event clocks are kept separate:
- Transaction creation (`created`) vs completion/status time (`status_updated`; `tradeCompletedAt` uses the existing completion rule); `status_updated` is a collected status time and may be edited later, so it is not proof of first completion.
- Draft selection time (`picked_at` when present; otherwise bounded draft start/last-picked window is disclosed as approximate); startup/rookie draft kind, original owner, previous owner, selecting owner and overall/slot/round are retained separately.
- Effective roster ownership is observed at snapshot boundaries (end-of-week historical roster semantics); manager tenure uses season-level primary owner snapshots and is approximate for mid-season changes.
- NFL week/kickoff and lineup eligibility are weekly-bucket concepts; a player is eligible only for observed weeks and availability.
- Valuation observation time is the price quote date; exact-date lookups do not borrow another day's quote in the exact-date studies, while lifecycle marks accept only quotes at or before the event within the freshness window and disclose stale/future/missing status.
- Data capture time (`builtAt`, `captured_at`, `endpoint_captured_at`) is separate from event time and from `asOf` decision time.

Enforced rules:
- No future information enters historical decisions: manager evidence windows end at `asOf` and exclude `created > asOf`; future quotes are unavailable; `asOf` caches key the snapshot build time rather than the current clock; UI as-of keys use lifecycle `builtAt`.
- Manager evidence windows use exact boundaries (`asOf-180d` and `asOf-360d` inclusive; one millisecond beyond excluded), deduplicate transaction IDs, ignore mismatched owner attribution and reject missing as-of timestamps.
- Exact duplicate transactions are disclosed and applied once; conflicting duplicate IDs are rejected as an error and produce no ownership edges; undated transactions are not silently ordered.
- Lifecycle ordering is deterministic by event time with explicit conflict/unknown-ordering disclosure; same-timestamp or unresolved events never silently reorder ownership.
- Snapshot mutation during asynchronous value-history loading is rejected.

## 5. Ownership and accounting integrity

- Ownership is represented as spells (open/closed) with previous-spell chains; assets are players and pick rights. Pick conversion closes a pick-right spell and creates a player spell; original and selecting owners are retained separately; waiver/release/reacquisition paths are explicit.
- Whole-package trade graph edges link every outgoing spell of a manager in the event to the whole incoming package; assets are never paired one-to-one inside a trade. Multi-team trades are tested with three teams, duplicate copies and conflicting duplicates.
- Conservation is checked at event, spell, component and franchise levels: per-asset open-spell count ≤ 1, no spell-chain cycles, original/previous/current custody reconciliation, current-pick ledger verification, and whole-pool market value conservation in trade simulation.
- Investment components are partitioned over same-owner trade consideration and draft conversion edges; reacquisition does not merge components; verified components exclude disputed custody, inferred transfers, unresolved origin/provenance, missing marks and any nonzero residual; approximate components are reported separately and never added into verified lifetime totals.
- Market-mark accounting (dated player/pick marks and holding-period appreciation) is separate from actual management costs (trade consideration, FAAB/draft capital, zero-proceeds releases). Observed-period market change is never labelled complete lifetime return.
- Demonstrated real-league receipts were preserved, not regenerated: League of Gold 2026 receipt remains `490 verified / 39 approximate` with current verified descendants `1,407,249` and lifetime `−148,923`; the 12 post-draft custody cases, unobserved prior pick transfer `pick:2027-3-7` and 26 missing-mark components stay approximate; Skat Pack chain coverage remains 5 assets, 12 spells, 4 components (2 verified, 2 approximate); Gold8 331 verified / 207 approximate and Montana 456 verified / 446 approximate. The 672-assertion lifecycle suite and 887-assertion dynasty suite pass; no private database or Vault Values access occurred.

## 6. Crawler and ingestion architecture review

Pipeline traced: Sleeper public API → collectors (`scripts/crawl-sleeper-trades.js` public compact archive; `scripts/pull-league-deltas.js` encrypted whole-league pulls) → pacing/checkpoint/repair guards (`crawl-guard.js`, `sleeper-endpoint-cache.js`, `sleeper-historical-checkpoint.js`, `checkpoint-inputs.cjs`, `archive-release.cjs`) → releases/archives (`sleeper-trades`, sealed rolling release) → private ingestion/registry path (not accessible here) → research datasets/receipts → static application.
- Schema loss in the public trade archive: only UTC date, league format/hash, and compact player/pick tokens for completed two-team trades and limited rookie drafts. It omits exact event timestamps, draft slots/selecting franchise, all non-trade transaction types, weekly roster membership/scoring, pick owner chains, playoff brackets and renewal fields. It is a pricing input, not lifecycle evidence.
- The sealed collector retains broader fields per the crawler branch review; whether those additive fields reach durable private ingestion columns is not verified here (requires read-only private inventory/importer check on the research computer).
- Cross-season identity mapping: public archive uses hashed league IDs and normalized player names; current Sleeper metadata is used for names/positions. Missing names/ambiguous metadata are disclosed in the study diagnostics; pick tokens are round-level, not fixed-slot identities.
- Stale/partial protection observed and tested: crawl guard checks archive completeness/pacing; refresh/publish guard tests pass; research receipts validate before atomic rename; the control publisher now rejects zero-row/incomplete reports. No live data refresh was run by this overhaul.
- Crawler branch review (not merged, not checked out): `feature/crawler-lifecycle-readiness` @ `f99602c8` (branch commit `f0abe645`; fork point `2f21565f`; last merged upstream `46ea750f`, so it predates Vault 4.2/4.3 and needs rebase/review). Its documented changes: keep Week 1 as first transaction bucket (Week 0 was empty in audited leagues; adding Week 0 would add ~116,956 requests in the frozen plan), preserve a reported `leg=0`, refresh pending incomplete drafts, keep exact `created`/`status_updated`/`picked_at`, draft slot/selecting fields, all transaction types, pick owner chains, weekly roster/scoring, renewal/user links, brackets, capture metadata, and add `check-crawler-lifecycle.cjs` (289 lines) plus CI wiring. Stated limits: matchups weeks 1–17 (Week 18 not covered), minimal users map, `status_updated` may not be first completion, private ingestion mapping not verified, public archive still insufficient for lifecycle, sealed pull capacity/rate ceiling unchanged. Static review found no reason to merge or deploy it now.
- Exact checks requiring the research computer: decrypt/inventory the existing sealed shards read-only; confirm additive fields land in durable SQLite/importer columns (or document non-storage) with an additive migration; run importer against one synthetic sealed fixture and one real shard; inspect drafts incomplete at last snapshot; verify pick owner chains, exact timestamp semantics (`created` vs `status_updated`), offseason Week 1 coverage, renewal/manager links, and whether Week 18 scoring occurs in any league. No private key, database, crawler run, new crawler, bulk collection or API-limit increase was used.

## 7. Research methodology and evidence framework

Current studies and findings:
| Study/receipt | Population and unit | Sample/coverage | Missingness, selection, dependence | Look-ahead / baseline / uncertainty | Classification and use |
|---|---|---|---|---|---|
| Full archive study (`dynasty-intelligence-full-study.json`) | Per-season archived completed package entries, 2024–2026; unit = archived entry, not unique cross-season transaction | 6,205,551 scanned entries; 6,079,976 schema-valid packages; 2,365,814 valid packages (38.91%) have same-date positive two-sided prices; 3,714,162 lack a census price | 3,725,447 packages missing a same-date base in relative-timing scan (3,597,594 mixed); mixed coverage much lower (361,903 of 5,220,161 qualified = 6.93%) vs player-only (254,749 of 859,815 = 29.63%); repeated players/picks/leagues create dependence | Filters require prior-day baseline and non-weak spread, leaving 616,652 of 6,079,976 (10.14%) qualified; league-hash split is diagnostic, not clustered uncertainty; 2026 90-day horizons partly immature; no causal claim | Descriptive only; no timing signal promoted |
| Player-only relative-timing receipt | Player-only package entries from older archive scan | 835,831 player-only packages reported in audit | Mixed packages excluded; predates exact-date lookup change | 50% no-edge reference; league-hash holdout only; stale vs exact-date change disclosed | Older descriptive receipt; not a mixed-package result |
| Team outcomes (`team-outcomes.json`) | Aggregate team-side outcome cohorts by format, horizon and shape | 511 checked-in rows; weighted overall uses only shape=all to avoid double counting | No league-level rows, so clustered uncertainty cannot be computed; trades/leagues repeated; missing outcomes not recoverable | Pre/post observational association; no matched non-trading baseline; no causal claim | Descriptive association only |
| Older strategy findings (`findings.json`) | Aggregate path/activity/overpay cohorts (dated 2026-11-05) | 12 path cohorts etc.; older vintage | Groups reflect roster quality/schedule and self-selection, not random assignment; league-level rows absent | No causal or predictive claim; no new mixed-package result | Historical context only |
| Bounded comparables | Bottom-k per-format public sample rows | 36,000 rows across 2024–2026 | No league identifiers; bounded deterministic sample, not a population census | Selection uses no future outcomes; duplicate package/date pairs may be distinct trades; no clustered CI | Sample evidence only |
| Gold/Skat/Gold8/Montana lifecycle receipts | Selected league-seasons/chains | Gold 2026, Gold8 2025–2024, Montana 2025–2023; 36 franchise rows across 3 chains | Approximate custody/missing-mark components excluded from verified totals; not representative leagues | Dated marks, verified replay, exact outcome checks; direct reversal vs joint allocation never summed | Validated feasibility/case evidence, not population estimates |
| Prospective control shadow (`control-price-shadow.json`) | Completed-trade price parity for captured prospective snapshots | Only published if each format has positive rows and reconciled coverage; thresholds n≥500, days≥14, raw vs live comparison, package comparisons | Missing snapshots/prices tracked separately; candidate not eligible before creation date | Strictly before/after chronology; CI gate required; no automatic promotion | Monitoring only |
| Contextual validation runner | Frozen trade-date team-side contexts from private JSONL export | No raw archive converted here; runner reports explicit row denominators | No matched non-trading baseline is computed; clustered uncertainty must come from grouped league analysis | No fitted weights, no production updates; holdout season separate | Specification/runner only, not completed validation |

Research standards for future Vault Values work (Vault Values was not modified):
1. Pre-register population, unit of observation, inclusion/exclusion rules, denominators and filter order; report scanned, valid, priced, qualified and observed counts separately (never describe a filtered subset as complete coverage).
2. Freeze all features, prices and contexts at the decision timestamp; use only information available before the trade; label hindsight-only fields explicitly.
3. Use chronological holdouts by season and keep entire leagues together in train/test splits; never tune thresholds on the holdout. Use league-clustered uncertainty (cluster-robust standard errors or league-level bootstrap) and report dependence from repeated players, picks and leagues.
4. Report sample size, coverage, missingness, selection and survivorship bias for every dataset; reject zero-row, empty, inconsistent or unprovenanced reports.
5. Distinguish descriptive findings, predictive evidence and causal claims; use appropriate baselines (matched non-trading or contemporaneous comparable teams only when actually computed) and separate outcome endpoints; never combine arbitrary endpoints into a success score.
6. Keep reproducible seeds, source fingerprints, raw-artifact SHA-256, run/artifact provenance, and failed-run status. No model promotion without pre-specified validation and independent review.

## 8. Cross-engine consistency contract

- Calculator and Coach share `Vault.simulateTrade`, lineups, pricing and `VaultTradeImpact`; parity tests confirm identical inputs give equal side values, deltas, pack conservation and legal lineup results.
- Managers, Today, Team Analyzer and Draft share `DynastyIntelligence`/`LeagueIntelligence`/`AssetLifecycle` definitions; roster construction and live evidence agree on player value, pick value, weighted age and pricing completeness across seeded rosters, including absent pick inventory and all-unpriced categories.
- Rankings/league intelligence require complete pricing for comparisons; a team-level priced subset may still be shown with `pricingComplete:false` and unpriced counts, which is an intentional display distinction, not a conflicting total.
- Trade Grades historical results intentionally use trade-date evidence and verified outcome replay rather than current live values; this difference is explicit in output fields and not a parity failure.
- Every public page that loads shared engines (Draft, Managers, Team Analyzer, Today, Trade Calculator, Trade Grades) loads `vault-contracts.js` after `vault-core.js` and before the engine; `check-site-assets.js` and `check-html-scripts.js` guard page wiring.

## 9. Testing requirements and adversarial coverage

New independent suites (wired into `.github/workflows/check-site.yml`):
- `scripts/check-foundation-contracts.js` (230 assertions): strict contract helpers, team-impact, DI identity/date/title/advisor/trade action, roster completeness, league completeness/ranks, lifecycle timestamps/invalid picks, core VORP/cache invalidation/pick prices, contention cache.
- `scripts/check-foundation-parity.js` (487 assertions): seeded roster parity construction vs live evidence across custom/unusual slots; Calculator/Coach `simulateTrade` and `TeamImpact` parity/conservation; brute-force legal lineup independent solver; independent replacement-level reference; page wiring.
- `scripts/check-foundation-property.js` (250 assertions; deterministic seeds 1, 77, 90210 and fixture seed 20261224): synthetic 10/16/32-team leagues with custom scoring/slots; empty/vacant teams; invalid values; trade symmetry/conservation/no-op; partial-pricing value history; manager evidence exact temporal boundaries, duplicate/future/wrong-owner exclusion; multi-team trade with duplicate/conflicting duplicates, waiver/release/reacquisition, spell-chain/cycle/open-spell and graph-edge invariants; independent expected-wins fixture.
- `scripts/check-foundation-research.js` (43 assertions): valid control report publication, zero-row/inconsistent/reversed-range rejection, contextual-runner denominators and removed uncomputed baseline claim, summary provenance required and no hardcoded IDs, denominator reconciliation in generated fixture and checked-in receipt.
- Existing suites remain required: the complete local `check-site.yml` command list plus `check-foundation-*.js` (85 checks in the local runner including syntax); `check-dynasty-intelligence.js` 887 assertions; `check-asset-lifecycle.js` 672 assertions; stamps check; site asset/page checks.
- Browser gates: local Chromium `check-browser-ui.cjs` (320/390/768/1280 px; axe, 20 shell routes, deep links, keyboard, pagination, overflow, JS errors) and `check-phase-two-browser.cjs` (diagnostics/receipt cache, archive interruption/import/export, calculator isolation). Hosted Browser UI smoke must pass after push; hosted WebKit is dispatched separately (`workflow_dispatch` input `webkit_only` false runs webkit after chromium; `workflow_dispatch` with `webkit_only: true` runs only WebKit). Physical devices, screen readers and production web-vitals remain manual.

Performance budgets: analytical hot paths should not regress beyond noise on the deterministic fixture; cache hits must not allocate large transient strings; memo caches must validate all inputs that affect the result; retained heap after warm work + GC should remain within ~0.2 MB of baseline on the fixture. Measurements in [benchmarks.json](audit/vault44/benchmarks.json) are the release reference, not a universal performance guarantee.

## 10. Security, reliability, recovery and governance

- No credential values are committed; workflows reference GitHub secrets only (`LEAGUE_REPAIR_PLAN_KEY`, `ROSTER_AUDIT_API`) in push/schedule/dispatch workflows. `check-site.yml` and `browser-smoke.yml` are read-only and have no secrets. Verified hardening added: zero-row control-report rejection, explicit summary provenance validation, atomic receipt writes, strict external-value parsing and invalid-key rejection.
- Remaining workflow risks (documented, not silently changed because they affect active scheduled data): `crawl-sleeper.yml` grants workflow-level `contents: write`, `actions: write`, `id-token: write` to all jobs rather than least-privilege per job; `update-data.yml`/`market-history.yml` have write permissions for scheduled publication; `browser-smoke.yml` installs unpinned `playwright`/`axe-core` on pull requests with a read-only token and no secrets; there is no committed package lockfile. Future work should minimize permissions per job and pin browser-test dependencies in a reviewed change.
- External input: browser pages escape dynamic text through tested HTML helpers; strict analytic contracts reject malformed data; `check-browser-ui` axe checks report zero violations and `check-sitewide-quality`/`check-html-scripts` pass. Archive import/export/interruption/conflict handling is exercised by `check-phase-two-browser` and `check-archive-release`.
- Failed refreshes: existing refresh/publish guards (`check-refresh-publish.sh`, `check-crawl-guard.cjs`) pass; research publishers now validate all counts before atomic replace; empty/zero-row outputs cannot replace valid control reports. Recovery/rollback: baseline revision `464b997c`; feature commits `2e4ffab0`, `c924e766`, `30a761e9` merged at `4b2463ed3d94f1acc8e7a1f0a75c2319f77beeaf` and live on scheduled descendant `379e574b` (revert feature commits or the merge commit without reverting scheduled data commits); `docs/RESEARCH_ARCHIVE.md` describes encrypted archive backup boundaries; restore tooling/end-to-end restore validation is still unfinished and untouched.
- Accepted evidence: passing tests prove only tested behavior on tested fixtures. Collected archived trades are not verified historical evidence; read-only public receipts and selected league cases remain descriptive unless reconciled.

## 11. Measured before/after performance (same deterministic fixture)

Source: [benchmarks.json](audit/vault44/benchmarks.json); baseline `/tmp/vault-foundation-bench-baseline.json` measured before edits on the same workspace and Node runtime. Median totals across 3 rounds (iterations in parentheses); no speedup is claimed beyond these measurements.

| Workload | Baseline | After | Change |
|---|---:|---:|---:|
| `optimalLineupDetail` 12 rosters (120) | 12.449 ms | 3.575 ms | −71.3% |
| `simulateTrade` league pool rebuild (24) | 51.592 ms | 44.603 ms | −13.5% |
| `weekPpgs` cache hit (300) | 0.377 ms | 0.403 ms | +6.9% (0.026 ms total, noise) |
| `missedGameCost` cache hit (200) | 0.068 ms | 0.537 ms | +689.7% — correctness validation of roster/availability/wp/slots/weeks on every hit (~2.7 µs/op); unvalidated baseline could return stale results |
| `rosterConstruction` (200) | 6.62 ms | 2.575 ms | −61.1% |
| `liveEvidence+leagueSummary` (80) | 21.041 ms | 8.591 ms | −59.2% |
| `teamImpact.pieces` (500) | 0.633 ms | 0.149 ms | −76.5% |
| `asset-lifecycle build (12 teams)` | 2.052 ms | 0.956 ms | −53.4% |
| Cache fixed/varying asOf size (200 calls) | 1 / 200 | 1 / 200 | fixed asOf remains bounded; varying asOf intentionally separate |
| Heap after warm / peak / after GC | 8.42 / 12.48 / 8.45 MB | 8.59 / 16.60 / 8.62 MB | retained after warm 0.03 MB unchanged; after-GC +0.17 MB code/snapshot footprint; peak transient +4.12 MB (no retained growth) |

The earlier string-key cache validation for `missedGameCost` and `contentionWindow` was replaced with field-level snapshot checks after it caused a measured 39.5% `simulateTrade` regression and 2.7 ms `missedGameCost` hit cost; the final numbers above are from the optimized version. Warm-up, explicit GC, fixed seeds and isolated workload sizes were used. Production web-vitals and long-session browser memory were not measured.

## 12. Release acceptance criteria

A release is acceptable only when: (1) no pricing/grading-weight/Vault Values change is claimed without explicit authorization; (2) full local check list, new foundation suites, stamp check, syntax checks and required Chromium checks pass; (3) receipt provenance and denominator checks pass; (4) hosted CI and existing Pages deployment succeed on the release tree or a scheduled descendant containing it; (5) rollback revision and exact unfinished risks are recorded; (6) any unverified items (hosted WebKit, physical devices, production web-vitals, private crawler ingestion) are explicitly listed rather than implied.
