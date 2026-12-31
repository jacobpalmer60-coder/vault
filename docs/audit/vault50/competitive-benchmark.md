# Vault 5.0 competitive benchmark — Vault vs KeepTradeCut, Dynasty Daddy and Roster Audit

Generated: 2026-12-31T06:32:27.202Z · **Research/diagnostic only; no production pricing, grading weights or Vault Values changed.**

## Scope and rules

- Identical inputs: frozen checked-in snapshots dated 2026-12-30 (`data/ktc-values.json`, `data/dynasty-daddy-values.json`, `data/roster-audit-values.json`, `data/grade-values.json`) and seven actual League of Gold 2026 transactions from `asset-lifecycle-gold.json`.
- Synthetic fixtures cover Superflex no-TEP, 1QB no-TEP and TE++ formats plus missing-data probes.
- Public interfaces were read only at low volume: one homepage/API probe per provider and two Roster Audit Gold league-history endpoints, only when `--online` is passed. No key/login, no bulk requests, no data writes.
- No overall winner, superiority, predictive-accuracy or causal claim is made. Classifications describe what was verified, not product quality.

### Classification key
- **verified**: Observed in checked-in data or a runnable local check/script in this repository or in a public endpoint response collected in this benchmark.
- **partially_verified**: Some evidence is observed, but the full product comparison/result is not verified without login, API key, raw private data, or additional tests.
- **unavailable**: Not available through the tested public interfaces without an account/key or not exposed by the public API; this does not prove the product lacks the feature.
- **subjective**: Judgment of usability, clarity or preference; not an objective measured winner.

## 1. Frozen snapshot coverage

| Source | Timestamp | Players | Picks / formats |
|---|---|---:|---|
| Vault grade table | 2026-12-30T14:54:13.341Z | 92 registry entries | 6 formats; 14 live checks |
| KeepTradeCut | 2026-12-30T14:53:40.002Z | 464 | 36 picks; 6 format/value fields |
| Dynasty Daddy | 2026-12-30T14:53:41.843Z | 604 keys | 108 pick keys; SF/1QB only |
| Roster Audit | 2026-12-30T14:53:43.085Z | 911 SF keys | 45 picks; 4 formats |

## 2. Trade valuation consistency on identical scenarios

Favored side = higher side value; signed gap = 200×(A−B)/(A+B), positive means side A is higher. Provider scales differ, so compare direction and consistency, not raw scale parity. `Vault additive` is the primary additive market-price basis; `Vault package` is the capped consolidation curve shown separately. KTC adjusted applies KTC consolidation. Dynasty Daddy and Roster Audit use their documented public plain-sum reads.

### League of Gold 2026 transactions (current frozen snapshot, not trade-date verdict)

| Scenario | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way direction agreement | Stored at-trade grade |
|---|---:|---:|---:|---:|---:|---|---|
| Gold 2026: Dobbins + Johnston for McCaffrey (2-for-1) | -20.1% / B | -26.6% / B | -62.6% / B | -65.5% / B | -153.1% / B | yes | Fair (8%) |
| Gold 2026: Juwan Johnson for Jordan Mason (1-for-1) | -5.2% / B | -5.2% / B | +26.5% / A | +8.9% / A | -29.2% / B | no | Fair (12.8%) |
| Gold 2026: Lawrence + Fannin for Burrow + Jeudy (2-for-2) | +18.9% / A | +18.9% / A | +31.6% / A | +22.0% / A | +21.5% / A | yes | Lopsided (15.6%) |
| Gold 2026: Etienne + Pickens for Odunze + Henderson (2-for-2) | +4.1% / A | +6.4% / A | +23.0% / A | +16.6% / A | +30.2% / A | yes | Fair (2.8%) |
| Gold 2026: Goff + Allen for Rashee Rice (2-for-1) | +57.3% / A | +57.3% / A | +66.3% / A | — / — | +43.1% / A | no | Lopsided (37.3%) |
| Gold 2026: Henderson + 2027 1st + 2028 1st + 2027 2nd for Taylor + Nico Collins (4-for-2; Taylor/Nico receipt trade) | +27.1% / A | -13.4% / B | +21.2% / A | +22.1% / A | -10.0% / B | no | Lopsided (20.9%) |
| Gold 2026: Gainwell + Rice for Charbonnet + 2027 3rd + 2028 2nd (2-for-2) | -44.7% / B | -44.7% / B | -44.3% / B | -46.9% / B | -19.3% / B | yes | Lopsided (29.4%) |

