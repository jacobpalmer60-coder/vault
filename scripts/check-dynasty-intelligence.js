#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DI = require('../dynasty-intelligence.js');
const OUT = require('../trade-outcomes.js');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
let checks = 0;
const close = (a, b, eps = 1e-6, msg = '') => { assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps, (msg || '') + ` expected ${b}, got ${a}`); checks++; };
const ok = (v, msg = '') => { assert.ok(v, msg); checks++; };
const eq = (a, b, msg = '') => { assert.deepEqual(a, b, msg); checks++; };

/* ---- Shared production-schema grade fixture ---- */
const CREATED = Date.parse('2026-01-12T00:00:00Z');
const BASE_AT = Date.parse('2026-01-10T00:00:00Z');
const baseMark = (id, value, prior30, rangePos, h30) => ({
  id, base: { value, date: '2026-01-10', at: BASE_AT },
  prior30, priorDate: '2025-12-11', range: { low: value * 0.6, high: value * 1.4, position: rangePos },
  horizons: [{ days: 30, mature: true, value: { value: h30, date: '2026-02-09', at: Date.parse('2026-02-09T00:00:00Z') }, change: 100 * (h30 / value - 1) }]
});
const A_PLAYER = { type: 'player', id: 'pA', name: 'Player Alpha', value: 1000 };
const B_PLAYER = { type: 'player', id: 'pB', name: 'Player Beta', value: 900 };
const A_PICK = { type: 'pick', id: '2027-2-2', name: '2027 R2 pick (roster 2)', value: 500, season: 2027, round: 2, original: 2 };
const B_PICK = { type: 'pick', id: '2027-3-1', name: '2027 R3 pick (roster 1)', value: 300, season: 2027, round: 3, original: 1 };
function mkGrade(over = {}) {
  const extra = over.g || {};
  const grade = {
    created: CREATED, valuedAt: 'trade', anyMissingValue: false,
    fairness: { overallPct: 10.5263 }, signedPctDiff: 10.5263,
    tx: {
      transaction_id: over.id || 't1', season: '2026', week: 2, status: 'complete', created: CREATED,
      _rosterReplay: { status: 'replayed', rosterCountsBefore: [2, 2] }, draft_picks: [],
      ...(over.tx || {})
    },
    teamA: { rosterId: '1', teamName: 'Alpha' }, teamB: { rosterId: '2', teamName: 'Beta' },
    toA: [A_PLAYER], toB: [B_PLAYER],
    marketTiming: {
      A: [baseMark('pA', 1000, 10, 10, 1200)],
      B: [baseMark('pB', 900, -20, 90, 810)]
    },
    pickTiming: { A: [], B: [] },
    marketReturn: {
      A: { then: 1000, now: 1300, change: 300, edgeNow: 100, swing: 40 },
      B: { then: 900, now: 700, change: -200, edgeNow: -100, swing: -40 }
    },
    assetLineage: {
      A: { roots: [{ asset: 'player:pA', name: 'Player Alpha', status: 'no-recorded-exit', children: [] }] },
      B: { roots: [{ asset: 'player:pB', name: 'Player Beta', status: 'no-recorded-exit', children: [] }] }
    },
    historicalEvidence: { replay: 'replayed' },
    realizedImprovement: { A: { deltaPpg: 2.5, weeks: 6, totalDelta: 15 }, B: { deltaPpg: -1.0, weeks: 6, totalDelta: -6 } },
    _observedImprovement: { A: { ppgDelta: 2.0 }, B: { ppgDelta: -0.5 } },
    competitiveContext: { A: { season: '2026', title: 'champion', bracket: 'First-round bye', finalPlace: 1 }, B: { season: '2026', title: 'not champion', bracket: 'First round', finalPlace: 3 } },
    allocatedOutcome: { A: { regular: { weeks: 4, head: 1.2, median: 0.8 }, playoff: { weeks: 1, head: 0.5 } }, B: { regular: { weeks: 4, head: -1.2, median: -0.8 }, playoff: { weeks: 1, head: -0.5 } } },
    gameLedger: {
      A: { weekly: [{ year: 2026, week: 1, kind: 'head-to-head', phase: 'regular', actual: 1, without: 0 }] },
      B: { weekly: [{ year: 2026, week: 1, kind: 'head-to-head', phase: 'regular', actual: 0, without: 1 }] }
    },
    strategicUsage: {
      A: [{ id: 'pA', usage: [{ season: 2026, week: 1, started: true, points: 12.5 }, { season: 2026, week: 2, started: false, points: 4.5 }] }],
      B: [{ id: 'pB', usage: [{ season: 2026, week: 1, started: false, points: 3 }, { season: 2026, week: 2, started: false, points: 2 }] }]
    },
    ...extra
  };
  return grade;
}

