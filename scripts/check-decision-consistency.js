#!/usr/bin/env node
'use strict';
/* Cross-tool consistency regressions for Vault 4.3 decision intelligence.
   Covers shared lineup/projection handling, K/DEF future outlook, unpriced
   Coach/Negotiation handling, verified title context and missing values. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadVault } = require('./lib-market');
const V = loadVault();
const DI = require('../dynasty-intelligence.js');
const outcomes = require('../trade-outcomes.js');
const RosterPlan = require('../roster-plan.js')(V, { QB: [30], RB: [26], WR: [27], TE: [28] });
const eq = (a, b, m) => assert.deepEqual(a, b, m);
const ok = (v, m) => assert.ok(v, m);

/* ---- 1. Missing projections are not zero in the shared lineup engine ---- */
const lineup = V.optimalLineupDetail([
  { id: 'a', pos: 'WR', ppg: 10, projected: true },
  { id: 'b', pos: 'RB', ppg: 0, projected: false },
  { id: 'c', pos: 'WR', ppg: 8, projected: true }
], ['WR', 'RB', 'FLEX']);
eq(lineup.total, 18, 'unprojected players cannot fill a lineup slot as zero');
eq(lineup.starters.filter(s => s.id).map(s => s.id), ['a', 'c']);
eq(lineup.unfilledSlots, 1);
eq(lineup.missingProjections, 1);
const explicitZero = V.optimalLineupDetail([{ id: 'z', pos: 'WR', ppg: 0, projected: true }], ['WR']);
eq(explicitZero.starters[0].id, 'z', 'an explicit projected zero remains a valid starter');
eq(explicitZero.unfilledSlots, 0);
const weekly = V.seasonLineupDetail([
  { id: 'w1', pos: 'WR', ppg: 10, projected: true, avail: '1'.repeat(18) },
  { id: 'rb0', pos: 'RB', ppg: 0, projected: false, avail: '1'.repeat(18) }
], ['WR', 'RB'], [1]);
eq(weekly.total, 10);
eq(weekly.starters.find(s => s.slot === 'RB').id, null);
console.log('PASS shared lineup excludes missing projections and reports unfilled slots');

/* ---- 2. K/DEF leagues keep a future outlook (no false uncertain rank) ---- */
V._lineupWeeks = [];
const slots = ['QB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'];
function player(id, pos, ppg, age, value) { return { id, pos, ppg, age, value, projected: true, name: id }; }
function buildTeam(rosterId, offset) {
  return {
    rosterId, ownerId: 'u' + rosterId, teamName: 'Team ' + rosterId, record: { wins: 8, losses: 6, ties: 0 }, playoffTeams: 2,
    picks: [{ season: 2027, round: 1, value: 3000 }, { season: 2028, round: 1, value: 2000 }],
    plist: [
      player('qb' + rosterId, 'QB', 20 - offset, 27, 5000),
      player('rb' + rosterId, 'RB', 17 - offset, 25, 4500),
      player('wr1' + rosterId, 'WR', 16 - offset, 24, 4200),
      player('wr2' + rosterId, 'WR', 13 - offset, 26, 3000),
      player('te' + rosterId, 'TE', 11 - offset, 27, 2500),
      player('k' + rosterId, 'K', 9, 30, 300),
      player('def' + rosterId, 'DEF', 8, 30, 300)
    ]
  };
}
const teams = [buildTeam(1, 0), buildTeam(2, 2), buildTeam(3, 3), buildTeam(4, 5)];
const field = teams.map(t => RosterPlan.snapshot(t, slots));
ok(field.every(s => s.points != null && s.covered), 'K/DEF rosters have a complete snapshot');
const outlook = RosterPlan.outlook(field[0], field, slots, 2026);
ok(outlook.rows.every(r => Number.isInteger(r.rank)), 'K/DEF slots must not null all future ranks: ' + JSON.stringify(outlook.rows));
ok(outlook.trend !== 'uncertain', 'K/DEF slots keep a determined outlook trend: ' + outlook.trend);
const missingAge = buildTeam(1, 0);
missingAge.plist.find(p => p.id === 'rb1').age = 0;
const missingField = [missingAge, ...teams.slice(1)].map(t => RosterPlan.snapshot(t, slots));
ok(RosterPlan.outlook(missingField[0], missingField, slots, 2026).rows.some(r => r.rank === null), 'a skill player with unknown age still withholds future rank');
console.log('PASS K/DEF future outlook and missing-age guard');

/* ---- 3. Unpriced assets are unavailable in core, Coach and Negotiation ---- */
const mixed = V.marketSideValues([{ type: 'player', value: 5000, pos: 'WR' }, { type: 'player', value: 0, pos: 'RB' }], [{ type: 'player', value: 4000, pos: 'QB' }], { market: false });
eq(mixed.priced, false); eq(mixed.pricedA, false); eq(mixed.pricedB, true); eq(mixed.missingA, 1); eq(mixed.missingB, 0);
const fullyPriced = V.marketSideValues([{ type: 'player', value: 5000, pos: 'WR' }], [{ type: 'player', value: 4000, pos: 'QB' }], { market: false });
eq(fullyPriced.priced, true); eq(fullyPriced.missingA, 0); eq(fullyPriced.missingB, 0);

