#!/usr/bin/env node
'use strict';
/* Vault 5.0 Milestone 7 independent reference checks.
   Manager effectiveness: tenure attribution, inherited roster decomposition,
   multi-season lineup/luck aggregation and draft outcome denominators.
   Reference values are computed by hand from small fixtures, not from the engine. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DI = require('../dynasty-intelligence.js');
const audit = require('../manager-audit.js');
const LI = require('../league-intelligence.js');
let checks = 0;
const ok = (v, m) => { assert.ok(v, m || 'expected truthy'); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const close = (a, b, eps = 1e-9, m = '') => { assert.ok(Number.isFinite(a) && Math.abs(a - b) <= eps, (m || 'close') + ' expected ' + b + ', got ' + a); checks++; };

/* ---- 1. Independent tenure attribution fixture ---- */
const tenureTeam = {
  rosterId: '1', teamName: 'Tenure', ownerId: 'uB',
  ownershipHistory: [
    { year: 2024, primary: 'uA' },
    { year: 2025, primary: null },
    { year: 2026, primary: 'uB' }
  ]
};
const tradeRows = [
  { g: { tx: { transaction_id: 't1', season: '2026', attribution: [{ handle: '1', role: 'primary', managerId: 'uB' }] } } },
  { g: { tx: { transaction_id: 't2', season: '2026', attribution: [] } } },
  { g: { tx: { transaction_id: 't3', season: '2025', attribution: [] } } },
  { g: { tx: { transaction_id: 't4', season: '2024', attribution: [{ handle: '1', role: 'primary', managerId: 'uA' }] } } }
];
const waivers = [
  { type: 'waiver', season: '2026', creator: 'uB', settings: {} },
  { type: 'waiver', season: '2026', creator: 'uC', settings: {} },
  { type: 'free_agent', season: '2026', settings: {} },
  { type: 'waiver', season: '2024', creator: 'uA', settings: {} }
];
const draft = [
  { year: 2026, draftKind: 'rookie', round: 1, covered: 10, starts: 4, points: 40 },
  { year: 2024, draftKind: 'startup', round: 1, covered: 8, starts: 2, points: 12 },
  { year: null, draftKind: 'rookie', round: 2, covered: 6, starts: 1, points: 5 }
];
const te = DI.managerTenureEvidence(tenureTeam, { rosterId: '1', tradeRows, activity: waivers, draftReport: draft });
eq(te.currentTenure.seasons, [2026]);
eq(te.currentTenure.startSeason, 2026);
eq(te.currentTenure.endSeason, 2026);
eq(te.currentTenure.contiguous, true);
eq(te.attribution.trades.franchise, 4);
eq(te.attribution.trades.currentTenureSeason, 2);
eq(te.attribution.trades.currentVerifiedActor, 1);
eq(te.attribution.trades.actorUnconfirmedWithinCurrent, 1);
eq(te.attribution.trades.priorTenure, 1);
eq(te.attribution.trades.vacantOrUnknown, 1);
eq(te.tradeBuckets.map(x => x.bucket), ['currentVerifiedActor', 'currentTenureSeason', 'vacantOrUnknown', 'priorTenure']);
eq(te.attribution.waivers.franchise, 4);
eq(te.attribution.waivers.currentTenureSeason, 3);
eq(te.attribution.waivers.currentVerifiedActor, 1);
eq(te.attribution.waivers.actorUnconfirmedWithinCurrent, 2);
eq(te.attribution.waivers.priorTenure, 1);
eq(te.attribution.draft.franchise, 3);
eq(te.attribution.draft.currentTenureSeason, 1);
eq(te.attribution.draft.priorTenure, 1);
eq(te.attribution.draft.vacantOrUnknown, 1);
/* Commish waiver never counts as an actor-verified personal decision. */
const commish = DI.managerTenureEvidence(tenureTeam, { activity: [{ type: 'waiver', season: 2026, creator: 'uB', settings: { is_commish: true } }], tradeRows: [], draftReport: [] });
eq(commish.attribution.waivers.currentVerifiedActor, 0);
eq(commish.attribution.waivers.actorUnconfirmedWithinCurrent, 1);
/* Non-consecutive same account: older season is not part of the continuous tenure. */
const nonContinuous = DI.managerTenureEvidence({ ownerId: 'uB', ownershipHistory: [{ year: 2024, primary: 'uB' }, { year: 2025, primary: 'uA' }, { year: 2026, primary: 'uB' }] }, { tradeRows: [{ g: { tx: { season: '2024' } } }, { g: { tx: { season: '2026' } } }] });
eq(nonContinuous.currentTenure.seasons, [2026]);
eq(nonContinuous.tradeBuckets.map(x => x.bucket), ['priorTenure', 'currentTenureSeason']);
/* Owner mismatch fails closed. */
const conflict = DI.managerTenureEvidence({ ownerId: 'uZ', ownershipHistory: [{ year: 2026, primary: 'uB' }] }, {});
eq(conflict.currentTenure, null);
eq(conflict.identityConflict, true);