/* ---- 1. Evidence tiers require verified, complete evidence ---- */
let g = mkGrade();
eq(DI.evidenceTier(g).tier, 'A');
eq(DI.evidenceTier(g).marketVerified, true); eq(DI.evidenceTier(g).rosterVerified, true); eq(DI.evidenceTier(g).titleResult, true);
eq(DI.evidenceTier({ ...g, competitiveContext: null }).tier, 'B');
eq(DI.evidenceTier({ ...g, competitiveContext: { A: { title: 'champion' }, B: { title: 'not champion' } } }).tier, 'A');
eq(DI.evidenceTier({ ...g, competitiveContext: { A: { title: 'champion' }, B: {} } }).tier, 'B');
eq(DI.evidenceTier(mkGrade({ g: { competitiveContext: {} } })).tier, 'B', 'empty title object is not a verified title result, market+roster stay verified');
eq(DI.evidenceTier(mkGrade({ tx: { _rosterReplay: 1 } })).tier, 'C', 'malformed replay evidence is not roster-verified');
eq(DI.evidenceTier({ ...g, tx: { ...g.tx, _rosterReplay: { status: 'partial', rosterCountsBefore: [2, 2] } } }).tier, 'C', 'partial replay cannot be roster-verified');
ok(DI.evidenceTier({ ...g, tx: { ...g.tx, _rosterReplay: { status: 'partial', rosterCountsBefore: [2, 2] } } }).reasons.some(r => r.includes('not complete')));
eq(DI.evidenceTier({ ...g, tx: { ...g.tx, _rosterReplay: { status: 'replayed' } } }).tier, 'C', 'missing replay counts cannot be verified');
eq(DI.evidenceTier({ ...g, historicalEvidence: {} }).tier, 'C', 'empty historical evidence object cannot qualify');
eq(DI.evidenceTier({ ...g, historicalEvidence: null }).tier, 'C', 'null historical evidence cannot qualify');
eq(DI.evidenceTier({ ...g, historicalEvidence: { replay: 'replayed', reason: 'estimate-error' } }).tier, 'C');
eq(DI.evidenceTier({ ...g, historicalEvidence: { replay: 'partial' }, tx: { ...g.tx, _rosterReplay: undefined } }).tier, 'C');
eq(DI.evidenceTier({ ...g, tx: { ...g.tx, draft_picks: [{ season: 2027, round: 2, roster_id: 2, owner_id: 1 }] } }).tier, 'C', 'pick custody must be complete');
eq(DI.evidenceTier({ ...g, valuedAt: 'today' }).tier, 'D');
eq(DI.evidenceTier({ ...g, anyMissingValue: true }).tier, 'D');
eq(DI.evidenceTier({ ...g, signedPctDiff: null }).tier, 'D', 'missing trade-date gap fails market');
eq(DI.evidenceTier({ ...g, created: null }).tier, 'D', 'missing trade date fails market');
eq(DI.evidenceTier({ ...g, marketTiming: { A: [], B: g.marketTiming.B } }).tier, 'D', 'missing player quote fails market');
const stale = mkGrade(); stale.marketTiming.A = [{ ...stale.marketTiming.A[0], base: { value: 1000, date: '2026-01-01', at: Date.parse('2026-01-01T00:00:00Z') } }];
eq(DI.evidenceTier(stale).tier, 'D', 'stale quote fails market');
const noDate = mkGrade(); noDate.marketTiming.A = [{ ...noDate.marketTiming.A[0], base: { value: 1000, at: BASE_AT } }];
eq(DI.evidenceTier(noDate).tier, 'D', 'undated quote fails market');
const mixedDates = mkGrade(); mixedDates.marketTiming.B = [{ ...mixedDates.marketTiming.B[0], base: { value: 900, date: '2026-01-11', at: Date.parse('2026-01-11T00:00:00Z') } }];
eq(DI.evidenceTier(mixedDates).tier, 'D', 'mixed package quote dates fail market');
const wrongValue = mkGrade(); wrongValue.marketTiming.A = [{ ...wrongValue.marketTiming.A[0], base: { value: 999, date: '2026-01-10', at: BASE_AT } }];
eq(DI.evidenceTier(wrongValue).tier, 'D', 'recorded value must equal dated quote');
const custody = mkGrade(); custody.assetLineage.A.roots[0].custodyGap = { expected: '1', week: 1, observed: '2' };
eq(DI.evidenceTier(custody).tier, 'C', 'disputed custody cannot be roster-verified');
eq(DI.evidenceTier({ ...g, assetLineage: { A: { partial: true, roots: [] }, B: g.assetLineage.B } }).tier, 'C');
eq(DI.evidenceTier({ ...g, assetLineage: { A: { roots: [{ asset: 'player:pA', status: 'uncertain-transfer', children: [] }] }, B: g.assetLineage.B } }).tier, 'C');
/* Championship alone never makes market or roster evidence verified. */
const championOnly = mkGrade({ g: { valuedAt: 'today', anyMissingValue: true } });
eq(DI.evidenceTier(championOnly).tier, 'D');
ok(DI.evidenceTier(null).reasons.length > 0, 'D must explain missing evidence');
/* Picks require dated same-date marks matching season-round-original. */
const gp = mkGrade({ id: 'tp', g: { toA: [A_PLAYER, B_PICK], toB: [B_PLAYER, A_PICK], competitiveContext: null, marketTiming: { A: [baseMark('pA', 1000, 10, 10, 1200)], B: [baseMark('pB', 900, -20, 90, 810)] }, pickTiming: { A: [{ id: '2027-3-1', base: { value: 300, date: '2026-01-10', at: BASE_AT }, prior30: 0, priorDate: '2025-12-11', range: { low: 200, high: 400, position: 50 }, horizons: [{ days: 30, mature: true, value: { value: 330, date: '2026-02-09', at: Date.parse('2026-02-09T00:00:00Z') }, change: 10 }] }], B: [{ id: '2027-2-2', base: { value: 500, date: '2026-01-10', at: BASE_AT }, prior30: 0, priorDate: '2025-12-11', range: { low: 300, high: 600, position: 50 }, horizons: [{ days: 30, mature: true, value: { value: 550, date: '2026-02-09', at: Date.parse('2026-02-09T00:00:00Z') }, change: 10 }] }] } } });
eq(DI.evidenceTier(gp).tier, 'B', 'pick fixture has no complete title but is fully verified market+roster');
eq(DI.evidenceTier({ ...gp, pickTiming: { A: gp.pickTiming.A, B: [] } }).tier, 'D', 'missing pick quote fails market');
eq(DI.evidenceTier({ ...gp, pickTiming: { A: [{ ...gp.pickTiming.A[0], id: '2027-3-2' }], B: gp.pickTiming.B } }).tier, 'D', 'pick quote id must match season-round-original');
ok(gp.allocatedOutcome && gp.marketReturn, 'fixture base');

/* ---- 2. Reconstruction: timing, completeness, conflicts, disputes ---- */
const tx1 = { transaction_id: 'tx1', status: 'complete', type: 'trade', week: 1, created: 1000, adds: { p3: 1, p1: 2 }, drops: { p1: 1, p3: 2 }, draft_picks: [{ season: 2027, round: 2, roster_id: 2, previous_owner_id: 2, owner_id: 1 }] };
const endRecon = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1', 'p2'], 2: ['p3', 'p4'] }, completeWeeks: [1], transactions: [tx1],
  rosterSnapshots: [{ week: 1, rosters: { 1: ['p2', 'p3'], 2: ['p1', 'p4'] } }]
});
eq(endRecon.status, 'known'); eq(endRecon.unknownWeeks, []); eq(endRecon.conflicts, []);
eq(endRecon.weeks[0].source, 'snapshot+replay-validated'); eq(endRecon.weeks[0].replayValidated, true);
eq(endRecon.weeks[0].rosters['1'], ['p2', 'p3']); eq(endRecon.weeks[0].rosters['2'], ['p1', 'p4']);
eq(endRecon.transactionsApplied.length, 0, 'end-of-week snapshot transactions are never replayed onto the snapshot');
eq(endRecon.transactionsIncorporated.length, 1); eq(endRecon.transactionsIncorporated[0].status, 'incorporated-validated');
eq(endRecon.pickLedger[0].owner, '1'); eq(endRecon.pickLedger[0].originalRosterId, '2'); eq(endRecon.pickLedgerStatus, 'verified');

