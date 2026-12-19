# Phase 9 implementation following Phase 10

Work started on main 1409a3a7, including Phase 10 b31ea9c4 and scheduled updates. This ledger covers the requirements supplied in the implementation request. The full earlier assignment text is unavailable, so any additional requirements unique to that text cannot be certified. No recovery work or private database access is required for this release.

## Requirement ledger

| Area | Already implemented | Completed in this release | Limits |
| --- | --- | --- | --- |
| Shared math | League scoring, eligibility, exact base lineup assignment, package price and ordinal safeguards | Replaced greedy absence refill with exact legal assignment. Restricted reserve credit to eligible positions. Applied weekly starter and reserve exclusions on the same scores. Shared healthy and future component arithmetic across live and dated paths. | Single absences are stress scenarios. Existing depth and reserve factors remain provisional. |
| Roster | Healthy strength, role proxy, diminishing pick inventory, strategy selection | Exposed healthy starter, coverage and reserve changes separately from scheduled points. Missing player projections and malformed inventory no longer silently supply complete evidence. | Core utility can use player price as a talent proxy. Inventory estimates are partial when full custody is unavailable. |
| Timeline | Competitive windows, availability, strategy weights and draft timing | Resolved gaps in competitive seasons, window labels and pick timing. Removed expired or excluded current gains from materiality. An explicitly empty window no longer borrows unrelated player seasons. Reoptimized future lineups including reserves. Restricted pooled rookie opportunities to eligible skill slots and real picks. | The five-year window includes legacy rookie scenarios. Phase 10 forecast ranks cover four years of held players. Neither is a probability. |
| Team paths | Push, reload, rebuild and stay | Compared net additions after payment, screened package fairness, represented counterparties in reloads, updated scenario odds and ranks together, refreshed cached paths for changed objectives, and removed fabricated first-round production from hypothetical rebuild budgets. | Candidates are illustrative. Rebuild budgets assume full value without a verified buyer. |
| Calculator | Phase 10 hold versus trade comparison for both teams | Connected the active objective, production decomposition, scored years, draft changes, succession exposure and departing replacement players to the existing disclosure. Both proposed rosters enter the same league field. | The grade retains its pretrade objective. Rankings after the trade do not feed back into the grade. |
| Trade Grades | Dated roster reconstruction, historical price, lineage and estimated outcomes | Added side-specific Roster and Timeline evidence with missing-data explanations. Corrected null signs, valid gaps over 100 percent and current-only price filtering. Reconstructed reserves from the same availability as each historical lineup. | Historical inputs remain dated proxies. Current projections, plan overrides and later outcomes cannot replace missing dated evidence. |
| Validation and deployment | Existing CI and Chromium workflows | Added two Node suites, narrow and wide browser assertions, and hosted Pages checks of both integration tags and live arithmetic. | No new model, weight calibration or forecast validation. No scheduled job, research pipeline, or Vault Values changes. |

## Arithmetic and regression evidence

For each starter, loss is the optimal legal total minus the best total without that player. For example, with FLEX before RB, a 20-point RB, a 10-point WR and a 6-point TE, losing the WR costs 4 points. Greedy refill put the RB in FLEX and left RB empty, reporting a loss of 10. The same assignment is now used for base and replacement.

Healthy production change equals the starter delta plus the existing one-quarter credit for reduced mean absence loss plus change in diminishing reserve credit. Roster applies its existing strategy and bounded index conversion to production, role and draft components. Rounded components can differ from the displayed total. Timeline only uses relevant covered seasons for player comparisons. Pick packages use asset suitability and delivery evidence. A 90 versus 10 price split is a 160 percent gap on the average-package denominator.

Run node scripts/check-phase-nine.cjs, node scripts/check-phase-nine-grades.cjs and node scripts/check-phase-ten.cjs. Local checks included 26 Node suites and Chromium at 320, 390, 768 and 1280 CSS pixels. The public Pages smoke check additionally loads the released planner and asserts the flex example and split window display.

The cached League of Gold 2026 replay covered roster 1, Skat Pack. Chromium exercised the four paths, saved plan, both calculator sides and a dated Trade Grades disclosure. An independent SciPy assignment check used the same player scores to reproduce 10 lineups, 330 absence cases, 4 positional upgrade counts and both sides of the hypothetical Burrow for Gibbs swap. Skat Pack moved from 184.2 to 187.4 weekly points while worst weekly loss rose from 12.0 to 14.0. The other roster fell from 190.1 to 180.6. These are scenario checks, not recommendations. No private data or new bulk collection.

## Resume

Use the feature commit's Check site code and Browser UI smoke runs and the successful Pages deployment containing it. Metadata-only updates may supersede the initial Pages run. Check the diff to the deployed SHA. Revert only the feature commit on latest main and restamp assets if rollback is needed.
