# Vault 5.0 independent dynasty decision-support validation

Generated: 2026-12-31T06:32:07.592Z · HEAD `424290b8434deafaf951dc23ee44b7b211cb84be` · domains: **11/11 passed** · confirmed defects: **0**

## Scope

Independent hand-checkable validation of 11 dynasty decision-support domains plus no-composite-manager-grade governance and checked-in research blocked-question disclosure. Read-only on existing source/data/receipts; no network, private archive, official formula/weight or Vault Values changes.

| # | Domain | Status | Implemented API | Independent fixture result |
|---:|---|---|---|---|
| 1 | player-production-acquisition-efficiency | PASS | `strategy-core playerEvidence (production, replacement-adjusted, productionRelativeToPrice, performanceVsAcquisition)` | `{"games":6,"ppg":11,"median":11,"sd":6.9,"availabilityAdjustedPpg":5.5,"replacementEdge":4,"pointsPer1000":4.667,"acquisitionPctChange":20,"acquisitionBasis":"Current market value minus acquisition consideration; market-mark difference, not cash ROI or a realized outcome."}` |
| 2 | roster-construction-flexibility | PASS | `roster-plan analyze (legal lineup, value accounting, depth, flex, capital, flexibility components)` | `{"lineupPpg":80,"dedicatedOnlyPpg":72,"flexPremiumPpg":8,"starterValue":19700,"pickValue":4000,"accountingOk":true,"flexibilityStatus":"components-only"}` |
| 3 | positional-scarcity | PASS | `strategy-core playerEvidence positionalScarcity + league-intelligence rosterPositionSupply` | `{"replacementLevel":6,"vorp":6,"replacementPctOfTop":0.333,"wrBodiesPerStarterSlot":1.5,"wrValueSharePct":53.85,"rbBodiesPerStarterSlot":3,"flexSlotCount":2}` |
| 4 | trade-opportunity-costs | PASS | `team-impact pair (lineup, player value, pick value, depth and pick movement)` | `{"A":{"playerValue":200,"pickValue":-900,"overall":-700,"lineupPpg":-3,"playerCount":0,"pickCount":-1},"B":{"playerValue":-200,"pickValue":900,"overall":700,"lineupPpg":2,"playerCount":0,"pickCount":1},"picksRemovedA":["2027-1-A"],"picksAddedB":["2027-1-A"]}` |
| 5 | manager-decisions-vs-realized-outcomes | PASS | `dynasty-intelligence managerTenureEvidence, tradeInvestment, managerScorecard` | `{"currentTenureSeason":2026,"tradeAttribution":{"franchise":3,"currentTenureSeason":2,"currentVerifiedActor":1,"priorTenure":1,"vacantOrUnknown":0,"actorUnconfirmedWithinCurrent":1},"waiverAttribution":{"franchise":4,"currentTenureSeason":3,"currentVerifiedActor":1,"priorTenure":1,"vacantOrUnknown":0,"actorUnconfirmedWithinCurrent":2},"decisionEdgeAtTrade":1000,"observedDeltaPpg":-1.5,"scorecardSections":15,"composit` |
| 6 | draft-capital-selection-provenance | PASS | `league-intelligence draftCapitalFlows, draftSelectionAnalysis, lifecycleDraftSelections` | `{"flows":[{"key":"2028\|1\|B","season":2028,"round":1,"from":"B","to":"A","value":2200}],"league":{"rights":4,"movedRights":1,"movedValue":2200,"topHolder":{"rosterId":"A","value":6000,"sharePct":75}},"provenance":{"known":4,"unknown":1,"own":3,"acquired":1},"acquiredReturnPct":-25,"lifecycleProvenance":"acquired"}` |
| 7 | cumulative-pick-transfer-accounting | PASS | `league-intelligence historicalPickTransfers` | `{"status":"partial","grossTransfers":2,"uniqueRights":1,"rejected":[{"eventId":"tx:3","key":"pick:2028-1-A","reason":"unverified-transfer"}],"teams":[{"rosterId":"A","in":1,"out":1,"firstsIn":1,"firstsOut":1,"net":0},{"rosterId":"B","in":1,"out":1,"firstsIn":1,"firstsOut":1,"net":0}],"note":"Observed, matched transfers only; repeated sales count separately. Missing or inferred custody is not reconstructed from curren` |
| 8 | competitive-windows | PASS | `roster-plan snapshot + outlook + strategy` | `{"seasons":[2026,2027,2028,2029],"ranks":[1,1,1,1],"trend":"stable","pickSeason":2027,"unprojectedRanks":[null,null,null,null],"unprojectedTrend":"uncertain"}` |
| 9 | asset-lifecycle-investment-returns | PASS | `asset-lifecycle buildLifecycle + investmentLedgerFor (verified/approximate separation, return scopes, conservation identity)` | `{"components":3,"verified":3,"approximate":0,"p1LifetimeReturn":-100,"p2LifetimeReturn":350,"pickScope":"observed-period","pickLifetimeWithheld":true,"pickResidual":0,"AVerifiedCurrentValue":1233,"AVerifiedLifetimeWithheld":true}` |
| 10 | multi-trade-competitive-contribution | PASS | `vault-core allocateTradeMarginals exact Shapley (efficiency, symmetry, dummy, interaction)` | `{"method":"exact","actual":{"head":1,"median":0,"points":115},"without":{"head":0,"median":0,"points":100},"alloc":[{"head":0.5,"median":0,"points":5.500000000000001},{"head":0.5,"median":0,"points":7.5},{"head":0,"median":0,"points":2},{"head":0,"median":0,"points":0}],"dummyShare":{"head":0,"points":0},"n13Method":"balanced-order approximation"}` |
| 11 | hypothetical-transitions | PASS | `commissioner-transition emptyState/buildTransition + strategy-engine transitionPlan` | `{"readyStatus":"ready-for-hypothetical-execution","afterTeamCount":1,"assignmentStatus":"assignments-incomplete","unresolvedAssets":1,"missingRuleStatus":"rules-incomplete","voidedPickCount":1}` |