const endNoLog = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [], transactions: [tx1],
  rosterSnapshots: [{ week: 1, rosters: { 1: ['p1', 'p2'], 2: [] } }]
});
eq(endNoLog.status, 'known'); eq(endNoLog.weeks[0].source, 'snapshot'); eq(endNoLog.weeks[0].replayValidated, false);
eq(endNoLog.transactionsApplied.length, 0); eq(endNoLog.transactionsIncorporated[0].status, 'incorporated-unvalidated');

const badRecon = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1],
  transactions: [{ transaction_id: 'bx', status: 'complete', week: 1, created: 1000, adds: { p1: 2 }, drops: { p1: 1 } }],
  rosterSnapshots: [{ week: 1, rosters: { 1: ['p1'], 2: ['p2', 'p3'] } }]
});
eq(badRecon.status, 'unknown'); eq(badRecon.disputedWeeks, [1]); eq(badRecon.weeks[0].disputed, true); eq(badRecon.weeks[0].rosters, null);
ok(badRecon.conflicts.some(c => c.issue === 'snapshot-replay-mismatch'));
eq(DI.rosterValue(badRecon.weeks[0], () => 100), { status: 'disputed', total: null, missing: [], priced: 0 });

/* Start-of-week snapshots are BEFORE that week's transactions and replay from it. */
const startTx = { transaction_id: 's2', status: 'complete', week: 2, created: 2000, adds: { p4: 1 }, drops: { p4: 2 } };
const startRecon = DI.reconstructTimeline({
  season: 2026, weeks: 2, snapshotSemantics: 'start-of-week', initialRosters: { 1: ['p1'], 2: ['p2', 'p4'] }, completeWeeks: [1, 2],
  transactions: [startTx],
  rosterSnapshots: [{ week: 2, rosters: { 1: ['p1'], 2: ['p2', 'p4'] } }]
});
eq(startRecon.status, 'known'); eq(startRecon.weeks[0].source, 'replayed'); eq(startRecon.weeks[0].source, 'replayed');
eq(startRecon.weeks[1].source, 'start-snapshot+replay'); eq(startRecon.weeks[1].rosters['1'], ['p1', 'p4']); eq(startRecon.weeks[1].rosters['2'], ['p2']);
eq(startRecon.transactionsApplied.length, 1, 'week 2 transaction is applied after the start snapshot, once');

const startMismatch = DI.reconstructTimeline({
  season: 2026, weeks: 2, snapshotSemantics: 'start-of-week', initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1, 2], transactions: [startTx],
  rosterSnapshots: [{ week: 2, rosters: { 1: ['p1', 'p4'], 2: ['p2'] } }]
});
eq(startMismatch.status, 'partial'); eq(startMismatch.disputedWeeks, [2]); eq(startMismatch.weeks[0].known, true); eq(startMismatch.weeks[1].known, false); ok(startMismatch.conflicts.some(c => c.issue === 'start-snapshot-mismatch'));

/* Incomplete logs cannot produce verified end states unless a snapshot supplies one. */
const incomplete = DI.reconstructTimeline({ season: 2026, weeks: 2, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1], transactions: [startTx] });
eq(incomplete.weeks[0].known, true); eq(incomplete.weeks[1].known, false); eq(incomplete.weeks[1].source, 'incomplete-transactions');
eq(incomplete.status, 'partial'); eq(incomplete.conflicts.some(c => c.issue === 'add-unknown-roster'), false);
eq(DI.rosterValue(incomplete.weeks[1], () => 100), { status: 'unknown', total: null, missing: [], priced: 0 });

const missingBucket = DI.reconstructTimeline({ season: 2026, weeks: 2, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1, 2], transactions: [{ transaction_id: 'nb', status: 'complete', created: 1000, adds: { p1: 2 }, drops: { p1: 1 } }] });
eq(missingBucket.weeks[0].known, false); eq(missingBucket.weeks[1].known, false); eq(missingBucket.transactionLog.unplacedCompleteTransactions, 1);
ok(missingBucket.ignoredTransactions.some(i => i.reason === 'missing-or-invalid-week'));
ok(missingBucket.weeks.every(w => w.transactionCompleteness === 'unknown'), 'unplaced complete transaction makes transaction log uncertain');

const nullTime = DI.reconstructTimeline({ season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1], transactions: [{ ...tx1, created: null }] });
eq(nullTime.weeks[0].known, false); eq(nullTime.weeks[0].transactionCompleteness, 'incomplete');
ok(nullTime.ignoredTransactions.some(i => i.reason === 'missing-timestamp'));

const pending = DI.reconstructTimeline({ season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1], transactions: [{ ...tx1, transaction_id: 'pend', status: 'pending' }] });
eq(pending.weeks[0].known, true); eq(pending.weeks[0].rosters['1'], ['p1']); eq(pending.transactionsApplied.length, 0);
ok(pending.ignoredTransactions.some(i => i.reason === 'status:pending'));

const dupOk = DI.reconstructTimeline({ season: 2026, weeks: 1, initialRosters: { 1: ['p1', 'p2'], 2: ['p3', 'p4'] }, completeWeeks: [1], transactions: [tx1, { ...tx1 }] });
eq(dupOk.status, 'known'); eq(dupOk.duplicatesRemoved, ['tx1']); eq(dupOk.weeks[0].rosters['1'], ['p2', 'p3']); eq(dupOk.transactionsApplied.length, 1);

const dupConflict = DI.reconstructTimeline({ season: 2026, weeks: 1, initialRosters: { 1: ['p1', 'p2'], 2: ['p3', 'p4'] }, completeWeeks: [1], transactions: [tx1, { ...tx1, adds: { p3: 1, p1: 2, p2: 2 } }] });
eq(dupConflict.status, 'unknown'); eq(dupConflict.disputedWeeks, [1]);
ok(dupConflict.conflicts.some(c => c.issue === 'duplicate-transaction-conflict'));

