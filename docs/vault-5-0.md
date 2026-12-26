# Vault 5.0 — scoped checkpoint (not released)

Status as of 2026-12-26: **partial, validated scoped checkpoint only**. Vault 5.0 release is withheld; the full 33-phase plan remains incomplete. See [PROGRESS.md](audit/vault50/PROGRESS.md) for every phase status and [VAULT50_HANDOFF.txt](audit/vault50/VAULT50_HANDOFF.txt) for the consolidated handoff.

## What changed in this checkpoint

- **Recommendation modes (versioned policy `vault50-recommendation-modes-v1`).**
  - `balanced` is now the default: complete measured manager and partner evidence, partner measured utility > 0.01, non-dominated, no hard guardrails, Fair market package band (<14% additive gap via the existing `Vault.fairnessBucket` boundary), and mutual/competing both-gain category. Returns a no-suitable-opportunity do-nothing result with exclusion counts when nothing qualifies.
  - `strategic`: complete manager evidence, known market price, market bucket not Unfair (<41%), disclosed partner benefit/cost and cheaper-alternative context; incomplete partner evidence may be shown with a known measured subtotal labeled `partner-impact-incomplete`, never as measured zero benefit or confirmed mutual benefit.
  - `max-benefit`: exploration only; ranks legal manager-favorable non-dominated hypotheticals with explicit partner downside disclosure; never labeled balanced or mutual.
  - Legacy behavior is reproducible by explicitly passing `recommendationMode:'max-benefit'` and `objectivePolicy:'vault46-provisional'` (4.5/4.6 checks are pinned this way).
- **Market price fairness band.** Optimizer candidates record additive market values, net value, `pctApart = 200*|get-give|/(get+give)`, `fairnessBucket` via `Vault.fairnessBucket(pctApart,0,0)` and a source note that this policy use is separate from official grading. No official price or grading weight changed.
- **Objective normalization (versioned policy `vault50-bounded-v1`).** Default strategy objective components are normalized per component with `c / (1 + |c|)` before applying the existing provisional weights. `vault46-provisional` linear scoring remains available explicitly. Audit receipt: [objective-normalization.json](audit/vault50/objective-normalization.json) / [.md](audit/vault50/objective-normalization.md).
- **Transition readiness semantics (`vault-league-transition-v2`).** `transitionPlan` separately reports `structurallyValid`, `readyForHypotheticalExecution`, `status` (`conservation-failure`, `invalid-plan`, `rules-incomplete`, `assignments-incomplete`, `structurally-valid`, `ready-for-hypothetical-execution`) and `completeness`; `ok` is true only when ready/structurally valid with no requested change. Unresolved future picks whose original franchise dissolved require `future-pick-right-treatment` unless explicitly treated; picks explicitly assigned in dispersal no longer falsely appear as unresolved future rights.
- **Strategy Lab UI and journey context.** Added Mode select (`#strategyMode`), mode/policy/no-suitable data attributes and labels in optimizer/partner results, mode passed to optimizer jobs and partner scans, and optional `recommendationMode` persisted in `trade-context.js` (including `vctx_mode` URL query support). Graphite/gold styling and existing deep links preserved.
- **Analytical registry and checks.** New `scripts/check-vault50-recommendations.js`, `scripts/audit-vault50-policy.js`, `scripts/build-vault50-registry.js`; receipts under `docs/audit/vault50/` (`recommendations.json`, `objective-normalization.json/.md`, `analytical-registry.json/.md`, `baseline.json`).

## Audit summary

- Goedert/Gibbs+first fixture: give 2,737, get 11,620 + 3,000 = 14,620, net 11,883, 136.92% apart = Unfair. Balanced default returns no suitable opportunity; strategic excludes it as market imbalance beyond the validated lopsided boundary; max-benefit marks the proposed package eligible only with explicit partner downside disclosure.
- Fair both-gain fixture: balanced default recommends `player:t1-wr2=>player:t2-wr2` (market 8.47% apart, Fair; both measured utilities positive, complete evidence).
- Incomplete partner evidence: excluded in balanced; allowed in strategic only with `knownSubtotal`, `partnerUtility:null`, `partner-impact-incomplete`, partner downside disclosed, never mutual.
- Bounded policy audit: 17 candidates; depreciation leverage relative to lineup fell 0.184→0.117 while depth/future/capital/youth rose relative to the smaller lineup contribution (redistribution, not uniform shrinkage); engine parity error 1.4e-5; legacy vs bounded top differs; ±25% stress instability legacy 1/14 vs bounded 0/14.
- Registry: 32 major analytical functions inventoried; 32/32 exist; 6/6 live reference checks pass; 3 confirmed defects/risks recorded (two fixed transition defects, one policy risk addressed by bounded policy).
- Historical Vault 4.5/4.6 receipts in `docs/audit/vault46/` and `data/market-history/vault45-strategy-validation.json` were restored to their HEAD content after check scripts regenerated them during validation. New Vault 5.0 receipts are separate.

## Safeguards and limitations

No official pricing, grading weights, Vault Values, crawlers, paid services, API limits or Sleeper state were changed. Unknown evidence is never zero-substituted; known subtotal/incomplete/verified semantics are preserved. Only focused Node checks ran; browser/visual/mobile/accessibility, hosted CI and deployment were not run. No push, PR or release occurred. See the handoff for the complete list of phases, tests, blockers and next actions.
