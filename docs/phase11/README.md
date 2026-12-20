# Phase 11 · Coach Discover

Phase 9 and Phase 10 are prerequisites. Use Trade Calculator → Trade Coach → Discover opportunities. Search preferences reuse the team objective and support a receiving position, protected assets and a switch for outgoing picks. The search shows progress, can be stopped, and opens proposals in the editable Calculator.

## Search and grading

Discover extends Coach's package generator. A league snapshot caches single-asset additions, removals and replacement exposure. Contenders and flexible teams prioritize marginal production. Rebuilders prioritize existing strategic asset fit. Each managed peer gets up to three targets and one paired target. The generator tests one- and two-piece packages plus a bounded three-piece pass. Up to five packages per target reach exact Calculator grading, including close-price, replacement-protection and distinct payment forms. The shortlist requires a practical reason for both teams, grades each side independently, and gives preference to complete evidence, bilateral contextual grades and objective-specific production or roster benefit.

Discover reports vacant teams separately. It filters ambiguous ownership, unsupported draft rights, missing prices and projections, stashed players and trades requiring cuts. It uses Coach's existing fair-price bands and Superflex shortfall rule and protects rebuilders' last first in each draft year. Keep preferences take precedence over offers. Pending trades and private house rules are outside the loaded snapshot.

The shortlist compares market gap, starter gain, depth, picks, Roster, Timeline and evidence coverage separately. It removes same-partner offers dominated across available measures, limits repeated payment shapes, and compares the choices with holding. The Calculator provides full editing and separate grades. Discovery estimates tradeoffs without estimating the probability of acceptance.

## Verification and performance

The cached League of Gold replay screened 7 managed rivals and reported 2 vacancies for Skat Pack. It tested 28 target packages and 2,821 candidate payments. The preliminary screens passed 501, 85 reached exact evaluation, 44 qualified and 5 were presented. This run had zero exact duplicate evaluations and zero strictly dominated rows. The shortlist cap and diversity rules omitted 39 qualifying rows. Search took about 1.6–6.8 seconds in observed Chromium runs. The optional heap reading moved by roughly 20–71 MB, including concurrent page work and garbage collection. This is a sampled heap delta.

On the same evaluated pool, 3 of the 5 closest-price rows and 5 of the 5 rows prioritized by existing position-need labels passed the bilateral gates. All 5 presented rows passed by construction. This is a comparison of screening behavior. The sample has no labels for real acceptance or outcomes.

The five proposals were reevaluated with the Calculator. An independent assignment solver reproduced all ten lineup deltas. For example, sending Ollie Gordon II, Dallas Goedert and a 2027 first for George Kittle and Derrick Henry added 6.4 projected starter points per week for Skat Pack. The eliminated partner lost 13.2 projected starter points and gained a first.

Run node scripts/check-phase-eleven.cjs and node scripts/check-coach-discover.cjs for targeted checks. Browser smoke checks the preferences across four widths and checks the published Coach script. The release uses existing Pages and schedules.

## Resumption

The bounded search can miss good packages, especially larger or cut-dependent deals. Draft timing, strategy and replacement exposure depend on the supplied projections and evidence. Verify hosted site CI and browser smoke at the feature SHA, then check that the latest successful Pages deployment contains it. Scheduled updates can supersede the first Pages run.

## Feature receipts

[Feature commit](https://github.com/jacobpalmer60-coder/vault/commit/3bc1bad09ddeaa069f3f33fb91e677fe526dbe74) and [hosted site CI](https://github.com/jacobpalmer60-coder/vault/actions/runs/50674870175). The initial browser run passed the Chromium interactions before the public asset step encountered the deployment race. The follow-up smoke check waits for matching Planner and Coach assets. A filtered League of Gold replay applied Rebuild, RB, a protected asset and disabled future picks, then opened a matching package in Calculator.