const sameTime = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'], 3: ['p3'] }, completeWeeks: [1],
  transactions: [
    { transaction_id: 'a', status: 'complete', week: 1, created: 5000, adds: { p1: 2 }, drops: { p1: 1 } },
    { transaction_id: 'b', status: 'complete', week: 1, created: 5000, adds: { p1: 3 }, drops: { p1: 2 } }
  ]
});
eq(sameTime.status, 'unknown'); eq(sameTime.disputedWeeks, [1]); ok(sameTime.conflicts.some(c => c.issue === 'ambiguous-same-time-transfer'));

const badCustody = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1],
  transactions: [{ transaction_id: 'bad', status: 'complete', week: 1, created: 5000, adds: { p1: 2 }, drops: { p2: 2 } }]
});
eq(badCustody.status, 'unknown'); eq(badCustody.disputedWeeks, [1]); ok(badCustody.conflicts.some(c => c.issue === 'add-player-not-dropped'));

const noStart = DI.reconstructTimeline({ season: 2026, weeks: 2, completeWeeks: [1, 2], transactions: [tx1] });
eq(noStart.status, 'unknown'); eq(noStart.unknownWeeks, [1, 2]); eq(noStart.weeks[0].source, 'missing-starting-roster');
eq(noStart.pickLedger[0].owner, '1'); eq(noStart.pickLedgerStatus, 'verified', 'pick custody does not require roster membership');

const dupCustody = DI.reconstructTimeline({ season: 2026, weeks: 1, rosterSnapshots: [{ week: 1, rosters: { 1: ['p1', 'p2'], 2: ['p2'] } }] });
eq(dupCustody.status, 'unknown'); eq(dupCustody.disputedWeeks, [1]); ok(dupCustody.conflicts.some(c => c.issue === 'player-on-two-rosters'));

const conflictingSnaps = DI.reconstructTimeline({
  season: 2026, weeks: 1,
  rosterSnapshots: [{ week: 1, rosters: { 1: ['p1'], 2: ['p2'] } }, { week: 1, rosters: { 1: ['p2'], 2: ['p1'] } }]
});
eq(conflictingSnaps.status, 'unknown'); eq(conflictingSnaps.disputedWeeks, [1]); ok(conflictingSnaps.conflicts.some(c => c.issue === 'conflicting-snapshots'));

const badPickCustody = DI.reconstructTimeline({
  season: 2026, weeks: 2, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1, 2],
  transactions: [
    { transaction_id: 'p1', status: 'complete', week: 1, created: 1000, draft_picks: [{ season: 2028, round: 1, roster_id: 1, previous_owner_id: 1, owner_id: 2 }] },
    { transaction_id: 'p2', status: 'complete', week: 2, created: 2000, draft_picks: [{ season: 2028, round: 1, roster_id: 1, previous_owner_id: 1, owner_id: 3 }] }
  ]
});
eq(badPickCustody.pickLedgerStatus, 'disputed'); ok(badPickCustody.conflicts.some(c => c.issue === 'pick-custody-contradiction'));

const missingPickFields = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1],
  transactions: [{ transaction_id: 'p3', status: 'complete', week: 1, created: 1000, draft_picks: [{ season: 2028, round: 1, roster_id: 1, owner_id: 2 }] }]
});
eq(missingPickFields.pickLedgerStatus, 'disputed'); ok(missingPickFields.conflicts.some(c => c.issue === 'pick-transfer-missing-custody'));

const partialValue = DI.rosterValue(endNoLog.weeks[0], pid => pid === 'p1' ? 100 : null);
eq(partialValue.status, 'partial'); eq(partialValue.total, null); eq(partialValue.missing, ['p2']); eq(partialValue.priced, 1);
const fullValue = DI.rosterValue(endNoLog.weeks[0], () => 10);
eq(fullValue, { status: 'known', total: 20, missing: [], priced: 2 });

/* Cache returns the same immutable analysis for the same spec and rebuilds on change. */
const cache = DI.buildReconstructionCache();
const spec = { season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1], transactions: [tx1] };
const t0 = process.hrtime.bigint();
const c1 = cache.get(spec), c2 = cache.get({ ...spec });
const cacheMs = Number(process.hrtime.bigint() - t0) / 1e6;
ok(c1 === c2, 'cache hit returns same object'); eq(cache.stats().builds, 1); eq(cache.stats().hits, 1);
const c3 = cache.get({ ...spec, completeWeeks: [1, 2], weeks: 2 });
ok(c3 !== c1); eq(cache.stats().builds, 2); eq(cache.get(spec), c1);
eq(cache.get('2026'), c1); ok(cacheMs < 500, 'cache lookup is fast');

