# Market premium audit — the +562.5% extreme

Audit step: 3 · Audited production revision: `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` (`main`, 2026-12-26T17:41:50Z) · Candidate revision: `01e3824c7cb5633fae63fec98a3087e74e755a87` (draft PR #90) · Probes: `probes/premium-probe.cjs`, `probes/premium-impact-probe.cjs`, `probes/results/premium-impact-main.json`; raw probe output archived at `/tmp/premium-main.json` (regenerable from the probe).

## 1. Result

| Item | Value on `main` (2026-12-26 grade file) | Value on PR #90 / audit branch (2026-12-25 data) |
|---|---:|---:|
| Player / key | Tommy DeVito (QB), `n:tommy devito` | same |
| KTC oneQB value | 450 | 450 |
| Published oneQB market premium | **+562.5%** | +495.6% |
| Published `oneQB_tep` / `oneQB_tepp` premium | +562.5% / +562.5% | +495.6% / +495.6% |
| Published SF / `sf_tep` / `sf_tepp` premium | +40.8% / +40.8% / +47.5% | same (not the extreme) |
| Grade-table value, oneQB pool | **2,981.25** (= 450 × 6.625) | 2,681.10 (= 450 × 5.956) |
| Main-piece comp pool size | 11 | 10 |
| Same-TEP-format comps available | 7 (oneQB), 2 (`oneQB_tep`), 2 (`oneQB_tepp`) | 7 / 2 / 1 |
| Pool actually used | broad fallback (all 11) | broad fallback (all 10) |
| Lower-median selected comp | 2026-12-08 Sleeper: DeVito 432 ↔ 2027 3rd 2,862 → 562.50% | 2026-11-26 Sleeper: DeVito 411 ↔ 2029 3rd 2,448 → 495.62% |

The extreme is **not** a typo, a pick identifier mismatch or a single bad ratio passed straight through. It is the
lower median of 11 real completed trades, selected by production code in `market-data.js` (`marketValue`,
`marketPremium`, `marketPool`) and written into `data/grade-values.json` by `scripts/build-grade-values.js`.
The mechanism and its sensitivity are fully reproduced below.

## 2. Published mechanism (source)

- `market-data.js:232-236` — each comp's premium is
  `marketPremium(c) = (vo / vp − 1) × 100`, where `vp`/`vo` are the consolidation-adjusted side totals from
  `Vault.marketSideValues(ps, os, { market: false })` (additive KTC trade value; no market premium inside the
  measurement). The ratio has no upper bound.
- `market-data.js:246` — published `premium = marketQuantile(prem, 0.5)` on the sorted pool;
  `marketQuantile(sorted, q) = sorted[round(q × (n − 1))]`, i.e. **lower median**, not an interpolated median.
- `market-data.js:223-230` — `marketPool`: options are ranked by `Vault.tradeFormatTiers(league format)`.
  A tier is used only if it has at least `MARKET_MIN_NARROW = 10` trades, except the last (broadest) tier,
  which needs only `MARKET_MIN_COMPS = 5`. With 11 main-piece trades and only 7 same-TEP-format comps,
  the first tier fails and the **broad all-TEP pool** is used.
- `market-data.js:19-20` — `MARKET_MIN_COMPS = 5`, `MARKET_MIN_NARROW = 10`.
- `market-data.js:132-135` — before pooling, `marketComps` drops a trade if either the player's trade-date
  KTC value or his current KTC value is more than `MARKET_MAX_DRIFT = 1.5` times the other. For DeVito,
  trade-date values 411–450 vs current 450: all pass.
- `scripts/build-grade-values.js:46-73` — `RISEN = 1.2`. A player whose current KTC value is ≥ 1.2 × the
  median trade-date value in his pool gets no premium. DeVito: 421 × 1.2 = 505.2 > 450, so he passes.
  `MARKET_ADJ_CAP = Infinity` (`market-data.js:273`), so nothing clamps the 562.5 later.
- `scripts/build-grade-values.js:4` — the grade-table value is `KTC × (1 + premium / 100)`.
  DeVito in the oneQB pool: `450 × (1 + 562.5/100) = 450 × 6.625 = 2,981.25`.

## 3. Full pool (11 main-piece comps, reproduced by `premium-probe.cjs`)

`him` is DeVito's own side value at the trade date; `other` is the consolidated value of what the acquiring
side sent; `premium = other / him − 1` (%). All 11 comps have DeVito as the main piece (`main: true`).

| # | Date | Source | Format (teams/QB/PPR/TEP) | Shape | DeVito value | Other side pieces (dated value) | Other total | Premium |
|---:|---|---|---|---|---:|---|---:|---:|
| 1 | 2026-11-25 | Sleeper | 32/1/3/1 | 1-2 | 413 | Roman Wilson 2,953 + 2027 3rd 2,875 | 5,828 | 1,311.14% |
| 2 | 2026-12-09 | Sleeper | 32/1/3/0 | 1-2 | 447 | Braelon Allen 4,260 + Jack Endries 1,142 | 5,402 | 1,108.50% |
| 3 | 2026-12-02 | Sleeper | 14/1/1/0 | 1-1 | 421 | 2027 2nd 3,863 | 3,863 | 817.58% |
| 4 | 2026-12-04 | Sleeper | 32/1/3/2 | 1-1 | 433 | 2027 2nd 3,901 | 3,901 | 800.92% |
| 5 | 2026-12-24 | KTC | 32/1/3/2 | 1-1 | 450 | 2027 Mid 2nd 3,859 | 3,859 | 757.56% |
| 6 | 2026-12-08 | Sleeper | 18/1/3/0 | 1-1 | 432 | 2027 3rd 2,862 | 2,862 | **562.50%** |
| 7 | 2026-11-26 | Sleeper | 12/1/3/0 | 1-1 | 411 | 2029 3rd 2,448 | 2,448 | 495.62% |
| 8 | 2026-11-25 | Sleeper | 20/1/3/1 | 1-1 | 413 | 2027 4th 2,192 | 2,192 | 430.75% |
| 9 | 2026-12-03 | Sleeper | 12/1/2/0 | 1-1 | 421 | 2027 4th 2,232 | 2,232 | 430.17% |
| 10 | 2026-12-02 | Sleeper | 12/1/3/0 | 1-1 | 421 | Joe Milton 2,164 | 2,164 | 414.01% |
| 11 | 2026-11-24 | Sleeper | 16/1/2/0 | 1-1 | 413 | Jordan Watkins 2,031 | 2,031 | 391.77% |

Sorted premiums: 391.77, 414.01, 430.17, 430.75, 495.62, **562.50**, 757.56, 800.92, 817.58, 1,108.50, 1,311.14.
For n = 11, `round(0.5 × 10) = 5` (sixth element) = 562.50. Hand check of comp 6:
`2862 / 432 − 1 = 5.625` → 562.5%. Hand check of comp 7: `2448 / 411 − 1 = 4.9562` → 495.62%.
Ten Sleeper comps span 2026-11-24..12-09; one KTC comp is dated 2026-12-24; span 31 days.
Comps 1–2 are 2-for-1 packages; the rest are 1-for-1; 7 comps are from TEP=0 leagues.

## 4. Why the number moved from 495.6% to 562.5% in one day

PR #90 (and the 2026-12-25 data): pool of 10 (the KTC comp was not present). Sorted tenth-value lower
median index `round(0.5 × 9) = 5` (sixth element of 10) = **495.62%** (comp 7).
Main 2026-12-26: the KTC trade feed added comp 5. That KTC row (premium 757.56) sits above the selected
position, but it changed the pool from even (10) to odd (11), so the lower-median index moved
from the 6th of 10 (495.62) to the 6th of 11 (562.50). **One added comp shifted the published premium by
+66.88 percentage points (+13.5% relative) without itself being the selected value.** Under a conventional
interpolated median the 10-comp value would be (495.62 + 562.50)/2 = 529.06%, and the 11-comp value 562.50%.
The lower-median convention (register A04) amplifies parity changes.

An interpolation-free sensitivity table for the oneQB DeVito read:
- same-TEP pool only (7 comps < 10): no read at all, no premium (methods require ≥ 10 for a narrow tier).
- broad pool without the KTC comp (10 comps): 495.62%.
- broad pool with KTC comp (11 comps): 562.50%.
- true interpolated median: 529.06% (n=10) / 562.50% (n=11).
- average-denominator ("marketPaid") definition for comp 6: `(2862 − 432) / ((2862 + 432)/2) × 100 = 147.54%` (bounded ±200%).
- with a ±25% cap: 25% (the historical cap setting; now Infinity by documented user decision).

## 5. Two different "% over KTC" definitions in production

`marketPaid` (`market-data.js:114-118`) uses the **average of the two sides** as denominator:
`(vo − vp) / ((vp + vo)/2) × 100`; it is bounded to ±200% and drives the recent-trades "paid" display.
The grade premium (`marketPremium`, `market-data.js:232-236`) uses **his side only** as denominator:
`(vo / vp − 1) × 100`; it is unbounded. For the selected comp 6 these are 147.54% and 562.50%.
The probe records both (`premiumLowerMedianAverageDenominator: 147.541`). Both numbers are labelled a
premium/percent over KTC on the site; consumers comparing "paid" with the grade's "market premium" see a
3.8× difference on the same trade. This is a definition conflict, not an arithmetic error.

## 6. Cross-format propagation with thin evidence

`build-grade-values.js` builds six sheets. The oneQB premium (562.5) is written to `oneQB`, `oneQB_tep` and
`oneQB_tepp`; DeVito's SF premiums are 40.8 / 40.8 / 47.5. In the TEP sheets the same-TEP comp counts are only
**2** (`oneQB_tep`: KTC comp 5 with TEP=2 and Sleeper comp 4 with TEP=2; `oneQB_tepp`: also 2; on PR90 oneQB_tepp
had only 1). The narrow tier fails (< 10), the broad all-TEP pool (11) is used, and the same 562.5 is
published to oneQB_tep/oneQB_tepp. For **9 of 11 comps in the TEP-sheet pool the league's TE premium differs**
from the sheet being priced. The guard `MARKET_MIN_NARROW` was designed to prevent exactly this; the broad
fallback defeats it whenever the exact tier is small.

## 7. Downstream grading impact (confirmed)

`probes/premium-impact-probe.cjs` loads the real `vault-core.js` with the 2026-12-26 `grade-values.json`
and compares DeVito and 2027 mid picks in the oneQB pool (`basis: vault-recalibrated-vba`):

| Comparison | KTC-only values | KTC-only gap | Bucket (KTC) | Grade-table values (premium applied) | Grade gap | Bucket (grade) |
|---|---:|---:|---|---:|---:|---|
| DeVito vs 2027 3rd (mid) | 450 vs 2,780 | −144.27% | Unfair | 2,981.25 vs 2,874.52 | 3.65% | **Fair** |
| DeVito vs 2027 2nd (mid) | 450 vs 3,859 | −158.23% | Unfair | 2,981.25 vs 3,581.15 | −18.28% | Lopsided |
| DeVito vs 2027 4th (mid) | 450 vs 2,166 | −131.19% | Unfair | 2,981.25 vs 2,490.90 | 17.92% | Lopsided |

- A QB whose own KTC value is 450 is priced **above** a mid 2027 3rd (2,874.52) and above a mid 2027 4th —
  the trade calculator/grading surface calls DeVito-for-a-3rd "Fair" (3.65% gap) and a 2nd/4th "Lopsided",
  while the raw KTC comparison is "Unfair" in all three. The 2027 3rd "Fair" is driven almost entirely by
  the 562.5% premium (a 450-value player is 2,981.25, more than 6.6× KTC).
- `gradeTrade` historical replay uses `market: false` in its own valuations (so historical grade tests do not
  consume `grade-values.json` market premiums); the premium affects Trade Calculator, Coach, current
  grading/market pages, player market value displays and `Vault.gradeValue` consumers. Any test that checks
  only historical `gradeTrade` will not catch this.
- Branding check: the published oneQB grade file value 2,981.25 propagates to all oneQB pages that load
  `grade-values.json` for a oneQB league; SF leagues get 450 × 1.048 etc. (SF grade value is not the extreme).

## 8. Outlier landscape

`premium-probe.cjs` on `main` (6 sheets):

| Sheet | Priced keys | Candidates | Under min (no market read) | Risen-tagged | Min | Max | >100% | >200% | >400% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| sf | 319 | 341 | 112 | 1 | −36.1% | 349.3% (`k:2026-4`) | 4 | 1 | 0 |
| sf_tep | 329 | 341 | 112 | 0 | −36.1% | 349.3% | 4 | 1 | 0 |
| sf_tepp | 335 | 341 | 112 | 0 | −36.5% | 349.3% | 4 | 1 | 0 |
| oneQB | 303 | 313 | 136 | 2 | −29.7% | **562.5%** (`n:tommy devito`) | 6 | 3 | 1 |
| oneQB_tep | 297 | 313 | 136 | 4 | −34.1% | 562.5% | 6 | 3 | 1 |
| oneQB_tepp | 271 | 313 | 136 | 36 | −29.7% | 562.5% | 6 | 3 | 1 |

Other oneQB extremes: Mason Rudolph 393.7%, Kyle McCord 229.5%, Austin Ekeler 111.5%, Drew Lock 110.7%.
These are real ratios from real trades but have the same structural risks (ratio estimator, small pools,
KTC feed mixed with Sleeper feed, lower-median parity, broad fallback, no cap). The SF top extreme is pick
`k:2026-4` at 349.3% and Josh Williams 166.9%.

## 9. Classification and required correction (audit opinion)

- **Confirmed implementation behaviour** (not a crash): 562.5 is exactly what `marketValue` returns under
  documented constants and the current trade pool; reproduced independently from the 11 public comps.
- **Questionable/invalid methodology (confirmed risk, quantified)**: ratio premium with one-sided denominator
  and no cap; lower-median parity sensitivity; pooling across TE-premium formats while labelling the result
  for a TEP sheet (9/11 cross-format comps in `oneQB_tep`/`oneQB_tepp`); mixing KTC-feed and Sleeper-feed
  trades with different valuation bases and dates (12-24 KTC vs 11-24..12-09 Sleeper); using KTC values as
  both the trade-price basis and current value; no recency weighting; no halo for the pick values used on
  the other side (2027 picks priced at trade-date estimates).
- **Downstream consequence confirmed**: DeVito-vs-2027-3rd becomes Fair (3.65%) and 2nd/4th Lopsided from
  KTC-only Unfair; grade value 2,981.25 vs KTC 450. This is user-visible wrong advice on current pages.
- **Preserved prior finding**: register A06/M08 (uncapped premium sheet) and A04 (median convention) remain
  open; this audit does not resolve them in code. It adds exact provenance for the extreme and the
  cross-format copy to TEP sheets.
- **Acceptance criteria for a fix** (do not implement here): (a) same-TEP pool below `MARKET_MIN_NARROW`
  must not copy a different-TEP premium into the TEP sheet; (b) median convention documented or switched to
  a stable weighted/interpolated estimator; (c) cap or tail-shrink the ratio or use the bounded
  average-denominator measure consistently; (d) reproduce DeVito as "no read"/"insufficient same-format
  comps" or a value bounded near KTC, and DeVito-vs-3rd not Fair; (e) add a regression fixture for pool
  parity changes (10↔11 comps) and cross-format copying; (f) labels must distinguish "paid vs average" from
  "premium vs his KTC value".

## 10. Reproduce

```
node docs/audit/comprehensive/probes/premium-probe.cjs .audit-tmp/main > /tmp/premium-main.json
node docs/audit/comprehensive/probes/premium-impact-probe.cjs .audit-tmp/main \
  docs/audit/comprehensive/probes/results/premium-impact-main.json
```

The probe uses only checked-in files (`data/grade-values.json`, `data/ktc-values.json`,
`data/ktc-trades-*.json`, `data/market-history/recent-*.json`, `data/history/*`, `vault-core.js`,
`market-data.js`). It reads production code as a library and does not write to the repository.