## Governance: no composite manager grade

- Status: **passed**. Manager scorecard exposes separate sections (trading, timing, preservation, production, draft, waivers, renewal, roster, lineup, depth, competition, playoffs, luck, franchise, evidence) and no composite/overall manager grade key. Rendered HTML and `manager-audit.js` both disclose: no composite manager grade.

## Blocked historical research (not invented)

- **Q1 — Championship roster construction**: not answerable from checked-in aggregates. No historical roster/lineup snapshots for champions; only 4 verified finalist records + 46 Gold team-seasons + one focus team case.
- **Q2 — Playoff participation and roster composition**: not answerable from checked-in aggregates. Receipt has only finalists and regular standings, not full playoff fields/rosters.
- **Q3 — Successful rebuilding timelines**: not answerable from checked-in aggregates. Only two 2024→2025 Gold turnover chains; no multi-season manager/roster/capital trajectories; older findings.json paths lack raw inputs.
- **Q9 — Long-term asset investment performance**: retrospective accounting decomposition; verified subsets only. 3 lifecycle receipts (Gold/Gold8/Montana); approximate components excluded; lifetime incomplete; private raw/sealed archives absent.

Championship roster construction, playoff roster composition and successful rebuilding timelines remain blocked by missing historical roster/lineup snapshots. Lifetime returns remain verified-subset/partial because complete dated openings and private archives are unavailable. No data were invented to fill these gaps.

## Domain details and limitations

### player-production-acquisition-efficiency (passed)

- API: `strategy-core playerEvidence (production, replacement-adjusted, productionRelativeToPrice, performanceVsAcquisition)`
- Fixture: Independent six-week WR fixture: [8,12,20,10,16,0], 12 team games, threshold 12, replacement 9, price 3000, acquisition consideration 2500.
- Result: `{"games":6,"ppg":11,"median":11,"sd":6.9,"availabilityAdjustedPpg":5.5,"replacementEdge":4,"pointsPer1000":4.667,"acquisitionPctChange":20,"acquisitionBasis":"Current market value minus acquisition consideration; market-mark difference, not cash ROI or a realized outcome."}`
- Limitation: Small fixture; weekly points are supplied directly.
- Limitation: Acquisition measure is a market-mark difference, not cash ROI or a realized outcome; projected production is not historical evidence.

### roster-construction-flexibility (passed)

- API: `roster-plan analyze (legal lineup, value accounting, depth, flex, capital, flexibility components)`
- Fixture: Independent six-player roster and two picks: QB20, RB15, WR16/12/8, TE9; slots QB,RB,WR,WR,TE,FLEX; projected values 5000/4000/4200/3000/1500/2000; picks 3000+1000.
- Result: `{"lineupPpg":80,"dedicatedOnlyPpg":72,"flexPremiumPpg":8,"starterValue":19700,"pickValue":4000,"accountingOk":true,"flexibilityStatus":"components-only"}`
- Limitation: Static projections; no weekly availability model in this fixture.
- Limitation: Flexibility components are separate; no composite score or prediction.
- Limitation: Roster value is modeled usefulness, not a trade quote.

### positional-scarcity (passed)