/* ---- 3. tradeInvestment side A/B symmetry, independently computed ---- */
const invA = DI.tradeInvestment(g, 'A'), invB = DI.tradeInvestment(g, 'B');
eq(invA.coverage.tier, 'A'); eq(invB.coverage.tier, 'A');
eq(invA.market.edgeAtTrade, 100); eq(invB.market.edgeAtTrade, -100);
eq(invA.market.edgeNow, 100); eq(invB.market.edgeNow, -100);
eq(invA.market.relativeSwing, 40); eq(invB.market.relativeSwing, -40);
const gap = (a, b) => 200 * (a - b) / (a + b);
const initA = gap(1000, 900), gap30A = gap(1200, 810);
close(invA.timing.packageInitialGap, initA, 1e-9, 'A initial gap'); close(invB.timing.packageInitialGap, -initA, 1e-9, 'B initial gap is mirrored');
close(invA.timing.packageMomentum.received, 10, 1e-9); close(invA.timing.packageMomentum.sent, -20, 1e-9);
close(invA.timing.prior30RelativePct, 30, 1e-9);
close(invB.timing.packageMomentum.received, -20, 1e-9); close(invB.timing.packageMomentum.sent, 10, 1e-9);
close(invB.timing.prior30RelativePct, -30, 1e-9);
eq(invA.timing.boughtLowerQuarter, 1); eq(invA.timing.soldUpperQuarter, 1);
eq(invB.timing.boughtLowerQuarter, 0); eq(invB.timing.soldUpperQuarter, 0);
eq(invA.timing.horizons.length, 1); eq(invB.timing.horizons.length, 1);
close(invA.timing.horizons[0].swing, gap30A - initA, 1e-9, 'A 30d swing');
close(invB.timing.horizons[0].swing, -(gap30A - initA), 1e-9, 'B 30d swing mirrored');
ok(invA.timing.horizons[0].swing > 0 && invB.timing.horizons[0].swing < 0);
/* Outgoing preservation: each side sees the package it sent. */
eq(invA.outgoing.horizons.length, 1); eq(invA.outgoing.horizons[0].base, 900); eq(invA.outgoing.horizons[0].valueAfter, 810);
close(invA.outgoing.horizons[0].netChange, -90); close(invA.outgoing.horizons[0].avoidedLoss, 90); close(invA.outgoing.horizons[0].missedGain, 0);
close(invA.outgoing.horizons[0].netReturnPct, -10);
eq(invB.outgoing.horizons[0].base, 1000); eq(invB.outgoing.horizons[0].valueAfter, 1200);
close(invB.outgoing.horizons[0].netChange, 200); close(invB.outgoing.horizons[0].missedGain, 200); close(invB.outgoing.horizons[0].avoidedLoss, 0);
close(invB.outgoing.horizons[0].netReturnPct, 20);
eq(invA.production.deltaPpg, 2.5); eq(invB.production.deltaPpg, -1.0);
eq(invA.production.observedPpgDelta, 2.0); eq(invB.production.observedPpgDelta, -0.5);
eq(invA.competition.title, 'champion'); eq(invB.competition.title, 'not champion');
eq(invA.competition.allocatedWins, 2.5); eq(invB.competition.allocatedWins, -2.5);
eq(invA.competition.standaloneDirectWinsNet, 1); eq(invB.competition.standaloneDirectWinsNet, -1);
eq(invA.legacy.roots, 1); eq(invB.legacy.roots, 1);
/* Pick side symmetry. */
const invPickA = DI.tradeInvestment(gp, 'A'), invPickB = DI.tradeInvestment(gp, 'B');
eq(invPickA.coverage.tier, 'B');
close(invPickA.timing.packageInitialGap, gap(1300, 1400), 1e-9);
close(invPickB.timing.packageInitialGap, -gap(1300, 1400), 1e-9);
close(invPickA.timing.horizons[0].swing, gap(1530, 1360) - gap(1300, 1400), 1e-9);
close(invPickB.timing.horizons[0].swing, -(gap(1530, 1360) - gap(1300, 1400)), 1e-9);
/* Incomplete/unpriced evidence stays unavailable, not zero. */
const invD = DI.tradeInvestment({ ...g, valuedAt: 'today', anyMissingValue: true }, 'A');
eq(invD.coverage.tier, 'D'); eq(invD.market.edgeAtTrade, null);

/* ---- 4. tradeChains reuses existing lineage/outcomes and accounts each trade once ---- */
const chainGrade1 = mkGrade({
  id: 'c1', g: {
    created: CREATED,
    assetLineage: {
      A: {
        roots: [{ asset: 'player:pA', name: 'Player Alpha', status: 'departed', departedAt: CREATED + 1000, children: [] },
          { asset: 'pick:2028-1-2', name: '2028 R1', status: 'drafted', children: [{ asset: 'player:rookie', name: 'Rookie', status: 'custody-gap', custodyGap: { expected: '1', week: 1, observed: '2' }, children: [] }] }],
        connection: { prior: [], links: [{ kind: 'trade', id: 'c2:1' }], mixed: [], retained: [] }
      },
      B: { roots: [], connection: { prior: [], links: [], mixed: [], retained: [] } }
    }
  },
  tx: { transaction_id: 'c1', season: '2026', week: 2, status: 'complete', created: CREATED, _rosterReplay: { status: 'replayed', rosterCountsBefore: [2, 2] }, draft_picks: [] }
});
const chainGrade2 = mkGrade({
  id: 'c2', g: {
    created: CREATED + 5000, toA: [{ type: 'player', id: 'pA', name: 'Player Alpha', value: 1000 }, B_PICK], toB: [B_PLAYER, A_PICK],
    marketTiming: { A: [baseMark('pA', 1000, 10, 10, 1200)], B: [baseMark('pB', 900, -20, 90, 810)] },
    pickTiming: gp.pickTiming, marketReturn: gp.marketReturn, assetLineage: {
      A: { roots: [{ asset: 'player:pA', name: 'Player Alpha', status: 'no-recorded-exit', children: [] }], connection: { prior: [{ kind: 'trade', id: 'c1:1' }], links: [], mixed: [], retained: [] } },
      B: { roots: [{ asset: 'player:pB', name: 'Player Beta', status: 'no-recorded-exit', children: [] }], connection: { prior: [], links: [], mixed: [], retained: [] } }
    }
  },
  tx: { transaction_id: 'c2', season: '2026', week: 3, status: 'complete', created: CREATED + 5000, _rosterReplay: { status: 'replayed', rosterCountsBefore: [2, 2] }, draft_picks: [] }
});
const chains = DI.tradeChains([chainGrade1, chainGrade2], '1');
eq(chains.source, 'Existing Vault assetLineage via VaultTradeOutcomes.managerHistory');
eq(chains.accounting.trades, 2); eq(chains.accounting.uniquePlacedTrades, 2); eq(chains.accounting.everyTradeOnce, true); eq(chains.accounting.duplicateTrades, []);
eq(chains.chainCount, 1); eq(chains.chains[0].tradeIds, ['c1', 'c2']); eq(chains.standalone.length, 0);
ok(chains.incidents['draft-conversion'] >= 1, 'draft conversion incident');
ok(chains.incidents['non-trade-departure'] >= 1, 'release/waiver departure incident');
ok(chains.incidents['custody-gap'] >= 1, 'custody gap incident');
ok(chains.incidents['draft-custody-gap'] >= 1, 'draft custody gap incident');
ok(chains.incidents.reacquisition >= 1, 'reacquisition after non-trade departure is flagged');
ok(chains.edges.length >= 1 && chains.edges[0].from === 'c1' && chains.edges[0].to === 'c2', 'chain edge comes from existing lineage connection');
ok(chains.chains[0].evidence.some(e => e && e.links.some(l => l.id === 'c2:1')));

