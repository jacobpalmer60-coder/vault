#!/usr/bin/env node
'use strict';
/* Independent contract and regression tests for the foundation overhaul.
   These assert reference values computed here, not engine self-consistency. */
const assert = require('node:assert/strict');
const { loadVault } = require('./lib-market');
const Vault = loadVault();
const Contracts = require('../vault-contracts.js');
const TI = require('../team-impact.js');
const LI = require('../league-intelligence.js');
const DI = require('../dynasty-intelligence.js');
const AL = require('../asset-lifecycle.js');

let checks = 0;
const eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m); };
const ok = (v, m) => { checks++; assert.ok(v, m); };
const close = (a, b, m, eps = 1e-9) => { checks++; assert.ok(Math.abs(a - b) <= eps, (m || 'close') + ': ' + a + ' vs ' + b); };

/* 1. Strict conversion contracts. */
for (const v of [null, undefined, '', '   ', false, true, NaN, Infinity, -Infinity, {}, [], 'abc']) {
  eq(Contracts.numberOrNull(v), null, 'reject numeric coercion for ' + String(v));
}
eq(Contracts.numberOrNull(0), 0); eq(Contracts.numberOrNull(' 12.5 '), 12.5); eq(Contracts.numberOrNull(-3), -3);
eq(Contracts.positiveNumber(0), null); eq(Contracts.positiveNumber(-1), null); eq(Contracts.positiveNumber('2'), 2);
eq(Contracts.nonNegativeNumber(0), 0); eq(Contracts.nonNegativeNumber(-0.01), null);
for (const v of ['2026-02-30', '2026-13-01', '2026-1-01', '2026-02-29', 'not-a-date', null, '', 20260228]) eq(Contracts.validIsoDate(v), false, 'invalid date ' + String(v));
ok(Contracts.validIsoDate('2024-02-29'), 'leap day valid'); ok(Contracts.validIsoDate('2026-12-24'), 'normal date valid');
eq(Contracts.seasonOrNull(false), null); eq(Contracts.seasonOrNull(true), null); eq(Contracts.seasonOrNull(''), null); eq(Contracts.seasonOrNull(null), null); eq(Contracts.seasonOrNull(2026), 2026); eq(Contracts.seasonOrNull('2027'), 2027);
for (const v of [0, null, '', false, ' ', NaN, Infinity]) eq(Contracts.timestampOrNull(v), null, 'invalid timestamp ' + String(v));
ok(Contracts.timestampOrNull(1700000000000) > 0);
eq(Contracts.parsePickKey('pick:2027-1-B'), { season: 2027, round: 1, originalHandle: 'B' });
eq(Contracts.parsePickKey('pick:2027-2-8'), { season: 2027, round: 2, originalHandle: '8' });
for (const k of ['pick:0-1-A', 'pick:2027-0-A', 'pick:2027-1-', 'pick:2027-1-   ', 'pick:abc-1-A', 'player:12', null, '']) eq(Contracts.parsePickKey(k), null, 'invalid pick key ' + String(k));

/* 2. Trade impact missing values never become zero. */
eq(TI.pieces([]), { players: 0, picks: 0, playerValue: 0, pickValue: 0, unpricedPlayers: 0, unpricedPicks: 0 });
for (const bad of [null, undefined, '', false, true, NaN, Infinity, 0, -5]) {
  const p = TI.pieces([{ type: 'player', value: bad }]);
  eq(p.playerValue, null, 'player missing value ' + String(bad)); eq(p.unpricedPlayers, 1);
  const q = TI.pieces([{ type: 'pick', value: bad }]);
  eq(q.pickValue, null, 'pick missing value ' + String(bad)); eq(q.unpricedPicks, 1);
}
const good = TI.pieces([{ type: 'player', value: 1200 }, { type: 'pick', value: 800 }]);
eq(good.playerValue, 1200); eq(good.pickValue, 800); eq(good.unpricedPlayers, 0);
const before = { rosterId: 1, teamName: 'A', total: 5000, picksValue: 1000, opt: 100, plist: [1, 2], picks: [] };
const afterMissing = { ...before, total: false, picksValue: '', opt: null };
const sideMissing = TI.side(before, afterMissing, [], []);
eq(sideMissing.after.playerValue, null); eq(sideMissing.change.playerValue, null);
eq(sideMissing.after.pickValue, null); eq(sideMissing.change.pickValue, null);
eq(sideMissing.change.lineupPpg, null);
eq(TI.side(before, { ...before, total: null, picksValue: undefined, opt: '100' }, [], []).change.playerValue, null);