/* ---- 2. Independent inherited roster decomposition ---- */
const dec = DI.inheritedRosterDecomposition({
  startAssets: [{ id: 'a', value: 100 }, { id: 'b', value: 200 }, { id: 'c', value: 300 }],
  currentAssets: [{ id: 'b', value: 250 }, { id: 'c', value: 150 }, { id: 'd', value: 400 }, { id: 'e', value: 50 }]
});
eq(dec.status, 'ok');
eq(dec.startValue, 600); eq(dec.currentValue, 850);
eq(dec.inheritedRetainedStartValue, 500); eq(dec.inheritedRetainedValue, 400);
eq(dec.inheritedHoldingChange, -100); eq(dec.inheritedDepartedValue, 100); eq(dec.inheritedAttrition, -100);
eq(dec.acquiredValue, 450); eq(dec.change, 250); eq(dec.identityResidual, 0);
close(dec.inheritedSharePct, 100 * 400 / 850); close(dec.acquiredSharePct, 100 * 450 / 850);
eq(dec.retainedIds, ['b', 'c']); eq(dec.departedIds, ['a']); eq(dec.acquiredIds, ['d', 'e']);
/* Identity: start + holding + attrition + acquisitions = current, on random-like fixed cases. */
for (const [s, c] of [
  [[{ id: 'x', value: 10 }, { id: 'y', value: 20 }], [{ id: 'y', value: 30 }, { id: 'z', value: 40 }]],
  [[{ id: 'a', value: 0 }], [{ id: 'a', value: 0 }]],
  [[{ id: 'a', value: 5 }], []]
]) {
  const r = DI.inheritedRosterDecomposition({ startAssets: s, currentAssets: c });
  eq(r.status, 'ok');
  close(r.startValue + r.inheritedHoldingChange + r.inheritedAttrition + r.acquiredValue, r.currentValue, 1e-9, 'accounting identity');
  eq(r.identityResidual, 0);
}
/* Missing price withholds totals; never zero-substituted. */
const incomplete = DI.inheritedRosterDecomposition({ startAssets: [{ id: 'a', value: 100 }], currentAssets: [{ id: 'a', value: null }] });
eq(incomplete.status, 'incomplete'); eq(incomplete.currentValue, null); eq(incomplete.inheritedSharePct, null);
eq(incomplete.missingCurrentIds, ['a']);
eq(DI.inheritedRosterDecomposition({ startAssets: [{ id: 'a', value: null }], currentAssets: [] }).missingStartIds, ['a']);
eq(DI.inheritedRosterDecomposition({ startAssets: [{ id: 'a', value: 1 }, { id: 'a', value: 2 }], currentAssets: [] }).status, 'invalid');
eq(DI.inheritedRosterDecomposition({}).status, 'unavailable');

