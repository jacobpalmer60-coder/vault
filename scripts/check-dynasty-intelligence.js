#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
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

/* An unobserved origin hop is not verified custody even when later hops are consistent. */
const unobservedOrigin = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'], 3: ['p3'] }, completeWeeks: [1],
  transactions: [{ transaction_id: 'o1', status: 'complete', week: 1, created: 1000, draft_picks: [{ season: 2027, round: 1, roster_id: 2, previous_owner_id: 3, owner_id: 1 }] }]
});
eq(unobservedOrigin.pickLedgerStatus, 'disputed');
ok(unobservedOrigin.conflicts.some(c => c.issue === 'pick-origin-unobserved' && c.originalRosterId === '2' && c.firstObservedPreviousOwner === '3' && c.newOwner === '1'), 'first observed hop from a non-original owner is flagged');
eq(unobservedOrigin.pickLedger[0].owner, '1'); eq(unobservedOrigin.pickLedger[0].originalRosterId, '2');

/* Drafted recipient must equal the final observed pick owner. */
const custodyTx = { transaction_id: 'cd1', status: 'complete', type: 'trade', week: 1, created: 1000, draft_picks: [{ season: 2027, round: 2, roster_id: 2, previous_owner_id: 2, owner_id: 1 }] };
const draftCustody = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1], transactions: [custodyTx],
  draftResults: [{ season: 2027, round: 2, roster_id: 2, by_roster_id: 2, player_id: 'p9', player_name: 'Rookie', draft_kind: 'rookie' }]
});
eq(draftCustody.pickLedgerStatus, 'disputed');
ok(draftCustody.conflicts.some(c => c.issue === 'draft-custody-mismatch' && c.ledgerOwner === '1' && c.draftedBy === '2'), 'draft-day custody mismatch is flagged');
eq(draftCustody.pickLedger[0].drafted.byRosterId, '2');
const draftCustodyOk = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1], transactions: [custodyTx],
  draftResults: [{ season: 2027, round: 2, roster_id: 2, by_roster_id: 1, player_id: 'p9', player_name: 'Rookie', draft_kind: 'rookie' }]
});
eq(draftCustodyOk.pickLedgerStatus, 'verified'); eq(draftCustodyOk.conflicts.length, 0);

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
eq(cache.get('2026'), c3); ok(cacheMs < 500, 'cache lookup is fast');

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
eq(card.sections.map(s => s.key), ['trading', 'timing', 'preservation', 'production', 'draft', 'waivers', 'renewal', 'roster', 'lineup', 'depth', 'competition', 'playoffs', 'luck', 'franchise', 'evidence']);
eq(card.seasons.length, 1); eq(card.seasons[0].season, 2026); eq(card.seasons[0].trades, 2); ok(Number.isFinite(card.seasons[0].meanAtTradeEdge));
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

/* ---- 5b. Cache isolation, history quality, lineup/luck and advisor brief ---- */
const Vault = require('./lib-market.js').loadVault();
const isoSpec = { leagueId: 'L1', season: 2026, sourceRevision: 'rev1', weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1], transactions: [tx1] };
const isoCache = DI.buildReconstructionCache({ leagueId: 'L1', sourceRevision: 'rev1' });
const iso1 = isoCache.get(isoSpec);
eq(isoCache.get({ ...isoSpec }), iso1, 'same league/season/revision/spec hits cache');
eq(isoCache.stats().builds, 1); eq(isoCache.stats().hits, 1);
eq(isoCache.get('2026'), iso1, 'season alias is scoped to the same league/revision');
ok(isoCache.get({ ...isoSpec, leagueId: 'L2' }) !== iso1, 'different league isolates cache'); eq(isoCache.stats().builds, 2);
ok(isoCache.get({ ...isoSpec, sourceRevision: 'rev2' }) !== iso1, 'different source revision isolates cache'); eq(isoCache.stats().builds, 3);
ok(isoCache.get({ ...isoSpec, season: 2025 }) !== iso1, 'different season isolates cache'); eq(isoCache.stats().builds, 4);
eq(isoCache.get('2026'), iso1, 'alias still returns the original namespace after other namespaces build');
const isoOther = DI.buildReconstructionCache({ leagueId: 'L2', sourceRevision: 'rev1' });
eq(isoOther.get('2026'), null, 'a new cache never reuses another league alias');
eq(isoOther.stats().namespaces || isoOther.stats().namespace, { leagueId: 'L2', sourceRevision: 'rev1' });
const isoSeasonSpec = { ...isoSpec, leagueId: 'L1', season: 2026, sourceRevision: 'rev1' };
const isoNew = DI.buildReconstructionCache();
ok(isoNew.get(isoSeasonSpec) !== isoSeasonSpec); eq(isoNew.stats().builds, 1);

const hqVerified = DI.historyQuality(endRecon);
eq(hqVerified.historyStatus, 'verified'); eq(hqVerified.membershipStatus, 'verified'); eq(hqVerified.counts, { verified: 1, partial: 0, disputed: 0, unavailable: 0 }); eq(hqVerified.pickLedgerStatus, 'verified');
eq(hqVerified.transactionCompleteWeeks, 1);
const hqPartial = DI.historyQuality(endNoLog);
eq(hqPartial.historyStatus, 'partial'); eq(hqPartial.membershipStatus, 'verified'); eq(hqPartial.counts, { verified: 0, partial: 1, disputed: 0, unavailable: 0 }); eq(hqPartial.transactionCompleteWeeks, 0);
const hqDisputed = DI.historyQuality(badRecon);
eq(hqDisputed.historyStatus, 'disputed'); eq(hqDisputed.membershipStatus, 'disputed'); eq(hqDisputed.counts, { verified: 0, partial: 0, disputed: 1, unavailable: 0 });
const hqMissing = DI.historyQuality(noStart);
eq(hqMissing.historyStatus, 'unavailable'); eq(hqMissing.membershipStatus, 'unavailable'); eq(hqMissing.counts, { verified: 0, partial: 0, disputed: 0, unavailable: 2 });
const hqMixed = DI.historyQuality(incomplete);
eq(hqMixed.historyStatus, 'partial'); eq(hqMixed.membershipStatus, 'partial'); ok(hqMixed.counts.verified === 1 && hqMixed.counts.unavailable === 1);

