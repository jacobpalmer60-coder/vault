#!/usr/bin/env node
'use strict';
/* Independent validation of Vault 5.0 dynasty decision-support measures.
   Read-only on existing source/data/receipts. Uses small hand-checkable fixtures
   and checked-in public aggregates only. Writes
   docs/audit/vault50/dynasty-support.json and .md.
   No network, no private data, no formula/weight/Vault Values changes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const rel = p => path.join(ROOT, p);
const readJson = p => JSON.parse(fs.readFileSync(rel(p), 'utf8'));
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const Contracts = require(rel('vault-contracts.js'));
const StrategyCore = require(rel('strategy-core.js'))(V, Contracts, {});
const decay = { QB: [30], RB: [26], WR: [27], TE: [28] };
const RosterPlan = require(rel('roster-plan.js'))(V, decay);
const TeamImpact = require(rel('team-impact.js'));
const DI = require(rel('dynasty-intelligence.js'));
const LI = require(rel('league-intelligence.js'));
const AL = require(rel('asset-lifecycle.js'));
const T = require(rel('trade-outcomes.js'));
const TR = require(rel('commissioner-transition.js'));
const Strategy = require(rel('strategy-engine.js'))(V, Contracts, {});

const results = [];
const close = (a, b, eps = 1e-6, msg = '') => {
  assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps,
    (msg || 'close') + ': expected ' + b + ', got ' + a);
};
const eq = (a, b, msg = '') => assert.deepEqual(a, b, msg || ('expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)));
function check(domain, api, fixture, fn, limitations) {
  const row = { domain, api, fixture, status: 'passed', result: null, limitations: limitations || [] };
  try { row.result = fn(); results.push(row); console.log('PASS ' + domain); }
  catch (e) {
    row.status = 'failed';
    row.error = e && e.stack ? e.stack.split('\n').slice(0, 6).join('\n') : String(e);
    row.defect = { summary: e && e.message ? e.message : String(e), source: 'independent audit-vault50-dynasty-support fixture' };
    results.push(row);
    console.error('FAIL ' + domain + ' — ' + row.defect.summary);
  }
}

/* 1. Player production and acquisition efficiency ---------------------- */
check('player-production-acquisition-efficiency', 'strategy-core playerEvidence (production, replacement-adjusted, productionRelativeToPrice, performanceVsAcquisition)', 'Independent six-week WR fixture: [8,12,20,10,16,0], 12 team games, threshold 12, replacement 9, price 3000, acquisition consideration 2500.', () => {
  const ev = StrategyCore.playerEvidence({
    id: 'fixture-wr', name: 'Fixture WR', pos: 'WR', age: 26, value: 3000,
    healthyPpg: 14, ppg: 12, projected: true
  }, {
    currentSeason: 2025, weeklyPoints: [8, 12, 20, 10, 16, 0], teamGames: 12,
    starterThreshold: 12, replacementLevel: 9,
    playerPool: [{ name: 'Pool A', pos: 'WR', ppg: 18 }, { name: 'Pool B', pos: 'WR', ppg: 12 }, { name: 'Pool C', pos: 'WR', ppg: 6 }],
    starterDemand: 2, acquisition: { consideration: 2500, date: '2025-01-01' }
  });
  const wk = ev.production.weekly;
  close(wk.ppg, 11, 1e-9, 'weekly mean');
  close(wk.median, 11, 1e-9, 'weekly median');
  close(wk.sd, Math.sqrt(47.6), 0.02, 'sample SD');
  close(wk.floorQ25, 8.5, 1e-9, 'Q25');
  close(wk.ceilingQ90, 18, 1e-9, 'Q90');
  eq(ev.production.starterQualityWeeks, 3);
  close(ev.production.starterQualityRate, 0.5, 1e-9);
  eq(ev.production.availability.observedGames, 6);
  eq(ev.production.availability.observedMissedGames, 6);
  close(ev.production.availability.observedAvailabilityPct, 50, 1e-9);
  close(ev.production.availability.observedAvailabilityAdjustedPpg, 5.5, 1e-9);
  eq(ev.production.replacementAdjusted.observedWeekly.aboveReplacementWeeks, 4);
  close(ev.production.replacementAdjusted.observedWeekly.meanEdgePerPlayedGame, 2, 1e-9);
  close(ev.production.replacementAdjusted.observedWeekly.edgePerTeamGame, 1, 1e-9);
  close(ev.productionRelativeToPrice.pointsPer1000Value, 4.667, 1e-3);
  close(ev.productionRelativeToPrice.valuePerPpg, 214.3, 0.05);
  close(ev.productionRelativeToPrice.replacementEdgePer1000Value, 1.667, 1e-3);
  eq(ev.performanceVsAcquisition.status, 'known');
  eq(ev.performanceVsAcquisition.consideration, 2500);
  eq(ev.performanceVsAcquisition.currentValue, 3000);
  eq(ev.performanceVsAcquisition.absoluteChange, 500);
  close(ev.performanceVsAcquisition.pctChange, 20, 1e-9);
  return { games: wk.games, ppg: wk.ppg, median: wk.median, sd: Number(wk.sd), availabilityAdjustedPpg: 5.5, replacementEdge: 4, pointsPer1000: ev.productionRelativeToPrice.pointsPer1000Value, acquisitionPctChange: ev.performanceVsAcquisition.pctChange, acquisitionBasis: ev.performanceVsAcquisition.basis };
}, ['Small fixture; weekly points are supplied directly.', 'Acquisition measure is a market-mark difference, not cash ROI or a realized outcome; projected production is not historical evidence.']);