/* ---- 3. Tenure baseline from dated verified snapshots ---- */
const priceDates = {
  'p1@2025-09-11': 100, 'p2@2025-09-11': 200,
  'p2@2026-09-10': 250, 'p3@2026-09-10': 400
};
const histState = {
  leagueId: 'L1',
  history: [
    { leagueId: 'L25', season: 2025, sourceRevision: 'r1', weeks: 1, completeWeeks: [], transactions: [], rosterSnapshots: [{ week: 1, rosters: { 4: ['p1', 'p2'], 3: ['p9'] } }], franchiseMap: { 4: '1', 3: '2' }, weekEndDates: { 1: '2025-09-11' } },
    { leagueId: 'L26', season: 2026, sourceRevision: 'r2', weeks: 1, completeWeeks: [], transactions: [], rosterSnapshots: [{ week: 1, rosters: { 1: ['p2', 'p3'], 2: ['p1'] } }], franchiseMap: { 1: '1', 2: '2' }, weekEndDates: { 1: '2026-09-10' } }
  ],
  historyPricer: { playerValue: (pid, date) => priceDates[pid + '@' + date] ?? null }
};
const tenure2025 = { seasons: [2025, 2026], startSeason: 2025, endSeason: 2026, primary: 'uB', contiguous: true };
const base = DI.tenureRosterBaseline(histState, '1', tenure2025);
eq(base.status, 'ok');
eq(base.baselineSeason, 2025); eq(base.baselineWeek, 1); eq(base.latestSeason, 2026); eq(base.latestWeek, 1);
eq(base.baselineAligned, true);
eq(base.startValue, 300); eq(base.currentValue, 650);
eq(base.retainedIds, ['p2']); eq(base.departedIds, ['p1']); eq(base.acquiredIds, ['p3']);
eq(base.inheritedHoldingChange, 50); eq(base.inheritedAttrition, -100); eq(base.acquiredValue, 400);
eq(base.change, 350); eq(base.identityResidual, 0);
close(base.inheritedSharePct, 100 * 250 / 650);
/* History starting after the tenure start season is flagged, not silently aligned. */
const lateBase = DI.tenureRosterBaseline(histState, '1', { seasons: [2024, 2025, 2026], startSeason: 2024, endSeason: 2026, primary: 'uB', contiguous: true });
eq(lateBase.status, 'ok'); eq(lateBase.baselineAligned, false);
ok(lateBase.alignmentNote.includes('History begins after'));
/* No continuous tenure / no history -> unavailable rather than zero-filled. */
eq(DI.tenureRosterBaseline(histState, '1', null).status, 'unavailable');
eq(DI.tenureRosterBaseline({}, '1', tenure2025).status, 'unavailable');

/* ---- 4. Multi-season lineup and luck aggregation ---- */
const seasons = [
  { season: 2026, complete: true, actualWins: 9, expectedWins: 8.5, luck: 0.5, lineup: { status: 'known', weeks: 14, started: 1400, optimal: 1500, benchUsable: 100, efficiencyPct: 1400 / 1500 * 100 } },
  { season: 2025, complete: false, actualWins: 6, expectedWins: 7, luck: -1, lineup: { status: 'partial', weeks: 14, started: 1200, optimal: 1400, benchUsable: 200, efficiencyPct: 1200 / 1400 * 100 } }
];
const lineupAll = DI.lineupSeasonAggregate(seasons);
eq(lineupAll.seasons, 2); eq(lineupAll.weeks, 28); eq(lineupAll.started, 2600); eq(lineupAll.optimal, 2900);
eq(lineupAll.benchUsable, 300); close(lineupAll.efficiencyPct, 100 * 2600 / 2900);
eq(lineupAll.partialSeasons, 1); eq(lineupAll.status, 'partial'); eq(lineupAll.seasonYears, [2025, 2026]);
const lineupCurrent = DI.lineupSeasonAggregate(seasons.slice(0, 1));
eq(lineupCurrent.efficiencyPct, 1400 / 1500 * 100);
eq(lineupCurrent.status, 'observed'); eq(lineupCurrent.partialSeasons, 0);
const badLineup = DI.lineupSeasonAggregate([{ season: 2026, lineup: { status: 'partial', weeks: 2, started: 100, optimal: 110, benchUsable: 10 } }, { season: 2025, lineup: { status: 'known', weeks: 2, started: 80, optimal: 100, benchUsable: null } }]);
eq(badLineup.efficiencyPct, 180 / 210 * 100);
eq(badLineup.benchUsable, null, 'one missing bench value withholds the additive bench total');
eq(badLineup.status, 'partial');
const luckAll = DI.luckSeasonAggregate(seasons);
eq(luckAll.seasons, 2);
close(luckAll.meanLuck, -0.25); eq(luckAll.minLuck, -1); eq(luckAll.maxLuck, 0.5);
close(luckAll.meanActualWins, 7.5); close(luckAll.meanExpectedWins, 7.75);
eq(luckAll.status, 'partial');
eq(DI.luckSeasonAggregate(seasons.slice(0, 1)).meanLuck, 0.5);
eq(DI.lineupSeasonAggregate([]).status, 'unavailable');
eq(DI.luckSeasonAggregate([{ seasons: 1 }]).meanLuck, null);