const evoPrice = pid => pid === 'p2' ? 100 : pid === 'p3' ? 50 : null;
const evoOne = DI.historyEvolution(endRecon, { rosterId: '1', franchiseId: 'f1', priceFn: evoPrice, weekDates: { 1: '2026-09-10' } });
eq(evoOne.weeks.length, 1); eq(evoOne.weeks[0], { week: 1, status: 'verified', value: 150, rosterCount: 2, priced: 2, missing: 0, priceDate: '2026-09-10', evidence: 'snapshot+replay' });
eq(evoOne.valuedWeeks, 1); eq(evoOne.missingWeeks, 0); eq(evoOne.first.value, 150); eq(evoOne.latest.value, 150); eq(evoOne.change, null);
eq(evoOne.overlap, { firstWeek: 1, lastWeek: 1, retained: ['p2', 'p3'], added: [], removed: [] });
const evoMissingPrice = DI.historyEvolution(endRecon, { rosterId: '1', priceFn: pid => pid === 'p2' ? 100 : null, weekDates: { 1: '2026-09-10' } });
eq(evoMissingPrice.weeks[0].status, 'partial'); eq(evoMissingPrice.weeks[0].value, null); eq(evoMissingPrice.weeks[0].missing, 1); eq(evoMissingPrice.valuedWeeks, 0);
const evoNoDate = DI.historyEvolution(endRecon, { rosterId: '1', priceFn: evoPrice });
eq(evoNoDate.weeks[0].status, 'unavailable'); eq(evoNoDate.weeks[0].value, null);
const evoDisputed = DI.historyEvolution(badRecon, { rosterId: '1', priceFn: () => 10, weekDates: { 1: '2026-09-10' } });
eq(evoDisputed.weeks[0].status, 'disputed'); eq(evoDisputed.weeks[0].value, null); eq(evoDisputed.valuedWeeks, 0);
const turnoverTimeline = DI.reconstructTimeline({
  season: 2026, weeks: 2, leagueId: 'L1', sourceRevision: 'r1',
  rosterSnapshots: [{ week: 1, rosters: { 1: ['p1', 'p2'], 2: ['p3', 'p4'] } }, { week: 2, rosters: { 1: ['p2', 'p4'], 2: ['p1', 'p3'] } }]
});
const evoTurnover = DI.historyEvolution(turnoverTimeline, { rosterId: '1', franchiseId: 'f1', priceFn: () => 10, weekDates: { 1: '2026-09-10', 2: '2026-09-17' } });
eq(evoTurnover.valuedWeeks, 2); eq(evoTurnover.change, 0); eq(evoTurnover.overlap, { firstWeek: 1, lastWeek: 2, retained: ['p2'], added: ['p4'], removed: ['p1'] }); eq(evoTurnover.weeks.map(w => w.status), ['partial', 'partial']);

const historyEntry = { leagueId: 'L1', season: 2026, sourceRevision: 'r1', weeks: 1, initialRosters: { 1: ['p1', 'p2'], 2: ['p3', 'p4'] }, completeWeeks: [], transactions: [], rosterSnapshots: [{ week: 1, rosters: { 1: ['p1', 'p2'], 2: ['p3', 'p4'] } }], franchiseMap: { 1: 'f1', 2: 'f2' }, weekEndDates: { 1: '2026-09-10' } };
const histState = { leagueId: 'L1', history: [historyEntry], historyPricer: { playerValue: pid => pid === 'p1' ? 100 : pid === 'p2' ? 200 : 50 } };
const hi1 = DI.historyIntelligence(histState), hi2 = DI.historyIntelligence(histState);
eq(hi1.status, 'partial'); eq(hi1.seasons.length, 1); eq(hi2.cache.builds, 1); eq(hi2.cache.hits, 1); ok(hi1.seasons[0].timeline === hi2.seasons[0].timeline, 'history cache rebuilds never duplicate');
eq(hi1.seasons[0].quality.historyStatus, 'partial'); eq(hi1.seasons[0].quality.membershipStatus, 'verified');
eq(DI.historyIntelligence({ leagueId: 'L1', history: [] }).status, 'unavailable');
const hf = DI.historyForFranchise(histState, '1');
eq(hf.status, 'partial'); eq(hf.latest.season, 2026); eq(hf.latest.evolution.weeks[0].value, 300); eq(hf.latest.evolution.weeks[0].status, 'partial'); eq(hf.latest.evolution.overlap.retained, ['p1', 'p2']);

// Multi-season roster relabelling: same franchise handle maps to each season's local roster id.
const relabelEntries = [
  { leagueId: 'L25', season: 2025, sourceRevision: 'r1', weeks: 1, completeWeeks: [], transactions: [], rosterSnapshots: [{ week: 1, rosters: { 4: ['pA'], 3: ['pB'] } }], franchiseMap: { 4: '1', 3: '2' }, weekEndDates: { 1: '2025-09-11' } },
  { leagueId: 'L26', season: 2026, sourceRevision: 'r2', weeks: 1, completeWeeks: [], transactions: [], rosterSnapshots: [{ week: 1, rosters: { 1: ['pC'], 2: ['pD'] } }], franchiseMap: { 1: '1', 2: '2' }, weekEndDates: { 1: '2026-09-10' } }
];
const relabelPrices = { pA: 100, pB: 200, pC: 300, pD: 400 };
const relabelState = { leagueId: 'L26', history: relabelEntries, historyPricer: { playerValue: pid => relabelPrices[pid] ?? null } };
const rf = DI.historyForFranchise(relabelState, '1');
eq(rf.seasons.map(s => s.season), [2026, 2025]);
eq(rf.seasons[0].evolution.rosterId, '1'); eq(rf.seasons[0].evolution.weeks[0].value, 300);
eq(rf.seasons[1].evolution.rosterId, '4', 'older season resolves the relabelled local roster id');
eq(rf.seasons[1].evolution.weeks[0].value, 100, 'older season values the franchise roster, not another seat');
// A local key with the same number as a franchise handle must not be borrowed when the franchise is absent.
const absentState = { leagueId: 'L26', history: [
  { leagueId: 'L25', season: 2025, sourceRevision: 'r1', weeks: 1, completeWeeks: [], transactions: [], rosterSnapshots: [{ week: 1, rosters: { 1: ['pB'], 3: ['pA'] } }], franchiseMap: { 1: '2', 3: '3' }, weekEndDates: { 1: '2025-09-11' } },
  relabelEntries[1]
], historyPricer: { playerValue: pid => relabelPrices[pid] ?? null } };
const absent = DI.historyForFranchise(absentState, '1');
eq(absent.seasons[1].evolution.rosterId, null, 'absent franchise has no seasonal roster key');
eq(absent.seasons[1].evolution.weeks[0].status, 'unavailable');
eq(absent.seasons[1].evolution.weeks[0].value, null);
// Direct local-roster callers still resolve through the explicit key.
eq(DI.historyEvolution(DI.reconstructTimeline(relabelEntries[0]), { rosterId: '4', franchiseId: '1', priceFn: pid => relabelPrices[pid] ?? null, weekDates: { 1: '2025-09-11' } }).weeks[0].value, 100);

