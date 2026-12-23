#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DI = require('../dynasty-intelligence.js');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
let checks = 0;
const close = (a, b, eps = 1e-6, msg = '') => { assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps, (msg || '') + ` expected ${b}, got ${a}`); checks++; };
const ok = (v, msg = '') => { assert.ok(v, msg); checks++; };
const eq = (a, b, msg = '') => { assert.deepEqual(a, b, msg); checks++; };

/* ---- Evidence tiers ---- */
const priced = { valuedAt: 'trade', anyMissingValue: false, fairness: { overallPct: 5 }, marketTiming: { A: [] }, historicalEvidence: { replay: 'replayed' }, competitiveContext: { A: { title: 'champion' }, B: { title: 'not champion' } } };
eq(DI.evidenceTier(priced).tier, 'A'); eq(DI.evidenceTier(priced).rosterVerified, true);
eq(DI.evidenceTier({ ...priced, competitiveContext: null }).tier, 'B');
eq(DI.evidenceTier({ ...priced, historicalEvidence: null }).tier, 'C');
eq(DI.evidenceTier({ ...priced, valuedAt: 'today' }).tier, 'D');
eq(DI.evidenceTier({ ...priced, anyMissingValue: true }).tier, 'D');
eq(DI.evidenceTier(null).tier, 'D');
ok(DI.evidenceTier({ ...priced, valuedAt: 'today' }).reasons.length > 0, 'D must explain missing evidence');

/* ---- Weekly roster reconstruction and strict unknown handling ---- */
const txTrade = { transaction_id: 'tx1', status: 'complete', type: 'trade', week: 2, created: 1000, adds: { p3: 1, p1: 2 }, drops: { p1: 1, p3: 2 }, draft_picks: [{ season: 2027, round: 2, roster_id: 2, previous_owner_id: 2, owner_id: 1 }] };
const recon = DI.reconstructTimeline({
  season: 2026, weeks: 3,
  initialRosters: { 1: ['p1', 'p2'], 2: ['p3', 'p4'] },
  transactions: [txTrade, { transaction_id: 'pending', status: 'pending', week: 2, created: 1001 }],
  rosterSnapshots: [{ week: 3, rosters: { 1: ['p2', 'p3', 'p1'], 2: ['p4'] } }],
  draftResults: [{ season: 2027, round: 2, roster_id: 2, player_id: 'rookie9', by_roster_id: 2 }]
});
eq(recon.status, 'known'); eq(recon.unknownWeeks, []); eq(recon.conflicts, []);
eq(recon.weeks[0].rosters['1'], ['p1', 'p2']);
eq(recon.weeks[1].rosters['1'], ['p2', 'p3']); eq(recon.weeks[1].rosters['2'], ['p1', 'p4']);
eq(recon.weeks[2].source, 'snapshot'); eq(recon.transactionsApplied.length, 1); eq(recon.transactionsIgnored.length, 1);
eq(recon.pickLedger[0].owner, '1'); eq(recon.pickLedger[0].originalRosterId, '2'); eq(recon.pickLedger[0].drafted.playerId, 'rookie9');

const unknown = DI.reconstructTimeline({ season: 2026, weeks: 3, transactions: [txTrade] });
eq(unknown.status, 'unknown'); eq(unknown.weeks.every(w => w.known === false && w.rosters === null), true); eq(unknown.unknownWeeks, [1, 2, 3]);
eq(unknown.pickLedger[0].owner, '1', 'pick changes survive unknown roster membership');
eq(DI.rosterValue(unknown.weeks[0], () => 100), { status: 'unknown', total: null, missing: [], priced: 0 });
const fullValue = DI.rosterValue(recon.weeks[0], pid => ({ p1: 100, p2: 50, p3: 10, p4: 10 }[pid] ?? null));
eq(fullValue.status, 'known'); eq(fullValue.total, 170);
const partial = DI.rosterValue(recon.weeks[0], pid => pid === 'p1' ? 100 : null);
eq(partial.status, 'partial'); eq(partial.total, null); eq(partial.missing, ['p2', 'p3', 'p4']);

const conflictRecon = DI.reconstructTimeline({
  season: 2026, weeks: 2, initialRosters: { 1: ['p1'], 2: ['p2'] },
  transactions: [{ transaction_id: 'bad', status: 'complete', week: 2, created: 5, adds: { p1: 2 }, drops: { p1: 1 }, draft_picks: [{ season: 2027, round: 1, roster_id: 2, previous_owner_id: 2, owner_id: 1 }] }],
  rosterSnapshots: [{ week: 2, rosters: { 1: ['p1'], 2: ['p2'] } }]
});
ok(conflictRecon.conflicts.some(c => c.issue === 'transaction-add-missing-from-snapshot'), 'contradictory snapshot must be flagged');
ok(conflictRecon.conflicts.some(c => c.issue === 'pick-transfer-missing-owner') === false);
const dupSnapshot = DI.reconstructTimeline({ season: 2026, weeks: 1, rosterSnapshots: [{ week: 1, rosters: { 1: ['p1', 'p2'], 2: ['p2'] } }] });
ok(dupSnapshot.conflicts.some(c => c.issue === 'player-on-two-rosters'), 'duplicate player custody must be flagged');

