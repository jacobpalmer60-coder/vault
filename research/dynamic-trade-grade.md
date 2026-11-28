# Dynamic trade grading: research candidate (2026-11-28)

**Not wired into any live grade.** The existing market/VBA, roster and timeline modules remain separate. Do not describe a research score as a win probability or a historically accurate grade.

## Evidence contract

Each side gets its own three signed inputs, using the same normalization and model.
- Value: signed market gap using the shared recalibrated VBA price ledger; no roster adjustment.
- Roster: change in legal starting lineup and independent replacement/depth evidence, in league-specific scoring units; no asset prices, age or pick bonuses. Avoid counting starter gain twice.
- Timeline: objective-specific incremental future benefit, beyond the current-season lineup effect and current asset value. For a contender, the relevant horizon can be nearer; for a rebuilder, later production and future flexibility matter. Current draft price and current PPG alone are not independent future evidence. Do not substitute age or pick count for measured future benefit. Missing timeline evidence stays unknown.

Normalize each raw input x with a positive scale s: x/(s+|x|). Fit scales on training data, by format/objective only when supported by sufficient samples. Scale is the size of a materially meaningful improvement; it is not a hand-selected percentage weight. Inputs can include uncertainty bounds.

## Candidate

For normalized evidence v,r,t, signed contribution f(x)=sign(x)*|x|^p.
Decision index = 50 + 50*tanh(k*(f(v)+f(r)+f(t))).
Default p=2 and k=1.5 are illustrative research parameters, NOT fitted constants.
A decisive input outweighs multiple weak ones; equally strong opposing evidence can offset. Contribution shares describe the magnitude of each axis, not a probability. With missing inputs, return only the possible score interval, not a point grade; report conflicting signals explicitly. Do not imply an uncertain interval is a statistical confidence interval.

## Validation gates

1. Finish timeline validation: point-in-time market history, season production and rookie outcomes, with missing/delisted sensitivity and chronological outcomes available before each training origin. Existing 2026-11-28 reports show uneven forecast performance and incomplete coverage; do not activate a universal age or pick bonus.
2. Reconstruct pre-trade rosters, league settings, availability, and projections as-of the transaction; retain coverage/unknown counts. Don't use current rosters or future information as features for past grades.
3. Collect an independent target: blinded expert trade preferences with each manager's objective supplied, plus realized market/lineup/future outcomes reported separately. Completed trades alone do not imply quality or intent; realized outcomes are noisy and not causal effects. Avoid a synthetic target made from the same inputs.
4. On training/validation data compare value-only, existing policy, fixed-weight additive, and nonlinear candidates (p=1,1.5,2,3; calibrate normalization and k). Hold out later periods and leagues; evaluate pairwise decision accuracy, errors/calibration against independent labels, per-objective and per-format performance, severe overpay/major upgrade cases, missing evidence, and sensitivity. Tune only before opening final holdout. Use league-clustered uncertainty.
5. Promote only if a candidate materially improves independent holdout quality, without sacrificing severe-mistake detection or symmetry. Map decision scores to user-facing grade bands only after calibration. Use one shared model for calculator, coach, negotiation, manager analysis and historical grades where point-in-time coverage permits. Value-only historical grades remain explicitly value-only.