/* 3. Dynasty identity/date/title strictness. */
eq(DI.assetKey({ type: 'pick', season: 2027, round: 1, original: true }), null, 'boolean original is not a pick owner');
eq(DI.assetKey({ type: 'pick', season: 2027, round: 1, original: null }), null);
eq(DI.assetKey({ type: 'pick', season: false, round: 1, original: 2 }), null);
eq(DI.assetKey({ type: 'pick', season: true, round: 1, original: 2 }), null);
eq(DI.assetKey({ type: 'pick', season: '2027', round: '1', original: '2' }), 'pick:2027-1-2');
eq(DI.assetKey({ type: 'player', id: '  ' }), null); eq(DI.assetKey({ type: 'player', id: 'p1' }), 'player:p1');
const goodCtx = { A: { season: 2026, title: 'champion' }, B: { season: 2026, title: 'not champion' } };
eq(DI.verifiedTitleResult({ tx: { season: 2026 }, competitiveContext: goodCtx }).ok, true);
for (const season of [null, '', false, true]) {
  const r = DI.verifiedTitleResult({ tx: { season }, competitiveContext: goodCtx });
  eq(r.ok, false, 'invalid trade season rejected: ' + String(season));
  ok(r.reasons.includes('Trade season unavailable'), 'explicit unavailable season reason');
}
eq(DI.verifiedTitleResult({ tx: { season: 2026 }, competitiveContext: { A: { season: false, title: 'champion' }, B: { season: 2026, title: 'not champion' } } }).ok, false);
// Invalid calendar dates in dated market evidence cannot qualify, even though
// Date.parse would normalize 2026-02-30 to March 2.
const validGrade = {
  created: Date.UTC(2026, 0, 12), valuedAt: 'trade', anyMissingValue: false,
  fairness: { overallPct: 10 }, signedPctDiff: 10,
  tx: { season: 2026 }, toA: [{ type: 'player', id: 'pA', name: 'Player Alpha', value: 1000 }],
  toB: [{ type: 'player', id: 'pB', name: 'Player Beta', value: 900 }],
  marketTiming: {
    A: [{ id: 'pA', base: { value: 1000, date: '2026-01-10', at: Date.UTC(2026, 0, 10) } }],
    B: [{ id: 'pB', base: { value: 900, date: '2026-01-10', at: Date.UTC(2026, 0, 10) } }]
  },
  pickTiming: { A: [], B: [] }
};
eq(DI.verifiedMarketEvidence(validGrade).ok, true, 'complete dated evidence qualifies');
for (const badDate of ['2026-02-30', '2026-13-01', '2026-1-10', null, '']) {
  const g = JSON.parse(JSON.stringify(validGrade));
  g.marketTiming.A[0].base.date = badDate;
  const r = DI.verifiedMarketEvidence(g);
  eq(r.ok, false, 'invalid quote date rejected: ' + String(badDate));
  ok(r.reasons.some(x => x.includes('Quote observation date missing or invalid')), 'reason names invalid quote date');
}
for (const badAt of [null, '', false, 0]) {
  const g = JSON.parse(JSON.stringify(validGrade));
  g.marketTiming.A[0].base.at = badAt;
  const r = DI.verifiedMarketEvidence(g);
  eq(r.ok, false, 'invalid quote timestamp rejected: ' + String(badAt));
  ok(r.reasons.some(x => x.includes('Quote timestamp missing')), 'reason names missing quote timestamp');
}
const boolValueGrade = JSON.parse(JSON.stringify(validGrade));
boolValueGrade.toA[0].value = true;
eq(DI.verifiedMarketEvidence(boolValueGrade).ok, false, 'boolean asset value is not a valid price');
const boolCreatedGrade = JSON.parse(JSON.stringify(validGrade));
boolCreatedGrade.created = true;
eq(DI.verifiedMarketEvidence(boolCreatedGrade).ok, false, 'boolean trade timestamp is not valid');