### Synthetic league-format fixtures

| Fixture | Format | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way agreement |
|---|---|---:|---:|---:|---:|---:|---|
| WR vs early 1st + mid 1st | sf | -33.9% / B | -7.8% / B | -28.3% / B | -5.0% / B | +3.0% / A | no |
| WR vs WR + mid 2nd | oneQB | -22.9% / B | +4.0% / A | +15.3% / A | -18.8% / B | +8.8% / A | no |
| TE + 1st vs TE; RA has only TE-premium on/off; DD public values have no TEP column | sf_tepp | +36.8% / A | +31.1% / A | +14.6% / A | +23.1% / A | +8.2% / A | yes |

### Scenario summary

- Scenarios: 10 (7 Gold transactions, 3 synthetic fixtures). All-priced Vault scenarios: 10; priced by all four providers: 9. All four providers agree on direction in 5/9.
- Missing-provider scenarios (kept explicit, never zero-filled): gold-1376499959444049920 [{"dynastyDaddyPlain":["Kaytron Allen"]}].
- Vault additive vs Vault package direction agreement: 8/10.
- Direction agreement, vaultAdditive vs ktcAdjusted: 8/10 (80%).
- Direction agreement, vaultAdditive vs dynastyDaddyPlain: 8/9 (88.9%).
- Direction agreement, vaultAdditive vs rosterAuditPlain: 7/10 (70%).
- Direction agreement, ktcAdjusted vs dynastyDaddyPlain: 8/9 (88.9%).
- Direction agreement, ktcAdjusted vs rosterAuditPlain: 7/10 (70%).
- Direction agreement, dynastyDaddyPlain vs rosterAuditPlain: 5/9 (55.6%).
- |signed gap difference| Vault additive vs ktcAdjusted: median 15.78 pp, max 42.51 pp.
- |signed gap difference| Vault additive vs dynastyDaddyPlain: median 12.52 pp, max 45.39 pp.
- |signed gap difference| Vault additive vs rosterAuditPlain: median 27.37 pp, max 133.01 pp.

## 3. Cross-sectional agreement (identical frozen snapshots)

### sf_tep — Superflex, 1 PPR, TE+ (League of Gold format: 0.5 TE premium)

- KTC universe: 463 players; matched all four providers: 352; unmatched KTC crosswalk: 1.
- Coverage: Vault 463, KTC 463, Dynasty Daddy 358, Roster Audit 397. DD missing/zero: 105; RA missing: 63, RA zero: 3.
- Median absolute rank gap (percentile points): vault:ktc=3.13, vault:dd=3.99, vault:ra=3.63, ktc:dd=4.42, ktc:ra=3.13, dd:ra=4.27.
- Spearman rank correlation: vault:ktc=0.935, vault:dd=0.943, vault:ra=0.928, ktc:dd=0.933, ktc:ra=0.953, dd:ra=0.914.
- Median value ratio to KTC: vault=1, dd=0.433, ra=0.148.
- Picks matched all four: 36; missing examples: none.
- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):
  - Josh Cuevas (TE): gap -46.8; ranks V/K/D/R=42.5/92.9/75.2/89.3
  - Xavier Restrepo (WR): gap -36.6; ranks V/K/D/R=54.7/92/46.2/91.3
  - Malik Washington (WR): gap 35.6; ranks V/K/D/R=88.6/52.7/62.5/53
  - Demario Douglas (WR): gap 26.8; ranks V/K/D/R=87.5/60.7/68.9/57.3
  - Adam Randall (RB): gap -26.8; ranks V/K/D/R=51/77.8/69.2/79.5