- API: `strategy-core playerEvidence positionalScarcity + league-intelligence rosterPositionSupply`
- Fixture: Independent WR pool [18,12,6] with starter demand 2; two-team position supply fixture (WR demand 2 with 3 rostered worth 2100; RB demand 1 with 3 rostered worth 1800; FLEX and SUPER_FLEX excluded from base demand).
- Result: `{"replacementLevel":6,"vorp":6,"replacementPctOfTop":0.333,"wrBodiesPerStarterSlot":1.5,"wrValueSharePct":53.85,"rbBodiesPerStarterSlot":3,"flexSlotCount":2}`
- Limitation: Howell pool-derived replacement level is descriptive, not a scarcity probability.
- Limitation: Roster supply counts bodies and priced value, not player quality; flex/superflex are counted separately and not assigned to a position.

### trade-opportunity-costs (passed)

- API: `team-impact pair (lineup, player value, pick value, depth and pick movement)`
- Fixture: Independent two-team trade: A gives WR1000 + 2027 1st900 for TE1200; A lineup 20 -> 17, total 2400 -> 1700; B lineup 12 -> 14, total 1200 -> 1900.
- Result: `{"A":{"playerValue":200,"pickValue":-900,"overall":-700,"lineupPpg":-3,"playerCount":0,"pickCount":-1},"B":{"playerValue":-200,"pickValue":900,"overall":700,"lineupPpg":2,"playerCount":0,"pickCount":1},"picksRemovedA":["2027-1-A"],"picksAddedB":["2027-1-A"]}`
- Limitation: Opportunity cost here is the modeled before/after team change at listed values and projections, not a forecast or a win probability.
- Limitation: Picks use current prices, not future rookie outcomes; depth is a player count here.

### manager-decisions-vs-realized-outcomes (passed)

- API: `dynasty-intelligence managerTenureEvidence, tradeInvestment, managerScorecard`
- Fixture: Independent tenure fixture (2025 prior manager uA, 2026 current uB; verified/unconfirmed trades and waivers; current and prior draft rows) plus a trade with +1000 listed edge at trade and -1.5 observed PPG delta.
- Result: `{"currentTenureSeason":2026,"tradeAttribution":{"franchise":3,"currentTenureSeason":2,"currentVerifiedActor":1,"priorTenure":1,"vacantOrUnknown":0,"actorUnconfirmedWithinCurrent":1},"waiverAttribution":{"franchise":4,"currentTenureSeason":3,"currentVerifiedActor":1,"priorTenure":1,"vacantOrUnknown":0,"actorUnconfirmedWithinCurrent":2},"decisionEdgeAtTrade":1000,"observedDeltaPpg":-1.5,"scorecardSections":15,"compositeKeys":0}`
- Limitation: Attribution counts are descriptive; unconfirmed actors are not personal credit.
- Limitation: Realized PPG delta includes other roster decisions and is not isolated trade causation; one trade fixture is not a population estimate.
- Limitation: No composite manager grade exists by design.

### draft-capital-selection-provenance (passed)

- API: `league-intelligence draftCapitalFlows, draftSelectionAnalysis, lifecycleDraftSelections`
- Fixture: Two-team future-pick inventory (A holds own 2027 1st 3000, acquired B 2028 1st 2200, own 2027 2nd 800; B holds own 2027 1st 2000); five mixed-provenance selections with hand-checkable outcomes; minimal lifecycle spell fixture.
- Result: `{"flows":[{"key":"2028|1|B","season":2028,"round":1,"from":"B","to":"A","value":2200}],"league":{"rights":4,"movedRights":1,"movedValue":2200,"topHolder":{"rosterId":"A","value":6000,"sharePct":75}},"provenance":{"known":4,"unknown":1,"own":3,"acquired":1},"acquiredReturnPct":-25,"lifecycleProvenance":"acquired"}`
- Limitation: Current pick inventory is not cumulative historical movement; unpriced rights withhold totals.
- Limitation: Selection analysis is limited to supplied rows; missing selection-day or current values stay unavailable.
- Limitation: Lifecycle provenance requires verified pick-conversion and player-spell evidence; unverified rows stay unknown.

### cumulative-pick-transfer-accounting (passed)

- API: `league-intelligence historicalPickTransfers`
- Fixture: Independent lifecycle model: pick:2027-1-A traded A->B then B->A in 2026; a second inferred pick transfer is rejected.
- Result: `{"status":"partial","grossTransfers":2,"uniqueRights":1,"rejected":[{"eventId":"tx:3","key":"pick:2028-1-A","reason":"unverified-transfer"}],"teams":[{"rosterId":"A","in":1,"out":1,"firstsIn":1,"firstsOut":1,"net":0},{"rosterId":"B","in":1,"out":1,"firstsIn":1,"firstsOut":1,"net":0}],"note":"Observed, matched transfers only; repeated sales count separately. Missing or inferred custody is not reconstructed from current ownership. No market value is inferred."}`
- Limitation: Observed matched transfers only; missing/inferred custody and duplicate keys are not reconstructed.
- Limitation: Repeated sales of the same right count separately; no market value is inferred by this ledger.