/* 4. Advisor brief counts every owned pick and discloses unpriced picks. */
const advisorTeam = {
  teamName: 'Pick Team', total: 1000,
  plist: [{ id: 'rb1', name: 'RB One', pos: 'RB', value: 1000, ppg: 15, vorp: 3 }],
  lineup: [{ slot: 'RB', id: 'rb1', name: 'RB One', pos: 'RB', ppg: 15, vorp: 3 }, { slot: 'TE', id: '0', pos: '', ppg: 0 }],
  picks: [{ season: 2027, round: 1, value: 1000 }, { season: 2027, round: 2, value: null }],
  startable: { qb: 1, rb: 1, wr: 1, te: 1 }, posCount: { qb: 0, rb: 1, wr: 0, te: 0 }
};
const brief = DI.advisorBrief(advisorTeam, {});
eq(brief.draft.count, 2, 'all owned picks counted, including unpriced');
eq(brief.draft.pricedCount, 1); eq(brief.draft.unpriced, 1);
eq(brief.draft.value, null, 'partial pick prices do not report a partial budget');
eq(brief.doNothing.draftValue, null);
ok(brief.actionItems.some(x => x.includes('2 total tradable picks') && x.includes('1 unpriced; pick-value budget unavailable')), 'draft action discloses unpriced pick');
ok(brief.actionItems.some(x => x.includes('tradable picks unavailable (2 owned, 1 unpriced)')), 'target budget does not show a smaller priced-only total');
ok(!brief.actionItems.some(x => x.includes('tradable picks 1,000')), 'partial pick total not shown as full budget');
const briefHtml = DI.renderAdvisorBriefHtml(brief);
ok(briefHtml.includes('pick budget unavailable') && !briefHtml.includes('pick budget 0'), 'renderer keeps unpriced pick budget unavailable');

/* 5. Trade action brief rejects boolean/empty values and counts only true first-rounders. */
const actionAnalysis = {
  before: { A: { opt: 100, picksValue: 2000, total: 8000 } },
  after: { A: { opt: 101, picksValue: 1000, total: 9000 } },
  resA: { dDepth: 0, dPicks: -1000, dAge: 0.5, dVorp: 1 }
};
const missingBrief = DI.tradeActionBrief(actionAnalysis, 'A', {
  give: [{ type: 'player', value: '' }, { type: 'pick', value: false, round: true }],
  get: [{ type: 'player', value: 1500 }],
  improvement: { level: 'good', mode: 'contend', ptsPerWeek: 1, vorp: 1 }
});
eq(missingBrief.risk.outgoing.missing, 2);
eq(missingBrief.risk.outgoing.total, null);
eq(missingBrief.risk.outgoing.topSharePct, null);
eq(missingBrief.risk.incoming.missing, 0);
eq(missingBrief.risk.incoming.total, 1500);
eq(missingBrief.retainVsSpend.firstsSpent, 0, 'boolean round is not a first-round pick');
const validBrief = DI.tradeActionBrief(actionAnalysis, 'A', {
  give: [{ type: 'pick', value: 800, round: 1 }], get: [{ type: 'player', value: 1200 }],
  improvement: { level: 'good', mode: 'contend', ptsPerWeek: 1, vorp: 1 }
});
eq(validBrief.risk.outgoing.total, 800); eq(validBrief.risk.incoming.total, 1200); eq(validBrief.retainVsSpend.firstsSpent, 1);

/* 6. Roster construction reports completeness and matches independent reference. */
const rcTeam = {
  teamName: 'RC', picks: [{ season: 2027, round: 1, value: 400 }, { season: 2027, round: 2, value: null }],
  plist: [{ id: '1', pos: 'WR', value: 600, age: 24 }, { id: '2', pos: 'RB', value: 300, age: 30 }, { id: '3', pos: 'TE', value: null, age: 26 }],
  lineup: [{ id: '1', slot: 'WR' }, { id: '2', slot: 'RB' }]
};
const rc = DI.rosterConstruction(rcTeam, { season: 2026 });
eq(rc.playerValue, 900); eq(rc.pricedPlayers, 2); eq(rc.totalPlayers, 3); eq(rc.agedPlayers, 2);
eq(rc.weightedAge, (600 * 24 + 300 * 30) / 900);
eq(rc.benchSharePct, 0); eq(rc.pickValue, 400); eq(rc.pricedPicks, 1); eq(rc.pickCount, 2);
eq(rc.pricingComplete, false);
eq(DI.rosterConstruction({ ...rcTeam, picks: [{ season: 2027, round: 1, value: 400 }] }, {}).pricingComplete, false, 'unpriced player still prevents completeness');
eq(DI.rosterConstruction({ ...rcTeam, picks: [{ season: 2027, round: 1, value: 400 }], plist: rcTeam.plist.slice(0, 2) }, {}).pricingComplete, true);
eq(DI.rosterConstruction({ ...rcTeam, picks: undefined }, {}).pricingComplete, false, 'missing pick inventory is not complete pricing');