### oneQB — 1QB, 1 PPR, no TE premium

- KTC universe: 463 players; matched all four providers: 267; unmatched KTC crosswalk: 1.
- Coverage: Vault 463, KTC 463, Dynasty Daddy 267, Roster Audit 380. DD missing/zero: 196; RA missing: 63, RA zero: 20.
- Median absolute rank gap (percentile points): vault:ktc=3.57, vault:dd=5.26, vault:ra=3.76, ktc:dd=5.26, ktc:ra=3.01, dd:ra=5.83.
- Spearman rank correlation: vault:ktc=0.924, vault:dd=0.936, vault:ra=0.926, ktc:dd=0.935, ktc:ra=0.968, dd:ra=0.926.
- Median value ratio to KTC: vault=1.011, dd=0.387, ra=0.22.
- Picks matched all four: 36; missing examples: none.
- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):
  - Tommy Tremble (TE): gap -48.5; ranks V/K/D/R=47.4/95.9/55.3/97.4
  - Deshaun Watson (QB): gap -38.3; ranks V/K/D/R=57.9/96.2/96.2/57.9
  - Sam Roush (TE): gap -36.8; ranks V/K/D/R=60.9/98.1/81.6/97.7
  - Mason Rudolph (QB): gap -36.8; ranks V/K/D/R=61.7/99.6/86.8/98.5
  - Jake Ferguson (TE): gap 34.5; ranks V/K/D/R=99.2/64.7/69.5/60.9

## 4. Missing-data probe

- Fixture: A: unknown player + 2030 early 1st; B: Bijan Robinson.
- Vault core `Vault.marketSideValues`: priced=false, missingA=2, missingB=0 (no invented zero in core metadata).
- Vault `Policy.priceAudit` in isolated call: priced=false, signedPct=—, missingA=2, hasPricedField=true. Missing or zero-valued assets are withheld as null, not coerced to zero. See limitations.
- Dynasty Daddy public reader: priced=false, missing=Unknown Missing Player, 2030 early 1st.
- Roster Audit public reader: priced=false (trade-calculate endpoint needs a free API key and was not called).
- KTC: no snapshot value for unknown player or 2030 pick; no public arbitrary-asset calculator endpoint used; no value invented by this benchmark
- Dynasty Daddy zero/missing example: Troy Franklin KTC=2,048, DD raw=0,0,troyfranklinwr, `dynastyDaddyValue`=—, readPriced=false.

## 5. Feature comparison and evidence classification