/* 2. Roster construction and flexibility ------------------------------- */
check('roster-construction-flexibility', 'roster-plan analyze (legal lineup, value accounting, depth, flex, capital, flexibility components)', 'Independent six-player roster and two picks: QB20, RB15, WR16/12/8, TE9; slots QB,RB,WR,WR,TE,FLEX; projected values 5000/4000/4200/3000/1500/2000; picks 3000+1000.', () => {
  const team = {
    rosterId: 1, teamName: 'Fixture', projectionSeasonMatches: true,
    plist: [
      { id: 'q1', name: 'QB', pos: 'QB', ppg: 20, value: 5000, projected: true, age: 25 },
      { id: 'r1', name: 'RB', pos: 'RB', ppg: 15, value: 4000, projected: true, age: 25 },
      { id: 'w1', name: 'WR1', pos: 'WR', ppg: 16, value: 4200, projected: true, age: 25 },
      { id: 'w2', name: 'WR2', pos: 'WR', ppg: 12, value: 3000, projected: true, age: 25 },
      { id: 'w3', name: 'WR3', pos: 'WR', ppg: 8, value: 1500, projected: true, age: 25 },
      { id: 't1', name: 'TE', pos: 'TE', ppg: 9, value: 2000, projected: true, age: 25 }
    ],
    picks: [{ season: 2027, round: 1, original: 1, value: 3000 }, { season: 2027, round: 2, original: 1, value: 1000 }]
  };
  const a = RosterPlan.analyze(team, ['QB', 'RB', 'WR', 'WR', 'TE', 'FLEX']);
  close(a.lineup.meanPointsPpg, 80, 1e-9);
  eq(a.lineup.filledSlotsMean, 6); eq(a.lineup.unfilledSlotsMean, 0);
  close(a.lineup.fillRatePct, 100, 1e-9);
  eq(a.lineup.basis, 'static-projections');
  close(a.flex.premiumPpg, 8, 1e-9);
  close(a.flex.opportunityCostPpg, 8, 1e-9);
  close(a.flex.dedicatedOnlyPointsPpg, 72, 1e-9);
  close(a.flex.slotMarginalPpg[0].marginalPpg, 8, 1e-9);
  eq(a.value.starterValue, 19700);
  eq(a.value.usefulBenchValue, 0);
  eq(a.value.nonContributingValue, 0);
  close(a.value.nonContributingSharePct, 0, 1e-9);
  eq(a.value.pricedPlayers, 6); eq(a.value.unpricedPlayers, 0);
  eq(a.value.accountingOk, true);
  close(a.depth.meanStarterLossPpg, 40 / 3, 1e-4);
  close(a.depth.worstStarterLossPpg, 20, 1e-9);
  close(a.depth.position.WR.absenceLossPpg, 36, 1e-9);
  eq(a.capital.pickCount, 2); eq(a.capital.firstRoundCount, 1);
  eq(a.capital.pickValue, 4000); close(a.capital.firstRoundSharePct, 75, 1e-9);
  close(a.capital.pickSharePct, 100 * 4000 / 23700, 0.1);
  eq(a.flexibility.status, 'components-only');
  eq(a.flexibility.draftCapitalValue, 4000);
  eq(a.flexibility.flexOpportunityCostPpg, 8);
  close(a.flexibility.availabilityFillRatePct, 100, 1e-9);
  assert.ok(!('pointsInFlexSlotsPpg' in a.flex), 'assignment-dependent flex split omitted');
  return { lineupPpg: a.lineup.meanPointsPpg, dedicatedOnlyPpg: a.flex.dedicatedOnlyPointsPpg, flexPremiumPpg: a.flex.premiumPpg, starterValue: a.value.starterValue, pickValue: a.capital.pickValue, accountingOk: a.value.accountingOk, flexibilityStatus: a.flexibility.status };
}, ['Static projections; no weekly availability model in this fixture.', 'Flexibility components are separate; no composite score or prediction.', 'Roster value is modeled usefulness, not a trade quote.']);

/* 3. Positional scarcity ----------------------------------------------- */
check('positional-scarcity', 'strategy-core playerEvidence positionalScarcity + league-intelligence rosterPositionSupply', 'Independent WR pool [18,12,6] with starter demand 2; two-team position supply fixture (WR demand 2 with 3 rostered worth 2100; RB demand 1 with 3 rostered worth 1800; FLEX and SUPER_FLEX excluded from base demand).', () => {
  const ev = StrategyCore.playerEvidence({
    id: 'scarcity-wr', name: 'Scarcity WR', pos: 'WR', age: 25, value: 3000, ppg: 12, projected: true
  }, {
    currentSeason: 2025,
    playerPool: [{ name: 'A', pos: 'WR', ppg: 18 }, { name: 'B', pos: 'WR', ppg: 12 }, { name: 'C', pos: 'WR', ppg: 6 }],
    starterDemand: 2
  });
  const s = ev.positionalScarcity;
  eq(s.status, 'known');
  eq(s.replacementLevel, 6);
  assert.ok(/derived from supplied pool/.test(s.replacementLevelSource));
  eq(s.starterDemand, 2); eq(s.positionPoolSize, 3);
  eq(s.positionTopPpg, 18); eq(s.positionMedianPpg, 12);
  eq(s.vorp, 6);
  close(s.replacementPctOfTop, 1 / 3, 0.001);
  close(s.replacementEdgePctOfTop, 2 / 3, 0.001);
  const supply = LI.rosterPositionSupply([
    { rosterId: 'A', teamName: 'Alpha', plist: [{ id: 'w1', pos: 'WR', value: 1000 }, { id: 'w2', pos: 'WR', value: 500 }, { id: 'r1', pos: 'RB', value: 800 }] },
    { rosterId: 'B', teamName: 'Beta', plist: [{ id: 'w3', pos: 'WR', value: 600 }, { id: 'r2', pos: 'RB', value: 700 }, { id: 'r3', pos: 'RB', value: 300 }] }
  ], ['WR', 'WR', 'RB', 'FLEX', 'SUPER_FLEX', 'BN']);
  eq(supply.demand.WR, 2); eq(supply.demand.RB, 1);
  eq(supply.flexSlots, ['FLEX', 'SUPER_FLEX']); eq(supply.flexSlotCount, 2);
  const wr = supply.positions.find(p => p.pos === 'WR');
  const rb = supply.positions.find(p => p.pos === 'RB');
  eq(wr.rosteredCount, 3); eq(wr.teamsWith, 2); eq(wr.pricedValue, 2100);
  close(wr.bodiesPerBaseStarterSlot, 1.5, 1e-9);
  close(wr.pricedValueSharePct, 100 * 2100 / 3900, 1e-6);
  eq(wr.medianPerTeam, 1.5); eq(wr.minPerTeam, 1); eq(wr.maxPerTeam, 2);
  eq(rb.rosteredCount, 3); eq(rb.pricedValue, 1800);
  eq(rb.bodiesPerBaseStarterSlot, 3); eq(rb.medianPerTeam, 1.5);
  close(rb.pricedValueSharePct, 100 * 1800 / 3900, 1e-6);
  eq(supply.unpricedPlayers, 0); eq(supply.unknownPositionPlayers, 0);
  return { replacementLevel: s.replacementLevel, vorp: s.vorp, replacementPctOfTop: s.replacementPctOfTop, wrBodiesPerStarterSlot: wr.bodiesPerBaseStarterSlot, wrValueSharePct: Number(wr.pricedValueSharePct.toFixed(2)), rbBodiesPerStarterSlot: rb.bodiesPerBaseStarterSlot, flexSlotCount: supply.flexSlotCount };
}, ['Howell pool-derived replacement level is descriptive, not a scarcity probability.', 'Roster supply counts bodies and priced value, not player quality; flex/superflex are counted separately and not assigned to a position.']);

/* 4. Trade opportunity costs ------------------------------------------- */
check('trade-opportunity-costs', 'team-impact pair (lineup, player value, pick value, depth and pick movement)', 'Independent two-team trade: A gives WR1000 + 2027 1st900 for TE1200; A lineup 20 -> 17, total 2400 -> 1700; B lineup 12 -> 14, total 1200 -> 1900.', () => {
  const P = (id, pos, value) => ({ id, name: id, type: 'player', pos, value });
  const pick = { season: 2027, round: 1, original: 'A', value: 900 };
  const beforeA = { rosterId: 'A', teamName: 'A', plist: [P('a1', 'WR', 1000), P('a2', 'RB', 500)], picks: [pick], total: 1500, picksValue: 900, overall: 2400, opt: 20, projectionSeasonMatches: true };
  const afterA = { rosterId: 'A', teamName: 'A', plist: [P('b1', 'TE', 1200), P('a2', 'RB', 500)], picks: [], total: 1700, picksValue: 0, overall: 1700, opt: 17, projectionSeasonMatches: true };
  const beforeB = { rosterId: 'B', teamName: 'B', plist: [P('b1', 'TE', 1200)], picks: [], total: 1200, picksValue: 0, overall: 1200, opt: 12, projectionSeasonMatches: true };
  const afterB = { rosterId: 'B', teamName: 'B', plist: [P('a1', 'WR', 1000)], picks: [pick], total: 1000, picksValue: 900, overall: 1900, opt: 14, projectionSeasonMatches: true };
  const pair = TeamImpact.pair({ A: beforeA, B: beforeB }, { A: afterA, B: afterB }, [P('a1', 'WR', 1000), pick], [P('b1', 'TE', 1200)]);
  eq(pair.A.change.playerValue, 200);
  eq(pair.A.change.pickValue, -900);
  eq(pair.A.change.overall, -700);
  close(pair.A.change.lineupPpg, -3, 1e-9);
  eq(pair.A.change.pickCount, -1);
  eq(pair.A.picksRemoved, ['2027-1-A']); eq(pair.A.picksAdded, []);
  eq(pair.A.incoming.playerValue, 1200); eq(pair.A.outgoing.playerValue, 1000);
  eq(pair.B.change.playerValue, -200);
  eq(pair.B.change.pickValue, 900);
  eq(pair.B.change.overall, 700);
  close(pair.B.change.lineupPpg, 2, 1e-9);
  eq(pair.B.change.pickCount, 1);
  eq(pair.B.picksAdded, ['2027-1-A']); eq(pair.B.picksRemoved, []);
  eq(pair.B.incoming.playerValue, 1000); eq(pair.B.outgoing.playerValue, 1200);
  const explanation = TeamImpact.explain(pair.A, 'contend');
  assert.ok(explanation.some(x => /gives up 3\.0 projected starting-lineup points/.test(x)));
  assert.ok(explanation.some(x => /spends 900 in current draft-pick value/.test(x)));
  return { A: pair.A.change, B: pair.B.change, picksRemovedA: pair.A.picksRemoved, picksAddedB: pair.B.picksAdded };
}, ['Opportunity cost here is the modeled before/after team change at listed values and projections, not a forecast or a win probability.', 'Picks use current prices, not future rookie outcomes; depth is a player count here.']);