/* ---- 5. Draft outcome denominators (existing draftReport schema) ---- */
const draftRows = [
  { year: 2026, draftKind: 'startup', round: 1, covered: 10, starts: 4, points: 40 },
  { year: 2026, draftKind: 'rookie', round: 1, covered: 6, starts: 2, points: 18 },
  { year: 2025, draftKind: 'rookie', round: 2, covered: 4, starts: 0, points: 0 },
  { year: 2025, draftKind: 'rookie', round: 2, covered: null, starts: null, points: null },
  { year: 2025, round: 3, covered: 5, starts: 1, points: null }
];
const ds = DI.draftOutcomeSummary(draftRows);
eq(ds.rows, 5);
eq(ds.all.coveredRows, 4); eq(ds.all.startRows, 4); eq(ds.all.pointRows, 3);
eq(ds.all.coveredWeeks, 25); eq(ds.all.starts, 7);
close(ds.all.starterRatePct, 100 * 7 / 25);
eq(ds.all.starterPointsTotal, 58);
close(ds.all.pointsPerStart, 58 / 6);
eq(ds.all.rowsMissingCoverage, 1); eq(ds.all.rowsMissingStarts, 1); eq(ds.all.rowsMissingPoints, 2);
eq(ds.startup.rows, 1); close(ds.startup.starterRatePct, 40); close(ds.startup.pointsPerStart, 10);
eq(ds.rookie.rows, 3); eq(ds.rookie.coveredWeeks, 10); eq(ds.rookie.starts, 2);
close(ds.rookie.starterRatePct, 20); close(ds.rookie.pointsPerStart, 18 / 2);
eq(ds.rookie.rowsMissingCoverage, 1);
eq(ds.unspecified.rows, 1); close(ds.unspecified.starterRatePct, 20); eq(ds.unspecified.pointsPerStart, null);
eq(ds.all.rounds.map(r => r.round), [1, 2, 3]);
eq(ds.all.rounds[0].rows, 2); close(ds.all.rounds[0].starterRatePct, 100 * 6 / 16);
eq(ds.all.rounds[1].rows, 2); close(ds.all.rounds[1].starterRatePct, 0);
eq(ds.all.rounds[2].rows, 1); close(ds.all.rounds[2].starterRatePct, 20);
/* Incomplete pair withholds starter rate instead of using partial denominator. */
const partialDraft = DI.draftOutcomeSummary([{ draftKind: 'rookie', covered: 10, starts: null, points: null }]);
eq(partialDraft.all.coveredWeeks, 10); eq(partialDraft.all.starts, null); eq(partialDraft.all.starterRatePct, null);