const coachSrc = fs.readFileSync(path.join(__dirname, '..', 'coach.js'), 'utf8');
const priceStart = coachSrc.indexOf('const coachKtcPct');
const priceEnd = coachSrc.indexOf('// Not asking for the other team', priceStart);
ok(priceStart >= 0 && priceEnd > priceStart, 'Coach price helpers found');
const coachCtx = {
  Vault: { marketSideValues: () => ({ valueA: 1000, valueB: 900, priced: false }), ktcSideValues: () => ({ valueA: 1000, valueB: 900 }) },
  VAULT_CONFIG: { FAIR_PCT: 14, LOPSIDED_PCT: 25 }
};
const priceFns = vm.runInNewContext(coachSrc.slice(priceStart, priceEnd) + ';({coachKtcPct,coachTvPct,coachPriceFair})', coachCtx);
eq(priceFns.coachPriceFair([{ value: 1000 }], [{ value: 900 }], 'win'), false, 'unpriced offer cannot be Fair in Coach');
const valueStart = coachSrc.indexOf('const coachValuePct');
const valueEnd = coachSrc.indexOf('\n', valueStart);
ok(valueStart >= 0 && valueEnd > valueStart, 'Coach value helper found');
const coachValuePct = vm.runInNewContext(coachSrc.slice(valueStart, valueEnd) + ';coachValuePct', coachCtx);
eq(coachValuePct({ give: [{}], get: [{}] }), null, 'Coach value percentage is unknown for unpriced assets');
const workStart = coachSrc.indexOf('function coachWorkRead');
const workEnd = coachSrc.indexOf('// Among trades at the same level', workStart);
ok(workStart >= 0 && workEnd > workStart, 'Coach work read found');
const coachWorkRead = vm.runInNewContext(coachSrc.slice(workStart, workEnd) + ';coachWorkRead', {
  coachJudged: () => ({ accepts: true, an: { pndPriced: false }, will: 5, ask: 1 }),
  coachTheyTake: () => true, improvementOf: () => ({ level: 'good' }), coachScore: () => 1,
  coachValuePct: () => null, VAULT_CONFIG: { FAIR_PCT: 14 }
});
const cr = coachWorkRead({}, { partner: {}, give: [{ value: 1 }], get: [{ value: 1 }], option: 'win' });
eq(cr.priced, false); eq(cr.you, null); eq(cr.room, null); eq(cr.yes, false);
ok(coachSrc.includes("Unavailable — at least one asset has no usable market price"), 'Coach shows the shared unpriced state');

const negSrc = fs.readFileSync(path.join(__dirname, '..', 'negotiation.js'), 'utf8');
const judgeStart = negSrc.indexOf('function negJudgeFor');
const judgeEnd = negSrc.indexOf('// The manager\'s reply', judgeStart);
ok(judgeStart >= 0 && judgeEnd > judgeStart, 'Negotiation judge found');
const negJudgeFor = vm.runInNewContext(negSrc.slice(judgeStart, judgeEnd) + ';negJudgeFor', {
  Vault: { marketSideValues: () => ({ valueA: 1000, valueB: 900, priced: false }), acceptTolerance: () => 0, escapeHtml: s => s },
  computeTradeAnalysis: () => ({ fairness: { value: -9 }, pndPriced: false, rosterFit: { B: 0 }, timelineFit: { B: 0 }, heads: { A: 'A' } }),
  VAULT_CONFIG: { ROSTER_FIT_SCALE: 0, TIMELINE_FIT_SCALE: 0 }, rosterCap: 0, projectedRosterCount: () => 0,
  negConcerns: () => [], NEG: { STAR_1FOR1: [], SITE_NO_PENALTY: 5 }, improvementOf: () => ({ level: 'tossup', model: 'ok' }),
  VaultTradePolicy: require('../trade-policy')
});
const nj = negJudgeFor({}, [{ value: 1 }], {}, [{ value: 1 }], { basis: 'market' });
eq(nj.priced, false); eq(nj.accepts, false); ok(Number.isNaN(nj.edge) && Number.isNaN(nj.will) && Number.isNaN(nj.ask), 'unpriced negotiation has no finite edge or will');
const replyStart = negSrc.indexOf('function negReply');
const replyEnd = negSrc.indexOf('return `${lead} ${next}`;', replyStart);
ok(replyStart >= 0 && replyEnd > replyStart, 'Negotiation reply found');
const negReply = vm.runInNewContext(negSrc.slice(replyStart, replyEnd + 28) + ';negReply', { Vault: { escapeHtml: s => s } });
ok(negReply({ priced: false, fair: { value: NaN }, will: NaN, accepts: false, concerns: [] }, [{ value: 1 }], [{ value: 1 }], null, {}).includes('without a usable price'), 'unpriced negotiation reply states unavailable');
console.log('PASS unpriced assets are unavailable in core, Coach and Negotiation');