| Feature | Vault | KeepTradeCut | Dynasty Daddy | Roster Audit | Basis / limit |
|---|---|---|---|---|---|
| Trade valuation consistency | **verified** — Frozen trade scenarios computed by Vault priceAudit (additive market and capped package bases) and Vault.gradeValue; 14/14 registry live checks and 92 entries in checked-in receipt. | **partially_verified** — Frozen KTC values and KTC adjustment verdict reconstructed from documented calculator behavior; KTC has no public API and the live calculator was not submitted. KTC sources: crowd + trades + blend described in public docs. | **partially_verified** — Frozen public API/values snapshot; plain-sum read only; public values endpoint documents SF/1QB only (no TEP field), and pick values come from the market stream snapshot. | **partially_verified** — Frozen public rankings/picks snapshot; plain-sum fallback only. The authenticated /trade/calculate endpoint (key, 100 trades/hour) was not called, so the site calculator grade/cliff warnings were not compared. | Same Gold trades and synthetic fixtures with frozen snapshots. See scenarioSummary and Gold table. |
| Contender versus rebuilder decisions | **partially_verified** — Checked-in receipts: recommendations.json 9/9 assertions; Goedert/Gibbs balanced action=do-nothing, strategic action=trade, max-benefit partnerDownsideDisclosed=true. No fresh full-league optimizer run here. | **unavailable** — Public site lists power-rankings/trade tools, but no tested public API returned an objective/rebuild recommendation; league login/data not used. | **unavailable** — Power rankings/playoff odds are advertised with league sync; public values API returns valuation data only. No login used. | **unavailable** — League deep dive/power rankings are advertised; tested public endpoints returned values and Gold manager/season history metadata, not contender/rebuilder recommendations. | No identical third-party objective decision output was obtainable without league connection/login; Vault evidence includes policy fixture receipts, not a fresh full Gold roster optimizer run. |
| Roster construction analysis | **partially_verified** — Checked-in Gold live-validation receipt summary: 1 weak or empty projected starting slot · 24 positive-value bench assets · 11 tradable picks.; Gold-focused receipt spans 5 selected league-seasons (Gold 2026 focus record 21-7). Gold receipt is a selected case, not a population. | **unavailable** — Public site advertises league power rankings; no public keyless endpoint tested for Gold roster construction. | **unavailable** — Public docs advertise league power rankings/playoff odds with league sync; not verified through public API. | **unavailable** — League history/roster analysis output not verified in this run; site advertises league deep dive and projections/roster-grades. | Vault Gold live-validation receipt is checked-in and selected-case; competitor product outputs require login/sync or key. |
| Realistic trade recommendations | **partially_verified** — Three recommendation modes and policy checks are verified in checked-in receipt (9/9); Goedert/Gibbs is a synthetic policy fixture, not a live recommendation. | **unavailable** — No public recommendation API; public calculator returns valuation/fairness, not a multi-objective recommendation. | **unavailable** — Public documentation describes calculator, fairness meter and league-aware tools; no keyless recommendation endpoint tested. | **unavailable** — Public docs describe calculator/trade grades; /trade/calculate needs an API key and no recommendation output was queried. | The Goedert/Gibbs+first fixture is a Vault policy fixture with fixed synthetic prices; it is not a live recommendation. |
| Historical trade evaluation | **partially_verified** — Checked-in Gold Taylor/Nico receipt: direct reversal 5 wins; joint allocation 5.39 win equivalents; narrative is read-only stored receipt (raw archive not in repo). | **unavailable** — KTC has a public trade-database page/snapshot feed, but no public endpoint tested returns a historical evaluation of the stored Gold transaction. | **unavailable** — Public docs describe league-synced tools; no public historical Gold trade evaluation endpoint tested. | **unavailable** — Public league-history endpoints returned manager/season metadata for Gold, but trade evaluation/trade grades require league sync; no identical Gold historical trade grade was retrieved. | Vault comparison uses stored Gold receipts (counterfactual/allocated outcomes), read-only; no causal claim. |
| Manager effectiveness | **partially_verified** — manager-effectiveness.json contains 204 assertions (synthetic fixtures); live Gold focus season record 21-7, luck -0.33, lineup efficiency 85.76%. No composite manager grade. | **unavailable** — No public endpoint tested returns manager effectiveness; public site focuses on rankings, trade calculator, power rankings and databases. | **unavailable** — Power rankings/league sync advertised; no public manager-effectiveness JSON tested. | **unavailable** — Public league-history endpoint not verified in this run; Gold managers not obtained. | Vault manager evidence includes synthetic assertions and selected Gold record; classification is not a quality ranking. |
| Asset ownership and investment tracking | **partially_verified** — Gold lifecycle receipt: 529 components = verified 491+approximate 38; closing residual 0; observed-period return -9.57% (lifetime withheld as incomplete). Raw private archive unavailable for re-derivation. | **unavailable** — No public endpoint tested returns league-wide asset ownership/investment accounting; public page advertises league power rankings and trade database. | **unavailable** — League sync advertises power rankings/trade tools; public values API has no ownership/investment ledger. | **unavailable** — Public Gold league-history metadata was verified, but no public ownership/investment ledger or pick-custody accounting endpoint was tested; site advertises league sync/tradabase. | Vault Gold lifecycle receipt documented 529 components with verified/approximate segregation and residual 0; private raw archive unavailable. |
| Missing-data handling | **verified** — Core Vault.marketSideValues flags priced:false and missing counts on unknown pieces; Policy.priceAudit returns priced:false with null signedPct/market values when any asset value is missing or zero (fixed and covered by check-vault50-trade-analytics.js). See missingDataProbe. | **unavailable** — No public arbitrary-asset endpoint; missing asset behavior of the live calculator was not tested; benchmark does not invent values for snapshot gaps. | **verified** — Public snapshot/documented API has no TEP-specific values and zero/missing entries; Vault dynastyDaddyRead returned priced:false for missing/zero public values. | **partially_verified** — Public rankings/picks missing entries returned priced:false in rosterAuditRead; the authenticated trade calculator was not tested with missing assets. | Controlled unknown-player/2030-pick probe and DD zero-value example; see missingDataProbe. Vault priceAudit missing/zero outputs were verified in Node; not every UI path was browser-tested. |
| Mathematical transparency | **verified** — Source formulas, 92 registry entries, 14/14 live checks and audit methods are checked into the repository; this verifies transparency of implementation, not predictive accuracy. | **partially_verified** — Public docs describe Crowdsourcing/Tradesourcing/Blend, ELO and a dynamic trade adjustment; exact weights/proprietary formulas are not in a public API or source. | **partially_verified** — Public API docs describe endpoint fields and value formats; homepage states values derive from real trades/drafts; exact formula not in the public API docs. | **partially_verified** — Public developer docs say values come from an Elo engine over real trades; homepage says 1-for-1 deals carry stronger signal and outliers are down-weighted; exact implementation not public. | Transparency here means formula disclosure available for inspection, not correctness or predictive quality. |
| Ease of use | **subjective** — Vault centers on Sleeper league context with deep evidence panels; public calculators open without a league. No representative user study or visual acceptance test was run here. | **subjective** — Public calculator/rankings pages open without login; usability not scored objectively. | **subjective** — Public calculator opens without login; league-aware features are documented behind league sync; usability not scored objectively. | **subjective** — Public calculator opens without login; league sync/power tools advertised; usability not scored objectively. | No overall ease-of-use winner claimed. |
| Mobile experience | **unavailable** — Not browser-measured in this run; existing Vault static audit only. | **unavailable** — Not browser-measured; no claim. | **unavailable** — Not browser-measured; no claim. | **unavailable** — Not browser-measured; no claim. | One mobile-width load is a smoke measurement, not a complete mobile UX comparison. |
| Performance | **partially_verified** — Local synthetic Node benchmark: 0.1435 ms median per Gold 4-for-2 priceAudit (100 iterations); checked-in performance-v50: loadVault 5.783 ms, optimizer fixture 174.964 ms, trade.html 568699 gzip bytes. Competitor public endpoints are remote single-request timings; not equivalent and not field data. | **partially_verified** — Frozen snapshot 464 players/36 picks; online probe records one HTML response status/bytes/time; remote/CDN conditions not equal to local Vault VM benchmark. | **partially_verified** — Frozen snapshot 604 player keys + pick values; documented cache-friendly API; online probe records one JSON response status/bytes/time; no field latency. | **partially_verified** — Frozen 4 format maps + 45 picks; public API docs cite rate limits (200/min most endpoints); online probes record one rankings call and Gold manager/season endpoints; no field latency. | Local synthetic Node vs single remote GET/headless page timings are not equivalent; no speed winner claimed. |