/* ---- 6. Scorecard integration: current tenure vs franchise, inherited value ---- */
const CREATED = Date.parse('2026-01-12T00:00:00Z');
const BASE_AT = Date.parse('2026-01-10T00:00:00Z');
const mark = (id, value, prior, h30) => ({ id, base: { value, date: '2026-01-10', at: BASE_AT }, prior30: prior, priorDate: '2025-12-11', range: { low: value * 0.6, high: value * 1.4, position: 50 }, horizons: [{ days: 30, mature: true, value: { value: h30, date: '2026-02-09', at: Date.parse('2026-02-09T00:00:00Z') }, change: 100 * (h30 / value - 1) }] });
function mkGrade(over = {}) {
  const txSeason = over.season || '2026';
  return {
    created: CREATED, valuedAt: 'trade', anyMissingValue: false, fairness: { overallPct: 10 }, signedPctDiff: 10,
    tx: { transaction_id: over.id || 't1', season: txSeason, week: 2, status: 'complete', created: CREATED, _rosterReplay: { status: 'replayed', rosterCountsBefore: [2, 2] }, draft_picks: [], attribution: over.attribution || [{ handle: '1', role: 'primary', managerId: 'uB' }] },
    teamA: { rosterId: '1', teamName: 'Tenure' }, teamB: { rosterId: '2', teamName: 'Partner' },
    toA: [{ type: 'player', id: 'pA', name: 'Player A', value: 1000 }], toB: [{ type: 'player', id: 'pB', name: 'Player B', value: 900 }],
    marketTiming: { A: [mark('pA', 1000, 10, 1200)], B: [mark('pB', 900, -20, 810)] }, pickTiming: { A: [], B: [] },
    marketReturn: { A: { then: 1000, now: 1300, change: 300, edgeNow: 100, swing: 40 }, B: { then: 900, now: 700, change: -200, edgeNow: -100, swing: -40 } },
    assetLineage: { A: { roots: [{ asset: 'player:pA', name: 'Player A', status: 'no-recorded-exit', children: [] }] }, B: { roots: [{ asset: 'player:pB', name: 'Player B', status: 'no-recorded-exit', children: [] }] } },
    historicalEvidence: { replay: 'replayed' },
    realizedImprovement: { A: { deltaPpg: 2.5, weeks: 6, totalDelta: 15 }, B: { deltaPpg: -1, weeks: 6, totalDelta: -6 } },
    _observedImprovement: { A: { ppgDelta: 2 }, B: { ppgDelta: -0.5 } },
    strategicUsage: { A: [{ id: 'pA', usage: [{ season: 2026, week: 1, started: true, points: 12.5 }] }], B: [] },
    competitiveContext: null
  };
}
const scoreTeam = {
  rosterId: '1', teamName: 'Tenure <Team>', ownerId: 'uB',
  plist: [{ id: 'p2', name: 'Kept', pos: 'WR', value: 250, ppg: 10, projected: true }, { id: 'p3', name: 'Added', pos: 'RB', value: 400, ppg: 9, projected: true }],
  rosterPlayers: ['p2', 'p3'], lineup: [{ id: 'p2', pos: 'WR', ppg: 10 }, { id: 'p3', pos: 'RB', ppg: 9 }], picks: [],
  qb: 0, rb: 1, wr: 1, te: 0, total: 650,
  draftReport: draftRows,
  ownershipHistory: [{ year: 2024, primary: 'uA' }, { year: 2025, primary: 'uA' }, { year: 2026, primary: 'uB' }]
};
const curRows = [
  mkGrade({ id: 't-current' }),
  mkGrade({ id: 't-prior', season: '2025', attribution: [{ handle: '1', role: 'primary', managerId: 'uA' }] })
];
const scoreState = {
  allGraded: [curRows[0], curRows[1]],
  teams: [scoreTeam],
  tradeActivity: [
    { transaction_id: 'w-current', type: 'waiver', season: '2026', status: 'complete', roster_ids: ['1'], creator: 'uB', adds: { p3: '1' }, drops: {}, settings: { waiver_bid: 25 } },
    { transaction_id: 'w-prior', type: 'waiver', season: '2025', status: 'complete', roster_ids: ['1'], creator: 'uA', adds: { p9: '1' }, drops: {}, settings: { waiver_bid: 50 } }
  ],
  pendingTrades: [],
  history: [{ leagueId: 'L26', season: 2026, sourceRevision: 'r2', weeks: 2, completeWeeks: [], transactions: [], rosterSnapshots: [{ week: 1, rosters: { 1: ['p1', 'p2'], 2: ['p3'] } }, { week: 2, rosters: { 1: ['p2', 'p3'], 2: ['p1'] } }], franchiseMap: { 1: '1', 2: '2' }, weekEndDates: { 1: '2026-09-10', 2: '2026-09-17' } }],
  historyPricer: { playerValue: (pid, date) => ({ 'p1@2026-09-10': 100, 'p1@2026-09-17': 110, 'p2@2026-09-10': 200, 'p2@2026-09-17': 250, 'p3@2026-09-10': 300, 'p3@2026-09-17': 400 })[pid + '@' + date] ?? null },
  seasonMetricsByFranchise: new Map([['1', seasons.map(s => ({
    season: s.season, complete: s.complete, record: { w: 9, l: 4, t: 0 }, h2h: { w: 8, l: 5, t: 0 }, med: s.season === 2026 ? { w: 1, l: 0, t: 0 } : { w: 0, l: 0, t: 0 },
    allPlay: { w: 80, l: 30, t: 0 }, format: { median: true, teamCount: 12 }, weeksCovered: 14,
    actualWins: s.actualWins, expectedWins: s.expectedWins, luck: s.luck, luckSd: 1, lineup: s.lineup, replacement: { status: 'unavailable' }
  }))]])
};
const card = DI.managerScorecard(scoreState, '1');
eq(card.schema, 'vault-dynasty-report-card-v2');
eq(card.tenure.schema, 'vault-manager-tenure-v1');
eq(card.tenure.status, 'available');
eq(card.tenure.currentTenure.seasons, [2026]);
eq(card.tenure.attribution.trades.franchise, 2);
eq(card.tenure.attribution.trades.currentTenureSeason, 1);
eq(card.tenure.attribution.trades.currentVerifiedActor, 1);
eq(card.tenure.attribution.trades.priorTenure, 1);
eq(card.tenure.attribution.waivers.currentVerifiedActor, 1);
eq(card.tenure.attribution.waivers.priorTenure, 1);
eq(card.tenure.measures.trades.total, 1);
eq(card.tenure.measures.trades.actorVerified, 1);
eq(card.tenure.measures.trades.meanAtTradeEdge, 100);
close(card.tenure.measures.trades.meanRelativeSwing, 40);
eq(card.tenure.measures.waivers.transactions, 1);
eq(card.tenure.measures.waivers.recordedFaab, 25);
eq(card.tenure.measures.waivers.addsStillOnRoster, 1);
eq(card.tenure.measures.waivers.addsCurrentlyStarting, 1);
eq(card.tenure.measures.draft.rows, 2);
eq(card.tenure.measures.lineup.seasons, 1);
close(card.tenure.measures.lineup.efficiencyPct, 100 * 1400 / 1500);
eq(card.tenure.measures.luck.meanLuck, 0.5);
eq(card.tenure.franchise.lineup.seasons, 2);
close(card.tenure.franchise.lineup.efficiencyPct, 100 * 2600 / 2900);
close(card.tenure.franchise.luck.meanLuck, -0.25);
eq(card.tenure.franchise.draft.rows, 5);
eq(card.tenure.inheritedRoster.status, 'ok');
eq(card.tenure.inheritedRoster.startValue, 300);
eq(card.tenure.inheritedRoster.currentValue, 650);
eq(card.tenure.inheritedRoster.identityResidual, 0);
close(card.tenure.inheritedRoster.inheritedSharePct, 100 * 250 / 650);
const sec = k => card.sections.find(s => s.key === k);
eq(sec('franchise').measures.find(m => m.label === 'Current primary tenure seasons').value, '1');
ok(sec('franchise').measures.find(m => m.label === 'Trades in current primary tenure').value.includes('1 tenure-season · 1 actor-verified'));
ok(sec('renewal').measures.find(m => m.label === 'Inherited vs acquired current value').value.includes('Inherited 250 (38.5%)'));
ok(sec('draft').measures.find(m => m.label === 'Startup / rookie report rows').value === '1 / 3');
ok(sec('draft').measures.find(m => m.label === 'Starter share of covered draft player-weeks').value === '28.0%');
ok(sec('lineup').measures.find(m => m.label === 'Pooled lineup efficiency, observed seasons').value === '89.7%');
ok(sec('lineup').measures.find(m => m.label === 'Current-tenure lineup efficiency').value === '93.3%');
ok(sec('luck').measures.find(m => m.label === 'Current-tenure mean schedule luck').value === '+0.50');
ok(card.highlights.some(h => h.key === 'tenure' && h.text.includes('1 actor-verified')));
/* Existing measures/keys preserved. */
eq(card.sections.map(s => s.key), ['trading', 'timing', 'preservation', 'production', 'draft', 'waivers', 'renewal', 'roster', 'lineup', 'depth', 'competition', 'playoffs', 'luck', 'franchise', 'evidence']);
ok(!JSON.stringify(card).includes('NaN'));
ok(!JSON.stringify(card).includes('undefined'));
const html = DI.renderScorecardHtml(card);
ok(html.includes('data-manager-tenure="1"'));
ok(html.includes('Current manager tenure · separate measures, no composite grade'));
ok(html.includes('Inherited 250 (38.5%)'));
ok(html.includes('actor-verified'));
ok(html.includes('Tenure &lt;Team&gt;'));
ok(!html.includes('undefined') && !html.includes('NaN'));
/* Risk of overstating personal credit: tenure-season trade without attribution is not actor-verified. */
const noActorCard = DI.managerScorecard({ ...scoreState, allGraded: [mkGrade({ id: 't-na', attribution: [] })] }, '1');
eq(noActorCard.tenure.measures.trades.total, 1);
eq(noActorCard.tenure.measures.trades.actorVerified, 0);
eq(noActorCard.tenure.attribution.trades.actorUnconfirmedWithinCurrent, 1);
/* Vacant/missing tenure remains explicit, not a zero-filled current tenure. */
const vacantCard = DI.managerScorecard({ ...scoreState, teams: [{ ...scoreTeam, ownershipHistory: [{ year: 2026, primary: null }] }], history: [] }, '1');
eq(vacantCard.tenure.status, 'unavailable');
eq(vacantCard.tenure.measures, null);
ok(vacantCard.tenure.reason.includes('No continuous current primary tenure'));
ok(DI.renderScorecardHtml(vacantCard).includes('data-manager-tenure="1"'));
/* Owner identity conflict fails closed. */
const conflictCard = DI.managerScorecard({ ...scoreState, teams: [{ ...scoreTeam, ownerId: 'uZ' }] }, '1');
eq(conflictCard.tenure.status, 'unavailable');
eq(conflictCard.tenure.identityConflict, true);

