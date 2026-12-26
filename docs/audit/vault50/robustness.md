# Vault 5.0 decision robustness

Generated: 2026-12-26T03:25:28.856Z
Status: **PASS** — 8/8 checks pass.

Scope: Phase 5 decision robustness stress matrix for one synthetic fair balanced recommendation across price marks, projections, draft pick marks, policy version, single-asset mark shocks, recommendation mode, search budget and incomplete evidence. Deterministic fixed-evaluation budget (default 80) with deadlineMs=120000 to remove wall-clock variation.

## Summary

- Base recommendation: `player:t1-wr2=>player:t2-wr2` (trade, Fair, 8.4656% apart, top-two margin 0.28046).
- Overall classification: **assumption-dependent**. The base choice survives symmetric ±10% price/projection stresses, +25% pick marks and the legacy linear policy, but changes under single-asset ±10% mark shocks and mode changes; incomplete evidence blocks it; tight search budgets are disclosed as incomplete.
- Robust variants: prices-all-up-10, prices-all-down-10, projections-all-up-10, projections-all-down-10, picks-all-up-25, legacy-linear-policy, price-give-up-10, price-get-down-10, search-budget-16
- Assumption-dependent variants: price-give-down-10, price-get-up-10, mode-strategic, mode-max-benefit
- Incomplete-evidence variants: incomplete-partner-evidence
- Search-budget-dependent variants: search-budget-8

These are policy stress tests, not probabilities. No global optimality or acceptance probability is produced. No official pricing, grading weight or Vault Values changed.

## Variants

| Variant | Driver | Action | Top package | Bucket | Margin | Evaluations | Truncated | Classification |
| --- | --- | --- | --- | --- | ---: | ---: | --- | --- |
| base | baseline | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.28046 | 55 | no | robust |
| prices-all-up-10 | price-mark | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.28036 | 55 | no | robust |
| prices-all-down-10 | price-mark | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.28059 | 56 | no | robust |
| projections-all-up-10 | projection | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.28046 | 55 | no | robust |
| projections-all-down-10 | projection | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.28046 | 55 | no | robust |
| picks-all-up-25 | draft-capital-mark | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.28074 | 56 | no | robust |
| legacy-linear-policy | policy | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.35576 | 53 | no | robust |
| price-give-up-10 | price-mark | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.36063 | 54 | no | robust |
| price-give-down-10 | price-mark | trade | `player:t1-rb1=>player:t2-rb1` | Fair | — | 56 | no | assumption-dependent |
| price-get-up-10 | price-mark | trade | `player:t1-rb1=>player:t2-rb1` | Fair | — | 55 | no | assumption-dependent |
| price-get-down-10 | price-mark | trade | `player:t1-wr2=>player:t2-wr2` | Fair | 0.36226 | 55 | no | robust |
| mode-strategic | mode | trade | `player:t1-wr0=>player:t2-wr2` | Lopsided | 0.05126 | 55 | no | assumption-dependent |
| mode-max-benefit | mode | trade | `player:t1-wr0=>player:t2-wr2` | Lopsided | 0.01441 | 55 | no | assumption-dependent |
| search-budget-8 | search-budget | do-nothing | — | — | — | 8 | yes | search-budget-dependent |
| search-budget-16 | search-budget | trade | `player:t1-wr2=>player:t2-wr2` | Fair | — | 16 | yes | robust |
| incomplete-partner-evidence | evidence | do-nothing | — | — | — | 72 | no | incomplete-evidence |

## Checks

- PASS — base balanced recommendation is the fair both-gain package and is deterministic at a fixed deadline
- PASS — symmetric market, projection, pick and default-policy stresses keep the same balanced recommendation
- PASS — asymmetric single-asset price shocks flip the recommendation for some shocks and are classified assumption-dependent
- PASS — changing recommendation mode changes the top package and preserves mode labels
- PASS — incomplete partner evidence blocks balanced mode, discloses incomplete subtotal and never fabricates zero
- PASS — tight search budgets disclose truncation and do not claim that no suitable package exists in the full pool
- PASS — robustness classifier distinguishes robust, assumption-dependent, near-tied, incomplete-evidence and search-budget-dependent outcomes
- PASS — robustness runs make no acceptance-probability or global-optimality claims