/* 5. Manager decisions versus realized outcomes ------------------------- */
check('manager-decisions-vs-realized-outcomes', 'dynasty-intelligence managerTenureEvidence, tradeInvestment, managerScorecard', 'Independent tenure fixture (2025 prior manager uA, 2026 current uB; verified/unconfirmed trades and waivers; current and prior draft rows) plus a trade with +1000 listed edge at trade and -1.5 observed PPG delta.', () => {
  const team = { rosterId: '1', teamName: 'Alpha', ownerId: 'uB', ownershipHistory: [{ year: 2025, primary: 'uA' }, { year: 2026, primary: 'uB' }], plist: [], picks: [] };
  const tradeRows = [
    { g: { tx: { season: '2026', attribution: [{ handle: '1', role: 'primary', managerId: 'uB' }] } } },
    { g: { tx: { season: '2026', attribution: [] } } },
    { g: { tx: { season: '2025', attribution: [{ handle: '1', role: 'primary', managerId: 'uA' }] } } }
  ];
  const activity = [
    { type: 'waiver', season: '2026', creator: 'uB', settings: {} },
    { type: 'waiver', season: '2026', creator: 'uX', settings: {} },
    { type: 'waiver', season: '2026', creator: 'uB', settings: { is_commish: true } },
    { type: 'waiver', season: '2025', creator: 'uA', settings: {} }
  ];
  const draftReport = [{ year: 2026, round: 1, covered: 5, starts: 2, points: 20 }, { year: 2025, round: 1, covered: 5, starts: 1, points: 5 }];
  const tenure = DI.managerTenureEvidence(team, { rosterId: '1', tradeRows, activity, draftReport });
  eq(tenure.currentTenure.seasons, [2026]);
  assert.deepEqual(tenure.attribution.trades, { franchise: 3, currentTenureSeason: 2, currentVerifiedActor: 1, priorTenure: 1, vacantOrUnknown: 0, actorUnconfirmedWithinCurrent: 1 });
  assert.deepEqual(tenure.attribution.waivers, { franchise: 4, currentTenureSeason: 3, currentVerifiedActor: 1, priorTenure: 1, vacantOrUnknown: 0, actorUnconfirmedWithinCurrent: 2 });
  assert.deepEqual(tenure.attribution.draft, { franchise: 2, currentTenureSeason: 1, priorTenure: 1, vacantOrUnknown: 0, actorUnconfirmedWithinCurrent: 1 });
  const grade = {
    created: Date.parse('2026-01-01T00:00:00Z'), valuedAt: 'trade', anyMissingValue: false,
    fairness: { overallPct: 66.6667 }, signedPctDiff: 66.6667,
    tx: { transaction_id: 'fixture-trade', season: '2026' },
    teamA: { rosterId: '1', teamName: 'Alpha' }, teamB: { rosterId: '2', teamName: 'Beta' },
    toA: [{ type: 'player', id: 'a', name: 'Player A', value: 2000 }],
    toB: [{ type: 'player', id: 'b', name: 'Player B', value: 1000 }],
    realizedImprovement: { A: { deltaPpg: -1.5, weeks: 4, totalDelta: -6 }, B: { deltaPpg: 1.5, weeks: 4, totalDelta: 6 } },
    _observedImprovement: { A: { ppgDelta: -1 }, B: { ppgDelta: 1 } }
  };
  const inv = DI.tradeInvestment(grade, 'A');
  eq(inv.market.edgeAtTrade, 1000);
  eq(inv.production.deltaPpg, -1.5);
  eq(inv.production.observedPpgDelta, -1);
  assert.ok(inv.production.basis.includes('Not isolated trade causation'));
  assert.ok(inv.limitations.some(x => /must not be summed/.test(x)));
  const card = DI.managerScorecard({ teams: [team], allGraded: [], history: [], tradeActivity: [], pendingTrades: [] }, '1');
  eq(card.sections.map(s => s.key), ['trading', 'timing', 'preservation', 'production', 'draft', 'waivers', 'renewal', 'roster', 'lineup', 'depth', 'competition', 'playoffs', 'luck', 'franchise', 'evidence']);
  eq(Object.keys(card).filter(k => /composite|overallGrade|managerGrade/i.test(k)), []);
  const html = DI.renderScorecardHtml(card);
  assert.ok(/Current manager tenure · separate measures, no composite grade/.test(html));
  assert.ok(/No composite manager grade or causal ranking is produced/.test(html));
  return { currentTenureSeason: 2026, tradeAttribution: tenure.attribution.trades, waiverAttribution: tenure.attribution.waivers, decisionEdgeAtTrade: inv.market.edgeAtTrade, observedDeltaPpg: inv.production.deltaPpg, scorecardSections: card.sections.length, compositeKeys: 0 };
}, ['Attribution counts are descriptive; unconfirmed actors are not personal credit.', 'Realized PPG delta includes other roster decisions and is not isolated trade causation; one trade fixture is not a population estimate.', 'No composite manager grade exists by design.']);