/* 7. League evidence parity, completeness exclusion and independent percentile ranks. */
const parTeam = {
  rosterId: 1, teamName: 'P', plist: [{ id: 'a', pos: 'WR', value: 600, age: 24 }, { id: 'b', pos: 'RB', value: 300, age: 30 }],
  picks: [{ season: 2027, round: 1, value: 400 }], lineup: [{ id: 'a', ppg: 15 }, { id: 'b', ppg: 10 }], opt: 25
};
const ev = LI.liveEvidence([parTeam])[0];
eq(ev.playerValue, rcTeam ? DI.rosterConstruction({ ...parTeam, plist: parTeam.plist, picks: parTeam.picks }, {}).playerValue : null);
eq(ev.playerValue, 900); eq(ev.pickValue, 400); eq(ev.age, (600 * 24 + 300 * 30) / 900);
eq(ev.benchSharePct, 0); eq(ev.pickSharePct, 100 * 400 / 1300); eq(ev.pricingComplete, true);
eq(ev.ranks.playerValue, null, 'percentile requires at least four peer teams');
const partialEv = LI.liveEvidence([{ ...parTeam, plist: [...parTeam.plist, { id: 'c', pos: 'TE', value: null, age: 28 }], picks: [...parTeam.picks, { season: 2027, round: 2, value: null }] }])[0];
eq(partialEv.pricingComplete, false); eq(partialEv.playerValue, 900); eq(partialEv.pickValue, 400);
eq(partialEv.ranks.playerValue, null); eq(partialEv.ranks.pickValue, null); eq(partialEv.ranks.age, null);
const fullTeams = [1, 2, 3, 4].map(i => ({
  rosterId: i, teamName: 'T' + i,
  plist: [{ id: 'p' + i, pos: 'WR', value: 1000 * i, age: 20 + i }],
  picks: [], lineup: [{ id: 'p' + i, ppg: 10 * i }], opt: 10 * i
}));
const partialLeague = fullTeams.map((t, i) => i === 0 ? { ...t, plist: [...t.plist, { id: 'x', pos: 'TE', value: null }] } : t);
const summary = LI.leagueSummary(LI.liveEvidence(partialLeague), partialLeague);
eq(summary.pricedTeamCount, 3, 'only completely priced teams count in league value leaders');
eq(summary.leaders.roster.teamName, 'T4');
eq(summary.teamRows[0].pricingComplete, false);
ok(summary.insights.find(x => x.key === 'totalRoster').rows.every(r => r.teamName !== 'T1'));
ok(!summary.insights.find(x => x.key === 'age').rows.some(r => r.teamName === 'T1'));

/* 8. Asset lifecycle timestamp and malformed pick contracts. */
eq(AL._internal.classifyQuote({ value: 100, at: null }, Date.UTC(2026, 9, 1), 7, {}).status, 'undated');
eq(AL._internal.classifyQuote({ value: 100, at: null }, Date.UTC(2026, 9, 1), 7, {}).quoteAt, null);
eq(AL._internal.classifyQuote({ value: 100, at: '' }, Date.UTC(2026, 9, 1), 7, {}).quoteAt, null);
eq(AL._internal.classifyQuote({ value: 100, at: 0 }, Date.UTC(2026, 9, 1), 7, {}).quoteAt, null);
eq(AL._internal.classifyQuote({ value: true, at: Date.UTC(2026, 8, 30) }, Date.UTC(2026, 9, 1), 7, {}).status, 'unavailable');
eq(AL._internal.classifyQuote({ value: 0, at: Date.UTC(2026, 8, 30) }, Date.UTC(2026, 9, 1), 7, {}).status, 'unavailable');
const validQuote = AL._internal.classifyQuote({ value: 100, at: Date.UTC(2026, 8, 30) }, Date.UTC(2026, 9, 1), 7, {});
eq(validQuote.status, 'dated'); eq(validQuote.value, 100); eq(validQuote.ageDays, 1);

