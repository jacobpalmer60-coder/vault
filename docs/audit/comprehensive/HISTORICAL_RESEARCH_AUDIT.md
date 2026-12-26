# Historical research audit

Audit step: 3 · Production `main` `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` · Candidate PR #90 `01e3824c7cb5633fae63fec98a3087e74e755a87` · Evidence: `probes/results/step3-integrity-main.json`, `probes/results/lifecycle-main.json`, checked-in receipts, `docs/ROADMAP.md`, `docs/dynasty-intelligence-3.md` (where present), `docs/full-completed-trade-study.md`, `docs/asset-lifecycle.md`, `docs/strategic-effectiveness.md`, `docs/HISTORICAL_REGISTRY.md`; Step 1–2 `ANALYTICAL_FINDINGS.json`, `MATHEMATICAL_AUDIT.md`, `AUDIT_REGISTER.md`.

## 1. Scope and method

Reproduction used only public checked-in files. For each claim: (a) verify internal arithmetic and
conservation identities, (b) independently recompute from the smallest available public table using
hand-derived formulas (never the production estimator), (c) test whether the raw inputs needed to verify
the population, selection and outcomes exist in the repo, (d) check temporal ordering and denominators,
(e) classify. Where raw archives or private databases are required, the claim is **unverifiable here** and
the exact missing input is listed (Section 5). No public API calls, crawls or private data were used.

## 2. Research program inventory

| Artifact | Built / source | What it claims / contains | Public raw input in repo? | Audit result |
|---|---|---|---|---|
| `dynasty-intelligence-full-study.json` | generated 2026-12-24T00:22Z; run 51457011238; sourceSha `d9e8eb82` | 2024–2026 full completed-trade census: 6,205,551 entries, 6,079,976 valid, 2,365,814 priced (38.12% entries / 38.91% valid), 616,652 qualified relative-timing (10.14% valid), player-only vs mixed qualification, league-holdout timing rows | No (raw release + artifact not checked in; 8 fingerprints all differ from current files) | Arithmetic verified; population verified; **unverifiable against raw** |
| `relative-timing-summary.json` (player-only) + older receipt | older standalone artifact, separate scope (`archiveEntries 6,052,030`, qualified 249,692); older player-only receipt built 2026-12-18 sourceCommit `67dd74d1` | Player-only timing by horizon: 2024 41.68/47.09/50.12, 2025 32.35/38.69/47.49, 2026 30.14/37.61/36.48; full-study pooled 7d 32.99%, 30d 39.97%, 90d 47.02% | Partial (aggregate rows only) | Pooled rows reproduced from full-study league-holdout rows; scope labels differ; 2026 immature |
| `comparables/2024..2027.json` | built 2026-12-25T01:59–02:00Z; selector `bottom-k-v1-2000-per-format-max12` | 36,038 bounded sample rows across six formats and 90d/365d later-player horizons; timing agreement, observed vs expected ranges, market gaps | Yes (bounded sample; source archive absent) | Independently recalculated (DI-17/18) |
| `team-outcomes.json` | built 2026-12-09T04:12Z; years `[2026]` | 511 cohort rows (273 suppressed), weighted observed ΔPPG/Δwin after trades, 2-week and 4-week horizons | Derived aggregates only (no trade rows) | Arithmetic reproduced; causal interpretation unsupported; overlap/selection |
| `asset-lifecycle-research.json` | built 2026-12-25T00:25Z | 54-file inventory, 9 eligible files, older indexed totals 3,813,020 trades / 155,481 league-seasons, longitudinal counts, research question status, hash manifest | No (hash manifest stale 34/54) | Index sums verified; manifest stale |
| `asset-lifecycle-gold.json` + Gold8/Montana ledgers | Gold built 2026-12-25T01:49Z; 20/20 checks true | Component ledgers, pick ledger, custody, unpriced items, lifetime totals | No (private sealed archive not in repo) | Internal arithmetic verified; docs stale; approximate segmentation respected |
| `findings.json` | older aggregate research summary | Overpay/timing, playoff/title effect sizes, skill correlations | No | **Unverifiable / associational** |
| `dynasty-intelligence-live-validation.json`, `dynasty-intelligence-gold.json`, `dynasty-intelligence-research.json` | five-league live study, 2026-12-23T23:45Z (189 requests) and related | League holdout/turnover/focus record, pooled research summaries | Aggregates only | Structure and self-checks read; no independent refetch |
| `dynasty-intelligence-audit.json` | built 2026-12-25T20:53Z | Descriptive directory/schema audit + claimed arithmetic checks | Yes | **Stale**: `pick-value-history` snapshots 1201 vs actual 1202 → `check-dynasty-intelligence.js` fails on main |
| `coach-ranking-validation.json`, `control-strategy-validation.json`, `vault45-strategy-validation.json`, `control-price-shadow.json`, `age-curve.json`, `seasonal.json`, `proof.json`, `insights.json` | various (Step 4 inventory) | Strategy/validation receipts | Partly | Not re-derived in Step 3; carried to Step 4/5 |