/* ---- 4. Title context uses the same verification rule as Dynasty Intelligence ---- */
const baseG = { tx: { season: 2026 }, teamA: { rosterId: 1 }, teamB: { rosterId: 2 } };
eq(outcomes.sideResult({ ...baseG, competitiveContext: { A: { title: 'champion' }, B: {} } }, 'A').title, null, 'incomplete title context is not credited');
eq(outcomes.sideResult({ ...baseG, competitiveContext: { A: { season: 2026, title: 'champion' }, B: { season: 2026, title: 'not champion' } } }, 'A').title, 'champion');
eq(outcomes.sideResult({ ...baseG, tx: {}, competitiveContext: { A: { title: 'champion' }, B: { title: 'not champion' } } }, 'A').title, null, 'missing trade season withholds title');
eq(outcomes.sideResult({ ...baseG, competitiveContext: { A: { season: 2025, title: 'champion' }, B: { season: 2026, title: 'not champion' } } }, 'A').title, null, 'wrong context season withholds title');
const hist = outcomes.managerHistory([{ ...baseG, competitiveContext: { A: { title: 'champion' }, B: {} } }], [{ transaction_id: 't1', season: 2026, roster_ids: [1, 2], created: 1000 }], 1, null, null);
eq(hist.seasons[0].title, null, 'manager history never credits an unverified title');
console.log('PASS verified title context shared by outcomes and manager history');

/* ---- 5. Advisor brief flags unknown replacement/projection evidence ---- */
const briefLineup = [
  { slot: 'QB', id: 'q1', name: 'QB One', pos: 'QB', ppg: 20, vorp: 8 },
  { slot: 'WR', id: 'w1', name: 'WR One', pos: 'WR', ppg: 12, vorp: null },
  { slot: 'TE', id: '0', pos: '', ppg: 0 }
];
const briefTeam = { teamName: 'Unknowns', plist: [{ id: 'q1', pos: 'QB', value: 4000, ppg: 20, vorp: 8 }], lineup: briefLineup, picks: [] };
const unknown = DI.advisorBrief(briefTeam);
eq(unknown.status, 'actionable'); eq(unknown.unknownVorp, 1);
ok(unknown.summary.includes('Replacement evidence unavailable for 1 projected starting slot'), 'unknown replacement evidence is disclosed in summary: ' + unknown.summary);
ok(unknown.actionItems.some(x => x.includes('Replacement evidence is unavailable')), 'unknown replacement evidence is disclosed in action items');
ok(!unknown.actionItems.some(x => x.includes('No projected starting slot is below replacement')), 'unknown replacement evidence cannot read as no weakness');
const missingProj = DI.advisorBrief({ teamName: 'Missing', plist: [{ id: 'w1', pos: 'WR', value: 3000, ppg: 12, vorp: 2 }], lineup: [{ slot: 'WR', id: 'w1', name: 'WR One', pos: 'WR', ppg: null, vorp: 2 }], picks: [] });
ok(missingProj.missingProjections === 1, 'missing projection counted');
eq(missingProj.doNothing.legalLineupPpg, null, 'missing starter projection withholds lineup total');
ok(missingProj.summary.includes('Projected starter points unavailable') && !missingProj.summary.includes('NaN'), 'missing projections are not zero or NaN: ' + missingProj.summary);
ok(!DI.renderAdvisorBriefHtml(missingProj).includes('NaN'));
console.log('PASS advisor brief discloses unknown replacement and projection evidence');

/* ---- 6. Pick provenance and draft custody stay inconsistent with verified status ---- */
const origin = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'], 3: ['p3'] }, completeWeeks: [1],
  transactions: [{ transaction_id: 'o1', status: 'complete', week: 1, created: 1000, draft_picks: [{ season: 2027, round: 1, roster_id: 2, previous_owner_id: 3, owner_id: 1 }] }]
});
eq(origin.pickLedgerStatus, 'disputed'); ok(origin.conflicts.some(c => c.issue === 'pick-origin-unobserved'));
const drafted = DI.reconstructTimeline({
  season: 2026, weeks: 1, initialRosters: { 1: ['p1'], 2: ['p2'] }, completeWeeks: [1],
  transactions: [{ transaction_id: 't1', status: 'complete', week: 1, created: 1000, draft_picks: [{ season: 2027, round: 2, roster_id: 2, previous_owner_id: 2, owner_id: 1 }] }],
  draftResults: [{ season: 2027, round: 2, roster_id: 2, by_roster_id: 2, player_id: 'p9', player_name: 'Rookie', draft_kind: 'rookie' }]
});
eq(drafted.pickLedgerStatus, 'disputed'); ok(drafted.conflicts.some(c => c.issue === 'draft-custody-mismatch'));
console.log('PASS pick origin and draft custody conflicts are not labelled verified');

console.log('All decision consistency checks passed.');