/* 6. Draft capital and selection provenance ---------------------------- */
check('draft-capital-selection-provenance', 'league-intelligence draftCapitalFlows, draftSelectionAnalysis, lifecycleDraftSelections', 'Two-team future-pick inventory (A holds own 2027 1st 3000, acquired B 2028 1st 2200, own 2027 2nd 800; B holds own 2027 1st 2000); five mixed-provenance selections with hand-checkable outcomes; minimal lifecycle spell fixture.', () => {
  const flows = LI.draftCapitalFlows([
    { rosterId: 'A', teamName: 'Alpha', picks: [{ season: 2027, round: 1, original: 'A', value: 3000 }, { season: 2028, round: 1, original: 'B', value: 2200 }, { season: 2027, round: 2, original: 'A', value: 800 }] },
    { rosterId: 'B', teamName: 'Beta', picks: [{ season: 2027, round: 1, original: 'B', value: 2000 }] }
  ]);
  eq(flows.league.rights, 4); eq(flows.league.movedRights, 1); eq(flows.league.movedValue, 2200);
  eq(flows.league.totalPricedPickValue, 8000);
  close(flows.league.topHolder.sharePct, 75, 1e-9);
  eq(flows.league.topHolder.rosterId, 'A');
  close(flows.league.pickCountHhi, 0.625, 1e-9);
  close(flows.league.pickValueHhi, 0.625, 1e-9);
  eq(flows.flows, [{ key: '2028|1|B', season: 2028, round: 1, from: 'B', to: 'A', value: 2200 }]);
  const a = flows.teams.find(t => t.rosterId === 'A'), b = flows.teams.find(t => t.rosterId === 'B');
  eq([a.heldPicks, a.firstsHeld, a.heldPickValue, a.acquiredPicks, a.sentPicks, a.sentPickValue, a.netPicksVsOriginal, a.netPickValueVsOriginal], [3, 2, 6000, 1, 0, 0, 1, 2200]);
  eq([b.heldPicks, b.firstsHeld, b.heldPickValue, b.acquiredPicks, b.sentPicks, b.sentPickValue, b.netPicksVsOriginal, b.netPickValueVsOriginal], [1, 1, 2000, 0, 1, 2200, -1, -2200]);
  const rows = [
    { season: 2026, draftKind: 'rookie', round: 1, pickProvenance: 'own', coveredWeeks: 10, starts: 5, starterPoints: 80, selectionValue: 3000, currentValue: 4200, currentOnRoster: true, descendants: [{ key: 'player:p1', value: 4200 }] },
    { season: 2026, draftKind: 'rookie', round: 1, pickProvenance: 'acquired', coveredWeeks: 10, starts: 2, starterPoints: 20, selectionValue: 2000, currentValue: 1500, currentOnRoster: false, descendants: [{ key: 'pick:2028-1-A', value: 500 }, { key: 'player:p2', value: 1000 }] },
    { season: 2025, draftKind: 'startup', round: 2, originalRosterId: 'A', selectingRosterId: 'A', coveredWeeks: 8, starts: 4, starterPoints: 40, currentValue: 900, currentOnRoster: true },
    { season: 2026, draftKind: 'rookie', round: 2, coveredWeeks: 5, starts: null, selectionValue: null, currentValue: 400, currentOnRoster: true },
    { season: 2026, draftKind: 'rookie', round: 3, pickProvenance: 'own', coveredWeeks: 4, starts: 1, starterPoints: 5, selectionValue: 500, currentValue: 500, currentOnRoster: true, descendants: [{ key: 'player:p5', value: 500 }] }
  ];
  const sel = LI.draftSelectionAnalysis(rows);
  eq(sel.selections, 5);
  eq(sel.provenance.knownProvenance, 4); eq(sel.provenance.unknownProvenance, 1);
  eq(sel.provenance.own.selections, 3); eq(sel.provenance.acquired.selections, 1);
  eq(sel.provenance.acquired.retained, 0); eq(sel.provenance.acquired.departed, 1); eq(sel.provenance.acquired.retentionUnknown, 0);
  eq(sel.provenance.acquired.production.coveredWeeks, 10);
  eq(sel.provenance.acquired.production.starts, 2);
  close(sel.provenance.acquired.production.starterRatePct, 20, 1e-9);
  eq(sel.provenance.acquired.production.pointsPerStart, 10);
  eq(sel.provenance.acquired.market.selectionValue, 2000);
  eq(sel.provenance.acquired.market.currentValue, 1500);
  close(sel.provenance.acquired.market.returnPct, -25, 1e-9);
  eq(sel.byDraftKind.startup.selections, 1); eq(sel.byDraftKind.rookie.selections, 4);
  eq(sel.market.pricedSelections, 3);
  eq(sel.market.selectionValue, 5500); eq(sel.market.currentValue, 6200); eq(sel.market.change, 700);
  close(sel.market.returnPct, 100 * 700 / 5500, 1e-9);
  eq(sel.marketVsProduction.selections, 4);
  close(sel.marketVsProduction.marketMedian, 1200, 1e-9);
  close(sel.marketVsProduction.starterRateMedianPct, 37.5, 1e-9);
  assert.deepEqual([sel.marketVsProduction.highMarketLowStarter, sel.marketVsProduction.highMarketHighStarter, sel.marketVsProduction.lowMarketHighStarter, sel.marketVsProduction.lowMarketLowStarter], [1, 1, 1, 1]);
  eq(sel.descendants.status, 'complete');
  eq(sel.descendants.rowsWithDescendants, 3);
  eq(sel.descendants.uniqueDescendants, 4);
  eq(sel.descendants.sharedDescendants, 0);
  const lcModel = {
    franchises: { A: { draftCapital: { selectionRows: [{ selectionKey: 's1', season: 2026, draftKind: 'rookie', round: 1, slot: 1, playerId: 'r1', currentAsset: 'player:r1', selectingHandle: 'A', originalHandle: 'B', playerSpellId: 'sp1', draftEventId: 'ev1', pickKey: 'pick:2026-1-B', usedAcquiredPick: true, approximateTiming: false }] } } },
    assets: { 'pick:2026-1-B': { ownershipPeriods: [{ dispositionEventId: 'ev1', owner: 'A', closureInferred: false, provenanceIncomplete: false, acquisitionType: 'trade' }] }, 'player:r1': { currentSpellId: 'sp2' } },
    graph: { edgesByFrom: {} }
  };
  const spellById = {
    sp1: { spellId: 'sp1', assetKey: 'player:r1', acquisitionEventId: 'ev1', owner: 'A', provenanceIncomplete: false, originUnobserved: false, production: { covered: 10, starts: 5, points: 50, pointWeeks: 5 }, acquisitionMarketValue: { status: 'dated', value: 1000 } },
    sp2: { spellId: 'sp2', assetKey: 'player:r1', owner: 'A', snapshotVerified: true, custodyMismatch: false, custodyUnverifiedAtCutoff: false, currentMarketValue: { status: 'dated', value: 1200 } }
  };
  const lifecycleRows = LI.lifecycleDraftSelections(lcModel, { getSpellById: (m, id) => spellById[id] || null });
  eq(lifecycleRows.length, 1);
  eq(lifecycleRows[0].pickProvenance, 'acquired');
  eq(lifecycleRows[0].selectionValue, 1000);
  eq(lifecycleRows[0].currentValue, 1200);
  eq(lifecycleRows[0].currentOnRoster, true);
  eq(lifecycleRows[0].coveredWeeks, 10); eq(lifecycleRows[0].starts, 5); eq(lifecycleRows[0].pointsComplete, true);
  return { flows: flows.flows, league: { rights: flows.league.rights, movedRights: flows.league.movedRights, movedValue: flows.league.movedValue, topHolder: flows.league.topHolder }, provenance: { known: sel.provenance.knownProvenance, unknown: sel.provenance.unknownProvenance, own: sel.provenance.own.selections, acquired: sel.provenance.acquired.selections }, acquiredReturnPct: sel.provenance.acquired.market.returnPct, lifecycleProvenance: lifecycleRows[0].pickProvenance };
}, ['Current pick inventory is not cumulative historical movement; unpriced rights withhold totals.', 'Selection analysis is limited to supplied rows; missing selection-day or current values stay unavailable.', 'Lifecycle provenance requires verified pick-conversion and player-spell evidence; unverified rows stay unknown.']);

