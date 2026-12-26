# Vault 5.0 objective normalization audit

Generated: 2026-12-26T04:09:38.195Z
Default policy: `vault50-bounded-v1` · objective: `contend` · 17 measured candidate packages

## Policies compared

| Policy | Formula | Status |
| --- | --- | --- |
| `vault46-provisional` | utility = Σ weight × raw component | Legacy, pinned for 4.5/4.6 receipts |
| `vault50-bounded-v1` | utility = Σ weight × raw / (1 + \|raw\|) | Default provisional strategy policy |
| log comparison | utility = Σ weight × sign(raw) × ln(1 + \|raw\|) | Audit comparison only, not adopted |

## Component leverage (weight-adjusted max absolute contribution relative to lineup)

| Component | Weight | Raw max abs | Bounded max abs | Leverage raw | Leverage bounded |
| --- | ---: | ---: | ---: | ---: | ---: |
| lineup | 1 | 2.2028 | 0.6878 | 1 | 1 |
| depth | 0.45 | 0.8993 | 0.4735 | 0.184 | 0.31 |
| future | 0.25 | 2.0449 | 0.6716 | 0.232 | 0.244 |
| capital | 0.25 | 1.6276 | 0.6194 | 0.185 | 0.225 |
| youth | 0.1 | 0.741 | 0.4256 | 0.034 | 0.062 |
| depreciation | 0.1 | 4.0599 | 0.8024 | 0.184 | 0.117 |
| undervalued | 0.12 | 0 | 0 | 0 | 0 |

## Ranking stability

- Legacy linear top: `player:t1-rb1=>player:t2-rb2|player:t2-wr2` (margin 0.12419)
- Bounded default top: `player:goedert=>pick:2027-1-2|player:gibbs` (margin 0.19879)
- Log comparison top: `player:goedert=>pick:2027-1-2|player:gibbs` (margin 0.14171)
- Top changes legacy vs bounded: true; legacy vs log: true; bounded vs log: false
- ±25% one-weight stress: legacy changed 1/14; bounded changed 0/14; log changed 0/14
- Engine parity recomputation error: 0.000014 (passed: true)

## Findings

- Bounded saturation compresses the largest raw component magnitudes without changing provisional weights. Depreciation leverage relative to lineup falls (0.184 to 0.117 in this fixture), while depth, future, capital and youth rise relative to the now-smaller lineup contribution; the transform redistributes leverage rather than uniformly shrinking it.
- The top-ranked package can change between the legacy linear score, the bounded default and the log comparison; therefore policy version must be reported with every receipt.
- Weights remain provisional preferences, not calibrated probabilities; this audit does not validate predictive accuracy, acceptance or global optimality.
- Official Vault pricing and grading weights are untouched; the fairness band reuse is policy-side and uses the existing threshold helper only.

## Safeguards

No official pricing value, grading weight, crawler, paid service or Sleeper write was changed. Raw fixture values are synthetic and not price updates. The bounded policy is a versioned provisional strategy policy documented separately from grading.