/* ---- 5. Scorecard sections and contract reads ---- */
const rowsA = [
  { g: g, side: 'A', inv: invA },
  { g: mkGrade({ id: 't2' }), side: 'A', inv: invA }
];
const cohorts = DI.outgoingCohorts(rowsA);
const c7 = cohorts.find(c => c.days === 7), c30 = cohorts.find(c => c.days === 30);
eq(c7.completeTrades, 0); eq(c7.eligibleTrades, 2); eq(c7.missingOrPending, 2);
eq(c30.completeTrades, 2); eq(c30.eligibleTrades, 2); eq(c30.base, 1800); eq(c30.netChange, -180); close(c30.netReturnPct, -10);
ok(!('total' in c30) && !('sumAllHorizons' in c30), 'cohort has no cross-horizon total');
const usageRows = [
  { g: g, side: 'A' },
  { g: { ...g, strategicUsage: { A: [{ id: 'pA', usage: [{ season: 2026, week: 1, started: true, points: 12.5 }, { season: 2026, week: 1, started: true, points: 12.5 }, { season: 2026, week: 3, started: false, points: null }] }] } }, side: 'A' }
];
const usage = DI.acquiredLineupUsage(usageRows);
eq(usage.covered, 3, 'player-season-week dedupe'); eq(usage.starts, 1); eq(usage.bench, 2);
eq(usage.starterPoints, 12.5); eq(usage.benchPoints, null); eq(usage.missingBenchPoints, 1); ok(usage.partial === false);

const state = {
  allGraded: [g, chainGrade2],
  teams: [{
    rosterId: '1', teamName: 'Alpha <script>', ownerId: 'u1',
    rosterPlayers: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4' }], picks: [{ season: 2027, round: 1 }, { season: 2027, round: 2 }],
    qb: 1, rb: 1, wr: 2, te: 0, total: 5000,
    draftReport: [{ year: 2026, round: 1, name: 'Rookie', covered: 14, starts: 3, points: 21.5 }, { year: 2026, round: 2, name: 'Unknown', covered: null, starts: null, points: null }],
    ownershipHistory: [
      { year: 2025, primary: 'u1', coOwners: ['u2'], record: { wins: 8, losses: 6, ties: 0, fpts: 1500, fpts_decimal: 25 } },
      { year: 2026, primary: null, coOwners: [], record: { wins: 9, losses: 5, ties: 0, fpts: 1600, fpts_decimal: 50 } }
    ]
  }],
  tradeActivity: [{ transaction_id: 't1', roster_ids: ['1', '2'] }, { transaction_id: 't2', roster_ids: ['2', '3'] }],
  pendingTrades: [{ transaction_id: 'px', roster_ids: ['1', '2'] }],
  managerPortfolio: new Map([['1', {
    weeks: 8, exactWeeks: 6, approxWeeks: 2, skipped: 1, head: 3, median: 1, withHead: 5, withMedian: 2, withoutHead: 1, withoutMedian: 0,
    weekly: [
      { year: 2026, week: 1, hasMedian: true, with: { points: 120, opponent: 2, opponentPoints: 110, head: 1, median: 0, medianTarget: 120 }, without: { points: 110, opponent: 2, opponentPoints: 110, head: 0, median: 0, medianTarget: 110 } },
      { year: 2026, week: 2, hasMedian: true, with: { points: 130, opponent: 3, opponentPoints: 100, head: 1, median: 1, medianTarget: 120 }, without: { points: 100, opponent: 3, opponentPoints: 100, head: 0, median: 0, medianTarget: 100 } }
    ]
  }]]),
  managerPlayoffPortfolio: new Map([['1', { weeks: 2, skipped: 0, head: 0.5, championshipWeeks: 1, championshipImpact: 1 }]])
};
const card = DI.managerScorecard(state, '1');
eq(card.schema, 'vault-dynasty-report-card-v2');
eq(card.rosterId, '1'); eq(card.identity.tradesIncluded, 2); eq(card.identity.pendingCount, 1);
eq(card.sections.map(s => s.key), ['trading', 'timing', 'preservation', 'production', 'draft', 'roster', 'lineup', 'depth', 'competition', 'playoffs', 'luck', 'franchise', 'evidence']);
const sec = k => card.sections.find(s => s.key === k);
const meas = (k, label) => sec(k).measures.find(m => m.label === label);
ok(!JSON.stringify(card).includes('NaN'));
/* Preservation: separate matched horizon cohorts, never a single total. */
eq(sec('preservation').cohorts.length, 5); eq(sec('preservation').cohorts.find(c => c.days === 30).completeTrades, 2);
ok(!JSON.stringify(sec('preservation')).includes('Total return'));
/* Competition: joint portfolio + standalone separate; no summed standalone value. */
eq(meas('competition', 'Joint regular net win equivalents').value, '+4.00');
eq(meas('competition', 'With covered trades (win equivalents)').value, '+7.00');
eq(meas('competition', 'Counterfactual without covered trades').value, '+1.00');
ok(meas('competition', 'Standalone direct reversal coverage').value.includes('not summed'));
eq(meas('competition', 'Standalone direct reversal coverage').detail.includes('+2 / −0'), true);
/* Draft reads draftReport; null rows never become zero. */
eq(meas('draft', 'Drafted player report rows').value, '2');
eq(meas('draft', 'Rows with verified starts').value, '1');
eq(meas('draft', 'Verified starter starts').value, '3');
eq(meas('draft', 'Verified starter points').value, '+21.50');
ok(meas('draft', 'Rows with verified starts').detail.includes('14 covered weeks'));
eq(meas('draft', 'Net picks in complete pick records').value, '0');
/* Roster reads real snapshot fields. */
eq(meas('roster', 'Current roster size').value, '4');
eq(meas('roster', 'Current QB / RB / WR / TE').value, '1 / 1 / 2 / 0');
eq(meas('roster', 'Current owned picks').value, '2');
eq(meas('roster', 'Current snapshot market value').value, '5000');
/* Lineup and depth use actual strategicUsage, no zero substitution. */
eq(meas('lineup', 'Acquired-player covered player-weeks').value, '2');
eq(meas('lineup', 'Acquired-player starts').value, '1');
eq(meas('lineup', 'Starter points from acquired players').value, '12.5');
eq(meas('depth', 'Acquired-player bench appearances').value, '1');
eq(meas('depth', 'Bench points from acquired players').value, '4.5');
/* Competition playoff/title contracts. */
eq(meas('playoffs', 'Playoff win equivalents').value, '+0.50');
eq(meas('playoffs', 'Championship-game win equivalents').value, '+1.00');
eq(meas('playoffs', 'Verified title results').value, 'Champion');
eq(meas('playoffs', 'Distinct champion seasons observed').value, '1');
eq(meas('playoffs', 'Verified bracket position').value, 'First-round bye');
eq(meas('playoffs', 'Final regular placement').value, '1');
eq(meas('timing', 'Mean prior-30-day relative return').value, '+25.68');
/* Schedule luck computed from actual portfolio weekly games. */
eq(meas('luck', 'Covered-week opponent draw').value, '+1.00');
ok(meas('luck', 'Covered-week opponent draw').detail.includes('2 paired regular weeks'));
/* Franchise reads ownershipHistory and composite record points. */
eq(meas('franchise', 'Observed roster-seasons').value, '2');
eq(meas('franchise', 'Distinct primary managers observed').value, '1');
eq(meas('franchise', 'Vacant roster-seasons').value, '1');
eq(meas('franchise', 'Seasons with co-owners').value, '1');
eq(meas('franchise', 'Latest observed roster record').value, '9–5–0');
ok(meas('franchise', 'Latest observed roster record').detail.includes('1600.50 points'));
/* Evidence tiers count all included rows. */
eq(meas('evidence', 'Tier A · verified market, roster and title result').value, '2');
/* Missing evidence stays missing. */
const emptyCard = DI.managerScorecard({ allGraded: [g], teams: [] }, '1');
const em = (k, label) => emptyCard.sections.find(s => s.key === k).measures.find(m => m.label === label);
ok(!emptyCard.sections.find(s => s.key === 'lineup').measures.some(m => m.label === 'Points left on bench'), 'unsupplied full-lineup metric is omitted, not zero');
eq(em('lineup', 'Acquired-player starts').value, '1');
eq(em('draft', 'Verified starter starts').value, '—');
eq(em('draft', 'Verified starter points').value, '—');
eq(em('roster', 'Current roster size').value, '—');
eq(em('luck', 'Covered-week opponent draw').value, '—');
eq(em('franchise', 'Observed roster-seasons').value, '—');
eq(em('playoffs', 'Playoff win equivalents').value, '—');
eq(em('playoffs', 'Verified bracket position').value, 'First-round bye');
eq(DI.managerScorecard({ allGraded: [mkGrade({ g: { competitiveContext: null } })] }, '1').sections.find(s => s.key === 'playoffs').measures.find(m => m.label === 'Verified bracket position').value, '—');
eq(em('timing', 'Mean prior-30-day relative return').value, '+30.00');
ok(!JSON.stringify(emptyCard).includes('NaN'));
const guard = DI.advisorNotes({ tier: 'A' });
ok(Array.isArray(guard) && guard.length >= 5 && guard[0].includes('evidence tier A'));
ok(guard.some(n => n.includes('matched horizon')) && guard.some(n => n.includes('never summed')) && guard.some(n => n.includes('descriptive')));
const guardHtml = DI.renderAdvisorNotesHtml({ title: 'Guardrail <test>' });
ok(guardHtml.includes('Guardrail &lt;test&gt;') && guardHtml.includes('Evidence tier') === false);
const html = DI.renderScorecardHtml(card);
ok(html.includes('data-dynasty-report="1"') && html.includes('Franchise intelligence report') && html.includes('No composite score'));
ok(!html.includes('<script>') && html.includes('&lt;script&gt;'), 'team name must be escaped');
ok(!html.includes('undefined') && !html.includes('NaN'), 'HTML must not leak undefined/NaN');