/* 7. Cumulative pick-transfer accounting ------------------------------- */
check('cumulative-pick-transfer-accounting', 'league-intelligence historicalPickTransfers', 'Independent lifecycle model: pick:2027-1-A traded A->B then B->A in 2026; a second inferred pick transfer is rejected.', () => {
  const time = Date.UTC(2026, 5, 1);
  const hKey = 'pick:2027-1-A', badKey = 'pick:2028-1-A';
  const ev = (id, key, from, to, at) => ({ id, kind: 'transaction', eventType: 'trade', applied: true, at, season: 2026, tx: { draftPicks: [{ key, previousOwnerHandle: from, ownerHandle: to }] } });
  const out = (id, from, to, extra = {}) => ({ owner: from, dispositionType: 'trade', dispositionEventId: id, dispositionToHandle: to, ...extra });
  const inc = (id, to, extra = {}) => ({ owner: to, acquisitionType: 'trade', acquisitionEventId: id, ...extra });
  const e1 = ev('tx:1', hKey, 'A', 'B', time);
  const e2 = ev('tx:2', hKey, 'B', 'A', time + 1000);
  const e3 = ev('tx:3', badKey, 'A', 'B', time + 2000);
  const history = {
    events: [e1, e2, e3],
    assets: {
      [hKey]: { ownershipPeriods: [out(e1.id, 'A', 'B'), inc(e1.id, 'B'), out(e2.id, 'B', 'A'), inc(e2.id, 'A')] },
      [badKey]: { ownershipPeriods: [out(e3.id, 'A', 'B', { closureInferred: true }), inc(e3.id, 'B', { provenanceIncomplete: true })] }
    }
  };
  const ledger = LI.historicalPickTransfers(history);
  eq(ledger.status, 'partial');
  eq(ledger.rows.map(r => [r.key, r.from, r.to, r.tradeSeason, r.round]), [['pick:2027-1-A', 'A', 'B', 2026, 1], ['pick:2027-1-A', 'B', 'A', 2026, 1]]);
  eq(ledger.grossTransfers, 2);
  eq(ledger.uniqueRights, 1);
  eq(ledger.rejected, [{ eventId: 'tx:3', key: 'pick:2028-1-A', reason: 'unverified-transfer' }]);
  eq(ledger.teams, [
    { rosterId: 'A', in: 1, out: 1, firstsIn: 1, firstsOut: 1, net: 0 },
    { rosterId: 'B', in: 1, out: 1, firstsIn: 1, firstsOut: 1, net: 0 }
  ]);
  eq(ledger.teams.reduce((n, t) => n + t.net, 0), 0);
  eq(ledger.byTradeSeason, [{ season: 2026, teams: [{ rosterId: 'A', in: 1, out: 1, firstsIn: 1, firstsOut: 1, net: 0 }, { rosterId: 'B', in: 1, out: 1, firstsIn: 1, firstsOut: 1, net: 0 }] }]);
  eq(LI.historicalPickTransfers(null), null);
  return { status: ledger.status, grossTransfers: ledger.grossTransfers, uniqueRights: ledger.uniqueRights, rejected: ledger.rejected, teams: ledger.teams, note: ledger.note };
}, ['Observed matched transfers only; missing/inferred custody and duplicate keys are not reconstructed.', 'Repeated sales of the same right count separately; no market value is inferred by this ledger.']);

/* 8. Competitive windows ----------------------------------------------- */
check('competitive-windows', 'roster-plan snapshot + outlook + strategy', 'Independent two-team WR-only fixture: A age22 20 PPG with one 2027 first; B age25 15 PPG; 2026-2029 outlook, one playoff spot; plus unprojected roster withholds future ranks.', () => {
  const P = (id, ppg, age) => ({ id, name: id, pos: 'WR', ppg, value: 1000, age, projected: true });
  const teams = [
    { rosterId: 1, teamName: 'A', plist: [P('a', 20, 22)], picks: [{ season: 2027, round: 1, original: 1, value: 3000 }], projectionSeasonMatches: true },
    { rosterId: 2, teamName: 'B', plist: [P('b', 15, 25)], picks: [], projectionSeasonMatches: true }
  ].map(t => RosterPlan.snapshot({ ...t, playoffTeams: 1 }, ['WR']));
  const out = RosterPlan.outlook(teams[0], teams, ['WR'], 2026);
  eq(out.rows.map(r => r.season), [2026, 2027, 2028, 2029]);
  eq(out.rows.map(r => r.rank), [1, 1, 1, 1]);
  eq(out.trend, 'stable');
  eq(out.rows[1].picks.map(p => [p.season, p.round, p.value]), [[2027, 1, 3000]]);
  eq(out.rows[0].picks, null); eq(out.rows[2].picks, null); eq(out.rows[3].picks, null);
  eq(out.rows.map(r => r.risk), [{}, {}, {}, {}]);
  eq(out.rows.map(r => r.exposed), [[], [], [], []]);
  const unprojected = RosterPlan.snapshot({
    rosterId: 3, teamName: 'Unprojected', playoffTeams: 1,
    plist: [{ id: 'u', name: 'Unknown', pos: 'WR', ppg: 99, value: 1000, age: 22, projected: false }],
    picks: [], projectionSeasonMatches: true
  }, ['WR']);
  const zOut = RosterPlan.outlook(unprojected, [unprojected], ['WR'], 2026);
  eq(zOut.rows.map(r => r.rank), [null, null, null, null]);
  eq(zOut.trend, 'uncertain');
  const fallback = RosterPlan.strategy(unprojected, [unprojected]);
  eq(fallback.mode, null);
  assert.ok(/Insufficient comparable projections|points|ownership/i.test(fallback.reason));
  return { seasons: out.rows.map(r => r.season), ranks: out.rows.map(r => r.rank), trend: out.trend, pickSeason: out.rows[1].picks[0].season, unprojectedRanks: zOut.rows.map(r => r.rank), unprojectedTrend: zOut.trend };
}, ['Outlook reoptimizes current players with calculator age factors only; no future rookies, injuries, trades or probability forecast.', 'Rank uses the supplied league size/slots; missing projections or ages withhold results.', 'Strategy mode requires complete peer projections and ownership evidence.']);