### competitive-windows (passed)

- API: `roster-plan snapshot + outlook + strategy`
- Fixture: Independent two-team WR-only fixture: A age22 20 PPG with one 2027 first; B age25 15 PPG; 2026-2029 outlook, one playoff spot; plus unprojected roster withholds future ranks.
- Result: `{"seasons":[2026,2027,2028,2029],"ranks":[1,1,1,1],"trend":"stable","pickSeason":2027,"unprojectedRanks":[null,null,null,null],"unprojectedTrend":"uncertain"}`
- Limitation: Outlook reoptimizes current players with calculator age factors only; no future rookies, injuries, trades or probability forecast.
- Limitation: Rank uses the supplied league size/slots; missing projections or ages withhold results.
- Limitation: Strategy mode requires complete peer projections and ownership evidence.

### asset-lifecycle-investment-returns (passed)

- API: `asset-lifecycle buildLifecycle + investmentLedgerFor (verified/approximate separation, return scopes, conservation identity)`
- Fixture: Independent two-team lifecycle fixture with one startup-draft trade and an original-own 2028 pick; dated player, trade-date and current quotes; two complete-lifetime player components (A -10%, B +38.89%) and one observed-period-only pick component whose lifetime return is withheld.
- Result: `{"components":3,"verified":3,"approximate":0,"p1LifetimeReturn":-100,"p2LifetimeReturn":350,"pickScope":"observed-period","pickLifetimeWithheld":true,"pickResidual":0,"AVerifiedCurrentValue":1233,"AVerifiedLifetimeWithheld":true}`
- Limitation: Synthetic lifecycle fixture; approximate components are never added to verified totals.
- Limitation: Observed-period return starts at the first dated mark; complete-lifetime return and percentage are withheld when opening evidence is missing.
- Limitation: Market marks are not cash proceeds or guaranteed lifetime performance.

### multi-trade-competitive-contribution (passed)

- API: `vault-core allocateTradeMarginals exact Shapley (efficiency, symmetry, dummy, interaction)`
- Fixture: Independent four-trade removal-mask game: T0/T1 either one wins head-to-head (OR), T2 adds 2 points, T0 adds 4, T1 adds 6, T0+T1 synergy 3, T3 dummy. Hand/reference Shapley: T0 head .5 points 5.5; T1 head .5 points 7.5; T2 points 2; T3 zero.
- Result: `{"method":"exact","actual":{"head":1,"median":0,"points":115},"without":{"head":0,"median":0,"points":100},"alloc":[{"head":0.5,"median":0,"points":5.500000000000001},{"head":0.5,"median":0,"points":7.5},{"head":0,"median":0,"points":2},{"head":0,"median":0,"points":0}],"dummyShare":{"head":0,"points":0},"n13Method":"balanced-order approximation"}`
- Limitation: Direct reversal, joint portfolio and allocated marginal shares are separate measures and must not be summed together.
- Limitation: Synthetic game tests the allocator, not observed manager outcomes; n=13 uses a labeled approximation above the default exact limit 12.

### hypothetical-transitions (passed)

- API: `commissioner-transition emptyState/buildTransition + strategy-engine transitionPlan`
- Fixture: Independent two-team baseline; dissolve Beta, assign Beta QB to Alpha, void Alpha 2028 first; verify readiness/conservation; then remove assignment and verify not ready.
- Result: `{"readyStatus":"ready-for-hypothetical-execution","afterTeamCount":1,"assignmentStatus":"assignments-incomplete","unresolvedAssets":1,"missingRuleStatus":"rules-incomplete","voidedPickCount":1}`
- Limitation: Hypothetical planning only; no Sleeper writes and no league settings changed.
- Limitation: Dispersal assignments are explicit permissions; missing ownership/rules are never inferred.
- Limitation: Does not simulate auction bidding strategy, preference or tie-break behavior.

## Audit limitations

- All fixtures are small, synthetic and hand-checkable; they validate implemented arithmetic, contracts and disclosures, not population predictive accuracy, causal effects or live-league behavior.
- Checked-in aggregates are used only to disclose which historical questions remain unanswerable; no missing roster snapshots, private archives or lifetime returns were fabricated.
- UI integration is checked only where a renderer/text disclosure was explicitly exercised; no browser, mobile, screen-reader or visual validation is claimed here.