/* ---- 6. Real research artefacts and independent arithmetic ---- */
const audit = read('data/market-history/dynasty-intelligence-audit.json');
eq(audit.checks.issueCount, audit.checks.issues.length); ok(audit.checks.externalCalls === 0);
const pick = audit.sources.find(s => s.id === 'pick-value-history');
eq(pick.snapshots, 1199); eq(pick.missingCalendarDays, 4); ok(pick.duplicateDates === 0);
const compAud = audit.sources.find(s => s.id === 'comparables-total');
eq(compAud.rows, 36000); eq(compAud.files, 3);
ok(audit.sources.find(s => s.id === 'relative-timing-summary').playerOnly === true);
ok(audit.sources.find(s => s.id === 'relative-timing-summary').mixedPackagesIncluded === false);
const lookup = audit.sources.find(s => s.id === 'archive-lookup-total');
ok(lookup.sourceTrades >= lookup.indexedTrades && lookup.malformedExamples === 0, 'lookup totals valid');

const research = read('data/market-history/dynasty-intelligence-research.json');
const team = read('data/market-history/team-outcomes.json');
for (const horizon of [2, 4]) {
  const rows = team.rows.filter(r => r.shape === 'all' && r.horizon === horizon);
  const sides = rows.reduce((n, r) => n + r.sides, 0);
  const w = rows.reduce((n, r) => n + r.deltaPPG * r.sides, 0) / sides;
  const stored = research.findings.teamOutcomes.overall.find(x => x.horizonWeeks === horizon);
  eq(stored.sides, sides); close(stored.deltaPPG, w, 0.011, 'weighted deltaPPG independent');
}
eq(research.findings.teamOutcomes.byFormat.length, 12, '6 formats x 2 horizons');
eq(research.findings.strategicPaths.byRecord.length, 3);
ok(research.findings.strategicPaths.byRecord.every(r => r.paths.length === 4), '3 record groups x 4 paths');
ok(research.findings.relativeTimingPlayerOnly.label.includes('PLAYER-ONLY'));
ok(research.findings.relativeTimingPlayerOnly.mixedPackagesIncluded === false);
for (const h of research.findings.comparables.horizons) {
  ok(h.observed > 0 && h.decisive <= h.observed);
  ok(h.meanAbsFutureGap > 0 && h.baselineZeroGapMeanAbsError === h.meanAbsFutureGap);
  ok(!('laggardImprovedPct' in h), 'ambiguous laggard improvement label removed');
  close(h.favoriteHeldPct + h.favoriteReversedPct + h.laggardClosedGapToNearEvenPct, 100, 0.03, 'decisive outcomes are mutually exclusive');
  ok(h.laggardNarrowedNoReversalPct <= h.favoriteHeldPct + 0.001, 'narrowing without reversal is a subset of the favorite holding');
  ok(h.laggardNarrowedNoReversalPct + h.laggardReversedPct > 0 || h.favoriteReversedPct > 0);
  ok(h.definition.includes('separate from reversing'));
  for (const b of [...h.bySeason, ...h.byFormat, ...h.byInitialGapBand]) {
    if (b.decisive > 0) close(b.favoriteHeldPct + b.favoriteReversedPct + b.laggardClosedGapToNearEvenPct, 100, 0.04, 'breakdown categories exhaustive');
  }
}
/* Independent recount of comparable categories and observed player-only counts. */
let observed90 = 0, pricedPlayerOnly = 0, mixed = 0, mixedWithOutcome = 0, cat90 = { held: 0, narrow: 0, closed: 0, reversed: 0, decisive: 0 };
for (const y of [2024, 2025, 2026]) {
  const d = read('data/market-history/comparables/' + y + '.json');
  for (const r of d.rows) {
    const isMixed = [...r[4], ...r[5]].some(x => typeof x === 'string' && x.startsWith('p20'));
    if (isMixed) { mixed++; if (r[7] && r[7].some(Array.isArray)) mixedWithOutcome++; continue; }
    if (r[6] && r[6].every(v => Number.isFinite(v) && v > 0)) {
      pricedPlayerOnly++;
      if (Array.isArray(r[7]?.[0]) && r[7][0].every(Number.isFinite)) {
        observed90++;
        const initial = 200 * (r[6][0] - r[6][1]) / (r[6][0] + r[6][1]);
        const future = r[7][0][2];
        if (Math.abs(initial) > 0.05) {
          cat90.decisive++;
          if (Math.abs(future) <= 0.05) cat90.closed++;
          else if (Math.sign(future) === Math.sign(initial)) { cat90.held++; if (Math.abs(future) < Math.abs(initial)) cat90.narrow++; }
          else cat90.reversed++;
        }
      }
    }
  }
}
eq(research.findings.comparables.mixedRowsNoOutcome, mixed);
eq(research.findings.comparables.playerOnlyPricedRows, pricedPlayerOnly);
eq(research.findings.comparables.horizons[0].observed, observed90);
eq(mixed, 30895); eq(mixedWithOutcome, 0, 'mixed rows in bounded public comparables have no published outcomes');
const h90 = research.findings.comparables.horizons[0];
eq(h90.decisive, cat90.decisive);
close(h90.favoriteHeldPct, 100 * cat90.held / cat90.decisive, 0.011);
close(h90.laggardNarrowedNoReversalPct, 100 * cat90.narrow / cat90.decisive, 0.011);
close(h90.laggardClosedGapToNearEvenPct, 100 * cat90.closed / cat90.decisive, 0.011);
close(h90.laggardReversedPct, 100 * cat90.reversed / cat90.decisive, 0.011);