/* 9. Asset lifecycle and investment returns ----------------------------- */
check('asset-lifecycle-investment-returns', 'asset-lifecycle buildLifecycle + investmentLedgerFor (verified/approximate separation, return scopes, conservation identity)', 'Independent two-team lifecycle fixture with one startup-draft trade and an original-own 2028 pick; dated player, trade-date and current quotes; two complete-lifetime player components (A -10%, B +38.89%) and one observed-period-only pick component whose lifetime return is withheld.', () => {
  const T0 = Date.UTC(2025, 0, 15), T1 = Date.UTC(2025, 5, 1), ASOF = Date.UTC(2026, 0, 15);
  const owners = { A: { primary: 'uA', year: 2025, localRosterId: 1, teamName: 'Alpha' }, B: { primary: 'uB', year: 2025, localRosterId: 2, teamName: 'Beta' } };
  const sel = (round, slot, pid, owner, overall) => ({ season: 2025, leagueId: 'L', draftId: 'D', draftKind: 'startup', round, slot, overall, originalHandle: owner, selectingHandle: owner, playerId: pid, playerName: pid, position: 'WR', yearsExp: 1, at: T0, pickedAt: T0, atBasis: 'pick timestamp', draftStart: T0 - 1000, draftLastPicked: T0 });
  const txs = [{ transactionId: 'T1', type: 'trade', status: 'complete', at: T1, rosterIds: ['A', 'B'], rosterCount: 2, multiTeam: false, adds: [{ playerId: 'p2', toHandle: 'A', fromHandle: 'B' }, { playerId: 'p1', toHandle: 'B', fromHandle: 'A' }], drops: [{ playerId: 'p2', fromHandle: 'B' }, { playerId: 'p1', fromHandle: 'A' }], draftPicks: [], waiverBudget: 0, uncertain: false }];
  const lc = {
    schema: 'vault-asset-lifecycle-input-v1', leagueId: 'L', leagueName: 'Lifecycle Fixture', currentSeason: 2025, isSF: false, teamCount: 2, draftRounds: 1, builtAt: ASOF,
    settings: { draft_rounds: 1 }, scoringSettings: {}, slots: ['WR'],
    seasons: [{ leagueId: 'L', season: 2025, owners, finalRosters: { A: ['p2'], B: ['p1'] }, transactions: txs, drafts: [{ draftId: 'D', kind: 'startup', season: 2025, startTime: T0 - 1000, lastPicked: T0 }], selections: [sel(1, 1, 'p1', 'A', 1), sel(1, 2, 'p2', 'B', 2)], evidence: { season: 2025, through: 0, matchups: new Map(), missingWeeks: [], settings: { start_week: 1 }, rosterByOwner: new Map([['A', 1], ['B', 2]]) }, settings: { start_week: 1 }, slots: ['WR'], draftRounds: 1 }],
    drafts: [{ draftId: 'D', kind: 'startup', season: 2025, startTime: T0 - 1000, lastPicked: T0 }],
    selections: [sel(1, 1, 'p1', 'A', 1), sel(1, 2, 'p2', 'B', 2)], excludedDrafts: [], ambiguousDraftKeys: [],
    currentPicks: [{ assetKey: 'pick:2028-1-A', season: 2028, round: 1, originalHandle: 'A', ownerHandle: 'A', value: 333 }],
    currentTeams: [{ handle: 'A', rosterId: 1, teamName: 'Alpha', rosterPlayers: ['p2'] }, { handle: 'B', rosterId: 2, teamName: 'Beta', rosterPlayers: ['p1'] }],
    franchiseNames: { A: 'Alpha', B: 'Beta' },
    playerInfo: { p1: { id: 'p1', name: 'One', position: 'WR', fantasyPos: V.fantasyPos('WR', 'One') }, p2: { id: 'p2', name: 'Two', position: 'WR', fantasyPos: V.fantasyPos('WR', 'Two') } },
    replacementLevels: { WR: 5 }, pricingMeta: { quoteFreshnessDays: 7 },
    playerQuote: (pid, ms) => {
      const arr = pid === 'p1' ? [[T0, 1000], [T1, 1100], [ASOF, 1250]] : pid === 'p2' ? [[T0, 900], [T1, 800], [ASOF, 900]] : [];
      let best = null; for (const [at, value] of arr) if (at <= ms && (!best || at >= best.at)) best = { value, at };
      return best ? { value: best.value, at: best.at, date: new Date(best.at).toISOString().slice(0, 10) } : null;
    },
    pickQuote: (season, round, original, ms) => {
      const value = ms >= ASOF ? 333 : 300;
      return { value, at: ms >= ASOF ? ASOF : T0, date: new Date(ms >= ASOF ? ASOF : T0).toISOString().slice(0, 10) };
    }
  };
  const model = AL.buildLifecycle(lc, { vault: V, asOf: ASOF });
  eq(model.status, 'ok');
  const ledger = AL.investmentLedgerFor(model);
  eq(ledger.status, 'ok');
  eq(ledger.components.length, 3);
  const pickComp = ledger.components.find(c => c.assetKeys?.includes('pick:2028-1-A') || c.roots?.some(r => r.assetKey === 'pick:2028-1-A'));
  const p1Comp = ledger.components.find(c => c.roots?.some(r => r.assetKey === 'player:p1'));
  const p2Comp = ledger.components.find(c => c.roots?.some(r => r.assetKey === 'player:p2'));
  assert.ok(pickComp && p1Comp && p2Comp, 'all three investment components present');
  eq(pickComp.verified, true);
  eq(pickComp.returnScope, 'observed-period');
  eq(pickComp.openingComplete, false);
  eq(pickComp.originalCapitalIntroduced, 333);
  eq(pickComp.observedPeriodNominalReturn, 0);
  eq(pickComp.observedPeriodReturnPct, 0);
  eq(pickComp.lifetimeNominalReturn, null);
  eq(pickComp.lifetimeNominalReturnPct, null);
  eq(pickComp.reconciliation.reconciled, true);
  eq(pickComp.reconciliation.residual, 0);
  eq(pickComp.reconciliation.complete, true);
  eq(pickComp.lifetimeComplete, false);
  eq(p1Comp.verified, true);
  eq(p1Comp.returnScope, 'complete-lifetime');
  eq(p1Comp.originalCapitalIntroduced, 1000);
  eq(p1Comp.observedPeriodNominalReturn, -100);
  eq(p1Comp.observedPeriodReturnPct, -10);
  eq(p1Comp.lifetimeNominalReturn, -100);
  eq(p1Comp.lifetimeNominalReturnPct, -10);
  eq(p1Comp.currentDescendantValue, 900);
  eq(p1Comp.reconciliation.residual, 0);
  eq(p1Comp.lifetimeComplete, true);
  eq(p2Comp.verified, true);
  eq(p2Comp.returnScope, 'complete-lifetime');
  eq(p2Comp.originalCapitalIntroduced, 900);
  eq(p2Comp.observedPeriodNominalReturn, 350);
  close(p2Comp.observedPeriodReturnPct, 38.8889, 1e-4);
  eq(p2Comp.lifetimeNominalReturn, 350);
  eq(p2Comp.currentDescendantValue, 1250);
  eq(p2Comp.reconciliation.residual, 0);
  eq(p2Comp.lifetimeComplete, true);
  eq(model.franchises.A.investmentLedger.verified.componentCount, 2);
  eq(model.franchises.A.investmentLedger.approximate.componentCount, 0);
  eq(model.franchises.A.investmentLedger.verified.terminal.currentDescendantValue.value, 1233);
  eq(model.franchises.A.investmentLedger.verified.observedPeriodNominalReturn.value, -100);
  eq(model.franchises.A.investmentLedger.verified.lifetimeNominalReturn.value, null);
  eq(model.franchises.B.investmentLedger.verified.componentCount, 1);
  eq(model.franchises.B.investmentLedger.verified.terminal.currentDescendantValue.value, 1250);
  eq(model.franchises.B.investmentLedger.verified.observedPeriodNominalReturn.value, 350);
  return { components: ledger.components.length, verified: ledger.components.filter(c => c.verified).length, approximate: ledger.components.filter(c => !c.verified).length, p1LifetimeReturn: p1Comp.lifetimeNominalReturn, p2LifetimeReturn: p2Comp.lifetimeNominalReturn, pickScope: pickComp.returnScope, pickLifetimeWithheld: pickComp.lifetimeNominalReturn === null, pickResidual: pickComp.reconciliation.residual, AVerifiedCurrentValue: model.franchises.A.investmentLedger.verified.terminal.currentDescendantValue.value, AVerifiedLifetimeWithheld: model.franchises.A.investmentLedger.verified.lifetimeNominalReturn.value === null };
}, ['Synthetic lifecycle fixture; approximate components are never added to verified totals.', 'Observed-period return starts at the first dated mark; complete-lifetime return and percentage are withheld when opening evidence is missing.', 'Market marks are not cash proceeds or guaranteed lifetime performance.']);

