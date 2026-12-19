# Decision contracts · version 4.1

Carry forward [Phase 3 dependency inventory and independent tests](../phase3/README.md). A tested path does not validate the predictive utility of a recommendation.

| Surfaces | Authoritative quantity and constraints | Verification or open risk |
|---|---|---|
| Entry, League, offline, patch notes | Selected league and seasonal roster. Page navigation and loaded team never establish ownership. | Current saved flow and stamped assets. No new layout. Unsupported owner evidence remains unknown. |
| Calculator, legacy grade link, grading guide | Current price sheet, VBA package adjustment, depth, roster and timeline effects kept separate. Use one prepared snapshot once. | Separate reads across evaluations. Six optional reads deferred. Competitor outage settles unavailable. Trade Coach and pricing disclosures passed. |
| Negotiation, Coach, Today, activity | Recent priced behavior from the same league, trade partner objectives, useful surplus and roster constraints. | Calculator and offer tests. Proposed offers cannot establish acceptance. No validated “win” target from completed trades. |
| Market, rankings, comparison | QB and TE format, current sheet, distinct historical windows, inclusive-day comparable data. | Fixed market cache and out-of-order history. Unpriced, proxy picks and ambiguous names limit precision. Require comparable evidence before using premiums. |
| Team Analyzer, League, playoffs | Starting slots and available players determine weekly projected strength. League rules and calibrated field totals constrain odds. | Replayed schedule and injury shocks, conservation and nested event tests. Estimate only. Missing field evidence and correlated injuries remain risks. |
| Managers, grades, history | Historical marks, known custody, observed usage and joint alternative games. Group by seasonal franchise. Use attributable intervals for manager decisions. | Verified the exact joint reference and actual site order. Individual marginal shares above six deals remain approximate. Do not sum standalone reversals or credit a replacement manager. |
| Draft | Original pick, year, slot and transfer history. Conversion retires the pick. | Three disputed case slots still require evidence. Midpoint prices do not determine actual custody. |
| Weekly recap | Actual decisions including ties and configured median. | Replay and prior edge cases. Unsupported playoff rules stay separate. No calibrated causal win credit. |
| Trade Database, Trade Lab, Proof | Raw transaction counts, eligible comparable sets, hindsight and observed distributions have separate denominators. | Full archive coverage reconciliation and interrupted download tests. Query results do not represent rejected offers. |
| Control Center | Count verified season assets only, disclose deferred settings and stopped runs. No private workflow or research payloads. | Missing asset, staged transfer, receipt caching and partial reload fixtures. Live completeness must be checked independently. |

## Numerical contract

Previously four teams rated 200, 120, 80 and 45 in W14, paired first versus fourth and second versus third, with two qualifying for W15, produced inconsistent odds. Give the third team a W15 lineup of 200 and the others 40. With seed 1234 and 2,000 trials it qualified and won in the same 227 trials. Separate logit adjustments produced 14.0781% qualification but 15.4432% title. The corrected solver leaves coherent results unchanged. Only when needed, it constrains qualification to at least raw bye and title chances, then constrains title to calibrated qualification. Bisection preserves field totals. The new result is 14.0781% for both, 200% qualification mass and 100% title mass. The old coefficients, raw simulation and grading formula are unchanged. This repair establishes internal coherence only. Reproduce with node scripts/check-nested-odds.cjs.

## Statistical boundary

The old odds report in the research repository evaluated a logistic transformation in isolation. A shared intercept cancels when the site solves for a league-wide logit shift. Endpoint handling differs too. Those older log losses do not validate the published probabilities. A complete time-stamped field and final results are required for prospective scoring. Forecast risk is distinct from historical production, package prices, ownership and realized tournament results.
