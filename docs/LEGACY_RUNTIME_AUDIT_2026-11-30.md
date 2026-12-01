# Legacy runtime audit — 2026-11-30

## Scope
Repository inspection of shared core, calculator, Coach, negotiation, manager records, historical grades, price-only grader, and references in league, roster, timeline, activity, player and draft views. This is a source-path audit, not exhaustive dynamic or historical validation.

## Runtime contract
- Live strategic recommendations must use contextual-v3 ordinal judgments. Missing prices or invalid context must not invoke retired weighted grading.
- Price is shared VBA, not a weighted combination with roster or timeline. Raw listed and external values are comparison-only.
- Negotiation's heuristic starts from market price; it cannot re-add an old strategic blend or a second package premium. Completed-trade patterns are not acceptance probabilities.
- Historical strategic estimates require explicitly contextual ordinal results; otherwise report valid as-of price only. Manager price records do not depend on strategic grades.
- Unknown prices and scores remain unavailable; Coach and Even It Out cannot recommend unknown grades.
- Strategic direction and projected competitive window are distinct. Hypothetical trades must not be recorded as completed behavior.

## Retained intentionally
Research fixtures and legacy score adapters for frozen comparison; old archived market data marked historical; neutral fit observations as diagnostic inputs. The active VBA helper internally calls the shared package engine in its explicit recalibrated mode.

## Regression
check-sitewide-grading.cjs rejects retired grade calls on primary live paths and exercises missing context; check-trade-decision-policy.js verifies acceptance cannot proceed with unavailable grades. Manager parity and walkthrough fixtures cover explicit price-only routing and updated acceptance policy.

## Remaining validation
Full browser behavior and live league acceptance after this revision; historical held-out research requires a private point-in-time context export. No claim that current strategic judgment is calibrated or that every unrelated UI route was exercised. Negotiation heuristics and the direction thresholds remain provisional. Data recovery and market freshness are tracked independently.

## Follow-through: missing evidence and seasonal boundaries
- Coach direct, precomputed and cached scores now reject null/nonfinite results; both team scores must be finite before a suggestion passes the acceptance gate. Removed unused legacy premium/ranking constants.
- Teams carry projection-season provenance. Live grading with a mismatched projection season is withheld, while price evidence remains available. A completed season has zero remaining current-year weight rather than the previous full-season default. Weekly roster outlook remains an estimate, not historical fact.
- Tests exercise null cached scores, both-side gating and zero remaining-season focus.