/* ---- Synthetic trade investment, checked against hand arithmetic ---- */
const mk = (id, toA, toB, created, extra = {}) => ({
  created, valuedAt: 'trade', anyMissingValue: false, fairness: { overallPct: 10 },
  tx: { transaction_id: id, season: '2026', draft_picks: [], ...(extra.tx || {}) },
  teamA: { rosterId: '1', teamName: 'Alpha' }, teamB: { rosterId: '2', teamName: 'Beta' },
  toA, toB, ...extra.g
});
const g1 = mk('t1',
  [{ type: 'player', id: 'p1', name: 'Player One', value: 1000 }],
  [{ type: 'player', id: 'p2', name: 'Player Two', value: 900 }], 1000,
  {
    g: {
      marketReturn: { A: { then: 1000, now: 1200, change: 200, edgeNow: 80, swing: 40 }, B: { then: 900, now: 700, change: -200, edgeNow: -80, swing: -40 } },
      marketTiming: {
        A: [{ type: 'player', id: 'p1', base: { value: 1000, date: '2026-01-10' }, prior30: 0, priorDate: '2025-12-11', range: { low: 800, high: 1200, position: 10 }, horizons: [{ days: 30, mature: true, value: { value: 1100, date: '2026-02-09' }, change: 10 }] }],
        B: [{ type: 'player', id: 'p2', base: { value: 900, date: '2026-01-10' }, prior30: 0, priorDate: '2025-12-11', range: { low: 600, high: 1000, position: 90 }, horizons: [{ days: 30, mature: true, value: { value: 880, date: '2026-02-09' }, change: -2.22 }] }]
      },
      pickTiming: { A: [], B: [] },
      realizedImprovement: { A: { deltaPpg: 2.5, weeks: 6, totalDelta: 15 }, B: { deltaPpg: -1.0, weeks: 6, totalDelta: -6 } },
      _observedImprovement: { A: { ppgDelta: 2.0 }, B: { ppgDelta: -0.5 } },
      competitiveContext: { A: { title: 'champion' }, B: { title: 'not champion' } },
      allocatedOutcome: { A: { regular: { weeks: 4, head: 1.2, median: 0.8 }, playoff: { weeks: 1, head: 0.5 } }, B: { regular: { weeks: 4, head: -1.2, median: -0.8 }, playoff: { weeks: 1, head: -0.5 } } },
      gameLedger: { A: { weekly: [] }, B: { weekly: [] } },
      assetLineage: { A: { roots: [{ asset: 'player:p1' }] }, B: { roots: [{ asset: 'player:p2' }] } },
      historicalEvidence: { replay: 'replayed' }
    }
  });
const invA = DI.tradeInvestment(g1, 'A');
eq(invA.coverage.tier, 'A'); eq(invA.market.edgeAtTrade, 100); eq(invA.market.edgeNow, 80); eq(invA.market.relativeSwing, 40);
close(invA.timing.packageInitialGap, 200 * 100 / 1900, 1e-6, 'initial gap');
close(invA.timing.packageMomentum.received, 0, 1e-9); close(invA.timing.horizons[0].swing, 200 * 220 / 1980 - 200 * 100 / 1900, 1e-6, '30d package swing');
eq(invA.timing.boughtLowerQuarter, 1); eq(invA.timing.soldUpperQuarter, 1);
eq(invA.outgoing.horizons.length, 1); eq(invA.outgoing.horizons[0].base, 900); eq(invA.outgoing.horizons[0].valueAfter, 880);
close(invA.outgoing.horizons[0].netChange, -20); close(invA.outgoing.horizons[0].netReturnPct, -100 * 20 / 900, 1e-6); close(invA.outgoing.horizons[0].avoidedLoss, 20);
eq(invA.production.deltaPpg, 2.5); eq(invA.production.weeks, 6); eq(invA.production.observedPpgDelta, 2.0);
eq(invA.competition.allocatedWins, 2.5); eq(invA.competition.title, 'champion');
eq(invA.picks.unresolved.length, 0); eq(invA.legacy.roots, 1);
const invB = DI.tradeInvestment(g1, 'B');
eq(invB.market.edgeAtTrade, -100); eq(invB.outgoing.horizons[0].netChange, 100); close(invB.outgoing.horizons[0].missedGain, 100); close(invB.outgoing.horizons[0].avoidedLoss, 0);
const unpricedG = { ...g1, valuedAt: 'today', anyMissingValue: true };
const invD = DI.tradeInvestment(unpricedG, 'A');
eq(invD.coverage.tier, 'D'); eq(invD.market.edgeAtTrade, null); eq(invD.market.edgeNow, null);