const qbSlots = ['QB', 'RB', 'WR', 'TE', 'FLEX'];
const playersDb = {};
for (const id of ['q1', 'q2', 'q3', 'q4']) playersDb[id] = { position: 'QB' };
for (const id of ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']) playersDb[id] = { position: 'RB' };
for (const id of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8', 'tx1']) playersDb[id] = { position: 'WR' };
for (const id of ['t1', 't2', 't3', 't4']) playersDb[id] = { position: 'TE' };
const rosterIds = { 1: ['q1', 'r1', 'r2', 'w1', 'w2', 't1', 'tx1'], 2: ['q2', 'r3', 'r4', 'w3', 'w4', 't2'], 3: ['q3', 'r5', 'r6', 'w5', 'w6', 't3'], 4: ['q4', 'r7', 'r8', 'w7', 'w8', 't4'] };
const startersBy = { 1: ['q1', 'r1', 'w1', 't1', 'w2'], 2: ['q2', 'r3', 'w3', 't2', 'w4'], 3: ['q3', 'r5', 'w5', 't3', 'w6'], 4: ['q4', 'r7', 'w7', 't4', 'w8'] };
const mrow = (rid, mid, points, ptsMap) => ({ roster_id: rid, matchup_id: mid, points, starters: startersBy[rid], players: rosterIds[rid], players_points: ptsMap });
const fillPts = (rid, v) => Object.fromEntries(rosterIds[rid].map(pid => [pid, v]));
const t1w1 = { q1: 20, r1: 15, r2: 10, w1: 12, w2: 8, t1: 5, tx1: 50 };
const t1w2 = { q1: 10, r1: 5, r2: 20, w1: 15, w2: 12, t1: 8, tx1: 50 };
const matchups = new Map([
  [1, [mrow(1, 1, 60, t1w1), mrow(2, 1, 70, fillPts(2, 14)), mrow(3, 2, 50, fillPts(3, 10)), mrow(4, 2, 40, fillPts(4, 8))]],
  [2, [mrow(1, 1, 50, t1w2), mrow(2, 1, 45, fillPts(2, 9)), mrow(3, 2, 80, fillPts(3, 16)), mrow(4, 2, 30, fillPts(4, 6))]]
]);
const seasonRosters = Object.keys(rosterIds).map(rid => ({ roster_id: Number(rid), taxi: rid === '1' ? ['tx1'] : [], reserve: rid === '1' ? ['w1'] : [] }));
const smInput = { season: 2026, leagueId: 'L1', settings: { start_week: 1, playoff_week_start: 3, league_average_match: 1 }, slots: qbSlots, matchups, seasonRosters, franchiseMap: { 1: 'f1', 2: 'f2', 3: 'f3', 4: 'f4' }, observedThrough: 2, replacementLevels: { QB: 12, RB: 8, WR: 7, TE: 4 }, playersDb };
const plain = o => JSON.parse(JSON.stringify(o));
const sm = Vault.seasonMetrics(smInput);
ok(sm.supported && sm.complete && sm.rows.length === 4);
const t1 = sm.rows.find(r => r.rosterId === '1');
eq(t1.franchiseId, 'f1'); eq(plain(t1.format), { median: true, bestBall: false, slots: qbSlots, teamCount: 4 }); eq(t1.weeksCovered, 2); eq(plain(t1.missingWeeks), []);
eq(plain(t1.h2h), { w: 1, l: 1, t: 0 }); eq(plain(t1.med), { w: 2, l: 0, t: 0 }); eq(plain(t1.record), { w: 3, l: 1, t: 0 }); eq(plain(t1.allPlay), { w: 4, l: 2, t: 0 });
close(t1.expectedH2HWins, 4 / 3, 1e-9, 'independent all-play win share'); eq(t1.expectedMedianWins, 2); eq(t1.actualWins, 3); close(t1.expectedWins, 4 / 3 + 2, 1e-9); close(t1.luck, -1 / 3, 1e-9, 'schedule luck uses all-play expectation');
close(t1.luckSd, Math.sqrt(2 * (2 / 3) * (1 / 3)), 1e-9, 'luck SD under independent weekly H2H shares');
close(t1.pf, 110, 1e-9); close(t1.pa, 115, 1e-9); close(t1.pfPerWeek, 55, 1e-9);
eq(t1.lineup.status, 'known'); eq(t1.lineup.weeks, 2); eq(plain(t1.lineup.missingWeeks), []); eq(t1.lineup.started, 110); eq(t1.lineup.optimal, 127); eq(t1.lineup.benchUsable, 17); close(t1.lineup.efficiencyPct, 100 * 110 / 127, 1e-9);
eq(t1.replacement.status, 'known'); eq(t1.replacement.started, 34); eq(t1.replacement.optimal, 50); eq(t1.replacement.benchUsable, 16); eq(t1.replacement.eligibleSlots, 10); eq(t1.replacement.missingWeeks, 0);
const smNoMedian = Vault.seasonMetrics({ ...smInput, settings: { ...smInput.settings, league_average_match: 0 } });
const t1nm = smNoMedian.rows.find(r => r.rosterId === '1');
eq(plain(t1nm.med), { w: 0, l: 0, t: 0 }); eq(plain(t1nm.record), { w: 1, l: 1, t: 0 }); eq(t1nm.actualWins, 1); close(t1nm.expectedWins, 4 / 3, 1e-9); close(t1nm.luck, -1 / 3, 1e-9, 'without median, expected wins equals H2H share only'); eq(plain(t1nm.allPlay), { w: 4, l: 2, t: 0 });
const smMissing = Vault.seasonMetrics({ ...smInput, matchups: new Map([[1, matchups.get(1)]]) });
const t1m = smMissing.rows.find(r => r.rosterId === '1');
ok(!smMissing.complete); eq(plain(t1m.missingWeeks), [2]); eq(t1m.weeksCovered, 1); eq(t1m.lineup.status, 'partial'); eq(t1m.lineup.weeks, 1); eq(t1m.replacement.status, 'partial'); eq(plain(t1m.record), { w: 1, l: 1, t: 0 }); close(t1m.expectedWins, 2 / 3 + 1, 1e-9);
eq(Vault.seasonMetrics({ ...smInput, slots: ['QB', 'IDP_FLEX'] }).supported, false);
const smBestBall = Vault.seasonMetrics({ ...smInput, settings: { ...smInput.settings, best_ball: 1 } });
eq(smBestBall.rows.find(r => r.rosterId === '1').lineup.status, 'not-applicable'); eq(smBestBall.rows.find(r => r.rosterId === '1').replacement.status, 'not-applicable');

const cardState = { ...state, history: [historyEntry], historyPricer: histState.historyPricer, seasonMetricsByFranchise: new Map([['1', [t1]]]) };
const liveCard = DI.managerScorecard(cardState, '1');
const liveSec = k => liveCard.sections.find(s => s.key === k);
const liveMeas = (k, label) => liveSec(k).measures.find(m => m.label === label);
eq(liveMeas('lineup', 'Full-season lineup measurement').value, '2026 · 2 weeks'); eq(liveMeas('lineup', 'Legal lineup efficiency').value, '86.6%'); eq(liveMeas('lineup', 'Usable bench production').value, '17.0'); eq(liveMeas('lineup', 'Actual minus optimal points').value, '-17.00');
eq(liveMeas('lineup', 'Replacement-level contribution').value, '34.0 started / 50.0 optimal'); ok(liveMeas('lineup', 'Replacement-level contribution').detail.includes('bench gain 16.0'));
eq(liveMeas('luck', 'Full-season record').value, '3–1'); eq(liveMeas('luck', 'All-play record').value, '4–2'); eq(liveMeas('luck', 'Actual vs expected wins').value, '3.0 vs 3.3'); eq(liveMeas('luck', 'Schedule luck').value, '-0.33');
eq(liveMeas('roster', 'Weekly membership evidence').value, '0 verified / 1 partial / 0 disputed / 0 unavailable weeks'); eq(liveMeas('roster', 'Latest verified roster value').value, '300'); eq(liveMeas('roster', 'Players kept from first verified snapshot').value, '2 retained · 0 added · 0 removed'); eq(liveMeas('roster', 'Inherited vs acquired quality').value, 'Not causally separated');
eq(liveMeas('franchise', 'Latest primary account tenure').value, '—'); eq(liveMeas('franchise', 'Primary-manager changes observed').value, '0');
ok(liveCard.highlights.some(h => h.key === 'lineup' && h.text.includes('86.6%'))); ok(liveCard.highlights.some(h => h.key === 'history' && h.text.includes('0 verified, 1 partial')));
const liveHtml = DI.renderScorecardHtml(liveCard);
ok(liveHtml.includes('data-dynasty-details') && liveHtml.includes('Usable bench production') && liveHtml.includes('Full evidence sections'));
ok(liveHtml.includes('data-dynasty-seasons="1"') && liveHtml.includes('Season-by-season trade ledger') && liveHtml.includes('allocated joint wins'), 'scorecard renders the per-season trade ledger');
ok(!liveHtml.includes('undefined') && !liveHtml.includes('NaN'));

// Vault 4.3: waiver activity, renewal evidence and roster durability/bench read.
const waiverTeam = { rosterId: '1', teamName: 'Waiver Team', total: 500, plist: [
  { id: 'p1', name: 'Add One', pos: 'WR', value: 500, ppg: 12, projected: true },
  { id: 'p2', name: 'Add Two', pos: 'RB', value: 0, ppg: 8, projected: true }
], rosterPlayers: ['p1'], lineup: [{ id: 'p1', pos: 'WR', ppg: 12, projected: true }], picks: [{ season: 2027, round: 1, value: 300 }] };
const waiverState = { allGraded: [], teams: [waiverTeam], tradeActivity: [
  { transaction_id: 'w1', type: 'waiver', status: 'complete', roster_ids: ['1'], adds: { p1: '1', p2: '1' }, drops: { p3: '1' }, settings: { waiver_bid: 42 } },
  { transaction_id: 'w2', type: 'free_agent', roster_ids: ['1'], adds: { p3: '1' }, drops: { p2: '1' } }
] };
const wc = DI.managerScorecard(waiverState, '1');
const wm = label => wc.sections.find(s => s.key === 'waivers').measures.find(m => m.label === label);
eq(wm('Waiver / free-agent transactions').value, '2');
eq(wm('Recorded FAAB bids').value, '42'); ok(wm('Recorded FAAB bids').detail.includes('1 of 2 transactions'));
eq(wm('Players added / dropped').value, '3 / 2');
eq(wm('Waiver adds still on roster').value, '1');
eq(wm('Waiver adds currently starting').value, '1'); ok(wm('Waiver adds currently starting').detail.includes('12.0 starter PPG'));
eq(wm('Current market value of retained waiver adds').value, '500');
ok(wc.sections.find(s => s.key === 'waivers').note.includes('not a waiver effectiveness grade'));
const wmNoRoster = DI.managerScorecard({ ...waiverState, teams: [{ ...waiverTeam, rosterPlayers: undefined }] }, '1');
const wm2 = label => wmNoRoster.sections.find(s => s.key === 'waivers').measures.find(m => m.label === label);
eq(wm2('Waiver adds still on roster').value, '—'); eq(wm2('Current market value of retained waiver adds').value, '—');
eq(wm2('Waiver adds currently starting').value, '—');
const rcV43 = DI.rosterConstruction({ teamName: 'Roster X', league: { season: 2026 },
  plist: [
    { id: 'a', name: 'WR A', pos: 'WR', value: 800, age: 26, ppg: 15, projected: true, injury: 'Questionable', avail: '111' },
    { id: 'b', name: 'RB B', pos: 'RB', value: 500, age: 24, ppg: 11, projected: true, avail: '110' },
    { id: 'c', name: 'WR C', pos: 'WR', value: 300, age: 23, ppg: 9, projected: true, injury: 'Out', avail: '100' }
  ],
  lineup: [{ slot: 'WR', id: 'a', name: 'WR A', pos: 'WR', ppg: 15, injury: 'Questionable' }, { slot: 'RB', id: 'b', name: 'RB B', pos: 'RB', ppg: 11 }, { slot: 'FLEX', id: 'd', name: 'Missing', pos: 'TE', ppg: 0, injury: 'Doubtful' }],
  picks: [{ season: 2027, round: 1, value: 400 }] });
eq(rcV43.status, 'ok'); eq(rcV43.availabilityCovered, 3); eq(rcV43.injuryFlags, 2); eq(rcV43.flaggedStarters, 2); eq(rcV43.flaggedStarterValue, 800); eq(rcV43.flaggedStarterUnpriced, 1); eq(rcV43.flaggedBench, 1); eq(rcV43.starterPricedCount, 2); eq(rcV43.benchPricedCount, 1); eq(rcV43.benchTop.name, 'WR C'); eq(rcV43.benchTop.value, 300);
close(rcV43.benchSharePct, 100 * 300 / 1600); close(rcV43.weightedAge, 24.8125, 1e-9); close(rcV43.pickSharePct, 100 * 400 / 2000, 1e-9);
const rcHtml43 = DI.renderConstructionProfileHtml(rcV43);
ok(rcHtml43.includes('Injury-flagged starters') && rcHtml43.includes('Bench-only priced assets') && rcHtml43.includes('800.0 market value flagged') && rcHtml43.includes('1 unpriced') && rcHtml43.includes('Availability/status coverage: 3 of 3 players'));
ok(!rcHtml43.includes('undefined') && !rcHtml43.includes('NaN'));
ok(DI.rosterConstruction(null).flaggedStarters === null && DI.rosterConstruction(null).benchPricedCount === null);

const briefTeam = {
  teamName: 'Alpha <Roster>', total: 8400, startable: { qb: 1, rb: 1, wr: 2, te: 1 }, posCount: { qb: 2, rb: 2, wr: 3, te: 0 },
  plist: [
    { id: 'q1', name: 'QB One', pos: 'QB', value: 2000, ppg: 20, vorp: 8 },
    { id: 'r1', name: 'RB One', pos: 'RB', value: 1800, ppg: 15, vorp: 5 },
    { id: 'r2', name: 'RB Two', pos: 'RB', value: 900, ppg: 11, vorp: 1 },
    { id: 'w1', name: 'WR One', pos: 'WR', value: 1600, ppg: 12, vorp: 2 },
    { id: 'w2', name: 'WR Two', pos: 'WR', value: 700, ppg: 8, vorp: -2 },
    { id: 'b1', name: 'Bench Chip', pos: 'WR', value: 800, ppg: 7, vorp: -3 },
    { id: 'b2', name: 'Bench QB', pos: 'QB', value: 600, ppg: 14, vorp: 1 }
  ],
  lineup: [
    { slot: 'QB', id: 'q1', name: 'QB One', pos: 'QB', ppg: 20, vorp: 8 },
    { slot: 'RB', id: 'r1', name: 'RB One', pos: 'RB', ppg: 15, vorp: 5 },
    { slot: 'WR', id: 'w1', name: 'WR One', pos: 'WR', ppg: 12, vorp: 2 },
    { slot: 'TE', id: '0', pos: '', ppg: 0 },
    { slot: 'FLEX', id: 'w2', name: 'WR Two', pos: 'WR', ppg: 8, vorp: -2 }
  ],
  picks: [{ season: 2027, round: 1, value: 1200 }, { season: 2027, round: 2, value: 500 }, { season: 2028, round: 1, value: 1000 }],
  record: { wins: 3, losses: 1, ties: 0 }, ownershipHistory: [{ year: 2025, primary: 'u1' }, { year: 2026, primary: 'u2' }],
  draftReport: [{ year: 2026, round: 1, name: 'Rookie', covered: 14, starts: 3, points: 21.5 }]
};
const brief = DI.advisorBrief(briefTeam, { history: hf, metrics: t1 });
eq(brief.status, 'actionable'); eq(brief.teamName, 'Alpha <Roster>'); eq(brief.weaknesses.length, 2); eq(brief.weaknesses[0].type, 'empty-slot'); eq(brief.weaknesses[1].name, 'WR Two');
eq(brief.strengths.length, 3); eq(brief.strengths[0].name, 'QB One'); eq(brief.expendable.map(p => p.name), ['RB Two', 'Bench Chip', 'Bench QB']); eq(brief.expendable[0].surplus, true); eq(brief.benchValue, 2300); close(brief.benchSharePct, 100 * 2300 / 8400, 1e-9); eq(brief.opportunityCost, 2300);
eq(brief.draft.count, 3); eq(brief.draft.firsts, 2); eq(brief.draft.value, 2700); eq(brief.draft.years, [{ year: 2027, count: 2, firsts: 1 }, { year: 2028, count: 1, firsts: 1 }]); eq(brief.draft.best.map(p => p.text), ['2027 R1 · 1,200 market value', '2028 R1 · 1,000 market value', '2027 R2 · 500 market value']);
ok(brief.actionItems.some(x => x.includes('Upgrade the weakest projected starting slots') && x.includes('Current shortfall is 2.0 projected PPG'))); ok(brief.actionItems.some(x => x.includes('Expendable bench value: 2,300') && x.includes('27.4% of player market value'))); ok(brief.actionItems.some(x => x.includes('Draft capital: 2 first-round picks and 3 total tradable picks')));
ok(brief.historical && brief.historical.summary.includes('Weekly roster evidence: 0 verified, 1 partial') && brief.historical.summary.includes('Full-season legal lineup efficiency: 86.6%') && brief.historical.summary.includes('Schedule luck: -0.33 wins'));
ok(brief.actionItems.some(x => x.includes('Historical legal lineup efficiency was 86.6%'))); ok(brief.actionItems.some(x => x.includes('Schedule luck was -0.33 wins')));
const briefHtml = DI.renderAdvisorBriefHtml(brief, { title: 'Brief <test>' });
ok(briefHtml.includes('data-advisor-brief="actionable"') && briefHtml.includes('Brief &lt;test&gt;') && briefHtml.includes('data-advisor-history="1"')); ok(briefHtml.includes('Weak projected slots (2)') && briefHtml.includes('Expendable bench assets (3)') && briefHtml.includes('Draft capital (3 picks, 2 firsts)'));
ok(!briefHtml.includes('undefined') && !briefHtml.includes('NaN')); ok(!DI.renderAdvisorBriefHtml(brief).includes('Alpha <Roster>') && DI.renderAdvisorBriefHtml(brief).includes('Alpha &lt;Roster&gt;'));
eq(DI.advisorBrief({ plist: [{ id: 'x' }], lineup: [] }).status, 'unavailable');
eq(DI.advisorBrief(null).status, 'unavailable');
const briefUnavailableHtml = DI.renderAdvisorBriefHtml(DI.advisorBrief(null), { title: 'Empty' });
ok(briefUnavailableHtml.includes('data-advisor-brief="unavailable"') && briefUnavailableHtml.includes('Empty'));
ok(DI.advisorBrief({ ...briefTeam, lineup: [], plist: [] }).status === 'unavailable');

// Vault 4.2: advisor brief compares recommended action with doing nothing and names roster-need targets.
ok(brief.doNothing && brief.doNothing.legalLineupPpg === 55 && brief.doNothing.weakSlotCount === 2 && brief.doNothing.emptySlotCount === 1 && brief.doNothing.shortfallPpg === 2 && brief.doNothing.benchValue === 2300 && brief.doNothing.draftValue === 2700, 'do-nothing baseline records current lineup, weak slots and available budgets');
ok(brief.doNothing.note.includes('Doing nothing') && brief.doNothing.note.includes('leaves weak or empty projected starting slots unresolved'));
eq(brief.tradeTargets.length, 2); eq(brief.tradeTargets[0].slot, 'TE'); eq(brief.tradeTargets[0].type, 'empty-slot'); ok(brief.tradeTargets[0].action.includes('Fill TE with a legal starter'));
eq(brief.tradeTargets[1].slot, 'FLEX'); eq(brief.tradeTargets[1].name, 'WR Two'); eq(brief.tradeTargets[1].currentPpg, 8); eq(brief.tradeTargets[1].replacementPpg, 10); eq(brief.tradeTargets[1].shortfallPpg, 2); ok(brief.tradeTargets[1].action.includes('2.0 below replacement')); eq(brief.tradeTargets[1].benchBudgetValue, 2300); eq(brief.tradeTargets[1].draftBudgetValue, 2700);
ok(brief.actionItems.some(x => x.includes('Compare with doing nothing') && x.includes('55.0 starter PPG') && x.includes('2 weak or empty starting slots') && x.includes('2.0 projected PPG below replacement unresolved')), 'action items explicitly compare with doing nothing');
ok(brief.actionItems.some(x => x.includes('First trade target: TE') && x.includes('Budget evidence: expendable bench 2,300') && x.includes('tradable picks 2,700') && x.includes('not required spend')), 'action item names first roster need and budget options');
ok(briefHtml.includes('data-do-nothing="1"') && briefHtml.includes('Doing nothing:') && briefHtml.includes('55.0 projected starter PPG') && briefHtml.includes('2 weak/empty starting slots') && briefHtml.includes('bench budget 2,300') && briefHtml.includes('pick budget 2,700'), 'brief HTML shows doing-nothing baseline');
ok(briefHtml.includes('Trade targets vs doing nothing (2)') && briefHtml.includes('Fill TE with a legal starter') && briefHtml.includes('Replace WR Two at FLEX'), 'brief HTML shows trade targets');
// Proposed trade vs doing-nothing comparison, using existing counterfactual roster outputs only.
const actionBase = {
  before: { A: { opt: 100, total: 3000, picksValue: 1000 }, B: { opt: 98, total: 3200, picksValue: 1200 } },
  after: { A: { opt: 106, total: 3100, picksValue: 500 }, B: { opt: 94, total: 3100, picksValue: 1700 } },
  resA: { dDepth: 1.5, dPicks: -500, dAge: 1.2, dVorp: 2.1, mode: 'contend' },
  resB: { dDepth: -1, dPicks: 500, dAge: -1.2, dVorp: -2.1, mode: 'rebuild' }
};
const actionOpts = { teamName: 'Alpha <Roster>', brief, improvement: { level: 'good' }, give: [{ value: 1000 }], get: [{ value: 1200 }] };
const action = DI.tradeActionBrief(actionBase, 'A', actionOpts);
eq(action.status, 'ok'); eq(action.decision, 'pursue'); eq(action.label, 'Pursue if price is acceptable'); eq(action.side, 'A'); eq(action.teamName, 'Alpha <Roster>');
eq(action.doNothing.legalLineupPpg, 100); eq(action.doNothing.playerMarketValue, 3000); eq(action.doNothing.draftValue, 1000); eq(action.doNothing.weakSlotCount, 2); eq(action.doNothing.shortfallPpg, 2);
eq(action.proposed.legalLineupPpg, 106); eq(action.proposed.lineupDelta, 6); eq(action.proposed.depthDelta, 1.5); eq(action.proposed.picksDelta, -500); eq(action.proposed.playerValueDelta, 100); eq(action.proposed.totalMarketDelta, -400); eq(action.proposed.ageDelta, 1.2); eq(action.proposed.vorpDelta, 2.1);
eq(action.costs, { outgoingValue: 1000, incomingValue: 1200, netMarketEdge: 200 });
ok(action.reason.includes('Beats doing nothing on +6.0 legal-lineup PPG and +1.5 depth PPG/week') && action.reason.includes('spends 500 in pick value') && action.reason.includes('weak starting slot (TE, FLEX · WR Two)'), 'pursue reason compares doing nothing, draft cost and roster need');
ok(action.summary.includes('Doing nothing 100.0 PPG → proposed 106.0 PPG; +6.0 lineup PPG, +1.5 depth PPG/week'));
ok(action.guardrails.some(x => x.includes('Doing nothing is the baseline')) && action.guardrails.some(x => x.includes('Proposed trade versus doing nothing')) && action.guardrails.some(x => x.includes('Roster need: TE empty, FLEX (WR Two) -2.0 VORP')) && action.guardrails.some(x => x.includes('official grading weights')));
eq(action.layers.fairMarketPrice.netEdge, 200); ok(action.layers.fairMarketPrice.summary.includes('Net listed package edge +200'));
ok(action.layers.strategicUsefulness.summary.includes('+6.0 legal-lineup PPG') && action.layers.strategicUsefulness.summary.includes('+1.5 depth PPG/week'));
ok(action.layers.competitiveImpact.summary.includes('existing verdict good'));
ok(action.layers.longTermInvestment.summary.includes('Age change +1.20') && action.layers.longTermInvestment.summary.includes('pick value -500'));
eq(action.risk.incoming.topSharePct, 100); eq(action.risk.outgoing.topSharePct, 100); eq(action.risk.incoming.missing, 0);
eq(action.retainVsSpend.pickBudget, 1000); eq(action.retainVsSpend.pickSpent, 500); eq(action.retainVsSpend.pickSpendSharePct, 50); eq(action.retainVsSpend.hasLineupOrDepthGain, true);
ok(action.retainVsSpend.text.includes('Spending 500') && action.retainVsSpend.text.includes('50.0% of the 1000 current modeled pick budget') && action.retainVsSpend.text.includes('Justified only if'));
eq(action.alternatives.length, 2); ok(action.alternatives.some(x => x.label === 'Retain the picks'));
ok(action.guardrails.some(x => x.startsWith('Retain vs spend: Spending 500')) && action.guardrails.some(x => x.startsWith('Risk concentration: Incoming largest-asset share 100.0%')));
const actionHtml = DI.renderTradeActionComparisonHtml(action, { title: 'Alpha &lt;Roster&gt; test' });
for (const label of ['data-action-comparison="pursue"', 'Proposed trade vs doing nothing', 'Doing nothing · legal lineup', '100.0 PPG', 'Proposed · legal lineup', '106.0 PPG', '+6.0 PPG vs doing nothing', 'Depth change', '+1.5 PPG/wk', 'Pick capital change', '-500', 'Player market value change', '+100', 'Net package price edge', '+200', 'Weak / empty slots', 'Roster needs checked:', 'TE empty', 'FLEX (WR Two) -2.0 VORP', 'data-retain-spend="1"', 'Retain vs spend picks / alternative:', 'Four decision layers, risk concentration and alternatives', 'Fair market price', 'Strategic usefulness', 'Expected competitive impact', 'Long-term investment consequences', 'Replacement-level delta', '+2.10 VORP', 'Incoming concentration', 'Risk concentration:', 'Retain the picks', 'official grading weights']) ok(actionHtml.includes(label), 'trade action HTML has ' + label);
ok(!actionHtml.includes('undefined') && !actionHtml.includes('NaN'), 'trade action HTML has no bad tokens');
const missingRisk = DI.tradeActionBrief(actionBase, 'A', { ...actionOpts, give: [{ value: NaN }], get: [{ value: 100 }, { value: 300 }] });
ok(missingRisk.risk.outgoing.total === null && missingRisk.risk.outgoing.topSharePct === null && missingRisk.risk.outgoing.missing === 1, 'missing outgoing price makes concentration unavailable');
eq(missingRisk.risk.incoming.topSharePct, 75);
// Decision branches: bad verdict declines, lineup loss with no depth gain declines, tossup gain conditional, no gain no-clear, rebuild pick gain pursue.
eq(DI.tradeActionBrief(actionBase, 'A', { ...actionOpts, improvement: { level: 'bad' } }).decision, 'decline');
const lossBase = { ...actionBase, after: { ...actionBase.after, A: { ...actionBase.after.A, opt: 97 } }, resA: { ...actionBase.resA, dDepth: -0.5 } };
eq(DI.tradeActionBrief(lossBase, 'A', { ...actionOpts, improvement: { level: 'tossup' } }).decision, 'decline'); ok(DI.tradeActionBrief(lossBase, 'A', { ...actionOpts, improvement: { level: 'tossup' } }).reason.includes('Doing nothing projects 3.0 more legal-lineup points per week'));
eq(DI.tradeActionBrief(actionBase, 'A', { ...actionOpts, improvement: { level: 'tossup' } }).decision, 'conditional'); ok(DI.tradeActionBrief(actionBase, 'A', { ...actionOpts, improvement: { level: 'tossup' } }).reason.includes('Beats doing nothing'));
const flatBase = { ...actionBase, after: { ...actionBase.after, A: { ...actionBase.after.A, opt: 100, picksValue: 950 } }, resA: { ...actionBase.resA, dDepth: 0, dPicks: -50 } };
eq(DI.tradeActionBrief(flatBase, 'A', { ...actionOpts, improvement: { level: 'tossup' } }).decision, 'no-clear-lineup-gain'); ok(DI.tradeActionBrief(flatBase, 'A', { ...actionOpts, improvement: { level: 'tossup' } }).guardrails.some(x => x.includes('Roster need: TE empty, FLEX (WR Two) -2.0 VORP'))); ok(DI.tradeActionBrief(flatBase, 'A', { ...actionOpts, brief: null, improvement: { level: 'tossup' } }).guardrails.some(x => x.includes('No below-replacement or empty projected starting slot')));
const flatRetain = DI.tradeActionBrief(flatBase, 'A', { ...actionOpts, improvement: { level: 'tossup' } });
ok(flatRetain.retainVsSpend.text.includes('retaining the picks is the lower-cost alternative'), 'no lineup/depth gain makes retain guardrail explicit');
ok(!JSON.stringify(flatRetain).includes('NaN'));
const rebuildBase = { ...actionBase, after: { ...actionBase.after, A: { ...actionBase.after.A, opt: 100, picksValue: 1600 } }, resA: { ...actionBase.resA, dDepth: 0, dPicks: 600, mode: 'rebuild' } };
eq(DI.tradeActionBrief(rebuildBase, 'A', { ...actionOpts, improvement: { level: 'good' } }).decision, 'pursue');
eq(DI.tradeActionBrief(actionBase, 'B', { teamName: 'Beta', improvement: { level: 'bad' }, brief: null }).decision, 'decline');
eq(DI.tradeActionBrief(null, 'A').status, 'unavailable'); eq(DI.tradeActionBrief({ before: { A: {} } }, 'A').status, 'unavailable'); eq(DI.renderTradeActionComparisonHtml(null), ''); eq(DI.renderTradeActionComparisonHtml(DI.tradeActionBrief(null, 'A')), '');

/* ---- 6. Real research artefacts and independent arithmetic ---- */
const audit = read('data/market-history/dynasty-intelligence-audit.json');
eq(audit.checks.issueCount, audit.checks.issues.length); ok(audit.checks.externalCalls === 0);
const pick = audit.sources.find(s => s.id === 'pick-value-history');
eq(pick.snapshots, read('data/pick-value-history.json').snapshots.length); eq(pick.missingCalendarDays, 4); ok(pick.duplicateDates === 0);
const compAud = audit.sources.find(s => s.id === 'comparables-total');
eq(compAud.rows, 36000); eq(compAud.files, 3);
ok(audit.sources.find(s => s.id === 'relative-timing-summary').playerOnly === true);
ok(audit.sources.find(s => s.id === 'relative-timing-summary').mixedPackagesIncluded === false);
const fullAudit = audit.sources.find(s => s.id === 'full-completed-trade-study-summary');
ok(fullAudit && fullAudit.validationPassed === true && fullAudit.rawArchiveRowsCommitted === false);
eq(fullAudit.sourceRun, 51457011238); eq(fullAudit.artifactId, 17714643022); eq(fullAudit.packages, 6079976); eq(fullAudit.qualified, 616652); eq(fullAudit.mixedPackages, 5220161); eq(fullAudit.mixedQualified, 361903);
const fullStudy = read('data/market-history/dynasty-intelligence-full-study.json');
ok(fullStudy.validation.passed === true && fullStudy.validation.errorCount === 0);
eq(fullStudy.provenance.workflowRunId, 51457011238); eq(fullStudy.provenance.artifactId, 17714643022);
eq(fullStudy.provenance.rawOutcomeCohortRows, 6251); eq(fullStudy.provenance.allowPickProxy, false);
eq(fullStudy.relativeTimingCounts.packages, 6079976); eq(fullStudy.relativeTimingCounts.qualified, 616652); eq(fullStudy.relativeTimingCounts.mixedPackages, 5220161);
eq(fullStudy.relativeTimingCounts.byMix['player-only'].qualified, 254749); eq(fullStudy.relativeTimingCounts.byMix.mixed.qualified, 361903);
eq(fullStudy.relativeTimingCounts.byMix['player-only'].packages + fullStudy.relativeTimingCounts.byMix.mixed.packages, fullStudy.relativeTimingCounts.packages);
eq(fullStudy.relativeTimingCounts.mixedQualificationRatePct, 6.93); eq(fullStudy.relativeTimingCounts.playerOnlyQualificationRatePct, 29.63);
eq(fullStudy.overallTiming.leagueHoldout.length, 3); eq(fullStudy.overallTiming.leagueHoldout.map(r => r.year), [2024, 2025, 2026]);
for (const row of fullStudy.overallTiming.leagueHoldout) {
  for (const h of row.horizons) {
    eq(h.wins + h.losses + h.ties, h.observed);
    close(h.dipWinPct, 100 * h.wins / h.observed, 0.011, 'holdout dip win percent independent');
    ok(h.observed <= h.mature && h.mature <= row.trades);
    if (h.days <= 30) ok(h.dipWinPct < 50, 'no relative-laggard edge at 7/30 days in holdout');
  }
}
for (const row of fullStudy.overallTiming.leagueHoldout) ok(row.horizons.find(h => h.days === 90).dipWinPct < 50);
ok(fullStudy.overallTiming.leagueHoldout.find(r => r.year === 2026).horizons.find(h => h.days === 90).observed < fullStudy.overallTiming.leagueHoldout.find(r => r.year === 2026).trades, '2026 90-day coverage is partly immature');
for (const shape of ['playerOnly', 'mixed']) {
  const rows = fullStudy.assetsTiming.formats.sf[shape];
  eq(rows.length, 3);
  for (const row of rows) {
    for (const h of row.horizons) close(h.dipWinPct, 100 * h.wins / h.observed, 0.011, 'sf mixed/player-only holdout rate independent');
    ok(row.horizons.find(h => h.days === 7).dipWinPct < 50 && row.horizons.find(h => h.days === 30).dipWinPct < 50, 'outside edge at 7/30 days in sf asset cohorts');
  }
}
ok(fullStudy.findings.actionablePromotion.includes('None')); ok(fullStudy.findings.coverageLimit.includes('not the complete population'));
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
ok(research.findings.fullArchiveStudy.validation.passed === true && research.findings.fullArchiveStudy.provenance.workflowRunId === 51457011238);
ok(research.findings.fullArchiveStudy.findings.mixedPackageRelativeTiming.includes('does not show a reliable'));
ok(research.limitations.some(x => x.includes('616,652 of 6,079,976')));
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
/* Independent recount of comparable categories and observed player-only counts.
   The strategy research receipt is a dated snapshot: full recount equality is required
   only while the checked-in comparables still match the receipt's recorded source digests.
   Scheduled comparable refreshes legitimately add rows without rewriting the receipt, so
   on a newer snapshot we still check the current rows for invalid mixed outcomes. */
const comparablesSnapshotCurrent = JSON.stringify(research.sources.comparables.digest) === JSON.stringify(['2024', '2025', '2026'].map(y => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'data/market-history/comparables/' + y + '.json'))).digest('hex').slice(0, 16)));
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
ok(Array.isArray(research.sources.comparables.digest) && research.sources.comparables.digest.length === 3, 'research receipt records comparable source digests');
eq(mixedWithOutcome, 0, 'mixed rows in bounded public comparables have no published outcomes');
const h90 = research.findings.comparables.horizons[0];
if (comparablesSnapshotCurrent) {
  eq(research.findings.comparables.mixedRowsNoOutcome, mixed);
  eq(research.findings.comparables.playerOnlyPricedRows, pricedPlayerOnly);
  eq(research.findings.comparables.horizons[0].observed, observed90);
  eq(mixed, 30897);
  eq(h90.decisive, cat90.decisive);
  close(h90.favoriteHeldPct, 100 * cat90.held / cat90.decisive, 0.011);
  close(h90.laggardNarrowedNoReversalPct, 100 * cat90.narrow / cat90.decisive, 0.011);
  close(h90.laggardClosedGapToNearEvenPct, 100 * cat90.closed / cat90.decisive, 0.011);
  close(h90.laggardReversedPct, 100 * cat90.reversed / cat90.decisive, 0.011);
}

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