const invalidLifecycle = {
  schema: 'vault-asset-lifecycle-input-v1', leagueId: 'INVALID-PICK', leagueName: 'Invalid Pick', currentSeason: 2026,
  teamCount: 2, draftRounds: 1, builtAt: Date.UTC(2026, 9, 1), franchiseNames: { A: 'Alpha', B: 'Beta' },
  seasons: [{
    leagueId: 'INVALID-PICK', season: 2026,
    owners: { A: { primary: 'uA' }, B: { primary: 'uB' } }, finalRosters: { A: ['P1'], B: [] },
    transactions: [{ transactionId: 'TXBAD', type: 'trade', at: Date.UTC(2026, 8, 1), rosterIds: ['A', 'B'],
      adds: [{ playerId: 'P1', toHandle: 'A', fromHandle: 'B' }], drops: [],
      draftPicks: [{ key: 'pick:bad', season: 2027, round: 0, originalHandle: 'B', previousOwnerHandle: 'B', ownerHandle: 'A' }] }],
    selections: [], evidence: { season: 2026, through: 0, matchups: new Map(), settings: { start_week: 1 } }, settings: {}, slots: ['QB']
  }],
  drafts: [], selections: [], currentPicks: [{ assetKey: 'pick:2027-0-A', season: 2027, round: 0, originalHandle: 'A', ownerHandle: 'A', value: 100 }],
  currentTeams: [{ handle: 'A', rosterId: 1, teamName: 'Alpha', rosterPlayers: ['P1'] }, { handle: 'B', rosterId: 2, teamName: 'Beta', rosterPlayers: [] }],
  playerInfo: { P1: { id: 'P1', name: 'Player One', position: 'WR', fantasyPos: 'WR' } }, pricingMeta: { quoteFreshnessDays: 7 }
};
const badModel = AL.buildLifecycle(invalidLifecycle, { asOf: Date.UTC(2026, 9, 2) });
ok(badModel.assets['player:P1'], 'valid player asset created');
ok(!badModel.assets['pick:bad'], 'malformed transaction pick never becomes a player or pick');
ok(!badModel.assets['pick:2027-0-A'], 'zero-round snapshot pick rejected');
const badCodes = new Set(badModel.integrity.issues.map(i => i.code));
ok(badCodes.has('invalid-pick-key'), 'invalid pick key disclosed');
eq(badModel.assets['player:P1'].type, 'player');
eq(Object.values(badModel.assets).filter(a => a.type === 'pick').length, 0);

/* 9. Vault core missing VORP, cache invalidation and pick price strictness. */
const incompleteLineup = Vault.bestSlotAssignment([
  { id: 'a', pos: 'WR', ppg: 12, vorp: 4 },
  { id: 'b', pos: 'WR', ppg: 10, vorp: null }
], ['WR', 'FLEX']);
eq(incompleteLineup.total, 22); eq(incompleteLineup.vorpComplete, false); eq(incompleteLineup.vorpTotal, null);
const completeLineup = Vault.bestSlotAssignment([{ id: 'a', pos: 'WR', ppg: 12, vorp: 4 }, { id: 'b', pos: 'WR', ppg: 10, vorp: 2 }], ['WR', 'FLEX']);
eq(completeLineup.vorpComplete, true); eq(completeLineup.vorpTotal, 6);

Vault._lineupWeeks = [];
const p = { id: 'p', pos: 'WR', ppg: 10, projected: true, avail: '100' };
eq(Vault.weekPpgs(p, [1, 2, 3]), [10, null, null]);
p.avail = '111';
eq(Vault.weekPpgs(p, [1, 2, 3]), [10, 10, 10], 'availability mutation invalidates cache');
p.wp = [10, 20, 10];
eq(Vault.weekPpgs(p, [1, 2, 3]), [7.5, 15, 7.5], 'weekly projection mutation invalidates cache and applies matchup factor');

const depthTeam = {
  plist: [{ id: 'q1', name: 'QB1', pos: 'QB', ppg: 20, projected: true, vorp: 10 }, { id: 'q2', name: 'QB2', pos: 'QB', ppg: 10, projected: true, vorp: 0 }],
  reserveIds: new Set()
};
const cost1 = Vault.missedGameCost(depthTeam, ['QB']);
const expectedGames = Vault.depthMissedGames(depthTeam);
close(cost1.perSeason, 10 * expectedGames, 'single-starter loss drop independent reference', 1e-6);
depthTeam.plist[1].ppg = 0;
const cost2 = Vault.missedGameCost(depthTeam, ['QB']);
close(cost2.perSeason, 20 * expectedGames, 'roster mutation invalidates missed-game cache', 1e-6);
depthTeam.plist[1].ppg = 10;
depthTeam.reserveIds = new Set(['q2']);
const cost3 = Vault.missedGameCost(depthTeam, ['QB']);
close(cost3.perSeason, 20 * expectedGames, 'reserve mutation invalidates missed-game cache', 1e-6);