/* 10. Multi-trade competitive contribution ------------------------------ */
check('multi-trade-competitive-contribution', 'vault-core allocateTradeMarginals exact Shapley (efficiency, symmetry, dummy, interaction)', 'Independent four-trade removal-mask game: T0/T1 either one wins head-to-head (OR), T2 adds 2 points, T0 adds 4, T1 adds 6, T0+T1 synergy 3, T3 dummy. Hand/reference Shapley: T0 head .5 points 5.5; T1 head .5 points 7.5; T2 points 2; T3 zero.', () => {
  const evaluate = mask => {
    const active = 15 ^ mask;
    const a = !!(active & 1), b = !!(active & 2), c = !!(active & 4);
    return { head: (a || b) ? 1 : 0, median: 0, points: 100 + (a ? 4 : 0) + (b ? 6 : 0) + (c ? 2 : 0) + (a && b ? 3 : 0) };
  };
  const permutations = list => list.length <= 1 ? [list.slice()] : list.flatMap((x, i) => permutations(list.filter((_, j) => j !== i)).map(rest => [x, ...rest]));
  const orders = permutations([0, 1, 2, 3]);
  const ref = Array.from({ length: 4 }, () => ({ head: 0, median: 0, points: 0 }));
  for (const order of orders) {
    let mask = 0;
    for (const i of order) {
      const next = mask | (1 << i), a = evaluate(mask), b = evaluate(next);
      for (const k of ['head', 'median', 'points']) ref[i][k] += (a[k] - b[k]) / orders.length;
      mask = next;
    }
  }
  eq(orders.length, 24);
  close(ref[0].head, 0.5, 1e-12); close(ref[1].head, 0.5, 1e-12); close(ref[2].head, 0, 1e-12); close(ref[3].head, 0, 1e-12);
  close(ref[0].points, 5.5, 1e-12); close(ref[1].points, 7.5, 1e-12); close(ref[2].points, 2, 1e-12); close(ref[3].points, 0, 1e-12);
  ref.forEach(x => close(x.median, 0, 1e-12));
  const exact = V.allocateTradeMarginals(4, evaluate, { exactLimit: 4 });
  eq(exact.method, 'exact');
  for (let i = 0; i < 4; i++) for (const k of ['head', 'median', 'points']) close(exact.alloc[i][k], ref[i][k], 1e-12, 'Shapley ' + i + ' ' + k);
  const actual = evaluate(0), without = evaluate(15);
  eq([actual.head - without.head, actual.points - without.points], [1, 15]);
  close(exact.alloc.reduce((n, x) => n + x.head, 0), actual.head - without.head, 1e-12, 'efficiency head');
  close(exact.alloc.reduce((n, x) => n + x.points, 0), actual.points - without.points, 1e-12, 'efficiency points');
  close(exact.alloc[3].head + exact.alloc[3].points, 0, 1e-12, 'dummy trade gets zero');
  const approx = V.allocateTradeMarginals(13, evaluate);
  eq(approx.method, 'balanced-order approximation');
  return { method: exact.method, actual, without, alloc: exact.alloc.map(x => ({ head: x.head, median: x.median, points: x.points })), dummyShare: { head: exact.alloc[3].head, points: exact.alloc[3].points }, n13Method: approx.method };
}, ['Direct reversal, joint portfolio and allocated marginal shares are separate measures and must not be summed together.', 'Synthetic game tests the allocator, not observed manager outcomes; n=13 uses a labeled approximation above the default exact limit 12.']);

/* 11. Hypothetical scenarios and league transitions --------------------- */
check('hypothetical-transitions', 'commissioner-transition emptyState/buildTransition + strategy-engine transitionPlan', 'Independent two-team baseline; dissolve Beta, assign Beta QB to Alpha, void Alpha 2028 first; verify readiness/conservation; then remove assignment and verify not ready.', () => {
  const P = (id, pos, value) => ({ id, name: id, pos, value, ppg: 10, projected: true, age: 25 });
  const base = {
    schema: 'vault-transition-baseline-v1', league: { season: 2026, roster_positions: ['QB', 'BN'], scoring_settings: { rec: 1 } }, slots: ['QB', 'BN'],
    teams: [
      { rosterId: 1, teamName: 'Alpha', ownerId: 'u1', record: { wins: 1, losses: 0, ties: 0, fpts: 100 }, plist: [P('a-qb', 'QB', 3000)], picks: [{ season: 2028, round: 1, original: 1, value: 3000 }, { season: 2028, round: 1, original: 2, value: 2500 }] },
      { rosterId: 2, teamName: 'Beta', ownerId: 'u2', record: { wins: 0, losses: 1, ties: 0, fpts: 80 }, plist: [P('b-qb', 'QB', 2000)], picks: [] }
    ]
  };
  const raw = JSON.stringify(base);
  const state = Object.assign(TR.emptyState(), { dissolve: ['2'] });
  let built = TR.buildTransition(state, base);
  eq(built.dissolvedAssets.map(a => a.key), ['player:b-qb']);
  for (const asset of built.dissolvedAssets) state.assignments[asset.key] = { to: '1', price: '' };
  state.pickTreatment['pick:2028-1-2'] = { mode: 'void' };
  built = TR.buildTransition(state, base);
  eq(built.pickRightsAtRisk.map(r => r.key), ['pick:2028-1-2']);
  const res = Strategy.transitionPlan(built.input);
  eq(JSON.stringify(base), raw, 'baseline not mutated');
  eq(res.schemaVersion, 'vault-league-transition-v2');
  eq(res.status, 'ready-for-hypothetical-execution');
  eq(res.readyForHypotheticalExecution, true);
  eq(res.ok, true);
  eq(res.beforeTeamCount, 2); eq(res.afterTeamCount, 1);
  eq(res.validation.historyPreserved, true);
  eq(res.validation.conservation.playersConserved, true);
  eq(res.validation.conservation.picksConserved, true);
  eq(res.validation.conservation.conserved, true);
  eq(res.validation.conservation.activePlayerCount, 2);
  eq(res.teams.map(t => t.rosterId), [1]);
  eq(res.teams[0].plist.map(p => p.id).sort(), ['a-qb', 'b-qb']);
  eq(res.teams[0].picks.map(p => p._key || p.key || ('pick:' + p.season + '-' + p.round + '-' + p.original)), ['pick:2028-1-1']);
  assert.deepEqual(res.pickActions, [{ pickKey: 'pick:2028-1-2', action: 'explicit-void', fromRosterId: 1 }]);
  eq(res.validation.conservation.activePickCount, 1);
  eq(res.validation.conservation.voidedPickCount, 1);
  eq(res.validation.conservation.expectedPickCount, 2);
  const partialState = Object.assign(TR.emptyState(), { dissolve: ['2'] });
  built = TR.buildTransition(partialState, base);
  partialState.pickTreatment['pick:2028-1-2'] = { mode: 'void' };
  built = TR.buildTransition(partialState, base);
  const partial = Strategy.transitionPlan(built.input);
  eq(partial.structurallyValid, true);
  eq(partial.status, 'assignments-incomplete');
  eq(partial.readyForHypotheticalExecution, false);
  eq(partial.unresolvedAssets.length, 1);
  const missingRule = Object.assign(TR.emptyState(), { dissolve: ['2'] });
  built = TR.buildTransition(missingRule, base);
  for (const asset of built.dissolvedAssets) missingRule.assignments[asset.key] = { to: '1', price: '' };
  built = TR.buildTransition(missingRule, base);
  const rules = Strategy.transitionPlan(built.input);
  eq(rules.status, 'rules-incomplete');
  eq(rules.readyForHypotheticalExecution, false);
  assert.ok(rules.unresolvedFuturePickRights.some(r => r.pickKey === 'pick:2028-1-2'));
  return { readyStatus: res.status, afterTeamCount: res.afterTeamCount, assignmentStatus: partial.status, unresolvedAssets: partial.unresolvedAssets.length, missingRuleStatus: rules.status, voidedPickCount: res.validation.conservation.voidedPickCount };
}, ['Hypothetical planning only; no Sleeper writes and no league settings changed.', 'Dispersal assignments are explicit permissions; missing ownership/rules are never inferred.', 'Does not simulate auction bidding strategy, preference or tie-break behavior.']);