/* ---- 8. Live production validation receipt (Gold + four historical league-seasons) ---- */
const live = read('data/market-history/dynasty-intelligence-live-validation.json');
ok(live.passed === true && Object.values(live.checks).every(Boolean), 'live validation receipt checks all pass');
eq(live.gold.leagueId, '1313454100225990656'); eq(live.gold.focus.team, 'Skat Pack'); eq(live.gold.focus.rosterId, '1');
eq(live.gold.pipeline.requests, { remote: 51, local: 11, total: 62 }); eq(live.gold.history.derivedRequests, { remote: 0, local: 0 });
eq(live.gold.pipeline.history[0].snapshots, 14); eq(live.gold.pipeline.history[0].transactions, 196); eq(live.gold.pipeline.history[0].draftResults, 340); eq(live.gold.history.verifiedMembershipWeeks, 14); eq(live.gold.history.disputedWeeks, 0);
eq(live.gold.season.record, { w: 21, l: 7, t: 0 }); eq(live.gold.season.h2h, { w: 10, l: 4, t: 0 }); eq(live.gold.season.med, { w: 11, l: 3, t: 0 }); eq(live.gold.season.allPlay, { w: 93, l: 33, t: 0 });
close(live.gold.season.expectedWins, 64 / 3, 1e-9); close(live.gold.season.luck, -1 / 3, 1e-9);
ok(live.gold.season.complete === true && live.gold.season.lineup.status === 'known' && live.gold.season.replacement.status === 'known');
eq(live.gold.season.lineup.weeks, 14); eq(live.gold.season.lineup.started, 2408); eq(live.gold.season.lineup.optimal, 2807.72); close(live.gold.season.lineup.efficiencyPct, 100 * 2408 / 2807.72, 1e-6);
eq(live.gold.history.valuedWeeks || live.gold.history.seasons[0].valuedWeeks, 9); eq(live.gold.history.seasons[0].missingWeeks, 5); ok(live.gold.history.spotCheck.matches === true && live.gold.history.spotCheck.engineValue === 131490);
eq(live.gold.market.focusTrades, 23); eq(live.gold.market.pricedAtTrade, 23); eq(live.gold.market.marketVerified, 19); eq(live.gold.market.unresolvedRights, 11); eq(live.gold.chains.accounting.trades, 23); eq(live.gold.chains.accounting.everyTradeOnce, true); eq(live.gold.chains.chainCount, 3);
eq(live.gold.portfolio.weeks, 14); eq(live.gold.portfolio.head, -1); eq(live.gold.portfolio.median, 1); eq(live.gold.portfolio.withHead, 10); eq(live.gold.portfolio.withMedian, 11); eq(live.gold.portfolio.withoutHead, 11); eq(live.gold.portfolio.withoutMedian, 10);
eq(live.gold.draft.picksOwned, 11); eq(live.gold.draft.firsts, 2); eq(live.gold.advisor.status, 'actionable'); ok(live.gold.advisor.actionItems.length >= 3); ok(live.gold.advisor.actionItems.some(x => x.includes('11 total tradable picks')));
ok(live.gold.verification.rawScoreRecompute.mismatches.length === 0); ok(live.gold.verification.lineup.matches === true); ok(live.gold.verification.lineup.weeks === 14); eq(live.gold.verification.lineup.started, 2408); eq(live.gold.verification.lineup.optimal, 2807.72);
eq(live.historical.leagues.length, 4); ok(live.historical.leagues.every(r => r.checks.zeroMismatches && r.checks.complete && r.checks.supported && r.checks.zeroMissingWeeks)); ok(live.historical.leagues.every(r => r.independent.mismatches.length === 0));
ok(live.historical.leagues.some(r => r.key === 'gold8_2025' && r.config.teams === 8 && r.config.superflex === true && r.config.medianGames === true));
ok(live.historical.leagues.some(r => r.key === 'montana2025' && r.config.teams === 10 && r.config.superflex === false && r.config.medianGames === false));
eq(live.historical.leagues.find(r => r.key === 'gold8_2025').engine.focusSample.record, { w: 21, l: 7, t: 0 });
eq(live.historical.leagues.find(r => r.key === 'montana2025').engine.focusSample.med, { w: 0, l: 0, t: 0 });
eq(live.historical.turnovers.length, 2); ok(live.historical.turnovers.some(t => t.retained === 7 && t.departed === 1 && t.vacantAfter === 1)); ok(live.historical.turnovers.some(t => t.retained === 9 && t.newManagers === 1 && t.departed === 1));
ok(live.requests.goldPipeline.remote === 51 && live.requests.goldPipeline.local === 11); ok(live.performance.peakRssMB > 0 && live.performance.peakRssMB < 2000);
ok(live.limitations.some(x => x.includes('not a representative league')) && live.limitations.some(x => x.includes('snapshot-verified')));

