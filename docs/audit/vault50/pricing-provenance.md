# Vault 5.0 pricing provenance verification

Generated: 2026-12-31T19:38:44.544Z. Offline additive disclosure check; official pricing formulas, grading weights and Vault Values unchanged.

Checks: **15/15 passed**.

- PASS — marketValue formula unchanged against independent pool recomputation
- PASS — marketValue exposes comparable population metadata
- PASS — marketValue exposes estimator version and empirical uncertainty
- PASS — marketValue below-threshold read remains unavailable with explicit fields
- PASS — marketPlayer keeps applied published headline and adds runtime-vs-published fields
- PASS — priceAudit numeric outputs preserved after provenance attachment
- PASS — priceAudit exposes five separated concepts on both sides
- PASS — hypothetical trade does not invent observed acquisition cost or roster utility
- PASS — package consolidation adjustment is side-level and distinct from market premium
- PASS — per-asset provenance discloses estimator version, date window, fallback, uncertainty and published-vs-runtime difference when runtime loaded
- PASS — provenance HTML discloses all five concepts, estimator, population, uncertainty and runtime-vs-published reasons
- PASS — provenance HTML escapes asset names
- PASS — Trade Calculator loads pricing-provenance.js and attaches/discloses it on demand
- PASS — Trade Calculator pricing disclosure inserts provenance within the existing comparison details
- PASS — player card renders a price-provenance disclosure without changing the market-value heading

## Scope

Offline verification of additive pricing provenance and disclosure; no official formula, weight, grade or Vault Value changed.