/* ---- 7. Text audit export uses the same tenure scope ---- */
const whole1026 = tenantSummary();
function tenantSummary() {
  return [
    { id: 'a', year: 2026, g: { tx: { season: '2026', attribution: [{ handle: '1', role: 'primary', managerId: 'uB' }] } } },
    { id: 'b', year: 2026, g: { tx: { season: '2026', attribution: [] } } },
    { id: 'c', year: 2024, g: { tx: { season: '2024' } } },
    { id: 'd', year: 2025, g: { tx: { season: '2025' } } },
    { id: 'e', year: null, g: { tx: {} } }
  ];
}
const auditLines = audit.tenureSummary(tenureTeam, '1', { rows: whole1026 });
ok(auditLines.some(l => l.includes('Current primary tenure seasons: 1 (2026–2026)')));
ok(auditLines.some(l => l.includes('tenure-season trades 2 (1 actor-verified); prior-tenure 1; vacant/unknown-season 2')));
ok(auditLines.some(l => l.includes('No composite manager grade')));
const auditVacant = audit.tenureSummary({ ownerId: 'uB', ownershipHistory: [{ year: 2026, primary: null }] }, '1', { rows: [] });
ok(auditVacant.some(l => l.includes('Current primary tenure: unavailable')));
const auditConflict = audit.tenureSummary({ ownerId: 'uX', ownershipHistory: [{ year: 2026, primary: 'uB' }] }, '1', { rows: [] });
ok(auditConflict.some(l => l.includes('team ownerId differs')));