### Access and terms notes

- **KeepTradeCut:** no public API; checked-in fetch script documents a JSON data island on the rankings page and scrapes it server-side for the daily snapshot. Only one public HTML probe was made (title observed); no calculator submission.
- **Dynasty Daddy:** public keyless values endpoint documented; cache requested; credit required. Frozen snapshot has 604 player keys; public values have SF/1QB fields only, no TE-premium-specific column observed.
- **Roster Audit:** public rankings/picks/league-history endpoints reachable without key; `/trade/calculate` and other advanced endpoints require a free key (trade calculator 100/hour). Attribution required; most URLs 200/min. No key/account used; checked-in snapshot used for values.
- **Vault:** local source and checked-in receipts; no live deployment check.

## 6. Public endpoint probes (optional --online)

Not run in this invocation.

## 7. Mobile-width browser lab (optional --browser)

Not run in this invocation.

## 8. Local performance observations

- Vault synthetic local timing on the Gold 4-for-2 trade `priceAudit`: 0.1435 ms median (p95 0.2541 ms; 500 iterations, Node local CPU).
- Checked-in Vault `performance-v50`: loadVault 5.78 ms median, optimizer fixture 174.96 ms, trade.html 568,699 summed gzip bytes across 29 scripts.
- Competitor endpoint byte/time measurements are single remote probes in onlineProbes; they are not equivalent to local Node CPU timing or field latency. No speed winner is claimed.