/* ---- 7. Real-league case receipt ---- */
const gold = read('data/market-history/dynasty-intelligence-gold.json');
ok(gold.checks.returnedLeagues === 5 && gold.checks.completedSeasons === 4);
eq(gold.checks.leagueSizes, [8, 10]); ok(gold.checks.oneQbLeagues === 2 && gold.checks.superflexLeagues === 3);
ok(gold.checks.medianLeagues === 3 && gold.checks.nonMedianLeagues === 2); eq(gold.checks.tePremiumLevels.slice().sort(), [0, 0.5]);
eq(gold.checks.missingTransactionWeeksTotal, 0); eq(gold.checks.recordMismatchTotal, 0); eq(gold.checks.pointsMismatchTotal, 0); eq(gold.checks.duplicateTransactionIds, 0);
eq(gold.checks.focusRecord, { wins: 21, losses: 7, ties: 0 }); eq(gold.checks.focusRecordReproduces21_7, true);
eq(gold.chains.length, 2); ok(gold.chains.some(c => c.retainedManagers === 7 && c.departedManagers === 1), 'eight-team vacancy turnover');
ok(gold.chains.some(c => c.retainedManagers === 9 && c.newManagers === 1 && c.departedManagers === 1), 'ten-team manager change');
const gs = gold.seasons.find(s => s.key === 'gold2026');
eq(gs.focus.team, 'Skat Pack'); eq(gs.focus.tradesCount, 23); eq(gs.transactions.tradeCount, 32); eq(gs.transactions.completedRegularWeeks || gs.checks.completedRegularWeeks, 14);
eq(gs.focus.h2h, { w: 10, l: 4, t: 0 }); eq(gs.focus.median, { w: 11, l: 3, t: 0 }); eq(gs.focus.regularPoints, 2408);
eq(gs.benchmark.transaction.transactionId, '1435045049179045888'); eq(gs.benchmark.transaction.week, 13); eq(gs.benchmark.mixedWeek, 13);
eq(gs.benchmark.week13Points.charbonnet.points, 26.5);
eq(gs.benchmark.week14.focusPoints, 181.86); eq(gs.benchmark.week14.opponentPoints, 189.14); eq(gs.benchmark.week14.leagueMedian, 158.64);
eq(gs.benchmark.week14.charbonnetForFocus.points, 16.9); eq(gs.benchmark.week14.charbonnetForFocus.started, true);
eq(gs.benchmark.week14.riceForCounterparty.points, 5.5); eq(gs.benchmark.week14.riceForCounterparty.started, true); eq(gs.benchmark.week14.gainwellForCounterparty.started, false);
eq(gs.benchmark.unresolvedPicks.acquiredByFocus.length, 2); eq(gs.benchmark.unresolvedPicks.acquiredByFocus.map(p => p.season + '-' + p.round), ['2027-3', '2028-2']);
eq(gs.title.verified, false); ok(gs.managers.vacantRosters.length === 2, 'two Gold rosters have no primary owner');
eq(gs.tradesDetailed.length, 32); eq(gs.tradesDetailed.filter(t => t.sides.some(s => s.team === 'Skat Pack')).length, 23);
ok(gs.tradesDetailed.some(t => t.transactionId === '1435045049179045888' && t.mixed), 'benchmark is a mixed package');
eq(gs.tradesDetailed.find(t => t.transactionId === '1435045049179045888').sides.find(s => s.team === 'Skat Pack').received[0].name, 'Zach Charbonnet');
eq(gold.seasons.find(s => s.key === 'montana2025').title.champion, 'Mean Machine');
eq(gold.seasons.find(s => s.key === 'gold8_2024').title.champion, 'Two Girls One Corndawg');
ok(gold.methodology.limitations.some(x => x.includes('not a representative sample')));

console.log('Dynasty intelligence checks passed (' + checks + ' assertions; cache build+2 lookups ' + cacheMs.toFixed(3) + ' ms).');