## 3. Why millions of records produce small qualified populations

Independently summed from `dynasty-intelligence-full-study.json` (full study, 2024–2026):

| Stage | Count | Share of entries | Share of valid |
|---|---:|---:|---:|
| Entries (trade rows before validity) | 6,205,551 | 100% | — |
| Invalid (bad date/format/pieces) | 125,575 | 2.02% | — |
| Valid | 6,079,976 | 97.98% | 100% |
| Priced (all pieces have a dated price) | 2,365,814 | 38.12% | 38.91% |
| Missing price | 3,714,162 | 59.85% | 61.09% |
| Player-only | 859,815 | 13.86% | 14.14% |
| Contains picks | 5,220,161 | 84.12% | 85.86% |

Relative-timing sequential filters over the 6,079,976 valid entries:
`missingBase 3,725,447 + missingPrior 173,117 + weakSignal 1,564,760 + qualified 616,652 = 6,079,976`.
So the qualified population is **10.14%** of valid entries (9.94% of all entries):
- **Price coverage is the first cliff**: 61.1% of valid rows lack a priced baseline (picks/players without
  a dated KTC mark within the required window). Picks dominate the archive (85.9% of valid rows contain
  picks) and pick pricing history only starts 2023-09-08, while the archive starts 2021/2024 depending on
  scope. Missing prices are not random: they concentrate in older dates, deep picks and non-skill assets.
- **Signal filter is the second cliff**: 1,564,760 valid rows have a base and prior price but fail the
  "weakSignal" threshold; this is the largest discretionary filter and its exact threshold is only in
  script/private artifact, not in the public JSON. Whether it is pre-registered or tuned is unverified.
- **Composition effect**: player-only trades qualify at **29.63%** vs **6.93%** for mixed/package trades
  (from `byMix`). Since 85.9% of valid rows contain picks, the headline 10.14% is dominated by the harder
  mixed-trade population. Reporting a single 10.14% rate hides a 4.3× qualification gap between cohorts.
- **Timing/outcome maturity**: 2026 rows are included in a study generated 2026-12-24; 365-day outcomes
  for 2026 trades cannot exist yet (comparables 2026 365d cells empty). Pooling 2024+2025+2026 horizons
  mixes mature and censored rows unless explicitly weighted; the receipt's league-holdout rows show
  2026 is immature (comparables guideline).

Conclusion: the small population is **mostly explained and expected** given pick-heavy trade structure
and the price-history start date, but it is **not a random subsample**. Any claim of population
representativeness or unbiased effect estimation from the qualified set is unsupported. The two largest
filters (price availability and weakSignal) are also correlated with trade type and era.

## 4. Validity of specific research questions

### 4.1 Trade timing / market value
- **Reproduced**: comparables 90d/365d timing agreement (80.3% / 72.2%), decisive 3,511 / 2,586, mean
  absolute gap error 15.73 / 28.63 pp; 36,038 rows. These are bounded samples (12,000/year max; 2026
  sampled 0.612% of 1,960,419 population; 2026 365d empty). The "agreement" metric measures whether the
  trade-date estimate lands inside the observed later 90/365-day range; it is a descriptive calibration of
  a bound, not a probability of future performance. Bounded bottom-k selection favors trades with more
  pieces/records (max 12 pieces, 2,000 per format per year) and excludes the rest (omitted counts
  6,816/8,325/110,655). Results generalize to the sample, not the census.