/* Governance: no composite manager grade -------------------------------- */
let governance = null;
try {
  const team = { rosterId: '1', teamName: 'Governance', ownerId: 'u1', ownershipHistory: [{ year: 2026, primary: 'u1' }], plist: [], picks: [] };
  const card = DI.managerScorecard({ teams: [team], allGraded: [], history: [], tradeActivity: [], pendingTrades: [] }, '1');
  const html = DI.renderScorecardHtml(card);
  const prohibitedKeys = Object.keys(card).filter(k => /composite|overallGrade|managerGrade|managerScore$/i.test(k));
  const auditSource = fs.readFileSync(rel('manager-audit.js'), 'utf8');
  eq(prohibitedKeys, []);
  assert.ok(/No composite manager grade/i.test(html));
  assert.ok(/No composite manager grade/.test(auditSource));
  governance = { status: 'passed', cardKeys: Object.keys(card), sectionKeys: card.sections.map(s => s.key), compositeKeys: prohibitedKeys, htmlDisclosure: true, auditTextDisclosure: true };
  console.log('PASS no-composite-manager-grade');
} catch (e) {
  governance = { status: 'failed', error: e && e.stack ? e.stack.split('\n').slice(0, 5).join('\n') : String(e) };
  console.error('FAIL no-composite-manager-grade — ' + (e.message || e));
}

/* Checked-in historical research limits: do not invent unavailable studies. */
const historical = readJson('docs/audit/vault50/historical-research.json');
const blocked = (historical.questions || []).filter(q => /not answerable from checked-in aggregates/i.test(q.status)).map(q => ({ id: q.id, question: q.question, status: q.status, reason: q.reason }));
eq(blocked.map(q => q.id).sort(), ['Q1', 'Q2', 'Q3']);
const lifetime = historical.questions.find(q => q.id === 'Q9');
assert.ok(lifetime && /verified subsets only/i.test(lifetime.status));
const blockedResearch = {
  checkedReceipt: 'docs/audit/vault50/historical-research.json',
  generatedForReceipt: historical.generatedAt || null,
  questions: blocked,
  lifetimeInvestment: { id: 'Q9', question: lifetime.question, status: lifetime.status, reason: lifetime.reason },
  statement: 'Championship roster construction, playoff roster composition and successful rebuilding timelines remain blocked by missing historical roster/lineup snapshots. Lifetime returns remain verified-subset/partial because complete dated openings and private archives are unavailable. No data were invented to fill these gaps.'
};

/* Aggregate output */
const failed = results.filter(r => r.status !== 'passed');
const failedGovernance = governance.status !== 'passed';
const head = (() => { try { return cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return null; } })();
const report = {
  schema: 'vault50-dynasty-support-audit-v1',
  kind: 'independent-hand-fixture-validation',
  generatedAt: new Date().toISOString(),
  branchHead: head,
  scope: 'Independent hand-checkable validation of 11 dynasty decision-support domains plus no-composite-manager-grade governance and checked-in research blocked-question disclosure. Read-only on existing source/data/receipts; no network, private archive, official formula/weight or Vault Values changes.',
  summary: {
    domains: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    confirmedDefects: failed.length + (failedGovernance ? 1 : 0),
    governanceStatus: governance.status,
    blockedResearchQuestions: blocked.map(q => q.id)
  },
  results,
  governance,
  blockedResearch,
  limitations: [
    'All fixtures are small, synthetic and hand-checkable; they validate implemented arithmetic, contracts and disclosures, not population predictive accuracy, causal effects or live-league behavior.',
    'Checked-in aggregates are used only to disclose which historical questions remain unanswerable; no missing roster snapshots, private archives or lifetime returns were fabricated.',
    'UI integration is checked only where a renderer/text disclosure was explicitly exercised; no browser, mobile, screen-reader or visual validation is claimed here.'
  ]
};

const outputDir = rel('docs/audit/vault50');
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, 'dynasty-support.json'), JSON.stringify(report, null, 2) + '\n');
const md = [];
md.push('# Vault 5.0 independent dynasty decision-support validation');
md.push('');
md.push('Generated: ' + report.generatedAt + ' · HEAD `' + (head || 'unknown') + '` · domains: **' + report.summary.passed + '/' + report.summary.domains + ' passed** · confirmed defects: **' + report.summary.confirmedDefects + '**');
md.push('');
md.push('## Scope');
md.push('');
md.push(report.scope);
md.push('');
md.push('| # | Domain | Status | Implemented API | Independent fixture result |');
md.push('|---:|---|---|---|---|');
results.forEach((r, i) => {
  md.push('| ' + (i + 1) + ' | ' + r.domain + ' | ' + (r.status === 'passed' ? 'PASS' : 'FAIL') + ' | `' + r.api + '` | ' + (r.status === 'passed' ? '`' + JSON.stringify(r.result).replace(/\|/g, '\\|').slice(0, 420) + '`' : 'ERROR: ' + String(r.error || '').split('\n')[0].replace(/\|/g, '\\|')) + ' |');
});
md.push('');
md.push('## Governance: no composite manager grade');
md.push('');
md.push('- Status: **' + governance.status + '**. Manager scorecard exposes separate sections (' + (governance.sectionKeys || []).join(', ') + ') and no composite/overall manager grade key. Rendered HTML and `manager-audit.js` both disclose: no composite manager grade.');
md.push('');
md.push('## Blocked historical research (not invented)');
md.push('');
for (const q of blocked) md.push('- **' + q.id + ' — ' + q.question + '**: ' + q.status + '. ' + q.reason);
md.push('- **Q9 — ' + lifetime.question + '**: ' + lifetime.status + '. ' + lifetime.reason);
md.push('');
md.push(blockedResearch.statement);
md.push('');
md.push('## Domain details and limitations');
md.push('');
for (const r of results) {
  md.push('### ' + r.domain + ' (' + r.status + ')');
  md.push('');
  md.push('- API: `' + r.api + '`');
  md.push('- Fixture: ' + r.fixture);
  if (r.status === 'passed') md.push('- Result: `' + JSON.stringify(r.result) + '`');
  else md.push('- Defect: ' + (r.error || '').split('\n')[0]);
  for (const l of r.limitations || []) md.push('- Limitation: ' + l);
  md.push('');
}
md.push('## Audit limitations');
md.push('');
for (const l of report.limitations) md.push('- ' + l);
md.push('');
fs.writeFileSync(path.join(outputDir, 'dynasty-support.md'), md.join('\n') + '\n');

console.log('Dynasty support audit: ' + report.summary.passed + '/' + report.summary.domains + ' domains passed; governance ' + governance.status + '; confirmed defects ' + report.summary.confirmedDefects);
if (failed.length || failedGovernance) process.exit(1);