/* ---- 8. Parity: draft outcome helper matches direct sums on hand fixture ---- */
eq(ds.all.starterPointsTotal, 40 + 18 + 0);
ok(LI && typeof LI.draftSelectionAnalysis === 'function', 'draft selection engine present for Milestone 8');
const receipt = {
  generatedAt: new Date().toISOString(),
  modelVersion: 1,
  checks,
  reference: {
    tenureSeasons: te.currentTenure.seasons,
    tradeBuckets: te.attribution.trades,
    waiverBuckets: te.attribution.waivers,
    inheritedDecomposition: { start: dec.startValue, current: dec.currentValue, retained: dec.inheritedRetainedValue, holding: dec.inheritedHoldingChange, attrition: dec.inheritedAttrition, acquired: dec.acquiredValue, residual: dec.identityResidual },
    baselineSnapshots: { start: base.baselineSeason + '-' + base.baselineWeek, latest: base.latestSeason + '-' + base.latestWeek, aligned: base.baselineAligned, inheritedSharePct: base.inheritedSharePct },
    multiSeasonLineup: { seasons: lineupAll.seasons, weeks: lineupAll.weeks, efficiencyPct: lineupAll.efficiencyPct },
    multiSeasonLuck: { seasons: luckAll.seasons, meanLuck: luckAll.meanLuck },
    draftOutcomes: { overall: ds.all, startup: ds.startup.rows, rookie: ds.rookie.rows, unspecified: ds.unspecified.rows }
  },
  limitations: [
    'Fixture evidence is synthetic; no real-league/browser validation ran.',
    'Tenure-season attribution uses ownershipHistory season scope; personal actor credit requires supported existing attribution evidence.',
    'Inherited roster decomposition uses verified dated snapshots only and combines market movement with roster moves.'
  ]
};
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/manager-effectiveness.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log('PASS Vault 5.0 manager effectiveness checks (' + checks + ' assertions); wrote docs/audit/vault50/manager-effectiveness.json');