/* ---- 9. Roster construction profile (priced inputs only, no composite score) ---- */
const rcTeam={teamName:'Construction Test',plist:[
  {id:'1',name:'QB One',pos:'QB',value:4000,age:30},
  {id:'2',name:'RB One',pos:'RB',value:3000,age:26},
  {id:'3',name:'WR One',pos:'WR',value:2000,age:24},
  {id:'4',name:'WR Two',pos:'WR',value:1000,age:22},
  {id:'5',name:'Bench RB',pos:'RB',value:1000,age:23},
  {id:'6',name:'Unpriced TE',pos:'TE',value:null,age:28},
  {id:'7',name:'Kicker',pos:'K',value:500,age:31},
  {id:'8',name:'No age',pos:'WR',value:500}
],lineup:[{id:'1'},{id:'2'},{id:'3'}],picks:[{season:2027,round:1,value:2000,original:1},{season:2028,round:2,value:null,original:1}]};
const rc=DI.rosterConstruction(rcTeam,{season:'2026'});
eq(rc.status,'ok'); eq(rc.playerValue,12000); eq(rc.pickValue,2000); eq(rc.totalValue,14000); eq(rc.pricedPlayers,7); eq(rc.totalPlayers,8); eq(rc.pricedPicks,1); eq(rc.pickCount,2);
close(rc.top3SharePct,100*9000/12000,1e-9); close(rc.benchSharePct,100*3000/12000,1e-9); close(rc.pickSharePct,100*2000/14000,1e-9);
eq(rc.positions.map(x=>x.pos),['QB','RB','WR','OTHER']); eq(rc.positions.find(x=>x.pos==='WR').value,3500); close(rc.positions.find(x=>x.pos==='WR').sharePct,100*3500/12000,1e-9);
const expectedAge=(4000*30+3000*26+2000*24+1000*22+1000*23+500*31+500*0)/(12000+0); // last WR has no age -> excluded from both numerator and denominator
const agedValue=4000+3000+2000+1000+1000+500;
close(rc.weightedAge,(4000*30+3000*26+2000*24+1000*22+1000*23+500*31)/agedValue,1e-9);
const rcNoLineup=DI.rosterConstruction({...rcTeam,lineup:[]},{});
ok(rcNoLineup.benchSharePct===null && rcNoLineup.status==='ok');
eq(DI.rosterConstruction(null,{}).status,'unavailable');
const rcHtml=DI.renderConstructionProfileHtml(rc); ok(rcHtml.includes('data-construction-profile="ok"') && rcHtml.includes('Top-3 concentration') && rcHtml.includes('75.0%'));
ok(DI.renderConstructionProfileHtml(null).includes('unavailable'));

console.log('Dynasty intelligence checks passed (' + checks + ' assertions; cache build+2 lookups ' + cacheMs.toFixed(3) + ' ms).');