- **Temporal basis**: comparables use the trade-date prior-day mark and post-trade 90d/365d KTC movement;
  2026 trade rows with empty 365d cells must not be counted as agreement.
- **Mixed basis in market premium**: KTC-feed trades are valued at current KTC while Sleeper trades are
  valued at trade-date KTC; pooling them into one premium (see `MARKET_PREMIUM_AUDIT.md`) mixes valuation
  dates and quote sources; the premium is therefore not a clean "market vs KTC at trade date" metric.
- **Relative timing headline**: pooled 7d/30d/90d 32.99/39.97/47.02% verified from full-study league-holdout
  rows; 2026 contributes immature rows; the older player-only receipt has different scope and must not be
  quoted interchangeably with the full study.

### 4.2 Competitive outcomes (`team-outcomes.json`)
- **Reproduced arithmetic**: 2-week weighted ΔPPG −3.727, Δwin +0.513 pp (282 rows, 1,966,856 side-weights);
  4-week ΔPPG −8.612, Δwin +0.388 pp (229 rows, 828,658 side-weights); 511 rows, 273 suppressed; years
  `[2026]`. Funnel counts large exclusions (routed 2,197,132 → contexts 1,355,770 → insufficient roster
  corroboration 749,800 → eligible 2-week 492,689; 4-week 208,439).
- **Methodology limits**: "observed changes around a trade", not causal. There is no counterfactual roster,
  no control group for the same team-week, no adjustment for opponent/bye/injury, and **overlapping
  cohorts** (same trade/team appears across shapes and horizons) mean weights and p-values would require
  cluster-robust treatment that the receipt does not perform. The negative ΔPPG could reflect regression to
  the mean, schedule, or trades by struggling teams. The receipt itself states "Observed changes, not causal
  trade effects or forecasts" — good — but `docs/strategic-effectiveness.md` cites 492,689/208,439 as
  coverage without flagging the overlap and non-independence. Only 2026 is covered (single season, in
  progress during build 12-09), so seasonality and post-season censoring are untested.
- Denomimator issue: "eligibleTrades2" counts trades, while 511 rows are aggregated cohort cells weighting
  sides; mixing them in prose is misleading.

### 4.3 Player, rookie, roster construction and manager effectiveness
- `findings.json`: overpay 10%+ n=28,585; playoff/title rates 4.7%/3.4% vs kept value n=90,025 at 6.4%/5.0%;
  skill correlations 0.01–0.14 across 155,062 owners. Inputs/scripts are absent; effects are tiny,
  associational, and likely confounded by league format/manager quality/selection. **Do not present as
  causal or validated**. Unverifiable in this environment.
- `age-curve.json`, `seasonal.json`, `rookie-*` files and `docs/dynasty-intelligence-3.md`: Step 1–2 read
  these; this step only verified their files are present and JSON-valid; no independent re-derivation was
  performed (deferred: needs raw archive; list in Section 5).
- Dynasty Intelligence live validation (5 leagues): focus record 21-7 reproduces in receipt, turnover chains
  (2) and completed seasons (4 of 5) recorded, 0 fetch failures; not independently re-fetched. This is a
  small non-random convenience sample of 5 public leagues and cannot support effectiveness claims.

### 4.4 Asset lifecycle and ownership accounting
- **Gold chain (`asset-lifecycle-gold.json`)**: independently reconciled with `probes/lifecycle-probe.cjs`
  (see DI-21). All computable component identities hold; totals reconcile exactly (original 1,430,758 +
  additional 125,135 = 1,555,893; holding −24,118; execution +396; conversion −8,741; releases −116,385;
  current descendants 1,407,045; residual 0). Mixed lifetime `reportedValue` is null by design; 38
  approximate components (12 post-draft, 1 unobserved prior pick, 25 missing dated marks) and 58,199
  approximate descendants are excluded from verified totals. Pick ledger checks all pass (40 rookie
  selections: 9 traded / 31 untraded, no mismatches; 24 observed traded picks / 26 hops). 5 approximate
  components carry `residual:null` because marks are missing — not arithmetic failure. **Do not promote
  them** without dated marks.