const teamsForPicks = [{ picks: [{ season: 2027, round: 1, original: 1 }, { season: 2028, round: 1, original: 1 }] }];
const pickMap = new Map([['2027-1-early', 1500], ['2027-2-late', 600]]);
Vault.priceTeamPicks(teamsForPicks, pickMap);
eq(teamsForPicks[0].picks[0].value, 1500);
eq(teamsForPicks[0].picks[1].value, null, 'missing pick price is null, not zero');
eq(teamsForPicks[0].picksValue, null); eq(teamsForPicks[0].overall, null); eq(teamsForPicks[0].picksComplete, false);
const completePickTeams = [{ total: 5000, picks: [{ season: 2027, round: 1, original: 1 }] }];
Vault.priceTeamPicks(completePickTeams, new Map([['2027-1-early', 1500]]));
eq(completePickTeams[0].picksValue, 1500); eq(completePickTeams[0].overall, 6500); eq(completePickTeams[0].picksComplete, true);

const reVault = Vault.resolveTradeAssets(
  { adds: { P1: 1 }, draft_picks: [], transaction_id: 'x' }, 1,
  { P1: { first_name: 'No', last_name: 'Projection', position: 'WR', age: 24 } },
  new Map([['noprojection', 1000]]), new Map(), new Map(), { WR: 8, QB: 12, RB: 10, TE: 6 }
);
eq(reVault[0].ppg, 0); eq(reVault[0].projected, false); eq(reVault[0].vorp, null, 'missing projection is not negative VORP');
const reZero = Vault.resolveTradeAssets(
  { adds: { P2: 1 }, draft_picks: [], transaction_id: 'x' }, 1,
  { P2: { first_name: 'Explicit', last_name: 'Zero', position: 'WR', age: 24 } },
  new Map([['explicitzero', 1000]]), new Map(), new Map([['P2', 0]]), { WR: 8, QB: 12, RB: 10, TE: 6 }
);
eq(reZero[0].projected, true); eq(reZero[0].ppg, 0); eq(reZero[0].vorp, -8, 'explicit zero projection keeps finite VORP');

/* 10. Contention-window cache keys catch roster/age/league changes. */
function contentionTeams() {
  return [1, 2, 3, 4].map(i => ({
    rosterId: i, teamName: 'C' + i, total: 5000, picksValue: 1000, opt: 100 + i, strategySeason: 2026,
    plist: [
      { id: 'a' + i, pos: 'WR', age: 24, value: 3000, ppg: 15 + i, projected: true },
      { id: 'b' + i, pos: 'RB', age: 26, value: 2000, ppg: 12 + i, projected: true }
    ],
    picks: [{ season: 2027, round: 1, value: 1000 }],
    lineup: [{ id: 'a' + i, slot: 'WR', pos: 'WR', ppg: 15 + i }, { id: 'b' + i, slot: 'RB', pos: 'RB', ppg: 12 + i }]
  }));
}
const cwTeams = contentionTeams();
const cwFirst = Vault.contentionWindow(cwTeams[0], cwTeams);
cwTeams[0].plist[0].age = 36;
const cwAged = Vault.contentionWindow(cwTeams[0], cwTeams);
ok(cwAged.proj[1] < cwFirst.proj[1] || cwAged.proj[2] < cwFirst.proj[2], 'age mutation invalidates contention window projection cache');
const cwTeams2 = contentionTeams();
const cwRateFirst = Vault.contentionWindow(cwTeams2[0], cwTeams2);
cwTeams2.forEach(t => { t.plist[0].ppg = 80; });
const cwRateChanged = Vault.contentionWindow(cwTeams2[0], cwTeams2);
ok(JSON.stringify(cwRateChanged.projPPG) !== JSON.stringify(cwRateFirst.projPPG), 'league scoring composition invalidates rookie rate cache');

console.log('PASS foundation contracts and regression checks (' + checks + ' assertions)');