/* ---- Connected chains, no double counting ---- */
const g2 = mk('t2',
  [{ type: 'player', id: 'p9', name: 'Other', value: 500 }],
  [{ type: 'player', id: 'p1', name: 'Player One', value: 1300 }], 2000,
  { g: { marketReturn: { A: { then: 500, now: 500, edgeNow: -800 }, B: { then: 1300, now: 1300, edgeNow: 800 } } }, tx: { draft_picks: [{ season: 2028, round: 1, roster_id: 2, previous_owner_id: 2, owner_id: 1 }] } });
const g2A = { ...g2, teamB: { rosterId: '1', teamName: 'Alpha' }, teamA: { rosterId: '3', teamName: 'Gamma' }, toA: g2.toB, toB: g2.toA, tx: { ...g2.tx, draft_picks: [{ season: 2028, round: 1, roster_id: 2, previous_owner_id: 1, owner_id: 3 }] } };
const chain = DI.tradeChains([g1, g2A], '1');
eq(chain.transactions, 2); eq(chain.edges.length, 1); eq(chain.edges[0].asset, 'player:p1'); eq(chain.edges[0].fromTrade, 't1'); eq(chain.edges[0].toTrade, 't2');
eq(chain.openAssets.length, 1); eq(chain.openAssets[0].name, 'Other');
eq(chain.nodes.length, 2, 'an asset moved through two trades appears in both nodes once');

/* ---- Manager report card: separate sections, explicit limitations, HTML safety ---- */
const state = {
  allGraded: [g1, g2A], teams: [{ rosterId: '1', teamName: 'Alpha <script>', ownerId: 'u1', draftReport: [{ starts: 3, points: 21.5 }] }],
  tradeActivity: [{ transaction_id: 't1', roster_ids: ['1', '2'] }, { transaction_id: 't2', roster_ids: ['1', '3'] }],
  pendingTrades: [{ transaction_id: 'px', roster_ids: ['1'] }],
  managerPortfolio: new Map([['1', { head: 2, median: 1, weeks: 8 }]]),
  managerPlayoffPortfolio: new Map([['1', { weekly: [{ head: 0.5 }] }]])
};
const card = DI.managerScorecard(state, '1');
eq(card.rosterId, '1'); eq(card.identity.tradesIncluded, 2); eq(card.identity.pendingCount, 1);
eq(card.sections.map(s => s.key), ['trading', 'timing', 'preservation', 'production', 'draft', 'roster', 'lineup', 'depth', 'competition', 'playoffs', 'championship', 'luck', 'evidence']);
ok(!JSON.stringify(card).includes('NaN'), 'no NaN in report card');
ok(card.sections.find(s => s.key === 'competition').measures.find(m => m.label === 'Allocated regular wins').value === '+3.00');
eq(card.sections.find(s => s.key === 'draft').measures.find(m => m.label === 'Net picks in recorded trade details').value, '-1');
eq(card.sections.find(s => s.key === 'lineup').measures.find(m => m.label === 'Points left on bench').value, '—');
const html = DI.renderScorecardHtml(card);
ok(html.includes('data-dynasty-report="1"') && html.includes('Franchise intelligence report') && html.includes('No composite score'));
ok(!html.includes('<script>') && html.includes('&lt;script&gt;'), 'team name must be escaped');
ok(!html.includes('undefined') && !html.includes('NaN'), 'HTML must not leak undefined/NaN');

/* ---- Real-data receipts: invariants and independent recomputation ---- */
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
  close(h.favoriteHeldPct + h.laggardImprovedPct, 100, 0.02, 'decisive split');
}
/* Independent recount of 90-day observed player-only comparables. */
let observed90 = 0, pricedPlayerOnly = 0, mixed = 0, mixedWithOutcome = 0;
for (const y of [2024, 2025, 2026]) {
  const d = read('data/market-history/comparables/' + y + '.json');
  for (const r of d.rows) {
    const isMixed = [...r[4], ...r[5]].some(x => typeof x === 'string' && x.startsWith('p20'));
    if (isMixed) { mixed++; if (r[7] && r[7].some(Array.isArray)) mixedWithOutcome++; continue; }
    if (r[6] && r[6].every(v => Number.isFinite(v) && v > 0)) { pricedPlayerOnly++; if (Array.isArray(r[7]?.[0]) && r[7][0].every(Number.isFinite)) observed90++; }
  }
}
eq(research.findings.comparables.mixedRowsNoOutcome, mixed);
eq(research.findings.comparables.playerOnlyPricedRows, pricedPlayerOnly);
eq(research.findings.comparables.horizons[0].observed, observed90);
eq(mixed, 30895); eq(mixedWithOutcome, 0, 'mixed rows in bounded public comparables have no published outcomes');

/* ---- Real-league case receipt ---- */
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

console.log('Dynasty intelligence checks passed (' + checks + ' assertions).');