- **Docs drift** (DI-21): stale numbers in `docs/asset-lifecycle.md` (490+39 vs 491+38, 26 vs 25 missing
  marks, old totals/byte size) — confirmed.
- **Gold8 / Montana**: components 538 = 331 verified + 207 approximate and 902 = 456 verified + 446
  approximate, matching docs; large approximate shares (38.5% and 49.4%) and many missing opening/
  disposition/release values (Gold8 97/86/34; Montana 389/350/270 missing-value issue counts). The
  documented dollar totals for these two chains were not independently re-summed (stored
  `componentSummariesCount: 0`; private raw archive unavailable).
- **Custody/ownership quality**: Gold8 has 78 inferred transfers, 61 unmatched trade sides, 52 custody
  mismatches; Montana 62/43/29. The ledgers correctly segment these as approximate. The accounting is
  honest about incompleteness but cannot be called "verified ownership" at whole-chain level; only the
  verified segment is reconciled.

### 4.5 Crawler/coverage claims used as research denominators
- `crawl-stats.json` totals sum to seasons (8,357,663 trades; 435,425 league-seasons; seasons 2021–2027;
  minSeason setting 2024 with older files preserved). 72 runs kept; last run 838 calls / 748 s / 353 new
  trades. Queue: 2 leagues, 782,302 managers, 34,396 revisits; `deferredFormats 6,908`.
- **Coverage is not a census of Sleeper.** Seeding is from KTC's shared trade links (~16k leagues per
  comment) plus manager expansion from those seeds; the huge manager queue shows discovery is nowhere near
  complete. Any "millions of trades" claim must state it is a non-random sample of public dynasty leagues
  selected via KTC-sharing managers. League/manager overlap and clustering within leagues are unadjusted.

### 4.6 Research-integrity checks on docs
- `docs/ROADMAP.md` and `docs/phase*` claim many production checks passed at named SHAs; Step 1–2 already
  verified some and flagged others. Newly found: `check-dynasty-intelligence.js` fails on current main
  because the descriptive audit receipt (1201 snapshots) is stale after the 12-26 data update (actual 1202);
  `docs/ROADMAP.md` line 18 says this check passes with 888 assertions (it did at PR90's data state).
- `docs/asset-lifecycle.md` numbers are stale (DI-21).
- `.github/workflows/research-validation.yml`, `prospective-prices.yml`, `confidence-shadow.yml`,
  `package-tournament.yml`, `valuation-tournament.yml`, `full-completed-trade-study.yml` exist; their
  published artifacts are covered in Step 4. No claims from those unreviewed artifacts are certified here.

## 5. Claim register summary

`RESEARCH_CLAIM_REGISTER.json` encodes each claim with its status. Summary:

- **Reproduced independently from public data (8)**: comparables timing agreement/MAE; comparables sample
  and denominators; full-study census sums; full-study qualification funnel; pooled timing by horizon;
  Gold lifecycle totals/identities; KTC/player-master integrity counts; crawl-stats/season sums.
- **Reproduced arithmetic but raw inputs missing (6)**: full-study prices/qualification detail, team-outcome
  magnitudes, Gold8/Montana component counts matching docs (totals unverified), archive-lookup identities,
  market-premium 562.5 (public comps are enough and independently reproduced), recorded snapshot state.
- **Contradicted / stale (5)**: asset-lifecycle doc numbers; dynasty-intelligence-audit receipt snapshot
  count; health `healthResearchCrawled` interpretation; PR90 control-source manifest state; "recent 45-day"
  window claim for `recent-*` (31 days, capped).
- **Unsupported methodology / associational (6)**: team-outcome causal reading; findings.json effect sizes;
  cross-TEP premium copy; pooled premium temporal basis; bottom-k sample generalization; 2026 outcome
  pooling.
- **Unverified / requires private inputs (10)**: Vault Values claims; five-league live validation;
  sealed-archive contents; full-study raw rerun; VaultValues market-blend CAP test; acceptance model;
  odds calibration; lifecycle research "eligible" synthesis; Vault 5 candidate research guardrails; live
  Cloudflare production state.