## 9. Validation

- Checks: **10/10 passed**.
- PASS — all frozen provider snapshots parse and have expected shapes
- PASS — Gold scenarios are extracted from stored receipt with at least five transactions
- PASS — Gold format matches receipt config: SF, 1 PPR, 0.5 TE premium, 10 teams
- PASS — selected Gold scenarios are priced by Vault/KTC/Roster Audit and missing provider values stay explicit
- PASS — synthetic format fixtures are priced or explicitly missing
- PASS — side reversal is symmetric for every priced scenario
- PASS — KTC listed side sums match frozen KTC asset values independently
- PASS — missing-data probe distinguishes unavailable from known zero
- PASS — cross-section has substantial four-provider overlap in both tested formats
- PASS — public API probes (if requested) completed without using keys

## 10. Sources and access notes

- KeepTradeCut — About Player Values: https://keeptradecut.com/about/player-values (read 2026-12-31)
- KeepTradeCut — Trade Calculator: https://keeptradecut.com/trade-calculator (read 2026-12-31)
- Dynasty Daddy — API Documentation: https://dynasty-daddy.com/help/api-documentation (read 2026-12-31)
- Dynasty Daddy — Trade Calculator: https://dynasty-daddy.com/trade-calculator (read 2026-12-31)
- Roster Audit — API Documentation: https://rosteraudit.com/developers (read 2026-12-31)
- Roster Audit — Terms of Service: https://rosteraudit.com/terms (read 2026-12-31)
- Roster Audit — Trade Calculator: https://rosteraudit.com/trade-calculator (read 2026-12-31)
- Checked-in Vault snapshots and receipts: docs/audit/vault50/analytical-registry.md (read 2026-12-31)

## 11. Limitations and non-claims

- Frozen snapshots are dated 2026-12-30/31; values are not ground truth and all sites change values over time.
- KTC base values are the shared input for Vault and KTC; KTC and Vault are not independent sources.
- Provider value scales differ widely (median value ratio to KTC in SF TE+ snapshot: Vault 1.00, Dynasty Daddy 0.43, Roster Audit 0.15); signed percentage gaps are meaningful for direction/consistency on identical inputs, not as equal-calibration proof.
- Vault Policy.priceAudit now returns priced:false and null price outputs for missing or zero-valued assets (no zero coercion); this was verified in Node and covered by check-vault50-trade-analytics.js, not in every browser UI path.
- Roster Audit comparison uses its public plain-sum value read; the authenticated calculator grade/cliff warning endpoint was not called.
- Dynasty Daddy public values expose SF and 1QB fields only (no TE-premium-specific column observed in the frozen API snapshot); TE++ comparison notes this mismatch.
- No competitor league login was used; contender/rebuilder, roster construction, recommendation, historical trade evaluation and manager effectiveness comparisons are limited to public receipts/endpoints and are classified accordingly.
- Vault Gold lifecycle/trade evidence comes from checked-in receipts because raw Sleeper archive and sealed league-pull shards are not in the repository.
- Browser lab (if run) is one 390px Chromium load per site with different network conditions; no physical-device, screen-reader or full keyboard testing and no field performance.
- This benchmark does not establish predictive accuracy, acceptance probability, causal effect or superiority; no model was promoted.
